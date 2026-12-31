/**
 * Companies as bodies (battle.ts has the rules they fight by): how much ground one covers, how far off another is and on
 * which side, and the way round water. Everything here is worked out from a place and a front; nothing is kept in the state.
 */
import { FIELDS, SQUARE, groundAt, type FieldPlan, type Ground } from './fields';
import type { Company, FieldArm, FieldId } from './types';

/** Sixteenths of a turn as a way across and a way down, in 1,024ths. 0 to the right, 4 down. */
const X = [1024, 946, 724, 392, 0, -392, -724, -946, -1024, -946, -724, -392, 0, 392, 724, 946];
export const DX: readonly number[] = X;
export const DY: readonly number[] = X.map((_, i) => X[(i + 12) % 16]);
/** Ground a man takes in the rank, and from the rank behind, in tenths of a pace. */
export const FILE: Record<FieldArm, number> = { bill: 20, bow: 22, arms: 20, horse: 28, gun: 40, pike: 18 };
export const RANK: Record<FieldArm, number> = { bill: 20, bow: 26, arms: 20, horse: 40, gun: 30, pike: 20 };
/** Ranks a company stands in when nothing makes it do otherwise. */
export const RANKS: Record<FieldArm, number> = { bill: 3, bow: 2, arms: 3, horse: 3, gun: 2, pike: 4 };
export const NARROW = 4;
/** A big company stands a rank deeper, or its line is a wall and not a company. */
export const filesFor = (arm: FieldArm, men: number): number => Math.max(Math.min(men, 4), Math.ceil(men / (RANKS[arm] + (men > 36 ? 1 : 0))));
export const ranksOf = (c: Company): number => Math.max(1, Math.ceil(c.men / c.files));

/** A company as an oblong: its middle, the way it faces, and half its breadth and depth. */
export interface Body { x: number; y: number; fx: number; fy: number; w: number; d: number }
export function bodyAt(c: Company, x = c.x, y = c.y): Body {
  const fx = DX[c.face] / 1024;
  const fy = DY[c.face] / 1024;
  const d = (ranksOf(c) * RANK[c.arm]) / 2;
  return { x: x - fx * d, y: y - fy * d, fx, fy, w: (c.files * FILE[c.arm]) / 2, d };
}
/** How far apart two stand, edge to edge. Below nought, they overlap. */
export function gap(a: Body, b: Body): number {
  const x = b.x - a.x;
  const y = b.y - a.y;
  const far = Math.max(Math.abs(x), Math.abs(y)) - a.w - a.d - b.w - b.d;
  if (far > 1500) return far;
  const ff = Math.abs(a.fx * b.fx + a.fy * b.fy);
  const fs = Math.abs(a.fx * b.fy - a.fy * b.fx);
  return Math.max(
    Math.abs(x * a.fx + y * a.fy) - a.d - b.d * ff - b.w * fs,
    Math.abs(x * a.fy - y * a.fx) - a.w - b.w * ff - b.d * fs,
    Math.abs(x * b.fx + y * b.fy) - b.d - a.d * ff - a.w * fs,
    Math.abs(x * b.fy - y * b.fx) - b.w - a.w * ff - a.d * fs,
  );
}
/** Which side of `b` the other one is on. */
export function sideOn(b: Body, a: Body): 'front' | 'flank' | 'rear' {
  const x = a.x - b.x;
  const y = a.y - b.y;
  const ff = Math.abs(a.fx * b.fx + a.fy * b.fy);
  const fs = Math.abs(a.fx * b.fy - a.fy * b.fx);
  const ahead = x * b.fx + y * b.fy;
  const along = Math.abs(ahead) - b.d - a.d * ff - a.w * fs;
  const beside = Math.abs(x * b.fy - y * b.fx) - b.w - a.w * ff - a.d * fs;
  return beside > along + 10 ? 'flank' : ahead >= 0 ? 'front' : 'rear';
}
/** The sixteenth nearest to a way. What it was already is kept unless another is clearly nearer, so that nobody dithers. */
export function faceTo(x: number, y: number, was: number): number {
  let best = was;
  const far = Math.sqrt(x * x + y * y) || 1;
  let most = (x * DX[was] + y * DY[was]) / far + 24;
  for (let i = 0; i < 16; i++) {
    const n = (x * DX[i] + y * DY[i]) / far;
    if (n > most) { most = n; best = i; }
  }
  return best;
}
/** Sixteenths from one front to another, -8 to 8, the short way round. */
export const turnBy = (from: number, to: number): number => ((to - from + 24) % 16) - 8;
export const farFrom = (ax: number, ay: number, bx: number, by: number): number => Math.floor(Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by)));

