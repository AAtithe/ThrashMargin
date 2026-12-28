/**
 * All of a field that does not stir: the painted ground, the scrub on it, the grass as it is trodden to earth, the arrows
 * that have come down, and the fallen, who lie where they fell. It is fitted to the screen in tiles (plates.ts), and a tile
 * is laid again only when something has changed in it, and then not oftener than every second or two.
 */
import type { Hands } from '../hands';
import { SHADE_ALPHA, stream } from '../kit';
import { hash } from '../people';
import { pad, type Painted } from '../picture';
import { Plates } from '../plates';
import { GroundStore } from '../groundStore';
import { lend } from '../work';
import { SIDE } from '../layer';
import { TREE_ROOM } from '../flora';
import { shut } from '../sprites';
import { FACES, type Figures } from './figures';
import { SCRUB_SEED, type Land } from './land';
import type { Down } from './ranks';

/** The world is a quarter of its size on the sheet that keeps where feet have been. */
const TREAD = 4;
/** Pixels of the ground to a square that is looked at by itself for whether anything has changed. */
const CELL = 192;
/** Seconds between one laying of a square and the next. */
const AGAIN = 2.2;
const SETTLED = 1.15;

interface Lay { body: Painted; shade: Painted | null; res: number; used: number }
export class Still {
  readonly store: GroundStore;
  private readonly plates = new Plates();
  private rest = false;
  private readonly lays = new Map<string, Lay>();
  private readonly tread: CanvasRenderingContext2D;
  private readonly brush: HTMLCanvasElement[] = [];
  private readonly cells = new Map<number, { n: number; dirty: boolean; at: number }>();
  private litter: { x: number; y: number; dx: number; laid: boolean; cell: number }[] = [];
  private frame = 0;
  private readonly seed: string;
  lacking = 0;
  rough = 0;
  /** The trees and hedges that nobody is near, which may be laid down with the ground: whoever has them draws them here. */
  growth: { ready: number; draw: (h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => void } | null = null;

  constructor(private readonly land: Land, private readonly hands: Hands, private readonly figures: Figures) {
    this.seed = `field/${land.plan.id}/${land.plan.title}`;
    lend(this.seed, 'dale', land.ground);
    hands.lend(this.seed, 'dale', land.ground);
    this.store = new GroundStore(land.ground, this.seed, 'dale', hands);
    const c = document.createElement('canvas');
    c.width = Math.ceil(land.ground.w / TREAD);
    c.height = Math.ceil(land.ground.h / TREAD);
    this.tread = c.getContext('2d')!;
    const r = stream(91);
    for (let k = 0; k < 6; k++) {
      // The prints of a few men: specks, no two alike, and not a smear.
      const q = pad(9, 7) as HTMLCanvasElement;
      const g = q.getContext('2d')!;
      for (let i = 0; i < 6; i++) { g.fillStyle = r() < 0.72 ? '#8a7850' : '#56482f'; g.fillRect(Math.floor(r() * 8), Math.floor(r() * 6), r() < 0.4 ? 2 : 1, 1); }
      this.brush.push(q);
    }
  }
  close(): void { this.store.close(); this.plates.clear(); for (const l of this.lays.values()) { shut(l.body); shut(l.shade); } this.lays.clear(); }
  /** The browser has lost what was painted. Where feet have been is lost with it. */
  afresh(): void { this.store.clear(); this.plates.clear(); for (const l of this.lays.values()) { shut(l.body); shut(l.shade); } this.lays.clear(); this.rest = false; }
  /** Another battle, or the same one again. */
  clean(): void { this.tread.clearRect(0, 0, this.tread.canvas.width, this.tread.canvas.height); this.litter = []; this.cells.clear(); this.rest = false; }

  private static at(x: number, y: number): number { return Math.floor(y / CELL) * 512 + Math.floor(x / CELL); }
  private touch(x: number, y: number): number {
    const k = Still.at(x, y);
    const c = this.cells.get(k);
    if (c) c.dirty = true; else this.cells.set(k, { n: 0, dirty: true, at: -9 });
    return k;
  }
  /** Feet have been here: a point of the picture. */
  trod(x: number, y: number, id: number, hard: boolean): void {
    const g = this.tread;
    g.globalAlpha = hard ? 0.42 : 0.24;
    g.drawImage(this.brush[id % 6], x / TREAD - 4.5 + ((id >> 3) % 3) - 1, y / TREAD - 3.5);
    this.touch(x, y);
  }
  /** Something as large as a tree is to be laid here, or taken up. */
  change(x: number, y: number): void {
    const [w, up, low] = TREE_ROOM;
    for (let j = Math.floor((y - up) / CELL); j * CELL < y + low; j++) for (let i = Math.floor((x - w) / CELL); i * CELL < x + w; i++) { const k = j * 512 + i; const c = this.cells.get(k); if (c) c.n++; else this.cells.set(k, { n: 1, dirty: false, at: -9 }); }
  }
  /** An arrow has come down here, and stays. */
  stuck(x: number, y: number, dx: number): void {
    if (this.litter.length > 900) return;
    this.litter.push({ x, y, dx, laid: false, cell: this.touch(x, y) });
  }

  private lay(cx: number, cy: number, res: number): Lay | null {
    const key = `${res}/${cx}/${cy}`;
    const l = this.lays.get(key);
    if (l) { l.used = this.frame; return l; }
    const w = SIDE / res;
    this.hands.ask(`l${this.land.season}/${key}`, 2.5, () => ({ t: 'lay', seed: this.seed, size: 'dale', bare: false, patch: { x0: cx * w, y0: cy * w, w, res, season: this.land.season, seed: SCRUB_SEED, ways: this.land.roads, doors: [], yards: [], wild: this.land.wild, tilled: [] } }), d => {
      if (d.t !== 'laid') return;
      this.lays.set(key, { body: d.body, shade: d.shade, res, used: this.frame });
      if (this.lays.size > 40) { const [k, o] = [...this.lays].sort((a, b) => a[1].used - b[1].used)[0]; if (o.used < this.frame - 2) { shut(o.body); shut(o.shade); this.lays.delete(k); } }
    });
    this.lacking++;
    return null;
  }

  /** Draw it over the canvas, whose top left corner is the point (X, Y) of the ground at this scale. `t` is seconds of the battle. */
  draw(g: CanvasRenderingContext2D, scale: number, X: number, Y: number, moving: boolean, small: boolean, res: number, big: number, downs: readonly Down[], t: number): void {
    this.frame++;
    this.lacking = this.rough = 0;
    const [L, T] = [X / scale, Y / scale];
    const [R, B] = [L + g.canvas.width / scale, T + g.canvas.height / scale];
    const lr = scale < 0.55 ? 0.5 : scale < 1.35 || moving ? 1 : 2;
    const span = SIDE / lr;
    const land = (x0: number, y0: number, x1: number, y1: number, each: (l: Lay, x: number, y: number) => void) => {
      let s = '';
      for (let j = Math.max(0, Math.floor(y0 / span)); j * span < y1; j++) for (let i = Math.max(0, Math.floor(x0 / span)); i * span < x1; i++) { const l = this.lay(i, j, lr); s += l ? '1' : '0'; if (l) each(l, i * span, j * span); }
      return s;
    };
    // What has changed is laid again a square at a time.
    let given = 0;
    for (const c of this.cells.values()) if (c.dirty && (t - c.at > AGAIN || t < c.at) && given < 1) { given++; c.dirty = false; c.at = t; c.n++; }
    for (const d of downs) if (!d.laid && t - d.at > SETTLED) { d.laid = true; const py = this.land.high(d.x, d.y); const c = this.cells.get(this.touch(d.x, py))!; c.n++; }
    // The fallen are wanted at just this size before the ground is laid with them.
    let ready = 0;
    for (const d of downs) if (d.laid) { const p = this.figures.get(d.kit, 'lie', lies(d.face), res); if (p && p.res === res) ready++; }
    const winter = this.land.season === 3;
    const over = (h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => {
      h.lineCap = 'round';
      const wide = Math.max(1, 0.8 / scale);
      for (const [c, dy, k] of winter ? [['rgba(74,92,116,.2)', 0, 2.4], ['rgba(255,255,255,.3)', -2, 1.4]] as const : [['rgba(26,34,12,.26)', 0, 2.8], ['rgba(244,234,170,.24)', -2, 1.4]] as const) {
        h.save(); h.translate(0, dy * wide); h.strokeStyle = c; h.lineWidth = k * wide;
        for (const p of this.land.steps()) h.stroke(p);
        h.restore();
      }
      land(x0, y0, x1, y1, (l, x, y) => { if (l.shade) { h.globalAlpha = SHADE_ALPHA; h.drawImage(l.shade, x, y, span, span); h.globalAlpha = 1; } h.drawImage(l.body, x, y, span, span); });
      const c = this.tread.canvas;
      const [a, b] = [Math.max(0, Math.floor(x0 / TREAD) - 1), Math.max(0, Math.floor(y0 / TREAD) - 1)];
      const [w, k] = [Math.min(c.width - a, Math.ceil((x1 - x0) / TREAD) + 3), Math.min(c.height - b, Math.ceil((y1 - y0) / TREAD) + 3)];
      // However many have gone over it, the ground still shows through.
      if (this.cells.size && w > 0 && k > 0) { h.globalAlpha = 0.5; h.drawImage(c, a, b, w, k, a * TREAD, b * TREAD, w * TREAD, k * TREAD); h.globalAlpha = 1; }
      this.arrows(h, x0, y0, x1, y1, scale);
      this.dead(h, x0, y0, x1, y1, res, big, downs);
      this.growth?.draw(h, x0, y0, x1, y1);
    };
    const sign = (x0: number, y0: number, x1: number, y1: number) => {
      let s = `${this.store.sign(x0, y0, x1, y1)}${land(x0, y0, x1, y1, () => undefined)}`;
      for (let j = Math.floor((y0 - 34) / CELL); j * CELL < y1 + 34; j++) for (let i = Math.floor((x0 - 34) / CELL); i * CELL < x1 + 34; i++) { const c = this.cells.get(j * 512 + i); if (c?.n) s += `/${c.n}`; }
      return `${s}!${ready}!${this.growth?.ready ?? 0}`;
    };
    const fitted = !moving && g.canvas.width * g.canvas.height < 7e6;
    if (fitted && this.rest && (this.rest = this.store.draw(null, scale, this.land.season, L, T, R, B, moving, small))) {
      this.plates.draw(g, scale, X, Y, sign, (h, ...q) => { this.store.lay(h, ...q); over(h, ...q); });
      g.setTransform(scale, 0, 0, scale, -X, -Y);
    } else {
      this.rest = this.store.draw(g, scale, this.land.season, L, T, R, B, moving, small);
      over(g, L, T, R, B);
    }
    this.lacking += this.store.lacking;
    this.rough = this.store.rough;
  }
  private arrows(h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, scale: number): void {
    if (!this.litter.length || scale < 0.3) return;
    h.lineCap = 'butt';
    for (const [c, w, n] of [['#4b3a24', 0.95, 7], ['#e9e2cf', 1.25, 2.6]] as const) {
      h.strokeStyle = c; h.lineWidth = w; h.beginPath();
      for (const a of this.litter) if (a.x > x0 - 10 && a.x < x1 + 10 && a.y > y0 - 4 && a.y < y1 + 12) { const u = 0.5 + hash(Math.round(a.x), 3) * 0.3; h.moveTo(a.x - a.dx * u * 7, a.y - 7 * 0.72); h.lineTo(a.x - a.dx * u * (7 - n), a.y - (7 - n) * 0.72); }
      h.stroke();
    }
  }
  private dead(h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, res: number, k: number, downs: readonly Down[]): void {
    const near: [Down, number][] = [];
    for (const d of downs) if (d.laid && d.x > x0 - 34 && d.x < x1 + 34) { const y = this.land.high(d.x, d.y); if (y > y0 - 34 && y < y1 + 34) near.push([d, y]); }
    near.sort((a, b) => a[1] - b[1]);
    for (const [d, y] of near) {
      const p = this.figures.get(d.kit, 'lie', lies(d.face), res);
      if (!p) continue;
      const { room: r } = p;
      h.globalAlpha = SHADE_ALPHA; h.drawImage(p.shade, 0, (d.id % FACES) * p.sh, p.sw, p.sh, d.x - r.left * k, y - r.top * k, (p.sw * k) / p.dim, (p.sh * k) / p.dim);
      h.globalAlpha = 1; h.drawImage(p.body, 0, (d.id % FACES) * p.h, p.w, p.h, d.x - r.half * k, y - r.up * k, (p.w * k) / p.res, (p.h * k) / p.res);
    }
  }
}
/** Lying down, four ways do for sixteen. */
export const lies = (face: number): number => (face & 12) + 1;
