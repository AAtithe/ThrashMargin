/** Every shape the simulation keeps. Whole numbers, strings and booleans only: see rules.ts for units. */
import type { MatchYears, Rivals, Terms } from './rivalstypes';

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
  | 'slate' | 'ironpit' | 'charcoal' | 'bloomery' | 'smithy' | 'stable' | 'bridge' | 'market' | 'quay'
  // Raids and feuds (D7): a tower that people and stock are shut up in, a beacon that sees trouble coming, and a place to shoot.
  | 'pele' | 'watch' | 'butts';

export type Mode = 'story' | 'plain';
export type Difficulty = 'gentle' | 'fair' | 'hard';
export type MapSize = 'hamlet' | 'dale' | 'wide' | 'houses' | 'lakes';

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
  /** Houses beside yours on the same ground, each a whole dale of its own (realm.ts): none, or three. */
  neighbours: 0 | 3;
  /** Levies, raids, feuds and sieges (war.ts). Needs growth. */
  conflict: boolean;
  /** Seven chapters with the years between them passed over (chapters.ts, between.ts). Only on the Western Lakes. */
  chapters: boolean;
  /** The head of the house, his kin and his heirs (family.ts). */
  family: boolean;
  /** Great lords beside Percy, and what each thinks of you (lords.ts). */
  lords: boolean;
  /** At Bosworth the crown itself is in play. Off, Richard falls as he did, whatever your house does (bosworth.ts). Only with chapters. */
  open: boolean;
  /** A match for land between four houses alike: the years it lasts, or nought (rivals.ts). Left out of saves from before it. */
  rivals?: MatchYears;
  /** Whose ground it is played on (makers.ts). Without it, the first maker's: a save from before there were names. */
  maker?: string;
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
  /** On a site, with no mason: the tick raiders burnt what stood there, or 0. */
  masonAt: number;
  /** Which of its goods comes next, where it makes more than one. */
  turn: number;
  /** The water nodes a bridge spans. */
  span: number[];
  // Cottages: the households, one to a level at most, and their grown hands.
  homes: number;
  adults: number;
  health: number;
  /** A household's next meal. In a workshop, the tick its work ran out, or 0. In a tower, the tick a siege of it began, or 0. */
  eat: number;
  /** A household's next hearth. In a vaccary or fold, the tick it has beasts again after a raid, or 0. */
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
export type PurseLine = 'rents' | 'sales' | 'fines' | 'received' | 'wages' | 'tools' | 'bought' | 'tax' | 'land' | 'law' | 'gifts' | 'war';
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
/**
 * What war has taken out of the books and brought into them, load by load, since the first day. Nothing here is a second
 * count: every load `taken` is in the book under `sold` as well (it went to another house, or over the fell, and nobody
 * paid), every one `lost` under `used`, and every one `won` under `in`.
 */
export interface RaidBook {
  /** Lifted by raiders, or gone with a manor taken by the sword. */
  taken: [Good, number][];
  /** Burnt, or left on the field by men who fell. */
  lost: [Good, number][];
  /** Lifted by yours, taken back from raiders, or come with a manor taken. */
  won: [Good, number][];
}
/** The books as they stood at the last account. */
export interface Snapshot {
  /** Only once there has been any war to count. */
  raid?: RaidBook;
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
  /** Of those `sold`, what raiders lifted: nobody paid for it. Of those `used`, what was burnt or lost in the field. Of those `in`, what was lifted or won back. Left out when nought. */
  taken?: number;
  lost?: number;
  won?: number;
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
  /** What the year's raids cost, in a sentence. Left out in a year with none. */
  raids?: string;
  /** What the head of the page shows and the stock and purse do not say (review.ts). Left out of accounts from before it was kept. */
  review?: Review;
}

