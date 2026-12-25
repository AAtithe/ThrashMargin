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
import { abilityProblem, doAbility } from '../src/sim/mission';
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
import { addBuilding, addUnit, createInitialState, migrateState } from '../src/sim/state';
import type { Building, GameState, Unit } from '../src/sim/types';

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
  ok(processAction(s, { type: 'attack', ids: [eng.id], target: fac0.id }) === s, 'an order to mend a whole structure is refused (the same state)');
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

export const sections: [string, (ok: Ok) => void][] = [
  ['Engineer: the errand, the capture and G0.1', quiet(errandTests)],
  ['Engineer: the Commando\'s errand', quiet(commandoErrandTests)],
  ['Engineer: mending structures', quiet(mendTests)],
  ['Engineer: the sweep', quiet(sweepTests)],
  ['Engineer: charges and captures in saves', quiet(saveTests)],
  ['Engineer: the computer mends and patrols', quiet(computerTests)],
];
