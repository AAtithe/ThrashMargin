/**
 * Fog of the sea, the HUD's side (tea-race-element-design.md 8.1). The rule lives in the sim
 * (`fogOn`, `visibleShipIds`, `seesShip`); this file only decides what the screen around the chart
 * may show the captain at the helm: which rival ships the minimap draws, which log lines the alert
 * feed and the chronicle print, and what the replay of the rivals' turns says.
 *
 * Presentation only, and conservative: with fog off (or no human viewer) every function returns its
 * input untouched, so a game without the rule renders exactly as before.
 */
import { useMemo } from 'react';
import { HOME_PORT } from '../../sim/content';
import type { GameState, GoodId, LogEntry, LogKind, PortId, Ship } from '../../sim/types';
import * as rule from '../../sim/fog';
import { FOG_SIGHT } from '../../sim/rules';
import { portInText } from './geo';
import { PORT_POINTS, VB_WIDTH, wrapDx, type Point } from '../../sim/geography';

/** Sight in sail points: the rules' own lookout range. */
const SIGHT_DEFAULT = FOG_SIGHT;

export interface FogView {
  /** Whether the rule is in force in this game. */
  on: boolean;
  /** The ships the viewer can see, or null when every ship is visible. */
  visible: Set<string> | null;
  /** Ports the viewer watches: where she has a ship or an agent, and her home port. */
  sightPorts: PortId[];
  /** How far her ships see, in sail points. */
  sightRadius: number;
}

const OPEN: FogView = { on: false, visible: null, sightPorts: [], sightRadius: SIGHT_DEFAULT };

/**
 * The fog as the viewer sees it on `state` (the real state, or a replay frame). Memoised on the state
 * object, which the pure reducer replaces on every change.
 */
export function useFogView(state: GameState | null, viewerId: string | null): FogView {
  return useMemo(() => fogViewOf(state, viewerId), [state, viewerId]);
}

/** The same, outside a component (the replay groups its frames with it). Pure. */
export function fogViewOf(state: GameState | null, viewerId: string | null): FogView {
  if (!state || !viewerId || !rule.fogOn(state)) return OPEN;
  const visible = rule.visibleShipIds(state, viewerId);
  const me = state.captains.find(c => c.id === viewerId);
  const ports = new Set<PortId>([HOME_PORT]);
  for (const sh of state.ships) if (sh.ownerId === viewerId && sh.location) ports.add(sh.location);
  for (const p of me?.agents ?? []) ports.add(p);
  return { on: true, visible, sightPorts: [...ports], sightRadius: SIGHT_DEFAULT };
}

/** Whether the viewer may see this ship: her own, or a rival in sight. */
export function shipSeen(fog: FogView, ship: Ship, viewerId: string | null): boolean {
  return !fog.visible || ship.ownerId === viewerId || fog.visible.has(ship.id);
}

export function seenShips(fog: FogView, ships: Ship[], viewerId: string | null): Ship[] {
  return fog.visible ? ships.filter(sh => shipSeen(fog, sh, viewerId)) : ships;
}

/** Lines that say where a ship is, or what she carries: hidden when she is a rival out of sight. */
const POSITIONAL: Set<LogKind> = new Set(['sail', 'arrive', 'buy', 'storm', 'piracy', 'crackOn', 'repair', 'encounter', 'fitting', 'escort', 'warehouse']);

/*
 * Port upgrades (8.4): a `warehouse` line (a lot put ashore or taken aboard) says where her ship lies,
 * so it is positional like a lading line and filtered above. Building a warehouse or wharf (an `agent`
 * line) is public, as hiring the agent was: establishments are counting houses, not ships.
 */

/**
 * Escorts and privateers (8.3). An `escort` line is positional (hired, it says she has just cleared
 * port; beaten off, that she is in pirate water), so it is filtered above like the others. A raid is
 * public (the sim's line names both ships, and the rule says so), so it is never filtered. A letter of
 * marque is public too, but the sim's line is a `fitting` that names her port: for a rival ship out of
 * sight the feed keeps the fact and drops the place, "Capt. X holds a letter of marque".
 */
export function isMarqueLine(e: LogEntry): boolean {
  return e.kind === 'fitting' && e.data?.fitting === 'marque';
}

/** The rival ship a line is about, by her name in the sentence (the longest name that matches). */
function shipNamed(entry: LogEntry, ships: Ship[]): Ship | null {
  let best: Ship | null = null;
  for (const sh of ships) {
    if (sh.ownerId !== entry.captainId || !entry.text.includes(sh.name)) continue;
    if (!best || sh.name.length > best.name.length) best = sh;
  }
  return best;
}

/**
 * The log as the viewer may read it under fog. A rival's line that places one of her ships (sailed,
 * arrived, loaded, met a storm or pirates) is kept only if that ship is in sight now, or the line
 * names a port the viewer watches. Everything public (commissions filled, shares, cash, events) stays.
 * The sim writes no vaguer line ("a sail was reported off..."), so a hidden line is simply dropped.
 */
export function fogLog(fog: FogView, log: LogEntry[], ships: Ship[], viewerId: string | null, captains?: { id: string; name: string }[]): LogEntry[] {
  if (!fog.visible) return log;
  const watched = new Set(fog.sightPorts);
  let changed = false;
  const out: LogEntry[] = [];
  for (const e of log) {
    if (!e.captainId || e.captainId === viewerId || !POSITIONAL.has(e.kind)) {
      out.push(e);
      continue;
    }
    const ship = shipNamed(e, ships);
    const port = portInText(e.text);
    if (!ship || fog.visible.has(ship.id) || (!!port && watched.has(port))) {
      out.push(e);
      continue;
    }
    changed = true;
    if (isMarqueLine(e)) {
      // Public, without the place: the captain holds a letter (and the ship carries it, which the
      // chart's swallow-tail would show if she were in sight).
      const who = captains?.find(c => c.id === e.captainId)?.name ?? 'A rival';
      out.push({ ...e, text: `${who} holds a letter of marque.` });
    }
  }
  return changed ? out : log;
}

