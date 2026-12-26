/**
 * The painted ground, held as squares: asked of the workers as they come into view, nearest the middle
 * first, and the least used dropped past a budget, so memory follows the screen and not the map.
 *
 * There are two sizes of square. Close to, or on a sharp screen, each covers 256 pixels of the world at two pixels
 * to one; further off, 512 at one to one. While one kind is being painted the other is shown if it is there.
 *
 * When the season turns, last season's squares stay up until this season's are all ready for the whole view, and the
 * one then fades into the other. The fade runs on the page's own clock: it is a change of picture, not a movement,
 * and must finish even when the player has motion turned off or the game is paused. Everything else that turns with the
 * year takes its time from here (`turn`), so the picture is never of two seasons at once.
 */
import type { MapSize } from '../sim/types';
import type { Ground } from './ground';
import type { PaintAsk, PaintDone } from './groundWorker';
import { CHUNK, paintChunk, type Res } from './paint';

type Picture = HTMLCanvasElement | ImageBitmap;
interface Square { canvas: Picture; season: number; used: number; /** When it was first there to be shown. */ at: number; next?: Picture; nextSeason?: number }
const shut = (p?: Picture) => { if (p && 'close' in p) p.close(); };
/** Past this many small squares in the view, the large ones are used. */
const MOST = 48;
/** Milliseconds for all of the dale to go from one season to the next, the part of it in which the ground does, and how long a slow machine is waited for before it starts. */
const TURN = 5200;
const GROUND = 0.5;
const PATIENCE = 6000;
/** Milliseconds for a square just painted to come up over what stood in for it. */
const APPEAR = 200;

export class GroundStore {
  private readonly squares = new Map<string, Square>();
  private readonly asked = new Set<string>();
  private readonly workers: { w: Worker; idle: boolean }[] = [];
  private frame = 0;
  private season = -1;
  private turned = 0;
  private fading = 0;
  /** How far the dale has gone from last season to this, 0 to 1. */
  turn = 1;
  private closed = false;
  private readonly far = new Map<string, { c: HTMLCanvasElement; of: (Picture | undefined)[]; used: number; season: number }>();
  onPaint: () => void = () => {};

