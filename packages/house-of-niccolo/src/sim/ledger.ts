/**
 * The player's ledger: trading profit by route (a ship, a train, or dealing from a warehouse) and by
 * city, for this year and last and lifetime; a monthly balance sheet series for the house and the
 * rivals' net worth; the day each chapter was won; and the game's highlights for the final report.
 *
 * Writing happens inside the reducer (trade.ts records every player deal, tick.ts the running costs,
 * route loops and the monthly point). Reading is `ledgerView`, which returns render-ready rows.
 * Nothing here draws on the dice, so a game with or without the ledger plays the same.
 */
import { CHAPTERS, CITY, GOOD_IDS, GOOD_VALUE, HOUSES, TROOP, TROOP_KINDS, UNIT, dateOf, yearOf } from './content';
import type {
  AiHouseId, Cargo, CityId, GameState, GoodId, HouseId, Ledger, LedgerLine, LedgerYear, Unit, UnitKind,
} from './types';
import { buildingValue, cityName, netWorth } from './world';

/** Columns of each `ledger.series` row. Every value is a whole number of ducats (day excepted). */
export const SERIES_COLUMNS = [
  'day', 'cash', 'debt', 'goods', 'buildings', 'fleet', 'companies', 'loans', 'worth',
  'stpol', 'doria', 'vatachino', 'medici',
] as const;
/** 24 years of months is 288 points, plus the first day. */
export const SERIES_CAP = 300;
export const SERIES_STRIDE = SERIES_COLUMNS.length;

const RIVALS: AiHouseId[] = ['stpol', 'doria', 'vatachino', 'medici'];

export function emptyLine(): LedgerLine {
  return { bought: 0, sold: 0, qtyBought: 0, qtySold: 0, running: 0, trips: 0 };
}

function emptyYear(): LedgerYear {
  return { routes: {}, cities: {} };
}

