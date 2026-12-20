/**
 * Air Command (round 9; setup.airCommand, src/sim/aircommand.ts, fireline-round9-air.md section 2):
 * the harness sections. Each rule is proved by what happens in the simulation. Imported by drive.ts,
 * so its assertions count in the main totals; the whole computer battle is a deep section.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { airCount, airRoom, jetRoom, launchAircraft, launchAirStrike, padSpot, weaponAt } from '../src/sim/air';
import { airCommandOn, airSuperiorityMul, jamMulAt, padSlotsOf, radarContacts, radarSees } from '../src/sim/aircommand';
import { canAttack, canQueue } from '../src/sim/commands';
import { linesFor } from '../src/sim/fortify';
import { powerProblem } from '../src/sim/mission';
import { doctrineProblem, researchProblem } from '../src/sim/research';
import {
  AIR_COMMAND_GATES,
  AIR_COMMAND_KINDS,
  AIR_MENU,
  AIR_STRIKE_KIND,
  AIR_STRIKE_LOADS,
  AIR_STRIKE_PLANES,
  AIR_SUPERIORITY_DAMAGE,
  AIRFIELD_REARM,
  AIRFIELD_SLOTS,
  BATTLE_LINES,
  BUILD_MENU,
  BUILDINGS,
  DAMAGE_VS,
  DEFAULT_SETUP,
  HELIPAD_SLOTS,
  JAM_DAMAGE,
  JAM_RADIUS,
  LEGACY_SETUP,
  LINES,
  POWERS,
  RADAR_RANGE,
  SKIRMISH_POWERS,
  UNITS,
  UPGRADES,
  VEHICLE_MENU,
  GRAND_PRESETS,
  type BuildingKind,
  type Owner,
  type SkirmishSetup,
  type UnitKind,
  type UpgradeId,
} from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, migrateState, normaliseSetup, researchGateOf, researchMissing, techAllowed, unlocked } from '../src/sim/state';
import type { GameState, Unit } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const ON: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', research: 'lines', credits: 50000, airCommand: true };
const OFF: Partial<SkirmishSetup> = { ...ON, airCommand: false };
const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const fresh = (setup: Partial<SkirmishSetup> = ON, seed = 'aircmd', autopilot = false, difficulty: 'easy' | 'normal' | 'hard' = 'normal'): GameState =>
  createInitialState(seed, seed, { seed, createdAt: 0, setup, autopilot, difficulty });
function tick(s: GameState, n = 1): GameState {
  for (let left = n; left > 0; left -= 500) s = processAction(s, { type: 'tick', n: Math.min(500, left) });
  return s;
}
const unitIn = (s: GameState, id: number) => s.units.find(u => u.id === id);

/** Every computer commander switched off: these sections test the rules, not the commander. */
function quiet(fn: (ok: Ok) => void): (ok: Ok) => void {
  return ok => {
    for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
    try {
      fn(ok);
    } finally {
      for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(null, o);
    }
  };
}

/** A clear arena on a plains map: no starting units, the whole map scouted. */
function arena(setup: Partial<SkirmishSetup> = ON): GameState {
  const s = fresh(setup, 'aircmd-arena');
  s.units = [];
  s.explored = '1'.repeat(s.mapW * s.mapH);
  return s;
}
const mid = (s: GameState) => ({ x: Math.floor(s.mapW / 2), y: Math.floor(s.mapH / 2) });
const AIR_RESEARCH: UpgradeId[] = ['jetengines', 'radar', 'airsuperiority', 'ewarfare'];
/** Every structure the Air Command kinds and the older aircraft ask for, in a row along the top. */
function standAll(s: GameState, owner: Owner = 0, y = 4): void {
  let x = 4;
  for (const k of ['power', 'power', 'power', 'power', 'refinery', 'barracks', 'factory', 'uplink', 'techcentre', 'helipad', 'researchlab'] as BuildingKind[]) {
    addBuilding(s, owner, k, x, y);
    x += BUILDINGS[k].w + 1;
  }
}

/** An aircraft hovering in place: launched from a pad and then moved, its order idle. */
function hover(s: GameState, owner: Owner, kind: UnitKind, pad: ReturnType<typeof addBuilding>, x: number, y: number): Unit {
  const a = addUnit(s, owner, kind, pad.x + 1, pad.y + 1);
  launchAircraft(s, a, pad);
  a.x = x;
  a.y = y;
  a.order = { type: 'idle' };
  a.stance = 'hold';
  return a;
}

