/**
 * Helpers the reducer uses on its working copy. Everything here mutates the draft it is given:
 * processAction clones the state once, then the whole day is worked on that clone.
 */
import { BUILDING, CITY, DIFFICULTY, GOOD_IDS, GOOD_VALUE, TROOP, TROOP_KINDS, UNIT, yearOf } from './content';
import { next } from './rng';
import type {
  AiHouseId,
  Building, BuildingKind, Cargo, Chronicle, ChronicleKind, CityId, GameState, GoodId, HouseId, Troops, Unit, Warehouse,
} from './types';

export function roll(s: GameState): number {
  const r = next(s.rngSeed);
  s.rngSeed = r.seed;
  return r.value;
}

export function rollInt(s: GameState, min: number, max: number): number {
  return min + Math.floor(roll(s) * (max - min + 1));
}

export function pick<T>(s: GameState, items: readonly T[]): T {
  return items[Math.floor(roll(s) * items.length)];
}

export const CHRONICLE_CAP = 160;

export const HIGHLIGHTS_CAP = 100;

/** Every chronicle kind, for filters (and the harness). */
export const CHRONICLE_KINDS: ChronicleKind[] = [
  'arrival', 'trade', 'rival', 'debt', 'war', 'revolt', 'plague', 'contract', 'chapter', 'event', 'building', 'history',
  'raid', 'agent', 'fleet',
];

/**
 * Write a chronicle entry. `kind` says what it is about (the UI filters and plays sounds by it).
 * Story entries, wars and anything marked `major` are also kept in the ledger's highlights, which
 * outlive the chronicle's cap and make the final report.
 */
export function log(
  s: GameState, kind: ChronicleKind, text: string, tone: Chronicle['tone'] = 'info', city?: CityId, major = false,
): void {
  const entry: Chronicle = { day: s.day, text, tone, kind, ...(city ? { city } : {}) };
  s.chronicle.unshift(entry);
  if (s.chronicle.length > CHRONICLE_CAP) s.chronicle.length = CHRONICLE_CAP;
  if ((major || tone === 'story' || (kind === 'war' && tone !== 'info')) && s.ledger) {
    const hl = s.ledger.highlights;
    hl.push({ ...entry });
    // Past the cap the oldest chance event goes first; the story (chapters, history, the great
    // wars) is kept, so twenty-four years of Varied fortunes cannot push the early chapters out.
    while (hl.length > HIGHLIGHTS_CAP) {
      const i = hl.findIndex(h => h.tone !== 'story');
      hl.splice(i >= 0 ? i : 0, 1);
    }
  }
}

export function newId(s: GameState, prefix: string): string {
  s.nextId += 1;
  return `${prefix}${s.nextId}`;
}

export function cargoTotal(c: Cargo): number {
  let n = 0;
  for (const g of GOOD_IDS) n += c[g] ?? 0;
  return n;
}

export function addCargo(c: Cargo, good: GoodId, qty: number): void {
  const v = (c[good] ?? 0) + qty;
  if (v <= 0) delete c[good];
  else c[good] = v;
}

export function emptyTroops(): Troops {
  return { lance: 0, crossbow: 0, handgun: 0, gun: 0 };
}

export function troopCount(t: Troops): number {
  return t.lance + t.crossbow + t.handgun + t.gun;
}

/** A company's fighting strength, veterans counting for up to half again. */
export function strength(u: Unit): number {
  if (u.kind !== 'company') return 0;
  let p = 0;
  for (const k of TROOP_KINDS) p += u.troops[k] * TROOP[k].power;
  return p * (1 + 0.5 * u.veterancy);
}

export function upkeep(u: Unit): number {
  if (u.kind === 'company') {
    let c = 0;
    for (const k of TROOP_KINDS) c += u.troops[k] * TROOP[k].upkeep;
    return c;
  }
  return UNIT[u.kind].upkeep + (u.guards ? 1.2 : 0);
}

