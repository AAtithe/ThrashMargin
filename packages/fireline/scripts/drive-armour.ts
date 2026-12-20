/**
 * Armour Command (round 11; setup.armourCommand, src/sim/armour.ts, fireline-round11-vehicles.md
 * section 2): the harness sections. Each rule is proved by what happens in the simulation: damage
 * measured off real hits, turns, mines, wrecks and mending measured off real ticks. Imported by
 * drive.ts, so its assertions count in the main totals; the whole computer battle is a deep section.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { AMBUSH_OUT, APC_WAVE, BUSY_LINE_CREDITS, FLAK_SKY, MINE_OUT, SMOKE_REACH, TO_TRUCK, TRUCK_REACH, armedAir, armourAiOn, armourField, armourLoadouts, armourMix, armourResearch, armourStructures, behindResearch, busyLine, flakGate, mendHurt, mineSpots, quietSky, truckStays } from '../src/sim/aiArmour';
import { arcOf, armourCommandOn, armourTakenMul, backingOff, hullDown, mineSeen, noteThreat, veiled, worksOnly } from '../src/sim/armour';
import { canQueue, doMove } from '../src/sim/commands';
import { linesFor } from '../src/sim/fortify';
import { dist } from '../src/sim/grid';
import { powerProblem } from '../src/sim/mission';
import { doctrineProblem, researchProblem } from '../src/sim/research';
import { stealthSeen } from '../src/sim/sites';
import {
  AMBUSH_RANGE,
  AMBUSH_TICKS,
  APC_BAIL_HP,
  ARC_FRONT,
  ARC_REAR,
  ARMOUR_COMMAND_GATES,
  ARMOUR_COMMAND_KINDS,
  BATTLE_LINES,
  BREAKTHROUGH_DAMAGE,
  BUILD_MENU,
  BUILDINGS,
  DAMAGE_VS,
  DEFAULT_SETUP,
  GRAND_PRESETS,
  HEAVY_WORKS_KINDS,
  HULLDOWN_TAKEN,
  HULLDOWN_TICKS,
  LEGACY_SETUP,
  LINES,
  MINE_CAP,
  MINE_CLEAR_TICKS,
  MINE_DAMAGE,
  MINE_LOAD,
  MODULES,
  POWERS,
  REVERSE_RANGE,
  REVERSE_SPEED,
  REVERSE_TICKS,
  SKIRMISH_POWERS,
  SKIRTS_TAKEN,
  SMOKE_SEEN,
  SMOKE_TICKS,
  UNITS,
  UPGRADES,
  VEHICLE_MENU,
  WORKS_BUILD,
  WORKS_MEND_HP,
  WRECK_ENEMY_SHARE,
  WRECK_OWN_SHARE,
  WRECK_RECOVER_TICKS,
  WRECK_TICKS,
  type BuildingKind,
  type ModuleId,
  type Owner,
  type SkirmishSetup,
  type UnitKind,
  type UpgradeId,
} from '../src/sim/rules';
import { addBuilding, addUnit, buildTicksFor, createInitialState, maxHpOf, migrateState, normaliseSetup, researchGateOf, researchMissing, techAllowed, unlocked, visibility } from '../src/sim/state';
import type { GameState, Projectile, Unit } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const ON: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', research: 'lines', credits: 50000, armourCommand: true, highTiers: true, strategicBuildings: true };
const OFF: Partial<SkirmishSetup> = { ...ON, armourCommand: false };
const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const fresh = (setup: Partial<SkirmishSetup> = ON, seed = 'armcmd', autopilot = false, difficulty: 'easy' | 'normal' | 'hard' = 'normal'): GameState =>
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
  const s = fresh(setup, 'armcmd-arena');
  s.units = [];
  s.explored = '1'.repeat(s.mapW * s.mapH);
  s.tiles = 'g'.repeat(s.mapW * s.mapH);
  s.ore = s.ore.map(() => 0);
  return s;
}
const C = { x: 32, y: 32 };
/** A unit standing still where it is put, never answering fire, facing (fx, fy). */
function post(s: GameState, owner: Owner, kind: UnitKind, x: number, y: number, fx = 1, fy = 0): Unit {
  const u = addUnit(s, owner, kind, x, y);
  u.stance = 'hold';
  u.fx = fx;
  u.fy = fy;
  return u;
}
/** The first hit's damage on `target` (the shooter on guard). */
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
/** Ticks until `target` is first hurt (limit if never). */
function ticksToHit(s: GameState, targetId: number, limit = 200): number {
  const hp0 = unitIn(s, targetId)!.hp;
  let x = s;
  for (let i = 1; i <= limit; i++) {
    x = tick(x, 1);
    if ((unitIn(x, targetId)?.hp ?? 0) < hp0) return i;
  }
  return limit;
}
/** Every structure the line and the gated kinds ask for, in a row along the top. */
function standAll(s: GameState, owner: Owner = 0, y = 4, works = false): void {
  let x = 4;
  const kinds: BuildingKind[] = ['power', 'power', 'power', 'power', 'power', 'barracks', 'researchlab', 'techcentre', 'factory', 'protoworks', 'battlecommand'];
  if (works) kinds.push('armourworks');
  for (const k of kinds) {
    addBuilding(s, owner, k, x, y);
    x += BUILDINGS[k].w + 1;
  }
}
const shot = (u: Unit, fromX: number, fromY: number, owner: Owner, shooter = 0, weapon: Projectile['weapon'] = 'shell', splash = 0): Projectile =>
  ({ id: 0, owner, weapon, fromX, fromY, toX: u.x, toY: u.y, firedAt: 0, hitAt: 0, target: u.id, damage: 50, splash, shooter }) as Projectile;

function setup(ok: Ok): void {
  ok(DEFAULT_SETUP.armourCommand === true, 'a new skirmish has Armour Command on');
  ok(LEGACY_SETUP.armourCommand === false, 'the legacy setup has it off');
  ok(Object.values(GRAND_PRESETS).every(p => p.armourCommand === true), 'every Grand War preset has it on');
  ok(normaliseSetup({ map: 'plains', tech: 'advanced', research: 'lines' }).armourCommand === false, 'a setup without the key reads as off');
  ok(normaliseSetup({ ...DEFAULT_SETUP }).armourCommand === true, 'the default setup keeps it on');
  ok(normaliseSetup({ ...DEFAULT_SETUP, armourCommand: 'yes' as never }).armourCommand === false, 'anything but true reads as off');
  ok(normaliseSetup({ ...DEFAULT_SETUP, tech: 'standard' }).armourCommand === false, 'standard tech never has it');
  ok(normaliseSetup({ ...DEFAULT_SETUP, research: 'classic' }).armourCommand === false, 'classic research never has it (it is a development line)');
  const s = fresh();
  ok(armourCommandOn(s) && !armourCommandOn(fresh(OFF)), 'on when set up with it, off when turned off');
  for (const k of ARMOUR_COMMAND_KINDS) {
    ok(techAllowed(s, 0, k), `${k}: allowed with Armour Command`);
    ok(!techAllowed(fresh(OFF), 0, k), `${k}: refused without it`);
  }
  const m = fresh();
  m.mission = {} as GameState['mission'];
  ok(!armourCommandOn(m), 'never in a mission');
  ok(linesFor(s)[linesFor(s).length - 1] === 'armourcommand', 'the Armour Command line closes the tree');
  ok(!linesFor(fresh(OFF)).includes('armourcommand'), 'and is absent without it');
  // The sixteen combinations of the four toggled lines, each in its order after the five.
  for (let bits = 0; bits < 16; bits++) {
    const st = { ...ON, fortification: !!(bits & 1), airCommand: !!(bits & 2), infantryCommand: !!(bits & 4), armourCommand: !!(bits & 8) };
    const want = [...Object.keys(LINES), ...(bits & 1 ? ['fortification'] : []), ...(bits & 2 ? ['aircommand'] : []), ...(bits & 4 ? ['infantrycommand'] : []), ...(bits & 8 ? ['armourcommand'] : [])];
    ok(linesFor(fresh(st)).join() === want.join(), `lines with toggles ${bits}: ${want.slice(5).join(', ') || 'the five'}`);
  }
  ok(!(LINES as Record<string, unknown>)['armourcommand'], 'never one of the five standing development lines');
  ok(BATTLE_LINES.armourcommand.marks.join() === 'heavyassembly,combateng' && BATTLE_LINES.armourcommand.fork.join() === 'breakthrough,hulldown', 'Heavy assembly, Combat engineering, then the doctrine fork');
  ok(UPGRADES.heavyassembly.cost === 2500 && UPGRADES.combateng.cost === 3500 && UPGRADES.breakthrough.cost === 4500 && UPGRADES.hulldown.cost === 4500, 'marks cost 2500, 3500 and 4500');
  ok(UPGRADES.heavyassembly.ticks === 900 && UPGRADES.combateng.ticks === 1100 && UPGRADES.hulldown.ticks === 1300, 'and take 900, 1100 and 1300 ticks');
  ok(UPGRADES.heavyassembly.requires.join() === 'researchlab,factory' && UPGRADES.combateng.requires.includes('techcentre'), 'Mk I needs a Research Lab, Mk II a Tech Centre too');
  ok(SKIRMISH_POWERS.smoke === 'armourworks' && POWERS.smoke.cooldown === 1800 && POWERS.smoke.radius === 3, 'the Armour Works grants the Smoke screen, radius 3, three minutes to charge');
  ok(BUILD_MENU[BUILD_MENU.length - 7] === 'armourworks', 'the Armour Works closes the Structures list, before the Dry Dock and the Coastal Gun (round 12) and production chains\' four');
  ok(JSON.stringify(VEHICLE_MENU.slice(-4)) === JSON.stringify(['tankdestroyer', 'apc', 'mortar', 'pioneer']), 'the four close the Vehicles list');
  ok(UNITS.tankdestroyer.cost === 1300 && UNITS.tankdestroyer.hp === 420 && UNITS.tankdestroyer.weapon!.damage === 110 && UNITS.tankdestroyer.fixedGun && UNITS.tankdestroyer.ambush, 'the Tank Destroyer: 1300, 420 hp, a 110 shell, fixed gun and ambush');
  ok(UNITS.apc.carries === 4 && UNITS.apc.armor === 'light' && UNITS.mortar.weapon!.kind === 'artillery' && UNITS.mortar.weapon!.minRange === 1.5, 'the APC carries four; the Mortar Carrier fires artillery from 1.5 tiles');
  ok(UNITS.pioneer.minelayer && !UNITS.pioneer.weapon, 'the Pioneer lays mines and carries no gun');
  ok(DAMAGE_VS.mine.infantry === 0 && DAMAGE_VS.mine.light === 1 && DAMAGE_VS.mine.heavy === 0.8 && DAMAGE_VS.mine.building === 0, 'a mine hurts vehicles only');
  ok(MODULES.skirts.unlock === 'heavyassembly' && MODULES.skirts.fits.includes('tank') && MODULES.skirts.fits.includes('apc') && !MODULES.skirts.fits.includes('buggy'), 'Side skirts: Heavy assembly, the heavier hulls and the APC');
  ok(researchProblem(fresh(OFF), 0, 'heavyassembly') === 'Not in this battle', 'Armour Command research is refused without the toggle');
  // Ashen's overlay.
  const a = fresh({ ...ON, factions: ['ashen', 'meridian'] });
  ok(maxHpOf(addUnit(a, 0, 'tankdestroyer', 10, 10)) === 365 && maxHpOf(addUnit(a, 0, 'pioneer', 12, 10)) === 520, 'Ashen: a frailer Tank Destroyer and Pioneer');
  // An older save loads with it off.
  const raw = copy(s) as unknown as { setup: Record<string, unknown> };
  delete raw.setup.armourCommand;
  const back = migrateState(raw)!;
  ok(back && back.setup!.armourCommand === false && !armourCommandOn(back), 'an older save loads with it off');
}

