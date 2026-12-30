/**
 * The House of Niccolò online (src/sim/online.ts, multiplayer-scope.md §4.6): people in rival houses'
 * seats. Run inside `npm run drive`.
 *
 * The rule that matters: an order for a house a person plays, given through processActionFor, is the
 * same order the player gives, on that person's own view of the game; nothing of it reaches the player's
 * own records; and the computer neither thinks nor schemes for that house.
 */
import { processAction } from '../src/sim/actions';
import { houseView, LEAVE_TABLE, leaveTable, personalOf, processActionFor, swapHouses } from '../src/sim/online';
import { createInitialState } from '../src/sim/state';
import type { AiHouseId, GameAction, GameState, HouseId } from '../src/sim/types';
import { creditLimit, makeUnit, netWorth } from '../src/sim/world';
import { ledgerView } from '../src/sim/ledger';
import { alerts } from '../src/sim/alerts';
import { advanceTo, canonical, CHECK_EVERY, ORDER_DELAY, stateHash, type HouseOrder } from '../src/sim/lockstep';
import { migrateState } from '../src/sim/state';
import { botTurn } from './bot';
import { applyHouseOnline, houseWinner, idleHouseOnline, retireHouseOnline, newHouseOnline, openingHouseGame, seatHouses, type HouseOnline } from '../src/sim/onlineMatch';

type Check = (ok: unknown, what: string) => void;

const game = (seed: string, people?: AiHouseId[], mode: 'free' | 'classic' = 'free'): GameState =>
  createInitialState(`online-${seed}`, 'Claes', { seed, createdAt: 0, mode, variety: false, goal: null, ...(people ? { people } : {}) });

const advance = (s: GameState, days: number): GameState => {
  for (let d = days; d > 0; d -= 30) s = processAction(s, { type: 'ADVANCE', days: Math.min(d, 30) });
  return s;
};

/** The game without what only a peer's own copy carries, for comparing two ways to the same game. */
const bare = (s: GameState): string => JSON.stringify({ ...s, chronicle: [], ledger: null, personal: null });

function seats(check: Check): void {
  const s = game('seats', ['stpol', 'doria']);
  check(JSON.stringify(s.people) === '["stpol","doria"]' && s.personal?.stpol && s.personal?.doria, 'seats: two rival houses played by people, each with its own records');
  check(JSON.stringify(s.personal!.stpol!.favour) === JSON.stringify(s.favour) && s.personal!.stpol!.loans.length === 0, 'seats: each starts with the player\'s favour and no loans');
  check(game('seats', ['player' as AiHouseId]).people === undefined && game('seats', ['nobody' as AiHouseId]).people === undefined, 'seats: the player\'s house, or no house, is never listed');
  check(game('seats', ['stpol'], 'classic').people === undefined, 'seats: never outside free play');
  check(JSON.stringify(game('seats', ['medici', 'stpol', 'stpol']).people) === '["stpol","medici"]', 'seats: each once, in the rivals\' order');
  // Without people the game is the free game it always was.
  check(bare(advance(game('plain'), 90)) === bare(advance(game('plain', []), 90)), 'seats: an empty list is no list');
}

function computerStandsAside(check: Check): void {
  const a = advance(game('aside', ['stpol']), 180);
  const b = advance(game('aside'), 180);
  const units = (s: GameState, h: HouseId) => s.units.filter(u => u.owner === h).length;
  check(units(a, 'stpol') <= units(game('aside', ['stpol']), 'stpol'), `aside: the computer buys nothing for a house a person plays (${units(a, 'stpol')})`);
  check(units(b, 'stpol') > units(game('aside'), 'stpol') || b.houses.stpol.nextThink > game('aside').houses.stpol.nextThink, '(while the computer\'s own St Pol plans and grows)');
  check(a.houses.stpol.nextThink === game('aside', ['stpol']).houses.stpol.nextThink, 'aside: and never thinks for it');
}

/** Orders a person might give: buying and selling at home, moving and stopping their units, building. */
function candidates(s: GameState, house: HouseId): GameAction[] {
  const out: GameAction[] = [];
  const mine = s.units.filter(u => u.owner === house);
  const homes = [...new Set([
    ...s.warehouses.filter(w => w.owner === house).map(w => w.city),
    ...s.buildings.filter(b => b.owner === house).map(b => b.city),
    ...mine.map(u => u.at).filter(Boolean),
  ])] as string[];
  for (const city of homes.slice(0, 2)) {
    for (const good of ['wool', 'cloth', 'alum', 'dyes', 'silk', 'spices'] as const) {
      out.push({ type: 'BUY', unitId: null, city: city as never, good, qty: 5 }, { type: 'SELL', unitId: null, city: city as never, good, qty: 3 });
    }
    out.push({ type: 'BUILD', city: city as never, kind: 'warehouse' as never }, { type: 'BUY_UNIT', city: city as never, kind: 'mule' });
  }
  for (const u of mine.slice(0, 3)) out.push({ type: 'MOVE', unitId: u.id, to: 'genoa' as never }, { type: 'STOP', unitId: u.id }, { type: 'GUARDS', unitId: u.id, on: true });
  out.push({ type: 'BORROW', amount: 500 }, { type: 'REPAY', amount: 100 }, { type: 'ADVANCE', days: 1 });
  return out;
}

