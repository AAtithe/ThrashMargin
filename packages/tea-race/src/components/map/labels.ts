import { PORTS } from '../../sim/content';
import { PORT_POINTS, VB_WIDTH } from '../../sim/geography';
import type { Ship } from '../../sim/types';

/**
 * Where each port's name goes, so that nothing on the chart sits on it.
 *
 * Every port has an authored side (`labelSide`). Ships are the obstacles that move: a fleet in port
 * fans out north-east of the quay, and a ship at sea can sit anywhere along a lane, often right on
 * a name. So each render the names are placed again: the authored side unless a ship (or her own
 * name, or a name already placed) covers it, then the next side in a sensible order, scored by how
 * much of the name would be hidden. A ship's own name that still lies on a port's name afterwards is
 * faded, and the port names are drawn above the ships, so a sprite can never hide one completely.
 *
 * All in chart units, at the current `lift` (the enlargement that keeps marks readable). Display
 * only: nothing here reads or writes the game.
 */

export type Side = 'n' | 's' | 'e' | 'w';
export type Anchor = 'start' | 'middle' | 'end';

export interface Box { x0: number; y0: number; x1: number; y1: number }

export interface PortLabel {
  side: Side;
  /** Offset of the text's anchor point from the port, already scaled by lift. */
  dx: number;
  dy: number;
  anchor: Anchor;
  /** The name's box relative to the port point (chart units). */
  box: Box;
  /** Characters drawn, for width estimates. */
  text: string;
}

export interface LabelLayout {
  ports: Record<string, PortLabel>;
  /** Ships whose own name should fade because it lies on a port's name. */
  fadedShipNames: Set<string>;
}

const OFFSET: Record<Side, [number, number]> = {
  n: [0, -14],
  s: [0, 20],
  e: [12, 5],
  w: [-12, 5],
};
const ANCHOR: Record<Side, Anchor> = { n: 'middle', s: 'middle', e: 'start', w: 'end' };
/** Sides to try after the authored one, in order. North names step west first (the berth is NE). */
const ORDER: Record<Side, Side[]> = {
  n: ['n', 'w', 'e', 's'],
  s: ['s', 'e', 'w', 'n'],
  e: ['e', 'w', 's', 'n'],
  w: ['w', 'e', 's', 'n'],
};

/** Port names are 10.5 units, uppercase with 0.12em tracking. */
export const LABEL_FONT = 10.5;

/**
 * A name's width in ems, measured in the chart's own face (bold, so the wider of the two weights),
 * plus its tracking. An estimate of 0.8em a letter ran short in real fonts ("YOKOHAMA" measured
 * nearer 0.95em a letter), so names placed by it were still cut at the pane's edge. Cached per
 * name; falls back to the estimate where there is no canvas.
 */
const widthCache = new Map<string, number>();
let measureCtx: CanvasRenderingContext2D | null | undefined;
function emWidth(text: string): number {
  const hit = widthCache.get(text);
  if (hit !== undefined) return hit;
  let em = text.length * 0.8;
  try {
    if (measureCtx === undefined) measureCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    if (measureCtx) {
      const family = getComputedStyle(document.documentElement).getPropertyValue('--tr-font-ui').trim() || 'system-ui, sans-serif';
      measureCtx.font = `700 100px ${family}`;
      const w = measureCtx.measureText(text).width;
      if (w > 0) em = w / 100 + text.length * 0.12;
    }
  } catch {
    // keep the estimate
  }
  widthCache.set(text, em);
  return em;
}

export function labelWidth(text: string, lift: number): number {
  return emWidth(text) * LABEL_FONT * lift;
}

export function labelBox(side: Side, text: string, lift: number): { dx: number; dy: number; anchor: Anchor; box: Box } {
  const [ox, oy] = OFFSET[side];
  const dx = ox * lift;
  const dy = oy * lift;
  const w = labelWidth(text, lift);
  const f = LABEL_FONT * lift;
  const anchor = ANCHOR[side];
  const x0 = anchor === 'start' ? dx : anchor === 'end' ? dx - w : dx - w / 2;
  return { dx, dy, anchor, box: { x0, y0: dy - f * 0.82, x1: x0 + w, y1: dy + f * 0.22 } };
}

