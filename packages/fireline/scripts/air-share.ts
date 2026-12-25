/**
 * What aircraft are worth in a battle (2026-12-25, setup.swiftAir): whole Hard mirrors from the lobby's
 * default setup, the same seeds with swift aircraft off and on, and in each: the side that won, the
 * length, and aircraft's part of the credits built, of the kills and of the losses.
 *   tsx scripts/air-share.ts --seeds 150 --jobs 4
 *   tsx scripts/air-share.ts --seeds 50 --pace long --cap 90000
 *   tsx scripts/air-share.ts --seeds 24 --grand frontier --diff normal --cap 60000   a Grand War preset
 *   tsx scripts/air-share.ts --raid       massed aircraft against a defended base, no commanders
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { processAction } from '../src/sim/actions';
import { BUILDINGS, DEFAULT_SETUP, GAME_PACES, GRAND_PRESETS, UNITS, applyPace, isAirKind, type Difficulty, type BuildingKind, type GamePace, type GrandPreset, type Owner, type UnitKind } from '../src/sim/rules';
import { setAutopilotAi } from '../src/sim/ai';
import { addBuilding, addUnit, createInitialState } from '../src/sim/state';

const args = process.argv.slice(2);
const arg = (n: string, d: string): string => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const SEEDS = Number(arg('seeds', '150'));
const JOBS = Number(arg('jobs', '4'));
const PACE = arg('pace', 'quick') as GamePace;
const DIFF = arg('diff', 'hard') as Difficulty;
const GRAND = arg('grand', '') as GrandPreset | '';
const CAP = Number(arg('cap', '60000'));
if (!(PACE in GAME_PACES)) throw new Error(`bad pace "${PACE}"`);

interface Row { swift: boolean; winner: number | null; tick: number; built: number; airBuilt: number; lost: number; airLost: number; kills: number; airKills: number }

function play(seed: string, swift: boolean): Row {
  let s = createInitialState(seed, seed, { seed, createdAt: 0, difficulty: DIFF, autopilot: true, setup: GRAND ? { ...GRAND_PRESETS[GRAND], swiftAir: swift } : { ...applyPace(DEFAULT_SETUP, PACE), sites: true, swiftAir: swift } });
  s.autopilotDifficulty = DIFF;
  const r: Row = { swift, winner: null, tick: 0, built: 0, airBuilt: 0, lost: 0, airLost: 0, kills: 0, airKills: 0 };
  const seen = new Map<number, { air: boolean; cost: number; kills: number }>();
  while (s.winner === null && s.tick < CAP) {
    s = processAction(s, { type: 'tick', n: 20 });
    const alive = new Set<number>();
    for (const u of s.units) {
      if (UNITS[u.kind].powerOnly) continue;
      alive.add(u.id);
      const kills = u.kills ?? 0;
      const e = seen.get(u.id);
      if (e) e.kills = kills;
      else {
        const air = isAirKind(u.kind);
        const cost = UNITS[u.kind].cost;
        seen.set(u.id, { air, cost, kills });
        r.built += cost;
        if (air) r.airBuilt += cost;
      }
    }
    for (const [id, e] of seen) {
      if (alive.has(id)) continue;
      r.lost += e.cost;
      if (e.air) r.airLost += e.cost;
      r.kills += e.kills;
      if (e.air) r.airKills += e.kills;
      seen.delete(id);
    }
  }
  for (const e of seen.values()) {
    r.kills += e.kills;
    if (e.air) r.airKills += e.kills;
  }
  r.winner = s.winner;
  r.tick = s.tick;
  return r;
}

/** A wave of one kind sent once at a base ringed by anti-air: what each side loses, in credits, over 24 raids. */
function raid(kind: UnitKind, count: number, guns: BuildingKind, gunCount: number, swiftAir: boolean): string {
  let lost = 0;
  let dealt = 0;
  for (let i = 0; i < 24; i++) {
    let s = createInitialState(`raid-${i}`, 'raid', { seed: `raid-${i}`, createdAt: 0, difficulty: 'normal', setup: { ...DEFAULT_SETUP, map: 'plains', characters: false, events: false, swiftAir } });
    s.units = [];
    s.buildings = s.buildings.filter(b => b.owner === 0);
    const base = [addBuilding(s, 1, 'refinery', 40, 28), addBuilding(s, 1, 'barracks', 40, 34), addBuilding(s, 1, 'factory', 44, 30)];
    for (let k = 0; k < 12; k++) addBuilding(s, 1, 'power', 50 + 3 * (k % 4), 24 + 4 * Math.floor(k / 4));
    for (let k = 0; k < gunCount; k++) addBuilding(s, 1, guns, 37, 24 + k * 3);
    const ids = Array.from({ length: count }, (_, k) => addUnit(s, 0, kind, 6 + (k % 3) * 1.5, 24 + Math.floor(k / 3) * 2 + i * 0.3).id);
    const hp = new Map(s.buildings.filter(b => b.owner === 1).map(b => [b.id, b.hp]));
    s = processAction(s, { type: 'attack', ids, target: base[i % 3].id } as never);
    for (let t = 0; t < 1500; t += 100) s = processAction(s, { type: 'tick', n: 100 });
    lost += (count - s.units.filter(u => ids.includes(u.id) && u.hp > 0).length) * UNITS[kind].cost;
    for (const [id, was] of hp) {
      const b = s.buildings.find(x => x.id === id);
      const k = b?.kind;
      dealt += was - (b && k ? b.hp : 0);
    }
  }
  return `${kind} x${count} against ${gunCount} ${BUILDINGS[guns].name}s, swift ${swiftAir ? 'on ' : 'off'}: ${Math.round(lost / 24)} credits of aircraft lost, ${Math.round(dealt / 24)} structure health destroyed a raid`;
}