/**
 * What the replay bar may say about one of the rivals' steps. A step by a ship out of sight is told
 * without her name, her port or her cargo: "A ship moves out of sight." (the bar and the feed name the
 * captain beside it). Rolls and the
 * counting house (public) are told as they are.
 */
export function fogNarration(fog: FogView, text: string, action: { type: string; shipId?: string }, viewerId: string | null, ships: Ship[]): { text: string; hidden: boolean } {
  if (!fog.visible) return { text, hidden: false };
  const shipId = action.shipId;
  if (!shipId) return { text, hidden: false };
  const ship = ships.find(sh => sh.id === shipId);
  if (!ship || shipSeen(fog, ship, viewerId)) return { text, hidden: false };
  const port = portInText(text);
  if (port && fog.sightPorts.includes(port)) return { text, hidden: false };
  return { text: action.type === 'SAIL_TO' ? 'A ship puts to sea out of sight.' : 'A ship moves out of sight.', hidden: true };
}

/**
 * A rival ship where the viewer last saw her (fog memory), for the chart and the minimap. Agreed with
 * the chart's side (MapView's `ghosts` prop): `at` is a point on the chart for a ship last seen at sea,
 * or the port she lay at.
 */
export interface Ghost {
  shipId: string;
  captainId: string;
  at: { x: number; y: number } | { portId: PortId };
  /** The round she was last seen. */
  round: number;
  /** Overrides the chart's "R7" round tag (MapView); not set by the HUD. */
  label?: string;
  /** Her name, for the minimap's title and the rival fleets panel. */
  name?: string;
  /** What she carried and where she was bound when seen. */
  cargo?: GoodId[];
  destination?: PortId | null;
}

export function ghostPoint(g: Ghost): Point | null {
  return 'portId' in g.at ? PORT_POINTS[g.at.portId] ?? null : g.at;
}

/** A point along a remembered leg, the short way round the date line (as `shipPoint` does). */
function legPoint(from: PortId, to: PortId, made: number, length: number): Point | null {
  const a = PORT_POINTS[from];
  const b = PORT_POINTS[to];
  if (!a || !b) return null;
  const done = length > 0 ? Math.min(1, Math.max(0, made / length)) : 0;
  let x = a.x + wrapDx(a.x, b.x) * done;
  if (x < 0) x += VB_WIDTH;
  if (x >= VB_WIDTH) x -= VB_WIDTH;
  return { x, y: a.y + (b.y - a.y) * done };
}

/**
 * Every rival ship out of the viewer's sight where she last saw her (`lastSightings`, sim/fog.ts),
 * newest first, or null when the fog is not in force. Nothing here reads an unseen ship's live fields
 * except her name, which is public (the log prints it).
 */
export function ghostsOf(state: GameState | null, viewerId: string | null): Ghost[] | null {
  if (!state || !viewerId || !rule.fogOn(state)) return null;
  const out: Ghost[] = [];
  for (const s of rule.lastSightings(state, viewerId)) {
    let at: Ghost['at'] | null = null;
    if (s.location) at = { portId: s.location };
    else if (s.legFrom && s.legTo) at = legPoint(s.legFrom, s.legTo, s.legMade ?? 0, s.legDistance ?? 0);
    if (!at) continue;
    out.push({
      shipId: s.shipId,
      captainId: s.ownerId,
      at,
      round: s.round,
      name: state.ships.find(sh => sh.id === s.shipId)?.name,
      cargo: s.hold,
      destination: s.location ? null : s.bound ?? s.legTo ?? null,
    });
  }
  return out;
}

/**
 * What the rival fleets panel (RivalFleets' `lastSeen` prop) prints for a ship out of sight, by ship
 * id: the round of the sighting, the port she lay at (null at sea), her hold then, where she was bound.
 */
export type LastSeen = Record<string, { round: number; port: PortId | null; cargo: GoodId[]; bound: PortId | null }>;

export function lastSeenOf(state: GameState | null, viewerId: string | null): LastSeen | null {
  if (!state || !viewerId || !rule.fogOn(state)) return null;
  const out: LastSeen = {};
  for (const s of rule.lastSightings(state, viewerId)) {
    out[s.shipId] = { round: s.round, port: s.location, cargo: [...s.hold], bound: s.location ? null : s.bound ?? s.legTo ?? null };
  }
  return out;
}

/** The ports whose names the chart draws at full strength under fog: visited or watched now. Null with fog off. */
export function visitedPortsOf(state: GameState | null, viewerId: string | null, fog: FogView): Set<string> | null {
  if (!state || !viewerId || !fog.on) return null;
  const visited = state.captains.find(c => c.id === viewerId)?.visited;
  return new Set<string>([...Object.keys(visited ?? {}), ...fog.sightPorts]);
}

/**
 * The round of the prices the viewer knows at a port: null when she watches it now (a ship or an
 * agent there, or the home port: live prices) or has never been there, else the round of her last
 * visit (`portMemory`).
 */
export function portRoundSeenOf(state: GameState | null, viewerId: string | null, fog: FogView): (portId: PortId) => number | null {
  if (!state || !viewerId || !fog.on) return () => null;
  const watched = new Set(fog.sightPorts);
  return portId => (watched.has(portId) ? null : rule.portMemory(state, viewerId, portId)?.round ?? null);
}