function setup(ok: Ok): void {
  ok(DEFAULT_SETUP.airCommand === true, 'a new skirmish has Air Command on');
  ok(LEGACY_SETUP.airCommand === false, 'the legacy setup has it off');
  ok(Object.values(GRAND_PRESETS).every(p => p.airCommand === true), 'every Grand War preset has it on');
  ok(normaliseSetup({ map: 'plains', tech: 'advanced', research: 'lines' }).airCommand === false, 'a setup without the key reads as off, whatever the base');
  ok(normaliseSetup({ ...DEFAULT_SETUP }).airCommand === true, 'the default setup keeps it on');
  ok(normaliseSetup({ ...DEFAULT_SETUP, airCommand: 'yes' as never }).airCommand === false, 'anything but true reads as off');
  ok(normaliseSetup({ ...DEFAULT_SETUP, tech: 'standard' }).airCommand === false, 'standard tech never has it');
  ok(normaliseSetup({ ...DEFAULT_SETUP, research: 'classic' }).airCommand === false, 'classic research never has it (it is a development line)');
  const s = fresh();
  ok(airCommandOn(s), 'on in a skirmish set up with it');
  ok(!airCommandOn(fresh(OFF)), 'off when turned off');
  for (const k of AIR_COMMAND_KINDS) {
    ok(techAllowed(s, 0, k), `${k}: allowed with Air Command`);
    ok(!techAllowed(fresh(OFF), 0, k), `${k}: refused without it`);
  }
  const m = fresh();
  m.mission = {} as GameState['mission'];
  ok(!airCommandOn(m), 'never in a mission');
  ok(linesFor(s).includes('aircommand'), 'the Air Command line is in the battle');
  ok(!linesFor(fresh(OFF)).includes('aircommand'), 'and not without it');
  ok(!(LINES as Record<string, unknown>)['aircommand'], 'never one of the five standing development lines (the computer researches those)');
  ok(BATTLE_LINES.aircommand.marks.join() === 'jetengines,radar' && BATTLE_LINES.aircommand.fork.join() === 'airsuperiority,ewarfare', 'Jet engines, Radar networks, then the doctrine fork');
  ok(UPGRADES.jetengines.cost === 2500 && UPGRADES.radar.cost === 3500 && UPGRADES.airsuperiority.cost === 4500 && UPGRADES.ewarfare.cost === 4500, 'marks cost 2500, 3500 and 4500');
  ok(SKIRMISH_POWERS.airstrike === 'airfield' && POWERS.airstrike.cooldown === 2400, 'the Airfield grants the Air strike, four minutes to charge');
  // An older save loads with it off.
  const raw = copy(s) as unknown as { setup: Record<string, unknown> };
  delete raw.setup.airCommand;
  const back = migrateState(raw)!;
  ok(back && back.setup!.airCommand === false && !airCommandOn(back), 'an older save loads with it off');
  // The new items close every list, so no older item moves or loses its hotkey.
  ok(JSON.stringify(BUILD_MENU.slice(-11, -8)) === JSON.stringify(['airfield', 'radarstation', 'samsite']), "the three structures close the Structures list, before the Infantry School, the Armour Works and Naval Command's two, and production chains' four");
  ok(VEHICLE_MENU[VEHICLE_MENU.length - 5] === 'mobilesam', "the Mobile SAM closes the Vehicles list, before Armour Command's four");
  // Round two (fireline-maps-island-expanse-2.md) appends its airlift after them.
  ok(JSON.stringify(AIR_MENU.slice(-5, -2)) === JSON.stringify(['strikefighter', 'warhawk', 'jammer']) && JSON.stringify(AIR_MENU.slice(-2)) === JSON.stringify(['lifter', 'blackhawk']), 'the three aircraft follow the older ones, and round two\'s airlift closes the Air list');
  ok(researchProblem(fresh(OFF), 0, 'jetengines') === 'Not in this battle', 'Air Command research is refused without the toggle');
}

