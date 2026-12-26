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
 * - E4, field works (heroes:E4): told to a point of his own ground (the `fieldworks` action, Ctrl +
 *   right-click), he walks beside it and raises a line of FIELDWORKS_LENGTH Sandbag Walls across his
 *   way there, one every FIELDWORKS_TICKS, free (worksStep). The computer lays one line in front of its
 *   Command Yard, toward the enemy, when its Engineer is idle.
 *
 * - E5, reverse engineering (heroes:E5): told to a War Factory, Barracks, Research Lab or Tech Centre his
 *   side captured (`Building.takenFrom`), he dismantles it in DISMANTLE_TICKS (reverseEngineer): the other
 *   army's best unit of its kind his side lacks goes on its build list (`PlayerState.reversed`; in a
 *   campaign mission the stolen-plans path, kept on a win), or half its price back and a technology.
 *
 * - E6, Detonate (heroes:E6): while the Engineer who rigged it lives, his side may set a rig off by hand
 *   (the `detonateRig` action): DETONATE_BLAST within RIG_DETONATE_RADIUS. The computer does at
 *   DETONATE_VALUE of enemy units in reach (aiRigDetonate). An ally caught in any rig's blast is hurt,
 *   and in a Grand War with diplomacy trusts the side less (friendlyFire, grandDiplomacy.ts).
 *
 * Heroes exist only in missions, planet battles and free play with heroes on, so nothing here acts
 * anywhere else. Everything reads only the state and the tick: no clock, no dice.
 */
