/**
 * A seat ticket: the portal's word that an account holds a seat in a match, for a short while.
 *
 * The relay has no database and never sees a session. The portal, which does, checks the account and its
 * seat and signs a ticket with RELAY_SECRET (a secret only the two of them hold); the browser hands the
 * ticket to the relay, which checks the signature and the expiry and trusts nothing else. A ticket names
 * one seat of one match, so it can never be used to give another side's orders.
 *
 * Format: base64url(JSON payload) "." base64url(HMAC-SHA256 of that first part).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface Ticket {
  /** The match. */
  m: string;
  /** This account's seat in it, from 0. */
  s: number;
  /** How many seats the match has. */
  n: number;
  /** The account, for the relay's log only. */
  u: string;
  /** When the ticket stops being accepted, in ms since 1970. */
  e: number;
  /** The game's pace, milliseconds a tick (20 to 10,000). Absent: the relay's own, a tenth of a second. */
  r?: number;
  /** The tick a fresh room's clock starts at: the match's agreed save point (the portal's). Absent: 0. */
  t0?: number;
  /** Ticks between an order and the tick it is stamped for (1 to 30). Absent: ORDER_DELAY. A game whose
   *  tick is long (the House's day) needs less than Fireline's three tenths of a second. */
  d?: number;
  /**
   * Close-out: after this many milliseconds away while the others wait (60,000 to 3,600,000), the relay
   * gives the seat's leaving order (`ca`) for it and stops waiting for it. Absent: the room waits as long as
   * it takes. The owner's rule (December 2026): play on without someone away a few minutes, rather than wait.
   */
  co?: number;
  /** The order the relay gives for a seat it closes out: the game's own leaving ('LEAVE_TABLE', 'surrender'). */
  ca?: string;
  /** Seats the portal has as gone for good, whatever this relay knows: with `ca`, their leaving order is given if it has not been, and nobody waits for them. */
  g?: number[];
  /** Seats nobody waits for, though they may come: they have said how the game ended, or only watch. */
  i?: number[];
}

/** How long a ticket is good for: long enough to connect, short enough that a leaked one is soon useless. */
export const TICKET_LIFE_MS = 5 * 60 * 1000;

const b64 = (b: Buffer) => b.toString('base64url');
const sign = (secret: string, body: string) => createHmac('sha256', secret).update(body).digest();

/** Signs a ticket. The portal does this; the relay's tests do too. */
export function signTicket(secret: string, t: Ticket): string {
  const body = b64(Buffer.from(JSON.stringify(t)));
  return `${body}.${b64(sign(secret, body))}`;
}

/** The ticket, if it is signed with this secret, well formed and not expired; otherwise the reason it is not. */
export function readTicket(secret: string, raw: unknown, now: number): Ticket | { refused: string } {
  if (!secret) return { refused: 'The relay has no secret' };
  if (typeof raw !== 'string' || raw.length > 2000) return { refused: 'No ticket' };
  const dot = raw.indexOf('.');
  if (dot < 1) return { refused: 'Not a ticket' };
  const body = raw.slice(0, dot);
  const given = Buffer.from(raw.slice(dot + 1), 'base64url');
  const want = sign(secret, body);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return { refused: 'The ticket is not signed by the portal' };
  let t: Partial<Ticket>;
  try {
    t = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return { refused: 'Not a ticket' };
  }
  if (typeof t.m !== 'string' || !t.m || t.m.length > 100) return { refused: 'The ticket names no match' };
  if (!Number.isInteger(t.n) || t.n! < 2 || t.n! > 4) return { refused: 'The ticket names no seats' };
  if (!Number.isInteger(t.s) || t.s! < 0 || t.s! >= t.n!) return { refused: 'The ticket names no seat' };
  if (typeof t.u !== 'string' || typeof t.e !== 'number') return { refused: 'Not a ticket' };
  if (t.e <= now) return { refused: 'The ticket has expired' };
  if (t.r !== undefined && (!Number.isInteger(t.r) || t.r < 20 || t.r > 10_000)) return { refused: 'The ticket names no pace' };
  if (t.t0 !== undefined && (!Number.isInteger(t.t0) || t.t0 < 0 || t.t0 > 10_000_000)) return { refused: 'The ticket names no start' };
  if (t.d !== undefined && (!Number.isInteger(t.d) || t.d < 1 || t.d > 30)) return { refused: 'The ticket names no order delay' };
  if ((t.co === undefined) !== (t.ca === undefined)) return { refused: 'The ticket names half a close-out' };
  if (t.co !== undefined && (!Number.isInteger(t.co) || t.co < 60_000 || t.co > 3_600_000)) return { refused: 'The ticket names no close-out time' };
  if (t.ca !== undefined && (typeof t.ca !== 'string' || !/^[A-Za-z_]{1,32}$/.test(t.ca))) return { refused: 'The ticket names no close-out order' };
  for (const [what, l] of [['g', t.g], ['i', t.i]] as const)
    if (l !== undefined && (!Array.isArray(l) || l.length > 4 || !l.every(k => Number.isInteger(k) && k >= 0 && k < t.n!))) return { refused: `The ticket names no seats (${what})` };
  return t as Ticket;
}

/**
 * The relay's word that a seat is out of a match, closed out or gone of its own will: an HMAC under the shared
 * secret, so the portal can believe a browser that passes it on (a person cannot make one to knock a rival out).
 * The portal's own check is shared/portal/server/relayTicket.ts (closeOutProof); scripts/test.ts holds the two
 * to the same.
 */
export function closeOutProof(secret: string, match: string, seat: number, why: 'closed' | 'left' = 'closed'): string {
  return b64(sign(secret, `${why === 'left' ? 'left' : 'closed-out'}:${match}:${seat}`));
}
