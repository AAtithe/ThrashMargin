/** Work done away from the door: where a workplace's hand goes, and when there is anything to go for. */
import { around, distance, within } from './lattice';
import { isScar, passable, type DaleMap } from './maps';
import { walkOut, waterside, type Occupied } from './route';
import { plantable } from './build';
import { RULES, seasonOf } from './rules';
import type { Building, GameState } from './types';

/** Where a workplace's hand goes next, or null when there is nothing in reach. */
export function errand(s: GameState, m: DaleMap, o: Occupied, b: Building): number[] | null {
  const taken = new Set(s.walkers.filter(w => w.role === 'out').map(w => w.path[w.path.length - 1]));
  const reach = b.kind === 'peat' ? 4 : b.kind === 'fishery' ? 3 : RULES[b.kind].near?.within ?? 5;
  let spots: number[];
  if (b.kind === 'woodcutter') spots = within(m, b.node, reach).filter(n => s.trees[n] === '1' && passable(m, n));
  else if (b.kind === 'quarry') spots = s.rocks.filter(r => r[1] > 0 && distance(m, r[0], b.node) <= reach).sort((p, q) => distance(m, p[0], b.node) - distance(m, q[0], b.node) || p[0] - q[0]).map(r => r[0]);
  else if (b.kind === 'coppice') spots = within(m, b.node, reach).filter(n => distance(m, n, b.node) > 1 && plantable(m, o, s, n));
  else if (b.kind === 'peat') spots = within(m, b.node, reach).filter(n => m.ground[n] === 's');
  else if (b.kind === 'meadow') spots = within(m, b.node, reach).filter(n => m.ground[n] === 'm' && !o.building.has(n) && !o.field.has(n));
  else if (b.kind === 'slate' || b.kind === 'ironpit') spots = within(m, b.node, reach + 1).filter(n => passable(m, n) && !o.building.has(n) && (isScar(m, n) || around(m, n).some(k => m.ground[k] === 'c')));
  else spots = waterside(m, b.node, reach).filter(n => !o.building.has(n));
  // Nobody fells, digs or cuts on another house's land.
  if (m.own) spots = spots.filter(n => m.own![n]);
  for (const n of spots.slice(0, 12)) {
    if (taken.has(n) || n === b.node) continue;
    const p = walkOut(m, o, b.node, n, reach + 4);
    if (p) return p;
  }
  return null;
}

/** Whether a workplace of this kind works at all in this season. */
export const inSeason = (b: Pick<Building, 'kind'>, tick: number) =>
  b.kind === 'peat' ? seasonOf(tick) < 2 : b.kind === 'coppice' ? seasonOf(tick) !== 3 : b.kind === 'meadow' ? seasonOf(tick) === 1 || seasonOf(tick) === 2 : true;

/** Workplaces whose hand goes out and brings a load home. */
export const GOES_OUT: ReadonlySet<Building['kind']> = new Set<Building['kind']>(['woodcutter', 'coppice', 'quarry', 'peat', 'fishery', 'meadow', 'slate', 'ironpit']);
