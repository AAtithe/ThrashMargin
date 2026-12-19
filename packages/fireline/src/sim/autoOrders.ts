/**
 * Standing orders (2026-11-28): two commands the player gives once and the units carry out until
 * done or given something else.
 *
 * - Scout the map: recon aircraft only (the Recon Plane, Scout Drone and Pathfinder: airRole
 *   'scout'). Each flies to the nearest ground never seen, then the next, refuelling on its Helipad
 *   when its fuel runs low and going out again once full. When nothing unseen is left it goes home
 *   and the player is told the map is scouted.
 * - Hunt structures: armed ground units and aircraft whose weapons reach structures. Each attacks
 *   the nearest enemy structure the player has found (the same rule that draws it on the map: any
 *   tile of it explored), then the next. Walls are left alone. With nothing found yet they wait where
 *   they are and go as soon as scouting turns one up; aircraft rearm between strikes.
 *
 * The order is Unit.auto, with the goal last given in Unit.autoGoal (a tile for a scout, a structure
 * id for a hunter). Any other order from the player ends it: a move, an attack on something else,
 * anything that replaces the order this module gave; Stop and Return to base end it explicitly
 * (commands.ts). Only a side a person plays (side 0, and online each side in `humans`), each by its
 * own explored map.
 *
 * Pure like the rest of sim/: no clock, no dice. Ties go to the lowest tile index or id.
 */
import { ammoMax, isAir, parkAircraft } from './air';
import { buildingCentre, dist } from './grid';
import { BUILDINGS, UNITS, hitsGround, type Owner } from './rules';
import { isEnemy, playedByPerson } from './sides';
import { exploredOf, log } from './state';
import { unitSpecOf } from './specs';
import type { Building, GameState, Unit } from './types';

export type AutoMode = 'scout' | 'hunt';

/** How often, in ticks, standing orders look for a new goal. */
const AUTO_TICKS = 5;

/** A recon aircraft: the only units that take Scout the map. */
export const canScout = (u: Unit): boolean => u.hp > 0 && UNITS[u.kind].airRole === 'scout';

/** An armed unit whose weapon reaches a structure; ships stay out (most structures are inland). */
export function canHunt(s: GameState, u: Unit): boolean {
  if (u.hp <= 0 || u.kind === 'hauler' || UNITS[u.kind].category === 'naval') return false;
  const w = unitSpecOf(s, u).weapon;
  return !!w && hitsGround(w);
}

/** True while some tile of the map is still unexplored by this side (side 0 when none is named). */
export const mapUnscouted = (s: GameState, owner: Owner = 0): boolean => (exploredOf(s, owner) ?? '').indexOf('0') >= 0;

/** Gives the standing order to every unit named that can take it. Works in place on a cloned state. */
export function startAuto(s: GameState, units: Unit[], mode: AutoMode): void {
  for (const u of units) {
    if (mode === 'scout' ? !canScout(u) : !canHunt(s, u)) continue;
    u.auto = mode;
    delete u.autoGoal;
    u.queue = [];
    // An aircraft on its pad keeps refuelling or rearming first; it goes out once full.
    if (u.order.type !== 'rearm') {
      u.order = { type: 'idle' };
      u.path = [];
      u.pathGoal = -1;
    }
  }
}

export function endAuto(u: Unit): void {
  delete u.auto;
  delete u.autoGoal;
}

/** True when the unit's order is no longer one this module gave: the player has taken it over. */
function overridden(s: GameState, u: Unit): boolean {
  const o = u.order;
  if (o.type === 'idle' || o.type === 'rearm') return false;
  if (u.auto === 'scout') {
    if (o.type !== 'move' || u.autoGoal === undefined) return true;
    return o.x !== (u.autoGoal % s.mapW) + 0.5 || o.y !== ((u.autoGoal / s.mapW) | 0) + 0.5;
  }
  return o.type !== 'attack' || o.target !== u.autoGoal;
}

/** Ready for a new goal: idle, or parked on its pad full of fuel or ammunition. */
function ready(u: Unit): boolean {
  if (u.order.type === 'idle') return true;
  return u.order.type === 'rearm' && isAir(u) && (u.ammo ?? 0) >= ammoMax(u);
}

