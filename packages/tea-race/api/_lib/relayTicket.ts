// GENERATED from shared/portal/server/relayTicket.ts by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import { createHmac } from 'crypto';

/**
 * A seat ticket for the relay (packages/relay, its src/ticket.ts reads them): the portal's word that an
 * account holds a seat in a match, signed with RELAY_SECRET, which only the portal and the relay hold.
 * The relay has no database and never sees a session, so this is the only thing it trusts. One seat of
 * one match, good for five minutes. packages/relay/scripts/test.ts checks this copy against the relay's
 * reader, so the two cannot drift apart.
 */
export interface RelayTicket {
  /** The match. */
  m: string;
  /** The caller's seat, from 0. */
  s: number;
  /** How many seats the match has. */
  n: number;
  /** The account, for the relay's log. */
  u: string;
  /** Expiry, ms since 1970. */
  e: number;
  /** The game's pace, milliseconds a tick (20 to 10,000). Absent: the relay's own, a tenth of a second. */
  r?: number;
  /** The tick a fresh room's clock starts at: the match's agreed save point. Absent: 0. */
  t0?: number;
  /** Ticks between an order and its stamp (the relay's ticket.ts). Absent: the relay's own. */
  d?: number;
}

export const RELAY_TICKET_LIFE_MS = 5 * 60 * 1000;

/** The relay's secret: RELAY_SECRET, or null when the relay is not set up (shorter than 32 characters counts as unset). */
export function relaySecret(): string | null {
  const s = process.env.RELAY_SECRET ?? '';
  return s.length >= 32 ? s : null;
}

export function signRelayTicket(secret: string, t: RelayTicket): string {
  const body = Buffer.from(JSON.stringify(t)).toString('base64url');
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
