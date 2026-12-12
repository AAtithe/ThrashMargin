/**
 * Round 12's naval probe (fireline-round12-naval.md sections 1.3 and 4): computer-against-computer
 * battles on the Coast map at a pace, both sides at one difficulty, measuring what the commander does
 * with its navy:
 *
 *  - when each side's first Naval Yard stands, and how many sides build one;
 *  - ships built by kind, their share of all unit spending, kills per ship built (structures count);
 *  - what the fleet is doing every 5 game seconds: engaged, sailing (any order), idle by its yard,
 *    idle away from it; the Battleship firing; Submarines engaged;
 *  - landings: Landing Craft that sailed with troops aboard, troops set down on a beach;
 *  - ships lost, and how (torpedo, other ship, land or air);
 *  - the navy's share of army value at each sample;
 *  - with Naval Command on (`--naval-command`), every Naval Command kind built.
 *
 * Each battle steps the simulation one tick at a time (step, in place).
 *
 *   npx tsx scripts/naval-probe.ts --pace standard --seeds 4 [--size large] [--diff hard] [--jobs 4] [--minutes 45] [--naval-command]
 */
import { spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildingCentre, dist } from '../src/sim/grid';
import { isShip } from '../src/sim/naval';
import * as R from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';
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
const MAP = arg('--map', 'coast');
const NAVAL_COMMAND = args.includes('--naval-command');
const MINUTES = Number(arg('--minutes', PACE === 'quick' || PACE === 'standard' ? '45' : '70'));
const JOBS = Math.max(1, Number(arg('--jobs', String(Math.min(4, cpus().length)))));

type Acc = Record<string, number>;
/** Naval Command's kinds (round 12, section 2), read only with --naval-command. */
const NC_KINDS = ['frigate', 'cruiser', 'minesweeper'];

