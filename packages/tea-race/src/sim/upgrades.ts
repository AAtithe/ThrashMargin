/**
 * Port upgrades: an agent grows into an establishment. Pure. AUTHORED (design bible §8.4).
 *
 * Not a second system beside port agents (`sim/agents.ts`) but the same one carried further. With
 * the `portUpgrades` rule in force (and `agents`, which it builds on), a port where a captain keeps
 * an agent has three tiers:
 *
 *  1. **Agent**, as now: cheaper lading, a better sale, sight of the quay under fog.
 *  2. **Warehouse** (`UPGRADE_PORT` at an agent's port): room ashore for `WAREHOUSE_LOTS` lots.
 *     `STORE_CARGO` puts a lot from a ship at that quay into it and `TAKE_CARGO` loads one back. A
 *     lot ashore is the same lot, `paid`, `boughtOnTurn` and all, so freshness keeps running and a
 *     card pays on it exactly as if it had stayed aboard.
 *  3. **Wharf** (`UPGRADE_PORT` again): a private berth, immune to contested quays (one ship of hers
 *     lies at it, never counted among the quay's berths, never sent to the roads and never put out
 *     by a bid), and **early word**: commissions naming this port shown to her alone before they are
 *     posted (`earlyWord`). That is the one deliberate exception to "the board is public": the deck
 *     order is in every save, but only this reader, asked for her, ever shows it.
 *
 * Each upgrade costs its tier's price plus `ESTABLISHMENT_STEP` for every upgrade she already owns
 * anywhere (a wharf counts two: its warehouse and itself), so a rich captain pays more and more to
 * spread, as the bible asks ("prices rise per establishment owned").
 *
 * What it does not change: an upgrade gives no more sight under fog than the agent already gives
 * (his quay is a sight point; the bible gives a warehouse or wharf nothing more), it has nothing to
 * do with privateers, and without contested quays a wharf's berth does nothing. The warehouse's
 * contents are public, like holds and cash: the fog hides ships, not counting houses.
 *
 * Nothing here changes a game without the rule: every reader is 0, false or empty, and the fields
 * (`Captain.establishments`, `Captain.warehouse`) are only ever written while it is in force.
 */
import { PORT_BY_ID, portName } from './content';
import { parseCardKey } from './contracts';
import { slotsOf } from './rules';
import type { CargoLot, GameState, GoodId, PortId, Ship } from './types';

/** True when port upgrades are in force now: the plan has them, their era has come, and agents too. */
export const upgradesOn = (state: GameState): boolean =>
  state.hazards?.portUpgrades === true && state.hazards?.agents === true;

/**
 * AUTHORED — prices. An agent costs £220 (`AGENT_PRICE`). A warehouse, £150, is about the guns'
 * price: it pays for itself by saving two or three lots from the sea (a lot costs £20 to £60, and
 * the published rule forfeits all of it over the side) or by taking a spare lot off a hull that
 * then loads a card's cargo instead. A wharf, £180, is the dearer comfort: a berth that a bid (£35
 * and up, `BERTH_PRICE_BASE`) can never take, and a round's notice of the cards for one port.
 * `ESTABLISHMENT_STEP` £40 per upgrade already owned makes the second warehouse £190 and a
 * captain's fourth upgrade £270 or more: past what a ship's hold could ever save, so spreading
 * across the chart is a statement, not a reflex. Not tuned: the use and the balance are measured in
 * tea-race-design.md, session 23.
 */
export const WAREHOUSE_PRICE = 150;
export const WHARF_PRICE = 180;
export const ESTABLISHMENT_STEP = 40;

/** AUTHORED — the bible's warehouse: up to two lots ashore. */
export const WAREHOUSE_LOTS = 2;

/**
 * AUTHORED — early word reaches this many cards ahead of the draw pile. The bible asks for "one
 * round before they are dealt"; the deck deals at fills and expiries, not by the calendar, so the
 * round is turned into cards by measurement: four computer captains deal 0.37 cards a round in the
 * merchant's game and 0.49 in the full race (session 23, 150 games each), so the next card comes two
 * to three rounds after the last. Word of that one card alone is already at least a round's notice;
 * a second card would be four or five rounds, far more than the bible asks.
 */
export const EARLY_WORD_DRAWS = 1;

/** Tier names for the log and the UI. 0 is no agent at all. */
export const TIER_NAMES = ['none', 'agent', 'warehouse', 'wharf'] as const;
export type Tier = 0 | 1 | 2 | 3;

