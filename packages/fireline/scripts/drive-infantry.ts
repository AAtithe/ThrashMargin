/**
 * Infantry Command (round 10; setup.infantryCommand, src/sim/infantry.ts, fireline-round10-infantry.md
 * section 2): the harness sections. Each rule is proved by what happens in the simulation: damage
 * measured off real hits, reloads and steps measured off real ticks. Imported by drive.ts, so its
 * assertions count in the main totals; the whole computer battle is a deep section.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { clearGarrisons, holdGround, homeGuard, infantryAiOn, infantryBrake, infantryDoctrineFor, infantryPick, infantryStructures, medicsWait, medicsWanted, picketKeepers, picketSpot, researchList, skyGuard, skyhunterWanted, useRangers, HOLDERS, HOME_GUARD, HOME_GUARD_DEFENDED, INFANTRY_BRAKE, MEDIC_MAX, MEDIC_PER, PICKET_HOLD, SKY_HOME } from '../src/sim/aiInfantry';
import { structuresPlan } from '../src/sim/aiStructures';
import { canQueue, doMove } from '../src/sim/commands';
import { linesFor } from '../src/sim/fortify';
import { camoHidden, coverAt, dugIn, infantryCommandOn, infantryTakenMul, rangerKinds, suppressed } from '../src/sim/infantry';
import { powerProblem } from '../src/sim/mission';
import { doctrineProblem, researchProblem } from '../src/sim/research';
import { stealthSeen } from '../src/sim/sites';
import {
  BATTLE_LINES,
  applyPace,
  BUILD_MENU,
  BUILDINGS,
  BUNKER_DAMAGE,
  COVER_TAKEN,
  DEFAULT_SETUP,
  DIG_TAKEN,
  DIG_TICKS,
  FIELD_TRAINING_HP,
  GRAND_PRESETS,
  HOLD_DIG_TAKEN,
  HOLD_DIG_TICKS,
  INFANTRY_COMMAND_GATES,
  INFANTRY_COMMAND_KINDS,
  INFANTRY_MENU,
  INFANTRY_TAKEN_FLOOR,
  LEGACY_SETUP,
  LINES,
  POWERS,
  RANGERS,
  SETTLED_MAX,
  SKIRMISH_POWERS,
  STEALTH_DETECT_RANGE,
  SUPPRESS_AT,
  SUPPRESS_HIT,
  SUPPRESS_MAX,
  SUPPRESS_RELOAD,
  SUPPRESS_SPEED,
  UNITS,
  UPGRADES,
  type BuildingKind,
  type Owner,
  type SkirmishSetup,
  type UnitKind,
  type UpgradeId,
} from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, maxHpOf, migrateState, normaliseSetup, researchGateOf, researchMissing, techAllowed, unlocked } from '../src/sim/state';
import type { GameState, Unit } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const ON: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', research: 'lines', credits: 50000, infantryCommand: true, highTiers: true, strategicBuildings: true };
const OFF: Partial<SkirmishSetup> = { ...ON, infantryCommand: false };
const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const fresh = (setup: Partial<SkirmishSetup> = ON, seed = 'infcmd', autopilot = false, difficulty: 'easy' | 'normal' | 'hard' = 'normal'): GameState =>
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

/** A clear arena on a plains map: no starting units, all grass, the whole map scouted. */
function arena(setup: Partial<SkirmishSetup> = ON): GameState {
  const s = fresh(setup, 'infcmd-arena');
  s.units = [];
  s.explored = '1'.repeat(s.mapW * s.mapH);
  s.tiles = 'g'.repeat(s.mapW * s.mapH);
  s.ore = s.ore.map(() => 0);
  return s;
}
const mid = (s: GameState) => ({ x: Math.floor(s.mapW / 2), y: Math.floor(s.mapH / 2) });
/** Sets one tile (woods 't', rock 'r', ruins 'x'). */
function setTile(s: GameState, x: number, y: number, c: string): void {
  const k = y * s.mapW + x;
  s.tiles = s.tiles.slice(0, k) + c + s.tiles.slice(k + 1);
}
/** A soldier standing still where it is put, never answering fire. */
function post(s: GameState, owner: Owner, kind: UnitKind, x: number, y: number, settled?: number): Unit {
  const u = addUnit(s, owner, kind, x, y);
  u.stance = 'hold';
  if (settled !== undefined) u.settled = settled;
  return u;
}
/** The first hit's damage on `target` from `shooter` (the shooter on guard, the target holding fire). */
function firstHit(s: GameState, targetId: number, limit = 200): number {
  const hp0 = unitIn(s, targetId)!.hp;
  let x = s;
  for (let i = 0; i < limit; i++) {
    x = tick(x, 1);
    const t = unitIn(x, targetId);
    if (!t || t.hp < hp0) return hp0 - (t?.hp ?? 0);
  }
  return 0;
}
/** Every structure the School and the gated kinds ask for, in a row along the top. */
function standAll(s: GameState, owner: Owner = 0, y = 4): void {
  let x = 4;
  for (const k of ['power', 'power', 'power', 'power', 'barracks', 'researchlab', 'techcentre', 'factory', 'protoworks', 'battlecommand'] as BuildingKind[]) {
    addBuilding(s, owner, k, x, y);
    x += BUILDINGS[k].w + 1;
  }
}

function setup(ok: Ok): void {
  ok(DEFAULT_SETUP.infantryCommand === true, 'a new skirmish has Infantry Command on');
  ok(LEGACY_SETUP.infantryCommand === false, 'the legacy setup has it off');
  ok(Object.values(GRAND_PRESETS).every(p => p.infantryCommand === true), 'every Grand War preset has it on');
  ok(normaliseSetup({ map: 'plains', tech: 'advanced', research: 'lines' }).infantryCommand === false, 'a setup without the key reads as off, whatever the base');
  ok(normaliseSetup({ ...DEFAULT_SETUP }).infantryCommand === true, 'the default setup keeps it on');
  ok(normaliseSetup({ ...DEFAULT_SETUP, infantryCommand: 'yes' as never }).infantryCommand === false, 'anything but true reads as off');
  ok(normaliseSetup({ ...DEFAULT_SETUP, tech: 'standard' }).infantryCommand === false, 'standard tech never has it');
  ok(normaliseSetup({ ...DEFAULT_SETUP, research: 'classic' }).infantryCommand === false, 'classic research never has it (it is a development line)');
  const s = fresh();
  ok(infantryCommandOn(s), 'on in a skirmish set up with it');
  ok(!infantryCommandOn(fresh(OFF)), 'off when turned off');
  for (const k of INFANTRY_COMMAND_KINDS) {
    ok(techAllowed(s, 0, k), `${k}: allowed with Infantry Command`);
    ok(!techAllowed(fresh(OFF), 0, k), `${k}: refused without it`);
  }
  const m = fresh();
  m.mission = {} as GameState['mission'];
  ok(!infantryCommandOn(m), 'never in a mission');
  ok(linesFor(s)[linesFor(s).length - 1] === 'infantrycommand', 'the Infantry Command line closes the tree');
  ok(!linesFor(fresh(OFF)).includes('infantrycommand'), 'and is absent without it');
  // The eight combinations of the three toggled lines, each in its order after the five.
  for (let bits = 0; bits < 8; bits++) {
    const setup = { ...ON, fortification: !!(bits & 1), airCommand: !!(bits & 2), infantryCommand: !!(bits & 4) };
    const want = [...Object.keys(LINES), ...(bits & 1 ? ['fortification'] : []), ...(bits & 2 ? ['aircommand'] : []), ...(bits & 4 ? ['infantrycommand'] : [])];
    ok(JSON.stringify([...linesFor(fresh(setup))].sort()) === JSON.stringify([...want].sort()) && linesFor(fresh(setup)).slice(5).join() === want.slice(5).join(), `lines with toggles ${bits}: ${want.slice(5).join(', ') || 'the five'}`);
  }
  ok(!(LINES as Record<string, unknown>)['infantrycommand'], 'never one of the five standing development lines');
  ok(BATTLE_LINES.infantrycommand.marks.join() === 'fieldtraining,entrenching' && BATTLE_LINES.infantrycommand.fork.join() === 'assault,holdline', 'Field training, Entrenching tools, then the doctrine fork');
  ok(UPGRADES.fieldtraining.cost === 2000 && UPGRADES.entrenching.cost === 3000 && UPGRADES.assault.cost === 4000 && UPGRADES.holdline.cost === 4000, 'marks cost 2000, 3000 and 4000');
  ok(UPGRADES.fieldtraining.ticks === 800 && UPGRADES.entrenching.ticks === 1000 && UPGRADES.assault.ticks === 1200, 'and take 800, 1000 and 1200 ticks');
  ok(SKIRMISH_POWERS.rangers === 'infantryschool' && POWERS.rangers.cooldown === 3600, 'the Infantry School grants the Rangers, six minutes to charge');
  const raw = copy(s) as unknown as { setup: Record<string, unknown> };
  delete raw.setup.infantryCommand;
  const back = migrateState(raw)!;
  ok(back && back.setup!.infantryCommand === false && !infantryCommandOn(back), 'an older save loads with it off');
  ok(BUILD_MENU[BUILD_MENU.length - 2] === 'infantryschool', 'the Infantry School closes the Structures list, before the Armour Works (round 11)');
  ok(JSON.stringify(INFANTRY_MENU.slice(-5)) === JSON.stringify(['marksman', 'mgteam', 'mortarteam', 'atteam', 'shocktrooper']), 'the five close the Infantry list');
  ok(researchProblem(fresh(OFF), 0, 'fieldtraining') === 'Not in this battle', 'Infantry Command research is refused without the toggle');
  // Ashen's overlay: cheaper, frailer, faster, as for the basic kinds.
  const a = fresh({ ...ON, factions: ['ashen', 'meridian'] });
  const mk = addUnit(a, 0, 'mgteam', 10, 10);
  ok(maxHpOf(mk) < UNITS.mgteam.hp, `an Ashen Machine Gun Team is frailer (${maxHpOf(mk)} hp)`);
}