import { buildingCentre, dist, distToBuilding, occupancy, onMap } from './grid';
// heroes:E4.
import { doMove, placementProblem } from './commands';
import { addBuilding } from './state';
// heroes:E5.
import { syncSkirmishPowers, techAllowed } from './state';
import { grantUpgrade, stealableUpgrade } from './research';
import { DISMANTLE_REFUND, DISMANTLE_TICKS, UPGRADES, type UnitKind } from './rules';
// heroes:E6.
import { DAMAGE_VS, DETONATE_BLAST, DETONATE_VALUE, RIG_DETONATE_RADIUS } from './rules';
import { friendlyFire } from './grandDiplomacy';
import { unitSpecOf } from './specs';
import { FIELDWORKS_LENGTH, FIELDWORKS_REACH, FIELDWORKS_TICKS } from './rules';
import { defuseCharge, defuseTrap } from './commandos';
import { approach, type ErrandHooks } from './heroErrand';
import { BUILDINGS, CHARGE_SPOT_RANGE, ENGINEER_STRUCT_REPAIR, ENGINEER_SWEEP_REACH, ENGINEER_SWEEP_TICKS, HERO_ABILITY, UNITS, type Owner } from './rules';
// heroes:E3.
import { RIG_BLAST, RIG_DEFUSE_TICKS, RIG_MAX, RIG_RADIUS, RIG_SEARCH_TICKS, RIG_SPOT_RANGE, RIG_TICKS } from './rules';
import { abilityCooldown } from './mission';
import { isAlly, isEnemy, playedByPerson, sidesOf } from './sides';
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
export function ownJob(s: GameState, u: Unit, b: Building): 'mend' | 'reverse' | 'rig' | null {
  if (mendable(s, u, b)) return 'mend';
  // heroes:E5. A structure his side captured, of a kind worth taking apart.
  if (reversible(s, u, b)) return 'reverse';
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
  if (busy && (busy.kind === 'rig' || busy.kind === 'unrig' || busy.kind === 'reverse') && busy.target === b.id) {
    h.stop();
    return true;
  }
  if (isAlly(s, u.owner, b.owner)) {
    const job = ownJob(s, u, b);
    // heroes:E5. Dismantling a structure his side captured: beside it, at once.
    if (job === 'reverse') {
      if (!approach(s, u, b, HERO_ABILITY.engineer.range, h.go, h.done, lost)) return true;
      h.stop();
      u.hero.active = { kind: 'reverse', target: b.id, progress: 0, hp: u.hp };
      tell(s, u.owner, `The Engineer is taking the captured ${buildingSpecOf(s, b).name} apart.`, 'info');
      return true;
    }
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
  // heroes:E3. A rig he can see on it: defused first, whatever Capture's recharge. The computer looks
  // for one first (RIG_SEARCH_TICKS beside it); a person's Engineer captures at once and may trip it.
  if (looksFirst(s, u) && !searched(s, u, b)) return true;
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
  // heroes:C5 (Commando strand). Enemy tripwires within reach of him, seen or not (commandos.ts defuseTrap).
  for (const t of s.traps ?? []) if (!isAlly(s, u.owner, t.side) && dist(u.x, u.y, t.x, t.y) <= CHARGE_SPOT_RANGE) defuseTrap(s, t, 'The Engineer', u.owner);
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
  // heroes:E5. Taking a captured structure apart.
  if (a?.kind === 'reverse') return `Dismantling ${Math.floor(a.progress * 100)}%`;
  // heroes:E4. Raising a sandbag line.
  if (u.hero.works) return `Sandbags ${u.hero.works.i}/${FIELDWORKS_LENGTH}`;
  if (u.order.type === 'attack') {
    const id = u.order.target;
    const b = s.buildings.find(x => x.id === id);
    if (b && isAlly(s, u.owner, b.owner) && ownJob(s, u, b) === 'rig') return 'To rig';
    if (b && isAlly(s, u.owner, b.owner) && ownJob(s, u, b) === 'reverse') return 'To dismantle';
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
  return s.units.some(v => v.kind === 'engineer' && !!v.hero && v.hp > 0 && isAlly(s, v.owner, viewer) && searched(s, v, b));
}

/** True when the Engineer `u` has stood beside structure `b` long enough to find a rig on it (RIG_SEARCH_TICKS). */
export function searched(s: GameState, u: Unit, b: Building): boolean {
  return u.search !== undefined && s.tick - u.search >= RIG_SEARCH_TICKS && distToBuilding(u.x, u.y, b) <= RIG_SPOT_RANGE;
}

/**
 * One tick of the Engineer hero's search for rigs, in place (tick.ts, beside the sweep): standing still
 * within RIG_SPOT_RANGE of an enemy structure and not capturing, he starts the count (`u.search`);
 * moving, capturing or leaving clears it. The field exists only while he searches.
 */
export function engineerSearchStep(s: GameState, u: Unit): void {
  const capturing = u.hero?.active?.kind === 'capture';
  const near = !capturing && standing(u) && s.buildings.some(b => b.hp > 0 && isEnemy(s, u.owner, b.owner) && distToBuilding(u.x, u.y, b) <= RIG_SPOT_RANGE);
  if (!near) {
    if (u.search !== undefined) delete u.search;
  } else if (u.search === undefined) u.search = s.tick;
}

/** The computer's Engineer (Normal and Hard) looks for a rig before he captures; a person's goes in when told. */
export function looksFirst(s: GameState, u: Unit): boolean {
  return !playedByPerson(s, u.owner) && s.difficulty !== 'easy';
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
  // heroes:E5. Dismantling a captured structure has its own step.
  if (a?.kind === 'reverse') {
    reverseTick(s, u);
    return;
  }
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
    // heroes:E6. Set off by hand: the bigger blast.
    const damage = r.big ? DETONATE_BLAST : RIG_BLAST;
    const radius = r.big ? RIG_DETONATE_RADIUS : RIG_RADIUS;
    const killer = s.units.find(v => v.id === r.by && v.hp > 0 && v.owner === r.side);
    b.hp = 0;
    s.effects.push({ id: s.nextId++, kind: 'boom', x: c.x, y: c.y, at: s.tick, size: 3, weapon: 'artillery' });
    const caught = new Set<Owner>();
    for (const v of s.units) {
      if (v.hp <= 0 || v.owner === r.side || UNITS[v.kind].category === 'air' || UNITS[v.kind].untouchable) continue;
      const d = distToBuilding(v.x, v.y, b);
      if (d > radius) continue;
      const hit = damage * (1 - (0.5 * d) / radius);
      if (!isAlly(s, v.owner, r.side)) {
        hooks.hurt(r.side, killer, v, hit);
        continue;
      }
      // heroes:E6. An ally caught in it: hurt, no kill booked to anyone, and (Grand War) trust lost once.
      v.hp = Math.max(0, v.hp - Math.max(1, Math.round(hit * DAMAGE_VS.artillery[unitSpecOf(s, v).armor])));
      caught.add(v.owner);
    }
    for (const o of caught) friendlyFire(s, r.side, o);
  }
}
// heroes:E3 end.

// heroes:E4 begin. Field works: the sandbag line (fireline-heroes-design.md §2 E4).

/** The tiles of a sandbag line round (x, y): the middle first, then out to each side in turn. */
export function worksTiles(x: number, y: number, v: 0 | 1): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let k = 0; out.length < FIELDWORKS_LENGTH; k++) {
    const o = k === 0 ? 0 : k % 2 === 1 ? -(k + 1) / 2 : k / 2;
    out.push(v === 1 ? { x, y: y + o } : { x: x + o, y });
  }
  return out;
}

