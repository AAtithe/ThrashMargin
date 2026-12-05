/**
 * Difficulty levels (2026-11-29): the eight ranks (rules.ts RANKS). What each rank sets, that ranks
 * 2, 4 and 6 are Easy, Normal and Hard exactly, that a battle without a rank plays exactly as before
 * ranks, that only computer sides take a rank's bonus, and the setup field's normalising.
 */
import { processAction } from '../src/sim/actions';
import { DEFAULT_SETUP, DIFFICULTIES, LEGACY_SETUP, RANKS, RANK_IDS, RANK_OF, rankTiming, type Difficulty, type SkirmishSetup } from '../src/sim/rules';
import { computerIncome, createInitialState, difficultyFor, difficultyLabel, normaliseSetup, rankBuildRate, rankOf } from '../src/sim/state';
import type { GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const battle = (setup: Partial<SkirmishSetup>, difficulty: Difficulty = 'normal', seed = 'ranks'): GameState =>
  createInitialState(seed, seed, { seed, difficulty, createdAt: 0, autopilot: true, setup });

function rules(ok: Ok): void {
  // Round 9 (fireline-round9-air.md 3.4): a ninth, Brutal, its own commander (scripts/drive-brutal.ts).
  ok(RANK_IDS.length === 9 && RANK_IDS.every((r, i) => r === i + 1), 'nine ranks, 1 to 9');
  for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
    const r = RANKS[RANK_OF[d]];
    ok(r.play === d && r.income === DIFFICULTIES[d].income && r.startCredits === 1 && r.buildRate === 1 && r.attackMul === 1, `rank ${RANK_OF[d]} (${r.name}) is ${d} exactly`);
  }
  // The eight levels of Easy, Normal and Hard play rise on every count; Brutal (9) is the stronger
  // commander with its own, smaller, open advantages, so it stands outside this order.
  for (let i = 1; i < 8; i++) {
    const a = RANKS[RANK_IDS[i - 1]];
    const b = RANKS[RANK_IDS[i]];
    const first = (x: typeof a) => DIFFICULTIES[x.play].firstAttack * x.attackMul;
    const every = (x: typeof a) => DIFFICULTIES[x.play].attackInterval * x.attackMul;
    ok(b.income >= a.income && b.startCredits >= a.startCredits && b.buildRate >= a.buildRate && first(b) <= first(a) && every(b) <= every(a), `${b.name} is no easier than ${a.name} on any count`);
    const order = ['easy', 'normal', 'hard'];
    ok(order.indexOf(b.play) >= order.indexOf(a.play), `${b.name} plays no weaker a commander than ${a.name}`);
  }
  ok(RANK_IDS.every(r => !/—/.test(RANKS[r].blurb) && RANKS[r].blurb.length > 20), 'every rank has a blurb, without an em dash');
  ok(DEFAULT_SETUP.rank === null && LEGACY_SETUP.rank === null, 'the presets state the rank (null: the difficulty alone)');
  ok(normaliseSetup({ rank: 7 }).rank === 7 && normaliseSetup({ rank: 9 }).rank === 9, 'a rank is kept, Brutal included');
  ok(normaliseSetup({ rank: 10 as never }).rank === null && normaliseSetup({ rank: 'x' as never }).rank === null && normaliseSetup({}).rank === null, 'a junk or absent rank reads as none');
  ok(rankTiming(DIFFICULTIES.normal, null) === DIFFICULTIES.normal && rankTiming(DIFFICULTIES.normal, 4) === DIFFICULTIES.normal, 'no rank, or a rank at the base timing: the very same spec');
}

