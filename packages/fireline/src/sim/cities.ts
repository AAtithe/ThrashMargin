/**
 * Grand War, G1 (fireline-grand-war-design.md): what a city is, read by territory.ts, commands.ts
 * and grand.ts. Pure, like the rest of src/sim/, and imports rules.ts and types only, so the economy
 * modules can read it without a cycle.
 *
 * A city is a Command Yard or a Field Yard carrying a population (`Building.pop`), which only a Grand
 * War battle sets. Its level (1 to 5) follows its population and widens the ground it claims and the
 * district structures it may hold. An independent town (`Site`, kind 'town') counts as a city for
 * dominion once held, houses workers and claims ground, but has no population of its own.
 */
import {
  BUILDINGS,
  CITY_CLAIM_PER_LEVEL,
  CITY_DISTRICTS_BASE,
  CITY_DISTRICTS_PER_LEVEL,
  CITY_LEVEL_POP,
  CREW,
  SITES,
  type BuildingKind,
  type Owner,
} from './rules';
import { isAlly, sidesOf } from './sides';
import type { Building, GameState, Site } from './types';

/** True in a Grand War battle (a skirmish with the grand block and the economy it needs). */
export const grandOn = (s: Pick<GameState, 'setup' | 'mission' | 'planet'>): boolean =>
  !s.mission && !s.planet && !!s.setup?.grand && s.setup.production === true && s.setup.territory === true;

/** True for a standing city: a yard with a population, in a Grand War battle. */
export const isCity = (s: GameState, b: Building): boolean => b.pop !== undefined && b.hp > 0 && (b.kind === 'hq' || b.kind === 'fieldyard') && grandOn(s);

/** A city's level, 1 to 5, from its population. */
export function cityLevel(pop: number): number {
  let n = 1;
  for (const p of CITY_LEVEL_POP) if (pop >= p) n++;
  return n;
}

/** Extra claim radius a city has for its level. */
export const cityClaimBonus = (b: Building): number => (b.pop === undefined ? 0 : CITY_CLAIM_PER_LEVEL * (cityLevel(b.pop) - 1));

/** District structures a city of this level may hold. */
export const districtCap = (level: number): number => CITY_DISTRICTS_BASE + CITY_DISTRICTS_PER_LEVEL * level;

/**
 * A district structure: anything that needs a crew to work (CREW), bar the production chains' four
 * (2026-12-20). They still need their crews, but take no district slot: the Grand War ladder found them
 * filling the slots that War Factories and Refineries would have, so wars with chains built a quarter
 * fewer vehicles, and halving their price changed nothing (fireline-chains-and-hemisphere-design.md).
 * The list is chains.ts's CHAIN_BUILDINGS, written out here so this module need not import it.
 */
const NOT_DISTRICTS: readonly BuildingKind[] = ['plantation', 'synthrubber', 'kitchen', 'assembly'];
export const isDistrict = (kind: BuildingKind): boolean => (CREW[kind] ?? 0) > 0 && !NOT_DISTRICTS.includes(kind);

export const centreOf = (b: Building): { x: number; y: number } => ({ x: b.x + BUILDINGS[b.kind].w / 2, y: b.y + BUILDINGS[b.kind].h / 2 });
export const townCentre = (t: Site): { x: number; y: number } => ({ x: t.x + SITES[t.kind].w / 2, y: t.y + SITES[t.kind].h / 2 });

/** This side's standing cities, in id order. */
export const citiesOf = (s: GameState, owner: Owner): Building[] => s.buildings.filter(b => b.owner === owner && isCity(s, b));

/** Every standing city on the map. */
export const allCities = (s: GameState): Building[] => s.buildings.filter(b => isCity(s, b));

/** The towns on the map. */
export const townsOf = (s: GameState): Site[] => (s.sites ?? []).filter(t => t.kind === 'town');

/** The towns this side holds. */
export const townsHeld = (s: GameState, owner: Owner): Site[] => townsOf(s).filter(t => t.owner === owner);

