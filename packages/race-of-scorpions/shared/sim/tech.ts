/**
 * The tech trees, and what researched technology does to the numbers.
 *
 * Two trees. The classic tree is the original twelve: three branches of four, each tier unlocking
 * the next, a branch completed wins a research victory. The expanded tree (`expandedTech`) is a
 * longer game in the manner of the Civilization trees: thirty-six technologies over five eras,
 * prerequisites that cross branches, and three choices of one (a military doctrine, an economic
 * model and a government) where taking one option closes the others for the rest of the game.
 * Its research victory is a capstone in each branch, each needing work in the other two.
 *
 * Every effect is data (`fx`), summed by `effectsOf`, and read where the number is computed
 * (rules.ts, actions.ts, turn.ts, state.ts), never by rewriting a building or a config. A
 * technology in both trees has the same id and the same effect in both (the harness asserts it),
 * so a research list means the same thing whichever tree a game plays.
 *
 * A save made before the expanded tree existed has no `expandedTech` key and so reads as the
 * classic tree, which is what it was started with. Pure: no clock, no dice.
 */
import { LEADER_BY_ID, LEADER_FX_PREFIX } from './leaders';
import { WONDER_BY_ID, WONDER_FX_PREFIX } from './wonders';
import type { FactionState, GameConfig, TechBranch, TerrainType } from './types';

export type TechTreeId = 'classic' | 'expanded';
export type BuildingFamily = 'farm' | 'mine' | 'barracks' | 'market' | 'tower';
export type ForkId = 'doctrine' | 'economy' | 'government';

export interface Yield { gold?: number; food?: number; mat?: number; pop?: number }

/** What one technology does. Every field is optional; `effectsOf` sums them. */
export interface TechFx {
  /** Multiplies attack strength. */
  attackMult?: number;
  /** Action points an attack costs. The lowest wins. */
  attackAp?: number;
  /** Extra defenders killed by a failed attack. */
  failKill?: number;
  /** Multiplies the attacker's losses on a won attack. */
  winLossMult?: number;
  /** Gold off the price of each recruit (never below 1). */
  recruitDiscount?: number;
  /** Troop capacity added to every territory. */
  capFlat?: number;
  /** Troop capacity added per barracks or fort. */
  capPerBarracks?: number;
  /** Fixed defence added to every territory. */
  defFlat?: number;
  /** Multiplies what towers and fortresses add to defence. */
  towerMult?: number;
  /** Added per building of a family, on top of the building's own production. */
  family?: Partial<Record<BuildingFamily, Yield>>;
  /** Added per territory of a terrain. */
  terrain?: Partial<Record<TerrainType, Yield>>;
  /** Added by every territory held. */
  perTerritory?: Yield;
  /** Added by the capital. */
  capitalGold?: number;
  /** Materials added by every settlement at level 3 or above. */
  townMat?: number;
  /** Gold per turn for every two territories held. */
  goldPerTwo?: number;
  /** Percent added to the faction's whole income, after everything above. */
  incomePct?: { gold?: number; food?: number; mat?: number };
  /** Multiplies troop upkeep. */
  upkeepMult?: number;
  /** Starvation kills half as many troops. */
  starveHalf?: boolean;
  /** Percent off the materials a settlement level costs. */
  levelMatPct?: number;
  /** Percent off the population a settlement level needs. */
  levelPopPct?: number;
  /** Extra lots per resource at the exchange each turn. */
  tradeLots?: number;
  /** Action points a march farther than next door costs. The lowest wins. */
  moveFarAp?: number;
  /** Lifts the fog of war for good. */
  seeAll?: boolean;
  /** Influence off the price of annexing a neutral. */
  annexDiscount?: number;
  /** Action points added every turn. */
  apBonus?: number;
  /** Percent off the gold and materials every technology costs. */
  researchPct?: number;
}

