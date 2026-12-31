/**
 * The numbers, in one place. Ten ticks a second at Normal speed; a season is 600 ticks (a minute) and a
 * year 2,400. Tick 0 is Lady Day, 25 March 1345: spring. The starting values are dalegarth-design.md §7.
 */
import type { Difficulty, Good, Kind, MapSize, Rent, Setup, Stock, Wage } from './types';

export const TICKS_PER_SECOND = 10;
export const SEASON = 600;
export const YEAR = 2400;
export const FIRST_YEAR = 1345;
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export const seasonOf = (tick: number) => Math.floor(tick / SEASON) % 4;
/** A word with the article it takes: an honour, a hamlet, and archery butts with none. */
export const an = (w: string): string => (/butts$/i.test(w) ? w : `${/^(?:[aeiou]|hono)/i.test(w) ? 'an' : 'a'} ${w}`);
export const yearOf = (tick: number) => FIRST_YEAR + Math.floor(tick / YEAR);

export const GOODS: readonly Good[] = ['timber', 'boards', 'stone', 'oats', 'meal', 'bread', 'fish', 'peat',
  'slate', 'barley', 'hay', 'wool', 'hides', 'ore', 'charcoal', 'malt', 'web', 'cloth', 'leather', 'iron', 'dairy', 'meat', 'ale', 'tools', 'arms'];
/** The eight a dale without growth knows. */
export const FIRST_GOODS = GOODS.slice(0, 8);
export const GOOD_NAME: Record<Good, string> = {
  timber: 'timber', boards: 'boards', stone: 'stone', oats: 'oats', meal: 'meal', bread: 'havver bread', fish: 'fish', peat: 'peat',
  slate: 'slate', barley: 'barley', hay: 'hay', wool: 'wool', hides: 'hides', ore: 'iron ore', charcoal: 'charcoal', malt: 'malt', web: 'cloth web', cloth: 'cloth', leather: 'leather', iron: 'iron', dairy: 'butter and cheese', meat: 'meat', ale: 'ale', tools: 'tools', arms: 'arms',
};
/** So much of a good, as it is said in a list: "8 boards", and of one, "1 load of boards". Whatever counts goods for a reader goes through this. */
export const someOf = (n: number, g: Good): string => (n === 1 ? `1 load of ${GOOD_NAME[g]}` : `${n} ${GOOD_NAME[g]}`);
/** Eaten in this order. Meal is boiled as pottage when there is nothing better: it keeps a house alive, but not for so long. */
export const FOOD: readonly Good[] = ['bread', 'fish', 'dairy', 'meat', 'meal'];
export const noStock = (): Stock => { const s = {} as Stock; for (const g of GOODS) s[g] = 0; return s; };

/** Loads a flag holds before it blocks. */
export const FLAG_CAP = 8;
/** A store sends no more out while this many wait at its flag, so goods can still come in. */
export const STORE_OUT_CAP = 5;
/** Ticks to walk one step on level road; each unit of height adds SLOPE_TICKS, up to three times the time. */
export const STEP = 10;
export const SLOPE_TICKS = 4;
export const STEP_MAX = 30;
/** The same on a stoned track, which a township can lay: a load of stone to so many steps of path. */
export const TRACK_STEP = 6;
export const TRACK_SLOPE = 2;
export const TRACK_STEPS = 2;
export const TRACK_TIER = 1;
/** Wet ground (moss, ford, beck) adds this. */
export const WET_TICKS = 6;
/** Off the road, going out from a workplace. */
export const OFFROAD_STEP = 8;
/** A carrier with no work for this long goes back to the free hands, and another comes when a load waits. */
export const CARRIER_REST = 200;
export const CARRIER_REST_SHORT = 60;
/**
 * A carrier turned away this many times (five ticks apart), in a dale with growth, sets his load down on the full flag
 * all the same. Flags can fill in a ring, each waiting on the next, and once stood so for fifty years; as every load only
 * ever moves nearer to where it is going, this is enough to clear any ring there can be.
 */
export const JAM_TRIES = 24;
/** The same in a small dale, where it takes two seasons: nothing but a true gridlock stands so long. */
export const GRIDLOCK_TRIES = 240;
/** In a dale with growth: how many paths ahead of a load are manned for it. */
export const CALL_AHEAD = 3;
/** A mill, oven or saw with nothing to work on lets its hands go after this long. */
export const IDLE_REST = 200;
/** How often goods are sent for and hands found work. */
export const LOGISTICS_EVERY = 10;
/** Ticks to build in one unit of material. */
export const BUILD_TICKS = 55;

