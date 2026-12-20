/**
 * Fog of the sea: who can see which ship. Pure.
 *
 * With the `fog` rule in force, a captain sees a rival's ship only:
 *
 *  - within `FOG_SIGHT` sail points of one of her own ships, measured along the chart's legs, so a
 *    ship at sea sees along her lane and into the ports at either end of it;
 *  - docked at a port where she keeps an agent (his whole job is knowing who is on the quay);
 *  - docked at the home port, whose shipping news every owner reads.
 *
 * Everything else about an unseen ship (where she is, what is in her hold, where she is bound) is
 * hidden from that captain: the chart and the HUD hide it from a human, and the computer captains
 * read rivals only through `visibleTo`, so they play under the same fog. Shares, cash, commissions
 * and the log stay public, as they are on the board.
 *
 * Nothing here is stored. Visibility is derived from the state every time it is asked for, so there
 * is no field to migrate, an older save simply has no `fog` switch and everything stays visible, and
 * a replay cannot drift. The sight rule is symmetric by construction (a distance between two ships is
 * the same measured from either end); the agent and home-port rules are not, by design.
 */
import { HOME_PORT, distanceBetween } from './content';
import { FOG_SIGHT } from './rules';
import type { GameState, PortId, Ship } from './types';

/** True when the fog rule is in force now (the plan has it, and its era has arrived). */
export function fogOn(state: GameState): boolean {
  return state.hazards?.fog === true;
}

/** Where a ship is, as the one or two ports she can be measured from and the points to each. */
function anchors(ship: Ship): [PortId, number][] {
  if (ship.location !== null) return [[ship.location, 0]];
  const v = ship.voyage;
  if (!v || v.route.length === 0) return [];
  const length = Math.max(0, v.legDistance);
  const made = Math.min(length, Math.max(0, length - v.legRemaining));
  return [
    [v.legFrom, made],
    [v.route[0], length - made],
  ];
}

/** Her position along her current leg, measured from the leg's alphabetically first port. */
function alongLeg(ship: Ship): { key: string; at: number } | null {
  const v = ship.voyage;
  if (ship.location !== null || !v || v.route.length === 0) return null;
  const a = v.legFrom;
  const b = v.route[0];
  const length = Math.max(0, v.legDistance);
  const made = Math.min(length, Math.max(0, length - v.legRemaining));
  return a < b ? { key: `${a}|${b}`, at: made } : { key: `${b}|${a}`, at: length - made };
}

/**
 * Sail points between two ships along the chart: through the ports at either end of each one's leg,
 * or straight along the water when both are on the same leg. Infinity when either is nowhere (a ship
 * always has a position in a live game; the guard is for a malformed save).
 */
export function sightDistance(a: Ship, b: Ship): number {
  let best = Infinity;
  const ea = anchors(a);
  const eb = anchors(b);
  for (const [pa, ca] of ea) {
    for (const [pb, cb] of eb) {
      const d = pa === pb ? 0 : distanceBetween(pa, pb);
      if (ca + d + cb < best) best = ca + d + cb;
    }
  }
  const la = alongLeg(a);
  const lb = alongLeg(b);
  if (la && lb && la.key === lb.key) best = Math.min(best, Math.abs(la.at - lb.at));
  return best;
}

/** Within lookout range of each other. Symmetric. */
export const withinSight = (a: Ship, b: Ship): boolean => sightDistance(a, b) <= FOG_SIGHT;

// Visibility is asked for many times on one state (the AI scores every card against every rival),
// and states are never mutated, so it is worked out once per state and viewer. A WeakMap keeps no
// state alive and reads no clock: the answer is the same with or without it.
const cache = new WeakMap<GameState, Map<string, ReadonlySet<string>>>();

function compute(state: GameState, viewerId: string): ReadonlySet<string> {
  const mine = state.ships.filter(sh => sh.ownerId === viewerId);
  const agents = new Set(state.captains.find(c => c.id === viewerId)?.agents ?? []);
  const seen = new Set<string>(mine.map(sh => sh.id));
  for (const ship of state.ships) {
    if (seen.has(ship.id)) continue;
    const docked = ship.location;
    if (docked !== null && (docked === HOME_PORT || agents.has(docked))) {
      seen.add(ship.id);
      continue;
    }
    if (mine.some(own => withinSight(own, ship))) seen.add(ship.id);
  }
  return seen;
}

/**
 * The ships this captain can see, as a read-only set shared between callers of the same state, or
 * null when the fog is not in force (everything visible). For the sim's own readers (the AI); the UI
 * goes through `visibleShipIds`, which hands out a copy.
 */
export function visibleTo(state: GameState, viewerId: string): ReadonlySet<string> | null {
  if (!fogOn(state)) return null;
  let byViewer = cache.get(state);
  if (!byViewer) {
    byViewer = new Map();
    cache.set(state, byViewer);
  }
  let seen = byViewer.get(viewerId);
  if (!seen) {
    seen = compute(state, viewerId);
    byViewer.set(viewerId, seen);
  }
  return seen;
}

/**
 * The ids of every ship `viewerId` can see, her own always among them, or null when the fog is off
 * or has not yet arrived in this game's eras, meaning every ship is visible.
 */
export function visibleShipIds(state: GameState, viewerId: string): Set<string> | null {
  const seen = visibleTo(state, viewerId);
  return seen === null ? null : new Set(seen);
}

/** Can `viewerId` see this ship now? Always true with the fog off, and always for her own. */
export function seesShip(state: GameState, viewerId: string, shipId: string): boolean {
  const seen = visibleTo(state, viewerId);
  return seen === null || seen.has(shipId);
}
