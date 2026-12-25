/**
 * The harness for Rise of The Bird and The Bastard: `npm run drive:bird` (in npm run check).
 *   -- --deep      200 seeds for the long games rather than 14 (about four minutes; `--part 1/4` to `4/4` side by side)
 *   -- --seeds N   as many as you like
 *
 * What it holds: every dale can be played; the rules use no clock, dice or fractions; every order has a
 * refusal that returns the same object and a legal case that leaves its input alone; no load is ever made
 * or lost but by work or use, whatever is done to the roads; a game replays exactly, through a save as well;
 * and a dale that has stopped always says why.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { adjacent, around, step, within } from '../src/sim/lattice';
import { buildMap, mapFor, mapProblem, passable } from '../src/sim/maps';
import { findRoad, network, occupied, pathTicks } from '../src/sim/route';
import { busyHands, totalHands } from '../src/sim/logistics';
import { processAction, refusal, toolsFor, trackCost } from '../src/sim/orders';
import { createInitialState, isCurrentShape, migrateState, setupFrom } from '../src/sim/state';
import { TENURE_IDS, openingSilver } from '../src/sim/manor';
import { isWanted, lostIn } from '../src/sim/account';
import { households } from '../src/sim/tick';
import { bottlenecks, whyBuilding, whyRaise, whyRoad } from '../src/sim/why';
import { BUILDABLE, CHAPTER_END, DIFFICULTY, FIRST_BUILDINGS, FIRST_GOODS, FLAG_CAP, GOODS, MAX_LEVEL, PRESETS, RULES, SEASON, WARNED_AT, YEAR } from '../src/sim/rules';
import { roll } from '../src/sim/rng';
import type { Account, Building, GameAction, GameState, Kind, MapSize } from '../src/sim/types';
import { spotFor } from '../src/sim/suggest';
import { STEADY, botTurn, build, joinUp, playBot, type Plan } from './bot';
import { playGrow } from './grow';
import { fingerprint, goldenRun } from './golden';
import { landOf } from '../src/sim/growth';
import { packState } from '../src/sim/pack';

/** Whole games without growth, as they came out when D4 was finished (the third since D5 freed a two-season gridlock in it). Change them only on purpose (scripts/golden.ts). */
const GOLDEN = ['135f6e5b', '79e9d591', '15c4ee0a', '18e16efc'];

/** Dales the scripted player takes to honour, for the deep run. */
const HONOURS = ['q0', 'q1'];

let assertions = 0;
let failures = 0;
const said = new Set<string>();
function check(ok: unknown, what: string): void {
  assertions++;
  if (ok) return;
  failures++;
  if (!said.has(what) && said.size < 60) { said.add(what); console.log(`FAIL ${what}`); }
}
const args = process.argv.slice(2);
const deep = args.includes('--deep');
/** `--part k/n` plays every nth dale from the kth, so a deep run can use every core. */
const [part, parts] = (args.includes('--part') ? args[args.indexOf('--part') + 1] : '1/1').split('/').map(Number);
const seeds = args.includes('--seeds') ? Number(args[args.indexOf('--seeds') + 1]) : deep ? 200 : 14;
function section(name: string, fn: () => void): void {
  const t = Date.now();
  const before = assertions;
  fn();
  console.log(`${name.padEnd(46)} ${(assertions - before).toLocaleString('en-GB').padStart(9)} checks  ${((Date.now() - t) / 1000).toFixed(1)}s`);
}
const fresh = (seed?: string, setup: unknown = { mode: 'story', difficulty: 'gentle' }) => createInitialState('id', 'Dale', { seed, setup, createdAt: 1 });
function freeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); }
  return o;
}

/** Everything that must be true of any state, at any tick. */
function invariants(s: GameState, at: string): void {
  const m = landOf(s);
  const flags = new Map(s.flags.map(f => [f.id, f]));
  const buildings = new Map(s.buildings.map(b => [b.id, b]));
  for (const g of GOODS) {
    let n = 0;
    for (const f of s.flags) n += f.goods.filter(l => l.g === g).length;
    for (const r of s.roads) n += Number(r.c?.load?.g === g) + Number(r.c?.second?.g === g);
    for (const b of s.buildings) n += b.stock[g] + (b.pile?.[g] ?? 0) + b.out.filter(x => x === g).length;
    check(s.book[g].open + s.book[g].made + s.book[g].in - s.book[g].used - s.book[g].sold === n, `${at}: ${g} balances (opened ${s.book[g].open}, made ${s.book[g].made}, used ${s.book[g].used}, found ${n})`);
  }
  const p = s.purse;
  check(s.silver >= 0 && s.owed >= 0, `${at}: the strongbox is never below nothing`);
  check(s.silver === openingSilver(s) + p.rents + p.sales + p.fines - p.wages - p.tools - p.bought - p.tax, `${at}: the silver is what came in less what went out`);
  check(s.setup.manor || (s.silver === 0 && s.buildings.every(b => b.tenure === 'cottar')), `${at}: no silver and no tenures without a manor`);
  const ids = [...s.flags, ...s.roads, ...s.buildings].map(x => x.id);
  check(new Set(ids).size === ids.length && ids.every(i => i < s.nextId), `${at}: ids are unique`);
  const nodes = new Set<number>();
  for (const f of s.flags) {
    check(!nodes.has(f.node), `${at}: one thing to a node`);
    nodes.add(f.node);
    check(!around(m, f.node).some(n => s.flags.some(x => x.node === n)), `${at}: flags stand apart`);
  }
  for (const b of s.buildings) {
    check(!nodes.has(b.node), `${at}: a building has its node to itself`);
    nodes.add(b.node);
    check(flags.get(b.flag)?.node === step(m, b.node, 1), `${at}: a building's flag is at its door`);
    check(b.staff >= 0 && b.staff <= Math.max(1, RULES[b.kind].staff), `${at}: ${b.kind} has a right number of hands`);
    check(GOODS.every(g => b.stock[g] >= 0), `${at}: no stock below nought`);
    check(b.kind !== 'cottage' || (b.adults >= 0 && b.adults <= 3 * Math.max(1, b.homes) && b.homes <= b.level && (b.homes > 0) === (b.adults > 0) && b.health >= 0 && b.health <= 100 && b.heart >= 0 && b.heart <= 100), `${at}: a household is whole`);
    for (const n of b.fields) { check(!nodes.has(n), `${at}: a field has its node to itself`); nodes.add(n); }
  }
  for (const r of s.roads) {
    check(flags.get(r.a)?.node === r.path[0] && flags.get(r.b)?.node === r.path[r.path.length - 1], `${at}: a road runs flag to flag`);
    for (let i = 1; i < r.path.length; i++) check(adjacent(m, r.path[i - 1], r.path[i]) && passable(m, r.path[i]), `${at}: a road is walkable`);
    for (let i = 1; i < r.path.length - 1; i++) { check(!nodes.has(r.path[i]), `${at}: roads do not cross`); nodes.add(r.path[i]); }
    check(r.len === pathTicks(m, r.path, r.track), `${at}: a road is as long as it is`);
    if (r.c) check(r.c.i >= 0 && r.c.i < r.path.length && r.c.t1 >= s.tick, `${at}: a carrier is on his road`);
  }
  for (const w of s.walkers) check(w.t1 >= s.tick && w.i < w.path.length && (w.role === 'carrier' || buildings.has(w.to)), `${at}: everybody walking has somewhere to go`);
  // A carrier with a load on his back sees it delivered before he goes, even when his household has.
  const laden = s.roads.filter(r => r.c?.load || r.c?.second).length;
  check(s.setup.growth || (s.tier === 0 && s.ponies === 0 && s.buildings.every(b => b.level === 1 && !b.pile && RULES[b.kind].tier === undefined) && s.roads.every(r => !r.pony && !r.track)), `${at}: nothing grows where growth is off`);
  check(s.ponies >= 0 && s.roads.filter(r => r.pony).length <= s.ponies && s.buildings.every(b => b.level >= 1 && b.level <= MAX_LEVEL && b.mason >= 0 && b.mason <= 1), `${at}: ponies and levels are right`);
  check(busyHands(s) - laden <= totalHands(s) || s.tick % 10 !== 0 || s.status !== 'active', `${at}: no more jobs than hands (${busyHands(s)} of ${totalHands(s)})`);
  for (const f of s.flags) for (const l of f.goods) if (l.via !== undefined) check(s.setup.growth, `${at}: a load chooses its road only in a grown dale`);
  check(s.trees.length === m.w * m.h, `${at}: the woods cover the map`);
}