export interface BuildingRule {
  name: string;
  /** One line for the build list. */
  does: string;
  cost: Partial<Stock>;
  staff: number;
  /** 1 small, 2 middling, 3 large: the slope it can stand on and the room it needs. */
  size: 1 | 2 | 3;
  /** Goods taken in, with the most it keeps by it. */
  takes: Partial<Stock>;
  gives: Good | null;
  /** What it must stand near, and how near in steps. */
  near?: { what: 'water' | 'moss' | 'rock' | 'trees' | 'crag' | 'fell' | 'meadow'; within: number };
  /** The tier that opens it, in a dale with growth. Those without one are the first twelve, open to all. */
  tier?: number;
}

export const RULES: Record<Kind, BuildingRule> = {
  hall: { name: 'Austhwaite Hall', does: 'Your house, and the first store', cost: {}, staff: 0, size: 3, takes: {}, gives: null },
  cottage: { name: 'Cottage', does: 'A household: two or three pairs of hands', cost: { boards: 3, stone: 1 }, staff: 0, size: 1, takes: {}, gives: null },
  woodcutter: { name: 'Woodcutter', does: 'Fells the nearest trees', cost: { timber: 2 }, staff: 1, size: 1, takes: {}, gives: 'timber', near: { what: 'trees', within: 7 } },
  coppice: { name: 'Coppicer', does: 'Plants trees, so the wood lasts', cost: { timber: 2 }, staff: 1, size: 1, takes: {}, gives: null },
  sawpit: { name: 'Sawpit', does: 'Timber into boards', cost: { timber: 3 }, staff: 2, size: 2, takes: { timber: 4 }, gives: 'boards' },
  quarry: { name: 'Quarry', does: 'Cuts stone from an outcrop', cost: { boards: 2 }, staff: 1, size: 1, takes: {}, gives: 'stone', near: { what: 'rock', within: 5 } },
  farm: { name: 'Farm', does: 'Oats, all at harvest', cost: { boards: 3, stone: 2 }, staff: 2, size: 3, takes: {}, gives: 'oats' },
  mill: { name: 'Corn mill', does: 'Oats into meal', cost: { boards: 4, stone: 3 }, staff: 1, size: 2, takes: { oats: 6 }, gives: 'meal', near: { what: 'water', within: 2 } },
  bakehouse: { name: 'Bakehouse', does: 'Meal into bread, with a peat fire', cost: { boards: 2, stone: 3 }, staff: 1, size: 2, takes: { meal: 6, peat: 2 }, gives: 'bread' },
  peat: { name: 'Peat cutting', does: 'Cuts fuel in spring and summer', cost: { boards: 2 }, staff: 1, size: 1, takes: {}, gives: 'peat', near: { what: 'moss', within: 4 } },
  fishery: { name: 'Fishery', does: 'Fish from the river, a little all year', cost: { boards: 2 }, staff: 1, size: 1, takes: {}, gives: 'fish', near: { what: 'water', within: 2 } },
  store: { name: 'Storehouse', does: 'Holds goods, and shortens every journey near it', cost: { boards: 4, stone: 3 }, staff: 0, size: 2, takes: {}, gives: null },
  chapel: { name: 'Chapel', does: 'Lifts every heart near it, more as it is raised', cost: { boards: 4, stone: 5 }, staff: 0, size: 2, takes: {}, gives: null, tier: 0 },
  meadow: { name: 'Hay meadow', does: 'Mows hay by the water in summer and autumn', cost: { boards: 2 }, staff: 1, size: 1, takes: {}, gives: 'hay', near: { what: 'meadow', within: 4 }, tier: 0 },
  sheepfold: { name: 'Sheepfold', does: 'Wool, and a little meat, off the fell', cost: { stone: 4 }, staff: 1, size: 1, takes: {}, gives: 'wool', near: { what: 'fell', within: 4 }, tier: 0 },
  vaccary: { name: 'Vaccary', does: 'Butter, cheese, meat and hides, from hay', cost: { boards: 4, stone: 3 }, staff: 2, size: 2, takes: { hay: 4 }, gives: 'dairy', tier: 1 },
  malthouse: { name: 'Malthouse', does: 'Barley into malt', cost: { boards: 3, stone: 3 }, staff: 1, size: 2, takes: { barley: 4 }, gives: 'malt', tier: 1 },
  brewhouse: { name: 'Brewhouse', does: 'Malt into ale, for the feasts', cost: { boards: 3, stone: 3 }, staff: 1, size: 2, takes: { malt: 4, peat: 2 }, gives: 'ale', tier: 1 },
  weaver: { name: 'Weaver', does: 'Wool into cloth web', cost: { boards: 4, stone: 2 }, staff: 2, size: 2, takes: { wool: 6 }, gives: 'web', tier: 1 },
  bridge: { name: 'Bridge', does: 'Carries paths dry over the river', cost: { timber: 6, stone: 4 }, staff: 0, size: 1, takes: {}, gives: null, tier: 1 },
  fulling: { name: 'Fulling mill', does: 'Web into finished cloth', cost: { boards: 4, stone: 4 }, staff: 1, size: 2, takes: { web: 4 }, gives: 'cloth', near: { what: 'water', within: 2 }, tier: 2 },
  tannery: { name: 'Tannery', does: 'Hides into leather', cost: { boards: 3, stone: 2 }, staff: 1, size: 2, takes: { hides: 4 }, gives: 'leather', near: { what: 'water', within: 3 }, tier: 2 },
  slate: { name: 'Crag quarry', does: 'Slate and building stone, off the fellside', cost: { boards: 3 }, staff: 1, size: 1, takes: {}, gives: 'slate', near: { what: 'crag', within: 5 }, tier: 1 },
  ironpit: { name: 'Iron pit', does: 'Red ore from the fellside', cost: { boards: 4 }, staff: 1, size: 1, takes: {}, gives: 'ore', near: { what: 'crag', within: 5 }, tier: 2 },
  charcoal: { name: 'Charcoal pitstead', does: 'Timber into charcoal', cost: { timber: 2 }, staff: 1, size: 1, takes: { timber: 4 }, gives: 'charcoal', tier: 2 },
  bloomery: { name: 'Bloomery', does: 'Ore and charcoal into iron', cost: { boards: 3, stone: 6 }, staff: 2, size: 2, takes: { ore: 4, charcoal: 3 }, gives: 'iron', tier: 2 },
  smithy: { name: 'Smithy', does: 'Iron into tools, or arms', cost: { boards: 3, stone: 4 }, staff: 1, size: 2, takes: { iron: 3, charcoal: 2 }, gives: 'tools', tier: 2 },
  stable: { name: 'Pony stable', does: 'Breeds fell ponies for the busiest paths', cost: { boards: 4, stone: 2 }, staff: 1, size: 2, takes: { hay: 4, leather: 1 }, gives: null, tier: 2 },
  market: { name: 'Market', does: 'Doubles what the packmen will carry', cost: { boards: 3, stone: 6 }, staff: 0, size: 2, takes: {}, gives: null, tier: 2 },
  quay: { name: 'Quay', does: 'Boats to the sea: twice the trade again, at better prices', cost: { boards: 8, stone: 8 }, staff: 0, size: 2, takes: {}, gives: null, near: { what: 'water', within: 2 }, tier: 3 },
  pele: { name: 'Pele tower', does: 'Shuts people, stock and stores up out of raiders’ reach', cost: { boards: 3, stone: 8 }, staff: 0, size: 2, takes: {}, gives: null, tier: 1 },
  watch: { name: 'Beacon', does: 'Sees raiders coming, the farther the higher it stands; the old men keep it', cost: { timber: 4, stone: 2 }, staff: 1, size: 1, takes: {}, gives: null, tier: 1 },
  butts: { name: 'Archery butts', does: 'Makes bowmen, by the year and not before', cost: { timber: 3 }, staff: 0, size: 2, takes: {}, gives: null, tier: 1 },
};
/** The order the build list shows. The hall is never built. */
export const BUILDABLE: readonly Kind[] = ['cottage', 'woodcutter', 'sawpit', 'quarry', 'farm', 'mill', 'bakehouse', 'peat', 'fishery', 'coppice', 'store',
  'chapel', 'meadow', 'sheepfold', 'vaccary', 'malthouse', 'brewhouse', 'weaver', 'slate', 'bridge', 'fulling', 'tannery', 'ironpit', 'charcoal', 'bloomery', 'smithy', 'stable', 'market', 'quay'];
