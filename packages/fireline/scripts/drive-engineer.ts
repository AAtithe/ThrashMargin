/**
 * The Engineer (fireline-heroes-design.md §0 G0.1, G0.2, G0.4 and §2 E1, E2). Its sections run inside
 * scripts/drive.ts.
 *
 * - The hero errand: an Engineer told to attack an enemy structure walks there in the simulation and
 *   captures it (waiting beside it while Capture recharges); the Commando, with a satchel, walks there
 *   and plants a remote charge (commandos.ts, C1; drive-commando.ts tests the rest). Both survive a
 *   save, and replay byte-identically.
 * - Any loss of health interrupts a capture, not only a shot (G0.1); junk captures in a save are
 *   dropped (G0.2), and an old save's charge fuse becomes a remote charge (C1).
 * - Mending: an Engineer told to attack his own damaged structure walks there and mends it, free.
 * - The sweep: standing still beside his own structures, he finds a listening post, voids forged
 *   orders and defuses a Commando's charge within reach.
 * - The computer's idle Engineer mends, then patrols its War Factory, Research Lab and Command Yard.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { heroPlan } from '../src/sim/aiHeroes';
import { buildingCentre, distToBuilding } from '../src/sim/grid';
import { abilityProblem, createMissionState, doAbility } from '../src/sim/mission';
// heroes:E3.
import { engineerErrandFits, engineerStatus, ownJob, rigProblem, rigSeen, looksFirst } from '../src/sim/engineers';
// heroes:E4.
import { fieldworksProblem, worksTiles } from '../src/sim/engineers';
import { placementProblem } from '../src/sim/commands';
import { occupancy } from '../src/sim/grid';
import { FIELDWORKS_LENGTH, FIELDWORKS_TICKS } from '../src/sim/rules';
// heroes:E5.
import { reverseBlueprint, reverseEngineer } from '../src/sim/engineers';
import { missionOutcome } from '../src/sim/mission';
import { stealableUpgrade } from '../src/sim/research';
import { DISMANTLE_REFUND, DISMANTLE_TICKS, UPGRADES, type UpgradeId } from '../src/sim/rules';
// heroes:E6.
import { rigCatch, rigDetonateProblem } from '../src/sim/engineers';
import { diplomacyOn, idx, trustOf } from '../src/sim/grandDiplomacy';
import { isAlly } from '../src/sim/sides';
import { DETONATE_VALUE, GRAND_PRESETS, RIG_DETONATE_RADIUS, RIG_FRIENDLY_TRUST } from '../src/sim/rules';
import { missionById, MISSIONS } from '../src/campaign/missions';
import { NO_PERKS } from '../src/campaign/progression';
import { RIG_DEFUSE_TICKS, RIG_MAX, RIG_RADIUS, RIG_SEARCH_TICKS, RIG_SPOT_RANGE, RIG_TICKS, UNITS } from '../src/sim/rules';
import {
  BUILDINGS,
  CAPTURE_TICKS,
  CHARGE_PLANT_TICKS,
  CHARGE_SPOT_RANGE,
  ENGINEER_STRUCT_REPAIR,
  ENGINEER_SWEEP_TICKS,
  HERO_ABILITY,
  type BuildingKind,
  type Owner,
  type SkirmishSetup,
} from '../src/sim/rules';
import { structureMaxHp } from '../src/sim/fortify';
import { addBuilding, addUnit, createInitialState, isStructure, migrateState, techAllowed } from '../src/sim/state';
import type { Building, GameState, MissionContext, Unit } from '../src/sim/types';

const unitHp = (k: 'rifleman') => UNITS[k].hp;

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);
const SETUP: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', credits: 20000, heroes: true };

function tick(s: GameState, n: number): GameState {
  let x = s;
  for (let left = n; left > 0 && x.winner === null; left -= 50) x = processAction(x, { type: 'tick', n: Math.min(50, left) });
  return x;
}

/** Ticks one at a time until `done` holds (or `max` ticks pass). */
function tickUntil(s: GameState, done: (x: GameState) => boolean, max: number): GameState {
  let x = s;
  for (let i = 0; i < max && !done(x) && x.winner === null; i++) x = processAction(x, { type: 'tick', n: 1 });
  return x;
}