function battle(seed: number): { seed: number; result: string; side: Acc[] } {
  const name = `nprobe-${seed}`;
  let setup: R.SkirmishSetup = R.applyPace({ ...R.DEFAULT_SETUP, map: MAP as R.SkirmishSetup['map'] }, PACE);
  if (SIZE) setup = { ...setup, size: SIZE as R.SkirmishSetup['size'] };
  setup = { ...setup, ...({ navalCommand: NAVAL_COMMAND } as Partial<R.SkirmishSetup>) };
  const s: GameState = createInitialState(name, name, { seed: name, difficulty: DIFF, createdAt: 0, autopilot: true, setup });
  s.autopilotDifficulty = DIFF;
  const side: Acc[] = [{}, {}];
  const add = (o: number, k: string, v = 1) => (side[o][k] = (side[o][k] ?? 0) + v);
  const seen = new Set<number>();
  const seenMines = new Set<number>();
  const shipKills = new Map<number, { o: number; kind: string; kills: number }>();
  const firstYard: (number | null)[] = [null, null];
  const sailedLoaded = new Set<number>();
  const lastCarried = new Map<number, number>();
  const lastHp = new Map<number, { o: number; kind: string }>();
  const end = MINUTES * 600;
  while (s.winner === null && s.tick < end) {
    step(s);
    if (s.tick % 10 === 0) {
      // Naval Command: sea mines laid, Shore bombardments called (a power just put on its cooldown).
      for (const m of s.seaMines ?? []) if (m.owner <= 1 && !seenMines.has(m.id)) (seenMines.add(m.id), add(m.owner, 'seaMinesLaid'));
      for (const o of [0, 1]) if ((s.powers?.[o]?.bombard ?? 0) > R.POWERS.bombard.cooldown - 10) add(o, 'bombards');
      for (const u of s.units) {
        if (seen.has(u.id) || u.owner > 1) continue;
        seen.add(u.id);
        const cost = R.UNITS[u.kind].cost;
        if (u.kind !== 'hauler') add(u.owner, 'unitSpend', cost);
        if (isShip(u)) {
          add(u.owner, 'navalSpend', cost);
          add(u.owner, `built_${u.kind}`);
        }
      }
      for (const b of s.buildings) {
        if (b.owner > 1 || b.hp <= 0) continue;
        if (b.kind === 'shipyard' && firstYard[b.owner] === null) firstYard[b.owner] = s.tick;
        if (b.kind === 'drydock') side[b.owner].built_drydock = 1;
        if (b.kind === 'coastalgun') side[b.owner].built_coastalgun = Math.max(side[b.owner].built_coastalgun ?? 0, s.buildings.filter(c => c.owner === b.owner && c.kind === 'coastalgun' && c.hp > 0).length);
      }
      // Ships: kills so far, and the losses since the last look.
      const alive = new Set<number>();
      for (const u of s.units) {
        if (!isShip(u) || u.owner > 1) continue;
        alive.add(u.id);
        shipKills.set(u.id, { o: u.owner, kind: u.kind, kills: u.kills });
        lastHp.set(u.id, { o: u.owner, kind: u.kind });
        // Landings: a craft carrying troops, then carrying none.
        const n = u.carried?.length ?? 0;
        if (n > 0 && u.order.type === 'move') sailedLoaded.add(u.id);
        const was = lastCarried.get(u.id) ?? 0;
        if (n < was && dist(u.x, u.y, ...home(s, u.owner)) > 12) add(u.owner, 'setDown', was - n);
        lastCarried.set(u.id, n);
      }
      for (const [id, h] of lastHp) {
        if (alive.has(id)) continue;
        lastHp.delete(id);
        add(h.o, 'shipsLost');
        add(h.o, `lost_${h.kind}`);
      }
    }
    if (s.tick % 50 !== 0) continue;
    for (const o of [0, 1]) {
      const mine = s.units.filter(u => u.owner === o);
      const yards = s.buildings.filter(b => b.owner === o && b.kind === 'shipyard' && b.hp > 0).map(buildingCentre);
      let army = 0;
      let navy = 0;
      for (const u of mine) {
        const spec = unitSpecOf(s, u);
        if (u.kind === 'hauler' || !spec.weapon) {
          if (!isShip(u)) continue;
        }
        const v = spec.cost * (u.hp / (u.maxHp ?? spec.hp));
        army += v;
        if (!isShip(u)) continue;
        navy += v;
        if (!spec.weapon) continue;
        add(o, 'shipSamples');
        const atYard = yards.some(c => dist(u.x, u.y, c.x, c.y) < 6);
        if (u.engage) add(o, 'shipEngaged');
        else if (u.order.type !== 'idle') add(o, 'shipSailing');
        else if (atYard) add(o, 'shipIdleYard');
        else add(o, 'shipIdleAway');
        if (u.kind === 'battleship') {
          add(o, 'bsSamples');
          if (u.engage) add(o, 'bsFiring');
        }
        if (u.kind === 'submarine') {
          add(o, 'subSamples');
          if (u.engage) add(o, 'subEngaged');
        }
      }
      add(o, 'armySamples');
      add(o, 'armyValue', army);
      add(o, 'navyValue', navy);
    }
  }
  for (const o of [0, 1]) add(o, 'ncMarks', (s.players[o].upgrades ?? []).filter(id => ['drydocks', 'navalstrike', 'wolfpacks', 'gunnery'].includes(id)).length);

  for (const [, h] of shipKills) {
    add(h.o, `kills_${h.kind}`, h.kills);
    add(h.o, 'shipKills', h.kills);
  }
  for (const o of [0, 1]) {
    add(o, 'battles');
    add(o, 'minutes', s.tick / 600);
    add(o, 'killed', s.players[o].stats.killed);
    if (firstYard[o] !== null) {
      add(o, 'yards');
      add(o, 'yardMinute', firstYard[o]! / 600);
    }
  }
  for (const id of sailedLoaded) {
    const h = shipKills.get(id);
    if (h) add(h.o, 'landingSorties');
  }
  const result = `${s.winner === null ? 'unfinished' : `side ${s.winner} won`} at ${(s.tick / 600).toFixed(1)} min`;
  return { seed, result, side };
}

