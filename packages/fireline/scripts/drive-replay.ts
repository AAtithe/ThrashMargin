/**
 * Battle replays (2026-12-10; src/sim/replay.ts). A scripted player gives real orders through
 * processAction (structures queued and placed, troops trained, moves and attacks), the log keeps them,
 * and starting again from the log gives the same battle state for state, at every checkpoint and at
 * the end. Also: refused orders and ticks are not kept, the caps, what never records, a save mid-way,
 * and survival with orders. Inside `npm run drive` (scripts/drive.ts).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { canPlace, canQueue } from '../src/sim/commands';
import { next, seedFromString } from '../src/sim/rng';
import { DEFAULT_SETUP, type BuildingKind, type SkirmishSetup, type UnitKind } from '../src/sim/rules';
import { createInitialState, migrateState, readyStructure } from '../src/sim/state';
import { REPLAY_MAX_ORDERS, canReplay, mayRecord, recordOrder, replayStart, replayStep, type ReplayCursor } from '../src/sim/replay';
import type { GameAction, GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

/** The battle without its log: what the replay must reproduce. */
const body = (s: GameState): string => {
  const { replay: _r, ...rest } = s;
  return createHash('sha256').update(JSON.stringify(rest)).digest('hex').slice(0, 16);
};

const BUILD: BuildingKind[] = ['power', 'refinery', 'barracks', 'factory', 'power', 'turret', 'power', 'refinery'];
const TRAIN: [ 'infantry' | 'vehicle', UnitKind][] = [['infantry', 'rifleman'], ['infantry', 'rocketeer'], ['vehicle', 'tank'], ['vehicle', 'buggy']];

/** A scripted player's orders for this tick: pure in (state, its own seed). */
function playerOrders(s: GameState, r: number): { orders: GameAction[]; r: number } {
  const out: GameAction[] = [];
  const roll = () => {
    const n = next(r);
    r = n.seed;
    return n.value;
  };
  const p = s.players[0];
  const built = s.buildings.filter(b => b.owner === 0).length;
  if (!p.queues.building.length) {
    const want = [0, 1, 2, 3, 4, 5, 6, 7].map(i => BUILD[(built + i) % BUILD.length]).find(k => canQueue(s, 0, 'building', k));
    if (want) out.push({ type: 'queue', category: 'building', kind: want });
  }
  const ready = readyStructure(s, 0) ? { kind: readyStructure(s, 0)! } : null;
  if (ready) {
    const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq');
    if (hq)
      for (let d = 3; d < 12; d++) {
        const x = hq.x + Math.round((roll() - 0.5) * 2 * d);
        const y = hq.y + Math.round((roll() - 0.5) * 2 * d);
        if (canPlace(s, 0, ready.kind as BuildingKind, x, y)) {
          out.push({ type: 'place', kind: ready.kind as BuildingKind, x, y });
          break;
        }
      }
  }
  const [cat, kind] = TRAIN[Math.floor(roll() * TRAIN.length)];
  if (canQueue(s, 0, cat, kind)) out.push({ type: 'queue', category: cat, kind });
  const army = s.units.filter(u => u.owner === 0 && u.kind !== 'hauler' && u.order.type === 'idle');
  if (army.length >= 4 && roll() < 0.5) {
    const foe = s.buildings.find(b => b.owner !== 0);
    if (foe && roll() < 0.4) out.push({ type: 'attack', ids: army.map(u => u.id), target: foe.id });
    else out.push({ type: 'move', ids: army.map(u => u.id), x: Math.floor(roll() * s.mapW), y: Math.floor(roll() * s.mapH), attackMove: true });
  }
  // Now and then an order that is refused: never kept.
  if (roll() < 0.1) out.push({ type: 'sell', id: 999999 });
  return { orders: out, r };
}

/** Plays a recorded battle: the scripted player every 60 ticks; checkpoints every 1200. */
function play(seed: string, setup: Partial<SkirmishSetup>, cap: number, saveAt?: number): { s: GameState; checks: Map<number, string> } {
  let s = createInitialState(seed, seed, { seed, createdAt: 1700000000000, setup, difficulty: 'normal', record: true });
  let r = seedFromString(`player:${seed}`);
  const checks = new Map<number, string>();
  while (s.winner === null && s.tick < cap) {
    if (s.tick % 60 === 0) {
      const o = playerOrders(s, r);
      r = o.r;
      for (const a of o.orders) s = processAction(s, a);
    }
    s = processAction(s, { type: 'tick', n: 20 });
    if (s.tick % 1200 === 0) checks.set(s.tick, body(s));
    if (saveAt !== undefined && s.tick === saveAt) s = migrateState(JSON.parse(JSON.stringify(s)))!;
  }
  return { s, checks };
}

