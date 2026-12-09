/**
 * The game's tables. Cities and routes are JSON (src/content) because scripts/build-map.mjs reads
 * them too; everything else is here, typed.
 */
import citiesJson from '../content/cities.json';
import routesJson from '../content/routes.json';
import type { BuildingKind, CityId, GoodId, HouseId, TroopKind, UnitKind, WorkshopKind } from './types';

export interface CityDef {
  id: CityId;
  name: string;
  region: string;
  power: string;
  port: boolean;
  chapter: number;
  wealth: number;
  recruits: TroopKind[];
  workshop?: WorkshopKind;
  market: Partial<Record<GoodId, [number, 'p' | 'c' | 't']>>;
}

export const CITIES: CityDef[] = (citiesJson.cities as unknown[]).map(c => c as CityDef);
export const CITY: Record<CityId, CityDef> = Object.fromEntries(CITIES.map(c => [c.id, c]));

export interface RouteDef {
  a: CityId;
  b: CityId;
  days: number;
  kind: 'land' | 'sea';
  danger: number;
}

export const ROUTES: RouteDef[] = (routesJson.routes as [string, string, number, string, number][]).map(
  ([a, b, days, kind, danger]) => ({ a, b, days, kind: kind as 'land' | 'sea', danger }),
);

export const REGION_NAMES: Record<string, string> = {
  flanders: 'Flanders and England',
  gaul: 'France and the Empire',
  italy: 'Italy and Aragon',
  aegean: 'The Aegean',
  pontic: 'The Black Sea and Persia',
  levant: 'Cyprus, Egypt and Barbary',
  iberia: 'Castile, Portugal and the Isles',
  africa: 'Guinea and the Niger',
  north: 'Scotland, Iceland and the Baltic',
};

/** Italy, for objectives that count goods sold "in Italy". */
export const ITALY: CityId[] = ['milan', 'venice', 'genoa', 'florence', 'rome', 'naples', 'tolfa'];

export interface GoodDef {
  id: GoodId;
  name: string;
  unit: string;
}

export const GOODS: GoodDef[] = [
  { id: 'wool', name: 'Wool', unit: 'sack' },
  { id: 'cloth', name: 'Cloth', unit: 'bale' },
  { id: 'alum', name: 'Alum', unit: 'cantar' },
  { id: 'dyes', name: 'Madder and woad', unit: 'barrel' },
  { id: 'wine', name: 'Wine', unit: 'tun' },
  { id: 'salt', name: 'Salt', unit: 'barrel' },
  { id: 'silk', name: 'Silk', unit: 'bale' },
  { id: 'spices', name: 'Spices', unit: 'chest' },
  { id: 'sugar', name: 'Sugar', unit: 'loaf-chest' },
  { id: 'gold', name: 'Gold', unit: 'mark' },
  { id: 'furs', name: 'Furs', unit: 'timber' },
  { id: 'stockfish', name: 'Stockfish', unit: 'last' },
  { id: 'glass', name: 'Glass', unit: 'crate' },
  { id: 'arms', name: 'Arms and armour', unit: 'harness' },
];
export const GOOD: Record<GoodId, GoodDef> = Object.fromEntries(GOODS.map(g => [g.id, g])) as Record<GoodId, GoodDef>;
export const GOOD_IDS = GOODS.map(g => g.id);

/** A good's reference value, for net worth: the mean of its base prices across the map. */
export const GOOD_VALUE: Record<GoodId, number> = Object.fromEntries(
  GOOD_IDS.map(g => {
    const prices = CITIES.map(c => c.market[g]?.[0]).filter((p): p is number => p !== undefined);
    return [g, prices.reduce((a, b) => a + b, 0) / Math.max(1, prices.length)];
  }),
) as Record<GoodId, number>;

export interface UnitDef {
  kind: UnitKind;
  name: string;
  /** Land units walk; sea units sail. */
  medium: 'land' | 'sea';
  cost: number;
  upkeep: number;
  capacity: number;
  /** Multiplies a route's days. */
  pace: number;
  defence: number;
  blurb: string;
}

