/**
 * The fields, plan against plan: npx tsx scripts/field-ladder.ts [--seeds 150] [--fields millom,solway] [--plans sound,handed] [--hard fair] [--from 0] [--open]
 * Won is by the side you are on; home is men brought home of those who came. 150 seeds or the table is noise.
 */
import '../src/sim/allwings';
import { hostOf, HARD, IDS, PLANS, outcome, playField, type PlanName } from './field-plans';
import type { FieldId } from '../src/sim/types';

const arg = (k: string, or: string): string => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? or : process.argv[i + 1]; };
const seeds = Number(arg('seeds', '150'));
const from = Number(arg('from', '0'));
const open = process.argv.includes('--open');
console.log(`${seeds} seeds${open ? ', open history' : ''}\nfield     plan      ${HARD.map(h => `${h.padEnd(8)}won home  min `).join('  ')}`);
for (const id of arg('fields', IDS.join()).split(',') as FieldId[]) for (const plan of arg('plans', PLANS.join()).split(',') as PlanName[]) {
  let line = `${id.padEnd(9)} ${plan.padEnd(9)}`;
  for (const hard of HARD) {
    if (!arg('hard', HARD.join()).split(',').includes(hard)) continue;
    let won = 0; let home = 0; let ticks = 0; let none = 0;
    for (let i = from; i < from + seeds; i++) {
      const f = playField(id, hostOf(id, i, hard, { open }), plan);
      const o = outcome(f);
      const mine = f.parties[0].side;
      if (f.won === (mine === -1 ? 0 : mine)) won++;
      if (f.won === -1) none++;
      home += (o.came - o.dead) / o.came;
      ticks += f.tick;
    }
    line += `  ${none ? `(${Math.round((none * 100) / seeds)} none)`.padEnd(9) : ' '.repeat(9)}${String(Math.round((won * 100) / seeds)).padStart(3)} ${String(Math.round((home * 100) / seeds)).padStart(4)} ${(ticks / seeds / 600).toFixed(1).padStart(4)}`;
  }
  console.log(line);
}
