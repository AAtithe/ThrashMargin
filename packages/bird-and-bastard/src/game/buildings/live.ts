/**
 * What moves at a building, drawn each frame over its cached picture. Everything here is worked out from the time and
 * the wind handed in, so with the time stood still it is a still picture, and a good one.
 */
import { K, OAK, SNOW, Stage, mix, shone as lit, type P2, type Season } from '../kit';
import { blaze } from '../fx';
import type { Live } from './pen';

export interface LiveState {
  /** Whether there is work in hand. */
  on: boolean;
  t: number;
  season: number;
  /** 0 still, 1 a stiff breeze. */
  wind: number;
  /** Whose it is: his banner is his own. */
  house?: number;
  /** Whether anybody lives there: an empty house has no washing out. */
  lived?: boolean;
  /** Trouble is in sight: the beacon burns. */
  alarm?: boolean;
  /** People and stock are within the wall, and the gate is shut. */
  shut?: boolean;
  /** Its beasts have been driven off, and there are no others yet. */
  robbed?: boolean;
}
type G = CanvasRenderingContext2D;
type Of<T extends Live['t']> = Extract<Live, { t: T }>;

const poly = (g: G, p: P2[], c: string | CanvasGradient): void => { g.fillStyle = c; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); };
const line = (g: G, a: P2, b: P2, c: string, w: number): void => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
const disc = (g: G, x: number, y: number, r: number, c: string): void => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const frac = (n: number) => n - Math.floor(n);
/** A number from 0 to 1 that belongs to n. */
const lot = (n: number) => frac(Math.sin(n * 127.1 + 3.7) * 43758.5453);
const ease = (n: number) => { const x = Math.max(0, Math.min(1, n)); return x * x * (3 - 2 * x); };
/** Gusts: never still, never regular. Shared by everything the wind touches. */
const gust = (t: number, s: number) => 0.72 + 0.2 * Math.sin(t * 0.7 + s) + 0.16 * Math.sin(t * 1.63 + s * 2.1);

export function drawLivePart(g: G, l: Live, s: LiveState): void {
  g.save();
  g.lineCap = g.lineJoin = 'round';
  switch (l.t) {
    case 'wheel': wheel(g, l, s); break;
    case 'fire': fire(g, l, s); break;
    case 'banner': banner(g, l, s); break;
    case 'tenter': tenter(g, l, s); break;
    case 'hung': hung(g, l, s); break;
    case 'awning': awning(g, l, s); break;
    case 'boat': boat(g, l, s); break;
    case 'beast': if ((!l.shut || s.shut) && !s.robbed) beast(g, l, s); break;
    case 'beacon': if (s.alarm) beacon(g, l, s); break;
    case 'leaves': if (s.shut || !l.only) leaves(g, l, s); break;
    case 'heads': if (s.shut) heads(g, l, s); break;
    case 'steam': if (s.on) steam(g, l, s); break;
    case 'ripple': ripple(g, l, s); break;
  }
  g.restore();
}