export const UNIT: Record<UnitKind, UnitDef> = {
  mule: { kind: 'mule', name: 'Mule train', medium: 'land', cost: 160, upkeep: 0.8, capacity: 24, pace: 1, defence: 2,
    blurb: 'Twenty mules and their drivers. Cheap, slow, and walks anywhere a road goes.' },
  cog: { kind: 'cog', name: 'Round ship', medium: 'sea', cost: 1100, upkeep: 3, capacity: 90, pace: 1.15, defence: 6,
    blurb: 'A deep-bellied carrack. Carries a great deal, sails slowly, and corsairs love her.' },
  galley: { kind: 'galley', name: 'Great galley', medium: 'sea', cost: 2200, upkeep: 7, capacity: 45, pace: 0.75, defence: 16,
    blurb: 'A Venetian-built merchant galley with oarsmen and crossbows. Fast, and hard to take.' },
  agent: { kind: 'agent', name: 'Agent', medium: 'land', cost: 250, upkeep: 1.5, capacity: 0, pace: 0.8, defence: 1,
    blurb: 'A factor who can court a prince, watch a rival, or arrange an accident in a counting house.' },
  company: { kind: 'company', name: 'Company', medium: 'land', cost: 0, upkeep: 0, capacity: 0, pace: 1.3, defence: 0,
    blurb: 'A condotta company, hired troop by troop. Earns its keep under contract.' },
};

export interface TroopDef {
  kind: TroopKind;
  name: string;
  cost: number;
  upkeep: number;
  power: number;
  /** Earliest year the troop can be hired. */
  from: number;
}

export const TROOP: Record<TroopKind, TroopDef> = {
  lance: { kind: 'lance', name: 'Lances', cost: 45, upkeep: 0.6, power: 4, from: 1460 },
  crossbow: { kind: 'crossbow', name: 'Crossbowmen', cost: 16, upkeep: 0.22, power: 1.5, from: 1460 },
  handgun: { kind: 'handgun', name: 'Handgunners', cost: 22, upkeep: 0.28, power: 2.2, from: 1466 },
  gun: { kind: 'gun', name: 'Guns', cost: 140, upkeep: 1.2, power: 7, from: 1460 },
};
export const TROOP_KINDS: TroopKind[] = ['lance', 'crossbow', 'handgun', 'gun'];

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  /** Cost of level 1, 2, 3. */
  cost: [number, number, number];
  needsPort?: boolean;
  blurb: string;
}

export const BUILDING: Record<BuildingKind, BuildingDef> = {
  agency: { kind: 'agency', name: 'Agency', cost: [400, 1100, 2400],
    blurb: 'A factor and a warehouse. Halves the dealing spread here, stores goods, and is needed for anything else.' },
  workshop: { kind: 'workshop', name: 'Workshop', cost: [1400, 2800, 5200],
    blurb: 'Makes the city\'s speciality into the agency\'s warehouse every day.' },
  bank: { kind: 'bank', name: 'Bank', cost: [2600, 4800, 8800],
    blurb: 'Takes deposits for a steady income, raises your credit, and lends to the city\'s prince.' },
  shipyard: { kind: 'shipyard', name: 'Shipyard', cost: [1200, 2400, 4200], needsPort: true,
    blurb: 'Builds ships a fifth cheaper and lets you build them in this port.' },
  barracks: { kind: 'barracks', name: 'Barracks', cost: [900, 1800, 3400],
    blurb: 'Lets companies hire every troop here, and veterans train a little each day in the yard.' },
};
export const BUILDING_KINDS: BuildingKind[] = ['agency', 'workshop', 'bank', 'shipyard', 'barracks'];

export interface WorkshopDef {
  kind: WorkshopKind;
  name: string;
  /** Per level per day. */
  inputs: Cargo;
  outputs: Cargo;
  /** Ducats per level per day (wages, fuel). */
  running: number;
  /** A prince's favour needed to hold the concession. */
  favour?: { power: string; min: number };
  /** Opens on this history event (by id). */
  opensWith?: string;
}

type Cargo = Partial<Record<GoodId, number>>;

export const WORKSHOP: Record<WorkshopKind, WorkshopDef> = {
  dyeworks: { kind: 'dyeworks', name: 'Dyeworks', inputs: { wool: 2, alum: 1, dyes: 1 }, outputs: { cloth: 3 }, running: 4 },
  glassworks: { kind: 'glassworks', name: 'Glassworks', inputs: {}, outputs: { glass: 2 }, running: 9 },
  armoury: { kind: 'armoury', name: 'Armoury', inputs: {}, outputs: { arms: 1 }, running: 14 },
  alumworks: { kind: 'alumworks', name: 'Alum works', inputs: {}, outputs: { alum: 4 }, running: 10, opensWith: 'tolfa_alum' },
  sugarworks: { kind: 'sugarworks', name: 'Sugar estate', inputs: {}, outputs: { sugar: 3 }, running: 9 },
  fishery: { kind: 'fishery', name: 'Stockfish drying', inputs: { salt: 1 }, outputs: { stockfish: 5 }, running: 5 },
};

