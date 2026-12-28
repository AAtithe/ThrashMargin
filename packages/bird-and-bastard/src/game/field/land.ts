/**
 * The ground of a battle, as the dale's own painter can paint it: a FieldPlan (sim/fields.ts) turned into nodes, heights
 * and waters, and what grows on it. The plan is only read. Every measure of the picture of a field is settled here, so
 * that whoever draws and whoever points at a place always agree.
 *
 * A place in the rules is in tenths of a pace. A place on the flat of the picture is in pixels; it shows at its height.
 */
import type { FieldId } from '../../sim/types';
import { CELL, groundAt, heightAt, type FieldPlan, type Ground as Under } from '../../sim/fields';
import type { DaleMap, Ground as Letter } from '../../sim/maps';
import { scrubAt, type ScrubKind, type TreeKind } from '../flora';
import { Ground, TOP, TX, TY, noise } from '../ground';
import { stream, type Season } from '../kit';
import { WET, type Line } from '../ways';

/** Pixels of the flat to a pace, the same across the picture as up it. */
export const PX = TX / CELL;
/** Squares of ground beyond the edge of the field, so that the picture never ends where the field does. */
const PAD = 7;
/** More of it above and below, for a phone held upright sees a wide field in a narrow band. */
const DEEP = 26;
/** Units of the dale's height for one of the field's. A rise the rules call 9 stands as tall as a house and a half. */
const RISE = 2.7;
/** Pixels to a place where the light on the ground is kept (ground.ts). */
const GRID = 16;
/** Pixels along a side of the squares the sheep's paths are kept by. */
const STEPS = 256;
/** The seed of what grows wild. */
export const SCRUB_SEED = 11;
/**
 * Roads that were there, for the look of the ground only: the rules know nothing of them. The Fenn Lane is the Roman road
 * the battle was fought beside. The others are the ways to the fords, and over the hill. In squares of the field.
 */
const ROADS: Partial<Record<FieldId, { at: readonly (readonly [number, number])[]; wear: number; track: boolean }[]>> = {
  bosworth: [{ at: [[-7, 25.6], [14, 25.1], [30, 24.2], [47, 23.7], [63, 22.6], [88, 21.8]], wear: 2.4, track: true }],
  // Down to the sands on either hand. On the sand itself no road lasts a tide.
  solway: [{ at: [[-7, 24], [4, 24.6], [11, 25.2], [17.5, 25.8]], wear: 1.8, track: false }, { at: [[41.5, 27], [47, 28.5], [58, 29], [71, 29.5]], wear: 1.8, track: false }],
  millom: [{ at: [[-7, 21], [8, 21.5], [17, 24.5], [30, 22], [40, 19], [55, 17]], wear: 1.2, track: false }],
};

/** When each was fought tells how the ground lay: February, May and the end of August. */
export const SEASON: Record<FieldId, Season> = { millom: 3, solway: 0, bosworth: 1 };

export interface Tree { x: number; y: number; d: number; kind: TreeKind; v: number; k: number }
export interface Bush { x: number; y: number; d: number; kind: ScrubKind; v: number; k: number }

/** Ground that is not a field's: a length of the road there (road.ts). */
export interface Lie {
  season?: Season;
  /** Squares of ground above and below what the plan has. */
  over?: number;
  roads?: { at: readonly (readonly [number, number])[]; wear: number; track: boolean }[];
  /** Sand the tide has left, at a place in squares, and the sea's own water. */
  sand?: (x: number, y: number) => boolean;
  trees?: readonly TreeKind[];
}

export class Land {
  private over = DEEP;
  readonly ground: Ground;
  readonly season: Season;
  readonly trees: Tree[] = [];
  /** Hedges, which stand among the men, and are drawn with them. */
  readonly hedges: Bush[] = [];
  /** Nodes where scrub may grow. */
  wild: number[] = [];
  readonly wet: boolean;
  readonly roads: { r: { path: number[]; wear: number; track: boolean }; l: Line }[] = [];

