/**
 * Round 10: the computer and Infantry Command (fireline-round10-infantry.md section 3). Everything
 * here answers "as before" without `setup.infantryCommand` (infantryAiOn false), so a battle without
 * the toggle, every older save and every mission plays exactly as it did.
 *
 * Section 3.1 (every difficulty, with the toggle; the fixes are behind it so that battles without it
 * replay as before):
 *  - Skyhunters against the value of the enemy's aircraft, not a head count (skyhunterWanted).
 *  - Motorised infantry joins Normal's and Hard's research once infantry is over a third of the army
 *    by value (researchList).
 *  - A manned Bunker stays manned while an enemy army is near (keepBunkerManned, aiStructures.ts).
 *
 * Section 3.2 (Normal, Hard and Brutal):
 *  - Research: Field training first, Entrenching tools before the Tech Centre's second upgrade, and
 *    the doctrine by plan (researchList, infantryDoctrine).
 *  - The Infantry School in the structure plan (infantryStructures).
 *  - Infantry by role against what the enemy fields (infantryPick), in place of the flat draw.
 *  - Holding ground between waves: idle infantry beyond a home guard posted forward, in cover where
 *    there is any, where it digs in (holdGround).
 *  - Clearing garrisons: a wave's Shock Troopers and Mortar Teams go for a manned Bunker in its path
 *    (clearGarrisons).
 *  - The Rangers: on the wave's target once the wave is near it, else on a picket under attack (useRangers).
 *
 * Pure like the rest of src/sim/: no clock, no dice; every choice is a function of the state.
 */
import { isAir } from './air';
import { outmatched } from './aiStrength';
import { doAttack, doMove } from './commands';
import { coverAt, infantryCommandOn } from './infantry';
import { buildingCentre, dist, distToBuilding } from './grid';
import { doPower, powerProblem } from './mission';
import { doDoctrine, doctrineProblem } from './research';
import { BUILDINGS, UNITS, UPGRADES, hardPlay, type BuildingKind, type Difficulty, type Owner, type UnitKind, type UpgradeId } from './rules';
import { isEnemy } from './sides';
import { unitSpecOf } from './specs';
import { pacedResearch, unlocked } from './state';
import type { Building, GameState, Unit } from './types';

type Pt = { x: number; y: number };

/** True when the commander plays Infantry Command in this battle (the toggle, never a mission). */
export const infantryAiOn = (s: GameState): boolean => !!s.setup?.infantryCommand && infantryCommandOn(s);

/** Normal and harder play section 3.2. */
const plays = (diff: Difficulty): boolean => diff === 'normal' || hardPlay(diff);

const has = (s: GameState, owner: Owner, id: UpgradeId): boolean => !!s.players[owner].upgrades?.includes(id);

const isFoot = (u: Unit): boolean => UNITS[u.kind].category === 'infantry';

// ---- 3.1: Skyhunters ----------------------------------------------------------------------------

/** Anti-air at cost: Flak Cannons, SAM Sites, and the units that shoot at aircraft. */
const AA_UNITS: UnitKind[] = ['skyhunter', 'flaktrack', 'mobilesam'];
const AA_BUILDINGS: BuildingKind[] = ['flakcannon', 'samsite'];

/**
 * Whether another Skyhunter is wanted: while the enemy's aircraft are worth more than this side's
 * anti-air (at cost, Skyhunters queued included), and never more than one Skyhunter per enemy
 * aircraft. The caller asks only while enemy aircraft are about.
 */
export function skyhunterWanted(s: GameState, owner: Owner, foeAir: Unit[], skyhunters: number): boolean {
  if (skyhunters >= foeAir.length) return false;
  let theirs = 0;
  for (const u of foeAir) theirs += UNITS[u.kind].cost;
  let ours = 0;
  for (const u of s.units) if (u.owner === owner && AA_UNITS.includes(u.kind)) ours += UNITS[u.kind].cost;
  for (const q of s.players[owner].queues.infantry) if (q.kind === 'skyhunter') ours += UNITS.skyhunter.cost;
  for (const b of s.buildings) if (b.owner === owner && AA_BUILDINGS.includes(b.kind)) ours += BUILDINGS[b.kind].cost;
  return theirs > ours;
}

