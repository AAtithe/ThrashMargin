// heroes:F1. The field General's orders.
import { orderTakenMul } from './generalOrders';
import { generalTakenMul } from './generalRank';
import {
  AIRFRAMES_HP,
  FIELD_TRAINING_HP,
  AIRFRAMES_REARM,
  ASSEMBLY_RATE,
  AUTOLOADER_RELOAD,
  AIR_STRIKE_KIND,
  AVIONICS_SPEED,
  EXPANSE_AIR_SPEED,
  SWIFT_AIR,
  CALIBRATION_DAMAGE,
  COMPOSITE_KINDS,
  COMPOSITE_TAKEN,
  COUNTERMEASURES_DAMAGE,
  ENGINES2_SPEED,
  ENGINES_SPEED,
  HARDENED_KINDS,
  HARDENED_TAKEN,
  HEAT_DAMAGE,
  HEAT_KINDS,
  HE_SPLASH,
  LINES,
  LINE_ORDER,
  MOTORISED_SPEED,
  MUNITIONS_DAMAGE,
  PLATING2_HP,
  PLATING_HP,
  REACTIVE_KINDS,
  REACTIVE_TAKEN,
  REFINING2_INCOME,
  REFINING_INCOME,
  RESEARCH_COST_STEP,
  GAME_PACES,
  SMOKE_TAKEN,
  UNITS,
  UPGRADES,
  UPGRADE_LINE,
  isClassicUpgrade,
  type Category,
  type LineId,
  type Owner,
  type ResearchMode,
  type UnitKind,
  type UpgradeId,
  type WeaponKind,
} from './rules';
import { brutalSide, hasBuilding, log, maxHpOf, researchModeOf, paceOf, techAllowed } from './state';
// round7:fortification begin. The Fortification line: its lines, its upgrades' places, and concrete's health.
import { BATTLE_LINES, BRUTAL, upgradeLineOf, type BattleLineId } from './rules';
import { linesFor, structureMaxHp } from './fortify';
import { buildingSpecOf } from './specs';
// round7:fortification end.
import { unitSpecOf } from './specs';
import { canAdvance, eraMul, eraOf, eraOfUpgrade, eraTechsDone, erasOn, isEraTech, isPath, pathAt } from './eras';
import { ERAS, ERA_ADVANCE, ERA_PATHS, ERA_TECHS, PATHS, type PathId } from './rules';
import type { GameState, PlayerState, Unit } from './types';
import { tell } from './state';

/**
 * Research (fireline-round4-design.md, workstream A). A side with a Research Lab researches one
 * upgrade at a time: paid in full when started, refunded in full when cancelled, and making progress
 * like any queue (half speed while power is short, none while no Lab stands). A finished upgrade lasts
 * the rest of the battle. Its effect is applied where the number is read, never by rewriting a spec:
 *
 *  - plating: vehicles' full health (PLATING_HP), on every vehicle the side has and every new one;
 *  - calibration: every weapon's damage (CALIBRATION_DAMAGE), in `fire` (tick.ts) and the bombs (air.ts);
 *  - engines: vehicles' speed (ENGINES_SPEED), in the movement step (tick.ts);
 *  - refining: what each load of ore pays (REFINING_INCOME), at the refinery (tick.ts);
 *  - airframes: aircraft's full health (AIRFRAMES_HP) and their rearming time (AIRFRAMES_REARM, air.ts).
 *  - countermeasures: what flak and anti-air missiles do to the side's aircraft (COUNTERMEASURES_DAMAGE, tick.ts hurt).
 *
 * The query functions never change the state; the `do*` functions and `researchStep` work in place
 * on a state the reducer has already cloned.
 */

const isUpgrade = (v: unknown): v is UpgradeId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(UPGRADES, v);
const isLine = (v: unknown): v is BattleLineId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(/* round7:fortification */ BATTLE_LINES, v);

/** True once this side has finished researching this upgrade. */
export function hasUpgrade(s: GameState, owner: Owner, id: UpgradeId): boolean {
  const u = s.players[owner]?.upgrades;
  return !!u && u.includes(id);
}

