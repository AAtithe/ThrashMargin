/**
 * "Put this right first" (src/sim/advice.ts), held to what it promises, and measured.
 *
 *   npx tsx scripts/drive-advice.ts [seeds] [story|long] [difficulty] [years]
 *       a player who does nothing but what he is advised, beside the same dale left alone and the scripted players
 *   npx tsx scripts/drive-advice.ts show <seed> [story|long|houses] [years] [difficulty]
 *       one such dale, order by order
 *
 * Its checks run inside `npm run drive:bird`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { advise, done, keepTo, notNow, nothingKept, possible, wayOn, type Advice, type Kept } from '../src/sim/advice';
import { siteProblem } from '../src/sim/build';
import { landOf, raiseCost } from '../src/sim/growth';
import { distance, within } from '../src/sim/lattice';
import { busyHands, inStore, totalHands } from '../src/sim/logistics';
import { processAction, refusal, spots, toolsFor } from '../src/sim/orders';
import { network, occupied } from '../src/sim/route';
import { CHAPTER_END, GOODS, PRESETS, RULES, SEASON, YEAR } from '../src/sim/rules';
import { createInitialState, migrateState } from '../src/sim/state';
import { households } from '../src/sim/tick';
import { bottlenecks } from '../src/sim/why';
import type { GameAction, GameState } from '../src/sim/types';
import { joinUp, playBot } from './bot';
import { playHeeding } from './saga';
import { playGrow } from './grow';

const LOOK = path.join(__dirname, 'look');

/** Do what the card says, as its button and the hints after it lead a player to. The same state when it could not be done. */
export function follow(s: GameState, x: Advice): GameState {
  const act = x.action;
  if (act.do === 'order') return processAction(s, act.order);
  if (act.do !== 'build') return s;
  const m = landOf(s);
  const o = occupied(s);
  let tries = 0;
  for (const n of [act.node, ...within(m, act.node, 12)]) {
    if (tries > 6) break;
    if (siteProblem(m, o, s, act.kind, n) !== null) continue;
    tries++;
    const t = processAction(s, { type: 'PLACE', kind: act.kind, node: n });
    if (t === s) return s;
    const b = t.buildings[t.buildings.length - 1];
    const u = joinUp(t, b.flag, false);
    if (network(u).to(u.buildings[0].flag).has(b.flag)) return u;
  }
  return s;
}

export interface Followed { s: GameState; done: { tick: number; id: string }[]; turns: number }
/** One look every `every` ticks: do it, or put it off if there is nothing to do but look. */
export function playAdvice(s: GameState, until: number, each?: (s: GameState, k: Kept) => void, every = 100, /** Put off what is only to be looked at. */ hasty = true): Followed {
  let k = nothingKept();
  const did: Followed['done'] = [];
  let turns = 0;
  while (s.status === 'active' && s.tick < until) {
    if (s.chapter.stage === 'warned' && s.chapter.choice === null) s = processAction(s, { type: 'CHOOSE', choice: 'shut' });
    const was = k.now?.id;
    k = keepTo(s, k);
    if (k.now?.id !== was) turns++;
    each?.(s, k);
    if (k.now) {
      const t = follow(s, k.now);
      if (t === s) { if (hasty || (k.now.action.do !== 'look' && k.now.action.do !== 'lead')) k = notNow(s, k); }
      else { did.push({ tick: s.tick, id: k.now.id }); if (log) console.log(`${(s.tick / YEAR).toFixed(2)} h${households(s)} ${busyHands(s)}/${totalHands(s)} ${k.now.grade.padEnd(6)} ${String(k.now.worth).padStart(4)} ${k.now.title} | ${k.now.why} | ${k.now.cost} | ${k.now.brings}`); s = t; }
    }
    s = processAction(s, { type: 'ADVANCE', ticks: every });
  }
  return { s, done: did, turns };
}
let log = false;
const alone = (s: GameState, until: number) => {
  while (s.status === 'active' && s.tick < until) {
    if (s.chapter.stage === 'warned' && s.chapter.choice === null) s = processAction(s, { type: 'CHOOSE', choice: 'shut' });
    s = processAction(s, { type: 'ADVANCE', ticks: 600 });
  }
  return s;
};

