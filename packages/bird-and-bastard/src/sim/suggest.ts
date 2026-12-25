/** A sound place for a building: the screen offers it, the guided start points at it, and the scripted player uses it. */
import { within } from './lattice';
import { mapFor } from './maps';
import { siteProblem } from './build';
import { findRoad, network, occupied } from './route';
import type { GameState, Kind } from './types';

/** The nearest good spot to the hall, or -1. A woodcutter is sent to a wood, not to the last tree by the door. */
export function spotFor(s: GameState, kind: Kind, reach = 17): number {
  const m = mapFor(s.seed, s.setup.size);
  const o = occupied(s);
  const trees = (n: number) => within(m, n, 6).filter(k => s.trees[k] === '1').length;
  let second = -1;
  for (const n of within(m, m.hall, reach)) {
    if (siteProblem(m, o, s, kind, n) !== null) continue;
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
  return findRoad(mapFor(s.seed, s.setup.size), o, from.node, n => {
    const f = o.flag.get(n);
    const r = o.road.get(n);
    return f ? reached.has(f.id) : !!r && reached.has(r.a);
  });
}
