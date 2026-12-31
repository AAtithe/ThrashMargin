/**
 * Ways of living beside dangerous neighbours, for the ladder, the harness and the saves the pictures are looked at
 * with. All run their dale by the same planner and the same policy for land; they differ only about war.
 *   careless: does nothing about it, before or during.
 *   ready:    butts, a beacon and a tower as it can spare them, and a few arms; answers by posture; settles its feuds.
 *   blind:    ready, but for the beacon.
 *   lookout:  a beacon and nothing else. plain: not even that; both stand if they can, as a dale does that has not been told otherwise.
 *   hider:    ready, but shuts up in the tower once there is one, whoever is coming.
 *   raider:   ready, and rides out against a neighbour whenever the chance looks good.
 */
import '../src/sim/allwings';
import { growTurn } from '../src/sim/plan';
import { homesIn } from '../src/sim/growth';
import { processAction, refusal } from '../src/sim/orders';
import { WAR_BUILDINGS, YEAR, seasonOf } from '../src/sim/rules';
import { count, feudWith, levyForecast, mostMen, noMen, raidForecast, raidTargets, termsOf } from '../src/sim/war';
import type { GameAction, GameState, Kind, Memo, Men } from '../src/sim/types';
import { inStore } from '../src/sim/logistics';
import { foodInStore } from '../src/sim/tick';
import { build } from './bot';
import { landTurn } from './realm';

export type Way = 'careless' | 'ready' | 'raider' | 'blind' | 'lookout' | 'plain' | 'hider';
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
  // Told to stand, they shut the gates by themselves when there are not the men or the arms to stand with.
  const posture = way === 'hider' && s.buildings.some(b => b.kind === 'pele' && b.up) ? 'hide' : 'stand';
  if (s.guard!.posture !== posture) order({ type: 'POSTURE', posture });
  const poor = way === 'lookout' || way === 'plain';
  if (poor) { if (way === 'lookout' && s.tier > 0 && !s.buildings.some(b => b.kind === 'watch') && homesIn(s) >= 18 && s.tick > 5.5 * YEAR && inStore(s, 'timber') >= 10 && inStore(s, 'stone') >= 6) s = build(s, 'watch', true); return s; }
  // Butts as soon as there is a township, for they take years. Then a beacon, and a tower when a tower's stone can be spared.
  const h = homesIn(s);
  const has = (k: Kind) => s.buildings.some(b => b.kind === k);
  // Nobody builds a tower on an empty belly: stone, silver and the packmen's room are for bread until there is some.
  const fed = foodInStore(s) * 2 >= h;
  if (fed && s.tier > 0 && !s.guard!.shut && !s.buildings.some(b => !b.up && WAR_BUILDINGS.includes(b.kind))) {
    if (!has('butts') && inStore(s, 'timber') >= 8) s = build(s, 'butts', true);
    else if (!has('watch') && h >= 18 && s.tick > 5.5 * YEAR && inStore(s, 'timber') >= 10 && inStore(s, 'stone') >= 6 && way !== 'blind') s = build(s, 'watch', true);
    else if (!has('pele') && h >= 22) {
      // A tower is a great heap of stone: what is wanting is bought, if there is silver for it.
      if (inStore(s, 'stone') >= 11 && inStore(s, 'boards') >= 4) s = build(s, 'pele', true);
      else if (s.silver > 300) order({ type: 'TRADE', good: 'stone', sell: 24, buy: 20 });
    }
  }
  for (const f of w.feuds) {
    const t = termsOf(s, f.house);
    if (way !== 'raider' && t?.willing && (!t.youPay || s.silver > t.pence + 300)) order({ type: 'SETTLE', house: f.house });
    else if (way !== 'raider' && t && !t.youPay && t.pence > 0 && s.silver > 600) order({ type: 'ARBITRATE', house: f.house });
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
    if (s.tick % 100 === 0) s = warTurnOf(landTurn(growTurn(s, memo, 100, true)), way, memo);
    s = processAction(s, { type: 'ADVANCE', ticks: every });
    if (each?.(s)) break;
  }
  return s;
}
