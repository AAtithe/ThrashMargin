/**
 * What lies on the ground and changes only now and then: the worn paths, the scrub, and the shadow of everything that
 * stands still. It is painted in squares, and a square is painted again only when something in it has changed, so a dale
 * with hundreds of paths costs no more a frame than an empty one. Ploughland changes strip by strip through spring and
 * autumn, so it is laid by the scene, under these squares.
 *
 * Each square is two canvases, the ground and the shadows, and each is painted again only for what is on it. The shadows are solid here, and laid down together with the
 * shadows of people at one darkness, so two that meet are no darker than one.
 */
import type { Season } from './kit';
import { stream } from './kit';
import { TOP, TX, TY, noise, type Ground } from './ground';
import { lay, layShade, type Kept, type Sprites } from './sprites';
import { DECK, WET, type Line, type Ways } from './ways';
import { FIELD_ROOM, SCRUB_ROOM, drawField, drawScrub, scrubAt, type FieldState, type Joined } from './flora';

export interface Plough { state: FieldState; v: number; bits: number; edge: 'wall' | 'balk' }
export interface Way { path: readonly number[]; wear: number; track: boolean }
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
interface Square { c: HTMLCanvasElement; s: HTMLCanvasElement; /** How the ground lay last season, while the one fades into the other. */ was: HTMLCanvasElement | null; /** One begun, whose detail is still to be laid, and what it is of. */ half: HTMLCanvasElement | null; /** How much of its detail is laid. */ laid: number; next: string; at: number; season: Season; sign: string; cast: string; used: number; /** The laying it was last checked against. */ of: Laying | null }

const SIDE = 512;
const BUCKET = 128;
/** The furthest anything reaches from where it stands. */
const REACH = 150;
/** Milliseconds for the paths and scrub of one season to give way to the next. */
const FADE = 1600;
/** How far beyond the view squares are made ready. */
const AHEAD = 110;
/** Milliseconds a frame may give to the pictures of what throws the shadows. */
const PATIENT = 9;
const joinedOf = (bits: number): Joined => [0, 1, 2, 3, 4, 5].map(i => !!(bits & (1 << i))) as unknown as Joined;
const touches = (b: readonly number[], x: number, y: number, w: number, m: number) => b[2] > x - m && b[0] < x + w + m && b[3] > y - m && b[1] < y + w + m;
const blank = (): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = c.height = 1; return c; };

/** Mud, trodden earth and dry crown, for each season. */
const EARTH = [
  ['#4a3a27', '#77603f', '#957b55', '#a08a66'],
  ['#514029', '#85694a', '#a38861', '#b49a74'],
  ['#443526', '#6d573d', '#876f50', '#97815f'],
  ['#4d463c', '#776d5f', '#a19888', '#c9cbc8'],
];

/** Grass at the edge of a path: in shade, as it is, and at the tips. */
const GRASS = [['#4d6330', '#65793b', '#8b9a58'], ['#435829', '#596d32', '#869052'], ['#5d5f2f', '#74743a', '#a3925a'], ['#8d8a74', '#b4b7ab', '#6f6a54']];
/** Field stones, dark to pale; and the same with frost on them. */
const STONE = [['#5f584b', '#6f685a', '#7e7768', '#8d8574', '#9b9482'], ['#77766f', '#8a8a85', '#9c9d9a', '#afb1b0', '#c6cbcd']];

/** Small marks gathered by colour, so hundreds of them are a few strokes of the brush. Laid in the order the colours were first asked for. */
class Ink {
  private readonly pots = new Map<string, { p: Path2D[]; n: number; c: string; a: number }>();
  constructor(private readonly g: CanvasRenderingContext2D, private readonly res: number) {}
  at(c: string, a: number): Path2D {
    const k = `${c}${a}`;
    let q = this.pots.get(k);
    if (!q) this.pots.set(k, (q = { p: [new Path2D()], n: 0, c, a }));
    // Kept to short runs: marks made one after another lie near each other, and a small path is far quicker to fill than a wide one.
    if (++q.n % 24 === 0) q.p.push(new Path2D());
    return q.p[q.p.length - 1];
  }
  /** A blade or a straw: a sliver from its foot to its tip, filled, which is quicker than a line drawn. */
  blade(c: string, a: number, x: number, y: number, dx: number, dy: number, w: number): void {
    const p = this.at(c, a);
    const m = Math.hypot(dx, dy) || 1;
    const [ox, oy] = [(-dy / m) * w * 0.5, (dx / m) * w * 0.5];
    p.moveTo(x - ox, y - oy); p.lineTo(x + ox, y + oy);
    p.lineTo(x + dx * 0.36 + ox * 0.8, y + dy * 0.62 + oy * 0.8);
    p.lineTo(x + dx, y + dy);
    p.lineTo(x + dx * 0.36 - ox * 0.8, y + dy * 0.62 - oy * 0.8);
    p.closePath();
  }
  oval(c: string, a: number, x: number, y: number, rx: number, ry: number, turn: number): void {
    const p = this.at(c, a);
    if (rx * this.res < 2.8) { this.chip(p, x, y, rx, ry, turn, rx * this.res < 1.3 ? 4 : 6); return; }
    p.moveTo(x + rx * Math.cos(turn), y + rx * Math.sin(turn));
    p.ellipse(x, y, rx, ry, turn, 0, 6.2832);
  }
  /** What covers only two or three points of the screen needs no curve. A little over size, to cover as much as the round would. */
  private chip(p: Path2D, x: number, y: number, rx: number, ry: number, turn: number, n: number): void {
    const [k, s] = [Math.cos(turn), Math.sin(turn)];
    const o = n === 4 ? 1.2 : 1.08;
    for (let i = 0; i < n; i++) {
      const [u, v] = [Math.cos((i / n) * 6.2832) * rx * o, Math.sin((i / n) * 6.2832) * ry * o];
      if (i) p.lineTo(x + k * u - s * v, y + s * u + k * v); else p.moveTo(x + k * u - s * v, y + s * u + k * v);
    }
    p.closePath();
  }
  /** A stone's outline: a rounded block, no two corners alike. */
  lump(c: string, a: number, x: number, y: number, rx: number, ry: number, turn: number, z: number): void {
    const p = this.at(c, a);
    if (rx * this.res < 2.8) { this.chip(p, x, y, rx, ry, turn + (z - 0.5) * 0.6, 6); return; }
    const [k, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (u: number, v: number): [number, number] => [x + k * u * rx - s * v * ry, y + s * u * rx + k * v * ry];
    const q = 0.86 + z * 0.3;
    const r = 1.18 - z * 0.3;
    const w = 0.94 + ((z * 7) % 1) * 0.26;
    p.moveTo(...at(-1, 0));
    p.quadraticCurveTo(...at(-q, -r), ...at(0, -1));
    p.quadraticCurveTo(...at(w, -q), ...at(1, 0));
    p.quadraticCurveTo(...at(r, w), ...at(0, 1));
    p.quadraticCurveTo(...at(-w, r), ...at(-1, 0));
  }
  lay(): void {
    const { g } = this;
    for (const { p, c, a } of this.pots.values()) { g.globalAlpha = a; g.fillStyle = c; for (const q of p) g.fill(q); }
    g.globalAlpha = 1;
    this.pots.clear();
  }
}

export class Laid {
  private readonly squares = new Map<string, Square>();
  private readonly near = new Map<string, number[]>();
  private readonly at: Float32Array;
  private readonly scrub: (ReturnType<typeof scrubAt> | undefined)[] = [];
  private now: Laying | null = null;
  /** What each node adds to the look of the ground, and to the shadows. */
  private codes = new Map<number, string>();
  private casts = new Map<number, string>();
  private frame = 0;