/** Every computer side does nothing, so only the orders given here act. */
function quiet(fn: (ok: Ok) => void): (ok: Ok) => void {
  return ok => {
    for (const o of [1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
    try {
      fn(ok);
    } finally {
      for (const o of [1, 2, 3] as Owner[]) setAutopilotAi(null, o);
    }
  };
}

const bOf = (s: GameState, id: number) => s.buildings.find(b => b.id === id)!;
const uOf = (s: GameState, id: number) => s.units.find(u => u.id === id)!;
const hero = (u: Unit): Unit => {
  u.hero = { level: 1, xp: 0, abilityCd: 0 };
  return u;
};

/**
 * Side 1's Generator and War Factory near its yard, side 0's War Factory near its own, and side 0's
 * Engineer hero eight tiles short of side 1's Generator. No other units.
 */
function scene(seed = 'engineer') {
  const s = createInitialState(seed, seed, { seed, createdAt: 0, setup: SETUP });
  s.units = [];
  const put = (owner: Owner, kind: BuildingKind, x: number, y: number): Building => {
    for (let yy = y - 1; yy <= y + BUILDINGS[kind].h; yy++) for (let xx = x - 1; xx <= x + BUILDINGS[kind].w; xx++) if (xx >= 0 && yy >= 0 && xx < s.mapW && yy < s.mapH) s.ore[yy * s.mapW + xx] = 0;
    return addBuilding(s, owner, kind, x, y, -100);
  };
  const hq0 = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const hq1 = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const dir = hq1.y > hq0.y ? -1 : 1; // From side 1's yard toward side 0's.
  const gen = put(1, 'power', hq1.x + 6, hq1.y + dir * 6);
  const fac1 = put(1, 'factory', hq1.x - 6, hq1.y + dir * 6);
  const fac0 = put(0, 'factory', hq0.x + 6, hq0.y - dir * 6);
  const gc = buildingCentre(gen);
  const eng = hero(addUnit(s, 0, 'engineer', gc.x, gc.y + dir * 8));
  return { s, gen, fac1, fac0, hq0, hq1, eng, dir };
}

/** Puts unit `id` just beside structure `b` (harness only), idle. */
function standBeside(s: GameState, id: number, b: Building): void {
  const u = uOf(s, id);
  const c = buildingCentre(b);
  u.x = c.x;
  u.y = b.y - 0.5; // Above it: clear of a War Factory's door below, which units are moved off.
  u.order = { type: 'idle' };
  u.path = [];
  u.pathGoal = -1;
}

// ---------------------------------------------------------------------------------------------

function errandTests(ok: Ok): void {
  const { s, gen, hq1, eng } = scene();
  // The order: taken although he carries no weapon, refused on a Command Yard.
  const a = processAction(s, { type: 'attack', ids: [eng.id], target: gen.id });
  ok(a !== s && uOf(a, eng.id).order.type === 'attack', 'an Engineer takes an order to attack an enemy structure');
  ok(uOf(a, eng.id).engage === 0, 'which is not a target to shoot');
  ok(processAction(s, { type: 'attack', ids: [eng.id], target: hq1.id }) === s, 'an order on a Command Yard is refused (the same state)');
  // He walks there in the simulation and the capture begins, then completes.
  const at = tickUntil(a, x => uOf(x, eng.id).hero!.active?.kind === 'capture', 400);
  const h = uOf(at, eng.id).hero!;
  ok(h.active?.kind === 'capture' && h.active.target === gen.id, `he walks there and begins the capture (tick ${at.tick})`);
  ok(distToBuilding(uOf(at, eng.id).x, uOf(at, eng.id).y, gen) <= HERO_ABILITY.engineer.range, 'beside it');
  ok(h.active?.kind === 'capture' && h.active.hp === uOf(at, eng.id).hp, 'the capture keeps his health at its start (G0.1)');
  const done = tick(at, CAPTURE_TICKS + 2);
  ok(bOf(done, gen.id).owner === 0, 'and the Generator is ours');
  // A save mid-walk keeps the order and plays on the same.
  const mid = tick(a, 40);
  ok(uOf(mid, eng.id).order.type === 'attack', 'mid-walk the order stands');
  ok(json(tick(migrateState(copy(mid))!, 200)) === json(tick(mid, 200)), 'a save mid-walk plays on the same');
  ok(json(tick(processAction(copy(s), { type: 'attack', ids: [eng.id], target: gen.id }), 200)) === json(tick(a, 200)), 'replays byte-identically');
  // Capture recharging: he waits beside it, then takes it.
  {
    const w = copy(s);
    uOf(w, eng.id).hero!.abilityCd = 120;
    const go = processAction(w, { type: 'attack', ids: [eng.id], target: gen.id });
    const t1 = tick(go, 100);
    ok(uOf(t1, eng.id).order.type === 'attack' && !uOf(t1, eng.id).hero!.active, 'with Capture recharging he waits, the order standing');
    const t2 = tickUntil(t1, x => uOf(x, eng.id).hero!.active?.kind === 'capture', 200);
    ok(uOf(t2, eng.id).hero!.active?.kind === 'capture' && uOf(t2, eng.id).hero!.abilityCd === 0, 'and starts the moment it is ready');
  }
  // G0.1: any loss of health interrupts it (here not a shot: a mine, a burst, a bomb all take hp directly).
  {
    const hurt = copy(at);
    uOf(hurt, eng.id).hp -= 3;
    const x = processAction(hurt, { type: 'tick', n: 1 });
    ok(!uOf(x, eng.id).hero!.active && x.log.some(l => l.text === 'Capture interrupted.'), 'losing health by anything interrupts a capture');
    ok(bOf(x, gen.id).owner === 1, 'and the structure stays theirs');
    const healed = copy(at);
    const hh = uOf(healed, eng.id);
    hh.hp -= 10;
    (hh.hero!.active as { hp?: number }).hp = hh.hp - 5; // As if healed by 5 since it began.
    const y = processAction(healed, { type: 'tick', n: 1 });
    ok(uOf(y, eng.id).hero!.active?.kind === 'capture', 'healed since it began, the capture runs on');
    ok((uOf(y, eng.id).hero!.active as { hp?: number }).hp === uOf(y, eng.id).hp, 'and the mark rises to his health');
    const old = copy(at);
    delete (uOf(old, eng.id).hero!.active as { hp?: number }).hp;
    const oldBack = migrateState(old)!;
    ok(uOf(oldBack, eng.id).hero!.active?.kind === 'capture', 'a save from before G0.1 keeps its capture');
    ok(bOf(tick(oldBack, CAPTURE_TICKS + 2), gen.id).owner === 0, 'and completes it');
  }
}

function commandoErrandTests(ok: Ok): void {
  const { s, gen, eng } = scene('commando-errand');
  s.units = s.units.filter(u => u.id !== eng.id);
  const gc = buildingCentre(gen);
  const c = hero(addUnit(s, 0, 'commando', gc.x, gc.y + 8 * (eng.y > gc.y ? 1 : -1)));
  c.stance = 'hold';
  const a = processAction(s, { type: 'attack', ids: [c.id], target: gen.id });
  const planting = tickUntil(a, x => uOf(x, c.id).hero!.active?.kind === 'plant', 400);
  ok(uOf(planting, c.id).hero!.active?.kind === 'plant' && uOf(planting, c.id).order.type === 'idle', `the Commando, with a satchel, walks there and begins to plant (tick ${planting.tick})`);
  const planted = tickUntil(planting, x => (x.charges ?? []).length > 0, CHARGE_PLANT_TICKS + 2);
  const ch = (planted.charges ?? [])[0];
  ok(!!ch && ch.b === gen.id && ch.by === c.id && ch.fire === undefined, `his remote charge, waiting for Detonate (tick ${planted.tick})`);
  ok(!!tick(planted, 100).buildings.find(b => b.id === gen.id), 'with no fuse it waits');
  const blown = tick(processAction(planted, { type: 'ability', id: c.id }), 2);
  ok(!blown.buildings.some(b => b.id === gen.id), 'and Detonate sets it off');
  // No satchel left: he shoots it, as before.
  const r = copy(s);
  uOf(r, c.id).hero!.satchels = 0;
  uOf(r, c.id).hero!.abilityCd = 9999;
  const shoot = tick(processAction(r, { type: 'attack', ids: [c.id], target: gen.id }), 200);
  ok(!(shoot.charges ?? []).length && bOf(shoot, gen.id).hp < BUILDINGS.power.hp, 'with no satchel left he shoots at it instead');
  ok(json(tick(processAction(copy(s), { type: 'attack', ids: [c.id], target: gen.id }), 200)) === json(tick(a, 200)), 'replays byte-identically');
}

function mendTests(ok: Ok): void {
  const { s, fac0, eng, hq0 } = scene('mend');
  const ec = buildingCentre(fac0);
  const e = uOf(s, eng.id);
  e.x = ec.x;
  e.y = ec.y + 7;
  const full = structureMaxHp(s, fac0);
  // heroes:E3: a whole structure is not mended; with Capture ready he would rig it instead (rigTests).
  ok(ownJob(s, uOf(s, eng.id), bOf(s, fac0.id)) === 'rig', 'a whole structure of ours is not mended: he would rig it (E3)');
  bOf(s, fac0.id).hp = full - 60;
  const credits = s.players[0].credits;
  const a = processAction(s, { type: 'attack', ids: [eng.id], target: fac0.id });
  ok(a !== s && uOf(a, eng.id).order.type === 'attack' && uOf(a, eng.id).engage === 0, 'an Engineer takes an order to mend his own damaged War Factory');
  const there = tickUntil(a, x => bOf(x, fac0.id).hp > full - 60, 300);
  ok(distToBuilding(uOf(there, eng.id).x, uOf(there, eng.id).y, fac0) <= HERO_ABILITY.engineer.range, `he walks there and begins (tick ${there.tick})`);
  const later = tick(there, 10);
  ok(bOf(later, fac0.id).hp - bOf(there, fac0.id).hp === 10 * ENGINEER_STRUCT_REPAIR, `${ENGINEER_STRUCT_REPAIR} hp a tick (${bOf(later, fac0.id).hp - bOf(there, fac0.id).hp} in 10)`);
  const whole = tick(later, 80);
  ok(bOf(whole, fac0.id).hp === full, 'until it is whole');
  ok(uOf(whole, eng.id).order.type === 'idle' && whole.log.some(l => /The Engineer has mended the War Factory/.test(l.text)), 'then the order ends, and we hear of it');
  ok(whole.players[0].credits === credits, 'free: no credits spent');
  ok(processAction(s, { type: 'attack', ids: [eng.id], target: hq0.id }) === s, 'a whole Command Yard of ours: refused');
  // A rifleman's attack order on our own structure is still refused.
  const rif = copy(s);
  const r = addUnit(rif, 0, 'rifleman', ec.x, ec.y + 5);
  ok(processAction(rif, { type: 'attack', ids: [r.id], target: fac0.id }) === rif, 'a soldier cannot be told to attack his own structure');
  // Mixed: the soldier ignores it, the Engineer goes.
  const both = processAction(rif, { type: 'attack', ids: [r.id, eng.id], target: fac0.id });
  ok(uOf(both, r.id).order.type === 'idle' && uOf(both, eng.id).order.type === 'attack', 'given to both, only the Engineer takes it');
  ok(json(tick(migrateState(copy(there))!, 60)) === json(tick(there, 60)), 'a save mid-mend plays on the same');
}

function sweepTests(ok: Ok): void {
  const { s, fac0, eng, gen } = scene('sweep');
  standBeside(s, eng.id, fac0);
  // A listening post of side 1's and forged orders in our War Factory.
  bOf(s, fac0.id).bug = 1;
  bOf(s, fac0.id).forged = [1, 5000, 1];
  const early = tick(s, ENGINEER_SWEEP_TICKS - 2);
  ok(uOf(early, eng.id).sweep === s.tick + 1, 'standing beside it, his sweep starts on the first tick');
  ok(bOf(early, fac0.id).bug === 1 && bOf(early, fac0.id).forged !== undefined, `nothing found before ${ENGINEER_SWEEP_TICKS} ticks`);
  const swept = tick(early, 4);
  ok(bOf(swept, fac0.id).bug === undefined, 'then the listening post is found');
  ok(swept.log.some(l => /A listening post was found in our War Factory/.test(l.text)), 'and we hear of it');
  ok(bOf(swept, fac0.id).forged === undefined && swept.log.some(l => /voided/.test(l.text)), 'forged orders are voided');
  // Moving drops the count.
  const moved = processAction(swept, { type: 'move', ids: [eng.id], x: uOf(swept, eng.id).x + 6, y: uOf(swept, eng.id).y });
  ok(uOf(tick(moved, 2), eng.id).sweep === undefined, 'walking away drops the sweep');
  // A charge planted by side 1's Commando on our War Factory, while he stands swept beside it.
  {
    const c = copy(swept);
    const fc = buildingCentre(fac0);
    const k = hero(addUnit(c, 1, 'commando', fc.x, fac0.y - 0.5));
    k.stance = 'hold';
    doAbility(c, 1, k.id, fac0.id);
    const set = tick(c, CHARGE_PLANT_TICKS + 1);
    ok((set.charges ?? []).length === 0, 'a swept Engineer beside it defuses their charge as soon as it is set');
    ok(set.log.some(l => /The Engineer defused a demolition charge on our War Factory/.test(l.text)), 'and we hear of it');
    // Out of reach: a charge on a structure further than CHARGE_SPOT_RANGE from him stays, and goes off.
    const far = copy(swept);
    const hq0 = far.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
    const e = uOf(far, eng.id);
    ok(distToBuilding(e.x, e.y, hq0) > CHARGE_SPOT_RANGE, 'the Command Yard is out of his reach');
    const k2 = hero(addUnit(far, 1, 'commando', buildingCentre(hq0).x, hq0.y - 0.5));
    k2.stance = 'hold';
    doAbility(far, 1, k2.id, hq0.id);
    const y0 = tick(far, CHARGE_PLANT_TICKS + 1);
    ok((y0.charges ?? []).length === 1, 'a charge beyond his reach stays');
    const det = copy(y0);
    ok(abilityProblem(det, 1, k2.id) === null, 'their Commando may detonate it');
    doAbility(det, 1, k2.id);
    const y = tick(det, 2);
    ok(bOf(y, hq0.id).hp < bOf(far, hq0.id).hp, `and it goes off (${bOf(far, hq0.id).hp} to ${bOf(y, hq0.id).hp})`);
  }
  // Only his own side's structures: beside side 1's Generator he sweeps nothing.
  {
    const t = copy(s);
    standBeside(t, eng.id, gen);
    ok(uOf(tick(t, 5), eng.id).sweep === undefined, 'beside an enemy structure there is no sweep');
  }
  // Saves.
  {
    const back = migrateState(copy(early))!;
    ok(uOf(back, eng.id).sweep === uOf(early, eng.id).sweep, 'the sweep survives a save');
    ok(json(tick(back, 10)) === json(tick(early, 10)), 'and plays on the same');
    for (const bad of [-1, 2.5, 'x']) {
      const j = copy(early) as unknown as { units: { id: number; sweep?: unknown }[] };
      j.units.find(u => u.id === eng.id)!.sweep = bad;
      ok(migrateState(j)!.units.find(u => u.id === eng.id)!.sweep === undefined, `an unsound sweep is dropped (${json(bad)})`);
    }
    const r = copy(early);
    const rif = addUnit(r, 0, 'rifleman', 5, 5);
    (rif as Unit).sweep = 3;
    ok(migrateState(r)!.units.find(u => u.id === rif.id)!.sweep === undefined, 'a sweep on anyone but the Engineer hero is dropped');
  }
}

function saveTests(ok: Ok): void {
  // G0.2, then C1: an old save's demolition charge (a structure's fuse) becomes a remote charge that goes off at that tick.
  const { s, gen, eng } = scene('charge-save');
  const b = bOf(s, gen.id) as Building & { chargeAt?: unknown; chargedBy?: unknown };
  const k = hero(addUnit(s, 0, 'commando', 3, 3));
  b.chargeAt = s.tick + 40;
  b.chargedBy = k.id;
  const back = migrateState(copy(s))!;
  const mc = (back.charges ?? [])[0];
  ok(!!mc && mc.b === gen.id && mc.by === k.id && mc.side === 0 && mc.fire === s.tick + 40, 'an old fuse becomes a charge that goes off at that tick, by that Commando');
  ok(!('chargeAt' in bOf(back, gen.id)) && !('chargedBy' in bOf(back, gen.id)), 'and the structure carries the fuse no longer');
  ok(!!tick(back, 38).buildings.find(x => x.id === gen.id) && !tick(back, 41).buildings.find(x => x.id === gen.id), 'it goes off when the fuse was due, not before');
  for (const [at, by, keep, side] of [
    [40.5, k.id, false, 0],
    [-3, k.id, false, 0],
    ['x', k.id, false, 0],
    [40, 0, true, 0],
    [40, 'y', true, 0],
    [undefined, k.id, false, 0],
  ] as const) {
    const j = copy(s) as unknown as { buildings: Record<string, unknown>[] };
    const jb = j.buildings.find(x => x.id === gen.id)!;
    if (at === undefined) delete jb.chargeAt;
    else jb.chargeAt = at;
    jb.chargedBy = by;
    const m = migrateState(j)!;
    const got = (m.charges ?? []).length === 1;
    ok(got === keep && !('chargeAt' in bOf(m, gen.id)) && !('chargedBy' in bOf(m, gen.id)) && (!got || m.charges![0].side === side), `fuse ${json(at)} by ${json(by)}: ${keep ? 'a charge' : 'nothing'}`);
  }
  ok(eng.id > 0, 'scene');
  // A capture in a save: junk dropped.
  for (const bad of [{ kind: 'capture', target: 'x', progress: 0 }, { kind: 'capture', target: gen.id, progress: 2 }, { kind: 'nap' }, 5]) {
    const j = copy(s) as unknown as { units: { id: number; hero?: { active?: unknown } }[] };
    j.units.find(u => u.id === eng.id)!.hero!.active = bad;
    ok(migrateState(j)!.units.find(u => u.id === eng.id)!.hero!.active === undefined, `an unsound ability in progress is dropped (${json(bad)})`);
  }
  const good = copy(s);
  uOf(good, eng.id).hero!.active = { kind: 'capture', target: gen.id, progress: 0.5, hp: 80 };
  ok(json(uOf(migrateState(copy(good))!, eng.id).hero!.active) === json({ kind: 'capture', target: gen.id, progress: 0.5, hp: 80 }), 'a sound capture survives a save whole');
}

function computerTests(ok: Ok): void {
  // Side 1's Engineer, nothing of ours to capture (all guarded by a tank beside each): mends, then patrols.
  const { s, fac1, hq1, gen, hq0, fac0 } = scene('engineer-ai');
  s.units = [];
  const e = hero(addUnit(s, 1, 'engineer', buildingCentre(hq1).x, hq1.y + 6));
  e.hero!.abilityCd = 500; // Capture recharging: nothing to take.
  for (const b of s.buildings.filter(b => b.owner === 0)) addUnit(s, 0, 'tank', buildingCentre(b).x, b.y - 1);
  bOf(s, gen.id).hp = structureMaxHp(s, gen) - 100;
  const plan = (x: GameState) => {
    const home = buildingCentre(hq1);
    const units = x.units.filter(u => u.owner === 1);
    const foes = x.units.filter(u => u.owner === 0);
    heroPlan(x, 1, home, x.buildings.filter(b => b.owner === 0), units, foes);
  };
  const a = copy(s);
  plan(a);
  const ea = uOf(a, e.id);
  ok(ea.order.type === 'attack' && ea.order.target === gen.id, 'the computer\'s idle Engineer goes to mend its damaged Generator');
  const mended = tick(a, 400);
  ok(bOf(mended, gen.id).hp === structureMaxHp(mended, gen), 'and mends it');
  // Nothing to mend: he patrols, standing beside each post in turn.
  const p = copy(mended);
  uOf(p, e.id).order = { type: 'idle' };
  plan(p);
  const ep = uOf(p, e.id);
  const posts = p.buildings.filter(b => b.owner === 1 && (b.kind === 'factory' || b.kind === 'researchlab' || b.kind === 'hq'));
  ok(ep.order.type === 'move' || posts.some(b => distToBuilding(ep.x, ep.y, b) <= 1), 'with nothing to mend he goes to a post of his patrol');
  let w = p;
  const seen = new Set<number>();
  for (let i = 0; i < 12; i++) {
    w = tick(w, 50);
    const u = uOf(w, e.id);
    if (u.order.type === 'idle') plan(w);
    for (const b of posts) if (distToBuilding(u.x, u.y, b) <= 1) seen.add(b.id);
  }
  ok(seen.has(fac1.id) && seen.has(hq1.id), `over the minute he stands at the War Factory and the Command Yard (${seen.size} posts)`);
  // He sweeps there: a listening post in his War Factory is found.
  const bug = copy(w);
  bOf(bug, fac1.id).bug = 0;
  let k = bug;
  for (let i = 0; i < 16 && bOf(k, fac1.id).bug !== undefined; i++) {
    k = tick(k, 50);
    if (uOf(k, e.id).order.type === 'idle') plan(k);
  }
  ok(bOf(k, fac1.id).bug === undefined, 'and finds a listening post in it');
  ok(hq0 && fac0, 'scene');
}

// heroes:E3 begin. Booby-trapped structures.

/** Side 0's Engineer seven tiles off its War Factory, side 1's Engineer hero, Spy and a rifleman far away. */
function rigScene(seed: string) {
  const sc = scene(seed);
  const { s, fac0, eng } = sc;
  const fc = buildingCentre(fac0);
  const e = uOf(s, eng.id);
  e.x = fc.x;
  e.y = fac0.y - 7;
  return { ...sc, fc };
}

function rigTests(ok: Ok): void {
  const { s, fac0, eng, hq0, fc, gen } = rigScene('rig');
  ok(engineerErrandFits(s, uOf(s, eng.id), fac0.id) && ownJob(s, uOf(s, eng.id), bOf(s, fac0.id)) === 'rig', 'his own whole War Factory, Capture ready: a rig job');
  ok(processAction(s, { type: 'attack', ids: [eng.id], target: hq0.id }) === s, 'a Command Yard of ours: refused (the same state)');
  const a = processAction(s, { type: 'attack', ids: [eng.id], target: fac0.id });
  ok(a !== s && uOf(a, eng.id).order.type === 'attack', 'he takes the order');
  const rigging = tickUntil(a, x => uOf(x, eng.id).hero!.active?.kind === 'rig', 400);
  ok(uOf(rigging, eng.id).hero!.active?.kind === 'rig', `he walks there and begins to rig (tick ${rigging.tick})`);
  ok(engineerStatus(rigging, uOf(rigging, eng.id))!.startsWith('Rigging'), 'the hero bar says Rigging');
  ok(!(rigging.rigs ?? []).length && !tick(rigging, RIG_TICKS - 3).rigs?.length, `nothing set before ${RIG_TICKS} ticks`);
  const rigged = tickUntil(rigging, x => (x.rigs ?? []).length > 0, RIG_TICKS + 3);
  const r = (rigged.rigs ?? [])[0];
  ok(!!r && r.b === fac0.id && r.side === 0 && r.by === eng.id && r.fire === undefined, `the War Factory is rigged by him (tick ${rigged.tick})`);
  ok(uOf(rigged, eng.id).hero!.abilityCd > 0, 'and Capture recharges');
  ok(uOf(tick(rigged, 2), eng.id).order.type === 'idle', 'then the order ends');
  ok(rigged.log.some(l => /The Engineer has rigged our War Factory/.test(l.text)), 'and we hear of it');
  ok(json(tick(processAction(copy(s), { type: 'attack', ids: [eng.id], target: fac0.id }), 120)) === json(tick(a, 120)), 'replays byte-identically');
  ok(json(tick(migrateState(copy(rigging))!, 60)) === json(tick(rigging, 60)), 'a save mid-rig plays on the same');
  // Once rigged, the order on it again is refused; a wound stops a rig in progress.
  ok(processAction(tick(rigged, 2), { type: 'attack', ids: [eng.id], target: fac0.id }) === tick(rigged, 2) || ownJob(rigged, uOf(rigged, eng.id), bOf(rigged, fac0.id)) === null, 'a rigged structure takes no second rig');
  {
    const hurt = copy(rigging);
    uOf(hurt, eng.id).hp -= 2;
    const x = processAction(hurt, { type: 'tick', n: 1 });
    ok(!uOf(x, eng.id).hero!.active && !(x.rigs ?? []).length && x.log.some(l => /The Engineer was hit: the rig is not set/.test(l.text)), 'a wound stops the rig');
  }
  // Capture recharging: he waits beside it.
  {
    const w = copy(s);
    uOf(w, eng.id).hero!.abilityCd = 150;
    const go = processAction(w, { type: 'attack', ids: [eng.id], target: fac0.id });
    ok(go !== w, 'with Capture recharging the order is taken');
    const t1 = tick(go, 120);
    ok(!uOf(t1, eng.id).hero!.active && uOf(t1, eng.id).order.type === 'attack', 'and he waits beside it');
    ok(uOf(tickUntil(t1, x => uOf(x, eng.id).hero!.active?.kind === 'rig', 100), eng.id).hero!.active?.kind === 'rig', 'then rigs it once Capture is ready');
  }
  // RIG_MAX a side.
  {
    const m = copy(s);
    const extra = m.buildings.filter(b => b.owner === 0 && b.kind !== 'hq' && b.id !== fac0.id && isStructure(b));
    const more = [...extra];
    while (more.length < RIG_MAX) more.push(addBuilding(m, 0, 'power', hq0.x - 6 - more.length * 3, hq0.y, -100));
    m.rigs = more.slice(0, RIG_MAX).map(b => ({ b: b.id, side: 0 as Owner, by: eng.id, at: 0 }));
    ok(rigProblem(m, uOf(m, eng.id), bOf(m, fac0.id)) === `At most ${RIG_MAX} rigged structures`, `at most ${RIG_MAX} a side`);
    ok(processAction(m, { type: 'attack', ids: [eng.id], target: fac0.id }) === m, 'a fourth is refused (the same state)');
  }
  // Hidden: only an enemy Engineer within RIG_SPOT_RANGE sees it.
  {
    const v = copy(rigged);
    const rr = v.rigs![0];
    ok(rigSeen(v, rr, 0) && !rigSeen(v, rr, 1), 'ours to us, hidden from them');
    const rif = addUnit(v, 1, 'rifleman', fc.x, fac0.y - 1);
    ok(!rigSeen(v, rr, 1), 'an enemy soldier beside it does not see it');
    v.units = v.units.filter(u => u.id !== rif.id);
    const e1 = hero(addUnit(v, 1, 'engineer', fc.x, fac0.y - RIG_SPOT_RANGE + 0.5));
    ok(!rigSeen(v, rr, 1), `an enemy Engineer within ${RIG_SPOT_RANGE} tiles who has not searched does not`);
    const looking = tick(copy(v), RIG_SEARCH_TICKS - 2);
    ok(uOf(looking, e1.id).search !== undefined && !rigSeen(looking, looking.rigs![0], 1), 'standing beside it he searches, but not long enough yet');
    const found = tick(looking, 3);
    ok(rigSeen(found, found.rigs![0], 1), `after ${RIG_SEARCH_TICKS} ticks standing still beside it he finds it`);
    uOf(v, e1.id).search = v.tick - RIG_SEARCH_TICKS;
    ok(rigSeen(v, rr, 1), `an enemy Engineer within ${RIG_SPOT_RANGE} tiles who has searched does`);
    uOf(v, e1.id).y = fac0.y - RIG_SPOT_RANGE - 1.5;
    ok(!rigSeen(v, rr, 1), 'and not from further');
  }
  ok(gen.id > 0, 'scene');
}

function rigTripTests(ok: Ok): void {
  const { s, fac0, eng, fc } = rigScene('rig-trip');
  s.rigs = [{ b: fac0.id, side: 0, by: eng.id, at: 0 }];
  // A Spy of theirs goes in: the War Factory goes up with him, and he plants nothing.
  {
    const t = copy(s);
    const spy = hero(addUnit(t, 1, 'spy', fc.x, fac0.y - 0.5));
    const near = addUnit(t, 1, 'rifleman', fc.x + 1, fac0.y - 1);
    const ours = addUnit(t, 0, 'rifleman', fc.x - 1, fac0.y - 1);
    const far = addUnit(t, 1, 'rifleman', fc.x, fac0.y - RIG_RADIUS - 3);
    ok(abilityProblem(t, 1, spy.id, fac0.id) === null, 'their Spy may go in');
    doAbility(t, 1, spy.id, fac0.id);
    ok(uOf(t, spy.id).hp === 0 && bOf(t, fac0.id).bug === undefined && bOf(t, fac0.id).sabotagedUntil === undefined, 'the Spy dies, and plants no listening post and sabotages nothing');
    ok(t.rigs![0].fire === t.tick, 'the rig is set off');
    const x = tick(t, 1);
    ok(!x.buildings.some(b => b.id === fac0.id), 'the War Factory goes up');
    ok(!x.units.some(u => u.id === spy.id), 'the Spy is gone');
    ok(!x.units.some(u => u.id === near.id) || uOf(x, near.id).hp < unitHp('rifleman'), 'an enemy soldier beside it is hurt');
    ok(uOf(x, ours.id).hp === unitHp('rifleman'), 'our own soldier beside it is not');
    ok(uOf(x, far.id).hp === unitHp('rifleman'), `an enemy beyond ${RIG_RADIUS} tiles is not`);
    ok(!(x.rigs ?? []).length, 'and the rig is spent');
    ok(x.log.some(l => /An enemy Spy set off our rigged War Factory/.test(l.text)), 'we hear of it');
  }
  // A capture of theirs finished there (the rig laid while he worked, so his side never saw it): it goes up instead.
  {
    const t = copy(s);
    t.rigs = [];
    const e1 = hero(addUnit(t, 1, 'engineer', fc.x, fac0.y - 0.5));
    doAbility(t, 1, e1.id, fac0.id);
    ok(uOf(t, e1.id).hero!.active?.kind === 'capture', 'their Engineer starts to capture our unrigged War Factory');
    const mid = tick(t, CAPTURE_TICKS - 5);
    const laid = copy(mid);
    laid.rigs = [{ b: fac0.id, side: 0, by: eng.id, at: laid.tick }];
    const x = tick(laid, 8);
    ok(!x.buildings.some(b => b.id === fac0.id), 'the capture finishes on a rig: the War Factory goes up');
    ok(!x.units.some(u => u.id === e1.id && u.hp > 0), 'and takes their Engineer with it');
    ok(x.players[1].stats.killed === mid.players[1].stats.killed, 'not a capture: they took nothing');
    ok(x.log.some(l => /An enemy Engineer set off our rigged War Factory/.test(l.text)), 'we hear of it');
  }
  // Their Engineer beside it sees the rig and defuses it first, then captures.
  {
    const t = copy(s);
    const e1 = hero(addUnit(t, 1, 'engineer', fc.x, fac0.y - 0.5));
    uOf(t, e1.id).search = t.tick - RIG_SEARCH_TICKS; // he has stood beside it looking
    doAbility(t, 1, e1.id, fac0.id);
    ok(uOf(t, e1.id).hero!.active?.kind === 'unrig', 'their Engineer, having searched and seen it, starts to defuse instead of capturing');
    ok(abilityProblem(t, 1, e1.id, fac0.id) === 'Busy defusing', 'and is busy');
    const x = tick(t, RIG_DEFUSE_TICKS + 1);
    ok(!(x.rigs ?? []).length && x.log.some(l => /Our rigged War Factory has been defused/.test(l.text)), `defused in ${RIG_DEFUSE_TICKS} ticks, and we hear of it`);
    const y = copy(x);
    ok(abilityProblem(y, 1, e1.id, fac0.id) === null, 'then Capture is free');
    doAbility(y, 1, e1.id, fac0.id);
    ok(bOf(tick(y, CAPTURE_TICKS + 2), fac0.id).owner === 1, 'and the capture takes it');
    const hurt = copy(t);
    uOf(hurt, e1.id).hp -= 2;
    ok(tick(hurt, 1).rigs!.length === 1, 'a wound stops the defusing');
  }
  ok(eng.id > 0, 'scene');
}

function rigErrandTests(ok: Ok): void {
  // Our Engineer told to take their Generator, rigged by side 1: he walks there, defuses, then captures.
  const { s, gen } = scene('rig-errand');
  const eng = s.units.find(u => u.kind === 'engineer' && u.owner === 0)!;
  s.rigs = [{ b: gen.id, side: 1, by: 0, at: 0 }];
  // In a hurry (told to capture at once) he never searches: the capture finishes on the rig and it goes up.
  const a = processAction(s, { type: 'attack', ids: [eng.id], target: gen.id });
  ok(!rigSeen(a, a.rigs![0], 0), 'from afar we do not see the rig');
  const at = tickUntil(a, x => uOf(x, eng.id).hero!.active !== undefined, 400);
  ok(uOf(at, eng.id).hero!.active?.kind === 'capture', `told to capture at once, he captures without looking (tick ${at.tick})`);
  const blown = tickUntil(at, x => !x.buildings.some(b => b.id === gen.id), CAPTURE_TICKS + 10);
  ok(!blown.buildings.some(b => b.id === gen.id) && !blown.units.some(u => u.id === eng.id && u.hp > 0), 'the capture trips the rig: the Generator goes up and takes him with it');
  // Looking first: walked beside it and left standing, he finds the rig; told to capture, he defuses it first.
  const g = bOf(s, gen.id);
  const c = buildingCentre(g);
  const walk = processAction(s, { type: 'move', ids: [eng.id], x: Math.round(c.x), y: Math.round(g.y - 1) });
  const there = tickUntil(walk, x => uOf(x, eng.id).search !== undefined && x.tick - uOf(x, eng.id).search! >= RIG_SEARCH_TICKS, 600);
  ok(rigSeen(there, there.rigs![0], 0), `left standing beside it for ${RIG_SEARCH_TICKS} ticks he finds the rig (tick ${there.tick})`);
  const look = processAction(there, { type: 'attack', ids: [eng.id], target: gen.id });
  const def = tickUntil(look, x => uOf(x, eng.id).hero!.active !== undefined, 60);
  ok(uOf(def, eng.id).hero!.active?.kind === 'unrig', 'told to capture now, he defuses it first');
  ok(engineerStatus(def, uOf(def, eng.id))!.startsWith('Defusing'), 'the hero bar says Defusing');
  const taken = tickUntil(def, x => bOf(x, gen.id).owner === 0, RIG_DEFUSE_TICKS + CAPTURE_TICKS + 20);
  ok(bOf(taken, gen.id).owner === 0 && !(taken.rigs ?? []).length, `then takes it (tick ${taken.tick})`);
  // The computer's Engineer (Normal) looks first of its own accord: given the order, it stands and searches.
  const comp = copy(s);
  comp.difficulty = 'normal';
  comp.rigs = [];
  const ours = comp.buildings.find(b => b.owner === 0 && b.kind !== 'hq' && b.kind !== 'wall')!;
  comp.rigs = [{ b: ours.id, side: 0, by: eng.id, at: 0 }];
  const oc = buildingCentre(ours);
  const ce = hero(addUnit(comp, 1, 'engineer', oc.x, ours.y - 0.6));
  uOf(comp, ce.id).order = { type: 'attack', target: ours.id };
  ok(looksFirst(comp, uOf(comp, ce.id)) && !looksFirst(comp, uOf(comp, eng.id)), 'the computer looks first; a person does not');
  const cw = tick(comp, RIG_SEARCH_TICKS + 4);
  ok(uOf(cw, ce.id).hero!.active?.kind === 'unrig', 'the computer stood, found our rig and is defusing it, not capturing');
}

function rigSaveTests(ok: Ok): void {
  const { s, fac0, eng, hq0, gen } = rigScene('rig-save');
  s.rigs = [{ b: fac0.id, side: 0, by: eng.id, at: 5 }];
  const back = migrateState(copy(s))!;
  ok(json(back.rigs) === json(s.rigs), 'a sound rig survives a save whole');
  const fired = copy(s);
  fired.rigs = [{ b: fac0.id, side: 0, by: eng.id, at: 5, fire: 9, big: true }];
  ok(json(migrateState(copy(fired))!.rigs) === json(fired.rigs), 'and one set off');
  for (const bad of [
    { b: fac0.id + 9999, side: 0, by: eng.id, at: 5 },
    { b: fac0.id, side: 1, by: eng.id, at: 5 },
    { b: gen.id, side: 0, by: eng.id, at: 5 },
    { b: hq0.id, side: 0, by: eng.id, at: 5 },
    { b: fac0.id, side: 0, by: 'x', at: 5 },
    { b: fac0.id, side: 0, by: eng.id, at: -1 },
    { b: fac0.id, side: 0, by: eng.id, at: 5, fire: 2.5 },
    { b: fac0.id, side: 7, by: eng.id, at: 5 },
    7,
  ]) {
    const j = copy(s) as unknown as { rigs: unknown[] };
    j.rigs = [bad];
    ok(json(migrateState(j)!.rigs) === '[]', `an unsound rig is dropped (${json(bad)})`);
  }
  const dup = copy(s) as unknown as { rigs: unknown[] };
  dup.rigs = [s.rigs[0], s.rigs[0]];
  ok(migrateState(dup)!.rigs!.length === 1, 'one rig a structure');
  const none = copy(s);
  delete none.rigs;
  ok(!('rigs' in migrateState(none)!), 'a save without rigs gets none');
  // Rigging in progress: kept on the Engineer, dropped on anyone else.
  const act = copy(s);
  uOf(act, eng.id).hero!.active = { kind: 'rig', target: fac0.id, progress: 0.5, hp: 90 };
  ok(json(uOf(migrateState(copy(act))!, eng.id).hero!.active) === json({ kind: 'rig', target: fac0.id, progress: 0.5, hp: 90 }), 'a rig in progress survives a save');
  const k = hero(addUnit(act, 0, 'commando', 4, 4));
  k.hero!.active = { kind: 'unrig', target: fac0.id, progress: 0.5, hp: 90 };
  ok(migrateState(copy(act))!.units.find(u => u.id === k.id)!.hero!.active === undefined, 'a defusing on anyone but the Engineer is dropped');
}

function rigComputerTests(ok: Ok): void {
  // Side 1's Engineer, nothing of ours to capture, nothing to mend: it rigs its structure nearest us.
  const { s, hq1, hq0 } = scene('rig-ai');
  s.units = [];
  const e = hero(addUnit(s, 1, 'engineer', buildingCentre(hq1).x, hq1.y + 6));
  for (const b of s.buildings.filter(b => b.owner === 0)) addUnit(s, 0, 'tank', buildingCentre(b).x, b.y - 1);
  const plan = (x: GameState) => heroPlan(x, 1, buildingCentre(hq1), x.buildings.filter(b => b.owner === 0), x.units.filter(u => u.owner === 1), x.units.filter(u => u.owner === 0));
  const a = copy(s);
  plan(a);
  const ea = uOf(a, e.id);
  const tgt = ea.order.type === 'attack' ? bOf(a, ea.order.target) : undefined;
  ok(!!tgt && tgt.owner === 1 && tgt.kind !== 'hq', `the computer's idle Engineer goes to rig one of its own structures (${tgt?.kind})`);
  let w = a;
  for (let i = 0; i < 12 && !(w.rigs ?? []).length; i++) w = tick(w, 50);
  ok((w.rigs ?? []).length === 1 && w.rigs![0].side === 1 && w.rigs![0].by === e.id, 'and rigs it');
  ok(hq0.id > 0, 'scene');
}

function rigMissionTests(ok: Ok): void {
  const m = missionById('fireline')!;
  ok(m.rigged === 'refinery' && m.briefing.some(p => /wired one of their Refineries/.test(p)), 'Fireline: the Combine rigs a Refinery, and the briefing warns of it');
  const ctx: MissionContext = { id: 'm8', name: 'Fireline', createdAt: 0, perks: { ...NO_PERKS }, heroes: { engineer: { xp: 0, wounded: false } }, extraTech: [], extraPowers: [] };
  const st = createMissionState(m, ctx);
  const r = (st.rigs ?? [])[0];
  const b = r ? bOf(st, r.b) : undefined;
  ok((st.rigs ?? []).length === 1 && !!b && b.owner === 1 && b.kind === 'refinery' && r.by === 0, 'the battle starts with one rigged Refinery of theirs, laid by no Engineer');
  ok(!rigSeen(st, r, 0), 'hidden from us');
  const other = missionById('demolition') ?? MISSIONS[0];
  ok(!('rigs' in createMissionState(other, ctx)), 'other missions have none');
}
// heroes:E3 end.

// heroes:E4 begin. Field works: the sandbag line.

/** A point of side `owner`'s ground near its Command Yard where the Engineer `id` may raise a whole line. */
function worksPoint(s: GameState, owner: Owner, id: number): { x: number; y: number } | null {
  const hq = s.buildings.find(b => b.owner === owner && b.kind === 'hq')!;
  const c = buildingCentre(hq);
  for (let r = 3; r < 9; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const x = Math.floor(c.x) + dx + 0.5;
        const y = Math.floor(c.y) + dy + 0.5;
        if (fieldworksProblem(s, owner, id, x, y) !== null) continue;
        const u = s.units.find(v => v.id === id)!;
        const v = Math.abs(Math.floor(x) + 0.5 - u.x) >= Math.abs(Math.floor(y) + 0.5 - u.y) ? 1 : 0;
        const occ = occupancy(s);
        if (worksTiles(Math.floor(x), Math.floor(y), v).every(t => placementProblem(s, owner, 'wall', t.x, t.y, occ, { ignoreUnit: id }) === null)) return { x, y };
      }
  return null;
}

function worksTests(ok: Ok): void {
  const { s, eng, hq0, gen } = scene('works');
  const hc = buildingCentre(hq0);
  const e = uOf(s, eng.id);
  e.x = hc.x;
  e.y = hc.y + 9 * (hq0.y > s.mapH / 2 ? -1 : 1);
  const p = worksPoint(s, 0, eng.id);
  ok(!!p, `a point of our own ground for a line (${json(p)})`);
  if (!p) return;
  const gc = buildingCentre(gen);
  ok(processAction(s, { type: 'fieldworks', id: eng.id, x: gc.x, y: gc.y + 4 }) === s, 'by their base: refused (the same state)');
  const rif = addUnit(copy(s), 0, 'rifleman', 3, 3);
  ok(fieldworksProblem(s, 0, rif.id, p.x, p.y) !== null, 'only the Engineer raises sandbags');
  ok(processAction(s, { type: 'fieldworks', id: eng.id, x: NaN, y: p.y }) === s, 'a point off the map: refused');
  const a = processAction(s, { type: 'fieldworks', id: eng.id, x: p.x, y: p.y });
  const w = uOf(a, eng.id).hero!.works!;
  ok(a !== s && !!w && w.x === Math.floor(p.x) && w.y === Math.floor(p.y) && uOf(a, eng.id).order.type === 'move', 'he takes the order and walks to his place beside it');
  const walls = (x: GameState) => x.buildings.filter(b => b.owner === 0 && b.kind === 'wall');
  const first = tickUntil(a, x => walls(x).length > 0, 600);
  const arrived = tickUntil(a, x => uOf(x, eng.id).order.type === 'idle', 600);
  ok(first.tick - arrived.tick >= FIELDWORKS_TICKS - 2, `the first sandbag ${first.tick - arrived.tick} ticks after he arrives`);
  ok(engineerStatus(arrived, uOf(arrived, eng.id))!.startsWith('Sandbags'), 'the hero bar says Sandbags');
  const done = tickUntil(first, x => !uOf(x, eng.id).hero!.works, FIELDWORKS_TICKS * FIELDWORKS_LENGTH + 10);
  const laid = walls(done);
  const want = worksTiles(w.x, w.y, w.v);
  ok(laid.length === FIELDWORKS_LENGTH && want.every(t => laid.some(b => b.x === t.x && b.y === t.y)), `a line of ${FIELDWORKS_LENGTH} Sandbag Walls where it was asked (${laid.map(b => `${b.x},${b.y}`).join(' ')})`);
  const across = w.v === 1 ? Math.abs(w.x + 0.5 - e.x) >= Math.abs(w.y + 0.5 - e.y) : Math.abs(w.y + 0.5 - e.y) > Math.abs(w.x + 0.5 - e.x);
  ok(across, 'across his way there');
  ok(done.players[0].credits === s.players[0].credits, 'free');
  ok(done.log.some(l => /The Engineer has raised the sandbag line/.test(l.text)), 'and we hear of it');
  // Another order stops him.
  const mid = tick(first, 3);
  const moved = processAction(mid, { type: 'move', ids: [eng.id], x: hc.x, y: hc.y + 6 });
  ok(!uOf(tick(moved, 2), eng.id).hero!.works && walls(tick(moved, 200)).length === walls(mid).length, 'another order stops the works');
  ok(json(tick(processAction(copy(s), { type: 'fieldworks', id: eng.id, x: p.x, y: p.y }), 200)) === json(tick(a, 200)), 'replays byte-identically');
  ok(json(tick(migrateState(copy(first))!, 80)) === json(tick(first, 80)), 'a save mid-works plays on the same');
  for (const bad of [{ ...w, i: FIELDWORKS_LENGTH }, { ...w, v: 2 }, { ...w, x: -1 }, { ...w, sx: 'x' }, 5]) {
    const j = copy(first) as unknown as { units: { id: number; hero?: { works?: unknown } }[] };
    j.units.find(u => u.id === eng.id)!.hero!.works = bad;
    ok(migrateState(j)!.units.find(u => u.id === eng.id)!.hero!.works === undefined, `unsound works are dropped (${json(bad)})`);
  }
  const k = copy(first);
  const com = hero(addUnit(k, 0, 'commando', 3, 3));
  com.hero!.works = { ...w };
  ok(migrateState(k)!.units.find(u => u.id === com.id)!.hero!.works === undefined, 'works on anyone but the Engineer are dropped');
}

function worksComputerTests(ok: Ok): void {
  const { s, hq1 } = scene('works-ai');
  s.units = [];
  const e = hero(addUnit(s, 1, 'engineer', buildingCentre(hq1).x, hq1.y + 6));
  e.hero!.abilityCd = 9999; // Nothing to capture or rig.
  for (const b of s.buildings.filter(b => b.owner === 0)) addUnit(s, 0, 'tank', buildingCentre(b).x, b.y - 1);
  const plan = (x: GameState) => heroPlan(x, 1, buildingCentre(hq1), x.buildings.filter(b => b.owner === 0), x.units.filter(u => u.owner === 1), x.units.filter(u => u.owner === 0));
  const a = copy(s);
  plan(a);
  ok(!!uOf(a, e.id).hero!.works, 'the computer\'s idle Engineer sets out to raise a sandbag line');
  let w = a;
  for (let i = 0; i < 16 && uOf(w, e.id).hero!.works; i++) w = tick(w, 25);
  const walls = w.buildings.filter(b => b.owner === 1 && b.kind === 'wall');
  ok(walls.length === FIELDWORKS_LENGTH, `and raises it (${walls.length} walls)`);
  ok(walls.every(b => distToBuilding(b.x + 0.5, b.y + 0.5, hq1) < 9), 'in front of its Command Yard');
  const again = copy(w);
  plan(again);
  ok(!uOf(again, e.id).hero!.works, 'once: with its line standing it raises no other');
}
// heroes:E4 end.

// heroes:E5 begin. Reverse engineering.

function reverseTests(ok: Ok): void {
  // Meridian against Ashen: their War Factory teaches a vehicle Meridian cannot field.
  const seed = 'reverse';
  const s = createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...SETUP, factions: ['meridian', 'ashen'] } });
  s.units = [];
  const hq1 = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const hq0 = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const dir = hq1.y > hq0.y ? -1 : 1;
  for (let yy = hq1.y + dir * 6 - 1; yy <= hq1.y + dir * 6 + 3; yy++) for (let xx = hq1.x - 7; xx <= hq1.x - 2; xx++) if (xx >= 0 && yy >= 0 && xx < s.mapW && yy < s.mapH) s.ore[yy * s.mapW + xx] = 0;
  const fac1 = addBuilding(s, 1, 'factory', hq1.x - 6, hq1.y + dir * 6, -100);
  const fc = buildingCentre(fac1);
  const eng = hero(addUnit(s, 0, 'engineer', fac1.x - 0.5, fc.y)); // Beside it: clear of either door.
  const want = reverseBlueprint(s, 0, 1, 'vehicle');
  ok(!!want && !techAllowed(s, 0, want), `their army's best vehicle we lack: the ${want}`);
  doAbility(s, 0, eng.id, fac1.id);
  const cap = tick(s, CAPTURE_TICKS + 2);
  ok(bOf(cap, fac1.id).owner === 0 && bOf(cap, fac1.id).takenFrom === 1, 'captured, the War Factory remembers it was theirs');
  ok(ownJob(cap, uOf(cap, eng.id), bOf(cap, fac1.id)) === 'reverse', 'our Engineer sent to it would take it apart');
  const a = processAction(cap, { type: 'attack', ids: [eng.id], target: fac1.id });
  ok(a !== cap, 'he takes the order');
  const at = tickUntil(a, x => uOf(x, eng.id).hero!.active?.kind === 'reverse', 50);
  ok(uOf(at, eng.id).hero!.active?.kind === 'reverse' && engineerStatus(at, uOf(at, eng.id))!.startsWith('Dismantling'), 'and starts dismantling it (the hero bar says so)');
  ok(abilityProblem(at, 0, eng.id, hq1.id) === 'Busy dismantling', 'busy');
  ok(!!tick(at, DISMANTLE_TICKS - 5).buildings.find(b => b.id === fac1.id), `still standing before ${DISMANTLE_TICKS} ticks`);
  const done = tickUntil(at, x => !x.buildings.some(b => b.id === fac1.id), DISMANTLE_TICKS + 5);
  ok(!done.buildings.some(b => b.id === fac1.id), `gone after ${DISMANTLE_TICKS} ticks`);
  ok(json(done.players[0].reversed) === json([want]) && techAllowed(done, 0, want!), `the ${want} is on our build list`);
  ok(done.log.some(l => /took the captured War Factory apart: we can build/.test(l.text)), 'and we hear of it');
  ok(!techAllowed(done, 1, 'sapper') || true, 'scene');
  {
    const hurt = copy(at);
    uOf(hurt, eng.id).hp -= 2;
    const x = processAction(hurt, { type: 'tick', n: 1 });
    ok(!uOf(x, eng.id).hero!.active && !!x.buildings.find(b => b.id === fac1.id), 'a wound stops the dismantling');
  }
  ok(json(tick(migrateState(copy(at))!, 120)) === json(tick(at, 120)), 'a save mid-dismantling plays on the same');
  ok(json(tick(processAction(copy(cap), { type: 'attack', ids: [eng.id], target: fac1.id }), 120)) === json(tick(a, 120)), 'replays byte-identically');
  // Saves: junk dropped.
  for (const bad of [0, 9, 'x', -1]) {
    const j = copy(cap) as unknown as { buildings: { id: number; takenFrom?: unknown }[] };
    j.buildings.find(b => b.id === fac1.id)!.takenFrom = bad;
    ok(!('takenFrom' in migrateState(j)!.buildings.find(b => b.id === fac1.id)!), `an unsound takenFrom is dropped (${json(bad)})`);
  }
  ok(migrateState(copy(cap))!.buildings.find(b => b.id === fac1.id)!.takenFrom === 1, 'a sound one is kept');
  const jr = copy(done) as unknown as { players: { reversed?: unknown }[] };
  jr.players[0].reversed = [want, 'nonsense', want, 'spy', 7];
  ok(json(migrateState(jr)!.players[0].reversed) === json([want]), 'reversed kinds: junk, heroes and repeats dropped');
  const jn = copy(done) as unknown as { players: { reversed?: unknown }[] };
  jn.players[0].reversed = 'x';
  ok(!('reversed' in migrateState(jn)!.players[0]), 'and a reversed list that is not a list');
  // A built structure, or one of theirs: nothing to take apart.
  ok(ownJob(cap, uOf(cap, eng.id), bOf(cap, hq0.id)) !== 'reverse', 'our own Command Yard is never taken apart');
}