/** Where a ship is drawn, in chart units, including her berth fan in port; null if nowhere. */
export function shipCentre(ship: Ship, berth: number, lift: number): { x: number; y: number } | null {
  if (ship.location) {
    const p = PORT_POINTS[ship.location];
    if (!p) return null;
    return { x: p.x + (13 + berth * 10) * lift, y: p.y - (13 + berth * 7) * lift };
  }
  const v = ship.voyage;
  if (!v) return null;
  const from = PORT_POINTS[v.legFrom];
  const to = PORT_POINTS[v.route[0]];
  if (!from || !to) return null;
  const progress = v.legDistance > 0 ? 1 - v.legRemaining / v.legDistance : 0;
  let dx = to.x - from.x;
  if (dx > VB_WIDTH / 2) dx -= VB_WIDTH;
  if (dx < -VB_WIDTH / 2) dx += VB_WIDTH;
  return { x: from.x + dx * progress, y: from.y + (to.y - from.y) * progress };
}

/** The sprite's box around her centre (hull, masts and the hit area). */
export function spriteBox(c: { x: number; y: number }, lift: number): Box {
  return { x0: c.x - 14 * lift, y0: c.y - 25 * lift, x1: c.x + 18 * lift, y1: c.y + 6 * lift };
}

/** Her name's box: under her at sea, over her masts in port. */
export function shipNameBox(c: { x: number; y: number }, text: string, inPort: boolean, lift: number): Box {
  const ly = inPort ? -27 : 17;
  const half = text.length * 2.75 + 7;
  return { x0: c.x + (1.5 - half) * lift, y0: c.y + (ly - 8) * lift, x1: c.x + (1.5 + half) * lift, y1: c.y + (ly + 2.5) * lift };
}

export function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}

const shift = (b: Box, x: number, y: number): Box => ({ x0: b.x0 + x, y0: b.y0 + y, x1: b.x1 + x, y1: b.y1 + y });

export interface ShipObstacle {
  id: string;
  sprite: Box;
  /** Her name's box, when it is drawn. */
  name: Box | null;
  /** Never fade the ship in hand or under the pointer. */
  keep: boolean;
}

export function layoutLabels(obstacles: ShipObstacle[], lift: number): LabelLayout {
  const ports: Record<string, PortLabel> = {};
  // Obstacles near the date line are also tried one world over, so a ship drawn past the edge
  // still pushes the name of the port beside her in the next copy.
  const obs: Box[] = [];
  for (const o of obstacles) {
    for (const s of [0, -VB_WIDTH, VB_WIDTH]) {
      obs.push(shift(o.sprite, s, 0));
      if (o.name) obs.push(shift(o.name, s, 0));
    }
  }
  // Every port's mark is an obstacle to every other port's name.
  const marks: Box[] = PORTS.map(p => {
    const pt = PORT_POINTS[p.id];
    return { x0: pt.x - 7 * lift, y0: pt.y - 12 * lift, x1: pt.x + 7 * lift, y1: pt.y + 4 * lift };
  });
  const placed: Box[] = [];

  for (const port of PORTS) {
    const p = PORT_POINTS[port.id];
    const text = port.name.toUpperCase();
    const authored = port.labelSide as Side;
    let best: PortLabel | null = null;
    let bestScore = Infinity;
    for (const [rank, side] of ORDER[authored].entries()) {
      const g = labelBox(side, text, lift);
      const abs = shift(g.box, p.x, p.y);
      const area = (abs.x1 - abs.x0) * (abs.y1 - abs.y0);
      let hit = 0;
      for (const b of obs) hit += overlap(abs, b);
      for (const b of placed) hit += overlap(abs, b) * 1.5;
      marks.forEach((m, i) => {
        if (PORTS[i].id !== port.id) hit += overlap(abs, m) * 0.25;
      });
      // A small price for leaving the authored side, so a name only moves for a real collision.
      const score = hit + rank * area * 0.12;
      if (score < bestScore) {
        bestScore = score;
        best = { side, ...g, text };
      }
      if (hit === 0 && rank === 0) break;
    }
    if (best) {
      ports[port.id] = best;
      placed.push(shift(best.box, p.x, p.y));
    }
  }

  const fadedShipNames = new Set<string>();
  for (const o of obstacles) {
    if (!o.name || o.keep) continue;
    for (const s of [0, -VB_WIDTH, VB_WIDTH]) {
      const n = shift(o.name, s, 0);
      if (placed.some(b => overlap(n, b) > (n.x1 - n.x0) * (n.y1 - n.y0) * 0.08)) {
        fadedShipNames.add(o.id);
        break;
      }
    }
  }
  return { ports, fadedShipNames };
}