function orders(check: Check): void {
  let s = advance(game('orders', ['stpol']), 20);
  let tried = 0;
  let taken = 0;
  let wrong: string | null = null;
  for (const a of candidates(s, 'stpol')) {
    const before = s;
    const real = processActionFor(s, 'stpol', a);
    const view = houseView(s, 'stpol');
    const onView = processAction(view, a);
    tried++;
    if ((real === s) !== (onView === view)) {
      // ADVANCE is the clock's alone: refused for a person, taken on any view.
      if (a.type !== 'ADVANCE') wrong ??= `${JSON.stringify(a)} is ${real === s ? 'refused' : 'taken'} for St Pol but not on its view`;
      continue;
    }
    if (real === s) continue;
    taken++;
    const after = houseView(real, 'stpol');
    if (bare({ ...after, favour: {}, loans: [] }) !== bare({ ...onView, favour: {}, loans: [] })) wrong ??= `${JSON.stringify(a)} gives another game on St Pol's view`;
    if (JSON.stringify(real.favour) !== JSON.stringify(before.favour) || real.loans !== before.loans || real.ledger !== before.ledger) wrong ??= `${JSON.stringify(a)} touched the player's own records`;
    if (real.houses.player.cash !== before.houses.player.cash) wrong ??= `${JSON.stringify(a)} moved the player's purse`;
    s = real;
  }
  check(wrong === null && taken >= 5, `orders: ${tried} orders for St Pol (${taken} taken) give the same game as on its view, and leave the player's records alone${wrong ? `; first wrong: ${wrong}` : ''}`);
  const t = game('orders2', ['stpol']);
  check(processActionFor(t, 'doria', { type: 'BORROW', amount: 500 }) === t, 'orders: a house the computer plays takes no orders');
  check(processActionFor(t, 'stpol', { type: 'ADVANCE', days: 3 }) === t, 'orders: a person cannot move the clock');
  const lent = processActionFor(t, 'stpol', { type: 'BORROW', amount: 800 });
  check(lent.houses.stpol.debt === 800 && lent.houses.player.debt === 0 && lent.houses.stpol.cash === t.houses.stpol.cash + 800, 'orders: St Pol borrows from the Medici on its own account');
  check(creditLimit(lent, 'stpol') > 0 && creditLimit(lent, 'stpol') !== creditLimit(lent), 'orders: and has its own credit line');
}

