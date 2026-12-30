/**
 * The scripted player of the story: the eight chapters from Lady Day 1345 to Michaelmas 1485, by the orders and refusals a
 * person has. The first chapter by the game's own advice, the rest by the planner (src/sim/plan.ts), with the aims, the
 * questions and the years between on top. A measuring stick, not an opponent.
 *
 *   npx tsx scripts/saga.ts [seed] [gentle|fair|hard] [plant|save|arm|turn] [first|second|third|sound] [turn|early|late|stand|stay|king|word]
 *       one story, a line to a chapter
 *   npx tsx scripts/saga.ts many <seeds> [difficulty] [policy] [answers] [from]
 *       so many stories, and what they came to by chapter
 */
import '../src/sim/allwings';
import { CHAPTERS, answerRefusal, aimsOf, chapterOf, inTheField, lastAim, promised, questionOf, reached, tickOf, wayTo } from '../src/sim/chapters';
import { STORY, landing } from '../src/sim/pielbase';
import { pielAnswer, pielHides, pielTurn, type PielPlan } from './piel-plans';
import { given, keepTo, notNow, nothingKept, wayOn, type Kept } from '../src/sim/advice';
import { MARCH_DAYS, PACES, TOO_LATE, fedOnly, musterForecast, musterOf } from '../src/sim/bosworth';
import type { Sent } from '../src/sim/host';
import type { Company, Field, Pace } from '../src/sim/types';
import { heirOf } from '../src/sim/family';
import { homesIn, landOf, raiseCost, tierName } from '../src/sim/growth';
import { billsAhead, roadOpen, wageBill } from '../src/sim/manor';
import { roadLoad } from '../src/sim/roads';
import { busyHands, inStore, totalHands } from '../src/sim/logistics';
import { LORDS, lordOf } from '../src/sim/lords';
import { manorsOf } from '../src/sim/land';
import { borders } from '../src/sim/realm';
import { money } from '../src/sim/money';
import { objectives } from '../src/sim/objectives';
import { processAction, refusal, spots, trackCost } from '../src/sim/orders';
import { growTurn } from '../src/sim/plan';
import { FOOD, PRESETS, RULES, SEASON, TRACK_TIER, YEAR } from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';
import { foodInStore, waits } from '../src/sim/tick';
import { bottlenecks } from '../src/sim/why';
import type { GameAction, GameState, Kind, Memo, Policy } from '../src/sim/types';
import { build, joinUp } from './bot';
import { network } from '../src/sim/route';
import { follow } from './drive-advice';
import { landTurn } from './realm';
import { warTurnOf } from './warplay';

export type Chooser = 'first' | 'second' | 'third' | 'sound';
export interface SagaPlan { policy: Policy | 'turn'; answers: Chooser; road?: RoadPlan; open?: boolean; /** The ninth chapter, for a story that goes on to it (piel-plans.ts). */ piel?: PielPlan }
export const SOUND: SagaPlan = { policy: 'turn', answers: 'sound' };
/** What is done about Bosworth: who goes, for whom and when they strike, and what is said to the three who write. */
export type RoadPlan = 'turn' | 'early' | 'late' | 'stand' | 'stay' | 'king' | 'word';
export const ROADS: Record<RoadPlan, { go: boolean; side: 0 | 1 | -1; when: 'early' | 'charge' | 'late'; fight: boolean; says: Record<string, string[]> }> = {
  /** For Henry, when the king rides. */
  turn: { go: true, side: 0, when: 'charge', fight: true, says: { king: ['road'], cousin: ['stand'], tudor: ['word'] } },
  /** For Henry, before anybody else is sure. */
  early: { go: true, side: 0, when: 'early', fight: true, says: { king: ['none'], cousin: ['bread', 'stand'], tudor: ['word'] } },
  /** For Henry, once it is a safe bet. */
  late: { go: true, side: 0, when: 'late', fight: true, says: { king: ['road'], cousin: ['stand'], tudor: ['keep'] } },
  stand: { go: true, side: -1, when: 'charge', fight: false, says: { king: ['road'], cousin: ['stand'], tudor: ['keep'] } },
  stay: { go: false, side: -1, when: 'charge', fight: false, says: {} },
  /** For Richard, with a cousin who will say a word afterwards. */
  king: { go: true, side: 1, when: 'charge', fight: true, says: { king: ['road'], cousin: ['stand'], tudor: ['keep'] } },
  /** For Richard, having given him his word, from the beginning. */
  word: { go: true, side: 1, when: 'early', fight: true, says: { king: ['word'], cousin: ['show'], tudor: ['send'] } },
};
/** What a steward would say to each question, best first, when there is silver and there are men for it. */
const SAYS: Record<string, string[]> = {
  tofts: ['both', 'one'], terms: ['ease'], sheep: ['plough'], wage: ['law'], ponsonby: ['seal', 'wait'], fellwatch: ['old'], ransom: ['pay'], france: ['men', 'silver'], dues: ['share'], france2: ['silver', 'men'],
  egremont: ['egremont', 'none'], abbey: ['serjeant', 'attorney'], guests: ['open', 'plain'], match: ['feast', 'quiet'], badge: ['stanley'], henry: ['shelter'], fee: ['ask'], berwick: ['kept', 'men'], lathom: ['weather'],
  millom: ['lead', 'none'], solway: ['lead', 'none'], array: ['list'], loan: ['none'], ready: ['ready'], sands: ['sands'], loaf: ['buy', 'some', 'half'],
};
/** Households under which a dale has none to spare for the planner’s way of doing things, and does as the game itself advises. */
const SMALL = 20;
/** The years between, by what the chapter to come will ask for. */
const TURNS: readonly Policy[] = ['plant', 'plant', 'save', 'plant', 'plant', 'arm', 'save'];