const gating = quiet((ok: Ok) => {
  const s = arena();
  standAll(s);
  const p = s.players[0];
  p.upgrades = [];
  for (const [k, id] of Object.entries(INFANTRY_COMMAND_GATES) as [UnitKind, UpgradeId][]) {
    ok(researchGateOf(s, k) === id && researchMissing(s, 0, k) === id, `${k}: waits for ${id}`);
    if (techAllowed(s, 0, k)) ok(processAction(s, { type: 'queue', category: 'infantry', kind: k } as never) === s, `${k}: the refused queue returns the same state`);
  }
  for (const k of ['rifleman', 'rocketeer', 'grenadier', 'medic', 'skyhunter'] as UnitKind[]) ok(canQueue(s, 0, 'infantry', k), `${k}: stays open`);
  ok(!unlocked(s, 0, 'infantryschool') && processAction(s, { type: 'queue', category: 'building', kind: 'infantryschool' } as never) === s, 'the Infantry School waits for Field training');
  for (const k of ['marksman', 'mgteam', 'mortarteam', 'atteam', 'shocktrooper'] as UnitKind[])
    ok(!canQueue(s, 0, 'infantry', k) && processAction(s, { type: 'queue', category: 'infantry', kind: k } as never) === s, `${k}: refused with the same state before its research`);
  p.upgrades = ['fieldtraining'];
  ok(unlocked(s, 0, 'infantryschool'), 'Field training: the School opens');
  ok(!canQueue(s, 0, 'infantry', 'marksman'), 'no Marksman without a School standing');
  ok(canQueue(s, 0, 'infantry', 'sapper'), 'the Sapper opens with Field training');
  addBuilding(s, 0, 'infantryschool', 4, 12);
  ok(canQueue(s, 0, 'infantry', 'marksman') && canQueue(s, 0, 'infantry', 'mgteam'), 'with the School: the Marksman and the Machine Gun Team');
  ok(!canQueue(s, 0, 'infantry', 'mortarteam') && !canQueue(s, 0, 'infantry', 'atteam') && !canQueue(s, 0, 'infantry', 'vanguard'), 'the Mortar and AT Teams and the Vanguard wait for Entrenching tools');
  p.upgrades.push('entrenching');
  ok(canQueue(s, 0, 'infantry', 'mortarteam') && canQueue(s, 0, 'infantry', 'atteam') && canQueue(s, 0, 'infantry', 'vanguard'), 'Entrenching tools opens them');
  ok(!canQueue(s, 0, 'infantry', 'shocktrooper'), 'the Shock Trooper waits for Assault doctrine');
  // Toggle off: the Sapper and Vanguard open as before.
  const o = arena(OFF);
  standAll(o);
  o.players[0].upgrades = [];
  ok(canQueue(o, 0, 'infantry', 'sapper') && canQueue(o, 0, 'infantry', 'vanguard'), 'without Infantry Command the Sapper and Vanguard need no research');
  ok(researchGateOf(o, 'sapper') === null, 'and no research gate is read');
  // The doctrine fork.
  const d = arena();
  standAll(d);
  d.players[0].upgrades = ['fieldtraining'];
  ok(researchProblem(d, 0, 'assault') !== null, 'the doctrine waits for Entrenching tools');
  ok(processAction(d, { type: 'research', upgrade: 'assault' } as never) === d, 'research out of order returns the same state');
  d.players[0].upgrades = ['fieldtraining', 'entrenching'];
  ok(doctrineProblem(d, 0, 'infantrycommand', 'holdline') === null, 'then a doctrine may be chosen');
  const chose = processAction(d, { type: 'doctrine', line: 'infantrycommand', branch: 'assault' } as never);
  ok(chose !== d && chose.players[0].doctrines?.infantrycommand === 'assault', 'Assault doctrine chosen');
  ok(researchProblem(chose, 0, 'holdline') === 'Doctrine closed' && researchProblem(chose, 0, 'assault') === null, 'Hold the line closes; Assault may be researched');
  const res = processAction(chose, { type: 'research', upgrade: 'assault' } as never);
  ok(res !== chose && res.players[0].research?.id === 'assault', 'and research starts');
  // Field training raises every soldier's health, keeping the damage, and every new one's.
  const f = arena();
  standAll(f);
  const r = post(f, 0, 'rifleman', 20, 20);
  r.hp = 50;
  const tank = post(f, 0, 'tank', 24, 20);
  f.players[0].research = { id: 'fieldtraining', progress: UPGRADES.fieldtraining.ticks - 1 };
  const g = tick(f, 3);
  const r2 = unitIn(g, r.id)!;
  ok(maxHpOf(r2) === Math.round(UNITS.rifleman.hp * FIELD_TRAINING_HP) && r2.hp === 50 + (maxHpOf(r2) - UNITS.rifleman.hp), `Field training: a Rifleman's full health ${maxHpOf(r2)}, his wound kept`);
  ok(maxHpOf(unitIn(g, tank.id)!) === UNITS.tank.hp, 'and a tank is untouched');
});