function reverseLabTests(ok: Ok): void {
  const { s, hq0, eng } = scene('reverse-lab');
  const lab = addBuilding(s, 0, 'researchlab', hq0.x - 6, hq0.y, -100);
  lab.takenFrom = 1;
  const id = (Object.keys(UPGRADES) as UpgradeId[]).find(k => stealableUpgradeFor(s, k));
  if (id) s.players[1].upgrades = [id];
  const lc = buildingCentre(lab);
  const e = uOf(s, eng.id);
  e.x = lc.x;
  e.y = lab.y - 0.5;
  const credits = s.players[0].credits;
  const before = (s.players[0].upgrades ?? []).length;
  const a = processAction(s, { type: 'attack', ids: [eng.id], target: lab.id });
  const done = tickUntil(a, x => !x.buildings.some(b => b.id === lab.id), DISMANTLE_TICKS + 20);
  const refund = Math.floor((BUILDINGS.researchlab.cost * DISMANTLE_REFUND) / 10) * 10;
  ok(!done.buildings.some(b => b.id === lab.id), 'a captured Research Lab is taken apart');
  ok(done.players[0].credits === credits + refund, `${refund} credits back (${done.players[0].credits - credits})`);
  ok(!!id && (done.players[0].upgrades ?? []).length === before + 1, `and one of their technologies (${id})`);
}

