import { migrateKessel, migratePlatoons } from './ace';
import { eraCostMul, eraMul } from './eras';
import { unpackState } from './pack';
import { migrateAir } from './air';
import { productionOn, startProduction } from './production';
import { CHAIN_BUILDINGS, chainCostMul, chainsOn, startChains } from './chains';
import { migrateNaval } from './naval';
import { scaledFor, sharpOn } from './aiScale';
import { generateMap, idx } from './map';
import { generateSkirmishMap, randomMapType } from './maps';
import { toGenerated, validCustom } from './customMap';
import { seedFromString } from './rng';
import { CHARACTER_IDS, characterSpec, type CharacterId } from './characters';
import { startSurvival } from './survival';
import { newReplay } from './replay';
import { cloneEvents, migrateEvents, startEvents } from './events';
import {
  BUILDINGS,
  DEFAULT_DIFFICULTY,
  DEFAULT_SETUP,
  DIFFICULTIES,
  FORMATION_SHAPES,
  GAME_PACE_ORDER,
  GAME_PACES,
  GENERAL_FACTION,
  GENERAL_IDS,
  LEGACY_SETUP,
  LONE_SIDE_CREDITS,
  MAP_H,
  MAP_SIZES,
  MAP_TYPES,
  MAP_W,
  MAX_SIDES,
  GRAND_PRESETS,
  GRAND_PRESET_ORDER,
  type GrandOptions,
  type GrandPreset,
  PRODUCER,
  ALSO_PRODUCES,
  SETUP_CREDITS_MAX,
  SETUP_CREDITS_MIN,
  SIDE_NAMES,
  ORDER_QUEUE_MAX,
  MAX_QUEUE,
  POWERS,
  SKIRMISH_POWERS,
  STANDARD_TECH,
  START_CREDITS,
  difficultyForPace,
  heroLevelFor,
  // The Ace's kill marks (ace.ts): the bounds a save is held to.
  ACE_GIVEAWAY_HITS,
  ACE_MARKS_MAX,
  ACE_REMOUNT_TICKS,
  ACE_CAPTURE_TICKS,
  ACE_WHEEL_KINDS,
  CHARGE_FUSE,
  COMMANDO_SATCHELS,
  // heroes:E4.
  FIELDWORKS_LENGTH,
  PAINT_COOLDOWN,
  SNATCH_TICKS,
  ACE_REPAINT_TICKS,
  UNITS,
  vetFor,
  // round6:B. Heroes in free play: the recruit numbers.
  HERO_ACADEMY,
  HERO_KINDS,
  HERO_RECRUIT_TICKS,
  heroRecruitCost,
  type HeroKind,
  type BuildingKind,
  type Category,
  type Difficulty,
  type DifficultySpec,
  type Faction,
  type FormationShape,
  type GamePace,
  type GeneralId,
  type MapSize,
  type MapType,
  type Owner,
  type ResearchMode,
  type SideMode,
  type ComputerFocus,
  COMPUTER_FOCUS_ORDER,
  type SkirmishSetup,
  type SupportPower,
  type UnitKind,
  BRUTAL,
  RANK_IDS,
  RANKS,
  rankTiming,
  type Rank,
} from './rules';
import { frontDir, inwardDiagonal, isAlly, normaliseTeams, playedByPerson, sidesOf, startOf, teamsFor } from './sides';
import type { AiMemory, AiMode, Building, Charge, Rig, GameState, Trap, HeroState, MissionRuntime, Perks, PlanetBattle, PlayerState, QueueItem, Squad, Stance, Unit } from './types';
import { buildingSpec, buildingSpecOf, factionAllows, factionOf, isFaction, kindSpec, perksFor, unitSpec, unitSpecOf } from './specs';
// round5:D. Neutral sites (fireline-round5-design.md, workstream D).
import { migrateSites, placeArsenal, placeSites, relaysOf } from './sites';
import { migrateGrand, startGrand } from './grand';
import { migrateDiplomacy } from './grandDiplomacy';
import { migrateTrade, startTrade } from './grandTrade';
import { constructionOn, migrateConstruction, prepTicks } from './construction';
import { AIR_COMMAND_GATES, AIR_COMMAND_KINDS, ARMOUR_COMMAND_GATES, ARMOUR_COMMAND_KINDS, HULLDOWN_SIGHT, INFANTRY_COMMAND_GATES, INFANTRY_COMMAND_KINDS, HIGH_TIER_KINDS, PROJECTS, RELAY_RADIUS, SKIRMISH_POWER_RESEARCH, WORKS_BUILD, DOCK_BUILD, GUNNERY_SIGHT, NAVAL_COMMAND_GATES, NAVAL_COMMAND_KINDS, REPAIR_WEAR_SCALE, type FoeProfile, type UpgradeId } from './rules';
import { INDUSTRY_BUILDINGS, creditsPart, industryOn, startIndustry } from './industry';
import { isProducer, supplyOn } from './supply';
import { territoryOn } from './territory';
// round7:structures begin.
import { STRATEGIC_BUILDINGS, cloneStructureFields, markIntel, migrateStructures, strategicOn } from './structures';
// Spies: the listening post's ground (fireline-spies-design.md §9).
import { markBugs, markDebriefs } from './spies';
import { migratePrisoners } from './prisoners';
// heroes:ransom.
import { migrateRansoms } from './ransom';
// round7:structures end.
// round6:C. Generals (fireline-round6-design.md, workstream C).
import { applyDoctrines, doctrineCostMul, fieldGenerals, migrateGenerals } from './generals';
import { migrateGeneralOrders } from './generalOrders';
import { migratePost } from './commandPost';
import { migrateGeneralRank } from './generalRank';
import { grantDoctrinePowers, migrateDoctrine } from './doctrine';
// round7:planet begin
import { migratePlanetLinks, supportHeld } from './planetLinks';
// round7:planet end
// round7:review begin. The after-action review: the history (src/sim/history.ts).
import { cloneHistory, migrateHistory, newHistory } from './history';
// round7:review end.
// round7:fortification. The Fortification line (fireline-round7-fortification.md).
import { airCommandOn, armourCommandOn, fortificationOn, infantryCommandOn, navalCommandOn, structureMaxHp } from './fortify';
// Infantry Command (round 10): its save fields.
import { migrateInfantry } from './infantry';
// Armour Command (round 11): its save fields, and the Works-only kinds.
import { hullDown, migrateArmour, worksOnly } from './armour';
// Naval Command (round 12): its save fields, the Dock-only kinds and Fleet gunnery's sight.
import { dockOnly, gunnerySight, migrateNavalCommand } from './navalcommand';

export { startOf };
// Round 6 groundwork: the per-side specs and perks live in specs.ts (no import cycle); re-exported here.
export { buildingSpec, buildingSpecOf, factionOf, kindSpec, perksFor, unitSpec, unitSpecOf };

export interface NewGameOptions {
  seed?: string;
  difficulty?: Difficulty;
  createdAt: number;
  /** Test harness only: the computer plays both sides. */
  autopilot?: boolean;
  /**
   * The skirmish setup. Absent: the original game (LEGACY_SETUP: the original map generator,
   * standard tech, 3000 credits). The lobby passes DEFAULT_SETUP or the player's choices; any
   * field left out takes DEFAULT_SETUP's value.
   */
  setup?: Partial<SkirmishSetup>;
  /**
   * Online battles (lockstep): the sides other than 0 a person plays. Honoured only with a setup and
   * without the autopilot; each must be a side of the battle other than 0. Stored as `humans`.
   */
  humans?: Owner[];
  /**
   * Planet battles: the team of each side. Used only with a setup of 3 or 4 sides, through
   * normaliseTeams, in place of teamsFor(n, setup.mode). Ignored with 2 sides (always [0, 1]).
   */
  teams?: number[];
  /** Keep a replay log (replay.ts): the server and the browser set it for a new skirmish; the harness does not. */
  record?: boolean;
}

/** A setup with every field valid: unknown values fall back to DEFAULT_SETUP's, credits are clamped. */
/** A Grand War options block with every key sound: each bad or missing value takes its preset's. Null: not a block. */
export function normaliseGrand(raw: unknown): GrandOptions | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<GrandOptions>;
  if (!GRAND_PRESET_ORDER.includes(r.preset as GrandPreset)) return null;
  const base = GRAND_PRESETS[r.preset as GrandPreset].grand!;
  const int = (v: unknown, lo: number, hi: number, def: number): number => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : def);
  const num = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : def);
  return {
    preset: r.preset as GrandPreset,
    townsPerSide: int(r.townsPerSide, 0, 6, base.townsPerSide),
    townStrength: num(r.townStrength, 0.25, 4, base.townStrength),
    diplomacy: typeof r.diplomacy === 'boolean' ? r.diplomacy : base.diplomacy,
    trade: typeof r.trade === 'boolean' ? r.trade : base.trade,
    dominionShare: int(r.dominionShare, 51, 100, base.dominionShare),
    dominionMinutes: int(r.dominionMinutes, 1, 120, base.dominionMinutes),
    timeLimit: int(r.timeLimit, 0, 1440, base.timeLimit),
    // Absent (a war saved before construction by workers): off, so that war keeps placing structures whole.
    construction: r.construction === undefined ? false : typeof r.construction === 'boolean' ? r.construction : base.construction,
  };
}

