/**
 * The Commando's remote charges and talents (fireline-heroes-design.md §1 C1, C7; src/sim/commandos.ts).
 * Its sections run inside scripts/drive.ts.
 *
 * - Planting: a right-click walks him to an enemy structure and he plants in CHARGE_PLANT_TICKS standing
 *   beside it; a hit or a step stops him. Three satchels, one back every SATCHEL_REFILL_TICKS; none left,
 *   he is refused (the same state) and shoots instead. Queued orders plant one after another.
 * - Detonate: every charge of his within DETONATE_RANGE goes off on the next tick; with none in reach it
 *   is refused. Three on a Command Yard destroy it (drive.ts's Commando section holds the 60% and the
 *   last hit point). He dies, or walks more than DETONATE_RANGE off, and his charges are dead.
 * - Hidden charges: the owner sees one only with a unit within CHARGE_SPOT_RANGE or a working
 *   Intelligence Centre in reach; an order to defuse one unseen is refused; infantry defuse in
 *   DEFUSE_TICKS, an Engineer at once.
 * - C7: Short fuse is the refill x0.8, Extra satchel carries four.
 * - Saves: charges, satchels and a plant in progress survive a save, junk is dropped, and play replays
 *   byte-identically.
 * - The computer: its Commando plants two or three round its target and detonates; it defuses a charge
 *   it has seen.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { heroPlan } from '../src/sim/aiHeroes';
import { aiDefuse, aiDefuseTraps, aiTrap, aiDodgePaint, aiHijack, aiHijackDodge, aiPaint, aiSnatch, aiSnatchCounter, snatchable, chargeSeen, hijackable, markProblem, paintSeenBy, satchelsMax } from '../src/sim/commandos';
import { canDisband } from '../src/sim/commands';
import { heroRecruitProblem } from '../src/sim/heroes';
import { seatView } from '../src/sim/seatView';
import { aiBridgeTarget, aiRebuild, doTask, spanOf } from '../src/sim/bridges';
import { findPath, occupancy, passable } from '../src/sim/grid';
import { packBroken, packState, unpackBroken } from '../src/sim/pack';
import { buildingCentre, dist } from '../src/sim/grid';
import { abilityCooldown, abilityProblem, doAbility } from '../src/sim/mission';
import {
  AI_BRIDGE_WAVE,
  BRIDGE_REPAIR_TICKS,
  BUILDINGS,
  CHARGE_PLANT_TICKS,
  CHARGE_SPOT_RANGE,
  COMMANDO_SATCHELS,
  DEFUSE_TICKS,
  DETONATE_RANGE,
  ENGINEER_SWEEP_TICKS,
  HIJACK_GUARD_RANGE,
  HIJACK_MAX_COST,
  HIJACK_REACH,
  HIJACK_STILL_TICKS,
  HIJACK_TICKS,
  INTEL_SWEEP_RADIUS,
  PAINT_COOLDOWN,
  PAINT_RANGE,
  PAINT_SALVO_TICKS,
  PAINT_SHELL_DAMAGE,
  PAINT_SHELLS,
  PAINT_SPLASH,
  PAINT_TICKS,
  SATCHEL_REFILL_TICKS,
  SNATCH_HP_SHARE,
  SNATCH_SPEED,
  SNATCH_TICKS,
  TALENT_COOLDOWN_MUL,
  TRAP_DAMAGE,
  TRAP_MAX,
  TRAP_TICKS,
  UNITS,
  type BuildingKind,
  type Owner,
  type SkirmishSetup,
} from '../src/sim/rules';
import { workingIntel } from '../src/sim/structures';
import { addBuilding, addUnit, createInitialState, maxHpOf, migrateState } from '../src/sim/state';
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

const bOf = (s: GameState, id: number) => s.buildings.find(b => b.id === id);
const uOf = (s: GameState, id: number) => s.units.find(u => u.id === id)!;
const hero = (u: Unit, talents?: string): Unit => {
  u.hero = { level: 1, xp: 0, abilityCd: 0, ...(talents ? { talents } : {}) };
  return u;
};

/**
 * Three of side 1's Generators in a row near its yard, side 0's War Factory and Generator near its own,
 * side 0's Commando hero by side 1's Generators. No other units.
 */
function scene(seed = 'commando', setup: Partial<SkirmishSetup> = SETUP) {
  const s = createInitialState(seed, seed, { seed, createdAt: 0, setup });
  s.units = [];
  const put = (owner: Owner, kind: BuildingKind, x: number, y: number): Building => {
    for (let yy = y - 1; yy <= y + BUILDINGS[kind].h; yy++) for (let xx = x - 1; xx <= x + BUILDINGS[kind].w; xx++) if (xx >= 0 && yy >= 0 && xx < s.mapW && yy < s.mapH) s.ore[yy * s.mapW + xx] = 0;
    return addBuilding(s, owner, kind, x, y, -100);
  };
  const hq0 = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const hq1 = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const dir = hq1.y > hq0.y ? -1 : 1; // From side 1's yard toward side 0's.
  const gens = [-6, -2, 2].map(dx => put(1, 'power', hq1.x + dx, hq1.y + dir * 7));
  const fac0 = put(0, 'factory', hq0.x + 6, hq0.y - dir * 6);
  const pow0 = put(0, 'power', hq0.x - 6, hq0.y - dir * 6);
  const gc = buildingCentre(gens[1]);
  const com = hero(addUnit(s, 0, 'commando', gc.x, gc.y + dir * 6));
  com.stance = 'hold';
  return { s, gens, fac0, pow0, hq0, hq1, com, dir, put };
}

/** Puts unit `id` just beside structure `b` (harness only), idle, on the side away from its door. */
function standBeside(s: GameState, id: number, b: Building): void {
  const u = uOf(s, id);
  const c = buildingCentre(b);
  u.x = c.x;
  u.y = b.y - 0.5;
  u.order = { type: 'idle' };
  u.path = [];
  u.pathGoal = -1;
}

/** Side `owner`'s Commando `id` plants on `b` from beside it (harness: ability then the plant's ticks). */
function plant(s: GameState, id: number, b: Building, owner: Owner = 0): GameState {
  const x = copy(s);
  standBeside(x, id, b);
  if (owner === 0) return tick(processAction(x, { type: 'ability', id, target: b.id }), CHARGE_PLANT_TICKS);
  doAbility(x, owner, id, b.id);
  return tick(x, CHARGE_PLANT_TICKS);
}

// ---------------------------------------------------------------------------------------------

function plantTests(ok: Ok): void {
  const { s, gens, com } = scene();
  const g = gens[1];
  // The right-click: he walks there and plants; the order is his errand.
  const a = processAction(s, { type: 'attack', ids: [com.id], target: g.id });
  const begun = tickUntil(a, x => uOf(x, com.id).hero!.active?.kind === 'plant', 400);
  const act = uOf(begun, com.id).hero!.active;
  ok(act?.kind === 'plant' && act.target === g.id && act.hp === uOf(begun, com.id).hp, `he walks to it and begins to plant, his health kept (tick ${begun.tick})`);
  const nearly = tick(begun, CHARGE_PLANT_TICKS - 2);
  ok(!(nearly.charges ?? []).length, `nothing set before ${CHARGE_PLANT_TICKS} ticks`);
  const set = tick(nearly, 2);
  ok((set.charges ?? []).length === 1 && !uOf(set, com.id).hero!.active, 'then the charge is set');
  ok(uOf(set, com.id).hero!.satchels === COMMANDO_SATCHELS - 1, `${COMMANDO_SATCHELS} satchels, one spent`);
  const c = set.charges![0];
  const spec = BUILDINGS.power;
  ok(c.x >= g.x && c.x <= g.x + spec.w && c.y >= g.y && c.y <= g.y + spec.h, 'the charge sits on the footprint');
  // A hit stops him.
  {
    const h = copy(begun);
    uOf(h, com.id).hp -= 5;
    const x = tick(h, 2);
    ok(!uOf(x, com.id).hero!.active && !(x.charges ?? []).length, 'a hit stops the plant: no charge');
    ok(x.log.some(l => /was hit: the charge is not set/.test(l.text)), 'and we hear why');
    ok(uOf(x, com.id).hero!.satchels === undefined, 'and keeps his satchel');
  }
  // A step stops him.
  {
    const m = processAction(begun, { type: 'move', ids: [com.id], x: uOf(begun, com.id).x + 4, y: uOf(begun, com.id).y });
    ok(!(tick(m, CHARGE_PLANT_TICKS + 2).charges ?? []).length, 'a step stops the plant');
  }
  // Satchels: three, then refused; one back every refill.
  {
    let x = set;
    for (const b of [gens[0], gens[2]]) x = plant(x, com.id, b);
    const h = uOf(x, com.id).hero!;
    ok((x.charges ?? []).length === 3 && h.satchels === 0, 'three charges, no satchel left');
    const beside = copy(x);
    standBeside(beside, com.id, g);
    ok(abilityProblem(beside, 0, com.id, g.id) === 'No satchels left', 'a fourth: no satchels left');
    ok(processAction(beside, { type: 'ability', id: com.id, target: g.id }) === beside, 'refused (the same state)');
    const back = tick(x, h.abilityCd + 1);
    ok(uOf(back, com.id).hero!.satchels === 1, `one back after the refill (${SATCHEL_REFILL_TICKS} ticks at level 1)`);
    const full = tick(back, 2 * SATCHEL_REFILL_TICKS + 2);
    ok(uOf(full, com.id).hero!.satchels === undefined && uOf(full, com.id).hero!.abilityCd === 0, 'and full again, the refill stopped');
    // None left: an order to attack is a soldier's.
    const shoot = tick(processAction(beside, { type: 'attack', ids: [com.id], target: g.id }), 100);
    ok((shoot.charges ?? []).length === 3 && bOf(shoot, g.id)!.hp < BUILDINGS.power.hp, 'with no satchel left he shoots at it instead');
  }
  // Queued: shift-clicking all three plants all three.
  {
    let q = processAction(s, { type: 'attack', ids: [com.id], target: gens[0].id });
    q = processAction(q, { type: 'attack', ids: [com.id], target: gens[1].id, queue: true });
    q = processAction(q, { type: 'attack', ids: [com.id], target: gens[2].id, queue: true });
    const done = tickUntil(q, x => (x.charges ?? []).length === 3, 800);
    ok((done.charges ?? []).length === 3 && new Set(done.charges!.map(c => c.b)).size === 3, `three orders queued: a charge on each Generator (tick ${done.tick})`);
  }
}

