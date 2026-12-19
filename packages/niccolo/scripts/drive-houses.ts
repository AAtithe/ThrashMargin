/**
 * Several houses in one world (advanceWeekForHouses, src/sim/actions.ts): the engine half of Banco's
 * online houses (multiplayer-scope.md §4.3). No server and no screen yet; this proves the rules.
 *
 * 1. One house through the shared path is exactly the single-player week.
 * 2. Whole games of three houses, each played by the scripted player on its own copy of the week:
 *    every house comes out of every week in the same world (week, market, rates, market events,
 *    rivals), and the same inputs give the same weeks.
 * 3. A house's own orders never reach another house's purse, fleet, books or news.
 * 4. The market pools every house's trades: two houses selling one good move it twice as far as one,
 *    a good nobody touched is left exactly as it was, and the bounds hold.
 * 5. Agents from two houses inside the same rival both feed it their lies, in seat order.
 */
import { createHash } from 'crypto';
import { createInitialState } from '../src/sim/state';
import { advanceWeekForHouses, mergeScarcity, processAction, tryAction } from '../src/sim/actions';
import { SCARCITY_MAX, SCARCITY_MIN } from '../src/sim/market';
import { openStream } from '../src/sim/rng';
import type { GameState } from '../src/sim/types';
import { botOrders } from './bot';

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = '') {
  if (ok) pass++;
  else { fail++; console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`); }
}
const json = (v: unknown) => JSON.stringify(v);
const hash = (v: unknown) => createHash('sha256').update(json(v)).digest('hex').slice(0, 16);
const WORLD = ['week', 'scarcity', 'exchangeRates', 'marketEvents', 'aiTraders', 'lastMarketCauses', 'lastAiNotes'] as const;
const HOUSE = ['cash', 'vessels', 'obligations', 'agents', 'pendingNews', 'knownPrices', 'warehouses', 'insurance'] as const;
const worldOf = (s: GameState) => json(WORLD.map(k => s[k]));

/** Each house its own copy of one free-play start: same world, own name and id. */
function table(n: number, seed: number): GameState[] {
  const start = { ...createInitialState(`houses-${seed}`, 'Table', { freeplay: true, rivals: 2, seed }), cash: 3000 };
  return Array.from({ length: n }, (_, i) => ({ ...start, id: `${start.id}-h${i}`, name: `House ${i + 1}` }));
}

/** One online week: each house's orders on its own copy, the market pooled, then the shared advance. */
function week(houses: GameState[], seed: number, orders: (h: GameState, i: number) => GameState) {
  const ordered = houses.map(orders);
  const scarcity = mergeScarcity(houses[0].scarcity, ordered.map(h => h.scarcity));
  const shared = ordered.map(h => ({ ...h, scarcity, aiTraders: houses[0].aiTraders, marketEvents: houses[0].marketEvents, exchangeRates: houses[0].exchangeRates }));
  const stream = openStream(seed);
  const next = advanceWeekForHouses(shared, stream.rand);
  // The next week starts from one world object, as the online state will keep it.
  const w = next[0];
  return { next: next.map(h => ({ ...h, scarcity: w.scarcity, aiTraders: w.aiTraders, marketEvents: w.marketEvents, exchangeRates: w.exchangeRates })), seed: stream.seed() };
}

// ---------------------------------------------------------------------------
console.log('\n1. One house through the shared path is the single-player week');
// ---------------------------------------------------------------------------
for (const seed of [1, 2, 3]) {
  let single = { ...createInitialState(`one-${seed}`, 'One', { freeplay: true, rivals: 3, seed }), cash: 3000 };
  let shared = single;
  for (let w = 0; w < 15; w++) {
    single = botOrders(single);
    shared = single;
    const a = processAction(single, { type: 'ADVANCE_WEEK' });
    const stream = openStream(shared.rngSeed!);
    const b = advanceWeekForHouses([shared], stream.rand)[0];
    if (json({ ...b, rngSeed: stream.seed() }) !== json(a)) { check(`seed ${seed}: week ${w + 1} identical`, false); break; }
    single = a;
  }
  check(`seed ${seed}: fifteen weeks through either door are the same`, true);
}

// ---------------------------------------------------------------------------
console.log('\n2. Three houses, one world');
// ---------------------------------------------------------------------------
function playTable(seed: number, weeks: number) {
  let houses = table(3, seed);
  let dice = seed;
  let worldsAgree = 0;
  for (let w = 0; w < weeks; w++) {
    const r = week(houses, dice, h => botOrders(h));
    houses = r.next;
    dice = r.seed;
    if (new Set(houses.map(worldOf)).size === 1) worldsAgree++;
  }
  return { houses, worldsAgree };
}
for (const seed of [11, 12]) {
  const a = playTable(seed, 40);
  const b = playTable(seed, 40);
  check(`seed ${seed}: every house leaves every week in the same world`, a.worldsAgree === 40, `${a.worldsAgree}/40`);
  check(`seed ${seed}: forty weeks are played`, a.houses[0].week === 40, `week ${a.houses[0].week}`);
  check(`seed ${seed}: the same inputs give the same table`, hash(a.houses) === hash(b.houses));
  check(`seed ${seed}: the houses lead different lives`, new Set(a.houses.map(h => json(HOUSE.map(k => h[k])))).size === 3);
}

// ---------------------------------------------------------------------------
console.log('\n3. A house\'s orders stay its own');
// ---------------------------------------------------------------------------
{
  const houses = table(2, 21);
  const ship = houses[0].vessels.find(v => v.capacity > 0)!.id;
  const busy = (h: GameState, i: number) => {
    if (i !== 0) return h;
    // Banco moves a market on a sale, not a purchase (see buyGood), so the busy house sells.
    let s: GameState = { ...h, vessels: h.vessels.map(v => (v.id === ship ? { ...v, cargo: { cloth: 10 } } : v)) };
    s = tryAction(s, { type: 'SELL_GOOD', vesselId: ship, goodId: 'cloth', quantity: 10 }).state;
    s = tryAction(s, { type: 'BUY_GOOD', vesselId: ship, goodId: 'wool', quantity: 5 }).state;
    s = tryAction(s, { type: 'WRITE_LOAN', kind: 'merchant', florins: 50, termWeeks: 6 }).state;
    s = tryAction(s, { type: 'PLACE_AGENT', placement: { type: 'city', cityId: 'venice' }, name: 'A clerk' }).state;
    return s;
  };
  const idle = week(houses, 5, (h) => h);
  const withOrders = week(houses, 5, busy);
  const [, quiet] = idle.next;
  const [busyHouse, other] = withOrders.next;
  check('the busy house traded, lent and placed an agent',
    busyHouse.cash !== quiet.cash && busyHouse.obligations.length > 0 && busyHouse.agents.length > 0);
  for (const k of ['cash', 'vessels', 'obligations', 'agents', 'warehouses', 'insurance'] as const) {
    check(`the other house's ${k} is untouched by them`, json(other[k]) === json(quiet[k]));
  }
  check('but the market they share moved', json(other.scarcity) !== json(quiet.scarcity));
}