function chronicle(check: Check): void {
  const t = game('chron', ['stpol']);
  const city = t.warehouses.find(w => w.owner === 'stpol')?.city ?? 'bruges';
  const n = processActionFor(t, 'stpol', { type: 'BUY_UNIT', city: city as never, kind: 'mule' });
  const mine = n.chronicle.filter(e => e.to === 'stpol');
  check(n !== t && mine.some(e => /is yours/.test(e.text)), `chronicle: St Pol's order tells St Pol ("${mine[0]?.text}")`);
  check(!n.chronicle.some(e => !e.to && /is yours/.test(e.text)), 'chronicle: and not the player');
  check(houseView(n, 'player').chronicle.every(e => !e.to) && houseView(n, 'stpol').chronicle.every(e => !e.to), 'chronicle: each sees only its own entries, unmarked');
  // The money rules: St Pol overdrawn goes into debt, not below nought.
  let s = { ...t, houses: { ...t.houses, stpol: { ...t.houses.stpol, cash: 5 } } };
  s = advance(s, 14);
  check(s.houses.stpol.cash >= 0 && s.houses.stpol.debt >= 0, `money: a person's house never goes below nought (${Math.round(s.houses.stpol.cash)} in hand, ${Math.round(s.houses.stpol.debt)} owed)`);
  // Ruin: far over its line for long enough, the house is broken up; the game goes on.
  let r = { ...t, houses: { ...t.houses, stpol: { ...t.houses.stpol, debt: 10_000_000 } } };
  r = advance(r, 100);
  check(r.ruined?.includes('stpol') && !r.units.some(u => u.owner === 'stpol') && !r.buildings.some(b => b.owner === 'stpol') && r.status === 'active',
    'money: a person ruined by the Medici loses their house, and the game goes on');
  check(r.chronicle.some(e => e.to === 'stpol' && /broken up/.test(e.text)) && r.chronicle.some(e => !e.to && /broken up St Pol/.test(e.text)), 'money: they are told, and so is the player');
  check(processActionFor(r, 'stpol', { type: 'BORROW', amount: 10 }) === r, 'money: a ruined house takes no orders');
  // The player's ruin (decided with the owner): online it breaks up only the player's house, and the
  // others play on; against the computer it still ends the game.
  let p = { ...t, houses: { ...t.houses, player: { ...t.houses.player, debt: 10_000_000 } } };
  p = advance(p, 100);
  check(p.status === 'active' && p.ruined?.includes('player') && !p.units.some(u => u.owner === 'player') && p.units.some(u => u.owner === 'stpol'),
    'ruin: online, the player\'s ruin breaks up only the player\'s house; St Pol plays on');
  check(processActionFor(p, 'player', { type: 'BORROW', amount: 10 }) === p && processActionFor(p, 'stpol', { type: 'BORROW', amount: 10 }) !== p,
    'ruin: the player takes no more orders; St Pol does');
  check(p.chronicle.some(e => e.to === 'stpol' && /broken up/.test(e.text)), 'ruin: St Pol is told');
  const both = advance({ ...p, houses: { ...p.houses, stpol: { ...p.houses.stpol, debt: 10_000_000 } } }, 100);
  check(both.status === 'ended' && both.endReason === 'bankrupt', 'ruin: with every person\'s house broken up, the game is over');
  let solo = game('solo');
  solo = advance({ ...solo, houses: { ...solo.houses, player: { ...solo.houses.player, debt: 10_000_000 } } }, 100);
  check(solo.status === 'ended' && solo.endReason === 'bankrupt' && !solo.ruined, 'ruin: against the computer the player\'s ruin still ends the game, as it always has');
  const o = newHouseOnline('R', 'r', ['ann', 'ben']);
  check(houseWinner({ ...p, status: 'ended', endReason: 'time' }, o) === 1, 'ruin: at the end, a ruined player\'s house cannot win; St Pol (seat 1) has');
}

function views(check: Check): void {
  const s = advance(game('views', ['stpol', 'doria']), 40);
  const back = swapHouses(swapHouses(s, 'player', 'doria'), 'player', 'doria');
  check(JSON.stringify(back) === JSON.stringify(s), 'views: swapped twice is the game again');
  const v = houseView(s, 'doria');
  check(v.houses.player.name === s.houses.doria.name && v.houses.doria.name === s.houses.player.name && v.units.filter(u => u.owner === 'player').length === s.units.filter(u => u.owner === 'doria').length,
    'views: Doria sees its own house as the player\'s, and the player\'s as a rival');
  check(JSON.stringify(v.favour) === JSON.stringify(personalOf(s, 'doria').favour) && v.ledger !== null && v.ledger.series === personalOf(s, 'doria').ledger!.series && v.ledger.series !== s.ledger.series && v.personal === undefined,
    'views: with its own favour, its own accounts book, and nobody else\'s records');
  check(JSON.stringify(v.people) === '["doria","stpol"]' || JSON.stringify(v.people?.slice().sort()) === '["doria","stpol"]', 'views: the other people (the player and St Pol) are still people on the view');
}

function loans(check: Check): void {
  // St Pol gets a bank and lends to a prince: the loan is its own, repaid to it, never the player's.
  const t = game('loans', ['stpol']);
  const city = 'bruges';
  const withBank: GameState = { ...t, buildings: [...t.buildings, { owner: 'stpol', city: city as never, kind: 'bank', level: 1, disabledUntil: 0 }], houses: { ...t.houses, stpol: { ...t.houses.stpol, cash: 5000 } } };
  const lent = processActionFor(withBank, 'stpol', { type: 'LEND', city: city as never, amount: 1000 });
  check(lent !== withBank && personalOf(lent, 'stpol').loans.length === 1 && lent.loans.length === 0 && lent.houses.stpol.cash === 4000, 'loans: St Pol lends 1,000 from its own purse, and the loan is its own');
  const due = personalOf(lent, 'stpol').loans[0].due;
  const later = advance(lent, due - lent.day + 1);
  const repaid = later.chronicle.some(e => e.to === 'stpol' && /repays your loan/.test(e.text));
  const lost = later.chronicle.some(e => e.to === 'stpol' && /cannot repay/.test(e.text));
  check(personalOf(later, 'stpol').loans.length === 0 && (repaid || lost), `loans: when it falls due St Pol is ${repaid ? 'repaid' : 'told it is lost'}`);
  check(!later.chronicle.some(e => !e.to && /(repays your loan|cannot repay)/.test(e.text)), 'loans: and the player hears nothing of it');
  check(later.houses.stpol.stats.loansRepaid === (repaid ? 1 : 0) && later.houses.player.stats.loansRepaid === 0, 'loans: the repayment is counted to St Pol');
}