function detonateTests(ok: Ok): void {
  const { s, gens, com, hq0 } = scene('detonate');
  let x = s;
  for (const b of gens) x = plant(x, com.id, b);
  ok((x.charges ?? []).length === 3, 'three charges set');
  // Walk off a little way: still within reach.
  const c0 = buildingCentre(gens[1]);
  const d = copy(x);
  const u = uOf(d, com.id);
  u.y = c0.y + (hq0.y > c0.y ? 1 : -1) * (DETONATE_RANGE - 4);
  ok(abilityProblem(d, 0, com.id) === null, `Detonate is ready within ${DETONATE_RANGE} tiles`);
  const det = processAction(d, { type: 'ability', id: com.id });
  ok(det !== d && det.charges!.every(c => c.fire === det.tick + 1), 'every charge in reach is set off for the next tick');
  ok(gens.every(g => !!bOf(det, g.id)), 'nothing goes this tick');
  const boom = tick(det, 1);
  ok(gens.every(g => !bOf(boom, g.id)), 'all three Generators go together');
  ok(uOf(boom, com.id).kills === 3 && boom.players[0].stats.killed === 3, 'three kills for the Commando');
  ok(!(boom.charges ?? []).length && Array.isArray(boom.charges), 'the charges are spent (the list stays)');
  ok(processAction(boom, { type: 'ability', id: com.id }) === boom, 'Detonate with nothing set: refused (the same state)');
  // Too far: the charges die.
  {
    const far = copy(x);
    const v = uOf(far, com.id);
    v.y = c0.y + (hq0.y > c0.y ? 1 : -1) * (DETONATE_RANGE + 6);
    v.x = c0.x;
    const after = tick(far, 1);
    ok(!(after.charges ?? []).length, `more than ${DETONATE_RANGE} tiles off, his charges are dead`);
    ok(after.log.some(l => /charge of his is dead/.test(l.text)), 'and we hear of it');
  }
  // He dies: the charges die.
  {
    const dead = copy(x);
    uOf(dead, com.id).hp = 0;
    const after = tick(dead, 1);
    ok(!(after.charges ?? []).length && gens.every(g => !!bOf(after, g.id)), 'the Commando down, his charges are dead and nothing goes off');
  }
  ok(json(tick(processAction(copy(d), { type: 'ability', id: com.id }), 20)) === json(tick(det, 20)), 'replays byte-identically');
}

function hiddenTests(ok: Ok): void {
  // Side 1's Commando plants on our War Factory; we have nothing near it.
  const { s, fac0, pow0, put, hq0, dir } = scene('hidden');
  s.units = [];
  const fc = buildingCentre(fac0);
  const k = hero(addUnit(s, 1, 'commando', fc.x, fac0.y - 0.5));
  k.stance = 'hold';
  const x = plant(s, k.id, fac0, 1);
  const c = (x.charges ?? [])[0];
  ok(!!c && c.side === 1, 'their charge is set on our War Factory');
  ok(chargeSeen(x, c, 1) && !chargeSeen(x, c, 0), 'they see it; we do not');
  // Our rifleman far off: an order to defuse is refused.
  const r0 = copy(x);
  const rif = addUnit(r0, 0, 'rifleman', fc.x, fac0.y - 9);
  ok(processAction(r0, { type: 'attack', ids: [rif.id], target: fac0.id }) === r0, 'an order to defuse a charge we have not seen is refused (the same state)');
  // Walk him within CHARGE_SPOT_RANGE: seen.
  const r1 = copy(r0);
  uOf(r1, rif.id).y = c.y - (CHARGE_SPOT_RANGE - 0.5);
  uOf(r1, rif.id).x = c.x;
  const seen = r1.charges![0];
  ok(chargeSeen(r1, seen, 0), `a unit of ours within ${CHARGE_SPOT_RANGE} tiles sees it`);
  // Infantry defuse in DEFUSE_TICKS.
  const go = processAction(r1, { type: 'attack', ids: [rif.id], target: fac0.id });
  ok(go !== r1 && uOf(go, rif.id).order.type === 'attack' && uOf(go, rif.id).engage === 0, 'a soldier takes an order to defuse it');
  const at = tickUntil(go, y => uOf(y, rif.id).defuse !== undefined, 100);
  ok(uOf(at, rif.id).defuse === 1, `he walks to it and begins (tick ${at.tick})`);
  const nearly = tick(at, DEFUSE_TICKS - 2);
  ok((nearly.charges ?? []).length === 1, `still there before ${DEFUSE_TICKS} ticks`);
  const gone = tick(nearly, 2);
  ok(!(gone.charges ?? []).length && uOf(gone, rif.id).defuse === undefined, 'then defused');
  ok(gone.log.some(l => /Our troops defused a demolition charge on our War Factory/.test(l.text)), 'and we hear of it');
  ok(uOf(gone, rif.id).order.type === 'idle' && bOf(gone, fac0.id)!.hp === bOf(x, fac0.id)!.hp, 'his order ends, and he never fired on our own structure');
  // An Engineer at once.
  {
    const e0 = copy(r1);
    const eng = hero(addUnit(e0, 0, 'engineer', c.x, c.y - 2));
    eng.stance = 'hold';
    const eg = processAction(e0, { type: 'attack', ids: [eng.id], target: fac0.id });
    const done = tickUntil(eg, y => !(y.charges ?? []).length, 60);
    ok(!(done.charges ?? []).length && done.log.some(l => /The Engineer defused a demolition charge/.test(l.text)), `an Engineer defuses it at once (tick ${done.tick - e0.tick})`);
  }
  // A working Intelligence Centre in reach sees it too.
  {
    const t = scene('hidden-intel', { ...SETUP, strategicBuildings: true });
    t.s.units = [];
    const tc = buildingCentre(t.fac0);
    const k2 = hero(addUnit(t.s, 1, 'commando', tc.x, t.fac0.y - 0.5));
    let y = plant(t.s, k2.id, t.fac0, 1);
    ok(!chargeSeen(y, y.charges![0], 0), 'with strategic structures but no Intelligence Centre: unseen');
    const withIc = copy(t.s);
    const ic = addBuilding(withIc, 0, 'intelcentre', t.fac0.x + BUILDINGS.factory.w + 1, t.fac0.y, -100);
    // Power enough to run it.
    for (const dx of [-3, -6]) addBuilding(withIc, 0, 'power', t.pow0.x + dx, t.pow0.y, -100);
    y = plant(withIc, k2.id, t.fac0, 1);
    const ch = y.charges![0];
    ok(workingIntel(y, 0).length === 1, 'our Intelligence Centre is working');
    ok(dist(buildingCentre(ic).x, buildingCentre(ic).y, ch.x, ch.y) <= INTEL_SWEEP_RADIUS && chargeSeen(y, ch, 0), 'a working Intelligence Centre in reach sees it');
  }
  ok(!!pow0 && !!hq0 && dir !== 0 && !!put, 'scene');
}

function talentTests(ok: Ok): void {
  const { s, gens, com } = scene('talents');
  ok(satchelsMax(com) === COMMANDO_SATCHELS, `no talents: ${COMMANDO_SATCHELS} satchels`);
  const extra = copy(s);
  uOf(extra, com.id).hero!.talents = '-a';
  ok(satchelsMax(uOf(extra, com.id)) === COMMANDO_SATCHELS + 1, 'Extra satchel: four');
  let x = extra;
  for (const b of gens) x = plant(x, com.id, b);
  ok(uOf(x, com.id).hero!.satchels === 1, 'after three charges he still carries one');
  ok(abilityCooldown('commando', 1, 'b-') === Math.round(SATCHEL_REFILL_TICKS * TALENT_COOLDOWN_MUL), `Short fuse: a satchel back in ${Math.round(SATCHEL_REFILL_TICKS * TALENT_COOLDOWN_MUL)} ticks`);
  const short = copy(s);
  uOf(short, com.id).hero!.talents = 'b-';
  const p = plant(short, com.id, gens[0]);
  ok(uOf(p, com.id).hero!.abilityCd === Math.round(SATCHEL_REFILL_TICKS * TALENT_COOLDOWN_MUL), 'and the refill runs at that');
}

