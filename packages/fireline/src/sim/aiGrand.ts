/**
 * Grand War, G1 and later (fireline-grand-war-design.md): the computer commander's grand strategy.
 * Pure. Called from ai.ts; every function is a no-op outside a Grand War battle.
 *
 *  - Towns: every other wave, or any wave for which a town not held by its team is nearer than the
 *    enemy it was aimed at, goes for that town instead. A wave standing round a town wears its
 *    militia down (grand.ts); its infantry then take it, as a neutral site is taken.
 *  - Founding cities rides on the commander's expansions (aiEngineering.ts), which in a Grand War
 *    look only for ground a city may stand on, and from minute eight go ahead whenever the commander
 *    wants another city (grandWantsCity), without waiting for a second Refinery.
 */
import { citiesOf, grandOn, townCentre, townsOf } from './cities';
import { canSpareSettlers } from './grand';
import { cargoProblem, doCargo, doRoute, endOf, routeCap, routeProblem, routesOf, tripValue } from './grandTrade';
import { chainsOn } from './chains';
import { supplied } from './supply';
import { ASSEMBLY_RUBBER, PARTS_LOW, ROUTE_COST, type Cargo } from './rules';
import { sidesOf, stanceOf } from './sides';
import { dist } from './grid';
import { isAlly, isEnemy } from './sides';
import type { Owner } from './rules';
import type { GameState, Site } from './types';

type Pt = { x: number; y: number };

/**
 * Hard plays a Grand War better, not richer (2026-12-10; fireline-grand-war-design.md, open item 2):
 * every wave weighs a town, towns held by the leading enemy count as nearer, cities are founded
 * sooner and trade keeps a smaller reserve. Brutal plays the same. Easy and Normal are exactly as before.
 */
const sharp = (s: GameState, owner: Owner): boolean => {
  const d = owner === 0 && s.autopilotDifficulty ? s.autopilotDifficulty : s.difficulty;
  return d === 'hard' || d === 'brutal';
};
/** A town held by the leading enemy reads as this much nearer to a sharp commander. */
const LEADER_PULL = 0.6;

/** The enemy holding the most cities, if it holds more than this side does: the power to hold back. */
function leadingEnemy(s: GameState, owner: Owner): Owner | null {
  let best: Owner | null = null;
  let most = citiesOf(s, owner).length;
  for (const o of sidesOf(s)) {
    if (o === owner || !isEnemy(s, owner, o)) continue;
    const n = citiesOf(s, o).length;
    if (n > most) {
      most = n;
      best = o;
    }
  }
  return best;
}

