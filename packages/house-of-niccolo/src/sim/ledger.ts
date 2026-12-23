/**
 * The player's ledger: trading profit by route (a ship, a train, or dealing from a warehouse) and by
 * city, for this year and last and lifetime; a monthly balance sheet series for the house and the
 * rivals' net worth; the day each chapter was won; and the game's highlights for the final report.
 *
 * Writing happens inside the reducer (trade.ts records every player deal, tick.ts the running costs,
 * route loops and the monthly point). Reading is `ledgerView`, which returns render-ready rows.
 * Nothing here draws on the dice, so a game with or without the ledger plays the same.
 */
import { CHAPTERS, CITY, GOOD_IDS, GOOD_VALUE, HOUSES, TROOP, TROOP_KINDS, UNIT, WORKSHOP, dateOf, yearOf } from './content';
import type {
  AiHouseId, Basis, Cargo, CityId, GameState, GoodId, HouseId, Ledger, LedgerLine, LedgerYear, SaleRecord, Unit, UnitKind,
} from './types';
import { buildingValue, cityName, isPerson, netWorth } from './world';

/**
 * The accounts book a house keeps: the player's (`s.ledger`), and online each other person's own
 * (`personal`, kept in step by the same rules). The computer's houses keep none.
 */
export function ledgerOf(s: GameState, owner: HouseId): Ledger | null {
  if (owner === 'player') return s.ledger ?? null;
  if (!isPerson(s, owner)) return null;
  return s.personal?.[owner as AiHouseId]?.ledger ?? null;
}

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
  const out: LedgerLine = { bought: r2(l.bought), sold: r2(l.sold), qtyBought: l.qtyBought, qtySold: l.qtySold, running: r2(l.running), trips: l.trips };
  if (l.xIn) out.xIn = r2(l.xIn);
  if (l.xOut) out.xOut = r2(l.xOut);
  return out;
}

function roundYear(y: LedgerYear): LedgerYear {
  const out = emptyYear();
  for (const k in y.routes) out.routes[k] = roundLine(y.routes[k]);
  for (const k in y.cities) out.cities[k] = roundLine(y.cities[k]);
  return out;
}

