/**
 * The second scripted player: the planner (src/sim/plan.ts) set to run your own dale, from hamlet toward honour.
 * `npx tsx scripts/grow.ts [seed] [years]` prints how it got on.
 */
import '../src/sim/allwings';
import { writeFileSync } from 'node:fs';
import { homesIn, needsFor, tierName } from '../src/sim/growth';
import { growTurn } from '../src/sim/plan';
import { busyHands, inStore, isStore, totalHands } from '../src/sim/logistics';
import { processAction } from '../src/sim/orders';
import { foodInStore } from '../src/sim/tick';
import { bottlenecks } from '../src/sim/why';
import { money } from '../src/sim/money';
import { createInitialState } from '../src/sim/state';
import { GOODS, PRESETS, YEAR } from '../src/sim/rules';
import type { GameState, Kind, Memo } from '../src/sim/types';

export function playGrow(s: GameState, until: number, each?: (s: GameState) => boolean | void): GameState {
  // What it remembers of plots and paths that failed is this run's alone, or one dale's luck would turn on the last one's.
  const memo: Memo = {};
  while (s.status === 'active' && s.tick < until) {
    s = growTurn(s, memo);
    s = processAction(s, { type: 'ADVANCE', ticks: 100 });
    if (each?.(s)) break;
  }
  return s;
}

if (process.argv[1]?.endsWith('grow.ts')) {
  let s = createInitialState('grow', 'The Long Dale', { seed: process.argv[2] ?? 'long', setup: PRESETS.long.setup, createdAt: 0 });
  const t0 = Date.now();
  let tier = 0;
  for (let y = 1; y <= Number(process.argv[3] ?? 20) && s.status === 'active' && s.tier < 4; y++) {
    s = playGrow(s, y * YEAR, x => { if (x.tier > tier) { tier = x.tier; console.log(`** ${tierName(tier)} at ${(x.tick / YEAR).toFixed(1)} years`); } });
    const n = (k: Kind) => s.buildings.filter(b => b.kind === k).length;
    console.log(`${y}: homes ${homesIn(s)} hands ${busyHands(s)}/${totalHands(s)} bld ${s.buildings.length} (cot ${n('cottage')} farm ${n('farm')} store ${s.buildings.filter(isStore).length}) roads ${s.roads.length} ponies ${s.ponies} silver ${money(s.silver)} food ${foodInStore(s)} ${((Date.now() - t0) / 1000).toFixed(0)}s ${(JSON.stringify(s).length / 1024).toFixed(0)}KB`);
    console.log(`    ${GOODS.filter(g => s.book[g].made).map(g => `${g} ${inStore(s, g)}/${s.book[g].made}`).join(' ')}`);
    console.log(`    needs: ${needsFor(s, s.tier + 1).filter(x => x.now < x.need).map(x => `${x.text} (${x.now})`).join(', ')}`);
    const c = new Map<string, number>(); for (const b of bottlenecks(s)) c.set(b.text, (c.get(b.text) ?? 0) + 1);
    console.log(`    ${[...c].sort((p, q) => q[1] - p[1]).slice(0, 4).map(x => `${x[1]}x ${x[0]}`).join(' | ')}`);
  }
  if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify(s));
}
