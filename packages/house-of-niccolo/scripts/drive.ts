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
 *   - saves from before the ledger and variety migrate and play on identically;
 *   - modes (src/sim/modes.ts): Story refuses every order of a system not yet open and opens each at
 *     its chapter, and is won by the scripted player (wrapped by scripts/bot-modes.ts); Free play
 *     opens everything on day one and plays to 1484 for each goal; both replay and round-trip; a
 *     save from before modes is classic. Classic is everything else here, hashes included.
 *
 * Usage: npm run drive [-- --seeds 8] [-- --quick] [-- --only <section regex>]
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { processAction, purse, refusal } from '../src/sim/actions';
import { OBJECTIVES, STORY_OBJECTIVES, beginChapter, objectives } from '../src/sim/chapters';
import { CHAPTER_WARS, startWar } from '../src/sim/history';
import {
  DEFAULT_MODE, GOAL_TARGETS, MODES, MODE_INFO, MODE_PRESETS, SYSTEM, SYSTEMS, SYSTEM_IDS, chapterText, cleanGoal, freeIntro, goalStatus, lockedText,
  systemFor, systemOpen, systemsDueAt, systemsOpen, systemsOpenedAt, unlockChapter,
} from '../src/sim/modes';
import { CHAPTERS, CITY, DIFFICULTY, END_DAY, dayOf, GOOD, UNIT, WORKSHOP, yearOf } from '../src/sim/content';
import { cityOpen, findPath } from '../src/sim/map';
import { CASH_URGENT_DAYS, CASH_WARN_DAYS, alerts, cashLevel, dayCount, ducats, type Alert, type AlertKind } from '../src/sim/alerts';
import { balanceSheet, ledgerView, seriesPoints, SALES_CAP, SERIES_CAP, SERIES_COLUMNS, transferValue } from '../src/sim/ledger';
import { cargoRows, ideasForUnit, marketRows, routeEstimate, routeFromSale } from '../src/sim/trades';
import { edgesFrom, findPath as pathFor, routeKey } from '../src/sim/map';
import { createInitialState, isCurrentShape, migrateState, newGame } from '../src/sim/state';
import { finalReport, summarySince } from '../src/sim/summary';
import type { FreeGoal, GameAction, GameMode, GameState, GoodId, LedgerYear, Stance, SystemId } from '../src/sim/types';
import { TEMPERAMENTS, closedRoads, temperaments } from '../src/sim/variety';
import { CHRONICLE_KINDS, HIGHLIGHTS_CAP, cargoTotal, creditLimit, log as chronicle, makeUnit, netWorth, strength, unitById, upkeep, warehouseCap } from '../src/sim/world';
import { botTurn } from './bot';
import { onlineSections } from './drive-online';
import { forMode } from './bot-modes';
import { captainBot } from './bot-captain';
import {
  BATTLES_CAP, BATTLE_WORTH, RANKS, STANCES, STANCE_IDS, SWIFT_BONUS, TRAITS, TRAIT_IDS, WITHDRAW_LIMIT, battleLine, emptyRecord, nextRank,
  rankOf, swiftBonus, swiftDays,
} from '../src/sim/armies';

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
  return newGame('g', 'Claes', { seed, createdAt: 0, difficulty, variety, mode: 'classic', goal: null });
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
  check(!!s.story === (s.options.mode === 'story') && (s.options.goal !== null) === (s.options.mode === 'free'), `${tag}: mode state agrees with the mode`);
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
  'advance-only factor': 'd88f5c494ee55a1073d7e0a0c680fd69ae2bf49f81f6649a0d374dab0a403174',
  'advance-only banker': '3777103c3403e6c38f3b25f20228ac24952540b0c8091ba06f829a9aca796686',
  // All three re-recorded for the 2026-12-09 balance pass (household for the player, banks, loan
  // standing, the dyeworks' fourth bale, the Cypriot garrison): deliberate rule changes.
  scripted: '3587c4abd66232da8133b6a0b7b33ada2782f63aa4c8be85970fa0cd06b69f17',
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
  let s = newGame('g', 'Claes', { seed: 'identity-orders', createdAt: 0, difficulty: 'factor', variety: false, mode: 'classic', goal: null });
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
  // The Bruges dyeworks with its wool gone has stopped, and says what it needs; fed, it says nothing.
  const sv = fresh('alerts');
  const wb = sv.warehouses.find(w => w.owner === 'player' && w.city === 'bruges')!;
  wb.goods.wool = 0;
  const starved = fires('workshop-starved', sv).find(a => a.kind === 'workshop-starved')!;
  check(starved.id === 'workshop-starved:bruges' && starved.action === 'select-city' && starved.level === 'warn', 'a starved workshop: its city, a warning');
  check(/dyeworks at Bruges has stopped: it needs wool\b/.test(starved.text), `a starved workshop names what it lacks (${starved.text})`);
  wb.goods.alum = 0;
  wb.goods.dyes = 0;
  check(/needs wool, alum, madder and woad/.test(alerts(sv).find(a => a.kind === 'workshop-starved')!.text), 'every missing input is listed');
  Object.assign(wb.goods, { wool: 20, alum: 10, dyes: 10 });
  check(!alerts(sv).some(a => a.kind === 'workshop-starved'), 'a fed workshop raises no alert');

  const all: AlertKind[] = [
    'credit-over', 'credit-near', 'cash-low', 'loan-due', 'contract-late', 'contract-due', 'contract-weak', 'idle-unit', 'idle-company',
    'plague-unit', 'warehouse-full', 'sabotaged', 'workshop-starved', 'chapter-card', 'scheme', 'scheme-coming', 'war-near', 'road-closed', 'guild-ban',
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

section('trade reads: ideas, the cost of a hold, sales that say whether they paid', () => {
  let s = newGame('g', 'Claes', { seed: 'trade-reads', createdAt: 0, difficulty: 'factor', variety: false, mode: 'story', goal: null });
  const mule = s.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  const freeze = <T,>(o: T): T => {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) freeze(v); }
    return o;
  };
  // The reads are pure: they run on a deep-frozen state and give the same answer twice.
  const frozen = freeze(structuredClone(s));
  const fm = frozen.units.find(u => u.id === mule.id)!;
  const ideas = ideasForUnit(frozen, fm, 5);
  check(JSON.stringify(ideas) === JSON.stringify(ideasForUnit(frozen, fm, 5)), 'trade ideas are the same twice');
  const rows = marketRows(frozen, 'bruges', 'mule', 24);
  check(rows.length === Object.keys(frozen.cities.bruges.market).length, 'a market row for every good traded');
  check(rows.every((r, i) => i === 0 || rows[i - 1].perDay >= r.perDay), 'market rows best opportunity first');
  check(rows.every(r => !r.best || r.margin > 0), 'a best market always pays more than here');
  check(ideas.length > 0 && ideas.every(t => t.profit > 0 && t.qty > 0 && t.qty <= UNIT.mule.capacity), `a fresh house has a paying load from Bruges (${ideas.map(t => `${t.good}->${t.to}`).join(', ')})`);
  check(ideas.every((t, i) => i === 0 || ideas[i - 1].perDay >= t.perDay), 'ideas best a day first');
  check(cargoRows(frozen, fm).length === 0, 'an empty hold has no cargo rows');

  // Take the best idea by hand: buy, send, sell. The sale records what it cost and what it fetched.
  const t = ideas[0];
  const cash0 = s.houses.player.cash;
  s = processAction(s, { type: 'BUY', unitId: mule.id, city: t.from, good: t.good, qty: t.qty });
  const paid = cash0 - s.houses.player.cash;
  check(Math.abs(paid - t.cost) < 0.01, `the idea's cost is what the buy costs (${paid.toFixed(2)} vs ${t.cost.toFixed(2)})`);
  const b = s.ledger.basis?.[mule.id]?.[t.good];
  check(!!b && b.q === t.qty && Math.abs(b.c - paid) < 0.01 && b.from === t.from, 'the hold records what its goods cost and where');
  const cr = cargoRows(s, s.units.find(u => u.id === mule.id)!)[0];
  check(cr.good === t.good && cr.qty === t.qty && Math.abs(cr.each! * cr.qty - paid) < 0.02, 'cargo rows give what the load cost');
  s = processAction(s, { type: 'MOVE', unitId: mule.id, to: t.to });
  for (let i = 0; i < 200 && s.units.find(u => u.id === mule.id)?.at !== t.to; i++) s = processAction(s, { type: 'ADVANCE', days: 1 });
  const m = s.units.find(u => u.id === mule.id)!;
  check(m.at === t.to, 'the train arrives');
  const have = m.cargo[t.good] ?? 0;
  const cash1 = s.houses.player.cash;
  s = processAction(s, { type: 'SELL', unitId: mule.id, city: t.to, good: t.good, qty: have });
  const got = s.houses.player.cash - cash1;
  const sale = s.ledger.sales![s.ledger.sales!.length - 1];
  check(sale.n === 1 && sale.unitId === mule.id && sale.city === t.to && sale.good === t.good && sale.qty === have, 'the sale is recorded');
  check(Math.abs(sale.got - got) < 0.01, 'the sale records what it fetched');
  check(Math.abs(sale.cost - paid * (have / t.qty)) < 0.02 && !sale.est, `the sale is set against what the goods cost (${sale.cost} for ${have} of ${t.qty})`);
  check(sale.from === t.from, 'the sale knows where the goods were bought');
  check(!s.ledger.basis?.[mule.id]?.[t.good]?.q, 'a sold hold has no cost left');
  if (have === t.qty) check(sale.got - sale.cost > 0, 'the run paid');

  // Make it a route: the estimate is a loop, and setting it is legal.
  const stops = routeFromSale(s, 'mule', sale.from, sale.city, sale.good)!;
  check(stops.length === 2 && stops[0].city === t.from && stops[1].city === t.to && stops[1].sell[0].good === t.good, 'the run becomes a two-stop route');
  const est = routeEstimate(s, 'mule', stops)!;
  check(!!est && est.days > 0 && est.legs.some(l => l.good === t.good && l.buyAt === t.from && l.sellAt === t.to), 'the route estimate counts the run');
  check(refusal(s, { type: 'SET_ROUTE', unitId: mule.id, route: { stops, next: 0 } }) === null, 'the suggested route can be set');
  check(routeEstimate(s, 'mule', stops.slice(0, 1)) === null, 'one stop is no loop');

  // Transfers carry the cost with them; goods made in the works count at their worth there.
  let w = fresh('trade-basis');
  const wm = w.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  w = processAction(w, { type: 'BUY', unitId: null, city: 'bruges', good: 'wine', qty: 6 });
  const wb = w.ledger.basis!['wh:bruges'].wine!;
  check(wb.q === 6, 'warehouse buys record their cost');
  w = processAction(w, { type: 'TRANSFER', unitId: wm.id, good: 'wine', qty: 4, dir: 'load' });
  const ub = w.ledger.basis![wm.id].wine!;
  check(ub.q === 4 && Math.abs(ub.c - wb.c * 4 / 6) < 0.02 && w.ledger.basis!['wh:bruges'].wine!.q === 2, 'a load carries its share of the cost');
  const startCloth = w.warehouses.find(x => x.owner === 'player' && x.city === 'bruges')!.goods.cloth ?? 0;
  if (startCloth > 0) {
    w = processAction(w, { type: 'TRANSFER', unitId: wm.id, good: 'cloth', qty: Math.min(startCloth, 5), dir: 'load' });
    const cb = w.ledger.basis![wm.id].cloth!;
    check(Math.abs(cb.c - transferValue('bruges', 'cloth') * Math.min(startCloth, 5)) < 0.02, 'goods with no purchase price load at their worth where they lie');
  }
  // Brigands take a share: the cost shrinks with the hold.
  const robbed = structuredClone(w);
  robbed.units.find(u => u.id === wm.id)!.cargo.wine = 2;
  const r2 = processAction(robbed, { type: 'SELL', unitId: wm.id, city: 'bruges', good: 'wine', qty: 2 });
  const rs = r2.ledger.sales![r2.ledger.sales!.length - 1];
  check(rs.qty === 2 && Math.abs(rs.cost - ub.c / 2) < 0.02, `a robbed hold sells against the cost of what is left (${rs.cost} vs ${(ub.c / 2).toFixed(2)})`);
  // The latest sales are capped.
  let c = fresh('trade-cap');
  c = processAction(c, { type: 'BUY', unitId: null, city: 'bruges', good: 'wine', qty: 40 });
  for (let i = 0; i < 40; i++) c = processAction(c, { type: 'SELL', unitId: null, city: 'bruges', good: 'wine', qty: 1 });
  check(c.ledger.sales!.length === SALES_CAP && c.ledger.sales![SALES_CAP - 1].n === 40, 'the latest sales are capped and keep counting');
  // AI houses never touch the record.
  check(!Object.keys(c.ledger.basis ?? {}).some(k => c.units.some(u => u.id === k && u.owner !== 'player')), 'no rival unit has a cost record');
});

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

