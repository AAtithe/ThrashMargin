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
import type { GameState, LogEntry, LogKind, PortId, Ship } from '../../sim/types';
import * as rule from '../../sim/fog';
import { FOG_SIGHT } from '../../sim/rules';
import { portInText } from './geo';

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
  return useMemo(() => {
    if (!state || !viewerId || !rule.fogOn(state)) return OPEN;
    const visible = rule.visibleShipIds(state, viewerId);
    const me = state.captains.find(c => c.id === viewerId);
    const ports = new Set<PortId>([HOME_PORT]);
    for (const sh of state.ships) if (sh.ownerId === viewerId && sh.location) ports.add(sh.location);
    for (const p of me?.agents ?? []) ports.add(p);
    const sight = SIGHT_DEFAULT;
    return { on: true, visible, sightPorts: [...ports], sightRadius: sight };
  }, [state, viewerId]);
}

/** Whether the viewer may see this ship: her own, or a rival in sight. */
export function shipSeen(fog: FogView, ship: Ship, viewerId: string | null): boolean {
  return !fog.visible || ship.ownerId === viewerId || fog.visible.has(ship.id);
}

export function seenShips(fog: FogView, ships: Ship[], viewerId: string | null): Ship[] {
  return fog.visible ? ships.filter(sh => shipSeen(fog, sh, viewerId)) : ships;
}

/** Lines that say where a ship is, or what she carries: hidden when she is a rival out of sight. */
const POSITIONAL: Set<LogKind> = new Set(['sail', 'arrive', 'buy', 'storm', 'piracy', 'crackOn', 'repair', 'encounter', 'fitting']);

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
export function fogLog(fog: FogView, log: LogEntry[], ships: Ship[], viewerId: string | null): LogEntry[] {
  if (!fog.visible) return log;
  const watched = new Set(fog.sightPorts);
  const out = log.filter(e => {
    if (!e.captainId || e.captainId === viewerId || !POSITIONAL.has(e.kind)) return true;
    const ship = shipNamed(e, ships);
    if (!ship) return true;
    if (fog.visible!.has(ship.id)) return true;
    const port = portInText(e.text);
    return !!port && watched.has(port);
  });
  return out.length === log.length ? log : out;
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
