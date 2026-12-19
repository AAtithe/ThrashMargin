/**
 * A scripted Banco player that exercises the weekly advance everywhere it can reach: it answers
 * events, trades (buys the cheapest good its hold and purse allow, sells what it carries), sails to
 * a neighbouring market, insures some voyages, borrows and lends, places agents, leases and uses a
 * warehouse, and advances the week. Every choice is a pure function of the state, so a game played
 * by it is exactly repeatable; anything the engine refuses is simply skipped.
 *
 * Used by scripts/drive-golden.ts, whose fingerprints are what prove a change to the engine's
 * structure changed nothing a player can see.
 */
import { tryAction } from '../src/sim/actions';
import { CITIES, ROUTES, findCity } from '../src/sim/content';
import { priceAt } from '../src/sim/market';
import type { GameAction, GameState } from '../src/sim/types';

const marketCities = new Set(CITIES.filter(c => c.market && Object.keys(c.market).length).map(c => c.id));

type Send = (s: GameState, a: GameAction) => GameState;
const direct: Send = (s, a) => tryAction(s, a).state;

/** One week of orders, then the advance. */
export function botWeek(start: GameState): GameState {
  return direct(botOrders(start), { type: 'ADVANCE_WEEK' });
}

/**
 * One week of orders, without the advance (online play advances every house together). `send`
 * delivers each order: by default straight to the engine; online tests send it as a match message.
 */
export function botOrders(start: GameState, send: Send = direct): GameState {
  const act = send;
  let s = start;
  for (let guard = 0; guard < 10 && s.pendingEvents.length > 0; guard++) {
    const before = s;
    // The choice differs by week, so later events are reached by different paths.
    s = act(s, { type: 'RESOLVE_EVENT', eventId: s.pendingEvents[0], choiceIndex: s.week % 2 });
    if (s === before) s = act(s, { type: 'RESOLVE_EVENT', eventId: s.pendingEvents[0], choiceIndex: 0 });
    if (s === before) break;
  }

  for (const v of s.vessels) {
    if (v.destination || v.laidUp) continue;
    const city = findCity(v.location);
    if (!city?.market) continue;
    // Sell everything aboard that this market takes.
    for (const [goodId, qty] of Object.entries(v.cargo)) {
      if (qty > 0) s = act(s, { type: 'SELL_GOOD', vesselId: v.id, goodId, quantity: qty });
    }
    // Buy the cheapest good here with up to a third of the purse.
    const goods = Object.keys(city.market).sort();
    let best: string | null = null;
    let bestPrice = Infinity;
    for (const g of goods) {
      const p = priceAt(s.scarcity, city.id, g, s.marketEvents);
      if (p !== null && p < bestPrice) { best = g; bestPrice = p; }
    }
    if (best && bestPrice > 0) {
      const qty = Math.max(0, Math.min(Math.floor((s.cash / 3) / bestPrice), 20));
      if (qty > 0) s = act(s, { type: 'BUY_GOOD', vesselId: v.id, goodId: best, quantity: qty });
    }
    // Sail to a neighbouring market, chosen by the week so the fleet wanders.
    const exits = ROUTES.filter(r => (r.from === v.location || r.to === v.location))
      .map(r => (r.from === v.location ? r.to : r.from))
      .filter(c => marketCities.has(c))
      .sort();
    if (exits.length) {
      const to = exits[(s.week + v.id.length) % exits.length];
      s = act(s, { type: 'DISPATCH_VESSEL', vesselId: v.id, destinationId: to, insure: s.week % 3 === 0 });
    }
  }

  // Credit, agents and storage on a fixed calendar.
  if (s.week % 9 === 2) s = act(s, { type: 'WRITE_LOAN', kind: s.week % 18 === 2 ? 'prince' : 'merchant', florins: 15, termWeeks: 6 });
  if (s.week % 11 === 4) s = act(s, { type: 'TAKE_DEPOSIT', florins: 20, termWeeks: 8 });
  if (s.week % 13 === 5) s = act(s, { type: 'WRITE_BILL', cityId: 'venice', florins: 10, termWeeks: 6 });
  if (s.week === 3) s = act(s, { type: 'PLACE_AGENT', placement: { type: 'city', cityId: 'venice' }, name: 'A clerk' });
  const rival = (s.aiTraders ?? [])[0];
  if (s.week === 6 && rival) s = act(s, { type: 'PLACE_AGENT', placement: { type: 'rival', traderId: rival.id }, name: 'A cousin' });
  if (s.week === 4) s = act(s, { type: 'LEASE_WAREHOUSE', cityId: 'bruges' });
  if (s.week === 7) s = act(s, { type: 'INVEST_COURIER', cityId: 'venice' });

  return s;
}

export function botPlay(start: GameState, weeks: number, each?: (s: GameState) => void): GameState {
  let s = start;
  for (let w = 0; w < weeks && !s.insolvent; w++) {
    const next = botWeek(s);
    if (next === s) break;
    s = next;
    each?.(s);
  }
  return s;
}