/** Offered only where there are raids and feuds (setup.conflict). */
export const WAR_BUILDINGS: readonly Kind[] = ['pele', 'watch', 'butts'];
export const FIRST_BUILDINGS = BUILDABLE.slice(0, 11);
/** The steepest step to a neighbour a building of each size will stand on. */
export const MAX_SLOPE = { 1: 3, 2: 2, 3: 1 } as const;

/**
 * What every workshop does: so many of one good in (or none), with a load of fuel or feed to so many batches, makes the
 * next of its goods in turn. Ticks are at full staff and the first level (§7: 24 boards, 36 meal and 36 bread a year).
 */
export interface Recipe {
  in: Good | null;
  n: number;
  ticks: number;
  fuel?: { good: Good; per: number };
  out: readonly Good[];
}
export const RECIPES: Partial<Record<Kind, Recipe>> = {
  sawpit: { in: 'timber', n: 1, ticks: 100, out: ['boards'] },
  mill: { in: 'oats', n: 1, ticks: 66, out: ['meal'] },
  bakehouse: { in: 'meal', n: 1, ticks: 66, fuel: { good: 'peat', per: 9 }, out: ['bread'] },
  sheepfold: { in: null, n: 0, ticks: 170, out: ['wool', 'wool', 'wool', 'meat', 'wool', 'wool', 'wool'] },
  vaccary: { in: null, n: 0, ticks: 170, fuel: { good: 'hay', per: 2 }, out: ['dairy', 'dairy', 'meat', 'dairy', 'hides', 'dairy', 'dairy', 'meat', 'hides', 'dairy'] },
  malthouse: { in: 'barley', n: 1, ticks: 130, out: ['malt'] },
  brewhouse: { in: 'malt', n: 1, ticks: 130, fuel: { good: 'peat', per: 6 }, out: ['ale'] },
  weaver: { in: 'wool', n: 2, ticks: 260, out: ['web'] },
  fulling: { in: 'web', n: 1, ticks: 100, out: ['cloth'] },
  tannery: { in: 'hides', n: 1, ticks: 180, out: ['leather'] },
  charcoal: { in: 'timber', n: 1, ticks: 130, out: ['charcoal'] },
  bloomery: { in: 'ore', n: 2, ticks: 260, fuel: { good: 'charcoal', per: 1 }, out: ['iron'] },
  smithy: { in: 'iron', n: 1, ticks: 260, fuel: { good: 'charcoal', per: 2 }, out: ['tools'] },
  stable: { in: 'hay', n: 2, ticks: 500, fuel: { good: 'leather', per: 2 }, out: [] },
};
/** Workplaces that go out and bring home more than one thing, turn about. */
export const BRINGS: Partial<Record<Kind, readonly Good[]>> = { slate: ['stone', 'slate', 'stone'] };
/** Whether a kind of building ever makes a good. */
export const makes = (k: Kind, g: Good): boolean => RULES[k].gives === g || !!RECIPES[k]?.out.includes(g) || !!BRINGS[k]?.includes(g) || (k === 'smithy' && g === 'arms') || (k === 'farm' && g === 'barley');
export const WORK_TICKS: Partial<Record<Kind, number>> = Object.fromEntries(Object.entries(RECIPES).map(([k, r]) => [k, r!.ticks]));
/** Ticks spent at the far end of a trip out. */
export const ACT_TICKS: Partial<Record<Kind, number>> = { woodcutter: 95, coppice: 60, quarry: 110, peat: 55, fishery: 300, meadow: 40, slate: 170, ironpit: 120 };
export const FIELDS_PER_FARM = 6;
/** Quarter-loads an acre-strip gives, times the harvest (3, 4 or 5): 8 at 4 is two loads. */
export const FIELD_YIELD = 2;
export const TREE_GROWS = 2400;
export const ROCK_LOADS = 12;

