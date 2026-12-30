/**
 * Rivals in lockstep (dalegarth-design.md, D11; packages/relay/README.md): several browsers play one match by sending each other nothing but orders, each stamped
 * by the relay with the tick it takes effect. The game is pure, so the same orders on the same ticks give the same match in every browser.
 *
 *  - Before a tick runs, its orders are carried out: by seat, and each seat's in the order it gave them. When they arrived never matters.
 *  - Each goes through processActionFor, so a seat orders its own house and no other, what is refused is refused everywhere, and nobody's order moves the clock.
 *  - An order for a tick that is past is late, and is dropped by every browser alike.
 *  - The browsers compare `stateHash` every CHECK_EVERY ticks. A difference is a fault in the game, and nothing smooths it over.
 *  - Every SAVE_EVERY ticks each hands the portal a save point (`savePoint`), from which a browser that comes late, or a relay begun afresh, goes on.
 */
import { LEAVE_TABLE, leaveTable, processActionFor } from './online';
import { advanceMatch } from './rivals';
import { packState } from './pack';
import { isCurrentShape, migrateState } from './state';
import type { GameAction, GameState } from './types';

/** Milliseconds a tick at Normal, and the ticks between an order and its stamp: what the relay does when a ticket says nothing of either (packages/relay/src/room.ts). */
export const TICK_MS = 100;
export const ORDER_DELAY = 3;
/** Twenty seconds of play. */
export const CHECK_EVERY = 200;
/** Two minutes of play: half a year. */
export const SAVE_EVERY = 1200;

export type LockAction = GameAction | { type: typeof LEAVE_TABLE };
export interface SeatOrder {
  tick: number;
  seat: number;
  /** The seat's own running count. */
  seq: number;
  /** As it came over the line: not to be trusted to be an order until processActionFor has read it. */
  action: unknown;
}
export interface LockReport { applied: number; refused: number; late: number }

export const inOrder = (orders: readonly SeatOrder[]): SeatOrder[] => orders.slice().sort((a, b) => a.tick - b.tick || a.seat - b.seat || a.seq - b.seq);
/** What one order does. Refused, or leaving a table one is not at: the same object. */
export function carryOut(s: GameState, o: Pick<SeatOrder, 'seat' | 'action'>): GameState {
  const a = o.action as { type?: unknown } | null;
  return a && typeof a === 'object' && a.type === LEAVE_TABLE ? leaveTable(s, o.seat) : processActionFor(s, o.seat, a);
}
/** The match as far as `toTick`, each tick's orders carried out before it runs. Those for `toTick` and after wait for the next call. The state given is not changed. */
export function advanceTo(s: GameState, orders: readonly SeatOrder[], toTick: number): { state: GameState; report: LockReport } {
  const report: LockReport = { applied: 0, refused: 0, late: 0 };
  const due = inOrder(orders.filter(o => o.tick < toTick));
  let k = 0;
  for (; k < due.length && due[k].tick < s.tick; k++) report.late++;
  let cur = s;
  while (cur.tick < toTick && cur.rivals && !cur.rivals.over) {
    for (; k < due.length && due[k].tick === cur.tick; k++) {
      const next = carryOut(cur, due[k]);
      if (next === cur) report.refused++; else report.applied++;
      cur = next;
    }
    const until = k < due.length ? due[k].tick : toTick;
    if (until > cur.tick) cur = advanceMatch(cur, until - cur.tick);
  }
  return { state: cur, report };
}

/** A fingerprint of the whole match. Keys are taken in one order, so a match read back from a save has the fingerprint it had. */
export function stateHash(s: GameState): string {
  let h = 0x811c9dc5;
  const feed = (t: string) => { for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193); };
  const walk = (v: unknown): void => {
    // The whole number, as written: folded to 32 bits, a purse with 2^32 more in it had the same print.
    if (typeof v === 'number') { feed(String(v)); h = Math.imul(h ^ 35, 0x01000193); return; }
    if (typeof v === 'string') { feed(v); h = Math.imul(h ^ 34, 0x01000193); return; }
    if (v === null || typeof v !== 'object') return feed(v === undefined ? 'null;' : `${String(v)};`);
    if (Array.isArray(v)) { feed('['); for (const x of v) walk(x); return feed(']'); }
    feed('{');
    for (const key of Object.keys(v).sort()) { const x = (v as Record<string, unknown>)[key]; if (x === undefined) continue; feed(key); feed(':'); walk(x); }
    feed('}');
  };
  walk(s);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** What a browser hands the portal at a save point: the match written short, as every grown dale is saved, so that four of them come well under its limit. */
export const savePoint = (s: GameState): unknown => packState(s);
/** A match from a save point, or null when it is not one that this build can play. */
export function openSavePoint(raw: unknown): GameState | null {
  const s = migrateState(raw);
  return isCurrentShape(s) && !!s.rivals ? s : null;
}
/** The fingerprint of what is in a save point, for the portal to compare with what each seat claims for it. */
export function savePointHash(raw: unknown): string | null {
  try { const s = openSavePoint(raw); return s && stateHash(s); } catch { return null; }
}
