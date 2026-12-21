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
  | { kind: 'mission'; mission: AgentMission; target: string; city: CityId; daysLeft: number }
  /** Armies (armies.ts): a company riding with one of the house's mule trains. */
  | { kind: 'escort'; unitId: string };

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
  /** Armies only (armies.ts; absent in Classic): how the company fights, who leads it, what it has done. */
  stance?: Stance;
  captain?: Captain;
  record?: CompanyRecord;
}

/**
 * Armies (armies.ts), on in Story and Free play: a company's stance decides how hard it fights and when
 * its captain falls back from a battle it would likely lose.
 */
export type Stance = 'aggressive' | 'steady' | 'defensive';
export type CaptainTrait = 'bold' | 'wary' | 'shrewd' | 'drillmaster' | 'hunter';
export interface Captain {
  name: string;
  trait: CaptainTrait;
}
/** A company's lifetime record. */
export interface CompanyRecord {
  won: number;
  lost: number;
  withdrawn: number;
  contracts: number;
  /** Brigand and corsair bands beaten, on escort or on patrol. */
  brigands: number;
  /** Ducats of plunder and bounty. */
  loot: number;
}

export interface BattleSide {
  /** The house, or null for a prince's army, raiders, brigands or corsairs. */
  house: HouseId | null;
  name: string;
  /** Fighting strength on the day, stance and captain included. */
  strength: number;
  /** Men before the fight, and men lost. */
  men: number;
  lost: number;
}

/**
 * What a battle was: a campaign's engagement against a prince's army, a clash between two houses'
 * companies, a sortie against a garrison, brigands or corsairs beaten off a train under escort, or a
 * band hunted down by a patrol.
 */
export type BattleKind = 'engagement' | 'clash' | 'sortie' | 'escort' | 'hunt';

/** A battle the player's company fought, for the report card, the news and the map. */
export interface Battle {
  id: string;
  day: number;
  kind: BattleKind;
  city: CityId;
  /** Fought on the road between two cities (escort, hunt), or null in a city. */
  road: [CityId, CityId] | null;
  /** The player's side. */
  a: BattleSide;
  b: BattleSide;
  result: 'won' | 'lost' | 'withdrew';
  unitId: string;
  stance: Stance;
  /** The chance the player's side had, 0..1. */
  odds: number;
  /** Veterancy gained, in points of a hundred. */
  veterancy: number;
  loot: number;
  standing: number;
  /** "9 of 12 engagements won", or null. */
  progress: string | null;
  /** A rank won, a rout, a contract broken or fulfilled. */
  note: string | null;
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
  /** Armies: a campaign won by this day pays its bonus and two fifths more. */
  swiftBy?: number;
  /** Armies: battles declined in a row; three and the employer ends the contract. */
  withdrawals?: number;
}

export interface Loan {
  id: string;
  power: PowerId;
  city: CityId;
  amount: number;
  rate: number;
  due: number;
}

/**
 * What a chronicle entry is about, so the news feed can be filtered and given sounds. Set at every
 * place the simulation writes one; saves from before kinds existed are migrated to 'event'.
 */
export type ChronicleKind =
  | 'arrival' | 'trade' | 'rival' | 'debt' | 'war' | 'revolt' | 'plague' | 'contract' | 'chapter'
  | 'event' | 'building' | 'history' | 'raid' | 'agent' | 'fleet';

export interface Chronicle {
  day: number;
  text: string;
  tone: 'info' | 'good' | 'bad' | 'warn' | 'story';
  kind: ChronicleKind;
  city?: CityId;
  /** Armies: the battle report this entry tells of (GameState.battles). */
  battle?: string;
  /** Online: the house a person plays that this entry is for (tell, world.ts). Absent: the player's. */
  to?: HouseId;
}

/**
 * Three ways to play on one engine (modes.ts): 'classic' is the game as it was first built, chapter by
 * chapter with every system open from the start; 'story' opens one system a chapter so a new player
 * meets one idea at a time; 'free' opens the whole map and every system on day one, with no chapters,
 * and ends by a goal the player chose.
 */
