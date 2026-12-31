// GENERATED from shared/portal/client/matchClient.ts by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import { readJson } from './apiReply';
import { getToken } from './session';

/**
 * The browser side of online play: typed calls to /api/play/<game>?op=... (the server half is
 * shared/portal/server/matchApi.ts). One client for every game, because the requests are the same
 * for every game; only the state inside a match differs, which is the type parameter.
 *
 * Every call answers a MatchReply rather than throwing: a refusal from the server (not your turn,
 * the match is full, the board has moved on) is an ordinary outcome the screen shows, not an error.
 */

export interface MatchSeat {
  seat: number;
  userId: string | null;
  username: string | null;
  /** Set once the seat is the computer's: its player left, or ran out of time. */
  retired: 'left' | 'timeout' | 'closed' | null;
}

export type MatchStatus = 'lobby' | 'active' | 'finished' | 'abandoned';

export interface MatchView<S> {
  id: string;
  game: string;
  status: MatchStatus;
  hostId: string | null;
  /** The caller's seat. */
  seat: number;
  seats: MatchSeat[];
  config: unknown;
  /** Null until the host starts the match. */
  state: S | null;
  version: number;
  /** Only while the match is in its lobby. */
  inviteCode: string | null;
  createdAt: string;
  updatedAt: string;
  /** Set at the start: the game's own name for the board. */
  name: string | null;
  /** Hours a player has for one turn; null for no limit. */
  turnHours: number | null;
  /** The seat the match waits on, and since when; null when nobody (finished, or the computer's turn). */
  turnSeat: number | null;
  /** Every seat waited on: several at once in a game played in rounds. `turnSeat` is the first. */
  turnSeats: number[];
  turnSince: string | null;
  /** The server's clock when it answered, so a wrong clock in the browser cannot misreport the time left. */
  serverTime: string;
}

export interface MatchSummary {
  /** Another seat has said how it ended, and this account's word is waited for. */
  awaited?: boolean;
  id: string;
  status: MatchStatus;
  seat: number;
  isHost: boolean;
  players: (string | null)[];
  version: number;
  updatedAt: string;
  name: string | null;
  /** The match waits on you. Such matches come first in the list. */
  yourTurn: boolean;
  /** Set if your seat is the computer's now. */
  retired: 'left' | 'timeout' | 'closed' | null;
}

export type MatchReply<T> =
  | { ok: true; data: T }
  /** status 0: the request never reached the server. `code` names the server's reason, if any. */
  | { ok: false; status: number; message: string; code?: string };

/** How often a waiting player asks whether anything has changed. A "no change" reply is tiny. */
export const POLL_MS = 3000;