const gating = quiet((ok: Ok) => {
  const s = arena();
  standAll(s);
  const p = s.players[0];
  p.upgrades = [];
  for (const [k, id] of Object.entries(ARMOUR_COMMAND_GATES) as [UnitKind, UpgradeId][]) {
    ok(researchGateOf(s, k) === id && researchMissing(s, 0, k) === id, `${k}: waits for ${id}`);
    ok(processAction(s, { type: 'queue', category: 'vehicle', kind: k } as never) === s, `${k}: the refused queue returns the same state`);
  }
  for (const k of ['buggy', 'tank', 'apc', 'mortar'] as UnitKind[]) ok(canQueue(s, 0, 'vehicle', k), `${k}: open from the start`);
  const o0 = arena(OFF);
  standAll(o0);
  o0.players[0].upgrades = [];
  for (const k of ['artillery', 'flak', 'repairtruck', 'mechinf', 'outrider'] as UnitKind[])
    if (k in UNITS) ok(canQueue(s, 0, 'vehicle', k) === canQueue(o0, 0, 'vehicle', k) && researchMissing(s, 0, k) === researchMissing(o0, 0, k), `${k}: gated exactly as without Armour Command`);
  ok(!canQueue(s, 0, 'vehicle', 'tankdestroyer'), 'the Tank Destroyer waits for Heavy assembly');
  ok(!unlocked(s, 0, 'armourworks') && processAction(s, { type: 'queue', category: 'building', kind: 'armourworks' } as never) === s, 'the Armour Works waits for Heavy assembly');
  p.upgrades = ['heavyassembly'];
  ok(unlocked(s, 0, 'armourworks') && canQueue(s, 0, 'vehicle', 'tankdestroyer'), 'Heavy assembly: the Works and the Tank Destroyer open');
  ok(!canQueue(s, 0, 'vehicle', 'bastion'), 'no Bastion without a Works standing');
  ok(!canQueue(s, 0, 'vehicle', 'pioneer'), 'no Pioneer without Combat engineering');
  addBuilding(s, 0, 'armourworks', 4, 12);
  ok(canQueue(s, 0, 'vehicle', 'bastion'), 'with the Works: the Bastion');
  ok(!canQueue(s, 0, 'vehicle', 'pioneer') && !canQueue(s, 0, 'vehicle', 'atomictank'), 'the Pioneer and Atomic Tank wait for Combat engineering');
  p.upgrades.push('combateng');
  ok(canQueue(s, 0, 'vehicle', 'pioneer'), 'Combat engineering opens the Pioneer');
  // Toggle off: every old vehicle opens as before.
  const o = arena(OFF);
  standAll(o);
  o.players[0].upgrades = [];
  for (const k of Object.keys(ARMOUR_COMMAND_GATES) as UnitKind[]) ok(researchGateOf(o, k) !== ARMOUR_COMMAND_GATES[k] || UNITS[k].research === ARMOUR_COMMAND_GATES[k], `${k}: without Armour Command no new gate is read`);
  ok(!worksOnly(o, 'bastion') && worksOnly(s, 'bastion'), 'Works-only reads only with the toggle');
  // The doctrine fork.
  const d = arena();
  standAll(d);
  d.players[0].upgrades = ['heavyassembly'];
  ok(researchProblem(d, 0, 'breakthrough') !== null && processAction(d, { type: 'research', upgrade: 'breakthrough' } as never) === d, 'the doctrine waits for Combat engineering, with the same state');
  d.players[0].upgrades = ['heavyassembly', 'combateng'];
  ok(doctrineProblem(d, 0, 'armourcommand', 'hulldown') === null, 'then a doctrine may be chosen');
  const chose = processAction(d, { type: 'doctrine', line: 'armourcommand', branch: 'breakthrough' } as never);
  ok(chose !== d && chose.players[0].doctrines?.armourcommand === 'breakthrough', 'Breakthrough chosen');
  ok(researchProblem(chose, 0, 'hulldown') === 'Doctrine closed' && researchProblem(chose, 0, 'breakthrough') === null, 'Hull-down closes; Breakthrough may be researched');
});

const works = quiet((ok: Ok) => {
  const s = arena();
  standAll(s, 0, 4, true);
  s.players[0].upgrades = ['heavyassembly', 'combateng', 'plating', 'plating2'];
  for (const k of HEAVY_WORKS_KINDS) ok(buildTicksFor(s, 0, k) === Math.round(UNITS[k].buildTicks * WORKS_BUILD), `${k}: ${buildTicksFor(s, 0, k)} ticks at the Works (x${WORKS_BUILD})`);
  ok(buildTicksFor(s, 0, 'tank') === UNITS.tank.buildTicks && buildTicksFor(arena(OFF), 0, 'bastion') === UNITS.bastion.buildTicks, 'everything else, and every kind without the toggle, as before');
  // A Bastion queued behind a tank comes out of the Works, the tank out of the Factory.
  let x = processAction(s, { type: 'queue', category: 'vehicle', kind: 'tank' } as never);
  x = processAction(x, { type: 'queue', category: 'vehicle', kind: 'bastion' } as never);
  ok(x.players[0].queues.vehicle.length === 2, 'both queued');
  const before = new Set(x.units.map(u => u.id));
  x = tick(x, 400);
  const out = x.units.filter(u => !before.has(u.id));
  const wk = x.buildings.find(b => b.kind === 'armourworks')!;
  const fac = x.buildings.find(b => b.kind === 'factory')!;
  const bas = out.find(u => u.kind === 'bastion');
  const tk = out.find(u => u.kind === 'tank');
  const near = (u: Unit, b: { x: number; y: number }) => Math.hypot(u.x - (b.x + 1.5), u.y - (b.y + 1.5));
  ok(bas && tk, `both built (${out.map(u => u.kind).join(', ')})`);
  if (bas && tk) ok(near(bas, wk) < near(bas, fac) && near(tk, fac) < near(tk, wk), 'the Bastion from the Works, the tank from the Factory');
  // With the Works gone a Works kind waits on the queue.
  const g = processAction(s, { type: 'queue', category: 'vehicle', kind: 'bastion' } as never);
  g.buildings = g.buildings.filter(b => b.kind !== 'armourworks');
  const g2 = tick(g, 300);
  ok(!g2.units.some(u => u.kind === 'bastion'), 'without a Works no Bastion is built');
  // Mending: own vehicles within two tiles, 12 hp every 10 ticks; an enemy's and a far one untouched.
  const m = arena();
  addBuilding(m, 0, 'power', 4, 4);
  addBuilding(m, 0, 'power', 8, 4);
  const w = addBuilding(m, 0, 'armourworks', 20, 20);
  const hurt = post(m, 0, 'tank', w.x + 4.5, w.y + 1.5);
  hurt.hp = 100;
  const far = post(m, 0, 'tank', w.x + 9.5, w.y + 1.5);
  far.hp = 100;
  const foe = post(m, 1, 'buggy', w.x + 1.5, w.y + 4.5);
  foe.stance = 'hold';
  const fh = foe.hp - 10;
  foe.hp = fh;
  const m2 = tick(m, 20);
  ok(unitIn(m2, hurt.id)!.hp === 100 + 2 * WORKS_MEND_HP, `a hurt tank beside the Works mends ${2 * WORKS_MEND_HP} in 20 ticks (${unitIn(m2, hurt.id)!.hp})`);
  ok(unitIn(m2, far.id)!.hp === 100, 'one further off does not');
  ok((unitIn(m2, foe.id)?.hp ?? fh) <= fh, "nor does the enemy's");
});