  constructor(private readonly ground: Ground, private readonly ways: Ways, private readonly sprites: Sprites, private readonly seed: number) {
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

  /** Take in what there is now. Cheap when nothing has changed. */
  set(l: Laying): void {
    if (this.now?.key === l.key) return;
    this.now = l;
    const codes = (this.codes = new Map());
    const casts = (this.casts = new Map());
    const add = (to: Map<number, string>, n: number, c: string) => to.set(n, (to.get(n) ?? '') + c);
    for (const w of l.ways) w.path.forEach((n, i) => add(codes, n, `w${i ? w.path[i - 1] : ''}.${w.path[i + 1] ?? ''}.${w.wear}${w.track ? 't' : ''}`));
    for (const d of l.doors) add(codes, d.to, `d${d.key}`);
    for (const n of l.taken) add(codes, n, 'x');
    for (const s of l.standing) add(casts, s.node, s.key);
  }

  private nodes(x0: number, y0: number, x1: number, y1: number): number[] {
    const out: number[] = [];
    for (let j = Math.floor(y0 / BUCKET); j <= Math.floor(y1 / BUCKET); j++) for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) { const l = this.near.get(`${i}/${j}`); if (l) out.push(...l); }
    return out;
  }
  private growth(n: number): NonNullable<ReturnType<typeof scrubAt>> | null {
    let s = this.scrub[n];
    if (s === undefined) {
      s = scrubAt(n, this.ground.map.ground[n], this.seed, this.ground.map.w);
      if (s) {
        const [x, y] = this.ground.flat(n);
        // Reeds may stand in the wet; nothing else.
        if (this.ground.shore(x + s.dx, y + s.dy) > -4 || (s.kind !== 'reeds' && this.ground.beckAt(x + s.dx, y + s.dy) > -5)) s = null;
      }
      this.scrub[n] = s;
    }
    return s;
  }

  /** The squares in view, ground and shadows, as far as they are ready. `into` is laid with the ground at once. */
  draw(g: CanvasRenderingContext2D, scale: number, L: number, T: number, R: number, B: number, shadows: (c: HTMLCanvasElement, x: number, y: number, w: number) => void, moving = false): void {
    const now = this.now;
    if (!now) return;
    this.frame++;
    const res = scale > 2.6 ? 4 : scale > 1.3 ? 2 : scale > 0.62 ? 1 : 0.5;
    const w = SIDE / res;
    const mx = (L + R) / 2 / w - 0.5;
    const my = (T + B) / 2 / w - 0.5;
    const cells: [number, number, number][] = [];
    // What is about to come into view is made ready while there is time, so that moving over the dale does not wait for it.
    const ahead = moving ? 0 : AHEAD;
    for (let j = Math.floor((T - ahead) / w); j <= Math.floor((B + ahead) / w); j++) for (let i = Math.floor((L - ahead) / w); i <= Math.floor((R + ahead) / w); i++) {
      const out = i * w > R || (i + 1) * w < L || j * w > B || (j + 1) * w < T;
      if (!out || (i >= 0 && j >= 0 && i * w < this.ground.w && j * w < this.ground.h)) cells.push([(i - mx) ** 2 + (j - my) ** 2 + (out ? 1000 : 0), i, j]);
    }
    // Bare paths everywhere in view come before anything finer anywhere: a flag with no path to it reads as a broken dale.
    const bare = ([far, i, j]: [number, number, number]) => (far < 1000 && !this.squares.has(`${res}/${i}/${j}`) ? 0 : 1);
    cells.sort((a, b) => bare(a) - bare(b) || a[0] - b[0]);
    let spent = 0;
    // Each piece of a square takes several milliseconds: one or two a frame, and while the view is moving in or out only where there is nothing to show instead.
    const most = 4;
    const time = performance.now();
    for (const [far, i, j] of cells) {
      const key = `${res}/${i}/${j}`;
      let q = this.squares.get(key);
      const out = far >= 1000;
      if (out && spent > 0) break;
      if (moving && !q) {
        let some = false;
        for (const other of [0.5, 1, 2, 4]) if (other !== res && this.stand(g, other, i * w, j * w, w, shadows)) some = true;
        if (some || spent > 0) continue;
      }
      let sign = '';
      let cast = '';
      if (!q || (spent < 4 && q.of !== now && !moving)) {
        sign = cast = `${now.season}`;
        for (const n of this.nodes(i * w - REACH, j * w - REACH, (i + 1) * w + REACH, (j + 1) * w + REACH)) {
          const c = this.codes.get(n);
          const d = this.casts.get(n);
          if (c) sign += n + c;
          if (d) cast += n + d;
        }
        const start = performance.now();
        if (!q) {
          if (spent < most) {
            const c = this.paint(i * w, j * w, w, res, now);
            q = { c, s: blank(), was: null, half: c, laid: 0, next: sign, at: 0, season: now.season, sign: '', cast: '', used: this.frame, of: null };
            this.squares.set(key, q);
          }
        } else {
          // The shadows of what is new here come first, for a thing without one floats.
          if (q.cast !== cast) { const s = this.shade(i * w, j * w, w, res, now); if (s) { q.s = s; q.cast = cast; } }
          else if (q.sign !== sign) {
            if (q.half && q.next === sign) {
              if (this.detail(q.half, i * w, j * w, w, res, now, q.laid++)) {
                if (q.season !== now.season) { q.was = q.c; q.at = time; q.season = now.season; }
                q.c = q.half;
                q.half = null;
                q.sign = sign;
              }
            } else {
              q.half = this.paint(i * w, j * w, w, res, now);
              q.laid = 0;
              q.next = sign;
            }
          }
          if (q.cast === cast && q.sign === sign) q.of = now;
        }
        spent += performance.now() - start;
      }
      if (out) { if (q) q.used = this.frame; continue; }
      if (!q) {
        // Moving in or out: what was painted for the other size will do for the moment.
        for (const other of [0.5, 1, 2, 4]) if (other !== res) this.stand(g, other, i * w, j * w, w, shadows);
        continue;
      }
      q.used = this.frame;
      const k = q.was ? Math.min(1, (time - q.at) / FADE) : 1;
      if (q.was) { if (k < 1) { g.globalAlpha = Math.min(1, (1 - k) * 2); g.drawImage(q.was, i * w, j * w, w, w); g.globalAlpha = k; } else q.was = null; }
      g.drawImage(q.c, i * w, j * w, w, w);
      g.globalAlpha = 1;
      shadows(q.s, i * w, j * w, w);
    }
    // Two screens of them and those about to be wanted, so what is held follows the screen and not the dale.
    const beyond = cells.filter(q => q[0] >= 1000).length;
    const budget = Math.max(16, (cells.length - beyond) * 2 + beyond);
    if (this.squares.size > budget) for (const [k, q] of [...this.squares].sort((a, b) => a[1].used - b[1].used)) { if (this.squares.size <= budget * 0.8 || q.used === this.frame) break; this.squares.delete(k); }
  }
  /** The part of another size's square that covers this one. */
  private stand(g: CanvasRenderingContext2D, res: number, x: number, y: number, w: number, shadows: (c: HTMLCanvasElement, x: number, y: number, w: number) => void): boolean {
    const o = SIDE / res;
    if (o > w) {
      const q = this.squares.get(`${res}/${Math.floor(x / o)}/${Math.floor(y / o)}`);
      if (!q) return false;
      const [sx, sy] = [(x - Math.floor(x / o) * o) * res, (y - Math.floor(y / o) * o) * res];
      g.drawImage(q.c, sx, sy, w * res, w * res, x, y, w, w);
      q.used = this.frame;
      return true;
    }
    let some = false;
    for (let j = 0; j < w / o; j++) for (let i = 0; i < w / o; i++) {
      const q = this.squares.get(`${res}/${Math.round(x / o) + i}/${Math.round(y / o) + j}`);
      if (q) { some = true; q.used = this.frame; g.drawImage(q.c, x + i * o, y + j * o, o, o); shadows(q.s, x + i * o, y + j * o, o); }
    }
    return some;
  }

