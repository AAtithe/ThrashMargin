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
  /** Firelight in the windows. */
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
    for (let w = 10.5; w > 0; w -= 1.5) { g.strokeStyle = 'rgba(14,11,8,.085)'; g.lineWidth = w; g.stroke(); }
    g.fillStyle = 'rgba(14,11,8,.3)';
    g.fill();
  }

  /**
   * One face of a wall, as it shows: top left, top right, foot right, foot left. `h` is its height in the round. A gable
   * is a taller face cut to its shape by `clip`, with its eaves at `eaves`.
   */
  face(q: Quad, mat: WallKind, v: number, w: number, h: number, o: { door?: number | null; win?: number[]; glow?: boolean; arch?: boolean; clip?: P2[]; eaves?: number } = {}): void {
    const { g, rand } = this;
    const c = WALL[mat];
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
        this.poly([at(u, 0), at(Math.min(1, f), 0), at(Math.min(1, f), 1), at(u, 1)], lit(mix(c, rand() < 0.4 ? '#8a8172' : '#5e4732', rand() * 0.6), v * (0.86 + rand() * 0.24)));
        this.line(at(Math.min(1, f), 0), at(Math.min(1, f), 1), `rgba(18,11,6,${0.3 + rand() * 0.3})`, 0.5);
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
      if (mat === 'lime') for (let i = 0; i < (w * h) / 26; i++) { const u = rand(); const t = rand(); this.line(at(u, t), at(u + 2.6 / w, t), rand() < 0.5 ? 'rgba(80,70,54,.12)' : 'rgba(255,252,240,.18)', 0.8); }
      else {
        const oak = (): string => lit(mix(OAK, '#6f6355', rand() * 0.5), v * (0.92 + rand() * 0.16));
        const beam = (a: P2, b: P2, k: number) => { this.line([a[0] + 0.5, a[1] + 0.4], [b[0] + 0.5, b[1] + 0.4], 'rgba(20,12,6,.3)', k); this.line(a, b, oak(), k); };
        const n = Math.max(2, Math.round(w / 10));
        const top = z(wall);
        for (let i = 0; i <= n; i++) { const u = i === 0 ? 0.6 / w : i === n ? 1 - 0.6 / w : (i + (rand() - 0.5) * 0.24) / n; beam(at(u, o.clip ? 0 : top), at(u + (rand() - 0.5) * (0.8 / w), 1), i % n ? 1.2 : 1.9); }
        beam(at(0, top + 0.03), at(1, top + 0.03), 1.8);
        beam(at(0, z(wall * 0.5)), at(1, z(wall * 0.48)), 1.1);
        for (const [p, k] of [[0, 1], [1, -1]]) { const a = at(p, z(wall * 0.42)); const b = at(p + (k * 7.5) / w, top + 0.05); const m = at(p + (k * 2.2) / w, z(wall * 0.8)); g.strokeStyle = oak(); g.lineWidth = 1.2; g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...m, ...b); g.stroke(); }
        if (o.clip) beam(at(0.26, z(wall + (h - wall) * 0.46)), at(0.74, z(wall + (h - wall) * 0.46)), 1.1);
      }
    }
    if (!rough && mat !== 'lime') { const t = z(Math.min(4.2, wall * 0.22)); this.poly([at(0, t), at(1, t), q[2], q[3]], lit(WALL.stone, v * 0.5)); this.rubble(at, WALL.stone, v * 0.92, w, h, t, 1); }
    // Mud splashed up by the rain, and moss where it stays wet.
    const foot = g.createLinearGradient(...at(0, z(5)), ...at(0, 1));
    foot.addColorStop(0, 'rgba(54,46,26,0)');
    foot.addColorStop(1, 'rgba(48,42,24,.42)');
    this.poly([at(0, z(5)), at(1, z(5)), q[2], q[3]], foot);
    if (o.door != null) {
      const a = o.door;
      const d = 6.6 / w;
      const e = d * 0.13;
      const hi = Math.min(14.5, wall * 0.86);
      const t = z(hi);
      this.poly([at(a - e, t - 1.4 / h), at(a + d + e, t - 1.4 / h), at(a + d + e, 1), at(a - e, 1)], rough || mat === 'lime' ? lit('#a89f8c', v) : lit(OAK, v * 0.85));
      this.poly([at(a, t), at(a + d, t), at(a + d, 1), at(a, 1)], '#150d08');
      this.poly([at(a + d * 0.18, t + 0.05), at(a + d, t + 0.05), at(a + d, 1), at(a + d * 0.18, 1)], lit('#5d4632', v * 0.92));
      for (const k of [0.42, 0.68]) this.line(at(a + d * k, t + 0.06), at(a + d * k, 1), 'rgba(16,9,4,.5)', 0.5);
      this.line(at(a + d * 0.2, t + 0.16), at(a + d * 0.9, t + 0.16), 'rgba(16,12,10,.6)', 0.6);
    }
    const rows = o.arch ? [wall * 0.4] : wall > 25 ? [wall * 0.26, wall * 0.6] : [wall * 0.46];
    rows.forEach((mid, r) => {
      for (const a of o.win ?? []) {
        if (!r && rows.length > 1 && o.door != null && Math.abs(a - o.door - 3 / w) < 8 / w) continue;
        const d = (o.arch ? 4 : 4.8) / w;
        const s = o.arch ? Math.min(8, wall * 0.27) : 3.1;
        const t = z(mid + s);
        const b = z(mid - s);
        const e = d * 0.2;
        const pale = rough || mat === 'lime';
        this.poly([at(a - e, t - 0.9 / h), at(a + d + e, t - 0.9 / h), at(a + d + e, b + 0.9 / h), at(a - e, b + 0.9 / h)], pale ? lit('#ada491', v * 1.02) : lit(OAK, v * 0.8));
        const glass = o.glow ? '#e8a24c' : '#1f2a2e';
        const pane = g.createLinearGradient(...at(a, t), ...at(a + d, b));
        pane.addColorStop(0, o.glow ? '#ffcf83' : '#53646a');
        pane.addColorStop(0.45, glass);
        pane.addColorStop(1, o.glow ? '#b86a2a' : '#151b1d');
        if (o.arch) { g.beginPath(); g.moveTo(...at(a, b)); g.lineTo(...at(a, t + 3 / h)); g.quadraticCurveTo(...at(a, t + 1 / h), ...at(a + d / 2, t)); g.quadraticCurveTo(...at(a + d, t + 1 / h), ...at(a + d, t + 3 / h)); g.lineTo(...at(a + d, b)); g.fillStyle = pane; g.fill(); }
        else this.poly([at(a, t), at(a + d, t), at(a + d, b), at(a, b)], pane);
        this.line(at(a + d / 2, t), at(a + d / 2, b), pale ? lit('#ada491', v * 0.9) : lit(OAK, v * 0.7), 0.7);
        this.line(at(a - e, t), at(a + d + e, t), 'rgba(10,6,4,.45)', 0.7);
        if (!pale && !o.glow && rand() < 0.6) { const s2 = a + d + e; this.poly([at(s2, t), at(s2 + d * 0.62, t + 0.01), at(s2 + d * 0.62, b), at(s2, b)], lit('#6d5640', v * 0.95)); }
      }
    });
    // Shade thrown by the eaves.
    if (!o.clip) { const e = g.createLinearGradient(...at(0.5, 0), ...at(0.5, Math.min(1, 6.5 / h))); e.addColorStop(0, 'rgba(12,9,12,.66)'); e.addColorStop(1, 'rgba(12,9,12,0)'); this.poly([q[0], q[1], at(1, Math.min(1, 6.5 / h)), at(0, Math.min(1, 6.5 / h))], e); }
    g.restore();
  }

  /** One slope of a roof: ridge left, ridge right, eaves right, eaves left. */
  slope(q: Quad, mat: RoofKind, v: number, run: number, w: number, sag = 0): void {
    const { g, rand } = this;
    const straw = mat === 'thatch' || mat === 'old' || mat === 'turf';
    const c = ROOF[mat];
    // The side in the sun stands well clear of the ground about it, thatch most of all.
    v = v > 0.8 ? v * (straw ? 1.15 : 1.1) : v * 0.95;
    const at = (u: number, t: number): P2 => { const p = within(q, u, t); return [p[0], p[1] + sag * 4 * u * (1 - u) * (1 - 0.7 * t)]; };
    const N = Math.max(6, Math.round(w / 5));
    const rough = Array.from({ length: N + 1 }, () => (rand() - 0.5) * (straw ? 0.05 : 0.012));
    const top = Array.from({ length: N + 1 }, (_, i) => at(i / N, 0));
    const low = Array.from({ length: N + 1 }, (_, i) => at(i / N, 1 + rough[i]));
    const thick = straw ? 2.7 : 1.1;
    // The cut edge of the eaves, in its own shade.
    this.poly([...low, ...low.slice().reverse().map(([x, y]): P2 => [x, y + thick])], lit(c, v * 0.46));
    if (straw && mat !== 'turf') for (let i = 0; i < w; i++) { const p = at(rand(), 1); this.line([p[0], p[1]], [p[0], p[1] + thick], rand() < 0.5 ? lit(c, v * 0.8) : 'rgba(18,10,4,.35)', 0.5); }
    const shape = [...top, ...low.slice().reverse()];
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
      for (let i = 0, n = (w * run) / (green ? 2.4 : 1.5); i < n; i++) {
        const u = rand();
        const t = rand();
        const len = (green ? 1.6 : 2.4 + rand() * 4) * cos;
        const z = rand();
        this.line(at(u, t), at(u + (rand() - 0.5) * (green ? 1.6 : 0.7) / w, green ? t - len : t + len), z < 0.42 ? `rgba(${green ? '168,182,104' : '232,214,166'},${0.12 + rand() * 0.2})` : `rgba(${green ? '34,44,18' : '44,30,16'},${0.14 + rand() * 0.22})`, 0.4 + rand() * 0.35);
      }
      // Each course of straw overlaps the one below, never quite level.
      if (!green) for (let k = 1, n = Math.round(run / 7); k < n; k++) { let y = k / n; for (let i = 0; i < N; i++) { const y2 = k / n + (rand() - 0.5) * 0.05; this.line(at(i / N, y), at((i + 1) / N, y2), `rgba(40,26,12,${0.12 + rand() * 0.14})`, 1.1); y = y2; } }
      // Mended places in newer straw, and moss on the old.
      for (let i = 0, n = mat === 'old' ? 7 : 2 + Math.floor(rand() * 2); i < n; i++) {
        const p = at(rand(), 0.2 + rand() * 0.8);
        if (mat === 'thatch' && i === 0) { const u = rand() * 0.7; const t = 0.25 + rand() * 0.3; const e = 0.12 + rand() * 0.1; this.poly([at(u, t), at(u + e, t + 0.02), at(u + e * 1.1, t + 0.36), at(u - 0.01, t + 0.33)], 'rgba(206,176,108,.26)'); }
        else for (let k = 0; k < 9; k++) this.disc(p[0] + (rand() - 0.5) * 9, p[1] + (rand() - 0.5) * 5, 0.5 + rand() * 1.1, `rgba(${rand() < 0.5 ? '104,106,66' : '82,86,52'},${0.16 + rand() * 0.24})`);
      }
      if (!green) {
        // The ridge is a block of its own, pinned down with hazel.
        const e = 4.6 * cos;
        const edge = Array.from({ length: N + 1 }, (_, i) => at(i / N, e * (1 + (i % 2 ? 0.22 : -0.1))));
        this.poly([...top, ...edge.slice().reverse()], `rgba(${mat === 'old' ? '150,134,100' : '206,180,120'},.34)`);
        for (let i = 0; i < N; i++) { this.line(edge[i], edge[i + 1], 'rgba(40,24,10,.3)', 0.7); this.line(at(i / N, e * 0.3), at((i + 1) / N, e * 0.8), 'rgba(60,40,20,.35)', 0.5); }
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
          const slip = rand() < 0.03 ? 0.03 : 0;
          const col = lit(mix(c, tints[Math.floor(rand() * tints.length)], 0.25 + rand() * 0.6), v * (0.86 + rand() * 0.26) * (1.04 - 0.16 * t));
          const drop = (e - t) * (0.98 + rand() * 0.1) + slip;
          this.poly([at(u, t), at(f - 0.28 / w, t), at(f - 0.28 / w, t + drop), at(u, t + drop)], col);
          this.line(at(u, t + drop), at(f, t + drop), 'rgba(12,14,18,.4)', 0.55);
          if (rand() < 0.12) this.line(at(u + 0.1 / n, t + drop - 0.012), at(f, t + drop - 0.012), 'rgba(236,240,232,.28)', 0.45);
          u = f;
        }
        t = e;
      }
      for (let i = 0; i < w / 5; i++) { const p = at(rand(), rand()); this.disc(p[0], p[1], 0.5 + rand() * 0.9, rand() < 0.6 ? 'rgba(150,152,112,.4)' : 'rgba(78,88,50,.45)'); }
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
    this.cast([R(-l2, -d2, b), R(l2, -d2, b), R(l2, d2, b), R(-l2, d2, b), R(-l2 - ov, -d2 - ov, zE), R(l2 + ov, -d2 - ov, zE), R(l2 + ov, d2 + ov, zE), R(-l2 - ov, d2 + ov, zE), R(-l2 - ov, 0, zR), R(l2 + ov, 0, zR)]);
    const dip = (u: number) => sag * (1 - 4 * u * u);
    const mouths = (o.chim ?? []).map(([u, tall]): P2 => { const f = up(R(u * l, 0, zR)); return [f[0], f[1] - tall + dip(u) * 0.6]; });
    this.at(y + Math.abs(n) * l2 * 0.5 + Math.abs(c) * d2 * 0.6 + (o.sort ?? 0), () => {
      const g = this.g;
      // The ground is darker right under a wall.
      if (!b) this.foot([R(-l2, -d2, 0), R(l2, -d2, 0), R(l2, d2, 0), R(-l2, d2, 0)].map(up));
      const sides: [P2, P2, number, number, number, boolean][] = [[[l2, d2], [-l2, d2], -n, c, l, false], [[-l2, -d2], [l2, -d2], n, -c, l, false], [[l2, -d2], [l2, d2], c, n, d, true], [[-l2, d2], [-l2, -d2], -c, -n, d, true]];
      for (const [p, q, nx, ny, w, gable] of sides) {
        if (ny <= 0.02) continue;
        const high = gable ? h + r : h;
        const A = up(R(...p, high + b));
        const B = up(R(...q, high + b));
        const v = sun(nx, ny, 0);
        const wide = Math.abs(A[0] - B[0]) > 12;
        const fA = up(R(...p, b));
        const fB = up(R(...q, b));
        if (!gable) { this.face([B, A, fA, fB], wall, v, w, high, wide ? { door, win, glow: o.glow, arch: o.arch } : {}); continue; }
        const eA = up(R(...p, h + b));
        const eB = up(R(...q, h + b));
        const top = up(R(p[0], 0, high + b));
        this.face([B, A, fA, fB], wall, v, w, high, { clip: [eB, top, eA, fA, fB], eaves: h, ...(wide ? { door: o.gdoor, win: o.gwin ?? [0.4], glow: o.glow, arch: o.arch } : {}) });
        for (const [s, k] of [[3.4, 0.18], [1.8, 0.26]]) { g.strokeStyle = `rgba(12,9,12,${k})`; g.lineWidth = s * 2; g.save(); this.poly([eB, top, eA, fA, fB]); g.clip(); g.beginPath(); g.moveTo(...eB); g.lineTo(...top); g.lineTo(...eA); g.stroke(); g.restore(); }
      }
      const e = d2 + ov;
      const slopes = ([[-1, n, -c], [1, -n, c]] as const)
        .map(([k, nx, ny]) => ({ nx, ny, q: [up(R(-l2 - ov, 0, zR)), up(R(l2 + ov, 0, zR)), up(R(l2 + ov, k * e, zE)), up(R(-l2 - ov, k * e, zE))] as Quad }))
        .sort((p, q) => p.ny - q.ny);
      for (const { nx, ny, q } of slopes) if (ny * r * K + d2 >= 0) this.slope(q, roof, sun(nx * r, ny * r, d2), Math.hypot(e, r), l, sag);
      const snow = this.season === 3;
      const cap = snow ? SNOW : ROOF[roof];
      // The end of the roof has a thickness, seen where the gable faces us.
      for (const k of [-1, 1]) if (k * n > 0.02) {
        const i = k < 0 ? [0, 3] : [1, 2];
        for (const { q, nx, ny } of slopes) {
          if (ny * r * K + d2 < 0) continue;
          const s = sun(nx * r, ny * r, d2);
          const m = straw ? 2.6 : 1.3;
          this.poly([q[i[0]], q[i[1]], [q[i[1]][0], q[i[1]][1] + m], [q[i[0]][0], q[i[0]][1] + m]], lit(ROOF[roof], s * 0.55));
          this.line(q[i[0]], q[i[1]], lit(cap, s * (straw ? 0.96 : 0.8)), straw ? 1.1 : 0.7);
        }
      }
      const [A, B] = slopes[0].q;
      const ridge = (dy: number, col: string, w: number) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let i = 0; i <= 12; i++) { const u = i / 12; const p: P2 = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u + sag * 4 * u * (1 - u) + dy]; if (i) g.lineTo(...p); else g.moveTo(...p); } g.stroke(); };
      if (straw) { ridge(1.1, lit(cap, snow ? 0.86 : 0.7), 2.6); ridge(0, lit(cap, 1.04), 1.8); }
      else { ridge(0.7, lit(cap, 0.55), 2.4); ridge(-0.1, lit(snow ? cap : mix(cap, '#a5a294', 0.45), 1.02), 1.7); for (let u = 0.04; u < 1; u += 5 / l) { const p: P2 = [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u + sag * 4 * u * (1 - u)]; this.line([p[0], p[1] - 0.8], [p[0], p[1] + 1], 'rgba(16,16,18,.5)', 0.5); } }
      (o.chim ?? []).forEach(([, tall], i) => this.stack(...mouths[i], tall, !!o.round));
    });
    return mouths;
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
