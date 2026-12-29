/**
 * For a machine that cannot keep up. Most of a dale stands still, so it is kept on a canvas of its own (`still`), and only the squares of that in which
 * something has changed are drawn again. Whoever goes about is drawn over it on the screen itself, in the squares where there is something new to see; and
 * if anything stands before him, on another (`move`) first, where whatever hides him is taken out of him.
 *
 * Whatever is in the picture is told of here at every frame, with the box it covers and what it looks like (`note`), and the squares follow from that.
 * The squares lie on the ground and not on the screen, and the first canvas
 * reaches a little past the edge: when the view goes over the dale each square that comes into sight is drawn the once, and whole.
 */
import { bare } from './kit';
import { CELL as SIDE } from './spared';
import type { Kept } from './sprites';

type Box = readonly [number, number, number, number];
/** Something in the picture. */
export interface Thing { box?: Box; d: number; draw: () => void; /** Whoever goes about, and not what stands. */ goes: boolean; /** Less than that, without its shadow. */ solid?: Box; of?: unknown; /** Lay down his shadow. */ cast?: (on: CanvasRenderingContext2D) => void; /** How plain he is to be seen, if not wholly. */ fade?: number }

/** How many of them the kept canvas reaches past the screen, both ways together: the view may go so far over it before it must be moved along. */
const OVER = 6;
interface Told { still: boolean; a: unknown; b: number; x0: number; y0: number; x1: number; y1: number }
export type Rect = readonly [number, number, number, number];

export class Spare {
  readonly still = bare(false);
  readonly move = bare(true);
  private readonly lit = bare(false);
  /** The light that is on it, or none. */
  private step = '';
  /** The screen it was last made up on. */
  private on: CanvasRenderingContext2D | null = null;
  private key = '';
  private scale = 0;
  private X = 0;
  private Y = 0;
  /** The top left corner of the kept canvas, in points of the ground at this scale. */
  left = 0;
  top = 0;
  private w = 0;
  private h = 0;
  private across = 0;
  private down = 0;
  /** The squares of what stands that are out of date, those of them that are in view, and those of the screen that change. */
  private cells = new Uint8Array(0);
  private due = new Uint8Array(0);
  private face = new Uint8Array(0);
  private was = new Map<string, Told>();
  private now = new Map<string, Told>();
  /** Nothing that was kept can be relied on: all of what stands is to be drawn. */
  whole = true;
  /** The view is not where it was, so that all of the screen changes though little else does. */
  moved = true;

