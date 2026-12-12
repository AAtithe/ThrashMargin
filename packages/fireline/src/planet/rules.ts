/**
 * War for the Planet: the numbers (fireline-planet-design.md, sections 3, 6, 7, 8.4 and 9.4). W1.
 * Constants only, so W2's resolve.ts can import this file without pulling in the strategic code.
 * Pure: no clock, no dice.
 */
import { UNITS, VET_KILLS, type BuildingKind, type Difficulty, type LineId, type MapType, type ModuleId, type OreLevel, type UnitKind, type UpgradeId } from '../sim/rules';
import {
  ADJUSTABLE_OPTIONS,
  OPTION_KEYS,
  type ArmyKind,
  type CityBuildingId,
  type LengthPreset,
  type PlanetOptions,
  type Resource,
  type Stock,
  type Temperament,
} from './types';

// ---- Presets (section 3.2) --------------------------------------------------------------------

export const LENGTH_PRESETS: LengthPreset[] = ['short', 'long', 'veryLong'];

export const PRESETS: Record<LengthPreset, PlanetOptions> = {
  short: {
    preset: 'short',
    factions: 3,
    regions: 18,
    continents: 2,
    startRegions: 2,
    openingTruce: 3,
    armyCap: 10,
    armyMove: 2,
    heroesPerBattle: 2,
    surrenderTurns: 2,
    victoryShare: 60,
    turnLimit: 40,
    alliedVictory: true,
    ironRule: false,
    simulatedAutoResolve: false,
    aiDiplomacy: true,
    battleMinutes: 20,
    neutralStrength: 1,
  },
  long: {
    preset: 'long',
    factions: 4,
    regions: 36,
    continents: 3,
    startRegions: 3,
    openingTruce: 5,
    armyCap: 14,
    armyMove: 2,
    heroesPerBattle: 2,
    surrenderTurns: 2,
    victoryShare: 65,
    turnLimit: 90,
    alliedVictory: true,
    ironRule: false,
    simulatedAutoResolve: false,
    aiDiplomacy: true,
    battleMinutes: 20,
    neutralStrength: 1.2,
  },
  veryLong: {
    preset: 'veryLong',
    factions: 5,
    regions: 60,
    continents: 4,
    startRegions: 3,
    openingTruce: 8,
    armyCap: 18,
    armyMove: 2,
    heroesPerBattle: 2,
    surrenderTurns: 3,
    victoryShare: 70,
    turnLimit: 160,
    alliedVictory: true,
    ironRule: false,
    simulatedAutoResolve: false,
    aiDiplomacy: true,
    battleMinutes: 25,
    neutralStrength: 1.4,
  },
};

export const isLengthPreset = (v: unknown): v is LengthPreset => v === 'short' || v === 'long' || v === 'veryLong';

/** A full option set: preset values, with ADJUSTABLE_OPTIONS taken from raw when valid. */
export function normaliseOptions(raw: unknown, preset: LengthPreset): PlanetOptions {
  const base = PRESETS[isLengthPreset(preset) ? preset : 'short'];
  const out: PlanetOptions = { ...base };
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  for (const key of ADJUSTABLE_OPTIONS) {
    const v = r[key];
    if (key === 'factions') {
      if (typeof v === 'number' && Number.isFinite(v)) {
        const n = Math.max(3, Math.min(5, Math.floor(base.regions / 4), Math.round(v)));
        out.factions = n as 3 | 4 | 5;
      }
    } else if (typeof v === 'boolean') {
      (out as unknown as Record<string, unknown>)[key] = v;
    }
  }
  // Key order exactly as OPTION_KEYS, so the JSON of every save lists them the same way.
  const ordered = {} as Record<string, unknown>;
  for (const k of OPTION_KEYS) ordered[k] = out[k];
  return ordered as unknown as PlanetOptions;
}

// ---- Difficulty (section 3.3) -----------------------------------------------------------------

// Brutal (round 9) is never offered for War for the Planet (the server and WarSetup refuse it); its rows are Hard's.
export const AI_INCOME: Record<Difficulty, number> = { easy: 0.8, normal: 1, hard: 1.25, brutal: 1.25 };
export const AI_ARMY_BONUS: Record<Difficulty, number> = { easy: -2, normal: 0, hard: 2, brutal: 2 };
export const QUICK_DIFFICULTY: Record<Difficulty, number> = { easy: 0.85, normal: 1, hard: 1.15, brutal: 1.15 };

