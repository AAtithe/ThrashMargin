/**
 * Online battles in lockstep (src/sim/lockstep.ts, multiplayer-scope.md §4.5): sides a person plays,
 * orders that name their side, and the desync harness. Run inside `npm run drive`.
 *
 * The desync harness is the point: one peer plays a battle between two scripted people, giving orders
 * from what it sees and stamping each ORDER_DELAY ticks ahead; a second peer receives the same orders
 * shuffled and advances in uneven stretches; a third joins late from a save of the battle and replays
 * the rest. All three must hash alike at every checkpoint. Any difference is a desync, which is a bug in
 * the simulation.
 */
import { processAction } from '../src/sim/actions';
import { CHECK_EVERY, ORDER_DELAY, advanceTo, orderOrders, stateHash, type LockOrder } from '../src/sim/lockstep';
import { canPlace, canQueue } from '../src/sim/commands';
import { stream, seedFromString } from '../src/sim/rng';
import { BUILDINGS, type BuildingKind, type Owner } from '../src/sim/rules';
import { computerSides, playedByPerson } from '../src/sim/sides';
import { countBuildings, createInitialState, exploredOf, migrateState, readyStructure } from '../src/sim/state';
import type { GameAction, GameState } from '../src/sim/types';
import { seatView } from '../src/sim/seatView';
import { BUILDINGS as ALL_BUILDINGS, UNITS as ALL_UNITS, type Category } from '../src/sim/rules';
import { categoryOf } from '../src/sim/state';
import { applyOnline, cleanChoices, finishedOnline, newOnline, onlineSetup, openingBattle, retireOnline, type FireOnline } from '../src/sim/online';

type Ok = (cond: unknown, what: string) => void;

const battle = (seed: string, humans?: Owner[], sides: 2 | 3 | 4 = 2): GameState =>
  createInitialState(`lock-${seed}`, 'Online', { createdAt: 0, seed, setup: { sides, mode: 'ffa' }, ...(humans ? { humans } : {}) });

const tick = (s: GameState, n: number): GameState => {
  for (; n > 0; n -= 600) s = processAction(s, { type: 'tick', n: Math.min(n, 600) });
  return s;
};

const PLAN: BuildingKind[] = ['power', 'refinery', 'barracks', 'power', 'factory', 'refinery', 'power'];

/** A scripted person: builds a base by PLAN, trains riflemen and tanks, and sends them at the enemy's yard. */
export function personOrders(s: GameState, side: Owner): GameAction[] {
  const out: GameAction[] = [];
  const hq = s.buildings.find(b => b.owner === side && b.kind === 'hq');
  if (!hq) return out;
  const ready = readyStructure(s, side);
  if (ready) {
    const w = BUILDINGS[ready].w;
    search: for (let r = 2; r < 14; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = hq.x + dx * (w + 1) - 0;
          const y = hq.y + dy * 2;
          if (canPlace(s, side, ready, x, y)) {
            out.push({ type: 'place', kind: ready, x, y });
            break search;
          }
        }
  } else if (s.players[side].queues.building.length === 0) {
    const have: Partial<Record<BuildingKind, number>> = {};
    for (const k of PLAN) {
      have[k] = (have[k] ?? 0) + 1;
      if (countBuildings(s, side, k) < have[k]! && canQueue(s, side, 'building', k)) {
        out.push({ type: 'queue', category: 'building', kind: k });
        break;
      }
    }
  }
  if (s.players[side].queues.infantry.length < 2 && canQueue(s, side, 'infantry', 'rifleman')) out.push({ type: 'queue', category: 'infantry', kind: 'rifleman' });
  if (s.players[side].queues.vehicle.length < 1 && canQueue(s, side, 'vehicle', 'tank')) out.push({ type: 'queue', category: 'vehicle', kind: 'tank' });
  if (s.tick >= 1200 && s.tick % 400 === 0) {
    const foe = s.buildings.find(b => b.owner !== side && b.kind === 'hq') ?? s.buildings.find(b => b.owner !== side);
    const army = s.units.filter(u => u.owner === side && u.hp > 0 && (u.kind === 'rifleman' || u.kind === 'tank')).map(u => u.id);
    if (foe && army.length) out.push({ type: 'move', ids: army, x: foe.x + 1, y: foe.y + 1, attackMove: true });
  }
  return out;
}

