/**
 * For a machine that cannot keep up. Most of a dale stands still, so it is kept on a canvas of its own (`still`), and only the squares of that in which
 * something has changed are drawn again. Whoever moves is drawn afresh on another over it (`move`), each with whatever stands before him taken out of
 * him, and his shadow on a third, small and soft (`low`). The screen is made up from the three only where there is something new to see.
 *
 * Whatever is in the picture is told of here at every frame, with the box it covers and what it looks like (`note`), and the squares follow from that.
 * When the view goes over the dale the first canvas is moved along under it, and only the edge that comes into sight is new.
 */
import { bare } from './kit';

const SIDE = 32;
/** The shadows of whoever moves, to a point of the screen. A square of the one must be a whole number of the other, or the joins would show. */
export const LOW = 0.25;
interface Told { still: boolean; a: unknown; b: number; x0: number; y0: number; x1: number; y1: number }
export type Rect = readonly [number, number, number, number];

export class Spare {
  readonly still = bare(false);
  readonly move = bare(true);
  readonly low = bare(true);
  private readonly lit = bare(false);
  /** The light that is on it, or none. */
  private step = '';
  /** The screen it was last made up on. */
  private on: CanvasRenderingContext2D | null = null;
  private key = '';
  private scale = 0;
  private X = 0;
  private Y = 0;
  private w = 0;
  private h = 0;
  private across = 0;
  private down = 0;
  /** The squares of what stands that are to be drawn, and those of the screen. */
  private cells = new Uint8Array(0);
  private face = new Uint8Array(0);
  private was = new Map<string, Told>();
  private now = new Map<string, Told>();
  /** Nothing that was kept can be relied on: all of what stands is to be drawn. */
  whole = true;
  /** The view is not where it was, so that all of the screen changes though little else does. */
  moved = true;