/** An overshot wheel in the round: two rims, buckets between them, water over the top while the sluice is open. */
function wheel(g: G, l: Of<'wheel'>, { on, t, season }: LiveState): void {
  const [ax, ay] = [Math.cos(l.a), Math.sin(l.a)];
  const [bx, by] = [-ay, ax];
  const turn = on ? -t * 1.15 : 0.13;
  const at = (th: number, r: number, k: number): P2 => [l.x + ax * k + bx * r * Math.cos(th), l.y + ay * k + by * r * Math.cos(th) - (l.z + r * Math.sin(th)) * K];
  const near = ay >= 0 ? l.w / 2 : -l.w / 2;
  const n = 16;
  const wood = '#76604a';
  const rim = (k: number, dim: number) => {
    const seg = 32;
    for (let i = 0; i < seg; i++) {
      const [p, q] = [(i / seg) * 6.2832, ((i + 1.15) / seg) * 6.2832];
      const m = (p + q) / 2;
      // Lit from the upper left; the foot of it is black with wet.
      const v = dim * (0.72 + 0.2 * Math.sin(m) - 0.16 * bx * Math.cos(m) + (i % 4 === 0 ? 0.08 : 0));
      poly(g, [at(p, l.r, k), at(q, l.r, k), at(q, l.r - 3, k), at(p, l.r - 3, k)], lit(Math.sin(m) < -0.5 ? '#4e4636' : wood, v));
      line(g, at(p, l.r, k), at(q, l.r, k), lit(wood, v * 1.35), 0.6);
    }
  };
  // It stands against its own shade.
  g.fillStyle = 'rgba(10,8,8,.3)';
  g.beginPath(); for (let i = 0; i <= 24; i++) { const p = at(i * 0.2618, l.r + 0.6, -near); if (i) g.lineTo(p[0] + 2.4, p[1] + 1); else g.moveTo(p[0] + 2.4, p[1] + 1); } g.fill();
  rim(-near, 0.72);
  const spokes = (k: number, v: number) => { for (let i = 0; i < 8; i++) { const th = turn + i * 0.7854; line(g, at(0, 0, k), at(th, l.r - 2, k), lit(OAK, v * 0.6), 1.9); line(g, at(0, 0, k), at(th, l.r - 2, k), lit(wood, v * (0.95 + 0.15 * Math.sin(th))), 1); } };
  spokes(-near, 0.7);
  const order = Array.from({ length: n }, (_, i) => turn + (i / n) * 6.2832).sort((p, q) => by * Math.cos(p) - Math.sin(p) * 0.2 - (by * Math.cos(q) - Math.sin(q) * 0.2));
  for (const th of order) {
    const back = th + 0.2;
    const c = Math.cos(th);
    const wet = c > -0.1;
    const v = 0.74 + 0.3 * Math.sin(th) - 0.12 * bx * c;
    poly(g, [at(th, l.r - 0.4, near), at(th, l.r - 0.4, -near), at(back, l.r - 4, -near), at(back, l.r - 4, near)], lit(on && wet ? '#5a4d3c' : wood, v));
    line(g, at(th, l.r - 0.4, near), at(th, l.r - 0.4, -near), lit(on && wet ? '#7d8578' : wood, v * 1.3), 0.7);
    // Full buckets ride down on the falling side.
    if (on && c > 0.05 && Math.sin(th) > -0.75) { poly(g, [at(th, l.r - 0.8, near * 0.86), at(th, l.r - 0.8, -near * 0.86), at(th + 0.12, l.r - 2.8, -near * 0.86), at(th + 0.12, l.r - 2.8, near * 0.86)], 'rgba(136,172,180,.72)'); line(g, at(th, l.r - 0.8, near * 0.8), at(th, l.r - 0.8, -near * 0.5), 'rgba(232,244,244,.7)', 0.6); }
  }
  spokes(near, 1);
  rim(near, 1);
  const o = at(0, 0, near);
  const m = at(0, 0, near * 1.7);
  line(g, at(0, 0, -near), m, lit(OAK, 0.5), 4); line(g, [o[0] - 0.4, o[1] - 0.6], [m[0] - 0.4, m[1] - 0.6], lit(wood, 1.1), 1.6);
  disc(g, m[0], m[1], 2.1, lit(wood, 0.8)); disc(g, m[0], m[1], 0.8, '#231a12');
  if (season === 3) for (let i = 0; i < 5; i++) { const p = at(1.571 + (i - 2) * 0.16, l.r, near); if (!on) line(g, p, [p[0], p[1] - 0.6], SNOW, 1.8); }
  if (!on) return;
  // The sheet of water off the end of the trough, falling into the buckets.
  const lip = at(1.75, l.r + (l.feed - l.z - l.r) * 0.6, 0);
  const hit = at(1.05, l.r, 0);
  for (let i = 0; i < 7; i++) { const u = i / 6 - 0.5; const q = frac(t * 2.2 + lot(i)); const k = l.w * 0.72 * u; const [x, y] = [lip[0] + ax * k, lip[1] + ay * k]; g.strokeStyle = `rgba(${i % 2 ? '222,238,240' : '142,178,186'},.62)`; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + hit[0]) / 2, y - 0.6, hit[0] + ax * k, hit[1] + ay * k + 1.5 + q * 2); g.stroke(); }
  // It spills from the lower buckets, and breaks white at the foot.
  for (let i = 0; i < 12; i++) { const q = frac(t * 1.5 + lot(i + 9)); const th = -0.35 - lot(i + 31) * 1.1; const [x, y] = at(th, l.r, (lot(i + 5) - 0.5) * l.w); const fall = (l.z + l.r * Math.sin(th)) * K; const y2 = y + fall * q * q; line(g, [x, y2], [x + 0.2, Math.min(y + fall, y2 + 1.4 + q * 3)], `rgba(214,232,236,${0.6 * (1 - q * 0.5)})`, 0.7); }
  const foot: P2 = [l.x + bx * l.r * 0.42, l.y + by * l.r * 0.42 + 1];
  for (let i = 0; i < 9; i++) { const q = frac(t * 0.55 + i / 9); g.strokeStyle = `rgba(220,236,238,${0.42 * (1 - q)})`; g.lineWidth = 0.8; g.beginPath(); g.ellipse(foot[0] + (lot(i) - 0.5) * 6 + q * bx * 5, foot[1] + (lot(i + 3) - 0.5) * 3 + q * by * 5, 2 + q * 8, 1 + q * 4, 0, 0, 7); g.stroke(); }
  for (let i = 0; i < 22; i++) {
    const q = frac(t * (1.3 + lot(i) * 0.7) + lot(i + 50));
    const dir = lot(i + 70) - 0.5;
    const up = (3 + lot(i + 20) * 7) * 4 * q * (1 - q);
    disc(g, foot[0] + dir * 15 * q + (lot(i + 90) - 0.5) * 5, foot[1] - up + q * 1.5, 0.3 + lot(i + 8) * 0.5, `rgba(232,242,244,${0.8 * (1 - q)})`);
  }
  for (let i = 0; i < 6; i++) disc(g, foot[0] + (lot(i + 12) - 0.5) * 9 + Math.sin(t * 7 + i * 2) * 0.7, foot[1] + (lot(i + 17) - 0.5) * 3.4, 1.3 + Math.sin(t * 9 + i) * 0.4, 'rgba(228,240,242,.3)');
}

/** Tongues of flame over embers. Banked when there is no work. */
function fire(g: G, l: Of<'fire'>, { on, t }: LiveState): void {
  const live = on || l.always;
  const f = 0.8 + 0.12 * Math.sin(t * 9.1 + l.x) + 0.1 * Math.sin(t * 14.7 + l.y * 2) + 0.06 * Math.sin(t * 23.3);
  g.globalCompositeOperation = 'lighter';
  const r = 13 * l.s * (live ? 0.9 + f * 0.3 : 0.6);
  const q = g.createRadialGradient(l.x, l.y - 3 * l.s, 0, l.x, l.y - 3 * l.s, r);
  q.addColorStop(0, `rgba(255,140,48,${(live ? 0.5 : 0.16) * f})`); q.addColorStop(0.4, `rgba(200,80,24,${(live ? 0.24 : 0.07) * f})`); q.addColorStop(1, 'rgba(120,40,10,0)');
  g.fillStyle = q; g.fillRect(l.x - r, l.y - 3 * l.s - r, r * 2, r * 2);
  for (let i = 0; i < 7; i++) disc(g, l.x + (lot(i) - 0.5) * 7 * l.s, l.y - lot(i + 4) * 1.6 * l.s, 0.9 * l.s, `rgba(255,${90 + Math.round(60 * lot(i + 9))},30,${(live ? 0.7 : 0.35) * (0.6 + 0.4 * Math.sin(t * (2 + lot(i) * 3) + i * 2))})`);
  if (!live) return;
  for (const [k, c, w] of [[1, 'rgba(196,66,18,.55)', 1], [0.72, 'rgba(240,136,36,.6)', 0.72], [0.42, 'rgba(255,220,130,.7)', 0.42]] as [number, string, number][]) for (let i = 0; i < 4; i++) {
    const x = l.x + (i - 1.5) * 1.9 * l.s;
    const beat = 0.62 + 0.24 * Math.sin(t * (6.5 + i * 1.3) + i * 2.4) + 0.2 * Math.sin(t * (11 + i * 2.1) + i);
    const h = (6 + 4.4 * (1 - Math.abs(i - 1.5) / 1.5)) * l.s * k * beat;
    const lean = Math.sin(t * 5 + i * 1.7) * 1.2 * l.s + 0.5 * l.s;
    g.fillStyle = c;
    g.beginPath(); g.moveTo(x - 1.7 * w * l.s, l.y); g.quadraticCurveTo(x - 1.6 * w * l.s, l.y - h * 0.5, x + lean, l.y - h); g.quadraticCurveTo(x + 2 * w * l.s, l.y - h * 0.45, x + 1.7 * w * l.s, l.y); g.fill();
  }
}

