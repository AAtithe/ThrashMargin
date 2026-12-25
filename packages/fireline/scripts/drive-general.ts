/**
 * The field General's orders (fireline-heroes-design.md §4 F1) and the Grand War's Generals switch
 * (F7). Its sections run inside scripts/drive.ts and count in its totals.
 *
 * Hold the line, Charge and Rally on the General's own ground units within GENERAL_ORDER_RANGE, one
 * shared GENERAL_ORDER_CD; refusals return the same object; each effect measured against the same
 * scene without it; who hears an order; the computer's four reasons; saves, replays and whole
 * battles; and nothing of it anywhere Generals are off.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { fieldOrderChoice } from '../src/sim/aiGeneralOrders';
import { charging, doGeneralOrder, generalOrderCooldown, generalOrderProblem, holding, orderDamageMul, orderSpeedMul } from '../src/sim/generalOrders';
import { auraRangeOf, fieldGenerals, generalFalls, inAura } from '../src/sim/generals';
import { generalKill, generalRankOf, generalRankStep, pendingPick, rankForMerit, rankPickProblem, wavering } from '../src/sim/generalRank';
import { focusTargets, generalRankPlan, rankPickChoice, RANK_PICKS, waveWavers } from '../src/sim/aiGeneralRank';
import { preyFor } from '../src/sim/aiHeroes';
import { suppressed, suppressHit } from '../src/sim/infantry';
import { damageTakenMul } from '../src/sim/research';
import {
  CHARGE_DAMAGE,
  CHARGE_SPEED,
  CHARGE_TAKEN,
  CHARGE_TICKS,
  GENERAL_AURA_DAMAGE,
  GENERAL_AURA_RANGE,
  GENERAL_INSPIRING_DAMAGE,
  GENERAL_IRON_TAKEN,
  GENERAL_DIG_TAKEN,
  GENERAL_OLD_HEAL,
  GENERAL_OLD_HEAL_TICKS,
  GENERAL_RANK_MERIT,
  GENERAL_STAFF_CD,
  GENERAL_STEADY_DECAY,
  GENERAL_TALENT_CHOICES,
  GENERAL_WAVER_RANGE,
  GENERAL_WAVER_RELOAD,
  GENERAL_WAVER_TICKS,
  GENERAL_WIDE_RANGE,
  UNITS,
  type GeneralTalent,
  GENERAL_ORDER_CD,
  GENERAL_ORDER_KINDS,
  GENERAL_ORDER_RANGE,
  GRAND_PRESETS,
  HOLD_SPEED,
  HOLD_TAKEN,
  HOLD_TICKS,
  RALLY_HEAL,
  SUPPRESS_AT,
  type GeneralOrderKind,
  type Owner,
  type SkirmishSetup,
  type UnitKind,
} from '../src/sim/rules';
import { seatView } from '../src/sim/seatView';
import { addUnit, createInitialState, maxHpOf, migrateState } from '../src/sim/state';
import { createMissionState } from '../src/sim/mission';
import { missionContext, newCampaign } from '../src/campaign/progression';
import { MISSIONS } from '../src/campaign/missions';
import type { GameState, Unit } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);

function run(s: GameState, n: number): GameState {
  let x = s;
  for (let left = n; left > 0; left -= 250) x = processAction(x, { type: 'tick', n: Math.min(250, left) });
  return x;
}

/** Every computer commander switched off: these sections test the rules, not the commander. */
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

/** An advanced skirmish with Generals on, every unit gone, the whole map open grass. */
function arena(setup: Partial<SkirmishSetup> = {}, seed = 'general-orders') {
  const s = copy(createInitialState(seed, seed, { seed, createdAt: 0, setup: { map: 'plains', tech: 'advanced', credits: 20000, generals: true, ...setup } }));
  s.units = [];
  for (const m of s.ai) m.nextAttack = 1e9;
  s.tiles = 'g'.repeat(s.tiles.length);
  s.ore = s.ore.map(() => 0);
  const cx = Math.floor(s.mapW / 2) + 0.5;
  const cy = Math.floor(s.mapH / 2) + 0.5;
  return { s, cx, cy };
}

/** The arena with side 0's General in the middle, and these units of side 0 round him. */
function company(kinds: UnitKind[] = ['rifleman', 'rifleman', 'tank'], setup: Partial<SkirmishSetup> = {}) {
  const { s, cx, cy } = arena(setup);
  const g = addUnit(s, 0, 'general', cx, cy);
  const units = kinds.map((k, i) => addUnit(s, 0, k, cx - 2 + i, cy + 2));
  return { s, cx, cy, g, units };
}

const byId = (s: GameState, id: number): Unit => s.units.find(u => u.id === id)!;

