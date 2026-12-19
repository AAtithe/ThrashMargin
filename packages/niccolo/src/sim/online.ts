/**
 * Banco di Niccolò online: one free-play world, one house per account (multiplayer-scope.md §4.3).
 * The server runs these rules for a match (api/game/match.ts, still to come) and the browser runs the
 * same ones to show an order at once, so the two cannot disagree. Pure, like the rest of sim/.
 *
 * How a week goes. Every house gives its orders for the week, in any order and at its own pace:
 * trade, sail, borrow, lend, place agents, lease sheds. Each order runs against that house's own copy
 * of the week, through the single-player engine (`tryAction`), so a refusal reads exactly as it does
 * offline. A house's sales move only its own copy of the market during the week. When a house is done
 * it ends its week. Once every house still playing has, the week turns for all of them at once
 * (`advanceWeekForHouses`): the houses' sales are pooled into the one market, the world moves once,
 * and each house's voyages, dues and news are settled.
 *
 * Who is waited on: every house still playing that has not ended its week (`turnOfBanco`, in the
 * round form the match platform takes). A bankrupt house is out and waited on by nobody; a house
 * handed to the computer (its player left, or ran out of time) is kept by a steward, who brings its
 * ships home and sells what they carry but starts nothing new, and never holds the table up.
 *
 * What each house sees (`viewBanco`): its own house in full, and of the others only what free play
 * already shows of a rival: name, net worth, whether it is out, and whether it has ended its week.
 * Never another house's purse, fleet, books, agents or news, and never the world's dice.
 *
 * How it ends: free play's goal, judged across every house at the table and the computer rivals
 * together (first to the target, richest in the deadline week, or the last house solvent).
 */
import { advanceWeekForHouses, mergeScarcity, tryAction } from './actions';
import { FREEPLAY_DEADLINE_WEEKS, FREEPLAY_TARGET_NET_WORTH, freeplayGoal, playerNetWorth } from './freeplay';
import { aiNetWorth } from './aiTrader';
import { findCity } from './content';
import { openStream, seedFromString } from './rng';
import { createInitialState } from './state';
import type { GameAction, GameState, MarketScarcity } from './types';

/** Houses per match. Four keeps a long match's save well inside the portal's 512 KB. */
export const MAX_HOUSES = 4;
export const MIN_HOUSES = 2;

export interface BancoMatch {
  kind: 'banco-online';
  version: 1;
  /** The match's name, for lists. */
  name: string;
  /** The world's dice: the weekly advance and nothing else. Never shown to a seat. */
  rngSeed: number;
  /** One house per seat, all in one world (the same week, rates, market events and rivals). */
  houses: GameState[];
  /** The market as the week opened: what each house's sales are pooled against when it closes. */
  market: MarketScarcity;
  /** Seats that have ended this week. */
  ended: boolean[];
  /** Seats kept by the steward: the player left, or ran out of time. */
  computer: boolean[];
  /** Set once the goal is met: the standings at the end, best first. */
  result: Standing[] | null;
}

export interface Standing {
  /** A seat's index for a house at the table; null for a computer rival. */
  seat: number | null;
  id: string;
  name: string;
  netWorth: number;
  out: boolean;
}

export interface BancoSetup {
  /** The match's id: each house's id and dice are derived from it. */
  id: string;
  /** The match's name, for lists. */
  name?: string;
  /** The world's starting seed, chosen by the server. */
  seed: number;
  /** One name per house, in seat order (the accounts' names). */
  names: string[];
  rivals: 0 | 1 | 2 | 3;
  goal: 'target' | 'by_year' | 'survivor';
}

/** The opening table: one free-play start, copied to every seat with its own name, id and dice. */
export function createBancoMatch(setup: BancoSetup): BancoMatch | null {
  const n = setup.names.length;
  if (n < MIN_HOUSES || n > MAX_HOUSES) return null;
  const start = createInitialState(setup.id, 'Online', { freeplay: true, rivals: setup.rivals, freeplayGoal: setup.goal, seed: setup.seed });
  const houses = setup.names.map((name, seat) => ({
    ...start,
    id: `${setup.id}-${seat}`,
    name: name.slice(0, 40),
    rngSeed: seedFromString(`${setup.id}-house-${seat}-${setup.seed}`),
  }));
  return {
    kind: 'banco-online',
    version: 1,
    name: (setup.name ?? '').trim().slice(0, 60) || 'Online season',
    rngSeed: setup.seed | 0,
    houses,
    market: start.scarcity,
    ended: houses.map(() => false),
    computer: houses.map(() => false),
    result: null,
  };
}

// ---------------------------------------------------------------------------------------------
// The orders a seat may send
// ---------------------------------------------------------------------------------------------