const cover = quiet((ok: Ok) => {
  const run = (tile: string | null): number => {
    const s = arena();
    const c = mid(s);
    const t = post(s, 1, 'rifleman', c.x + 0.5, c.y + 0.5);
    if (tile) setTile(s, c.x + 1, c.y, tile);
    addUnit(s, 0, 'rifleman', c.x - 2.5, c.y + 0.5);
    return firstHit(s, t.id);
  };
  const open = run(null);
  ok(open === UNITS.rifleman.weapon!.damage, `in the open a bullet does its ${open}`);
  for (const [tile, name] of [['t', 'woods'], ['r', 'rock'], ['x', 'ruins']]) {
    const hit = run(tile);
    ok(hit === Math.round(open * COVER_TAKEN), `beside ${name}: ${hit} (${COVER_TAKEN * 100}% of ${open})`);
  }
  const s = arena();
  const c = mid(s);
  setTile(s, c.x + 1, c.y + 1, 't');
  ok(coverAt(s, c.x + 0.5, c.y + 0.5), 'a diagonal neighbour gives cover');
  ok(!coverAt(s, c.x - 1.5, c.y + 0.5), 'two tiles off gives none');
  const u = post(s, 1, 'rifleman', c.x + 0.5, c.y + 0.5);
  ok(infantryTakenMul(s, u, 'artillery', true) === 1 && infantryTakenMul(s, u, 'shell', true) === 1, 'cover does nothing against splash');
  ok(infantryTakenMul(s, u, 'flame', false) === 1 && infantryTakenMul(s, u, 'bomb', false) === 1, 'nor against flame and bombs');
  ok(infantryTakenMul(s, u, 'rocket', false) === COVER_TAKEN && infantryTakenMul(s, u, 'rail', false) === COVER_TAKEN, 'rockets and rail are cut');
  const tank = post(s, 1, 'tank', c.x + 0.5, c.y + 1.5);
  ok(infantryTakenMul(s, tank, 'bullet', false) === 1, 'a vehicle takes no cover');
  const off = arena(OFF);
  setTile(off, c.x + 1, c.y, 't');
  ok(!coverAt(off, c.x + 0.5, c.y + 0.5), 'without Infantry Command there is no cover');
});

const digging = quiet((ok: Ok) => {
  const s = arena();
  const c = mid(s);
  s.players[1].upgrades = ['fieldtraining', 'entrenching'];
  const u = post(s, 1, 'rifleman', c.x + 0.5, c.y + 0.5);
  let x = tick(s, DIG_TICKS - 1);
  ok(!dugIn(x, unitIn(x, u.id)!), `not dug in after ${DIG_TICKS - 1} ticks`);
  x = tick(x, 1);
  ok(dugIn(x, unitIn(x, u.id)!), `dug in after ${DIG_TICKS}`);
  // A step undoes it.
  const mv = unitIn(x, u.id)!;
  mv.order = { type: 'move', x: c.x + 3.5, y: c.y + 0.5 };
  const y = tick(x, 3);
  ok(!dugIn(y, unitIn(y, u.id)!) && (unitIn(y, u.id)!.settled ?? 0) < 3, 'any step undoes it');
  // Without Entrenching tools, standing still digs nothing.
  const n = arena();
  const nu = post(n, 1, 'rifleman', c.x + 0.5, c.y + 0.5);
  const nx = tick(n, DIG_TICKS + 5);
  ok(!dugIn(nx, unitIn(nx, nu.id)!), 'without Entrenching tools nobody digs in');
  // Hold the line: sooner and deeper.
  const h = arena();
  h.players[1].upgrades = ['fieldtraining', 'entrenching', 'holdline'];
  const hu = post(h, 1, 'rifleman', c.x + 0.5, c.y + 0.5);
  const hx = tick(h, HOLD_DIG_TICKS);
  ok(dugIn(hx, unitIn(hx, hu.id)!), `Hold the line: dug in after ${HOLD_DIG_TICKS}`);
  ok(infantryTakenMul(hx, unitIn(hx, hu.id)!, 'bullet', false) === HOLD_DIG_TAKEN, `and takes ${HOLD_DIG_TAKEN}`);
  // Measured on real hits: a bullet, and flame which digging in does not stop.
  const hitOn = (dug: boolean, kind: UnitKind): number => {
    const a = arena();
    a.players[1].upgrades = dug ? ['fieldtraining', 'entrenching'] : ['fieldtraining'];
    const t = post(a, 1, 'rifleman', c.x + 0.5, c.y + 0.5, SETTLED_MAX);
    t.maxHp = 400;
    t.hp = 400;
    addUnit(a, 0, kind, c.x - 1.5, c.y + 0.5);
    return firstHit(a, t.id);
  };
  const bOpen = hitOn(false, 'rifleman');
  const bDug = hitOn(true, 'rifleman');
  ok(bDug === Math.round(bOpen * DIG_TAKEN), `dug in, a bullet does ${bDug} against ${bOpen}`);
  const fOpen = hitOn(false, 'shocktrooper');
  const fDug = hitOn(true, 'shocktrooper');
  ok(fOpen > 0 && fDug === fOpen, `flame burns a dug-in soldier in full (${fDug} against ${fOpen})`);
  // Cover and digging in multiply, floored.
  const fl = arena();
  fl.players[1].upgrades = ['fieldtraining', 'entrenching', 'holdline'];
  setTile(fl, c.x + 1, c.y, 'r');
  const fu = post(fl, 1, 'rifleman', c.x + 0.5, c.y + 0.5, SETTLED_MAX);
  const mul = infantryTakenMul(fl, fu, 'bullet', false);
  ok(COVER_TAKEN * HOLD_DIG_TAKEN < INFANTRY_TAKEN_FLOOR && mul === INFANTRY_TAKEN_FLOOR, `cover and Hold the line together are floored at ${INFANTRY_TAKEN_FLOOR}`);
  fl.players[1].upgrades = ['fieldtraining', 'entrenching'];
  ok(Math.abs(infantryTakenMul(fl, fu, 'bullet', false) - COVER_TAKEN * DIG_TAKEN) < 1e-9, `cover and digging in multiply (${COVER_TAKEN * DIG_TAKEN})`);
});

