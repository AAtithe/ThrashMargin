/**
 * The drawing kit: one projection, one sun and one way of building a wall, a roof or a box, shared by everything
 * that stands in the dale. Drawing only: it reads no game state.
 *
 * The view is Fireline's, from high above and a little to the south. A point (x, y, z) stands on the ground at
 * (x, y) and shows at (x, y - z * K). Light comes from the left and above; shadows fall to the right by SHADOW for
 * each unit of height. There are no outlines: form is told by light, and by shade where things meet.
 *
 * A thing is drawn on a Stage: its shadows go on one layer and its parts on another, back to front. The scene lays
 * all the shadows down before any of the things, so a shadow never darkens the wall in front of it.
 */
/** How to throw away each thing that is drawn once for the whole page and kept: a browser that takes back a graphics card's memory leaves every canvas blank (scene.ts, afresh). */
export const kept: (() => void)[] = [];
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type P2 = [number, number];
export type P3 = [number, number, number];
export type Quad = [P2, P2, P2, P2];
export type Season = 0 | 1 | 2 | 3;

/** How much of a height shows. */
export const K = 0.88;
/** Where a shadow falls, for each unit of height. */
export const SHADOW: P2 = [0.92, 0.3];
export const SHADE = '#05090f';
/** How dark the shadow layer is laid down. */
export const SHADE_ALPHA = 0.46;

export function stream(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const parts = (c: string): number[] => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
/** Between two #rrggbb colours. */
export function mix(a: string, b: string, t: number): string {
  const p = parts(a);
  const q = parts(b);
  return '#' + p.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (q[i] - v) * t))).toString(16).padStart(2, '0')).join('');
}
/** A colour under this much light: 1 as it is, above warmer and paler, below toward a cool dark. */
export const lit = (c: string, v: number): string => (v >= 1 ? mix(c, '#fff0c8', Math.min(0.6, (v - 1) * 0.75)) : mix(c, '#150f12', Math.min(0.85, (1 - v) * 0.85)));
/** The same, kept, to a hundredth: for what is drawn afresh every frame, and asks for the same few hundred each time. */
const dyed = new Map<string, (string | undefined)[]>();
export function shone(c: string, v: number): string {
  let of = dyed.get(c);
  if (!of) {
    if (dyed.size > 3000) dyed.clear();
    dyed.set(c, (of = []));
  }
  const i = Math.max(0, Math.round(v * 100));
  return (of[i] ??= lit(c, i / 100));
}
/** The light on a face that looks this way. */
export function sun(nx: number, ny: number, nz: number): number {
  const n = Math.hypot(nx, ny, nz) || 1;
  return 0.52 + 0.82 * Math.max(0, (-nx * 0.72 + ny * 0.2 + nz * 0.64) / n);
}
export const up = ([x, y, z]: P3): P2 => [x, y - z * K];
/** A point in a quad: u along its top, v from top to foot. */
export function within(q: Quad, u: number, v: number): P2 {
  const [a, b, c, d] = q;
  return [0, 1].map(i => (a[i] * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v) as P2;
}

function hull(points: P2[]): P2[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (q: P2[]) => {
    const h: P2[] = [];
    for (const x of q) {
      while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], x) <= 0) h.pop();
      h.push(x);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half([...p].reverse())];
}

export type WallKind = 'daub' | 'frame' | 'lime' | 'stone' | 'ashlar' | 'board' | 'wattle';
export type RoofKind = 'thatch' | 'old' | 'slate' | 'shingle' | 'turf';
/** `frame` is oak and pale plaster; `lime` is limewash over rubble; `ashlar` is dressed stone. */
export const WALL: Record<WallKind, string> = { daub: '#b9a57d', frame: '#cfc3a5', lime: '#d9d1bb', stone: '#89847a', ashlar: '#a39b89', board: '#75604a', wattle: '#9a835e' };
export const ROOF: Record<RoofKind, string> = { thatch: '#a78a54', old: '#85765a', slate: '#6a7376', shingle: '#75624e', turf: '#647340' };
export const OAK = '#54402d';
export const SNOW = '#e4ebef';

export interface HouseShape {
  /** Length along the ridge, depth across it, wall height, and the rise of the roof above the wall. */
  l: number; d: number; h?: number; r?: number;
  /** Turned by this angle: 0 lies east and west, half pi shows its gable. */
  a?: number;
  /** Raised off the ground, for a floor over a gate or a roof on posts. */
  base?: number;
  wall?: WallKind;
  roof?: RoofKind;
  /** Where the door and windows are along the long wall, 0 to 1; and on the gable. */
  door?: number | null; win?: number[];
  gdoor?: number; gwin?: number[];
  /** Lit within of a winter's evening. By summer light the same windows are dark. */
  glow?: boolean;
  /** Pointed windows, for a church. */
  arch?: boolean;
  /** Chimneys: place along the ridge from the middle (-0.5 to 0.5), and height. The round Lakeland kind if asked. */
  chim?: [number, number][];
  round?: boolean;
  /** How far the ridge has settled in the middle. */
  sag?: number;
  /** Moves it forward or back in the drawing order. */
  sort?: number;
  /** How much of each end is hipped, left and right along the ridge: 0 a gable, 1 roofed down to the eaves. */
  hip?: [number, number];
  /** Which way the ridge has gone, -1 to 1. */
  crook?: number;
  /** The colour of the walls and of the roof, where they are not the usual. */
  tint?: string; roofTint?: string;
  /** Small windows under the thatch, by place along the ridge, 0 to 1. */
  dormer?: number[];
  look?: Look;
}
/** The joiner's and the plasterer's choices. */
export interface Look {
  /** How the frame is braced: arched, falling, crossed, or close studded. */
  brace?: 0 | 1 | 2 | 3;
  /** Panes: oak bars, leaded glass, or oiled linen. */
  pane?: 'bars' | 'lead' | 'linen';
  /** How many of the shutters are closed, 0 to 1. */
  shut?: number;
  /** The door: shut, ajar, or in two halves with the upper one back. */
  leaf?: 'shut' | 'ajar' | 'half';
  /** How much of the render has come away. */
  worn?: number;
  tint?: string;
}

/** Where a thing is drawn: shadows on `shade`, everything else on `g`, back to front when `flush` is called. */
export class Stage {
  private things: { y: number; draw: () => void }[] = [];
  readonly rand: () => number;

  constructor(readonly g: Ctx, readonly shade: Ctx, seed: number, readonly season: Season) {
    this.rand = stream(seed);
    g.lineCap = g.lineJoin = 'round';
    shade.fillStyle = SHADE;
  }

  /** Something that stands at this depth. */
  at(y: number, draw: () => void): void { this.things.push({ y, draw }); }
  flush(): void {
    this.things.sort((p, q) => p.y - q.y).forEach(t => t.draw());
    this.things = [];
  }

  /** The shadow of a solid with these corners. */
  cast(points: P3[]): void {
    const h = hull(points.map(([x, y, z]) => [x + z * SHADOW[0], y + z * SHADOW[1]]));
    this.shade.beginPath();
    h.forEach((q, i) => (i ? this.shade.lineTo(...q) : this.shade.moveTo(...q)));
    this.shade.closePath();
    this.shade.fill();
  }

  poly(p: P2[], c?: string | CanvasGradient): void {
    const g = this.g;
    g.beginPath();
    p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
    if (c) { g.fillStyle = c; g.fill(); }
  }
  line(a: P2, b: P2, c: string, w: number): void {
    const g = this.g;
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  }
  disc(x: number, y: number, r: number, c: string | CanvasGradient): void {
    this.g.beginPath();
    this.g.arc(x, y, r, 0, 7);
    this.g.fillStyle = c;
    this.g.fill();
  }
  /** Trodden or stained ground, soft at its edge. */
  patch(x: number, y: number, rx: number, ry: number, rgb: string, a = 0.8): void {
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.scale(1, ry / rx);
    const q = g.createRadialGradient(0, 0, rx * 0.35, 0, 0, rx * 1.15);
    q.addColorStop(0, `rgba(${rgb},${a})`);
    q.addColorStop(0.6, `rgba(${rgb},${a * 0.7})`);
    q.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = q;
    g.fillRect(-rx * 1.2, -rx * 1.2, rx * 2.4, rx * 2.4);
    g.restore();
  }

  /** Many fine lines at once, sorted into a few brushes: a thatch has thousands. */
  private combed(put: (add: (a: P2, b: P2, c: string, w: number) => void) => void): void {
    const bins = new Map<string, { c: string; w: number; p: number[] }>();
    put((a, b, c, w) => {
      const k = c + w;
      let q = bins.get(k);
      if (!q) bins.set(k, (q = { c, w, p: [] }));
      q.p.push(a[0], a[1], b[0], b[1]);
    });
    const g = this.g;
    for (const { c, w, p } of bins.values()) {
      g.strokeStyle = c; g.lineWidth = w; g.beginPath();
      for (let i = 0; i < p.length; i += 4) { g.moveTo(p[i], p[i + 1]); g.lineTo(p[i + 2], p[i + 3]); }
      g.stroke();
    }
  }

