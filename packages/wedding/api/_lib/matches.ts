// GENERATED from shared/portal/server/matches.ts by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import { createHash, randomInt } from 'crypto';
import type { Pool, PoolClient } from 'pg';
import { MAX_SAVE_BYTES } from './saves';

/**
 * Matches: one game played by several signed-in accounts, with the server running the rules.
 * See multiplayer-scope.md at the repo root for why and for the order of work.
 *
 * The single-player model (saves.ts) trusts the browser: it sends a whole state and the server
 * stores it. That cannot work between two people, because either browser could write any state. So
 * here a player sends one action; the server loads the match, checks the caller holds a seat, runs
 * the game's own pure reducer, and stores the result. The browser never writes state.
 *
 * Three tables (db/schema.sql, schema.ts):
 *  - matches: the game, its status, the host, the config, the authoritative state and its version;
 *  - match_seats: one row per human seat, holding the account in it (NULL while open, or once the
 *    account is deleted; what a game does with an empty seat in a running match is the game's rule);
 *  - match_actions: every accepted action in order. The log is the record of the match: replays,
 *    disputes and bug reports come from it, and the state can always be rebuilt from it.
 *
 * Kept apart from `games`, whose every query is scoped to one owner. A match has no one owner.
 *
 * What this file does not do, deliberately: sign-in and game access. Every caller of these
 * functions is an API handler that has already run requireUser and the game-access check, and passes
 * the verified user id. The seat checks here are the second half of that boundary: a signed-in
 * account with access to the game still cannot read or act in a match it does not sit in.
 *
 * Every function takes the game key and matches on it, so one game's handler can never reach
 * another game's match by id.
 */

export type MatchStatus = 'lobby' | 'active' | 'finished' | 'abandoned';

/** The rules a game hands the server. All three must be pure: no clock, no Math.random. */
export interface MatchRules {
  /**
   * The game's reducer from one seat's point of view. Returns the next state, or the same object
   * when the action is illegal for that seat (not its turn, not affordable, malformed): the same
   * convention every sim in this repo already follows.
   */
  apply(state: unknown, seat: number, action: unknown): unknown;
  /** True once the match is over; the match is then closed to further actions. */
  finished?(state: unknown): boolean;
  /** What one seat may see. Omitted: every seat sees the whole state. */
  view?(state: unknown, seat: number): unknown;
  /**
   * Who must act now, and a key that changes with every new turn (so a second turn in a row for the
   * same seat still counts as new). Null when no seat is waited on. Omitted: the match has no turns
   * to time, remind or show in lists.
   *
   * `{ seat }` for a game played in turn, one seat at a time. `{ seats }` for a game whose seats all
   * act in the same round (Banco's week): every seat still to send its orders, in any order. A seat
   * leaves the list once it has sent them; the key stays the round's, so the clock runs on for the
   * others. The round's clock, reminders and hand-over then work per seat.
   */
  turnOf?(state: unknown): { seat: number; key: string } | { seats: number[]; key: string } | null;
  /**
   * The seat's side handed to the computer for the rest of the match: when its player leaves, or runs
   * out of time. If it was that seat's turn, the computer plays it, and the match moves on to the next
   * seat that has a player. Returns the same object when it cannot be done. Omitted: seats cannot be
   * handed over, so a running match cannot be left.
   */
  retire?(state: unknown, seat: number, x: Kept & { why: 'left' | 'timeout' | 'closed' }): unknown;
  /** The match's name for lists, from its opening state. */
  title?(state: unknown): string;
  /**
   * Seats the others need not wait for though they are still in. A real-time game's relay is told of them, and
   * then `kept` is the save point it would begin from (null: from the opening).
   */
  idle?(state: unknown, kept?: unknown): number[];
  /** Seats whose word on the result is waited for, once another has given his: their list of matches says so. */
  awaited?(state: unknown): number[];
  /**
   * A match nobody has touched for a long time (`idleMs`: since the last action or save point): the state it
   * is settled in, or the same object to let it be. Asked when somebody (`seat`) opens it.
   */
  lapse?(state: unknown, idleMs: number, x: Kept & { seat: number }): unknown;
}
/** The last save point of the match, which every seat still played had agreed to; null where there is none. */
export interface Kept { kept: unknown }

/** Turn limits a host may choose, in hours. Null (no limit) is also allowed. */
export const TURN_LIMITS = [24, 72, 168] as const;

export interface SeatInfo {
  seat: number;
  userId: string | null;
  username: string | null;
  /** Set once the seat has been handed to the computer: its player left, or ran out of time. */
  retired: 'left' | 'timeout' | 'closed' | null;
}