/** Rebuilds a battle from its log alone, tick by tick, checking every checkpoint on the way. */
function replay(s: GameState, checks: Map<number, string>, ok: Ok, label: string): GameState {
  const log = s.replay!;
  const st = replayStart(log);
  let c: ReplayCursor = { s: createInitialState(st.id, st.name, st.opts), i: 0 };
  let bad = 0;
  while (c.s.tick < s.tick && c.s.winner === null) {
    c = replayStep(log, c, processAction);
    const want = checks.get(c.s.tick);
    if (want !== undefined && want !== body(c.s)) bad++;
  }
  ok(bad === 0, `${label}: every checkpoint matches (${checks.size} checkpoints, ${bad} off)`);
  ok(c.i === log.orders.length, `${label}: every order given (${c.i} of ${log.orders.length})`);
  return c.s;
}

function battles(ok: Ok): void {
  const cases: [string, Partial<SkirmishSetup>][] = [
    ['rp-1', { ...DEFAULT_SETUP }],
    ['rp-2', { ...DEFAULT_SETUP, map: 'river', tech: 'standard' }],
    ['rp-3', { ...DEFAULT_SETUP, sides: 3 }],
    ['rp-4', { ...DEFAULT_SETUP, survival: true, sides: 2, events: false }],
  ];
  for (const [seed, setup] of cases) {
    const a = play(seed, setup, 9000);
    const log = a.s.replay;
    ok(log && canReplay(a.s), `${seed}: recorded and replayable`);
    ok(log!.orders.length >= 10, `${seed}: ${log!.orders.length} orders kept`);
    const kinds = new Set(log!.orders.map(([, o]) => o.type));
    ok(kinds.has('place') && kinds.has('queue'), `${seed}: placements and queues among them (${[...kinds].join(', ')})`);
    ok(log!.orders.every(([t, o]) => o.type !== 'tick' && Number.isInteger(t)), `${seed}: no ticks kept`);
    ok(!log!.orders.some(([, o]) => o.type === 'sell'), `${seed}: refused orders not kept`);
    ok(log!.orders.every((o, i) => i === 0 || o[0] >= log!.orders[i - 1][0]), `${seed}: orders in tick order`);
    const b = replay(a.s, a.checks, ok, seed);
    ok(body(a.s) === body(b), `${seed}: the replay ends on the same battle (${(a.s.tick / 600).toFixed(1)} minutes)`);
    const c = play(seed, setup, 9000, 3000);
    ok(JSON.stringify(c.s.replay) === JSON.stringify(a.s.replay) && body(c.s) === body(a.s), `${seed}: a save mid-way keeps the log`);
  }
}

function rules(ok: Ok): void {
  const plain = createInitialState('rp-off', 'rp-off', { seed: 'rp-off', createdAt: 0, setup: { ...DEFAULT_SETUP } });
  ok(plain.replay === undefined, 'no log unless asked for (the harness and older callers)');
  const on = createInitialState('rp-on', 'rp-on', { seed: 'rp-on', createdAt: 0, setup: { ...DEFAULT_SETUP }, record: true });
  ok(on.replay && on.replay.orders.length === 0, 'a new log is empty');
  const { replay: _x, ...a } = on;
  const { replay: _y, ...b } = createInitialState('rp-on', 'rp-on', { seed: 'rp-on', createdAt: 0, setup: { ...DEFAULT_SETUP } });
  ok(JSON.stringify(a) === JSON.stringify(b), 'recording changes nothing else about the battle');
  ok(createInitialState('rp-legacy', 'x', { seed: 'x', createdAt: 0, record: true }).replay === undefined, 'the original game (no setup) does not record');
  ok(!mayRecord({ ...DEFAULT_SETUP, size: 'vast' } as SkirmishSetup), 'vast maps do not record');
  ok(processAction(on, { type: 'tick', n: 5 }).replay === on.replay, 'a tick leaves the log as it was');
  ok(processAction(on, { type: 'sell', id: 999999 }) === on, 'a refused order returns the same state object');
  const q = processAction(on, { type: 'queue', category: 'building', kind: 'power' });
  ok(q.replay!.orders.length === 1 && on.replay!.orders.length === 0, 'a kept order goes on the new state only');
  // The caps.
  let s = on;
  const fill = { ...s, replay: { ...s.replay!, orders: new Array(REPLAY_MAX_ORDERS).fill([0, { type: 'stop', ids: [] }]) } } as GameState;
  const t = recordOrder(fill, { ...fill }, { type: 'queue', category: 'building', kind: 'power' });
  ok(t.replay!.full === true && t.replay!.orders.length === REPLAY_MAX_ORDERS, 'at the order cap the log is marked full and stops');
  ok(!canReplay(t), 'a full log cannot be watched');
  s = q;
  ok(canReplay(s), 'a log under the caps can');
}

function purity(ok: Ok): void {
  const src = readFileSync(new URL('../src/sim/replay.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(src), 'replay.ts: no dice and no clock');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Replays: the rules', rules],
  ['Replays: recorded battles replay exactly', battles],
  ['Replays: purity', purity],
];
