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
 *   still exposes a turned commander), forged orders in one are voided, and a Commando's charge
 *   (commandos.ts) on any of his side's structures within CHARGE_SPOT_RANGE of him is defused. Once
 *   swept, he keeps sweeping every tick for as long as he stands there.
 *
 * - E3, booby-trapped structures (the block marked heroes:E3): told to one of his own side's whole
 *   structures with Capture ready, he rigs it in RIG_TICKS (rigProblem, engineerTick). A rig is hidden
 *   except from an enemy Engineer within RIG_SPOT_RANGE (rigSeen); an enemy capture completed there or an
 *   enemy Spy going in sets it off (rigTrip, called from mission.ts), and rigsStep brings the structure
 *   down with RIG_BLAST round it. An enemy Engineer who sees one defuses it in RIG_DEFUSE_TICKS before he
 *   captures (startUnrig). The computer rigs its front structures when idle (aiHeroes.ts).
 *
 * Heroes exist only in missions, planet battles and free play with heroes on, so nothing here acts
 * anywhere else. Everything reads only the state and the tick: no clock, no dice.
 */
import { buildingCentre, dist, distToBuilding } from './grid';
import { defuseCharge } from './commandos';
import { approach, type ErrandHooks } from './heroErrand';
import { BUILDINGS, CHARGE_SPOT_RANGE, ENGINEER_STRUCT_REPAIR, ENGINEER_SWEEP_REACH, ENGINEER_SWEEP_TICKS, HERO_ABILITY, UNITS, type Owner } from './rules';
// heroes:E3.
import { RIG_BLAST, RIG_DEFUSE_TICKS, RIG_MAX, RIG_RADIUS, RIG_SPOT_RANGE, RIG_TICKS } from './rules';
import { abilityCooldown } from './mission';
import { isAlly, isEnemy, sidesOf } from './sides';
import { dropBug } from './spies';
import { structureMaxHp } from './fortify';
import { buildingSpecOf } from './specs';
import { tell } from './state';
import type { Building, GameState, Rig, Unit } from './types';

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
  return isEnemy(s, u.owner, b.owner) ? b.kind !== 'hq' : ownJob(s, u, b) !== null;
}

/**
 * What the Engineer `u` does when told to one of his own team's structures: mend it while damaged
 * (E1); heroes:E3, rig one of his own side's whole structures. Null: nothing (the order is refused).
 */
