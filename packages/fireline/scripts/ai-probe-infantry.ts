/**
 * The infantry probe (fireline-round10-infantry.md sections 1.2 and 4), run as
 * `npx tsx scripts/ai-probe.ts --infantry [--pace quick|long] [--size large] [--seeds 4] [--diff hard]
 * [--factions meridian,ashen] [--off] [--minutes 40] [--first 1]`.
 *
 * Computer against computer, DEFAULT_SETUP with the pace preset (Infantry Command on unless `--off`),
 * both sides pooled. Counts every unit seen and its kills when it leaves the field, where infantry
 * stands every 30 game seconds, Skyhunters against enemy aircraft, which of the five new kinds were
 * built, and when Entrenching tools was researched.
 */
import { processAction } from '../src/sim/actions';
import { scaledFor } from '../src/sim/aiScale';
import { isAir } from '../src/sim/air';
import { buildingCentre, dist } from '../src/sim/grid';
import { isShip } from '../src/sim/naval';
import * as R from '../src/sim/rules';
import { unitSpecOf } from '../src/sim/specs';
import { createInitialState, difficultyFor } from '../src/sim/state';
import type { GameState, Unit } from '../src/sim/types';

const args = process.argv.slice(2);
const arg = (n: string, d: string): string => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const PACE = arg('--pace', 'quick') as R.GamePace;
const SEEDS = Number(arg('--seeds', '4'));
const FIRST = Number(arg('--first', '1'));
const DIFF = arg('--diff', 'hard') as R.Difficulty;
const SIZE = arg('--size', '');
const FACT = arg('--factions', '');
const OFF = args.includes('--off');
const MINUTES = Number(arg('--minutes', PACE === 'quick' || PACE === 'standard' ? '40' : '70'));
const NEW_KINDS = ['marksman', 'mgteam', 'mortarteam', 'atteam', 'shocktrooper'];

type Acc = Record<string, number>;
const built: Acc = {};
const lost: Acc = {};
const kills: Acc = {};
const valueBuilt: Acc = {};
const killsBy: Acc = {};
const sample: Acc = {};
const add = (o: Acc, k: string, v = 1): void => {
  o[k] = (o[k] ?? 0) + v;
};
const catOf = (k: string): string | undefined => (R.UNITS as Record<string, R.UnitSpec>)[k]?.category;
const newKindBattles: Acc = {};
const entrenchAt: (number | null)[] = [];
const lines: string[] = [];
const fieldAt: (number | null)[] = [];
// `--dump file` writes the raw tallies; `--merge a.json,b.json` adds runs together and prints them (no battles).
const DUMP = arg('--dump', '');
const MERGE = arg('--merge', '');
let seedsRun = SEEDS;
if (MERGE) {
  seedsRun = 0;
  for (const f of MERGE.split(',')) {
    const d = JSON.parse(require('fs').readFileSync(f, 'utf8'));
    for (const [o, k] of [[built, 'built'], [lost, 'lost'], [kills, 'kills'], [valueBuilt, 'valueBuilt'], [sample, 'sample'], [newKindBattles, 'newKindBattles']] as [Acc, string][])
      for (const [kk, v] of Object.entries(d[k] as Acc)) add(o, kk, v);
    entrenchAt.push(...d.entrenchAt);
    fieldAt.push(...(d.fieldAt ?? []));
    seedsRun += d.seeds;
  }
}

