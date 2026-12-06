/**
 * Brutal (round 9, fireline-round9-air.md 3.4): the fifth difficulty, for skirmishes and Grand War.
 * Every Record<Difficulty, ...> table has its row, the open advantages are applied exactly as the lobby
 * lists them and to no one else, the opponent's base is known from the first decision, setups and saves
 * read it (and an unknown difficulty still reads as before), it is never a campaign level or a mission's
 * commander, it replays exactly, and (deep) whole battles against Hard. Run inside `npm run drive`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { chooseEnemy, enemyLists } from '../src/sim/aiSides';
import { sharpOn } from '../src/sim/aiScale';
import { MISSIONS } from '../src/campaign/missions';
import { CAMPAIGN_LEVEL, CAMPAIGN_LEVELS, isCampaignLevel, scaleMission } from '../src/campaign/difficulty';
import { migrateCampaignSave, newCampaignSave } from '../src/campaign/save';
import { createMissionState } from '../src/sim/mission';
import { researchStep } from '../src/sim/research';
import {
  BRUTAL,
  BRUTAL_ADVANTAGES,
  DEFAULT_SETUP,
  DIFFICULTIES,
  GRAND_PRESETS,
  RANKS,
  RANK_OF,
  hardPlay,
  type Difficulty,
  type Owner,
  type SkirmishSetup,
} from '../src/sim/rules';
import { addBuilding, brutalCredits, brutalSide, computerIncome, createInitialState, difficultyLabel, migrateState, normaliseSetup, openingClock, rankBuildRate, sideIncome } from '../src/sim/state';
import { buildingCentre } from '../src/sim/grid';
import type { GameState, MissionContext } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));

/** A computer battle: side 1 at `d1`, side 0 played by the autopilot at `d0`, as the ladder sets it up. */
function battle(seed: string, d1: Difficulty, d0: Difficulty, setup: Partial<SkirmishSetup> = { ...DEFAULT_SETUP, map: 'random' }): GameState {
  const s = createInitialState(seed, seed, { seed, difficulty: d1, createdAt: 0, autopilot: true, setup });
  s.autopilotDifficulty = d0;
  if (d0 === 'brutal') s.players[0].credits = brutalCredits(s.players[0].credits);
  return s;
}

function play(s: GameState, until: number): GameState {
  while (s.winner === null && s.tick < until) s = processAction(s, { type: 'tick', n: 50 });
  return s;
}

/** Every commander switched off for the length of `fn`: the rules alone run. */
function quiet<T>(fn: () => T): T {
  for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
  try {
    return fn();
  } finally {
    for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(null, o);
  }
}

