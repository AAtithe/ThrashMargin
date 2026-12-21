/**
 * Contested quays: a port has only so many berths. Pure. AUTHORED (design bible §8.2).
 *
 * With the `contested` rule in force:
 *
 *  - Each port has `berthsAt(port)` berths: three at the great ports, two elsewhere, and the home
 *    port has no limit (every fleet starts there and every new hull is launched there).
 *  - A ship arriving at a full quay anchors in the roads (`Ship.roads`). She lies at the port, but
 *    can neither load nor land, repair, fit out or be sold until she has a berth. At the start of her
 *    owner's next turn she takes one if one is free.
 *  - Or she bids (`BID_BERTH`): at least the harbour price, `berthPrice`, which rises with the
 *    number of ships waiting there, paid to the bank, to take the berth of the ship that has lain
 *    longest at that quay without trading. A ship that loaded or landed there within her owner's
 *    last turn cannot be displaced, nor can the bidder's own ships. The displaced ship goes to the
 *    roads, and berths again as any waiting ship does. Ties go to seat order, then ship id.
 *  - Ships already lying at a port when the rule comes into play keep their berths, even past the
 *    quay's count: no ship is put out by the calendar. They have no berthing turn, so they count as
 *    having lain longest, and are the first a bidder can displace.
 *
 * Nothing here changes a game without the rule: every reader is false or empty when it is off, and
 * the fields (`roads`, `roadsTurn`, `berthedTurn`, `lastTradedTurn`) are only ever written while it
 * is on. `roadsTurn` (session 22) is the turn she anchored, for the AI's patience and the HUD.
 */
import { HOME_PORT } from './content';
import { visibleTo } from './fog';
import { atWharf, wharfFree } from './upgrades';
import type { GameState, PortId, Ship } from './types';

/** True when contested quays are in force now (the plan has them, and their era has arrived). */
export const contestedOn = (state: GameState): boolean => state.hazards?.contested === true;

/**
 * AUTHORED — the great ports, with three berths; the bible's list. Everywhere else has two. These
 * are the seven ports that handled most of the period's deep-water tonnage, and the ones the
 * commissions name most often, so they are where a quay fills.
 */
export const GREAT_PORTS: readonly PortId[] = ['london', 'liverpool', 'hong_kong', 'shanghai', 'bombay', 'calcutta', 'new_york'];
export const GREAT_PORT_BERTHS = 3;
export const PORT_BERTHS = 2;

/**
 * AUTHORED — the harbour price: `BERTH_PRICE_BASE` plus `BERTH_PRICE_STEP` for every ship waiting
 * in the roads there, the bidder included, so a lone waiter pays £35 (the bible's example). Set
 * against the game's money: a lot costs £20 to £60 and a first-home landing pays four times its
 * card, so taking a berth to land a commission always pays, while taking one to load a single
 * speculative lot rarely does. Two or three ships waiting make it a real decision.
 */
export const BERTH_PRICE_BASE = 25;
export const BERTH_PRICE_STEP = 10;

/** How many berths a port has. Infinity at the home port. */
export function berthsAt(port: PortId): number {
  if (port === HOME_PORT) return Infinity;
  return GREAT_PORTS.includes(port) ? GREAT_PORT_BERTHS : PORT_BERTHS;
}

/** At a quay and at a berth: free to trade. False at sea and in the roads. */
export const atBerth = (ship: Ship): boolean => ship.location !== null && !ship.roads;

/** The ships lying at berths in a port, in table order. */
export const berthedAt = (state: GameState, port: PortId): Ship[] =>
  state.ships.filter(sh => sh.location === port && !sh.roads);

/** The ships waiting in a port's roads, in table order. */
export const waitingAt = (state: GameState, port: PortId): Ship[] =>
  state.ships.filter(sh => sh.location === port && sh.roads === true);

/**
 * The ships taking the quay's own berths: those berthed, less any lying at their owner's private
 * wharf (port upgrades, `sim/upgrades.ts`), which counts against no berth. Without wharves, exactly
 * `berthedAt`.
 */
export const publicBerthed = (state: GameState, port: PortId): Ship[] =>
  berthedAt(state, port).filter(sh => !atWharf(state, sh));

/** Is every berth at this port taken (not counting `exceptShipId`)? Never at the home port. */
export function quayFull(state: GameState, port: PortId, exceptShipId?: string): boolean {
  const cap = berthsAt(port);
  if (cap === Infinity) return false;
  return publicBerthed(state, port).filter(sh => sh.id !== exceptShipId).length >= cap;
}

/**
 * Must this ship (just arrived, or waiting) lie in the roads? Only when the quay is full and her
 * owner has no wharf of her own standing empty there.
 */