  /** `key` is whatever changes everything at once. */
  begin(w: number, h: number, scale: number, X: number, Y: number, key: string): void {
    const { still, move } = this;
    this.whole = this.key !== key || this.scale !== scale || this.w !== w || this.h !== h;
    if (this.w !== w || this.h !== h || !still.canvas.width) {
      this.w = w; this.h = h;
      this.across = Math.ceil(w / SIDE) + OVER;
      this.down = Math.ceil(h / SIDE) + OVER;
      still.canvas.width = this.across * SIDE; still.canvas.height = this.down * SIDE;
      move.canvas.width = w; move.canvas.height = h;
      this.cells = new Uint8Array(this.across * this.down);
      this.due = new Uint8Array(this.across * this.down);
      this.face = new Uint8Array(this.across * this.down);
    }
    const { across, down } = this;
    this.moved = this.whole || X !== this.X || Y !== this.Y;
    this.key = key; this.scale = scale;
    const [i0, j0] = [Math.floor(X / SIDE), Math.floor(Y / SIDE)];
    // Moved along no oftener than must be, and then so far that it need not be again soon if the view goes on as it is going.
    const along = (at: number, was: number, by: number) => (at * SIDE >= was && at * SIDE + (Math.ceil(by) + 1) * SIDE <= was + (Math.ceil(by) + OVER) * SIDE ? was : at * SIDE < was ? (at - OVER + 2) * SIDE : (at - 1) * SIDE);
    if (this.whole) { this.left = (i0 - OVER / 2) * SIDE; this.top = (j0 - OVER / 2) * SIDE; }
    const [left, top] = [along(i0, this.left, w / SIDE), along(j0, this.top, h / SIDE)];
    const [di, dj] = [(left - this.left) / SIDE, (top - this.top) / SIDE];
    this.left = left; this.top = top; this.X = X; this.Y = Y;
    if (Math.abs(di) >= across * 0.7 || Math.abs(dj) >= down * 0.7) this.whole = true;
    if (this.whole) this.cells.fill(1);
    else if (di || dj) {
      still.setTransform(1, 0, 0, 1, 0, 0);
      still.globalAlpha = 1;
      still.drawImage(still.canvas, -di * SIDE, -dj * SIDE);
      const old = this.cells.slice();
      for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) { const [a, b] = [i + di, j + dj]; this.cells[j * across + i] = a >= 0 && a < across && b >= 0 && b < down ? old[b * across + a] : 1; }
    }
    this.face.fill(0);
    [this.was, this.now] = [this.now, this.was];
    this.now.clear();
  }
  /** What was kept is not to be relied on at the next frame: something else has been drawn meanwhile. */
  drop(): void { this.key = ''; }
  close(): void { this.drop(); this.was.clear(); this.now.clear(); this.w = 0; for (const g of [this.still, this.move, this.lit]) g.canvas.width = g.canvas.height = 0; }

  private mark(on: Uint8Array, x: number, y: number, w: number, h: number): void {
    const { across, down } = this;
    for (let j = Math.max(0, Math.floor(y / SIDE)); j < down && j * SIDE < y + h; j++) for (let i = Math.max(0, Math.floor(x / SIDE)); i < across && i * SIDE < x + w; i++) on[j * across + i] = 1;
  }
  /** A piece of what stands, in points of the screen, is new. */
  points(x: number, y: number, w: number, h: number): void { const [a, b] = [x + this.X - this.left, y + this.Y - this.top]; this.mark(this.cells, a, b, w, h); this.mark(this.face, a, b, w, h); }
  /** The same in pixels of the world, or only on the screen. */
  box(x0: number, y0: number, x1: number, y1: number, still = true): void {
    const k = this.scale;
    const [x, y, w, h] = [x0 * k - this.left - 2, y0 * k - this.top - 2, (x1 - x0) * k + 4, (y1 - y0) * k + 4];
    this.mark(this.face, x, y, w, h);
    if (still) this.mark(this.cells, x, y, w, h);
  }

  /** Something in the picture: whether it stands or goes, its name, two things that tell one look of it from another, and the box it covers with its shadow. */
  note(still: boolean, name: string, a: unknown, b: number, x0: number, y0: number, x1: number, y1: number): void {
    while (this.now.has(name)) name += '+';
    const w = this.was.get(name);
    this.now.set(name, { still, a, b, x0, y0, x1, y1 });
    if (this.whole) return;
    if (!w) this.box(x0, y0, x1, y1, still);
    else if (w.a !== a || w.b !== b || w.x0 !== x0 || w.y0 !== y0) { this.box(w.x0, w.y0, w.x1, w.y1, still); this.box(x0, y0, x1, y1, still); }
  }

  /** When everything has been told of: whether anything of this box of what stands is to be drawn, or null if there is none at all. */
  settle(): ((x0: number, y0: number, x1: number, y1: number) => boolean) | null {
    if (!this.whole) for (const [name, w] of this.was) if (!this.now.has(name)) this.box(w.x0, w.y0, w.x1, w.y1, w.still);
    const { cells, due, across, down, left, top, X, Y, w, h } = this;
    due.fill(0);
    let [n, all] = [0, 0];
    for (let j = Math.floor((Y - top) / SIDE); j < down && j * SIDE < Y - top + h; j++) for (let i = Math.floor((X - left) / SIDE); i < across && i * SIDE < X - left + w; i++) { const k = j * across + i; all++; if (cells[k]) { n++; due[k] = 1; } }
    if (!n) return null;
    // Past so much, cutting out the pieces is dearer than drawing the whole.
    if (n > all * 0.7) { this.whole = true; for (let j = Math.floor((Y - top) / SIDE); j < down && j * SIDE < Y - top + h; j++) for (let i = Math.floor((X - left) / SIDE); i < across && i * SIDE < X - left + w; i++) due[j * across + i] = 1; }
    due.forEach((d, k) => { if (d) cells[k] = 0; });
    return this.within(due);
  }
  private within(cells: Uint8Array): (x0: number, y0: number, x1: number, y1: number) => boolean {
    const { across, down, scale, left, top } = this;
    return (x0, y0, x1, y1) => {
      const [a, b, c, d] = [x0 * scale - left, y0 * scale - top, x1 * scale - left, y1 * scale - top];
      for (let j = Math.max(0, Math.floor(b / SIDE)); j < down && j * SIDE < d; j++) for (let i = Math.max(0, Math.floor(a / SIDE)); i < across && i * SIDE < c; i++) if (cells[j * across + i]) return true;
      return false;
    };
  }
  /** The same as they lie on the screen, and no more of them than is on it. */
  private seen(of: Uint8Array): Rect[] {
    const [dx, dy] = [this.X - this.left, this.Y - this.top];
    return this.together(of).map(([x, y, w, h]): Rect => { const [a, b] = [Math.max(0, x - dx), Math.max(0, y - dy)]; return [a, b, Math.min(this.w, x - dx + w) - a, Math.min(this.h, y - dy + h) - b]; }).filter(r => r[2] > 0 && r[3] > 0);
  }
  /** The squares put together into as few boxes as will do, in points of the kept canvas. */
  private together(of: Uint8Array): Rect[] {
    const { across, down } = this;
    const left = of.slice();
    const out: Rect[] = [];
    for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
      if (!left[j * across + i]) continue;
      let e = i;
      while (e < across && left[j * across + e]) e++;
      let f = j + 1;
      for (; f < down; f++) { let all = true; for (let k = i; k < e; k++) if (!left[f * across + k]) { all = false; break; } if (!all) break; }
      for (let y = j; y < f; y++) left.fill(0, y * across + i, y * across + e);
      out.push([i * SIDE, j * SIDE, (e - i) * SIDE, (f - j) * SIDE]);
    }
    return out;
  }
  /** Let only the new squares of what stands be drawn on. The caller saves and restores. */
  cut(): void {
    const { still } = this;
    still.setTransform(1, 0, 0, 1, 0, 0);
    still.beginPath();
    for (const r of this.together(this.due)) still.rect(...r);
    still.clip();
  }
  /**
   * Lay what stands on the screen: all of it, or where there is something new, and then nothing else can be drawn on until the caller restores. Says whether
   * anything is to be drawn there of a box of the world. `light` lays the light of the day on it, and `step` says which light it is.
   * At rest what stands is kept with the light on it, which is the dearest thing here; whoever goes about has none, and is too small for it to be missed.
   */
  show(on: CanvasRenderingContext2D, all: boolean, step: string, light: (on: CanvasRenderingContext2D, rects: Rect[]) => void): (x0: number, y0: number, x1: number, y1: number) => boolean {
    const { still, w, h } = this;
    const everything: Rect[] = [[0, 0, w, h]];
    const most = all || this.moved || this.whole || this.on !== on;
    const rects = most ? everything : this.seen(this.face);
    this.on = on;
    const [dx, dy] = [this.X - this.left, this.Y - this.top];
    const copy = (to: CanvasRenderingContext2D, from: HTMLCanvasElement, rects: Rect[], dx = 0, dy = 0) => { to.setTransform(1, 0, 0, 1, 0, 0); to.globalAlpha = 1; for (const [x, y, w, h] of rects) to.drawImage(from, x + dx, y + dy, w, h, x, y, w, h); };
    if (this.moved) { copy(on, still.canvas, rects, dx, dy); light(on, rects); this.step = ''; }
    else {
      const { lit } = this;
      if (lit.canvas.width !== w || lit.canvas.height !== h) { lit.canvas.width = w; lit.canvas.height = h; this.step = ''; }
      const fresh = this.whole || this.step !== step ? everything : this.seen(this.due);
      if (fresh.length) { copy(lit, still.canvas, fresh, dx, dy); light(lit, fresh); }
      this.step = step;
      copy(on, lit.canvas, rects);
    }
    if (most) return () => true;
    on.setTransform(1, 0, 0, 1, 0, 0);
    on.beginPath();
    for (const q of rects) on.rect(...q);
    on.clip();
    return this.within(this.face);
  }
  /**
   * Whoever goes about, over what stands, which has been drawn already: their shadows, and then themselves from the furthest to the nearest. He that has something
   * before him is drawn on `move` first, and whatever hides him taken out of him there.
   */
  goers(g: CanvasRenderingContext2D, /** Have them draw on this one. */ on: (c: CanvasRenderingContext2D) => void, things: readonly Thing[], shown: (x0: number, y0: number, x1: number, y1: number) => boolean, shade: number): void {
    const meet = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const aside = this.move;
    const open: Thing[] = [];
    const behind: { th: Thing; by: [Kept, Box, Box][] }[] = [];
    things.forEach((th, i) => {
      if (!th.goes || !shown(...th.box!)) return;
      const by: [Kept, Box, Box][] = [];
      for (let j = i + 1; j < things.length; j++) {
        const q = things[j];
        if (q.goes || !q.box || !meet(q.box, th.box!)) continue;
        const p = q.of as Kept | null | undefined;
        if (!p?.body) continue;
        // Its picture lies in its box as it was fitted there.
        const k = (q.box[2] - q.box[0]) / (p.w * 2);
        const x = (q.box[0] + q.box[2]) / 2 - p.bw * k;
        const all: Box = [x, q.box[1], x + p.bw * 2 * k, q.box[1] + p.bh * k];
        const body = q.solid ?? all;
        if (meet(body, th.solid ?? th.box!)) by.push([p, all, body]);
      }
      if (by.length) behind.push({ th, by }); else open.push(th);
    });
    for (const th of open) if (th.cast) { g.globalAlpha = shade * (th.fade ?? 1); th.cast(g); }
    g.globalAlpha = 1;
    if (behind.length) {
      const { canvas } = aside;
      aside.setTransform(1, 0, 0, 1, 0, 0);
      aside.clearRect(0, 0, canvas.width, canvas.height);
      aside.setTransform(g.getTransform());
      const at = g.getTransform();
      on(aside);
      for (const { th, by } of behind) {
        if (th.cast) { aside.globalAlpha = shade * (th.fade ?? 1); th.cast(aside); aside.globalAlpha = 1; }
        th.draw();
        const b = th.box!;
        aside.globalCompositeOperation = 'destination-out';
        for (const [p, all, body] of by) {
          // Of what hides him, only as much as he covers.
          const [x0, y0, x1, y1] = [Math.max(b[0], body[0]), Math.max(b[1], body[1]), Math.min(b[2], body[2]), Math.min(b[3], body[3])];
          if (x1 - x0 < 0.5 || y1 - y0 < 0.5) continue;
          const [fx, fy] = [p.body.width / (all[2] - all[0]), p.body.height / (all[3] - all[1])];
          aside.drawImage(p.body, (x0 - all[0]) * fx, (y0 - all[1]) * fy, (x1 - x0) * fx, (y1 - y0) * fy, x0, y0, x1 - x0, y1 - y0);
        }
        aside.globalCompositeOperation = 'source-over';
      }
      on(g);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(canvas, 0, 0);
      g.setTransform(at);
    }
    for (const th of open) th.draw();
  }
}
