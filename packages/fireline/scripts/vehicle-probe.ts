/**
 * Round 11's vehicle probe (fireline-round11-vehicles.md section 4): computer-against-computer battles
 * on DEFAULT_SETUP (Armour Command on) at a pace, both sides at one difficulty, measuring the section 4
 * targets for the commander's vehicles:
 *
 *  - Flak Track spend (share of vehicle spending, haulers left out) for a side whose opponent never
 *    flew three armed aircraft at once (target under 6%);
 *  - Repair Trucks mending: a truck alive with a hurt own vehicle within its mending reach (35%+);
 *  - Artillery firing (engaged) and idle (no order, nothing engaged) per sample (30%+ and under 25%);
 *  - Battle Tanks that carried a module at any sample (60%+ at Standard and Long);
 *  - every Armour Command kind built (at Long);
 *  - facing armour: the arc of every direct-fire hit on a ground vehicle and the mean multiplier it
 *    took (armourTakenMul; target 0.97 to 1.05), with rear hits on vehicles under a move order, and
 *    the same mean on armed vehicles alone (haulers on a harvest order took about half the rear hits);
 *  - the extra vehicle lines: of ticks with two vehicle lines or more and 1500 credits or more, those
 *    with the queue empty for longer than a turn, and those with every line filled; the same for an
 *    Armour Works left idle.
 *
 * Each battle steps the simulation one tick at a time (step, in place) so every hit is seen.
 *
 *   npx tsx scripts/vehicle-probe.ts --pace standard --seeds 4 [--size large] [--diff hard] [--jobs 4] [--minutes 45]
 *   npx tsx scripts/vehicle-probe.ts --pace long --size large --seeds 4
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { armourTakenMul, arcOf } from '../src/sim/armour';
import { isAir } from '../src/sim/air';
import { dist } from '../src/sim/grid';
import * as R from '../src/sim/rules';
import { createInitialState, lineCount } from '../src/sim/state';
import { unitSpecOf } from '../src/sim/specs';
import { step } from '../src/sim/tick';
import type { GameState, Unit } from '../src/sim/types';

const args = process.argv.slice(2);
const arg = (n: string, d: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const PACE = arg('--pace', 'standard') as R.GamePace;
const SEEDS = Number(arg('--seeds', '4'));
const FIRST = Number(arg('--first', '1'));
const DIFF = arg('--diff', 'hard') as R.Difficulty;
const SIZE = arg('--size', '');
const MINUTES = Number(arg('--minutes', PACE === 'quick' || PACE === 'standard' ? '45' : '70'));
const JOBS = Math.max(1, Number(arg('--jobs', String(Math.min(4, cpus().length)))));

type Acc = Record<string, number>;
const ARMOUR_KINDS: R.UnitKind[] = ['tankdestroyer', 'apc', 'mortar', 'pioneer'];
const GUNS: R.UnitKind[] = ['artillery', 'mortar', 'missilecarrier'];
/** Ticks of an empty queue beyond which a line counts as left idle (a Normal turn is 12 ticks). */
const STALL = 12;
const isVehicle = (u: Unit) => R.UNITS[u.kind].category === 'vehicle';

