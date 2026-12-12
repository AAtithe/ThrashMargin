/**
 * Long-game plans (2026-12-12, `setup.longPlans`, src/sim/aiPlans.ts) and the remembered foe
 * (`setup.foe`): the toggle's defaults and migration, off writing none of its memory, the source kept
 * pure, every seat taking a plan when the opening ends, all four plans reachable as openers, a failing
 * plan dropped for an untried one, the foe's habits weighting the draw, never in a mission, and whole
 * battles replaying exactly with a save taken mid-battle. Run inside `npm run drive`.
 */
import { readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { drawPlan, planOf, planStory, planStart, planStep, planWeights, PLAN_IDS, PLAN_REVIEW, type PlanId } from '../src/sim/aiPlans';
import { DEFAULT_SETUP, GRAND_PRESETS, LEGACY_SETUP, type Difficulty, type FoeProfile, type SkirmishSetup } from '../src/sim/rules';
import { MISSIONS } from '../src/campaign/missions';
import { createMissionState } from '../src/sim/mission';
import { createInitialState, migrateState, normaliseFoe, normaliseSetup } from '../src/sim/state';
import type { GameState, MissionContext } from '../src/sim/types';
import { foeFromHabits, habitsOf, HABIT_BATTLES, normaliseHabits, type Habits } from '../src/sim/habits';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function battle(seed: string, d: Difficulty, setup: Partial<SkirmishSetup>): GameState {
  const s = createInitialState(seed, seed, { seed, difficulty: d, createdAt: 0, autopilot: true, setup });
  s.autopilotDifficulty = d;
  return s;
}

function play(s: GameState, until: number, each?: (s: GameState) => void): GameState {
  while (s.winner === null && s.tick < until) {
    s = processAction(s, { type: 'tick', n: 50 });
    each?.(s);
  }
  return s;
}

const FOE: FoeProfile = { battles: 3, turtle: 0.8, greed: 0.6, antiAir: 0.2, aggression: 0.1 };

function toggle(ok: Ok): void {
  ok(DEFAULT_SETUP.longPlans === true && DEFAULT_SETUP.foe === null, 'DEFAULT_SETUP turns long-game plans on, with no remembered foe');
  ok(LEGACY_SETUP.longPlans === false && LEGACY_SETUP.foe === null, 'LEGACY_SETUP has them off');
  ok(Object.values(GRAND_PRESETS).every(p => p.longPlans === false && p.foe === null), "every Grand War preset states them off (Grand War's balance came before them)");
  ok(normaliseSetup({ map: 'plains' }).longPlans === false, 'a setup without the key reads as off');
  ok(normaliseSetup({ map: 'plains', longPlans: 'yes' as unknown as boolean }).longPlans === false, 'junk reads as off');
  ok(normaliseSetup({ map: 'plains', longPlans: true }).longPlans === true, 'exactly true reads as on');
  ok(normaliseSetup({ map: 'plains' }).foe === null, 'a setup without a foe reads as none');
  const s = battle('plans-migrate', 'hard', { ...DEFAULT_SETUP });
  const raw = copy(s) as unknown as { setup: Record<string, unknown> };
  delete raw.setup.longPlans;
  delete raw.setup.foe;
  const m = migrateState(raw);
  ok(m?.setup?.longPlans === false && m?.setup?.foe === null, 'a save from before the plans loads with them off and no foe');
}

function foeProfile(ok: Ok): void {
  ok(JSON.stringify(normaliseFoe(FOE)) === JSON.stringify(FOE), 'a well-formed foe is kept as it is');
  const c = normaliseFoe({ battles: 400, turtle: 3, greed: -1, antiAir: 0.5, aggression: 0.25 });
  ok(c !== null && c.battles === 99 && c.turtle === 1 && c.greed === 0 && c.antiAir === 0.5, 'a foe out of range is clamped');
  for (const junk of [null, undefined, 1, 'x', [], {}, { battles: 2 }, { ...FOE, turtle: 'a' }, { ...FOE, greed: NaN }, { ...FOE, battles: 0 }]) {
    ok(normaliseFoe(junk) === null, `a malformed foe ${JSON.stringify(junk)} reads as none`);
  }
  ok(normaliseSetup({ map: 'plains', longPlans: true, foe: FOE }).foe?.turtle === FOE.turtle, 'a setup keeps its foe');
  const even = planWeights(battle('w0', 'hard', { ...DEFAULT_SETUP }));
  ok(PLAN_IDS.every(p => even[p] === 1), 'with no foe every plan weighs the same');
  const w = planWeights(battle('w1', 'hard', { ...DEFAULT_SETUP, foe: { battles: 5, turtle: 1, greed: 0, antiAir: 1, aggression: 0 } }));
  ok(w.siege === 3 && w.strangle === 1 && w.skies === 1 && w.hammer === 1, 'a pure turtle with full anti-air weighs Siege up and nothing else');
  ok(PLAN_IDS.every(p => w[p] >= 1), 'no plan ever weighs nothing, so the player can never be sure');
  // Over many seeds, a turtle meets Siege more often than an unknown player does.
  let base = 0, turtle = 0;
  for (let i = 0; i < 400; i++) {
    const a = battle(`draw-${i}`, 'hard', { ...DEFAULT_SETUP });
    const b = battle(`draw-${i}`, 'hard', { ...DEFAULT_SETUP, foe: { battles: 5, turtle: 1, greed: 0, antiAir: 1, aggression: 0 } });
    if (drawPlan(a, 1, [], 0) === 'siege') base++;
    if (drawPlan(b, 1, [], 0) === 'siege') turtle++;
  }
  ok(turtle > base * 1.6, `a remembered turtle meets Siege far more often (${turtle} of 400 against ${base})`);
}

function source(ok: Ok): void {
  const text = readFileSync(new URL('../src/sim/aiPlans.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  ok(!/Math\.random|Date\.|performance\.|new Date/.test(text), 'aiPlans.ts reads no clock and no Math.random');
  ok(!/s\.rngSeed|nextRandom|\brand\(/.test(text), "aiPlans.ts draws nothing from the battle's own stream");
}

function draws(ok: Ok): void {
  const seen = new Set<PlanId>();
  for (let i = 0; i < 60; i++) {
    const s = battle(`open-${i}`, 'hard', { ...DEFAULT_SETUP });
    const p = drawPlan(s, 1, [], 0);
    ok(PLAN_IDS.includes(p), `seed open-${i} draws a real plan`);
    ok(drawPlan(s, 1, [], 0) === p, `seed open-${i} draws the same plan twice`);
    seen.add(p);
  }
  ok(seen.size === 4, `all four plans open some battle (${[...seen].join(', ')})`);
  const s = battle('pool', 'hard', { ...DEFAULT_SETUP });
  for (let k = 0; k < 20; k++) {
    const tried: PlanId[] = ['siege', 'hammer', 'skies'];
    ok(drawPlan(s, 1, tried, k) === 'strangle', 'with three plans tried, the fourth is drawn');
  }
}

function review(ok: Ok): void {
  let s = battle('plans-review', 'hard', { ...DEFAULT_SETUP, map: 'plains' });
  const start = planStart(s);
  ok(start > 0, 'the plans start after the opening');
  s = play(s, start - 100);
  ok(s.winner !== null || s.ai.every(m => m.plan === undefined), 'no seat holds a plan before the opening ends');
  s = play(s, start + 200);
  if (s.winner !== null) return void ok(false, 'the review battle ended before the plans started');
  ok(PLAN_IDS.includes(s.ai[1].plan?.id as PlanId), 'the computer holds a plan once the opening ends');
  ok(s.ai[0].plan === undefined && planOf(s, 0) === null, "side 0 never plans, even under the harness's autopilot");
  // A plan under which the standing collapsed is dropped at the next review for one not yet tried.
  const mem = s.ai[1];
  const first = mem.plan!.id;
  mem.plan = { ...mem.plan!, base: 1000 };
  s.tick = mem.plan.since + PLAN_REVIEW;
  planStep(s, 1);
  ok(mem.plan.id !== first && mem.plan.switches === 1, `a failing plan (${first}) is dropped for another (${mem.plan.id})`);
  const story = planStory(s, 1) ?? '';
  ok(story.includes('then') && story.includes('once') && planStory(s, 0) === null, `the review tells the plans in order (${story})`);
  ok(mem.plan.tried.length === 2 && mem.plan.tried.includes(first), 'the dropped plan is remembered as tried');
  // A plan holding its ground is kept, its base renewed.
  const kept = mem.plan.id;
  mem.plan = { ...mem.plan, base: 0.0001 };
  s.tick += PLAN_REVIEW;
  planStep(s, 1);
  ok(mem.plan.id === kept && mem.plan.switches === 1 && mem.plan.base > 0.0001, 'a plan holding its ground is kept and its base renewed');
  // Through all four and round again: never the plan just dropped.
  for (let i = 0; i < 6; i++) {
    const was = mem.plan.id;
    mem.plan = { ...mem.plan, base: 1000 };
    s.tick += PLAN_REVIEW;
    planStep(s, 1);
    ok(mem.plan.id !== was, `switch ${i + 2} leaves ${was}`);
  }
}

function off(ok: Ok): void {
  let s = battle('plans-off', 'hard', { ...DEFAULT_SETUP, longPlans: false });
  s = play(s, planStart(s) + 2 * PLAN_REVIEW + 100);
  ok(s.ai.every(m => m.plan === undefined), 'with the plans off no seat writes a plan');
  const mctx: MissionContext = { id: MISSIONS[0].id, name: 'Mission', createdAt: 0, perks: { harvestMul: 1, buildSpeedMul: 1, costMul: 1, unitHpMul: 1, powerCooldownMul: 1, extraStartCredits: 0 }, heroes: {}, extraTech: [], extraPowers: [] };
  let ms = createMissionState(MISSIONS[0], mctx);
  ms.setup = { ...DEFAULT_SETUP };
  ms = play(ms, planStart(ms) + 600);
  ok(ms.ai.every(x => x.plan === undefined) && planOf(ms, 1) === null, 'never in a campaign mission, whatever its setup says');
}

function replay(ok: Ok): void {
  for (const seed of ['plans-a', 'plans-b']) {
    const setup = { ...DEFAULT_SETUP, map: 'random' as const, foe: FOE };
    const end = planStart(battle(seed, 'hard', setup)) + 3 * PLAN_REVIEW;
    const a = play(battle(seed, 'hard', setup), end);
    const b = play(battle(seed, 'hard', setup), end);
    ok(JSON.stringify(a) === JSON.stringify(b), `${seed}: a battle with plans replays exactly`);
    // A save mid-battle, through migrateState, plays on to the same end.
    let c = play(battle(seed, 'hard', setup), planStart(a) + PLAN_REVIEW);
    c = migrateState(copy(c))!;
    c = play(c, end);
    ok(JSON.stringify(c) === JSON.stringify(a), `${seed}: a save taken mid-plan plays on identically`);
    ok(a.ai[1].plan !== undefined || a.winner !== null, `${seed}: the computer holds a plan`);
  }
}

/** The player's habits: measured only from a finished skirmish, checked when read, folded newest first. */
function habits(ok: Ok): void {
  const setup = { ...DEFAULT_SETUP, map: 'plains' as const, credits: 10000 };
  let s = battle('habits-a', 'hard', setup);
  ok(habitsOf(s) === null, 'a battle not begun has no habits');
  s = play(s, 60000);
  if (s.winner === null) return void ok(false, 'the habits battle ended');
  ok(habitsOf(s) === null, 'a harness battle (autopilot) records no habits');
  const mine = { ...copy(s), autopilot: false };
  const h = habitsOf(mine);
  ok(h !== null && h.v === 1, 'a finished skirmish records the player\'s habits');
  if (h) {
    for (const k of ['turtle', 'greed', 'antiAir', 'aggression'] as const) ok(h[k] >= 0 && h[k] <= 1, `${k} lies between 0 and 1 (${h[k]})`);
    ok(JSON.stringify(normaliseHabits(JSON.parse(JSON.stringify(h)))) === JSON.stringify(h), 'habits survive the round trip through a save');
    ok(JSON.stringify(habitsOf(mine)) === JSON.stringify(h), 'habits are measured the same way twice');
  }
  ok(habitsOf({ ...mine, winner: null }) === null, 'an unfinished battle records none');
  ok(habitsOf({ ...mine, tick: 600 }) === null, 'a battle shorter than six minutes records none');
  ok(habitsOf({ ...mine, mission: { id: 'x' } as never }) === null, 'a mission records none');
  for (const junk of [null, 1, 'x', {}, { v: 2, turtle: 0, greed: 0, antiAir: 0, aggression: 0 }, { v: 1, turtle: 'a', greed: 0, antiAir: 0, aggression: 0 }, { v: 1, turtle: 0, greed: 0, antiAir: 0 }]) {
    ok(normaliseHabits(junk) === null, `junk habits ${JSON.stringify(junk)} read as none`);
  }
  ok(normaliseHabits({ v: 1, turtle: 4, greed: -2, antiAir: 0.333, aggression: 0.5 })?.turtle === 1, 'habits out of range are clamped');
  ok(foeFromHabits([]) === null && foeFromHabits([null, 'x', {}]) === null, 'no habits, no remembered foe');
  const turtle: Habits = { v: 1, turtle: 1, greed: 0, antiAir: 1, aggression: 0 };
  const rusher: Habits = { v: 1, turtle: 0, greed: 0, antiAir: 0, aggression: 1 };
  const f = foeFromHabits([turtle, rusher, undefined]);
  ok(f !== null && f.battles === 2 && f.turtle > 0.5 && f.aggression < 0.5, `the newest battle counts most (${JSON.stringify(f)})`);
  ok(normaliseFoe(f) !== null, 'the folded foe is a well-formed setup foe');
  ok(foeFromHabits(Array.from({ length: 20 }, () => turtle))?.battles === HABIT_BATTLES, `only the last ${HABIT_BATTLES} battles are remembered`);
  ok(normaliseSetup({ ...setup, foe: foeFromHabits([turtle]) }).foe?.turtle === 1, 'the lobby\'s foe reaches the setup whole');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Long-game plans: the player\'s habits', habits],
  ['Long-game plans: toggle and migration', toggle],
  ['Long-game plans: the remembered foe', foeProfile],
  ['Long-game plans: source is pure', source],
  ['Long-game plans: draws', draws],
  ['Long-game plans: review and switching', review],
  ['Long-game plans: off, and never in a mission', off],
  ['Long-game plans: exact replay and a mid-plan save', replay],
];
