/**
 * The Island and Expanse maps' probe (fireline-maps-island-expanse.md): computer-against-computer
 * battles on one of them, both sides at one difficulty, reporting how each ended (conquest, the
 * Arsenal's hold, unfinished), when the Arsenal was first taken and how often it changed hands,
 * Destroyers it launched, and aircraft built and their kills. Steps the simulation one tick at a time.
 *
 *   npx tsx scripts/map-probe.ts --map island --seeds 8 [--pace standard] [--size large] [--diff hard] [--minutes 45] [--jobs 4]
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as R from '../src/sim/rules';
import { arsenalOf } from '../src/sim/sites';
import { createInitialState } from '../src/sim/state';
import { step } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';

const args = process.argv.slice(2);
const arg = (n: string, d: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const PACE = arg('--pace', 'standard') as R.GamePace;
const SEEDS = Number(arg('--seeds', '8'));
const FIRST = Number(arg('--first', '1'));
const DIFF = arg('--diff', 'hard') as R.Difficulty;
const SIZE = arg('--size', '');
const MAP = arg('--map', 'island');
const MINUTES = Number(arg('--minutes', '45'));
const JOBS = Math.max(1, Number(arg('--jobs', String(Math.min(4, cpus().length)))));

type Out = { seed: number; winner: number | null; holder: number | null; landings: number[]; ferried: number[]; trips: number[]; lost: number[]; yards: (number | null)[]; how: string; minutes: number; firstTaken: number | null; changes: number; ships: number; air: number[]; airKills: number[] };

function battle(seed: number): Out {
  const name = `mprobe-${seed}`;
  let setup: R.SkirmishSetup = R.applyPace({ ...R.DEFAULT_SETUP, map: MAP as R.SkirmishSetup['map'] }, PACE);
  if (SIZE) setup = { ...setup, size: SIZE as R.SkirmishSetup['size'] };
  const s: GameState = createInitialState(name, name, { seed: name, difficulty: DIFF, createdAt: 0, autopilot: true, setup });
  s.autopilotDifficulty = DIFF;
  let firstTaken: number | null = null;
  let changes = 0;
  let holder: number | null = null;
  const seen = new Set<number>();
  const air = [0, 0];
  const airKills = [0, 0];
  const airIds = new Map<number, { o: number; kills: number }>();
  let ships = 0;
  const landings = [0, 0];
  const yards: (number | null)[] = [null, null];
  const lastLift: (number | null)[] = [null, null];
  // Round two (aiFerry.ts): troops set down across, trips flown, and units lost, per side.
  const ferried = [0, 0];
  const trips = [0, 0];
  const across = [new Set<number>(), new Set<number>()];
  const tripSeen = [new Set<string>(), new Set<string>()];
  const end = MINUTES * 600;
  while (s.winner === null && s.tick < end) {
    step(s);
    const a = arsenalOf(s);
    if (a && a.owner !== holder) {
      if (a.owner !== null && firstTaken === null) firstTaken = s.tick;
      if (a.owner !== null) changes++;
      holder = a.owner;
    }
    for (const o of [0, 1]) {
      const l = s.ai[o].landing;
      if (l && l.craft !== lastLift[o]) landings[o]++;
      lastLift[o] = l ? l.craft : null;
      for (const id of s.ai[o].landed ?? []) if (!across[o].has(id)) (across[o].add(id), ferried[o]++);
      for (const t of s.ai[o].ferries ?? []) {
        const key = `${t.craft}/${t.since}`;
        if (t.phase === 'go' && !tripSeen[o].has(key)) (tripSeen[o].add(key), trips[o]++);
      }
      if (yards[o] === null && s.buildings.some(b => b.owner === o && b.kind === 'shipyard' && b.hp > 0)) yards[o] = Math.round(s.tick / 60) / 10;
    }
    if (s.tick % 10 === 0)
      for (const u of s.units) {
        if (R.UNITS[u.kind].category === 'air') {
          if (!seen.has(u.id)) (seen.add(u.id), u.owner <= 1 && air[u.owner]++);
          airIds.set(u.id, { o: u.owner, kills: u.kills ?? 0 });
        }
        if (u.fromArsenal && !seen.has(u.id)) (seen.add(u.id), ships++);
      }
  }
  for (const v of airIds.values()) if (v.o <= 1) airKills[v.o] += v.kills;
  const log = s.log.map(l => l.text).join(' ');
  const how = s.winner === null ? 'unfinished' : /Arsenal/.test(log) && /(Victory|Defeat)\. (The Arsenal|The enemy has held)/.test(log) ? 'arsenal' : 'conquest';
  const lost = [0, 1].map(o => s.players[o].stats.lost ?? 0);
  return { seed, winner: s.winner, holder, landings, ferried, trips, lost, yards, how, minutes: Math.round(s.tick / 60) / 10, firstTaken: firstTaken === null ? null : Math.round(firstTaken / 60) / 10, changes, ships, air, airKills };
}

if (process.argv.includes('--child')) {
  process.stdout.write(JSON.stringify(battle(Number(arg('--seed', '1')))) + '\n');
} else void main();

async function main(): Promise<void> {
  const self = fileURLToPath(import.meta.url);
  const seeds = Array.from({ length: SEEDS }, (_, i) => FIRST + i);
  const results: Out[] = [];
  let next = 0;
  await new Promise<void>(done => {
    let running = 0;
    const launch = () => {
      if (next >= seeds.length && running === 0) return done();
      while (running < JOBS && next < seeds.length) {
        const seed = seeds[next++];
        running++;
        const child = spawn(process.execPath, ['--import', 'tsx', self, ...args, '--child', '--seed', String(seed)], { stdio: ['ignore', 'pipe', 'inherit'] });
        let out = '';
        child.stdout.on('data', d => (out += d));
        child.on('close', () => {
          running--;
          results.push(JSON.parse(out.trim().split('\n').pop()!));
          launch();
        });
      }
    };
    launch();
  });
  results.sort((a, b) => a.seed - b.seed);
  for (const r of results) console.log(JSON.stringify(r));
  const count = (h: string) => results.filter(r => r.how === h).length;
  console.log(`${MAP} ${SIZE || 'standard'} ${PACE} ${DIFF}: conquest ${count('conquest')}, arsenal ${count('arsenal')}, unfinished ${count('unfinished')}; Arsenal taken in ${results.filter(r => r.firstTaken !== null).length} of ${results.length}`);
}
