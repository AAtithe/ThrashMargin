/**
 * Scripted people for Rivals, for the harness and the ladder: they give a person's orders and no others, through a view of the house they sit in.
 *   sound     runs the dale by the planner, buys what is for sale beside it and walls in waste, sues where the title is weak, buys truces, answers offers by their worth.
 *   seller    the sound one, who also sells every house whatever he can spare for silver, as often as they will have it.
 *   dumper    the same, but for land first where a house will part with any.
 *   trader    the sound one, who buys what a house will part with to sell it to another, sells land on, and takes any silver for nothing that is to be had.
 *   card      does what the Next card says and nothing else at all: no better than it, and no worse.
 *   careless  runs the dale and thinks no more of it: takes no land, answers nobody, and has told his people to do nothing about raiders.
 */
import '../src/sim/allwings';
import { processAction, refusal } from '../src/sim/orders';
import { growTurn } from '../src/sim/plan';
import { FOOD, GOODS, PRICE, SEASON, YEAR } from '../src/sim/rules';
import { feudOf, noTerms, priceOf, offersTo, truceOf } from '../src/sim/online';
import { GOODS_AT, MARGIN, reckon } from '../src/sim/rivalsbargain';
import { homesIn } from '../src/sim/growth';
import { manorsOf } from '../src/sim/land';
import { inStore } from '../src/sim/logistics';
import { priceOf as sells } from '../src/sim/manor';
import { borders, priceOf as priceOfLand } from '../src/sim/realm';
import type { Terms } from '../src/sim/rivalstypes';
import { playAdvice } from './drive-advice';
import { careful, feesDue, playForLand, type Skill } from '../src/sim/rivalsmind';
import type { GameAction, GameState, Good, Memo } from '../src/sim/types';

export type Folk = 'sound' | 'careless' | 'seller' | 'dumper' | 'trader' | 'card';
export const SOUND: Skill = { looks: 100, keep: 240, slow: 0, sues: 45, counsel: true, raids: 0, rests: 0, crowd: 1, rents: 0 };

/** The dale run by the planner, with what a suit in hand will cost put by. */
const house = (s: GameState, memo: Memo): GameState => { const fees = feesDue(s, 0); return fees ? { ...careful(s, fees, memo, 100) } : growTurn(s, memo, 100, true); };

