/**
 * Round 9's sharper commander (fireline-round9-air.md, sections 3.1 and 3.2), behind
 * `setup.sharpCommander`: the toggle's defaults and migration, off writing none of its memory (off is
 * the earlier battle byte for byte: drive-size.ts pins that against the build before round 6), the
 * airlift's riders, and whole battles with it on (research at Quick, strikes and sorties, replay and a
 * save mid-battle). Run inside `npm run drive`.
 */
import { processAction } from '../src/sim/actions';
import { sharpOn } from '../src/sim/aiScale';
import { MISSIONS } from '../src/campaign/missions';
import { createMissionState } from '../src/sim/mission';
import { DEFAULT_SETUP, GRAND_PRESETS, LEGACY_SETUP, UNITS, type Difficulty, type SkirmishSetup } from '../src/sim/rules';
import { createInitialState, migrateState, normaliseSetup } from '../src/sim/state';
import type { AiMemory, GameState, MissionContext } from '../src/sim/types';
import { copy, padWith, tick } from './drive-air';

type Ok = (cond: unknown, what: string) => void;

/** The memory only the sharper commander writes. */
const NEW_MEMORY: (keyof AiMemory)[] = ['nextGunStrike', 'nextBombStrike', 'airStrikes', 'airSorties'];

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

function toggle(ok: Ok): void {
  ok(DEFAULT_SETUP.sharpCommander === true, 'DEFAULT_SETUP turns the sharper commander on');
  ok(LEGACY_SETUP.sharpCommander === false, 'LEGACY_SETUP has it off');
  ok(Object.values(GRAND_PRESETS).every(p => p.sharpCommander === false), "every Grand War preset states it off (Grand War's balance came before it)");
  ok(normaliseSetup({ map: 'plains' }).sharpCommander === false, 'a setup without the key reads as off, whatever the base');
  ok(normaliseSetup({ map: 'plains', sharpCommander: 'yes' as unknown as boolean }).sharpCommander === false, 'junk reads as off');
  ok(normaliseSetup({ map: 'plains', sharpCommander: true }).sharpCommander === true, 'exactly true reads as on');
  ok(normaliseSetup({ map: 'plains', tech: 'standard', sharpCommander: true }).sharpCommander === true, 'on with standard tech too');
  const on = battle('c9-toggle', 'hard', { ...DEFAULT_SETUP });
  const off = battle('c9-toggle', 'hard', { ...DEFAULT_SETUP, sharpCommander: false });
  ok(sharpOn(on) && !sharpOn(off), 'sharpOn follows the setup');
  ok(!sharpOn(createInitialState('c9-none', 'c9-none', { seed: 'c9-none', createdAt: 0 })), 'off in a battle with no setup');
  const raw = copy(on) as GameState & { setup: Partial<SkirmishSetup> };
  delete raw.setup.sharpCommander;
  ok(migrateState(raw)?.setup?.sharpCommander === false, 'a save from before round 9 loads with it off');
  const mctx: MissionContext = { id: MISSIONS[0].id, name: 'Mission', createdAt: 0, perks: { harvestMul: 1, buildSpeedMul: 1, costMul: 1, unitHpMul: 1, powerCooldownMul: 1, extraStartCredits: 0 }, heroes: {}, extraTech: [], extraPowers: [] };
  const mission = createMissionState(MISSIONS[0], mctx);
  mission.setup = { ...DEFAULT_SETUP };
  ok(!sharpOn(mission), 'never in a campaign mission, whatever its setup says');
}

function offWritesNothing(ok: Ok): void {
  let wrote = '';
  play(battle('c9-off', 'hard', { ...DEFAULT_SETUP, sharpCommander: false }), 12000, s => {
    for (const m of s.ai) for (const k of NEW_MEMORY) if (m[k] !== undefined && !wrote) wrote = `${k} at tick ${s.tick}`;
    // Quick is unpaced: before round 9 no commander saved for research there.
    for (const m of s.ai) if (m.researchFor !== undefined && !wrote) wrote = `researchFor at tick ${s.tick}`;
  });
  ok(!wrote, `off: twenty minutes of Hard against Hard write none of the sharper commander's memory${wrote ? ` (${wrote})` : ''}`);
}