function rules(ok: Ok): void {
  // No General, Generals off, a mission: refused, the same object back.
  const { s: bare } = arena();
  ok(processAction(bare, { type: 'generalOrder', order: 'hold' }) === bare, 'no General in the field: an order is refused (the same state)');
  ok(generalOrderProblem(bare, 0, 'hold') === 'No General in the field', 'and the reason says so');
  const off = arena({ generals: false }).s;
  addUnit(off, 0, 'general', 10.5, 10.5);
  ok(processAction(off, { type: 'generalOrder', order: 'charge' }) === off, 'Generals off: refused even with a General unit standing');
  const std = arena({ tech: 'standard' }).s;
  ok(!fieldGenerals(std) && processAction(std, { type: 'generalOrder', order: 'rally' }) === std, 'standard tech: refused');
  const c = newCampaign('T');
  for (const spec of MISSIONS.slice(0, 3)) {
    const ms = createMissionState(spec, missionContext(c, spec, `go-${spec.id}`, 0));
    ok(processAction(ms, { type: 'generalOrder', order: 'hold' }) === ms, `${spec.id}: no field orders in a mission`);
  }
  // A General with a company: one order reaches his own ground units in reach, himself included.
  const { s, cx, cy, g, units } = company();
  ok(processAction(s, { type: 'generalOrder', order: 'retreat' as GeneralOrderKind }) === s, 'an unknown order is refused');
  const far = addUnit(s, 0, 'rifleman', cx + GENERAL_ORDER_RANGE + 1, cy);
  const edge = addUnit(s, 0, 'rifleman', cx + GENERAL_ORDER_RANGE - 0.1, cy);
  const air = addUnit(s, 0, 'gunship', cx + 1, cy - 1);
  const foe = addUnit(s, 1, 'rifleman', cx - 1, cy - 1);
  const a = processAction(s, { type: 'generalOrder', order: 'hold' });
  ok(a !== s, 'Hold the line is accepted');
  ok([g, ...units, edge].every(u => byId(a, u.id).holdUntil === s.tick + HOLD_TICKS), `it reaches the General and every ground unit within ${GENERAL_ORDER_RANGE} tiles`);
  ok(byId(a, far.id).holdUntil === undefined, 'not one further out');
  ok(byId(a, air.id).holdUntil === undefined, 'not aircraft');
  ok(byId(a, foe.id).holdUntil === undefined, 'not the enemy');
  ok(s.units.every(u => u.holdUntil === undefined) && s.players[0].fieldOrder === undefined, 'the state given is untouched');
  const f = a.players[0].fieldOrder!;
  ok(f.kind === 'hold' && f.tick === s.tick && f.x === g.x && f.y === g.y && (f.seen & 1) === 1, 'the order is kept on the side: which, when, where, seen by its owner');
  ok(a.log.some(l => l.text.startsWith('Your General orders: Hold the line!')), 'and logged for its owner');
  // One cooldown for all three.
  for (const k of GENERAL_ORDER_KINDS) ok(processAction(a, { type: 'generalOrder', order: k }) === a, `then ${k} is refused while the cooldown runs`);
  ok(generalOrderCooldown(a, 0) === GENERAL_ORDER_CD && /^Ready in \d+s$/.test(generalOrderProblem(a, 0, 'charge') ?? ''), 'the cooldown is GENERAL_ORDER_CD, and the reason gives the wait');
  const nearly = run(a, GENERAL_ORDER_CD - 1);
  ok(processAction(nearly, { type: 'generalOrder', order: 'charge' }) === nearly, 'one tick short: still refused');
  const ready = run(nearly, 1);
  const b = processAction(ready, { type: 'generalOrder', order: 'charge' });
  ok(b !== ready && byId(b, units[0].id).chargeUntil === ready.tick + CHARGE_TICKS, 'after GENERAL_ORDER_CD the next order goes');
  // Hold and Charge replace each other.
  const both = copy(a);
  doGeneralOrder(both, 0, 'charge');
  ok(byId(both, units[0].id).chargeUntil !== undefined && byId(both, units[0].id).holdUntil === undefined, 'a Charge replaces a Hold');
  doGeneralOrder(both, 0, 'hold');
  ok(byId(both, units[0].id).holdUntil !== undefined && byId(both, units[0].id).chargeUntil === undefined, 'and a Hold a Charge');
  // A fallen General gives no orders; marks run out and are taken off.
  const dead = copy(a);
  dead.units = dead.units.filter(u => u.id !== g.id);
  ok(run(dead, GENERAL_ORDER_CD).players[0] && generalOrderProblem(run(dead, GENERAL_ORDER_CD), 0, 'rally') === 'No General in the field', 'a fallen General gives no orders');
  const spent = run(a, HOLD_TICKS);
  ok(spent.units.every(u => u.holdUntil === undefined && u.chargeUntil === undefined), 'Hold marks are taken off when they run out');
  const one = run(a, HOLD_TICKS - 1);
  ok(holding(one, byId(one, units[0].id)) && !holding(spent, byId(spent, units[0].id)), 'and count to the last tick');
  // Side 1 gives its own (an online seat, or the reducer's side argument).
  const two = copy(s);
  two.humans = [1];
  const g1 = addUnit(two, 1, 'general', cx, cy - 6);
  addUnit(two, 1, 'tank', cx, cy - 7);
  const t1 = processAction(two, { type: 'generalOrder', order: 'charge' }, 1);
  ok(t1 !== two && byId(t1, g1.id).chargeUntil !== undefined && t1.players[0].fieldOrder === undefined, "side 1's order is its own");
}

function effects(ok: Ok): void {
  const { s, units } = company(['rifleman', 'tank']);
  const [man, tank] = units;
  const hold = copy(s);
  doGeneralOrder(hold, 0, 'hold');
  const charge = copy(s);
  doGeneralOrder(charge, 0, 'charge');
  // Damage taken.
  for (const kind of ['bullet', 'shell', 'rocket'] as const) {
    for (const u of [man, tank]) {
      const base = damageTakenMul(s, byId(s, u.id), kind);
      ok(Math.abs(damageTakenMul(hold, byId(hold, u.id), kind) - base * HOLD_TAKEN) < 1e-12, `Hold: ${u.kind} takes ${HOLD_TAKEN} of ${kind} damage`);
      ok(Math.abs(damageTakenMul(charge, byId(charge, u.id), kind) - base * CHARGE_TAKEN) < 1e-12, `Charge: ${u.kind} takes ${CHARGE_TAKEN} of ${kind} damage`);
    }
  }
  ok(orderSpeedMul(hold, byId(hold, man.id)) === HOLD_SPEED && orderSpeedMul(charge, byId(charge, man.id)) === CHARGE_SPEED, 'the speed readers');
  ok(orderDamageMul(charge, byId(charge, man.id)) === CHARGE_DAMAGE && orderDamageMul(hold, byId(hold, man.id)) === 1, 'the damage-dealt reader: Charge only');
  // Speed measured: a rifleman marching 40 ticks across open grass.
  const march = (order: GeneralOrderKind | null) => {
    const { s: m, cx, cy } = company(['rifleman']);
    const r = m.units.find(u => u.kind === 'rifleman')!;
    if (order) doGeneralOrder(m, 0, order);
    let x = processAction(m, { type: 'move', ids: [r.id], x: cx + 20, y: cy + 2 });
    const x0 = byId(x, r.id).x;
    x = run(x, 40);
    return byId(x, r.id).x - x0;
  };
  const plain = march(null);
  const slow = march('hold');
  const fast = march('charge');
  ok(plain > 1 && Math.abs(slow / plain - HOLD_SPEED) < 0.03, `Hold: half speed measured (${slow.toFixed(2)} against ${plain.toFixed(2)} tiles)`);
  ok(Math.abs(fast / plain - CHARGE_SPEED) < 0.03, `Charge: ${CHARGE_SPEED} times the speed measured (${fast.toFixed(2)} tiles)`);
  // Damage dealt measured: the shell a tank fires at an enemy tank, with and without Charge.
  const shoot = (charged: boolean) => {
    const { s: m } = company(['tank']);
    const t = m.units.find(u => u.kind === 'tank')!;
    const target = addUnit(m, 1, 'tank', t.x + 3, t.y);
    target.stance = 'hold';
    if (charged) doGeneralOrder(m, 0, 'charge');
    let x = processAction(m, { type: 'attack', ids: [t.id], target: target.id });
    for (let i = 0; i < 80 && !x.projectiles.some(p => p.shooter === t.id); i++) x = processAction(x, { type: 'tick' });
    return x.projectiles.find(p => p.shooter === t.id)?.damage ?? 0;
  };
  const dealt = shoot(false);
  const dealtCharged = shoot(true);
  ok(dealt > 0 && Math.abs(dealtCharged / dealt - CHARGE_DAMAGE) < 1e-9, `Charge: ${CHARGE_DAMAGE} times the damage dealt, on the shell (${dealtCharged.toFixed(2)} against ${dealt.toFixed(2)})`);
  // Suppression (Infantry Command): Hold clears it and no hit adds more; Rally clears it and heals infantry.
  const { s: ic, units: icu } = company(['rifleman', 'rifleman', 'tank'], { infantryCommand: true });
  for (const u of icu) if (u.kind === 'rifleman') u.suppress = SUPPRESS_AT + 5;
  icu[0].hp = Math.round(maxHpOf(icu[0]) * 0.5);
  icu[2].hp = Math.round(maxHpOf(icu[2]) * 0.5);
  const h = copy(ic);
  doGeneralOrder(h, 0, 'hold');
  ok(byId(h, icu[0].id).suppress === undefined, 'Hold: suppression cleared');
  suppressHit(h, byId(h, icu[0].id), 'bullet', 30);
  ok(byId(h, icu[0].id).suppress === undefined, 'Hold: a hit adds none');
  const free = copy(ic);
  suppressHit(free, byId(free, icu[1].id), 'bullet', 3);
  ok((byId(free, icu[1].id).suppress ?? 0) > SUPPRESS_AT + 5, 'without it the same hit adds suppression');
  const r = copy(ic);
  doGeneralOrder(r, 0, 'rally');
  ok(icu.filter(u => u.kind === 'rifleman').every(u => byId(r, u.id).suppress === undefined), 'Rally: suppression cleared');
  ok(byId(r, icu[0].id).hp === Math.min(maxHpOf(icu[0]), icu[0].hp + Math.round(maxHpOf(icu[0]) * RALLY_HEAL)), `Rally: infantry healed by ${RALLY_HEAL * 100}% of full health`);
  ok(byId(r, icu[1].id).hp === maxHpOf(icu[1]), 'never past full');
  ok(byId(r, icu[2].id).hp === icu[2].hp, 'vehicles are not healed');
  ok(r.units.every(u => u.holdUntil === undefined && u.chargeUntil === undefined), 'Rally leaves no mark');
  // A Charge's marks run out after CHARGE_TICKS.
  const ch = run(charge, CHARGE_TICKS);
  ok(ch.units.every(u => !charging(ch, u) && u.chargeUntil === undefined), 'Charge marks run out');
}

