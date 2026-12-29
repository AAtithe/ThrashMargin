/**
 * The weather and the air: one wind that everything moves in, smoke, snow, rain, falling leaves, firelight and the
 * light over the whole picture. Drawing only. Everything here is a pure function of where it is and the time `t` in
 * seconds, so a still picture (motion off) is simply one moment of it.
 *
 * Soft shapes are painted once on small canvases and drawn many times: a gradient made afresh for every puff is what
 * makes smoke dear.
 */
import { kept, stream, type Ctx } from './kit';
import { pad, type Pad } from './pad';

const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
const ease = (v: number): number => { const k = clamp(v); return k * k * (3 - 2 * k); };
const frac = (v: number): number => v - Math.floor(v);
/** A fixed number from 0 to 1 for a pair of whole numbers. */
const hash = (a: number, b: number): number => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x165667b1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const sprites = new Map<string, Pad>();
kept.push(() => { for (const c of [...sprites.values(), layers.tone?.c, layers.edge?.c]) if (c) c.width = c.height = 0; sprites.clear(); delete layers.tone; delete layers.edge; });
function sprite(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Pad {
  let c = sprites.get(key);
  if (!c) {
    c = pad(w, h);
    const g = c.getContext('2d') as CanvasRenderingContext2D | null;
    if (!g) { c.width = c.height = 0; throw new Error('no room for a small picture'); }
    draw(g);
    sprites.set(key, c);
  }
  return c;
}

/**
 * How hard the wind blows at this moment and place: about 0.1 in a lull, 0.5 as a rule, 1.2 in a gust. It always blows
 * from the west, so gusts are seen to cross the land from left to right at about 150 px a second. `x` and `y` are
 * pixels of the picture's ground.
 */
export function wind(t: number, x: number, y = 0): number {
  const s = x + y * 0.38;
  const gust = Math.max(0, Math.sin(s * 0.0024 - t * 0.36 + 0.6));
  return clamp(0.4 + 0.17 * Math.sin(s * 0.0051 - t * 0.78) + 0.11 * Math.sin(s * 0.0132 - t * 1.75 + 1.3) + 0.06 * Math.sin(s * 0.031 - t * 3.7 + y * 0.01) + 0.55 * gust * gust * gust * gust, 0.06, 1.3);
}

/**
 * How far a growing thing leans, as sideways pixels for each pixel of height: pressed over by the wind, and rocking
 * about that at its own pace. `give` is 1 for an oak's crown, 1.6 for a birch, 3 for bracken or a sapling, and `id`
 * keeps neighbours out of step.
 */
export function sway(t: number, x: number, y: number, id: number, give = 1): number {
  const w = wind(t, x, y);
  const own = hash(id, 3);
  // A light thing answers the wind quickly; a heavy one is slow.
  const pace = (1.35 + own * 0.5) * Math.sqrt(0.6 + give * 0.4);
  const rock = Math.sin(t * pace + own * TAU) * 0.62 + Math.sin(t * pace * 1.83 + hash(id, 4) * TAU) * 0.28 + Math.sin(t * pace * 3.1 + hash(id, 5) * TAU) * 0.1;
  return give * (w * 0.03 - 0.008 + rock * w * 0.021);
}

// ------------------------------------------------------------------------------------------------------------- smoke

/** A puff: a loose heap of soft lumps, paler on the side of the light. Several, so no two in a column match. */
export function puff(n: number, tone: 'smoke' | 'dust'): Pad {
  return sprite(`puff/${tone}/${n}`, 40, 40, g => {
    g.scale(0.625, 0.625);
    const r = stream(n * 71 + 5);
    const lump = (x: number, y: number, q: number, c: string, a: number) => {
      const m = g.createRadialGradient(x, y, 0, x, y, q);
      m.addColorStop(0, `rgba(${c},${a})`);
      m.addColorStop(0.5, `rgba(${c},${a * 0.5})`);
      m.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = m;
      g.fillRect(x - q, y - q, q * 2, q * 2);
    };
    const dark = tone === 'smoke' ? '126,128,130' : '122,100,72';
    const pale = tone === 'smoke' ? '222,220,212' : '186,162,124';
    for (let i = 0; i < 9; i++) { const a = r() * TAU; const d = r() * 13; lump(33 + Math.cos(a) * d, 34 + Math.sin(a) * d, 9 + r() * 9, dark, 0.34); }
    for (let i = 0; i < 8; i++) { const a = r() * TAU; const d = r() * 11; lump(28 + Math.cos(a) * d, 28 + Math.sin(a) * d, 6 + r() * 8, pale, 0.3); }
  });
}

/**
 * Smoke from a chimney at (x, y). It leaves warm and quick, slows, spreads, thins, and is carried off by the wind;
 * `k` is its size (1 for a cottage) and `blow` what `wind` gives there. Give each chimney its own `t` offset, or let
 * its place do it. `N` is how many puffs are in it: fewer will do from far off.
 */
export function smoke(g: Ctx, x: number, y: number, t: number, k = 1, blow = 0.4, N = 18): void {
  const id = Math.round(x * 3 + y * 7);
  const beat = t * 0.105 + hash(id, 1);
  const was = g.globalAlpha;
  for (let i = 0; i < N; i++) {
    const s = beat + i / N;
    const n = Math.floor(s);
    const a = s - n;
    // Each puff is a different one the next time round.
    const h = hash(id + i * 13, n);
    const h2 = hash(id + i * 29, n + 7);
    const rise = 42 * Math.pow(a, 0.72) * (1.12 - blow * 0.38);
    const carry = blow * 58 * Math.pow(a, 1.55) + a * 5;
    const curl = Math.sin(a * 8.5 + h * TAU + t * 0.35) * 4.2 * a;
    const r = (2.5 + 11.5 * Math.pow(a, 0.86) * (0.8 + h2 * 0.45)) * k;
    const thick = ease(a / 0.07) * Math.pow(1 - a, 1.45) * (0.6 + h * 0.24);
    if (thick < 0.012) continue;
    const px = x + (carry + curl) * k;
    const py = y - (rise + Math.cos(a * 7 + h * 5) * 1.8 * a) * k;
    g.globalAlpha = was * thick;
    g.drawImage(puff(Math.floor(h2 * 9), 'smoke'), px - r * 1.15, py - r, r * 2.3, r * 2);
  }
  g.globalAlpha = was;
}

/** Dust knocked up by a falling tree, a load set down or a mason's hammer. `age` 0 to 1 is its whole life. */
export function drawDust(g: Ctx, x: number, y: number, age: number, k = 1, id = 0): void {
  if (age <= 0 || age >= 1) return;
  const was = g.globalAlpha;
  const out = 1 - Math.pow(1 - age, 3);
  for (let i = 0; i < 7; i++) {
    const a = hash(id, i) * TAU;
    const d = (3 + hash(id, i + 20) * 10) * out * k;
    const r = (2 + 5.5 * out * (0.6 + hash(id, i + 40) * 0.7)) * k;
    g.globalAlpha = was * 0.62 * Math.pow(1 - age, 1.5);
    g.drawImage(puff(i % 5, 'dust'), x + Math.cos(a) * d - r, y + Math.sin(a) * d * 0.42 - out * 4 * k * hash(id, i + 60) - r, r * 2, r * 1.7);
  }
  g.globalAlpha = was;
}

/** A splash: drops thrown up and falling back, and a ring going out. `age` 0 to 1. */
export function drawSplash(g: Ctx, x: number, y: number, age: number, k = 1, id = 0): void {
  if (age <= 0 || age >= 1) return;
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  const fade = 1 - age;
  g.lineWidth = 0.7;
  for (const [w, a] of [[1, 0.5], [0.6, 0.34]]) { g.strokeStyle = `rgba(214,232,234,${a * fade})`; g.beginPath(); g.ellipse(0, 0, (1.5 + 8.5 * Math.sqrt(age)) * w, (0.7 + 3.9 * Math.sqrt(age)) * w, 0, 0, TAU); g.stroke(); }
  g.fillStyle = `rgba(232,243,244,${0.85 * Math.sqrt(fade)})`;
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = hash(id, i) * TAU;
    const v = 0.55 + hash(id, i + 11) * 0.45;
    // Thrown up and brought back by its own weight.
    const z = 27 * v * age - 30 * age * age;
    if (z < 0) continue;
    const q = 0.75 * (1 - age * 0.5);
    const px = Math.cos(a) * 9 * v * age;
    const py = Math.sin(a) * 4 * v * age - z;
    g.moveTo(px + q, py);
    g.ellipse(px, py, q * 0.8, q * (1 + Math.abs(0.45 - age)), 0, 0, TAU);
  }
  g.fill();
  g.restore();
}