export interface MatchInfo {
  id: string;
  game: string;
  status: MatchStatus;
  hostId: string | null;
  /** The caller's seat. */
  seat: number;
  seats: SeatInfo[];
  config: unknown;
  /** Null until the host starts the match. Already passed through `view` for the caller's seat. */
  state: unknown;
  version: number;
  /** Shown only while the match is in its lobby: there is no joining a running match. */
  inviteCode: string | null;
  createdAt: string;
  updatedAt: string;
  name: string | null;
  /** The host's turn limit in hours; null for none. */
  turnHours: number | null;
  /**
   * The seats the match waits on (several at once in a game played in rounds), and when the turn
   * began. `turnSeat` is the first of them, for screens that show one; null when nobody is waited on.
   */
  turnSeat: number | null;
  turnSeats: number[];
  turnSince: string | null;
  /** The server's clock when this was read, so a browser can count down without trusting its own. */
  serverTime: string;
}

/** Seats per match, counting the host. Computer players are the game's business and not seats. */
export const MIN_SEATS = 2;
export const MAX_SEATS = 8;
/** Lobby and running matches one account may sit in, per game. Finished ones do not count. */
export const MAX_OPEN_MATCHES = 10;
/** One action's JSON. Far above any real action, which is a few dozen bytes. */
export const MAX_ACTION_BYTES = 16 * 1024;

// No 0/O, 1/I/L: the code is read out and typed by people.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;
const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isMatchId(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

function newInviteCode(): string {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

/** An invite code as typed: spaces and dashes dropped, upper-cased. Null if it cannot be one. */
export function cleanInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  return CODE_RE.test(code) ? code : null;
}

async function tx<T>(db: Pool, run: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const out = await run(c);
    await c.query('COMMIT');
    return out;
  } catch (err) {
    await c.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    c.release();
  }
}

async function openMatchCount(c: PoolClient | Pool, game: string, userId: string): Promise<number> {
  const { rows } = await c.query(
    `SELECT COUNT(*)::int AS n FROM match_seats s JOIN matches m ON m.id = s.match_id
     WHERE s.user_id = $1 AND m.game = $2 AND m.status IN ('lobby', 'active') AND s.retired_at IS NULL`,
    [userId, game],
  );
  return rows[0].n;
}

// ---------------------------------------------------------------------------------------------
// Creating and joining
// ---------------------------------------------------------------------------------------------

export type CreateResult = { ok: true; id: string; inviteCode: string } | { ok: false; reason: 'bad_seats' | 'limit' };

/** A new match in its lobby, with the host in seat 0 and every other seat open. */
export async function createMatch(
  db: Pool,
  p: { game: string; hostId: string; seats: number; config: unknown; turnHours?: number | null },
): Promise<CreateResult> {
  if (!Number.isInteger(p.seats) || p.seats < MIN_SEATS || p.seats > MAX_SEATS) return { ok: false, reason: 'bad_seats' };
  const turnHours = (TURN_LIMITS as readonly number[]).includes(p.turnHours as number) ? (p.turnHours as number) : null;
  return tx(db, async c => {
    // Serialises this account's creates, so two at once cannot both pass the limit.
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`match-create:${p.hostId}`]);
    if ((await openMatchCount(c, p.game, p.hostId)) >= MAX_OPEN_MATCHES) return { ok: false, reason: 'limit' };
    for (let attempt = 0; ; attempt++) {
      const code = newInviteCode();
      // Savepoint so a code collision (unique index) can be retried without losing the transaction.
      await c.query('SAVEPOINT code');
      try {
        const { rows } = await c.query(
          `INSERT INTO matches (game, status, host_id, config, invite_code, seat_count, turn_hours)
           VALUES ($1, 'lobby', $2, $3::jsonb, $4, $5, $6) RETURNING id`,
          [p.game, p.hostId, JSON.stringify(p.config ?? null), code, p.seats, turnHours],
        );
        await c.query('RELEASE SAVEPOINT code');
        const id = rows[0].id as string;
        await c.query(
          `INSERT INTO match_seats (match_id, seat, user_id, joined_at)
           SELECT $1, s, CASE WHEN s = 0 THEN $2::uuid END, CASE WHEN s = 0 THEN NOW() END
           FROM generate_series(0, $3::int - 1) s`,
          [id, p.hostId, p.seats],
        );
        return { ok: true, id, inviteCode: code };
      } catch (err: any) {
        await c.query('ROLLBACK TO SAVEPOINT code');
        if (err.code !== '23505' || attempt >= 4) throw err;
      }
    }
  });
}

export type JoinResult =
  | { ok: true; id: string; seat: number }
  | { ok: false; reason: 'not_found' | 'full' | 'limit' };

/**
 * Takes the lowest open seat in the lobby the code names. Joining a match you already sit in
 * answers with your seat rather than an error, so a double click or a retry is harmless. A code for
 * another game, or for a match that has started, is not found: codes only work in their own lobby.
 */
