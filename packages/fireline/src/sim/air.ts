import { buildingCentre, dist, distToTarget, targetPoint, type Target } from './grid';
import { loadMunition } from './production';
import { burnLoadFuel, industryOn } from './industry';
import {
  AIR_AMMO,
  AIR_EDGE,
  BOMB_GAP,
  SWIFT_BOMB_FLIGHT,
  SWIFT_BOMB_GAP,
  BOMB_PATCH,
  FLIGHT_TICKS,
  FUEL_RESERVE,
  FUEL_TICKS,
  HELIPAD_MEND_HP,
  HELIPAD_MEND_TICKS,
  HELIPAD_SLOTS,
  ORBIT_COS,
  ORBIT_SIN,
  REARM_TICKS,
  SCRAMBLE_LEASH,
  SCRAMBLE_RANGE,
  UNITS,
  VET_DAMAGE,
  airSlotsOf,
  FUEL_HOVER_BURN,
  FUEL_REFUEL_TICKS,
  FUEL_TURN_MARGIN,
  ISLAND_FUEL_RANGE,
  isAirKind,
  hitsAir,
  hitsGround,
  hitsNaval,
  type AirRole,
  type Owner,
  type UnitKind,
  type Weapon,
} from './rules';
import { migrateLoadouts } from './loadout';
import { airDamageMulOf, airSpeedOf, damageMulOf, migratePaths, migrateResearch, rearmMulOf, researchTicksOf, splashMulOf, swiftAirOn } from './research';
import { erasOn } from './eras';
// round7:fortification: a save's research is checked against the lines its battle offers.
import { linesFor } from './fortify';
import { maxHpOf, researchModeOf } from './state';
import { isEnemy } from './sides';
import type { Building, GameState, Unit } from './types';
import { unitSpecOf } from './specs';
// Air Command (round 9): Airfields beside Helipads, the second weapon, Air superiority, radar cover and the Air strike.
import { airSuperiorityMul, isPadKind, onSortie, padFits, padSlotsOf, radarContacts, radarCovers } from './aircommand';
import { AIRFIELD_MEND, AIRFIELD_REARM, AIR_STRIKE_DAMAGE, AIR_STRIKE_GAP, AIR_STRIKE_KIND, AIR_STRIKE_LOADS, AIR_STRIKE_PLANES, AIR_STRIKE_SPREAD, POWERS } from './rules';
import { addUnit, log, tell } from './state';

/**
 * Aircraft (fireline-round4-design.md, workstream A): Gunships and Bombers. They fly in straight
 * lines, ignoring tiles, occupancy and structures, kept a little inside the map's edge. They are
 * never pushed by crowding (`separate` in tick.ts skips them) and never block a ground unit, since
 * ground movement only asks the tiles and the structures. Sight and the fog treat them like
 * anything else.
 *
 * Every aircraft carries AIR_AMMO loads (`u.ammo`) and belongs to a Helipad (`u.pad`), which serves
 * HELIPAD_SLOTS of them. Out of ammunition, it flies back to its Helipad (or, with that gone, to
 * another with room) and takes on a load every REARM_TICKS; with no Helipad anywhere it waits where
 * it is. Full again, it stays parked on the pad until ordered, or runs its next queued order; a
 * parked Gunship fires at ground targets in reach of its pad without leaving it.
 *
 * A Gunship fires rockets at ground targets, one load a shot, like a ground unit: it holds its
 * position while guarding, chases when aggressive or ordered, and fires from a hover. A Bomber
 * sent to attack flies at the target and, close enough and lined up, starts a run: one bomb every
 * BOMB_GAP ticks along its heading until all are gone. A run once begun is always finished; then it
 * goes home to rearm. Bombs never hit aircraft, and flak never hits the ground (tick.ts `hit`).
 *
 * The air war (2026-11-10) adds two more. The Recon Plane is unarmed: its loads are fuel, burnt one
 * every FUEL_TICKS while it is off its pad, and it turns for home at FUEL_RESERVE. Sent to a point it
 * circles there; its waypoint queue makes a patrol. It sees far and, as a detector, uncovers Stealth
 * Tanks and Spies (sites.ts, mission.ts). The Interceptor fires anti-air missiles at aircraft only,
 * fights like a Gunship, and parked full on its pad (not on hold) scrambles at enemy aircraft within
 * SCRAMBLE_RANGE of the pad, breaks off beyond SCRAMBLE_LEASH, and lands again when the sky is clear.
 */

/** What the air layer borrows from tick.ts, which owns targeting and firing for everything. */
export interface AirHooks {
  lookup(id: number): Target | null;
  acquire(owner: Owner, x: number, y: number, range: number, w: Weapon): number;
  fire(owner: Owner, sx: number, sy: number, w: Weapon, t: Target, shooter: number, damageMul: number): void;
  nextOrder(u: Unit): void;
}

/** True for an aircraft. */
export const isAir = (u: Unit): boolean => UNITS[u.kind].category === 'air';

/**
 * How this aircraft fights (UnitSpec.airRole, round 6): 'strafe' (Gunship, Kestrel), 'bomb' (Bomber,
 * Heavy Bomber, Firebrand), 'scout' (Recon Plane), 'intercept' (Interceptor), 'transport' (Troop
 * Carrier); undefined off aircraft. A role is part of a kind's identity, the same for every army.
 */
export const airRoleOf = (u: Unit): AirRole | undefined => UNITS[u.kind].airRole;

/** Full ammunition for this aircraft (0 for anything else). */
export const ammoMax = (u: Unit): number => AIR_AMMO[u.kind] ?? 0;

/** True for a standing Helipad (or, with Air Command, Airfield) of this side. */
const isPad = (s: GameState, b: Building | undefined, owner: Owner): b is Building =>
  !!b && isPadKind(b.kind) && b.owner === owner && b.hp > 0;

/** How many of this Helipad's places its aircraft take (a Heavy Bomber takes two), leaving out `except`. */
export function padLoad(s: GameState, padId: number, except = 0): number {
  let n = 0;
  for (const u of s.units) if (u.pad === padId && u.id !== except && u.hp > 0 && isAir(u)) n += airSlotsOf(u.kind);
  return n;
}

/**
 * The Helipad this aircraft should land on: its own while it stands, else the nearest of its side's
 * with room (which it then belongs to), else 0 (it waits).
 */
