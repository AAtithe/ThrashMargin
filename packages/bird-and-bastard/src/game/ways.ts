/**
 * Where paths really run. The rules know a path as a list of nodes; on the ground it wanders off the lattice, and
 * everything that goes by it wanders with it: the worn earth, the flags at its ends and the people on it all ask here,
 * so nobody walks beside the path. A bridge lifts them over the water.
 */
import { RULES } from '../sim/rules';
import type { Building, Kind } from '../sim/types';
import { K, type P2 } from './kit';
import { TOP, noise, type Ground } from './ground';

/** Places along a path for each step of it. */
export const PER = 8;
export interface Line {
  /** Steps from end to end. */
  n: number;
  /** For each place: where it is on the picture, how deep, how far along, and whether water or a bridge is there. */
  x: Float32Array;
  y: Float32Array;
  d: Float32Array;
  far: Float32Array;
  over: Uint8Array;
  box: [number, number, number, number];
  /** How many changes to the yards it has been checked against. */
  seen: number;
}
export const WET = 1;
export const DECK = 2;

/** The ground a building keeps to itself: half its width, and how far above and below its middle; `reach` is where paths stop minding it. */
interface Yard { w: number; up: number; low: number; reach: number }
const SMALL: Yard = { w: 47, up: 30, low: 30, reach: 1.62 };
const MIDDLING: Yard = { w: 54, up: 34, low: 34, reach: 1.58 };
const YARD: Partial<Record<Kind, Yard>> = { hall: { w: 118, up: 62, low: 50, reach: 1.5 }, chapel: { w: 76, up: 46, low: 42, reach: 1.45 }, bridge: { w: 1, up: 1, low: 1, reach: 1 } };

interface Span { a: P2; b: P2; /** Where each bank is on the picture. */ p: P2; q: P2; rise: number; id: number }

export class Ways {
  private readonly spots: (P2 | undefined)[] = [];
  private lines = new WeakMap<readonly number[], Line>();
  private spans = new Map<number, { s: Span; k: number }>();
  private key = '';
  /** Every yard a path must go round, by its node, and what has changed among them since each line was laid. */
  private yards = new Map<number, Yard>();
  private readonly changed: [number, number][] = [];
  constructor(private readonly ground: Ground) {}