function agents(check: Check): void {
  // St Pol's agent spies on Doria and sets a fire: St Pol's own relations change, never the player's.
  let s = game('agents', ['stpol']);
  s = structuredClone(s);
  const spy = makeUnit(s, 'stpol', 'agent', 'genoa' as never, 'A spy');
  spy.task = { kind: 'mission', mission: 'spy', target: 'doria', city: 'genoa' as never, daysLeft: 1 } as never;
  const playerWatched = s.houses.doria.watchedUntil;
  const playerRegard = s.houses.doria.regard;
  let after = s;
  // Spying succeeds on most days' dice; try a few seeds of the day until it does.
  for (let i = 0; i < 6 && personalOf(after, 'stpol').rel.doria!.watchedUntil <= after.day; i++) {
    const t = structuredClone(s);
    t.rngSeed = (s.rngSeed + i * 7919) >>> 0;
    after = processAction(t, { type: 'ADVANCE', days: 1 });
  }
  check(personalOf(after, 'stpol').rel.doria!.watchedUntil > after.day, 'agents: St Pol\'s spy watches Doria for St Pol');
  check(after.houses.doria.watchedUntil === playerWatched && after.houses.doria.regard === playerRegard, 'agents: and the player\'s spies and Doria\'s regard for the player are untouched');
  check(after.chronicle.some(e => e.to === 'stpol' && /bought a clerk/.test(e.text)) && !after.chronicle.some(e => !e.to && /bought a clerk/.test(e.text)), 'agents: St Pol is told, the player is not');
}

function schemes(check: Check): void {
  // Over three years, with St Pol and Doria played by people, the other rivals scheme against them too.
  const long = advance(game('schemes', ['stpol', 'doria']), 3 * 365);
  const at = (h: HouseId) => long.chronicle.filter(e => e.kind === 'rival' && e.to === h).length;
  check(at('stpol') + at('doria') > 0, `schemes: over three years the rivals scheme against the people (St Pol ${at('stpol')}, Doria ${at('doria')}, the player ${long.chronicle.filter(e => e.kind === 'rival' && !e.to).length})`);
  // One scheme forced: the Vatachino, sore with everyone, scheme today. Find a day whose dice pick St Pol.
  const base = advance(game('scheme1', ['stpol']), 200);
  let hit: GameState | null = null;
  let tried = 0;
  for (let i = 0; i < 60 && !hit; i++) {
    const t = structuredClone(base);
    t.rngSeed = (base.rngSeed + i * 104729) >>> 0;
    t.houses.vatachino.nextScheme = t.day + 1;
    t.houses.vatachino.regard = 0;
    t.personal!.stpol!.rel.vatachino = { regard: 0, watchedUntil: 0 };
    const n = processAction(t, { type: 'ADVANCE', days: 1 });
    tried++;
    if (n.chronicle.some(e => e.to === 'stpol' && e.kind === 'rival' && e.day === n.day)) hit = n;
    else continue;
    const before = t;
    check(JSON.stringify(n.favour) === JSON.stringify(before.favour) && n.houses.player.standing === before.houses.player.standing, 'schemes: a scheme against St Pol leaves the player\'s favour and standing alone');
    check(n.houses.vatachino.regard === before.houses.vatachino.regard && n.houses.vatachino.watchedUntil === before.houses.vatachino.watchedUntil, 'schemes: and the Vatachino\'s regard for the player');
    check(!n.chronicle.some(e => !e.to && e.kind === 'rival' && e.day === n.day), 'schemes: the player hears nothing of it');
    check(n.houses.vatachino.nextScheme > n.day, 'schemes: and the Vatachino wait for their next');
  }
  check(hit !== null, `schemes: within ${tried} days\' dice a scheme lands on St Pol`);
  // Without people the same seed gives the same game: no extra dice are drawn.
  check(JSON.stringify(advance(game('schemes-plain'), 400)) === JSON.stringify(advance(game('schemes-plain'), 400)), 'schemes: without people, the same seed gives the same game');
}

interface Played {
  start: GameState;
  log: HouseOrder[];
  hashes: Map<number, string>;
  saves: Map<number, string>;
  end: GameState;
  refused: number;
}