  private canvas(side: number, res: number, x0: number, y0: number): CanvasRenderingContext2D {
    const c = document.createElement('canvas');
    c.width = c.height = side;
    const g = c.getContext('2d')!;
    g.setTransform(res, 0, 0, res, -x0 * res, -y0 * res);
    g.lineCap = g.lineJoin = 'round';
    return g;
  }
  /** Scrub grows where nobody treads, nor builds, nor ploughs. */
  private wild(x0: number, y0: number, w: number, now: Laying, each: (q: NonNullable<ReturnType<typeof scrubAt>>, x: number, y: number) => void): void {
    const trod = this.trodden(x0, y0, w, now);
    const near = this.nodes(x0 - 60, y0 - 60, x0 + w + 60, y0 + w + 60);
    const kept = this.tended(x0, y0, w, now);
    for (const n of near) {
      if (now.taken.has(n)) continue;
      const q = this.growth(n);
      if (!q) continue;
      const [fx, fy] = this.ground.flat(n);
      const [x, y] = [fx + q.dx, TOP + fy + q.dy - this.ground.heightAt(fx + q.dx, fy + q.dy)];
      if (touches([x, y, x, y], x0, y0, w, 60) && !trod.has(Math.round(y / 8) * 8192 + Math.round(x / 8)) && !kept(x, y, fx + q.dx, fy + q.dy)) each(q, x, y);
    }
  }
  /** Whether a point, on the picture and on the ground, is in somebody's corn or yard, where nothing wild may lean over from next door. */
  private tended(x0: number, y0: number, w: number, now: Laying): (x: number, y: number, fx: number, fy: number) => boolean {
    const corn = this.nodes(x0 - 160, y0 - 160, x0 + w + 160, y0 + w + 160).filter(n => now.tilled.has(n));
    const yards = now.yards.filter(q => touches([q.x, q.y + TOP - this.ground.heightAt(q.x, q.y), q.x, q.y + TOP - this.ground.heightAt(q.x, q.y)], x0, y0, w, 160));
    return (x, y, fx, fy) => corn.some(n => Math.abs(this.at[n * 2] - x) < 40 && y > this.at[n * 2 + 1] - 33 && y < this.at[n * 2 + 1] + 42) || yards.some(q => ((q.x - fx) / (q.w - 6)) ** 2 + ((q.y - fy) / (q.d - 2)) ** 2 < 1);
  }
  /** Which small squares of the ground the paths go over. */
  private trodden(x0: number, y0: number, w: number, now: Laying): Set<number> {
    const trod = new Set<number>();
    const tread = (x: number, y: number) => { const i = Math.round(x / 8); const j = Math.round(y / 8); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) trod.add((j + b) * 8192 + i + a); };
    for (const r of now.ways) { const l = this.ways.line(r.path); if (touches(l.box, x0, y0, w, 40)) for (let i = 0; i < l.x.length; i += 2) tread(l.x[i], l.y[i]); }
    return trod;
  }
  private bush(q: NonNullable<ReturnType<typeof scrubAt>>, season: Season, res: number): Kept {
    return this.sprites.get(`scrub/${q.kind}/${q.variant}/${season}/lay${res}`, SCRUB_ROOM, 1, season, st => drawScrub(st, q.kind, q.variant), { res: Math.min(3, Math.max(0.75, res)), now: true })!;
  }

  /**
   * The worn earth, and then what lies on it. They are laid on different frames, for together they would hold the picture
   * up: a new square shows its bare paths for a moment first, and one painted again waits for both.
   */
  private paint(x0: number, y0: number, w: number, res: number, now: Laying): HTMLCanvasElement {
    const g = this.canvas(SIDE, res, x0, y0);
    const lines = now.ways.map(r => ({ r, l: this.ways.line(r.path) })).filter(q => touches(q.l.box, x0, y0, w, 40));
    const doors = now.doors.filter(d => { const x = this.at[d.to * 2]; const y = this.at[d.to * 2 + 1]; return touches([x, y, x, y], x0, y0, w, 140); });
    for (const y of now.yards) if (touches([y.x, y.y, y.x, y.y], x0, y0, w, 90)) this.footing(g, y, now.season);
    this.earth(g, lines, doors, now, x0, y0, w);
    return g.canvas;
  }
  /** One part of the detail, and whether that was the last. */
  private detail(c: HTMLCanvasElement, x0: number, y0: number, w: number, res: number, now: Laying, part: number): boolean {
    const g = c.getContext('2d')!;
    if (part === 0 && res >= 1) {
      this.yardside(g, x0, y0, w, res, now, this.trodden(x0, y0, w, now));
      this.marks(g, now.ways.map(r => ({ r, l: this.ways.line(r.path) })).filter(q => touches(q.l.box, x0, y0, w, 40)), now, res, x0, y0, w);
      return false;
    }
    this.wild(x0, y0, w, now, (q, x, y) => lay(g, this.bush(q, now.season, res), x, y, q.k));
    return true;
  }

  /** The shadows, or null while the picture of something that throws one is still to be made. */
  private shade(x0: number, y0: number, w: number, res: number, now: Laying): HTMLCanvasElement | null {
    // The pictures first, a few a frame: laid shadows would be thrown away if one of them were wanting.
    const start = performance.now();
    for (const t of now.standing) if (touches([t.x, t.y, t.x, t.y], x0, y0, w, REACH) && (!t.kept() || performance.now() - start > PATIENT)) return null;
    const h = this.canvas(SIDE / 2, res / 2, x0, y0);
    this.wild(x0, y0, w, now, (q, x, y) => layShade(h, this.bush(q, now.season, res), x, y, q.k));
    for (const t of now.standing) {
      if (!touches([t.x, t.y, t.x, t.y], x0, y0, w, REACH)) continue;
      const kept = t.kept();
      if (!kept) return null;
      layShade(h, kept, t.x, t.y, t.k);
    }
    return h.canvas;
  }

  field(f: Plough, season: Season, was?: FieldState): Kept | null {
    const name = (state: FieldState) => `field/${state}/${f.v}/${season}/${f.bits}/${f.edge}`;
    return this.sprites.get(name(f.state), FIELD_ROOM, 7, season, st => drawField(st, f.state, f.v, season, joinedOf(f.bits), f.edge), { other: was && name(was) });
  }
  /** How the ground under a field falls away: across the picture, and down it. */
  slope(n: number): [number, number] {
    const [x, y] = this.ground.flat(n);
    const h = (a: number, b: number) => this.ground.heightAt(x + a, y + b);
    return [(h(-TX / 2, 0) - h(TX / 2, 0)) / TX, (h(0, -TY / 2) - h(0, TY / 2)) / TY];
  }

  // -------------------------------------------------------------------------------------------------------- the paths