/** Postgres returns an object's keys in its own order: nothing may depend on it. */
const shuffle = (o: unknown): unknown => Array.isArray(o) ? o.map(shuffle) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort((p, q) => p.length - q.length || (p < q ? -1 : 1)).map(k => [k, shuffle((o as Record<string, unknown>)[k])])) : o;

/** A dale two years old given a tier and a full store, for trying out what growth allows. */
function wealthy(seed: string, tier: number): GameState {
  const s = structuredClone(playBot(fresh(seed, { ...PRESETS.long.setup, size: 'hamlet' }), 2 * YEAR));
  const hall = s.buildings[0];
  for (const g of GOODS) { hall.stock[g] += 60; s.book[g].open += 60; s.since.book[g].open += 60; }
  s.tier = tier;
  s.silver += 9000;
  s.purse.sales += 9000;
  return s;
}

/** Whole numbers only: a fraction anywhere is a difference waiting to happen between two browsers. */
function wholeNumbers(o: unknown, at: string): boolean {
  if (typeof o === 'number') return Number.isSafeInteger(o);
  if (Array.isArray(o)) return o.every((x, i) => wholeNumbers(x, `${at}[${i}]`));
  if (o && typeof o === 'object') return Object.entries(o).every(([k, v]) => { const ok = wholeNumbers(v, `${at}.${k}`); if (!ok) check(false, `fraction at ${at}.${k}`); return ok; });
  return true;
}

section('the source: no clock, no dice, no fractions', () => {
  const dir = path.join(__dirname, '../src/sim');
  for (const f of readdirSync(dir)) {
    const text = readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const [bad, re] of Object.entries({
      'Math.random': /Math\.random/, 'a clock': /\bDate\b|performance\.|setTimeout|setInterval/, 'the browser': /\bwindow\b|\bdocument\b|localStorage/,
      'module state': /^(let|var) /m, 'inexact maths': /Math\.(sin|cos|tan|exp|pow|log|atan|hypot|cbrt)|\*\*/,
    })) check(!re.test(text), `${f} uses ${bad}`);
  }
});

section('every preset states every rule', () => {
  const keys = Object.keys(PRESETS.story.setup).sort().join();
  for (const [id, p] of Object.entries(PRESETS)) {
    check(Object.keys(p.setup).sort().join() === keys, `${id} states every key`);
    check(JSON.stringify(setupFrom(p.setup)) === JSON.stringify(p.setup), `${id} is its own normal form`);
  }
  check(!PRESETS.plain.setup.pestilence && !PRESETS.plain.setup.weather && !PRESETS.plain.setup.manor && !PRESETS.plain.setup.growth && !PRESETS.story.setup.growth, 'plain has no pestilence, no bad years, no manor and no growth, and the story none');
  check(setupFrom({ mode: 'story', growth: true }).growth === false && setupFrom({ mode: 'plain', growth: true }).growth === true, 'the first chapter never begins with growth; plain may');
  check(setupFrom({ mode: 'story', manor: false }).manor === true && setupFrom({ mode: 'plain', manor: true }).manor === true, 'the story always has its manor; plain may be given one');
  for (const junk of [null, 7, 'x', [], { mode: 'x', size: '__proto__', difficulty: 9, pestilence: 'no', weather: 1, manor: 'x', extra: 1 }]) {
    const s = setupFrom(junk);
    check(Object.keys(s).sort().join() === keys && s.mode === 'story' && s.size === 'hamlet', 'junk settings fall back');
  }
  check(setupFrom({ mode: 'plain', pestilence: true }).pestilence === false, 'the pestilence cannot be asked for in plain play');
});

section('the ground: 200 seeds, and every size', () => {
  for (const [size, n] of [['hamlet', 200], ['dale', 40], ['wide', 25]] as [MapSize, number][]) for (let i = 0; i < n; i++) {
    const m = buildMap(`g${i}`, size);
    check(mapProblem(m) === null, `${size} g${i}: ${mapProblem(m)}`);
    check(m.height.every(h => Number.isInteger(h) && h >= 0 && h <= 60), `${size} g${i}: heights are whole`);
    if (i < 12) check(buildMap(`g${i}`, size).sum === m.sum, `${size} g${i}: the same ground every time`);
    // Without its fords the river cannot be crossed.
    const seen = new Set([m.hall]);
    const queue = [m.hall];
    for (let k = 0; k < queue.length; k++) for (const x of around(m, queue[k])) if (!seen.has(x) && m.ground[x] !== 'w') { seen.add(x); queue.push(x); }
    check(!queue.some(k => m.river[k % m.w] - Math.floor(k / m.w) < -2), `${size} g${i}: only the fords cross the river`);
    const flat = m.ground.filter((g, k) => (g === 'g' || g === 'm') && k >= 0).length / m.ground.length;
    check(flat < 0.45, `${size} g${i}: level ground is scarce (${flat.toFixed(2)})`);
  }
});