/** A seat's message: one order for its own house, or the end of its week. */
export type BancoOrder = GameAction | { type: 'END_WEEK' };

type Field = 's' | 's?' | 'n' | 'b?' | 'ids' | 'ids?' | 'grade?' | 'assignment' | 'placement' | 'kind' | 'purpose';
const ORDERS: Record<string, Record<string, Field>> = {
  END_WEEK: {},
  DISPATCH_VESSEL: { vesselId: 's', destinationId: 's', insure: 'b?', plannedRoute: 'ids?' },
  CONTINUE_PLANNED_ROUTE: { vesselId: 's', insure: 'b?' },
  CANCEL_PLANNED_ROUTE: { vesselId: 's' },
  DISMISS_COUNSEL: {},
  BUY_GOOD: { vesselId: 's', goodId: 's', quantity: 'n', grade: 'grade?' },
  SELL_GOOD: { vesselId: 's', goodId: 's', quantity: 'n', grade: 'grade?' },
  INVEST_COURIER: { cityId: 's' },
  WRITE_BILL: { cityId: 's', florins: 'n', termWeeks: 'n' },
  TAKE_DEPOSIT: { florins: 'n', termWeeks: 'n' },
  WRITE_LOAN: { kind: 'kind', florins: 'n', termWeeks: 'n' },
  DISCOUNT_OBLIGATION: { obligationId: 's' },
  ASSIGN_CHARACTER: { characterId: 's', assignment: 'assignment' },
  RESOLVE_EVENT: { eventId: 's', choiceIndex: 'n' },
  USE_SECRET: { secretId: 's' },
  PLACE_AGENT: { placement: 'placement', name: 's?' },
  USE_DIVINING: { purpose: 'purpose' },
  FORM_CONVOY: { vesselIds: 'ids' },
  DISBAND_CONVOY: {},
  HIRE_ESCORT: { escortName: 's?' },
  ESTABLISH_ESTATE: {},
  HARVEST_ESTATE: {},
  SHIP_ESTATE_GOODS: { vesselId: 's', quantity: 'n' },
  LEASE_WAREHOUSE: { cityId: 's' },
  EXPAND_WAREHOUSE: { cityId: 's' },
  STORE_GOOD: { vesselId: 's', goodId: 's', quantity: 'n', grade: 'grade?' },
  WITHDRAW_GOOD: { vesselId: 's', goodId: 's', quantity: 'n', grade: 'grade?' },
  BUY_VESSEL: { typeId: 's', name: 's?' },
  SELL_VESSEL: { vesselId: 's' },
};

const isText = (v: unknown, max = 64): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

function field(kind: Field, v: unknown): { ok: boolean; value?: unknown } {
  const optional = kind.endsWith('?');
  if (v === undefined) return { ok: optional };
  switch (kind.replace('?', '')) {
    case 's': return { ok: isText(v), value: v };
    case 'n': return { ok: typeof v === 'number' && Number.isFinite(v), value: v };
    case 'b': return { ok: typeof v === 'boolean', value: v };
    case 'ids': return { ok: Array.isArray(v) && v.length <= 16 && v.every(x => isText(x)), value: Array.isArray(v) ? [...v] : v };
    case 'grade': return { ok: v === 'common' || v === 'fine' || v === 'excellent', value: v };
    case 'kind': return { ok: v === 'merchant' || v === 'prince', value: v };
    case 'purpose': return { ok: v === 'water' || v === 'ore' || v === 'person', value: v };
    case 'assignment': {
      const a = v as Record<string, unknown>;
      if (!a || typeof a !== 'object') return { ok: false };
      if (a.type === 'idle') return { ok: true, value: { type: 'idle' } };
      if (a.type === 'aboard' && isText(a.vesselId)) return { ok: true, value: { type: 'aboard', vesselId: a.vesselId } };
      if ((a.type === 'negotiate' || a.type === 'investigate') && isText(a.cityId)) return { ok: true, value: { type: a.type, cityId: a.cityId } };
      return { ok: false };
    }
    case 'placement': {
      const p = v as Record<string, unknown>;
      if (!p || typeof p !== 'object') return { ok: false };
      if (p.type === 'city' && isText(p.cityId)) return { ok: true, value: { type: 'city', cityId: p.cityId } };
      if (p.type === 'house' && isText(p.houseId)) return { ok: true, value: { type: 'house', houseId: p.houseId } };
      if (p.type === 'rival' && isText(p.traderId)) return { ok: true, value: { type: 'rival', traderId: p.traderId } };
      return { ok: false };
    }
    default: return { ok: false };
  }
}

/**
 * An order as sent by a browser, checked for shape and rebuilt from its known fields only, or null.
 * Whether the order is allowed is the engine's business; this only stops what no screen could send
 * (unknown orders, the week's advance, extra fields, wrong types) from reaching it.
 */
