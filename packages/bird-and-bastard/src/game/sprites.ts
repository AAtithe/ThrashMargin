/**
 * Pictures kept once drawn: everything that stands still is painted on a pair of small canvases, its shadow on one and
 * itself on the other, at the size it is wanted. They are painted by the workers (hands.ts). When the view is moved in or
 * out, or the season turns, the old picture is shown until the new one comes, so the movement never stops for them.
 */
import { RANK, type Hands } from './hands';
import type { Season, Stage } from './kit';
import { paintPicture, type Painted, type Picture, type Recipe, type Room } from './picture';

export interface Kept extends Picture { bounds?: [number, number, number, number]; solid?: Uint8ClampedArray }
/** The least and the most points to one pixel of the world. */
const LEAST = 0.4;
const MOST = 4.4;

interface Entry { at: Map<number, Kept>; used: number }

export class Sprites {
  private readonly all = new Map<string, Entry>();
  /** Let go, but perhaps still to be laid in the frame that is being drawn: emptied a frame later. */
  private gone: Kept[] = [];
  private bytes = 0;
  private frame = 0;
  private want = 1;
  /** Pictures asked for this frame that could not be shown at all, and those shown at another size or season. */
  lacking = 0;
  rough = 0;
  /** While what is asked for is only wanted for its shadow, and may well stand out of sight. */
  aside = false;
  /** Bytes of picture held before the longest unused are let go. */
  private most = 150e6;

  /** Without hands to ask, everything is painted by the page as it is wanted: for a picture or two in a panel. */
  constructor(private readonly hands?: Hands) {}

  /**
   * Called at the start of every frame, with the points there are to one pixel of the world. Pictures are made at just that
   * size, so that each is laid point for point, which is sharper and far quicker than fitting it. While the view is moving in
   * or out nothing is made at a new size: what there is will do until it settles. A small screen is a phone, and holds less.
   */
  begin(scale: number, moving = false, small = false): void {
    this.frame++;
    this.lacking = this.rough = 0;
    this.most = small ? 34e6 : 150e6;
    for (const s of this.gone) empty(s);
    this.gone = [];
    if (!moving) this.want = Math.max(LEAST, Math.min(MOST, Math.round(scale * 250) / 250));
    if (this.bytes > this.most) {
      for (const [k, e] of [...this.all].sort((p, q) => p[1].used - q[1].used)) {
        if (this.bytes < this.most * 0.8 || e.used >= this.frame - 1) break;
        for (const s of e.at.values()) this.drop(s);
        this.all.delete(k);
      }
    }
  }
  private drop(s: Kept): void { this.bytes -= size(s); this.gone.push(s); }

  /**
   * The picture under this name, or what will do for it until it is painted. `other` is a name to show meanwhile. Null when
   * there is nothing to show yet. `now` has the page paint it at once whatever the cost, and so does a drawing given instead
   * of a recipe, which no worker could be told: only for what is small.
   */
  get(key: string, room: Room, seed: number, season: Season, of: Recipe | ((st: Stage) => void), o: { res?: number; other?: string; now?: boolean; /** It has something else to show meanwhile, and nothing waits for it. */ idle?: boolean; slim?: readonly [number, number] } = {}): Kept | null {
    const res = o.res ?? this.want;
    const e = this.all.get(key);
    if (e) {
      e.used = this.frame;
      const s = e.at.get(res);
      if (s) return s;
    }
    const near = e && this.nearest(e, res) || (o.other !== undefined && this.old(o.other, res)) || null;
    const id = `p${res}/${key}`;
    const ask = { of, room, seed, season, res, slim: o.slim };
    if (!this.hands || o.now || typeof of === 'function') return this.keep(key, paintPicture(ask));
    if (o.idle) { /* not counted */ } else if (near || this.aside) this.rough++; else this.lacking++;
    this.hands.ask(id, o.idle ? RANK.ahead : near ? RANK.better : this.aside ? RANK.ground : RANK.missing, () => ({ t: 'picture', ask: { ...ask, of } }), d => { if (d.t === 'picture') this.keep(key, d.p); });
    return near;
  }
  private keep(key: string, s: Kept): Kept {
    let e = this.all.get(key);
    if (!e) this.all.set(key, (e = { at: new Map(), used: this.frame }));
    const same = e.at.get(s.res);
    if (same) { this.drop(same); e.at.delete(s.res); }
    // Two sizes of a thing are enough: the one before is what is seen while the view is still moving.
    if (e.at.size > 1) { const [first, was] = [...e.at][0]; this.drop(was); e.at.delete(first); }
    e.at.set(s.res, s);
    this.bytes += size(s);
    return s;
  }
  close(): void {
    for (const e of this.all.values()) for (const s of e.at.values()) empty(s);
    for (const s of this.gone) empty(s);
    this.all.clear();
    this.gone = [];
    this.bytes = 0;
  }
  /** Whatever there is under this name, at any size. */
  old(key: string, res = this.want): Kept | null {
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
/** Give the memory back at once: a phone counts every canvas until it gets round to clearing up. */
export function shut(c?: Painted | null): void { if (!c) return; if ('close' in c) c.close(); else c.width = c.height = 0; }
const empty = (s: Kept) => { shut(s.body); shut(s.shade); };

/** How the picture lies on the screen this frame: points to a pixel of the world, and where its corner is. */
let view: { on: HTMLCanvasElement | null; scale: number; X: number; Y: number } = { on: null, scale: 0, X: 0, Y: 0 };
export function facing(on: HTMLCanvasElement, scale: number, X: number, Y: number): void { view = { on, scale, X, Y }; }
/** Lay a kept body at a place in the picture. */
export function lay(g: CanvasRenderingContext2D, s: Kept, x: number, y: number, k = 1): void {
  const { scale, X, Y } = view;
  if (k === 1 && g.canvas === view.on && Math.abs(s.res - scale) < 0.0021) {
    // Of the very size it is shown at: point for point.
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(s.body, Math.round((x - s.bw) * scale - X), Math.round((y - s.up) * scale - Y));
    g.setTransform(scale, 0, 0, scale, -X, -Y);
    return;
  }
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
