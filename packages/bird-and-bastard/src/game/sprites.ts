/**
 * Pictures kept once drawn: everything that stands still is painted on a pair of small canvases, its shadow on one and
 * itself on the other, at the size it is wanted. When the view is moved in or out, or the season turns, the old picture
 * is shown until the new one is made, and only so many are made in one frame, so the movement never stops for them.
 */
import { Stage, type Season } from './kit';

export interface Kept { body: HTMLCanvasElement; shade: HTMLCanvasElement; w: number; /** Half the width of the body's own canvas, where only the shadow needs the whole room. */ bw: number; bh: number; up: number; h: number; res: number; bounds?: [number, number, number, number]; solid?: Uint8ClampedArray }
type Room = readonly [number, number, number];
/** Pixels to one pixel of the world. */
const SIZES = [0.4, 0.55, 0.75, 1, 1.35, 1.8, 2.4, 3.2, 4.4];
/** Milliseconds a frame may spend on pictures it could do without, and on those it cannot. */
const SPARE = 5;
const NEED = 16;

interface Entry { at: Map<number, Kept>; used: number }

export class Sprites {
  private readonly all = new Map<string, Entry>();
  private bytes = 0;
  private frame = 0;
  private spent = 0;
  private want = 1;
  /** Bytes of picture held before the longest unused are let go. */
  private most = 150e6;

  /**
   * Called at the start of every frame, with the pixels there are to one pixel of the world. While the view is moving in
   * or out nothing is made at a new size: what there is will do until it settles. A small screen is a phone, and holds less.
   */
  begin(scale: number, moving = false, small = false): void {
    this.frame++;
    this.spent = 0;
    this.most = small ? 60e6 : 150e6;
    if (!moving) this.want = SIZES.find(r => r >= scale * 0.93) ?? SIZES[SIZES.length - 1];
    if (this.bytes > this.most) {
      for (const [k, e] of [...this.all].sort((p, q) => p[1].used - q[1].used)) {
        if (this.bytes < this.most * 0.7 || e.used >= this.frame - 1) break;
        for (const s of e.at.values()) this.bytes -= size(s);
        this.all.delete(k);
      }
    }
  }

  /** Whether this frame can still spend time on things that can wait. */
  get spare(): boolean { return this.spent < SPARE; }
  charge(ms: number): void { this.spent += ms; }

  /**
   * The picture under this name. `other` is a name to show meanwhile if it cannot be made this frame. Null when there is
   * nothing to show yet; `now` makes it whatever the cost.
   */
  get(key: string, room: Room, seed: number, season: Season, draw: (st: Stage) => void, o: { res?: number; other?: string; now?: boolean; slim?: readonly [number, number] } = {}): Kept | null {
    const res = o.res ?? this.want;
    let e = this.all.get(key);
    if (e) {
      e.used = this.frame;
      const s = e.at.get(res);
      if (s) return s;
    }
    const near = e && this.nearest(e, res) || (o.other !== undefined && this.old(o.other, res)) || null;
    if (!o.now && this.spent > (near ? SPARE : NEED)) return near;
    const start = performance.now();
    const [w, up, down] = room;
    const [bw, low] = o.slim ?? [w, down];
    const make = (r: number, half: number, under: number) => {
      const c = document.createElement('canvas');
      c.width = Math.ceil(half * 2 * r);
      c.height = Math.ceil((up + under) * r);
      const g = c.getContext('2d')!;
      g.setTransform(r, 0, 0, r, half * r, up * r);
      return [c, g] as const;
    };
    const [body, g] = make(res, bw, low);
    // A shadow is soft, and wants no more than half the points.
    const [shade, sg] = make(Math.max(0.4, res * 0.55), w, down);
    const st = new Stage(g, sg, seed, season);
    draw(st);
    st.flush();
    const s: Kept = { body, shade, w, bw, bh: up + low, up, h: up + down, res };
    if (!e) this.all.set(key, (e = { at: new Map(), used: this.frame }));
    // Two sizes of a thing are enough: the one before is what is seen while the view is still moving.
    if (e.at.size > 1) { const [first, was] = [...e.at][0]; this.bytes -= size(was); e.at.delete(first); }
    e.at.set(res, s);
    this.bytes += size(s);
    this.spent += performance.now() - start;
    return s;
  }
  private old(key: string, res: number): Kept | null {
    const e = this.all.get(key);
    if (!e) return null;
    e.used = this.frame;
    return this.nearest(e, res);
  }
  private nearest(e: Entry, res: number): Kept | null {
    let best: Kept | null = null;
    for (const s of e.at.values()) if (!best || Math.abs(s.res - res) < Math.abs(best.res - res)) best = s;
    return best;
  }
}
const size = (s: Kept) => (s.body.width * s.body.height + s.shade.width * s.shade.height) * 4;

/** Lay a kept body at a place. */
export function lay(g: CanvasRenderingContext2D, s: Kept, x: number, y: number, k = 1): void {
  g.drawImage(s.body, x - s.bw * k, y - s.up * k, s.bw * 2 * k, s.bh * k);
}
export function layShade(g: CanvasRenderingContext2D, s: Kept, x: number, y: number, k = 1): void {
  g.drawImage(s.shade, x - s.w * k, y - s.up * k, s.w * 2 * k, s.h * k);
}

/** The points of a picture that are the thing itself, not the worn ground about it. Read once, from a small copy. */
const FINE = 1;
export function solid(s: Kept): Uint8ClampedArray {
  if (s.solid) return s.solid;
  const c = document.createElement('canvas');
  c.width = Math.ceil(s.bw * 2 * FINE);
  c.height = Math.ceil(s.bh * FINE);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(s.body, 0, 0, c.width, c.height);
  return (s.solid = g.getImageData(0, 0, c.width, c.height).data);
}
const THICK = 236;
export function solidAt(s: Kept, x: number, y: number): boolean {
  const px = solid(s);
  const w = Math.ceil(s.bw * 2 * FINE);
  const h = px.length / 4 / w;
  for (const [dx, dy] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, 4], [4, -4], [-4, -4]]) {
    const i = Math.round((x + dx + s.bw) * FINE);
    const j = Math.round((y + dy + s.up) * FINE);
    if (i >= 0 && j >= 0 && i < w && j < h && px[(j * w + i) * 4 + 3] > THICK) return true;
  }
  return false;
}
/** How far the thing itself reaches: left, top, right and foot, from the place it stands on. */
export function bounds(s: Kept): [number, number, number, number] {
  if (s.bounds) return s.bounds;
  const px = solid(s);
  const w = Math.ceil(s.bw * 2 * FINE);
  const h = px.length / 4 / w;
  const cols = new Uint16Array(w);
  const rows = new Uint16Array(h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (px[(j * w + i) * 4 + 3] > THICK) { cols[i]++; rows[j]++; }
  const first = (a: Uint16Array) => Math.max(0, a.findIndex(v => v > 2));
  const last = (a: Uint16Array) => { let i = a.length - 1; while (i > 0 && a[i] <= 2) i--; return i; };
  return (s.bounds = [first(cols) / FINE - s.bw, first(rows) / FINE - s.up, last(cols) / FINE - s.bw, last(rows) / FINE - s.up]);
}
