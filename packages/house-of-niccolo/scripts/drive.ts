/**
 * The House of Niccolò's harness. Plays whole games with the scripted player (scripts/bot.ts) and
 * checks, as it goes:
 *   - purity: no Math.random, Date or performance clocks anywhere under src/sim/;
 *   - refusals: every refused action returns the very same state object;
 *   - invariants every ten days: no NaN, units where they say they are, holds within capacity,
 *     stocks never negative, contracts and their companies agree, the save under 512 KB;
 *   - replay: the same seed and the same orders give a byte-identical game, and a game saved to JSON
 *     and reloaded mid-way carries on exactly as the one that was not;
 *   - progress: the scripted player wins every chapter by 1484 without going bankrupt;
 *   - the ledger agrees with the books, the balance sheet with net worth; alerts are sorted, unique and
 *     every kind can fire; summaries and the final report read a finished game;
 *   - variety off replays the faithful game (recorded hashes), variety on is still won by the bot;
 *   - saves from before the ledger and variety migrate and play on identically.
 *
 * Usage: npm run drive [-- --seeds 8] [-- --quick] [-- --only <section regex>]
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { processAction, refusal } from '../src/sim/actions';
import { CITY, DIFFICULTY, END_DAY, dayOf, GOOD, UNIT, WORKSHOP, yearOf } from '../src/sim/content';
import { findPath } from '../src/sim/map';
import { CASH_URGENT_DAYS, CASH_WARN_DAYS, alerts, cashLevel, dayCount, ducats, type Alert, type AlertKind } from '../src/sim/alerts';
import { balanceSheet, ledgerView, seriesPoints, SERIES_CAP, SERIES_COLUMNS, transferValue } from '../src/sim/ledger';
import { edgesFrom, findPath as pathFor, routeKey } from '../src/sim/map';
import { createInitialState, isCurrentShape, migrateState, newGame } from '../src/sim/state';
import { finalReport, summarySince } from '../src/sim/summary';
import type { GameAction, GameState, GoodId, LedgerYear } from '../src/sim/types';
import { TEMPERAMENTS, closedRoads, temperaments } from '../src/sim/variety';
import { CHRONICLE_KINDS, HIGHLIGHTS_CAP, cargoTotal, creditLimit, log as chronicle, netWorth, strength, upkeep, warehouseCap } from '../src/sim/world';
import { botTurn } from './bot';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const seedArg = args.indexOf('--seeds');
const SEEDS = seedArg >= 0 ? Number(args[seedArg + 1]) : quick ? 2 : 4;

let assertions = 0;
let failures = 0;
let sectionStart = 0;
function check(ok: unknown, what: string): void {
  assertions++;
  if (!ok) {
    failures++;
    if (failures - sectionStart <= 12) console.error(`  FAIL ${what}`);
  }
}

const onlyArg = args.indexOf('--only');
const ONLY = onlyArg >= 0 ? new RegExp(args[onlyArg + 1], 'i') : null;
function section(name: string, f: () => void): void {
  if (ONLY && !ONLY.test(name)) return;
  const t0 = Date.now();
  const before = failures;
  sectionStart = failures;
  f();
  console.log(`${failures === before ? 'ok  ' : 'FAIL'} ${name} (${Date.now() - t0} ms)`);
}

// ---------------------------------------------------------------------------------------------

section('purity: no clocks or dice outside rng.ts', () => {
  const dir = join(here, '../src/sim');
  const files = readdirSync(dir);
  for (const f of ['alerts.ts', 'ledger.ts', 'summary.ts', 'variety.ts']) check(files.includes(f), `purity scan covers ${f}`);
  for (const f of files) {
    if (!f.endsWith('.ts')) continue;
    const src = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    check(!/Math\.random/.test(src), `${f} uses Math.random`);
    check(!/\bDate\b/.test(src), `${f} reads Date`);
    check(!/performance\.now/.test(src), `${f} reads performance.now`);
  }
});

function fresh(seed = 'harness', difficulty: GameState['difficulty'] = 'factor', variety = false): GameState {
  return newGame('g', 'Claes', { seed, createdAt: 0, difficulty, variety });
}

section('refusals return the same object', () => {
  const s = fresh();
  const mule = s.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  const company = s.units.find(u => u.owner === 'player' && u.kind === 'company')!;
  const rival = s.units.find(u => u.owner !== 'player')!;
  const bad: GameAction[] = [
    { type: 'MOVE', unitId: 'nope', to: 'cologne' },
    { type: 'MOVE', unitId: rival.id, to: 'cologne' },
    { type: 'MOVE', unitId: mule.id, to: 'trebizond' },
    { type: 'MOVE', unitId: mule.id, to: 'atlantis' },
    { type: 'STOP', unitId: company.id },
    { type: 'BUY', unitId: mule.id, city: 'bruges', good: 'wool', qty: 0 },
    { type: 'BUY', unitId: mule.id, city: 'bruges', good: 'wool', qty: 1.5 },
    { type: 'BUY', unitId: mule.id, city: 'bruges', good: 'wool', qty: 999 },
    { type: 'BUY', unitId: null, city: 'cologne', good: 'cloth', qty: 5 },
    { type: 'BUY', unitId: mule.id, city: 'bruges', good: 'arms', qty: 1 },
    { type: 'SELL', unitId: mule.id, city: 'bruges', good: 'silk', qty: 5 },
    { type: 'TRANSFER', unitId: mule.id, good: 'wool', qty: 9999, dir: 'load' },
    { type: 'BUILD', city: 'cologne', kind: 'bank' },
    { type: 'BUILD', city: 'trebizond', kind: 'agency' },
    { type: 'BUILD', city: 'cologne', kind: 'shipyard' },
    { type: 'BUY_UNIT', city: 'cologne', kind: 'mule' },
    { type: 'BUY_UNIT', city: 'bruges', kind: 'galley' },
    { type: 'RECRUIT', city: 'bruges', troop: 'handgun', qty: 10 },
    { type: 'RECRUIT', city: 'bruges', troop: 'lance', qty: 0 },
    { type: 'GUARDS', unitId: company.id, on: true },
    { type: 'GUARDS', unitId: mule.id, on: false },
    { type: 'SET_ROUTE', unitId: company.id, route: null },
    { type: 'SET_ROUTE', unitId: mule.id, route: { stops: [{ city: 'bruges', buy: [], sell: [], load: [], unload: [] }], next: 0 } },
    { type: 'TAKE_CONTRACT', contractId: 'nope', unitId: company.id },
    { type: 'ABANDON_CONTRACT', unitId: mule.id },
    { type: 'PATROL', unitId: mule.id, on: true },
    { type: 'PATROL', unitId: company.id, on: false },
    { type: 'MISSION', unitId: mule.id, mission: 'court', target: '' },
    { type: 'BORROW', amount: 1e9 },
    { type: 'BORROW', amount: -5 },
    { type: 'REPAY', amount: 100 },
    { type: 'LEND', city: 'bruges', amount: 100 },
    { type: 'RENAME_UNIT', unitId: mule.id, name: '   ' },
    { type: 'READ_CHAPTER' },
  ];
  for (const a of bad) {
    const why = refusal(s, a);
    check(why, `expected a refusal for ${JSON.stringify(a)}`);
    check(processAction(s, a) === s, `refused ${a.type} must return the same object`);
  }
  const ended = { ...s, status: 'ended' as const };
  check(processAction(ended, { type: 'ADVANCE', days: 1 }).day === ended.day, 'an ended game does not move');
  check(processAction(ended, { type: 'BORROW', amount: 100 }) === ended, 'an ended game takes no orders');

  // And some legal ones are accepted and change the state.
  const good: GameAction[] = [
    { type: 'ADVANCE', days: 1 },
    { type: 'MOVE', unitId: mule.id, to: 'cologne' },
    { type: 'BUY', unitId: null, city: 'bruges', good: 'wool', qty: 5 },
    { type: 'BORROW', amount: 500 },
    { type: 'GUARDS', unitId: mule.id, on: true },
    { type: 'RENAME_UNIT', unitId: mule.id, name: 'The Flemish mules' },
    { type: 'BUILD', city: 'bruges', kind: 'barracks' },
  ];
  for (const a of good) {
    check(!refusal(s, a), `expected ${a.type} to be legal: ${refusal(s, a)}`);
    const next = processAction(s, a);
    check(next !== s, `legal ${a.type} returns a new object`);
  }
  check(JSON.stringify(s) === JSON.stringify(fresh()), 'processAction never mutates its input');
});

// ---------------------------------------------------------------------------------------------

function invariants(s: GameState, tag: string): void {
  const json = JSON.stringify(s);
  check(!/NaN|Infinity/.test(json.replace(/"[^"]*"/g, '')), `${tag}: NaN or Infinity in the state`);
  check(json.length < 512 * 1024, `${tag}: save is ${Math.round(json.length / 1024)} KB`);
  check(s.chronicle.length <= 160, `${tag}: chronicle capped`);
  const ids = new Set<string>();
  for (const u of s.units) {
    check(!ids.has(u.id), `${tag}: duplicate unit id ${u.id}`);
    ids.add(u.id);
    const there = u.at !== null;
    check(there ? u.from === null && u.to === null : !!u.from && !!u.to, `${tag}: ${u.id} position fields disagree`);
    if (u.at) check(CITY[u.at], `${tag}: ${u.id} in an unknown city`);
    if (!there) check(u.progress >= 0 && u.progress <= u.legDays + 1e-9, `${tag}: ${u.id} progress ${u.progress}/${u.legDays}`);
    for (const c of u.path) check(CITY[c], `${tag}: ${u.id} path through an unknown city`);
    const cap = UNIT[u.kind].capacity;
    check(cargoTotal(u.cargo) <= cap, `${tag}: ${u.id} carries ${cargoTotal(u.cargo)} of ${cap}`);
    for (const [g, n] of Object.entries(u.cargo)) {
      check(GOOD[g as keyof typeof GOOD] && (n ?? 0) >= 0 && Number.isInteger(n), `${tag}: ${u.id} cargo ${g}=${n}`);
    }
    if (u.kind === 'company') for (const n of Object.values(u.troops)) check(n >= 0 && Number.isInteger(n), `${tag}: troops`);
    if (u.task.kind === 'contract') {
      const t = u.task;
      const c = s.contracts.find(k => k.id === t.contractId);
      check(c && c.status === 'taken' && c.unitId === u.id && c.holder === u.owner, `${tag}: ${u.id} holds a contract that does not know it`);
    }
    if (u.route) {
      check(u.route.next >= 0 && u.route.next < u.route.stops.length, `${tag}: ${u.id} route index`);
      check(UNIT[u.kind].capacity > 0, `${tag}: ${u.id} runs a route with no hold`);
    }
  }
  for (const c of s.contracts) {
    if (c.status !== 'taken') continue;
    const u = s.units.find(x => x.id === c.unitId);
    check(u && u.task.kind === 'contract' && u.task.contractId === c.id, `${tag}: contract ${c.id} held by a unit that is not serving it`);
  }
  for (const cs of Object.values(s.cities)) {
    for (const [g, e] of Object.entries(cs.market)) {
      check(e && e.stock >= 0 && Number.isFinite(e.stock) && e.base > 0 && e.mod > 0, `${tag}: ${cs.id} ${g} market`);
    }
  }
  for (const w of s.warehouses) {
    for (const n of Object.values(w.goods)) check((n ?? 0) >= 0 && Number.isInteger(n), `${tag}: warehouse ${w.city} stock`);
    if (w.owner === 'player') check(cargoTotal(w.goods) <= warehouseCap(s, w.owner, w.city) + 200, `${tag}: warehouse ${w.city} far over its room`);
  }
  for (const b of s.buildings) check(b.level >= 1 && b.level <= 3, `${tag}: building level`);
  for (const h of Object.values(s.houses)) {
    check(h.standing >= 0 && h.standing <= 100, `${tag}: ${h.id} standing ${h.standing}`);
    check(h.debt >= 0, `${tag}: ${h.id} debt`);
    // A rival may run a small overdraft for a day or two: past 200 it sells a ship to cover it.
    if (h.id !== 'player') check(h.cash >= -1500, `${tag}: ${h.id} cash ${h.cash}`);
    else check(h.cash >= 0, `${tag}: player cash ${h.cash} (overdraft goes to debt)`);
  }
  for (const f of Object.values(s.favour)) check(f >= -100 && f <= 100, `${tag}: favour ${f}`);
  check(s.day >= 0 && s.day <= END_DAY, `${tag}: day ${s.day}`);
  check(isCurrentShape(s), `${tag}: shape`);
  for (const c of s.chronicle) check(CHRONICLE_KINDS.includes(c.kind), `${tag}: chronicle kind ${c.kind}`);
  check(s.ledger.highlights.length <= HIGHLIGHTS_CAP, `${tag}: highlights capped`);
  check(!!s.variety === s.options.variety, `${tag}: variety state present exactly when the option is on`);
  ledgerChecks(s, tag);
  alertChecks(s, tag);
}

// ---------------------------------------------------------------------------------------------
// The ledger: every deal of the player's is in it once by route and once by city, and both agree
// with the house's books (sales and purchases) to the ducat; the balance sheet adds up to net worth.

const sum = (y: LedgerYear | null, part: 'routes' | 'cities', field: 'bought' | 'sold' | 'qtyBought' | 'qtySold') =>
  y ? Object.values(y[part]).reduce((n, l) => n + l[field], 0) : 0;
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol + 1e-9 * Math.max(Math.abs(a), Math.abs(b));

let ledgerYearsChecked = 0;
function ledgerChecks(s: GameState, tag: string): void {
  const l = s.ledger;
  const books = s.houses.player.books;
  for (const f of ['bought', 'sold', 'qtyBought', 'qtySold'] as const) {
    check(near(sum(l.current, 'routes', f), sum(l.current, 'cities', f), 1e-6), `${tag}: ledger ${f} by route equals by city`);
    if (l.last) check(near(sum(l.last, 'routes', f), sum(l.last, 'cities', f), 0.01 * (Object.keys(l.last.cities).length + Object.keys(l.last.routes).length)), `${tag}: last year's ${f} by route equals by city`);
  }
  // Only years the ledger saw whole (a migrated save's starts the day it was loaded).
  const whole = (year: number) => l.since <= dayOf(year, 1);
  if (l.year === books.year && whole(l.year)) {
    check(near(sum(l.current, 'cities', 'sold'), books.current.sales ?? 0, 1e-6), `${tag}: ledger sales ${sum(l.current, 'cities', 'sold')} equal the books' ${books.current.sales ?? 0}`);
    check(near(sum(l.current, 'cities', 'bought'), -(books.current.purchases ?? 0), 1e-6), `${tag}: ledger purchases equal the books'`);
    if (l.last && Object.keys(books.last).length && whole(l.year - 1)) {
      const tol = 0.01 * Object.keys(l.last.cities).length;
      check(near(sum(l.last, 'cities', 'sold'), books.last.sales ?? 0, tol), `${tag}: last year's ledger sales equal the books'`);
      check(near(sum(l.last, 'cities', 'bought'), -(books.last.purchases ?? 0), tol), `${tag}: last year's ledger purchases equal the books'`);
      ledgerYearsChecked++;
    }
  }
  for (const [k, ln] of Object.entries(l.current.routes)) {
    check(ln.bought >= 0 && ln.sold >= 0 && ln.running >= 0 && ln.trips >= 0, `${tag}: route ${k} line negative`);
    check(l.lifetime[k], `${tag}: route ${k} has a lifetime line`);
  }
  for (const k of Object.keys(l.current.cities)) check(CITY[k], `${tag}: ledger city ${k}`);
  // The series: one point a month, in order, capped, every column a finite number.
  const rows = seriesPoints(s);
  const parts = l.series ? l.series.split(';') : [];
  check(parts.length === rows.length && rows.length <= SERIES_CAP, `${tag}: series whole rows, capped`);
  check(parts.every(p => p.split(',').length === SERIES_COLUMNS.length && p.split(',').every(x => /^-?\d+$/.test(x))), `${tag}: series whole numbers`);
  for (let i = 1; i < rows.length; i++) check(rows[i].day > rows[i - 1].day, `${tag}: series in order`);
  const b = balanceSheet(s, 'player');
  check(b.cash - b.debt + b.goods + b.buildings + b.fleet + b.companies + b.loans === b.worth, `${tag}: balance sheet rows add up to the net worth shown (${JSON.stringify(b)})`);
  check(b.worth === netWorth(s, 'player') && b.cash === Math.round(s.houses.player.cash) && b.debt === Math.round(s.houses.player.debt), `${tag}: balance sheet worth, cash and debt as shown elsewhere`);
  check([b.goods, b.buildings, b.fleet, b.companies, b.loans].every(x => Number.isInteger(x) && x >= 0), `${tag}: balance sheet headings whole and not negative`);
  // Goods handed between the house's own lines (warehouse, workshop, a unit loading) cancel out.
  const xs = (lines: { xIn?: number; xOut?: number }[]) => lines.reduce((n, x) => n + (x.xIn ?? 0) - (x.xOut ?? 0), 0);
  const cur = Object.values(l.current.routes);
  check(Math.abs(xs(cur)) <= 1e-6 * Math.max(1, cur.reduce((n, x) => n + (x.xIn ?? 0), 0)), `${tag}: this year's transfers cancel (${xs(cur)})`);
  const life = Object.values(l.lifetime);
  check(Math.abs(xs(life)) <= 0.01 * life.length + 1e-6, `${tag}: lifetime transfers cancel (${xs(life)})`);
  for (const [k, ln] of Object.entries(l.lifetime)) {
    check((ln.xIn ?? 0) >= 0 && (ln.xOut ?? 0) >= 0, `${tag}: route ${k} transfers negative`);
    if (k.startsWith('ws:')) check(ln.kind === 'workshop' && ln.sold === 0 && ln.bought === 0, `${tag}: workshop line ${k} books only transfers and running`);
  }
  const v = ledgerView(s);
  check(v.series.length === rows.length && v.rivals.length === 4, `${tag}: ledger view`);
  const rowsProfit = v.routes.current.reduce((n, r) => n + r.profit, 0);
  check(Math.abs(rowsProfit - v.totals.current.profit) <= v.routes.current.length, `${tag}: route rows sum to the total`);
  const lifeProfit = v.routes.lifetime.reduce((n, r) => n + r.profit, 0);
  check(Math.abs(lifeProfit - v.totals.lifetime.profit) <= v.routes.lifetime.length + 1, `${tag}: lifetime rows sum to the lifetime total`);
  for (const r of v.routes.current) check(r.profit === Math.round(r.sold - r.bought - r.running) || Math.abs(r.sold - r.bought - r.running - r.profit) <= 2, `${tag}: a row's profit is its sold less bought less running`);
  for (let i = 1; i < v.routes.current.length; i++) check(v.routes.current[i - 1].profit >= v.routes.current[i].profit, `${tag}: routes sorted by profit`);
}

// Alerts: unique ids, sorted urgent first, every one says something.
const LEVELS = { urgent: 0, warn: 1, info: 2 } as const;
const alertKindsSeen = new Set<AlertKind>();
function alertChecks(s: GameState, tag: string): Alert[] {
  const list = alerts(s);
  const ids = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    check(!ids.has(a.id), `${tag}: alert id ${a.id} repeated`);
    ids.add(a.id);
    check(a.text.length > 10 && !/undefined|NaN/.test(a.text), `${tag}: alert text ${a.text}`);
    check(!/\b1 days\b|\b1 loads\b|in 0 days|within 0 days/.test(a.text), `${tag}: alert plural ${a.text}`);
    // Money has thousands separators: no bare run of four digits once the years (14xx) are taken out.
    check(!/\d{4,}/.test(a.text.replace(/\b14\d\d\b/g, '')), `${tag}: alert money unformatted ${a.text}`);
    if (i) check(LEVELS[list[i - 1].level] <= LEVELS[a.level], `${tag}: alerts sorted by level`);
    if (a.unitId) check(s.units.some(u => u.id === a.unitId && u.owner === 'player'), `${tag}: alert names a unit of yours`);
    if (a.city) check(CITY[a.city], `${tag}: alert city`);
    alertKindsSeen.add(a.kind);
  }
  return list;
}

/** One whole game: the bot gives its orders every ten days, and the clock runs between. */
function playGame(seed: string, difficulty: GameState['difficulty'], everyDays = 10, checkEvery = true, variety = false): GameState {
  let s = fresh(seed, difficulty, variety);
  const log = { tried: 0, accepted: 0 };
  while (s.status === 'active') {
    s = botTurn(s, log);
    if (s.chapter.pendingCard !== null) s = processAction(s, { type: 'READ_CHAPTER' });
    s = processAction(s, { type: 'ADVANCE', days: everyDays });
    if (checkEvery) invariants(s, `${seed} ${yearOf(s.day)}`);
    if (!midGame && s.day >= 365 * 16) midGame = s;
  }
  return s;
}