export function emptyLedger(day: number): Ledger {
  return {
    since: day,
    year: yearOf(day),
    current: emptyYear(),
    last: null,
    lifetime: {},
    series: '',
    chapters: CHAPTERS.map(() => null),
    highlights: [],
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function roundLine(l: LedgerLine): LedgerLine {
  return { bought: r2(l.bought), sold: r2(l.sold), qtyBought: l.qtyBought, qtySold: l.qtySold, running: r2(l.running), trips: l.trips };
}

function roundYear(y: LedgerYear): LedgerYear {
  const out = emptyYear();
  for (const k in y.routes) out.routes[k] = roundLine(y.routes[k]);
  for (const k in y.cities) out.cities[k] = roundLine(y.cities[k]);
  return out;
}

/** Turn the year over when the calendar has: last year's accounts kept (rounded), this year's empty. */
export function rollLedger(s: GameState): void {
  const l = s.ledger;
  const year = yearOf(s.day);
  if (l.year === year) return;
  l.last = l.year === year - 1 ? roundYear(l.current) : null;
  l.current = emptyYear();
  l.year = year;
}

/** The key a deal is booked under: the unit's id, or the warehouse's. */
export function routeKeyOf(unitId: string | null, city: CityId): string {
  return unitId ?? `wh:${city}`;
}

function lifetimeLine(s: GameState, key: string, city: CityId): Ledger['lifetime'][string] {
  const l = s.ledger;
  const u = key.startsWith('wh:') ? undefined : s.units.find(x => x.id === key);
  const name = u ? u.name : `Warehouse at ${cityName(city)}`;
  const kind: UnitKind | 'warehouse' = u ? u.kind : 'warehouse';
  let line = l.lifetime[key];
  if (!line) {
    line = { ...emptyLine(), name, kind };
    l.lifetime[key] = line;
  } else if (u) line.name = u.name;
  return line;
}

/** Book one deal of the player's. `value` is the ducats paid (buy) or received (sell). */
export function recordTrade(
  s: GameState, owner: HouseId, city: CityId, side: 'buy' | 'sell', qty: number, value: number, unitId: string | null,
): void {
  if (owner !== 'player' || !s.ledger) return;
  rollLedger(s);
  const key = routeKeyOf(unitId, city);
  const lines = [
    (s.ledger.current.routes[key] ??= emptyLine()),
    (s.ledger.current.cities[city] ??= emptyLine()),
  ];
  const life = lifetimeLine(s, key, city);
  for (const ln of lines) {
    if (side === 'buy') { ln.bought += value; ln.qtyBought += qty; } else { ln.sold += value; ln.qtySold += qty; }
  }
  if (side === 'buy') { life.bought = r2(life.bought + value); life.qtyBought += qty; } else { life.sold = r2(life.sold + value); life.qtySold += qty; }
}

/** A trading unit's keep, guards and passage, charged to its route. Only once it has traded. */
export function recordRunning(s: GameState, u: Unit, amount: number): void {
  if (u.owner !== 'player' || !s.ledger || amount <= 0) return;
  const life = s.ledger.lifetime[u.id];
  if (!life) return;
  rollLedger(s);
  const ln = (s.ledger.current.routes[u.id] ??= emptyLine());
  ln.running += amount;
  life.running = r2(life.running + amount);
}

/** A trade route's loop completed. */
export function recordTrip(s: GameState, u: Unit): void {
  if (u.owner !== 'player' || !s.ledger) return;
  rollLedger(s);
  (s.ledger.current.routes[u.id] ??= emptyLine()).trips += 1;
  lifetimeLine(s, u.id, u.at ?? '').trips += 1;
}

export function recordChapter(s: GameState, index: number): void {
  if (!s.ledger) return;
  while (s.ledger.chapters.length <= index) s.ledger.chapters.push(null);
  s.ledger.chapters[index] = s.day;
}

// ---------------------------------------------------------------------------------------------

export interface BalanceSheet {
  cash: number;
  debt: number;
  /** Goods in holds and warehouses, at four fifths of their reference value. */
  goods: number;
  /** Buildings at three fifths of what they cost. */
  buildings: number;
  /** Ships, trains and agents at half their price. */
  fleet: number;
  /** Companies: their men at two fifths of what they cost to hire. */
  companies: number;
  /** Loans out to princes (the player only). */
  loans: number;
  /** Net worth, exactly as `netWorth` counts it. */
  worth: number;
}

/** The house's net worth taken apart into the headings `netWorth` adds up. */
export function balanceSheet(s: GameState, owner: HouseId): BalanceSheet {
  const h = s.houses[owner];
  let goods = 0;
  const addGoods = (c: Cargo) => {
    for (const g of GOOD_IDS) goods += (c[g] ?? 0) * GOOD_VALUE[g] * 0.8;
  };
  let fleet = 0;
  let companies = 0;
  for (const u of s.units) {
    if (u.owner !== owner) continue;
    addGoods(u.cargo);
    if (u.kind === 'company') {
      for (const k of TROOP_KINDS) companies += u.troops[k] * TROOP[k].cost * 0.4;
    } else fleet += UNIT[u.kind].cost * 0.5;
  }
  for (const w of s.warehouses) if (w.owner === owner) addGoods(w.goods);
  let buildings = 0;
  for (const b of s.buildings) if (b.owner === owner) buildings += buildingValue(b) * 0.6;
  let loans = 0;
  if (owner === 'player') for (const l of s.loans) loans += l.amount;
  return {
    cash: Math.round(h.cash), debt: Math.round(h.debt), goods: Math.round(goods), buildings: Math.round(buildings),
    fleet: Math.round(fleet), companies: Math.round(companies), loans: Math.round(loans), worth: netWorth(s, owner),
  };
}

/** Add this month's point (called on the first of each month, and on day 0). */
export function snapshot(s: GameState): void {
  if (!s.ledger) return;
  const b = balanceSheet(s, 'player');
  const row = [s.day, b.cash, b.debt, b.goods, b.buildings, b.fleet, b.companies, b.loans, b.worth, ...RIVALS.map(id => netWorth(s, id))];
  const text = row.map(n => Math.round(n)).join(',');
  let ser = s.ledger.series;
  const cut = ser.lastIndexOf(';');
  const last = ser.slice(cut + 1);
  if (ser && Number(last.slice(0, last.indexOf(','))) === s.day) ser = cut >= 0 ? `${ser.slice(0, cut)};${text}` : text;
  else ser = ser ? `${ser};${text}` : text;
  // Past the cap, the oldest point goes (a 24-year game never reaches it).
  let points = 1;
  for (let i = 0; i < ser.length; i++) if (ser.charCodeAt(i) === 59) points++;
  if (points > SERIES_CAP) ser = ser.slice(ser.indexOf(';') + 1);
  s.ledger.series = ser;
}

/** The daily hook: turn the year, and take the monthly point on the first of a month. */
export function ledgerDay(s: GameState): void {
  if (!s.ledger) return;
  rollLedger(s);
  if (dateOf(s.day).dom === 1) snapshot(s);
}

// ---------------------------------------------------------------------------------------------
// Reading: ready-to-render rows.

export interface SeriesPoint {
  day: number;
  cash: number;
  debt: number;
  goods: number;
  buildings: number;
  fleet: number;
  companies: number;
  loans: number;
  worth: number;
  rivals: Record<AiHouseId, number>;
}

export function seriesPoints(s: GameState): SeriesPoint[] {
  const text = s.ledger?.series;
  const out: SeriesPoint[] = [];
  if (typeof text !== 'string' || !text) return out;
  for (const part of text.split(';')) {
    const r = part.split(',').map(Number);
    if (r.length !== SERIES_STRIDE) continue;
    out.push({
      day: r[0], cash: r[1], debt: r[2], goods: r[3], buildings: r[4], fleet: r[5], companies: r[6], loans: r[7], worth: r[8],
      rivals: { stpol: r[9], doria: r[10], vatachino: r[11], medici: r[12] },
    });
  }
  return out;
}

export interface RouteRow {
  key: string;
  name: string;
  kind: UnitKind | 'warehouse';
  /** The unit, or null for a warehouse line. */
  unitId: string | null;
  /** The warehouse's city, or null for a unit. */
  city: CityId | null;
  /** The unit still sails or walks for the house (always true for a warehouse). */
  active: boolean;
  bought: number;
  sold: number;
  running: number;
  /** sold - bought - running, whole ducats. */
  profit: number;
  qtyBought: number;
  qtySold: number;
  trips: number;
}

export interface CityRow {
  city: CityId;
  name: string;
  bought: number;
  sold: number;
  /** sold - bought. */
  net: number;
  qtyBought: number;
  qtySold: number;
}

export interface LedgerTotals {
  bought: number;
  sold: number;
  running: number;
  profit: number;
}

export interface LedgerView {
  year: number;
  routes: { current: RouteRow[]; last: RouteRow[]; lifetime: RouteRow[] };
  cities: { current: CityRow[]; last: CityRow[] };
  totals: { current: LedgerTotals; last: LedgerTotals | null; lifetime: LedgerTotals };
  balance: BalanceSheet;
  rivals: { id: AiHouseId; name: string; worth: number }[];
  series: SeriesPoint[];
}

function routeRow(s: GameState, key: string, ln: LedgerLine): RouteRow {
  const life = s.ledger.lifetime[key];
  const wh = key.startsWith('wh:');
  const u = wh ? undefined : s.units.find(x => x.id === key && x.owner === 'player');
  return {
    key,
    name: u?.name ?? life?.name ?? key,
    kind: life?.kind ?? (wh ? 'warehouse' : 'mule'),
    unitId: wh ? null : key,
    city: wh ? key.slice(3) : null,
    active: wh || !!u,
    bought: Math.round(ln.bought),
    sold: Math.round(ln.sold),
    running: Math.round(ln.running),
    profit: Math.round(ln.sold - ln.bought - ln.running),
    qtyBought: ln.qtyBought,
    qtySold: ln.qtySold,
    trips: ln.trips,
  };
}

function cityRow(city: CityId, ln: LedgerLine): CityRow {
  return {
    city, name: CITY[city]?.name ?? city, bought: Math.round(ln.bought), sold: Math.round(ln.sold),
    net: Math.round(ln.sold - ln.bought), qtyBought: ln.qtyBought, qtySold: ln.qtySold,
  };
}

const byProfit = (a: RouteRow, b: RouteRow) => b.profit - a.profit || (a.key < b.key ? -1 : 1);
const byNet = (a: CityRow, b: CityRow) => b.net - a.net || (a.city < b.city ? -1 : 1);

function totals(lines: LedgerLine[]): LedgerTotals {
  let bought = 0, sold = 0, running = 0;
  for (const l of lines) { bought += l.bought; sold += l.sold; running += l.running; }
  return { bought: Math.round(bought), sold: Math.round(sold), running: Math.round(running), profit: Math.round(sold - bought - running) };
}

/** The year as the calendar has it, even if the ledger has not turned over yet (no trade since). */
function yearsNow(s: GameState): { current: LedgerYear; last: LedgerYear | null; year: number } {
  const l = s.ledger;
  const year = yearOf(s.day);
  if (l.year === year) return { current: l.current, last: l.last, year };
  return { current: emptyYear(), last: l.year === year - 1 ? l.current : null, year };
}

export function ledgerView(s: GameState): LedgerView {
  const { current, last, year } = yearsNow(s);
  const routes = (y: LedgerYear | null) => (y ? Object.entries(y.routes).map(([k, ln]) => routeRow(s, k, ln)).sort(byProfit) : []);
  const cities = (y: LedgerYear | null) => (y ? Object.entries(y.cities).map(([c, ln]) => cityRow(c, ln)).sort(byNet) : []);
  return {
    year,
    routes: {
      current: routes(current),
      last: routes(last),
      lifetime: Object.entries(s.ledger.lifetime).map(([k, ln]) => routeRow(s, k, ln)).sort(byProfit),
    },
    cities: { current: cities(current), last: cities(last) },
    totals: {
      current: totals(Object.values(current.routes)),
      last: last ? totals(Object.values(last.routes)) : null,
      lifetime: totals(Object.values(s.ledger.lifetime)),
    },
    balance: balanceSheet(s, 'player'),
    rivals: HOUSES.map(h => ({ id: h.id as AiHouseId, name: s.houses[h.id].name, worth: netWorth(s, h.id) })),
    series: seriesPoints(s),
  };
}

/** Value of a good at its reference price: for reports. */
export function goodValue(g: GoodId, qty: number): number {
  return Math.round(GOOD_VALUE[g] * qty);
}