export async function joinMatch(db: Pool, p: { game: string; code: string; userId: string }): Promise<JoinResult> {
  return tx(db, async c => {
    const { rows } = await c.query(
      `SELECT id FROM matches WHERE invite_code = $1 AND game = $2 AND status = 'lobby' FOR UPDATE`,
      [p.code, p.game],
    );
    if (!rows[0]) return { ok: false, reason: 'not_found' };
    const id = rows[0].id as string;
    const mine = await c.query('SELECT seat FROM match_seats WHERE match_id = $1 AND user_id = $2', [id, p.userId]);
    if (mine.rows[0]) return { ok: true, id, seat: mine.rows[0].seat };
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`match-create:${p.userId}`]);
    if ((await openMatchCount(c, p.game, p.userId)) >= MAX_OPEN_MATCHES) return { ok: false, reason: 'limit' };
    const { rows: seated } = await c.query(
      `UPDATE match_seats SET user_id = $2, joined_at = NOW()
       WHERE match_id = $1 AND seat = (SELECT MIN(seat) FROM match_seats WHERE match_id = $1 AND user_id IS NULL)
       RETURNING seat`,
      [id, p.userId],
    );
    if (!seated[0]) return { ok: false, reason: 'full' };
    await c.query('UPDATE matches SET version = version + 1 WHERE id = $1', [id]);
    return { ok: true, id, seat: seated[0].seat };
  });
}

export type LeaveResult = { ok: true; deleted: boolean } | { ok: false; reason: 'not_found' | 'started' };

/**
 * Leaving a lobby. The host leaving closes it (deletes it): a lobby nobody can start is no use.
 * Anyone else frees their seat. A running match is left with `retireSeat`, which hands the seat to
 * the computer; this answers 'started' for one.
 */
export async function leaveLobby(db: Pool, p: { game: string; matchId: string; userId: string }): Promise<LeaveResult> {
  if (!isMatchId(p.matchId)) return { ok: false, reason: 'not_found' };
  return tx(db, async c => {
    const { rows } = await c.query(
      `SELECT m.status, m.host_id FROM matches m JOIN match_seats s ON s.match_id = m.id
       WHERE m.id = $1 AND m.game = $2 AND s.user_id = $3 FOR UPDATE OF m`,
      [p.matchId, p.game, p.userId],
    );
    if (!rows[0]) return { ok: false, reason: 'not_found' };
    if (rows[0].status !== 'lobby') return { ok: false, reason: 'started' };
    if (rows[0].host_id === p.userId) {
      await c.query('DELETE FROM matches WHERE id = $1', [p.matchId]);
      return { ok: true, deleted: true };
    }
    await c.query('UPDATE match_seats SET user_id = NULL, joined_at = NULL WHERE match_id = $1 AND user_id = $2', [p.matchId, p.userId]);
    await c.query('UPDATE matches SET version = version + 1 WHERE id = $1', [p.matchId]);
    return { ok: true, deleted: false };
  });
}

export type StartResult =
  | { ok: true; version: number }
  | { ok: false; reason: 'not_found' | 'not_host' | 'started' | 'seats_open' | 'too_large' };

/**
 * The host starts a full lobby. `build` makes the opening state from the config, the account in
 * each seat (by seat index) and the match id; it must be pure, so any dice it needs come from a seed in the config.
 * The invite code is cleared: a running match cannot be joined.
 */
export async function startMatch(
  db: Pool,
  p: {
    game: string;
    matchId: string;
    userId: string;
    build: (config: unknown, seats: SeatInfo[], matchId: string) => unknown;
    rules: MatchRules;
  },
): Promise<StartResult> {
  if (!isMatchId(p.matchId)) return { ok: false, reason: 'not_found' };
  return tx(db, async c => {
    const { rows } = await c.query(
      `SELECT m.status, m.host_id, m.config FROM matches m JOIN match_seats s ON s.match_id = m.id
       WHERE m.id = $1 AND m.game = $2 AND s.user_id = $3 FOR UPDATE OF m`,
      [p.matchId, p.game, p.userId],
    );
    if (!rows[0]) return { ok: false, reason: 'not_found' };
    if (rows[0].host_id !== p.userId) return { ok: false, reason: 'not_host' };
    if (rows[0].status !== 'lobby') return { ok: false, reason: 'started' };
    const seats = await seatsOf(c, p.matchId);
    if (seats.some(s => !s.userId)) return { ok: false, reason: 'seats_open' };
    const opening = p.build(rows[0].config, seats, p.matchId);
    const json = JSON.stringify(opening ?? null);
    if (Buffer.byteLength(json, 'utf8') > MAX_SAVE_BYTES) return { ok: false, reason: 'too_large' };
    const name = p.rules.title ? String(p.rules.title(opening) ?? '').slice(0, 60) || null : null;
    const { rows: up } = await c.query(
      `UPDATE matches SET status = 'active', state = $2::jsonb, invite_code = NULL, version = version + 1, name = $3
       WHERE id = $1 RETURNING version`,
      [p.matchId, json, name],
    );
    await stampTurn(c, p.matchId, opening, p.rules);
    return { ok: true, version: up[0].version };
  });
}