// ---- Research -----------------------------------------------------------------------------------

/** Defensive structures that call for Assault doctrine. */
const DEFENCES: BuildingKind[] = ['turret', 'rocketturret', 'flakcannon', 'samsite', 'pointdefence'];

/** The doctrine this commander would adopt now: Assault against three or more defences, Hold the line when outmatched. */
export function infantryDoctrineFor(s: GameState, owner: Owner, enemy: Building[]): UpgradeId {
  const forts = enemy.filter(b => DEFENCES.includes(b.kind) || (b.kind === 'bunker' && !!b.garrison?.length)).length;
  if (forts >= 3) return 'assault';
  return outmatched(s, owner) ? 'holdline' : 'assault';
}

/** True when infantry is over a third of this side's armed ground army, by value. */
function infantryHeavyArmy(s: GameState, owner: Owner): boolean {
  let foot = 0;
  let all = 0;
  for (const u of s.units) {
    if (u.owner !== owner || u.kind === 'hauler' || isAir(u) || !unitSpecOf(s, u).weapon) continue;
    const c = UNITS[u.kind].cost;
    all += c;
    if (isFoot(u)) foot += c;
  }
  return all > 0 && foot * 3 > all;
}

/**
 * The research list the commander works through, with Infantry Command's picks (Normal and harder)
 * and Motorised infantry (every difficulty but Easy) put in. The difficulty's own list, unchanged,
 * without the toggle. Adopts the infantry doctrine (free) once Entrenching tools is done.
 */
export function researchList(s: GameState, owner: Owner, diff: Difficulty, list: UpgradeId[]): UpgradeId[] {
  if (!infantryAiOn(s) || !plays(diff)) return list;
  const enemy = s.buildings.filter(b => isEnemy(s, owner, b.owner));
  let out = list.slice();
  // Motorised infantry, on the Engines line's fork, once infantry is a third of the army.
  if (infantryHeavyArmy(s, owner) && !has(s, owner, 'fieldrepair') && s.players[owner].doctrines?.engines !== 'fieldrepair') {
    const at = out.indexOf('fieldrepair');
    if (at >= 0) out[at] = 'motorised';
    else if (!out.includes('motorised')) {
      if (!out.includes('engines')) out.push('engines');
      if (!out.includes('engines2')) out.push('engines2');
      out.push('motorised');
    }
  }
  // Field training first; Entrenching tools before the Tech Centre's second upgrade, and the doctrine straight after it.
  let doctrine = s.players[owner].doctrines?.infantrycommand as UpgradeId | undefined;
  if (!doctrine && has(s, owner, 'entrenching')) {
    const want = infantryDoctrineFor(s, owner, enemy);
    if (doctrineProblem(s, owner, 'infantrycommand', want) === null) {
      doDoctrine(s, owner, 'infantrycommand', want);
      doctrine = want;
    }
  }
  const branch = doctrine ?? infantryDoctrineFor(s, owner, enemy);
  out = out.filter(id => id !== 'fieldtraining' && id !== 'entrenching' && id !== 'assault' && id !== 'holdline');
  const tc = out.filter(id => UPGRADES[id].requires.includes('techcentre'));
  const before = tc.length >= 2 ? out.indexOf(tc[1]) : out.length;
  out.splice(before, 0, 'entrenching');
  out.splice(before + 1, 0, branch);
  return ['fieldtraining', ...out];
}

// ---- Structures ---------------------------------------------------------------------------------

