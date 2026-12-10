/**
 * The House of Niccolò's balance ladder. Plays whole games, 1460 to 1484 or bankruptcy, for each
 * scripted player and difficulty over many seeds, and reports how each strategy fares: win and
 * bankruptcy rates, the year each chapter falls (quartiles), the final net worth against each rival,
 * and which objectives hold each chapter up.
 *
 * Only the reducer is used (processAction); the simulation reads no clock. Wall time is measured
 * here, outside it. Games run in child processes across the machine's cores.
 *
 * Usage:
 *   npm run ladder:house                              all three players on Factor, 150 seeds each
 *   npm run ladder:house -- --bot banker,captain --difficulty apprentice,factor,banker --seeds 150
 *   npm run ladder:house -- --quick                   12 seeds, every player, Factor
 *   npm run ladder:house -- --mode story              the same players in Story (scripts/bot-modes.ts)
 *   npm run ladder:house -- --mode free --goal 500000 free play, to a net worth (or --goal richest)
 *   flags: --seeds N, --bot default|banker|captain (comma list or all), --difficulty (comma list or
 *          all), --mode classic|story|free (comma list or all; default classic), --goal richest|N
 *          (free play only; default richest), --quick, --jobs N (processes; default the core count),
 *          --prefix P (seed names), --json FILE (write every game's record)
 *
 * Win-rate comparisons need 150 or more seeds (CLAUDE.md): at 20 the noise is about ten points.
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { processAction } from '../src/sim/actions';
import { OBJECTIVES, objectives } from '../src/sim/chapters';
import { GOAL_TARGETS, MODES, cleanGoal, placeOf } from '../src/sim/modes';
import { CHAPTERS, END_DAY } from '../src/sim/content';
import { createInitialState } from '../src/sim/state';
import type { Difficulty, FreeGoal, GameMode, GameState, HouseId } from '../src/sim/types';
import { netWorth } from '../src/sim/world';
import { botTurn, type BotLog } from './bot';
import { bankerBot } from './bot-banker';
import { captainBot } from './bot-captain';
import { forMode } from './bot-modes';

type BotName = 'default' | 'banker' | 'captain';
const BOTS: Record<BotName, (s: GameState, log: BotLog) => GameState> = {
  default: botTurn,
  banker: bankerBot,
  captain: captainBot,
};
const BOT_NAMES = Object.keys(BOTS) as BotName[];
const DIFFS: Difficulty[] = ['apprentice', 'factor', 'banker'];
const RIVALS: Exclude<HouseId, 'player'>[] = ['stpol', 'doria', 'vatachino', 'medici'];
/** The bot gives its orders every ten days, as in scripts/drive.ts. */
const TURN_DAYS = 10;

interface Job {
  bot: BotName;
  difficulty: Difficulty;
  mode: GameMode;
  /** Free play's goal; null in the chapter modes. */
  goal: FreeGoal | null;
  seed: string;
}

interface GameRecord extends Job {
  won: boolean;
  endReason: 'time' | 'bankrupt' | null;
  endDay: number;
  /** Chapter index reached (8 when all are won). */
  reached: number;
  /** Day each chapter was completed, by index; null if not. */
  doneDay: (number | null)[];
  /**
   * Per chapter, the objectives still unmet at the last look before it was completed (or at the end
   * of the game, for the chapter it stalled in): what held it up. null when the chapter was opened
   * and finished inside one turn, so never seen.
   */
  bottleneck: (number[] | null)[];
  worth: Record<HouseId, number>;
  /** The player's place among the five houses at the end, 1 to 5. */
  place: number;
  /**
   * Free play: the first day (at the end of a turn) the house was worth each of the lobby's targets
   * (GOAL_TARGETS), or null. A target goal changes nothing before it is met, so a game played to the
   * richest goal tells how often each target would have been met and when, to within a turn.
   */
  crossDay: (number | null)[];
  ms: number;
}

