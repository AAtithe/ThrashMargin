/**
 * The scripted player of the story: the seven chapters from Lady Day 1345 to Lady Day 1484, by the orders and refusals a
 * person has. The first chapter by the game's own advice, the rest by the planner (src/sim/plan.ts), with the aims, the
 * questions and the years between on top. A measuring stick, not an opponent.
 *
 *   npx tsx scripts/saga.ts [seed] [gentle|fair|hard] [plant|save|arm|turn] [first|second|third|sound]
 *       one story, a line to a chapter
 *   npx tsx scripts/saga.ts many <seeds> [difficulty] [policy] [answers] [from]
 *       so many stories, and what they came to by chapter
 */
import { CHAPTERS, answerRefusal, aimsOf, chapterOf, inTheField, promised, promisedPrice, questionOf, reached, wayTo } from '../src/sim/chapters';
import { keepTo } from '../src/sim/advice';
import { homesIn, tierName } from '../src/sim/growth';
import { inStore } from '../src/sim/logistics';
import { LORDS, lordOf } from '../src/sim/lords';
import { manorsOf } from '../src/sim/land';
import { borders } from '../src/sim/realm';
import { money } from '../src/sim/money';
import { objectives } from '../src/sim/objectives';
import { processAction, refusal } from '../src/sim/orders';
import { growTurn } from '../src/sim/plan';
import { FOOD, PRESETS, SEASON, YEAR } from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';
import { foodInStore, waits } from '../src/sim/tick';
import type { GameAction, GameState, Kind, Memo, Policy } from '../src/sim/types';
import { build } from './bot';
import { follow } from './drive-advice';
import { landTurn } from './realm';
import { warTurnOf } from './warplay';

export type Chooser = 'first' | 'second' | 'third' | 'sound';
export interface SagaPlan { policy: Policy | 'turn'; answers: Chooser }
export const SOUND: SagaPlan = { policy: 'turn', answers: 'sound' };
/** What a steward would say to each question, best first, when there is silver and there are men for it. */
const SAYS: Record<string, string[]> = {
  tofts: ['both', 'one'], terms: ['ease'], sheep: ['plough'], wage: ['law'], ponsonby: ['seal', 'wait'], fellwatch: ['hire', 'men'], ransom: ['pay'], france: ['men', 'silver'], dues: ['share'], france2: ['silver', 'men'],
  egremont: ['egremont', 'none'], abbey: ['serjeant', 'attorney'], guests: ['open', 'plain'], match: ['feast', 'quiet'], badge: ['stanley'], henry: ['shelter'], fee: ['ask'], berwick: ['kept', 'men'], lathom: ['weather'],
};
/** Households under which a dale has none to spare for the planner’s way of doing things. */
const SMALL = 20;
/** The years between, by what the chapter to come will ask for. */
const TURNS: readonly Policy[] = ['plant', 'plant', 'save', 'plant', 'plant', 'arm'];

export function answerFor(s: GameState, how: Chooser): string {
  const ask = s.saga!.ask!.id;
  const open = questionOf(s)!.choices.filter(c => answerRefusal(s, ask, c.id) === null);
  if (!open.length) throw new Error(`no answer can be given to ${ask}`);
  // Never the last pound for a promise.
  const wise = how === 'sound' ? SAYS[ask]?.find(id => open.some(c => c.id === id)) : undefined;
  return wise ?? open[how === 'second' ? 1 % open.length : how === 'third' ? open.length - 1 : 0].id;
}