/** A wave setting off: the town it should take instead of `aim`, remembered in the memory; null to keep `aim`. */
export function grandWaveTarget(s: GameState, owner: Owner, from: Pt, aim: Pt | null, wave: number): Pt | null {
  const mem = s.ai[owner];
  if (mem.grandTown !== undefined) delete mem.grandTown;
  if (!grandOn(s)) return null;
  const keen = sharp(s, owner);
  const leader = keen ? leadingEnemy(s, owner) : null;
  let best: Site | null = null;
  let bestD = Infinity;
  for (const t of townsOf(s)) {
    // A town held by an ally, or by a power at peace with us, is not ours to take.
    if (t.owner !== null && !isEnemy(s, owner, t.owner)) continue;
    const c = townCentre(t);
    const d = dist(from.x, from.y, c.x, c.y) * (leader !== null && t.owner === leader ? LEADER_PULL : 1);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  if (!best) return null;
  // Every other wave keeps its aim unless a town is nearer; a sharp commander weighs a town every wave.
  if (aim && wave % 2 === 0 && !keen && bestD >= dist(from.x, from.y, aim.x, aim.y)) return null;
  mem.grandTown = best.id;
  return townCentre(best);
}

/** The wave out now: the town it is taking while its team does not hold it yet; null otherwise (and the memory cleared). */
export function grandWaveHeld(s: GameState, owner: Owner): Pt | null {
  const mem = s.ai[owner];
  if (mem.grandTown === undefined) return null;
  const t = grandOn(s) ? townsOf(s).find(x => x.id === mem.grandTown) : undefined;
  if (!t || (t.owner !== null && !isEnemy(s, owner, t.owner)) || mem.wavePhase !== 2) {
    delete mem.grandTown;
    return null;
  }
  return townCentre(t);
}

/** From this tick (eight minutes) the commander founds cities, one more every GRAND_FOUND_EVERY ticks, up to GRAND_CITIES. */
const GRAND_FOUND_FROM = 4800;
const GRAND_FOUND_EVERY = 9000;
const GRAND_CITIES = 4;
/** A sharp commander (Hard, Brutal) founds from minute six, one more every twelve minutes. */
const GRAND_FOUND_FROM_SHARP = 3600;
const GRAND_FOUND_EVERY_SHARP = 7200;

/** True when the commander wants another city now: an expansion goes ahead without the second Refinery it otherwise waits for. */
export function grandWantsCity(s: GameState, owner: Owner): boolean {
  const keen = sharp(s, owner);
  const from = keen ? GRAND_FOUND_FROM_SHARP : GRAND_FOUND_FROM;
  if (!grandOn(s) || s.tick < from) return false;
  const want = Math.min(GRAND_CITIES, 1 + Math.floor((s.tick - from) / (keen ? GRAND_FOUND_EVERY_SHARP : GRAND_FOUND_EVERY)) + 1);
  return citiesOf(s, owner).length < want && canSpareSettlers(s, owner);
}

/** Credits the commander keeps beyond a route's price before it opens one. */
const ROUTE_SPARE = 1500;
/** A sharp commander's reserve: it puts money into trade sooner. */
const ROUTE_SPARE_SHARP = 900;

/**
 * Trade: once a minute, while it has a route to spare and the credits, the commander opens the route
 * that pays most a trip: a foreign one to a partner's city first (it pays both), else between its own
 * cities and towns.
 */
export function grandTradePlan(s: GameState, owner: Owner): void {
  if (!grandOn(s) || !s.setup!.grand!.trade || s.tick % 600 >= 30) return;
  // Production chains: what its routes carry, before it looks for a new one.
  grandCargoPlan(s, owner);
  if (routesOf(s, owner).length >= routeCap(s, owner) || s.players[owner].credits < ROUTE_COST + (sharp(s, owner) ? ROUTE_SPARE_SHARP : ROUTE_SPARE)) return;
  const mine = [...citiesOf(s, owner).map(b => b.id), ...townsOf(s).filter(t => t.owner === owner).map(t => t.id)];
  const ends: number[] = [...mine];
  for (const o of sidesOf(s)) if (o !== owner && (stanceOf(s, owner, o) === 'p' || stanceOf(s, owner, o) === 'a')) ends.push(...citiesOf(s, o).map(b => b.id));
  let best: [number, number] | null = null;
  let bestV = 0;
  for (const from of mine)
    for (const to of ends) {
      if (routeProblem(s, owner, from, to) !== null) continue;
      const v = tripValue(s, { owner, from, to });
      const worth = v.credits + v.food * 10;
      if (worth > bestV) {
        bestV = worth;
        best = [from, to];
      }
    }
  if (best && endOf(s, best[0])) doRoute(s, owner, best[0], best[1]);
}

/** True when a town is free for this side's wave to take: independent, or held by a power at war with it. */
export function grandHasPrey(s: GameState, owner: Owner): boolean {
  return grandOn(s) && townsOf(s).some(t => t.owner === null || isEnemy(s, owner, t.owner));
}

/**
 * Production chains in a Grand War (2026-12-19): once a minute the commander has its best route carry
 * home what its chain lacks most (parts while they run short; else rubber while no supplied Plantation
 * or Synthetic Plant feeds it), and every route back to credits alone once nothing is short. One route
 * carries cargo at a time: the rest keep paying in full.
 */
function grandCargoPlan(s: GameState, owner: Owner): void {
  if (!chainsOn(s)) return;
  const routes = routesOf(s, owner);
  if (!routes.length) return;
  const p = s.players[owner];
  const rubberFed = s.buildings.some(b => b.owner === owner && b.hp > 0 && (b.kind === 'plantation' || b.kind === 'synthrubber') && supplied(s, b));
  const want: Cargo | null = (p.parts ?? 0) < PARTS_LOW * CARGO_PARTS_SHORT ? 'parts' : !rubberFed && (p.rubber ?? 0) < ASSEMBLY_RUBBER * CARGO_RUBBER_SHORT ? 'rubber' : null;
  let carrier: number | null = null;
  if (want) {
    let best = 0;
    for (const r of routes) {
      const g = tripValue(s, { ...r, cargo: want }).goods;
      if (g > best) {
        best = g;
        carrier = r.id;
      }
    }
  }
  for (const r of routes) {
    const cargo = r.id === carrier ? want : null;
    if (cargoProblem(s, owner, r.id, cargo) === null) doCargo(s, r.id, cargo);
  }
}
/** Parts below this many times PARTS_LOW: the commander imports parts. */
const CARGO_PARTS_SHORT = 3;
/** Rubber below this many Assembly Plant cycles, with no supplied source: it imports rubber. */
const CARGO_RUBBER_SHORT = 4;
