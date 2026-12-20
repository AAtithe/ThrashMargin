/**
 * Where things are on the chart, for the HUD (minimap dots, jumping the chart, the alert feed).
 * Presentation only: reads the state, never changes it.
 */
import { PORTS } from '../../sim/content';
import { PORT_POINTS, VB_WIDTH, wrapDx, type Point } from '../../sim/geography';
import type { PortId, Ship } from '../../sim/types';

/** A ship's chart position: her berth, or how far along her current leg she has come. */
export function shipPoint(ship: Ship): Point | null {
  if (ship.location) return PORT_POINTS[ship.location] ?? null;
  const v = ship.voyage;
  if (!v || v.route.length === 0) return null;
  const a = PORT_POINTS[v.legFrom];
  const b = PORT_POINTS[v.route[0]];
  if (!a || !b) return null;
  const done = v.legDistance > 0 ? Math.min(1, Math.max(0, 1 - v.legRemaining / v.legDistance)) : 0;
  let x = a.x + wrapDx(a.x, b.x) * done;
  if (x < 0) x += VB_WIDTH;
  if (x >= VB_WIDTH) x -= VB_WIDTH;
  return { x, y: a.y + (b.y - a.y) * done };
}

/** Port names, longest first, so "Port Louis" is found before "Louis" would be. */
const NAMES = [...PORTS].sort((a, b) => b.name.length - a.name.length);

/** The first port named in a line of the log, if any: what the alert feed jumps the chart to. */
export function portInText(text: string): PortId | null {
  for (const p of NAMES) if (text.includes(p.name)) return p.id;
  return null;
}
