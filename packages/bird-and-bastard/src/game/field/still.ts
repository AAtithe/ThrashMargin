/**
 * All of a field that does not stir: the painted ground, the scrub on it, the grass as it is trodden to earth, the arrows
 * that have come down, and the fallen, who lie where they fell. It is fitted to the screen in tiles (plates.ts); prints,
 * arrows and the fallen are laid on top of the tiles as they come, and a tile is painted afresh only when a tree in it is.
 */
import { TREE_ROOM } from '../growing';
import { SHADE_ALPHA } from '../kit';
import { pad, type Painted } from '../pad';
import { SIDE } from '../patch';
import { RANK, type Hands } from '../hands';
import { noise } from '../ground';
import { hash } from '../people';
import { Plates } from '../plates';
import { GroundStore } from '../groundStore';
import { shut } from '../sprites';
import { FACES, type Figures } from './figures';
import { SCRUB_SEED, type Land } from './land';
import type { Down } from './ranks';

/** The world is a quarter of its size on the sheet that keeps where feet have been. */
const TREAD = 4;
/** Pixels of the ground to a square that is looked at by itself for whether what grows in it has changed. */
const CELL = 192;
/** Seconds between one laying of what has come down and the next. */
const AGAIN = 1.4;
/** Pixels to a small square of worn ground, how often it can be trodden, and how much of the bare earth shows. */
const BARE = 14;
const MOST = 9;
const SEEN = 0.55;
/** Nearer than this a print can be seen to be one, and what colour it is. */
const CLOSE = 0.45;
const PRINT = 'rgba(66,51,30,.42)';
const SETTLED = 1.15;