const suppression = quiet((ok: Ok) => {
  const c = { x: 32, y: 32 };
  // Gain: a rifle hit adds SUPPRESS_HIT, a Machine Gun Team's hit its own 12.
  const gain = (kind: UnitKind, dug: boolean): number => {
    const s = arena();
    if (dug) s.players[1].upgrades = ['fieldtraining', 'entrenching'];
    const t = post(s, 1, 'rifleman', c.x + 0.5, c.y + 0.5, SETTLED_MAX);
    t.maxHp = 2000;
    t.hp = 2000;
    addUnit(s, 0, kind, c.x - 2.5, c.y + 0.5, ).settled = SETTLED_MAX;
    let x = s;
    for (let i = 0; i < 200; i++) {
      x = tick(x, 1);
      if (unitIn(x, t.id)!.hp < 2000) break;
    }
    // The tick it landed decays it once.
    return (unitIn(x, t.id)!.suppress ?? 0) + 1;
  };
  ok(gain('rifleman', false) === SUPPRESS_HIT, `a rifle hit adds ${SUPPRESS_HIT}`);
  ok(gain('mgteam', false) === UNITS.mgteam.suppress, `a Machine Gun Team hit adds ${UNITS.mgteam.suppress}`);
  ok(gain('mgteam', true) === Math.ceil(UNITS.mgteam.suppress! / 2), 'dug in, it is halved');
  ok(gain('rocketeer', false) === 1, 'a rocket adds none');
  // Threshold, reload and pace.
  const s = arena();
  const u = post(s, 0, 'rifleman', c.x + 0.5, c.y + 0.5);
  u.suppress = SUPPRESS_AT - 1;
  ok(!suppressed(u), `below ${SUPPRESS_AT}: not pinned`);
  u.suppress = SUPPRESS_AT;
  ok(suppressed(u), `at ${SUPPRESS_AT}: pinned`);
  const reload = (pinned: boolean): number => {
    const a = arena();
    const t = post(a, 1, 'rifleman', c.x + 0.5, c.y + 0.5);
    t.maxHp = 2000;
    t.hp = 2000;
    const sh = addUnit(a, 0, 'rifleman', c.x - 2.5, c.y + 0.5);
    sh.suppress = pinned ? SUPPRESS_MAX : undefined;
    if (!pinned) delete sh.suppress;
    let x = a;
    for (let i = 0; i < 200; i++) {
      x = tick(x, 1);
      if (unitIn(x, t.id)!.hp < 2000) break;
    }
    return unitIn(x, sh.id)!.cooldown;
  };
  const r0 = reload(false);
  const r1 = reload(true);
  ok(r1 === Math.round(r0 * SUPPRESS_RELOAD), `pinned, a rifleman reloads in ${r1} ticks against ${r0}`);
  const pace = (pinned: boolean): number => {
    const a = arena();
    const m = addUnit(a, 0, 'rifleman', 10.5, c.y + 0.5);
    if (pinned) m.suppress = SUPPRESS_MAX;
    m.order = { type: 'move', x: 40.5, y: c.y + 0.5 };
    const x = tick(a, 20);
    return unitIn(x, m.id)!.x - 10.5;
  };
  const p0 = pace(false);
  const p1 = pace(true);
  ok(p1 < p0 && Math.abs(p1 / p0 - SUPPRESS_SPEED) < 0.12, `pinned, a rifleman covers ${p1.toFixed(2)} tiles against ${p0.toFixed(2)}`);
  // Decay: one a tick, two with Assault doctrine; gone at nought.
  const d = arena();
  const du = post(d, 0, 'rifleman', c.x + 0.5, c.y + 0.5);
  du.suppress = 50;
  const da = post(d, 1, 'rifleman', c.x + 6.5, c.y + 0.5);
  da.suppress = 50;
  d.players[1].upgrades = ['fieldtraining', 'entrenching', 'assault'];
  const d10 = tick(d, 10);
  ok(unitIn(d10, du.id)!.suppress === 40 && unitIn(d10, da.id)!.suppress === 30, 'it wears off one a tick, two with Assault doctrine');
  const d60 = tick(d10, 60);
  ok(unitIn(d60, du.id)!.suppress === undefined, 'and is gone at nought');
  // Immunity: a Shock Trooper and a hero are never pinned.
  for (const kind of ['shocktrooper', 'commando'] as UnitKind[]) {
    const a = arena();
    const t = post(a, 1, kind, c.x + 0.5, c.y + 0.5);
    t.maxHp = 2000;
    t.hp = 2000;
    addUnit(a, 0, 'mgteam', c.x - 2.5, c.y + 0.5).settled = SETTLED_MAX;
    const x = tick(a, 40);
    ok(unitIn(x, t.id)!.hp < 2000 && unitIn(x, t.id)!.suppress === undefined, `${kind}: hit, never pinned`);
  }
  // A vehicle is never suppressed.
  const v = arena();
  const tk = post(v, 1, 'tank', c.x + 0.5, c.y + 0.5);
  addUnit(v, 0, 'mgteam', c.x - 2.5, c.y + 0.5).settled = SETTLED_MAX;
  const vx = tick(v, 40);
  ok(unitIn(vx, tk.id)!.hp < UNITS.tank.hp && unitIn(vx, tk.id)!.suppress === undefined, 'a tank is hit, never pinned');
});

const braced = quiet((ok: Ok) => {
  const c = { x: 32, y: 32 };
  for (const [kind, foe] of [['mgteam', 'rifleman'], ['mortarteam', 'rifleman'], ['atteam', 'tank']] as [UnitKind, UnitKind][]) {
    const s = arena();
    s.players[0].upgrades = ['fieldtraining', 'entrenching'];
    const t = post(s, 1, foe, c.x + 0.5, c.y + 0.5);
    t.maxHp = 5000;
    t.hp = 5000;
    const team = addUnit(s, 0, kind, c.x - 4.5, c.y + 0.5);
    const wait = UNITS[kind].braced!;
    let x = s;
    let first = -1;
    for (let i = 1; i <= 120 && first < 0; i++) {
      x = tick(x, 1);
      if (x.projectiles.some(p => p.shooter === team.id) || unitIn(x, t.id)!.hp < 5000) first = i;
    }
    ok(first >= wait, `${kind}: silent until set up (first shot at tick ${first}, braced ${wait})`);
    // A Rifleman fires at once.
    const r = arena();
    const rt = post(r, 1, foe, c.x + 0.5, c.y + 0.5);
    rt.maxHp = 5000;
    rt.hp = 5000;
    addUnit(r, 0, 'rifleman', c.x - 2.5, c.y + 0.5);
    ok(firstHit(r, rt.id, 10) > 0, 'a Rifleman needs no setting up');
  }
  // The Mortar Team outranges a Gun Turret.
  ok(UNITS.mortarteam.weapon!.range > BUILDINGS.turret.weapon!.range, `the Mortar Team (range ${UNITS.mortarteam.weapon!.range}) outranges a Gun Turret (${BUILDINGS.turret.weapon!.range})`);
});

const marksman = quiet((ok: Ok) => {
  const c = { x: 32, y: 32 };
  const s = arena();
  s.players[0].upgrades = ['fieldtraining'];
  const m = post(s, 0, 'marksman', c.x + 0.5, c.y + 0.5);
  const e = post(s, 1, 'rifleman', c.x + 6.5, c.y + 0.5);
  ok(stealthSeen(s, m, 1), 'a Marksman just arrived is seen');
  const x = tick(s, DIG_TICKS);
  const mx = unitIn(x, m.id)!;
  ok(camoHidden(x, mx) && !stealthSeen(x, mx, 1), `still for ${DIG_TICKS} ticks and quiet: unseen at six tiles`);
  ok(stealthSeen(x, mx, 0), 'always seen by its own side');
  // Close up it is seen.
  const near = copy(x);
  unitIn(near, e.id)!.x = c.x + 0.5 + STEALTH_DETECT_RANGE - 0.2;
  ok(stealthSeen(near, unitIn(near, m.id)!, 1), `seen within ${STEALTH_DETECT_RANGE} tiles`);
  // It fires: seen for a while after.
  const f = copy(x);
  const fm = unitIn(f, m.id)!;
  fm.stance = 'guard';
  let y = f;
  let fired = false;
  for (let i = 0; i < 30 && !fired; i++) {
    y = tick(y, 1);
    fired = unitIn(y, m.id)!.lastShot !== undefined;
  }
  ok(fired && stealthSeen(y, unitIn(y, m.id)!, 1), 'after a shot it is seen');
  ok(!unitIn(y, e.id) || unitIn(y, e.id)!.hp <= UNITS.rifleman.hp - UNITS.marksman.weapon!.damage, 'and its shot kills a Rifleman outright');
  // An enemy cannot target a hidden Marksman.
  const h = copy(x);
  const shooter = addUnit(h, 1, 'rifleman', c.x + 3.5, c.y + 0.5);
  const hx = tick(h, 12);
  ok(unitIn(hx, shooter.id)!.engage !== m.id && unitIn(hx, m.id)!.hp === UNITS.marksman.hp, 'an enemy at three tiles cannot pick it out');
});

