/**
 * Where things are on the chart, for the HUD (minimap dots, jumping the chart, the alert feed).
 * Presentation only: reads the state, never changes it.
 */
import { PORT_POINTS, VB_WIDTH, pointOnLeg, type Point } from '../../sim/geography';
import type { Ship } from '../../sim/types';

/**
 * A ship's chart position: her berth, or how far along her current leg she has come. At sea she
 * sits that share of the way along the leg's drawn course (`pointOnLeg`, round the capes, as the
 * chart places her), not on the straight line between the ports, which crosses land. The course is
 * unwrapped from her last port, so x is folded back onto the sheet.
 */
export function shipPoint(ship: Ship): Point | null {
  if (ship.location) return PORT_POINTS[ship.location] ?? null;
  const v = ship.voyage;
  if (!v || v.route.length === 0) return null;
  if (!PORT_POINTS[v.legFrom] || !PORT_POINTS[v.route[0]]) return null;
  const done = v.legDistance > 0 ? 1 - v.legRemaining / v.legDistance : 0;
  const at = pointOnLeg(v.legFrom, v.route[0], done);
  const x = ((at.x % VB_WIDTH) + VB_WIDTH) % VB_WIDTH;
  return { x, y: at.y };
}
