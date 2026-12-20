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
 * Visibility itself is not stored. It is derived from the state every time it is asked for, so an
 * older save simply has no `fog` switch and everything stays visible, and a replay cannot drift. The
 * sight rule is symmetric by construction (a distance between two ships is the same measured from
 * either end); the agent and home-port rules are not, by design.
 *
 * Memory is stored (session 21): what each captain last saw of each rival ship (`Captain.sightings`)
 * and each port her ships have lain at, with its prices then (`Captain.visited`). `rememberSea`
 * writes both after every accepted action, only while the fog is in force; with it off nothing is
 * written, so games without fog keep exactly the shape and bytes they had. Rounds only, no clock.
 * It cannot be derived from the log instead, because the log is trimmed to `LOG_LIMIT`.
 */
import { HOME_PORT, PORT_BY_ID, distanceBetween } from './content';
import { FOG_SIGHT } from './rules';
import { livePrice } from './voyage';
import type { CaptainId, GameState, GoodId, PortId, PortVisit, Ship, ShipId, Sighting } from './types';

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

// ---------------------------------------------------------------------------
// Memory: what a captain last saw
// ---------------------------------------------------------------------------

/**
 * AUTHORED — the most rival ships one captain remembers. A table holds at most five rivals of three
 * ships (`MAX_CAPTAINS` 6, `MAX_SHIPS` 3), so 15 is never reached in a legal game; the cap is a bound
 * on a malformed or future save, not a rule anyone meets. Over the cap the oldest sightings go first.
 */
export const SIGHTINGS_CAP = 15;

/** A ship as a lookout sees her now. */
function sightingOf(ship: Ship, round: number): Sighting {
  const out: Sighting = { round, location: ship.location, hold: ship.hold.map(l => l.good) };
  const v = ship.voyage;
  if (ship.location === null && v && v.route.length > 0) {
    const length = Math.max(0, v.legDistance);
    out.legFrom = v.legFrom;
    out.legTo = v.route[0];
    out.legDistance = length;
    out.legMade = Math.min(length, Math.max(0, length - v.legRemaining));
    out.bound = v.route[v.route.length - 1];
  }
  return out;
}

const sameSighting = (a: Sighting | undefined, b: Sighting): boolean =>
  !!a &&
  a.round === b.round &&
  a.location === b.location &&
  a.legFrom === b.legFrom &&
  a.legTo === b.legTo &&
  a.legDistance === b.legDistance &&
  a.legMade === b.legMade &&
  a.bound === b.bound &&
  a.hold.length === b.hold.length &&
  a.hold.every((g, i) => g === b.hold[i]);

/** The quay's prices for the goods a port supplies, as anyone standing on it would read them. */
function quayPrices(state: GameState, port: PortId): Record<GoodId, number> {
  const prices: Record<GoodId, number> = {};
  for (const good of PORT_BY_ID[port]?.supplies ?? []) prices[good] = livePrice(state, port, good);
  return prices;
}

const sameVisit = (a: PortVisit | undefined, b: PortVisit): boolean =>
  !!a &&
  a.round === b.round &&
  Object.keys(b.prices).length === Object.keys(a.prices).length &&
  Object.entries(b.prices).every(([g, p]) => a.prices[g] === p);

/**
 * Brings every captain's memory up to date with what she can see now. Pure; returns the same state
 * when the fog is not in force or nothing new was seen, so a game without fog never gains a field.
 * Called by the reducer after every accepted action, and after a computer turn hands the seat on.
 */
export function rememberSea(state: GameState): GameState {
  if (!fogOn(state)) return state;
  const shipIds = new Set(state.ships.map(sh => sh.id));
  let changed = false;
  const captains = state.captains.map(c => {
    const seen = visibleTo(state, c.id)!;
    let sightings = c.sightings;
    let touched = false;
    for (const ship of state.ships) {
      if (ship.ownerId === c.id || !seen.has(ship.id)) continue;
      const rec = sightingOf(ship, state.round);
      if (sameSighting(sightings?.[ship.id], rec)) continue;
      sightings = { ...(sightings ?? {}), [ship.id]: rec };
      touched = true;
    }
    if (sightings) {
      // A ship sold back to the yard is gone from the table, which is public (the log says so).
      let ids = Object.keys(sightings).filter(id => shipIds.has(id));
      if (ids.length > SIGHTINGS_CAP) {
        const s0 = sightings;
        const keep = new Set(
          [...ids].sort((a, b) => s0[b].round - s0[a].round || (a < b ? -1 : 1)).slice(0, SIGHTINGS_CAP),
        );
        ids = ids.filter(id => keep.has(id));
      }
      if (ids.length !== Object.keys(sightings).length) {
        const s0 = sightings;
        sightings = Object.fromEntries(ids.map(id => [id, s0[id]]));
        touched = true;
      }
    }
    let visited = c.visited;
    for (const ship of state.ships) {
      if (ship.ownerId !== c.id || ship.location === null) continue;
      const visit: PortVisit = { round: state.round, prices: quayPrices(state, ship.location) };
      if (sameVisit(visited?.[ship.location], visit)) continue;
      visited = { ...(visited ?? {}), [ship.location]: visit };
      touched = true;
    }
    if (!touched) return c;
    changed = true;
    return { ...c, ...(sightings ? { sightings } : {}), ...(visited ? { visited } : {}) };
  });
  return changed ? { ...state, captains } : state;
}

/** A remembered rival ship: the sighting, and whose she is. */
export interface LastSighting extends Sighting {
  shipId: ShipId;
  ownerId: CaptainId;
}

/**
 * Where `viewerId` last saw each rival ship she cannot see now, newest first (ties by ship id).
 * Empty when the fog is not in force (every ship is visible, so there is nothing to remember) and
 * for a ship she has never seen. For the chart's ghosts and the intel card.
 */
export function lastSightings(state: GameState, viewerId: string): LastSighting[] {
  const seen = visibleTo(state, viewerId);
  if (seen === null) return [];
  const memory = state.captains.find(c => c.id === viewerId)?.sightings;
  if (!memory) return [];
  const out: LastSighting[] = [];
  for (const ship of state.ships) {
    if (ship.ownerId === viewerId || seen.has(ship.id)) continue;
    const rec = memory[ship.id];
    if (rec) out.push({ ...rec, hold: [...rec.hold], shipId: ship.id, ownerId: ship.ownerId });
  }
  return out.sort((a, b) => b.round - a.round || (a.shipId < b.shipId ? -1 : 1));
}

/**
 * What `viewerId` remembers of a port: the round one of her ships last lay there and the quay's
 * prices then (goods it supplies), or null when she has never been there or the fog is not in force
 * (prices are then known everywhere). A port one of her ships lies at now reads as this round.
 */
export function portMemory(
  state: GameState,
  viewerId: string,
  portId: PortId,
): { round: number; prices: Record<GoodId, number> } | null {
  if (!fogOn(state)) return null;
  const visit = state.captains.find(c => c.id === viewerId)?.visited?.[portId];
  return visit ? { round: visit.round, prices: { ...visit.prices } } : null;
}
