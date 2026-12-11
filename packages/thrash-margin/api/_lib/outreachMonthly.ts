import type { Pool, PoolClient } from 'pg';
import { recordAudit } from './admin';
import {
  isMonthlyKey, monthlyDraft, monthlyKey, monthName, monthOf, PortalStats, renderEmail, sendBatch, sendingConfigured,
  SEQUENCE_KEYS, TEMPLATES, unsubscribeUrl, writeMonthlyNote, writerConfigured,
} from './outreach';

/**
 * The monthly letter (Admin page, Email friends, Monthly letter).
 *
 * A Vercel cron calls api/outreach-monthly.ts every day at 09:00 UTC (vercel.json). On the first run
 * on or after the chosen day of the month, while the letter is switched on, each subscribed friend
 * gets one email:
 *   - their next email in the sequence (TEMPLATES), if they have not had them all, so a friend added
 *     today is walked through the introductions one month at a time; otherwise
 *   - this month's letter (monthlyDraft): the game of the month, the rest as a grid, and an opening
 *     note that is the admin's own, or written by Claude that morning, or a built-in one.
 * Nobody emailed in the last QUIET_DAYS days is sent anything, so a letter never lands on top of an
 * email the admin has just sent by hand.
 *
 * Safe to run twice: a friend's sends are recorded per template key ('monthly-2026-12' for the
 * letter), each batch is recorded as soon as the email service takes it, and the month is marked done
 * only when everyone due has had theirs. A run that fails part-way is finished by the next day's run.
 * One run at a time, under the same advisory lock as a send from the Admin page.
 */

export interface MonthlySettings {
  enabled: boolean;
  /** Day of the month to send on, 1 to 28 so every month has it. */
  day: number;
  /** Have Claude write the opening note on the day, when there is no note of the admin's own. */
  autoWrite: boolean;
  /** The admin's note for the next letter; used once, then cleared. */
  note: string;
  /** The last month ('YYYY-MM') whose run finished. */
  lastMonth: string | null;
}

export const DEFAULT_MONTHLY: MonthlySettings = { enabled: false, day: 1, autoWrite: true, note: '', lastMonth: null };
const SETTING = 'outreach_monthly';
const LOCK = 74_210_077; // shared with a send from the Admin page
export const QUIET_DAYS = 20;

type Q = { query: Pool['query'] };

export async function getMonthlySettings(db: Q): Promise<MonthlySettings> {
  const { rows } = await db.query('SELECT value FROM portal_settings WHERE key = $1', [SETTING]);
  const v = rows[0]?.value ?? {};
  return {
    enabled: v.enabled === true,
    day: Number.isInteger(v.day) && v.day >= 1 && v.day <= 28 ? v.day : DEFAULT_MONTHLY.day,
    autoWrite: v.autoWrite !== false,
    note: typeof v.note === 'string' ? v.note : '',
    lastMonth: typeof v.lastMonth === 'string' ? v.lastMonth : null,
  };
}

export async function saveMonthlySettings(db: Q, s: MonthlySettings): Promise<void> {
  await db.query(
    `INSERT INTO portal_settings (key, value, updated_at) VALUES ($1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [SETTING, JSON.stringify(s)],
  );
}

/** When the next letter goes, as a 'YYYY-MM-DD' date (the cron runs at 09:00 UTC that day). */
export function nextRunDate(s: MonthlySettings, now: Date): string {
  const month = monthOf(now);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const pad = (n: number) => String(n).padStart(2, '0');
  if (s.lastMonth !== month) {
    // Due this month: on the chosen day, or at the next run if that day has already come.
    if (now.getUTCDate() < s.day) return `${y}-${pad(m + 1)}-${pad(s.day)}`;
    const next = new Date(now);
    if (now.getUTCHours() >= 9) next.setUTCDate(next.getUTCDate() + 1);
    return next.toISOString().slice(0, 10);
  }
  const n = new Date(Date.UTC(y, m + 1, s.day));
  return n.toISOString().slice(0, 10);
}

export async function portalStats(db: Q): Promise<PortalStats> {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS games, COUNT(DISTINCT owner_id)::int AS players
     FROM games WHERE created_at > NOW() - INTERVAL '30 days'`,
  );
  return { gamesStarted: rows[0]?.games ?? 0, players: rows[0]?.players ?? 0 };
}

interface Due {
  id: string;
  email: string;
  name: string | null;
  template: string;
}

/** Who gets what in `month`'s run, and who is skipped because they were emailed recently. */
export async function whoIsDue(db: Q, month: string, now: Date): Promise<{ due: Due[]; resting: number }> {
  const { rows } = await db.query(
    `SELECT c.id, c.email, c.name,
            COALESCE(array_agg(s.template) FILTER (WHERE s.id IS NOT NULL), '{}') AS had,
            MAX(s.sent_at) AS last_sent
     FROM outreach_contacts c LEFT JOIN outreach_sends s ON s.contact_id = c.id
     WHERE c.status = 'active'
     GROUP BY c.id ORDER BY c.created_at, c.email`,
  );
  const letter = monthlyKey(month);
  const quietSince = now.getTime() - QUIET_DAYS * 86_400_000;
  const due: Due[] = [];
  let resting = 0;
  for (const r of rows) {
    const had = new Set<string>(r.had);
    if (had.has(letter)) continue; // already done this month
    const template = SEQUENCE_KEYS.find(k => !had.has(k)) ?? letter;
    if (r.last_sent && new Date(r.last_sent).getTime() > quietSince) { resting++; continue; }
    due.push({ id: r.id, email: r.email, name: r.name, template });
  }
  return { due, resting };
}

