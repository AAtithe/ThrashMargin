/**
 * Swift aircraft (setup.swiftAir, 2026-12-25; fireline-design.md build log): the switch and who has it,
 * every aircraft's speed measured off real ticks with it on and off, bombs landing where they always did,
 * the Expanse, missions, the Sonic Jet and the daily challenge left alone, saves and replay.
 * Imported by drive.ts.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { DAILY_SWIFT_FROM, dailySetup } from '../src/sim/daily';
import { onlineSetup } from '../src/sim/online';
import { airSpeedOf, swiftAirOn } from '../src/sim/research';
import { AIR_STRIKE_KIND, AVIONICS_SPEED, DEFAULT_SETUP, EXPANSE_AIR_SPEED, GRAND_PRESETS, LEGACY_SETUP, SWIFT_AIR, UNITS, isAirKind, type Owner, type SkirmishSetup, type UnitKind } from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, migrateState, normaliseSetup } from '../src/sim/state';
import type { GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const fresh = (setup: Partial<SkirmishSetup>, seed = 'swift'): GameState =>
  createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...DEFAULT_SETUP, map: 'plains', characters: false, events: false, ...setup }, difficulty: 'normal' });
const tick = (s: GameState, n: number): GameState => processAction(s, { type: 'tick', n });

/** Every computer commander switched off: these sections test the rule, not the commander. */
const quiet = (fn: (ok: Ok) => void) => (ok: Ok): void => {
  for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
  try {
    fn(ok);
  } finally {
    for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(null, o);
  }
};

function theSwitch(ok: Ok): void {
  ok(DEFAULT_SETUP.swiftAir === true && LEGACY_SETUP.swiftAir === false, 'on for a new skirmish, off in the original game');
  ok(Object.values(GRAND_PRESETS).every(p => p.swiftAir === true && normaliseSetup(p).swiftAir === true), 'on in every Grand War preset');
  ok(onlineSetup({ map: 'plains', ore: 'normal', credits: 5000, players: 2, mode: 'ffa' }).swiftAir === true, 'on in an online battle');
  ok(!('swiftAir' in normaliseSetup({})) && !('swiftAir' in normaliseSetup({ map: 'river' }, LEGACY_SETUP)), 'an older setup is left without the key');
  for (const junk of ['yes', 1, null, {}]) ok(!('swiftAir' in normaliseSetup({ swiftAir: junk as never })), `junk ${JSON.stringify(junk)} is off`);
  const raw = copy(fresh({}));
  ok(swiftAirOn(migrateState(copy(raw))!), 'a new save loads with it on');
  delete raw.setup!.swiftAir;
  ok(!swiftAirOn(migrateState(raw)!), 'a save from before it loads with it off');
  ok(dailySetup('2026-12-31').swiftAir === undefined && dailySetup(DAILY_SWIFT_FROM).swiftAir === true, 'the daily challenge changes on one whole day');
}

/** Ground covered in ten ticks, flying, by one aircraft on its own. */
function flown(kind: UnitKind, setup: Partial<SkirmishSetup>, avionics = false): number {
  let s = fresh(setup);
  s.units = [];
  if (avionics) s.players[0].upgrades = [...(s.players[0].upgrades ?? []), 'avionics'];
  const id = addUnit(s, 0, kind, 12, s.mapH / 2).id;
  s = processAction(s, { type: 'move', ids: [id], x: s.mapW - 4, y: s.mapH / 2 } as never);
  s = tick(s, 3);
  const x0 = s.units.find(u => u.id === id)!.x;
  s = tick(s, 10);
  return s.units.find(u => u.id === id)!.x - x0;
}

function speeds(ok: Ok): void {
  const kinds = (Object.keys(UNITS) as UnitKind[]).filter(k => isAirKind(k) && !UNITS[k].powerOnly);
  ok(kinds.length >= 15, `${kinds.length} kinds of aircraft`);
  for (const k of kinds) {
    const slow = flown(k, { swiftAir: false });
    const fast = flown(k, { swiftAir: true });
    ok(Math.abs(slow - UNITS[k].speed * 10) < 1e-6, `${k}: its own speed without the switch (${slow.toFixed(2)})`);
    ok(Math.abs(fast / slow - SWIFT_AIR) < 1e-6, `${k}: ${SWIFT_AIR} times as fast with it (${fast.toFixed(2)} against ${slow.toFixed(2)})`);
  }
  ok(Math.abs(flown('gunship', { swiftAir: true }, true) - UNITS.gunship.speed * SWIFT_AIR * AVIONICS_SPEED * 10) < 1e-6, 'Avionics multiplies on top');
  ok(Math.abs(flown('gunship', { swiftAir: true, map: 'expanse' }) - UNITS.gunship.speed * EXPANSE_AIR_SPEED * 10) < 1e-6, 'the Expanse keeps its own figure');
  const s = fresh({});
  ok(airSpeedOf(s, 0, AIR_STRIKE_KIND) === 1, 'the Sonic Jet keeps its speed');
  ok(airSpeedOf({ ...s, mission: { id: 'x' } as never }, 0, 'gunship') === 1, 'never in a mission');
  const tank = (swiftAir: boolean): number => {
    let g = fresh({ swiftAir });
    const id = addUnit(g, 0, 'buggy', 20, 32).id;
    g = processAction(g, { type: 'move', ids: [id], x: 40, y: 32 } as never);
    const a = tick(g, 30).units.find(u => u.id === id)!;
    return a.x * 1000 + a.y;
  };
  ok(tank(true) === tank(false), 'ground units move exactly as before');
}

/** Damage one Bomber's run does to a lone structure, from several directions. */
function runDamage(kind: UnitKind, swiftAir: boolean): number {
  let total = 0;
  for (const [dx, dy] of [[-16, 0], [16, 0], [0, -16], [0, 16], [-12, -12], [12, 9]]) {
    let s = fresh({ swiftAir });
    s.units = [];
    const b = addBuilding(s, 1, 'refinery', 31, 31);
    b.hp = 100000;
    const u = addUnit(s, 0, kind, 32 + dx, 32 + dy);
    s = processAction(s, { type: 'attack', ids: [u.id], target: b.id } as never);
    s = tick(s, 260);
    total += 100000 - s.buildings.find(x => x.id === b.id)!.hp;
  }
  return total;
}

function bombs(ok: Ok): void {
  for (const k of ['bomber', 'heavybomber', 'shadowbomber', 'firebrand'] as UnitKind[]) {
    const before = runDamage(k, false);
    const after = runDamage(k, true);
    ok(before > 0 && after / before > 0.85 && after / before < 1.15, `${k}: a run hits a structure as hard as it did (${Math.round(after)} against ${Math.round(before)})`);
  }
}

function replay(ok: Ok): void {
  const play = (through: boolean): GameState => {
    let s = createInitialState('swift-r', 'swift-r', { seed: 'swift-r', createdAt: 0, difficulty: 'hard', autopilot: true, setup: { ...DEFAULT_SETUP } });
    s.autopilotDifficulty = 'hard';
    s = tick(s, 3000);
    if (through) s = migrateState(copy(s))!;
    return tick(s, 3000);
  };
  const a = JSON.stringify(play(false));
  ok(a === JSON.stringify(play(false)), 'a battle with swift aircraft replays byte for byte');
  ok(a === JSON.stringify(play(true)), 'and through a save');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Swift aircraft: the switch', theSwitch],
  ['Swift aircraft: speeds', quiet(speeds)],
  ['Swift aircraft: bombs land where they did', quiet(bombs)],
  ['Swift aircraft: replay and saves', replay],
];