/** The Infantry School in the plan (ai.ts nextStructure), once Field training is done. Empty otherwise. */
export function infantryStructures(s: GameState, owner: Owner, diff: Difficulty | null): [BuildingKind, number][] {
  if (!diff || !plays(diff) || !infantryAiOn(s) || !has(s, owner, 'fieldtraining')) return [];
  return [['infantryschool', 1]];
}

// ---- Composition by role ------------------------------------------------------------------------

/** Per ten soldiers, by what the enemy fields (section 3.2; the Medic is the commander's own rule). */
const ROLES: Record<'armour' | 'infantry' | 'defences' | 'mixed', [UnitKind, number][]> = {
  armour: [['atteam', 3], ['rocketeer', 2], ['rifleman', 2], ['mgteam', 1], ['marksman', 1]],
  infantry: [['mgteam', 3], ['grenadier', 2], ['marksman', 2], ['rifleman', 2]],
  defences: [['mortarteam', 3], ['shocktrooper', 2], ['atteam', 2], ['rifleman', 3]],
  mixed: [['grenadier', 3], ['mgteam', 2], ['rocketeer', 2], ['atteam', 1], ['marksman', 1], ['mortarteam', 1], ['shocktrooper', 1]],
};

/** What a kind not yet open is replaced by, in turn. */
const STAND_IN: Partial<Record<UnitKind, UnitKind[]>> = {
  atteam: ['rocketeer'],
  mgteam: ['grenadier'],
  // Section 4 (2026-12-06): the Grenadier, not the Rifleman. A Rifleman took 0.09 to 0.22 kills each
  // in the probe, the dearest kills of any soldier per credit.
  marksman: ['grenadier'],
  mortarteam: ['grenadier'],
  shocktrooper: ['sapper', 'grenadier'],
  sapper: ['grenadier'],
};

/**
 * The next soldier by role (Normal and harder, with the toggle): the kind furthest below its share of
 * the role's mix, counting soldiers standing and queued; a kind not open yet stands in as its
 * replacement. Null without the toggle or on Easy, where the commander's draw is unchanged.
 */
export function infantryPick(s: GameState, owner: Owner, diff: Difficulty, units: Unit[], armourHeavy: boolean, infantryHeavy: boolean, fortified: boolean): UnitKind | null {
  if (!infantryAiOn(s) || !plays(diff)) return null;
  const role = armourHeavy ? 'armour' : infantryHeavy ? 'infantry' : fortified ? 'defences' : 'mixed';
  const open = (k: UnitKind): boolean => unlocked(s, owner, k);
  const want = new Map<UnitKind, number>();
  // Section 4: the picket takes PICKET_HOLD weapon teams and Marksmen; beyond that a team would only
  // trail the wave (the probe found AT Teams in a wave out of range of anything 98% of the time), so its
  // share goes to the mobile kind that stands in for it.
  let holders = 0;
  for (const u of units) if (HOLDERS.includes(u.kind)) holders++;
  for (const q of s.players[owner].queues.infantry) if (HOLDERS.includes(q.kind as UnitKind)) holders++;
  const full = holders >= PICKET_HOLD;
  for (const [k0, w] of ROLES[role]) {
    let k: UnitKind | undefined = k0;
    if (!open(k) || (full && HOLDERS.includes(k))) k = (STAND_IN[k0] ?? []).find(open);
    if (!k) continue;
    want.set(k, (want.get(k) ?? 0) + w);
  }
  if (!want.size) return null;
  const have = new Map<UnitKind, number>();
  let n = 0;
  const tally = (k: UnitKind) => {
    if (!want.has(k)) return;
    have.set(k, (have.get(k) ?? 0) + 1);
    n++;
  };
  for (const u of units) if (isFoot(u)) tally(u.kind);
  for (const q of s.players[owner].queues.infantry) tally(q.kind as UnitKind);
  let total = 0;
  for (const w of want.values()) total += w;
  let best: UnitKind | null = null;
  let gap = -Infinity;
  for (const [k, w] of want) {
    const g = (w / total) * (n + 1) - (have.get(k) ?? 0);
    if (g > gap + 1e-9) {
      gap = g;
      best = k;
    }
  }
  return best;
}