/** True when side 0 could take `id` from side 1, were side 1 to have it (research.ts's own rule). */
function stealableUpgradeFor(s: GameState, id: UpgradeId): boolean {
  const t = copy(s);
  t.players[1].upgrades = [id];
  return stealableUpgrade(t, 0, 1) === id;
}

function reverseMissionTests(ok: Ok): void {
  // A campaign mission with a short tech list: their War Factory's plans are ours for the battle, and kept on a win.
  const base = missionById('fireline')!;
  const spec = { ...base, tech: ['power', 'refinery', 'barracks', 'factory', 'rifleman', 'tank'] as typeof base.tech, rigged: undefined };
  const ctx: MissionContext = { id: 'm8', name: 'Fireline', createdAt: 0, perks: { ...NO_PERKS }, heroes: { engineer: { xp: 0, wounded: false } }, extraTech: [], extraPowers: [] };
  const st = createMissionState(spec, ctx);
  const fac = st.buildings.find(b => b.owner === 1 && b.kind === 'factory')!;
  fac.owner = 0;
  fac.takenFrom = 1;
  const want = reverseBlueprint(st, 0, 1, 'vehicle');
  ok(!!want && !st.allowed!.includes(want), `in the mission their best vehicle we may not build: the ${want}`);
  reverseEngineer(st, 0, fac);
  ok(st.allowed!.includes(want!) && (st.mission!.stolen ?? []).includes(want!), 'its plans join our tech list and the mission\'s stolen plans');
  st.mission!.result = 'won';
  ok((missionOutcome(st)!.stolen ?? []).includes(want!), 'and the campaign keeps them on a win');
}