export function normaliseSetup(raw: Partial<SkirmishSetup> | null | undefined, base: SkirmishSetup = DEFAULT_SETUP): SkirmishSetup {
  const r = raw && typeof raw === 'object' ? raw : {};
  const map = r.map === 'random' || MAP_TYPES.includes(r.map as MapType) ? (r.map as SkirmishSetup['map']) : base.map;
  const tech = r.tech === 'standard' || r.tech === 'advanced' ? r.tech : base.tech;
  const ore = r.ore === 'poor' || r.ore === 'normal' || r.ore === 'rich' ? r.ore : base.ore;
  const credits = Number.isFinite(r.credits)
    ? Math.max(SETUP_CREDITS_MIN, Math.min(SETUP_CREDITS_MAX, Math.round(r.credits! / 100) * 100))
    : base.credits;
  // Sides and mode: anything but 2, 3 or 4 sides falls back to the base's; anything but 'ffa' or
  // 'teams' is 'ffa'; two sides are always 'ffa'.
  const sides = r.sides === 2 || r.sides === 3 || r.sides === 4 ? r.sides : base.sides === 3 || base.sides === 4 ? base.sides : 2;
  const mode: SideMode = sides > 2 && (r.mode === 'teams' || r.mode === 'alone') ? r.mode : 'ffa';
  // 2026-12-06: how much the computers aim at the player. Absent (every setup saved before then) or junk: 'normal'.
  const computerFocus: ComputerFocus = COMPUTER_FOCUS_ORDER.includes(r.computerFocus as ComputerFocus) ? (r.computerFocus as ComputerFocus) : 'normal';
  // Research mode (round 5b): standard tech is always 'classic'.
  const research: ResearchMode = tech === 'standard' ? 'classic' : r.research === 'classic' || r.research === 'lines' ? r.research : base.research;
  // Game pace (round 6; the cards call it game size): anything not a pace takes the base's. Kept on
  // standard tech too: the attack timing applies to any tech; research scaling needs development
  // lines. A setup from before the merge with main stored the pace as `size`; where that value is a
  // pace and not a map size ('quick', 'long', 'epic') it is read as the pace. 'standard' is both a
  // pace and a map size, so the two lineages are told apart by their other keys: main's setups always
  // carry `sites` beside `size` and never `research`; this branch's pre-merge setups always carried
  // `research` and never `sites`. Such a setup with size 'standard' was a Standard-pace battle.
  const rawSize = (r as { size?: string }).size;
  const preMergeStandard = r.pace === undefined && rawSize === 'standard' && r.sites === undefined && r.research !== undefined;
  const legacyPace = r.pace === undefined && GAME_PACE_ORDER.includes(rawSize as GamePace) && (!MAP_SIZES.includes(r.size as MapSize) || preMergeStandard)
    ? (rawSize as GamePace)
    : undefined;
  const pace: GamePace = GAME_PACE_ORDER.includes(r.pace as GamePace) ? (r.pace as GamePace) : legacyPace ?? base.pace ?? 'quick';
  // Round 5: map size and neutral sites. Anything but a known size falls back to the base's (and a
  // base from before round 5 has none: 'standard'); sites are on only when exactly true.
  const size: MapSize = MAP_SIZES.includes(r.size as MapSize) ? (r.size as MapSize) : (base.size ?? 'standard');
  const sites = typeof r.sites === 'boolean' ? r.sites : (base.sites ?? false);
  // Victory (2026-11-27): hold only when asked for and the battle has neutral sites.
  const victory: SkirmishSetup['victory'] = sites && r.victory === 'hold' ? 'hold' : 'conquest';
  // round7:fortification begin. The Fortification line: advanced tech and development lines only;
  // anything but a boolean takes the base's (a save's base, LEGACY_SETUP, has it off).
  const fortification = tech === 'advanced' && research === 'lines' && (typeof r.fortification === 'boolean' ? r.fortification : (base.fortification ?? false));
  // round7:fortification end.
  // Round 6: one army and one doctrine General per seat; heroes and field Generals on only when
  // exactly true. Anything else falls back to the base's (a base from before round 6 has none:
  // 'meridian', off, no General). A General from the other army reads as none.
  const seats = Array.from({ length: sides }, (_, i) => i);
  const rf = Array.isArray(r.factions) ? r.factions : [];
  const factions: Faction[] = seats.map(i => (isFaction(rf[i]) ? rf[i] : isFaction(base.factions?.[i]) ? base.factions![i] : 'meridian'));
  const heroes = typeof r.heroes === 'boolean' ? r.heroes : (base.heroes ?? false);
  const generals = typeof r.generals === 'boolean' ? r.generals : (base.generals ?? false);
  const isGeneral = (v: unknown): v is GeneralId => GENERAL_IDS.includes(v as GeneralId);
  const rg = Array.isArray(r.generalPicks) ? r.generalPicks : [];
  const generalPicks = seats.map(i => {
    const pick = isGeneral(rg[i]) || rg[i] === null ? rg[i] : isGeneral(base.generalPicks?.[i]) ? base.generalPicks![i] : null;
    return pick && GENERAL_FACTION[pick] === factions[i] ? pick : null;
  });
  // Doctrine Generals' command (fireline-heroes-design.md §5): on only when exactly true, with advanced
  // tech, and only with a doctrine pick or Generals on (without either no side has a doctrine to command).
  const generalCommand = tech === 'advanced' && r.generalCommand === true && (generals || generalPicks.some(g => g !== null));
  // heroes:F5. The field General's command post: on only when exactly true, with Generals on and advanced tech.
  const commandPost = tech === 'advanced' && generals && r.commandPost === true;
  // Industry (2026-11-21): on only when exactly true.
  const industry = typeof r.industry === 'boolean' ? r.industry : (base.industry ?? false);
  // Supply lines (2026-11-21): on only when exactly true, and only with industry.
  const supply = industry && (typeof r.supply === 'boolean' ? r.supply : (base.supply ?? false));
  // Territory and workforce (2026-11-21): on only when exactly true, and only with supply lines.
  const territory = supply && (typeof r.territory === 'boolean' ? r.territory : (base.territory ?? false));
  // round7:structures begin. Structure upgrades and strategic structures: on only when exactly true,
  // and only with advanced tech. Absent reads as off whatever the base, so every older setup and every
  // partial one plays exactly as before; the lobby states them (DEFAULT_SETUP has them on).
  const structureUpgrades = tech === 'advanced' && r.structureUpgrades === true;
  const strategicBuildings = tech === 'advanced' && r.strategicBuildings === true;
  // round7:structures end.
  // round7:adaptive begin. The adaptive commander: on only when exactly true, else the base's (off for a base without it).
  const adaptive = typeof r.adaptive === 'boolean' ? r.adaptive : (base.adaptive ?? false);
  // round7:adaptive end.
  // Round 9: the sharper commander, on only when exactly true (absent on an older setup: off).
  const sharpCommander = r.sharpCommander === true;
  // 2026-12-25: faster aircraft, on only when exactly true, and written only then (older setups stay as they were).
  const swiftAir = r.swiftAir === true;
  // 2026-12-12: long-game plans (aiPlans.ts), on only when exactly true (absent on an older setup: off).
  const longPlans = r.longPlans === true;
  // 2026-12-12: the commander's memory of this player (aiMemory.ts): kept only when well formed.
  const foe = normaliseFoe(r.foe);
  // Advanced production (2026-11-22): on only when exactly true, and only with territory.
  const production = territory && (typeof r.production === 'boolean' ? r.production : (base.production ?? false));
  // Army upkeep (2026-11-27): on only when exactly true, and only with advanced production.
  const upkeep = production && (typeof r.upkeep === 'boolean' ? r.upkeep : (base.upkeep ?? false));
  // Seasons and spoilage (2026-11-27): on only when exactly true, and only with army upkeep.
  const seasons = upkeep && (typeof r.seasons === 'boolean' ? r.seasons : (base.seasons ?? false));
  // Production chains (2026-12-18): on only when exactly true, and only with advanced production.
  const chains = production && (typeof r.chains === 'boolean' ? r.chains : (base.chains ?? false));
  // Grand War (fireline-grand-war-design.md): kept only with advanced tech, sites and advanced production.
  const grand = tech === 'advanced' && sites && production ? normaliseGrand(r.grand) : null;
  // Commander characters and battlefield events (2026-11-28; characters.ts, events.ts): on only when
  // exactly true. Absent reads as off whatever the base, so every older setup and every partial one
  // plays exactly as before; the lobby states them (DEFAULT_SETUP has them on).
  const characters = r.characters === true;
  const events = r.events === true;
  // Chosen commanders (2026-12-10): a known character per seat or null (drawn from the seed); side 0 is
  // the player's and always null. Kept only with characters on and some seat chosen, so a setup without
  // a choice stays exactly as it was.
  const rc = Array.isArray(r.commanders) ? r.commanders : [];
  const picks = seats.map(i => (i > 0 && CHARACTER_IDS.includes(rc[i] as CharacterId) ? (rc[i] as CharacterId) : null));
  const commanders = characters && picks.some(c => c !== null) ? picks : null;
  // Survival (2026-12-10; survival.ts): on only when exactly true, two sides, conquest, no Grand War.
  const survival = r.survival === true && sides === 2 && victory === 'conquest' && !grand;
  // A player-made map (2026-12-10; customMap.ts): two sides, standard size, no Grand War, and only if it
  // passes every rule a generated map must (validCustom); otherwise dropped, and the seed draws the map.
  const custom = r.custom !== undefined && sides === 2 && size === 'standard' && !grand ? validCustom(r.custom) : null;
  // High tiers (2026-11-28; hightiers.ts): on only when exactly true, and only with advanced tech.
  // Absent reads as off whatever the base, so every older setup plays exactly as before.
  const highTiers = tech === 'advanced' && r.highTiers === true;
  // Difficulty levels (2026-11-29): one of RANK_IDS, else the base's (null: the difficulty alone).
  const rank: Rank | null = RANK_IDS.includes(r.rank as Rank) ? (r.rank as Rank) : (base.rank ?? null);
  // The era tree (2026-11-29; eras.ts): on only when exactly true, with advanced tech and development lines.
  const eras = tech === 'advanced' && research === 'lines' && r.eras === true;
  // Air Command (round 9; aircommand.ts): on only when exactly true, with advanced tech and development
  // lines. Absent reads as off whatever the base, so every older setup and save plays exactly as before.
  const airCommand = tech === 'advanced' && research === 'lines' && r.airCommand === true;
  // Infantry Command (round 10; infantry.ts): likewise on only when exactly true, with advanced tech and
  // development lines.
  const infantryCommand = tech === 'advanced' && research === 'lines' && r.infantryCommand === true;
  // Armour Command (round 11; armour.ts): likewise on only when exactly true, with advanced tech and
  // development lines.
  const armourCommand = tech === 'advanced' && research === 'lines' && r.armourCommand === true;
  // Naval Command (round 12; navalcommand.ts): likewise.
  const navalCommand = tech === 'advanced' && research === 'lines' && r.navalCommand === true;
  return { map, tech, credits, ore, sides, mode, computerFocus, size, sites, victory, /* round7:fortification */ fortification, research, pace, factions, heroes, generals, generalPicks, generalCommand, commandPost, industry, supply, territory, production, upkeep, seasons, chains, structureUpgrades, strategicBuildings, adaptive, characters, events, highTiers, rank, eras, airCommand, infantryCommand, armourCommand, navalCommand, sharpCommander, longPlans, foe, ...(swiftAir ? { swiftAir } : {}), ...(grand ? { grand } : {}), ...(commanders ? { commanders } : {}), ...(survival ? { survival } : {}), ...(custom ? { custom } : {}) };
}

/** The research mode in force. A mission, a battle on standard tech and a save without the field: 'classic'. */
export const researchModeOf = (s: GameState): ResearchMode =>
  !s.mission && s.setup && s.setup.tech === 'advanced' && s.setup.research === 'lines' ? 'lines' : 'classic';

/** The pace in force. A mission, a battle without a setup and a save without the field: 'quick'. */
/** A remembered player profile as saved, or null when absent or malformed (aiMemory.ts). */
export function normaliseFoe(v: unknown): FoeProfile | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const f = (k: string): number | null => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? Math.max(0, Math.min(1, o[k] as number)) : null);
  const battles = typeof o.battles === 'number' && Number.isInteger(o.battles) && o.battles > 0 ? Math.min(99, o.battles) : null;
  const turtle = f('turtle'), greed = f('greed'), antiAir = f('antiAir'), aggression = f('aggression');
  if (battles === null || turtle === null || greed === null || antiAir === null || aggression === null) return null;
  return { battles, turtle, greed, antiAir, aggression };
}

export const paceOf = (s: GameState): GamePace => (!s.mission && s.setup ? s.setup.pace ?? 'quick' : 'quick');
/** The difficulty's numbers for this battle (difficultyForPace with paceOf). */
export const difficultyFor = (s: GameState, diff: Difficulty, owner: Owner = 1): DifficultySpec =>
  // A rank's timing is the computer's alone (side 0 is the player, or the ladder's reference side).
  owner === 0 ? difficultyForPace(diff, paceOf(s)) : rankTiming(difficultyForPace(diff, paceOf(s)), rankOf(s));

/** Difficulty levels (2026-11-29): the battle's rank, or null (a mission, a planet battle, or a setup without one). */
export const rankOf = (s: GameState): Rank | null => (!s.mission && !s.planet && s.setup?.rank ? s.setup.rank : null);
/** The name of the battle's difficulty: its rank's (Cadet to Marshal), else the difficulty's label. */
export const difficultyLabel = (s: GameState): string => {
  const r = rankOf(s);
  return r ? RANKS[r].name : DIFFICULTIES[s.difficulty].label;
};
/** What a computer side's refineries pay: its rank's income, else its difficulty's (as before ranks). */
export const computerIncome = (s: GameState): number => {
  const r = rankOf(s);
  return r ? RANKS[r].income : DIFFICULTIES[s.difficulty].income;
};
/** A computer side's build speed multiple: its rank's, else 1. Side 0 is the player and never takes it. */
export const rankBuildRate = (s: GameState, owner: Owner): number => {
  const r = rankOf(s);
  // Brutal (round 9, 3.4): Brutal's build speed for a side it plays, with or without its level.
  return r && !playedByPerson(s, owner) ? RANKS[r].buildRate : brutalSide(s, owner) ? BRUTAL.buildRate : 1;
};
/**
 * Brutal (round 9, fireline-round9-air.md 3.4): true for a side the Brutal commander plays, which takes
 * Brutal's open advantages (rules.ts BRUTAL): a computer side of a battle at Brutal, or side 0 when the
 * harness's autopilot plays it at Brutal (the ladder; a real side 0 is the player and never does). Never
 * a campaign mission or a War for the Planet battle.
 */
export const brutalSide = (s: GameState, owner: Owner): boolean =>
  !s.mission && !s.planet && (owner === 0 ? !!s.autopilot && s.autopilotDifficulty === 'brutal' : s.difficulty === 'brutal' && !playedByPerson(s, owner));
/**
 * What a side's refineries pay: computerIncome for a computer side, Brutal's for side 0 at Brutal under
 * the autopilot, else 1. A side a person plays online (`s.humans`) is paid as side 0 is: no rank's terms.
 */
export const sideIncome = (s: GameState, owner: Owner): number =>
  owner !== 0 && !playedByPerson(s, owner) ? computerIncome(s) : brutalSide(s, owner) ? BRUTAL.income : 1;
/** Brutal's starting credits from a setup's (rounded to the hundred, as a level's are). */
export const brutalCredits = (c: number): number => Math.round((c * BRUTAL.startCredits) / 100) * 100;
/** True when the commander uses paced research: development lines and a paced pace. */
export const pacedResearch = (s: GameState): boolean => researchModeOf(s) === 'lines' && GAME_PACES[paceOf(s)].paced;

/** How this battle was set up. Saves from before setups, and missions, read as LEGACY_SETUP. */
export const setupOf = (s: GameState): SkirmishSetup => s.setup ?? LEGACY_SETUP;

/**
 * Whether this side may build or train this kind at all in this battle (requirements aside). A
 * mission: side 0 by its tech list, side 1 by the original game's. A skirmish: everything with
 * 'advanced' tech, the original game's with 'standard'.
 */
export function techAllowed(s: GameState, owner: Owner, kind: BuildingKind | UnitKind): boolean {
  // heroes:E5. A unit the side's Engineer reverse-engineered is on its list whatever its army (engineers.ts).
  const reversed = s.players[owner]?.reversed?.includes(kind as UnitKind) === true;
  if (owner === 0 && s.allowed && !s.allowed.includes(kind) && !reversed) return false;
  // Round 6: an army fields only its own list (FACTION_MENUS); every kind for 'meridian' today.
  if (!factionAllows(factionOf(s, owner), kind) && !reversed) return false;
  // round6:B begin. Heroes in free play: heroes allowed in a skirmish only with setup.heroes (and advanced tech).
  // The Command Academy likewise, and the heroes themselves only once this side's Academy stands (so
  // they join the build lists with it). Never in a mission: its heroes are the campaign's own.
  if (kind === HERO_ACADEMY || (kind in UNITS && UNITS[kind as UnitKind].hero)) {
    if (!heroesOn(s)) return false;
    // Spies (fireline-spies-design.md): with strategic structures on, the Spy comes from the
    // Intelligence Centre rather than the Academy.
    const home = kind === 'spy' && setupOf(s).strategicBuildings === true ? 'intelcentre' : HERO_ACADEMY;
    if (kind !== HERO_ACADEMY && !hasBuilding(s, owner, home)) return false;
  }
  // round6:B end.
  // round6:C begin. Generals: the field General allowed only with setup.generals.
  if (kind === 'general' && !fieldGenerals(s)) return false;
  // round6:C end.
  // Industry (2026-11-21): the Fuel Well and the Foundry only with setup.industry.
  // Either tech level: the chain is an economy rule, not a tier of technology.
  if (INDUSTRY_BUILDINGS.includes(kind as BuildingKind)) return industryOn(s);
  // Supply lines (2026-11-21): the Depot only with setup.supply (which needs industry).
  if (kind === 'depot') return supplyOn(s);
  // Territory and workforce (2026-11-21): the Watchtower and the Quarters only with setup.territory.
  if (kind === 'watchtower' || kind === 'quarters') return territoryOn(s);
  // round7:fortification begin. Point Defence: offered only in a battle that plays the Fortification
  // line (built only once the side has the Point Defence doctrine: canQueue).
  if (kind === 'pointdefence' && !fortificationOn(s)) return false;
  // round7:fortification end.
  // Air Command (round 9): its structures, aircraft and the Mobile SAM only in a battle that plays it.
  if (AIR_COMMAND_KINDS.includes(kind)) return airCommandOn(s);
  // Infantry Command (round 10): the Infantry School and its five only in a battle that plays it.
  if (INFANTRY_COMMAND_KINDS.includes(kind)) return infantryCommandOn(s);
  // Armour Command (round 11): the Armour Works and its four vehicles only in a battle that plays it.
  if (ARMOUR_COMMAND_KINDS.includes(kind)) return armourCommandOn(s);
  // Naval Command (round 12): the Dry Dock, the Coastal Gun and its three ships only in a battle that plays it.
  if (NAVAL_COMMAND_KINDS.includes(kind)) return navalCommandOn(s);
  // round7:structures begin. The four strategic structures only with setup.strategicBuildings (advanced tech).
  if (STRATEGIC_BUILDINGS.includes(kind as BuildingKind)) return strategicOn(s);
  // round7:structures end.
  // Advanced production (2026-11-22): the Farm, the Munitions Works and the Supply Truck only with setup.production.
  if (kind === 'farm' || kind === 'munitions' || kind === 'supplytruck' || kind === 'trainingcentre') return productionOn(s);
  // Production chains (2026-12-18): the Plantation, Synthetic Rubber Plant, Kitchen and Assembly Plant only with setup.chains.
  if (CHAIN_BUILDINGS.includes(kind as BuildingKind)) return chainsOn(s);
  // High tiers (2026-11-28): tiers three's additions, four and five only with setup.highTiers (advanced tech).
  if (HIGH_TIER_KINDS.includes(kind)) return highTiersOn(s);
  if (s.mission) return owner === 0 || STANDARD_TECH.includes(kind);
  // A planet battle has no navy: the planet's armies are infantry and vehicles, and no planet
  // terrain is the Coast map (2026-11-11 merge, fireline-design.md). Refused for every side.
  if (s.planet && (kind === 'shipyard' || (kind in UNITS && UNITS[kind as UnitKind].category === 'naval'))) return false;
  return setupOf(s).tech === 'advanced' || STANDARD_TECH.includes(kind);
}

