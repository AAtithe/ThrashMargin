/**
 * The House of Niccolò in lockstep (multiplayer-scope.md §4.6): several browsers play one game by
 * sending each other only orders, each stamped with the day it takes effect. The game is pure, so the
 * same orders on the same days give the same game in every browser. The relay (packages/relay) keeps the
 * shared clock and stamps each order a day ahead of it, so none arrives late.
 *
 *  - On each day, before it runs, that day's orders are applied: the player's house first, then the
 *    other people's in `s.people` order, each house's in the sender's own count. Arrival order never
 *    matters.
 *  - Each order goes through processActionFor, so a house can only order its own, refused orders are
 *    refused everywhere, and nobody's order moves the clock.
 *  - An order for a day already past is late and dropped by every browser alike.
 *  - Browsers compare `stateHash` every CHECK_EVERY days; a difference is a desync, which is a bug.
 *
 * Pure: no clock, no dice, no module-level state.
 */
import { processAction } from './actions';
import { LEAVE_TABLE, leaveTable, processActionFor } from './online';
import type { GameAction, GameState, HouseId } from './types';

/** Days between an order and the day it takes effect. */
export const ORDER_DELAY = 1;
/** Days between the fingerprints browsers compare. */
export const CHECK_EVERY = 7;

/** What an order carries: one of the game's own, or leaving the table for good (online.ts, leaveTable). */
export type LockAction = GameAction | { type: typeof LEAVE_TABLE };

export interface HouseOrder {
  day: number;
  house: HouseId;
  /** The sender's own running count, from 0. */
  seq: number;
  action: LockAction;
}

export interface LockReport {
  applied: number;
  refused: number;
  late: number;
}

/** Orders in the one order every browser applies them: by day, then house (the player first), then count. */
export function orderOrders(s: GameState, orders: readonly HouseOrder[]): HouseOrder[] {
  const rank = (h: HouseId) => (h === 'player' ? 0 : 1 + (s.people?.indexOf(h as never) ?? 99));
  return orders.slice().sort((a, b) => a.day - b.day || rank(a.house) - rank(b.house) || a.seq - b.seq);
}

/**
 * The game advanced to `toDay`, each day's orders applied before it runs. Orders for days at or beyond
 * `toDay` wait for the next call; orders for days already past are late. The state given is unchanged.
 */
export function advanceTo(s: GameState, orders: readonly HouseOrder[], toDay: number): { state: GameState; report: LockReport } {
  const report: LockReport = { applied: 0, refused: 0, late: 0 };
  const due = orderOrders(s, orders.filter(o => o.day < toDay));
  let k = 0;
  for (; k < due.length && due[k].day < s.day; k++) report.late++;
  let cur = s;
  while (cur.day < toDay && cur.status === 'active') {
    for (; k < due.length && due[k].day === cur.day; k++) {
      // The clock is the relay's: an order to move it is refused for every house, the player's too.
      const a = due[k].action;
      const next = a.type === 'ADVANCE' ? cur : a.type === LEAVE_TABLE ? leaveTable(cur, due[k].house) : processActionFor(cur, due[k].house, a);
      if (next === cur) report.refused++;
      else report.applied++;
      cur = next;
    }
    const until = k < due.length ? Math.min(due[k].day, toDay) : toDay;
    const n = until - cur.day;
    if (n <= 0) continue;
    const next = processAction(cur, { type: 'ADVANCE', days: Math.min(n, 30) });
    if (next === cur) break;
    cur = next;
  }
  return { state: cur, report };
}

/**
 * The game with every object's keys in one fixed (sorted) order, through JSON.
 *
 * The rules walk object keys in about forty places, so a game plays on differently from a copy whose
 * keys are in another order, though every value is the same; and Postgres's JSONB, where the portal keeps
 * save points, returns keys in its own order. Every browser puts its game into this order on the same
 * days (each save point) and puts a game read back from the portal into it too, so a browser that opened
 * from a save point plays on exactly as the ones that never left. Found by the three-browser drive
 * (December 2026): a reloaded browser went out of step on the first day after the save point.
 */
export function canonical(s: GameState): GameState {
  const sortKeys = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) o[k] = sortKeys((v as Record<string, unknown>)[k]);
      return o;
    }
    return v;
  };
  return sortKeys(JSON.parse(JSON.stringify(s))) as GameState;
}

/** A fingerprint of the whole game, keys sorted, so a game read back from a save hashes as in memory. */
export function stateHash(s: GameState): string {
  let h = 0x811c9dc5;
  const feed = (t: string) => {
    for (let i = 0; i < t.length; i++) {
      h ^= t.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  };
  const walk = (v: unknown): void => {
    if (v === null || typeof v !== 'object') return feed(typeof v === 'number' && !Number.isFinite(v) ? 'null' : JSON.stringify(v) ?? 'null');
    if (Array.isArray(v)) {
      feed('[');
      v.forEach((x, i) => {
        if (i) feed(',');
        walk(x === undefined ? null : x);
      });
      return feed(']');
    }
    feed('{');
    let first = true;
    for (const key of Object.keys(v).sort()) {
      const x = (v as Record<string, unknown>)[key];
      if (x === undefined || typeof x === 'function') continue;
      if (!first) feed(',');
      first = false;
      feed(JSON.stringify(key));
      feed(':');
      walk(x);
    }
    feed('}');
  };
  walk(s);
  return h.toString(16).padStart(8, '0');
}