function reverseComputerTests(ok: Ok): void {
  const { s, hq1 } = scene('reverse-ai');
  s.units = [];
  const lab = addBuilding(s, 1, 'researchlab', hq1.x - 6, hq1.y, -100);
  lab.takenFrom = 0;
  const e = hero(addUnit(s, 1, 'engineer', buildingCentre(hq1).x, hq1.y + 6));
  e.hero!.abilityCd = 9999;
  for (const b of s.buildings.filter(b => b.owner === 0)) addUnit(s, 0, 'tank', buildingCentre(b).x, b.y - 1);
  const plan = (x: GameState) => heroPlan(x, 1, buildingCentre(hq1), x.buildings.filter(b => b.owner === 0), x.units.filter(u => u.owner === 1), x.units.filter(u => u.owner === 0));
  const a = copy(s);
  plan(a);
  const ea = uOf(a, e.id);
  ok(ea.order.type === 'attack' && ea.order.target === lab.id, 'the computer\'s idle Engineer goes to take apart the Research Lab it captured');
  let w = a;
  for (let i = 0; i < 12 && w.buildings.some(b => b.id === lab.id); i++) w = tick(w, 50);
  ok(!w.buildings.some(b => b.id === lab.id), 'and does');
}
// heroes:E5 end.

// heroes:E6 begin. Detonating a rig by hand.