// ---- Values (section 6.1) ---------------------------------------------------------------------

export const VALUE: Record<Resource, number> = { ore: 1, food: 1, fuel: 1.5, alloys: 2.5 };
export const STARTING_STOCK: Stock = { ore: 20, fuel: 12, alloys: 12, food: 20 };
/**
 * A region's terrain, and so its battle's map type: the six land map types. The naval war's Coast
 * map is not a planet terrain, so no planet battle is fought on one (see the 2026-11-11 merge entry
 * in fireline-design.md). Listed in MAP_TYPES' order, so the planet's draws are unchanged.
 */
export type PlanetTerrain = Exclude<MapType, 'coast' | 'island' | 'expanse'>;
export const PLANET_TERRAINS: readonly PlanetTerrain[] = ['classic', 'river', 'highlands', 'lakes', 'plains', 'canyon'];
export const isPlanetTerrain = (v: unknown): v is PlanetTerrain => typeof v === 'string' && (PLANET_TERRAINS as readonly string[]).includes(v);
export const TERRAIN_YIELD: Record<PlanetTerrain, { ore: number; fuel: number; food: number }> = {
  classic: { ore: 2, fuel: 1, food: 2 },
  river: { ore: 1, fuel: 1, food: 3 },
  highlands: { ore: 3, fuel: 0, food: 1 },
  lakes: { ore: 1, fuel: 2, food: 2 },
  plains: { ore: 2, fuel: 0, food: 4 },
  canyon: { ore: 2, fuel: 3, food: 0 },
};
export const ORE_K: Record<OreLevel, number> = { poor: 1, normal: 2, rich: 3 };
export const DEFENCE_TERRAIN: Record<PlanetTerrain, number> = { highlands: 1.2, canyon: 1.15, river: 1.1, lakes: 1.05, classic: 1, plains: 0.95 };

/** Weighted ore level draw by terrain: [poor, normal, rich] (section 5, step 7). */
export const ORE_WEIGHTS: Record<PlanetTerrain, [number, number, number]> = {
  plains: [10, 40, 50],
  highlands: [20, 50, 30],
  canyon: [30, 50, 20],
  classic: [25, 50, 25],
  river: [25, 50, 25],
  lakes: [25, 50, 25],
};

// ---- Cities (section 6.2) ---------------------------------------------------------------------

export interface CityBuildingSpec {
  name: string;
  /** The name at Mk 3, where it differs. */
  name3?: string;
  /** Cost of Mk L, per unit of L. */
  cost: Partial<Stock>;
  coastal?: true;
  /** Per-turn yield per Mk. */
  yieldPerMk: Partial<Record<Resource | 'science', number>>;
  blurb: string;
}

export const CITY_BUILDING_SPECS: Record<CityBuildingId, CityBuildingSpec> = {
  refinery: { name: 'Refinery district', cost: { ore: 6, alloys: 2 }, yieldPerMk: { ore: 2 }, blurb: 'Ore +2 per Mk. In battle: a refinery per Mk and 500 more credits per Mk.' },
  farms: { name: 'Farms', cost: { ore: 5, alloys: 1 }, yieldPerMk: { food: 2 }, blurb: 'Food +2 per Mk.' },
  factory: { name: 'Factory', cost: { ore: 8, alloys: 3, fuel: 2 }, yieldPerMk: {}, blurb: 'Turns up to 2 ore per Mk into alloys each turn. Needed to recruit vehicles. In battle: a factory, and a repair bay from Mk 2.' },
  institute: { name: 'Research institute', cost: { ore: 6, alloys: 4, food: 2 }, yieldPerMk: { science: 2 }, blurb: 'Science +2 per Mk. In battle: a research lab, and a tech centre from Mk 2.' },
  fortifications: { name: 'Fortifications', name3: 'Citadel', cost: { ore: 6, alloys: 4 }, yieldPerMk: {}, blurb: 'Garrison room +3 per Mk. In battle: two turrets and a rocket turret per Mk, and a strike command at Mk 3.' },
  port: { name: 'Port', cost: { ore: 6, alloys: 2, fuel: 2 }, coastal: true, yieldPerMk: { food: 1 }, blurb: 'Food +1 per Mk. Opens sea moves, sea attacks and sea routes. Coastal regions only.' },
  airfield: { name: 'Airfield', name3: 'Spaceport', cost: { ore: 6, alloys: 4, fuel: 4 }, yieldPerMk: {}, blurb: 'Costs 1 fuel per Mk each turn. In battle: a helipad (two at Mk 3) and a flak cannon per Mk.' },
};