function saveTests(ok: Ok): void {
  const { s, gens, com } = scene('commando-save');
  const one = plant(s, com.id, gens[0]);
  const mid = copy(one);
  standBeside(mid, com.id, gens[1]);
  const planting = tick(processAction(mid, { type: 'ability', id: com.id, target: gens[1].id }), 5);
  const back = migrateState(copy(planting))!;
  ok(json(back.charges) === json(planting.charges), 'charges survive a save');
  const hb = uOf(back, com.id).hero!;
  const hp = uOf(planting, com.id).hero!;
  ok(hb.satchels === hp.satchels && hb.abilityCd === hp.abilityCd && json(hb.active) === json(hp.active) && hp.active?.kind === 'plant', 'satchels and a plant in progress survive a save');
  ok(json(tick(back, 40)) === json(tick(planting, 40)), 'and play on the same');
  // Junk dropped.
  const bad: unknown[] = [5, null, { id: 'x' }, { ...one.charges![0], id: 0 }, { ...one.charges![0], b: 99999 }, { ...one.charges![0], side: 7 }, { ...one.charges![0], side: 1 }, { ...one.charges![0], x: 'a' }, { ...one.charges![0], fire: -2 }, { ...one.charges![0], at: 1.5 }];
  for (const b of bad) {
    const j = copy(one) as unknown as { charges: unknown[] };
    j.charges = [b];
    ok(json(migrateState(j)!.charges) === '[]', `a junk charge is dropped (${json(b)})`);
  }
  const twice = copy(one) as unknown as { charges: unknown[] };
  twice.charges = [one.charges![0], one.charges![0]];
  ok(migrateState(twice)!.charges!.length === 1, 'a repeated charge id is kept once');
  const notList = copy(one) as unknown as { charges: unknown };
  notList.charges = 'x';
  ok(migrateState(notList)!.charges === undefined, 'a charges field that is not a list goes');
  for (const sat of [-1, 4, 1.5, 'x']) {
    const j = copy(one) as unknown as { units: { id: number; hero?: { satchels?: unknown } }[] };
    j.units.find(u => u.id === com.id)!.hero!.satchels = sat;
    ok(migrateState(j)!.units.find(u => u.id === com.id)!.hero!.satchels === undefined, `unsound satchels are dropped: full (${json(sat)})`);
  }
  for (const a of [{ kind: 'plant', target: 'x', progress: 0, hp: 5 }, { kind: 'plant', target: gens[1].id, progress: 1, hp: 5 }, { kind: 'plant', target: gens[1].id, progress: 0.5 }]) {
    const j = copy(planting) as unknown as { units: { id: number; hero?: { active?: unknown } }[] };
    j.units.find(u => u.id === com.id)!.hero!.active = a;
    ok(migrateState(j)!.units.find(u => u.id === com.id)!.hero!.active === undefined, `an unsound plant is dropped (${json(a)})`);
  }
  const rif = copy(planting);
  const r = addUnit(rif, 0, 'rifleman', 5, 5);
  (r as Unit).hero = { level: 1, xp: 0, abilityCd: 0, satchels: 1 };
  ok(migrateState(rif)!.units.find(u => u.id === r.id)!.hero === undefined, 'a hero record on a rifleman goes, satchels and all');
  // A battle with no Commando carries no charges at all.
  const plain = createInitialState('plain', 'plain', { seed: 'plain', createdAt: 0, setup: SETUP });
  ok(tick(plain, 50).charges === undefined && migrateState(copy(plain))!.charges === undefined, 'no charges field where none was ever planted');
}

function computerTests(ok: Ok): void {
  // Side 1's Commando by our base: the hero plan plants round a structure and detonates.
  const { s, fac0, pow0, hq0, hq1, put } = scene('commando-ai');
  s.units = [];
  const bar0 = put(0, 'barracks', fac0.x + BUILDINGS.factory.w + 2, fac0.y);
  const fc = buildingCentre(fac0);
  const k = hero(addUnit(s, 1, 'commando', fc.x, fac0.y - 3));
  k.stance = 'hold';
  const mem = s.ai[1];
  mem.heroErrands = [{ hero: k.id, target: fac0.id, site: false, since: s.tick }];
  const home = buildingCentre(hq1);
  const plan = (x: GameState) => {
    const units = x.units.filter(u => u.owner === 1);
    heroPlan(x, 1, home, x.buildings.filter(b => b.owner === 0), units, x.units.filter(u => u.owner === 0));
  };
  let x = copy(s);
  let most = 0;
  let blew = false;
  for (let i = 0; i < 120 && !blew; i++) {
    plan(x);
    x = tick(x, 10);
    most = Math.max(most, (x.charges ?? []).filter(c => c.side === 1).length);
    if ((x.charges ?? []).some(c => c.fire !== undefined) || !bOf(x, fac0.id) || !bOf(x, bar0.id)) blew = true;
  }
  x = tick(x, 2);
  ok(most >= 2, `their Commando sets two or three charges before he blows them (${most})`);
  ok(!bOf(x, fac0.id) && !bOf(x, bar0.id), `and detonates them (War Factory ${bOf(x, fac0.id) ? 'stands' : 'gone'}, Barracks ${bOf(x, bar0.id) ? 'stands' : 'gone'}, ${pow0.id})`);
  // Our answer, played by the computer for side 0: a soldier sent to a charge it has seen.
  {
    const t = scene('commando-defuse');
    t.s.units = [];
    const tc = buildingCentre(t.fac0);
    const k2 = hero(addUnit(t.s, 1, 'commando', tc.x, t.fac0.y - 0.5));
    const y = plant(t.s, k2.id, t.fac0, 1);
    const c = y.charges![0];
    const near = addUnit(y, 0, 'rifleman', c.x, c.y - 2.5);
    addUnit(y, 0, 'rifleman', c.x + 12, c.y - 12);
    const z = copy(y);
    aiDefuse(z, 0);
    ok(uOf(z, near.id).order.type === 'attack', 'the computer sends the nearest soldier to a charge it has seen');
    const gone = tick(z, DEFUSE_TICKS + 40);
    ok(!(gone.charges ?? []).length, 'and he defuses it');
    const blind = copy(y);
    blind.units = blind.units.filter(u => u.id !== near.id);
    aiDefuse(blind, 0);
    ok(blind.units.every(u => u.order.type === 'idle'), 'a charge it has not seen draws nobody');
  }
  ok(!!hq0, 'scene');
}

// ---- C2 and E4: bridges (bridges.ts) ------------------------------------------------------------

/**
 * A vast battle with heroes, no units, and a span chosen whose two ends are walkable ground across a
 * ravine: `from` and `to` are the tiles just off its ends, `mid` its middle tile.
 */
function bridgeScene(seed = 'bridge') {
  const s = createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...SETUP, size: 'vast' } });
  s.units = [];
  const W = s.mapW;
  const walk = (k: number) => k >= 0 && k < s.tiles.length && (s.tiles[k] === 'g' || s.tiles[k] === 'd' || s.tiles[k] === 'p');
  const hqs = s.buildings.filter(b => b.kind === 'hq').map(buildingCentre);
  const tried = new Set<number>();
  for (let k = 0; k < s.tiles.length; k++) {
    if (s.tiles[k] !== 'b' || tried.has(k)) continue;
    const span = spanOf(s, k);
    for (const t of span) tried.add(t);
    const xs = span.map(t => t % W);
    const ys = span.map(t => Math.floor(t / W));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let sides = 0;
    let ends = 0;
    for (let y = y0; y <= y1; y++) sides += (s.tiles[y * W + x0 - 1] === 'v' ? 1 : 0) + (s.tiles[y * W + x1 + 1] === 'v' ? 1 : 0);
    for (let x = x0; x <= x1; x++) ends += (s.tiles[(y0 - 1) * W + x] === 'v' ? 1 : 0) + (s.tiles[(y1 + 1) * W + x] === 'v' ? 1 : 0);
    const vertical = sides >= ends;
    const mx = Math.floor((x0 + x1) / 2);
    const my = Math.floor((y0 + y1) / 2);
    const from = vertical ? (y0 - 1) * W + mx : my * W + x0 - 1;
    const to = vertical ? (y1 + 1) * W + mx : my * W + x1 + 1;
    if (span.length < 3 || !walk(from) || !walk(to) || (vertical ? y1 - y0 : x1 - x0) < 1) continue;
    const c = { x: (mx + 0.5), y: (my + 0.5) };
    if (hqs.some(h => dist(h.x, h.y, c.x, c.y) < 30)) continue;
    // The crossing must be a real one: without the span, the far end is a long way round.
    const occ = occupancy(s);
    const path = findPath(s, occ, from, to);
    if (!path.length || path[path.length - 1] !== to || path.length > 4) continue;
    return { s, span, from, to, mid: my * W + mx, vertical, W };
  }
  throw new Error('no bridge');
}

const at = (W: number, k: number) => ({ x: (k % W) + 0.5, y: Math.floor(k / W) + 0.5 });

