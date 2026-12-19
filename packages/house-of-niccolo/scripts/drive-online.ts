/**
 * The House of Niccolò online (src/sim/online.ts, multiplayer-scope.md §4.6): people in rival houses'
 * seats. Run inside `npm run drive`.
 *
 * The rule that matters: an order for a house a person plays, given through processActionFor, is the
 * same order the player gives, on that person's own view of the game; nothing of it reaches the player's
 * own records; and the computer neither thinks nor schemes for that house.
 */
import { processAction } from '../src/sim/actions';
import { houseView, personalOf, processActionFor, swapHouses } from '../src/sim/online';
import { createInitialState } from '../src/sim/state';
import type { AiHouseId, GameAction, GameState, HouseId } from '../src/sim/types';
import { creditLimit } from '../src/sim/world';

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
}

function views(check: Check): void {
  const s = advance(game('views', ['stpol', 'doria']), 40);
  const back = swapHouses(swapHouses(s, 'player', 'doria'), 'player', 'doria');
  check(JSON.stringify(back) === JSON.stringify(s), 'views: swapped twice is the game again');
  const v = houseView(s, 'doria');
  check(v.houses.player.name === s.houses.doria.name && v.houses.doria.name === s.houses.player.name && v.units.filter(u => u.owner === 'player').length === s.units.filter(u => u.owner === 'doria').length,
    'views: Doria sees its own house as the player\'s, and the player\'s as a rival');
  check(JSON.stringify(v.favour) === JSON.stringify(personalOf(s, 'doria').favour) && v.ledger === null && v.personal === undefined, 'views: with its own favour, no ledger, and nobody else\'s records');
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

export const onlineSections: [string, (check: Check) => void][] = [
  ['online: people in rival seats', seats],
  ['online: the computer stands aside', computerStandsAside],
  ['online: orders through the house view', orders],
  ['online: chronicle, debt and ruin per house', chronicle],
  ['online: the house view', views],
  ['online: a person\'s loans are their own', loans],
];