/** The capital's bonus each turn. */
export const CAPITAL_BONUS = { ore: 1, alloys: 1, science: 1 };

// ---- Strength (section 9.4) -------------------------------------------------------------------

export const unitValue = (k: ArmyKind): number => UNITS[k].cost / 100;
export const vetMul = (kills: number): number => (kills >= VET_KILLS[1] ? 1.5 : kills >= VET_KILLS[0] ? 1.25 : 1);
export const STRUCTURE_VALUE: Partial<Record<BuildingKind, number>> = { hq: 5, turret: 4, rocketturret: 6, flakcannon: 3, strikecommand: 6 };
export const structureValue = (b: BuildingKind): number => STRUCTURE_VALUE[b] ?? 1;

// ---- Armies (section 6.3) ---------------------------------------------------------------------

export const INFANTRY_KINDS: ArmyKind[] = ['rifleman', 'rocketeer', 'grenadier', 'medic'];
export const isInfantry = (k: ArmyKind): boolean => UNITS[k].category === 'infantry';
export const isVehicle = (k: ArmyKind): boolean => UNITS[k].category === 'vehicle';

/** Field army at the start, and garrisons at the start (section 5.1). */
export const START_ARMY: [ArmyKind, number][] = [['rifleman', 4], ['rocketeer', 2], ['tank', 2], ['buggy', 1]];
export const START_CAPITAL_GARRISON: [ArmyKind, number][] = [['rifleman', 4], ['rocketeer', 2], ['tank', 1]];
export const START_REGION_GARRISON: [ArmyKind, number][] = [['rifleman', 3], ['rocketeer', 1]];
export const NEUTRAL_GARRISON: Record<1 | 2, [ArmyKind, number][]> = {
  1: [['rifleman', 3], ['rocketeer', 1]],
  2: [['rifleman', 4], ['rocketeer', 2], ['tank', 1]],
};
export const NEUTRAL_BUILDINGS: CityBuildingId[] = ['refinery', 'farms', 'fortifications'];

export const ATTACK_CREDITS = [0, 1000, 2000, 3000] as const;

// ---- Trade and diplomacy (sections 7, 8) ------------------------------------------------------

export const ROUTE_MAX_HOPS = 6;
export const ROUTE_COST: Stock = { ore: 0, fuel: 2, alloys: 4, food: 0 };
export const ROUTE_CAP_MAX = 8;
export const OFFERS_MAX = 6;
export const JOURNAL_MAX = 40;
export const GIFT_MAX = 60;
export const HEAL_FOOD = 3;

export const PLAYER_NAME = 'Meridian Corps';
export const AI_FACTION_NAMES = ['Ashen Combine', 'Tidewater League', 'Iron Concord', 'Verdant Directorate'];
export const TEMPERAMENT_LIST: Temperament[] = ['expansionist', 'mercantile', 'defensive'];

export type AiBuild = CityBuildingId | 'grow';

export interface TemperamentSpec {
  attackRatio: number;
  neutralRatio: number;
  ceasefireBias: number;
  tradeBias: number;
  allianceBias: number;
  allianceTrust: number;
  /** Added to a faction's interest in war on any other faction (section 12.1). */
  warBias: number;
  /** War interest at which it declares war through a dated treaty (a breach); null never. */
  breakAt: number | null;
  exchangeMargin: number;
  garrisonShare: number;
  build: AiBuild[];
  recruit: ArmyKind[];
  research: UpgradeId[];
  doctrines: Record<LineId, UpgradeId>;
}