/** One battle: per-side tallies, keyed by name. */
function battle(seed: number): { seed: number; result: string; side: Acc[] } {
  const name = `vprobe-${seed}`;
  let setup = R.applyPace({ ...R.DEFAULT_SETUP }, PACE);
  if (SIZE) setup = { ...setup, size: SIZE as R.SkirmishSetup['size'] };
  const s: GameState = createInitialState(name, name, { seed: name, difficulty: DIFF, createdAt: 0, autopilot: true, setup });
  s.autopilotDifficulty = DIFF;
  const side: Acc[] = [{}, {}];
  const add = (o: number, k: string, v = 1) => (side[o][k] = (side[o][k] ?? 0) + v);
  const seen = new Set<number>();
  const moduled = [new Set<number>(), new Set<number>()];
  const builtWorks = [false, false];
  const pending = new Map<number, { o: number; arc: string; mul: number; order: string; combat: boolean }>();
  const maxArmedAir = [0, 0];
  const emptyRun = [0, 0];
  const worksRun = [0, 0];
  const end = MINUTES * 600;
  while (s.winner === null && s.tick < end) {
    // Hits landing this tick: direct fire into ground vehicles, measured as the hit is taken.
    for (const p of s.projectiles) {
      if (p.hitAt > s.tick + 1 || pending.has(p.id) || !p.target || p.splash > 0 || !R.ARC_KINDS.includes(p.weapon)) continue;
      const t = s.units.find(u => u.id === p.target);
      if (!t || !isVehicle(t) || t.hp <= 0) continue;
      pending.set(p.id, { o: t.owner, arc: arcOf(t, p.fromX, p.fromY), mul: armourTakenMul(s, t, p), order: t.order.type, combat: !!unitSpecOf(s, t).weapon });
    }
    step(s);
    for (const [id, h] of pending) {
      if (s.projectiles.some(p => p.id === id)) continue;
      pending.delete(id);
      add(h.o, 'hits');
      add(h.o, `arc_${h.arc}`);
      add(h.o, 'mulSum', h.mul);
      if (h.combat) {
        add(h.o, 'combatHits');
        add(h.o, 'combatMulSum', h.mul);
      }
      if (h.arc === 'rear') add(h.o, `rear_${h.order}`);
      add(h.o, `order_${h.order}`);
      add(h.o, `arcBy_${h.order}_${h.arc}`);
    }
    if (s.tick % 10 === 0) {
      for (const u of s.units) {
        if (seen.has(u.id) || u.owner > 1) continue;
        seen.add(u.id);
        if (isVehicle(u) && u.kind !== 'hauler') {
          add(u.owner, 'vehSpend', R.UNITS[u.kind].cost);
          add(u.owner, `built_${u.kind}`);
          add(u.owner, `spend_${u.kind}`, R.UNITS[u.kind].cost);
        }
      }
      for (const b of s.buildings) if (b.kind === 'armourworks' && b.owner <= 1) builtWorks[b.owner] = true;
    }
    // The extra lines, every tick: with two vehicle lines or more and 1500 credits or more, how long the
    // queue has stood empty (or the Armour Works idle). Over STALL ticks is longer than a Normal or Hard
    // turn, so it is the commander's choice, not an item that has just come off its line.
    for (const o of [0, 1]) {
      const p = s.players[o];
      const lines = lineCount(s, o, 'vehicle');
      if (lines < 2 || p.credits < 1500) {
        emptyRun[o] = 0;
        worksRun[o] = 0;
        continue;
      }
      add(o, 'richTicks');
      emptyRun[o] = p.queues.vehicle.length === 0 ? emptyRun[o] + 1 : 0;
      if (emptyRun[o] > STALL) add(o, 'richStalled');
      if (p.queues.vehicle.length >= lines) add(o, 'richFull');
      if (s.buildings.some(b => b.owner === o && b.kind === 'armourworks' && b.hp > 0)) {
        add(o, 'worksRichTicks');
        worksRun[o] = worksIdle(s, o) ? worksRun[o] + 1 : 0;
        if (worksRun[o] > STALL) add(o, 'worksStalled');
      } else worksRun[o] = 0;
    }
    if (s.tick % 50 !== 0) continue;
    // Samples every 5 game seconds.
    for (const o of [0, 1]) {
      const mine = s.units.filter(u => u.owner === o);
      const foeAir = s.units.filter(u => u.owner !== o && isAir(u) && unitSpecOf(s, u).weapon).length;
      maxArmedAir[1 - o] = Math.max(maxArmedAir[1 - o], foeAir);
      for (const u of mine) {
        if (u.kind === 'tank' && u.modules?.length) moduled[o].add(u.id);
        if (u.kind === 'repairtruck') {
          add(o, 'truckSamples');
          const reach = 2;
          if (mine.some(v => v !== u && isVehicle(v) && !isAir(v) && v.hp < (v.maxHp ?? unitSpecOf(s, v).hp) && dist(v.x, v.y, u.x, u.y) <= reach)) add(o, 'truckMending');
        }
        if (u.kind === 'artillery' || GUNS.includes(u.kind)) {
          const k = u.kind === 'artillery' ? 'arty' : 'gun';
          add(o, `${k}Samples`);
          if (u.engage) add(o, `${k}Firing`);
          else if (u.order.type === 'idle') add(o, `${k}Idle`);
        }
      }
    }
  }
  for (const o of [0, 1]) {
    add(o, 'battles');
    add(o, 'minutes', s.tick / 600);
    add(o, 'foeMaxArmedAir', maxArmedAir[o]);
    if (maxArmedAir[o] < 3) {
      add(o, 'quietSkyBattles');
      add(o, 'quietVehSpend', side[o].vehSpend ?? 0);
      add(o, 'quietFlakSpend', side[o].spend_flaktrack ?? 0);
    }
    if (builtWorks[o]) add(o, 'built_armourworks');
  }
  // Tanks with a module at any sample, of every tank built.
  for (const o of [0, 1]) {
    add(o, 'tanksSeen', side[o].built_tank ?? 0);
    add(o, 'tanksModuled', moduled[o].size);
  }
  const result = `${s.winner === null ? 'unfinished' : `side ${s.winner} won`} at ${(s.tick / 600).toFixed(1)} min`;
  return { seed, result, side };
}