/**
 * What this upgrade costs this side in this battle (round 6). Classic research, and every battle
 * whose size leaves research at full price ('quick'): UPGRADES[id].cost exactly, with no arithmetic.
 */
export function researchCostOf(s: GameState, id: UpgradeId, owner?: Owner): number {
  const base = UPGRADES[id].cost;
  // The era tree: an era tech's price follows its era's place in the pace's scale (Era IV as Era III),
  // and every price falls with the side's research cost fraction (Free Market, Technocracy).
  if (erasOn(s)) {
    const m = GAME_PACES[paceOf(s)].researchCost[Math.min(3, eraOfUpgrade(id)) - 1] * (owner === undefined ? 1 : eraMul(s, owner, 'researchCost'));
    if (m === 1) return base;
    return Math.max(RESEARCH_COST_STEP, Math.round((base * m) / RESEARCH_COST_STEP) * RESEARCH_COST_STEP);
  }
  const pos = /* round7:fortification */ upgradeLineOf(id);
  if (researchModeOf(s) !== 'lines' || !pos) return base; // Countermeasures belongs to no line.
  const m = GAME_PACES[paceOf(s)].researchCost[pos.mark - 1];
  if (m === 1) return base;
  return Math.max(RESEARCH_COST_STEP, Math.round((base * m) / RESEARCH_COST_STEP) * RESEARCH_COST_STEP);
}

/** How many ticks of progress this upgrade takes in this battle (round 6). Classic and 'quick': UPGRADES[id].ticks exactly. */
export function researchTicksOf(s: GameState, id: UpgradeId): number {
  const base = UPGRADES[id].ticks;
  if (erasOn(s)) {
    const m = GAME_PACES[paceOf(s)].researchTicks[Math.min(3, eraOfUpgrade(id)) - 1];
    return m === 1 ? base : Math.max(1, Math.round(base * m));
  }
  const pos = /* round7:fortification */ upgradeLineOf(id);
  if (researchModeOf(s) !== 'lines' || !pos) return base; // Countermeasures belongs to no line.
  const m = GAME_PACES[paceOf(s)].researchTicks[pos.mark - 1];
  if (m === 1) return base;
  return Math.max(1, Math.round(base * m));
}

/** Why this side cannot start this upgrade now, or null if it can. Shared with the Research block. */
export function researchProblem(s: GameState, owner: Owner, id: UpgradeId): string | null {
  if (!isUpgrade(id)) return 'No such upgrade';
  const spec = UPGRADES[id];
  const lines = researchModeOf(s) === 'lines';
  if (!techAllowed(s, owner, 'researchlab') || (!lines && !isClassicUpgrade(id))) return 'Not in this battle';
  if (hasUpgrade(s, owner, id)) return 'Already researched';
  const p = s.players[owner];
  // The era tree: an era tech needs its era, the techs before it and, for a path's own, that path.
  if (isEraTech(id)) {
    if (!erasOn(s)) return 'Not in this battle';
    const t = ERA_TECHS[id];
    if (t.path && !(p.paths ?? []).includes(t.path)) return pathAt(s, owner, PATHS[t.path].era) ? 'Path closed' : `Needs ${PATHS[t.path].name}`;
    if (eraOf(s, owner) < t.era) return `Needs the ${ERAS[t.era].name} era`;
    const before = t.after.find(a => !hasUpgrade(s, owner, a));
    if (before) return `Needs ${UPGRADES[before].name}`;
  } else if (lines && erasOn(s)) {
    const pos = upgradeLineOf(id);
    if (pos && eraOf(s, owner) < pos.mark) return `Needs the ${ERAS[pos.mark].name} era`;
  }
  if (lines && !isEraTech(id)) {
    // Development lines: marks in order; a Mk III branch only once its line's doctrine names it.
    // Countermeasures belongs to no line: a classic upgrade only (Armoured cockpits is its counterpart).
    const pos = /* round7:fortification */ upgradeLineOf(id);
    if (!pos) return 'Not in this battle';
    const { line, mark } = pos;
    // round7:fortification begin. The sixth line exists only in a battle that plays it.
    // Air Command (round 9): likewise its line; linesFor holds every line the battle offers.
    if (!linesFor(s).includes(line)) return 'Not in this battle';
    // round7:fortification end.
    const l = BATTLE_LINES[line];
    if (mark === 2 && !hasUpgrade(s, owner, l.marks[0])) return 'Needs Mk I';
    if (mark === 3) {
      if (!hasUpgrade(s, owner, l.marks[1])) return 'Needs Mk II';
      const d = p.doctrines?.[line];
      if (!d) return 'Choose a doctrine first';
      if (d !== id) return 'Doctrine closed';
    }
  }
  if (p.research) return p.research.id === id ? 'Researching' : 'Already researching';
  const missing = spec.requires.find(k => !hasBuilding(s, owner, k));
  if (missing) return missing === 'researchlab' ? 'Needs a Research Lab' : `Needs: ${missing}`;
  if (p.credits < researchCostOf(s, id, owner)) return 'Not enough credits';
  return null;
}