// round6:B begin. Heroes in free play: a skirmish set up with heroes on and advanced tech (heroes.ts's heroesInPlay).
const heroesOn = (s: GameState): boolean => !s.mission && setupOf(s).heroes === true && setupOf(s).tech === 'advanced';
// round6:B end.

/** True for a structure that counts as one: for victory, for the build radius, for survivors. Walls do not. */
export const isStructure = (b: Building): boolean => !BUILDINGS[b.kind].wall;

/**
 * Skirmish support powers follow their structures (SKIRMISH_POWERS), for both sides: a power is
 * granted on full cooldown when the first of its structures stands, and taken away with the last.
 * Only in a skirmish on 'advanced' tech; a mission's powers are its own and are never touched.
 * Works in place, on a state the reducer has cloned.
 */
export function syncSkirmishPowers(s: GameState): void {
  if (s.mission || !s.setup || s.setup.tech !== 'advanced') return;
  const powers: NonNullable<GameState['powers']> = s.powers ?? sidesOf(s).map(() => ({}));
  for (const owner of sidesOf(s)) {
    let side = powers[owner];
    for (const [power, kind] of Object.entries(SKIRMISH_POWERS) as [SupportPower, BuildingKind][]) {
      // Armour Command (round 11): the Smoke screen needs Combat engineering as well as the Works.
      const need = SKIRMISH_POWER_RESEARCH[power];
      const has = s.buildings.some(b => b.owner === owner && b.kind === kind && b.hp > 0) && (!need || !!s.players[owner]?.upgrades?.includes(need));
      const held = side[power] !== undefined;
      if (has === held) continue;
      // A planet battle: side 0's perk powers stay without their structure.
      if (!has && owner === 0 && s.planet?.perkPowers?.includes(power)) continue;
      // round7:planet begin. A planet battle: any seat's support powers from the war stay too.
      if (!has && supportHeld(s, owner, power)) continue;
      // round7:planet end
      side = { ...side };
      if (has) side[power] = POWERS[power].cooldown;
      else delete side[power];
    }
    powers[owner] = side;
  }
  s.powers = powers;
}

function newPlayer(owner: Owner, credits = START_CREDITS, faction?: Faction): PlayerState {
  return {
    owner,
    name: SIDE_NAMES[owner],
    credits,
    queues: { building: [], infantry: [], vehicle: [], air: [], naval: [] },
    stats: { built: 0, trained: 0, lost: 0, killed: 0, harvested: 0 },
    // Round 6: a skirmish records each side's army; a battle without a setup has none ('meridian').
    ...(faction ? { faction } : {}),
  };
}

/** Sides 0 to n - 1. */
const sideList = (n: number): Owner[] => Array.from({ length: n }, (_, i) => i as Owner);

/**
 * A side's starting credits: the setup's, except a side alone on its team against a team of
 * several (three sides played as teams: side 1 against sides 0 and 2), which gets LONE_SIDE_CREDITS
 * times as much.
 */
function startCredits(credits: number, owner: Owner, teams: number[]): number {
  const mine = teams.filter(t => t === teams[owner]).length;
  const most = Math.max(...teams.map(t => teams.filter(u => u === t).length));
  return mine === 1 && most > 1 ? Math.round(credits * LONE_SIDE_CREDITS) : credits;
}

/**
 * The tick of a skirmish commander's first attack as the battle sets it up (createInitialState, the one
 * place it is read from there): the difficulty's, at the game size's pace and the rank's timing; on a
 * larger map later (aiScale.ts scaledFor); with characters on the side's character's clock (read from
 * the seed text, so nothing is stored). The commander reads it to tell its own clock from a hold (ai.ts).
 */
export function openingClock(s: GameState, owner: Owner): number {
  const setup = s.setup;
  if (!setup) return DIFFICULTIES[s.difficulty].firstAttack;
  const d = rankTiming(difficultyForPace(s.difficulty, setup.pace), setup.rank ?? null);
  if (setup.characters) return characterSpec(s, owner, scaledFor(s, d)).firstAttack;
  return (setup.size ?? 'standard') !== 'standard' ? scaledFor(s, d).firstAttack : d.firstAttack;
}

/** A computer commander's starting memory. The one place it is built, for skirmish and missions alike. */
export function newAiMemory(firstAttack: number): AiMemory {
  return { nextAttack: firstAttack, wave: 0, hurtTick: -9999, hurtX: 0, hurtY: 0, waveIds: [], wavePhase: 0, waveTick: 0, waveSize: 0, raidIds: [], raidTarget: 0, nextRaid: 0 };
}

export function createInitialState(id: string, name: string, opts: NewGameOptions): GameState {
  const seedText = opts.seed && opts.seed.trim() ? opts.seed.trim().slice(0, 64) : `${id}`;
  const rngSeed = seedFromString(seedText);
  // No setup: the original game, on the original map. With one: the setup's map type ('random'
  // drawn from the seed) from the skirmish generator, and the setup stored on the state.
  const setup = opts.setup ? normaliseSetup(opts.setup) : null;
  const mapType: MapType | null = setup ? (setup.map === 'random' ? randomMapType(rngSeed) : setup.map) : null;
  // Two sides (every setup before round 4, and every battle without a setup) take exactly the
  // original path. Three or four: a larger map with one start per side, and teams from teamsFor.
  const n = setup ? setup.sides : 2;
  // Round 5: a larger map when the setup asks for one; standard size takes exactly the old path.
  const size = setup?.size ?? 'standard';
  const map =
    setup?.custom
      ? toGenerated(setup.custom)
      : setup && mapType
      ? size !== 'standard'
        ? generateSkirmishMap(rngSeed, mapType, setup.ore, n, size)
        : n > 2
          ? generateSkirmishMap(rngSeed, mapType, setup.ore, n)
          : generateSkirmishMap(rngSeed, mapType, setup.ore)
      : generateMap(rngSeed);
  const credits = setup ? setup.credits : START_CREDITS;
  // Difficulty levels (2026-11-29): a rank sets the commander's play, its handicap or bonus and its timing.
  const rank = setup?.rank ?? null;
  const difficulty = rank ? RANKS[rank].play : opts.difficulty && opts.difficulty in DIFFICULTIES ? opts.difficulty : DEFAULT_DIFFICULTY;
  const d = setup ? rankTiming(difficultyForPace(difficulty, setup.pace), rank) : DIFFICULTIES[difficulty];
  // A rank's starting credits go to the computer sides only (side 0 is the player).
  // Brutal (round 9, 3.4) without its level (Grand War, a harness battle): Brutal's starting credits likewise.
  // An online battle's other people (opts.humans): only with a setup, never under the autopilot.
  const humans = setup && !opts.autopilot && Array.isArray(opts.humans)
    ? [...new Set(opts.humans)].filter(o => Number.isInteger(o) && o > 0 && o < n).sort((a, b) => a - b) as Owner[]
    : [];
  const rankCredits = (o: Owner, c: number): number =>
    humans.includes(o) ? c : rank && o !== 0 && RANKS[rank].startCredits !== 1 ? Math.round((c * RANKS[rank].startCredits) / 100) * 100 : !rank && o !== 0 && difficulty === 'brutal' ? brutalCredits(c) : c;
  const teams = setup && n > 2 ? (opts.teams !== undefined ? normaliseTeams(opts.teams, n) : teamsFor(n, setup.mode)) : [0, 1];

  const s: GameState = {
    version: 1,
    id,
    name: name || 'Battle',
    createdAt: opts.createdAt,
    seedText,
    rngSeed,
    difficulty,
    tick: 0,
    tiles: map.tiles,
    ore: map.ore,
    mapW: map.w,
    mapH: map.h,
    explored: '0'.repeat(map.w * map.h),
    units: [],
    buildings: [],
    players:
      n > 2
        ? sideList(n).map(o => newPlayer(o, rankCredits(o, startCredits(credits, o, teams)), setup?.factions?.[o]))
        : [newPlayer(0, credits, setup?.factions?.[0]), newPlayer(1, rankCredits(1, credits), setup?.factions?.[1])],
    teams,
    projectiles: [],
    effects: [],
    ai: n > 2 ? sideList(n).map(() => newAiMemory(d.firstAttack)) : [
      newAiMemory(d.firstAttack),
      newAiMemory(d.firstAttack),
    ],
    autopilot: !!opts.autopilot,
    nextId: 1,
    winner: null,
    log: [{ tick: 0, text: 'Battlefield control established. Build a Generator, then a Refinery.', tone: 'info' }],
    alarms: {},
  };
  if (humans.length) {
    s.humans = humans;
    s.exploredBy = sidesOf(s).map(o => (humans.includes(o) ? s.explored : null));
  }
  if (setup && mapType) {
    s.setup = setup;
    s.mapType = mapType;
    s.starts = map.starts.map(st => ({ ...st }));
    // Support powers come with their structures (SKIRMISH_POWERS); none stand yet.
    if (setup.tech === 'advanced') s.powers = sidesOf(s).map(() => ({}));
    // round5:D begin. Neutral sites (fireline-round5-design.md, workstream D): one call into sites.ts
    // when setup.sites is on, filling s.sites. Nothing else here changes.
    if (setup.sites) placeSites(s);
    // round5:D end.
    // fireline-maps-island-expanse.md: the Island map's Arsenal, whatever setup.sites says.
    placeArsenal(s);
    // round6:C begin. Generals: the doctrine Generals' perks (perks for side 0, sidePerks for the rest).
    if (setup.generals || setup.generalPicks?.some(g => g)) applyDoctrines(s, setup);
    // Doctrine Generals' command (fireline-heroes-design.md §5): each side's signature power, charging.
    if (setup.generalCommand) grantDoctrinePowers(s);
    // round6:C end.
    // Industry (2026-11-21): every side's opening fuel and alloys.
    startIndustry(s);
    // Advanced production (2026-11-22): every side's opening food and munitions.
    startProduction(s);
    // Production chains (2026-12-18): every side's opening rubber, rations and parts.
    startChains(s);
    // The first attack on the commander's own clock (openingClock: later on a larger map, on its
    // character's clock with characters).
    s.ai.forEach((mem, o) => {
      mem.nextAttack = openingClock(s, o as Owner);
    });
  }

  for (const owner of sidesOf(s)) {
    const st = map.starts[owner];
    // Survival (survival.ts): the enemy has no base; its waves come from the edges.
    if (owner !== 0 && s.setup?.survival) continue;
    addBuilding(s, owner, 'hq', st.x, st.y, -100);
    // Three riflemen beside the yard, on the side facing the middle of the map.
    const dir = frontDir(s, owner);
    for (let i = 0; i < 3; i++) {
      addUnit(s, owner, 'rifleman', st.x + 1.5 + dir * (i - 1) * 0.9, st.y + 1.5 - dir * 2.6);
    }
  }
  // Grand War (grand.ts): the Command Yards become cities, the towns are placed. A no-op without setup.grand.
  if (s.setup?.grand) {
    startGrand(s);
    startTrade(s);
  }
  // Survival (survival.ts): the waves' own clock and stream. A no-op without setup.survival.
  if (s.setup?.survival) startSurvival(s);
  updateExplored(s);
  // Battlefield events (2026-11-28, events.ts): the first one scheduled. Nothing without setup.events.
  startEvents(s);
  // round7:review begin. The after-action review: every new battle records its history (src/sim/history.ts).
  s.history = newHistory(s.players.length);
  // round7:review end.
  // Replays (replay.ts, 2026-12-10): the battle's start and, as it is played, its orders. Only when asked.
  if (opts.record) {
    const r = newReplay(s, id, name, s.difficulty, opts.createdAt, !!opts.autopilot);
    if (r) s.replay = r;
  }
  return s;
}

export function addBuilding(s: GameState, owner: Owner, kind: BuildingKind, x: number, y: number, placedAt = s.tick): Building {
  const aim = inwardDiagonal(s, owner);
  const b: Building = {
    id: s.nextId++,
    owner,
    kind,
    x,
    y,
    // round6:C begin. Generals: a doctrine's structure health (Hale), if it is applied where a structure is made.
    hp: buildingSpec(s, owner, kind).hp,
    // round6:C end.
    placedAt,
    repairing: false,
    rally: null,
    cooldown: 0,
    engage: 0,
    tx: aim.x,
    ty: aim.y,
  };
  // round7:fortification begin. Reinforced concrete: a new structure stands at its raised full health.
  // The era tree's structure health (eras.ts) likewise.
  if (s.players[owner]?.upgrades?.includes('concrete') || eraMul(s, owner, 'structureHp') !== 1) b.hp = structureMaxHp(s, b);
  // round7:fortification end.
  s.buildings.push(b);
  return b;
}

export function addUnit(s: GameState, owner: Owner, kind: UnitKind, x: number, y: number): Unit {
  // Facing the middle of the map: north for a base in the bottom half, south for one in the top.
  const fy = -frontDir(s, owner);
  const perks = perksFor(s, owner);
  const hpMul = perks ? perks.unitHpMul : 1;
  // Full health is stored on the unit whenever it differs from UNITS[kind].hp (an Armour perk, an
  // army's overlay), so maxHpOf needs no side.
  const hp0 = unitSpec(s, owner, kind).hp;
  const maxHp = hpMul !== 1 ? Math.max(1, Math.round(hp0 * hpMul)) : hp0 !== UNITS[kind].hp ? hp0 : 0;
  const u: Unit = {
    id: s.nextId++,
    owner,
    kind,
    x,
    y,
    hp: maxHp || hp0,
    fx: 0,
    fy,
    tx: 0,
    ty: fy,
    order: { type: 'idle' },
    engage: 0,
    path: [],
    pathGoal: -1,
    pathTick: -999,
    cooldown: 0,
    cargo: 0,
    stuck: 0,
    kills: 0,
    vet: 0,
    queue: [],
    stance: 'guard',
  };
  if (maxHp) u.maxHp = maxHp;
  s.units.push(u);
  return u;
}

/**
 * A unit's full health: perks, hero levels and an army's overlay move it from UNITS[kind].hp, and
 * whatever does so stores it on the unit as maxHp.
 */
export const maxHpOf = (u: Unit): number => u.maxHp ?? UNITS[u.kind].hp;

/**
 * The one copy an action makes. Everything the reducer can change is copied; `tiles` and `teams`
 * never change and are shared. Effects, projectiles and log entries are never edited after
 * creation, so copying their arrays is enough.
 */
/**
 * The ore left on the whole map (2026-11-27). The commanders asked for it on every decision, each by
 * summing every tile: on a Continental map 200,000 tiles, several times a tick, about a tenth of the
 * tick. The ore array is copied each tick (cloneState), so the sum is kept per array: worked out once
 * a tick and shared. The same number as the loop it replaces.
 */