export const TEMPERAMENTS: Record<Temperament, TemperamentSpec> = {
  expansionist: {
    attackRatio: 1.2,
    neutralRatio: 1.0,
    ceasefireBias: -15,
    tradeBias: 0,
    allianceBias: 5,
    allianceTrust: 65,
    warBias: 10,
    breakAt: 30,
    exchangeMargin: 1.15,
    garrisonShare: 0.3,
    build: ['factory', 'refinery', 'farms', 'airfield', 'institute', 'fortifications', 'port', 'grow'],
    recruit: ['tank', 'tank', 'rocketeer', 'rifleman', 'artillery', 'flametank', 'buggy'],
    research: ['calibration', 'engines', 'autoloaders', 'engines2', 'heat', 'motorised', 'plating', 'refining', 'plating2', 'reactive', 'airframes', 'avionics', 'munitions', 'refining2', 'assembly'],
    doctrines: { logistics: 'assembly', armour: 'reactive', engines: 'motorised', weapons: 'heat', air: 'munitions' },
  },
  mercantile: {
    attackRatio: 1.6,
    neutralRatio: 1.15,
    ceasefireBias: 15,
    tradeBias: 25,
    allianceBias: 5,
    allianceTrust: 60,
    warBias: -10,
    breakAt: null,
    exchangeMargin: 1.0,
    garrisonShare: 0.4,
    build: ['refinery', 'farms', 'port', 'institute', 'grow', 'factory', 'fortifications', 'airfield'],
    recruit: ['rifleman', 'rocketeer', 'tank', 'buggy', 'missilecarrier'],
    research: ['refining', 'refining2', 'salvage', 'plating', 'calibration', 'engines', 'plating2', 'composite', 'autoloaders', 'highexplosive', 'engines2', 'fieldrepair', 'airframes', 'avionics', 'hardened'],
    doctrines: { logistics: 'salvage', armour: 'composite', engines: 'fieldrepair', weapons: 'highexplosive', air: 'hardened' },
  },
  defensive: {
    attackRatio: 2.0,
    neutralRatio: 1.25,
    ceasefireBias: 20,
    tradeBias: 10,
    allianceBias: 15,
    allianceTrust: 55,
    warBias: -5,
    breakAt: null,
    exchangeMargin: 1.1,
    garrisonShare: 0.6,
    build: ['fortifications', 'farms', 'refinery', 'factory', 'institute', 'grow', 'airfield', 'port'],
    recruit: ['rocketeer', 'rifleman', 'tank', 'artillery', 'bastion', 'flaktrack'],
    research: ['plating', 'plating2', 'composite', 'refining', 'calibration', 'autoloaders', 'highexplosive', 'engines', 'engines2', 'fieldrepair', 'refining2', 'assembly', 'airframes', 'avionics', 'hardened'],
    doctrines: { logistics: 'assembly', armour: 'composite', engines: 'fieldrepair', weapons: 'highexplosive', air: 'hardened' },
  },
};

/** Round 5's Hard loadouts for computer sides, in table order (section 8.4). */
export const AI_LOADOUTS: [UnitKind, ModuleId[]][] = [
  ['tank', ['longbarrel', 'tracks']],
  ['bastion', ['longbarrel', 'tracks']],
  ['flametank', ['tracks', 'smoke']],
  ['buggy', ['fueltank']],
];

/** Kept by every computer faction above its spending (section 12, step 3). */
export const AI_RESERVE: Stock = { ore: 6, fuel: 4, alloys: 4, food: 6 };
export const AI_MAX_BUILDS = 3;
export const AI_MAX_PROPOSALS = 2;

// ---- War and peace (section 12.1) -------------------------------------------------------------

/** A faction is a threat from victoryShare - LEADER_BAND per cent of the regions, fully at victoryShare. */
export const LEADER_BAND = 30;
/** Lengths of the treaties a computer faction proposes, as a share of the turn limit (clamped to TREATY_TURNS). */
export const AI_TREATY_SHARE = { ceasefire: 0.1, trade: 0.3, alliance: 0.35 } as const;
/**
 * Weights of warInterest (diplomacy.ts): how much f would rather fight b than keep the peace.
 * strength: times clamp((P(f) - P(b)) / P(b), -1, 1). noBorder: when no link joins them. soft: per
 * region of b next to f that f's strike strength would dare attack (at most softMax). noIndependents:
 * when f borders no independent region. nearWin / rivalNearWin: times threatOf(f) / threatOf(b).
 * otherLeader: times the highest threat of any third faction. otherFront: per other faction at war
 * with f across a border. theirFront: per other faction at war with b. trade / alliance: the pact in
 * force. route: per point of tradeValue, at most routeMax. needsTrade: f makes no fuel and b is in
 * route range. envy: per region b holds above f (neighbours only). trust: (50 - trust) / trust.
 */