section('a new dale', () => {
  for (let i = 0; i < 60; i++) for (const d of i < 6 ? Object.keys(DIFFICULTY) : ['gentle']) {
    const s = fresh(`n${i}`, { mode: 'story', difficulty: d });
    invariants(s, `new n${i}`);
    check(households(s) === 6 && totalHands(s) === 15 && s.buildings.filter(b => b.kind === 'farm').length === 1, `n${i}: six households, fifteen hands and a farm`);
    const d0 = network(s).to(s.buildings[0].flag);
    check(s.buildings.every(b => d0.has(b.flag)), `n${i}: every door is joined to the hall`);
    for (const k of ['mill', 'woodcutter', 'peat', 'quarry', 'farm', 'cottage', 'fishery'] as const) check(spotFor(s, k, 20) >= 0, `n${i}: somewhere for a ${k}`);
  }
  check(wholeNumbers(fresh(), 'state'), 'whole numbers');
});

section('orders: a refusal and a legal case for each', () => {
  let s = playBot(fresh(), 3000);
  freeze(s);
  const same = (a: GameAction, what: string) => { check(processAction(s, a) === s, `refused: ${what}`); check((refusal(s, a) ?? '').length > 5, `says why: ${what}`); };
  const legal = (a: GameAction, what: string): GameState => {
    check(refusal(s, a) === null, `allowed: ${what} (${refusal(s, a)})`);
    const t = processAction(s, a);
    check(t !== s && t.orders === s.orders + (a.type === 'ADVANCE' ? 0 : 1), `done: ${what}`);
    invariants(t, what);
    return t;
  };
  const m = mapFor(s.seed, s.setup.size);
  const o = occupied(s);
  const hall = s.buildings[0];
  for (const t of [0, -1, 1.5, 99999, NaN]) same({ type: 'ADVANCE', ticks: t }, `advance ${t}`);
  legal({ type: 'ADVANCE', ticks: 10 }, 'advance');
  same({ type: 'PLACE', kind: 'hall', node: m.hall }, 'a second hall');
  same({ type: 'PLACE', kind: 'cottage', node: hall.node }, 'on top of the hall');
  same({ type: 'PLACE', kind: 'cottage', node: -4 }, 'off the map');
  same({ type: 'PLACE', kind: 'cottage', node: 2.5 }, 'half a node');
  same({ type: 'PLACE', kind: 'mill', node: within(m, m.hall, 14).find(n => m.ground[n] === 'f')! }, 'a mill on the fell');
  same({ type: 'PLACE', kind: 'gold' as never, node: 100 }, 'an unknown building');
  for (const k of BUILDABLE) if (!FIRST_BUILDINGS.includes(k)) same({ type: 'PLACE', kind: k, node: spotFor(s, 'cottage', 24) }, `${k} in the first chapter`);
  for (const k of FIRST_BUILDINGS) { const n = spotFor(s, k, 24); if (n >= 0) legal({ type: 'PLACE', kind: k, node: n }, `place ${k}`); }
  const open = within(m, m.hall, 12).find(n => refusal(s, { type: 'FLAG', node: n }) === null && !o.road.has(n))!;
  legal({ type: 'FLAG', node: open }, 'flag');
  same({ type: 'FLAG', node: s.flags[0].node }, 'a flag on a flag');
  same({ type: 'FLAG', node: around(m, s.flags[0].node)[3] }, 'a flag beside a flag');
  const long = s.roads.find(r => r.path.length >= 5);
  if (long) legal({ type: 'FLAG', node: long.path[2] }, 'a flag on a road');
  same({ type: 'ROAD', path: [] }, 'no road');
  same({ type: 'ROAD', path: [s.flags[0].node, s.flags[1].node, 3] }, 'a road that jumps');
  same({ type: 'ROAD', path: 'x' as never }, 'a road of words');
  const way = findRoad(m, o, open, n => o.flag.has(n))!;
  const laid = legal({ type: 'ROAD', path: way }, 'road');
  check(laid.roads.length >= s.roads.length + 1, 'the road is laid');
  same({ type: 'ROAD', path: [way[0], way[1], way[0]] }, 'a road that doubles back');
  same({ type: 'SPACE', road: -1 }, 'space no road');
  same({ type: 'REMOVE_ROAD', road: -1 }, 'take up no road');
  legal({ type: 'REMOVE_ROAD', road: s.roads[0].id }, 'take up a road');
  same({ type: 'REMOVE_FLAG', flag: hall.flag }, 'the hall’s flag');
  same({ type: 'REMOVE_FLAG', flag: -1 }, 'no flag');
  const mid = s.flags.find(f => refusal(s, { type: 'REMOVE_FLAG', flag: f.id }) === null);
  if (mid) legal({ type: 'REMOVE_FLAG', flag: mid.id }, 'lift a flag');
  same({ type: 'DEMOLISH', id: hall.id }, 'pull down the hall');
  same({ type: 'DEMOLISH', id: s.buildings.find(b => b.adults > 0)!.id }, 'pull down a home');
  same({ type: 'DEMOLISH', id: -1 }, 'pull down nothing');
  const works = s.buildings.find(b => b.up && RULES[b.kind].staff > 0)!;
  legal({ type: 'DEMOLISH', id: works.id }, 'pull down a workplace');
  legal({ type: 'WORK', id: works.id, on: false }, 'stop work');
  same({ type: 'WORK', id: works.id, on: true }, 'start what is working');
  same({ type: 'WORK', id: hall.id, on: false }, 'stop the hall');
  legal({ type: 'FIRST', id: works.id, first: true }, 'put first');
  same({ type: 'FIRST', id: works.id, first: false }, 'not first already');
  same({ type: 'CHOOSE', choice: 'shut' }, 'choose too soon');
  same({ type: 'CONTINUE' }, 'carry on mid-chapter');
  same({ type: 'NONSENSE' } as never, 'nonsense');
  // The manor's orders.
  const cot = s.buildings.find(b => b.adults > 0)!;
  legal({ type: 'TENURE', id: cot.id, tenure: 'customary' }, 'make him a tenant');
  same({ type: 'TENURE', id: cot.id, tenure: 'cottar' }, 'the tenure he has');
  same({ type: 'TENURE', id: cot.id, tenure: 'duke' as never }, 'no such tenure');
  same({ type: 'TENURE', id: hall.id, tenure: 'customary' }, 'a tenure for the hall');
  const held = processAction(s, { type: 'TENURE', id: cot.id, tenure: 'customary' });
  check(processAction(held, { type: 'TENURE', id: cot.id, tenure: 'cottar' }) === held, 'terms stand for a year');
  check(totalHands(held) === totalHands(s) - 1, 'a tenant keeps one hand for his own strip');
  legal({ type: 'TERMS', wage: 'good', rent: 'low' }, 'new terms');
  same({ type: 'TERMS', wage: 'custom', rent: 'custom' }, 'the terms there are');
  same({ type: 'TERMS', wage: 'constructor' as never, rent: 'custom' }, 'terms of nonsense');
  legal({ type: 'TRADE', good: 'fish', sell: 4, buy: 2 }, 'a standing order');
  for (const [sell, buy] of [[2, 5], [-2, 0], [1.5, 0], [100, 0], [3, -1]]) same({ type: 'TRADE', good: 'fish', sell, buy }, `trade ${sell}/${buy}`);
  same({ type: 'TRADE', good: 'gold' as never, sell: 1, buy: 0 }, 'trade in gold');
  const poor = freeze({ ...s, silver: 3 });
  const site = spotFor(s, 'sawpit', 24);
  check(processAction(poor, { type: 'PLACE', kind: 'sawpit', node: site }) === poor && /strongbox/.test(refusal(poor, { type: 'PLACE', kind: 'sawpit', node: site }) ?? ''), 'no silver, no saw');
  const plain = freeze(fresh('plain-orders', PRESETS.plain.setup));
  for (const a of [{ type: 'TENURE', id: 1, tenure: 'customary' }, { type: 'TERMS', wage: 'good', rent: 'low' }, { type: 'TRADE', good: 'fish', sell: 4, buy: 2 }] as GameAction[]) check(processAction(plain, a) === plain, `plain has no ${a.type}`);
  for (const a of [{ type: 'RAISE', id: works.id }, { type: 'CROP', id: s.buildings.find(b => b.kind === 'farm')!.id, crop: 'barley' }, { type: 'MAKE', id: works.id, make: 'arms' }, { type: 'TRACK', road: s.roads[0].id }] as GameAction[]) same(a, `${a.type} without growth`);
  // The choice holds the clock.
  s = processAction(playBot(fresh(), WARNED_AT - 50), { type: 'ADVANCE', ticks: 1200 });
  freeze(s);
  check(s.tick === WARNED_AT, `word comes on its day (${s.tick})`);
  same({ type: 'ADVANCE', ticks: 1 }, 'the clock while a choice waits');
  same({ type: 'PLACE', kind: 'cottage', node: 1 }, 'orders while a choice waits');
  same({ type: 'CHOOSE', choice: 'flee' as never }, 'a third choice');
  const openRoad = legal({ type: 'CHOOSE', choice: 'open' }, 'choose open');
  check(openRoad.buildings[0].stock.bread === s.buildings[0].stock.bread + 8, 'open: the packmen’s bread');
  legal({ type: 'CHOOSE', choice: 'shut' }, 'choose shut');
});

