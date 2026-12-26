// Armour Command (round 11): units inside a Smoke screen.
import { chainCostMul } from './chains';
import { veiled } from './armour';
import { citiesFullProblem, districtProblem, isCity } from './cities';
import { constructionOn, laySite } from './construction';
import { dockTile, frontRow, nearestPassable, occupancy, onMap, passable, tileAt } from './grid';
import { territoryOn, territoryProblem } from './territory';
import { isBridge, isWalkable } from './map';
import { isEnemy, peopleOf, playedByPerson } from './sides';
import { airRoom, canHit, canSendHome, isAir, jetRoom, sendHome } from './air';
import { canHunt, canScout, endAuto, mapUnscouted, startAuto, type AutoMode } from './autoOrders';
import { isShip, launchTile, shoreProblem } from './naval';
import { upgradeNewUnit } from './research';
import { loadoutCost, loadoutOf, queueCostFor } from './loadout';
import type { Target } from './grid';
import {
  BUILD_RADIUS,
  BUILDINGS,
  FUEL_WELL_MIN_ORE,
  MAX_FIELD_YARDS,
  MAX_QUEUE,
  ORDER_QUEUE_MAX,
  SELL_RETURN,
  survivorsFor,
  UNITS,
  airSlotsOf,
  canHide,
  type BuildingKind,
  type Category,
  type Owner,
  type UnitKind,
} from './rules';
import {
  addBuilding,
  addUnit,
  buildTicksOf,
  categoryOf,
  costFor,
  fullCostFor,
  isStructure,
  log,
  queueCap,
  readyStructure,
  syncSkirmishPowers,
  techAllowed,
  unlocked,
} from './state';
import type { Building, GameState, QueueItem, QueuedOrder, Stance, Unit } from './types';
import { goodsPart, hasGoods, oreInReach, payGoods, refundGoods, type Goods } from './industry';
import { buildingSpec, buildingSpecOf, kindSpec, unitSpecOf } from './specs';
// round5:D. Tier three: the Stealth Tank is targetable only when seen (fireline-round5-design.md).
import { stealthSeen } from './sites';
import { aceAfoot } from './ace';
import { highTierQueueable } from './hightiers';
// round6:B. Heroes in free play: recruit limits (fireline-round6-design.md).
import { heroesInPlay, heroRecruitProblem } from './heroes';
import { engineerErrandFits } from './engineers';
import { defuseFits } from './commandos';
import type { HeroKind } from './rules';
import { SIDE_NAMES } from './rules';
// round6:C. Generals (fireline-round6-design.md, workstream C).
import { generalQueueable } from './generals';
// round7:fortification. The Fortification line (fireline-round7-fortification.md).
import { navalCommandOn, structureMaxHp } from './fortify';
// round7:structures begin.
import { bunkerSold, cacheNearTroops, doCancelUpgrade, isOutpost, noCrew, strategicQueueProblem } from './structures';
// round7:structures end.

/**
 * Orders, shared by the player and the computer. Each `can*` check reads the state without
 * changing it; each `do*` applies an order the matching check has passed, to a state the caller
 * has already cloned. The reducer uses the checks to return an illegal action's state untouched.
 */

export function ownUnits(s: GameState, owner: Owner, ids: number[]): Unit[] {
  const want = new Set(ids);
  // Air Command: the Air strike's fighters take no orders.
  return s.units.filter(u => u.owner === owner && want.has(u.id) && !u.sortie);
}