export function canResearch(s: GameState, owner: Owner, id: UpgradeId): boolean {
  return researchProblem(s, owner, id) === null;
}

export function doResearch(s: GameState, owner: Owner, id: UpgradeId): void {
  const p = s.players[owner];
  const cost = researchCostOf(s, id, owner);
  p.credits -= cost;
  // The era tree records the price paid, so a path chosen meanwhile cannot change the refund.
  p.research = erasOn(s) ? { id, progress: 0, paid: cost } : { id, progress: 0 };
  tell(s, owner, `Researching ${UPGRADES[id].name}.`);
}

export function canCancelResearch(s: GameState, owner: Owner): boolean {
  return !!s.players[owner]?.research;
}

/** Stops the research under way and refunds it in full. */
export function doCancelResearch(s: GameState, owner: Owner): void {
  const p = s.players[owner];
  const r = p.research!;
  p.credits += r.paid ?? researchCostOf(s, r.id, owner);
  p.research = null;
  tell(s, owner, `${UPGRADES[r.id].name} cancelled.`);
}

/** One tick of research for one side. `lowPower` halves the rate. */
export function researchStep(s: GameState, owner: Owner, lowPower: boolean): void {
  const p = s.players[owner];
  const r = p.research;
  if (!r) return;
  if (!hasBuilding(s, owner, 'researchlab')) return; // Paused until a Lab stands again.
  const total = researchTicksOf(s, r.id);
  const step = (lowPower ? 0.5 : 1) * eraMul(s, owner, 'research');
  // Brutal (round 9, 3.4): research in 0.8 of the time, for a side the Brutal commander plays.
  r.progress = Math.min(total, r.progress + (brutalSide(s, owner) ? step * BRUTAL.researchRate : step));
  if (r.progress < total) return;
  p.research = null;
  grantUpgrade(s, owner, r.id);
  tell(s, owner, `${UPGRADES[r.id].name} researched.`, 'good');
}

/** A finished upgrade lands: recorded, and its health raises reach what the side already has. In place. */
export function grantUpgrade(s: GameState, owner: Owner, id: UpgradeId): void {
  const p = s.players[owner];
  // The era tree: a tech that raises structures' health raises those standing, keeping their damage.
  // Reinforced concrete does the same (the snapshot reads each structure's full health before it).
  const raise = id === 'concrete' || (isEraTech(id) && !!ERA_TECHS[id].mods.structureHp) ? structureHealths(s, owner) : null;
  p.upgrades = [...(p.upgrades ?? []), id];
  // Health upgrades reach every unit the side already has, keeping the damage each has taken.
  for (const u of s.units) if (u.owner === owner && u.hp > 0) raiseHealth(u, hpMulFor(s, id, u));
  if (raise) raiseStructures(s, raise);
  // Stolen (spies.ts): research under way on the same upgrade is refunded and stopped.
  if (p.research?.id === id) {
    p.credits += p.research.paid ?? researchCostOf(s, id, owner);
    p.research = null;
  }
}

/** Refusals that still leave an upgrade worth stealing: what the thief lacks is money, time or a building, not the way to it. */
const STEALABLE = (why: string | null) =>
  why === null || why === 'Not enough credits' || why === 'Researching' || why === 'Already researching' || why.startsWith('Needs a Research Lab') || why.startsWith('Needs: ');