/** Random orders, legal and not, over a running dale. */
function monkey(seed: string, turns: number, from: GameState = fresh(seed)): GameState {
  let s = from;
  const m = mapFor(s.seed, s.setup.size);
  let r = { seed: 99 + seed.length * 7 + seed.charCodeAt(seed.length - 1), value: 0 };
  const die = (n: number) => { r = roll(r.seed, n); return r.value; };
  const near = within(m, m.hall, 15);
  for (let i = 0; i < turns; i++) {
    const pick = <T,>(a: readonly T[]) => a[die(a.length)];
    const k = die(s.setup.growth ? 19 : 15);
    const b = pick(s.buildings);
    const road = s.roads.length ? pick(s.roads).id : 0;
    const before = s;
    if (k === 15) s = processAction(s, { type: 'RAISE', id: b.id });
    else if (k === 16) s = processAction(s, { type: 'TRACK', road });
    else if (k === 17) s = processAction(s, b.kind === 'smithy' ? { type: 'MAKE', id: b.id, make: pick(['tools', 'arms'] as const) } : { type: 'CROP', id: b.id, crop: pick(['oats', 'barley'] as const) });
    else if (k === 18) s = build(s, pick(BUILDABLE.slice(11)), false);
    else if (k < 3) s = build(s, pick(BUILDABLE), die(2) === 1);
    else if (k === 3) s = processAction(s, { type: 'REMOVE_ROAD', road });
    else if (k === 4) s = processAction(s, { type: 'FLAG', node: pick(near) });
    else if (k === 5) s = processAction(s, { type: 'REMOVE_FLAG', flag: pick(s.flags).id });
    else if (k === 6) s = processAction(s, { type: 'DEMOLISH', id: b.id });
    else if (k === 7) s = processAction(s, { type: 'WORK', id: b.id, on: !b.on });
    else if (k === 8) s = processAction(s, { type: 'FIRST', id: b.id, first: !b.first });
    else if (k === 9) s = processAction(s, { type: 'SPACE', road });
    else if (k === 10) { const o = occupied(s); const p = findRoad(m, o, pick(s.flags).node, n => o.flag.has(n) || o.road.has(n)); if (p) s = processAction(s, { type: 'ROAD', path: p }); }
    else if (k === 11) s = processAction(s, { type: 'TENURE', id: b.id, tenure: pick(TENURE_IDS) });
    else if (k === 12) s = processAction(s, { type: 'TERMS', wage: pick(['none', 'custom', 'good'] as const), rent: pick(['low', 'custom', 'high'] as const) });
    else if (k === 13) s = processAction(s, { type: 'TRADE', good: pick(GOODS), sell: die(12) - 1, buy: die(6) });
    else if (s.chapter.stage === 'warned') s = processAction(s, { type: 'CHOOSE', choice: die(2) ? 'shut' : 'open' });
    if (s !== before && i % 3 === 0) invariants(s, `monkey ${seed} after order ${k}`);
    s = processAction(s, { type: 'ADVANCE', ticks: 1 + die(60) });
    invariants(s, `monkey ${seed}`);
  }
  return s;
}
section('anything done to the roads loses no load', () => {
  for (let i = 0; i < (deep ? 40 : 10); i++) check(wholeNumbers(monkey(`m${i}`, 160), 'state'), `m${i}: whole numbers`);
});