const finals: GameState[] = [];
/** A busy game in 1476, for timing the alerts. */
let midGame: GameState | null = null;
const results: { seed: string; won: boolean; year: number; worth: number; ms: number; reason: string | null; chapter: number }[] = [];

section(`whole games with the scripted player (${SEEDS} seeds)`, () => {
  for (let i = 1; i <= SEEDS; i++) {
    const seed = `s${i}`;
    const t0 = Date.now();
    const state = playGame(seed, 'factor');
    finals.push(state);
    results.push({
      seed, won: state.chapter.won, year: state.chapter.wonDay !== null ? yearOf(state.chapter.wonDay) : 0,
      worth: Math.round(netWorth(state, 'player')), ms: Date.now() - t0, reason: state.endReason, chapter: state.chapter.index,
    });
    check(state.status === 'ended', `${seed}: game ends`);
    check(state.endReason === 'time', `${seed}: ended by ${state.endReason}`);
    check(state.day === END_DAY, `${seed}: ended on day ${state.day}`);
    check(state.chapter.won, `${seed}: every chapter won (reached ${state.chapter.index + 1})`);
    check(netWorth(state, 'player') > netWorth(fresh(seed), 'player') * 20, `${seed}: the house grew`);
  }
  for (const r of results) {
    console.log(`     ${r.seed}: ${r.won ? `won in ${r.year}` : `chapter ${r.chapter + 1}`}, ended by ${r.reason}, worth ${r.worth.toLocaleString('en-GB')}, ${r.ms} ms`);
  }
});