/**
 * Spies (fireline-spies-design.md): the first upgrade `victim` has finished, in the order it finished
 * them, that `thief` lacks and could research in this battle (the marks before it, its era and its
 * doctrine all in hand), or null for none.
 */
export function stealableUpgrade(s: GameState, thief: Owner, victim: Owner): UpgradeId | null {
  // A side that may not build a Research Lab at all (a campaign mission's own tech list) can still use
  // what is stolen for it: any classic upgrade, in a battle of classic research.
  const barred = !techAllowed(s, thief, 'researchlab');
  for (const id of s.players[victim]?.upgrades ?? []) {
    if (hasUpgrade(s, thief, id)) continue;
    if (barred ? researchModeOf(s) !== 'lines' && isClassicUpgrade(id) : STEALABLE(researchProblem(s, thief, id))) return id;
  }
  return null;
}

/** What one upgrade does to this unit's full health (1 for none), by its side's spec. */
function hpMulFor(s: GameState, id: UpgradeId, u: Unit): number {
  const cat = unitSpecOf(s, u).category;
  // The era tree's armour techs (Alloy armour, Nanomaterials): a step on vehicles' full health, as plating is.
  if (isEraTech(id)) return cat === 'vehicle' && erasOn(s) && ERA_TECHS[id].mods.vehicleHp ? 1 + ERA_TECHS[id].mods.vehicleHp! : 1;
  if (id === 'plating' && cat === 'vehicle') return PLATING_HP;
  if (id === 'plating2' && cat === 'vehicle') return PLATING2_HP;
  if (id === 'airframes' && cat === 'air') return AIRFRAMES_HP;
  // Infantry Command (round 10): Field training, every foot soldier but the heroes (their health is their level's).
  if (id === 'fieldtraining' && cat === 'infantry' && !UNITS[u.kind].hero) return FIELD_TRAINING_HP;
  return 1;
}

function raiseHealth(u: Unit, mul: number): void {
  if (mul === 1) return;
  const before = maxHpOf(u);
  const after = Math.max(1, Math.round(before * mul));
  u.maxHp = after;
  u.hp = Math.min(after, u.hp + (after - before));
}

/** A unit just made: full health raised by whatever its side has researched. */
export function upgradeNewUnit(s: GameState, u: Unit): void {
  const ups = s.players[u.owner]?.upgrades;
  if (!ups || !ups.length) return;
  for (const id of ups) {
    const mul = hpMulFor(s, id, u);
    if (mul === 1) continue;
    u.maxHp = Math.max(1, Math.round(maxHpOf(u) * mul));
    u.hp = u.maxHp;
  }
}

/** Multiplier on every weapon this side fires. */
export const damageMulOf = (s: GameState, owner: Owner): number => (hasUpgrade(s, owner, 'calibration') ? CALIBRATION_DAMAGE : 1) * eraMul(s, owner, 'damage');
/** Multiplier on this side's vehicles' speed (Mk II replaces Mk I). */
export const vehicleSpeedOf = (s: GameState, owner: Owner): number =>
  (hasUpgrade(s, owner, 'engines2') ? ENGINES2_SPEED : hasUpgrade(s, owner, 'engines') ? ENGINES_SPEED : 1) * eraMul(s, owner, 'vehicleSpeed');
/** Multiplier on what this side's ore pays (Mk II replaces Mk I). */
export const incomeMulOf = (s: GameState, owner: Owner): number =>
  (hasUpgrade(s, owner, 'refining2') ? REFINING2_INCOME : hasUpgrade(s, owner, 'refining') ? REFINING_INCOME : 1) * eraMul(s, owner, 'ore');
/** Multiplier on what anti-air weapons (flak, anti-air missiles) do to this side's aircraft (Countermeasures). */
export const antiAirTakenMulOf = (s: GameState, owner: Owner): number => (hasUpgrade(s, owner, 'countermeasures') ? COUNTERMEASURES_DAMAGE : 1);
/** Multiplier on this side's aircraft's rearming time. */
export const rearmMulOf = (s: GameState, owner: Owner): number => (hasUpgrade(s, owner, 'airframes') ? AIRFRAMES_REARM : 1);

