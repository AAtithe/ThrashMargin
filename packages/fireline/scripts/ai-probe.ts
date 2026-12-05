/**
 * AI audit probe: computer-vs-computer battles (DEFAULT_SETUP + a pace preset), both sides at a chosen
 * difficulty, sampled every 30 game-seconds per side. Reports air use, army commitment, banking, waves.
 *
 *   npx tsx scripts/ai-probe.ts --pace quick --seeds 4 [--diff hard] [--size large] [--minutes 40] [--v]
 *   npx tsx scripts/ai-probe.ts --pace long --seeds 3
 * Side 1 is the real computer seat (takes the difficulty's income bonus); side 0 earns base rate.
 */
import { processAction } from '../src/sim/actions';
import { scaledFor, reserveRadius, sharpPlan } from '../src/sim/aiScale';
import { outmatched, armyValue } from '../src/sim/aiStrength';
import * as R from '../src/sim/rules';
import { createInitialState, difficultyFor, countBuildings, oreLeft, lineCount, pacedResearch } from '../src/sim/state';
import { unitSpecOf } from '../src/sim/specs';
import { airRoleOf, ammoMax } from '../src/sim/air';
import { buildingSpecOf } from '../src/sim/specs';
import { distToBuilding } from '../src/sim/grid';
import { isAir } from '../src/sim/air';
import { isShip } from '../src/sim/naval';
import { chooseEnemy } from '../src/sim/aiSides';
import { holdWave, bracing, counterPunch, WAVE_PATIENCE } from '../src/sim/aiStrength';
import { adaptSiegeHold, adaptiveOn } from '../src/sim/aiAdapt';
import { buildingCentre, dist } from '../src/sim/grid';