function playOne(job: Job): GameRecord {
  const t0 = Date.now();
  const bot = forMode(job.mode, BOTS[job.bot]);
  let s = createInitialState('ladder', 'Claes', { seed: job.seed, createdAt: 0, difficulty: job.difficulty, mode: job.mode, goal: job.goal });
  const log: BotLog = { tried: 0, accepted: 0 };
  const n = CHAPTERS.length;
  const doneDay: (number | null)[] = Array(n).fill(null);
  const bottleneck: (number[] | null)[] = Array(n).fill(null);
  let unmet: number[] | null = null;
  let seen = s.chapter.index;
  const look = () => {
    const idx = s.chapter.index;
    if (s.chapter.won) {
      for (let k = seen; k < n; k++) if (doneDay[k] === null) { doneDay[k] = s.chapter.wonDay ?? s.day; bottleneck[k] = k === seen ? unmet : null; }
      seen = n;
      return;
    }
    if (idx !== seen) {
      for (let k = seen; k < idx; k++) { doneDay[k] = s.day; bottleneck[k] = k === seen ? unmet : null; }
      seen = idx;
    }
    unmet = objectives(s).map((o, i) => (o.have >= o.need ? -1 : i)).filter(i => i >= 0);
  };
  const crossDay: (number | null)[] = GOAL_TARGETS.map(() => null);
  look();
  while (s.status === 'active') {
    s = bot(s, log);
    if (s.chapter.pendingCard !== null) s = processAction(s, { type: 'READ_CHAPTER' });
    s = processAction(s, { type: 'ADVANCE', days: TURN_DAYS });
    look();
    if (job.mode === 'free' && crossDay.some(d => d === null)) {
      const w = netWorth(s, 'player');
      GOAL_TARGETS.forEach((g, i) => { if (crossDay[i] === null && w >= g) crossDay[i] = s.day; });
    }
  }
  if (!s.chapter.won && seen < n) bottleneck[seen] = unmet;
  const worth = { player: netWorth(s, 'player') } as Record<HouseId, number>;
  for (const r of RIVALS) worth[r] = netWorth(s, r);
  return {
    ...job, won: s.chapter.won, endReason: s.endReason, endDay: s.day, reached: s.chapter.won ? n : s.chapter.index,
    doneDay, bottleneck, worth, place: placeOf(s), crossDay, ms: Date.now() - t0,
  };
}

// ---------------------------------------------------------------------------------------------
// Worker side: run jobs sent by the parent.

if (process.argv.includes('--worker')) {
  process.on('message', (msg: Job | 'done') => {
    if (msg === 'done') process.exit(0);
    process.send!(playOne(msg));
  });
} else {
  void main();
}

// ---------------------------------------------------------------------------------------------
// Parent side.

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function list<T extends string>(raw: string | undefined, all: T[], dflt: T[]): T[] {
  if (!raw) return dflt;
  if (raw === 'all') return all;
  const out = raw.split(',').map(x => x.trim()) as T[];
  for (const x of out) if (!all.includes(x)) throw new Error(`unknown: ${x} (one of ${all.join(', ')})`);
  return out;
}

async function main(): Promise<void> {
  const quick = process.argv.includes('--quick');
  const seeds = Number(arg('--seeds') ?? (quick ? 12 : 150));
  const bots = list(arg('--bot'), BOT_NAMES, BOT_NAMES);
  const diffs = list(arg('--difficulty'), DIFFS, ['factor']);
  const modes = list(arg('--mode'), MODES, ['classic']);
  const rawGoal = arg('--goal');
  const goal = cleanGoal('free', rawGoal && rawGoal !== 'richest' ? { kind: 'target', worth: Number(rawGoal) } : { kind: 'richest' });
  if (rawGoal && rawGoal !== 'richest' && goal?.kind !== 'target') throw new Error(`--goal: richest or a net worth (got ${rawGoal})`);
  const prefix = arg('--prefix') ?? 'ladder';
  const jobsN = Math.max(1, Number(arg('--jobs') ?? availableParallelism()));
  const jsonOut = arg('--json');

  const jobs: Job[] = [];
  for (let i = 1; i <= seeds; i++) for (const bot of bots) for (const difficulty of diffs) for (const mode of modes) {
    jobs.push({ bot, difficulty, mode, goal: mode === 'free' ? goal : null, seed: `${prefix}-${i}` });
  }
  console.log(`House of Niccolò ladder: ${bots.join(', ')} on ${diffs.join(', ')}, ${modes.join(', ')}${modes.includes('free') ? ` (free play goal: ${goal?.kind === 'target' ? goal.worth : 'richest'})` : ''}, ${seeds} seeds each (${jobs.length} games, ${Math.min(jobsN, jobs.length)} processes)`);

  const t0 = Date.now();
  const results: GameRecord[] = [];
  const self = fileURLToPath(import.meta.url);
  let nextJob = 0;
  let lastReport = 0;
  await Promise.all(Array.from({ length: Math.min(jobsN, jobs.length) }, () => new Promise<void>((resolve, reject) => {
    const child = fork(self, ['--worker'], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    const feed = () => {
      if (nextJob < jobs.length) child.send(jobs[nextJob++]);
      else child.send('done');
    };
    child.on('message', (r: GameRecord) => {
      results.push(r);
      const now = Date.now();
      if (now - lastReport > 15000) {
        lastReport = now;
        const rate = results.length / ((now - t0) / 1000);
        console.log(`  ${results.length}/${jobs.length} games, ${Math.round((jobs.length - results.length) / rate)} s to go`);
      }
      feed();
    });
    child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`worker exited ${code}`))));
    feed();
  })));
  const wall = (Date.now() - t0) / 1000;

  for (const bot of bots) for (const d of diffs) for (const m of modes) {
    const rs = results.filter(r => r.bot === bot && r.difficulty === d && r.mode === m);
    if (m === 'free') reportFree(rs, bot, d);
    else report(rs, m === 'classic' ? bot : `${bot} (${m})`, d, m);
  }
  const cpu = results.reduce((n, r) => n + r.ms, 0) / 1000;
  console.log(`\n${results.length} games in ${wall.toFixed(0)} s wall, ${cpu.toFixed(0)} s of play (${(cpu / results.length).toFixed(1)} s a game)`);
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify(results));
}