/** The lord's banner: a wave runs out along it, growing as it goes, and it sinks against the pole when the wind drops. */
/** Each house's cloth, its dye, and how the dye lies on it: a bend for yours, then a fess, a chevron and a cross. The last is no house's: what the border clans ride behind. */
const ARMS = [['#d9d0ba', '#3d5f94'], ['#cdbd92', '#9c3b2c'], ['#4a4238', '#c79a34'], ['#8f2f2c', '#e4dcc8'], ['#2c2925', '#a98a4e']] as const;
export function banner(g: G, l: Of<'banner'>, { t, wind, house = 0 }: LiveState): void {
  const [ground, dye0] = ARMS[house] ?? ARMS[0];
  const w = Math.min(1.25, Math.abs(wind)) * gust(t, 1);
  const n = 22;
  const [L, H] = [34 * l.s, 18 * l.s];
  const droop = 1.32 * (1 - ease(w * 1.25));
  const top: P2[] = [];
  let [x, y] = [l.x, l.y];
  const phase = (u: number) => u * 7.2 - t * (3.6 + w * 3.4);
  const amp = (u: number) => u * (0.42 + 0.3 * w) + 0.05;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    top.push([x, y]);
    // Each bit of the cloth hangs from the one before, so the whole line bends and never stretches.
    const th = droop * (1 - 0.32 * u) + Math.sin(phase(u)) * amp(u) * 0.78 + 0.16 * Math.sin(phase(u) * 0.46 + 1) * u;
    x += (Math.cos(th) * L) / n; y += (Math.sin(th) * L) / n;
  }
  // The foot lags a little behind the head: cloth has weight.
  const low = (i: number): P2 => { const u = i / n; const p = top[i]; const sway = Math.sin(phase(u) - 0.9) * amp(u) * 2.6 - droop * 1.3 * u; return [p[0] + sway, p[1] + H * (1 - 0.06 * u) + Math.cos(phase(u) - 0.6) * amp(u) * 1.2]; };
  const at = (i: number, v: number): P2 => { const [p, q] = [top[i], low(i)]; return [p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v]; };
  for (let i = 0; i < n; i++) {
    const [u0, u1] = [i / n, (i + 1) / n];
    const fold = Math.cos(phase((u0 + u1) / 2));
    const v = 0.88 + fold * 0.26 * Math.min(1, 0.35 + u0 * 1.5);
    const cloth = (a0: number, b0: number, a1: number, b1: number, c: string) => { if (b0 - a0 < 0.004 && b1 - a1 < 0.004) return; poly(g, [at(i, a0), at(i + 1, a1), at(i + 1, b1), at(i, b0)], c); g.strokeStyle = c; g.lineWidth = 0.35; g.stroke(); };
    const bend = (u: number): [number, number] => {
      if (house === 1) return [0.34, 0.66];
      if (house === 2) { const e = Math.abs(u - 0.36) * 1.5; return [Math.min(0.72, 0.16 + e), Math.min(1, 0.46 + e)]; }
      if (house === 4) return u < 0.3 ? [0.3, 0.7] : [0.5, 0.5];
      if (house === 3) return u > 0.26 && u < 0.4 ? [0, 1] : [0.4, 0.6];
      return [Math.max(0, Math.min(1, u * 1.18 - 0.14)), Math.max(0, Math.min(1, u * 1.18 + 0.24))];
    };
    for (const dye of [false, true]) for (const [side, lo, hi] of [[0, 0, 0.5], [1, 0.5, 1]] as const) {
      // Swallow tails: past the notch each half narrows to its own point.
      const lim = (u: number): [number, number] => { const e = Math.max(0, (u - 0.72) / 0.28); return side ? [lo + e * 0.36, hi] : [lo, hi - e * 0.36]; };
      const [p, q] = [lim(u0), lim(u1)];
      if (!dye) { cloth(p[0], p[1], q[0], q[1], lit(ground, v)); continue; }
      const [d0, d1] = [bend(u0), bend(u1)];
      const clip = (d: [number, number], e: [number, number]): [number, number] => { const a = Math.max(d[0], e[0]); return [a, Math.max(a, Math.min(d[1], e[1]))]; };
      const [m0, m1] = [clip(d0, p), clip(d1, q)];
      cloth(m0[0], m0[1], m1[0], m1[1], lit(dye0, v));
    }
  }
  g.strokeStyle = 'rgba(60,48,34,.45)'; g.lineWidth = 0.6; g.beginPath(); top.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke();
  line(g, [l.x - 0.4, l.y - 1.4], [l.x - 0.4, l.y + H * 0.98 + 1], '#6d5a40', 1.1);
  disc(g, l.x - 0.6, l.y - 2.6, 1.7, '#8c6c34'); disc(g, l.x - 1, l.y - 3, 0.8, '#d2b06a');
}

