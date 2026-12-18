import { createHmac, timingSafeEqual } from 'crypto';
import type { Pool } from 'pg';
import { GAMES } from '../../shared/games';
import { renderEmail, sendBatch, sendingConfigured, type OutgoingEmail } from './outreach';

/**
 * Turn reminders for online matches: one email to a player whose turn has waited NUDGE_AFTER_HOURS,
 * once per turn. Kept per seat (match_seats.nudged_key, the turn key it was last emailed about), so
 * in a game played in rounds every seat still to send its orders gets one, and none is sent again
 * until the key changes with the next turn (matches.ts, stampTurn). Run
 * by the daily cron beside the monthly letter (api/outreach-monthly.ts), so it costs no Vercel
 * function of its own; a turn that starts just after the run waits up to a day for its reminder.
 *
 * Never sent to an account that is not active, has no address, has turned reminders off on the
 * Profile page or by the email's own link (users.turn_emails), or whose seat the computer has taken.
 * Each seat is claimed (nudged_key set, and committed) before the send, under a lock a second run
 * skips, so two runs at once cannot mail anyone twice; if the email service refuses the batch the
 * claims are undone and the next run tries again.
 */
export const NUDGE_AFTER_HOURS = 12;
const BATCH = 100;

function secret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET is not set');
  return s;
}

/** The token in a reminder's unsubscribe link: an HMAC of the account id, distinct from a friend's. */
export function turnEmailToken(userId: string): string {
  return createHmac('sha256', secret()).update(`turn-emails:${userId}`).digest('base64url').slice(0, 32);
}