// ---------------------------------------------------------------------------------------------
// The report.

const yearAt = (day: number) => 1460 + day / 365;
const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '-');
function quantile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const a = [...xs].sort((x, y) => x - y);
  const pos = (a.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}
const yr = (x: number) => (Number.isNaN(x) ? '   -  ' : x.toFixed(1));
const k = (x: number) => (Number.isNaN(x) ? '-' : x >= 1e6 ? `${(x / 1e6).toFixed(2)}M` : `${Math.round(x / 1000)}k`);
const pad = (x: string, n: number) => x.padEnd(n);
const lpad = (x: string, n: number) => x.padStart(n);

/** Short names for the objectives, for the table. */
const SHORT: string[][] = [
  ['dyeworks 2', 'cloth 80', 'condotta', 'worth 6k'],
  ['Trebizond', 'silk Italy', 'Florence', 'worth 14k'],
  ['Cyprus condotta', 'Kouklia', 'sugar 200', 'worth 26k'],
  ['Timbuktu', 'gold 60', 'a bank', 'worth 42k'],
  ['Edin+Alex', '4 missions', 'loan repaid', 'worth 100k'],
  ['fish/furs 250', 'rout/sabotage', 'standing 60', 'worth 220k'],
  ['3 condotte', '3 workshops', 'strength 400', 'worth 380k'],
  ['5 banks', 'standing 80', 'out-worth 3', 'worth 650k'],
];
/** Story's differ in the first two chapters (src/sim/chapters.ts STORY_OBJECTIVES). */
const SHORT_STORY: string[][] = [['dyeworks 2', 'cloth 80', 'route once', 'worth 6k'], ['Trebizond', 'silk Italy', 'Florence works', 'worth 14k'], ...SHORT.slice(2)];
void OBJECTIVES;