/** Cloth on tenterhooks: held along both edges, so only its middle breathes. */
function tenter(g: G, l: Of<'tenter'>, { on, t, wind, season }: LiveState): void {
  const w = Math.min(1.2, Math.abs(wind)) * gust(t, l.seed * 2 + l.x * 0.02);
  const n = 26;
  const c = season === 3 ? mix(l.c, '#a59c8c', 0.25) : l.c;
  const fill = on ? 1 : 0.62; // half the frames stand empty when nothing is in hand
  const cols = Math.round(n * fill);
  const at = (i: number, v: number): P2 => {
    const u = i / n;
    const free = 4 * v * (1 - v);
    const b = Math.sin(u * 9 - t * 2.6 + l.seed) * 0.9 * w * free;
    const hook = v < 0.5 ? Math.abs(Math.sin(u * Math.PI * 12)) * 0.5 : -Math.abs(Math.sin(u * Math.PI * 12)) * 0.4;
    return [l.x + u * l.l * Math.cos(l.a) + b * 0.7, l.y + u * l.l * Math.sin(l.a) - (10.4 - v * 8.6) * K + b + hook];
  };
  for (let i = 0; i < cols; i++) {
    const v = 0.9 + 0.14 * Math.cos((i / n) * 9 - t * 2.6 + l.seed) * (0.3 + w) + 0.05 * Math.sin(i * 1.7) - (i / n) * 0.05;
    for (const [a, b, k] of [[0, 0.5, 1.05], [0.5, 1, 0.84]]) poly(g, [at(i, a), at(i + 1.08, a), at(i + 1.08, b), at(i, b)], lit(c, v * k));
  }
  g.strokeStyle = lit(c, 1.3); g.lineWidth = 0.6; g.beginPath(); for (let i = 0; i <= cols; i++) { const p = at(i, 0); if (i) g.lineTo(...p); else g.moveTo(...p); } g.stroke();
  for (let i = 0; i <= 4; i++) { const X = l.x + (l.l * i * Math.cos(l.a)) / 4; const Y = l.y + (l.l * i * Math.sin(l.a)) / 4; line(g, [X, Y - 12 * K], [X, Y - 9 * K], '#5d4a36', 1.6); }
  line(g, [l.x - 1, l.y - 1.6 * K], [l.x + l.l * Math.cos(l.a) + 1, l.y + l.l * Math.sin(l.a) - 1.6 * K], '#6d583f', 1.3);
}

/** The basket alight: the flame stands well above it, and burning stuff drops through the bars. */
function beacon(g: G, l: Of<'beacon'>, { t, wind }: LiveState): void {
  const s = l.s;
  const f = 0.86 + 0.09 * Math.sin(t * 8.3) + 0.07 * Math.sin(t * 13.1);
  g.globalCompositeOperation = 'lighter';
  const r = 34 * s * f;
  const q = g.createRadialGradient(l.x, l.y - 8 * s, 0, l.x, l.y - 8 * s, r);
  q.addColorStop(0, 'rgba(255,150,60,.5)'); q.addColorStop(0.35, 'rgba(230,100,34,.2)'); q.addColorStop(1, 'rgba(160,60,16,0)');
  g.fillStyle = q; g.fillRect(l.x - r, l.y - 8 * s - r, r * 2, r * 2);
  g.globalCompositeOperation = 'source-over';
  blaze(g, l.x - 4.4 * s, l.y + 1.4, l.x + 4.4 * s, l.y + 1.4, 27 * s, t, Math.min(1.2, Math.abs(wind)), 7, 12);
  for (let i = 0; i < 4; i++) { const u = frac(t * (0.7 + lot(i) * 0.4) + lot(i + 8)); disc(g, l.x + (lot(i + 3) - 0.5) * 7, l.y + 4 + u * u * 24, 0.7 * (1 - u * 0.6), `rgba(255,${170 - Math.round(u * 90)},70,${1 - u})`); }
}

/** Two leaves of oak on their pins: back against the wall by day, and barred when there is somebody to keep out. */
function leaves(g: G, l: Of<'leaves'>, { shut }: LiveState): void {
  for (const k of [-1, 1]) {
    // Open they stand inward, edge on to us and in the shade of the wall.
    const at = (u: number, z: number): P2 => (shut ? [l.x + k * l.w * (1 - u * 0.98), l.y - z * K] : [l.x + k * (l.w - u * 2.6), l.y - u * 6.4 - z * K]);
    const v = shut ? 1 : k < 0 ? 0.6 : 0.84;
    for (let i = 0; i < 4; i++) { poly(g, [at(i / 4, l.h), at((i + 0.95) / 4, l.h), at((i + 0.95) / 4, 0), at(i / 4, 0)], lit('#6a523a', v * (0.9 + (i % 2) * 0.12))); line(g, at((i + 1) / 4, l.h), at((i + 1) / 4, 0), 'rgba(14,8,4,.5)', 0.4); }
    for (const z of [0.2, 0.55, 0.86]) { line(g, at(0, l.h * z), at(0.95, l.h * z), '#26211e', 0.95); for (const u of [0.2, 0.5, 0.8]) disc(g, ...at(u, l.h * z), 0.35, 'rgba(200,196,186,.6)'); }
  }
  if (shut) { line(g, [l.x - l.w, l.y - l.h * 0.4 * K], [l.x + l.w, l.y - l.h * 0.4 * K], '#3f2e1e', 2); line(g, [l.x - l.w, l.y - l.h * 0.4 * K - 0.5], [l.x + l.w, l.y - l.h * 0.4 * K - 0.5], '#947650', 0.6); }
}

