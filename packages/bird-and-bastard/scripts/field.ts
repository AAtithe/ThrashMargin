/** One battle, played and printed: npx tsx scripts/field.ts <seed> <millom|solway|bosworth> <gentle|fair|hard> <plan> [open] [map] */
import '../src/sim/allwings';
import { calledOf, clockOf, doing, whyNot } from '../src/sim/battle';
import { FIELDS, SQUARE } from '../src/sim/fields';
import { hostOf, outcome, playField, type PlanName } from './field-plans';
import type { Field, FieldId } from '../src/sim/types';

const [seed = '1', id = 'millom', hard = 'fair', plan = 'sound', ...rest] = process.argv.slice(2);
const map = (f: Field): void => {
  const p = FIELDS[f.id];
  const rows = Array.from({ length: p.h }, (_, y) => p.ground.slice(y * p.w, (y + 1) * p.w).split('').map((c, x) => (c === '.' ? (p.height[y * p.w + x] > '0' ? p.height[y * p.w + x] : '.') : c)));
  f.companies.forEach((c, i) => { if (c.state !== 'gone') rows[Math.floor(c.y / SQUARE)][Math.floor(c.x / SQUARE)] = `\x1b[${c.state === 'rout' ? 2 : 1};${f.parties[c.party].side === 0 ? 32 : f.parties[c.party].side === 1 ? 31 : 33}m${String.fromCharCode(65 + i)}\x1b[0m`; });
  console.log(rows.map(r => r.join('')).join('\n'));
};
let last = 0;
const said = (f: Field) => { for (const s of f.said) if (s.t >= last) console.log(`${clockOf({ ...f, tick: s.t })}  ${s.text}`); last = f.tick + 1; };
const end = playField(id as FieldId, hostOf(id as FieldId, Number(seed), hard as 'fair', { open: rest.includes('open') }), plan as PlanName, f => {
  if (f.said.some(s => s.t === f.tick)) said(f);
  if (f.tick % 400 === 1) {
    console.log(`--- ${clockOf(f)}`);
    if (rest.includes('map')) map(f);
    f.companies.forEach((c, i) => { if (c.state !== 'gone') console.log(`   ${String.fromCharCode(65 + i)} ${calledOf(c).padEnd(34)} ${String(c.men).padStart(2)}/${c.began} heart ${String(c.heart).padStart(3)} wind ${String(c.wind).padStart(3)} (${c.x},${c.y}) ${doing(f, c)} ${c.party ? '' : whyNot(f, c) ?? ''}`); });
  }
});
console.log(`won: ${end.won} at ${clockOf(end)}`);
const o = outcome(end);
console.log(`came ${o.came}, dead ${o.dead}. ${o.why.join(' ')}`);
o.companies.forEach(c => console.log(`   ${c.name}: ${c.came} came, ${c.dead} dead, ${c.hurt} hurt, ${c.stood ? 'stood' : 'did not stand'}`));