/** Peer A: the scripted player plays every person's house from its own view every ten days; one day at a time. */
function playA(seed: string, days: number, people: AiHouseId[]): Played {
  const start = game(seed, people);
  const houses: HouseId[] = ['player', ...people];
  const seq: Record<string, number> = {};
  const log: HouseOrder[] = [];
  const hashes = new Map<number, string>();
  const saves = new Map<number, string>();
  let pending: HouseOrder[] = [];
  let s = start;
  let refused = 0;
  const end = start.day + days;
  while (s.day < end && s.status === 'active') {
    if (s.day % CHECK_EVERY === 0) hashes.set(s.day, stateHash(s));
    if ((s.day - start.day) % 120 === 60) saves.set(s.day, JSON.stringify(s));
    if ((s.day - start.day) % 10 === 0)
      for (const h of houses) {
        const bl = { tried: 0, accepted: 0, orders: [] as GameAction[] };
        botTurn(houseView(s, h), bl);
        for (const action of bl.orders) {
          if (action.type === 'ADVANCE' || action.type === 'READ_CHAPTER') continue;
          const o: HouseOrder = { day: s.day + ORDER_DELAY, house: h, seq: (seq[h] = (seq[h] ?? -1) + 1), action };
          log.push(o);
          pending.push(o);
        }
      }
    const r = advanceTo(s, pending, s.day + 1);
    refused += r.report.refused;
    pending = pending.filter(o => o.day >= s.day + 1);
    s = r.state;
  }
  hashes.set(s.day, stateHash(s));
  return { start, log, hashes, saves, end: s, refused };
}

function desync(check: Check): void {
  const a = playA('lock', 360, ['stpol', 'doria']);
  const by = (h: HouseId) => a.log.filter(o => o.house === h).length;
  check(by('player') > 10 && by('stpol') > 10 && by('doria') > 10, `lockstep: all three people gave orders (player ${by('player')}, St Pol ${by('stpol')}, Doria ${by('doria')})`);
  check(a.end.units.filter(u => u.owner === 'stpol').length > game('lock', ['stpol', 'doria']).units.filter(u => u.owner === 'stpol').length || a.end.houses.stpol.stats.tradeProfit !== 0,
    'lockstep: St Pol, played by a person, traded or grew');
  // Peer B: the same orders shuffled, the days advanced in uneven stretches.
  let x = 12345;
  const rand = () => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0) / 4294967296);
  const shuffled = a.log.slice();
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  let s = a.start;
  let first = -1;
  let same = 0;
  while (s.day < a.end.day) {
    const nextCheck = (Math.floor(s.day / CHECK_EVERY) + 1) * CHECK_EVERY;
    const to = Math.min(s.day + 1 + Math.floor(rand() * 23), nextCheck, a.end.day);
    s = advanceTo(s, shuffled.filter(o => o.day >= s.day), to).state;
    const want = a.hashes.get(s.day);
    if (want === undefined) continue;
    if (want === stateHash(s)) same++;
    else if (first < 0) first = s.day;
  }
  check(first < 0 && same > 40, `lockstep: a peer fed the orders shuffled matches at every checkpoint (${same}${first >= 0 ? `, first apart on day ${first}` : ''})`);
  // Peer C joins late from a save and replays the rest.
  const [day, saved] = [...a.saves.entries()].pop()!;
  const loaded = migrateState(JSON.parse(saved)) as GameState;
  check(stateHash(loaded) === stateHash(JSON.parse(saved)), `lockstep: the game read back from a save on day ${day} hashes as it was`);
  check(stateHash(advanceTo(loaded, a.log.filter(o => o.day >= day), a.end.day).state) === a.hashes.get(a.end.day), 'lockstep: a peer joining from that save reaches the same game');
  // The hash sees orders: one fewer, another game.
  // (An order the game refused changes nothing, so try St Pol's first few until one that was taken.)
  let differs = 0;
  for (const dropped of a.log.filter(o => o.house === 'stpol').slice(0, 8))
    if (stateHash(advanceTo(a.start, a.log.filter(o => o !== dropped), a.end.day).state) !== a.hashes.get(a.end.day)) differs++;
  check(differs > 0, `lockstep: leaving out one order St Pol gave gives another game (${differs} of 8 did)`);
  // The clock is nobody's: an order to advance is refused even for the player.
  const t = game('clock', ['stpol']);
  const r = advanceTo(t, [{ day: t.day, house: 'player', seq: 0, action: { type: 'ADVANCE', days: 30 } }], t.day + 1);
  check(r.report.refused === 1 && r.state.day === t.day + 1, 'lockstep: an order to move the clock is refused, the player\'s too');
  const late = advanceTo(advance(t, 5), [{ day: t.day, house: 'player', seq: 0, action: { type: 'BORROW', amount: 100 } }], t.day + 7);
  check(late.report.late === 1, 'lockstep: an order for a day already past is late');
}