// ---------------------------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------------------------

/**
 * Records whose turn the state says it is. A new turn (a different key) restarts its clock; the same
 * turn keeps it, so a player's own moves within a turn do not buy them more time, and a seat that has
 * sent its orders in a round does not restart the others'. Reminders are per seat and per key
 * (match_seats.nudged_key, turnNudges.ts), so a new key needs no clearing here. SET reads the row as
 * it was, so the comparison sees the old key.
 */
/** Whose turn it is after a change, as a client needs it to draw the turn clock. */
export interface TurnStamp {
  turnSeat: number | null;
  turnSeats: number[];
  turnSince: string | null;
  serverTime: string;
}

/**
 * The seats `turnOf` names, as a sorted list of distinct whole numbers; anything else a game's rule
 * might return is dropped, so a bad rule cannot put junk in the table.
 */
export function waitingSeats(t: ReturnType<NonNullable<MatchRules['turnOf']>>): number[] {
  if (!t) return [];
  const raw = 'seats' in t ? t.seats : [t.seat];
  return [...new Set(raw.filter(x => Number.isInteger(x) && x >= 0 && x < 100))].sort((a, b) => a - b);
}

async function stampTurn(c: PoolClient, matchId: string, state: unknown, rules: MatchRules): Promise<TurnStamp> {
  const t = rules.turnOf ? rules.turnOf(state) : null;
  const seats = waitingSeats(t);
  const key = t && seats.length ? String(t.key).slice(0, 64) : null;
  const { rows } = await c.query(
    `UPDATE matches SET
       turn_since = CASE WHEN $3::text IS NULL THEN NULL WHEN turn_key IS DISTINCT FROM $3 THEN NOW() ELSE turn_since END,
       turn_seat = ($2::smallint[])[1], turn_seats = $2::smallint[], turn_key = $3
     WHERE id = $1
     RETURNING turn_seats, turn_since, NOW() AS server_time`,
    [matchId, seats, key],
  );
  const r = rows[0] ?? {};
  const turnSeats: number[] = r.turn_seats ?? [];
  return {
    turnSeat: turnSeats[0] ?? null,
    turnSeats,
    turnSince: r.turn_since ? new Date(r.turn_since).toISOString() : null,
    serverTime: new Date(r.server_time ?? Date.now()).toISOString(),
  };
}

export type ActionResult =
  | ({ ok: true; version: number; seq: number; status: MatchStatus; state: unknown } & TurnStamp)
  | { ok: false; reason: 'not_found' | 'not_active' | 'illegal' | 'too_large' | 'stale' | 'retired' };

/**
 * One seat's action. Runs under a row lock on the match, so actions are applied strictly one after
 * another however many arrive at once. `expectedVersion`, if given, must match: a player acting on a
 * board that has since changed is told so, not given a move they did not see the consequences of.
 * The returned state is already passed through `rules.view` for the caller's seat.
 */
export async function applyMatchAction(
  db: Pool,
  p: { game: string; matchId: string; userId: string; action: unknown; expectedVersion?: unknown; rules: MatchRules },
): Promise<ActionResult> {
  if (!isMatchId(p.matchId)) return { ok: false, reason: 'not_found' };
  if (p.action === null || typeof p.action !== 'object' || Array.isArray(p.action)) return { ok: false, reason: 'illegal' };
  const actionJson = JSON.stringify(p.action);
  if (Buffer.byteLength(actionJson, 'utf8') > MAX_ACTION_BYTES) return { ok: false, reason: 'too_large' };
  return tx(db, async c => {
    const { rows } = await c.query(
      `SELECT m.status, m.state, m.version, s.seat, s.retired_at FROM matches m JOIN match_seats s ON s.match_id = m.id
       WHERE m.id = $1 AND m.game = $2 AND s.user_id = $3 FOR UPDATE OF m`,
      [p.matchId, p.game, p.userId],
    );
    const row = rows[0];
    if (!row) return { ok: false, reason: 'not_found' };
    if (row.status !== 'active') return { ok: false, reason: 'not_active' };
    if (row.retired_at) return { ok: false, reason: 'retired' };
    if (Number.isInteger(p.expectedVersion) && p.expectedVersion !== row.version) return { ok: false, reason: 'stale' };
    const next = p.rules.apply(row.state, row.seat, JSON.parse(actionJson));
    if (next === row.state) return { ok: false, reason: 'illegal' };
    const json = JSON.stringify(next ?? null);
    if (Buffer.byteLength(json, 'utf8') > MAX_SAVE_BYTES) return { ok: false, reason: 'too_large' };
    const status: MatchStatus = p.rules.finished?.(next) ? 'finished' : 'active';
    const { rows: seqRows } = await c.query(
      `INSERT INTO match_actions (match_id, seq, seat, action)
       SELECT $1, COALESCE(MAX(seq), 0) + 1, $2, $3::jsonb FROM match_actions WHERE match_id = $1
       RETURNING seq`,
      [p.matchId, row.seat, actionJson],
    );
    const { rows: up } = await c.query(
      `UPDATE matches SET state = $2::jsonb, status = $3, version = version + 1 WHERE id = $1 RETURNING version`,
      [p.matchId, json, status],
    );
    const turn = await stampTurn(c, p.matchId, next, p.rules);
    const state = p.rules.view ? p.rules.view(next, row.seat) : next;
    return { ok: true, version: up[0].version, seq: seqRows[0].seq, status, state, ...turn };
  });
}

