/**
 * Grand War: construction by workers (2026-11-29, fireline-grand-war-design.md). Pure, like the rest of
 * src/sim/. Every function is a no-op without `setup.grand.construction`, so every other battle, and every
 * Grand War saved before it, places structures whole as it always has.
 *
 * With construction on, the Command Yard prepares a structure's materials (CONSTRUCTION_PREP_SHARE of its
 * build time); placing it then lays a construction site, and the structure itself stands only once workers
 * have built it. A site needs the rest of the build time's work for a crew of SITE_STANDARD_CREW (a full
 * crew); each worker on it does one tick's work a tick, up to SITE_MAX_CREW, so a full crew builds it in the
 * usual time and a lone worker in four times that. Construction makes building visible and makes workers
 * matter; it is not meant to make building faster. Workers come from the side's free workers (housed and not crewing a
 * structure: territory.ts) and each city's CITY_BUILDERS, shared among its sites in the order they were laid; an enemy unit within SITE_DANGER of a site sends its workers to cover.
 *
 * Sites live in their own list (`s.grand.builds`), not among the structures: a half-built Refinery must not
 * take ore, a half-built Generator must not count as power, a half-built War Factory must not unlock tanks,
 * and keeping them apart means no system has to learn the difference. They block their ground (grid.ts
 * occupancy), count against a city's districts (cities.ts) and are counted by the computer's plans
 * (`countBuildings`, state.ts), so it never lays a second of something already going up. A site can be called off for a
 * full refund of what was paid.
 */
import {
  BUILDINGS,
  CITY_BUILDERS,
  CONSTRUCTION_PREP_SHARE,
  SITE_DANGER,
  SITE_MAX_CREW,
  SITE_STANDARD_CREW,
  type BuildingKind,
  type Owner,
} from './rules';
import { citiesOf, grandOn } from './cities';
import { freeWorkers } from './territory';
import { isEnemy, sidesOf } from './sides';
import type { GameState } from './types';

export interface ConstructionSite {
  id: number;
  owner: Owner;
  kind: BuildingKind;
  /** Top-left tile. */
  x: number;
  y: number;
  /** Work done and needed, in worker-ticks. */
  work: number;
  need: number;
  /** Workers on it at the last step (shown; recomputed every step). */
  crew: number;
  /** What was paid for it, refunded in full if it is called off. */
  credits: number;
  alloys?: number;
  fuel?: number;
}

/** Workers a side has for its sites: each city's own builders, and its free workers (housed, crewing nothing). */
export const buildersOf = (s: GameState, owner: Owner): number => CITY_BUILDERS * citiesOf(s, owner).length + Math.max(0, freeWorkers(s, owner));

/** Steps run this often, each doing this many ticks' work. */
export const CONSTRUCTION_TICKS = 5;

/** True in a Grand War with construction by workers. */
export const constructionOn = (s: Pick<GameState, 'setup' | 'mission' | 'planet'>): boolean => grandOn(s) && s.setup!.grand!.construction === true;

export const sitesOf = (s: GameState, owner?: Owner): ConstructionSite[] => (s.grand?.builds ?? []).filter(b => owner === undefined || b.owner === owner);

/** The Command Yard's share of a structure's build time with construction on (the rest is built on site). */
export const prepTicks = (ticks: number): number => Math.max(1, Math.round(ticks * CONSTRUCTION_PREP_SHARE));

/** Work a site of this kind needs, from its full build time. */
export const siteWork = (ticks: number): number => Math.round(ticks * (1 - CONSTRUCTION_PREP_SHARE) * SITE_STANDARD_CREW);

/** Lays a site (doPlace has taken the item off the queue; `ticks` is the structure's full build time). */
export function laySite(s: GameState, owner: Owner, kind: BuildingKind, x: number, y: number, ticks: number, paid: { credits: number; alloys?: number; fuel?: number }): ConstructionSite {
  const site: ConstructionSite = { id: s.nextId++, owner, kind, x, y, work: 0, need: siteWork(ticks), crew: 0, credits: paid.credits };
  if (paid.alloys) site.alloys = paid.alloys;
  if (paid.fuel) site.fuel = paid.fuel;
  s.grand = { ...s.grand!, builds: [...(s.grand!.builds ?? []), site] };
  return site;
}