const oreSums = new WeakMap<number[], { tick: number; n: number }>();
export function oreLeft(s: Pick<GameState, 'ore' | 'tick'>): number {
  // Keyed on the array and the tick: a batch of ticks (processAction with n) reuses one array, and the
  // commanders all decide before anything is mined in a tick, so within a tick the sum cannot change.
  const hit = oreSums.get(s.ore);
  if (hit && hit.tick === s.tick) return hit.n;
  let n = 0;
  for (const o of s.ore) n += o;
  oreSums.set(s.ore, { tick: s.tick, n });
  return n;
}

export function cloneState(s: GameState): GameState {
  return {
    ...s,
    ore: s.ore.slice(),
    // Queued orders are never edited in place (a popped one is copied), so the array copy is enough.
    units: s.units.map(u => {
      const c = { ...u, order: { ...u.order }, path: u.path.slice(), queue: u.queue.slice() };
      if (u.hero) c.hero = u.hero.active ? { ...u.hero, active: { ...u.hero.active } } : { ...u.hero };
      return c;
    }),
    // round7:structures: an upgrade under way and a Bunker's garrison copied too (cloneStructureFields).
    buildings: s.buildings.map(b => cloneStructureFields({ ...b, rally: b.rally ? { ...b.rally } : null })),
    players: s.players.map(p => ({
      ...p,
      queues: {
        building: p.queues.building.map(q => ({ ...q })),
        infantry: p.queues.infantry.map(q => ({ ...q })),
        vehicle: p.queues.vehicle.map(q => ({ ...q })),
        // A mission's players and saves not yet migrated may have no air queue: none is invented.
        ...(p.queues.air ? { air: p.queues.air.map(q => ({ ...q })) } : {}),
        ...(p.queues.naval ? { naval: p.queues.naval.map(q => ({ ...q })) } : {}),
      } as PlayerState['queues'],
      stats: { ...p.stats },
      ...(p.upgrades ? { upgrades: p.upgrades.slice() } : {}),
      ...(p.research ? { research: { ...p.research } } : {}),
      ...(p.doctrines ? { doctrines: { ...p.doctrines } } : {}),
      ...(p.loadouts ? { loadouts: { ...p.loadouts } } : {}),
    })),
    projectiles: s.projectiles.slice(),
    effects: s.effects.slice(),
    ai: s.ai.map(a => ({ ...a })),
    log: s.log.slice(),
    alarms: { ...s.alarms },
    ...(s.mission
      ? {
          mission: {
            ...s.mission,
            objectives: s.mission.objectives.map(o => ({ ...o })),
            bonus: s.mission.bonus.map(o => ({ ...o })),
            fired: s.mission.fired.slice(),
            ...(s.mission.fallen ? { fallen: { ...s.mission.fallen } } : {}),
          },
        }
      : {}),
    ...(s.powers ? { powers: s.powers.map(p => ({ ...p })) } : {}),
    ...(s.blackoutUntil ? { blackoutUntil: s.blackoutUntil.slice() } : {}),
    ...(s.recon ? { recon: s.recon.slice() } : {}),
    // Iron Domes: tuples never edited in place.
    ...(s.domes ? { domes: s.domes.slice() } : {}),
    // Armour Command (round 11): mines and wrecks copied one object deep (their progress changes in
    // place); smoke tuples are never edited in place.
    ...(s.mines ? { mines: s.mines.map(m => ({ ...m })) } : {}),
    ...(s.wrecks ? { wrecks: s.wrecks.map(w => ({ ...w })) } : {}),
    ...(s.smokes ? { smokes: s.smokes.slice() } : {}),
    // Naval Command (round 12): sea mines, one object deep (their clearing progress changes in place).
    ...(s.seaMines ? { seaMines: s.seaMines.map(m => ({ ...m })) } : {}),
    // round7:fortification: counter-battery reveals, tuples never edited in place.
    ...(s.reveals ? { reveals: s.reveals.slice() } : {}),
    // Double agent: debriefs, tuples never edited in place.
    ...(s.debriefs ? { debriefs: s.debriefs.slice() } : {}),
    // Prisoners (prisoners.ts): replaced whole, never edited in place.
    ...(s.prisoners ? { prisoners: s.prisoners.slice() } : {}),
    // The Commando's charges (commandos.ts): each replaced, never changed in place.
    ...(s.charges ? { charges: s.charges.slice() } : {}),
    // heroes:E3. The Engineer's rigs (engineers.ts): each replaced, never changed in place.
    ...(s.rigs ? { rigs: s.rigs.slice() } : {}),
    // Doctrine Generals (doctrine.ts): effects replaced whole; phantoms one object deep (their paths never edited in place).
    ...(s.doctrineFx ? { doctrineFx: s.doctrineFx.slice() } : {}),
    ...(s.phantoms ? { phantoms: s.phantoms.map(p => ({ ...p })) } : {}),
    // round5:D begin. Neutral sites: s.sites copied one object deep, only when present.
    ...(s.sites ? { sites: s.sites.map(x => ({ ...x })) } : {}),
    // round5:D end.
    // Battlefield events (events.ts): the live list copied, only when present.
    ...(s.events ? { events: cloneEvents(s.events) } : {}),
    // Round 6: squads copied one level deep (their member lists too), only when present. Perks, side
    // 0's and the others' alike, are replaced whole and never edited in place, so they are shared.
    ...(s.squads ? { squads: s.squads.map(q => ({ ...q, members: q.members.slice() })) } : {}),
    // round6:D begin. Formations and squads: anything else of D's that cloneState must copy.
    // round6:D end.
    // round7:review begin. The after-action review: the history, copied where the tick changes it.
    ...(s.history ? { history: cloneHistory(s.history) } : {}),
    // round7:review end.
    ...(s.planet
      ? {
          planet: {
            ...s.planet,
            ai: s.planet.ai.slice(),
            city: s.planet.city.map(c => [c[0], c[1]] as [number, string]),
            ...(s.planet.fallen ? { fallen: { ...s.planet.fallen } } : {}),
            ...(s.planet.perkPowers ? { perkPowers: s.planet.perkPowers.slice() } : {}),
          },
        }
      : {}),
  };
}

/**
 * A side's grid as its standing structures make it, a Spy's blackout aside: what a commander plans its
 * Generators by. Read through powerOf a blackout reads as no power at all, and a commander under one
 * built Generator after Generator (fireline-spies-design.md).
 */
export const gridOf = (s: GameState, owner: Owner) => powerOf(s, owner, true);

export function powerOf(s: GameState, owner: Owner, ignoreBlackout = false): { made: number; used: number; low: boolean } {
  let made = 0;
  let used = 0;
  const blackout = !ignoreBlackout && !!s.blackoutUntil && s.tick < (s.blackoutUntil[owner] ?? 0);
  for (const b of s.buildings) {
    if (b.owner !== owner) continue;
    const spec = buildingSpecOf(s, b);
    const p = spec.power;
    if (p > 0) made += Math.round(p * Math.max(0.5, b.hp / /* round7:fortification */ structureMaxHp(s, b)));
    else used -= p;
  }
  // A Spy on a Generator: the side's power has failed, whatever it has standing.
  if (blackout) return { made: 0, used, low: true };
  // The era tree (eras.ts): Power grid, Combined-cycle power, Smart grid and the paths that add to them.
  const em = eraMul(s, owner, 'power');
  if (em !== 1) made = Math.round(made * em);
  return { made, used, low: used > made };
}

export function hasBuilding(s: GameState, owner: Owner, kind: BuildingKind): boolean {
  return s.buildings.some(b => b.owner === owner && b.kind === kind);
}

/** Structures of a kind standing or, in a Grand War with construction, going up (construction.ts sites). */
export function countBuildings(s: GameState, owner: Owner, kind: BuildingKind): number {
  let n = 0;
  for (const b of s.buildings) if (b.owner === owner && b.kind === kind) n++;
  for (const b of s.grand?.builds ?? []) if (b.owner === owner && b.kind === kind) n++;
  return n;
}

/** True when every structure this needs is standing, and any research it needs is done. */
export function unlocked(s: GameState, owner: Owner, kind: BuildingKind | UnitKind): boolean {
  // High tiers: Battlefield Command and the Reactor Complex also need finished research.
  if (kind in BUILDINGS && researchShort(s, owner, kind as BuildingKind) > 0) return false;
  // Air Command (round 9): a kind gated behind one upgrade (Point Defence, and Air Command's).
  if (researchMissing(s, owner, kind)) return false;
  // Armour Command (round 11): the heaviest vehicles come only out of an Armour Works.
  if (worksOnly(s, kind) && !hasBuilding(s, owner, 'armourworks')) return false;
  // Naval Command (round 12): capital ships come only out of a Dry Dock.
  if (dockOnly(s, kind) && !hasBuilding(s, owner, 'drydock')) return false;
  return kindSpec(s, owner, kind).requires.every(r => hasBuilding(s, owner, r));
}

/**
 * The upgrade a side must have researched before it may build or train this kind in this battle, or
 * null (round 9). The spec's own `research` (Point Defence's doctrine, Air Command's new kinds), and in
 * a battle with Air Command the deeper gates on the older aircraft (AIR_COMMAND_GATES). Without Air
 * Command only Point Defence has one, as before.
 */
export function researchGateOf(s: GameState, kind: BuildingKind | UnitKind): UpgradeId | null {
  const own = kind in BUILDINGS ? BUILDINGS[kind as BuildingKind].research : UNITS[kind as UnitKind]?.research;
  if (own) return own;
  if (kind in UNITS && AIR_COMMAND_GATES[kind as UnitKind] && airCommandOn(s)) return AIR_COMMAND_GATES[kind as UnitKind]!;
  // Infantry Command (round 10): the Sapper, Vanguard and Sea Commando wait for its line.
  if (kind in UNITS && INFANTRY_COMMAND_GATES[kind as UnitKind] && infantryCommandOn(s)) return INFANTRY_COMMAND_GATES[kind as UnitKind]!;
  // Armour Command (round 11): the heavy line waits for research.
  if (kind in UNITS && ARMOUR_COMMAND_GATES[kind as UnitKind] && armourCommandOn(s)) return ARMOUR_COMMAND_GATES[kind as UnitKind]!;
  // Naval Command (round 12): the Submarine and the Battleship wait for research.
  if (kind in UNITS && NAVAL_COMMAND_GATES[kind as UnitKind] && navalCommandOn(s)) return NAVAL_COMMAND_GATES[kind as UnitKind]!;
  return null;
}

/** The upgrade this side still lacks for this kind (researchGateOf), or null when it has it or needs none. */
export function researchMissing(s: GameState, owner: Owner, kind: BuildingKind | UnitKind): UpgradeId | null {
  const gate = researchGateOf(s, kind);
  if (!gate) return null;
  return s.players[owner]?.upgrades?.includes(gate) ? null : gate;
}

/** High tiers: upgrades this side still has to finish before it may build this structure (0: none). */
export function researchShort(s: GameState, owner: Owner, kind: BuildingKind): number {
  const need = BUILDINGS[kind].researchNeeded;
  if (!need) return 0;
  return Math.max(0, need - (s.players[owner]?.upgrades?.length ?? 0));
}

/** High tiers (2026-11-28): a skirmish on advanced tech with setup.highTiers. Never a mission or a planet battle. */
export const highTiersOn = (s: GameState): boolean => !s.mission && !s.planet && s.setup?.tech === 'advanced' && s.setup.highTiers === true;

export function categoryOf(kind: BuildingKind | UnitKind): Category {
  if (kind in BUILDINGS) return 'building';
  return UNITS[kind as UnitKind].category;
}

/** The catalogue's cost (Meridian's). A side's own price is costFor. */
export function costOf(kind: BuildingKind | UnitKind): number {
  return kind in BUILDINGS ? BUILDINGS[kind as BuildingKind].cost : UNITS[kind as UnitKind].cost;
}

/**
 * What this side pays for it in credits in this battle: its army's price, less its Procurement
 * perk's share, less (industry on) the share paid in alloys and fuel (industry.ts, goodsFor).
 */
export function costFor(s: GameState, owner: Owner, kind: BuildingKind | UnitKind): number {
  return creditsPart(s, kind, fullCostFor(s, owner, kind));
}

/** Its whole price, in credits and goods together: costFor before industry takes its share. */
export function fullCostFor(s: GameState, owner: Owner, kind: BuildingKind | UnitKind): number {
  // round6:B begin. Heroes in free play: a skirmish hero's recruit price (B's constant) in place of the spec's.
  const base =
    heroesOn(s) && kind in UNITS && UNITS[kind as UnitKind].hero
      ? heroRecruitCost(kind as HeroKind, !!s.players[owner].heroFallen?.[kind as HeroKind])
      : kindSpec(s, owner, kind).cost;
  // round6:B end.
  const perks = perksFor(s, owner);
  // round6:C begin. Generals: a doctrine's price on some kinds alone (new optional Perks fields), folded into mul.
  const doctrine = s.players[owner]?.general ? doctrineCostMul(s, owner, kind) : 1;
  // The era tree (eras.ts): unit, infantry and structure prices; exactly 1 without it.
  // Production chains in a Grand War (chains.ts): the chain's structures cheaper; exactly 1 elsewhere.
  const mul = (perks ? perks.costMul : 1) * doctrine * eraCostMul(s, owner, kind) * chainCostMul(s, kind);
  // round6:C end.
  return mul === 1 ? base : Math.round(base * mul);
}

/** The catalogue's build time (Meridian's). A side's own is buildTicksFor. */
export function buildTicksOf(kind: BuildingKind | UnitKind): number {
  return kind in BUILDINGS ? BUILDINGS[kind as BuildingKind].buildTicks : UNITS[kind as UnitKind].buildTicks;
}

/** Ticks of work this side's queue needs to finish it: its army's build time. */
export function buildTicksFor(s: GameState, owner: Owner, kind: BuildingKind | UnitKind): number {
  // round6:B begin. Heroes in free play: a skirmish hero's training time (B's constant); a mission never trains one.
  if (heroesOn(s) && kind in UNITS && UNITS[kind as UnitKind].hero) return HERO_RECRUIT_TICKS[kind as HeroKind];
  // round6:B end.
  // Grand War, construction by workers: the Command Yard prepares only the materials; the rest is built on site.
  if (kind in BUILDINGS && constructionOn(s)) return prepTicks(kindSpec(s, owner, kind).buildTicks);
  // Armour Command (round 11): the Armour Works builds its own kinds faster (they come out of no other line).
  if (worksOnly(s, kind)) return Math.round(kindSpec(s, owner, kind).buildTicks * WORKS_BUILD);
  // Naval Command (round 12): the Dry Dock builds its own kinds faster.
  if (dockOnly(s, kind)) return Math.round(kindSpec(s, owner, kind).buildTicks * DOCK_BUILD);
  return kindSpec(s, owner, kind).buildTicks;
}

/**
 * The structure a queue's finished item comes out of (lowest id wins when there are several). One
 * stopped by a Spy is passed over while another is working; if all are stopped, the first is
 * returned and `sabotaged(s, b)` says so.
 */