/** Hundredths of a full pace that each ground lets a company go at. */
export const GOING: Record<Ground, number> = { open: 100, marsh: 42, wood: 62, hedge: 45, ford: 55, water: 0, sand: 90 };
export const inField = (p: FieldPlan, x: number, y: number): boolean => x >= 0 && y >= 0 && x < p.w * SQUARE && y < p.h * SQUARE;
export const dry = (p: FieldPlan, x: number, y: number): boolean => inField(p, x, y) && groundAt(p, x, y) !== 'water';
/** No deep water on the straight way. */
export function straight(p: FieldPlan, ax: number, ay: number, bx: number, by: number): boolean {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / 40));
  for (let i = 1; i <= n; i++) if (groundAt(p, ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n) === 'water') return false;
  return true;
}
/** The same, with room for the men on either hand. */
function roomy(p: FieldPlan, ax: number, ay: number, bx: number, by: number): boolean {
  const x = bx - ax;
  const y = by - ay;
  const far = Math.sqrt(x * x + y * y) || 1;
  const ox = (-y * 40) / far;
  const oy = (x * 40) / far;
  return straight(p, ax, ay, bx, by) && straight(p, ax + ox, ay + oy, bx + ox, by + oy) && straight(p, ax - ox, ay - oy, bx - ox, by - oy);
}
const COST: Record<Ground, number> = { open: 2, marsh: 5, wood: 3, hedge: 4, ford: 3, water: 0, sand: 2 };
/** Costs to a square from everywhere, by field and square. Worked out again when wanted: a memory, not a part of the game. */
const ways = new Map<string, Uint16Array>();
function waysTo(p: FieldPlan, to: number): Uint16Array {
  const key = `${p.id} ${to}`;
  const had = ways.get(key);
  if (had) return had;
  const cost = new Uint16Array(p.w * p.h).fill(65535);
  const at: Uint8Array = STEEP(p);
  cost[to] = 0;
  const ring: number[][] = [[to]];
  for (let c = 0; c < ring.length; c++) {
    for (const n of ring[c] ?? []) {
      if (cost[n] !== c) continue;
      const x = n % p.w;
      for (let k = 0; k < 8; k++) {
        const nx = x + SX[k];
        if (nx < 0 || nx >= p.w) continue;
        const m = n + SX[k] + SY[k] * p.w;
        if (m < 0 || m >= at.length || !at[m] || (k > 3 && (!at[n + SX[k]] || !at[n + SY[k] * p.w]))) continue;
        const t = c + at[m] * (k > 3 ? 3 : 2);
        if (t < cost[m]) { cost[m] = t; (ring[t] ??= []).push(m); }
      }
    }
  }
  if (ways.size >= 96) ways.clear();
  ways.set(key, cost);
  return cost;
}
const SX = [1, -1, 0, 0, 1, 1, -1, -1];
const SY = [0, 0, 1, -1, 1, -1, 1, -1];
const steeps = new Map<FieldId, Uint8Array>();
function STEEP(p: FieldPlan): Uint8Array {
  let a = steeps.get(p.id);
  if (!a) steeps.set(p.id, (a = Uint8Array.from({ length: p.w * p.h }, (_, i) => COST[groundAt(p, (i % p.w) * SQUARE, Math.floor(i / p.w) * SQUARE)])));
  return a;
}
/** Where to make for next on the way to a place: the place itself where nothing deep lies between, and otherwise as far along the way round as can be seen. Null when there is no way. */
export function next(p: FieldPlan, x: number, y: number, tx: number, ty: number): [number, number] | null {
  if (!p.wet || roomy(p, x, y, tx, ty)) return [tx, ty];
  const to = Math.floor(ty / SQUARE) * p.w + Math.floor(tx / SQUARE);
  const cost = waysTo(p, to);
  let n = Math.floor(y / SQUARE) * p.w + Math.floor(x / SQUARE);
  if (cost[n] === 65535) return null;
  let best: [number, number] | null = null;
  for (let i = 0; i < 24 && n !== to; i++) {
    let m = n;
    for (let k = 0; k < 8; k++) {
      const nx = (n % p.w) + SX[k];
      const q = n + SX[k] + SY[k] * p.w;
      if (nx < 0 || nx >= p.w || q < 0 || q >= cost.length) continue;
      if (k > 3 && (cost[n + SX[k]] === 65535 || cost[n + SY[k] * p.w] === 65535)) continue;
      if (cost[q] < cost[m]) m = q;
    }
    if (m === n) break;
    n = m;
    const cx = (n % p.w) * SQUARE + SQUARE / 2;
    const cy = Math.floor(n / p.w) * SQUARE + SQUARE / 2;
    if (best && !roomy(p, x, y, cx, cy)) break;
    best = [cx, cy];
  }
  return best ?? [tx, ty];
}
export const planOf = (id: FieldId): FieldPlan => FIELDS[id];
