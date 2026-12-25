/**
 * What aircraft are worth in a battle (2026-12-25, setup.swiftAir): whole Hard mirrors from the lobby's
 * default setup, the same seeds with swift aircraft off and on, and in each: the side that won, the
 * length, and aircraft's part of the credits built, of the kills and of the losses.
 *   tsx scripts/air-share.ts --seeds 150 --jobs 4
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { processAction } from '../src/sim/actions';
import { DEFAULT_SETUP, GAME_PACES, UNITS, applyPace, isAirKind, type Difficulty, type GamePace } from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';

const args = process.argv.slice(2);
const arg = (n: string, d: string): string => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const SEEDS = Number(arg('seeds', '150'));
const JOBS = Number(arg('jobs', '4'));
const PACE = arg('pace', 'quick') as GamePace;
const DIFF = arg('diff', 'hard') as Difficulty;
const CAP = Number(arg('cap', '60000'));
if (!(PACE in GAME_PACES)) throw new Error(`bad pace "${PACE}"`);

interface Row { swift: boolean; winner: number | null; tick: number; built: number; airBuilt: number; lost: number; airLost: number; kills: number; airKills: number }

function play(seed: string, swift: boolean): Row {
  let s = createInitialState(seed, seed, { seed, createdAt: 0, difficulty: DIFF, autopilot: true, setup: { ...applyPace(DEFAULT_SETUP, PACE), sites: true, swiftAir: swift } });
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

if (args.includes('--worker')) {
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
  console.log(`Aircraft's part: ${DIFF} mirror, ${PACE} pace, ${SEEDS} seeds each way`);
  for (const swift of [false, true]) {
    const rs = rows.filter(r => r.swift === swift);
    const sum = (f: (r: Row) => number) => rs.reduce((a, r) => a + f(r), 0);
    const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
    const t = rs.map(r => r.tick / 600).sort((a, b) => a - b);
    console.log(`  swift ${swift ? 'on ' : 'off'}: ${rs.length} battles, finished ${pct(rs.filter(r => r.winner !== null).length, rs.length)}, side 0 won ${pct(rs.filter(r => r.winner === 0).length, rs.length)}, median ${t[Math.floor(t.length / 2)].toFixed(1)} min | aircraft: ${pct(sum(r => r.airBuilt), sum(r => r.built))} of credits built, ${pct(sum(r => r.airKills), sum(r => r.kills))} of kills, ${pct(sum(r => r.airLost), sum(r => r.lost))} of losses; ${pct(sum(r => r.airLost), sum(r => r.airBuilt))} of aircraft lost; kills per 1,000 credits: air ${((1000 * sum(r => r.airKills)) / sum(r => r.airBuilt)).toFixed(2)}, ground and sea ${((1000 * sum(r => r.kills - r.airKills)) / sum(r => r.built - r.airBuilt)).toFixed(2)}`);
  }
  });
}