export function producerFor(s: GameState, owner: Owner, category: Category): Building | undefined {
  const kind = PRODUCER[category];
  let found: Building | undefined;
  let working: Building | undefined;
  for (const b of s.buildings) {
    if (b.owner !== owner || (b.kind !== kind && ALSO_PRODUCES[b.kind] !== category)) continue;
    if (!found || b.id < found.id) found = b;
    if (!sabotaged(s, b) && (!working || b.id < working.id)) working = b;
  }
  return working ?? found;
}

/**
 * Production lines: every unit queue runs one line per structure that works it (a second Barracks
 * is a second infantry line, with its own MAX_QUEUE places), and each line's item comes out of its
 * own structure. Structures stay one at a time. The lines in order: working producers by id, then
 * any a Spy has stopped (their line holds; an item already finished there still comes out, as with
 * a single producer). With one producer this is exactly the single queue it always was.
 */
export function productionLines(s: GameState, owner: Owner, category: Category): Building[] {
  if (category === 'building') {
    const b = producerFor(s, owner, category);
    return b ? [b] : [];
  }
  const kind = PRODUCER[category];
  const all = s.buildings.filter(b => b.owner === owner && (b.kind === kind || ALSO_PRODUCES[b.kind] === category)).sort((a, b) => a.id - b.id);
  return [...all.filter(b => !sabotaged(s, b)), ...all.filter(b => sabotaged(s, b))];
}

/** How many lines this queue runs: one per producer standing (at least one), and one for structures. */
export function lineCount(s: GameState, owner: Owner, category: Category): number {
  if (category === 'building') return 1;
  const kind = PRODUCER[category];
  let n = 0;
  for (const b of s.buildings) if (b.owner === owner && (b.kind === kind || ALSO_PRODUCES[b.kind] === category)) n++;
  return Math.max(1, n);
}

/** Places in this queue: MAX_QUEUE a line (one for structures). */
export const queueCap = (s: GameState, owner: Owner, category: Category): number =>
  category === 'building' ? 1 : MAX_QUEUE * lineCount(s, owner, category);

/**
 * True when this side has something standing that works this queue: its PRODUCER, or a structure
 * that also does (ALSO_PRODUCES; round 5's Field Yard works Structures). Sabotaged or not. The
 * build window greys a list on this, never on PRODUCER alone.
 */
export const hasProducer = (s: GameState, owner: Owner, category: Category): boolean => !!producerFor(s, owner, category);

/** True while a Spy's sabotage keeps this producer idle. */
export const sabotaged = (s: GameState, b: Building): boolean => b.sabotagedUntil !== undefined && s.tick < b.sabotagedUntil;

/** A finished structure waiting to be placed, if any. */
export function readyStructure(s: GameState, owner: Owner): BuildingKind | null {
  const head = s.players[owner].queues.building[0];
  if (!head) return null;
  return head.progress >= buildTicksFor(s, owner, head.kind) ? (head.kind as BuildingKind) : null;
}

/** Every tile within sight of something side `owner` owns. */
export function visibility(s: GameState, owner: Owner): Uint8Array {
  const MW = s.mapW;
  const MH = s.mapH;
  const vis = new Uint8Array(MW * MH);
  const mark = (cx: number, cy: number, r: number) => {
    const r2 = r * r;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(MH - 1, Math.ceil(cy + r)); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(MW - 1, Math.ceil(cx + r)); x++) {
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r2) vis[y * MW + x] = 1;
      }
  };
  // Armour Command (round 11): a vehicle hull-down sees HULLDOWN_SIGHT further.
  const hull = !!s.setup?.armourCommand;
  // Naval Command (round 12): Fleet gunnery's ships see GUNNERY_SIGHT further.
  const fleet = !!s.setup?.navalCommand;
  for (const u of s.units) if (u.owner === owner) mark(u.x, u.y, unitSpecOf(s, u).sight + (hull && hullDown(s, u) ? HULLDOWN_SIGHT : 0) + (fleet && gunnerySight(s, u) ? GUNNERY_SIGHT : 0));
  // Recon sweeps show their area to the side that called them until they run out (side 0's carry no side).
  if (s.recon) for (const r of s.recon) if ((r[4] ?? 0) === owner && s.tick < r[3]) mark(r[0], r[1], r[2]);
  // round7:fortification: counter-battery reveals belong to the side that traced the battery.
  if (s.reveals) for (const r of s.reveals) if (r[4] === owner && s.tick < r[3]) mark(r[0], r[1], r[2]);
  for (const b of s.buildings)
    if (b.owner === owner) {
      const spec = buildingSpecOf(s, b);
      mark(b.x + spec.w / 2, b.y + spec.h / 2, spec.sight + Math.max(spec.w, spec.h) / 2);
    }
  // round5:D begin. A Comms Relay this side holds reveals its area (one loop calling mark).
  if (s.sites) for (const c of relaysOf(s, owner)) mark(c.x, c.y, RELAY_RADIUS);
  // round5:D end.
  // round7:structures begin. A working Intelligence Centre reveals enemy structures within its reach.
  if (s.setup?.strategicBuildings) markIntel(s, owner, k => (vis[k] = 1));
  // Spies: the ground round each structure this side has a listening post in.
  markBugs(s, owner, mark);
  // Double agent: what captured Spies gave up of their side's next attack wave.
  markDebriefs(s, owner, mark);
  // round7:structures end.
  return vis;
}

/**
 * Every tile within sight of `owner` or any ally: what a side sees, since allies share their sight.
 * With no ally (every two-sided battle) this is exactly visibility(s, owner).
 */
export function teamVisibility(s: GameState, owner: Owner): Uint8Array {
  const vis = visibility(s, owner);
  for (const o of sidesOf(s)) {
    if (o === owner || !isAlly(s, owner, o)) continue;
    const more = visibility(s, o);
    for (let k = 0; k < vis.length; k++) vis[k] |= more[k];
  }
  return vis;
}

/**
 * Folds what side 0 (with its allies) can currently see into the explored map, and in an online battle
 * what each other side a person plays sees into its own (`exploredBy`).
 */
export function updateExplored(s: GameState): void {
  const e = foldExplored(s.explored, teamVisibility(s, 0));
  if (e !== null) s.explored = e;
  if (!s.humans?.length || !s.exploredBy) return;
  let next: (string | null)[] | null = null;
  for (const o of s.humans) {
    const was = s.exploredBy[o];
    if (typeof was !== 'string') continue;
    const now = foldExplored(was, teamVisibility(s, o));
    if (now === null) continue;
    next ??= s.exploredBy.slice();
    next[o] = now;
  }
  if (next) s.exploredBy = next;
}

/** An explored map with what is visible folded in, or null when nothing new was seen (the common case). */
function foldExplored(e: string, vis: Uint8Array): string | null {
  let k = 0;
  for (; k < vis.length; k++) if (vis[k] && e.charCodeAt(k) === 48) break;
  if (k === vis.length) return null;
  const chars = e.split('');
  for (; k < chars.length; k++) if (vis[k]) chars[k] = '1';
  return chars.join('');
}

/**
 * The ground a side has ever seen: side 0's `explored`, or a side's own in an online battle. A computer
 * side sees the whole map (a stated rule), so it has none: null.
 */
export function exploredOf(s: GameState, owner: Owner): string | null {
  if (owner === 0) return s.explored;
  const e = s.exploredBy?.[owner];
  return typeof e === 'string' ? e : null;
}

export function log(s: GameState, text: string, tone: 'info' | 'good' | 'bad' = 'info'): void {
  s.log.push({ tick: s.tick, text, tone });
  if (s.log.length > 40) s.log.splice(0, s.log.length - 40);
}

/**
 * A message for one side: side 0's log as always, and in an online battle the log of another side a
 * person plays, marked `to` (seatView shows each seat only its own). Nobody reads a computer side's
 * messages, so for one it is nothing, exactly as the `if (owner === 0) log(...)` it replaces.
 */
export function tell(s: GameState, owner: Owner, text: string, tone: 'info' | 'good' | 'bad' = 'info'): void {
  if (owner === 0) return log(s, text, tone);
  if (!s.humans?.includes(owner)) return;
  s.log.push({ tick: s.tick, text, tone, to: owner });
  if (s.log.length > 40) s.log.splice(0, s.log.length - 40);
}

/** `alarm` for one side, as `tell` is `log` for one side; another side's keys are its own. */
export function alarmTo(s: GameState, owner: Owner, key: string, text: string, gap: number, tone: 'info' | 'good' | 'bad' = 'bad'): void {
  if (owner === 0) return alarm(s, key, text, gap, tone);
  if (!s.humans?.includes(owner)) return;
  const k = `${owner}:${key}`;
  const last = s.alarms[k] ?? -Infinity;
  if (s.tick - last < gap) return;
  s.alarms[k] = s.tick;
  tell(s, owner, text, tone);
}

/** Logs at most once per `gap` ticks for a given key. */
export function alarm(s: GameState, key: string, text: string, gap: number, tone: 'info' | 'good' | 'bad' = 'bad'): void {
  const last = s.alarms[key] ?? -Infinity;
  if (s.tick - last < gap) return;
  s.alarms[key] = s.tick;
  log(s, text, tone);
}

/**
 * A save from an older build is passed through this before use. Anything that does not look like
 * a battle is refused rather than crashing the reducer. Saves from before veterancy, waypoint
 * queues and stances get those fields filled with their defaults (rookie, empty queue, guard), so
 * a battle in progress keeps loading. Returns a new object; the input is not modified.
 */
/** The Ace's hero fields from a save (ace.ts), each kept only when sound; `out` is the hero being rebuilt. */
function migrateAceHero(h: Partial<HeroState>, out: HeroState): void {
  const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
  if (whole(h.marks, 1, ACE_MARKS_MAX)) out.marks = h.marks;
  if (h.painted === true) out.painted = true;
  if (whole(h.repaint, 0, ACE_REPAINT_TICKS - 1)) out.repaint = h.repaint;
  if (Array.isArray(h.hits) && h.hits.length > 0 && h.hits.length < ACE_GIVEAWAY_HITS && h.hits.every(x => whole(x, 0, Number.MAX_SAFE_INTEGER)) && !out.painted) out.hits = h.hits.slice();
  if (whole(h.shown, 0, Number.MAX_SAFE_INTEGER)) out.shown = h.shown;
  // A2 (ace.ts): on foot, with her remount and capture counts; her tank's fields go with the tank.
  if (h.afoot === true) {
    out.afoot = true;
    delete out.active;
    delete out.painted;
    delete out.repaint;
    delete out.hits;
    delete out.shown;
    if (whole(h.remount, 1, ACE_REMOUNT_TICKS - 1)) out.remount = h.remount;
    if (whole(h.caught, 1, ACE_CAPTURE_TICKS - 1)) out.caught = h.caught;
  } else if (typeof h.wheel === 'string' && ACE_WHEEL_KINDS.includes(h.wheel)) {
    // A6: at the wheel of one of her side's tanks, counting toward her prototype at home.
    out.wheel = h.wheel;
    if (whole(h.remount, 1, ACE_REMOUNT_TICKS - 1)) out.remount = h.remount;
  }
  // A4: rivals sensed, a grudge, Major Kessel.
  if (Array.isArray(h.sensed) && h.sensed.length > 0 && h.sensed.length <= 8 && h.sensed.every(x => whole(x, 1, Number.MAX_SAFE_INTEGER))) out.sensed = h.sensed.slice();
  if (whole(h.grudge, 1, Number.MAX_SAFE_INTEGER)) out.grudge = h.grudge;
  if (h.nemesis === 'kessel') out.nemesis = 'kessel';
  // A5: a ram pending or spent, the last stand spent or under way (in her tank only).
  if (!out.afoot) {
    if (whole(h.ram, 1, Number.MAX_SAFE_INTEGER)) out.ram = h.ram;
    if (h.rammed === true) out.rammed = true;
    if (h.stood === true) out.stood = true;
    if (out.stood && whole(h.stand, 0, Number.MAX_SAFE_INTEGER)) out.stand = h.stand;
  }
}