  /** Take in what stands: paths bend round a new yard, and only those near it are laid again. */
  stand(all: readonly Building[]): void {
    const now = new Map<number, Yard>();
    let same = all.length === this.yards.size;
    for (const b of all) {
      const y = YARD[b.kind] ?? (RULES[b.kind].size > 1 ? MIDDLING : SMALL);
      now.set(b.node, y);
      if (same && this.yards.get(b.node) !== y) same = false;
    }
    if (!same) {
      const moved = [...now].filter(([n, y]) => this.yards.get(n) !== y).concat([...this.yards].filter(([n]) => !now.has(n))).map(([n]) => n);
      this.yards = now;
      const w = this.ground.map.w;
      for (const n of moved) {
        const [x, y] = this.ground.at(n);
        this.changed.push([x, y]);
        for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) this.spots[n + j * w + i] = undefined;
      }
    }
    this.bridges(all);
  }
  private fresh(l: Line): boolean {
    for (; l.seen < this.changed.length; l.seen++) { const [x, y] = this.changed[l.seen]; if (x > l.box[0] - 260 && x < l.box[2] + 260 && y > l.box[1] - 260 && y < l.box[3] + 260) return false; }
    return true;
  }

  /** Bridges change where a path runs, so every line is worked out again when one is built. */
  private bridges(all: readonly Building[]): void {
    let key = '';
    for (const b of all) if (b.kind === 'bridge' && b.up) key += `${b.node}/${b.level},`;
    if (key === this.key) return;
    this.key = key;
    this.lines = new WeakMap();
    this.spans = new Map();
    for (const b of all) {
      if (b.kind !== 'bridge' || !b.up || !b.span.length) continue;
      const [a, z] = this.banks(b);
      const [p, q] = [this.at(a), this.at(z)];
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]) + 8;
      const s: Span = { a: this.spot(a), b: this.spot(z), p: [p[0], p[1]], q: [q[0], q[1]], rise: Math.min(b.level > 1 ? 15 : 11, long * 0.1 + 3), id: b.id };
      b.span.forEach((n, i) => this.spans.set(n, { s, k: (i + 1) / (b.span.length + 1) }));
    }
  }
  /** The nodes on either bank. */
  banks(b: Building): [number, number] {
    const w = this.ground.map.w;
    const on = b.span.length && b.span[0] < b.node ? -w : w;
    return [b.span[0] - on, b.span[b.span.length - 1] + on];
  }

  /** Where a node's place is on the ground, once it has wandered: never into the water. */
  spot(n: number): P2 {
    const bridge = this.spans.get(n);
    if (bridge) { const { s, k } = bridge; return [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k]; }
    let p = this.spots[n];
    if (!p) {
      const [x, y] = this.ground.flat(n);
      const [dx, dy] = [(noise(x * 0.021, y * 0.021) - 0.5) * 40, (noise(x * 0.021 + 50, y * 0.021) - 0.5) * 38];
      p = [x + dx, y + dy];
      if (this.ground.map.ground[n] !== 'w') for (const k of [1, 0.6, 0.25, 0]) { p = [x + dx * k, y + dy * k]; if (this.ground.shore(p[0], p[1]) < -7) break; }
      p = this.round(n, p);
      this.spots[n] = p;
    }
    return p;
  }
  /** Moved out of any yard it falls in: what is near a wall is pushed clear of it, and what is further out hardly at all. */
  private round(n: number, p: P2): P2 {
    const w = this.ground.map.w;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const at = n + j * w + i;
      const y = at !== n && this.yards.get(at);
      if (!y) continue;
      const [bx, by] = this.ground.flat(at);
      const [dx, dy] = [p[0] - bx, p[1] - by];
      const q = Math.hypot(dx / y.w, dy / (dy < 0 ? y.up : y.low));
      if (q >= y.reach || q < 0.05) continue;
      const k = (1 + (q * (y.reach - 1)) / y.reach) / q;
      const to: P2 = [bx + dx * k, by + dy * k];
      if (this.ground.map.ground[n] === 'w' || this.ground.shore(to[0], to[1]) < -4) p = to;
    }
    return p;
  }
  /** The same on the picture: x, y, and its depth. */
  at(n: number): [number, number, number] {
    const [x, y] = this.spot(n);
    return [x, TOP + y - this.ground.heightAt(x, y), y];
  }

  /** The line of a path. `ends` puts its first or last place elsewhere: at a door, or beside a tree and not in it. */
  line(path: readonly number[], ends?: { from?: P2; to?: P2 }): Line {
    let l = this.lines.get(path);
    if (l && this.fresh(l)) return l;
    const q = path.map(n => this.spot(n));
    if (ends?.from) q[0] = ends.from;
    if (ends?.to) q[q.length - 1] = ends.to;
    l = this.lay(path, q);
    l.seen = this.changed.length;
    this.lines.set(path, l);
    return l;
  }
  /** Somebody going by several paths follows each just as it runs. `flags` are the nodes where paths meet. */
  route(path: readonly number[], flags: ReadonlySet<number>): Line {
    let l = this.lines.get(path);
    if (l && this.fresh(l)) return l;
    const parts: Line[] = [];
    for (let i = 0; i < path.length - 1;) {
      let j = i + 1;
      while (j < path.length - 1 && !flags.has(path[j])) j++;
      const part = path.slice(i, j + 1);
      parts.push(this.lay(part, part.map(n => this.spot(n))));
      i = j;
    }
    if (parts.length < 2) l = parts[0] ?? this.line([path[0]]);
    else {
      const n = path.length - 1;
      l = blank(n);
      let k = 0;
      let far = 0;
      parts.forEach((p, i) => {
        for (let j = i ? 1 : 0; j < p.x.length; j++, k++) { l!.x[k] = p.x[j]; l!.y[k] = p.y[j]; l!.d[k] = p.d[j]; l!.over[k] = p.over[j]; l!.far[k] = far + p.far[j]; }
        far += p.far[p.far.length - 1];
        for (const c of [0, 1]) { l!.box[c] = Math.min(l!.box[c], p.box[c]); l!.box[c + 2] = Math.max(l!.box[c + 2], p.box[c + 2]); }
      });
    }
    l.seen = this.changed.length;
    this.lines.set(path, l);
    return l;
  }

  private lay(path: readonly number[], q: P2[]): Line {
    const n = Math.max(0, path.length - 1);
    const l = blank(n);
    const g = this.ground;
    for (let i = 0; i <= n * PER; i++) {
      const u = i / PER;
      const [x, y] = this.curve(path, q, u);
      const a = Math.min(n, Math.floor(u));
      const bridge = this.spans.get(path[a]) ?? this.spans.get(path[Math.min(n, a + 1)]);
      l.x[i] = x;
      l.d[i] = y;
      l.y[i] = TOP + y - g.heightAt(x, y);
      if (bridge) {
        const { p, q: e, a: s, b: t, rise } = bridge.s;
        const k = Math.max(0, Math.min(1, ((x - s[0]) * (t[0] - s[0]) + (y - s[1]) * (t[1] - s[1])) / Math.max(1, (t[0] - s[0]) ** 2 + (t[1] - s[1]) ** 2)));
        l.y[i] = p[1] + (e[1] - p[1]) * k - (k > 0 && k < 1 ? 1.5 + rise * Math.sin(k * Math.PI) : 0) * K;
        l.over[i] = k > 0.02 && k < 0.98 ? DECK : 0;
      } else if (g.isWater(x, y)) l.over[i] = WET;
      if (i) l.far[i] = l.far[i - 1] + Math.hypot(l.x[i] - l.x[i - 1], l.y[i] - l.y[i - 1]);
      l.box[0] = Math.min(l.box[0], x); l.box[2] = Math.max(l.box[2], x);
      l.box[1] = Math.min(l.box[1], l.y[i]); l.box[3] = Math.max(l.box[3], l.y[i]);
    }
    return l;
  }
  /** Smooth through the middle of each step, and exactly through both ends. */
  private curve(path: readonly number[], q: P2[], u: number): P2 {
    const n = q.length - 1;
    if (n < 1) return q[0];
    const arc = (a: P2, b: P2, c: P2, t: number): P2 => [(a[0] * (1 - t) + b[0] * t) * (1 - t) + (b[0] * (1 - t) + c[0] * t) * t, (a[1] * (1 - t) + b[1] * t) * (1 - t) + (b[1] * (1 - t) + c[1] * t) * t];
    if (n === 1) {
      // One step long: a bow to one side, and the same bow whichever end it is asked from.
      const [a, b] = path[0] < path[1] ? q : [q[1], q[0]];
      const k = (noise(a[0] * 0.1, a[1] * 0.1) - 0.5) * 0.42;
      return arc(q[0], [(a[0] + b[0]) / 2 + (b[1] - a[1]) * k, (a[1] + b[1]) / 2 - (b[0] - a[0]) * k], q[1], u);
    }
    const mid = (i: number): P2 => [(q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2];
    const i = Math.max(1, Math.min(n - 1, Math.round(u)));
    const from = i === 1 ? 0 : i - 0.5;
    const to = i === n - 1 ? n : i + 0.5;
    return arc(i === 1 ? q[0] : mid(i - 1), q[i], i === n - 1 ? q[n] : mid(i), Math.max(0, Math.min(1, (u - from) / (to - from))));
  }
}
function blank(n: number): Line {
  const k = n * PER + 1;
  return { n, x: new Float32Array(k), y: new Float32Array(k), d: new Float32Array(k), far: new Float32Array(k), over: new Uint8Array(k), box: [1e9, 1e9, -1e9, -1e9], seen: 0 };
}