// ---- Holding ground -----------------------------------------------------------------------------

/** Soldiers kept at the staging point as the home guard; the rest go forward. */
export const HOME_GUARD = 4;
/** The home guard once the side's own defences stand (DEFENCES_STAND or more of them). */
export const HOME_GUARD_DEFENDED = 2;
const DEFENCES_STAND = 2;
/** Kinds that go forward first. */
const FORWARD_FIRST: UnitKind[] = ['mgteam', 'mortarteam', 'atteam', 'marksman', 'grenadier', 'rocketeer', 'shocktrooper', 'rifleman'];
/**
 * Section 4 (2026-12-06): the weapon teams and Marksmen that hold the picket on the enemy's approach
 * instead of riding with the waves, at most PICKET_HOLD of them. Too slow to keep up with a wave of
 * tanks, they reached the fight after it was over; dug in on the approach, the enemy comes to them.
 * Not the Mortar Team: it outranges turrets and goes with the wave against defences (clearGarrisons).
 */
export const HOLDERS: UnitKind[] = ['mgteam', 'atteam', 'marksman'];
export const PICKET_HOLD = 6;

/** The picket point: the tile with cover nearest the point given, within 4 tiles, or the point itself. */
export function picketSpot(s: GameState, at: Pt): Pt {
  let best: Pt | null = null;
  let bestD = Infinity;
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const x = Math.floor(at.x) + dx + 0.5;
      const y = Math.floor(at.y) + dy + 0.5;
      const d = dx * dx + dy * dy;
      if (d < bestD && coverAt(s, x, y)) {
        bestD = d;
        best = { x, y };
      }
    }
  return best ?? at;
}

/**
 * The weapon teams and Marksmen kept at the picket (Normal and harder, with the toggle): of those in
 * the reserve within `reach` of home, the PICKET_HOLD longest in service. No wave recruits them
 * (ai.ts). Empty without the toggle or on Easy.
 */
export function picketKeepers(s: GameState, owner: Owner, diff: Difficulty, reserve: Unit[], home: Pt, reach: number): Set<number> {
  if (!infantryAiOn(s) || !plays(diff)) return new Set();
  const ids = reserve.filter(u => HOLDERS.includes(u.kind) && dist(u.x, u.y, home.x, home.y) < reach).map(u => u.id);
  ids.sort((a, z) => a - z);
  return new Set(ids.slice(0, PICKET_HOLD));
}

/** Skyhunters kept at home against air strikes (section 3.1: the rest ride with the wave). */
export const SKY_HOME = 2;

/**
 * Section 3.1: the SKY_HOME longest-serving Skyhunters in the reserve within `reach` of home stay
 * there; the rest ride with the waves. Every difficulty with the toggle; empty without it.
 */
export function skyGuard(s: GameState, reserve: Unit[], home: Pt, reach: number): Set<number> {
  if (!infantryAiOn(s)) return new Set();
  const ids = reserve.filter(u => u.kind === 'skyhunter' && dist(u.x, u.y, home.x, home.y) < reach).map(u => u.id);
  ids.sort((a, z) => a - z);
  return new Set(ids.slice(0, SKY_HOME));
}

/** The home guard: HOME_GUARD, or HOME_GUARD_DEFENDED once the side's own defences stand. */
export function homeGuard(s: GameState, owner: Owner): number {
  let n = 0;
  for (const b of s.buildings) if (b.owner === owner && DEFENCES.includes(b.kind)) n++;
  return n >= DEFENCES_STAND ? HOME_GUARD_DEFENDED : HOME_GUARD;
}