section('the first chapter plays as it always has', () => {
  // Rules added since D4 stand behind `growth`: whole games without it must come out the same. See scripts/golden.ts.
  goldenRun().forEach((h, i) => check(h === GOLDEN[i], `golden game ${i + 1}: ${h}, was ${GOLDEN[i]}`));
});

section('growth: what it opens, refuses and allows', () => {
  let s = freeze(wealthy('orders', 4));
  const same = (a: GameAction, what: string) => { check(processAction(s, a) === s, `refused: ${what}`); check((refusal(s, a) ?? '').length > 5, `says why: ${what}`); };
  const legal = (a: GameAction, what: string): GameState => {
    check(refusal(s, a) === null, `allowed: ${what} (${refusal(s, a)})`);
    const t = processAction(s, a);
    check(t !== s && t.orders === s.orders + 1, `done: ${what}`);
    invariants(t, what);
    return t;
  };
  const at = (kind: Kind, reach = 60) => spotFor(s, kind, reach);
  for (const k of BUILDABLE) { const n = at(k); check(n >= 0, `somewhere for a ${k}`); if (n >= 0) legal({ type: 'PLACE', kind: k, node: n }, `place ${k}`); }
  // Every kind there is can be raised in every dale: not all have crag, and once most could make no slate or iron.
  for (let i = 0; i < 25; i++) { const d = fresh(`site${i}`, { ...PRESETS.long.setup, size: (['hamlet', 'dale', 'wide'] as const)[i % 3] }); for (const k of BUILDABLE) check(spotFor(d, k, 70) >= 0, `site${i} ${d.setup.size}: somewhere for a ${k}`); }
  const low = freeze({ ...s, tier: 0 });
  for (const k of BUILDABLE) { const t = RULES[k].tier; if (t) check(/^That comes when/.test(refusal(low, { type: 'PLACE', kind: k, node: at(k) }) ?? ''), `${k} waits for its tier`); }
  const cot = s.buildings.find(b => b.kind === 'cottage' && b.adults > 0)!;
  const farm = s.buildings.find(b => b.kind === 'farm')!;
  const road = s.roads[0];
  same({ type: 'RAISE', id: -1 }, 'raise nothing');
  const begun = legal({ type: 'RAISE', id: cot.id }, 'raise a cottage');
  check(processAction(begun, { type: 'RAISE', id: cot.id }) === begun, 'raise it twice at once');
  check(processAction(low, { type: 'RAISE', id: cot.id }) === low, 'a hamlet raises nothing');
  same({ type: 'CROP', id: cot.id, crop: 'barley' }, 'barley in a cottage');
  same({ type: 'CROP', id: farm.id, crop: 'oats' }, 'the crop it has');
  same({ type: 'CROP', id: farm.id, crop: 'hemp' as never }, 'a crop there is not');
  same({ type: 'MAKE', id: farm.id, make: 'arms' }, 'arms from a farm');
  const laid = legal({ type: 'TRACK', road: road.id }, 'lay a track');
  const track = laid.roads.find(r => r.id === road.id)!;
  check(track.track && track.len < road.len && laid.book.stone.used === s.book.stone.used + trackCost(road), 'a track is quicker, and paid for in stone');
  check(processAction(laid, { type: 'TRACK', road: road.id }) === laid, 'a track on a track');
  check(processAction(low, { type: 'TRACK', road: road.id }) === low, 'a hamlet lays no track');
  same({ type: 'TRACK', road: -1 }, 'a track on nothing');
  const flagged = laid.roads.find(r => r.track && r.path.length >= 5);
  if (flagged) check(processAction(laid, { type: 'FLAG', node: flagged.path[2] }).roads.filter(r => r.track).length === 2, 'a track with a flag set in it is two tracks');

  // A bridge: placed on the bank, built, and then walked dry. Paths over it hold it up.
  let t: GameState = legal({ type: 'PLACE', kind: 'bridge', node: at('bridge') }, 'a bridge');
  const bridge = t.buildings[t.buildings.length - 1];
  t = joinUp(t, bridge.flag, false);
  for (let i = 0; i < 80 && !t.buildings.find(b => b.id === bridge.id)!.up; i++) t = processAction(t, { type: 'ADVANCE', ticks: 100 });
  const up = t.buildings.find(b => b.id === bridge.id)!;
  check(up.up && up.span.length > 0 && up.span.every(n => mapFor(t.seed, t.setup.size).ground[n] === 'w' && passable(landOf(t), n)), 'the bridge stands, and its water can be walked');
  const m = landOf(t);
  const dir = up.span[0] < up.node ? -m.w : m.w;
  const over = [up.span[0] - dir, ...up.span, up.span[up.span.length - 1] + dir];
  if (refusal(t, { type: 'ROAD', path: over }) === null) {
    const u = processAction(t, { type: 'ROAD', path: over });
    invariants(u, 'a path over the bridge');
    check(processAction(u, { type: 'DEMOLISH', id: bridge.id }) === u, 'a bridge in use stays up');
  }

  // Raising it: the pile fills, the masons come, and the cottage holds one more household.
  let r = begun;
  for (let i = 0; i < 60 && r.buildings.find(b => b.id === cot.id)!.level === 1; i++) { r = processAction(r, { type: 'ADVANCE', ticks: 50 }); invariants(r, 'raising'); }
  check(r.buildings.find(b => b.id === cot.id)!.level === 2, 'the cottage is raised');
  for (let i = 0; i < 60 && r.buildings.find(b => b.id === cot.id)!.homes < 2; i++) r = processAction(r, { type: 'ADVANCE', ticks: 100 });
  check(r.buildings.find(b => b.id === cot.id)!.homes === 2, 'and a second household takes it');
  // What a smith makes, the dale builds with.
  check(toolsFor(s, 'mill') === 0 && toolsFor(s, 'market') > 0, 'a dale with its own tools buys only the charter');
});

section('growth: anything done to the roads loses no load', () => {
  for (let i = 0; i < (deep ? 24 : 6); i++) check(wholeNumbers(monkey(`w${i}`, 160, wealthy(`w${i}`, 1 + (i % 4))), 'state'), `w${i}: whole numbers`);
});