function inBattle(ok: Ok): void {
  for (const r of RANK_IDS) {
    const spec = RANKS[r];
    const s = battle({ map: 'plains', credits: 5000, rank: r }, 'normal');
    ok(s.difficulty === spec.play, `${spec.name}: the battle's commander plays ${spec.play}`);
    ok(rankOf(s) === r && difficultyLabel(s) === spec.name, `${spec.name}: the battle reads its rank and its name`);
    ok(s.players[0].credits === 5000, `${spec.name}: the player starts with the setup's credits`);
    ok(s.players[1].credits === Math.round((5000 * spec.startCredits) / 100) * 100, `${spec.name}: the computer starts with ${spec.startCredits} times as much (${s.players[1].credits})`);
    ok(computerIncome(s) === spec.income, `${spec.name}: the computer's refineries pay ${spec.income}`);
    ok(rankBuildRate(s, 0) === 1 && rankBuildRate(s, 1) === spec.buildRate, `${spec.name}: only the computer builds at ${spec.buildRate}`);
    const base = DIFFICULTIES[spec.play];
    ok(difficultyFor(s, spec.play, 1).firstAttack === Math.round(base.firstAttack * spec.attackMul), `${spec.name}: the first attack at ${spec.attackMul} of ${spec.play}'s`);
    ok(difficultyFor(s, spec.play, 0) === DIFFICULTIES[spec.play], `${spec.name}: side 0 never takes the rank's timing`);
    ok(s.ai[1].nextAttack === Math.round(base.firstAttack * spec.attackMul), `${spec.name}: the commander's first attack is set to it`);
  }
  // No rank: exactly as before ranks, whatever the difficulty.
  for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
    const s = battle({ map: 'plains' }, d);
    ok(rankOf(s) === null && difficultyLabel(s) === DIFFICULTIES[d].label && computerIncome(s) === DIFFICULTIES[d].income, `no rank, ${d}: the difficulty alone`);
    ok(difficultyFor(s, d) === DIFFICULTIES[d], `no rank, ${d}: the very same spec`);
  }
  // Ranks 2, 4 and 6 play byte-identically to Easy, Normal and Hard without a rank.
  for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
    let a = battle({ map: 'random', rank: RANK_OF[d] }, d, `ranks-same-${d}`);
    let b = battle({ map: 'random' }, d, `ranks-same-${d}`);
    for (let i = 0; i < 80; i++) {
      a = processAction(a, { type: 'tick', n: 50 });
      b = processAction(b, { type: 'tick', n: 50 });
    }
    const strip = (s: GameState) => JSON.stringify({ ...s, setup: { ...s.setup, rank: null } });
    ok(strip(a) === strip(b), `rank ${RANK_OF[d]} plays ${d} byte for byte for four thousand ticks`);
  }
  // A mission never takes a rank: rankOf reads only skirmishes.
  const m = battle({ map: 'plains', rank: 8 });
  m.mission = { id: 'x' } as never;
  ok(rankOf(m) === null, 'a mission never reads a rank');
  // Marshal out-earns Cadet over a quiet ten minutes.
  const run = (r: 1 | 8) => {
    let s = battle({ map: 'plains', credits: 5000, rank: r }, RANKS[r].play, 'ranks-earn');
    for (const o of s.ai) {
      o.nextAttack = 1e9;
      o.nextRaid = 1e9;
    }
    for (let i = 0; i < 120; i++) s = processAction(s, { type: 'tick', n: 50 });
    return s.players[1].stats;
  };
  const lo = run(1);
  const hi = run(8);
  ok(hi.trained > lo.trained, `Marshal trains more than Cadet in ten quiet minutes (${hi.trained} against ${lo.trained})`);
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Difficulty levels: the ranks', rules],
  ['Difficulty levels: in a battle', inBattle],
];

if (process.argv[1] && process.argv[1].endsWith('drive-ranks.ts')) {
  let n = 0;
  let f = 0;
  for (const [name, fn] of sections) {
    console.log(name);
    fn((c, w) => {
      n++;
      if (!c) {
        f++;
        console.log(`  FAIL: ${w}`);
      }
    });
  }
  console.log(`\n${n} assertions, ${f} failed`);
  if (f) process.exit(1);
}
