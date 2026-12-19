/**
 * Banco di Niccolò online (src/sim/online.ts): one free-play world, one house per account, every
 * house giving its week's orders before the week turns for all. No server and no screen yet; this
 * proves the rules both will run.
 *
 * 1. Setting up a table: two to four houses, each with its own id, name and dice, in one world.
 * 2. The shape check: what no screen could send never reaches the engine.
 * 3. An order touches only its own house, and a refusal keeps the engine's reason.
 * 4. Ending the week: who is waited on, the key that keeps one clock per week, the week turning once
 *    the last house is in, and every house leaving it in the very same world.
 * 5. Whole matches of three houses played by the scripted player through messages sent as JSON:
 *    the same inputs give the same match, the order in which seats send does not matter, a match
 *    saved to JSON mid-way carries on identically, and a long four-house match stays inside 512 KB.
 * 6. What a seat sees: its own house whole, of the others only name, net worth and state, never
 *    their books or the world's dice.
 * 7. A house handed to the steward, and a bankrupt house: neither holds the table up.
 * 8. The end, for each of free play's three goals.
 */
import { createHash } from 'crypto';
import {
  MAX_HOUSES, applyBanco, createBancoMatch, finishedBanco, matchStandings, parseBancoOrder, retireBanco,
  tryBanco, turnOfBanco, viewBanco, type BancoMatch,
} from '../src/sim/online';
import { FREEPLAY_DEADLINE_WEEKS, FREEPLAY_TARGET_NET_WORTH } from '../src/sim/freeplay';
import type { GameAction, GameState } from '../src/sim/types';
import { botOrders } from './bot';

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = '') {
  if (ok) pass++;
  else { fail++; console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`); }
}
const json = (v: unknown) => JSON.stringify(v);
/**
 * JSON with keys sorted and `undefined` fields left out: what two matches hold, whatever order their
 * fields were written in. A field set to undefined keeps its place in a live object but comes back
 * last after a save (and Postgres's jsonb reorders keys anyway), so raw JSON text would call two
 * identical matches different.
 */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(x => (x === undefined ? 'null' : canonical(x))).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}
const hash = (v: unknown) => createHash('sha256').update(canonical(v)).digest('hex').slice(0, 16);
const NAMES = ['ana', 'ben', 'cy', 'dee'];
const table = (n: number, seed = 7, extra: Partial<{ rivals: 0 | 1 | 2 | 3; goal: 'target' | 'by_year' | 'survivor' }> = {}) =>
  createBancoMatch({ id: `m-${seed}`, seed, names: NAMES.slice(0, n), rivals: extra.rivals ?? 2, goal: extra.goal ?? 'target' })!;
const SHIP = (m: BancoMatch, seat: number) => m.houses[seat].vessels.find(v => v.capacity > 0)!.id;
const rich = (m: BancoMatch): BancoMatch => ({ ...m, houses: m.houses.map(h => ({ ...h, cash: 3000 })) });

// ---------------------------------------------------------------------------
console.log('\n1. Setting up a table');
// ---------------------------------------------------------------------------
{
  check('one house is not a match', createBancoMatch({ id: 'x', seed: 1, names: ['ana'], rivals: 2, goal: 'target' }) === null);
  check(`${MAX_HOUSES + 1} houses are too many`, createBancoMatch({ id: 'x', seed: 1, names: ['a', 'b', 'c', 'd', 'e'], rivals: 2, goal: 'target' }) === null);
  const m = table(3);
  check('three houses, named for their players', json(m.houses.map(h => h.name)) === json(['ana', 'ben', 'cy']));
  check('each its own id and dice', new Set(m.houses.map(h => h.id)).size === 3 && new Set(m.houses.map(h => h.rngSeed)).size === 3);
  check('one world: the same week, market, rates, events and rivals',
    new Set(m.houses.map(h => json([h.week, h.scarcity, h.exchangeRates, h.marketEvents, h.aiTraders]))).size === 1);
  check('free play, with the goal asked for', m.houses.every(h => h.mode === 'freeplay' && h.freeplayGoal === 'target'));
  check('nobody has ended the week, nobody is the computer, nothing is decided',
    m.ended.every(e => !e) && m.computer.every(c => !c) && m.result === null);
  check('the same setup gives the same table', json(table(3)) === json(m));
}

// ---------------------------------------------------------------------------
console.log('\n2. The shape check');
// ---------------------------------------------------------------------------
{
  const m = rich(table(2));
  const ship = SHIP(m, 0);
  const junk: unknown[] = [
    null, 'END_WEEK', [], {}, { type: 'NOPE' }, { type: 'ADVANCE_WEEK' }, { type: 'ACKNOWLEDGE_CHAPTER', chapterNumber: 1 },
    { type: 'END_WEEK', extra: 1 },
    { type: 'BUY_GOOD', vesselId: ship, goodId: 'cloth', quantity: '5' },
    { type: 'BUY_GOOD', vesselId: ship, goodId: 'cloth' },
    { type: 'BUY_GOOD', vesselId: ship, goodId: 'cloth', quantity: 1, grade: 'royal' },
    { type: 'BUY_GOOD', vesselId: 'x'.repeat(65), goodId: 'cloth', quantity: 1 },
    { type: 'BUY_GOOD', vesselId: ship, goodId: 'cloth', quantity: Infinity },
    { type: 'WRITE_LOAN', kind: 'usurer', florins: 5, termWeeks: 6 },
    { type: 'PLACE_AGENT', placement: { type: 'palace', cityId: 'venice' } },
    { type: 'PLACE_AGENT', placement: 'venice' },
    { type: 'ASSIGN_CHARACTER', characterId: 'c', assignment: { type: 'aboard' } },
    { type: 'FORM_CONVOY', vesselIds: Array(17).fill(ship) },
    { type: 'DISPATCH_VESSEL', vesselId: ship, destinationId: 'venice', insure: 'yes' },
    { type: 'USE_DIVINING', purpose: 'gold' },
  ];
  for (const j of junk) {
    check(`refused: ${json(j)?.slice(0, 70)}`, parseBancoOrder(j) === null && applyBanco(m, 0, j) === m);
  }
  const clean = parseBancoOrder(JSON.parse('{"type":"PLACE_AGENT","placement":{"type":"city","cityId":"venice","bribe":9},"name":"A"}'));
  check('a nested object is rebuilt from its known fields only', json(clean) === json({ type: 'PLACE_AGENT', placement: { type: 'city', cityId: 'venice' }, name: 'A' }));
  const proto = parseBancoOrder(JSON.parse('{"type":"END_WEEK","__proto__":{"x":1}}'));
  check('nothing rides in on the prototype', json(proto) === json({ type: 'END_WEEK' }) && (proto as Record<string, unknown>).x === undefined);
}

// ---------------------------------------------------------------------------
console.log('\n3. An order touches its own house only');
// ---------------------------------------------------------------------------
{
  const m = rich(table(3));
  const ship = SHIP(m, 1);
  const r = tryBanco(m, 1, { type: 'BUY_GOOD', vesselId: ship, goodId: 'cloth', quantity: 4 });
  check('the buyer\'s house changed', r.match.houses[1] !== m.houses[1] && r.match.houses[1].cash < m.houses[1].cash);
  check('nobody else\'s did', r.match.houses[0] === m.houses[0] && r.match.houses[2] === m.houses[2]);
  const poor: BancoMatch = { ...m, houses: m.houses.map((h, i) => (i === 2 ? { ...h, cash: 0 } : h)) };
  const refused = tryBanco(poor, 2, { type: 'BUY_GOOD', vesselId: ship, goodId: 'cloth', quantity: 4 });
  check('a refusal gives back the same match, with the engine\'s reason', refused.match === poor && /not enough cash/i.test(refused.refusal ?? ''), String(refused.refusal));
  check('a seat that does not exist changes nothing', applyBanco(m, 7, { type: 'END_WEEK' }) === m && applyBanco(m, -1, { type: 'END_WEEK' }) === m);
}

// ---------------------------------------------------------------------------
console.log('\n4. Ending the week');
// ---------------------------------------------------------------------------
{
  let m = rich(table(3));
  check('every house is waited on, keyed by the week', json(turnOfBanco(m)) === json({ seats: [0, 1, 2], key: 'w0' }));
  m = applyBanco(m, 1, { type: 'END_WEEK' });
  check('ben is in: he drops off, the week\'s key stays', json(turnOfBanco(m)) === json({ seats: [0, 2], key: 'w0' }));
  const late = applyBanco(m, 1, { type: 'BUY_GOOD', vesselId: SHIP(m, 1), goodId: 'cloth', quantity: 1 });
  check('his week is in: no more orders from him', late === m && tryBanco(m, 1, { type: 'END_WEEK' }).refusal === 'Your week is already in.');
  m = applyBanco(m, 0, { type: 'END_WEEK' });
  check('the week waits on the last house', m.houses[0].week === 0);
  m = applyBanco(m, 2, { type: 'END_WEEK' });
  check('the last house in turns the week', m.houses.every(h => h.week === 1));
  check('everyone is waited on again, with a new key', json(turnOfBanco(m)) === json({ seats: [0, 1, 2], key: 'w1' }));
  check('every house leaves the week holding the very same world',
    m.houses.every(h => h.scarcity === m.houses[0].scarcity && h.aiTraders === m.houses[0].aiTraders
      && h.marketEvents === m.houses[0].marketEvents && h.exchangeRates === m.houses[0].exchangeRates));
  check('and the market the next week is pooled against is that world\'s', m.market === m.houses[0].scarcity);
}

// ---------------------------------------------------------------------------
console.log('\n5. Whole matches through messages');
// ---------------------------------------------------------------------------
/** Plays `weeks` weeks: each seat's orders chosen by the scripted player, sent as JSON messages. */
function play(start: BancoMatch, weeks: number, seatOrder: (w: number) => number[], onWeek?: (m: BancoMatch, w: number) => void) {
  let m = start;
  let changedInTransit = 0;
  let refusedByShape = 0;
  for (let w = 0; w < weeks && !finishedBanco(m); w++) {
    for (const seat of seatOrder(w)) {
      if (!turnOfBanco(m)?.seats.includes(seat)) continue;
      botOrders(m.houses[seat], (_s: GameState, a: GameAction) => {
        const sent = JSON.parse(JSON.stringify(a));
        const parsed = parseBancoOrder(sent);
        if (!parsed) refusedByShape++;
        else if (json(parsed) !== json(a)) changedInTransit++;
        m = applyBanco(m, seat, sent);
        return m.houses[seat];
      });
      m = applyBanco(m, seat, { type: 'END_WEEK' });
    }
    onWeek?.(m, w);
  }
  return { m, changedInTransit, refusedByShape };
}
{
  const inOrder = () => [0, 1, 2];
  const a = play(rich(table(3, 21)), 40, inOrder);
  const b = play(rich(table(3, 21)), 40, inOrder);
  check('forty weeks are played', a.m.houses[0].week === 40, `week ${a.m.houses[0].week}`);
  check('every order passes the shape check unchanged', a.refusedByShape === 0 && a.changedInTransit === 0, `${a.refusedByShape} refused, ${a.changedInTransit} changed`);
  check('the same inputs give the same match', hash(a.m) === hash(b.m));
  check('the houses lead different lives', new Set(a.m.houses.map(h => json([h.cash, h.vessels, h.obligations]))).size === 3);
  const shuffled = play(rich(table(3, 21)), 40, w => (w % 2 ? [2, 0, 1] : [1, 2, 0]));
  check('the order in which seats send their week does not matter', hash(shuffled.m) === hash(a.m));

  let saved = '';
  const straight = play(rich(table(3, 22)), 30, inOrder, (m, w) => { if (w === 14) saved = json(m); });
  const resumed = play(JSON.parse(saved) as BancoMatch, 15, inOrder);
  check('a match saved to JSON mid-way carries on identically', hash(resumed.m) === hash(straight.m));

  const long = play(rich(table(4, 23)), 120, () => [0, 1, 2, 3]);
  const bytes = json(long.m).length;
  check('a four-house match of 120 weeks stays inside the portal\'s 512 KB', bytes < 512 * 1024, `${Math.round(bytes / 1024)} KB at week ${long.m.houses[0].week}`);
  console.log(`  (four houses, week ${long.m.houses[0].week}: ${Math.round(bytes / 1024)} KB)`);
}

// ---------------------------------------------------------------------------
console.log('\n6. What a seat sees');
// ---------------------------------------------------------------------------
{
  const m = play(rich(table(3, 31)), 12, () => [0, 1, 2]).m;
  const v = viewBanco(m, 1);
  check('its own house, whole', v.house === m.houses[1] && v.seat === 1);
  check('of the others, a name, a net worth and their state', v.table.length === 3
    && v.table.every(r => json(Object.keys(r).sort()) === json(['computer', 'ended', 'name', 'netWorth', 'out', 'seat'])));
  const text = json(v);
  check('never the world\'s dice', !text.includes(`"rngSeed":${m.rngSeed},`) && !('rngSeed' in v) && !('houses' in v));
  const others = [0, 2].map(i => m.houses[i]);
  check('never another house\'s dice', others.every(h => !text.includes(`"rngSeed":${h.rngSeed}`)));
  check('never another house\'s id, books or agents', others.every(h => !text.includes(h.id)));
}

// ---------------------------------------------------------------------------
console.log('\n7. The steward, and a bankrupt house');
// ---------------------------------------------------------------------------
{
  let m = rich(table(3, 41));
  const ship = SHIP(m, 2);
  // cy loads cargo and sails, then leaves; the steward should sell it on arrival and bring the ship home.
  m = applyBanco(m, 2, { type: 'BUY_GOOD', vesselId: ship, goodId: 'cloth', quantity: 5 });
  m = applyBanco(m, 2, { type: 'DISPATCH_VESSEL', vesselId: ship, destinationId: 'calais' });
  m = applyBanco(m, 0, { type: 'END_WEEK' });
  m = applyBanco(m, 1, { type: 'END_WEEK' });
  check('the week waits on cy', json(turnOfBanco(m)?.seats) === '[2]');
  const retired = retireBanco(m, 2);
  check('handed to the steward, cy is no longer waited on, and the week turns', retired.computer[2] && retired.houses[0].week === 1);
  check('retiring twice changes nothing', retireBanco(retired, 2) === retired);
  let s = retired;
  for (let w = 0; w < 12; w++) { s = applyBanco(applyBanco(s, 0, { type: 'END_WEEK' }), 1, { type: 'END_WEEK' }); }
  const cyShip = s.houses[2].vessels.find(v => v.id === ship)!;
  check('the steward sold the cargo and brought the ship home', s.houses[2].week === 13 && Object.values(cyShip.cargo).every(q => !q)
    && (cyShip.location === 'bruges' || cyShip.destination === 'bruges'), `${cyShip.location} -> ${cyShip.destination} ${json(cyShip.cargo)}`);
  check('and the steward never holds the table up', !turnOfBanco(s)?.seats.includes(2));

  const broke: BancoMatch = { ...rich(table(3, 42)), houses: rich(table(3, 42)).houses.map((h, i) => (i === 1 ? { ...h, insolvent: true } : h)) };
  check('a bankrupt house is not waited on', json(turnOfBanco(broke)?.seats) === '[0,2]');
  const after = applyBanco(applyBanco(broke, 0, { type: 'END_WEEK' }), 2, { type: 'END_WEEK' });
  check('it sits the week out: its own affairs stand still', after.houses[1].cash === broke.houses[1].cash && json(after.houses[1].vessels) === json(broke.houses[1].vessels));
  check('but its view of the world moves on with everyone\'s', after.houses[1].week === 1 && after.houses[1].scarcity === after.houses[0].scarcity);
}

// ---------------------------------------------------------------------------
console.log('\n8. The end');
// ---------------------------------------------------------------------------
const endWeek = (m: BancoMatch) => m.houses.reduce((acc, _, i) => applyBanco(acc, i, { type: 'END_WEEK' }), m);
{
  const m = rich(table(3, 51));
  const wealthy = { ...m, houses: m.houses.map((h, i) => (i === 2 ? { ...h, cash: FREEPLAY_TARGET_NET_WORTH + 500 } : h)) };
  const done = endWeek(wealthy);
  check('target: a house past the target ends the match', finishedBanco(done) && done.result?.[0].seat === 2, json(done.result?.[0]));
  check('the standings name every house and rival, best first, those out last', done.result?.length === 3 + 2
    && done.result.every((r, i, all) => i === 0 || Number(all[i - 1].out) < Number(r.out) || (all[i - 1].out === r.out && all[i - 1].netWorth >= r.netWorth)));
  check('nobody is waited on once it is over, and nothing more is taken', turnOfBanco(done) === null && applyBanco(done, 0, { type: 'END_WEEK' }) === done);
  check('nor can a seat be handed over', retireBanco(done, 1) === done);

  const year = table(2, 52, { goal: 'by_year' });
  const lastWeek = { ...year, houses: year.houses.map(h => ({ ...h, week: FREEPLAY_DEADLINE_WEEKS - 1 })) };
  check('by the year: nothing is decided before the deadline', !finishedBanco(endWeek({ ...lastWeek, houses: lastWeek.houses.map(h => ({ ...h, week: FREEPLAY_DEADLINE_WEEKS - 2 })) })));
  check('and the richest is named in the deadline week', finishedBanco(endWeek(lastWeek)));

  const two = table(2, 53, { goal: 'survivor', rivals: 0 });
  const oneLeft = { ...two, houses: two.houses.map((h, i) => (i === 0 ? { ...h, insolvent: true } : h)) };
  const survived = endWeek(oneLeft);
  check('the last house solvent wins', finishedBanco(survived) && survived.result?.[0].seat === 1, json(survived.result?.map(r => r.name)));
  const gone = retireBanco(retireBanco(table(2, 54), 0), 1);
  check('with no player left the match is decided as it stands', finishedBanco(gone));
  check('the standings agree with the table', json(matchStandings(gone)) === json(gone.result));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
