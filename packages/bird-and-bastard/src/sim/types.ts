/** Every shape the simulation keeps. Whole numbers, strings and booleans only: see rules.ts for units. */

export type Good =
  | 'timber' | 'boards' | 'stone' | 'oats' | 'meal' | 'bread' | 'fish' | 'peat'
  // The goods of growth (D5), after the first eight so that everything that walks the list meets those first.
  | 'slate' | 'barley' | 'hay' | 'wool' | 'hides' | 'ore' | 'charcoal' | 'malt' | 'web' | 'cloth' | 'leather' | 'iron'
  | 'dairy' | 'meat' | 'ale' | 'tools' | 'arms';
export type Stock = Record<Good, number>;

export type Kind =
  | 'hall' | 'cottage' | 'woodcutter' | 'coppice' | 'sawpit' | 'quarry'
  | 'farm' | 'mill' | 'bakehouse' | 'peat' | 'fishery' | 'store'
  | 'chapel' | 'meadow' | 'sheepfold' | 'vaccary' | 'malthouse' | 'brewhouse' | 'weaver' | 'fulling' | 'tannery'
  | 'slate' | 'ironpit' | 'charcoal' | 'bloomery' | 'smithy' | 'stable' | 'bridge' | 'market' | 'quay';

export type Mode = 'story' | 'plain';
export type Difficulty = 'gentle' | 'fair' | 'hard';
export type MapSize = 'hamlet' | 'dale' | 'wide';

/** Every rule a game can switch, stated by every preset (rules.ts, PRESETS). */
export interface Setup {
  mode: Mode;
  size: MapSize;
  difficulty: Difficulty;
  /** The pestilence of 1348 to 1349, and the chapter's end in the spring of 1351. */
  pestilence: boolean;
  /** Good and poor harvests. */
  weather: boolean;
  /** Silver, tenures, contentment and the packmen (manor.ts). */
  manor: boolean;
  /** Tiers, raising buildings in place, ponies, bridges and the wider trades (growth.ts). */
  growth: boolean;
}

/** One load, on its way to a building. Never changed in place: a new object replaces it. */
export interface Load {
  g: Good;
  to: number;
  /** The road it waits for, when more than one would bring it nearer. Only in a dale with growth. */
  via?: number;
}

export interface Flag {
  id: number;
  node: number;
  goods: Load[];
}

/** The one carrier who owns a road. He stands at path[i], or is walking to path[i + dir] until t1. */
export interface Carrier {
  i: number;
  /** The place on the path he is making for. */
  to: number;
  t0: number;
  t1: number;
  load: Load | null;
  /** What his pony carries beside, when the road has one. */
  second: Load | null;
  /** The tick he last had work, for sending him home after a season without any. */
  busy: number;
  /** Standing at a full flag with a load he cannot put down. */
  stuck: boolean;
  /** How many times he has tried, since he was first turned away. */
  jam: number;
}

export interface Road {
  id: number;
  a: number;
  b: number;
  /** Node by node from flag a to flag b, both included. */
  path: number[];
  /** Ticks to walk it one way. */
  len: number;
  c: Carrier | null;
  /** A fell pony works this road, and doubles its load. */
  pony: boolean;
  /** Laid with stone: quicker underfoot, up hill and over the wet. */
  track: boolean;
  /** Ticks worked last season and so far this season. */
  w0: number;
  w1: number;
}

export interface Building {
  id: number;
  kind: Kind;
  node: number;
  flag: number;
  /** Finished. Until then it is a site: `stock` holds delivered materials and `done` counts units built. */
  up: boolean;
  done: number;
  stock: Stock;
  staff: number;
  /** When its present piece of work ends; -1 when it has none in hand. */
  due: number;
  on: boolean;
  first: boolean;
  /** Finished goods waiting for room at the flag. */
  out: Load['g'][];
  /** 1 to 4: turf and timber, stone footings, limewash, slate. */
  level: number;
  /** Materials brought for raising it a level, or null when it is not being raised. */
  pile: Stock | null;
  /** A mason at work on it, and the tick he will be done. */
  mason: number;
  masonAt: number;
  /** Which of its goods comes next, where it makes more than one. */
  turn: number;
  /** The water nodes a bridge spans. */
  span: number[];
  // Cottages: the households, one to a level at most, and their grown hands.
  homes: number;
  adults: number;
  health: number;
  /** A household's next meal. In a workshop, the tick its work ran out, or 0. */
  eat: number;
  fire: number;
  hungry: number;
  cold: boolean;
  tenure: Tenure;
  /** The tick these terms began. */
  since: number;
  /** Contentment, 0 to 100. */
  heart: number;
  // Farms, and a smithy's orders.
  crop: 'oats' | 'barley';
  make: 'tools' | 'arms';
  fields: number[];
  sown: number;
  reaped: number;
  /** Ticks worked last season and so far this season. */
  w0: number;
  w1: number;
}

export type Role = 'carrier' | 'builder' | 'worker' | 'out' | 'back';