const args = process.argv.slice(2);
// Round 10: `--infantry` runs the infantry probe instead (scripts/ai-probe-infantry.ts).
if (args.includes('--infantry')) {
  require('./ai-probe-infantry');
  process.exit(0);
}
const arg = (n: string, d: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const PACE = arg('--pace', 'quick');
const SEEDS = Number(arg('--seeds', '4'));
const DIFF = arg('--diff', 'hard');
const DIFF0 = arg('--diff0', DIFF);
const SIZE = arg('--size', '');
const MINUTES = Number(arg('--minutes', PACE === 'quick' || PACE === 'standard' ? '45' : '70'));
const FIRST = Number(arg('--first', '1'));
const VERBOSE = args.includes('--v');
const IDLE_R = 15; // "idle at home": order idle, not engaged, not in wave/raid, within 15 tiles of the yard

type Acc = Record<string, number>;
const tot: Acc[] = [{}, {}];
const add = (o: number, k: string, v: number) => (tot[o][k] = (tot[o][k] ?? 0) + v);
const waveShares: number[][] = [[], []];
const firstAir: (number | null)[][] = [[], []];
const firstLab: (number | null)[][] = [[], []];
const results: string[] = [];
const gateTally: Acc[] = [{}, {}];

for (let seed = FIRST; seed < FIRST + SEEDS; seed++) {
  const name = `audit-${seed}`;
  let setup = R.applyPace({ ...R.DEFAULT_SETUP }, PACE);
  if (SIZE) setup = { ...setup, size: SIZE };
  let s = createInitialState(name, name, { seed: name, difficulty: DIFF, createdAt: 0, autopilot: true, setup });
  s.autopilotDifficulty = DIFF0;
  s.ai[0].nextAttack = scaledFor(s, difficultyFor(s, DIFF0, 0)).firstAttack;
  const fa: (number | null)[] = [null, null];
  const fl: (number | null)[] = [null, null];
  const lastStrike = [0, 0];
  const lastLift = [0, 0];
  const lastWave = [0, 0];
  const strikes = [0, 0];
  const sorties = [0, 0];
  const lifts = [0, 0];
  const airSeen = [new Set<number>(), new Set<number>()];
  const airKinds: Acc[] = [{}, {}];
  let tSample = 0;
  const t0 = Date.now();
  while (s.winner === null && s.tick < MINUTES * 600) {
    s = processAction(s, { type: 'tick', n: 50 });
    for (const o of [0, 1]) {
      const mem = s.ai[o];
      // Round 9: the commander counts its own strikes (airStrikes) and support sorties; before it, a strike
      // shows as the shared timer moving on.
      if (mem.airStrikes !== undefined || mem.airSorties !== undefined) { strikes[o] = mem.airStrikes ?? 0; sorties[o] = mem.airSorties ?? 0; }
      else if ((mem.nextAirStrike ?? 0) > lastStrike[o]) { strikes[o]++; lastStrike[o] = mem.nextAirStrike; }
      if ((mem.nextAirlift ?? 0) > lastLift[o]) { lifts[o]++; lastLift[o] = mem.nextAirlift; }
      for (const u of s.units) if (u.owner === o && isAir(u) && !airSeen[o].has(u.id)) { airSeen[o].add(u.id); airKinds[o][u.kind] = (airKinds[o][u.kind] ?? 0) + 1; if (fa[o] === null) fa[o] = s.tick; }
      if (fl[o] === null && countBuildings(s, o, 'researchlab') > 0) fl[o] = s.tick;
      if (mem.wave > lastWave[o]) {
        // a wave (or reinforcement) just formed: its ids vs the whole armed land army
        const ground = s.units.filter((u: any) => u.owner === o && unitSpecOf(s, u).weapon && u.kind !== 'hauler' && !isAir(u) && !isShip(u)).length;
        waveShares[o].push(ground ? mem.waveIds.length / ground : 0);
        lastWave[o] = mem.wave;
      }
    }
    if (s.tick < tSample) continue;
    tSample = s.tick + 300;
    for (const o of [0, 1]) {
      const mem = s.ai[o];
      const p = s.players[o];
      const mine = s.units.filter((u: any) => u.owner === o);
      const hq = s.buildings.find((b: any) => b.owner === o && b.kind === 'hq');
      const home = hq ? buildingCentre(hq) : null;
      const air = mine.filter(isAir);
      const ground = mine.filter((u: any) => unitSpecOf(s, u).weapon && u.kind !== 'hauler' && !isAir(u) && !isShip(u));
      const wave = new Set(mem.waveIds);
      const raid = new Set(mem.raidIds);
      const ordered = ground.filter((u: any) => u.order.type === 'attack' || u.order.type === 'attackMove' || (u.order.type === 'move'));
      const idleHome = home ? ground.filter((u: any) => u.order.type === 'idle' && !u.engage && !wave.has(u.id) && !raid.has(u.id) && dist(u.x, u.y, home.x, home.y) < IDLE_R) : [];
      const notWave = ground.filter((u: any) => !wave.has(u.id) && !raid.has(u.id));
      const nearHome = home ? notWave.filter((u: any) => dist(u.x, u.y, home.x, home.y) < 22) : [];
      // Why an overdue wave is not going (ai.ts wave launch conditions, recomputed)
      if (mem.wavePhase === 0 && s.tick >= mem.nextAttack && home) {
        const sd = scaledFor(s, difficultyFor(s, o === 0 ? s.autopilotDifficulty : s.difficulty, o));
        const aimed = chooseEnemy(s, o);
        const threat = s.tick - mem.hurtTick < 40 || s.units.some((f: any) => f.owner !== o && unitSpecOf(s, f).weapon && dist(f.x, f.y, home.x, home.y) < 15);
        const waited = s.tick - mem.nextAttack;
        const hw = pacedResearch(s) && holdWave(s, o, aimed, waited, WAVE_PATIENCE * sd.attackInterval);
        const br = adaptiveOn(s, o) && !counterPunch(s, o, aimed) && waited < WAVE_PATIENCE * sd.attackInterval && bracing(s, o, aimed);
        const sh = adaptSiegeHold(s, o, aimed, waited, sd.attackInterval);
        const reserveN = ground.filter((u: any) => !wave.has(u.id) && !raid.has(u.id) && dist(u.x, u.y, home.x, home.y) <= reserveRadius(s)).length;
        add(o, 'overdue', 1);
        if (threat) add(o, 'od_threat', 1);
        if (hw) add(o, 'od_holdWave', 1);
        if (br) add(o, 'od_brace', 1);
        if (sh) add(o, 'od_siege', 1);
        if (!threat && !hw && !br && !sh && reserveN < Math.min(sd.waveCap, sd.firstWave + mem.wave * sd.waveGrowth)) add(o, 'od_small', 1);
        if (adaptiveOn(s, o)) add(o, 'plan_' + ((s.ai[o].adapt as any)?.plan ?? '?'), 1);
      }
      // Gunship strike availability (aiAir.ts strikes/pickFor, recomputed): ready parked full gunships, due, but no target with <=1 AA gun over it
      {
        const readyG = air.filter((u: any) => airRoleOf(u) === 'strafe' && u.order.type === 'rearm' && (u.ammo ?? 0) >= ammoMax(u));
        const readyB = air.filter((u: any) => airRoleOf(u) === 'bomb' && u.order.type === 'rearm' && (u.ammo ?? 0) >= ammoMax(u));
        if (readyG.length) {
          const cover: any[] = [];
          for (const b of s.buildings) if (b.owner !== o && b.kind === 'flakcannon') cover.push({ b, r: (buildingSpecOf(s, b).weapon?.range ?? 7) + 1 });
          for (const u of s.units) if (u.owner !== o && (u.kind === 'flaktrack' || u.kind === 'skyhunter' || airRoleOf(u) === 'intercept')) cover.push({ x: u.x, y: u.y, r: (unitSpecOf(s, u).weapon?.range ?? 6) + 1 });
          const dng = (x: number, y: number) => cover.filter(c => (c.b ? distToBuilding(x, y, c.b) : dist(x, y, c.x, c.y)) <= c.r).length;
          const tg = s.units.filter((f: any) => f.owner !== o && (f.kind === 'hauler' || f.kind === 'artillery' || f.kind === 'missilecarrier'));
          const safe = tg.filter((f: any) => dng(f.x, f.y) <= 1).length;
          add(o, 'gReadySamples', 1);
          // Round 9: each kind on its own timer where the difficulty has one.
          const gDue = s.tick >= ((mem.nextGunStrike ?? mem.nextAirStrike) ?? 0);
          if (gDue) add(o, 'gReadyDue', 1);
          if (gDue && safe === 0) add(o, 'gNoTarget', 1);
          if (tg.length === 0) add(o, 'gNoPrey', 1);
        }
        if (readyB.length) { add(o, 'bReady', 1); if (s.tick >= ((mem.nextBombStrike ?? mem.nextAirStrike) ?? 0)) add(o, 'bReadyDue', 1); }
      }
      add(o, 'n', 1);
      add(o, 'ground', ground.length);
      add(o, 'inWave', ground.filter((u: any) => wave.has(u.id)).length);
      add(o, 'ordered', ordered.length);
      add(o, 'idleHome', idleHome.length);
      add(o, 'notWaveNearHome', nearHome.length);
      add(o, 'air', air.length);
      add(o, 'airParked', air.filter((u: any) => u.order.type === 'rearm').length);
      add(o, 'helipads', countBuildings(s, o, 'helipad'));
      add(o, 'lab', countBuildings(s, o, 'researchlab') > 0 ? 1 : 0);
      add(o, 'upgrades', (p.upgrades ?? []).length);
      add(o, 'credits', p.credits);
      add(o, 'refineries', countBuildings(s, o, 'refinery'));
      add(o, 'haulers', mine.filter((u: any) => u.kind === 'hauler').length);
      add(o, 'factories', countBuildings(s, o, 'factory'));
      add(o, 'defences', ['turret', 'rocketturret', 'flakcannon', 'pointdefence', 'wall', 'bunker'].reduce((a, k) => a + countBuildings(s, o, k as any), 0));
      add(o, 'value', armyValue(s, o));
      for (const cat of ['infantry', 'vehicle', 'air'] as const) {
        const lines = lineCount(s, o, cat);
        if (lines > 0) {
          add(o, `lines_${cat}`, lines);
          add(o, `idleLines_${cat}`, Math.max(0, lines - p.queues[cat].length));
        }
      }
      // airPlan's gates (aiAir.ts), recomputed: unscaled difficulty as airPlan reads it
      // Round 9: Hard's skirmish plan (sharpPlan) as airPlan reads it; identical to difficultyFor before round 9.
      const d = sharpPlan(s, o === 0 ? s.autopilotDifficulty : s.difficulty, difficultyFor(s, o === 0 ? s.autopilotDifficulty : s.difficulty, o));
      const foeArmy = s.units.filter((u: any) => u.owner !== o && unitSpecOf(s, u).weapon && !isAir(u)).length;
      const armed = mine.filter((u: any) => unitSpecOf(s, u).weapon && !isAir(u)).length;
      const ready = armed >= Math.max(Math.min(d.waveCap, d.firstWave + mem.wave * d.waveGrowth), foeArmy * 0.9) && !(pacedResearch(s) && outmatched(s, o));
      const oreOk = oreLeft(s) >= 20000;
      const based = countBuildings(s, o, 'factory') > 0 && countBuildings(s, o, 'uplink') > 0 && countBuildings(s, o, 'refinery') >= d.refineries && countBuildings(s, o, 'turret') >= d.turrets;
      const g = gateTally[o];
      g.n = (g.n ?? 0) + 1;
      if (!ready) g.notReady = (g.notReady ?? 0) + 1;
      if (!oreOk) g.lowOre = (g.lowOre ?? 0) + 1;
      if (!based) g.notBased = (g.notBased ?? 0) + 1;
      if (ready && oreOk && based) g.open = (g.open ?? 0) + 1;
      if (!(pacedResearch(s) && outmatched(s, o)) && !(armed >= Math.max(Math.min(d.waveCap, d.firstWave + mem.wave * d.waveGrowth), foeArmy * 0.9))) g.headcount = (g.headcount ?? 0) + 1;
      if (pacedResearch(s) && outmatched(s, o)) g.outm = (g.outm ?? 0) + 1;
      if (VERBOSE && o === 1 && s.tick % 1800 < 300)
        console.log(`  t=${(s.tick / 600).toFixed(1)} s${o} ground=${ground.length} wave=${wave.size} idleHome=${idleHome.length} air=${air.length}(${air.filter((u: any) => u.order.type === 'rearm').length}p) pads=${countBuildings(s, o, 'helipad')} lab=${countBuildings(s, o, 'researchlab')} cr=${p.credits} ore=${oreLeft(s)} ready=${ready} based=${based} turrets=${countBuildings(s, o, 'turret')}/${d.turrets} uplink=${countBuildings(s, o, 'uplink')} q=${p.queues.infantry.length}/${p.queues.vehicle.length}/${p.queues.air.length} wavePhase=${mem.wavePhase}`);
    }
  }
  for (const o of [0, 1]) {
    firstAir[o].push(fa[o]);
    firstLab[o].push(fl[o]);
    add(o, 'strikes', strikes[o]);
    add(o, 'sorties', sorties[o]);
    add(o, 'lifts', lifts[o]);
    add(o, 'waves', s.ai[o].wave);
    add(o, 'airBuilt', airSeen[o].size);
    add(o, 'minutes', s.tick / 600);
    add(o, 'harvested', s.players[o].stats.harvested);
  }
  const ak = (o: number) => Object.entries(airKinds[o]).map(([k, v]) => `${k}:${v}`).join(' ') || '-';
  results.push(`seed ${seed}: ${s.winner === null ? 'unfinished' : `side ${s.winner} won`} at ${(s.tick / 600).toFixed(1)} min (${((Date.now() - t0) / 1000).toFixed(0)}s); air built s0[${ak(0)}] s1[${ak(1)}]; strikes ${strikes[0]}/${strikes[1]} airlifts ${lifts[0]}/${lifts[1]} waves ${s.ai[0].wave}/${s.ai[1].wave}`);
  console.log(results[results.length - 1]);
}

const f = (x: number, d = 1) => x.toFixed(d);
const fmtT = (a: (number | null)[]) => a.map(t => (t === null ? 'never' : f(t / 600))).join(',');
console.log(`\n== side0 ${DIFF0} v side1 ${DIFF}, pace ${PACE}${SIZE ? `, size ${SIZE}` : ''}, ${SEEDS} seeds, per side averages over 30s samples ==`);
for (const o of [0, 1]) {
  const t = tot[o];
  const n = t.n;
  const g = gateTally[o];
  const ws = waveShares[o];
  console.log(`side ${o}: ground ${f(t.ground / n)} | in wave ${f(t.inWave / n)} | any move/attack order ${f(t.ordered / n)} | idle<${IDLE_R} of yard ${f(t.idleHome / n)} (${f((100 * t.idleHome) / Math.max(1, t.ground), 0)}%) | not in wave & <22 of yard ${f(t.notWaveNearHome / n)} (${f((100 * t.notWaveNearHome) / Math.max(1, t.ground), 0)}%)`);
  console.log(`        credits ${f(t.credits / n, 0)} | army value ${f(t.value / n, 0)} | idle lines inf ${f((t.idleLines_infantry ?? 0) / n, 2)}/${f((t.lines_infantry ?? 0) / n, 2)} veh ${f((t.idleLines_vehicle ?? 0) / n, 2)}/${f((t.lines_vehicle ?? 0) / n, 2)} air ${f((t.idleLines_air ?? 0) / n, 2)}/${f((t.lines_air ?? 0) / n, 2)} | upgrades ${f(t.upgrades / n)} lab ${f((100 * t.lab) / n, 0)}%`);
  console.log(`        aircraft ${f(t.air / n, 2)} (parked ${f((100 * t.airParked) / Math.max(1, t.air), 0)}%) | helipads ${f(t.helipads / n, 2)} | built ${f(t.airBuilt / SEEDS, 1)}/battle | strikes ${f(t.strikes / SEEDS, 1)}/battle | support sorties ${f((t.sorties ?? 0) / SEEDS, 1)}/battle | airlifts ${f(t.lifts / SEEDS, 1)} | first aircraft min ${fmtT(firstAir[o])} | first lab ${fmtT(firstLab[o])}`);
  console.log(`        air gates (share of samples): open ${f((100 * (g.open ?? 0)) / g.n, 0)}% | !armyReady ${f((100 * (g.notReady ?? 0)) / g.n, 0)}% (headcount ${f((100 * (g.headcount ?? 0)) / g.n, 0)}%, outmatched ${f((100 * (g.outm ?? 0)) / g.n, 0)}%) | ore<20000 ${f((100 * (g.lowOre ?? 0)) / g.n, 0)}% | !based ${f((100 * (g.notBased ?? 0)) / g.n, 0)}%`);
  console.log(`        gunships parked&full: ${f(t.gReadySamples ?? 0, 0)} samples, of which strike due ${f(t.gReadyDue ?? 0, 0)}, due but no prey with <=1 AA ${f(t.gNoTarget ?? 0, 0)} (no prey at all ${f(t.gNoPrey ?? 0, 0)}) | bombers parked&full ${f(t.bReady ?? 0, 0)} (due ${f(t.bReadyDue ?? 0, 0)})`);
  console.log(`        economy: refineries ${f(t.refineries / n)} haulers ${f(t.haulers / n)} factories ${f(t.factories / n)} defences ${f(t.defences / n)} | harvested ${f(t.harvested / t.minutes, 0)}/min`);
  console.log(`        overdue-wave samples ${f(t.overdue ?? 0, 0)} of ${n}: threat ${f(t.od_threat ?? 0, 0)} holdWave ${f(t.od_holdWave ?? 0, 0)} brace ${f(t.od_brace ?? 0, 0)} siegeHold ${f(t.od_siege ?? 0, 0)} too-few ${f(t.od_small ?? 0, 0)} | plans ${Object.keys(t).filter(k => k.startsWith('plan_')).map(k => k.slice(5) + ':' + t[k]).join(' ')}`);
  console.log(`        waves ${f(t.waves / SEEDS, 1)}/battle over ${f(t.minutes / SEEDS, 1)} min; wave share of ground army at launch: mean ${f((100 * ws.reduce((a, b) => a + b, 0)) / Math.max(1, ws.length), 0)}% median ${f(100 * (ws.slice().sort((a, b) => a - b)[ws.length >> 1] ?? 0), 0)}% (n=${ws.length})`);
}