const gating = quiet((ok: Ok) => {
  const s = arena();
  standAll(s);
  const p = s.players[0];
  p.upgrades = [];
  // The older aircraft wait for their research.
  for (const [k, id] of Object.entries(AIR_COMMAND_GATES) as [UnitKind, UpgradeId][]) {
    if (!techAllowed(s, 0, k)) continue;
    ok(researchGateOf(s, k) === id && researchMissing(s, 0, k) === id, `${k}: waits for ${id}`);
  }
  ok(!canQueue(s, 0, 'air', 'bomber'), 'a Bomber is refused before Air frames');
  const q0 = processAction(s, { type: 'queue', category: 'air', kind: 'bomber' } as never);
  ok(q0 === s, 'the refused queue returns the same state');
  ok(!canQueue(s, 0, 'air', 'interceptor'), 'an Interceptor is refused before Jet engines');
  ok(processAction(s, { type: 'queue', category: 'air', kind: 'interceptor' } as never) === s, 'and that refusal returns the same state');
  for (const k of ['gunship', 'reconplane', 'carrier'] as UnitKind[]) ok(canQueue(s, 0, 'air', k), `${k}: stays open`);
  ok(!unlocked(s, 0, 'airfield') && processAction(s, { type: 'queue', category: 'building', kind: 'airfield' } as never) === s, 'the Airfield waits for Jet engines');
  p.upgrades = ['airframes'];
  ok(canQueue(s, 0, 'air', 'bomber'), 'Air frames: the Bomber opens');
  p.upgrades = ['airframes', 'jetengines'];
  ok(canQueue(s, 0, 'air', 'interceptor') && unlocked(s, 0, 'airfield'), 'Jet engines: the Interceptor and the Airfield open');
  ok(!unlocked(s, 0, 'radarstation') && !unlocked(s, 0, 'samsite') && !unlocked(s, 0, 'mobilesam') && !unlocked(s, 0, 'warhawk'), 'Radar networks kinds stay shut');
  ok(!canQueue(s, 0, 'air', 'strikefighter'), 'no Strike Fighter without an Airfield');
  p.upgrades.push('radar');
  ok(unlocked(s, 0, 'radarstation') && unlocked(s, 0, 'samsite') && unlocked(s, 0, 'mobilesam') && unlocked(s, 0, 'warhawk'), 'Radar networks: the Radar Station, SAM Site, Mobile SAM and Warhawk open');
  ok(!unlocked(s, 0, 'jammer'), 'the Jammer waits for Electronic warfare');
  // Toggle off: the older aircraft open as before.
  const o = arena(OFF);
  standAll(o);
  o.players[0].upgrades = [];
  ok(canQueue(o, 0, 'air', 'bomber') && canQueue(o, 0, 'air', 'interceptor'), 'without Air Command the Bomber and Interceptor need no research');
  ok(researchGateOf(o, 'bomber') === null, 'and no research gate is read');
  // Point Defence keeps its doctrine through the generic gate.
  const f = arena({ ...ON, fortification: true } as Partial<SkirmishSetup>);
  standAll(f);
  f.players[0].upgrades = [];
  if (techAllowed(f, 0, 'pointdefence')) {
    ok(!unlocked(f, 0, 'pointdefence') && researchMissing(f, 0, 'pointdefence') === 'pointdef', 'Point Defence still waits for its doctrine');
    ok(processAction(f, { type: 'queue', category: 'building', kind: 'pointdefence' } as never) === f, 'refused with the same state');
    f.players[0].upgrades = ['pointdef'];
    ok(unlocked(f, 0, 'pointdefence'), 'and opens with it');
  }
  // The doctrine fork: one of the two, after Radar networks.
  const d = arena();
  standAll(d);
  d.players[0].upgrades = ['jetengines'];
  ok(researchProblem(d, 0, 'airsuperiority') !== null, 'the doctrine waits for Radar networks');
  d.players[0].upgrades = ['jetengines', 'radar'];
  ok(doctrineProblem(d, 0, 'aircommand', 'airsuperiority') === null, 'then a doctrine may be chosen');
  const chose = processAction(d, { type: 'doctrine', line: 'aircommand', branch: 'ewarfare' } as never);
  ok(chose !== d && chose.players[0].doctrines?.aircommand === 'ewarfare', 'Electronic warfare chosen');
  ok(researchProblem(chose, 0, 'airsuperiority') === 'Doctrine closed' && researchProblem(chose, 0, 'ewarfare') === null, 'the other doctrine closes; its own may be researched');
  const res = processAction(chose, { type: 'research', upgrade: 'ewarfare' } as never);
  ok(res !== chose && res.players[0].research?.id === 'ewarfare', 'and research starts');
});

const airfield = quiet((ok: Ok) => {
  const s = arena();
  const c = mid(s);
  s.players[0].upgrades = ['jetengines', 'radar', 'ewarfare', 'airframes'];
  standAll(s);
  const af = addBuilding(s, 0, 'airfield', c.x - 10, c.y);
  ok(padSlotsOf(af) === AIRFIELD_SLOTS && AIRFIELD_SLOTS === 4, 'an Airfield serves four');
  const pads = s.buildings.filter(b => b.owner === 0 && b.kind === 'helipad');
  ok(airRoom(s, 0) === AIRFIELD_SLOTS + HELIPAD_SLOTS * pads.length, 'its places join the Helipads\'');
  ok(jetRoom(s, 0) === AIRFIELD_SLOTS, 'and all four take jets');
  // Four jets on it, each on its own spot.
  const jets: Unit[] = [];
  for (let i = 0; i < 4; i++) {
    const j = addUnit(s, 0, 'strikefighter', af.x + 1, af.y + 1);
    launchAircraft(s, j, af);
    jets.push(j);
  }
  ok(jets.every(j => j.pad === af.id), 'four Strike Fighters based on it');
  const spots = new Set(jets.map(j => `${padSpot(s, af, j).x},${padSpot(s, af, j).y}`));
  ok(spots.size === 4, 'each on its own spot');
  ok(jetRoom(s, 0) === 0 && !canQueue(s, 0, 'air', 'strikefighter'), 'a fifth jet is refused while the Airfield is full');
  ok(processAction(s, { type: 'queue', category: 'air', kind: 'jammer' } as never) === s, 'refused with the same state');
  ok(canQueue(s, 0, 'air', 'gunship') === (airRoom(s, 0) > 0), 'a Helipad aircraft still fits on the Helipad');
  // A jet launched from a Helipad's line is based on an Airfield; none free, it belongs to no pad.
  const s2 = arena();
  s2.players[0].upgrades = ['jetengines'];
  const hp = addBuilding(s2, 0, 'helipad', c.x - 4, c.y + 6);
  const af2 = addBuilding(s2, 0, 'airfield', c.x + 6, c.y + 6);
  const j2 = addUnit(s2, 0, 'strikefighter', hp.x + 1, hp.y + 1);
  launchAircraft(s2, j2, hp);
  ok(j2.pad === af2.id, 'a jet never bases on a Helipad: it goes to the Airfield');
  const g2 = addUnit(s2, 0, 'gunship', af2.x + 1, af2.y + 1);
  launchAircraft(s2, g2, af2);
  ok(g2.pad === af2.id, 'a Gunship may base on an Airfield');
  ok(airCount(s2, 0) === 2, 'both counted');
  // Rearms faster, mends faster.
  const rearmTicks = (kind: 'helipad' | 'airfield'): { ticks: number; mended: number } => {
    const t = arena();
    t.players[0].upgrades = ['jetengines'];
    for (let i = 0; i < 4; i++) addBuilding(t, 0, 'power', 4 + i * 3, 4);
    const pad = addBuilding(t, 0, kind, c.x, c.y);
    const g = addUnit(t, 0, 'gunship', pad.x + 1, pad.y + 1);
    launchAircraft(t, g, pad);
    g.ammo = 0;
    g.hp = 100;
    let x = t;
    let n = 0;
    while ((unitIn(x, g.id)!.ammo ?? 0) < 6 && n < 2000) {
      x = tick(x, 1);
      n++;
    }
    return { ticks: n, mended: unitIn(x, g.id)!.hp - 100 };
  };
  const atPad = rearmTicks('helipad');
  const atField = rearmTicks('airfield');
  ok(atField.ticks < atPad.ticks && Math.abs(atField.ticks / atPad.ticks - AIRFIELD_REARM) < 0.12, `an Airfield rearms in about ${AIRFIELD_REARM * 100}% of the time (${atField.ticks} against ${atPad.ticks} ticks)`);
  ok(atField.mended > 0 && atPad.mended >= 0 && atField.mended / Math.max(1, atField.ticks) > atPad.mended / Math.max(1, atPad.ticks), `and mends faster (${atField.mended} hp in ${atField.ticks} ticks against ${atPad.mended} in ${atPad.ticks})`);
  // A rally point and production line.
  ok(processAction(s, { type: 'rally', id: af.id, x: c.x, y: c.y + 5 } as never) !== s, 'an Airfield takes a rally point');
});