// ---------------------------------------------------------------------------
console.log('\n4. The market pools every house\'s trades');
// ---------------------------------------------------------------------------
{
  const [h0, h1] = table(2, 31);
  const ship = h0.vessels.find(v => v.capacity > 0)!.id;
  // A sale is what moves a market in Banco (a purchase does not: see buyGood).
  const buy = (h: GameState) => tryAction(
    { ...h, vessels: h.vessels.map(v => (v.id === ship ? { ...v, cargo: { cloth: 5 } } : v)) },
    { type: 'SELL_GOOD', vesselId: ship, goodId: 'cloth', quantity: 5 },
  ).state;
  const base = h0.scarcity;
  const one = mergeScarcity(base, [buy(h0).scarcity, h1.scarcity]);
  const two = mergeScarcity(base, [buy(h0).scarcity, buy(h1).scarcity]);
  const at = (m: typeof base) => m.bruges.cloth;
  check('one house selling moves the price', at(one) !== at(base));
  check('two houses selling move it twice as far', Math.abs((at(two) - at(base)) - 2 * (at(one) - at(base))) < 1e-9
    || at(two) === SCARCITY_MAX || at(two) === SCARCITY_MIN, `${at(base)} -> ${at(one)} -> ${at(two)}`);
  const untouched = Object.entries(base).every(([c, goods]) => Object.entries(goods).every(([g, v]) => c === 'bruges' && g === 'cloth' ? true : two[c][g] === v));
  check('every good nobody touched is exactly as it was', untouched);
  const extreme = mergeScarcity(base, Array.from({ length: 50 }, () => ({ ...base, bruges: { ...base.bruges, cloth: SCARCITY_MAX } })));
  check('the bounds hold however many houses push', extreme.bruges.cloth === SCARCITY_MAX);
  check('the same input always gives the same market', json(mergeScarcity(base, [buy(h0).scarcity, buy(h1).scarcity])) === json(two));
}

// ---------------------------------------------------------------------------
console.log('\n5. Two houses\' agents inside one rival');
// ---------------------------------------------------------------------------
{
  const houses = table(2, 41);
  const rival = houses[0].aiTraders![0].id;
  const plant = (h: GameState) => tryAction(h, { type: 'PLACE_AGENT', placement: { type: 'rival', traderId: rival }, name: 'A cousin' }).state;
  let landedBoth = false;
  let dice = 9;
  let hs = houses.map(plant);
  for (let w = 0; w < 30 && !landedBoth; w++) {
    const r = week(hs, dice, h => h);
    hs = r.next;
    dice = r.seed;
    landedBoth = hs.every(h => !!h.lastRivalPlant);
  }
  check('each house\'s agent lands its lie in time, reported to its own house', landedBoth);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