/** One tongue of flame, from a foot this wide to a tip that has blown over. */
function tongue(g: Ctx, x: number, y: number, w: number, h: number, over: number, curl: number): void {
  g.moveTo(x - w, y);
  g.bezierCurveTo(x - w * 1.25, y - h * 0.34, x - w * 0.2 + over * 0.3 - curl, y - h * 0.55, x + over, y - h);
  g.bezierCurveTo(x + w * 0.35 + over * 0.55 - curl * 0.4, y - h * 0.6, x + w * 1.5, y - h * 0.36, x + w, y);
  g.quadraticCurveTo(x, y + w * 0.5, x - w, y);
}
/**
 * A fire in the open: flame along a foot from (x0, y0) to (x1, y1), `h` high at its best. `blow` is what `wind` gives
 * there. It is red and smoky without and yellow only at the root, as wood and straw burn by daylight.
 */
export function blaze(g: Ctx, x0: number, y0: number, x1: number, y1: number, h: number, t: number, blow: number, id = 0, sparks = 8): void {
  const long = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(6, Math.round(long / (h * 0.15)) + 3);
  const wide = Math.min(h * 0.1, long * 0.24);
  const was = g.globalAlpha;
  for (const [k, c, a] of [[1, '#9c2f16', 0.42], [0.82, '#d95d1b', 0.62], [0.6, '#f59a30', 0.72], [0.36, '#ffdf94', 0.8]] as const) {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const q = hash(id, i);
      // Each leaps, thins and is gone, and springs again from a little to one side.
      const beat = t * (1.5 + q * 1.3) + q * 9;
      const m = Math.floor(beat);
      const b = beat - m;
      const u = clamp((i + 0.5) / n + (hash(i, m) - 0.5) * 0.3);
      const up = ease(b * 3.4) * (0.35 + 0.65 * hash(m, i + id)) * (0.65 + b * 0.45);
      const fade = 1 - ease((b - 0.62) / 0.38);
      const tall = h * up * (1 - Math.abs(u - 0.5) * 0.85) * k;
      const w = wide * (0.45 + k * 0.6) * (0.35 + 0.65 * fade) * (0.8 + q * 0.5);
      const x = x0 + (x1 - x0) * u;
      // At the last it lets go of what it burns, and goes up by itself.
      const off = ease((b - 0.6) / 0.4) * h * 0.34;
      const y = y0 + (y1 - y0) * u - off;
      tongue(g, x + off * blow * 0.4, y, w, tall * (0.5 + 0.5 * fade) + 0.5, tall * (0.02 + blow * 0.3) + Math.sin(t * 5.6 + i * 1.9) * h * 0.06, Math.sin(t * 7.3 + i * 2.7) * h * 0.06);
    }
    g.globalAlpha = was * a;
    g.fillStyle = c;
    g.fill();
  }
  // Sparks go up with the heat and over with the wind.
  if (sparks) {
    g.fillStyle = '#ffcf7a';
    for (let i = 0; i < sparks; i++) {
      const beat = t * (0.55 + hash(id, i + 60) * 0.5) + hash(id, i + 80);
      const a = beat - Math.floor(beat);
      const u = hash(Math.floor(beat), i + id);
      const r = 0.5 * (1 - a) + 0.15;
      const px = x0 + (x1 - x0) * u + blow * 42 * Math.pow(a, 1.4) + Math.sin(a * 11 + i) * 2.4;
      const py = y0 + (y1 - y0) * u - h * 0.6 - a * h * 1.7;
      g.globalAlpha = was * Math.min(1, (1 - a) * 1.6);
      g.fillRect(px - r, py - r, r * 2, r * 2);
    }
  }
  g.globalAlpha = was;
}

