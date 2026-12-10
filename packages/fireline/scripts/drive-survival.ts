/**
 * Survival (2026-12-10; src/sim/survival.ts): the setup's rules, the waves' composition and bounds,
 * exact replay and a save mid-run, whole runs played by the autopilot to the base's fall, and purity.
 * Inside `npm run drive` (scripts/drive.ts).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { DEFAULT_SETUP, UNITS, type SkirmishSetup } from '../src/sim/rules';
import { createInitialState, isStructure, migrateState, normaliseSetup } from '../src/sim/state';
import {
  FIRST_WAVE_TICKS,
  HORDE,
  LIVE_MAX,
  WAVE_GAP_MIN,
  WAVE_MAX,
  composeWave,
  entryPoints,
  rosterFor,
  survivalScore,
  waveBudget,
  waveGap,
} from '../src/sim/survival';
import type { GameState } from '../src/sim/types';
import { DAILY_DIFFICULTY, dailyDay, dailyName, dailySeed, dailySetup, isDailyBattle, isDay } from '../src/sim/daily';

type Ok = (cond: unknown, what: string) => void;

const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const SURV: Partial<SkirmishSetup> = { ...DEFAULT_SETUP, sides: 2, survival: true, events: false };
const fresh = (seed: string, setup: Partial<SkirmishSetup> = SURV, difficulty: 'easy' | 'normal' | 'hard' = 'normal', autopilot = false): GameState =>
  createInitialState(seed, seed, { seed, createdAt: 0, setup, autopilot, difficulty });

function setup(ok: Ok): void {
  ok(normaliseSetup({ ...DEFAULT_SETUP }).survival === undefined, 'the default setup has no survival key');
  ok(normaliseSetup({ ...SURV }).survival === true, 'kept when asked for on two sides');
  ok(normaliseSetup({ ...SURV, sides: 3 }).survival === undefined, 'dropped with three sides');
  ok(normaliseSetup({ ...SURV, survival: 'yes' as never }).survival === undefined, 'only exactly true');
  ok(normaliseSetup({ ...SURV, sites: true, victory: 'hold' }).survival === undefined, 'dropped with hold victory');
  const s = fresh('surv-setup');
  ok(s.survival && s.survival.wave === 0 && s.survival.nextAt === FIRST_WAVE_TICKS, 'the first wave is due at three minutes');
  ok(!s.buildings.some(b => b.owner === HORDE), 'the enemy has no base');
  ok(!s.units.some(u => u.owner === HORDE), 'and no units before the first wave');
  ok(s.buildings.some(b => b.owner === 0 && b.kind === 'hq'), 'the player has a Command Yard');
  const plain = fresh('surv-setup', { ...SURV, survival: false });
  ok(!plain.survival && plain.buildings.some(b => b.owner === HORDE), 'off: the ordinary battle');
}

function waves(ok: Ok): void {
  for (const diff of ['easy', 'normal', 'hard'] as const) {
    let last = 0;
    for (let n = 1; n <= 40; n++) {
      const b = waveBudget(n, diff);
      ok(b > last, `${diff} wave ${n}: the budget grows (${b})`);
      last = b;
    }
  }
  ok(waveBudget(10, 'easy') < waveBudget(10, 'normal') && waveBudget(10, 'normal') < waveBudget(10, 'hard'), 'harder difficulties send more');
  ok(waveGap(1) > waveGap(10) && waveGap(200) === WAVE_GAP_MIN, 'the gap shortens to its floor');
  ok(!rosterFor(20, false).includes('flametank') && rosterFor(20, true).includes('flametank'), 'standard tech never sends advanced kinds');
  ok(rosterFor(1, true).every(k => k === 'rifleman' || k === 'buggy'), 'the first wave is light');
  for (let n = 1; n <= 60; n++) {
    const a = composeWave(1234 + n, n, 'hard', true);
    const b = composeWave(1234 + n, n, 'hard', true);
    ok(JSON.stringify(a) === JSON.stringify(b), `wave ${n}: composed the same twice`);
    ok(a.kinds.length >= 1 && a.kinds.length <= WAVE_MAX, `wave ${n}: ${a.kinds.length} units, within 1 to ${WAVE_MAX}`);
    const spent = a.kinds.reduce((t, k) => t + UNITS[k].cost, 0);
    ok(spent <= Math.max(waveBudget(n, 'hard'), UNITS.rifleman.cost), `wave ${n}: within its budget`);
    ok(a.kinds.every(k => rosterFor(n, true).includes(k)), `wave ${n}: only kinds open to it`);
  }
  const s = fresh('surv-entry');
  const pts = entryPoints(s);
  ok(pts.length >= 2, `${pts.length} entry points`);
  ok(pts.every(p => p.x >= 0 && p.y >= 0 && p.x < s.mapW && p.y < s.mapH), 'every entry on the map');
}

/** Plays a run with the autopilot on side 0 until the base falls or the cap. */
function run(seed: string, diff: 'easy' | 'normal' | 'hard', cap: number, ok?: Ok, saveAt?: number): GameState {
  let s = fresh(seed, SURV, diff, true);
  let peak = 0;
  let firstSeen = -1;
  while (s.winner === null && s.tick < cap) {
    s = processAction(s, { type: 'tick', n: 50 });
    const live = s.units.filter(u => u.owner === HORDE).length;
    peak = Math.max(peak, live);
    if (firstSeen < 0 && live > 0) firstSeen = s.tick;
    if (saveAt !== undefined && s.tick === saveAt) s = migrateState(JSON.parse(JSON.stringify(s)))!;
  }
  if (ok) {
    ok(firstSeen >= FIRST_WAVE_TICKS && firstSeen <= FIRST_WAVE_TICKS + 50, `${seed}: the first wave arrives at three minutes (${firstSeen})`);
    ok(peak <= LIVE_MAX, `${seed}: at most ${LIVE_MAX} enemies alive (${peak})`);
    ok(!s.buildings.some(b => b.owner === HORDE && isStructure(b)), `${seed}: the enemy never builds`);
    ok(s.survival!.held <= s.survival!.wave, `${seed}: held ${s.survival!.held} of ${s.survival!.wave} waves`);
    ok(JSON.stringify(s).length < 512 * 1024, `${seed}: the save is under 512 KB (${Math.round(JSON.stringify(s).length / 1024)} KB)`);
  }
  return s;
}