/** Turn the year over when the calendar has: last year's accounts kept (rounded), this year's empty. */
export function rollLedger(s: GameState, l: Ledger = s.ledger): void {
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

/** The key a city's workshop is booked under. */
export const workshopKey = (city: CityId) => `ws:${city}`;

const isBuildingKey = (key: string) => key.startsWith('wh:') || key.startsWith('ws:');

function workshopName(city: CityId): string {
  const wk = CITY[city]?.workshop;
  return `${wk ? WORKSHOP[wk].name : 'Workshop'} at ${cityName(city)}`;
}

function lifetimeLine(s: GameState, key: string, city: CityId, l: Ledger): Ledger['lifetime'][string] {
  const u = isBuildingKey(key) ? undefined : s.units.find(x => x.id === key);
  const ws = key.startsWith('ws:');
  const name = u ? u.name : ws ? workshopName(city) : `Warehouse at ${cityName(city)}`;
  const kind: UnitKind | 'warehouse' | 'workshop' = u ? u.kind : ws ? 'workshop' : 'warehouse';
  let line = l.lifetime[key];
  if (!line) {
    line = { ...emptyLine(), name, kind };
    l.lifetime[key] = line;
  } else if (u) line.name = u.name;
  return line;
}

/**
 * Book one deal of the player's. `value` is the ducats paid (buy) or received (sell). Called after
 * the goods have moved; with `good`, the hold's cost record is kept too.
 */
export function recordTrade(
  s: GameState, owner: HouseId, city: CityId, side: 'buy' | 'sell', qty: number, value: number, unitId: string | null,
  good?: GoodId,
): void {
  const led = ledgerOf(s, owner);
  if (!led) return;
  rollLedger(s, led);
  const key = routeKeyOf(unitId, city);
  if (good) {
    if (side === 'buy') noteBuy(s, led, owner, key, city, good, qty, value);
    else noteSale(s, led, owner, key, unitId, city, good, qty, value);
  }
  const lines = [
    (led.current.routes[key] ??= emptyLine()),
    (led.current.cities[city] ??= emptyLine()),
  ];
  const life = lifetimeLine(s, key, city, led);
  for (const ln of lines) {
    if (side === 'buy') { ln.bought += value; ln.qtyBought += qty; } else { ln.sold += value; ln.qtySold += qty; }
  }
  if (side === 'buy') { life.bought = r2(life.bought + value); life.qtyBought += qty; } else { life.sold = r2(life.sold + value); life.qtySold += qty; }
}

// ---------------------------------------------------------------------------------------------
// What the goods in each hold cost, so a sale can say whether it paid. Pure bookkeeping: written
// beside every player deal and transfer, read only by the UI.

/** How many of the player's latest sales are kept. */
export const SALES_CAP = 30;

/** The hold a route key names: a unit's cargo or the warehouse's goods (empty if neither exists). */
function holdOf(s: GameState, key: string, owner: HouseId = 'player'): Cargo {
  if (key.startsWith('wh:')) return s.warehouses.find(w => w.owner === owner && w.city === key.slice(3))?.goods ?? {};
  return s.units.find(u => u.id === key)?.cargo ?? {};
}

/** The basis of one good in one hold, trimmed to what is actually held (brigands, workshops). */
function basisOf(led: Ledger, key: string, good: GoodId, held: number): Basis {
  const all = (led.basis ??= {});
  const hold = (all[key] ??= {});
  const b = (hold[good] ??= { q: 0, c: 0, from: null });
  if (b.q > held) {
    b.c = held > 0 ? r2(b.c * (held / b.q)) : 0;
    b.q = Math.max(0, held);
  }
  return b;
}

/** Take `qty` loads out of a basis: what they cost, valuing any not covered at `fallback` each. */
function takeBasis(b: Basis, qty: number, fallback: number): { cost: number; est: boolean } {
  const covered = Math.min(qty, b.q);
  let cost = b.q > 0 ? (b.c * covered) / b.q : 0;
  b.c = r2(Math.max(0, b.c - cost));
  b.q -= covered;
  if (b.q <= 0) b.c = 0;
  cost += (qty - covered) * fallback;
  return { cost, est: qty > covered };
}

function addBasis(b: Basis, qty: number, cost: number, from: CityId | null): void {
  b.q += qty;
  b.c = r2(b.c + cost);
  if (from) b.from = from;
}

/** Book what goods bought into a hold cost (after they are aboard: `held` counts them). */
function noteBuy(s: GameState, led: Ledger, owner: HouseId, key: string, city: CityId, good: GoodId, qty: number, cost: number): void {
  const held = holdOf(s, key, owner)[good] ?? 0;
  addBasis(basisOf(led, key, good, Math.max(0, held - qty)), qty, cost, city);
}

/** Book a sale against what the goods cost, and keep it in the latest sales. */
function noteSale(s: GameState, led: Ledger, owner: HouseId, key: string, unitId: string | null, city: CityId, good: GoodId, qty: number, got: number): void {
  const held = holdOf(s, key, owner)[good] ?? 0;
  const b = basisOf(led, key, good, held + qty);
  const from = b.from;
  const { cost, est } = takeBasis(b, qty, transferValue(city, good));
  const sales = (led.sales ??= []);
  const last = sales[sales.length - 1];
  const u = unitId ? s.units.find(x => x.id === unitId) : undefined;
  const rec: SaleRecord = {
    n: (last?.n ?? 0) + 1, day: s.day, unitId, name: u?.name ?? `Warehouse at ${cityName(city)}`, city, good, qty,
    got: r2(got), cost: r2(cost), from,
  };
  if (est) rec.est = true;
  sales.push(rec);
  if (sales.length > SALES_CAP) sales.splice(0, sales.length - SALES_CAP);
}

/** Goods moved between a unit and the warehouse where it stands carry their cost with them. */
function moveBasis(s: GameState, led: Ledger, owner: HouseId, from: string, to: string, city: CityId, good: GoodId, qty: number): void {
  const fromHeld = holdOf(s, from, owner)[good] ?? 0;
  const toHeld = holdOf(s, to, owner)[good] ?? 0;
  const src = basisOf(led, from, good, fromHeld + qty);
  const origin = src.from ?? city;
  const { cost } = takeBasis(src, qty, transferValue(city, good));
  addBasis(basisOf(led, to, good, Math.max(0, toHeld - qty)), qty, cost, origin);
}

/** Drop the cost records of units the house no longer has, and of empty holds (monthly). */
function pruneBasis(s: GameState, led: Ledger): void {
  const all = led.basis;
  if (!all) return;
  for (const key of Object.keys(all)) {
    const hold = all[key];
    for (const g of Object.keys(hold) as GoodId[]) if (!(hold[g]!.q > 0)) delete hold[g];
    const gone = !key.startsWith('wh:') && !s.units.some(u => u.id === key);
    if (gone || !Object.keys(hold).length) delete all[key];
  }
}

/** What the goods of one kind in a hold cost a load, on average, or null when not known. */
export function costPerLoad(s: GameState, key: string, good: GoodId): { each: number; from: CityId | null } | null {
  const b = s.ledger?.basis?.[key]?.[good];
  const held = holdOf(s, key)[good] ?? 0;
  if (!b || b.q <= 0 || held <= 0) return null;
  return { each: b.c / b.q, from: b.from };
}

/**
 * What goods are worth when they pass between the house's own lines in a city: the city's base
 * price for the good (what it would fetch, give or take, where it stands), or its reference value
 * where the city does not trade it. Fixed, so a transfer books the same whatever the market did.
 */
export function transferValue(city: CityId, good: GoodId): number {
  return CITY[city]?.market[good]?.[0] ?? GOOD_VALUE[good];
}

/** Hand goods from one of the house's lines to another (no ducats move: the books are untouched). */
function bookTransfer(s: GameState, led: Ledger, from: string, to: string, city: CityId, value: number): void {
  if (value <= 0) return;
  const cur = led.current.routes;
  const a = (cur[from] ??= emptyLine());
  const b = (cur[to] ??= emptyLine());
  a.xOut = (a.xOut ?? 0) + value;
  b.xIn = (b.xIn ?? 0) + value;
  const la = lifetimeLine(s, from, city, led);
  const lb = lifetimeLine(s, to, city, led);
  la.xOut = r2((la.xOut ?? 0) + value);
  lb.xIn = r2((lb.xIn ?? 0) + value);
}

/**
 * A unit loads goods from the warehouse where it stands (`load`), or puts them into it: the unit
 * takes them at their transfer value, so the sale it makes later is set against what they were
 * worth, and the warehouse that bought or made them is credited.
 */
export function recordTransfer(
  s: GameState, owner: HouseId, city: CityId, unitId: string, good: GoodId, qty: number, dir: 'load' | 'unload',
): void {
  const led = ledgerOf(s, owner);
  if (!led || qty <= 0) return;
  rollLedger(s, led);
  const wh = routeKeyOf(null, city);
  const value = transferValue(city, good) * qty;
  if (dir === 'load') bookTransfer(s, led, wh, unitId, city, value);
  else bookTransfer(s, led, unitId, wh, city, value);
  if (dir === 'load') moveBasis(s, led, owner, wh, unitId, city, good, qty);
  else moveBasis(s, led, owner, unitId, wh, city, good, qty);
}

/**
 * One batch of a workshop: its inputs taken from the warehouse and its output put back, both at
 * their transfer value, and its running cost. The workshop's line is what making the goods earned.
 */
export function recordWorkshop(
  s: GameState, owner: HouseId, city: CityId,
  inputs: Partial<Record<GoodId, number>>, outputs: Partial<Record<GoodId, number>>, running: number,
): void {
  const led = ledgerOf(s, owner);
  if (!led) return;
  rollLedger(s, led);
  const ws = workshopKey(city);
  const wh = routeKeyOf(null, city);
  let vin = 0;
  let vout = 0;
  for (const [g, n] of Object.entries(inputs) as [GoodId, number][]) vin += transferValue(city, g) * n;
  for (const [g, n] of Object.entries(outputs) as [GoodId, number][]) vout += transferValue(city, g) * n;
  bookTransfer(s, led, wh, ws, city, vin);
  bookTransfer(s, led, ws, wh, city, vout);
  const life = lifetimeLine(s, ws, city, led);
  if (running > 0) {
    (led.current.routes[ws] ??= emptyLine()).running += running;
    life.running = r2(life.running + running);
  }
}

/** A trading unit's keep, guards and passage, charged to its route. Only once it has traded. */
export function recordRunning(s: GameState, u: Unit, amount: number): void {
  const led = ledgerOf(s, u.owner);
  if (!led || amount <= 0) return;
  const life = led.lifetime[u.id];
  if (!life) return;
  rollLedger(s, led);
  const ln = (led.current.routes[u.id] ??= emptyLine());
  ln.running += amount;
  life.running = r2(life.running + amount);
}

/** A trade route's loop completed. */
export function recordTrip(s: GameState, u: Unit): void {
  const led = ledgerOf(s, u.owner);
  if (!led) return;
  rollLedger(s, led);
  (led.current.routes[u.id] ??= emptyLine()).trips += 1;
  lifetimeLine(s, u.id, u.at ?? '', led).trips += 1;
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
  else if (isPerson(s, owner)) for (const l of s.personal?.[owner as AiHouseId]?.loans ?? []) loans += l.amount;
  // Whole ducats that add up to the net worth shown beside them. Cash and debt are as the house
  // shows them everywhere else; the valued headings are each rounded down, then the ducats that
  // rounding lost go one each to those that lost most (largest remainders).
  const worth = netWorth(s, owner);
  const cash = Math.round(h.cash);
  const debt = Math.round(h.debt);
  const exact = [goods, buildings, fleet, companies, loans];
  const whole = exact.map(Math.floor);
  let short = worth - cash + debt - whole.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, frac: v - whole[i] })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; short > 0 && k < order.length; k++, short--) whole[order[k].i] += 1;
  // Whatever is left (a ducat either way, from cash and debt rounding) sits with the goods.
  whole[0] += short;
  return { cash, debt, goods: whole[0], buildings: whole[1], fleet: whole[2], companies: whole[3], loans: whole[4], worth };
}