interface Shaft { x: number; y: number; dx: number }
interface Lay { body: Painted; shade: Painted | null; res: number; used: number }
export class Still {
  readonly store: GroundStore;
  private readonly plates = new Plates(true);
  private rest = false;
  /** The size at which what lies on the ground was last all there. */
  private shown = 0;
  private readonly lays = new Map<string, Lay>();
  private readonly tread: CanvasRenderingContext2D;
  private readonly damp: HTMLCanvasElement;
  private readonly step: HTMLCanvasElement;
  /** How often what grows in each square has changed. */
  private readonly cells = new Map<number, number>();
  /** All of the ground, small: it stands in for whatever of it is not yet painted. */
  private small: Painted | null = null;
  private litter: Shaft[] = [];
  /** Prints and arrows not yet laid. They go down together, a second or two's worth at once, on top of the tiles as they are. */
  private prints: { x: number; y: number; n: number; hard: boolean }[] = [];
  private fresh: Shaft[] = [];
  private at = 0;
  /** How much each small square of the picture has been trodden: past a point it is as bare as it will be. */
  private readonly worn: Uint8Array;
  private readonly across: number;
  private frame = 0;
  private readonly seed: string;
  lacking = 0;
  rough = 0;
  /** The machine is slow: worn ground is laid again less often. */
  slow = false;
  /** The trees and hedges that nobody is near, which may be laid down with the ground: whoever has them draws them here. */
  growth: { /** How many of them there are in a piece of the ground whose pictures are not yet at the size they are wanted. */ rough: (x0: number, y0: number, x1: number, y1: number) => number; draw: (h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => void } | null = null;

  constructor(private readonly land: Land, private readonly hands: Hands, private readonly figures: Figures) {
    this.seed = `field/${land.plan.id}/${land.plan.title}`;
    const { stones } = land.ground;
    const own = stones.length;
    stones.push(...land.strewn);
    hands.lend(this.seed, 'dale', land.ground);
    stones.length = own;
    this.store = new GroundStore(land.ground, this.seed, 'dale', hands);
    this.store.together = true;
    const [w, h] = [320, Math.round((320 * land.ground.h) / land.ground.w)];
    hands.order(`small/${this.seed}`, RANK.draft, () => ({ t: 'land', seed: this.seed, size: 'dale', land: { season: land.season, w, h } }), d => { if (d.t !== 'square') return; if (this.closed) shut(d.c); else this.small = d.c; });
    const c = document.createElement('canvas');
    c.width = Math.ceil(land.ground.w / TREAD);
    c.height = Math.ceil(land.ground.h / TREAD);
    this.tread = c.getContext('2d')!;
    this.across = Math.ceil(land.ground.w / BARE) + 1;
    this.worn = new Uint8Array(this.across * (Math.ceil(land.ground.h / BARE) + 1));
    // The wet of a print is soft, and is all that is kept on the sheet, which is too coarse for more; the print itself is drawn.
    const soft = (w: number, h: number, a: number) => {
      const b = pad(w, h) as HTMLCanvasElement;
      const q = b.getContext('2d')!;
      q.scale(1, h / w);
      const m = q.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      const c = land.ground.ebb ? '98,80,54' : '124,102,64';
      m.addColorStop(0, `rgba(${c},${a})`); m.addColorStop(0.45, `rgba(${c},${a * 0.62})`); m.addColorStop(1, `rgba(${c},0)`);
      q.fillStyle = m; q.fillRect(0, 0, w, w);
      return b;
    };
    this.damp = soft(18, 14, 0.13);
    this.step = soft(11, 9, land.ground.ebb ? 0.5 : 0.3);
    this.wade();
  }
  private closed = false;
  close(): void { this.closed = true; if (this.small) shut(this.small); this.small = null; this.store.close(); this.plates.clear(); for (const l of this.lays.values()) { shut(l.body); shut(l.shade); } this.lays.clear(); }
  /** The browser has lost what was painted. Where feet have been is lost with it. */
  afresh(): void { this.store.clear(); this.plates.clear(); for (const l of this.lays.values()) { shut(l.body); shut(l.shade); } this.lays.clear(); this.shown = 0; this.rest = false; this.puffs = null; }
  /** Another battle, or the same one again. */
  clean(): void { this.tread.clearRect(0, 0, this.tread.canvas.width, this.tread.canvas.height); this.litter = []; this.fresh = []; this.prints = []; this.worn.fill(0); this.cells.clear(); this.plates.clear(); this.rest = false; this.wade(); }
  /** The ways down to the fords were worn long before today: wet and darker for the most part, and pocked with the prints of whoever went last. */
  private wade(): void {
    const g = this.tread;
    g.globalAlpha = 1;
    this.pocks.clear();
    let n = 0;
    for (const [x, y] of this.land.approaches()) {
      const py = this.land.high(x, y);
      g.drawImage(this.damp, x / TREAD - 9, py / TREAD - 7);
      this.pock(x, py, n);
      n++;
    }
  }
  private readonly pocks = new Map<number, Path2D>();
  /** One print, kept to be drawn whenever its piece of ground is. */
  private pock(x: number, y: number, n: number): void {
    const key = Math.floor(y / 256) * 256 + Math.floor(x / 256);
    let p = this.pocks.get(key);
    if (!p) this.pocks.set(key, (p = new Path2D()));
    Still.print(p, x, y, n);
  }
  private static print(p: Path2D, x: number, y: number, n: number): void { const a = (hash(n, 3) - 0.5) * 0.9; const r = 1.3 + hash(n, 5) * 0.5; p.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); p.ellipse(x, y, r, r * 0.48, a, 0, 6.3); }

  /** Feet have been here: a point of the picture. */
  trod(x: number, y: number, id: number, hard: boolean): void {
    const k = Math.floor(y / BARE) * this.across + Math.floor(x / BARE);
    // No two squares wear alike, or a company would leave a carpet behind it.
    if (this.worn[k] >= MOST * (0.1 + hash(k, 7) * 0.7 + Math.max(0, noise(x * 0.011, y * 0.014) - 0.25) * 1.3)) return;
    this.worn[k] += hard ? 2 : 1;
    this.prints.push({ x: x + ((id >> 3) % 3) * 4 - 4, y, n: id, hard });
  }
  /** Something as large as a tree is to be laid here, or taken up. */
  change(x: number, y: number): void {
    const [w, up, low] = TREE_ROOM;
    for (let j = Math.floor((y - up) / CELL); j * CELL < y + low; j++) for (let i = Math.floor((x - w) / CELL); i * CELL < x + w; i++) { const k = j * 512 + i; this.cells.set(k, (this.cells.get(k) ?? 0) + 1); }
  }
  /** An arrow has come down here, and stays. */
  stuck(x: number, y: number, dx: number): void { if (this.litter.length + this.fresh.length < 900) this.fresh.push({ x, y, dx }); }

