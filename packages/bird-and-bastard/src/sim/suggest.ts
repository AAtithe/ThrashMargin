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
export function wouldDo(m: DaleMap, s: GameState, kind: Kind): (n: number) => boolean {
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

/** How many trees stand within so many steps of a node: the trees of each row are added up once, and each place then asks for the ends of its rows. */
export function treesAbout(m: DaleMap, trees: string, r: number): (n: number) => number {
  const row = m.w + 1;
  const sum = new Int32Array(row * m.h);
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) sum[y * row + x + 1] = sum[y * row + x] + (trees[y * m.w + x] === '1' ? 1 : 0);
  return n => {
    const y = Math.floor(n / m.w);
    const x = n - y * m.w;
    let k = 0;
    for (let j = Math.max(-r, -y); j <= r && y + j < m.h; j++) {
      // A row further off is a step shorter, and begins half a step further in: odd rows stand half a step to the right.
      const off = Math.abs(j);
      const from = x - r + ((off + (y & 1)) >> 1);
      const to = from + 2 * r - off;
      k += sum[(y + j) * row + Math.min(m.w, Math.max(0, to + 1))] - sum[(y + j) * row + Math.max(0, Math.min(m.w, from))];
    }
    return k;
  };
}

/** The nearest good spot to the hall, or -1. A woodcutter is sent to a wood, not to the last tree by the door. */
export function spotFor(s: GameState, kind: Kind, reach = 17): number {
  const m = landOf(s);
  const o = occupied(s);
  const trees = kind === 'woodcutter' ? treesAbout(m, s.trees, 6) : () => 0;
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