section('difficulty: apprentice and banker games run to the end', () => {
  for (const diff of quick ? (['banker'] as const) : (['apprentice', 'banker'] as const)) {
    const state = playGame(`d-${diff}`, diff, 10, false);
    invariants(state, `${diff} end`);
    check(state.status === 'ended', `${diff}: game ends`);
    check(state.chapter.index >= 4, `${diff}: reached chapter ${state.chapter.index + 1}`);
  }
});

section('replay: same seed, same orders, same game', () => {
  const play = (stopAt: number, roundTripAt: number | null) => {
    let s = fresh('replay');
    const log = { tried: 0, accepted: 0 };
    while (s.status === 'active' && s.day < stopAt) {
      s = botTurn(s, log);
      if (s.chapter.pendingCard !== null) s = processAction(s, { type: 'READ_CHAPTER' });
      s = processAction(s, { type: 'ADVANCE', days: 10 });
      if (roundTripAt !== null && s.day === roundTripAt) {
        s = migrateState(JSON.parse(JSON.stringify(s))) as GameState;
      }
    }
    return s;
  };
  const days = quick ? 365 * 4 : 365 * 9;
  const a = JSON.stringify(play(days, null));
  const b = JSON.stringify(play(days, null));
  check(a === b, 'two runs of the same seed are byte-identical');
  const c = JSON.stringify(play(days, 730));
  check(a === c, 'a game saved and reloaded mid-way carries on identically');
  const d = JSON.stringify((() => {
    let s = fresh('other-seed');
    for (let i = 0; i < 100; i++) s = processAction(s, { type: 'ADVANCE', days: 10 });
    return s;
  })());
  check(d !== a, 'a different seed gives a different game');
});

