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
import { aiDefuse, chargeSeen, satchelsMax } from '../src/sim/commandos';
import { buildingCentre, dist } from '../src/sim/grid';
import { abilityCooldown, abilityProblem, doAbility } from '../src/sim/mission';
import {
  BUILDINGS,
  CHARGE_PLANT_TICKS,
  CHARGE_SPOT_RANGE,
  COMMANDO_SATCHELS,
  DEFUSE_TICKS,
  DETONATE_RANGE,
  INTEL_SWEEP_RADIUS,
  SATCHEL_REFILL_TICKS,
  TALENT_COOLDOWN_MUL,
  type BuildingKind,
  type Owner,
  type SkirmishSetup,
} from '../src/sim/rules';
import { workingIntel } from '../src/sim/structures';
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

export const sections: [string, (ok: Ok) => void][] = [
  ['Commando: planting and satchels', quiet(plantTests)],
  ['Commando: Detonate', quiet(detonateTests)],
  ['Commando: hidden charges and defusing', quiet(hiddenTests)],
  ['Commando: talents', quiet(talentTests)],
  ['Commando: charges in saves', quiet(saveTests)],
  ['Commando: the computer plants, detonates and defuses', quiet(computerTests)],
];
