/**
 * What lies on the ground and changes only now and then: the worn paths, the scrub, and the shadow of everything that
 * stands still. It is held in squares, and a square is painted again only when something in it has changed, so a dale
 * with hundreds of paths costs no more a frame than an empty one. Ploughland changes strip by strip through spring and
 * autumn, so it is laid by the scene, under these squares.
 *
 * Each square is two pictures, the ground and the shadows. The ground, and the shadow of its scrub, are painted by a
 * worker (layer.ts); the shadows of what stands are put together here from the pictures of the things themselves. They are
 * solid, and laid down together with the shadows of people at one darkness, so two that meet are no darker than one.
 */
import { FIELD_ROOM, type FieldState, type Joined } from './growing';
import type { Season } from './kit';
import type { Painted } from './pad';
import { SIDE, touches, type Patch, type Way } from './patch';
import { TOP, TX, TY, type Ground } from './ground';
import { RANK, type Hands } from './hands';
import type { MapSize } from '../sim/types';
import { layShade, shut, type Kept, type Sprites } from './sprites';
import type { Ways } from './ways';

export interface Plough { state: FieldState; v: number; bits: number; edge: 'wall' | 'balk' }
/** Something that stands and throws a shadow: how to lay it, and what its picture depends on. */
export interface Standing { node: number; key: string; x: number; y: number; k: number; kept: () => Kept | null }
export interface Laying {
  /** Changes whenever anything here might have. */
  key: string;
  season: Season;
  ways: Way[];
  /** Yards that may reach the water, and so want a footing: the middle on the ground, and half the width and depth. */
  yards: { x: number; y: number; w: number; d: number }[];
  /** From each building's door to its flag. */
  doors: { from: [number, number]; to: number; key: number }[];
  standing: Standing[];
  /** Nodes with something on them, where no scrub grows. */
  taken: Set<number>;
  /** Those of them that are ploughed. */
  tilled: Set<number>;
}
interface Square {
  /** Changes with the picture of the ground. */
  n: number;
  /** The ground, and the shadow of the scrub on it. Null until they are painted. */
  c: Painted | null;
  brush: Painted | null;
  /** Every shadow in it. */
  s: HTMLCanvasElement | null;
  /** How the ground lay last season, while the one fades into the other. */
  was: Painted | null;
  at: number;
  season: Season;
  /** What the ground and the shadows are of, and what they should be of. */
  sign: string; cast: string;
  want: string; wantCast: string;
  used: number;
  /** When a shadow made from a stand-in may be tried again. */
  again: number;
  /** The laying it was last checked against. */
  of: Laying | null;
}

/** Lays a square of shadow, or the part of one that `from` names: its left, its top and its side. */
type Cast = (c: CanvasImageSource, x: number, y: number, w: number, from?: [number, number, number]) => void;

const BUCKET = 128;
/** The furthest anything reaches from where it stands. */
const REACH = 150;
/** Milliseconds for the paths and scrub of one season to give way to the next. */
const FADE = 1600;
/** How far beyond the view squares are made ready. */
const AHEAD = 110;
/** Milliseconds a frame may give to finding out what has changed, and to putting shadows together. */
const LOOK = 1.5;
const CAST = 3;
const joinedOf = (bits: number): Joined => [0, 1, 2, 3, 4, 5].map(i => !!(bits & (1 << i))) as unknown as Joined;
const ALL = [0.5, 1, 2, 4];

export class Laid {
  private readonly squares = new Map<string, Square>();
  private readonly near = new Map<string, number[]>();
  private readonly at: Float32Array;
  private now: Laying | null = null;
  /** What each node adds to the look of the ground, and to the shadows. */
  private codes = new Map<number, string>();
  private casts = new Map<number, string>();
  /** What stands, by where it stands. */
  private stood = new Map<string, Standing[]>();
  private frame = 0;
  private count = 0;
  private res = 1;
  private closed = false;
  /** Where shadows have been put together anew since whoever minds last looked: left, top and side. */
  readonly recast: [number, number, number][] = [];
  /** Squares of the view with no paths on them yet, and those whose detail or shadows are still to come. */
  lacking = 0;
  rough = 0;