for (let seed = FIRST; !MERGE && seed < FIRST + SEEDS; seed++) {
  const name = `inf-${seed}`;
  let setup: Partial<R.SkirmishSetup> = R.applyPace({ ...R.DEFAULT_SETUP }, PACE);
  if (SIZE) setup = { ...setup, size: SIZE as R.SkirmishSetup['size'] };
  if (FACT) setup = { ...setup, factions: FACT.split(',') as R.SkirmishSetup['factions'] };
  if (OFF) setup = { ...setup, infantryCommand: false };
  let s: GameState = createInitialState(name, name, { seed: name, difficulty: DIFF, createdAt: 0, autopilot: true, setup });
  s.autopilotDifficulty = DIFF;
  s.ai[0].nextAttack = scaledFor(s, difficultyFor(s, DIFF, 0)).firstAttack;
  const seen = new Map<number, { kind: string; kills: number; owner: number }>();
  const kindsHere = new Set<string>();
  const ent: (number | null)[] = [null, null];
  const fld: (number | null)[] = [null, null];
  let tS = 0;
  const t0 = Date.now();
  while (s.winner === null && s.tick < MINUTES * 600) {
    s = processAction(s, { type: 'tick', n: 50 });
    const now = new Set<number>();
    const all: Unit[] = [...s.units];
    for (const b of s.buildings) for (const g of b.garrison ?? []) all.push(g);
    for (const c of s.units) for (const g of c.carried ?? []) all.push(g);
    for (const u of all) {
      now.add(u.id);
      const r = seen.get(u.id);
      if (!r) {
        if (u.kind !== 'hauler') {
          add(built, u.kind);
          add(valueBuilt, catOf(u.kind) ?? '?', R.UNITS[u.kind].cost);
          if (isAir(u)) add(built, `air_of_${u.owner}`);
          if (u.kind === 'skyhunter') add(built, `sky_of_${u.owner}`);
          if (NEW_KINDS.includes(u.kind)) kindsHere.add(u.kind);
        }
        seen.set(u.id, { kind: u.kind, kills: u.kills ?? 0, owner: u.owner });
      } else r.kills = u.kills ?? 0;
    }
    for (const [id, r] of seen)
      if (!now.has(id)) {
        add(lost, r.kind);
        add(kills, r.kind, r.kills);
        seen.delete(id);
      }
    for (const o of [0, 1]) if (ent[o] === null && s.players[o].upgrades?.includes('entrenching')) ent[o] = s.tick;
    for (const o of [0, 1]) if (fld[o] === null && s.players[o].upgrades?.includes('fieldtraining')) fld[o] = s.tick;
    if (s.tick < tS) continue;
    tS = s.tick + 300;
    for (const o of [0, 1]) {
      const mem = s.ai[o];
      const hq = s.buildings.find(b => b.owner === o && b.kind === 'hq');
      const home = hq ? buildingCentre(hq) : null;
      const wave = new Set(mem.waveIds);
      const raid = new Set(mem.raidIds);
      add(sample, 'n');
      for (const u of s.units) {
        if (u.owner !== o || u.kind === 'hauler' || isShip(u)) continue;
        const c = isAir(u) ? 'air' : catOf(u.kind);
        add(sample, `val_${c}`, unitSpecOf(s, u).cost);
        if (c === 'infantry') {
          if (wave.has(u.id)) add(sample, 'inf_wave');
          else if (raid.has(u.id)) add(sample, 'inf_raid');
          else if (home && dist(u.x, u.y, home.x, home.y) < 22) add(sample, 'inf_home');
          else add(sample, 'inf_field');
          if (u.settled !== undefined && u.settled >= R.DIG_TICKS) add(sample, 'inf_still');
        } else if (c === 'vehicle') {
          if (wave.has(u.id)) add(sample, 'veh_wave');
          else if (home && dist(u.x, u.y, home.x, home.y) < 22) add(sample, 'veh_home');
          else add(sample, 'veh_field');
        }
      }
      for (const b of s.buildings) if (b.owner === o && b.garrison) add(sample, 'garrisoned', b.garrison.length);
    }
  }
  for (const [, r] of seen) add(kills, r.kind, r.kills);
  for (const k of kindsHere) add(newKindBattles, k);
  entrenchAt.push(...ent);
  fieldAt.push(...fld);
  lines.push(
    `seed ${seed}: ${s.winner === null ? 'unfinished' : `side ${s.winner} won`} at ${(s.tick / 600).toFixed(1)} min (${((Date.now() - t0) / 1000).toFixed(0)}s); entrenching ${ent.map(t => (t === null ? '-' : (t / 600).toFixed(1))).join('/')}; new kinds ${[...kindsHere].join(',') || 'none'}`,
  );
  console.log(lines[lines.length - 1]);
}

