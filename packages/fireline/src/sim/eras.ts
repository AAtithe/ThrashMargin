/**
 * The era tree (2026-11-29, setup.eras; fireline-eras-design.md). Pure, like the rest of src/sim/.
 *
 * Development lines grouped into four eras, as Civilization groups its techs:
 *
 *  - Every side starts in Era I (Foundations). A line's Mk I is an Era I tech, its Mk II Era II and
 *    its doctrine Era III; beside the lines runs an economy tree (ERA_TECHS) whose techs change what
 *    the side produces (ore, power, fuel, alloys, food, Oil Derricks), how fast it builds and
 *    researches, what it pays (units, structures, research, upkeep) and, late on, its army.
 *  - Once a side has researched ERA_ADVANCE techs of its era it may choose one of three paths at the
 *    next era's door (ERA_PATHS). Choosing is free and permanent, enters the next era, gives the
 *    path's own bonus and opens the one tech only that path offers. The other two paths, and their
 *    techs, are closed for the rest of the battle.
 *  - A tech can need others first (`after`), drawn as the tree's arrows.
 *
 * What a side holds is read as a sum of fractions per stat (eraMul), applied where each number is
 * read: research.ts (ore, damage, speed, queues, research), state.ts (prices, power), industry.ts,
 * production.ts, sites.ts and upkeep.ts (production and upkeep) and fortify.ts (structures' health).
 * Without setup.eras every multiplier is exactly 1 and nothing is computed.
 *
 * Imports rules.ts and types only, so state.ts and every reader can use it without a cycle.
 */
import {
  ERA_ADVANCE,
  ERA_FLOOR,
  ERA_TECHS,
  PATHS,
  UNITS,
  upgradeLineOf,
  type BuildingKind,
  type EraId,
  type EraStat,
  type EraTechId,
  type Owner,
  type PathId,
  type UnitKind,
  type UpgradeId,
} from './rules';
import type { GameState } from './types';

/** True in a skirmish on advanced tech with development lines and the era tree on. Never a mission or a planet battle. */
export const erasOn = (s: GameState): boolean =>
  !s.mission && !s.planet && !!s.setup && s.setup.tech === 'advanced' && s.setup.research === 'lines' && s.setup.eras === true;

export const isEraTech = (id: unknown): id is EraTechId => typeof id === 'string' && Object.prototype.hasOwnProperty.call(ERA_TECHS, id);
export const isPath = (id: unknown): id is PathId => typeof id === 'string' && Object.prototype.hasOwnProperty.call(PATHS, id);

/** The era an upgrade belongs to: an era tech's own, a line's mark (Mk I is Era I, the doctrine Era III). */
export function eraOfUpgrade(id: UpgradeId): EraId {
  if (isEraTech(id)) return ERA_TECHS[id].era;
  const pos = upgradeLineOf(id);
  return pos ? pos.mark : 1;
}

/** The era this side stands in: one more than the paths it has chosen. */
export function eraOf(s: GameState, owner: Owner): EraId {
  const n = s.players[owner]?.paths?.length ?? 0;
  return Math.min(4, 1 + n) as EraId;
}

/** How many techs of this era this side has researched (line marks and era techs alike). */
export function eraTechsDone(s: GameState, owner: Owner, era: EraId): number {
  let n = 0;
  for (const id of s.players[owner]?.upgrades ?? []) if (eraOfUpgrade(id) === era) n++;
  return n;
}

/** The path this side chose at this era's door, or null. */
export const pathAt = (s: GameState, owner: Owner, era: 2 | 3 | 4): PathId | null => s.players[owner]?.paths?.[era - 2] ?? null;

/** True when the next era's door is open to this side: enough techs of its era, and an era left. */
export const canAdvance = (s: GameState, owner: Owner): boolean => eraOf(s, owner) < 4 && eraTechsDone(s, owner, eraOf(s, owner)) >= ERA_ADVANCE;

// The sums are cached per (upgrades list, paths list): both are replaced, never changed in place,
// whenever a side finishes a tech or chooses a path, so a new list is a new key.
const EMPTY: readonly never[] = [];
const cache = new WeakMap<object, WeakMap<object, Partial<Record<EraStat, number>>>>();

function sums(upgrades: readonly UpgradeId[], paths: readonly PathId[]): Partial<Record<EraStat, number>> {
  let inner = cache.get(upgrades);
  if (!inner) cache.set(upgrades, (inner = new WeakMap()));
  let out = inner.get(paths);
  if (out) return out;
  out = {};
  const add = (mods: Partial<Record<EraStat, number>>) => {
    for (const k of Object.keys(mods) as EraStat[]) out![k] = (out![k] ?? 0) + mods[k]!;
  };
  for (const id of upgrades) if (isEraTech(id)) add(ERA_TECHS[id].mods);
  for (const p of paths) if (isPath(p)) add(PATHS[p].mods);
  inner.set(paths, out);
  return out;
}

/** The multiplier this side's era techs and paths put on one stat: 1 without the era tree, never below ERA_FLOOR. */
export function eraMul(s: GameState, owner: Owner, stat: EraStat): number {
  if (!erasOn(s)) return 1;
  const p = s.players[owner];
  if (!p) return 1;
  const f = sums(p.upgrades ?? EMPTY, p.paths ?? EMPTY)[stat];
  return f ? Math.max(ERA_FLOOR, 1 + f) : 1;
}

/** The multiplier on what this side pays for a kind, in credits and goods together. */
export function eraCostMul(s: GameState, owner: Owner, kind: BuildingKind | UnitKind): number {
  if (!erasOn(s)) return 1;
  if (!(kind in UNITS)) return eraMul(s, owner, 'structureCost');
  const unit = eraMul(s, owner, 'unitCost');
  return UNITS[kind as UnitKind].category === 'infantry' ? Math.max(ERA_FLOOR, unit * eraMul(s, owner, 'infantryCost')) : unit;
}

/** A beat (ticks between outputs) shortened by a production multiplier; the beat itself without one. */
export const eraBeat = (beat: number, mul: number): number => (mul === 1 ? beat : Math.max(1, Math.round(beat / mul)));