/** The dark smoke of thatch or pitch: thick, low and brown, and it goes a long way. */
export function reek(g: Ctx, x: number, y: number, t: number, k: number, blow: number, N = 22): void {
  const id = Math.round(x * 5 + y * 3);
  const beat = t * 0.085 + hash(id, 2);
  const was = g.globalAlpha;
  for (let i = 0; i < N; i++) {
    const s = beat + i / N;
    const n = Math.floor(s);
    const a = s - n;
    const h = hash(id + i * 17, n);
    const h2 = hash(id + i * 31, n + 5);
    const rise = 96 * Math.pow(a, 0.74) * (1.14 - blow * 0.46);
    const carry = blow * 118 * Math.pow(a, 1.4) + a * 8 + (h - 0.5) * 16 * (0.3 + a);
    const r = (6 + 23 * Math.pow(a, 0.8) * (0.75 + h2 * 0.5)) * k;
    const thick = ease(a / 0.06) * Math.pow(1 - a, 1.1) * (0.8 + h * 0.2);
    if (thick < 0.015) continue;
    g.globalAlpha = was * thick;
    g.drawImage(soot(Math.floor(h2 * 5)), x + (carry + Math.sin(a * 7 + h * TAU + t * 0.4) * 6 * a) * k - r * 1.1, y - rise * k - r, r * 2.2, r * 2);
  }
  g.globalAlpha = was;
}
function soot(n: number): Pad {
  return sprite(`soot/${n}`, 48, 48, g => {
    const r = stream(n * 57 + 9);
    const lump = (x: number, y: number, q: number, c: string, a: number) => { const m = g.createRadialGradient(x, y, 0, x, y, q); m.addColorStop(0, `rgba(${c},${a})`); m.addColorStop(0.55, `rgba(${c},${a * 0.45})`); m.addColorStop(1, `rgba(${c},0)`); g.fillStyle = m; g.fillRect(x - q, y - q, q * 2, q * 2); };
    for (let i = 0; i < 11; i++) { const a = r() * TAU; const d = r() * 11; lump(25 + Math.cos(a) * d, 26 + Math.sin(a) * d, 8 + r() * 6, '48,42,38', 0.42); }
    for (let i = 0; i < 6; i++) { const a = r() * TAU; const d = r() * 8; lump(20 + Math.cos(a) * d, 19 + Math.sin(a) * d, 5 + r() * 5, '138,126,112', 0.3); }
  });
}