/** One decision, with what the books say came of it, and what that is put at in pence: below nought when it cost. */
export interface Weighed {
  text: string;
  worth: number;
}
/** The year as the head of the account shows it, beside what the account itself says. */
export interface Review {
  /** Mean contentment at Michaelmas, 0 to 100, or -1 where there is no manor. */
  heart: number;
  /** Grown hands the lord could call on at Michaelmas, and how many of them stood without work on an ordinary day of the year. */
  hands: number;
  idle: number;
  /** Loads eaten at table. The rest of what was used of food went to the oven, was burnt, or was lost. */
  eaten: number;
  /** Households that found no fuel in the winter. */
  cold: number;
  /** Grown people dead of the sickness, or by violence, and roofs burnt. */
  dead: number;
  burnt: number;
  /** Decisions that can be measured, the weightiest first; at most four, and none when nothing stands out. */
  did: Weighed[];
  /** The year's record was begun part way through it. */
  part?: boolean;
  /** Loads of oats ground by hand at the hearth, half of them lost in the doing. */
  quern?: number;
  /** Pence the wages of the two quarter days to come would take, as things stood. Only in a dale that has grown past a hamlet. */
  bill?: number;
}

/**
 * What the reeve jots down through the year so that he can say at Michaelmas what came of your orders (review.ts). Yours
 * alone: a neighbour's dale has none. Nothing in the rules reads it, so it changes no play. An entry of the year before
 * is kept one year more, marked `old`, because what is begun in summer has done nothing by Michaelmas.
 */
export interface YearBook {
  /** Loads of oats ground by hand this year (Review.quern). */
  quern?: number;
  /** The tick it was begun. */
  from: number;
  /** Things numbered from `first` were begun this year, and from `before` this year or last. */
  first: number;
  before: number;
  /** Loads made by each building of that age: [building, good, loads]. */
  made: [number, number, number][];
  /** Workplaces begun last year that stood finished at Michaelmas, and so had the whole of this year to make something. */
  stood: number[];
  eaten: number;
  cold: number;
  dead: number;
  burnt: number;
  /** Looks round, and the sums over them of hands without work, hands at the levy, and hands shut behind gates. */
  looks: number;
  hands: number;
  free: number;
  levy: number;
  shut: number;
  /** Households taken in by cottages of that age, and by a second hearth in a raised one: [households, hands, hands times ticks]. */
  taken: [number, number, number];
  raised: [number, number, number];
  /** Dealt with the packmen, to the penny: [good, loads sold, pence, loads bought, pence]. */
  dealt: [number, number, number, number, number][];
  /** Manors held when last looked at. */
  holds: number[] | null;
  notes: YearNote[];
}
export type YearNote = { old?: true } & (
  /** Land: what was paid for it, when it became yours (0 until it does), and the first number no building found there has. */
  | { k: 'land'; manor: number; how: Way | ''; paid: number; at: number; till: number }
  /** Terms given to a household. */
  | { k: 'let'; id: number }
  /** Wages or rents as they stood before you changed them, and what the change has come to. */
  | { k: 'wage'; was: Wage; more: number }
  | { k: 'rent'; was: Rent }
  /** A first order to sell a good, or to buy one. */
  | { k: 'sell' | 'buy'; good: number }
  | { k: 'gift'; to: number; pence: number; favour: number }
  | { k: 'wed'; to: number; pence: number; got: number }
  | { k: 'raid' | 'suit' | 'called' | 'gates'; n: number }
  | { k: 'road'; shut: boolean }
  /** The path the reeve named last year, and what has become of it: its number, or its parts' numbers. */
  | { k: 'path'; ids: number[]; was: number; how: '' | 'flags' | 'stone' }
);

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