export interface TechDef {
  id: string;
  name: string;
  branch: TechBranch;
  /** The era, 1 to 5. The classic tree uses 1 to 4. */
  tier: 1 | 2 | 3 | 4 | 5;
  /** Every one of these must be researched first. */
  prereqs: string[];
  /** And, when present, at least one of these. */
  anyOf?: string[];
  /** A choice of one: researching any technology of a fork closes the rest of it. */
  fork?: ForkId;
  /** The expanded tree's research victory: researching it wins (alternative victories on). */
  capstone?: boolean;
  cost: { gold: number; mat: number };
  desc: string;
  fx: TechFx;
}

export const FORKS: Record<ForkId, { name: string; desc: string }> = {
  doctrine: { name: 'Military doctrine', desc: 'Attack harder or hold harder. Choose one; the other closes for good.' },
  economy: { name: 'Economic model', desc: 'Back your farms, your mines or your markets. Choose one; the others close for good.' },
  government: { name: 'Government', desc: 'How the realm is ruled. Choose one; the others close for good.' },
};

export const BRANCH_LABELS: Record<TechBranch, string> = {
  military: 'Military',
  economic: 'Economic',
  expansion: 'Expansion',
};

export const BRANCH_ORDER: TechBranch[] = ['military', 'economic', 'expansion'];

export const ERA_NAMES = ['', 'Foundations', 'Kingdoms', 'Statecraft', 'Industry', 'Ascendancy'] as const;

// ---------------------------------------------------------------------------
// Shared technologies: the same effect in both trees
// ---------------------------------------------------------------------------

const FX = {
  iron_will: { attackAp: 1 },
  siege_craft: { attackMult: 1.25 },
  war_doctrine: { failKill: 3 },
  total_war: { winLossMult: 0.6 },
  trade_routes: { goldPerTwo: 1 },
  industrialisation: { family: { mine: { mat: 1 } } },
  granaries: { upkeepMult: 0.75, starveHalf: true },
  market_dominance: { family: { market: { gold: 2 } } },
  cartography: { seeAll: true },
  colonisation: { annexDiscount: 8 },
  fortifications: { towerMult: 1.5 },
  grand_strategy: { apBonus: 1 },
} satisfies Record<string, TechFx>;

const DESC = {
  iron_will: 'Attacks cost 1 action point instead of 2.',
  siege_craft: '+25% attack strength.',
  war_doctrine: 'Failed attacks kill 3 more defenders.',
  total_war: 'Losses on a victory are cut by 40%.',
  trade_routes: '+1 gold per turn for every 2 territories held.',
  industrialisation: 'Every mine, deep mine and foundry gives +1 material.',
  granaries: 'Troop upkeep cut by a quarter, and starvation halved.',
  market_dominance: 'Every market and grand market gives +2 gold.',
  cartography: 'Lifts the fog of war for good.',
  colonisation: 'Annexing a neutral costs 12 influence instead of 20.',
  fortifications: 'Towers and fortresses defend 50% harder.',
  grand_strategy: '+1 action point every turn.',
} satisfies Record<keyof typeof FX, string>;

type SharedId = keyof typeof FX;
const NAMES: Record<SharedId, string> = {
  iron_will: 'Iron Will', siege_craft: 'Siege Craft', war_doctrine: 'War Doctrine', total_war: 'Total War',
  trade_routes: 'Trade Routes', industrialisation: 'Industrialisation', granaries: 'Supply Lines', market_dominance: 'Market Dominance',
  cartography: 'Cartography', colonisation: 'Colonisation', fortifications: 'Fortifications', grand_strategy: 'Grand Strategy',
};
const BRANCH: Record<SharedId, TechBranch> = {
  iron_will: 'military', siege_craft: 'military', war_doctrine: 'military', total_war: 'military',
  trade_routes: 'economic', industrialisation: 'economic', granaries: 'economic', market_dominance: 'economic',
  cartography: 'expansion', colonisation: 'expansion', fortifications: 'expansion', grand_strategy: 'expansion',
};

