/**
 * Scripted people for Rivals, for the harness and the ladder: they give a person's orders and no others, through a view of the house they sit in.
 *   sound     runs the dale by the planner, buys what is for sale beside it and walls in waste, sues where the title is weak, buys truces, answers offers by their worth.
 *   careless  runs the dale and thinks no more of it: takes no land, answers nobody, and has told his people to do nothing about raiders.
 */
import '../src/sim/allwings';
import { processAction, refusal } from '../src/sim/orders';
import { growTurn } from '../src/sim/plan';
import { SEASON, YEAR } from '../src/sim/rules';
import { feudOf, noTerms, priceOf, offersTo, truceOf } from '../src/sim/online';
import { reckon } from '../src/sim/rivalsbargain';
import { playForLand, type Skill } from '../src/sim/rivalsmind';
import type { GameAction, GameState, Memo } from '../src/sim/types';

export type Folk = 'sound' | 'careless';
export const SOUND: Skill = { looks: 100, keep: 240, slow: 0, sues: 45, counsel: true, raids: 0, rests: 0, crowd: 1 };

/** One look, as house 0 of a view. */
export function folkTurn(s: GameState, how: Folk, memo: Memo): GameState {
  if (s.status !== 'active') return s;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  if (s.war!.reports.length && s.war!.reports[s.war!.reports.length - 1].tick > s.tick - YEAR) memo.raided = s.tick;
  if (how === 'careless') { order({ type: 'POSTURE', posture: 'none' }); return growTurn(s, memo, 100, true); }
  if (s.tick > YEAR) memo.armed = s.tick;
  s = playForLand(growTurn(s, memo, 100, true), memo, SOUND);
  for (const b of offersTo(s)) {
    const good = reckon(s, 0, b.from, { ...b, gives: b.asks, asks: b.gives }, false).takes;
    order({ type: good ? 'TAKE' : 'REFUSE', bargain: b.id });
  }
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
  const memo: Memo = {};
  while (s.status === 'active' && s.tick < until) {
    if (s.tick % 100 === 0) s = folkTurn(s, how, memo);
    s = processAction(s, { type: 'ADVANCE', ticks: step });
    each?.(s);
  }
  return s;
}
