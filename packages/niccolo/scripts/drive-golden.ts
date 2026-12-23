/**
 * Fingerprints of whole Banco games, recorded once and required to stay identical. They are what
 * prove that restructuring the engine (splitting the week into the shared world and each house, for
 * online play: multiplayer-scope.md §4.3) changed nothing a single player can see.
 *
 * Each game is played by scripts/bot.ts, which trades, sails, insures, borrows, lends, places agents
 * (one inside a rival), leases a warehouse and answers events, from a fixed seed. Every ten weeks the
 * whole state is hashed. `--record` writes the fixture (scripts/golden-banco.json); without it, every
 * hash must match. A rule change that is meant to change games re-records deliberately, and says so.
 */
import { createHash } from 'crypto';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createInitialState } from '../src/sim/state';
import type { GameState } from '../src/sim/types';
import { botPlay } from './bot';

const FIXTURE = join(process.cwd(), 'scripts', 'golden-banco.json');
const record = process.argv.includes('--record');
const WEEKS = 80;

// Every game but the last starts with a deep purse, so it lives the whole eighty weeks and reaches
// the later systems; the last starts nearly broke, to cover forced sales and insolvency.
const rich = (s: GameState): GameState => ({ ...s, cash: 3000 });
const games: Record<string, () => GameState> = {
  'campaign from the prologue': () => rich(createInitialState('golden-prologue', 'G', { seed: 101 })),
  'campaign, prologue skipped': () => rich(createInitialState('golden-campaign', 'G', { skipPrologue: true, seed: 102 })),
  'free play, three rivals, target': () => rich(createInitialState('golden-fp3', 'G', { freeplay: true, rivals: 3, freeplayGoal: 'target', seed: 103 })),
  'free play, one rival, survivor': () => rich(createInitialState('golden-fp1', 'G', { freeplay: true, rivals: 1, freeplayGoal: 'survivor', seed: 104 })),
  'free play, short of money': () => ({ ...createInitialState('golden-poor', 'G', { freeplay: true, rivals: 2, seed: 105 }), cash: 40 }),
};

const hash = (s: GameState) => createHash('sha256').update(JSON.stringify(s)).digest('hex').slice(0, 20);

const got: Record<string, string[]> = {};
const reach = { voyages: 0, sales: 0, loans: 0, agents: 0, rivalPlants: 0, voyageLosses: 0, insolvent: 0, weeks: 0 };
for (const [name, fresh] of Object.entries(games)) {
  const marks: string[] = [];
  let prev: GameState | null = null;
  const end = botPlay(fresh(), WEEKS, s => {
    if (s.week % 10 === 0) marks.push(`${s.week}:${hash(s)}`);
    if (prev) {
      reach.voyages += s.vessels.filter(v => v.destination && !prev!.vessels.find(p => p.id === v.id)?.destination).length;
      if (s.lastRivalPlant && s.lastRivalPlant !== prev.lastRivalPlant) reach.rivalPlants++;
      if (s.lastVoyageEvent && s.lastVoyageEvent !== prev.lastVoyageEvent) reach.voyageLosses++;
    }
    prev = s;
  });
  marks.push(`end ${end.week}:${hash(end)}`);
  reach.weeks += end.week;
  reach.loans += (end.obligations ?? []).length;
  reach.agents += end.agents.length;
  reach.insolvent += end.insolvent ? 1 : 0;
  reach.sales += Object.keys(end.knownPrices).length;
  got[name] = marks;
}

console.log('\nGolden games (scripts/golden-banco.json)');
console.log(`  reached: ${reach.weeks} weeks, ${reach.voyages} voyages set out, ${reach.loans} obligations on the books at the end,`
  + ` ${reach.agents} agents, ${reach.rivalPlants} rival plants, ${reach.voyageLosses} voyage losses, ${reach.insolvent} insolvent`);

if (record) {
  writeFileSync(FIXTURE, JSON.stringify(got, null, 2) + '\n');
  console.log(`  recorded ${Object.values(got).reduce((n, m) => n + m.length, 0)} fingerprints`);
  process.exit(0);
}

let pass = 0;
let fail = 0;
const want = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Record<string, string[]>;
for (const [name, marks] of Object.entries(want)) {
  const mine = got[name] ?? [];
  for (let i = 0; i < Math.max(marks.length, mine.length); i++) {
    if (marks[i] === mine[i]) pass++;
    else { fail++; console.log(`  FAIL ${name}: ${marks[i] ?? '(none)'} recorded, ${mine[i] ?? '(none)'} now`); break; }
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