/** Somebody walking: to a new job, or out from a workplace (`out`) and home with a load (`back`). */
export interface Walker {
  id: number;
  role: Role;
  /** The road (carrier) or building (everyone else) he belongs to. */
  to: number;
  path: number[];
  i: number;
  t0: number;
  t1: number;
  /** At the far end, working until t1. */
  act: boolean;
}

/** One good's running book, from the first day: had, made, brought in (bought, given or paid as rent), used and sold. */
export interface BookLine {
  open: number;
  made: number;
  in: number;
  used: number;
  sold: number;
}

export type Tenure = 'cottar' | 'husbandman' | 'customary';
export type Wage = 'none' | 'custom' | 'good';
export type Rent = 'low' | 'custom' | 'high';
export type PurseLine = 'rents' | 'sales' | 'fines' | 'wages' | 'tools' | 'bought' | 'tax';
export type Purse = Record<PurseLine, number>;
/** A standing order with the packmen: sell what is over `sell` (-1: none), buy up to `buy` (0: none). */
export interface TradeOrder {
  sell: number;
  buy: number;
}
/** Work lost to one cause since the last account, in hundredths of a load. */
export interface IdleLine {
  kind: 'hands' | 'path' | 'none' | 'more' | 'spent';
  good: Good | null;
  road: number;
  lost: number;
  ticks: number;
}
/** The books as they stood at the last account. */
export interface Snapshot {
  tick: number;
  silver: number;
  purse: Purse;
  book: Record<Good, BookLine>;
}
export interface StockLine {
  good: Good;
  had: number;
  made: number;
  in: number;
  used: number;
  sold: number;
  left: number;
}
/** One Michaelmas account, as it was presented. */
export interface Account {
  year: number;
  tick: number;
  /** Covers a full year; the first covers the half year from Lady Day. */
  whole: boolean;
  opened: number;
  purse: Purse;
  closed: number;
  /** Tax that could not be paid, carried to the next. */
  owed: number;
  stock: StockLine[];
  households: number;
  held: IdleLine | null;
  text: string;
  ask: string;
  since: string;
}

export type Tone = 'good' | 'bad' | 'plain';
export interface News {
  tick: number;
  text: string;
  tone: Tone;
}

export type Stage = 'before' | 'warned' | 'sick' | 'after';

export interface Chapter {
  stage: Stage;
  /** What the player did when word of the pestilence came. */
  choice: 'shut' | 'open' | null;
  dead: number;
  /** The most households the dale has held. */
  peak: number;
  /** Objectives met, by id; once met, they stay met. */
  met: string[];
}

export type Result = 'thriving' | 'held' | 'faded' | 'lost';

export interface GameState {
  schema: 3;
  id: string;
  name: string;
  createdAt: number;
  seed: string;
  setup: Setup;
  /** The ground's checksum: the map is rebuilt from the seed, never saved, and must match this. */
  mapSum: number;
  tick: number;
  rng: number;
  nextId: number;
  status: 'active' | 'ended';
  result: Result | null;
  /** One character a node: '1' where a grown tree stands. */
  trees: string;
  /** Planted trees and the tick each is grown: [node, tick]. */
  saplings: [number, number][];
  /** Stone left at each outcrop: [node, loads]. */
  rocks: [number, number][];
  flags: Flag[];
  roads: Road[];
  buildings: Building[];
  walkers: Walker[];
  book: Record<Good, BookLine>;
  /** This year's harvest, in quarters: 3 poor, 4 fair, 5 good. */
  harvest: number;
  news: News[];
  chapter: Chapter;
  /** In pence. */
  silver: number;
  purse: Purse;
  /** Tax still owed to the king. */
  owed: number;
  terms: { wage: Wage; rent: Rent; unpaid: boolean };
  trade: Record<Good, TradeOrder>;
  idle: IdleLine[];
  since: Snapshot;
  accounts: Account[];
  /** 0 hamlet, 1 township, 2 village, 3 market town, 4 honour. Never goes back. */
  tier: number;
  ponies: number;
  /** There was ale for the last quarter day's feast. */
  ale: boolean;
  orders: number;
}

export type GameAction =
  | { type: 'ADVANCE'; ticks: number }
  | { type: 'PLACE'; kind: Kind; node: number }
  | { type: 'ROAD'; path: number[] }
  | { type: 'FLAG'; node: number }
  | { type: 'SPACE'; road: number }
  | { type: 'REMOVE_ROAD'; road: number }
  | { type: 'REMOVE_FLAG'; flag: number }
  | { type: 'DEMOLISH'; id: number }
  | { type: 'WORK'; id: number; on: boolean }
  | { type: 'FIRST'; id: number; first: boolean }
  | { type: 'TENURE'; id: number; tenure: Tenure }
  | { type: 'TERMS'; wage: Wage; rent: Rent }
  | { type: 'TRADE'; good: Good; sell: number; buy: number }
  | { type: 'RAISE'; id: number }
  | { type: 'TRACK'; road: number }
  | { type: 'CROP'; id: number; crop: 'oats' | 'barley' }
  | { type: 'MAKE'; id: number; make: 'tools' | 'arms' }
  | { type: 'CHOOSE'; choice: 'shut' | 'open' }
  | { type: 'CONTINUE' };
