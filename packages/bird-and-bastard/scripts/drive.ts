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
import '../src/sim/allwings';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { adjacent, around, step, within } from '../src/sim/lattice';
import { buildMap, mapOf, mapProblem, passable } from '../src/sim/maps';
import { findRoad, network, occupied, pathTicks } from '../src/sim/route';
import { busyHands, inStore, jobsHeld, totalHands } from '../src/sim/logistics';
import { processAction, refusal, toolsFor, trackCost } from '../src/sim/orders';
import { createInitialState, isCurrentShape, migrateState, setupFrom } from '../src/sim/state';
import { IN, OUT, TENURE_IDS, openingSilver } from '../src/sim/manor';
import { isWanted, lostIn } from '../src/sim/account';
import { households } from '../src/sim/tick';
import { bottlenecks, whyBuilding, whyRaise, whyRoad } from '../src/sim/why';
import { BUILDABLE, CHAPTER_END, DIFFICULTY, FIRST_BUILDINGS, FIRST_GOODS, FLAG_CAP, FOOD as FOODS, GOODS, MAX_LEVEL, PRESETS, RULES, SEASON, WARNED_AT, WAR_BUILDINGS, YEAR, noStock } from '../src/sim/rules';
import { roll } from '../src/sim/rng';
import type { Account, Building, GameAction, GameState, Kind, MapSize, Memo } from '../src/sim/types';
import { spotFor } from '../src/sim/suggest';
import { STEADY, botTurn, build, joinUp, playBot, type Plan } from './bot';
import { playGrow } from './grow';
import { fingerprint, goldenRun } from './golden';
import { landOf } from '../src/sim/growth';
import { FREEHOLD, WASTE, manorsOf } from '../src/sim/land';
import { LEASE_YEARS, WALL_STONE, askingPrice, borders, dales, dowryOf, leaseRent, priceOf, unwilling } from '../src/sim/realm';
import { playRealm } from './realm';
import { packState } from '../src/sim/pack';
import { gearOf, allOut, burnDown, callUp, letGo } from '../src/sim/warmen';
import { prizes, sendBand, sendRiders, takeManor, takings, turnOf } from '../src/sim/warfare';
import { growTurn } from '../src/sim/plan';
import { peaceTurn } from '../src/sim/warpeace';
import { draft, run } from '../src/sim/tick';
import { playWar } from './warplay';
import { adviceSections } from './drive-advice';
import { driveReview } from './drive-review';
import { driveWords } from './drive-words';
import { driveChapters } from './drive-chapters';
import { driveBosworth } from './drive-bosworth';
import { drivePiel } from './drive-piel';
import { driveFamily } from './drive-family';
import { driveBattle } from './drive-battle';
import { lakesSections } from './drive-lakes';
import { driveMakers } from './drive-makers';
import { driveRelease } from './drive-release';
import { driveRivals } from './drive-rivals';
import { driveWings } from './drive-wings';
import { handsOf } from '../src/sim/manor';
import { RIDERS, WAR_LOOK, alarms, count, larderOf, levyForecast, loadsOf, mostMen, noMen, nodeOf, raidForecast, raidTargets, sheltered, sight, termsOf } from '../src/sim/war';
import type { Band, BandAim, Feud, Men } from '../src/sim/types';
import { slowness } from './yard';

/** Whole games without growth, as they came out when D4 was finished (the third since D5 freed a two-season gridlock in it). Change them only on purpose (scripts/golden.ts). */
/** The four dales of a valley at peace after four years. */
const PEACE = '164c586e,75835139,b30c6e89,2c19155f';
const GOLDEN = ['135f6e5b', '79e9d591', '15c4ee0a', '18e16efc'];

/** Dales the scripted player takes to honour, for the deep run. */
const HONOURS = ['q0', 'q1'];

/** The sums of a few grounds. If these move, every save there is becomes unopenable. */
const GROUND: Record<string, number[]> = { hamlet: [-852144624, 1552014690, -1217448758], dale: [-2058861274, 236148843, -1732139757], wide: [1189376471, -574947022, -1289696267] };