function report(rs: GameRecord[], bot: string, diff: string, mode: GameMode = 'classic'): void {
  if (!rs.length) return;
  const short = mode === 'story' ? SHORT_STORY : SHORT;
  const n = rs.length;
  const won = rs.filter(r => r.won).length;
  const bankrupt = rs.filter(r => r.endReason === 'bankrupt');
  const winYears = rs.filter(r => r.won).map(r => yearAt(r.doneDay[CHAPTERS.length - 1]!));
  console.log(`\n=== ${bot} on ${diff}: ${n} games ===`);
  console.log(`won ${pct(won, n)}   bankrupt ${pct(bankrupt.length, n)}${bankrupt.length ? ` (median ${yr(quantile(bankrupt.map(r => yearAt(r.endDay)), 0.5))})` : ''}   ` +
    `all eight won by: q1 ${yr(quantile(winYears, 0.25))}  median ${yr(quantile(winYears, 0.5))}  q3 ${yr(quantile(winYears, 0.75))}`);
  console.log(`${pad('ch', 3)}${pad('title', 22)}${lpad('done', 6)}${lpad('q1', 8)}${lpad('median', 8)}${lpad('q3', 8)}${lpad('days', 6)}   held up by (share of games it was among the last unmet)`);
  for (let c = 0; c < CHAPTERS.length; c++) {
    const done = rs.filter(r => r.doneDay[c] !== null);
    const years = done.map(r => yearAt(r.doneDay[c]!));
    const spans = done.map(r => r.doneDay[c]! - (c === 0 ? 0 : r.doneDay[c - 1] ?? 0));
    const seen = rs.filter(r => r.bottleneck[c]);
    const counts = short[c].map((_, i) => seen.filter(r => r.bottleneck[c]!.includes(i)).length);
    const held = counts.map((cnt, i) => [cnt, i] as const).filter(([cnt]) => cnt > 0).sort((a, b) => b[0] - a[0])
      .map(([cnt, i]) => `${short[c][i]} ${pct(cnt, seen.length)}`).join(', ');
    const stalled = rs.filter(r => r.reached === c).length;
    console.log(`${pad(String(c + 1), 3)}${pad(CHAPTERS[c].title, 22)}${lpad(pct(done.length, n), 6)}${lpad(yr(quantile(years, 0.25)), 8)}${lpad(yr(quantile(years, 0.5)), 8)}${lpad(yr(quantile(years, 0.75)), 8)}` +
      `${lpad(spans.length ? String(Math.round(quantile(spans, 0.5))) : '-', 6)}   ${held || '-'}${stalled ? `   [${stalled} stalled here]` : ''}`);
  }
  const pw = rs.map(r => r.worth.player);
  const line = [`player ${k(quantile(pw, 0.5))} (q1 ${k(quantile(pw, 0.25))}, q3 ${k(quantile(pw, 0.75))})`];
  for (const r of RIVALS) {
    const w = rs.map(x => x.worth[r]);
    const ahead = rs.filter(x => x.worth.player > x.worth[r]).length;
    line.push(`${r} ${k(quantile(w, 0.5))}, ahead ${pct(ahead, n)}`);
  }
  console.log(`final worth (median): ${line.join('; ')}`);
  const ms = rs.map(r => r.ms);
  console.log(`a game takes ${(quantile(ms, 0.5) / 1000).toFixed(1)} s (median), ${(Math.max(...ms) / 1000).toFixed(1)} s at most`);
  void END_DAY;
}

/** Free play has no chapters: how often the goal was met, and when, and where the house finished. */
function reportFree(rs: GameRecord[], bot: string, diff: string): void {
  if (!rs.length) return;
  const n = rs.length;
  const goal = rs[0].goal;
  const won = rs.filter(r => r.won);
  const bankrupt = rs.filter(r => r.endReason === 'bankrupt');
  console.log(`\n=== ${bot} (free play, goal ${goal?.kind === 'target' ? `a worth of ${goal.worth}` : 'the richest house'}) on ${diff}: ${n} games ===`);
  const metYears = won.map(r => yearAt(r.doneDay[0] ?? r.endDay));
  console.log(`goal met ${pct(won.length, n)}${goal?.kind === 'target' && won.length ? ` (q1 ${yr(quantile(metYears, 0.25))}, median ${yr(quantile(metYears, 0.5))}, q3 ${yr(quantile(metYears, 0.75))})` : ''}   bankrupt ${pct(bankrupt.length, n)}`);
  console.log(`targets reached (from the same games): ${GOAL_TARGETS.map((g, i) => {
    const ys = rs.map(r => r.crossDay[i]).filter((d): d is number => d !== null).map(yearAt);
    return `${k(g)} ${pct(ys.length, n)}${ys.length ? ` (median ${yr(quantile(ys, 0.5))})` : ''}`;
  }).join(', ')}`);
  console.log(`final place: ${[1, 2, 3, 4, 5].map(p => `${p}: ${pct(rs.filter(r => r.place === p).length, n)}`).join(', ')}`);
  const pw = rs.map(r => r.worth.player);
  const line = [`player ${k(quantile(pw, 0.5))} (q1 ${k(quantile(pw, 0.25))}, q3 ${k(quantile(pw, 0.75))})`];
  for (const r of RIVALS) line.push(`${r} ${k(quantile(rs.map(x => x.worth[r]), 0.5))}`);
  console.log(`final worth (median): ${line.join('; ')}`);
}
