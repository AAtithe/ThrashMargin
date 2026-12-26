/**
 * Three ways of living beside dangerous neighbours, for the ladder, the harness and the saves the pictures are looked at
 * with. All three run their dale by the same planner and the same policy for land; they differ only about war.
 *   careless: does nothing about it, before or during.
 *   ready:    a tower, a beacon, butts and arms before 1351; answers by posture; settles its feuds.
 *   raider:   ready, and rides out against a neighbour whenever the chance looks good.
 */
import { growTurn } from '../src/sim/plan';
import { homesIn } from '../src/sim/growth';
import { processAction, refusal } from '../src/sim/orders';
import { YEAR, seasonOf } from '../src/sim/rules';
import { count, feudWith, levyForecast, mostMen, noMen, raidForecast, raidTargets, strengthOf, termsOf } from '../src/sim/war';
import type { GameAction, GameState, Memo, Men } from '../src/sim/types';
import { inStore } from '../src/sim/logistics';
import { build } from './bot';
import { landTurn } from './realm';

export type Way = 'careless' | 'ready' | 'raider';
/** So many men, bills before bows. */
export function muster(s: GameState, n: number): Men {
  const most = mostMen(s);
  const men = noMen();
  men.bill = Math.min(n, most.bill);
  men.bow = Math.min(n - men.bill, most.bow);
  return men;
}
export function warTurnOf(s: GameState, way: Way, memo: Memo): GameState {
  const w = s.war;
  if (!w || s.status !== 'active') return s;
  const order = (a: GameAction) => { if (refusal(s, a) !== null) return false; s = processAction(s, a); return true; };
  if (way === 'careless') { order({ type: 'POSTURE', posture: 'none' }); return s; }
  // Behind a tower they stand only when they have the men to be let alone for it; otherwise they shut the gates.
  const strong = strengthOf(s, 0, muster(s, 14), s.buildings[0].node) >= 110;
  if (s.guard!.posture !== (strong ? 'stand' : 'hide')) order({ type: 'POSTURE', posture: strong ? 'stand' : 'hide' });
  // From the fifth year on, a house that means to be ready builds and arms as one that has been raided already.
  if (s.tick > 4 * YEAR && homesIn(s) >= 12) memo.raided = s.tick;
  // Butts first, for they take years; then a tower, begun before anything else that wants stone; then a beacon.
  if (memo.raided === s.tick && s.tier > 0 && !s.guard!.shut) for (const [kind, good, n] of [['butts', 'timber', 6], ['pele', 'stone', 8], ['watch', 'timber', 10]] as const) {
    if (s.buildings.some(b => b.kind === kind) || inStore(s, good) < n) continue;
    s = build(s, kind, true);
    const b = s.buildings.find(x => x.kind === kind);
    if (b && kind === 'pele') order({ type: 'FIRST', id: b.id, first: true });
    break;
  }
  for (const f of w.feuds) {
    const t = termsOf(s, f.house);
    if (way === 'ready' && t?.willing && (!t.youPay || s.silver > t.pence + 300)) order({ type: 'SETTLE', house: f.house });
    else if (way === 'ready' && t && !t.youPay && t.pence > 0 && s.silver > 600) order({ type: 'ARBITRATE', house: f.house });
  }
  if (way !== 'raider' || seasonOf(s.tick) === 2) return s;
  const busy = w.bands.some(b => b.side === 0 || b.against === 0) || s.guard!.shut;
  if (busy || (memo.rode ?? -9999) > s.tick - YEAR) return s;
  for (const house of [1, 2, 3]) {
    if ((feudWith(s, house)?.truce ?? 0) > s.tick || s.realm!.houses[house - 1].failed) continue;
    const men = count(s.guard!.men) ? s.guard!.men : muster(s, Math.min(14, 6 + Math.floor(homesIn(s) / 5)));
    if (count(men) < 6) continue;
    for (const x of raidTargets(s, house).slice(0, 4)) {
      const f = raidForecast(s, house, x.id, men, 'lift');
      if (!f || f.odds < 70 || f.beasts + f.loot.reduce((n, l) => n + l[1], 0) < 3) continue;
      if (!count(s.guard!.men)) { if ((levyForecast(s, men, null)?.harvest ?? 0) > 6 || !order({ type: 'LEVY', men, manors: null })) return s; }
      if (order({ type: 'RAID', house, target: x.id, men, aim: 'lift' })) { memo.rode = s.tick; return s; }
    }
  }
  if (count(s.guard!.men)) order({ type: 'STAND_DOWN' });
  return s;
}
export function playWar(s: GameState, until: number, way: Way, memo: Memo = {}, each?: (s: GameState) => boolean | void, every = 100): GameState {
  while (s.status === 'active' && s.tick < until) {
    if (s.tick % 100 === 0) s = warTurnOf(landTurn(growTurn(s, memo)), way, memo);
    s = processAction(s, { type: 'ADVANCE', ticks: every });
    if (each?.(s)) break;
  }
  return s;
}