// ---------------------------------------------------------------------------------------------
// Modes (src/sim/modes.ts): Classic is everything above. Story opens one system a chapter; Free play
// opens everything at once, has no chapters and ends by a chosen goal.

function freshMode(mode: GameMode, seed = 'modes', difficulty: GameState['difficulty'] = 'factor', goal: FreeGoal | null = null, variety = mode === 'free'): GameState {
  return newGame('g', 'Claes', { seed, createdAt: 0, difficulty, variety, mode, goal });
}

/** What Story should have open at a state: the systems of every chapter begun so far. */
function storyDue(s: GameState): SystemId[] {
  return systemsDueAt(s.chapter.won ? CHAPTERS.length - 1 : s.chapter.index);
}

function modeChecks(s: GameState, tag: string): void {
  const mode = s.options.mode;
  check(MODES.includes(mode), `${tag}: mode ${mode}`);
  check(!!s.story === (mode === 'story'), `${tag}: story state present exactly in story`);
  check((s.options.goal !== null) === (mode === 'free'), `${tag}: a goal exactly in free play`);
  const open = systemsOpen(s);
  if (mode === 'story') {
    const due = storyDue(s);
    for (const id of SYSTEM_IDS) check(open[id] === due.includes(id), `${tag}: ${id} open ${open[id]} at chapter ${s.chapter.index + 1}`);
    check(s.story!.open.length === new Set(s.story!.open).size, `${tag}: no system opened twice`);
  } else {
    check(SYSTEM_IDS.every(id => open[id]), `${tag}: every system open in ${mode}`);
  }
  if (mode === 'free') {
    check(s.chapter.index === 0 && s.chapter.pendingCard === null, `${tag}: free play has no chapters or cards`);
    check(s.ledger.chapters.every(d => d === null), `${tag}: free play records no chapter days`);
  }
}

section('modes: presets state every toggle, and newGame takes them', () => {
  const keys = Object.keys(MODE_PRESETS.classic).sort();
  check(keys.length >= 6, 'the presets have their toggles');
  for (const m of MODES) {
    const p = MODE_PRESETS[m] as unknown as Record<string, unknown>;
    check(JSON.stringify(Object.keys(p).sort()) === JSON.stringify(keys), `${m} states the same toggles as classic`);
    for (const k of keys) check(p[k] !== undefined, `${m} states ${k}`);
    check(MODE_INFO[m].name.length > 2 && MODE_INFO[m].blurb.length > 20, `${m} has a name and a line`);
  }
  check(MODE_PRESETS.classic.variety === false && MODE_PRESETS.story.variety === false && MODE_PRESETS.free.variety === true, 'variety: off, off, on by default');
  check(MODE_PRESETS.classic.unlocks === false && MODE_PRESETS.story.unlocks === true && MODE_PRESETS.free.unlocks === false, 'only story unlocks by chapter');
  check(MODE_PRESETS.free.mapByChapter === false && MODE_PRESETS.classic.mapByChapter && MODE_PRESETS.story.mapByChapter, 'only free play opens the map at once');
  check(MODES.includes(DEFAULT_MODE) && DEFAULT_MODE === 'story', 'story is the default for new players');
  // Left out, the mode is classic and the game is the one it was.
  const plain = createInitialState('g', 'Claes', { seed: 'opt', createdAt: 0 });
  check(plain.options.mode === 'classic' && plain.options.goal === null && plain.story === undefined, 'createInitialState without a mode is classic');
  const cl = freshMode('classic', 'opt');
  check(JSON.stringify(cl) === JSON.stringify(fresh('opt')), 'newGame classic is the harness\'s classic game');
  const st = freshMode('story', 'opt');
  check(st.options.mode === 'story' && JSON.stringify(st.story!.open) === '["trade"]' && st.options.variety === false, 'story starts with trade open');
  check(!st.units.some(u => u.owner === 'player' && u.kind === 'company') && !st.contracts.length, 'story starts without the company or its winter quarters');
  check(st.chronicle.some(c => c.kind === 'chapter' && c.text.startsWith('Open to your house: trade')), 'story announces trade');
  const fr = freshMode('free', 'opt');
  check(fr.options.goal?.kind === 'richest' && fr.options.variety === true && fr.variety !== undefined, 'free play: richest and varied fortunes by default');
  check(freshMode('free', 'opt', 'factor', null, false).variety === undefined, 'free play: varied fortunes can be turned off');
  check(freshMode('free', 'opt', 'banker', { kind: 'target', worth: 250000 }).options.goal?.kind === 'target' && freshMode('free', 'opt', 'banker').difficulty === 'banker', 'free play: goal and difficulty chosen');
  check(freshMode('story', 'opt', 'factor', { kind: 'target', worth: 250000 }).options.goal === null, 'a goal is dropped outside free play');
  // cleanGoal makes whatever a create call sends safe.
  check(cleanGoal('free', { kind: 'target', worth: 1e9 })?.kind === 'richest', 'an absurd target falls back to richest');
  check(JSON.stringify(cleanGoal('free', { kind: 'target', worth: 500000 })) === '{"kind":"target","worth":500000}', 'a sensible target is kept');
  check(cleanGoal('classic', { kind: 'richest' }) === null && cleanGoal('free', 'junk')?.kind === 'richest', 'cleanGoal');
  check(GOAL_TARGETS.every(t => cleanGoal('free', { kind: 'target', worth: t })?.kind === 'target'), 'every offered target is accepted');
  check(fr.chronicle[fr.chronicle.length - 1].text === freeIntro(fr.options.goal) && st.chronicle[st.chronicle.length - 1].text.startsWith(CHAPTERS[0].title), 'each mode opens with its own words');
  for (const s of [cl, st, fr]) modeChecks(s, `fresh ${s.options.mode}`);
  // The unlock table: every system opens once, in order, and the UI's helpers agree with it.
  check(SYSTEM_IDS.length === 6 && unlockChapter('trade') === 0, 'six systems, trade from the start');
  for (const d of SYSTEMS) {
    check(d.teach.split('. ').length >= 2 && d.teach.length < 600 && d.blurb.length > 20, `${d.id}: teaching text`);
    check(systemsOpenedAt(d.chapter).includes(d.id) && unlockChapter(d.id) === d.chapter && SYSTEM[d.id] === d, `${d.id}: helpers agree`);
    check(d.chapter >= 0 && d.chapter <= 4, `${d.id}: opens by the fifth chapter`);
  }
  check(unlockChapter('banking') === 3 && lockedText('banking') === 'Banks open in chapter 4, Scales of Gold.', `the bank's refusal: ${lockedText('banking')}`);
  // Story's objectives use only what is open by their chapter, and keep each chapter's spirit.
  check(STORY_OBJECTIVES.length === OBJECTIVES.length, 'story has eight chapters of objectives');
  STORY_OBJECTIVES.forEach((defs, c) => {
    check(defs.length === 4, `story chapter ${c + 1} has four objectives`);
    for (const d of defs) for (const n of d.needs ?? []) check(unlockChapter(n) <= c, `story chapter ${c + 1}: "${d.text}" needs ${n}, open in chapter ${unlockChapter(n) + 1}`);
    check(defs.some(d => d.needs?.some(n => systemsOpenedAt(c).includes(n))) || systemsOpenedAt(c).length === 0 || c === 0, `story chapter ${c + 1} uses a system it opens`);
  });
  check(!STORY_OBJECTIVES[0].some(d => d.needs?.includes('arms')), 'story chapter 1 asks for no condotta');
});

