/**
 * People, their loads and their beasts, drawn afresh every frame. Drawing only: it reads no game state.
 *
 * Each figure is a small skeleton in the round, turned to face the way it goes and then drawn: `f` is forward of the
 * body, `r` to its right, `z` up. So one walk and one swing of the axe serve every direction. Everything is a pure
 * function of what is passed in: a still clock gives a still figure, and the same id always gives the same person.
 *
 * Feet do not skate: the walk is driven by distance covered, and while a foot is on the ground it goes back exactly
 * as fast as the body goes forward. One stride (two steps) is STRIDE px at size 1, LADEN under a load.
 */
import { K, kept as forget, mix, SHADE, SHADOW, shone, stream, type Ctx, type P2, type P3, type Season } from './kit';
import type { Good } from '../sim/types';
import { DRILLS, bear, drill, harness, seated, type Armed, type Drill } from './arms';
import { CHORES, chore, type Chore } from './life';

export const STRIDE = 14;
export const LADEN = 11.5;
const TAU = Math.PI * 2;

export type Act = 'saw' | 'chop' | 'pick' | 'dig' | 'hammer' | 'knead' | 'fish' | 'rake' | 'stir' | 'scythe' | 'plough' | 'sow' | 'mow';
/** Somebody who is no worker or carrier, and looks it. */
export type Guise = 'man' | 'wife' | 'child' | 'elder' | 'priest' | 'monk' | 'packman';
export interface Person {
  /** Where the feet are, and which way he faces (any length; 0, 0 is standing, turned toward the viewer). */
  x: number; y: number; dx: number; dy: number;
  /** Distance walked so far, in px. */
  walk: number;
  act?: Act | Chore | Drill | null;
  /** Seconds. Stands still when motion is off. */
  t: number;
  id: number;
  role: 'carrier' | 'worker' | 'settler' | 'mason';
  load?: Good | null;
  season: Season;
  tired?: boolean;
  /** 0 upright to 1 bent right down with his hands at the ground, to lift a load or set it down. */
  stoop?: number;
  /** 1 walking, 0 standing, between the two easing from one to the other. Left out: walking if dx or dy is set. */
  pace?: number;
  /** How long he steps out: 1 at a walk, near 2 at a run. `walk` is then the ground covered for each length of stride, so his legs come round at the right moment. */
  stretch?: number;
  /** From 0 to 1, how far he outruns his own legs: at the highest speed of the clock they are a blur. */
  rush?: number;
  /** Size, 1 unless the view is pulled back. The stride grows with it. */
  k?: number;
  /** False leaves out what the work is done on (the anvil, the tub, the log), where the building draws its own. */
  props?: boolean;
  /**
   * False, for when the view is pulled right back and there may be hundreds: anyone walking or standing is taken from a
   * store of frames already drawn (twelve to the stride, sixteen ways to face), and the finest strokes are left out.
   */
  fine?: boolean;
  /** For a machine that cannot keep up: eight to the stride and twelve ways to face, so that fewer are wanted. */
  rough?: boolean;
  /** True when the view is near enough for faces, stitches and buckles to be seen. */
  near?: boolean;
  as?: Guise;
  /** Rising ground before him above nought, falling below: he leans into the one and sits back on the other. */
  slope?: number;
  /** He turns his head this way (radians from the way he faces), and this much, with a nod if it is somebody he passes. */
  gaze?: number; heed?: number; nods?: boolean;
  /** Held up with a load he cannot set down. */
  wait?: boolean;
  /** Coming out of a door or going in at it. */
  fade?: number;
  /** Under arms, and whose (arms.ts). */
  arms?: Armed;
  /** Seconds since he was struck, for one who reels or falls. */
  since?: number;
  /** How high he aims, in radians. */
  aim?: number;
}
export interface Pony { x: number; y: number; dx: number; dy: number; walk: number; loads: readonly (Good | null)[]; t: number; id: number; season: Season; pace?: number; k?: number; stretch?: number; near?: boolean; /** The hand that leads it. */ hand?: P2 | null }
export type Beast = 'sheep' | 'cow' | 'ox' | 'pony' | 'hen' | 'dog' | 'heron' | 'goose' | 'pig' | 'cat';
export interface Animal { x: number; y: number; t: number; id: number; season: Season; flip?: boolean; k?: number; /** How far it strays, against the common run of its kind: less in a crowded yard. */ roam?: number; near?: boolean; /** Where it is going and how, when it is not left to wander. */ go?: { dx: number; dy: number; walk: number; pace: number; run?: boolean } }

// ---------------------------------------------------------------------------------------------------------- small tools

export const L = shone;
export const frac = (v: number) => v - Math.floor(v);
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const ease = (v: number) => { const q = clamp(v); return q * q * (3 - 2 * q); };
export const mid = (a: number, b: number, t: number) => a + (b - a) * t;
/** A number from 0 to 1 that belongs to these two. */
export function hash(a: number, b: number): number {
  let h = Math.imul(a ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(b + 0x165667b1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function path(g: Ctx, p: readonly P2[], c: string): void {
  g.beginPath();
  g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]);
  g.closePath();
  g.fillStyle = c;
  g.fill();
}
export function seg(g: Ctx, p: readonly P2[], c: string, w: number): void {
  g.beginPath();
  g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]);
  g.strokeStyle = c;
  g.lineWidth = w;
  g.stroke();
}
export function oval(g: Ctx, x: number, y: number, rx: number, ry: number, c: string, a = 0): void {
  g.beginPath();
  g.ellipse(x, y, Math.max(0.05, rx), Math.max(0.05, ry), a, 0, TAU);
  g.fillStyle = c;
  g.fill();
}
/** Something round: dark where it turns away, light on its upper left. */
export function ball(g: Ctx, x: number, y: number, rx: number, ry: number, c: string, a = 0): void {
  oval(g, x, y, rx, ry, L(c, 0.62), a);
  oval(g, x - rx * 0.13, y - ry * 0.16, rx * 0.84, ry * 0.8, L(c, 0.92), a);
  oval(g, x - rx * 0.3, y - ry * 0.38, rx * 0.46, ry * 0.4, L(c, 1.2), a);
}
/** Keyframes: each is [when, how, ...values]; `how` is the way it is reached: 0 smooth, 1 gathering speed, 2 losing it. */
export function key(u: number, ks: readonly (readonly number[])[]): number[] {
  let i = 1;
  while (i < ks.length - 1 && u > ks[i][0]) i++;
  const a = ks[i - 1];
  const b = ks[i];
  const q = clamp((u - a[0]) / (b[0] - a[0]));
  const e = b[1] === 1 ? q * q * q : b[1] === 2 ? 1 - (1 - q) * (1 - q) : q * q * (3 - 2 * q);
  return a.slice(2).map((v, j) => mid(v, b[j + 2], e));
}
/** Things thrown up by a blow: `u` seconds since it, gone by `life`. */
export function burst(g: Ctx, x: number, y: number, u: number, life: number, n: number, seed: number, cols: readonly string[], o: { up?: number; side?: number; fall?: number; r?: number; floor?: number } = {}): void {
  if (u < 0 || u > life) return;
  const { up = 26, side = 16, fall = 95, r = 0.55, floor = 5 } = o;
  g.globalAlpha = clamp((life - u) / (life * 0.4));
  for (let i = 0; i < n; i++) {
    const a = hash(seed, i * 3);
    const px = x + (a - 0.45) * 2 * side * u;
    const py = Math.min(y + floor * (0.5 + a), y - up * (0.4 + 0.6 * hash(seed, i * 3 + 1)) * u + fall * 0.5 * u * u);
    const s = r * (0.6 + 0.8 * hash(seed, i * 3 + 2));
    g.fillStyle = cols[i % cols.length];
    g.fillRect(px - s, py - s * 0.6, s * 2, s * 1.2);
  }
  g.globalAlpha = 1;
}
/** A soft puff, for dust and steam. */
export function puff(g: Ctx, x: number, y: number, r: number, rgb: string, a: number): void {
  if (a <= 0.01 || r <= 0) return;
  g.fillStyle = `rgba(${rgb},${(a * 0.5).toFixed(3)})`;
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.beginPath(); g.arc(x - r * 0.15, y - r * 0.1, r * 0.62, 0, TAU); g.fill();
}

// --------------------------------------------------------------------------------------------------------------- loads

const SACK: Partial<Record<Good, string>> = { oats: '#b9a67c', barley: '#ab8b52', meal: '#cbbf9f', malt: '#8d7250', charcoal: '#57504a' };
/** How it is carried: along the shoulder, up on it, on the back, or in both arms. */
const CARRY: Record<Good, 'long' | 'shoulder' | 'back' | 'front'> = {
  timber: 'long', boards: 'long', arms: 'long', tools: 'long', iron: 'long',
  oats: 'back', barley: 'back', meal: 'back', malt: 'back', charcoal: 'back', wool: 'back', hay: 'back', peat: 'back', ore: 'back', fish: 'back', ale: 'back',
  web: 'shoulder', cloth: 'shoulder', leather: 'shoulder', hides: 'shoulder', meat: 'shoulder',
  stone: 'front', slate: 'front', bread: 'front', dairy: 'front',
};
/** The heavy ones bow a man down and slow his step. */
const HEAVY: Partial<Record<Good, number>> = { timber: 1, stone: 1, ore: 1, iron: 0.9, ale: 1, slate: 0.9, oats: 0.7, barley: 0.7, meal: 0.7, malt: 0.7, boards: 0.7, peat: 0.6, charcoal: 0.5 };
const LONG: Partial<Record<Good, number>> = { timber: 22, boards: 19, arms: 17, tools: 13, iron: 11 };

export function basket(g: Ctx, x: number, y: number, w: number, h: number, fine = false): void {
  path(g, [[x - w, y - h], [x + w, y - h], [x + w * 0.78, y], [x - w * 0.78, y]], L('#8a6d42', 0.66));
  path(g, [[x - w, y - h], [x + w * 0.1, y - h], [x + w * 0.05, y], [x - w * 0.78, y]], L('#8a6d42', 1));
  seg(g, [[x - w * 0.93, y - h * 0.62], [x + w * 0.93, y - h * 0.62]], 'rgba(52,34,16,.5)', 0.4);
  seg(g, [[x - w * 0.86, y - h * 0.3], [x + w * 0.86, y - h * 0.3]], 'rgba(52,34,16,.5)', 0.4);
  oval(g, x, y - h, w, w * 0.34, '#3a2a19');
  if (!fine) return;
  // Stakes with the weavers going in and out between them, and a plaited rim.
  for (let j = 0; j < 4; j++) for (let i = -3; i < 4; i++) if ((i + j) % 2 === 0) { const q = 1 - (j / 4) * 0.2; seg(g, [[x + (i - 0.45) * w * 0.27 * q, y - h * (0.86 - j * 0.23)], [x + (i + 0.45) * w * 0.27 * q, y - h * (0.86 - j * 0.23)]], i < 1 ? 'rgba(214,180,120,.6)' : 'rgba(160,126,78,.6)', 0.34); }
  g.beginPath(); g.ellipse(x, y - h, w, w * 0.34, 0, 0, Math.PI); g.strokeStyle = '#a98852'; g.lineWidth = 0.55; g.setLineDash([0.7, 0.35]); g.stroke(); g.setLineDash([]);
}
/** A long load between two points: a log, a stack of boards, a sheaf of bills. `near` is the end the viewer sees. */
function long(g: Ctx, good: Good, a: P2, b: P2, fine = false): void {
  if (b[1] < a[1]) { const c = a; a = b; b = c; }
  const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / n;
  const uy = (b[1] - a[1]) / n;
  const at = (d: number, side: number): P2 => [a[0] + ux * d + Math.abs(uy) * side * 0.6, a[1] + uy * d + (Math.abs(ux) * 0.8 + 0.2) * side];
  if (good === 'timber') {
    g.lineCap = 'butt';
    seg(g, [a, b], L('#6f5438', 0.6), 4);
    seg(g, [at(0, -0.45), at(n, -0.45)], L('#7d6143', 0.95), 2.9);
    seg(g, [at(0.4, -1.2), at(n - 0.6, -1.15)], L('#94785a', 1.12), 1);
    for (let i = 0; i < 4; i++) seg(g, [at(n * (0.08 + i * 0.22), -0.6 + (i % 3) * 0.75), at(n * (0.2 + i * 0.22), -0.5 + (i % 3) * 0.75)], 'rgba(40,24,12,.42)', 0.45);
    // A lopped branch.
    oval(g, ...at(n * 0.62, -0.9), 0.9, 0.7, '#b89a6c');
    g.lineCap = 'round';
    oval(g, b[0], b[1], 1.1 + Math.abs(uy) * 0.9, 2, '#a68455', Math.atan2(uy, ux) * 0.4);
    oval(g, b[0] - 0.1, b[1] - 0.15, 0.7 + Math.abs(uy) * 0.6, 1.35, '#cdb083');
    oval(g, b[0] - 0.05, b[1] - 0.1, 0.35, 0.6, '#a07d4e');
    if (fine) {
      // A ring or two of its years, a check in the end, moss along the back and the bark torn where the axe slipped.
      g.beginPath(); g.ellipse(b[0] - 0.1, b[1] - 0.15, 0.5 + Math.abs(uy) * 0.4, 0.98, 0, 0, TAU); g.strokeStyle = 'rgba(128,94,52,.7)'; g.lineWidth = 0.22; g.stroke();
      seg(g, [[b[0] - 0.1, b[1] - 0.2], [b[0] + 0.3, b[1] + 0.9]], 'rgba(84,56,28,.7)', 0.22);
      for (let i = 0; i < 9; i++) { const q = 0.05 + i * 0.1; seg(g, [at(n * q, -0.9 + hash(i, 3) * 2.2), at(n * (q + 0.05), -0.8 + hash(i, 3) * 2.2)], i % 3 ? 'rgba(168,138,104,.55)' : 'rgba(44,28,14,.5)', 0.28); }
      seg(g, [at(n * 0.3, -1.5), at(n * 0.44, -1.45)], 'rgba(116,132,70,.75)', 0.5);
      seg(g, [at(n * 0.78, 0.3), at(n * 0.84, 0.4)], '#c5a473', 0.7);
    }
    return;
  }
  if (good === 'boards') {
    g.lineCap = 'butt';
    for (const [side, s, e, c] of [[1.1, 0.6, 0, '#8f7046'], [0.1, 0, 0.9, '#b08d5b'], [-0.9, 0.9, 0.3, '#c6a673']] as const) {
      seg(g, [at(s, side + 0.35), at(n - e, side + 0.35)], L(c, 0.58), 1.1);
      seg(g, [at(s, side), at(n - e, side)], c, 0.85);
      if (fine) {
        // Grain, a knot, and the pale ends the saw has left.
        for (let i = 0; i < 3; i++) { const q = 0.08 + i * 0.31 + hash(i, side * 10) * 0.08; seg(g, [at(n * q, side - 0.12 + (i % 2) * 0.3), at(n * (q + 0.2), side - 0.05 + (i % 2) * 0.24)], 'rgba(92,62,30,.5)', 0.2); }
        oval(g, ...at(n * (0.4 + side * 0.17), side), 0.36, 0.2, '#6d4c2a');
        seg(g, [at(n - e - 0.4, side), at(n - e, side)], '#dcc395', 0.85);
      }
    }
    if (fine) for (const q of [0.24, 0.76]) { seg(g, [at(n * q, -1.5), at(n * q, 1.7)], '#6d5a38', 0.5); seg(g, [at(n * q + 0.3, -1.4), at(n * q + 0.3, 1.6)], '#c0ab78', 0.26); }
    g.lineCap = 'round';
    return;
  }
  if (good === 'iron') {
    for (const side of [0.7, -0.2, -0.9]) { seg(g, [at(0, side + 0.2), at(n, side + 0.2)], '#25262a', 1.2); seg(g, [at(0.2, side - 0.1), at(n - 0.3, side - 0.1)], side < 0 ? '#70747a' : '#4c4f55', 0.6); }
    seg(g, [at(n * 0.3, -1.4), at(n * 0.3, 1.2)], '#8d7a55', 0.7);
    return;
  }
  // Tools and arms: shafts bound together, with iron at the end.
  for (let i = 0; i < 4; i++) {
    const s = (i - 1.5) * 0.75;
    seg(g, [at(i % 2, s * 0.8), at(n - 1.6 - (i % 2), s)], i % 2 ? '#8b6c44' : '#6c5133', 0.75);
    const e = at(n - 1.6 - (i % 2), s);
    const h = at(n + 1 - (i % 2), s * 1.6 - 0.3);
    if (good === 'arms') path(g, [[e[0] - 0.5, e[1] - 0.7], h, [e[0] + 0.5, e[1] + 0.7]], i < 2 ? '#b9bfc4' : '#7f868c');
    else seg(g, [[e[0], e[1] - 1.3], [h[0], e[1] + (i % 2 ? 1.2 : 0.2)]], i % 2 ? '#8a9096' : '#5a6066', 1.1);
  }
  seg(g, [at(n * 0.35, -1.6), at(n * 0.35, 1.4)], '#a8966b', 0.7);
  seg(g, [at(n * 0.66, -1.6), at(n * 0.66, 1.4)], '#a8966b', 0.7);
}

/** One load by itself, standing on (x, y). Six to eight px; the long ones lie at their full length. */
export function drawLoad(g: Ctx, good: Good, x: number, y: number, fine = true): void {
  const n = LONG[good];
  if (n) { long(g, good, [x - n / 2, y - 2.6], [x + n / 2, y - 1.4], fine); return; }
  const sack = SACK[good];
  if (sack) {
    g.beginPath();
    g.moveTo(x - 0.9, y - 7.2);
    g.bezierCurveTo(x - 3.4, y - 6.2, x - 4.1, y - 1.2, x - 2.9, y - 0.1);
    g.quadraticCurveTo(x, y + 0.6, x + 3, y - 0.2);
    g.bezierCurveTo(x + 4, y - 1.6, x + 3.2, y - 6, x + 0.9, y - 7.2);
    g.fillStyle = L(sack, 0.6);
    g.fill();
    g.beginPath();
    g.moveTo(x - 0.8, y - 6.6);
    g.bezierCurveTo(x - 3.1, y - 5.8, x - 3.8, y - 1.6, x - 2.6, y - 0.6);
    g.quadraticCurveTo(x - 0.4, y - 0.4, x + 1.4, y - 1);
    g.bezierCurveTo(x + 2.2, y - 2.6, x + 1.6, y - 5.6, x + 0.3, y - 6.6);
    g.fillStyle = L(sack, 0.95);
    g.fill();
    oval(g, x - 1.5, y - 3.9, 0.9, 1.8, L(sack, 1.22), 0.2);
    seg(g, [[x - 0.2, y - 6.3], [x + 0.5, y - 3.6]], 'rgba(40,26,12,.3)', 0.45);
    seg(g, [[x - 1, y - 6.5], [x + 1, y - 6.4]], '#5a4527', 0.6);
    path(g, [[x - 0.8, y - 6.8], [x - 1.5, y - 7.9], [x + 0.2, y - 7.6], [x + 1.4, y - 8.1], [x + 0.8, y - 6.8]], L(sack, 0.85));
    if (fine) {
      // The weave of it, a seam up one side, creases gathered in to the tie, and the tie's loose ends.
      for (let i = 0; i < 5; i++) seg(g, [[x - 2.8 + i * 0.25, y - 1.2 - i * 0.95], [x + 2.4 - i * 0.2, y - 1 - i * 0.95]], 'rgba(58,40,20,.17)', 0.2);
      for (let i = 0; i < 5; i++) seg(g, [[x - 2.2 + i * 1.05, y - 0.7], [x - 1.5 + i * 0.75, y - 5.2]], 'rgba(255,244,214,.14)', 0.2);
      for (const i of [-0.6, 0, 0.6]) seg(g, [[x + i, y - 6.4], [x + i * 2.6, y - 5]], 'rgba(48,30,14,.42)', 0.24);
      g.setLineDash([0.45, 0.4]); seg(g, [[x + 1.7, y - 5.4], [x + 2.5, y - 2.9], [x + 2.1, y - 0.7]], 'rgba(48,32,16,.65)', 0.26); g.setLineDash([]);
      seg(g, [[x + 0.9, y - 6.4], [x + 1.7, y - 5.7]], '#6b5432', 0.34); seg(g, [[x + 0.9, y - 6.4], [x + 1.3, y - 5.2]], '#8a7046', 0.3);
      if (good === 'barley') { path(g, [[x - 1.6, y - 3.2], [x - 0.3, y - 3.4], [x - 0.1, y - 2], [x - 1.5, y - 1.8]], L(sack, 0.76)); g.setLineDash([0.3, 0.3]); seg(g, [[x - 1.6, y - 3.2], [x - 0.3, y - 3.4], [x - 0.1, y - 2], [x - 1.5, y - 1.8], [x - 1.6, y - 3.2]], '#e0cf9f', 0.2); g.setLineDash([]); }
    }
    if (good === 'charcoal') oval(g, x, y - 7.4, 1.3, 0.6, '#1c1a19');
    if (good === 'meal') oval(g, x - 0.8, y - 1.6, 1.7, 0.7, 'rgba(244,238,220,.5)');
    return;
  }
  switch (good) {
    case 'peat': case 'fish': case 'ore': case 'bread': {
      basket(g, x, y, 3.7, 4.2, fine);
      if (good === 'peat') for (const [i, j, c] of [[-1.7, -4.7, '#3b2a1d'], [1.5, -4.6, '#2e2118'], [-0.2, -5.7, '#4c3827'], [0.9, -3.9, '#443021']] as const) { path(g, [[x + i - 1.6, y + j - 0.9], [x + i + 1.4, y + j - 1.1], [x + i + 1.6, y + j + 0.7], [x + i - 1.5, y + j + 0.8]], c); seg(g, [[x + i - 1.4, y + j - 0.8], [x + i + 1.2, y + j - 1]], 'rgba(150,118,84,.6)', 0.4); }
      else if (good === 'ore') for (const [i, j, r, c] of [[-1.8, -4.5, 1.4, '#6d4334'], [1.6, -4.5, 1.5, '#5b4a45'], [0, -5.3, 1.5, '#7b5038'], [0.3, -4, 1.2, '#4c3f3b']] as const) ball(g, x + i, y + j, r, r * 0.8, c);
      else if (good === 'bread') for (const [i, j] of [[-1.9, -4.6], [1.7, -4.5], [-0.1, -5.4], [0, -4.1]] as const) { ball(g, x + i, y + j, 1.7, 1.15, '#a8743f'); seg(g, [[x + i - 0.7, y + j - 0.5], [x + i + 0.5, y + j - 0.2]], 'rgba(238,212,160,.75)', 0.35); }
      else for (const [i, j, a] of [[-1.5, -4.5, -0.3], [1.3, -4.7, 0.3], [-0.2, -5.1, 0.05], [0.4, -4.1, -0.15]] as const) {
        oval(g, x + i, y + j, 2.1, 0.75, '#5c6a70', a); oval(g, x + i - 0.1, y + j + 0.2, 1.8, 0.4, '#b9c2c0', a);
        path(g, [[x + i + 1.7, y + j + a * 1.6], [x + i + 2.9, y + j - 0.8 + a * 2], [x + i + 2.7, y + j + 0.7 + a * 2]], '#64727a');
        if (fine) { oval(g, x + i - 1.5, y + j - 0.12 - a * 1.5, 0.2, 0.2, '#12181b'); seg(g, [[x + i - 0.95, y + j - 0.5 - a], [x + i - 0.85, y + j + 0.35 - a]], 'rgba(26,36,40,.7)', 0.22); seg(g, [[x + i - 0.6, y + j - 0.42 - a * 0.5], [x + i + 1, y + j - 0.42 + a]], 'rgba(230,240,240,.65)', 0.22); }
      }
      return;
    }
    case 'stone':
      path(g, [[x - 3.4, y - 3.7], [x + 1.5, y - 3.9], [x + 1.4, y + 0.1], [x - 3.2, y]], '#8d887d');
      path(g, [[x + 1.5, y - 3.9], [x + 3.7, y - 5], [x + 3.5, y - 1.3], [x + 1.4, y + 0.1]], '#5a5650');
      path(g, [[x - 3.4, y - 3.7], [x - 1, y - 5.3], [x + 3.7, y - 5], [x + 1.5, y - 3.9]], '#b1aca0');
      seg(g, [[x - 2.4, y - 2.4], [x - 1.2, y - 1.9]], 'rgba(50,46,40,.4)', 0.4); seg(g, [[x - 0.4, y - 3], [x + 0.4, y - 1.4]], 'rgba(235,230,215,.3)', 0.4);
      // The marks of the punch, and a sling of cord to lift it by.
      if (fine) { for (let i = 0; i < 9; i++) seg(g, [[x - 2.9 + hash(i, 5) * 3.8, y - 3.2 + hash(i, 6) * 2.8], [x - 2.6 + hash(i, 5) * 3.8, y - 2.9 + hash(i, 6) * 2.8]], i % 2 ? 'rgba(236,230,214,.45)' : 'rgba(44,40,36,.45)', 0.24); seg(g, [[x - 1.4, y - 5.2], [x - 1.7, y - 3.7], [x - 1.6, y]], '#9c8758', 0.4); }
      return;
    case 'slate':
      for (let i = 0; i < 6; i++) { const j = (i * 7 % 5) * 0.2 - 0.4; const v = y - i * 0.8; path(g, [[x - 3.4 + j, v - 0.7], [x - 1.6 + j, v - 2.2], [x + 3.6 + j, v - 2], [x + 2.5 + j, v - 0.4]], i === 5 ? '#76828a' : i % 2 ? '#566068' : '#454e56'); seg(g, [[x - 3.4 + j, v - 0.6], [x + 2.5 + j, v - 0.3]], i % 2 ? '#8b969c' : '#5e6970', 0.4); }
      return;
    case 'hay':
      oval(g, x, y - 3.4, 5, 3.6, '#6e6234'); oval(g, x - 0.5, y - 4, 4.4, 2.8, '#9d8d4c'); oval(g, x - 1.5, y - 5, 2.7, 1.3, '#bfae69');
      for (let i = 0; i < 15; i++) { const a = hash(5, i) * TAU; const e = 0.75 + hash(6, i) * 0.4; const px = x + Math.cos(a) * 4.3 * e; const py = y - 3.5 + Math.sin(a) * 3 * e; seg(g, [[px, py], [px + (hash(7, i) - 0.5) * 3, py + (hash(8, i) - 0.4) * 1.8]], i % 3 ? 'rgba(207,192,124,.85)' : 'rgba(84,76,38,.7)', 0.45); }
      seg(g, [[x - 1.7, y - 6.7], [x - 2, y - 3.4], [x - 1.4, y - 0.4]], '#6a5630', 0.55); seg(g, [[x + 1.9, y - 6.5], [x + 1.9, y - 0.4]], '#54431f', 0.55);
      return;
    case 'wool':
      oval(g, x, y - 3.3, 4.4, 3.5, '#8c8576');
      for (const [i, j, r] of [[-2.2, -4.2, 1.9], [0.7, -5.1, 1.9], [2.1, -3.3, 1.7], [-1.2, -2.2, 1.9], [0.8, -2.4, 1.6]] as const) { oval(g, x + i, y + j, r, r * 0.85, '#bdb5a2'); oval(g, x + i - 0.35, y + j - 0.4, r * 0.66, r * 0.5, '#dad3c1'); }
      if (fine) for (let i = 0; i < 12; i++) { const a = hash(i, 31) * TAU; const [px, py] = [x + Math.cos(a) * hash(i, 32) * 3.4, y - 3.4 + Math.sin(a) * hash(i, 32) * 2.6]; g.beginPath(); g.arc(px, py, 0.5, a, a + 3.4); g.strokeStyle = i % 2 ? 'rgba(120,110,90,.55)' : 'rgba(246,240,224,.6)'; g.lineWidth = 0.24; g.stroke(); }
      seg(g, [[x + 0.2, y - 6.7], [x + 0.5, y - 3.4], [x + 0.1, y - 0.1]], '#7b6a49', 0.5);
      if (fine) seg(g, [[x - 4, y - 3.8], [x + 0.4, y - 3.2], [x + 4.1, y - 3.6]], '#7b6a49', 0.42);
      return;
    case 'hides': case 'leather': case 'web': case 'cloth': {
      const c = good === 'hides' ? '#7d5a3e' : good === 'leather' ? '#96602f' : good === 'web' ? '#b5ac97' : '#7f3b34';
      if (good === 'hides') {
        for (let i = 0; i < 4; i++) { const h = y - i * 1.35; const q = ['#6b4b34', '#8a6a4c', '#4f3829', '#94785b'][i]; path(g, [[x - 3.9 + i * 0.2, h - 0.4], [x - 2.9, h - 1.9], [x + 3.2, h - 1.8], [x + 3.9 - i * 0.3, h - 0.2], [x, h + 0.3]], q); seg(g, [[x - 3.8, h - 0.4], [x, h + 0.2], [x + 3.7, h - 0.3]], 'rgba(222,204,176,.55)', 0.4); }
        return;
      }
      for (const [i, j] of [[1.1, -1.5], [-0.9, -1.8], [0.2, -4.1]] as const) {
        const q = good === 'cloth' && j < -4 ? '#3f5878' : c;
        g.lineCap = 'butt';
        seg(g, [[x + i - 3.4, y + j], [x + i + 2.6, y + j]], L(q, 0.62), 3); seg(g, [[x + i - 3.4, y + j - 0.4], [x + i + 2.6, y + j - 0.4]], q, 2); seg(g, [[x + i - 3.3, y + j - 1], [x + i + 2.4, y + j - 1]], L(q, 1.25), 0.6);
        g.lineCap = 'round';
        oval(g, x + i + 2.6, y + j, 0.8, 1.5, L(q, 0.85)); oval(g, x + i + 2.6, y + j, 0.35, 0.75, L(q, 0.5));
        seg(g, [[x + i - 1.4, y + j - 1.4], [x + i - 1.3, y + j + 1.4]], 'rgba(60,44,24,.6)', 0.45);
        if (fine) { seg(g, [[x + i + 1.1, y + j - 1.4], [x + i + 1.2, y + j + 1.4]], '#a58f62', 0.35); g.beginPath(); g.ellipse(x + i + 2.6, y + j, 0.55, 1.1, 0, 0.6, 5.4); g.strokeStyle = L(q, 1.25); g.lineWidth = 0.22; g.stroke(); for (let k = 0; k < 4; k++) seg(g, [[x + i - 3.1 + k * 1.5, y + j - 0.1], [x + i - 2.3 + k * 1.5, y + j - 0.05]], L(q, k % 2 ? 1.2 : 0.7), 0.2); }
      }
      return;
    }
    case 'dairy':
      path(g, [[x - 3.6, y - 3.4], [x + 0.4, y - 3.4], [x + 0.1, y], [x - 3.3, y]], '#6d5335'); path(g, [[x - 3.6, y - 3.4], [x - 1.8, y - 3.4], [x - 1.8, y], [x - 3.3, y]], '#947449');
      seg(g, [[x - 3.4, y - 1.1], [x + 0.2, y - 1.1]], '#4b3a26', 0.5); oval(g, x - 1.6, y - 3.4, 2, 0.75, '#e4dabb'); 
      for (const j of [0, -1.8]) { g.lineCap = 'butt'; seg(g, [[x + 0.5, y + j - 0.9], [x + 4, y + j - 0.9]], '#a98c4c', 1.5); g.lineCap = 'round'; oval(g, x + 2.25, y + j - 1.7, 1.75, 0.65, '#d4bb78'); }
      return;
    case 'meat':
      oval(g, x, y - 2.4, 3.9, 2.3, '#6d2f28', -0.25); oval(g, x - 0.5, y - 2.9, 3.1, 1.6, '#94463a', -0.25); oval(g, x - 1.1, y - 3.6, 2.2, 0.6, '#d6bfa2', -0.25);
      seg(g, [[x + 2.9, y - 3.5], [x + 5, y - 4.6]], '#d9cfb6', 1);
      for (const i of [-1.6, -0.3, 1]) seg(g, [[x + i, y - 2.8 - i * 0.2], [x + i + 0.4, y - 1.2 - i * 0.2]], 'rgba(222,196,170,.55)', 0.4);
      return;
    case 'ale':
      g.lineCap = 'butt';
      seg(g, [[x - 3.6, y - 2.9], [x + 3, y - 2.9]], '#4d351f', 5.4); seg(g, [[x - 2.2, y - 2.9], [x + 1.8, y - 2.9]], '#5c4127', 6);
      seg(g, [[x - 3.4, y - 3.8], [x + 2.8, y - 3.8]], '#83613b', 2.6); seg(g, [[x - 3, y - 4.7], [x + 2.4, y - 4.7]], '#a58255', 0.9);
      for (const i of [-2.7, -1, 0.7, 2.2]) seg(g, [[x + i, y - 5.9], [x + i, y]], 'rgba(38,28,20,.75)', 0.6);
      g.lineCap = 'round';
      oval(g, x + 3, y - 2.9, 1.1, 2.7, '#6f5132'); oval(g, x + 2.95, y - 2.95, 0.7, 2.1, '#957248'); oval(g, x + 3, y - 1.6, 0.35, 0.35, '#2e2013');
      if (fine) { for (const j of [-4.4, -3.4, -2.4, -1.4]) seg(g, [[x - 2.4, y + j], [x + 2, y + j]], 'rgba(30,18,8,.35)', 0.22); for (const i of [-2.7, -1, 0.7, 2.2]) seg(g, [[x + i, y - 5.2], [x + i, y - 4]], 'rgba(190,186,176,.6)', 0.3); }
      return;
    default: ball(g, x, y - 3, 3.4, 3, '#9a835e');
  }
}

