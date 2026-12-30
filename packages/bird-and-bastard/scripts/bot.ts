/**
 * The scripted player: a plain, sound plan played through the same orders and refusals a person has.
 * It is a measuring stick for the harness and the balance runs, not a computer opponent.
 */
import '../src/sim/allwings';
import { network } from '../src/sim/route';
import { spotFor, wayToHall } from '../src/sim/suggest';
import { busyHands, totalHands } from '../src/sim/logistics';
import { processAction } from '../src/sim/orders';
import { roadLoad } from '../src/sim/why';
import { foodInStore, households, inStore } from '../src/sim/tick';
import { GOODS, RULES } from '../src/sim/rules';
import type { GameState, Good, Kind, Tenure, Wage } from '../src/sim/types';

export interface Plan {
  /** What to raise, in order; cottages and farms are added as the dale needs them. */
  opening: Kind[];
  choice: 'shut' | 'open';
  /** Set a flag every second step, or leave roads whole. */
  spaced: boolean;
  wage?: Wage;
  /** Put the larger households on this footing after the first year. */
  tenure?: Tenure;
}

export const STEADY: Plan = {
  opening: ['mill', 'woodcutter', 'sawpit', 'bakehouse', 'cottage', 'peat', 'cottage', 'farm', 'quarry', 'cottage', 'fishery', 'cottage', 'coppice', 'woodcutter', 'cottage', 'cottage', 'farm', 'cottage'],
  choice: 'shut', spaced: true,
};

/** Lead a road from a flag to the nearest part of the network. */
export function joinUp(s: GameState, flag: number, spaced: boolean): GameState {
  const path = wayToHall(s, flag);
  if (!path) return s;
  let t = processAction(s, { type: 'ROAD', path });
  if (t === s || !spaced) return t;
  const road = t.roads[t.roads.length - 1];
  t = processAction(t, { type: 'SPACE', road: road.id });
  return t;
}

export function build(s: GameState, kind: Kind, spaced: boolean): GameState {
  const node = spotFor(s, kind);
  if (node < 0) return s;
  const t = processAction(s, { type: 'PLACE', kind, node });
  if (t === s) return s;
  const b = t.buildings[t.buildings.length - 1];
  const u = joinUp(t, b.flag, spaced);
  if (network(u).to(u.buildings[0].flag).has(b.flag)) return u;
  // No road can reach it: take it down again rather than leave a dead site.
  return processAction(u, { type: 'DEMOLISH', id: b.id });
}

/** One look at the dale, and at most one thing begun. Called every few seconds of play. */
export function botTurn(s: GameState, plan: Plan = STEADY): GameState {
  if (s.status !== 'active') return s;
  if (s.chapter.stage === 'warned' && s.chapter.choice === null) return processAction(s, { type: 'CHOOSE', choice: plan.choice });
  if (s.setup.manor) {
    // Standing orders: sell what is over a working stock, and buy bread when the store is thin and the box is not.
    const want: [Good, number, number][] = [['boards', 12, 0], ['stone', 10, 0], ['timber', 12, 0], ['peat', households(s) + 8, 0], ['bread', -1, s.silver > 200 && foodInStore(s) < households(s) ? 6 : 0]];
    for (const [good, sell, buy] of want) { const t = processAction(s, { type: 'TRADE', good, sell, buy }); if (t !== s) return t; }
    const wage = plan.wage ?? 'custom';
    if (s.terms.wage !== wage) return processAction(s, { type: 'TERMS', wage, rent: 'custom' });
    const b = plan.tenure && s.tick > 2400 ? s.buildings.find(x => x.adults === 3 && x.tenure === 'cottar') : undefined;
    if (b && plan.tenure) { const t = processAction(s, { type: 'TENURE', id: b.id, tenure: plan.tenure }); if (t !== s) return t; }
  }
  if (plan.spaced) {
    const slow = s.roads.find(r => r.path.length > 4 && roadLoad(s, r).level === 'full');
    if (slow) { const t = processAction(s, { type: 'SPACE', road: slow.id }); if (t !== s) return t; }
  }
  const sites = s.buildings.filter(b => !b.up);
  if (sites.length >= 2) return s;
  const count = (k: Kind) => s.buildings.filter(b => b.kind === k).length;
  const need: Record<string, number> = {};
  let next: Kind | null = null;
  for (const k of plan.opening) {
    need[k] = (need[k] ?? 0) + 1;
    if (count(k) < need[k] && spotFor(s, k) >= 0) { next = k; break; }
  }
  const homes = households(s);
  const free = totalHands(s) - busyHands(s);
  const empty = s.buildings.some(b => b.kind === 'cottage' && b.adults === 0);
  if (!next) {
    if (count('farm') * 6 + count('fishery') * 3 < homes + 2 && spotFor(s, 'farm') >= 0) next = 'farm';
    else if (count('peat') * 9 < homes * 1.4 && spotFor(s, 'peat') >= 0) next = 'peat';
    else if (free < 3 && !empty && homes < 24) next = 'cottage';
    else if (count('woodcutter') < 3) next = 'woodcutter';
  }
  if (!next) return s;
  // Nothing is begun without the materials, less what other sites still need; work waits for hands too.
  const owed = (g: (typeof GOODS)[number]) => sites.reduce((n, b) => n + Math.max(0, (RULES[b.kind].cost[g] ?? 0) - b.stock[g]), 0);
  for (const g of GOODS) if ((RULES[next].cost[g] ?? 0) > inStore(s, g) - owed(g)) return s;
  if (next !== 'cottage' && free < 1 && !empty && foodInStore(s) > homes) next = 'cottage';
  return build(s, next, plan.spaced);
}

export function playBot(s: GameState, until: number, plan: Plan = STEADY, each?: (s: GameState) => void): GameState {
  while (s.status === 'active' && s.tick < until) {
    s = botTurn(s, plan);
    const t = processAction(s, { type: 'ADVANCE', ticks: 50 });
    if (t === s) { s = botTurn(s, plan); if (s.chapter.choice === null && s.chapter.stage === 'warned') break; continue; }
    s = t;
    each?.(s);
  }
  return s;
}