export const mustAnchor = (state: GameState, ship: Ship, port: PortId): boolean =>
  quayFull(state, port, ship.id) && !wharfFree(state, ship.ownerId, port, ship.id);

/** The harbour price at a port now, for a ship already waiting there. */
export function berthPrice(state: GameState, port: PortId): number {
  return BERTH_PRICE_BASE + BERTH_PRICE_STEP * Math.max(1, waitingAt(state, port).length);
}

/**
 * Loaded or landed at this quay within her owner's last turn: one full table round of turns, so it
 * covers "this turn or last" whoever is asking.
 */
export function recentlyTraded(state: GameState, ship: Ship): boolean {
  const t = ship.lastTradedTurn;
  if (t === undefined) return false;
  if (ship.berthedTurn !== undefined && t < ship.berthedTurn) return false; // traded at another quay
  return state.turn - t <= state.captains.length;
}

/** The turn from which she has lain idle at her quay: her last trade there, or her berthing. */
function idleSince(ship: Ship): number {
  const berthed = ship.berthedTurn ?? -Infinity;
  const traded = ship.lastTradedTurn ?? -Infinity;
  return Math.max(berthed, traded);
}

/**
 * The ship a bid from `shipId` would put out to the roads: at her port, berthed, not hers, not
 * recently trading, lain longest idle; ties to seat order, then ship id. Null when there is none.
 */
export function berthTarget(state: GameState, shipId: string): Ship | null {
  const ship = state.ships.find(sh => sh.id === shipId);
  if (!ship || ship.location === null || !ship.roads) return null;
  const seat = (id: string) => state.captains.findIndex(c => c.id === id);
  // A ship at her owner's wharf is immune: she holds no berth of the quay's to take.
  const candidates = publicBerthed(state, ship.location).filter(
    sh => sh.ownerId !== ship.ownerId && !recentlyTraded(state, sh),
  );
  candidates.sort(
    (a, b) => idleSince(a) - idleSince(b) || seat(a.ownerId) - seat(b.ownerId) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return candidates[0] ?? null;
}

/**
 * Why `shipId` cannot bid for a berth now, in words for a disabled button, or null when she can
 * (at the harbour price). Ownership and the turn phase are the reducer's business, not this.
 */
export function bidRefusal(state: GameState, shipId: string): string | null {
  if (!contestedOn(state)) return 'Contested quays are not in play';
  const ship = state.ships.find(sh => sh.id === shipId);
  if (!ship) return 'No such ship';
  if (ship.location === null) return 'She is at sea';
  if (!ship.roads) return 'She already has a berth';
  if (!berthTarget(state, shipId)) return 'Every ship at the quay is hers or has traded this round';
  const owner = state.captains.find(c => c.id === ship.ownerId);
  const price = berthPrice(state, ship.location);
  if (!owner || owner.cash < price) return `The harbour price is £${price}`;
  return null;
}

/**
 * How a port's quay looks to `viewerId`: its berths, and the ships she can see lying at its berths
 * and in its roads (her own always; under fog of the sea only rivals she can see, so a computer
 * captain planning by it knows no more than a human at the chart). `full` when every berth she can
 * see is taken; `rivalsWaiting` counts other captains' ships already in the roads, a queue ahead of
 * her. Never full at the home port. `ownBerth` (port upgrades) when she has a wharf here standing
 * empty, so a full quay costs her nothing. For the AI's planning and the port's hover card.
 */
export function quayOutlook(
  state: GameState,
  port: PortId,
  viewerId: string,
): { berths: number; berthed: number; waiting: number; rivalsWaiting: number; full: boolean; ownBerth: boolean } {
  const seen = visibleTo(state, viewerId);
  const sees = (sh: Ship) => seen === null || sh.ownerId === viewerId || seen.has(sh.id);
  const berths = berthsAt(port);
  const berthed = publicBerthed(state, port).filter(sees).length;
  const queue = waitingAt(state, port).filter(sees);
  return {
    berths,
    berthed,
    waiting: queue.length,
    rivalsWaiting: queue.filter(sh => sh.ownerId !== viewerId).length,
    full: berths !== Infinity && berthed >= berths,
    ownBerth: wharfFree(state, viewerId, port),
  };
}

/** Turns of her owner's she has lain in the roads (0 when not in the roads, or with no record). */
export function turnsInRoads(state: GameState, ship: Ship): number {
  if (!ship.roads || ship.roadsTurn === undefined) return 0;
  return Math.floor((state.turn - ship.roadsTurn) / Math.max(1, state.captains.length));
}