/** This captain's tier at a port: 0 no agent, 1 agent, 2 warehouse, 3 wharf. */
export function establishmentAt(state: GameState, captainId: string, port: PortId): Tier {
  if (!state.hazards?.agents) return 0;
  const captain = state.captains.find(c => c.id === captainId);
  if (!captain || !(captain.agents ?? []).includes(port)) return 0;
  if (!upgradesOn(state)) return 1;
  return captain.establishments?.[port] ?? 1;
}

/** Every port where she has a warehouse or wharf, with its tier, in the order she built them. */
export function establishmentsOf(state: GameState, captainId: string): { port: PortId; tier: 2 | 3 }[] {
  if (!upgradesOn(state)) return [];
  const captain = state.captains.find(c => c.id === captainId);
  return Object.entries(captain?.establishments ?? {}).map(([port, tier]) => ({ port, tier }));
}

/** Upgrades she owns anywhere: a warehouse counts one, a wharf two. */
export function upgradesOwned(state: GameState, captainId: string): number {
  return establishmentsOf(state, captainId).reduce((n, e) => n + (e.tier - 1), 0);
}

/** What her next upgrade at `port` would cost, or null when there is none to buy (no agent, or a wharf). */
export function upgradePrice(state: GameState, captainId: string, port: PortId): number | null {
  if (!upgradesOn(state)) return null;
  const tier = establishmentAt(state, captainId, port);
  if (tier !== 1 && tier !== 2) return null;
  return (tier === 1 ? WAREHOUSE_PRICE : WHARF_PRICE) + ESTABLISHMENT_STEP * upgradesOwned(state, captainId);
}

/**
 * Why she cannot upgrade at `port` now, in words for a disabled button, or null when she can. Whose
 * turn it is and the phase are the reducer's business.
 */
export function upgradeRefusal(state: GameState, captainId: string, port: PortId): string | null {
  if (!upgradesOn(state)) return 'Port upgrades are not in play';
  if (!PORT_BY_ID[port]) return 'No such port';
  const captain = state.captains.find(c => c.id === captainId);
  if (!captain) return 'No such captain';
  const tier = establishmentAt(state, captainId, port);
  if (tier === 0) return 'She needs an agent here first';
  if (tier === 3) return 'Her wharf here is already built';
  const price = upgradePrice(state, captainId, port)!;
  if (captain.cash < price) return `${tier === 1 ? 'A warehouse' : 'A wharf'} costs £${price}`;
  return null;
}

/** The lots in her warehouse at `port`, in the order they went in. Empty without one. */
export function warehouseAt(state: GameState, captainId: string, port: PortId): CargoLot[] {
  if (establishmentAt(state, captainId, port) < 2) return [];
  return state.captains.find(c => c.id === captainId)?.warehouse?.[port] ?? [];
}

/** Free room in her warehouse at `port` (0 without one). */
export function warehouseRoom(state: GameState, captainId: string, port: PortId): number {
  if (establishmentAt(state, captainId, port) < 2) return 0;
  return Math.max(0, WAREHOUSE_LOTS - warehouseAt(state, captainId, port).length);
}

/** Every lot she has ashore, anywhere, for her worth and the counting house. */
export function storedLots(state: GameState, captainId: string): { port: PortId; lot: CargoLot }[] {
  if (!upgradesOn(state)) return [];
  const captain = state.captains.find(c => c.id === captainId);
  return Object.entries(captain?.warehouse ?? {}).flatMap(([port, lots]) => lots.map(lot => ({ port, lot })));
}

/** Her ship's quay, if she lies at a berth there (or at her wharf): the ship's own checks for both. */
function quayOf(ship: Ship): PortId | null {
  return ship.location !== null && !ship.roads ? ship.location : null;
}

/**
 * Why this ship cannot put a lot of `good` ashore in her owner's warehouse now, or null. A struck
 * port's dockers move nothing, so this is refused there as lading is.
 */
export function storeRefusal(state: GameState, shipId: string, good: GoodId, struck = false): string | null {
  if (!upgradesOn(state)) return 'Port upgrades are not in play';
  const ship = state.ships.find(sh => sh.id === shipId);
  if (!ship) return 'No such ship';
  if (ship.location === null) return 'She is at sea';
  if (quayOf(ship) === null) return 'She is in the roads: no berth, no cargo';
  if (establishmentAt(state, ship.ownerId, ship.location) < 2) return 'No warehouse of hers here';
  if (struck) return 'The dockers are out';
  if (!ship.hold.some(l => l.good === good)) return 'She carries none';
  if (warehouseRoom(state, ship.ownerId, ship.location) === 0) return `The warehouse holds ${WAREHOUSE_LOTS} lots`;
  return null;
}

