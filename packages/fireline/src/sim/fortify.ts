/**
 * Round 7: the Fortification line's pure queries (fireline-round7-fortification.md). Imports rules.ts,
 * specs.ts and types only, so state.ts, research.ts and tick.ts can all read it without a cycle. The
 * simulation step (Point Defence, counter-battery) is in fortification.ts.
 *
 * Every function here answers exactly as the game did before round 7 when the line is not in play:
 * the same object, the same number, multiplied by nothing.
 */
import { eraMul } from './eras';
import {
  CONCRETE_HP,
  LINE_ORDER,
  SHELTERS_KINDS,
  SHELTERS_TAKEN,
  type BattleLineId,
  type BuildingKind,
  type Owner,
  type SkirmishSetup,
  type WeaponKind,
} from './rules';
import { buildingSpec, buildingSpecOf } from './specs';
import type { Building, GameState } from './types';

/** True when this setup plays the Fortification line: advanced tech, development lines and the toggle. */
export const fortificationInSetup = (setup: SkirmishSetup | undefined): boolean =>
  !!setup && setup.fortification === true && setup.tech === 'advanced' && setup.research === 'lines';

/** True when this battle plays the Fortification line. Never in a mission. */
export const fortificationOn = (s: GameState): boolean => !s.mission && fortificationInSetup(s.setup);

/**
 * Air Command (round 9, fireline-round9-air.md section 2): true when this setup plays it: advanced
 * tech, development lines and the toggle.
 */
export const airCommandInSetup = (setup: SkirmishSetup | undefined): boolean =>
  !!setup && setup.airCommand === true && setup.tech === 'advanced' && setup.research === 'lines';

/** True when this battle plays Air Command. Never in a mission. */
export const airCommandOn = (s: GameState): boolean => !s.mission && airCommandInSetup(s.setup);

/**
 * Infantry Command (round 10, fireline-round10-infantry.md section 2): true when this setup plays it:
 * advanced tech, development lines and the toggle.
 */
export const infantryCommandInSetup = (setup: SkirmishSetup | undefined): boolean =>
  !!setup && setup.infantryCommand === true && setup.tech === 'advanced' && setup.research === 'lines';

/** True when this battle plays Infantry Command. Never in a mission. */
export const infantryCommandOn = (s: GameState): boolean => !s.mission && infantryCommandInSetup(s.setup);

/**
 * Armour Command (round 11, fireline-round11-vehicles.md section 2): true when this setup plays it:
 * advanced tech, development lines and the toggle.
 */
export const armourCommandInSetup = (setup: SkirmishSetup | undefined): boolean =>
  !!setup && setup.armourCommand === true && setup.tech === 'advanced' && setup.research === 'lines';

/** True when this battle plays Armour Command. Never in a mission. */
export const armourCommandOn = (s: GameState): boolean => !s.mission && armourCommandInSetup(s.setup);

/**
 * Naval Command (round 12, fireline-round12-naval.md section 2): true when this setup plays it:
 * advanced tech, development lines and the toggle.
 */
export const navalCommandInSetup = (setup: SkirmishSetup | undefined): boolean =>
  !!setup && setup.navalCommand === true && setup.tech === 'advanced' && setup.research === 'lines';

/** True when this battle plays Naval Command. Never in a mission. */
export const navalCommandOn = (s: GameState): boolean => !s.mission && navalCommandInSetup(s.setup);

/**
 * The lines in play for each combination of the five toggled lines, keyed by five bits
 * (Fortification 1, Air Command 2, Infantry Command 4, Armour Command 8, Naval Command 16). Each toggled line closes
 * the tree in that order, after the five; built once, so linesFor hands out the same array every time.
 */
const LINE_TABLE: readonly (readonly BattleLineId[])[] = Array.from({ length: 32 }, (_, bits) => [
  ...LINE_ORDER,
  ...(bits & 1 ? (['fortification'] as const) : []),
  ...(bits & 2 ? (['aircommand'] as const) : []),
  ...(bits & 4 ? (['infantrycommand'] as const) : []),
  ...(bits & 8 ? (['armourcommand'] as const) : []),
  ...(bits & 16 ? (['navalcommand'] as const) : []),
]);

/**
 * The development lines this battle offers, in the Research tree's order: the five, then
 * Fortification, Air Command, Infantry Command, Armour Command and Naval Command for a battle that has each.
 * Battle-side readers (research legality, the Research tree, the computer's lists) go through this;
 * War for the Planet's research keeps LINE_ORDER's five.
 */
export const linesFor = (s: GameState): readonly BattleLineId[] =>
  LINE_TABLE[(fortificationOn(s) ? 1 : 0) | (airCommandOn(s) ? 2 : 0) | (infantryCommandOn(s) ? 4 : 0) | (armourCommandOn(s) ? 8 : 0) | (navalCommandOn(s) ? 16 : 0)];

const has = (s: GameState, owner: Owner, id: string): boolean => {
  const ups = s.players[owner]?.upgrades;
  return !!ups && ups.length > 0 && (ups as string[]).includes(id);
};

/** A structure's full health: its spec's, a fifth more with Reinforced concrete. */
export function structureMaxHp(s: GameState, b: Building): number {
  const hp = buildingSpecOf(s, b).hp;
  const full = has(s, b.owner, 'concrete') ? Math.round(hp * CONCRETE_HP) : hp;
  // The era tree (eras.ts): Defence in Depth, Fortress belts and Nanomaterials.
  const m = eraMul(s, b.owner, 'structureHp');
  return m === 1 ? full : Math.round(full * m);
}

/** The same for a kind this side is about to stand up (a Field Yard deploying). */
export function structureMaxHpFor(s: GameState, owner: Owner, kind: BuildingKind): number {
  const hp = buildingSpec(s, owner, kind).hp;
  const full = has(s, owner, 'concrete') ? Math.round(hp * CONCRETE_HP) : hp;
  const m = eraMul(s, owner, 'structureHp');
  return m === 1 ? full : Math.round(full * m);
}

/**
 * Hardened shelters: the multiplier on what a structure takes from a blast. Only splash (a weapon
 * landing on a point and hurting what is round it: hit()'s splash branch in tick.ts) of the kinds in
 * SHELTERS_KINDS: artillery shells and the barrage, grenades (which fire as 'artillery'), bombs and
 * missiles. A direct hit (a shell or rocket aimed at the structure with no splash) is never reduced,
 * nor is a flame tank's or a Firebrand's burning splash, nor a Fortress's or Sapper's shell splash.
 */
export function shelterMul(s: GameState, b: Building, weapon: WeaponKind): number {
  if (!SHELTERS_KINDS.includes(weapon)) return 1;
  return has(s, b.owner, 'shelters') ? SHELTERS_TAKEN : 1;
}