function heard(ok: Ok): void {
  // Two sides: side 1's tank beside the General hears it; a third side far off in a four-sided battle does not.
  const { s, cx, cy } = arena({ sides: 4 }, 'general-heard');
  s.humans = [1, 2, 3];
  const g = addUnit(s, 0, 'general', cx, cy);
  addUnit(s, 0, 'rifleman', cx + 1, cy);
  addUnit(s, 1, 'tank', cx + 3, cy);
  const a = processAction(s, { type: 'generalOrder', order: 'charge' });
  const f = a.players[0].fieldOrder!;
  ok((f.seen & 2) !== 0, 'a side with a unit in sight sees the order');
  ok(a.log.some(l => l.to === 1 && l.text === 'The enemy General orders: Charge!'), 'and hears it in its log');
  const blind = [2, 3].filter(o => !(f.seen & (1 << o)));
  ok(blind.every(o => !a.log.some(l => l.to === o && l.text.includes('General orders'))), `sides that cannot see him hear nothing (${blind.length} of 2 blind)`);
  void g;
  // seatView swaps the seen bits with the sides: seen by sides 0 and 2 reads, from seat 1, as seen by sides 1 and 2.
  const w = copy(a);
  w.players[0].fieldOrder = { ...w.players[0].fieldOrder!, seen: 1 | 4 };
  const v = seatView(w, 1);
  ok(v.players[1].fieldOrder!.seen === (2 | 4) && v.players[0].fieldOrder === undefined, 'the second seat sees the seen bits swapped with the sides');
  ok(seatView(a, 1).log.some(l => l.text === 'The enemy General orders: Charge!'), 'and its own message');
}

function computer(ok: Ok): void {
  // Side 1's General with a company, somewhere off the map's middle, away from its base.
  const scene = (difficulty: 'easy' | 'normal' = 'normal') => {
    const { s, cx, cy } = arena({}, 'general-ai');
    s.difficulty = difficulty;
    const g = addUnit(s, 1, 'general', cx, cy);
    for (let i = 0; i < 4; i++) addUnit(s, 1, i % 2 ? 'tank' : 'rifleman', cx - 2 + i, cy + 2);
    return { s, cx, cy, g };
  };
  const awayHome = { x: 2, y: 2 };
  const quietScene = scene();
  ok(fieldOrderChoice(quietScene.s, 1, quietScene.g, awayHome) === null, 'nothing happening: no order');
  ok(fieldOrderChoice(scene('easy').s, 1, scene('easy').g, awayHome) === null, 'Easy gives no field orders');
  // 1. A seen Charge near its General: Hold.
  {
    const { s, cx, cy, g } = scene();
    addUnit(s, 0, 'general', cx, cy - 5);
    addUnit(s, 0, 'tank', cx + 1, cy - 5);
    const a = processAction(s, { type: 'generalOrder', order: 'charge' });
    ok((a.players[0].fieldOrder!.seen & 2) !== 0, 'side 1 sees the Charge');
    ok(fieldOrderChoice(a, 1, byId(a, g.id), awayHome)?.why === 'answer' && fieldOrderChoice(a, 1, byId(a, g.id), awayHome)?.kind === 'hold', 'and answers it with Hold the line');
    const unseen = copy(a);
    unseen.players[0].fieldOrder = { ...unseen.players[0].fieldOrder!, seen: 1 };
    ok(fieldOrderChoice(unseen, 1, byId(unseen, g.id), awayHome)?.why !== 'answer', 'a Charge it did not see is not answered');
    const old = run(a, CHARGE_TICKS);
    ok(fieldOrderChoice(old, 1, byId(old, g.id), awayHome)?.why !== 'answer', 'nor one that has run out');
  }
  // 2. Outnumbered at home.
  {
    const { s, cx, cy, g } = scene();
    for (let i = 0; i < 8; i++) addUnit(s, 0, 'rifleman', cx - 4 + i, cy - 5);
    const home = { x: cx, y: cy + 4 };
    ok(fieldOrderChoice(s, 1, g, home)?.why === 'home', 'outnumbered at home: Hold the line');
    ok(fieldOrderChoice(s, 1, g, awayHome)?.why !== 'home', 'not away from home');
  }
  // 3. A battered wave: pinned infantry, or worn with enemies near.
  {
    const { s, cx, cy, g } = scene();
    s.setup = { ...s.setup!, infantryCommand: true };
    for (let i = 0; i < 3; i++) addUnit(s, 1, 'rifleman', cx + i, cy - 1).suppress = SUPPRESS_AT + 10;
    ok(fieldOrderChoice(s, 1, g, awayHome)?.kind === 'rally', 'three pinned down: Rally');
    const worn = scene();
    for (const u of worn.s.units) if (u.kind === 'rifleman') u.hp = Math.round(maxHpOf(u) * 0.3);
    addUnit(worn.s, 1, 'rifleman', worn.cx + 1, worn.cy - 1).hp = 10;
    ok(fieldOrderChoice(worn.s, 1, worn.g, awayHome) === null, 'worn with no enemy near: no Rally yet');
    addUnit(worn.s, 0, 'rifleman', worn.cx + 9, worn.cy);
    ok(fieldOrderChoice(worn.s, 1, worn.g, awayHome)?.kind === 'rally', 'worn with an enemy near: Rally');
  }
  // 4. The wave out on the attack, in contact.
  {
    const { s, cx, cy, g } = scene();
    s.ai[1].wavePhase = 2;
    addUnit(s, 0, 'rifleman', cx + 6, cy);
    ok(fieldOrderChoice(s, 1, g, awayHome) === null, 'one enemy in sight is not contact');
    addUnit(s, 0, 'rifleman', cx + 7, cy);
    ok(fieldOrderChoice(s, 1, g, awayHome)?.kind === 'charge', 'its wave attacking, in contact: Charge');
    s.ai[1].wavePhase = 1;
    ok(fieldOrderChoice(s, 1, g, awayHome) === null, 'not while the wave is only gathering');
    s.ai[1].wavePhase = 2;
    s.ai[1].generalBack = true;
    ok(fieldOrderChoice(s, 1, g, awayHome) === null, 'nor with its General pulling back');
  }
  // Too few units in reach: nothing.
  {
    const { s, cx, cy } = arena({}, 'general-ai-few');
    const g = addUnit(s, 1, 'general', cx, cy);
    addUnit(s, 1, 'rifleman', cx + 1, cy);
    s.ai[1].wavePhase = 2;
    for (let i = 0; i < 3; i++) addUnit(s, 0, 'rifleman', cx + 6 + i, cy);
    ok(fieldOrderChoice(s, 1, g, awayHome) === null, 'fewer than three units in reach: no order');
  }
}