const arcs = quiet((ok: Ok) => {
  // A Pioneer (no gun, so its hull never turns) facing east, hit by a tank from the east, north and west.
  const run = (setup: Partial<SkirmishSetup>, fx: number, fy: number, prep?: (s: GameState, t: Unit) => void): number => {
    const s = arena(setup);
    const t = post(s, 1, 'pioneer', C.x + 0.5, C.y + 0.5, fx, fy);
    addUnit(s, 0, 'tank', C.x + 3.5, C.y + 0.5);
    prep?.(s, t);
    return firstHit(s, t.id);
  };
  const base = run(OFF, 1, 0);
  ok(base > 0, `without Armour Command a shell does ${base}`);
  ok(run(OFF, -1, 0) === base && run(OFF, 0, 1) === base, 'and it does the same whichever way the hull faces');
  const front = run(ON, 1, 0);
  const side = run(ON, 0, 1);
  const rear = run(ON, -1, 0);
  const near = (a: number, b: number) => Math.abs(a - b) <= 1;
  ok(near(front, base * ARC_FRONT), `the front arc takes x${ARC_FRONT}: ${front} of ${base}`);
  ok(side === base, `the side takes it all: ${side}`);
  ok(near(rear, base * ARC_REAR), `the rear arc takes x${ARC_REAR}: ${rear}`);
  // Hull-down (its side's doctrine, still HULLDOWN_TICKS): less again in front, nothing elsewhere.
  const hd = (s: GameState, t: Unit) => {
    s.players[1].upgrades = ['hulldown'];
    t.settled = HULLDOWN_TICKS;
  };
  ok(near(run(ON, 1, 0, hd), base * ARC_FRONT * HULLDOWN_TAKEN), `hull-down in front: x${ARC_FRONT * HULLDOWN_TAKEN}`);
  ok(run(ON, 0, 1, hd) === side, 'hull-down does nothing for the side');
  ok(near(run(ON, 1, 0, (s, t) => (t.settled = HULLDOWN_TICKS)), front), 'and nothing without the doctrine');
  // Breakthrough: the shooter's side, its vehicles, on the side and rear.
  const bt = (s: GameState) => (s.players[0].upgrades = ['breakthrough']);
  ok(near(run(ON, 0, 1, bt), base * BREAKTHROUGH_DAMAGE), `Breakthrough on the side: x${BREAKTHROUGH_DAMAGE}`);
  ok(near(run(ON, -1, 0, bt), base * ARC_REAR * BREAKTHROUGH_DAMAGE), 'and the rear');
  ok(near(run(ON, 1, 0, bt), front), 'never the front');
  // Side skirts: side and rear x0.85 (on the pure multiplier, the Pioneer takes no module).
  const s = arena();
  const u = post(s, 1, 'tank', C.x + 0.5, C.y + 0.5, 1, 0);
  u.modules = ['skirts'];
  ok(armourTakenMul(s, u, shot(u, C.x + 0.5, C.y + 3.5, 0)) === SKIRTS_TAKEN, 'Side skirts on the side');
  ok(Math.abs(armourTakenMul(s, u, shot(u, C.x - 3, C.y + 0.5, 0)) - ARC_REAR * SKIRTS_TAKEN) < 1e-9, 'and the rear');
  ok(armourTakenMul(s, u, shot(u, C.x + 3.5, C.y + 0.5, 0)) === ARC_FRONT, 'not the front');
  // What arcs never touch.
  ok(armourTakenMul(s, u, shot(u, C.x - 3, C.y + 0.5, 0, 0, 'artillery', 1)) === 1, 'splash: no arc');
  ok(armourTakenMul(s, u, shot(u, C.x - 3, C.y + 0.5, 0, 0, 'flame')) === 1, 'flame: no arc');
  const inf = post(s, 1, 'rifleman', C.x + 4.5, C.y + 4.5);
  ok(armourTakenMul(s, inf, shot(inf, C.x, C.y, 0)) === 1, 'a soldier has no arcs');
  ok(arcOf(u, C.x + 0.5 + Math.cos(1.0), C.y + 0.5 + Math.sin(1.0)) === 'front' && arcOf(u, C.x + 0.5 + Math.cos(1.1), C.y + 0.5 + Math.sin(1.1)) === 'side', 'the front arc ends at 60 degrees');
  // A tank in a fight turns its hull to face its target.
  const tt = arena();
  const me = post(tt, 0, 'tank', C.x + 0.5, C.y + 0.5, -1, 0);
  me.stance = 'guard';
  post(tt, 1, 'pioneer', C.x + 4.5, C.y + 0.5);
  const tt2 = tick(tt, 40);
  ok(unitIn(tt2, me.id)!.fx > 0.99, `its hull turned to the target (${unitIn(tt2, me.id)!.fx.toFixed(2)})`);
  const off = arena(OFF);
  const me2 = post(off, 0, 'tank', C.x + 0.5, C.y + 0.5, -1, 0);
  me2.stance = 'guard';
  post(off, 1, 'pioneer', C.x + 4.5, C.y + 0.5);
  ok(unitIn(tick(off, 40), me2.id)!.fx === -1, 'without Armour Command the hull stays as it was');
  // Hull-down sees further.
  const v = arena();
  v.players[0].upgrades = ['hulldown'];
  const h = post(v, 0, 'tank', C.x + 0.5, C.y + 0.5);
  const seen = (x: GameState) => visibility(x, 0).reduce((n, b) => n + b, 0);
  const plain = seen(v);
  h.settled = HULLDOWN_TICKS;
  ok(hullDown(v, h) && seen(v) > plain, `hull-down sees one tile further (${plain} to ${seen(v)} tiles)`);
});

const tankDestroyer = quiet((ok: Ok) => {
  // The fixed gun: facing away it must turn before it fires; a tank's turret fires at once.
  const run = (kind: UnitKind, fx: number): number => {
    const s = arena();
    const u = post(s, 0, kind, C.x + 0.5, C.y + 0.5, fx, 0);
    u.stance = 'guard';
    const t = post(s, 1, 'pioneer', C.x + 4.5, C.y + 0.5);
    return ticksToHit(s, t.id);
  };
  const facing = run('tankdestroyer', 1);
  const away = run('tankdestroyer', -1);
  const tank = run('tank', -1);
  ok(away >= facing + 20, `facing away it turns first: ${away} ticks to a hit against ${facing} facing`);
  ok(tank < away, `a tank's turret fires sooner from the same start (${tank})`);
  // Its turret is its hull.
  const s = arena();
  const u = post(s, 0, 'tankdestroyer', C.x + 0.5, C.y + 0.5, -1, 0);
  u.stance = 'guard';
  post(s, 1, 'pioneer', C.x + 4.5, C.y + 0.5);
  const s2 = tick(s, 8);
  const v = unitIn(s2, u.id)!;
  ok(v.tx === v.fx && v.ty === v.fy, 'its gun points where its hull does');
  // The ambush: still AMBUSH_TICKS and quiet, seen only within AMBUSH_RANGE.
  const a = arena();
  const td = post(a, 1, 'tankdestroyer', C.x + 0.5, C.y + 0.5);
  const spot = post(a, 0, 'buggy', C.x + 0.5 + AMBUSH_RANGE + 1, C.y + 0.5);
  ok(stealthSeen(a, td, 0), 'moving or fresh, it is seen');
  td.settled = AMBUSH_TICKS;
  ok(!stealthSeen(a, td, 0), `still ${AMBUSH_TICKS} ticks, it is lost from ${AMBUSH_RANGE + 1} tiles`);
  spot.x = C.x + 0.5 + AMBUSH_RANGE - 0.5;
  ok(stealthSeen(a, td, 0), `and seen from inside ${AMBUSH_RANGE}`);
  spot.x = C.x + 0.5 + AMBUSH_RANGE + 1;
  td.lastShot = a.tick;
  ok(stealthSeen(a, td, 0), 'its shot gives it away');
  delete td.lastShot;
  ok(stealthSeen(a, td, 1), 'its own side always sees it');
  // A buggy on guard does not pick it out from beyond the ring.
  const b = arena();
  const td2 = post(b, 1, 'tankdestroyer', C.x + 0.5, C.y + 0.5);
  td2.settled = AMBUSH_TICKS;
  td2.stance = 'hold';
  const by = addUnit(b, 0, 'tank', C.x + 4.75, C.y + 0.5);
  by.stance = 'guard';
  ok(firstHit(b, td2.id, 60) === 0, 'an enemy tank at 4.25 tiles never fires on it');
});