/** Where goods wait at a flag: long ones laid in a pile behind, the rest heaped before them. (x, y) is the foot of the heap's middle. */
export function stackLoads(g: Ctx, shade: Ctx, goods: readonly Good[], x: number, y: number): void {
  const all = [...goods.slice(0, 12)].sort();
  const beams = all.filter(q => LONG[q]);
  const rest = all.filter(q => !LONG[q]);
  const down = (px: number, py: number, w: number, h: number) => {
    shade.beginPath();
    const hx = (h * SHADOW[0]) / K;
    const hy = (h * SHADOW[1]) / K;
    shade.moveTo(px - w - 0.4, py + 0.7);
    shade.lineTo(px - w + hx * 0.7, py + 0.9 + hy);
    shade.lineTo(px + w * 0.8 + hx, py + 0.6 + hy);
    shade.lineTo(px + w * 0.9 + hx, py - 2.6 + hy);
    shade.lineTo(px + w, py - 3);
    shade.fill();
  };
  shade.fillStyle = SHADE;
  // Logs and boards lie in courses, each course one shorter than the one below, the ends never quite even.
  if (beams.length) {
    const by = rest.length ? y - 4 : y;
    let left = beams.length;
    let i = 0;
    let row = left > 9 ? 5 : left > 5 ? 4 : left > 2 ? 3 : left;
    down(x, by, 11.5, left > 5 ? 9 : left > 2 ? 6.5 : 3.5);
    for (let h = 0; left > 0; h++, row = Math.max(1, row - 1)) {
      const n = Math.min(row, left);
      for (let j = 0; j < n; j++, i++) {
        const w = LONG[beams[i]]! / 2;
        const o = (hash(i, 77) - 0.5) * 2.4;
        const py = by - (n - 1 - j) * 2.5 - h * 3.1 - (h ? 0.8 : 0) + 1;
        long(g, beams[i], [x - w + o, py - 2.7], [x + w + o, py - 1.6], true);
      }
      left -= n;
    }
  }
  // Sacks and baskets: one row, then a row behind, then more in the hollows between.
  const n = rest.length;
  const front = n <= 3 ? n : n <= 7 ? 3 : 4;
  const back = n <= 3 ? 0 : Math.min(n - front, front - 1);
  const spots: [number, number, number][] = [];
  for (let i = 0; i < back; i++) spots.push([(i - (back - 1) / 2) * 6.8, -3.6, 0]);
  const upper = n - front - back;
  for (let i = 0; i < Math.min(upper, 2); i++) spots.push([(i - (Math.min(upper, 2) - 1) / 2) * 6.6, -3.4, 5]);
  for (let i = 0; i < front; i++) spots.push([(i - (front - 1) / 2) * 6.8, 0, 0]);
  for (let i = 2; i < upper; i++) spots.push([(i - 2 - (upper - 3) / 2) * 6.6, 0.1, 4.8]);
  if (n) down(x, y, (front * 6.8) / 2, n > 7 ? 10 : 6.5);
  spots.forEach(([i, j, h], q) => drawLoad(g, rest[q], x + i + (hash(q, 9) - 0.5) * 1.1, y + j - h + (hash(q, 10) - 0.5) * 0.9));
}

// -------------------------------------------------------------------------------------------------------------- people

/** Madder, woad, weld, moss, walnut, and the wool as it came: all of them washed and worn. */
const DYE = ['#8c4a3c', '#4b6178', '#a18846', '#66714a', '#6d5342', '#8b8272', '#7b5a63', '#5d6a63'];
/** A carrier's hood is his mark, so it keeps more of its colour. */
const HOOD = ['#a5402f', '#3f6393', '#59783f', '#ba8b35', '#744f7b', '#3f7a78'];
const HOSE = ['#4c4238', '#5b4c3b', '#463c3a', '#5a5548', '#3f4348'];
const SKIN = ['#d3a37c', '#c9966f', '#dcb08c', '#bb8761'];
const HAIR = ['#4a3423', '#6a4a2b', '#2f241c', '#8a6a3e'];

type Cap = 'hood' | 'coif' | 'straw' | 'veil' | 'hair' | 'felt' | 'tonsure' | 'kettle' | 'steel' | 'sallet';
export interface Look { coat: string; hood: string; hose: string; skin: string; hair: string; cap: Cap; woman: boolean; old: boolean; apron: boolean; beard: boolean; size: number; off: number; stand: number; stout: number; cloak: string; /** Skirts to the ankle. */ gown: boolean; /** Length of step against the common run. */ step: number; patch: boolean; /** Black over the shoulders and down the front, on a monk. */ scapular: boolean; wimple: boolean; /** A quilted jack, the band of his house across it, and a bag of arrows at his back. */ jack?: boolean; sash?: string; bag?: boolean; /** Steel from neck to heel under the coat. */ plate?: boolean }
const looks = new Map<string, Look>();
/** The heaviest work was men's, by the custom of the time. */
const MEN = new Set<Act | Chore | Drill>(['saw', 'chop', 'pick', 'hammer', 'scythe', 'mow', 'plough', 'fish', 'dig']);
function lookOf(id: number, role: Person['role'], season: Season, act?: Act | Chore | Drill | null, as?: Guise, arms?: Armed): Look {
  const man = !!arms || (!!act && MEN.has(act));
  const own = `${as ?? role}${season}${man ? 'm' : ''}${arms ? `${arms.arm}${arms.house}${arms.lead ? 'l' : ''}${arms.plain ? 'p' : ''}${arms.plate ? 'h' : ''}${arms.late ? 't' : ''}` : ''}/${id}`;
  const known = looks.get(own);
  if (known) return known;
  if (looks.size > 3000) looks.clear();
  // Two dozen of each calling, so that frames can be shared; each still keeps his own time and his own way of standing.
  const make = dress(((id % VARIANTS) + VARIANTS) % VARIANTS, role, season, man, as);
  const own1 = { ...make, off: hash(id, 41), stand: Math.floor(hash(id, 43) * 4) };
  const l = arms ? harness(own1, ((id % 12) + 12) % 12, arms) : own1;
  looks.set(own, l);
  return l;
}
/** What sets one man off from the next in time: known to whoever must keep step with him. */
export const offOf = (id: number): number => hash(id, 41);
const VARIANTS = 24;
function dress(id: number, role: Person['role'], season: Season, man: boolean, as?: Guise): Look {
  const q = stream(id * 7919 + (role === 'carrier' ? 1 : role === 'worker' ? 2 : role === 'mason' ? 3 : 4) * 101);
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(q() * a.length)];
  const luck = q();
  const woman = as ? as === 'wife' || (as === 'child' && luck < 0.45) : luck < (man ? 0 : role === 'mason' ? 0 : role === 'carrier' ? 0.25 : 0.42);
  const old = q() < 0.2 ? !as || as === 'elder' || as === 'priest' : as === 'elder';
  const carrier = role === 'carrier';
  const c = q();
  const cap: Cap = carrier ? 'hood' : woman ? (c < 0.62 ? 'veil' : season === 1 || season === 2 ? 'straw' : 'hood') : season === 3 ? (c < 0.75 ? 'hood' : 'felt') : c < 0.24 ? 'coif' : c < 0.48 ? 'straw' : c < 0.7 ? 'hood' : c < 0.86 ? 'hair' : 'felt';
  // Undyed linen: no two washed quite the same.
  const linen = mix('#d9ceb2', '#c9b994', q());
  const look: Look = {
    coat: carrier ? linen : mix(pick(DYE), '#8b7f6c', q() * 0.3), hood: carrier ? HOOD[(((id * 5) % 6) + 6) % 6] : mix(pick(DYE), '#6d6455', q() * 0.35),
    hose: pick(HOSE), skin: pick(SKIN), hair: old ? '#a49c8f' : pick(HAIR), cap, woman, old,
    apron: role === 'mason' || (role === 'worker' && q() < 0.55) || (woman && !carrier && q() < 0.6), beard: !woman && q() < (old ? 0.85 : 0.5),
    size: (woman ? 0.95 : 1) * (0.965 + q() * 0.07) * (old ? 0.975 : 1), off: q(), stand: Math.floor(q() * 4), stout: 0.94 + q() * 0.18, cloak: mix(pick(DYE), '#4d463c', 0.35 + q() * 0.3),
    gown: woman, step: old ? 0.87 : 0.95 + q() * 0.1, patch: q() < 0.45, scapular: false, wimple: woman && cap === 'veil' && q() < 0.55,
  };
  if (as === 'child') Object.assign(look, { size: 0.6 + q() * 0.12, cap: woman ? (q() < 0.4 ? 'veil' : 'hair') : q() < 0.35 ? 'coif' : 'hair', beard: false, apron: false, step: 1.05, wimple: false, patch: true });
  if (as === 'elder') Object.assign(look, { cap: q() < 0.5 ? 'felt' : 'coif', beard: true, apron: false });
  if (as === 'priest') Object.assign(look, { coat: '#3f3a38', gown: true, cap: 'tonsure', apron: false, beard: false, hair: old ? '#a49c8f' : '#4a3423' });
  if (as === 'monk') Object.assign(look, { coat: '#8e887a', gown: true, cap: 'tonsure', apron: false, beard: false, scapular: true });
  if (as === 'packman') Object.assign(look, { cap: 'felt', hood: '#6b4a2e', beard: true, apron: false, coat: mix(pick(DYE), '#5d4a36', 0.45) });
  return look;
}

/** How a body is held: hips, shoulders, hands and feet, in f, r, z. */
export interface Pose {
  /** Hips forward and to the side, and how far they are let down. */
  hf: number; hr: number; drop: number;
  /** Shoulders forward of the hips, and turned (left one forward when above nought). */
  lean: number; twist: number;
  l: P3; r: P3;
  /** Feet: forward, out from the middle, off the ground. */
  fl: P3; fr: P3;
  /** The head: turned aside in radians, and nodded down. */
  look: number; nod: number;
  /** How far the load has swung behind the body. */
  lag: number;
  /** How far his skirts and hood stream out behind him, 0 to 1. */
  flow?: number;
}

/** The leg's part in the stride at this phase: where the foot is, forward and up. Down for the first six tenths. */
function step(p: number, stride: number, down: number, lift: number): [number, number] {
  const u = frac(p);
  const half = (stride * down) / 2;
  if (u < down) {
    const q = u / down;
    // The heel comes up before the toe leaves.
    return [half - stride * u, q > 0.72 ? ((q - 0.72) / 0.28) ** 2 * 0.9 : 0];
  }
  const q = (u - down) / (1 - down);
  const e = q * q * (3 - 2 * q);
  return [mid(-half, half, e), 0.9 * (1 - q) * (1 - q) + lift * Math.sin(Math.PI * Math.min(1, q * 1.12)) * (q < 0.89 ? 1 : 0)];
}
const swing = (p: number) => Math.cos(TAU * p);

export function walking(phase: number, heavy: number, laden: boolean, old: boolean, stretch = 1, rush = 0, own = 1, slope = 0): Pose {
  // Outrunning his own legs, he flings them wider rather than faster: a flat sprint, most of it off the ground.
  const s = (laden ? LADEN : STRIDE) * stretch * own * (1 + rush * 0.22);
  // From a long walk he breaks into a trot: each foot is down for less of the stride, and between the two he is off the ground.
  const run = ease((stretch - 1.25) / 0.8) * (laden ? 0.8 : 1);
  const down = mid(laden ? 0.64 : 0.6, 0.4 - rush * 0.08, run);
  const foot = (p: number): P3 => {
    const [f, z] = step(p, s, down, 1.5 - heavy * 0.4 + run * 1.1);
    const q = (frac(p) - down) / (1 - down);
    // The heel comes up behind before the knee is brought through.
    return [f, 0, q > 0 ? z + run * 2.7 * Math.sin(Math.PI * Math.min(1, q * 1.7)) ** 2 * (q < 0.59 ? 1 : 0) : z];
  };
  const [[af, , az], [bf, , bz]] = [foot(phase), foot(phase + 0.5)];
  // Lowest just after each foot lands, highest as the legs pass, or at a trot as he leaves the ground.
  const bob = (p: number) => Math.cos(TAU * 2 * (p - mid(0.33, 0.44, run)));
  const arm = swing(phase - 0.04) * (old ? 0.32 : 0.46) * (1 + run * 0.45 + rush * 0.25);
  const drop = 0.4 - (0.36 + run * 0.42) * bob(phase) + heavy * 0.45 + (stretch - 1) * 0.35;
  const lean = 0.65 + (old ? 0.7 : 0) + heavy * 1.5 + run * 1.35 + rush * 1.5 + clamp(slope, -0.6, 1) * 1.7 + 0.15 * bob(phase - 0.1);
  // Each arm hangs from the shoulder and swings against its leg, the elbow giving as it comes forward.
  // At a trot the elbows are bent and the hands come up.
  const hang = (a: number, side: number): P3 => { const n = 6.75 - Math.max(0, a) * 1.3; const e = NECK - drop - 1.2; return [mid(lean + n * Math.sin(a + 0.06), lean + 1.5 + a * 3.6, run), side * mid(2.75, 2.2, run), mid(e - n * Math.cos(a + 0.06), e - 4.1 + a * 1.7, run)]; };
  return {
    hf: 0, hr: -0.42 * Math.sin(TAU * phase + 0.35), drop, lean, twist: -0.62 * swing(phase - 0.02) * (1 - heavy * 0.5),
    l: hang(-arm, -1), r: hang(arm, 1),
    fl: [af, -0.95, az], fr: [bf, 0.95, bz], look: 0, nod: heavy * 0.5, lag: 0.5 * (bob(phase - 0.09) - bob(phase)),
    flow: clamp(run * 0.55 + rush * 0.45),
  };
}

function idling(t: number, l: Look): Pose {
  const q = t / 5.3 + l.off * 40;
  // His weight goes over to one leg, and some seconds later to the other.
  const w = Math.floor(q);
  const side = (n: number) => (n % 2 ? 1 : -1) * (0.5 + 0.5 * hash(n, 3));
  const over = mid(side(w), side(w + 1), ease((frac(q) - 0.75) / 0.25));
  const breath = Math.sin(t * 1.7 + l.off * 9);
  const lq = t / 2.9 + l.off * 17;
  const lw = Math.floor(lq);
  const gaze = (n: number) => (hash(n, Math.floor(l.off * 999)) - 0.5) * 2.2;
  const look = mid(gaze(lw), gaze(lw + 1), ease((frac(lq) - 0.7) / 0.16));
  const p: Pose = {
    hf: 0, hr: over * 0.75, drop: 0.12 + 0.1 * Math.abs(over), lean: 0.15 + (l.old ? 0.6 : 0) + breath * 0.05, twist: over * 0.2,
    l: [0.7, -2.7 + over * 0.3, 8.2 + breath * 0.12], r: [0.7, 2.7 + over * 0.3, 8.2 + breath * 0.12],
    fl: [0.5 + over * 0.4, -1.2 + Math.min(0, over) * 0.3, 0], fr: [-0.2 - over * 0.4, 1.2 + Math.max(0, over) * 0.3, 0], look, nod: breath * 0.04, lag: 0,
  };
  if (l.stand === 1) p.r = [0.7, 2.5, 11.2];
  if (l.stand === 2) { p.l = [2.2, 0.9, 13 + breath * 0.15]; p.r = [2.4, -0.9, 12.4 + breath * 0.15]; }
  if (l.stand === 3) { p.l = [2.1, -0.4, 10.4]; p.r = [2.2, 0.4, 10.2]; }
  return p;
}
function blend(a: Pose, b: Pose, t: number): Pose {
  const v = (p: P3, q: P3): P3 => [mid(p[0], q[0], t), mid(p[1], q[1], t), mid(p[2], q[2], t)];
  return { hf: mid(a.hf, b.hf, t), hr: mid(a.hr, b.hr, t), drop: mid(a.drop, b.drop, t), lean: mid(a.lean, b.lean, t), twist: mid(a.twist, b.twist, t), l: v(a.l, b.l), r: v(a.r, b.r), fl: v(a.fl, b.fl), fr: v(a.fr, b.fr), look: mid(a.look, b.look, t), nod: mid(a.nod, b.nod, t), lag: mid(a.lag, b.lag, t) };
}

const HIP = 10.4;
const NECK = 16.2;
/** How much of a length along the ground shows when it runs toward the viewer: less for the body, more for the feet, which must hold the road. */
const BODY = 0.6;
const FEET = 0.86;

/** The joint between two bones of these lengths, bent toward `hint`. */
function joint(a: P3, b: P3, la: number, lb: number, hint: P3): P3 {
  const d: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const n = Math.max(0.01, Math.hypot(...d));
  const u: P3 = [d[0] / n, d[1] / n, d[2] / n];
  const m = Math.min(n, la + lb - 0.02);
  const along = (la * la - lb * lb + m * m) / (2 * m);
  const out = Math.sqrt(Math.max(0, la * la - along * along));
  const k = hint[0] * u[0] + hint[1] * u[1] + hint[2] * u[2];
  const h: P3 = [hint[0] - u[0] * k, hint[1] - u[1] * k, hint[2] - u[2] * k];
  const hn = Math.max(0.01, Math.hypot(...h));
  const s = (n > m ? n / m : 1) * along;
  return [a[0] + u[0] * s + (h[0] / hn) * out, a[1] + u[1] * s + (h[1] / hn) * out, a[2] + u[2] * s + (h[2] / hn) * out];
}

/** What an act adds to the figure: the pose, what he holds, and what he works on. `front` draws over the body, `back` under it. */
export interface Work { pose: Pose; tool?: (g: Ctx) => void; prop?: (g: Ctx) => void; after?: (g: Ctx) => void; sleeves?: boolean; ride?: number }
export type Put = (f: number, r: number, z: number) => P2;

export const stance = (o: Partial<Pose>): Pose => ({ hf: 0, hr: 0, drop: 0.4, lean: 0.6, twist: 0, l: [2, -2, 10], r: [2, 2, 10], fl: [2.3, -1.5, 0], fr: [-2.1, 1.5, 0], look: 0, nod: 0.5, lag: 0, ...o });
/** A shaft from a grip: how far along it a point is, given its pitch and yaw. */
export const shaft = (gf: number, gr: number, gz: number, pitch: number, yaw: number) => {
  const c = Math.cos(pitch);
  const d: P3 = [c * Math.cos(yaw), c * Math.sin(yaw), Math.sin(pitch)];
  return (n: number): P3 => [gf + d[0] * n, gr + d[1] * n, gz + d[2] * n];
};
export const RAD = Math.PI / 180;
export const WOOD = '#83643f';

/** The seconds one round of each act takes. */
const ROUND: Record<Act, number> = { saw: 2, chop: 1.75, pick: 2, dig: 3.1, hammer: 1.5, knead: 1.7, fish: 8.5, rake: 2.1, stir: 2.7, scythe: 2.2, mow: 2.2, plough: 2, sow: 1.5 };