/** What a house puts first in the years nobody plays. */
export type Policy = 'plant' | 'save' | 'arm';
/** Something put to the head of the house that waits for his word. What it says and what each answer does is in chapters.ts, by id. */
export interface Ask {
  id: string;
  /** The tick it was put. The clock waits on it. */
  at: number;
}
/** A chapter as it closed. */
export interface Closed {
  chapter: number;
  result: Result;
  tick: number;
  households: number;
  silver: number;
  manors: number;
  met: string[];
  /** The figure it was judged on (chapters.ts). */
  reached?: number;
}
/** The years between two chapters, line by line: what changed, and why. */
export interface Chronicle {
  from: number;
  to: number;
  policy: Policy;
  lines: { year: number; text: string; tone: Tone }[];
  /** Figures as they were and as they are, each with its reason. */
  figures: { name: string; was: number; now: number; pence?: boolean; why: string }[];
}
export type LordKey = 'gloucester' | 'stanley' | 'crown';
/** A great lord's opinion of your house, 0 to 100, and his last eight reasons. Percy's is Realm.standing. */
export interface Lord {
  key: LordKey;
  favour: number;
  deeds: Deed[];
}
export interface Saga {
  /** 1 to 8, and 9 for a story that has gone on to Piel. Its dates, aims and events are in chapters.ts. */
  chapter: number;
  ask: Ask | null;
  /** Every answer given, oldest first: [ask, choice]. */
  answers: [string, string][];
  /** Small counts a chapter keeps, by name. */
  marks: Record<string, number>;
  past: Closed[];
  /** The last years passed over. Shown when a chapter opens. */
  tale: Chronicle | null;
  /** Null until lords matter. */
  lords: Lord[] | null;
  /** The last chapter there is has closed: the eighth, or the ninth for a story that went on to it. */
  done: boolean;
  /** How the story ended, once it has (bosworth.ts). Left out until then. */
  ending?: Ending;
  /** Your companies on one of the smaller fields. Left out when there is no such field. */
  host?: Own[];
  /** Every field men of yours were on, led by you or sent: who went on to it, and who was killed there. Left out until there is one. */
  fields?: { of: FieldId | 'stoke'; year: number; went: number; dead: number }[];
  /** Men on their way home from a field or the road, party by party. Left out when nobody is. */
  homeward?: Homeward[];
  /** The ninth chapter (piel.ts). Left out of every story that has not gone on to it. */
  coda?: Coda;
}

/** What was done when the company from Piel came to the ford: sold to, held against, lost to, shut out, or gone with. */
export type AtFord = 'sold' | 'held' | 'lost' | 'shut' | 'went';
export type CodaEnd = 'ford' | 'corn' | 'earl' | 'both' | 'paid' | 'shut' | 'sued' | 'named';
/** What the ninth chapter keeps, and nothing else reads. */
export interface Coda {
  /** The tick the page was turned. */
  from: number;
  /** How the house had come out of Bosworth: remembered by the king, by the Earl of Derby and by Broughton. */
  was: EndingKey;
  /** What Sir Thomas Broughton makes of you, 0 to 100, and why. */
  friend: number;
  deeds: Deed[];
  /** The house as it stood on the day it opened, line by line, for the last page to set beside it (pielaccount.ts). */
  then: Record<string, number>;
  /** Men set to hiding and driving when the landing was heard of, and what is out on the fell: loads, by good, and ponies. */
  hid: { men: number; goods: [Good, number][]; ponies: number };
  did: AtFord | null;
  /** What went south with them: loads and ponies, and pence paid for them. */
  took: { loads: number; ponies: number; pence: number };
  /** Men who were with Lord Strange at Stoke, or with Broughton, and what came of them. */
  men: { to: 'derby' | 'broughton'; companies: Own[]; dead: number } | null;
  end: CodaEnd | null;
}

export type School = 'land' | 'law' | 'arms';
export interface Person {
  id: number;
  name: string;
  sex: 'm' | 'f';
  born: number;
  /** The year of death, or 0. */
  died: number;
  /** The parent of this house, or 0. */
  of: number;
  /** The tick of the marriage, and to whom. */
  wed: { at: number; to: string } | null;
  traits: string[];
  school: School | null;
  /** The tick he is home from it. Left out by saves from before anybody had to come home. */
  home?: number;
}
export interface Family {
  /** The living, and every head there has been. */
  people: Person[];
  next: number;
  rng: number;
  head: number;
  /** Health of the head, 0 to 100. */
  health: number;
  /** While the head is under age: until what year, and what it cost. */
  ward: { until: number; paid: number } | null;
  /** The year it was first told that there is no heir, or 0 while there is one. */
  bare: number;
  /** The heads in order: who, from what year, and how it ended ('' while he lives). */
  heads: { id: number; from: number; to: number; end: string; /** What his coming to it cost the house at once: a ward's fee, or a cousin's fine. */ cost?: number }[];
}

