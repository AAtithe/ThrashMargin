/** How hard each path is worked: read by the screen, by the sentences and by the reeve alike. */
import { network, type Net } from './route';
import { SEASON } from './rules';
import type { GameState, Road } from './types';

/** One way in ticks, past which a path with loads waiting is too long for one carrier. */
export const LONG_WALK = 80;

export interface RoadLoad {
  /** Share of the last season its carrier spent working, in a hundred. */
  share: number;
  waiting: number;
  level: 'light' | 'busy' | 'full';
}

/** How hard a road is worked: the last season's work, weighed with this season's so far. */
export function roadLoad(s: GameState, r: Road, net: Net = network(s)): RoadLoad {
  const at = (id: number) => { let n = 0; for (const l of net.flag(id)?.goods ?? []) if (net.way(id, l)?.id === r.id) n++; return n; };
  return worked(s, r, at(r.a) + at(r.b));
}
function worked(s: GameState, r: Road, waiting: number): RoadLoad {
  const gone = s.tick % SEASON;
  const share = Math.min(100, Math.floor(((r.w0 * (SEASON - gone)) / SEASON + r.w1) * 100 / SEASON));
  // A long path with a queue is overworked whatever its carrier's hours say: his next trip is too far off.
  const full = r.c?.stuck || waiting >= 6 || (waiting >= 2 && r.len >= LONG_WALK);
  return { share, waiting, level: full || share >= 85 ? 'full' : share >= 50 || waiting >= 3 ? 'busy' : 'light' };
}
/** The same for every road of a dale, for whoever looks at them all: each load is asked once which way it goes, and not once for every path that meets it. */
export function roadLoads(s: GameState, net: Net = network(s)): (r: Road) => RoadLoad {
  const waiting = new Map<number, number>();
  for (const f of s.flags) for (const l of f.goods) { const id = net.way(f.id, l)?.id; if (id !== undefined) waiting.set(id, (waiting.get(id) ?? 0) + 1); }
  return r => worked(s, r, waiting.get(r.id) ?? 0);
}