  /** Worn earth: dark and damp at the edge, pale and dry along the crown, never quite the same width twice. */
  private earth(g: CanvasRenderingContext2D, lines: { r: Way; l: Line }[], doors: Laying['doors'], now: Laying, x0: number, y0: number, w: number): void {
    const { season } = now;
    const [mud, earth, crown] = EARTH[season];
    const seen = (x: number, y: number, m: number) => x > x0 - m && x < x0 + w + m && y > y0 - m && y < y0 + w + m;
    type Run = { x: number[]; y: number[]; wide: number; ford?: [boolean, boolean]; /** Stoned, and so carried over the water. */ dry?: boolean};
    const runs: Run[] = [];
    const wet: Run[] = [];
    /** From a door to its flag: these are lost in the yard, and have no end there. */
    const spurs: Run[] = [];
    for (const { r, l } of lines) {
      const wide = 0.8 + r.wear * 0.13 + (r.track ? 0.1 : 0);
      let run: Run | null = null;
      let was = -1;
      for (let i = 0; i < l.x.length; i++) {
        // What lies well outside the square is left out, and the line taken up again where it comes back.
        if (l.over[i] === 0 && !seen(l.x[i], l.y[i], 44)) { run = null; was = -1; continue; }
        const kind = l.over[i];
        if (kind !== was) {
          const into: Run | null = kind === DECK ? null : { x: [], y: [], wide, ford: [was === WET, false], dry: r.track };
          if (run && kind === WET) run.ford![1] = true;
          if (into) { (kind === WET ? wet : runs).push(into); if (was === 0 || was === WET) { into.x.push(l.x[i - 1]); into.y.push(l.y[i - 1]); } }
          // The earth goes down to the water and no gap shows.
          if (run && kind !== DECK) { run.x.push(l.x[i]); run.y.push(l.y[i]); }
          run = into;
          was = kind;
        }
        if (run) { run.x.push(l.x[i]); run.y.push(l.y[i]); }
      }
    }
    for (const d of doors) {
      const [bx, by] = this.ways.at(d.to);
      const x: number[] = []; const y: number[] = [];
      // A few steps to the door are trodden straight.
      const bow = Math.hypot(bx - d.from[0], by - d.from[1]) < 44 ? 0 : (noise(bx * 0.1, by * 0.1) - 0.5) * 16;
      for (let i = 0; i <= 8; i++) { const t = i / 8; x.push(d.from[0] + (bx - d.from[0]) * t + Math.sin(t * Math.PI) * bow); y.push(d.from[1] + (by - d.from[1]) * t + Math.sin(t * Math.PI) * (bow ? 5 : 0)); }
      spurs.push({ x, y, wide: 0.62 });
    }
    const band = (list: typeof runs, half: number, rough: number, q: number, dx = 0, dy = 0) => {
      const p = new Path2D();
      for (const r of list) {
        const n = r.x.length;
        if (n < 2) continue;
        const left: number[] = []; const right: number[] = [];
        for (let i = 0; i < n; i++) {
          const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
          const [tx, ty] = [r.x[b] - r.x[a], r.y[b] - r.y[a]];
          const m = Math.hypot(tx, ty) || 1;
          const [nx, ny] = [ty / m, -tx / m];
          const end = r.ford && ((r.ford[0] && i < 3) || (r.ford[1] && i > n - 4)) ? 0.55 + 0.15 * (r.ford[0] && i < 3 ? i : n - 1 - i) : 1;
          const w = (side: number) => half * r.wide * end * (1 + rough * ((noise(r.x[i] * 0.075 + side * 31 + q, r.y[i] * 0.075) - 0.5) * 1.3 + (noise(r.x[i] * 0.3 + side * 17, r.y[i] * 0.3 + q) - 0.5) * 0.6));
          const [u, v] = [w(1), w(2)];
          left.push(r.x[i] + nx * u + dx, r.y[i] + ny * u + dy);
          right.push(r.x[i] - nx * v + dx, r.y[i] - ny * v + dy);
        }
        p.moveTo(left[0], left[1]);
        for (let i = 2; i < left.length; i += 2) p.lineTo(left[i], left[i + 1]);
        for (let i = right.length - 2; i >= 0; i -= 2) p.lineTo(right[i], right[i + 1]);
        p.closePath();
        for (const i of [0, n - 1]) { if (r.ford?.[i ? 1 : 0]) continue; p.moveTo(r.x[i] + dx + half * r.wide * 1.16, r.y[i] + dy); p.ellipse(r.x[i] + dx, r.y[i] + dy, half * r.wide * 1.16, half * r.wide * 0.94, 0, 0, 7); }
      }
      return p;
    };
    const fill = (p: Path2D, c: string, a: number) => { g.globalAlpha = a; g.fillStyle = c; g.fill(p); };
    const coat = (half: number, rough: number, q: number, c: string, a: number, dx = 0, dy = 0) => {
      for (const r of spurs) {
        const last = r.x.length - 1;
        const m = g.createLinearGradient(r.x[0], r.y[0], r.x[last], r.y[last]);
        m.addColorStop(0, `${c}00`); m.addColorStop(0.12, `${c}00`); m.addColorStop(0.7, c);
        g.globalAlpha = a; g.fillStyle = m; g.fill(band([r], half, rough, q, dx, dy));
      }
      if (runs.length) fill(band(runs, half, rough, q, dx, dy), c, a);
    };
    // The bed under the wading place shows through the water.
    for (const r of wet) {
      const long = Math.hypot(r.x[r.x.length - 1] - r.x[0], r.y[r.y.length - 1] - r.y[0]);
      if (long < 34) this.clapper(g, r.x, r.y, season);
      else if (r.dry) this.causeway(g, r.x, r.y, season);
      else { fill(band([r], 8, 0.9, 5), '#8f8468', 0.16); fill(band([r], 5, 0.9, 9), '#a39a7c', 0.14); }
    }
    if (!runs.length && !spurs.length) return;
    // A soft edge, laid in thin coats from the outside in.
    for (const [half, a] of [[12.8, 0.09], [11.4, 0.12], [10.1, 0.17]]) coat(half, 1, 3, mud, a);
    coat(8.8, 1.05, 3, mud, 0.46, -0.4, -0.5);
    coat(7.8, 1, 3, earth, 0.5, 0.4, 0.4);
    coat(7, 0.95, 3, earth, 0.8, 0.3, 0.3);
    for (const [half, a] of [[5.6, 0.18], [4.4, 0.22], [3, 0.2]]) coat(half, 1.2, 11, crown, a, -0.3, -0.4);
    g.globalAlpha = 1;
  }