/** The line the Engineer `u` would raise at (x, y): its middle tile, the way it runs and where he stands. */
function worksPlan(u: Unit, x: number, y: number): NonNullable<NonNullable<Unit['hero']>['works']> {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const dx = cx + 0.5 - u.x;
  const dy = cy + 0.5 - u.y;
  // Across his way there: coming from the side, the line runs down the map.
  const v: 0 | 1 = Math.abs(dx) >= Math.abs(dy) ? 1 : 0;
  const back = (d: number) => (d < 0 ? -1 : 1) * 1.2;
  return v === 1 ? { x: cx, y: cy, v, i: 0, n: 0, sx: cx + 0.5 - back(dx), sy: cy + 0.5 } : { x: cx, y: cy, v, i: 0, n: 0, sx: cx + 0.5, sy: cy + 0.5 - back(dy) };
}

/** Why a sandbag tile cannot go down at (x, y) for the Engineer `u` now, or null: his side's Sandbag Wall rules. */
const sandbagProblem = (s: GameState, u: Unit, x: number, y: number, occ = occupancy(s)): string | null =>
  placementProblem(s, u.owner, 'wall', x, y, occ, { ignoreUnit: u.id });

/** Why side `owner`'s Engineer `id` cannot raise a sandbag line at (x, y) now, or null. */
export function fieldworksProblem(s: GameState, owner: Owner, id: number, x: number, y: number): string | null {
  if (s.winner !== null || s.mission?.result) return 'The battle is over';
  if (!Number.isInteger(id) || !Number.isFinite(x) || !Number.isFinite(y)) return 'Choose a point on the map';
  const u = s.units.find(v => v.id === id);
  if (!u || u.owner !== owner || u.kind !== 'engineer' || !u.hero || u.hp <= 0) return 'Only the Engineer raises sandbags';
  if (u.hero.active && u.hero.active.kind !== 'overdrive') return 'He is busy';
  if (!onMap(s, Math.floor(x), Math.floor(y))) return 'Choose a point on the map';
  const w = worksPlan(u, x, y);
  const occ = occupancy(s);
  const why = worksTiles(w.x, w.y, w.v).map(t => sandbagProblem(s, u, t.x, t.y, occ));
  return why.some(p => p === null) ? null : `Raise sandbags on your own open ground (${why[0]})`;
}

/** Applies what fieldworksProblem has passed, in place: he walks to his place beside the line. */
export function doFieldworks(s: GameState, owner: Owner, id: number, x: number, y: number): void {
  const u = s.units.find(v => v.id === id)!;
  const w = worksPlan(u, x, y);
  doMove(s, owner, [u.id], w.sx, w.sy, false);
  u.hero!.works = w;
}

/**
 * One tick of the Engineer's sandbag line, in place (tick.ts, with the hero tick). Another order drops
 * it; beside it and standing, he lays the next tile every FIELDWORKS_TICKS (a tile his side cannot build
 * on is skipped) until the line is done.
 */
export function worksStep(s: GameState, u: Unit): void {
  const h = u.hero!;
  let w = h.works!;
  const o = u.order;
  if (o.type === 'move') {
    if (dist(o.x, o.y, w.sx, w.sy) > 0.6) delete h.works;
    return;
  }
  if (o.type !== 'idle' || u.path.length > 0) {
    delete h.works;
    return;
  }
  const tiles = worksTiles(w.x, w.y, w.v);
  const occ = occupancy(s);
  while (w.i < tiles.length) {
    const t = tiles[w.i];
    if (dist(u.x, u.y, t.x + 0.5, t.y + 0.5) > FIELDWORKS_REACH + 0.01) {
      delete h.works;
      tell(s, u.owner, 'The Engineer cannot reach the line for the sandbags.', 'info');
      return;
    }
    if (sandbagProblem(s, u, t.x, t.y, occ) !== null) {
      w = { ...w, i: w.i + 1, n: 0 };
      continue;
    }
    if (w.n + 1 < FIELDWORKS_TICKS) {
      h.works = { ...w, n: w.n + 1 };
      return;
    }
    addBuilding(s, u.owner, 'wall', t.x, t.y);
    w = { ...w, i: w.i + 1, n: 0 };
    break;
  }
  if (w.i < tiles.length) {
    h.works = w;
    return;
  }
  delete h.works;
  tell(s, u.owner, 'The Engineer has raised the sandbag line.', 'good');
}
// heroes:E4 end.