const radar = quiet((ok: Ok) => {
  const s = arena();
  const c = mid(s);
  s.players[0].upgrades = ['jetengines', 'radar'];
  for (let i = 0; i < 4; i++) addBuilding(s, 0, 'power', 4 + i * 3, 4);
  const r = addBuilding(s, 0, 'radarstation', c.x, c.y);
  const pad1 = addBuilding(s, 1, 'helipad', c.x + 30, c.y + 20);
  const near = hover(s, 1, 'gunship', pad1, c.x + 1 + 15, c.y + 1);
  const far = hover(s, 1, 'gunship', pad1, c.x + 1 + RADAR_RANGE + 3, c.y + 1);
  const tank = addUnit(s, 1, 'tank', c.x + 1 + 12, c.y + 4);
  ok(radarSees(s, near, 0), `an enemy aircraft 15 tiles out shows on radar (range ${RADAR_RANGE})`);
  ok(!radarSees(s, far, 0), 'one beyond the range does not');
  ok(!radarSees(s, tank, 0), 'a ground unit never does');
  ok(radarContacts(s, 0).some(u => u.id === near.id) && !radarContacts(s, 0).some(u => u.id === tank.id), 'its contacts list the aircraft only');
  ok(!radarSees(s, near, 1), 'it shows only to its own side');
  // Without power it sees nothing.
  const dark = copy(s);
  dark.buildings = dark.buildings.filter(b => b.kind !== 'power');
  ok(!radarSees(dark, unitIn(dark, near.id)!, 0), 'unpowered, it sees nothing');
  // Stealth stays hidden.
  if (UNITS.shadowbomber) {
    const sb = hover(s, 1, 'shadowbomber', pad1, c.x + 5, c.y + 1);
    ok(!radarSees(s, sb, 0), 'a Shadow Bomber never shows');
  }
  // A Jammer over the Radar Station blinds it.
  const j = copy(s);
  const af1 = addBuilding(j, 1, 'airfield', c.x + 30, c.y - 20);
  const jam = hover(j, 1, 'jammer', af1, c.x + 2, c.y + 2);
  ok(jam.order.type !== 'rearm', 'the Jammer is aloft');
  ok(!radarSees(j, unitIn(j, near.id)!, 0), 'a Jammer over the Radar Station blinds it');
  ok(!radarContacts(j, 0).length, 'it sees nothing at all');
  // The warning.
  const w = tick(s, 20);
  ok(w.log.some(l => /Radar: enemy aircraft/.test(l.text)), 'side 0 is warned of enemy aircraft on radar');
  ok(r.kind === 'radarstation', 'the Radar Station stands');
});

