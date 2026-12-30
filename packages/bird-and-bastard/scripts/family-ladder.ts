/**
 * Four Houses with a family and without, seed by seed: `npx tsx scripts/family-ladder.ts [valleys] [years] [part/parts]`. The family should neither
 * wreck a dale nor decide it: households, land and silver level within the noise, and no trait worth more than its sentence.
 */
import '../src/sim/allwings';
import { homesIn } from '../src/sim/growth';
import { TRAITS } from '../src/sim/family';
import { PRESETS, YEAR } from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';
import { playRealm } from './realm';

const [n, years] = [Number(process.argv[2] ?? 150), Number(process.argv[3] ?? 12)];
const [part, parts] = (process.argv[4] ?? '1/1').split('/').map(Number);
const play = (seed: string, family: boolean) => playRealm(createInitialState('ladder', 'Dale', { seed, setup: { ...PRESETS.houses.setup, family }, createdAt: 0 }), years * YEAR, {});
const sum = { with: { homes: 0, silver: 0, manors: 0, lost: 0, standing: 0 }, without: { homes: 0, silver: 0, manors: 0, lost: 0, standing: 0 } };
const by = new Map<string, number[]>();
let square = 0; let diff = 0; let more = 0; let fewer = 0; let of = 0; let heads = 0;
for (let i = part - 1; i < n; i += parts) {
  const a = play(`f${i}`, true); const b = play(`f${i}`, false);
  of++;
  for (const [k, s] of [['with', a], ['without', b]] as const) { const t = sum[k]; t.homes += homesIn(s); t.silver += s.silver; t.manors += s.holds!.length; t.standing += s.realm!.standing; if (s.status !== 'active') t.lost++; }
  const d = homesIn(a) - homesIn(b);
  diff += d; square += d * d; if (d > 0) more++; if (d < 0) fewer++;
  heads += a.family!.heads.length - 1;
  for (const id of a.family!.people[0].traits) by.set(id, [...(by.get(id) ?? []), d]);
}
const mean = diff / of;
console.log(`${of} valleys, ${years} years (part ${part}/${parts}). Households with a family ${(sum.with.homes / of).toFixed(1)}, without ${(sum.without.homes / of).toFixed(1)}: ${mean.toFixed(2)} apart, give or take ${(2 * Math.sqrt((square / of - mean * mean) / of)).toFixed(2)}; more in ${more}, fewer in ${fewer}`);
for (const k of ['with', 'without'] as const) console.log(`  ${k}: silver ${Math.round(sum[k].silver / of)}d, manors ${(sum[k].manors / of).toFixed(2)}, standing ${(sum[k].standing / of).toFixed(1)}, lost ${sum[k].lost}`);
console.log(`  heads dead ${heads}; households gained or lost by trait: ${TRAITS.map(t => { const l = by.get(t.id) ?? []; return `${t.id} ${l.length ? (l.reduce((p, q) => p + q, 0) / l.length).toFixed(1) : '-'} (${l.length})`; }).join(', ')}`);
