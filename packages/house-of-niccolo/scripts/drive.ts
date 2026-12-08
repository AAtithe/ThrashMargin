/**
 * The House of Niccolò's harness. Plays whole games with the scripted player (scripts/bot.ts) and
 * checks, as it goes:
 *   - purity: no Math.random, Date or performance clocks anywhere under src/sim/;
 *   - refusals: every refused action returns the very same state object;
 *   - invariants every ten days: no NaN, units where they say they are, holds within capacity,
 *     stocks never negative, contracts and their companies agree, the save under 512 KB;
 *   - replay: the same seed and the same orders give a byte-identical game, and a game saved to JSON
 *     and reloaded mid-way carries on exactly as the one that was not;
 *   - progress: the scripted player wins every chapter by 1484 without going bankrupt.
 *
 * Usage: npm run drive [-- --seeds 8] [-- --quick]
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { processAction, refusal } from '../src/sim/actions';
import { CITY, END_DAY, GOOD, UNIT, yearOf } from '../src/sim/content';
import { findPath } from '../src/sim/map';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import type { GameAction, GameState } from '../src/sim/types';
import { cargoTotal, netWorth, warehouseCap } from '../src/sim/world';
import { botTurn } from './bot';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const seedArg = args.indexOf('--seeds');
const SEEDS = seedArg >= 0 ? Number(args[seedArg + 1]) : quick ? 2 : 4;

let assertions = 0;
let failures = 0;
function check(ok: unknown, what: string): void {
  assertions++;
  if (!ok) {
    failures++;
    if (failures <= 40) console.error(`  FAIL ${what}`);
  }
}

function section(name: string, f: () => void): void {
  const t0 = Date.now();
  const before = failures;
  f();
  console.log(`${failures === before ? 'ok  ' : 'FAIL'} ${name} (${Date.now() - t0} ms)`);
}

// ---------------------------------------------------------------------------------------------

section('purity: no clocks or dice outside rng.ts', () => {
  const dir = join(here, '../src/sim');
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.ts')) continue;
    const src = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    check(!/Math\.random/.test(src), `${f} uses Math.random`);
    check(!/\bDate\b/.test(src), `${f} reads Date`);
    check(!/performance\.now/.test(src), `${f} reads performance.now`);
  }
});

function fresh(seed = 'harness', difficulty: GameState['difficulty'] = 'factor'): GameState {
  return createInitialState('g', 'Claes', { seed, createdAt: 0, difficulty });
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
}

/** One whole game: the bot gives its orders every ten days, and the clock runs between. */
function playGame(seed: string, difficulty: GameState['difficulty'], everyDays = 10, checkEvery = true): GameState {
  let s = fresh(seed, difficulty);
  const log = { tried: 0, accepted: 0 };
  while (s.status === 'active') {
    s = botTurn(s, log);
    if (s.chapter.pendingCard !== null) s = processAction(s, { type: 'READ_CHAPTER' });
    s = processAction(s, { type: 'ADVANCE', days: everyDays });
    if (checkEvery) invariants(s, `${seed} ${yearOf(s.day)}`);
  }
  return s;
}

const results: { seed: string; won: boolean; year: number; worth: number; ms: number; reason: string | null; chapter: number }[] = [];

section(`whole games with the scripted player (${SEEDS} seeds)`, () => {
  for (let i = 1; i <= SEEDS; i++) {
    const seed = `s${i}`;
    const t0 = Date.now();
    const state = playGame(seed, 'factor');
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

console.log(`\n${assertions.toLocaleString('en-GB')} assertions, ${failures} failed`);
if (failures) process.exit(1);