/** Firelight on whatever is round it, never quite steady: `r` is how far it reaches. */
export function glow(g: Ctx, x: number, y: number, r: number, t: number): void {
  const id = Math.round(x * 5 + y * 11);
  const h = hash(id, 1) * 40;
  const flick = 0.8 + 0.09 * Math.sin(t * 7.1 + h) + 0.07 * Math.sin(t * 11.7 + h * 2.3) * Math.sin(t * 1.9 + h) + 0.04 * Math.sin(t * 23 + h);
  const c = sprite('glow', 96, 96, q => {
    const m = q.createRadialGradient(48, 48, 0, 48, 48, 48);
    m.addColorStop(0, 'rgba(255,164,82,.6)');
    m.addColorStop(0.18, 'rgba(246,134,54,.34)');
    m.addColorStop(0.5, 'rgba(214,92,32,.12)');
    m.addColorStop(1, 'rgba(200,84,24,0)');
    q.fillStyle = m;
    q.fillRect(0, 0, 96, 96);
  });
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha *= flick;
  const q = r * (0.95 + flick * 0.06);
  g.drawImage(c, x - q, y - q * 0.72, q * 2, q * 1.44);
  g.restore();
}

// ----------------------------------------------------------------------------------------------------------- weather

/** How hard it rains now, 0 to 1: a shower of half a minute or so every few minutes, coming on and passing off. */
export function rainAt(t: number): number {
  const n = Math.floor(t / 150);
  const start = 40 + hash(n, 91) * 60;
  const long = 24 + hash(n, 92) * 22;
  const s = t - n * 150 - start;
  return s < 0 || s > long ? 0 : ease(s / 6) * ease((long - s) / 8) * (0.55 + 0.45 * hash(n, 93));
}