function home(s: GameState, o: number): [number, number] {
  const y = s.buildings.find(b => b.owner === o && b.kind === 'yard' && b.hp > 0) ?? s.buildings.find(b => b.owner === o && b.hp > 0);
  if (!y) return [-1e9, -1e9];
  const c = buildingCentre(y);
  return [c.x, c.y];
}

const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a');

function report(rows: { seed: number; result: string; side: Acc[] }[]): void {
  const t: Acc = {};
  for (const r of rows) for (const a of r.side) for (const [k, v] of Object.entries(a)) t[k] = (t[k] ?? 0) + v;
  for (const r of rows) console.log(`seed ${r.seed}: ${r.result}`);
  const n = rows.length;
  console.log(`\n== naval probe: ${DIFF} v ${DIFF}, map ${MAP}, pace ${PACE}${SIZE ? `, size ${SIZE}` : ''}${NAVAL_COMMAND ? ', Naval Command' : ''}, ${n} battles (${(t.minutes / 2 / n).toFixed(1)} min avg), both sides pooled ==`);
  console.log(`Naval Yards: ${t.yards ?? 0} of ${2 * n} sides, first standing at ${((t.yardMinute ?? 0) / (t.yards || 1)).toFixed(1)} min on average`);
  console.log(`Naval spend: ${pct(t.navalSpend ?? 0, t.unitSpend ?? 0)} of unit spending (haulers left out)`);
  const kinds = ['gunboat', 'destroyer', 'submarine', 'battleship', 'landingcraft', ...NC_KINDS];
  console.log('Kind          built  lost  kills  kills/built');
  for (const k of kinds) {
    const b = t[`built_${k}`] ?? 0;
    if (!b && !(NC_KINDS.includes(k) && NAVAL_COMMAND)) continue;
    console.log(`${k.padEnd(13)} ${String(b).padStart(5)} ${String(t[`lost_${k}`] ?? 0).padStart(5)} ${String(t[`kills_${k}`] ?? 0).padStart(6)}  ${b ? ((t[`kills_${k}`] ?? 0) / b).toFixed(2) : '-'}`);
  }
  console.log(`Ship kills ${t.shipKills ?? 0} of all kills ${t.killed ?? 0} (${pct(t.shipKills ?? 0, t.killed ?? 0)})`);
  const ss = t.shipSamples ?? 0;
  console.log(`Warships per sample: engaged ${pct(t.shipEngaged ?? 0, ss)}, sailing ${pct(t.shipSailing ?? 0, ss)}, idle by the yard ${pct(t.shipIdleYard ?? 0, ss)}, idle elsewhere ${pct(t.shipIdleAway ?? 0, ss)} (${ss} samples)`);
  console.log(`Battleship firing ${pct(t.bsFiring ?? 0, t.bsSamples ?? 0)} of ${t.bsSamples ?? 0}; Submarines engaged ${pct(t.subEngaged ?? 0, t.subSamples ?? 0)} of ${t.subSamples ?? 0}`);
  console.log(`Landings: ${t.landingSorties ?? 0} craft sailed loaded, ${t.setDown ?? 0} troops set down away from home`);
  console.log(`Navy share of army value (mean over samples): ${pct(t.navyValue ?? 0, t.armyValue ?? 0)}`);
  if (NAVAL_COMMAND) console.log(`Naval Command kinds: ${NC_KINDS.map(k => `${k} ${t[`built_${k}`] ?? 0}`).join(', ')}, sides with a Dry Dock ${t.built_drydock ?? 0}, Coastal Guns (most standing, summed) ${t.built_coastalgun ?? 0}, sea mines laid ${t.seaMinesLaid ?? 0}, Shore bombardments ${t.bombards ?? 0}, line marks ${t.ncMarks ?? 0}`);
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
        rows.push(JSON.parse(out.trim().split('\n').pop()!));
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