/** The airlift (aiAir.ts airlift): riders the Troop Carrier can take, so tanks idle nearer the pad are passed over. */
function airlift(ok: Ok): void {
  const seed = 'c9-airlift';
  let s = copy(createInitialState(seed, seed, { seed, createdAt: 0, difficulty: 'hard', setup: { map: 'plains', tech: 'advanced', credits: 10000, sharpCommander: true } }));
  s.units = s.units.filter(u => u.owner !== 0);
  for (const m of s.ai) {
    m.nextAttack = 1e9;
    m.nextRaid = 1e9;
  }
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  padWith(s, 0, hq.x + 4, hq.y, ['gunship', 'gunship']);
  s.ai[1].nextAirlift = 0;
  s.setup = { ...s.setup!, adaptive: false };
  let lifted = 0;
  let wrong = '';
  for (let k = 0; k < 400 && lifted < 4; k++) {
    s = tick(s, 50);
    const lift = s.ai[1].airlift;
    if (lift && !wrong) for (const u of s.units) if (lift.ids.includes(u.id) && UNITS[u.kind].category !== 'infantry') wrong = `${u.kind} chosen at tick ${s.tick}`;
    for (const c of s.units) if (c.owner === 1 && c.kind === 'carrier') lifted = Math.max(lifted, c.carried?.length ?? 0);
  }
  ok(!wrong, `the airlift chooses infantry only${wrong ? ` (${wrong})` : ''}`);
  ok(lifted >= 4, `on Hard, with tanks idle at home too, the computer loads a Troop Carrier (${lifted} aboard at most)`);
}

/** Whole battles with it on: research at Quick, strikes and sorties, a finish, replay and a save. */
function battles(ok: Ok): void {
  const summary: string[] = [];
  let upgrades = 0;
  let missions = 0;
  for (const [seed, d] of [['c9-hard-1', 'hard'], ['c9-hard-2', 'hard'], ['c9-normal-1', 'normal']] as [string, Difficulty][]) {
    // The battles round 9 measured: Infantry Command (round 10) changes how they go, and its own whole
    // battles are drive-infantry.ts's (its commander is the round's section 3). Armour Command (round 11)
    // likewise; its whole battles are drive-armour.ts's. Naval Command (round 12) likewise.
    const s = play(battle(seed, d, { ...DEFAULT_SETUP, infantryCommand: false, armourCommand: false, navalCommand: false }), 36000);
    ok(s.winner !== null, `${seed}: ${d} against ${d} at Quick finishes (${s.winner === null ? 'unfinished' : `side ${s.winner} at ${(s.tick / 600).toFixed(1)} min`})`);
    const ups = s.players.reduce((a, p) => a + (p.upgrades ?? []).length, 0);
    const flown = s.ai.reduce((a, m) => a + (m.airStrikes ?? 0) + (m.airSorties ?? 0), 0);
    upgrades += ups;
    missions += flown;
    summary.push(`${seed} ${(s.tick / 600).toFixed(1)} min, ${ups} upgrades, ${flown} strikes and sorties`);
  }
  ok(upgrades > 0, `research at Quick: upgrades researched across the battles (${upgrades})`);
  ok(missions > 0, `aircraft fly strikes and sorties (${missions})`);
  console.log(`  sharper commander: ${summary.join('; ')}`);

  // Replay, and a save at minute ten that loads as the same battle and plays on exactly.
  const a = play(battle('c9-replay', 'hard', { ...DEFAULT_SETUP }), 6000);
  const b = play(battle('c9-replay', 'hard', { ...DEFAULT_SETUP }), 6000);
  ok(JSON.stringify(a) === JSON.stringify(b), 'a battle with it on replays byte-identically');
  const m = migrateState(copy(a));
  ok(!!m && JSON.stringify(m) === JSON.stringify(a), 'a save at minute ten loads as the same battle');
  if (m) ok(JSON.stringify(play(m, 9000)) === JSON.stringify(play(a, 9000)), 'and plays on exactly');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Sharper commander: the toggle', toggle],
  ['Sharper commander: off writes none of its memory', offWritesNothing],
  ['Sharper commander: the airlift takes infantry', airlift],
  ['Sharper commander: whole battles', battles],
];