/** What this player puts first in the years to come. */
export const turnFor = (s: GameState, plan: SagaPlan = SOUND): Policy => (plan.policy === 'turn' ? TURNS[s.saga!.chapter - 1] : plan.policy);

export function answerFor(s: GameState, how: Chooser, road: RoadPlan = 'turn'): string {
  const ask = s.saga!.ask!.id;
  const open = questionOf(s)!.choices.filter(c => answerRefusal(s, ask, c.id) === null);
  if (!open.length) throw new Error(`no answer can be given to ${ask}`);
  // Never the last pound for a promise.
  const wise = how === 'sound' || ROADS[road].says[ask] ? (ROADS[road].says[ask] ?? SAYS[ask])?.find(id => open.some(c => c.id === id)) : undefined;
  return wise ?? open[how === 'second' ? 1 % open.length : how === 'third' ? open.length - 1 : 0].id;
}

// ---------------------------------------------------------------------------------------------
// Men away.

/** Bread for a hundred and forty men, bought on the road at what is asked there, in pence. */
const ROAD_PURSE = 1400;
/** Everybody there are arms and bread for, bills first, and never so many that the hall is left with nobody: or null when there is not one company. */
export function whoGoes(s: GameState): Sent[] | null {
  const m = musterOf(s);
  const left = new Map(m.rows.map(r => [r.manor, 0]));
  for (const r of m.rows) if (r.arm !== 'arms') left.set(r.manor, Math.max(left.get(r.manor)!, r.most));
  const send: Sent[] = [];
  let men = Math.min(m.men, 220);
  let beasts = m.ponies;
  // Some of the ponies are wanted for the bread.
  const most = { ...m.most, horse: m.most.bill > 24 ? Math.min(m.most.horse, beasts >> 2) : 0 };
  for (const arm of ['horse', 'bill', 'bow'] as const) {
    let n = Math.min(most[arm], men, arm === 'bow' ? 96 : 120);
    if (arm === 'bill') n = Math.min(n, m.most.bill - send.reduce((k, x) => k + x.men, 0));
    if (n < 8) continue;
    if (arm === 'horse') beasts -= n;
    men -= n;
    for (const r of m.rows.filter(x => x.arm === arm)) { const k = Math.min(n, left.get(r.manor)!, r.most); if (k > 0) { send.push({ manor: r.manor, arm, men: k }); left.set(r.manor, left.get(r.manor)! - k); n -= k; } }
  }
  for (const r of m.rows) if (r.arm === 'arms' && r.most >= 8) send.push({ manor: r.manor, arm: 'arms', men: r.most });
  // No more than the page says can be fed to the end of the road.
  return send.length && musterForecast(s, send) ? fedOnly(s, send) : null;
}
/** As fast as it takes to be there in time, and no faster. */
export function paceFor(s: GameState): Pace {
  const m = s.march!;
  const left = MARCH_DAYS - m.day;
  return m.miles <= left * PACES.easy.miles ? 'easy' : m.miles <= left * PACES.steady.miles ? 'steady' : 'hard';
}
/** The two smaller fields are left to the captain. At Bosworth the cause is said when the plan has it, and everybody goes for whoever is nearest. */
export function fieldTurn(s: GameState, road: RoadPlan): GameState {
  const f = s.field!;
  const order = (a: GameAction) => { if (refusal(s, a) === null) s = processAction(s, a); };
  if (f.won !== null) return processAction(s, { type: 'LEAVE' });
  if (f.id !== 'bosworth') { order({ type: 'HAND_OVER' }); order({ type: 'FIGHT', ticks: 600 }); return s; }
  const p = ROADS[road];
  if (!f.marks.cause && (p.when === 'early' || (p.when === 'charge' ? f.marks.charge : f.tick > Math.max(f.marks.joined ?? 0, f.marks.stays ?? 0) + TOO_LATE && (f.marks.joined || f.marks.stays)))) order({ type: 'FIELD', order: { do: 'cause', side: p.side } });
  if (p.fight && f.marks.cause) {
    const at = (x: Field, side: 0 | 1) => x.companies.filter(c => c.men > 0 && c.state !== 'gone' && c.state !== 'rout' && x.parties[c.party].side === side && x.parties[c.party].key !== 'you');
    const foes = at(f, p.side ? 0 : 1);
    const far = (a: Company, b: Company) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    for (const c of f.companies) if (c.party === 0 && c.state !== 'fight' && foes.length) {
      const o = foes.reduce((q, x) => (far(c, x) < far(c, q) ? x : q));
      order({ type: 'FIELD', order: { do: 'company', id: c.id, order: { do: c.arm === 'bow' && c.shafts ? 'at' : 'charge', foe: o.id } } });
    }
  }
  order({ type: 'FIGHT', ticks: 50 });
  return s;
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
  // More corn than two years' bread is no use to anybody: half the ploughs stand until the stones have caught up, and their hands with them.
  if (inStore(s, 'oats') > homesIn(s) * 3) for (const [k, b] of s.buildings.filter(x => x.kind === 'farm' && x.up).entries()) if (k % 2 && b.on) order({ type: 'WORK', id: b.id, on: false });
  const hay = inStore(s, 'hay') > homesIn(s) + 20;
  if (hay) for (const b of s.buildings) if (b.kind === 'meadow' && b.up && b.on) order({ type: 'WORK', id: b.id, on: false });
  if (no === 3 && promised(s) >= 0 && !s.holds!.includes(promised(s))) {
    order({ type: 'BUY', manor: promised(s) });
    // Every penny is wanted for it: wages by custom, and only bread of the packmen.
    if (s.terms.wage === 'good') order({ type: 'TERMS', wage: 'custom', rent: s.terms.rent });
    if (s.silver > 600) for (const g of ['timber', 'boards', 'stone', 'peat'] as const) if (s.trade[g].buy) order({ type: 'TRADE', good: g, sell: s.trade[g].sell, buy: 0 });
  }
  if (no === 5 && !s.buildings.some(b => b.kind === 'hall' && b.level > 2)) for (const [good, n] of [['stone', 14], ['slate', 8], ['boards', 12]] as const) if (s.silver > 200) order({ type: 'TRADE', good, sell: Math.max(n, s.trade[good].sell), buy: n });
  if (no === 6 && s.silver > 500) order({ type: 'TRADE', good: 'arms', sell: 12, buy: 10 });
  if (no >= 6 && no < 8 && s.saga!.lords) {
    // Whom the great are to be courted, and with what, as the game itself says (chapters.ts, wayTo): never with what the next two quarter days will want.
    for (let k = 0; k < 4; k++) { const w = wayTo(s, no === 6 ? 'last' : 'two'); if (!w || !('order' in w) || !order(w.order)) break; }
  }
  if (no === 9) {
    const w = wayTo(s, 'crown');
    if (w && 'order' in w) order(w.order);
    for (const b of s.buildings) if (b.up && !b.on && ['charcoal', 'bloomery', 'ironpit'].includes(b.kind)) order({ type: 'WORK', id: b.id, on: true });
    order({ type: 'TRADE', good: 'arms', sell: 40, buy: s.silver > 1800 && inStore(s, 'arms') < 24 ? 24 : 0 });
    order({ type: 'TRADE', good: 'bread', sell: 99, buy: s.silver > 2400 && foodInStore(s) < homesIn(s) * 2 ? 40 : 0 });
    order({ type: 'TRADE', good: 'timber', sell: 60, buy: s.silver > 1500 ? 30 : 0 });
    for (const b of s.buildings) if (b.kind === 'cottage' && (!b.up || b.pile) && !b.first) order({ type: 'FIRST', id: b.id, first: true });
  }
  if (no === 8) {
    // Bread first, and never the last pounds: what the road would cost to feed is kept by from the first day. Bills with what is over that.
    const purse = s.tick >= tickOf(1485) ? ROAD_PURSE : ROAD_PURSE >> 1;
    order({ type: 'TRADE', good: 'arms', sell: 60, buy: s.silver > purse + 900 && inStore(s, 'arms') < 30 ? 30 : 0 });
    order({ type: 'TRADE', good: 'bread', sell: 99, buy: s.silver > purse ? 90 : 0 });
    order({ type: 'TRADE', good: 'iron', sell: 12, buy: s.silver > purse ? 6 : 0 });
    // A cottage begun is served before anything else is.
    for (const b of s.buildings) if (b.kind === 'cottage' && (!b.up || b.pile) && !b.first) order({ type: 'FIRST', id: b.id, first: true });
    for (const g of ['boards', 'stone', 'slate', 'peat'] as const) if (s.trade[g].buy) order({ type: 'TRADE', good: g, sell: s.trade[g].sell, buy: 0 });
    if (s.trade.timber.sell !== 60) order({ type: 'TRADE', good: 'timber', sell: 60, buy: s.silver > purse + 300 ? 50 : 0 });
    const spare = Math.floor((s.silver - 6000) / 240);
    const now = s.guard!.kept?.men ?? 0;
    if (spare > 0 && now < 24) order({ type: 'RETAIN', men: Math.min(24, now + spare) });
  }
  if (no === 7) {
    const son = heirOf(s);
    if (son && s.silver > 1500) order({ type: 'SCHOOL', person: son.id, school: 'arms' });
    const now = s.guard!.kept?.men ?? 0;
    const spare = Math.floor((s.silver - 900) / 240);
    if (spare > 0 && now < 24) for (const n of [Math.min(24, now + spare), 18, 12]) if (n > now && order({ type: 'RETAIN', men: n })) break;
    // In the last year what is felled is kept for staves, and goes to no saw and no pit.
    if (s.tick >= tickOf(1484) - 2 * SEASON) for (const b of s.buildings) if (b.up && b.on && (b.kind === 'sawpit' || b.kind === 'charcoal')) order({ type: 'WORK', id: b.id, on: false });
    // A bow is no use to a man without a stave: timber is kept for them, and arms bought.
    if (s.silver > 600) order({ type: 'TRADE', good: 'arms', sell: 40, buy: 30 });
    if (s.trade.timber.sell !== 60) order({ type: 'TRADE', good: 'timber', sell: 60, buy: s.silver > 300 ? 50 : 0 });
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

/** Terms. Silver comes of tenants and work of cottars: a third hold by custom, while there are hands to spare for it, and a few go back to the lord's work when every hand is wanted. */
function tenures(s: GameState): GameState {
  if (s.tick % 300) return s;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  const h = homesIn(s);
  const held = (t: string) => s.buildings.reduce((n, b) => n + (b.tenure === t ? b.homes : 0), 0);
  const free = totalHands(s) - busyHands(s);
  // While Ponsonby is to be paid for it is silver first, and half of them.
  const most = s.saga!.chapter < 4 && !s.holds!.includes(promised(s)) ? 50 : TENANTS;
  // A word given holds until 1370, and no longer.
  if (s.terms.rent === 'low' && !s.saga!.marks.rents) order({ type: 'TERMS', wage: s.terms.wage, rent: 'custom' });
  const homes = s.buildings.filter(b => b.kind === 'cottage' && b.homes > 0);
  // A dale this small, with nobody idle, wants hands before it wants silver: what is let for rent goes back to the lord's work.
  if (h < THIN && free < 1 && held('customary') > 0) { const b = homes.filter(x => x.tenure === 'customary' && x.heart > 60).sort((p, q) => q.homes - p.homes || p.id - q.id)[0]; if (b) order({ type: 'TENURE', id: b.id, tenure: 'cottar' }); }
  else if (free > (h < THIN ? 1 : -1) && held('customary') * 100 < h * most) { const b = homes.filter(x => x.tenure === 'cottar' && x.adults > x.homes).sort((p, q) => q.adults - q.homes - p.adults + p.homes || p.id - q.id)[0]; if (b) order({ type: 'TENURE', id: b.id, tenure: 'customary' }); }
  for (const [t, n] of [['husbandman', 10], ['customary', most + 6]] as const) if (held(t) * 100 > h * n) { const b = homes.filter(x => x.tenure === t && x.heart > 60).sort((p, q) => q.homes - p.homes || p.id - q.id)[0]; if (b) order({ type: 'TENURE', id: b.id, tenure: 'cottar' }); }
  return s;
}
const TENANTS = 34;
/** Households under which a dale has not the hands to live on rents. */
const THIN = 24;
/** Paths. Where every hand is wanted and too many of them are walking, a flag that does nothing but hand a load from one quiet path to the next is taken up. */
function tidy(s: GameState): GameState {
  if (s.tick % 200 || totalHands(s) > busyHands(s) || s.roads.filter(r => r.c).length * 100 < totalHands(s) * 40) return s;
  const doors = new Set(s.buildings.map(b => b.flag));
  let n = 0;
  for (const f of s.flags) {
    if (n > 2) break;
    if (doors.has(f.id) || f.goods.length > 1) continue;
    const by = s.roads.filter(r => r.a === f.id || r.b === f.id);
    if (by.length !== 2 || by.some(r => (r.w0 + r.w1) * 5 > SEASON) || by[0].len + by[1].len > 160) continue;
    const t = processAction(s, { type: 'REMOVE_FLAG', flag: f.id });
    if (t !== s) { s = t; n++; }
  }
  return s;
}

/** A door that no path leads to is no use to anybody: it gets one, or is pulled down. Hay past what the beasts will eat is not mown. */
function mend(s: GameState): GameState {
  if (s.tick % 600 !== 100) return s;
  const to = network(s).to(s.buildings[0].flag);
  for (const b of s.buildings.filter(x => !to.has(x.flag)).slice(0, 4)) {
    const t = joinUp(s, b.flag, false);
    if (t !== s) { s = t; continue; }
    if (b.kind !== 'cottage' && refusal(s, { type: 'DEMOLISH', id: b.id }) === null) s = processAction(s, { type: 'DEMOLISH', id: b.id });
  }
  return s;
}
/** Stone underfoot is worth a carrier in three. The busiest path that has none is laid as soon as there is stone, and stone is bought for it while there is silver over. */
function tracks(s: GameState): GameState {
  if (s.tier < TRACK_TIER || s.guard?.shut) return s;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  const bare = s.roads.filter(r => !r.track && r.c && r.w0 + r.w1 > 200).sort((p, q) => q.w0 + q.w1 - p.w0 - p.w1 || p.id - q.id);
  for (const r of bare.slice(0, 2)) if (inStore(s, 'stone') >= trackCost(r) + 6) order({ type: 'TRACK', road: r.id });
  if (s.saga!.chapter !== 3 && bare.length > 6 && s.silver > 700 && inStore(s, 'stone') < 24) order({ type: 'TRADE', good: 'stone', sell: 30, buy: 24 });
  return s;
}

/**
 * Something plainly held up that an order would mend, by a reckoning of its own and not the advice's: wages unpaid with cottages to let, silver lying by with nothing to build
 * of, far more bread than will be eaten and nobody told to sell it, a building waiting on a path that could be shared out or stoned. Null when there is nothing so plain.
 */
export function mendable(s: GameState): string | null {
  const h = homesIn(s);
  const homes = s.buildings.filter(b => b.kind === 'cottage' && b.homes > 0);
  const let_ = homes.reduce((n, b) => n + (b.tenure === 'customary' ? b.homes : 0), 0);
  if (s.terms.unpaid && let_ * 3 < h && homes.some(b => b.tenure === 'cottar' && b.adults >= 3 && refusal(s, { type: 'TENURE', id: b.id, tenure: 'customary' }) === null)) return 'unpaid';
  const bread = inStore(s, 'bread') + inStore(s, 'meal');
  if (roadOpen(s) && bread > h * 4 + 20 && s.trade.bread.sell < 0 && s.trade.meal.sell < 0) return 'bread';
  const saving = s.saga?.chapter === 3 && promised(s) >= 0 && !s.holds!.includes(promised(s));
  if (roadOpen(s) && !saving && s.silver > billsAhead(s) * 2 + 600) for (const g of ['stone', 'boards', 'timber'] as const) if (inStore(s, g) < 3 && !s.trade[g].buy) return g;
  const net = network(s);
  // Stone that is promised to what is being built is not there for a path.
  const owed = s.buildings.reduce((n, b) => n + (b.up && !b.pile ? 0 : Math.max(0, ((b.up ? raiseCost(b, b.level + 1) : RULES[b.kind].cost).stone ?? 0) - (b.up ? b.pile!.stone : b.stock.stone))), 0);
  const going = new Set(s.buildings.filter(b => !b.up || b.pile).map(b => b.id));
  for (const f of s.flags) for (const l of f.goods) if (going.has(l.to)) {
    const r = net.way(f.id, l);
    if (!r?.c || roadLoad(s, r, net).waiting < 3) continue;
    if (!r.track && refusal(s, { type: 'TRACK', road: r.id }) === null && inStore(s, 'stone') - owed >= trackCost(r) + 3) return 'path';
    if (totalHands(s) - busyHands(s) > 2 && refusal(s, { type: 'SPACE', road: r.id }) === null && spots(s, landOf(s), r).length <= 2) return 'path';
  }
  return null;
}
/** What came of a story told by the advice alone. */
export interface Heeded {
  s: GameState;
  lines: Line[];
  looks: number;
  /** Looks at which there was no order to give; those of them at which something was held up, and nothing was said of what is waited for; and those at which there was an order that would have mended something (`mendable`). */
  silent: number;
  dumb: number;
  mute: number;
  missed: Record<string, number>;
  /** The longest stretch of quarter days in which wages were not paid in full, and the longest any site stood with nothing done to it, in ticks. */
  unpaid: number;
  stood: number;
  /** Times what was ordered on advice was taken back on advice within the year, buildings pulled down on advice, and orders after which the strongbox held less than the next two quarter days want, though it had held enough. */
  undone: number;
  /** The same where the dale had truly changed since: the last of the boards gone, nothing to burn or to eat, or a strongbox that will not meet the wages. */
  turned: number;
  undoing: string[];
  down: number;
  under: number;
  /** Times each piece of advice was taken. */
  did: Record<string, number>;
}
const lately = new WeakMap<Heeded, Map<string, number>>();
/** Whether the dale is in another case than when it was told the other way, asked of the stores, the hearths and the purse and not of the advice. */
function changed(s: GameState, o: GameAction): boolean {
  const h = homesIn(s);
  if (o.type === 'WORK') {
    const b = s.buildings.find(x => x.id === o.id)!;
    const g = RULES[b.kind].gives;
    if (!o.on) return s.buildings.some(x => x.kind === 'cottage' && x.homes > 0 && x.hungry > 0);
    if (g === 'peat') return inStore(s, 'peat') < h;
    return !!g && inStore(s, g) < 6 && !s.buildings.some(x => x !== b && x.kind === b.kind && x.up && x.on && x.staff > 0);
  }
  if (o.type === 'TENURE') return s.terms.unpaid || s.buildings.some(x => x.kind === 'cottage' && x.homes > 0 && x.hungry > 0);
  if (o.type !== 'TRADE') return false;
  if (o.buy < s.trade[o.good].buy) return s.silver < wageBill(s) * 2;
  return o.good === 'peat' ? inStore(s, 'peat') < h : FOOD.includes(o.good) ? foodInStore(s) + inStore(s, 'oats') < h : inStore(s, o.good) < 3;
}
/** What an advised order did that no advice should: see `undone`, `down` and `under`. Worked out from the orders alone, and not from what the advice remembers. */
function count(r: Heeded, was: GameState, s: GameState, k: Kept): void {
  const act = k.now!.action;
  if (was.silver >= billsAhead(was) && s.silver < was.silver && s.silver < billsAhead(s)) { r.under++; r.undoing.push(`under the bills: ${k.now!.title}, ${money(was.silver)} to ${money(s.silver)}, and ${money(billsAhead(s))} wanted`); }
  if (act.do !== 'order') return;
  const o = act.order;
  if (o.type === 'DEMOLISH') r.down++;
  let at = lately.get(r);
  if (!at) lately.set(r, (at = new Map()));
  const [is, undo] = o.type === 'WORK' ? [`w${o.id}${o.on}`, `w${o.id}${!o.on}`] : o.type === 'TENURE' ? [`t${o.id}${o.tenure}`, `t${o.id}${was.buildings.find(b => b.id === o.id)!.tenure}`]
    : o.type === 'TRADE' && o.buy !== was.trade[o.good].buy ? (o.buy > was.trade[o.good].buy ? [`${o.good}+`, `${o.good}-`] : [`${o.good}-`, `${o.good}+`]) : ['', ''];
  if (!is) return;
  if (s.tick - (at.get(undo) ?? -YEAR) < YEAR) { if (changed(was, o)) r.turned++; else r.undone++; r.undoing.push(`${changed(was, o) ? '' : 'FOR NOTHING: '}${k.now!.title}, ${((s.tick - at.get(undo)!) / YEAR).toFixed(2)} years after`); }
  at.set(is, s.tick);
}
/**
 * The whole story by somebody who does nothing but press the one decision and answer what is put to him: no eye of his own for the dale. It is what the advice must be good
 * enough for (scripts/drive-advice.ts holds it).
 */
export function playHeeding(from: GameState, last = STORY, log?: (s: GameState, text: string) => void, every = 60, look?: (s: GameState, k: Kept) => void, piel?: PielPlan, road?: RoadPlan): Heeded {
  let s = from;
  const r: Heeded = { s, lines: [], looks: 0, silent: 0, dumb: 0, mute: 0, missed: {}, unpaid: 0, stood: 0, undone: 0, turned: 0, undoing: [], down: 0, under: 0, did: {} };
  let k = nothingKept();
  let owed = 0;
  let opened = homesIn(s);
  const site = new Map<number, { at: string; since: number }>();
  for (;;) {
    if (s.status === 'ended') {
      const all = aimsOf(s) ?? objectives(s);
      r.lines.push({ chapter: s.saga!.chapter, opened, households: homesIn(s), silver: s.silver, manors: s.holds!.length, tier: s.tier, aims: s.chapter.met.length, of: all.length, missed: all.filter(o => !s.chapter.met.includes(o.id)).map(o => o.id), reached: reached(s), result: s.result!, ms: 0, turn: 0 });
      log?.(s, `== chapter ${s.saga!.chapter} ${s.result}, reached ${reached(s)}, not met: ${r.lines[r.lines.length - 1].missed.join()}`);
      if (s.result === 'lost' || s.saga!.done || s.saga!.chapter >= last) { r.s = s; return r; }
      s = processAction(s, { type: 'TURN', policy: turnFor(s) });
      opened = homesIn(s);
      k = nothingKept();
      site.clear();
      owed = 0;
      continue;
    }
    if (waits(s)) { s = sagaTurn(s, {}, { ...SOUND, piel, road }); continue; }
    k = keepTo(s, k);
    r.looks++;
    look?.(s, k);
    owed = s.terms.unpaid ? owed || s.tick : 0;
    if (owed) r.unpaid = Math.max(r.unpaid, s.tick - owed);
    let still = 0;
    for (const b of s.buildings) {
      // What stands on land by itself, lost to the hall or come by marriage, is not raised, and does its work as it did: nothing is held up, and no order would mend it.
      if (b.up && (!b.pile || !network(s).to(s.buildings[0].flag).has(b.flag))) { site.delete(b.id); continue; }
      // What is on its way to it and has moved since the last look is something done: a coppice a mile off waits years for two loads that never stop.
      const at = `${b.done}/${b.mason}/${FOOD.length && Object.values(b.up ? b.pile! : b.stock).join()}/${s.flags.filter(f => f.goods.some(l => l.to === b.id)).map(f => f.id).join()}`;
      const was = site.get(b.id);
      if (!was || was.at !== at) site.set(b.id, { at, since: s.tick }); else still = Math.max(still, s.tick - was.since);
    }
    r.stood = Math.max(r.stood, still);
    // While the gates are shut the alarm speaks, and nobody else.
    if (!k.now) { if (s.guard?.shut) r.looks--; else  {
      r.silent++;
      const m = mendable(s);
      if (m) { r.mute++; r.missed[m] = (r.missed[m] ?? 0) + 1; }
      if ((still >= SEASON / 2 || owed || (busyHands(s) >= totalHands(s) && bottlenecks(s).length > 0)) && !/[Ww]aiting for|Every one of|Building|Wages went unpaid|still to find|Everything is here|masons|: /.test(wayOn(s))) r.dumb++;
    } }
    else {
      const t = k.now.action.do === 'lead' ? joinUp(s, k.now.action.flag, false) : follow(s, k.now);
      // What is only to be looked at is read, and stays there until there is something better.
      if (t === s) { if (k.now.action.do !== 'look') k = notNow(s, k); }
      else { const id = k.now.id.split(':')[0]; r.did[id] = (r.did[id] ?? 0) + 1; log?.(s, `${k.now.title} | ${k.now.why}`); count(r, s, t, k); k = given(s, t, k); s = t; }
    }
    const t = processAction(s, { type: 'ADVANCE', ticks: every });
    if (t === s) throw new Error(`the clock has stopped: ${refusal(s, { type: 'ADVANCE', ticks: 1 })}`);
    s = t;
  }
}

/** One look at anything that waits, and then at the dale. Returns the same object only when there is nothing to be done but let time pass. */
export function sagaTurn(s: GameState, memo: Memo, plan: SagaPlan = SOUND): GameState {
  if (s.chapter.stage === 'warned' && s.chapter.choice === null) return processAction(s, { type: 'CHOOSE', choice: 'shut' });
  if (s.saga!.ask) return processAction(s, { type: 'ANSWER', ask: s.saga!.ask.id, choice: s.saga!.coda ? pielAnswer(s, plan.piel) : answerFor(s, plan.answers, plan.road) });
  if (landing(s)) return processAction(s, { type: 'LANDING', hide: pielHides(s, plan.piel) });
  if (s.field?.id === 'esk') return pielTurn(s, plan.piel);
  if (s.field) return fieldTurn(s, plan.road ?? 'turn');
  if (s.march) return processAction(s, { type: 'MARCH', pace: paceFor(s) });
  if (s.saga!.marks.muster === 1) return processAction(s, { type: 'MUSTER', send: ROADS[plan.road ?? 'turn'].go ? whoGoes(s) : null });
  if (s.status !== 'active') return s;
  if (s.tick % 100) return s;
  if (s.saga!.chapter === 1 || homesIn(s) < SMALL) return s.saga!.chapter > 1 ? tidy(aimTurn(adviceTurn(s, memo))) : adviceTurn(s, memo);
  // From Lady Day 1485 what comes in is kept for the road: nothing is begun that is not paid for with something over.
  const road = (s.saga!.chapter === 8 && s.tick >= tickOf(1485) && s.silver < 2400) || (s.saga!.chapter === 9 && (plan.piel === 'sued' ? s.tick >= tickOf(1487) - SEASON && s.tick < tickOf(1487) + 2 * SEASON && s.silver < 6000 : s.tick >= tickOf(1487) + SEASON && s.silver < 2400));
  s = road ? mend(tidy(tenures(s))) : tracks(mend(tidy(tenures(growTurn(s, memo, 100, true, true)))));
  // Land after Ponsonby and not before it.
  const saving = s.saga!.chapter === 3 && promised(s) >= 0 && !s.holds!.includes(promised(s));
  if (!saving && !road) s = landTurn(s, false, 700);
  s = aimTurn(s);
  // Whoever will want a pardon buys nothing until he has it.
  if (s.saga!.chapter === 9 && plan.piel === 'sued' && s.tick < tickOf(1487) + 2 * SEASON) for (const g of ['arms', 'bread', 'timber'] as const) if (s.trade[g].buy) s = processAction(s, { type: 'TRADE', good: g, sell: s.trade[g].sell, buy: 0 });
  return s.guard ? warTurnOf(s, 'ready', memo) : s;
}
/**
 * The eighth chapter by somebody who has read what it asks: cottages begun and the low ones raised on the first morning, bread and iron bought for them and no
 * bills until there are the households. For the lone start, to show that its figure can be met.
 */
export function keenOpening(s: GameState): GameState {
  for (let k = 0; k < 4; k++) s = build(s, 'cottage', true);
  for (const b of s.buildings.filter(x => x.kind === 'cottage' && x.up && x.level < 3).slice(0, 3)) s = processAction(s, { type: 'RAISE', id: b.id });
  return s;
}
export function keenTurn(s: GameState, memo: Memo, plan: SagaPlan = SOUND): GameState {
  s = sagaTurn(s, memo, plan);
  if (waits(s) || s.status !== 'active' || s.tick >= tickOf(1485) + SEASON || homesIn(s) > lastAim(s)[1]) return s;
  const order = (a: GameAction) => { if (refusal(s, a) === null) s = processAction(s, a); };
  order({ type: 'TRADE', good: 'iron', sell: 12, buy: 6 });
  order({ type: 'TRADE', good: 'bread', sell: 99, buy: 90 });
  for (const good of ['arms', 'stone', 'boards', 'timber'] as const) order({ type: 'TRADE', good, sell: s.trade[good].sell, buy: 0 });
  return s;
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
export function playSaga(seed: string, difficulty = 'gentle', plan: SagaPlan = SOUND, each?: (s: GameState) => void, last = STORY): { s: GameState; lines: Line[] } {
  return playOn(createInitialState('saga', 'The Stanleys', { seed, setup: { ...PRESETS.saga.setup, difficulty, open: plan.open ?? false }, createdAt: 0 }), plan, each, last);
}
/** The same from wherever a story stands: at the opening of a chapter, or at the close of one. */
export function playOn(s: GameState, plan: SagaPlan = SOUND, each?: (s: GameState) => void, last = STORY): { s: GameState; lines: Line[] } {
  const lines: Line[] = [];
  let turn = 0;
  if (s.status === 'ended') s = processAction(s, { type: 'TURN', policy: turnFor(s, plan) });
  for (;;) {
    const opened = homesIn(s);
    const t0 = performance.now();
    s = playChapter(s, {}, plan, each);
    const all = aimsOf(s) ?? objectives(s);
    lines.push({
      chapter: s.saga!.chapter, opened, households: homesIn(s), silver: s.silver, manors: s.holds!.length, tier: s.tier, aims: s.chapter.met.length, of: all.length, missed: all.filter(o => !s.chapter.met.includes(o.id)).map(o => o.id),
      reached: reached(s), result: s.result!, ms: Math.round(performance.now() - t0), turn,
    });
    if (s.result === 'lost' || s.saga!.done || s.saga!.chapter >= last) return { s, lines };
    const t1 = performance.now();
    const next = processAction(s, { type: 'TURN', policy: turnFor(s, plan) });
    if (next === s) throw new Error('the page would not turn');
    s = next;
    turn = Math.round(performance.now() - t1);
  }
}
const row = (l: Line) => `${CHAPTERS[l.chapter - 1].from} ${CHAPTERS[l.chapter - 1].title.padEnd(21)} ${String(l.opened).padStart(4)} to ${String(l.households).padStart(3)} households ${money(l.silver).padStart(12)} ${String(l.manors).padStart(3)} manors ${tierName(l.tier).padEnd(11)} aims ${l.aims}/${l.of} ${String(l.reached).padStart(6)} ${l.result.padEnd(8)} ${(l.ms / 1000).toFixed(1)}s, turned in ${l.turn} ms${l.missed.length ? `  (not: ${l.missed.join(', ')})` : ''}`;

if (process.argv[1]?.endsWith('saga.ts')) {
  const args = process.argv.slice(2);
  if (args[0] === 'heed') {
    // npx tsx scripts/saga.ts heed <seed> [difficulty] [chapters] [show]
    const s = createInitialState('saga', 'The Stanleys', { seed: args[1] ?? 'h1', setup: { ...PRESETS.saga.setup, difficulty: args[2] ?? 'gentle' }, createdAt: 0 });
    const r = playHeeding(s, Number(args[3] ?? STORY), args[4] ? (x, text) => console.log(`${(1345 + x.tick / YEAR).toFixed(2)} h${homesIn(x)} ${busyHands(x)}/${totalHands(x)} ${money(x.silver)} food ${foodInStore(x)} oats ${inStore(x, 'oats')} | ${text}`) : undefined);
    for (const l of r.lines) console.log(row(l));
    console.log(`${args[1]} ${args[2]} ${r.lines.map(l => l.result[0]).join('')} silent ${((r.silent * 100) / r.looks).toFixed(0)}% dumb ${((r.dumb * 100) / r.looks).toFixed(1)}% mendable ${((r.mute * 100) / r.looks).toFixed(1)}% ${JSON.stringify(r.missed)} unpaid ${(r.unpaid / YEAR).toFixed(1)}y site stood ${(r.stood / YEAR).toFixed(1)}y undone ${r.undone} turned ${r.turned} down ${r.down} under ${r.under} did ${JSON.stringify(r.did)}`);
    if (args[4]) console.log(r.undoing.join('\n'));
    process.exit(0);
  }
  const many = args[0] === 'many';
  if (many) args.shift();
  const plan: SagaPlan = { policy: (args[2] ?? 'turn') as SagaPlan['policy'], answers: (args[3] ?? 'sound') as Chooser, road: many ? 'turn' : ((args[4] ?? 'turn') as RoadPlan) };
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