/**
 * Keep a name inside the visible stretch of the pane. `left` and `right` are the visible edges in
 * this copy's chart units. Returns the horizontal shift to apply, or null when the port itself is
 * off the visible stretch (then the name is not drawn: half a name at the edge reads as "NCISCO").
 */
export function edgeShift(px: number, box: Box, left: number, right: number, pad: number): number | null {
  if (px < left || px > right) return null;
  const x0 = px + box.x0;
  const x1 = px + box.x1;
  if (x1 - x0 > right - left - 2 * pad) return 0;
  if (x0 < left + pad) return left + pad - x0;
  if (x1 > right - pad) return right - pad - x1;
  return 0;
}


/**
 * Names at a crowded quay (bible 4.16, "Own, berthed"). Ships in port fan out north-east of the
 * quay, a few units apart, so a name over each one's masts lay across its neighbours' names. A quay
 * shows one name instead, the ship under the pointer or in hand, with a "+2" chip for the rest; the
 * chip opens the whole list, one line a ship, on hover, focus or a tap. All in chart units.
 */
export const BERTH_LINE = 11;

export interface BerthLine {
  id: string;
  text: string;
  rival: boolean;
  colour: string;
}

export interface BerthTagGeom {
  /**
   * Each drawn line: `left` is where its text starts (all lines share one left edge, so their
   * pennants stand in a column), `y` its baseline, `w` the text's estimated width.
   */
  rows: { line: BerthLine; left: number; y: number; w: number }[];
  /** The "+N" chip beside the first line, whenever others share the quay (pressed while open). */
  chip: { x: number; y: number; w: number; h: number; text: string } | null;
  box: Box;
}

/** Half a ship name's width at 9 units (the estimate `shipNameBox` uses), before lift. */
export const nameHalf = (text: string) => text.length * 2.75;

/**
 * Lay out a quay's names from the top of its berth stack (`top`, chart units) upwards, or from its
 * keels (`bottom`) downwards when `below`. `lines[0]` is the ship named; the rest are drawn only
 * when `open`. Below the keels the names sit level with the quay, so they start east of `portX`
 * (the port's own mark and its west-side name), never across them.
 */
export function berthTag(
  x: number,
  top: number,
  bottom: number,
  lines: BerthLine[],
  open: boolean,
  below: boolean,
  lift: number,
  portX?: number,
): BerthTagGeom {
  const drawn = open ? lines : lines.slice(0, 1);
  const step = BERTH_LINE * lift;
  const base = below ? bottom + 12 * lift : top - 2 * lift;
  // Centred on the named ship; an open list keeps the widest line centred and the rest aligned to it.
  const maxHalf = Math.max(...drawn.map(l => nameHalf(l.text)));
  let left = x + (1.5 - maxHalf) * lift;
  if (below && portX !== undefined) left = Math.max(left, portX + 14 * lift);
  const rows = drawn.map((line, i) => ({ line, left, y: below ? base + i * step : base - i * step, w: nameHalf(line.text) * 2 * lift }));
  let chip: BerthTagGeom['chip'] = null;
  if (lines.length > 1) {
    const text = `+${lines.length - 1}`;
    const w = (text.length * 5.6 + 8) * lift;
    const h = 11 * lift;
    chip = { x: left + rows[0].w + 4 * lift, y: rows[0].y - 8.5 * lift, w, h, text };
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rows) {
    x0 = Math.min(x0, r.left - 8 * lift);
    x1 = Math.max(x1, r.left + r.w + 2 * lift);
    y0 = Math.min(y0, r.y - 8 * lift);
    y1 = Math.max(y1, r.y + 2.5 * lift);
  }
  if (chip) {
    x1 = Math.max(x1, chip.x + chip.w);
    y0 = Math.min(y0, chip.y);
    y1 = Math.max(y1, chip.y + chip.h);
  }
  return { rows, chip, box: { x0, y0, x1, y1 } };
}