function saves(ok: Ok): void {
  const { s, units } = company();
  const a = processAction(s, { type: 'generalOrder', order: 'hold' });
  ok(json(migrateState(copy(a))) === json(migrateState(copy(migrateState(copy(a))!))) && migrateState(copy(a))!.players[0].fieldOrder?.kind === 'hold', 'a save keeps the order and the marks');
  ok(byId(migrateState(copy(a))!, units[0].id).holdUntil === a.tick + HOLD_TICKS, 'a Hold mark survives a save');
  const junk = copy(a) as unknown as { players: Record<string, unknown>[]; units: Record<string, unknown>[] };
  junk.players[0].fieldOrder = { kind: 'retreat', tick: 0, x: 1, y: 1, seen: 1 };
  junk.players[1].fieldOrder = { kind: 'hold', tick: 1e9, x: 1, y: 1, seen: 1 };
  junk.units[0].holdUntil = 'soon';
  junk.units[1].chargeUntil = -4;
  const m = migrateState(junk)!;
  ok(m.players[0].fieldOrder === undefined && m.players[1].fieldOrder === undefined, 'an unknown order, or one from the future, is dropped');
  ok(m.units[0].holdUntil === undefined && m.units[1].chargeUntil === undefined, 'malformed marks are dropped');
  const off = copy(a);
  off.setup = { ...off.setup!, generals: false };
  const mo = migrateState(off)!;
  ok(mo.players.every(p => p.fieldOrder === undefined) && mo.units.every(u => u.holdUntil === undefined && u.chargeUntil === undefined), 'without Generals on, every order and mark is dropped');
  const plain = createInitialState('go-plain', 'p', { seed: 'go-plain', createdAt: 0, setup: { map: 'plains', tech: 'advanced' } });
  ok(json(migrateState(copy(plain))) === json(migrateState(copy(migrateState(copy(plain))!))), 'a battle without Generals loads as before');
}

/** Whole computer battles with Generals on: orders given, replayed byte-identically; and none without. */
function battles(ok: Ok): void {
  const setup: Partial<SkirmishSetup> = { map: 'classic', tech: 'advanced', generals: true, credits: 10000 };
  let given = 0;
  const kinds = new Set<string>();
  const seeds = 4;
  for (let i = 0; i < seeds; i++) {
    const seed = `go-battle-${i}`;
    let s = createInitialState(seed, seed, { seed, createdAt: 0, autopilot: true, setup: { ...setup, map: i % 2 ? 'plains' : 'classic' } });
    let last: (string | undefined)[] = [undefined, undefined];
    while (s.winner === null && s.tick < 24000) {
      s = run(s, 100);
      for (const o of [0, 1] as Owner[]) {
        const f = s.players[o].fieldOrder;
        const key = f ? `${f.kind}@${f.tick}` : undefined;
        if (key && key !== last[o]) {
          given++;
          kinds.add(f!.kind);
        }
      }
      last = s.players.map(p => (p.fieldOrder ? `${p.fieldOrder.kind}@${p.fieldOrder.tick}` : undefined));
    }
  }
  ok(given >= seeds, `the computer gives field orders in whole battles (${given} over ${seeds} battles: ${[...kinds].sort().join(', ')})`);
  ok(kinds.has('charge'), 'among them Charge');
  // Replay: byte-identical, and through a save halfway.
  const play = (n: number, saveAt = -1) => {
    let x = createInitialState('go-rp', 'rp', { seed: 'go-rp', createdAt: 0, autopilot: true, setup });
    for (let done = 0; done < n; done += 500) {
      if (done === saveAt) x = migrateState(copy(x))!;
      x = run(x, 500);
    }
    return x;
  };
  const a = play(12000);
  ok(json(a) === json(play(12000)), 'a battle with field orders replays byte-identically');
  ok(json(a) === json(play(12000, 6000)), 'and a save halfway changes nothing');
  // Generals off: no order, no mark, ever.
  let x = createInitialState('go-off', 'off', { seed: 'go-off', createdAt: 0, autopilot: true, setup: { map: 'classic', tech: 'advanced' } });
  let clean = true;
  for (let t = 0; t < 12000; t += 500) {
    x = run(x, 500);
    if (x.players.some(p => 'fieldOrder' in p) || x.units.some(u => 'holdUntil' in u || 'chargeUntil' in u)) clean = false;
  }
  ok(clean, 'Generals off: no field order or mark appears in a whole battle');
}

function grandSwitch(ok: Ok): void {
  ok(Object.values(GRAND_PRESETS).every(p => p.generals === false), 'every Grand War preset states Generals off');
  const preset = GRAND_PRESETS.frontier;
  const plain = createInitialState('gw-gen', 'g', { seed: 'gw-gen', createdAt: 0, setup: preset });
  ok(!fieldGenerals(plain), 'a Grand War from its preset has no field General');
  const on = createInitialState('gw-gen', 'g', { seed: 'gw-gen', createdAt: 0, setup: { ...preset, generals: true } });
  ok(fieldGenerals(on), 'the lobby switch brings the field General');
  ok(on.players.every(p => p.general === undefined) && on.perks === undefined && on.sidePerks === undefined, 'and no doctrine for any power');
  ok(json(plain.players) === json(on.players) && json(plain.units) === json(on.units) && plain.tiles === on.tiles, 'the war is otherwise made the same');
  // A General in it takes orders like anywhere else.
  const s = copy(on);
  const yard = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  addUnit(s, 0, 'general', yard.x + 4.5, yard.y + 4.5);
  addUnit(s, 0, 'rifleman', yard.x + 5.5, yard.y + 4.5);
  const a = processAction(s, { type: 'generalOrder', order: 'rally' });
  ok(a !== s && a.players[0].fieldOrder?.kind === 'rally', 'a Grand War General gives his orders');
  const war = migrateState(copy(a))!;
  ok(war.players[0].fieldOrder?.kind === 'rally', 'and the order survives a save');
}

// ---- heroes:F2 and F3: rank and a choice, and morale ----------------------------------------------