function working(o: Person, act: Act, l: Look, P: Put, props: boolean, phase: number): Work {
  const T = ROUND[act] * (0.94 + l.off * 0.12);
  const time = o.t + l.off * T * 7;
  const u = frac(time / T);
  const turn = Math.floor(time / T);
  const since = (at: number) => (u - at) * T;
  const at = (p: P3): P2 => P(p[0], p[1], p[2]);
  const seed = o.id * 31 + turn;

  if (act === 'chop' || act === 'pick') {
    const pick = act === 'pick';
    const n = pick ? 10 : 9.6;
    const [hf, drop, lean, gf, gz, pitch, slide] = key(u, pick
      ? [[0, 0, 0, 0.6, 1.2, 3.4, 10, 12, 4], [0.4, 0, -0.5, 0.2, -0.8, 1.6, 17.6, 112, 5.6], [0.47, 0, -0.6, 0.15, -1, 1.4, 17.9, 122, 5.2], [0.59, 1, 0.9, 2.1, 3.9, 4.6, 8.1, -40, 2], [0.66, 0, 0.9, 2, 3.8, 4.6, 8.3, -38, 2], [0.8, 0, 0.4, 1.4, 2.6, 4.2, 9.6, -30, 2.6], [1, 0, 0, 0.6, 1.2, 3.4, 10, 12, 4]]
      : [[0, 0, 0, 0.5, 1, 3.2, 10.8, 30, 4], [0.4, 0, -0.6, 0.1, -0.9, 1.6, 17.8, 118, 5.6], [0.48, 0, -0.7, 0.05, -1.1, 1.3, 18.1, 130, 5.2], [0.6, 1, 0.9, 1.7, 3.3, 4.7, 9.1, -27, 2], [0.68, 0, 0.9, 1.6, 3.2, 4.7, 9.3, -25, 2], [1, 0, 0, 0.5, 1, 3.2, 10.8, 30, 4]]);
    const s = shaft(gf, 0.2, gz, pitch * RAD, 0);
    const strike = pick ? 0.59 : 0.6;
    const hit: P2 = pick ? P(11.8, 0, 1.6) : P(13, 0, 4.4);
    return {
      pose: stance({ hf, drop, lean, l: s(0.3), r: s(slide), nod: 0.4 + drop * 0.3 }), sleeves: true,
      tool: g => {
        seg(g, [at(s(-0.6)), at(s(n))], L(WOOD, 0.95), 0.95);
        const h = s(n - 0.5);
        const a = (pitch - 90) * RAD;
        const e = (d: number, w: number): P2 => P(h[0] + Math.cos(a) * d + Math.cos(pitch * RAD) * w, h[1], h[2] + Math.sin(a) * d + Math.sin(pitch * RAD) * w);
        if (pick) { g.beginPath(); g.moveTo(...e(-4, -1.3)); g.quadraticCurveTo(...e(0, 0.9), ...e(4.2, -1.4)); g.strokeStyle = '#565b60'; g.lineWidth = 1.15; g.stroke(); seg(g, [e(-2.4, -0.4), e(0, 0)], '#9aa1a5', 0.5); }
        else { path(g, [e(-0.8, -0.9), e(1.2, -0.9), e(3.3, -1.9), e(3.3, 1.7), e(1.2, 0.9), e(-0.8, 0.9)], '#565c61'); path(g, [e(2.3, -1.4), e(3.4, -1.9), e(3.4, 1.7), e(2.3, 1.3)], '#b4bbbf'); }
      },
      prop: props ? g => {
        if (pick) {
          for (const [i, j, r, c] of [[12.8, -2.4, 2.6, '#7a766d'], [15, 1.2, 3.1, '#8d897f'], [11.6, 2.6, 2, '#6c6860'], [13, 0.4, 2.2, '#96928a']] as const) { const [px, py] = P(i, j, r * 0.4); path(g, [[px - r, py + r * 0.5], [px - r * 0.7, py - r * 0.5], [px - 0.1 * r, py - r * 0.85], [px + r * 0.8, py - r * 0.4], [px + r, py + r * 0.5]], L(c, 0.68)); path(g, [[px - r, py + r * 0.45], [px - r * 0.7, py - r * 0.5], [px - 0.1 * r, py - r * 0.85], [px + 0.1 * r, py + r * 0.2]], c); }
        } else {
          const w = Math.abs(P(0, 1, 0)[0]) * 0.75 + 0.35;
          const [cx, cy] = P(13, 0, 1.9);
          const d: P2 = [7.5 * w, 1.5 + (P(0, 1, 0)[1] < 0 ? -1 : 1) * 1.6];
          long(g, 'timber', [cx - d[0], cy - d[1]], [cx + d[0], cy + d[1]]);
          path(g, [[cx - 1.3, cy - 2.1], [cx + 1.3, cy - 2], [cx + 0.1, cy + 0.2]], '#d3b688');
          for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#c9ab7a' : '#a98a5c'; g.fillRect(cx - 6 + hash(o.id, i) * 12, cy + 2 + hash(i, o.id) * 3, 1.1, 0.6); }
        }
      } : undefined,
      after: g => {
        const q = since(strike);
        if (pick) { burst(g, ...hit, q, 0.42, 7, seed, ['#b7b2a6', '#77736a', '#e8d49a'], { up: 34, side: 20, r: 0.45 }); if (q > 0) puff(g, hit[0] + q * 5, hit[1] - q * 6, 1.6 + q * 7, '196,188,170', 0.4 - q * 0.6); }
        else burst(g, ...hit, q, 0.6, 8, seed, ['#e0c594', '#c5a671', '#f0dcb2'], { up: 40, side: 24, r: 0.7 });
      },
    };
  }

  if (act === 'dig') {
    // In, with the foot on it; back on the handle; up, and away to the side.
    const [hf, drop, lean, gf, gz, pitch, yaw, foot] = key(u, [
      [0, 0, 0, 0.5, 1.3, 3.6, 12, -66, 0, 0], [0.12, 0, 0, 0.3, 1.1, 3.8, 12.6, -70, 0, 1.6], [0.26, 1, 0.8, 1.5, 2.7, 4.2, 10.1, -68, 0, 1], [0.34, 0, 0.8, 1.5, 2.6, 4, 10, -66, 0, 1],
      [0.46, 0, -0.2, 1.5, 1.6, 1.8, 9.2, -42, 0, 0], [0.6, 0, -0.3, 0.5, 0.9, 1.6, 9.8, -16, 10, 0], [0.71, 1, 0.3, 0.4, 1.4, 2.4, 11.6, 6, 62, 0], [0.8, 2, 0.2, 0.5, 1.2, 2.4, 11.2, 0, 58, 0], [1, 0, 0, 0.5, 1.3, 3.6, 12, -66, 0, 0]]);
    const s = shaft(gf, 0, gz, pitch * RAD, yaw * RAD);
    const full = u > 0.34 && u < 0.69;
    const tip = s(12.4);
    const drops: P2 = P(11.6 * Math.cos(1) + 3, 11.6 * Math.sin(1) + 2, 9);
    return {
      pose: stance({ hf, drop, lean, twist: -yaw * 0.012, l: s(0.2), r: s(5), fl: [1.6, -1.3, 0], fr: foot > 0.05 ? [mid(-1.6, 5.4, Math.min(1, foot)), 0.8, foot * 2.2] : [-1.6, 1.5, 0], nod: 0.8, look: yaw * 0.008 }), sleeves: true,
      tool: g => {
        const e = s(8.6);
        const f = tip[2] < 0 ? s(12.4 + tip[2] / Math.sin(Math.abs(pitch) * RAD)) : tip;
        seg(g, [at(s(-0.4)), at(e)], L(WOOD, 0.95), 0.95);
        const a = at(e); const b = at(f);
        seg(g, [a, b], '#4e4a45', 2.4); seg(g, [[a[0] - 0.4, a[1]], [b[0] - 0.4, b[1]]], '#8a8478', 1);
        if (full) { const c = at(s(10.8)); ball(g, c[0], c[1] - 1.2, 2.2, 1.5, '#5d4630'); }
      },
      prop: props ? g => { const [hx, hy] = P(9.5, 0, 0); oval(g, hx, hy, 4.6, 2.2, '#33261a'); oval(g, hx + 0.4, hy + 0.5, 3.6, 1.4, '#231a12'); const [mx, my] = P(9, 10.5, 0); ball(g, mx, my - 1, 5, 2.8, '#5f4a33'); ball(g, mx - 1.8, my - 0.2, 2.2, 1.5, '#6c553b'); } : undefined,
      after: g => { const q = since(0.69); if (q > 0 && q < 0.4) burst(g, drops[0], drops[1], q, 0.42, 9, seed, ['#5d4630', '#4a3726', '#75593c'], { up: 10, side: 9, fall: 130, r: 0.95, floor: 9 }); },
    };
  }

  if (act === 'hammer') {
    // One full blow, then a light tap as the hammer rides back up.
    const [hf, drop, lean, rf, rz, pitch] = key(u, [[0, 0, 0, 0.5, 1.4, 4.4, 12.4, 40], [0.34, 0, -0.3, 0.3, 0.4, 1.4, 18.6, 112], [0.4, 0, -0.3, 0.3, 0.3, 1.3, 18.8, 118], [0.52, 1, 0.3, 0.9, 2.3, 4.6, 10.2, -8], [0.62, 2, 0.2, 0.7, 2, 4.4, 12, 28], [0.72, 1, 0.2, 0.8, 2.1, 4.6, 10.3, -6], [1, 0, 0, 0.5, 1.4, 4.4, 12.4, 40]]);
    const s = shaft(rf, 1.4, rz, pitch * RAD, -0.25);
    const hit = P(8.6, 0.2, 9.4);
    return {
      pose: stance({ hf, drop, lean, twist: (rz - 12) * -0.09, l: [5, -1.6, 9.9], r: [rf, 1.4, rz], nod: 0.9 }), sleeves: true,
      tool: g => {
        seg(g, [P(5, -1.6, 9.9), P(8.2, 0, 9.5)], '#4b4d50', 0.8);
        seg(g, [P(7, -0.3, 9.6), P(9.6, 0.5, 9.5)], u > 0.5 && u < 0.62 ? '#ffc56a' : '#e0803a', 1.1);
        seg(g, [at(s(-0.8)), at(s(4.6))], L(WOOD, 0.95), 0.9);
        const h = s(4.6); const a = (pitch - 90) * RAD;
        const e = (d: number): P2 => P(h[0] + Math.cos(a) * d, h[1], h[2] + Math.sin(a) * d);
        g.lineCap = 'butt'; seg(g, [e(-1.4), e(1.3)], '#4a4e52', 2.1); seg(g, [e(-1.3), e(0.2)], '#8d9498', 0.8); g.lineCap = 'round';
      },
      prop: props ? g => {
        const [bx, by] = P(8.4, 0, 0);
        path(g, [[bx - 2.9, by - 5], [bx + 2.9, by - 5], [bx + 3.2, by + 0.6], [bx - 3.2, by + 0.6]], '#4b3825'); path(g, [[bx - 2.9, by - 5], [bx - 0.4, by - 5], [bx - 0.4, by + 0.8], [bx - 3.2, by + 0.6]], '#6e5438'); oval(g, bx, by - 5, 2.9, 1.1, '#8a6c49');
        path(g, [[bx - 1.5, by - 5], [bx + 1.5, by - 5], [bx + 1, by - 7], [bx + 3.2, by - 9.2], [bx - 4.6, by - 9.2], [bx - 1, by - 7]], '#33363a'); path(g, [[bx - 5, by - 9.3], [bx - 2.6, by - 10], [bx + 3.3, by - 10], [bx + 3.2, by - 8.7], [bx - 2.6, by - 8.4]], '#5a5f64'); seg(g, [[bx - 2.6, by - 9.9], [bx + 3.2, by - 9.9]], '#a2a9ad', 0.45);
      } : undefined,
      after: g => { for (const [w, n] of [[0.52, 9], [0.72, 4]] as const) { const q = since(w); burst(g, ...hit, q, 0.34, n, seed + n, ['#ffd98a', '#ffab4a', '#fff3c9'], { up: 32, side: 34, r: 0.38, fall: 110, floor: 9 }); if (q > 0 && q < 0.08) puff(g, ...hit, 3.4, '255,196,110', 0.55); } },
    };
  }

  if (act === 'knead') {
    const [hf, drop, lean, hd, hz, wide] = key(u, [[0, 0, -0.1, 0.4, 1.4, 4.2, 11.2, 1], [0.16, 0, -0.2, 0.3, 1.1, 4, 12, 0.9], [0.44, 1, 0.9, 0.9, 3.5, 7, 10, 1.2], [0.55, 0, 0.9, 0.9, 3.5, 7.1, 10, 1.3], [0.8, 0, 0.1, 0.5, 1.8, 4.5, 11, 0.9], [1, 0, -0.1, 0.4, 1.4, 4.2, 11.2, 1]]);
    const alt = turn % 2 ? 0.35 : -0.35;
    const press = clamp((hd - 4) / 3);
    return {
      pose: stance({ hf, drop, lean, l: [hd + alt, -1.1 * wide, hz], r: [hd - alt, 1.1 * wide, hz], nod: 0.9 }), sleeves: true,
      prop: props ? g => {
        const A = P(3.4, -4.6, 8.8); const B = P(3.4, 4.6, 8.8); const C = P(9, 4.6, 8.8); const D = P(9, -4.6, 8.8);
        const q = [A, B, C, D].sort((a, b) => b[1] - a[1]);
        for (const [i, j] of [[3.8, -4.1], [3.8, 4.1], [8.6, -4.1], [8.6, 4.1]] as const) seg(g, [P(i, j, 8.4), P(i, j, 0.2)], '#523d28', 1.2);
        path(g, [A, B, C, D].map(([a, b]): P2 => [a, b + 1.4]), '#4c3823'); path(g, [A, B, C, D], '#a5875a'); seg(g, [q[0], q[1]], 'rgba(255,240,205,.4)', 0.4);
        const [px, py] = P(mid(5.4, 6.6, press), 0, 9.4);
        oval(g, px, py + 0.3, 2.9 + press * 0.8, 1.7 - press * 0.3, '#a8976f'); oval(g, px - 0.3, py - 0.3, 2.5 + press * 0.8, 1.3 - press * 0.3, '#e0d3b0');
      } : undefined,
      after: g => { const q = since(0.44); if (q > 0 && q < 0.5) { const [px, py] = P(7, 0, 10); puff(g, px + q * 3, py - q * 5, 1.5 + q * 5, '240,234,216', 0.3 - q * 0.6); } },
    };
  }

  if (act === 'stir') {
    const a = u * TAU;
    const e: P3 = [8.6 + Math.cos(a) * 2, Math.sin(a) * 2, 6];
    const top: P3 = [4.7 + Math.cos(a - 0.5) * 1.5, Math.sin(a - 0.5) * 1.5, 14.4 + Math.sin(a) * 0.3];
    const on = (n: number): P3 => [mid(top[0], e[0], n), mid(top[1], e[1], n), mid(top[2], e[2], n)];
    return {
      pose: stance({ hf: Math.cos(a - 0.3) * 0.5, hr: Math.sin(a - 0.4) * 0.4, drop: 0.5 - Math.cos(a) * 0.2, lean: 1.8 + Math.cos(a - 0.5) * 0.8, twist: Math.sin(a - 0.5) * 0.35, l: on(0.42), r: on(0.08), nod: 0.8 }), sleeves: true,
      prop: props ? g => {
        const [bx, by] = P(8.6, 0, 0);
        path(g, [[bx - 5, by - 7.6], [bx + 5, by - 7.6], [bx + 4.3, by + 0.6], [bx - 4.3, by + 0.6]], '#523c26'); path(g, [[bx - 5, by - 7.6], [bx - 0.6, by - 7.6], [bx - 0.6, by + 1.2], [bx - 4.3, by + 0.6]], '#7d6140');
        for (const i of [-3.4, -1.7, 0.2, 2, 3.6]) seg(g, [[bx + i, by - 7], [bx + i * 0.87, by + 0.6]], 'rgba(30,20,10,.35)', 0.4);
        for (const z of [5.8, 1.6]) { g.beginPath(); g.ellipse(bx, by - z, 4.9 - (5.8 - z) * 0.08, 1.7, 0, 0, Math.PI); g.strokeStyle = '#35312c'; g.lineWidth = 0.7; g.stroke(); }
        oval(g, bx, by - 7.6, 5, 2.4, '#8f7350'); oval(g, bx, by - 7.4, 4.2, 1.9, '#5b4426'); oval(g, bx + Math.cos(a) * 0.8, by - 7.2, 2.7, 0.9, 'rgba(206,176,120,.5)', a * 0.1);
      } : undefined,
      tool: g => seg(g, [at(on(-0.06)), at(on(0.93))], L(WOOD, 1), 0.95),
      after: g => { const [bx, by] = P(8.6, 0, 8); for (let i = 0; i < 3; i++) { const q = frac(o.t * 0.4 + i / 3 + l.off); puff(g, bx - 1.5 + i * 1.6 + q * 4 + Math.sin(q * 5 + i) * 0.8, by - 1 - q * 12, 1.3 + q * 2.6, '232,228,216', 0.32 * Math.sin(q * Math.PI)); } },
    };
  }

  if (act === 'rake') {
    const [hf, drop, lean, gf, gz, pitch] = key(u, [[0, 0, -0.5, 0.4, 0.2, 1.6, 12.2, -44], [0.2, 0, -0.3, 0.4, 0.8, 2.4, 13.2, -34], [0.45, 0, 0.9, 0.9, 3.3, 5, 11.4, -32], [0.52, 0, 0.9, 1, 3.3, 5, 10.6, -35], [1, 0, -0.5, 0.4, 0.2, 1.6, 12.2, -44]]);
    const s = shaft(gf, 0.6, gz, pitch * RAD, 0);
    const h = s(16.6);
    const pull = u > 0.52 ? h[0] : key(u, [[0, 0, 12.6], [0.3, 0, 12.6], [0.52, 0, 17.4], [1, 0, 12]])[0];
    return {
      pose: stance({ hf, drop, lean, l: s(5.4), r: s(0.4), nod: 0.7 }),
      tool: g => {
        seg(g, [at(s(-1)), at(h)], L(WOOD, 1), 0.85);
        seg(g, [P(h[0], h[1] - 3.2, h[2]), P(h[0], h[1] + 3.2, h[2])], '#6b5032', 0.9);
        g.beginPath(); for (let i = -3; i <= 3; i++) { g.moveTo(...P(h[0], h[1] + i, h[2])); g.lineTo(...P(h[0] - 0.4, h[1] + i, h[2] - 1.3)); } g.strokeStyle = '#8f7048'; g.lineWidth = 0.45; g.stroke();
      },
      prop: props ? g => {
        const [mx, my] = P(9.6, 0, 0.6); oval(g, mx, my, 3.6, 2.2, '#8a7b42'); oval(g, mx - 0.6, my - 0.7, 2.7, 1.4, '#b3a35c');
        for (let i = 0; i < 12; i++) { const drag = i < 7 ? Math.min(pull, 17) - 1 - hash(i, o.id) * 1.6 : 10 + hash(i, 4) * 9; const [px, py] = P(drag, (hash(i, 8) - 0.5) * 7, 0.4); seg(g, [[px - 1.3, py + hash(i, 1) - 0.5], [px + 1.3, py - hash(i, 2) + 0.5]], i % 2 ? '#c6b670' : '#94864a', 0.5); }
      } : undefined,
    };
  }

  if (act === 'scythe' || act === 'mow') {
    // Drawn back to the right, swept round to the left from the hips, and carried back clear of the ground.
    const [yaw, high, hr, lean] = key(u, [[0, 0, 62, 0.8, 0.5, 1.6], [0.1, 0, 66, 0.5, 0.6, 1.7], [0.5, 0, -52, 0, -0.6, 2.2], [0.58, 2, -60, 0.4, -0.6, 2], [0.8, 0, 10, 2.4, 0, 1.4], [1, 0, 62, 0.8, 0.5, 1.6]]);
    const a = yaw * RAD;
    const wide = 10.6;
    const heel: P3 = [Math.cos(a) * wide + 1.4, Math.sin(a) * wide, 0.7 + high];
    const top: P3 = [Math.cos(a) * 1.6, Math.sin(a) * 1.4 + 0.6, 13.6 + high * 0.4];
    const on = (n: number): P3 => [mid(top[0], heel[0], n), mid(top[1], heel[1], n), mid(top[2], heel[2], n)];
    const b = a - 1.75;
    const blade = (n: number, w = 0): P2 => P(heel[0] + Math.cos(b) * n + Math.cos(a) * (w + (n * (8.6 - n)) * 0.045), heel[1] + Math.sin(b) * n + Math.sin(a) * (w + (n * (8.6 - n)) * 0.045), heel[2]);
    const straw = act === 'mow' ? ['#7d9147', '#5f7638', '#98a85c'] : ['#c3a558', '#a1843f', '#dcc27c'];
    const small = step(time / T / 2, 5, 0.6, 0.9);
    const other = step(time / T / 2 + 0.5, 5, 0.6, 0.9);
    return {
      pose: stance({ hr, lean, twist: -a * 0.85, drop: 0.7, l: on(0.12), r: on(0.42), fl: [small[0] + 0.8, -1.9, small[1]], fr: [other[0] - 0.4, 1.9, other[1]], look: a * 0.4, nod: 0.7 }), sleeves: true,
      tool: g => {
        const m = on(0.55);
        g.beginPath(); g.moveTo(...at(top)); g.quadraticCurveTo(...P(m[0] + 0.4, m[1] + 0.9, m[2] + 1.3), ...at(heel)); g.strokeStyle = L(WOOD, 1); g.lineWidth = 0.95; g.stroke();
        path(g, [blade(0, -0.5), blade(3, -0.2), blade(6, 0), blade(8.8, 0.1), blade(6, 0.75), blade(3, 0.95), blade(0, 0.8)], '#5d656a'); seg(g, [blade(0, -0.4), blade(3, -0.1), blade(6, 0.1), blade(8.6, 0.1)], '#d0d6d8', 0.45);
      },
      prop: props ? g => {
        // What stands before him, falling as the blade comes by, and the swathe laid to his left.
        for (let i = 0; i < 22; i++) {
          const w = mid(58, -48, i / 21) * RAD;
          const d = 12.2 + hash(i, o.id) * 3.4;
          const cut = u > 0.1 && yaw * RAD < w + 0.15 && d < 14.2;
          const fall = cut ? ease((w + 0.15 - yaw * RAD) * 2.2) * (u < 0.62 ? 1 : 1 - ease((u - 0.72) / 0.2)) : 0;
          if (cut && u > 0.72 && fall < 0.05) continue;
          const [px, py] = P(Math.cos(w) * d, Math.sin(w) * d, 0);
          const h = 5 + hash(i, 7) * 2;
          const tip: P2 = [px + (hash(i, 5) - 0.4) * 1.6 + Math.sin(o.t * 1.6 + px * 0.2) * 0.5 - fall * 4, py - h * (1 - fall * 0.9)];
          seg(g, [[px, py], tip], straw[i % 3], 0.65);
          if (act === 'scythe') seg(g, [tip, [tip[0] + 0.3, tip[1] + 1.4]], straw[2], 0.8);
        }
        for (let i = 0; i < 11; i++) { const f = 5 - i * 1.3 + hash(i, 3) * 2; const w = -11.5 + hash(i, 4) * 2; seg(g, [P(f - 1, w - 1.7, 0.4), P(f + 1.2, w + 1.6, 0.5 + hash(i, 6))], straw[i % 3], 0.6); }
      } : undefined,
      after: g => { if (u > 0.16 && u < 0.6) { const [px, py] = blade(5); burst(g, px, py - 1.5, (u - 0.16) % 0.14, 0.3, 4, seed + Math.floor(u * 9), straw, { up: 18, side: 14, r: 0.5, floor: 2 }); } },
    };
  }

  if (act === 'sow') {
    // The arm goes round once in every two steps, as a sower keeps his time by his feet.
    const base = walking(phase, 0.1, false, l.old);
    const w = o.pace === 0 ? u : frac(phase);
    const [rf, rr, rz] = key(w, [[0, 0, 2, -1.2, 11.4], [0.18, 0, 1.6, -1.4, 11.2], [0.45, 0, -0.4, 5, 11.8], [0.52, 2, -0.8, 5.4, 12], [0.76, 1, 5.6, 2, 13.6], [0.84, 2, 5.4, -0.6, 13.2], [1, 0, 2, -1.2, 11.4]]);
    return {
      pose: { ...(o.pace === 0 ? stance({}) : base), l: [2.3, -2.6, 11], r: [rf, rr, rz], twist: (rr - 2) * -0.12, nod: 0.3, look: (rr - 1) * 0.06 },
      tool: g => { const [bx, by] = P(1.9, -1.8, 9.4); const [sx, sy] = P(-0.6, 1.4, NECK - 0.6); const [tx, ty] = P(1.6, -1.6, 11.6); seg(g, [[sx, sy], [tx, ty]], '#7d6a48', 0.7); basket(g, bx, by + 1.4, 2.9, 3); oval(g, bx, by - 1.8, 2.3, 0.8, '#c9ac68'); },
      after: g => {
        const q = (w - 0.62) * (o.pace === 0 ? T : 1.2);
        if (q < 0 || q > 0.45) return;
        g.fillStyle = '#dcc283'; g.globalAlpha = clamp((0.45 - q) / 0.15);
        for (let i = 0; i < 16; i++) { const a = mid(1.2, -0.5, i / 15); const d = 5 + q * (16 + hash(i, seed) * 16); const [px, py] = P(Math.cos(a) * d, Math.sin(a) * d, Math.max(0.2, 13 + hash(seed, i) * 1.5 + 8 * q - 95 * q * q)); g.fillRect(px, py, 0.65, 0.65); }
        g.globalAlpha = 1;
      },
    };
  }

  if (act === 'fish') {
    // Gather, swing back, cast; let it sink; then haul it home hand over hand.
    const [lean, hf, drop, tw, lf, lr, lz, rf, rr, rz] = key(u, [
      [0, 0, 0.6, 0, 0.4, 0, 2.4, -1, 10.4, 2.4, 1, 10.2], [0.09, 0, 0.2, -0.9, 0.9, 0.95, -1.4, 0.6, 11, -2.4, 3.2, 10.4], [0.12, 0, 0.1, -1, 1, 1, -1.6, 0.7, 11.2, -2.6, 3.3, 10.6], [0.17, 1, 2.6, 1, 0.5, -0.9, 6, -1.6, 14.4, 6, 1.8, 15], [0.23, 2, 2.2, 0.8, 0.6, -0.5, 4.6, -1.4, 12, 4.6, 1.4, 11.8], [0.42, 0, 1, 0.2, 0.5, 0, 3.4, -0.8, 10.6, 3.6, 0.9, 10.6], [0.94, 0, 0.8, 0, 0.8, 0, 3, -0.9, 10.4, 3, 0.9, 10.4], [1, 0, 0.6, 0, 0.4, 0, 2.4, -1, 10.4, 2.4, 1, 10.2]]);
    const hauling = u > 0.42 && u < 0.94;
    const h = hauling ? Math.sin((u - 0.42) * 38) * ease((u - 0.42) * 14) * ease((0.94 - u) * 14) : 0;
    const fly = clamp((u - 0.165) / 0.085);
    const home = ease((u - 0.44) / 0.46);
    const netf = u < 0.165 ? 0 : u < 0.44 ? mid(6, 25, 1 - (1 - fly) ** 1.6) : mid(25, 7, home);
    const wide = u < 0.44 ? 1.6 + 6.4 * ease(fly * 1.1) : mid(8, 2.6, ease(home * 1.3));
    const netz = u < 0.25 ? 13 + 14 * fly - 26 * fly * fly : 0;
    const lh: P3 = [lf + h * 1.7, lr, lz + h * 0.4];
    const rh: P3 = [rf - h * 1.7, rr, rz - h * 0.4];
    return {
      pose: stance({ lean: lean - (hauling ? Math.abs(h) * 0.9 : 0), hf: hf - (hauling ? 0.6 : 0), drop, twist: tw + h * 0.3, l: lh, r: rh, nod: 0.6 }), sleeves: true,
      after: g => {
        const hand = at(rh);
        if (u < 0.165 || u > 0.94) {
          // The net gathered over the arm, weights hanging.
          for (let i = 0; i < 4; i++) { const px = hand[0] - 1 + i * 0.6; seg(g, [[px, hand[1] - 0.4], [px - 0.4 + i * 0.5, hand[1] + 5.5 + (i % 2)]], i % 2 ? '#8b8063' : '#b0a583', 0.8); }
          return;
        }
        const [nx, ny] = P(netf, 0, Math.max(0, netz));
        if (u < 0.25) {
          seg(g, [hand, [nx, ny]], '#b7a987', 0.4);
          g.beginPath(); g.ellipse(nx, ny, wide, wide * 0.5, 0, 0, TAU);
          for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.2; g.moveTo(nx, ny - wide * 0.35); g.quadraticCurveTo(nx + Math.cos(a) * wide * 0.7, ny - wide * 0.2 + Math.sin(a) * wide * 0.3, nx + Math.cos(a) * wide, ny + Math.sin(a) * wide * 0.5); }
          g.strokeStyle = 'rgba(206,194,160,.85)'; g.lineWidth = 0.45; g.stroke();
          return;
        }
        const q = since(0.25);
        const sag: P2 = [(hand[0] + nx) / 2, Math.max(hand[1], ny) - 1 + (hauling ? 0 : 3)];
        g.beginPath(); g.moveTo(...hand); g.quadraticCurveTo(...sag, nx, ny); g.strokeStyle = '#a8997a'; g.lineWidth = 0.45; g.stroke();
        for (let i = 0; i < 2; i++) { const e = q - i * 0.3; if (e > 0 && e < 1.6) { g.beginPath(); g.ellipse(nx, ny, wide + e * 6, (wide + e * 6) * 0.45, 0, 0, TAU); g.strokeStyle = `rgba(226,238,240,${(0.5 * (1 - e / 1.6)).toFixed(3)})`; g.lineWidth = 0.6; g.stroke(); } }
        burst(g, nx, ny, q, 0.5, 12, seed, ['#e8f2f3', '#bcd3d8'], { up: 34, side: 30, r: 0.5, floor: 1 });
        g.beginPath(); g.ellipse(nx, ny, wide, wide * 0.42, 0, 0, TAU); g.strokeStyle = `rgba(214,204,172,${u < 0.44 ? 0.45 : 0.75})`; g.lineWidth = 0.5; g.setLineDash([0.7, 1.3]); g.stroke(); g.setLineDash([]);
        if (home > 0.55) { const e = (home - 0.55) / 0.45; oval(g, nx, ny - 0.6, 3 * e + 0.5, 1.7 * e + 0.3, '#857b5f'); for (let i = 0; i < 4; i++) { const f = Math.sin(o.t * 17 + i * 2) * e; oval(g, nx - 2 + i * 1.3, ny - 0.8 - Math.abs(f) * 0.9, 1.1, 0.42, i % 2 ? '#c6d0d0' : '#8b999e', f * 0.8); } }
      },
    };
  }

  if (act === 'plough') {
    const base = walking(phase, 0.35, true, l.old);
    const jolt = Math.sin(phase * TAU * 1.7 + 1) * 0.3 + Math.sin(phase * TAU * 3.1) * 0.15;
    return { pose: { ...base, lean: 1.9, l: [5, -2, 9.6 + jolt], r: [5, 2, 9.6 - jolt * 0.6], twist: jolt * 0.3 } };
  }

  // saw: the top sawyer, up on the baulk. He draws up with his back and legs, and guides it down.
  const pull = 0.5 - 0.5 * Math.cos(TAU * (u < 0.5 ? u * 0.92 : 0.46 + (u - 0.5) * 1.08));
  const hz = mid(7.4, 14.4, pull);
  return {
    pose: stance({ hf: mid(0.4, -0.5, pull), drop: mid(2.2, 0.1, pull), lean: mid(3.9, 0.6, pull), l: [4.6, -1.3, hz], r: [4.6, 1.3, hz], fl: [1.6, -1.7, 0], fr: [-1.6, 1.7, 0], nod: 1 }), sleeves: true, ride: 13,
  };
}