export function homePad(s: GameState, u: Unit): number {
  // Round two: an aircraft based on a carrier goes home to its deck (pad 0; rearm reads u.deck).
  if (deckOf(s, u)) return 0;
  if (u.deck) delete u.deck;
  if (u.pad) {
    const own = s.buildings.find(b => b.id === u.pad);
    if (isPad(s, own, u.owner)) return own.id;
  }
  // Round two: with fuel to think of (the Island), the nearest place to land, carriers included.
  if (fuelOn(s)) {
    const base = nearestBase(s, u);
    if (base?.deck) {
      u.deck = base.deck;
      u.pad = 0;
      return 0;
    }
  }
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of s.buildings) {
    // Air Command: a jet only on an Airfield, and an Airfield's four places.
    if (!isPad(s, b, u.owner) || !padFits(b, u.kind) || padLoad(s, b.id, u.id) + airSlotsOf(u.kind) > padSlotsOf(b)) continue;
    const c = buildingCentre(b);
    const d = dist(u.x, u.y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  u.pad = best ? best.id : 0;
  return u.pad;
}

/** Where this aircraft sits on its pad: the left or right half, by its place among the pad's aircraft. */
export function padSpot(s: GameState, pad: Building, u: Unit): { x: number; y: number } {
  // Air Command: an Airfield's four places, two rows of two; a Heavy Bomber takes the middle of its row.
  if (pad.kind === 'airfield') {
    let at = 0;
    for (const v of s.units) if (v.pad === pad.id && v.id < u.id && v.hp > 0 && isAir(v)) at += airSlotsOf(v.kind);
    const row = Math.floor(at / 2) % 2;
    if (airSlotsOf(u.kind) >= 2) return { x: pad.x + 1.5, y: pad.y + 0.85 + row * 1.3 };
    return { x: pad.x + 0.85 + (at % 2) * 1.3, y: pad.y + 0.85 + row * 1.3 };
  }
  // A Heavy Bomber, taking the whole pad, sits in its middle.
  if (airSlotsOf(u.kind) >= HELIPAD_SLOTS) return { x: pad.x + HELIPAD_SLOTS / 2, y: pad.y + 1 };
  let place = 0;
  for (const v of s.units) if (v.pad === pad.id && v.id < u.id && v.hp > 0 && isAir(v)) place += airSlotsOf(v.kind);
  return { x: pad.x + 0.5 + (place % HELIPAD_SLOTS), y: pad.y + 1 };
}

/** Flies straight toward (x, y), kept inside the map. True once there. */
function fly(s: GameState, u: Unit, x: number, y: number): boolean {
  const tx = Math.max(AIR_EDGE, Math.min(s.mapW - AIR_EDGE, x));
  const ty = Math.max(AIR_EDGE, Math.min(s.mapH - AIR_EDGE, y));
  const sp = unitSpecOf(s, u).speed * airSpeedOf(s, u.owner, u.kind);
  const dx = tx - u.x;
  const dy = ty - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d <= sp) {
    u.x = tx;
    u.y = ty;
    return true;
  }
  u.x += (dx / d) * sp;
  u.y += (dy / d) * sp;
  u.fx = dx / d;
  u.fy = dy / d;
  return false;
}

function aimAt(u: Unit, x: number, y: number): void {
  const dx = x - u.x;
  const dy = y - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.0001) return;
  u.tx = dx / d;
  u.ty = dy / d;
}

/** Heads for a Helipad to rearm, keeping the waypoint queue for afterwards. */
function goRearm(s: GameState, u: Unit): void {
  u.order = { type: 'rearm', pad: homePad(s, u) };
  u.engage = 0;
  if (u.scramble) delete u.scramble;
}

/**
 * Sends an aircraft home to its pad to rearm and stay parked: what the computer does with aircraft
 * it has no strike for. Works in place on a cloned state.
 */
export function parkAircraft(s: GameState, u: Unit): void {
  goRearm(s, u);
  u.path = [];
  u.pathGoal = -1;
}

/**
 * Whether the player's Return to base order means anything to this unit: an aircraft not on a bomb
 * run (which always finishes, then heads home anyway) that is not already on its way home or parked.
 */
export const canSendHome = (u: Unit): boolean => isAir(u) && !u.bombRun && u.order.type !== 'rearm';

/** Return to base for an aircraft: home to its Helipad (or another with room), land, rearm, repair, stay. */
export function sendHome(s: GameState, u: Unit): void {
  parkAircraft(s, u);
  u.queue = [];
}

/** True when this weapon can fire at this target, by whether it is in the air. */
export function canHit(w: Weapon, t: Target): boolean {
  // High tiers: the Stratos flies above every weapon.
  if (t.unit && UNITS[t.unit.kind].untouchable) return false;
  // heroes:F5. Nor anything a General in his command post (commandPost.ts).
  if (t.unit && t.unit.posted !== undefined) return false;
  if (t.unit && isAir(t.unit)) return hitsAir(w);
  // The naval war: ships by hitsNaval (the torpedo reaches them; flak never does).
  if (t.unit && UNITS[t.unit.kind].category === 'naval') return hitsNaval(w);
  return hitsGround(w);
}

/**
 * The weapon this aircraft fires at this target: its own when that reaches it, else (Air Command's
 * Strike Fighter) its second weapon when that does, else none. With no second weapon, exactly
 * `canHit(spec.weapon, t)` as before.
 */
export function weaponAt(s: GameState, u: Unit, t: Target): Weapon | null {
  const spec = unitSpecOf(s, u);
  if (spec.weapon && canHit(spec.weapon, t)) return spec.weapon;
  if (spec.weapon2 && canHit(spec.weapon2, t)) return spec.weapon2;
  return null;
}

/**
 * One tick of one aircraft, on a state the reducer has already cloned. Round two wraps the flying in the
 * carrier's deck (its aircraft go down with it) and, on the Island, fuel: burnt by the distance flown
 * (FUEL_HOVER_BURN of its speed while it hovers), topped up landed, and watched so it turns for the nearest
 * place to land before it cannot reach one. Dry, it falls.
 */
export function updateAircraft(s: GameState, u: Unit, h: AirHooks): void {
  if (u.parked && u.deck && !deckOf(s, u)) {
    downed(s, u, 'went down with its carrier');
    return;
  }
  const fmax = fuelMaxOf(s, u);
  const x0 = u.x;
  const y0 = u.y;
  flight(s, u, h);
  if (u.parked && u.order.type !== 'rearm') delete u.parked;
  if (!fmax || u.hp <= 0) return;
  if (u.fuel === undefined) u.fuel = fmax;
  if (u.parked) return;
  const moved = dist(x0, y0, u.x, u.y);
  u.fuel = Math.max(0, u.fuel - Math.max(moved, unitSpecOf(s, u).speed * FUEL_HOVER_BURN));
  if (u.fuel <= 0) {
    downed(s, u, 'ran out of fuel and went down');
    return;
  }
  // Every fifth tick, airborne and not already on its way down: can it still reach a place to land?
  if (u.order.type === 'rearm' || u.bombRun || (s.tick + u.id) % 5 !== 0) return;
  const base = nearestBase(s, u);
  if (!base) return;
  const sp = unitSpecOf(s, u).speed * airSpeedOf(s, u.owner, u.kind);
  if (u.fuel > dist(u.x, u.y, base.x, base.y) + FUEL_TURN_MARGIN + sp * 6) return;
  if (base.deck) {
    u.deck = base.deck;
    u.pad = 0;
  } else {
    delete u.deck;
    u.pad = base.pad!;
  }
  // Home to refuel and stay, as Return to base does: sent out again, it would only turn back again.
  u.queue = [];
  goRearm(s, u);
  if ((s.tick + u.id) % 50 === 0) tell(s, u.owner, `${unitSpecOf(s, u).name} turning back to refuel.`);
}