if (args.includes('--raid')) {
  for (const o of [0, 1] as Owner[]) setAutopilotAi(() => {}, o);
  const guns = (arg('guns', 'flakcannon') as BuildingKind);
  for (const kind of ['gunship', 'bomber', 'strikefighter', 'heavybomber'] as UnitKind[])
    for (const n of [2, 5]) for (const on of [false, true]) console.log(raid(kind, 8, guns, n, on));
} else if (args.includes('--worker')) {
  const k = Number(arg('worker', '0'));
  for (let i = k + 1; i <= SEEDS; i += JOBS) for (const swift of [false, true]) process.send!(play(`air-${i}`, swift));
  process.disconnect();
} else {
  const rows: Row[] = [];
  void Promise.all(
    Array.from({ length: JOBS }, (_, k) => new Promise<void>((res, rej) => {
      const c = fork(fileURLToPath(import.meta.url), [...args, '--worker', String(k)], { execArgv: process.execArgv });
      c.on('message', m => rows.push(m as Row));
      c.on('exit', code => (code ? rej(new Error(`worker ${k} failed`)) : res()));
    })),
  ).then(() => {
  console.log(`Aircraft's part: ${DIFF} mirror, ${GRAND ? `Grand War ${GRAND}` : `${PACE} pace`}, ${SEEDS} seeds each way`);
  for (const swift of [false, true]) {
    const rs = rows.filter(r => r.swift === swift);
    const sum = (f: (r: Row) => number) => rs.reduce((a, r) => a + f(r), 0);
    const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
    const t = rs.map(r => r.tick / 600).sort((a, b) => a - b);
    console.log(`  swift ${swift ? 'on ' : 'off'}: ${rs.length} battles, finished ${pct(rs.filter(r => r.winner !== null).length, rs.length)}, side 0 won ${pct(rs.filter(r => r.winner === 0).length, rs.length)}, median ${t[Math.floor(t.length / 2)].toFixed(1)} min | aircraft: ${pct(sum(r => r.airBuilt), sum(r => r.built))} of credits built, ${pct(sum(r => r.airKills), sum(r => r.kills))} of kills, ${pct(sum(r => r.airLost), sum(r => r.lost))} of losses; ${pct(sum(r => r.airLost), sum(r => r.airBuilt))} of aircraft lost; kills per 1,000 credits: air ${((1000 * sum(r => r.airKills)) / sum(r => r.airBuilt)).toFixed(2)}, ground and sea ${((1000 * sum(r => r.kills - r.airKills)) / sum(r => r.built - r.airBuilt)).toFixed(2)}`);
  }
  });
}