  /** What makes earth of a brown band: ruts and prints, stones and grit, the ragged verge, puddles, straw and snow. */
  private marks(g: CanvasRenderingContext2D, lines: { r: Way; l: Line }[], now: Laying, res: number, x0: number, y0: number, w: number): void {
    const { season } = now;
    const [mud, , , dust] = EARTH[season];
    const near = res > 1;
    const seen = (x: number, y: number, m: number) => x > x0 - m && x < x0 + w + m && y > y0 - m && y < y0 + w + m;
    const under = new Ink(g, res);
    const ink = new Ink(g, res);
    const over = new Ink(g, res);
    // Straw is dropped about the farms; it blows no further than this.
    const farms = now.yards.filter(y => y.w >= 58 && y.w < 80).map(y => [y.x, TOP + y.y - this.ground.heightAt(y.x, y.y)]);
    const blades = GRASS[season];
    for (const { r, l } of lines) {
      const n = l.x.length;
      const id = r.path[0] * 131 + r.path[r.path.length - 1] * 17 + 5;
      const nose = (i: number): [number, number, number, number] => { const a = Math.max(0, i - 1); const b = Math.min(n - 1, i + 1); const [tx, ty] = [l.x[b] - l.x[a], l.y[b] - l.y[a]]; const m = Math.hypot(tx, ty) || 1; return [ty / m, -tx / m, tx / m, ty / m]; };
      const light = Math.max(0, 1 - r.wear * 0.45);
      const half = 8.2 * (0.8 + r.wear * 0.13 + (r.track ? 0.1 : 0));
      if (!r.track) {
        const runs = (each: (i: number) => [number, number] | null, c: string, a: number, wide: number) => {
          g.beginPath();
          let on = false;
          for (let i = 0; i < n; i++) {
            const p = l.over[i] || !seen(l.x[i], l.y[i], 24) ? null : each(i);
            if (!p) on = false;
            else if (on) g.lineTo(p[0], p[1]);
            else { g.moveTo(p[0], p[1]); on = true; }
          }
          g.strokeStyle = c; g.globalAlpha = a; g.lineWidth = wide; g.stroke();
        };
        // Where little goes by, grass comes back along the crown between the wheels.
        if (light > 0.2) {
          const crownAt = (i: number): [number, number] | null => { if (i < 4 || i > n - 5 || noise(l.x[i] * 0.043 + 31, l.y[i] * 0.043) < 0.34) return null; const [nx, ny] = nose(i); const k = (noise(l.x[i] * 0.09, l.y[i] * 0.09 + 7) - 0.5) * 2.4; return [l.x[i] + nx * k, l.y[i] + ny * k]; };
          for (const [wd, a] of near ? [[4.4, 0.16], [2.9, 0.22], [1.5, 0.25]] : [[3.4, 0.38]]) runs(crownAt, blades[1], a * light, wd);
        }
        // Two ruts where sleds and wheels go. The sun is on the left, so the left wall of each is dark and the right catches it.
        for (const side of [-1, 1]) for (const lane of near && r.wear > 1 ? [0, 1] : [0]) {
          const rut = (o: number) => (i: number): [number, number] | null => {
            if (noise(l.x[i] * 0.05 + side * 9 + lane * 40, l.y[i] * 0.05) < (lane ? 0.54 : 0.38)) return null;
            const [nx, ny] = nose(i);
            const k = side * (2.9 + lane * 1.7 + (noise(l.x[i] * 0.04 + lane * 9, l.y[i] * 0.04 + side * 5) - 0.5) * 3.2);
            return [l.x[i] + nx * k + o, l.y[i] + ny * k + o * 0.4];
          };
          if (!near) { runs(rut(0), mud, 0.34 + r.wear * 0.08, 1.5); continue; }
          runs(rut(0), mud, 0.15 + r.wear * 0.04, 2.3);
          runs(rut(0), mud, 0.2 + r.wear * 0.05, 1.3);
          runs(rut(0.9), dust, 0.22, 0.6);
          runs(rut(-0.35), '#1d150d', 0.12 + r.wear * 0.03, 0.5);
        }
        g.globalAlpha = 1;
      } else this.cobbles(g, l, r.wear, id, season, res, seen);
      for (let i = 0; i < n - 1; i++) {
        const [X, Y] = [l.x[i], l.y[i]];
        if (l.over[i] || !seen(X, Y, 26)) continue;
        const rand = stream(id * 977 + i * 7919);
        const [nx, ny, tx, ty] = nose(i);
        const turn = Math.atan2(ty, tx);
        const spot = (e: number, f = rand() * 8): [number, number] => [X + nx * e + tx * f, Y + ny * e * 0.94 + ty * f];
        const wet = this.ground.shore(X, l.d[i]) > -30 || this.ground.beckAt(X, l.d[i]) > -16;
        const low = noise(X * 0.021 + 60, Y * 0.021);
        const stony = noise(X * 0.034 + 9, Y * 0.034 + 20);
        const grassy = noise(X * 0.05 + 80, Y * 0.05);
        if (wet || low > 0.66) { const [x, y] = spot((rand() - 0.5) * 6); under.oval(mud, wet ? 0.3 : 0.17, x, y, 6 + rand() * 3, 2.6 + rand() * 1.6, turn); }
        // The verge is ragged: tongues of turf come in over the edge, thickest where few feet go.
        for (const side of [-1, 1]) {
          if (i < 2 || i > n - 4 || rand() > 0.36 + grassy * 0.5 + light * 0.2) continue;
          const [x, y] = spot(side * half * (1.02 + rand() * 0.24 - light * 0.1));
          if (season !== 3) under.oval(blades[1], 0.4, x, y, 2 + rand() * 3.4, 0.9 + rand() * 1.1, turn + (rand() - 0.5) * 0.6);
          for (let k = 0, m = (near ? 2 : 1) + Math.floor(rand() * (3 + grassy * 5) * (near ? 1 : 0.6)); k < m; k++) {
            const [a, b] = [x + (rand() - 0.5) * 6, y + (rand() - 0.5) * 2.2];
            const h = 1.2 + rand() * rand() * 4;
            const d = (rand() - 0.35) * 2.2;
            over.blade(blades[Math.floor(rand() * 3)], 0.85, a, b, d, -h, 0.75);
          }
        }
        if (!r.track && light > 0.2 && i > 3 && i < n - 5 && noise(X * 0.043 + 31, Y * 0.043) > 0.34) for (let k = 0; k < (near ? 2 + light * 3 : 1.5); k++) {
          const [x, y] = spot((rand() - 0.5) * 3.4);
          over.blade(blades[Math.floor(rand() * 3)], 0.75, x, y, (rand() - 0.4) * 1.3, -1 - rand() * 1.5, 0.7);
        }
        // Grit, trodden in.
        for (let k = 0; k < (near ? 6 : 1); k++) { const [x, y] = spot((rand() + rand() - 1) * half * 1.1); const q = 0.3 + rand() * 0.35; ink.at(rand() < 0.5 ? mud : dust, 0.55).rect(x, y, q * 1.3, q); }
        // Stones: a few large, many small, most of them kicked to the side; half sunk, so they are near the colour of the earth.
        for (let k = 0, m = (r.track ? 1 : 1.2) + stony * stony * 5; k < m; k++) {
          const z = rand();
          const e = (rand() < 0.5 ? -1 : 1) * half * (z > 0.8 ? 0.8 + rand() * 0.3 : 1.06 - rand() * rand());
          if (rand() < 0.35 || (r.track && Math.abs(e) < half * 0.9)) { rand(); continue; }
          const q = 0.38 + z ** 7 * 1.9 + z * z * 0.35;
          const [x, y] = spot(e);
          this.pebble(ink, x, y, q, q * (0.56 + rand() * 0.24), rand() * 3, rand(), season, near);
        }
        if (!r.track) {
          // Prints. The hoof is cloven, for these are oxen and sheep; people leave a sole and a heel.
          for (let k = 0; k < (near ? 1.4 + r.wear * 0.7 : 0.5); k++) {
            const e = (rand() + rand() - 1) * half * 0.85;
            const [x, y] = spot(e);
            const a = turn + (rand() - 0.5) * 0.7 + (rand() < 0.5 ? Math.PI : 0);
            const [c, s] = [Math.cos(a), Math.sin(a)];
            const deep = wet || low > 0.6 ? 0.44 : 0.27;
            if (rand() < 0.55) {
              for (const o of [-0.42, 0.42]) { ink.oval(mud, deep, x - s * o, y + c * o * 0.8, 0.95, 0.36, a + o * 0.35); if (near) ink.oval(dust, 0.22, x - s * o + 0.35, y + c * o * 0.8 + 0.32, 0.8, 0.16, a); }
            } else for (let q = 0; q < 2; q++) {
              const [px, py] = [x + c * q * 3.6 - s * (q ? 0.8 : -0.8), y + s * q * 3.6 + c * (q ? 0.65 : -0.65)];
              ink.oval(mud, deep * 0.8, px, py, 0.95, 0.42, a); ink.oval(mud, deep * 0.8, px - c * 1.2, py - s * 1.2, 0.42, 0.34, a);
            }
          }
          // After rain the low lengths of the ruts hold water; in winter it is ice.
          if (season !== 1 && low > (season === 2 ? 0.58 : 0.64) && rand() < 0.22 + r.wear * 0.06) {
            const side = rand() < 0.5 ? -1 : 1;
            const [x, y] = spot(side * 2.9 + (rand() - 0.5) * 1.6);
            const q = 2 + rand() * 3.4;
            const t = 0.85 + rand() * 0.75;
            const e = turn + (rand() - 0.5) * 0.2;
            for (const [o, m, u] of [[0, 1, 0], [-0.9, 0.66, 0.3], [0.85, 0.5, -0.35]]) {
              const [px, py] = [x + tx * o * q - ty * u, y + ty * o * q + tx * u];
              under.oval('#2b1f13', 0.3, px, py + 0.1, q * m + 1.3, t * m + 0.9, e);
              ink.oval(season === 3 ? '#b4c3cd' : '#55574f', season === 3 ? 0.75 : 0.78, px, py, q * m, t * m, e);
              if (o >= 0) ink.oval(season === 3 ? '#dbe5ea' : '#87979a', season === 3 ? 0.5 : 0.42, px + q * m * 0.1, py + t * m * 0.3, q * m * 0.66, t * m * 0.34, e);
            }
          }
        }
        // What has been dropped or has blown here.
        const farm = farms.some(([fx, fy]) => Math.hypot(X - fx, (Y - fy) * 1.3) < 105);
        if (farm && season !== 3) for (let k = 0; k < (season === 2 ? 7 : 3); k++) { const [x, y] = spot((rand() + rand() - 1) * half * 1.2); const a = rand() * 3.14; const q = 0.8 + rand() * 1.3; over.blade(rand() < 0.5 ? '#c9ab66' : '#a98a4c', 0.8, x, y, Math.cos(a) * q, Math.sin(a) * q * 0.7, 0.5); }
        if (season === 2) for (let k = 0, m = 0.4 + this.ground.read(this.ground.wood, X, l.d[i]) * 5 + (grassy > 0.6 ? 1 : 0); k < m; k++) { if (rand() < 0.4) continue; const [x, y] = spot((rand() < 0.5 ? -1 : 1) * half * (1.05 - rand() * rand() * 0.8)); over.oval(['#96602c', '#b3833c', '#74482a'][Math.floor(rand() * 3)], 0.8, x, y, 0.75, 0.42, rand() * 3); }
        // Snow lies thin and broken where few feet go, and in long drifts at the edge.
        if (season === 3) for (let k = 0; k < 6; k++) {
          const side = rand() < 0.5 ? -1 : 1;
          const patchy = noise(X * 0.045 + side * 13, Y * 0.045);
          const e = side * (1.1 - rand() * rand() * (patchy > 0.5 ? 0.8 : 0.3) * (0.6 + light * 0.4));
          const [f, a, b, c, d] = [rand() * 8, rand(), rand(), rand(), rand()];
          if (rand() > patchy * 1.6) continue;
          const [x, y] = spot(e * half, f);
          over.oval('#8ea3b8', 0.22, x + 0.7, y + 0.6, 2 + a * 5.4, 0.6 + b * 1.4, turn + (c - 0.5) * 0.4);
          over.oval('#dfe7ec', d < 0.5 ? 0.26 : 0.44, x, y, 2 + a * 5.4, 0.5 + b * 1.3, turn + (c - 0.5) * 0.4);
        }
      }
      if (r.track) this.crossings(g, r, l, season, res, seen);
    }
    under.lay(); ink.lay(); over.lay();
  }