export function canQueue(s: GameState, owner: Owner, category: Category, kind: BuildingKind | UnitKind): boolean {
  if (!(kind in BUILDINGS) && !(kind in UNITS)) return false;
  // A Command Yard is never built, and a Field Yard only ever comes from deploying a Forward Base Truck.
  if (kind === 'hq' || kind === 'fieldyard') return false;
  // Round two: the Sonic Jet flies only the Air strike, never trained.
  if (kind in UNITS && UNITS[kind as UnitKind].powerOnly) return false;
  // round6:B begin. Heroes in free play: the refusal below relaxed when setup.heroes is on, and the
  // one-of-each limit (standing, queued and on the revive cooldown).
  // Heroes are campaign characters, never built, except in a skirmish with heroes on (and advanced
  // tech), where they are recruited once a Command Academy stands (techAllowed, below), one of each.
  if (kind in UNITS && UNITS[kind as UnitKind].hero) {
    if (!heroesInPlay(s)) return false;
    if (heroRecruitProblem(s, owner, kind as HeroKind) !== null) return false;
  }
  // round6:B end.
  // round6:C begin. Generals: one field General per side (standing or queued), and its replacement cooldown.
  if (kind === 'general' && !generalQueueable(s, owner)) return false;
  // round6:C end.
  // round7:fortification: Point Defence, built only once the side has the Point Defence doctrine
  // researched, is now one case of the research gate (BuildingSpec.research, read by unlocked below).
  if (categoryOf(kind) !== category) return false;
  // Grand War: a building that needs workers only while a city has room for it (cities.ts).
  if (category === 'building' && citiesFullProblem(s, owner, kind as BuildingKind)) return false;
  // A mission limits what side 0 may build to what the campaign has unlocked; a skirmish on
  // standard tech, and a mission's enemy, to the original game's kinds.
  if (!techAllowed(s, owner, kind)) return false;
  const p = s.players[owner];
  // Each producer of the kind adds a production line and MAX_QUEUE places (structures: one at a time).
  if (!p.queues[category] || p.queues[category].length >= queueCap(s, owner, category)) return false;
  if (!unlocked(s, owner, kind)) return false;
  // Aircraft: no more than the Helipads serve, counting those already queued.
  if (category === 'air' && airRoom(s, owner) < airSlotsOf(kind as UnitKind)) return false;
  // Air Command: jets no more than the Airfields serve.
  if (category === 'air' && UNITS[kind as UnitKind].jet && jetRoom(s, owner) < airSlotsOf(kind as UnitKind)) return false;
  // Forward Base Trucks: no more than MAX_FIELD_YARDS, counting yards, trucks and trucks queued.
  if (kind === 'basetruck' && fieldYardsOf(s, owner) >= MAX_FIELD_YARDS) return false;
  // High tiers: one Stratos at a time, aloft or queued.
  if (kind in UNITS && !highTierQueueable(s, owner, kind as UnitKind)) return false;
  // Industry: the alloys and fuel part of the price must be in store too.
  if (!hasGoods(p, goodsFor(s, owner, kind))) return false;
  // round7:structures begin. Supply Caches: at most CACHE_MAX held and queued.
  if (kind === 'supplycache' && strategicQueueProblem(s, owner, kind)) return false;
  // round7:structures end.
  // Vehicles: the price includes the current loadout's modules (development lines only).
  if (category === 'vehicle') return p.credits >= queueCostFor(s, owner, kind as UnitKind);
  return p.credits >= costFor(s, owner, kind);
}

/** The alloys and fuel part of this side's price for a kind: nothing without industry (industry.ts). */
export const goodsFor = (s: GameState, owner: Owner, kind: BuildingKind | UnitKind): Goods =>
  goodsPart(s, kind, fullCostFor(s, owner, kind));

export function doQueue(s: GameState, owner: Owner, category: Category, kind: BuildingKind | UnitKind): void {
  const p = s.players[owner];
  const mods = category === 'vehicle' ? loadoutOf(s, owner, kind as UnitKind) : [];
  const goods = goodsFor(s, owner, kind);
  let item: QueueItem;
  if (mods.length) {
    const extra = loadoutCost(mods);
    p.credits -= costFor(s, owner, kind) + extra;
    item = { kind, progress: 0, modules: [...mods], extra };
  } else {
    p.credits -= costFor(s, owner, kind);
    item = { kind, progress: 0 };
  }
  payGoods(p, item, goods);
  p.queues[category].push(item);
}

/** Cancels the last queued item of that kind, refunding it in full. */
export function canCancel(s: GameState, owner: Owner, category: Category, kind: BuildingKind | UnitKind): boolean {
  return s.players[owner].queues[category]?.some(q => q.kind === kind) ?? false;
}

export function doCancel(s: GameState, owner: Owner, category: Category, kind: BuildingKind | UnitKind): void {
  const q = s.players[owner].queues[category];
  for (let i = q.length - 1; i >= 0; i--) {
    if (q[i].kind === kind) {
      const extra = q[i].extra ?? 0;
      const [item] = q.splice(i, 1);
      s.players[owner].credits += costFor(s, owner, kind) + extra;
      refundGoods(s.players[owner], item);
      return;
    }
  }
}

/**
 * A side's Field Yards for the MAX_FIELD_YARDS cap: yards standing, Forward Base Trucks on the map,
 * and trucks in its vehicle queue.
 */
export function fieldYardsOf(s: GameState, owner: Owner): number {
  let n = 0;
  for (const b of s.buildings) if (b.owner === owner && b.kind === 'fieldyard') n++;
  for (const u of s.units) if (u.owner === owner && u.kind === 'basetruck') n++;
  for (const q of s.players[owner].queues.vehicle) if (q.kind === 'basetruck') n++;
  return n;
}

/** Exceptions to the placement rules: a Forward Base Truck deploying (engineering.ts). */
export interface PlacementOptions {
  /** This unit (the truck itself) is not "in the way". */
  ignoreUnit?: number;
  /** No "near your base" rule. */
  anywhere?: boolean;
}

