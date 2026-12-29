/**
 * The ground as seen: node heights and grounds smoothed into fields that can be read at any pixel, and the
 * light on them. Shared by the screen (where does a house stand?) and by the painting worker, so what is
 * drawn and what stands on it always agree. Rendering only: the rules never read this.
 */
import { around } from '../sim/lattice';
import { mapFor, type DaleMap } from '../sim/maps';
import type { MapSize } from '../sim/types';
import { stream } from './kit';

export const TX = 64;
export const TY = 55;
/** Pixels for one unit of height. */
export const HZ = 8;
/** Room above the first row for the fells to rise into: the highest is 60 units, and the mist lies above that. */
export const TOP = 500;
const CELL = 16;

export const NOISE = (() => {
  const r = stream(77);
  const a = new Float32Array(65536);
  for (let i = 0; i < a.length; i++) a[i] = r();
  return a;
})();
/** Smooth value noise, 0 to 1, one cell to a unit. */
export function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  const p = (j & 255) << 8;
  const q = ((j + 1) & 255) << 8;
  const r = i & 255;
  const s = (i + 1) & 255;
  return (NOISE[p | r] * (1 - a) + NOISE[p | s] * a) * (1 - b) + (NOISE[q | r] * (1 - a) + NOISE[q | s] * a) * b;
}

/** A beck as it runs: where its middle is at every STRIDE pixels down the ground, from `y0`. */
export interface Beck { y0: number; y1: number; xs: Float32Array; /** How far across it ever goes. */ left: number; right: number; /** It runs up the picture, not down: from a fell on the near side of a dale. */ up: boolean }
export const STRIDE = 8;
/** A stone standing in the water. */
export interface Stone { x: number; y: number; r: number; seed: number }

export class Ground {
  readonly w: number;
  readonly h: number;
  private readonly cols: number;
  private readonly rows: number;
  private readonly height: Float32Array;
  /** How the real slope takes the light: above 0 lit, below 0 in shade. */
  readonly shade: Float32Array;
  /** Where a fell throws its shadow, 0 to 1. */
  readonly cast: Float32Array;
  readonly water: Float32Array;
  readonly moss: Float32Array;
  readonly crag: Float32Array;
  readonly ford: Float32Array;
  /** Where the woods stood at first: their flowers and their leaf mould outlast the trees. */
  readonly wood: Float32Array;
  /** Where the ground has a sea: its sands, its salt water, and how far out from land any water lies, 0 to 1. Null in a dale without one. */
  readonly sand: Float32Array | null = null;
  readonly salt: Float32Array | null = null;
  readonly deep: Float32Array | null = null;
  /** How much of the small swells of the turf the light is let find. Less on the ground of a battle, where the lie of the land has to be read at once. */
  swells = 1;
  /** How lately the tide has gone off its sand, 0 to 1: wet all over, ribbed deep, and the water standing in every hollow. */
  ebb = 0;
  /**
   * The ground of a battle, which must be read at a glance: fords are pale and broken, and found from far off; a hill's far
   * side is dark earth and never blue, which is water's colour; and what snow there is lies in patches.
   */
  battle = false;
  readonly becks: Beck[];
  readonly stones: Stone[];