interface Played {
  start: GameState;
  log: LockOrder[];
  hashes: Map<number, string>;
  saves: Map<number, string>;
  end: GameState;
  refused: number;
}

/** Peer A: plays `ticks` ticks one at a time, both people giving orders every 20 ticks from what A sees. */
function playA(seed: string, ticks: number): Played {
  const start = battle(seed, [1]);
  const log: LockOrder[] = [];
  const hashes = new Map<number, string>();
  const saves = new Map<number, string>();
  const seq: number[] = [0, 0];
  let s = start;
  let refused = 0;
  let pending: LockOrder[] = [];
  while (s.tick < ticks && s.winner === null) {
    if (s.tick % CHECK_EVERY === 0) hashes.set(s.tick, stateHash(s));
    if (s.tick % 1000 === 0) saves.set(s.tick, JSON.stringify(s));
    if (s.tick % 20 === 0)
      for (const side of [0, 1] as Owner[])
        for (const action of personOrders(s, side)) {
          const o: LockOrder = { tick: s.tick + ORDER_DELAY, side, seq: seq[side]++, action };
          log.push(o);
          pending.push(o);
        }
    const r = advanceTo(s, pending, s.tick + 1);
    refused += r.report.refused;
    pending = pending.filter(o => o.tick >= s.tick + 1);
    s = r.state;
  }
  hashes.set(s.tick, stateHash(s));
  return { start, log, hashes, saves, end: s, refused };
}

/** Peer B: the same orders arriving shuffled, the battle advanced in uneven stretches; its hash at every checkpoint. */
function playB(start: GameState, log: LockOrder[], to: number, seed: string): { hashes: Map<number, string>; end: GameState; refused: number; late: number } {
  const dice = stream(seedFromString(`b-${seed}`));
  const rand = () => dice.float();
  const shuffled = log.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const hashes = new Map<number, string>();
  let s = start;
  let refused = 0;
  let late = 0;
  while (s.tick < to && s.winner === null) {
    if (s.tick % CHECK_EVERY === 0) hashes.set(s.tick, stateHash(s));
    const nextCheck = (Math.floor(s.tick / CHECK_EVERY) + 1) * CHECK_EVERY;
    const step = 1 + Math.floor(rand() * 97);
    const target = Math.min(s.tick + step, nextCheck, to);
    const r = advanceTo(s, shuffled.filter(o => o.tick >= s.tick), target);
    refused += r.report.refused;
    late += r.report.late;
    s = r.state;
  }
  hashes.set(s.tick, stateHash(s));
  return { hashes, end: s, refused, late };
}

function seats(ok: Ok): void {
  const s = battle('seats', [1]);
  ok(JSON.stringify(s.humans) === '[1]' && computerSides(s).length === 0, 'seats: side 1 is a person, and no side is the computer\'s');
  ok(playedByPerson(s, 0) && playedByPerson(s, 1), 'seats: both sides are played by people');
  ok(Array.isArray(s.exploredBy) && s.exploredBy[0] === null && typeof s.exploredBy[1] === 'string', 'seats: side 1 keeps its own explored map');
  ok(exploredOf(s, 1) !== s.explored && exploredOf(s, 1)!.includes('1') && s.explored.includes('1'), 'seats: each side has seen its own corner, and not the same ground');
  const plain = battle('seats');
  ok(plain.humans === undefined && plain.exploredBy === undefined && computerSides(plain).join() === '1', 'seats: without humans, the computer plays side 1 as always');
  ok(battle('seats', [0]).humans === undefined, 'seats: side 0 is never listed (it is always a person)');
  ok(battle('seats', [2]).humans === undefined, 'seats: a side the battle lacks is ignored');
  ok(JSON.stringify(battle('seats', [2, 1, 2], 3).humans) === '[1,2]' && computerSides(battle('seats', [2], 3)).join() === '1', 'seats: three sides, sorted and once each; the rest stay the computer\'s');
  ok(createInitialState('x', 'x', { createdAt: 0, seed: 'x', humans: [1] }).humans === undefined, 'seats: never on a battle without a setup');
  ok(createInitialState('x', 'x', { createdAt: 0, seed: 'x', setup: {}, humans: [1], autopilot: true }).humans === undefined, 'seats: never under the autopilot');
  // A rank's terms are the computer's: a person on side 1 starts with what side 0 does.
  const ranked = createInitialState('r', 'r', { createdAt: 0, seed: 'r', setup: { rank: 1 }, humans: [1] });
  const rankedPlain = createInitialState('r', 'r', { createdAt: 0, seed: 'r', setup: { rank: 1 } });
  ok(ranked.players[1].credits === ranked.players[0].credits, 'seats: a person on side 1 takes no rank\'s starting credits');
  ok(rankedPlain.players[1].credits < rankedPlain.players[0].credits, 'seats: (the computer on side 1 does, at Cadet three quarters)');
  // Saves: kept when sound, dropped whole when not.
  const back = migrateState(JSON.parse(JSON.stringify(s)))!;
  ok(JSON.stringify(back.humans) === '[1]' && back.exploredBy![1] === s.exploredBy![1], 'saves: an online battle reads back with its seats');
  for (const [what, junk] of [
    ['side 0 listed', { humans: [0] }],
    ['a side out of range', { humans: [5] }],
    ['no explored map', { exploredBy: undefined }],
    ['an explored map of the wrong size', { exploredBy: [null, '01'] }],
    ['an explored map of other characters', { exploredBy: [null, 'x'.repeat(s.mapW * s.mapH)] }],
    ['humans not a list', { humans: 'one' }],
  ] as const) {
    const m = migrateState({ ...JSON.parse(JSON.stringify(s)), ...junk })!;
    ok(m && m.humans === undefined && m.exploredBy === undefined, `saves: ${what} drops the seats, and the computer plays side 1 again`);
  }
}