/** Why a structure cannot go at (x, y), or null if it can. Shared with the placement preview. */
export function placementProblem(
  s: GameState,
  owner: Owner,
  kind: BuildingKind,
  x: number,
  y: number,
  occ = occupancy(s),
  opts: PlacementOptions = {},
): string | null {
  const spec = BUILDINGS[kind];
  if (!spec || kind === 'hq') return 'Cannot build that';
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 'Off the map';
  if (!onMap(s, x, y) || !onMap(s, x + spec.w - 1, y + spec.h - 1)) return 'Off the map';
  const foot = new Set<number>();
  for (let ty = y; ty < y + spec.h; ty++)
    for (let tx = x; tx < x + spec.w; tx++) {
      const k = tileAt(s, tx, ty);
      foot.add(k);
      if (!isWalkable(s.tiles[k])) return 'Ground is not clear';
      if (isBridge(s.tiles[k])) return 'Cannot build on a bridge';
      if (s.ore[k] > 0) return 'Cannot build on ore';
      if (occ[k]) return 'Something is already there';
    }
  for (const u of s.units) {
    // Aircraft overhead are no obstacle.
    if (isAir(u) || u.id === opts.ignoreUnit) continue;
    if (u.x >= x - 0.2 && u.x < x + spec.w + 0.2 && u.y >= y - 0.2 && u.y < y + spec.h + 0.2) return 'Units in the way';
  }
  // Never cover a refinery's dock, and a new refinery needs its own dock clear.
  for (const b of s.buildings) {
    if (b.kind !== 'refinery') continue;
    const d = dockTile(s, b);
    if (foot.has(tileAt(s, d.x, d.y))) return 'Blocks a refinery dock';
  }
  if (kind === 'refinery') {
    const d = { x: x + 1, y: frontRow(s, owner, y, spec.h) };
    if (!onMap(s, d.x, d.y) || !isWalkable(s.tiles[tileAt(s, d.x, d.y)]) || occ[tileAt(s, d.x, d.y)]) return 'The dock pad below needs clear ground';
  }
  // Industry: a Fuel Well stands beside an ore field.
  if (kind === 'fuelwell' && oreInReach(s, x, y, spec.w, spec.h) < FUEL_WELL_MIN_ORE) return 'A Fuel Well needs an ore field within three tiles';
  // The naval war: a Naval Yard stands on the shore of open sea.
  if (kind === 'shipyard') {
    const sea = shoreProblem(s, x, y);
    if (sea) return sea;
  }
  // Naval Command (round 12): so do the Dry Dock and the Coastal Gun.
  if (kind === 'drydock' || kind === 'coastalgun') {
    const sea = shoreProblem(s, x, y, kind);
    if (sea) return sea;
  }
  if (opts.anywhere) return null;
  // round7:structures begin. A Supply Cache may also go down beside any of your ground troops, borders or not.
  if (kind === 'supplycache' && cacheNearTroops(s, owner, x, y)) return null;
  // round7:structures end.
  // Grand War: a city holds as many districts as its level allows.
  const district = districtProblem(s, owner, kind, x, y);
  if (district) return district;
  // Territory and workforce (2026-11-21): inside your borders, in place of the build radius.
  if (territoryOn(s)) return territoryProblem(s, owner, kind, x, y);
  // Near something we already own (walls do not count: they cannot creep a base across the map).
  // A Field Yard reaches further than the rest (its own buildRadius).
  const near = s.buildings.some(b => {
    if (b.owner !== owner || !isStructure(b)) return false;
    // round7:structures: an outpost (a Supply Cache or a Decoy) extends no base.
    if (isOutpost(b)) return false;
    const bs = buildingSpecOf(s, b);
    const gapX = Math.max(0, b.x - (x + spec.w - 1), x - (b.x + bs.w - 1));
    const gapY = Math.max(0, b.y - (y + spec.h - 1), y - (b.y + bs.h - 1));
    return Math.max(gapX, gapY) <= (bs.buildRadius ?? BUILD_RADIUS);
  });
  if (!near) return 'Too far from your base';
  return null;
}

export function canPlace(s: GameState, owner: Owner, kind: BuildingKind, x: number, y: number): boolean {
  if (readyStructure(s, owner) !== kind) return false;
  return placementProblem(s, owner, kind, x, y) === null;
}

export function doPlace(s: GameState, owner: Owner, kind: BuildingKind, x: number, y: number): void {
  const [item] = s.players[owner].queues.building.splice(0, 1);
  // Grand War, construction by workers (construction.ts): a site is laid, and workers build the structure.
  if (constructionOn(s)) {
    const full = kindSpec(s, owner, kind).buildTicks;
    const paid = { credits: costFor(s, owner, kind) + (item?.extra ?? 0), alloys: item?.alloys, fuel: item?.fuel };
    laySite(s, owner, kind, x, y, full, paid);
    tell(s, owner, `${buildingSpec(s, owner, kind).name}: building site laid. Free workers will build it.`, 'info');
    return;
  }
  finishPlace(s, owner, kind, x, y);
  tell(s, owner, `${buildingSpec(s, owner, kind).name} placed.`, 'good');
}