section('advance: day by day equals ten at a time', () => {
  let a = fresh('steps');
  let b = fresh('steps');
  for (let i = 0; i < 200; i++) a = processAction(a, { type: 'ADVANCE', days: 1 });
  for (let i = 0; i < 20; i++) b = processAction(b, { type: 'ADVANCE', days: 10 });
  check(JSON.stringify(a) === JSON.stringify(b), 'ADVANCE 1 x200 equals ADVANCE 10 x20');
  check(processAction(a, { type: 'ADVANCE', days: 0 }).day >= a.day, 'ADVANCE 0 does not go backwards');
});

section('saves: junk is refused, the current shape passes', () => {
  check(!isCurrentShape(null), 'null');
  check(!isCurrentShape({}), 'empty object');
  check(!isCurrentShape({ version: 2 }), 'future version');
  check(isCurrentShape(migrateState(JSON.parse(JSON.stringify(fresh()))) as GameState), 'a fresh save');
});

section('map: every city reachable from Bruges once the map is open', () => {
  const s = fresh();
  s.chapter.index = 7;
  for (const id of Object.keys(CITY)) {
    if (id === 'bruges') continue;
    const p = findPath(s, 'player', 'mule', 'bruges', id) ?? findPath(s, 'player', 'cog', 'bruges', id);
    check(p, `no way from Bruges to ${id}`);
  }
});

// ---------------------------------------------------------------------------------------------
// Variety off is the faithful game: it must play exactly as the game did before variety, the ledger,
// alerts and chronicle kinds existed. The hashes below were recorded from the code as it stood before
// those were added (commit 1ea5492), over the state with the new fields taken out: `options`,
// `ledger`, `variety`, each chronicle entry's `kind`, and the new arrival entries. Neither run uses
// scripts/bot.ts, so a change to the scripted player does not move them; a change to the rules does,
// and must be made deliberately (the failure prints the new hash).

function canonical(s: GameState): string {
  const o = JSON.parse(JSON.stringify(s));
  delete o.options;
  delete o.ledger;
  delete o.variety;
  o.chronicle = o.chronicle
    .filter((c: { kind?: string }) => c.kind !== 'arrival')
    .map((c: Record<string, unknown>) => { delete c.kind; return c; });
  return createHash('sha256').update(JSON.stringify(o)).digest('hex');
}

const IDENTITY: Record<string, string> = {
  'advance-only factor': 'f07581158ecdc4254972ca5ec0e1bfd10c8a1ce9c3103b0419e6e58823c98027',
  'advance-only banker': '565629bed6f5b26e055dbbc2f661fe7bc07fb75e4f6f1d126768b1a4b1552723',
  // All three re-recorded for the 2026-12-09 balance pass (household for the player, banks, loan
  // standing, the dyeworks' fourth bale, the Cypriot garrison): deliberate rule changes.
  scripted: '3dd06f8890c417c3f859c60ea831d48a2fbc37d76076f80fed425a85f1f61948',
};

function advanceOnly(difficulty: GameState['difficulty']): GameState {
  let s = createInitialState('g', 'Claes', { seed: 'identity', createdAt: 0, difficulty });
  // Without its company's keep, a house that gives no orders lasts the 24 years.
  s = processAction(s, { type: 'DISBAND', unitId: s.units.find(u => u.owner === 'player' && u.kind === 'company')!.id });
  while (s.status === 'active') s = processAction(s, { type: 'ADVANCE', days: 30 });
  return s;
}

/** A fixed run of orders, independent of the scripted player: routes, dealing, a contract, repaying. */
function scriptedOrders(): GameState {
  let s = newGame('g', 'Claes', { seed: 'identity-orders', createdAt: 0, difficulty: 'factor', variety: false });
  const mule = s.units.find(u => u.owner === 'player' && u.kind === 'mule')!.id;
  const company = s.units.find(u => u.owner === 'player' && u.kind === 'company')!.id;
  const orders: GameAction[] = [
    { type: 'SET_ROUTE', unitId: mule, route: { next: 0, stops: [
      { city: 'bruges', buy: [], sell: [{ good: 'wine' as GoodId, minPrice: 0 }], load: ['cloth' as GoodId], unload: [] },
      { city: 'cologne', buy: [{ good: 'wine' as GoodId, qty: 10, maxPrice: 16 }], sell: [{ good: 'cloth' as GoodId, minPrice: 0 }], load: [], unload: [] },
    ] } },
    { type: 'TAKE_CONTRACT', contractId: 'c0', unitId: company },
    { type: 'BUY', unitId: null, city: 'bruges', good: 'wool', qty: 10 },
  ];
  for (const a of orders) s = processAction(s, a);
  for (let i = 0; s.status === 'active' && s.day < 365 * 6; i++) {
    const w = s.warehouses.find(x => x.owner === 'player' && x.city === 'bruges');
    if (i % 3 === 0 && w && (w.goods.wool ?? 0) < 20) s = processAction(s, { type: 'BUY', unitId: null, city: 'bruges', good: 'wool', qty: 10 });
    if (i % 3 === 0 && w && (w.goods.alum ?? 0) < 10) s = processAction(s, { type: 'BUY', unitId: null, city: 'bruges', good: 'alum', qty: 5 });
    if (i % 3 === 0 && w && (w.goods.dyes ?? 0) < 10) s = processAction(s, { type: 'BUY', unitId: null, city: 'bruges', good: 'dyes', qty: 5 });
    const co = s.units.find(u => u.id === company);
    if (co && co.task.kind === 'none') s = processAction(s, { type: 'DISBAND', unitId: company });
    if (i === 40 && s.houses.player.cash > 1500) s = processAction(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'cog' });
    if (i === 41) {
      const cog = s.units.find(u => u.owner === 'player' && u.kind === 'cog');
      if (cog) s = processAction(s, { type: 'SET_ROUTE', unitId: cog.id, route: { next: 0, stops: [
        { city: 'bruges', buy: [{ good: 'cloth' as GoodId, qty: 30, maxPrice: 0 }], sell: [{ good: 'wine' as GoodId, minPrice: 0 }], load: [], unload: [] },
        { city: 'london', buy: [{ good: 'wool' as GoodId, qty: 40, maxPrice: 0 }], sell: [{ good: 'cloth' as GoodId, minPrice: 0 }], load: [], unload: [] },
      ] } });
    }
    if (i % 12 === 6 && s.houses.player.debt > 0 && s.houses.player.cash > 300) {
      s = processAction(s, { type: 'REPAY', amount: Math.floor(Math.min(s.houses.player.debt, s.houses.player.cash - 100)) });
    }
    s = processAction(s, { type: 'ADVANCE', days: 10 });
    invariants(s, `scripted ${s.day}`);
  }
  return s;
}