  /** One stone in the earth: its dark side, itself, and a paler top on the larger. */
  private pebble(ink: Ink, x: number, y: number, a: number, b: number, lean: number, z: number, season: Season, near: boolean): void {
    const c = STONE[season === 3 ? 1 : 0][Math.floor(z * 5)];
    if (near || a > 0.8) ink.oval('#1c140c', 0.42, x + a * 0.32, y + b * 0.42, a * 1.04, b * 1.02, lean);
    ink.lump(c, 0.92, x, y, a, b, lean, z);
    if (near && a > 0.75) ink.oval('#efe6d0', 0.2, x - a * 0.25, y - b * 0.3, a * 0.5, b * 0.36, lean);
  }

  /**
   * A stoned track: cobbles pitched in rough courses across it, with their joints full of earth, a kerb of long stones,
   * and two smooth ways worn down by hoof and wheel. Moss keeps to the side; here and there it has been mended.
   */
  private cobbles(g: CanvasRenderingContext2D, l: Line, wear: number, id: number, season: Season, res: number, seen: (x: number, y: number, m: number) => boolean): void {
    const half = 6.6 + wear * 0.5;
    const n = l.far.length;
    const total = l.far[n - 1];
    const near = res > 1;
    const ink = new Ink(g, res);
    const top = new Ink(g, res);
    const tones = STONE[season === 3 ? 1 : 0];
    // From further off fewer and larger do as well.
    const big = near ? 1 : 1.3;
    // The bed they are set in.
    g.strokeStyle = season === 3 ? '#575148' : '#4b3d2b';
    g.lineCap = 'butt';
    for (const [wide, a] of [[half * 2 + 1.6, 0.34], [half * 2 - 0.6, 0.45]]) {
      g.globalAlpha = a; g.lineWidth = wide; g.beginPath();
      let on = false;
      for (let i = 0; i < n; i++) { if (l.over[i] === DECK || l.far[i] < 5 || l.far[i] > total - 5) { on = false; continue; } if (on) g.lineTo(l.x[i], l.y[i]); else { g.moveTo(l.x[i], l.y[i]); on = true; } }
      g.stroke();
    }
    g.lineCap = 'round';
    g.globalAlpha = 1;
    let i = 0;
    for (let j = 0, f = 0; f < total; j++) {
      const rand = stream(id * 613 + j * 4099);
      const course = (2.5 + rand() * 0.9) * big;
      f += course;
      while (i < n - 2 && l.far[i + 1] < f) i++;
      const over = l.over[i];
      const end = Math.min(f, total - f);
      if (over === DECK || end < 7) continue;
      const t = (f - l.far[i]) / Math.max(0.01, l.far[i + 1] - l.far[i]);
      const [dx, dy] = [l.x[i + 1] - l.x[i], l.y[i + 1] - l.y[i]];
      const m = Math.hypot(dx, dy) || 1;
      const [tx, ty] = [dx / m, dy / m];
      const [cx, cy] = [l.x[i] + dx * t, l.y[i] + dy * t];
      if (!seen(cx, cy, 14)) continue;
      const turn = Math.atan2(ty, tx);
      const at = (e: number, s: number): [number, number] => [cx + ty * e + tx * s, cy - tx * e + ty * s];
      // A length mended with whatever came to hand, and lengths where the earth has closed over it.
      const mend = noise(cx * 0.024 + 200, cy * 0.024) > 0.68;
      const lost = noise(cx * 0.05 + 40, cy * 0.05);
      const bowed = (e: number) => -Math.abs(e) * 0.12;
      for (let e = -half + 1.2 + rand() * 0.8; e < half - 1.2;) {
        const wide = ((mend ? 1.5 : 2) + rand() * rand() * (mend ? 1.6 : 2.4)) * big;
        const k = e + wide / 2;
        e += wide + 0.25;
        const [a, b, c, d] = [rand(), rand(), rand(), rand()];
        const rut = Math.abs(Math.abs(k) - 3) < 1.3;
        if (!over && d < (rut ? 0.1 : 0.05) + Math.max(0, lost - 0.55) * (rut ? 2.4 : 1.5)) continue;
        const [x, y] = at(k + (a - 0.5) * 0.5, bowed(k) + (b - 0.5) * 0.8);
        const deep = course * (0.4 + c * 0.1);
        const lean = turn + (a - 0.5) * 0.35;
        // Set across the way, so its long side is square to the road; worn ones are flatter and darker.
        const tone = near ? Math.max(0, Math.min(4, Math.floor(b * 4.2 + (rut ? -0.7 : 0.3) + (mend ? 0.8 : 0)))) : b < 0.5 || rut ? 1 : 2;
        if (near) ink.oval('#150f09', 0.4, x + 0.36, y + 0.42, deep * 1.06, wide * 0.5, lean);
        top.lump(tones[tone], !near ? 0.68 : d > 0.78 && !over ? 0.6 : 0.93, x, y, deep, wide * 0.47, lean, c);
        if (near && (rut ? a < 0.5 : a < 0.75)) top.oval('#fff2d6', rut ? 0.07 : 0.14, x - deep * 0.28, y - deep * 0.3, deep * 0.5, wide * 0.24, lean);
      }
      for (const side of [-1, 1]) {
        const [a, b, c, d] = [rand(), rand(), rand(), rand()];
        // The kerb: every other course, laid lengthways. Some have been knocked out and lie beside it.
        if ((j + (side > 0 ? 1 : 0)) % 2 === 0 && end > 13) {
          const out = d < 0.1;
          if (d > 0.84) continue;
          const [x, y] = at(side * (half + (out ? 2.6 + a * 2 : 0.1 + (a - 0.5) * 0.6)), course * 0.5);
          const long = 1.6 + b * b * 1.3;
          const deep = 0.9 + c * 0.42;
          const lean = turn + (a - 0.5) * (out ? 2 : 0.22);
          ink.oval('#120d08', 0.36, x + 0.55, y + 0.6, long * 1.05, deep * 1.08, lean);
          top.lump(tones[near ? Math.floor(c * 4.2) : 2], near ? 0.92 : 0.66, x, y, long, deep, lean, b);
          if (near) top.oval('#fff2d6', 0.17, x - 0.35, y - 0.35, long * 0.62, deep * 0.4, lean);
        }
        // Moss and small weeds in the joints near the edge, where no wheel comes.
        if (season !== 3 && noise(cx * 0.045 + side * 21, cy * 0.045) > 0.46) for (let k = 0; k < 2; k++) {
          const [x, y] = at(side * (half - 0.4 - rand() * rand() * 3.4), rand() * course);
          top.oval(rand() < 0.5 ? '#5c6a32' : '#75803f', 0.5, x, y, 0.7 + rand() * 1.1, 0.45 + rand() * 0.5, turn);
        }
        if (season === 3 && rand() < 0.5) { const [x, y] = at(side * (half - rand() * rand() * 6), 0); top.oval('#e2e9ee', 0.42, x, y, 1.6 + rand() * 2.6, 0.5 + rand() * 0.9, turn); }
      }
    }
    ink.lay(); top.lay();
    // The two worn ways, polished pale, with mud along them in the wet half of the year.
    for (const side of [-1, 1]) {
      g.beginPath();
      let on = false;
      for (let k = 0; k < n; k++) {
        if (l.over[k] === DECK || l.far[k] < 8 || l.far[k] > total - 8) { on = false; continue; }
        const [a, b] = [Math.max(0, k - 1), Math.min(n - 1, k + 1)];
        const m = Math.hypot(l.x[b] - l.x[a], l.y[b] - l.y[a]) || 1;
        const o = side * (3 + (noise(l.x[k] * 0.05, l.y[k] * 0.05 + side * 3) - 0.5) * 1.2);
        const [x, y] = [l.x[k] + ((l.y[b] - l.y[a]) / m) * o, l.y[k] - ((l.x[b] - l.x[a]) / m) * o];
        if (on) g.lineTo(x, y); else { g.moveTo(x, y); on = true; }
      }
      g.strokeStyle = season === 1 ? '#a08a66' : '#4a3825';
      for (const [wide, a] of near ? [[2.6, 0.13], [1.4, 0.15]] : [[2, 0.2]]) { g.globalAlpha = a; g.lineWidth = wide; g.stroke(); }
    }
    g.globalAlpha = 1;
  }
  /** Where a stoned road ends or meets another, the stones go round the flag in rings, more broken toward the outside. */
  private crossings(g: CanvasRenderingContext2D, r: Way, l: Line, season: Season, res: number, seen: (x: number, y: number, m: number) => boolean): void {
    const tones = STONE[season === 3 ? 1 : 0];
    for (const i of [0, l.x.length - 1]) {
      const node = r.path[i ? r.path.length - 1 : 0];
      const [x, y] = [l.x[i], l.y[i]];
      if (l.over[i] || !seen(x, y, 16)) continue;
      const rand = stream(node * 7 + 2);
      const ink = new Ink(g, res);
      const top = new Ink(g, res);
      ink.oval('#4b3d2b', 0.5, x, y, 9, 7, 0);
      for (let d = 1.4; d < 10; d += 2.35) {
        const count = Math.max(3, Math.round((d * 6.28) / 2.9));
        const spin = rand() * 6;
        for (let k = 0; k < count; k++) {
          const a = spin + ((k + (rand() - 0.5) * 0.3) / count) * 6.283;
          const q = d + (rand() - 0.5) * 0.7;
          const [px, py] = [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.78];
          const [u, v, z] = [rand(), rand(), rand()];
          if (u < (d > 7 ? 0.42 : 0.1)) continue;
          const lean = Math.atan2(Math.cos(a) * 0.78, -Math.sin(a));
          ink.oval('#150f09', 0.4, px + 0.36, py + 0.42, 1.35 + v * 0.4, 1, lean);
          top.lump(tones[Math.floor(z * 4.4)], 0.92, px, py, 1.25 + v * 0.4, 0.92, lean, v);
          if (z > 0.4) top.oval('#fff2d6', 0.1, px - 0.3, py - 0.3, 0.7, 0.4, lean);
        }
      }
      ink.lay(); top.lay();
    }
  }

