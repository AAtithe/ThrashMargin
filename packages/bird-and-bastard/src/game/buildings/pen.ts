/**
 * What a building is made of. A plan (plans.ts) places houses and yard things with a Pen; the Pen both draws them and
 * remembers where the houses, the smoke, the fires, the workers and the moving parts are. So the building, a site
 * going up, the scaffolding round it and everything that moves are always worked out from the one plan.
 */
import { K, lit, mix, OAK, SNOW, stream, sun, up, WALL, type HouseShape, type P2, type P3, type Season } from '../kit';
import { Stage } from '../stage';

export type Act = 'saw' | 'chop' | 'pick' | 'dig' | 'hammer' | 'knead' | 'fish' | 'carry' | 'rake' | 'stir' | 'none';
export interface Anchors {
  /** Where smoke rises, how much, and whether it does so all day or only at work. */
  smoke: { x: number; y: number; k: number; always: boolean }[];
  glow: { x: number; y: number; r: number }[];
  work: { x: number; y: number; act: Act }[];
  /** Where people come out, on the ground before the door. */
  door?: P2;
  /** Where somebody stands to hoe the garden: at its open front. */
  bed?: P2;
  /** Open ground within the wall, where a few may gather. */
  green?: P2;
}
/** Something that moves, drawn each frame by live.ts. */
export type Live =
  | { t: 'wheel'; x: number; y: number; z: number; r: number; w: number; a: number; feed: number }
  | { t: 'fire'; x: number; y: number; s: number; always?: boolean }
  | { t: 'banner'; x: number; y: number; s: number }
  | { t: 'tenter'; x: number; y: number; l: number; a: number; c: string; seed: number }
  | { t: 'hung'; p: P2; q: P2; drop: number; c: string[]; seed: number }
  | { t: 'awning'; x: number; y: number; w: number; d: number; h: number; c: string; seed: number }
  | { t: 'boat'; x: number; y: number; l: number; a: number; mast?: number; seed: number }
  | { t: 'beast'; kind: 'cow' | 'sheep' | 'pony'; x: number; y: number; dir: 1 | -1; seed: number; tack?: boolean; /** Only there while people and stock are shut in. */ shut?: boolean }
  /** The iron basket of a beacon, alight while there is an alarm. */
  | { t: 'beacon'; x: number; y: number; s: number }
  /** The leaves of a gate, closed when all are within. */
  | { t: 'leaves'; x: number; y: number; w: number; h: number; /** The open ones are in the building's own picture. */ only?: boolean }
  /** Faces at a parapet, or behind a slit. */
  | { t: 'heads'; at: P2[]; seed: number; slit?: boolean }
  | { t: 'steam'; x: number; y: number; s: number }
  | { t: 'ripple'; x: number; y: number; rx: number; ry: number };
export interface Part { x: number; y: number; o: HouseShape }

export const LOG = '#7d6248';
export const CUT = '#c2a67a';
export const PLANK = '#8d7152';

/** Fractions of a building's things that are there yet; a finished one has them all. */
export interface PenOptions { limit?: number; houses?: boolean; /** Nobody lives there: no light, no beast, no cat. */ empty?: boolean }

export class Pen {
  readonly parts: Part[] = [];
  readonly anchors: Anchors = { smoke: [], glow: [], work: [] };
  readonly live: Live[] = [];
  /** Things placed so far, so a site can put them in one by one. */
  count = 0;
  readonly r: () => number;
  readonly snow: boolean;

  constructor(readonly st: Stage, seed: number, readonly season: Season, readonly o: PenOptions = {}) {
    this.r = stream(seed * 7919 + 13);
    this.snow = season === 3;
  }

  /** Anything between two numbers, the same for the same building. */
  of(a: number, b: number): number { return a + this.r() * (b - a); }
  pick<T>(l: readonly T[]): T { return l[Math.floor(this.r() * l.length)]; }
  /** Whether the next thing is there yet. Its place in the stream of chance is kept either way. */
  there(): boolean { return this.count++ < (this.o.limit ?? Infinity); }

  smoke(x: number, y: number, k = 1, always = false): void { this.anchors.smoke.push({ x, y, k, always }); }
  glow(x: number, y: number, r: number): void { this.anchors.glow.push({ x, y, r }); }
  work(x: number, y: number, act: Act): void { this.anchors.work.push({ x, y, act }); }

  /** A house. Its first chimney smokes: all day where people live, or only at work. */
  house(x: number, y: number, o: HouseShape, smoke: 'home' | 'work' | null = null, k = 1): P2[] {
    this.parts.push({ x, y, o });
    // A roof over a gate has no walls of its own to raise, so a site just sets it on when its turn comes.
    const m = this.o.houses === false && !o.base ? [] : this.st.house(x, y, o);
    if (smoke) m.slice(0, 2).forEach(([a, b], i) => { if (i === 0 || smoke === 'home') this.smoke(a, b, k * (i ? 0.7 : 1), smoke === 'home'); });
    return m;
  }

  /** A roof leaning against something taller. It is part of the yard to a building site: it comes when the house is up. */
  lean(x: number, y: number, o: HouseShape): void { this.count++; this.st.lean(x, y, o); }
  /** A louvre over a hearth in the middle of the floor. (u) is how far along the ridge it sits. */
  louvre(x: number, y: number, o: HouseShape, u = 0.12, k = 1, smoke: 'home' | 'work' = 'home', big = 1): void {
    const { l, d, h = 19, a = 0 } = o;
    const [X, Y] = Stage.frame(x, y, a)(u * l, 0, 0);
    const top = h + (o.r ?? d * 0.62);
    const n = Math.abs(Math.sin(a));
    const { st } = this;
    if (this.o.houses !== false) {
      st.at(Y + d * 0.3 + n * l * 0.5 + 5.9, () => { const [i, j] = up([X, Y, top - 1]); const g = st.g; const q = g.createRadialGradient(i, j + 2, 0, i, j + 2, 9); q.addColorStop(0, 'rgba(18,12,9,.5)'); q.addColorStop(1, 'rgba(18,12,9,0)'); g.fillStyle = q; g.fillRect(i - 9, j - 7, 18, 18); });
      st.house(X, Y, { l: 5 * big, d: 4.2 * big, h: 2.6 * big, r: 2.4 * big, a, base: top - 2, wall: 'board', roof: o.roof === 'slate' ? 'slate' : 'shingle', door: null, win: [], gwin: [], sort: 6 + d * 0.2 + n * l * 0.5 });
      // Slats, with the soot of years on them.
      st.at(Y + d * 0.3 + n * l * 0.5 + 12, () => { const R = Stage.frame(X, Y, a); if (n < 0.75) for (const z of [0.4, 1.2, 2]) st.line(up(R(-1.9 * big, 2.2 * big, top - 1.8 + z * big)), up(R(1.9 * big, 2.2 * big, top - 1.8 + z * big)), '#130d0a', 0.5 * big); });
    }
    this.smoke(X, Y - (top + 5) * K, k, smoke === 'home');
  }

  // ---- The ground -------------------------------------------------------------------------------------------------