  constructor(private readonly ground: Ground, private readonly seed: string, private readonly size: MapSize) {
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./groundWorker.ts', import.meta.url), { type: 'module' });
        const slot = { w, idle: true };
        w.onmessage = (e: MessageEvent<PaintDone>) => { slot.idle = true; this.take(e.data); };
        // A worker that cannot start (an old browser, a blocked script) leaves the painting to the page.
        w.onerror = () => { const at = this.workers.indexOf(slot); if (at >= 0) this.workers.splice(at, 1); this.asked.clear(); this.onPaint(); };
        this.workers.push(slot);
      }
    } catch {
      this.workers.length = 0;
    }
  }

  close(): void {
    this.closed = true;
    for (const s of this.workers) s.w.terminate();
    this.workers.length = 0;
    for (const q of this.squares.values()) { shut(q.canvas); shut(q.next); }
    this.squares.clear();
    this.far.clear();
  }

  private take(d: PaintDone): void {
    const px = new ImageData(new Uint8ClampedArray(d.data), CHUNK, CHUNK);
    const plain = () => {
      const c = document.createElement('canvas');
      c.width = c.height = CHUNK;
      c.getContext('2d')!.putImageData(px, 0, 0);
      return c;
    };
    // A bitmap is far quicker to lay than a canvas that has been written to point by point.
    if (typeof createImageBitmap !== 'function') { this.keep(d, plain()); return; }
    createImageBitmap(px).then(b => { if (!this.closed) this.keep(d, b); else b.close(); }, () => { if (!this.closed) this.keep(d, plain()); });
  }
  private keep(d: PaintDone, canvas: Picture): void {
    const k = `${d.res}/${d.cx}/${d.cy}`;
    this.asked.delete(k);
    const old = this.squares.get(k);
    if (old && old.season !== d.season) { shut(old.next); old.next = canvas; old.nextSeason = d.season; }
    else { shut(old?.canvas); shut(old?.next); this.squares.set(k, { canvas, season: d.season, used: this.frame, at: old?.at ?? performance.now() }); }
    this.onPaint();
  }

  /** Squares of one kind that touch the view. */
  private cells(res: Res, l: number, t: number, r: number, b: number): [number, number, number, number] {
    const s = CHUNK / res;
    return [
      Math.max(0, Math.floor(l / s)), Math.max(0, Math.floor(t / s)),
      Math.min(Math.ceil(this.ground.w / s) - 1, Math.floor(r / s)), Math.min(Math.ceil(this.ground.h / s) - 1, Math.floor(b / s)),
    ];
  }

  /** Seen from far off, four squares are put together at half the size, once: shrinking every square every frame is dear. */
  private fromAfar(g: CanvasRenderingContext2D, show: [Square, number, number][], l: number, t: number, r: number, b: number): Set<string> {
    const done = new Set<string>();
    const fours = new Map<string, Square[]>();
    for (const [q, cx, cy] of show) { const k = `${cx >> 1}/${cy >> 1}`; const f = fours.get(k); if (f) f.push(q); else fours.set(k, [q]); }
    let made = 0;
    for (const k of fours.keys()) {
      const [i, j] = k.split('/').map(Number);
      const four = [0, 1, 2, 3].map(n => this.squares.get(`1/${i * 2 + (n & 1)}/${j * 2 + (n >> 1)}`));
      let far = this.far.get(k);
      // Whatever of it there is on the edge of the ground will do; within, all four must be in and none of them turning.
      if (four.some((q, n) => (q ? q.next : (i * 2 + (n & 1)) * CHUNK < Math.min(r, this.ground.w) && (i * 2 + (n & 1) + 1) * CHUNK > l && (j * 2 + (n >> 1)) * CHUNK < Math.min(b, this.ground.h) && (j * 2 + (n >> 1) + 1) * CHUNK > t))) continue;
      if (!far || four.some((q, n) => q && q.canvas !== far!.of[n])) {
        if (made++ > 2) continue;
        const c = document.createElement('canvas');
        c.width = c.height = CHUNK;
        const q = c.getContext('2d')!;
        q.imageSmoothingQuality = 'medium';
        four.forEach((s, n) => { if (s) q.drawImage(s.canvas, ((n & 1) * CHUNK) / 2, ((n >> 1) * CHUNK) / 2, CHUNK / 2, CHUNK / 2); });
        far = { c, of: four.map(s => s?.canvas), used: 0, season: four.find(s => s)?.season ?? -1 };
        this.far.set(k, far);
      }
      far.used = this.frame;
      g.drawImage(far.c, i * 2 * CHUNK, j * 2 * CHUNK, CHUNK * 2 + 0.5, CHUNK * 2 + 0.5);
      done.add(k);
    }
    if (this.far.size > 12) for (const [k, f] of this.far) if (f.used < this.frame - 60) this.far.delete(k);
    return done;
  }

  /** Draw what is ready in the view, and ask for what is not. Returns how many squares are still missing. */
  draw(g: CanvasRenderingContext2D, season: number, l: number, t: number, r: number, b: number): number {
    this.frame++;
    const now = performance.now();
    if (season !== this.season) { this.turn = this.season < 0 ? 1 : 0; this.season = season; this.turned = now; this.fading = 0; }
    const [sx0, sy0, sx1, sy1] = this.cells(2, l, t, r, b);
    const scale = Math.abs(g.getTransform().a);
    const res: Res = scale > 1.3 && (sx1 - sx0 + 1) * (sy1 - sy0 + 1) <= MOST ? 2 : 1;
    const other: Res = res === 2 ? 1 : 2;
    const s = CHUNK / res;
    const [x0, y0, x1, y1] = this.cells(res, l, t, r, b);
    const want: [number, number, number][] = [];
    const show: [Square, number, number][] = [];
    let missing = 0;
    let waiting = 0;
    const mx = (l + r) / 2 / s - 0.5;
    const my = (t + b) / 2 / s - 0.5;
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const k = `${res}/${cx}/${cy}`;
      const q = this.squares.get(k);
      if (q) { q.used = this.frame; show.push([q, cx, cy]); if (now - q.at < APPEAR) missing++; } else missing++;
      const ready = q && (q.season === season || q.nextSeason === season);
      if (q && !ready) waiting++;
      if (!ready && !this.asked.has(k)) want.push([(cx - mx) ** 2 + (cy - my) ** 2 + (q ? 1000 : 0), cx, cy]);
    }
    if (missing) {
      // What was put together for the far view stands in, a little soft, and then the other size of square if it is there.
      const f = CHUNK * 2;
      for (let j = Math.floor(t / f); j <= b / f; j++) for (let i = Math.floor(l / f); i <= r / f; i++) { const q = this.far.get(`${i}/${j}`); if (q?.season === season) g.drawImage(q.c, i * f, j * f, f + 0.5, f + 0.5); }
      const [a0, b0, a1, b1] = this.cells(other, l, t, r, b);
      const os = CHUNK / other;
      for (let cy = b0; cy <= b1; cy++) for (let cx = a0; cx <= a1; cx++) {
        const q = this.squares.get(`${other}/${cx}/${cy}`);
        if (q) { q.used = this.frame; g.drawImage(q.canvas, cx * os, cy * os, os + 0.5, os + 0.5); }
      }
    }
    if (!this.fading && (!waiting || now - this.turned > PATIENCE)) this.fading = now;
    if (this.fading) this.turn = Math.max(this.turn, Math.min(1, (now - this.fading) / TURN));
    const k = this.fading ? Math.min(1, (now - this.fading) / (TURN * GROUND)) : 0;
    const mix = k * k * (3 - 2 * k);
    const done = scale < 0.62 && res === 1 ? this.fromAfar(g, show, l, t, r, b) : null;
    for (const [q, cx, cy] of show) {
      if (done?.has(`${cx >> 1}/${cy >> 1}`)) continue;
      if (q.next && k >= 1) { shut(q.canvas); q.canvas = q.next; q.season = q.nextSeason!; q.next = q.nextSeason = undefined; }
      if (now - q.at < APPEAR) g.globalAlpha = (now - q.at) / APPEAR;
      g.drawImage(q.canvas, cx * s, cy * s, s + 0.5, s + 0.5);
      g.globalAlpha = 1;
      if (q.next && mix > 0 && q.nextSeason === season) {
        const a = g.globalAlpha;
        g.globalAlpha = a * mix;
        g.drawImage(q.next, cx * s, cy * s, s, s);
        g.globalAlpha = a;
      }
    }

    want.sort((p, q) => p[0] - q[0]);
    if (this.workers.length) {
      for (const slot of this.workers) {
        const next = slot.idle && want.shift();
        if (!next) continue;
        slot.idle = false;
        this.asked.add(`${res}/${next[1]}/${next[2]}`);
        slot.w.postMessage({ seed: this.seed, size: this.size, season, cx: next[1], cy: next[2], res } satisfies PaintAsk);
      }
    } else if (want.length) {
      const [, cx, cy] = want[0];
      this.asked.add(`${res}/${cx}/${cy}`);
      this.take({ season, cx, cy, res, data: paintChunk(this.ground, season, cx, cy, res).buffer as ArrayBuffer });
    }
    let held = 0;
    for (const q of this.squares.values()) held += q.next ? 2 : 1;
    // Squares of a megabyte each: two and a half screens of them, and never so few that a turn of the season cannot be held.
    const budget = Math.max(20, Math.ceil((x1 - x0 + 1) * (y1 - y0 + 1) * 2.5));
    if (held > budget) {
      for (const [key, q] of [...this.squares].sort((p, o) => p[1].used - o[1].used)) {
        if (held <= budget || q.used >= this.frame) break;
        shut(q.canvas); shut(q.next);
        this.squares.delete(key);
        held -= q.next ? 2 : 1;
      }
    }
    return missing;
  }
}