function snow(g: Ctx, w: number, h: number, t: number, density: number): void {
  // Three depths: far flakes are small, faint and slow; near ones large, soft and quick.
  const flake = sprite('flake', 16, 16, q => { const m = q.createRadialGradient(8, 8, 0, 8, 8, 8); m.addColorStop(0, 'rgba(250,252,255,1)'); m.addColorStop(0.55, 'rgba(244,248,252,.85)'); m.addColorStop(1, 'rgba(236,242,250,0)'); q.fillStyle = m; q.fillRect(0, 0, 16, 16); });
  const was = g.globalAlpha;
  const area = (w * h) / 1e6;
  [[340, 1.7, 20, 0.75], [180, 2.4, 34, 0.9], [36, 3.8, 58, 0.7]].forEach(([n, r, v, a], d) => {
    g.globalAlpha = was * a;
    for (let i = 0, k = Math.round(n * area * density); i < k; i++) {
      const p = hash(i, d * 10 + 1);
      const q = hash(i, d * 10 + 2);
      const own = 0.75 + hash(i, d * 10 + 3) * 0.5;
      const y = frac(q + (t * v * own) / (h + 20)) * (h + 20) - 10;
      const blow = wind(t, (p * w) / 2) - 0.4;
      const x = frac(p + (t * v * 0.42 * own + blow * 26 * (d + 1) * 0.5 + Math.sin(t * (0.7 + own * 0.7) + i) * (3 + d * 3)) / (w + 20)) * (w + 20) - 10;
      const s = r * own;
      g.drawImage(flake, x - s, y - s, s * 2, s * 2);
    }
  });
  g.globalAlpha = was;
}

export function rain(g: Ctx, w: number, h: number, t: number, density: number): void {
  const area = (w * h) / 1e6;
  g.lineCap = 'butt';
  for (const [d, n, len, v, a, lw] of [[0, 360, 10, 560, 0.24, 0.8], [1, 170, 17, 780, 0.32, 1.05]]) {
    g.strokeStyle = `rgba(206,218,226,${a * Math.min(1, 0.4 + density)})`;
    g.lineWidth = lw;
    g.beginPath();
    for (let i = 0, k = Math.round(n * area * density); i < k; i++) {
      const own = 0.85 + hash(i, d + 53) * 0.3;
      const fall = hash(i, d + 51) + (t * v * own) / (h + 40);
      const y = frac(fall) * (h + 40) - 20;
      const x = frac(hash(i, d + 57) + Math.floor(fall) * 0.618) * (w + 60) - 30 + y * 0.16;
      g.moveTo(x, y);
      g.lineTo(x + len * 0.16, y + len);
    }
    g.stroke();
  }
  // Where the drops land.
  g.strokeStyle = `rgba(214,226,232,${0.36 * Math.min(1, density + 0.3)})`;
  g.lineWidth = 0.7;
  g.beginPath();
  for (let i = 0, k = Math.round(110 * area * density); i < k; i++) {
    const s = t * 2.6 + hash(i, 71);
    const n = Math.floor(s);
    const a = s - n;
    const x = hash(i, n) * w;
    const y = hash(i + 999, n) * h;
    const r = 0.6 + a * 2.2;
    g.moveTo(x + r, y);
    g.ellipse(x, y, r, r * 0.45, 0, 0, TAU);
  }
  g.stroke();
}