export interface GameState {
  schema: 8;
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
  /** What the reeve has noted since Michaelmas for the year's review. Left out of a neighbour's dale, and of a save from before it. */
  year?: YearBook;
  /** 0 hamlet, 1 township, 2 village, 3 market town, 4 honour. Never goes back. */
  tier: number;
  ponies: number;
  /** There was ale for the last quarter day's feast. */
  ale: boolean;
  orders: number;
  /** The manors this house holds, by number, or null where land is not held by manors and all of it may be built on. */
  holds: number[] | null;
  /** Which of the ground's seats is this house's. */
  seat: number;
  /** The other houses and all that passes between them and yours. Null in every dale without neighbours, and in the neighbours' own. */
  realm: Realm | null;
  /** This house's men under arms and what it has suffered. Null where conflict is off. A neighbour's dale has its own. */
  guard: Guard | null;
  /** Bands abroad and feuds alive, whoever's they are. Held by your state only, and null where conflict is off. */
  war: War | null;
  /** The chapters, in your own dale only. Null where the game has none. */
  saga: Saga | null;
  /** Your family. Null where the game has none, and in a neighbour's dale. */
  family: Family | null;
  /** The battle being fought, in your own dale only. The dale's clock waits on it (battle.ts). */
  field: Field | null;
  /** The road to Bosworth, while you are on it. The dale's clock moves only as the days of it do (bosworth.ts). */
  march: March | null;
  /** The match, in Rivals only, and in your own state only (rivals.ts). Left out of every other game. */
  rivals?: Rivals;
}

// ---- Fields (D9): a battle on ground of its own. battle.ts runs it, fields.ts has the ground, captain.ts orders whoever you do not.

export type FieldId = 'millom' | 'solway' | 'bosworth' | 'esk';
/** Men at arms are your indentured men, and the households of the great. Only the king has guns. Pikes are hired, and are met once, at the ford of the Esk. */
export type FieldArm = Arm | 'arms' | 'gun' | 'pike';
/** Whose victory a party fights for: one of the two that are at odds, or nobody's. At Bosworth 0 is Henry's and 1 is Richard's. On the other fields yours is 0. */
export type FieldSide = 0 | 1 | -1;
/** What a company has been told. Places are in tenths of a pace. */
export type CompanyOrder =
  | { do: 'hold' }
  /** `fast` is at a run, for as long as they have the breath. */
  | { do: 'go'; x: number; y: number; fast?: true }
  /** At a company: archers and guns shoot at it, and anybody else makes for it at a walk. */
  | { do: 'at'; foe: number }
  | { do: 'charge'; foe: number }
  /** Back toward its own edge, facing the enemy. */
  | { do: 'back' }
  /** Held out of it until it is sent. */
  | { do: 'reserve' };