const shock = quiet((ok: Ok) => {
  const c = { x: 32, y: 32 };
  const s = arena();
  s.players[0].upgrades = ['fieldtraining', 'entrenching', 'assault'];
  const b = addBuilding(s, 1, 'bunker', c.x, c.y);
  const g1 = addUnit(s, 1, 'rifleman', 0, 0);
  const g2 = addUnit(s, 1, 'rifleman', 0, 0);
  s.units = s.units.filter(u => u.id !== g1.id && u.id !== g2.id);
  b.garrison = [g1, g2];
  const st = addUnit(s, 0, 'shocktrooper', c.x - 1.5, c.y + 0.5);
  st.order = { type: 'attack', target: b.id };
  let x = s;
  let burned = false;
  for (let i = 0; i < 60 && !burned; i++) {
    x = tick(x, 1);
    const bb = x.buildings.find(v => v.id === b.id)!;
    burned = (bb.garrison?.[0]?.hp ?? 0) < UNITS.rifleman.hp || (bb.garrison?.length ?? 0) < 2;
  }
  ok(burned, 'a Shock Trooper burst on a Bunker burns the soldier inside');
  const bb = x.buildings.find(v => v.id === b.id)!;
  ok((bb.garrison?.[1]?.hp ?? UNITS.rifleman.hp) === UNITS.rifleman.hp, 'one soldier at a time: the second untouched');
  // Burn on until the first dies: he leaves the garrison, and it counts as a kill.
  const killed0 = x.players[0].stats.killed;
  let y = x;
  for (let i = 0; i < 200 && (y.buildings.find(v => v.id === b.id)?.garrison?.length ?? 0) === 2; i++) y = tick(y, 1);
  const gb = y.buildings.find(v => v.id === b.id);
  ok(gb && gb.garrison?.length === 1 && y.players[0].stats.killed === killed0 + 1, 'a burned-out soldier leaves the garrison, a kill');
  // Hold the line: the garrison fires at full strength.
  const fireFrom = (hold: boolean): number => {
    const a = arena();
    a.players[1].upgrades = hold ? ['fieldtraining', 'entrenching', 'holdline'] : ['fieldtraining', 'entrenching'];
    const bk = addBuilding(a, 1, 'bunker', c.x, c.y);
    const rf = addUnit(a, 1, 'rifleman', 0, 0);
    a.units = a.units.filter(u => u.id !== rf.id);
    bk.garrison = [rf];
    const t = post(a, 0, 'tank', c.x - 1.5, c.y + 0.5);
    t.maxHp = 5000;
    t.hp = 5000;
    return firstHit(a, t.id);
  };
  const weak = fireFrom(false);
  const full = fireFrom(true);
  ok(full > weak && weak === Math.max(1, Math.round(UNITS.rifleman.weapon!.damage * BUNKER_DAMAGE * 0.22)) && full === Math.max(1, Math.round(UNITS.rifleman.weapon!.damage * 0.22)), `Hold the line: a garrisoned Rifleman hits a tank for ${full}, not ${weak}`);
});

const rangers = quiet((ok: Ok) => {
  const make = (ups: UpgradeId[]): GameState => {
    const s = arena();
    s.players[0].upgrades = ups;
    standAll(s);
    addBuilding(s, 0, 'infantryschool', 4, 12);
    return tick(s, 1);
  };
  const s = make(['fieldtraining']);
  const c = mid(s);
  ok(s.powers?.[0]?.rangers !== undefined, 'the School grants the Rangers');
  const notReady = processAction(s, { type: 'power', power: 'rangers', x: c.x, y: c.y } as never);
  ok(notReady === s, 'not ready: refused with the same state');
  const ready = copy(s);
  ready.powers![0].rangers = 0;
  // Refusals.
  const far = copy(ready);
  far.explored = '0'.repeat(far.mapW * far.mapH);
  ok(powerProblem(far, 0, 'rangers', c.x, c.y) !== null && processAction(far, { type: 'power', power: 'rangers', x: c.x, y: c.y } as never) === far, 'unscouted ground refused');
  const nb = copy(ready);
  addBuilding(nb, 1, 'barracks', c.x + 1, c.y);
  ok(processAction(nb, { type: 'power', power: 'rangers', x: c.x, y: c.y } as never) === nb, 'too close to an enemy structure refused');
  const rock = copy(ready);
  setTile(rock, c.x, c.y, 'r');
  ok(processAction(rock, { type: 'power', power: 'rangers', x: c.x + 0.5, y: c.y + 0.5 } as never) === rock, 'blocked ground refused');
  const off = arena(OFF);
  ok(powerProblem(off, 0, 'rangers', c.x, c.y) !== null, 'not available without the School');
  // The drop: Field training only, so the Entrenching kinds fall back to Riflemen.
  ok(JSON.stringify(rangerKinds(ready, 0)) === JSON.stringify(RANGERS.map(k => (UNITS[k].research === 'entrenching' ? 'rifleman' : k))), 'a kind not researched drops as a Rifleman');
  const before = new Set(ready.units.map(u => u.id));
  const after = processAction(ready, { type: 'power', power: 'rangers', x: c.x + 0.5, y: c.y + 0.5 } as never);
  const dropped = after.units.filter(u => !before.has(u.id));
  ok(dropped.length === RANGERS.length, `${dropped.length} Rangers land`);
  ok(dropped.filter(u => u.kind === 'marksman').length === 2 && dropped.filter(u => u.kind === 'mgteam').length === 2 && dropped.filter(u => u.kind === 'rifleman').length === 2, 'two Marksmen, two Machine Gun Teams and two Riflemen in place of the AT Teams');
  ok(dropped.every(u => u.settled === SETTLED_MAX), 'they land settled');
  ok(dropped.every(u => maxHpOf(u) === Math.round(UNITS[u.kind].hp * FIELD_TRAINING_HP)), 'with Field training\'s health');
  ok(after.powers![0].rangers === POWERS.rangers.cooldown, 'and the power goes on cooldown');
  // With Entrenching tools: every kind, dug in on landing.
  const e = make(['fieldtraining', 'entrenching']);
  e.powers![0].rangers = 0;
  const e2 = processAction(e, { type: 'power', power: 'rangers', x: c.x + 0.5, y: c.y + 0.5 } as never);
  const landed = e2.units.filter(u => !e.units.some(v => v.id === u.id));
  ok(JSON.stringify(landed.map(u => u.kind)) === JSON.stringify(RANGERS) && landed.every(u => dugIn(e2, u)), 'with Entrenching tools all six land, dug in');
  // Exact replay.
  let a = processAction(copy(e), { type: 'power', power: 'rangers', x: c.x + 0.5, y: c.y + 0.5 } as never);
  let b = processAction(copy(e), { type: 'power', power: 'rangers', x: c.x + 0.5, y: c.y + 0.5 } as never);
  a = tick(a, 300);
  b = tick(b, 300);
  ok(hash(a) === hash(b), 'the Rangers replay byte-identically');
});