export interface HouseDef {
  id: HouseId;
  name: string;
  home: CityId;
  /** How it treats the player: hostile houses scheme against you. */
  temper: 'hostile' | 'rival' | 'friendly';
  cash: number;
  blurb: string;
}

export const HOUSES: HouseDef[] = [
  { id: 'stpol', name: 'St Pol and Ribérac', home: 'bruges', temper: 'hostile', cash: 3000,
    blurb: 'Simon de St Pol and his father Jordan, vicomte de Ribérac. Wine, Madeira sugar, and a long memory.' },
  { id: 'doria', name: 'Doria of Genoa', home: 'genoa', temper: 'hostile', cash: 3500,
    blurb: 'Pagano Doria\'s house: Genoese silk and the Black Sea, charm in front and a knife behind.' },
  { id: 'vatachino', name: 'The Vatachino', home: 'venice', temper: 'rival', cash: 4500,
    blurb: 'A company with no face: Martin in Bruges, David de Salmeton in Cyprus, and money from somewhere.' },
  { id: 'medici', name: 'The Medici bank', home: 'florence', temper: 'friendly', cash: 9000,
    blurb: 'Tommaso Portinari keeps the Bruges branch. The Medici lend to you, and to everyone.' },
];

export const HOUSE_COLOUR: Record<HouseId, string> = {
  player: 'var(--hn-player)',
  stpol: 'var(--hn-stpol)',
  doria: 'var(--hn-doria)',
  vatachino: 'var(--hn-vatachino)',
  medici: 'var(--hn-medici)',
};

export const POWER_NAMES: Record<string, string> = {
  burgundy: 'Burgundy', england: 'England', empire: 'the Empire', france: 'France', lorraine: 'Lorraine',
  savoy: 'Savoy', milan: 'Milan', venice: 'Venice', genoa: 'Genoa', florence: 'Florence', papacy: 'the Pope',
  naples: 'Naples', aragon: 'Aragon', ragusa: 'Ragusa', ottoman: 'the Turk', knights: 'the Knights of St John',
  trebizond: 'Trebizond', aqqoyunlu: 'Uzun Hasan', cyprus: 'Cyprus', mamluk: 'the Mamluk Sultan',
  hafsid: 'Tunis', castile: 'Castile', portugal: 'Portugal', mandinka: 'the Mandinka', songhai: 'Songhai',
  scotland: 'Scotland', denmark: 'Denmark', hanse: 'the Hanse', swiss: 'the Swiss', carlotta: 'Queen Carlotta', granada: 'Granada',
};

export interface ChapterDef {
  index: number;
  title: string;
  year: number;
  opens: string[];
  intro: string;
  outro: string;
  reward: { cash: number; standing: number };
}