function detonateTests(ok: Ok): void {
  const { s, fac0, eng, fc, gen } = rigScene('detonate');
  s.rigs = [{ b: fac0.id, side: 0, by: eng.id, at: 0 }];
  // An enemy soldier beyond a tripped rig's reach but inside the hand blast's.
  const mid = (RIG_RADIUS + RIG_DETONATE_RADIUS) / 2;
  const r1 = addUnit(s, 1, 'rifleman', fc.x, fac0.y - mid);
  const far = addUnit(s, 1, 'rifleman', fc.x, fac0.y - RIG_DETONATE_RADIUS - 2);
  ok(rigDetonateProblem(s, 0, fac0.id) === null, 'our rig, its Engineer alive: Detonate is ready');
  ok(processAction(s, { type: 'detonateRig', id: gen.id }) === s, 'a structure with no rig: refused (the same state)');
  const a = processAction(s, { type: 'detonateRig', id: fac0.id });
  ok(a !== s && a.rigs![0].fire === s.tick + 1 && a.rigs![0].big === true, 'pressed, it goes up on the next tick, the bigger blast');
  ok(processAction(a, { type: 'detonateRig', id: fac0.id }) === a, 'pressed again: refused');
  const x = tick(a, 2);
  ok(!x.buildings.some(b => b.id === fac0.id), 'the War Factory goes up');
  ok(!x.units.some(u => u.id === r1.id) || uOf(x, r1.id).hp < unitHp('rifleman'), `an enemy ${mid} tiles off is caught (beyond a tripped rig's ${RIG_RADIUS})`);
  ok(uOf(x, far.id).hp === unitHp('rifleman'), `an enemy beyond ${RIG_DETONATE_RADIUS} tiles is not`);
  ok(x.log.some(l => /The Engineer set off our rigged War Factory/.test(l.text)), 'we hear of it');
  // Only while the Engineer who rigged it lives, and only his side's.
  const dead = copy(s);
  dead.units = dead.units.filter(u => u.id !== eng.id);
  ok(rigDetonateProblem(dead, 0, fac0.id) !== null && processAction(dead, { type: 'detonateRig', id: fac0.id }) === dead, 'with its Engineer dead: refused');
  const theirs = copy(s);
  theirs.rigs = [{ b: gen.id, side: 1, by: 0, at: 0 }];
  ok(processAction(theirs, { type: 'detonateRig', id: gen.id }) === theirs, 'their rig: refused');
  ok(rigDetonateProblem(theirs, 1, gen.id) !== null, 'a mission\'s rig, laid by no Engineer, is never set off by hand');
  ok(json(tick(migrateState(copy(a))!, 5)) === json(tick(a, 5)), 'a save between the press and the blast plays on the same');
}