section('story: words that fit what is open', () => {
  // A war's news speaks of hiring only once companies open (Classic's words are unchanged).
  const st = freshMode('story', 'words');
  const war = CHAPTER_WARS[2];
  startWar(st, war, st.day, st.day + 30);
  check(!/hiring/.test(st.chronicle.find(c => c.kind === 'war')!.text), 'story: no hiring in the war news before companies open');
  const cl = freshMode('classic', 'words');
  startWar(cl, war, cl.day, cl.day + 30);
  check(/Both sides are hiring\.$/.test(cl.chronicle.find(c => c.kind === 'war')!.text), 'classic: the war news is as it was');
  const st2 = structuredClone(st);
  st2.story!.open.push('arms');
  startWar(st2, { ...war, id: 'w2' }, st2.day, st2.day + 30);
  check(/Both sides are hiring\.$/.test(st2.chronicle.find(c => c.kind === 'war' && c.text.includes('hiring'))?.text ?? ''), 'story: hiring once companies open');
  check(chapterText(st, 4).intro !== CHAPTERS[4].intro && chapterText(cl, 4).intro === CHAPTERS[4].intro, 'story has its own words for the fifth chapter');
});

section('story: every locked order is refused, naming its chapter', () => {
  const s = freshMode('story', 'locks');
  const mule = s.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  s.houses.player.cash = 50000;
  const locked: [SystemId, GameAction][] = [
    ['works', { type: 'BUILD', city: 'florence', kind: 'workshop' }],
    ['works', { type: 'BUILD', city: 'ghent', kind: 'workshop' }],
    ['works', { type: 'BUILD', city: 'bruges', kind: 'shipyard' }],
    ['credit', { type: 'BORROW', amount: 500 }],
    ['credit', { type: 'REPAY', amount: 100 }],
    ['arms', { type: 'RECRUIT', city: 'bruges', troop: 'lance', qty: 5 }],
    ['arms', { type: 'TAKE_CONTRACT', contractId: 'c0', unitId: mule.id }],
    ['arms', { type: 'PATROL', unitId: mule.id, on: true }],
    ['arms', { type: 'BUILD', city: 'bruges', kind: 'barracks' }],
    ['arms', { type: 'STANCE', unitId: mule.id, stance: 'aggressive' }],
    ['arms', { type: 'ESCORT', unitId: mule.id, trainId: mule.id }],
    ['banking', { type: 'BUILD', city: 'bruges', kind: 'bank' }],
    ['banking', { type: 'LEND', city: 'bruges', amount: 600 }],
    ['agents', { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }],
    ['agents', { type: 'MISSION', unitId: mule.id, mission: 'court', target: '' }],
  ];
  for (const [id, a] of locked) {
    const why = refusal(s, a) ?? '';
    const ch = unlockChapter(id);
    check(why === lockedText(id) && why.includes(`chapter ${ch + 1}, ${CHAPTERS[ch].title}`), `${a.type} refused for ${id}: "${why}"`);
    check(processAction(s, a) === s, `locked ${a.type} returns the same object`);
    check(systemFor(s, a) === id, `${a.type} belongs to ${id}`);
  }
  for (const id of SYSTEM_IDS) if (id !== 'trade') check(locked.some(([x]) => x === id), `a locked order tried for ${id}`);
  // Trade is open: the first chapter's orders are legal, and the dyeworks may be enlarged.
  const legal: GameAction[] = [
    { type: 'BUY_UNIT', city: 'bruges', kind: 'mule' },
    { type: 'BUY_UNIT', city: 'bruges', kind: 'cog' },
    { type: 'BUILD', city: 'ghent', kind: 'agency' },
    { type: 'BUILD', city: 'bruges', kind: 'workshop' },
    { type: 'BUY', unitId: mule.id, city: 'bruges', good: 'wool', qty: 5 },
    { type: 'MOVE', unitId: mule.id, to: 'cologne' },
    { type: 'GUARDS', unitId: mule.id, on: true },
  ];
  for (const a of legal) {
    check(!refusal(s, a), `story chapter 1 allows ${a.type}: ${refusal(s, a)}`);
    check(processAction(s, a) !== s, `story chapter 1 ${a.type} is applied`);
  }
  // Without the credit line the purse is the cash, and a route will not buy on credit.
  const poor = freshMode('story', 'locks');
  check(purse(poor) === poor.houses.player.cash && purse(fresh('locks')) > fresh('locks').houses.player.cash, 'the purse is the cash until credit opens');
  poor.houses.player.cash = 1000;
  const rich = fresh('locks');
  rich.houses.player.cash = 1000;
  check(/you can find 1000/.test(refusal(poor, { type: 'BUY_UNIT', city: 'bruges', kind: 'cog' }) ?? '') && !refusal(rich, { type: 'BUY_UNIT', city: 'bruges', kind: 'cog' }), 'a round ship is beyond 1,000 in cash without credit, not with it');
  // A debt run up by upkeep may always be repaid.
  const owing = freshMode('story', 'locks');
  owing.houses.player.debt = 300;
  check(!refusal(owing, { type: 'REPAY', amount: 100 }) && processAction(owing, { type: 'REPAY', amount: 100 }) !== owing, 'a debt can be repaid before credit opens');
  // Each chapter opens its systems (with a chronicle entry), and they stay open.
  let t = freshMode('story', 'locks');
  t.houses.player.cash = 50000;
  for (let c = 1; c < CHAPTERS.length; c++) {
    const before = t.chronicle.length;
    t = structuredClone(t);
    beginChapter(t, c);
    modeChecks(t, `story chapter ${c + 1}`);
    const opened = systemsOpenedAt(c);
    for (const id of opened) check(t.chronicle.slice(0, t.chronicle.length - before + 1).some(e => e.kind === 'chapter' && e.text.startsWith(`Open to your house: ${SYSTEM[id].name.toLowerCase()}`)), `chapter ${c + 1} announces ${id}`);
    for (const [id, a] of locked) {
      const why = refusal(t, a);
      if (unlockChapter(id) <= c) check(why !== lockedText(id), `chapter ${c + 1}: ${a.type} no longer locked (${why})`);
      else check(why === lockedText(id), `chapter ${c + 1}: ${a.type} still locked`);
    }
    if (c === unlockChapter('arms')) check(t.units.some(u => u.owner === 'player' && u.kind === 'company' && u.at === 'bruges'), 'Astorre\'s company returns when companies open');
  }
  check(!refusal(t, { type: 'BORROW', amount: 500 }) && !refusal(t, { type: 'BUILD', city: 'bruges', kind: 'bank' }) && !refusal(t, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }), 'with every system open the orders are legal');
  check(t.units.filter(u => u.owner === 'player' && u.kind === 'company').length === 1, 'the company is given once');
  // The hostile houses do not scheme in Story until agents open.
  let q = freshMode('story', 'schemes');
  q = processAction(q, { type: 'BUILD', city: 'ghent', kind: 'agency' });
  for (let i = 0; i < 70; i++) q = processAction(q, { type: 'ADVANCE', days: 10 });
  check(!q.chronicle.some(c => c.kind === 'rival'), 'no schemes against a first-chapter house in story');
  let k = fresh('schemes');
  k = processAction(k, { type: 'DISBAND', unitId: k.units.find(u => u.owner === 'player' && u.kind === 'company')!.id });
  k = processAction(k, { type: 'BUILD', city: 'ghent', kind: 'agency' });
  for (let i = 0; i < 70; i++) k = processAction(k, { type: 'ADVANCE', days: 10 });
  check(k.chronicle.some(c => c.kind === 'rival'), 'while classic\'s rivals scheme from the first year');
});

