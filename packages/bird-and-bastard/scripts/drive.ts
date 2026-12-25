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
import { adjacent, around, step, within } from '../src/sim/lattice';
import { buildMap, mapFor, mapProblem, passable } from '../src/sim/maps';
import { findRoad, network, occupied } from '../src/sim/route';
import { busyHands, totalHands } from '../src/sim/logistics';
import { processAction, refusal } from '../src/sim/orders';
import { createInitialState, isCurrentShape, setupFrom } from '../src/sim/state';
import { households } from '../src/sim/tick';
import { bottlenecks, whyBuilding, whyRoad } from '../src/sim/why';
import { BUILDABLE, CHAPTER_END, DIFFICULTY, FLAG_CAP, GOODS, PRESETS, RULES, SEASON, WARNED_AT, YEAR } from '../src/sim/rules';
import { roll } from '../src/sim/rng';
import type { GameAction, GameState, MapSize } from '../src/sim/types';
import { spotFor } from '../src/sim/suggest';
import { STEADY, botTurn, build, playBot, type Plan } from './bot';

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
  const m = mapFor(s.seed, s.setup.size);
  const flags = new Map(s.flags.map(f => [f.id, f]));
  const buildings = new Map(s.buildings.map(b => [b.id, b]));
  for (const g of GOODS) {
    let n = 0;
    for (const f of s.flags) n += f.goods.filter(l => l.g === g).length;
    for (const r of s.roads) if (r.c?.load?.g === g) n++;
    for (const b of s.buildings) n += b.stock[g] + b.out.filter(x => x === g).length;
    check(s.book[g].open + s.book[g].made - s.book[g].used === n, `${at}: ${g} balances (opened ${s.book[g].open}, made ${s.book[g].made}, used ${s.book[g].used}, found ${n})`);
  }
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
    check(b.kind !== 'cottage' || (b.adults >= 0 && b.adults <= 3 && b.health >= 0 && b.health <= 100), `${at}: a household is whole`);
    for (const n of b.fields) { check(!nodes.has(n), `${at}: a field has its node to itself`); nodes.add(n); }
  }
  for (const r of s.roads) {
    check(flags.get(r.a)?.node === r.path[0] && flags.get(r.b)?.node === r.path[r.path.length - 1], `${at}: a road runs flag to flag`);
    for (let i = 1; i < r.path.length; i++) check(adjacent(m, r.path[i - 1], r.path[i]) && passable(m, r.path[i]), `${at}: a road is walkable`);
    for (let i = 1; i < r.path.length - 1; i++) { check(!nodes.has(r.path[i]), `${at}: roads do not cross`); nodes.add(r.path[i]); }
    if (r.c) check(r.c.i >= 0 && r.c.i < r.path.length && r.c.t1 >= s.tick, `${at}: a carrier is on his road`);
  }
  for (const w of s.walkers) check(w.t1 >= s.tick && w.i < w.path.length && (w.role === 'carrier' || buildings.has(w.to)), `${at}: everybody walking has somewhere to go`);
  // A carrier with a load on his back sees it delivered before he goes, even when his household has.
  const laden = s.roads.filter(r => r.c?.load).length;
  check(busyHands(s) - laden <= totalHands(s) || s.tick % 10 !== 0 || s.status !== 'active', `${at}: no more jobs than hands (${busyHands(s)} of ${totalHands(s)})`);
  check(s.trees.length === m.w * m.h, `${at}: the woods cover the map`);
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
  check(!PRESETS.plain.setup.pestilence && !PRESETS.plain.setup.weather, 'plain has no pestilence and no bad years');
  for (const junk of [null, 7, 'x', [], { mode: 'x', size: '__proto__', difficulty: 9, pestilence: 'no', weather: 1, extra: 1 }]) {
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
  for (const k of BUILDABLE) { const n = spotFor(s, k, 24); if (n >= 0) legal({ type: 'PLACE', kind: k, node: n }, `place ${k}`); }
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
function monkey(seed: string, turns: number): GameState {
  let s = fresh(seed);
  const m = mapFor(s.seed, s.setup.size);
  let r = { seed: 99 + seed.length * 7 + seed.charCodeAt(seed.length - 1), value: 0 };
  const die = (n: number) => { r = roll(r.seed, n); return r.value; };
  const near = within(m, m.hall, 15);
  for (let i = 0; i < turns; i++) {
    const pick = <T,>(a: readonly T[]) => a[die(a.length)];
    const k = die(12);
    const b = pick(s.buildings);
    const road = s.roads.length ? pick(s.roads).id : 0;
    const before = s;
    if (k < 3) s = build(s, pick(BUILDABLE), die(2) === 1);
    else if (k === 3) s = processAction(s, { type: 'REMOVE_ROAD', road });
    else if (k === 4) s = processAction(s, { type: 'FLAG', node: pick(near) });
    else if (k === 5) s = processAction(s, { type: 'REMOVE_FLAG', flag: pick(s.flags).id });
    else if (k === 6) s = processAction(s, { type: 'DEMOLISH', id: b.id });
    else if (k === 7) s = processAction(s, { type: 'WORK', id: b.id, on: !b.on });
    else if (k === 8) s = processAction(s, { type: 'FIRST', id: b.id, first: !b.first });
    else if (k === 9) s = processAction(s, { type: 'SPACE', road });
    else if (k === 10) { const o = occupied(s); const p = findRoad(m, o, pick(s.flags).node, n => o.flag.has(n) || o.road.has(n)); if (p) s = processAction(s, { type: 'ROAD', path: p }); }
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
  // Postgres returns an object's keys in its own order: nothing may depend on it.
  const shuffle = (o: unknown): unknown => Array.isArray(o) ? o.map(shuffle) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort((p, q) => p.length - q.length || (p < q ? -1 : 1)).map(k => [k, shuffle((o as Record<string, unknown>)[k])])) : o;
  const mid = playBot(fresh('keys'), 2500);
  const on = (s: GameState) => JSON.stringify(shuffle(playBot(s, 4200)));
  check(on(mid) === on(shuffle(mid) as GameState), 'a save whose keys come back in another order plays the same');
  for (const bad of [null, {}, { schema: 1 }, { ...mid, mapSum: 1 }, { ...mid, trees: '1' }, { ...mid, setup: { ...mid.setup, size: 'vast' } }]) check(!isCurrentShape(bad), 'a broken save is refused');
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
        check(t.flags.every(f => f.goods.length <= FLAG_CAP), `${at}: a flag holds eight`);
      }
    });
    if (name === 'steady') { check(s.status === 'ended', `${at}: the chapter ends`); if (s.result === 'lost') lost++; results[s.result ?? 'none'] = (results[s.result ?? 'none'] ?? 0) + 1; }
    check(s.book.bread.made > 0 || name !== 'steady' || s.result === 'lost', `${at}: bread was baked`);
    biggest = Math.max(biggest, JSON.stringify(s).length);
    if (s.result && s.result !== 'lost') {
      const more = processAction(s, { type: 'CONTINUE' });
      check(more.status === 'active' && processAction(more, { type: 'ADVANCE', ticks: 100 }).status === 'active', `${at}: the dale can go on after the chapter`);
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