section('replay, through a save, and in any steps', () => {
  const run = (reloadAt: number | null, chunk: number): string => {
    let s = fresh('replay');
    let t = 0;
    while (t < 5200) {
      if (t % 100 === 0) s = botTurn(s);
      if (reloadAt !== null && t === reloadAt) { s = JSON.parse(JSON.stringify(s)); check(isCurrentShape(s), 'a save is recognised'); }
      s = processAction(s, { type: 'ADVANCE', ticks: chunk });
      t += chunk;
    }
    return JSON.stringify(s);
  };
  const a = run(null, 50);
  check(a === run(null, 50), 'two runs are byte-identical');
  check(a === run(2650, 50), 'saved and reloaded with loads on backs, it carries on identically');
  check(a === run(null, 10), 'fifty ticks at once or ten at a time are the same');
  check(a === run(null, 1), 'and one at a time');
  const mid = playBot(fresh('keys'), 2500);
  const on = (s: GameState) => JSON.stringify(shuffle(playBot(s, 4200)));
  check(on(mid) === on(shuffle(mid) as GameState), 'a save whose keys come back in another order plays the same');
  for (const bad of [null, {}, { schema: 1 }, { schema: 2 }, { ...mid, mapSum: 1 }, { ...mid, trees: '1' }, { ...mid, setup: { ...mid.setup, size: 'vast' } }]) check(!isCurrentShape(bad), 'a broken save is refused');
});

/** The money and the stock of an account add up, and each opens where the last one closed. */
function audit(a: Account, before: Account | undefined, at: string): void {
  const p = a.purse;
  check(a.opened + p.rents + p.sales + p.fines - p.wages - p.tools - p.bought - p.tax === a.closed, `${at}: the ${a.year} account balances to the penny`);
  for (const l of a.stock) {
    check(l.had + l.made + l.in - l.used - l.sold === l.left && l.left >= 0, `${at}: ${l.good} balances in ${a.year}`);
    check(l.had >= 0 && l.made >= 0 && l.in >= 0 && l.used >= 0 && l.sold >= 0, `${at}: no ${l.good} line below nought in ${a.year}`);
    if (before) check((before.stock.find(x => x.good === l.good)?.left ?? 0) === l.had, `${at}: ${l.good} opens ${a.year} where ${before.year} closed`);
  }
  // Goods the dale has never seen have no line.
  if (before) check(before.closed === a.opened, `${at}: the silver opens ${a.year} where ${before.year} closed`);
  check(a.text.length > 20 && a.ask.length > 20 && a.ask.trim().endsWith('?') && !/undefined|NaN|null/.test(a.text + a.ask + a.since), `${at}: the reeve speaks sense in ${a.year}`);
  check(!/should|must|ought|build|set flags/i.test(a.ask), `${at}: the reeve asks, and never instructs`);
}

/**
 * The harness's own finding, by a different road: it reads the sentence each idle building shows the player, follows
 * "look at the mill" to the mill, and adds up the year. The reeve's comes from the state. They must agree.
 */
class Watcher {
  private lost = new Map<string, number>();
  look(s: GameState): void {
    for (const b of s.buildings) {
      const gives = RULES[b.kind].gives;
      if (!gives || !b.up || !b.on || !isWanted(s, gives)) continue;
      const c = this.read(s, b, 0);
      if (c) this.lost.set(c, (this.lost.get(c) ?? 0) + lostIn(b));
    }
  }
  private read(s: GameState, b: Building, depth: number): string | null {
    const w = whyBuilding(s, b);
    if (w.tone !== 'stuck' || depth > 4) return null;
    if (/every hand/.test(w.text)) return 'hands';
    if (/flag|carrier has|No path/.test(w.text)) return 'path';
    if (/left within reach|worked out|cannot be reached/.test(w.text)) return 'spent';
    if (/nothing in the dale makes|until the/.test(w.text)) return 'none';
    const m = /Look at the ([a-z ]+)\./.exec(w.text);
    if (!m) return null;
    for (const x of s.buildings) if (x.up && RULES[x.kind].name.toLowerCase() === m[1]) { const c = this.read(s, x, depth + 1); if (c) return c; }
    return 'more';
  }
  top(): [string, number][] { const t = [...this.lost].sort((p, q) => q[1] - p[1]); this.lost.clear(); return t; }
}

section('the Michaelmas account', () => {
  let agree = 0; let judged = 0; let n = 0;
  const off: string[] = [];
  const dales = deep ? 200 : 16;
  for (let i = part - 1; i < dales; i += parts) {
    let s = fresh(`a${i}`, { mode: 'story', difficulty: ['gentle', 'fair', 'hard'][i % 3] });
    const w = new Watcher();
    const plan: Plan = i % 4 === 1 ? { ...STEADY, tenure: 'customary', wage: 'good' } : i % 4 === 2 ? { ...STEADY, tenure: 'husbandman', choice: 'open' } : STEADY;
    let seen = 0;
    while (s.status === 'active') {
      s = botTurn(s, plan);
      const t = processAction(s, { type: 'ADVANCE', ticks: 50 });
      if (t === s) continue;
      s = t;
      const a = s.accounts[s.accounts.length - 1];
      if (a && a.tick !== seen) {
        seen = a.tick;
        n++;
        audit(a, s.accounts[s.accounts.length - 2], `a${i}`);
        // The last look before Michaelmas fell on the same tick as the account, and belongs to the new year.
        const mine = w.top();
        const best = mine[0];
        if (a.held && best && best[1] >= 200 && a.held.lost >= 200) {
          judged++;
          // Paths are judged as one kind here: a sentence does not name which path.
          if (best[0] === a.held.kind || mine.some(([k, v]) => k === a.held!.kind && v >= best[1] * 0.9)) agree++;
          else off.push(`a${i} ${a.year}: reeve ${a.held.kind}/${a.held.good ?? ''} ${a.held.lost}, harness ${mine.slice(0, 3).map(x => x.join(' ')).join(', ')}`);
        }
      }
      w.look(s);
    }
    invariants(s, `a${i} at the end`);
  }
  console.log(`     ${n} accounts; the reeve and the harness agree on ${agree} of ${judged}`);
  if (agree < judged * 0.9) off.slice(0, 12).forEach(x => console.log(`     ${x}`));
  check(judged > 20 / parts && agree >= judged * 0.9, `the reeve names what the harness finds nine times in ten (${agree} of ${judged})`);
});