/** The letter for `month`, with the opening note it would go out with today (no Claude call). */
export function letterFor(portal: string, month: string, s: MonthlySettings, stats: PortalStats | null, note?: string | null) {
  return monthlyDraft(portal, month, note ?? (s.note.trim() || null), stats);
}

export type MonthlyOutcome =
  | { status: 'skipped'; reason: string }
  | { status: 'sent'; month: string; sent: number; resting: number; noteBy: 'admin' | 'claude' | 'built-in' }
  | { status: 'failed'; month: string; sent: number; error: string };

/**
 * One run. `force` is the Admin page's "Send this month's now": it ignores the switch and the day,
 * but nothing else (each friend still gets at most one email a month, and nobody emailed recently).
 */
export async function runMonthly(db: Pool, now: Date, portal: string, opts: { force?: boolean; actorId?: string | null; actorName?: string } = {}): Promise<MonthlyOutcome> {
  if (!sendingConfigured()) return { status: 'skipped', reason: 'sending is not set up' };
  const client = await db.connect();
  let locked = false;
  try {
    const { rows: [{ got }] } = await client.query('SELECT pg_try_advisory_lock($1) AS got', [LOCK]);
    if (!got) return { status: 'skipped', reason: 'another send is running' };
    locked = true;
    const s = await getMonthlySettings(client);
    const month = monthOf(now);
    if (!opts.force) {
      if (!s.enabled) return { status: 'skipped', reason: 'the monthly letter is off' };
      if (s.lastMonth === month) return { status: 'skipped', reason: `${monthName(month)}'s letter has gone` };
      if (now.getUTCDate() < s.day) return { status: 'skipped', reason: `not yet day ${s.day}` };
    }

    const { due, resting } = await whoIsDue(client, month, now);
    const stats = await portalStats(client);
    let note: string | null = s.note.trim() || null;
    let noteBy: 'admin' | 'claude' | 'built-in' = note ? 'admin' : 'built-in';
    if (!note && s.autoWrite && writerConfigured() && due.some(d => d.template === monthlyKey(month))) {
      try {
        note = await writeMonthlyNote(portal, month, stats);
        if (note) noteBy = 'claude';
      } catch (err) {
        console.error('monthly letter: Claude could not write the note; using a built-in one', err);
      }
    }
    const letter = letterFor(portal, month, s, stats, note);
    const kicker = `${monthName(month)} ${month.slice(0, 4)}`;

    let sent = 0;
    for (let i = 0; i < due.length; i += 100) {
      const chunk = due.slice(i, i + 100);
      const emails = chunk.map(d => {
        const t = isMonthlyKey(d.template) ? letter : { subject: TEMPLATES.find(x => x.key === d.template)!.subject, body: TEMPLATES.find(x => x.key === d.template)!.body(portal) };
        const unsubscribe = unsubscribeUrl(portal, d.id);
        return { ...renderEmail({ subject: t.subject, body: t.body, name: d.name, unsubscribe, portal, kicker }), to: d.email, unsubscribe };
      });
      let ids: string[];
      try {
        ids = await sendBatch(emails);
      } catch (err) {
        await recordRun(client, opts, sent, month, letter.subject);
        return { status: 'failed', month, sent, error: err instanceof Error ? err.message : String(err) };
      }
      await recordBatch(client, chunk, emails.map(e => e.subject), ids, opts.actorId ?? null);
      sent += chunk.length;
    }

    // The admin's note is used once: cleared only if the letter itself went to someone, so a month
    // in which everyone got an introduction keeps it for the next.
    const letterWent = due.some(d => isMonthlyKey(d.template));
    await saveMonthlySettings(client, { ...s, lastMonth: month, note: letterWent ? '' : s.note });
    await recordRun(client, opts, sent, month, letter.subject);
    return { status: 'sent', month, sent, resting, noteBy };
  } finally {
    if (locked) await client.query('SELECT pg_advisory_unlock($1)', [LOCK]).catch(() => {});
    client.release();
  }
}

async function recordBatch(c: PoolClient, chunk: Due[], subjects: string[], ids: string[], sentBy: string | null) {
  await c.query('BEGIN');
  try {
    for (let i = 0; i < chunk.length; i++) {
      await c.query(
        'INSERT INTO outreach_sends (contact_id, template, subject, sent_by, provider_id) VALUES ($1, $2, $3, $4, $5)',
        [chunk[i].id, chunk[i].template, subjects[i].slice(0, 200), sentBy, ids[i] || null],
      );
    }
    await c.query('COMMIT');
  } catch (err) {
    await c.query('ROLLBACK').catch(() => {});
    throw err;
  }
}

async function recordRun(c: PoolClient, opts: { actorId?: string | null; actorName?: string }, sent: number, month: string, subject: string) {
  if (!sent) return;
  await recordAudit(c, {
    actorId: opts.actorId ?? null,
    actorUsername: opts.actorName ?? '(monthly letter)',
    targetId: null,
    targetUsername: sent === 1 ? '(1 friend)' : `(${sent} friends)`,
    action: 'send_outreach',
    detail: `${monthlyKey(month)}: ${subject}`.slice(0, 300),
  });
}