function record(check: Check): void {
  check(seatHouses(2).join() === 'player,stpol' && seatHouses(4).join() === 'player,stpol,doria,vatachino', 'record: seats play the player\'s house, then St Pol, Doria and the Vatachino');
  const o = newHouseOnline('Fortunes', 'seed-r', ['ann', 'ben', 'cleo']);
  const g = openingHouseGame(o, 'm1');
  check(JSON.stringify(g.people) === '["stpol","doria"]' && g.options.mode === 'free' && g.options.variety === true, 'record: the opening game is free play with variety, St Pol and Doria played by people');
  check(JSON.stringify(g) === JSON.stringify(openingHouseGame(JSON.parse(JSON.stringify(o)), 'm1')), 'record: the same from a copy of the record');
  // The winner: the richest of the people's houses when the game ends, or the one left.
  check(houseWinner(g, o) === null, 'record: no winner while the game runs');
  const ended = { ...g, status: 'ended' as const, endReason: 'time' as const, houses: { ...g.houses, doria: { ...g.houses.doria, cash: 9_999_999 } } };
  check(houseWinner(ended, o) === 2, 'record: at the end, the richest of the people\'s houses (Doria, seat 2) has won');
  const lastOne = { ...g, ruined: ['stpol', 'doria'] as AiHouseId[] };
  check(houseWinner(lastOne, o) === 0, 'record: the one house of a person left standing has won');
  const same = (x: unknown, what: string) => check(x === o, `record: refused: ${what}`);
  same(applyHouseOnline(o, 0, { type: 'report', winner: 3 }), 'a winner who is no seat');
  same(applyHouseOnline(o, 3, { type: 'concede' }), 'a seat the game lacks');
  let r = applyHouseOnline(o, 1, { type: 'concede' }) as HouseOnline;
  check(r.status === 'playing' && r.gone[1], 'record: with three, one leaving does not end it');
  r = applyHouseOnline(applyHouseOnline(r, 0, { type: 'report', winner: 2 }), 2, { type: 'report', winner: 2 }) as HouseOnline;
  check(r.status === 'over' && r.winner === 2, 'record: the two still in agree, and it is settled');
  const two = newHouseOnline('Two', 's', ['ann', 'ben']);
  check((applyHouseOnline(two, 0, { type: 'concede' }) as HouseOnline).winner === 1, 'record: with two, one leaving hands the other the win');
  const said0 = applyHouseOnline(two, 0, { type: 'report', winner: 0 });
  check(retireHouseOnline(said0, 0, { why: 'closed' }) === said0 && idleHouseOnline(said0).join() === '0', 'record: a seat that has said how it ended is not put out of it for being away, and nobody waits for it');
  const fled = retireHouseOnline(said0, 0, { why: 'left' }) as HouseOnline;
  check(fled.gone[0] && fled.status === 'playing' && (applyHouseOnline(fled, 1, { type: 'report', winner: 1 }) as HouseOnline).winner === 1, 'record: but whoever says that he has won and then leaves has left, and it is the other\'s own word that settles it');
  check((applyHouseOnline(applyHouseOnline(two, 0, { type: 'report', winner: 1 }), 1, { type: 'concede' }) as HouseOnline).winner === 1, 'record: and its word stands though the other then leaves');
  const split = applyHouseOnline(applyHouseOnline(two, 0, { type: 'report', winner: 0 }), 1, { type: 'report', winner: 1 }) as HouseOnline;
  check(split.status === 'disputed', 'record: reports that differ are disputed');
}

function books(check: Check): void {
  // A year of play by the scripted player for the player's house and St Pol: each keeps its own book.
  const a = playA('books', 365, ['stpol']);
  const s = a.end;
  const led = personalOf(s, 'stpol').ledger!;
  const stpolUnits = new Set(s.units.filter(u => u.owner === 'stpol').map(u => u.id));
  const playerUnits = new Set(s.units.filter(u => u.owner === 'player').map(u => u.id));
  check(Object.keys(led.lifetime).length > 0 && led.series.split(';').length >= 12, `books: St Pol's own book has its routes and a year of months (${Object.keys(led.lifetime).length} lines, ${led.series.split(';').length} points)`);
  check(!Object.keys(s.ledger.lifetime).some(k => stpolUnits.has(k)), 'books: none of St Pol\'s ships or trains is in the player\'s book');
  check(!Object.keys(led.lifetime).some(k => playerUnits.has(k)), 'books: and none of the player\'s in St Pol\'s');
  const view = ledgerView(houseView(s, 'stpol'));
  check(view.balance.worth === netWorth(s, 'stpol') && view.balance.cash === Math.round(s.houses.stpol.cash), 'books: St Pol\'s accounts page shows its own worth and purse');
  check(ledgerView(s).balance.worth === netWorth(s, 'player'), 'books: and the player\'s, the player\'s');
  // Alerts read the house's own view: St Pol, deep in debt, is warned; the player, untouched, is not.
  const broke = { ...s, houses: { ...s.houses, stpol: { ...s.houses.stpol, cash: 0, debt: creditLimit(s, 'stpol') * 2 } } };
  const mine = alerts(houseView(broke, 'stpol'));
  const theirs = alerts(houseView(broke, 'player'));
  check(mine.length > theirs.length || mine.some(x => !theirs.some(y => y.id === x.id)), `alerts: St Pol over its line is warned (${mine.map(x => x.kind).join(', ')}), the player is not told St Pol's troubles`);
}