export function ownJob(s: GameState, u: Unit, b: Building): 'mend' | 'rig' | null {
  if (mendable(s, u, b)) return 'mend';
  if (rigProblem(s, u, b, true) === null) return 'rig';
  return null;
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
  // heroes:E3. Rigging it or defusing a rig on it: he stands and works (engineerTick).
  const busy = u.hero.active;
  if (busy && (busy.kind === 'rig' || busy.kind === 'unrig') && busy.target === b.id) {
    h.stop();
    return true;
  }
  if (isAlly(s, u.owner, b.owner)) {
    const job = ownJob(s, u, b);
    // heroes:E3. Rigging his own whole structure: beside it, once Capture is ready.
    if (job === 'rig') {
      if (!approach(s, u, b, HERO_ABILITY.engineer.range, h.go, h.done, lost)) return true;
      h.stop();
      if (u.hero.abilityCd > 0) return true; // Waits beside it until Capture is ready.
      u.hero.active = { kind: 'rig', target: b.id, progress: 0, hp: u.hp };
      return true;
    }
    // Mending: nothing to do once it is whole.
    const max = structureMaxHp(s, b);
    if (job !== 'mend' || b.hp >= max) {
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
  // heroes:E3. A rig he can see on it: defused first, whatever Capture's recharge.
  if (startUnrig(s, u, b)) return true;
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
  // The Commando's charges (commandos.ts, C1) on his side's structures within reach: he finds them himself.
  for (const c of s.charges ?? []) {
    if (isAlly(s, u.owner, c.side) || dist(u.x, u.y, c.x, c.y) > CHARGE_SPOT_RANGE) continue;
    const b = s.buildings.find(x => x.id === c.b);
    if (b && b.hp > 0 && isAlly(s, u.owner, b.owner)) defuseCharge(s, c, 'The Engineer');
  }
}

/** Forged orders in a War Factory found and voided, in place: both sides hear of it. */
function voidForged(s: GameState, b: Building): void {
  const by = b.forged![0] as Owner;
  delete b.forged;
  tell(s, b.owner, 'The Engineer found forged orders in our War Factory and voided them.', 'good');
  for (const o of sidesOf(s)) if (o !== b.owner && isAlly(s, by, o) && !isAlly(s, o, b.owner)) tell(s, o, 'Our forged orders in the enemy War Factory have been found.', 'bad');
}

/**
 * What the Engineer hero is doing, in a word or two, for the hero bar: mending (with the structure's
 * health), on his way to mend or capture, sweeping or swept. Null when none of these.
 */
export function engineerStatus(s: GameState, u: Unit): string | null {
  if (u.kind !== 'engineer' || !u.hero) return null;
  // heroes:E3. Rigging his own structure, or defusing an enemy's rig.
  const a = u.hero.active;
  if (a?.kind === 'rig') return `Rigging ${Math.floor(a.progress * 100)}%`;
  if (a?.kind === 'unrig') return `Defusing ${Math.floor(a.progress * 100)}%`;
  if (u.order.type === 'attack') {
    const id = u.order.target;
    const b = s.buildings.find(x => x.id === id);
    if (b && isAlly(s, u.owner, b.owner) && ownJob(s, u, b) === 'rig') return 'To rig';
    if (b && isAlly(s, u.owner, b.owner)) {
      return distToBuilding(u.x, u.y, b) <= HERO_ABILITY.engineer.range ? `Mending ${Math.floor((b.hp / structureMaxHp(s, b)) * 100)}%` : 'To mend';
    }
    if (b) return 'To capture';
  }
  if (u.sweep !== undefined) return s.tick - u.sweep >= ENGINEER_SWEEP_TICKS ? 'Swept' : 'Sweeping';
  return null;
}

// heroes:E3 begin. Booby-trapped structures (fireline-heroes-design.md §2 E3).

/** The rig on structure `b`, if any (one per structure). */
export const rigOn = (s: GameState, b: number): Rig | undefined => s.rigs?.find(r => r.b === b);

/** The rigs side `side` has laid that are still waiting. */
export const rigsOf = (s: GameState, side: Owner): Rig[] => (s.rigs ?? []).filter(r => r.side === side);

/** True when side `viewer` knows of this rig: its own team's always, else by an Engineer of its team within RIG_SPOT_RANGE. */
export function rigSeen(s: GameState, r: Rig, viewer: Owner): boolean {
  if (isAlly(s, viewer, r.side)) return true;
  const b = s.buildings.find(x => x.id === r.b);
  if (!b) return false;
  return s.units.some(v => v.kind === 'engineer' && !!v.hero && v.hp > 0 && isAlly(s, v.owner, viewer) && distToBuilding(v.x, v.y, b) <= RIG_SPOT_RANGE);
}

/** The rigs `viewer` knows of, for the renderer and the selection panel. */
export const rigsSeenBy = (s: GameState, viewer: Owner): Rig[] => (s.rigs ?? []).filter(r => rigSeen(s, r, viewer));

/**
 * Why the Engineer `u` cannot rig structure `b` now, or null. `waiting`: Capture's recharge is not
 * counted (the errand waits beside it for that).
 */
export function rigProblem(s: GameState, u: Unit, b: Building, waiting = false): string | null {
  if (u.kind !== 'engineer' || !u.hero || u.hp <= 0) return 'Only the Engineer rigs a structure';
  if (b.hp <= 0 || b.owner !== u.owner) return 'Choose one of your own structures';
  if (b.kind === 'hq') return 'A Command Yard cannot be rigged';
  if (BUILDINGS[b.kind].wall) return 'A wall cannot be rigged';
  if (b.hp < structureMaxHp(s, b)) return 'Mend it first';
  if (rigOn(s, b.id)) return 'It is rigged already';
  if (rigsOf(s, u.owner).length >= RIG_MAX) return `At most ${RIG_MAX} rigged structures`;
  if (!waiting && u.hero.abilityCd > 0) return 'Capture is not ready';
  return null;
}

/**
 * The Engineer `u` beside enemy structure `b`: if his side can see a rig on it, he starts defusing it
 * (true). heroes:E3. Called by his errand and by doAbility (mission.ts), so the computer's direct
 * Capture defuses first too.
 */
export function startUnrig(s: GameState, u: Unit, b: Building): boolean {
  const r = rigOn(s, b.id);
  if (!u.hero || !r || r.fire !== undefined || !isEnemy(s, u.owner, r.side) || !rigSeen(s, r, u.owner)) return false;
  if (u.hero.active?.kind !== 'unrig') {
    u.hero.active = { kind: 'unrig', target: b.id, progress: 0, hp: u.hp };
    tell(s, u.owner, `The Engineer found a booby trap on the enemy ${buildingSpecOf(s, b).name}: defusing it.`, 'info');
  }
  return true;
}

/**
 * One tick of the Engineer's rigging or defusing, in place (tick.ts, with the hero tick). Moving, a
 * wound, or the structure gone or changed hands stops him.
 */
export function engineerTick(s: GameState, u: Unit): void {
  const h = u.hero!;
  const a = h.active;
  if (!a || (a.kind !== 'rig' && a.kind !== 'unrig')) return;
  const b = s.buildings.find(x => x.id === a.target);
  const moved = u.path.length > 0 || !(u.order.type === 'idle' || (u.order.type === 'attack' && u.order.target === a.target));
  const hurt = u.hp < a.hp;
  if (u.hp > a.hp) a.hp = u.hp;
  const rig = a.kind === 'rig';
  const fits = !!b && b.hp > 0 && (rig ? b.owner === u.owner && !rigOn(s, b.id) : !!rigOn(s, b.id) && isEnemy(s, u.owner, rigOn(s, b.id)!.side));
  if (!fits || moved || hurt || distToBuilding(u.x, u.y, b!) > HERO_ABILITY.engineer.range + 0.6) {
    delete h.active;
    if (fits) tell(s, u.owner, hurt ? `The Engineer was hit: ${rig ? 'the rig is not set' : 'the booby trap is still there'}.` : `The Engineer stopped: ${rig ? 'the rig is not set' : 'the booby trap is still there'}.`, 'bad');
    return;
  }
  const T = rig ? RIG_TICKS : RIG_DEFUSE_TICKS;
  const n = Math.round(a.progress * T) + 1;
  a.progress = Math.min(1, n / T);
  if (n < T) return;
  delete h.active;
  const name = buildingSpecOf(s, b!).name;
  if (rig) {
    s.rigs = [...(s.rigs ?? []), { b: b!.id, side: u.owner, by: u.id, at: s.tick }];
    h.abilityCd = abilityCooldown('engineer', h.level, h.talents);
    tell(s, u.owner, `The Engineer has rigged our ${name}: an enemy capture or Spy will set it off (${rigsOf(s, u.owner).length} of ${RIG_MAX}).`, 'good');
    return;
  }
  const r = rigOn(s, b!.id)!;
  s.rigs = s.rigs!.filter(x => x !== r);
  tell(s, u.owner, `The Engineer defused the booby trap on the enemy ${name}.`, 'good');
  tell(s, r.side, `Our rigged ${name} has been defused by an enemy Engineer.`, 'bad');
}

/**
 * An enemy capture finished on `b`, or an enemy Spy going in (mission.ts): a rig of another team sets
 * off this tick (true; the capture or infiltration does not happen). Both sides hear.
 */
export function rigTrip(s: GameState, b: Building, by: Unit): boolean {
  const r = rigOn(s, b.id);
  if (!r || r.fire !== undefined || !isEnemy(s, by.owner, r.side)) return false;
  s.rigs = s.rigs!.map(x => (x === r ? { ...x, fire: s.tick } : x));
  const name = buildingSpecOf(s, b).name;
  const who = by.kind === 'spy' ? 'Spy' : 'Engineer';
  tell(s, by.owner, `The enemy ${name} was booby-trapped: it went up with our ${who} inside.`, 'bad');
  tell(s, r.side, `An enemy ${who} set off our rigged ${name}.`, 'good');
  return true;
}

/** What the rigs step needs from tick.ts: damage to an enemy unit, booked as any other. */
export interface RigHooks {
  hurt: (side: Owner, killer: Unit | undefined, u: Unit, damage: number) => void;
}

/**
 * The rigs, once a tick (tick.ts): one whose structure is gone or changed hands is dropped; one set off
 * brings its structure down, and every ground unit not of its side within RIG_RADIUS of the structure
 * takes RIG_BLAST, half at the edge.
 */
export function rigsStep(s: GameState, hooks: RigHooks): void {
  const list = s.rigs;
  if (!list?.length) return;
  const keep: Rig[] = [];
  const due: Rig[] = [];
  for (const r of list) {
    const b = s.buildings.find(x => x.id === r.b);
    if (!b || b.hp <= 0 || b.owner !== r.side) continue;
    if (r.fire !== undefined && s.tick >= r.fire) due.push(r);
    else keep.push(r);
  }
  if (keep.length === list.length) return;
  s.rigs = keep;
  for (const r of due) {
    const b = s.buildings.find(x => x.id === r.b)!;
    const c = buildingCentre(b);
    const damage = RIG_BLAST;
    const radius = RIG_RADIUS;
    const killer = s.units.find(v => v.id === r.by && v.hp > 0 && v.owner === r.side);
    b.hp = 0;
    s.effects.push({ id: s.nextId++, kind: 'boom', x: c.x, y: c.y, at: s.tick, size: 3, weapon: 'artillery' });
    for (const v of s.units) {
      if (v.hp <= 0 || v.owner === r.side || UNITS[v.kind].category === 'air' || UNITS[v.kind].untouchable) continue;
      const d = distToBuilding(v.x, v.y, b);
      if (d > radius) continue;
      hooks.hurt(r.side, killer, v, damage * (1 - (0.5 * d) / radius));
    }
  }
}
// heroes:E3 end.