export interface Place { x: number; y: number; d: number; far: number; dx: number; dy: number; over: number; /** How much higher the ground is for each pixel along. */ climb: number }
/** So many steps along a line, and which way it runs there. */
export function along(l: Line, u: number): Place {
  const last = l.x.length - 1;
  const f = Math.max(0, Math.min(last, u * PER));
  const i = Math.min(Math.max(0, last - 1), Math.floor(f));
  const j = Math.min(last, i + 1);
  const t = f - i;
  const a = Math.max(0, i - 1);
  const b = Math.min(last, j + 1);
  return { x: l.x[i] + (l.x[j] - l.x[i]) * t, y: l.y[i] + (l.y[j] - l.y[i]) * t, d: l.d[i] + (l.d[j] - l.d[i]) * t, far: l.far[i] + (l.far[j] - l.far[i]) * t, dx: l.x[b] - l.x[a], dy: l.y[b] - l.y[a], over: l.over[i], climb: (l.d[b] - l.y[b] - l.d[a] + l.y[a]) / Math.max(1, l.far[b] - l.far[a]) };
}
/** How many steps along a line this much ground is. */
export function stepsAt(l: Line, far: number): number {
  const last = l.far.length - 1;
  let a = 0;
  let z = last;
  while (z - a > 1) { const m = (a + z) >> 1; if (l.far[m] <= far) a = m; else z = m; }
  const long = l.far[z] - l.far[a];
  return (a + (long > 0 ? Math.max(0, Math.min(1, (far - l.far[a]) / long)) : 0)) / PER;
}
export function trace(g: CanvasRenderingContext2D | Path2D, l: Line): void {
  for (let i = 0; i < l.x.length; i++) if (i) g.lineTo(l.x[i], l.y[i]); else g.moveTo(l.x[i], l.y[i]);
}
