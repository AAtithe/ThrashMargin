/**
 * The painted ground, held as squares: asked of the workers as they come into view, nearest the middle
 * first, and the least used dropped past a budget, so memory follows the screen and not the map. When the
 * season turns, last season's square stays up until this season's arrives.
 */
import type { MapSize } from '../sim/types';
import { stream } from './art';
import { TOP, type Ground } from './ground';
import { CHUNK, paintChunk } from './paint';
import type { PaintAsk, PaintDone } from './groundWorker';

interface Square { canvas: HTMLCanvasElement; season: number; used: number }
const BUDGET = 130;

export class GroundStore {
  private readonly squares = new Map<string, Square>();
  private readonly asked = new Set<string>();
  private readonly workers: { w: Worker; idle: boolean }[] = [];
  private frame = 0;
  readonly cols: number;
  readonly rows: number;
  onPaint: () => void = () => {};

  constructor(private readonly ground: Ground, private readonly seed: string, private readonly size: MapSize) {
    this.cols = Math.ceil(ground.w / CHUNK);
    this.rows = Math.ceil(ground.h / CHUNK);
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./groundWorker.ts', import.meta.url), { type: 'module' });
        const slot = { w, idle: true };
        w.onmessage = (e: MessageEvent<PaintDone>) => { slot.idle = true; this.take(e.data); };
        // A worker that cannot start (an old browser, a blocked script) leaves the painting to the page.
        w.onerror = () => { this.workers.splice(this.workers.indexOf(slot), 1); this.asked.clear(); this.onPaint(); };
        this.workers.push(slot);
      }
    } catch {
      this.workers.length = 0;
    }
  }

  close(): void {
    for (const s of this.workers) s.w.terminate();
    this.workers.length = 0;
  }

  private take(d: PaintDone): void {
    const k = `${d.cx}/${d.cy}`;
    this.asked.delete(k);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = CHUNK;
    const g = canvas.getContext('2d')!;
    g.putImageData(new ImageData(new Uint8ClampedArray(d.data), CHUNK, CHUNK), 0, 0);
    this.grass(g, d.cx, d.cy, d.season);
    this.squares.set(k, { canvas, season: d.season, used: this.frame });
    this.onPaint();
  }

  /** Blades of grass over the paint, for sharpness close to. */
  private grass(g: CanvasRenderingContext2D, cx: number, cy: number, season: number): void {
    const r = stream(cx * 71 + cy * 131 + 5);
    const ink = season === 3 ? ['#6f6c55', '#e9ecec'] : season === 2 ? ['#5d5a30', '#b3a464'] : ['#4c5c2f', '#a3ad68'];
    g.lineWidth = 0.6;
    for (let i = 0; i < 620; i++) {
      const x = r() * CHUNK;
      const y = r() * CHUNK;
      const l = 1.2 + r() * 2.2;
      const a = 0.14 + r() * 0.18;
      const lean = (r() - 0.4) * 1.6;
      const gy = cy * CHUNK + y - TOP;
      if (gy < 40 || this.ground.read(this.ground.water, cx * CHUNK + x, gy + this.ground.heightAt(cx * CHUNK + x, gy)) > 0.12) continue;
      g.strokeStyle = ink[i & 1];
      g.globalAlpha = a;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + lean, y - l);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  /** Draw what is ready in the view, and ask for what is not. Returns how many squares are still missing. */
  draw(g: CanvasRenderingContext2D, season: number, l: number, t: number, r: number, b: number): number {
    this.frame++;
    const want: [number, number, number][] = [];
    let missing = 0;
    const mx = (l + r) / 2 / CHUNK - 0.5;
    const my = (t + b) / 2 / CHUNK - 0.5;
    for (let cy = Math.max(0, Math.floor(t / CHUNK)); cy <= Math.min(this.rows - 1, Math.floor(b / CHUNK)); cy++) {
      for (let cx = Math.max(0, Math.floor(l / CHUNK)); cx <= Math.min(this.cols - 1, Math.floor(r / CHUNK)); cx++) {
        const k = `${cx}/${cy}`;
        const s = this.squares.get(k);
        if (s) { s.used = this.frame; g.drawImage(s.canvas, cx * CHUNK, cy * CHUNK, CHUNK + 0.5, CHUNK + 0.5); }
        else missing++;
        if ((!s || s.season !== season) && !this.asked.has(k)) want.push([(cx - mx) ** 2 + (cy - my) ** 2 + (s ? 1000 : 0), cx, cy]);
      }
    }
    want.sort((p, q) => p[0] - q[0]);
    if (this.workers.length) {
      for (const slot of this.workers) {
        const next = slot.idle && want.shift();
        if (!next) continue;
        slot.idle = false;
        this.asked.add(`${next[1]}/${next[2]}`);
        slot.w.postMessage({ seed: this.seed, size: this.size, season, cx: next[1], cy: next[2] } satisfies PaintAsk);
      }
    } else if (want.length) {
      const [, cx, cy] = want[0];
      this.take({ key: '', season, cx, cy, data: paintChunk(this.ground, season, cx, cy).buffer as ArrayBuffer });
    }
    if (this.squares.size > BUDGET) {
      const old = [...this.squares].sort((p, q) => p[1].used - q[1].used);
      for (const [k, s] of old.slice(0, this.squares.size - BUDGET)) if (s.used < this.frame) this.squares.delete(k);
    }
    return missing;
  }
}