/** A household eats a load this often, and tries again this often when there is none. */
export const MEAL_EVERY = 1200;
export const POTTAGE_EVERY = 800;
export const HUNGRY_AGAIN = 150;
/** Loads of oats that go to a meal ground at the hearth, in the story, when a house finds nothing better in store. */
export const QUERN = 2;
/** Incomers look for an empty dwelling this often. */
export const INCOMERS_EVERY = 200;

export const MAP_DIMS: Record<MapSize, { w: number; h: number; label: string; seats?: true }> = {
  hamlet: { w: 64, h: 48, label: 'One valley floor (64 by 48)' },
  dale: { w: 96, h: 60, label: 'A dale (96 by 60)' },
  wide: { w: 128, h: 72, label: 'A long dale (128 by 72)' },
  houses: { w: 256, h: 80, label: 'The land of four houses (256 by 80)', seats: true },
  lakes: { w: 192, h: 192, label: 'The Western Lakes', seats: true },
};

export const DIFFICULTY: Record<Difficulty, { label: string; blurb: string; start: Partial<Stock>; silver: number; death: number; goal: number }> = {
  gentle: { label: 'Gentle', blurb: 'A full store to begin with, and a lighter pestilence.', start: { timber: 16, boards: 20, stone: 16, bread: 18, oats: 6, peat: 12 }, silver: 480, death: 30, goal: 7 },
  fair: { label: 'Fair', blurb: 'A fair store. The first winter needs planning.', start: { timber: 12, boards: 14, stone: 12, bread: 14, oats: 6, peat: 8 }, silver: 420, death: 38, goal: 8 },
  hard: { label: 'Hard', blurb: 'A lean store and a cruel pestilence.', start: { timber: 9, boards: 9, stone: 9, bread: 11, oats: 3, peat: 5 }, silver: 330, death: 46, goal: 9 },
};
/** Shutting the dale takes this off the chance of each death, in a hundred. */
export const SHUT_SAVES = 14;
/** What the packmen leave if the road stays open. */
export const OPEN_GIFT: Partial<Stock> = { bread: 8, boards: 8 };