export type CompanyState = 'stand' | 'walk' | 'run' | 'loose' | 'fight' | 'rout' | 'gone';
export interface Company {
  id: number;
  /** Its place in Field.parties. */
  party: number;
  /** The township it was raised in, or whose men they are. */
  name: string;
  arm: FieldArm;
  men: number;
  /** Men it came with. */
  began: number;
  /** 0 to 100 each. */
  heart: number;
  wind: number;
  /** The middle of its front, in tenths of a pace from the top left. */
  x: number;
  y: number;
  /** The way it faces, in sixteenths of a turn: 0 to the right, 4 down the page, 8 left, 12 up. */
  face: number;
  /** Men in the front rank. */
  files: number;
  order: CompanyOrder;
  state: CompanyState;
  /** The company it is fighting or shooting at, or -1. */
  foe: number;
  /** Volleys left: arrows for bowmen, powder and shot for guns, nothing for anybody else. */
  shafts: number;
  /** The tick its state began. */
  since: number;
  /** Struck in the flank or the rear as things stand. */
  turned: boolean;
  /** Its charge still tells until this tick. Absent when it has not charged home. */
  shock?: number;
  /** Going round friends who are in the way: to the right of its road above nought and to the left below, until the tick that is its size. */
  round?: number;
  /** Somebody was in the way: it stands until this tick before it tries again. */
  held?: number;
  /** Told to hold its fire: it shoots at nobody until it is told to loose. */
  still?: true;
  /** It has broken once and come back. It will not do so twice. */
  rallied?: true;
}
export interface Party {
  key: string;
  name: string;
  side: FieldSide;
  /** Its captain is on the field, and with which company. */
  captain: { name: string; company: number; alive: boolean } | null;
}
export interface Field {
  id: FieldId;
  /** Ticks fought. 0 until the first of them. */
  tick: number;
  rng: number;
  /** The first is yours. */
  parties: Party[];
  companies: Company[];
  /** What has been said of it, for the screen. */
  said: { t: number; text: string; tone: Tone }[];
  /** Named hours that have struck, and other small counts, by name. */
  marks: Record<string, number>;
  /** Your orders are given by the captain now. */
  handed: boolean;
  /** Who has the field, once it is over: 0, 1, or -1 when nobody has. */
  won: FieldSide | null;
}
export type FieldOrder =
  | { do: 'company'; id: number; order: CompanyOrder }
  /** Bowmen: shoot at nobody until told, or as they see fit again. It stands until it is changed, whatever else they are told but to loose. */
  | { do: 'fire'; id: number; hold: boolean }
  /** At Bosworth, for whoever has declared for neither king: all of yours off the field and home. It says that you are nobody's. */
  | { do: 'leave' }
  /** At Bosworth: whose you are. Once said it is not unsaid. */
  | { do: 'cause'; side: FieldSide }
  /** At Bosworth: a word to Sir William. */
  | { do: 'counsel'; say: 'go' | 'wait' | 'home' };

/** A company as it leaves the dale. The numbers are of buildings and manors, so that the last account can say who fed it, who armed it and which way it went. */
export interface Own {
  id: number;
  name: string;
  manor: number;
  arm: Arm | 'arms';
  /** Now, and as many as set out. */
  men: number;
  went: number;
  /** Their cottages: [building, men]. Indentured men have none. */
  from: [number, number][];
  fed: number;
  forge: number;
  /** The building nearest to where its road leaves your land. */
  gate: number;
}
/** So many men walking home, and what they bring with them. Each load here is out of the stores and in nobody's until they come. */
export interface Homeward {
  /** The tick they are home. */
  at: number;
  /** Which field they are from, or 'road' for men who left it. */
  of: FieldId | 'stoke' | 'road';
  /** [cottage, men]. */
  from: [number, number][];
  /** Indentured men, who are of no cottage. */
  kept: number;
  arms: number;
  timber: number;
  bread: number;
  ponies: number;
  /** How many are not coming: they are told of when the rest are home. */
  lost: number;
}
export type Pace = 'easy' | 'steady' | 'hard';
export interface March {
  /** Stages walked: 0 before the first, 6 when they have come. A stage is a page, and two days of the road. */
  day: number;
  /** Miles still to go. */
  miles: number;
  companies: Own[];
  /** Loads of it left, on the ponies. */
  bread: number;
  /** Beasts with them: those that are ridden, and those that carry. */
  ponies: number;
  /** Half bread is given out from here on. */
  half: boolean;
  /** Men who have gone home from the road. */
  strayed: number;
  /** 0 to 100 each. */
  feet: number;
  heart: number;
  paces: Pace[];
  said: { day: number; text: string; tone: Tone }[];
}
export type EndingKey = 'honour' | 'thanks' | 'late' | 'home' | 'pardon' | 'attainted';
export interface Ending {
  key: EndingKey;
  /** Who was king that night. */
  king: 'henry' | 'richard';
  /** Whose side your house ended on, and when it said so, in ticks of the field (-1: never, or never there). */
  side: FieldSide;
  at: number;
  /** The companies as they came home. `men` are those who did. */
  companies: Own[];
  /** Men killed on the field, and those who went home from the road. */
  dead: number;
  strayed: number;
  /** What came of it: pence given, or taken when below nought, and the manors granted or forfeited. 0 and none until the men are home and it is known. */
  pence: number;
  land: number[];
  /** Men of yours who came to blows for the side you had declared for. Left out of endings from before it was kept. */
  struck?: number;
  /** Henry Tudor lost, and got away with his life. Left out when he did not. */
  fled?: true;
  /** Men of yours who fought the king's watch before you had said whose you were. Left out when there were none. */
  tried?: number;
}