/** A structure stands: placed whole, or a construction site finished (construction.ts). */
export function finishPlace(s: GameState, owner: Owner, kind: BuildingKind, x: number, y: number): void {
  const b = addBuilding(s, owner, kind, x, y);
  s.players[owner].stats.built++;
  if (kind === 'refinery') {
    const d = dockTile(s, b);
    const h = addUnit(s, owner, 'hauler', d.x + 0.5, d.y + 0.5);
    h.order = { type: 'harvest', phase: 'seek', tile: -1, refinery: b.id };
    upgradeNewUnit(s, h);
  }
  syncSkirmishPowers(s);
}

export function canSell(s: GameState, owner: Owner, id: number): boolean {
  // Grand War: a city is neither packed up nor sold (cities.ts); its people are not for sale.
  return s.buildings.some(b => b.id === id && b.owner === owner && !isCity(s, b));
}

export function doSell(s: GameState, owner: Owner, id: number): void {
  const b = s.buildings.find(x => x.id === id)!;
  // round7:structures begin. A Bunker's garrison walks out first; an upgrade under way is paid back.
  if (b.garrison) bunkerSold(s, b);
  if (b.upgrade) doCancelUpgrade(s, owner, id);
  // round7:structures end.
  const spec = buildingSpecOf(s, b);
  // Production chains in a Grand War: a chain structure returns its share of the discounted price (chains.ts).
  const refund = Math.floor((spec.cost * chainCostMul(s, b.kind) * SELL_RETURN * (b.hp / /* round7:fortification */ structureMaxHp(s, b))) / 10) * 10;
  s.players[owner].credits += refund;
  s.buildings = s.buildings.filter(x => x.id !== id);
  s.effects.push({ id: s.nextId++, kind: 'sold', x: b.x + spec.w / 2, y: b.y + spec.h / 2, at: s.tick, size: Math.max(spec.w, spec.h) });
  tell(s, owner, `${spec.name} sold for ${refund} credits.`);
  // The crew walks out, unless that was the last structure and the battle is over.
  if (s.buildings.some(o => o.owner === owner && isStructure(o))) spawnSurvivors(s, b, occupancy(s));
  syncSkirmishPowers(s);
}

/**
 * The crew of a structure that has just gone (sold or destroyed, already removed from the state):
 * one to three riflemen by size, for its owner, on its footprint or the ring around it, on clear
 * ground with nobody already standing there. Fewer come out when there is less room. `occ` must
 * not include the structure. Returns how many came out.
 */
export function spawnSurvivors(s: GameState, b: Building, occ: Int32Array): number {
  const spec = BUILDINGS[b.kind];
  // Sandbags have no crew.
  // round7:structures: nor have the outposts, and a Bunker's garrison walks out instead of a crew.
  const want = spec.wall || noCrew(b.kind) ? 0 : survivorsFor(spec.w, spec.h);
  const taken = new Set<number>();
  const MAP_W = s.mapW;
  for (const u of s.units) if (u.hp > 0 && !isAir(u)) taken.add(Math.floor(u.y) * MAP_W + Math.floor(u.x));
  let made = 0;
  // The footprint first, then the ring around it, each in row order, so a replay picks the same.
  for (let ring = 0; ring <= 1 && made < want; ring++)
    for (let y = b.y - ring; y < b.y + spec.h + ring && made < want; y++)
      for (let x = b.x - ring; x < b.x + spec.w + ring && made < want; x++) {
        const inside = x >= b.x && x < b.x + spec.w && y >= b.y && y < b.y + spec.h;
        if (ring === 1 && inside) continue;
        const k = y * MAP_W + x;
        if (taken.has(k) || !passable(s, occ, x, y)) continue;
        taken.add(k);
        addUnit(s, b.owner, 'rifleman', x + 0.5, y + 0.5);
        made++;
      }
  return made;
}

export function canRepair(s: GameState, owner: Owner, id: number): boolean {
  return s.buildings.some(b => b.id === id && b.owner === owner);
}

export function doRepair(s: GameState, id: number): void {
  const b = s.buildings.find(x => x.id === id)!;
  b.repairing = !b.repairing;
}

export function canRally(s: GameState, owner: Owner, id: number, x: number, y: number): boolean {
  if (!validPoint(s, x, y)) return false;
  const b = s.buildings.find(v => v.id === id && v.owner === owner);
  return !!b && (b.kind === 'barracks' || b.kind === 'factory' || b.kind === 'helipad' || /* Air Command */ b.kind === 'airfield' || /* Infantry Command */ b.kind === 'infantryschool' || /* Armour Command */ b.kind === 'armourworks');
}

export function doRally(s: GameState, id: number, x: number, y: number): void {
  const b = s.buildings.find(v => v.id === id)!;
  b.rally = { x, y };
}

const validPoint = (s: GameState, x: number, y: number) =>
  Number.isFinite(x) && Number.isFinite(y) && onMap(s, Math.floor(x), Math.floor(y));

/** True when this unit's current order is one a queued order waits behind. */
const busy = (u: Unit) => u.order.type === 'move' || u.order.type === 'attackMove' || u.order.type === 'attack';