// heroes:E5 begin. Reverse engineering (fireline-heroes-design.md §2 E5).

/** The structures worth taking apart, and the kind of unit each teaches. */
const REVERSE_KINDS: Partial<Record<Building['kind'], 'vehicle' | 'infantry' | 'tech'>> = { factory: 'vehicle', barracks: 'infantry', researchlab: 'tech', techcentre: 'tech' };

/** True for a structure the Engineer `u` would take apart: his side's own, captured from another side, of REVERSE_KINDS. */
export function reversible(s: GameState, u: Unit, b: Building): boolean {
  return u.kind === 'engineer' && !!u.hero && b.hp > 0 && b.owner === u.owner && b.takenFrom !== undefined && b.takenFrom !== u.owner && REVERSE_KINDS[b.kind] !== undefined;
}

/**
 * The unit side `owner` would learn from a `category` structure of side `from`: the dearest kind of that
 * category `from` may field and `owner` may not (yet could, its requirements met), never a hero or a
 * General; ties by name. Null: nothing to learn.
 */
export function reverseBlueprint(s: GameState, owner: Owner, from: Owner, category: 'vehicle' | 'infantry'): UnitKind | null {
  let best: UnitKind | null = null;
  for (const k of (Object.keys(UNITS) as UnitKind[]).sort()) {
    const spec = UNITS[k];
    if (spec.category !== category || spec.hero || spec.powerOnly || k === 'general' || spec.cost <= 0) continue;
    if (!techAllowed(s, from, k) || techAllowed(s, owner, k)) continue;
    // Its requirements are structures the side may build (a mission's list included).
    if (!spec.requires.every(r => techAllowed(s, owner, r))) continue;
    if (!best || spec.cost > UNITS[best].cost) best = k;
  }
  return best;
}

/** One tick of dismantling, in place: a wound, a step or the structure gone stops him; done, reverseEngineer. */
function reverseTick(s: GameState, u: Unit): void {
  const h = u.hero!;
  const a = h.active as { kind: 'reverse'; target: number; progress: number; hp: number };
  const b = s.buildings.find(x => x.id === a.target);
  const moved = u.path.length > 0 || !(u.order.type === 'idle' || (u.order.type === 'attack' && u.order.target === a.target));
  const hurt = u.hp < a.hp;
  if (u.hp > a.hp) a.hp = u.hp;
  if (!b || !reversible(s, u, b) || moved || hurt || distToBuilding(u.x, u.y, b) > HERO_ABILITY.engineer.range + 0.6) {
    delete h.active;
    if (b && b.hp > 0) tell(s, u.owner, hurt ? 'The Engineer was hit: the dismantling stopped.' : 'The Engineer stopped dismantling.', 'bad');
    return;
  }
  const n = Math.round(a.progress * DISMANTLE_TICKS) + 1;
  a.progress = Math.min(1, n / DISMANTLE_TICKS);
  if (n < DISMANTLE_TICKS) return;
  delete h.active;
  reverseEngineer(s, u.owner, b);
}

/**
 * Side `owner` has taken captured structure `b` apart, in place: it is gone (no crew, no wreck), and the
 * side learns its unit, or gets DISMANTLE_REFUND of its price and a technology. In a campaign mission, side
 * 0's new unit goes the way of the Spy's stolen plans (`s.allowed` and `mission.stolen`, kept on a win).
 */