  /** `key` is whatever changes everything at once. */
  begin(w: number, h: number, scale: number, X: number, Y: number, key: string): void {
    const { still, move, low } = this;
    this.whole = this.key !== key || this.scale !== scale || this.w !== w || this.h !== h;
    if (this.w !== w || this.h !== h || still.canvas.width !== w) {
      this.w = w; this.h = h;
      still.canvas.width = move.canvas.width = w;
      still.canvas.height = move.canvas.height = h;
      low.canvas.width = Math.ceil(w * LOW);
      low.canvas.height = Math.ceil(h * LOW);
      this.across = Math.ceil(w / SIDE);
      this.down = Math.ceil(h / SIDE);
      this.cells = new Uint8Array(this.across * this.down);
      this.face = new Uint8Array(this.across * this.down);
    }
    this.cells.fill(0);
    this.face.fill(0);
    const [dx, dy] = [X - this.X, Y - this.Y];
    this.moved = this.whole || dx !== 0 || dy !== 0;
    this.key = key; this.scale = scale; this.X = X; this.Y = Y;
    if (!this.whole && this.moved) {
      if (Math.abs(dx) > w * 0.7 || Math.abs(dy) > h * 0.7) this.whole = true;
      else {
        still.setTransform(1, 0, 0, 1, 0, 0);
        still.globalAlpha = 1;
        still.drawImage(still.canvas, -dx, -dy);
        if (dx) this.points(dx > 0 ? w - dx : 0, 0, Math.abs(dx), h);
        if (dy) this.points(0, dy > 0 ? h - dy : 0, w, Math.abs(dy));
      }
    }
    for (const g of [move, low]) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, g.canvas.width, g.canvas.height); }
    low.setTransform(scale * LOW, 0, 0, scale * LOW, -X * LOW, -Y * LOW);
    [this.was, this.now] = [this.now, this.was];
    this.now.clear();
  }
  /** What was kept is not to be relied on at the next frame: something else has been drawn meanwhile. */
  drop(): void { this.key = ''; }
  close(): void { this.drop(); this.was.clear(); this.now.clear(); this.w = 0; for (const g of [this.still, this.move, this.low, this.lit]) g.canvas.width = g.canvas.height = 0; }

  private mark(on: Uint8Array, x: number, y: number, w: number, h: number): void {
    const { across, down } = this;
    for (let j = Math.max(0, Math.floor(y / SIDE)); j < down && j * SIDE < y + h; j++) for (let i = Math.max(0, Math.floor(x / SIDE)); i < across && i * SIDE < x + w; i++) on[j * across + i] = 1;
  }
  /** A piece of what stands, in points of the canvas, is new. */
  points(x: number, y: number, w: number, h: number): void { this.mark(this.cells, x, y, w, h); this.mark(this.face, x, y, w, h); }
  /** The same in pixels of the world, or only on the screen. */
  box(x0: number, y0: number, x1: number, y1: number, still = true): void {
    const k = this.scale;
    const [x, y, w, h] = [x0 * k - this.X - 2, y0 * k - this.Y - 2, (x1 - x0) * k + 4, (y1 - y0) * k + 4];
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
    const { across, down, cells, scale, X, Y } = this;
    let n = 0;
    for (const c of cells) n += c;
    // Past so much, cutting out the pieces is dearer than drawing the whole.
    if (n > cells.length * 0.7) this.whole = true;
    if (this.whole) return () => true;
    if (!n) return null;
    return (x0, y0, x1, y1) => {
      const [a, b, c, d] = [x0 * scale - X, y0 * scale - Y, x1 * scale - X, y1 * scale - Y];
      for (let j = Math.max(0, Math.floor(b / SIDE)); j < down && j * SIDE < d; j++) for (let i = Math.max(0, Math.floor(a / SIDE)); i < across && i * SIDE < c; i++) if (cells[j * across + i]) return true;
      return false;
    };
  }
  /** The squares put together into as few boxes as will do, in points. */
  private together(of: Uint8Array): Rect[] {
    const { across, down, w, h } = this;
    const left = of.slice();
    const out: Rect[] = [];
    for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
      if (!left[j * across + i]) continue;
      let e = i;
      while (e < across && left[j * across + e]) e++;
      let f = j + 1;
      for (; f < down; f++) { let all = true; for (let k = i; k < e; k++) if (!left[f * across + k]) { all = false; break; } if (!all) break; }
      for (let y = j; y < f; y++) left.fill(0, y * across + i, y * across + e);
      out.push([i * SIDE, j * SIDE, Math.min(w, e * SIDE) - i * SIDE, Math.min(h, f * SIDE) - j * SIDE]);
    }
    return out;
  }
  /** Let only the new squares of what stands be drawn on. The caller saves and restores. */
  cut(): void {
    if (this.whole) return;
    const { still } = this;
    still.setTransform(1, 0, 0, 1, 0, 0);
    still.beginPath();
    for (const r of this.together(this.cells)) still.rect(...r);
    still.clip();
  }
  /**
   * Make up the screen: all of it, or where there is something new. `light` lays the light of the day on what stands, and `step` says which light it is.
   * At rest what stands is kept with the light on it, which is the dearest thing here; whoever goes about has none, and is too small for it to be missed.
   */
  show(on: CanvasRenderingContext2D, all: boolean, step: string, shade: number, light: (on: CanvasRenderingContext2D, rects: Rect[]) => void): void {
    const { still, low, move, w, h } = this;
    const everything: Rect[] = [[0, 0, w, h]];
    const rects = all || this.moved || this.whole || this.on !== on ? everything : this.together(this.face);
    this.on = on;
    const copy = (to: CanvasRenderingContext2D, from: HTMLCanvasElement, rects: Rect[]) => { to.setTransform(1, 0, 0, 1, 0, 0); to.globalAlpha = 1; for (const [x, y, w, h] of rects) to.drawImage(from, x, y, w, h, x, y, w, h); };
    if (this.moved) { copy(on, still.canvas, rects); light(on, rects); this.step = ''; }
    else {
      const { lit } = this;
      if (lit.canvas.width !== w || lit.canvas.height !== h) { lit.canvas.width = w; lit.canvas.height = h; this.step = ''; }
      const fresh = this.whole || this.step !== step ? everything : this.together(this.cells);
      if (fresh.length) { copy(lit, still.canvas, fresh); light(lit, fresh); }
      this.step = step;
      copy(on, lit.canvas, rects);
    }
    on.setTransform(1, 0, 0, 1, 0, 0);
    on.globalAlpha = shade;
    for (const [x, y, w, h] of rects) on.drawImage(low.canvas, x * LOW, y * LOW, w * LOW, h * LOW, x, y, w, h);
    copy(on, move.canvas, rects);
  }
}
