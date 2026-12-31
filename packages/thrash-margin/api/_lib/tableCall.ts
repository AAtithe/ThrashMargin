import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Pool } from 'pg';
import { GAMES } from '../../shared/games';
import { renderEmail, sendBatch, sendingConfigured, type OutgoingEmail } from './outreach';
import { turnEmailUnsubscribeUrl } from './turnNudges';

/**
 * The table's call (multiplayer-scope.md): in a real-time online game, when someone is at the table and
 * waiting, the people missing are emailed at once that the game is waiting for them. The relay closes out
 * anyone away five minutes while others wait (the owner's rule), so without this call someone who would
 * gladly have played could be closed out without ever knowing the table had sat down.
 *
 * Asked for by a browser at the table (POST /api/play/<game>?op=summon&match=<id>, body { seats }, the
 * seats the relay says it waits for), handled in api/play/[kind].ts after sign-in and game access. Rules:
 *  - The caller must hold a seat still in an active match of that game; anything else reads as not found.
 *  - Only seats of that match, never the caller's own, never one retired, never an account that is not
 *    active, has no address or has turn reminders off (the same switch, Profile page or the email's link).
 *  - Each seat at most once in CALL_AGAIN_MINUTES, claimed before the send, so several browsers at the
 *    table asking at once send one email, and nobody can flood anyone. A failed send undoes the claim.
 *  - Links in it point at PORTAL_URL only, never at an address taken from the request: without
 *    PORTAL_URL, or without the email service, nothing is sent (`off`).
 */
export const CALL_AGAIN_MINUTES = 30;
/** The games a table can call for: the real-time ones, played through the relay. */
export const TABLE_GAMES = ['fireline', 'house-of-niccolo', 'bird-and-bastard'] as const;

export interface CallRow {
  game: string;
  matchId: string;
  matchName: string | null;
  caller: string;
  userId: string;
  username: string;
  email: string;
}

/** One call, ready to send. Pure, so the wording is tested without a database. */
export function callEmail(r: CallRow, portal: string): OutgoingEmail {
  const game = GAMES.find(g => g.key === r.game);
  const label = game?.label ?? 'your game';
  const house = r.game === 'house_niccolo';
  const url = `${portal}/${game?.slug ?? ''}/online/${r.matchId}`;
  const what = r.matchName ? `${r.matchName}, your online game of ${label}` : `your online game of ${label}`;
  const unsubscribe = turnEmailUnsubscribeUrl(portal, r.userId);
  const body = [
    'Hi {{name}},',
    '',
    `${r.caller} is at the table in ${what}, waiting for you.`,
    '',
    r.game === 'bird_bastard'
      ? 'Join within five minutes, or the match goes on without you. The computer has your house from then on, and it cannot win.'
      : house
        ? 'Join within five minutes, or the table plays on without you and your house is handed on, as if you had left.'
        : 'Join within five minutes, or the battle goes on without you and counts as your surrender.',
    '',
    `[[button:Join the game|${url}]]`,
  ].join('\n');
  return {
    ...renderEmail({
      subject: `${r.caller} is waiting for you: ${r.matchName ?? label}`,
      body,
      name: r.username,
      unsubscribe,
      portal,
      kicker: 'Your table is waiting',
      footer: {
        why: `You are getting this because someone sat down to an online game you are in on ${portal.replace(/^https?:\/\//, '')}, and you have game reminders on.`,
        stop: 'You can turn them off on your Profile page, or',
      },
    }),
    to: r.email,
    unsubscribe,
  };
}

export type CallOutcome =
  | { status: 'off'; emailed: string[] }
  | { status: 'sent'; emailed: string[] }
  | { status: 'refused'; reason: 'not_found' | 'illegal' }
  | { status: 'failed'; emailed: string[] };

/** Calls the missing seats of one match, for one caller at its table. `send` is the email service. */
export async function callTable(
  db: Pool,
  p: { game: string; matchId: unknown; userId: string; seats: unknown },
  send = sendBatch,
): Promise<CallOutcome> {
  const portal = process.env.PORTAL_URL?.trim().replace(/\/+$/, '');
  if (typeof p.matchId !== 'string' || !/^[0-9a-f-]{36}$/i.test(p.matchId)) return { status: 'refused', reason: 'not_found' };
  if (!Array.isArray(p.seats) || p.seats.length > 8 || !p.seats.every(x => Number.isInteger(x) && x >= 0 && x < 8)) return { status: 'refused', reason: 'illegal' };
  const { rows: me } = await db.query(
    `SELECT m.name, s.seat, u.username FROM matches m
     JOIN match_seats s ON s.match_id = m.id AND s.user_id = $3
     JOIN users u ON u.id = s.user_id
     WHERE m.id = $1 AND m.game = $2 AND m.status = 'active' AND s.retired_at IS NULL`,
    [p.matchId, p.game, p.userId],
  );
  if (!me[0]) return { status: 'refused', reason: 'not_found' };
  if (!sendingConfigured() || !portal) return { status: 'off', emailed: [] };
  // Claim the seats to call (committed at once): one email a seat in CALL_AGAIN_MINUTES, however many ask.
  const { rows } = await db.query(
    `UPDATE match_seats s SET summoned_at = NOW()
     FROM users u
     WHERE s.match_id = $1 AND s.seat = ANY($2::int[]) AND s.seat <> $3 AND s.retired_at IS NULL
       AND u.id = s.user_id AND u.status = 'active' AND u.turn_emails AND u.email <> ''
       AND (s.summoned_at IS NULL OR s.summoned_at < NOW() - make_interval(mins => $4))
     RETURNING s.seat, u.id AS user_id, u.username, u.email`,
    [p.matchId, p.seats, me[0].seat, CALL_AGAIN_MINUTES],
  );
  if (!rows.length) return { status: 'sent', emailed: [] };
  const emails = rows.map(r => callEmail({
    game: p.game, matchId: p.matchId as string, matchName: me[0].name, caller: me[0].username, userId: r.user_id, username: r.username, email: r.email,
  }, portal));
  try {
    await send(emails);
  } catch {
    await db.query('UPDATE match_seats SET summoned_at = NULL WHERE match_id = $1 AND seat = ANY($2::int[])', [p.matchId, rows.map(r => r.seat)]);
    return { status: 'failed', emailed: [] };
  }
  return { status: 'sent', emailed: rows.map(r => r.username) };
}

/** POST ?op=summon for a real-time game, after sign-in and game access (api/play/[kind].ts). */
export async function handleTableCall(req: VercelRequest, res: VercelResponse, db: Pool, game: string, userId: string, matchId: unknown) {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    const r = await callTable(db, { game, matchId, userId, seats: req.body?.seats });
    if (r.status === 'refused') return res.status(r.reason === 'not_found' ? 404 : 400).json({ message: r.reason === 'not_found' ? 'Match not found' : 'Name the seats to call', code: r.reason });
    return res.json(r);
  } catch (err) {
    console.error('table call error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}