/** The chapter's own business, on top of the planner's: one look. */
function aimTurn(s: GameState): GameState {
  const no = s.saga!.chapter;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  const fed = foodInStore(s) * 2 >= homesIn(s);
  // What the chapter counts by the load is served before the rest of the dale.
  const chain: Partial<Record<string, Kind[]>> = { wool: ['sheepfold'], ale: ['malthouse', 'brewhouse'], cloth: ['sheepfold', 'weaver', 'fulling'], iron: ['charcoal', 'ironpit', 'bloomery'] };
  const wants = new Set(homesIn(s) < SMALL ? [] : objectives(s).filter(o => !s.chapter.met.includes(o.id)).flatMap(o => chain[o.id] ?? []));
  for (const b of s.buildings) if (b.up && Object.values(chain).some(k => k!.includes(b.kind)) && b.first !== (fed && wants.has(b.kind))) order({ type: 'FIRST', id: b.id, first: !b.first });
  for (const k of wants) if (fed && !s.buildings.some(b => b.kind === k) && s.buildings.filter(b => !b.up).length < 3 + s.tier) s = build(s, k, true);
  for (const o of objectives(s)) {
    if (s.chapter.met.includes(o.id)) continue;
    const w = wayTo(s, o.id);
    if (!w || !fed) continue;
    if ('order' in w) { order(w.order); continue; }
    if ('build' in w) { if (!s.buildings.some(b => b.kind === w.build) && s.buildings.filter(b => !b.up).length < 3 + s.tier) s = build(s, w.build, true); continue; }
    const b = s.buildings.filter(x => x.kind === w.raise && x.up).sort((p, q) => q.level - p.level)[0];
    if (b && !b.pile) order({ type: 'RAISE', id: b.id });
  }
  // Barley past what the maltster wants is silver, and so is hay past the winter's.
  if (s.trade.barley.sell !== 16) order({ type: 'TRADE', good: 'barley', sell: 16, buy: 0 });
  if (s.trade.hay.sell !== 40) order({ type: 'TRADE', good: 'hay', sell: 40, buy: 0 });
  // Silver comes of tenants: half the households hold by custom, those with a hand to spare for it first.
  const held = s.buildings.reduce((n, b) => n + (b.tenure === 'customary' ? b.homes : 0), 0);
  if (fed && s.tick % 600 === 0 && held * Number(process.env.CU ?? 2) < homesIn(s)) for (const b of s.buildings.filter(x => x.kind === 'cottage' && x.tenure === 'cottar' && x.adults > x.homes).sort((p, q) => q.adults - q.homes - p.adults + p.homes || p.id - q.id)) if (order({ type: 'TENURE', id: b.id, tenure: 'customary' })) break;
  if (no === 3 && promised(s) >= 0 && !s.holds!.includes(promised(s))) {
    order({ type: 'BUY', manor: promised(s) });
    // Every penny is wanted for it: wages by custom, and only bread of the packmen.
    if (s.terms.wage === 'good') order({ type: 'TERMS', wage: 'custom', rent: s.terms.rent });
    if (s.silver > 600) for (const g of ['timber', 'boards', 'stone', 'peat'] as const) if (s.trade[g].buy) order({ type: 'TRADE', good: g, sell: s.trade[g].sell, buy: 0 });
  }
  if (no === 5 && !s.buildings.some(b => b.kind === 'hall' && b.level > 2)) for (const [good, n] of [['stone', 14], ['slate', 8], ['boards', 12]] as const) if (s.silver > 200) order({ type: 'TRADE', good, sell: Math.max(n, s.trade[good].sell), buy: n });
  if (no === 6 && s.silver > 500) order({ type: 'TRADE', good: 'arms', sell: 12, buy: 10 });
  if (no >= 6 && s.saga!.lords) {
    const best = LORDS.map(k => [k, lordOf(s, k)!.favour] as const).sort((p, q) => q[1] - p[1])[0];
    if (s.silver > 1400) for (const k of no === 7 ? LORDS.filter(x => x !== 'crown' && lordOf(s, x)!.favour < 52) : [best[1] < 72 ? best[0] : 'crown'] as const) order({ type: 'GIFT', house: -2 - LORDS.indexOf(k), good: null, n: 960 });
    if (s.silver > 1400 && s.realm!.standing < 72) order({ type: 'GIFT', house: -1, good: null, n: 960 });
  }
  if (no === 7) {
    const now = s.guard!.kept?.men ?? 0;
    const spare = Math.floor((s.silver - 900) / 240);
    if (spare > 0 && now < 24) for (const n of [Math.min(24, now + spare), 18, 12]) if (n > now && order({ type: 'RETAIN', men: n })) break;
    if (s.silver > 1200) order({ type: 'TRADE', good: 'arms', sell: 30, buy: 20 });
  }
  return s;
}