  /**
   * A low causeway: a stoned road carried through wide water on a bank of boulders, with gaps under it for the stream.
   * The river runs from left to right, so it heaps up white on that side and lies in shade on the other.
   */
  private causeway(g: CanvasRenderingContext2D, xs: number[], ys: number[], season: Season): void {
    const n = xs.length;
    const half = 8.6;
    const nose = (i: number): [number, number] => { const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)]; const [tx, ty] = [xs[b] - xs[a], ys[b] - ys[a]]; const m = Math.hypot(tx, ty) || 1; return [ty / m, -tx / m]; };
    const rand = stream(Math.round(xs[0] * 3 + ys[0]));
    const strip = (w: number, dx: number, dy: number, c: string, rough = 0) => {
      const q = stream(Math.round(xs[0] + w * 7));
      g.fillStyle = c;
      g.beginPath();
      for (const side of [1, -1]) for (let k = 0; k < n; k++) { const i = side > 0 ? k : n - 1 - k; const [nx, ny] = nose(i); const j = w + (q() - 0.5) * rough; g.lineTo(xs[i] + nx * side * j + dx, ys[i] + ny * side * j + dy); }
      g.closePath(); g.fill();
    };
    g.globalAlpha = 1;
    for (const [w, a] of [[3, 0.16], [1.5, 0.2], [0, 0.26]]) strip(half + w, 5, 5.5, `rgba(8,18,24,${a})`, 2);
    strip(half + 0.6, 0, 4.6, '#3d3a33', 1.6);
    strip(half + 0.4, 0, 2.6, '#57534a', 1.4);
    // Boulders along both feet, wet and dark where the water has them, and the broken water about them.
    let far = 0;
    let next = 4;
    let gap = 12;
    for (let i = 1; i < n; i++) {
      far += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
      const [nx, ny] = nose(i);
      while (next < far) {
        next += 3.4 + rand() * 2.6;
        for (const side of [1, -1]) {
          const up = nx * side < 0;
          const o = half + 0.6 + rand() * 1.6;
          const [x, y] = [xs[i] + nx * side * o, ys[i] + ny * side * o + 3.2];
          const r = 2 + rand() * 1.5;
          const v = 84 + rand() * 34;
          g.fillStyle = 'rgba(8,16,20,.5)'; g.beginPath(); g.ellipse(x + (up ? 0 : 1.6), y + 1.6, r * 1.2, r * 0.8, 0, 0, 7); g.fill();
          g.fillStyle = `rgb(${v * 0.62},${v * 0.6},${v * 0.55})`; g.beginPath(); g.ellipse(x, y, r, r * 0.78, 0, 0, 7); g.fill();
          g.fillStyle = `rgb(${v + (season === 3 ? 60 : 8)},${v + (season === 3 ? 64 : 3)},${v - 8 + (season === 3 ? 74 : 0)})`; g.beginPath(); g.ellipse(x - r * 0.15, y - r * 0.3, r * 0.82, r * 0.52, 0, 0, 7); g.fill();
          if (up || rand() < 0.35) { g.strokeStyle = `rgba(216,226,224,${up ? 0.5 : 0.28})`; g.lineWidth = 0.8; g.beginPath(); g.ellipse(x - (up ? r * 0.5 : -r * 0.6), y + 0.7, r * 0.9, r * 0.7, 0, up ? 2 : -0.9, up ? 4.6 : 1.1); g.stroke(); }
        }
      }
      if (far > gap && i < n - 1) {
        gap += 26;
        // A gap for the stream, spanned by a slab, and the race that comes out of it.
        for (const side of [1, -1]) {
          const [x, y] = [xs[i] + nx * side * (half + 1.4), ys[i] + ny * side * (half + 1.4) + 3.4];
          g.fillStyle = 'rgba(8,13,16,.88)'; g.beginPath(); g.ellipse(x, y, 2 + Math.abs(ny) * 2, 2.8, 0, 0, 7); g.fill();
          if (nx * side >= -0.2) { g.strokeStyle = 'rgba(210,222,222,.34)'; g.lineWidth = 0.7; g.beginPath(); for (const o of [-1.2, 0.6, 1.9]) { g.moveTo(x + 2, y + o); g.quadraticCurveTo(x + 9, y + o * 1.5 - 0.6, x + 16 + rand() * 7, y + o * 2.2); } g.stroke(); }
        }
      }
    }
    strip(half - 0.2, 0, 0, season === 3 ? '#8f8d86' : '#6b6353', 1.2);
    strip(half - 2.4, -0.3, -0.3, season === 3 ? '#a3a29c' : '#7c705a', 1.6);
  }

  /** What no scythe reaches grows rank round a yard: nettles, dock and long grass, wherever nobody treads. */
  private yardside(g: CanvasRenderingContext2D, x0: number, y0: number, w: number, res: number, now: Laying, trod: ReadonlySet<number>): void {
    const { season } = now;
    const under = new Ink(g, res);
    const ink = new Ink(g, res);
    const winter = season === 3;
    const leaf = [['#34491f', '#48602c', '#62793b'], ['#2c401b', '#3d5525', '#547034'], ['#4e5326', '#6b6a34', '#8c7c42'], ['#7d7254', '#958a6a', '#6a604a']][season];
    const kept = this.tended(x0, y0, w, now);
    for (const q of now.yards) {
      const top = TOP - this.ground.heightAt(q.x, q.y);
      if (!touches([q.x - q.w, q.y + top - q.d, q.x + q.w, q.y + top + q.d], x0, y0, w, 30)) continue;
      const rand = stream(Math.round(q.x * 7 + q.y * 3));
      const spots: [number, number, number, number][] = [];
      for (let a = 0; a < 6.28; a += 5.5 / q.w) {
        const o = 1.02 + rand() * 0.2;
        const [fx, fy] = [q.x + Math.cos(a) * q.w * o, q.y + Math.sin(a) * q.d * o];
        const [z, u] = [rand(), Math.floor(rand() * 9999)];
        if (noise(fx * 0.03 + 300, fy * 0.03) < 0.53 || this.ground.shore(fx, fy) > -6 || this.ground.beckAt(fx, fy) > -4) continue;
        const y = TOP + fy - this.ground.heightAt(fx, fy);
        if (!trod.has(Math.round(y / 8) * 8192 + Math.round(fx / 8)) && !kept(fx, y, fx, fy)) spots.push([fx, y, z, u]);
      }
      for (const [x, y, z, u] of spots.sort((a, b) => a[1] - b[1])) {
        const r = stream(u);
        const nettle = noise(x * 0.02 + 7, y * 0.02) > 0.45;
        under.oval('#0e120a', winter ? 0.14 : 0.24, x + 1.6, y + 0.6, 4.6, 1.7, 0.1);
        if (nettle) for (let k = 0; k < 5; k++) {
          // A nettle: one straight stem, its leaves in pairs, shorter as they climb.
          const [a, b] = [x + (r() + r() - 1) * 6, y + (r() - 0.5) * 4];
          const h = (season === 0 ? 2.6 : 4) + r() * r() * 4.4;
          const d = (r() - 0.4) * 1.4;
          ink.blade(leaf[0], 0.85, a, b, d, -h, 0.7);
          if (winter) continue;
          for (let t = 0.25; t < 1.02; t += 0.19) for (const side of [-1, 1]) ink.oval(leaf[side < 0 ? 2 : 1], 0.85, a + d * t + side * (1.35 - t * 0.7), b - h * t + 0.25, 1.15 - t * 0.5, 0.5, side * 0.5);
        } else for (let k = 0; k < 8 + z * 5; k++) {
          const [a, b] = [x + (r() - 0.5) * 8, y + (r() - 0.5) * 2.6];
          const h = 2.4 + r() * 4.4;
          const d = (r() - 0.35) * 3;
          ink.blade(leaf[Math.floor(r() * 3)], 0.85, a, b, d, -h, 0.75);
        }
      }
    }
    under.lay(); ink.lay();
  }

  /** Where a yard reaches into the water it stands on made ground: stone along the edge, and trodden earth behind it. */
  private footing(g: CanvasRenderingContext2D, q: { x: number; y: number; w: number; d: number }, season: Season): void {
    const wet: [number, number, number][] = [];
    for (let v = -q.d; v <= q.d; v += 4) for (let u = -q.w; u <= q.w; u += 4) {
      const e = Math.hypot(u / q.w, v / q.d);
      if (e <= 1 && this.ground.shore(q.x + u, q.y + v) > -4) wet.push([q.x + u, TOP + q.y + v - this.ground.heightAt(q.x + u, q.y + v), e]);
    }
    if (!wet.length) return;
    const rand = stream(Math.round(q.x * 5 + q.y));
    const blobs = (c: string, dx: number, dy: number, r: number) => { g.fillStyle = c; g.beginPath(); for (const [x, y] of wet) { g.moveTo(x + dx + r, y + dy); g.ellipse(x + dx, y + dy, r, r * 0.8, 0, 0, 7); } g.fill(); };
    blobs('rgba(8,18,24,.34)', 3.4, 5.5, 5);
    blobs('#47433b', 0, 3.6, 4.6);
    blobs(season === 3 ? '#b4b6b2' : '#77684d', 0, 0, 4.4);
    blobs(season === 3 ? '#c2c6c5' : '#83735a', -0.6, -0.8, 3);
    for (const [x, y, e] of wet) if (e > 0.86) for (let i = 0; i < 2; i++) {
      const r = 1.7 + rand() * 1.5;
      const [a, b] = [x + (rand() - 0.5) * 4, y + 1.8 + rand() * 2.2];
      const v = 96 + rand() * 34;
      g.fillStyle = 'rgba(8,14,18,.5)'; g.beginPath(); g.ellipse(a + 0.7, b + 1.1, r * 1.1, r * 0.8, 0, 0, 7); g.fill();
      g.fillStyle = `rgb(${v * 0.66},${v * 0.64},${v * 0.58})`; g.beginPath(); g.ellipse(a, b, r, r * 0.78, 0, 0, 7); g.fill();
      g.fillStyle = season === 3 ? '#d5dcdf' : `rgb(${v + 6},${v + 1},${v - 10})`; g.beginPath(); g.ellipse(a - 0.2, b - r * 0.3, r * 0.8, r * 0.5, 0, 0, 7); g.fill();
    }
  }

  /** Two or three long slabs over a beck. */
  private clapper(g: CanvasRenderingContext2D, xs: number[], ys: number[], season: Season): void {
    const n = xs.length - 1;
    let [ax, ay, bx, by] = [xs[0], ys[0], xs[n], ys[n]];
    const m = Math.hypot(bx - ax, by - ay) || 1;
    const [tx, ty] = [(bx - ax) / m, (by - ay) / m];
    ax -= tx * 5; ay -= ty * 5; bx += tx * 5; by += ty * 5;
    const r = stream(Math.round(ax * 3 + ay));
    const [nx, ny] = [ty, -tx];
    g.globalAlpha = 1;
    const slab = (o: number, w: number, c: string, dx = 0, dy = 0) => { g.fillStyle = c; g.beginPath(); for (const [e, s] of [[0, -1], [1, -1], [1, 1], [0, 1]]) { const j = (r() - 0.5) * 1.6; const [px, py] = e ? [bx, by] : [ax, ay]; g.lineTo(px + nx * (o + s * w) + tx * j + dx, py + ny * (o + s * w) + ty * j + dy); } g.closePath(); g.fill(); };
    for (const o of [-3.6, 0.2, 3.8]) {
      slab(o, 2, 'rgba(12,16,18,.5)', 2.2, 2.6);
      slab(o, 1.75, '#4f4b43', 0, 1.6);
      slab(o, 1.75, season === 3 ? '#b9bfc0' : ['#8a8578', '#7d7a70', '#938c7b'][Math.floor(r() * 3)]);
      g.fillStyle = 'rgba(104,112,66,.35)'; g.beginPath(); g.ellipse((ax + bx) / 2 + nx * o + (r() - 0.5) * m * 0.6, (ay + by) / 2 + ny * o, 1.8, 0.9, 0, 0, 7); g.fill();
    }

  }
}