function orders(ok: Ok): void {
  const s = battle('orders', [1]);
  const mine = s.units.find(u => u.owner === 1)!;
  const theirs = s.units.find(u => u.owner === 0)!;
  const moved = processAction(s, { type: 'move', ids: [mine.id], x: mine.x + 2, y: mine.y }, 1);
  ok(moved !== s && moved.units.find(u => u.id === mine.id)!.order.type === 'move', 'orders: side 1 moves its own rifleman');
  ok(processAction(s, { type: 'move', ids: [theirs.id], x: theirs.x + 2, y: theirs.y }, 1) === s, 'orders: side 1 cannot move side 0\'s');
  ok(processAction(s, { type: 'move', ids: [mine.id], x: mine.x + 2, y: mine.y }, 0) === s, 'orders: nor side 0 side 1\'s');
  ok(processAction(s, { type: 'tick', n: 5 }, 1) === s, 'orders: side 1 cannot run the clock');
  ok(processAction(s, { type: 'queue', category: 'building', kind: 'power' }, 1) !== s, 'orders: side 1 queues a building of its own');
  ok(processAction(s, { type: 'queue', category: 'building', kind: 'power' }, 2 as Owner) === s, 'orders: a side the battle lacks gives nothing');
  const plain = battle('orders');
  const theirsPlain = plain.units.find(u => u.owner === 1)!;
  ok(processAction(plain, { type: 'move', ids: [theirsPlain.id], x: theirsPlain.x + 2, y: theirsPlain.y }, 1) === plain, 'orders: in a battle against the computer nobody orders its side');
  // Standing orders work by a side's own explored map.
  ok(processAction(s, { type: 'auto', ids: [mine.id], mode: 'hunt' }, 1) !== s, 'orders: side 1 takes standing orders');
  ok(processAction(plain, { type: 'auto', ids: [theirsPlain.id], mode: 'hunt' }, 1) === plain, 'orders: the computer\'s side never does');
}

function computerStaysOut(ok: Ok): void {
  const online = tick(battle('quiet', [1]), 1500);
  const offline = tick(battle('quiet'), 1500);
  ok(online.buildings.filter(b => b.owner === 1).length === 1 && online.players[1].queues.building.length === 0, 'the computer gives no orders for a side a person plays');
  ok(offline.buildings.filter(b => b.owner === 1).length > 1, '(on the same map, it builds for its own side)');
  ok(online.exploredBy![1] !== online.explored, 'each side\'s explored map grows on its own');
}