export function migrateState(raw: unknown): GameState | null {
  // A vast battle's save has its per-tile fields packed (pack.ts): unpacked before anything reads them.
  const s = unpackState(raw) as Partial<GameState> | null;
  if (!s || typeof s !== 'object' || s.version !== 1) return null;
  if (typeof s.tiles !== 'string' || !Array.isArray(s.ore) || typeof s.explored !== 'string') return null;
  if (!Array.isArray(s.units) || !Array.isArray(s.buildings) || !Array.isArray(s.players)) return null;
  if (!Array.isArray(s.projectiles) || !Array.isArray(s.effects) || !Array.isArray(s.ai)) return null;
  const units = s.units.map(raw => {
    const u = raw as Partial<Unit> & Unit;
    const kills = Number.isFinite(u.kills) ? u.kills : 0;
    const vet = u.vet === 0 || u.vet === 1 || u.vet === 2 ? u.vet : vetFor(kills);
    const queue = Array.isArray(u.queue)
      ? u.queue.filter(o => o && (o.type === 'move' || o.type === 'attackMove' || o.type === 'attack')).slice(0, ORDER_QUEUE_MAX)
      : [];
    const stance: Stance = u.stance === 'aggressive' || u.stance === 'hold' ? u.stance : 'guard';
    const out: Unit = { ...u, kills, vet, queue, stance };
    if (u.hero !== undefined) {
      const h = u.hero as Partial<HeroState> | null;
      if (!h || typeof h !== 'object' || !UNITS[u.kind]?.hero) delete out.hero;
      else {
        const xp = Number.isFinite(h.xp) && h.xp! > 0 ? h.xp! : 0;
        const abilityCd = Number.isFinite(h.abilityCd) && h.abilityCd! > 0 ? Math.round(h.abilityCd!) : 0;
        const act = migrateActive(h.active);
        // A charge being planted, or a vehicle being taken (C4), only on the Commando (commandos.ts, C1).
        // heroes:E3. Rigging and defusing a rig only on the Engineer (engineers.ts).
        const active = ((act?.kind === 'plant' || act?.kind === 'hijack' || act?.kind === 'snatch' || act?.kind === 'carry') && u.kind !== 'commando') || ((act?.kind === 'rig' || act?.kind === 'unrig' || act?.kind === 'reverse') && u.kind !== 'engineer') ? undefined : act;
        out.hero = { level: heroLevelFor(xp), xp, abilityCd, ...(active ? { active } : {}) };
        // Hero talents kept when sound ('a', 'b' or '-' per tier, at least one chosen); once dropped here, a reload lost them.
        if (typeof h.talents === 'string' && /^[ab-]{1,2}$/.test(h.talents) && /[ab]/.test(h.talents)) out.hero.talents = h.talents;
        // The Ace's kill marks, colours, repaint, recent hits and give-away (ace.ts): kept only when sound, on the Ace.
        if (u.kind === 'ace') migrateAceHero(h, out.hero);
        // The Commando's satchels (commandos.ts, C1): a whole number below the most he can carry, else full.
        // heroes:E4. The Engineer's sandbag line: kept only when sound, on the Engineer.
        if (u.kind === 'engineer') {
          const w = h.works as Partial<NonNullable<HeroState['works']>> | undefined;
          const whole = (v: unknown, lo = 0): v is number => Number.isInteger(v) && (v as number) >= lo;
          if (w && typeof w === 'object' && whole(w.x) && whole(w.y) && (w.v === 0 || w.v === 1) && whole(w.i) && w.i < FIELDWORKS_LENGTH && whole(w.n) && Number.isFinite(w.sx) && Number.isFinite(w.sy))
            out.hero.works = { x: w.x, y: w.y, v: w.v, i: w.i, n: w.n, sx: w.sx!, sy: w.sy! };
        }
        if (u.kind === 'commando' && Number.isInteger(h.satchels) && h.satchels! >= 0 && h.satchels! < COMMANDO_SATCHELS + 1) out.hero.satchels = h.satchels;
        // heroes:C3. The Commando's beam ([x, y, tick begun, health]) and Paint's cooldown, kept only when sound.
        if (u.kind === 'commando') {
          const p = h.paint as unknown;
          if (Array.isArray(p) && p.length === 4 && p.every(Number.isFinite) && Number.isInteger(p[2]) && p[2] >= 0 && p[3] > 0 && p[0] >= 0 && p[1] >= 0) out.hero.paint = [p[0], p[1], p[2], p[3]];
          if (Number.isInteger(h.paintCd) && h.paintCd! > 0 && h.paintCd! <= PAINT_COOLDOWN) out.hero.paintCd = h.paintCd;
        }
      }
    }
    if (u.dread !== undefined && !(Number.isInteger(u.dread) && u.dread >= 0)) delete out.dread;
    // Stunned by the Ace's ram (ace.ts, A5): a whole tick, else dropped.
    if (u.stun !== undefined && !(Number.isInteger(u.stun) && u.stun >= 0)) delete out.stun;
    if (u.maxHp !== undefined && !(Number.isFinite(u.maxHp) && u.maxHp > 0)) delete out.maxHp;
    if (u.core !== undefined && !(Number.isInteger(u.core) && u.core >= 0)) delete out.core;
    if (u.fromArsenal !== undefined && u.fromArsenal !== true) delete out.fromArsenal;
    if (u.blown !== undefined && !(u.kind === 'spy' && Number.isInteger(u.blown) && u.blown >= 0)) delete out.blown;
    // The Engineer's sweep (fireline-heroes-design.md E2): only on the Engineer hero, as a whole tick.
    if (u.sweep !== undefined && !(u.kind === 'engineer' && out.hero && Number.isInteger(u.sweep) && u.sweep >= 0)) delete out.sweep;
    // His search for rigs (heroes:E3, RIG_SEARCH_TICKS): likewise.
    if (u.search !== undefined && !(u.kind === 'engineer' && out.hero && Number.isInteger(u.search) && u.search >= 0)) delete out.search;
    // heroes:C4. The Commando inside a hijacked vehicle: a sound Commando hero of the vehicle's side, at rest.
    if (u.crewOf !== undefined) {
      const c = u.crewOf as Partial<Unit> | null;
      const sound =
        !!c && typeof c === 'object' && c.kind === 'commando' && c.owner === u.owner && Number.isInteger(c.id) && c.id !== u.id && Number.isFinite(c.hp) && c.hp! > 0 &&
        !!c.hero && typeof c.hero === 'object' && Number.isFinite(c.hero.xp) && Number.isInteger(c.hero.level) && UNITS[u.kind]?.category === 'vehicle';
      if (!sound) delete out.crewOf;
      else {
        const { active: _a, ...hero } = c.hero as HeroState;
        out.crewOf = { ...(c as Unit), hero: { ...hero, abilityCd: Number.isFinite(hero.abilityCd) && hero.abilityCd > 0 ? Math.round(hero.abilityCd) : 0 }, order: { type: 'idle' }, path: [], pathGoal: -1, queue: [], engage: 0 };
      }
    }
    // heroes:C2/E4/C5. A job at a point (bridges.ts): kept only whole and sound, with the move order it rides on.
    if (u.task !== undefined && !soundTask(out)) delete out.task;
    // Prisoners (prisoners.ts): `taken` lives only within the tick that takes him; never kept.
    if (u.taken !== undefined) delete out.taken;
    return out;
  });
  // Sides: saves from before 3 and 4 sides have two players, no teams and a 64 by 64 map.
  const n = s.players.length;
  if (n < 2 || n > MAX_SIDES) return null;
  const mapW = Number.isInteger(s.mapW) && s.mapW! > 0 ? s.mapW! : MAP_W;
  const mapH = Number.isInteger(s.mapH) && s.mapH! > 0 ? s.mapH! : MAP_H;
  if (s.tiles.length !== mapW * mapH || s.ore.length !== mapW * mapH || s.explored.length !== mapW * mapH) return null;
  const ai = s.ai.slice(0, n);
  for (let i = ai.length; i < n; i++) ai.push(newAiMemory(DIFFICULTIES[DEFAULT_DIFFICULTY].firstAttack));
  const out: GameState = { ...(s as GameState), units, mapW, mapH, teams: normaliseTeams(s.teams, n), ai };
  // heroes:C6. A captive is held only by a Commando carrying him; anything else lets him go.
  if (units.some(u => u.heldBy !== undefined)) {
    const carrying = new Map(units.filter(u => u.kind === 'commando' && u.hero?.active?.kind === 'carry').map(u => [u.id, (u.hero!.active as { target: number }).target]));
    for (const u of units) if (u.heldBy !== undefined && carrying.get(u.heldBy) !== u.id) delete u.heldBy;
  }
  // Online seats: kept only when every one is a side of this battle other than 0 with an explored map of
  // the right size; anything else is dropped whole, and the computer plays those sides again.
  if ('humans' in out || 'exploredBy' in out) {
    const h = out.humans;
    const e = out.exploredBy;
    const sound =
      Array.isArray(h) && h.length > 0 && Array.isArray(e) && e.length === n &&
      h.every((o, i) => Number.isInteger(o) && o > 0 && o < n && (i === 0 || o > h[i - 1]) && typeof e[o] === 'string' && e[o]!.length === mapW * mapH && /^[01]*$/.test(e[o]!));
    if (!sound) {
      delete out.humans;
      delete out.exploredBy;
    }
  }
  // A skirmish setup: repaired or dropped, never trusted blind. A save without a setup plays as it
  // always did (LEGACY_SETUP). Normalised before migrateAir, which reads the research mode from it.
  if (s.setup !== undefined) {
    if (s.setup && typeof s.setup === 'object') out.setup = normaliseSetup(s.setup, LEGACY_SETUP);
    else delete out.setup;
  }
  migrateAir(out);
  // Paced research (round 6): the commander's saving target is kept only in a paced battle, and
  // (round 9, aiAir.ts saveResearch) with the sharper commander, where Normal and Hard save for unpaced research.
  const paced = pacedResearch(out) || sharpOn(out);
  out.ai = out.ai.map(m => {
    if (!m || typeof m !== 'object' || !('researchFor' in m)) return m;
    if (paced && Number.isFinite(m.researchFor) && m.researchFor! > 0) return m;
    const { researchFor: _drop, ...rest } = m;
    return rest as AiMemory;
  });
  migrateNaval(out);
  // Grand War: the town a wave is taking, kept only as a whole id in a Grand War battle.
  out.ai = out.ai.map(m => {
    if (!m || typeof m !== 'object' || !('grandTown' in m)) return m;
    if (out.setup?.grand && Number.isInteger(m.grandTown)) return m;
    const { grandTown: _drop, ...rest } = m;
    return rest as AiMemory;
  });
  if (s.powers !== undefined) {
    if (Array.isArray(s.powers)) {
      out.powers = sidesOf(out).map(o => (s.powers![o] && typeof s.powers![o] === 'object' ? { ...s.powers![o] } : {}));
    } else delete out.powers;
  }
  // Iron Domes: kept when well formed, for a side in this battle.
  if (s.domes !== undefined) {
    const ok = (d: unknown): d is [number, number, number, number, number, number] =>
      Array.isArray(d) && d.length === 6 && d.every(v => Number.isFinite(v)) && Number.isInteger(d[4]) && d[4] >= 0 && d[4] < n;
    const list = Array.isArray(s.domes) ? s.domes.filter(ok).map(d => d.slice() as [number, number, number, number, number, number]) : [];
    if (list.length) out.domes = list;
    else delete out.domes;
  }
  if (s.blackoutUntil !== undefined) {
    if (Array.isArray(s.blackoutUntil)) out.blackoutUntil = sidesOf(out).map(o => (Number.isFinite(s.blackoutUntil![o]) ? s.blackoutUntil![o] : 0));
    else delete out.blackoutUntil;
  }
  // Its map type and its start sites: repaired or dropped, never trusted blind.
  if (s.mapType !== undefined && !MAP_TYPES.includes(s.mapType)) delete out.mapType;
  if (s.starts !== undefined) {
    const okSite = (p: unknown) =>
      !!p && typeof p === 'object' && Number.isInteger((p as { x: number }).x) && Number.isInteger((p as { y: number }).y);
    if (Array.isArray(s.starts) && s.starts.length === n && s.starts.every(okSite)) out.starts = s.starts.map(p => ({ ...p }));
    else delete out.starts;
  }
  // round5:D begin. Neutral sites: s.sites repaired or dropped, never trusted blind.
  // Battlefield events (2026-11-28): kept only with events on, every field checked (events.ts).
  if (s.events !== undefined) {
    const ev = migrateEvents(s.events, out);
    if (ev) out.events = ev;
    else delete out.events;
  }
  if (s.sites !== undefined) {
    const sites = migrateSites(s.sites, out);
    if (sites) out.sites = sites;
    else delete out.sites;
  }
  // round5:D end.
  // Grand War: the dominion clock and each city's population, kept only in a Grand War battle.
  if ('grand' in out) {
    const g = migrateGrand(out.grand, out);
    if (g) {
      out.grand = g;
      migrateDiplomacy(out);
      migrateTrade(out);
      migrateConstruction(out);
    } else delete out.grand;
  }
  for (const b of out.buildings) {
    if (b.pop === undefined) continue;
    if (!out.setup?.grand || (b.kind !== 'hq' && b.kind !== 'fieldyard') || !Number.isInteger(b.pop) || b.pop < 0 || b.pop > 1000) delete b.pop;
  }
  // Hold victory (2026-11-27): one whole number of points per side, kept only with hold victory on.
  if ('holdScore' in out) {
    const hs = out.holdScore as unknown;
    const good = out.setup?.victory === 'hold' && Array.isArray(hs) && hs.length === out.players.length && hs.every(v => Number.isInteger(v) && v >= 0 && v < 1e7);
    if (!good) delete out.holdScore;
  }
  // Round 6: a side's army, its perks, and squads, repaired or dropped, never trusted blind.
  migrateRound6(s, out);
  // round7:fortification begin. Counter-battery reveals and the commander's shelling counts.
  migrateFortification(out);
  migrateDebriefs(out);
  // heroes:G0.5. Prisoners (prisoners.ts), kept only when well formed.
  migratePrisoners(out);
  // heroes:ransom. Ransom offers (ransom.ts), after the prisoners they name.
  migrateRansoms(out);
  // The Ace's platoon (ace.ts, A3): a mark kept only on a tank of a standing Ace's side.
  migratePlatoons(out);
  // round7:fortification end.
  // The Commando's remote charges (commandos.ts, C1), and an older save's fuse turned into one.
  migrateCharges(out);
  // heroes:E3. The Engineer's rigs (engineers.ts), kept only when well formed.
  migrateRigs(out);
  // heroes:E5. Reverse engineering: where a structure was taken from, and what a side has learned.
  migrateReversed(out);
  // heroes:C2. Blown bridges (bridges.ts).
  migrateBrokenBridges(out);
  // heroes:C5. Tripwires (commandos.ts).
  migrateTraps(out);
  // Only two sides may fall back on the original start sites.
  if (n > 2 && !out.starts) return null;
  // A campaign battle: its mission must at least have its objective lists, or it is not trusted.
  if (s.mission !== undefined && s.mission !== null) {
    const m = s.mission as Partial<MissionRuntime>;
    if (typeof m !== 'object' || !Array.isArray(m.objectives) || !Array.isArray(m.bonus)) return null;
    out.mission = {
      ...(m as MissionRuntime),
      fired: Array.isArray(m.fired) ? m.fired.filter(n => Number.isInteger(n)) : [],
      timeLimit: Number.isFinite(m.timeLimit) ? m.timeLimit! : null,
      result: m.result === 'won' || m.result === 'lost' ? m.result : null,
    };
    // Major Kessel (ace.ts, A4): kept only when sound.
    migrateKessel(out.mission);
    // Spies: copied plans, kept only as real, non-hero kinds.
    if (m.stolen !== undefined) {
      const stolen = Array.isArray(m.stolen) ? m.stolen.filter(k => typeof k === 'string' && k in UNITS && !UNITS[k].hero) : [];
      if (stolen.length) out.mission.stolen = [...new Set(stolen)];
      else delete out.mission.stolen;
    }
  }
  // round7:review begin. The after-action review: a history kept only when well formed, else dropped.
  // A save from before it has none and is not given one: it plays on exactly as it did.
  if (s.history !== undefined) {
    const h = migrateHistory(s.history, n);
    if (h) out.history = h;
    else delete out.history;
  }
  // round7:review end.
  // A planet battle: kept only when well formed, else dropped (the battle then plays as a skirmish).
  if (s.planet !== undefined) {
    const p = migratePlanetBattle(s.planet, n);
    if (p) out.planet = p;
    else delete out.planet;
  }
  // Industry (2026-11-21): each side's fuel and alloys kept only with industry on, and only as
  // whole numbers of at least nought; a store and a queue item without industry lose them.
  migrateIndustry(out);
  // round7:structures begin. Levels, upgrades, garrisons, disguises and captures kept only where they may be.
  migrateStructures(out);
  // round7:structures end.
  // Infantry Command (round 10): suppression and stillness kept only where they may be; without the
  // toggle the School's kinds, the School and the Rangers are dropped.
  migrateInfantry(out, INFANTRY_COMMAND_KINDS);
  // Armour Command (round 11): mines, wrecks, smoke, stillness, passengers and side skirts kept only
  // where they may be; without the toggle its kinds, the Works and the Smoke screen are dropped.
  migrateArmour(out, ARMOUR_COMMAND_KINDS);
  // Naval Command (round 12): sea mines, Minesweepers' loads and ships' hit stamps kept only where they
  // may be; without the toggle its kinds, the Dry Dock, the Coastal Gun and Shore bombardment are dropped.
  migrateNavalCommand(out, NAVAL_COMMAND_KINDS);
  return out;
}