/** A small dale is run by what the game itself advises (src/sim/advice.ts), as a player new to it would. `memo` keeps what was put off, and until when. */
function adviceTurn(s: GameState, memo: Memo): GameState {
  for (let k = 0; k < 6; k++) {
    const x = keepTo(s, { now: null, seen: 0, later: memo }).now;
    if (!x) return s;
    const t = follow(s, x);
    if (t !== s) return t;
    memo[x.id] = s.tick + SEASON;
  }
  return s;
}

/** One look at anything that waits, and then at the dale. Returns the same object only when there is nothing to be done but let time pass. */
export function sagaTurn(s: GameState, memo: Memo, plan: SagaPlan = SOUND): GameState {
  if (s.chapter.stage === 'warned' && s.chapter.choice === null) return processAction(s, { type: 'CHOOSE', choice: 'shut' });
  if (s.saga!.ask) return processAction(s, { type: 'ANSWER', ask: s.saga!.ask.id, choice: answerFor(s, plan.answers) });
  if (s.status !== 'active') return s;
  if (s.tick % 100) return s;
  if (s.saga!.chapter === 1 || homesIn(s) < SMALL) return adviceTurn(s, memo);
  s = growTurn(s, memo, 100, true);
  // Land after Ponsonby and not before it.
  const saving = s.saga!.chapter === 3 && promised(s) >= 0 && !s.holds!.includes(promised(s));
  if (!saving) s = landTurn(s);
  s = aimTurn(s);
  return s.guard ? warTurnOf(s, 'ready', memo) : s;
}
/** A chapter to its close. */
export function playChapter(s: GameState, memo: Memo = {}, plan: SagaPlan = SOUND, each?: (s: GameState) => void, until = Infinity): GameState {
  while (s.status === 'active' && s.tick < until) {
    s = sagaTurn(s, memo, plan);
    if (waits(s)) continue;
    const every = 100;
    const t = processAction(s, { type: 'ADVANCE', ticks: Math.min(until - s.tick, every - (s.tick % every)) });
    if (t === s) throw new Error(`the clock has stopped: ${refusal(s, { type: 'ADVANCE', ticks: 1 })}`);
    s = t;
    each?.(s);
  }
  return s;
}
export interface Line { chapter: number; opened: number; households: number; silver: number; manors: number; tier: number; aims: number; of: number; missed: string[]; reached: number; result: string; ms: number; turn: number }
/** The whole story, or as much of it as there is before the dale is empty. */
export function playSaga(seed: string, difficulty = 'gentle', plan: SagaPlan = SOUND, each?: (s: GameState) => void): { s: GameState; lines: Line[] } {
  let s = createInitialState('saga', 'The Stanleys', { seed, setup: { ...PRESETS.saga.setup, difficulty }, createdAt: 0 });
  const lines: Line[] = [];
  let turn = 0;
  for (;;) {
    const opened = homesIn(s);
    const t0 = performance.now();
    s = playChapter(s, {}, plan, each);
    const all = aimsOf(s) ?? objectives(s);
    lines.push({
      chapter: s.saga!.chapter, opened, households: homesIn(s), silver: s.silver, manors: s.holds!.length, tier: s.tier, aims: s.chapter.met.length, of: all.length, missed: all.filter(o => !s.chapter.met.includes(o.id)).map(o => o.id),
      reached: reached(s), result: s.result!, ms: Math.round(performance.now() - t0), turn,
    });
    if (s.result === 'lost' || s.saga!.done) return { s, lines };
    const t1 = performance.now();
    const next = processAction(s, { type: 'TURN', policy: plan.policy === 'turn' ? TURNS[s.saga!.chapter - 1] : plan.policy });
    if (next === s) throw new Error('the page would not turn');
    s = next;
    turn = Math.round(performance.now() - t1);
  }
}
const row = (l: Line) => `${CHAPTERS[l.chapter - 1].from} ${CHAPTERS[l.chapter - 1].title.padEnd(21)} ${String(l.opened).padStart(4)} to ${String(l.households).padStart(3)} households ${money(l.silver).padStart(12)} ${String(l.manors).padStart(3)} manors ${tierName(l.tier).padEnd(11)} aims ${l.aims}/${l.of} ${String(l.reached).padStart(6)} ${l.result.padEnd(8)} ${(l.ms / 1000).toFixed(1)}s, turned in ${l.turn} ms${l.missed.length ? `  (not: ${l.missed.join(', ')})` : ''}`;