export function checkTurnEmailToken(userId: string, token: string): boolean {
  const want = Buffer.from(turnEmailToken(userId));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

export function turnEmailUnsubscribeUrl(portal: string, userId: string): string {
  return `${portal}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=${turnEmailToken(userId)}`;
}

const hoursText = (h: number) => (h >= 48 ? `${Math.floor(h / 24)} days` : `${h} hour${h === 1 ? '' : 's'}`);

export interface NudgeRow {
  matchId: string;
  game: string;
  name: string | null;
  userId: string;
  username: string;
  email: string;
  waitedHours: number;
  turnHours: number | null;
  others: string[];
}

/** One reminder, ready to send. Pure, so the wording is tested without a database. */
export function nudgeEmail(r: NudgeRow, portal: string): OutgoingEmail {
  const game = GAMES.find(g => g.key === r.game);
  const label = game?.label ?? 'your game';
  const url = `${portal}/${game?.slug ?? ''}/match/${r.matchId}`;
  const what = r.name ? `${r.name}, your match of ${label}` : `your match of ${label}`;
  const with_ = r.others.length ? ` with ${r.others.join(', ')}` : '';
  const left = r.turnHours === null ? null : r.turnHours - r.waitedHours;
  const limit = left === null
    ? 'There is no time limit on this match, so it simply waits for you.'
    : left > 0
      ? `The match gives each turn ${hoursText(r.turnHours!)}, so you have about ${hoursText(left)} left before the others may hand your seat to the computer.`
      : 'Your time on this turn is up, so the others may now hand your seat to the computer.';
  const unsubscribe = turnEmailUnsubscribeUrl(portal, r.userId);
  const body = [
    'Hi {{name}},',
    '',
    `It is your turn in ${what}${with_}, and it has been for ${hoursText(r.waitedHours)}.`,
    '',
    limit,
    '',
    `[[button:Take your turn|${url}]]`,
  ].join('\n');
  return {
    ...renderEmail({
      subject: `Your turn: ${r.name ?? label}`,
      body,
      name: r.username,
      unsubscribe,
      portal,
      kicker: 'Your turn',
      footer: {
        why: `You are getting this because it is your turn in an online match on ${portal.replace(/^https?:\/\//, '')}, and you have turn reminders on.`,
        stop: 'You can turn them off on your Profile page, or',
      },
    }),
    to: r.email,
    unsubscribe,
  };
}

export type NudgeOutcome =
  | { status: 'off'; reason: string }
  | { status: 'busy' }
  | { status: 'sent'; sent: number }
  | { status: 'failed'; sent: number; message: string };

/**
 * Sends every reminder due at `now`, in batches. `send` is the email service (sendBatch); the tests
 * stub the service underneath it instead.
 */
export async function runTurnNudges(db: Pool, now: Date, portal: string, send = sendBatch): Promise<NudgeOutcome> {
  if (!sendingConfigured()) return { status: 'off', reason: 'Sending is not configured (RESEND_API_KEY, OUTREACH_FROM).' };
  const c = await db.connect();
  let sent = 0;
  try {
    // A second run at the same time (a retry, a manual call) skips rather than waits.
    const { rows: lock } = await c.query(`SELECT pg_try_advisory_lock(hashtext('turn-nudges')) AS ok`);
    if (!lock[0].ok) return { status: 'busy' };
    try {
      for (let round = 0; round < 20; round++) {
        // Claim a batch (committed at once, so no row stays locked while the email service answers).
        const { rows } = await c.query(
          `WITH due AS (
             SELECT m.id, m.game, m.name, m.turn_hours, m.turn_since, m.turn_key, s.seat,
                    u.id AS user_id, u.username, u.email
             FROM matches m
             JOIN match_seats s ON s.match_id = m.id AND s.seat = ANY(m.turn_seats)
             JOIN users u ON u.id = s.user_id
             WHERE m.status = 'active' AND m.turn_key IS NOT NULL AND m.turn_since IS NOT NULL
               AND s.nudged_key IS DISTINCT FROM m.turn_key
               AND m.turn_since <= $1::timestamptz - make_interval(hours => $2)
               AND s.retired_at IS NULL AND u.status = 'active' AND u.turn_emails AND u.email <> ''
             ORDER BY m.turn_since
             LIMIT $3
             FOR UPDATE OF s SKIP LOCKED
           )
           UPDATE match_seats s SET nudged_key = due.turn_key FROM due
           WHERE s.match_id = due.id AND s.seat = due.seat
           RETURNING due.*`,
          [now.toISOString(), NUDGE_AFTER_HOURS, BATCH],
        );
        if (!rows.length) break;
        const ids = [...new Set(rows.map(r => r.id))];
        const { rows: seated } = await c.query(
          `SELECT s.match_id, u.username FROM match_seats s JOIN users u ON u.id = s.user_id
           WHERE s.match_id = ANY($1::uuid[]) ORDER BY s.seat`,
          [ids],
        );
        const emails = rows.map(r => nudgeEmail({
          matchId: r.id,
          game: r.game,
          name: r.name,
          userId: r.user_id,
          username: r.username,
          email: r.email,
          waitedHours: Math.floor((now.getTime() - new Date(r.turn_since).getTime()) / 3600000),
          turnHours: r.turn_hours,
          others: seated.filter(x => x.match_id === r.id && x.username !== r.username).map(x => x.username),
        }, portal));
        try {
          await send(emails);
        } catch (err) {
          // Undo these claims, so the next run tries again. Only where the seat still holds the key
          // claimed: a seat whose turn has since moved on and been claimed again is left alone.
          for (const r of rows) {
            await c.query(
              `UPDATE match_seats SET nudged_key = NULL WHERE match_id = $1 AND seat = $2 AND nudged_key = $3`,
              [r.id, r.seat, r.turn_key],
            );
          }
          return { status: 'failed', sent, message: err instanceof Error ? err.message : String(err) };
        }
        sent += emails.length;
        if (rows.length < BATCH) break;
      }
      return { status: 'sent', sent };
    } finally {
      await c.query(`SELECT pg_advisory_unlock(hashtext('turn-nudges'))`);
    }
  } finally {
    c.release();
  }
}
