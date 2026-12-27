/** A sound place for a building: the screen offers it, the guided start points at it, and the scripted player uses it. */
import { within } from './lattice';
import { landOf } from './growth';
import { siteProblem } from './build';
import { findRoad, network, occupied, type Occupied } from './route';
import type { DaleMap } from './maps';
import type { GameState, Kind } from './types';

/**
 * Which ground would do for a building if nothing at all stood on it, asked once for each place: 1 it would, 2 it never will.
 * Most of a dale never will, and the search below goes over the whole of it again for every path that is laid.
 */
const bare = new WeakMap<DaleMap, Map<string, Uint8Array>>();
const EMPTY: Occupied = { flag: new Map(), road: new Map(), building: new Map(), field: new Map() };
function wouldDo(m: DaleMap, s: GameState, kind: Kind): (n: number) => boolean {
  let of = bare.get(m);
  if (!of) bare.set(m, (of = new Map()));
  // An outcrop is worked out in time, and a tree may grow anywhere: neither is held against a place.
  const key = kind === 'quarry' ? `quarry/${s.rocks.map(r => (r[1] > 0 ? r[0] : '')).join()}` : kind;
  let known = of.get(key);
  if (!known) { if (of.size > 40) of.clear(); of.set(key, (known = new Uint8Array(m.w * m.h))); }
  const at = known;
  const as = { trees: '1'.repeat(m.w * m.h), rocks: kind === 'quarry' ? s.rocks : [] };
  return n => (at[n] ||= siteProblem(m, EMPTY, as, kind, n) === null || (kind === 'quarry' && s.rocks.some(r => r[0] === n)) ? 1 : 2) === 1;
}

/** The nearest good spot to the hall, or -1. A woodcutter is sent to a wood, not to the last tree by the door. */
export function spotFor(s: GameState, kind: Kind, reach = 17): number {
  const m = landOf(s);
  const o = occupied(s);
  const trees = (n: number) => within(m, n, 6).filter(k => s.trees[k] === '1').length;
  const could = wouldDo(m, s, kind);
  let second = -1;
  for (const n of within(m, m.hall, reach)) {
    if (!could(n) || siteProblem(m, o, s, kind, n) !== null) continue;
    if (kind !== 'woodcutter' || trees(n) >= 24) return n;
    if (second < 0 || trees(n) > trees(second)) second = n;
  }
  return second;
}

/** The quickest way from a flag to any road or flag that reaches the hall; null when it is joined already, or cannot be. */
export function wayToHall(s: GameState, flag: number): number[] | null {
  const hall = s.buildings.find(b => b.kind === 'hall')!;
  const reached = network(s).to(hall.flag);
  const from = s.flags.find(f => f.id === flag);
  if (!from || reached.has(flag)) return null;
  const o = occupied(s);
  return findRoad(landOf(s), o, from.node, n => {
    const f = o.flag.get(n);
    const r = o.road.get(n);
    return f ? reached.has(f.id) : !!r && reached.has(r.a);
  });
}