const saves = quiet((ok: Ok) => {
  const c = { x: 32, y: 32 };
  const s = arena();
  s.players[0].upgrades = ['fieldtraining', 'entrenching'];
  addBuilding(s, 0, 'infantryschool', 4, 12);
  const t = post(s, 1, 'rifleman', c.x + 0.5, c.y + 0.5);
  t.maxHp = 2000;
  t.hp = 2000;
  addUnit(s, 0, 'mgteam', c.x - 3.5, c.y + 0.5);
  let x = s;
  for (let i = 0; i < 80 && !(unitIn(x, t.id)!.suppress ?? 0); i++) x = tick(x, 1);
  ok((unitIn(x, t.id)!.suppress ?? 0) > 0, 'a soldier mid-suppression');
  const back = migrateState(JSON.parse(JSON.stringify(x)))!;
  ok(back && unitIn(back, t.id)!.suppress === unitIn(x, t.id)!.suppress, 'a save keeps the suppression');
  ok(hash(tick(back, 60)) === hash(tick(x, 60)), 'and plays on exactly as before saving');
  // Junk.
  const junk = JSON.parse(JSON.stringify(x));
  junk.units.find((u: Unit) => u.id === t.id).suppress = 'lots';
  const tank = addUnit(junk, 1, 'tank', 10, 10);
  (tank as unknown as { suppress: unknown }).suppress = 50;
  junk.units.find((u: Unit) => u.kind === 'mgteam').settled = -4;
  const huge = addUnit(junk, 1, 'rifleman', 12, 12);
  huge.suppress = 900;
  const fixed = migrateState(junk)!;
  ok(fixed && unitIn(fixed, t.id)!.suppress === undefined && unitIn(fixed, tank.id)!.suppress === undefined, 'junk suppression is dropped, and a vehicle never keeps any');
  ok(unitIn(fixed, huge.id)!.suppress === SUPPRESS_MAX, `and more than ${SUPPRESS_MAX} is clamped`);
  ok(fixed.units.find(u => u.kind === 'mgteam')!.settled === undefined, 'junk stillness is dropped');
  ok(!!tick(fixed, 50), 'and the battle runs on');
  // A save whose setup lacks the toggle: the School's kinds, the School and the power go.
  const raw = JSON.parse(JSON.stringify(tick(x, 2)));
  raw.setup.infantryCommand = 'junk';
  raw.powers[0].rangers = 100;
  const m = migrateState(raw)!;
  ok(m && m.setup!.infantryCommand === false, 'a junk toggle loads as off');
  ok(!m.units.some(u => INFANTRY_COMMAND_KINDS.includes(u.kind)) && !m.buildings.some(b => b.kind === 'infantryschool'), 'and the School and its kinds are dropped');
  ok(m.powers![0].rangers === undefined && !m.units.some(u => u.suppress !== undefined), 'with the Rangers and any suppression');
  ok(!(m.players[0].upgrades ?? []).some(id => id === 'fieldtraining' || id === 'entrenching'), 'and the line\'s research');
});

/** Off and absent play the same battle, tick for tick (the toggle-off battle is the old battle). */
function offIsAbsent(ok: Ok): void {
  const base = { map: 'plains' as const, tech: 'advanced' as const, research: 'lines' as const };
  let x = fresh({ ...base, infantryCommand: false }, 'ic-off', true);
  let y = fresh(base, 'ic-off', true);
  for (let i = 0; i < 8; i++) {
    x = tick(x, 500);
    y = tick(y, 500);
  }
  ok(hash({ ...x, setup: null }) === hash({ ...y, setup: null }), 'off and absent: the same battle for four minutes');
  ok(!x.units.some(u => u.suppress !== undefined || (UNITS[u.kind].category === 'infantry' && u.settled !== undefined)), 'and no soldier counts stillness or suppression');
  let z = fresh({ ...base, infantryCommand: true }, 'ic-off', true);
  z = tick(z, 4000);
  ok(z.tick === 4000, 'with it on the same battle runs on');
}

/** A whole computer battle with Infantry Command on: it finishes without error, and replays byte-identically. */
function battles(ok: Ok): void {
  const run = (seed: string): GameState => {
    let s = fresh({ ...DEFAULT_SETUP, map: 'plains' }, seed, true, 'normal');
    while (s.winner === null && s.tick < 30000) s = tick(s, 500);
    return s;
  };
  const a = run('ic-1');
  const b = run('ic-1');
  ok(a.winner !== null || a.tick >= 30000, `ic-1: ran to ${(a.tick / 600).toFixed(1)} min without error (winner ${a.winner})`);
  ok(hash(a) === hash(b), 'ic-1: replays byte-identically');
  // Section 3: Hard against Hard on a long game on a large map plays the line: Field training, the
  // School, the new kinds, and infantry posted forward between waves.
  let s = fresh(applyPace({ ...DEFAULT_SETUP, size: 'large' }, 'long'), 'ic-long', true, 'hard');
  s.autopilotDifficulty = 'hard';
  const kinds = new Set<string>();
  let school = false;
  let trained = false;
  let still = 0;
  while (s.winner === null && s.tick < 30000) {
    s = tick(s, 300);
    for (const u of s.units) if (INFANTRY_COMMAND_KINDS.includes(u.kind)) kinds.add(u.kind);
    school ||= s.buildings.some(b => b.kind === 'infantryschool');
    trained ||= s.players.some(p => p.upgrades?.includes('fieldtraining'));
    still += s.units.filter(u => UNITS[u.kind].category === 'infantry' && (u.settled ?? 0) >= DIG_TICKS).length;
  }
  ok(trained && school, `ic-long: Field training researched (${trained}) and an Infantry School built (${school})`);
  ok(kinds.size >= 2, `ic-long: the School's kinds trained (${[...kinds].join(', ') || 'none'})`);
  ok(still > 0, 'ic-long: infantry stood its ground long enough to dig in');
}