export const WAR_INTEREST = {
  strength: 20,
  noBorder: -10,
  soft: 8,
  softMax: 3,
  noIndependents: 20,
  nearWin: 40,
  rivalNearWin: 60,
  otherLeader: -10,
  otherFront: -12,
  theirFront: 6,
  trade: -5,
  alliance: -12,
  route: -1.5,
  routeMax: 20,
  needsTrade: -6,
  envy: 2,
  trust: 5,
} as const;
/** Added to an alliance's score per unit of the highest threat of a third faction (section 8.5). */
export const COALITION_ALLIANCE = 30;
/** Below this war interest a faction renews or seeks peace; at or above it lets a treaty run out. */
export const RENEW_BELOW = 0;
/** War interest at which a faction ends an open-ended treaty (not a breach). */
export const CANCEL_AT = 20;
/** A faction breaches a dated treaty only while its trust in the partner is at most this. */
export const BREACH_TRUST_MAX = 60;
/**
 * In a war of at most BREAK_SHORT_TURNS turns a temperament that breaks treaties does so at
 * BREAK_SHORT_BY less war interest: a short war leaves little time for a broken word to cost it
 * anything. Short (40 turns) only; Long and Very long are untouched.
 */
export const BREAK_SHORT_TURNS = 60;
export const BREAK_SHORT_BY = 10;
/** A faction at the victory share attacks at (1 - AI_BOLD_LEAD) of its usual ratio; in the last half of the war down to (1 - AI_BOLD_LATE). */
export const AI_BOLD_LEAD = 0.3;
export const AI_BOLD_LATE = 0.2;
/** Credits worth one point of strength in an auto-resolve (resolve.ts uses the same 200). */
export const AI_CREDITS_PER_POINT = 200;
/** A full field army swaps its weakest unit for one worth at least this much more strength. */
export const AI_REFIT_GAIN = 2;
/** Border garrisons facing a faction at war are filled to this share of their room; within reach of its field army, further. */
export const AI_GARRISON_BORDER = 0.35;
export const AI_GARRISON_THREATENED = 0.6;
/** Extra value of a target region held by a faction rather than by independents, and more per unit of its owner's threat. */
export const AI_RIVAL_TARGET = 6;
export const AI_LEADER_TARGET = 10;
/** A food or fuel deficit counts as sustainable while the stock covers this many turns of it. */
export const AI_UPKEEP_TURNS = 10;

// ---- Commander (section 6.4) ------------------------------------------------------------------

export const PLANET_EXTRA_RANKS: { name: string; xp: number }[] = [
  { name: 'Marshal', xp: 6500 },
  { name: 'Field Marshal', xp: 9000 },
  { name: 'Supreme Commander', xp: 12500 },
];
export const XP_WON_ATTACK_BASE = 60;
export const XP_WON_ATTACK_PER_LEVEL = 20;
export const XP_WON_DEFENCE = 50;
export const XP_LOST_BATTLE = 15;

// ---- Treaty limits (section 8.2) --------------------------------------------------------------

export const TREATY_TURNS: Record<'ceasefire' | 'trade' | 'alliance', { min: number; max: number; open: boolean }> = {
  ceasefire: { min: 3, max: 20, open: false },
  trade: { min: 5, max: 40, open: true },
  alliance: { min: 10, max: 60, open: true },
};
export const TREATY_TERMS_MAX = 4;
export const TERM_AMOUNT_MAX = 20;
export const PAYMENT_MAX = 60;
/** Turn-by-turn trust drift (section 8.3) stops at these bounds; events (breaches, gifts, payments, expiry) do not. */
export const TRUST_DRIFT_MIN = 10;
export const TRUST_DRIFT_MAX = 90;
export const ACCEPT_AT: Record<'ceasefire' | 'trade' | 'alliance', number> = { ceasefire: 0, trade: 5, alliance: 25 };

/** Most units a side brings to one battle, and most survivors a report may carry. */
export const SIDE_UNITS_MAX = 40;
export const REPORT_SURVIVORS_MAX = 60;

