/**
 * The seven chapters by the planner: `npx tsx scripts/saga-play.ts [seed] [difficulty] [policy]` plays them through, with the years between, and
 * prints how a dale opened and closed each.
 */
import '../src/sim/allwings';
import { CHAPTERS } from '../src/sim/chapters';
import { homesIn, tierName } from '../src/sim/growth';
import { money } from '../src/sim/money';
import { processAction } from '../src/sim/orders';
import { growTurn } from '../src/sim/plan';
import { dales } from '../src/sim/realm';
import { PRESETS } from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';
import { foodInStore } from '../src/sim/tick';
import type { GameState, Memo, Policy } from '../src/sim/types';
import { botTurn } from './bot';
import { landTurn } from './realm';

/** A chapter to its close, by the first scripted player in the first and the planner after. */
export function playChapter(s: GameState, memo: Memo = {}, each?: (s: GameState) => void): GameState {
  while (s.status === 'active') {
    const before = s;
    if (s.chapter.stage === 'warned' && s.chapter.choice === null) s = processAction(s, { type: 'CHOOSE', choice: 'shut' });
    if (s.saga?.chapter === 1) s = botTurn(s); else s = landTurn(growTurn(s, memo, 100, true));
    s = processAction(s, { type: 'ADVANCE', ticks: s.saga?.chapter === 1 ? 50 : 100 });
    if (s === before) throw new Error('the clock has stopped');
    each?.(s);
  }
  return s;
}
export const sagaOf = (seed: string, difficulty = 'gentle'): GameState => createInitialState('saga', 'The Stanleys', { seed, setup: { ...PRESETS.saga.setup, difficulty }, createdAt: 0 });

if (process.argv[1]?.endsWith('saga-play.ts')) {
  let s = sagaOf(process.argv[2] ?? 's1', process.argv[3] ?? 'gentle');
  const policy = (process.argv[4] ?? 'plant') as Policy;
  const line = (at: string) => console.log(`${at}: ${dales(s).map((d, i) => `${i ? s.realm!.houses[i - 1].key.slice(0, 4) : 'YOU'} ${tierName(d.tier)} ${homesIn(d)}h ${d.holds!.length}m ${money(d.silver)} food ${foodInStore(d)}`).join(' | ')} ${s.result ?? ''}`);
  for (;;) {
    const t0 = Date.now();
    s = playChapter(s);
    line(`${CHAPTERS[s.saga!.chapter - 1].to} closes ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    if (s.result === 'lost' || s.saga!.done) break;
    const t = performance.now();
    s = processAction(s, { type: 'TURN', policy });
    line(`${CHAPTERS[s.saga!.chapter - 1].from} opens, ${(performance.now() - t).toFixed(0)} ms`);
    if (process.env.TALE) { for (const f of s.saga!.tale!.figures) console.log(`    ${f.name}: ${f.pence ? money(f.was) : f.was} to ${f.pence ? money(f.now) : f.now}. ${f.why}`); for (const l of s.saga!.tale!.lines) console.log(`    ${l.year} (${l.tone}) ${l.text}`); }
  }
}