/** Every `Record<Difficulty, ...>` table in the source, found by a scan, has a `brutal` row. */
function tables(ok: Ok): void {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name)) files.push(p);
    }
  };
  walk(join(__dirname, '../src'));
  walk(__dirname);
  let found = 0;
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    const re = /Record<Difficulty,[^=]*=\s*\{/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      // The table's body: from its brace to the brace that closes it.
      let depth = 0;
      let end = m.index + m[0].length - 1;
      for (; end < text.length; end++) {
        if (text[end] === '{') depth++;
        else if (text[end] === '}' && --depth === 0) break;
      }
      const body = text.slice(m.index, end + 1);
      const name = /(?:const|let)\s+(\w+)/.exec(text.slice(Math.max(0, m.index - 80), m.index + 40))?.[1] ?? '?';
      found++;
      ok(/\bbrutal\s*:/.test(body), `${f.split('/fireline/')[1]}: ${name} has a brutal row`);
    }
  }
  ok(found >= 15, `the scan finds the Difficulty tables (${found})`);
  ok(Object.keys(DIFFICULTIES).join() === 'easy,normal,hard,brutal', 'DIFFICULTIES: the four difficulties, Brutal last (the Grand War picker lists them in order)');
  ok(DIFFICULTIES.brutal.income === BRUTAL.income, 'Brutal\'s DIFFICULTIES income is BRUTAL.income');
  ok(DIFFICULTIES.brutal.period === 1, 'Brutal decides every tick');
  ok(DIFFICULTIES.brutal.firstAttack <= DIFFICULTIES.hard.firstAttack && DIFFICULTIES.brutal.attackInterval <= DIFFICULTIES.hard.attackInterval && DIFFICULTIES.brutal.waveCap >= DIFFICULTIES.hard.waveCap, 'Brutal comes no later and no smaller than Hard');
  ok(hardPlay('hard') && hardPlay('brutal') && !hardPlay('normal') && !hardPlay('easy'), 'hardPlay: Hard and Brutal');
  ok(RANK_OF.brutal === 9 && RANKS[9].play === 'brutal', 'level 9 is Brutal');
  const r = RANKS[9];
  ok(r.income === BRUTAL.income && r.startCredits === BRUTAL.startCredits && r.buildRate === BRUTAL.buildRate && r.attackMul === 1, 'level 9 carries exactly BRUTAL\'s advantages');
  ok(BRUTAL.income === 2 && BRUTAL.buildRate === 4 / 3 && BRUTAL.researchRate === 4 / 3 && BRUTAL.startCredits === 2, 'the advantages are the lobby\'s: income x2, three quarters of the time to build and research, double the credits');
  // The lobby's words name each advantage, and the blurbs say the same numbers.
  const said = BRUTAL_ADVANTAGES.join(' ');
  ok(/×2/.test(said) && /three quarters of the time/.test(said) && /[Dd]ouble the starting credits/.test(said) && /base/.test(said), 'BRUTAL_ADVANTAGES names all four');
  for (const text of [r.blurb, DIFFICULTIES.brutal.blurb]) ok(/×2/.test(text) && /three quarters of the time/.test(text) && /double the starting credits/.test(text) && /base/.test(text) && !/—/.test(text), `a blurb states every advantage, no em dash: "${text.slice(0, 40)}..."`);
}

