/**
 * The Engineer hero (fireline-heroes-design.md §2).
 *
 * - E1, the order: told to attack an enemy structure (a right-click), he walks to it in the simulation
 *   (the hero errand, heroErrand.ts) and captures it, waiting beside it while Capture recharges. Told
 *   to attack one of his own side's damaged structures, he walks to it and mends it, free, at
 *   ENGINEER_STRUCT_REPAIR hit points a tick, until it is whole. Any loss of health interrupts a
 *   capture (the health it began at is kept, G0.1).
 * - E2, the sweep: standing still ENGINEER_SWEEP_TICKS within ENGINEER_SWEEP_REACH of one of his side's
 *   structures, he sweeps the structures he stands by: a listening post in one is found (dropBug, which
 *   still exposes a turned commander), forged orders in one are voided, and a demolition charge on any of
 *   his side's structures within CHARGE_SPOT_RANGE of him is defused before its fuse runs out. Once
 *   swept, he keeps sweeping every tick for as long as he stands there.
 *
 * Heroes exist only in missions, planet battles and free play with heroes on, so nothing here acts
 * anywhere else. Everything reads only the state and the tick: no clock, no dice.
 */
import { distToBuilding } from './grid';
import { approach, type ErrandHooks } from './heroErrand';
import { CHARGE_SPOT_RANGE, ENGINEER_STRUCT_REPAIR, ENGINEER_SWEEP_REACH, ENGINEER_SWEEP_TICKS, HERO_ABILITY, type Owner } from './rules';
import { isAlly, isEnemy, sidesOf } from './sides';
import { dropBug } from './spies';
import { structureMaxHp } from './fortify';
import { buildingSpecOf } from './specs';
import { tell } from './state';
import type { Building, GameState, Unit } from './types';

/** True for a structure the Engineer `u` would mend: his side's team's, standing and damaged. */
export function mendable(s: GameState, u: Unit, b: Building): boolean {
  return b.hp > 0 && isAlly(s, u.owner, b.owner) && b.hp < structureMaxHp(s, b);
}

/**
 * True when `u` is an Engineer hero who takes an order to attack `target` as his errand: an enemy
 * structure other than a Command Yard (captured), or a damaged structure of his own team (mended).
 * commands.ts lets him take such an order although he carries no weapon.
 */
export function engineerErrandFits(s: GameState, u: Unit, target: number): boolean {
  if (u.kind !== 'engineer' || !u.hero || u.hp <= 0) return false;
  const b = s.buildings.find(x => x.id === target);
  if (!b || b.hp <= 0) return false;
  return isEnemy(s, u.owner, b.owner) ? b.kind !== 'hq' : mendable(s, u, b);
}

/**
 * The Engineer hero told to attack a structure, this tick: walk there, then capture it (an enemy's) or
 * mend it (his own team's). Returns false for any other order.
 */
export function engineerErrandStep(s: GameState, u: Unit, h: ErrandHooks): boolean {
  if (u.order.type !== 'attack' || !u.hero) return false;
  const target = u.order.target;
  const b = s.buildings.find(x => x.id === target);
  u.engage = 0;
  if (!b || b.hp <= 0) {
    h.done();
    return true;
  }
  const lost = 'The Engineer cannot reach it.';
  if (isAlly(s, u.owner, b.owner)) {
    // Mending: nothing to do once it is whole.
    const max = structureMaxHp(s, b);
    if (b.hp >= max) {
      h.done();
      return true;
    }
    if (!approach(s, u, b, HERO_ABILITY.engineer.range, h.go, h.done, lost)) return true;
    h.stop();
    b.hp = Math.min(max, b.hp + ENGINEER_STRUCT_REPAIR);
    if (b.hp >= max) {
      tell(s, u.owner, `The Engineer has mended the ${buildingSpecOf(s, b).name}.`, 'info');
      h.done();
    }
    return true;
  }
  if (!isEnemy(s, u.owner, b.owner) || b.kind === 'hq') {
    if (b.kind === 'hq') tell(s, u.owner, 'The Engineer: a Command Yard cannot be captured.', 'info');
    h.done();
    return true;
  }
  if (!approach(s, u, b, HERO_ABILITY.engineer.range, h.go, h.done, lost)) return true;
  h.stop();
  if (u.hero.abilityCd > 0) return true; // Waits beside it until Capture is ready.
  const why = h.use(b.id);
  if (why !== null) tell(s, u.owner, `The Engineer: ${why}.`, 'info');
  h.done();
  return true;
}