const apc = quiet((ok: Ok) => {
  const s = arena();
  const c = post(s, 0, 'apc', C.x + 0.5, C.y + 0.5);
  const men = [0, 1, 2, 3, 4].map(i => addUnit(s, 0, 'rifleman', C.x - 1.5 + i * 0.01, C.y + 1.5));
  const tank = addUnit(s, 0, 'tank', C.x - 2.5, C.y - 1.5);
  ok(processAction(s, { type: 'board', ids: [tank.id], carrier: c.id } as never) === s, 'a tank cannot board: the same state');
  let x = processAction(s, { type: 'board', ids: men.map(m => m.id), carrier: c.id } as never);
  ok(x !== s, 'infantry ordered aboard the APC');
  x = tick(x, 120);
  const ca = unitIn(x, c.id)!;
  ok(ca.carried?.length === 4, `four climb in (${ca.carried?.length ?? 0}), the fifth stays out`);
  ok(x.units.filter(u => u.kind === 'rifleman').length === 1, 'one Rifleman left standing');
  // Unload.
  const un = tick(processAction(x, { type: 'unload', id: c.id } as never), 2);
  ok(!unitIn(un, c.id)!.carried && un.units.filter(u => u.kind === 'rifleman').length === 5, 'Unload sets them down');
  // Destroyed with them aboard: they bail out at half health.
  const hp = ca.carried![0].hp;
  const k = copy(x);
  unitIn(k, c.id)!.hp = 0;
  const k2 = tick(k, 1);
  const out = k2.units.filter(u => u.kind === 'rifleman');
  ok(!unitIn(k2, c.id) && out.length === 5, `the APC destroyed: all four bail out (${out.length - 1})`);
  ok(out.filter(u => u.hp === Math.max(1, Math.round(hp * APC_BAIL_HP))).length === 4, `each with ${APC_BAIL_HP * 100}% of their health`);
  ok(k2.wrecks?.length === 1, 'and the APC leaves a wreck');
});

const mines = quiet((ok: Ok) => {
  const s = arena();
  s.players[0].upgrades = ['heavyassembly', 'combateng'];
  const p = post(s, 0, 'pioneer', C.x + 0.5, C.y + 0.5);
  ok(processAction(s, { type: 'layMine', ids: [999] } as never) === s, 'no Pioneer chosen: the same state');
  const a = processAction(s, { type: 'layMine', ids: [p.id] } as never);
  ok(a !== s && a.mines?.length === 1 && unitIn(a, p.id)!.mines === MINE_LOAD - 1, `a mine laid; ${MINE_LOAD - 1} left`);
  ok(a.mines![0].x === C.x + 0.5 && a.mines![0].y === C.y + 0.5, 'on its tile');
  ok(processAction(a, { type: 'layMine', ids: [p.id] } as never) === a, 'a second on the same tile is refused with the same state');
  ok(s.mines === undefined, 'the input state untouched');
  const off = arena(OFF);
  ok(processAction(off, { type: 'layMine', ids: [p.id] } as never) === off, 'without Armour Command: refused');
  // Out of mines, then the cap.
  const e = copy(a);
  unitIn(e, p.id)!.mines = 0;
  ok(processAction(e, { type: 'layMine', ids: [p.id] } as never) === e, 'no mines left: refused');
  const cap = copy(a);
  for (let i = 1; i < MINE_CAP; i++) cap.mines!.push({ id: 9000 + i, owner: 0, x: 5.5 + i, y: 50.5 });
  unitIn(cap, p.id)!.x += 2;
  ok(processAction(cap, { type: 'layMine', ids: [p.id] } as never) === cap, `${MINE_CAP} down: refused`);
  // Hidden, then seen by a detector or an enemy Pioneer.
  const m = a.mines![0];
  ok(mineSeen(a, m, 0) && !mineSeen(a, m, 1), 'seen by its own side only');
  const d = copy(a);
  addUnit(d, 1, 'pioneer', C.x + 2, C.y + 0.5);
  ok(mineSeen(d, m, 1), 'an enemy Pioneer within two tiles sees it');
  const d2 = copy(a);
  addUnit(d2, 1, 'tank', C.x + 2, C.y + 0.5);
  ok(!mineSeen(d2, m, 1), 'an enemy tank beside it does not');
  // Set off by an enemy vehicle: MINE_DAMAGE at x0.8 on heavy armour, once.
  const b = copy(a);
  unitIn(b, p.id)!.x = C.x - 6.5;
  const t = post(b, 1, 'tank', C.x + 0.9, C.y + 0.5);
  const hp0 = t.hp;
  const b2 = tick(b, 2);
  ok(!b2.mines && hp0 - unitIn(b2, t.id)!.hp === Math.round(MINE_DAMAGE * DAMAGE_VS.mine.heavy), `an enemy tank sets it off: ${hp0 - unitIn(b2, t.id)!.hp} damage`);
  const bl = copy(a);
  unitIn(bl, p.id)!.x = C.x - 6.5;
  const bg = post(bl, 1, 'buggy', C.x + 0.9, C.y + 0.5);
  const bl2 = tick(bl, 2);
  ok(bg.hp - (unitIn(bl2, bg.id)?.hp ?? 0) === Math.min(bg.hp, MINE_DAMAGE), 'a light vehicle takes all of it');
  // Infantry walk over; own vehicles too.
  const i = copy(a);
  unitIn(i, p.id)!.x = C.x - 6.5;
  const r = post(i, 1, 'rifleman', C.x + 0.5, C.y + 0.5);
  const own = post(i, 0, 'tank', C.x + 0.6, C.y + 0.6);
  const i2 = tick(i, 20);
  ok(i2.mines?.length === 1 && unitIn(i2, r.id)!.hp === r.hp && unitIn(i2, own.id)!.hp === own.hp, 'infantry and its own vehicles walk over it');
  // An enemy Pioneer stands on it and clears it in MINE_CLEAR_TICKS.
  const cl = copy(a);
  unitIn(cl, p.id)!.x = C.x - 6.5;
  post(cl, 1, 'pioneer', C.x + 0.5, C.y + 0.5);
  const cl1 = tick(cl, MINE_CLEAR_TICKS - 5);
  ok(cl1.mines?.length === 1 && (cl1.mines[0].clear ?? 0) > 0, `being cleared (${cl1.mines?.[0]?.clear})`);
  ok(!tick(cl1, 6).mines, `and gone after ${MINE_CLEAR_TICKS} ticks`);
  // Restock beside an Armour Works.
  const rs = copy(a);
  addBuilding(rs, 0, 'armourworks', C.x - 3, C.y - 1);
  const rs2 = tick(rs, 12);
  ok(unitIn(rs2, p.id)!.mines === undefined, 'a Pioneer beside the Armour Works restocks to a full load');
});

const wrecks = quiet((ok: Ok) => {
  const s = arena();
  const t = post(s, 1, 'tank', C.x + 0.5, C.y + 0.5);
  const b = post(s, 1, 'buggy', C.x + 6.5, C.y + 0.5);
  t.hp = 0;
  b.hp = 0;
  const s2 = tick(s, 1);
  ok(s2.wrecks?.length === 1 && s2.wrecks[0].kind === 'tank' && Math.abs(s2.wrecks[0].until - (s2.tick + WRECK_TICKS)) <= 1, 'a tank leaves a wreck for its time, a buggy none');
  const off = arena(OFF);
  post(off, 1, 'tank', C.x + 0.5, C.y + 0.5).hp = 0;
  ok(!tick(off, 1).wrecks, 'none without Armour Command');
  ok(!tick(s2, WRECK_TICKS + 2).wrecks, `it rusts away in ${WRECK_TICKS} ticks`);
  // Recovered by a Pioneer: an enemy's for WRECK_ENEMY_SHARE, an own for WRECK_OWN_SHARE.
  const r = copy(s2);
  post(r, 0, 'pioneer', C.x + 1.2, C.y + 0.5);
  const c0 = r.players[0].credits;
  const r2 = tick(r, WRECK_RECOVER_TICKS + 1);
  ok(!r2.wrecks && r2.players[0].credits - c0 === Math.round(UNITS.tank.cost * WRECK_ENEMY_SHARE), `an enemy wreck: ${r2.players[0].credits - c0} credits`);
  const own = arena();
  post(own, 0, 'tank', C.x + 0.5, C.y + 0.5).hp = 0;
  const own1 = tick(own, 1);
  post(own1, 0, 'pioneer', C.x + 1.2, C.y + 0.5);
  const o0 = own1.players[0].credits;
  const own2 = tick(own1, WRECK_RECOVER_TICKS + 1);
  ok(own2.players[0].credits - o0 === Math.round(UNITS.tank.cost * WRECK_OWN_SHARE), `an own wreck: ${own2.players[0].credits - o0} credits`);
});