// ---- Development lines (round 5; fireline-round5b-design.md) ----
// Every query below is 'classic'-safe: a classic side can never hold a non-classic id.

/** Multiplier on this side's infantry's speed (Motorised infantry). */
export const infantrySpeedOf = (s: GameState, owner: Owner): number => (hasUpgrade(s, owner, 'motorised') ? MOTORISED_SPEED : 1);
/** Multiplier on this side's queue progress for a category (Assembly lines: every queue but the building one). */
export const buildRateOf = (s: GameState, owner: Owner, cat: Category): number =>
  cat === 'building' ? eraMul(s, owner, 'build') : (hasUpgrade(s, owner, 'assembly') ? ASSEMBLY_RATE : 1) * eraMul(s, owner, 'train');
/** Multiplier on this unit's reload after a shot (Autoloaders: ground vehicles only). */
export const reloadMulOf = (s: GameState, u: Unit): number =>
  UNITS[u.kind].category === 'vehicle' && hasUpgrade(s, u.owner, 'autoloaders') ? AUTOLOADER_RELOAD : 1;
/** Multiplier on this weapon kind's damage for this side (HEAT rounds), beside calibration. */
export const kindDamageMulOf = (s: GameState, owner: Owner, kind: WeaponKind): number =>
  HEAT_KINDS.includes(kind) && hasUpgrade(s, owner, 'heat') ? HEAT_DAMAGE : 1;
/** Multiplier on every splash radius this side fires (High-explosive fill). */
export const splashMulOf = (s: GameState, owner: Owner): number => (hasUpgrade(s, owner, 'highexplosive') ? HE_SPLASH : 1);
/**
 * Multiplier on this side's aircraft's speed: Avionics, and the Expanse map's EXPANSE_AIR_SPEED
 * (fireline-maps-island-expanse.md), which is exactly 1 on every other map; and there, with
 * `setup.swiftAir`, SWIFT_AIR for every kind but the Air strike's Sonic Jet. Exactly the old figure without it.
 */
export const airSpeedOf = (s: GameState, owner: Owner, kind?: UnitKind): number => {
  const m = hasUpgrade(s, owner, 'avionics') ? AVIONICS_SPEED : 1;
  if (s.mapType === 'expanse' && !s.mission) return m * EXPANSE_AIR_SPEED;
  return swiftAirOn(s) && kind !== AIR_STRIKE_KIND ? m * SWIFT_AIR : m;
};
/** Swift aircraft are in force: the setup's switch, on every map but the Expanse, never in a mission or a planet battle. */
export const swiftAirOn = (s: GameState): boolean => s.setup?.swiftAir === true && !s.mission && !s.planet && s.mapType !== 'expanse';
/** Multiplier on this side's aircraft weapons (Heavy munitions). */
export const airDamageMulOf = (s: GameState, owner: Owner): number => (hasUpgrade(s, owner, 'munitions') ? MUNITIONS_DAMAGE : 1);
/** True when every vehicle of this side repairs out of combat as an elite unit does (Field workshops). */
export const fieldRepairOf = (s: GameState, owner: Owner): boolean => hasUpgrade(s, owner, 'fieldrepair');
/** True when this side is paid for enemy vehicles and aircraft it destroys (Salvage crews). */
export const salvageOf = (s: GameState, owner: Owner): boolean => hasUpgrade(s, owner, 'salvage');

/** Damage taken by this unit from this weapon kind: armour forks, cockpits, smoke. Product of all that apply. */
export function damageTakenMul(s: GameState, u: Unit, kind: WeaponKind): number {
  let mul = 1;
  const cat = UNITS[u.kind].category;
  const ups = s.players[u.owner]?.upgrades;
  if (ups && ups.length) {
    if (cat === 'vehicle') {
      if (REACTIVE_KINDS.includes(kind) && ups.includes('reactive')) mul *= REACTIVE_TAKEN;
      if (COMPOSITE_KINDS.includes(kind) && ups.includes('composite')) mul *= COMPOSITE_TAKEN;
    } else if (cat === 'air') {
      if (HARDENED_KINDS.includes(kind) && ups.includes('hardened')) mul *= HARDENED_TAKEN;
    }
  }
  if (u.modules && u.modules.includes('smoke') && u.order.type === 'move') mul *= SMOKE_TAKEN;
  // heroes:F1. The field General's Hold the line or Charge (generalOrders.ts); the fields exist only with Generals on.
  if (u.holdUntil !== undefined || u.chargeUntil !== undefined) mul *= orderTakenMul(s, u);
  // heroes:F2. Iron will and Dig in (generalRank.ts); the aura mark exists only with Generals on.
  if (u.aura !== undefined) mul *= generalTakenMul(s, u);
  return mul;
}