/** Section 3: the commander's choices, one at a time, on hand-made states. */
const commander = quiet((ok: Ok) => {
  const LIST: UpgradeId[] = ['refining', 'calibration', 'plating', 'engines', 'airframes', 'refining2', 'plating2', 'autoloaders', 'heat', 'composite', 'engines2'];
  // Off and Easy: the list as it was (the same array).
  const off = arena(OFF);
  ok(!infantryAiOn(off) && researchList(off, 0, 'hard', LIST) === LIST, "off: the research list is the difficulty's own");
  const on = arena();
  ok(infantryAiOn(on) && researchList(on, 0, 'easy', LIST) === LIST, 'Easy: the research list is its own');
  const hard = researchList(on, 0, 'hard', LIST);
  ok(hard[0] === 'fieldtraining', 'Normal and harder: Field training first');
  const tc = LIST.filter(id => UPGRADES[id].requires.includes('techcentre'));
  ok(hard.indexOf('entrenching') === hard.indexOf(tc[1]) - 2, `Entrenching tools before the Tech Centre's second upgrade (${tc[1]})`);
  ok(['assault', 'holdline'].includes(hard[hard.indexOf('entrenching') + 1]), 'and a doctrine branch straight after it');
  ok(LIST.every(id => hard.includes(id)) && hard.length === LIST.length + 3, 'nothing of the old list dropped');
  // Motorised infantry once infantry is over a third of the army by value.
  const foot = arena();
  for (let i = 0; i < 6; i++) addUnit(foot, 0, 'grenadier', 10 + i, 10);
  addUnit(foot, 0, 'tank', 20, 10);
  const paced: UpgradeId[] = ['refining', 'engines', 'engines2', 'fieldrepair', 'refining2'];
  const fp = researchList(foot, 0, 'normal', paced);
  ok(fp.includes('motorised') && !fp.includes('fieldrepair'), 'an infantry army: Motorised infantry in place of Field workshops');
  const fl = researchList(foot, 0, 'normal', ['refining', 'plating']);
  ok(fl.indexOf('motorised') > fl.indexOf('engines2') && fl.indexOf('engines2') > fl.indexOf('engines'), 'or appended after the Engines marks it needs');
  const tanks = arena();
  for (let i = 0; i < 4; i++) addUnit(tanks, 0, 'tank', 10 + i * 2, 10);
  addUnit(tanks, 0, 'rifleman', 20, 10);
  ok(!researchList(tanks, 0, 'normal', paced).includes('motorised'), 'an armoured army: no Motorised infantry');
  // The doctrine: Assault against three defences, Hold the line when outmatched, adopted once Entrenching tools is done.
  const forts = arena();
  for (let i = 0; i < 3; i++) addBuilding(forts, 1, 'turret', 40 + i * 2, 40);
  ok(infantryDoctrineFor(forts, 0, forts.buildings.filter(b => b.owner === 1)) === 'assault', 'Assault doctrine against three defences');
  const weak = arena();
  for (let i = 0; i < 8; i++) addUnit(weak, 1, 'tank', 40 + i, 40);
  addUnit(weak, 0, 'rifleman', 10, 10);
  ok(infantryDoctrineFor(weak, 0, []) === 'holdline', 'Hold the line when outmatched');
  const adopt = arena();
  adopt.players[0].upgrades = ['fieldtraining', 'entrenching'];
  for (let i = 0; i < 3; i++) addBuilding(adopt, 1, 'turret', 40 + i * 2, 40);
  researchList(adopt, 0, 'normal', LIST);
  ok(adopt.players[0].doctrines?.infantrycommand === 'assault', 'the doctrine is adopted once Entrenching tools is done');
  // The School in the plan once Field training is done.
  ok(infantryStructures(on, 0, 'hard').length === 0 && infantryStructures(adopt, 0, 'easy').length === 0 && infantryStructures(off, 0, 'hard').length === 0, 'no School before Field training, on Easy or off');
  ok(JSON.stringify(infantryStructures(adopt, 0, 'normal')) === JSON.stringify([['infantryschool', 1]]), 'the School once Field training is done');
  // Composition by role.
  const pick = arena();
  standAll(pick);
  ok(infantryPick(pick, 0, 'easy', [], true, false, false) === null && infantryPick(arena(OFF), 0, 'hard', [], true, false, false) === null, 'Easy and off: the old draw');
  ok(infantryPick(pick, 0, 'hard', [], true, false, false) === 'rocketeer', 'against armour before the School: the Rocketeer stands in for the AT Team');
  pick.players[0].upgrades = ['fieldtraining', 'entrenching'];
  addBuilding(pick, 0, 'infantryschool', 4, 12);
  ok(infantryPick(pick, 0, 'hard', [], true, false, false) === 'atteam', 'with the School and Entrenching tools: AT Teams against armour');
  ok(infantryPick(pick, 0, 'hard', [], false, true, false) === 'mgteam', 'Machine Gun Teams against infantry');
  ok(infantryPick(pick, 0, 'hard', [], false, false, true) === 'mortarteam', 'Mortar Teams against defences');
  const mix = pick.units.filter(u => u.owner === 0);
  for (let i = 0; i < 3; i++) mix.push(addUnit(pick, 0, 'atteam', 10 + i, 20));
  ok(infantryPick(pick, 0, 'hard', mix, true, false, false) !== 'atteam', 'and the next kind once its share is met');
  for (let i = 0; i < PICKET_HOLD - 3; i++) mix.push(addUnit(pick, 0, 'marksman', 10 + i, 22));
  const fullPicks = [true, false].map(armour => infantryPick(pick, 0, 'hard', mix, armour, !armour, false));
  ok(medicsWanted(pick, 0, 'hard', 3, 30) === MEDIC_MAX && medicsWanted(pick, 0, 'hard', 3, MEDIC_PER - 1) === 0 && medicsWanted(pick, 0, 'hard', 1, 30) === 1, `Medics: one per ${MEDIC_PER} soldiers, at most ${MEDIC_MAX}, never above the commander's own number`);
  const br = arena();
  const brMen = [...Array(INFANTRY_BRAKE - 1)].map((_, i) => addUnit(br, 0, 'rifleman', 10 + i, 30));
  ok(!infantryBrake(br, 0, 'hard', brMen), `${INFANTRY_BRAKE - 1} soldiers at home: training goes on`);
  brMen.push(addUnit(br, 0, 'grenadier', 10, 31));
  ok(infantryBrake(br, 0, 'hard', brMen), `${INFANTRY_BRAKE} soldiers outside every wave: no more for now`);
  ok(!infantryBrake(br, 0, 'easy', brMen) && !infantryBrake(arena(OFF), 0, 'hard', brMen), 'never on Easy or off');
  ok(!infantryBrake(arena({ ...ON, pace: 'long' }), 0, 'hard', brMen), 'nor at a paced size (Long)');
  br.ai[0].waveIds = [brMen[0].id];
  ok(!infantryBrake(br, 0, 'hard', brMen), 'a soldier in a wave does not count');
  ok(medicsWanted(pick, 0, 'easy', 3, 30) === 3 && medicsWanted(arena(OFF), 0, 'hard', 3, 30) === 3, "Easy and off: the commander's own number");
  ok(fullPicks.every(k => k !== null && !HOLDERS.includes(k)), `with ${PICKET_HOLD} MG and AT Teams and Marksmen for the picket, the mobile stand-ins instead (${fullPicks.join(', ')})`);
  // Skyhunters against the value of the aircraft, one per aircraft at most.
  const sky = arena();
  const gunship = addUnit(sky, 1, 'gunship', 30, 30);
  ok(skyhunterWanted(sky, 0, [gunship], 0), 'a Gunship and no anti-air: a Skyhunter');
  ok(!skyhunterWanted(sky, 0, [gunship], 1), 'never more Skyhunters than enemy aircraft');
  const two = [gunship, addUnit(sky, 1, 'gunship', 31, 30)];
  for (let i = 0; i < Math.ceil((2 * UNITS.gunship.cost) / UNITS.skyhunter.cost); i++) addUnit(sky, 0, 'skyhunter', 10 + i, 10);
  ok(!skyhunterWanted(sky, 0, two, 0), 'anti-air worth as much as the aircraft: none');
});