/** Everything a figure's drawing needs, worked out once for his shadow and himself. */
const made = new WeakMap<Person, ReturnType<typeof poseOf>>();
function setUp(o: Person) {
  let q = made.get(o);
  if (!q) made.set(o, (q = poseOf(o)));
  return q;
}
function poseOf(o: Person) {
  const l = lookOf(o.id, o.role, o.season, o.act, o.as, o.arms);
  const n = Math.hypot(o.dx, o.dy);
  const pace = o.pace ?? (n > 0 ? 1 : 0);
  // Standing, he turns a little toward the viewer, not flat to the side.
  const dx = n > 0 ? o.dx / n : Math.sin(l.off * 30) * 0.7;
  const dy = n > 0 ? o.dy / n : Math.sqrt(1 - (Math.sin(l.off * 30) * 0.7) ** 2);
  const k = (o.k ?? 1) * l.size;
  const load = o.load ?? null;
  const heavy = clamp((load ? HEAVY[load] ?? 0.2 : 0) + (o.tired ? 0.45 : 0), 0, 1.3);
  const phase = o.walk / ((load || o.act === 'plough' ? LADEN : STRIDE) * k * l.step) + l.off;
  const going = () => walking(phase, heavy, !!load, l.old, o.stretch, o.rush, l.step, o.slope);
  const P: Put = (f, r, z) => [f * dx - r * dy, (f * dy + r * dx) * BODY - z];
  let work = !o.act ? null : CHORES.has(o.act as Chore) ? chore(o, o.act as Chore, l, P, phase) : DRILLS.has(o.act) ? drill(o, o.act as Drill, l, P, phase) : working(o, o.act as Act, l, P, o.props !== false, phase);
  let pose = work?.pose;
  if (!pose) {
    pose = pace >= 1 ? going() : pace <= 0 ? idling(o.t, l) : blend(idling(o.t, l), going(), ease(pace));
    if (load) {
      const c = CARRY[load];
      if (pace <= 0) { pose.drop += heavy * 0.4; pose.lean += heavy * 0.9; }
      const up = pose.lag;
      if (c === 'long') pose.r = [3.4 + pose.lean, 2.5, 16.4 - pose.drop + up];
      else if (c === 'shoulder') pose.r = [2 + pose.lean, 2.6, 17.6 - pose.drop];
      else if (c === 'back') { pose.r = [1.3 + pose.lean, 1.9, 15.4 - pose.drop]; pose.l = [1.4 + pose.lean, -1.6, 15 - pose.drop]; }
      else { pose.l = [3.9 + pose.lean * 0.6, -1.7, 10.2 - pose.drop + up]; pose.r = [3.9 + pose.lean * 0.6, 1.7, 10.2 - pose.drop + up]; }
    }
  }
  if (o.arms && !work && !load) { work = bear(o, l, P, pose); pose = work.pose; }
  if (!work && !load && o.season === 3 && l.off < 0.6 && pace < 1.01 && !(o.stretch && o.stretch > 1.3)) {
    // Cold: arms wrapped about himself, or hands up his sleeves.
    pose = { ...pose, l: [2.2 + pose.lean, 1 - l.off, 11.6 - pose.drop], r: [2.4 + pose.lean, -1 + l.off, 11 - pose.drop], nod: pose.nod + 0.35, lean: pose.lean + 0.35 };
  }
  if (!work && o.wait && pace < 0.5 && (!load || CARRY[load] !== 'front')) {
    // Kept standing under a load, he wipes his brow now and then with the back of his free hand.
    const q = frac(o.t / 7.5 + l.off * 3);
    const up = ease(q * 11) * ease((0.3 - q) * 11);
    if (up > 0) { const h: P3 = [1.9 + pose.lean, -0.4 + Math.sin(clamp((q - 0.08) / 0.15) * Math.PI) * 1.1, 18.1 - pose.drop]; pose = { ...pose, l: [mid(pose.l[0], h[0], up), mid(pose.l[1], h[1], up), mid(pose.l[2], h[2], up)], nod: pose.nod - up * 0.35 }; }
  }
  if (!work && o.heed) {
    const h = clamp(o.heed);
    pose = { ...pose, look: mid(pose.look, clamp(o.gaze ?? 0, -1.25, 1.25), h) };
    if (o.nods) {
      pose.nod += h * h * 0.75;
      if (!load && l.off > 0.45) { const u = ease((h - 0.35) * 2.2); pose.r = [mid(pose.r[0], 2.2 + pose.lean, u), mid(pose.r[1], 2.5, u), mid(pose.r[2], 16.8 - pose.drop, u)]; }
    }
  }
  const bend = clamp(o.stoop ?? 0);
  if (bend > 0 && !work) {
    // The knees give first, then the back, and the hands go down in front with whatever is in them.
    pose = { ...pose, drop: pose.drop + bend * 3.4, lean: pose.lean + bend * 3.6, nod: pose.nod + bend * 1.1 };
    const low = (h: P3): P3 => [mid(h[0], 6.2, bend), h[1] * (1 - bend * 0.3), mid(h[2], load ? 5.2 : 3.4, bend)];
    pose.l = low(pose.l); pose.r = low(pose.r);
  }
  return { l, dx, dy, k, load, pose, work, P, phase, pace };
}

/** The shadow he throws: legs, body and head laid along the ground. One path. */
export function castPerson(shade: Ctx, o: Person): void {
  if (mounted(o)) { rider(null, shade, o); return; }
  if (o.act === 'lie' || (o.act === 'fall' && (o.since ?? 1) > 0.5)) {
    // Down, he throws no more shadow than a log.
    const th = laidOver(o);
    const n = 9.5 * (o.k ?? 1);
    shade.fillStyle = SHADE; shade.beginPath(); shade.ellipse(o.x + Math.sin(th) * n + 1, o.y - Math.cos(th) * n * 0.6 + 1.4, n * 1.05, 2.9 * (o.k ?? 1), th - Math.PI / 2, 0, TAU); shade.fill();
    return;
  }
  const { dx, dy, k, pose, load, l, work, phase } = setUp(o);
  const z = (work?.ride ?? 0) * k;
  const x = o.x + (z / K) * SHADOW[0];
  const y = o.y + (z / K) * SHADOW[1];
  const sx = SHADOW[0] / K;
  const sy = SHADOW[1] / K;
  const at = (f: number, r: number, h: number): P2 => [x + (f * dx - r * dy + h * sx) * k, y + ((f * dy + r * dx) * BODY + h * sy) * k];
  shade.fillStyle = SHADE;
  shade.beginPath();
  const quad = (a: P2, b: P2, wa: number, wb: number) => {
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / n) * k;
    const ny = ((b[0] - a[0]) / n) * k;
    shade.moveTo(a[0] + nx * wa, a[1] + ny * wa); shade.lineTo(a[0] - nx * wa, a[1] - ny * wa); shade.lineTo(b[0] - nx * wb, b[1] - ny * wb); shade.lineTo(b[0] + nx * wb, b[1] + ny * wb); shade.closePath();
  };
  const hem = l.gown ? 2 : 6.6;
  quad(at(pose.fl[0] * 1.3, pose.fl[1], 0), at(pose.hf, 0, 9), 1.1, 1.1);
  quad(at(pose.fr[0] * 1.3, pose.fr[1], 0), at(pose.hf, 0, 9), 1.1, 1.1);
  quad(at(pose.hf * 0.5, 0, hem), at(pose.hf + pose.lean, 0, NECK - 1.4 - pose.drop), 2.1, 2);
  quad(at(pose.hf + pose.lean, 0, NECK - 1.5 - pose.drop), at(pose.hf + pose.lean, 0, NECK + 0.6 - pose.drop), 1.9, 0.9);
  const h = at(pose.hf + pose.lean * 1.2, 0, 17.7 - pose.drop);
  shade.moveTo(h[0] + 2 * k, h[1]); shade.ellipse(h[0], h[1], 2.2 * k, 1.8 * k, 0.3, 0, TAU);
  // His weight on the ground, close under him.
  if (!z) { shade.moveTo(o.x + 3 * k, o.y); shade.ellipse(o.x, o.y + 0.2, 3 * k, 1.3 * k, 0, 0, TAU); }
  // A pole twice his own height throws the longest shadow of all.
  if (o.arms && !load && !o.arms.plain && o.arms.arm !== 'bow') { if (o.act === 'guard' || o.arms.lead) quad(at(2.6, 2.4, 0), at(3, 2.4, o.arms.lead ? 33 : 22), 0.55, 0.45); else if (!o.act) quad(at(4.6, 2.4, 9), at(-5, 3, 25), 0.55, 0.5); }
  if (load) {
    const c = CARRY[load];
    if (c === 'long') { const n = LONG[load]! / 2; quad(at(-n, 2, 17), at(n, 2, 17), 1.4, 1.4); }
    else { const p = c === 'front' ? at(5, 0, 11) : c === 'back' ? at(-2.5, 0, 14) : at(0, 2, 18); shade.moveTo(p[0] + 3.6 * k, p[1]); shade.ellipse(p[0], p[1], 3.6 * k, 2.6 * k, 0.3, 0, TAU); }
  }
  shade.fill();
  if (o.act === 'plough') oxen(null, shade, o, dx, dy, phase, k);
  if (o.act === 'saw' && o.props !== false) { shade.beginPath(); shade.moveTo(o.x - 15 * k, o.y); shade.lineTo(o.x + 17 * k, o.y); shade.lineTo(o.x + 30 * k, o.y + 5 * k); shade.lineTo(o.x - 2 * k, o.y + 5 * k); shade.fill(); }
}

/**
 * Frames kept for the pulled-back view: sheets of cells, the oldest written over when they are full. The sheets are small
 * on purpose: the browser counts the whole of a sheet each time one figure is taken from it, and large ones stalled it.
 */
const CELL = 36;
const RES = 1.75;
const PX = CELL * RES;
const ACROSS = 2;
const CELLS = ACROSS * ACROSS * 896;
const sheets: (HTMLCanvasElement | OffscreenCanvas)[] = [];
const cells = new Map<string, number>();
const held: string[] = [];
let next = 0;
/** Frames asked for and not yet made. They are made a few at a time: each change to a sheet costs a copy of it, and more than a few at once hold up the frame they fall in. */
const wanted = new Map<string, () => void>();
forget.push(() => { for (const s of sheets) if (s) s.width = s.height = 0; sheets.length = held.length = next = 0; cells.clear(); wanted.clear(); });
/** The nearest of so many ways to face, in sixteenths of the round. */
const turned = (a: number, of: number): number => ((Math.round(a * of) + of) % of) * (16 / of);
/** How many more may be made in this frame for a slow machine. */
let few = 2;
export const another = (): void => { few = 2; };
function kept(g: Ctx, o: Person): void {
  const l = lookOf(o.id, o.role, o.season, null, o.as, o.arms);
  const n = Math.hypot(o.dx, o.dy);
  const walks = (o.pace ?? (n > 0 ? 1 : 0)) >= 0.5;
  const face = n > 0 ? turned(Math.atan2(o.dy, o.dx) / TAU, o.rough ? 12 : 16) : Math.floor(l.off * 7) + 1;
  const size = (o.k ?? 1) * l.size;
  const stride = o.load ? LADEN : STRIDE;
  const step = frac(o.walk / (stride * size * l.step) + l.off);
  const beat = walks ? (o.rough ? (Math.floor(step * 8) + 0.5) * 1.5 - 0.5 : Math.floor(step * 12)) : Math.floor(hash(Math.floor(o.t / 2.6 + l.off * 9), 5) * 3);
  const pull = walks ? (o.rough ? ((o.stretch ?? 1) > 1.4 ? 2 : 0) : Math.round(clamp(((o.stretch ?? 1) - 1) / 0.35, 0, 3))) : 0;
  const rush = walks && (o.rush ?? 0) > 0.2 ? 1 : 0;
  const named = (beat: number) => `${o.arms ? o.arms.arm + o.arms.house : o.as ?? o.role}${o.season}${((o.id % VARIANTS) + VARIANTS) % VARIANTS},${face},${walks ? `w${pull}${rush}/` : `s${l.stand}`}${beat},${o.load ?? ''}${o.tired ? '!' : ''}`;
  let key = named(beat);
  let c = cells.get(key);
  if (c === undefined && o.rough && walks && few < 1) {
    // As many as there is time for have been made in this frame: the nearest step to it that there is will do.
    for (const n of [1, -1, 2, -2]) { const near = named(((beat + 0.5 + n * 1.5 + 12) % 12) - 0.5); if (cells.has(near)) { key = near; c = cells.get(near); break; } }
  }
  if (c === undefined) {
    const a = (face / 16) * TAU;
    const like: Person = { ...o, dx: Math.cos(a), dy: Math.sin(a), pace: walks ? 1 : 0, walk: ((beat + 0.5) / 12 - l.off) * stride * l.step, stretch: 1 + pull * 0.35, rush: rush * 0.7, t: beat * 3.7, act: null, slope: 0, heed: 0, wait: false, near: undefined };
    const make = () => keep(key, { ...like, x: 0, y: 0, k: 1 / l.size });
    // A slow machine draws him the once, into the store, and takes him from there.
    if (o.rough) { few--; make(); c = cells.get(key); }
    else { wanted.set(key, make); if (wanted.size >= 8) { wanted.forEach(make => make()); wanted.clear(); } }
    if (c === undefined) { draw(g, { ...like, walk: like.walk * size }); return; }
  }
  g.drawImage(sheets[Math.floor(c / (ACROSS * ACROSS))], (c % ACROSS) * PX, (Math.floor(c / ACROSS) % ACROSS) * PX, PX, PX, o.x - (CELL / 2) * size, o.y - 29 * size, CELL * size, CELL * size);
}

function keep(key: string, o: Person): void {
  const c = next;
  const at = Math.floor(c / (ACROSS * ACROSS));
  if (!sheets[at]) {
    const w = PX * ACROSS;
    if (typeof document === 'undefined') sheets[at] = new OffscreenCanvas(w, w);
    else { const e = document.createElement('canvas'); e.width = e.height = w; sheets[at] = e; }
  }
  const q = sheets[at].getContext('2d') as Ctx | null;
  // No room for another sheet: he is drawn each time.
  if (!q) { sheets[at].width = 0; delete sheets[at]; return; }
  next = (next + 1) % CELLS;
  if (held[c] !== undefined) cells.delete(held[c]);
  held[c] = key;
  cells.set(key, c);
  q.save();
  q.translate((c % ACROSS) * PX, (Math.floor(c / ACROSS) % ACROSS) * PX);
  q.clearRect(0, 0, PX, PX);
  q.beginPath(); q.rect(0, 0, PX, PX); q.clip();
  q.scale(RES, RES); q.translate(CELL / 2, 29); q.lineCap = q.lineJoin = 'round';
  const b = setUp(o);
  figure(q, o, b.l, b.dx, b.dy, b.pose, null, b.load, b.P);
  q.restore();
}

/** A man, woman or old body, walking, standing or at work. */
export function person(g: Ctx, o: Person): void {
  if (o.fade !== undefined && o.fade < 1) {
    // Drawn whole or not at all: a half-made figure shows its own insides, so it is taken from the store.
    if (o.fade <= 0.02) return;
    if (o.act === 'lie') { g.globalAlpha = o.fade; draw(g, o); g.globalAlpha = 1; return; }
    g.globalAlpha = o.fade; kept(g, { ...o, act: null }); g.globalAlpha = 1;
    return;
  }
  if (mounted(o)) { rider(g, null, o); return; }
  if (o.fine === false && !o.act && !o.stoop && !o.arms?.lead) { kept(g, o); return; }
  draw(g, o);
}
function draw(g: Ctx, o: Person): void {
  const { l, dx, dy, k, load, pose, work, P, phase } = setUp(o);
  g.save();
  g.translate(o.x, o.y);
  g.scale(k, k);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (o.act === 'fall' || o.act === 'lie') {
    // Laid over about his heels; and what he held lies where it dropped.
    const v = o.act === 'lie' ? 1 : clamp(((o.since ?? 1) - 0.32) / 0.6);
    if (o.arms && v >= 1) dropped(g, o);
    g.rotate(laidOver(o) * v * v);
    g.scale(1, mid(1, 0.86, v));
  }
  if (o.rush && o.rush > 0.15 && !o.act) streaks(g, o, P);
  if (o.act === 'plough') {
    const ahead = () => oxen(g, null, o, dx, dy, phase, k);
    if (dy < 0.25) ahead();
    figure(g, o, l, dx, dy, pose, work, null, P);
    if (dy >= 0.25) ahead();
  } else if (o.act === 'saw' && o.props !== false) sawpit(g, o, l, dx, dy, pose, work!, P);
  else figure(g, o, l, dx, dy, pose, work, load, P);
  // Breath hangs in the cold, thicker the harder he works.
  if (o.season === 3 && o.near !== undefined) {
    const long = work || load ? 1.5 : 2.4;
    const q = frac(o.t / long + l.off * 5) / 0.62;
    if (q < 1) { const h = P(pose.hf + pose.lean + 2 + q * 2.6, pose.hr, 17.4 - pose.drop + q * 1.3 + (work?.ride ?? 0)); puff(g, h[0], h[1], 0.5 + q * 1.7, '240,246,250', 0.62 * Math.sin(Math.PI * Math.min(1, q * 1.1 + 0.08)) * (1 - q * 0.5)); }
  }
  g.restore();
}
/** Which way he fell: to one side or the other, a little up the picture or down it. */
const laidOver = (o: Person) => (hash(o.id, 13) < 0.5 ? -1 : 1) * (1.25 + hash(o.id, 17) * 0.75);
function dropped(g: Ctx, o: Person): void {
  if (o.arms!.plain) return;
  const [x, y, a] = [(hash(o.id, 19) - 0.5) * 14, 2 + hash(o.id, 21) * 5, (hash(o.id, 23) - 0.5) * 1.6];
  g.save(); g.translate(x, y); g.rotate(a);
  if (o.arms!.arm === 'bow') { g.beginPath(); g.moveTo(-8, 1); g.quadraticCurveTo(0, -3.4, 8, 1); g.strokeStyle = '#a3743c'; g.lineWidth = 0.8; g.stroke(); seg(g, [[-8, 1], [8, 1]], 'rgba(238,230,206,.6)', 0.25); }
  else { seg(g, [[-9, 0], [8, 0]], '#5d4730', 0.9); path(g, [[8, -0.6], [11, -1.8], [13, 0], [10.6, 1], [8, 0.6]], '#9aa3a7'); }
  g.restore();
}
/** On horseback, unless he has got down or been brought down. */
const mounted = (o: Person) => o.arms?.arm === 'horse' && !o.arms.foot && !o.load && o.act !== 'fall' && o.act !== 'lie' && o.act !== 'kneel' && o.act !== 'warm' && o.act !== 'chop' && o.act !== 'torch' && o.act !== 'ram';
/** A fell pony of thirteen hands and the man on it. */
function rider(g: Ctx | null, shade: Ctx | null, o: Person): void {
  const l = lookOf(o.id, o.role, o.season, null, undefined, o.arms);
  const n = Math.hypot(o.dx, o.dy) || 1;
  const dx = n && (o.dx || o.dy) ? o.dx / n : 0.95;
  const dy = o.dx || o.dy ? o.dy / n : 0.31;
  const great = !!o.arms?.plate;
  const k = (o.k ?? 1) * (great ? 1.14 : 1.02);
  const pace = o.pace ?? 0;
  const b: Build = { ...HORSE, coat: BAY[((o.id % 5) + 5) % 5], mane: o.id % 5 === 3 ? '#55504a' : HORSE.mane };
  const phase = o.walk / (b.stride * k) + hash(o.id, 2);
  const fight = o.act === 'strike';
  const s = Math.sin(o.t * 0.6 + o.id) * (1 - pace);
  if (shade) {
    castBeast(shade, o.x, o.y, dx, dy, b, k, 0);
    const at = (z: number): P2 => [o.x + (z / K) * SHADOW[0] * k, o.y + (z / K) * SHADOW[1] * k];
    const [p, q] = [at(12), at(25)];
    shade.beginPath(); shade.moveTo(p[0] - 2 * k, p[1] + 1); shade.lineTo(p[0] + 2 * k, p[1] - 2); shade.lineTo(q[0] + 1.6 * k, q[1] - 2); shade.lineTo(q[0] - 1.6 * k, q[1] + 1); shade.closePath(); shade.ellipse(q[0] + 1, q[1], 2.4 * k, 2 * k, 0, 0, TAU); shade.fill();
  }
  if (!g) return;
  const P: Put = (f, r, z) => [f * dx - r * dy, (f * dy + r * dx) * BODY - z];
  const w = seated(o, (o.act as Drill | null) ?? null, l, P, phase, pace);
  const up = 4.4 + Math.sin(phase * TAU * 2) * 0.3 * pace;
  g.save();
  g.translate(o.x, o.y); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
  if (o.rush && o.rush > 0.15) streaks(g, o, P);
  // In a press he dances under his rider, and throws up his head.
  if (fight) g.translate(0, -Math.abs(Math.sin(o.t * 5.2 + o.id)) * 0.7);
  beast(g, b, {
    dx, dy, phase: fight ? o.t * 0.9 + o.id : phase, pace: fight ? 0.35 : pace, graze: 0.04 + 0.08 * Math.max(0, s), nod: Math.sin(phase * TAU * 2 + 0.8) * 0.55 * pace + s * 0.5 + (fight ? Math.sin(o.t * 4 + o.id) * 0.9 : 0), tail: o.t * 2.1 + o.id, t: o.t, stretch: o.stretch, look: s * 0.3, near: o.near,
    ride: (rise) => {
      // The saddle and its cloth, then the man, his far leg behind the barrel.
      const side = dx >= 0 ? 1 : -1;
      const c = o.arms!.house === 4 ? '#54483c' : l.coat;
      if (great) {
        // A great horse goes in cloth to the hocks, front and back.
        for (const [f0, f1] of [[3.4, 7.4], [-3.4, -7]]) {
          const z = 4.4 + Math.sin(phase * TAU * 2 + f1) * 0.7 * pace;
          path(g, [P(f0, side * 3.1, b.back - 0.3 + rise), P(f1, side * 2.4, b.back - 0.8 + rise), P(f1 * 1.04, side * 3, z + 0.8), P(f0 * 0.9, side * 3.9, z)], L(c, side > 0 ? 0.84 : 0.7));
          seg(g, [P(f1 * 1.04, side * 3, z + 0.8), P(f0 * 0.9, side * 3.9, z)], l.sash ? L(l.sash, 0.95) : '#8a7a5c', 0.7);
        }
      }
      const [p, q, r, u] = [P(3, side * 2.4, b.back + 0.2 + rise), P(-3.4, side * 2.4, b.back + 0.1 + rise), P(-3.6, side * (b.chest + 0.3), b.back - 5 + rise), P(3, side * (b.chest + 0.3), b.back - 5 + rise)];
      if (Math.abs(dx) > 0.3) { path(g, [p, q, r, u], L(c, side > 0 ? 0.86 : 0.7)); seg(g, [r, u], l.sash ? L(l.sash, 0.95) : '#8a7a5c', 0.55); }
      seg(g, [P(2.6, 0, b.back + 0.9 + rise), P(-2.8, 0, b.back + 0.9 + rise)], '#4a3222', 3); seg(g, [P(2.4, 0, b.back + 1.5 + rise), P(-2.6, 0, b.back + 1.5 + rise)], '#7a5535', 1.4);
      g.save(); g.translate(0, -up); figure(g, o, l, dx, dy, w.pose, w, null, P); g.restore();
    },
  });
  g.restore();
}
/** Going faster than legs can: a little dust kept low behind the heels, drawn out along the way he came. */
function streaks(g: Ctx, o: Person, P: Put): void {
  const k = clamp((o.rush! - 0.15) / 0.5);
  const snow = o.season === 3;
  for (let i = 0; i < 4; i++) {
    const r = (hash(i, o.id) - 0.5) * 3.2;
    const q = frac(o.walk / 17 + i * 0.27);
    const n = 5 + hash(i, 4) * 6 * k;
    const [a, b] = [P(-2.5 - q * 5, r, 0.7 + i * 0.5), P(-2.5 - q * 5 - n, r, 0.5 + i * 0.35)];
    seg(g, [a, b], snow ? `rgba(238,244,248,${(0.5 * k * (1 - q)).toFixed(3)})` : `rgba(214,192,150,${(0.42 * k * (1 - q)).toFixed(3)})`, 0.9 - i * 0.12);
  }
}