/**
 * Between waves (Normal and harder, with the toggle): idle infantry at the staging point, or idle near
 * home, beyond the home guard walks to the picket point and stands there, where it digs in. A wave
 * launches from the reserve as before, and the picket is within the reserve's reach, so it goes with
 * the rest. The picket's keepers (picketKeepers) walk there whatever the wave is doing.
 */
export function holdGround(s: GameState, owner: Owner, diff: Difficulty, idle: Unit[], stage: Pt, picket: Pt, keepers: Set<number> = new Set(), home: Pt | null = null, between = true): void {
  if (!infantryAiOn(s) || !plays(diff)) return;
  const away = (u: Unit): boolean => dist(u.x, u.y, picket.x, picket.y) > 3;
  const heading = (u: Unit): boolean => (u.order.type === 'move' || u.order.type === 'attackMove') && dist(u.order.x, u.order.y, picket.x, picket.y) <= 3;
  const posted = idle.filter(u => keepers.has(u.id) && !u.engage && away(u) && !heading(u) && (u.order.type === 'idle' || u.order.type === 'move' || u.order.type === 'attackMove'));
  if (posted.length) doMove(s, owner, posted.map(u => u.id), picket.x, picket.y, true);
  if (!between) return;
  const near = (u: Unit): boolean => dist(u.x, u.y, stage.x, stage.y) < 6 || (!!home && dist(u.x, u.y, home.x, home.y) < 22 && dist(u.x, u.y, picket.x, picket.y) > 6);
  const homeIdle = idle
    .filter(u => isFoot(u) && !keepers.has(u.id) && FORWARD_FIRST.includes(u.kind) && u.order.type === 'idle' && !u.engage && near(u))
    .sort((a, z) => FORWARD_FIRST.indexOf(a.kind) - FORWARD_FIRST.indexOf(z.kind) || a.id - z.id);
  const go = homeIdle.slice(0, Math.max(0, homeIdle.length - homeGuard(s, owner))).map(u => u.id);
  if (go.length) doMove(s, owner, go, picket.x, picket.y, true);
}

/** Soldiers outside any wave or raid at which the commander stops training more (Normal and harder, with the toggle). */
export const INFANTRY_BRAKE = 8;

/**
 * Section 4 (2026-12-06), Quick and standard: no new soldier while INFANTRY_BRAKE or more armed soldiers already stand
 * outside every wave and raid. Infantry was the commander's filler, queued two at a time whenever no
 * vehicle was being saved for, and the probe found nearly half of it standing at home between waves:
 * paid for, and too many to reach the fight. The credits go to the vehicle lines and research instead.
 * False without the toggle or on Easy.
 */
export function infantryBrake(s: GameState, owner: Owner, diff: Difficulty, units: Unit[]): boolean {
  // Quick and standard only: at a paced size (longer battles, larger maps) the soldiers at home join
  // later waves, and braking there cost the infantry its kills in the probe (1.36 to 1.01 per 1000 credits).
  if (!infantryAiOn(s) || !plays(diff) || pacedResearch(s)) return false;
  const mem = s.ai[owner];
  const out = new Set([...(mem?.waveIds ?? []), ...(mem?.raidIds ?? [])]);
  let idle = 0;
  for (const u of units) if (isFoot(u) && !out.has(u.id) && !UNITS[u.kind].hero && !UNITS[u.kind].medic && u.kind !== 'skyhunter' && UNITS[u.kind].weapon) idle++;
  return idle >= INFANTRY_BRAKE;
}

/** Soldiers per Medic, and the most Medics kept, with Infantry Command (Normal and harder). */
export const MEDIC_PER = 10;
export const MEDIC_MAX = 2;

/**
 * Section 4 (2026-12-06): how many Medics the commander keeps. A Medic costs a Grenadier and a half
 * and kills nothing; the probe found them 9% of infantry spending at Quick, where 85% of soldiers die
 * whatever the healing. With the toggle (Normal and harder): one per MEDIC_PER soldiers, at most
 * MEDIC_MAX, never more than the commander's own number. That number unchanged otherwise.
 */