section('variety off: the faithful game replays exactly as before variety existed', () => {
  for (const d of ['factor', 'banker'] as const) {
    const s = advanceOnly(d);
    invariants(s, `advance-only ${d}`);
    check(s.endReason === 'time', `advance-only ${d}: runs the 24 years`);
    const h = canonical(s);
    check(h === IDENTITY[`advance-only ${d}`], `advance-only ${d}: hash ${h} differs from the recorded faithful game`);
    const pts = seriesPoints(s);
    check(pts.length === 289, `advance-only ${d}: 289 monthly points (${pts.length})`);
    check(pts[pts.length - 1].day === END_DAY, 'the last point is the last day');
  }
  const sc = scriptedOrders();
  const h = canonical(sc);
  check(h === IDENTITY.scripted, `scripted orders: hash ${h} differs from the recorded faithful game`);
  check(Object.keys(sc.ledger.lifetime).length >= 2, 'scripted orders: the ledger has routes');
  check(sc.chronicle.some(c => c.kind === 'arrival'), 'scripted orders: arrivals are chronicled');
  // The presets state the option, and leaving it out is the faithful game.
  for (const [name, d] of Object.entries(DIFFICULTY)) check(d.variety === false, `${name} states variety: false`);
  for (const d of ['apprentice', 'factor', 'banker'] as const) {
    const s = createInitialState('g', 'Claes', { seed: 'opt', createdAt: 0, difficulty: d });
    check(s.options.variety === false && s.variety === undefined, `${d}: variety off by default`);
  }
  const on = fresh('opt', 'factor', true);
  check(on.options.variety === true && !!on.variety, 'variety on is set up');
  check(Object.values(on.variety!.temper).every(t => TEMPERAMENTS.includes(t)), 'every rival has a temperament');
  check(temperaments(on).length === 4 && temperaments(fresh('opt')).length === 0, 'temperaments view');
});

const VARIETY_SEEDS = quick ? 1 : 4;
section(`variety on: whole games won by the scripted player (${VARIETY_SEEDS} seeds)`, () => {
  const tempers = new Set<string>();
  for (let i = 1; i <= VARIETY_SEEDS; i++) {
    const seed = `v${i}`;
    const t0 = Date.now();
    const s = playGame(seed, 'factor', 10, true, true);
    check(s.status === 'ended' && s.endReason === 'time', `${seed}: variety game ended by ${s.endReason}`);
    check(s.chapter.won, `${seed}: variety game won every chapter (reached ${s.chapter.index + 1})`);
    for (const t of Object.values(s.variety!.temper)) tempers.add(t);
    check(s.variety!.fired >= 60, `${seed}: variety events fired (${s.variety!.fired})`);
    // Chance events never push the story out of the final chronicle.
    const hl = finalReport(s).highlights;
    check(hl[0]?.day === 0 && hl[0].kind === 'chapter', `${seed}: the opening chapter is still the first highlight`);
    check(hl.filter(c => c.kind === 'chapter' && / is complete\./.test(c.text)).length === 8, `${seed}: every chapter's completion is in the highlights`);
    check(hl.filter(c => c.kind === 'history').length >= 5, `${seed}: the history is in the highlights`);
    console.log(`     ${seed}: ${s.chapter.won ? `won in ${yearOf(s.chapter.wonDay!)}` : `chapter ${s.chapter.index + 1}`}, ended by ${s.endReason}, worth ${netWorth(s, 'player').toLocaleString('en-GB')}, ${s.variety!.fired} events, ${Object.values(s.variety!.temper).join('/')}, ${Date.now() - t0} ms`);
  }
  check(quick || tempers.size >= 3, `temperaments vary across seeds (${[...tempers].join(', ')})`);
  // Replay: a variety game is as deterministic as a faithful one, and differs from it.
  const run = (variety: boolean) => {
    let s = fresh('v-replay', 'factor', variety);
    const log = { tried: 0, accepted: 0 };
    while (s.status === 'active' && s.day < 365 * 3) {
      s = botTurn(s, log);
      s = processAction(s, { type: 'ADVANCE', days: 10 });
      if (s.day === 730) s = migrateState(JSON.parse(JSON.stringify(s))) as GameState;
    }
    return JSON.stringify(s);
  };
  const a = run(true);
  check(a === run(true), 'a variety game replays byte for byte, through a save round trip');
  check(a !== run(false), 'variety changes the game');
  // Every kind of variety event fires and writes its chronicle entry with a kind.
  let s = fresh('v-events', 'factor', true);
  // No company: its keep would bankrupt a house that gives no orders.
  s = processAction(s, { type: 'DISBAND', unitId: s.units.find(u => u.owner === 'player' && u.kind === 'company')!.id });
  const seen = new Set<string>();
  while (s.status === 'active' && s.day < 365 * 12) {
    const before = s.variety!.fired;
    s = processAction(s, { type: 'ADVANCE', days: 1 });
    if (s.variety!.fired > before) {
      const hl = s.ledger.highlights[s.ledger.highlights.length - 1];
      check(hl.day === s.day && CHRONICLE_KINDS.includes(hl.kind), 'a variety event writes a highlighted entry with a kind');
      seen.add(hl.kind);
    }
  }
  for (const k of ['plague', 'war', 'debt', 'event', 'trade', 'raid', 'revolt']) check(seen.has(k), `variety: a ${k} event in twelve years (${[...seen].join(', ')})`);
  invariants(s, 'variety twelve years');
});