/** Section 3: the commander's moves in the field (holding ground, garrisons, the Rangers, the Bunker). */
const field = quiet((ok: Ok) => {
  // Holding ground: idle infantry at the staging point beyond the home guard walks to the picket.
  const h = arena();
  const stage = { x: 20, y: 32 };
  const picket = { x: 30, y: 32 };
  const men = [...Array(HOME_GUARD + 3)].map((_, i) => addUnit(h, 0, i < 3 ? 'mgteam' : 'rifleman', stage.x + (i % 3), stage.y + Math.floor(i / 3)));
  holdGround(h, 0, 'hard', men, stage, picket);
  const going = men.filter(u => u.order.type === 'attackMove');
  ok(going.length === 3 && going.every(u => u.kind === 'mgteam'), `beyond the home guard of ${HOME_GUARD}, the teams go forward first (${going.length} went)`);
  const e = arena();
  const emen = [...Array(HOME_GUARD + 3)].map((_, i) => addUnit(e, 0, 'mgteam', stage.x + (i % 3), stage.y + Math.floor(i / 3)));
  holdGround(e, 0, 'easy', emen, stage, picket);
  ok(emen.every(u => u.order.type === 'idle'), 'Easy holds no ground');
  // Section 4: a smaller home guard once two defences stand; the picket's keepers stay out of the waves.
  const hg = arena();
  ok(homeGuard(hg, 0) === HOME_GUARD, `no defences: a home guard of ${HOME_GUARD}`);
  addBuilding(hg, 0, 'turret', 10, 40);
  addBuilding(hg, 0, 'turret', 14, 40);
  ok(homeGuard(hg, 0) === HOME_GUARD_DEFENDED, `two turrets standing: a home guard of ${HOME_GUARD_DEFENDED}`);
  const gmen = [...Array(5)].map((_, i) => addUnit(hg, 0, 'rifleman', stage.x + (i % 3), stage.y + Math.floor(i / 3)));
  holdGround(hg, 0, 'hard', gmen, stage, picket);
  ok(gmen.filter(u => u.order.type === 'attackMove').length === 5 - HOME_GUARD_DEFENDED, 'and the rest go forward');
  const kp = arena();
  const home = { x: 10, y: 32 };
  const teams = [...Array(PICKET_HOLD + 2)].map((_, i) => addUnit(kp, 0, HOLDERS[i % HOLDERS.length], home.x + 2 + (i % 4), home.y + Math.floor(i / 4)));
  const distant = addUnit(kp, 0, 'atteam', home.x + 50, home.y);
  const rifle = addUnit(kp, 0, 'rifleman', home.x + 2, home.y + 3);
  const keep = picketKeepers(kp, 0, 'hard', [...teams, distant, rifle], home, 30);
  ok(keep.size === PICKET_HOLD && teams.slice(0, PICKET_HOLD).every(u => keep.has(u.id)) && !keep.has(distant.id) && !keep.has(rifle.id), `the ${PICKET_HOLD} longest-serving weapon teams and Marksmen within reach keep the picket`);
  ok(picketKeepers(kp, 0, 'easy', teams, home, 30).size === 0 && picketKeepers(arena(OFF), 0, 'hard', [], home, 30).size === 0, 'none on Easy or off');
  holdGround(kp, 0, 'hard', [...teams, distant, rifle], { x: 0, y: 0 }, picket, keep, null, false);
  ok(teams.slice(0, PICKET_HOLD).every(u => u.order.type === 'attackMove') && teams.slice(PICKET_HOLD).every(u => u.order.type === 'idle') && rifle.order.type === 'idle', 'the keepers walk to the picket even while a wave gathers; nobody else does');
  const skies = [...Array(SKY_HOME + 2)].map((_, i) => addUnit(kp, 0, 'skyhunter', home.x + i, home.y - 2));
  const sg = skyGuard(kp, skies, home, 30);
  ok(sg.size === SKY_HOME && skies.slice(0, SKY_HOME).every(u => sg.has(u.id)) && skyGuard(arena(OFF), skies, home, 30).size === 0, `the ${SKY_HOME} longest-serving Skyhunters stay at home, the rest ride with the wave (none kept off)`);
  ok(JSON.stringify(medicsWait(kp, 0, 'hard', stage, picket)) === JSON.stringify(stage),'Medics wait at the staging point while nobody holds the picket');
  addUnit(kp, 0, 'rifleman', picket.x + 1, picket.y);
  ok(JSON.stringify(medicsWait(kp, 0, 'hard', stage, picket)) === JSON.stringify(picket) && JSON.stringify(medicsWait(kp, 0, 'easy', stage, picket)) === JSON.stringify(stage), 'and at the picket once infantry holds it (not on Easy)');
  // The picket point takes cover where there is any.
  const cv = arena();
  setTile(cv, 33, 32, 't');
  const spot = picketSpot(cv, picket);
  ok(coverAt(cv, spot.x, spot.y) && Math.hypot(spot.x - picket.x, spot.y - picket.y) <= 3, `the picket stands in cover beside the woods (${spot.x}, ${spot.y})`);
  ok(JSON.stringify(picketSpot(arena(), picket)) === JSON.stringify(picket), 'and on open ground where it is');
  // Clearing garrisons: the wave's Shock Troopers and Mortar Teams go for a manned Bunker in its path.
  const g = arena();
  const bunker = addBuilding(g, 1, 'bunker', 34, 30);
  const inside = addUnit(g, 1, 'rifleman', 0.5, 0.5);
  g.units = g.units.filter(u => u.id !== inside.id);
  bunker.garrison = [inside];
  const wave = [addUnit(g, 0, 'shocktrooper', 26, 30), addUnit(g, 0, 'mortarteam', 26, 31), addUnit(g, 0, 'rifleman', 26, 32)];
  clearGarrisons(g, 0, wave, { x: 26, y: 31 }, [bunker]);
  ok(wave[0].order.type === 'attack' && wave[1].order.type === 'attack' && wave[2].order.type === 'idle', 'the Shock Trooper and the Mortar Team go for the manned Bunker; the Rifleman does not');
  // The Rangers, beside the wave's target once the wave is near it.
  const r = arena();
  standAll(r);
  r.players[0].upgrades = ['fieldtraining', 'entrenching'];
  addBuilding(r, 0, 'infantryschool', 4, 12);
  const r1 = tick(r, 1);
  r1.powers![0].rangers = 0;
  const target = addBuilding(r1, 1, 'barracks', 50, 40);
  const rw = [0, 1, 2, 3].map(i => addUnit(r1, 0, 'rifleman', 41 + i * 0.5, 41));
  const before = r1.units.length;
  useRangers(r1, 0, 'hard', rw, [target], null, []);
  ok(r1.units.length === before + RANGERS.length && r1.powers![0].rangers! > 0, 'the Rangers drop beside the target of a wave within reach of it');
  const r2 = tick(r, 1);
  r2.powers![0].rangers = 0;
  const far = addBuilding(r2, 1, 'barracks', 58, 58);
  const fw = [0, 1, 2].map(i => addUnit(r2, 0, 'rifleman', 10 + i, 40));
  const before2 = r2.units.length;
  useRangers(r2, 0, 'hard', fw, [far], null, []);
  ok(r2.units.length === before2, 'not while the wave is far from it');
  // The Bunker stays manned while an enemy army is near (with the toggle), and empties when calm without it.
  for (const on of [true, false]) {
    const b = arena(on ? ON : OFF);
    const bk = addBuilding(b, 0, 'bunker', 20, 20);
    const man = addUnit(b, 0, 'rifleman', 0.5, 0.5);
    b.units = b.units.filter(u => u.id !== man.id);
    bk.garrison = [man];
    const foes = [0, 1, 2].map(i => addUnit(b, 1, 'tank', 36 + i, 22));
    structuresPlan(b, 0, 'hard', { x: 10, y: 10 }, b.units.filter(u => u.owner === 0), foes, new Set());
    ok(!!bk.garrison?.length === on, on ? 'with Infantry Command a Bunker stays manned with an army 16 tiles off' : 'without it the Bunker empties when not under fire, as before');
  }
  // A braced team on attack-move turns to an enemy in range rather than walking after one out of it.
  const a = arena();
  const team = addUnit(a, 0, 'atteam', 30.5, 30.5);
  const nearTank = post(a, 1, 'tank', 34.5, 30.5);
  const farTank = post(a, 1, 'tank', 37.5, 30.5);
  doMove(a, 0, [team.id], 45, 30.5, true);
  team.engage = farTank.id;
  const a2 = tick(a, 4);
  ok(unitIn(a2, team.id)!.engage === nearTank.id, 'a braced team on attack-move takes the enemy in range');
});

function purity(ok: Ok): void {
  const src = readFileSync(new URL('../src/sim/infantry.ts', import.meta.url), 'utf8');
  ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(src), 'infantry.ts: no dice and no clock');
  const ai = readFileSync(new URL('../src/sim/aiInfantry.ts', import.meta.url), 'utf8');
  ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(ai), 'aiInfantry.ts: no dice and no clock');
  const s = arena();
  ok(processAction(s, { type: 'queue', category: 'infantry', kind: 'shocktrooper' } as never) === s, 'an illegal queue returns the same state');
  ok(processAction(s, { type: 'power', power: 'rangers', x: 10, y: 10 } as never) === s, 'a power not held returns the same state');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Infantry Command: the setup', setup],
  ['Infantry Command: research gates and Field training', gating],
  ['Infantry Command: cover', cover],
  ['Infantry Command: digging in', digging],
  ['Infantry Command: suppression', suppression],
  ['Infantry Command: braced weapon teams', braced],
  ['Infantry Command: the Marksman', marksman],
  ['Infantry Command: the Shock Trooper and Hold the line', shock],
  ['Infantry Command: the Rangers', rangers],
  ['Infantry Command: saves', saves],
  ['Infantry Command: off is the old battle', offIsAbsent],
  ["Infantry Command: the commander's choices", commander],
  ['Infantry Command: the commander in the field', field],
  ['Infantry Command: whole computer battles', battles],
  ['Infantry Command: purity', purity],
];

/** Run on its own: npx tsx scripts/drive-infantry.ts */
if (process.argv[1] && process.argv[1].endsWith('drive-infantry.ts')) {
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