export function reverseEngineer(s: GameState, owner: Owner, b: Building): void {
  const from = b.takenFrom!;
  const spec = buildingSpecOf(s, b);
  const what = REVERSE_KINDS[b.kind]!;
  s.buildings = s.buildings.filter(x => x.id !== b.id);
  s.effects.push({ id: s.nextId++, kind: 'sold', x: b.x + spec.w / 2, y: b.y + spec.h / 2, at: s.tick, size: Math.max(spec.w, spec.h) });
  const refund = Math.floor((spec.cost * DISMANTLE_REFUND) / 10) * 10;
  const p = s.players[owner];
  const unit = what === 'tech' ? null : reverseBlueprint(s, owner, from, what);
  if (unit) {
    p.reversed = [...(p.reversed ?? []), unit];
    if (owner === 0 && s.mission && s.allowed) {
      s.allowed = [...s.allowed, unit];
      s.mission.stolen = [...(s.mission.stolen ?? []), unit];
    }
    tell(s, owner, `The Engineer took the captured ${spec.name} apart: we can build the ${UNITS[unit].name} now${owner === 0 && s.mission ? ', and keep it if we win' : ''}.`, 'good');
  } else {
    p.credits += refund;
    const tech = what === 'tech' ? stealableUpgrade(s, owner, from) : null;
    if (tech) grantUpgrade(s, owner, tech);
    tell(s, owner, `The Engineer took the captured ${spec.name} apart: ${refund} credits back${tech ? ` and ${UPGRADES[tech].name}` : ''}.`, 'good');
  }
  tell(s, from, `The enemy has taken our captured ${spec.name} apart.`, 'bad');
  syncSkirmishPowers(s);
}
// heroes:E5 end.

// heroes:E6 begin. Detonating a rig by hand (fireline-heroes-design.md §2 E6).

/** The Engineer who can set off rig `r` by hand: the one who laid it, alive and still his side's. */
const rigger = (s: GameState, r: Rig): Unit | undefined =>
  r.by ? s.units.find(v => v.id === r.by && v.hp > 0 && v.owner === r.side && v.kind === 'engineer' && !!v.hero) : undefined;

/** Why side `side` cannot set off its rig on structure `id` now, or null. */
export function rigDetonateProblem(s: GameState, side: Owner, id: number): string | null {
  if (s.winner !== null || s.mission?.result) return 'The battle is over';
  if (!Number.isInteger(id)) return 'Choose a rigged structure';
  const r = rigOn(s, id);
  if (!r || r.side !== side) return 'Choose a structure of yours that is rigged';
  if (r.fire !== undefined) return 'It is already going up';
  if (!rigger(s, r)) return 'Only while the Engineer who rigged it lives';
  return null;
}

/** Applies what rigDetonateProblem has passed, in place: it goes up on the next tick, the bigger blast. */
export function doDetonateRig(s: GameState, side: Owner, id: number): void {
  s.rigs = s.rigs!.map(r => (r.b === id ? { ...r, fire: s.tick + 1, big: true as const } : r));
  const b = s.buildings.find(x => x.id === id)!;
  tell(s, side, `The Engineer set off our rigged ${buildingSpecOf(s, b).name}.`, 'good');
}

/** The credits of enemy ground units, and whether any ally's unit, within the hand blast's reach of `b` (side `side`'s rig). */
export function rigCatch(s: GameState, side: Owner, b: Building): { value: number; allies: boolean } {
  let value = 0;
  let allies = false;
  for (const v of s.units) {
    if (v.hp <= 0 || v.owner === side || UNITS[v.kind].category === 'air' || distToBuilding(v.x, v.y, b) > RIG_DETONATE_RADIUS) continue;
    if (isAlly(s, v.owner, side)) allies = true;
    else value += unitSpecOf(s, v).cost;
  }
  return { value, allies };
}

/**
 * The computer's hand on its rigs (aiHeroes.ts, each decision): one whose Engineer lives goes up once enemy
 * units worth DETONATE_VALUE stand within its reach and none of its allies' do. A no-op without rigs.
 */
export function aiRigDetonate(s: GameState, owner: Owner): void {
  if (!s.rigs?.length) return;
  for (const r of s.rigs) {
    if (r.side !== owner || r.fire !== undefined || !rigger(s, r)) continue;
    const b = s.buildings.find(x => x.id === r.b);
    if (!b) continue;
    const c = rigCatch(s, owner, b);
    if (c.value >= DETONATE_VALUE && !c.allies && rigDetonateProblem(s, owner, r.b) === null) doDetonateRig(s, owner, r.b);
  }
}
// heroes:E6 end.