export const CHAPTERS: ChapterDef[] = [
  { index: 0, title: 'Niccolò Rising', year: 1460, opens: ['flanders', 'gaul', 'italy'],
    intro: 'Bruges, 1460. Marian de Charetty\'s dyeworks, Astorre\'s company idle in the town with a Burgundian offer of winter quarters that lapses on 2 March unless you take it, and a lad called Claes who sees further than anyone thinks. Feed the dyeworks, sell its cloth, and make the house pay.',
    outro: 'The dyeworks run, Astorre has been paid, and the Charetty name is worth more than it was. Florence and the East are calling.',
    reward: { cash: 1000, standing: 8 } },
  { index: 1, title: 'The Spring of the Ram', year: 1461, opens: ['aegean', 'pontic'],
    intro: 'The last Greek emperor holds Trebizond, and its silk goes to whoever sails there first. Doria means it to be him.',
    outro: 'Silk from the Black Sea fills Italian looms with your mark on the bales. The Medici have noticed you.',
    reward: { cash: 2000, standing: 8 } },
  { index: 2, title: 'Race of Scorpions', year: 1464, opens: ['levant'],
    intro: 'Cyprus: two claimants, one crown, and sugar enough for all of Europe. James of Lusignan is hiring.',
    outro: 'Famagusta has fallen, King James remembers who helped, and the Kouklia cane is yours to crush.',
    reward: { cash: 3000, standing: 8 } },
  { index: 3, title: 'Scales of Gold', year: 1467, opens: ['iberia', 'africa'],
    intro: 'Somewhere beyond the Gambia is Timbuktu, and gold by the hundredweight. The Vatachino are already there.',
    outro: 'African gold sits in your strongroom. A bank of your own is no longer a dream but a ledger.',
    reward: { cash: 5000, standing: 8 } },
  { index: 4, title: 'The Unicorn Hunt', year: 1470, opens: ['north'],
    intro: 'Scotland and Egypt, Edinburgh and Alexandria. Men are hunting a unicorn, and you are hunting a house that keeps hunting you.',
    outro: 'Your agents are everywhere now, and the princes owe you money. That is a kind of power.',
    reward: { cash: 6000, standing: 6 } },
  { index: 5, title: 'To Lie with Lions', year: 1473, opens: [],
    intro: 'Iceland\'s fish, Danzig\'s furs, and a rival who will not stop. Time to answer them.',
    outro: 'Your rivals have learned what it costs to cross you. The Duke of Burgundy, meanwhile, wants an army.',
    reward: { cash: 8000, standing: 6 } },
  { index: 6, title: 'Caprice and Rondo', year: 1475, opens: [],
    intro: 'Charles the Bold is at war with everyone: Neuss, Grandson, Morat, Nancy. Every captain in Europe is in his pay or his way.',
    outro: 'The Burgundian wars are spent, and so, for many, is Burgundy. Your house is not.',
    reward: { cash: 10000, standing: 6 } },
  { index: 7, title: 'Gemini', year: 1479, opens: [],
    intro: 'The last turn of the wheel. Banks in five cities, the regard of princes, and a fortune that will outlast you.',
    outro: 'The House of Niccolò stands: a bank, a fleet, an army and a name. Play on to 1484 to see how high it climbs.',
    reward: { cash: 0, standing: 10 } },
];

/** Starting position for each difficulty. */
export const DIFFICULTY = {
  // `variety` is stated for every preset (CLAUDE.md invariant 3): the faithful game is the default,
  // and a new optional rule can never leak into it by omission.
  // `overhead`: the player's household, a share of net worth a year (tick.ts); the rivals pay 6%.
  apprentice: { cash: 2400, credit: 1.4, rivalCash: 0.75, scheme: 1.6, danger: 0.7, overhead: 0.04, variety: false },
  factor: { cash: 1800, credit: 1, rivalCash: 1, scheme: 1, danger: 1, overhead: 0.06, variety: false },
  banker: { cash: 1300, credit: 0.8, rivalCash: 1.35, scheme: 0.7, danger: 1.3, overhead: 0.07, variety: false },
} as const;

/** Day 0 is 1 January 1460. Years are 365 days: the game keeps no leap years. */
export const START_YEAR = 1460;
export const END_YEAR = 1484;
export const END_DAY = (END_YEAR - START_YEAR) * 365;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function yearOf(day: number): number {
  return START_YEAR + Math.floor(day / 365);
}

export function dateOf(day: number): { year: number; month: number; dom: number } {
  const year = yearOf(day);
  let d = day % 365;
  let month = 0;
  while (d >= MONTH_DAYS[month]) {
    d -= MONTH_DAYS[month];
    month++;
  }
  return { year, month, dom: d + 1 };
}

export function formatDate(day: number): string {
  const { year, month, dom } = dateOf(day);
  return `${dom} ${MONTHS[month]} ${year}`;
}

export function shortDate(day: number): string {
  const { year, month, dom } = dateOf(day);
  return `${dom} ${MONTHS[month].slice(0, 3)} ${year}`;
}

/** Day number of a date. month is 1-12. */
export function dayOf(year: number, month: number, dom = 1): number {
  let d = (year - START_YEAR) * 365;
  for (let m = 0; m < month - 1; m++) d += MONTH_DAYS[m];
  return d + dom - 1;
}

export const UNIT_KINDS_FOR_SALE: Exclude<UnitKind, 'company'>[] = ['mule', 'cog', 'galley', 'agent'];