section('a save from before the manor', () => {
  const now = playBot(fresh('old', { ...PRESETS.plain.setup, size: 'hamlet' }), 2000);
  const { silver, purse, owed, terms, trade, idle, since, accounts, ...rest } = now;
  void silver; void purse; void owed; void terms; void trade; void idle; void since; void accounts;
  const old = JSON.parse(JSON.stringify({ ...rest, schema: 1, setup: { ...rest.setup, manor: undefined }, book: Object.fromEntries(GOODS.map(g => [g, { open: now.book[g].open, made: now.book[g].made, used: now.book[g].used }])), buildings: rest.buildings.map(({ tenure, since: a, heart, ...b }) => { void tenure; void a; void heart; return b; }) }));
  check(!isCurrentShape(old), 'an old save is not taken as it stands');
  const s = migrateState(old);
  check(isCurrentShape(s) && s.setup.manor === false, 'it is brought up to date, without a manor');
  invariants(s, 'migrated');
  const later = processAction(s, { type: 'ADVANCE', ticks: 2400 });
  invariants(later, 'migrated and played on');
  audit(later.accounts[0], undefined, 'migrated');
  for (const junk of [null, 5, 'x', [], { schema: 1 }]) check(!isCurrentShape(migrateState(junk)), 'junk is not made into a game');
});

section('a save from before growth', () => {
  const now = playBot(fresh('old2'), 2600);
  const { tier, ponies, ale, ...rest } = now;
  void tier; void ponies; void ale;
  const eight = <T,>(o: Record<string, T>) => Object.fromEntries(FIRST_GOODS.map(g => [g, o[g]]));
  const old = JSON.parse(JSON.stringify({
    ...rest, schema: 2, setup: { ...rest.setup, growth: undefined }, book: eight(now.book), trade: eight(now.trade), since: { ...now.since, book: eight(now.since.book) },
    accounts: now.accounts.map(a => ({ ...a, stock: a.stock.filter(l => FIRST_GOODS.includes(l.good)) })),
    roads: rest.roads.map(({ pony, track, ...r }) => { void pony; void track; return { ...r, c: r.c && { ...r.c, second: undefined, jam: undefined } }; }),
    buildings: rest.buildings.map(({ level, pile, mason, masonAt, turn, span, homes, crop, make, ...b }) => { void level; void pile; void mason; void masonAt; void turn; void span; void homes; void crop; void make; return { ...b, stock: eight(b.stock) }; }),
  }));
  check(!isCurrentShape(old), 'an old save is not taken as it stands');
  const s = migrateState(old);
  check(isCurrentShape(s) && !s.setup.growth, 'it is brought up to date, without growth');
  invariants(s, 'migrated from 2');
  check(fingerprint(playBot(s, 6000)) === fingerprint(playBot(now, 6000)), 'and plays on exactly as it would have');
});

/** A grown dale's scripted player, from hamlet: every quarter of a year held to everything a chapter is. */
function grow(seed: string, until: number, checks = 12): GameState {
  let steps = 0; let tier = 0;
  let accounts = 0;
  return playGrow(fresh(seed, PRESETS.long.setup), until, t => {
    if (t.tier !== tier) { check(t.tier > tier, `${seed}: a dale never slips back a tier`); tier = t.tier; }
    const a = t.accounts[t.accounts.length - 1];
    if (a && a.tick !== accounts) { accounts = a.tick; audit(a, t.accounts[t.accounts.length - 2], seed); }
    if (++steps % checks) return;
    invariants(t, seed);
    for (const b of t.buildings) {
      const w = whyBuilding(t, b);
      check(w.text.length >= 8 && /[.]$/.test(w.text) && !/undefined|NaN/.test(w.text), `${seed}: ${b.kind} gives a sentence`);
      if (b.pile) check((whyRaise(t, b)?.text ?? '').length >= 8, `${seed}: raising a ${b.kind} gives a sentence`);
    }
    const back = migrateState(JSON.parse(JSON.stringify(packState(t))));
    check(isCurrentShape(back) && isDeepStrictEqual(back, JSON.parse(JSON.stringify(t))), `${seed}: a packed save opens as it was`);
  });
}
section('growth: a dale from hamlet to village', () => {
  for (const seed of ['q4', 'q1']) {
    const s = grow(seed, (deep ? 24 : 12) * YEAR);
    check(s.tier >= (deep ? 2 : 1) && households(s) >= 20, `${seed}: grown (tier ${s.tier}, ${households(s)} households)`);
    check(wholeNumbers(s, 'state'), `${seed}: whole numbers`);
    // The same from a save, packed, with its keys in another order; and a tick at a time.
    const from = shuffle(migrateState(JSON.parse(JSON.stringify(packState(s))))) as GameState;
    let a = s; let b = from; let c = s;
    for (let i = 0; i < 8; i++) { a = processAction(a, { type: 'ADVANCE', ticks: 300 }); b = processAction(b, { type: 'ADVANCE', ticks: 300 }); }
    for (let i = 0; i < 240; i++) c = processAction(c, { type: 'ADVANCE', ticks: 10 });
    check(isDeepStrictEqual(a, b), `${seed}: reloaded, a grown dale carries on the same`);
    check(isDeepStrictEqual(a, c), `${seed}: and in any steps`);
    console.log(`     ${seed}: ${s.tick / YEAR} years, ${households(s)} households, ${s.buildings.length} buildings, save ${(JSON.stringify(packState(s)).length / 1024).toFixed(0)} KB packed of ${(JSON.stringify(s).length / 1024).toFixed(0)}`);
  }
});