/** The open advantages: applied exactly, to the sides Brutal plays and to no one else. */
function advantages(ok: Ok): void {
  // Starting credits: the computer's half as much again, the player's untouched, with or without the level.
  for (const [what, s] of [
    ['difficulty', createInitialState('b-cr', 'b-cr', { seed: 'b-cr', difficulty: 'brutal', createdAt: 0, setup: { map: 'plains', credits: 5000 } })],
    ['level 9', createInitialState('b-cr', 'b-cr', { seed: 'b-cr', difficulty: 'normal', createdAt: 0, setup: { map: 'plains', credits: 5000, rank: 9 } })],
  ] as [string, GameState][]) {
    ok(s.difficulty === 'brutal', `${what}: the battle's commander is Brutal`);
    ok(s.players[0].credits === 5000 && s.players[1].credits === 10000, `${what}: the player starts with 5000, Brutal with 10000 (${s.players[1].credits})`);
    ok(!brutalSide(s, 0) && brutalSide(s, 1), `${what}: Brutal's side takes the advantages, the player's never`);
    ok(sideIncome(s, 0) === 1 && sideIncome(s, 1) === 2 && computerIncome(s) === 2, `${what}: refineries pay the player 1, Brutal 2`);
    ok(rankBuildRate(s, 0) === 1 && rankBuildRate(s, 1) === 4 / 3, `${what}: Brutal builds at 4/3 (three quarters of the time), the player at 1`);
    ok(difficultyLabel(s) === 'Brutal', `${what}: the battle is called Brutal`);
    ok(sharpOn(s), `${what}: Brutal plays the sharper commander`);
  }
  // A four-sided Grand War at Brutal: every rival takes them.
  const g = createInitialState('b-grand', 'b-grand', { seed: 'b-grand', difficulty: 'brutal', createdAt: 0, setup: GRAND_PRESETS.frontier });
  const sides = g.players.length;
  ok(sides >= 3, `Grand War: ${sides} powers`);
  ok(g.players.slice(1).every((p, i) => brutalSide(g, (i + 1) as Owner) && p.credits === brutalCredits(g.players[0].credits)) && !brutalSide(g, 0), 'Grand War at Brutal: every rival starts with half as much again and takes the advantages; the player does not');
  ok(sharpOn(g), 'Grand War at Brutal plays the sharper commander, though its presets leave it off');
  // The harness's autopilot at Brutal (the ladder): side 0 takes them too.
  const lad = battle('b-lad', 'hard', 'brutal', { map: 'plains', credits: 5000 });
  ok(brutalSide(lad, 0) && !brutalSide(lad, 1), 'ladder: side 0 at Brutal under the autopilot takes them, Hard on side 1 does not');
  ok(sideIncome(lad, 0) === 2 && sideIncome(lad, 1) === 1.25 && rankBuildRate(lad, 0) === 4 / 3 && rankBuildRate(lad, 1) === 1, 'ladder: income and build speed by seat');
  ok(lad.players[0].credits === 10000 && lad.players[1].credits === 5000, 'ladder: starting credits by seat');
  lad.autopilot = false;
  ok(!brutalSide(lad, 0), 'never a side 0 the player commands');
  // Every other difficulty: exactly what it was before Brutal.
  for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
    const s = battle(`b-other-${d}`, d, d, { map: 'plains' });
    ok(!brutalSide(s, 0) && !brutalSide(s, 1) && sideIncome(s, 0) === 1 && sideIncome(s, 1) === DIFFICULTIES[d].income && rankBuildRate(s, 1) === 1, `${d}: no advantage of Brutal's`);
    ok(s.players[1].credits === s.players[0].credits, `${d}: equal starting credits`);
  }

  // Measured, not read: build and research progress over 40 ticks, Brutal against Hard, the commanders off.
  const progress = (d: Difficulty) =>
    quiet(() => {
      let s = copy(createInitialState('b-speed', 'b-speed', { seed: 'b-speed', difficulty: d, createdAt: 0, setup: { map: 'plains', tech: 'advanced', credits: 20000, research: 'classic' } }));
      const hq = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
      addBuilding(s, 1, 'researchlab', hq.x - 4, hq.y, -100);
      addBuilding(s, 1, 'power', hq.x - 4, hq.y + 4, -100);
      s.players[1].queues.building = [{ kind: 'barracks', progress: 0 }];
      s.players[1].research = { id: 'refining', progress: 0 };
      for (let i = 0; i < 40; i++) s = processAction(s, { type: 'tick' });
      return { build: s.players[1].queues.building[0]?.progress ?? -1, research: s.players[1].research?.progress ?? -1 };
    });
  const b = progress('brutal');
  const h = progress('hard');
  ok(h.build > 0 && Math.abs(b.build / h.build - 4 / 3) < 1e-9, `a structure builds 4/3 times as fast at Brutal (${b.build} against ${h.build} in 40 ticks)`);
  ok(h.research > 0 && Math.abs(b.research / h.research - 4 / 3) < 1e-9, `research runs 4/3 times as fast at Brutal (${b.research} against ${h.research} in 40 ticks)`);
  // And researchStep itself leaves the player's research at its own speed in a Brutal battle.
  const s = copy(createInitialState('b-r0', 'b-r0', { seed: 'b-r0', difficulty: 'brutal', createdAt: 0, setup: { map: 'plains', tech: 'advanced', credits: 20000, research: 'classic' } }));
  const hq0 = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  addBuilding(s, 0, 'researchlab', hq0.x + 4, hq0.y, -100);
  s.players[0].research = { id: 'refining', progress: 0 };
  researchStep(s, 0, false);
  ok(s.players[0].research?.progress === 1, 'the player researches at 1 a tick in a Brutal battle');
}

/** Knows where the opponent's base is from its first decision. */
function baseKnown(ok: Ok): void {
  for (const seed of ['b-base-1', 'b-base-2']) {
    const s = createInitialState(seed, seed, { seed, difficulty: 'brutal', createdAt: 0, setup: { ...DEFAULT_SETUP, map: 'random', size: 'large' } });
    const aimed = chooseEnemy(s, 1);
    const { enemyHome } = enemyLists(s, 1, aimed);
    const yard = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
    const c = buildingCentre(yard);
    ok(aimed === 0 && enemyHome.x === c.x && enemyHome.y === c.y, `${seed}: at tick 0 Brutal aims at the player's Command Yard (${c.x}, ${c.y}), with nothing explored`);
  }
}