function bridgeTests(ok: Ok): void {
  const { s, span, from, to, mid, W } = bridgeScene();
  const f = at(W, from);
  const m = at(W, mid);
  const com = hero(addUnit(s, 0, 'commando', f.x, f.y));
  com.stance = 'hold';
  // Refused: not a bridge; a rifleman with nothing to do on it.
  const rif0 = addUnit(s, 0, 'rifleman', f.x, f.y);
  const off = at(W, from + (from - to > 0 ? 1 : -1) * (Math.abs(from - to) >= W ? W : 1) * 3);
  ok(processAction(s, { type: 'task', ids: [com.id], x: off.x, y: off.y, act: 'bridge' }) === s, 'the bridge order off a bridge is refused (the same state)');
  ok(processAction(s, { type: 'task', ids: [rif0.id], x: m.x, y: m.y, act: 'bridge' }) === s, 'a rifleman with no charge to defuse there is refused');
  ok(processAction(s, { type: 'task', ids: [com.id], x: m.x, y: m.y, act: 'junk' as 'bridge' }) === s, 'an unknown job is refused');
  s.units = s.units.filter(u => u.id !== rif0.id);
  // He walks onto it and plants.
  const go = processAction(s, { type: 'task', ids: [com.id], x: m.x, y: m.y, act: 'bridge' });
  ok(go !== s && uOf(go, com.id).task?.act === 'blow', 'the Commando takes the bridge order: to blow it');
  const set = tickUntil(go, x => (x.charges ?? []).length > 0, 400);
  const c = (set.charges ?? [])[0];
  ok(!!c && c.span !== undefined && span.includes(c.span) && c.b === 0, `a charge is set on the bridge (tick ${set.tick - go.tick})`);
  ok(uOf(set, com.id).hero!.satchels === COMMANDO_SATCHELS - 1 && !uOf(set, com.id).task, 'a satchel spent, the job done');
  ok(processAction(set, { type: 'task', ids: [com.id], x: m.x, y: m.y, act: 'bridge' }) === set, 'a second charge on the same bridge is refused');
  // A hit stops the plant.
  {
    const h = tickUntil(go, x => (uOf(x, com.id).task?.n ?? 0) > 2, 400);
    uOf(h, com.id).hp -= 5;
    const x = tick(h, CHARGE_PLANT_TICKS);
    ok(!(x.charges ?? []).length && x.log.some(l => /was hit: the charge is not set/.test(l.text)), 'a hit stops the plant on a bridge');
  }
  // Enemy troops on the span, ours walking off it; then Detonate.
  const d = copy(set);
  const v1 = addUnit(d, 1, 'rifleman', m.x, m.y);
  const v2 = addUnit(d, 1, 'tank', at(W, span[0]).x, at(W, span[0]).y);
  const k = uOf(d, com.id);
  const back = at(W, from - (to - from) * 3 > 0 ? from - Math.sign(to - from) * (to - from > W - 1 ? W : 1) * 3 : from);
  k.x = back.x;
  k.y = back.y;
  ok(abilityProblem(d, 0, com.id) === null, 'Detonate is ready with the bridge charge in reach');
  const det = processAction(d, { type: 'ability', id: com.id });
  const boom = tick(det, 1);
  ok(span.every(t => boom.brokenBridges!.includes(t)) && boom.brokenBridges!.length === span.length, `the whole span is down (${span.length} tiles)`);
  ok(!boom.units.some(u => u.id === v1.id || u.id === v2.id), 'every unit on it died');
  ok(boom.players[0].stats.killed === 2 && uOf(boom, com.id).kills === 2, 'two kills for the Commando');
  ok(!(boom.charges ?? []).length, 'the charge is spent');
  const occ = occupancy(boom);
  ok(span.every(t => occ[t] === -1 && !passable(boom, occ, t % W, Math.floor(t / W))), 'a blown span is no ground to walk');
  ok(boom.tiles === s.tiles, 'the ground itself is unchanged (caches hold)');
  const p = findPath(boom, occ, from, to);
  ok(!p.length || p[p.length - 1] !== to || p.length > 6, `no crossing there now (${p.length} steps)`);
  // A walker sent across goes round, or stops at the edge; never onto the span.
  {
    const w0 = copy(boom);
    const t = addUnit(w0, 0, 'rifleman', f.x, f.y);
    const tt = at(W, to);
    let x = processAction(w0, { type: 'move', ids: [t.id], x: tt.x, y: tt.y });
    let onSpan = false;
    for (let i = 0; i < 40; i++) {
      x = tick(x, 5);
      const u = uOf(x, t.id);
      if (span.includes(Math.floor(u.y) * W + Math.floor(u.x))) onSpan = true;
    }
    ok(!onSpan, 'a unit sent across never steps on the blown span');
  }
  // E4: Pioneers rebuild it in BRIDGE_REPAIR_TICKS beside it; an Engineer hero takes the order too.
  {
    const r0 = copy(boom);
    const pio = addUnit(r0, 0, 'pioneer', f.x, f.y);
    const eng = hero(addUnit(r0, 0, 'engineer', f.x, f.y));
    ok(processAction(r0, { type: 'task', ids: [com.id], x: m.x, y: m.y, act: 'bridge' }) === r0, 'the Commando has nothing to do on a blown bridge');
    const e1 = processAction(r0, { type: 'task', ids: [eng.id], x: m.x, y: m.y, act: 'bridge' });
    ok(uOf(e1, eng.id).task?.act === 'rebuild', 'the Engineer hero takes the order to rebuild');
    const r1 = processAction(r0, { type: 'task', ids: [pio.id], x: m.x, y: m.y, act: 'bridge' });
    ok(uOf(r1, pio.id).task?.act === 'rebuild', 'Pioneers take the order to rebuild');
    const begun = tickUntil(r1, x => (uOf(x, pio.id).task?.n ?? 0) === 1, 200);
    const nearly = tick(begun, BRIDGE_REPAIR_TICKS - 2);
    ok((nearly.brokenBridges ?? []).length === span.length, `still down before ${BRIDGE_REPAIR_TICKS} ticks`);
    const built = tick(nearly, 2);
    ok((built.brokenBridges ?? []).length === 0 && !uOf(built, pio.id).task && uOf(built, pio.id).order.type === 'idle', 'then rebuilt, the job done');
    const o2 = occupancy(built);
    ok(span.every(t => o2[t] === 0), 'the span is ground again');
    // Another order drops the job.
    const mv = processAction(begun, { type: 'move', ids: [pio.id], x: f.x - 3, y: f.y });
    ok(!tick(mv, 1).units.find(u => u.id === pio.id)!.task, 'another order drops the job');
  }
  // Defusing a charge on a bridge: unseen refused, seen defused.
  {
    const e0 = copy(s);
    e0.units = [];
    const k2 = hero(addUnit(e0, 1, 'commando', m.x, m.y));
    k2.stance = 'hold';
    const x0 = processAction(e0, { type: 'task', ids: [k2.id], x: m.x, y: m.y, act: 'bridge' }, 0);
    ok(x0 === e0, 'we cannot give their Commando orders');
    doTask(e0, 1, [k2.id], m.x, m.y, 'bridge');
    const planted = tick(e0, CHARGE_PLANT_TICKS + 2);
    const ch = planted.charges![0];
    ok(!!ch && ch.side === 1, 'their charge is set on the bridge');
    const far = copy(planted);
    const r = addUnit(far, 0, 'rifleman', m.x, m.y - (CHARGE_SPOT_RANGE + 6));
    // Keep their Commando near his charge but out of the way.
    uOf(far, k2.id).x = m.x + 8;
    ok(!chargeSeen(far, ch, 0) && processAction(far, { type: 'task', ids: [r.id], x: m.x, y: m.y, act: 'bridge' }) === far, 'unseen: an order to defuse is refused');
    const near = copy(far);
    // On the deck, a tile or two from it.
    const deck = span.map(t => at(W, t)).filter(p => dist(p.x, p.y, ch.x, ch.y) >= 1 && dist(p.x, p.y, ch.x, ch.y) < CHARGE_SPOT_RANGE).sort((a, b) => dist(b.x, b.y, ch.x, ch.y) - dist(a.x, a.y, ch.x, ch.y))[0] ?? f;
    uOf(near, r.id).y = deck.y;
    uOf(near, r.id).x = deck.x;
    ok(chargeSeen(near, ch, 0), 'a unit within reach sees it');
    const dg = processAction(near, { type: 'task', ids: [r.id], x: m.x, y: m.y, act: 'bridge' });
    ok(uOf(dg, r.id).task?.act === 'defuse', 'a soldier takes the order to defuse it');
    const gone = tickUntil(dg, y => !(y.charges ?? []).length, DEFUSE_TICKS + 60);
    ok(!(gone.charges ?? []).length && gone.log.some(l => /defused a demolition charge on a bridge/.test(l.text)), `defused (tick ${gone.tick - dg.tick})`);
  }
  // Replay.
  ok(json(tick(processAction(copy(d), { type: 'ability', id: com.id }), 30)) === json(tick(det, 30)), 'replays byte-identically');
}

function bridgeSaveTests(ok: Ok): void {
  const { s, span, from, mid, W } = bridgeScene('bridge-save');
  const f = at(W, from);
  const m = at(W, mid);
  const com = hero(addUnit(s, 0, 'commando', f.x, f.y));
  const go = tick(processAction(s, { type: 'task', ids: [com.id], x: m.x, y: m.y, act: 'bridge' }), 6);
  const back0 = migrateState(copy(go))!;
  ok(json(uOf(back0, com.id).task) === json(uOf(go, com.id).task) && !!uOf(go, com.id).task, 'a job under way survives a save');
  ok(json(tick(back0, 60)) === json(tick(go, 60)), 'and plays on the same');
  const set = tickUntil(go, x => (x.charges ?? []).length > 0, 400);
  const blown = tick(processAction(set, { type: 'ability', id: com.id }), 1);
  ok((blown.brokenBridges ?? []).length === span.length, 'blown');
  const packed = packState(blown) as unknown as { brokenBridges?: unknown; packed?: number };
  ok(packed.packed === 1 && typeof packed.brokenBridges === 'string', `packed with the save (${json(packed.brokenBridges)})`);
  const back = migrateState(JSON.parse(JSON.stringify(packed)))!;
  ok(json(back.brokenBridges) === json(blown.brokenBridges), 'a packed save loads the blown span exactly');
  ok(json(migrateState(copy(blown))) === json(back), 'and the battle exactly');
  ok(unpackBroken(packBroken([5, 6, 7, 300, 301])) !== null && json(unpackBroken(packBroken([5, 6, 7, 300, 301]))) === '[5,6,7,300,301]', 'the gaps round trip');
  // Junk.
  const notB = s.tiles.indexOf('g');
  const j1 = copy(blown) as unknown as { brokenBridges: unknown };
  j1.brokenBridges = [span[0], span[0], -1, 1.5, 'x', notB, s.tiles.length + 4, ...span];
  ok(json(migrateState(j1)!.brokenBridges) === json(blown.brokenBridges), 'junk tiles dropped, repeats kept once, ascending');
  const j2 = copy(blown) as unknown as { brokenBridges: unknown };
  j2.brokenBridges = 'x';
  ok(migrateState(j2)!.brokenBridges === undefined, 'a field that is not a list goes');
  for (const t of [{ act: 'fly', x: m.x, y: m.y }, { act: 'blow', x: 'a', y: m.y }, { act: 'blow', x: m.x + 1, y: m.y }, { act: 'blow', x: m.x, y: m.y, n: -1 }, { act: 'blow', x: m.x, y: m.y, hp: 0 }]) {
    const j = copy(go) as unknown as { units: { id: number; task?: unknown }[] };
    j.units.find(u => u.id === com.id)!.task = t;
    ok(migrateState(j)!.units.find(u => u.id === com.id)!.task === undefined, `an unsound job is dropped (${json(t)})`);
  }
  const rif = copy(go);
  const r = addUnit(rif, 0, 'rifleman', f.x, f.y);
  r.task = { act: 'blow', x: m.x, y: m.y };
  r.order = { type: 'move', x: m.x, y: m.y };
  ok(migrateState(rif)!.units.find(u => u.id === r.id)!.task === undefined, 'only the Commando blows a bridge');
  const sc = copy(set) as unknown as { charges: unknown[] };
  sc.charges = [{ ...set.charges![0], span: notB }, { ...set.charges![0], b: 3 }, { ...set.charges![0], span: 1.5 }];
  ok(json(migrateState(sc)!.charges) === '[]', 'an unsound charge on a bridge is dropped');
  ok(createInitialState('nb', 'nb', { seed: 'nb', createdAt: 0, setup: SETUP }).brokenBridges === undefined, 'no blown bridges field until one is blown');
}