export type RetireResult =
  | { ok: true; version: number; status: MatchStatus }
  | { ok: false; reason: 'not_found' | 'not_active' | 'retired' | 'illegal' | 'no_limit' | 'not_late' | 'too_large' };

/**
 * Hands a seat to the computer for the rest of the match (`rules.retire`), logged as an action like
 * any move so the record stays complete. Two ways in:
 *  - 'left': the caller leaves a running match; their own seat is handed over.
 *  - 'timeout': another seated player hands over the seat whose turn it is, once that turn has run
 *    past the limit the host chose. Only the seat on turn, only past the limit, never one's own.
 * The player keeps their place in the list and can still watch, but can no longer move. A match in
 * which no seat has a player left is abandoned.
 */
export async function retireSeat(
  db: Pool,
  p: { game: string; matchId: string; userId: string; why: 'left' | 'timeout' | 'closed'; seat?: unknown; /** The relay's signed word for it: another seat may be named. */ proven?: boolean; rules: MatchRules },
): Promise<RetireResult> {
  if (!isMatchId(p.matchId) || !p.rules.retire) return { ok: false, reason: 'not_found' };
  return tx(db, async c => {
    const { rows } = await c.query(
      `SELECT m.status, m.state, m.turn_hours, m.turn_seats, s.seat, s.retired_at,
              (m.turn_since + make_interval(hours => m.turn_hours::int)) <= NOW() AS late
       FROM matches m JOIN match_seats s ON s.match_id = m.id
       WHERE m.id = $1 AND m.game = $2 AND s.user_id = $3 FOR UPDATE OF m`,
      [p.matchId, p.game, p.userId],
    );
    const row = rows[0];
    if (!row) return { ok: false, reason: 'not_found' };
    if (row.status !== 'active') return { ok: false, reason: 'not_active' };
    if (row.retired_at) return { ok: false, reason: 'retired' };
    let target: number = row.seat;
    if (p.why === 'timeout') {
      if (row.turn_hours === null) return { ok: false, reason: 'no_limit' };
      // Only a seat the match is waiting on, and never one's own.
      const waiting: number[] = row.turn_seats ?? [];
      if (!Number.isInteger(p.seat) || p.seat === row.seat || !waiting.includes(p.seat as number)) return { ok: false, reason: 'illegal' };
      if (!row.late) return { ok: false, reason: 'not_late' };
      target = p.seat as number;
    }
    // Out by the relay's signed word (checked by the caller, matchApi.ts): any seat still in.
    if (p.why === 'closed' || p.proven) {
      if (!Number.isInteger(p.seat)) return { ok: false, reason: 'illegal' };
      target = p.seat as number;
    }
    const seatRow = await c.query('SELECT retired_at FROM match_seats WHERE match_id = $1 AND seat = $2', [p.matchId, target]);
    if (!seatRow.rows[0] || seatRow.rows[0].retired_at) return { ok: false, reason: 'illegal' };
    const { rows: cp } = await c.query('SELECT state FROM match_checkpoints WHERE match_id = $1', [p.matchId]);
    const next = p.rules.retire!(row.state, target, { why: p.why, kept: cp[0]?.state ?? null });
    if (next === row.state) return { ok: false, reason: 'illegal' };
    const json = JSON.stringify(next ?? null);
    if (Buffer.byteLength(json, 'utf8') > MAX_SAVE_BYTES) return { ok: false, reason: 'too_large' };
    await c.query(
      `INSERT INTO match_actions (match_id, seq, seat, action)
       SELECT $1, COALESCE(MAX(seq), 0) + 1, $2, $3::jsonb FROM match_actions WHERE match_id = $1`,
      [p.matchId, target, JSON.stringify({ type: '@retire', why: p.why })],
    );
    await c.query(`UPDATE match_seats SET retired_at = NOW(), retired_why = $3 WHERE match_id = $1 AND seat = $2`, [p.matchId, target, p.why]);
    const { rows: left } = await c.query(
      `SELECT COUNT(*)::int AS n FROM match_seats WHERE match_id = $1 AND user_id IS NOT NULL AND retired_at IS NULL`,
      [p.matchId],
    );
    const status: MatchStatus = p.rules.finished?.(next) ? 'finished' : left[0].n === 0 ? 'abandoned' : 'active';
    const { rows: up } = await c.query(
      `UPDATE matches SET state = $2::jsonb, status = $3, version = version + 1 WHERE id = $1 RETURNING version`,
      [p.matchId, json, status],
    );
    await stampTurn(c, p.matchId, next, p.rules);
    return { ok: true, version: up[0].version, status };
  });
}

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