  constructor(private readonly ground: Ground, private readonly ways: Ways, private readonly sprites: Sprites, private readonly seed: number, private readonly hands: Hands, private readonly dale: { seed: string; size: MapSize; maker?: string }) {
    const n = ground.map.w * ground.map.h;
    this.at = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const [x, y] = ground.at(i);
      this.at[i * 2] = x;
      this.at[i * 2 + 1] = y;
      const k = `${Math.floor(x / BUCKET)}/${Math.floor(y / BUCKET)}`;
      const l = this.near.get(k);
      if (l) l.push(i); else this.near.set(k, [i]);
    }
  }
  close(): void { this.closed = true; this.clear(); }
  clear(): void {
    for (const q of this.squares.values()) this.empty(q);
    this.squares.clear();
  }
  private empty(q: Square): void { shut(q.c); shut(q.brush); shut(q.s); shut(q.was); }

  /** Whether it has been told of anything yet. */
  get begun(): boolean { return this.now !== null; }
  /** Take in what there is now. Cheap when nothing has changed. */
  set(l: Laying): void {
    if (this.now?.key === l.key) return;
    this.now = l;
    const codes = (this.codes = new Map());
    const casts = (this.casts = new Map());
    const stood = (this.stood = new Map<string, Standing[]>());
    const add = (to: Map<number, string>, n: number, c: string) => to.set(n, (to.get(n) ?? '') + c);
    for (const w of l.ways) w.path.forEach((n, i) => add(codes, n, `w${i ? w.path[i - 1] : ''}.${w.path[i + 1] ?? ''}.${w.wear}${w.track ? 't' : ''}`));
    for (const d of l.doors) add(codes, d.to, `d${d.key}`);
    for (const n of l.taken) add(codes, n, 'x');
    for (const s of l.standing) {
      add(casts, s.node, s.key);
      const k = `${Math.floor(s.x / BUCKET)}/${Math.floor(s.y / BUCKET)}`;
      const list = stood.get(k);
      if (list) list.push(s); else stood.set(k, [s]);
    }
  }

  private gather<T>(from: Map<string, T[]>, x0: number, y0: number, x1: number, y1: number): T[] {
    const out: T[] = [];
    for (let j = Math.floor(y0 / BUCKET); j <= Math.floor(y1 / BUCKET); j++) for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) { const l = from.get(`${i}/${j}`); if (l) for (const n of l) out.push(n); }
    return out;
  }
  private nodes(x0: number, y0: number, x1: number, y1: number): number[] { return this.gather(this.near, x0, y0, x1, y1); }

  /** All a worker needs to know to paint one square. */
  private patch(x0: number, y0: number, w: number, res: number, now: Laying): Patch {
    const { ground, at } = this;
    return {
      x0, y0, w, res, season: now.season, seed: this.seed,
      ways: now.ways.map(r => ({ r, l: this.ways.line(r.path) })).filter(q => touches(q.l.box, x0, y0, w, 40)),
      doors: now.doors.filter(d => { const x = at[d.to * 2]; const y = at[d.to * 2 + 1]; return touches([x, y, x, y], x0, y0, w, 140); }).map(d => { const [x, y] = this.ways.at(d.to); return { from: d.from, to: [x, y] }; }),
      // By where they are on the picture and by where they are on the ground: some of what is done about them goes by the one, and some by the other.
      yards: now.yards.filter(q => { const y = TOP + q.y - ground.heightAt(q.x, q.y); return touches([q.x, y, q.x, y], x0, y0, w, 200) || touches([q.x, q.y, q.x, q.y], x0, y0, w, 90); }),
      wild: this.nodes(x0 - 60, y0 - 60, x0 + w + 60, y0 + w + 60).filter(n => !now.taken.has(n)),
      tilled: this.nodes(x0 - 160, y0 - 160, x0 + w + 160, y0 + w + 160).filter(n => now.tilled.has(n)),
    };
  }

  /** The squares in view, ground and shadows, as far as they are ready. `shadows` is laid with the ground at once. Without a canvas only the shadows are. Returns whether all the ground is there and none of it changing. */
  draw(g: CanvasRenderingContext2D | null, scale: number, L: number, T: number, R: number, B: number, shadows: Cast, moving = false, lean = false): boolean {
    const now = this.now;
    if (!now) return false;
    this.frame++;
    this.lacking = this.rough = 0;
    let steady = !moving;
    const res = this.res = scale > 2.6 ? 4 : scale > 1.3 ? 2 : scale > 0.62 ? 1 : 0.5;
    const w = SIDE / res;
    const mx = (L + R) / 2 / w - 0.5;
    const my = (T + B) / 2 / w - 0.5;
    const cells: [number, number, number][] = [];
    // What is about to come into view is made ready while there is time, so that moving over the dale does not wait for it.
    const ahead = moving ? 0 : lean ? AHEAD / 2 : AHEAD;
    for (let j = Math.floor((T - ahead) / w); j <= Math.floor((B + ahead) / w); j++) for (let i = Math.floor((L - ahead) / w); i <= Math.floor((R + ahead) / w); i++) {
      const out = i * w > R || (i + 1) * w < L || j * w > B || (j + 1) * w < T;
      if (!out || (i >= 0 && j >= 0 && i * w < this.ground.w && j * w < this.ground.h)) cells.push([(i - mx) ** 2 + (j - my) ** 2 + (out ? 1000 : 0), i, j]);
    }
    cells.sort((a, b) => a[0] - b[0]);
    const time = performance.now();
    let looked = 0;
    let cast = 0;
    for (const [far, i, j] of cells) {
      const key = `${res}/${i}/${j}`;
      const [x0, y0] = [i * w, j * w];
      const out = far >= 1000;
      let q = this.squares.get(key);
      if (!q) {
        // While the view moves in or out, what was painted for another size will do.
        if (moving && ALL.some(o => o !== res && this.covers(o, x0, y0, w))) { this.lacking++; this.instead(g, res, x0, y0, w, shadows); continue; }
        this.squares.set(key, (q = { n: 0, c: null, brush: null, s: null, was: null, at: 0, season: now.season, sign: '', cast: '', want: '', wantCast: '', used: this.frame, again: 0, of: null }));
      }
      q.used = this.frame;
      if (q.of !== now && !moving && (looked < LOOK || !q.want)) {
        const start = performance.now();
        let [sign, shade] = [`${now.season}`, `${now.season}`];
        for (const n of this.nodes(x0 - REACH, y0 - REACH, x0 + w + REACH, y0 + w + REACH)) {
          const c = this.codes.get(n);
          const d = this.casts.get(n);
          if (c) sign += n + c;
          if (d) shade += n + d;
        }
        q.want = sign; q.wantCast = shade; q.of = now;
        looked += performance.now() - start;
      }
      if (q.sign !== q.want && q.want) {
        const sq = q;
        const { want, of } = q;
        const bare = !q.c && !out;
        this.hands.ask(`l${bare ? 'b' : ''}/${key}`, (out ? RANK.ahead : bare ? RANK.paths : q.sign ? RANK.better : RANK.ground) + Math.min(0.9, (far % 1000) * 0.01), () => ({ t: 'lay', ...this.dale, patch: this.patch(x0, y0, w, res, of!), bare }), d => {
          if (d.t !== 'laid') return;
          if (this.closed || this.squares.get(key) !== sq) { shut(d.body); shut(d.shade); return; }
          if (d.shade && sq.c && sq.sign && sq.season !== of!.season) { shut(sq.was); sq.was = sq.c; sq.at = performance.now(); } else shut(sq.c);
          sq.c = d.body;
          sq.n = ++this.count;
          if (!d.shade) return;
          shut(sq.brush);
          sq.brush = d.shade;
          sq.season = of!.season;
          sq.sign = want;
          // The shadow of the scrub goes with it.
          sq.cast = '';
        });
      }
      if (q.brush && q.cast !== q.wantCast && !moving && cast < CAST && time > q.again) {
        const start = performance.now();
        this.shade(q, x0, y0, w, res);
        cast += performance.now() - start;
      }
      if (out) continue;
      if (!q.sign || q.sign !== q.want || !q.s) this.rough++;
      if (!q.c) {
        this.lacking++;
        this.instead(g, res, x0, y0, w, shadows);
        continue;
      }
      const k = q.was ? Math.min(1, (time - q.at) / FADE) : 1;
      if (q.was) { if (k < 1) { steady = false; if (g) g.globalAlpha = Math.min(1, (1 - k) * 2); g?.drawImage(q.was, x0, y0, w, w); if (g) g.globalAlpha = k; } else { shut(q.was); q.was = null; } }
      if (g) { g.drawImage(q.c, x0, y0, w, w); g.globalAlpha = 1; }
      if (q.s) shadows(q.s, x0, y0, w);
    }
    // Two screens of them and those about to be wanted, so what is held follows the screen and not the dale.
    const beyond = cells.filter(q => q[0] >= 1000).length;
    const budget = lean ? Math.max(8, Math.ceil((cells.length - beyond) * 1.25) + beyond) : Math.max(16, (cells.length - beyond) * 2 + beyond);
    if (this.squares.size > budget) for (const [k, q] of [...this.squares].sort((a, b) => a[1].used - b[1].used)) { if (this.squares.size <= budget * 0.9 || q.used === this.frame) break; this.empty(q); this.squares.delete(k); }
    return steady && !this.lacking;
  }

  /** What a piece of the ground is made of, and that piece drawn, once all of it is there. */
  sign(x0: number, y0: number, x1: number, y1: number): string { let s = ''; this.over(x0, y0, x1, y1, q => { s += `${q.n}/`; }); return s; }
  lay(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void { this.over(x0, y0, x1, y1, (q, x, y, w) => { if (q.c) g.drawImage(q.c, x, y, w, w); }); }
  private over(x0: number, y0: number, x1: number, y1: number, each: (q: Square, x: number, y: number, w: number) => void): void {
    const w = SIDE / this.res;
    for (let j = Math.floor(y0 / w); j * w < y1; j++) for (let i = Math.floor(x0 / w); i * w < x1; i++) { const q = this.squares.get(`${this.res}/${i}/${j}`); if (q) each(q, i * w, j * w, w); }
  }

  /** Whether there is anything of another size of square to show here. */
  private covers(res: number, x: number, y: number, w: number): boolean {
    const o = SIDE / res;
    for (let j = Math.floor(y / o); j * o < y + w; j++) for (let i = Math.floor(x / o); i * o < x + w; i++) if (this.squares.get(`${res}/${i}/${j}`)?.c) return true;
    return false;
  }
  /** Whatever there is of the other sizes, for the moment. */
  private instead(g: CanvasRenderingContext2D | null, not: number, x: number, y: number, w: number, shadows: Cast): void {
    // The nearest in size is enough, if it is all there.
    const by = ALL.filter(r => r !== not).sort((a, b) => Math.abs(Math.log(a / not)) - Math.abs(Math.log(b / not)));
    for (const res of by) if (this.covers(res, x, y, w)) { this.stand(g, res, x, y, w, shadows); return; }
  }
  /** The part of another size's square that covers this one. */
  private stand(g: CanvasRenderingContext2D | null, res: number, x: number, y: number, w: number, shadows: Cast): void {
    const o = SIDE / res;
    if (o > w) {
      const [i, j] = [Math.floor(x / o), Math.floor(y / o)];
      const q = this.squares.get(`${res}/${i}/${j}`);
      if (!q?.c) return;
      q.used = this.frame;
      g?.drawImage(q.c, (x - i * o) * res, (y - j * o) * res, w * res, w * res, x, y, w, w);
      if (q.s) shadows(q.s, x, y, w, [(x - i * o) * res * 0.5, (y - j * o) * res * 0.5, w * res * 0.5]);
      return;
    }
    for (let j = 0; j < w / o; j++) for (let i = 0; i < w / o; i++) {
      const q = this.squares.get(`${res}/${Math.round(x / o) + i}/${Math.round(y / o) + j}`);
      if (!q?.c) continue;
      q.used = this.frame;
      g?.drawImage(q.c, x + i * o, y + j * o, o, o);
      if (q.s) shadows(q.s, x + i * o, y + j * o, o);
    }
  }
  /** Put the shadows of a square together, unless the picture of something that throws one is still to be made. */
  private shade(q: Square, x0: number, y0: number, w: number, res: number): void {
    const list = this.gather(this.stood, x0 - REACH, y0 - REACH, x0 + w + REACH, y0 + w + REACH).filter(t => touches([t.x, t.y, t.x, t.y], x0, y0, w, REACH));
    const was = this.sprites.rough;
    this.sprites.aside = true;
    const kept = list.map(t => t.kept());
    this.sprites.aside = false;
    // Something new without a shadow would float; until the first of its kind is painted the old ones stay as they are.
    if (kept.some(k => !k)) return;
    const side = SIDE / 2;
    const c = q.s ?? document.createElement('canvas');
    if (c.width !== side) c.width = c.height = side;
    const h = c.getContext('2d');
    if (!h) { c.width = c.height = 0; throw new Error('no room for a square of shadows'); }
    h.setTransform(1, 0, 0, 1, 0, 0);
    h.clearRect(0, 0, side, side);
    h.drawImage(q.brush!, 0, 0);
    const r = res / 2;
    h.setTransform(r, 0, 0, r, -x0 * r, -y0 * r);
    list.forEach((t, i) => layShade(h, kept[i]!, t.x, t.y, t.k));
    q.s = c;
    this.recast.push([x0, y0, w]);
    // Made with last season's pictures, or another size of them: it is done again when there are better.
    if (this.sprites.rough > was) q.again = performance.now() + 400; else q.cast = q.wantCast;
  }

  field(f: Plough, season: Season, was?: FieldState): Kept | null {
    const name = (state: FieldState) => `field/${state}/${f.v}/${season}/${f.bits}/${f.edge}`;
    return this.sprites.get(name(f.state), FIELD_ROOM, 7, season, { t: 'field', state: f.state, v: f.v, joined: joinedOf(f.bits), edge: f.edge }, { other: was && name(was) });
  }
  /** How the ground under a field falls away: across the picture, and down it. */
  slope(n: number): [number, number] {
    const [x, y] = this.ground.flat(n);
    const h = (a: number, b: number) => this.ground.heightAt(x + a, y + b);
    return [(h(-TX / 2, 0) - h(TX / 2, 0)) / TX, (h(0, -TY / 2) - h(0, TY / 2)) / TY];
  }
}