export function defence(u: Unit): number {
  const base = u.kind === 'company' ? strength(u) : UNIT[u.kind].defence;
  return base * (u.guards ? 3 : 1);
}

export function building(s: GameState, owner: HouseId, city: CityId, kind: BuildingKind): Building | undefined {
  return s.buildings.find(b => b.owner === owner && b.city === city && b.kind === kind);
}

export function activeBuilding(s: GameState, owner: HouseId, city: CityId, kind: BuildingKind): Building | undefined {
  const b = building(s, owner, city, kind);
  return b && b.disabledUntil <= s.day ? b : undefined;
}

export function warehouse(s: GameState, owner: HouseId, city: CityId): Warehouse | undefined {
  return s.warehouses.find(w => w.owner === owner && w.city === city);
}

export function ensureWarehouse(s: GameState, owner: HouseId, city: CityId): Warehouse {
  let w = warehouse(s, owner, city);
  if (!w) {
    w = { owner, city, goods: {} };
    s.warehouses.push(w);
  }
  return w;
}

/** A warehouse holds 150 a level of the agency above it. */
export function warehouseCap(s: GameState, owner: HouseId, city: CityId): number {
  const a = building(s, owner, city, 'agency');
  return a ? 150 * a.level : 0;
}

export function buildingValue(b: Building): number {
  let v = 0;
  for (let i = 0; i < b.level; i++) v += BUILDING[b.kind].cost[i];
  return v;
}

/** Net worth: cash, goods at their reference value, buildings and craft at a discount, less debt. */
export function netWorth(s: GameState, owner: HouseId): number {
  const h = s.houses[owner];
  let v = h.cash - h.debt;
  const goods = (c: Cargo) => {
    for (const g of GOOD_IDS) v += (c[g] ?? 0) * GOOD_VALUE[g] * 0.8;
  };
  for (const u of s.units) {
    if (u.owner !== owner) continue;
    goods(u.cargo);
    if (u.kind === 'company') {
      for (const k of TROOP_KINDS) v += u.troops[k] * TROOP[k].cost * 0.4;
    } else v += UNIT[u.kind].cost * 0.5;
  }
  for (const w of s.warehouses) if (w.owner === owner) goods(w.goods);
  for (const b of s.buildings) if (b.owner === owner) v += buildingValue(b) * 0.6;
  if (owner === 'player') for (const l of s.loans) v += l.amount;
  return Math.round(v);
}

/** True for a house a person plays: the player's, and online each house in `s.people`. */
export function isPerson(s: GameState, id: HouseId): boolean {
  return id === 'player' || (!!s.people && s.people.includes(id as AiHouseId));
}

/** Every house people play: the player's first, then `s.people` in order. */
export function personHouses(s: GameState): HouseId[] {
  return s.people?.length ? ['player', ...s.people] : ['player'];
}

/**
 * An entry for one house's chronicle: the player's as always (log), and online an entry marked `to` for
 * another house a person plays (houseView shows each house only its own). For the computer's, nothing,
 * exactly as the `if (owner === 'player') log(...)` it replaces.
 */
export function tell(
  s: GameState, owner: HouseId, kind: ChronicleKind, text: string, tone: Chronicle['tone'] = 'info', city?: CityId, major = false,
): void {
  if (owner === 'player') return log(s, kind, text, tone, city, major);
  if (!isPerson(s, owner)) return;
  s.chronicle.unshift({ day: s.day, text, tone, kind, ...(city ? { city } : {}), to: owner });
  if (s.chronicle.length > CHRONICLE_CAP) s.chronicle.length = CHRONICLE_CAP;
}

/** What each level of a bank adds to the Medici line. */
export const BANK_CREDIT = 600;