/** Those within, looking out: heads that come up to see, and go down again. */
function heads(g: G, l: Of<'heads'>, { t }: LiveState): void {
  l.at.forEach(([x, y], i) => {
    const q = t * 0.21 + lot(l.seed + i) * 9;
    const n = Math.floor(q);
    const here = lot(n * 7 + i * 3 + l.seed) < 0.78 ? ease((q - n) * 9) * ease((1 - q + n) * 9) : 0;
    if (here < 0.04) return;
    const skin = ['#d3a37c', '#c9966f', '#dcb08c'][i % 3];
    if (l.slit) { disc(g, x, y, 0.75, lit(skin, 0.55 * here + 0.15)); return; }
    const turn = Math.sin(t * 0.8 + i * 2) * 0.6;
    g.save();
    g.beginPath(); g.rect(x - 4, y - 14, 8, 13.2); g.clip();
    g.translate(x, y + (1 - here) * 6.4);
    // Shoulders, then a face under a steel hat or a hood.
    const steel = (i + n) % 3 !== 1;
    poly(g, [[-2.7, 0], [-2.2, -2.8], [2.2, -2.8], [2.7, 0]], lit(steel ? '#9a8c6c' : '#6d5342', 0.72)); poly(g, [[-2.7, 0], [-2.2, -2.8], [0.2, -2.8], [0.1, 0]], lit(steel ? '#b0a17d' : '#7d624e', 1));
    disc(g, turn, -4, 1.45, lit(skin, 0.7)); disc(g, turn - 0.2, -4.1, 1.15, lit(skin, 1.05));
    disc(g, turn * 1.4 - 0.45, -4.1, 0.2, '#22170f'); disc(g, turn * 1.4 + 0.45, -4.1, 0.2, '#22170f');
    if (steel) { g.fillStyle = '#5f676c'; g.beginPath(); g.ellipse(turn * 0.4, -4.9, 2.7, 0.9, 0, 0, 7); g.fill(); g.fillStyle = '#8f999e'; g.beginPath(); g.ellipse(turn * 0.4, -5.5, 1.55, 1.3, 0, Math.PI, 0); g.fill(); line(g, [turn * 0.4 - 0.9, -6.1], [turn * 0.4 - 0.2, -6.6], '#dfe6e8', 0.35); }
    else { g.strokeStyle = lit('#7b5a63', 1); g.lineWidth = 0.9; g.beginPath(); g.arc(turn * 0.5, -4.1, 1.7, 2.7, 6.7); g.stroke(); }
    g.restore();
  });
}

const LONG = [[0, 0.35], [0.35, 0.7], [0.7, 1]] as const;
const SHORT = [[0, 0.5], [0.5, 1]] as const;
/** Hanks and lengths on a line: free at the foot, so they swing, each to its own beat. */
function hung(g: G, l: Of<'hung'>, { t, wind, lived = true }: LiveState): void {
  const w = Math.min(1.2, Math.abs(wind)) * gust(t, l.seed);
  const at = (u: number): P2 => [l.p[0] + (l.q[0] - l.p[0]) * u, l.p[1] + (l.q[1] - l.p[1]) * u + 4 * u * (1 - u) * 2.2];
  g.strokeStyle = '#9b8864'; g.lineWidth = 0.7; g.beginPath(); for (let i = 0; i <= 12; i++) { const p = at(i / 12); if (i) g.lineTo(...p); else g.moveTo(...p); } g.stroke();
  if (!lived) return;
  const n = l.c.length;
  l.c.forEach((c, k) => {
    const [u0, u1] = [(k + 0.12) / n, (k + 0.86) / n];
    const drop = l.drop * (0.84 + 0.3 * lot(l.seed + k));
    // A shirt on a cottager's line is small, and wants fewer folds than a length of cloth.
    const m = l.drop < 9 ? 4 : 7;
    const P = (i: number, v: number): P2 => { const u = u0 + ((u1 - u0) * i) / m; const p = at(u); const s = (Math.sin(t * (1.7 + 0.25 * lot(k + l.seed)) + k * 1.9 - v * 1.1 + i * 0.32) * 1.7 + 2.4 * w) * w * v * v; return [p[0] + s, p[1] + drop * v - Math.abs(s) * 0.22 + (i % 2) * 0.3 * v]; };
    // Each corner is worked out once, though four folds meet at it.
    const cuts = m < 7 ? SHORT : LONG;
    const grid = [0, ...cuts.map(q => q[1])].map(v => Array.from({ length: m + 1 }, (_, i) => P(i, v)));
    for (let i = 0; i < m; i++) cuts.forEach(([, b], j) => { const v = 0.92 + 0.2 * Math.sin(i * 1.9 + k + t * 1.7 * w * b) - b * 0.14; poly(g, [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]], lit(c, v)); });
    line(g, grid[0][0], grid[0][m], lit(c, 1.25), 0.9);
  });
}

/** A stall's awning, lifting along its free edge. */
function awning(g: G, l: Of<'awning'>, { t, wind, season }: LiveState): void {
  const w = Math.min(1.2, Math.abs(wind)) * gust(t, l.seed * 1.7);
  const n = 14;
  const h1 = l.h - 3;
  const c = season === 3 ? mix(l.c, SNOW, 0.55) : l.c;
  const P = (i: number, v: number): P2 => {
    const u = i / n;
    const belly = 4 * u * (1 - u);
    const lift = Math.sin(t * 2.3 + l.seed * 2 - u * 4 - v * 1.4) * 1.1 * w * v * (0.3 + belly) - w * 0.7 * belly * v;
    return [l.x + (u - 0.5) * l.w, l.y - l.d / 2 + v * l.d - (l.h + (h1 - l.h) * v - belly * 1.8 * Math.sin(v * 3)) * K + lift];
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const v = 1.02 - j * 0.045 - (i / n) * 0.12 + 0.07 * Math.sin(t * 2.3 + l.seed * 2 - (i / n) * 4 - j * 0.4) * w + (i === 4 || i === 9 ? -0.05 : 0); const stripe = i % 4 < 2 ? c : mix(c, '#c9bc9c', 0.42); poly(g, [P(i, j / 4), P(i + 1.05, j / 4), P(i + 1.05, (j + 1.05) / 4), P(i, (j + 1.05) / 4)], lit(stripe, v)); }
  // The valance swings on its own.
  for (let i = 0; i < n; i++) { const [p, q] = [P(i, 1), P(i + 1, 1)]; const s = (k: number) => Math.sin(t * 3.1 + k * 0.7 + l.seed) * 0.9 * w; const stripe = i % 4 < 2 ? c : mix(c, '#c9bc9c', 0.42); poly(g, [p, q, [q[0] + s(i + 1), q[1] + 3.2], [(p[0] + q[0]) / 2 + s(i + 0.5), (p[1] + q[1]) / 2 + 4], [p[0] + s(i), p[1] + 3.2]], lit(stripe, 0.72)); }
  g.strokeStyle = lit(c, 1.25); g.lineWidth = 0.7; g.beginPath(); for (let i = 0; i <= n; i++) { const p = P(i, 0); if (i) g.lineTo(...p); else g.moveTo(...p); } g.stroke();
}