async function seatsOf(c: PoolClient | Pool, matchId: string): Promise<SeatInfo[]> {
  const { rows } = await c.query(
    `SELECT s.seat, s.user_id, u.username, s.retired_why FROM match_seats s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.match_id = $1 ORDER BY s.seat`,
    [matchId],
  );
  return rows.map(r => ({ seat: r.seat, userId: r.user_id, username: r.username, retired: r.retired_why ?? null }));
}

/** Settles a match left lying, by the game's own rule (`rules.lapse`), for somebody who sits in it. */
async function settleLapsed(db: Pool, p: { game: string; matchId: string; userId: string; lapse: NonNullable<MatchRules['lapse']> }): Promise<void> {
  const look = `SELECT m.state, s.seat, (SELECT c.state FROM match_checkpoints c WHERE c.match_id = m.id) AS kept, (EXTRACT(EPOCH FROM NOW() - GREATEST(m.created_at,
      (SELECT MAX(a.at) FROM match_actions a WHERE a.match_id = m.id), (SELECT c.updated_at FROM match_checkpoints c WHERE c.match_id = m.id))) * 1000)::float8 AS idle
    FROM matches m JOIN match_seats s ON s.match_id = m.id WHERE m.id = $1 AND m.game = $2 AND s.user_id = $3 AND m.status = 'active'`;
  const args = [p.matchId, p.game, p.userId];
  const due = (rows: { state: unknown; idle: number; seat: number; kept: unknown }[]) => { const next = rows[0] && p.lapse(rows[0].state, rows[0].idle, { seat: rows[0].seat, kept: rows[0].kept }); return rows[0] && next !== rows[0].state ? next : null; };
  if (!due((await db.query(look, args)).rows)) return;
  await tx(db, async c => {
    const next = due((await c.query(`${look} FOR UPDATE OF m`, args)).rows);
    if (!next) return;
    await c.query(
      `INSERT INTO match_actions (match_id, seq, seat, action)
       SELECT $1, COALESCE(MAX(a.seq), 0) + 1, (SELECT seat FROM match_seats WHERE match_id = $1 AND user_id = $2), $3::jsonb FROM match_actions a WHERE a.match_id = $1`,
      [p.matchId, p.userId, JSON.stringify({ type: '@lapse' })],
    );
    await c.query(`UPDATE matches SET state = $2::jsonb, status = 'finished', version = version + 1 WHERE id = $1`, [p.matchId, JSON.stringify(next)]);
  });
}

/**
 * One match, for an account that sits in it; null for anyone else, exactly as for a match that does
 * not exist, so a guessed id reveals nothing. The game's rules are required, not just its view, so a
 * handler cannot forget the view and hand every seat the whole state. `sinceVersion`: if the match is still at that version,
 * answers 'unchanged' without the state, which is what a waiting player polls with.
 */
export async function getMatch(
  db: Pool,
  p: { game: string; matchId: string; userId: string; rules: MatchRules; sinceVersion?: unknown },
): Promise<MatchInfo | 'unchanged' | null> {
  if (!isMatchId(p.matchId)) return null;
  if (p.rules.lapse) await settleLapsed(db, { ...p, lapse: p.rules.lapse });
  const { rows } = await db.query(
    `SELECT m.*, s.seat, NOW() AS server_time FROM matches m JOIN match_seats s ON s.match_id = m.id
     WHERE m.id = $1 AND m.game = $2 AND s.user_id = $3`,
    [p.matchId, p.game, p.userId],
  );
  const m = rows[0];
  if (!m) return null;
  if (Number.isInteger(p.sinceVersion) && p.sinceVersion === m.version) return 'unchanged';
  return {
    id: m.id,
    game: m.game,
    status: m.status,
    hostId: m.host_id,
    seat: m.seat,
    seats: await seatsOf(db, m.id),
    config: m.config,
    state: m.state === null ? null : p.rules.view ? p.rules.view(m.state, m.seat) : m.state,
    version: m.version,
    inviteCode: m.status === 'lobby' ? m.invite_code : null,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
    name: m.name,
    turnHours: m.turn_hours,
    turnSeat: m.status === 'active' ? (m.turn_seats ?? [])[0] ?? null : null,
    turnSeats: m.status === 'active' ? m.turn_seats ?? [] : [],
    turnSince: m.status === 'active' && m.turn_since ? new Date(m.turn_since).toISOString() : null,
    serverTime: new Date(m.server_time).toISOString(),
  };
}