/**
 * A save point read back from the portal comes in Postgres's key order (JSONB: shorter keys first), and the
 * rules walk object keys in about forty places: such a copy plays on differently from the game in memory.
 * Every browser therefore puts its game into one order (`canonical`) at each save point, and puts a game read
 * back into it too. Found by the three-browser drive, where a reloaded browser went out of step at once.
 */
function keyOrder(check: Check): void {
  const rec = newHouseOnline('Keys', 'key-order', ['a', 'b', 'c']);
  const houses = seatHouses(3);
  let s = openingHouseGame(rec, 'keys');
  const orders: HouseOrder[] = [];
  const seq = [0, 0, 0];
  const giveOrders = (st: GameState) => {
    const d = st.day;
    if (d % 10 !== 0) return;
    houses.forEach((h, i) => {
      const log = { tried: 0, accepted: 0, orders: [] as GameAction[] };
      botTurn(houseView(st, h), log);
      for (const a of log.orders) if (a.type !== 'ADVANCE' && a.type !== 'READ_CHAPTER') orders.push({ day: d + 1, house: h, seq: seq[i]++, action: a });
    });
  };
  const run = (st: GameState, days: number, record: boolean) => {
    const end = st.day + days;
    while (st.day < end && st.status === 'active') {
      if (record) giveOrders(st);
      const d = st.day;
      st = advanceTo(st, orders.filter(o => o.day >= d), d + 1).state;
    }
    return st;
  };
  s = run(s, 200, true);
  // Recorded orders for the next 300 days, from the game in memory.
  const ahead = run(s, 300, true);
  const jsonb = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(jsonb);
    if (v && typeof v === 'object') {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0))) o[k] = jsonb((v as Record<string, unknown>)[k]);
      return o;
    }
    return v;
  };
  const fromDb = jsonb(JSON.parse(JSON.stringify(s))) as GameState;
  check(stateHash(fromDb) === stateHash(s), 'key order: a save point in Postgres\'s key order has the same fingerprint');
  const apartDay = (a: GameState, b: GameState) => {
    for (let k = 0; k < 300; k++) {
      const d = a.day;
      a = advanceTo(a, orders.filter(o => o.day >= d), d + 1).state;
      b = advanceTo(b, orders.filter(o => o.day >= d), d + 1).state;
      if (stateHash(a) !== stateHash(b)) return a.day;
    }
    return -1;
  };
  check(apartDay(s, fromDb) >= 0, 'key order: as it comes from Postgres, it plays on differently (the hazard is real; if this stops holding, canonical may no longer be needed)');
  check(apartDay(canonical(s), canonical(fromDb)) < 0, 'key order: both put into the one order, the browser that never left and the one that opened from the save point play 300 days identically');
  check(stateHash(canonical(s)) === stateHash(s) && JSON.stringify(canonical(fromDb)) === JSON.stringify(canonical(s)), 'key order: the one order is the same game, and the same text from either copy');
  void ahead;
}

/**
 * Leaving the table for good (online.ts, leaveTable), applied as an order through lockstep so every browser
 * does it on one day: a rival house goes back to the computer, the player's takes no more orders and its
 * routes run on; neither can win; everyone is told; and it never touches a game against the computer.
 */
