/**
 * The House of Niccolò: a real-time strategy game of trade, banking and the condotta, 1460 to 1484.
 * The simulation is a pure reducer (CLAUDE.md invariant 2): no Math.random, no clock. Time moves
 * only by the ADVANCE action, one day at a time, which the client sends on a timer.
 */

export type GoodId =
  | 'wool' | 'cloth' | 'alum' | 'dyes' | 'wine' | 'salt' | 'silk' | 'spices'
  | 'sugar' | 'gold' | 'furs' | 'stockfish' | 'glass' | 'arms';

export type CityId = string;
export type HouseId = 'player' | 'stpol' | 'doria' | 'vatachino' | 'medici';
export type PowerId = string;

export type Cargo = Partial<Record<GoodId, number>>;

export type UnitKind = 'mule' | 'cog' | 'galley' | 'company' | 'agent';
export type TroopKind = 'lance' | 'crossbow' | 'handgun' | 'gun';
export type Troops = Record<TroopKind, number>;

export type BuildingKind = 'agency' | 'bank' | 'workshop' | 'shipyard' | 'barracks';
export type WorkshopKind = 'dyeworks' | 'glassworks' | 'armoury' | 'alumworks' | 'sugarworks' | 'fishery';

export interface MarketEntry {
  /** Price at equilibrium stock. */
  base: number;
  /** Stock the market drifts toward. */
  eq: number;
  stock: number;
  /** Temporary multiplier on the equilibrium price from events (1 when none). */
  mod: number;
  modUntil: number;
}

export interface CityState {
  id: CityId;
  /** Current ruler: changes when history says so (Trebizond falls in 1461). */
  power: PowerId;
  market: Partial<Record<GoodId, MarketEntry>>;
  /** Plague: no trade, companies here lose men, until this day. */
  plagueUntil: number;
}

/** A trade loop: the unit sails or walks each stop in turn, forever, doing its orders on arrival. */
export interface RouteStop {
  city: CityId;
  /** Buy up to `qty` of `good` if the price is at most `maxPrice` (0 = any price). */
  buy: { good: GoodId; qty: number; maxPrice: number }[];
  /** Sell all of each good if the price is at least `minPrice` (0 = any price). */
  sell: { good: GoodId; minPrice: number }[];
  /** Load from / unload into the house's warehouse here (its agency). */
  load: GoodId[];
  unload: GoodId[];
}

export interface TradeRoute {
  stops: RouteStop[];
  /** Index of the stop the unit is heading for or standing at. */
  next: number;
}

export type UnitTask =
  | { kind: 'none' }
  | { kind: 'contract'; contractId: string }
  | { kind: 'patrol' }
  | { kind: 'mission'; mission: AgentMission; target: string; city: CityId; daysLeft: number };

export type AgentMission = 'court' | 'spy' | 'sabotage' | 'guard';

export interface Unit {
  id: string;
  owner: HouseId;
  kind: UnitKind;
  name: string;
  /** Standing in a city (`at`), or on the road from `from` to `to`. */
  at: CityId | null;
  from: CityId | null;
  to: CityId | null;
  /** Days spent on the current leg, and the leg's length (already scaled for the unit). */
  progress: number;
  legDays: number;
  /** True when the current leg is a land unit taking passage by sea. */
  passage: boolean;
  /** Cities still to reach after `to`. */
  path: CityId[];
  cargo: Cargo;
  /** Armed guards (mule trains, cogs): triple defence, at a daily cost. */
  guards: boolean;
  route: TradeRoute | null;
  /** Set once a route stop's orders are done, so they run once per arrival. */
  routeDone: boolean;
  task: UnitTask;
  /** Companies only. */
  troops: Troops;
  /** 0..1, raises a company's strength by up to half. */
  veterancy: number;
  /** A company's strength when it took its current contract (rout below a third of it). */
  startStrength: number;
}

export interface Building {
  owner: HouseId;
  city: CityId;
  kind: BuildingKind;
  level: number;
  /** Sabotaged: produces and earns nothing until this day. */
  disabledUntil: number;
}

export interface Warehouse {
  owner: HouseId;
  city: CityId;
  goods: Cargo;
}

export interface War {
  id: string;
  name: string;
  sideA: PowerId;
  sideB: PowerId;
  /** Cities where the fighting is. */
  theatre: CityId[];
  start: number;
  end: number;
  /** Enemy strength a contract faces, at the war's height. */
  strength: number;
  /** Cities whose arms price rises while the war lasts. */
  history: boolean;
}

export interface Contract {
  id: string;
  warId: string | null;
  employer: PowerId;
  enemy: PowerId | null;
  city: CityId;
  kind: 'campaign' | 'garrison';
  title: string;
  minStrength: number;
  /** Ducats a day while serving (on station). */
  pay: number;
  bonus: number;
  /** Days of service (garrison) or engagements won (campaign) to finish. */
  needed: number;
  progress: number;
  /** Offer lapses on this day if nobody takes it. */
  expires: number;
  /** Must be on station by this day once taken. */
  arriveBy: number;
  holder: HouseId | null;
  unitId: string | null;
  status: 'open' | 'taken' | 'done' | 'failed' | 'lapsed';
}