export function medicsWanted(s: GameState, owner: Owner, diff: Difficulty, base: number, soldiers: number): number {
  if (!infantryAiOn(s) || !plays(diff)) return base;
  return Math.min(base, MEDIC_MAX, Math.floor(soldiers / MEDIC_PER));
}

/** Where the Medics wait while no wave is out: the picket once infantry stands there (Normal and harder, with the toggle). */
export function medicsWait(s: GameState, owner: Owner, diff: Difficulty, stage: Pt, picket: Pt | null): Pt {
  if (!picket || !infantryAiOn(s) || !plays(diff)) return stage;
  const held = s.units.some(u => u.owner === owner && isFoot(u) && !UNITS[u.kind].medic && dist(u.x, u.y, picket.x, picket.y) < 5);
  return held ? picket : stage;
}

// ---- Clearing garrisons -------------------------------------------------------------------------

/** Tiles from the wave's middle within which a manned enemy Bunker draws its Shock Troopers and Mortars. */
const GARRISON_REACH = 14;

/** A wave on the attack sends its Shock Troopers and Mortar Teams at a manned enemy Bunker in its path. */
export function clearGarrisons(s: GameState, owner: Owner, wave: Unit[], centre: Pt, enemy: Building[]): void {
  if (!infantryAiOn(s) || !wave.length) return;
  let bunker: Building | null = null;
  let best = GARRISON_REACH;
  for (const b of enemy) {
    if (b.kind !== 'bunker' || !b.garrison?.length) continue;
    const d = distToBuilding(centre.x, centre.y, b);
    if (d < best) {
      best = d;
      bunker = b;
    }
  }
  if (!bunker) return;
  const ids = wave.filter(u => (u.kind === 'shocktrooper' || u.kind === 'mortarteam') && !(u.order.type === 'attack' && u.order.target === bunker!.id)).map(u => u.id);
  if (ids.length) doAttack(s, owner, ids, bunker.id);
}

// ---- The Rangers --------------------------------------------------------------------------------

/** Tiles from its target within which a wave calls the Rangers down on it. */
const RANGERS_REACH = 12;

/**
 * The Rangers, when ready: beside the wave's target once the wave's middle is within RANGERS_REACH of
 * an enemy structure, as close to it as the drop allows; else on the picket while it is in a fight.
 */
export function useRangers(s: GameState, owner: Owner, diff: Difficulty, wave: Unit[], enemy: Building[], picket: Pt | null, pickets: Unit[]): void {
  if (!infantryAiOn(s) || !plays(diff) || s.powers?.[owner]?.rangers !== 0) return;
  const tryAt = (pts: Pt[]): boolean => {
    for (const at of pts) {
      if (powerProblem(s, owner, 'rangers', at.x, at.y) !== null) continue;
      doPower(s, owner, 'rangers', at.x, at.y);
      return true;
    }
    return false;
  };
  if (wave.length >= 3) {
    let x = 0;
    let y = 0;
    for (const u of wave) {
      x += u.x;
      y += u.y;
    }
    const c = { x: x / wave.length, y: y / wave.length };
    let target: Building | null = null;
    let best = RANGERS_REACH;
    for (const b of enemy) {
      const d = distToBuilding(c.x, c.y, b);
      if (d < best) {
        best = d;
        target = b;
      }
    }
    if (target) {
      const t = buildingCentre(target);
      const d = dist(t.x, t.y, c.x, c.y) || 1;
      const pts = [6, 8, 10, 12].map(r => ({ x: t.x + ((c.x - t.x) / d) * r, y: t.y + ((c.y - t.y) / d) * r }));
      if (tryAt(pts)) return;
    }
  }
  if (picket && pickets.some(u => u.engage)) tryAt([picket]);
}
