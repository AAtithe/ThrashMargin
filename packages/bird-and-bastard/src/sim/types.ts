/** Every shape the simulation keeps. Whole numbers, strings and booleans only: see rules.ts for units. */

export type Good = 'timber' | 'boards' | 'stone' | 'oats' | 'meal' | 'bread' | 'fish' | 'peat';
export type Stock = Record<Good, number>;

export type Kind =
  | 'hall' | 'cottage' | 'woodcutter' | 'coppice' | 'sawpit' | 'quarry'
  | 'farm' | 'mill' | 'bakehouse' | 'peat' | 'fishery' | 'store';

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
}

/** One load, on its way to a building. Never changed in place: a new object replaces it. */
export interface Load {
  g: Good;
  to: number;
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
  /** The tick he last had work, for sending him home after a season without any. */
  busy: number;
  /** Standing at a full flag with a load he cannot put down. */
  stuck: boolean;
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
  // Cottages: the household.
  adults: number;
  health: number;
  /** A household's next meal. In a workshop, the tick its work ran out, or 0. */
  eat: number;
  fire: number;
  hungry: number;
  cold: boolean;
  // Farms.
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

export interface BookLine {
  open: number;
  made: number;
  used: number;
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
  schema: 1;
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
  | { type: 'CHOOSE'; choice: 'shut' | 'open' }
  | { type: 'CONTINUE' };