/**
 * The scout's next tile: the nearest unexplored tile further than its own sight less one (ground that
 * close is seen on the next fold into the explored map), counting tiles within six of another scout's
 * goal twelve tiles further, so scouts spread out. -1 when nothing is unexplored.
 */
function scoutGoal(s: GameState, u: Unit, taken: number[]): number {
  const W = s.mapW;
  const e = exploredOf(s, u.owner) ?? '';
  const near = Math.max(1, unitSpecOf(s, u).sight - 1);
  let best = -1;
  let bestD = Infinity;
  let fallback = -1;
  for (let k = e.indexOf('0'); k >= 0; k = e.indexOf('0', k + 1)) {
    if (fallback < 0) fallback = k;
    const x = (k % W) + 0.5;
    const y = ((k / W) | 0) + 0.5;
    let d = dist(u.x, u.y, x, y);
    if (d < near) continue;
    for (const t of taken) if (Math.abs((t % W) + 0.5 - x) <= 6 && Math.abs(((t / W) | 0) + 0.5 - y) <= 6) d += 12;
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best >= 0 ? best : fallback;
}

/** An enemy structure this explored map has found: any tile of its footprint explored (what the map draws). */
function found(s: GameState, e: string, b: Building): boolean {
  const spec = BUILDINGS[b.kind];
  for (let y = b.y; y < b.y + spec.h; y++) for (let x = b.x; x < b.x + spec.w; x++) if (e.charCodeAt(y * s.mapW + x) === 49) return true;
  return false;
}

/** The hunter's next target: the nearest found enemy structure, walls aside; 0 for none. */
function huntGoal(u: Unit, targets: Building[]): number {
  let best = 0;
  let bestD = Infinity;
  for (const b of targets) {
    const c = buildingCentre(b);
    const d = dist(u.x, u.y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      best = b.id;
    }
  }
  return best;
}

/** One pass of the standing orders, every AUTO_TICKS ticks. Works in place on a cloned state. */
export function autoStep(s: GameState): void {
  if (s.tick % AUTO_TICKS !== 0) return;
  let any = false;
  for (const u of s.units) if (u.auto) any = true;
  if (!any) return;
  // Per side: in an online battle each side a person plays keeps its own (side 0's alone otherwise).
  const targets: (Building[] | undefined)[] = [];
  const taken: number[][] = [];
  for (const u of s.units) if (u.auto === 'scout' && u.autoGoal !== undefined && u.order.type === 'move') (taken[u.owner] ??= []).push(u.autoGoal);
  let scouted = false;
  for (const u of s.units) {
    if (!u.auto || u.hp <= 0) continue;
    if (!playedByPerson(s, u.owner) || overridden(s, u)) {
      endAuto(u);
      continue;
    }
    if (!ready(u)) continue;
    if (u.auto === 'scout') {
      const mine = (taken[u.owner] ??= []);
      const k = scoutGoal(s, u, mine);
      if (k < 0) {
        endAuto(u);
        parkAircraft(s, u);
        if (u.owner === 0) scouted = true;
        continue;
      }
      u.autoGoal = k;
      mine.push(k);
      u.order = { type: 'move', x: (k % s.mapW) + 0.5, y: ((k / s.mapW) | 0) + 0.5 };
    } else {
      const o = u.owner;
      const e = exploredOf(s, o) ?? '';
      const list = (targets[o] ??= s.buildings.filter(b => b.hp > 0 && isEnemy(s, o, b.owner) && !BUILDINGS[b.kind].wall && found(s, e, b)));
      const id = huntGoal(u, list);
      if (!id) {
        // Nothing found yet: wait, and look again next pass.
        delete u.autoGoal;
        continue;
      }
      u.autoGoal = id;
      u.order = { type: 'attack', target: id };
    }
    u.path = [];
    u.pathGoal = -1;
  }
  if (scouted) log(s, 'The whole map is scouted; your recon aircraft are heading home.', 'good');
}