/** True while an enemy unit is close enough to a site to stop its work. */
export function siteThreatened(s: GameState, b: ConstructionSite): boolean {
  const spec = BUILDINGS[b.kind];
  const cx = b.x + spec.w / 2;
  const cy = b.y + spec.h / 2;
  const r = SITE_DANGER + Math.max(spec.w, spec.h) / 2;
  return s.units.some(u => u.hp > 0 && isEnemy(s, b.owner, u.owner) && Math.abs(u.x - cx) <= r && Math.abs(u.y - cy) <= r);
}

/**
 * Every CONSTRUCTION_TICKS: each side's free workers go to its sites, oldest first, up to SITE_MAX_CREW a
 * site; each worker does CONSTRUCTION_TICKS of work; a finished site becomes its structure (`finish`, the
 * rest of what placing does, from commands.ts, passed in to keep this module free of it).
 */
export function constructionStep(s: GameState, finish: (s: GameState, owner: Owner, kind: BuildingKind, x: number, y: number) => void): void {
  if (!constructionOn(s) || s.tick % CONSTRUCTION_TICKS !== 0 || !s.grand?.builds?.length) return;
  const done: ConstructionSite[] = [];
  const builds = s.grand.builds.map(b => ({ ...b }));
  for (const o of sidesOf(s)) {
    let free = buildersOf(s, o);
    for (const b of builds) {
      if (b.owner !== o) continue;
      const crew = siteThreatened(s, b) ? 0 : Math.min(SITE_MAX_CREW, free);
      free -= crew;
      b.crew = crew;
      b.work = Math.min(b.need, b.work + crew * CONSTRUCTION_TICKS);
      if (b.work >= b.need) done.push(b);
    }
  }
  s.grand = { ...s.grand, builds: builds.filter(b => !done.includes(b)) };
  for (const b of done) finish(s, b.owner, b.kind, b.x, b.y);
}

/** Why this side may not call off this site, or null. */
export function cancelSiteProblem(s: GameState, owner: Owner, id: unknown): string | null {
  if (!constructionOn(s)) return 'No construction in this battle';
  return sitesOf(s, owner).some(b => b.id === id) ? null : 'No such site';
}

/** Calls off a site: it goes, and everything paid for it comes back. */
export function doCancelSite(s: GameState, owner: Owner, id: number): void {
  const b = s.grand!.builds!.find(x => x.id === id)!;
  s.grand = { ...s.grand!, builds: s.grand!.builds!.filter(x => x.id !== id) };
  const p = s.players[owner];
  p.credits += b.credits;
  if (b.alloys) p.alloys = (p.alloys ?? 0) + b.alloys;
  if (b.fuel) p.fuel = (p.fuel ?? 0) + b.fuel;
}

/** A war's sites, repaired for a save: only sound ones kept, and none without construction on. */
export function migrateConstruction(s: GameState): void {
  const g = s.grand;
  if (!g || g.builds === undefined) return;
  if (!s.setup?.grand?.construction || !Array.isArray(g.builds)) {
    const { builds: _b, ...rest } = g;
    s.grand = rest;
    return;
  }
  const ids = new Set<number>();
  const builds = g.builds.filter(b => {
    const ok =
      !!b &&
      typeof b === 'object' &&
      typeof b.kind === 'string' &&
      b.kind in BUILDINGS &&
      sidesOf(s).includes(b.owner) &&
      [b.id, b.x, b.y, b.work, b.need, b.crew, b.credits].every(Number.isInteger) &&
      b.work >= 0 &&
      b.need > 0 &&
      b.work <= b.need &&
      b.credits >= 0 &&
      b.x >= 0 &&
      b.y >= 0 &&
      b.x + BUILDINGS[b.kind].w <= s.mapW &&
      b.y + BUILDINGS[b.kind].h <= s.mapH &&
      !ids.has(b.id);
    if (ok) ids.add(b.id);
    return ok;
  });
  s.grand = { ...g, builds };
}