/** Whether a queued order would be taken: an idle unit starts it, a busy one needs queue room. */
const acceptsQueued = (u: Unit) => !busy(u) || u.queue.length < ORDER_QUEUE_MAX;

export function canMove(s: GameState, owner: Owner, ids: number[], x: number, y: number, queue = false): boolean {
  if (!validPoint(s, x, y)) return false;
  const units = ownUnits(s, owner, ids);
  return queue ? units.some(acceptsQueued) : units.length > 0;
}

/**
 * Gives a unit an order. Not queued: replaces whatever it was doing and forgets its queue. Queued:
 * a unit that is idle (or harvesting) starts it at once; a busy one adds it to the end of its
 * queue, if there is room.
 */
function give(u: Unit, o: QueuedOrder, queue: boolean): void {
  if (queue && busy(u)) {
    if (u.queue.length < ORDER_QUEUE_MAX) u.queue.push(o);
    return;
  }
  u.order = o;
  u.engage = o.type === 'attack' ? o.target : 0;
  u.path = [];
  u.pathGoal = -1;
  if (!queue) u.queue = [];
  // An order of the player's (or the commander's) ends an Interceptor's scramble, and an
  // infantryman's walk to a Troop Carrier.
  if (u.scramble) delete u.scramble;
  if (u.boarding) delete u.boarding;
  // round7:structures: and its walk to a Bunker.
  if (u.entering) delete u.entering;
}

/**
 * Spreads a group around the target point so they do not all fight for one tile: unit i of n
 * takes a slot on a small spiral, in the order they were selected.
 */
export function doMove(s: GameState, owner: Owner, ids: number[], x: number, y: number, attackMove: boolean, queue = false): void {
  const units = ownUnits(s, owner, ids);
  const occ = occupancy(s);
  const MAP_W = s.mapW;
  // round6:D begin. Formations and squads: a move with a formation takes its slots from slotsFor
  // (and forms a squad) instead of the spiral below; without one, exactly the spiral as today.
  // A shape is given through doFormationMove (below). Here, a plain move of exactly one squad's
  // members keeps its shape; any other plain move takes the units it names out of their squads.
  // Without squads (every battle until someone forms one) nothing here runs.
  if (s.squads) {
    pruneSquads(s);
    const q = queue ? undefined : wholeSquad(s, units);
    if (q) {
      doFormationMove(s, owner, ids, x, y, attackMove, q.shape);
      return;
    }
    leaveSquads(s, units);
  }
  // round6:D end.
  const slots = formation(units.length);
  units.forEach((u, i) => {
    const [ox, oy] = slots[i] ?? [0, 0];
    let tx = x + ox;
    let ty = y + oy;
    // Aircraft go to their slot whatever the ground there; air.ts keeps them on the map.
    // Naval Command (round 12): a ship's slot is the nearest open water, not the nearest land (which
    // sent a ship ordered to water near the coast onto the beach). Without the toggle, as before.
    const k = isAir(u) ? -1 : nearestPassable(s, occ, tx, ty, 4, isShip(u) && navalCommandOn(s));
    if (k >= 0 && (Math.floor(tx) !== k % MAP_W || Math.floor(ty) !== ((k / MAP_W) | 0))) {
      tx = (k % MAP_W) + 0.5;
      ty = ((k / MAP_W) | 0) + 0.5;
    }
    give(u, attackMove && unitSpecOf(s, u).weapon ? { type: 'attackMove', x: tx, y: ty } : { type: 'move', x: tx, y: ty }, queue);
  });
}

/** Slots on a grid 0.9 tiles apart, nearest first. Integer maths only, so it replays exactly. */
const SLOTS: [number, number][] = (() => {
  const out: [number, number, number][] = [];
  for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) out.push([dx, dy, dx * dx + dy * dy]);
  out.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
  return out.map(([dx, dy]) => [dx * 0.9, dy * 0.9]);
})();

function formation(n: number): [number, number][] {
  return SLOTS.slice(0, Math.max(1, Math.min(n, SLOTS.length)));
}

// round6:D begin. Formations and squads: slotsFor(shape, n, facing), the role order, and the
// 'formation' action's check and work (or in a formations.ts of D's own, imported here).
import { facingOf, formsUp, isFormationShape, leaveSquads, pruneSquads, slotOrder, slotScale, slotsFor, slowest, squadLeader, wholeSquad } from './formations';
import type { FormationShape } from './rules';
import type { Squad } from './types';
import { tell } from './state';

/**
 * A move in a formation: slots from slotsFor, facing from the group's middle to the point (or
 * `facing` when given), handed out by role then id. Not queued, the ground units form a squad (ids
 * from s.nextId) that keeps to its slowest member's pace, leaving any squads they were in; queued,
 * each unit queues its slot and squads are left as they are. Aircraft and ships take a slot but join no squad
 * (formsUp: formations are for land units).
 */