/**
 * A hero's ability in progress, from a save: Overdrive with a whole tick, a capture with a structure
 * id, a progress from 0 to 1 and (fireline-heroes-design.md G0.1) the health it began at. Junk: none.
 */
function migrateActive(a: unknown): HeroState['active'] {
  if (!a || typeof a !== 'object') return undefined;
  const v = a as Record<string, unknown>;
  if (v.kind === 'overdrive') return Number.isFinite(v.until) ? { kind: 'overdrive', until: v.until as number } : undefined;
  // The Commando planting (commandos.ts, C1): a structure id, progress 0 to 1 and the health he began at.
  if (v.kind === 'plant')
    return Number.isInteger(v.target) && Number.isFinite(v.progress) && (v.progress as number) >= 0 && (v.progress as number) < 1 && Number.isFinite(v.hp) && (v.hp as number) > 0
      ? { kind: 'plant', target: v.target as number, progress: v.progress as number, hp: v.hp as number }
      : undefined;
  // heroes:E3. The Engineer rigging or defusing a rig (engineers.ts): the same shape as a plant.
  if (v.kind === 'rig' || v.kind === 'unrig' || v.kind === 'reverse')
    return Number.isInteger(v.target) && Number.isFinite(v.progress) && (v.progress as number) >= 0 && (v.progress as number) < 1 && Number.isFinite(v.hp) && (v.hp as number) > 0
      ? { kind: v.kind, target: v.target as number, progress: v.progress as number, hp: v.hp as number }
      : undefined;
  // heroes:C6. The Commando snatching (whole ticks below SNATCH_TICKS) or carrying a man, and his health.
  if (v.kind === 'snatch' || v.kind === 'carry') {
    const ok = Number.isInteger(v.target) && Number.isInteger(v.progress) && (v.progress as number) >= 0 && (v.kind === 'carry' || (v.progress as number) < SNATCH_TICKS) && Number.isFinite(v.hp) && (v.hp as number) > 0;
    return ok ? { kind: v.kind, target: v.target as number, progress: v.progress as number, hp: v.hp as number } : undefined;
  }
  // heroes:C4. The Commando getting into a vehicle: whole ticks below the need, a place and his health.
  if (v.kind === 'hijack') {
    const whole = (n: unknown) => Number.isInteger(n) && (n as number) >= 0;
    return whole(v.target) && whole(v.progress) && whole(v.need) && (v.progress as number) < (v.need as number) && Number.isFinite(v.hp) && (v.hp as number) > 0 && Number.isFinite(v.x) && Number.isFinite(v.y)
      ? { kind: 'hijack', target: v.target as number, progress: v.progress as number, need: v.need as number, hp: v.hp as number, x: v.x as number, y: v.y as number }
      : undefined;
  }
  if (v.kind !== 'capture' || !Number.isInteger(v.target) || !Number.isFinite(v.progress) || (v.progress as number) < 0 || (v.progress as number) > 1) return undefined;
  const hp = Number.isFinite(v.hp) && (v.hp as number) > 0 ? { hp: v.hp as number } : {};
  return { kind: 'capture', target: v.target as number, progress: v.progress as number, ...hp };
}

function migrateIndustry(out: GameState): void {
  const on = industryOn(out);
  const clean = (v: unknown): number => (Number.isFinite(v) && (v as number) > 0 ? Math.floor(v as number) : 0);
  out.players = out.players.map(p => {
    if (!p || typeof p !== 'object') return p;
    const { fuel, alloys, ...rest } = p;
    const q = rest.queues;
    if (q && typeof q === 'object')
      for (const cat of Object.keys(q) as (keyof typeof q)[])
        if (Array.isArray(q[cat]))
          q[cat] = q[cat].map(it => {
            if (!it || typeof it !== 'object' || (!('alloys' in it) && !('fuel' in it) && !('food' in it) && !('parts' in it))) return it;
            const { alloys: a, fuel: f, food: fd, parts: pt, ...item } = it;
            if (on && clean(a)) (item as QueueItem).alloys = clean(a);
            if (on && clean(f)) (item as QueueItem).fuel = clean(f);
            // Advanced production's food on an infantryman (read directly: the setup says whether it is on).
            if (on && out.setup?.production === true && out.setup.territory === true && out.setup.supply === true && clean(fd)) (item as QueueItem).food = clean(fd);
            // Production chains' parts on a vehicle, ship or aircraft (likewise read directly).
            if (on && out.setup?.production === true && out.setup.territory === true && out.setup.supply === true && out.setup.chains === true && clean(pt)) (item as QueueItem).parts = clean(pt);
            return item as QueueItem;
          });
    if (!on) return rest as PlayerState;
    return { ...rest, fuel: clean(fuel), alloys: clean(alloys) } as PlayerState;
  });
  // Advanced production: food and munitions, hungry Quarters and trucks' errands, kept only with it on.
  const prod = productionOn(out);
  out.players = out.players.map(p => {
    if (!p || typeof p !== 'object') return p;
    const { food, munitions, projects, project, upkeepShort, rubber, rations, parts, partsShort, repairWear, ...rest } = p;
    if (!prod) return rest as PlayerState;
    // Production chains (2026-12-18): rubber, rations and parts, kept only with chains on.
    const chained = out.setup?.chains === true ? { rubber: clean(rubber), rations: clean(rations), parts: clean(parts), ...(partsShort === true ? { partsShort: true as const } : {}), ...(clean(repairWear) > 0 ? { repairWear: Math.min(clean(repairWear), 2 * REPAIR_WEAR_SCALE - 1) } : {}) } : {};
    // Army upkeep (2026-11-27): the minutes short, kept only with upkeep on and when well formed.
    const sh = upkeepShort as { food?: unknown; fuel?: unknown } | undefined;
    const shortKept =
      out.setup?.upkeep === true && sh && typeof sh === 'object' && (clean(sh.food) > 0 || clean(sh.fuel) > 0) ? { upkeepShort: { food: clean(sh.food), fuel: clean(sh.fuel) } } : {};
    const done = Array.isArray(projects) ? [...new Set(projects.filter(id => id in PROJECTS))] : [];
    const running =
      project && typeof project === 'object' && project.id in PROJECTS && !done.includes(project.id) && Number.isFinite(project.progress)
        ? { id: project.id, progress: Math.max(0, Math.min(PROJECTS[project.id].ticks, project.progress)) }
        : null;
    return {
      ...rest,
      food: clean(food),
      munitions: clean(munitions),
      ...chained,
      ...(done.length ? { projects: done } : {}),
      ...(running ? { project: running } : {}),
      ...shortKept,
    } as PlayerState;
  });
  out.units = out.units.map(u => {
    if (!u || typeof u !== 'object' || !('truck' in u)) return u;
    const { truck, ...rest } = u;
    const t = truck as Unit['truck'];
    const ok = prod && u.kind === 'supplytruck' && !!t && typeof t === 'object' && [t.site, t.hub, t.credits, t.fuel, t.x, t.y].every(Number.isFinite);
    // Production chains: rubber aboard, kept only with chains on.
    const rubber = ok && out.setup?.chains === true && clean(t!.rubber) > 0 ? { rubber: clean(t!.rubber) } : {};
    return ok ? ({ ...rest, truck: { site: t!.site, hub: t!.hub, credits: clean(t!.credits), fuel: clean(t!.fuel), x: t!.x, y: t!.y, ...rubber } } as Unit) : (rest as Unit);
  });
  // Supply lines: goods held on site, kept only with supply lines on, on a Refinery or Fuel Well.
  const supply = supplyOn(out);
  // Spies: a structure's guard after an infiltration, kept only as a whole tick; a listening post
  // only as another side's number.
  // Forged orders: only on a War Factory, as another side's number, a whole tick and a count of 1 or 2.
  if (out.buildings.some(b => b && typeof b === 'object' && ('wary' in b || 'bug' in b || 'forged' in b)))
    out.buildings = out.buildings.map(b => {
      if (!b || typeof b !== 'object') return b;
      const okWary = !('wary' in b) || (Number.isInteger(b.wary) && b.wary! >= 0);
      const okBug = !('bug' in b) || (Number.isInteger(b.bug) && b.bug! >= 0 && b.bug! < out.players.length && b.bug !== b.owner);
      const f = b.forged as unknown;
      const okForged =
        !('forged' in b) ||
        (b.kind === 'factory' && Array.isArray(f) && f.length === 3 && f.every(v => Number.isInteger(v)) && f[0] >= 0 && f[0] < out.players.length && f[0] !== b.owner && f[1] >= 0 && (f[2] === 1 || f[2] === 2));
      if (okWary && okBug && okForged) return okForged && f ? { ...b, forged: (f as number[]).slice() as [number, number, number] } : b;
      const { wary, bug, forged, ...rest } = b;
      return {
        ...rest,
        ...(okWary && wary !== undefined ? { wary } : {}),
        ...(okBug && bug !== undefined ? { bug } : {}),
        ...(okForged && forged !== undefined ? { forged: forged.slice() as [number, number, number] } : {}),
      } as Building;
    });
  out.buildings = out.buildings.map(b => {
    if (!b || typeof b !== 'object') return b;
    if ('hungry' in b && !(prod && b.kind === 'quarters' && b.hungry === true)) {
      const { hungry: _h, ...nb } = b;
      b = nb as Building;
    }
    if (!('held' in b)) return b;
    const { held, ...rest } = b;
    const n = clean(held);
    // Production chains: a cut-off Plantation's rubber too, with chains on.
    const holds = b.kind === 'refinery' || b.kind === 'fuelwell' || (b.kind === 'plantation' && out.setup?.chains === true);
    return supply && n > 0 && holds && isProducer(b.kind) ? { ...rest, held: n } : (rest as Building);
  });
}

const AI_MODES: AiMode[] = ['normal', 'defend', 'raid', 'passive'];

/** Double agent (spies.ts): debriefs kept only when well formed (whole numbers, sides that exist); none left, the field goes. */
function migrateDebriefs(out: GameState): void {
  if (out.debriefs === undefined) return;
  const n = out.players.length;
  const ok = (d: unknown): d is [number, number, number, number] =>
    Array.isArray(d) && d.length === 4 && d.every(v => Number.isInteger(v)) && d[0] >= 0 && d[0] < n && d[1] > 0 && d[1] < n && d[0] !== d[1];
  const kept = Array.isArray(out.debriefs) ? out.debriefs.filter(ok).map(d => d.slice() as [number, number, number, number]) : [];
  if (kept.length) out.debriefs = kept;
  else delete out.debriefs;
}

/**
 * The Commando's remote charges (commandos.ts, fireline-heroes-design.md C1) from a save: each kept only
 * when well formed (whole ids and ticks, a side that exists, a structure that stands, a point on the map);
 * junk is dropped. A save from before C1 carries a structure's `chargeAt` fuse (and `chargedBy`, checked
 * by G0.2): it becomes a charge that goes off at that tick, planted CHARGE_FUSE before it, by that
 * Commando's side (else the first other side). The list stays once it was there, empty or not.
 */
/** heroes:C2/E4/C5. A unit's task (bridges.ts) is sound: a known job at a finite point its move order names, whole counts. */
function soundTask(u: Unit): boolean {
  const t = u.task as Partial<NonNullable<Unit['task']>> | null;
  if (!t || typeof t !== 'object' || !['blow', 'rebuild', 'trap', 'defuse'].includes(t.act as string)) return false;
  if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || u.order?.type !== 'move' || u.order.x !== t.x || u.order.y !== t.y) return false;
  if (t.n !== undefined && !(Number.isInteger(t.n) && t.n >= 0)) return false;
  if (t.hp !== undefined && !(Number.isFinite(t.hp) && t.hp > 0)) return false;
  return (t.act !== 'blow' && t.act !== 'trap') || (u.kind === 'commando' && !!u.hero);
}

function migrateCharges(out: GameState): void {
  const n = out.players.length;
  const whole = (v: unknown, lo = 0): v is number => Number.isInteger(v) && (v as number) >= lo;
  const stands = new Map(out.buildings.filter(b => b && typeof b === 'object').map(b => [b.id, b]));
  const raw = (out as { charges?: unknown }).charges;
  const kept: Charge[] = [];
  const ids = new Set<number>();
  if (Array.isArray(raw)) {
    for (const c of raw as Partial<Charge>[]) {
      if (!c || typeof c !== 'object' || !whole(c.id, 1) || ids.has(c.id) || !whole(c.b, c.span !== undefined ? 0 : 1) || !whole(c.side) || c.side >= n || !whole(c.by) || !whole(c.at)) continue;
      // heroes:C2. A charge on a bridge (bridges.ts): no structure, a bridge tile of this map.
      const onSpan = c.span !== undefined;
      if (onSpan && (c.b !== 0 || !whole(c.span) || out.tiles[c.span] !== 'b')) continue;
      const b = onSpan ? undefined : stands.get(c.b);
      if ((!onSpan && (!b || b.owner === c.side)) || !Number.isFinite(c.x) || !Number.isFinite(c.y) || c.x! < 0 || c.y! < 0 || c.x! > out.mapW || c.y! > out.mapH) continue;
      if (c.fire !== undefined && !whole(c.fire)) continue;
      ids.add(c.id);
      kept.push({ id: c.id, b: c.b, ...(onSpan ? { span: c.span } : {}), side: c.side as Owner, by: c.by, x: c.x!, y: c.y!, at: c.at, ...(c.fire !== undefined ? { fire: c.fire } : {}) });
    }
  }
  type Old = Building & { chargeAt?: unknown; chargedBy?: unknown };
  if (out.buildings.some(b => b && typeof b === 'object' && ('chargeAt' in b || 'chargedBy' in b)))
    out.buildings = out.buildings.map(b => {
      if (!b || typeof b !== 'object' || !('chargeAt' in b || 'chargedBy' in b)) return b;
      const { chargeAt, chargedBy, ...rest } = b as Old;
      if (whole(chargeAt)) {
        const by = whole(chargedBy, 1) ? chargedBy : 0;
        const k = by ? out.units.find(u => u.id === by) : undefined;
        const side = (k && k.owner !== b.owner ? k.owner : b.owner === 0 ? 1 : 0) as Owner;
        const spec = BUILDINGS[b.kind];
        const w = spec?.w ?? 1;
        const h = spec?.h ?? 1;
        kept.push({ id: out.nextId++, b: b.id, side, by, x: b.x + w / 2, y: b.y + h / 2, at: Math.max(0, chargeAt - CHARGE_FUSE), fire: chargeAt });
      }
      return rest as Building;
    });
  if (kept.length || Array.isArray(raw)) out.charges = kept;
  else delete out.charges;
}

// heroes:E3 begin.
/**
 * The Engineer's rigs (engineers.ts, fireline-heroes-design.md E3) from a save: each kept only on a
 * standing structure of the side that rigged it, one per structure, with whole ids and ticks; junk is
 * dropped. The list stays once it was there, empty or not.
 */
