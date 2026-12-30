/**
 * The painted ground, held as squares: asked of the workers as they come into view, nearest the middle
 * first, and the least used dropped past a budget, so memory follows the screen and not the map.
 *
 * There are three sizes of square. Close to, or on a sharp screen, each covers 256 pixels of the world at two pixels
 * to one; further off, 512 at one to one; and from far off, 512 at two to one, brought down from the second kind by the
 * worker. While one kind is being painted another is shown if it is there, and where there is nothing at all, a draft: one
 * point in sixteen, which is ready almost at once.
 *
 * When the season turns, last season's squares stay up until this season's are all ready for the whole view, and the
 * one then fades into the other. The fade runs on the page's own clock: it is a change of picture, not a movement,
 * and must finish even when the player has motion turned off or the game is paused. Everything else that turns with the
 * year takes its time from here (`turn`), so the picture is never of two seasons at once.
 */
import type { Painted } from './pad';
import { CHUNK } from './patch';
import type { MapSize } from '../sim/types';
import type { Ground } from './ground';
import { RANK, type Hands } from './hands';
import { shut } from './sprites';

type Kind = 'near' | 'mid' | 'far';
/** Pixels of the world along a side. */
const SPAN: Record<Kind, number> = { near: CHUNK / 2, mid: CHUNK, far: CHUNK };
/** Against a square of the usual size, how much each holds. */
const COST: Record<Kind, number> = { near: 1, mid: 1, far: 0.25 };
const INSTEAD: Record<Kind, readonly Kind[]> = { near: ['mid', 'far'], mid: ['far', 'near'], far: ['near', 'mid'] };
interface Square { kind: Kind; /** Changes with its picture. */ n: number; canvas: Painted | null; season: number; used: number; /** When it was first there to be shown. */ at: number; next?: Painted; nextSeason?: number; draft?: Painted }
/** Past this many small squares in the view, the large ones are used. */
const MOST = 48;
/** Milliseconds for all of the dale to go from one season to the next, the part of it in which the ground does, and how long a slow machine is waited for before it starts. */
const TURN = 5200;
const GROUND = 0.5;
const PATIENCE = 6000;
/** How far beyond the view squares are made ready. */
const AHEAD = 110;
/** Milliseconds for a square just painted to come up over what stood in for it. */
const APPEAR = 200;

export class GroundStore {
  private readonly squares = new Map<string, Square>();
  private frame = 0;
  private season = -1;
  private turned = 0;
  private fading = 0;
  /** How far the dale has gone from last season to this, 0 to 1. */
  turn = 1;
  private closed = false;
  /** The first view comes up all at once, out of its drafts, and not a square here and a square there. */
  together = false;
  private opened = 0;
  /** Squares of the view for which there is nothing yet, and those still to be finished. */
  lacking = 0;
  rough = 0;
  private count = 0;
  /** The kind of square the view was last drawn with. */
  private kind: Kind = 'mid';

  constructor(private readonly ground: Ground, private readonly seed: string, private readonly size: MapSize, private readonly hands: Hands) {}

  close(): void { this.closed = true; this.clear(); }
  clear(): void {
    for (const q of this.squares.values()) this.empty(q);
    this.squares.clear();
  }
  private empty(q: Square): void { shut(q.canvas); shut(q.next); shut(q.draft); }

  private ask(kind: Kind, cx: number, cy: number, season: number, rank: number, draft = false): void {
    const key = `${kind}/${cx}/${cy}`;
    this.hands.ask(`g${draft ? 'd' : ''}${season}/${key}`, rank, () => ({ t: 'ground', seed: this.seed, size: this.size, maker: this.ground.map.maker, season, cx, cy, res: kind === 'near' ? 2 : 1, half: kind === 'far' && !draft, draft }), d => {
      if (d.t !== 'square') return;
      if (this.closed) { shut(d.c); return; }
      let q = this.squares.get(key);
      if (draft) {
        // Come too late to be of use.
        if (q) { shut(d.c); return; }
        this.squares.set(key, { kind, n: 0, canvas: null, season, used: this.frame, at: 0, draft: d.c });
      } else {
        if (!q) this.squares.set(key, (q = { kind, n: 0, canvas: null, season, used: this.frame, at: 0 }));
        if (!q.canvas) { q.canvas = d.c; q.season = season; q.at = performance.now(); }
        else if (q.season !== season) { shut(q.next); q.next = d.c; q.nextSeason = season; }
        else { shut(q.canvas); q.canvas = d.c; }
        q.n = ++this.count;
      }
    });
  }