const sam = quiet((ok: Ok) => {
  const s0 = arena();
  const c = mid(s0);
  for (let i = 0; i < 4; i++) addBuilding(s0, 1, 'power', s0.mapW - 16 + i * 3, s0.mapH - 6);
  const site = addBuilding(s0, 1, 'samsite', c.x, c.y);
  const pad0 = addBuilding(s0, 0, 'helipad', c.x - 30, c.y - 20);
  const g = hover(s0, 0, 'gunship', pad0, c.x + 1 - 10.5, c.y + 1);
  const hp0 = g.hp;
  let s = tick(s0, 60);
  const hit = hp0 - (unitIn(s, g.id)?.hp ?? 0);
  ok(hit > 0, `a SAM Site reaches a Gunship 10.5 tiles out (${hit} damage)`);
  ok(hit >= Math.round(BUILDINGS.samsite.weapon!.damage * DAMAGE_VS.aamissile.aircraft * 0.9), 'a heavy hit');
  const s1 = arena();
  for (let i = 0; i < 4; i++) addBuilding(s1, 1, 'power', s1.mapW - 16 + i * 3, s1.mapH - 6);
  addBuilding(s1, 1, 'samsite', c.x, c.y);
  const pad1 = addBuilding(s1, 0, 'helipad', c.x - 30, c.y - 20);
  const g1 = hover(s1, 0, 'gunship', pad1, c.x + 1 - 12.5, c.y + 1);
  s = tick(s1, 60);
  ok(unitIn(s, g1.id)?.hp === g1.hp, 'one 12.5 tiles out is out of reach');
  const s2 = arena();
  for (let i = 0; i < 4; i++) addBuilding(s2, 1, 'power', s2.mapW - 16 + i * 3, s2.mapH - 6);
  addBuilding(s2, 1, 'samsite', c.x, c.y);
  const t = addUnit(s2, 0, 'rifleman', c.x - 1.5, c.y + 1);
  t.stance = 'hold';
  s = tick(s2, 100);
  ok(unitIn(s, t.id)?.hp === UNITS.rifleman.hp, 'a rifleman beside it is never fired on (air only)');
  // The Mobile SAM: range 9, aircraft only.
  const m0 = arena();
  const pad2 = addBuilding(m0, 1, 'helipad', c.x + 30, c.y + 20);
  const ms = addUnit(m0, 0, 'mobilesam', c.x + 0.5, c.y + 0.5);
  const g2 = hover(m0, 1, 'gunship', pad2, c.x + 0.5 + 8.5, c.y + 0.5);
  const g3 = hover(m0, 1, 'gunship', pad2, c.x + 0.5 - 10.5, c.y + 0.5);
  const rf = addUnit(m0, 1, 'rifleman', c.x + 0.5, c.y + 3.5);
  rf.stance = 'hold';
  s = tick(m0, 60);
  ok((unitIn(s, g2.id)?.hp ?? 0) < g2.hp, 'a Mobile SAM reaches 8.5 tiles');
  ok(unitIn(s, g3.id)?.hp === g3.hp, 'not 10.5');
  ok(!canAttack(m0, 0, [ms.id], rf.id), 'and may not be sent at a ground unit');
  ok(UNITS.mobilesam.category === 'vehicle' && UNITS.mobilesam.weapon!.range === 9, 'a ground vehicle with range 9');
});

const strikeFighter = quiet((ok: Ok) => {
  const s0 = arena();
  const c = mid(s0);
  s0.players[0].upgrades = ['jetengines'];
  const af = addBuilding(s0, 0, 'airfield', c.x - 12, c.y);
  const f = addUnit(s0, 0, 'strikefighter', af.x + 1, af.y + 1);
  launchAircraft(s0, f, af);
  const pad1 = addBuilding(s0, 1, 'helipad', c.x + 30, c.y + 20);
  const g = hover(s0, 1, 'gunship', pad1, c.x + 2, c.y + 1);
  const tank = addUnit(s0, 1, 'tank', c.x + 2.5, c.y + 6.5);
  tank.stance = 'hold';
  ok(weaponAt(s0, f, { unit: g })?.kind === 'aamissile', 'at an aircraft it fires its air-to-air missiles');
  ok(weaponAt(s0, f, { unit: tank })?.kind === 'rocket', 'at the ground its rockets');
  ok(canAttack(s0, 0, [f.id], g.id) && canAttack(s0, 0, [f.id], tank.id), 'it may be sent at either');
  let s = processAction(s0, { type: 'attack', ids: [f.id], target: g.id } as never);
  s = tick(s, 120);
  ok((unitIn(s, g.id)?.hp ?? 0) < g.hp, 'it hurts the Gunship');
  let t = processAction(s0, { type: 'attack', ids: [f.id], target: tank.id } as never);
  t = tick(t, 120);
  ok((unitIn(t, tank.id)?.hp ?? 0) < tank.hp, 'and the tank');
  ok(UNITS.strikefighter.speed > UNITS.gunship.speed, 'faster than a Gunship');
  // Air superiority: a fifth more.
  const sup = copy(s0);
  sup.players[0].upgrades = ['jetengines', 'radar', 'airsuperiority'];
  ok(airSuperiorityMul(sup, unitIn(sup, f.id)!) === AIR_SUPERIORITY_DAMAGE && airSuperiorityMul(s0, f) === 1, `Air superiority: Strike Fighters hit ${AIR_SUPERIORITY_DAMAGE}x`);
  const gs = addUnit(sup, 0, 'gunship', c.x, c.y);
  ok(airSuperiorityMul(sup, gs) === 1, 'not a Gunship');
  const hurt = (st: GameState): number => {
    const x = tick(processAction(st, { type: 'attack', ids: [f.id], target: tank.id } as never), 120);
    return tank.hp - (unitIn(x, tank.id)?.hp ?? 0);
  };
  const plain = hurt(s0);
  const more = hurt(sup);
  ok(more > plain, `with Air superiority it does more (${more} against ${plain})`);
});

