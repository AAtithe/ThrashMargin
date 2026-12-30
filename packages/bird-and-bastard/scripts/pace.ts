/**
 * How long a tick takes late in the story: `npx tsx scripts/pace.ts`. The harness runs it in a process of its own, as a page has one to itself: among all that the harness has
 * played before it, the same tick takes twice as long.
 */
import '../src/sim/allwings';
import { processAction } from '../src/sim/orders';
import { dales } from '../src/sim/realm';
import { waits } from '../src/sim/tick';
import { fingerprint } from './golden';
import { eve } from './eve-late';

/** The same months over and over, and each tick at its quickest: a busy machine is not slow at the same tick every time, and the work is. Three times on a quiet one, and up to ten where others are at work and it is still not known to be quick. */
const best: number[] = [];
const prints: string[] = [];
/** What this machine is, at this moment and with this engine: how long the same four dales take to be written out and read back, at the quickest. */
let yard = Infinity;
const measure = (s: unknown) => { const t = process.hrtime.bigint(); JSON.parse(JSON.stringify(s)); yard = Math.min(yard, Number(process.hrtime.bigint() - t) / 1e6); };
const at = (p: number) => { const l = best.slice().sort((x, y) => x - y); return l[Math.floor((l.length - 1) * p)]; };
for (let i = 0; i < 3 || (i < 10 && at(0.99) >= Math.max(6, yard * 2)); i++) {
  let s = eve();
  for (let k = 0; k < 3000 && s.status === 'active' && !waits(s); k++) {
    const t = process.hrtime.bigint();
    s = processAction(s, { type: 'ADVANCE', ticks: 1 });
    const ms = Number(process.hrtime.bigint() - t) / 1e6;
    best[k] = i ? Math.min(best[k], ms) : ms;
    if (k % 50 === 0) measure(s);
  }
  prints.push(dales(s).map(fingerprint).join());
}
console.log(JSON.stringify({ ticks: best.length, runs: prints.length, median: at(0.5), p99: at(0.99), longest: at(1), yard, prints: [...new Set(prints)] }));