/** This side's city nearest the point (lowest id on a tie), or null. */
export function nearestCity(s: GameState, owner: Owner, x: number, y: number): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of s.buildings) {
    if (b.owner !== owner || !isCity(s, b)) continue;
    const c = centreOf(b);
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** The district structures counted against a city: this side's, nearest it of all its cities. */
export function districtsOf(s: GameState, city: Building): Building[] {
  return s.buildings.filter(b => {
    if (b.owner !== city.owner || b.hp <= 0 || !isDistrict(b.kind)) return false;
    const c = centreOf(b);
    return nearestCity(s, city.owner, c.x, c.y) === city;
  });
}

/** District structures going up for this city (construction.ts sites): they hold their place in it. */
export function sitesFor(s: GameState, city: Building): number {
  let n = 0;
  for (const b of s.grand?.builds ?? []) {
    if (b.owner !== city.owner || !isDistrict(b.kind)) continue;
    const spec = BUILDINGS[b.kind];
    if (nearestCity(s, city.owner, b.x + spec.w / 2, b.y + spec.h / 2) === city) n++;
  }
  return n;
}

/** Why a district structure may not go here for this city's size, or null. Grand War only. */
export function districtProblem(s: GameState, owner: Owner, kind: BuildingKind, x: number, y: number): string | null {
  if (!grandOn(s) || !isDistrict(kind)) return null;
  const spec = BUILDINGS[kind];
  const city = nearestCity(s, owner, x + spec.w / 2, y + spec.h / 2);
  if (!city) return null;
  const cap = districtCap(cityLevel(city.pop!));
  const level = cityLevel(city.pop!);
  if (districtsOf(s, city).length + sitesFor(s, city) >= cap)
    return level < 5
      ? `City full: a level ${level} city holds ${cap} buildings that need workers. Build Quarters to grow it to level ${level + 1}, or found a new city.`
      : `City full: it holds ${cap} buildings that need workers. Found a new city with a Forward Base Truck.`;
  return null;
}

/** Total population of this side's cities. */
export const populationOf = (s: GameState, owner: Owner): number => citiesOf(s, owner).reduce((n, b) => n + (b.pop ?? 0), 0);

/** This side's first city (lowest id) with room for another district, or null: Grand War only. */
export function cityWithRoom(s: GameState, owner: Owner): Building | null {
  for (const c of citiesOf(s, owner)) if (districtsOf(s, c).length < districtCap(cityLevel(c.pop!))) return c;
  return null;
}

/** The cities and towns one side holds itself. */
export const ownCities = (s: GameState, o: Owner): number => citiesOf(s, o).length + townsHeld(s, o).length;

/** A side and its direct allies: whom it would share a dominion or a time-limit win with. */
export const blocOf = (s: GameState, o: Owner): Owner[] => sidesOf(s).filter(a => isAlly(s, a, o));

/**
 * The total of cities and towns on the map, and for each side the cities and towns its bloc holds (the
 * side and its direct allies). By bloc, not by "team": alliances need not chain (A allied with B and B
 * with C, A and C not), and filing each side under its first ally put one side's cities under another's
 * name, so a player holding 2 of 12 once won by dominion (2026-11-29 review).
 */
export function cityCounts(s: GameState): { total: number; byTeam: Map<Owner, number> } {
  let total = 0;
  for (const b of s.buildings) if (isCity(s, b)) total++;
  total += townsOf(s).length;
  const own = new Map<Owner, number>(sidesOf(s).map(o => [o, ownCities(s, o)]));
  const byTeam = new Map<Owner, number>();
  for (const o of sidesOf(s)) byTeam.set(o, blocOf(s, o).reduce<number>((n, a) => n + (own.get(a) ?? 0), 0));
  return { total, byTeam };
}

/**
 * Why this side may not start a district structure now, or null: every one of its cities is full.
 * Checked when it is queued, so nothing is paid for that could not be placed (2026-11-29: a Farm could be
 * bought and built, then refused at placement with no word why). Grand War only.
 */
export function citiesFullProblem(s: GameState, owner: Owner, kind: BuildingKind): string | null {
  if (!grandOn(s) || !isDistrict(kind) || cityWithRoom(s, owner)) return null;
  const cities = citiesOf(s, owner);
  if (!cities.length) return null;
  const lowest = Math.min(...cities.map(c => cityLevel(c.pop!)));
  return lowest < 5
    ? `Cities full: each holds only so many buildings that need workers. Build Quarters to grow a city to the next level, or found a new city.`
    : `Cities full: found a new city with a Forward Base Truck.`;
}

/**
 * A city's name as the player reads it: "Capital" for a Command Yard, then "City 2", "City 3" in the order
 * its side founded them (the first build showed structure ids, "Capital 19", "City 67").
 */
export function cityName(s: GameState, b: Building): string {
  if (b.kind === 'hq') return 'Capital';
  const founded = s.buildings.filter(x => x.owner === b.owner && x.kind === 'fieldyard' && x.pop !== undefined).sort((x, y) => x.id - y.id);
  return `City ${founded.indexOf(b) + 2}`;
}

/** A town's name: "Town 1" to "Town n", in the order they were placed (fixed for the war). */
export const townName = (s: GameState, t: Site): string => `Town ${townsOf(s).indexOf(t) + 1}`;