function desync(ok: Ok, seed: string, ticks: number): void {
  const a = playA(seed, ticks);
  const kinds = new Set(a.log.map(o => o.action.type));
  ok(a.log.length > 50 && kinds.has('place') && kinds.has('move') && a.log.some(o => o.side === 1 && o.action.type === 'place'), `desync ${seed}: both people built and fought (${a.log.length} orders)`);
  const lost = (o: Owner) => a.end.players[o].stats.lost > 0;
  ok(a.end.buildings.filter(b => b.owner === 1).length > 3 && (lost(0) || lost(1) || a.end.winner !== null), `desync ${seed}: side 1 has a base, and the armies met`);
  const b = playB(a.start, a.log, a.end.tick, seed);
  let same = 0;
  let first = -1;
  for (const [t, h] of a.hashes) {
    if (b.hashes.get(t) === h) same++;
    else if (first < 0) first = t;
  }
  ok(first < 0 && same === a.hashes.size && same > 10, `desync ${seed}: a peer fed the orders shuffled and in uneven stretches matches at all ${a.hashes.size} checkpoints${first >= 0 ? ` (first apart at tick ${first})` : ''}`);
  ok(b.refused === a.refused && b.late === 0, `desync ${seed}: and refuses exactly the same orders (${a.refused})`);
  // A peer that joins late: from a save of the battle, the rest of the orders replayed.
  const at = [...a.saves.keys()].filter(t => t > 0).pop();
  if (at !== undefined) {
    const loaded = migrateState(JSON.parse(a.saves.get(at)!))!;
    ok(stateHash(loaded) === a.hashes.get(at), `desync ${seed}: the battle read back from a save at tick ${at} hashes as it did`);
    const rest = advanceTo(loaded, a.log.filter(o => o.tick >= at), a.end.tick);
    ok(stateHash(rest.state) === a.hashes.get(a.end.tick), `desync ${seed}: a peer joining at tick ${at} reaches the same battle at tick ${a.end.tick}`);
  }
  // The hash sees orders: one order fewer, and the battle is another.
  const dropped = a.log.filter(o => o.action.type === 'place')[3];
  const c = advanceTo(a.start, a.log.filter(o => o !== dropped), a.end.tick);
  ok(stateHash(c.state) !== a.hashes.get(a.end.tick), `desync ${seed}: leaving out one order gives another battle`);
}

function rules(ok: Ok): void {
  const s = battle('rules', [1]);
  const u0 = s.units.find(u => u.owner === 0)!;
  const u1 = s.units.find(u => u.owner === 1)!;
  const log: LockOrder[] = [
    { tick: 5, side: 1, seq: 1, action: { type: 'move', ids: [u1.id], x: u1.x + 3, y: u1.y } },
    { tick: 5, side: 0, seq: 0, action: { type: 'move', ids: [u0.id], x: u0.x + 3, y: u0.y } },
    { tick: 5, side: 1, seq: 0, action: { type: 'move', ids: [u1.id], x: u1.x - 3, y: u1.y } },
  ];
  ok(orderOrders(log).map(o => `${o.side}.${o.seq}`).join() === '0.0,1.0,1.1', 'lockstep: orders for a tick apply by side, then the sender\'s count');
  const r = advanceTo(s, log, 6);
  ok(r.state.tick === 6 && r.report.applied === 3 && r.state.units.find(u => u.id === u1.id)!.order.type === 'move', 'lockstep: all three apply at tick 5, the later order last');
  ok(stateHash(r.state) === stateHash(advanceTo(s, log.slice().reverse(), 6).state), 'lockstep: arrival order never matters');
  const late = advanceTo(tick(s, 10), log, 12);
  ok(late.report.late === 3 && late.report.applied === 0, 'lockstep: an order for a tick already past is late, and dropped');
  const split = advanceTo(advanceTo(s, log, 3).state, log, 6);
  ok(stateHash(split.state) === stateHash(r.state), 'lockstep: an order beyond the stretch waits for the next one');
  ok(advanceTo(s, [], 0).state === s, 'lockstep: advancing nowhere changes nothing');
  ok(stateHash(s) === stateHash(JSON.parse(JSON.stringify(s))) && stateHash(s) !== stateHash(tick(s, 1)), 'lockstep: the hash ignores how a state was built, and sees a tick');
}