/** Why this ship cannot load a lot of `good` from her owner's warehouse now, or null. */
export function takeRefusal(state: GameState, shipId: string, good: GoodId, struck = false): string | null {
  if (!upgradesOn(state)) return 'Port upgrades are not in play';
  const ship = state.ships.find(sh => sh.id === shipId);
  if (!ship) return 'No such ship';
  if (ship.location === null) return 'She is at sea';
  if (quayOf(ship) === null) return 'She is in the roads: no berth, no cargo';
  if (establishmentAt(state, ship.ownerId, ship.location) < 2) return 'No warehouse of hers here';
  if (struck) return 'The dockers are out';
  if (!warehouseAt(state, ship.ownerId, ship.location).some(l => l.good === good)) return 'None in the warehouse';
  if (ship.hold.length >= slotsOf(ship.shipClass)) return 'Her hold is full';
  return null;
}

/** Does she have a wharf at `port`? */
export const hasWharf = (state: GameState, captainId: string, port: PortId): boolean =>
  establishmentAt(state, captainId, port) === 3;

/**
 * The ship of hers lying at her wharf at `port`: the first of her ships berthed there, in table
 * order (any of them can warp across to her own jetty, so which one is a convention, fixed so the
 * game replays). Null without a wharf or a ship.
 */
export function wharfShip(state: GameState, captainId: string, port: PortId): Ship | null {
  if (!hasWharf(state, captainId, port)) return null;
  return state.ships.find(sh => sh.ownerId === captainId && sh.location === port && !sh.roads) ?? null;
}

/** Is this ship lying at her owner's wharf? */
export const atWharf = (state: GameState, ship: Ship): boolean =>
  ship.location !== null && wharfShip(state, ship.ownerId, ship.location)?.id === ship.id;

/** Her wharf at `port` stands empty (not counting `exceptShipId`): a ship of hers arriving takes it. */
export function wharfFree(state: GameState, captainId: string, port: PortId, exceptShipId?: string): boolean {
  if (!hasWharf(state, captainId, port)) return false;
  return !state.ships.some(sh => sh.ownerId === captainId && sh.location === port && !sh.roads && sh.id !== exceptShipId);
}

/**
 * Early word: the commissions the deck will post next, as far as `EARLY_WORD_DRAWS` cards ahead,
 * that name a port where she has a wharf. In draw order, as the reducer would draw them now
 * (skipping cards already face up, as it does). For her eyes only: the UI asks for the viewer
 * alone, and no log line carries it. Empty in free play (no deck) and without the rule.
 */
export function earlyWord(state: GameState, captainId: string): { good: GoodId; destination: PortId; draw: number }[] {
  if (!upgradesOn(state) || state.rules !== 'classic') return [];
  const wharves = new Set(establishmentsOf(state, captainId).filter(e => e.tier === 3).map(e => e.port));
  if (wharves.size === 0) return [];
  const faceUp = new Set(state.contracts.map(c => `${c.good}|${c.destination}`));
  const out: { good: GoodId; destination: PortId; draw: number }[] = [];
  let draw = 0;
  for (const key of state.deck) {
    if (draw >= EARLY_WORD_DRAWS) break;
    const card = parseCardKey(key);
    if (!card || faceUp.has(`${card.good}|${card.destination}`)) continue;
    draw++;
    if (wharves.has(card.destination)) out.push({ ...card, draw });
  }
  return out;
}

/** The log's line when one is built. A solo game's human is "You", so the verb agrees. */
export const upgradeText = (name: string, port: PortId, tier: 2 | 3, price: number): string => {
  const builds = name === 'You' ? 'You build' : `${name} builds`;
  const own = name === 'You' ? 'your' : 'her';
  return tier === 2
    ? `${builds} a warehouse at ${portName(port)} for £${price}: room ashore for ${WAREHOUSE_LOTS} lots.`
    : `${builds} a wharf at ${portName(port)} for £${price}: a berth of ${own} own, and word of ` +
        `commissions for ${portName(port)} before they are posted.`;
};