export interface MatchSummary {
  id: string;
  status: MatchStatus;
  seat: number;
  isHost: boolean;
  players: (string | null)[];
  version: number;
  updatedAt: string;
  name: string | null;
  /** True when the match is waiting on this account. */
  yourTurn: boolean;
  /** Set once this account's own seat was handed to the computer. */
  retired: 'left' | 'timeout' | 'closed' | null;
  /** Another seat has said how it ended, and this account's word is waited for. */
  awaited?: boolean;
}

/** The matches an account sits in for one game, most recently changed first. No state. */
export async function listMatches(db: Pool, p: { game: string; userId: string; awaited?: MatchRules['awaited'] }): Promise<MatchSummary[]> {
  const { rows } = await db.query(
    `SELECT m.id, m.status, m.host_id, m.version, m.updated_at, m.name, s.seat, s.retired_why,${p.awaited ? " CASE WHEN m.status = 'active' THEN m.state END AS state," : ''}
            (m.status = 'active' AND s.seat = ANY(m.turn_seats) AND s.retired_at IS NULL) AS your_turn,
            (SELECT json_agg(u.username ORDER BY o.seat) FROM match_seats o LEFT JOIN users u ON u.id = o.user_id
             WHERE o.match_id = m.id) AS players
     FROM matches m JOIN match_seats s ON s.match_id = m.id
     WHERE s.user_id = $1 AND m.game = $2
     ORDER BY (m.status = 'active' AND s.seat = ANY(m.turn_seats) AND s.retired_at IS NULL) DESC, m.updated_at DESC LIMIT 50`,
    [p.userId, p.game],
  );
  return rows.map(r => ({
    id: r.id,
    status: r.status,
    seat: r.seat,
    isHost: r.host_id === p.userId,
    players: r.players ?? [],
    version: r.version,
    updatedAt: r.updated_at,
    name: r.name,
    yourTurn: r.your_turn === true,
    retired: r.retired_why ?? null,
    ...(p.awaited && r.state && p.awaited(r.state).includes(r.seat) ? { awaited: true } : {}),
  }));
}

/**
 * The accepted actions of a match in order, for a replay, to an account that sits in it, and only
 * once the match is over. During play the log would bypass `rules.view`: in a game with hidden
 * information, another seat's actions say what that seat can see and is doing.
 */
export async function matchLog(
  db: Pool,
  p: { game: string; matchId: string; userId: string },
): Promise<{ seq: number; seat: number; action: unknown; at: string }[] | null> {
  if (!isMatchId(p.matchId)) return null;
  const { rowCount } = await db.query(
    `SELECT 1 FROM matches m JOIN match_seats s ON s.match_id = m.id
     WHERE m.id = $1 AND m.game = $2 AND s.user_id = $3 AND m.status IN ('finished', 'abandoned')`,
    [p.matchId, p.game, p.userId],
  );
  if (!rowCount) return null;
  const { rows } = await db.query('SELECT seq, seat, action, at FROM match_actions WHERE match_id = $1 ORDER BY seq', [p.matchId]);
  return rows;
}

// ---------------------------------------------------------------------------------------------
// Save points of a game played in lockstep through the relay (op=checkpoint)
// ---------------------------------------------------------------------------------------------

/** The whole of a value in one text, whatever order its keys came in: what two seats' games are compared by. */
function digest(v: unknown): string {
  const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted((x as Record<string, unknown>)[k])])) : x);
  return createHash('sha256').update(JSON.stringify(sorted(v)) ?? 'null').digest('base64url');
}

/** The largest saved state the portal keeps for one match. */
export const MAX_CHECKPOINT_BYTES = 512 * 1024;

export type CheckpointResult =
  | { ok: true; tick: number }
  | { ok: false; reason: 'not_found' | 'not_active' | 'retired' | 'too_large' | 'mismatch' | 'illegal' };