function onlineRecord(ok: Ok): void {
  const c = cleanChoices({ map: 'moon', ore: 'rich', credits: 123456, sides: 4, rank: 9 });
  ok(c.map === 'random' && c.ore === 'rich' && c.credits === 20000 && !('sides' in c), 'online record: choices cleaned to map, ore and credits');
  const setup = onlineSetup({ map: 'island', ore: 'normal', credits: 5000 });
  ok(setup.sides === 2 && setup.size === 'standard' && setup.map === 'island' && !setup.rank && !setup.grand, 'online record: always two sides, standard size, no rank, no Grand War');
  const o = newOnline('Border', 'seed-1', setup, ['ann', 'ben']);
  const b = openingBattle(o, 'm1');
  ok(JSON.stringify(b) === JSON.stringify(openingBattle(JSON.parse(JSON.stringify(o)), 'm1')) && JSON.stringify(b.humans) === '[1]', 'online record: the opening battle is the same from a copy of the record');
  ok(stateHash(openingBattle(o, 'm2')) !== stateHash(b), 'online record: another match, another battle');
  const same = (x: unknown, what: string) => ok(x === o, `online record: refused: ${what}`);
  same(applyOnline(o, 0, { type: 'report', winner: 2 }), 'a winner who is no seat');
  same(applyOnline(o, 2, { type: 'concede' }), 'a seat the match lacks');
  same(applyOnline(o, 0, { type: 'shout' }), 'an unknown action');
  same(applyOnline(o, 0, null), 'nothing');
  const one = applyOnline(o, 0, { type: 'report', winner: 1 }) as FireOnline;
  ok(one.status === 'playing' && one.reports[0] === 1 && !finishedOnline(one), 'online record: one report waits for the other');
  ok(applyOnline(one, 0, { type: 'report', winner: 0 }) === one, 'online record: a report cannot be changed');
  const both = applyOnline(one, 1, { type: 'report', winner: 1 }) as FireOnline;
  ok(both.status === 'over' && both.winner === 1 && finishedOnline(both), 'online record: two reports that agree settle it');
  ok(applyOnline(both, 0, { type: 'concede' }) === both, 'online record: nothing after the end');
  const split = applyOnline(applyOnline(o, 0, { type: 'report', winner: 0 }), 1, { type: 'report', winner: 1 }) as FireOnline;
  ok(split.status === 'disputed' && split.winner === null && finishedOnline(split), 'online record: two that differ end it disputed, with no winner');
  const left = retireOnline(one, 0) as FireOnline;
  ok(left.status === 'over' && left.winner === 1 && left.gone[0], 'online record: leaving is conceding, even after reporting');
  const conceded = applyOnline(o, 1, { type: 'concede' }) as FireOnline;
  ok(conceded.winner === 0, 'online record: conceding hands the battle to the other');
}

/** The view's comparison: everything but side 0's own messages, which the view leaves out. */
const quiet = (s: GameState): string => stateHash({ ...s, log: [], alarms: {} });

/**
 * Every order a person on side 1 might give at this moment: the scripted person's, and a spread of
 * others (moves, attacks, stops, stances, every kind queued and cancelled, sells, repairs, rallies).
 */
function candidateOrders(s: GameState, side: Owner): GameAction[] {
  const out: GameAction[] = personOrders(s, side);
  const mine = s.units.filter(u => u.owner === side);
  const theirs = s.buildings.filter(b => b.owner !== side);
  const own = s.buildings.filter(b => b.owner === side);
  for (const u of mine.slice(0, 6)) {
    out.push({ type: 'move', ids: [u.id], x: u.x + 3, y: u.y - 2 }, { type: 'stop', ids: [u.id] }, { type: 'stance', ids: [u.id], stance: 'hold' });
    if (theirs[0]) out.push({ type: 'attack', ids: [u.id], target: theirs[0].id });
  }
  for (const k of [...Object.keys(ALL_BUILDINGS), ...Object.keys(ALL_UNITS)]) {
    const category = categoryOf(k as never) as Category;
    out.push({ type: 'queue', category, kind: k as never }, { type: 'cancel', category, kind: k as never });
  }
  for (const b of [...own, ...theirs].slice(0, 8)) {
    out.push({ type: 'sell', id: b.id }, { type: 'repair', id: b.id }, { type: 'rally', id: b.id, x: b.x - 2, y: b.y + 3 });
  }
  return out;
}