function figure(g: Ctx, o: Person, l: Look, dx: number, dy: number, p: Pose, work: Work | null, load: Good | null, P: Put): void {
  const winter = o.season === 3;
  const near = !!o.near;
  const flow = p.flow ?? 0;
  const carrier = o.role === 'carrier';
  const away = dy < -0.3;
  const fore1 = Math.abs(dx);
  const drop = p.drop;
  // Joints, in the round.
  const sf = p.hf + p.lean;
  const top = NECK - drop - p.lean * p.lean * 0.05;
  const hipz = HIP - drop;
  const leg = (foot: P3, side: number) => {
    const hip: P3 = [p.hf, p.hr + side * 0.85, hipz];
    const knee = joint(hip, [foot[0], foot[1] + p.hr * 0.3, foot[2] + 0.9], 4.9, 4.7, [1, side * 0.12, 0.1]);
    const T = (q: P3, ground = FEET): P2 => [q[0] * dx - q[1] * dy, q[0] * dy * ground + q[1] * dx * BODY - q[2]];
    return { hip: T(hip), knee: T(knee), foot: T([foot[0], foot[1], foot[2] + 0.75]), toe: T([foot[0] + 1.7, foot[1] + side * 0.15, Math.max(0.35, foot[2] * 0.45 + 0.35)]), depth: foot[0] * dy + foot[1] * dx, side };
  };
  const rides = mounted(o);
  const legs = [leg(p.fl, -1), leg(p.fr, 1)].sort((a, b) => a.depth - b.depth);
  // Lost in the gown, a woman's legs show only at the hem.
  legs.forEach((q, i) => {
    // The horse is between us and the far one.
    if (rides && !i && fore1 > 0.35) return;
    const v = i ? 0.92 : 0.66;
    if (!l.gown) { seg(g, [q.hip, q.knee], L(l.hose, v), 2.4); seg(g, [q.knee, q.foot], L(l.hose, v), 1.75); if (i) seg(g, [[q.knee[0] - 0.45, q.knee[1]], [q.foot[0] - 0.4, q.foot[1] - 0.4]], L(l.hose, 1.25), 0.55); }
    else seg(g, [q.knee, q.foot], L(l.hose, v), 1.6);
    seg(g, [q.foot, q.toe], L(l.plate ? '#6f7a80' : '#3d2c1e', v), 1.5);
    if (l.plate) oval(g, q.knee[0], q.knee[1], 1.25, 1.2, L(l.hose, i ? 1.2 : 0.8));
    if (near && !l.gown) {
      // Bands wound up the shin, a patch at the knee, and the turned top of a shoe with its thong.
      const [ux, uy] = [q.foot[0] - q.knee[0], q.foot[1] - q.knee[1]];
      const n = Math.hypot(ux, uy) || 1;
      const across = (t: number, w: number, tilt: number): P2[] => [[q.knee[0] + ux * t - (uy / n) * w, q.knee[1] + uy * t + (ux / n) * w - tilt], [q.knee[0] + ux * t + (uy / n) * w, q.knee[1] + uy * t - (ux / n) * w + tilt]];
      if (l.off < 0.55 || l.patch) for (const t of [0.34, 0.52, 0.7]) seg(g, across(t, 0.72, 0.16), L(l.hose, v * 0.62), 0.24);
      if (l.patch && i) { const c = L(mix(l.hose, '#a08a62', 0.5), v); path(g, [[q.knee[0] - 0.75, q.knee[1] - 0.7], [q.knee[0] + 0.55, q.knee[1] - 0.8], [q.knee[0] + 0.7, q.knee[1] + 0.6], [q.knee[0] - 0.6, q.knee[1] + 0.7]], c); g.setLineDash([0.25, 0.25]); seg(g, [[q.knee[0] - 0.75, q.knee[1] - 0.7], [q.knee[0] + 0.55, q.knee[1] - 0.8], [q.knee[0] + 0.7, q.knee[1] + 0.6]], 'rgba(230,214,176,.7)', 0.18); g.setLineDash([]); }
      seg(g, across(0.93, 0.85, 0.05), L('#6a4c33', v), 0.5);
      seg(g, [[q.foot[0], q.foot[1] - 0.3], [mid(q.foot[0], q.toe[0], 0.75), mid(q.foot[1], q.toe[1], 0.75) - 0.45]], L('#7a5a3e', v), 0.35);
    }
  });

  const fore = fore1;
  const flat = Math.abs(dy);
  const half = (w: number, d: number) => Math.hypot(w * flat, d * fore) * l.stout;
  const A = P(sf, p.hr * 0.4, top);
  const B = P(p.hf, p.hr, hipz + 0.9);
  const wS = half(2.75, 1.85);
  const wB = half(2.15, 1.7);
  const child = o.as === 'child';
  const hemz = l.gown ? (child ? 3.4 : 1.5) : 6.3;
  const C = P(p.hf * 0.6 - flow * 1.3, p.hr * 0.6, hemz - drop * 0.35 + flow * 0.5);
  const wC = half(l.gown ? 3.1 : 2.75, l.gown ? 2.9 : 2.3);
  // The skirt goes with the knees, and a gown with the feet.
  const push = l.gown ? 0.62 : 0.9;
  const lead = legs.map(q => (l.gown ? mid(q.knee[0], q.foot[0], 0.75) : mid(q.hip[0], q.knee[0], 0.92)));
  const left = Math.min(C[0] - wC, Math.min(...lead) * push + C[0] * (1 - push) - 1.35);
  const right = Math.max(C[0] + wC, Math.max(...lead) * push + C[0] * (1 - push) + 1.35);

  // Arms, with the elbow out and back.
  const arm = (hand: P3, side: number) => {
    const s: P3 = [sf - side * p.twist, p.hr * 0.4 + side * 2, top - 1.2];
    const raised = clamp((hand[2] - 14) / 4);
    const d = Math.hypot(hand[0] - s[0], hand[1] - s[1], hand[2] - s[2]);
    if (d > 7.2) hand = [mid(s[0], hand[0], 7.2 / d), mid(s[1], hand[1], 7.2 / d), mid(s[2], hand[2], 7.2 / d)];
    const e = joint(s, hand, 3.75, 3.55, [-1 + raised * 1.3, side * (0.35 + raised * 0.7), -0.55]);
    return { s: P(...s), e: P(...e), h: P(...hand), depth: (side * dx * 1.6 + (hand[0] * dy + hand[1] * dx) * 0.6), side };
  };
  const arms = [arm(p.l, -1), arm(p.r, 1)].sort((a, b) => a.depth - b.depth);
  const fineHands = near;
  const drawArm = (q: ReturnType<typeof arm>, near: boolean) => {
    const v = near ? 0.98 : 0.68;
    if (l.plate) {
      // Steel from shoulder to finger, a round plate at the elbow and a gauntlet.
      seg(g, [q.s, q.e], L(l.hose, v * 0.7), 2.2); seg(g, [q.e, q.h], L(l.hose, v * 0.7), 1.9);
      seg(g, [[q.s[0] - 0.4, q.s[1] - 0.3], [q.e[0] - 0.4, q.e[1] - 0.3]], L(l.hose, near ? 1.22 : 0.9), 0.9); seg(g, [[q.e[0] - 0.3, q.e[1] - 0.35], [q.h[0] - 0.2, q.h[1] - 0.35]], L(l.hose, near ? 1.18 : 0.88), 0.7);
      oval(g, q.e[0], q.e[1], 1.15, 1.1, L(l.hose, v * 1.08)); oval(g, q.h[0], q.h[1], 1.05, 0.95, L(l.hose, v * 0.8));
      return;
    }
    const bare = work?.sleeves && !winter;
    seg(g, [q.s, q.e], L(l.coat, v * 0.8), 2.05);
    seg(g, [q.e, q.h], bare ? L(l.skin, v * 0.92) : L(l.coat, v * 0.8), bare ? 1.35 : 1.7);
    if (near) { seg(g, [[q.s[0] - 0.4, q.s[1] - 0.2], [q.e[0] - 0.4, q.e[1] - 0.2]], L(l.coat, 1.08), 0.9); if (!bare) seg(g, [[q.e[0] - 0.3, q.e[1] - 0.3], [q.h[0] - 0.2, q.h[1] - 0.3]], L(l.coat, 1.08), 0.7); }
    if (!fineHands) { oval(g, q.h[0], q.h[1], 0.85, 0.85, L(l.skin, near ? 1 : 0.8)); return; }
    // The hand closes on what it holds: a back, four fingers turned under, and a thumb.
    const a = Math.atan2(q.h[1] - q.e[1], q.h[0] - q.e[0]);
    const [ux, uy] = [Math.cos(a), Math.sin(a)];
    const c = L(l.skin, near ? 1 : 0.8);
    if (bare) { const m: P2 = [mid(q.e[0], q.h[0], 0.16), mid(q.e[1], q.h[1], 0.16)]; oval(g, m[0], m[1], 0.75, 1.12, L(l.coat, v * 0.86), a); oval(g, m[0] + ux * 0.4, m[1] + uy * 0.4, 0.35, 1.05, L(l.coat, v * 1.08), a); }
    else seg(g, [[q.h[0] - ux * 0.75 - uy * 0.75, q.h[1] - uy * 0.75 + ux * 0.75], [q.h[0] - ux * 0.75 + uy * 0.75, q.h[1] - uy * 0.75 - ux * 0.75]], L(l.coat, v * 0.6), 0.42);
    oval(g, q.h[0], q.h[1], 0.98, 0.74, L(l.skin, near ? 0.8 : 0.66), a);
    oval(g, q.h[0] - 0.08, q.h[1] - 0.12, 0.86, 0.6, c, a);
    for (const i of [-0.36, 0, 0.36]) seg(g, [[q.h[0] + ux * 0.3 - uy * i, q.h[1] + uy * 0.3 + ux * i], [q.h[0] + ux * 0.85 - uy * i, q.h[1] + uy * 0.85 + ux * i]], L(l.skin, 0.62), 0.15);
    seg(g, [[q.h[0] - uy * 0.45 * q.side, q.h[1] + ux * 0.45 * q.side - 0.1], [q.h[0] + ux * 0.6 - uy * 0.7 * q.side, q.h[1] + uy * 0.6 + ux * 0.7 * q.side - 0.1]], c, 0.42);
  };
  const ahead = dy < -0.25;
  if (work?.prop && ahead) work.prop(g);
  if (work?.tool && ahead) work.tool(g);
  if (work?.after && ahead) work.after(g);
  // Reaching before him with his back to us, both hands are beyond the body.
  const beyond = work && ahead ? 2 : dy > 0.85 ? 0 : 1;
  if (load && !away && CARRY[load] === 'back') carried(g, load, P, sf, top, p.lag, dx, dy, near);
  if (load && away && CARRY[load] === 'front') carried(g, load, P, sf, top, p.lag, dx, dy, near);
  arms.slice(0, beyond).forEach(q => drawArm(q, false));

  // The coat: one silhouette, then its lit side, its folds and its belt.
  const coat = l.coat;
  g.beginPath();
  g.moveTo(A[0] - wS * 0.5, A[1] - 0.35);
  g.quadraticCurveTo(A[0] - wS * 1.02, A[1], A[0] - wS, A[1] + 1.6);
  g.quadraticCurveTo(B[0] - wB * 1.12, mid(A[1], B[1], 0.6), B[0] - wB, B[1]);
  g.quadraticCurveTo(B[0] - wB * 1.3, mid(B[1], C[1], 0.35), left, C[1] - 0.2);
  g.quadraticCurveTo((left + right) / 2, C[1] + 1.1, right, C[1] - 0.3);
  g.quadraticCurveTo(B[0] + wB * 1.3, mid(B[1], C[1], 0.35), B[0] + wB, B[1]);
  g.quadraticCurveTo(A[0] + wS * 1.02, mid(A[1], B[1], 0.6), A[0] + wS, A[1] + 1.6);
  g.quadraticCurveTo(A[0] + wS * 1.02, A[1], A[0] + wS * 0.5, A[1] - 0.35);
  g.closePath();
  g.fillStyle = L(coat, 0.66);
  g.fill();
  const cut = 0.12;
  g.beginPath();
  g.moveTo(A[0] - wS * 0.45, A[1] - 0.2);
  g.quadraticCurveTo(A[0] - wS * 0.95, A[1] + 0.2, A[0] - wS * 0.94, A[1] + 1.7);
  g.quadraticCurveTo(B[0] - wB * 1.05, mid(A[1], B[1], 0.6), B[0] - wB * 0.93, B[1]);
  g.quadraticCurveTo(B[0] - wB * 1.22, mid(B[1], C[1], 0.35), left + 0.2, C[1] - 0.5);
  g.lineTo(mid(left, right, 0.52), C[1]);
  g.lineTo(B[0] + wB * cut, B[1]);
  g.lineTo(A[0] + wS * 0.45, A[1] + 0.2);
  g.closePath();
  g.fillStyle = L(coat, 1);
  g.fill();
  if (o.fine !== false) {
  seg(g, [[A[0] - wS * 0.55, A[1] + 0.9], [B[0] - wB * 0.55, B[1] - 0.7]], L(coat, 1.22), near ? 0.7 : 1);
  seg(g, [[B[0] - wB * 0.55, B[1] + 1], [mid(left, right, 0.17), C[1] - 0.9]], L(coat, 1.2), 0.8);
  seg(g, [[B[0] - wB * 0.05, B[1] + 0.9], [mid(left, right, 0.4), C[1] - 0.1]], L(coat, 0.72), 0.6);
  seg(g, [[B[0] + wB * 0.45, B[1] + 0.9], [mid(left, right, 0.74), C[1] - 0.1]], L(coat, 0.5), 0.6);
  // Mud and wear along the hem.
  seg(g, [[left + 0.4, C[1] - 0.4], [(left + right) / 2, C[1] + 0.25], [right - 0.4, C[1] - 0.5]], 'rgba(58,42,26,.38)', 0.7);
  if (near) clothes(g, l, A, B, C, wS, wB, left, right, dx, dy, away);
  }
  if (l.apron && !away) {
    const s = P(1.5, 0, 0)[0] * 0.75;
    const w = 0.35 + 0.55 * clamp(dy + 0.35);
    path(g, [[B[0] + s - wB * w, B[1] - 0.2], [B[0] + s + wB * w * 0.9, B[1] - 0.2], [mid(C[0], (left + right) / 2, 0.5) + s * 1.3 + wC * w * 0.95, C[1] - (l.gown ? 2.2 : 0.9)], [mid(C[0], (left + right) / 2, 0.5) + s * 1.3 - wC * w, C[1] - (l.gown ? 2 : 0.7)]], o.role === 'mason' ? '#86684a' : '#b8ad94');
    seg(g, [[B[0] + s - wB * w * 0.6, B[1] + 0.6], [C[0] + s * 1.3 - wC * w * 0.55, C[1] - 2]], o.role === 'mason' ? '#a08260' : '#d6cdb6', 0.7);
    if (near) {
      const m = mid(C[0], (left + right) / 2, 0.5) + s * 1.3;
      const foot = C[1] - (l.gown ? 2.1 : 0.8);
      // Where hands are wiped, the folds, and a stitched hem.
      oval(g, mid(B[0], m, 0.4) + 0.5, mid(B[1], foot, 0.4), wC * w * 0.4, 1, 'rgba(120,96,62,.22)');
      for (const i of [-0.35, 0.15, 0.6]) seg(g, [[B[0] + s + wB * w * i, B[1] + 0.8], [m + wC * w * i * 1.05, foot - 0.4]], 'rgba(70,56,38,.32)', 0.24);
      seg(g, [[m - wC * w * 0.92, foot - 0.5], [m + wC * w * 0.88, foot - 0.7]], 'rgba(250,244,226,.55)', 0.22);
    }
  }
  seg(g, [[B[0] - wB * 0.93, B[1] - 0.1], [B[0], B[1] + 0.42], [B[0] + wB * 0.93, B[1] - 0.1]], '#4a3220', 0.85);
  if (l.jack) quilt(g, l, A, B, C, wS, wB, left, right, dx, away, o.fine !== false || near);
  if (l.bag) quiver(g, P, B, wB, hipz, dx, away);
  if (l.scapular) {
    // A monk's black apron, front and back, wider than his neck and stopping short of his feet.
    const w = wS * (0.3 + 0.32 * flat);
    const s = dx * 0.7;
    path(g, [[A[0] + s * 0.7 - w, A[1] - 0.2], [A[0] + s * 0.7 + w, A[1] - 0.2], [(left + right) / 2 + s + w * 1.15, C[1] - 2], [(left + right) / 2 + s - w * 1.15, C[1] - 1.9]], '#2b2826');
    path(g, [[A[0] + s * 0.7 - w, A[1] - 0.2], [A[0] + s * 0.7 - w * 0.2, A[1] - 0.2], [(left + right) / 2 + s - w * 0.3, C[1] - 1.95], [(left + right) / 2 + s - w * 1.15, C[1] - 1.9]], '#45413d');
  }
  if (near) {
    // The buckle, and the end of the strap tucked and hanging; on the left hip a knife in its sheath.
    if (!away) { const b = B[0] + dx * wB * 0.55; g.fillStyle = '#b99a55'; g.fillRect(b - 0.42, B[1] - 0.18, 0.84, 0.8); g.fillStyle = '#4a3220'; g.fillRect(b - 0.16, B[1] + 0.05, 0.4, 0.34); seg(g, [[b + 0.5, B[1] + 0.4], [b + 0.7, B[1] + 2.3]], '#5a3e28', 0.5); }
    if (!l.gown && dx < 0.35) { const k = P(0.2, -2.35, hipz); seg(g, [[k[0], k[1] + 0.1], [k[0] - dx * 0.3, k[1] + 2.5]], '#33241a', 0.75); seg(g, [[k[0], k[1] - 1], [k[0], k[1]]], '#c4ab78', 0.55); }
  }
  if (!l.gown) { const q = P(0.3, 2.3, hipz + 0.1); if (dx > -0.4) { path(g, [[q[0] - 0.8, q[1] - 0.5], [q[0] + 0.8, q[1] - 0.5], [q[0] + 0.7, q[1] + 1.5], [q[0] - 0.7, q[1] + 1.5]], '#5d432b'); if (near) { path(g, [[q[0] - 0.85, q[1] - 0.5], [q[0] + 0.85, q[1] - 0.5], [q[0] + 0.5, q[1] + 0.5], [q[0], q[1] + 0.8], [q[0] - 0.5, q[1] + 0.5]], '#7d5d3d'); oval(g, q[0], q[1] + 0.55, 0.2, 0.2, '#d0b06a'); } } }

  // In winter a cloak from the shoulders; a carrier's stops at the elbow, so his pale coat still shows.
  if (winter && !l.jack && !(load && CARRY[load] === 'back')) {
    const cz = carrier || work ? 10.8 : l.gown ? 4 : 5.6;
    const D = P(-1 - p.lean * 0.1, 0, cz - drop);
    const w = half(3.5, 2.5);
    const c = carrier ? l.hood : l.cloak;
    const gap = away ? 0 : 0.3 + 0.7 * clamp(dy);
    const side = dx >= 0 ? 1 : -1;
    const sway = Math.sin(phaseSway(o, l)) * 0.5;
    if (away || flat < 0.35) {
      const f0 = away ? 1 : 0.35;
      const x0 = side > 0 ? D[0] - w - 0.4 + sway : D[0] - w * f0 + sway;
      const x1 = side > 0 ? D[0] + w * f0 + sway : D[0] + w + 0.4 + sway;
      path(g, [[A[0] - wS * 0.95, A[1] + 0.3], [A[0] + wS * 0.95, A[1] + 0.3], [x1, D[1] - 0.4], [(x0 + x1) / 2, D[1] + 0.7], [x0, D[1]]], L(c, 0.62));
      path(g, [[A[0] - wS * 0.95, A[1] + 0.3], [A[0] + wS * 0.1, A[1] + 0.3], [mid(x0, x1, 0.5), D[1] + 0.5], [x0, D[1]]], L(c, 0.95));
      seg(g, [[A[0] - wS * 0.4, A[1] + 1.5], [mid(x0, x1, 0.25), D[1] - 0.8]], L(c, 1.2), 0.7);
    } else {
      path(g, [[A[0] - wS, A[1] + 0.3], [A[0] - wS * 0.1, A[1] + 0.2], [D[0] - w * gap * 0.75, D[1]], [D[0] - w - 0.3 + sway, D[1] - 0.4]], L(c, 0.98));
      path(g, [[A[0] + wS * 0.1, A[1] + 0.2], [A[0] + wS, A[1] + 0.3], [D[0] + w + 0.3 + sway, D[1] - 0.4], [D[0] + w * gap * 0.75, D[1]]], L(c, 0.64));
    }
  }
  if (load && CARRY[load] !== 'back' && CARRY[load] !== 'front' && dx < -0.05) carried(g, load, P, sf, top, p.lag, dx, dy, near);

  const hd = P(sf + 0.35 + p.nod * 0.5, p.hr * 0.4, top + 2.05 - p.nod * 0.45);
  if (child) {
    // A child's head is large for its body.
    g.save(); g.translate(A[0], A[1]); g.scale(1.3, 1.3);
    head(g, l, dx, dy, [hd[0] - A[0], hd[1] - A[1]], [0, 0], wS * 0.72, p.look, winter, near, o.t, flow);
    g.restore();
  } else head(g, l, dx, dy, hd, A, wS, p.look, winter, near, o.t, flow);
  if (near && load && !away) bearing(g, load, A, B, wS, wB, dx);

  if (work?.prop && !ahead) work.prop(g);
  if (work?.tool && !ahead) work.tool(g);
  if (load && !(CARRY[load] === 'back' && !away) && !(CARRY[load] === 'front' && away) && !(CARRY[load] !== 'back' && CARRY[load] !== 'front' && dx < -0.05)) carried(g, load, P, sf, top, p.lag, dx, dy, near);
  arms.slice(beyond).forEach(q => drawArm(q, true));
  if (work?.after && !ahead) work.after(g);
}
const phaseSway = (o: Person, l: Look) => o.t * 1.3 + l.off * 7 + o.x * 0.02;