/** An aircraft lost (fuel, or its carrier sunk): it falls where it is. */
function downed(s: GameState, u: Unit, how: string): void {
  u.hp = 0;
  tell(s, u.owner, `${unitSpecOf(s, u).name} ${how}.`, 'bad');
}

/** The flying itself: everything an aircraft did in a tick before round two. */
function flight(s: GameState, u: Unit, h: AirHooks): void {
  const spec = unitSpecOf(s, u);
  const role = airRoleOf(u);
  const max = ammoMax(u);
  if (u.ammo === undefined) u.ammo = max;
  if (u.cooldown > 0) u.cooldown--;
  // Air Command: a fighter on the Air strike flies its pass whatever it is told.
  if (u.sortie) {
    sortieStep(s, u, h);
    return;
  }
  // Unarmed roles (air war): the Troop Carrier ('transport') and the Recon Plane ('scout').
  const w = spec.weapon;
  if (!w || role === 'transport' || role === 'scout') {
    if (role === 'transport') carrierStep(s, u, h, max);
    else reconStep(s, u, h, max);
    return;
  }
  // A fighter guards and hunts: the ground for a 'strafe' aircraft, the air for an 'intercept' one.
  const fighter = role === 'strafe' || role === 'intercept';

  // A Bomber's run, once begun, is always finished: straight on, a bomb every BOMB_GAP ticks.
  if (u.bombRun) {
    fly(s, u, u.x + u.fx, u.y + u.fy);
    if (u.cooldown === 0 && u.ammo > 0) dropBomb(s, u, w);
    if (u.ammo <= 0) {
      delete u.bombRun;
      goRearm(s, u);
    }
    return;
  }

  // Empty: home to rearm, unless flying somewhere it was sent.
  if (u.ammo <= 0 && u.order.type !== 'rearm' && u.order.type !== 'move') goRearm(s, u);

  const o = u.order;
  switch (o.type) {
    case 'rearm': {
      rearm(s, u, h, max);
      break;
    }
    case 'move': {
      u.engage = 0;
      if (fly(s, u, o.x, o.y)) h.nextOrder(u);
      break;
    }
    case 'attack': {
      const t = h.lookup(o.target);
      // Air Command: the Strike Fighter's missiles reach what its rockets cannot.
      const tw = t ? weaponAt(s, u, t) : null;
      if (!t || !tw) {
        h.nextOrder(u);
        break;
      }
      // A scrambled Interceptor chases no further than its leash from the pad.
      if (u.scramble && !onLeash(s, u)) {
        goRearm(s, u);
        break;
      }
      u.engage = o.target;
      if (role === 'bomb') bomberAttack(s, u, w, t);
      else gunshipFight(s, u, h, tw, t, true);
      break;
    }
    case 'attackMove': {
      if (fighter && engaged(s, u, h, w, spec.sight + 1)) break;
      // A Bomber on attack-move bombs the first enemy structure it comes near, then goes home to
      // rearm: sent along a line it would otherwise fly to the point and hover with a full bay.
      if (role === 'bomb' && u.ammo > 0) {
        const t = bomberMark(s, u, h, spec.sight + 2);
        if (t) {
          bomberAttack(s, u, w, t);
          break;
        }
      }
      if (fly(s, u, o.x, o.y)) h.nextOrder(u);
      break;
    }
    default: {
      // Back from a scramble with the target gone: the next intruder near the pad, else home.
      if (u.scramble) {
        if (!(u.ammo > 0 && scramble(s, u, h, w, true))) goRearm(s, u);
        break;
      }
      // Idle: hovering. A Gunship with rockets guards the ground it holds, an Interceptor the air,
      // or hunts when aggressive.
      if (fighter && u.ammo > 0 && u.stance !== 'hold') {
        engaged(s, u, h, w, u.stance === 'aggressive' ? spec.sight + 1 : w.range + 0.5);
      } else u.engage = 0;
      break;
    }
  }
  // A turret, if any, drifts back to the heading when not shooting.
  if (!u.engage) {
    u.tx += (u.fx - u.tx) * 0.2;
    u.ty += (u.fy - u.ty) * 0.2;
    const d = Math.sqrt(u.tx * u.tx + u.ty * u.ty);
    if (d < 0.0001) {
      u.tx = u.fx;
      u.ty = u.fy;
    } else {
      u.tx /= d;
      u.ty /= d;
    }
  }
}

/**
 * A Gunship keeping or finding a target within `range` and fighting it. True while it has one, so
 * an attack-move holds its course until the target is dealt with.
 */
function engaged(s: GameState, u: Unit, h: AirHooks, w: Weapon, range: number): boolean {
  // Air Command: a Strike Fighter's second weapon. Aircraft first (its missiles), then the ground.
  const w2 = unitSpecOf(s, u).weapon2;
  const hits = (t: Target): boolean => canHit(w, t) || (!!w2 && canHit(w2, t));
  let t = u.engage ? h.lookup(u.engage) : null;
  if (t && (!hits(t) || distToTarget(u.x, u.y, t) > range + 2)) t = null;
  if (!t && (s.tick + u.id) % 4 === 0) {
    const found = (w2 ? h.acquire(u.owner, u.x, u.y, range, w2) : 0) || h.acquire(u.owner, u.x, u.y, range, w);
    t = found ? h.lookup(found) : null;
  }
  u.engage = t ? (t.unit ? t.unit.id : t.building!.id) : 0;
  if (!t) return false;
  // Guarding: shoot only what is in reach, never leave the spot. Otherwise close in.
  const chase = u.order.type === 'attackMove' || (u.stance === 'aggressive' && u.order.type === 'idle');
  gunshipFight(s, u, h, w2 && !canHit(w, t) ? w2 : w, t, chase);
  return true;
}