  /** Lay down whatever has come since the last time. */
  private settle(downs: readonly Down[], t: number, res: number, big: number, scale: number): void {
    const due = this.prints.length > 1500 || t < this.at || t - this.at > (this.slow ? 3 : AGAIN);
    // One who has fallen lies with the ground as soon as there is a picture of him that fits.
    const lain = downs.filter(d => !d.laid && t - d.at > SETTLED && (!res || this.figures.get(d.kit, 'lie', lies(d.face), res)?.res === res));
    if (!due && !lain.length) return;
    for (const d of lain) d.laid = true;
    // Wet sand closes over a print, and shows every one of them: they are let mark it less.
    const faint = this.land.ground.ebb ? 0.5 : 1;
    const prints = due ? this.prints : [];
    const fresh = due ? this.fresh : [];
    if (due) { this.at = t; this.prints = []; this.fresh = []; this.litter.push(...fresh); }
    const { tread } = this;
    for (const p of prints) { tread.globalAlpha = (p.hard ? 0.42 : 0.24) * faint; tread.drawImage(this.step, p.x / TREAD - 5.5, p.y / TREAD - 4.5); if (p.n % 3 === 0) this.pock(p.x, p.y, p.n); }
    if (!res) return;
    this.plates.more((h, x0, y0, x1, y1) => {
      let any = false;
      const near = prints.filter(p => p.x > x0 - 24 && p.x < x1 + 24 && p.y > y0 - 20 && p.y < y1 + 20);
      if (near.length) {
        any = true;
        for (const p of near) { h.globalAlpha = (p.hard ? 0.42 : 0.24) * SEEN * faint; h.drawImage(this.step, p.x - 5.5 * TREAD, p.y - 4.5 * TREAD, 11 * TREAD, 9 * TREAD); }
        h.globalAlpha = 1;
        if (scale > CLOSE) { const q = new Path2D(); for (const p of near) if (p.n % 3 === 0) Still.print(q, p.x, p.y, p.n); h.fillStyle = PRINT; h.fill(q); }
      }
      const within = (q: { x: number }, y: number) => q.x > x0 - 60 && q.x < x1 + 60 && y > y0 - 60 && y < y1 + 60;
      if (fresh.some(a => within(a, a.y))) { any = true; this.arrows(h, x0, y0, x1, y1, scale, fresh); }
      if (lain.some(d => within(d, this.land.high(d.x, d.y)))) { any = true; this.dead(h, x0, y0, x1, y1, res, big, lain); }
      return any;
    });
  }

  /** The same, while nothing is being drawn. */
  lie(downs: readonly Down[], t: number): void { if (this.prints.length > 1500) { this.settle(downs, t, 0, 1, 1); this.plates.clear(); } }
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