if (process.argv[1]?.endsWith('saga.ts')) {
  const args = process.argv.slice(2);
  const many = args[0] === 'many';
  if (many) args.shift();
  const plan: SagaPlan = { policy: (args[2] ?? 'turn') as SagaPlan['policy'], answers: (args[3] ?? 'sound') as Chooser };
  if (!many) {
    const { s, lines } = playSaga(args[0] ?? 's1', args[1], plan);
    for (const l of lines) console.log(row(l));
    if (s.guard) console.log(`men for the field ${inTheField(s)}; standing ${s.realm!.standing}; ${LORDS.map(k => `${k} ${lordOf(s, k)?.favour ?? '-'}`).join(', ')}; neighbours ${s.realm!.houses.map(h => `${h.key} ${h.failed ? 'gone' : homesIn(h.dale)}`).join(', ')}; arms ${inStore(s, 'arms')}; land beside ${manorsOf(s).manors.filter(x => borders(manorsOf(s), s.holds!, x.id) && !s.holds!.includes(x.id)).length}`);
    if (s.result === 'lost') console.log(s.news.slice(-10).map(n => n.text).join('\n'), chapterOf(s)?.title, FOOD.map(g => `${g} ${inStore(s, g)}`).join(' '), (s.tick / YEAR).toFixed(1));
  } else {
    const n = Number(args[0] ?? 20);
    const from = Number(args[4] ?? 0);
    const by: Line[][] = CHAPTERS.map(() => []);
    for (let i = from; i < from + n; i++) for (const l of playSaga(`saga-${i}`, args[1], plan).lines) by[l.chapter - 1].push(l);
    const mid = (x: number[]) => x.slice().sort((p, q) => p - q)[x.length >> 1] ?? 0;
    console.log(`${n} stories, ${args[1] ?? 'gentle'}, ${plan.policy}, ${plan.answers}`);
    by.forEach((l, i) => l.length && console.log(`${CHAPTERS[i].title.padEnd(21)} ${l.length} played; households ${mid(l.map(x => x.opened))} to ${mid(l.map(x => x.households))} (least ${Math.min(...l.map(x => x.households))}); silver ${money(mid(l.map(x => x.silver)))}; manors ${mid(l.map(x => x.manors))}; tier ${mid(l.map(x => x.tier))}; aims ${(l.reduce((t, x) => t + x.aims, 0) / l.length).toFixed(1)} of ${l[0].of}; reached ${mid(l.map(x => x.reached))} (${Math.min(...l.map(x => x.reached))} to ${Math.max(...l.map(x => x.reached))}); ${['thriving', 'held', 'faded', 'lost'].map(r => `${r} ${l.filter(x => x.result === r).length}`).join(', ')}; ${(l.reduce((t, x) => t + x.ms, 0) / l.length / 1000).toFixed(1)}s`));
  }
}