/** The Medici credit line: two fifths of what the house is worth, more for each bank it runs. */
export function creditLimit(s: GameState, owner: HouseId = 'player'): number {
  const h = s.houses[owner];
  const worth = netWorth(s, owner) + h.debt;
  const banks = s.buildings.filter(b => b.owner === owner && b.kind === 'bank').reduce((n, b) => n + b.level, 0);
  const d = DIFFICULTY[s.difficulty];
  return Math.round((Math.max(2500, worth * 0.4) + banks * BANK_CREDIT + h.standing * 20) * d.credit);
}

/** The house's books: income and spending by heading, this year and last. */
export function book(s: GameState, owner: HouseId, heading: string, amount: number): void {
  const b = s.houses[owner].books;
  const year = yearOf(s.day);
  if (b.year !== year) {
    b.last = b.year === year - 1 ? b.current : {};
    b.current = {};
    b.year = year;
  }
  b.current[heading] = (b.current[heading] ?? 0) + amount;
}

/** Pay from the house's purse, drawing on credit (any house a person plays) when the purse is empty. */
export function spend(s: GameState, owner: HouseId, amount: number, heading: string): void {
  book(s, owner, heading, -amount);
  const h = s.houses[owner];
  h.cash -= amount;
  if (isPerson(s, owner) && h.cash < 0) {
    h.debt += -h.cash;
    h.cash = 0;
  }
}

export function earn(s: GameState, owner: HouseId, amount: number, heading: string): void {
  book(s, owner, heading, amount);
  s.houses[owner].cash += amount;
}

export function adjustFavour(s: GameState, power: string, delta: number): void {
  s.favour[power] = Math.max(-100, Math.min(100, (s.favour[power] ?? 0) + delta));
}

export function adjustStanding(s: GameState, owner: HouseId, delta: number): void {
  const h = s.houses[owner];
  h.standing = Math.max(0, Math.min(100, h.standing + delta));
}

export function cityName(id: CityId): string {
  return CITY[id]?.name ?? id;
}

export function houseName(s: GameState, id: HouseId): string {
  return s.houses[id]?.name ?? id;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function unitsAt(s: GameState, city: CityId): Unit[] {
  return s.units.filter(u => u.at === city);
}

export function unitById(s: GameState, id: string): Unit | undefined {
  return s.units.find(u => u.id === id);
}

export function makeUnit(s: GameState, owner: HouseId, kind: Unit['kind'], city: CityId, name: string): Unit {
  const u: Unit = {
    id: newId(s, 'u'),
    owner,
    kind,
    name,
    at: city,
    from: null,
    to: null,
    progress: 0,
    legDays: 0,
    passage: false,
    path: [],
    cargo: {},
    guards: false,
    route: null,
    routeDone: false,
    task: { kind: 'none' },
    troops: emptyTroops(),
    veterancy: 0,
    startStrength: 0,
  };
  s.units.push(u);
  return u;
}

const NAMES: Record<string, string[]> = {
  mule: ['The Bruges road', 'Saint Christopher', 'The long train', 'The grey mules', 'Saint James', 'The Alpine train', 'The dyers\' train', 'The fair-goers'],
  cog: ['Ghost', 'Doria', 'San Niccolò', 'Fleur de Lys', 'Peter', 'Unicorn', 'Ciaretti', 'Saint Hippolyte', 'Marian', 'Katelina'],
  galley: ['Doria', 'Ciaretti', 'San Marco', 'Lion of Flanders', 'Golden Ram', 'Mermaid', 'Swan'],
  agent: ['Gregorio', 'Julius', 'Tobie', 'Godscalc', 'Loppe', 'John le Grant', 'Diniz', 'Bel', 'Nerio'],
  company: ['Astorre\'s company', 'The Charetty lances', 'Thomas\'s company', 'The Bruges bands', 'Lyon company'],
};

export function nameFor(s: GameState, owner: HouseId, kind: Unit['kind']): string {
  const list = NAMES[kind];
  const used = new Set(s.units.filter(u => u.owner === owner).map(u => u.name));
  for (const n of list) if (!used.has(n)) return n;
  return `${list[0]} ${s.units.filter(u => u.owner === owner && u.kind === kind).length + 1}`;
}