/** How a man is armed. Billmen hold, archers break a line before it meets, horse are quick and ride down whoever runs. */
export type Arm = 'bill' | 'bow' | 'horse';
export type Men = Record<Arm, number>;
/** What is done, without being told, when raiders are seen: shut up in the tower, stand at the hall, or neither. */
export type Posture = 'hide' | 'stand' | 'none';
export interface Guard {
  /** Men called up and at home, by how they are armed. They are hands the dale does not have until they are sent home. */
  men: Men;
  /** Of those, how many came from each cottage: [building, men]. Their dead are that household's dead. */
  from: [number, number][];
  /** The same of those away in bands. Each band carries its own as well; these let a dale be run without looking at the war. */
  away: Men;
  awayFrom: [number, number][];
  /** The tick those at home are mustered and standing where they were sent. */
  ready: number;
  /** When the gates are shut: the last tick there was a reason for it. They open a while after, whoever shut them. */
  alert: number;
  /** Hands shut in a besieged tower, who cannot work while the rest of the dale can. */
  pent: number;
  /** Where those at home stand, or -1 when none are out. Bands of yours abroad carry their own men. */
  post: number;
  /** The tick the levy was called, or 0. Forty days' service is owed in a year; past that hearts fall. */
  since: number;
  /** Days' service given this year, in ticks. */
  served: number;
  posture: Posture;
  /** People and stock are in the tower: nothing is worked while they are. */
  shut: boolean;
  /** They were shut in good time, with the beasts and whatever could be carried inside. Told of the last time they were shut, and no matter while they are open. */
  stowed?: boolean;
  /** How well the dale shoots, 0 to 100. It grows by the year at the butts, and never in a hurry. */
  practice: number;
  /** The dead in all, and buildings lost to fire. */
  dead: number;
  burnt: number;
  /** Raiders walked through the dale and nobody stirred: until this tick no household will come to settle in it. Left out when it has never been so. */
  shy?: number;
  /** Loads taken, lost and won. Left out until there are any. */
  raid?: RaidBook;
  /** Billmen kept by indenture for a yearly fee: hands of nobody's cottage. `ready`: the tick they will stand again after a beating. Left out when there are none. */
  kept?: { men: number; ready: number };
}