function bridgeAiTests(ok: Ok): void {
  const { s, span, from, to, mid, W } = bridgeScene('bridge-ai');
  // Side 1's Commando by the near end, an enemy wave of six beyond the far end coming at side 1's home.
  const hq1 = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const home = buildingCentre(hq1);
  const f = at(W, from);
  const t = at(W, to);
  // The near end is the one nearer side 1's home.
  const [near, farEnd] = dist(f.x, f.y, home.x, home.y) < dist(t.x, t.y, home.x, home.y) ? [f, t] : [t, f];
  const dx = Math.sign(farEnd.x - near.x);
  const dy = Math.sign(farEnd.y - near.y);
  const k = hero(addUnit(s, 1, 'commando', near.x - dx * 2, near.y - dy * 2));
  const wave = [0, 1, 2, 3, 4, 5].map(i => addUnit(s, 0, 'rifleman', farEnd.x + dx * (6 + (i % 3)) + (i < 3 ? -1 : 1) * dy, farEnd.y + dy * (6 + (i % 3)) + (i < 3 ? -1 : 1) * dx));
  for (const w of wave) w.stance = 'hold';
  const target = aiBridgeTarget(s, 1, home, k);
  ok(target >= 0 && span.includes(target), `the computer picks the bridge in front of the wave (${target})`);
  const five = copy(s);
  five.units = five.units.filter(u => u.id !== wave[5].id);
  ok(aiBridgeTarget(five, 1, home, uOf(five, k.id)) === -1, `fewer than ${AI_BRIDGE_WAVE}: it leaves the bridge alone`);
  const plan = (x: GameState) => heroPlan(x, 1, home, x.buildings.filter(b => b.owner === 0), x.units.filter(u => u.owner === 1), x.units.filter(u => u.owner === 0));
  let x = copy(s);
  plan(x);
  ok(uOf(x, k.id).task?.act === 'blow', 'its Commando goes to blow it');
  for (let i = 0; i < 60 && !(x.charges ?? []).length; i++) {
    x = tick(x, 5);
    plan(x);
  }
  ok((x.charges ?? []).some(c => c.span !== undefined && c.side === 1), 'and sets a charge on it');
  // The wave walks on to the bridge: he sets it off.
  const m = at(W, mid);
  x = processAction(x, { type: 'move', ids: wave.map(w => w.id), x: m.x, y: m.y }, 0);
  let blown = false;
  for (let i = 0; i < 120 && !blown; i++) {
    x = tick(x, 2);
    plan(x);
    blown = (x.brokenBridges ?? []).length > 0;
  }
  ok(blown, 'and blows it as they come on to it');
  ok(wave.some(w => !x.units.some(u => u.id === w.id)), `some of the wave go down with it (${wave.filter(w => !x.units.some(u => u.id === w.id)).length})`);
  // The answer: its Pioneers rebuild a blown span near home.
  {
    const r = copy(x);
    r.units = r.units.filter(u => u.owner !== 0);
    const hqNear = r.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
    // Move its yard beside the span for the test, so the span is near home.
    hqNear.x = Math.floor(near.x - dx * 8) - 1;
    hqNear.y = Math.floor(near.y - dy * 8) - 1;
    const pio = addUnit(r, 1, 'pioneer', near.x - dx * 3, near.y - dy * 3);
    aiRebuild(r, 1);
    ok(uOf(r, pio.id).task?.act === 'rebuild', 'the computer sends its Pioneers to rebuild the blown span');
    const done = tickUntil(r, y => !(y.brokenBridges ?? []).length, BRIDGE_REPAIR_TICKS + 300);
    ok(!(done.brokenBridges ?? []).length, `and they rebuild it (tick ${done.tick - r.tick})`);
  }
}

// ---- C3: painting a target ------------------------------------------------------------------------

function paintTests(ok: Ok): void {
  const { s, gens, com, dir } = scene('paint');
  const g = gens[1];
  const gc = buildingCentre(g);
  // He stands within reach of their Generator.
  const k = uOf(s, com.id);
  k.x = gc.x;
  k.y = gc.y + dir * 6;
  const far = { x: gc.x, y: gc.y + dir * (6 + PAINT_RANGE + 2) };
  ok(markProblem(s, 0, com.id, far.x, far.y) !== null && processAction(s, { type: 'mark', id: com.id, x: far.x, y: far.y }) === s, `a point beyond ${PAINT_RANGE} tiles is refused (the same state)`);
  const rif = addUnit(copy(s), 0, 'rifleman', k.x, k.y);
  ok(processAction(s, { type: 'mark', id: rif.id, x: gc.x, y: gc.y }) === s, 'a rifleman cannot paint');
  const a = processAction(s, { type: 'mark', id: com.id, x: gc.x, y: gc.y });
  const h = uOf(a, com.id).hero!;
  ok(a !== s && !!h.paint && h.paintCd === PAINT_COOLDOWN && uOf(a, com.id).order.type === 'idle', 'he paints: the beam on, Paint cooling down');
  ok(processAction(a, { type: 'mark', id: com.id, x: gc.x, y: gc.y }) === a, 'painting again at once is refused');
  const before = tick(a, PAINT_TICKS - 2);
  ok(!before.projectiles.some(p => p.shooter === com.id) && !!uOf(before, com.id).hero!.paint, `nothing called before ${PAINT_TICKS} ticks`);
  const called = tick(before, 2);
  const shells = called.projectiles.filter(p => p.shooter === com.id);
  ok(shells.length === PAINT_SHELLS && shells.every(p => p.damage === PAINT_SHELL_DAMAGE && p.toX === gc.x && p.toY === gc.y && p.target === 0), `${PAINT_SHELLS} shells of ${PAINT_SHELL_DAMAGE} on the point exactly`);
  const last = Math.max(...shells.map(p => p.hitAt));
  ok(last - called.tick <= PAINT_SALVO_TICKS + 1, `over ${PAINT_SALVO_TICKS} ticks`);
  const after = tick(called, PAINT_SALVO_TICKS + 2);
  const hp = bOf(after, g.id)?.hp ?? 0;
  ok(hp < BUILDINGS.power.hp, `their Generator is shelled (${hp} of ${BUILDINGS.power.hp})`);
  // His side's guns in range fire on it too.
  {
    const x = copy(a);
    const gun = addUnit(x, 0, 'artillery', gc.x, gc.y + dir * 7);
    const farGun = addUnit(x, 0, 'artillery', gc.x, gc.y + dir * 30);
    const y = tick(x, PAINT_TICKS + 1);
    ok(y.projectiles.some(p => p.shooter === gun.id && p.toX === gc.x && p.toY === gc.y), 'an artillery piece of ours in range fires on the point');
    ok(!y.projectiles.some(p => p.shooter === farGun.id), 'one out of range does not');
  }
  // Cancelled: a step, a wound, smoke.
  {
    const m = processAction(tick(a, 5), { type: 'move', ids: [com.id], x: k.x + 3, y: k.y });
    const x = tick(m, PAINT_TICKS);
    ok(!uOf(x, com.id).hero!.paint && !x.projectiles.some(p => p.shooter === com.id) && x.log.some(l => /beam is lost/.test(l.text)), 'a step loses the beam: no shells');
    const w = tick(a, 5);
    uOf(w, com.id).hp -= 3;
    ok(!uOf(tick(w, 1), com.id).hero!.paint, 'a wound loses it');
    const sm = tick(a, 5);
    sm.smokes = [[gc.x, gc.y, 2, sm.tick + 100, 1]];
    const sx = tick(sm, 1);
    ok(!uOf(sx, com.id).hero!.paint && sx.log.some(l => /Smoke: the beam is lost/.test(l.text)), 'smoke on the point loses it');
    ok(uOf(sx, com.id).hero!.paintCd! > 0, 'and Paint still cools down');
  }
  // The cooldown runs out.
  {
    const x = tick(called, PAINT_COOLDOWN);
    ok(uOf(x, com.id).hero!.paintCd === undefined && markProblem(x, 0, com.id, gc.x, gc.y) === null, `ready again after ${PAINT_COOLDOWN} ticks`);
  }
  // Seen by an enemy who sees either end.
  {
    const x = copy(a);
    x.units = x.units.filter(u => u.owner === 0);
    const cu = uOf(x, com.id);
    ok(!paintSeenBy(x, cu, 1) && paintSeenBy(x, cu, 0), 'no enemy near: only we see the beam');
    const watcher = addUnit(x, 1, 'rifleman', gc.x + 3, gc.y);
    ok(paintSeenBy(x, cu, 1), 'an enemy who sees the point sees the beam');
    x.units = x.units.filter(u => u.id !== watcher.id);
    addUnit(x, 1, 'rifleman', cu.x + 2, cu.y);
    ok(paintSeenBy(x, cu, 1), 'and one who sees him');
  }
  // Saves.
  {
    const mid = tick(a, 10);
    const back = migrateState(copy(mid))!;
    ok(json(uOf(back, com.id).hero!.paint) === json(uOf(mid, com.id).hero!.paint) && uOf(back, com.id).hero!.paintCd === uOf(mid, com.id).hero!.paintCd, 'the beam and the cooldown survive a save');
    ok(json(tick(back, 60)) === json(tick(mid, 60)), 'and play on the same');
    for (const [p, cd] of [[[1, 2, 3], 0], [[1, 2, 'x', 4], 1.5], [[1, 2, 1.5, 4], 'x'], [[1, 2, 3, 0], -1], [5, PAINT_COOLDOWN + 1]] as const) {
      const j = copy(mid) as unknown as { units: { id: number; hero?: { paint?: unknown; paintCd?: unknown } }[] };
      const jh = j.units.find(u => u.id === com.id)!.hero!;
      jh.paint = p;
      jh.paintCd = cd;
      const out = migrateState(j)!.units.find(u => u.id === com.id)!.hero!;
      ok(out.paint === undefined && out.paintCd === undefined, `unsound paint dropped (${json(p)}, ${json(cd)})`);
    }
    ok(json(tick(processAction(copy(s), { type: 'mark', id: com.id, x: gc.x, y: gc.y }), 80)) === json(tick(a, 80)), 'replays byte-identically');
  }
}