/** Setups and saves: the level and the difficulty read and migrate; unknown values read as before. */
function setupsAndSaves(ok: Ok): void {
  ok(normaliseSetup({ rank: 9 }).rank === 9, 'level 9 is kept by a setup');
  ok(normaliseSetup({ rank: 10 as never }).rank === null, 'a level past 9 reads as none');
  const junk = createInitialState('b-junk', 'b-junk', { seed: 'b-junk', difficulty: 'impossible' as Difficulty, createdAt: 0, setup: { map: 'plains' } });
  ok(junk.difficulty === 'normal' && !brutalSide(junk, 1), 'an unknown difficulty still reads as Normal');
  const old = createInitialState('b-old', 'b-old', { seed: 'b-old', difficulty: 'hard', createdAt: 0 });
  ok(old.difficulty === 'hard' && old.players[1].credits === old.players[0].credits && !sharpOn(old), 'a battle with no setup at Hard: as before');
  // A Brutal save migrates to itself, mid-battle.
  // (Battlefield events off: a save's events block with a negative seed is dropped on load, a fault
  // outside Brutal's that every difficulty shares.)
  const a = play(battle('b-save', 'brutal', 'hard', { ...DEFAULT_SETUP, map: 'random', events: false }), 3000);
  const m = migrateState(copy(a));
  ok(!!m && JSON.stringify(m) === JSON.stringify(a), 'a Brutal save at minute five loads as the same battle');
  if (m) ok(JSON.stringify(play(m, 4500)) === JSON.stringify(play(a, 4500)), 'and plays on exactly');
  const r9 = play(createInitialState('b-r9', 'b-r9', { seed: 'b-r9', difficulty: 'brutal', createdAt: 0, setup: { ...DEFAULT_SETUP, map: 'random', rank: 9 } }), 1200);
  const r9m = migrateState(copy(r9));
  ok(!!r9m && r9m.setup?.rank === 9 && r9m.difficulty === 'brutal' && JSON.stringify(r9m) === JSON.stringify(r9), 'a level 9 save keeps its level and its commander');
  // Determinism: the same battle twice is the same battle.
  const x = play(battle('b-replay', 'brutal', 'hard'), 2400);
  const y = play(battle('b-replay', 'brutal', 'hard'), 2400);
  ok(JSON.stringify(x) === JSON.stringify(y), 'a Brutal battle replays byte-identically');
}

/**
 * A hold holds (2026-12-06): openingClock is the first attack every setup starts its commanders on, and
 * a nextAttack pushed past the commander's own clock keeps Brutal's measured wave (and the counter-punch)
 * at home, as it keeps every other wave; without the hold the same battle's waves go early.
 */
function holdKept(ok: Ok): void {
  const setups: [string, Partial<SkirmishSetup> | undefined][] = [
    ['no setup', undefined],
    ['default', { ...DEFAULT_SETUP, map: 'random' }],
    ['large, long', { ...DEFAULT_SETUP, map: 'random', size: 'large', pace: 'long' }],
    ['huge, no characters', { ...DEFAULT_SETUP, map: 'random', size: 'huge', characters: false }],
    ['ranked', { ...DEFAULT_SETUP, map: 'random', rank: 7 }],
    ['four sides', { ...DEFAULT_SETUP, map: 'random', sides: 4 }],
    ['grand', GRAND_PRESETS.frontier],
  ];
  let same = 0;
  let total = 0;
  for (const [, setup] of setups)
    for (const d of Object.keys(DIFFICULTIES) as Difficulty[]) {
      const s = createInitialState('hold-' + d, 'hold', { seed: 'hold-' + d, difficulty: d, createdAt: 0, setup });
      s.ai.forEach((m, o) => {
        total++;
        if (m.nextAttack === openingClock(s, o as Owner)) same++;
      });
    }
  ok(same === total, `openingClock is every commander's first attack in every setup (${same} of ${total})`);
  const waves = (hold: boolean): number[] => {
    let s = battle('b-hold', 'brutal', 'brutal');
    while (s.winner === null && s.tick < 4000) {
      if (hold) for (const m of s.ai) m.nextAttack = Math.max(m.nextAttack, 9000);
      s = processAction(s, { type: 'tick', n: 25 });
    }
    return s.ai.map(m => m.wave);
  };
  const free = waves(false);
  const held = waves(true);
  ok(free.some(w => w > 0), `without a hold a Brutal mirror's waves go by minute 6.7 (${free.join(', ')})`);
  ok(held.every(w => w === 0), `with nextAttack held to minute 15 no Brutal wave goes by minute 6.7 (${held.join(', ')})`);
}