  /** Squares of one kind that touch the view. */
  private cells(kind: Kind, l: number, t: number, r: number, b: number): [number, number, number, number] {
    const s = SPAN[kind];
    return [
      Math.max(0, Math.floor(l / s)), Math.max(0, Math.floor(t / s)),
      Math.min(Math.ceil(this.ground.w / s) - 1, Math.floor(r / s)), Math.min(Math.ceil(this.ground.h / s) - 1, Math.floor(b / s)),
    ];
  }

  /**
   * Draw what is ready in the view, and ask for what is not. While the view is `moving` in or out nothing finer than a
   * draft is asked for where something will do; a `lean` machine holds fewer squares. Without a canvas nothing is drawn, and the rest is
   * done all the same. Returns whether all of it is there and none of it changing, so that `lay` could draw it as well.
   */
  draw(g: CanvasRenderingContext2D | null, scale: number, season: number, l: number, t: number, r: number, b: number, moving = false, lean = false): boolean {
    this.frame++;
    const now = performance.now();
    if (season !== this.season) { this.turn = this.season < 0 ? 1 : 0; this.season = season; this.turned = now; this.fading = 0; }
    const [sx0, sy0, sx1, sy1] = this.cells('near', l, t, r, b);
    const kind: Kind = this.kind = scale > 1.3 && (sx1 - sx0 + 1) * (sy1 - sy0 + 1) <= MOST ? 'near' : scale < 0.62 ? 'far' : 'mid';
    const s = SPAN[kind];
    const [x0, y0, x1, y1] = this.cells(kind, l, t, r, b);
    const show: [Square, number, number][] = [];
    let missing = 0;
    let waiting = 0;
    this.lacking = this.rough = 0;
    const mx = (l + r) / 2 / s - 0.5;
    const my = (t + b) / 2 / s - 0.5;
    /** Whether the whole of a square's ground is covered by squares of another kind. */
    const covered = (cx: number, cy: number) => INSTEAD[kind].some(o => {
      const [a0, b0, a1, b1] = this.cells(o, Math.max(l, cx * s), Math.max(t, cy * s), Math.min(r, (cx + 1) * s - 1), Math.min(b, (cy + 1) * s - 1));
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) { const q = this.squares.get(`${o}/${i}/${j}`); if (!q?.canvas) return false; }
      return a1 >= a0 && b1 >= b0;
    });
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const q = this.squares.get(`${kind}/${cx}/${cy}`);
      const far = Math.min(0.99, Math.hypot(cx - mx, cy - my) * 0.04);
      if (q) { q.used = this.frame; show.push([q, cx, cy]); }
      const ready = q?.canvas && (q.season === season || q.nextSeason === season);
      if (!q?.canvas || now - q.at < APPEAR) missing++;
      if (q?.canvas && !ready) waiting++;
      if (ready) continue;
      this.rough++;
      const some = !!q || covered(cx, cy);
      if (!some) { this.lacking++; this.ask(kind, cx, cy, season, RANK.draft + far, true); }
      if (!moving || !some) this.ask(kind, cx, cy, season, (q?.canvas ? RANK.better : RANK.ground) + far);
    }
    const cost = (q: Square) => COST[q.kind] * (q.next ? 2 : 1);
    // Squares of a megabyte each: so many screens of them, and never so few that a turn of the season cannot be held.
    const inView = (x1 - x0 + 1) * (y1 - y0 + 1) * COST[kind];
    const budget = lean ? Math.max(10, Math.ceil(inView * (waiting || this.turn < 1 ? 2.1 : 1.5))) : Math.max(20, Math.ceil(inView * 2.5));
    // What is about to come into view is painted while there is time, and as far as there is room to hold it: more, and it would be dropped and painted again for ever.
    if (!moving) {
      let room = budget - inView * (waiting ? 2 : 1);
      const [a0, b0, a1, b1] = this.cells(kind, l - AHEAD, t - AHEAD, r + AHEAD, b + AHEAD);
      for (let cy = b0; cy <= b1; cy++) for (let cx = a0; cx <= a1; cx++) {
        if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) continue;
        if ((room -= COST[kind]) < 0) continue;
        const q = this.squares.get(`${kind}/${cx}/${cy}`);
        if (q) q.used = this.frame - 1;
        if (!q?.canvas || (q.season !== season && q.nextSeason !== season)) this.ask(kind, cx, cy, season, RANK.ahead);
      }
    }
    if (missing && g) {
      // Squares of another size stand in, if they are there: a little soft, or a little too fine.
      for (const o of [...INSTEAD[kind]].reverse()) {
        const [a0, b0, a1, b1] = this.cells(o, l, t, r, b);
        const os = SPAN[o];
        for (let cy = b0; cy <= b1; cy++) for (let cx = a0; cx <= a1; cx++) {
          const q = this.squares.get(`${o}/${cx}/${cy}`);
          if (q?.canvas) { q.used = this.frame; g.drawImage(q.canvas, cx * os, cy * os, os + 0.5, os + 0.5); }
        }
      }
    }
    if (!this.fading && (!waiting || now - this.turned > PATIENCE)) this.fading = now;
    if (this.fading) this.turn = Math.max(this.turn, Math.min(1, (now - this.fading) / TURN));
    const k = this.fading ? Math.min(1, (now - this.fading) / (TURN * GROUND)) : 0;
    const mix = k * k * (3 - 2 * k);
    if (this.together) {
      this.opened ||= now;
      if (show.length === (x1 - x0 + 1) * (y1 - y0 + 1) && show.every(q => q[0].canvas) || now - this.opened > PATIENCE) { this.together = false; if (missing) for (const [q] of show) q.at = now; }
    }
    for (const [q, cx, cy] of show) {
      const fresh = now - q.at < APPEAR;
      if (this.together) { if (g && (q.draft ?? q.canvas)) g.drawImage((q.draft ?? q.canvas)!, cx * s, cy * s, s + 0.5, s + 0.5); continue; }
      if (q.draft) { if (q.canvas && !fresh) { shut(q.draft); q.draft = undefined; } else g?.drawImage(q.draft, cx * s, cy * s, s + 0.5, s + 0.5); }
      if (!q.canvas) continue;
      if (q.next && k >= 1) { shut(q.canvas); q.canvas = q.next; q.season = q.nextSeason!; q.next = q.nextSeason = undefined; q.n = ++this.count; }
      if (!g) continue;
      if (fresh) g.globalAlpha = (now - q.at) / APPEAR;
      g.drawImage(q.canvas, cx * s, cy * s, s + 0.5, s + 0.5);
      g.globalAlpha = 1;
      if (q.next && mix > 0 && q.nextSeason === season) {
        g.globalAlpha = mix;
        g.drawImage(q.next, cx * s, cy * s, s, s);
        g.globalAlpha = 1;
      }
    }

    let held = 0;
    for (const q of this.squares.values()) held += cost(q);
    if (held > budget) {
      for (const [key, q] of [...this.squares].sort((p, o) => p[1].used - o[1].used)) {
        if (held <= budget || q.used >= this.frame) break;
        held -= cost(q);
        this.empty(q);
        this.squares.delete(key);
      }
    }
    return !this.together && !missing && !waiting && !show.some(([q]) => q.next);
  }
  private *over(x0: number, y0: number, x1: number, y1: number): Generator<[Square, number, number]> {
    const [a, b, c, d] = this.cells(this.kind, x0, y0, x1, y1);
    for (let j = b; j <= d; j++) for (let i = a; i <= c; i++) { const q = this.squares.get(`${this.kind}/${i}/${j}`); if (q) yield [q, i, j]; }
  }
  /** What a piece of the ground is made of, and that piece drawn, once all of it is there. */
  sign(x0: number, y0: number, x1: number, y1: number): string { let s = ''; for (const [q] of this.over(x0, y0, x1, y1)) s += `${q.n}/`; return s; }
  lay(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
    const s = SPAN[this.kind];
    for (const [q, i, j] of this.over(x0, y0, x1, y1)) if (q.canvas) g.drawImage(q.canvas, i * s, j * s, s + 0.5, s + 0.5);
  }
}