function paintAiTests(ok: Ok): void {
  // Side 1's Commando by our War Factory: it paints it. Our side's units under a beam we see walk out.
  const { s, fac0, hq1 } = scene('paint-ai');
  s.units = [];
  const fc = buildingCentre(fac0);
  const k = hero(addUnit(s, 1, 'commando', fc.x, fac0.y - 5));
  const x = copy(s);
  ok(aiPaint(x, 1, uOf(x, k.id)), 'the computer paints a structure of ours in reach');
  const p = uOf(x, k.id).hero!.paint!;
  ok(dist(p[0], p[1], fc.x, fc.y) < 0.01, 'our War Factory');
  // Three of our units together: worth painting too (no structure in reach).
  {
    const y = copy(s);
    const k2 = uOf(y, k.id);
    k2.x = fc.x;
    k2.y = fac0.y - 20;
    const at = { x: k2.x + 4, y: k2.y };
    for (let i = 0; i < 3; i++) addUnit(y, 0, 'rifleman', at.x + i * 0.4, at.y);
    ok(aiPaint(y, 1, k2), 'and three of our units close together');
    const two = copy(s);
    const k3 = uOf(two, k.id);
    k3.x = fc.x;
    k3.y = fac0.y - 20;
    for (let i = 0; i < 2; i++) addUnit(two, 0, 'rifleman', k3.x + 4 + i * 0.4, k3.y);
    ok(!aiPaint(two, 1, k3), 'but not two');
  }
  // The answer, played by the computer for side 0: out from under the beam.
  {
    const y = copy(x);
    const under = addUnit(y, 0, 'rifleman', p[0] + 0.5, p[1] + BUILDINGS.factory.h / 2 + 0.6);
    aiDodgePaint(y, 0);
    const o = uOf(y, under.id).order;
    ok(o.type === 'move' && dist(o.x, o.y, p[0], p[1]) > PAINT_SPLASH + 2, 'a unit of ours under a beam we see walks out of it');
  }
  ok(!!hq1, 'scene');
}

// ---- C4: hijacking a vehicle ------------------------------------------------------------------------

/** Side 1's Tank standing alone between the bases, side 0's Commando six tiles from it. */
function hijackScene(seed = 'hijack') {
  const { s, com, hq0, hq1 } = scene(seed);
  const mid = { x: Math.round((hq0.x + hq1.x) / 2) + 0.5, y: Math.round((hq0.y + hq1.y) / 2) + 0.5 };
  const tank = addUnit(s, 1, 'tank', mid.x, mid.y);
  tank.stance = 'hold';
  const k = uOf(s, com.id);
  k.x = mid.x + 6;
  k.y = mid.y;
  return { s, com, tank, mid };
}

function hijackTests(ok: Ok): void {
  const { s, com, tank, mid } = hijackScene();
  ok(hijackable(s, uOf(s, com.id), tank), `a Tank (${UNITS.tank.cost}) may be taken`);
  const a = processAction(s, { type: 'attack', ids: [com.id], target: tank.id });
  const begun = tickUntil(a, x => uOf(x, com.id).hero!.active?.kind === 'hijack', 300);
  const act = uOf(begun, com.id).hero!.active;
  ok(act?.kind === 'hijack' && act.need === HIJACK_TICKS + HIJACK_STILL_TICKS && dist(uOf(begun, com.id).x, uOf(begun, com.id).y, mid.x, mid.y) <= HIJACK_REACH, `he walks up and starts to get in (${act?.kind === 'hijack' ? act.need : '-'} ticks: watching it, then in)`);
  ok(uOf(begun, com.id).engage === 0 && begun.units.find(u => u.id === tank.id)!.hp === UNITS.tank.hp, 'and never fires on it');
  const nearly = tick(begun, HIJACK_TICKS + HIJACK_STILL_TICKS - 2);
  ok(nearly.units.find(u => u.id === tank.id)!.owner === 1, 'still theirs just before');
  const taken = tick(nearly, 3);
  const v = taken.units.find(u => u.id === tank.id)!;
  ok(v.owner === 0 && v.crewOf?.id === com.id && v.crewOf.kind === 'commando', 'then ours, with him inside');
  ok(!taken.units.some(u => u.id === com.id), 'he is off the map while inside');
  ok(taken.log.some(l => /has taken an enemy/.test(l.text)), 'and we hear of it');
  ok(heroRecruitProblem(taken, 0, 'commando') !== null, 'inside, he is still in the field (no second Commando)');
  ok(!canDisband(taken, 0, [tank.id]), 'a vehicle carrying him is never disbanded');
  // Destroyed: he gets out at half health.
  {
    const x = copy(taken);
    x.units.find(u => u.id === tank.id)!.hp = 0;
    const y = tick(x, 1);
    const c = y.units.find(u => u.id === com.id);
    ok(!!c && c.hp === Math.round(maxHpOf(c) / 2) && c.owner === 0 && !!c.hero, `the vehicle destroyed, he gets out at half health (${c?.hp})`);
  }
  // Unload: out, the vehicle stays ours.
  {
    const y = processAction(taken, { type: 'unload', id: tank.id });
    ok(y !== taken && y.units.some(u => u.id === com.id && u.hp === uOf(begun, com.id).hp) && y.units.find(u => u.id === tank.id)!.owner === 0 && !y.units.find(u => u.id === tank.id)!.crewOf, 'Unload: he gets out, the vehicle stays ours');
  }
  // Stopped: a wound, the vehicle moving, a guard.
  {
    const w = copy(begun);
    uOf(w, com.id).hp -= 5;
    ok(!uOf(tick(w, 1), com.id).hero!.active && tick(w, 1).log.some(l => /could not take the vehicle: he was hit/.test(l.text)), 'a wound stops him');
    const m = processAction(begun, { type: 'move', ids: [tank.id], x: mid.x - 6, y: mid.y }, 1);
    // Side 1 is the computer, so its order is given directly.
    const mm = copy(begun);
    mm.units.find(u => u.id === tank.id)!.order = { type: 'move', x: mid.x - 6, y: mid.y };
    const moved = tick(mm, 4);
    ok(m === begun && !uOf(moved, com.id).hero!.active && moved.units.find(u => u.id === tank.id)!.owner === 1, 'the vehicle driving off stops him');
    const g = copy(begun);
    addUnit(g, 1, 'rifleman', mid.x - 2, mid.y);
    const gx = tick(g, 2);
    ok(!uOf(gx, com.id).hero!.active && gx.log.some(l => /it is guarded/.test(l.text)), `infantry of theirs within ${HIJACK_GUARD_RANGE} tiles stops him`);
    const gy = tick(gx, 60);
    ok(gy.units.find(u => u.id === tank.id)!.hp < UNITS.tank.hp || gy.units.find(u => u.id === tank.id)!.owner === 1, 'guarded, he shoots at it instead');
  }
  // Not for the taking: too costly, a moving one waits.
  {
    const x = copy(s);
    const big = addUnit(x, 1, 'railtank', mid.x, mid.y + 3);
    ok(!hijackable(x, uOf(x, com.id), big) && UNITS.railtank.cost > HIJACK_MAX_COST, `a vehicle over ${HIJACK_MAX_COST} cannot be taken`);
    const y = tick(processAction(x, { type: 'attack', ids: [com.id], target: big.id }), 80);
    ok(!uOf(y, com.id).hero!.active, 'he shoots at it');
  }
  // Armour Command's own count of stillness lets him straight in.
  {
    const x = copy(s);
    x.units.find(u => u.id === tank.id)!.settled = HIJACK_STILL_TICKS + 5;
    const y = tickUntil(processAction(x, { type: 'attack', ids: [com.id], target: tank.id }), z => uOf(z, com.id).hero!.active?.kind === 'hijack', 300);
    const ya = uOf(y, com.id).hero!.active;
    ok(ya?.kind === 'hijack' && ya.need === HIJACK_TICKS, 'a vehicle already still long enough: straight in');
  }
  // Saves and the seat's view.
  {
    const mid0 = tick(begun, 10);
    const back = migrateState(copy(mid0))!;
    ok(json(uOf(back, com.id).hero!.active) === json(uOf(mid0, com.id).hero!.active), 'a hijack under way survives a save');
    ok(json(tick(back, 60)) === json(tick(mid0, 60)), 'and plays on the same');
    const tb = migrateState(copy(taken))!;
    ok(json(tb.units.find(u => u.id === tank.id)!.crewOf) === json(taken.units.find(u => u.id === tank.id)!.crewOf), 'the Commando inside survives a save');
    for (const bad of [5, { ...v.crewOf!, kind: 'rifleman' }, { ...v.crewOf!, owner: 1 }, { ...v.crewOf!, hp: 0 }, { ...v.crewOf!, hero: null }, { ...v.crewOf!, id: tank.id }]) {
      const j = copy(taken) as unknown as { units: { id: number; crewOf?: unknown }[] };
      j.units.find(u => u.id === tank.id)!.crewOf = bad;
      ok(migrateState(j)!.units.find(u => u.id === tank.id)!.crewOf === undefined, `an unsound crew is dropped (${json(bad).slice(0, 40)})`);
    }
    for (const bad of [{ kind: 'hijack', target: tank.id, progress: 40, need: 30, hp: 5, x: 1, y: 1 }, { kind: 'hijack', target: tank.id, progress: 1, need: 30, hp: 5, x: 'a', y: 1 }]) {
      const j = copy(mid0) as unknown as { units: { id: number; hero?: { active?: unknown } }[] };
      j.units.find(u => u.id === com.id)!.hero!.active = bad;
      ok(migrateState(j)!.units.find(u => u.id === com.id)!.hero!.active === undefined, `an unsound hijack is dropped (${json(bad).slice(0, 50)})`);
    }
    const view = seatView(taken, 1);
    ok(view.units.find(u => u.id === tank.id)!.crewOf!.owner === 1, 'the other seat sees him inside as theirs swapped');
    ok(json(tick(processAction(copy(s), { type: 'attack', ids: [com.id], target: tank.id }), 120)) === json(tick(a, 120)), 'replays byte-identically');
  }
}