/** Whose band it is: a house by number (0 is yours), or RIDERS, who belong to nobody (war.ts). */
export type Side = number;
export type BandAim = 'lift' | 'burn' | 'siege' | 'chase' | 'relieve';
export type BandStage = 'gather' | 'out' | 'fight' | 'work' | 'sit' | 'home';
export interface Band {
  id: number;
  side: Side;
  /** The house it goes against. */
  against: Side;
  aim: BandAim;
  stage: BandStage;
  men: Men;
  /** Men it set out with, for when it loses heart. */
  began: number;
  /** 0 to 100. It breaks and runs for home long before its last man. */
  morale: number;
  /** The building it is making for, in the dale of `against`; or the band, for a chase. */
  target: number;
  /** Walking as a walker does: at path[i], reaching path[i + 1] at t1. Bands keep to no path but fear the deep river. */
  path: number[];
  i: number;
  t0: number;
  t1: number;
  /** Goods and beasts being driven home. Beasts go at a beast's pace. */
  loot: [Good, number][];
  beasts: number;
  /** Buildings it has been through already, for a band nobody has stood up to and which goes on to the next. Left out until there is one. */
  been?: number[];
  /** The tick `against` first saw it, or 0 while it comes unseen. */
  seen: number;
  /** The tick it was called together. */
  since: number;
  /** The levied men in it, by cottage, as in Guard.from. Empty for riders. */
  from: [number, number][];
}
/** A fight going on, for as long as it lasts: a round is fought every FIGHT_ROUND ticks. */
export interface Fight {
  node: number;
  /** The bands in it; a dale's men at home are band 0 of their side. */
  a: number;
  b: number;
  sideA: Side;
  sideB: Side;
  round: number;
  next: number;
  fellA: number;
  fellB: number;
}
export interface Tally {
  dead: number;
  burnt: number;
  /** Loads and beasts. */
  lifted: number;
}
export interface Feud {
  house: number;
  /** Whose tale it is: `done` is what this house did to the other. Left out when it is yours, as it always is but in Rivals. */
  of?: number;
  cause: string;
  since: number;
  /** 0 to 100. It cools by the year, and flares with every wrong done. */
  heat: number;
  /** What you have done to them, and they to you. */
  done: Tally;
  had: Tally;
  /** No blow is struck until this tick, under a truce or a settlement; 0 when there is none. */
  truce: number;
  /** Percy has been asked to judge it, and gives his word at this tick; 0 when he has not. */
  judged: number;
}
/** A tower shut up with an enemy round it. It holds as long as its food does. */
export interface Siege {
  band: number;
  side: Side;
  against: Side;
  building: number;
  since: number;
  /** Mouths within, and loads of food left to them. */
  mouths: number;
  food: number;
}
export interface War {
  rng: number;
  bands: Band[];
  fights: Fight[];
  sieges: Siege[];
  feuds: Feud[];
  /** What a house remembers past all mending, by house: the most its favour can reach. 100 when it has nothing to remember. */
  grudge: number[];
  /** The last things that happened, newest last, at most twelve: for the screen's account of a raid. */
  reports: Report[];
  /** Manors taken by the sword that Percy may yet order given back: by whom, from whom, and when. */
  taken: { manor: number; by: Side; from: Side; at: number }[];
}
export interface Report {
  tick: number;
  node: number;
  text: string;
  tone: Tone;
}