function leaves(g: Ctx, w: number, h: number, t: number, density: number): void {
  const C = ['#c08a3a', '#9a6229', '#d2ab52', '#8f7a38', '#b0713a'];
  const n = Math.round(42 * ((w * h) / 1e6) * density);
  for (let i = 0; i < n; i++) {
    const own = 0.7 + hash(i, 31) * 0.6;
    const cross = hash(i, 32) + (t * 44 * own) / (w + 60);
    const lap = Math.floor(cross);
    const x = frac(cross) * (w + 60) - 30;
    const drop = hash(i, 33 + lap) + (t * 17 * own) / (h + 40);
    // A leaf falls in swoops: it slides one way, stalls, and slides back.
    const ph = t * (1.5 + own) + i * 2.4;
    const y = frac(drop) * (h + 40) - 20 + Math.sin(ph) * 6;
    const s = 2 + own * 1.7;
    g.save();
    g.translate(x + Math.cos(ph) * 11, y);
    g.rotate(Math.cos(ph) * 0.9 + i);
    g.scale(1, 0.28 + 0.72 * Math.abs(Math.sin(ph * 0.83 + i)));
    g.fillStyle = C[i % C.length];
    g.beginPath();
    g.moveTo(-s, 0);
    g.quadraticCurveTo(-s * 0.2, -s * 0.8, s, 0);
    g.quadraticCurveTo(-s * 0.2, s * 0.8, -s, 0);
    g.fill();
    g.restore();
  }
}

/**
 * What is in the air, over the whole screen (screen pixels, no camera): snow in winter, leaves in autumn, a shower now
 * and then in spring, and rarely in autumn. `density` scales it; 0 draws nothing.
 */
export function drawWeather(g: Ctx, w: number, h: number, t: number, season: number, density = 1): void {
  if (density <= 0) return;
  g.save();
  if (season === 3) {
    // Snow comes and goes, and is never quite gone.
    snow(g, w, h, t, density * (0.5 + 0.5 * ease(0.5 + 0.7 * Math.sin(t * 0.035 + 1))));
  } else if (season === 2) leaves(g, w, h, t, density);
  if (season === 0 || season === 2) {
    const r = rainAt(t + season * 777) * density * (season === 2 ? 0.7 : 1);
    if (r > 0.02) { g.fillStyle = `rgba(70,84,96,${0.13 * Math.min(1, r)})`; g.fillRect(0, 0, w, h); rain(g, w, h, t, r); }
  }
  g.restore();
}

// ------------------------------------------------------------------------------------------------------------- light

/**
 * For each season: the tone laid over the picture, warm from the upper left to cool at the lower right, and the dark of
 * the edge. The tone deepens what is dark and lifts what is light, so it never lies over the ground like a mist.
 */
const LIGHT: readonly { sun: number[]; mid: number[]; dusk: number[]; edge: number[] }[] = [
  { sun: [255, 238, 176, 0.62], mid: [232, 222, 170, 0.34], dusk: [104, 128, 136, 0.34], edge: [10, 16, 14, 0.34] },
  { sun: [255, 224, 146, 0.68], mid: [246, 214, 146, 0.4], dusk: [104, 108, 136, 0.34], edge: [14, 12, 8, 0.36] },
  { sun: [255, 216, 146, 0.62], mid: [248, 214, 158, 0.34], dusk: [112, 100, 120, 0.34], edge: [18, 11, 8, 0.4] },
  { sun: [246, 232, 208, 0.34], mid: [168, 184, 206, 0.24], dusk: [54, 84, 132, 0.46], edge: [8, 16, 30, 0.4] },
];
const rgba = (c: number[], k = 1): string => `rgba(${c.slice(0, 3).map(Math.round).join()},${(c[3] * k).toFixed(3)})`;