export function parseBancoOrder(raw: unknown): BancoOrder | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const spec = typeof r.type === 'string' && Object.prototype.hasOwnProperty.call(ORDERS, r.type) ? ORDERS[r.type] : null;
  if (!spec) return null;
  if (Object.keys(r).some(k => k !== 'type' && !(k in spec))) return null;
  const out: Record<string, unknown> = { type: r.type };
  for (const [k, kind] of Object.entries(spec)) {
    const f = field(kind, r[k]);
    if (!f.ok) return null;
    if (r[k] !== undefined) out[k] = f.value;
  }
  return out as BancoOrder;
}

// ---------------------------------------------------------------------------------------------
// Playing a week
// ---------------------------------------------------------------------------------------------

/** Still playing: not bankrupt, and with nothing to stop it acting. */
const playing = (m: BancoMatch, seat: number) => !m.houses[seat].insolvent;

/** Whether the match waits on this seat: playing, its own player, and its week not yet ended. */
export function waitsOn(m: BancoMatch, seat: number): boolean {
  return !m.result && seat >= 0 && seat < m.houses.length && playing(m, seat) && !m.computer[seat] && !m.ended[seat];
}

/**
 * One seat's message. An order for its own house runs through the single-player engine; END_WEEK
 * ends its week, and the last house to end it turns the week for everyone. Anything refused gives
 * back the same match, with `refusal` saying why when the engine gave a reason.
 */
export function tryBanco(m: BancoMatch, seat: number, raw: unknown): { match: BancoMatch; refusal: string | null } {
  if (!waitsOn(m, seat)) return { match: m, refusal: m.result ? 'The match is over.' : 'Your week is already in.' };
  const order = parseBancoOrder(raw);
  if (!order) return { match: m, refusal: null };
  if (order.type === 'END_WEEK') {
    const ended = m.ended.map((e, i) => e || i === seat);
    return { match: closeWeekIfDone({ ...m, ended }), refusal: null };
  }
  const r = tryAction(m.houses[seat], order);
  if (r.state === m.houses[seat]) return { match: m, refusal: r.refusal };
  return { match: { ...m, houses: m.houses.map((h, i) => (i === seat ? r.state : h)) }, refusal: null };
}

/** The reducer form: the next match, or the same object when the message is refused. */
export function applyBanco(m: BancoMatch, seat: number, raw: unknown): BancoMatch {
  return tryBanco(m, seat, raw).match;
}

/** Turns the week once nobody is waited on any longer. */
function closeWeekIfDone(m: BancoMatch): BancoMatch {
  if (m.result || m.houses.some((_, i) => waitsOn(m, i))) return m;
  return turnWeek(m);
}

/**
 * What the steward does for a house with no player: sells what each ship in a market carries, and
 * sends an empty ship home to Bruges. Nothing new is bought, borrowed or ventured.
 */
export function stewardOrders(h: GameState): GameState {
  let s = h;
  for (const v of h.vessels) {
    if (v.destination || v.laidUp || v.capacity <= 0) continue;
    if (findCity(v.location)?.market) {
      for (const [goodId, qty] of Object.entries(v.cargo)) {
        if (qty > 0) s = tryAction(s, { type: 'SELL_GOOD', vesselId: v.id, goodId, quantity: qty }).state;
      }
    }
    const now = s.vessels.find(x => x.id === v.id);
    const empty = now && Object.values(now.cargo).every(q => !q);
    if (now && empty && now.location !== 'bruges') {
      s = tryAction(s, { type: 'DISPATCH_VESSEL', vesselId: v.id, destinationId: 'bruges' }).state;
    }
  }
  return s;
}

/** The week turns for every house at once. */
function turnWeek(m: BancoMatch): BancoMatch {
  // Stewarded houses give their orders now, against the week as it opened.
  const ordered = m.houses.map((h, i) => (m.computer[i] && playing(m, i) ? stewardOrders(h) : h));
  // A bankrupt house sits the week out, as it does offline; only its view of the world moves on.
  const active = ordered.map((_, i) => i).filter(i => playing(m, i));
  if (active.length === 0) return { ...m, result: matchStandings(m) };
  // Pool every house's sales into the one market; the rest of the world is as it opened.
  const world = ordered[0];
  const scarcity = mergeScarcity(m.market, ordered.map(h => h.scarcity));
  const shared = active.map(i => ordered[i]).map(h => ({
    ...h,
    scarcity,
    exchangeRates: world.exchangeRates,
    marketEvents: world.marketEvents,
    aiTraders: world.aiTraders,
    week: world.week,
  }));
  const stream = openStream(m.rngSeed);
  const advancedActive = advanceWeekForHouses(shared, stream.rand);
  const advanced = ordered.map((h, i) => {
    const k = active.indexOf(i);
    return k >= 0 ? advancedActive[k] : h;
  });
  // Every house leaves the week holding the very same world objects.
  const w = advancedActive[0];
  const houses = advanced.map(h => ({
    ...h,
    week: w.week,
    scarcity: w.scarcity,
    exchangeRates: w.exchangeRates,
    marketEvents: w.marketEvents,
    aiTraders: w.aiTraders,
    lastMarketCauses: w.lastMarketCauses,
    lastAiNotes: w.lastAiNotes,
  }));
  const next: BancoMatch = { ...m, rngSeed: stream.seed(), houses, market: w.scarcity, ended: houses.map(() => false) };
  const result = judge(next);
  return result ? { ...next, result } : next;
}