/** One whole game in a mode, its player wrapped for the mode (scripts/bot-modes.ts). */
function playMode(mode: GameMode, seed: string, goal: FreeGoal | null, untilDay = END_DAY, everyCheck = true): { s: GameState; schemesBeforeAgents: number; cardsInFree: number; agentsDay: number | null } {
  let s = freshMode(mode, seed, 'factor', goal);
  const bot = forMode(mode, botTurn);
  const log = { tried: 0, accepted: 0 };
  let schemesBeforeAgents = 0;
  let cardsInFree = 0;
  let agentsDay: number | null = null;
  while (s.status === 'active' && s.day < untilDay) {
    s = bot(s, log);
    if (s.chapter.pendingCard !== null) {
      if (mode === 'free') cardsInFree++;
      s = processAction(s, { type: 'READ_CHAPTER' });
    }
    const was = s.day;
    s = processAction(s, { type: 'ADVANCE', days: 10 });
    if (agentsDay === null && systemOpen(s, 'agents')) agentsDay = mode === 'story' ? s.day : 0;
    if (mode === 'story' && agentsDay === null) schemesBeforeAgents += s.chronicle.filter(c => c.day > was && c.kind === 'rival').length;
    if (everyCheck) {
      invariants(s, `${mode} ${seed} ${yearOf(s.day)}`);
      modeChecks(s, `${mode} ${seed} ${yearOf(s.day)}`);
    }
  }
  return { s, schemesBeforeAgents, cardsInFree, agentsDay };
}

const STORY_SEEDS = quick ? 0 : 3;
section(`story: whole games won by the scripted player (${STORY_SEEDS} seeds${quick ? ', and one to every system open' : ''})`, () => {
  if (quick) {
    // Quick: as far as every system open, and a year more.
    const r = playMode('story', 'st-quick', null, dayOf(1467, 1));
    check(r.s.status === 'active' && SYSTEM_IDS.every(id => systemOpen(r.s, id)), `story quick: every system open by 1467 (chapter ${r.s.chapter.index + 1})`);
    check(r.schemesBeforeAgents === 0 && r.agentsDay !== null, 'story quick: no schemes before agents');
    console.log(`     st-quick: chapter ${r.s.chapter.index + 1} in ${yearOf(r.s.day)}, agents from ${r.agentsDay !== null ? yearOf(r.agentsDay) : '-'}`);
    return;
  }
  for (let i = 1; i <= STORY_SEEDS; i++) {
    const seed = `st${i}`;
    const t0 = Date.now();
    const { s, schemesBeforeAgents, agentsDay } = playMode('story', seed, null);
    check(s.status === 'ended' && s.endReason === 'time' && s.day === END_DAY, `${seed}: story game ends by time (${s.endReason})`);
    check(s.chapter.won, `${seed}: story game won every chapter (reached ${s.chapter.index + 1})`);
    check(SYSTEM_IDS.every(id => systemOpen(s, id)) && s.story!.open.join() === SYSTEM_IDS.join(), `${seed}: every system opened, in order (${s.story!.open.join()})`);
    check(schemesBeforeAgents === 0, `${seed}: no schemes before agents opened (${schemesBeforeAgents})`);
    const hl = finalReport(s).highlights;
    check(SYSTEMS.every(d => hl.some(c => c.kind === 'chapter' && c.text.startsWith(`Open to your house: ${d.name.toLowerCase()}`))), `${seed}: every unlock is in the highlights`);
    for (const d of SYSTEMS) {
      const e = hl.find(c => c.text.startsWith(`Open to your house: ${d.name.toLowerCase()}`));
      const begun = d.chapter === 0 ? 0 : s.ledger.chapters[d.chapter - 1];
      check(e && e.day === begun, `${seed}: ${d.id} opened the day chapter ${d.chapter + 1} began (${e?.day} vs ${begun})`);
    }
    const r = finalReport(s);
    check(r.mode === 'story' && r.goal === null && r.chapters.length === 8 && r.chapters.every(c => c.done), `${seed}: the final report lists eight chapters done`);
    check(summarySince(s, 0).chaptersDone.length === 8 && summarySince(s, 0).mode === 'story', `${seed}: summary`);
    console.log(`     ${seed}: won in ${yearOf(s.chapter.wonDay!)}, agents from ${agentsDay !== null ? yearOf(agentsDay) : '-'}, worth ${netWorth(s, 'player').toLocaleString('en-GB')}, ${Date.now() - t0} ms`);
  }
});

const FREE_GOALS: FreeGoal[] = [{ kind: 'richest' }, { kind: 'target', worth: 500000 }];
section(`free play: whole games for each goal${quick ? ' (five years each, quick)' : ''}`, () => {
  // Every region and system open on day one.
  const f0 = freshMode('free', 'free-open');
  for (const id of Object.keys(CITY)) {
    check(cityOpen(f0, 'player', id), `free play: ${id} open on day one`);
    if (id !== 'bruges') check(findPath(f0, 'player', 'mule', 'bruges', id) ?? findPath(f0, 'player', 'cog', 'bruges', id), `free play: a way to ${id}`);
  }
  check(!refusal(f0, { type: 'BUILD', city: 'trebizond', kind: 'agency' }) && !refusal(f0, { type: 'BUY_UNIT', city: 'bruges', kind: 'agent' }), 'free play: build in Trebizond and hire an agent on day one');
  check(objectives(f0).length === 1 && objectives(fresh('x')).length === 4, 'free play shows its goal where a chapter shows objectives');
  const g0 = goalStatus(f0)!;
  check(g0 && !g0.met && !g0.failed && g0.place >= 1 && g0.place <= 5 && goalStatus(fresh('x')) === null, 'goal status');
  // The richest house is settled on the last day: before then first place is a lead, not a tick.
  const lead = structuredClone(f0);
  lead.houses.player.cash = 1e7;
  const lo = objectives(lead)[0];
  check(lo.have === lo.need && lo.provisional === 'leading' && !lead.chapter.won, 'free play: first place before 1484 is shown as leading');
  lead.chapter.won = true;
  check(objectives(lead)[0].provisional === undefined, 'free play: once settled it is met');
  check(!f0.chronicle.some(c => /^Free play/.test(c.text)) && /^Bruges, 1460/.test(freeIntro({ kind: 'richest' })), 'free play intro does not repeat its title');
  for (const goal of FREE_GOALS) {
    const seed = `free-${goal.kind}`;
    const t0 = Date.now();
    const { s, cardsInFree } = playMode('free', seed, goal, quick ? dayOf(1465, 1) : END_DAY);
    check(cardsInFree === 0 && s.chapter.pendingCard === null, `${seed}: no chapter cards`);
    check(!s.chronicle.some(c => / is complete\./.test(c.text)) && !s.ledger.highlights.some(c => / is complete\./.test(c.text)), `${seed}: no chapter completed`);
    const st = goalStatus(s)!;
    const r = finalReport(s);
    check(r.chapters.length === 0 && r.mode === 'free' && r.goal !== null && r.won === st.met, `${seed}: final report has the goal and no chapters`);
    const sum = summarySince(s, Math.max(0, s.day - 365));
    check(sum.goal !== null && sum.chapter.title === 'Free play' && sum.chaptersDone.length === 0 && sum.chapter.objectives.length === 1, `${seed}: summary shows the goal`);
    if (goal.kind === 'target') {
      const reached = seriesPoints(s).some(p => p.worth >= goal.worth) || netWorth(s, 'player') >= goal.worth;
      if (st.met) {
        check(s.chapter.wonDay !== null && s.ledger.highlights.some(c => c.day === s.chapter.wonDay && /goal is met/.test(c.text)), `${seed}: the day the target was reached is chronicled`);
        const p = seriesPoints(s).filter(x => x.day < s.chapter.wonDay! - 3);
        check(p.every(x => x.worth < goal.worth), `${seed}: met the first time it was reached`);
      } else check(!reached || quick, `${seed}: the target was never reached`);
    }
    if (!quick) {
      check(s.status === 'ended' && s.endReason === 'time' && s.day === END_DAY, `${seed}: free game ends by time (${s.endReason})`);
      if (goal.kind === 'richest') check(st.met === (r.place === 1) && s.ledger.highlights.some(c => c.day === END_DAY && /goal is/.test(c.text)), `${seed}: richest is settled on the last day (place ${r.place}, met ${st.met})`);
      check(netWorth(s, 'player') > 100000, `${seed}: the house grew`);
    } else check(s.status === 'active', `${seed}: free game alive in 1465`);
    console.log(`     ${seed}: ${quick ? `${yearOf(s.day)}, ` : ''}goal ${st.met ? `met${st.metDay !== null ? ` in ${yearOf(st.metDay)}` : ''}` : 'not met'}, place ${r.place}, worth ${netWorth(s, 'player').toLocaleString('en-GB')}, ${s.variety?.fired ?? 0} varied events, ${Date.now() - t0} ms`);
  }
  // Bankruptcy still ends free play, and the goal is not met.
  let b = freshMode('free', 'free-broke', 'factor', { kind: 'target', worth: 250000 });
  b.houses.player.debt = 1e6;
  for (let i = 0; i < 20 && b.status === 'active'; i++) b = processAction(b, { type: 'ADVANCE', days: 10 });
  check(b.status === 'ended' && b.endReason === 'bankrupt' && goalStatus(b)!.failed && !finalReport(b).won, 'free play: bankruptcy ends it, goal failed');
  // A target met by a gift: won that day, plays on, and is chronicled once.
  let w = freshMode('free', 'free-gift', 'factor', { kind: 'target', worth: 250000 });
  w.houses.player.cash = 300000;
  w = processAction(w, { type: 'ADVANCE', days: 4 });
  check(w.chapter.won && w.status === 'active' && w.chapter.wonDay === 3, `free play: a target is met on the day (${w.chapter.wonDay})`);
  w = processAction(w, { type: 'ADVANCE', days: 30 });
  check(w.chronicle.filter(c => /goal is met/.test(c.text)).length === 1 && w.chapter.wonDay === 3, 'and only once');
});

