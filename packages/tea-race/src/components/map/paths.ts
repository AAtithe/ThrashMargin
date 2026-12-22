import { PORT_POINTS, legPath } from '../../sim/geography';
import type { PortId } from '../../sim/types';

/**
 * The course each sea lane is drawn along. The sim's geography gives every leg a few display-only
 * waypoints (`legPath`: chart units, both ends included, unwrapped from the first port, reversed for
 * the opposite direction) so a lane runs round a cape instead of straight across it. Here that
 * polyline becomes a smooth curve through its waypoints (centripetal Catmull-Rom, which never loops
 * or overshoots a corner), sampled finely once per leg and cached, and every chart mark on a lane
 * reads it: the lane itself, a ship's place by the share of the leg she has made (by length along
 * the curve), her heading from its local tangent, her passage, her wake, the plotted course and a
 * privateer's reach. Display only: nothing here reads or writes the game.
 */
export interface Pt { x: number; y: number }

/** Whether the sim's waypoints are in use (for the measurement scripts; always now). */
export const hasExternalPaths = () => true;

function rawPath(from: string, to: string): Pt[] {
  if (!PORT_POINTS[from as PortId] || !PORT_POINTS[to as PortId]) return [];
  // Unwrapped from `from`'s own point, both ends included; the straight line for a pair with none.
  return legPath(from as PortId, to as PortId);
}

/** Units between samples along a curve. */
const STEP = 3;

/**
 * A centripetal Catmull-Rom curve through the points (no loops or overshoot at sharp corners),
 * sampled about every STEP units, both ends exact.
 */
function smooth(pts: Pt[]): Pt[] {
  if (pts.length < 3) {
    if (pts.length < 2) return pts.slice();
    const [a, b] = pts;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / STEP));
    return Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }));
  }
  const out: Pt[] = [pts[0]];
  const ext = [
    { x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y },
    ...pts,
    { x: 2 * pts[pts.length - 1].x - pts[pts.length - 2].x, y: 2 * pts[pts.length - 1].y - pts[pts.length - 2].y },
  ];
  const tj = (ti: number, p: Pt, q: Pt) => ti + Math.max(1e-4, Math.sqrt(Math.hypot(q.x - p.x, q.y - p.y)));
  for (let i = 1; i < ext.length - 2; i++) {
    const [p0, p1, p2, p3] = [ext[i - 1], ext[i], ext[i + 1], ext[i + 2]];
    const t0 = 0, t1 = tj(t0, p0, p1), t2 = tj(t1, p1, p2), t3 = tj(t2, p2, p3);
    const n = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / STEP));
    for (let s = 1; s <= n; s++) {
      if (s === n) {
        out.push({ x: p2.x, y: p2.y });
        break;
      }
      const t = t1 + ((t2 - t1) * s) / n;
      const lerp = (a: Pt, b: Pt, ta: number, tb: number) => {
        const u = tb - ta || 1;
        return { x: (a.x * (tb - t) + b.x * (t - ta)) / u, y: (a.y * (tb - t) + b.y * (t - ta)) / u };
      };
      const a1 = lerp(p0, p1, t0, t1), a2 = lerp(p1, p2, t1, t2), a3 = lerp(p2, p3, t2, t3);
      const b1 = lerp(a1, a2, t0, t2), b2 = lerp(a2, a3, t1, t3);
      out.push(lerp(b1, b2, t1, t2));
    }
  }
  return out;
}

export interface LegCurve {
  /** The sampled curve, unwrapped from `from`. */
  pts: Pt[];
  /** Length along the curve to each sample. */
  cum: number[];
  length: number;
  /** As an SVG path (M/L), for drawing. */
  d: string;
}

const curves = new Map<string, LegCurve>();

function build(pts: Pt[]): LegCurve {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  let d = '';
  pts.forEach((p, i) => (d += `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`));
  return { pts, cum, length: cum[cum.length - 1] ?? 0, d };
}