function detonateComputerTests(ok: Ok): void {
  const { s, hq1, hq0 } = scene('detonate-ai');
  s.units = [];
  const fac = s.buildings.find(b => b.owner === 1 && b.kind === 'factory')!;
  const e = hero(addUnit(s, 1, 'engineer', buildingCentre(hq1).x, hq1.y + 6));
  e.hero!.abilityCd = 9999;
  s.rigs = [{ b: fac.id, side: 1, by: e.id, at: 0 }];
  const plan = (x: GameState) => heroPlan(x, 1, buildingCentre(hq1), x.buildings.filter(b => b.owner === 0), x.units.filter(u => u.owner === 1), x.units.filter(u => u.owner === 0));
  const c = buildingCentre(fac);
  const few = copy(s);
  addUnit(few, 0, 'rifleman', fac.x - 1, c.y);
  plan(few);
  ok(few.rigs![0].fire === undefined, `a soldier or two by its rig: the computer waits (below ${DETONATE_VALUE} credits)`);
  const many = copy(s);
  let value = 0;
  for (let i = 0; value < DETONATE_VALUE; i++) {
    const t = addUnit(many, 0, 'tank', fac.x - 1 - (i % 2), c.y - 1 + Math.floor(i / 2));
    value += UNITS[t.kind].cost;
  }
  ok(rigCatch(many, 1, bOf(many, fac.id)).value >= DETONATE_VALUE, `our tanks round it, worth ${rigCatch(many, 1, bOf(many, fac.id)).value} credits`);
  plan(many);
  ok(many.rigs![0].fire === many.tick + 1 && many.rigs![0].big === true, 'the computer sets it off');
  ok(hq0.id > 0, 'scene');
}