section('modes: replay, save round trip and migration', () => {
  const replay = (mode: GameMode, goal: FreeGoal | null, stopAt: number, roundTripAt: number | null) => {
    let s = freshMode(mode, `replay-${mode}`, 'factor', goal);
    const bot = forMode(mode, botTurn);
    const log = { tried: 0, accepted: 0 };
    while (s.status === 'active' && s.day < stopAt) {
      s = bot(s, log);
      if (s.chapter.pendingCard !== null) s = processAction(s, { type: 'READ_CHAPTER' });
      s = processAction(s, { type: 'ADVANCE', days: 10 });
      if (roundTripAt !== null && s.day === roundTripAt) s = migrateState(JSON.parse(JSON.stringify(s))) as GameState;
    }
    return JSON.stringify(s);
  };
  const days = quick ? 365 * 4 : 365 * 9;
  for (const [mode, goal] of [['story', null], ['free', { kind: 'target', worth: 250000 }]] as [GameMode, FreeGoal | null][]) {
    const a = replay(mode, goal, days, null);
    check(a === replay(mode, goal, days, null), `${mode}: two runs of the same seed are byte-identical`);
    check(a === replay(mode, goal, days, 730), `${mode}: a game saved and reloaded mid-way carries on identically`);
    let x = freshMode(mode, 'steps', 'factor', goal);
    let y = freshMode(mode, 'steps', 'factor', goal);
    for (let i = 0; i < 200; i++) x = processAction(x, { type: 'ADVANCE', days: 1 });
    for (let i = 0; i < 20; i++) y = processAction(y, { type: 'ADVANCE', days: 10 });
    check(JSON.stringify(x) === JSON.stringify(y), `${mode}: ADVANCE 1 x200 equals ADVANCE 10 x20`);
    check(JSON.stringify(freshMode(mode, 'clean', 'factor', goal)) === JSON.stringify(freshMode(mode, 'clean', 'factor', goal)), `${mode}: newGame is pure`);
    const s0 = freshMode(mode, 'mut', 'factor', goal);
    const copy = JSON.stringify(s0);
    processAction(s0, { type: 'ADVANCE', days: 30 });
    processAction(s0, { type: 'BORROW', amount: 500 });
    check(JSON.stringify(s0) === copy, `${mode}: processAction never mutates its input`);
    const kb = Math.round(JSON.stringify(s0).length / 1024);
    check(kb < 60, `${mode}: a fresh save is ${kb} KB`);
  }
  // A save from before modes is classic, and plays on exactly as the original.
  let s = fresh('pre-mode');
  const log = { tried: 0, accepted: 0 };
  while (s.day < 365 * 2) {
    s = botTurn(s, log);
    s = processAction(s, { type: 'ADVANCE', days: 10 });
  }
  const old = JSON.parse(JSON.stringify(s));
  delete old.options.mode;
  delete old.options.goal;
  check(!isCurrentShape(old), 'a pre-mode save is not the current shape');
  const m = migrateState(old) as GameState;
  check(isCurrentShape(m) && m.options.mode === 'classic' && m.options.goal === null && m.story === undefined, 'a pre-mode save migrates to classic');
  check(JSON.stringify(m) === JSON.stringify(s), 'and is the classic game it was, field for field');
  check(old.options.mode === undefined, 'migration does not touch the save it was given');
  let a = s;
  let b = m;
  for (let i = 0; i < 40; i++) {
    a = processAction(botTurn(a, log), { type: 'ADVANCE', days: 10 });
    b = processAction(botTurn(b, log), { type: 'ADVANCE', days: 10 });
  }
  check(JSON.stringify(a) === JSON.stringify(b), 'a migrated pre-mode save plays on identically');
  // A story save that lost its open systems gets them back from its chapter; bad modes become classic.
  const st = freshMode('story', 'lost');
  beginChapter(st, 3);
  const lost = JSON.parse(JSON.stringify(st));
  delete lost.story;
  const back = migrateState(lost) as GameState;
  check(back.story && back.story.open.join() === systemsDueAt(3).join(), 'a story save without its open systems is rebuilt');
  const bogus = JSON.parse(JSON.stringify(fresh('bogus')));
  bogus.options.mode = 'arcade';
  bogus.options.goal = { kind: 'richest' };
  const fixed = migrateState(bogus) as GameState;
  check(fixed.options.mode === 'classic' && fixed.options.goal === null && isCurrentShape(fixed), 'an unknown mode becomes classic');
  const freeNoGoal = JSON.parse(JSON.stringify(freshMode('free', 'ng')));
  freeNoGoal.options.goal = null;
  check((migrateState(freeNoGoal) as GameState).options.goal?.kind === 'richest', 'a free save without a goal gets the preset one');
  const classicWithStory = JSON.parse(JSON.stringify(fresh('cws')));
  classicWithStory.story = { open: ['trade'] };
  check((migrateState(classicWithStory) as GameState).story === undefined, 'only story keeps story state');
});

// ---------------------------------------------------------------------------------------------
// Armies (src/sim/armies.ts): on in Story and Free play, off in Classic. Battles reported, stances and
// retreat, captains, ranks and records, sorties, escorts, patrols' hunts and the swift bonus.

/** A free play house without variety, Duke Charles's war on at Cologne, its company there and well found. */
function armyState(seed: string): { s: GameState; co: string; war: string } {
  const s = freshMode('free', seed, 'factor', { kind: 'richest' }, false);
  const war = startWar(s, CHAPTER_WARS[6], 0, 3000);
  const co = s.units.find(u => u.owner === 'player' && u.kind === 'company')!;
  co.troops = { lance: 60, crossbow: 60, handgun: 0, gun: 4 };
  co.at = 'cologne';
  s.houses.player.cash = 20000;
  s.contracts.push({
    id: 'cx', warId: war.id, employer: 'burgundy', enemy: 'swiss', city: 'cologne', kind: 'campaign', title: 'Test campaign at Cologne',
    minStrength: 100, pay: 30, bonus: 2000, needed: 15, progress: 0, expires: 400, arriveBy: 60, holder: null, unitId: null, status: 'open',
  });
  return { s, co: co.id, war: war.id };
}

function battleChecks(s: GameState, tag: string): void {
  const list = s.battles ?? [];
  check(list.length <= BATTLES_CAP, `${tag}: battles capped (${list.length})`);
  const ids = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    check(!ids.has(b.id), `${tag}: battle id ${b.id} repeated`);
    ids.add(b.id);
    if (i) check(list[i - 1].day >= b.day, `${tag}: battles newest first`);
    check(b.a.house === 'player', `${tag}: ${b.id} is the player's`);
    check(['won', 'lost', 'withdrew'].includes(b.result) && STANCE_IDS.includes(b.stance), `${tag}: ${b.id} result and stance`);
    check(b.odds > 0 && b.odds < 1 && Number.isFinite(b.odds), `${tag}: ${b.id} odds ${b.odds}`);
    for (const x of [b.a, b.b]) {
      check(Number.isInteger(x.men) && Number.isInteger(x.lost) && x.lost >= 0 && x.lost <= x.men && x.strength >= 0, `${tag}: ${b.id} side ${x.name} ${x.lost}/${x.men}`);
    }
    check(b.loot >= 0 && Number.isInteger(b.loot) && b.veterancy >= 0, `${tag}: ${b.id} loot and veterancy`);
    if (b.result !== 'won') check(b.loot === 0, `${tag}: ${b.id} plunder only from a win`);
    check(CITY[b.city] && (!b.road || (CITY[b.road[0]] && CITY[b.road[1]])), `${tag}: ${b.id} place`);
    const line = battleLine(b);
    check(line.length > 20 && !/undefined|NaN/.test(line), `${tag}: ${b.id} line ${line}`);
  }
  for (const c of s.chronicle) if (c.battle) check(/^b\d+$/.test(c.battle) && c.kind === 'contract', `${tag}: chronicle battle link ${c.battle}`);
  const newest = s.chronicle.find(c => c.battle);
  if (newest && list.length) check(list.some(b => b.id === newest.battle), `${tag}: the newest battle entry links to a report`);
  for (const u of s.units) {
    if (u.kind !== 'company') continue;
    if (u.record) check(Object.values(u.record).every(n => Number.isFinite(n) && n >= 0), `${tag}: ${u.id} record`);
    if (u.task.kind === 'escort') {
      const id = u.task.unitId;
      const train = s.units.find(x => x.id === id);
      check(train && u.at === train.at && u.from === train.from && u.to === train.to && u.progress === train.progress, `${tag}: ${u.id} rides with its train`);
    }
  }
}