export type PresetId = 'saga' | 'story' | 'long' | 'houses' | 'plain' | 'rivals';
/** Every preset states every rule (CLAUDE.md, invariant 3); scripts/drive.ts compares the key sets. */
export const PRESETS: Record<PresetId, { label: string; blurb: string; setup: Setup }> = {
  saga: { label: 'The Stanleys, 1345 to 1485', blurb: 'Eight chapters on the Western Lakes, from six households to the field of Bosworth. The family dies and is succeeded, and what you build carries over. The first chapter teaches the game.', setup: { mode: 'story', size: 'lakes', difficulty: 'gentle', pestilence: true, weather: true, manor: true, growth: false, neighbours: 3, conflict: false, chapters: true, family: true, lords: true, open: false, rivals: 0 } },
  story: { label: 'The Heiress, 1345', blurb: 'Six households, six years, and the pestilence in the fourth. The first chapter by itself, on a smaller map.', setup: { mode: 'story', size: 'hamlet', difficulty: 'gentle', pestilence: true, weather: true, manor: true, growth: false, neighbours: 0, conflict: false, chapters: false, family: false, lords: false, open: false, rivals: 0 } },
  plain: { label: 'Plain', blurb: 'Roads, goods and households on a dale of your own. No pestilence, no silver, no bad years, no end.', setup: { mode: 'plain', size: 'dale', difficulty: 'fair', pestilence: false, weather: false, manor: false, growth: false, neighbours: 0, conflict: false, chapters: false, family: false, lords: false, open: false, rivals: 0 } },
  long: { label: 'The Long Dale', blurb: 'From hamlet to honour on a wide dale: iron, cloth, ponies, bridges and silver, with no pestilence and no end.', setup: { mode: 'plain', size: 'wide', difficulty: 'gentle', pestilence: false, weather: true, manor: true, growth: true, neighbours: 0, conflict: false, chapters: false, family: false, lords: false, open: false, rivals: 0 } },
  houses: { label: 'Four Houses', blurb: 'Your house and three neighbours on one valley: manors to wall in, buy, lease, marry into or go to law for.', setup: { mode: 'plain', size: 'houses', difficulty: 'gentle', pestilence: false, weather: true, manor: true, growth: true, neighbours: 3, conflict: true, chapters: false, family: true, lords: false, open: false, rivals: 0 } },
  rivals: { label: 'Rivals', blurb: 'Four houses, all alike, and a match for land: eight, fourteen or twenty years, and whoever holds the most of it has won.', setup: { mode: 'plain', size: 'houses', difficulty: 'gentle', pestilence: false, weather: true, manor: true, growth: true, neighbours: 3, conflict: true, chapters: false, family: false, lords: false, open: false, rivals: 14 } },
};

/**
 * Silver, in pence. Starting values: dalegarth-design.md §7a. Tools are what the dale cannot make for itself until it
 * has a smithy, paid for when a building is begun.
 */