const smoke = quiet((ok: Ok) => {
  const make = (ups: UpgradeId[]): GameState => {
    const s = arena();
    s.players[0].upgrades = ups;
    standAll(s, 0, 4, true);
    return tick(s, 1);
  };
  ok(make(['heavyassembly']).powers?.[0]?.smoke === undefined, 'the Works alone grants no Smoke screen');
  const s = make(['heavyassembly', 'combateng']);
  ok(s.powers?.[0]?.smoke !== undefined, 'the Works with Combat engineering grants it');
  ok(processAction(s, { type: 'power', power: 'smoke', x: C.x, y: C.y } as never) === s, 'not ready: the same state');
  const ready = copy(s);
  ready.powers![0].smoke = 0;
  const far = copy(ready);
  far.explored = '0'.repeat(far.mapW * far.mapH);
  ok(powerProblem(far, 0, 'smoke', C.x, C.y) !== null && processAction(far, { type: 'power', power: 'smoke', x: C.x, y: C.y } as never) === far, 'unscouted ground refused');
  const foe = post(ready, 1, 'tank', C.x + 0.5, C.y + 0.5);
  const spot = post(ready, 0, 'rifleman', C.x + 0.5 + SMOKE_SEEN + 1.5, C.y + 0.5);
  ok(stealthSeen(ready, foe, 0), 'before the smoke the tank is seen');
  const sm = processAction(ready, { type: 'power', power: 'smoke', x: C.x + 0.5, y: C.y + 0.5 } as never);
  ok(sm.smokes?.length === 1 && sm.powers![0].smoke === POWERS.smoke.cooldown, 'the smoke goes down and the power on cooldown');
  const f2 = unitIn(sm, foe.id)!;
  ok(veiled(sm, f2) && !stealthSeen(sm, f2, 0), `inside it the tank is lost from ${SMOKE_SEEN + 1.5} tiles`);
  ok(stealthSeen(sm, f2, 1), 'its own side sees it');
  unitIn(sm, spot.id)!.x = C.x + 0.5 + SMOKE_SEEN - 0.5;
  ok(stealthSeen(sm, f2, 0), `and seen from inside ${SMOKE_SEEN}`);
  ok(!tick(sm, SMOKE_TICKS + 1).smokes, `it clears after ${SMOKE_TICKS} ticks`);
  // A tank on guard does not fire into smoke it cannot see through.
  const g = copy(sm);
  unitIn(g, spot.id)!.hp = 0;
  const gun = addUnit(g, 0, 'tank', C.x + 4.25, C.y + 0.5);
  gun.stance = 'guard';
  ok(firstHit(g, foe.id, 80) === 0, 'a tank 3.75 tiles off never fires into it');
  const off = arena(OFF);
  ok(powerProblem(off, 0, 'smoke', C.x, C.y) !== null, 'not available without Armour Command');
});

const saves = quiet((ok: Ok) => {
  const s = arena();
  s.players[0].upgrades = ['heavyassembly', 'combateng'];
  standAll(s, 0, 4, true);
  const p = post(s, 0, 'pioneer', C.x + 0.5, C.y + 0.5);
  let x = processAction(tick(s, 1), { type: 'layMine', ids: [p.id] } as never);
  post(x, 1, 'tank', C.x + 9.5, C.y + 0.5).hp = 0;
  x.powers![0].smoke = 0;
  x = processAction(x, { type: 'power', power: 'smoke', x: C.x + 9.5, y: C.y + 5.5 } as never);
  const td = post(x, 0, 'tankdestroyer', C.x - 5.5, C.y + 0.5);
  x = tick(x, 40);
  ok(x.mines?.length === 1 && x.wrecks?.length === 1 && x.smokes?.length === 1 && (unitIn(x, td.id)!.settled ?? 0) > 0, 'a battle with a mine, a wreck, smoke and a still Tank Destroyer');
  const back = migrateState(copy(x))!;
  ok(back && hash(back.mines) === hash(x.mines) && hash(back.wrecks) === hash(x.wrecks) && hash(back.smokes) === hash(x.smokes), 'a save keeps them');
  ok(hash(tick(back, 120)) === hash(tick(x, 120)), 'and plays on exactly as before saving');
  // Junk.
  const junk = copy(x) as unknown as Record<string, unknown> & GameState;
  (junk as unknown as { mines: unknown[] }).mines.push({ id: 'x' }, { id: 77, owner: 9, x: 1, y: 1 }, null);
  (junk as unknown as { wrecks: unknown[] }).wrecks.push({ id: 78, kind: 'rifleman', owner: 1, x: 1, y: 1, until: 1e9 }, 5);
  (junk as unknown as { smokes: unknown[] }).smokes.push([1, 2, 99, 1e9, 0], 'smoke');
  unitIn(junk, p.id)!.mines = 7;
  unitIn(junk, td.id)!.settled = -3;
  const fixed = migrateState(junk)!;
  ok(fixed && fixed.mines!.length === 1 && fixed.wrecks!.length === 1 && fixed.smokes!.length === 1, 'junk mines, wrecks and smoke are dropped');
  ok(unitIn(fixed, p.id)!.mines === undefined && unitIn(fixed, td.id)!.settled === undefined, 'junk mine counts and stillness are dropped');
  ok(fixed.wrecks![0].until <= fixed.tick + WRECK_TICKS, 'a wreck never outlasts its time');
  ok(!!tick(fixed, 50), 'and the battle runs on');
  const junk2 = copy(x) as unknown as { mines: unknown };
  junk2.mines = 'lots';
  ok(migrateState(junk2)!.mines === undefined, 'a field that is not a list reads as none');
  // A save whose setup lacks the toggle: the new kinds, the Works, the power, mines, wrecks and smoke go.
  const raw = copy(x) as unknown as GameState & { setup: Record<string, unknown> };
  raw.setup.armourCommand = 'junk';
  unitIn(raw, td.id)!.modules = ['skirts'];
  addUnit(raw, 0, 'tank', 50, 50).modules = ['skirts', 'longbarrel'];
  const m = migrateState(raw)!;
  ok(m && m.setup!.armourCommand === false, 'a junk toggle loads as off');
  ok(!m.units.some(u => ARMOUR_COMMAND_KINDS.includes(u.kind)) && !m.buildings.some(b => b.kind === 'armourworks'), 'and the Works and its kinds are dropped');
  ok(m.powers![0].smoke === undefined && !m.mines && !m.wrecks && !m.smokes, 'with the Smoke screen, mines, wrecks and smoke');
  ok(!m.units.some(u => u.modules?.includes('skirts')) && m.units.some(u => u.modules?.join() === 'longbarrel'), 'and Side skirts, keeping the other modules');
  ok(!m.units.some(u => UNITS[u.kind].category === 'vehicle' && !UNITS[u.kind].dismount && u.settled !== undefined), "and vehicles' stillness");
});

/** Off and absent play the same battle, tick for tick (the toggle-off battle is the old battle). */
function offIsAbsent(ok: Ok): void {
  const base = { map: 'plains' as const, tech: 'advanced' as const, research: 'lines' as const };
  let x = fresh({ ...base, armourCommand: false }, 'ac-off', true);
  let y = fresh(base, 'ac-off', true);
  for (let i = 0; i < 8; i++) {
    x = tick(x, 500);
    y = tick(y, 500);
  }
  ok(hash({ ...x, setup: null }) === hash({ ...y, setup: null }), 'off and absent: the same battle for four minutes');
  ok(!x.mines && !x.wrecks && !x.smokes && !x.units.some(u => UNITS[u.kind].category === 'vehicle' && !UNITS[u.kind].dismount && u.settled !== undefined), 'with no mines, wrecks, smoke or vehicle stillness');
  let z = fresh({ ...base, armourCommand: true }, 'ac-off', true);
  z = tick(z, 4000);
  ok(z.tick === 4000, 'with it on the same battle runs on');
}

/** A whole computer battle with Armour Command on: it finishes without error, and replays byte-identically. */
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
  const back = migrateState(copy(a))!;
  ok(back && hash(tick(back, 300)) === hash(tick(a, 300)), 'ac-1: its save plays on exactly');
}

function purity(ok: Ok): void {
  for (const f of ['armour.ts', 'aiArmour.ts']) {
    const url = new URL(`../src/sim/${f}`, import.meta.url);
    if (!existsSync(url)) continue;
    ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(readFileSync(url, 'utf8')), `${f}: no dice and no clock`);
  }
  const s = arena();
  ok(processAction(s, { type: 'queue', category: 'vehicle', kind: 'pioneer' } as never) === s, 'an illegal queue returns the same state');
  ok(processAction(s, { type: 'power', power: 'smoke', x: 10, y: 10 } as never) === s, 'a power not held returns the same state');
  ok(processAction(s, { type: 'layMine', ids: 'all' } as never) === s, 'a malformed layMine returns the same state');
}