export function doFormationMove(
  s: GameState,
  owner: Owner,
  ids: number[],
  x: number,
  y: number,
  attackMove: boolean,
  shape: FormationShape,
  queue = false,
  facing?: number,
): void {
  const units = ownUnits(s, owner, ids);
  if (!units.length) return;
  const occ = occupancy(s);
  const MAP_W = s.mapW;
  let cx = 0;
  let cy = 0;
  for (const u of units) {
    cx += u.x;
    cy += u.y;
  }
  cx /= units.length;
  cy /= units.length;
  const face = facing ?? facingOf(x - cx, y - cy, 0);
  const ordered = slotOrder(s, units, shape);
  const scale = slotScale(face);
  const slots = slotsFor(shape, ordered.length, face);
  const ground = ordered.filter(formsUp);
  if (!queue) leaveSquads(s, ground);
  const squad = !queue && ground.length >= 2;
  const q: Squad | null = squad
    ? { id: s.nextId++, leader: squadLeader(ground).id, shape, members: ground.map(u => u.id), facing: face, x, y, attack: attackMove, pace: slowest(s, ground) }
    : null;
  ordered.forEach((u, i) => {
    const ox = slots[i][0] * scale;
    const oy = slots[i][1] * scale;
    let tx = x + ox;
    let ty = y + oy;
    const k = isAir(u) ? -1 : nearestPassable(s, occ, tx, ty, 4);
    if (k >= 0 && (Math.floor(tx) !== k % MAP_W || Math.floor(ty) !== ((k / MAP_W) | 0))) {
      tx = (k % MAP_W) + 0.5;
      ty = ((k / MAP_W) | 0) + 0.5;
    }
    // A tile once taken counts as blocked for the slots after it, so no two units share one.
    if (k >= 0) occ[k] = -1;
    give(u, attackMove && unitSpecOf(s, u).weapon ? { type: 'attackMove', x: tx, y: ty } : { type: 'move', x: tx, y: ty }, queue);
    if (q && formsUp(u)) {
      u.squad = q.id;
      u.slotX = ox;
      u.slotY = oy;
    }
  });
  if (q) {
    pruneSquads(s);
    s.squads = [...(s.squads ?? []), q];
  }
}

/** Legal when the shape is one of FORMATION_SHAPES and the move itself would be. */
export function canFormationMove(s: GameState, owner: Owner, ids: number[], x: number, y: number, queue: boolean, shape: unknown): boolean {
  return isFormationShape(shape) && canMove(s, owner, ids, x, y, queue);
}

/** Legal when the shape is known (or 'none') and there is something to do: two land units to form up, or a squad to leave. */
export function canFormation(s: GameState, owner: Owner, ids: number[], shape: unknown): boolean {
  const units = ownUnits(s, owner, ids);
  if (shape === 'none') return units.some(u => u.squad !== undefined);
  if (!isFormationShape(shape)) return false;
  return units.filter(formsUp).length >= 2;
}

/**
 * Forms these units up where they stand, as a squad: around their middle, facing the way they face
 * on the whole. 'none' takes them out of their squads instead, leaving their orders alone.
 */
export function doFormation(s: GameState, owner: Owner, ids: number[], shape: FormationShape | 'none'): void {
  const units = ownUnits(s, owner, ids);
  if (shape === 'none') {
    leaveSquads(s, units);
    return;
  }
  const ground = units.filter(formsUp);
  let cx = 0;
  let cy = 0;
  let fx = 0;
  let fy = 0;
  for (const u of ground) {
    cx += u.x;
    cy += u.y;
    fx += u.fx;
    fy += u.fy;
  }
  const n = ground.length;
  doFormationMove(s, owner, ground.map(u => u.id), cx / n, cy / n, false, shape, false, facingOf(fx, fy, 0));
}
// round6:D end.

/** The enemy unit or structure with this id, or null. */
function enemyTarget(s: GameState, owner: Owner, target: number): Target | null {
  const u = s.units.find(v => v.id === target && isEnemy(s, owner, v.owner) && (!(canHide(v.kind) || aceAfoot(v) || (s.smokes !== undefined && veiled(s, v))) || stealthSeen(s, v, owner)));
  if (u) return { unit: u };
  const b = s.buildings.find(v => v.id === target && isEnemy(s, owner, v.owner));
  return b ? { building: b } : null;
}

/** Legal when at least one of the units named has a weapon that can reach the target (air or ground). */
export function canAttack(s: GameState, owner: Owner, ids: number[], target: number, queue = false): boolean {
  const t = enemyTarget(s, owner, target);
  // The Engineer hero's errand (engineers.ts): an enemy structure to capture or his own to mend, though he carries no weapon.
  if (ownUnits(s, owner, ids).some(u => engineerErrandFits(s, u, target) && (!queue || acceptsQueued(u)))) return true;
  // Defusing (commandos.ts, C1): soldiers told to their own structure, where their side has seen a charge.
  if (ownUnits(s, owner, ids).some(u => defuseFits(s, u, target) && (!queue || acceptsQueued(u)))) return true;
  if (!t) return false;
  return ownUnits(s, owner, ids).some(u => {
    const w = unitSpecOf(s, u).weapon;
    // Air Command: or its second weapon (the Strike Fighter's missiles at aircraft).
    const w2 = unitSpecOf(s, u).weapon2;
    return ((!!w && canHit(w, t)) || (!!w2 && canHit(w2, t))) && (!queue || acceptsQueued(u));
  });
}