function leaving(check: Check): void {
  const rec = newHouseOnline('Leave', 'leave-table', ['a', 'b', 'c']);
  const houses = seatHouses(3);
  let s = openingHouseGame(rec, 'leave');
  const orders: HouseOrder[] = [];
  const seq = [0, 0, 0];
  const run = (st: GameState, days: number, by: HouseId[]) => {
    const end = st.day + days;
    while (st.day < end && st.status === 'active') {
      const d = st.day;
      if (d % 10 === 0) by.forEach(h => {
        const i = houses.indexOf(h);
        const log = { tried: 0, accepted: 0, orders: [] as GameAction[] };
        botTurn(houseView(st, h), log);
        for (const a of log.orders) if (a.type !== 'ADVANCE' && a.type !== 'READ_CHAPTER') orders.push({ day: d + 1, house: h, seq: seq[i]++, action: a });
      });
      st = advanceTo(st, orders.filter(o => o.day >= d), d + 1).state;
    }
    return st;
  };
  s = run(s, 90, houses);
  // Doria's person leaves, by an order through lockstep like any other.
  const day = s.day;
  orders.push({ day, house: 'doria', seq: seq[2]++, action: { type: LEAVE_TABLE } });
  const after = advanceTo(s, orders.filter(o => o.day >= day), day + 1).state;
  check(!after.people?.includes('doria') && JSON.stringify(after.left) === '["doria"]' && after.people?.includes('stpol'), 'leaving: Doria\'s person leaves; Doria is out of the people, on the left list, St Pol still played');
  check(after.chronicle.some(e => !e.to && /Doria of Genoa is run by the computer from today/.test(e.text)), 'leaving: everyone is told the computer runs Doria now');
  const thinkBefore = after.houses.doria.nextThink;
  const later = run(after, 40, ['player', 'stpol']);
  check(later.houses.doria.nextThink > thinkBefore && later.houses.doria.nextThink > after.day, 'leaving: the computer thinks for Doria again');
  const buy = { type: 'BORROW', amount: 100 } as GameAction;
  check(processActionFor(later, 'doria', buy) === later, 'leaving: an order for Doria from its old seat is refused (the same object)');
  check(leaveTable(later, 'doria') === later && leaveTable(later, 'medici') === later, 'leaving: leaving twice, or for a house no person plays, changes nothing');
  // Two browsers given the leave among the other orders in another arrival order reach the same game.
  const shuffled = orders.slice().reverse();
  check(stateHash(advanceTo(s, shuffled.filter(o => o.day >= day), day + 1).state) === stateHash(after), 'leaving: the same game whatever order the orders arrive in');
  // The player's person leaves: no more orders, and the house's routes run on.
  const p0 = leaveTable(later, 'player');
  check(JSON.stringify(p0.left) === '["doria","player"]' && p0.status === 'active', 'leaving: the player\'s person leaves too; the game goes on for St Pol');
  check(processActionFor(p0, 'player', buy) === p0, 'leaving: the player\'s house takes no more orders');
  // Day by day for 40 days, the player's units go exactly as they would have had the person stayed and
  // given no orders: leaving stops the orders, never the routes.
  let stay = later;
  let gone = p0;
  let same = true;
  let moves = 0;
  for (let k = 0; k < 40 && same; k++) {
    const before = JSON.stringify(gone.units.filter(u => u.owner === 'player'));
    stay = advanceTo(stay, [], stay.day + 1).state;
    gone = advanceTo(gone, [], gone.day + 1).state;
    const mine = JSON.stringify(gone.units.filter(u => u.owner === 'player'));
    if (mine !== before) moves++;
    same = mine === JSON.stringify(stay.units.filter(u => u.owner === 'player'));
  }
  const p1 = gone;
  check(same && moves > 5, `leaving: the player's units go on exactly as if the person had stayed and given no orders (${moves} days with movement in 40)`);
  // Neither can win: at the end, a left house worth the most does not win.
  const rich = structuredClone(p1);
  rich.houses.doria.cash += 1_000_000;
  rich.houses.player.cash += 900_000;
  rich.status = 'ended';
  check(houseWinner(rich, rec) === 1, 'leaving: at the end, the richest house still played by a person wins, not the richer ones whose people left');
  // Everyone out: the game is over.
  const allGone = leaveTable(p1, 'stpol');
  check(allGone.status === 'ended', 'leaving: when the last person leaves, the game is over');
  // Against the computer it does nothing at all.
  const solo = createInitialState('solo-leave', 'Claes', { seed: 'solo-leave', createdAt: 0, mode: 'free', variety: true, goal: { kind: 'richest' } });
  check(leaveTable(solo, 'player') === solo && leaveTable(solo, 'stpol') === solo, 'leaving: in a game against the computer, nothing (the same object)');
}

export const onlineSections: [string, (check: Check) => void][] = [
  ['online: people in rival seats', seats],
  ['online: the computer stands aside', computerStandsAside],
  ['online: orders through the house view', orders],
  ['online: chronicle, debt and ruin per house', chronicle],
  ['online: the house view', views],
  ['online: a person\'s loans are their own', loans],
  ['online: a person\'s agents set their own relations', agents],
  ['online: the rivals scheme against every person', schemes],
  ['online: lockstep, in step through shuffled orders and a late join', desync],
  ['online: the portal\'s record of a game', record],
  ['online: each person keeps their own accounts book and alerts', books],
  ['online: a save point read back from the portal plays on in step', keyOrder],
  ['online: a person who leaves the table', leaving],
];