/** The branch this side has committed this line to, or null. */
export const doctrineOf = (s: GameState, owner: Owner, line: /* round7:fortification */ BattleLineId): UpgradeId | null => s.players[owner]?.doctrines?.[line] ?? null;

/** Why this side cannot commit this line to this branch, or null. No Lab needed: it is a decision, not work. */
export function doctrineProblem(s: GameState, owner: Owner, line: /* round7:fortification */ BattleLineId, branch: UpgradeId): string | null {
  if (researchModeOf(s) !== 'lines' || !isLine(line) || !techAllowed(s, owner, 'researchlab')) return 'Not in this battle';
  // round7:fortification begin.
  if (!linesFor(s).includes(line)) return 'Not in this battle';
  const l = BATTLE_LINES[line];
  // round7:fortification end.
  if (branch !== l.fork[0] && branch !== l.fork[1]) return 'No such doctrine';
  if (s.players[owner].doctrines?.[line]) return 'Already chosen';
  if (!hasUpgrade(s, owner, l.marks[1])) return 'Needs Mk II';
  return null;
}

/** Commits the line to the branch: free and permanent. */
export function doDoctrine(s: GameState, owner: Owner, line: /* round7:fortification */ BattleLineId, branch: UpgradeId): void {
  const p = s.players[owner];
  p.doctrines = { ...(p.doctrines ?? {}), [line]: branch };
  tell(s, owner, `${/* round7:fortification */ BATTLE_LINES[line].name} doctrine: ${UPGRADES[branch].name}.`);
}

type ResearchFields = Pick<PlayerState, 'upgrades' | 'research' | 'doctrines'>;

/**
 * Repairs a player's research fields from a save: unknown upgrades dropped, junk research cleared.
 * In 'classic' every development-lines id is dropped too; in 'lines' doctrines are checked and a
 * branch that is not its line's doctrine is dropped. `doctrines: null` in the result means delete.
 */
export function migrateResearch(
  p: { upgrades?: unknown; research?: unknown; doctrines?: unknown },
  mode: ResearchMode = 'classic',
  ticksOf: (id: UpgradeId) => number = id => UPGRADES[id].ticks,
  // round7:fortification: the lines the battle offers (linesFor); the five by default.
  lines: readonly BattleLineId[] = LINE_ORDER,
  // The era tree: whether the battle has it, and the paths the side holds (migratePaths), which open their techs.
  eras = false,
  paths: readonly PathId[] = [],
): { upgrades?: UpgradeId[]; research?: { id: UpgradeId; progress: number } | null; doctrines?: ResearchFields['doctrines'] | null } {
  const out: { upgrades?: UpgradeId[]; research?: { id: UpgradeId; progress: number; paid?: number } | null; doctrines?: ResearchFields['doctrines'] | null } = {};
  const doctrines: Partial<Record<BattleLineId, UpgradeId>> = {};
  if (mode === 'lines' && p.doctrines && typeof p.doctrines === 'object') {
    const raw = p.doctrines as Record<string, unknown>;
    for (const line of lines) {
      const v = raw[line];
      if (isUpgrade(v) && (BATTLE_LINES[line].fork[0] === v || BATTLE_LINES[line].fork[1] === v)) doctrines[line] = v;
    }
  }
  // Allowed in this mode: classic ids only in 'classic'; in 'lines', a branch only when it is its line's doctrine.
  const allowed = (id: UpgradeId): boolean => {
    if (isEraTech(id)) return eras && mode === 'lines' && (!ERA_TECHS[id].path || paths.includes(ERA_TECHS[id].path!));
    if (mode === 'classic') return isClassicUpgrade(id);
    const pos = /* round7:fortification */ upgradeLineOf(id);
    if (!pos) return false; // Countermeasures: classic only.
    const { line, mark } = pos;
    if (!lines.includes(line)) return false; // round7:fortification: a line this battle does not offer.
    return mark !== 3 || doctrines[line] === id;
  };
  if (p.upgrades !== undefined) {
    const list = Array.isArray(p.upgrades) ? p.upgrades.filter(isUpgrade).filter(allowed) : [];
    out.upgrades = list.filter((id, i) => list.indexOf(id) === i);
  }
  if (p.research !== undefined) {
    const r = p.research as { id?: unknown; progress?: unknown; paid?: unknown } | null;
    out.research =
      r && typeof r === 'object' && isUpgrade(r.id) && allowed(r.id) && Number.isFinite(r.progress) && (r.progress as number) >= 0
        ? { id: r.id, progress: Math.min(ticksOf(r.id), r.progress as number) }
        : null;
    // The era tree keeps the price paid, when it is a sane one.
    if (out.research && eras && typeof r!.paid === 'number' && Number.isFinite(r!.paid) && r!.paid >= 0) out.research.paid = r!.paid;
  }
  if (p.doctrines !== undefined) out.doctrines = mode === 'lines' && Object.keys(doctrines).length ? doctrines : null;
  return out;
}

