/**
 * A refused order gives back the same state, unchanged, with its reason (src/sim/refusal.ts). The
 * rule every other game on the portal follows, and the second prerequisite for online play
 * (multiplayer-scope.md §4.3): a server judges a move by whether the state came back the same object.
 *
 * 1. The engine refuses only with Refusal: no plain `throw new Error` is left in src/sim/.
 * 2. Every order type, given something it must refuse, returns the very object it was given (deep
 *    frozen, so any write would throw), leaves the dice where they were, and says why.
 * 3. Values no screen would send (text for a number, fractions, negatives, ids that do not exist, an
 *    order type that does not exist) are refused the same way.
 * 4. An allowed order still plays, and a real bug (a broken state) is thrown rather than swallowed.
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { createInitialState } from '../src/sim/state';
import { processAction, tryAction } from '../src/sim/actions';
import type { GameAction, GameState } from '../src/sim/types';

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = '') {
  if (ok) pass++;
  else { fail++; console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`); }
}

function deepFreeze<T>(v: T): T {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v as object)) deepFreeze((v as Record<string, unknown>)[k]);
  }
  return v;
}

// ---------------------------------------------------------------------------
console.log('\n1. The engine refuses only with Refusal');
// ---------------------------------------------------------------------------
{
  // Run from the package folder (npm run drive does), since the bundle does not sit beside this file.
  const dir = join(process.cwd(), 'src', 'sim');
  let refusals = 0;
  for (const file of readdirSync(dir).filter(f => f.endsWith('.ts'))) {
    const code = readFileSync(join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    check(`${file}: no plain throw`, !/throw new (Error|TypeError|RangeError)\(/.test(code));
    refusals += (code.match(/throw new Refusal\(/g) ?? []).length;
  }
  check('the refusals are all there', refusals >= 104, `${refusals}`);
}

// A going concern at Bruges with one hull, nothing pending, and plenty of cash unless a case says not.
const base = (): GameState => ({ ...createInitialState('refuse', 'R', { skipPrologue: true, seed: 3 }), pendingEvents: [] });
const SHIP = base().vessels[0].id;
const sailing = (): GameState => {
  const s = base();
  return { ...s, vessels: s.vessels.map(v => (v.id === SHIP ? { ...v, destination: 'venice' } : v)) };
};
const broke = (): GameState => ({ ...base(), cash: 0 });

// ---------------------------------------------------------------------------
console.log('\n2. Every order type, refused');
// ---------------------------------------------------------------------------
const cases: [string, () => GameState, GameAction][] = [
  ['DISPATCH_VESSEL: no such ship', base, { type: 'DISPATCH_VESSEL', vesselId: 'ship_99', destinationId: 'venice' }],
  ['DISPATCH_VESSEL: already under way', sailing, { type: 'DISPATCH_VESSEL', vesselId: SHIP, destinationId: 'calais' }],
  ['DISPATCH_VESSEL: no route there', base, { type: 'DISPATCH_VESSEL', vesselId: SHIP, destinationId: 'atlantis' }],
  ['CONTINUE_PLANNED_ROUTE: none planned', base, { type: 'CONTINUE_PLANNED_ROUTE', vesselId: SHIP }],
  ['CONTINUE_PLANNED_ROUTE: no such ship', base, { type: 'CONTINUE_PLANNED_ROUTE', vesselId: 'ship_99' }],
  ['BUY_GOOD: not enough cash', broke, { type: 'BUY_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: 1 }],
  ['BUY_GOOD: under way', sailing, { type: 'BUY_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: 1 }],
  ['BUY_GOOD: no market for it', base, { type: 'BUY_GOOD', vesselId: SHIP, goodId: 'unicorn', quantity: 1 }],
  ['SELL_GOOD: not carrying it', base, { type: 'SELL_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: 5 }],
  ['INVEST_COURIER: home is instant', base, { type: 'INVEST_COURIER', cityId: 'bruges' }],
  ['INVEST_COURIER: not enough cash', broke, { type: 'INVEST_COURIER', cityId: 'venice' }],
  ['WRITE_BILL: no such city', base, { type: 'WRITE_BILL', cityId: 'atlantis', florins: 10, termWeeks: 8 }],
  ['WRITE_BILL: a term out of range', base, { type: 'WRITE_BILL', cityId: 'venice', florins: 10, termWeeks: 999 }],
  ['TAKE_DEPOSIT: no amount', base, { type: 'TAKE_DEPOSIT', florins: 0, termWeeks: 8 }],
  ['WRITE_LOAN: more than the house has', broke, { type: 'WRITE_LOAN', kind: 'merchant', florins: 50, termWeeks: 8 }],
  ['DISCOUNT_OBLIGATION: no such obligation', base, { type: 'DISCOUNT_OBLIGATION', obligationId: 'ob_none' }],
  ['ASSIGN_CHARACTER: no such character', base, { type: 'ASSIGN_CHARACTER', characterId: 'nobody', assignment: { kind: 'idle' } as never }],
  ['RESOLVE_EVENT: nothing awaiting', base, { type: 'RESOLVE_EVENT', eventId: 'no_event', choiceIndex: 0 }],
  ['USE_SECRET: no such secret', base, { type: 'USE_SECRET', secretId: 'none' }],
  ['PLACE_AGENT: no such city', base, { type: 'PLACE_AGENT', placement: { type: 'city', cityId: 'atlantis' } }],
  ['PLACE_AGENT: not enough cash', broke, { type: 'PLACE_AGENT', placement: { type: 'city', cityId: 'venice' } }],
  ['FORM_CONVOY: one ship is no convoy', base, { type: 'FORM_CONVOY', vesselIds: [SHIP] }],
  ['DISBAND_CONVOY: no convoy', base, { type: 'DISBAND_CONVOY' }],
  ['HIRE_ESCORT: no convoy', base, { type: 'HIRE_ESCORT' }],
  ['ESTABLISH_ESTATE: none offered', base, { type: 'ESTABLISH_ESTATE' }],
  ['HARVEST_ESTATE: no estate', base, { type: 'HARVEST_ESTATE' }],
  ['SHIP_ESTATE_GOODS: no estate', base, { type: 'SHIP_ESTATE_GOODS', vesselId: SHIP, quantity: 1 }],
  ['LEASE_WAREHOUSE: no such city', base, { type: 'LEASE_WAREHOUSE', cityId: 'atlantis' }],
  ['LEASE_WAREHOUSE: not enough cash', broke, { type: 'LEASE_WAREHOUSE', cityId: 'bruges' }],
  ['EXPAND_WAREHOUSE: none leased', base, { type: 'EXPAND_WAREHOUSE', cityId: 'bruges' }],
  ['STORE_GOOD: no warehouse', base, { type: 'STORE_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: 1 }],
  ['WITHDRAW_GOOD: no warehouse', base, { type: 'WITHDRAW_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: 1 }],
  ['BUY_VESSEL: no such class', base, { type: 'BUY_VESSEL', typeId: 'dromon' }],
  ['BUY_VESSEL: not enough cash', broke, { type: 'BUY_VESSEL', typeId: 'carrack' }],
  ['SELL_VESSEL: the only hull', base, { type: 'SELL_VESSEL', vesselId: SHIP }],
  ['SELL_VESSEL: no such ship', base, { type: 'SELL_VESSEL', vesselId: 'ship_99' }],
];
const covered = new Set(cases.map(c => c[2].type));
// The four that never refuse with a reason: they either act or have nothing to do.
for (const t of ['ADVANCE_WEEK', 'CANCEL_PLANNED_ROUTE', 'ACKNOWLEDGE_CHAPTER', 'DISMISS_COUNSEL', 'USE_DIVINING']) covered.add(t as GameAction['type']);
const ALL: GameAction['type'][] = [
  'ADVANCE_WEEK', 'DISPATCH_VESSEL', 'CONTINUE_PLANNED_ROUTE', 'CANCEL_PLANNED_ROUTE', 'ACKNOWLEDGE_CHAPTER', 'DISMISS_COUNSEL',
  'BUY_GOOD', 'SELL_GOOD', 'INVEST_COURIER', 'WRITE_BILL', 'TAKE_DEPOSIT', 'WRITE_LOAN', 'DISCOUNT_OBLIGATION',
  'ASSIGN_CHARACTER', 'RESOLVE_EVENT', 'USE_SECRET', 'PLACE_AGENT', 'USE_DIVINING', 'FORM_CONVOY', 'DISBAND_CONVOY',
  'HIRE_ESCORT', 'ESTABLISH_ESTATE', 'HARVEST_ESTATE', 'SHIP_ESTATE_GOODS', 'LEASE_WAREHOUSE', 'EXPAND_WAREHOUSE',
  'STORE_GOOD', 'WITHDRAW_GOOD', 'BUY_VESSEL', 'SELL_VESSEL',
];
check('every order type is covered', ALL.every(t => covered.has(t)), ALL.filter(t => !covered.has(t)).join(','));

function refused(label: string, s: GameState, a: unknown, wantReason = true) {
  const frozen = deepFreeze(s);
  let r: { state: GameState; refusal: string | null };
  try { r = tryAction(frozen, a as GameAction); }
  catch (e) { check(`${label}: refused, not thrown`, false, (e as Error).message); return; }
  check(`${label}: the same object comes back`, r.state === frozen);
  check(`${label}: processAction agrees`, processAction(frozen, a as GameAction) === frozen);
  if (wantReason) check(`${label}: and says why`, typeof r.refusal === 'string' && r.refusal.length > 3, String(r.refusal));
}
for (const [label, make, action] of cases) refused(label, make(), action);

// ---------------------------------------------------------------------------
console.log('\n3. Values no screen would send');
// ---------------------------------------------------------------------------
for (const [label, a] of [
  ['a quantity as text', { type: 'BUY_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: '5' }],
  ['a fractional quantity', { type: 'BUY_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: 1.5 }],
  ['a negative quantity', { type: 'SELL_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: -3 }],
  ['no quantity', { type: 'BUY_GOOD', vesselId: SHIP, goodId: 'cloth' }],
  ['NaN florins', { type: 'WRITE_LOAN', kind: 'merchant', florins: NaN, termWeeks: 8 }],
  ['infinite florins', { type: 'TAKE_DEPOSIT', florins: Infinity, termWeeks: 8 }],
  ['a fractional term', { type: 'WRITE_BILL', cityId: 'venice', florins: 10, termWeeks: 8.5 }],
] as [string, unknown][]) refused(label, base(), a);
// No reason is owed for an order that does not exist; it must still change nothing.
refused('an order type that does not exist', base(), { type: 'MINT_FLORINS' }, false);

// ---------------------------------------------------------------------------
console.log('\n4. Allowed orders, and real bugs');
// ---------------------------------------------------------------------------
{
  const s = deepFreeze(base());
  const r = tryAction(s, { type: 'BUY_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: 1 });
  check('an allowed order plays', r.refusal === null && r.state !== s && r.state.cash < s.cash);
  check('a week advances', tryAction(s, { type: 'ADVANCE_WEEK' }).state.week === s.week + 1);
  let thrown = false;
  try { tryAction({ ...base(), vessels: null as never }, { type: 'BUY_GOOD', vesselId: SHIP, goodId: 'cloth', quantity: 1 }); }
  catch (e) { thrown = !(e as Error).message.includes('Refusal') && e instanceof TypeError; }
  check('a broken state is a bug, thrown rather than passed off as a refusal', thrown);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