/** Add this month's point (called on the first of each month, and on day 0). */
export function snapshot(s: GameState, owner: HouseId = 'player'): void {
  const led = ledgerOf(s, owner);
  if (!led) return;
  const b = balanceSheet(s, owner);
  // A person's rivals are every other house, the player's in their own column's place (as their view shows it).
  const row = [s.day, b.cash, b.debt, b.goods, b.buildings, b.fleet, b.companies, b.loans, b.worth, ...RIVALS.map(id => netWorth(s, id === owner ? 'player' : id))];
  const text = row.map(n => Math.round(n)).join(',');
  let ser = led.series;
  const cut = ser.lastIndexOf(';');
  const last = ser.slice(cut + 1);
  if (ser && Number(last.slice(0, last.indexOf(','))) === s.day) ser = cut >= 0 ? `${ser.slice(0, cut)};${text}` : text;
  else ser = ser ? `${ser};${text}` : text;
  // Past the cap, the oldest point goes (a 24-year game never reaches it).
  let points = 1;
  for (let i = 0; i < ser.length; i++) if (ser.charCodeAt(i) === 59) points++;
  if (points > SERIES_CAP) ser = ser.slice(ser.indexOf(';') + 1);
  led.series = ser;
}

/** The daily hook: turn the year, and take the monthly point on the first of a month. */
export function ledgerDay(s: GameState): void {
  // The player's book, then online each other person's, by the same rules.
  for (const owner of (s.people?.length ? ['player', ...s.people] : ['player']) as HouseId[]) {
    const led = ledgerOf(s, owner);
    if (!led) continue;
    rollLedger(s, led);
    if (dateOf(s.day).dom === 1) {
      snapshot(s, owner);
      pruneBasis(s, led);
    }
  }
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
  kind: UnitKind | 'warehouse' | 'workshop';
  /** The unit, or null for a warehouse or workshop line. */
  unitId: string | null;
  /** The warehouse's city, or null for a unit (and for a workshop, whose name says where it is). */
  city: CityId | null;
  /** The unit still sails or walks for the house (always true for a warehouse or workshop). */
  active: boolean;
  /**
   * What the line paid for goods: in the market, and (`transferIn`, included) at their transfer
   * value for goods taken from another of the house's lines, such as cloth loaded from the warehouse.
   */
  bought: number;
  /** What the line got for goods: sales, and (`transferOut`, included) goods handed to another line. */
  sold: number;
  running: number;
  /** sold - bought - running, whole ducats. */
  profit: number;
  /** The parts of bought and sold that were goods handed between the house's own lines. */
  transferIn: number;
  transferOut: number;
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
  const ws = key.startsWith('ws:');
  const u = wh || ws ? undefined : s.units.find(x => x.id === key && x.owner === 'player');
  const xIn = ln.xIn ?? 0;
  const xOut = ln.xOut ?? 0;
  return {
    key,
    name: u?.name ?? life?.name ?? (ws ? workshopName(key.slice(3)) : key),
    kind: life?.kind ?? (wh ? 'warehouse' : ws ? 'workshop' : 'mule'),
    unitId: wh || ws ? null : key,
    city: wh ? key.slice(3) : null,
    active: wh || ws || !!u,
    bought: Math.round(ln.bought + xIn),
    sold: Math.round(ln.sold + xOut),
    running: Math.round(ln.running),
    profit: Math.round(ln.sold + xOut - ln.bought - xIn - ln.running),
    transferIn: Math.round(xIn),
    transferOut: Math.round(xOut),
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

/**
 * Dealings in the market only: goods handed between the house's own lines cancel out across them,
 * so the profit is the sum of the rows' profits and bought and sold agree with the house's books.
 */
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