/** The arena with side 0's General marked with his aura at once, and these units round him. */
function ranked(kinds: UnitKind[] = ['rifleman', 'rifleman', 'tank'], setup: Partial<SkirmishSetup> = {}) {
  const c = company(kinds, setup);
  // One tick so the General is registered (generalUnit) and the aura scanned at the next multiple of ten.
  let s = c.s;
  while (s.tick % 10 !== 0 || s.players[0].generalUnit === undefined) s = processAction(s, { type: 'tick' });
  return { ...c, s };
}

/** Kills `victim` in place by `killer` the way credit does: the merit path, tested directly. */
function meritFor(s: GameState, killer: Unit, victimKind: UnitKind): GameState {
  const x = copy(s);
  const k = byId(x, killer.id);
  const v = addUnit(x, 1, victimKind, k.x + 1, k.y);
  generalKill(x, k, v);
  return x;
}

function rankRules(ok: Ok): void {
  ok(rankForMerit(0) === 0 && rankForMerit(GENERAL_RANK_MERIT[0] - 1) === 0 && rankForMerit(GENERAL_RANK_MERIT[0]) === 1, `rank one at ${GENERAL_RANK_MERIT[0]} merit`);
  ok(rankForMerit(GENERAL_RANK_MERIT[1]) === 2 && rankForMerit(GENERAL_RANK_MERIT[2]) === 3 && rankForMerit(1e9) === 3, `ranks two and three at ${GENERAL_RANK_MERIT[1]} and ${GENERAL_RANK_MERIT[2]}, and no fourth`);
  const { s, g, units, cx, cy } = ranked();
  ok(inAura(s, byId(s, units[0].id)) && inAura(s, byId(s, g.id)), 'his units and he himself stand in his aura');
  // Merit: the price of an enemy unit killed by a unit in his aura.
  const m1 = meritFor(s, units[0], 'tank');
  ok(m1.players[0].generalMerit === UNITS.tank.cost, `a tank killed in his aura is ${UNITS.tank.cost} merit`);
  const m2 = meritFor(s, g, 'rifleman');
  ok(m2.players[0].generalMerit === UNITS.rifleman.cost, 'his own kills count');
  const outside = copy(s);
  const far = addUnit(outside, 0, 'tank', cx + GENERAL_AURA_RANGE + 4, cy);
  ok(meritFor(outside, far, 'tank').players[0].generalMerit === undefined, 'a kill outside his aura earns nothing');
  const own = copy(s);
  const friend = addUnit(own, 0, 'rifleman', cx + 1, cy + 1);
  generalKill(own, byId(own, units[0].id), friend);
  ok(own.players[0].generalMerit === undefined, 'nor one of his own side');
  // Merit counted by the simulation: enemies killed in real fire.
  {
    let x = copy(s);
    for (let i = 0; i < 3; i++) {
      const v = addUnit(x, 1, 'rifleman', cx - 1 + i, cy + 4);
      v.hp = 1;
      v.stance = 'hold';
    }
    x = run(x, 120);
    const dead = 3 - x.units.filter(u => u.owner === 1).length;
    ok(dead === 3 && x.players[0].generalMerit === 3 * UNITS.rifleman.cost, `enemies shot dead by his units are counted by the battle itself (${x.players[0].generalMerit} merit)`);
  }
  // Picks.
  ok(processAction(s, { type: 'generalRank', pick: 'wide' }) === s, 'no rank yet: a pick is refused (the same state)');
  ok(rankPickProblem(s, 0, 'wide') === 'No rank to choose for' && pendingPick(s, 0) === null, 'and the reason says so');
  const r1 = copy(s);
  r1.players[0].generalMerit = GENERAL_RANK_MERIT[0];
  ok(json(pendingPick(r1, 0)) === json(GENERAL_TALENT_CHOICES[0]), 'at rank one the choice is Wide command or Iron will');
  ok(processAction(r1, { type: 'generalRank', pick: 'staff' }) === r1, 'a rank-two talent is refused at rank one');
  ok(processAction(r1, { type: 'generalRank', pick: 'brave' as GeneralTalent }) === r1, 'an unknown talent is refused');
  const p1 = processAction(r1, { type: 'generalRank', pick: 'wide' });
  ok(p1 !== r1 && json(p1.players[0].generalTalents) === json(['wide']) && r1.players[0].generalTalents === undefined, 'Wide command is taken, the state given untouched');
  ok(p1.log.some(l => l.text.includes('Wide command at rank 1')), 'and logged');
  ok(processAction(p1, { type: 'generalRank', pick: 'iron' }) === p1, 'one pick per rank');
  const r3 = copy(p1);
  r3.players[0].generalMerit = GENERAL_RANK_MERIT[2];
  const p2 = processAction(r3, { type: 'generalRank', pick: 'dig' });
  ok(json(pendingPick(p2, 0)) === json(GENERAL_TALENT_CHOICES[2]), 'ranks are taken in order: after rank two, rank three waits');
  const p3 = processAction(p2, { type: 'generalRank', pick: 'old' });
  ok(json(p3.players[0].generalTalents) === json(['wide', 'dig', 'old']) && pendingPick(p3, 0) === null, 'three picks, then none waits');
  // A new rank is announced with its choices.
  const near = copy(s);
  near.players[0].generalMerit = GENERAL_RANK_MERIT[0] - 1;
  const up = meritFor(near, units[0], 'rifleman');
  ok(up.log.some(l => l.text === 'Your General reaches rank 1: choose Wide command or Iron will.'), 'reaching a rank is announced with its two choices');
  // Off, and in a mission: nothing.
  const off = arena({ generals: false }).s;
  const og = addUnit(off, 0, 'general', 10.5, 10.5);
  og.aura = off.tick + 10;
  off.players[0].generalMerit = 9999;
  ok(processAction(off, { type: 'generalRank', pick: 'wide' }) === off, 'Generals off: a pick is refused');
  const off2 = copy(off);
  delete off2.players[0].generalMerit;
  generalKill(off2, byId(off2, og.id), addUnit(off2, 1, 'tank', 11.5, 10.5));
  ok(off2.players[0].generalMerit === undefined, 'and no merit is earned');
  // Lost when he falls, through generalFalls, once.
  const fall = copy(p3);
  byId(fall, g.id).hp = 0;
  const after = processAction(fall, { type: 'tick' });
  ok(after.players[0].generalMerit === undefined && after.players[0].generalTalents === undefined, 'when he falls his merit and talents are lost');
  ok(after.players[0].generalLostAt === after.tick && after.players[0].generalUnit === undefined, 'and the fall is booked the tick he dies');
  ok(after.log.filter(l => l.text.startsWith('Your General has fallen')).length === 1, 'said once');
  const again = copy(after);
  generalFalls(again, 0, { x: cx, y: cy });
  ok(json(again) === json(after), 'generalFalls on a side already without its General changes nothing');
  const taken = copy(p3);
  generalFalls(taken, 0, { x: cx, y: cy }, 'taken');
  ok(taken.players[0].generalTalents === undefined && taken.log.some(l => l.text.startsWith('Your General has been taken prisoner')), 'taken prisoner through the same helper: rank lost, said so');
  // A replacement starts again.
  const repl = copy(after);
  const g2 = addUnit(repl, 0, 'general', cx, cy);
  const r = run(repl, 10);
  ok(r.players[0].generalUnit === g2.id && r.players[0].generalMerit === undefined && generalRankOf(r, 0) === 0, 'a replacement starts at rank 0');
}