const warhawk = quiet((ok: Ok) => {
  ok(UNITS.warhawk.hp > UNITS.gunship.hp && UNITS.warhawk.speed < UNITS.gunship.speed, 'tougher and slower than a Gunship');
  const fight = (kind: UnitKind, target: UnitKind): number => {
    const s0 = arena();
    const c = mid(s0);
    s0.players[0].upgrades = ['jetengines', 'radar'];
    const pad = addBuilding(s0, 0, 'helipad', c.x - 12, c.y);
    const a = addUnit(s0, 0, kind, pad.x + 1, pad.y + 1);
    launchAircraft(s0, a, pad);
    const v = addUnit(s0, 1, target, c.x + 0.5, c.y + 0.5);
    v.stance = 'hold';
    v.hp = 99999;
    const s = tick(processAction(s0, { type: 'attack', ids: [a.id], target: v.id } as never), 200);
    return 99999 - (unitIn(s, v.id)?.hp ?? 0);
  };
  const wTank = fight('warhawk', 'tank');
  const gTank = fight('gunship', 'tank');
  const wInf = fight('warhawk', 'rifleman');
  ok(wTank > gTank, `against a tank the Warhawk does more than a Gunship (${wTank} against ${gTank})`);
  ok(wTank > wInf * 2, `and far more than against infantry (${wTank} against ${wInf})`);
});

const jammer = quiet((ok: Ok) => {
  const s0 = arena();
  const c = mid(s0);
  for (let i = 0; i < 4; i++) addBuilding(s0, 1, 'power', s0.mapW - 16 + i * 3, s0.mapH - 6);
  addBuilding(s0, 1, 'samsite', c.x, c.y);
  s0.players[0].upgrades = ['jetengines', 'radar', 'ewarfare'];
  const af = addBuilding(s0, 0, 'airfield', c.x - 30, c.y - 20);
  const pad = addBuilding(s0, 0, 'helipad', c.x - 30, c.y + 20);
  const g = hover(s0, 0, 'warhawk', pad, c.x + 1, c.y + 3);
  g.hp = 99999;
  const plainHit = (st: GameState): number => {
    let x = st;
    for (let i = 0; i < 120; i++) {
      x = tick(x, 1);
      const u = unitIn(x, g.id)!;
      if (u.hp < 99999) return 99999 - u.hp;
    }
    return 0;
  };
  const free = plainHit(s0);
  const jammed = copy(s0);
  const j = hover(jammed, 0, 'jammer', af, c.x + 1, c.y + 5.5);
  ok(jamMulAt(jammed, 1, c.x + 1, c.y + 1) === JAM_DAMAGE, `inside an enemy Jammer's ${JAM_RADIUS}-tile field anti-air hits for ${JAM_DAMAGE}`);
  ok(jamMulAt(jammed, 1, c.x + 1 + JAM_RADIUS + 3, c.y + 3) === 1, 'outside it, in full');
  ok(jamMulAt(jammed, 0, c.x + 1, c.y + 1) === 1, 'never its own side');
  const hit = plainHit(jammed);
  ok(free > 0 && hit > 0 && Math.abs(hit / free - JAM_DAMAGE) < 0.05, `the SAM's hit falls to ${JAM_DAMAGE} (${hit} against ${free})`);
  const parked = copy(jammed);
  unitIn(parked, j.id)!.order = { type: 'rearm', pad: af.id };
  ok(jamMulAt(parked, 1, c.x + 1, c.y + 1) === 1, 'a Jammer parked on its Airfield jams nothing');
  ok(!UNITS.jammer.weapon && !canAttack(jammed, 0, [j.id], s0.buildings.find(b => b.kind === 'samsite')!.id), 'unarmed: it cannot attack');
  // Without Air Command nothing is jammed.
  const off = arena(OFF);
  ok(jamMulAt(off, 1, c.x, c.y) === 1, 'without Air Command, 1');
});