/** A shared technology placed in a tree: its own tier, prerequisites and price there. */
function shared(id: SharedId, tier: TechDef['tier'], prereqs: string[], gold: number, mat: number): TechDef {
  return { id, name: NAMES[id], branch: BRANCH[id], tier, prereqs, cost: { gold, mat }, desc: DESC[id], fx: FX[id] };
}

// ---------------------------------------------------------------------------
// The classic tree: exactly the original twelve
// ---------------------------------------------------------------------------

export const CLASSIC_TECHS: TechDef[] = [
  shared('iron_will', 1, [], 15, 8),
  shared('siege_craft', 2, ['iron_will'], 25, 15),
  shared('war_doctrine', 3, ['siege_craft'], 40, 25),
  shared('total_war', 4, ['war_doctrine'], 60, 40),
  shared('trade_routes', 1, [], 10, 12),
  shared('industrialisation', 2, ['trade_routes'], 20, 18),
  shared('granaries', 3, ['industrialisation'], 30, 25),
  shared('market_dominance', 4, ['granaries'], 50, 35),
  shared('cartography', 1, [], 12, 10),
  shared('colonisation', 2, ['cartography'], 20, 15),
  shared('fortifications', 3, ['colonisation'], 35, 22),
  shared('grand_strategy', 4, ['fortifications'], 55, 38),
];

// ---------------------------------------------------------------------------
// The expanded tree
// ---------------------------------------------------------------------------

const t = (def: Omit<TechDef, 'cost'> & { gold: number; mat: number }): TechDef => {
  const { gold, mat, ...rest } = def;
  return { ...rest, cost: { gold, mat } };
};