function hijackAiTests(ok: Ok): void {
  const { s, tank, mid, com } = hijackScene('hijack-ai');
  // Turn it round: side 1's Commando, our Tank.
  const x = copy(s);
  x.units = x.units.filter(u => u.id !== com.id);
  x.units.find(u => u.id === tank.id)!.owner = 0;
  const k = hero(addUnit(x, 1, 'commando', mid.x + 6, mid.y));
  ok(aiHijack(x, 1, uOf(x, k.id)) && uOf(x, k.id).order.type === 'attack', 'the computer\'s Commando goes for an unguarded vehicle of ours standing near');
  const guarded = copy(x);
  uOf(guarded, k.id).order = { type: 'idle' };
  addUnit(guarded, 0, 'rifleman', mid.x - 1, mid.y);
  ok(!aiHijack(guarded, 1, uOf(guarded, k.id)), 'not one we guard with infantry');
  const y = tickUntil(x, z => uOf(z, k.id).hero!.active?.kind === 'hijack', 300);
  const d = copy(y);
  aiHijackDodge(d, 0);
  ok(d.units.find(u => u.id === tank.id)!.order.type === 'move', 'our answer, played by the computer: the vehicle drives off');
  const after = tick(d, 6);
  ok(!uOf(after, k.id).hero!.active && after.units.find(u => u.id === tank.id)!.owner === 0, 'and keeps it');
  const z = tick(y, HIJACK_TICKS + HIJACK_STILL_TICKS + 2);
  ok(z.units.find(u => u.id === tank.id)!.owner === 1, 'left standing, it is theirs');
}

// ---- C5: tripwires --------------------------------------------------------------------------------------

function trapTests(ok: Ok): void {
  const { s, com, mid } = hijackScene('traps');
  s.units = s.units.filter(u => u.owner === 0);
  const k = uOf(s, com.id);
  const p = { x: mid.x, y: mid.y };
  const a = processAction(s, { type: 'task', ids: [com.id], x: p.x, y: p.y, act: 'trap' });
  ok(a !== s && uOf(a, com.id).task?.act === 'trap', 'Ctrl + right-click: the Commando takes the order to lay a tripwire');
  const laid = tickUntil(a, x => (x.traps ?? []).length > 0, 400);
  const w = (laid.traps ?? [])[0];
  ok(!!w && w.side === 0 && w.by === com.id && dist(w.x, w.y, p.x, p.y) <= 0.6, `he walks there and lays it (tick ${laid.tick - a.tick})`);
  ok(uOf(laid, com.id).hero!.satchels === COMMANDO_SATCHELS - 1, 'a satchel spent');
  // A hit stops the laying.
  {
    const h = tickUntil(a, x => (uOf(x, com.id).task?.n ?? 0) > 2, 400);
    uOf(h, com.id).hp -= 4;
    const x = tick(h, CHARGE_PLANT_TICKS);
    ok(!(x.traps ?? []).length && x.log.some(l => /tripwire is not laid/.test(l.text)), 'a hit stops him laying it');
  }
  // TRAP_MAX at a time.
  let two = processAction(laid, { type: 'task', ids: [com.id], x: p.x + 4, y: p.y, act: 'trap' });
  two = tickUntil(two, x => (x.traps ?? []).length > 1, 400);
  ok((two.traps ?? []).length === TRAP_MAX, `${TRAP_MAX} laid`);
  ok(processAction(two, { type: 'task', ids: [com.id], x: p.x - 4, y: p.y, act: 'trap' }) === two, `a third is refused (the same state)`);
  // Hidden from them; an enemy walking into it.
  {
    const x = copy(laid);
    uOf(x, com.id).x = p.x + 10;
    const v = addUnit(x, 1, 'tank', p.x + 6, p.y);
    v.stance = 'hold';
    ok(!chargeSeen(x, w, 1) && chargeSeen(x, w, 0), 'they do not see it; we do');
    v.order = { type: 'move', x: p.x - 6, y: p.y };
    const y = tickUntil(x, z => !(z.traps ?? []).length, 300);
    const hv = y.units.find(u => u.id === v.id)!;
    ok(!(y.traps ?? []).length && hv.hp === UNITS.tank.hp - TRAP_DAMAGE, `their Tank walks into it: ${TRAP_DAMAGE} damage (${hv.hp} left)`);
    ok(y.log.some(l => /tripwire of ours went off/.test(l.text)), 'and we hear of it');
    const r = copy(x);
    r.units = r.units.filter(u => u.id !== v.id);
    const rf = addUnit(r, 1, 'rifleman', p.x, p.y + 1);
    const ry = tick(r, 1);
    ok(!ry.units.some(u => u.id === rf.id) && ry.players[0].stats.killed === 1 && uOf(ry, com.id).kills === 1, 'a rifleman on it dies: a kill for the Commando');
    const air = copy(x);
    air.units = air.units.filter(u => u.id !== v.id);
    addUnit(air, 1, 'gunship', p.x, p.y);
    ok((tick(air, 1).traps ?? []).length === 1, 'an aircraft over it does not set it off');
  }
  // It runs its time.
  ok(!(tick(laid, TRAP_TICKS).traps ?? []).length, `gone after ${TRAP_TICKS} ticks`);
  // Defusing theirs: unseen refused, seen defused without setting it off.
  {
    const x = copy(laid);
    x.units = [];
    x.traps = [{ ...w, side: 1, by: 0 }];
    const tw = x.traps[0];
    const r = addUnit(x, 0, 'rifleman', p.x, p.y - (CHARGE_SPOT_RANGE + 4));
    ok(processAction(x, { type: 'task', ids: [r.id], x: tw.x, y: tw.y, act: 'trap' }) === x, 'theirs unseen: an order to defuse it is refused');
    uOf(x, r.id).y = tw.y - (CHARGE_SPOT_RANGE - 0.5);
    ok(chargeSeen(x, tw, 0), `a unit of ours within ${CHARGE_SPOT_RANGE} tiles sees it`);
    const go = processAction(x, { type: 'task', ids: [r.id], x: tw.x, y: tw.y, act: 'trap' });
    ok(uOf(go, r.id).task?.act === 'defuse', 'a soldier takes the order to defuse it');
    const done = tickUntil(go, y => !(y.traps ?? []).length, DEFUSE_TICKS + 80);
    ok(!(done.traps ?? []).length && done.units.find(u => u.id === r.id)!.hp === UNITS.rifleman.hp && done.log.some(l => /defused a tripwire/.test(l.text)), `defused, and it never went off on him (tick ${done.tick - go.tick})`);
    // The Engineer's sweep finds it.
    const e = copy(x);
    e.units = [];
    const fac = e.buildings.find(b => b.owner === 0 && b.kind === 'factory')!;
    const fc = buildingCentre(fac);
    e.traps = [{ ...tw, x: fc.x, y: fac.y - 2.5 }];
    const eng = hero(addUnit(e, 0, 'engineer', fc.x, fac.y - 0.6));
    eng.stance = 'hold';
    const swept = tick(e, ENGINEER_SWEEP_TICKS + 3);
    ok(!(swept.traps ?? []).length && swept.log.some(l => /The Engineer defused a tripwire/.test(l.text)), 'the Engineer\'s sweep finds and defuses it');
  }
  // Saves.
  {
    const back = migrateState(copy(two))!;
    ok(json(back.traps) === json(two.traps), 'tripwires survive a save');
    ok(json(tick(back, 50)) === json(tick(two, 50)), 'and play on the same');
    const bad: unknown[] = [5, null, { ...w, id: 0 }, { ...w, side: 9 }, { ...w, x: 'a' }, { ...w, at: two.tick + 5 }, { ...w, by: -1 }];
    for (const b of bad) {
      const j = copy(two) as unknown as { traps: unknown[] };
      j.traps = [b];
      ok(json(migrateState(j)!.traps) === '[]', `a junk tripwire is dropped (${json(b)})`);
    }
    const nl = copy(two) as unknown as { traps: unknown };
    nl.traps = 'x';
    ok(migrateState(nl)!.traps === undefined, 'a field that is not a list goes');
    const mid0 = tick(processAction(laid, { type: 'task', ids: [com.id], x: p.x + 4, y: p.y, act: 'trap' }), 30);
    ok(json(tick(migrateState(copy(mid0))!, 40)) === json(tick(mid0, 40)), 'a tripwire being laid survives a save');
    ok(createInitialState('nt', 'nt', { seed: 'nt', createdAt: 0, setup: SETUP }).traps === undefined, 'no tripwires field until one is laid');
  }
  ok(!!k, 'scene');
}