/**
 * The battle rules a new war builds its battles to (section 9.7): 2, the map size by stakes; 3
 * (round 7), also the links between the war and its battles. A war saved without `battleRules` is
 * version 1 and fights every battle on a standard map; a version 2 war stays on 2 for good.
 * 4 (2026-11-27): also neutral sites in its battles, and link 6 pays ore for the sites the winners
 * hold at the end (SITE_ORE each, at most SITE_ORE_MAX). A war keeps the rules it started on.
 */
export const BATTLE_RULES = 4 as const;
/** Battle rules 4: ore a winning side brings home for each neutral site it holds at the end. */
export const SITE_ORE = 3;
export const SITE_ORE_MAX = 12;

// ---- Battle rules 3: the war and its battles (round 7, fireline-round7-planet.md) -------------

/** Supply (link 1): the share of the attacker's credits kept, its harvest rate in per cent, and its vehicles' health in per cent. */
export const SUPPLY_EFFECT: Record<'cut' | 'short' | 'supplied' | 'depot', { credits: number; trickle: number; vehicleHp: number }> = {
  cut: { credits: 0.5, trickle: 50, vehicleHp: 60 },
  short: { credits: 0.8, trickle: 75, vehicleHp: 100 },
  supplied: { credits: 1, trickle: 100, vehicleHp: 100 },
  depot: { credits: 1, trickle: 100, vehicleHp: 100 },
};
/** Short of supply: fuel or food left below this once the attack is paid for. */
export const SUPPLY_SHORT_STOCK = 2;
/** A defending city cut off from its capital keeps this share of its credits. */
export const DEF_CUT_CREDITS = 0.75;
/** The reinforcement wave from a depot: at most this many units, and at most half the staging garrison. */
export const REINFORCE_MAX = 6;
/** The wave arrives at this share of the time limit. */
export const REINFORCE_AT = 0.25;
/** Neighbouring support (link 2): regions within this many hops of the battle. */
export const SUPPORT_HOPS = 2;
/** An institute of at least this Mk gives the recon sweep; fortifications of this Mk the barrage. */
export const SUPPORT_INSTITUTE_MK = 2;
export const SUPPORT_FORT_MK = 3;
/** Artillery in an adjacent garrison: one barrage per gun, at most this many. */
export const SUPPORT_ARTILLERY_MAX = 3;
/** Prepared defences (link 3): sandbag walls per Mk of the defender's fortifications. */
export const WALLS_PER_FORT_MK = 4;
/** Auto-resolve strength of one sandbag post (a structure counts 1 and a turret 4; a post only slows an assault). */
export const WALL_VALUE = 0.25;
/** The time limit is battleMinutes times (TIME_BASE + TIME_PER_LEVEL * city level). */
export const TIME_BASE = 0.8;
export const TIME_PER_LEVEL = 0.1;
/** Economy (link 6): unspent credits and harvested ore return as ore at this many credits per ore, at most RETURN_MAX per side. */
export const RETURN_CREDITS_PER_ORE = 400;
export const RETURN_MAX = 20;
/** Wounds (link 7): a vehicle below this share of its health is wounded; it arrives at WOUNDED_HP per cent; repair costs REPAIR_COST each. */
export const WOUNDED_BELOW = 0.5;
export const WOUNDED_HP = 50;
export const REPAIR_COST: Stock = { ore: 2, fuel: 0, alloys: 1, food: 0 };
/** Morale (link 8): a loser that lost more than this share of its army value is beaten decisively. */
export const DECISIVE_LOSS = 0.75;
export const DECISIVE_TRUST = 5;
/** A shaken garrison brings this share of its units. */
export const SHAKEN_SHARE = 0.75;
/** Auto-resolve: strength of each support power (per use when limited), and of a reinforcement wave's units. */
export const SUPPORT_VALUE: Record<'recon' | 'barrage' | 'missile', { unlimited: number; perUse: number }> = {
  recon: { unlimited: 2, perUse: 1 },
  barrage: { unlimited: 6, perUse: 2 },
  missile: { unlimited: 8, perUse: 3 },
};
export const REINFORCE_VALUE = 0.75;
/** Auto-resolve: a surviving vehicle is wounded with this share of its side's loss share. */
export const QUICK_WOUND_SHARE = 0.5;
/** The computer factions (link 11): attack from a cut-off region only when desperate (this few regions or fewer). */
export const AI_DESPERATE_REGIONS = 2;