export const EXPANDED_TECHS: TechDef[] = [
  // Era I: Foundations. No prerequisites.
  t({ id: 'bronze_working', name: 'Bronze Working', branch: 'military', tier: 1, prereqs: [], gold: 12, mat: 8,
    desc: 'Recruits cost 1 gold less.', fx: { recruitDiscount: 1 } }),
  shared('iron_will', 1, [], 15, 8),
  t({ id: 'crop_rotation', name: 'Crop Rotation', branch: 'economic', tier: 1, prereqs: [], gold: 10, mat: 10,
    desc: 'Every farm, large farm and granary gives +1 food.', fx: { family: { farm: { food: 1 } } } }),
  shared('trade_routes', 1, [], 10, 12),
  t({ id: 'quarrying', name: 'Quarrying', branch: 'economic', tier: 1, prereqs: [], gold: 10, mat: 8,
    desc: 'Mountain and desert territories give +1 material.', fx: { terrain: { mountain: { mat: 1 }, desert: { mat: 1 } } } }),
  shared('cartography', 1, [], 12, 10),
  t({ id: 'masonry', name: 'Masonry', branch: 'expansion', tier: 1, prereqs: [], gold: 12, mat: 10,
    desc: 'Raising a settlement costs 20% fewer materials.', fx: { levelMatPct: 20 } }),

  // Era II: Kingdoms.
  shared('siege_craft', 2, ['iron_will'], 24, 16),
  t({ id: 'drill', name: 'Drill Yards', branch: 'military', tier: 2, prereqs: ['bronze_working'], gold: 20, mat: 16,
    desc: 'Every barracks and fort holds 4 more troops.', fx: { capPerBarracks: 4 } }),
  t({ id: 'irrigation', name: 'Irrigation', branch: 'economic', tier: 2, prereqs: ['crop_rotation'], gold: 18, mat: 14,
    desc: 'Plains and coast territories give +1 food.', fx: { terrain: { plains: { food: 1 }, coast: { food: 1 } } } }),
  shared('industrialisation', 2, ['quarrying'], 20, 18),
  t({ id: 'currency', name: 'Currency', branch: 'economic', tier: 2, prereqs: ['trade_routes'], gold: 20, mat: 14,
    desc: 'Every market and grand market gives +1 gold, and the exchange takes 2 more lots of each resource a turn.',
    fx: { family: { market: { gold: 1 } }, tradeLots: 2 } }),
  shared('colonisation', 2, ['cartography'], 20, 15),
  t({ id: 'seafaring', name: 'Seafaring', branch: 'expansion', tier: 2, prereqs: ['cartography'], gold: 18, mat: 14,
    desc: 'Coast territories give +2 gold and +1 food.', fx: { terrain: { coast: { gold: 2, food: 1 } } } }),
  t({ id: 'code_of_laws', name: 'Code of Laws', branch: 'expansion', tier: 2, prereqs: ['masonry'], gold: 20, mat: 14,
    desc: 'Your capital gives +4 gold, and settlement levels need a third less population.', fx: { capitalGold: 4, levelPopPct: 33 } }),

  // Era III: Statecraft. The three choices of one.
  t({ id: 'shock_doctrine', name: 'Shock Doctrine', branch: 'military', tier: 3, prereqs: ['siege_craft'], fork: 'doctrine', gold: 34, mat: 24,
    desc: '+15% attack strength, and losses on a victory cut by 15%.', fx: { attackMult: 1.15, winLossMult: 0.85 } }),
  t({ id: 'defence_in_depth', name: 'Defence in Depth', branch: 'military', tier: 3, prereqs: ['drill'], fork: 'doctrine', gold: 34, mat: 24,
    desc: 'Every territory you hold defends at +2.', fx: { defFlat: 2 } }),
  shared('war_doctrine', 3, ['siege_craft'], 36, 24),
  t({ id: 'agrarian_reform', name: 'Agrarian Reform', branch: 'economic', tier: 3, prereqs: ['irrigation'], fork: 'economy', gold: 36, mat: 26,
    desc: 'Every farm, large farm and granary gives +1 food and +1 population.', fx: { family: { farm: { food: 1, pop: 1 } } } }),
  t({ id: 'heavy_industry', name: 'Heavy Industry', branch: 'economic', tier: 3, prereqs: ['industrialisation'], fork: 'economy', gold: 36, mat: 26,
    desc: 'Every mine, deep mine and foundry gives +2 materials.', fx: { family: { mine: { mat: 2 } } } }),
  t({ id: 'mercantilism', name: 'Mercantilism', branch: 'economic', tier: 3, prereqs: ['currency'], fork: 'economy', gold: 36, mat: 26,
    desc: 'Every market and grand market gives +2 gold, and Trade Routes pays double.', fx: { family: { market: { gold: 2 } }, goldPerTwo: 1 } }),
  shared('granaries', 3, ['irrigation'], 30, 25),
  t({ id: 'banking', name: 'Banking', branch: 'economic', tier: 3, prereqs: ['currency'], gold: 34, mat: 24,
    desc: '+15% gold income.', fx: { incomePct: { gold: 15 } } }),
  shared('fortifications', 3, ['masonry'], 35, 22),
  t({ id: 'roads', name: 'Roads', branch: 'expansion', tier: 3, prereqs: ['masonry', 'cartography'], gold: 28, mat: 20,
    desc: 'A march farther than next door costs 1 action point instead of 2.', fx: { moveFarAp: 1 } }),
  t({ id: 'monarchy', name: 'Monarchy', branch: 'expansion', tier: 3, prereqs: ['code_of_laws'], fork: 'government', gold: 38, mat: 26,
    desc: 'Every territory holds 3 more troops, and troop upkeep is cut by a tenth.', fx: { capFlat: 3, upkeepMult: 0.9 } }),
  t({ id: 'republic', name: 'Republic', branch: 'expansion', tier: 3, prereqs: ['code_of_laws', 'trade_routes'], fork: 'government', gold: 38, mat: 26,
    desc: 'Every territory you hold gives +1 gold.', fx: { perTerritory: { gold: 1 } } }),
  t({ id: 'federation', name: 'Federation', branch: 'expansion', tier: 3, prereqs: ['code_of_laws', 'cartography'], fork: 'government', gold: 38, mat: 26,
    desc: 'Every territory you hold gives +1 food, and annexing a neutral costs 4 less influence.', fx: { perTerritory: { food: 1 }, annexDiscount: 4 } }),

  // Era IV: Industry.
  shared('total_war', 4, ['war_doctrine'], 55, 40),
  t({ id: 'conscription', name: 'Conscription', branch: 'military', tier: 4, prereqs: ['drill', 'granaries'], gold: 48, mat: 34,
    desc: 'Recruits cost 1 gold less, and every territory holds 2 more troops.', fx: { recruitDiscount: 1, capFlat: 2 } }),
  shared('market_dominance', 4, ['banking'], 50, 35),
  t({ id: 'steam_power', name: 'Steam Power', branch: 'economic', tier: 4, prereqs: ['industrialisation', 'roads'], gold: 50, mat: 36,
    desc: 'Every settlement at level 3 or above gives +2 materials.', fx: { townMat: 2 } }),
  shared('grand_strategy', 4, ['fortifications', 'roads'], 55, 38),

  // Era V: Ascendancy. The capstones: each needs work in the other two branches.
  t({ id: 'art_of_war', name: 'The Art of War', branch: 'military', tier: 5, prereqs: ['total_war', 'conscription', 'fortifications'], capstone: true, gold: 85, mat: 60,
    desc: '+20% attack strength. With alternative victories on, researching it wins the game.', fx: { attackMult: 1.2 } }),
  t({ id: 'golden_age', name: 'Golden Age', branch: 'economic', tier: 5, prereqs: ['market_dominance', 'steam_power', 'granaries', 'drill'], capstone: true, gold: 85, mat: 60,
    desc: '+20% gold, food and materials income. With alternative victories on, researching it wins the game.', fx: { incomePct: { gold: 20, food: 20, mat: 20 } } }),
  t({ id: 'pax_imperia', name: 'Pax Imperia', branch: 'expansion', tier: 5, prereqs: ['grand_strategy', 'seafaring', 'siege_craft', 'currency'], anyOf: ['monarchy', 'republic', 'federation'], capstone: true, gold: 85, mat: 60,
    desc: 'Every territory gives +1 gold and holds 3 more troops. Needs a government. With alternative victories on, researching it wins the game.',
    fx: { perTerritory: { gold: 1 }, capFlat: 3 } }),
];

