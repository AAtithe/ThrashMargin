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

export type MatchReply<T> =
  | { ok: true; data: T }
  /** status 0: the request never reached the server. `code` names the server's reason, if any. */
  | { ok: false; status: number; message: string; code?: string };

/** How often a waiting player asks whether anything has changed. A "no change" reply is tiny. */
export const POLL_MS = 3000;

const BASE = (import.meta as unknown as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL ?? '';

async function call<T>(slug: string, method: 'GET' | 'POST', query: Record<string, string>, body?: unknown): Promise<MatchReply<T>> {
  const token = getToken();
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
    create: (config: unknown) => call<{ matchId: string; inviteCode: string }>(slug, 'POST', { op: 'create' }, { config }),
    join: (code: string) => call<{ matchId: string; seat: number }>(slug, 'POST', { op: 'join' }, { code }),
    start: (id: string) => call<{ version: number }>(slug, 'POST', { op: 'start', match: id }),
    leave: (id: string) => call<{ deleted: boolean }>(slug, 'POST', { op: 'leave', match: id }),
    act: (id: string, action: unknown, version: number) =>
      call<{ version: number; seq: number; status: MatchStatus; state: S }>(slug, 'POST', { op: 'act', match: id }, { action, version }),
  };
}

/** "ABCD-EFGH": an invite code as shown to people, who read it out to each other. */
export const showCode = (code: string) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code);

/** An invite code as typed (any case, spaces or a dash): the eight characters, or null. */
export function cleanCode(raw: string): string | null {
  const c = raw.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-HJ-NP-Z2-9]{8}$/.test(c) ? c : null;
}