const airStrike = quiet((ok: Ok) => {
  const build = (): { s: GameState; tank: Unit } => {
    const s = arena();
    const c = mid(s);
    s.players[0].upgrades = ['jetengines'];
    addBuilding(s, 0, 'airfield', 8, c.y);
    const tank = addUnit(s, 1, 'tank', c.x + 0.5, c.y + 0.5);
    tank.stance = 'hold';
    return { s: tick(s, 1), tank };
  };
  const { s: s0, tank } = build();
  const c = mid(s0);
  ok(s0.powers?.[0]?.airstrike !== undefined, 'an Airfield grants the Air strike');
  ok(powerProblem(s0, 0, 'airstrike', c.x, c.y) !== null, 'charging: refused');
  ok(processAction(s0, { type: 'power', power: 'airstrike', x: c.x, y: c.y } as never) === s0, 'the refusal returns the same state');
  const ready = copy(s0);
  ready.powers![0].airstrike = 0;
  ok(powerProblem(ready, 0, 'airstrike', c.x, c.y) === null, 'charged: it may be called');
  const blind = copy(ready);
  blind.explored = '0'.repeat(blind.mapW * blind.mapH);
  ok(powerProblem(blind, 0, 'airstrike', c.x, c.y) === 'The Air strike needs ground you have scouted', 'never over unscouted ground');
  ok(processAction(blind, { type: 'power', power: 'airstrike', x: c.x, y: c.y } as never) === blind, 'refused with the same state');
  const none = arena();
  none.powers = none.powers ?? [{}, {}];
  ok(powerProblem(none, 0, 'airstrike', c.x, c.y) !== null, 'no Airfield, no Air strike');
  const run = (): GameState => {
    let x = processAction(copy(ready), { type: 'power', power: 'airstrike', x: c.x + 0.5, y: c.y + 0.5 } as never);
    return x;
  };
  const after = run();
  const planes = after.units.filter(u => u.sortie);
  // Round two: Sonic Jets, three abreast, so the outer ones start up to their spread off the edge.
  ok(planes.length === AIR_STRIKE_PLANES && planes.every(u => u.kind === AIR_STRIKE_KIND && u.ammo === AIR_STRIKE_LOADS && u.pad === 0), `${AIR_STRIKE_PLANES} Sonic Jets on a strike run, ${AIR_STRIKE_LOADS} bombs each`);
  ok(planes.every(u => u.x <= 2 || u.y <= 2 || u.x >= after.mapW - 2 || u.y >= after.mapH - 2), 'they come in from a map edge (the one nearest the base)');
  ok((after.powers![0].airstrike ?? 0) === POWERS.airstrike.cooldown, 'the power goes back on its cooldown');
  ok(airCount(after, 0) === 0, 'they take no aircraft place');
  ok(!canAttack(after, 0, [planes[0].id], tank.id), 'and take no orders');
  let x = after;
  let gone = -1;
  for (let i = 0; i < 1200; i++) {
    x = tick(x, 1);
    if (!x.units.some(u => u.sortie)) {
      gone = x.tick;
      break;
    }
  }
  const left = unitIn(x, tank.id);
  ok(!left || left.hp < tank.hp, `the strafing pass hurt the tank (${left ? tank.hp - left.hp : 'destroyed'})`);
  ok(gone > 0, `the fighters leave the map after one pass (${gone - after.tick} ticks)`);
  ok(x.players[0].stats.lost === after.players[0].stats.lost, 'leaving counts as no loss');
  // Exact replay.
  let y = run();
  let z = run();
  for (let i = 0; i < 400; i++) {
    y = tick(y, 1);
    z = tick(z, 1);
  }
  ok(hash(y) === hash(z), 'the Air strike replays byte-identically');
  // A strike shot at by anti-air.
  const aa = copy(ready);
  for (let i = 0; i < 4; i++) addBuilding(aa, 1, 'power', aa.mapW - 16 + i * 3, aa.mapH - 6);
  addBuilding(aa, 1, 'samsite', c.x - 6, c.y - 2);
  let w = processAction(aa, { type: 'power', power: 'airstrike', x: c.x + 0.5, y: c.y + 0.5 } as never);
  const ids = w.units.filter(u => u.sortie).map(u => u.id);
  let shot = false;
  for (let i = 0; i < 400 && !shot; i++) {
    w = tick(w, 1);
    shot = ids.some(id => {
      const u = unitIn(w, id);
      return !u || u.hp < UNITS[AIR_STRIKE_KIND].hp;
    });
  }
  ok(shot, 'anti-air shoots at the strike fighters');
  // launchAirStrike from a far corner keeps inside the map.
  const e = copy(ready);
  const ps = launchAirStrike(e, 0, { x: e.mapW - 2, y: e.mapH - 2 }, 3, 3);
  ok(ps.every(u => u.x >= 0 && u.x <= e.mapW && u.y >= 0 && u.y <= e.mapH), 'the fighters always start on the map');
});

const scramble = quiet((ok: Ok) => {
  const make = (doctrine: boolean): { s: GameState; i: Unit; e: Unit } => {
    const s = arena();
    const c = mid(s);
    s.players[0].upgrades = doctrine ? ['jetengines', 'radar', 'airsuperiority'] : ['jetengines', 'radar'];
    for (let k = 0; k < 4; k++) addBuilding(s, 0, 'power', 4 + k * 3, 4);
    const pad = addBuilding(s, 0, 'airfield', c.x - 10, c.y);
    addBuilding(s, 0, 'radarstation', c.x + 4, c.y);
    const i = addUnit(s, 0, 'interceptor', pad.x + 1, pad.y + 1);
    launchAircraft(s, i, pad);
    const p1 = addBuilding(s, 1, 'helipad', c.x + 40, c.y + 25);
    const e = hover(s, 1, 'gunship', p1, c.x + 4 + 16, c.y + 1);
    return { s, i, e };
  };
  const a = make(false);
  const b = make(true);
  const sa = tick(a.s, 12);
  const sb = tick(b.s, 12);
  ok(unitIn(sa, a.i.id)!.engage !== a.e.id, 'without Air superiority a parked Interceptor ignores aircraft beyond its scramble range');
  ok(unitIn(sb, b.i.id)!.engage === b.e.id, 'with it, it scrambles at an enemy aircraft inside its radar cover');
});