  constructor(readonly map: DaleMap) {
    this.w = Math.ceil((map.w + 0.5) * TX);
    this.h = TOP + map.h * TY - 160; // the last rows run out under the frame
    this.cols = Math.ceil(this.w / CELL) + 2;
    this.rows = Math.ceil((map.h * TY) / CELL) + 2;
    this.height = this.field(map.height.map(v => v * HZ), 3);
    this.water = this.field(map.ground.map(v => (v === 'w' ? 1 : 0)), 3);
    this.moss = this.field(map.ground.map(v => (v === 's' ? 1 : 0)), 3);
    this.crag = this.field(map.ground.map(v => (v === 'c' ? 1 : 0)), 2);
    this.ford = this.field(map.ford.map(v => (v ? 1 : 0)), 2);
    this.wood = this.field(Array.from(map.trees, v => (v === '1' ? 1 : 0)), 3);
    if (map.salt) {
      this.sand = this.field(map.ground.map(v => (v === 'd' ? 1 : 0)), 2);
      this.salt = this.field(map.ground.map((v, n) => (map.salt![n] || (v === 'd' && around(map, n).some(k => map.salt![k])) ? 1 : 0)), 3);
      this.deep = this.field(soundings(map), 3);
    }

    // Light from the left and above: slopes toward it are lit, fells throw a shadow to the right, hollows are dim.
    const { cols, rows, height } = this;
    this.shade = new Float32Array(height.length);
    this.cast = new Float32Array(height.length);
    for (let j = 0; j < rows; j++) {
      let top = -99;
      const a = Math.max(0, j - 1) * cols;
      const b = Math.min(rows - 1, j + 1) * cols;
      const a3 = Math.max(0, j - 3) * cols;
      const b3 = Math.min(rows - 1, j + 3) * cols;
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const h = height[k];
        const l = i ? 1 : 0;
        const r = i < cols - 1 ? 1 : 0;
        top = Math.max(top - CELL * 0.62, h);
        this.cast[k] = Math.max(0, Math.min(1, (top - h) / 34));
        const dx = (height[k + r] - height[k - l]) / (2 * CELL);
        const dy = (height[b + i] - height[a + i]) / (2 * CELL);
        const hollow = (height[j * cols + Math.min(cols - 1, i + 4)] + height[j * cols + Math.max(0, i - 4)] + height[a3 + i] + height[b3 + i]) / 4 - h;
        this.shade[k] = dx * 1.15 + dy * 0.12 - Math.max(-0.14, Math.min(0.22, hollow * 0.014));
      }
    }
    this.becks = this.findBecks();
    this.stones = this.findStones();
  }

  /** Node values laid out every CELL pixels, and softened so no step of the lattice shows. */
  private field(value: ArrayLike<number>, blur: number): Float32Array {
    const { cols, rows } = this;
    const { w, h } = this.map;
    let f = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) {
      const row = Math.max(0, Math.min(h - 1.001, (j * CELL) / TY - 0.5));
      const r = Math.floor(row);
      const v = row - r;
      for (const [q, k] of [[r, 1 - v], [r + 1, v]]) {
        const from = -0.5 - (q & 1) / 2;
        for (let i = 0; i < cols; i++) {
          const c = Math.max(0, Math.min(w - 1.001, (i * CELL) / TX + from));
          const n = c | 0;
          const u = c - n;
          f[j * cols + i] += (value[q * w + n] * (1 - u) + value[q * w + n + 1] * u) * k;
        }
      }
    }
    let g = new Float32Array(f.length);
    for (let b = 0; b < blur; b++) {
      for (let j = 0; j < rows; j++) {
        const m = j * cols;
        const a = j ? m - cols : m;
        const z = j < rows - 1 ? m + cols : m;
        for (let i = 0; i < cols; i++) g[m + i] = (f[m + i] * 2 + f[m + (i ? i - 1 : 0)] + f[m + (i < cols - 1 ? i + 1 : i)] + f[a + i] + f[z + i]) / 6;
      }
      [f, g] = [g, f];
    }
    return f;
  }

  private findBecks(): Beck[] {
    const m = this.map;
    const chains: number[][] = [];
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      const n = y * m.w + x;
      if (!m.beck[n]) continue;
      const c = chains.find(k => { const e = k[k.length - 1]; return Math.floor(e / m.w) === y - 1 && Math.abs((e % m.w) - x) <= 1; });
      if (c) c.push(n); else chains.push([n]);
    }
    return chains.filter(c => c.length > 2).map((c, id) => {
      const pts = c.map(n => this.flat(n));
      const y0 = Math.max(0, pts[0][1] - TY * 0.5);
      const end = pts[pts.length - 1];
      const len = Math.ceil((end[1] + TY * 1.6 - y0) / STRIDE);
      let xs = new Float32Array(len);
      for (let i = 0; i < len; i++) {
        const r = Math.max(0, Math.min(pts.length - 1.001, (y0 + i * STRIDE - pts[0][1]) / TY));
        const k = r | 0;
        xs[i] = pts.length > 1 ? pts[k][0] + (pts[k + 1][0] - pts[k][0]) * (r - k) : pts[0][0];
      }
      // Rounded off, and then set wandering, but never as far as the next node.
      for (let b = 0; b < 22; b++) xs = xs.map((v, i) => (xs[Math.max(0, i - 1)] + v * 2 + xs[Math.min(len - 1, i + 1)]) / 4);
      xs = xs.map((v, i) => v + (noise(i * 0.12, id * 7 + 3.3) - 0.5) * 34 + (noise(i * 0.31, id * 7 + 9.1) - 0.5) * 15 + (noise(i * 0.8, id * 7 + 5.1) - 0.5) * 4);
      const across = xs.reduce((r, v) => [Math.min(r[0], v), Math.max(r[1], v)], [1e9, -1e9]);
      return { y0, y1: y0 + (len - 1) * STRIDE, xs, left: across[0], right: across[1], up: m.height[c[0]] < m.height[c[c.length - 1]] };
    });
  }
  /** The middle of a beck at this depth. */
  beckX(b: Beck, y: number): number {
    const t = Math.max(0, Math.min(b.xs.length - 1.001, (y - b.y0) / STRIDE));
    const i = t | 0;
    return b.xs[i] + (b.xs[i + 1] - b.xs[i]) * (t - i);
  }
  /** Pixels inside the edge of a beck; below 0 outside it. */
  beckAt(x: number, y: number): number {
    let best = -99;
    for (const b of this.becks) {
      if (y < b.y0 || y > b.y1 || x < b.left - 60 || x > b.right + 60) continue;
      const cx = this.beckX(b, y);
      if (Math.abs(x - cx) > 60) continue;
      const lean = (this.beckX(b, y + 6) - this.beckX(b, y - 6)) / 12;
      const half = 3 + noise(y * 0.045, cx * 0.01) * 5.5 + (noise(x * 0.11 + 7, y * 0.13) - 0.5) * 4.5 + (b.up ? (b.y1 - y) / (b.y1 - b.y0) : (y - b.y0) / (b.y1 - b.y0)) * 2;
      best = Math.max(best, half - Math.abs(x - cx) / Math.sqrt(1 + lean * lean));
    }
    return best;
  }
  /** Pixels inside the river's bank, about; below 0 on land. The bank wanders, but every node stays on its own side of it. */
  shore(x: number, y: number): number {
    const u = x + (noise(x * 0.017 + 5, y * 0.021) - 0.5) * 30;
    const v = y + (noise(x * 0.019, y * 0.017 + 40) - 0.5) * 26;
    const w = this.read(this.water, u, v);
    if (w < 0.02) return -60;
    return (w - 0.4) * 88 + (noise(x * 0.055, y * 0.07 + 11) - 0.5) * 9 + (noise(x * 0.17, y * 0.2 + 31) - 0.5) * 3.4;
  }
  /** Whether water shows here, river or beck. */
  isWater(x: number, y: number): boolean { return this.shore(x, y) > 0 || this.beckAt(x, y) > 0; }

  /** Stones in the river: thick at the fords, where people wade, and a few anywhere shallow. */
  private findStones(): Stone[] {
    const m = this.map;
    const out: Stone[] = [];
    for (let n = 0; n < m.ground.length; n++) {
      if (m.ground[n] !== 'w') continue;
      const r = stream(n * 31 + 7);
      const [x, y] = this.flat(n);
      // The sea has none but where it is waded.
      if (m.salt?.[n] && !m.ford[n]) continue;
      for (let i = m.ford[n] ? (m.salt?.[n] ? 3 : 15) : r() < 0.3 ? 3 : 0; i > 0; i--) {
        const s = { x: x + (r() - 0.5) * 66, y: y + (r() - 0.5) * 58, r: m.ford[n] ? 1.5 + r() * r() * 3.4 : 2 + r() * r() * 4.5, seed: Math.floor(r() * 9999) };
        const d = this.shore(s.x, s.y);
        if (d > 2 && (m.ford[n] || d < 17)) out.push(s);
      }
    }
    return out;
  }

  /** Whether nearer ground stands in front of this point and hides it. */
  hidden(x: number, y: number): boolean {
    const at = y - this.heightAt(x, y);
    for (let d = 12; d < 300; d += 14) if (y + d - this.heightAt(x, y + d) < at - 2) return true;
    return false;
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

/** How far each piece of water lies from any land: nothing at the edge, 1 from nine steps out. */
function soundings(m: DaleMap): number[] {
  const far = new Array<number>(m.ground.length).fill(0);
  const seen = m.ground.map(v => v !== 'w');
  let edge = m.ground.flatMap((v, n) => (v !== 'w' ? [n] : []));
  for (let d = 0; edge.length; d++) {
    const next: number[] = [];
    for (const n of edge) for (const k of around(m, n)) if (!seen[k]) { seen[k] = true; far[k] = Math.min(1, d / 9); next.push(k); }
    edge = next;
  }
  return far;
}

let last: { key: string; g: Ground } | null = null;
/** The ground of one dale, built once for the page: the great view and the small map both read it. */
export function groundFor(seed: string, size: MapSize, maker: string | undefined): Ground {
  const key = `${maker}/${seed}/${size}`;
  if (last?.key !== key) last = { key, g: new Ground(mapFor(seed, size, maker)) };
  return last.g;
}
