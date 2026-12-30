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
import { advise, done, everything, given, keepTo, notNow, nothingKept, possible, wayOn, type Advice, type Kept } from '../src/sim/advice';
import { comesFirst, leadTo } from '../src/sim/aims';
import { aimsOf } from '../src/sim/chapters';
import { billsAhead } from '../src/sim/manor';
import { canJoin, goodPlot, wayToHall } from '../src/sim/suggest';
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
import type { GameAction, GameState, Kind } from '../src/sim/types';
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
      else { did.push({ tick: s.tick, id: k.now.id }); const now = given(s, t, k); if (log) console.log(`${(s.tick / YEAR).toFixed(2)} h${households(s)} ${busyHands(s)}/${totalHands(s)} ${k.now.grade.padEnd(6)} ${String(k.now.worth).padStart(4)} ${k.now.title} | ${k.now.why} | ${k.now.cost} | ${k.now.brings}`); s = t; k = now; }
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
  // The saves of a player who did only as he was advised, and what went wrong in them.
  const kept = (f: string): GameState => migrateState(JSON.parse(gunzipSync(readFileSync(path.join(LOOK, `advice_${f}.json.gz`))).toString()));
  const press = (s: GameState, x: Advice) => { const t = follow(s, x); return { t, k: given(s, t, { ...nothingKept(), now: x, seen: s.tick }) }; };
  section('advice: what is given is done, and nothing is asked for twice', () => {
    const g = kept('gift');
    const gift = everything(g).find(x => x.id === 'aim:GIFT')!;
    const { t, k } = press(g, gift);
    check(t.silver < g.silver && done(g, t, gift) === 'It is sent.' && k.now === null, 'a gift that has been given is done, though another could be sent');
    let s = t; let q = k; let sent = 0;
    for (let i = 0; i < 2 * SEASON; i += 20) { q = keepTo(s, q); if (q.now?.id === 'aim:GIFT') { sent++; check(s.tick - t.tick >= SEASON - 60, 'and it is not asked for again within the season'); const n = press(s, q.now); s = n.t; q = n.k; } check(!s.terms.unpaid, 'and the wages after it are paid'); s = processAction(s, { type: 'ADVANCE', ticks: 20 }); if (s.saga?.ask) break; }
    const kinds = new Set<string>();
    let cards = 0;
    const states = [g, kept('noroad'), kept('peat3')];
    for (const [seed, setup, years] of [['press-1', PRESETS.long.setup, 9], ['press-2', story, 4], ['press-3', PRESETS.long.setup, 9]] as const) playAdvice(begin(seed, setup), years * YEAR, at => { if (at.tick % 900 === 0) states.push(at); });
    for (const at of states) for (const x of everything(at)) {
      if (x.action.do === 'look' || x.action.do === 'lead') continue;
      const was = x.action;
      const n = press(at, x);
      if (n.t === at) continue;
      cards++;
      kinds.add(x.action.do === 'order' ? x.action.order.type : 'PLACE');
      check(done(at, n.t, x) !== null && n.k.now === null, `${x.id}: once it is done, it is known to be`);
      const after = keepTo(n.t, n.k).now;
      check(!after || !isDeepStrictEqual(after.action, was), `${x.id}: the next card is the same order again`);
      if (n.t.silver < at.silver) check(!after || after.id !== x.id || after.action.do === 'build', `${x.id}: the next card asks to spend again on the same`);
      if (n.t.silver < at.silver && was.do === 'order' && was.order.type !== 'BUY') check(n.t.silver >= billsAhead(at), `${x.id}: it spends what the next two quarter days want (${n.t.silver} left of ${at.silver}, ${billsAhead(at)} wanted)`);
    }
    check(cards > 70 && kinds.size >= 8, `cards of many kinds were pressed (${cards}: ${[...kinds].join()})`);
  });
  section('advice: every plot offered can be reached, and what is stopped is started before another is built', () => {
    let asked = 0; let shut = 0;
    for (const f of ['gift', 'noroad', 'peat3']) {
      const s = kept(f);
      for (const kind of Object.keys(RULES) as (keyof typeof RULES)[]) {
        const node = goodPlot(s, kind);
        if (node < 0 || refusal(s, { type: 'PLACE', kind, node }) !== null) continue;
        asked++;
        const t = processAction(s, { type: 'PLACE', kind, node });
        const b = t.buildings[t.buildings.length - 1];
        check(canJoin(s, kind, node) && (network(t).to(t.buildings[0].flag).has(b.flag) || wayToHall(t, b.flag) !== null), `${f}: a ${kind} set where it is offered can be joined to the hall`);
      }
      for (const x of everything(s)) if (x.action.do === 'build') {
        const { kind } = x.action;
        shut++;
        const idle = s.buildings.filter(b => b.kind === kind && b.up && !b.on);
        check(!RULES[kind].staff || idle.every(b => (kind === 'quarry' && !s.rocks.some(r => r[1] > 0 && distance(landOf(s), r[0], b.node) <= 5)) || (kind === 'woodcutter' && within(landOf(s), b.node, 7).filter(n => s.trees[n] === '1').length < 5)), `${f}: another ${kind} is asked for while one stands stopped`);
      }
    }
    check(everything(kept('peat3')).some(x => x.id.startsWith('start:') && kept('peat3').buildings.some(b => b.kind === 'peat' && `start:${b.id}` === x.id)), 'a peat cutting that was stopped is begun again, with the hearths cold');
    // A market set down where no path could reach it, and pulled down again: two hundred times over in one story.
    let s = kept('noroad'); let k = nothingKept(); let built = 0; let down = 0;
    for (let i = 0; i < 4 * YEAR && s.status === 'active' && !s.saga?.ask; i += 60) {
      k = keepTo(s, k);
      if (k.now && (k.now.action.do === 'order' || k.now.action.do === 'build')) {
        const n = press(s, k.now);
        if (n.t !== s) { if (k.now.action.do === 'build') built += Number(k.now.action.kind === 'market'); else if (k.now.action.order.type === 'DEMOLISH') { const id = k.now.action.order.id; down += Number(s.buildings.find(b => b.id === id)?.kind === 'market'); } k = given(s, n.t, k); s = n.t; } else k = notNow(s, k);
      }
      s = processAction(s, { type: 'ADVANCE', ticks: 60 });
    }
    check(down === 0 && built <= 1, `the market is not built and pulled down (${built} built, ${down} pulled down)`);
    check(asked > 40, `enough plots were tried (${asked}, and ${shut} cards)`);
  });
  section('advice: every aim of every chapter has a way, or a true word on what comes first', () => {
    let ways = 0; let lines = 0;
    for (const f of ['gift', 'noroad', 'peat3']) for (let chapter = 2; chapter <= 8; chapter++) {
      const base = kept(f);
      const s: GameState = { ...base, saga: { ...base.saga!, chapter }, chapter: { ...base.chapter, met: [] } };
      for (const o of [...aimsOf(s)!, { id: 'last', text: 'the last aim', at: () => [0, 1] }]) {
        const [now, need] = o.at(s);
        if (now >= need) continue;
        const w = leadTo(s, o.id);
        const line = comesFirst(s, o.id);
        if (w) ways++;
        if (line) lines++;
        check(!!w || line.length > 12, `${f}, chapter ${chapter}: nothing is said of how to ${o.text}`);
        check(!line || (/^[A-Z£].*[.]$/.test(line) && !/undefined|NaN|null|  |—|\b0 |are 1 /.test(line)), `${f}, chapter ${chapter}, ${o.id}: badly put: ${line}`);
        if (w && 'order' in w) check(refusal(s, w.order) === null || !!line, `${f}, chapter ${chapter}, ${o.id}: an order that would be refused, and no reason: ${refusal(s, w.order)}`);
      }
    }
    // The two that nobody was ever led to: arms of the packmen with silver in the box, and cloth where there is no weaver.
    const g = kept('gift');
    check(g.saga!.chapter === 6 && everything(g).some(x => x.id === 'aim:TRADE:arms'), 'with £12 in the box, arms are to be bought of the packmen');
    const n = kept('noroad');
    const four: GameState = { ...n, saga: { ...n.saga!, chapter: 4 }, chapter: { ...n.chapter, met: [] }, buildings: n.buildings.filter(b => b.kind !== 'weaver' && b.kind !== 'fulling' && b.up) };
    const cloth = leadTo(four, 'cloth');
    check(cloth !== null && 'make' in cloth && /weaver|sheepfold/i.test(comesFirst(four, 'cloth')) , `and cloth begins with a weaver: ${comesFirst(four, 'cloth')}`);
    check(ways > 30 && lines > 60, `ways ${ways}, lines ${lines}`);
  });
  /** A dale played on by the advice alone, as its button and nobody else would. */
  const onward = (s: GameState, ticks: number, each: (s: GameState, x: Advice, k: Kept) => void) => {
    let k = nothingKept();
    for (const end = s.tick + ticks; s.tick < end && s.status === 'active' && !s.saga?.ask;) {
      k = keepTo(s, k);
      if (k.now) { each(s, k.now, k); if (k.now.action.do === 'order' || k.now.action.do === 'build') { const n = press(s, k.now); if (n.t === s) k = notNow(s, k); else { k = given(s, n.t, k); s = n.t; } } }
      s = processAction(s, { type: 'ADVANCE', ticks: 60 });
    }
    return s;
  };
  section('advice: a house is courted or gone to law with, and not both', () => {
    const c = kept('court');
    const gift = (s: GameState) => { for (const x of everything(s)) if (x.action.do === 'order' && x.action.order.type === 'GIFT' && x.action.order.house > 0) return x.action.order.house; return 0; };
    const sued = (s: GameState) => { for (const x of everything(s)) if (x.action.do === 'order' && x.action.order.type === 'SUE') return s.realm!.owner[x.action.order.manor]; return 0; };
    check(gift(c) === 1 && sued(c) !== 1, `Pennington is courted, and not sued (house ${sued(c)} is)`);
    const manor = c.realm!.owner.indexOf(1);
    const suit = processAction(c, { type: 'SUE', manor: c.realm!.owner.findIndex((o, i) => o === 1 && refusal(c, { type: 'SUE', manor: i }) === null) });
    check(suit !== c && gift(suit) !== 1 && !/think better|ale/.test(comesFirst({ ...suit, realm: { ...suit.realm!, houses: suit.realm!.houses.map((h, i) => (i ? { ...h, failed: true } : h)) } }, 'kin')), 'nobody is courted while there is a suit against him, and it is said why');
    const wed: GameState = { ...c, chapter: { ...c.chapter, met: ['kin'] } };
    check(manor >= 0 && sued(wed) === 1, 'once there is a marriage anybody may be sued');
    let both = 0; let gifts = 0;
    onward(c, 4 * YEAR, (s, x) => { if (x.action.do !== 'order') return; const o = x.action.order; const law = (h: number) => s.realm!.suits.some(q => (q.by === 0 && q.against === h) || (q.by === h && q.against === 0)); if (o.type === 'GIFT' && o.house > 0) { gifts++; both += Number(law(o.house)); } if (o.type === 'SUE' && !s.chapter.met.includes('kin')) both += Number(s.realm!.owner[o.manor] === gift(s)); });
    check(both === 0 && gifts > 0, `in four years no gift goes to a house at law, and no suit to a house courted (${gifts} gifts, ${both} amiss)`);
  });
  section('advice: what an open aim needs is begun again, and not stopped', () => {
    const f = kept('feast');
    const brew = f.buildings.find(b => b.kind === 'brewhouse')!;
    check(!brew.on && everything(f).some(x => x.id === `start:${brew.id}`), 'a wedding wants ale, and the brewhouse that was stopped is begun again');
    const malt = f.buildings.find(b => b.kind === 'malthouse')!;
    const both: GameState = { ...f, buildings: f.buildings.map(b => (b.id === malt.id ? { ...b, on: false } : b.id === brew.id ? { ...b, on: true } : b)) };
    check(everything(both).some(x => x.id === `start:${malt.id}`), 'and the malthouse before it');
    let stopped = 0;
    onward(f, 2 * YEAR, (s, x) => { if (x.action.do === 'order' && x.action.order.type === 'WORK' && !x.action.order.on) { const id = x.action.order.id; const b = s.buildings.find(q => q.id === id)!; stopped += Number(['brewhouse', 'malthouse'].includes(b.kind) && !s.chapter.met.includes('kin') && inStore(s, 'ale') < 12 && !s.buildings.some(q => q.kind === 'cottage' && q.homes && q.hungry > 0)); } });
    check(stopped === 0, `and is not stopped while the feast is short (${stopped} times)`);
  });
  section('advice: what is said to be saved for is saved for', () => {
    let said = 0; let spent = 0; let built = 0; let long = 0;
    for (const file of ['feast', 'court', 'noroad']) {
      let what: { kind: Kind; since: number; last: number } | null = null;
      onward(kept(file), 4 * YEAR, (s, x) => {
        if (what && s.buildings.some(b => b.kind === what!.kind && !b.up)) { built++; what = null; }
        if (x.id.startsWith('save:')) { said++; const kind = x.id.slice(5) as Kind; if (what?.kind !== kind || s.tick - what.last > SEASON * 2) what = { kind, since: s.tick, last: s.tick }; what.last = s.tick; long = Math.max(long, s.tick - what.since); return; }
        if (!what || s.tick - what.since > SEASON || x.grade === 'danger' || (x.action.do === 'build' && x.action.kind === what.kind)) return;
        // Whatever takes of the same stuff must leave what is being saved for, if there was so much.
        const t = press(s, x).t;
        for (const g of ['boards', 'stone', 'timber'] as const) {
          const cost = x.action.do === 'build' && !['sawpit', 'woodcutter', 'quarry'].includes(x.action.kind) ? RULES[x.action.kind].cost[g] ?? 0 : x.action.do === 'order' && x.action.order.type === 'TRACK' ? inStore(s, g) - inStore(t, g) : 0;
          if (cost > 0 && (RULES[what.kind].cost[g] ?? 0) > 0) spent += Number(inStore(s, g) - cost < (RULES[what.kind].cost[g] ?? 0));
        }
      });
    }
    check(said > 3 && spent === 0, `nothing is advised that spends it (${said} times said, ${spent} spent)`);
    check(built > 0 && long <= 2 * SEASON + 120, `it is built, or no more is said of it (${built} built, ${long} ticks the longest)`);
  });
  section('advice: says that nothing is held up only when nothing is', () => {
    let calm = 0; let not = 0;
    const hear = (s: GameState, k: Kept) => {
      const x = k.now;
      if (x?.grade === 'aim') {
        const held = bottlenecks(s).length > 0;
        if (x.calm) calm++; else not++;
        check(!(held && x.calm) && /[Nn]othing is (badly )?held up/.test(x.why) === !!x.calm, `${x.id}: "${x.why}" is said over ${bottlenecks(s).length} things held up`);
      }
      if (!x) {
        const said = wayOn(s);
        const n = s.buildings.filter(b => b.kind === 'cottage' && b.homes && b.tenure === 'cottar' && refusal(s, { type: 'TENURE', id: b.id, tenure: 'customary' }) === null).length;
        check(!/nothing more to let/i.test(said) && (!/could still be let/.test(said) || Number(/(\d+) cottages? could still/.exec(said)?.[1]) === n), `what could be let is counted as it is: ${said}`);
      }
    };
    for (const f of ['gift', 'noroad', 'peat3']) { let s = kept(f); let k = nothingKept(); for (let i = 0; i < 60 && s.status === 'active' && !s.saga?.ask; i++) { k = keepTo(s, k); hear(s, k); if (k.now) k = notNow(s, k); s = processAction(s, { type: 'ADVANCE', ticks: 20 }); } }
    playAdvice(begin('calm-1', PRESETS.long.setup), 6 * YEAR, hear);
    playAdvice(begin('calm-2', story), 5 * YEAR, hear);
    check(not > 20, `enough was heard (${calm} calm, ${not} not)`);
  });
  section('advice: small truths', () => {
    // Beside butter and cheese in the store nobody says that oats and fish are all there is.
    for (const f of ['court', 'feast', 'gift', 'noroad']) { const s = kept(f); for (const x of everything(s)) check(!(/Oats and fish are all/.test(x.why) && inStore(s, 'dairy') + inStore(s, 'meat') > 0), `${f}: ${x.why}`); }
    const p = kept('peat3');
    const shut: GameState = { ...p, chapter: { ...p.chapter, stage: 'sick' } };
    check(!/They come one at a time|brings one/.test(wayOn(shut)) && !/They come one at a time|brings one/.test(comesFirst(shut, 'last')) && /road is shut/.test(comesFirst(shut, 'homes')), `with the road shut nobody is said to be coming: ${comesFirst(shut, 'last')}`);
    const f = kept('feast');
    const poor: GameState = { ...f, silver: 900, buildings: f.buildings.map((b, i) => (i ? b : { ...b, stock: { ...b.stock, ale: b.stock.ale + 12 } })) };
    check(/kept back for the next two quarter days/.test(comesFirst(poor, 'kin')), `why a feast that could be paid for must wait: ${comesFirst(poor, 'kin')}`);
  });
  const heeds = (name: string, seeds: readonly string[], difficulties: readonly string[], last: number) => section(name, () => {
    const tally: Record<string, number> = { thriving: 0, held: 0, faded: 0, lost: 0 };
    for (const difficulty of difficulties) for (const seed of seeds) {
      const r = playHeeding(createInitialState('heed', 'The Stanleys', { seed, setup: { ...PRESETS.saga.setup, difficulty }, createdAt: 0 }), last);
      const at = `${difficulty}, ${seed}`;
      for (const l of r.lines) tally[l.result]++;
      const share = (n: number) => (n * 100) / r.looks;
      console.log(`     ${at.padEnd(20)} ${r.lines.map(l => l.result[0]).join('')}  nothing to order at ${share(r.silent).toFixed(0)} looks in 100, ${share(r.mute).toFixed(1)} of them wrongly; wages unpaid ${(r.unpaid / YEAR).toFixed(1)} years at the longest, a site untouched ${(r.stood / YEAR).toFixed(1)}; ${r.undone} orders undone for nothing, ${r.turned} with reason, ${r.down} buildings pulled down, ${r.under} times under the bills`);
      check(r.lines.length === last && r.lines.every(l => l.result !== 'lost'), `${at}: whoever only does as he is advised gets through`);
      check(share(r.mute) <= 4, `${at}: at ${share(r.mute).toFixed(1)} looks in 100 nothing was said while an order would have mended something (${JSON.stringify(r.missed)})`);
      check(share(r.dumb) <= 3, `${at}: and at ${share(r.dumb).toFixed(1)} it was not said what is waited for`);
      check(r.unpaid <= 1.75 * YEAR, `${at}: wages went unpaid for ${(r.unpaid / YEAR).toFixed(1)} years`);
      check(r.undone <= last && r.undone + r.turned <= 3 * last, `${at}: ${r.undone} orders were taken back on advice within the year for nothing, and ${r.turned} with reason (${r.undoing.join('; ')})`);
      check(r.under <= 1 + last / 4, `${at}: ${r.under} orders left less than the next two quarter days want`);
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