/** A clinker boat, sharp at both ends, riding at her rope. */
function boat(g: G, l: Of<'boat'>, { t, wind }: LiveState): void {
  const big = !!l.mast;
  const w = 0.5 + Math.min(1.2, Math.abs(wind)) * 0.6;
  const sp = big ? 0.75 : 1.15;
  const heave = Math.sin(t * sp + l.seed * 2) * 0.8 * w;
  const roll = Math.sin(t * sp * 1.27 + l.seed) * 0.075 * w * (big ? 0.6 : 1);
  const pitch = Math.sin(t * sp * 0.8 + l.seed * 3) * 0.03 * w;
  const a = l.a + Math.sin(t * 0.31 + l.seed) * 0.035;
  const F = Stage.frame(l.x, l.y, a);
  const [half, beam, high] = [l.l / 2, l.l * (big ? 0.155 : 0.19), big ? 5.4 : 3.4];
  const at = (s: number, k: number, z: number): P2 => { const v = k * beam * Math.pow(Math.max(0, 1 - s * s), 0.55); const [x, y] = F(s * half * (0.86 + 0.14 * Math.min(1, z / high)), v, 0); return [x, y - (z + z * 0.5 * s * s + heave + v * roll * 2 + s * half * pitch) * K]; };
  const ring = (k: number, z: number): P2[] => [...Array.from({ length: 13 }, (_, i) => at(-1 + i / 6, k, z)), ...Array.from({ length: 13 }, (_, i) => at(1 - i / 6, -k, z))];
  g.fillStyle = 'rgba(8,16,20,.42)'; g.save(); g.translate(2.6, 1.8); g.beginPath(); ring(0.96, -heave).forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.fill(); g.restore();
  const c = big ? '#6f5943' : '#7d6750';
  for (let i = 0; i <= 5; i++) poly(g, ring(0.74 + (i / 5) * 0.26, (high * i) / 5), lit(c, i % 2 ? 0.62 + i * 0.03 : 0.5 + i * 0.03));
  poly(g, ring(0.98, high), lit('#a48a66', 0.98));
  poly(g, ring(0.8, high), '#2c2219');
  const floor = ring(0.6, high * 0.45);
  poly(g, floor, lit(c, 0.72));
  for (const s of [-0.62, -0.32, 0.02, 0.36, 0.66]) line(g, at(s, 0.74, high * 0.8), at(s, -0.74, high * 0.8), 'rgba(22,15,10,.5)', 0.8);
  line(g, at(-0.7, 0, high * 0.45), at(0.7, 0, high * 0.45), 'rgba(22,15,10,.4)', 0.8);
  for (const s of big ? [-0.66, 0.62] : [-0.4, 0.3]) { line(g, at(s, 0.86, high * 0.95), at(s, -0.86, high * 0.95), lit('#6a543c', 0.7), 3); line(g, at(s, 0.86, high), at(s, -0.86, high), lit('#a58a66', 1), 1.9); }
  if (!big) { line(g, at(-0.55, 0.3, high), at(0.75, 0.42, high + 0.5), '#5f4a34', 1.4); line(g, at(-0.55, 0.3, high + 0.4), at(0.75, 0.42, high + 0.9), '#ab916c', 0.7); const n = at(0.55, -0.1, high * 0.7); for (let i = 0; i < 9; i++) { g.strokeStyle = i % 2 ? 'rgba(178,164,128,.6)' : 'rgba(110,98,72,.7)'; g.lineWidth = 0.6; g.beginPath(); g.ellipse(n[0] + (lot(i) - 0.5) * 3, n[1] + (lot(i + 4) - 0.5) * 2, 2 + lot(i), 1.2, lot(i) * 3, 0, 7); g.stroke(); } return; }
  // Cargo amidships, then the mast with her sail furled on its yard.
  for (let i = 0; i < 7; i++) { const [x, y] = at(-0.42 + (i % 4) * 0.13, i < 4 ? -0.26 : 0.32, high * 0.8); disc(g, x + 0.7, y + 0.6, 2.6, 'rgba(14,10,8,.5)'); disc(g, x, y, 2.5, lit(i % 3 ? '#a59674' : '#7d6248', 0.86)); disc(g, x - 0.7, y - 0.8, 1.3, lit(i % 3 ? '#b8a884' : '#93785a', 1.05)); }
  const foot = at(0.14, 0, high * 0.5);
  const sway = roll * l.mast! * 0.9;
  const head: P2 = [foot[0] + sway * 2.6 - 0.4, foot[1] - l.mast! * K];
  for (const [s, k] of [[-0.94, 0], [0.96, 0], [0.1, 0.96], [0.1, -0.96]]) line(g, head, at(s, k, high), 'rgba(120,102,72,.75)', 0.55);
  line(g, foot, head, '#4d3b29', 2.4); line(g, [foot[0] - 0.4, foot[1]], [head[0] - 0.4, head[1]], '#a0865f', 1);
  const y: P2 = [head[0], head[1] + 5];
  const tilt = 0.14 + roll * 1.6 + Math.sin(t * 0.9) * 0.02 * w;
  const Y = (u: number, d: number): P2 => [y[0] + u * 15 * Math.cos(tilt) + Math.sin(tilt) * -d, y[1] + u * 15 * Math.sin(tilt) + d];
  line(g, Y(-1, 0), Y(1, 0), '#5a4630', 1.8);
  for (let i = 0; i < 12; i++) { const u = -0.88 + i * 0.152; const sag = 2.1 + (i % 3 === 0 ? -0.8 : 0.6) + Math.sin(t * 2.1 + i) * 0.2 * w; poly(g, [Y(u, 0.2), Y(u + 0.17, 0.2), Y(u + 0.165, sag + 1), Y(u + 0.005, sag + 0.8)], lit('#b8a888', 0.92 - (i % 3) * 0.1)); }
  // A pennon at the masthead.
  const f = Math.min(1.1, Math.abs(wind)) * gust(t, 4);
  let p = head;
  for (let i = 0; i < 6; i++) { const th = 1.1 * (1 - ease(f * 1.2)) + Math.sin(i * 1.1 - t * 7) * 0.35 * (i / 6); const q: P2 = [p[0] + Math.cos(th) * 1.8, p[1] + Math.sin(th) * 1.8]; line(g, p, q, '#8a4a3c', 2.2 - i * 0.3); p = q; }
}