if (deep && part <= HONOURS.length) section('growth: from hamlet to honour, and what it costs', () => {
  // The contract's test for D5 (dalegarth-design.md §14): one dale to each of the first parts of a deep run.
  const seed = HONOURS[part - 1];
  let s = fresh(seed, PRESETS.long.setup);
  for (let y = 1; y <= 90 && s.tier < 4 && s.status === 'active'; y++) { s = playGrow(s, y * YEAR); invariants(s, `${seed} at ${y}`); }
  check(s.tier === 4, `${seed}: a scripted dale reaches honour (tier ${s.tier}, ${households(s)} households at ${Math.floor(s.tick / YEAR)} years)`);
  const kb = JSON.stringify(packState(s)).length / 1024;
  check(kb < 250, `${seed}: the save of an honour is under 250 KB (${kb.toFixed(0)})`);
  const back = migrateState(JSON.parse(JSON.stringify(packState(s))));
  check(isDeepStrictEqual(back, JSON.parse(JSON.stringify(s))), `${seed}: and opens as it was`);
  const times: number[] = [];
  let t = s;
  for (let i = 0; i < 600; i++) { const at = performance.now(); t = processAction(t, { type: 'ADVANCE', ticks: 1 }); times.push(performance.now() - at); }
  times.sort((a, b) => a - b);
  const p99 = times[Math.floor(times.length * 0.99)];
  // A new path empties the kept distances: the dearest tick there is.
  const net: number[] = [];
  for (let i = 0; i < 20; i++) { const at = performance.now(); const u = processAction(t, { type: 'REMOVE_ROAD', road: t.roads[(i * 37) % t.roads.length].id }); processAction(u, { type: 'ADVANCE', ticks: 1 }); net.push(performance.now() - at); }
  net.sort((a, b) => a - b);
  console.log(`     ${seed}: honour in ${Math.floor(s.tick / YEAR)} years, ${households(s)} households, ${s.buildings.length} buildings, ${s.roads.length} paths; save ${kb.toFixed(0)} KB; a tick ${times[300].toFixed(2)} ms, p99 ${p99.toFixed(2)}; after a change to the paths ${net[10].toFixed(1)} ms, worst ${net[19].toFixed(1)}`);
  check(p99 < 16, `${seed}: a tick under the budget of 8 ms, twice over for a busy machine (${p99.toFixed(1)})`);
  check(net[10] < 40, `${seed}: a change to the paths under 20 ms, twice over for a busy machine (${net[10].toFixed(1)})`);
});

section(`whole chapters, and a stopped dale says why (${seeds} seeds)`, () => {
  const plans: [string, Plan][] = [['steady', STEADY], ['no cottages', { ...STEADY, opening: ['woodcutter', 'sawpit', 'sawpit', 'quarry', 'mill'] }], ['no roads spaced', { ...STEADY, spaced: false, choice: 'open' }]];
  let biggest = 0;
  let lost = 0;
  const results: Record<string, number> = {};
  for (let i = part - 1; i < seeds; i += parts) for (const [name, plan] of plans.slice(0, i % 3 ? 1 : 3)) {
    const at = `${name} c${i}`;
    let s = fresh(`c${i}`);
    let last = ''; let since = 0; let steps = 0;
    s = playBot(s, CHAPTER_END + 10, plan, t => {
      if (++steps % 6 === 0) invariants(t, at);
      // Progress: anything made, used, brought to a site or built. A season without any must have a reason.
      const sites = t.buildings.filter(b => !b.up);
      const now = `${GOODS.map(g => t.book[g].made + t.book[g].used).join()}/${t.buildings.length}/${sites.map(b => `${b.done}.${b.staff}.${GOODS.map(g => b.stock[g]).join('')}`).join()}`;
      if (now !== last) { last = now; since = t.tick; }
      const waiting = t.buildings.some(b => !b.up) || t.flags.some(f => f.goods.length > 0);
      if (t.tick - since >= SEASON && waiting) check(bottlenecks(t).length > 0, `${at}: stopped for a season and says nothing`);
      if (steps % 40 === 0) {
        for (const b of t.buildings) { const w = whyBuilding(t, b); check(w.text.length >= 8 && /[.]$/.test(w.text) && !/undefined|NaN/.test(w.text), `${at}: ${b.kind} gives a sentence`); }
        for (const r of t.roads) { const w = whyRoad(t, r); check(w.text.length >= 8 && !/undefined|NaN/.test(w.text), `${at}: a road gives a sentence`); }
        // A flag over its eight can only come from roads taken up; the scripted player takes none up.
        check(t.flags.every(f => f.goods.length <= FLAG_CAP + 3), `${at}: a flag holds eight, or a few more to end a gridlock`);
      }
    });
    if (name === 'steady') { check(s.status === 'ended', `${at}: the chapter ends`); if (s.result === 'lost') lost++; results[s.result ?? 'none'] = (results[s.result ?? 'none'] ?? 0) + 1; }
    check(s.book.bread.made + s.book.meal.made > 0 || name !== 'steady' || s.result === 'lost', `${at}: the oats were ground or baked`);
    biggest = Math.max(biggest, JSON.stringify(s).length);
    if (s.result && s.result !== 'lost') {
      const more = processAction(s, { type: 'CONTINUE' });
      check(more.setup.growth && more.status === 'active' && processAction(more, { type: 'ADVANCE', ticks: 100 }).status === 'active', `${at}: the dale can go on after the chapter`);
    }
  }
  const played = Math.ceil((seeds - part + 1) / parts);
  // One in twenty is the target (§13); a small run is allowed the luck of one more.
  check(lost <= Math.floor(played * 0.05) + 1, `the steady plan holds nineteen dales in twenty on Gentle (lost ${lost} of ${played})`);
  check(biggest < 60_000, `the largest save is under 60 KB (${biggest})`);
  console.log(`     results ${JSON.stringify(results)}, largest save ${(biggest / 1024).toFixed(0)} KB`);


  let idle = fresh('c0');
  while (idle.status === 'active' && idle.chapter.stage === 'before') idle = processAction(idle, { type: 'ADVANCE', ticks: 600 });
  check(idle.result === 'lost', 'a dale left alone is lost');
});

section('plain play has no end and no pestilence', () => {
  let s = fresh('plain', { ...PRESETS.plain.setup, size: 'hamlet' });
  s = playBot(s, 7 * YEAR);
  check(s.status === 'active' && s.chapter.stage === 'before' && s.chapter.dead === 0 && s.harvest === 4, `plain plays on (${s.status}, ${s.chapter.stage})`);
  invariants(s, 'plain');
});

section('the clock is quick', () => {
  let s = playBot(fresh('c1', { mode: 'plain', size: 'wide', difficulty: 'gentle' }), 5 * YEAR);
  const times: number[] = [];
  for (let i = 0; i < 400; i++) { const t = performance.now(); s = processAction(s, { type: 'ADVANCE', ticks: 4 }); times.push(performance.now() - t); }
  times.sort((a, b) => a - b);
  const p99 = times[Math.floor(times.length * 0.99)];
  console.log(`     ${s.buildings.length} buildings, ${s.roads.length} roads: four ticks, median ${times[200].toFixed(2)} ms, p99 ${p99.toFixed(2)} ms`);
  check(p99 < 25, `four ticks (a frame at the fastest speed) under 25 ms at p99 (${p99.toFixed(1)})`);
});


console.log(`\n${assertions.toLocaleString('en-GB')} assertions, ${failures} failed`);
if (failures) process.exit(1);