function carried(g: Ctx, load: Good, P: Put, sf: number, top: number, lag: number, dx: number, dy: number, near: boolean): void {
  const c = CARRY[load];
  if (c === 'long') { const n = LONG[load]! / 2; long(g, load, P(sf * 0.6 - n + 0.8, 2.1, top + 1.5 + lag - 0.5), P(sf * 0.6 + n + 0.8, 2.1, top + 1.5 + lag + 0.7), near); return; }
  const [x, y] = c === 'front' ? P(4.9 + sf * 0.5, 0, top - 7.2 + lag) : c === 'back' ? P(sf - 3.3, 0.2, top - 5.6 + lag) : P(sf - 0.5, 2.5, top - (dx < 0 ? 1.3 : 0) + lag);
  g.save();
  g.translate(x, y);
  // A sack on a bent back lies with the back, and rocks a little behind the step.
  g.rotate(c === 'back' ? dx * (0.16 + sf * 0.05) + lag * 0.08 : c === 'shoulder' ? dy * 0.12 + lag * 0.08 : lag * 0.05);
  if (c === 'back') g.scale(0.98, 0.98); else g.scale(0.9, 0.9);
  drawLoad(g, load, 0, 0, near);
  // The rope that holds it to him goes right about it.
  if (near && c === 'back') { seg(g, [[-3.5, -2.2], [0, -1.5], [3.5, -2.3]], '#a88f5c', 0.45); seg(g, [[-3.4, -4.6], [0, -4], [3.3, -4.7]], '#a88f5c', 0.45); seg(g, [[-3.4, -4.4], [0, -3.8], [3.3, -4.5]], 'rgba(60,42,20,.5)', 0.22); }
  g.restore();
}
/** What takes the weight in front: the straps of a load on the back, or a pad of sacking on the shoulder under a beam. */
function bearing(g: Ctx, load: Good, A: P2, B: P2, wS: number, wB: number, dx: number): void {
  const c = CARRY[load];
  if (c === 'back') for (const i of [-1, 1]) {
    const x = A[0] + i * wS * 0.62 + dx * 0.4;
    g.beginPath(); g.moveTo(x, A[1] + 0.5); g.quadraticCurveTo(x + dx * 0.9, mid(A[1], B[1], 0.45), B[0] + i * wB * 0.86, mid(A[1], B[1], 0.8)); g.strokeStyle = '#6d5030'; g.lineWidth = 0.62; g.stroke(); g.strokeStyle = 'rgba(204,170,114,.6)'; g.lineWidth = 0.2; g.stroke();
  } else if (c === 'long') oval(g, A[0] - dx * 0.2 + (dx < 0 ? 0.6 : -0.6), A[1] + 0.2, 1.9, 0.9, '#a3906a');
}
/** A jack: many folds of linen stitched through in rows, and over it the band of his house, shoulder to hip. */
function quilt(g: Ctx, l: Look, A: P2, B: P2, C: P2, wS: number, wB: number, left: number, right: number, dx: number, away: boolean, fine: boolean): void {
  if (fine) {
    for (const i of [-0.6, -0.2, 0.2, 0.6]) seg(g, [[A[0] + wS * i, A[1] + 1.2], [B[0] + wB * i, B[1] - 0.6]], L(l.coat, i < 0.1 ? 0.74 : 0.5), 0.3);
    for (const i of [0.18, 0.5, 0.82]) seg(g, [[mid(left, right, i), C[1] - 0.6], [B[0] + wB * (i * 2 - 1) * 0.9, B[1] + 0.9]], L(l.coat, i < 0.6 ? 0.76 : 0.5), 0.3);
    seg(g, [[A[0] - wS * 0.8, A[1] + 3.2], [A[0] + wS * 0.8, A[1] + 3.3]], L(l.coat, 0.62), 0.28);
  }
  if (!l.sash) { seg(g, [[A[0] - wS * 0.3, A[1] + 0.8], [B[0] + wB * 0.5, B[1]]], '#3a2a1c', 0.7); return; }
  const s = away ? 1 : -1;
  seg(g, [[A[0] + s * wS * 0.82, A[1] + 0.5], [mid(A[0], B[0], 0.5) + dx * 0.3, mid(A[1], B[1], 0.5)], [B[0] - s * wB * 0.86, B[1] - 0.3]], L(l.sash, 0.7), 1.75);
  seg(g, [[A[0] + s * wS * 0.82, A[1] + 0.3], [mid(A[0], B[0], 0.5) + dx * 0.3, mid(A[1], B[1], 0.5) - 0.2], [B[0] - s * wB * 0.86, B[1] - 0.5]], L(l.sash, 1.04), 1.25);
}
/** A sheaf in a linen bag at the belt behind, feathers up. */
function quiver(g: Ctx, P: Put, B: P2, wB: number, hipz: number, dx: number, away: boolean): void {
  const [x, y] = P(-1.6, 1.9, hipz + 1);
  if (!away && dx > 0.5 && x > B[0] - wB) return;
  const s = dx >= 0 ? -1 : 1;
  path(g, [[x - 1, y - 1.4], [x + 1, y - 1.4], [x + 0.8 - s, y + 4.4], [x - 0.8 - s, y + 4.4]], '#8d7c58'); path(g, [[x - 1, y - 1.4], [x, y - 1.4], [x - 0.2 - s, y + 4.4], [x - 0.8 - s, y + 4.4]], '#c0ae84');
  for (const i of [-0.7, 0, 0.7]) seg(g, [[x + i, y - 1.2], [x + i * 1.5 + s * 0.5, y - 3.4]], '#efeadd', 0.7);
}
/** Seams, folds and wear, seen only close to. */
function clothes(g: Ctx, l: Look, A: P2, B: P2, C: P2, wS: number, wB: number, left: number, right: number, dx: number, dy: number, away: boolean): void {
  const coat = l.coat;
  const m = (left + right) / 2;
  // Gathers above the belt and pleats below it.
  for (const i of [-0.6, -0.25, 0.2, 0.62]) seg(g, [[B[0] + wB * i, B[1] - 0.4], [B[0] + wB * i * 1.12 - 0.15, B[1] - 1.9]], L(coat, i < 0 ? 0.76 : 0.54), 0.28);
  for (const i of [-0.74, -0.42, 0.12, 0.42, 0.78]) seg(g, [[B[0] + wB * i * 0.95, B[1] + 0.7], [m + (right - left) * 0.5 * i * 0.94, C[1] - 0.3]], L(coat, i < 0 ? 0.82 : 0.52), 0.3);
  seg(g, [[A[0] - wS * 0.86, A[1] + 2], [B[0] - wB * 0.84, B[1] - 1.2]], 'rgba(255,240,206,.32)', 0.32);
  // The arm's seam at the shoulder, and a slit at the neck with its lace.
  if (!away) {
    const n = A[0] + dx * wS * 0.55;
    seg(g, [[n, A[1] + 0.9], [n + dx * 0.25, A[1] + 3.3]], L(coat, 0.45), 0.34);
    for (const j of [1.7, 2.5]) seg(g, [[n - 0.3, A[1] + j], [n + 0.35, A[1] + j + 0.2]], 'rgba(206,190,150,.6)', 0.17);
  } else seg(g, [[A[0], A[1] + 1], [B[0], B[1] - 0.6]], L(coat, 0.6), 0.26);
  if (l.gown && !l.scapular) {
    // The kirtle under the gown, and a band of another colour above the hem.
    g.beginPath(); g.moveTo(left + 0.5, C[1] - 0.1); g.quadraticCurveTo(m, C[1] + 1.15, right - 0.5, C[1] - 0.2); g.strokeStyle = L(mix(coat, '#d8c9a4', 0.55), 0.8); g.lineWidth = 0.5; g.stroke();
    g.beginPath(); g.moveTo(left + 0.45, C[1] - 1.4); g.quadraticCurveTo(m, C[1] - 0.3, right - 0.5, C[1] - 1.5); g.strokeStyle = L(l.hood, 0.9); g.lineWidth = 0.42; g.stroke();
  } else if (l.patch && dy > -0.2) { const [x, y] = [m + (right - left) * 0.2, mid(B[1], C[1], 0.55)]; path(g, [[x - 0.8, y - 0.7], [x + 0.7, y - 0.6], [x + 0.8, y + 0.8], [x - 0.7, y + 0.7]], L(mix(coat, l.hood, 0.35), 0.8)); g.setLineDash([0.3, 0.3]); seg(g, [[x - 0.8, y - 0.7], [x + 0.7, y - 0.6], [x + 0.8, y + 0.8], [x - 0.7, y + 0.7], [x - 0.8, y - 0.7]], 'rgba(236,222,190,.65)', 0.17); g.setLineDash([]); }
}

function head(g: Ctx, l: Look, dx: number, dy: number, c: P2, A: P2, wS: number, look: number, winter: boolean, near = false, t = 0, flow = 0): void {
  // The head turns by itself, so its own facing is worked out again.
  const fx = dx * Math.cos(look) - dy * Math.sin(look);
  const fy = dx * Math.sin(look) + dy * Math.cos(look);
  const seen = fy > -0.45;
  const [x, y] = c;
  const face = () => {
    const px = x + fx * 0.72;
    const py = y + 0.3 + Math.max(0, fy) * 0.12;
    const w = 1.02 + 0.28 * Math.max(0, fy);
    oval(g, px, py, w, 1.5, L(l.skin, 0.72));
    oval(g, px - 0.22, py + 0.05, w * 0.76, 1.3, L(l.skin, 1.04));
    // The brow's shade, a nose in profile, a beard.
    seg(g, [[px - w * 0.55 + fx * 0.3, py - 0.35], [px + w * 0.5 + fx * 0.3, py - 0.35]], 'rgba(72,40,26,.3)', 0.4);
    if (Math.abs(fx) > 0.5) oval(g, px + fx * w * 0.95, py + 0.12, 0.34, 0.36, L(l.skin, fx < 0 ? 1.1 : 0.85));
    if (l.beard) oval(g, px + fx * 0.15, py + 1.15 + (near && l.old ? 0.3 : 0), w * 0.78, near && l.old ? 1 : 0.66, L(l.hair, 0.88));
    if (!near) return;
    // Two eyes seen from before, one from the side; they close now and then.
    const front = clamp(fy + 0.25);
    const c = px + fx * w * 0.42;
    const shut = frac(t / 4.3 + l.off * 13) < 0.035;
    const dark = L(l.hair, 0.5);
    for (const i of front > 0.3 ? [-1, 1] : [0]) {
      const ex = c + i * 0.5 * front;
      if (Math.abs(ex - px) > w) continue;
      if (shut) seg(g, [[ex - 0.2, py - 0.08], [ex + 0.2, py - 0.08]], 'rgba(90,52,34,.9)', 0.16);
      else { oval(g, ex, py - 0.1, 0.25, 0.19, '#efe6d6'); oval(g, ex + fx * 0.07, py - 0.09, 0.15, 0.18, '#23180f'); }
      seg(g, [[ex - 0.32, py - 0.5 - (i > 0 ? 0.08 : 0)], [ex + 0.32, py - 0.5 - (i < 0 ? 0.08 : 0)]], dark, l.woman ? 0.15 : 0.21);
    }
    if (front > 0.3) { seg(g, [[c + 0.06, py - 0.1], [c + 0.16 + fx * 0.12, py + 0.42], [c - 0.1, py + 0.46]], 'rgba(126,72,46,.65)', 0.18); oval(g, c - 0.62 * front, py + 0.42, 0.34, 0.26, 'rgba(196,92,70,.28)'); oval(g, c + 0.62 * front, py + 0.42, 0.34, 0.26, 'rgba(170,76,60,.26)'); }
    if (l.beard) {
      seg(g, [[c - 0.55 * Math.max(0.4, front), py + 0.78], [c, py + 0.62], [c + 0.55 * Math.max(0.4, front), py + 0.78]], L(l.hair, 0.8), 0.34);
      for (const i of [-0.5, -0.1, 0.3]) seg(g, [[px + i * w, py + 0.95], [px + i * w * 0.7, py + (l.old ? 2 : 1.6)]], L(l.hair, 1.3), 0.16);
    }
    seg(g, [[c - 0.26 * Math.max(0.5, front), py + 0.92], [c + 0.26 * Math.max(0.5, front), py + 0.9]], '#8a4436', 0.2);
    if (l.wimple) {
      // Linen under the chin and up past the ears.
      g.beginPath(); g.moveTo(px - w * 0.98, py - 0.3); g.quadraticCurveTo(px - w * 0.95, py + 1.35, px, py + 1.5); g.quadraticCurveTo(px + w * 0.95, py + 1.35, px + w * 0.98, py - 0.3); g.strokeStyle = '#d9d2bf'; g.lineWidth = 0.6; g.stroke();
    } else if (l.woman && l.cap === 'veil') { seg(g, [[px - w * 0.75, py - 0.9], [px, py - 1.22]], L(l.hair, 1), 0.42); seg(g, [[px + w * 0.75, py - 0.9], [px, py - 1.22]], L(l.hair, 0.8), 0.42); }
  };
  // Neck.
  seg(g, [[A[0], A[1]], [x, y + 1]], L(l.skin, 0.66), 1.6);
  const hood = l.cap === 'hood';
  if (hood) {
    // The cape of the hood over the shoulders, then the hood, its peak hanging behind.
    const h = L(l.hood, 0.64);
    g.beginPath(); g.moveTo(x - 1.3, y + 0.8); g.quadraticCurveTo(A[0] - wS * 1.05, A[1] - 0.2, A[0] - wS * 1.04, A[1] + 2); g.quadraticCurveTo(A[0], A[1] + 3.4, A[0] + wS * 1.04, A[1] + 1.9); g.quadraticCurveTo(A[0] + wS * 1.05, A[1] - 0.2, x + 1.3, y + 0.8); g.closePath(); g.fillStyle = h; g.fill();
    path(g, [[x - 1.2, y + 0.9], [A[0] - wS * 0.92, A[1] + 0.8], [A[0] - wS * 0.95, A[1] + 1.8], [A[0] - 0.1, A[1] + 2.4], [x + 0.3, y + 1]], L(l.hood, 0.98));
    seg(g, [[A[0] - wS * 0.7, A[1] + 0.7], [A[0] - wS * 0.72, A[1] + 1.5]], L(l.hood, 1.22), 0.6);
    seg(g, [[x - fx * 1.4, y - 0.8], [x - fx * 2.5 - (seen ? 0 : 0.3), y + 0.9 + (seen ? 0 : 0.6)]], L(l.hood, 0.7), 1);
    // At a run the long tail of it flies out behind.
    if (near || flow > 0.3) { const e: P2 = [x - fx * (2.5 + flow * 3.4) - 0.2, y + mid(2.8, 0.2, flow) + (seen ? 0 : 0.8) - fy * flow * 2 + Math.sin(t * 5 + l.off * 9) * 0.35 * flow]; g.beginPath(); g.moveTo(x - fx * 2.1, y + 0.2); g.quadraticCurveTo(x - fx * 3, y + 0.6 - flow, e[0], e[1]); g.strokeStyle = L(l.hood, 0.76); g.lineWidth = 0.75; g.stroke(); }
    oval(g, x - fx * 0.15, y, 1.95, 2.15, h);
    oval(g, x - 0.35 - fx * 0.15, y - 0.3, 1.5, 1.7, L(l.hood, 1));
    oval(g, x - 0.7 - fx * 0.15, y - 1, 0.75, 0.65, L(l.hood, 1.24));
    if (near) {
      // The seam over the crown, creases where it gathers at the neck, and the cut edge of the cape.
      seg(g, [[x - fx * 1.3 - 0.2, y - 1.5], [x - fx * 0.2, y - 2], [x + fx * 0.9 + 0.1, y - 1.6]], L(l.hood, 0.7), 0.22);
      for (const i of [-0.7, -0.2, 0.5]) seg(g, [[x + i * 1.4, y + 1.6], [A[0] + i * wS * 1.1, A[1] + 1.9]], L(l.hood, i < 0 ? 0.74 : 0.5), 0.28);
      for (let i = -3; i < 4; i++) { const u = i / 3.4; path(g, [[A[0] + u * wS - 0.42, A[1] + 2.7 - u * u * 0.9], [A[0] + u * wS + 0.42, A[1] + 2.7 - u * u * 0.9], [A[0] + u * wS, A[1] + 3.6 - u * u]], L(l.hood, u < 0 ? 0.94 : 0.62)); }
    }
    if (seen) { oval(g, x + fx * 0.6, y + 0.3, 1.2 + 0.3 * Math.max(0, fy), 1.65, L(l.hood, 0.38)); face(); } else seg(g, [[x, y - 1.2], [x + 0.2, y + 1.6]], L(l.hood, 0.72), 0.45);
    return;
  }
  if (l.cap === 'veil') {
    const v = winter ? '#a99d86' : '#c8bfa8';
    path(g, [[x - 1.8, y - 0.2], [x + 1.8, y - 0.2], [x + 2.2 - fx * 0.8, y + 3.1], [x - 0.1 - fx, y + 3.7], [x - 2.2 - fx * 0.8, y + 3]], L(v, 0.78));
    path(g, [[x - 1.8, y - 0.2], [x + 0.2, y - 0.2], [x - 0.2 - fx, y + 3.5], [x - 2.2 - fx * 0.8, y + 3]], L(v, 0.98));
    oval(g, x - fx * 0.2, y - 0.1, 1.85, 1.95, L(v, 0.7)); oval(g, x - 0.3 - fx * 0.2, y - 0.35, 1.45, 1.55, L(v, 1.05));
    if (seen) face();
    return;
  }
  if (l.cap === 'kettle' || l.cap === 'steel') {
    // A coif under it, and a hat of beaten iron: broad in the brim for a footman, close to the skull for a rider.
    oval(g, x - fx * 0.25, y + 0.2, 1.65, 1.8, L('#a99c80', 0.7)); oval(g, x - 0.25 - fx * 0.25, y, 1.3, 1.5, L('#b9ac8e', 0.98));
    if (seen) face();
    const wide = l.cap === 'kettle';
    if (wide) { oval(g, x, y - 0.95, 3.2, 1.25, '#3f474c'); oval(g, x - 0.2, y - 1.15, 3, 1.02, '#7c878d'); oval(g, x - 0.75, y - 1.3, 1.7, 0.55, '#b4bfc4'); }
    else { oval(g, x, y - 0.85, 2.05, 0.95, '#3f474c'); seg(g, [[x - 1.9, y - 0.7], [x, y - 0.35], [x + 1.9, y - 0.7]], '#93a0a6', 0.55); }
    const h = wide ? 0 : 0.3;
    oval(g, x + 0.05, y - 1.75 + h, 1.75, 1.45, '#4a5359'); oval(g, x - 0.2, y - 1.95 + h, 1.42, 1.2, '#8b979d'); oval(g, x - 0.6, y - 2.35 + h, 0.62, 0.55, '#e3eaec');
    if (near) { seg(g, [[x - 0.1, y - 3 + h], [x + 0.35, y - 1.2 + h]], 'rgba(40,48,54,.7)', 0.24); for (const i of [-1, 0, 1]) oval(g, x + i * 1.05, y - 1.15 + h + Math.abs(i) * -0.12, 0.17, 0.17, '#dfe6e8'); if (seen) seg(g, [[x - 1.2 + fx * 0.6, y - 0.4], [x + fx * 0.9, y + 2], [x + 1.2 + fx * 0.4, y - 0.4]], 'rgba(66,46,28,.8)', 0.24); }
    return;
  }
  if (l.cap === 'sallet') {
    // A sallet: a skull of steel that comes down over the brow and out in a tail behind, with one slit to see by.
    if (seen) face();
    const tail: P2 = [x - fx * 3.3 - (seen ? 0 : 0.2), y + 1.2 - fy * 0.9];
    path(g, [[x - 1.75, y - 0.7], [x + 1.75, y - 0.7], [x + 1.2 - fx * 0.8, y + 1.2], tail, [x - 1.2 - fx * 0.8, y + 1.2]], '#5a656c');
    oval(g, x + 0.05, y - 0.95, 1.95, 1.75, '#4a555c'); oval(g, x - 0.2, y - 1.1, 1.65, 1.5, '#93a0a7'); oval(g, x - 0.62, y - 1.65, 0.75, 0.62, '#eef3f4');
    if (seen) { seg(g, [[x + fx * 0.8 - 1.3 * Math.max(0.35, Math.abs(fy)), y - 0.15], [x + fx * 1.2 + 1.3 * Math.max(0.35, Math.abs(fy)), y - 0.15]], '#1a2024', 0.5); seg(g, [[x + fx * 0.8 - 1.3, y + 0.3], [x + fx * 1.2 + 1.3, y + 0.3]], '#8d9aa1', 0.5); }
    if (near) seg(g, [[x - fx * 1.5, y - 2.2], [x + fx * 0.4, y - 2.6], [x + fx * 1.5, y - 1.4]], '#c9d2d6', 0.3);
    return;
  }
  if (l.cap === 'tonsure') {
    oval(g, x - fx * 0.2, y - 0.1, 1.75, 1.9, L(l.hair, 0.7)); oval(g, x - 0.3 - fx * 0.2, y - 0.35, 1.4, 1.5, L(l.hair, 1.05));
    if (seen) face();
    oval(g, x - fx * 0.25, y - 1.15, 1.7, 0.95, L(l.hair, 0.95)); oval(g, x - fx * 0.25 - 0.05, y - 1.45, 1.15, 0.6, L(l.skin, 0.98));
    // His cowl, thrown back on his shoulders.
    g.beginPath(); g.ellipse(A[0] - fx * 0.7, A[1] + 0.9, wS * 0.95, 1, 0, seen ? Math.PI * 0.05 : 0, seen ? Math.PI * 0.95 : TAU); g.strokeStyle = L(l.coat, 0.72); g.lineWidth = 1.1; g.stroke();
    return;
  }
  const hair = l.cap === 'coif' ? '#cdc4ad' : l.hair;
  oval(g, x - fx * 0.3, y - 0.1, 1.7, 1.85, L(hair, 0.68)); oval(g, x - 0.3 - fx * 0.3, y - 0.45, 1.3, 1.4, L(hair, 1.05));
  if (l.woman) oval(g, x - fx * 1.5, y + 0.9, 0.85, 0.8, L(hair, 0.8));
  if (seen) face();
  if (l.cap === 'coif' && seen) { oval(g, x - fx * 0.3, y - 1.05, 1.6, 0.85, L(hair, 1)); seg(g, [[x - fx * 0.7, y], [x + fx * 0.3, y + 1.7]], L(hair, 0.8), 0.45); if (near) { seg(g, [[x + fx * 0.3 - 0.1, y + 1.8], [x + fx * 0.6 - 0.5, y + 2.8]], '#cdc4ad', 0.25); seg(g, [[x + fx * 0.3 - 0.1, y + 1.8], [x + fx * 0.6 + 0.4, y + 2.7]], '#b5ac95', 0.25); } }
  else if (l.cap === 'hair') {
    oval(g, x - fx * 0.35, y - 1.05, 1.6, 0.85, L(hair, 0.95));
    if (near) for (let i = -3; i < 4; i++) seg(g, [[x - fx * 0.4 + i * 0.25, y - 1.75], [x - fx * 0.2 + i * 0.5, y - 0.75 + Math.abs(i) * 0.12]], L(hair, i % 2 ? 1.28 : 0.72), 0.2);
    if (near && l.woman) for (const i of [-1, 1]) for (let j = 0; j < 4; j++) oval(g, x - fx * 1.1 + i * 1.35 * Math.max(0.25, Math.abs(fy)), y + 1.1 + j * 0.75, 0.42, 0.46, L(hair, j % 2 ? 1.1 : 0.85));
  }
  else if (l.cap === 'straw') {
    oval(g, x, y - 0.75, 3.3, 1.35, '#7d6536'); oval(g, x - 0.2, y - 0.95, 3.1, 1.15, '#bda264');
    oval(g, x + 0.1, y - 1.6, 1.55, 1.2, '#94793f'); oval(g, x - 0.25, y - 1.8, 1.15, 0.9, '#d2b97d');
    g.beginPath(); g.ellipse(x, y - 1.15, 1.6, 0.55, 0, 0.1, Math.PI - 0.1); g.strokeStyle = '#5f4b2c'; g.lineWidth = 0.4; g.stroke();
    // Plaited round and round, with a broken straw or two at the brim.
    if (near) { for (const q of [0.62, 0.82]) { g.beginPath(); g.ellipse(x - 0.15, y - 0.95, 3.1 * q, 1.15 * q, 0, 0, TAU); g.strokeStyle = 'rgba(110,86,40,.55)'; g.lineWidth = 0.18; g.stroke(); } for (const i of [-1, 1]) seg(g, [[x + i * 2.9, y - 0.7], [x + i * 3.7, y - 0.45 - i * 0.2]], '#cdb375', 0.2); }
  } else if (l.cap === 'felt') { oval(g, x, y - 0.95, 2.1, 0.85, L(l.hood, 0.6)); oval(g, x - 0.1, y - 1.5, 1.6, 1.15, L(l.hood, 0.85)); oval(g, x - 0.5, y - 1.85, 0.85, 0.6, L(l.hood, 1.15)); if (near) { g.beginPath(); g.ellipse(x - 0.1, y - 1.1, 1.62, 0.5, 0, 0.1, Math.PI - 0.1); g.strokeStyle = L(l.hood, 0.42); g.lineWidth = 0.35; g.stroke(); } }
}

/** The pit saw: a baulk on trestles over the pit, one man on it and one below, the long blade between them. */
function sawpit(g: Ctx, o: Person, l: Look, dx: number, dy: number, p: Pose, work: Work, P: Put): void {
  const side = dx < -0.01 ? -1 : 1;
  const [mx] = [side * 4.8];
  const blade = p.l[2] + 13;
  oval(g, mx + 1, 1.4, 11, 4, '#2d2218'); oval(g, mx + 1.4, 2, 9.4, 3, '#1c140e');
  const lower: Person = { ...o, id: o.id + 5003, role: 'worker' };
  const ll = lookOf(lower.id, 'worker', o.season, 'saw');
  const pull = clamp((p.l[2] - 7.4) / 7);
  // The under man hauls down while the upper one guides, and looks up into the dust.
  const lp = stance({ hf: mid(-0.4, 0.3, pull), drop: mid(2.4, 0.2, pull), lean: mid(1.2, 0.7, pull), l: [4.6, -1.3, blade - 17.4 + 6.2], r: [4.6, 1.3, blade - 17.4 + 6.2], nod: -0.7 });
  for (const i of [-11, 13]) { seg(g, [[i, -10], [i - 2.6, 1]], '#4a3725', 1.7); seg(g, [[i, -10], [i + 2.6, 2]], '#6b5137', 1.7); }
  g.save();
  g.beginPath(); g.rect(-30, -60, 60, 63); g.clip();
  g.translate(mx * 2, 6);
  figure(g, lower, ll, -side, 0.12, lp, null, null, (f, r, z) => [-side * f - r * 0.12, (f * 0.12 - side * r) * BODY - z]);
  g.restore();
  g.lineCap = 'butt';
  seg(g, [[mx, -blade - 0.6], [mx, -blade + 19]], '#6f777c', 2); seg(g, [[mx - 0.6, -blade - 0.6], [mx - 0.6, -blade + 19]], '#c1c8cb', 0.6);
  g.lineCap = 'round';
  // The baulk, squared, with the kerf running back along it.
  path(g, [[-15, -13.4], [17, -12.4], [17, -8], [-15, -9]], '#7a5c3a'); path(g, [[-15, -13.4], [-12.6, -15.4], [19, -14.4], [17, -12.4]], '#c0a073'); path(g, [[17, -12.4], [19, -14.4], [19, -10], [17, -8]], '#94744a');
  seg(g, [[-14, -11], [16, -10]], 'rgba(48,30,14,.35)', 0.5); seg(g, [[mx, -13.6], [side * 16, -13.3]], '#4b361f', 0.55);
  g.lineCap = 'butt'; seg(g, [[mx, -blade - 0.6], [mx, -14.2]], '#7f888d', 2); seg(g, [[mx - 0.6, -blade - 0.6], [mx - 0.6, -14.2]], '#cdd3d5', 0.6); g.lineCap = 'round';
  seg(g, [[mx - 2.6, -blade - 0.4], [mx + 2.6, -blade - 0.4]], L(WOOD, 0.95), 1.1);
  g.save();
  g.translate(0, -13.4);
  figure(g, o, l, side, 0.12, p, { ...work, tool: undefined }, null, (f, r, z) => [side * f - r * 0.12, (f * 0.12 + side * r) * BODY - z]);
  g.restore();
  // Dust falls on the down stroke.
  g.fillStyle = 'rgba(226,202,150,.8)';
  for (let i = 0; i < 9; i++) { const q = frac(o.t * 1.9 + i / 9); g.globalAlpha = 0.8 * (1 - q); g.fillRect(mx - 1.4 + hash(i, o.id) * 3 + q * 1.6, -8 + q * q * 10, 0.6, 0.6); }
  g.globalAlpha = 1;
  oval(g, mx + 1, 3.4, 5, 1.2, 'rgba(206,180,128,.6)');
}