const COATS = { cow: ['#4a3528', '#2b2522', '#7d5a3e', '#5f4030', '#8d7455'], sheep: ['#8b8478', '#756c62', '#a19887', '#6a625c'], pony: ['#3a2b22', '#29231f', '#584030', '#6b5641'] } as const;
/** Beasts at grass: heads go down for a while and come up again, tails flick, and no two together. */
function beast(g: G, l: Of<'beast'>, { t, season }: LiveState): void {
  const s0 = l.seed;
  const c = COATS[l.kind][Math.floor(lot(s0 + 2) * COATS[l.kind].length)];
  const T = t * (0.75 + 0.4 * lot(s0)) + s0 * 11.3;
  const cycle = frac(T / 15);
  const down = ease((cycle - 0.08) / 0.09) * (1 - ease((cycle - 0.72) / 0.09));
  const chew = Math.sin(T * 5.2) * (down > 0.9 ? 0.35 : 0.12);
  const breath = Math.sin(T * 1.6) * 0.14;
  const size = l.kind === 'sheep' ? 0.62 : l.kind === 'cow' ? 0.88 : 0.9;
  g.translate(l.x, l.y);
  g.fillStyle = 'rgba(12,12,8,.34)';
  g.beginPath(); g.ellipse(3.4 * size, 0.6, 10.5 * size, 3 * size, 0.06, 0, 7); g.fill();
  g.scale(size * l.dir, size);
  const sun = l.dir > 0; // the light is on the left of the picture whichever way it faces
  const body = (top: number, foot: number): CanvasGradient => { const q = g.createLinearGradient(sun ? -6 : 6, top, sun ? 5 : -5, foot); q.addColorStop(0, lit(c, 1.3)); q.addColorStop(0.45, lit(c, 0.95)); q.addColorStop(1, lit(c, 0.5)); return q; };
  const leg = (x: number, d: number, v: number, w: number) => { const col = lit(l.kind === 'sheep' ? '#b5ab98' : c, v); line(g, [x, -5], [x + d * 0.4, -2.4], col, w); line(g, [x + d * 0.4, -2.4], [x + d, 0.2], col, w * 0.72); };
  const tail = Math.sin(T * 2.3) * Math.max(0, Math.sin(T * 0.6)) * 2.2;
  if (l.kind === 'sheep') {
    for (const [x, v] of [[-4.6, 0.6], [4.2, 0.6]]) leg(x, 0.2, v, 1.7);
    for (const [x, v] of [[-5.8, 0.85], [3, 0.85]]) leg(x, 0, v, 1.8);
    g.fillStyle = body(-13, -3); g.beginPath(); g.ellipse(-0.8, -8 + breath * 0.5, 8.6, 5.6, 0, 0, 7); g.fill();
    for (let i = 0; i < 22; i++) { const a = lot(i + s0) * 6.28; const e = Math.sqrt(lot(i + 40)) * 0.98; const [x, y] = [-0.8 + Math.cos(a) * 8 * e, -8 + Math.sin(a) * 5 * e]; disc(g, x, y, 1.5 + lot(i) * 0.8, lit(season === 1 ? mix(c, '#b6ab98', 0.4) : c, 1.02 - (x * l.dir) * 0.026 - (y + 8) * 0.05 + (lot(i + 9) - 0.5) * 0.2)); }
    const [hx, hy] = [9 - down * 0.6, -11.4 + down * 8.4 + chew];
    line(g, [5.8, -9], [hx - 1, hy + 0.4], lit(c, 0.86), 4.6);
    // A Herdwick: dark fleece, hoar face.
    g.fillStyle = lit('#c9c2b2', 0.98); g.beginPath(); g.ellipse(hx + 1, hy + 0.8, 3, 1.9, 0.5 + down * 0.7, 0, 7); g.fill();
    line(g, [hx - 1.2, hy - 0.8], [hx - 3, hy - 0.4], '#a9a090', 1.2); disc(g, hx + 0.8, hy + 0.1, 0.4, '#1c1814');
    return;
  }
  const cow = l.kind === 'cow';
  for (const [x, v] of [[-6, 0.5], [5.4, 0.5]]) leg(x + 1.6, x < 0 ? -0.5 : 0.2, v, cow ? 2.2 : 2);
  // Tail first, then the barrel of the body, then the near legs.
  g.strokeStyle = lit(cow ? c : '#1d1815', 0.8); g.lineWidth = cow ? 0.9 : 2.2; g.beginPath(); g.moveTo(-9.6, -11.4); g.quadraticCurveTo(-11.4 - tail * 0.3, -8, -10.6 - tail, -3.2); g.stroke();
  if (cow) disc(g, -10.6 - tail, -3, 1, lit(c, 0.6));
  g.fillStyle = body(-14, -4);
  g.beginPath();
  g.moveTo(-9.8, -11.6); g.bezierCurveTo(-7, -13.6 - breath * 0.5, -1, cow ? -12.4 : -11.9, 3, -13); g.bezierCurveTo(7, -14, 9.4, -12, 9, -8.6); g.bezierCurveTo(8.6, -5.4, 6, -4.6, 2, -4.4 + breath); g.bezierCurveTo(-3, cow ? -3.4 : -4.4, -7, -4.4, -9, -5.4); g.bezierCurveTo(-10.8, -7, -10.8, -10, -9.8, -11.6); g.fill();
  if (cow && lot(s0 + 6) < 0.6) { g.fillStyle = lit('#cfc6b2', 0.86); g.beginPath(); g.ellipse(-2.4, -6.2, 4.4, 1.9, 0.1, 0, 7); g.fill(); g.beginPath(); g.ellipse(-6.2, -10, 1.9, 1.5, 0.3, 0, 7); g.fill(); }
  if (cow) { g.fillStyle = '#a8857a'; g.beginPath(); g.ellipse(-4.6, -4, 1.9, 1.2, 0, 0, 7); g.fill(); }
  if (l.tack) { // saddled and waiting
    poly(g, [[-3.4, -12.6], [2.4, -12.7], [3, -6.6], [-3.6, -6.6]], lit('#6d3a30', sun ? 1 : 0.8)); line(g, [-3.6, -6.8], [3, -6.8], '#c2a25c', 0.4);
    line(g, [0, -8], [0.2, -4.4], '#3a2a1e', 0.8);
    g.fillStyle = '#4a3222'; g.beginPath(); g.moveTo(-3, -12.6); g.quadraticCurveTo(-3.6, -15.4, -2, -14.6); g.quadraticCurveTo(-0.4, -13.2, 1.4, -14.8); g.quadraticCurveTo(2.4, -15.2, 2.2, -12.6); g.closePath(); g.fill();
    line(g, [0.2, -12], [0.6, -7.4], '#8a6a44', 0.5); g.strokeStyle = '#8f979b'; g.lineWidth = 0.5; g.beginPath(); g.ellipse(0.7, -6.6, 0.8, 1, 0, 0, 7); g.stroke();
  }
  for (const [x, v] of [[-7.6, 0.82], [5.6, 0.86]]) leg(x, x < 0 ? -0.6 : 0.3, v, cow ? 2.5 : 2.3);
  const [hx, hy] = cow ? [14.4 - down * 1.6, -14.4 + down * 11.6 + chew] : [14 - down * 0.4, -18 + down * 15.2 + chew];
  // Neck and head move as one, from the shoulder.
  const nk = g.createLinearGradient(6, -14, hx, hy + 3); nk.addColorStop(0, lit(c, 1.02)); nk.addColorStop(1, lit(c, 0.86));
  g.fillStyle = nk; g.beginPath(); g.moveTo(4.6, -13.2); g.quadraticCurveTo(9 + (1 - down) * 0.6, -15 + down * 4, hx - 0.8, hy - 1.6); g.lineTo(hx - 0.6, hy + 2); g.quadraticCurveTo(10 - down, -8 + down * 2, 7.6, -6.4); g.fill();
  const tip = 0.62 + down * 0.55;
  g.save(); g.translate(hx, hy); g.rotate(tip);
  g.fillStyle = lit(c, 0.95); g.beginPath(); g.moveTo(-2.2, -1.9); g.quadraticCurveTo(1.6, -2.3, cow ? 5 : 5.8, -1); g.quadraticCurveTo(cow ? 6.2 : 6.8, 0.2, cow ? 5 : 5.4, 1.2); g.quadraticCurveTo(1, 2.2, -1.8, 1.9); g.closePath(); g.fill();
  g.fillStyle = lit(cow ? '#8d7566' : c, 0.7); g.beginPath(); g.ellipse(cow ? 5 : 5.6, 0.2, 1.1, 1.3, 0, 0, 7); g.fill();
  disc(g, 0.8, -0.8, 0.45, '#14100d');
  g.restore();
  if (cow) { g.strokeStyle = '#c7bb9c'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(hx - 1.6, hy - 1.6); g.quadraticCurveTo(hx - 2, hy - 4.8, hx + 0.8, hy - 5.4); g.stroke(); line(g, [hx - 1.6, hy - 1], [hx - 4, hy - 0.4], lit(c, 0.7), 1.3); }
  else {
    // A fell pony's mane lies thick on the neck.
    for (let i = 0; i < 8; i++) { const u = i / 7; const [x, y] = [4.4 + (hx - 5.4) * u, -13.4 + (hy + 11.6) * u - Math.sin(u * 3) * 1.4 * (1 - down)]; line(g, [x, y], [x - 1 + Math.sin(T + i) * 0.3, y + 3.6], lit('#1f1915', 1 + (i % 3) * 0.12), 1.5); }
    line(g, [hx - 1.2, hy - 1.4], [hx - 0.8, hy - 4], lit(c, 0.8), 1.2);
  }
  if (season === 3 && !cow) line(g, [-7, -12.6], [2, -12.6], 'rgba(228,236,240,.35)', 1);
}