export const TECH_TREES: Record<TechTreeId, TechDef[]> = { classic: CLASSIC_TECHS, expanded: EXPANDED_TECHS };

const index = (list: TechDef[]) => Object.fromEntries(list.map(d => [d.id, d])) as Record<string, TechDef>;
const BY_TREE: Record<TechTreeId, Record<string, TechDef>> = { classic: index(CLASSIC_TECHS), expanded: index(EXPANDED_TECHS) };

/**
 * Every technology in either tree, by id: for names, descriptions and effects, which are the same
 * in both trees. Prerequisites and prices differ between trees: read those through `techFor`.
 */
export const TECH_BY_ID: Record<string, TechDef> = { ...BY_TREE.expanded, ...BY_TREE.classic };

const own = (o: object, k: unknown): k is string => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

export const techTreeOf = (cfg: Pick<GameConfig, 'expandedTech'>): TechTreeId => (cfg.expandedTech === true ? 'expanded' : 'classic');
export const techsFor = (cfg: Pick<GameConfig, 'expandedTech'>): TechDef[] => TECH_TREES[techTreeOf(cfg)];
export function techFor(cfg: Pick<GameConfig, 'expandedTech'>, id: unknown): TechDef | undefined {
  const m = BY_TREE[techTreeOf(cfg)];
  return own(m, id) ? m[id] : undefined;
}

/** The technologies of one branch of a tree, in tier order (stable within a tier). */
export function branchTechs(cfg: Pick<GameConfig, 'expandedTech'>, branch: TechBranch): TechDef[] {
  return techsFor(cfg).filter(d => d.branch === branch).sort((a, b) => a.tier - b.tier);
}

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

