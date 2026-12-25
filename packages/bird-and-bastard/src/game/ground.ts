/**
 * The ground as seen: node heights and grounds smoothed into fields that can be read at any pixel, and the
 * light on them. Shared by the screen (where does a house stand?) and by the painting worker, so what is
 * drawn and what stands on it always agree. Rendering only: the rules never read this.
 */
import type { DaleMap } from '../sim/maps';

export const TX = 34;
export const TY = 20;
/** Pixels for one unit of height. */
export const HZ = 5;
/** Room above the first row for the fells to rise into, and the sky. */
export const TOP = 250;
const CELL = 8;

export class Ground {
  readonly w: number;
  readonly h: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly height: Float32Array;
  readonly shade: Float32Array;
  readonly water: Float32Array;
  readonly moss: Float32Array;
  readonly beck: Float32Array;
  readonly crag: Float32Array;

  constructor(readonly map: DaleMap) {
    this.w = Math.ceil((map.w + 0.5) * TX);
    this.h = TOP + map.h * TY - 100; // the last rows run out under the frame
    this.cols = Math.ceil(this.w / CELL) + 2;
    this.rows = Math.ceil((map.h * TY) / CELL) + 2;
    const field = (value: (n: number) => number, blur: number): Float32Array => {
      let f = new Float32Array(this.cols * this.rows);
      for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) f[j * this.cols + i] = this.lattice(value, i * CELL, j * CELL);
      for (let b = 0; b < blur; b++) {
        const g = new Float32Array(f.length);
        for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) {
          const at = (p: number, q: number) => f[Math.max(0, Math.min(this.rows - 1, j + q)) * this.cols + Math.max(0, Math.min(this.cols - 1, i + p))];
          g[j * this.cols + i] = (at(0, 0) * 2 + at(1, 0) + at(-1, 0) + at(0, 1) + at(0, -1)) / 6;
        }
        f = g;
      }
      return f;
    };
    this.height = field(n => map.height[n] * HZ, 3);
    this.water = field(n => (map.ground[n] === 'w' ? 1 : 0), 1);
    this.moss = field(n => (map.ground[n] === 's' ? 1 : 0), 2);
    this.beck = field(n => (map.beck[n] || map.ground[n] === 'w' ? 1 : 0), 0);
    this.crag = field(n => (map.ground[n] === 'c' ? 1 : 0), 2);
    // Light from the left: slopes toward it are lit, hills throw a shadow to the right, hollows are dim.
    this.shade = new Float32Array(this.height.length);
    for (let j = 0; j < this.rows; j++) {
      let top = -99;
      for (let i = 0; i < this.cols; i++) {
        const q = (a: number, b: number) => this.height[Math.max(0, Math.min(this.rows - 1, j + b)) * this.cols + Math.max(0, Math.min(this.cols - 1, i + a))];
        const h = q(0, 0);
        top = Math.max(top - CELL * 0.45, h);
        const cast = Math.max(0, Math.min(1, (top - h) / 20));
        const dx = (q(1, 0) - q(-1, 0)) / (2 * CELL);
        const dy = (q(0, 1) - q(0, -1)) / (2 * CELL);
        const hollow = (q(4, 0) + q(-4, 0) + q(0, 3) + q(0, -3)) / 4 - h;
        this.shade[j * this.cols + i] = dx * 0.75 - dy * 0.14 - cast * 0.26 - Math.max(-0.12, Math.min(0.2, hollow * 0.012));
      }
    }
  }

  /** A node value at a ground pixel, between the four nodes round it. */
  private lattice(value: (n: number) => number, x: number, y: number): number {
    const { w, h } = this.map;
    const row = Math.max(0, Math.min(h - 1.001, y / TY - 0.5));
    const j = Math.floor(row);
    const v = row - j;
    const at = (r: number) => {
      const c = Math.max(0, Math.min(w - 1.001, x / TX - 0.5 - (r & 1) / 2));
      const i = Math.floor(c);
      const u = c - i;
      return value(r * w + i) * (1 - u) + value(r * w + i + 1) * u;
    };
    return at(j) * (1 - v) + at(j + 1) * v;
  }

  read(f: Float32Array, x: number, y: number): number {
    const a = Math.max(0, Math.min(this.cols - 1.001, x / CELL));
    const b = Math.max(0, Math.min(this.rows - 1.001, y / CELL));
    const i = a | 0;
    const j = b | 0;
    const u = a - i;
    const v = b - j;
    const k = j * this.cols + i;
    return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + this.cols] * (1 - u) + f[k + this.cols + 1] * u) * v;
  }

  heightAt(x: number, y: number): number {
    return this.read(this.height, x, y);
  }

  /** Where a node is on the ground, before height. */
  flat(node: number): [number, number] {
    const y = Math.floor(node / this.map.w);
    return [(node - y * this.map.w + (y & 1) / 2 + 0.5) * TX, (y + 0.5) * TY];
  }

  /** Where a node is on the picture: x, y, and its depth for sorting. */
  at(node: number): [number, number, number] {
    const [x, y] = this.flat(node);
    return [x, TOP + y - this.heightAt(x, y), y];
  }

  /** Part of the way from one node to the next. */
  between(a: number, b: number, t: number): [number, number, number] {
    const p = this.flat(a);
    const q = this.flat(b);
    const x = p[0] + (q[0] - p[0]) * t;
    const y = p[1] + (q[1] - p[1]) * t;
    return [x, TOP + y - this.heightAt(x, y), y];
  }
}