export const TOOLS: Partial<Record<Kind, number>> = { woodcutter: 6, sawpit: 12, quarry: 12, farm: 24, mill: 48, fishery: 6, bakehouse: 6, meadow: 6, slate: 12, ironpit: 12, weaver: 18, fulling: 48, tannery: 12, bloomery: 24, smithy: 24, brewhouse: 12, malthouse: 6, market: 480 };
export const WAGES: Record<Wage, { label: string; pence: number; heart: number; says: string }> = {
  none: { label: 'None', pence: 0, heart: -20, says: 'Works for nothing' },
  custom: { label: 'By custom', pence: 1, heart: 0, says: '' },
  good: { label: 'Good', pence: 2, heart: 14, says: 'Well paid' },
};
export const RENTS: Record<Rent, { label: string; share: number; heart: number; says: string }> = {
  low: { label: 'Low', share: 3, heart: 8, says: 'A light rent' },
  custom: { label: 'By custom', share: 4, heart: 0, says: '' },
  high: { label: 'High', share: 6, heart: -18, says: 'A heavy rent' },
};
/** What a tenant owes a year by custom: silver, or loads of oats. */
export const SILVER_RENT = 60;
export const KIND_RENT = 4;
export const ENTRY_FINE = 12;
export const TAX_EACH = 5;
/** What the packmen give for a load. They ask half as much again. */
export const PRICE: Record<Good, number> = { timber: 6, boards: 12, stone: 8, oats: 12, meal: 17, bread: 24, fish: 14, peat: 6,
  slate: 10, barley: 12, hay: 5, wool: 16, hides: 14, ore: 8, charcoal: 8, malt: 18, web: 40, cloth: 60, leather: 34, iron: 50, dairy: 18, meat: 24, ale: 26, tools: 72, arms: 96 };
export const LOADS_A_VISIT = 8;
/** They come half way through spring, summer and autumn. */
export const PACKMEN_AT = 300;
/** Terms, once changed, stand for a year. */
export const TERMS_STAND = YEAR;
/** How often the reeve looks round for idle work, and the ticks a load takes from a workplace that sends a man out. */
export const IDLE_EVERY = 50;
export const OUT_TICKS = 200;

/** The chapter's dates, in ticks. */
export const WARNED_AT = 3 * YEAR + SEASON; // summer 1348
export const SICK_FROM = 4 * YEAR; // spring 1349
export const SICK_TO = 4 * YEAR + 2 * SEASON; // autumn 1349
export const INCOMERS_AGAIN = 4 * YEAR + 3 * SEASON;
export const CHAPTER_END = 6 * YEAR; // Lady Day 1351
/** The pestilence that a dale has next to fear, or had last: the great one, and on the Western Lakes that of 1369 after it, which took fewer. */
export interface Pestilence { warned: number; from: number; to: number; again: number; milder: number }
const FIRST_PLAGUE: Pestilence = { warned: WARNED_AT, from: SICK_FROM, to: SICK_TO, again: INCOMERS_AGAIN, milder: 0 };
const LATER_PLAGUE: Pestilence = { warned: 23 * YEAR + 2 * SEASON + 100, from: 24 * YEAR, to: 24 * YEAR + 2 * SEASON, again: 24 * YEAR + 3 * SEASON, milder: 12 };
export const plagueOf = (s: { tick: number; setup: Setup }): Pestilence => (s.setup.size === 'lakes' && s.tick >= CHAPTER_END + YEAR ? LATER_PLAGUE : FIRST_PLAGUE);

// ---------------------------------------------------------------------------------------------
// Growth (dalegarth-design.md §8).

export const TIERS = ['Hamlet', 'Township', 'Village', 'Market town', 'Honour'] as const;
export const MAX_LEVEL = 4;
/** What it takes to raise a building to each level. The hall takes twice as much. */
export const RAISE_COST: Record<number, Partial<Stock>> = {
  2: { timber: 2, stone: 2 },
  3: { boards: 2, stone: 2, slate: 2 },
  4: { boards: 2, slate: 3, iron: 1 },
};
export const LEVEL_NAME = ['', 'Turf and timber', 'Stone footings', 'Stone and slate', 'Limewash and slate'] as const;
/** The market's and the quay's shares of trade, in loads each way at a visit. */
export const MARKET_LOADS = 8;
export const QUAY_LOADS = 16;
/** On the Western Lakes, once the sea is open: what a haven of your own brings before there is a quay, by packhorse to the boats: loads each way at a visit, out of the quay's 16, and hundredths on what is given for goods, out of its 25. A second haven brings as much again, and a third nothing. */
export const HAVEN_LOADS = 4;
export const HAVEN_PRICE = 6;
export const HAVENS_MOST = 2;
/** Households to a load of ale at each quarter day's feast. */
export const ALE_SHARE = 5;