function steam(g: G, l: Of<'steam'>, { t, wind }: LiveState): void {
  for (let i = 0; i < 6; i++) {
    const q = frac(t * 0.23 + i / 6 + l.x * 0.13);
    const r = (1.6 + q * 5) * l.s;
    const [x, y] = [l.x + Math.sin(q * 5 + i * 2 + l.x) * 1.6 * l.s + wind * q * q * 11 * l.s, l.y - q * 15 * l.s];
    const k = g.createRadialGradient(x, y, 0, x, y, r);
    k.addColorStop(0, `rgba(226,226,218,${0.34 * Math.sin(q * 3.14)})`); k.addColorStop(1, 'rgba(226,226,218,0)');
    g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function ripple(g: G, l: Of<'ripple'>, { t, wind }: LiveState): void {
  const w = 0.4 + Math.min(1.2, Math.abs(wind)) * 0.6;
  for (let i = 0; i < 12; i++) {
    const q = frac(t * 0.13 * (0.7 + lot(i) * 0.6) + lot(i + 20));
    const a = lot(i + 5) * 6.28; const e = Math.sqrt(lot(i + 9)) * 0.86;
    const [x, y] = [l.x + Math.cos(a) * l.rx * e + q * 3 * w, l.y + Math.sin(a) * l.ry * e];
    const len = 2.4 + lot(i + 3) * 4;
    g.strokeStyle = `rgba(190,214,218,${0.34 * Math.sin(q * 3.14) * w})`; g.lineWidth = 0.7;
    g.beginPath(); g.moveTo(x - len, y); g.quadraticCurveTo(x, y - 1.2, x + len, y + 0.2); g.stroke();
  }
}
export type { Season };
