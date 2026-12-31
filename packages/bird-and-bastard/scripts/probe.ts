/** What the scripted player makes of a dale, year by year. `npx tsx scripts/probe.ts [seeds] [difficulty] [mode]` */
import '../src/sim/allwings';
import { createInitialState } from '../src/sim/state';
import { busyHands, totalHands } from '../src/sim/logistics';
import { GOODS, YEAR } from '../src/sim/rules';
import { households, inStore } from '../src/sim/tick';
import { bottlenecks } from '../src/sim/why';
import { playBot } from './bot';
const n = Number(process.argv[2] ?? 3);
for (let i = 0; i < n; i++) {
  let s = createInitialState('x', 'probe', { seed: i ? `p${i}` : undefined, setup: { mode: process.argv[4] ?? 'story', difficulty: process.argv[3] ?? 'gentle' }, createdAt: 0 });
  console.log(`\n== seed ${s.seed}`);
  for (let y = 1; y <= 12 && s.status === 'active'; y++) {
    s = playBot(s, (y * YEAR) / 2);
    console.log(`y${(y / 2).toFixed(1)} homes ${households(s)} hands ${busyHands(s)}/${totalHands(s)} roads ${s.roads.length} bld ${s.buildings.filter(b => b.up).length}+${s.buildings.filter(b => !b.up).length} | ${GOODS.map(g => `${g} ${inStore(s, g)}(${s.book[g].made})`).join(' ')}`);
    for (const b of bottlenecks(s).slice(0, 3)) console.log('     ', b.text);
  }
  console.log(s.result, 'dead', s.chapter.dead, s.chapter.met.join(','), JSON.stringify(s).length, 'bytes');
}
