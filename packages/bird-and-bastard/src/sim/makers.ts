/**
 * Who made the ground. Ground is never saved: a save carries the name of its maker (`Setup.maker`), the seed and the size, and the ground is made again from those. So a maker
 * whose ground anybody has ever stood on is finished with. It is kept as it is for as long as there may be a save made on it, held by its sums in scripts/drive-release.ts, and a
 * better one is added beside it with a name of its own. A save from before there were names is the first maker's.
 */
import type { MapSize, Setup } from './types';
import { buildMap, type DaleMap } from './maps';
import { lakesMap } from './lakes';
import { divide, lakeLand, type Land } from './land';

export interface Maker {
  /** The ground of a seed and a size. */
  map(seed: string, size: MapSize): DaleMap;
  /** How that ground is divided into manors, where it is held by more than one house. */
  land(m: DaleMap, size: MapSize, seed: number): Land;
}
export const FIRST = 'first';
export const MAKERS: Record<string, Maker> = {
  [FIRST]: {
    map: (seed, size) => (size === 'lakes' ? lakesMap() : buildMap(seed, size)),
    land: (m, size, seed) => (size === 'lakes' ? lakeLand : divide)(m, seed),
  },
};
/** Whose ground a new game is begun on. */
export const NEWEST = FIRST;

export const makerName = (setup: Pick<Setup, 'maker'>): string => setup.maker ?? FIRST;
/** Whether this build has the maker a save asks for. One it does not have was made by a later build. */
export const knownMaker = (setup: Pick<Setup, 'maker'>): boolean => setup.maker === undefined || (typeof setup.maker === 'string' && Object.prototype.hasOwnProperty.call(MAKERS, setup.maker));
/** By which everything remembered of a ground is told from the same of another. */
export const groundKey = (s: { seed: string; setup: Pick<Setup, 'size' | 'maker'> }): string => `${makerName(s.setup)}/${s.setup.size}/${s.seed}`;