/** Section 3: the commander's choices, one at a time, on hand-made states. */
const commander = quiet((ok: Ok) => {
  const LIST: UpgradeId[] = ['refining', 'calibration', 'plating', 'engines', 'airframes', 'refining2', 'plating2', 'autoloaders', 'heat', 'composite', 'engines2'];
  const off = arena(OFF);
  const on = arena();
  // Off and Easy: everything as it was (the same arrays and objects).
  ok(!armourAiOn(off) && armourAiOn(on), 'the commander plays it only with the toggle');
  ok(armourResearch(off, 0, 'hard', LIST) === LIST && armourResearch(on, 0, 'easy', LIST) === LIST, "off and on Easy: the research list is the difficulty's own");
  const table = { tank: ['longbarrel', 'tracks'] } as Partial<Record<UnitKind, ModuleId[]>>;
  ok(armourLoadouts(off, 'hard', table) === table && armourLoadouts(on, 'easy', table) === table, 'off and on Easy: the loadouts as they were');
  const mixIn: [UnitKind, number][] = [['tank', 5], ['buggy', 1], ['flametank', 3], ['bastion', 0.5]];
  ok(armourMix(off, 0, 'hard', mixIn, false, false, []) === mixIn && armourMix(on, 0, 'easy', mixIn, false, false, []) === mixIn, 'off and on Easy: the mix as it was');
  const air = [addUnit(arena(), 1, 'reconplane', 10, 10)];
  ok(armedAir(off, 'hard', air) === air && armedAir(on, 'easy', air) === air, 'off and on Easy: every aircraft counts for anti-air');
  ok(armedAir(on, 'normal', air).length === 0, 'Normal and harder: an unarmed Recon Plane buys no anti-air');
  ok(armourStructures(off, 0, 'hard').length === 0 && armourStructures(on, 0, 'easy').length === 0 && armourStructures(on, 0, 'hard').length === 0, 'no Armour Works off, on Easy, or before Heavy assembly');
  // Research: the marks after their anchors, Hard's doctrine after them.
  const n = armourResearch(on, 0, 'normal', LIST);
  ok(n.indexOf('heavyassembly') === n.indexOf('plating') + 1 && n.indexOf('combateng') === n.indexOf('plating2') + 1, 'Normal: Heavy assembly after Armour plating, Combat engineering after Heavy plating');
  ok(!n.includes('breakthrough') && !n.includes('hulldown') && LIST.every(id => n.includes(id)) && n.length === LIST.length + 2, 'Normal takes no doctrine, and drops nothing');
  const h = armourResearch(on, 0, 'hard', LIST);
  ok(h.indexOf('breakthrough') === h.indexOf('combateng') + 1, 'Hard: Breakthrough after Combat engineering');
  const short = armourResearch(on, 0, 'normal', ['refining']);
  ok(short.join() === 'refining,heavyassembly,combateng', 'a list without the anchors gets the marks at its end');
  // The Works once Heavy assembly is done.
  const w = arena();
  w.players[0].upgrades = ['heavyassembly'];
  ok(JSON.stringify(armourStructures(w, 0, 'normal')) === JSON.stringify([['armourworks', 1]]), 'the Armour Works in the plan once Heavy assembly is done');
  // The mix.
  const m = armourMix(on, 0, 'normal', mixIn, true, false, []);
  const wt = (k: UnitKind, list = m) => list.find(e => e[0] === k)?.[1] ?? 0;
  ok(wt('flametank') === 4 && wt('bastion') === 2 && wt('buggy') === 0.5 && wt('tank') === 5, 'Flame Tank 4, Bastion 2, the Buggy at half');
  ok(wt('tankdestroyer') === 3 && wt('mortar') === 0.5 && wt('apc') === 0, 'against armour: Tank Destroyers; no APC below Hard');
  const mi = armourMix(on, 0, 'hard', mixIn, false, true, []);
  ok(wt('mortar', mi) === 2 && wt('tankdestroyer', mi) === 1 && wt('apc', mi) === 1, 'against infantry: Mortar Carriers; Hard adds APCs');
  const two = [addUnit(on, 0, 'apc', 5, 5), addUnit(on, 0, 'apc', 7, 5)];
  ok(wt('apc', armourMix(on, 0, 'hard', mixIn, false, false, two)) === 0, `and no more than ${APC_WAVE}`);
  // Loadouts: the difficulty's own first, then Armour Command's.
  const lo = armourLoadouts(on, 'hard', table);
  ok(lo !== table && lo.tank!.join() === 'longbarrel,tracks,skirts,smoke,fueltank' && lo.buggy!.join() === 'fueltank', 'loadouts: Hard keeps its own first, then skirts, smoke and the fuel tank');
  // Repair Trucks to the hurt.
  const r = arena();
  const truck = post(r, 0, 'repairtruck', 20.5, 20.5);
  truck.stance = 'guard';
  const hurt = post(r, 0, 'tank', 28.5, 20.5);
  hurt.hp = 100;
  post(r, 0, 'tank', 22.5, 22.5).hp = 400;
  armourField(r, 0, 'normal', r.units.filter(u => u.owner === 0), [], [], { x: 10, y: 10 }, { x: 50, y: 50 }, [], []);
  ok(truck.order.type === 'move' && Math.abs(truck.order.x - hurt.x) < 1, 'an idle Repair Truck drives to the most hurt vehicle near it');
  const re = arena();
  const t2 = post(re, 0, 'repairtruck', 20.5, 20.5);
  post(re, 0, 'tank', 20.5 + TRUCK_REACH + 2, 20.5).hp = 100;
  armourField(re, 0, 'normal', re.units.filter(u => u.owner === 0), [], [], { x: 10, y: 10 }, { x: 50, y: 50 }, [], []);
  ok(t2.order.type === 'idle', `not to one beyond ${TRUCK_REACH} tiles`);
  // The Pioneer lays across the approach, MINE_OUT tiles out.
  const home = { x: 10.5, y: 10.5 };
  const foe = { x: 50.5, y: 10.5 };
  const spots = mineSpots(home, foe);
  ok(spots.length === 9 && new Set(spots.map(p => `${Math.floor(p.x)},${Math.floor(p.y)}`)).size === 9, 'nine spots across the approach, one a tile');
  ok(Math.abs(spots[0].x - (home.x + MINE_OUT)) <= 1 && spots.every(p => Math.abs(p.x - spots[0].x) <= 1), `${MINE_OUT} tiles out, across the line to the enemy`);
  const pi = arena();
  pi.players[0].upgrades = ['heavyassembly', 'combateng'];
  const pio = post(pi, 0, 'pioneer', home.x, home.y);
  armourField(pi, 0, 'normal', [pio], [], [], home, foe, [], []);
  ok(pio.order.type === 'move' && Math.floor(pio.order.x) === Math.floor(spots[0].x), 'the Pioneer walks to the first spot');
  pio.x = spots[0].x;
  pio.y = spots[0].y;
  pio.order = { type: 'idle' };
  armourField(pi, 0, 'normal', [pio], [], [], home, foe, [], []);
  ok(pi.mines?.length === 1 && Math.floor(pi.mines[0].x) === Math.floor(spots[0].x), 'and lays a mine there');
  pio.order = { type: 'idle' };
  armourField(pi, 0, 'normal', [pio], [], [], home, foe, [], []);
  ok(pio.order.type === 'move' && Math.floor(pio.order.y) !== Math.floor(spots[0].y), 'then walks on to the next');
  const foeTank = post(pi, 1, 'tank', pio.x + 3, pio.y);
  pio.order = { type: 'idle' };
  pio.x = spots[1].x;
  pio.y = spots[1].y;
  armourField(pi, 0, 'normal', [pio], [], [], home, foe, [], [foeTank]);
  ok(pio.order.type === 'move' && Math.abs(pio.order.x - home.x) < 1, 'an armed enemy close by sends it home');
  // The Smoke screen on a wave nearing a defence.
  const sm = arena();
  sm.players[0].upgrades = ['heavyassembly', 'combateng'];
  standAll(sm, 0, 4, true);
  const sm1 = tick(sm, 1);
  sm1.powers![0].smoke = 0;
  const turret = addBuilding(sm1, 1, 'turret', 40, 40);
  const wave = [0, 1, 2].map(i => post(sm1, 0, 'tank', 34.5 + i, 34.5));
  armourField(sm1, 0, 'normal', sm1.units.filter(u => u.owner === 0), [], wave, { x: 10, y: 10 }, { x: 50, y: 50 }, [turret], []);
  ok(sm1.smokes?.length === 1 && sm1.powers![0].smoke === POWERS.smoke.cooldown, `smoke on a wave within ${SMOKE_REACH} tiles of a turret`);
  const far = tick(sm, 1);
  far.powers![0].smoke = 0;
  const t3 = addBuilding(far, 1, 'turret', 56, 56);
  const w3 = [0, 1, 2].map(i => post(far, 0, 'tank', 34.5 + i, 34.5));
  armourField(far, 0, 'normal', far.units.filter(u => u.owner === 0), [], w3, { x: 10, y: 10 }, { x: 50, y: 50 }, [t3], []);
  ok(!far.smokes, 'none while it is far off');
  // Tank Destroyers between waves: to the ambush spot, then on guard there.
  const am = arena();
  const td = post(am, 0, 'tankdestroyer', 10.5, 10.5);
  td.stance = 'aggressive';
  armourField(am, 0, 'normal', [td], [td], [], { x: 10.5, y: 10.5 }, { x: 50.5, y: 10.5 }, [], []);
  ok(td.order.type === 'move' && Math.abs(td.order.x - (10.5 + AMBUSH_OUT)) <= 1, `a Tank Destroyer goes ${AMBUSH_OUT} tiles out to wait`);
  // APCs: four idle soldiers beside an empty one board it.
  const ap = arena();
  const apc = post(ap, 0, 'apc', 20.5, 20.5);
  const men = [0, 1, 2, 3, 4].map(i => post(ap, 0, 'rocketeer', 22.5 + i * 0.1, 21.5));
  armourField(ap, 0, 'hard', ap.units.filter(u => u.owner === 0), ap.units.filter(u => u.owner === 0), [], { x: 10, y: 10 }, { x: 50, y: 50 }, [], []);
  ok(men.filter(u => u.boarding === apc.id).length === 4, 'four soldiers sent aboard an empty APC at home');
});