  /** Trodden earth with straw, stones and ruts in it. */
  yard(x: number, y: number, rx: number, ry: number, rgb = '104,84,58', a = 0.72): void {
    const { st } = this;
    const c = this.snow ? '176,176,172' : rgb;
    st.patch(x, y, rx, ry, c, a * (this.snow ? 0.75 : 1));
    for (let i = 0; i < 5; i++) { const t = this.of(0, 6.28); st.patch(x + Math.cos(t) * rx * 0.62, y + Math.sin(t) * ry * 0.62, rx * this.of(0.25, 0.5), ry * this.of(0.22, 0.45), i % 2 ? c : this.snow ? '150,146,138' : '78,62,42', a * 0.5); }
    for (let i = 0, n = (rx * ry) / 16; i < n; i++) {
      const t = this.of(0, 6.28);
      const e = Math.sqrt(this.r()) * 0.95;
      const [X, Y] = [x + Math.cos(t) * rx * e, y + Math.sin(t) * ry * e];
      const z = this.r();
      if (z < 0.45) st.line([X, Y], [X + this.of(-2, 2), Y + this.of(-0.8, 0.8)], z < 0.2 ? 'rgba(206,182,122,.4)' : 'rgba(40,28,16,.35)', 0.5);
      else { const q = this.of(0.35, 1.05); st.disc(X + 0.5, Y + 0.4, q, 'rgba(20,14,8,.35)'); st.disc(X, Y, q * 0.8, z < 0.7 ? '#8f8069' : '#6b5c48'); }
    }
  }
  /** Tufts where nobody treads. */
  tuft(x: number, y: number, s = 1): void {
    const { st } = this;
    const d = Array.from({ length: 7 }, () => [this.of(-2.4, 2.4), this.of(2.5, 5), this.r()]);
    if (!this.there()) return;
    st.at(y, () => d.forEach(([i, h, z]) => st.line([x + i * 0.4 * s, y], [x + i * s, y - h * s], this.snow ? '#a9a48e' : z < 0.4 ? '#7f8a4c' : z < 0.8 ? '#5a6b38' : '#9a9a5c', 0.6)));
  }
  /** A bed of worts, each row its own: coleworts, leeks, onions, beans on sticks, or herbs run to flower. */
  plot(x: number, y: number, w: number, h: number): void {
    // Under everything that stands, but through the stage: nobody digs a garden before there is a house.
    this.st.at(-900 + y, () => this.sown(x, y, w, h));
  }
  private sown(x: number, y: number, w: number, h: number): void {
    const { st } = this;
    const g = st.g;
    st.poly([[x - 1, y + 1], [x + w * 0.5, y - 0.6], [x + w + 1, y], [x + w + 0.4, y + h], [x + w * 0.4, y + h + 1], [x, y + h]], this.snow ? '#c3c8ca' : '#54422c');
    if (!this.snow) for (let i = 0; i < (w * h) / 4; i++) st.disc(x + this.of(0.5, w - 0.5), y + this.of(0.6, h - 0.6), this.of(0.25, 0.7), this.r() < 0.5 ? 'rgba(28,18,10,.4)' : 'rgba(142,116,80,.4)');
    let last = -1;
    for (let j = 3.4; j < h; j += 4.4) {
      st.line([x + 1, y + j + 1.6], [x + w - 1, y + j + 1.2], 'rgba(20,12,6,.4)', 1);
      st.line([x + 1, y + j - 0.4], [x + w - 1, y + j - 0.7], 'rgba(156,130,92,.22)', 0.8);
      let kind = Math.floor(this.r() * 5);
      if (kind === last) kind = (kind + 1) % 5;
      last = kind;
      const step = [3.6, 1.7, 2, 3.2, 2.6][kind];
      for (let i = 2; i < w - 1; i += step * this.of(0.88, 1.12)) {
        const [X, Y] = [x + i, y + j + this.of(-0.4, 0.4)];
        const [z, z2] = [this.r(), this.r()];
        if (this.season === 3) { if (z < 0.4) st.line([X, Y], [X + 0.4, Y - 1.6], '#6c6a4c', 0.6); if (kind === 0 && z > 0.5) { st.disc(X, Y - 0.6, 1.1, '#5f7350'); st.disc(X - 0.2, Y - 1, 0.7, '#dfe7ea'); } continue; }
        // One in a while the slugs have had.
        if (z < 0.05) continue;
        const big = (this.season === 0 ? 0.6 : 1) * (0.85 + z2 * 0.3);
        if (kind === 0) { // coleworts: outer leaves lying open, a pale heart
          st.disc(X + 0.7, Y + 0.6, 1.7 * big, 'rgba(14,18,8,.45)');
          for (let k = 0; k < 7; k++) { const t = k * 0.9 + z * 3; g.fillStyle = lit(z < 0.4 ? '#6d8a62' : '#7c9468', 0.8 + (Math.cos(t) < 0 ? 0.28 : 0)); g.beginPath(); g.ellipse(X + Math.cos(t) * 1.05 * big, Y - 0.5 + Math.sin(t) * 0.75 * big, 0.95 * big, 0.6 * big, t, 0, 7); g.fill(); }
          st.disc(X - 0.1, Y - 0.8, 0.62 * big, '#b1bf8e');
        } else if (kind === 1) { for (const k of [-1, 0, 1]) st.line([X, Y + 0.3], [X + k * 0.9 + (z - 0.5), Y - 2.7 * big + Math.abs(k) * 0.5], k ? '#5e7d66' : '#86a083', 0.55); st.line([X, Y + 0.4], [X, Y - 0.5], '#d8dcc2', 0.6); }
        else if (kind === 2) { for (const k of [-1, 1]) st.line([X, Y], [X + k * 0.5 + z - 0.5, Y - 2.1 * big], '#7d964e', 0.4); st.disc(X, Y + 0.2, 0.55, '#c39a62'); }
        else if (kind === 3) { // beans up their sticks
          st.line([X + 0.8, Y + 0.6], [X + 3.4, Y + 1.4], 'rgba(14,14,8,.26)', 0.7); st.line([X, Y], [X + (z - 0.5) * 0.8, Y - 6], '#8d7654', 0.45);
          for (let k = 0; k < 6 * big; k++) st.disc(X + (this.r() - 0.5) * 1.6, Y - 0.6 - k * 0.85, 0.35 + this.r() * 0.4, lit(this.season === 2 ? '#9a8a4a' : '#668344', this.of(0.75, 1.25)));
          if (this.season === 1 && z > 0.5) st.disc(X + 0.4, Y - 2.6, 0.3, '#d8c8c4');
        } else { for (let k = 0; k < 5; k++) st.disc(X + this.of(-1.1, 1.1) * big, Y - 0.4 + this.of(-1.1, 0.6) * big, this.of(0.35, 0.75) * big, lit('#74805a', this.of(0.75, 1.25))); if (this.season < 2 && z < 0.6) st.disc(X, Y - 1.5 * big, 0.42, z < 0.3 ? '#a190b4' : '#d0c078'); }
      }
    }
    g.lineWidth = 1;
  }
  /** Standing water, dark, with the sky in it, and stones and rushes along its edge. */
  pool(p: P2[], c = '#33474c'): void {
    const { st } = this;
    const g = st.g;
    const m = p.reduce((a, q) => [a[0] + q[0] / p.length, a[1] + q[1] / p.length], [0, 0]);
    // A bank is never a clean curve: break each side into short uneven steps.
    const edge: P2[] = [];
    p.forEach((q, i) => {
      const [b, n, z] = [p[(i + p.length - 1) % p.length], p[(i + 1) % p.length], p[(i + 2) % p.length]];
      for (let k = 0; k < 5; k++) {
        const t = k / 5;
        const at = (e: 0 | 1) => 0.5 * (2 * q[e] + (n[e] - b[e]) * t + (2 * b[e] - 5 * q[e] + 4 * n[e] - z[e]) * t * t + (3 * q[e] - b[e] - 3 * n[e] + z[e]) * t * t * t);
        edge.push([at(0) + this.of(-1, 1), at(1) + this.of(-0.8, 0.8)]);
      }
    });
    const grown = (k: number, dy: number): P2[] => edge.map(([x, y]) => { const d = Math.hypot(x - m[0], y - m[1]) || 1; return [x + ((x - m[0]) / d) * k, y + ((y - m[1]) / d) * k * 0.7 + dy]; });
    const [y0, y1] = [Math.min(...edge.map(q => q[1])), Math.max(...edge.map(q => q[1]))];
    for (const [k, a] of [[5, 0.16], [3.6, 0.22], [2.2, 0.34]]) st.poly(grown(k, 0.4), `rgba(${this.snow ? '150,152,150' : '74,62,42'},${a})`);
    st.poly(grown(0.8, -0.5), '#2a231a');
    const w = g.createLinearGradient(0, y0, 0, y1);
    w.addColorStop(0, lit(c, 0.5)); w.addColorStop(0.3, lit(c, 0.86)); w.addColorStop(1, lit(c, 1.12));
    st.poly(grown(-0.4, 0.9), w);
    for (let i = 0, n = edge.length / 5; i < n; i++) { const [x, y] = edge[Math.floor(this.r() * edge.length)]; const l = this.of(2, 5); st.line([m[0] + (x - m[0]) * 0.6, m[1] + (y - m[1]) * 0.6], [m[0] + (x - m[0]) * 0.6 + l, m[1] + (y - m[1]) * 0.6 - 0.3], 'rgba(176,200,204,.28)', 0.6); }
    edge.forEach(([x, y], i) => {
      const z = this.r();
      if (z < 0.42) { const q = this.of(0.9, 2.1); st.disc(x + 0.5, y + 0.6, q, 'rgba(12,12,10,.4)'); g.fillStyle = lit(this.snow ? SNOW : '#8a8478', this.of(0.72, 1.05)); g.beginPath(); g.ellipse(x, y, q, q * 0.68, z, 0, 7); g.fill(); g.fillStyle = 'rgba(240,232,210,.2)'; g.beginPath(); g.ellipse(x - q * 0.25, y - q * 0.25, q * 0.5, q * 0.3, z, 0, 7); g.fill(); }
      else if (z > 0.8 && i % 2) this.tuft(x, y + 0.6, 0.8);
    });
  }
  /** A hole with an edge: its far wall shows, and what lies at the bottom. */
  pit(p: P2[], deep: number, wall: string, floor: string, turf = false): void {
    const { st } = this;
    const g = st.g;
    const ys = p.map(q => q[1]);
    const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
    const D = deep * K;
    const b = Array.from({ length: 5 }, () => this.of(0.85, 1.1));
    st.poly(p.map(([x, y]): P2 => [x + (x > 0 ? 0.8 : -0.8), y + (y > (y0 + y1) / 2 ? 1.2 : -0.8)]), this.snow ? '#c9d0d3' : turf ? '#5a5a38' : lit(wall, 0.9));
    g.save();
    st.poly(p);
    g.clip();
    const w = g.createLinearGradient(0, y0, 0, y0 + D + 2);
    w.addColorStop(0, lit(wall, 1.02)); w.addColorStop(0.35, lit(wall, 0.8)); w.addColorStop(1, lit(wall, 0.42));
    st.poly(p, w);
    for (let i = 1; i < 5; i++) st.line([p[0][0] - 9, y0 + (D * i) / 5 * b[i]], [p[0][0] + 90, y0 + (D * i) / 5 * b[(i + 2) % 5]], 'rgba(10,6,4,.25)', 0.7);
    const f = p.map(([x, y]): P2 => [x, y + D]);
    const fl = g.createLinearGradient(0, y0 + D, 0, y1);
    fl.addColorStop(0, lit(floor, 0.62)); fl.addColorStop(1, lit(floor, 1.05));
    st.poly(f, fl);
    // The near and right sides stand in their own shade.
    const s = g.createLinearGradient(Math.min(...p.map(q => q[0])), 0, Math.max(...p.map(q => q[0])), 0);
    s.addColorStop(0, 'rgba(6,5,6,.5)'); s.addColorStop(0.3, 'rgba(6,5,6,.12)'); s.addColorStop(1, 'rgba(6,5,6,0)');
    st.poly(p, s);
    g.restore();
  }