section('armies: off in Classic, on in Story and Free play; captains, stances and refusals', () => {
  check(MODE_PRESETS.classic.armies === false && MODE_PRESETS.story.armies === true && MODE_PRESETS.free.armies === true, 'armies: off in classic, on in story and free play');
  // Classic carries none of it: no captain, stance, record or battles, in a fresh game or a whole one.
  const cl = fresh('armies-cl');
  check(cl.battles === undefined && cl.units.every(u => u.captain === undefined && u.stance === undefined && u.record === undefined), 'classic: no army state on a fresh game');
  for (const f of finals) {
    check(f.battles === undefined && f.units.every(u => !u.captain && !u.stance && !u.record && u.task.kind !== 'escort'), `classic: no army state after a whole game (${f.rngSeed})`);
    check(f.contracts.every(c => c.swiftBy === undefined && c.withdrawals === undefined), 'classic: no swift days or withdrawals');
  }
  const coCl = cl.units.find(u => u.owner === 'player' && u.kind === 'company')!;
  const muleCl = cl.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  for (const a of [{ type: 'STANCE', unitId: coCl.id, stance: 'aggressive' }, { type: 'ESCORT', unitId: coCl.id, trainId: muleCl.id }] as GameAction[]) {
    check(/Classic/.test(refusal(cl, a) ?? ''), `classic refuses ${a.type}: ${refusal(cl, a)}`);
    check(processAction(cl, a) === cl, `classic ${a.type} returns the same object`);
  }
  // Free play: Astorre leads the company from the first day, steady, with an empty record.
  const fr = freshMode('free', 'armies-fr');
  const astorre = fr.units.find(u => u.owner === 'player' && u.kind === 'company')!;
  check(astorre.captain?.name === 'Astorre' && astorre.captain.trait === 'bold' && astorre.stance === 'steady' && JSON.stringify(astorre.record) === JSON.stringify(emptyRecord()), 'free play: Astorre leads the company');
  // Three years on, every company of every house has a captain, and the rivals' companies good names.
  let g = fr;
  const log = { tried: 0, accepted: 0 };
  const bot = forMode('free', botTurn);
  while (g.day < 365 * 3 && g.status === 'active') { g = bot(g, log); g = processAction(g, { type: 'ADVANCE', days: 10 }); }
  const cos = g.units.filter(u => u.kind === 'company');
  check(cos.length >= 2 && cos.every(u => u.captain && TRAIT_IDS.includes(u.captain.trait) && u.captain.name.length > 2 && u.stance && u.record), `free play: every company has a captain (${cos.length})`);
  check(cos.filter(u => u.owner !== 'player').every(u => !/^(St|The)'s company$/.test(u.name)), `rivals' companies are named for their houses (${cos.map(u => u.name).join(', ')})`);
  battleChecks(g, 'free three years');
  // Story: Astorre comes back with his captain when arms open.
  const st = freshMode('story', 'armies-st');
  check(!st.units.some(u => u.owner === 'player' && u.kind === 'company'), 'story: no company at the start');
  const armsAt = unlockChapter('arms');
  for (let i = 1; i <= armsAt; i++) beginChapter(st, i);
  const back = st.units.find(u => u.owner === 'player' && u.kind === 'company');
  check(back && back.captain?.name === 'Astorre' && back.stance === 'steady', `story: Astorre returns with his company in chapter ${armsAt + 1}`);
  // Ranks: in order, chevrons rising, rankOf monotone.
  check(RANKS.length === 5 && RANKS.every((r, i) => !i || (r.from > RANKS[i - 1].from && r.chevrons === RANKS[i - 1].chevrons + 1)), 'ranks rise');
  let last = 0;
  for (let v = 0; v <= 1; v += 0.01) { const r = rankOf(v); check(r.from >= last && r.from <= v + 1e-9, `rank at ${v}`); last = r.from; }
  check(rankOf(0).name === 'Raw' && rankOf(1).name === 'Famed' && nextRank(1) === null && nextRank(0)?.name === 'Blooded', 'rank names');
  check(STANCE_IDS.every(id => STANCES[id].blurb.length > 30) && TRAIT_IDS.every(id => TRAITS[id].blurb.length > 15), 'stances and traits are described');

  // Refusals return the same object; legal orders change the state.
  const { s, co } = armyState('armies-orders');
  const mule = s.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
  const rival = s.units.find(u => u.owner !== 'player')!;
  const cog = makeUnit(s, 'player', 'cog', 'bruges', 'Test cog');
  const bad: GameAction[] = [
    { type: 'STANCE', unitId: co, stance: 'steady' },
    { type: 'STANCE', unitId: mule.id, stance: 'aggressive' },
    { type: 'STANCE', unitId: 'nope', stance: 'aggressive' },
    { type: 'STANCE', unitId: rival.id, stance: 'aggressive' },
    { type: 'STANCE', unitId: co, stance: 'reckless' as never },
    { type: 'ESCORT', unitId: co, trainId: mule.id },
    { type: 'ESCORT', unitId: co, trainId: null },
    { type: 'ESCORT', unitId: mule.id, trainId: mule.id },
    { type: 'ESCORT', unitId: co, trainId: rival.id },
    { type: 'ESCORT', unitId: co, trainId: cog.id },
    { type: 'ESCORT', unitId: co, trainId: 'nope' },
  ];
  for (const a of bad) {
    check(refusal(s, a), `armies: expected a refusal for ${JSON.stringify(a)}`);
    check(processAction(s, a) === s, `armies: refused ${JSON.stringify(a)} returns the same object`);
  }
  const copy = JSON.stringify(s);
  const s1 = processAction(s, { type: 'STANCE', unitId: co, stance: 'aggressive' });
  check(s1 !== s && unitById(s1, co)!.stance === 'aggressive', 'STANCE sets the stance');
  check(JSON.stringify(s) === copy, 'STANCE does not touch its input');
  const home = structuredClone(s);
  unitById(home, co)!.at = 'bruges';
  const e1 = processAction(home, { type: 'ESCORT', unitId: co, trainId: mule.id });
  check(e1 !== home && unitById(e1, co)!.task.kind === 'escort', 'ESCORT sets the company riding with the train');
  check(refusal(e1, { type: 'ESCORT', unitId: co, trainId: mule.id }) !== null && processAction(e1, { type: 'ESCORT', unitId: co, trainId: mule.id }) === e1, 'escorting the same train twice is refused');
  const e2 = processAction(e1, { type: 'ESCORT', unitId: co, trainId: null });
  check(e2 !== e1 && unitById(e2, co)!.task.kind === 'none', 'ESCORT null ends it');
  const e3 = processAction(e1, { type: 'MOVE', unitId: co, to: 'cologne' });
  check(e3 !== e1 && unitById(e3, co)!.task.kind === 'none', 'a company sent elsewhere stops escorting');
  const e4 = processAction(e1, { type: 'PATROL', unitId: co, on: true });
  check(unitById(e4, co)!.task.kind === 'patrol', 'a company set to patrol stops escorting');
  // A second company may not escort a train that has one.
  const two = structuredClone(e1);
  const other = makeUnit(two, 'player', 'company', 'bruges', 'The second company');
  other.troops.lance = 10;
  const twice = refusal(two, { type: 'ESCORT', unitId: other.id, trainId: mule.id });
  check(twice && processAction(two, { type: 'ESCORT', unitId: other.id, trainId: mule.id }) === two, `one escort to a train (${twice})`);
  // Under contract a company does not escort, but may change its stance.
  const taken = processAction(s, { type: 'TAKE_CONTRACT', contractId: 'cx', unitId: co });
  check(taken !== s, 'the test contract can be taken');
  const takenHome = structuredClone(taken);
  unitById(takenHome, co)!.at = 'bruges';
  check(refusal(takenHome, { type: 'ESCORT', unitId: co, trainId: mule.id }), 'a company under contract does not escort');
  check(processAction(taken, { type: 'STANCE', unitId: co, stance: 'defensive' }) !== taken, 'a company under contract may change its stance');
  // A new company raised in an armies game has its captain from the day it is raised.
  const raised = processAction(s, { type: 'RECRUIT', city: 'milan', troop: 'lance', qty: 10 });
  const fresh2 = raised.units.find(u => u.kind === 'company' && !s.units.some(x => x.id === u.id));
  check(fresh2 && fresh2.captain && fresh2.captain.name !== 'Astorre' && fresh2.stance === 'steady', 'a raised company has its captain');
  check(fresh2 && raised.chronicle[0].text.includes(`Captain ${fresh2.captain?.name}`), 'and the chronicle names him');
});

section('armies: campaigns are fought as battles; stance, retreat and the swift bonus', () => {
  // Steady, a fair fight: battles, progress, records and reports agree.
  let won = 0, lost = 0, withdrew = 0, swiftSeen = 0, finished = 0;
  for (let i = 0; i < 8; i++) {
    const { s: s0, co } = armyState(`camp${i}`);
    let s = processAction(s0, { type: 'TAKE_CONTRACT', contractId: 'cx', unitId: co });
    const c0 = s.contracts.find(c => c.id === 'cx')!;
    check(c0.swiftBy !== undefined && c0.swiftBy === s.day + swiftDays(c0), `camp${i}: swift day set at taking (${c0.swiftBy})`);
    const cash0 = s.houses.player.cash;
    for (let d = 0; d < 300 && s.contracts.find(c => c.id === 'cx')!.status === 'taken'; d++) {
      const before = s.contracts.find(c => c.id === 'cx')!.progress;
      const nb = s.battles?.length ?? 0;
      s = processAction(s, { type: 'ADVANCE', days: 1 });
      const c = s.contracts.find(x => x.id === 'cx')!;
      const b = s.battles?.[0];
      const fought = (s.battles?.length ?? 0) > nb || (nb === BATTLES_CAP && b?.day === s.day);
      if (fought && b && b.day === s.day && b.kind === 'engagement') {
        if (b.result === 'won') check(c.progress === before + BATTLE_WORTH || c.status === 'done', `camp${i}: a battle won counts ${BATTLE_WORTH} (${before} to ${c.progress})`);
        else check(c.progress === before, `camp${i}: a battle lost or declined counts nothing`);
        won += b.result === 'won' ? 1 : 0; lost += b.result === 'lost' ? 1 : 0; withdrew += b.result === 'withdrew' ? 1 : 0;
      } else if (c.status === 'taken') check(c.progress === before, `camp${i}: no battle, no progress (${before} to ${c.progress})`);
      battleChecks(s, `camp${i} day ${s.day}`);
      invariants(s, `camp${i}`);
    }
    const c = s.contracts.find(x => x.id === 'cx')!;
    const u = unitById(s, co)!;
    if (c.status === 'done') {
      finished++;
      if (s.chronicle.some(e => /two fifths more/.test(e.text))) swiftSeen++;
      check(u.record!.contracts === 1, `camp${i}: the record counts the condotta`);
      check(s.houses.player.cash > cash0, `camp${i}: the campaign paid`);
    }
    const mine = (s.battles ?? []).filter(b => b.unitId === co).length;
    check(mine === BATTLES_CAP || u.record!.won + u.record!.lost + u.record!.withdrawn === mine, `camp${i}: the record counts every battle`);
  }
  check(won > 10 && lost >= 1 && finished >= 6, `steady campaigns: ${won} won, ${lost} lost, ${withdrew} declined, ${finished} of 8 finished`);
  console.log(`     steady: ${won} won, ${lost} lost, ${withdrew} declined, ${finished} of 8 finished, ${swiftSeen} swiftly`);

  // Against a hopeless enemy: defensive declines and the employer ends it after three; aggressive fights.
  const hopeless = (stance: Stance) => {
    const { s: s0, co, war } = armyState(`hopeless-${stance}`);
    s0.wars.find(w => w.id === war)!.strength *= 12;
    let s = processAction(s0, { type: 'TAKE_CONTRACT', contractId: 'cx', unitId: co });
    if (stance !== 'steady') s = processAction(s, { type: 'STANCE', unitId: co, stance });
    for (let d = 0; d < 400 && s.contracts.find(c => c.id === 'cx')!.status === 'taken'; d++) s = processAction(s, { type: 'ADVANCE', days: 1 });
    battleChecks(s, `hopeless ${stance}`);
    return { s, u: unitById(s, co), c: s.contracts.find(c => c.id === 'cx')!, start: strength(unitById(s0, co)!) };
  };
  const def = hopeless('defensive');
  const declined = (def.s.battles ?? []).filter(b => b.result === 'withdrew');
  check(def.c.status === 'failed' && declined.length === WITHDRAW_LIMIT && (def.s.battles ?? []).every(b => b.result === 'withdrew'), `defensive against a hopeless enemy declines ${WITHDRAW_LIMIT} times and the contract ends (${def.c.status}, ${declined.length})`);
  check(def.u && strength(def.u) > 0.9 * def.start, `defensive: the company keeps its men (${def.u ? Math.round(strength(def.u)) : 0} of ${Math.round(def.start)})`);
  const agg = hopeless('aggressive');
  const aggB = agg.s.battles ?? [];
  check(aggB.length > 0 && aggB.every(b => b.result !== 'withdrew') && aggB.some(b => b.result === 'lost'), 'aggressive never declines');
  check(agg.c.status === 'failed' && (!agg.u || strength(agg.u) < 0.75 * agg.start), `aggressive against a hopeless enemy is cut to pieces (${agg.u ? Math.round(strength(agg.u)) : 0} of ${Math.round(agg.start)})`);
  // The swift bonus: two fifths more by the day, the plain bonus after it, and never in Classic.
  const { s: sw } = armyState('swift');
  const cx = sw.contracts.find(c => c.id === 'cx')!;
  cx.swiftBy = sw.day + 5;
  check(swiftBonus(sw, cx).bonus === Math.round(cx.bonus * SWIFT_BONUS) && swiftBonus(sw, cx).swift, 'swift: the bonus and two fifths');
  cx.swiftBy = sw.day - 1;
  check(swiftBonus(sw, cx).bonus === cx.bonus && !swiftBonus(sw, cx).swift, 'too late: the plain bonus');
  const clc = fresh('swift-cl');
  const c0 = clc.contracts[0];
  c0.swiftBy = 99999;
  check(swiftBonus(clc, c0).bonus === c0.bonus && !swiftBonus(clc, c0).swift, 'classic: never a swift bonus');
});

section('armies: clashes between companies, sorties on garrisons', () => {
  // A rival's company in the enemy's pay at Cologne: the two fight, and a rout is a battle won.
  let clashes = 0, routs = 0, fellBack = 0;
  for (let i = 0; i < 10; i++) {
    const { s: s0, co, war } = armyState(`clash${i}`);
    let s = processAction(s0, { type: 'TAKE_CONTRACT', contractId: 'cx', unitId: co });
    if (i % 2) s = processAction(s, { type: 'STANCE', unitId: co, stance: 'aggressive' });
    s = structuredClone(s);
    const rv = Object.keys(s.houses).find(h => h !== 'player')!;
    const r = makeUnit(s, rv as never, 'company', 'cologne', 'A rival company');
    r.troops = { lance: 30 + i * 6, crossbow: 40, handgun: 0, gun: 2 };
    s.contracts.push({
      id: 'cy', warId: war, employer: 'swiss', enemy: 'burgundy', city: 'cologne', kind: 'campaign', title: 'Rival', minStrength: 50, pay: 20,
      bonus: 1000, needed: 30, progress: 0, expires: 400, arriveBy: 400, holder: rv as never, unitId: r.id, status: 'taken',
    });
    r.task = { kind: 'contract', contractId: 'cy' };
    const won0 = s.houses.player.stats.battlesWon;
    for (let d = 0; d < 60 && s.contracts.find(c => c.id === 'cy')!.status === 'taken' && s.contracts.find(c => c.id === 'cx')!.status === 'taken'; d++) {
      s = processAction(s, { type: 'ADVANCE', days: 1 });
    }
    battleChecks(s, `clash${i}`);
    const cl = (s.battles ?? []).filter(b => b.kind === 'clash');
    clashes += cl.length;
    fellBack += cl.filter(b => b.result === 'withdrew' || b.note).length;
    check(cl.every(b => b.b.house === rv && b.a.house === 'player'), `clash${i}: the player's company is side a, the rival's side b`);
    if (s.contracts.find(c => c.id === 'cy')!.status === 'failed') {
      routs++;
      check(s.houses.player.stats.battlesWon === won0 + 1, `clash${i}: a rout counts a battle won`);
    }
  }
  check(clashes >= 10, `clashes: ${clashes}, routs ${routs}`);
  console.log(`     clashes: ${clashes}, routs ${routs}, with a note ${fellBack}`);

  // Garrisons: Burgundy's winter quarters at Bruges; now and then a sortie, a defeat costing days.
  let sorties = 0, lostSorties = 0;
  for (let i = 0; i < 12; i++) {
    let s = freshMode('free', `sortie${i}`, 'factor', { kind: 'richest' }, false);
    const co = s.units.find(u => u.owner === 'player' && u.kind === 'company')!.id;
    s = processAction(s, { type: 'TAKE_CONTRACT', contractId: 'c0', unitId: co });
    check(s.contracts.find(c => c.id === 'c0')!.status === 'taken', `sortie${i}: winter quarters taken`);
    if (i % 3 === 0) s = processAction(s, { type: 'STANCE', unitId: co, stance: 'defensive' });
    for (let d = 0; d < 120 && s.contracts.find(c => c.id === 'c0')!.status === 'taken'; d++) {
      const before = s.contracts.find(c => c.id === 'c0')!.progress;
      const nb = s.battles?.length ?? 0;
      s = processAction(s, { type: 'ADVANCE', days: 1 });
      const c = s.contracts.find(x => x.id === 'c0')!;
      if ((s.battles?.length ?? 0) > nb && s.battles![0].kind === 'sortie') {
        sorties++;
        const b = s.battles![0];
        check(b.result !== 'withdrew', 'a garrison does not fall back');
        if (b.result === 'lost') {
          lostSorties++;
          if (c.status === 'taken') check(c.progress < before + 1, `sortie${i}: a lost sortie costs days (${before} to ${c.progress})`);
        }
      }
    }
    battleChecks(s, `sortie${i}`);
  }
  check(sorties >= 6, `sorties: ${sorties} in twelve garrisons (${lostSorties} lost)`);
  console.log(`     sorties: ${sorties} in twelve winter quarters, ${lostSorties} lost`);
});

section('armies: escorts and patrols answer the brigands', () => {
  // A train on a road made murderous, with and without an escort.
  const run = (escort: boolean, seed: string) => {
    const { s: s0, co } = armyState(seed);
    const mule = s0.units.find(u => u.owner === 'player' && u.kind === 'mule')!;
    unitById(s0, co)!.at = 'bruges';
    mule.at = 'bruges';
    mule.cargo = { cloth: 20 };
    for (const e of edgesFrom('bruges')) s0.routeDanger[routeKey('bruges', e.to)] = { add: 3, until: 5000 };
    let s = s0;
    if (escort) s = processAction(s, { type: 'ESCORT', unitId: co, trainId: mule.id });
    check(!escort || unitById(s, co)!.task.kind === 'escort', `${seed}: the escort set out`);
    s = processAction(s, { type: 'SET_ROUTE', unitId: mule.id, route: { next: 0, stops: [
      { city: 'cologne', buy: [], sell: [], load: [], unload: [] },
      { city: 'bruges', buy: [], sell: [], load: [], unload: [] },
    ] } });
    for (let d = 0; d < 60; d++) {
      s = processAction(s, { type: 'ADVANCE', days: 1 });
      battleChecks(s, `${seed} day ${s.day}`);
      invariants(s, seed);
    }
    return { s, mule: unitById(s, mule.id), co: unitById(s, co) };
  };
  let fightsAll = 0;
  for (let i = 0; i < 4; i++) {
    const e = run(true, `escort${i}`);
    const fights = (e.s.battles ?? []).filter(b => b.kind === 'escort');
    fightsAll += fights.length;
    check(fights.length >= 1, `escort${i}: brigands fall on the escorted train (${fights.length})`);
    check(fights.every(b => b.road && b.b.house === null), `escort${i}: fought on the road, against brigands`);
    check(e.co!.record!.brigands === fights.filter(b => b.result === 'won').length || fights.length === BATTLES_CAP, `escort${i}: the record counts bands beaten`);
    const alone = run(false, `escort${i}`);
    check(!(alone.s.battles ?? []).length, `escort${i}: alone, no battle is reported`);
  }
  check(fightsAll >= 8, `escorts fought ${fightsAll} times`);
  // A train sold from under its escort leaves the company waiting.
  const { s: so, co: soCo } = armyState('escort-sold');
  unitById(so, soCo)!.at = 'bruges';
  const muleId = so.units.find(u => u.owner === 'player' && u.kind === 'mule')!.id;
  let sold = processAction(so, { type: 'ESCORT', unitId: soCo, trainId: muleId });
  sold = processAction(sold, { type: 'DISBAND', unitId: muleId });
  sold = processAction(sold, { type: 'ADVANCE', days: 1 });
  check(unitById(sold, soCo)!.task.kind === 'none' && unitById(sold, soCo)!.at === 'bruges', 'an escort without a train waits where it is');

  // Patrols hunt the worst band on the roads out of their city: a bounty, and the road quieter.
  let hunts = 0, quieter = 0;
  for (let i = 0; i < 6; i++) {
    const { s: s0, co } = armyState(`hunt${i}`);
    unitById(s0, co)!.at = 'milan';
    let s = processAction(s0, { type: 'PATROL', unitId: co, on: true });
    check(unitById(s, co)!.task.kind === 'patrol', `hunt${i}: on patrol`);
    for (let d = 0; d < 200; d++) {
      const nb = s.battles?.length ?? 0;
      s = processAction(s, { type: 'ADVANCE', days: 1 });
      const b = s.battles?.[0];
      if ((s.battles?.length ?? 0) > nb && b?.kind === 'hunt' && b.result === 'won') {
        const extra = s.routeDanger[routeKey(b.road![0], b.road![1])];
        if (!extra || extra.add < 0) quieter++;
        check(!extra || (extra.add < 0 && extra.until === s.day + 90), `hunt${i}: the road beaten is quieter for ninety days`);
      }
    }
    battleChecks(s, `hunt${i}`);
    const hs = (s.battles ?? []).filter(b => b.kind === 'hunt');
    hunts += hs.length;
    for (const b of hs) check(b.road && b.road[0] === 'milan' && (b.result !== 'won' || b.loot > 0), `hunt${i}: from Milan, a bounty when won`);
  }
  check(hunts >= 6 && quieter >= 1, `patrols hunt: ${hunts} hunts, ${quieter} roads quieter`);
  console.log(`     escorts fought ${fightsAll}; patrols: ${hunts} hunts from Milan, ${quieter} roads quieter`);
});

section('armies: replay, round trip, and a whole Story game\'s battles', () => {
  const play = (roundTripAt: number | null) => {
    const { s: s0, co } = armyState('army-replay');
    let s = processAction(s0, { type: 'TAKE_CONTRACT', contractId: 'cx', unitId: co });
    while (s.day < 400) {
      if (s.day === 30) s = processAction(s, { type: 'STANCE', unitId: co, stance: 'aggressive' });
      if (s.day === 90) s = processAction(s, { type: 'STANCE', unitId: co, stance: 'defensive' });
      const u = unitById(s, co);
      if (u && u.task.kind === 'none' && u.at && u.at !== 'bruges') s = processAction(s, { type: 'MOVE', unitId: co, to: 'bruges' });
      if (u && u.task.kind === 'none' && u.at === 'bruges') {
        const m = s.units.find(x => x.owner === 'player' && x.kind === 'mule' && x.at === 'bruges');
        if (m) s = processAction(s, { type: 'ESCORT', unitId: co, trainId: m.id });
      }
      s = processAction(s, { type: 'ADVANCE', days: 5 });
      if (roundTripAt !== null && s.day === roundTripAt) s = migrateState(JSON.parse(JSON.stringify(s))) as GameState;
    }
    return JSON.stringify(s);
  };
  const a = play(null);
  check(a === play(null), 'armies: two runs with stances and escorts are byte-identical');
  check(a === play(150), 'armies: a game saved and reloaded mid-way carries on identically');
  check((JSON.parse(a) as GameState).battles!.length > 0, 'armies: the replayed game has battles');
  // A whole Story game by the captain: battles of several kinds, all well formed, the save in bounds.
  const bot = forMode('story', captainBot);
  let s = freshMode('story', 'army-story');
  const log = { tried: 0, accepted: 0 };
  const kinds = new Set<string>();
  while (s.status === 'active' && s.day < (quick ? dayOf(1478, 1) : END_DAY)) {
    s = bot(s, log);
    if (s.chapter.pendingCard !== null) s = processAction(s, { type: 'READ_CHAPTER' });
    s = processAction(s, { type: 'ADVANCE', days: 10 });
    for (const b of s.battles ?? []) kinds.add(b.kind);
    if (s.day % 100 === 0) { battleChecks(s, `army-story ${yearOf(s.day)}`); invariants(s, 'army-story'); }
  }
  battleChecks(s, 'army-story end');
  check(kinds.has('engagement') && kinds.size >= 2, `a Story game by the captain fights battles of several kinds (${[...kinds].join(', ')})`);
  check(JSON.stringify(s).length < 512 * 1024, 'the save with its battles is under 512 KB');
  console.log(`     army-story: to ${yearOf(s.day)}, chapter ${s.chapter.index + 1}${s.chapter.won ? ' (won)' : ''}, battles of kinds ${[...kinds].join(', ')}`);
});

// Online (src/sim/online.ts): people in rival houses' seats, from scripts/drive-online.ts.
for (const [name, fn] of onlineSections) section(name, () => fn(check));

console.log(`\n${assertions.toLocaleString('en-GB')} assertions, ${failures} failed`);
if (failures) process.exit(1);