const begin = (seed: string, setup: unknown) => createInitialState('advice', 'Dale', { seed, setup, createdAt: 0 });

// ---------------------------------------------------------------------------------------------
// The checks.

type Check = (ok: unknown, what: string) => void;
function freeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); }
  return o;
}
/** Everything a piece of advice promises, asked of the rules and not of the advice. Hands come and go by the minute: they are asked for when it is first given. */
function sound(check: Check, s: GameState, x: Advice, at: string, first = true): void {
  const act = x.action;
  const where = `${at}: ${x.id}`;
  if (act.do === 'order') check(refusal(s, act.order) === null, `${where} would be refused: ${refusal(s, act.order)}`);
  if (act.do === 'build') {
    check(refusal(s, { type: 'PLACE', kind: act.kind, node: act.node }) === null, `${where} cannot stand there`);
    check(GOODS.every(g => (RULES[act.kind].cost[g] ?? 0) <= inStore(s, g)) && toolsFor(s, act.kind) <= s.silver, `${where} cannot be paid for`);
    // The first of all peat cuttings is wanted whoever has to be taken off something else.
    // With every hand at work a new place is only worth it where nobody at all does that work, or nobody who does it can go on: no wood in reach, no stone left, no timber in store.
    const trees = (b: { node: number }) => within(landOf(s), b.node, 7).filter(n => s.trees[n] === '1').length;
    const cutters = s.buildings.filter(b => b.kind === 'woodcutter' && b.up);
    const nobody = !s.buildings.some(b => b.kind === act.kind) || (act.kind === 'woodcutter' && (inStore(s, 'timber') < 4 || cutters.every(b => trees(b) < 12))) || (act.kind === 'coppice' && cutters.some(b => trees(b) < 8))
      || ((act.kind === 'quarry' || act.kind === 'slate') && !s.buildings.some(b => b.kind === 'slate' || (b.kind === 'quarry' && s.rocks.some(r => r[1] > 0 && distance(landOf(s), r[0], b.node) <= 5))));
    if (first && !nobody) check(!RULES[act.kind].staff || busyHands(s) < totalHands(s) || !bottlenecks(s).some(b => b.kind === 'building' && /every hand in the dale is busy/.test(b.text)), `${where} is more work for a dale with no hands`);
  }
  if (act.do === 'order' && act.order.type === 'RAISE') { const b = s.buildings.find(q => q.id === (act.order as { id: number }).id)!; const c = raiseCost(b, b.level + 1); check(GOODS.every(g => (c[g] ?? 0) <= inStore(s, g)), `${where} cannot be paid for`); }
  if (act.do === 'order' && act.order.type === 'SPACE') { const r = s.roads.find(q => q.id === (act.order as { road: number }).road)!; check(spots(s, landOf(s), r).length <= Math.max(2, totalHands(s) - busyHands(s)), `${where} asks for more carriers than there are hands`); }
  if (act.do === 'order' && act.order.type === 'WORK' && !act.order.on) { const b = s.buildings.find(q => q.id === (act.order as { id: number }).id)!; check(b.kind !== 'peat' || inStore(s, 'peat') > 0 || s.buildings.some(q => q !== b && q.kind === 'peat' && q.on), `${where} lets the last fire go out`); }
  if (act.do === 'order' && act.order.type === 'TRADE' && act.order.good === 'peat' && act.order.sell >= 0) check(act.order.sell * 2 >= households(s), `${where} sells what the hearths will want`);
  if (act.do === 'order' && act.order.type === 'TRADE' && act.order.buy > s.trade[act.order.good].buy) {
    const n = act.order.buy - inStore(s, act.order.good);
    const said = [act.label, x.brings].map(t => Number(/up to (\d+) load/i.exec(t)?.[1]));
    check(said.every(k => k === n), `${where} says it will bring ${said.join(' and ')} loads, and would bring ${n}`);
  }
  if (act.do === 'lead') check(s.flags.some(f => f.id === act.flag), `${where} leads from no flag`);
  for (const q of [act.do === 'look' ? act.at : null, x.more]) if (q) check((q.type === 'building' ? s.buildings : s.roads).some(b => b.id === q.id), `${where} points at nothing`);
  const said = [x.title, x.why, x.cost, x.brings, act.label];
  check(said.every(t => t.length > 3 && !/undefined|NaN|null|Infinity|—|  |\.\.|\b1 (loads|hands|households|jobs)\b|\bare 1 |\bis ([02-9]|1\d) load|\b0 loads|none of|\d\.\d/.test(t)), `${where} is badly put: ${said.join(' / ')}`);
  check((x.why.match(/[.](?= |$)/g) ?? []).length <= 3 && /[.]$/.test(x.why) && /[.]$/.test(x.cost) && /[.]$/.test(x.brings), `${where} says too much, or stops short: ${x.why}`);
  check(Number.isInteger(x.worth) && x.worth > 0 && possible(s, x), `${where} is worth something, and can be done`);
}