// ---- The era tree (2026-11-29, setup.eras; eras.ts) ----

/** Why this side cannot choose this path now, or null. No Lab needed: like a doctrine, it is a decision, not work. */
export function pathProblem(s: GameState, owner: Owner, path: PathId): string | null {
  if (!erasOn(s) || !isPath(path) || !techAllowed(s, owner, 'researchlab')) return 'Not in this battle';
  const spec = PATHS[path];
  const chosen = pathAt(s, owner, spec.era);
  if (chosen) return chosen === path ? 'Already chosen' : 'Path closed';
  const era = eraOf(s, owner);
  if (era + 1 < spec.era) return `Needs the ${ERAS[(spec.era - 1) as 1 | 2 | 3].name} era`;
  if (!canAdvance(s, owner)) return `Needs ${ERA_ADVANCE} ${ERAS[era].name} techs (${eraTechsDone(s, owner, era)} so far)`;
  return null;
}

/** Chooses the path: free and permanent. The side enters the path's era; the other two paths close. */
export function doPath(s: GameState, owner: Owner, path: PathId): void {
  const p = s.players[owner];
  const raise = PATHS[path].mods.structureHp ? structureHealths(s, owner) : null;
  p.paths = [...(p.paths ?? []), path];
  if (raise) raiseStructures(s, raise);
  tell(s, owner, `${ERAS[PATHS[path].era].name} era: ${PATHS[path].name}.`, 'good');
}

/** Every standing structure of this side with its full health now, before a change to it. */
function structureHealths(s: GameState, owner: Owner): Map<number, number> {
  const m = new Map<number, number>();
  for (const b of s.buildings) if (b.owner === owner && b.hp > 0) m.set(b.id, structureMaxHp(s, b));
  return m;
}

/** Raises each structure by what its full health rose, keeping the damage it has taken. */
function raiseStructures(s: GameState, before: Map<number, number>): void {
  for (const b of s.buildings) {
    const was = before.get(b.id);
    if (was === undefined) continue;
    const after = structureMaxHp(s, b);
    if (after > was) b.hp = Math.min(after, b.hp + (after - was));
  }
}

/** Repairs a player's paths from a save: one per era in order, each from that era's three. `null`: delete. */
export function migratePaths(raw: unknown, eras: boolean): PathId[] | null {
  if (!eras || !Array.isArray(raw)) return null;
  const out: PathId[] = [];
  for (const v of raw) {
    if (!isPath(v) || out.length >= 3) break;
    if (!ERA_PATHS[(out.length + 2) as 2 | 3 | 4].includes(v)) break;
    out.push(v);
  }
  return out.length ? out : null;
}
