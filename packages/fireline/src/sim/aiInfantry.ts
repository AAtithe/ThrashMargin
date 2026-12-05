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
import { unlocked } from './state';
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
  marksman: ['rifleman'],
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
  for (const [k0, w] of ROLES[role]) {
    let k: UnitKind | undefined = k0;
    if (!open(k)) k = (STAND_IN[k0] ?? []).find(open);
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
/** Kinds that go forward first. */
const FORWARD_FIRST: UnitKind[] = ['mgteam', 'mortarteam', 'atteam', 'marksman', 'grenadier', 'rocketeer', 'shocktrooper', 'rifleman'];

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
 * Between waves (Normal and harder, with the toggle): idle infantry at the staging point beyond the
 * home guard walks to the picket point and stands there, where it digs in. A wave launches from the
 * reserve as before, and the picket is within the reserve's reach, so it goes with the rest.
 */
export function holdGround(s: GameState, owner: Owner, diff: Difficulty, idle: Unit[], stage: Pt, picket: Pt): void {
  if (!infantryAiOn(s) || !plays(diff)) return;
  const home = idle
    .filter(u => isFoot(u) && FORWARD_FIRST.includes(u.kind) && u.order.type === 'idle' && dist(u.x, u.y, stage.x, stage.y) < 6)
    .sort((a, z) => FORWARD_FIRST.indexOf(a.kind) - FORWARD_FIRST.indexOf(z.kind) || a.id - z.id);
  const go = home.slice(0, Math.max(0, home.length - HOME_GUARD)).map(u => u.id);
  if (go.length) doMove(s, owner, go, picket.x, picket.y, true);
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