/** Who has a manor: a house by number (0 is yours), waste nobody has walled, or a freeholder. */
export type Holder = number;
/** The last two are of Rivals only, where yours has a name to the others as well. */
export type HouseKey = 'pennington' | 'hudleston' | 'furness' | 'broughton' | 'stanley';
export interface Deed {
  year: number;
  text: string;
  by: number;
}
/** What a planner remembers of plots and paths that failed, so it does not try them again at once. */
export type Memo = Record<string, number>;
export interface House {
  key: HouseKey;
  /** What it thinks of you, 0 to 100, and what for: the last eight deeds. */
  favour: number;
  deeds: Deed[];
  /** Favour bought with gifts since the last Michaelmas. */
  courted: number;
  /** The tick of the marriage between you, or 0. */
  wed: number;
  /** Its people are gone, and its land is for sale. */
  failed: boolean;
  memo: Memo;
  dale: GameState;
}
export interface Lease {
  manor: number;
  /** The house whose land it is. The tenant is always yours, but in Rivals. */
  of: number;
  /** The tenant, when it is not you. */
  to?: number;
  rent: number;
  until: number;
}
export interface Suit {
  manor: number;
  /** The house that sues, and the house that holds. One of them is yours. */
  by: number;
  against: number;
  /** Your serjeant-at-law is retained. */
  counsel: boolean;
  /** Quarter days it has been heard at, of four. */
  heard: number;
  /** Of those, how many the serjeant spoke at. Counted only in the story. */
  spoke?: number;
  /** In Rivals: the other house has a serjeant too. */
  theirs?: boolean;
}
export interface Walling {
  manor: number;
  by: number;
  until: number;
}
export interface Realm {
  /** The holder of each manor. */
  owner: Holder[];
  /** Freehold manors on the market, and until when. */
  sale: { manor: number; until: number }[];
  leases: Lease[];
  suits: Suit[];
  walling: Walling[];
  /** What the overlord, Percy, thinks of your house: 0 to 100. */
  standing: number;
  /** Standing bought with gifts since the last Michaelmas. */
  courted: number;
  /** Manors gained, by each way there is of gaining one. */
  gained: Record<Way, number>;
  houses: House[];
}
export type Way = 'walled' | 'bought' | 'leased' | 'married' | 'won' | 'taken';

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
  | { type: 'WALL'; manor: number }
  | { type: 'BUY'; manor: number }
  | { type: 'LEASE'; manor: number }
  | { type: 'QUIT'; manor: number }
  | { type: 'SUE'; manor: number }
  | { type: 'COUNSEL'; manor: number; on: boolean }
  | { type: 'DROP'; manor: number }
  | { type: 'MARRY'; house: number }
  /** To a house by number, or to the overlord (-1), or to Penrith (-2), Lathom (-3) or the king (-4): silver, or loads of a good out of your stores. */
  | { type: 'GIFT'; house: number; good: Good | null; n: number }
  /** Call up so many men so armed. They come from the cottages of the manors named, or from all. */
  | { type: 'LEVY'; men: Men; manors: number[] | null }
  | { type: 'STAND_DOWN' }
  /** Keep so many men by indenture, no more and no fewer. */
  | { type: 'RETAIN'; men: number }
  /** Send the men at home to stand at a node, or -1 for the hall. */
  | { type: 'POST'; node: number }
  | { type: 'POSTURE'; posture: Posture }
  /** Into the tower with people and stock, or out again. */
  | { type: 'SHUT'; shut: boolean }
  /** Lift from, burn or besiege a building of a neighbour's. */
  | { type: 'RAID'; house: number; target: number; men: Men; aim: 'lift' | 'burn' | 'siege' }
  /** Ride after a band that is on your land or driving off your stock. */
  | { type: 'CHASE'; band: number; men: Men }
  /** March on the besiegers of your own tower. */
  | { type: 'RELIEVE'; siege: number; men: Men }
  | { type: 'RECALL'; band: number }
  /** Pay the price of what you did more than they did, and shake hands. */
  | { type: 'SETTLE'; house: number }
  /** Put it to Percy. */
  | { type: 'ARBITRATE'; house: number }
  /** In Rivals: a bargain put to another house, one taken, refused or taken back, and a truce broken in front of everybody. */
  | { type: 'OFFER'; house: number; terms: Terms }
  | { type: 'TAKE'; bargain: number }
  | { type: 'REFUSE'; bargain: number }
  | { type: 'WITHDRAW'; bargain: number }
  | { type: 'BREAK'; house: number }
  | { type: 'CHOOSE'; choice: 'shut' | 'open' }
  /** An answer to what is asked (Saga.ask). */
  | { type: 'ANSWER'; ask: string; choice: string }
  /** The years between: from a closed chapter to the opening of the next. */
  | { type: 'TURN'; policy: Policy }
  | { type: 'SCHOOL'; person: number; school: School }
  /** Who goes to Bosworth, by manor and arm, or null for nobody. */
  | { type: 'MUSTER'; send: { manor: number; arm: Own['arm']; men: number }[] | null }
  /** A day on the road. */
  | { type: 'MARCH'; pace: Pace }
  /** On the field: an order, so many ticks, or the rest of it left to your captain. LEAVE when it is over and has been read. */
  | { type: 'FIELD'; order: FieldOrder }
  | { type: 'FIGHT'; ticks: number }
  | { type: 'HAND_OVER' }
  | { type: 'LEAVE' }
  /** From the last account on to Piel, 1487: a story that has closed goes on only when this is asked for. */
  | { type: 'CODA' }
  /** The landing is heard of: so many of the men who can be had in two days are put to hiding and driving, and the rest stand ready. */
  | { type: 'LANDING'; hide: number }
  | { type: 'CONTINUE' };