  private spot(x: number, y: number, r: number, rgb: string, a: number): void {
    const g = this.g;
    const m = g.createRadialGradient(x, y, 0, x, y, r);
    m.addColorStop(0, `rgba(${rgb},${a})`);
    m.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = m;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  /** Rubble laid in courses: no two stones of a size, dark in the joints. */
  private rubble(at: (u: number, t: number) => P2, c: string, v: number, w: number, h: number, t0 = 0, t1 = 1, neat = 0): void {
    const { rand } = this;
    const course = neat ? 4.4 : 3.1;
    for (let t = t0; t < t1 - 0.01;) {
      const e = Math.min(t1, t + ((course * (neat ? 1 : 0.75 + rand() * 0.55)) / h));
      for (let u = -rand() * (4 / w); u < 1;) {
        const f = u + (neat ? 6.5 + rand() * 2 : 2.6 + rand() * 4.6) / w;
        const a = Math.max(0, u);
        const b = Math.min(1, f - 0.55 / w);
        const j = neat ? 0 : (0.7 / h) * (rand() - 0.3);
        const tint = rand();
        const col = mix(c, tint < 0.3 ? '#7b7468' : tint < 0.55 ? '#8f8d8a' : tint < 0.7 ? '#97886c' : c, neat ? 0.4 : 0.75);
        if (b > a) this.poly([at(a, t + j), at(b, t), at(b, e - 0.55 / h), at(a, e - 0.5 / h - j * 0.5)], lit(col, v * (0.86 + rand() * 0.3)));
        u = f;
      }
      t = e;
    }
  }

  /** The dark of the ground right under a thing, softest at its edge. */
  private foot(p: P2[]): void {
    const g = this.g;
    g.beginPath();
    p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q)));
    g.closePath();
    for (let w = 11; w > 0; w -= 0.8) { g.strokeStyle = 'rgba(14,11,8,.046)'; g.lineWidth = w; g.stroke(); }
    g.fillStyle = 'rgba(14,11,8,.3)';
    g.fill();
  }

  /**
   * One face of a wall, as it shows: top left, top right, foot right, foot left. `h` is its height in the round. A gable
   * is a taller face cut to its shape by `clip`, with its eaves at `eaves`.
   */
  face(q: Quad, mat: WallKind, v: number, w: number, h: number, o: { door?: number | null; win?: number[]; glow?: boolean; arch?: boolean; clip?: P2[]; eaves?: number; look?: Look } = {}): void {
    const { g, rand } = this;
    const look = o.look ?? {};
    const c = look.tint ?? WALL[mat];
    if (v > 0.8 && (mat === 'lime' || mat === 'frame' || mat === 'daub')) v *= 1.12;
    const rough = mat === 'stone' || mat === 'ashlar';
    const at = (u: number, t: number) => within(q, u, t);
    const wall = o.eaves ?? h;
    const z = (n: number) => 1 - n / h;
    g.save();
    if (o.clip) { this.poly(o.clip); g.clip(); }
    const gr = g.createLinearGradient(...q[0], ...q[3]);
    const base = rough ? 0.6 : 1;
    gr.addColorStop(0, lit(c, v * base * (o.clip ? 0.95 : 0.74)));
    gr.addColorStop(0.3, lit(c, v * base));
    gr.addColorStop(1, lit(c, v * base * 0.84));
    this.poly(q, gr);
    if (w < 4 || Math.abs(q[1][0] - q[0][0]) < 2.5) { g.restore(); return; }
    if (rough) this.rubble(at, c, v, w, h, 0, 1, mat === 'ashlar' ? 1 : 0);
    else if (mat === 'board') {
      for (let u = 0; u < 1;) {
        const f = u + (2.2 + rand() * 1.6) / w;
        const e = Math.min(1, f);
        // Some boards stop short at the foot, where the wet has had them.
        const k = 1 - (rand() < 0.3 ? rand() * 0.05 : 0);
        this.poly([at(u, 0), at(e, 0), at(e, k), at(u, k)], lit(mix(c, rand() < 0.4 ? '#8a8172' : '#5e4732', rand() * 0.6), v * (0.86 + rand() * 0.24)));
        this.line(at(e, 0), at(e, 1), `rgba(18,11,6,${0.3 + rand() * 0.3})`, 0.5);
        this.line(at(u + 0.35 / w, 0), at(u + 0.35 / w, k), 'rgba(255,232,190,.13)', 0.35);
        if (rand() < 0.4) this.disc(...at(u + (e - u) * (0.3 + rand() * 0.4), 0.2 + rand() * 0.7), 0.35, 'rgba(30,18,10,.55)');
        for (const t of [z(wall * 0.2), z(wall * 0.8)]) this.disc(...at((u + e) / 2, t), 0.28, 'rgba(24,18,14,.6)');
        u = f;
      }
    } else if (mat === 'wattle') {
      const n = Math.max(2, Math.round(w / 3.4));
      const m = Math.round(h / 1.7);
      for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) this.line(at((i + 0.1) / n, (j + 0.5 + (rand() - 0.5) * 0.4) / m), at((i + 0.95) / n, (j + 0.5 + (rand() - 0.5) * 0.4) / m), (i + j) % 2 ? lit(c, v * (1.02 + rand() * 0.16)) : lit(c, v * (0.62 + rand() * 0.12)), 1.1);
    } else {
      // Panels dry at different shades; damp climbs from the foot and runs from the eaves.
      for (let i = 0; i < (w * h) / 60; i++) { const p = at(rand(), rand()); this.spot(p[0], p[1], 3 + rand() * 5, rand() < 0.5 ? '96,74,44' : '255,246,222', 0.05 + rand() * 0.09); }
      for (let i = 0; i < w / 4; i++) { const u = rand(); this.line(at(u, z(wall)), at(u + (rand() - 0.5) * 0.02, z(wall) + 0.1 + rand() * 0.4), 'rgba(70,54,34,.12)', 0.6 + rand()); }
      if (mat === 'lime') {
        for (let i = 0; i < (w * h) / 18; i++) { const u = rand(); const t = rand(); const e = (1.6 + rand() * 2) / w; this.line(at(u, t), at(u + e, t), rand() < 0.55 ? 'rgba(80,70,54,.15)' : 'rgba(255,252,240,.2)', 0.7); if (rand() < 0.3) this.line(at(u + e, t), at(u + e, t + 1.4 / h), 'rgba(80,70,54,.13)', 0.5); }
      } else {
        // Chopped straw in the daub, and hair cracks where it has shrunk.
        this.combed(add => { for (let i = 0; i < (w * h) / 9; i++) { const u = rand(); const t = rand(); add(at(u, t), at(u + (rand() - 0.3) * (1.8 / w), t + (rand() - 0.5) * (1.2 / h)), rand() < 0.5 ? 'rgba(92,70,38,.2)' : 'rgba(255,244,214,.22)', 0.35); } });
      }
      // Where the render has come away: lath and clay, or the stones behind.
      for (let i = 0, n = Math.round((look.worn ?? 0.25) * w * 0.12 + rand() * 0.8); i < n; i++) {
        const [u, t] = [0.08 + rand() * 0.8, z(wall * (0.25 + rand() * 0.6))];
        const [a, b] = [(1.6 + rand() * 2.4) / w, (1.2 + rand() * 2) / h];
        const hole: P2[] = Array.from({ length: 9 }, (_, k) => { const th = k * 0.698; const e = 0.7 + rand() * 0.5; return at(u + Math.cos(th) * a * e, t + Math.sin(th) * b * e); });
        this.poly(hole.map(([x, y]): P2 => [x + 0.3, y + 0.4]), 'rgba(255,248,226,.3)');
        this.poly(hole, lit(mat === 'lime' ? '#8d8576' : '#8f6f48', v * 0.82));
        g.save(); this.poly(hole); g.clip();
        if (mat === 'lime') this.rubble((x, y) => at(u + (x - 0.5) * a * 2.6, t + (y - 0.5) * b * 2.6), WALL.stone, v * 0.95, 8, 7);
        else for (let k = -3; k < 4; k++) { this.line(at(u - a * 1.3, t + (k * b) / 3), at(u + a * 1.3, t + ((k + rand() * 0.6 - 0.3) * b) / 3), k % 2 ? lit('#b08e5e', v) : 'rgba(40,24,12,.5)', 0.5); }
        this.poly([hole[4], hole[5], hole[6], hole[7], hole[8], at(u, t - b * 0.5)], 'rgba(20,12,6,.28)');
        g.restore();
      }
      if (mat !== 'lime') {
        const oak = (): string => lit(mix(OAK, '#6f6355', rand() * 0.5), v * (0.92 + rand() * 0.16));
        // A beam has a shade below it, a lit arris above, and grain along it.
        const beam = (a: P2, b: P2, k: number) => {
          this.line([a[0] + 0.5, a[1] + 0.4], [b[0] + 0.5, b[1] + 0.4], 'rgba(20,12,6,.3)', k);
          this.line(a, b, oak(), k);
          const flat = Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1]);
          const [i, j] = flat ? [0, -k * 0.34] : [-k * 0.34, 0];
          this.line([a[0] + i, a[1] + j], [b[0] + i, b[1] + j], 'rgba(206,176,130,.26)', 0.35);
          this.line([a[0] - i * 0.4, a[1] - j * 0.4], [b[0] - i * 0.4, b[1] - j * 0.4], 'rgba(16,9,5,.3)', 0.3);
        };
        const peg = (p: P2) => { this.disc(p[0], p[1], 0.42, 'rgba(18,10,6,.75)'); this.disc(p[0] - 0.14, p[1] - 0.14, 0.2, 'rgba(214,184,138,.75)'); };
        const brace = look.brace ?? 0;
        const n = Math.max(2, Math.round(w / (brace === 3 ? 5.4 : 10)));
        const top = z(wall);
        const posts: number[] = [];
        for (let i = 0; i <= n; i++) { const u = i === 0 ? 0.6 / w : i === n ? 1 - 0.6 / w : (i + (rand() - 0.5) * 0.24) / n; posts.push(u); beam(at(u, o.clip ? 0 : top), at(u + (rand() - 0.5) * (0.8 / w), 1), i % n ? (brace === 3 ? 1 : 1.2) : 1.9); }
        beam(at(0, top + 0.03), at(1, top + 0.03), 1.8);
        if (brace !== 3) beam(at(0, z(wall * 0.5)), at(1, z(wall * 0.48)), 1.1);
        const bent = (a: P2, m: P2, b: P2) => { for (const [d, k, col] of [[0.45, 1.3, 'rgba(20,12,6,.3)'], [0, 1.2, oak()], [-0.3, 0.35, 'rgba(206,176,130,.26)']] as [number, number, string][]) { g.strokeStyle = col; g.lineWidth = k; g.beginPath(); g.moveTo(a[0] + d, a[1] + d * 0.6); g.quadraticCurveTo(m[0] + d, m[1] + d * 0.6, b[0] + d, b[1] + d * 0.6); g.stroke(); } };
        if (o.clip && brace === 2) { // crucks: one bent tree split in two, from the ground to the ridge
          for (const k of [-1, 1]) bent(at(0.5 + k * 0.42, 1), at(0.5 + k * 0.46, z(wall * 1.02)), at(0.5 + k * 0.03, z(h * 0.94)));
        } else for (const [p, k] of [[0, 1], [1, -1]]) {
          if (brace === 1) bent(at(p + (k * 7) / w, z(wall * 0.05)), at(p + (k * 5.6) / w, z(wall * 0.5)), at(p, z(wall * 0.74)));
          else if (brace === 2) { beam(at(p, z(wall * 0.05)), at(p + (k * 9) / w, z(wall * 0.47)), 1); beam(at(p, z(wall * 0.47)), at(p + (k * 9) / w, z(wall * 0.05)), 1); }
          else bent(at(p, z(wall * 0.42)), at(p + (k * 2.2) / w, z(wall * 0.8)), at(p + (k * 7.5) / w, top + 0.05));
        }
        if (o.clip) { const t = z(wall + (h - wall) * 0.46); beam(at(0.26, t), at(0.74, t), 1.1); peg(at(0.3, t)); peg(at(0.7, t)); if (brace !== 2) for (const k of [-1, 1]) beam(at(0.5 + k * 0.06, t), at(0.5 + k * 0.2, z(wall + (h - wall) * 0.02)), 0.8); }
        posts.forEach((u, i) => { peg(at(u, top + 0.035)); if (brace !== 3 && (i === 0 || i === n || rand() < 0.7)) peg(at(u, z(wall * 0.495))); });
      }
    }
    if (!rough && mat !== 'lime') { const t = z(Math.min(4.2, wall * 0.22)); this.poly([at(0, t), at(1, t), q[2], q[3]], lit(WALL.stone, v * 0.5)); this.rubble(at, WALL.stone, v * 0.92, w, h, t, 1); }
    else {
      // Corners are the best stones, long and short by turns.
      if (w > 9) for (const [p, k] of [[0, 1], [1, -1]]) for (let y = 0, i = 0; y < wall - 1; i++) {
        const e = 2.5 + rand() * 0.9;
        const u = p + (k * (i % 2 ? 4.4 : 2.7)) / w;
        const [a, b] = [Math.min(p, u), Math.max(p, u)];
        const col = mat === 'lime' ? mix(c, '#a49c8a', 0.35 + rand() * 0.3) : mix(c, '#aaa290', 0.35 + rand() * 0.4);
        this.poly([at(a, z(y + e - 0.35)), at(b, z(y + e - 0.35)), at(b, z(y + 0.1)), at(a, z(y + 0.1))], lit(col, v * (0.94 + rand() * 0.16)));
        this.line(at(a, z(y + e - 0.4)), at(b, z(y + e - 0.4)), 'rgba(255,248,226,.2)', 0.35);
        y += e;
      }
      if (rough) {
        for (let i = 0; i < (w * h) / 95; i++) { const p = at(rand(), rand()); const y = rand() < 0.5; for (let k = 0; k < 4; k++) this.disc(p[0] + (rand() - 0.5) * 2, p[1] + (rand() - 0.5) * 1.6, 0.25 + rand() * 0.5, y ? 'rgba(196,192,160,.34)' : 'rgba(112,120,78,.34)'); }
        // Hart's tongue and wall rue in the joints.
        if (this.season !== 3 && rand() < 0.5) { const p = at(0.1 + rand() * 0.8, z(1.5 + rand() * wall * 0.4)); for (let i = -2; i < 3; i++) this.line(p, [p[0] + i * 0.7, p[1] - 1.1 + Math.abs(i) * 0.5], i % 2 ? '#5f6c3e' : '#75804c', 0.45); }
      }
    }
    // Mud splashed up by the rain, and moss where it stays wet.
    const foot = g.createLinearGradient(...at(0, z(5)), ...at(0, 1));
    foot.addColorStop(0, 'rgba(54,46,26,0)');
    foot.addColorStop(1, 'rgba(48,42,24,.42)');
    this.poly([at(0, z(5)), at(1, z(5)), q[2], q[3]], foot);
    for (let i = 0; i < w / 5; i++) { const p = at(rand(), z(rand() * 1.8)); this.disc(p[0], p[1], 0.4 + rand() * 0.8, rand() < 0.6 ? 'rgba(76,84,42,.34)' : 'rgba(40,32,18,.3)'); }
    const pale = rough || mat === 'lime';
    if (o.door != null) this.door(at, o.door, w, h, Math.min(14.5, wall * 0.86), v, pale, look);
    const rows = o.arch ? [wall * 0.4] : wall > 25 ? [wall * 0.26, wall * 0.6] : [wall * 0.46];
    rows.forEach((mid, r) => {
      for (const a of o.win ?? []) {
        if (!r && rows.length > 1 && o.door != null && Math.abs(a - o.door - 3 / w) < 8 / w) continue;
        this.window(at, a, mid, w, h, wall, v, pale, !!o.glow, !!o.arch, look);
      }
    });
    // Shade thrown by the eaves.
    if (!o.clip) { const e = g.createLinearGradient(...at(0.5, 0), ...at(0.5, Math.min(1, 6.5 / h))); e.addColorStop(0, 'rgba(12,9,12,.66)'); e.addColorStop(1, 'rgba(12,9,12,0)'); this.poly([q[0], q[1], at(1, Math.min(1, 6.5 / h)), at(0, Math.min(1, 6.5 / h))], e); }
    g.restore();
  }

  /** Planks on ledges, hung on iron straps, with a stone or an oak head and a step worn by feet. */
  private door(at: (u: number, t: number) => P2, a: number, w: number, h: number, hi: number, v: number, pale: boolean, look: Look): void {
    const { rand } = this;
    const z = (n: number) => 1 - n / h;
    const d = 6.6 / w;
    const e = d * 0.13;
    const t = z(hi);
    const post = pale ? lit('#a89f8c', v) : lit(OAK, v * 0.85);
    this.poly([at(a - e, t - 1.4 / h), at(a + d + e, t - 1.4 / h), at(a + d + e, 1), at(a - e, 1)], post);
    if (pale) for (let y = 0, i = 0; y < hi; i++, y += 3) for (const k of [-1, 1]) { const u = k < 0 ? a - e : a + d; const x = i % 2 ? 1.7 / w : 0; this.poly([at(u - (k < 0 ? x : 0), z(y + 2.7)), at(u + e + (k > 0 ? x : 0), z(y + 2.7)), at(u + e + (k > 0 ? x : 0), z(y)), at(u - (k < 0 ? x : 0), z(y))], lit('#b0a793', v * (0.86 + rand() * 0.2))); }
    // The head over it carries the wall, so it runs well past the opening.
    this.poly([at(a - e * 3.2, t - 2.2 / h), at(a + d + e * 3.2, t - 2.2 / h), at(a + d + e * 3, t), at(a - e * 3, t)], pale ? lit('#b3aa96', v * 1.02) : lit('#66503a', v * 0.95));
    this.line(at(a - e * 3.2, t - 2.1 / h), at(a + d + e * 3.2, t - 2.1 / h), 'rgba(255,240,208,.24)', 0.4);
    if (!pale) for (const u of [a - e * 2, a + d + e * 2]) this.disc(...at(u, t - 1 / h), 0.35, 'rgba(18,10,6,.8)');
    this.poly([at(a, t), at(a + d, t), at(a + d, 1), at(a, 1)], '#150d08');
    const leaf = look.leaf ?? (rand() < 0.5 ? 'ajar' : 'shut');
    const from = leaf === 'ajar' ? 0.24 : 0;
    const t1 = leaf === 'half' ? z(hi * 0.52) : t + 0.4 / h;
    const c = look.leaf || rand() < 0.75 ? '#5d4632' : ['#6b5a42', '#57483e'][Math.floor(rand() * 2)];
    for (let i = 0; i < 4; i++) { const [p, q] = [a + d * (from + ((1 - from) * i) / 4), a + d * (from + ((1 - from) * (i + 1)) / 4)]; const k = v * (0.84 + rand() * 0.2); this.poly([at(p, t1), at(q, t1), at(q, 1), at(p, 1 - rand() * 0.012)], lit(mix(c, '#7d6a52', rand() * 0.4), k)); this.line(at(q, t1), at(q, 1), 'rgba(14,8,4,.6)', 0.4); this.line(at(p + 0.3 / w, t1), at(p + 0.3 / w, 1), 'rgba(240,210,160,.12)', 0.3); }
    // Straps end in a curl; the nails go through and are clenched.
    for (const y of leaf === 'half' ? [hi * 0.42, hi * 0.12] : [hi * 0.8, hi * 0.2]) {
      const [p, q] = [at(a + d, z(y)), at(a + d * (from + 0.14), z(y))];
      this.line([p[0], p[1] + 0.3], [q[0], q[1] + 0.3], 'rgba(8,5,4,.5)', 0.8); this.line(p, q, '#38332f', 0.75); this.line([p[0], p[1] - 0.2], [q[0], q[1] - 0.2], 'rgba(190,186,176,.3)', 0.25);
      for (let i = 1; i < 4; i++) this.disc(...within([p, q, q, p], i / 4, 0), 0.24, 'rgba(206,200,188,.5)');
    }
    if (leaf !== 'half') { const p = at(a + d * (from + 0.17), z(hi * 0.46)); this.g.strokeStyle = '#1d1917'; this.g.lineWidth = 0.4; this.g.beginPath(); this.g.arc(p[0], p[1] + 0.5, 0.65, 0, 7); this.g.stroke(); this.disc(p[0], p[1] - 0.1, 0.35, '#5d5750'); }
    // Shade under the head and down one side; and the light on the sill.
    const s = this.g.createLinearGradient(...at(a, t), ...at(a, t + 4 / h)); s.addColorStop(0, 'rgba(6,4,4,.6)'); s.addColorStop(1, 'rgba(6,4,4,0)');
    this.poly([at(a, t), at(a + d, t), at(a + d, t + 4 / h), at(a, t + 4 / h)], s);
    this.poly([at(a - e * 1.6, z(1)), at(a + d + e * 1.6, z(1)), at(a + d + e * 2, 1), at(a - e * 2, 1)], lit(this.season === 3 ? '#b9b9b2' : '#a59c89', v * 0.98));
    this.line(at(a + d * 0.24, z(0.9)), at(a + d * 0.8, z(0.9)), 'rgba(40,30,20,.35)', 0.5);
  }

  private window(at: (u: number, t: number) => P2, a: number, mid: number, w: number, h: number, wall: number, v: number, pale: boolean, home: boolean, arch: boolean, look: Look): void {
    const { g, rand } = this;
    const z = (n: number) => 1 - n / h;
    const d = (arch ? 4 : 4.8) / w;
    const s = arch ? Math.min(8, wall * 0.27) : 3.1;
    const [t, b] = [z(mid + s), z(mid - s)];
    const e = d * 0.2;
    const trim = pale ? lit('#ada491', v * 1.02) : lit(OAK, v * 0.8);
    // Fires are lit in the cold; in summer a window is a dark hole with the sky in it.
    const fire = !home ? 0 : this.season === 3 ? 1 : this.season === 2 ? 0.17 : 0;
    this.poly([at(a - e, t - 0.9 / h), at(a + d + e, t - 0.9 / h), at(a + d + e, b + 0.9 / h), at(a - e, b + 0.9 / h)], trim);
    if (!arch && rand() < (look.shut ?? 0.16)) {
      // Closed: two boards and a bar.
      for (let i = 0; i < 4; i++) this.poly([at(a + (d * i) / 4, t), at(a + (d * (i + 0.9)) / 4, t), at(a + (d * (i + 0.9)) / 4, b), at(a + (d * i) / 4, b)], lit('#6d5640', v * (0.82 + rand() * 0.2)));
      for (const k of [0.24, 0.76]) this.line(at(a, t + (b - t) * k), at(a + d, t + (b - t) * k), 'rgba(24,16,10,.6)', 0.5);
      this.line(at(a + d / 2, t), at(a + d / 2, b), fire > 0.5 ? 'rgba(255,186,96,.8)' : 'rgba(10,6,4,.8)', 0.4);
    } else {
      const pane = g.createLinearGradient(...at(a, t), ...at(a + d, b));
      const linen = look.pane === 'linen' && !arch;
      const dim = (c: string) => mix(linen ? '#8b7f62' : c, '#e0913f', fire * (linen ? 0.8 : 0.94));
      pane.addColorStop(0, mix(dim('#4d5c62'), '#ffd08a', fire * 0.6)); pane.addColorStop(0.45, dim('#1c2428')); pane.addColorStop(1, mix(dim('#12171a'), '#9c4f1e', fire * 0.6));
      if (arch) { g.beginPath(); g.moveTo(...at(a, b)); g.lineTo(...at(a, t + 3 / h)); g.quadraticCurveTo(...at(a, t + 1 / h), ...at(a + d / 2, t)); g.quadraticCurveTo(...at(a + d, t + 1 / h), ...at(a + d, t + 3 / h)); g.lineTo(...at(a + d, b)); g.fillStyle = pane; g.fill(); }
      else this.poly([at(a, t), at(a + d, t), at(a + d, b), at(a, b)], pane);
      const lead = arch || look.pane === 'lead';
      if (lead) {
        g.save(); this.poly([at(a, t + (arch ? 2 / h : 0)), at(a + d, t + (arch ? 2 / h : 0)), at(a + d, b), at(a, b)]); g.clip();
        // Each quarry of glass sits at its own angle, and one or two catch the sky.
        const n = arch ? 8 : 4;
        for (let i = -4; i < n + 1; i++) for (const k of [-1, 1]) this.line(at(a + (k > 0 ? 0 : d), t + ((b - t) * i) / n), at(a + (k > 0 ? d : 0), t + ((b - t) * (i + (arch ? 2.4 : 3))) / n), fire > 0.5 ? 'rgba(70,30,10,.55)' : 'rgba(150,160,158,.3)', 0.28);
        if (fire < 0.5) for (let i = 0; i < 3; i++) this.disc(...at(a + d * rand(), t + (b - t) * rand()), 0.5, 'rgba(178,204,214,.5)');
        g.restore();
      } else if (!linen) for (const k of [0.25, 0.75]) this.line(at(a + d * k, t), at(a + d * k, b), pale ? lit('#6b5a44', v) : lit(OAK, v * 0.9), 0.45);
      else this.line(at(a + d * 0.1, t + (b - t) * 0.3), at(a + d * 0.9, t + (b - t) * 0.24), 'rgba(255,248,220,.22)', 0.5);
      if (fire < 0.5) this.poly([at(a + d * 0.06, t + (b - t) * 0.42), at(a + d * 0.06, t + (b - t) * 0.16), at(a + d * 0.62, t + (b - t) * 0.06), at(a + d * 0.44, t + (b - t) * 0.14)], 'rgba(170,198,208,.26)');
      this.line(at(a + d / 2, t), at(a + d / 2, b), pale ? lit('#ada491', v * 0.9) : lit(OAK, v * 0.7), 0.7);
      if (!pale || (!arch && look.pane !== 'lead')) for (const k of [-1, 1]) if (rand() < 0.42) {
        const p = k > 0 ? a + d + e : a - e;
        const f = p + k * d * 0.6;
        this.poly([at(p, t), at(f, t + 0.012), at(f, b + 0.008), at(p, b)], lit('#6d5640', v * (k > 0 ? 0.95 : 0.84)));
        this.line(at((p + f) / 2, t), at((p + f) / 2, b), 'rgba(20,12,8,.45)', 0.35);
        for (const y of [0.22, 0.78]) this.line(at(p, t + (b - t) * y), at(f, t + (b - t) * y), 'rgba(28,24,22,.7)', 0.4);
      }
    }
    this.line(at(a - e, t), at(a + d + e, t), 'rgba(10,6,4,.5)', 0.8);
    // A sill to throw the rain off, and what it has stained below.
    this.line(at(a - e * 1.6, b + 1 / h), at(a + d + e * 1.6, b + 1 / h), 'rgba(10,6,4,.35)', 1);
    this.line(at(a - e * 1.6, b + 0.5 / h), at(a + d + e * 1.6, b + 0.5 / h), this.season === 3 ? SNOW : pale ? lit('#c0b7a3', v * 1.05) : lit('#7d664c', v), 0.8);
    for (let i = 0; i < 3; i++) { const u = a + d * (0.1 + rand() * 0.8); this.line(at(u, b + 1.4 / h), at(u, b + (2.4 + rand() * 2.4) / h), 'rgba(52,42,28,.14)', 0.5); }
  }

  /** One slope of a roof: ridge left, ridge right, eaves right, eaves left. */
  slope(q: Quad, mat: RoofKind, v: number, run: number, w: number, sag = 0, o: { cut?: [number, number, number, number]; tint?: string; dip?: (u: number) => number } = {}): void {
    const { g, rand } = this;
    const straw = mat === 'thatch' || mat === 'old' || mat === 'turf';
    const c = mat === 'turf' ? ROOF.turf : o.tint ?? ROOF[mat];
    const [cl, fl, cr, fr] = o.cut ?? [0, 0, 0, 0];
    const dip = o.dip ?? ((u: number) => 4 * u * (1 - u));
    // The side in the sun stands well clear of the ground about it, thatch most of all.
    v = v > 0.8 ? v * (straw ? 1.15 : 1.1) : v * 0.95;
    const at = (u: number, t: number): P2 => { const p = within(q, u, t); return [p[0], p[1] + sag * dip(u) * (1 - 0.7 * t)]; };
    const N = Math.max(6, Math.round(w / 5));
    const rough = Array.from({ length: N + 1 }, () => (rand() - 0.5) * (straw ? 0.05 : 0.012));
    const top = Array.from({ length: N + 1 }, (_, i) => at(i / N, 0));
    const low = Array.from({ length: N + 1 }, (_, i) => at(i / N, 1 + rough[i]));
    const thick = straw ? 2.7 : 1.1;
    // The cut edge of the eaves, in its own shade.
    this.poly([...low, ...low.slice().reverse().map(([x, y]): P2 => [x, y + thick])], lit(c, v * 0.46));
    if (straw && mat !== 'turf') for (let i = 0; i < w; i++) { const p = at(rand(), 1); this.line([p[0], p[1]], [p[0], p[1] + thick], rand() < 0.5 ? lit(c, v * 0.8) : 'rgba(18,10,4,.35)', 0.5); }
    // Where an end is hipped, the slope is cut back along the hip.
    const crest = cl || cr ? Array.from({ length: N + 1 }, (_, i) => at(cl + ((1 - cl - cr) * i) / N, 0)) : top;
    const shape = [...crest, ...(fr ? [at(1, fr)] : []), ...low.slice().reverse(), ...(fl ? [at(0, fl)] : [])];
    const gr = g.createLinearGradient(...at(0.5, 0), ...at(0.5, 1));
    gr.addColorStop(0, lit(c, v * 1.06));
    gr.addColorStop(0.5, lit(c, v * 0.98));
    gr.addColorStop(1, lit(c, v * 0.8));
    this.poly(shape, gr);
    g.save();
    this.poly(shape);
    g.clip();
    const cos = 1 / Math.max(6, run);
    if (straw) {
      for (let i = 0, n = (w * run) / 180; i < n; i++) { const p = at(rand(), rand()); this.spot(p[0], p[1], 5 + rand() * 9, ['60,44,24', '222,204,158', '92,84,66'][Math.floor(rand() * 3)], 0.1 + rand() * 0.14); }
      const green = mat === 'turf';
      if (green) this.combed(add => { for (let i = 0, n = (w * run) / 1.9; i < n; i++) { const u = rand(); const t = rand(); const z = rand(); add(at(u, t), at(u + ((rand() - 0.5) * 1.6) / w, t - (1.4 + rand()) * cos), z < 0.4 ? 'rgba(168,182,104,.24)' : z < 0.7 ? 'rgba(34,44,18,.28)' : z < 0.92 ? 'rgba(92,110,52,.4)' : 'rgba(204,196,132,.4)', z < 0.5 ? 0.45 : 0.65); } });
      else {
        // Straw, stalk by stalk, all combed down the fall of the roof: short and pale over long and dark.
        this.combed(add => {
          for (let i = 0, n = (w * run) / 0.85; i < n; i++) {
            const [u, t, z] = [rand(), rand() * 1.02 - 0.02, rand()];
            const len = (2 + rand() * 4.6) * cos;
            const c1 = z < 0.2 ? 'rgba(238,220,172,.24)' : z < 0.42 ? 'rgba(226,204,150,.16)' : z < 0.62 ? 'rgba(44,30,16,.24)' : z < 0.84 ? 'rgba(58,40,20,.15)' : z < 0.94 ? 'rgba(120,88,44,.34)' : 'rgba(28,18,8,.25)';
            add(at(u, t), at(u + ((rand() - 0.5) * 0.8) / w, Math.min(1.01, t + len)), c1, z < 0.5 ? 0.32 : 0.42);
          }
        });
        // Each course laps the one below. It shows only as a broken line of shade, and never level.
        this.combed(add => { for (let k = 1, n = Math.round(run / 5.6); k < n; k++) for (let i = 0; i < w / 1.6; i++) if (rand() < 0.72) { const u = rand(); const y = k / n + Math.sin(u * 9 + k * 2.3) * 0.012 + (rand() - 0.5) * 0.03; add(at(u, y), at(u + (0.8 + rand() * 1.6) / w, y + (rand() - 0.5) * 0.012), rand() < 0.7 ? 'rgba(40,26,12,.24)' : 'rgba(244,226,178,.2)', 0.6); } });
      }
      // Mended places in newer straw, and moss on the old.
      for (let i = 0, n = mat === 'old' ? 6 : 2 + Math.floor(rand() * 2); i < n; i++) {
        const p = at(rand(), 0.2 + rand() * 0.8);
        if (!green && i === 0 && rand() < 0.7) {
          const [u, t, e, f] = [rand() * 0.7, 0.22 + rand() * 0.3, 0.1 + rand() * 0.12, 0.26 + rand() * 0.14];
          this.poly([at(u, t), at(u + e, t + 0.02), at(u + e * 1.06, t + f), at(u - 0.01, t + f - 0.03)], 'rgba(214,184,116,.3)');
          this.line(at(u, t + f - 0.02), at(u + e * 1.06, t + f), 'rgba(40,26,12,.4)', 0.6);
          for (const y of [t + 0.05, t + f - 0.07]) this.line(at(u + 0.005, y), at(u + e, y + 0.01), 'rgba(84,58,30,.6)', 0.45);
        } else for (let k = 0; k < 14; k++) this.disc(p[0] + (rand() + rand() - 1) * 5, p[1] + (rand() + rand() - 1) * 3, 0.3 + rand() * 0.8, `rgba(${rand() < 0.5 ? '118,120,70' : '78,84,46'},${0.2 + rand() * 0.24})`);
      }
      if (!green) {
        // The ridge is a block of its own, cut to points below, and pinned with hazel: two rods and crossed spars between.
        const e = 4.8 * cos;
        const M = Math.max(4, Math.round(w / 3));
        // Every thatcher finishes his own way: in points, in scallops, or plain.
        const way = Math.floor(rand() * 3);
        const edge = Array.from({ length: M * 2 + 1 }, (_, i) => at(i / (M * 2), e * (way === 0 ? (i % 2 ? 1.34 : 0.98) : way === 1 ? 1.04 + 0.16 * Math.sin(i * 1.05) : 1.02 + rand() * 0.1)));
        this.poly([...edge.map(([x, y]): P2 => [x + 0.2, y + 0.9]), at(1, 0), at(0, 0)], 'rgba(34,20,8,.3)');
        this.poly([...top, ...edge.slice().reverse()], lit(mat === 'old' ? mix(c, '#a39372', 0.5) : mix(c, '#d0b276', 0.55), v * 0.96));
        this.combed(add => {
          for (let i = 0; i < w * 1.6; i++) { const u = rand(); add(at(u, rand() * e * 0.4), at(u + (rand() - 0.5) * 0.006, e * (0.6 + rand() * 0.5)), rand() < 0.5 ? 'rgba(60,40,18,.28)' : 'rgba(246,228,180,.26)', 0.35); }
          if (way < 2) for (let i = 0; i < M; i += way + 1) { const [p, q] = [i / M, (i + 1) / M]; add(at(p, e * 0.34), at(q, e * 0.86), 'rgba(74,48,24,.62)', 0.42); add(at(q, e * 0.34), at(p, e * 0.86), 'rgba(74,48,24,.62)', 0.42); }
          for (const y of [0.32, 0.88]) for (let i = 0; i < M; i++) { add(at(i / M, e * y), at((i + 1) / M, e * y), 'rgba(70,46,22,.75)', 0.55); add([at(i / M, e * y)[0], at(i / M, e * y)[1] - 0.3], [at((i + 1) / M, e * y)[0], at((i + 1) / M, e * y)[1] - 0.3], 'rgba(222,192,138,.4)', 0.25); }
          // And one rod along the eaves, against the wind.
          for (let i = 0; i < N; i++) add(at(i / N, 0.89), at((i + 1) / N, 0.89), 'rgba(70,46,22,.3)', 0.4);
        });
        // Birds pull it about.
        for (let i = 0; i < w / 26; i++) { const p = at(rand(), 0.1 + rand() * 0.8); this.disc(p[0], p[1], 0.5, 'rgba(26,16,8,.5)'); for (let k = 0; k < 3; k++) this.line(p, [p[0] + (rand() - 0.5) * 2, p[1] + 0.6 + rand() * 1.4], 'rgba(226,202,146,.5)', 0.3); }
      }
    } else {
      const rows = Math.max(4, Math.round(run / 2.7));
      const n = w / (mat === 'slate' ? 3.2 : 2.5);
      const tints = mat === 'slate' ? ['#5f6d6b', '#7c8488', '#6b7480', '#5a636b', '#76776f'] : ['#8b7c68', '#6a533c', '#7d6a54', '#5f4b38'];
      let t = 0;
      for (let j = 0; j < rows; j++) {
        const e = Math.pow((j + 1) / rows, 0.92);
        for (let u = -rand() / n; u < 1;) {
          const f = u + (0.72 + rand() * 0.6) / n;
          const slip = rand() < 0.014 ? 0.03 : 0;
          const col = lit(mix(c, tints[Math.floor(rand() * tints.length)], 0.25 + rand() * 0.6), v * (0.86 + rand() * 0.26) * (1.04 - 0.16 * t));
          const drop = (e - t) * (0.98 + rand() * 0.1) + slip;
          this.poly([at(u, t), at(f - 0.28 / w, t), at(f - 0.28 / w, t + drop), at(u, t + drop)], col);
          this.line(at(u, t + drop), at(f, t + drop), 'rgba(12,14,18,.4)', 0.55);
          // One that has slid shows the dark it left; one gone altogether shows the lath.
          if (slip) this.poly([at(u, t), at(f - 0.28 / w, t), at(f - 0.28 / w, t + slip * 1.1), at(u, t + slip * 1.1)], 'rgba(10,10,12,.7)');
          else if (rand() < 0.0016 && j > 1 && j < rows - 2) { this.poly([at(u, t), at(f - 0.28 / w, t), at(f - 0.28 / w, e), at(u, e)], '#17130f'); this.line(at(u, (t + e) / 2), at(f - 0.3 / w, (t + e) / 2), '#7a6248', 0.5); }
          else if (rand() < 0.3) this.line(at(u + 0.2 / n, t + drop * 0.35), at(u + 0.8 / n, t + drop * (0.3 + rand() * 0.2)), 'rgba(20,24,28,.16)', 0.35);
          if (rand() < 0.12) this.line(at(u + 0.1 / n, t + drop - 0.012), at(f, t + drop - 0.012), 'rgba(236,240,232,.28)', 0.45);
          u = f;
        }
        t = e;
      }
      // Lichen in rings of grey and mustard; moss in cushions that the rain rolls down to the eaves.
      for (let i = 0; i < w / 6; i++) { const p = at(rand(), rand()); const c1 = rand() < 0.65 ? '176,178,152' : '172,146,74'; for (let k = 0; k < 6; k++) this.disc(p[0] + (rand() - 0.5) * 2.4, p[1] + (rand() - 0.5) * 1.8, 0.2 + rand() * 0.45, `rgba(${c1},.36)`); }
      for (let i = 0; i < w / 4; i++) { const t = 1 - rand() * rand() * 0.9; const p = at(rand(), t); this.disc(p[0] + 0.15, p[1] + 0.25, 0.65, 'rgba(14,16,10,.24)'); for (let k = 0; k < 3; k++) this.disc(p[0] + (rand() - 0.5) * 1.4, p[1] + (rand() - 0.5) * 0.7, 0.25 + rand() * 0.4, rand() < 0.5 ? 'rgba(98,108,62,.6)' : 'rgba(80,90,52,.6)'); }
    }
    if (this.season === 3) {
      // Snow lies thick toward the ridge, and has slid and dripped at the eaves.
      const edge = Array.from({ length: N * 2 + 1 }, (_, i) => at(i / (N * 2), 0.9 + rand() * 0.05 + Math.sin(i * 0.9 + run) * 0.025));
      const s = g.createLinearGradient(...at(0.5, 0), ...at(0.5, 1));
      s.addColorStop(0, lit(SNOW, Math.min(1.1, v * 1.08)));
      s.addColorStop(1, lit('#cfdbe4', Math.min(1.05, v)));
      this.poly([at(0, -0.02), at(1, -0.02), ...edge.slice().reverse()], s);
      for (let i = 0; i < edge.length - 1; i++) this.line([edge[i][0], edge[i][1] + 0.5], [edge[i + 1][0], edge[i + 1][1] + 0.5], 'rgba(70,86,104,.5)', 0.8);
      // The courses under it still tell, and the wind has thinned it in places.
      for (let i = 0; i < (w * run) / 90; i++) { const p = at(rand(), rand() * 0.85); this.spot(p[0], p[1], 4 + rand() * 7, rand() < 0.6 ? '120,142,164' : '255,255,255', 0.16); }
      for (let k = 1, m = Math.round(run / 4); k < m; k++) for (let i = 0; i < N; i++) if (rand() < 0.75) this.line(at(i / N, k / m + (rand() - 0.5) * 0.02), at((i + 1) / N, k / m + (rand() - 0.5) * 0.02), `rgba(96,116,138,${0.08 + rand() * 0.16})`, 0.8);
      for (let i = 0; i < w / 5; i++) { const u = rand(); const t = rand() < 0.5 ? 0.02 + rand() * 0.1 : 0.7 + rand() * 0.2; for (let k = 0; k < 5; k++) { const a = at(u + (rand() - 0.5) * (5 / w), t + rand() * 0.05); this.line(a, [a[0] + 1 + rand() * 1.6, a[1] + 0.5], lit(c, v * (0.7 + rand() * 0.4)), 0.6); } }
    }
    g.restore();
    // Where the snow has melted by day it hangs by night.
    if (this.season === 3 && w > 8) for (let i = 0; i < w / 2.2; i++) { const p = at(rand(), 1.01); const e = 0.8 + rand() * rand() * 4; this.line([p[0], p[1] + thick - 0.4], [p[0], p[1] + thick + e], 'rgba(206,224,234,.62)', 0.5); this.line([p[0] - 0.12, p[1] + thick], [p[0] - 0.12, p[1] + thick + e * 0.6], 'rgba(255,255,255,.7)', 0.25); }
  }

  /** A chimney on a ridge. (x, y) is the middle of its mouth. */
  private stack(x: number, y: number, tall: number, round: boolean): void {
    const { g, rand } = this;
    const h = tall + 3;
    const w = round ? 4.6 : 5;
    this.poly([[x + 2, y + h - 3], [x + 4 + tall * 0.7, y + h + 1.5 + tall * 0.2], [x + 6 + tall * 0.7, y + h + 4 + tall * 0.2], [x + 3, y + h + 3]], 'rgba(10,8,10,.3)');
    const gr = g.createLinearGradient(x - w, 0, x + w, 0);
    const c = WALL.stone;
    gr.addColorStop(0, lit(c, 1.1)); gr.addColorStop(round ? 0.4 : 0.52, lit(c, 0.98)); gr.addColorStop(round ? 0.7 : 0.56, lit(c, 0.66)); gr.addColorStop(1, lit(c, 0.5));
    if (round) { g.fillStyle = gr; g.fillRect(x - w - 1.3, y + h - 3, w * 2 + 2.6, 4.4); }
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(x - w + 0.7, y); g.lineTo(x + w - 0.7, y); g.lineTo(x + w, y + h); g.quadraticCurveTo(x, y + h + 2.4, x - w, y + h); g.closePath(); g.fill();
    for (let j = 1; j < h; j += 1.8) for (let i = -w + 0.4; i < w - 1;) { const s = 1.4 + rand() * 2; g.fillStyle = rand() < 0.5 ? `rgba(250,240,216,${rand() * 0.2})` : `rgba(12,10,12,${rand() * 0.34})`; g.fillRect(x + i, y + j + rand() * 0.4, Math.min(s, w - i), 1.3); i += s + 0.3; }
    const soot = g.createLinearGradient(0, y, 0, y + h * 0.6); soot.addColorStop(0, 'rgba(14,10,8,.5)'); soot.addColorStop(1, 'rgba(14,10,8,0)'); g.fillStyle = soot; g.fillRect(x - w + 0.6, y, w * 2 - 1.2, h * 0.6);
    const cap = this.season === 3 ? SNOW : '#aaa18e';
    if (round) { g.fillStyle = lit(cap, 0.75); g.beginPath(); g.ellipse(x, y + 0.7, w + 0.6, 2.3, 0, 0, 7); g.fill(); g.fillStyle = lit(cap, 1.04); g.beginPath(); g.ellipse(x, y - 0.2, w + 0.5, 2.1, 0, 0, 7); g.fill(); g.fillStyle = '#15100d'; g.beginPath(); g.ellipse(x, y - 0.1, w - 1.8, 1.2, 0, 0, 7); g.fill(); }
    else { this.poly([[x - w - 0.5, y - 0.4], [x + 0.4, y - 2.2], [x + w + 0.5, y - 0.6], [x + 0.2, y + 1.6]], lit(cap, 1.04)); this.poly([[x - w - 0.5, y - 0.4], [x + 0.2, y + 1.6], [x + 0.2, y + 2.8], [x - w - 0.5, y + 1]], lit(cap, 0.92)); this.poly([[x + w + 0.5, y - 0.6], [x + 0.2, y + 1.6], [x + 0.2, y + 2.8], [x + w + 0.5, y + 0.8]], lit(cap, 0.6)); this.poly([[x - 2.6, y - 0.4], [x + 0.3, y - 1.4], [x + 2.8, y - 0.5], [x + 0.1, y + 0.7]], '#15100d'); }
  }

  /** The corners of a house, for whoever has to stand something against it: along the ridge, across it, and up. */
  static frame(x: number, y: number, a: number): (u: number, v: number, z: number) => P3 {
    const c = Math.cos(a);
    const n = Math.sin(a);
    return (u, v, z) => [x + u * c - v * n, y + u * n + v * c, z];
  }

  /** A house, worked out in the round and only then laid on the picture. Returns where each chimney's mouth shows. */
  house(x: number, y: number, o: HouseShape): P2[] {
    const { l, d, h = 19, a = 0, wall = 'daub', roof = 'thatch', door = 0.42, win = [0.18, 0.72] } = o;
    const r = o.r ?? d * 0.62;
    const b = o.base ?? 0;
    const c = Math.cos(a);
    const n = Math.sin(a);
    const R = Stage.frame(x, y, a);
    const l2 = l / 2;
    const d2 = d / 2;
    const ov = 2.6;
    const zE = h - ((ov * r) / d2) * 0.8 + b;
    const zR = h + r + b;
    const straw = roof === 'thatch' || roof === 'old' || roof === 'turf';
    const sag = o.sag ?? Math.min(3.2, l * (straw ? 0.045 : 0.014));
    // A hipped end leans in from the eaves, or from part way up the gable.
    const [hl, hr] = o.hip ?? [0, 0];
    const deep = Math.min(d * 0.46, l * 0.3);
    const [inL, inR] = [hl * deep, hr * deep];
    const look: Look = o.tint ? { ...o.look, tint: o.tint } : o.look ?? {};
    const straws = roof === 'turf' ? ROOF.turf : o.roofTint ?? ROOF[roof];
    this.cast([R(-l2, -d2, b), R(l2, -d2, b), R(l2, d2, b), R(-l2, d2, b), R(-l2 - ov, -d2 - ov, zE), R(l2 + ov, -d2 - ov, zE), R(l2 + ov, d2 + ov, zE), R(-l2 - ov, d2 + ov, zE), R(-l2 - ov + inL, 0, zR), R(l2 + ov - inR, 0, zR)]);
    const bow = (u: number) => 4 * u * (1 - u) * (1 + (o.crook ?? 0) * (u - 0.5) * 2.4) + (o.crook ? Math.sin(u * 12.6 + l) * 0.14 * Math.abs(o.crook) * 4 * u * (1 - u) : 0);
    const dip = (u: number) => sag * bow(u + 0.5);
    const mouths = (o.chim ?? []).map(([u, tall]): P2 => { const f = up(R(u * l, 0, zR)); return [f[0], f[1] - tall + dip(u) * 0.6]; });
    this.at(y + Math.abs(n) * l2 * 0.5 + Math.abs(c) * d2 * 0.6 + (o.sort ?? 0), () => {
      const g = this.g;
      // The ground is darker right under a wall.
      if (!b) this.foot([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2, 0), R(-l2, d2, 0)].map(up));
      const sides: [P2, P2, number, number, number, boolean][] = [[[l2, d2], [-l2, d2], -n, c, l, false], [[-l2, -d2], [l2, -d2], n, -c, l, false], [[l2, -d2], [l2, d2], c, n, d, true], [[-l2, d2], [-l2, -d2], -c, -n, d, true]];
      for (const [p, q, nx, ny, w, gable] of sides) {
        if (ny <= 0.02) continue;
        const f = gable ? (p[0] > 0 ? hr : hl) : 0;
        const high = gable ? h + r * (1 - f) : h;
        const A = up(R(...p, high + b));
        const B = up(R(...q, high + b));
        const v = sun(nx, ny, 0);
        const wide = Math.abs(A[0] - B[0]) > 12;
        const fA = up(R(...p, b));
        const fB = up(R(...q, b));
        if (!gable) { this.face([B, A, fA, fB], wall, v, w, high, wide ? { door, win, glow: o.glow, arch: o.arch, look } : { look }); continue; }
        if (f > 0.97) { this.face([B, A, fA, fB], wall, v, w, h, wide ? { door: o.gdoor, win: o.gwin ?? [0.4], glow: o.glow, arch: o.arch, look } : { look }); continue; }
        const eA = up(R(...p, h + b));
        const eB = up(R(...q, h + b));
        const top = f ? [up(R(p[0], q[1] * f, high + b)), up(R(p[0], p[1] * f, high + b))] : [up(R(p[0], 0, high + b))];
        this.face([B, A, fA, fB], wall, v, w, high, { clip: [eB, ...top, eA, fA, fB], eaves: h, look, ...(wide ? { door: o.gdoor, win: o.gwin ?? [0.4], glow: o.glow, arch: o.arch } : {}) });
        for (const [s, k] of [[3.4, 0.18], [1.8, 0.26]]) { g.strokeStyle = `rgba(12,9,12,${k})`; g.lineWidth = s * 2; g.save(); this.poly([eB, ...top, eA, fA, fB]); g.clip(); g.beginPath(); g.moveTo(...eB); top.forEach(m => g.lineTo(...m)); g.lineTo(...eA); g.stroke(); g.restore(); }
      }
      const e = d2 + ov;
      const slopes = ([[-1, n, -c], [1, -n, c]] as const)
        .map(([k, nx, ny]) => ({ nx, ny, q: [up(R(-l2 - ov, 0, zR)), up(R(l2 + ov, 0, zR)), up(R(l2 + ov, k * e, zE)), up(R(-l2 - ov, k * e, zE))] as Quad }))
        .sort((p, q) => p.ny - q.ny);
      const long = l + ov * 2;
      const zAt = (t: number) => zR + (zE - zR) * t;
      const lay = slopes.map(({ nx, ny, q }) => ({ ny, draw: () => { if (ny * r * K + d2 >= 0) this.slope(q, roof, sun(nx * r, ny * r, d2), Math.hypot(e, r), l, sag, { cut: [inL / long, hl, inR / long, hr], tint: o.roofTint, dip: bow }); } }));
      for (const [k, f, deep] of [[-1, hl, inL], [1, hr, inR]] as const) if (f) {
        const H = zR - zAt(f);
        const top = up(R(k * (l2 + ov - deep), 0, zR));
        top[1] += sag * bow(k < 0 ? inL / long : 1 - inR / long);
        const E = [up(R(k * (l2 + ov), k * e * f, zAt(f))), up(R(k * (l2 + ov), -k * e * f, zAt(f)))];
        if (k * n * H * K + deep > 0) lay.push({ ny: k * n + 0.01, draw: () => { this.slope([top, top, E[1], E[0]], roof, sun(k * c * H, k * n * H, deep), Math.hypot(deep, H), d * f, 0, { tint: o.roofTint }); for (const m of E) this.line(top, m, lit(straws, k < 0 ? 1.08 : 0.8), straw ? 1.3 : 0.9); } });
      }
      lay.sort((p, q) => p.ny - q.ny).forEach(q => q.draw());
      const snow = this.season === 3;
      const cap = snow ? SNOW : straws;
      // The end of the roof has a thickness, seen where the gable faces us.
      for (const k of [-1, 1]) if (k * n > 0.02) {
        const i = k < 0 ? [0, 3] : [1, 2];
        const f = k < 0 ? hl : hr;
        if (f > 0.97) continue;
        for (const { q, nx, ny } of slopes) {
          if (ny * r * K + d2 < 0) continue;
          const s = sun(nx * r, ny * r, d2);
          const m = straw ? 2.6 : 1.3;
          const [P, Q] = [within([q[i[0]], q[i[0]], q[i[1]], q[i[1]]], 0, f), q[i[1]]];
          this.poly([P, Q, [Q[0], Q[1] + m], [P[0], P[1] + m]], lit(straws, s * 0.55));
          if (straw) for (let t = 0; t < 1; t += 0.05) { const j = within([P, P, Q, Q], 0, t); this.line(j, [j[0] + 0.2, j[1] + m], this.rand() < 0.5 ? 'rgba(20,12,6,.4)' : lit(straws, s * 0.85), 0.4); }
          else this.line([P[0], P[1] + m + 0.5], [Q[0], Q[1] + m + 0.5], lit(OAK, s * 0.8), 1);
          this.line(P, Q, lit(cap, s * (straw ? 0.96 : 0.8)), straw ? 1.1 : 0.7);
        }
      }
      const [A, B] = slopes[0].q;
      const ridge = (dy: number, col: string, w: number) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let i = 0; i <= 14; i++) { const u = (inL + ((long - inL - inR) * i) / 14) / long; const p: P2 = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u + sag * bow(u) + dy]; if (i) g.lineTo(...p); else g.moveTo(...p); } g.stroke(); };
      if (straw) { ridge(1.1, lit(cap, snow ? 0.86 : 0.7), 2.6); ridge(0, lit(cap, 1.04), 1.8); }
      else { ridge(0.7, lit(cap, 0.55), 2.4); ridge(-0.1, lit(snow ? cap : mix(cap, '#a5a294', 0.45), 1.02), 1.7); for (let u = 0.04 + inL / long; u < 1 - inR / long; u += 5 / l) { const p: P2 = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u + sag * bow(u)]; this.line([p[0], p[1] - 0.8], [p[0], p[1] + 1], 'rgba(16,16,18,.5)', 0.5); } }
      const near = slopes[1];
      const on = (u: number, t: number): P2 => { const p = within(near.q, u, t); return [p[0], p[1] + sag * bow(u) * (1 - 0.7 * t)]; };
      for (const u of o.dormer ?? []) this.dormer(on, u, roof, straws, sun(near.nx * r, near.ny * r, d2), long, !!o.glow);
      // Smoke blackens the roof about its way out.
      (o.chim ?? []).forEach(([u], i) => { const p = on(u + 0.5, 0.12); this.spot(p[0] + 1.5, p[1] + 1, 7, '20,14,10', 0.34); this.stack(...mouths[i], o.chim![i][1], !!o.round); });
    });
    return mouths;
  }

  /** A little window looking out from under the thatch, which is swept up over it like a brow. */
  private dormer(on: (u: number, t: number) => P2, u: number, roof: RoofKind, c: string, v: number, long: number, home: boolean): void {
    const { g } = this;
    const [x, y] = on(u, 0.66);
    const [w, h] = [4.4, 5];
    const straw = roof !== 'slate' && roof !== 'shingle';
    const s = Math.min(1.16, v * 1.12);
    this.spot(x + 3.4, y - 1, 7, '16,10,6', 0.4);
    // Cheeks and head, then the hood over them.
    this.poly([[x - w / 2 - 0.9, y + 1], [x - w / 2 - 0.9, y - h], [x + w / 2 + 0.9, y - h], [x + w / 2 + 0.9, y + 1]], lit(OAK, 0.8));
    const fire = home ? (this.season === 3 ? 1 : this.season === 2 ? 0.17 : 0) : 0;
    const q = g.createLinearGradient(x - w / 2, y - h, x + w / 2, y);
    q.addColorStop(0, mix('#4f5e63', '#ffc878', fire)); q.addColorStop(0.5, mix('#1c2428', '#e0913f', fire)); q.addColorStop(1, mix('#101518', '#a4581f', fire));
    g.fillStyle = q; g.fillRect(x - w / 2, y - h + 0.6, w, h);
    this.line([x, y - h], [x, y + 0.4], lit(OAK, 0.95), 0.6); this.line([x - w / 2, y - h * 0.45], [x + w / 2, y - h * 0.45], lit(OAK, 0.95), 0.5);
    this.line([x - w / 2 - 1.2, y + 1], [x + w / 2 + 1.2, y + 1], this.season === 3 ? SNOW : lit('#8a7254', 1), 0.9);
    const col = this.season === 3 ? SNOW : c;
    const back = on(u, Math.max(0.12, 0.66 - 10 / long));
    if (straw) {
      const hood = (dy: number) => { g.beginPath(); g.moveTo(x - w * 1.2, y - 0.6 + dy); g.bezierCurveTo(x - w * 0.8, y - h * 1.25 + dy, x - w * 0.4, y - h * 1.34 + dy, x, y - h * 1.34 + dy); g.bezierCurveTo(x + w * 0.4, y - h * 1.34 + dy, x + w * 0.8, y - h * 1.25 + dy, x + w * 1.2, y - 0.6 + dy); };
      hood(1.4); g.strokeStyle = lit(c, 0.42); g.lineWidth = 1.6; g.stroke();
      hood(0); g.quadraticCurveTo(x + w * 0.9, back[1] - 1, x + (back[0] - x) * 0.4, back[1] - 2.4); g.quadraticCurveTo(x - w, back[1] - 1, x - w * 1.2, y - 0.6); g.fillStyle = lit(col, s * 0.98); g.fill();
      if (this.season !== 3) this.combed(add => { for (let i = 0; i < 46; i++) { const k = (i / 45) * 2 - 1; const a: P2 = [x + k * w * 1.05, y - h * 1.34 + k * k * h * 1.1]; const b: P2 = [x + k * w * 0.7, a[1] - (1.6 + this.rand() * 4) * (1 - k * k * 0.6)]; add(a, b, this.rand() < 0.5 ? 'rgba(50,34,16,.34)' : 'rgba(246,228,180,.3)', 0.4); } });
      hood(0); g.strokeStyle = lit(col, s * 1.08); g.lineWidth = 0.7; g.stroke();
    } else {
      const p: P2 = [x + (back[0] - x) * 0.6, back[1] - 3];
      this.poly([[x - w * 0.95, y - h * 0.86], [x, y - h * 1.7], p, [p[0] - w * 0.6, p[1] + 3]], lit(col, 1.04));
      this.poly([[x + w * 0.95, y - h * 0.86], [x, y - h * 1.7], p, [p[0] + w * 0.6, p[1] + 3]], lit(col, 0.66));
      this.poly([[x - w * 0.6, y - h * 0.96], [x, y - h * 1.56], [x + w * 0.6, y - h * 0.96]], lit('#75604a', 0.8));
      for (const k of [-1, 1]) this.line([x, y - h * 1.7], [x + k * w * 0.98, y - h * 0.84], lit(OAK, k < 0 ? 1.1 : 0.7), 0.7);
    }
  }

  /**
   * A lean-to: one slope of roof against something taller. Its high side is at the back (v below nought in its own
   * frame); `h` is the wall at the front and `r` how much higher the back is.
   */
  lean(x: number, y: number, o: HouseShape): void {
    const { l, d, h = 9, r = 7, a = 0, wall = 'board', roof = 'old' } = o;
    const R = Stage.frame(x, y, a);
    const [c, n] = [Math.cos(a), Math.sin(a)];
    const [l2, d2] = [l / 2, d / 2];
    const look: Look = o.tint ? { ...o.look, tint: o.tint } : o.look ?? {};
    this.cast([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2 + 2, 0), R(-l2, d2 + 2, 0), R(-l2 - 1, -d2, h + r), R(l2 + 1, -d2, h + r), R(l2 + 1, d2 + 2, h), R(-l2 - 1, d2 + 2, h)]);
    this.at(y + Math.abs(n) * l2 * 0.5 + Math.abs(c) * d2 * 0.6 + (o.sort ?? 0), () => {
      this.foot([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2, 0), R(-l2, d2, 0)].map(up));
      for (const k of [-1, 1]) if (k * n > 0.02) {
        const [P, Q]: P2[] = k > 0 ? [[l2, d2], [l2, -d2]] : [[-l2, -d2], [-l2, d2]];
        const foot = [up(R(...P, 0)), up(R(...Q, 0))];
        const top = [up(R(...P, h + r)), up(R(...Q, h + r))];
        this.face([top[0], top[1], foot[1], foot[0]], wall, sun(k * c, k * n, 0), d, h + r, { clip: [up(R(...P, P[1] > 0 ? h : h + r)), up(R(...Q, Q[1] > 0 ? h : h + r)), foot[1], foot[0]], eaves: h, look });
      }
      if (c > 0.02) this.face([up(R(-l2, d2, h)), up(R(l2, d2, h)), up(R(l2, d2, 0)), up(R(-l2, d2, 0))], wall, sun(-n, c, 0), l, h, { door: o.door, win: o.win, glow: o.glow, look });
      if (c * r * K + d > 0) {
        const q: Quad = [up(R(-l2 - 1.6, -d2, h + r)), up(R(l2 + 1.6, -d2, h + r)), up(R(l2 + 1.6, d2 + 2, h - (2 * r) / d)), up(R(-l2 - 1.6, d2 + 2, h - (2 * r) / d))];
        const v = sun(-n * r, c * r, d);
        this.slope(q, roof, v, Math.hypot(d + 2, r), l, 0.8, { tint: o.roofTint });
        const s = this.g.createLinearGradient(...within(q, 0.5, 0), ...within(q, 0.5, 0.3)); s.addColorStop(0, 'rgba(12,8,8,.36)'); s.addColorStop(1, 'rgba(12,8,8,0)');
        this.poly([q[0], q[1], within(q, 1, 0.3), within(q, 0, 0.3)], s);
      }
    });
  }

  /** A box: a chest, a post, a tower. (x, y) is the middle of its foot. */
  box(x: number, y: number, l: number, d: number, h: number, c: string, sort = 0, base = 0): void {
    this.cast([[x - l / 2, y - d / 2, base], [x + l / 2, y - d / 2, h + base], [x - l / 2, y + d / 2, h + base], [x + l / 2, y + d / 2, h + base], [x + l / 2, y - d / 2, base], [x - l / 2, y + d / 2, base], [x + l / 2, y + d / 2, base]]);
    this.at(y + d / 2 + sort, () => {
      const g = this.g;
      const t = y - (h + base) * K;
      if (!base) { g.fillStyle = 'rgba(12,9,6,.22)'; g.fillRect(x - l / 2 - 1, y + d / 2 - 1, l + 2.4, 2.2); }
      const gr = g.createLinearGradient(0, t + d / 2, 0, t + d / 2 + h * K);
      gr.addColorStop(0, lit(c, 0.74)); gr.addColorStop(1, lit(c, 0.52));
      g.fillStyle = gr; g.fillRect(x - l / 2, t + d / 2, l, h * K);
      const s = g.createLinearGradient(x - l / 2, 0, x + l / 2, 0);
      s.addColorStop(0, 'rgba(255,238,204,.17)'); s.addColorStop(0.5, 'rgba(255,238,204,0)'); s.addColorStop(1, 'rgba(6,5,8,.2)');
      g.fillStyle = s; g.fillRect(x - l / 2, t + d / 2, l, h * K);
      g.fillStyle = this.season === 3 && l > 5 ? SNOW : lit(c, 1.06); g.fillRect(x - l / 2, t - d / 2, l, d);
      g.fillStyle = 'rgba(255,244,216,.16)'; g.fillRect(x - l / 2, t + d / 2 - 0.4, l, 0.6);
    });
  }

  /** A block of walling turned by an angle, with a flat top: a tower, a buttress, a quay. */
  block(x: number, y: number, l: number, d: number, h: number, o: { a?: number; wall?: WallKind; base?: number; sort?: number; win?: number[]; door?: number | null; arch?: boolean; top?: string } = {}): void {
    const { a = 0, wall = 'stone', base = 0 } = o;
    const R = Stage.frame(x, y, a);
    const c = Math.cos(a);
    const n = Math.sin(a);
    const l2 = l / 2;
    const d2 = d / 2;
    this.cast([base, base + h].flatMap(z => [R(-l2, -d2, z), R(l2, -d2, z), R(l2, d2, z), R(-l2, d2, z)]));
    this.at(y + (Math.abs(n) * l2 + Math.abs(c) * d2) * 0.8 + (o.sort ?? 0), () => {
      if (!base) this.foot([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2, 0), R(-l2, d2, 0)].map(up));
      const sides: [P2, P2, number, number, number][] = [[[l2, d2], [-l2, d2], -n, c, l], [[l2, -d2], [l2, d2], c, n, d], [[-l2, d2], [-l2, -d2], -c, -n, d]];
      for (const [p, q, nx, ny, w] of sides) if (ny > 0.02) this.face([up(R(...q, h + base)), up(R(...p, h + base)), up(R(...p, base)), up(R(...q, base))], wall, sun(nx, ny, 0), w, h, w === l ? { win: o.win, door: o.door, arch: o.arch } : {});
      this.poly([R(-l2, -d2, h + base), R(l2, -d2, h + base), R(l2, d2, h + base), R(-l2, d2, h + base)].map(up), o.top ?? (this.season === 3 ? SNOW : lit(WALL[wall], 1.02)));
    });
  }

  /** A pole, a beam or a log between two points. `end` is the colour of its sawn end, shown where it faces us. */
  rod(a: P3, b: P3, r: number, c: string, sort = 0, end?: string): void {
    this.cast([[a[0] - r, a[1], a[2]], [a[0] + r, a[1], a[2]], [b[0] - r, b[1], b[2]], [b[0] + r, b[1], b[2]]]);
    this.at(Math.max(a[1], b[1]) + sort, () => this.pole(up(a), up(b), r, c, end));
  }
  pole(A: P2, B: P2, r: number, c: string, end?: string): void {
    const g = this.g;
    if (end) g.lineCap = 'butt';
    this.line(A, B, lit(c, 0.42), r * 2);
    const flat = Math.abs(B[0] - A[0]) > Math.abs(B[1] - A[1]);
    const o: P2 = flat ? [0, -r * 0.32] : [-r * 0.32, 0];
    this.line([A[0] + o[0], A[1] + o[1]], [B[0] + o[0], B[1] + o[1]], lit(c, 0.86), r * 1.3);
    this.line([A[0] + o[0] * 1.7, A[1] + o[1] * 1.7], [B[0] + o[0] * 1.7, B[1] + o[1] * 1.7], lit(c, 1.12), r * 0.5);
    if (end) {
      g.lineCap = 'round';
      const [p, q] = A[1] > B[1] ? [A, B] : [B, A];
      const k = Math.max(0.45, Math.min(1, 0.45 + Math.abs(p[1] - q[1]) / Math.hypot(p[0] - q[0], p[1] - q[1])));
      g.save(); g.translate(...p); g.rotate(Math.atan2(p[1] - q[1], p[0] - q[0]));
      for (const [s, f] of [[1, lit(end, 0.72)], [0.84, end], [0.4, lit(end, 0.8)]] as [number, string][]) { g.fillStyle = f; g.beginPath(); g.ellipse(0, 0, r * s * k, r * s, 0, 0, 7); g.fill(); }
      g.restore();
    }
  }
}
