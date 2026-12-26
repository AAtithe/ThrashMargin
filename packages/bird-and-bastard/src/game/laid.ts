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
}
interface Square { c: HTMLCanvasElement; s: HTMLCanvasElement; /** How the ground lay last season, while the one fades into the other. */ was: HTMLCanvasElement | null; at: number; season: Season; sign: string; cast: string; used: number; /** The laying it was last checked against. */ of: Laying | null }

const SIDE = 512;
const BUCKET = 128;
/** The furthest anything reaches from where it stands. */
const REACH = 150;
/** Milliseconds for the paths and scrub of one season to give way to the next. */
const FADE = 1600;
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
    for (let j = Math.floor(T / w); j <= Math.floor(B / w); j++) for (let i = Math.floor(L / w); i <= Math.floor(R / w); i++) cells.push([(i - mx) ** 2 + (j - my) ** 2, i, j]);
    cells.sort((a, b) => a[0] - b[0]);
    let spent = 0;
    // A new square takes several milliseconds: one or two a frame, and while the view is moving in or out only where there is nothing to show instead.
    const most = 8;
    const time = performance.now();
    for (const [, i, j] of cells) {
      const key = `${res}/${i}/${j}`;
      let q = this.squares.get(key);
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
            const s = this.shade(i * w, j * w, w, res, now);
            q = { c, s: s ?? blank(), was: null, at: 0, season: now.season, sign, cast: s ? cast : '', used: this.frame, of: s ? now : null };
            this.squares.set(key, q);
          }
        } else {
          if (q.sign !== sign) {
            if (q.season !== now.season) { q.was = q.c; q.at = time; q.season = now.season; }
            q.c = this.paint(i * w, j * w, w, res, now);
            q.sign = sign;
          }
          const s = q.cast !== cast ? this.shade(i * w, j * w, w, res, now) : null;
          if (s) { q.s = s; q.cast = cast; }
          if (q.cast === cast) q.of = now;
        }
        spent += performance.now() - start;
      }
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
    // Two and a half screens of them, so what is held follows the screen and not the dale.
    const budget = Math.max(16, Math.ceil(cells.length * 2.5));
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
    const trod = new Set<number>();
    const tread = (x: number, y: number) => { const i = Math.round(x / 8); const j = Math.round(y / 8); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) trod.add((j + b) * 8192 + i + a); };
    for (const r of now.ways) { const l = this.ways.line(r.path); if (touches(l.box, x0, y0, w, 40)) for (let i = 0; i < l.x.length; i += 2) tread(l.x[i], l.y[i]); }
    for (const n of this.nodes(x0 - 60, y0 - 60, x0 + w + 60, y0 + w + 60)) {
      if (now.taken.has(n)) continue;
      const q = this.growth(n);
      if (!q) continue;
      const [fx, fy] = this.ground.flat(n);
      const [x, y] = [fx + q.dx, TOP + fy + q.dy - this.ground.heightAt(fx + q.dx, fy + q.dy)];
      if (touches([x, y, x, y], x0, y0, w, 60) && !trod.has(Math.round(y / 8) * 8192 + Math.round(x / 8))) each(q, x, y);
    }
  }
  private bush(q: NonNullable<ReturnType<typeof scrubAt>>, season: Season, res: number): Kept {
    return this.sprites.get(`scrub/${q.kind}/${q.variant}/${season}/lay${res}`, SCRUB_ROOM, 1, season, st => drawScrub(st, q.kind, q.variant), { res: Math.min(3, Math.max(0.75, res)), now: true })!;
  }

  private paint(x0: number, y0: number, w: number, res: number, now: Laying): HTMLCanvasElement {
    const g = this.canvas(SIDE, res, x0, y0);
    const lines = now.ways.map(r => ({ r, l: this.ways.line(r.path) })).filter(q => touches(q.l.box, x0, y0, w, 40));
    const doors = now.doors.filter(d => { const x = this.at[d.to * 2]; const y = this.at[d.to * 2 + 1]; return touches([x, y, x, y], x0, y0, w, 140); });
    for (const y of now.yards) if (touches([y.x, y.y, y.x, y.y], x0, y0, w, 90)) this.footing(g, y, now.season);
    this.earth(g, lines, doors, now.season, res);
    this.wild(x0, y0, w, now, (q, x, y) => lay(g, this.bush(q, now.season, res), x, y, q.k));
    return g.canvas;
  }

  /** The shadows, or null while the picture of something that throws one is still to be made. */
  private shade(x0: number, y0: number, w: number, res: number, now: Laying): HTMLCanvasElement | null {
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
  private earth(g: CanvasRenderingContext2D, lines: { r: Way; l: Line }[], doors: Laying['doors'], season: Season, res: number): void {
    const [mud, earth, crown, dust] = EARTH[season];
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
        const kind = l.over[i];
        if (kind !== was) {
          const into: Run | null = kind === DECK ? null : { x: [], y: [], wide, ford: [was === WET, false], dry: r.track };
          if (run && kind === WET) run.ford![1] = true;
          if (into) { (kind === WET ? wet : runs).push(into); if (i && was !== DECK) { into.x.push(l.x[i - 1]); into.y.push(l.y[i - 1]); } }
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
        for (const i of [0, n - 1]) { if (r.ford?.[i ? 1 : 0]) continue; p.moveTo(r.x[i] + dx + half * r.wide * 0.97, r.y[i] + dy); p.arc(r.x[i] + dx, r.y[i] + dy, half * r.wide * 0.97, 0, 7); }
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
    for (const [half, a] of [[12.6, 0.1], [11.3, 0.13], [10.1, 0.18]]) coat(half, 0.75, 3, mud, a);
    coat(8.9, 0.75, 3, mud, 0.62, -0.5, -0.6);
    coat(7.7, 0.72, 3, earth, 0.5, 0.5, 0.5);
    coat(7, 0.7, 3, earth, 0.82, 0.4, 0.4);
    for (const [half, a] of [[5.6, 0.2], [4.4, 0.24], [3, 0.24]]) coat(half, 1.1, 11, crown, a, -0.3, -0.4);
    g.globalAlpha = 1;
    if (res < 1) return;

    if (res > 0.9) this.crossings(g, lines, season);
    for (const { r, l } of lines) {
      const n = l.x.length;
      const rand = stream(r.path[0] * 131 + r.path[r.path.length - 1] * 17 + 5);
      const nose = (i: number): [number, number, number, number] => { const a = Math.max(0, i - 1); const b = Math.min(n - 1, i + 1); const [tx, ty] = [l.x[b] - l.x[a], l.y[b] - l.y[a]]; const m = Math.hypot(tx, ty) || 1; return [ty / m, -tx / m, tx / m, ty / m]; };
      if (r.track) this.cobbles(g, l, r.wear, rand, season, res);
      else {
        // Two ruts where sleds and hooves go, holding the damp, broken where the ground is hard.
        for (const side of [-1, 1]) {
          g.beginPath();
          let on = false;
          for (let i = 0; i < n; i++) {
            const hard = l.over[i] || noise(l.x[i] * 0.05 + side * 9, l.y[i] * 0.05) < 0.36;
            const [nx, ny] = nose(i);
            const k = side * (2.7 + (noise(l.x[i] * 0.04, l.y[i] * 0.04 + side * 5) - 0.5) * 2.4);
            if (hard) on = false;
            else if (on) g.lineTo(l.x[i] + nx * k, l.y[i] + ny * k);
            else { g.moveTo(l.x[i] + nx * k, l.y[i] + ny * k); on = true; }
          }
          g.strokeStyle = mud; g.globalAlpha = 0.16 + r.wear * 0.05; g.lineWidth = 2.1; g.stroke();
          g.globalAlpha = 0.2 + r.wear * 0.06; g.lineWidth = 1; g.stroke();
        }
        g.globalAlpha = 1;
      }
      for (let i = 0; i < n - 1; i++) {
        const [nx, ny, tx, ty] = nose(i);
        for (let k = 0; k < 5; k++) {
          const e = (rand() - 0.5) * 2;
          const f = rand() * 8;
          const [x, y] = [l.x[i] + nx * e * 10.5 + tx * f, l.y[i] + ny * e * 9.5 + ty * f];
          const z = rand();
          const t = rand();
          if (l.over[i]) continue;
          const edge = Math.abs(e);
          if (edge > 0.62 && t < 0.42) {
            // Grass leaning in over the edge.
            g.strokeStyle = season === 3 ? (z < 0.5 ? '#c3c6bd' : '#8d8a74') : [['#4d6330', '#6e8443', '#8b9a58'], ['#465c2b', '#67803e', '#90985a'], ['#5d5f2f', '#847b41', '#a3925a']][season][Math.floor(z * 3)];
            g.lineWidth = 0.55;
            g.beginPath();
            for (let b = -1; b < 2; b++) { g.moveTo(x + b * 0.8, y); g.quadraticCurveTo(x + b, y - 1.8, x + b * 1.7 + (z - 0.5) * 1.5, y - 2.8 - z * 2); }
            g.stroke();
          } else if (t > 0.6) {
            const q = 0.45 + z * z * 1.5;
            g.fillStyle = 'rgba(24,17,10,.38)';
            g.beginPath(); g.ellipse(x + q * 0.5, y + q * 0.4, q * 1.1, q * 0.75, 0, 0, 7); g.fill();
            g.fillStyle = z < 0.4 ? dust : z < 0.72 ? '#8b8272' : '#a49a86';
            g.beginPath(); g.ellipse(x, y, q, q * 0.72, e, 0, 7); g.fill();
          } else if (t > 0.53 && edge < 0.7) {
            // Scuffs and hoof marks.
            g.fillStyle = z < 0.5 ? 'rgba(44,31,18,.2)' : 'rgba(196,172,128,.17)';
            g.beginPath(); g.ellipse(x, y, 1.6 + z * 1.7, 0.8 + z * 0.6, Math.atan2(ty, tx), 0, 7); g.fill();
          }
        }
        // After rain the low places hold water; in winter they are ice.
        if (season !== 1 && !l.over[i] && rand() < (season === 2 ? 0.012 : 0.007) * (1 + r.wear * 0.4)) {
          const x = l.x[i] + (rand() - 0.5) * 5; const y = l.y[i] + (rand() - 0.5) * 4; const q = 2.4 + rand() * 3;
          // A few small pools run together, along the ruts.
          const turn = Math.atan2(ty, tx);
          const pool = (grow: number, c: string) => { g.fillStyle = c; g.beginPath(); for (const [o, m] of [[0, 1], [-0.8, 0.62], [0.75, 0.5]]) { const [px, py] = [x + tx * o * q, y + ty * o * q]; g.moveTo(px + q * m, py); g.ellipse(px, py, q * m + grow, q * 0.38 * m + grow * 0.7, turn, 0, 7); } g.fill(); };
          pool(1, 'rgba(40,30,20,.45)');
          pool(0, season === 3 ? 'rgba(172,188,198,.85)' : 'rgba(92,104,106,.8)');
          g.strokeStyle = 'rgba(214,224,226,.4)'; g.lineWidth = 0.45; g.beginPath(); g.ellipse(x, y - 0.2, q * 0.6, q * 0.18, turn, 3.4, 5.6); g.stroke();
        }
        // Snow lies thin and broken where few feet go, and in long drifts at the edge.
        if (season === 3 && !l.over[i]) for (let k = 0; k < 6; k++) {
          const side = rand() < 0.5 ? -1 : 1;
          const patchy = noise(l.x[i] * 0.045 + side * 13, l.y[i] * 0.045);
          const e = side * (1.02 - rand() * rand() * (patchy > 0.5 ? 0.75 : 0.3));
          if (rand() > patchy * 1.5) continue;
          g.fillStyle = `rgba(222,230,236,${0.12 + rand() * 0.3})`;
          g.beginPath(); g.ellipse(l.x[i] + nx * e * 9.6 + tx * rand() * 8, l.y[i] + ny * e * 9 + ty * rand() * 8, 2 + rand() * 6, 0.6 + rand() * 1.5, Math.atan2(ty, tx) + (rand() - 0.5) * 0.4, 0, 7); g.fill();
        }
      }
    }
  }

  /**
   * A stoned track: field stones trodden into the earth, with two smooth ways worn through them by hoof and sled, and a
   * broken kerb. From further off the stones run together, so fewer are drawn and each stands out less.
   */
  private cobbles(g: CanvasRenderingContext2D, l: Line, wear: number, rand: () => number, season: Season, res: number): void {
    const half = 6.2 + wear * 0.5;
    const total = l.far[l.far.length - 1];
    const near = res > 1;
    let i = 0;
    for (let f = 0; f < total; f += 2.6) {
      while (i < l.far.length - 2 && l.far[i + 1] < f) i++;
      const over = l.over[i];
      if (over === DECK) continue;
      const t = (f - l.far[i]) / Math.max(0.01, l.far[i + 1] - l.far[i]);
      const [tx, ty] = [l.x[i + 1] - l.x[i], l.y[i + 1] - l.y[i]];
      const m = Math.hypot(tx, ty) || 1;
      const [cx, cy] = [l.x[i] + tx * t, l.y[i] + ty * t];
      const turn = Math.atan2(ty, tx);
      const end = Math.min(f, total - f);
      for (let k = -half; k <= half + 0.1; k += 2.75) {
        const e = k + (rand() - 0.5) * 1.3;
        const kerb = Math.abs(k) > half - 1.4;
        const rut = Math.abs(Math.abs(k) - 2.9) < 1.3;
        const luck = rand();
        const [a, b, c, d] = [rand(), rand(), rand(), rand()];
        // The ends of a road belong to the crossing.
        if (end < 7 || (kerb && end < 14 && !over)) continue;
        // Lost under the earth, more of them where the feet go, and in stretches.
        const lost = over ? 0.08 : (rut ? 0.66 : kerb ? 0.34 : 0.3) + (noise(cx * 0.06 + k, cy * 0.06) - 0.5) * 0.6 + (near ? 0 : 0.14);
        if (luck < lost) continue;
        const [x, y] = [cx + (ty / m) * e + (a - 0.5) * 1.2, cy - (tx / m) * e + (b - 0.5) * 0.9];
        const long = (kerb ? 1.5 : 1) + c * c * (kerb ? 1.3 : 1.1);
        const deep = long * (0.56 + d * 0.22);
        const lean = turn + (a - 0.5) * 0.9;
        const v = (season === 3 ? 138 : 103) + Math.round(b * 26) + (kerb ? 6 : 0);
        g.fillStyle = `rgba(30,23,15,${near ? 0.34 : 0.22})`;
        g.beginPath(); g.ellipse(x + 0.35, y + 0.4, long + 0.25, deep + 0.2, lean, 0, 7); g.fill();
        // Half sunk, it takes the colour of the earth.
        g.globalAlpha = luck < lost + 0.25 ? 0.5 : near ? 0.92 : 0.7;
        g.fillStyle = `rgb(${v + 4},${v - 2},${v - 17})`;
        g.beginPath(); g.ellipse(x, y, long, deep, lean, 0, 7); g.fill();
        if (near) { g.fillStyle = 'rgba(255,246,224,.09)'; g.beginPath(); g.ellipse(x - long * 0.25, y - deep * 0.3, long * 0.55, deep * 0.45, lean, 0, 7); g.fill(); }
        g.globalAlpha = 1;
      }
    }
  }
  /** Where stoned roads meet, the middle is laid once, as one worn patch. */
  private crossings(g: CanvasRenderingContext2D, lines: { r: Way; l: Line }[], season: Season): void {
    const at = new Map<number, [number, number, number]>();
    for (const { r, l } of lines) if (r.track) for (const i of [0, l.x.length - 1]) { const n = r.path[i ? r.path.length - 1 : 0]; if (!l.over[i]) at.set(n, [l.x[i], l.y[i], (at.get(n)?.[2] ?? 0) + 1]); }
    for (const [n, [x, y, k]] of at) {
      const rand = stream(n * 7 + 2);
      const R = 7.5 + Math.min(3, k) * 1.1;
      for (let i = 0; i < R * 9; i++) {
        const a = rand() * 6.283;
        const d = Math.sqrt(rand());
        const [px, py] = [x + Math.cos(a) * R * d, y + Math.sin(a) * R * 0.74 * d];
        const v = (season === 3 ? 136 : 101) + Math.round(rand() * 26);
        const long = 1 + rand() * rand() * 1.3;
        const lean = rand() * 3;
        if (rand() < 0.3 + d * 0.25) continue;
        g.globalAlpha = 0.45 + rand() * 0.45;
        g.fillStyle = 'rgba(30,23,15,.4)';
        g.beginPath(); g.ellipse(px + 0.35, py + 0.4, long + 0.2, long * 0.66 + 0.2, lean, 0, 7); g.fill();
        g.fillStyle = `rgb(${v + 4},${v - 2},${v - 17})`;
        g.beginPath(); g.ellipse(px, py, long, long * 0.66, lean, 0, 7); g.fill();
      }
    }
    g.globalAlpha = 1;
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