/**
 * A seat's word on the game at a tick: its fingerprint, and the game itself. The save point is moved on only
 * when every seat still in has sent the very same game for that same tick: the portal checks each against the
 * fingerprint claimed for it (`hashOf`, the game's stateHash), and compares them with one another by its own
 * SHA-256 of the whole (`plain`, keys in one order), never by the fingerprint, which is short enough for
 * somebody to search for another game with the same one. So nobody can plant a game the others did not play,
 * whoever sends first: the worst a seat can do is to agree to nothing, and then no save point is kept. A claim
 * without the game counts for nothing until the game comes with it.
 */
export async function saveCheckpoint(
  db: Pool,
  p: { game: string; matchId: string; userId: string; tick: unknown; hash: unknown; state?: unknown; hashOf: (state: unknown) => string | null; plain?: (state: unknown) => unknown; idle?: MatchRules['idle'] },
): Promise<CheckpointResult> {
  if (!isMatchId(p.matchId)) return { ok: false, reason: 'not_found' };
  if (!Number.isInteger(p.tick) || (p.tick as number) < 0 || (p.tick as number) > 2147483647 || typeof p.hash !== 'string' || p.hash.length > 64) return { ok: false, reason: 'illegal' };
  const tick = p.tick as number;
  const hash = p.hash;
  let whole: string | null = null;
  if (p.state !== undefined) {
    if (JSON.stringify(p.state).length > MAX_CHECKPOINT_BYTES) return { ok: false, reason: 'too_large' };
    if (p.hashOf(p.state) !== hash) return { ok: false, reason: 'mismatch' };
    whole = digest(p.plain ? p.plain(p.state) : p.state);
  }
  return tx(db, async c => {
    const { rows: m } = await c.query(`SELECT status, state FROM matches WHERE id = $1 AND game = $2 FOR UPDATE`, [p.matchId, p.game]);
    if (!m[0]) return { ok: false, reason: 'not_found' } as const;
    const { rows: seats } = await c.query(`SELECT seat, user_id, retired_at FROM match_seats WHERE match_id = $1 ORDER BY seat`, [p.matchId]);
    const mine = seats.find(x => x.user_id === p.userId);
    if (!mine) return { ok: false, reason: 'not_found' } as const;
    if (m[0].status !== 'active') return { ok: false, reason: 'not_active' } as const;
    if (mine.retired_at) return { ok: false, reason: 'retired' } as const;
    await c.query(`INSERT INTO match_checkpoints (match_id) VALUES ($1) ON CONFLICT (match_id) DO NOTHING`, [p.matchId]);
    const { rows: cp } = await c.query(`SELECT tick, claims FROM match_checkpoints WHERE match_id = $1 FOR UPDATE`, [p.matchId]);
    const claims: Record<string, [number, string, string?]> = cp[0].claims ?? {};
    const committed: number = cp[0].tick;
    if (tick <= committed) return { ok: true, tick: committed } as const;
    claims[String(mine.seat)] = whole ? [tick, hash, whole] : [tick, hash];
    // The seat that completes the agreement has the game in its hand, and it is the one they all sent.
    // Whoever nobody waits for (rules.idle) need not have sent it, but a different game from him for the same tick still stops it.
    const idle = p.idle?.(m[0].state) ?? [];
    const agreed = whole !== null && seats.filter(x => !x.retired_at).every(x => { const k = claims[String(x.seat)]; return k?.[0] === tick ? k[2] === whole : idle.includes(x.seat); });
    if (agreed) {
      await c.query(
        `UPDATE match_checkpoints SET tick = $2, hash = $3, state = $4, claims = $5, pending = NULL, updated_at = NOW() WHERE match_id = $1`,
        [p.matchId, tick, hash, JSON.stringify(p.state), JSON.stringify(claims)],
      );
    } else await c.query(`UPDATE match_checkpoints SET claims = $2, updated_at = NOW() WHERE match_id = $1`, [p.matchId, JSON.stringify(claims)]);
    return { ok: true, tick: agreed ? tick : committed } as const;
  });
}

/** The match's save point, for a seat holder: the tick, fingerprint and state, or tick 0 and none. */
export async function readCheckpoint(
  db: Pool, p: { game: string; matchId: string; userId: string },
): Promise<{ tick: number; hash: string | null; state: unknown } | null> {
  if (!isMatchId(p.matchId)) return null;
  const { rows } = await db.query(
    `SELECT c.tick, c.hash, c.state FROM matches m JOIN match_seats s ON s.match_id = m.id AND s.user_id = $3
     LEFT JOIN match_checkpoints c ON c.match_id = m.id WHERE m.id = $1 AND m.game = $2`,
    [p.matchId, p.game, p.userId],
  );
  if (!rows[0]) return null;
  return { tick: rows[0].tick ?? 0, hash: rows[0].hash ?? null, state: rows[0].state ?? null };
}