/** The researched technology that closed this one's fork, or null if it is still open. */
export function closedBy(cfg: Pick<GameConfig, 'expandedTech'>, research: readonly string[], d: TechDef): TechDef | null {
  if (!d.fork || research.includes(d.id)) return null;
  const tree = techsFor(cfg);
  for (const id of research) {
    const o = tree.find(x => x.id === id);
    if (o && o.fork === d.fork && o.id !== d.id) return o;
  }
  return null;
}

const names = (ids: string[]) => {
  const n = ids.map(id => TECH_BY_ID[id]?.name ?? id);
  return n.length <= 1 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
};

/**
 * Why this technology cannot be researched yet on grounds of the tree alone (prerequisites and
 * forks; not price, action points or whether it is done), or null.
 */
export function treeProblem(cfg: Pick<GameConfig, 'expandedTech'>, research: readonly string[], d: TechDef): string | null {
  const shut = closedBy(cfg, research, d);
  if (shut) return `Closed: you chose ${shut.name} for your ${FORKS[d.fork!].name.toLowerCase()}.`;
  const missing = d.prereqs.filter(id => !research.includes(id));
  if (missing.length) return `Research ${names(missing)} first.`;
  if (d.anyOf && !d.anyOf.some(id => research.includes(id))) {
    const n = d.anyOf.map(id => TECH_BY_ID[id]?.name ?? id);
    return `Needs one of ${n.slice(0, -1).join(', ')} or ${n[n.length - 1]}.`;
  }
  return null;
}

/** Open, unresearched and with every prerequisite met (price and action points aside). */
export const techReady = (cfg: Pick<GameConfig, 'expandedTech'>, research: readonly string[], d: TechDef) =>
  !research.includes(d.id) && treeProblem(cfg, research, d) === null;

// ---------------------------------------------------------------------------
// Research victory and progress
// ---------------------------------------------------------------------------

/** The branch this research list has won with, or null. Classic: a whole branch. Expanded: a capstone. */
export function researchWinBranch(cfg: Pick<GameConfig, 'expandedTech'>, research: readonly string[]): TechBranch | null {
  if (techTreeOf(cfg) === 'classic') {
    for (const b of BRANCH_ORDER) if (branchTechs(cfg, b).every(d => research.includes(d.id))) return b;
    return null;
  }
  for (const d of EXPANDED_TECHS) if (d.capstone && research.includes(d.id)) return d.branch;
  return null;
}

/**
 * Every technology the branch's research victory needs, itself included. Classic: the branch.
 * Expanded: the capstone and all it rests on; a choice of several (`anyOf`) counts the one
 * researched, or else the first still open.
 */
export function victoryPath(cfg: Pick<GameConfig, 'expandedTech'>, research: readonly string[], branch: TechBranch): string[] {
  if (techTreeOf(cfg) === 'classic') return branchTechs(cfg, branch).map(d => d.id);
  const cap = EXPANDED_TECHS.find(d => d.capstone && d.branch === branch);
  if (!cap) return [];
  const out = new Set<string>();
  const visit = (id: string) => {
    if (out.has(id)) return;
    const d = BY_TREE.expanded[id];
    if (!d) return;
    out.add(id);
    d.prereqs.forEach(visit);
    if (d.anyOf) {
      const pick = d.anyOf.find(x => research.includes(x)) ?? d.anyOf.find(x => !closedBy(cfg, research, BY_TREE.expanded[x]));
      if (pick) visit(pick);
    }
  };
  visit(cap.id);
  return [...out];
}

/** How far along each branch's research victory a research list is. */
export function researchProgress(cfg: Pick<GameConfig, 'expandedTech'>, research: readonly string[]): Array<{ branch: TechBranch; have: number; need: number }> {
  return BRANCH_ORDER.map(branch => {
    const path = victoryPath(cfg, research, branch);
    return { branch, have: path.filter(id => research.includes(id)).length, need: path.length };
  });
}

// ---------------------------------------------------------------------------
// Effects
// ---------------------------------------------------------------------------