/** Four houses without a family, as they were before there were any: what was measured or recorded then is measured so still. */
const HOUSES = { ...PRESETS.houses.setup, family: false };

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
/** `--only war` runs the sections with that in their names: for working on one thing, never for trusting anything. */
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
function section(name: string, fn: () => void): void {
  if (!name.includes(only)) return;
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
  one(s, at);
  if (!s.realm) { check(s.holds === null && s.setup.neighbours === 0, `${at}: no manors without neighbours`); return; }
  const r = s.realm;
  const l = manorsOf(s);
  const all = dales(s);
  check(r.houses.length === 3 && r.owner.length === l.manors.length, `${at}: three houses, and a holder for every manor`);
  all.forEach((d, i) => {
    if (i) one(d, `${at}, house ${i}`);
    if (i && r.houses[i - 1].failed) return;
    check(d.realm === null || i === 0, `${at}: a neighbour has no neighbours of its own`);
    check(d.tick === s.tick || d.status !== 'active' || r.houses[i - 1]?.failed, `${at}: house ${i} keeps the same time`);
    check(d.holds!.join() === r.owner.flatMap((o, id) => (o === i ? [id] : [])).join(), `${at}: house ${i} holds what the valley says it holds`);
    const mine = (n: number) => r.owner[l.of[n]] === i;
    check(d.buildings.every(b => mine(b.node) && b.fields.every(n => l.of[n] === l.of[b.node]) && l.of[d.flags.find(f => f.id === b.flag)!.node] === l.of[b.node]), `${at}: house ${i} builds on its own land, and nothing stands in two manors`);
    check(d.roads.every(x => x.path.every(mine)) && d.saplings.every(x => mine(x[0])), `${at}: house ${i} walks and plants on its own land`);
  });
  war(s, all, at);
  check(r.standing >= 0 && r.standing <= 100 && r.houses.every(h => h.favour >= 0 && h.favour <= 100 && h.deeds.length <= 8), `${at}: favour and standing are out of a hundred`);
  check(r.leases.every(x => r.owner[x.manor] === 0 && x.of > 0) && r.sale.every(x => r.owner[x.manor] === FREEHOLD) && r.walling.every(x => r.owner[x.manor] === WASTE) && r.suits.every(x => r.owner[x.manor] === x.against), `${at}: leases, sales, walls and suits are of what they say`);
}
/** Everything that must be true of a valley with men abroad in it: above all, that nobody is anywhere with nowhere to go. */
function war(s: GameState, all: GameState[], at: string): void {
  check((s.war !== null) === s.setup.conflict && all.slice(1).every(d => d.war === null), `${at}: the war is held once, and only where there is conflict`);
  const w = s.war;
  if (!w) return;
  const m = mapOf(s);
  const bridges = new Set(all.flatMap(d => d.buildings.filter(b => b.kind === 'bridge').flatMap(b => b.span)));
  all.forEach((d, i) => {
    const mine = w.bands.filter(b => b.side === i);
    for (const a of ['bill', 'bow', 'horse'] as const) check(mine.reduce((n, b) => n + b.men[a], 0) === d.guard!.away[a], `${at}: house ${i} knows how many ${a} it has away`);
    const rows = new Map<number, number>();
    for (const b of mine) for (const [id, n] of b.from) rows.set(id, (rows.get(id) ?? 0) + n);
    check(d.guard!.awayFrom.every(([id, n]) => rows.get(id) === n) && d.guard!.awayFrom.length === rows.size, `${at}: house ${i} knows whose they are`);
  });
  const going = (b: Band) => b.t1 > s.tick - 2 * WAR_LOOK && b.t1 <= s.tick + 700;
  for (const b of w.bands) {
    check(count(b.men) >= 0 && count(b.men) <= b.began && b.morale >= 0 && b.morale <= 100 && b.beasts >= 0 && b.loot.every(l => l[1] > 0), `${at}: a band is whole`);
    check(b.side === RIDERS || b.from.reduce((n, r) => n + r[1], 0) === count(b.men), `${at}: a band is made of its men`);
    check(b.path.length > 0 && b.i >= 0 && b.i < b.path.length && b.path.every((n, i) => !i || adjacent(m, b.path[i - 1], n)) && b.path.slice(1).every(n => passable(m, n) || bridges.has(n)), `${at}: a band goes a step at a time, and not through the river`);
    const f = w.fights.some(x => x.a === b.id || x.b === b.id);
    check(f === (b.stage === 'fight'), `${at}: a band fights when it is in a fight`);
    check(b.stage === 'fight' || b.stage === 'sit' || going(b), `${at}: a band ${b.stage} is going somewhere (${b.aim}, ${b.t1 - s.tick})`);
    check((b.stage === 'sit') <= w.sieges.some(x => x.band === b.id), `${at}: a band sits down only round a tower`);
    check(s.tick - b.since < 3 * YEAR, `${at}: nobody is abroad for ever (${b.aim} ${b.stage})`);
    check((b.stage !== 'gather' && b.stage !== 'out') || b.been || (!b.loot.length && !b.beasts), `${at}: nothing is lifted before they get there`);
    check(!b.been || b.been.length <= 3, `${at}: nobody robs a dale for ever`);
  }
  check(w.bands.filter(b => b.against === 0 && b.aim !== 'chase' && b.aim !== 'relieve' && b.stage !== 'home').length <= 1, `${at}: never two on you at once`);
  check(w.fights.every(f => w.bands.some(b => b.id === f.a) && (!f.b || w.bands.some(b => b.id === f.b)) && f.next > s.tick - WAR_LOOK), `${at}: a fight is between somebody`);
  check(w.sieges.length <= 2 && w.sieges.every(x => w.bands.some(b => b.id === x.band) && x.food >= 0 && x.mouths >= 0), `${at}: a siege has somebody round it`);
  check(new Set(w.feuds.map(f => f.house)).size === w.feuds.length && w.feuds.every(f => f.heat >= 0 && f.heat <= 100 && f.house > 0), `${at}: one feud to a house`);
  check(w.reports.length <= 12 && w.reports.every(x => !/undefined|NaN|null/.test(x.text) && /[.]$/.test(x.text)), `${at}: what is reported makes sense`);
  check(w.grudge.length === 4 && s.realm!.houses.every((h, k) => h.favour <= w.grudge[k + 1]), `${at}: nobody thinks better of you than they can`);
}
function one(s: GameState, at: string): void {
  const m = landOf(s);
  const flags = new Map(s.flags.map(f => [f.id, f]));
  const buildings = new Map(s.buildings.map(b => [b.id, b]));
  // Every load there is, counted once over, and then set against the books.
  const held = noStock();
  for (const f of s.flags) for (const l of f.goods) held[l.g]++;
  for (const r of s.roads) { if (r.c?.load) held[r.c.load.g]++; if (r.c?.second) held[r.c.second.g]++; }
  for (const b of s.buildings) { for (const g of GOODS) held[g] += b.stock[g] + (b.pile?.[g] ?? 0); for (const g of b.out) held[g]++; }
  if (s.guard) { const gear = gearOf(allOut(s.guard)); held.arms += gear.arms; held.timber += gear.timber; }
  for (const g of GOODS) {
    const l = s.book[g];
    const ok = l.open + l.made + l.in - l.used - l.sold === held[g];
    check(ok, ok ? '' : `${at}: ${g} balances (opened ${l.open}, made ${l.made}, used ${l.used}, found ${held[g]})`);
  }
  const p = s.purse;
  check(s.silver >= 0 && s.owed >= 0, `${at}: the strongbox is never below nothing`);
  check(s.silver === openingSilver(s) + IN.reduce((n, k) => n + p[k], 0) - OUT.reduce((n, k) => n + p[k], 0), `${at}: the silver is what came in less what went out`);
  check(s.setup.manor || (s.silver === 0 && s.buildings.every(b => b.tenure === 'cottar')), `${at}: no silver and no tenures without a manor`);
  const ids = [...s.flags, ...s.roads, ...s.buildings].map(x => x.id);
  check(new Set(ids).size === ids.length && ids.every(i => i < s.nextId), `${at}: ids are unique`);
  const poles = new Set(s.flags.map(f => f.node));
  const nodes = new Set<number>();
  for (const f of s.flags) {
    check(!nodes.has(f.node), `${at}: one thing to a node`);
    nodes.add(f.node);
    // Where a manor has changed hands, one flag of each house may stand on either side of its bounds.
    check(!around(m, f.node).some(n => poles.has(n) && (!m.part || m.part[n] === m.part[f.node])), `${at}: flags stand apart`);
  }
  for (const b of s.buildings) {
    check(!nodes.has(b.node), `${at}: a building has its node to itself`);
    nodes.add(b.node);
    check(flags.get(b.flag)?.node === step(m, b.node, 1), `${at}: a building's flag is at its door`);
    check(b.staff >= 0 && b.staff <= Math.max(1, RULES[b.kind].staff), `${at}: ${b.kind} has a right number of hands`);
    check(GOODS.every(g => b.stock[g] >= 0), `${at}: no stock below nought`);
    check(b.kind !== 'cottage' || (b.adults >= 0 && b.adults <= 3 * Math.max(1, b.homes) && b.homes <= b.level + Number(s.guard !== null) && (b.homes > 0) === (b.adults > 0) && b.health >= 0 && b.health <= 100 && b.heart >= 0 && b.heart <= 100), `${at}: a household is whole`);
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
  check((s.guard !== null) === s.setup.conflict, `${at}: a guard where there is conflict, and nowhere else`);
  if (s.guard) {
    const g = s.guard;
    for (const [men, rows, who] of [[g.men, g.from, 'at home'], [g.away, g.awayFrom, 'away']] as const) {
      check(men.bill >= 0 && men.bow >= 0 && men.horse >= 0 && rows.reduce((n, r) => n + r[1], 0) === count(men) && rows.every(r => r[1] > 0), `${at}: every man ${who} is of some cottage`);
    }
    const out = new Map<number, number>();
    for (const [id, n] of [...g.from, ...g.awayFrom]) out.set(id, (out.get(id) ?? 0) + n);
    for (const [id, n] of out) { const b = buildings.get(id); check(b && b.kind === 'cottage' && n <= handsOf(b), `${at}: a cottage sends no more hands than it has`); }
    check(g.practice >= 0 && g.practice <= 100 && g.pent >= 0 && g.served >= 0 && g.served <= YEAR && (count(g.men) > 0 || g.post === -1), `${at}: the guard is whole`);
    check(!g.shut || busyHands(s) === 0 || s.tick % 10 !== 0, `${at}: nobody works while they are in the tower`);
  }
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

/** Four houses three years in, yours rich and well thought of, for trying out what may pass between them. */
function valley(seed: string): GameState {
  const s = structuredClone(playRealm(fresh(seed, HOUSES), 3 * YEAR, {}));
  for (const g of GOODS) { s.buildings[0].stock[g] += 80; s.book[g].open += 80; s.since.book[g].open += 80; }
  s.tier = 2;
  s.silver += 90000;
  s.purse.sales += 90000;
  s.realm!.sale = [];
  s.realm!.walling = [];
  s.realm!.standing = 60;
  // Your land runs up to one neighbour's at least, and each has a manor more than it began with, so that all can spare one.
  const l = manorsOf(s);
  const owner = s.realm!.owner;
  const give = (id: number, to: number) => { owner[id] = to; const d = dales(s)[to]; d.holds = [...d.holds!, id].sort((a, b) => a - b); };
  for (const k of [1, 2, 3]) give(l.manors.find(x => owner[x.id] === WASTE && borders(l, dales(s)[k].holds!, x.id))!.id, k);
  const meets = () => l.manors.some(x => owner[x.id] > 0 && x.seat < 0 && borders(l, s.holds!, x.id) && dales(s)[owner[x.id]].buildings.some(b => l.of[b.node] === x.id));
  const keep = [WASTE, FREEHOLD].map(o => l.manors.find(x => owner[x.id] === o && borders(l, s.holds!, x.id))!.id);
  while (!meets()) { const next = l.manors.find(x => owner[x.id] < 0 && !keep.includes(x.id) && borders(l, s.holds!, x.id)); if (!next) break; give(next.id, 0); }
  for (const h of s.realm!.houses) h.favour = 80;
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
  const four = setupFrom({ mode: 'plain', neighbours: 3, size: 'hamlet', manor: false, growth: false });
  check(four.size === 'houses' && four.manor && four.growth, 'neighbours bring their ground and their rules with them');
  check(setupFrom({ mode: 'plain', size: 'houses' }).size !== 'houses' && setupFrom({ mode: 'story', neighbours: 3 }).neighbours === 0 && setupFrom({ mode: 'plain', neighbours: 2 }).neighbours === 0, 'and that ground is not to be had without them, nor they in the story');
  check(setupFrom({ mode: 'plain', pestilence: true }).pestilence === false, 'the pestilence cannot be asked for in plain play');
});

section('the ground: 200 seeds, and every size', () => {
  for (const [size, n] of [['hamlet', 200], ['dale', 40], ['wide', 25], ['houses', 25]] as [MapSize, number][]) for (let i = 0; i < n; i++) {
    const m = buildMap(`g${i}`, size);
    for (const hall of m.seats) check(mapProblem({ ...m, hall }) === null, `${size} g${i}: ${mapProblem({ ...m, hall })}`);
    check(m.height.every(h => Number.isInteger(h) && h >= 0 && h <= 60), `${size} g${i}: heights are whole`);
    if (i < 3 && size !== 'houses') check(m.sum === GROUND[size][i], `${size} g${i}: the ground is what it was: a save made on it must open`);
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
  const m = mapOf(s);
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
  const m = mapOf(s);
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
  check(up.up && up.span.length > 0 && up.span.every(n => mapOf(t).ground[n] === 'w' && passable(landOf(t), n)), 'the bridge stands, and its water can be walked');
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

section('the manors of the valley', () => {
  for (let i = 0; i < 25; i++) {
    const s = { seed: `g${i}`, setup: HOUSES };
    const m = mapOf(s);
    const l = manorsOf(s);
    check(l.manors.length === 36 && new Set(l.manors.map(x => x.name)).size === 36, `g${i}: thirty-six manors, each its own name`);
    check(l.of.length === m.w * m.h && l.manors.reduce((n, x) => n + x.nodes.length, 0) === l.of.length && l.manors.every(x => x.nodes.every(n => l.of[n] === x.id)), `g${i}: every node lies in one manor`);
    check(m.seats.every((n, seat) => l.manors[l.of[n]].seat === seat && l.manors.filter(x => x.first === seat).length === 3), `g${i}: each house begins with its hall's manor and two more`);
    check(l.manors.every(x => x.beside.length > 0 && !x.beside.includes(x.id) && x.beside.every(k => l.manors[k].beside.includes(x.id))), `g${i}: bounds are shared`);
    check(l.manors.every(x => Number.isInteger(x.worth) && x.worth > 0 && x.doubt >= 0 && x.doubt <= 20), `g${i}: every manor is worth something`);
    // One piece each, or a manor could be gained that nobody could walk across.
    for (const x of l.manors) { const seen = new Set([x.nodes[0]]); const q = [x.nodes[0]]; for (let k = 0; k < q.length; k++) for (const n of around(m, q[k])) if (l.of[n] === x.id && !seen.has(n)) { seen.add(n); q.push(n); } check(seen.size === x.nodes.length, `g${i}: ${x.name} is in one piece`); }
  }
});

section('land: every way of gaining it, and of losing it', () => {
  const s = freeze(valley('land'));
  const l = manorsOf(s);
  const near = (o: number, also: (id: number) => boolean = () => true) => l.manors.find(x => s.realm!.owner[x.id] === o && borders(l, s.holds!, x.id) && also(x.id));
  const same = (a: GameAction, what: string, on = s) => { check(processAction(on, a) === on, `refused: ${what}`); check((refusal(on, a) ?? '').length > 5, `says why: ${what}`); };
  const legal = (a: GameAction, what: string, on = s): GameState => {
    check(refusal(on, a) === null, `allowed: ${what} (${refusal(on, a)})`);
    const t = processAction(on, a);
    check(t !== on && t.orders === on.orders + 1, `done: ${what}`);
    invariants(t, what);
    check(wholeNumbers(t, 'state'), `${what}: whole numbers`);
    return t;
  };
  const alone = freeze(wealthy('alone', 2));
  for (const type of ['WALL', 'BUY', 'LEASE', 'QUIT', 'SUE', 'DROP'] as const) { same({ type, manor: 3 }, `${type} with no neighbours`, alone); same({ type, manor: -1 }, `${type} of nothing`); same({ type, manor: 2.5 }, `${type} of half a manor`); same({ type, manor: l.of[mapOf(s).hall] }, `${type} of your own hall`); }
  same({ type: 'COUNSEL', manor: 1, on: true }, 'counsel for no suit');
  // Walled.
  const waste = near(WASTE)!;
  let t = legal({ type: 'WALL', manor: waste.id }, 'wall in waste');
  check(t.book.stone.used === s.book.stone.used + WALL_STONE && t.silver < s.silver, 'walls cost stone and silver');
  same({ type: 'WALL', manor: waste.id }, 'wall it twice', t);
  for (let i = 0; i < 24; i++) t = processAction(t, { type: 'ADVANCE', ticks: 100 });
  invariants(t, 'a year later');
  check(t.realm!.owner[waste.id] === 0 && t.holds!.includes(waste.id) && t.realm!.gained.walled === 1, 'and in a year it is yours');
  // Bought: from a freeholder only when he sells, and from a house by its leave.
  const free = near(FREEHOLD)!;
  same({ type: 'BUY', manor: free.id }, 'buy what is not for sale');
  same({ type: 'BUY', manor: waste.id }, 'buy waste');
  const selling = freeze({ ...s, realm: { ...s.realm!, sale: [{ manor: free.id, until: s.tick + YEAR }] } });
  const bought = legal({ type: 'BUY', manor: free.id }, 'buy a freehold', selling);
  check(bought.silver === selling.silver - priceOf(selling, free.id) && bought.holds!.length === s.holds!.length + 1, 'at its price');
  const far = l.manors.find(x => s.realm!.owner[x.id] > 0 && !borders(l, s.holds!, x.id))!;
  same({ type: 'BUY', manor: far.id }, 'buy what lies far off');
  // From a house: leased, given back, bought, with everybody on it.
  const i = [1, 2, 3].find(k => l.manors.some(x => s.realm!.owner[x.id] === k && unwilling(s, x.id) === null))!;
  const theirs = l.manors.find(x => s.realm!.owner[x.id] === i && unwilling(s, x.id) === null)!;
  const peopled = l.manors.find(x => s.realm!.owner[x.id] === i && unwilling(s, x.id) === null && dales(s)[i].buildings.some(b => l.of[b.node] === x.id)) ?? theirs;
  const cold = freeze({ ...s, realm: { ...s.realm!, houses: s.realm!.houses.map(h => ({ ...h, favour: 10 })) } });
  for (const type of ['LEASE', 'BUY'] as const) same({ type, manor: peopled.id }, `${type} from a house that thinks ill of you`, cold);
  const on = (d: GameState, id: number) => d.buildings.filter(b => l.of[b.node] === id);
  const was = on(dales(s)[i], peopled.id);
  const goods = (d: GameState) => GOODS.reduce((n, g) => n + d.book[g].open + d.book[g].made + d.book[g].in - d.book[g].used - d.book[g].sold, 0);
  const total = dales(s).reduce((n, d) => n + goods(d), 0);
  const silver = dales(s).reduce((n, d) => n + d.silver, 0);
  const leased = legal({ type: 'LEASE', manor: peopled.id }, 'lease of a house');
  check(leased.realm!.leases[0].rent === leaseRent(s, peopled.id) && leased.realm!.leases[0].until === s.tick + LEASE_YEARS * YEAR, 'for its term at its rent');
  check(on(leased, peopled.id).length === was.length && on(leased, peopled.id).reduce((n, b) => n + b.homes, 0) === was.reduce((n, b) => n + b.homes, 0) && on(dales(leased)[i], peopled.id).length === 0, 'with everybody and everything on it');
  check(dales(leased).reduce((n, d) => n + goods(d), 0) === total && dales(leased).reduce((n, d) => n + d.silver, 0) === silver, 'and nothing made or lost in the passing');
  const back = legal({ type: 'QUIT', manor: peopled.id }, 'give up the lease', leased);
  check(back.realm!.owner[peopled.id] === i && on(dales(back)[i], peopled.id).length === was.length && dales(back).reduce((n, d) => n + goods(d), 0) === total, 'and it all goes back');
  const paid = legal({ type: 'BUY', manor: peopled.id }, 'buy of a house');
  check(dales(paid)[i].silver === dales(s)[i].silver + askingPrice(s, peopled.id), 'and they are paid');
  // The rent falls due, and an empty box loses the land.
  let poor: GameState = freeze({ ...leased, silver: 0, purse: { ...leased.purse, law: leased.purse.law + leased.silver }, terms: { ...leased.terms, wage: 'good' as const } });
  for (let k = 0; k < 24; k++) poor = processAction(poor, { type: 'ADVANCE', ticks: 100 });
  invariants(poor, 'rent day with an empty box');
  check(poor.realm!.leases.length === 0 || poor.purse.land > leased.purse.land, 'rent is paid, or the land goes back');
  // Married.
  same({ type: 'MARRY', house: 3 }, 'marry a monk');
  same({ type: 'MARRY', house: 9 }, 'marry nobody');
  const lay = [1, 2].find(k => dowryOf(s, k) >= 0) ?? 1;
  const dowry = dowryOf(s, lay);
  same({ type: 'MARRY', house: lay }, 'marry a house that thinks ill of you', cold);
  const wed = legal({ type: 'MARRY', house: lay }, 'marry');
  check(wed.realm!.houses[lay - 1].wed === s.tick && (dowry < 0 || wed.realm!.owner[dowry] === 0), 'the dowry comes with the bride');
  same({ type: 'MARRY', house: 3 - lay }, 'marry twice in one generation', wed);
  // Gifts.
  same({ type: 'GIFT', house: 1, good: null, n: 5 }, 'an insulting gift');
  same({ type: 'GIFT', house: 1, good: 'gold' as never, n: 5 }, 'a gift of gold');
  same({ type: 'GIFT', house: -1, good: 'ale', n: 20 }, 'ale for Percy');
  const gift = legal({ type: 'GIFT', house: i, good: 'cloth', n: 10 }, 'send cloth');
  check(gift.realm!.houses[i - 1].favour === s.realm!.houses[i - 1].favour + 5 && gift.realm!.houses[i - 1].dale.book.cloth.in === dales(s)[i].book.cloth.in + 10 && dales(gift).reduce((n, d) => n + goods(d), 0) === total, 'cloth sent is cloth received, and thanked for');
  let much = gift;
  while (refusal(much, { type: 'GIFT', house: i, good: null, n: 600 }) === null) much = processAction(much, { type: 'GIFT', house: i, good: null, n: 600 });
  check(much.realm!.houses[i - 1].courted === 10, 'favour has its price, and its limit in a year');
  check(legal({ type: 'GIFT', house: -1, good: null, n: 2400 }, 'send Percy silver').realm!.standing === s.realm!.standing + 5, 'and so has standing');
  // Won, and lost.
  const ends = new Set<string>();
  for (let k = 0; k < 16; k++) {
    let u: GameState = { ...s, rng: s.rng + k * 7919 };
    u = legal({ type: 'SUE', manor: theirs.id }, 'go to law', u);
    check(u.realm!.houses[i - 1].favour < s.realm!.houses[i - 1].favour, 'it is not forgiven');
    if (k % 2) u = legal({ type: 'COUNSEL', manor: theirs.id, on: true }, 'retain counsel', u);
    if (k === 0) { same({ type: 'SUE', manor: theirs.id }, 'sue twice', u); check(legal({ type: 'DROP', manor: theirs.id }, 'drop a suit', u).realm!.suits.length === 0, 'a suit let fall is gone'); }
    for (let q = 0; q < 24; q++) u = processAction(u, { type: 'ADVANCE', ticks: 100 });
    invariants(u, 'after a suit');
    check(!u.realm!.suits.some(x => x.by === 0), 'four quarter days settle it');
    ends.add(u.realm!.owner[theirs.id] === 0 ? 'won' : 'lost');
  }
  check(ends.size === 2, 'a suit can go either way');
  // Sued.
  const mine = s.holds!.find(id => l.manors[id].seat < 0)!;
  const took = new Set<string>();
  for (let k = 0; k < 16; k++) {
    let u: GameState = { ...s, rng: s.rng + k * 104729, realm: { ...s.realm!, suits: [{ manor: mine, by: 1, against: 0, counsel: false, heard: 0 }] } };
    if (k % 2) u = legal({ type: 'COUNSEL', manor: mine, on: true }, 'answer with counsel', u);
    same({ type: 'DROP', manor: mine }, 'drop another’s suit', u);
    for (let q = 0; q < 24; q++) u = processAction(u, { type: 'ADVANCE', ticks: 100 });
    invariants(u, 'after being sued');
    took.add(u.realm!.owner[mine] === 1 ? 'lost' : 'kept');
  }
  check(took.size === 2, 'land can be lost at law');
  // A house that thinks ill of you, with silver to spare, needs no telling.
  let went = false;
  for (let k = 0; k < 12 && !went; k++) {
    let u: GameState = structuredClone(s);
    u.rng += k * 15485863;
    const h = u.realm!.houses[i - 1];
    h.favour = 5;
    h.dale.silver += 5000;
    h.dale.purse.sales += 5000;
    // It asks itself once a year, and in the first may be walling waste.
    for (let q = 0; q < 48 && !went; q++) { u = processAction(u, { type: 'ADVANCE', ticks: 100 }); went = u.realm!.suits.some(x => x.by === i && x.against === 0); }
    invariants(u, 'an ill-wisher');
  }
  check(went, 'an ill-wisher with silver goes to law');
  // A house that dies leaves its land for sale, its hall and all.
  const dead: GameState = structuredClone(s);
  const gone = dead.realm!.houses[i - 1].dale;
  for (const b of gone.buildings) { b.homes = 0; b.adults = 0; b.health = 0; b.staff = 0; }
  gone.walkers = [];
  const after = processAction(dead, { type: 'ADVANCE', ticks: 200 });
  check(after.realm!.houses[i - 1].failed, 'a house with nobody in it is no more');
  invariants(after, 'after a house is gone');
  const estate = l.manors.filter(x => after.realm!.owner[x.id] === i && borders(l, after.holds!, x.id))[0];
  if (estate) legal({ type: 'BUY', manor: estate.id }, 'buy of an estate', after);
});

section('land: anything done, and nothing lost', () => {
  for (let i = 0; i < (deep ? 12 : 3); i++) {
    let s = valley(`v${i}`);
    let r = { seed: 77 + i, value: 0 };
    const die = (n: number) => { r = roll(r.seed, n); return r.value; };
    for (let k = 0; k < 90; k++) {
      const manor = die(36);
      const a = ([
        { type: 'WALL', manor }, { type: 'BUY', manor }, { type: 'LEASE', manor }, { type: 'QUIT', manor }, { type: 'SUE', manor }, { type: 'DROP', manor }, { type: 'COUNSEL', manor, on: die(2) === 1 },
        { type: 'MARRY', house: 1 + die(3) }, { type: 'GIFT', house: die(5) - 1, good: die(2) ? null : GOODS[die(GOODS.length)], n: die(900) }, { type: 'QUIT', manor: s.realm!.leases[0]?.manor ?? 0 },
      ] as GameAction[])[die(10)];
      s = processAction(s, a);
      s = processAction(s, { type: 'ADVANCE', ticks: 1 + die(120) });
      invariants(s, `v${i} after ${a.type}`);
    }
    check(wholeNumbers(s, 'state'), `v${i}: whole numbers`);
  }
});

section('four houses: replay, through a save, and in any steps', () => {
  const s = playRealm(fresh('four', PRESETS.houses.setup), 6 * YEAR, {});
  invariants(s, 'four');
  const packed = JSON.stringify(packState(s));
  const back = migrateState(JSON.parse(packed));
  check(isCurrentShape(back) && isDeepStrictEqual(back, JSON.parse(JSON.stringify(s))), 'a packed valley opens as it was');
  const run = (from: GameState, chunk: number) => { let t = from; for (let k = 0; k < 2600; k += chunk) t = processAction(t, { type: 'ADVANCE', ticks: chunk }); return t; };
  const a = run(s, 100);
  check(isDeepStrictEqual(a, run(shuffle(back) as GameState, 100)), 'reloaded, its keys in another order, the valley goes on the same');
  check(isDeepStrictEqual(a, run(s, 13)) && isDeepStrictEqual(a, run(s, 1)), 'and in any steps');
  invariants(a, 'four, later');
  for (const d of dales(a)) for (const b of d.buildings) check(whyBuilding(d, b).text.length >= 8, 'every house can say what holds it up');
  for (const bad of [{ ...JSON.parse(packed), roads: [[1]] }, { ...JSON.parse(packed), trees: 5 }, { ...JSON.parse(packed), seed: 4 }]) check(!isCurrentShape(migrateState(bad)), 'a damaged valley is refused');
});

section('four houses: the neighbours thrive unaided', () => {
  // The contract's test for D6 (§14): 150 valleys, 12 years, nobody helped. The quick run looks at a few.
  const n = deep ? 150 : 4;
  let alive = 0; let homes = 0; let of = 0; let yours = 0; let small = 0;
  const gained: Record<string, number> = {};
  for (let i = part - 1; i < n; i += parts) {
    const s = playRealm(fresh(`n${i}`, PRESETS.houses.setup), 12 * YEAR, {});
    invariants(s, `n${i} at twelve years`);
    if (s.status !== 'active') continue; // your own steward failed you, and the clock stopped for all
    yours++;
    for (const h of s.realm!.houses) { of++; if (!h.failed) { alive++; homes += households(h.dale); if (households(h.dale) < 9) small++; } }
    for (const [k, v] of Object.entries(s.realm!.gained)) gained[k] = (gained[k] ?? 0) + v;
  }
  console.log(`     ${yours} valleys: ${alive} of ${of} neighbours alive at twelve years, ${small} no bigger than they began, ${(homes / Math.max(1, alive)).toFixed(1)} households each; land gained ${JSON.stringify(gained)}`);
  check(alive >= of * (deep ? 0.95 : 0.8), `nineteen neighbours in twenty live (${alive} of ${of})`);
  check(homes / Math.max(1, alive) > 14, `and more than double (${(homes / Math.max(1, alive)).toFixed(1)} households)`);
});

/** A valley at war, or fit for it: seven years in, everybody a township, yours with a tower, a beacon, butts, ponies and arms. */
const arms = new Map<string, GameState>();
function armed(seed: string): GameState {
  // Seven years take three seconds to play, so each valley is made once and handed out as it was.
  const made = arms.get(seed) ?? freeze(arm(seed));
  arms.set(seed, made);
  return made;
}
function arm(seed: string): GameState {
  const s = structuredClone(playWar(fresh(seed, HOUSES), 7 * YEAR, 'careless'));
  for (const d of dales(s)) {
    d.tier = Math.max(1, d.tier);
    const hall = d.buildings[0];
    for (const g of GOODS) { hall.stock[g] += 40; d.book[g].open += 40; d.since.book[g].open += 40; }
    d.ponies += 8;
  }
  s.tier = 2;
  s.silver += 9000;
  s.purse.sales += 9000;
  s.guard!.posture = 'stand';
  for (const d of dales(s)) d.guard!.practice = 40;
  s.war!.bands = []; s.war!.fights = []; s.war!.sieges = []; s.war!.reports = []; s.war!.feuds = [];
  for (const d of dales(s)) Object.assign(d.guard!, { men: noMen(), from: [], away: noMen(), awayFrom: [], shut: false, post: -1, pent: 0 });
  for (const kind of ['pele', 'watch', 'butts'] as const) { const n = spotFor(s, kind, 60); const p = processAction(s, { type: 'PLACE', kind, node: n }); Object.assign(s, p === s ? s : joinUp(p, p.buildings[p.buildings.length - 1].flag, false)); }
  for (const b of s.buildings) if (!b.up) { for (const g of GOODS) { s.book[g].used += b.stock[g]; b.stock[g] = 0; } b.up = true; b.staff = 0; b.due = -1; b.done = 0; b.sown = 0; }
  const t = processAction(s, { type: 'ADVANCE', ticks: 200 });
  invariants(t, `armed ${seed}`);
  check(['pele', 'watch', 'butts'].every(k => t.buildings.some(b => b.kind === k && b.up)), `armed ${seed}: a tower, a beacon and butts stand`);
  return t;
}
/** Somebody else's band, set out as the rules set one out: only the choice of whom and when is made here. */
function against(s: GameState, side: number, to: number, aim: BandAim, men: Men, target?: number): GameState {
  const d = structuredClone(s);
  const t = turnOf(d);
  const from = t.dale(side);
  const x = t.peek(to).buildings.find(b => (target === undefined ? prizes(t.peek(to), aim, men)[0]?.b.id === b.id : b.id === target));
  if (!x) return s;
  callUp(from, men, null);
  sendBand(t, side, to, aim, men, x.id);
  return d;
}
const until = (s: GameState, done: (s: GameState) => boolean, most: number, at: string, step = 10): GameState => {
  for (let k = 0; k < most && !done(s); k += step) { s = processAction(s, { type: 'ADVANCE', ticks: step }); invariants(s, at); }
  return s;
};
/** What may never change hands without a book: every load there is, on the land or on a raider's back. */
const loadsIn = (s: GameState) => dales(s).reduce((n, d) => n + GOODS.reduce((k, g) => k + d.book[g].open + d.book[g].made + d.book[g].in - d.book[g].used - d.book[g].sold, 0), 0) + s.war!.bands.reduce((n, b) => n + b.loot.reduce((k, l) => k + l[1], 0), 0);
const ready = (s: GameState, men: Men): GameState => processAction(processAction(s, { type: 'LEVY', men, manors: null }), { type: 'ADVANCE', ticks: 80 });
const TWELVE: Men = { bill: 8, bow: 2, horse: 2 };

section('war: a refusal and a legal case for every order', () => {
  const s = freeze(armed('war'));
  const same = (a: GameAction, what: string, on = s) => { check(processAction(on, a) === on, `refused: ${what}`); check((refusal(on, a) ?? '').length > 5, `says why: ${what}`); };
  const legal = (a: GameAction, what: string, on = s): GameState => {
    check(refusal(on, a) === null, `allowed: ${what} (${refusal(on, a)})`);
    const t = freeze(processAction(on, a));
    check(t !== on && t.orders === on.orders + 1, `done: ${what}`);
    invariants(t, what);
    check(wholeNumbers(t, 'state'), `${what}: whole numbers`);
    return t;
  };
  const quiet = freeze(processAction(fresh('quiet', { ...HOUSES, conflict: false }), { type: 'ADVANCE', ticks: 10 }));
  const all: GameAction[] = [{ type: 'LEVY', men: TWELVE, manors: null }, { type: 'STAND_DOWN' }, { type: 'POST', node: -1 }, { type: 'POSTURE', posture: 'none' }, { type: 'SHUT', shut: true }, { type: 'RAID', house: 1, target: 1, men: TWELVE, aim: 'lift' }, { type: 'CHASE', band: 1, men: TWELVE }, { type: 'RELIEVE', siege: 0, men: TWELVE }, { type: 'RECALL', band: 1 }, { type: 'SETTLE', house: 1 }, { type: 'ARBITRATE', house: 1 }];
  for (const a of all) same(a, `${a.type} where there is no war`, quiet);
  for (const k of WAR_BUILDINGS) { same({ type: 'PLACE', kind: k, node: spotFor(quiet, 'cottage') }, `${k} where there is no war`, quiet); const n = spotFor(s, k, 60); if (n >= 0) legal({ type: 'PLACE', kind: k, node: n }, `place ${k}`); }
  same({ type: 'RAISE', id: s.buildings.find(b => b.kind === 'butts')!.id }, 'raise the butts');
  // Levies.
  for (const men of [noMen(), { bill: -1, bow: 0, horse: 0 }, { bill: 1.5, bow: 0, horse: 0 }, { bill: 400, bow: 0, horse: 0 }, null as never, { bill: 'x' } as never]) same({ type: 'LEVY', men, manors: null }, `a levy of ${JSON.stringify(men)}`);
  same({ type: 'LEVY', men: { bill: 0, bow: 0, horse: 9 }, manors: null }, 'more horse than ponies');
  same({ type: 'LEVY', men: { bill: 2, bow: 0, horse: 0 }, manors: [] }, 'out of no manors');
  same({ type: 'LEVY', men: { bill: 2, bow: 0, horse: 0 }, manors: [s.realm!.houses[0].dale.holds![0]] }, 'out of somebody else’s manor');
  const bare = freeze({ ...s, buildings: s.buildings.map((b, i) => (i ? b : { ...b, stock: { ...b.stock, arms: 0 } })), book: { ...s.book, arms: { ...s.book.arms, used: s.book.arms.used + s.buildings[0].stock.arms } } });
  same({ type: 'LEVY', men: { bill: 2, bow: 0, horse: 0 }, manors: null }, 'bills with no arms in store', bare);
  same({ type: 'LEVY', men: TWELVE, manors: null }, 'a hamlet’s levy', freeze({ ...s, tier: 0 }));
  const up = legal({ type: 'LEVY', men: TWELVE, manors: null }, 'a levy');
  check(totalHands(up) === totalHands(s) - 12 && s.ponies - up.ponies === 2, 'twelve hands and two ponies fewer');
  // Where they stand.
  same({ type: 'STAND_DOWN' }, 'send nobody home');
  same({ type: 'POST', node: s.buildings[0].node }, 'post nobody');
  same({ type: 'POST', node: -1 }, 'to the hall, where they are', up);
  same({ type: 'POST', node: 1e6 }, 'off the map', up);
  same({ type: 'POST', node: mapOf(s).seats[1] }, 'on another’s land', up);
  const posted = legal({ type: 'POST', node: s.flags[5].node }, 'post them', up);
  legal({ type: 'POST', node: -1 }, 'and back', posted);
  const home = legal({ type: 'STAND_DOWN' }, 'send them home', up);
  check(home.ponies === s.ponies && home.book.arms.used === s.book.arms.used && inStore(home, 'arms') === inStore(s, 'arms') && inStore(home, 'timber') === inStore(s, 'timber') && count(home.guard!.men) === 0, 'and everything they carried is back');
  // What is done unasked.
  same({ type: 'POSTURE', posture: 'stand' }, 'the posture they have');
  same({ type: 'POSTURE', posture: 'flee' as never }, 'no such posture');
  legal({ type: 'POSTURE', posture: 'hide' }, 'hide');
  legal({ type: 'POSTURE', posture: 'none' }, 'neither');
  const open = freeze({ ...s, buildings: s.buildings.filter(b => b.kind !== 'pele') });
  if (!s.buildings.some(b => b.kind === 'hall' && b.level > 2)) { same({ type: 'POSTURE', posture: 'hide' }, 'hide with no tower', open); same({ type: 'SHUT', shut: true }, 'shut up with no tower', open); }
  const shut = legal({ type: 'SHUT', shut: true }, 'shut up');
  check(busyHands(shut) === 0 && totalHands(shut) === 0, 'and nobody is at work');
  check(shut.buildings.filter(b => b.up && RULES[b.kind].staff > 0).every(b => whyBuilding(shut, b).tone === 'stuck' && /tower/.test(whyBuilding(shut, b).text)), 'and every workplace says why');
  same({ type: 'SHUT', shut: true }, 'shut twice', shut);
  same({ type: 'SHUT', shut: false }, 'open what is open');
  same({ type: 'LEVY', men: TWELVE, manors: null }, 'a levy out of a shut tower', shut);
  legal({ type: 'SHUT', shut: false }, 'open again', shut);
  // Raids.
  const house = [1, 2].find(k => raidTargets(s, k).length > 0)!;
  const target = raidTargets(s, house)[0].id;
  const raid = (x: Partial<Extract<GameAction, { type: 'RAID' }>>): GameAction => ({ type: 'RAID', house, target, men: TWELVE, aim: 'lift', ...x });
  same(raid({}), 'a raid with nobody under arms');
  same(raid({ house: 7 }), 'a raid on nobody', up); same(raid({ target: -1 }), 'a raid on nothing', up); same(raid({ men: noMen() }), 'a raid by nobody', up); same(raid({ men: { ...TWELVE, bill: 9 } }), 'by more than there are', up);
  same(raid({ aim: 'chase' as never }), 'to do what is no raid', up); same(raid({ aim: 'burn', target: dales(s)[house].buildings[0].id }), 'to burn a hall', up); same(raid({ aim: 'siege', target: dales(s)[house].buildings.find(b => b.kind === 'cottage')!.id }), 'to besiege a cottage', up);
  same(raid({}), 'before 1351', freeze({ ...up, tick: 5 * YEAR }));
  const as = (h: Partial<GameState['realm'] extends infer R ? (R extends { houses: (infer H)[] } ? H : never) : never>) => freeze({ ...up, realm: { ...up.realm!, houses: up.realm!.houses.map((x, k) => (k === house - 1 ? { ...x, ...h } : x)) } });
  same(raid({}), 'against your own kin', as({ wed: 100 })); same(raid({}), 'against a house that is gone', as({ failed: true })); same(raid({}), 'against a hamlet', as({ dale: { ...dales(up)[house], tier: 0 } }));
  const out = legal(raid({}), 'a raid', up);
  same(raid({ men: { bill: 1, bow: 0, horse: 0 } }), 'two raids at once', processAction(up, raid({ men: { ...TWELVE, bill: 6 } })));
  const id = out.war!.bands[0].id;
  same({ type: 'RECALL', band: -4 }, 'call back nobody', out);
  const back = legal({ type: 'RECALL', band: id }, 'call them back', out);
  check(back.war!.bands.length === 0 && count(back.guard!.away) === 0, 'those still in the yard are home at once');
  const far = until(out, x => x.war!.bands[0]?.stage === 'out' && x.war!.bands[0].i > 4, 600, 'on the road');
  same({ type: 'RECALL', band: id }, 'call them back twice', freeze(processAction(far, { type: 'RECALL', band: id })));
  // Chases and reliefs.
  const men4: Men = { bill: 6, bow: 0, horse: 0 };
  const hunted = until(against(up, 3 - house, 0, 'lift', men4), x => x.war!.bands.some(b => b.seen > 0), 2000, 'they come');
  const foe = hunted.war!.bands.find(b => b.side > 0);
  check(!!foe, 'a band is seen coming');
  if (foe) {
    freeze(hunted);
    same({ type: 'CHASE', band: 999999, men: hunted.guard!.men }, 'ride after nobody', hunted); same({ type: 'CHASE', band: foe.id, men: noMen() }, 'ride with nobody', hunted);
    const chase = legal({ type: 'CHASE', band: foe.id, men: hunted.guard!.men }, 'ride after them', hunted);
    check(chase.war!.bands.some(b => b.side === 0 && b.aim === 'chase'), 'and they are after them');
  }
  same({ type: 'RELIEVE', siege: 0, men: TWELVE }, 'relieve what is not besieged', up); same({ type: 'RELIEVE', siege: 0.5, men: TWELVE }, 'half a siege', up);
  const pele = s.buildings.find(b => b.kind === 'pele')!;
  const held = freeze(until(against({ ...s, guard: { ...s.guard!, posture: 'none' } }, house, 0, 'siege', { bill: 10, bow: 4, horse: 0 }, pele.id), x => x.war!.sieges.length > 0 && x.war!.bands[0].stage === 'sit', 4000, 'they sit down'));
  check(held.war!.sieges.length === 1, 'the tower is besieged');
  if (held.war!.sieges.length) {
    same({ type: 'DEMOLISH', id: pele.id }, 'pull down a besieged tower', held);
    const called = freeze(ready(held, TWELVE));
    const gone = legal({ type: 'RELIEVE', siege: 0, men: called.guard!.men }, 'march to its relief', called);
    const after = until(gone, x => !x.war!.fights.length && !x.war!.bands.some(b => b.side === 0), 3000, 'the relief');
    check(after.war!.reports.some(r => /Your men have (beaten|broken)/.test(r.text)), 'and it comes to blows');
  }
  // Peace.
  same({ type: 'SETTLE', house: 1 }, 'settle no feud'); same({ type: 'ARBITRATE', house: 1 }, 'judge no feud'); same({ type: 'SETTLE', house: 9 }, 'settle with nobody');
  const feud = (f: Partial<Feud>) => freeze({ ...s, war: { ...s.war!, feuds: [{ house: 1, cause: 'They burnt you out at Boot in 1350', since: 100, heat: 40, done: { dead: 1, burnt: 1, lifted: 2 }, had: { dead: 0, burnt: 0, lifted: 0 }, truce: 0, judged: 0, ...f }] } });
  const owing = feud({});
  check(termsOf(owing, 1)!.pence === 480 + 120 + 48 && termsOf(owing, 1)!.youPay, 'a dead man is £2, a burnt building 10s, a lifted beast 2s');
  const settled = legal({ type: 'SETTLE', house: 1 }, 'pay for peace', owing);
  check(settled.silver === owing.silver - 648 && dales(settled)[1].silver === dales(owing)[1].silver + 648 && settled.war!.feuds[0].truce > s.tick, 'and it is paid, and kept');
  same({ type: 'SETTLE', house: 1 }, 'settle it twice', settled); same({ type: 'ARBITRATE', house: 1 }, 'judge what is settled', settled); same({ type: 'SETTLE', house: 1 }, 'settle in hot blood', feud({ heat: 95 }));
  same({ type: 'SETTLE', house: 1 }, 'settle with an empty box', freeze({ ...owing, silver: 5 }));
  same(raid({ house: 1, target: raidTargets(s, 1)[0]?.id ?? 1 }), 'a raid in a truce', freeze({ ...up, war: { ...up.war!, feuds: settled.war!.feuds } }));
  const asked = legal({ type: 'ARBITRATE', house: 1 }, 'ask Percy', owing);
  same({ type: 'ARBITRATE', house: 1 }, 'ask him twice', asked); same({ type: 'SETTLE', house: 1 }, 'settle what is before him', asked); same({ type: 'ARBITRATE', house: 1 }, 'ask him with an ill name', freeze({ ...owing, realm: { ...s.realm!, standing: 3 } }));
  const judged = until(asked, x => !x.war!.feuds[0]?.judged, 1300, 'Percy thinks', 50);
  check(judged.war!.reports.some(r => /Percy has given his word/.test(r.text)), 'and in two quarter days at most he has given his word');
});

section('war: a levy is what was said of it', () => {
  let close = 0; let of = 0;
  for (let i = 0; i < (deep ? 10 : 2); i++) {
    const s = armed(['war', 'arms'][i] ?? `levy${i}`);
    const l = manorsOf(s);
    for (const manors of [null, s.holds!.filter(id => s.buildings.some(b => b.adults > 0 && l.of[b.node] === id)).slice(0, 1)]) {
      const most = mostMen(s, manors);
      for (const a of ['bill', 'bow', 'horse'] as const) {
        check(most[a] === 0 || refusal(s, { type: 'LEVY', men: { ...noMen(), [a]: most[a] }, manors }) === null, `levy${i}: the most ${a} there are said to be can be called`);
        check(refusal(s, { type: 'LEVY', men: { ...noMen(), [a]: most[a] + 1 }, manors }) !== null, `levy${i}: and not one more`);
      }
      for (const n of [2, 5, 9, 16]) {
        const men = { bill: Math.min(n, most.bill), bow: 0, horse: 0 };
        if (!men.bill) continue;
        const f = levyForecast(s, men, manors);
        const t = processAction(s, { type: 'LEVY', men, manors });
        check((f !== null) === (t !== s), `levy${i}: a cost is told of an order that can be given, and of no other`);
        if (!f || t === s) continue;
        const was = jobsHeld(s).length; const now = jobsHeld(t).length;
        check(was - now === f.leaves.reduce((k, x) => k + x.hands, 0) && f.free + was - now === men.bill, `levy${i}: as many leave their work as was said`);
        for (const x of f.leaves) check(jobsHeld(s).filter(j => j.kind === x.kind).length - jobsHeld(t).filter(j => j.kind === x.kind).length === x.hands, `levy${i}: and the same ones (${x.kind})`);
        for (const x of f.needs) check(inStore(s, x.good) - inStore(t, x.good) === x.n && inStore(s, x.good) === x.have, `levy${i}: they draw what was said`);
        check(s.silver - t.silver === f.pay, `levy${i}: and are paid what was said`);
        if (manors) check(t.guard!.from.every(([id]) => manors.includes(l.of[t.buildings.find(b => b.id === id)!.node])), `levy${i}: and come out of the manors named`);
      }
      check(levyForecast(s, { bill: 900, bow: 0, horse: 0 }, manors) === null && levyForecast(s, noMen(), manors) === null, `levy${i}: nothing is told of what cannot be`);
    }
    // The harvest, on the dale alone.
    const d = { ...s, realm: null, war: null };
    const to = Math.floor(s.tick / YEAR) * YEAR + 3 * SEASON - 1;
    const corn = (x: GameState) => x.book.oats.made + x.book.barley.made;
    for (const n of [6, 14, 24]) {
      const f = levyForecast(s, { bill: n, bow: 0, horse: 0 }, null);
      if (!f) continue;
      const e = draft(d);
      callUp(e, { bill: n, bow: 0, horse: 0 }, null);
      const lost = corn(run(d, to - d.tick)) - corn(run(e, to - d.tick));
      of++;
      if (Math.abs(lost - f.harvest) <= Math.max(2, f.harvest / 10)) close++;
    }
  }
  check(close >= of - 1, `what the harvest loses is what was said, but for one at most (${close} of ${of})`);
});

section('war: gates once shut are not shut for ever', () => {
  const s = armed('arms');
  for (const posture of ['none', 'stand', 'hide'] as const) {
    const p = posture === 'stand' ? s : processAction(s, { type: 'POSTURE', posture });
    const alone = until(processAction(p, { type: 'SHUT', shut: true }), x => !x.guard!.shut, 2400, `shut for nothing, ${posture}`, 50);
    check(!alone.guard!.shut, `${posture}: shut with nobody in sight, they open again`);
    check(alone.news.some(n => /gates are opened/.test(n.text)), `${posture}: and it is told`);
    let t = until(against(p, 1, 0, 'lift', { bill: 6, bow: 0, horse: 0 }), x => x.war!.bands.some(b => b.seen > 0), 2500, `they come, ${posture}`);
    const by = processAction(t, { type: 'SHUT', shut: true });
    t = by === t ? t : by;
    t = until(t, x => !x.war!.bands.some(b => b.against === 0), 4000, `they go, ${posture}`, 100);
    t = processAction(t, { type: 'ADVANCE', ticks: 200 });
    check(!t.guard!.shut && busyHands(t) > 0, `${posture}: when they are gone the gates open and there is work done`);
  }
});

section('war: raids played out', () => {
  let n = 0; let home = 0;
  for (let i = 0; i < (deep ? 8 : 2); i++) {
    const s = armed(['war', 'arms'][i] ?? `raids${i}`);
    for (const house of [1, 2, 3]) for (const [k, aim] of (['lift', 'burn', 'siege'] as const).entries()) {
      if (!deep && i && house !== 2) continue;
      const u = ready(s, { bill: 8 + k * 2, bow: 2, horse: 2 });
      const x = raidTargets(u, house)[k];
      if (aim === 'siege') {
        // Give them a tower to be shut up in, and for one house in two nothing to eat in it.
        const d = dales(u)[house];
        const hall = d.buildings[0];
        hall.level = 3;
        if (house % 2) for (const b of d.buildings) for (const g of GOODS) { d.book[g].used += b.stock[g] + (b.pile?.[g] ?? 0) + b.out.filter(y => y === g).length; b.stock[g] = 0; if (b.pile) b.pile[g] = 0; b.out = b.out.filter(y => y !== g); }
      }
      const target = aim === 'siege' ? dales(u)[house].buildings[0].id : x?.id ?? -1;
      const a: GameAction = { type: 'RAID', house, target, men: u.guard!.men, aim };
      if (refusal(u, a) !== null) continue;
      const before = loadsIn(u);
      let t = processAction(u, a);
      check(loadsIn(t) === before, 'nothing is made or lost by setting out');
      t = until(t, y => !y.war!.bands.some(b => b.side === 0), 5000, `raids${i} ${house} ${aim}`, deep ? 50 : 100);
      n++;
      if (!t.war!.bands.some(b => b.side === 0)) home++;
      check(count(t.guard!.away) === 0, `raids${i}: everybody who lived is home`);
      check(t.war!.reports.length > 0, `raids${i}: and it is told`);
    }
  }
  check(n > 5 && home === n, `every band comes home or is buried (${home} of ${n})`);
});

section('war: land taken, roofs burnt, and the year 1388', () => {
  const s = armed('war');
  const l = manorsOf(s);
  // A tower with nothing in the larder and nothing in the dale's stores, in a manor that is nobody's seat.
  const bare = (d: GameState) => { for (const b of d.buildings) for (const g of GOODS) { d.book[g].used += b.stock[g] + (b.pile?.[g] ?? 0) + b.out.filter(y => y === g).length; b.stock[g] = 0; if (b.pile) b.pile[g] = 0; b.out = b.out.filter(y => y !== g); } };
  const outlying = (d: GameState) => d.buildings.find(b => b.up && l.manors[l.of[b.node]].seat < 0 && b.kind !== 'cottage' && b.kind !== 'bridge' && b.kind !== 'farm' && b.staff === 0)
    ?? d.buildings.find(b => b.up && l.manors[l.of[b.node]].seat < 0 && b.kind !== 'cottage' && b.kind !== 'bridge' && b.kind !== 'farm');
  let tried = 0;
  for (const [by, from] of [[0, 1], [0, 2], [0, 3], [1, 0], [2, 0]]) {
    const u = structuredClone(ready(s, { bill: 12, bow: 4, horse: 0 }));
    u.guard!.posture = 'none';
    const d = dales(u)[from];
    const x = outlying(d);
    if (!x) continue;
    tried++;
    bare(d);
    Object.assign(x, { kind: 'pele', level: 1, staff: 0, sown: 0, eat: 0, fields: [], due: -1 });
    d.walkers = d.walkers.filter(w => w.role === 'carrier' || w.to !== x.id);
    const id = l.of[x.node];
    const place = l.manors[id].name;
    let t: GameState = by === 0 ? processAction(u, { type: 'RAID', house: from, target: x.id, men: u.guard!.men, aim: 'siege' }) : against(u, by, 0, 'siege', { bill: 12, bow: 2, horse: 0 }, x.id);
    check(t !== u, `${by} against ${from}: they set out to besiege ${place}`);
    let bread = 0;
    t = until(t, y => { bread++; return y.realm!.owner[id] === by || (bread > 5 && !y.war!.bands.some(b => b.aim === 'siege')); }, 4000, `siege of ${place}`, 20);
    if (t.realm!.owner[id] !== by) { check(t.war!.reports.length > 0, `${place}: they were beaten off, or went home, and it is told`); continue; }
    check(t.war!.taken.some(q => q.manor === id && q.by === by) && (by !== 0 || t.realm!.gained.taken === 1), `${place} is taken, and Percy knows of it`);
    check(t.war!.feuds.some(f => f.house === (by || from)), 'and there is a feud');
    if (by === 0) check(t.realm!.standing < u.realm!.standing - 10, 'and your standing is the less for it');
    t = until(t, y => !y.war!.taken.length, 2 * YEAR, `after the fall of ${place}`, 100);
    check(!t.war!.taken.length, 'within the year or so he has ordered it back, or let it lie');
  }
  check(tried >= 3, `sieges were tried (${tried})`);
  // And taken from you, with men of yours out of its cottages under arms at the time.
  const orders = new Set<string>();
  for (let k = 0; k < 6; k++) {
    const q = structuredClone(ready(s, { bill: 14, bow: 4, horse: 2 }));
    q.war!.rng += k * 7919;
    const seat = l.of[q.buildings[0].node];
    const cot = q.guard!.from.map(([b]) => l.of[q.buildings.find(y => y.id === b)!.node]).find(m => m !== seat);
    const id = cot ?? q.holds!.find(m => m !== seat)!;
    const men = count(q.guard!.men);
    takeManor(turnOf(q), id, 1, 0);
    invariants(q, 'a manor lost');
    check(q.realm!.owner[id] === 1 && (cot === undefined || count(q.guard!.men) < men), 'the land is theirs, and its men with it');
    const after = until(q, y => !y.war!.taken.length, 2 * YEAR, 'after a manor lost', 100);
    orders.add(after.realm!.owner[id] === 0 ? 'given back' : 'kept');
  }
  check(orders.size === 2, `Percy orders land given back sometimes, and sometimes lets it lie (${[...orders]})`);
  // Burnt out.
  const u = structuredClone(s);
  const c = u.buildings.find(b => b.kind === 'cottage' && b.homes > 0)!;
  const hands = c.adults;
  burnDown(u, c);
  invariants(u, 'a cottage burnt');
  check(!c.up && c.adults === hands && /Burnt by raiders/.test(whyBuilding(u, c).text), 'its people live, and it says what befell it');
  let t: GameState = u;
  t = until(t, y => { const b = y.buildings.find(k => k.id === c.id)!; return b.up || b.adults === 0; }, 2 * YEAR, 'homeless', 100);
  const then = t.buildings.find(b => b.id === c.id)!;
  check(then.up || then.adults === 0, 'they have a roof again, or another’s, or have gone');
  // The year of Otterburn.
  const o = structuredClone(s);
  const shift = 43 * YEAR + 2 * SEASON + 150 - o.tick;
  check((o.tick + shift) % YEAR === 2 * SEASON + 150, 'the day');
  o.tick += shift;
  const w = turnOf(o);
  peaceTurn(w);
  check(o.war!.bands.some(b => b.side === RIDERS && count(b.men) >= 6), 'in 1388 the riders come, and in strength');
});

/** What an outside hand may do to a dale in a test and still leave its books true: goods put in its hall, or taken out of everywhere. */
const stock = (d: GameState, g: (typeof GOODS)[number], n: number): void => { d.buildings[0].stock[g] += n; d.book[g].open += n; };
/** Riders come down on a dale, against a building of the test's choosing. */
function ridersAt(s: GameState, n: number, aim: 'lift' | 'burn', x: Building): GameState {
  const d = structuredClone(s);
  sendRiders(turnOf(d), 0, x, n, aim);
  return d;
}
const FOOD_KINDS: readonly Kind[] = ['farm', 'mill', 'bakehouse', 'fishery', 'vaccary', 'meadow', 'peat', 'watch'];
const noPosture = (s: GameState): GameState => { const d = structuredClone(s); d.guard!.posture = 'none'; return d; };

section('war: what is taken is told', () => {
  const s = noPosture(armed('arms'));
  // The hall and the stores full, so that there is something at every door.
  for (const g of ['cloth', 'iron', 'bread'] as const) for (const b of s.buildings) if (b.up && (b.kind === 'store' || b.kind === 'hall' || b.kind === 'vaccary')) { b.stock[g] += 6; s.book[g].open += 6; }
  const x = s.buildings.find(b => b.kind === 'store' && b.up) ?? s.buildings[0];
  const n = households(s);
  let t = ridersAt(s, 12, 'lift', x);
  check(t.war!.bands.length === 1, 'riders set out');
  t = until(t, y => !y.war!.bands.length, 5000, 'riders and nobody stirring', 50);
  const r = t.guard!.raid!;
  const loads = (l: readonly [string, number][]) => l.reduce((k, y) => k + y[1], 0);
  check(r && loads(r.taken) > 0 && loads(r.taken) <= 24 && r.won.length === 0, `they had what they could carry, and no more (${r && loads(r.taken)})`);
  check(GOODS.every(g => loadsOf(r, 'taken', g) <= t.book[g].sold && loadsOf(r, 'lost', g) <= t.book[g].used), 'and every load of it is in the book as well');
  check(t.guard!.shy === undefined || t.guard!.shy > s.tick, 'word goes round when nobody stirs');
  check((t.guard!.shy ?? 0) > t.tick, 'and nobody will settle here for a while');
  check(t.news.some(y => /nobody stirred against them/.test(y.text)), 'which is told');
  check(households(t) <= n + 1, 'nobody does');
  const empty = t.buildings.find(b => b.kind === 'cottage' && b.up && b.homes === 0);
  if (empty) check(/Nobody will settle here/.test(whyBuilding(t, empty).text), 'and an empty cottage says so');
  t = until(t, y => (y.accounts[y.accounts.length - 1]?.tick ?? 0) > t.tick, YEAR + 100, 'to Michaelmas', 100);
  const a = t.accounts[t.accounts.length - 1];
  check(/Raiders had \d+ loads? of us/.test(a.raids ?? ''), `the reeve puts it in his account (${a.raids})`);
  for (const l of a.stock) check(l.had + l.made + l.in - l.used - l.sold === l.left && (l.taken ?? 0) <= l.sold && (l.lost ?? 0) <= l.used && (l.won ?? 0) <= l.in, `the account balances with ${l.good} told apart`);
  check(isDeepStrictEqual(migrateState(JSON.parse(JSON.stringify(packState(t)))), JSON.parse(JSON.stringify(t))), 'and it is saved so');
});

section('war: a beacon, and what it is worth', () => {
  const s = until(processAction(noPosture(armed('war')), { type: 'FIRST', id: armed('war').buildings.find(b => b.kind === 'watch')!.id, first: true }), y => y.buildings.some(b => b.kind === 'watch' && b.staff > 0), 1500, 'somebody on watch');
  check(s.buildings.some(b => b.kind === 'watch' && b.staff > 0), 'somebody is on watch');
  const x = s.buildings.find(b => b.kind === 'vaccary' && b.up) ?? s.buildings.find(b => b.kind === 'store' && b.up) ?? s.buildings[0];
  const dark = structuredClone(s);
  for (const b of dark.buildings) if (b.kind === 'watch') b.on = false;
  const seenAt = (d: GameState) => { const t = until(ridersAt(d, 8, 'lift', x), y => !y.war!.bands.length || y.war!.bands[0].seen > 0, 3000, 'who sees them'); return t.war!.bands[0]?.seen ?? 0; };
  const [lit, unlit] = [seenAt(s), seenAt(dark)];
  check(lit > 0 && unlit > 0 && unlit - lit >= 200, `a beacon sees riders on the fell, long before they are on the land (${lit - s.tick} against ${unlit - s.tick})`);
  // With that warning, and somebody stirring, the beasts are away before they come.
  const byre = s.buildings.find(b => b.kind === 'vaccary' && b.up);
  if (byre) {
    const d = structuredClone(s);
    d.guard!.posture = 'stand';
    const t = turnOf(d);
    const b = sendRiders(t, 0, byre, 8, 'lift')!;
    Object.assign(b, { stage: 'work', path: [b.path[b.path.length - 1]], i: 0, t1: d.tick, seen: d.tick - 600 });
    const men = ready(d, { bill: 2, bow: 0, horse: 0 });
    const after = processAction(men, { type: 'ADVANCE', ticks: 10 });
    check((after.war!.bands[0]?.beasts ?? 0) === 0, 'no beast is lifted that was driven off in time');
  }
});

section('war: the news says who is in the tower, and who is not', () => {
  const s = armed('war');
  const pele = s.buildings.find(b => b.kind === 'pele')!;
  const with_ = (levels: { pele: number; hall: number }): GameState => {
    const d = structuredClone(s);
    d.buildings[0].level = levels.hall;
    const p = d.buildings.find(b => b.id === pele.id)!;
    if (levels.pele) p.level = levels.pele; else d.buildings = d.buildings.filter(b => b !== p);
    return d;
  };
  const x = s.buildings.find(b => b.kind === 'store' && b.up) ?? s.buildings[0];
  const said = new Set<string>();
  // One small tower, a tall one with room for all, a strong hall by itself, and a hall and a tower.
  for (const levels of [{ pele: 1, hall: 1 }, { pele: 9, hall: 1 }, { pele: 0, hall: 3 }, { pele: 1, hall: 3 }, { pele: 9, hall: 3 }]) for (const how of ['word', 'hide', 'stand'] as const) {
    let t = with_(levels);
    if (how === 'word') t = processAction(t, { type: 'SHUT', shut: true });
    else {
      t.guard!.posture = how;
      // Those told to stand have nothing to stand with, and shut the gates at the last.
      for (const b of t.buildings) for (const g of ['arms', 'timber'] as const) { t.book[g].used += b.stock[g]; b.stock[g] = 0; }
      for (const g of ['arms', 'timber'] as const) t.trade[g].buy = 0;
      t = ridersAt(t, 12, 'lift', x);
      for (let k = 0; k < 250 && !t.guard!.shut; k++) t = processAction(t, { type: 'ADVANCE', ticks: 10 });
    }
    const at = `${how}, tower ${levels.pele}, hall ${levels.hall}`;
    const who = sheltered(t);
    const people = t.buildings.reduce((n, b) => n + b.adults, 0);
    const news = t.news.filter(n => /gates are shut/.test(n.text)).pop()?.text ?? '';
    said.add(`${who.without > 0}`);
    check(t.guard!.shut && news.startsWith(who.says), `${at}: the news says what the console does (${news} | ${who.says})`);
    check(who.within === Math.min(people, 24 * (levels.pele + (levels.hall > 2 ? levels.hall : 0))) && who.within + who.without === people, `${at}: as many as there is room for (${who.within} of ${people})`);
    check(/Everybody/.test(news) === (who.without === 0) && (who.without === 0 || (news.includes(`with ${who.within} in`) && /woods/.test(news))), `${at}: everybody only when it is everybody`);
    check(/towers/.test(news) === (levels.pele > 0 && levels.hall > 2), `${at}: one tower or two`);
  }
  check(said.size === 2, 'with room for all, and without');
});

section('war: a beacon keeps raiders from a house that could beat them', () => {
  const s = processAction(armed('war'), { type: 'ADVANCE', ticks: 10 });
  const x = s.buildings.find(b => b.kind === 'store' && b.up) ?? s.buildings[0];
  // Of so many bands: how many went back without coming down, and whether anybody was called for them or lost anything.
  const gone = (d: GameState, of: number): number => {
    let n = 0;
    for (let k = 0; k < of; k++) {
      const e = ridersAt(d, 8, 'lift', x);
      e.war!.rng += k * 104729;
      const t = processAction(e, { type: 'ADVANCE', ticks: 260 });
      if (!t.war!.bands.some(b => b.stage === 'out')) { n++; check(count(t.guard!.men) === 0 && t.guard!.dead === d.guard!.dead && t.war!.reports.some(q => /thought better of it/.test(q.text)), 'nobody was called for them, and it is told why they went'); }
    }
    return n;
  };
  const strong = gone(s, 12);
  check(strong > 2 && strong < 12, `riders who see the beacon burning over a strong house often go home, and not always (${strong} of 12)`);
  const dark = structuredClone(s);
  for (const b of dark.buildings) if (b.kind === 'watch') b.on = false;
  check(gone(dark, 4) === 0, 'with no beacon alight they come');
  check(gone(noPosture(s), 4) === 0, 'and to a house that will do nothing');
  const weak = structuredClone(s);
  for (const g of ['arms', 'timber'] as const) for (const b of weak.buildings) { weak.book[g].used += b.stock[g]; b.stock[g] = 0; }
  check(gone(weak, 4) === 0, 'and to one with nothing to put in its men’s hands');
});

section('war: a raid’s chance is told by what they will have time to do', () => {
  for (const seed of ['war', 'arms']) {
    const s = armed(seed);
    for (const house of [1, 2]) for (const x of raidTargets(s, house).slice(0, 6)) {
      const f = raidForecast(s, house, x.id, TWELVE, 'lift');
      if (!f || !(f.beasts || f.loot.length)) continue;
      const with_ = (dale: Partial<GameState>, men = TWELVE) => raidForecast({ ...s, realm: { ...s.realm!, houses: s.realm!.houses.map((h, k) => (k === house - 1 ? { ...h, dale: { ...h.dale, ...dale } } : h)) } }, house, x.id, men, 'lift')!;
      const d = dales(s)[house];
      const blind = with_({ holds: [], buildings: d.buildings.filter(b => b.kind !== 'watch' && b.kind !== 'pele' && !(b.kind === 'hall' && b.level > 2)) });
      check(blind.odds >= 90 && blind.guard === 0, `${seed}: nobody is called against what is seen too late (${blind.odds})`);
      check(f.odds <= blind.odds, `${seed}: and being looked for is never better (${f.odds})`);
      const few = with_({}, { bill: 2, bow: 0, horse: 0 });
      check(few.odds <= f.odds + 8, `${seed}: nor is going with fewer (${few.odds} against ${f.odds})`);
    }
  }
});

section('war: a man on foot carries half what a pony does', () => {
  const s = armed('war');
  const hall = structuredClone(s.buildings[0]);
  hall.stock.cloth += 60;
  const n = (men: Men, driven = false) => takings(s, hall, men, driven).loot.reduce((k, l) => k + l[1], 0);
  check(n({ bill: 8, bow: 2, horse: 0 }) === 5 && n({ bill: 0, bow: 0, horse: 10 }) === 10 && n({ bill: 5, bow: 0, horse: 2 }) === 5, 'half a load to a man, and a load to a pony');
  check(n({ bill: 8, bow: 2, horse: 0 }, true) === 2 && n({ bill: 0, bow: 0, horse: 10 }, true) === 5, 'and half of that where the best was hidden');
  const byre = { ...hall, kind: 'vaccary' as const, level: 1, fire: 0 };
  check(takings(s, byre, { bill: 6, bow: 0, horse: 0 }).beasts === 4, 'but beasts walk by themselves');
});

section('war: every answer has its reason', () => {
  const s = armed('war');
  // Pulled down and built again: the first tower a dale has.
  const old = s.buildings.find(b => b.kind === 'pele')!;
  const bare = processAction(s, { type: 'DEMOLISH', id: old.id });
  let up = processAction(bare, { type: 'PLACE', kind: 'pele', node: old.node });
  check(up !== bare, 'a tower is begun');
  up = joinUp(up, up.buildings[up.buildings.length - 1].flag, false);
  up = until(up, y => y.buildings.some(b => b.kind === 'pele' && b.up), 2400, 'a first tower', 50);
  check(up.buildings.some(b => b.kind === 'pele' && b.up) && up.guard!.posture === 'stand', 'the first tower does not change what is to be done');
  // The beasts of a byre no tower covers.
  const p = structuredClone(processAction(s, { type: 'PLACE', kind: 'vaccary', node: spotFor(s, 'vaccary', 60) }));
  const byre = p.buildings[p.buildings.length - 1];
  if (byre.kind !== 'vaccary') { check(false, 'there is a vaccary'); return; }
  Object.assign(byre, { up: true, done: 0, due: -1 });
  const had = (posture: 'hide' | 'stand', shut: boolean) => takings({ ...s, guard: { ...s.guard!, posture, shut, stowed: posture === 'hide' } }, { ...byre, fire: 0 }, 12).beasts;
  check(had('hide', true) === 0, 'those told to shut up have their beasts in before they bar the gate');
  const full = s.buildings[0];
  check(takings({ ...s, guard: { ...s.guard!, shut: true, stowed: true } }, full, 12).loot.length === 0 && takings(s, full, 12).loot.length > 0, 'and whatever can be carried');
  check(had('stand', true) > 0 && had('hide', false) > 0, 'those who meant to stand, and those whose gates are open, have not');
  const by = processAction(s, { type: 'SHUT', shut: true });
  check(by.guard!.stowed === true && takings(by, by.buildings[0], 12).loot.length === 0, 'and so have those shut up by your own word');
  const t = processAction(p, { type: 'POSTURE', posture: 'hide' });
  const came = until(ridersAt(t, 8, 'lift', byre), y => y.guard!.shut || !y.war!.bands.length, 2500, 'they come to a shut gate');
  check(came.guard!.shut && /whatever could be carried is under the roof/.test(came.news.map(n => n.text).join()), 'and it says so');
  const over = until(came, y => !y.war!.bands.length, 3000, 'and go', 50);
  check(GOODS.every(g => loadsOf(over.guard!.raid, 'taken', g) === loadsOf(p.guard!.raid, 'taken', g)) && over.war!.reports.some(q => /found nothing within reach/.test(q.text)), 'they find nothing, and do not stay');
  check(over.guard!.dead === s.guard!.dead && count(over.guard!.men) === 0, 'nobody is called, and nobody dies');
});

section('war: a dale in want looks to its bread', () => {
  const s = structuredClone(armed('arms'));
  // Seven years in, silver in the box, and the food gone.
  for (const b of s.buildings) for (const g of FOODS) { s.book[g].used += b.stock[g]; b.stock[g] = 0; }
  const memo: Memo = {};
  const bare = freeze(s);
  const t = growTurn(bare, memo);
  invariants(t, 'in want');
  check(GOODS.every(g => (g === 'bread') === (t.trade[g].buy > 0)), 'the packmen are asked for bread and for nothing else');
  const idle = t.buildings.filter(b => b.up && !b.on).map(b => b.kind);
  check(idle.length > 0 && !idle.some(k => FOOD_KINDS.includes(k)), `what feeds nobody stands still (${idle.join()})`);
  check(!t.buildings.some(b => !b.up && !bare.buildings.some(q => q.id === b.id) && !FOOD_KINDS.includes(b.kind)), 'and nothing is begun that will not feed them');
  const fed = structuredClone(t);
  stock(fed, 'bread', 200);
  const u = growTurn(freeze(fed), memo);
  check(u.buildings.every(b => b.on || !RULES[b.kind].staff), 'when there is bread again everything is set going');
  check(growTurn(bare, {}, 100, false).buildings.every(b => b.on), 'a planner not told to be careful is what it was');
});

section('war: at the edges', () => {
  const s = armed('war');
  const l = manorsOf(s);
  const run2 = (t: GameState, at: string, ticks = 1500) => until(t, () => false, ticks, at, deep ? 10 : 50);
  // A tower pulled down, or lost, with everybody in it.
  const pele = s.buildings.find(b => b.kind === 'pele')!;
  const shut = processAction(s, { type: 'SHUT', shut: true });
  check(refusal(shut, { type: 'DEMOLISH', id: pele.id }) !== null, 'nobody pulls down a tower with people in it');
  const bareTower = structuredClone(shut);
  Object.assign(bareTower.buildings.find(b => b.id === pele.id)!, { kind: 'store' });
  bareTower.guard!.posture = 'hide';
  if (!bareTower.buildings.some(b => b.kind === 'hall' && b.level > 2)) { const t = until(bareTower, () => false, 60, 'no tower left'); check(!t.guard!.shut && t.guard!.posture === 'stand', 'with no tower the gates are not shut, and they stand if they can'); }
  const in1 = sheltered(shut);
  check(in1.within + in1.without === shut.buildings.reduce((n, b) => n + b.adults, 0) && (in1.without === 0) === /Everybody/.test(in1.says), `who is in and who is out is told truly (${in1.says})`);
  // A besieged tower whose manor passes to somebody else.
  const men = { bill: 10, bow: 2, horse: 0 };
  const held = until(against(noPosture(s), 1, 0, 'siege', men, pele.id), y => y.war!.sieges.length > 0, 4000, 'to the tower');
  check(held.war!.sieges.length === 1, 'a siege');
  if (held.war!.sieges.length) {
    const x = held.war!.sieges[0];
    const larder = larderOf(held, x);
    check(larder.loads === x.food && (larder.days > 0 || !x.mouths || !x.food), `a siege is told in loads and in days (${larder.loads}, ${larder.days})`);
    check(held.war!.reports.some(r => /round your/.test(r.text) && !/worth of eating/.test(r.text)), 'and in one measure');
    check(refusal(held, { type: 'ARBITRATE', house: 1 }) !== null && refusal(held, { type: 'SETTLE', house: 1 }) !== null, 'nobody makes peace with a tower shut up');
    const inside = held.guard!.pent;
    check(mostMen(held).bill <= Math.max(0, held.buildings.reduce((n, b) => n + handsOf(b), 0) - inside), 'and nobody inside answers a call');
    const d = structuredClone(held);
    const id = l.of[pele.node];
    const seat = d.buildings.map(b => l.of[b.node])[0];
    if (id !== seat) {
      takeManor(turnOf(d), id, 2, 0);
      invariants(d, 'a besieged tower lost');
      check(!d.war!.sieges.length && d.war!.bands.every(b => b.stage !== 'sit') && d.guard!.pent === 0, 'the siege is over with the land');
      check(dales(d).every(y => y.buildings.every(b => b.kind !== 'pele' || (b.eat === 0 && FOODS.every(g => b.stock[g] === 0)))), 'and nobody is left shut up in it, nor any bread');
      run2(d, 'after a besieged tower lost');
    }
    // The besiegers' house dies out behind them.
    const f = structuredClone(held);
    f.realm!.houses[0].failed = true;
    f.realm!.houses[0].dale.status = 'ended';
    const g = run2(f, 'a house gone behind its men', 2400);
    check(!g.war!.sieges.length && !g.war!.bands.some(b => b.side === 1), 'they have nobody to sit there for');
  }
  // The day it is said the food will fail is the day it does.
  let fell = 0;
  for (const bread of [3, 9, 16]) {
    const d = noPosture(s);
    for (const b of d.buildings) for (const g of FOODS) { d.book[g].used += b.stock[g]; b.stock[g] = 0; }
    stock(d, 'bread', bread - 2); stock(d, 'meal', 2);
    const on = 3 * SEASON - 200 + YEAR - (d.tick % YEAR);
    for (const y of dales(d)) y.tick += on;
    let t = against(d, 1, 0, 'siege', men, pele.id);
    t = until(t, y => y.war!.sieges.length > 0, 4000, 'to a hungry tower', 10);
    const x = t.war!.sieges[0];
    if (!x || !x.mouths) continue;
    const l2 = larderOf(t, x);
    const said = t.war!.reports.find(r => /round your/.test(r.text))!.text;
    check(new RegExp(l2.loads ? `last (${l2.days} days|a day)` : 'nothing to eat').test(said), `the news and the screen say the same (${said} | ${l2.days})`);
    const from = t.tick;
    t = until(t, y => !y.war!.sieges.length, 5000, 'while it lasts', 10);
    if (!t.war!.reports.some(r => /nothing left to eat, and has yielded/.test(r.text))) continue;
    fell++;
    const days = ((t.tick - from) * 365) / YEAR;
    check(Math.abs(days - l2.days) <= 3, `with ${bread} loads it yields on the day that was said (${days.toFixed(1)} against ${l2.days})`);
  }
  console.log(`     towers starved out: ${fell} of 3`); check(fell > 0, `a tower was starved out (${fell})`);
  // Men already after a band are its answer, whatever the posture.
  const hunt = until(against(ready(s, { bill: 14, bow: 4, horse: 0 }), 1, 0, 'lift', { bill: 6, bow: 0, horse: 0 }), y => y.war!.bands.some(b => b.seen > 0 && b.stage === 'out'), 3000, 'they are seen again');
  const quarry = hunt.war!.bands.find(b => b.side === 1);
  if (quarry) {
    let t = processAction(hunt, { type: 'CHASE', band: quarry.id, men: hunt.guard!.men });
    check(count(t.guard!.away) === count(hunt.guard!.men) && t.guard!.posture === 'stand', 'all of them go');
    let called = 0;
    t = until(t, y => { if (y.war!.bands.some(b => b.id === quarry.id && b.stage !== 'home') && y.war!.bands.some(b => b.aim === 'chase' && b.stage !== 'home')) called = Math.max(called, count(y.guard!.men)); return !y.war!.bands.some(b => b.id === quarry.id); }, 3000, 'hunted');
    check(called === 0, `and nobody else is called up for the same band (${called})`);
  }
  // Married, or at peace, with men unseen on the road.
  const wedding = against(s, 1, 0, 'burn', { bill: 6, bow: 0, horse: 0 });
  for (const g of ['ale'] as const) stock(wedding, g, 40);
  wedding.realm!.houses[0].favour = 90;
  wedding.war!.feuds = [{ house: 1, cause: 'They burnt you out at Boot in 1350', since: 100, heat: 40, done: { dead: 1, burnt: 0, lifted: 0 }, had: { dead: 0, burnt: 0, lifted: 0 }, truce: 0, judged: 0 }];
  for (const [what, a] of [['a wedding', { type: 'MARRY', house: 1 }], ['a handshake', { type: 'SETTLE', house: 1 }], ['Percy', { type: 'ARBITRATE', house: 1 }]] as [string, GameAction][]) {
    if (refusal(wedding, a) !== null) { check(a.type === 'MARRY', `${what}: ${refusal(wedding, a)}`); continue; }
    const t = processAction(wedding, a);
    invariants(t, what);
    check(t.war!.bands.every(b => b.against !== 0 || b.stage === 'home') && t.guard!.burnt === s.guard!.burnt, `${what}: nobody burns anybody after it`);
    check(a.type !== 'MARRY' || !t.war!.feuds.length, `${what}: and there is no feud`);
    const spotted = structuredClone(wedding);
    Object.assign(spotted.war!.bands[0], { seen: spotted.tick, stage: 'out' });
    check(refusal(spotted, a) !== null, `${what}: not while they are in sight`);
  }
  // A band whose men have all gone out from under it in the middle of a fight, and what was fighting it.
  let brawl = until(against(ready(s, { bill: 6, bow: 0, horse: 0 }), 1, 0, 'lift', { bill: 6, bow: 0, horse: 0 }), y => y.war!.bands.some(b => b.seen > 0 && b.stage === 'out'), 3000, 'they are seen');
  const foe = brawl.war!.bands.find(b => b.side === 1);
  if (foe && refusal(brawl, { type: 'CHASE', band: foe.id, men: brawl.guard!.men }) === null) {
    brawl = until(processAction(brawl, { type: 'CHASE', band: foe.id, men: brawl.guard!.men }), y => y.war!.fights.some(f => f.b > 0) || !y.war!.bands.some(b => b.side === 0), 3000, 'they meet');
    const d = structuredClone(brawl);
    const b = d.war!.bands.find(y => y.id === foe.id);
    if (b && d.war!.fights.length) {
      letGo(dales(d)[1], b.from.map(q => q[0]), [b]);
      check(count(b.men) === 0, 'they have been let go');
      const t = run2(d, 'a fight with nobody', 2500);
      check(!t.war!.fights.length && !t.war!.bands.some(y => y.side === 0), 'whoever is left goes home');
    }
  }
  // A planter on his way to ground that is somebody else's by the time he gets there.
  const lost = structuredClone(s);
  const home = l.of[lost.buildings[0].node];
  const goes = s.holds!.find(id => id !== home);
  const planter = lost.buildings.find(b => b.up && l.of[b.node] === home && b.kind !== 'hall' && b.kind !== 'cottage');
  if (goes !== undefined && planter) {
    lost.walkers = lost.walkers.filter(w => w.to !== planter.id);
    lost.walkers.push({ id: lost.nextId++, role: 'out', to: planter.id, path: [planter.node, l.manors[goes].nodes[0]], i: 0, t0: lost.tick, t1: lost.tick + 5, act: false });
    takeManor(turnOf(lost), goes, 1, 0);
    check(!lost.walkers.some(w => w.role === 'out' && w.to === planter.id) && planter.due > lost.tick, 'nobody plants on land that has gone to another');
    invariants(lost, 'a planter turned back');
  }
  // A bridge taken up in front of a band.
  const m = mapOf(s);
  const out = until(processAction(ready(s, TWELVE), { type: 'RAID', house: 2, target: raidTargets(s, 2)[0].id, men: TWELVE, aim: 'lift' }), y => y.war!.bands[0]?.stage === 'out' && y.war!.bands[0].i > 3, 900, 'to the bridge');
  const b0 = out.war!.bands[0];
  if (b0) {
    const water = Array.from(m.ground).findIndex((c, n) => c === 'w' && !passable(m, n));
    const d = structuredClone(out);
    const b = d.war!.bands[0];
    // As if the next step had been a bridge, and there is none now.
    b.path = [...b.path.slice(0, b.i + 2), water, water + 1];
    b.t1 = d.tick + 5;
    const t = processAction(d, { type: 'ADVANCE', ticks: 40 });
    check(t.war!.bands.every(y => y.path.slice(y.i).every(n => passable(m, n) || dales(t).some(z => z.buildings.some(q => q.kind === 'bridge' && q.span.includes(n))))), 'nobody walks where a bridge was');
    until(t, y => !y.war!.bands.some(q => q.side === 0), 5000, 'and round by another way', 50);
  }
});

section('war: in any steps, and through a save', () => {
  for (const [name, s] of [['raided', until(against(armed('arms'), 1, 0, 'lift', { bill: 8, bow: 4, horse: 2 }), x => x.war!.bands[0]?.i > 3, 900, 'steps')], ['raiding', processAction(ready(armed('war'), TWELVE), { type: 'RAID', house: 2, target: raidTargets(armed('war'), 2)[0].id, men: TWELVE, aim: 'lift' })]] as const) {
    const packed = JSON.stringify(packState(s));
    const back = migrateState(JSON.parse(packed));
    check(isCurrentShape(back) && isDeepStrictEqual(back, JSON.parse(JSON.stringify(s))), `${name}: a packed war opens as it was`);
    const go = (from: GameState, chunk: number) => { let t = from; for (let k = 0; k < 2600; k += chunk) t = processAction(t, { type: 'ADVANCE', ticks: chunk }); return t; };
    const a = go(s, 100);
    check(isDeepStrictEqual(a, go(shuffle(back) as GameState, 100)), `${name}: reloaded with its keys in another order, it goes on the same`);
    check(isDeepStrictEqual(a, go(s, 13)) && isDeepStrictEqual(a, go(s, 1)), `${name}: and in any steps`);
    const { war: w, ...rest } = packState(s) as unknown as GameState;
    const extra = JSON.stringify(w).length + dales(s).reduce((k, d) => k + JSON.stringify(d.guard).length, 0);
    check(extra < 6144, `${name}: war adds under 6 KB to a save (${extra})`);
    void rest;
  }
});

section('war: anything ordered, and nobody lost', () => {
  const only1 = args.includes('--fuzz') ? Number(args[args.indexOf('--fuzz') + 1]) : -1;
  for (let i = 0; i < (deep ? 12 : 2); i++) {
    const seed = only1 >= 0 ? only1 + i : i;
    let s = armed(['war', 'arms'][i] ?? `mw${i}`);
    let r = { seed: 501 + seed * 77, value: 0 };
    const die = (n: number) => { r = roll(r.seed, n); return r.value; };
    const some = (): Men => ({ bill: die(8), bow: die(6), horse: die(3) });
    for (let k = 0; k < 170 && s.status === 'active'; k++) {
      const house = 1 + die(3);
      const w = s.war!;
      const target = dales(s)[house].buildings[die(dales(s)[house].buildings.length)]?.id ?? 0;
      const men = die(2) ? s.guard!.men : some();
      const any = <T,>(l: readonly T[]): T => l[die(l.length || 1)];
      const a = any<() => GameAction>([
        () => ({ type: 'LEVY', men: some(), manors: die(3) ? null : [any(s.holds!)] }), () => ({ type: 'LEVY', men: some(), manors: null }), () => ({ type: 'STAND_DOWN' }), () => ({ type: 'POST', node: die(2) ? -1 : any(s.flags).node }), () => ({ type: 'POSTURE', posture: any(['hide', 'stand', 'none'] as const) }),
        () => ({ type: 'SHUT', shut: die(2) === 1 }), () => ({ type: 'RAID', house, target, men, aim: any(['lift', 'burn', 'siege'] as const) }), () => ({ type: 'RAID', house, target: raidTargets(s, house)[0]?.id ?? 0, men: s.guard!.men, aim: 'lift' }),
        () => ({ type: 'RAID', house, target: dales(s)[house].buildings.find(b => b.kind === 'pele' || b.kind === 'hall')?.id ?? 0, men: s.guard!.men, aim: 'siege' }), () => ({ type: 'CHASE', band: any(w.bands)?.id ?? 0, men }), () => ({ type: 'RELIEVE', siege: 0, men }),
        () => ({ type: 'RECALL', band: any(w.bands)?.id ?? 0 }), () => ({ type: 'SETTLE', house }), () => ({ type: 'ARBITRATE', house }), () => ({ type: 'DEMOLISH', id: any(s.buildings).id }), () => ({ type: 'DEMOLISH', id: s.buildings.find(b => b.kind === 'pele' || b.kind === 'bridge')?.id ?? 0 }),
        () => ({ type: 'TENURE', id: any(s.buildings).id, tenure: any(TENURE_IDS) }), () => ({ type: 'BUY', manor: die(36) }), () => ({ type: 'LEASE', manor: die(36) }), () => ({ type: 'QUIT', manor: s.realm!.leases[0]?.manor ?? 0 }), () => ({ type: 'MARRY', house }), () => ({ type: 'RAISE', id: any(s.buildings).id }),
        () => ({ type: 'PLACE', kind: any(WAR_BUILDINGS), node: any(s.flags).node - 1 }), () => ({ type: 'REMOVE_ROAD', road: any(s.roads)?.id ?? 0 }), () => ({ type: 'WORK', id: any(s.buildings).id, on: die(2) === 1 }),
      ])();
      const no = refusal(s, a);
      const was = s;
      s = processAction(s, a);
      check((s === was) === (no !== null), `mw${i}: ${a.type} is refused or done, and it is said which`);
      // Nobody else takes your orders, whatever state he is in.
      check(refusal(dales(s)[house], a) !== null || !/LEVY|RAID|CHASE|RELIEVE|SETTLE|SHUT|POST/.test(a.type), `mw${i}: ${a.type} is not for another's dale`);
      // Trouble finds them as well: the rules' own bands, out of the houses' own hands, on you and on each other.
      const by = 1 + (k % 2);
      if (k % 19 === 7 && !s.war!.bands.some(b => b.against === 0) && !s.war!.bands.some(b => b.side === by) && !dales(s)[by].guard!.shut && mostMen(dales(s)[by]).bill >= 5 && prizes(s, 'burn', 5).length) s = against(s, by, 0, (['burn', 'lift', 'siege'] as const)[k % 3], { bill: k % 3 === 2 ? Math.min(12, mostMen(dales(s)[by]).bill) : 5, bow: 0, horse: 0 });
      if (k % 23 === 3) { const to = 1 + (k % 3); const x = any(dales(s)[to].buildings); if (x.up && !s.war!.bands.some(b => b.side === RIDERS)) { const d = structuredClone(s); sendRiders(turnOf(d), die(2) ? to : 0, die(2) ? x : any(d.buildings), 4 + die(8), die(2) ? 'burn' : 'lift'); if (d.war!.bands.filter(b => b.against === 0 && b.aim !== 'chase' && b.stage !== 'home').length < 2) s = d; } }
      // Now and then land goes over the heads of whoever is fighting on it, or a house is no more.
      if (k % 41 === 17) { const id = any(s.realm!.owner.flatMap((o, q) => (o >= 0 && manorsOf(s).manors[q].seat < 0 ? [q] : []))); if (id !== undefined) { const from = s.realm!.owner[id]; const d = structuredClone(s); takeManor(turnOf(d), id, from === 0 ? house : 0, from); s = d; } }
      if (k === 150) { const d = structuredClone(s); const h = d.realm!.houses[house - 1].dale; for (const b of h.buildings) if (b.adults) b.health = 0; s = d; }
      if (k % 13 === 5) { const back = migrateState(JSON.parse(JSON.stringify(packState(s)))); check(isDeepStrictEqual(back, JSON.parse(JSON.stringify(s))), `mw${i}: saved in the middle of it, it opens as it was`); s = back; }
      invariants(s, `mw${i} after ${a.type}`);
      for (let q = 0; q < 1 + die(4); q++) { s = processAction(s, { type: 'ADVANCE', ticks: 1 + die(70) }); invariants(s, `mw${i} on from ${a.type}`); }
      for (const n of s.news.slice(-6)) check(/^[A-Z£0-9]/.test(n.text) && /[.?]$/.test(n.text) && !/undefined|NaN|null|\u2014| 1 (men|loads|hands|mouths|days)\b/.test(n.text), `mw${i}: news is a sentence (${n.text})`);
      if (k % 10 === 0) {
        for (const b of s.buildings) { const x = whyBuilding(s, b); check(x.text.length >= 8 && /[.]$/.test(x.text) && !/undefined|NaN/.test(x.text), `mw${i}: ${b.kind} gives a sentence`); }
        for (const x of alarms(s)) check(x.who.length > 4 && x.about >= 5 && !/undefined/.test(x.who + x.toward), `mw${i}: an alarm makes sense`);
        const seen = sight(s)!;
        check(alarms(s).every(x => x.band.seen > 0 || seen[nodeOf(x.band)]), `mw${i}: nobody is told of whom nobody has seen`);
        const was = JSON.stringify(s);
        for (const h of [1, 2, 3]) { termsOf(s, h); const x = raidTargets(s, h)[0]; if (x) { const f = raidForecast(s, h, x.id, TWELVE, 'lift'); check(!f || (f.odds >= 0 && f.odds <= 100 && f.there > 0 && f.back > 0), `mw${i}: a raid’s forecast is a forecast`); } }
        levyForecast(s, TWELVE, null);
        check(JSON.stringify(s) === was, `mw${i}: asking changes nothing`);
      }
    }
    // Left alone, it all comes to an end: nobody is out for ever, nobody shut up for ever.
    for (let k = 0; k < 80 && s.status === 'active' && (s.war!.bands.length || s.guard!.shut); k++) { s = processAction(s, { type: 'ADVANCE', ticks: 100 }); invariants(s, `mw${i} winding down`); }
    check(s.status !== 'active' || s.war!.bands.every(b => s.tick - b.since < 2 * YEAR), `mw${i}: everybody has gone home`);
    check(wholeNumbers(s, 'state'), `mw${i}: whole numbers`);
  }
});

section('war: the saves the pictures are looked at with', () => {
  const dir = path.join(__dirname, 'look');
  for (const f of readdirSync(dir).filter(x => /^war_.*[.]json[.]gz$/.test(x))) {
    let s = migrateState(JSON.parse(gunzipSync(readFileSync(path.join(dir, f))).toString('utf8')));
    check(isCurrentShape(s), `${f} opens`);
    if (!isCurrentShape(s)) continue;
    invariants(s, f);
    for (const n of s.news) check(!/Everybody is in/.test(n.text), `${f}: nobody is told that all of them are in one small tower`);
    for (let k = 0; k < 12; k++) { s = processAction(s, { type: 'ADVANCE', ticks: 100 }); invariants(s, `${f} plays on`); }
  }
});

section('war: a save from before it stays at peace', () => {
  const now = playRealm(fresh('old4', { ...HOUSES, conflict: false }), 3 * YEAR, {});
  const lines = (p: Record<string, number>) => { const { war: _, ...q } = p; return q; };
  const older = (d: GameState): unknown => {
    const { guard: _g, war: _w, ...rest } = d;
    const { conflict: _c, ...setup } = rest.setup;
    return { ...rest, schema: 4, setup, purse: lines(d.purse), since: { ...d.since, purse: lines(d.since.purse) }, accounts: d.accounts.map(a => ({ ...a, purse: lines(a.purse) })),
      realm: d.realm && { ...d.realm, gained: (({ taken: _t, ...g }) => g)(d.realm.gained), houses: d.realm.houses.map(h => ({ ...h, dale: older(h.dale) })) } };
  };
  const old = JSON.parse(JSON.stringify(older(now)));
  check(!isCurrentShape(old), 'an old valley is not taken as it stands');
  const s = migrateState(old);
  check(isCurrentShape(s) && isDeepStrictEqual(s, JSON.parse(JSON.stringify(now))), 'it opens, and is the same valley at peace');
  const later = (x: GameState) => { for (let k = 0; k < 24; k++) x = processAction(x, { type: 'ADVANCE', ticks: 100 }); return x; };
  const year = later(now);
  check(isDeepStrictEqual(later(s), JSON.parse(JSON.stringify(year))), 'and plays on as it would have');
  // Four houses at peace play as they did before anything was changed for war: PEACE is re-recorded only on purpose.
  const prints = dales(year).map(fingerprint).join();
  check(prints === PEACE, `four years of peace: ${prints}, was ${PEACE}`);
  invariants(s, 'migrated from 4');
});

if (deep) section('four houses: a generation, and every way to land', () => {
  const gained: Record<string, number> = {};
  let kb = 0;
  let last: GameState | null = null;
  for (const seed of ['n4', 'n7', 'n1', 'n3'].filter((_, i) => i % parts === part - 1)) {
    const s = playRealm(fresh(seed, HOUSES), 36 * YEAR, {});
    invariants(s, `${seed} at 36 years`);
    for (const [k, v] of Object.entries(s.realm!.gained)) gained[k] = (gained[k] ?? 0) + v;
    kb = Math.max(kb, JSON.stringify(packState(s)).length / 1024);
    last = s;
  }
  if (!last) return;
  const times: number[] = [];
  for (let i = 0; i < 1200; i++) { const at = performance.now(); last = processAction(last, { type: 'ADVANCE', ticks: 1 }); times.push(performance.now() - at); }
  times.sort((a, b) => a - b);
  const p99 = times[1188];
  console.log(`     land gained ${JSON.stringify(gained)}; ${dales(last).map(d => households(d)).join(', ')} households; save ${kb.toFixed(0)} KB; a tick ${times[600].toFixed(2)} ms, p99 ${p99.toFixed(2)}`);
  check(kb < 250, `the save of four houses is under 250 KB (${kb.toFixed(0)})`);
  check(p99 < 16 * slowness(), `a tick of four houses is under 8 ms, twice over for a busy machine (${p99.toFixed(1)})`);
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
  check(a.opened + IN.reduce((n, k) => n + p[k], 0) - OUT.reduce((n, k) => n + p[k], 0) === a.closed, `${at}: the ${a.year} account balances to the penny`);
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

driveReview(section, check);
driveWords(section, check);
adviceSections(section, check, deep);
driveChapters(section, check, invariants, deep, part, parts);
driveBosworth(section, check, invariants, deep, part, parts, shuffle);
drivePiel(section, check, invariants, deep, part, parts, shuffle);
lakesSections(section, check, deep, part, parts);
driveBattle(section, check, shuffle, deep, part, parts);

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

section('a save from before the neighbours', () => {
  const now = playGrow(fresh('old3', PRESETS.long.setup), 4 * YEAR);
  const eleven = (p: Record<string, number>) => Object.fromEntries(['rents', 'sales', 'fines', 'wages', 'tools', 'bought', 'tax'].map(k => [k, p[k]]));
  const { holds, seat, realm, ...rest } = now;
  void holds; void seat; void realm;
  const old = {
    ...rest, schema: 3, setup: { ...rest.setup, neighbours: undefined }, purse: eleven(now.purse), since: { ...now.since, purse: eleven(now.since.purse) },
    accounts: now.accounts.map(a => ({ ...a, purse: eleven(a.purse) })),
  };
  // The same, as D5 packed it: what is at its usual value left out, and account lines as rows.
  const thin = (stock: Record<string, number>) => Object.fromEntries(Object.entries(stock).filter(e => e[1]));
  const first = { ...old, packed: 1, buildings: old.buildings.map(({ stock, pile, ...b }) => ({ ...b, s: thin(stock), ...(pile ? { p: thin(pile) } : {}) })), accounts: old.accounts.map(a => ({ ...a, stock: a.stock.map(l => [GOODS.indexOf(l.good), l.had, l.made, l.in, l.used, l.sold, l.left]) })) };
  for (const [name, save] of [['plain', old], ['packed', first]] as const) {
    const raw = JSON.parse(JSON.stringify(save));
    check(!isCurrentShape(raw), `${name}: an old save is not taken as it stands`);
    const s = migrateState(raw);
    check(isCurrentShape(s) && isDeepStrictEqual(s, JSON.parse(JSON.stringify(now))), `${name}: a dale from D5 opens, and is the same dale`);
  }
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
section('growth: a dale from hamlet toward village', () => {
  for (const seed of ['q4', 'q1']) {
    const s = grow(seed, (deep ? 26 : 12) * YEAR);
    check(s.tier >= 1 && households(s) >= (deep ? 40 : 20), `${seed}: grown (tier ${s.tier}, ${households(s)} households)`);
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
  check(p99 < 16 * slowness(), `${seed}: a tick under the budget of 8 ms, twice over for a busy machine (${p99.toFixed(1)})`);
  check(net[10] < 40 * slowness(), `${seed}: a change to the paths under 20 ms, twice over for a busy machine (${net[10].toFixed(1)})`);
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
  check(p99 < 25 * slowness(), `four ticks (a frame at the fastest speed) under 25 ms at p99 (${p99.toFixed(1)})`);
});

driveFamily(section, check, invariants, shuffle, deep);
driveMakers(section, check, HOUSES);
driveRelease(section, check);
driveRivals(section, check, one, shuffle, deep);
driveWings(section, check);


console.log(`\n${assertions.toLocaleString('en-GB')} assertions, ${failures} failed`);
if (failures) process.exit(1);