export type GameMode = 'classic' | 'story' | 'free';

/** How a free play game is won: the richest house on 1 January 1484, or a net worth reached. */
export type FreeGoal = { kind: 'richest' } | { kind: 'target'; worth: number };

/** The systems Story opens one chapter at a time (modes.ts SYSTEMS). */
export type SystemId = 'trade' | 'works' | 'credit' | 'arms' | 'banking' | 'agents';

/** Story's own state: present only when `options.mode` is 'story', so other saves are unchanged. */
export interface StoryState {
  /** Systems open to the house, in the order they opened. */
  open: SystemId[];
}

/** The mode and goal a create call names (the lobby's choice), apart from difficulty and variety. */
export interface GameSetup {
  mode: GameMode;
  goal: FreeGoal | null;
}

/** Setup options chosen when the game is created. */
export interface GameOptions {
  /** More random events and rival temperaments (variety.ts). Off is the faithful game. */
  variety: boolean;
  /** The way to play (modes.ts). Saves from before modes are 'classic'. */
  mode: GameMode;
  /** Free play's goal; null in classic and story. */
  goal: FreeGoal | null;
}

export type AiHouseId = Exclude<HouseId, 'player'>;
export type Temperament = 'merchant' | 'banker' | 'condottiere' | 'schemer';

/** Variety's own state: present only when `options.variety` is on, so a faithful save is unchanged. */
export interface VarietyState {
  /** Day the next variety event may fire. */
  nextEvent: number;
  temper: Record<AiHouseId, Temperament>;
  /** Roads closed by war, by routeKey, until a day. Pathfinding avoids them. */
  closed: Record<string, number>;
  /** Guild bans: nobody may sell `good` in `city` until a day. */
  bans: { city: CityId; good: GoodId; until: number }[];
  /** Events fired so far, for the final report. */
  fired: number;
}

/** One line of the player's trading accounts: a route (a unit or a warehouse) or a city. */
export interface LedgerLine {
  /** Ducats paid for goods bought, and received for goods sold. */
  bought: number;
  sold: number;
  qtyBought: number;
  qtySold: number;
  /** Routes only: upkeep, guards and passage of the unit while it traded. */
  running: number;
  /** Routes only: whole loops of a trade route completed. */
  trips: number;
  /**
   * Routes only: goods handed between the house's own lines (a warehouse, its workshop, a unit that
   * loads or unloads there), valued at the city's base price. `xIn` is a cost to the line that took
   * the goods and `xOut` a credit to the one that gave them, so across all lines they cancel and the
   * totals still agree with the books. Absent in older saves (read as 0).
   */
  xIn?: number;
  xOut?: number;
}

export interface LedgerYear {
  /** By route key: a unit's id, `wh:<city>` for dealing from a warehouse, `ws:<city>` for its workshop. */
  routes: Record<string, LedgerLine>;
  cities: Record<CityId, LedgerLine>;
}

export interface Ledger {
  /** The day the ledger began: 0, or the day an older save was first loaded. */
  since: number;
  year: number;
  current: LedgerYear;
  /** The whole of last year, or null in the first year (or after a year with no trade). */
  last: LedgerYear | null;
  /** Every route the house has run, lifetime, with the name it last had. */
  lifetime: Record<string, LedgerLine & { name: string; kind: UnitKind | 'warehouse' | 'workshop' }>;
  /**
   * Monthly points (first of each month) as text: points split by ';', whole numbers by ',', columns
   * as SERIES_COLUMNS in ledger.ts. A string because the reducer clones the state on every order,
   * and one string clones for nothing where 3,700 numbers do not. Capped. Read it with seriesPoints().
   */
  series: string;
  /** Day each chapter was completed, by chapter index (null while not yet). */
  chapters: (number | null)[];
  /** The biggest events, oldest first, capped: the final report's chronicle. */
  highlights: Chronicle[];
  /**
   * What the goods in each of the player's holds cost, by route key (a unit's id, or `wh:<city>`),
   * so a sale can say whether it paid. Written by trade.ts and the transfers; absent until the first
   * deal (and in older saves). Bookkeeping only: nothing the simulation decides reads it.
   */
  basis?: Record<string, Partial<Record<GoodId, Basis>>>;
  /** The player's latest sales, newest last, capped (ledger.ts SALES_CAP), for the toast and the Ledger. */
  sales?: SaleRecord[];
}