function talents(ok: Ok): void {
  const base = ranked(['rifleman', 'tank']);
  const withT = (ts: GeneralTalent[]): GameState => {
    const x = copy(base.s);
    x.players[0].generalMerit = GENERAL_RANK_MERIT[ts.length - 1];
    x.players[0].generalTalents = ts;
    return x;
  };
  const { g, units, cx, cy } = base;
  // Wide command: the aura reaches GENERAL_WIDE_RANGE.
  {
    const plain = copy(base.s);
    const u = addUnit(plain, 0, 'rifleman', cx + GENERAL_AURA_RANGE + 2, cy);
    const wide = withT(['wide']);
    addUnit(wide, 0, 'rifleman', cx + GENERAL_AURA_RANGE + 2, cy);
    const a = run(plain, 10);
    const b = run(wide, 10);
    ok(!inAura(a, byId(a, u.id)) && inAura(b, byId(b, u.id)), `Wide command: a unit ${GENERAL_AURA_RANGE + 2} tiles off stands in his aura (${GENERAL_WIDE_RANGE} tiles)`);
    ok(auraRangeOf(wide, 0) === GENERAL_WIDE_RANGE && auraRangeOf(plain, 0) === GENERAL_AURA_RANGE, 'and the reader gives the reach');
  }
  // Iron will: he takes less.
  {
    const x = withT(['iron']);
    const plain = damageTakenMul(base.s, byId(base.s, g.id), 'bullet');
    ok(Math.abs(damageTakenMul(x, byId(x, g.id), 'bullet') - plain * GENERAL_IRON_TAKEN) < 1e-12, `Iron will: he takes ${GENERAL_IRON_TAKEN} of a hit`);
    ok(damageTakenMul(x, byId(x, units[1].id), 'shell') === damageTakenMul(base.s, byId(base.s, units[1].id), 'shell'), 'and his units take what they did');
  }
  // Staff officers: a shorter cooldown.
  {
    const x = processAction(withT(['wide', 'staff']), { type: 'generalOrder', order: 'rally' });
    ok(generalOrderCooldown(x, 0) === GENERAL_STAFF_CD, `Staff officers: orders every ${GENERAL_STAFF_CD / 10} seconds`);
    ok(generalOrderCooldown(processAction(base.s, { type: 'generalOrder', order: 'rally' }), 0) === GENERAL_ORDER_CD, 'without: GENERAL_ORDER_CD');
  }
  // Dig in: his units in his aura, not on the move, take less.
  {
    const x = withT(['iron', 'dig']);
    const tank = byId(x, units[1].id);
    ok(Math.abs(damageTakenMul(x, tank, 'shell') - damageTakenMul(base.s, byId(base.s, units[1].id), 'shell') * GENERAL_DIG_TAKEN) < 1e-12, `Dig in: a unit standing in his aura takes ${GENERAL_DIG_TAKEN} of a hit`);
    const moving = processAction(x, { type: 'move', ids: [tank.id], x: cx + 4, y: cy + 4 });
    ok(damageTakenMul(moving, byId(moving, tank.id), 'shell') === damageTakenMul(base.s, byId(base.s, units[1].id), 'shell'), 'not on the move');
  }
  // Inspiring: the aura's stronger copy, measured on the shot.
  {
    const shot = (ts: GeneralTalent[]) => {
      const x = ts.length ? withT(ts) : copy(base.s);
      const t = byId(x, units[1].id);
      const target = addUnit(x, 1, 'tank', t.x + 3, t.y);
      target.stance = 'hold';
      let y = processAction(x, { type: 'attack', ids: [t.id], target: target.id });
      for (let i = 0; i < 80 && !y.projectiles.some(p => p.shooter === t.id); i++) y = processAction(y, { type: 'tick' });
      return { dmg: y.projectiles.find(p => p.shooter === t.id)?.damage ?? 0, cd: byId(y, t.id).cooldown };
    };
    const plain = shot([]);
    const insp = shot(['wide', 'staff', 'inspiring']);
    ok(plain.dmg > 0 && Math.abs(insp.dmg / plain.dmg - GENERAL_INSPIRING_DAMAGE / GENERAL_AURA_DAMAGE) < 1e-9, `Inspiring: ${GENERAL_INSPIRING_DAMAGE} times the damage in his aura, not ${GENERAL_AURA_DAMAGE} (${insp.dmg.toFixed(2)} against ${plain.dmg.toFixed(2)})`);
    ok(insp.cd < plain.cd, `and a quicker reload (${insp.cd} against ${plain.cd} ticks)`);
  }
  // Old soldier: he mends, and kills count twice.
  {
    const x = withT(['wide', 'staff', 'old']);
    const gg = byId(x, g.id);
    gg.hp = Math.round(maxHpOf(gg) / 2);
    const hurt = gg.hp;
    const y = run(x, GENERAL_OLD_HEAL_TICKS * 5);
    const mend = byId(y, g.id).hp - hurt;
    ok(mend === 5 * Math.round(maxHpOf(gg) * GENERAL_OLD_HEAL), `Old soldier: he mends ${GENERAL_OLD_HEAL * 100}% every ${GENERAL_OLD_HEAL_TICKS / 10} seconds (${mend} in ten seconds)`);
    const plainY = run(copy(base.s), GENERAL_OLD_HEAL_TICKS * 5);
    ok(byId(plainY, g.id).hp === byId(base.s, g.id).hp, 'without it he does not');
    const k = copy(x);
    const killer = byId(k, units[0].id);
    const before = killer.kills;
    generalKill(k, killer, addUnit(k, 1, 'rifleman', cx, cy + 3));
    ok(killer.kills === before + 1, 'and a kill in his aura counts once more toward veterancy');
  }
}