/** True while the Engineer stands still: no path, and not on a move. */
const standing = (u: Unit): boolean => u.path.length === 0 && u.order.type !== 'move' && u.order.type !== 'attackMove';

/**
 * One tick of the Engineer hero's sweep, in place (tick.ts, with the hero tick). Standing still beside
 * one of his side's structures he starts the count (`u.sweep`, the tick he began); moving or leaving
 * drops it. From ENGINEER_SWEEP_TICKS on he sweeps every tick.
 */
export function engineerSweepStep(s: GameState, u: Unit): void {
  const near = standing(u) ? s.buildings.filter(b => b.hp > 0 && isAlly(s, u.owner, b.owner) && distToBuilding(u.x, u.y, b) <= ENGINEER_SWEEP_REACH) : [];
  if (!near.length) {
    if (u.sweep !== undefined) delete u.sweep;
    return;
  }
  if (u.sweep === undefined) {
    u.sweep = s.tick;
    return;
  }
  if (s.tick - u.sweep < ENGINEER_SWEEP_TICKS) return;
  for (const b of near) {
    // A listening post found: both sides hear, and a turned commander is exposed (spies.ts).
    if (b.bug !== undefined && !isAlly(s, b.owner, b.bug)) dropBug(s, b);
    if (b.forged !== undefined) voidForged(s, b);
  }
  for (const b of s.buildings) {
    if (b.chargeAt === undefined || b.hp <= 0 || !isAlly(s, u.owner, b.owner) || distToBuilding(u.x, u.y, b) > CHARGE_SPOT_RANGE) continue;
    defuse(s, b);
  }
}

/** Forged orders in a War Factory found and voided, in place: both sides hear of it. */
function voidForged(s: GameState, b: Building): void {
  const by = b.forged![0] as Owner;
  delete b.forged;
  tell(s, b.owner, 'The Engineer found forged orders in our War Factory and voided them.', 'good');
  for (const o of sidesOf(s)) if (o !== b.owner && isAlly(s, by, o) && !isAlly(s, o, b.owner)) tell(s, o, 'Our forged orders in the enemy War Factory have been found.', 'bad');
}

/** A demolition charge defused before its fuse, in place: the owner hears, and so does the planter's side. */
function defuse(s: GameState, b: Building): void {
  const commando = b.chargedBy !== undefined ? s.units.find(v => v.id === b.chargedBy) : undefined;
  delete b.chargeAt;
  delete b.chargedBy;
  const name = buildingSpecOf(s, b).name;
  tell(s, b.owner, `The Engineer defused a demolition charge on our ${name}.`, 'good');
  if (commando && !isAlly(s, commando.owner, b.owner)) tell(s, commando.owner, `Our charge on the enemy ${name} was defused.`, 'bad');
}

/**
 * What the Engineer hero is doing, in a word or two, for the hero bar: mending (with the structure's
 * health), on his way to mend or capture, sweeping or swept. Null when none of these.
 */
export function engineerStatus(s: GameState, u: Unit): string | null {
  if (u.kind !== 'engineer' || !u.hero) return null;
  if (u.order.type === 'attack') {
    const id = u.order.target;
    const b = s.buildings.find(x => x.id === id);
    if (b && isAlly(s, u.owner, b.owner)) {
      return distToBuilding(u.x, u.y, b) <= HERO_ABILITY.engineer.range ? `Mending ${Math.floor((b.hp / structureMaxHp(s, b)) * 100)}%` : 'To mend';
    }
    if (b) return 'To capture';
  }
  if (u.sweep !== undefined) return s.tick - u.sweep >= ENGINEER_SWEEP_TICKS ? 'Swept' : 'Sweeping';
  return null;
}
