/**
 * Lockstep (multiplayer-scope.md §4.5): how two browsers play one Fireline battle without a server
 * running it. Every browser runs the same simulation; the only thing that travels is each person's
 * orders, each stamped with the tick it takes effect (a few ticks ahead of the sender's clock, so it
 * reaches everyone in time). Given the same starting state and the same orders, every browser computes
 * the same battle, because the simulation is pure (no clock, no dice but the seeded stream).
 *
 * The rules a peer follows, all of them here so no screen can bend them:
 *  - Orders for a tick are applied when the battle reaches that tick, before it steps, in the order of
 *    side and then the sender's own sequence number. Arrival order never matters.
 *  - An order for a tick already past is late and is dropped, by every peer alike.
 *  - Each order is the reducer's (`processAction` with its side), so a refused order is refused
 *    everywhere, and a side can only command its own units.
 *  - Every CHECK_EVERY ticks each peer takes `stateHash`; peers compare them, and a mismatch is a desync,
 *    which is a bug in the simulation, never a thing to smooth over.
 *
 * Pure: no clock, no dice, no module-level state.
 */
import { processAction } from './actions';
import type { Owner } from './rules';
import type { GameAction, GameState } from './types';

/** Ticks between an order being given and taking effect: 300 ms at ten ticks a second. */
export const ORDER_DELAY = 3;
/** Ticks between the hashes peers compare: every five seconds of battle. */
export const CHECK_EVERY = 50;

/** One person's order, as it travels: the tick it takes effect, whose it is, and the sender's own count. */
export interface LockOrder {
  tick: number;
  side: Owner;
  /** The sender's own running count, from 0: orders of one side for one tick apply in this order. */
  seq: number;
  action: GameAction;
}

/** What advancing did, for the screen and the harness: orders applied, refused by the rules, and late. */
export interface LockReport {
  applied: number;
  refused: number;
  late: number;
}

/** Orders in the one order every peer applies them: by tick, then side, then the sender's count. */
export function orderOrders(orders: readonly LockOrder[]): LockOrder[] {
  return orders.slice().sort((a, b) => a.tick - b.tick || a.side - b.side || a.seq - b.seq);
}

/**
 * The battle advanced to `toTick`, every order for the ticks on the way applied at its tick. Orders for
 * ticks at or beyond `toTick` are left for the next call (pass them again); orders for ticks before the
 * battle's own are late. The state passed in is never changed. Stops early when the battle is won.
 */
export function advanceTo(s: GameState, orders: readonly LockOrder[], toTick: number): { state: GameState; report: LockReport } {
  const report: LockReport = { applied: 0, refused: 0, late: 0 };
  const due = orderOrders(orders.filter(o => o.tick < toTick));
  let k = 0;
  for (; k < due.length && due[k].tick < s.tick; k++) report.late++;
  let cur = s;
  while (cur.tick < toTick && cur.winner === null) {
    for (; k < due.length && due[k].tick === cur.tick; k++) {
      const next = processAction(cur, due[k].action, due[k].side);
      if (next === cur) report.refused++;
      else report.applied++;
      cur = next;
    }
    // Step to the next order's tick, or to the end: one clone for the whole stretch.
    const until = k < due.length ? Math.min(due[k].tick, toTick) : toTick;
    const n = until - cur.tick;
    if (n <= 0) continue;
    const next = processAction(cur, { type: 'tick', n: Math.min(n, 600) });
    if (next === cur) break;
    cur = next;
  }
  return { state: cur, report };
}

/**
 * A fingerprint of the whole battle: FNV-1a over the state written with its keys sorted, so two states
 * equal in every value hash alike however their objects were built (in memory, or read back from a
 * save). Fields that hold undefined are left out, as JSON would leave them.
 */
export function stateHash(s: GameState): string {
  let h = 0x811c9dc5;
  const feed = (text: string) => {
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  };
  const walk = (v: unknown): void => {
    if (v === null || typeof v !== 'object') {
      feed(typeof v === 'number' && !Number.isFinite(v) ? 'null' : JSON.stringify(v) ?? 'null');
      return;
    }
    if (Array.isArray(v)) {
      feed('[');
      for (let i = 0; i < v.length; i++) {
        if (i) feed(',');
        walk(v[i] === undefined ? null : v[i]);
      }
      feed(']');
      return;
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