// ------------------------------------------------------------------------------------------------------------- animals

interface Build {
  /** Half the length between the legs, height of the back, girth at the rump and the chest. */
  long: number; back: number; rump: number; chest: number;
  /** Where the head is held (forward and up from the chest), and its length. */
  neck: P2; graze: P2; head: number; neckW: number; muzzle: number;
  leg: number; stride: number; coat: string; legs: string; tail: number; horns?: boolean; wool?: boolean; mane?: string; patch?: string; /** A dark ridge of hair along the back of a pig. */ bristle?: string; /** The shepherd's mark on a fleece. */ smit?: string; collar?: string; udder?: boolean;
}
const BAY = ['#5a402c', '#4a3a2e', '#6d5036', '#7a7266', '#3b322b'];
const COWS = ['#684937', '#3f352f', '#83694c', '#5c4335'];
const FLEECE = ['#b9b09b', '#c5bda8', '#a79f8d', '#8f887b'];
const HORSE: Build = { long: 5.9, back: 13.4, rump: 4, chest: 4.1, neck: [4.8, 5.2], graze: [6.3, -8.2], head: 4.8, neckW: 3, muzzle: 1.1, leg: 1.6, stride: 19, coat: BAY[0], legs: '#33261d', tail: 7, mane: '#2a211b' };
const NEAT: Build = { long: 7, back: 12.9, rump: 3.7, chest: 4.1, neck: [5, 1], graze: [6.2, -7.6], head: 4.1, neckW: 3.6, muzzle: 1.4, leg: 1.75, stride: 19, coat: COWS[0], legs: '#4a3526', tail: 7.5, horns: true };
const EWE: Build = { long: 3.1, back: 7.7, rump: 2.8, chest: 2.75, neck: [2.6, 1], graze: [3.4, -4.2], head: 2.4, neckW: 1.6, muzzle: 0.6, leg: 0.8, stride: 9, coat: FLEECE[0], legs: '#4c443a', tail: 0, wool: true };
const HOUND: Build = { long: 2.7, back: 5.7, rump: 1.2, chest: 1.5, neck: [2, 1.7], graze: [2.7, -2.8], head: 2.4, neckW: 1.2, muzzle: 0.5, leg: 0.75, stride: 9, coat: '#7b6650', legs: '#66543f', tail: -3.4 };
const HOG: Build = { long: 3.7, back: 7.9, rump: 2.9, chest: 2.75, neck: [2.5, -0.9], graze: [3.1, -3.6], head: 3.1, neckW: 2.4, muzzle: 0.75, leg: 0.85, stride: 8, coat: '#a5806a', legs: '#5d4438', tail: 1.6, bristle: '#4a3a32' };

interface Going { dx: number; dy: number; phase: number; pace: number; graze: number; nod: number; tail: number; t: number; pack?: readonly (Good | null)[]; near?: boolean; yoke?: boolean; look?: number; stretch?: number; /** Draws whoever is on its back, once the back is there. */ ride?: (rise: number) => void }

