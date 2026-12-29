/**
 * How long a tick takes late in the story: `npx tsx scripts/pace.ts`. The harness runs it in a process of its own, as a page has one to itself: among all that the harness has
 * played before it, the same tick takes twice as long.
 */
import { processAction } from '../src/sim/orders';
import { dales } from '../src/sim/realm';
import { waits } from '../src/sim/tick';
import { fingerprint } from './golden';
import { eve } from './eve-late';

/** The same months over and over, and each tick at its quickest: a busy machine is not slow at the same tick every time, and the work is. Three times on a quiet one, and up to ten where others are at work. */
const best: number[] = [];
const prints: string[] = [];
const at = (p: number) => { const l = best.slice().sort((x, y) => x - y); return l[Math.floor((l.length - 1) * p)]; };
for (let i = 0; i < 3 || (i < 10 && at(0.99) >= 6); i++) {
  let s = eve();
  for (let k = 0; k < 3000 && s.status === 'active' && !waits(s); k++) {
    const t = process.hrtime.bigint();
    s = processAction(s, { type: 'ADVANCE', ticks: 1 });
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    best[k] = i ? Math.min(best[k], ms) : ms;
  }
  prints.push(dales(s).map(fingerprint).join());
}
console.log(JSON.stringify({ ticks: best.length, runs: prints.length, median: at(0.5), p99: at(0.99), longest: at(1), prints: [...new Set(prints)] }));