/** Closes to within range (when allowed to move) and fires a rocket a load. */
function gunshipFight(s: GameState, u: Unit, h: AirHooks, w: Weapon, t: Target, move: boolean): void {
  const tp = targetPoint(t);
  const d = distToTarget(u.x, u.y, t);
  aimAt(u, tp.x, tp.y);
  if (d > w.range) {
    if (move) {
      // Close to a little inside range, then hover.
      const k = (d - w.range * 0.85) / Math.max(d, 0.0001);
      fly(s, u, u.x + (tp.x - u.x) * k, u.y + (tp.y - u.y) * k);
    } else u.engage = 0;
    return;
  }
  if (u.cooldown === 0 && (u.ammo ?? 0) > 0) {
    // Air Command: Air superiority on Strike Fighters and Interceptors (1 for the rest, and without it).
    const sup = airSuperiorityMul(s, u);
    h.fire(u.owner, u.x + u.tx * 0.3, u.y + u.ty * 0.3, w, t, u.id, sup === 1 ? vetMul(u) * airDamageMulOf(s, u.owner) : vetMul(u) * airDamageMulOf(s, u.owner) * sup);
    u.cooldown = w.cooldown;
    u.ammo = (u.ammo ?? 0) - 1;
    // High tiers: a Strike Drone's shot is the drone itself, diving in.
    if (UNITS[u.kind].expendable) {
      u.hp = 0;
      return;
    }
    if (u.ammo <= 0) goRearm(s, u);
  }
}

const vetMul = (u: Unit) => VET_DAMAGE[u.vet] ?? 1;