/** What the loads of one good in one hold cost, and where they were last bought. */
export interface Basis {
  /** Loads covered, and what they cost in all (ducats). */
  q: number;
  c: number;
  /** Where they were bought (or loaded), for "make this a route". */
  from: CityId | null;
}

/** One sale of the player's: what it fetched against what the goods cost. */
export interface SaleRecord {
  /** Counts every sale the house has made since the record began (so the UI can tell a new one). */
  n: number;
  day: number;
  /** The unit that sold, or null when sold from the warehouse. */
  unitId: string | null;
  name: string;
  city: CityId;
  good: GoodId;
  qty: number;
  got: number;
  cost: number;
  /** Where the goods were bought, when known. */
  from: CityId | null;
  /** Some of the goods had no purchase price (made by the house's works, or aboard before the
   *  record began): they are counted at their transfer value, so the profit is an estimate. */
  est?: boolean;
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
  /**
   * Cities where the house has fulfilled a condotta. Settled contracts are dropped from the list after
   * a year, so objectives that ask where one was served read this instead.
   */
  servedIn: CityId[];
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

/** Online: one person's own copy of what the player alone has (GameState.personal). */
export interface PersonalState {
  favour: Record<PowerId, number>;
  loans: Loan[];
  battles?: Battle[];
  /**
   * This person's relations with every other house, as the player's are kept on HouseState: what that
   * house thinks of them (regard, which its schemes read) and until when their spies watch it.
   */
  rel: Partial<Record<HouseId, Relation>>;
  /** Their own accounts book, kept by the same rules as the player's (ledger.ts, ledgerOf). */
  ledger?: Ledger;
}

/** One house's standing with one person: its regard for them, and their spies on it. */
export interface Relation {
  regard: number;
  watchedUntil: number;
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
  options: GameOptions;
  cities: Record<CityId, CityState>;
  /** Extra danger on a route (key from routeKey) from events, and until when. */
  routeDanger: Record<string, { add: number; until: number }>;
  houses: Record<HouseId, HouseState>;
  /**
   * Online (multiplayer-scope.md §4.6): the rival houses people play, beside the player's. The computer
   * neither thinks nor schemes for them, and the player's money rules (credit, debt, household,
   * interest, ruin) apply to each. Set only at creation, in free play. Absent: every rival is the computer's.
   */
  people?: AiHouseId[];
  /**
   * Online: houses of people that the Medici have broken up (ruined); they play no further part. The
   * player's house among them too: online, the player's ruin does not end the game for the others.
   */
  ruined?: HouseId[];
  /**
   * Online: the houses whose person left the table for good (online.ts, leaveTable). A rival house goes
   * back to the computer (it leaves `people`); the player's house, which the computer never runs, takes no
   * more orders and its routes run on. Neither can win. Never set in a game against the computer.
   */
  left?: HouseId[];
  /**
   * Online: what the player alone has in a game against the computer, kept for each other house a person
   * plays: its favour with the powers, its loans to princes and its battle reports (online.ts swaps them
   * in while that house's order is applied). The ledger and the story stay the player's.
   */
  personal?: Partial<Record<AiHouseId, PersonalState>>;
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
  /** The player's trading accounts, balance-sheet series and highlights (ledger.ts). */
  ledger: Ledger;
  /** Only with options.variety. */
  variety?: VarietyState;
  /** Only with options.mode 'story': which systems are open. */
  story?: StoryState;
  /** Armies only (MODE_PRESETS armies): the player's battles, newest first, capped. */
  battles?: Battle[];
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
  | { type: 'STANCE'; unitId: string; stance: Stance }
  | { type: 'ESCORT'; unitId: string; trainId: string | null }
  | { type: 'READ_CHAPTER' };