/** Any beast on four legs. Local: the ground under its middle is (0, 0). */
function beast(g: Ctx, b: Build, m: Going): void {
  const { dx, dy } = m;
  const flat = 0.6;
  const P: Put = (f, r, z) => [f * dx - r * dy, (f * dy + r * dx) * flat - z];
  // At a trot the legs move in slanting pairs, and all the feet are off the ground for a moment.
  const pull = m.stretch ?? 1;
  const trot = ease((pull - 1.2) / 0.6);
  // At a gallop the two hind feet go together, and then the two before, and he rocks from the one pair to the other.
  const run = pull > 2.3;
  const rise = run ? Math.sin((m.phase + 0.08) * TAU) * 1.5 * m.pace : Math.sin(m.phase * TAU * 2) * mid(0.22, 0.6, trot) * m.pace;
  const wide = b.chest * 0.62;
  // Each side's hind foot is followed by its fore foot, so there are always two or three on the ground.
  const legs = ([[-1, -1, 0], [1, -1, 0.25], [-1, 1, 0.5], [1, 1, 0.75]] as const).map(([end, side, off]) => {
    const beat = run ? (end < 0 ? 0 : 0.42) + (side < 0 ? 0 : 0.13) : mid(off, off > 0.6 ? 1 : off > 0 ? 0.5 : 0, trot);
    const [sf, sz] = step(m.phase + beat, b.stride * Math.min(pull, 1.9), mid(0.64, run ? 0.34 : 0.44, trot), b.back * mid(0.11, run ? 0.24 : 0.17, trot));
    const f = end * b.long + sf * m.pace;
    const hip: P3 = [end * b.long * (end < 0 ? 1.02 : 0.92), side * wide, b.back - b.chest * 1.15 + rise];
    const foot: P3 = [f + (end < 0 && m.pace < 1 ? -0.4 * (1 - m.pace) : 0), side * wide, sz * m.pace + 0.5];
    const n = hip[2] * 0.53;
    const knee = joint(hip, foot, n, n, [end < 0 ? -1 : 1, 0, 0]);
    return { hip: P(...hip), knee: P(...knee), foot: P(...foot), hoof: P(foot[0] + 0.5, foot[1], 0.3 + sz * m.pace * 0.7), depth: hip[0] * dy + side * wide * dx, side };
  }).sort((p, q) => p.depth - q.depth);
  const drawLeg = (q: (typeof legs)[number], v: number) => {
    seg(g, [q.hip, q.knee], L(b.wool ? b.legs : b.coat, v), b.leg * 1.5); seg(g, [q.knee, q.foot], L(b.legs, v * 1.05), b.leg * 0.92);
    seg(g, [q.foot, q.hoof], L('#2a211a', v + 0.1), b.leg * 1.05);
  };
  legs.slice(0, 2).forEach(q => drawLeg(q, 0.6));
  const R = P(-b.long, 0, b.back - b.rump + rise);
  const C = P(b.long, 0, b.back - b.chest * 0.98 - rise * 0.5);
  // The head comes down to graze and up to look; the neck follows it.
  const hf = b.long + mid(b.neck[0], b.graze[0], m.graze);
  const hz = b.back - b.chest * 0.7 + mid(b.neck[1], b.graze[1], m.graze) + m.nod - rise;
  const turn = (m.look ?? 0) * (1 - m.graze);
  const H = P(hf, turn * 2.4, Math.max(b.head * 0.55, hz));
  const drop = mid(b.mane ? 0.95 : 0.62, 1.2, m.graze);
  const face: P3 = [hf + Math.cos(drop) * b.head * Math.cos(turn), turn * 2.4 + Math.sin(turn) * b.head, Math.max(0.6, hz - Math.sin(drop) * b.head)];
  const M = P(...face);
  const N = P(b.long * 0.86, 0, b.back - b.chest * 0.62 + rise);
  const drawHead = () => {
    const v = dy < -0.3 ? 0.8 : 1;
    g.lineCap = 'butt';
    if (!b.wool) {
      const nx = N[1] - H[1]; const ny = H[0] - N[0]; const n = Math.hypot(nx, ny) || 1; const w = b.neckW;
      const u: P2 = [nx / n, ny / n];
      const blk = (k0: number, k1: number, c: string) => path(g, [[N[0] + u[0] * w * k0, N[1] + u[1] * w * k0], [H[0] + u[0] * w * 0.46 * k0, H[1] + u[1] * w * 0.46 * k0], [H[0] + u[0] * w * 0.46 * k1, H[1] + u[1] * w * 0.46 * k1], [N[0] + u[0] * w * k1, N[1] + u[1] * w * k1]], c);
      blk(-1, 1, L(b.coat, 0.66 * v));
      const topside = u[1] < 0 ? 1 : -1;
      blk(topside, topside * -0.15, L(b.coat, 0.98 * v));
      // The shoulder takes up the root of the neck, so the two run together.
      oval(g, N[0], N[1] + 0.3, w * 0.88, w * 0.88, L(b.coat, 0.78 * v)); oval(g, N[0] - w * 0.18, N[1] - w * 0.2, w * 0.64, w * 0.6, L(b.coat, 0.93 * v));
      if (b.mane) {
        // The mane lies as one along the crest and falls to the near side in thin locks of two tones, with a forelock between the ears.
        const crest = (q: number, o = 1): P2 => { const k = w * mid(1, 0.46, q) * topside * o; return [mid(N[0], H[0], q) + u[0] * k, mid(N[1], H[1], q) + u[1] * k]; };
        const fall = (q: number): P2 => { const c = crest(q, 0.95); return [c[0] - dx * 0.7 + 0.25, c[1] + 1.5 + Math.sin(q * Math.PI) * 1.1]; };
        path(g, [crest(-0.05, 1.06), crest(0.35, 1.1), crest(0.7, 1.14), crest(1.05, 1.3), fall(1), fall(0.75), fall(0.5), fall(0.25), fall(0.02)], L(b.mane, 0.95));
        for (let i = 0; i < 12; i++) { const q = i / 11; const c = crest(q, 1.05); const f = fall(q); seg(g, [c, [mid(c[0], f[0], 0.6) + 0.15, mid(c[1], f[1], 0.55)], [f[0] - dx * 0.25, f[1] + 0.3 + (i % 3) * 0.35]], L(b.mane, i % 2 ? 1.05 : 0.86), 0.5); }
        seg(g, [[H[0] - dx * 0.5, H[1] - b.muzzle * 1.5], [H[0] + dx * 0.7, H[1] - b.muzzle * 0.3]], L(b.mane, 1.05), 0.8);
      }
    }
    g.lineCap = 'round';
    const c = b.wool ? b.legs : b.coat;
    const hx = M[0] - H[0]; const hy = M[1] - H[1]; const hn = Math.hypot(hx, hy) || 1; const s: P2 = [-hy / hn, hx / hn];
    const r0 = b.muzzle * 1.55; const r1 = b.muzzle;
    path(g, [[H[0] + s[0] * r0, H[1] + s[1] * r0], [M[0] + s[0] * r1, M[1] + s[1] * r1], [M[0] - s[0] * r1, M[1] - s[1] * r1], [H[0] - s[0] * r0, H[1] - s[1] * r0]], L(c, 0.8 * v));
    oval(g, H[0], H[1], r0, r0, L(c, 0.86 * v)); oval(g, M[0], M[1], r1, r1, L(b.wool ? c : mix(c, '#2a211c', 0.45), 0.85));
    seg(g, [[H[0] - 0.3, H[1] - r0 * 0.55], [mid(H[0], M[0], 0.7) - 0.2, mid(H[1], M[1], 0.7) - r1 * 0.5]], L(c, 1.22 * v), r1 * 0.8);
    for (const i of [-1, 1]) { const e: P2 = [H[0] + (i * Math.abs(dy) * r0 * 0.8 - dx * r0 * 0.4 + i * 0.25), H[1] - r0 * 0.7]; if (b.mane) seg(g, [e, [e[0] - dx * 0.4, e[1] - 1.7]], L(c, i < 0 ? 0.95 : 0.7), 0.9); else seg(g, [e, [e[0] + (i * Math.abs(dy) - dx * 0.8) * b.muzzle * 1.7, e[1] + b.muzzle * 0.35]], L(c, i < 0 ? 1 : 0.7), b.muzzle * 0.95); }
    if (b.horns) for (const i of [-1, 1]) { const w = i * (0.6 + Math.abs(dy) * 0.9); const q: P2 = [H[0] + w - dx * 0.4, H[1] - r0 * 0.75]; g.beginPath(); g.moveTo(...q); g.quadraticCurveTo(q[0] + i * 1.7 * (0.3 + Math.abs(dy)) + dx, q[1] - 0.5, q[0] + i * 1.8 * Math.abs(dy) + dx * 2.1, q[1] - 2.8); g.strokeStyle = i < 0 ? '#d8ceb4' : '#a59b82'; g.lineWidth = 0.8; g.stroke(); }
    if (dy > -0.35) { const q: P2 = [mid(H[0], M[0], 0.22) + s[0] * 0.2, mid(H[1], M[1], 0.22) - r0 * 0.15]; g.fillStyle = '#17110d'; g.fillRect(q[0] - 0.28, q[1] - 0.28, 0.6, 0.6); if (m.near) { g.fillStyle = 'rgba(255,250,230,.9)'; g.fillRect(q[0] - 0.2, q[1] - 0.24, 0.2, 0.2); } }
    if (m.near) {
      oval(g, M[0] + (hx / hn) * r1 * 0.45, M[1] + (hy / hn) * r1 * 0.45 - 0.1, 0.24, 0.2, '#17110d');
      if (m.pack || m.ride || b.mane) {
        // The halter: over the poll, down the cheek and round the nose, with a brass at each ear.
        const on = (k: number, w: number): P2 => [mid(H[0], M[0], k) + s[0] * w, mid(H[1], M[1], k) + s[1] * w];
        seg(g, [on(0.68, -r1 * 1.15), on(0.68, r1 * 1.15)], '#5b3d25', 0.42); seg(g, [on(0.02, r0 * 0.7), on(0.68, r1 * 0.8)], '#5b3d25', 0.36); seg(g, [on(0.02, -r0 * 0.7), on(0.68, -r1 * 0.8)], '#7a5535', 0.36); seg(g, [on(0.1, -r0), on(0.1, r0)], '#a2442f', 0.42);
        oval(g, ...on(0.08, r0 * 0.85), 0.26, 0.26, '#d9b45c');
      }
    }
  };
  const drawTail = () => {
    if (!b.tail) return;
    const s = P(-b.long - b.rump * 0.86, 0, b.back - b.rump * 0.5 + rise);
    const w = Math.sin(m.tail) * (b.tail < 0 ? 1.6 : 1.1);
    const e = b.tail < 0 ? P(-b.long - b.rump - 2, w, b.back + 1.6) : P(-b.long - b.rump - 0.7, w, b.back - b.rump * 0.5 - b.tail);
    g.beginPath(); g.moveTo(...s); g.quadraticCurveTo(s[0] - dx * 1.3, s[1] + (b.tail < 0 ? -0.2 : 1.8), ...e);
    g.strokeStyle = b.mane ?? L(b.coat, 0.7); g.lineWidth = b.mane ? 1.7 : b.tail < 0 ? 0.8 : 0.7; g.stroke();
    if (!b.mane && b.tail > 0) oval(g, e[0], e[1], 0.8, 1.4, L(b.coat, 0.5));
  };
  if (dy < 0) drawHead(); else drawTail();
  // The barrel, three times over: in shade, in light, and where the sun lies along the back.
  const barrel = (k: number, ox: number, oy: number, c: string) => {
    const a = b.rump * k; const e = b.chest * k;
    const x0 = R[0] + ox; const y0 = R[1] + oy; const x1 = C[0] + ox; const y1 = C[1] + oy;
    const n = Math.hypot(x1 - x0, y1 - y0) || 1; const ux = -(y1 - y0) / n; const uy = (x1 - x0) / n;
    g.beginPath(); g.arc(x0, y0, a, 0, -TAU, true); g.moveTo(x1 + e, y1); g.arc(x1, y1, e, 0, -TAU, true);
    g.moveTo(x0 + ux * a, y0 + uy * a); g.quadraticCurveTo((x0 + x1) / 2 + ux * a * 1.02, (y0 + y1) / 2 + uy * a * 0.92 + (b.wool ? 0 : 0.35), x1 + ux * e, y1 + uy * e);
    g.lineTo(x1 - ux * e, y1 - uy * e); g.quadraticCurveTo((x0 + x1) / 2 - ux * a, (y0 + y1) / 2 - uy * a * 0.86, x0 - ux * a, y0 - uy * a);
    g.fillStyle = c; g.fill();
  };
  if (b.wool) {
    barrel(0.94, 0, 0, L(b.coat, 0.6));
    const n = 9;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; const px = mid(R[0], C[0], 0.5 + Math.cos(a) * 0.62) + Math.cos(a) * b.rump * 0.42; const py = mid(R[1], C[1], 0.5 + Math.cos(a) * 0.5) + Math.sin(a) * b.rump * 0.62; oval(g, px, py, 1.35, 1.2, L(b.coat, 0.72 - Math.sin(a) * 0.16)); }
    barrel(0.7, -0.4, -0.55, L(b.coat, 0.98));
    for (let i = 0; i < 6; i++) { const q = i / 5; oval(g, mid(R[0], C[0], q) - 0.7 + (i % 2) * 0.5, mid(R[1], C[1], q) - b.rump * (0.35 + (i % 2) * 0.28), 1.1, 0.8, L(b.coat, 1.14 + (i % 2) * 0.12)); }
  } else {
    barrel(1, 0, 0, L(b.coat, 0.6)); barrel(0.82, -0.35, -0.55, L(b.coat, 0.86)); barrel(0.52, -0.6, -b.rump * 0.4, L(b.coat, 1.06));
    if (b.patch) for (const [q, j, w, h, a] of [[0.1, -0.2, 2, 1.4, 0.5], [0.3, 0.7, 1.7, 1.6, -0.3], [0.42, -0.7, 1.3, 0.9, 0.2], [0.55, 1.9, 1.2, 0.7, 0]] as const) oval(g, mid(R[0], C[0], q), mid(R[1], C[1], q) + j, w, h, L(b.patch, j > 1 ? 0.72 : j > 0 ? 0.88 : 1.02), a);
  }
  if (m.near) {
    const spine = (q: number, k: number): P2 => [mid(R[0], C[0], q), mid(R[1], C[1], q) - mid(b.rump, b.chest, q) * k];
    if (b.wool) {
      // Locks of the fleece, curl on curl, and whose it is in red or blue on the rump.
      for (let i = 0; i < 14; i++) { const p = spine(hash(i, 51), hash(i, 52) * 1.5 - 0.6); g.beginPath(); g.arc(p[0], p[1], 0.55, i, i + 3.5); g.strokeStyle = L(b.coat, i % 2 ? 1.3 : 0.62); g.lineWidth = 0.24; g.stroke(); }
      if (b.smit) { const p = spine(0.1, 0.5); for (const i of [-0.4, 0.1, 0.5]) seg(g, [[p[0] + i - 0.3, p[1] - 0.35], [p[0] + i, p[1] + 0.5]], b.smit, 0.5); }
    } else {
      // Hair lies in short strokes along the barrel; the ribs and the haunch show under it.
      for (let i = 0; i < 12; i++) { const p = spine(hash(i, 53), hash(i, 54) * 1.4 - 0.5); seg(g, [p, [p[0] - dx * 0.9, p[1] + 0.45]], L(b.coat, i % 2 ? 1.2 : 0.7), 0.2); }
      if (b.udder) { const p = P(-b.long * 0.55, 0, b.back - b.rump * 1.95); oval(g, p[0], p[1], 1.5, 1, '#b98a78'); for (const i of [-0.6, 0.4]) seg(g, [[p[0] + i, p[1] + 0.6], [p[0] + i, p[1] + 1.4]], '#a87464', 0.4); }
      if (b.bristle) for (let i = 0; i < 11; i++) { const p = spine(i / 10, 0.86); seg(g, [p, [p[0] - dx * 0.8, p[1] - 0.95]], b.bristle, 0.3); }
    }
  }
  legs.slice(2).forEach(q => drawLeg(q, 0.88));
  if (b.wool) barrelSkirt(g, R, C, b);
  if (m.pack) packs(g, m, P, b, rise);
  if (m.ride && dy >= -0.2) m.ride(rise);
  if (m.near && b.collar) { const p: P2 = [mid(N[0], H[0], 0.55), mid(N[1], H[1], 0.55)]; seg(g, [[p[0] - 0.7, p[1] - 0.6], [p[0] + 0.5, p[1] + 0.9]], b.collar, 0.5); }
  if (m.yoke) { const q = P(b.long + 1.6, 0, b.back + 0.6); seg(g, [[q[0] - 1.6 - Math.abs(dy) * 2, q[1] + 0.2], [q[0] + 1.6 + Math.abs(dy) * 2, q[1] - 0.2]], '#6b4f31', 1.8); seg(g, [[q[0], q[1]], P(b.long + 1.2, 0, b.back - b.chest * 1.9)], '#54402a', 0.7); }
  if (dy < 0) drawTail(); else drawHead();
  if (m.ride && dy < -0.2) m.ride(rise);
}
/** Wool hangs over the top of the legs. */
function barrelSkirt(g: Ctx, R: P2, C: P2, b: Build): void {
  for (let i = 0; i < 5; i++) { const q = i / 4; oval(g, mid(R[0], C[0], q), mid(R[1], C[1], q) + b.rump * 0.6, 1.15, 0.85, L(b.coat, i % 2 ? 0.7 : 0.8)); }
}
/** Two panniers slung over a pad, each with what it holds showing at the top. */
function packs(g: Ctx, m: Going, P: Put, b: Build, rise: number): void {
  const lag = Math.sin(m.phase * TAU * 2 - 0.9) * 0.35 * m.pace;
  const sides = ([[-1, m.pack![0]], [1, m.pack![1]]] as const).slice().sort((p, q) => p[0] * m.dx - q[0] * m.dx);
  const pannier = (side: number, good: Good | null | undefined) => {
    const [x, y] = P(-0.4, side * (b.chest + 0.9), b.back - 4.7 + rise + lag * side + lag);
    if (good && LONG[good]) { const n = LONG[good]! * 0.42; long(g, good, P(-0.6 - n, side * (b.chest + 0.8), b.back - 1.4 + rise + lag), P(-0.6 + n, side * (b.chest + 0.8), b.back - 1.1 + rise + lag), m.near); return; }
    if (good) { g.save(); g.translate(x, y - 0.2); g.scale(0.76, 0.76); drawLoad(g, good, 0, 0, !!m.near); g.restore(); }
    basket(g, x, y + 2.6, 2.8, good ? 3.8 : 4.6, m.near);
  };
  pannier(...(sides[0] as [number, Good | null]));
  if (m.near) {
    // Breast strap and breeching keep the pack from sliding on a hill; the bells are on the breast.
    const n = m.dx >= 0 ? 1 : -1;
    const [u, v, w] = [P(1.6, n * b.chest * 0.8, b.back - 2.2 + rise), P(b.long + 1.2, n * b.chest * 0.75, b.back - 4.6 + rise), P(b.long + b.chest * 0.95, 0, b.back - 4.2 + rise)];
    g.beginPath(); g.moveTo(...u); g.quadraticCurveTo(...v, ...w); g.strokeStyle = '#4a3020'; g.lineWidth = 0.62; g.stroke();
    for (let i = 0; i < 4; i++) { const q = 0.3 + i * 0.22; const x = (1 - q) ** 2 * u[0] + 2 * q * (1 - q) * v[0] + q * q * w[0]; const y = (1 - q) ** 2 * u[1] + 2 * q * (1 - q) * v[1] + q * q * w[1] + 0.6 + Math.abs(Math.sin(m.phase * TAU * 2 + i)) * 0.25 * m.pace; oval(g, x, y, 0.42, 0.46, '#8a6424'); oval(g, x - 0.1, y - 0.14, 0.24, 0.24, '#efd083'); }
    g.beginPath(); g.moveTo(...P(-2.2, n * b.chest * 0.8, b.back - 2 + rise)); g.quadraticCurveTo(...P(-b.long - 1, n * b.chest * 0.8, b.back - 4.4 + rise), ...P(-b.long - b.rump * 0.9, 0, b.back - 4.4 + rise)); g.strokeStyle = '#4a3020'; g.lineWidth = 0.55; g.stroke();
  }
  const a = P(1.8, 0, b.back + 0.5 + rise); const c = P(-2.4, 0, b.back + 0.5 + rise);
  seg(g, [a, c], '#5c4a34', 2.6); seg(g, [[a[0] - 0.3, a[1] - 0.6], [c[0] - 0.3, c[1] - 0.6]], '#8e7753', 1.1);
  for (const f of [1.3, -1.9]) seg(g, [P(f, 0, b.back + 0.7 + rise), P(f, (m.dx >= 0 ? 1 : -1) * (b.chest + 0.5), b.back - 2.6 + rise + lag)], '#3f2f20', 0.6);
  pannier(...(sides[1] as [number, Good | null]));
  if (m.near) for (const f of [1.5, -2.1]) {
    // The crossed trees of the pack frame, and the cord that goes over all.
    seg(g, [P(f, -1.5, b.back + 0.4 + rise), P(f, 1.3, b.back + 2.5 + rise)], '#6d5133', 0.7); seg(g, [P(f, 1.5, b.back + 0.4 + rise), P(f, -1.3, b.back + 2.5 + rise)], '#a07c50', 0.7);
    seg(g, [P(f, 0, b.back + 1.5 + rise), P(f * 0.8, (m.dx >= 0 ? 1 : -1) * (b.chest + 1), b.back - 3 + rise + lag)], '#c2ab78', 0.3);
  }
}
function castBeast(shade: Ctx, x: number, y: number, dx: number, dy: number, b: Build, k: number, graze: number): void {
  const at = (f: number, r: number, z: number): P2 => [x + (f * dx - r * dy + (z / K) * SHADOW[0]) * k, y + ((f * dy + r * dx) * 0.6 + (z / K) * SHADOW[1]) * k];
  shade.fillStyle = SHADE;
  shade.beginPath();
  // Bodies lie along the ground at their own height, joined to the feet by the legs.
  const w = b.chest;
  for (const f of [-b.long, b.long]) { const p = at(f, 0, 0); const q = at(f, 0, b.back - w); shade.moveTo(p[0] - b.leg * k, p[1] + 0.6); shade.lineTo(p[0] + b.leg * 1.4 * k, p[1] + 1); shade.lineTo(q[0] + b.leg * k, q[1]); shade.lineTo(q[0] - b.leg * k, q[1]); shade.closePath(); }
  const p = at(-b.long, 0, b.back - w); const q = at(b.long, 0, b.back - w);
  const a = Math.atan2(q[1] - p[1], q[0] - p[0]);
  const n = Math.hypot(q[0] - p[0], q[1] - p[1]) / 2;
  shade.moveTo((p[0] + q[0]) / 2 + (n + w * k) * Math.cos(a), (p[1] + q[1]) / 2 + (n + w * k) * Math.sin(a)); shade.ellipse((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, n + w * k, w * 0.85 * k, a, 0, TAU);
  const h = at(b.long + mid(b.neck[0], b.graze[0], graze) + 1, 0, Math.max(1, b.back - w * 0.7 + mid(b.neck[1], b.graze[1], graze)));
  const e = at(b.long, 0, b.back - w * 0.8);
  const nw = b.neckW * (h[0] < e[0] ? -0.55 : 0.55) * k;
  shade.moveTo(e[0], e[1] - nw); shade.lineTo(h[0], h[1] - nw * 0.6); shade.lineTo(h[0], h[1] + nw * 0.6); shade.lineTo(e[0], e[1] + nw); shade.closePath();
  shade.moveTo(h[0] + b.head * 0.6 * k, h[1]); shade.ellipse(h[0], h[1], b.head * 0.6 * k, b.muzzle * 1.7 * k, 0.4, 0, TAU);
  // The dark close under the belly.
  shade.moveTo(x + (Math.abs(dx) * b.long + w) * k, y); shade.ellipse(x, y, (Math.abs(dx) * b.long + w * 0.9) * k, (Math.abs(dy) * b.long * 0.7 + w * 0.5) * k, 0, 0, TAU);
  shade.fill();
}

/** A pack pony on the road, or waiting. */
export function pony(g: Ctx | null, shade: Ctx | null, o: Pony): void {
  const n = Math.hypot(o.dx, o.dy);
  const pace = o.pace ?? (n ? 1 : 0);
  const k = o.k ?? 1;
  const dx = n ? o.dx / n : hash(o.id, 1) < 0.5 ? -0.95 : 0.95;
  const dy = n ? o.dy / n : 0.31;
  const b = { ...HORSE, coat: BAY[((o.id % 5) + 5) % 5] };
  if (o.id % 5 === 3) b.mane = '#55504a';
  const phase = o.walk / (b.stride * k) + hash(o.id, 2);
  const s = Math.sin(o.t * 0.6 + o.id) * (1 - pace);
  if (shade) castBeast(shade, o.x, o.y, dx, dy, b, k, 0);
  if (!g) return;
  g.save();
  g.translate(o.x, o.y); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
  beast(g, b, { dx, dy, phase, pace, graze: 0.12 + 0.1 * s, nod: Math.sin(phase * TAU * 2 + 0.8) * 0.55 * pace + s * 0.5, tail: o.t * 2.1 + o.id, t: o.t, stretch: o.stretch, pack: [o.loads[0] ?? null, o.loads[1] ?? null], look: s * 0.3, near: o.near });
  g.restore();
  if (o.hand && o.near) {
    // The halter rope, slack between them.
    const m: P2 = [o.x + dx * (b.long + b.neck[0] + 3.4) * k, o.y + (dy * (b.long + b.neck[0] + 3.4) * 0.6 - b.back + 0.4) * k];
    if (Math.hypot(o.hand[0] - m[0], o.hand[1] - m[1]) < 26) { g.beginPath(); g.moveTo(...m); g.quadraticCurveTo((m[0] + o.hand[0]) / 2, Math.max(m[1], o.hand[1]) + 3.4, ...o.hand); g.strokeStyle = '#8f7547'; g.lineWidth = 0.6; g.stroke(); }
  }
}

/** The plough and its yoke of oxen, ahead of the man. Drawn in his own space; the shadow in the world's. */
function oxen(g: Ctx | null, shade: Ctx | null, o: Person, dx: number, dy: number, phase: number, k: number): void {
  const at = (f: number, r: number, z = 0): P2 => [f * dx - r * dy, (f * dy + r * dx) * 0.86 - z];
  const pair = ([[-4.8, 0], [4.8, 1]] as const).map(([r, i]) => ({ r, i, p: at(37 + i * 1.2, r) })).sort((a, b) => a.p[1] - b.p[1]);
  const build = (i: number): Build => ({ ...NEAT, coat: i ? '#8a6a48' : '#6b4630', long: 7.4 });
  if (shade) for (const q of pair) castBeast(shade, o.x + q.p[0] * k, o.y + q.p[1] * k, dx, dy, build(q.i), k, 0.15);
  if (!g) return;
  const plough = () => {
    // The furrow behind the share, then beam, stilts and mouldboard.
    seg(g, [at(9, 0), at(-9, 0)], 'rgba(46,32,20,.6)', 2.4); seg(g, [at(9, 1.7), at(-9, 1.7)], 'rgba(112,84,56,.6)', 1.5);
    seg(g, [at(11, 0, 1.4), at(26, 0, 6.4)], '#5f4730', 1.5); seg(g, [at(11, 0, 2), at(26, 0, 7)], '#94744c', 0.5);
    for (const r of [-2, 2]) seg(g, [at(5, r * 0.8, 9.6), at(11, 0, 1.4)], r * dx > 0 ? '#8a6a44' : '#5e4730', 1);
    const a = at(8, 0, 0.2); const b = at(14.5, 0, 0.2); const c = at(12, 0, 4.4);
    path(g, [a, b, c], '#4d3b29'); path(g, [at(12, 0, 0.1), at(15.6, 0, 0), at(12.6, 0, 1.8)], '#878d90');
    const q = frac(phase * 2.2);
    ball(g, ...at(8.6 - q * 3, 2.4 + q, 0.8 + Math.sin(q * 3) * 1.4), 1.3, 0.9, '#5d4630');
    seg(g, [at(26, 0, 6.6), at(45, 0, 12.6)], '#6a5136', 0.8);
  };
  const team = () => pair.forEach(q => {
    g.save(); g.translate(...q.p);
    beast(g, build(q.i), { dx, dy, phase: (phase * LADEN) / NEAT.stride + q.i * 0.37, pace: o.pace ?? 1, graze: 0.16, nod: Math.sin(((phase * LADEN) / NEAT.stride + q.i * 0.37) * TAU * 2) * 0.5, tail: o.t * 1.6 + q.i * 2, t: o.t, yoke: true });
    g.restore();
  });
  if (dy < 0) { team(); plough(); } else { plough(); team(); }
}

/** Where a grazing beast has wandered to: a few px at a time, a stand between, always about the same spot. */
function wander(o: Animal, slot: number, reach: number, go: number, turns = 1) {
  const q = o.t / slot + hash(o.id, 11);
  const n = Math.floor(q);
  const spot = (i: number): P2 => [(hash(o.id, i * 2 + 1) - 0.5) * 2 * reach, (hash(o.id, i * 2) - 0.5) * 1.1 * reach];
  const a = spot(n - 1); const b = spot(n); const c = spot(n + 1);
  const u = clamp((frac(q) - (1 - go)) / go);
  const way = (p: P2, r: P2): P2 => { const x = r[0] - p[0]; const y = (r[1] - p[1]) * 0.7 * turns; const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const d0 = way(a, b); const d1 = way(b, c);
  const e = ease((frac(q) - (1 - go) + 0.12) / 0.14);
  let dx = mid(d0[0], d1[0], e); let dy = mid(d0[1], d1[1], e) + Math.sin(e * Math.PI) * 0.4;
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  // Going at an even step, not sliding from rest.
  const s = u < 0.15 ? (u * u) / 0.3 : u > 0.85 ? 1 - ((1 - u) * (1 - u)) / 0.3 : u;
  const f = clamp(u < 0.15 ? s : u > 0.85 ? s : 0.075 + ((u - 0.15) / 0.7) * 0.85);
  const far = Math.hypot(c[0] - b[0], c[1] - b[1]);
  return { x: mid(b[0], c[0], f), y: mid(b[1], c[1], f), dx: o.flip ? -dx : dx, dy, pace: ease(Math.min(u, 1 - u) * 7), dist: f * far, n, part: frac(q) };
}

/** A beast or bird about the place, keeping within a few px of where it is put. Its shadow and itself may be drawn in two calls, the other left out. */
export function animal(g: Ctx | null, shade: Ctx | null, kind: Beast, o: Animal): void {
  const r = (n: number) => hash(o.id, n + 100);
  const flip = o.flip ? -1 : 1;
  const k0 = o.k ?? 1;
  if (g) { g.save(); g.lineCap = g.lineJoin = 'round'; }
  if (kind === 'hen' || kind === 'heron') { (kind === 'hen' ? hen : heron)(g, shade, o, flip, k0); g?.restore(); return; }
  if (kind === 'goose' || kind === 'cat') { (kind === 'goose' ? goose : cat)(g, shade, o, flip, k0); g?.restore(); return; }
  const sheep = kind === 'sheep';
  const lamb = sheep && o.season === 0 && r(1) < 0.35;
  const b: Build = sheep ? { ...EWE, coat: o.season === 1 && r(2) < 0.5 ? '#c9c2b0' : FLEECE[Math.floor(r(3) * 4)], legs: r(4) < 0.55 ? '#39332d' : '#8c8271', smit: r(9) < 0.75 ? (r(10) < 0.5 ? 'rgba(168,58,42,.75)' : 'rgba(58,84,128,.75)') : undefined }
    : kind === 'dog' ? { ...HOUND, coat: ['#b09468', '#3b3631', '#9a8a74'][Math.floor(r(3) * 3)], collar: '#8c4a3c' }
      : kind === 'pig' ? { ...HOG, coat: ['#a5806a', '#8d6a55', '#b18d78'][Math.floor(r(3) * 3)] }
      : kind === 'pony' ? { ...HORSE, coat: BAY[Math.floor(r(3) * 5)] }
        : { ...NEAT, coat: kind === 'ox' ? ['#7d5c3e', '#6b4630'][Math.floor(r(3) * 2)] : COWS[Math.floor(r(3) * 4)], patch: kind === 'cow' && r(5) < 0.4 ? '#b9ac94' : undefined, horns: kind === 'ox' || r(6) < 0.7, udder: kind === 'cow' };
  if (kind === 'cow') { b.back = 11.6; b.long = 6.6; b.chest = 3.5; b.rump = 3.4; }
  if (sheep && o.season < 2 && !lamb) { b.rump *= o.season ? 0.9 : 1; b.chest *= o.season ? 0.9 : 1; }
  const k = k0 * (lamb ? 0.6 : 0.95 + r(7) * 0.1);
  const pig = kind === 'pig';
  const w = o.go ? { x: 0, y: 0, dx: o.go.dx, dy: o.go.dy, pace: o.go.pace, dist: o.go.walk, n: 0, part: 0.3 } : wander(o, kind === 'dog' ? 6 : pig ? 8 : sheep ? 9 : 15, (kind === 'dog' ? 14 : sheep ? 6 : 8) * (o.roam ?? 1), kind === 'dog' ? 0.22 : sheep ? 0.24 : 0.3);
  // The head comes up to look round before each move, and now and then between.
  const lift = Math.max(ease((w.part - 0.62) * 9), 1 - ease((w.part - 0.08) * 9), hash(w.n, o.id) < 0.4 ? ease((w.part - 0.3) * 14) * ease((0.45 - w.part) * 14) : 0);
  const graze = kind === 'dog' ? ease(Math.sin(o.t * 0.4 + o.id)) * 0.6 * (1 - w.pace) : o.go ? 0 : pig ? 1 - lift * 0.35 : 1 - lift;
  const x = o.x + w.x * k; const y = o.y + w.y * k;
  if (shade) castBeast(shade, x, y, w.dx, w.dy, b, k, graze);
  if (!g) return;
  g.translate(x, y); g.scale(k, k);
  beast(g, b, { dx: w.dx, dy: w.dy, phase: w.dist / b.stride + r(8), pace: w.pace, graze, nod: graze > 0.6 ? Math.sin(o.t * 5 + o.id) * 0.22 : Math.sin(o.t * 0.9 + o.id) * 0.15, tail: kind === 'dog' ? o.t * 9 : o.t * 1.4 + Math.sin(o.t * 0.5 + o.id) * 3, t: o.t, look: Math.sin(o.t * 0.7 + o.id * 2) * 0.5 * lift, stretch: o.go?.run ? 1.9 : 1, near: o.near });
  g.restore();
}

function hen(g: Ctx | null, shade: Ctx | null, o: Animal, flip: number, k: number): void {
  const w = wander(o, 3.4, 6, 0.3, 0.6);
  const s = w.dx < 0 ? -1 : 1;
  const x = o.x + w.x; const y = o.y + w.y;
  if (shade) { shade.fillStyle = SHADE; shade.beginPath(); shade.ellipse(x + 1.6 * k, y + 0.4, 2.8 * k, 1.1 * k, 0.2, 0, TAU); shade.fill(); }
  if (!g) return;
  // Three quick pecks and a look about.
  const q = frac(o.t / 2.3 + hash(o.id, 3));
  const peck = w.pace > 0.1 ? 0 : q < 0.5 ? Math.max(0, Math.sin(q * TAU * 3)) ** 0.6 : 0;
  const c = ['#8a5a34', '#5b4a3c', '#b7a88a', '#6e3f28'][Math.floor(hash(o.id, 5) * 4)];
  const p = w.dist * 1.7;
  // The head stays where it is while the body comes up under it, then darts forward.
  const jerk = (frac(p / 3) < 0.3 ? frac(p / 3) / 0.3 : 1 - (frac(p / 3) - 0.3) / 0.7) * w.pace;
  g.translate(x, y); g.scale(s * k, k); void flip;
  seg(g, [[-0.3, -1.6], [-0.3 + Math.sin(p) * w.pace, 0]], '#a07a3a', 0.45); seg(g, [[0.4, -1.6], [0.4 - Math.sin(p) * w.pace, 0]], '#c39a4c', 0.45);
  path(g, [[-1.2, -3.4], [-3.3, -4.8 + peck * -0.5], [-3, -3.4], [-1.4, -2]], L(c, 0.6));
  ball(g, 0, -2.7, 2, 1.45, c);
  const hx = 1.9 + jerk * 0.8 + peck * 0.7; const hy = mid(-5, -0.8, peck);
  if (o.near) { g.beginPath(); g.moveTo(1, -3.4); g.quadraticCurveTo(-0.6, -1.4, -1.9, -3); g.strokeStyle = L(c, 0.6); g.lineWidth = 0.4; g.stroke(); for (const i of [-1.1, -0.4, 0.3]) seg(g, [[i, -3.2], [i - 0.6, -2.4]], L(c, 1.35), 0.22); for (const i of [0, 0.5, 1]) seg(g, [[-1.6 - i * 0.4, -3.6 - i * 0.2], [-3.2, -4.9 + i * 0.6]], L(c, 0.42), 0.3); }
  seg(g, [[1, -3.1], [hx, hy]], L(c, 0.95), 1.3); oval(g, hx, hy, 0.75, 0.7, L(c, 1.05));
  oval(g, hx - 0.1, hy - 0.75, 0.5, 0.35, '#a83a2c'); seg(g, [[hx + 0.6, hy + 0.05], [hx + 1.3, hy + 0.25]], '#c9a04e', 0.5);
  if (o.near) { oval(g, hx + 0.2, hy - 0.1, 0.15, 0.15, '#1a120c'); oval(g, hx + 0.5, hy + 0.65, 0.22, 0.34, '#a83a2c'); }
}
/** Geese go about together, necks up, and graze in turns. */
function goose(g: Ctx | null, shade: Ctx | null, o: Animal, flip: number, k: number): void {
  void flip;
  const w = wander(o, 5, 8, 0.45, 0.6);
  const s = w.dx < 0 ? -1 : 1;
  const x = o.x + w.x; const y = o.y + w.y;
  if (shade) { shade.fillStyle = SHADE; shade.beginPath(); shade.ellipse(x + 2.6 * k, y + 0.6, 4 * k, 1.4 * k, 0.22, 0, TAU); shade.fill(); }
  if (!g) return;
  const q = Math.sin(o.t * 0.5 + o.id * 1.9);
  const eat = w.pace > 0.1 ? 0 : ease(q * 3 - 0.4);
  const c = hash(o.id, 6) < 0.55 ? '#d5d0c2' : '#8e8878';
  const p = w.dist * 1.1;
  const roll = Math.sin(p) * 0.35 * w.pace;
  g.translate(x, y); g.scale(s * k, k);
  for (const i of [-1, 1]) seg(g, [[i * 0.5, -1.8], [i * 0.5 + Math.sin(p) * i * w.pace * 1.1, 0], [i * 0.5 + 0.8 + Math.sin(p) * i * w.pace * 1.1, 0]], '#c07a34', 0.42);
  path(g, [[-2, -3.8], [-4.4, -4.6], [-4.1, -3.4], [-2, -2.4]], L(c, 0.75));
  ball(g, 0, -3.4 + roll * 0.4, 3, 1.75, c, -0.12);
  g.beginPath(); g.moveTo(1.4, -4.6); g.quadraticCurveTo(-1, -2.4, -3.3, -4); g.strokeStyle = L(c, 0.66); g.lineWidth = 0.4; g.stroke();
  const h: P2 = [mid(3.4, 5.2, eat) + w.pace * 0.4, mid(-9.2 + q * 0.3, -0.9 + Math.sin(o.t * 7) * 0.25, eat)];
  g.beginPath(); g.moveTo(2, -4); g.bezierCurveTo(3.6, mid(-5, -4.6, eat), mid(2, 4.6, eat), mid(-7, -4, eat), h[0], h[1]); g.strokeStyle = L(c, 0.95); g.lineWidth = 1.15; g.stroke();
  oval(g, h[0] + 0.2, h[1], 0.95, 0.72, L(c, 1.05)); path(g, [[h[0] + 0.8, h[1] - 0.45], [h[0] + 2.2, h[1] + 0.2 + eat * 0.5], [h[0] + 0.8, h[1] + 0.45]], '#cf8436');
  if (o.near) { oval(g, h[0] + 0.45, h[1] - 0.15, 0.15, 0.15, '#17110d'); for (const i of [-1.8, -0.8, 0.2]) seg(g, [[i, -3.9], [i - 1, -3.3]], L(c, 0.72), 0.22); }
}
/** A cat sits where the sun is, washes a paw, and lets its tail go. */
function cat(g: Ctx | null, shade: Ctx | null, o: Animal, flip: number, k: number): void {
  if (shade) { shade.fillStyle = SHADE; shade.beginPath(); shade.ellipse(o.x + 1.6 * k, o.y + 0.4, 2.2 * k, 0.8 * k, 0.2, 0, TAU); shade.fill(); }
  if (!g) return;
  const c = ['#8a7a64', '#4a4540', '#b5834c', '#d2c8b2'][Math.floor(hash(o.id, 5) * 4)];
  const q = frac(o.t / 11 + hash(o.id, 6));
  const lick = q > 0.55 && q < 0.85 ? 0.5 + 0.5 * Math.sin(o.t * 6) : 0;
  const tail = Math.sin(o.t * 0.9 + o.id) * 0.8;
  g.translate(o.x, o.y); g.scale(flip * k, k);
  g.beginPath(); g.moveTo(-1.3, -0.5); g.quadraticCurveTo(-3, 0.5, -3.3, -0.6 + tail); g.strokeStyle = L(c, 0.8); g.lineWidth = 0.6; g.stroke();
  ball(g, -0.4, -1.5, 1.35, 1.6, c); seg(g, [[0.6, -2], [0.8, -0.1]], L(c, 0.95), 0.6);
  if (lick) seg(g, [[0.6, -2.2], [1.5, -2.9 - lick * 0.4]], L(c, 1), 0.5);
  const h: P2 = [0.7, -3.7 + lick * 0.35];
  path(g, [[h[0] - 0.8, h[1] - 0.4], [h[0] - 0.7, h[1] - 1.6], [h[0] - 0.05, h[1] - 0.8], [h[0] + 0.5, h[1] - 1.6], [h[0] + 0.7, h[1] - 0.4]], L(c, 0.8));
  ball(g, h[0], h[1], 0.98, 0.85, c);
  if (o.near) { for (const i of [-0.05, 0.5]) oval(g, h[0] + i, h[1] - 0.05, 0.14, 0.17, '#2a3320'); if (hash(o.id, 5) < 0.6) for (const i of [-1.2, -0.7, -0.2]) seg(g, [[i, -2.8], [i - 0.25, -1.4]], L(c, 0.6), 0.25); }
}
function heron(g: Ctx | null, shade: Ctx | null, o: Animal, flip: number, k: number): void {
  // Still for a long while, leaning; then a strike, too quick to follow.
  const q = frac(o.t / 14 + hash(o.id, 2));
  const [reach, down] = key(q, [[0, 0, 0, 0], [0.5, 0, 0.2, 0.1], [0.78, 0, 0.5, 0.35], [0.8, 1, 1, 1.15], [0.83, 0, 0.9, 1], [0.88, 0, 0.2, 0], [1, 0, 0, 0]]);
  const s = flip * (hash(o.id, 9) < 0.5 ? -1 : 1);
  if (shade) { shade.fillStyle = SHADE; shade.beginPath(); shade.ellipse(o.x + 5 * k, o.y + 1.6 * k, 5 * k, 1.3 * k, 0.3, 0, TAU); shade.fill(); }
  if (!g) return;
  g.translate(o.x, o.y); g.scale(s * k, k);
  seg(g, [[-0.4, -5.4], [-0.6, 0]], '#7c7250', 0.45); seg(g, [[0.5, -5.4], [0.6, -2.8], [0.3, 0]], '#94895f', 0.45);
  path(g, [[2.4, -7.6], [-0.4, -7.9], [-4.6, -4.6], [-1.6, -4.7], [1.8, -5.2]], '#59646b'); path(g, [[2.2, -7.4], [-0.4, -7.7], [-3.6, -5.2], [0.4, -6]], '#8f9ba1');
  seg(g, [[-1.6, -5], [-4.8, -4.4]], '#343c42', 0.8);
  const hx = mid(2.8, 7, reach) - Math.sin(o.t * 0.5 + o.id) * 0.15; const hy = mid(-12.4, -1.6, Math.min(1, down));
  g.beginPath(); g.moveTo(2, -6.8); g.bezierCurveTo(4.6, -8 + down * 2, 0.8 + reach * 3, mid(-10.6, -7, down), hx, hy); g.strokeStyle = '#b9c0bf'; g.lineWidth = 0.95; g.stroke();
  oval(g, hx, hy, 0.85, 0.65, '#c7cdca'); seg(g, [[hx - 0.2, hy - 0.4], [hx - 2, hy - 0.1]], '#23292e', 0.5);
  const a = mid(0.12, 1.1, Math.min(1, down)); seg(g, [[hx + 0.6, hy], [hx + 0.6 + Math.cos(a) * 2.6, hy + Math.sin(a) * 2.6]], '#b98f42', 0.55);
}

/**
 * Birds going over, high up, with their shadows on the ground below. They fly through the world, not the view, so they
 * are passed by when the view moves. (l, t, r, b) is what is in view.
 */
export function drawFlock(g: Ctx | null, shade: Ctx | null, l: number, t: number, r: number, b: number, time: number, season: Season): void {
  const ROW = 760;
  const LOOP = 3400;
  const HIGH = 105;
  if (shade) shade.fillStyle = SHADE;
  if (g) g.lineCap = g.lineJoin = 'round';
  for (let row = Math.floor((t - 300) / ROW); row <= Math.floor((b + 300) / ROW); row++) {
    const way = hash(row, 1) < 0.5 ? -1 : 1;
    const speed = 34 + hash(row, 2) * 14;
    const geese = season === 2 || (season === 3 && hash(row, 3) < 0.4);
    const far = way * speed * time + hash(row, 4) * LOOP;
    for (let lap = Math.floor((l - far - 260) / LOOP); lap <= Math.floor((r - far + 260) / LOOP); lap++) {
      const cx = far + lap * LOOP;
      const cy = row * ROW + ROW * (0.25 + 0.5 * hash(row, lap * 7 + 5)) + Math.sin(cx * 0.0021 + row) * 70;
      const n = geese ? 11 : 6 + Math.floor(hash(row, lap + 6) * 8);
      for (let i = 0; i < n; i++) {
        const j = i ? Math.ceil(i / 2) * (i % 2 ? 1 : -1) : 0;
        const own = time * 0.5 + hash(i, row) * 20;
        const px = cx - way * (geese ? Math.abs(j) * 11 : hash(i, 21) * 90) + Math.sin(own) * (geese ? 1.5 : 8);
        const py = cy + (geese ? j * 8 : (hash(i, 22) - 0.5) * 60) + Math.cos(own * 0.8) * (geese ? 1.5 : 7);
        if (px < l - 170 || px > r + 30 || py < t - 60 || py > b + HIGH + 30) continue;
        // A run of beats, then a glide with the wings held a little up.
        const beat = own * (geese ? 5 : 9);
        const glide = geese ? 0 : ease(Math.sin(own * 0.9 + i) * 3);
        const flap = mid(Math.sin(beat), 0.25, glide);
        const s = geese ? 1.25 : 0.95;
        const x = px; const y = py - HIGH * K;
        const c = geese ? '#6b6457' : '#26262a';
        const hi = geese ? '#978e7c' : '#4a4b52';
        const span = 5.2 * s * (0.78 + 0.22 * Math.abs(Math.cos(beat) * (1 - glide) + glide));
        if (shade) { const gx = px + HIGH * SHADOW[0]; const gy = py + HIGH * SHADOW[1]; shade.beginPath(); shade.moveTo(gx + 2.4 * s, gy); shade.lineTo(gx - way * 1.2 * s, gy - span * 0.75); shade.lineTo(gx - 2.4 * s, gy); shade.lineTo(gx - way * 1.2 * s, gy + span * 0.75); shade.fill(); }
        if (!g) continue;
        // The wing on the far side, the body, the near wing.
        const wing = (side: number, col: string) => {
          const lift = flap * 2.6 * s;
          path(g, [[x + way * 1.1 * s, y], [x + way * 0.6 * s, y + side * span * 0.36 - lift * 0.9], [x - way * 1.5 * s, y + side * span * 0.8 - lift * 1.3], [x - way * 1.5 * s, y + side * span * 0.3 - lift * 0.4], [x - way * 1.2 * s, y]], col);
        };
        wing(-1, c);
        seg(g, [[x - way * 2.6 * s, y + 0.1], [x + way * (geese ? 3.6 : 2) * s, y - 0.2]], c, 1.25 * s);
        wing(1, hi);
      }
    }
  }
}