/**
 * The reverse (section 3.2): a vehicle falling back under fire backs off with its front to the
 * threat, slower, rather than turning its rear to it. And the extra vehicle lines kept busy.
 */
const reverse = quiet((ok: Ok) => {
  // A tank facing east with an enemy tank 4 tiles east of it, firing; once hit, sent west (straight away).
  const contact = (setup: Partial<SkirmishSetup>): { s: GameState; me: Unit; foe: Unit } => {
    const s = arena(setup);
    const me = post(s, 0, 'tank', C.x + 0.5, C.y + 0.5, 1, 0);
    const foe = post(s, 1, 'tank', C.x + 4.5, C.y + 0.5, -1, 0);
    foe.stance = 'guard';
    let x = s;
    for (let i = 0; i < 200 && unitIn(x, me.id)!.hp === me.hp; i++) x = tick(x, 1);
    return { s: x, me: unitIn(x, me.id)!, foe: unitIn(x, foe.id)! };
  };
  const on = contact(ON);
  const off = contact(OFF);
  // (The shot leaves from the muzzle, a little in front of the shooter.)
  ok(!!on.me.threat && Math.abs(on.me.threat[0] - on.foe.x) < 0.5 && Math.abs(on.me.threat[1] - on.foe.y) < 0.5 && on.me.threat[2] > on.s.tick && on.me.threat[2] <= on.s.tick + REVERSE_TICKS, `a vehicle hit by direct fire remembers where from, for ${REVERSE_TICKS} ticks`);
  ok(off.me.threat === undefined, 'never without Armour Command');
  const run = (c: { s: GameState; me: Unit }, x: number, y: number, attackMove = false, prep?: (u: Unit) => void, ticks = 20): Unit => {
    const s = copy(c.s);
    const u = unitIn(s, c.me.id)!;
    prep?.(u);
    doMove(s, 0, [u.id], x, y, attackMove);
    return unitIn(tick(s, ticks), u.id)!;
  };
  const from = on.me.x;
  const back = run(on, C.x - 8.5, C.y + 0.5);
  const plain = run(off, C.x - 8.5, C.y + 0.5);
  const dOn = from - back.x;
  const dOff = off.me.x - plain.x;
  ok(dOn > 0 && back.fx > 0.99, `falling back under fire, it reverses with its front to the threat (hull ${back.fx.toFixed(2)})`);
  ok(Math.abs(dOn / dOff - REVERSE_SPEED) < 0.08, `at ${REVERSE_SPEED} of its speed (${dOn.toFixed(2)} tiles against ${dOff.toFixed(2)})`);
  ok(plain.fx < -0.99, 'without Armour Command it turns and runs, its rear to the threat');
  // The arc it shows: a shot from the threat lands on its front, where turning would show the rear.
  ok(arcOf(back, on.foe.x, on.foe.y) === 'front' && arcOf(plain, off.foe.x, off.foe.y) === 'rear', 'so a shot from the threat strikes its front arc, not its rear');
  // Only straight away (the rear arc's angle), only within reach, only on a move order, only while remembered.
  const sideways = run(on, C.x + 0.5, C.y - 8.5);
  const sidewaysOff = run(off, C.x + 0.5, C.y - 8.5);
  ok(sideways.fy < -0.99 && Math.abs(on.me.y - sideways.y - (off.me.y - sidewaysOff.y)) < 0.05, 'moving across the line of fire it drives as before');
  // An attack-move stops to fight what is in range, so the rule itself is asked: never on one.
  const am = copy(on.s);
  const amu = unitIn(am, on.me.id)!;
  ok(backingOff(am, amu, -1, 0, 1) === false, 'a unit with no move order never reverses');
  doMove(am, 0, [amu.id], C.x - 8.5, C.y + 0.5, false);
  const straight = backingOff(am, amu, -1, 0, 1);
  doMove(am, 0, [amu.id], C.x - 8.5, C.y + 0.5, true);
  ok(straight && backingOff(am, amu, -1, 0, 1) === false, 'a move straight away does, an attack-move away is no fall-back');
  const lapsed = run(on, C.x - 8.5, C.y + 0.5, false, u => (u.threat![2] = on.s.tick), 1);
  ok(lapsed.fx < -0.99, 'once the memory lapses it turns and runs');
  ok(run(on, C.x - 8.5, C.y + 0.5, false, u => (u.threat![2] = on.s.tick), 1).threat?.[2] !== on.s.tick, 'and the lapsed memory is dropped');
  const far = run(on, C.x - 8.5, C.y + 0.5, false, u => (u.threat![0] = u.x + REVERSE_RANGE + 1), 1);
  ok(far.fx < -0.99, `nor beyond ${REVERSE_RANGE} tiles of the threat`);
  // What leaves no memory: splash, flame, an unarmed vehicle, a soldier.
  const n = arena();
  const tk = post(n, 0, 'tank', C.x + 0.5, C.y + 0.5);
  noteThreat(n, tk, shot(tk, C.x + 4, C.y, 1, 0, 'artillery', 1));
  noteThreat(n, tk, shot(tk, C.x + 4, C.y, 1, 0, 'flame'));
  const pio = post(n, 0, 'pioneer', C.x + 2.5, C.y + 2.5);
  noteThreat(n, pio, shot(pio, C.x + 4, C.y, 1));
  const rif = post(n, 0, 'rifleman', C.x + 4.5, C.y + 4.5);
  noteThreat(n, rif, shot(rif, C.x + 8, C.y, 1));
  ok(tk.threat === undefined && pio.threat === undefined && rif.threat === undefined, 'splash, flame, an unarmed vehicle and a soldier keep no memory');
  noteThreat(n, tk, shot(tk, C.x + 4, C.y, 1));
  ok(tk.threat?.[2] === n.tick + REVERSE_TICKS, 'a shell does');
  // Saves: kept when well formed, dropped when junk or without the toggle.
  const saved = migrateState(copy(on.s))!;
  ok(hash(unitIn(saved, on.me.id)!.threat) === hash(on.me.threat) && hash(tick(saved, 30)) === hash(tick(on.s, 30)), 'a save keeps the memory and plays on as before');
  const junk = copy(on.s);
  unitIn(junk, on.me.id)!.threat = [1, 2, junk.tick + REVERSE_TICKS + 99];
  unitIn(junk, on.foe.id)!.threat = 'x' as never;
  const fixed = migrateState(junk)!;
  ok(unitIn(fixed, on.me.id)!.threat === undefined && unitIn(fixed, on.foe.id)!.threat === undefined, 'a junk memory is dropped');
  const stale = copy(on.s);
  unitIn(stale, on.me.id)!.threat = [1, 2, stale.tick - 50];
  ok(hash(unitIn(migrateState(copy(stale))!, on.me.id)!.threat) === hash([1, 2, stale.tick - 50]), 'a lapsed memory on a vehicle standing still loads as it was (the battle drops it at its next step)');
  const raw = copy(on.s) as GameState & { setup: Record<string, unknown> };
  raw.setup.armourCommand = false;
  ok(unitIn(migrateState(raw)!, on.me.id)!.threat === undefined, 'and every memory without the toggle');

  // The extra vehicle lines kept busy while saving (Normal and harder, from BUSY_LINE_CREDITS).
  const lines = (setup: Partial<SkirmishSetup>, credits: number, works = false): GameState => {
    const s = arena(setup);
    standAll(s, 0, 4, works);
    addBuilding(s, 0, 'factory', 4, 12);
    if (works) s.players[0].upgrades = ['heavyassembly', 'combateng', 'plating', 'plating2'];
    s.players[0].credits = credits;
    s.players[0].queues.vehicle = [];
    return s;
  };
  const yes = () => true;
  const offL = lines(OFF, 5000);
  ok(!busyLine(offL, 0, 'hard', yes) && offL.players[0].queues.vehicle.length === 0, 'without Armour Command nothing is queued');
  const easy = lines(ON, 5000);
  ok(!busyLine(easy, 0, 'easy', yes) && easy.players[0].queues.vehicle.length === 0, 'nor on Easy');
  const poor = lines(ON, BUSY_LINE_CREDITS - 1);
  ok(!busyLine(poor, 0, 'normal', yes), `nor below ${BUSY_LINE_CREDITS} credits`);
  const two = lines(ON, BUSY_LINE_CREDITS);
  ok(busyLine(two, 0, 'normal', yes) && two.players[0].queues.vehicle.map(q => q.kind).join() === 'tank', `two War Factories and ${BUSY_LINE_CREDITS} credits: a Battle Tank for the extra line`);
  ok(!busyLine(two, 0, 'normal', yes), 'one a line beyond the first, so the first rests and the saving gets there');
  const one = arena();
  standAll(one, 0, 4);
  one.players[0].credits = 5000;
  ok(!busyLine(one, 0, 'hard', yes), 'nothing with a single vehicle line');
  const wk = lines(ON, 5000, true);
  ok(busyLine(wk, 0, 'hard', yes) && HEAVY_WORKS_KINDS.includes(wk.players[0].queues.vehicle[0]?.kind as UnitKind), `with an Armour Works: a Works kind it can pay for (${wk.players[0].queues.vehicle[0]?.kind})`);
  const fuel = lines(ON, 5000);
  ok(!busyLine(fuel, 0, 'hard', () => false), 'and nothing the army cannot fuel');
});

