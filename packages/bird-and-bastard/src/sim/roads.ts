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
  const gone = s.tick % SEASON;
  const share = Math.min(100, Math.floor(((r.w0 * (SEASON - gone)) / SEASON + r.w1) * 100 / SEASON));
  const waiting = [r.a, r.b].reduce((n, id) => n + (net.flag(id)?.goods.filter(l => {
    const b = net.building(l.to);
    return !!b && net.next(id, b.flag)?.id === r.id;
  }).length ?? 0), 0);
  // A long path with a queue is overworked whatever its carrier's hours say: his next trip is too far off.
  const full = r.c?.stuck || waiting >= 6 || (waiting >= 2 && r.len >= LONG_WALK);
  return { share, waiting, level: full || share >= 85 ? 'full' : share >= 50 || waiting >= 3 ? 'busy' : 'light' };
}