function migrateRigs(out: GameState): void {
  const raw = (out as { rigs?: unknown }).rigs;
  if (raw === undefined) return;
  const whole = (v: unknown, lo = 0): v is number => Number.isInteger(v) && (v as number) >= lo;
  const n = out.players.length;
  const stands = new Map(out.buildings.filter(b => b && typeof b === 'object').map(b => [b.id, b]));
  const kept: Rig[] = [];
  const seen = new Set<number>();
  if (Array.isArray(raw)) {
    for (const r of raw as Partial<Rig>[]) {
      if (!r || typeof r !== 'object' || !whole(r.b, 1) || seen.has(r.b) || !whole(r.side) || r.side >= n || !whole(r.by) || !whole(r.at)) continue;
      const b = stands.get(r.b);
      if (!b || b.hp <= 0 || b.owner !== r.side || b.kind === 'hq' || BUILDINGS[b.kind]?.wall) continue;
      if (r.fire !== undefined && !whole(r.fire)) continue;
      seen.add(r.b);
      kept.push({ b: r.b, side: r.side as Owner, by: r.by, at: r.at, ...(r.fire !== undefined ? { fire: r.fire } : {}), ...(r.fire !== undefined && r.big === true ? { big: true as const } : {}) });
    }
  }
  out.rigs = kept;
}
// heroes:E3 end.

// heroes:E5 begin.
/**
 * Reverse engineering (engineers.ts, fireline-heroes-design.md E5) from a save: a structure's `takenFrom`
 * only as another side's number, a side's `reversed` only as distinct trainable unit kinds. Junk dropped.
 */
function migrateReversed(out: GameState): void {
  const n = out.players.length;
  if (out.buildings.some(b => b && typeof b === 'object' && 'takenFrom' in b))
    out.buildings = out.buildings.map(b => {
      if (!b || typeof b !== 'object' || !('takenFrom' in b)) return b;
      const t = b.takenFrom as unknown;
      if (Number.isInteger(t) && (t as number) >= 0 && (t as number) < n && t !== b.owner) return b;
      const { takenFrom: _t, ...rest } = b;
      return rest as Building;
    });
  out.players = out.players.map(p => {
    if (!p || typeof p !== 'object' || !('reversed' in p)) return p;
    const r = (p as { reversed?: unknown }).reversed;
    const kept = Array.isArray(r) ? r.filter((k, i) => typeof k === 'string' && k in UNITS && !UNITS[k as UnitKind].hero && r.indexOf(k) === i) : [];
    const { reversed: _r, ...rest } = p;
    return (kept.length ? { ...rest, reversed: kept as UnitKind[] } : rest) as PlayerState;
  });
}
// heroes:E5 end.
/**
 * heroes:C5. Tripwires (commandos.ts) from a save: each kept only when whole (fresh id, a side that exists,
 * a unit id, a point on the map, a tick laid not after now); junk dropped. A field that is not a list goes.
 */
function migrateTraps(out: GameState): void {
  const raw = (out as { traps?: unknown }).traps;
  if (raw === undefined) return;
  if (!Array.isArray(raw)) {
    delete out.traps;
    return;
  }
  const whole = (v: unknown, lo = 0): v is number => Number.isInteger(v) && (v as number) >= lo;
  const ids = new Set<number>();
  const kept: Trap[] = [];
  for (const t of raw as Partial<Trap>[]) {
    if (!t || typeof t !== 'object' || !whole(t.id, 1) || ids.has(t.id) || !whole(t.side) || t.side >= out.players.length || !whole(t.by) || !whole(t.at) || t.at > out.tick) continue;
    if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || t.x! < 0 || t.y! < 0 || t.x! > out.mapW || t.y! > out.mapH) continue;
    ids.add(t.id);
    kept.push({ id: t.id, side: t.side as Owner, by: t.by, x: t.x!, y: t.y!, at: t.at });
  }
  out.traps = kept;
}

/**
 * heroes:C2. Blown bridges (bridges.ts) from a save: a list of whole, distinct bridge tiles ('b') of this
 * map, ascending; anything else in it is dropped. A field that is not a list goes.
 */
function migrateBrokenBridges(out: GameState): void {
  const raw = (out as { brokenBridges?: unknown }).brokenBridges;
  if (raw === undefined) return;
  if (!Array.isArray(raw)) {
    delete out.brokenBridges;
    return;
  }
  const kept = [...new Set(raw.filter((k): k is number => Number.isInteger(k) && k >= 0 && k < out.tiles.length && out.tiles[k] === 'b'))].sort((a, b) => a - b);
  out.brokenBridges = kept;
}

// round7:fortification begin.
/**
 * The Fortification line's fields on the copy migrateState builds: counter-battery reveals kept only
 * when well formed (and only in a battle that plays the line), the commander's shelling counts only
 * when finite. A state without them is left exactly as it was.
 */
function migrateFortification(out: GameState): void {
  if (out.reveals !== undefined) {
    const n = out.players.length;
    const ok = (r: unknown): r is NonNullable<GameState['reveals']>[number] =>
      Array.isArray(r) && r.length === 6 && r.every(v => Number.isFinite(v)) && Number.isInteger(r[4]) && r[4] >= 0 && r[4] < n && Number.isInteger(r[5]);
    const kept = fortificationOn(out) && Array.isArray(out.reveals) ? out.reveals.filter(ok).map(r => r.slice() as typeof r) : [];
    if (kept.length || (fortificationOn(out) && Array.isArray(out.reveals))) out.reveals = kept;
    else delete out.reveals;
  }
  const keys = ['shellGround', 'shellAir', 'shellTick', 'shellX', 'shellY'] as const;
  if (out.ai.some(m => m && typeof m === 'object' && keys.some(k => k in m)))
    out.ai = out.ai.map(m => {
      if (!m || typeof m !== 'object' || !keys.some(k => k in m)) return m;
      const c = { ...m };
      for (const k of keys) if (k in c && (!fortificationOn(out) || !Number.isFinite(c[k]))) delete c[k];
      return c;
    });
}
// round7:fortification end.

/** A planet battle's runtime from a save, or null when it is not well formed for n sides. */
function migratePlanetBattle(raw: unknown, n: number): PlanetBattle | null {
  const p = raw as Partial<PlanetBattle> | null;
  if (!p || typeof p !== 'object') return null;
  if (!Number.isInteger(p.battleId) || !Number.isInteger(p.timeLimit) || p.timeLimit! < 0) return null;
  if (!Number.isInteger(p.defenderSeat) || p.defenderSeat! < 0 || p.defenderSeat! >= n) return null;
  if (!Array.isArray(p.ai) || p.ai.length !== n || !p.ai.every(m => AI_MODES.includes(m))) return null;
  if (!Array.isArray(p.city) || !p.city.every(c => Array.isArray(c) && c.length === 2 && Number.isInteger(c[0]) && typeof c[1] === 'string')) return null;
  const out: PlanetBattle = {
    battleId: p.battleId!,
    timeLimit: p.timeLimit!,
    defenderSeat: p.defenderSeat as Owner,
    ai: p.ai.slice(),
    city: p.city.map(c => [c[0], c[1]] as [number, string]),
  };
  if (p.fallen && typeof p.fallen === 'object') {
    const fallen: NonNullable<PlanetBattle['fallen']> = {};
    for (const [k, v] of Object.entries(p.fallen)) if (UNITS[k as UnitKind]?.hero && Number.isFinite(v)) fallen[k as HeroKind] = v as number;
    out.fallen = fallen;
  }
  if (Array.isArray(p.perkPowers)) out.perkPowers = p.perkPowers.filter((x, i, all) => x in POWERS && all.indexOf(x) === i);
  // round7:planet begin. Battle rules 3: support powers and reinforcement waves, kept when well formed.
  migratePlanetLinks(p, out, n);
  // round7:planet end
  return out;
}

export { idx };

const isPerks = (p: unknown): p is Perks =>
  !!p &&
  typeof p === 'object' &&
  (['harvestMul', 'buildSpeedMul', 'costMul', 'unitHpMul', 'powerCooldownMul', 'extraStartCredits'] as const).every(k =>
    Number.isFinite((p as Perks)[k]),
  );

/**
 * Round 6 groundwork, on the copy migrateState builds: an unknown army on a player is dropped (it
 * reads as 'meridian'); `sidePerks` keeps well-formed perks for sides 1 to n - 1 only; `squads` keeps
 * well-formed squads (known shape, integer ids, its leader among its members) and a unit's `squad`
 * is dropped unless it names one of them. A state without any of these is left exactly as it was.
 */
function migrateRound6(raw: Partial<GameState>, out: GameState): void {
  if (out.players.some(p => p.faction !== undefined && !isFaction(p.faction))) {
    out.players = out.players.map(p => {
      if (p.faction === undefined || isFaction(p.faction)) return p;
      const { faction: _junk, ...rest } = p;
      return rest;
    });
  }
  if (raw.sidePerks !== undefined) {
    const kept: Partial<Record<Owner, Perks>> = {};
    let any = false;
    if (raw.sidePerks && typeof raw.sidePerks === 'object') {
      for (const o of sidesOf(out)) {
        const p = (raw.sidePerks as Record<number, unknown>)[o];
        if (o === 0 || !isPerks(p)) continue;
        kept[o] = { ...p };
        any = true;
      }
    }
    if (any) out.sidePerks = kept;
    else delete out.sidePerks;
  }
  const isId = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;
  const squadIds = new Set<number>();
  if (raw.squads !== undefined) {
    const squads: Squad[] = [];
    if (Array.isArray(raw.squads)) {
      for (const q of raw.squads as Partial<Squad>[]) {
        if (!q || typeof q !== 'object' || !isId(q.id) || !isId(q.leader) || squadIds.has(q.id)) continue;
        if (!FORMATION_SHAPES.includes(q.shape as FormationShape) || !Array.isArray(q.members)) continue;
        const members = q.members.filter(isId);
        if (!members.includes(q.leader)) continue;
        squads.push({ ...(q as Squad), members });
        squadIds.add(q.id);
      }
    }
    if (squads.length) out.squads = squads;
    else delete out.squads;
  }
  if (out.units.some(u => u.squad !== undefined && !squadIds.has(u.squad))) {
    out.units = out.units.map(u => {
      if (u.squad === undefined || squadIds.has(u.squad)) return u;
      const c = { ...u };
      delete c.squad;
      return c;
    });
  }
  // round6:B begin. Heroes in free play: its PlayerState and Unit fields repaired or dropped.
  // A player's fallen heroes: known heroes with a whole-tick time and experience kept; none left, removed.
  if (out.players.some(p => p.heroFallen !== undefined)) {
    out.players = out.players.map(p => {
      if (p.heroFallen === undefined) return p;
      const kept: Partial<Record<HeroKind, { at: number; xp: number; marks?: number }>> = {};
      let any = false;
      const raw = p.heroFallen as unknown;
      if (raw && typeof raw === 'object')
        for (const k of HERO_KINDS) {
          const e = (raw as Record<string, { at?: unknown; xp?: unknown } | undefined>)[k];
          if (!e || typeof e !== 'object' || !Number.isInteger(e.at)) continue;
          kept[k] = { at: e.at as number, xp: Number.isFinite(e.xp) && (e.xp as number) > 0 ? (e.xp as number) : 0 };
          // The Ace's kill marks waiting for her return (ace.ts): a whole number from 1 to ACE_MARKS_MAX, else dropped.
          const marks = (e as { marks?: unknown }).marks;
          if (k === 'ace' && Number.isInteger(marks) && (marks as number) >= 1 && (marks as number) <= ACE_MARKS_MAX) kept[k]!.marks = marks as number;
          any = true;
        }
      const { heroFallen: _old, ...rest } = p;
      return any ? { ...rest, heroFallen: kept } : rest;
    });
  }
  // round6:B end.
  // round6:C begin. Generals: its PlayerState and Unit fields repaired or dropped.
  migrateGenerals(out);
  // heroes:F1. The field General's orders: junk, and any order without Generals on, dropped.
  migrateGeneralOrders(out);
  migrateGeneralRank(out);
  // heroes:F5. The command post: posted marks and cut lines kept only where they may be.
  migratePost(out);
  // round6:C end.
  // Doctrine Generals' command (doctrine.ts): signature powers, effects and phantoms kept only where they may be.
  migrateDoctrine(out);
  // round6:D begin. Formations and squads: anything more on squads (dead members, a fallen leader).
  // Members must be standing units of the leader's side, each once; a fallen leader gives way to the
  // first member left; a squad of fewer than two is dissolved. Its optional fields are kept only when
  // well formed, and a unit's slot only while it is in a squad.
  if (out.squads) {
    const byId = new Map(out.units.map(u => [u.id, u]));
    const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
    const squads: Squad[] = [];
    for (const q of out.squads) {
      const owner = byId.get(q.leader)?.owner ?? byId.get(q.members.find(id => byId.has(id)) ?? -1)?.owner;
      // Land units alone (formsUp in formations.ts): never an aircraft, nor a ship (the naval war merge).
      const land = (id: number) => {
        const v = byId.get(id);
        const c = v ? UNITS[v.kind]?.category : undefined;
        return c === 'infantry' || c === 'vehicle';
      };
      const members = q.members.filter((id, i, a) => byId.get(id)?.owner === owner && a.indexOf(id) === i && land(id));
      if (members.length < 2) continue;
      const c: Squad = { ...q, members, leader: members.includes(q.leader) ? q.leader : members[0] };
      if (c.facing !== undefined && !(Number.isInteger(c.facing) && c.facing >= 0 && c.facing < 8)) delete c.facing;
      if (c.x !== undefined && !fin(c.x)) delete c.x;
      if (c.y !== undefined && !fin(c.y)) delete c.y;
      if (c.attack !== undefined && typeof c.attack !== 'boolean') delete c.attack;
      if (c.pace !== undefined && !(fin(c.pace) && c.pace > 0)) delete c.pace;
      const same = JSON.stringify(c) === JSON.stringify(q);
      squads.push(same ? q : c);
    }
    if (squads.length) out.squads = squads;
    else delete out.squads;
  }
  const liveSquads = new Set((out.squads ?? []).map(q => q.id));
  const badSlot = (u: Unit) =>
    (u.squad !== undefined && !liveSquads.has(u.squad)) ||
    ((u.slotX !== undefined || u.slotY !== undefined) && (u.squad === undefined || !Number.isFinite(u.slotX) || !Number.isFinite(u.slotY)));
  if (out.units.some(badSlot)) {
    out.units = out.units.map(u => {
      if (!badSlot(u)) return u;
      const c = { ...u };
      if (c.squad !== undefined && !liveSquads.has(c.squad)) delete c.squad;
      if (c.squad === undefined || !Number.isFinite(c.slotX) || !Number.isFinite(c.slotY)) {
        delete c.slotX;
        delete c.slotY;
      }
      return c;
    });
  }
  // round6:D end.
}
