/**
 * The drawing kit: one projection, one sun and one way of building a wall, a roof or a box, shared by everything
 * that stands in the dale. Drawing only: it reads no game state.
 *
 * The view is Fireline's, from high above and a little to the south. A point (x, y, z) stands on the ground at
 * (x, y) and shows at (x, y - z * K). Light comes from the left and above; shadows fall to the right by SHADOW for
 * each unit of height. There are no outlines: form is told by light, and by shade where things meet.
 *
 * A thing is drawn on a Stage: its shadows go on one layer and its parts on another, back to front. The scene lays
 * all the shadows down before any of the things, so a shadow never darkens the wall in front of it.
 */
/** How to throw away each thing that is drawn once for the whole page and kept: a browser that takes back a graphics card's memory leaves every canvas blank (scene.ts, afresh). */
export const kept: (() => void)[] = [];
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type P2 = [number, number];
export type P3 = [number, number, number];
export type Quad = [P2, P2, P2, P2];
export type Season = 0 | 1 | 2 | 3;

/** How much of a height shows. */
export const K = 0.88;
/** Where a shadow falls, for each unit of height. */
export const SHADOW: P2 = [0.92, 0.3];
export const SHADE = '#05090f';
/** How dark the shadow layer is laid down. */
export const SHADE_ALPHA = 0.46;

export function stream(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const parts = (c: string): number[] => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
/** Between two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
  const p = parts(a);
  const q = parts(b);
  return '#' + p.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (q[i] - v) * t))).toString(16).padStart(2, '0')).join('');
}
/** A colour under this much light: 1 as it is, above warmer and paler, below toward a cool dark. */
export const lit = (c: string, v: number): string => (v >= 1 ? mix(c, '#fff0c8', Math.min(0.6, (v - 1) * 0.75)) : mix(c, '#150f12', Math.min(0.85, (1 - v) * 0.85)));
/** The same, kept, to a hundredth: for what is drawn afresh every frame, and asks for the same few hundred each time. */
const dyed = new Map<string, (string | undefined)[]>();
export function shone(c: string, v: number): string {
  let of = dyed.get(c);
  if (!of) {
    if (dyed.size > 3000) dyed.clear();
    dyed.set(c, (of = []));
  }
  const i = Math.max(0, Math.round(v * 100));
  return (of[i] ??= lit(c, i / 100));
}
/** The light on a face that looks this way. */
export function sun(nx: number, ny: number, nz: number): number {
  const n = Math.hypot(nx, ny, nz) || 1;
  return 0.52 + 0.82 * Math.max(0, (-nx * 0.72 + ny * 0.2 + nz * 0.64) / n);
}
export const up = ([x, y, z]: P3): P2 => [x, y - z * K];
/** A point in a quad: u along its top, v from top to foot. */
export function within(q: Quad, u: number, v: number): P2 {
  const [a, b, c, d] = q;
  return [0, 1].map(i => (a[i] * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v) as P2;
}

export type WallKind = 'daub' | 'frame' | 'lime' | 'stone' | 'ashlar' | 'board' | 'wattle';
export type RoofKind = 'thatch' | 'old' | 'slate' | 'shingle' | 'turf';
/** `frame` is oak and pale plaster; `lime` is limewash over rubble; `ashlar` is dressed stone. */
export const WALL: Record<WallKind, string> = { daub: '#b9a57d', frame: '#cfc3a5', lime: '#d9d1bb', stone: '#89847a', ashlar: '#a39b89', board: '#75604a', wattle: '#9a835e' };
export const ROOF: Record<RoofKind, string> = { thatch: '#a78a54', old: '#85765a', slate: '#6a7376', shingle: '#75624e', turf: '#647340' };
export const OAK = '#54402d';
export const SNOW = '#e4ebef';

export interface HouseShape {
  /** Length along the ridge, depth across it, wall height, and the rise of the roof above the wall. */
  l: number; d: number; h?: number; r?: number;
  /** Turned by this angle: 0 lies east and west, half pi shows its gable. */
  a?: number;
  /** Raised off the ground, for a floor over a gate or a roof on posts. */
  base?: number;
  wall?: WallKind;
  roof?: RoofKind;
  /** Where the door and windows are along the long wall, 0 to 1; and on the gable. */
  door?: number | null; win?: number[];
  gdoor?: number; gwin?: number[];
  /** Lit within of a winter's evening. By summer light the same windows are dark. */
  glow?: boolean;
  /** Pointed windows, for a church. */
  arch?: boolean;
  /** Chimneys: place along the ridge from the middle (-0.5 to 0.5), and height. The round Lakeland kind if asked. */
  chim?: [number, number][];
  round?: boolean;
  /** How far the ridge has settled in the middle. */
  sag?: number;
  /** Moves it forward or back in the drawing order. */
  sort?: number;
  /** How much of each end is hipped, left and right along the ridge: 0 a gable, 1 roofed down to the eaves. */
  hip?: [number, number];
  /** Which way the ridge has gone, -1 to 1. */
  crook?: number;
  /** The colour of the walls and of the roof, where they are not the usual. */
  tint?: string; roofTint?: string;
  /** Small windows under the thatch, by place along the ridge, 0 to 1. */
  dormer?: number[];
  look?: Look;
}
/** The means of drawing on a canvas of the page's own, that is nowhere on it. */
export function bare(alpha: boolean): CanvasRenderingContext2D { const c = document.createElement('canvas'); c.width = c.height = 1; return c.getContext('2d', { alpha })!; }
/** A box with round corners, added to the path: the browser's own where it has one. */
export function rounded(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  if (typeof g.roundRect === 'function') { g.roundRect(x, y, w, h, r); return; }
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
/** The corners of a thing turned by `a` about its middle: along it, across it and up. */
export function frame(x: number, y: number, a: number): (u: number, v: number, z: number) => P3 {
  const c = Math.cos(a);
  const n = Math.sin(a);
  return (u, v, z) => [x + u * c - v * n, y + u * n + v * c, z];
}
/** The joiner's and the plasterer's choices. */
export interface Look {
  /** How the frame is braced: arched, falling, crossed, or close studded. */
  brace?: 0 | 1 | 2 | 3;
  /** Panes: oak bars, leaded glass, or oiled linen. */
  pane?: 'bars' | 'lead' | 'linen';
  /** How many of the shutters are closed, 0 to 1. */
  shut?: number;
  /** The door: shut, ajar, or in two halves with the upper one back. */
  leaf?: 'shut' | 'ajar' | 'half';
  /** How much of the render has come away. */
  worn?: number;
  tint?: string;
}