  // ---- Walls and fences --------------------------------------------------------------------------------------------

  private along(p: P2[], step: number, f: (x: number, y: number, i: number) => void): void {
    let k = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], (b[1] - a[1]) * 1.1) / step));
      for (let j = 0; j < n + (i === p.length - 2 ? 1 : 0); j++) f(a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, k++);
    }
  }
  /** Dry stone, no two stones alike, with cobbles set on edge along the top. */
  wall(p: P2[], h = 6): void {
    const { st } = this;
    const g = st.g;
    this.along(p, 4.4, (x, y) => {
      const H = h + this.of(-0.7, 0.9);
      const j = this.of(-0.6, 0.6);
      const c = this.pick(['#837e73', '#908b80', '#77746d', '#8a8069']);
      const t = [this.r(), this.r(), this.r(), this.r()];
      if (!this.there()) return;
      const [X, Y] = [x + j, y + j * 0.4];
      st.cast([[X - 2.6, Y - 1, 0], [X + 2.8, Y - 1, 0], [X - 2.6, Y - 1, H], [X + 2.8, Y + 1, H], [X + 2.8, Y + 1.6, 0]]);
      st.at(Y + 1.4, () => {
        const top = Y - H * K;
        g.fillStyle = 'rgba(12,10,8,.2)'; g.fillRect(X - 3.2, Y + 0.6, 7, 1.8);
        g.fillStyle = lit(c, 0.42); g.fillRect(X - 2.9, top, 6, H * K + 1.6);
        for (let k = 0, yy = top + 1; yy < Y + 1; k++, yy += 2) { const m = 1.6 + t[k % 4] * 2.4; g.fillStyle = lit(c, 0.68 + t[(k + 1) % 4] * 0.24); g.fillRect(X - 2.8, yy, m, 1.6); g.fillStyle = lit(c, 0.52 + t[(k + 2) % 4] * 0.22); g.fillRect(X - 2.5 + m, yy, 5.4 - m, 1.6); }
        const cap = this.snow ? SNOW : t[3] < 0.2 ? mix(c, '#7c8552', 0.5) : c;
        g.fillStyle = lit(cap, 0.8); g.beginPath(); g.ellipse(X + 0.2, top + 0.2, 3.1, 1.9, 0, 0, 7); g.fill();
        g.fillStyle = lit(cap, 1.08); g.beginPath(); g.ellipse(X - 0.2, top - 0.5, 2.7, 1.3, t[0] * 0.5 - 0.25, 0, 7); g.fill();
      });
    });
  }
  /** Split oak pales, driven in side by side, with a ledger pegged along them. `walk` lays planks behind, for a watchman. */
  pale(p: P2[], h = 15, walk = false): void {
    const { st } = this;
    this.along(p, 3.3, (x, y) => {
      const z = h + this.of(-1.4, 1.8);
      const j = this.of(-0.5, 0.5);
      const c = mix('#7d6549', '#8b8272', this.r() * 0.8);
      const w = this.of(1.4, 1.9);
      const [m, n] = [this.r(), this.r()];
      if (!this.there()) return;
      st.cast([[x - 1.7, y, 0], [x + 1.7, y, 0], [x + j, y, z]]);
      st.at(y, () => {
        const t = y - z * K;
        st.poly([[x - w, y + 0.8], [x - w + j, t + 2.4], [x + j, t - 0.6], [x + w + j, t + 2.6], [x + w, y + 0.8]], lit(c, 0.5));
        st.poly([[x - w, y + 0.8], [x - w + j, t + 2.4], [x + j, t - 0.6], [x + j * 0.6 + 0.3, y + 0.8]], lit(c, 0.92));
        // Fresh axe work at the point, a shake down the grain, a knot, and green at the foot.
        st.poly([[x - w + j, t + 2.4], [x + j, t - 0.6], [x + j * 0.9 + 0.2, t + 2.7]], lit(mix(c, '#b09468', 0.4), 1.06));
        st.line([x + j * 0.5 + (m - 0.5) * 1.6, t + 3 + n * 3], [x + (m - 0.5) * 1.6, t + 6 + n * 5], 'rgba(20,12,8,.5)', 0.35);
        st.line([x - w * 0.8 + j * 0.8, t + 3], [x - w * 0.8, y - 1], 'rgba(240,214,170,.2)', 0.35);
        if (n < 0.35) st.disc(x - 0.5, t + 5 + m * 5, 0.45, 'rgba(32,20,12,.6)');
        if (this.snow) st.line([x - w + j, t + 1.6], [x + w + j, t + 1.8], SNOW, 1.2);
        st.line([x, y - 1.5], [x + 0.2, y + 0.8], m < 0.6 ? 'rgba(44,50,22,.45)' : 'rgba(30,24,14,.4)', w * 1.7);
      });
    });
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12));
      if (Math.abs(b[0] - a[0]) < 8) continue;
      for (let k = 0; k < n; k++) {
        const at = (t: number, z: number, out = 1.2): P3 => [a[0] + ((b[0] - a[0]) * (k + t)) / n, a[1] + ((b[1] - a[1]) * (k + t)) / n + out, z];
        st.at(Math.max(at(0, 0)[1], at(1, 0)[1]) + 0.6, () => {
          st.line(up(at(0, h * 0.62 - 0.6)), up(at(1.02, h * 0.62 - 0.6)), 'rgba(16,10,6,.42)', 1.3); st.line(up(at(0, h * 0.62)), up(at(1.02, h * 0.62)), '#5c4833', 1.3); st.line(up(at(0, h * 0.62 + 0.4)), up(at(1.02, h * 0.62 + 0.4)), 'rgba(196,166,122,.6)', 0.4);
          for (const t of [0.2, 0.5, 0.8]) st.disc(...up(at(t, h * 0.62)), 0.35, '#1d150f');
          if (!walk) return;
          for (const t of [0.1]) { st.line(up(at(t, 0, 6)), up(at(t, h * 0.44, 6)), '#5a4632', 1.2); st.line(up(at(t, h * 0.2, 6)), up(at(t + 0.25, h * 0.42, 6)), '#6d5740', 0.7); }
          st.poly([at(0, h * 0.46, 1.4), at(1.02, h * 0.46, 1.4), at(1.02, h * 0.46, 7), at(0, h * 0.46, 7)].map(up), lit(this.snow ? '#ccd3d6' : '#8d7455', 0.95));
          for (const v of [3.2, 5.2]) st.line(up(at(0, h * 0.46, v)), up(at(1.02, h * 0.46, v)), 'rgba(24,15,9,.5)', 0.4);
          st.line(up(at(0, h * 0.46 - 0.6, 7)), up(at(1.02, h * 0.46 - 0.6, 7)), '#4a3826', 1);
        });
      }
    }
  }
  /** Woven hazel hurdles between stakes. */
  hurdle(p: P2[], h = 7): void {
    const { st } = this;
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6));
      const j = Array.from({ length: 24 }, () => this.r());
      if (!this.there()) continue;
      st.cast([[a[0], a[1], 0], [b[0], b[1], 0], [a[0], a[1], h * 0.8], [b[0], b[1], h * 0.8]]);
      st.at((a[1] + b[1]) / 2, () => {
        const at = (u: number, z: number): P2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - z * K];
        for (let k = 1; k < 5; k++) for (let m = 0; m < n; m++) st.line(at(m / n, (h * (k + j[(k * 5 + m) % 24] * 0.5 - 0.2)) / 5), at((m + 1) / n, (h * (k + j[(k * 7 + m) % 24] * 0.5 - 0.2)) / 5), (k + m) % 2 ? '#94795a' : '#5b4731', 0.95);
        for (let m = 0; m <= n; m++) { const e = h + j[m % 24] * 1.6; st.line(at(m / n, -0.5), at(m / n, e), '#4a3926', 1.6); st.line([at(m / n, 0)[0] - 0.4, at(m / n, 0)[1]], [at(m / n, e)[0] - 0.4, at(m / n, e)[1]], '#a08767', 0.6); }
      });
    }
  }
  /** Post and rail. */
  rail(p: P2[], h = 8): void {
    const { st } = this;
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      const j = [this.of(-0.8, 0.8), this.of(-0.8, 0.8), this.of(-0.8, 0.8), this.of(-0.8, 0.8)];
      if (!this.there()) continue;
      for (const [k, z] of [[0, h * 0.42], [1, h * 0.82]]) st.rod([a[0], a[1], z + j[k]], [b[0], b[1], z + j[k + 2]], 0.8, '#82694c', -1);
      for (const q of i === p.length - 2 ? [a, b] : [a]) st.rod([q[0], q[1], 0], [q[0] + j[0] * 0.5, q[1], h + 1], 1.1, '#6f5840', 0.2);
    }
  }

  // ---- Timber ------------------------------------------------------------------------------------------------------

  /** Logs, piled. `a` is the way they lie. */
  logs(x: number, y: number, n: number, l = 24, r = 2.1, a = 0.3, c = LOG): void {
    const { st } = this;
    const c0 = Math.cos(a);
    const s0 = Math.sin(a);
    let base = Math.ceil((Math.sqrt(8 * n + 1) - 1) / 2);
    let k = 0;
    for (let row = 0; k < n && base > 0; row++, base--) for (let i = 0; i < base && k < n; i++, k++) {
      const off = (i - (base - 1) / 2) * r * 2.05;
      const j = this.of(-1.6, 1.6);
      const L = l * this.of(0.92, 1.05);
      const [X, Y] = [x - s0 * off + c0 * j, y + c0 * off + s0 * j];
      const z = r + row * r * 1.72;
      const tone = mix(c, this.pick(['#8f7d68', '#5d4836', '#937050']), this.r() * 0.6);
      const e = r * this.of(0.88, 1.1);
      if (!this.there()) continue;
      const A: P3 = [X - (c0 * L) / 2, Y - (s0 * L) / 2, z];
      const B: P3 = [X + (c0 * L) / 2, Y + (s0 * L) / 2, z];
      st.cast([[A[0], A[1] - r, 0], [B[0], B[1] - r, 0], [B[0], B[1], z + r], [A[0], A[1], z + r], [B[0], B[1] + r, 0], [A[0], A[1] + r, 0]]);
      st.at(y + Math.abs(s0) * l * 0.3 + row * 0.6 + off * 0.02 + r, () => {
        st.pole(up(A), up(B), e, tone, CUT);
        if (this.snow && row >= 0) st.line([up(A)[0] + 1, up(A)[1] - e * 0.8], [up(B)[0] - 1, up(B)[1] - e * 0.8], SNOW, e * 0.9);
      });
    }
  }
  /** Sawn boards, stacked with laths between them so they dry. */
  boards(x: number, y: number, n: number, l = 26, a = 0.2, d = 8): void {
    const { st } = this;
    for (let i = 0; i < n; i++) {
      const j = this.of(-1, 1);
      const c = mix('#a68a63', this.pick(['#c0a478', '#8c7252', '#9a8f7c']), this.r());
      if (!this.there()) continue;
      st.block(x + j, y + j * 0.3, l, d, 1.4, { a: a + j * 0.012, wall: 'board', base: i * 2.1, sort: i * 0.4, top: lit(c, 1.05) });
      st.at(y + d + i * 0.4, () => { const R = Stage.frame(x + j, y + j * 0.3, a); for (const v of [-0.17, 0.17]) st.line(up(R(-l / 2, v * d, i * 2.1 + 1.4)), up(R(l / 2, v * d, i * 2.1 + 1.4)), 'rgba(40,24,12,.4)', 0.5); });
    }
  }
  /** A ladder leaning from a foot to a head. */
  ladder(a: P3, b: P3, w = 4.4, sort = 0): void {
    if (!this.there()) return;
    const { st } = this;
    for (const k of [-w / 2, w / 2]) st.rod([a[0] + k, a[1], a[2]], [b[0] + k, b[1], b[2]], 0.75, '#8d7556', sort);
    st.at(Math.max(a[1], b[1]) + sort + 0.1, () => { for (let i = 1; i < 9; i++) { const t = i / 9; const p = up([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); st.line([p[0] - w / 2, p[1]], [p[0] + w / 2, p[1]], '#a78c68', 0.8); } });
  }
  /** A stump with an axe in it, and the chips. */
  block(x: number, y: number, axe = true): void {
    const { st } = this;
    const chips = Array.from({ length: 26 }, () => [this.of(-11, 11), this.of(-4, 7), this.of(0, 3), this.r()]);
    if (!this.there()) return;
    for (const [i, j, t, z] of chips) st.line([x + i, y + j], [x + i + Math.cos(t) * 1.4, y + j + Math.sin(t) * 0.8], z < 0.5 ? 'rgba(206,176,126,.75)' : 'rgba(150,118,76,.7)', 0.8);
    this.drum(x, y, 3.6, 5, LOG, CUT);
    if (axe) st.at(y + 4, () => { st.line([x + 0.6, y - 5.6], [x + 6.6, y - 12.2], '#4e3b28', 1.6); st.line([x + 0.4, y - 5.9], [x + 6.4, y - 12.4], '#a08462', 0.7); st.poly([[x - 1.4, y - 7.2], [x + 1.4, y - 8.4], [x + 2, y - 5.4], [x - 0.6, y - 4]], '#8a9196'); });
  }

  // ---- Round things ------------------------------------------------------------------------------------------------

  /** Anything round and upright: a stump, a tub, a furnace. */
  drum(x: number, y: number, r: number, h: number, c: string, top: string, o: { waist?: number; hoops?: number; sort?: number; hollow?: string; base?: number } = {}): void {
    const { st } = this;
    const g = st.g;
    const b = o.base ?? 0;
    const w = o.waist ?? 1;
    st.cast([b, b + h].flatMap(z => Array.from({ length: 8 }, (_, i): P3 => [x + Math.cos(i * 0.785) * r * (z > b ? w : 1), y + Math.sin(i * 0.785) * r * 0.8 * (z > b ? w : 1), z])));
    st.at(y + r * 0.6 + (o.sort ?? 0), () => {
      const f = 0.72;
      const [Y, T] = [y - b * K, y - (b + h) * K];
      const gr = g.createLinearGradient(x - r, 0, x + r, 0);
      gr.addColorStop(0, lit(c, 0.92)); gr.addColorStop(0.28, lit(c, 1.12)); gr.addColorStop(0.62, lit(c, 0.68)); gr.addColorStop(1, lit(c, 0.42));
      if (!b) { g.fillStyle = 'rgba(12,9,6,.25)'; g.beginPath(); g.ellipse(x + 0.6, Y + 0.8, r + 1.2, r * f + 0.8, 0, 0, 7); g.fill(); }
      g.fillStyle = gr;
      g.beginPath(); g.ellipse(x, Y, r, r * f, 0, 0, Math.PI); g.lineTo(x - r * w, T); g.ellipse(x, T, r * w, r * w * f, 0, Math.PI, 0, true); g.lineTo(x + r, Y); g.fill();
      for (let i = -3; i < 4; i++) { const k = Math.sin(i * 0.42); st.line([x + k * r * w, T + Math.sqrt(1 - k * k) * r * w * f], [x + k * r, Y + Math.sqrt(1 - k * k) * r * f], 'rgba(20,12,8,.22)', 0.5); }
      for (let i = 0; i < (o.hoops ?? 0); i++) { const t = (i + 0.6) / o.hoops!; const R = r * (w + (1 - w) * t) + 0.2; g.strokeStyle = 'rgba(38,34,32,.8)'; g.lineWidth = 0.9; g.beginPath(); g.ellipse(x, T + (Y - T) * t, R, R * f, 0, 0.1, 3.04); g.stroke(); }
      const cap = this.snow && !o.hollow ? SNOW : top;
      g.fillStyle = lit(cap, 0.75); g.beginPath(); g.ellipse(x, T, r * w, r * w * f, 0, 0, 7); g.fill();
      g.fillStyle = o.hollow ?? lit(cap, 1.05); g.beginPath(); g.ellipse(x - 0.2, T + (o.hollow ? 0.5 : -0.2), r * w * 0.8, r * w * f * 0.78, 0, 0, 7); g.fill();
    });
  }
  barrel(x: number, y: number, s = 1, o: { sort?: number; hollow?: string; base?: number } = {}): void {
    const c = mix('#7f6144', '#93826a', this.r() * 0.7);
    if (this.there()) this.drum(x, y, 3.7 * s, 9 * s, c, '#8f7657', { waist: 0.94, hoops: 3, ...o });
  }
  /** A barrel on its side. */
  cask(x: number, y: number, a = 0.5, base = 0): void {
    if (!this.there()) return;
    const { st } = this;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const A: P3 = [x - c * 5, y - s * 5, 3.6 + base];
    const B: P3 = [x + c * 5, y + s * 5, 3.6 + base];
    st.rod(A, B, 3.6, '#82664a', base * 0.1, '#a58a66');
    st.at(Math.max(A[1], B[1]) - 0.1 + base * 0.1, () => { for (const t of [0.2, 0.5, 0.8]) { const p = up([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2]]); st.line([p[0] + s * 3.4, p[1] - c * 3.4], [p[0] - s * 3.4, p[1] + c * 3.4], 'rgba(30,26,24,.55)', 0.9); } });
  }
  sack(x: number, y: number, c = '#b8a57c', s = 1): void {
    const { st } = this;
    const j = this.of(-0.7, 0.7);
    const t = mix(c, '#8f8064', this.r() * 0.6);
    if (!this.there()) return;
    const g = st.g;
    st.cast([[x - 3 * s, y, 0], [x + 3.4 * s, y, 0], [x + 1.4, y, 8 * s], [x - 1.4, y, 8 * s]]);
    st.at(y + 0.6, () => {
      const q = g.createLinearGradient(x - 3.6 * s, y - 8 * s, x + 4 * s, y);
      q.addColorStop(0, lit(t, 1.18)); q.addColorStop(0.45, lit(t, 0.9)); q.addColorStop(1, lit(t, 0.48));
      g.fillStyle = q;
      g.beginPath(); g.moveTo(x - 3.3 * s, y + 0.4); g.bezierCurveTo(x - 4.4 * s, y - 3 * s, x - 2.6 * s + j, y - 6 * s, x - 1 * s + j, y - 6.6 * s); g.lineTo(x - 1.7 * s + j, y - 8.4 * s); g.lineTo(x + 1.6 * s + j, y - 8.2 * s); g.lineTo(x + 0.9 * s + j, y - 6.4 * s); g.bezierCurveTo(x + 3 * s + j, y - 5.6 * s, x + 4.4 * s, y - 2.6 * s, x + 3.4 * s, y + 0.5); g.quadraticCurveTo(x, y + 1.6 * s, x - 3.3 * s, y + 0.4); g.fill();
      st.line([x - 1.2 * s + j, y - 6.6 * s], [x + 1 * s + j, y - 6.4 * s], 'rgba(50,34,18,.7)', 0.7);
      st.line([x - 0.6 * s, y - 5.4 * s], [x - 1.4 * s, y - 1 * s], 'rgba(60,44,24,.25)', 0.6);
    });
  }
  /** A round-bottomed basket of something. */
  basket(x: number, y: number, c: string, s = 1): void {
    if (!this.there()) return;
    this.drum(x, y, 3 * s, 3.8 * s, '#8a6c48', '#8a6c48', { waist: 1.16, hoops: 2, hollow: lit(c, 0.7) });
    const { st } = this;
    const q = Array.from({ length: 9 }, () => [this.of(-2.3, 2.3), this.of(-1.2, 1.1), this.of(0.85, 1.2)]);
    st.at(y + 2.4 * s, () => q.forEach(([i, j, v]) => st.disc(x + i * s, y - 4.4 * s + j * s, 0.95 * s, lit(c, v))));
  }

  // ---- Heaps -------------------------------------------------------------------------------------------------------

  /** A heap of loose stuff, lit from the left, made of its own lumps. */
  heap(x: number, y: number, rx: number, h: number, c: string, o: { size?: number; tints?: string[]; sort?: number; smooth?: boolean } = {}): void {
    const { st } = this;
    const n = Math.round((rx * h) / ((o.size ?? 1.2) * 1.1)) + 20;
    const bits = Array.from({ length: n }, () => { const t = this.of(-1, 1); const e = this.r(); return [t, e, this.of(0.8, 1.25), this.r()] as const; });
    if (!this.there()) return;
    const g = st.g;
    st.cast([...Array.from({ length: 8 }, (_, i): P3 => [x + Math.cos(i * 0.785) * rx, y + Math.sin(i * 0.785) * rx * 0.55, 0]), [x - rx * 0.2, y, h], [x + rx * 0.2, y, h]]);
    st.at(y + rx * 0.35 + (o.sort ?? 0), () => {
      const T = y - h * K;
      const q = g.createLinearGradient(x - rx, T, x + rx, y);
      q.addColorStop(0, lit(c, 1.14)); q.addColorStop(0.42, lit(c, 0.88)); q.addColorStop(1, lit(c, 0.42));
      g.fillStyle = q;
      g.beginPath(); g.moveTo(x - rx, y); g.bezierCurveTo(x - rx * 0.75, y - h * 0.3, x - rx * 0.42, T, x - rx * 0.06, T); g.bezierCurveTo(x + rx * 0.4, T, x + rx * 0.72, y - h * 0.34, x + rx, y); g.bezierCurveTo(x + rx * 0.8, y + rx * 0.55, x - rx * 0.8, y + rx * 0.55, x - rx, y); g.fill();
      if (o.smooth) return;
      const s = o.size ?? 1.2;
      for (const [t, e, v, z] of bits.slice().sort((p, r) => p[1] - r[1])) {
        const half = 1 - Math.pow(1 - e, 1.4);
        const X = x + t * rx * (0.16 + 0.8 * half);
        const Y = T + (y + rx * 0.36 - T) * e - (1 - t * t) * 0.4 + (1 - Math.abs(t)) * 0.8 - Math.abs(t) * rx * 0.24 * e;
        const col = lit(o.tints ? o.tints[Math.floor(z * o.tints.length)] : c, v * (0.98 - t * 0.34));
        st.disc(X + 0.4, Y + 0.45, s * (0.6 + z * 0.4), 'rgba(8,6,6,.35)');
        st.poly([[X - s, Y + 0.2], [X - s * 0.3, Y - s * 0.75], [X + s * 0.7, Y - s * 0.45], [X + s, Y + s * 0.35], [X, Y + s * 0.6]], col);
      }
      if (this.snow) { g.fillStyle = 'rgba(228,235,240,.8)'; g.beginPath(); g.ellipse(x - rx * 0.08, T + h * 0.2, rx * 0.44, h * 0.26, 0, 0, 7); g.fill(); }
    });
  }
  /** A rick of hay or straw, thatched against the rain. */
  rick(x: number, y: number, r: number, c = '#ab8f55'): void {
    const { st } = this;
    const h = r * this.of(1.75, 2.1);
    const lean = this.of(-0.1, 0.1) * r;
    const seed = Array.from({ length: Math.round(r * 24) }, () => [this.r(), this.r(), this.r()]);
    if (!this.there()) return;
    const g = st.g;
    st.cast([...Array.from({ length: 10 }, (_, i): P3 => [x + Math.cos(i * 0.628) * r, y + Math.sin(i * 0.628) * r * 0.65, i % 2 ? 0 : h * 0.5]), [x, y, h]]);
    st.at(y + r * 0.55, () => {
      const T = y - h * K;
      g.fillStyle = 'rgba(14,10,6,.25)'; g.beginPath(); g.ellipse(x + 0.8, y + 0.8, r + 1.6, r * 0.6 + 1, 0, 0, 7); g.fill();
      const q = g.createLinearGradient(x - r, 0, x + r, 0);
      q.addColorStop(0, lit(c, 1.06)); q.addColorStop(0.35, lit(c, 1.16)); q.addColorStop(0.65, lit(c, 0.78)); q.addColorStop(1, lit(c, 0.44));
      const wide = (t: number) => r * (t < 0.52 ? Math.sin((t / 0.52) * 1.4 + 0.12) * 1.08 : 1.08 - (t - 0.52) * 0.34);
      const shape = () => { g.beginPath(); g.moveTo(x + lean, T); for (let i = 1; i <= 10; i++) g.lineTo(x + lean * (1 - i / 10) - wide(i / 10), T + (y - T) * (i / 10)); g.ellipse(x, y, wide(1), r * 0.5, 0, Math.PI, 0, true); for (let i = 10; i > 0; i--) g.lineTo(x + lean * (1 - i / 10) + wide(i / 10), T + (y - T) * (i / 10)); g.closePath(); };
      g.fillStyle = q; shape(); g.fill();
      g.save(); shape(); g.clip();
      for (const [a, b, z] of seed) { const u = (a - 0.5) * 2; const e = b * 1.15; const W = wide(Math.min(1, e)); const Y = T + (y - T) * e + (1 - u * u) * r * 0.3 * Math.min(1, e); st.line([x + u * W * 0.94, Y - 1.8], [x + u * W + (z - 0.5) * 1.4, Y + 1.2], z < 0.45 ? 'rgba(238,220,166,.34)' : 'rgba(54,36,14,.32)', 0.55); }
      g.strokeStyle = 'rgba(48,32,12,.42)'; g.lineWidth = 1.1; g.beginPath(); g.ellipse(x, T + (y - T) * 0.5, wide(0.5), r * 0.36, 0, 0.1, 3.04); g.stroke();
      if (this.snow) { g.fillStyle = 'rgba(232,238,242,.94)'; g.beginPath(); g.moveTo(x + lean, T - 1); g.lineTo(x - wide(0.36), T + (y - T) * 0.4); g.quadraticCurveTo(x, T + (y - T) * 0.62, x + wide(0.34), T + (y - T) * 0.38); g.fill(); }
      g.restore();
      st.line([x + lean, T + 1], [x + lean * 1.4, T - 3], '#6f5839', 1);
    });
  }
  rock(x: number, y: number, r: number, c = '#8a857b'): void {
    const { st } = this;
    const j = Array.from({ length: 7 }, () => this.of(0.78, 1.18));
    const t = this.r();
    if (!this.there()) return;
    st.cast([[x - r, y, 0], [x + r, y, 0], [x - r * 0.3, y - r * 0.3, r * 1.1], [x + r * 0.4, y - r * 0.2, r], [x, y + r * 0.4, 0]]);
    st.at(y + r * 0.2, () => {
      const a: P2 = [x - r * j[0], y + r * 0.1];
      const b: P2 = [x - r * 0.62 * j[1], y - r * 0.82 * j[2]];
      const e: P2 = [x + r * 0.28, y - r * 1.06 * j[3]];
      const d: P2 = [x + r * j[4], y - r * 0.34];
      const f: P2 = [x + r * 0.7, y + r * 0.4 * j[5]];
      const k: P2 = [x - r * 0.4, y + r * 0.46 * j[6]];
      const m: P2 = [x + r * (0.04 + t * 0.2), y - r * 0.36];
      st.poly([[a[0] - 1, a[1] + 0.6], [f[0] + 1.6, f[1] + 1], [k[0], k[1] + 1.2]], 'rgba(12,10,8,.3)');
      st.poly([a, b, e, d, f, k], lit(c, 0.56));
      st.poly([a, b, m, k], lit(c, 0.86));
      st.poly([b, e, d, m], this.snow ? SNOW : lit(c, 1.12));
      st.line(b, m, 'rgba(255,246,224,.22)', 0.6);
      if (r > 3) for (let i = 0; i < 3; i++) st.disc(x - r * 0.3 + i * r * 0.3, y - r * (0.55 + ((i * t * 7) % 0.3)), 0.7, 'rgba(120,128,84,.5)');
    });
  }
  /** Squared stone, ready to go. */
  blocks(x: number, y: number, n: number, c = '#a19a8b', per = 3): void {
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / per);
      const j = this.of(-0.8, 0.8);
      const t = mix(c, '#7c776c', this.r() * 0.5);
      const w = this.of(5.6, 7.2);
      if (this.there()) this.st.block(x + (i % per) * 7.6 + (row % 2) * 3 + j, y + j * 0.4, w, 4.8, 4.2, { a: j * 0.12, wall: 'ashlar', base: row * 4.2, sort: row, top: this.snow ? SNOW : lit(t, 1.1) });
    }
  }
  /** Turves of peat stacked to dry, open so the wind gets through. */
  turves(x: number, y: number, l: number, rows: number, a = 0): void {
    const { st } = this;
    const R = Stage.frame(x, y, a);
    for (let k = 0; k < rows; k++) {
      const L = l * (1 - k * 0.13);
      const n = Math.round(L / 3.4);
      for (let i = 0; i < n; i++) {
        const j = this.of(-0.5, 0.5);
        const c = mix('#4b392a', '#6d563f', this.r());
        if (!this.there()) continue;
        const [X, Y] = R(-L / 2 + ((i + 0.5) * L) / n, j * 0.4, 0);
        st.box(X, Y, 3.1, 4.6, 2.2, c, k * 0.3 + 0.2, k * 2.3);
      }
    }
  }

  // ---- Gear --------------------------------------------------------------------------------------------------------

  /** A two-wheeled cart, tipped on its shafts. */
  cart(x: number, y: number, load?: string): void {
    if (!this.there()) return;
    const { st } = this;
    const g = st.g;
    st.cast([[x - 9, y - 5, 3], [x + 8, y - 5, 3], [x + 8, y + 5, 9], [x - 9, y + 5, 9], [x - 9, y - 5, 9]]);
    st.rod([x + 7, y - 4, 5], [x + 19, y - 3, 1], 0.7, '#7f684b', 3);
    st.rod([x + 7, y + 4, 5], [x + 19, y + 3.4, 1], 0.7, '#7f684b', 4);
    st.block(x, y, 17, 9.6, 4, { a: 0.04, wall: 'board', base: 4.4, sort: 2, top: load ? lit(load, 0.8) : '#4b3a28' });
    if (load) st.at(y + 8, () => { { st.g.fillStyle = lit(load, 0.7); st.g.beginPath(); st.g.ellipse(x, y - 8, 8.6, 4.4, 0, 0, 7); st.g.fill(); for (let i = 0; i < 90; i++) { const t = st.rand() * 6.28; const e = Math.sqrt(st.rand()); const [X, Y] = [x + Math.cos(t) * 8.6 * e, y - 8.6 + Math.sin(t) * 4.4 * e]; st.line([X, Y], [X + (st.rand() - 0.5) * 4, Y + 1 + st.rand() * 1.4], lit(load, 1.1 - Math.cos(t) * e * 0.3 - st.rand() * 0.4), 0.6); } } });
    st.at(y + 9, () => {
      const [X, Y, r] = [x - 1, y + 5.6 - 5 * K, 5.2];
      for (const [w, c] of [[2.4, '#2b2017'], [1.2, '#8c7354']] as [number, string][]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.ellipse(X, Y, r * 0.94, r * K, 0, 0, 7); g.stroke(); for (let i = 0; i < 8; i++) st.line([X, Y], [X + Math.cos(i * 0.785 + 0.2) * r * 0.9, Y + Math.sin(i * 0.785 + 0.2) * r * 0.82], c, w * 0.5); }
      st.disc(X, Y, 1.2, '#4b3826');
    });
  }
  barrow(x: number, y: number, load?: string): void {
    if (!this.there()) return;
    const { st } = this;
    st.rod([x - 8, y - 2, 4], [x + 3, y - 1.4, 3], 0.6, '#8a7152', 1);
    st.rod([x - 8, y + 2.4, 4], [x + 3, y + 1.4, 3], 0.6, '#8a7152', 2);
    st.block(x, y, 8, 5.4, 3, { a: 0.05, wall: 'board', base: 3, sort: 1, top: load ? load : '#4c3a28' });
    if (load) this.heap(x, y - 2, 3.6, 3.4, load, { size: 0.9, sort: 5 });
    st.at(y + 3.4, () => { st.disc(x + 6.4, y - 1.8, 2.3, '#2e2218'); st.disc(x + 6.2, y - 2, 1.5, '#806748'); });
  }
  /** A trunk hollowed out with an adze, or a cist of stone. */
  trough(x: number, y: number, l = 14, a = 0, wall: 'board' | 'stone' = 'board', c = '#3b5055'): void {
    if (!this.there()) return;
    const { st } = this;
    const wood = wall === 'board';
    const R = Stage.frame(x, y, a);
    st.block(x, y, l, 5, 3.6, { a, wall, top: lit(wood ? '#7b6348' : WALL.stone, 1) });
    st.at(y + 3.2 + Math.abs(Math.sin(a)) * l * 0.4, () => {
      const ring = (k: number, z: number): P2[] => [[-l / 2 + 1.6, -1.8], [l / 2 - 1.6, -1.8], [l / 2 - 0.8, 0], [l / 2 - 1.6, 1.8], [-l / 2 + 1.6, 1.8], [-l / 2 + 0.8, 0]].map(([u, v]) => up(R(u, v * k, z)));
      st.poly(ring(1, 3.6), '#21170f');
      // The water lies a little down, so the far side shows its wet wall.
      st.poly(ring(0.82, 2.9), lit(c, 0.72));
      st.line(up(R(-l * 0.3, -0.2, 3)), up(R(l * 0.08, -0.2, 3)), 'rgba(206,224,228,.42)', 0.5); st.line(up(R(l * 0.12, 0.7, 3)), up(R(l * 0.3, 0.7, 3)), 'rgba(206,224,228,.26)', 0.4);
      st.line(up(R(-l / 2 + 1, 2.2, 3.7)), up(R(l / 2 - 1, 2.2, 3.7)), wood ? 'rgba(222,192,142,.45)' : 'rgba(240,234,214,.4)', 0.45);
      if (wood) for (const u of [-l * 0.34, l * 0.34]) st.line(up(R(u, 2.6, 3.4)), up(R(u, 2.6, 0.2)), '#33291f', 0.6);
    });
  }
  /** A bench or table with what lies on it. */
  bench(x: number, y: number, l: number, d: number, h: number, a = 0, top = '#957a58'): void {
    if (!this.there()) return;
    const { st } = this;
    const R = Stage.frame(x, y, a);
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const p = R(u * (l / 2 - 1), v * (d / 2 - 0.8), 0); st.rod(p, [p[0], p[1], h], 0.7, '#5f4a34', -1); }
    st.block(x, y, l, d, 1.2, { a, wall: 'board', base: h, top: lit(top, 1.04), sort: 0.5 });
  }
  /** A frame of poles with a hide stretched in it. */
  hide(x: number, y: number, c: string, s = 1): void {
    const { st } = this;
    const j = this.of(-0.08, 0.08);
    if (!this.there()) return;
    const [w, h] = [12 * s, 15 * s];
    for (const k of [-w / 2, w / 2]) st.rod([x + k, y, 0], [x + k + j * 10, y - 1.6, h + 2], 0.8, '#7d6549');
    for (const z of [1.6, h]) st.rod([x - w / 2 - 1.4, y - 0.4, z], [x + w / 2 + 1.4, y - 0.4, z + j * 8], 0.7, '#8b7253', 0.2);
    st.cast([[x - w / 2, y, 2], [x + w / 2, y, 2], [x + w / 2, y, h], [x - w / 2, y, h]]);
    st.at(y + 0.4, () => {
      const g = st.g;
      const p = (u: number, z: number): P2 => [x + u * w * 0.5 + j * z * 0.6, y - 1 - z * K];
      const q = g.createLinearGradient(...p(-1, h), ...p(1, 0));
      q.addColorStop(0, lit(c, 1.16)); q.addColorStop(0.6, lit(c, 0.86)); q.addColorStop(1, lit(c, 0.66));
      g.fillStyle = q;
      const s0: [number, number][] = [[-0.66, h * 0.9], [-0.2, h * 0.84], [0.24, h * 0.86], [0.7, h * 0.92], [0.52, h * 0.66], [0.6, h * 0.36], [0.76, h * 0.16], [0.3, h * 0.24], [0, h * 0.14], [-0.34, h * 0.25], [-0.74, h * 0.15], [-0.56, h * 0.4], [-0.5, h * 0.66]];
      g.beginPath(); s0.forEach((e, i) => (i ? g.lineTo(...p(...e)) : g.moveTo(...p(...e)))); g.closePath(); g.fill();
      for (const i of [0, 3, 6, 10]) st.line(p(...s0[i]), p(Math.sign(s0[i][0]) * 1, s0[i][1] + (s0[i][1] > h / 2 ? 1 : -1)), '#b7a684', 0.45);
      st.line(p(0, h * 0.8), p(0.04, h * 0.2), 'rgba(50,30,14,.3)', 1.2);
    });
  }
  /** Posts under a roof with nothing between them. */
  shelter(x: number, y: number, o: HouseShape & { floor?: number }): void {
    const { l, d, a = 0 } = o;
    const h = (o.h ?? 0) + (o.base ?? 15);
    const R = Stage.frame(x, y, a);
    this.parts.push({ x, y, o: { ...o, h, base: 0 } });
    if (this.o.houses === false) return;
    for (const u of l > 34 ? [-0.5, 0, 0.5] : [-0.5, 0.5]) for (const v of [-0.5, 0.5]) { const p = R(u * (l - 2), v * (d - 2), 0); this.st.rod(p, [p[0], p[1], h], 1.4, OAK, v > 0 ? 0.6 : -2); }
    // It is dark in there: only the posts and the ground under them show past the eaves.
    this.st.at(y - d / 2 - 1, () => this.st.poly([R(-l / 2, -d / 2, 0), R(l / 2, -d / 2, 0), R(l / 2, d / 2, 0), R(-l / 2, d / 2, 0)].map(up), 'rgba(16,12,10,.5)'));
    this.st.house(x, y, { ...o, base: h - 2, h: 2, door: null, win: [], gwin: [], sort: (o.sort ?? 0) + 1.5, wall: 'board' });
  }
  /** Sheerlegs with a rope and what hangs on it. */
  crane(x: number, y: number, h: number, reach: number, c = '#837052'): void {
    if (!this.there()) return;
    const { st } = this;
    st.rod([x - 6, y + 2, 0], [x, y, h], 1.2, c, 2);
    st.rod([x + 6, y + 2, 0], [x, y, h], 1.2, c, 2);
    st.rod([x, y, h - 1], [x - reach, y + 3, h * 0.84], 1.2, c, 4);
    st.at(y + 8, () => { const p = up([x - reach, y + 3, h * 0.84]); const q = up([x, y, h]); st.line(p, [p[0], p[1] + h * 0.46], '#b3a481', 0.7); st.line(q, [x + 9, y + 3], '#b3a481', 0.6); st.poly([[p[0] - 3, p[1] + h * 0.46], [p[0] + 3, p[1] + h * 0.46], [p[0] + 3, p[1] + h * 0.46 + 4.2], [p[0] - 3, p[1] + h * 0.46 + 4.2]], lit(WALL.ashlar, 0.7)); st.poly([[p[0] - 3, p[1] + h * 0.46], [p[0] + 3, p[1] + h * 0.46], [p[0] + 2.4, p[1] + h * 0.46 - 1.6], [p[0] - 2.4, p[1] + h * 0.46 - 1.6]], lit(WALL.ashlar, 1.1)); });
  }
  /** A low bush or a bank of herbs, leaf by leaf. */
  bush(x: number, y: number, r: number, c = '#5e7340', flower?: string): void {
    const { st } = this;
    const q = Array.from({ length: Math.round(r * r * 1.5) + 14 }, () => { const t = this.of(0, 6.28); const e = Math.sqrt(this.r()); return [Math.cos(t) * e, Math.sin(t) * e, this.r()] as const; }).sort((a, b) => b[1] - a[1]);
    if (!this.there()) return;
    const bare = this.snow;
    st.cast([[x - r, y, 0], [x + r, y, 0], [x + r * 0.5, y, r * 1.3], [x - r * 0.5, y, r * 1.3], [x, y + r * 0.4, 0]]);
    st.at(y + r * 0.3, () => q.forEach(([i, j, z]) => { const v = 0.5 + 0.4 * (-i * 0.6 - j * 0.7) + z * 0.4 + 0.12; const X = x + i * r; const Y = y - r * 0.6 + j * r * 0.72; if (bare) st.line([x + i * r * 0.3, y], [X, Y], z < 0.6 ? '#5e5140' : '#b9bfc0', 0.6); else if (flower && z > 0.86) st.disc(X, Y, 0.75, flower); else { st.g.fillStyle = lit(this.season === 2 && z > 0.6 ? '#9a8446' : c, v); st.g.beginPath(); st.g.ellipse(X, Y, 0.8 + z * 0.9, 0.6 + z * 0.5, i * 2 + z * 3, 0, 7); st.g.fill(); } }));
  }
  /** The square tower of a church or a manor, with battlements and what stands on it. */
  tower(x: number, y: number, w: number, h: number, a: number, o: { teeth?: boolean; spire?: 'slate' | 'none'; bell?: boolean; sort?: number; turret?: boolean; wall?: 'stone' | 'lime'; roof?: number } = {}): void {
    const { st } = this;
    const R = Stage.frame(x, y, a);
    const sort = o.sort ?? 0;
    this.parts.push({ x, y, o: { l: w, d: w, h, r: 4, a, wall: 'stone', roof: 'slate' } });
    if (this.o.houses === false) return;
    if (o.turret) { const p = R(w / 2 - 1, -w / 2 + 1, 0); st.block(p[0], p[1], 8.5, 8.5, h + 15, { a, wall: 'stone', sort: sort - 4 }); }
    st.block(x, y, w + 3, w + 3, 5, { a, wall: 'stone', sort: sort - 3 });
    st.block(x, y, w, w, h, { a, wall: o.wall ?? 'stone', sort, top: this.snow ? SNOW : '#77736a' });
    st.at(y + w * 0.7 + sort, () => {
      const g = st.g;
      // Windows and a string course on whichever faces show.
      const n = Math.sin(a);
      const c = Math.cos(a);
      const faces: [number, number, number, number, number][] = [[-w / 2, w / 2, w / 2, w / 2, c]];
      if (Math.abs(n) > 0.03) faces.push(n > 0 ? [w / 2, w / 2, w / 2, -w / 2, n] : [-w / 2, -w / 2, -w / 2, w / 2, -n]);
      for (const [u0, v0, u1, v1, ny] of faces) {
        const at = (t: number, z: number) => up(R(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t, z));
        for (const z of [h * 0.36, h * 0.68]) { st.line(at(0, z), at(1, z), 'rgba(16,14,14,.45)', 1.3); const [p, q] = [at(0, z + 0.9), at(1, z + 0.9)]; st.line(p, q, 'rgba(206,198,180,.6)', 0.8); }
        if (ny < 0.35) continue;
        const slot = (t: number, z: number, W: number, H: number, two = false) => {
          const e = W / w / 2;
          st.poly([at(t - e * 1.5, z - 0.7), at(t + e * 1.5, z - 0.7), at(t + e * 1.5, z + H), at(t, z + H + 1.8), at(t - e * 1.5, z + H)], lit(WALL.ashlar, 0.98));
          g.beginPath(); g.moveTo(...at(t - e, z)); g.lineTo(...at(t - e, z + H * 0.72)); g.quadraticCurveTo(...at(t - e, z + H * 0.95), ...at(t, z + H + 0.6)); g.quadraticCurveTo(...at(t + e, z + H * 0.95), ...at(t + e, z + H * 0.72)); g.lineTo(...at(t + e, z)); g.closePath(); g.fillStyle = '#17181a'; g.fill();
          if (two) st.line(at(t, z), at(t, z + H), lit(WALL.ashlar, 0.9), 0.8);
        };
        slot(0.5, h * 0.76, o.bell ? 6 : 4.4, o.bell ? 8 : 6, true);
        slot(0.5, h * 0.46, 2.4, 6);
        slot(0.36, h * 0.16, 1.6, 5);
      }
    });
    if (o.roof) st.house(x, y, { l: w * 0.72, d: w * 0.7, h: 2, r: o.roof, a, base: h + 1, wall: 'stone', roof: 'slate', door: null, win: [], gwin: [], sort: sort + w * 0.3 });
    if (o.spire === 'slate') this.pyramid(x, y, w * 0.74, 21, a, h, sort + w * 0.45);
    if (o.teeth) {
      const m = w / 6.4;
      const put: [number, number][] = [];
      for (let i = 0; i < 4; i++) { const t = -w / 2 + m / 2 + i * ((w - m) / 3); put.push([t, -w / 2 + m * 0.4], [t, w / 2 - m * 0.4]); if (i && i < 3) put.push([-w / 2 + m * 0.4, t], [w / 2 - m * 0.4, t]); }
      for (const [u, v] of put) { const p = R(u, v, 0); st.block(p[0], p[1], m, m, 4.6, { a, wall: 'stone', base: h, sort: sort + (y - p[1]) + w * (v > 0 ? 0.62 : 0.05) + v * 0.05 }); }
    }
    if (o.turret) { const p = R(w / 2 - 1, -w / 2 + 1, 0); this.pyramid(p[0], p[1], 10.5, 11, a, h + 15, sort + w * 0.2); }
  }
  /** A roof that comes to a point: a spire, or a kiln. */
  pyramid(x: number, y: number, w: number, h: number, a: number, base: number, sort = 0, mat: 'slate' | 'thatch' | 'shingle' = 'slate', flat = 0): void {
    if (this.o.houses === false) return;
    const { st } = this;
    const R = Stage.frame(x, y, a);
    const e = w / 2;
    const f = flat / 2;
    st.cast([R(-e, -e, base), R(e, -e, base), R(e, e, base), R(-e, e, base), R(0, 0, base + h)]);
    st.at(y + e + sort, () => {
      const c = Math.cos(a);
      const n = Math.sin(a);
      const S: [P2, P2, number, number][] = [[[-1, -1], [1, -1], n, -c], [[-1, 1], [-1, -1], -c, -n], [[1, -1], [1, 1], c, n], [[1, 1], [-1, 1], -n, c]];
      for (const [p, q, nx, ny] of S.sort((i, j) => i[3] - j[3])) if (ny * h * K + e > 0) st.slope([up(R(p[0] * f, p[1] * f, base + h)), up(R(q[0] * f, q[1] * f, base + h)), up(R(q[0] * e, q[1] * e, base)), up(R(p[0] * e, p[1] * e, base))], mat, sun(nx * h, ny * h, e), Math.hypot(h, e), w);
    });
  }
}