export function adviceSections(section: (name: string, fn: () => void) => void, check: Check, deep = false): void {
  const story = { mode: 'story', difficulty: 'gentle' };
  section('advice: always lawful, the same each time, no loops', () => {
    let given = 0;
    const kinds = new Set<string>();
    for (const [name, seed, setup, until] of [['story', 'adv1', story, CHAPTER_END + 100], ['hard', 'adv2', { mode: 'story', difficulty: 'hard' }, CHAPTER_END + 100], ['long', 'adv3', PRESETS.long.setup, 9 * YEAR], ['plain', 'adv4', PRESETS.plain.setup, 3 * YEAR]] as const) {
      let n = 0;
      let had = '';
      let last: { id: string; tick: number } | null = null;
      const r = playAdvice(begin(seed, setup), until, (s, k) => {
        n++;
        if (!k.now) return;
        given++;
        kinds.add(k.now.id.split(':')[0]);
        sound(check, s, k.now, name, k.now.id !== had);
        had = k.now.id;
        if (last && s.tick - last.tick < 200) check(k.now.id !== last.id || k.now.action.do === 'build', `${name}: ${last.id} is asked for again as soon as it is done`);
        if (n % 12) return;
        const plain = advise(freeze(JSON.parse(JSON.stringify(s)) as GameState));
        check(isDeepStrictEqual(plain, advise(s)), `${name}: the same dale gets the same advice, and is not touched`);
        if (plain) sound(check, s, plain, name);
        const later = notNow(s, k);
        check(later.now?.id !== k.now.id && later.later[k.now.id] === s.tick + SEASON && (!later.now || !(k.later[later.now.id] > s.tick)), `${name}: put off, ${k.now.id} gives way to the next`);
      });
      // Told to stop and start one place over and over, a player would stop listening.
      const times = new Map<string, number[]>();
      for (const d of r.done) { const l = times.get(d.id) ?? []; l.push(d.tick); times.set(d.id, l); last = { id: d.id, tick: d.tick }; }
      for (const [id, l] of times) if (!/^(build|home)/.test(id)) check(l.every((t, i) => i < 3 || t - l[i - 3] > YEAR), `${name}: ${id} is asked for four times in a year (${l.join()})`);
      for (const [id, l] of times) if (id.startsWith('stop:')) { const on = times.get(id.replace('stop', 'start')) ?? []; check(l.filter(t => on.some(u => u > t && u - t < 100)).length === 0, `${name}: ${id} is stopped and begun again at once`); }
      check(r.s.status === 'active' ? households(r.s) > 6 : r.s.result !== 'lost', `${name}: the dale that takes advice lives (${households(r.s)})`);
    }
    check(kinds.size >= 12, `advice of many kinds (${[...kinds].join()})`);
    console.log(`     ${given} pieces of advice, of ${kinds.size} kinds`);
  });
  section('advice: stays put, and says nothing when it should not', () => {
    for (const file of readdirSync(LOOK).filter(f => f.endsWith('.gz'))) {
      let s = migrateState(JSON.parse(gunzipSync(readFileSync(path.join(LOOK, file))).toString()));
      let k = nothingKept();
      const seen: { id: string; tick: number }[] = [];
      for (let i = 0; i < 50 && s.status === 'active'; i++) {
        const was = k.now;
        k = keepTo(s, k);
        if (k.now) sound(check, s, k.now, file, k.now.id !== was?.id);
        if (s.guard?.shut) check(k.now === null && advise(s) === null, `${file}: the alarm speaks when the gates are shut, and nobody else`);
        if (k.now?.id !== was?.id && k.now) {
          check(!seen.some(x => x.id === k.now!.id && s.tick - x.tick < 100), `${file}: ${k.now.id} comes and goes`);
          if (was) seen.push({ id: was.id, tick: s.tick });
        }
        s = processAction(s, { type: 'ADVANCE', ticks: i % 3 ? 8 : 1 });
      }
      check(seen.length <= 5, `${file}: five changes at most in three hundred ticks (${seen.map(x => x.id).join()})`);
    }
    const s = begin('adv1', story);
    const x = advise(s)!;
    check(x.id === 'build:mill' && x.action.do === 'build', `a new dale is told of the mill (${x.id})`);
    const t = follow(s, x);
    check(done(s, t, x) === 'The corn mill is begun.' && done(s, s, x) === null, 'and is told when it is begun');
    check(advise({ ...s, status: 'ended', result: 'lost' }) === null && advise({ ...s, chapter: { ...s.chapter, stage: 'warned' } }) === null, 'nothing is advised when nothing can be ordered');
    check(/next aim/.test(wayOn(s)) && !/undefined/.test(wayOn(t)), 'and there is always an aim to name');
  });
  section('advice: a dale that has let too many cottages is told to take one back', () => {
    let told = 0; let quarry = 0;
    for (let q = 0; q < 3; q++) {
      // A dale run by advice for four years, and then every cottage let that can be: a player short of silver might.
      let s = playAdvice(begin(`let-${q}`, PRESETS.long.setup), 4 * YEAR).s;
      const free = () => totalHands(s) - busyHands(s);
      for (const b of s.buildings) if (b.kind === 'cottage' && b.homes) s = processAction(s, { type: 'TENURE', id: b.id, tenure: 'customary' });
      const before = totalHands(s);
      const later: Record<string, number> = {};
      for (let i = 0; i < 60; i++) {
        for (let n = 0; n < 6; n++) {
          const x = keepTo(s, { now: null, seen: 0, later }).now;
          if (!x) break;
          sound(check, s, x, `let-${q}`, false);
          if (x.id.startsWith('start:') && x.id === `start:${s.buildings.find(b => b.kind === 'quarry')?.id}` && inStore(s, 'bread') + inStore(s, 'fish') === 0 && free() < 1) quarry++;
          if (x.id === 'cottar') { const h = totalHands(s); told++; s = follow(s, x); check(totalHands(s) > h, `let-${q}: and there are more hands for it (${h} to ${totalHands(s)})`); break; }
          later[x.id] = s.tick + SEASON;
        }
        s = processAction(s, { type: 'ADVANCE', ticks: 100 });
      }
      check(before > 0, `let-${q}: some hands are left`);
    }
    check(told >= 3, `it is told to take tenants back (${told} times in three dales)`);
    check(quarry === 0, `and never to open a quarry while it starves (${quarry})`);
  });
  section('advice: idle hands are never passed over in silence', () => {
    for (let q = 0; q < 12; q++) {
      const name = `idle-${q}`;
      let quiet = 0; let worst = 0;
      playAdvice(begin(name, { mode: 'story', difficulty: ['gentle', 'fair', 'hard'][q % 3] }), 2 * YEAR, (s, k) => {
        if (k.now) sound(check, s, k.now, name, false);
        quiet = !k.now && totalHands(s) - busyHands(s) >= 3 ? quiet + 20 : 0;
        worst = Math.max(worst, quiet);
      }, 20, false);
      check(worst <= SEASON / 2, `${name}: ${worst} ticks with nothing said and three hands or more idle`);
    }
  });
  section('advice: nothing is taken back by the next look', () => {
    // With nothing changed but the order itself, what was advised is not at once advised against.
    const undoes = (a: GameAction, b: GameAction) => (a.type === 'TRADE' && b.type === 'TRADE' && a.good === b.good) || (a.type === 'WORK' && b.type === 'WORK' && a.id === b.id) || (a.type === 'FIRST' && b.type === 'FIRST' && a.id === b.id) || (a.type === 'TENURE' && b.type === 'TENURE' && a.id === b.id) || (a.type === 'TERMS' && b.type === 'TERMS');
    let pressed = 0;
    for (const [seed, setup, years] of [['back-1', story, 6], ['back-2', { mode: 'story', difficulty: 'hard' }, 6], ['back-3', PRESETS.long.setup, 12]] as const) playAdvice(begin(seed, setup), years * YEAR, (s, k) => {
      if (k.now?.action.do !== 'order') return;
      const a = k.now.action.order;
      const t = processAction(s, a);
      if (t === s) return;
      pressed++;
      // Every piece of advice there is after it, one after another, and not only the first.
      const later: Record<string, number> = {};
      for (let i = 0; i < 12; i++) { const x = keepTo(t, { now: null, seen: 0, later }).now; if (!x) break; check(x.action.do !== 'order' || !undoes(a, x.action.order), `${seed} at ${(s.tick / YEAR).toFixed(2)}: ${k.now.title}, and then ${x.title}`); later[x.id] = t.tick + SEASON; }
    });
    check(pressed > 60, `and enough was pressed (${pressed})`);
  });
  const heeds = (name: string, seeds: readonly string[], difficulties: readonly string[], last: number) => section(name, () => {
    const tally: Record<string, number> = { thriving: 0, held: 0, faded: 0, lost: 0 };
    for (const difficulty of difficulties) for (const seed of seeds) {
      const r = playHeeding(createInitialState('heed', 'The Stanleys', { seed, setup: { ...PRESETS.saga.setup, difficulty }, createdAt: 0 }), last);
      const at = `${difficulty}, ${seed}`;
      for (const l of r.lines) tally[l.result]++;
      const share = (n: number) => (n * 100) / r.looks;
      console.log(`     ${at.padEnd(20)} ${r.lines.map(l => l.result[0]).join('')}  nothing to order at ${share(r.silent).toFixed(0)} looks in 100, ${share(r.mute).toFixed(1)} of them wrongly; wages unpaid ${(r.unpaid / YEAR).toFixed(1)} years at the longest, a site untouched ${(r.stood / YEAR).toFixed(1)}`);
      check(r.lines.length === last && r.lines.every(l => l.result !== 'lost'), `${at}: whoever only does as he is advised gets through`);
      check(share(r.mute) <= 4, `${at}: at ${share(r.mute).toFixed(1)} looks in 100 nothing was said while an order would have mended something (${JSON.stringify(r.missed)})`);
      check(share(r.dumb) <= 3, `${at}: and at ${share(r.dumb).toFixed(1)} it was not said what is waited for`);
      check(r.unpaid <= 1.75 * YEAR, `${at}: wages went unpaid for ${(r.unpaid / YEAR).toFixed(1)} years`);
      check(r.stood <= 2.5 * YEAR, `${at}: a site stood ${(r.stood / YEAR).toFixed(1)} years with nothing done to it`);
    }
    const all = Object.values(tally).reduce((n, x) => n + x, 0);
    console.log(`     ${all} chapters: ${Object.entries(tally).map(([k, n]) => `${k} ${n}`).join(', ')}`);
    check(tally.thriving * 100 >= all * 55 && tally.faded * 100 <= all * 25, `a dale run by the advice alone works (${JSON.stringify(tally)})`);
  });
  if (deep) heeds('advice: the whole story by the one decision alone', ['austhwaite', 'beck', 'fern', 'rose', 'thorn'], ['gentle', 'fair'], 8);
  else heeds('advice: four chapters by the one decision alone', ['austhwaite', 'beck', 'fern'], ['gentle'], 4);
  section('advice: following it is better than not', () => {
    let advised = 0; let idle = 0; let lived = 0; let bot = 0;
    for (let i = 0; i < 3; i++) {
      const s = playAdvice(begin(`better-${i}`, story), CHAPTER_END + 100).s;
      advised += households(s); lived += Number(households(s) > 0);
      idle += households(alone(begin(`better-${i}`, story), CHAPTER_END + 100));
      bot += households(playBot(begin(`better-${i}`, story), CHAPTER_END + 100));
    }
    console.log(`     households at the chapter's end: advised ${(advised / 3).toFixed(1)}, the steady plan ${(bot / 3).toFixed(1)}, left alone ${(idle / 3).toFixed(1)}`);
    check(lived >= 2 && advised > idle + 9 && advised >= bot - 4, `advice is worth taking (${advised} against ${idle} left alone and ${bot} by the plan)`);
  });
}
if (process.argv[1]?.endsWith('drive-advice.ts')) {
  const args = process.argv.slice(2);
  const show = args[0] === 'show';
  if (show) args.shift();
  const long = args[1] === 'long';
  const setup = show ? { ...(long ? PRESETS.long.setup : args[1] === 'houses' ? PRESETS.houses.setup : { mode: 'story' }), difficulty: args[3] ?? 'gentle' } : long ? { ...PRESETS.long.setup, difficulty: args[2] ?? 'gentle' } : { mode: 'story', difficulty: args[2] ?? 'gentle' };
  const years = Number(args[show ? 2 : 3] ?? (long ? 10 : 6));
  const until = long || show ? years * YEAR : CHAPTER_END + 100;
  if (show) {
    log = true;
    const r = playAdvice(begin(args[0], setup), until);
    console.log(`${r.s.result ?? r.s.status} homes ${households(r.s)} hands ${busyHands(r.s)}/${totalHands(r.s)} tier ${r.s.tier} silver ${r.s.silver} orders ${r.done.length} | ${GOODS.filter(g => r.s.book[g].made).map(g => `${g} ${inStore(r.s, g)}/${r.s.book[g].made}`).join(' ')}`);
    console.log(r.s.news.slice(-12).map(n => n.text).join('\n'));
  } else {
    const n = Number(args[0] ?? 60);
    const plays: [string, (s: GameState) => GameState][] = [['left alone', s => alone(s, until)], ['advised', s => playAdvice(s, until).s], ['steady plan', s => playBot(s, until)], ['planner', s => (long ? playGrow(s, until) : s)]];
    for (const [name, play] of plays) {
      if (name === 'planner' && !long) continue;
      let homes = 0; let peak = 0; let lived = 0; let tier = 0; let aims = 0;
      const tally: Record<string, number> = {};
      const all: number[] = [];
      for (let i = 0; i < n; i++) {
        const s = play(begin(`advice-${i}`, setup));
        const h = households(s);
        homes += h; all.push(h); peak += s.chapter.peak; lived += Number(h > 0); tier += s.tier; aims += s.chapter.met.length;
        const r = s.result ?? 'going'; tally[r] = (tally[r] ?? 0) + 1;
      }
      all.sort((p, q) => p - q);
      console.log(`${name.padEnd(12)} homes ${(homes / n).toFixed(1)} (worst ${all[0]}, tenth ${all[Math.floor(n / 10)]}, middle ${all[n >> 1]}) peak ${(peak / n).toFixed(1)} survived ${lived} of ${n} tier ${(tier / n).toFixed(2)} aims ${(aims / n).toFixed(1)} ${JSON.stringify(tally)}`);
    }
  }
}