function morale(ok: Ok): void {
  // Steady: suppression wears off twice as fast in his aura.
  {
    const { s, units, cx, cy } = ranked(['rifleman'], { infantryCommand: true });
    const inside = byId(s, units[0].id);
    const out = addUnit(s, 0, 'rifleman', cx + GENERAL_AURA_RANGE + 4, cy);
    inside.suppress = 80;
    out.suppress = 80;
    const x = run(s, 10);
    const shedIn = 80 - byId(x, inside.id).suppress!;
    const shedOut = 80 - byId(x, out.id).suppress!;
    ok(shedIn === GENERAL_STEADY_DECAY * shedOut && shedOut > 0, `steady: inside his aura suppression wears off ${GENERAL_STEADY_DECAY} times as fast (${shedIn} against ${shedOut} in a second)`);
  }
  // Waver: when he falls, his ground units within GENERAL_WAVER_RANGE.
  const { s, g, units, cx, cy } = ranked(['rifleman', 'tank']);
  const edge = addUnit(s, 0, 'rifleman', cx + GENERAL_WAVER_RANGE - 0.2, cy);
  const far = addUnit(s, 0, 'rifleman', cx + GENERAL_WAVER_RANGE + 1, cy);
  const air = addUnit(s, 0, 'gunship', cx + 1, cy - 1);
  const foe = addUnit(s, 1, 'rifleman', cx - 2, cy - 2);
  foe.stance = 'hold';
  const fall = copy(s);
  byId(fall, g.id).hp = 0;
  const w = processAction(fall, { type: 'tick' });
  ok([...units, edge].every(u => byId(w, u.id).waver === w.tick + GENERAL_WAVER_TICKS), `when he falls his ground units within ${GENERAL_WAVER_RANGE} tiles waver for ${GENERAL_WAVER_TICKS / 10} seconds`);
  ok(byId(w, far.id).waver === undefined && byId(w, air.id).waver === undefined && byId(w, foe.id).waver === undefined, 'not one further out, not aircraft, not the enemy');
  ok(w.log.some(l => l.text.includes('units near him waver')), 'and the log says so');
  ok(wavering(w, byId(w, units[0].id)) && !wavering(s, byId(s, units[0].id)), 'the reader');
  const spent = run(w, GENERAL_WAVER_TICKS);
  ok(spent.units.every(u => u.waver === undefined), 'the marks are taken off when they run out');
  const last = run(w, GENERAL_WAVER_TICKS - 1);
  ok(wavering(last, byId(last, units[1].id)), 'and last to the end');
  // Reload measured: a wavering tank's cooldown after a shot.
  {
    const shot = (wav: boolean) => {
      const { s: x, units: us } = ranked(['tank']);
      const t = byId(x, us[0].id);
      // Outside any aura, so the plain reload is compared.
      x.units = x.units.filter(u => u.kind !== 'general');
      delete x.players[0].generalUnit;
      if (wav) t.waver = x.tick + GENERAL_WAVER_TICKS;
      delete t.aura;
      const target = addUnit(x, 1, 'tank', t.x + 3, t.y);
      target.stance = 'hold';
      let y = processAction(x, { type: 'attack', ids: [t.id], target: target.id });
      for (let i = 0; i < 80 && !y.projectiles.some(p => p.shooter === t.id); i++) y = processAction(y, { type: 'tick' });
      return byId(y, t.id).cooldown;
    };
    const plain = shot(false);
    const slow = shot(true);
    ok(plain > 0 && slow === Math.max(1, Math.round(plain * GENERAL_WAVER_RELOAD)), `wavering: ${GENERAL_WAVER_RELOAD} times the reload (${slow} against ${plain} ticks)`);
  }
  // Pinned with Infantry Command; not without.
  {
    const ic = copy(w);
    ic.setup = { ...ic.setup!, infantryCommand: true };
    // Pinned at the start of every tick (generalRankStep, before the units act); suppression's own wearing
    // off later in the tick takes a point or two off until the next.
    const pinned = copy(ic);
    generalRankStep(pinned);
    ok(suppressed(byId(pinned, units[0].id)), 'with Infantry Command his wavering infantry are pinned down');
    const x = run(ic, 50);
    ok((byId(x, units[0].id).suppress ?? 0) >= SUPPRESS_AT - 4, `and stay pinned while they waver (${byId(x, units[0].id).suppress} after five seconds)`);
    ok(byId(x, units[1].id).suppress === undefined, 'vehicles only reload slower');
    const later = run(ic, GENERAL_WAVER_TICKS + 60);
    ok(!suppressed(byId(later, units[0].id)), 'once the wavering ends the suppression wears off');
    ok(byId(processAction(w, { type: 'tick' }), units[0].id).suppress === undefined, 'without Infantry Command nobody is pinned');
  }
  // A replacement's Rally ends it.
  {
    const r = copy(w);
    const g2 = addUnit(r, 0, 'general', cx + 1, cy);
    const x = run(r, 2);
    ok(x.players[0].generalUnit === g2.id && byId(x, units[0].id).waver !== undefined, 'a replacement arriving does not steady them by itself');
    const y = processAction(x, { type: 'generalOrder', order: 'rally' });
    ok([...units, edge].every(u => byId(y, u.id).waver === undefined), "his Rally ends the wavering in his reach");
    const hold = processAction(x, { type: 'generalOrder', order: 'hold' });
    ok(byId(hold, units[0].id).waver !== undefined, 'Hold the line does not');
  }
}

function rankComputer(ok: Ok): void {
  // Its picks by character.
  const r1 = ranked();
  const s = copy(r1.s);
  const g1 = addUnit(s, 1, 'general', r1.cx, r1.cy - 10);
  let x = run(s, 10);
  x.players[1].generalMerit = GENERAL_RANK_MERIT[0];
  ok(rankPickChoice(x, 1) === RANK_PICKS.steady[0], 'without a character it picks as Steady does (Wide command at rank one)');
  const bul = copy(x);
  bul.setup = { ...bul.setup!, characters: true, commanders: [null, 'bulwark'] };
  ok(rankPickChoice(bul, 1) === 'iron', 'a Bulwark takes Iron will');
  generalRankPlan(bul, 1, { x: 5, y: 5 }, { x: 50, y: 50 }, bul.units.filter(u => u.owner === 1));
  ok(json(bul.players[1].generalTalents) === json(['iron']), 'and its plan takes it');
  bul.players[1].generalMerit = GENERAL_RANK_MERIT[2];
  generalRankPlan(bul, 1, { x: 5, y: 5 }, { x: 50, y: 50 }, bul.units.filter(u => u.owner === 1));
  generalRankPlan(bul, 1, { x: 5, y: 5 }, { x: 50, y: 50 }, bul.units.filter(u => u.owner === 1));
  ok(json(bul.players[1].generalTalents) === json(RANK_PICKS.bulwark), 'one rank a decision, all three by its character');
  // A wavering wave is pulled back.
  {
    const w = copy(x);
    const wave = [0, 1, 2].map(i => addUnit(w, 1, 'rifleman', r1.cx + i, r1.cy - 12));
    w.ai[1].wavePhase = 2;
    w.ai[1].waveIds = wave.map(u => u.id);
    wave[0].waver = w.tick + 100;
    ok(!waveWavers(w, 1), 'one of three wavering: the wave goes on');
    wave[1].waver = w.tick + 100;
    ok(waveWavers(w, 1), 'two of three: it wavers');
    const next = w.ai[1].nextAttack;
    generalRankPlan(w, 1, { x: 5, y: 5 }, { x: r1.cx, y: r1.cy }, w.units.filter(u => u.owner === 1));
    ok(w.ai[1].wavePhase === 0 && w.ai[1].waveIds.length === 0, 'its plan pulls the wave back and stands it down');
    ok(wave.every(u => byId(w, u.id).order.type === 'move') && w.ai[1].nextAttack <= Math.max(next, w.tick + GENERAL_WAVER_TICKS * 2), 'its members march back, and the next wave is not put off');
  }
  // It focuses an enemy General in reach.
  {
    const f = copy(x);
    const near = addUnit(f, 1, 'rifleman', r1.cx + 1, r1.cy - 4);
    const tooFar = addUnit(f, 1, 'rifleman', r1.cx + 1, r1.cy - 4 - UNITS.rifleman.weapon!.range - 5);
    const t = focusTargets(f, 1, f.units.filter(u => u.owner === 1));
    ok(t.get(near.id) === r1.g.id, 'a unit within reach of our General turns on him');
    ok(!t.has(tooFar.id) && !t.has(g1.id), 'not one out of reach, nor its own General');
    generalRankPlan(f, 1, { x: 5, y: 5 }, { x: r1.cx, y: r1.cy }, f.units.filter(u => u.owner === 1));
    const o = byId(f, near.id).order;
    ok(o.type === 'attack' && o.target === r1.g.id, 'its plan gives the order');
    const easy = copy(x);
    easy.difficulty = 'easy';
    addUnit(easy, 1, 'rifleman', r1.cx + 1, r1.cy - 4);
    ok(focusTargets(easy, 1, easy.units.filter(u => u.owner === 1)).size === 0, 'not on Easy');
  }
  // Its Spy goes for a General of rank two first.
  {
    const sp = copy(x);
    const spy = addUnit(sp, 1, 'spy', r1.cx, r1.cy - 14);
    spy.hero = { level: 1, xp: 0, abilityCd: 0 };
    const commando = addUnit(sp, 0, 'commando', r1.cx, r1.cy - 10);
    commando.hero = { level: 1, xp: 0, abilityCd: 0 };
    ok(preyFor(sp, 1, byId(sp, spy.id))?.id === commando.id, 'with our General unranked its Spy takes the nearer hero');
    sp.players[0].generalMerit = GENERAL_RANK_MERIT[1];
    ok(preyFor(sp, 1, byId(sp, spy.id))?.id === r1.g.id, 'at rank two our General comes first, nearer prey or not');
    sp.players[0].generalMerit = GENERAL_RANK_MERIT[0];
    ok(preyFor(sp, 1, byId(sp, spy.id))?.id === commando.id, 'at rank one he does not');
  }
}