function trapAiTests(ok: Ok): void {
  const { s, hq1, hq0 } = scene('traps-ai');
  s.units = [];
  const home = buildingCentre(hq1);
  const k = hero(addUnit(s, 1, 'commando', home.x, home.y + 3));
  const x = copy(s);
  ok(aiTrap(x, 1, uOf(x, k.id), home, buildingCentre(hq0)), 'the computer\'s Commando goes to lay a tripwire on the way in');
  let y = x;
  for (let i = 0; i < 80 && (y.traps ?? []).length < 1; i++) y = tick(y, 10);
  ok((y.traps ?? []).length === 1 && y.traps![0].side === 1, 'and lays it');
  // Our answer, played by the computer for side 0: a soldier sent to one it has seen.
  const z = copy(y);
  // Their Commando back home, out of the way.
  uOf(z, k.id).x = home.x;
  uOf(z, k.id).y = home.y + 3;
  uOf(z, k.id).order = { type: 'idle' };
  delete uOf(z, k.id).task;
  const tw = z.traps![0];
  const r = addUnit(z, 0, 'rifleman', tw.x, tw.y - 2.5);
  aiDefuseTraps(z, 0);
  ok(uOf(z, r.id).task?.act === 'defuse', 'the computer sends a soldier to a tripwire it has seen');
  const done = tick(z, DEFUSE_TICKS + 40);
  ok(!(done.traps ?? []).length && done.units.some(u => u.id === r.id), `and he defuses it (${json(uOf(done, r.id)?.task ?? null)}, ${done.log.slice(-3).map(l => l.text).join(' / ')})`);
}

// ---- C6: snatching a General or a hero -----------------------------------------------------------------

/** Side 1's Engineer hero badly hurt eight tiles out from our Command Yard, our Commando beside him. */
function snatchScene(seed = 'snatch') {
  const { s, com, hq0, dir } = scene(seed);
  s.units = s.units.filter(u => u.id === com.id);
  const hc = buildingCentre(hq0);
  const at = { x: hc.x + 8, y: hc.y - dir * 8 };
  const eng = hero(addUnit(s, 1, 'engineer', at.x, at.y));
  eng.stance = 'hold';
  eng.hp = Math.floor(maxHpOf(eng) * SNATCH_HP_SHARE) - 1;
  const k = uOf(s, com.id);
  k.x = at.x + 3;
  k.y = at.y;
  return { s, com, eng, hq0, at };
}

function snatchTests(ok: Ok): void {
  const { s, com, eng, hq0, at } = snatchScene();
  ok(snatchable(s, uOf(s, com.id), eng), `an enemy hero below ${Math.round(SNATCH_HP_SHARE * 100)}% may be snatched`);
  const a = processAction(s, { type: 'attack', ids: [com.id], target: eng.id });
  const begun = tickUntil(a, x => uOf(x, com.id).hero!.active?.kind === 'snatch', 200);
  ok(uOf(begun, com.id).hero!.active?.kind === 'snatch' && begun.units.find(u => u.id === eng.id)!.hp === eng.hp, 'the Commando closes in and starts to overpower him, without a shot');
  const carry = tick(begun, SNATCH_TICKS);
  const ca = uOf(carry, com.id).hero!.active;
  const cap = carry.units.find(u => u.id === eng.id)!;
  ok(ca?.kind === 'carry' && cap.heldBy === com.id, `after ${SNATCH_TICKS} ticks he carries him`);
  ok(uOf(carry, com.id).order.type === 'move' && carry.log.some(l => /carrying him to our Command Yard/.test(l.text)), 'and sets off for our Command Yard');
  // Slower while carrying.
  {
    const x0 = uOf(carry, com.id);
    const x1 = uOf(tick(carry, 10), com.id);
    const free = copy(carry);
    delete uOf(free, com.id).hero!.active;
    delete free.units.find(u => u.id === eng.id)!.heldBy;
    const f1 = uOf(tick(free, 10), com.id);
    const dc = dist(x0.x, x0.y, x1.x, x1.y);
    const df = dist(x0.x, x0.y, f1.x, f1.y);
    ok(df > 0 && Math.abs(dc / df - SNATCH_SPEED) < 0.08, `at ${SNATCH_SPEED} of his pace (${(dc / df).toFixed(2)})`);
    const c1 = tick(carry, 10).units.find(u => u.id === eng.id)!;
    ok(dist(c1.x, c1.y, x1.x, x1.y) < 0.01 && c1.order.type === 'idle', 'the captive goes where he goes, doing nothing of his own');
  }
  // Home: the prisoner is ours.
  const home = tickUntil(carry, x => !x.units.some(u => u.id === eng.id), 2000);
  const pr = (home.prisoners ?? []).find(p => p.kind === 'engineer');
  ok(!!pr && pr.by === 0 && pr.of === 1 && pr.prison === hq0.id && !home.units.some(u => u.id === eng.id), `at our Command Yard he is our prisoner (tick ${home.tick - carry.tick})`);
  ok(!uOf(home, com.id).hero!.active, 'and the Commando is free again');
  // Hit: he drops him.
  {
    const x = tick(carry, 5);
    uOf(x, com.id).hp -= 5;
    const y = tick(x, 1);
    ok(!uOf(y, com.id).hero!.active && y.units.find(u => u.id === eng.id)!.heldBy === undefined && y.log.some(l => /dropped his prisoner/.test(l.text)), 'a wound and he drops him: free');
  }
  // The Commando down: the captive goes free.
  {
    const x = tick(carry, 5);
    uOf(x, com.id).hp = 0;
    const y = tick(x, 2);
    ok(y.units.find(u => u.id === eng.id)!.heldBy === undefined, 'the Commando down, the captive goes free');
  }
  // Not below the share: he shoots.
  {
    const x = copy(s);
    x.units.find(u => u.id === eng.id)!.hp = maxHpOf(eng);
    ok(!snatchable(x, uOf(x, com.id), x.units.find(u => u.id === eng.id)!), 'above the share: not to be snatched');
    const y = tick(processAction(x, { type: 'attack', ids: [com.id], target: eng.id }), 30);
    ok(!uOf(y, com.id).hero!.active && (y.units.find(u => u.id === eng.id)?.hp ?? 0) < maxHpOf(eng), 'he shoots instead');
  }
  // Saves.
  {
    const b1 = migrateState(copy(begun))!;
    ok(json(uOf(b1, com.id).hero!.active) === json(uOf(begun, com.id).hero!.active), 'a snatch under way survives a save');
    const m = tick(carry, 7);
    const b2 = migrateState(copy(m))!;
    ok(b2.units.find(u => u.id === eng.id)!.heldBy === com.id && json(uOf(b2, com.id).hero!.active) === json(uOf(m, com.id).hero!.active), 'carrying him survives a save');
    ok(json(tick(b2, 80)) === json(tick(m, 80)), 'and plays on the same');
    const j = copy(m);
    delete uOf(j, com.id).hero!.active;
    ok(migrateState(j)!.units.find(u => u.id === eng.id)!.heldBy === undefined, 'a captive with no Commando carrying him goes free');
    const j2 = copy(begun) as unknown as { units: { id: number; hero?: { active?: unknown } }[] };
    j2.units.find(u => u.id === com.id)!.hero!.active = { kind: 'snatch', target: eng.id, progress: SNATCH_TICKS + 1, hp: 5 };
    ok(migrateState(j2)!.units.find(u => u.id === com.id)!.hero!.active === undefined, 'an unsound snatch is dropped');
    ok(json(tick(processAction(copy(s), { type: 'attack', ids: [com.id], target: eng.id }), 150)) === json(tick(a, 150)), 'replays byte-identically');
  }
  ok(!!at, 'scene');
}

function snatchAiTests(ok: Ok): void {
  const { s, com, eng, at } = snatchScene('snatch-ai');
  // Turn it round: their Commando, our hurt Engineer.
  const x = copy(s);
  x.units = [];
  const mine = hero(addUnit(x, 0, 'engineer', at.x, at.y));
  mine.hp = 5;
  const k = hero(addUnit(x, 1, 'commando', at.x + 3, at.y));
  ok(aiSnatch(x, 1, uOf(x, k.id)) && uOf(x, k.id).order.type === 'attack', 'the computer\'s Commando goes to snatch our hurt hero');
  const y = tickUntil(x, z => uOf(z, k.id).hero!.active?.kind === 'carry', 200);
  ok(uOf(y, k.id).hero!.active?.kind === 'carry', 'and carries him off');
  const r = addUnit(y, 0, 'rifleman', at.x - 4, at.y);
  aiSnatchCounter(y, 0);
  ok(uOf(y, r.id).order.type === 'attack', 'our answer, played by the computer: our troops near go for the Commando');
  const freed = tickUntil(y, z => z.units.find(u => u.id === mine.id)?.heldBy === undefined, 300);
  ok(freed.units.some(u => u.id === mine.id && u.heldBy === undefined), 'and a hit frees him');
  ok(!!com && !!eng, 'scene');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Commando: planting and satchels', quiet(plantTests)],
  ['Commando: Detonate', quiet(detonateTests)],
  ['Commando: hidden charges and defusing', quiet(hiddenTests)],
  ['Commando: talents', quiet(talentTests)],
  ['Commando: charges in saves', quiet(saveTests)],
  ['Commando: the computer plants, detonates and defuses', quiet(computerTests)],
  ['Commando: blowing and rebuilding bridges', quiet(bridgeTests)],
  ['Commando: blown bridges in saves', quiet(bridgeSaveTests)],
  ['Commando: the computer blows a bridge and rebuilds one', quiet(bridgeAiTests)],
  ['Commando: painting a target', quiet(paintTests)],
  ['Commando: the computer paints and dodges a beam', quiet(paintAiTests)],
  ['Commando: hijacking a vehicle', quiet(hijackTests)],
  ['Commando: the computer hijacks and drives off', quiet(hijackAiTests)],
  ['Commando: tripwires', quiet(trapTests)],
  ['Commando: the computer lays and defuses tripwires', quiet(trapAiTests)],
  ['Commando: snatching a General or a hero', quiet(snatchTests)],
  ['Commando: the computer snatches, and fights for its own', quiet(snatchAiTests)],
];