function runs(ok: Ok, seeds: string[]): void {
  const CAP = 60 * 600;
  for (const seed of seeds) {
    const a = run(seed, 'hard', CAP, ok);
    ok(a.survival!.wave >= 5, `${seed}: at least five waves came (${a.survival!.wave})`);
    if (a.winner !== null) {
      ok(a.winner === HORDE && a.survival!.endedAt === a.tick, `${seed}: ended as a loss at ${(a.tick / 600).toFixed(1)} minutes, the end recorded`);
      ok(!a.buildings.some(b => b.owner === 0 && isStructure(b)), `${seed}: ended only with the base gone`);
    }
    ok(survivalScore(a) >= Math.floor(a.tick / 10), `${seed}: the score counts the time held (${survivalScore(a)})`);
    const b = run(seed, 'hard', CAP);
    ok(hash(a) === hash(b), `${seed}: replays byte-identically`);
    const c = run(seed, 'hard', CAP, undefined, 6000);
    ok(hash(a) === hash(c), `${seed}: the same through a save at ten minutes`);
  }
}

function purity(ok: Ok): void {
  const src = readFileSync(new URL('../src/sim/survival.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(src), 'survival.ts: no dice and no clock');
  const s = fresh('surv-illegal');
  ok(processAction(s, { type: 'sell', id: 999999 }) === s, 'an illegal action returns the same state object');
  // Survival's stream is its own: the battle's rngSeed is untouched by turning it on.
  ok(fresh('surv-rng').rngSeed === fresh('surv-rng', { ...SURV, survival: false }).rngSeed, "the battle's own seed is the same with survival on");
}

/** The daily challenge (src/sim/daily.ts): the day decides everything, and isDailyBattle is strict. */
function daily(ok: Ok): void {
  ok(dailyDay(Date.UTC(2026, 11, 10, 23, 59)) === '2026-12-10' && dailyDay(Date.UTC(2026, 11, 11, 0, 0)) === '2026-12-11', 'the day is UTC');
  ok(isDay('2026-12-10') && !isDay('2026-02-30') && !isDay('2026-12-1') && !isDay(20261210) && !isDay("2026-12-10'; DROP"), 'only real days are days');
  const maps = new Set<string>();
  for (let d = 1; d <= 60; d++) {
    const day = dailyDay(Date.UTC(2026, 0, d));
    const a = dailySetup(day);
    ok(JSON.stringify(a) === JSON.stringify(dailySetup(day)), `${day}: the same setup twice`);
    ok(a.survival === true && a.sides === 2 && a.map !== 'random' && a.map !== 'coast', `${day}: survival, two sides, a fixed land map (${a.map})`);
    maps.add(a.map);
  }
  ok(maps.size >= 4, `the map varies by day (${maps.size} kinds over 60 days)`);
  const day = '2026-12-10';
  const make = (patch: Partial<GameState> = {}, seed = dailySeed(day), setup = dailySetup(day), diff: 'normal' | 'hard' = DAILY_DIFFICULTY as 'normal') => {
    const s = createInitialState('d1', dailyName(day), { seed, difficulty: diff, createdAt: 0, setup, record: true });
    s.daily = day;
    return Object.assign(s, patch);
  };
  ok(isDailyBattle(make(), day), 'the server-made battle is the day\'s');
  ok(!isDailyBattle(make(), '2026-12-11'), 'not another day\'s');
  ok(!isDailyBattle(make({}, 'daily-2026-12-09'), day), 'not with another seed');
  ok(!isDailyBattle(make({}, dailySeed(day), { ...dailySetup(day), credits: 20000 }), day), 'not with more credits');
  ok(!isDailyBattle(make({}, dailySeed(day), dailySetup(day), 'hard'), day), 'not on another difficulty');
  ok(!isDailyBattle(make({ replay: undefined }), day), 'not without its replay');
  ok(!isDailyBattle(make({ autopilot: true }), day), 'not played by the autopilot');
  const two = make();
  const other = createInitialState('d2', dailyName(day), { seed: dailySeed(day), difficulty: DAILY_DIFFICULTY, createdAt: 99, setup: dailySetup(day) });
  const { replay: _a, id: _i, createdAt: _c, ...x } = two as GameState & { createdAt?: number };
  const { replay: _b, id: _j, createdAt: _d, ...y } = { ...other, daily: day } as GameState & { createdAt?: number };
  ok(JSON.stringify(x.units) === JSON.stringify(y.units) && JSON.stringify(x.tiles) === JSON.stringify(y.tiles), 'two players start the same battle');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Survival: the daily challenge', daily],
  ['Survival: the setup', setup],
  ['Survival: the waves', waves],
  ['Survival: whole runs', ok => runs(ok, ['sv-1', 'sv-2'])],
  ['Survival: purity', purity],
];