/** Never a campaign level, never a mission's commander, never War for the Planet's. */
function notCampaign(ok: Ok): void {
  ok(!(CAMPAIGN_LEVELS as string[]).includes('brutal') && !isCampaignLevel('brutal') && !('brutal' in CAMPAIGN_LEVEL), 'Brutal is not a campaign level');
  const save = newCampaignSave('c', 'C', 'Commander', 0);
  const raw = copy(save as never) as { campaign: { difficulty: string } };
  raw.campaign.difficulty = 'brutal';
  ok(migrateCampaignSave(raw)?.campaign.difficulty === 'normal', 'a campaign save naming Brutal reads as Normal');
  ok(scaleMission(MISSIONS[0], 'brutal') === MISSIONS[0], 'a mission scaled to Brutal is the mission as written');
  const mctx: MissionContext = { id: MISSIONS[0].id, name: 'Mission', createdAt: 0, perks: { harvestMul: 1, buildSpeedMul: 1, costMul: 1, unitHpMul: 1, powerCooldownMul: 1, extraStartCredits: 0 }, heroes: {}, extraTech: [], extraPowers: [] };
  const mission = createMissionState({ ...MISSIONS[0], difficulty: 'brutal' }, mctx);
  ok(mission.difficulty === 'normal', 'a mission spec naming Brutal plays Normal');
  mission.difficulty = 'brutal';
  ok(!brutalSide(mission, 1) && !sharpOn(mission), 'a mission never takes Brutal\'s advantages, whatever its state says');
  const planetSrc = readFileSync(join(__dirname, '../src/planet/save.ts'), 'utf8');
  ok(/const isDifficulty = [^\n]*'hard';/.test(planetSrc) && !/isDifficulty = [^\n]*brutal/.test(planetSrc), 'War for the Planet reads only Easy, Normal and Hard from a save');
  const api = readFileSync(join(__dirname, '../api/game/index.ts'), 'utf8');
  ok(/difficulty: readDifficulty\(req\.body\?\.difficulty\) \?\? 'normal'/.test(api) && /difficulty: readSkirmishDifficulty\(req\.body\?\.difficulty\),/.test(api), 'the server takes Brutal for a battle, never for a War for the Planet');
}