section('ledger and summaries at the end of a game', () => {
  check(ledgerYearsChecked > 0, 'last year\'s accounts were checked against the books');
  for (const s of finals) {
    const tag = `game ${s.rngSeed}`;
    check(seriesPoints(s).length === 289, `${tag}: a point a month for 24 years (${seriesPoints(s).length})`);
    const v = ledgerView(s);
    check(v.routes.lifetime.length >= 3, `${tag}: lifetime routes`);
    check(v.totals.lifetime.sold > 0 && v.totals.lifetime.bought > 0, `${tag}: lifetime totals`);
    check(v.balance.worth === netWorth(s, 'player'), `${tag}: balance sheet worth`);
    check(v.series[v.series.length - 1].worth === netWorth(s, 'player'), `${tag}: last point is the final worth`);
    // Lifetime sales across routes equal what the house sold, counted by good.
    const qty = Object.values(s.ledger.lifetime).reduce((n, l) => n + l.qtySold, 0);
    const soldQty = Object.values(s.houses.player.stats.sold).reduce((n, q) => n + (q ?? 0), 0);
    check(qty === soldQty, `${tag}: lifetime quantity sold ${qty} equals the house's ${soldQty}`);
    const r = finalReport(s);
    check(r.ended && r.reason === 'time' && r.ranking.length === 5, `${tag}: final report`);
    for (let i = 1; i < r.ranking.length; i++) check(r.ranking[i - 1].worth >= r.ranking[i].worth, `${tag}: ranking sorted`);
    check(r.ranking.find(x => x.player)!.worth === netWorth(s, 'player') && r.place >= 1 && r.place <= 5, `${tag}: player ranked`);
    check(r.chapters.every(c => c.done && c.day !== null), `${tag}: every chapter done with its day`);
    for (let i = 1; i < r.chapters.length; i++) check(r.chapters[i].day! >= r.chapters[i - 1].day!, `${tag}: chapters in order`);
    check(r.chapters[7].day === s.chapter.wonDay, `${tag}: the last chapter's day is the day the game was won`);
    check(r.bestRoutes.length === 3 && r.worstRoutes.length === 3 && r.bestRoutes[0].profit >= r.worstRoutes[0].profit, `${tag}: best and worst routes`);
    check(!r.worstRoutes.some(w => r.bestRoutes.some(b => b.key === w.key)), `${tag}: no route both best and worst`);
    // Workshops have their own line, and the Bruges warehouse is no longer charged for the dyeworks'
    // inputs while the trains that carry its cloth book the sales.
    const ws = v.routes.lifetime.find(x => x.key === 'ws:bruges');
    check(ws && ws.kind === 'workshop' && ws.transferOut > 0 && ws.running > 0, `${tag}: the dyeworks has a line`);
    const wh = v.routes.lifetime.find(x => x.key === 'wh:bruges');
    check(!wh || wh.profit >= -0.1 * Math.max(1, wh.sold), `${tag}: the Bruges warehouse is not charged for the dyeworks (${wh?.profit} on ${wh?.sold})`);
    check(r.sold.reduce((n, x) => n + x.qty, 0) === soldQty, `${tag}: goods sold`);
    check(r.highlights.length > 20 && r.highlights.length <= HIGHLIGHTS_CAP, `${tag}: highlights (${r.highlights.length})`);
    for (let i = 1; i < r.highlights.length; i++) check(r.highlights[i].day >= r.highlights[i - 1].day, `${tag}: highlights oldest first`);
    check(r.peak !== null && r.peak.worth >= netWorth(s, 'player') - 1, `${tag}: peak worth`);
    // Since a year ago, from the monthly point.
    const from = s.day - 365;
    const y = summarySince(s, from);
    check(y.exact && y.days === 365, `${tag}: a year's summary is exact on a month's first day`);
    const p = seriesPoints(s).find(x => x.day === from)!;
    check(y.worth.change === netWorth(s, 'player') - p.worth && y.cash.from === p.cash, `${tag}: summary figures`);
    check(y.entries.every(c => c.day > from) && y.entries.length <= 30, `${tag}: summary entries since the day`);
    check(Object.values(y.counts).reduce((n, x) => n + (x ?? 0), 0) >= y.entries.length, `${tag}: summary counts`);
    const now = summarySince(s, s.day);
    check(now.days === 0 && now.cash.change === 0 && now.entries.length === 0, `${tag}: nothing since now`);
    check(summarySince(s, 0).chaptersDone.length === 8, `${tag}: all chapters done since the start`);
  }
  const a = fresh('since');
  let b = a;
  for (let i = 0; i < 10; i++) b = processAction(b, { type: 'ADVANCE', days: 17 });
  const e = summarySince(b, a.day, a);
  check(e.exact && e.cash.from === Math.round(a.houses.player.cash) && e.days === 170, 'summary from a given earlier state');
});

// ---------------------------------------------------------------------------------------------

section('alerts: each kind fires, ids are stable, the list is sorted', () => {
  const kinds = (s: GameState) => new Set(alerts(s).map(a => a.kind));
  const fires = (k: AlertKind, s: GameState) => {
    const list = alertChecks(s, `alert ${k}`);
    check(list.some(a => a.kind === k), `alert ${k} fires (got ${[...kinds(s)].join(', ')})`);
    return list;
  };
  // A new game: an idle company and (until it has a route) an idle train.
  const s0 = fresh('alerts');
  fires('idle-unit', s0);
  fires('idle-company', s0);
  const s1 = processAction(s0, { type: 'ADVANCE', days: 1 });
  const mule = s0.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  check(alerts(s0).some(a => a.id === `idle-unit:${mule.id}`) && alerts(s1).some(a => a.id === `idle-unit:${mule.id}`), 'idle alert id stable across days');
  check(JSON.stringify(alerts(s0)) === JSON.stringify(alerts(s0)), 'alerts are a pure function of the state');

  let s = fresh('alerts');
  s.houses.player.debt = 1e6;
  s.houses.player.cash = 50;
  s.houses.player.overLimitDays = 28;
  const over = fires('credit-over', s);
  check(over[0].level === 'urgent' && /63 days/.test(over.find(a => a.kind === 'credit-over')!.text), 'credit over: urgent, with the days left');
  fires('cash-low', s);

  s = fresh('alerts');
  s.houses.player.cash = 4000;
  s.houses.player.debt = creditLimit(s) * 0.9;
  fires('credit-near', s);

  s = fresh('alerts');
  s.loans.push({ id: 'l1', power: 'burgundy', city: 'bruges', amount: 1000, rate: 0.08, due: s.day + 10 });
  fires('loan-due', s);

  // Condotte: one in Ghent, a day's march: due soon; halted: late; on station and bled: weak.
  s = fresh('alerts');
  const company = s.units.find(u => u.owner === 'player' && u.kind === 'company')!;
  s.contracts.push({
    id: 'cx', warId: null, employer: 'burgundy', enemy: null, city: 'ghent', kind: 'campaign', title: 'Test', minStrength: 10, pay: 5,
    bonus: 100, needed: 10, progress: 0, expires: s.day + 30, arriveBy: s.day + 60, holder: null, unitId: null, status: 'open',
  });
  const c = processAction(s, { type: 'TAKE_CONTRACT', contractId: 'cx', unitId: company.id });
  check(c !== s, 'took the test contract');
  c.contracts.find(x => x.id === 'cx')!.arriveBy = c.day + 5;
  fires('contract-due', c);
  const late1 = structuredClone(c);
  late1.contracts.find(x => x.id === 'cx')!.arriveBy = late1.day;
  fires('contract-late', late1);
  const halted = structuredClone(c);
  Object.assign(halted.units.find(u => u.id === company.id)!, { at: 'bruges', from: null, to: null, path: [], progress: 0, legDays: 0 });
  check(alerts(halted).find(a => a.kind === 'contract-late')?.text.includes('not marching'), 'a company standing still is not marching');
  const onStation = structuredClone(c);
  const cu = onStation.units.find(u => u.id === company.id)!;
  Object.assign(cu, { at: 'ghent', from: null, to: null, path: [], progress: 0, legDays: 0 });
  cu.startStrength = strength(cu) * 3;
  fires('contract-weak', onStation);

  s = fresh('alerts');
  s.cities.bruges.plagueUntil = s.day + 20;
  fires('plague-unit', s);

  s = fresh('alerts');
  s.warehouses.find(w => w.owner === 'player' && w.city === 'bruges')!.goods.wool = 140;
  fires('warehouse-full', s);

  s = fresh('alerts');
  s.buildings.find(b => b.owner === 'player')!.disabledUntil = s.day + 30;
  fires('sabotaged', s);

  s = fresh('alerts');
  s.chapter.pendingCard = 0;
  fires('chapter-card', s);

  s = fresh('alerts');
  s.day = 200;
  s.chronicle.unshift({ day: 195, text: 'Fire in your workshop at Bruges.', tone: 'bad', kind: 'rival', city: 'bruges' });
  const sch = fires('scheme', s).find(x => x.kind === 'scheme')!;
  const later = structuredClone(s);
  later.day = 205;
  check(alerts(later).some(a => a.id === sch.id), 'scheme alert id stable while it is news');
  later.day = 215;
  check(!alerts(later).some(a => a.kind === 'scheme'), 'scheme alert goes once it is old');

  s = fresh('alerts');
  s.houses.stpol.watchedUntil = s.day + 60;
  s.houses.stpol.nextScheme = s.day + 5;
  fires('scheme-coming', s);

  s = fresh('alerts');
  s.wars.push({ id: 'wx', name: 'A test war', sideA: 'burgundy', sideB: 'france', theatre: ['ghent'], start: s.day, end: s.day + 100, strength: 100, history: false });
  fires('war-near', s);

  // Variety: a closed road and a guild ban across a route.
  s = fresh('alerts-v', 'factor', true);
  const m = s.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  s = processAction(s, { type: 'SET_ROUTE', unitId: m.id, route: { next: 0, stops: [
    { city: 'bruges', buy: [], sell: [{ good: 'wine' as GoodId, minPrice: 0 }], load: ['cloth' as GoodId], unload: [] },
    { city: 'cologne', buy: [], sell: [{ good: 'cloth' as GoodId, minPrice: 0 }], load: [], unload: [] },
  ] } });
  const p = pathFor(null, 'player', 'mule', 'bruges', 'cologne')!;
  const v1 = structuredClone(s);
  v1.variety!.closed[routeKey('bruges', p.path[0])] = v1.day + 30;
  check(closedRoads(v1).length === 1, 'closed roads view');
  fires('road-closed', v1);
  const v2 = structuredClone(s);
  v2.variety!.bans.push({ city: 'cologne', good: 'cloth', until: v2.day + 30 });
  fires('guild-ban', v2);

  const all: AlertKind[] = [
    'credit-over', 'credit-near', 'cash-low', 'loan-due', 'contract-late', 'contract-due', 'contract-weak', 'idle-unit', 'idle-company',
    'plague-unit', 'warehouse-full', 'sabotaged', 'chapter-card', 'scheme', 'scheme-coming', 'war-near', 'road-closed', 'guild-ban',
  ];
  for (const k of all) check(alertKindsSeen.has(k), `alert kind ${k} seen`);
  // Cheap enough for every render: a late, busy game.
  const late = midGame ?? fresh();
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) alerts(late);
  const ms = (performance.now() - t0) / 200;
  check(ms < 5, `alerts take ${ms.toFixed(2)} ms on a late game`);
  console.log(`     alerts on a late game: ${ms.toFixed(3)} ms each`);
});