const saves = quiet((ok: Ok) => {
  const s = arena();
  const c = mid(s);
  s.players[0].upgrades = ['jetengines'];
  addBuilding(s, 0, 'airfield', 8, c.y);
  const x = tick(s, 1);
  x.powers![0].airstrike = 0;
  const y = processAction(x, { type: 'power', power: 'airstrike', x: c.x, y: c.y } as never);
  const back = migrateState(JSON.parse(JSON.stringify(y)))!;
  ok(back && back.units.filter(u => u.sortie).length === AIR_STRIKE_PLANES, 'a save mid-strike keeps its fighters');
  ok(hash(tick(back, 50)) === hash(tick(y, 50)), 'and plays on exactly as before saving');
  const junk = JSON.parse(JSON.stringify(y));
  const jets = junk.units.filter((u: Unit) => u.sortie);
  jets[0].sortie = ['x', 2, 7];
  for (const j of jets.slice(1)) j.sortie = 'junk';
  const tank = addUnit(junk, 1, 'tank', 10, 10);
  (tank as unknown as { sortie: unknown }).sortie = [1, 2, 0];
  const fixed = migrateState(junk)!;
  ok(fixed && !fixed.units.some(u => u.sortie), 'junk sorties are dropped, and a ground unit never keeps one');
  ok(!!tick(fixed, 50), 'and the battle runs on');
  const raw = JSON.parse(JSON.stringify(s));
  raw.setup.airCommand = 'junk';
  const m = migrateState(raw)!;
  ok(m && m.setup!.airCommand === false, 'a junk toggle loads as off');
});

/** Whole computer battles with Air Command on: they finish without error, and replay byte-identically. */
function battles(ok: Ok): void {
  const run = (seed: string): GameState => {
    let s = fresh({ ...DEFAULT_SETUP, map: 'plains' }, seed, true, 'normal');
    while (s.winner === null && s.tick < 30000) s = tick(s, 500);
    return s;
  };
  const a = run('ac-1');
  const b = run('ac-1');
  ok(a.winner !== null || a.tick >= 30000, `ac-1: ran to ${(a.tick / 600).toFixed(1)} min without error (winner ${a.winner})`);
  ok(hash(a) === hash(b), 'ac-1: replays byte-identically');
}

/** Off and absent play the same battle, tick for tick (the toggle-off battle is the old battle). */
function offIsAbsent(ok: Ok): void {
  const base = { map: 'plains' as const, tech: 'advanced' as const, research: 'lines' as const };
  let x = fresh({ ...base, airCommand: false }, 'ac-off', true);
  let y = fresh(base, 'ac-off', true);
  for (let i = 0; i < 8; i++) {
    x = tick(x, 500);
    y = tick(y, 500);
  }
  ok(hash({ ...x, setup: null }) === hash({ ...y, setup: null }), 'off and absent: the same battle for four minutes');
  ok(!x.buildings.some(b => AIR_COMMAND_KINDS.includes(b.kind)) && !x.units.some(u => AIR_COMMAND_KINDS.includes(u.kind)), 'and no Air Command kind appears');
  // With it on the computer may ignore the new content, but runs.
  let z = fresh({ ...base, airCommand: true }, 'ac-off', true);
  z = tick(z, 4000);
  ok(z.tick === 4000, 'with it on the same battle runs on');
}

function purity(ok: Ok): void {
  for (const f of ['../src/sim/aircommand.ts', '../src/sim/air.ts']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(src), `${f.split('/').pop()}: no dice and no clock`);
  }
  const s = arena();
  ok(processAction(s, { type: 'queue', category: 'air', kind: 'jammer' } as never) === s, 'an illegal queue returns the same state');
  ok(processAction(s, { type: 'research', upgrade: 'airsuperiority' } as never) === s, 'research out of order returns the same state');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Air Command: the setup', setup],
  ['Air Command: research gates', gating],
  ['Air Command: the Airfield', airfield],
  ['Air Command: the Radar Station', radar],
  ['Air Command: the SAM Site and Mobile SAM', sam],
  ['Air Command: the Strike Fighter', strikeFighter],
  ['Air Command: the Warhawk', warhawk],
  ['Air Command: the Jammer', jammer],
  ['Air Command: the Air strike', airStrike],
  ['Air Command: Air superiority scrambles on radar', scramble],
  ['Air Command: saves', saves],
  ['Air Command: off is the old battle', offIsAbsent],
  ['Air Command: whole computer battles', battles],
  ['Air Command: purity', purity],
];

/** Run on its own: npx tsx scripts/drive-aircommand.ts */
if (process.argv[1] && process.argv[1].endsWith('drive-aircommand.ts')) {
  let pass = 0;
  let fail = 0;
  for (const [name, fn] of sections) {
    const t0 = Date.now();
    try {
      fn((cond, what) => {
        if (cond) pass++;
        else {
          fail++;
          console.log(`  FAIL ${name}: ${what}`);
        }
      });
    } catch (e) {
      fail++;
      console.log(`  THROW ${name}: ${(e as Error).stack}`);
    }
    console.log(`${name} (${Date.now() - t0}ms)`);
  }
  console.log(`${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}