function views(ok: Ok): void {
  const a = playA('mirror', 1800);
  const back = seatView(seatView(a.end, 1), 1);
  ok(quiet(back) === quiet(a.end), 'seat view: swapped twice is the battle again');
  const v0 = seatView(a.end, 0);
  ok(v0.units === a.end.units && v0.log.every(e => e.to === undefined), 'seat view: side 0 sees the battle itself, without the other\'s messages');
  const told = a.end.log.filter(e => e.to === 1);
  ok(told.length > 0 && seatView(a.end, 1).log.length === told.length && seatView(a.end, 1).log.every(e => e.to === undefined),
    `seat view: side 1 hears its own messages (${told.length}, e.g. "${told[0]?.text}"), and only those`);
  // Without people on other sides, nobody is told anything new: no message carries a side.
  const offline = tick(battle('offline-log'), 1500);
  ok(offline.log.every(e => e.to === undefined), 'messages: a battle against the computer marks no message for another side');
  const v = seatView(a.end, 1);
  ok(v.players[0].credits === a.end.players[1].credits && v.explored === a.end.exploredBy![1] && v.units.filter(u => u.owner === 0).length === a.end.units.filter(u => u.owner === 1).length,
    'seat view: side 1 sees its own purse, ground and army as side 0\'s');
  // The rule that matters: an order on the view as side 0 is the same order as side 1 in the battle.
  let tried = 0;
  let legal = 0;
  let messages = 0;
  let wrong: string | null = null;
  let s = a.start;
  for (const [t] of a.hashes) {
    if (t === 0 || t % 300 !== 0) continue;
    s = advanceTo(a.start, a.log, t).state;
    const view = seatView(s, 1);
    for (const action of candidateOrders(s, 1)) {
      const real = processAction(s, action, 1);
      const onView = processAction(view, action, 0);
      tried++;
      if ((real === s) !== (onView === view)) {
        wrong ??= `tick ${t}: ${JSON.stringify(action)} is ${real === s ? 'refused' : 'taken'} in the battle but not on the view`;
        continue;
      }
      if (real === s) continue;
      legal++;
      if (quiet(seatView(real, 1)) !== quiet(onView)) wrong ??= `tick ${t}: ${JSON.stringify(action)} gives another battle on the view`;
      // And its message, if it has one, reaches side 1 in the same words as it reaches side 0 on the view.
      // A new message is a new last entry (the list is capped at 40, so its length may not grow).
      const lastOf = (x: GameState) => x.log[x.log.length - 1];
      const said = lastOf(onView) !== lastOf(view) ? lastOf(onView).text : null;
      const heard = lastOf(real) !== lastOf(s) ? lastOf(real) : null;
      if (said !== (heard && heard.to === 1 ? heard.text : null)) wrong ??= `tick ${t}: ${JSON.stringify(action)} says "${said}" on the view but "${heard?.text}" to side 1`;
      if (said) messages++;
    }
  }
  ok(wrong === null && legal > 50, `seat view: ${tried} orders (${legal} legal, ${messages} with a message) give the same battle and the same words on side 1's view as in the battle${wrong ? `; first wrong: ${wrong}` : ''}`);
}

function recon(ok: Ok): void {
  let s = tick(battle('recon', [1]), 20);
  s = { ...s, powers: [{}, { recon: 0 }] };
  const yard0 = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const at = { x: yard0.x + 1, y: yard0.y + 1 };
  const k = Math.floor(at.y) * s.mapW + Math.floor(at.x);
  ok(s.exploredBy![1]![k] === '0', 'recon: side 1 has not seen side 0\'s yard');
  const swept = processAction(s, { type: 'power', power: 'recon', x: at.x, y: at.y }, 1);
  ok(swept !== s && swept.recon?.[0]?.[4] === 1 && swept.exploredBy![1]![k] === '1', 'recon: side 1\'s sweep shows side 1 the ground, and carries its side');
  ok(swept.explored === s.explored, 'recon: and shows side 0 nothing');
  ok(swept.log.some(e => e.to === 1 && /Recon sweep/.test(e.text)) && !swept.log.some(e => e.to === undefined && /Recon sweep under way/.test(e.text)), 'recon: side 1 is told, side 0 is not');
  const v = seatView(swept, 1);
  ok(v.recon?.[0]?.length === 4 && seatView(v, 1).recon?.[0]?.[4] === 1, 'recon: on side 1\'s view the sweep is its own (no side), and swaps back');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Online: the Recon sweep per side', recon],
  ['Seat view: side 1 sees the battle as its own', views],
  ['Online record: the match the server keeps', onlineRecord],
  ['Online seats: who plays which side', seats],
  ['Online seats: orders name their side', orders],
  ['Online seats: the computer stays out', computerStaysOut],
  ['Lockstep: the order of orders', rules],
  ['Lockstep: the desync harness', ok => {
    for (const seed of ['north', 'delta', 'quarry']) desync(ok, seed, 3000);
  }],
];