/** The enemy structure a Bomber on attack-move goes for: the one it has, else the nearest in reach. */
function bomberMark(s: GameState, u: Unit, h: AirHooks, range: number): Target | null {
  const held = u.engage ? h.lookup(u.engage) : null;
  if (held && held.building) return held;
  let best: Building | null = null;
  let bestD = range;
  for (const b of s.buildings) {
    if (b.hp <= 0 || !isEnemy(s, u.owner, b.owner)) continue;
    const c = buildingCentre(b);
    const d = dist(u.x, u.y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  u.engage = best ? best.id : 0;
  return best ? { building: best } : null;
}

/**
 * A Bomber on an attack order: flies at the target and, within the weapon's range and lined up on it
 * (its heading within about 18 degrees of the target), drops the first bomb of its run.
 */
function bomberAttack(s: GameState, u: Unit, w: Weapon, t: Target): void {
  const tp = targetPoint(t);
  const d = dist(u.x, u.y, tp.x, tp.y);
  const lined = d > 0.0001 && ((tp.x - u.x) * u.fx + (tp.y - u.y) * u.fy) / d >= 0.95;
  if (d <= w.range && lined && (u.ammo ?? 0) > 0 && u.cooldown === 0) {
    u.bombRun = true;
    dropBomb(s, u, w);
    return;
  }
  // Too close to line up: carry on past and come round.
  if (d <= w.range && !lined && d < 1.5) fly(s, u, u.x + u.fx, u.y + u.fy);
  else fly(s, u, tp.x, tp.y);
}

/**
 * One bomb, falling ahead of the aircraft along its heading. It lands as its weapon's kind: the
 * Bomber's 'bomb', or (round 6) a Firebrand's incendiary, whose weapon kind is in BOMB_PATCH and so
 * keeps burning where it lands: more blasts on the same spot, `gap` ticks apart, drawn and dealt as
 * that weapon's own (tick.ts lands them as it does every projectile).
 */
function dropBomb(s: GameState, u: Unit, w: Weapon): void {
  // Swift aircraft: a shorter fall and gap, so the bombs land where they always did (SWIFT_BOMB_FLIGHT).
  const swift = swiftAirOn(s);
  const flight = swift ? SWIFT_BOMB_FLIGHT : FLIGHT_TICKS.bomb;
  const ahead = unitSpecOf(s, u).speed * airSpeedOf(s, u.owner, u.kind) * flight;
  const toX = Math.max(0, Math.min(s.mapW, u.x + u.fx * ahead));
  const toY = Math.max(0, Math.min(s.mapH, u.y + u.fy * ahead));
  const mul = vetMul(u) * damageMulOf(s, u.owner) * airDamageMulOf(s, u.owner);
  const damage = mul === 1 ? w.damage : w.damage * mul;
  // High-explosive fill (development lines) widens the blast; 1 in a classic battle.
  const splash = (w.splash ?? 1) * splashMulOf(s, u.owner);
  s.projectiles.push({
    id: s.nextId++,
    owner: u.owner,
    weapon: w.kind,
    fromX: u.x,
    fromY: u.y,
    toX,
    toY,
    firedAt: s.tick,
    hitAt: s.tick + flight,
    target: 0,
    damage,
    splash,
    shooter: u.id,
  });
  const patch = BOMB_PATCH[w.kind];
  if (patch) {
    for (let i = 1; i <= patch.pulses; i++)
      s.projectiles.push({
        id: s.nextId++,
        owner: u.owner,
        weapon: w.kind,
        fromX: toX,
        fromY: toY,
        toX,
        toY,
        firedAt: s.tick + flight,
        hitAt: s.tick + flight + i * patch.gap,
        target: 0,
        damage: damage * patch.share,
        splash,
        shooter: u.id,
      });
  }
  u.ammo = (u.ammo ?? 0) - 1;
  u.cooldown = swift ? SWIFT_BOMB_GAP : BOMB_GAP;
}

/** Home to the Helipad, land, and take on a load every REARM_TICKS until full. */
function rearm(s: GameState, u: Unit, h: AirHooks, max: number): void {
  const o = u.order;
  if (o.type !== 'rearm') return;
  // Round two: home is a carrier's deck, which moves; the aircraft follows it down and sits on it.
  const deck = deckOf(s, u);
  if (deck) {
    const spot = deckSpot(s, deck, u);
    if (!fly(s, u, spot.x, spot.y)) {
      u.engage = 0;
      delete u.parked;
      return;
    }
    u.parked = true;
    service(s, u, h, max, false);
    return;
  }
  let pad = s.buildings.find(b => b.id === o.pad);
  if (!isPad(s, pad, u.owner) || u.pad !== o.pad) {
    // The pad has gone (or was never ours): another with room, or wait where we are.
    u.order = { type: 'rearm', pad: homePad(s, u) };
    pad = s.buildings.find(b => b.id === u.pad);
    if (!isPad(s, pad, u.owner)) {
      u.engage = 0;
      return;
    }
  }
  const spot = padSpot(s, pad, u);
  if (!fly(s, u, spot.x, spot.y)) {
    u.engage = 0;
    if (u.parked) delete u.parked;
    return;
  }
  // Round two: landed is worth remembering only where fuel counts (the Island).
  if (fuelOn(s)) u.parked = true;
  service(s, u, h, max, pad.kind === 'airfield');
}

/**
 * Landed on its pad or deck: the crew patch it up, refuel it (the Island) and rearm it; full, it runs its
 * queue or stays parked, a Gunship guarding and an Interceptor ready to scramble.
 */
function service(s: GameState, u: Unit, h: AirHooks, max: number, field: boolean): void {
  // Landed: the pad's crew patch it up while it sits there, alongside the rearming.
  const hpMax = maxHpOf(u);
  // Air Command: an Airfield mends twice as fast and rearms in 70% of the time.
  if (u.hp < hpMax && (s.tick + u.id) % HELIPAD_MEND_TICKS === 0) {
    u.hp = Math.min(hpMax, u.hp + (field ? HELIPAD_MEND_HP * AIRFIELD_MEND : HELIPAD_MEND_HP));
    if (Math.floor(s.tick / HELIPAD_MEND_TICKS) % 2 === 0) s.effects.push({ id: s.nextId++, kind: 'repair', x: u.x, y: u.y, at: s.tick, size: 0 });
  }
  if ((u.ammo ?? 0) < max) {
    u.engage = 0;
    if (u.cooldown === 0) {
      u.ammo = (u.ammo ?? 0) + 1;
      // Industry: each load burns AIR_LOAD_FUEL; short of fuel it takes twice as long instead.
      const slow = (industryOn(s) && !burnLoadFuel(s.players[u.owner])) || !loadMunition(s, u.owner) ? 2 : 1;
      u.cooldown = Math.max(1, Math.round((REARM_TICKS[u.kind] ?? 20) * (field ? rearmMulOf(s, u.owner) * AIRFIELD_REARM : rearmMulOf(s, u.owner)))) * slow;
    }
    return;
  }
  // Round two (the Island): refuelled before it goes anywhere.
  const fmax = fuelMaxOf(s, u);
  if (fmax && (u.fuel ?? fmax) < fmax) {
    u.fuel = Math.min(fmax, (u.fuel ?? 0) + fmax / FUEL_REFUEL_TICKS);
    u.engage = 0;
    return;
  }
  // Full: on with the queue, or stay parked; a parked Gunship guards the ground in reach of its pad,
  // and a parked Interceptor scrambles at enemy aircraft near it.
  if (u.queue.length) h.nextOrder(u);
  else if (airRoleOf(u) === 'strafe' && u.stance !== 'hold') {
    const w = unitSpecOf(s, u).weapon!;
    engaged(s, u, h, w, w.range + 0.5);
  } else if (airRoleOf(u) === 'intercept' && u.stance !== 'hold') scramble(s, u, h, unitSpecOf(s, u).weapon!, false);
  else u.engage = 0;
}

/** The centre of this aircraft's own standing Helipad, or null. */
function padCentre(s: GameState, u: Unit): { x: number; y: number } | null {
  const pad = u.pad ? s.buildings.find(b => b.id === u.pad) : undefined;
  return isPad(s, pad, u.owner) ? buildingCentre(pad) : null;
}

/**
 * True while a scrambled Interceptor is within SCRAMBLE_LEASH of its pad (false with no pad), or
 * (Air Command, with Air superiority) anywhere inside its team's radar cover.
 */
function onLeash(s: GameState, u: Unit): boolean {
  const c = padCentre(s, u);
  if (!c) return false;
  if (dist(u.x, u.y, c.x, c.y) <= SCRAMBLE_LEASH) return true;
  return hasSuperiority(s, u.owner) && radarCovers(s, u.owner, u.x, u.y);
}

/** Air Command: this side has researched Air superiority (never without Air Command). */
const hasSuperiority = (s: GameState, owner: Owner): boolean => !!s.players[owner]?.upgrades?.includes('airsuperiority');

/**
 * An Interceptor at (or back from) its pad looks for an enemy aircraft within SCRAMBLE_RANGE of the
 * pad and, finding one, goes up after it. Parked, it looks every fourth tick; back from a chase
 * (`now`) it looks at once, so it never lands between two intruders. True when it went up.
 */
function scramble(s: GameState, u: Unit, h: AirHooks, w: Weapon, now: boolean): boolean {
  u.engage = 0;
  if (!now && (s.tick + u.id) % 4 !== 0) return false;
  const c = padCentre(s, u);
  if (!c) return false;
  let found = h.acquire(u.owner, c.x, c.y, SCRAMBLE_RANGE, w);
  // Air Command: with Air superiority, anything its team's radar shows, nearest the pad first.
  if (!found && hasSuperiority(s, u.owner)) {
    let bestD = Infinity;
    for (const e of radarContacts(s, u.owner)) {
      if (!canHit(w, { unit: e })) continue;
      const d = dist(c.x, c.y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        found = e.id;
      }
    }
  }
  if (!found) return false;
  u.order = { type: 'attack', target: found };
  u.engage = found;
  u.scramble = true;
  return true;
}

/**
 * One tick of a Troop Carrier: unarmed and unfuelled, it flies where it is sent and hovers there;
 * sent home (a rearm order) it lands on its pad and stays. Boarding and setting down are in
 * transport.ts, which runs after every unit has moved.
 */
function carrierStep(s: GameState, u: Unit, h: AirHooks, max: number): void {
  u.engage = 0;
  const o = u.order;
  if (o.type === 'rearm') rearm(s, u, h, max);
  else if (o.type === 'move' || o.type === 'attackMove') {
    if (fly(s, u, o.x, o.y)) h.nextOrder(u);
  }
  u.tx = u.fx;
  u.ty = u.fy;
  // Round two: the Black Hawk's door guns fire at whatever is in reach as it goes, never turning it aside.
  const w = unitSpecOf(s, u).weapon;
  if (w && u.stance !== 'hold' && u.cooldown === 0) {
    const found = h.acquire(u.owner, u.x, u.y, w.range, w);
    const t = found ? h.lookup(found) : null;
    if (t && canHit(w, t) && distToTarget(u.x, u.y, t) <= w.range) {
      const tp = targetPoint(t);
      aimAt(u, tp.x, tp.y);
      u.engage = found;
      h.fire(u.owner, u.x, u.y, w, t, u.id, vetMul(u) * airDamageMulOf(s, u.owner));
      u.cooldown = w.cooldown;
    }
  }
}

/**
 * One tick of a Recon Plane: unarmed, it burns a load of fuel every FUEL_TICKS while off its pad and
 * turns for home at FUEL_RESERVE. Sent somewhere (move or attack-move alike) it flies there, and with
 * nothing more queued circles the spot until its fuel runs low. Landed, it refuels like a rearm.
 */
function reconStep(s: GameState, u: Unit, h: AirHooks, max: number): void {
  u.engage = 0;
  if (u.order.type === 'rearm') {
    rearm(s, u, h, max);
    return;
  }
  if (u.cooldown === 0) {
    u.ammo = Math.max(0, (u.ammo ?? 0) - 1);
    u.cooldown = FUEL_TICKS;
  }
  if ((u.ammo ?? 0) <= FUEL_RESERVE) {
    goRearm(s, u);
    // Its timer was the fuel's; refuelling starts the moment it lands.
    u.cooldown = 0;
    return;
  }
  const o = u.order;
  if (o.type === 'move' || o.type === 'attackMove') {
    if (fly(s, u, o.x, o.y)) h.nextOrder(u);
    return;
  }
  // Circling: the heading turns a fixed angle each tick and the plane flies along it.
  const fx = u.fx * ORBIT_COS - u.fy * ORBIT_SIN;
  const fy = u.fx * ORBIT_SIN + u.fy * ORBIT_COS;
  const d = Math.sqrt(fx * fx + fy * fy) || 1;
  u.fx = fx / d;
  u.fy = fy / d;
  fly(s, u, u.x + u.fx, u.y + u.fy);
  u.tx = u.fx;
  u.ty = u.fy;
}

/**
 * A new aircraft from the Helipad `pad`: it belongs to that pad if there is room on it, else to
 * another of its side's with room. It starts full, parked on its pad.
 */
export function launchAircraft(s: GameState, u: Unit, pad: Building): void {
  u.ammo = ammoMax(u);
  // Air Command: a jet from a Helipad's line goes to an Airfield with room; an Airfield has four places.
  u.pad = padFits(pad, u.kind) && padLoad(s, pad.id, u.id) + airSlotsOf(u.kind) <= padSlotsOf(pad) ? pad.id : 0;
  if (!u.pad) homePad(s, u);
  const home = s.buildings.find(b => b.id === u.pad) ?? pad;
  const spot = padSpot(s, home, u);
  u.x = spot.x;
  u.y = spot.y;
  u.order = { type: 'rearm', pad: u.pad };
}

/** How many Helipad places this side's aircraft take, built or queued (a Heavy Bomber takes two): the Helipads cap it. */
export function airCount(s: GameState, owner: Owner): number {
  let n = 0;
  for (const q of s.players[owner].queues.air ?? []) n += airSlotsOf(q.kind as UnitKind);
  // Air Command: the Air strike's fighters belong to no pad.
  for (const u of s.units) if (u.owner === owner && u.hp > 0 && isAir(u) && !onSortie(u)) n += airSlotsOf(u.kind);
  return n;
}

/** Helipad places still free for more aircraft: every Helipad serves HELIPAD_SLOTS (an Airfield AIRFIELD_SLOTS). */
export function airRoom(s: GameState, owner: Owner): number {
  let places = 0;
  for (const b of s.buildings) if (isPad(s, b, owner)) places += padSlotsOf(b);
  return places - airCount(s, owner);
}

/**
 * Air Command: Airfield places still free for jets, which no Helipad takes. A jet may be queued only
 * while this and airRoom both have room; then every aircraft has a place, the jets on Airfields.
 */
export function jetRoom(s: GameState, owner: Owner): number {
  let places = 0;
  for (const b of s.buildings) if (isPad(s, b, owner) && b.kind === 'airfield') places += padSlotsOf(b);
  if (!places) return 0;
  let n = 0;
  for (const q of s.players[owner].queues.air ?? []) if (UNITS[q.kind as UnitKind]?.jet) n += airSlotsOf(q.kind as UnitKind);
  for (const u of s.units) if (u.owner === owner && u.hp > 0 && UNITS[u.kind].jet && !onSortie(u)) n += airSlotsOf(u.kind);
  return places - n;
}

/**
 * Air Command's Air strike (POWERS.airstrike): AIR_STRIKE_PLANES fighters enter side by side at the map
 * edge nearest `home`, fly straight over (x, y) firing at what is nearest it, and leave by the far
 * edge. They are real aircraft, so anti-air on the way shoots at them; they take no orders and belong
 * to no pad. Works in place on a cloned state. Returns the fighters.
 */
export function launchAirStrike(s: GameState, owner: Owner, home: { x: number; y: number }, x: number, y: number): Unit[] {
  // The nearest edge to the base (left, right, top, bottom on a tie), at the base's row or column.
  const lo = AIR_EDGE;
  const hiX = s.mapW - AIR_EDGE;
  const hiY = s.mapH - AIR_EDGE;
  const gaps = [home.x, s.mapW - home.x, home.y, s.mapH - home.y];
  const side = gaps.indexOf(Math.min(...gaps));
  const clampX = (v: number) => Math.max(lo, Math.min(hiX, v));
  const clampY = (v: number) => Math.max(lo, Math.min(hiY, v));
  const ex = side === 0 ? lo : side === 1 ? hiX : clampX(home.x);
  const ey = side === 2 ? lo : side === 3 ? hiY : clampY(home.y);
  let dx = x - ex;
  let dy = y - ey;
  let d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.0001) {
    // Called on the entry point itself: straight in from that edge.
    dx = side === 0 ? 1 : side === 1 ? -1 : 0;
    dy = side === 2 ? 1 : side === 3 ? -1 : 0;
    d = 1;
  }
  const fx = dx / d;
  const fy = dy / d;
  const out: Unit[] = [];
  for (let i = 0; i < AIR_STRIKE_PLANES; i++) {
    const off = (i - (AIR_STRIKE_PLANES - 1) / 2) * AIR_STRIKE_SPREAD;
    const u = addUnit(s, owner, AIR_STRIKE_KIND, clampX(ex - fy * off), clampY(ey + fx * off));
    u.fx = fx;
    u.fy = fy;
    u.tx = fx;
    u.ty = fy;
    u.ammo = AIR_STRIKE_LOADS;
    u.pad = 0;
    u.sortie = [x, y, 0];
    out.push(u);
  }
  return out;
}

/**
 * One tick of an Air strike fighter: straight on along its heading; every AIR_STRIKE_GAP ticks, while
 * it has loads, a rocket at the enemy nearest the strike point within POWERS.airstrike.radius of it,
 * if that is in range and ahead. Past the point and at the map's edge, it has left (aircommand.ts
 * takes it off the map).
 */
function sortieStep(s: GameState, u: Unit, h: AirHooks): void {
  const [px, py] = u.sortie!;
  u.engage = 0;
  fly(s, u, u.x + u.fx * 2, u.y + u.fy * 2);
  const w = unitSpecOf(s, u).weapon;
  if (w && u.cooldown === 0 && (u.ammo ?? 0) > 0) {
    const found = h.acquire(u.owner, px, py, POWERS.airstrike.radius, w);
    const t = found ? h.lookup(found) : null;
    if (t && canHit(w, t) && distToTarget(u.x, u.y, t) <= w.range) {
      const tp = targetPoint(t);
      if ((tp.x - u.x) * u.fx + (tp.y - u.y) * u.fy >= 0) {
        aimAt(u, tp.x, tp.y);
        const sup = airSuperiorityMul(s, u);
        h.fire(u.owner, u.x + u.tx * 0.3, u.y + u.ty * 0.3, w, t, u.id, vetMul(u) * airDamageMulOf(s, u.owner) * sup * AIR_STRIKE_DAMAGE);
        u.cooldown = AIR_STRIKE_GAP;
        u.ammo = (u.ammo ?? 0) - 1;
      }
    }
  } else if (!u.cooldown) {
    u.tx = u.fx;
    u.ty = u.fy;
  }
  const passed = (px - u.x) * u.fx + (py - u.y) * u.fy < 0;
  const atEdge = u.x <= AIR_EDGE + 1e-6 || u.x >= s.mapW - AIR_EDGE - 1e-6 || u.y <= AIR_EDGE + 1e-6 || u.y >= s.mapH - AIR_EDGE - 1e-6;
  if (passed && atEdge) u.sortie = [px, py, 1];
}

// ---- Round two (fireline-maps-island-expanse-2.md): carriers and fuel -------------------------------

/** Whether aircraft carry fuel in this battle: an Island skirmish, never a mission or a planet battle. */
export const fuelOn = (s: GameState): boolean => s.mapType === 'island' && !s.mission && !s.planet;

/** This aircraft's full tank in tiles, or 0 when it carries none (off the Island, the Stratos, an Air strike jet). */
export function fuelMaxOf(s: GameState, u: Unit): number {
  if (!fuelOn(s) || u.sortie || !isAirKind(u.kind) || UNITS[u.kind].untouchable || UNITS[u.kind].powerOnly) return 0;
  return ISLAND_FUEL_RANGE * s.mapW;
}

/** Whether an aircraft of this kind may base on a carrier's deck: one place, never the Stratos or an Air strike jet. */
export const canDeck = (kind: UnitKind): boolean => isAirKind(kind) && airSlotsOf(kind) === 1 && !UNITS[kind].untouchable && !UNITS[kind].powerOnly;

/** This aircraft's carrier, while it stands and is its side's; else null. */
export function deckOf(s: GameState, u: Unit): Unit | null {
  if (!u.deck) return null;
  const c = s.units.find(v => v.id === u.deck);
  return c && c.hp > 0 && c.owner === u.owner && UNITS[c.kind].deck ? c : null;
}

/** Places on this carrier's deck taken, leaving out `except`. */
export function deckLoad(s: GameState, carrier: number, except = 0): number {
  let n = 0;
  for (const v of s.units) if (v.deck === carrier && v.id !== except && v.hp > 0 && isAir(v)) n++;
  return n;
}

/** Where this aircraft sits on its carrier: in a row along the deck, by its place among the deck's aircraft. */
export function deckSpot(s: GameState, c: Unit, u: Unit): { x: number; y: number } {
  let place = 0;
  for (const v of s.units) if (v.deck === c.id && v.id < u.id && v.hp > 0 && isAir(v)) place++;
  const along = 0.9 - place * 0.6;
  return { x: c.x + c.fx * along, y: c.y + c.fy * along };
}

/**
 * The nearest place this aircraft may land and refuel: its side's Helipads and Airfields with room for it
 * (its own counts whether or not it is full), and carriers with room on deck when it may use one.
 */
export function nearestBase(s: GameState, u: Unit): { x: number; y: number; pad?: number; deck?: number } | null {
  let best: { x: number; y: number; pad?: number; deck?: number } | null = null;
  let bestD = Infinity;
  for (const b of s.buildings) {
    if (!isPad(s, b, u.owner) || !padFits(b, u.kind)) continue;
    if (b.id !== u.pad && padLoad(s, b.id, u.id) + airSlotsOf(u.kind) > padSlotsOf(b)) continue;
    const c = buildingCentre(b);
    const d = dist(u.x, u.y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      best = { x: c.x, y: c.y, pad: b.id };
    }
  }
  if (canDeck(u.kind))
    for (const c of s.units) {
      const room = UNITS[c.kind].deck;
      if (!room || c.owner !== u.owner || c.hp <= 0) continue;
      if (c.id !== u.deck && deckLoad(s, c.id, u.id) + 1 > room) continue;
      const d = dist(u.x, u.y, c.x, c.y);
      if (d < bestD) {
        bestD = d;
        best = { x: c.x, y: c.y, deck: c.id };
      }
    }
  return best;
}

/** Why these aircraft cannot be sent to that carrier or pad now, or null if (some of) they can. */
export function rebaseProblem(s: GameState, owner: Owner, ids: number[], target: number): string | null {
  const flyers = s.units.filter(u => ids.includes(u.id) && u.owner === owner && u.hp > 0 && isAir(u) && !u.sortie);
  if (!flyers.length) return 'No aircraft selected';
  const c = s.units.find(v => v.id === target && v.owner === owner && v.hp > 0 && UNITS[v.kind].deck);
  if (c) {
    const room = UNITS[c.kind].deck! - deckLoad(s, c.id);
    const fit = flyers.filter(u => canDeck(u.kind) && u.deck !== c.id);
    if (!fit.length) return 'None of these can land on a carrier';
    if (room <= 0) return `The ${unitSpecOf(s, c).name} is full`;
    return null;
  }
  const b = s.buildings.find(x => x.id === target);
  if (!isPad(s, b, owner)) return 'Not a carrier or a Helipad of yours';
  if (!flyers.some(u => padFits(b, u.kind) && padLoad(s, b.id, u.id) + airSlotsOf(u.kind) <= padSlotsOf(b))) return 'No room there';
  return null;
}

/** Sends the aircraft among `ids` to base on the carrier or pad `target`, as many as fit, to land and stay. */
export function doRebase(s: GameState, owner: Owner, ids: number[], target: number): void {
  const c = s.units.find(v => v.id === target && v.owner === owner && v.hp > 0 && UNITS[v.kind].deck);
  const b = c ? undefined : s.buildings.find(x => x.id === target);
  for (const u of s.units) {
    if (!ids.includes(u.id) || u.owner !== owner || u.hp <= 0 || !isAir(u) || u.sortie || u.bombRun) continue;
    if (c) {
      if (!canDeck(u.kind) || (u.deck !== c.id && deckLoad(s, c.id, u.id) + 1 > UNITS[c.kind].deck!)) continue;
      u.deck = c.id;
      u.pad = 0;
    } else if (b && isPad(s, b, owner)) {
      if (!padFits(b, u.kind) || padLoad(s, b.id, u.id) + airSlotsOf(u.kind) > padSlotsOf(b)) continue;
      delete u.deck;
      u.pad = b.id;
    } else continue;
    u.queue = [];
    u.path = [];
    u.pathGoal = -1;
    goRearm(s, u);
  }
}

/**
 * A save from before air power: every player gets an empty air queue, research fields are checked,
 * and any aircraft's ammunition and pad are made sane. Works on the copy migrateState builds (its
 * players are replaced, never changed in place).
 */
export function migrateAir(s: GameState): void {
  const mode = researchModeOf(s);
  s.players = s.players.map(p => {
    // The era tree (eras.ts): paths first, since they decide which of their techs a save may keep.
    const eras = erasOn(s);
    const paths = migratePaths(p.paths, eras);
    const fixed = migrateResearch(p, mode, id => researchTicksOf(s, id), /* round7:fortification */ linesFor(s), eras, paths ?? []);
    const queues = p.queues && typeof p.queues === 'object' ? p.queues : ({} as GameState['players'][number]['queues']);
    const out = {
      ...p,
      queues: {
        building: Array.isArray(queues.building) ? queues.building : [],
        infantry: Array.isArray(queues.infantry) ? queues.infantry : [],
        vehicle: Array.isArray(queues.vehicle) ? queues.vehicle : [],
        air: Array.isArray(queues.air) ? queues.air : [],
        // The naval war: saves from before it get an empty Naval queue too.
        naval: Array.isArray(queues.naval) ? queues.naval : [],
      },
    };
    if (fixed.upgrades !== undefined) out.upgrades = fixed.upgrades;
    if (fixed.research !== undefined) out.research = fixed.research;
    if (fixed.doctrines === null) delete out.doctrines;
    else if (fixed.doctrines !== undefined) out.doctrines = fixed.doctrines;
    if (mode === 'classic') delete out.loadouts;
    if (paths) out.paths = paths;
    else delete out.paths;
    return out;
  });
  migrateLoadouts(s);
  // A commander's airlift in a save: kept only when it is well formed.
  s.ai = s.ai.map(m => {
    const l = m.airlift as unknown;
    if (l === undefined) return m;
    const a = l as Partial<NonNullable<typeof m.airlift>> | null;
    const ok =
      !!a &&
      typeof a === 'object' &&
      Number.isInteger(a.carrier) &&
      Array.isArray(a.ids) &&
      a.ids.every(Number.isInteger) &&
      Number.isFinite(a.x) &&
      Number.isFinite(a.y) &&
      Number.isInteger(a.target) &&
      (a.phase === 'board' || a.phase === 'fly') &&
      Number.isFinite(a.since);
    return ok ? m : { ...m, airlift: null };
  });
  // Round two: a commander's ferries and the troops it set down, kept only when well formed.
  s.ai = s.ai.map(m => {
    if (m.ferries === undefined && m.landed === undefined && m.ferryAt === undefined) return m;
    const out = { ...m };
    if (m.ferries !== undefined) {
      const ok = Array.isArray(m.ferries)
        ? m.ferries.filter(
            t =>
              !!t &&
              typeof t === 'object' &&
              Number.isInteger(t.craft) &&
              Array.isArray(t.ids) &&
              t.ids.every(Number.isInteger) &&
              Number.isFinite(t.x) &&
              Number.isFinite(t.y) &&
              Number.isInteger(t.target) &&
              (t.phase === 'meet' || t.phase === 'board' || t.phase === 'go') &&
              Number.isFinite(t.since),
          )
        : [];
      out.ferries = ok;
    }
    if (m.landed !== undefined) out.landed = Array.isArray(m.landed) ? m.landed.filter(Number.isInteger) : [];
    if (out.ferryAt !== undefined && !Number.isFinite(out.ferryAt)) delete out.ferryAt;
    return out;
  });
  for (const u of s.units) {
    if (!UNITS[u.kind]) continue;
    if (isAir(u)) {
      const max = ammoMax(u);
      u.ammo = Number.isFinite(u.ammo) ? Math.max(0, Math.min(max, Math.round(u.ammo!))) : max;
      u.pad = Number.isInteger(u.pad) && u.pad! > 0 ? u.pad : 0;
      if (u.bombRun !== undefined && (u.bombRun !== true || airRoleOf(u) !== 'bomb' || !u.ammo)) delete u.bombRun;
      if (u.scramble !== undefined && (u.scramble !== true || airRoleOf(u) !== 'intercept')) delete u.scramble;
      // Air Command: an Air strike fighter is kept only when its record is sane (else it is an ordinary aircraft).
      if (u.sortie !== undefined) {
        const t = u.sortie as unknown;
        const ok = Array.isArray(t) && t.length === 3 && Number.isFinite(t[0]) && Number.isFinite(t[1]) && (t[2] === 0 || t[2] === 1) && u.kind === AIR_STRIKE_KIND;
        if (ok) u.pad = 0;
        else delete u.sortie;
      }
      // A Troop Carrier's passengers: kept if they are infantry that may ride, up to its room (round two:
      // vehicles too in a Heavy Lifter, two places each).
      if (u.carried !== undefined) {
        const cap = UNITS[u.kind].carries ?? 0;
        const vehicles = !!UNITS[u.kind].carriesVehicles;
        const rides = (r: Unit) => {
          const sp = UNITS[r.kind];
          if (!sp || sp.hero || r.kind === 'general') return false;
          return sp.category === 'infantry' || (vehicles && sp.category === 'vehicle' && r.kind !== 'hauler' && !sp.deploysTo);
        };
        let room = cap;
        const ok = Array.isArray(u.carried)
          ? u.carried.filter(r => {
              if (!(r && typeof r === 'object' && rides(r) && Number.isFinite(r.hp) && r.hp > 0 && Number.isInteger(r.id))) return false;
              const need = UNITS[r.kind].category === 'vehicle' ? 2 : 1;
              if (need > room) return false;
              room -= need;
              return true;
            })
          : [];
        if (ok.length) u.carried = ok.map(r => ({ ...r, order: { type: 'idle' }, path: [], queue: [], engage: 0 }));
        else delete u.carried;
      }
      // Round two: a carrier to base on, landed, and fuel (the Island), each kept only when sane.
      if (u.deck !== undefined && (!Number.isInteger(u.deck) || u.deck <= 0 || !canDeck(u.kind))) delete u.deck;
      if (u.deck) u.pad = 0;
      if (u.parked !== undefined && u.parked !== true) delete u.parked;
      if (u.fuel !== undefined) {
        const fmax = fuelMaxOf(s, u);
        if (!fmax || !Number.isFinite(u.fuel)) delete u.fuel;
        else u.fuel = Math.max(0, Math.min(fmax, u.fuel));
      }
      if (u.drop !== undefined && (u.drop !== true || !u.carried)) delete u.drop;
      delete u.boarding;
    } else {
      // A ship that carries (the Landing Craft) keeps its passengers: migrateNaval checks them.
      if (!UNITS[u.kind].carries) {
        delete u.carried;
        delete u.drop;
      }
      // Infantry board Troop Carriers and Landing Craft, vehicles Landing Craft.
      const cat = UNITS[u.kind].category;
      if (u.boarding !== undefined && (!Number.isInteger(u.boarding) || (cat !== 'infantry' && cat !== 'vehicle'))) delete u.boarding;
      delete u.ammo;
      delete u.pad;
      // Round two: aircraft only.
      delete u.deck;
      delete u.parked;
      delete u.fuel;
      delete u.bombRun;
      delete u.scramble;
      delete u.sortie;
      if (u.order && u.order.type === 'rearm') u.order = { type: 'idle' };
    }
    if (u.order && u.order.type === 'rearm' && !Number.isInteger(u.order.pad)) u.order = { type: 'rearm', pad: 0 };
  }
}