function friendlyFireTests(ok: Ok): void {
  // A Grand War with diplomacy: sides 0 and 1 allied; side 0's rig goes up among side 1's troops.
  const s = createInitialState('gw-ff', 'ff', { seed: 'ff', difficulty: 'normal', createdAt: 0, setup: GRAND_PRESETS.frontier });
  s.units = [];
  ok(diplomacyOn(s), 'diplomacy on');
  const chars = s.grand!.stance!.split('');
  chars[idx(0, 1)] = 'a';
  chars[idx(1, 0)] = 'a';
  const ends = s.grand!.ends!.slice();
  ends[idx(0, 1)] = ends[idx(1, 0)] = s.tick + 99999;
  s.grand = { ...s.grand!, stance: chars.join(''), ends };
  ok(isAlly(s, 0, 1), 'allied');
  const home = s.buildings.find(x => x.owner === 0 && isStructure(x))!;
  const b = addBuilding(s, 0, 'power', home.x - 6, home.y, -100);
  const bc = buildingCentre(b);
  const eng = hero(addUnit(s, 0, 'engineer', b.x - 3, bc.y));
  const ally = addUnit(s, 1, 'rifleman', b.x - 0.6, bc.y);
  s.rigs = [{ b: b.id, side: 0, by: eng.id, at: 0 }];
  const trust = trustOf(s, 1, 0);
  const killed = s.players[0].stats.killed;
  const x = tick(processAction(s, { type: 'detonateRig', id: b.id }), 2);
  ok(!x.units.some(u => u.id === ally.id) || uOf(x, ally.id).hp < unitHp('rifleman'), 'the ally\'s soldier beside it is caught');
  ok(trustOf(x, 1, 0) === Math.max(0, trust - RIG_FRIENDLY_TRUST), `and the ally trusts us ${RIG_FRIENDLY_TRUST} less (${trust} to ${trustOf(x, 1, 0)})`);
  ok(x.players[0].stats.killed === killed, 'no kill booked for friendly fire');
  ok(x.log.some(l => /Our blast caught/.test(l.text)), 'and we hear of it');
}
// heroes:E6 end.

export const sections: [string, (ok: Ok) => void][] = [
  ['Engineer: the errand, the capture and G0.1', quiet(errandTests)],
  ['Engineer: the Commando\'s errand', quiet(commandoErrandTests)],
  ['Engineer: mending structures', quiet(mendTests)],
  ['Engineer: the sweep', quiet(sweepTests)],
  ['Engineer: charges and captures in saves', quiet(saveTests)],
  ['Engineer: the computer mends and patrols', quiet(computerTests)],
  // heroes:E3.
  ['Engineer: rigging a structure (E3)', quiet(rigTests)],
  ['Engineer: a rig set off by a Spy or a capture, and defused (E3)', quiet(rigTripTests)],
  ['Engineer: the errand defuses a rig before the capture (E3)', quiet(rigErrandTests)],
  ['Engineer: rigs in saves (E3)', quiet(rigSaveTests)],
  ['Engineer: the computer rigs (E3)', quiet(rigComputerTests)],
  ['Engineer: the Combine rigs a Refinery in Fireline (E3)', quiet(rigMissionTests)],
  // heroes:E4.
  ['Engineer: raising a sandbag line (E4)', quiet(worksTests)],
  ['Engineer: the computer raises a sandbag line (E4)', quiet(worksComputerTests)],
  // heroes:E5.
  ['Engineer: reverse engineering a captured War Factory (E5)', quiet(reverseTests)],
  ['Engineer: a captured Research Lab taken apart (E5)', quiet(reverseLabTests)],
  ['Engineer: plans kept from a mission (E5)', quiet(reverseMissionTests)],
  ['Engineer: the computer takes apart what it captured (E5)', quiet(reverseComputerTests)],
  // heroes:E6.
  ['Engineer: Detonate a rig (E6)', quiet(detonateTests)],
  ['Engineer: the computer\'s threshold (E6)', quiet(detonateComputerTests)],
  ['Engineer: friendly fire costs trust in a Grand War (E6)', quiet(friendlyFireTests)],
];