const KEPT: Partial<Record<Good, number>> = { timber: 12, boards: 14, stone: 26 };
/** Loads there is no use for at home. */
const over = (s: GameState, g: Good): number => { const h = homesIn(s); return Math.max(0, inStore(s, g) - (KEPT[g] ?? (g === 'bread' ? Math.ceil(h * 1.5) : g === 'oats' ? h * 2 : g === 'peat' ? Math.ceil(h * 1.2) : FOOD.includes(g) ? Math.ceil(h / 2) : 3))); };
/** Goods to every house for silver, and for land where it can be had so: all it will pay for, and many kinds at a time. */
function dump(s: GameState, forLand = true): GameState {
  for (const h of [1, 2, 3]) {
    const goods = GOODS.map((g): [Good, number] => [g, Math.min(99, over(s, g))]).filter(x => x[1] > 0).sort((p, q) => q[1] * PRICE[q[0]] - p[1] * PRICE[p[0]]).slice(0, 6);
    if (!goods.length) return s;
    const l = manorsOf(s);
    const land = !forLand ? [] : l.manors.filter(m => s.realm!.owner[m.id] === h && m.seat < 0 && borders(l, s.holds!, m.id)).sort((p, q) => q.worth - p.worth);
    for (const manor of [...land.map(m => m.id), -1]) {
      const t = noTerms();
      t.gives.goods = goods;
      t.asks.manor = manor;
      const p = priceOf(s, h, t);
      if (!p) break;
      const has = p.has.reduce((n, x) => n + x.pence, 0);
      if (manor >= 0) t.gives.silver = Math.max(0, p.wants - has); else {
        // Only what it pays for, and all the silver it comes to.
        t.gives.goods = goods.filter((_, i) => p.has[i].pence > 0).map(([g, n], i) => [g, Math.min(n, Math.floor((p.has.filter(x => x.pence > 0)[i].pence * 100) / (PRICE[g] * GOODS_AT) + 0.99))]);
        t.asks.silver = Math.floor((has * 100) / MARGIN[s.setup.difficulty]) - 1;
        if (t.asks.silver < 12) continue;
      }
      if (t.gives.silver > s.silver - 240 || !priceOf(s, h, t)?.takes || refusal(s, { type: 'OFFER', house: h, terms: t }) !== null) continue;
      s = processAction(s, { type: 'OFFER', house: h, terms: t });
      break;
    }
  }
  return s;
}
/** Whatever can be turned over between the houses and the packmen for more than was given for it. */
function trade(s: GameState): GameState {
  const l = manorsOf(s);
  for (const h of [1, 2, 3]) {
    // Land he can best spare, for whatever they give; and huts on it first would be worth nothing to them.
    for (const m of l.manors.filter(x => s.realm!.owner[x.id] === 0 && x.seat < 0 && x.worth < 300 && s.holds!.length > 4)) {
      const t = noTerms();
      t.gives.manor = m.id;
      t.asks.silver = Math.floor((m.worth * 100) / MARGIN[s.setup.difficulty]) - 1;
      if (t.asks.silver > priceOfLand(s, m.id) && refusal(s, { type: 'OFFER', house: h, terms: t }) === null && priceOf(s, h, t)?.takes) { s = processAction(s, { type: 'OFFER', house: h, terms: t }); break; }
    }
    // Goods bought of one that the packmen, or another, give more for.
    for (const g of GOODS) {
      const t = noTerms();
      t.asks.goods = [[g, 8]];
      const p = priceOf(s, h, t);
      if (!p) break;
      if (p.wants >= sells(s, g).give * 8 || s.silver < p.wants + 240) continue;
      t.gives.silver = p.wants;
      if (refusal(s, { type: 'OFFER', house: h, terms: t }) === null) { s = processAction(s, { type: 'OFFER', house: h, terms: t }); break; }
    }
    // Something for nothing: a penny asked, and a truce to be paid for.
    for (const make of [(t: Terms) => { t.asks.silver = 60; }, (t: Terms) => { t.asks.silver = 60; t.truce = 5; }, (t: Terms) => { t.asks.silver = 60; t.wed = true; }]) {
      const t = noTerms();
      make(t);
      if (priceOf(s, h, t)?.takes && refusal(s, { type: 'OFFER', house: h, terms: t }) === null) { s = processAction(s, { type: 'OFFER', house: h, terms: t }); break; }
    }
  }
  return s;
}

/** One look, as house 0 of a view. */
export function folkTurn(s: GameState, how: Folk, memo: Memo): GameState {
  if (s.status !== 'active') return s;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  if (s.war!.reports.length && s.war!.reports[s.war!.reports.length - 1].tick > s.tick - YEAR) memo.raided = s.tick;
  if (how === 'careless') { order({ type: 'POSTURE', posture: 'none' }); return growTurn(s, memo, 100, true); }
  if (s.tick > YEAR) memo.armed = s.tick;
  s = playForLand(house(s, memo), memo, SOUND);
  for (const b of offersTo(s)) {
    const good = reckon(s, 0, b.from, { ...b, gives: b.asks, asks: b.gives }, false).takes;
    order({ type: good ? 'TAKE' : 'REFUSE', bargain: b.id });
  }
  if (how === 'dumper' || how === 'seller') s = dump(s, how === 'dumper');
  if (how === 'trader') s = trade(dump(s));
  // Peace with whoever could be trouble, once there is trouble to be had, when it is cheap beside what is in the box.
  if (s.tick > 1.5 * YEAR && s.tick - (memo.peace ?? -99999) >= SEASON) for (const h of [1, 2, 3]) {
    if (truceOf(s, 0, h) - s.tick > SEASON || !(feudOf(s, 0, h)?.heat ?? 0)) continue;
    const t = { ...noTerms(), truce: 3 };
    const p = priceOf(s, h, t);
    if (p) t.gives.silver = p.wants;
    if (t.gives.silver < s.silver / 3 && order({ type: 'OFFER', house: h, terms: t })) { memo.peace = s.tick; break; }
  }
  return s;
}
/** A game alone, played by one of them. */
export function playMatch(s: GameState, how: Folk, until = Infinity, each?: (s: GameState) => void, step = 100): GameState {
  if (how === 'card') return playAdvice(s, until, x => each?.(x), 100, false).s;
  const memo: Memo = {};
  while (s.status === 'active' && s.tick < until) {
    if (s.tick % 100 === 0) s = folkTurn(s, how, memo);
    s = processAction(s, { type: 'ADVANCE', ticks: step });
    each?.(s);
  }
  return s;
}