// ---------------------------------------------------------------------------------------------

section('review fixes: highlights, the workshop line, best and worst, alert wording', () => {
  // A. The highlights' cap drops the oldest chance event, never the story.
  const h = fresh('hl', 'factor', true);
  chronicle(h, 'chapter', 'A chapter is complete.', 'story');
  for (let i = 0; i < HIGHLIGHTS_CAP * 2; i++) { h.day += 1; chronicle(h, 'event', `Chance ${i}.`, 'warn', undefined, true); }
  const hl = h.ledger.highlights;
  check(hl.length === HIGHLIGHTS_CAP, `highlights at the cap (${hl.length})`);
  check(hl[0].day === 0 && hl[0].kind === 'chapter' && hl[1].text === 'A chapter is complete.', 'the story survives a flood of chance events');
  check(hl[hl.length - 1].text === `Chance ${HIGHLIGHTS_CAP * 2 - 1}.` && !hl.some(c => c.text === 'Chance 0.'), 'the oldest chance events went first');
  for (let i = 1; i < hl.length; i++) check(hl[i].day >= hl[i - 1].day, 'highlights stay oldest first');

  // C. A workshop's batch, and a train loading its cloth, book transfers that cancel; the sale is the train's.
  let c = fresh('ws');
  const mule = c.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  c = processAction(c, { type: 'ADVANCE', days: 1 });
  const ws = c.ledger.lifetime['ws:bruges'];
  check(ws && ws.kind === 'workshop' && (ws.xOut ?? 0) > 0 && ws.running > 0, 'a day of the dyeworks writes its line');
  check(Math.abs((ws?.xOut ?? 0) - WORKSHOP.dyeworks.outputs.cloth! * transferValue('bruges', 'cloth')) < 1e-6, 'the dyeworks is credited its cloth at the Bruges price');
  const cloth = c.warehouses.find(w => w.owner === 'player' && w.city === 'bruges')!.goods.cloth ?? 0;
  c = processAction(c, { type: 'TRANSFER', unitId: mule.id, good: 'cloth', qty: cloth, dir: 'load' });
  const ml = c.ledger.lifetime[mule.id];
  check(ml && Math.abs((ml.xIn ?? 0) - cloth * transferValue('bruges', 'cloth')) < 1e-6, 'loading charges the train the cloth');
  const v0 = ledgerView(c);
  check(v0.routes.current.reduce((n, r) => n + r.profit, 0) === v0.totals.current.profit || Math.abs(v0.routes.current.reduce((n, r) => n + r.profit, 0) - v0.totals.current.profit) <= v0.routes.current.length, 'rows still sum to the total');
  check(v0.totals.current.bought === 0 && v0.totals.current.sold === 0, 'transfers are not purchases or sales');

  // D. With four or five routes, best and worst never share a line.
  for (const n of [3, 4, 5, 6, 8]) {
    const d = fresh('routes');
    for (let i = 0; i < n; i++) d.ledger.lifetime[`wh:x${i}`] = { bought: 0, sold: 100 * i + 50, qtyBought: 0, qtySold: 1, running: 0, trips: 0, name: `L${i}`, kind: 'warehouse' };
    const r = finalReport(d);
    const keys = new Set(r.bestRoutes.map(x => x.key));
    check(r.bestRoutes.length === Math.min(3, n) && r.worstRoutes.length === Math.max(0, Math.min(3, n - 3)), `${n} routes: best ${r.bestRoutes.length}, worst ${r.worstRoutes.length}`);
    check(r.worstRoutes.every(x => !keys.has(x.key)), `${n} routes: best and worst do not overlap`);
    if (r.worstRoutes.length) check(r.worstRoutes[0].key === 'wh:x0', `${n} routes: the worst first`);
  }

  // E. Money, plurals, the cash alarm's hysteresis, the idle train's advice, the idle company's panel.
  check(ducats(1234567.4) === '1,234,567 d' && ducats(-1500) === '-1,500 d' && ducats(999) === '999 d', 'ducats');
  check(dayCount(1) === '1 day' && dayCount(0) === '0 days' && dayCount(12) === '12 days', 'day counts');
  check(cashLevel(CASH_URGENT_DAYS - 1) === 'urgent' && cashLevel(CASH_URGENT_DAYS) === 'warn' && cashLevel(CASH_WARN_DAYS) === null, 'cash thresholds');
  check(cashLevel(CASH_URGENT_DAYS + 1, 'urgent') === 'urgent' && cashLevel(CASH_URGENT_DAYS + 3, 'urgent') === 'warn', 'urgent holds three days past its threshold');
  check(cashLevel(CASH_WARN_DAYS + 1, 'warn') === 'warn' && cashLevel(CASH_WARN_DAYS + 3, 'warn') === null, 'warn holds three days past its threshold');
  check(cashLevel(CASH_URGENT_DAYS + 1, 'warn') === 'warn', 'warn does not become urgent above the threshold');
  const e = fresh('cash');
  const keep = e.units.filter(u => u.owner === 'player').reduce((n, u) => n + upkeep(u), 0);
  e.houses.player.debt = creditLimit(e);
  e.houses.player.cash = keep * (CASH_URGENT_DAYS + 1) + 0.5;
  const first = alerts(e).find(a => a.id === 'cash-low');
  check(first?.level === 'warn', `eleven days of keep is a warning (${first?.level})`);
  check(alerts(e, [{ ...first!, level: 'urgent' }]).find(a => a.id === 'cash-low')?.level === 'urgent', 'and stays urgent if it was');
  check(/\b11 days\b/.test(first?.text ?? '') && / d a day/.test(first?.text ?? ''), `cash text: ${first?.text}`);
  e.houses.player.debt = 2e5;
  e.houses.player.overLimitDays = 90;
  const over = alerts(e).find(a => a.kind === 'credit-over')!;
  check(/200,000 d/.test(over.text) && /about 1 day before/.test(over.text), `credit over text: ${over.text}`);
  const i0 = fresh('idle');
  const co = i0.units.find(u => u.owner === 'player' && u.kind === 'company')!;
  check(alerts(i0).find(a => a.id === `idle-company:${co.id}`)?.action === 'select-unit', 'the idle company opens its own panel');
  const tm = i0.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  tm.cargo = { cloth: 1 };
  const idle = alerts(i0).find(a => a.id === `idle-unit:${tm.id}`)!;
  check(!/route/.test(idle.text) && /1 load aboard/.test(idle.text), `a train with cargo is told to sell, not to take a route: ${idle.text}`);
  tm.cargo = {};
  check(/Give it a route/.test(alerts(i0).find(a => a.id === `idle-unit:${tm.id}`)!.text), 'an empty idle train is told to take a route');
});