if (DUMP) require('fs').writeFileSync(DUMP, JSON.stringify({ built, lost, kills, valueBuilt, sample, newKindBattles, entrenchAt, fieldAt, seeds: SEEDS }));
for (const [k, v] of Object.entries(kills)) add(killsBy, catOf(k) ?? '?', v);
const pct = (a: number, b: number): string => `${((100 * a) / Math.max(1, b)).toFixed(0)}%`;
const totKills = Object.values(kills).reduce((a, b) => a + b, 0);
console.log(`\n== ${PACE}${SIZE ? ` ${SIZE}` : ''}${FACT ? ` ${FACT}` : ''} ${DIFF} v ${DIFF}, ${seedsRun} seeds, Infantry Command ${OFF ? 'off' : 'on'} (both sides pooled) ==`);
const tb = Object.values(valueBuilt).reduce((a, b) => a + b, 0);
console.log(`infantry share of units built by value ${pct(valueBuilt.infantry ?? 0, tb)}`);
const tv = ['infantry', 'vehicle', 'air'].reduce((a, c) => a + (sample[`val_${c}`] ?? 0), 0);
console.log(`infantry share of the army in the field by value ${pct(sample.val_infantry ?? 0, tv)}`);
console.log(`infantry share of kills ${pct(killsBy.infantry ?? 0, totKills)}`);
const per = (cat: string): string => (((killsBy[cat] ?? 0) * 1000) / Math.max(1, valueBuilt[cat] ?? 0)).toFixed(2);
console.log(`kills per 1000 credits: infantry ${per('infantry')} / vehicles ${per('vehicle')}`);
const ic = (sample.inf_wave ?? 0) + (sample.inf_raid ?? 0) + (sample.inf_home ?? 0) + (sample.inf_field ?? 0);
console.log(`infantry: in a wave ${pct(sample.inf_wave ?? 0, ic)}, raid ${pct(sample.inf_raid ?? 0, ic)}, near home and in no wave ${pct(sample.inf_home ?? 0, ic)}, elsewhere ${pct(sample.inf_field ?? 0, ic)}; still ${R.DIG_TICKS}+ ticks ${pct(sample.inf_still ?? 0, ic)}`);
const vc = (sample.veh_wave ?? 0) + (sample.veh_home ?? 0) + (sample.veh_field ?? 0);
console.log(`vehicles: in a wave ${pct(sample.veh_wave ?? 0, vc)}, near home ${pct(sample.veh_home ?? 0, vc)}, elsewhere ${pct(sample.veh_field ?? 0, vc)}`);
console.log(`infantry in Bunkers (avg per side) ${((sample.garrisoned ?? 0) / Math.max(1, sample.n)).toFixed(2)}`);
console.log(`Skyhunters built ${built.skyhunter ?? 0} against enemy aircraft built ${(built.air_of_0 ?? 0) + (built.air_of_1 ?? 0)} (side 0 ${built.sky_of_0 ?? 0} v ${built.air_of_1 ?? 0}, side 1 ${built.sky_of_1 ?? 0} v ${built.air_of_0 ?? 0})`);
console.log(`new kinds built in how many of ${seedsRun} battles: ${NEW_KINDS.map(k => `${k} ${newKindBattles[k] ?? 0}`).join(', ')}`);
const ents = entrenchAt.filter((t): t is number => t !== null);
console.log(`Entrenching tools: ${ents.length} of ${entrenchAt.length} sides, ${ents.length ? `median minute ${(ents.sort((a, b) => a - b)[Math.floor(ents.length / 2)] / 600).toFixed(1)}` : 'never'}`);
const flds = fieldAt.filter((t): t is number => t !== null);
console.log(`Field training: ${flds.length} of ${fieldAt.length} sides, ${flds.length ? `median minute ${(flds.sort((a, b) => a - b)[Math.floor(flds.length / 2)] / 600).toFixed(1)}` : 'never'}`);
console.log('kind | built | lost | kills | kills each | kill share');
const kinds = new Set([...Object.keys(built).filter(k => !k.includes('_of_')), ...Object.keys(kills)]);
for (const k of [...kinds].sort((a, b) => (built[b] ?? 0) - (built[a] ?? 0)))
  console.log(`${k} | ${built[k] ?? 0} | ${lost[k] ?? 0} | ${kills[k] ?? 0} | ${((kills[k] ?? 0) / Math.max(1, built[k] ?? 0)).toFixed(2)} | ${pct(kills[k] ?? 0, totKills)} [${catOf(k)}]`);
