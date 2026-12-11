// GENERATED from shared/portal/server/matches.ts by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import { randomInt } from 'crypto';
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
}

export interface SeatInfo {
  seat: number;
  userId: string | null;
  username: string | null;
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
     WHERE s.user_id = $1 AND m.game = $2 AND m.status IN ('lobby', 'active')`,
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
  p: { game: string; hostId: string; seats: number; config: unknown },
): Promise<CreateResult> {
  if (!Number.isInteger(p.seats) || p.seats < MIN_SEATS || p.seats > MAX_SEATS) return { ok: false, reason: 'bad_seats' };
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
          `INSERT INTO matches (game, status, host_id, config, invite_code, seat_count)
           VALUES ($1, 'lobby', $2, $3::jsonb, $4, $5) RETURNING id`,
          [p.game, p.hostId, JSON.stringify(p.config ?? null), code, p.seats],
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
 * Anyone else frees their seat. Leaving a running match is a rule each game has to decide (who
 * takes the seat over, whether it counts as a loss), so it is refused here until one does.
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
    const json = JSON.stringify(p.build(rows[0].config, seats, p.matchId) ?? null);
    if (Buffer.byteLength(json, 'utf8') > MAX_SAVE_BYTES) return { ok: false, reason: 'too_large' };
    const { rows: up } = await c.query(
      `UPDATE matches SET status = 'active', state = $2::jsonb, invite_code = NULL, version = version + 1
       WHERE id = $1 RETURNING version`,
      [p.matchId, json],
    );
    return { ok: true, version: up[0].version };
  });
}

// ---------------------------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------------------------

export type ActionResult =
  | { ok: true; version: number; seq: number; status: MatchStatus; state: unknown }
  | { ok: false; reason: 'not_found' | 'not_active' | 'illegal' | 'too_large' | 'stale' };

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
      `SELECT m.status, m.state, m.version, s.seat FROM matches m JOIN match_seats s ON s.match_id = m.id
       WHERE m.id = $1 AND m.game = $2 AND s.user_id = $3 FOR UPDATE OF m`,
      [p.matchId, p.game, p.userId],
    );
    const row = rows[0];
    if (!row) return { ok: false, reason: 'not_found' };
    if (row.status !== 'active') return { ok: false, reason: 'not_active' };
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
    const state = p.rules.view ? p.rules.view(next, row.seat) : next;
    return { ok: true, version: up[0].version, seq: seqRows[0].seq, status, state };
  });
}

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

async function seatsOf(c: PoolClient | Pool, matchId: string): Promise<SeatInfo[]> {
  const { rows } = await c.query(
    `SELECT s.seat, s.user_id, u.username FROM match_seats s LEFT JOIN users u ON u.id = s.user_id
     WHERE s.match_id = $1 ORDER BY s.seat`,
    [matchId],
  );
  return rows.map(r => ({ seat: r.seat, userId: r.user_id, username: r.username }));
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
  const { rows } = await db.query(
    `SELECT m.*, s.seat FROM matches m JOIN match_seats s ON s.match_id = m.id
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
}

/** The matches an account sits in for one game, most recently changed first. No state. */
export async function listMatches(db: Pool, p: { game: string; userId: string }): Promise<MatchSummary[]> {
  const { rows } = await db.query(
    `SELECT m.id, m.status, m.host_id, m.version, m.updated_at, s.seat,
            (SELECT json_agg(u.username ORDER BY o.seat) FROM match_seats o LEFT JOIN users u ON u.id = o.user_id
             WHERE o.match_id = m.id) AS players
     FROM matches m JOIN match_seats s ON s.match_id = m.id
     WHERE s.user_id = $1 AND m.game = $2
     ORDER BY m.updated_at DESC LIMIT 50`,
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