// ---------------------------------------------------------------------------------------------
// Standings and the end
// ---------------------------------------------------------------------------------------------

/** Every house at the table and every computer rival, best first: those still trading, then those out. */
export function matchStandings(m: BancoMatch): Standing[] {
  const w = m.houses[0];
  const rows: Standing[] = [
    ...m.houses.map((h, seat) => ({ seat, id: `seat-${seat}`, name: h.name ?? `House ${seat + 1}`, netWorth: playerNetWorth(h), out: h.insolvent })),
    ...(w.aiTraders ?? []).map(t => {
      const netWorth = aiNetWorth(t, w.scarcity, w.marketEvents);
      return { seat: null, id: t.id, name: t.name, netWorth, out: netWorth <= 0 };
    }),
  ];
  // A house that is out ranks below every house still trading, whatever its books still say.
  return rows.sort((a, b) => Number(a.out) - Number(b.out) || b.netWorth - a.netWorth || a.name.localeCompare(b.name));
}

/** Free play's goal across the whole table: the final standings once it is met, else null. */
export function judge(m: BancoMatch): Standing[] | null {
  const table = matchStandings(m);
  const goal = freeplayGoal(m.houses[0]);
  const humansLeft = m.houses.filter((h, i) => !h.insolvent && !m.computer[i]).length;
  if (goal === 'survivor') {
    const standing = table.filter(r => !r.out);
    if (standing.length <= 1) return table;
  } else if (goal === 'by_year') {
    if (m.houses[0].week >= FREEPLAY_DEADLINE_WEEKS) return table;
  } else if (table.some(r => r.netWorth >= FREEPLAY_TARGET_NET_WORTH)) {
    return table;
  }
  // With no player left in the game, there is nobody to play it to the end for.
  if (humansLeft === 0) return table;
  return null;
}

// ---------------------------------------------------------------------------------------------
// The match platform's hooks
// ---------------------------------------------------------------------------------------------

/** Every house the week waits on, keyed by the week, so a new week starts a new clock. */
export function turnOfBanco(m: BancoMatch): { seats: number[]; key: string } | null {
  const seats = m.houses.map((_, i) => i).filter(i => waitsOn(m, i));
  return seats.length ? { seats, key: `w${m.houses[0].week}` } : null;
}

/** A house handed to the steward: its player left, or ran out of time. */
export function retireBanco(m: BancoMatch, seat: number): BancoMatch {
  if (m.result || seat < 0 || seat >= m.houses.length || m.computer[seat]) return m;
  const computer = m.computer.map((c, i) => c || i === seat);
  const next = { ...m, computer };
  const result = judge(next);
  return result ? { ...next, result } : closeWeekIfDone(next);
}

export const finishedBanco = (m: BancoMatch) => m.result !== null;

/** What one seat sees: its own house whole; of the others, what free play shows of a rival. */
export interface BancoView {
  kind: 'banco-online-view';
  seat: number;
  house: GameState;
  table: { seat: number; name: string; netWorth: number; out: boolean; ended: boolean; computer: boolean }[];
  /** This seat's own week is in. */
  ended: boolean;
  result: Standing[] | null;
}

export function viewBanco(m: BancoMatch, seat: number): BancoView {
  // The house's own dice stay in its view: they draw only its own orders' ids and rolls, exactly as
  // in a single-player save, and the browser needs them to show an order as the server will apply it.
  // The world's dice (`m.rngSeed`) are never shown.
  return {
    kind: 'banco-online-view',
    seat,
    house: m.houses[seat],
    table: m.houses.map((h, i) => ({
      seat: i,
      name: h.name ?? `House ${i + 1}`,
      netWorth: Math.round(playerNetWorth(h)),
      out: h.insolvent,
      ended: m.ended[i] || m.computer[i] || h.insolvent,
      computer: m.computer[i],
    })),
    ended: !waitsOn(m, seat),
    result: m.result,
  };
}