/** A leg's drawn curve from `from` to `to` (cached; the reverse is its own entry). */
export function legCurve(from: string, to: string): LegCurve {
  const key = `${from}>${to}`;
  let c = curves.get(key);
  if (!c) {
    c = build(smooth(rawPath(from, to)));
    curves.set(key, c);
  }
  return c;
}

/** The sampled curve's points (for measurement scripts). */
export function legDense(from: string, to: string): Pt[] {
  return legCurve(from, to).pts;
}

/** The point at length `s` along a curve, with its tangent (a unit vector) and heading (90 = east). */
export function atLength(c: LegCurve, s: number): Pt & { ux: number; uy: number; heading: number } {
  const { pts, cum, length } = c;
  if (pts.length === 0) return { x: 0, y: 0, ux: 1, uy: 0, heading: 90 };
  if (pts.length === 1) return { ...pts[0], ux: 1, uy: 0, heading: 90 };
  const want = Math.min(length, Math.max(0, s));
  let lo = 1, hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < want) lo = mid + 1;
    else hi = mid;
  }
  const a = pts[lo - 1], b = pts[lo];
  const seg = cum[lo] - cum[lo - 1];
  const f = seg > 0 ? (want - cum[lo - 1]) / seg : 0;
  // The tangent over a short window either side, so a sample's kink never flips her facing.
  const back = pts[Math.max(0, lo - 2)], ahead = pts[Math.min(pts.length - 1, lo + 1)];
  let ux = ahead.x - back.x, uy = ahead.y - back.y;
  const n = Math.hypot(ux, uy) || 1;
  ux /= n;
  uy /= n;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, ux, uy, heading: (Math.atan2(uy, ux) * 180) / Math.PI + 90 };
}

/** The point a fraction `t` (0 at `from`, 1 at `to`) of the way along a leg, by length. */
export function pointOnLeg(from: string, to: string, t: number): Pt & { ux: number; uy: number; heading: number } {
  const c = legCurve(from, to);
  return atLength(c, c.length * t);
}

/** The stretch of a leg between fractions `t0` and `t1` (by length), as points. */
export function legSlice(from: string, to: string, t0: number, t1: number): Pt[] {
  const c = legCurve(from, to);
  const s0 = c.length * Math.max(0, Math.min(1, t0));
  const s1 = c.length * Math.max(0, Math.min(1, t1));
  const lo = Math.min(s0, s1), hi = Math.max(s0, s1);
  const out: Pt[] = [atLength(c, lo)];
  for (let i = 0; i < c.pts.length; i++) if (c.cum[i] > lo && c.cum[i] < hi) out.push(c.pts[i]);
  const end = atLength(c, hi);
  out.push({ x: end.x, y: end.y });
  const pts = out.map(p => ({ x: p.x, y: p.y }));
  return s1 < s0 ? pts.reverse() : pts;
}

/** Points as an SVG path (M/L). */
export function pathD(pts: Pt[]): string {
  let d = '';
  pts.forEach((p, i) => (d += `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`));
  return d;
}

/**
 * A run of ports laid end to end along their legs' curves, unwrapped as one continuous course
 * (each leg's start moved onto the previous one's end), with the index in the result where each
 * port falls.
 */
export function runPath(ports: string[]): { pts: Pt[]; at: number[] } {
  const pts: Pt[] = [];
  const at: number[] = [];
  for (let i = 0; i < ports.length; i++) {
    if (i === 0) {
      const p = PORT_POINTS[ports[0] as keyof typeof PORT_POINTS];
      if (!p) return { pts, at };
      pts.push({ x: p.x, y: p.y });
      at.push(0);
      continue;
    }
    const c = legCurve(ports[i - 1], ports[i]).pts;
    if (c.length === 0) continue;
    const prev = pts[pts.length - 1];
    const dx = prev.x - c[0].x;
    for (let k = 1; k < c.length; k++) pts.push({ x: c[k].x + dx, y: c[k].y });
    at.push(pts.length - 1);
  }
  return { pts, at };
}