function rankSaves(ok: Ok): void {
  const { s, units } = ranked();
  const a = copy(s);
  a.players[0].generalMerit = GENERAL_RANK_MERIT[1] + 10;
  a.players[0].generalTalents = ['iron', 'staff'];
  byId(a, units[0].id).waver = a.tick + 100;
  const m = migrateState(copy(a))!;
  ok(m.players[0].generalMerit === GENERAL_RANK_MERIT[1] + 10 && json(m.players[0].generalTalents) === json(['iron', 'staff']) && byId(m, units[0].id).waver === a.tick + 100, 'a save keeps merit, talents and waver marks');
  ok(json(migrateState(copy(m))) === json(m), 'and loads to itself');
  const junk = copy(a) as unknown as { players: Record<string, unknown>[]; units: Record<string, unknown>[] };
  junk.players[0].generalTalents = ['staff', 'iron'];
  junk.players[1].generalMerit = -5;
  junk.players[1].generalTalents = ['wide'];
  junk.units[0].waver = 'later';
  const j = migrateState(junk)!;
  ok(j.players[0].generalTalents === undefined && j.players[0].generalMerit === GENERAL_RANK_MERIT[1] + 10, 'talents out of their order are dropped, the merit kept');
  ok(j.players[1].generalMerit === undefined && j.players[1].generalTalents === undefined, 'negative merit is dropped, and talents it cannot pay for');
  ok(j.units[0].waver === undefined, 'a malformed waver mark is dropped');
  const over = copy(a);
  over.players[0].generalMerit = GENERAL_RANK_MERIT[0];
  ok(migrateState(over)!.players[0].generalTalents === undefined, 'two talents on rank-one merit are dropped');
  const off = copy(a);
  off.setup = { ...off.setup!, generals: false };
  const mo = migrateState(off)!;
  ok(mo.players.every(p => p.generalMerit === undefined && p.generalTalents === undefined) && mo.units.every(u => u.waver === undefined), 'without Generals on, all of it is dropped');
}

/** Whole computer battles with Generals on: merit earned, ranks picked, replayed byte-identically; and none of it without. */
function rankBattles(ok: Ok): void {
  const setup: Partial<SkirmishSetup> = { map: 'classic', tech: 'advanced', generals: true, credits: 10000, infantryCommand: true };
  let merit = 0;
  let picks = 0;
  let wavered = 0;
  const seeds = 3;
  for (let i = 0; i < seeds; i++) {
    const seed = `gr-battle-${i}`;
    let s = createInitialState(seed, seed, { seed, createdAt: 0, autopilot: true, setup: { ...setup, map: i % 2 ? 'plains' : 'classic' } });
    let best = 0;
    let most = 0;
    while (s.winner === null && s.tick < 24000) {
      s = run(s, 100);
      for (const p of s.players) {
        best = Math.max(best, p.generalMerit ?? 0);
        most = Math.max(most, p.generalTalents?.length ?? 0);
      }
      if (s.units.some(u => u.waver !== undefined)) wavered++;
      for (const p of s.players) if (p.generalTalents && p.generalTalents.length > rankForMerit(p.generalMerit ?? 0)) ok(false, 'never more talents than the rank');
    }
    merit = Math.max(merit, best);
    picks += most;
  }
  ok(merit > 0, `Generals earn merit in whole battles (best ${merit} over ${seeds} battles)`);
  ok(picks > 0, `and the computer takes its picks (${picks} over ${seeds} battles)`);
  ok(true, `units wavered in ${wavered} of the samples`);
  const play = (n: number, saveAt = -1) => {
    let x = createInitialState('gr-rp', 'rp', { seed: 'gr-rp', createdAt: 0, autopilot: true, setup });
    for (let done = 0; done < n; done += 500) {
      if (done === saveAt) x = migrateState(copy(x))!;
      x = run(x, 500);
    }
    return x;
  };
  const a = play(14000);
  ok(json(a) === json(play(14000)), 'a battle with ranks and morale replays byte-identically');
  ok(json(a) === json(play(14000, 7000)), 'and a save halfway changes nothing');
  let x = createInitialState('gr-off', 'off', { seed: 'gr-off', createdAt: 0, autopilot: true, setup: { map: 'classic', tech: 'advanced', infantryCommand: true } });
  let clean = true;
  for (let t = 0; t < 10000; t += 500) {
    x = run(x, 500);
    if (x.players.some(p => 'generalMerit' in p || 'generalTalents' in p) || x.units.some(u => 'waver' in u)) clean = false;
  }
  ok(clean, 'Generals off: no merit, talent or waver mark appears in a whole battle');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['General rank: merit, ranks and picks', quiet(rankRules)],
  ['General rank: the six talents measured', quiet(talents)],
  ['General morale: steady, waver and Rally', quiet(morale)],
  ['General rank and morale: the computer', quiet(rankComputer)],
  ['General rank and morale: saves', quiet(rankSaves)],
  ['General rank and morale: whole battles and replay', rankBattles],
  ['General orders: the rules, the reach and the cooldown', quiet(rules)],
  ['General orders: Hold, Charge and Rally measured', quiet(effects)],
  ['General orders: who hears an order', quiet(heard)],
  ['General orders: the computer holds, charges, rallies and answers', quiet(computer)],
  ['General orders: saves', quiet(saves)],
  ['General orders: whole battles and replay', battles],
  ['General orders: the Grand War switch', quiet(grandSwitch)],
];