  constructor(readonly plan: FieldPlan, private readonly how: Lie = {}) {
    this.season = how.season ?? SEASON[plan.id] ?? 1;
    const deep = (this.over = how.over ?? DEEP);
    const w = plan.w + PAD * 2;
    const h = Math.ceil(((plan.h + deep * 2) * TX) / TY) + 3;
    const letters: Letter[] = [];
    const height: number[] = [];
    const ford: boolean[] = [];
    const trees: string[] = [];
    const TO: Record<Under, Letter> = { open: 'g', marsh: 's', wood: 'g', hedge: 'g', water: 'w', ford: 'w', sand: 'd' };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [x, y] = this.paces((i + (j & 1) / 2 + 0.5) * TX, (j + 0.5) * TY);
      const u = this.beyond(x, y);
      // A hill that comes to the edge goes down again beyond it.
      const z = heightAt(plan, x * 10, y * 10) * Math.max(0, 1 - Math.max(0, -x, -y, x - plan.w * CELL, y - plan.h * CELL) / 90);
      letters.push(u === 'open' && how.sand?.(x / CELL, y / CELL) ? 'd' : z >= 5 && u === 'open' ? 'i' : TO[u]);
      height.push(z * RISE);
      ford.push(u === 'ford');
      trees.push(u === 'wood' ? '1' : '0');
      if (u === 'open' || u === 'marsh') this.wild.push(j * w + i);
    }
    // Grazed ground: no stumps, no felled timber, and few thorns. In a marsh, whatever will.
    this.wild = this.wild.filter(n => { const k = letters[n] === 's' ? 'reeds' : scrubAt(n, letters[n], SCRUB_SEED, w)?.kind; return k && (letters[n] === 's' || k === 'flowers' || k === 'tussock' || ((k === 'bracken' || k === 'gorse' || k === 'stones') && plan.id !== 'bosworth') || (k === 'bush' && noise(n * 0.77, 3) > 0.6)); });
    this.wet = letters.includes('w');
    // The rules' heights go up by steps; a hill does not.
    let soft = height;
    for (let b = 0; b < 3; b++) soft = soft.map((v, n) => { const i = n % w; const j = Math.floor(n / w); const of = (x: number, y: number) => soft[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))]; return (v * 2 + of(i - 1, j) + of(i + 1, j) + of(i, j - 1) + of(i, j + 1)) / 6; });
    const map: DaleMap = { w, h, height: soft, ground: letters, ford, beck: letters.map(() => false), river: [], salt: this.wet || letters.includes('d') ? letters.map(l => l === 'w' && letters.includes('d')) : undefined, trees: trees.join(''), rocks: [], hall: 0, seats: [], sum: 0 };
    this.ground = new Ground(map);
    // These are low hills, and all depends on them: the sun is let make more of their slopes than it would.
    const { shade } = this.ground;
    const across = Math.ceil(this.ground.w / GRID) + 2;
    for (let i = 0; i < shade.length; i++) {
      const [x, y] = [(i % across) * GRID, Math.floor(i / across) * GRID];
      const up = this.ground.heightAt(x, y);
      shade[i] = shade[i] * 3.4 + Math.min(0.12, up * 0.0011);
    }
    this.ground.swells = 0.42;
    if (letters.includes('d')) this.ground.ebb = 1;
    for (const r of how.roads ?? ROADS[plan.id] ?? []) this.roads.push({ r: { path: [7, 11], wear: r.wear, track: r.track }, l: this.line(r.at) });
    this.plant(plan);
  }

  /** A road as the painter of the ground wants it: a place every few pixels, wandering a little as roads do. */
  private line(at: readonly (readonly [number, number])[]): Line {
    const p: [number, number][] = [];
    for (let i = 1; i < at.length; i++) {
      const [a, b] = [this.flat(at[i - 1][0] * CELL, at[i - 1][1] * CELL), this.flat(at[i][0] * CELL, at[i][1] * CELL)];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8);
      for (let k = i > 1 ? 1 : 0; k <= n; k++) p.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    let q = p.map(([x, y]): [number, number] => [x, y + (noise(x * 0.004 + 9, 5) - 0.5) * 46 + (noise(x * 0.016, 21) - 0.5) * 11]);
    for (let b = 0; b < 12; b++) q = q.map((v, i) => { const [u, w] = [q[Math.max(0, i - 1)], q[Math.min(q.length - 1, i + 1)]]; return [(u[0] + v[0] * 2 + w[0]) / 4, (u[1] + v[1] * 2 + w[1]) / 4]; });
    const far = q.map(() => 0);
    for (let i = 1; i < q.length; i++) far[i] = far[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
    const y = q.map(v => this.high(v[0], v[1]));
    return { n: q.length >> 3, x: Float32Array.from(q, v => v[0]), y: Float32Array.from(y), d: Float32Array.from(q, v => v[1]), far: Float32Array.from(far), over: Uint8Array.from(q, v => (this.ground.shore(v[0], v[1]) > 0 ? WET : 0)), box: [Math.min(...q.map(v => v[0])), Math.min(...y), Math.max(...q.map(v => v[0])), Math.max(...y)], seen: 0 };
  }

  /** What is underfoot at a place in paces, off the edge as well: water runs on, a wood thins out, and all else is grass. */
  private beyond(x: number, y: number): Under {
    const { plan: p } = this;
    const u = groundAt(p, x * 10, y * 10);
    const off = Math.max(-x, -y, x - p.w * CELL, y - p.h * CELL) / CELL;
    if (off <= 0) return u;
    if (u === 'water' || u === 'ford') return 'water';
    if (u === 'sand') return u;
    return (u === 'wood' || u === 'marsh') && off < 4 && noise(x * 0.31, y * 0.31) > 0.25 + off * 0.17 ? u : 'open';
  }

  /** Woods where the plan has them, and a line of thorn and hazel along each hedge. */
  private plant(p: FieldPlan): void {
    const kinds: readonly TreeKind[] = this.how.trees ?? (p.id === 'solway' ? ['birch', 'thorn', 'ash', 'thorn'] : p.id === 'millom' ? ['thorn', 'birch', 'ash', 'holly'] : ['oak', 'ash', 'oak', 'thorn']);
    for (let j = -this.over; j < p.h + this.over + 3; j++) for (let i = -PAD; i < p.w + PAD; i++) {
      const u = this.beyond((i + 0.5) * CELL, (j + 0.5) * CELL);
      if (u !== 'wood' && u !== 'hedge') continue;
      const r = stream((j + 40) * 977 + (i + 40) * 31 + 5);
      if (u === 'wood') {
        for (let n = 0; n < 2; n++) {
          if (r() < 0.22) continue;
          const [x, y] = this.flat((i + (n + 0.15 + r() * 0.7) / 2) * CELL, (j + 0.15 + r() * 0.7) * CELL);
          const big = noise(x * 0.008, y * 0.008);
          this.trees.push({ x, y: this.high(x, y), d: y, kind: kinds[Math.floor(((big * 1.7) % 1) * 3 + r() * 1.4) % 4], v: Math.floor(r() * 8), k: 0.86 + r() * 0.36 });
        }
        continue;
      }
      const side = (a: number, b: number) => groundAt(p, (a + 0.5) * CELL * 10, (b + 0.5) * CELL * 10) === 'hedge';
      const across = side(i - 1, j) || side(i + 1, j);
      const along = side(i, j - 1) || side(i, j + 1);
      for (let n = 0; n < 5; n++) {
        const q = (n + 0.5) / 5;
        const on = across || !along;
        const [x, y] = this.flat((i + (on ? q : 0.5) + (r() - 0.5) * 0.08) * CELL, (j + (on ? 0.5 : q) + (r() - 0.5) * 0.08) * CELL);
        this.hedges.push({ x, y: this.high(x, y), d: y, kind: r() < 0.2 ? 'bramble' : r() < 0.55 ? 'bush' : 'hedge', v: Math.floor(r() * 6), k: 0.95 + r() * 0.35 });
        if (r() < 0.07) this.trees.push({ x, y: this.high(x, y), d: y - 1, kind: r() < 0.6 ? 'thorn' : 'ash', v: Math.floor(r() * 8), k: 0.7 + r() * 0.3 });
      }
    }
    this.trees.sort((a, b) => a.d - b.d);
    this.hedges.sort((a, b) => a.d - b.d);
  }

  private trods: Map<number, Path2D> | null = null;
  /**
   * Sheep tread every bank into little steps that go round it on the level, and they tell a rise from flat ground sooner
   * than any light does. Each is a line at one height, in short lengths, as it shows on the picture; and they are kept by squares
   * of the picture, for only a small piece of it is ever laid at once.
   */
  *steps(x0: number, y0: number, x1: number, y1: number): Generator<Path2D> {
    const all = (this.trods ??= this.tread());
    for (let j = Math.floor((y0 - 20) / STEPS); j * STEPS < y1 + 20; j++) for (let i = Math.floor((x0 - 20) / STEPS); i * STEPS < x1 + 20; i++) { const p = all.get(j * 256 + i); if (p) yield p; }
  }
  private tread(): Map<number, Path2D> {
    const out = new Map<number, Path2D>();
    const s = 16;
    const [w, h] = [Math.floor(this.ground.w / s), Math.floor((this.ground.map.h * TY) / s)];
    const z = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) z[j * w + i] = this.ground.heightAt(i * s, j * s) + (noise(i * 0.21, j * 0.21) - 0.5) * 5;
    for (let level = 9; level < 9 * RISE * 8; level += 14) {
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
        const c = [z[j * w + i], z[j * w + i + 1], z[(j + 1) * w + i + 1], z[(j + 1) * w + i]];
        const at: [number, number][] = [];
        const lo = Math.min(...c);
        const hi = Math.max(...c);
        if (lo > level || hi <= level || hi - lo < 1.1 || noise(i * 0.33 + level, j * 0.33) < 0.3) continue;
        for (let k = 0; k < 4; k++) {
          const [a, b] = [c[k], c[(k + 1) % 4]];
          if ((a > level) === (b > level)) continue;
          const u = (level - a) / (b - a);
          const [x, y] = [[i + u, j], [i + 1, j + u], [i + 1 - u, j + 1], [i, j + 1 - u]][k];
          at.push([x * s, TOP + y * s - level]);
        }
        if (at.length !== 2) continue;
        const key = Math.floor(at[0][1] / STEPS) * 256 + Math.floor(at[0][0] / STEPS);
        let p = out.get(key);
        if (!p) out.set(key, (p = new Path2D()));
        p.moveTo(...at[0]); p.lineTo(...at[1]);
      }
    }
    return out;
  }

  /** From paces to the flat of the picture, and back. */
  flat(px: number, py: number): [number, number] { return [(px + PAD * CELL) * PX, (py + this.over * CELL) * PX]; }
  paces(x: number, y: number): [number, number] { return [x / PX - PAD * CELL, y / PX - this.over * CELL]; }
  /** Where a point of the flat shows, up the picture. */
  high(x: number, y: number): number { return TOP + y - this.ground.heightAt(x, y); }

  /** The place in the rules that shows at this point of the picture: the nearest to the eye, where a rise hides another. Tenths of a pace, within the field. */
  under(x: number, py: number): { x: number; y: number } {
    let y = py - TOP;
    // A point high on a hill shows further up than it lies: look down the picture for the last that shows here.
    for (let d = 9 * RISE * 8 + 12; d >= 0; d -= 4) if (this.high(x, y + d) <= py) { y += d; break; }
    const [a, b] = this.paces(x, y);
    return { x: Math.round(Math.max(0, Math.min(this.plan.w * CELL, a)) * 10), y: Math.round(Math.max(0, Math.min(this.plan.h * CELL, b)) * 10) };
  }
  /** What is underfoot at a point of the flat, and how deep in it a man goes, in pixels of his leg. */
  deep(x: number, y: number): number {
    if (!this.wet && this.ground.read(this.ground.moss, x, y) < 0.3) return 0;
    const s = this.ground.shore(x, y);
    if (s > 1) return Math.min(5.4, 2 + s * 0.12);
    const m = this.ground.read(this.ground.moss, x, y) + (noise(x * 0.03, y * 0.04) - 0.5) * 0.5;
    return m > 0.5 ? Math.min(4, (m - 0.5) * 9) : 0;
  }
  inWater(x: number, y: number): boolean { return this.wet && this.ground.shore(x, y) > 1; }
  /** A place of the picture in paces from the top left corner of the field, as the screen measures it (it knows nothing of hills), from pixels; and back. */
  shown(x: number, y: number): [number, number] { return [x / PX - PAD * CELL, (y - TOP) / PX - this.over * CELL]; }
  pixel(a: number, b: number): [number, number] { return [(a + PAD * CELL) * PX, TOP + (b + this.over * CELL) * PX]; }
  /** The picture's whole extent that the camera may look at: left, top, right and foot. */
  get box(): [number, number, number, number] {
    const [l, t] = this.flat(-2 * CELL, -2 * CELL);
    const [r, b] = this.flat((this.plan.w + 2) * CELL, (this.plan.h + 2) * CELL);
    return [l, TOP + t - 60, r, TOP + b];
  }
}