const BASE = (import.meta as unknown as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? '';

async function call<T>(slug: string, method: 'GET' | 'POST', query: Record<string, string>, body?: unknown): Promise<MatchReply<T>> {
  const token = getToken();
  // Every match request needs a session: without one, say so rather than ask a server that would refuse
  // (and, in a development server with no API behind it, log a failed request on every lobby).
  if (!token) return { ok: false, status: 401, message: 'Your sign-in has expired. Sign in again to keep playing.', code: 'signed_out' };
  const url = `${BASE}/api/play/${slug}?${new URLSearchParams(query)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    return { ok: false, status: 0, message: 'Network error: check your connection and try again.' };
  }
  const data = await readJson(res);
  if (res.ok && data) return { ok: true, data: data as T };
  if (res.status === 401) return { ok: false, status: 401, message: 'Your sign-in has expired. Sign in again to keep playing.', code: 'signed_out' };
  return {
    ok: false,
    status: res.status,
    message: typeof data?.message === 'string' ? data.message : `The server failed (error ${res.status}). Try again in a moment.`,
    ...(typeof data?.code === 'string' ? { code: data.code } : {}),
  };
}

/** The match requests for one game, by its URL slug ('thrash-margin', 'tea-race', ...). */
export function matchApi<S>(slug: string) {
  return {
    list: () => call<{ matches: MatchSummary[] }>(slug, 'GET', { op: 'list' }),
    /** With `since`, answers { unchanged: true } while the match is still at that version. */
    get: (id: string, since?: number) =>
      call<{ match?: MatchView<S>; unchanged?: true }>(slug, 'GET', { op: 'get', match: id, ...(since !== undefined ? { since: String(since) } : {}) }),
    /** `turnHours`: one of TURN_LIMITS' hours, or null for no limit. */
    create: (config: unknown, turnHours: number | null = DEFAULT_TURN_HOURS) =>
      call<{ matchId: string; inviteCode: string }>(slug, 'POST', { op: 'create' }, { config, turnHours }),
    join: (code: string) => call<{ matchId: string; seat: number }>(slug, 'POST', { op: 'join' }, { code }),
    start: (id: string) => call<{ version: number }>(slug, 'POST', { op: 'start', match: id }),
    /** In the lobby, gives up the seat (the host closes it). Once started, the computer takes the seat. */
    leave: (id: string) => call<{ deleted: boolean; version?: number; status?: MatchStatus }>(slug, 'POST', { op: 'leave', match: id }),
    /** Hands the seat on turn to the computer, once its time is up. */
    handover: (id: string, seat: number) => call<{ version: number; status: MatchStatus }>(slug, 'POST', { op: 'handover', match: id }, { seat }),
    /** A game played in lockstep (Fireline): this seat's ticket to the relay, and where the relay is. */
    ticket: (id: string) => call<{ ticket: string; url: string; seat: number; expires: number }>(slug, 'POST', { op: 'ticket', match: id }),
    /** A real-time game's table calls the seats it waits for (an email each, at most every half hour). */
    summon: (id: string, seats: number[]) => call<{ status: string; emailed: string[] }>(slug, 'POST', { op: 'summon', match: id }, { seats }),
    /** The relay closed a seat out: its signed word, passed on so the portal retires the seat. */
    closeOut: (id: string, seat: number, proof: string) => call<{ version: number }>(slug, 'POST', { op: 'closeout', match: id }, { seat, proof }),
    /** A game with save points (the House): the agreed one, or tick 0 and no state before the first. */
    savePoint: (id: string) => call<{ tick: number; hash: string | null; state: unknown }>(slug, 'GET', { op: 'checkpoint', match: id }),
    /** This seat's word on the game at a tick, with the game itself; kept once every seat still in agrees. */
    checkpoint: (id: string, tick: number, hash: string, state?: unknown) =>
      call<{ tick: number }>(slug, 'POST', { op: 'checkpoint', match: id }, { tick, hash, ...(state !== undefined ? { state } : {}) }),
    /** `version`: the board this move was made on, refused if it has moved since. Omitted in a game played
     * in rounds, where other houses' orders move the match while this one gives its own. */
    act: (id: string, action: unknown, version?: number) =>
      call<{ version: number; seq: number; status: MatchStatus; state: S } & Pick<MatchView<S>, 'turnSeat' | 'turnSeats' | 'turnSince' | 'serverTime'>>(
        slug, 'POST', { op: 'act', match: id }, { action, version },
      ),
  };
}

/** The turn limits a host may pick (the server refuses any other, meaning no limit). */
export const TURN_LIMITS: { hours: number | null; label: string }[] = [
  { hours: 24, label: 'A day' },
  { hours: 72, label: 'Three days' },
  { hours: 168, label: 'A week' },
  { hours: null, label: 'No limit' },
];
export const DEFAULT_TURN_HOURS = 72;

/**
 * "3 days", "5 hours", "20 minutes", "under a minute": a length of time as people say it. Time
 * waited rounds down; time left (`up`) rounds up, so a fresh day reads "24 hours", not "23".
 */
export function spoken(ms: number, up = false): string {
  const round = up ? Math.ceil : Math.floor;
  const m = round(Math.max(0, ms) / 60000);
  if (m < 1) return 'under a minute';
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'}`;
  const h = round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'}`;
  return `${round(h / 24)} days`;
}

export interface TurnClock {
  /** How long the seat on turn has had it. */
  waitedMs: number;
  /** Time left before the seat may be handed over; null with no limit. */
  leftMs: number | null;
  /** The limit has passed. */
  late: boolean;
}

/**
 * The clock on the seat the match waits on, measured against the server's time when it answered plus
 * the time since, so a browser whose clock is wrong still shows the right figure. Null when nobody is
 * on turn. `receivedAt` is Date.now() when the reply arrived; `now` is Date.now() at drawing time.
 */
export function turnClock(
  m: Pick<MatchView<unknown>, 'turnSince' | 'turnHours' | 'serverTime'>,
  receivedAt: number,
  now: number,
): TurnClock | null {
  if (!m.turnSince) return null;
  const serverNow = Date.parse(m.serverTime) + (now - receivedAt);
  const waitedMs = Math.max(0, serverNow - Date.parse(m.turnSince));
  if (m.turnHours === null) return { waitedMs, leftMs: null, late: false };
  const leftMs = m.turnHours * 3600000 - waitedMs;
  return { waitedMs, leftMs: Math.max(0, leftMs), late: leftMs <= 0 };
}

/**
 * How a match list row reads: the match's name (or who it is with), the players, and its state, with
 * "Your turn" first when the match waits on you. `waitingFor` is the lobby's own phrase for an open
 * seat ("Waiting for captains"); `piece` is what the computer takes over ("captain").
 */
export function describeMatch(m: MatchSummary, me: string, waitingFor: string, piece: string) {
  const others = m.players.filter((p): p is string => !!p && p !== me);
  const withLine = others.length ? `With ${others.join(', ')}` : 'Open match';
  const title = m.name ? m.name : withLine;
  const people = m.name ? withLine : null;
  const yourTurn = m.status === 'active' && m.yourTurn && !m.retired;
  const status = m.status === 'lobby' ? (m.players.some(p => !p) ? waitingFor : 'Ready to start')
    : m.status === 'active'
      ? (m.retired ? `Watching: the computer plays your ${piece}` : yourTurn ? 'Your turn' : 'Their turn')
      : m.status === 'finished' ? 'Finished' : 'Abandoned';
  return { title, people, status, yourTurn };
}

/** "ABCD-EFGH": an invite code as shown to people, who read it out to each other. */
export const showCode = (code: string) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

/** An invite code as typed (any case, spaces or a dash): the eight characters, or null. */
export function cleanCode(raw: string): string | null {
  const c = raw.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-HJ-NP-Z2-9]{8}$/.test(c) ? c : null;
}