  /**
   * Have it ready for a canvas whose top left corner is the point (X, Y) of the ground at this scale. `t` is seconds of the
   * battle. Says whether it is all in tiles, which are then still to be laid; otherwise it has been drawn the long way.
   */
  ready(g: CanvasRenderingContext2D, scale: number, X: number, Y: number, moving: boolean, small: boolean, res: number, big: number, downs: readonly Down[], t: number): boolean {
    this.frame++;
    this.lacking = this.rough = 0;
    const [L, T] = [X / scale, Y / scale];
    const [R, B] = [L + g.canvas.width / scale, T + g.canvas.height / scale];
    const lr = scale < 0.55 ? 0.5 : scale < 1.35 || moving ? 1 : 2;
    // What lies on the ground comes all at once, and not square by square: until all of it is there at one size, it is shown at the last that was.
    const wide0 = SIDE / lr;
    const round = (out: number, each: (i: number, j: number) => void) => { for (let j = Math.max(0, Math.floor((T - out) / wide0)); j * wide0 < Math.min(B + out, this.land.ground.h); j++) for (let i = Math.max(0, Math.floor((L - out) / wide0)); i * wide0 < Math.min(R + out, this.land.ground.w); i++) each(i, j); };
    let [all, n] = [true, 0];
    round(0, (i, j) => { n++; if (!this.lay(i, j, lr)) all = false; });
    if (all) { this.shown = lr; if (n < 16) { const was = this.lacking; round(wide0 / 2, (i, j) => this.lay(i, j, lr)); this.lacking = was; } }
    const use = this.shown;
    const span = SIDE / (use || lr);
    const find = (i: number, j: number): Lay | null => { if (use === lr) return this.lay(i, j, lr); const l = this.lays.get(`${use}/${i}/${j}`); if (l) l.used = this.frame; return l ?? null; };
    const land = (x0: number, y0: number, x1: number, y1: number, each: (l: Lay, x: number, y: number) => void) => {
      let s = `${use}`;
      if (!use) return s;
      for (let j = Math.max(0, Math.floor(y0 / span)); j * span < y1; j++) for (let i = Math.max(0, Math.floor(x0 / span)); i * span < x1; i++) { const l = find(i, j); s += l ? '1' : '0'; if (l) each(l, i * span, j * span); }
      return s;
    };
    this.settle(downs, t, res, big, scale);
    // The fallen are wanted at just this size before the ground is laid with them.
    // Asked of each tile by itself: when one picture comes, only the tiles it is on are painted again.
    const wanting: { x: number; y: number }[] = [];
    for (const d of downs) if (d.laid && d.x > L - 40 && d.x < R + 40) { const p = this.figures.get(d.kit, 'lie', lies(d.face), res); if (p?.res !== res) wanting.push({ x: d.x, y: this.land.high(d.x, d.y) }); }
    const winter = this.land.season === 3;
    const over = (h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => {
      h.lineCap = 'round';
      const wide = Math.max(1, 0.8 / scale);
      for (const [c, dy, k] of winter ? [['rgba(52,42,22,.24)', 0, 2.6], ['rgba(250,246,226,.24)', -2, 1.4]] as const : [['rgba(26,34,12,.26)', 0, 2.8], ['rgba(244,234,170,.24)', -2, 1.4]] as const) {
        h.save(); h.translate(0, dy * wide); h.strokeStyle = c; h.lineWidth = k * wide;
        for (const p of this.land.steps(x0, y0, x1, y1)) h.stroke(p);
        h.restore();
      }
      land(x0, y0, x1, y1, (l, x, y) => { if (l.shade) { h.globalAlpha = SHADE_ALPHA; h.drawImage(l.shade, x, y, span, span); h.globalAlpha = 1; } h.drawImage(l.body, x, y, span, span); });
      const c = this.tread.canvas;
      const [a, b] = [Math.max(0, Math.floor(x0 / TREAD) - 1), Math.max(0, Math.floor(y0 / TREAD) - 1)];
      const [w, k] = [Math.min(c.width - a, Math.ceil((x1 - x0) / TREAD) + 3), Math.min(c.height - b, Math.ceil((y1 - y0) / TREAD) + 3)];
      // However many have gone over it, the ground still shows through.
      if (w > 0 && k > 0) { h.globalAlpha = SEEN; h.drawImage(c, a, b, w, k, a * TREAD, b * TREAD, w * TREAD, k * TREAD); h.globalAlpha = 1; }
      if (scale > CLOSE) { h.fillStyle = PRINT; for (let j = Math.floor((y0 - 4) / 256); j * 256 < y1 + 4; j++) for (let i = Math.floor((x0 - 4) / 256); i * 256 < x1 + 4; i++) { const p = this.pocks.get(j * 256 + i); if (p) h.fill(p); } }
      this.arrows(h, x0, y0, x1, y1, scale, this.litter);
      this.dead(h, x0, y0, x1, y1, res, big, downs);
      this.ends(h, x0, y0, x1, y1);
      // Early in the morning or late, over the sands: a low sun, and warm.
      if (this.land.ground.ebb) { h.globalCompositeOperation = 'multiply'; h.fillStyle = '#fbf0dc'; h.fillRect(x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2); h.globalCompositeOperation = 'source-over'; }
      this.growth?.draw(h, x0, y0, x1, y1);
    };
    const sign = (x0: number, y0: number, x1: number, y1: number) => {
      let s = `${this.store.sign(x0, y0, x1, y1)}${land(x0, y0, x1, y1, () => undefined)}`;
      for (let j = Math.floor((y0 - 34) / CELL); j * CELL < y1 + 34; j++) for (let i = Math.floor((x0 - 34) / CELL); i * CELL < x1 + 34; i++) { const n = this.cells.get(j * 512 + i); if (n) s += `/${n}`; }
      let lack = this.growth?.rough(x0, y0, x1, y1) ?? 0;
      for (const d of wanting) if (d.x > x0 - 34 && d.x < x1 + 34 && d.y > y0 - 34 && d.y < y1 + 34) lack++;
      return lack ? `${s}!${lack}` : s;
    };
    const fitted = !this.less && !moving && g.canvas.width * g.canvas.height < 7e6;
    if (fitted && this.rest && (this.rest = this.store.draw(null, scale, this.land.season, L, T, R, B, moving, small))) {
      this.plates.ready(g.canvas, scale, X, Y, sign, (h, ...q) => { this.past(h, q[0] - 1, q[1] - 1, q[2] + 1, q[3] + 1); this.store.lay(h, ...q); over(h, ...q); this.mist(h, ...q); });
      this.rough = this.store.rough;
      this.lacking += this.store.lacking;
      return true;
    } else {
      this.past(g, L, T, R, B);
      this.under(g);
      this.rest = this.store.draw(g, scale, this.land.season, L, T, R, B, moving, small);
      over(g, L, T, R, B);
      this.mist(g, L, T, R, B);
    }
    this.lacking += this.store.lacking;
    this.rough = this.store.rough;
    return false;
  }
  /** The field lies in the mist of an early morning, and its edges are lost in it: for a screen of another shape than the ground, with all of it in view. */
  misty = false;
  /** There is no room to keep it fitted to the screen as well. */
  less = false;
  /** What there is past the ground: mist, paler close by and darker the further off, as it is where nobody has lit it. */
  private past(h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
    const near = beyond(this.land.season);
    h.fillStyle = near;
    h.fillRect(x0, y0, x1 - x0, y1 - y0);
    const { w, h: tall } = this.land.ground;
    if (!this.misty || (x0 >= 0 && y0 >= 0 && x1 <= w && y1 <= tall)) return;
    const far = this.land.season === 3 ? '#8d999f' : '#66747a';
    const deep = tall * 0.42;
    for (const [on, a, b] of [[y0 < 0, [0, 0], [0, -deep]], [y1 > tall, [0, tall], [0, tall + deep]], [x0 < 0, [0, 0], [-deep, 0]], [x1 > w, [w, 0], [w + deep, 0]]] as const) {
      if (!on) continue;
      const g = h.createLinearGradient(a[0], a[1], b[0], b[1]);
      g.addColorStop(0, near); g.addColorStop(0.3, near); g.addColorStop(1, far);
      h.fillStyle = g;
      if (b[1] < 0) h.fillRect(x0, y0, x1 - x0, -y0); else if (b[1] > tall) h.fillRect(x0, tall, x1 - x0, y1 - tall); else if (b[0] < 0) h.fillRect(x0, y0, -x0, y1 - y0); else h.fillRect(w, y0, x1 - w, y1 - y0);
    }
  }
  /** The ground does not stop short under the mist, where the line of it would show through, but pales into what lies past it. */
  private ends(h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
    if (!this.misty) return;
    const { w, h: tall } = this.land.ground;
    const deep = tall * 0.12;
    const near = beyond(this.land.season);
    for (const [on, a, b] of [[x0 < deep, [0, 0], [deep, 0]], [x1 > w - deep, [w, 0], [w - deep, 0]], [y1 > tall - deep, [0, tall], [0, tall - deep]]] as const) {
      if (!on) continue;
      const g = h.createLinearGradient(a[0], a[1], b[0], b[1]);
      g.addColorStop(0, near); g.addColorStop(0.35, `${near}aa`); g.addColorStop(1, `${near}00`);
      h.fillStyle = g;
      h.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), a[1] ? w : deep, a[1] ? deep : tall);
    }
  }
  /** What the ground is like, softly, until it is there. */
  private under(h: CanvasRenderingContext2D): void {
    const { w, h: tall } = this.land.ground;
    if (this.small) { h.drawImage(this.small, 0, 0, w, tall); return; }
    h.fillStyle = this.land.season === 3 ? '#969373' : this.land.ground.ebb ? '#8d8a66' : '#5c6f3d';
    h.fillRect(0, 0, w, tall);
  }
  private banks: { x: number; y: number; r: number; k: number; dark: boolean }[] | null = null;
  private puffs: HTMLCanvasElement[] | null = null;
  /** Banks of it along every side, lying over the edge of the grass and thinning inward, and more of them further out, each lighter above than below. */
  private mist(h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
    if (!this.misty) return;
    const { w, h: tall } = this.land.ground;
    const unit = tall * 0.05;
    // As far in as the furthest of it reaches: any nearer, and it would stop dead at the edge of a tile.
    if (x0 > unit * 4.4 && y0 > unit * 3.2 && x1 < w - unit * 4.4 && y1 < tall - unit * 3.2) return;
    if (!this.banks) {
      const all = (this.banks = []) as NonNullable<Still['banks']>;
      const row = (long: number, at: (u: number, out: number) => [number, number], foot: number, seed: number) => {
        for (let layer = 0; layer < 7; layer++) for (let i = -2; i * unit * 0.8 < long + unit * 2; i++) {
          const [a, b, c] = [hash(i * 7 + layer, seed), hash(i * 11 + layer, seed + 1), hash(i * 13 + layer, seed + 2)];
          const [x, y] = at((i + a) * unit * 0.8, foot + (layer * 1.5 + (b - 0.5) * 1.1) * unit);
          all.push({ x, y, r: unit * (1 + c * 0.9 + layer * 0.25), k: layer ? 0.3 + a * 0.3 : 0.75, dark: layer > 1 && b > 0.62 });
        }
      };
      row(w, (u, o) => [u, tall + o], 0.35, 31);
      // Along the head there is a sky already, painted with the ground: this only carries it on.
      row(w, (u, o) => [u, -o], 0.1, 47);
      row(tall, (u, o) => [-o, u], 0.35, 59);
      row(tall, (u, o) => [w + o, u], 0.35, 71);
    }
    const tint = this.land.season === 3 ? ['226,233,236', '150,162,169'] : ['205,214,216', '112,126,132'];
    this.puffs ??= tint.map(c => {
      const b = pad(128, 80) as HTMLCanvasElement;
      const q = b.getContext('2d')!;
      q.scale(1, 80 / 128);
      const m = q.createRadialGradient(64, 56, 4, 64, 64, 64);
      m.addColorStop(0, `rgba(${c},.85)`); m.addColorStop(0.45, `rgba(${c},.5)`); m.addColorStop(0.8, `rgba(${c},.13)`); m.addColorStop(1, `rgba(${c},0)`);
      q.fillStyle = m; q.fillRect(0, 0, 128, 128);
      return b;
    });
    for (const b of this.banks) {
      const [rx, ry] = [b.r * 1.9, b.r * 1.2];
      if (b.x + rx < x0 || b.x - rx > x1 || b.y + ry < y0 || b.y - ry > y1) continue;
      h.globalAlpha = b.k;
      h.drawImage(this.puffs[b.dark ? 1 : 0], b.x - rx, b.y - ry, rx * 2, ry * 2);
    }
    h.globalAlpha = 1;
  }

  /** Pieces of the canvas with something new on them since they were last laid. */
  *changed(): Generator<[number, number]> { for (const { t, x, y } of this.plates.now) if (t.fresh) yield [x, y]; }
  spread(g: CanvasRenderingContext2D, want?: (x: number, y: number, w: number, h: number) => boolean): void { this.plates.lay(g, want); }
  private arrows(h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, scale: number, of: readonly Shaft[]): void {
    if (!of.length || scale < 0.3) return;
    h.lineCap = 'butt';
    for (const [c, w, n] of [['#4b3a24', 0.95, 7], ['#e9e2cf', 1.25, 2.6]] as const) {
      h.strokeStyle = c; h.lineWidth = w; h.beginPath();
      for (const a of of) if (a.x > x0 - 10 && a.x < x1 + 10 && a.y > y0 - 4 && a.y < y1 + 12) { const u = 0.5 + hash(Math.round(a.x), 3) * 0.3; h.moveTo(a.x - a.dx * u * 7, a.y - 7 * 0.72); h.lineTo(a.x - a.dx * u * (7 - n), a.y - (7 - n) * 0.72); }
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
/** What lies past the end of the ground: mist, where it begins. */
const beyond = (season: number): string => (season === 3 ? '#c4cdd1' : '#a9b4ba');
/** Lying down, four ways do for sixteen. */
export const lies = (face: number): number => (face & 12) + 1;
