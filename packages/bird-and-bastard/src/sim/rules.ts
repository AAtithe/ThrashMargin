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
export const yearOf = (tick: number) => FIRST_YEAR + Math.floor(tick / YEAR);

export const GOODS: readonly Good[] = ['timber', 'boards', 'stone', 'oats', 'meal', 'bread', 'fish', 'peat'];
export const GOOD_NAME: Record<Good, string> = {
  timber: 'timber', boards: 'boards', stone: 'stone', oats: 'oats', meal: 'meal', bread: 'havver bread', fish: 'fish', peat: 'peat',
};
/** Eaten in this order. Meal is boiled as pottage when there is nothing better: it keeps a house alive, but not for so long. */
export const FOOD: readonly Good[] = ['bread', 'fish', 'meal'];
export const noStock = (): Stock => ({ timber: 0, boards: 0, stone: 0, oats: 0, meal: 0, bread: 0, fish: 0, peat: 0 });

/** Loads a flag holds before it blocks. */
export const FLAG_CAP = 8;
/** A store sends no more out while this many wait at its flag, so goods can still come in. */
export const STORE_OUT_CAP = 5;
/** Ticks to walk one step on level road; each unit of height adds SLOPE_TICKS, up to three times the time. */
export const STEP = 10;
export const SLOPE_TICKS = 4;
export const STEP_MAX = 30;
/** Wet ground (moss, ford, beck) adds this. */
export const WET_TICKS = 6;
/** Off the road, going out from a workplace. */
export const OFFROAD_STEP = 8;
/** A carrier with no work for this long goes back to the free hands, and another comes when a load waits. */
export const CARRIER_REST = 200;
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
  near?: { what: 'water' | 'moss' | 'rock' | 'trees'; within: number };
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
};
/** The order the build list shows. The hall is never built. */
export const BUILDABLE: readonly Kind[] = ['cottage', 'woodcutter', 'sawpit', 'quarry', 'farm', 'mill', 'bakehouse', 'peat', 'fishery', 'coppice', 'store'];
/** The steepest step to a neighbour a building of each size will stand on. */
export const MAX_SLOPE = { 1: 3, 2: 2, 3: 1 } as const;

/** Ticks for one load at full staff (§7: 24 boards, 36 meal and 36 bread a year). */
export const WORK_TICKS: Partial<Record<Kind, number>> = { sawpit: 100, mill: 66, bakehouse: 66 };
/** Ticks spent at the far end of a trip out. */
export const ACT_TICKS: Partial<Record<Kind, number>> = { woodcutter: 95, coppice: 60, quarry: 110, peat: 55, fishery: 300 };
/** One load of peat bakes this many loads of bread. */
export const BREAD_PER_PEAT = 9;
export const FIELDS_PER_FARM = 6;
/** Quarter-loads an acre-strip gives, times the harvest (3, 4 or 5): 8 at 4 is two loads. */
export const FIELD_YIELD = 2;
export const TREE_GROWS = 2400;
export const ROCK_LOADS = 12;

/** A household eats a load this often, and tries again this often when there is none. */
export const MEAL_EVERY = 1200;
export const POTTAGE_EVERY = 800;
export const HUNGRY_AGAIN = 150;
/** Incomers look for an empty dwelling this often. */
export const INCOMERS_EVERY = 200;

export const MAP_DIMS: Record<MapSize, { w: number; h: number; label: string }> = {
  hamlet: { w: 64, h: 48, label: 'One valley floor (64 by 48)' },
  dale: { w: 96, h: 60, label: 'A dale (96 by 60)' },
  wide: { w: 128, h: 72, label: 'A long dale (128 by 72)' },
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

export type PresetId = 'story' | 'plain';
/** Every preset states every rule (CLAUDE.md, invariant 3); scripts/drive.ts compares the key sets. */
export const PRESETS: Record<PresetId, { label: string; blurb: string; setup: Setup }> = {
  story: { label: 'The Heiress, 1345', blurb: 'Six households, six years, and the pestilence in the fourth. The best way to learn.', setup: { mode: 'story', size: 'hamlet', difficulty: 'gentle', pestilence: true, weather: true, manor: true } },
  plain: { label: 'Plain', blurb: 'Roads, goods and households on a dale of your own. No pestilence, no silver, no bad years, no end.', setup: { mode: 'plain', size: 'dale', difficulty: 'fair', pestilence: false, weather: false, manor: false } },
};

/**
 * Silver, in pence. Starting values: dalegarth-design.md §7a. Tools are what the dale cannot make for itself until it
 * has a smithy, paid for when a building is begun.
 */
export const TOOLS: Partial<Record<Kind, number>> = { woodcutter: 6, sawpit: 12, quarry: 12, farm: 24, mill: 48, fishery: 6, bakehouse: 6 };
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
export const PRICE: Record<Good, number> = { timber: 6, boards: 12, stone: 8, oats: 12, meal: 17, bread: 24, fish: 14, peat: 6 };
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