/** The light goes from one season to the next in so many steps. */
export const lightStep = (through: number): number => Math.round(ease((clamp(through, 0, 1.4) - 0.6) / 0.8) * 24);
/**
 * The light over everything, laid on last in screen pixels. `through` (0 to 1, how much of the season has gone) carries
 * it on toward the next, halfway by its end, and from 1 to 1.4 the rest of the way as the season turns.
 */
export function drawLight(g: Ctx, w: number, h: number, season: number, t: number, through = 0.4, /** Only the darker edge, for a third of the cost. */ edgeOnly = false, /** Only on these pieces of the canvas, in its points: left, top, width and height. */ rects: readonly (readonly [number, number, number, number])[] | null = null): void {
  const p = lightStep(through);
  const a = LIGHT[((season % 4) + 4) % 4];
  const b = LIGHT[(season + 1) % 4];
  const now = (k: 'sun' | 'mid' | 'dusk' | 'edge') => a[k].map((v, i) => v + ((b[k][i] - v) * p) / 24);
  // Kept at the very size of the screen: fitting a small picture to it, or reckoning it afresh, costs three times as much every frame. Only on a large sharp screen are they kept small.
  const m = g.getTransform().a;
  let [ew, eh] = [Math.round(w * m), Math.round(h * m)];
  if (ew * eh > 2.6e6) [ew, eh] = [240, 150];
  const key = `${season}/${p}/${ew}/${eh}`;
  const layer = (kind: 'tone' | 'edge', draw: (q: CanvasRenderingContext2D) => void): HTMLCanvasElement | null => {
    const old = layers[kind];
    if (old?.key === key) return old.c;
    const c = old?.c ?? document.createElement('canvas');
    c.width = ew;
    c.height = eh;
    const q = c.getContext('2d');
    // No room for one more: the day goes without its light, and what was asked for is given back.
    if (!q) { c.width = c.height = 0; return null; }
    q.scale(ew / 240, eh / 150);
    draw(q);
    layers[kind] = { key, c };
    return c;
  };
  const tone = edgeOnly ? null : layer('tone', q => {
    const l = q.createLinearGradient(0, 0, 240, 150);
    l.addColorStop(0, rgba(now('sun')));
    l.addColorStop(0.5, rgba(now('mid')));
    l.addColorStop(1, rgba(now('dusk')));
    q.fillStyle = l;
    q.fillRect(0, 0, 240, 150);
  });
  const edge = layer('edge', q => {
    q.scale(1, 0.66);
    const e = q.createRadialGradient(118, 108, 78, 120, 113, 176);
    e.addColorStop(0, rgba(now('edge'), 0));
    e.addColorStop(0.5, rgba(now('edge'), 0.26));
    e.addColorStop(1, rgba(now('edge')));
    q.fillStyle = e;
    q.fillRect(0, 0, 240, 228);
  });
  const was = g.globalAlpha;
  const at = g.getTransform();
  g.setTransform(1, 0, 0, 1, 0, 0);
  const [W, H] = [w * m, h * m];
  const put = (c: HTMLCanvasElement) => { if (rects && c.width === g.canvas.width) for (const [x, y, w, h] of rects) g.drawImage(c, x, y, w, h, x, y, w, h); else if (Math.abs(c.width - W) < 1.5 && Math.abs(c.height - H) < 1.5) g.drawImage(c, 0, 0); else g.drawImage(c, 0, 0, W, H); };
  // The day is never quite even: thin cloud passes over the sun.
  g.globalAlpha = was * (0.93 + 0.07 * Math.sin(t * 0.09));
  g.globalCompositeOperation = 'soft-light';
  if (tone) put(tone);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = was;
  if (edge) put(edge);
  g.setTransform(at);
}
const layers: Partial<Record<'tone' | 'edge', { key: string; c: HTMLCanvasElement }>> = {};