/** True when this side's Armour Works has nothing on its line (tick.ts worksPairs, replayed). */
function worksIdle(s: GameState, o: number): boolean {
  const q = s.players[o].queues.vehicle;
  const lines = s.buildings.filter(b => b.owner === o && (b.kind === 'factory' || R.ALSO_PRODUCES[b.kind] === 'vehicle')).sort((a, z) => a.id - z.id);
  const used = new Set<number>();
  const isWorks = (k: string) => (R.HEAVY_WORKS_KINDS as readonly string[]).includes(k);
  for (const b of lines) {
    let pick = -1;
    if (b.kind === 'armourworks') {
      pick = q.findIndex((it, i) => !used.has(i) && isWorks(it.kind));
      if (pick < 0) pick = q.findIndex((_, i) => !used.has(i));
      return pick < 0;
    }
    pick = q.findIndex((it, i) => !used.has(i) && !isWorks(it.kind));
    if (pick >= 0) used.add(pick);
  }
  return false;
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a');

function report(rows: { seed: number; result: string; side: Acc[] }[]): void {
  const t: Acc = {};
  for (const r of rows) for (const a of r.side) for (const [k, v] of Object.entries(a)) t[k] = (t[k] ?? 0) + v;
  for (const r of rows) console.log(`seed ${r.seed}: ${r.result}`);
  const n = rows.length;
  console.log(`\n== vehicle probe: ${DIFF} v ${DIFF}, pace ${PACE}${SIZE ? `, size ${SIZE}` : ''}, ${n} battles (${(t.minutes / 2 / n).toFixed(1)} min avg), both sides pooled ==`);
  const hits = t.hits ?? 0;
  const mean = hits ? t.mulSum / hits : 0;
  const yes = (ok: boolean) => (ok ? 'MET' : 'MISSED');
  console.log(`Flak Track spend, quiet sky (${t.quietSkyBattles ?? 0} of ${2 * n} sides): ${pct(t.quietFlakSpend ?? 0, t.quietVehSpend ?? 0)} of vehicle spend (target < 6%: ${yes((t.quietFlakSpend ?? 0) < 0.06 * (t.quietVehSpend ?? 0))}); all sides ${pct(t.spend_flaktrack ?? 0, t.vehSpend ?? 0)}`);
  console.log(`Repair Trucks mending: ${pct(t.truckMending ?? 0, t.truckSamples ?? 0)} of ${t.truckSamples ?? 0} truck samples (target >= 35%: ${yes((t.truckMending ?? 0) >= 0.35 * (t.truckSamples ?? 1))})`);
  console.log(`Artillery firing ${pct(t.artyFiring ?? 0, t.artySamples ?? 0)}, idle ${pct(t.artyIdle ?? 0, t.artySamples ?? 0)} of ${t.artySamples ?? 0} samples (targets >= 30% and < 25%: ${yes((t.artyFiring ?? 0) >= 0.3 * (t.artySamples ?? 1))} / ${yes((t.artyIdle ?? 0) < 0.25 * (t.artySamples ?? 1))}); Mortar and Missile Carriers firing ${pct(t.gunFiring ?? 0, t.gunSamples ?? 0)}, idle ${pct(t.gunIdle ?? 0, t.gunSamples ?? 0)}`);
  console.log(`Battle Tanks with a module: ${t.tanksModuled ?? 0} of ${t.tanksSeen ?? 0} (${pct(t.tanksModuled ?? 0, t.tanksSeen ?? 0)}; target >= 60%: ${yes((t.tanksModuled ?? 0) >= 0.6 * (t.tanksSeen ?? 1))})`);
  const kinds = [...ARMOUR_KINDS, 'armourworks'];
  console.log(`Armour Command kinds built (units; the Works, sides that built one): ${kinds.map(k => `${k} ${t[`built_${k}`] ?? 0}`).join(', ')} (every kind: ${yes(kinds.every(k => (t[`built_${k}`] ?? 0) > 0))})`);
  console.log(`Facing armour: ${hits} direct-fire hits on vehicles; front ${pct(t.arc_front ?? 0, hits)}, side ${pct(t.arc_side ?? 0, hits)}, rear ${pct(t.arc_rear ?? 0, hits)}; rear hits by order: ${Object.keys(t).filter(k => k.startsWith('rear_')).map(k => `${k.slice(5)} ${pct(t[k], t.arc_rear ?? 0)}`).join(', ')}; on a move order front/side/rear ${pct(t.arcBy_move_front ?? 0, t.order_move ?? 0)}/${pct(t.arcBy_move_side ?? 0, t.order_move ?? 0)}/${pct(t.arcBy_move_rear ?? 0, t.order_move ?? 0)} of ${t.order_move ?? 0}; mean multiplier ${mean.toFixed(3)} (target 0.97 to 1.05: ${yes(mean >= 0.97 && mean <= 1.05)}); on armed vehicles only (haulers and trucks left out) ${t.combatHits ?? 0} hits, mean ${((t.combatMulSum ?? 0) / (t.combatHits || 1)).toFixed(3)}`);
  console.log(`Extra vehicle lines: ${t.richTicks ?? 0} ticks with 2+ lines and 1500+ credits; the queue empty over ${STALL} ticks in ${pct(t.richStalled ?? 0, t.richTicks ?? 0)}, every line filled in ${pct(t.richFull ?? 0, t.richTicks ?? 0)}; with a Works standing ${t.worksRichTicks ?? 0} ticks, the Works idle over ${STALL} ticks in ${pct(t.worksStalled ?? 0, t.worksRichTicks ?? 0)}`);
  const built = Object.keys(t).filter(k => k.startsWith('built_')).sort((a, z) => (t[z] ?? 0) - (t[a] ?? 0));
  console.log(`Built (both sides, all battles): ${built.map(k => `${k.slice(6)} ${t[k]}`).join(', ')}`);
}

const one = args.indexOf('--one');
if (one >= 0) {
  const r = battle(Number(args[one + 1]));
  process.stdout.write(JSON.stringify(r) + '\n');
} else {
  const script = fileURLToPath(import.meta.url);
  const seeds = Array.from({ length: SEEDS }, (_, i) => FIRST + i);
  const rows: { seed: number; result: string; side: Acc[] }[] = [];
  const t0 = Date.now();
  const run = (seed: number) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, [...process.execArgv, script, ...args, '--one', String(seed)], { stdio: ['ignore', 'pipe', 'inherit'] });
      let out = '';
      child.stdout.on('data', d => (out += d));
      child.on('exit', code => {
        if (code !== 0) return reject(new Error(`seed ${seed} exited ${code}`));
        const line = out.trim().split('\n').pop()!;
        rows.push(JSON.parse(line));
        console.log(`  seed ${seed} done (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
        resolve();
      });
    });
  const queue = [...seeds];
  void Promise.all(
    Array.from({ length: Math.min(JOBS, seeds.length) }, async () => {
      while (queue.length) await run(queue.shift()!);
    }),
  ).then(() => {
    rows.sort((a, z) => a.seed - z.seed);
    report(rows);
  });
}