/** Whole battles (deep): Brutal against Hard from both seats, with Air Command on and off. */
function battles(ok: Ok): void {
  const out: string[] = [];
  let wins = 0;
  let total = 0;
  for (const air of [true, false])
    for (const [seed, d1, d0] of [
      ['b-war-1', 'brutal', 'hard'],
      ['b-war-2', 'hard', 'brutal'],
      ['b-war-3', 'brutal', 'hard'],
      ['b-war-4', 'hard', 'brutal'],
    ] as [string, Difficulty, Difficulty][]) {
      const s = play(battle(`${seed}-${air ? 'air' : 'ground'}`, d1, d0, { ...DEFAULT_SETUP, map: 'random', airCommand: air }), 36000);
      const brutalSeat = d1 === 'brutal' ? 1 : 0;
      total++;
      if (s.winner === brutalSeat) wins++;
      out.push(`${seed}${air ? ' air' : ''}: ${s.winner === null ? 'unfinished' : s.winner === brutalSeat ? 'Brutal' : 'Hard'} at ${(s.tick / 600).toFixed(1)} min`);
    }
  ok(wins >= total - 1, `Brutal beats Hard in whole battles from both seats (${wins} of ${total})`);
  console.log(`  brutal: ${out.join('; ')}`);
  // A Grand War at Brutal plays and replays.
  const g1 = play(createInitialState('b-gw', 'b-gw', { seed: 'b-gw', difficulty: 'brutal', createdAt: 0, autopilot: true, setup: GRAND_PRESETS.frontier }), 6000);
  const g2 = play(createInitialState('b-gw', 'b-gw', { seed: 'b-gw', difficulty: 'brutal', createdAt: 0, autopilot: true, setup: GRAND_PRESETS.frontier }), 6000);
  ok(JSON.stringify(g1) === JSON.stringify(g2), 'ten minutes of a Grand War at Brutal replay byte-identically');
}

/** (Deep) Air Command for Brutal: its line researched, the Airfield, Strike Fighters and the Air strike, in a Brutal mirror. */
function airPlay(ok: Ok): void {
  const seed = 'b-air-2';
  let s = createInitialState(seed, seed, { seed, difficulty: 'brutal', createdAt: 0, autopilot: true, setup: { ...DEFAULT_SETUP, map: 'random', size: 'large', pace: 'standard', airCommand: true } });
  s.autopilotDifficulty = 'brutal';
  s.players[0].credits = brutalCredits(s.players[0].credits);
  const seen = new Set<string>();
  const calls = new Set<number>();
  while (s.winner === null && s.tick < 30000) {
    // Attacks held for the first twenty minutes, so the battle lasts until the Air strike has charged
    // (it charges for four minutes after the Airfield stands).
    if (s.tick < 12000) for (const m of s.ai) {
      m.nextAttack = Math.max(m.nextAttack, 12000);
      m.nextRaid = Math.max(m.nextRaid, 12000);
    }
    // In steps of 25: the Air strike's call shows as an effect for 40 ticks.
    for (let i = 0; i < 2; i++) {
      s = processAction(s, { type: 'tick', n: 25 });
      for (const e of s.effects) if (e.kind === 'airstrike') calls.add(e.id);
    }
    for (const u of s.units) seen.add(u.kind);
    for (const b of s.buildings) seen.add(b.kind);
  }
  const ups = s.players.flatMap(p => p.upgrades ?? []);
  ok(ups.includes('jetengines'), `Brutal researches Jet engines (${ups.join(', ')})`);
  ok(seen.has('airfield') && seen.has('strikefighter'), 'Brutal builds an Airfield and fields Strike Fighters');
  const strikes = calls.size;
  ok(strikes > 0, `Brutal calls the Air strike (${strikes} times)`);
  console.log(`  brutal air: ${(s.tick / 600).toFixed(1)} min, ${[...seen].filter(k => ['airfield', 'radarstation', 'samsite', 'strikefighter', 'warhawk', 'mobilesam'].includes(k)).join(', ')}, ${strikes} air strikes`);
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Brutal: the tables', tables],
  ['Brutal: the open advantages', advantages],
  ['Brutal: the base known', baseKnown],
  ['Brutal: setups, saves and replay', setupsAndSaves],
  ['Brutal: not in the campaign', notCampaign],
  ['Brutal: a hold holds', holdKept],
  ['Brutal: whole battles against Hard', battles],
  ['Brutal: the air plan with Air Command', airPlay],
];

if (process.argv[1] && process.argv[1].endsWith('drive-brutal.ts')) {
  let n = 0;
  let f = 0;
  const pick = process.argv.indexOf('--only');
  const deep = (name: string) => name === 'Brutal: whole battles against Hard' || name === 'Brutal: the air plan with Air Command';
  const only = sections.filter(([name]) => (pick >= 0 ? name.includes(process.argv[pick + 1]) : !(process.argv.includes('--fast') && deep(name))));
  for (const [name, fn] of only) {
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