/** Units whose weapons cannot reach the target (a tank and an aircraft, flak and a tank) ignore the order. */
export function doAttack(s: GameState, owner: Owner, ids: number[], target: number, queue = false): void {
  const t = enemyTarget(s, owner, target);
  for (const u of ownUnits(s, owner, ids)) {
    if (engineerErrandFits(s, u, target) || defuseFits(s, u, target)) {
      give(u, { type: 'attack', target }, queue);
      // Not a target to shoot: the errand walks him there (tick.ts).
      if (u.order.type === 'attack' && u.order.target === target) u.engage = 0;
      continue;
    }
    if (!t) continue;
    const w = unitSpecOf(s, u).weapon;
    const w2 = unitSpecOf(s, u).weapon2;
    if (!w || (t && !canHit(w, t) && !(w2 && canHit(w2, t)))) continue;
    give(u, { type: 'attack', target }, queue);
  }
}

const STANCES: readonly Stance[] = ['aggressive', 'guard', 'hold'];

/** Units a stance means something to: the armed, and the Repair Truck (on hold it stays where it is put). */
const takesStance = (s: GameState, u: Unit) => !!unitSpecOf(s, u).weapon || !!UNITS[u.kind].mender;

/** Legal when at least one of the armed units named would change stance. */
export function canStance(s: GameState, owner: Owner, ids: number[], stance: Stance): boolean {
  if (!STANCES.includes(stance)) return false;
  return ownUnits(s, owner, ids).some(u => takesStance(s, u) && u.stance !== stance);
}

export function doStance(s: GameState, owner: Owner, ids: number[], stance: Stance): void {
  for (const u of ownUnits(s, owner, ids)) {
    if (!takesStance(s, u)) continue;
    u.stance = stance;
    // Holding fire: an idle unit drops whatever it was shooting at.
    if (stance === 'hold' && u.order.type === 'idle') {
      u.engage = 0;
      u.path = [];
      u.pathGoal = -1;
    }
  }
}