export interface Loan {
  id: string;
  power: PowerId;
  city: CityId;
  amount: number;
  rate: number;
  due: number;
}

export interface Chronicle {
  day: number;
  text: string;
  tone: 'info' | 'good' | 'bad' | 'warn' | 'story';
  city?: CityId;
}

export interface HouseState {
  id: HouseId;
  name: string;
  cash: number;
  /** 0..100. */
  standing: number;
  /** Player only: what the house thinks of the player, 0..100 (AI houses). */
  regard: number;
  /** Player: debt to the Medici credit line. */
  debt: number;
  /** Days spent over the credit limit in a row. */
  overLimitDays: number;
  /** AI: the day it next thinks. */
  nextThink: number;
  /** AI: the day it next moves against the player. */
  nextScheme: number;
  /** Player's spies on this house report until this day. */
  watchedUntil: number;
  /** Lifetime counters, for chapters and the final ledger. */
  stats: HouseStats;
  /** Income (+) and spending (-) by heading: the year to date and the whole of last year. */
  books: { year: number; current: Record<string, number>; last: Record<string, number> };
}

export interface HouseStats {
  sold: Cargo;
  /** Goods sold by region, for objectives such as "silk in Italy". */
  soldIn: Record<string, Cargo>;
  tradeProfit: number;
  contractsDone: number;
  contractsFailed: number;
  missionsDone: number;
  schemesFoiled: number;
  sabotaged: number;
  battlesWon: number;
  loansRepaid: number;
  visited: CityId[];
  /** Workshops' output, lifetime. */
  produced: Cargo;
}

export interface ChapterState {
  index: number;
  /** Day the current chapter began. */
  began: number;
  /** contractsDone at the start of the chapter, for "complete N condotte this chapter". */
  contractsAtStart: number;
  /** Chapter finished, waiting for the player to read the card. */
  pendingCard: number | null;
  /** All eight done. */
  won: boolean;
  wonDay: number | null;
}

export interface GameState {
  version: 1;
  id: string;
  name: string;
  rngSeed: number;
  createdAt: number;
  /** Days since 1 January 1460. */
  day: number;
  /** 'ended' on 1 January 1484, or on bankruptcy. */
  status: 'active' | 'ended';
  endReason: 'time' | 'bankrupt' | null;
  difficulty: Difficulty;
  cities: Record<CityId, CityState>;
  /** Extra danger on a route (key from routeKey) from events, and until when. */
  routeDanger: Record<string, { add: number; until: number }>;
  houses: Record<HouseId, HouseState>;
  units: Unit[];
  buildings: Building[];
  warehouses: Warehouse[];
  wars: War[];
  contracts: Contract[];
  loans: Loan[];
  /** Power -> the player's favour with it, -100..100. */
  favour: Record<PowerId, number>;
  chapter: ChapterState;
  /** Newest first, capped. */
  chronicle: Chronicle[];
  /** History events already fired (by id). */
  fired: string[];
  nextId: number;
  /** Day a random event may next fire. */
  nextEvent: number;
  nextContracts: number;
}

export type Difficulty = 'apprentice' | 'factor' | 'banker';

export type GameAction =
  | { type: 'ADVANCE'; days?: number }
  | { type: 'MOVE'; unitId: string; to: CityId }
  | { type: 'STOP'; unitId: string }
  | { type: 'BUY'; unitId: string | null; city: CityId; good: GoodId; qty: number }
  | { type: 'SELL'; unitId: string | null; city: CityId; good: GoodId; qty: number }
  | { type: 'TRANSFER'; unitId: string; good: GoodId; qty: number; dir: 'load' | 'unload' }
  | { type: 'BUILD'; city: CityId; kind: BuildingKind }
  | { type: 'BUY_UNIT'; city: CityId; kind: Exclude<UnitKind, 'company'> }
  | { type: 'RECRUIT'; city: CityId; troop: TroopKind; qty: number; unitId?: string }
  | { type: 'DISBAND'; unitId: string }
  | { type: 'GUARDS'; unitId: string; on: boolean }
  | { type: 'SET_ROUTE'; unitId: string; route: TradeRoute | null }
  | { type: 'TAKE_CONTRACT'; contractId: string; unitId: string }
  | { type: 'ABANDON_CONTRACT'; unitId: string }
  | { type: 'PATROL'; unitId: string; on: boolean }
  | { type: 'MISSION'; unitId: string; mission: AgentMission; target: string }
  | { type: 'BORROW'; amount: number }
  | { type: 'REPAY'; amount: number }
  | { type: 'LEND'; city: CityId; amount: number }
  | { type: 'RENAME_UNIT'; unitId: string; name: string }
  | { type: 'READ_CHAPTER' };