export interface Effects {
  attackMult: number;
  attackAp: number | null;
  failKill: number;
  winLossMult: number;
  recruitDiscount: number;
  capFlat: number;
  capPerBarracks: number;
  defFlat: number;
  towerMult: number;
  family: Record<BuildingFamily, Required<Yield>>;
  terrain: Record<TerrainType, Required<Yield>>;
  perTerritory: Required<Yield>;
  capitalGold: number;
  townMat: number;
  goldPerTwo: number;
  incomePct: { gold: number; food: number; mat: number };
  upkeepMult: number;
  starveHalf: boolean;
  levelMatPct: number;
  levelPopPct: number;
  tradeLots: number;
  moveFarAp: number | null;
  seeAll: boolean;
  annexDiscount: number;
  apBonus: number;
  researchPct: number;
}

const zero = (): Required<Yield> => ({ gold: 0, food: 0, mat: 0, pop: 0 });
const addYield = (to: Required<Yield>, y: Yield | undefined) => {
  if (!y) return;
  to.gold += y.gold ?? 0;
  to.food += y.food ?? 0;
  to.mat += y.mat ?? 0;
  to.pop += y.pop ?? 0;
};

function sum(research: readonly string[]): Effects {
  const e: Effects = {
    attackMult: 1, attackAp: null, failKill: 0, winLossMult: 1, recruitDiscount: 0, capFlat: 0, capPerBarracks: 0,
    defFlat: 0, towerMult: 1,
    family: { farm: zero(), mine: zero(), barracks: zero(), market: zero(), tower: zero() },
    terrain: { plains: zero(), forest: zero(), mountain: zero(), coast: zero(), desert: zero() },
    perTerritory: zero(), capitalGold: 0, townMat: 0, goldPerTwo: 0, incomePct: { gold: 0, food: 0, mat: 0 },
    upkeepMult: 1, starveHalf: false, levelMatPct: 0, levelPopPct: 0, tradeLots: 0, moveFarAp: null, seeAll: false,
    annexDiscount: 0, apBonus: 0, researchPct: 0,
  };
  for (const id of research) {
    const fx = id.startsWith(LEADER_FX_PREFIX)
      ? LEADER_BY_ID[id.slice(LEADER_FX_PREFIX.length)]?.trait.fx
      : id.startsWith(WONDER_FX_PREFIX)
        ? WONDER_BY_ID[id.slice(WONDER_FX_PREFIX.length)]?.fx
        : own(TECH_BY_ID, id) ? TECH_BY_ID[id].fx : undefined;
    if (!fx) continue;
    if (fx.attackMult) e.attackMult *= fx.attackMult;
    if (fx.attackAp !== undefined) e.attackAp = Math.min(e.attackAp ?? Infinity, fx.attackAp);
    e.failKill += fx.failKill ?? 0;
    if (fx.winLossMult) e.winLossMult *= fx.winLossMult;
    e.recruitDiscount += fx.recruitDiscount ?? 0;
    e.capFlat += fx.capFlat ?? 0;
    e.capPerBarracks += fx.capPerBarracks ?? 0;
    e.defFlat += fx.defFlat ?? 0;
    if (fx.towerMult) e.towerMult *= fx.towerMult;
    for (const [k, y] of Object.entries(fx.family ?? {}) as Array<[BuildingFamily, Yield]>) addYield(e.family[k], y);
    for (const [k, y] of Object.entries(fx.terrain ?? {}) as Array<[TerrainType, Yield]>) addYield(e.terrain[k], y);
    addYield(e.perTerritory, fx.perTerritory);
    e.capitalGold += fx.capitalGold ?? 0;
    e.townMat += fx.townMat ?? 0;
    e.goldPerTwo += fx.goldPerTwo ?? 0;
    e.incomePct.gold += fx.incomePct?.gold ?? 0;
    e.incomePct.food += fx.incomePct?.food ?? 0;
    e.incomePct.mat += fx.incomePct?.mat ?? 0;
    if (fx.upkeepMult) e.upkeepMult *= fx.upkeepMult;
    if (fx.starveHalf) e.starveHalf = true;
    e.levelMatPct += fx.levelMatPct ?? 0;
    e.levelPopPct += fx.levelPopPct ?? 0;
    e.tradeLots += fx.tradeLots ?? 0;
    if (fx.moveFarAp !== undefined) e.moveFarAp = Math.min(e.moveFarAp ?? Infinity, fx.moveFarAp);
    if (fx.seeAll) e.seeAll = true;
    e.annexDiscount += fx.annexDiscount ?? 0;
    e.apBonus += fx.apBonus ?? 0;
    e.researchPct += fx.researchPct ?? 0;
  }
  return e;
}