/**
 * Section 4's targets (build log 2026-12-06, "section 4's missed targets"): Flak Tracks under a quiet
 * sky, trucks that stay and hurt vehicles that come to them, the research that leads at a paced size,
 * the one mark let through while behind, and Hard's gun sorties at Long.
 */
const targets = quiet((ok: Ok) => {
  // Flak Tracks: none on any path under fewer than FLAK_SKY enemy armed aircraft.
  const mixIn: [UnitKind, number][] = [['tank', 5], ['flaktrack', 2]];
  const sky = arena();
  ok(flakGate(arena(OFF), 0, 'hard', mixIn) === mixIn && flakGate(sky, 0, 'easy', mixIn) === mixIn && !quietSky(arena(OFF), 0, 'hard'), 'off and on Easy: the mix as it was, and anti-air as before');
  addUnit(sky, 1, 'reconplane', 40, 40);
  for (let i = 1; i < FLAK_SKY; i++) addUnit(sky, 1, 'gunship', 40 + i, 40);
  ok(quietSky(sky, 0, 'hard') && flakGate(sky, 0, 'hard', mixIn).find(e => e[0] === 'flaktrack')![1] === 0, `under ${FLAK_SKY} armed aircraft (a Recon Plane not counted): no Flak Track in the mix nor from the anti-air plan`);
  addUnit(sky, 1, 'gunship', 45, 40);
  ok(!quietSky(sky, 0, 'hard') && flakGate(sky, 0, 'hard', mixIn) === mixIn, `at ${FLAK_SKY}: Flak Tracks as before`);
  // Trucks: one beside a hurt vehicle stays; one driving goes to the hurt; a hurt vehicle in the reserve drives to a truck.
  const tr = arena();
  const truck = post(tr, 0, 'repairtruck', 20.5, 20.5);
  const near = post(tr, 0, 'tank', 22.5, 20.5);
  near.hp = 400;
  ok(truckStays(tr, 0, 'normal', truck, tr.units) && !truckStays(tr, 0, 'easy', truck, tr.units) && !truckStays(arena(OFF), 0, 'normal', truck, tr.units), 'a truck with a hurt vehicle beside it stays (off and on Easy, as before)');
  near.hp = UNITS.tank.hp;
  ok(!truckStays(tr, 0, 'normal', truck, tr.units), 'and with none hurt it follows the wave as before');
  const dr = arena();
  const t2 = post(dr, 0, 'repairtruck', 20.5, 20.5);
  t2.order = { type: 'move', x: 40, y: 20.5 };
  const hurt = post(dr, 0, 'tank', 20.5, 30.5);
  hurt.hp = 100;
  mendHurt(dr, 0, 'normal', dr.units);
  ok(t2.order.type === 'move' && Math.abs(t2.order.y - hurt.y) < 1, 'a truck on its way to the wave turns for a badly hurt vehicle 10 tiles off');
  const rv = arena();
  const t3 = post(rv, 0, 'repairtruck', 20.5, 20.5);
  t3.order = { type: 'move', x: 20.5, y: 5.5 };
  const back = post(rv, 0, 'tank', 20.5 + TO_TRUCK - 2, 20.5);
  back.hp = 300;
  back.order = { type: 'idle' };
  const tooFar = post(rv, 0, 'tank', 20.5, 20.5 + TO_TRUCK + 2);
  tooFar.hp = 300;
  tooFar.order = { type: 'idle' };
  mendHurt(rv, 0, 'normal', [t3], [back, tooFar]);
  ok(back.order.type === 'move' && Math.abs(back.order.x - t3.x) < 1 && tooFar.order.type === 'idle', `a hurt vehicle in the reserve drives to a truck within ${TO_TRUCK} tiles, not beyond`);
  // Research: Quick keeps its list; a paced size puts Engine tuning first; Long and Epic Armour Command's marks next.
  const LIST: UpgradeId[] = ['refining', 'engines', 'engines2', 'calibration', 'plating', 'plating2'];
  ok(armourResearch(arena(), 0, 'hard', LIST).slice(0, 2).join() === 'refining,engines', 'Quick: the list as before');
  ok(armourResearch(arena({ ...ON, pace: 'standard' }), 0, 'hard', LIST).slice(0, 2).join() === 'engines,refining', 'Standard: Engine tuning first (the fuel tank)');
  const lg = armourResearch(arena({ ...ON, pace: 'long' }), 0, 'hard', LIST);
  ok(lg.slice(0, 5).join() === 'engines,heavyassembly,plating,combateng,refining' && lg.indexOf('breakthrough') === lg.indexOf('plating2') + 1 && LIST.every(id => lg.includes(id)), 'Long: Engine tuning, Heavy assembly, Armour plating and Combat engineering lead; the doctrine as before');
  ok(armourResearch(arena({ ...ON, pace: 'long' }), 0, 'normal', LIST).slice(0, 3).join() === 'engines,refining,engines2', 'Long, Normal: Engine tuning first, then its own order');
  ok(armourResearch(arena({ ...OFF, pace: 'long' }), 0, 'hard', LIST) === LIST && armourResearch(arena({ ...ON, pace: 'long' }), 0, 'easy', LIST) === LIST, 'off and on Easy at Long: the list itself');
  // Behind: one mark let through at a paced size while no tank module is open.
  const bh = arena({ ...ON, pace: 'standard' });
  ok(behindResearch(bh, 0, 'hard') === null, 'behind with no Research Lab: nothing');
  addBuilding(bh, 0, 'researchlab', 10, 10);
  ok(behindResearch(bh, 0, 'hard') === 'engines' && behindResearch(bh, 0, 'easy') === null && behindResearch(arena(), 0, 'hard') === null, 'behind at a paced size: Engine tuning (not on Easy, not at Quick)');
  bh.players[0].upgrades = ['calibration'];
  ok(behindResearch(bh, 0, 'hard') === null, 'and nothing once a tank module is open');
  // Hard's gun sorties at Long, between waves.
  const sortie = (pace: SkirmishSetup['pace'], diff: 'normal' | 'hard') => {
    const g = arena({ ...ON, pace });
    const guns = [post(g, 0, 'artillery', 10.5, 10.5), post(g, 0, 'artillery', 11.5, 10.5)];
    for (const u of guns) u.order = { type: 'idle' };
    const foe = post(g, 1, 'rifleman', 30.5, 10.5);
    armourField(g, 0, diff, guns, guns, [], { x: 10.5, y: 10.5 }, { x: 60.5, y: 10.5 }, [], [foe]);
    return { g, guns, foe };
  };
  const ls = sortie('long', 'hard');
  const range = UNITS.artillery.weapon!.range;
  ok(ls.guns.every(u => u.order.type === 'attackMove' && Math.abs(dist(u.order.x, u.order.y, ls.foe.x, ls.foe.y) - (range - 1)) < 0.6), `Long, Hard: two idle guns go to shell the nearest enemy from a tile inside their range`);
  ok(sortie('standard', 'hard').guns.every(u => u.order.type === 'idle') && sortie('long', 'normal').guns.every(u => u.order.type === 'idle'), 'not at Standard, nor on Normal');
  const close = post(ls.g, 1, 'tank', ls.guns[0].x + 2, ls.guns[0].y);
  armourField(ls.g, 0, 'hard', ls.guns, ls.guns, [], { x: 10.5, y: 10.5 }, { x: 60.5, y: 10.5 }, [], [ls.foe, close]);
  ok(ls.guns[0].order.type === 'move' && Math.abs(ls.guns[0].order.x - 10.5) < 1, 'a gun out with an armed enemy closing falls back home');
});

export const sections: [string, (ok: Ok) => void][] = [
  ['Armour Command: the setup', setup],
  ['Armour Command: research gates', gating],
  ['Armour Command: the Armour Works', works],
  ['Armour Command: facing armour', arcs],
  ['Armour Command: the Tank Destroyer', tankDestroyer],
  ['Armour Command: the APC', apc],
  ['Armour Command: mines', mines],
  ['Armour Command: wrecks', wrecks],
  ['Armour Command: the Smoke screen', smoke],
  ['Armour Command: saves', saves],
  ['Armour Command: off is the old battle', offIsAbsent],
  ["Armour Command: the commander's choices", commander],
  ['Armour Command: the reverse and the extra lines', reverse],
  ["Armour Command: section 4's targets", targets],
  ['Armour Command: whole computer battles', battles],
  ['Armour Command: purity', purity],
];

/** Run on its own: npx tsx scripts/drive-armour.ts */
if (process.argv[1] && process.argv[1].endsWith('drive-armour.ts')) {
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