// ---------------------------------------------------------------------------------------------

section('variety refusals return the same object', () => {
  const s = fresh('v-refuse', 'factor', true);
  const mule = s.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  const banned = structuredClone(s);
  banned.units.find(u => u.id === mule.id)!.cargo = { cloth: 5 };
  banned.variety!.bans.push({ city: 'bruges', good: 'cloth', until: s.day + 30 });
  const sell: GameAction = { type: 'SELL', unitId: mule.id, city: 'bruges', good: 'cloth', qty: 5 };
  check(/guild/.test(refusal(banned, sell) ?? ''), 'a guild ban refuses the sale with a reason');
  check(processAction(banned, sell) === banned, 'a banned sale returns the same object');
  const closed = structuredClone(s);
  for (const e of edgesFrom('cologne')) closed.variety!.closed[routeKey('cologne', e.to)] = s.day + 30;
  const move: GameAction = { type: 'MOVE', unitId: mule.id, to: 'cologne' };
  check(!pathFor(closed, 'player', 'mule', 'bruges', 'cologne'), 'every road to Cologne closed');
  check(refusal(closed, move), 'a closed road refuses the march');
  check(processAction(closed, move) === closed, 'a refused march returns the same object');
  check(processAction(s, move) !== s, 'the march is legal with the roads open');
});

// ---------------------------------------------------------------------------------------------

section('migration: a save from before the ledger and variety', () => {
  let s = fresh('migrate');
  const log = { tried: 0, accepted: 0 };
  while (s.status === 'active' && s.day < 365 * 3) {
    s = botTurn(s, log);
    if (s.chapter.pendingCard !== null) s = processAction(s, { type: 'READ_CHAPTER' });
    s = processAction(s, { type: 'ADVANCE', days: 10 });
  }
  const old = JSON.parse(JSON.stringify(s));
  delete old.options;
  delete old.ledger;
  delete old.variety;
  // An old save had no arrival entries and no kinds.
  old.chronicle = old.chronicle.filter((c: { kind: string }) => c.kind !== 'arrival');
  for (const c of old.chronicle) delete c.kind;
  check(!isCurrentShape(old), 'an old save is not the current shape');
  const m = migrateState(old) as GameState;
  check(isCurrentShape(m), 'a migrated old save is');
  check(m.options.variety === false && m.variety === undefined, 'old saves become variety off');
  check(seriesPoints(m).length === 1 && Object.keys(m.ledger.lifetime).length === 0, 'old saves start an empty ledger');
  check(m.chronicle.every(c => c.kind === 'event'), 'old chronicle entries get a kind');
  check(old.options === undefined && old.ledger === undefined, 'migration does not touch the object it was given');
  check(Array.isArray(alerts(m)) && ledgerView(m).series.length === 1 && finalReport(m).ranking.length === 5, 'the new views read a migrated save');
  check(summarySince(m, 0).worth.to === netWorth(m, 'player'), 'summary of a migrated save');
  // Carrying on from the migrated save plays exactly the same game as the original.
  let a = s;
  let b = m;
  for (let i = 0; i < 73; i++) {
    a = botTurn(a, log);
    b = botTurn(b, log);
    if (a.chapter.pendingCard !== null) a = processAction(a, { type: 'READ_CHAPTER' });
    if (b.chapter.pendingCard !== null) b = processAction(b, { type: 'READ_CHAPTER' });
    a = processAction(a, { type: 'ADVANCE', days: 10 });
    b = processAction(b, { type: 'ADVANCE', days: 10 });
    invariants(b, `migrated ${b.day}`);
  }
  // Everything but the chronicle is identical; the chronicle too, entry for entry, except that the
  // original's arrival entries took places under the cap, so its oldest entries went sooner.
  const strip = (x: GameState) => {
    const o = JSON.parse(JSON.stringify(x));
    delete o.options;
    delete o.ledger;
    const chron = o.chronicle.filter((e: { kind: string }) => e.kind !== 'arrival').map((e: { kind?: string }) => { delete e.kind; return JSON.stringify(e); });
    delete o.chronicle;
    return { rest: JSON.stringify(o), chron };
  };
  const sa = strip(a);
  const sb = strip(b);
  check(sa.rest === sb.rest, 'a migrated save carries on exactly as the original');
  check(sa.chron.every((e: string, i: number) => e === sb.chron[i]), 'and writes the same chronicle');
  check(seriesPoints(b).length > 20, 'the migrated save keeps its monthly points');
  // Junk does not crash migration, and is still refused.
  for (const junk of [null, 5, 'x', {}, { version: 1 }, { version: 2, day: 3 }, []]) {
    let ok = true;
    try { migrateState(junk); } catch { ok = false; }
    check(ok, `migrateState survives ${JSON.stringify(junk)}`);
    check(!isCurrentShape(migrateState(junk)), `junk ${JSON.stringify(junk)} is refused`);
  }
});

console.log(`\n${assertions.toLocaleString('en-GB')} assertions, ${failures} failed`);
if (failures) process.exit(1);