// Research lists are replaced, never edited, when a technology lands, so the list itself is a
// sound cache key. The AI reads production thousands of times a turn.
// ---------------------------------------------------------------------------
// Effect lists: research plus a leader's trait and wonders held
// ---------------------------------------------------------------------------

/**
 * Everything that changes a faction's numbers: its research, and its leader's trait when the
 * leaders rule is on. Branded so the compiler refuses a bare research list wherever a number is
 * computed: a call site that forgot the trait would show the wrong figure, silently. Build one
 * with `fxOf(faction)`; tests and previews of a hypothetical list use `fxList(ids)`.
 */
export type FxList = readonly string[] & { readonly __fxList: true };

const NONE = Object.freeze([]) as unknown as FxList;
const withLeader = new WeakMap<readonly string[], Map<string, FxList>>();

/** A literal list of research ids (and `leader:` ids) as an effect list. Tests and previews. */
export const fxList = (ids: readonly string[]): FxList => ids as FxList;

/**
 * A faction's effect list. Without a leader it is the research array itself, so the effects cache
 * holds exactly as before. With one, a single combined array per research list and leader, cached,
 * so it too is a stable key. Neutrals and missing factions share one empty list.
 */
export function fxOf(f: Pick<FactionState, 'research' | 'leader' | 'wonders'> | undefined | null): FxList {
  if (!f) return NONE;
  const wonders = f.wonders ?? [];
  if (!f.leader && !wonders.length) return f.research as unknown as FxList;
  // Keyed by the research array, then by leader and wonders; all three are replaced, never edited.
  let m = withLeader.get(f.research);
  if (!m) { m = new Map(); withLeader.set(f.research, m); }
  const key = `${f.leader ?? ''}|${wonders.join(',')}`;
  let list = m.get(key);
  if (!list) {
    list = Object.freeze([
      ...(f.leader ? [LEADER_FX_PREFIX + f.leader] : []),
      ...wonders.map(w => WONDER_FX_PREFIX + w),
      ...f.research,
    ]) as unknown as FxList;
    m.set(key, list);
  }
  return list;
}

/** What this technology costs this faction: its price, less any research discount (a wonder). */
export function techCostFor(f: Pick<FactionState, 'research' | 'leader' | 'wonders'> | undefined | null, d: TechDef): { gold: number; mat: number } {
  const pct = Math.min(90, effectsOf(fxOf(f)).researchPct);
  if (!pct) return d.cost;
  return { gold: Math.ceil((d.cost.gold * (100 - pct)) / 100), mat: Math.ceil((d.cost.mat * (100 - pct)) / 100) };
}

const cache = new WeakMap<readonly string[], Effects>();

/** What an effect list adds up to. The result is shared and frozen. */
export function effectsOf(research: FxList = NONE): Effects {
  let e = cache.get(research);
  if (!e) {
    e = sum(research);
    // Shared by every caller with this list: frozen, so a stray assignment throws in strict mode
    // instead of quietly changing another faction's numbers.
    for (const y of Object.values(e.family)) Object.freeze(y);
    for (const y of Object.values(e.terrain)) Object.freeze(y);
    Object.freeze(e.family); Object.freeze(e.terrain); Object.freeze(e.perTerritory); Object.freeze(e.incomePct);
    Object.freeze(e);
    cache.set(research, e);
  }
  return e;
}