/** A standing structure of this kind on this side, nearest (x, y), or null. */
function nearestOwn(s: GameState, owner: Owner, kind: BuildingKind, x: number, y: number): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of s.buildings) {
    if (b.owner !== owner || b.kind !== kind || b.hp <= 0) continue;
    const spec = BUILDINGS[b.kind];
    const d = (b.x + spec.w / 2 - x) ** 2 + (b.y + spec.h / 2 - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Whether Return to base means anything to this unit: an aircraft with a Helipad to go to, or a ship with a Naval Yard. */
function homeable(s: GameState, owner: Owner, u: Unit): boolean {
  if (canSendHome(u)) return !!nearestOwn(s, owner, 'helipad', u.x, u.y) || /* Air Command */ !!nearestOwn(s, owner, 'airfield', u.x, u.y);
  if (isShip(u)) return !!nearestOwn(s, owner, 'shipyard', u.x, u.y);
  return false;
}

/** Legal when at least one of the units named is an aircraft or a ship with somewhere to go home to. */
export function canHome(s: GameState, owner: Owner, ids: number[]): boolean {
  return ownUnits(s, owner, ids).some(u => homeable(s, owner, u));
}

/**
 * Return to base. Aircraft fly home to their Helipad (or the nearest with room), land, rearm and are
 * repaired there, and stay parked. Ships sail to the open water beside their nearest Naval Yard,
 * which mends them. Anything else named is left alone; either way the waypoint queue is dropped.
 */
export function doHome(s: GameState, owner: Owner, ids: number[]): void {
  let occ: Int32Array | null = null;
  for (const u of ownUnits(s, owner, ids)) {
    if (!homeable(s, owner, u)) continue;
    // Standing orders end: otherwise a scout would take off again the moment it was refuelled.
    endAuto(u);
    if (isAir(u)) {
      sendHome(s, u);
      continue;
    }
    const yard = nearestOwn(s, owner, 'shipyard', u.x, u.y)!;
    occ ??= occupancy(s);
    const k = launchTile(s, occ, yard);
    if (k < 0) continue;
    give(u, { type: 'move', x: (k % s.mapW) + 0.5, y: ((k / s.mapW) | 0) + 0.5 }, false);
  }
}

/**
 * Units Disband can dismiss: not a hero or a General (a mission or the battle may hang on them), and
 * not a carrier with anyone aboard (they would go with it).
 */
// heroes:C4: a hijacked vehicle carries the Commando, so it is never disbanded with him.
const disbandable = (u: Unit) => u.hp > 0 && !u.hero && u.kind !== 'general' && !u.carried?.length && !u.crewOf;

/** Legal when at least one of the units named can be dismissed. */
export function canDisband(s: GameState, owner: Owner, ids: number[]): boolean {
  return ownUnits(s, owner, ids).some(disbandable);
}

/**
 * Disband: the units named are taken off the map for good, with nothing paid back. The way out for a
 * unit wedged where no order can free it. Anyone walking to a dismissed carrier stops.
 */
export function doDisband(s: GameState, owner: Owner, ids: number[]): void {
  const gone = new Set(ownUnits(s, owner, ids).filter(disbandable).map(u => u.id));
  if (!gone.size) return;
  s.units = s.units.filter(u => !gone.has(u.id));
  for (const u of s.units) {
    if (u.boarding && gone.has(u.boarding)) {
      delete u.boarding;
      u.order = { type: 'idle' };
    }
  }
  tell(s, owner, gone.size === 1 ? 'Unit disbanded.' : `${gone.size} units disbanded.`, 'info');
}

export function canStop(s: GameState, owner: Owner, ids: number[]): boolean {
  return ownUnits(s, owner, ids).length > 0;
}

/**
 * Why a standing order (autoOrders.ts) cannot be given to these units, or null. Only a side a person
 * plays (side 0, and online each side in `humans`): scouting aims at its explored map, and hunting at
 * the structures it has found.
 */
export function autoProblem(s: GameState, owner: Owner, ids: number[], mode: AutoMode): string | null {
  if (!playedByPerson(s, owner)) return 'Only your own side takes standing orders.';
  const units = ownUnits(s, owner, ids);
  if (mode === 'scout') {
    if (!units.some(canScout)) return 'Only recon aircraft scout: the Recon Plane, Scout Drone and Pathfinder.';
    if (!mapUnscouted(s, owner)) return 'The whole map is already scouted.';
    return null;
  }
  if (mode === 'hunt') return units.some(u => canHunt(s, u)) ? null : 'None of these can attack structures.';
  return 'Unknown standing order.';
}

export function doAuto(s: GameState, owner: Owner, ids: number[], mode: AutoMode): void {
  startAuto(s, ownUnits(s, owner, ids), mode);
}

export function doStop(s: GameState, owner: Owner, ids: number[]): void {
  for (const u of ownUnits(s, owner, ids)) {
    endAuto(u);
    u.order = { type: 'idle' };
    u.engage = 0;
    u.path = [];
    u.pathGoal = -1;
    u.queue = [];
  }
}

export function canHarvest(s: GameState, owner: Owner, ids: number[], tile?: number, refinery?: number): boolean {
  if (!ownUnits(s, owner, ids).some(u => u.kind === 'hauler')) return false;
  if (tile !== undefined && (!Number.isInteger(tile) || tile < 0 || tile >= s.ore.length || s.ore[tile] <= 0)) return false;
  if (refinery !== undefined && !s.buildings.some(b => b.id === refinery && b.owner === owner && b.kind === 'refinery')) return false;
  return true;
}

export function doHarvest(s: GameState, owner: Owner, ids: number[], tile?: number, refinery?: number): void {
  for (const u of ownUnits(s, owner, ids)) {
    if (u.kind !== 'hauler') continue;
    // A field the hauler was assigned survives being sent to a refinery, so a player can set both.
    const field = u.order.type === 'harvest' ? u.order.field : undefined;
    if (refinery !== undefined) {
      u.order = { type: 'harvest', phase: 'return', tile: -1, refinery };
      if (field !== undefined) u.order.field = field;
    } else {
      u.order = { type: 'harvest', phase: 'seek', tile: tile ?? -1, refinery: 0 };
      // Sent to a tile of ore: that tile's field becomes its assignment.
      if (tile !== undefined) u.order.field = tile;
    }
    u.queue = [];
    u.path = [];
    u.pathGoal = -1;
  }
}

export { buildTicksOf };

/**
 * Why this side cannot surrender, or null. Only a side a person plays, while it still stands: the battle
 * itself decides when a side falls, so giving up is the same thing done at once.
 */
export function surrenderProblem(s: GameState, owner: Owner): string | null {
  if (!playedByPerson(s, owner)) return 'Only a person gives up';
  if (!s.buildings.some(b => b.owner === owner && b.hp > 0) && !s.units.some(u => u.owner === owner && u.hp > 0)) return 'That side has already fallen';
  return null;
}

/** Every structure and unit of the side falls; the next tick clears them and decides the battle. */
export function doSurrender(s: GameState, owner: Owner): void {
  for (const b of s.buildings) if (b.owner === owner) b.hp = 0;
  for (const u of s.units) if (u.owner === owner) u.hp = 0;
  for (const p of peopleOf(s)) tell(s, p, p === owner ? 'You have surrendered.' : `${SIDE_NAMES[owner]} has surrendered.`, p === owner ? 'bad' : isEnemy(s, p, owner) ? 'good' : 'bad');
}
