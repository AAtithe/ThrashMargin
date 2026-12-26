/**
 * Paints one square of the ground. Runs in a worker (groundWorker.ts); pure of the page.
 *
 * Three steps. Which point of the ground shows at each pixel is worked out first, column by column, so near slopes
 * cover far ones. The slow fields (light, moss, rock, how far to the water) are then read on a coarse net and
 * stretched between, and every pixel takes its colour from them and from a few fine textures made once: blades, soil
 * and rock. Last come the things that stand in the grass: tufts, flowers, heather, reeds, stones.
 *
 * Everything is placed from where it is on the ground, never from the square, so squares meet without a join.
 */
import { NOISE, TOP, noise, type Ground } from './ground';
import { stream } from './kit';

/** Pixels along a side of a square. At `res` 1 it covers as many pixels of the world, at 2 half as many. */
export const CHUNK = 512;
export type Res = 1 | 2;

const smooth = (t: number) => { const k = t < 0 ? 0 : t > 1 ? 1 : t; return k * k * (3 - 2 * k); };
type Rgb = readonly [number, number, number];
const hex = (c: string): Rgb => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const hexes = (...c: string[]) => c.map(hex);

interface Look {
  grass: Rgb; dry: Rgb; lush: Rgb; moor: Rgb; bracken: Rgb; heather: Rgb;
  soil: Rgb; peat: Rgb; deep: Rgb; shallow: Rgb; bed: Rgb; rock: Rgb;
  blade: Rgb[]; flowers: Rgb[]; bloom: Rgb[]; fern: Rgb[]; reed: Rgb[]; rush: Rgb[];
}
const LOOK: Look[] = [
  { // spring
    grass: hex('#617538'), dry: hex('#828147'), lush: hex('#4d6830'), moor: hex('#7c7b47'), bracken: hex('#746440'), heather: hex('#57503a'),
    soil: hex('#6d573b'), peat: hex('#40342a'), deep: hex('#2b4c52'), shallow: hex('#546e66'), bed: hex('#75694c'), rock: hex('#898476'),
    blade: hexes('#7f9a4c', '#93a85a', '#46632b', '#38531f'), flowers: hexes('#ece4b8', '#e2c94e', '#f0ede0', '#b9a3cf'),
    bloom: hexes('#5f5640', '#6d6449', '#4b4635'), fern: hexes('#8a6b3d', '#74893c', '#5d4a2c'), reed: hexes('#8f8a55', '#6f8443', '#55692f'), rush: hexes('#5f6b3a', '#7d8148', '#444d2a'),
  },
  { // summer
    grass: hex('#56692f'), dry: hex('#857f4b'), lush: hex('#43582a'), moor: hex('#7b7a49'), bracken: hex('#4e6b2f'), heather: hex('#4f4639'),
    soil: hex('#705a3d'), peat: hex('#3f3229'), deep: hex('#25424a'), shallow: hex('#4b6660'), bed: hex('#786b4d'), rock: hex('#8a8577'),
    blade: hexes('#728c45', '#8b9a54', '#3e5a28', '#314a1e'), flowers: hexes('#ebe5cf', '#dcbf4c', '#c08da0', '#f0eee2'),
    bloom: hexes('#6d5359', '#7b5f69', '#4b4a33'), fern: hexes('#56723a', '#647c3b', '#38501f'), reed: hexes('#7f8c4a', '#64803c', '#46602a'), rush: hexes('#586a35', '#77824a', '#3a4825'),
  },
  { // autumn
    grass: hex('#6d7038'), dry: hex('#94834b'), lush: hex('#556233'), moor: hex('#94834f'), bracken: hex('#8a5a30'), heather: hex('#4e4234'),
    soil: hex('#6b5238'), peat: hex('#3d3027'), deep: hex('#293d42'), shallow: hex('#50645f'), bed: hex('#6f5f45'), rock: hex('#868073'),
    blade: hexes('#94894a', '#aa9a5b', '#565a2b', '#474821'), flowers: [],
    bloom: hexes('#5f4d3e', '#6b5545', '#43382b'), fern: hexes('#a5683a', '#b98148', '#5f3c22'), reed: hexes('#a58f58', '#8c7a45', '#62552f'), rush: hexes('#77693b', '#96844f', '#4a4228'),
  },
  { // winter: what shows where the snow has blown thin
    grass: hex('#77754d'), dry: hex('#928760'), lush: hex('#6b6849'), moor: hex('#8d8360'), bracken: hex('#775941'), heather: hex('#514540'),
    soil: hex('#5f5344'), peat: hex('#3a322d'), deep: hex('#1d313d'), shallow: hex('#3b4f57'), bed: hex('#5b564a'), rock: hex('#777980'),
    blade: hexes('#9a8f64', '#aca079', '#676043', '#544e36'), flowers: [],
    bloom: hexes('#5b4b44', '#6b5a50', '#3d3530'), fern: hexes('#86603f', '#9b7650', '#513b29'), reed: hexes('#a8976c', '#8b7c57', '#5e543c'), rush: hexes('#7a6f4e', '#998b66', '#4a4433'),
  },
];
const SNOW: Rgb = [226, 232, 236];
const SNOW_SHADE: Rgb = [137, 158, 184];
const SHINGLE: Rgb[] = [hex('#93866b'), hex('#97896b'), hex('#8c7f67'), hex('#8d8b86')];

// ---- Textures, made once where they are first wanted. 1024 texels to 512 pixels of the world, and they wrap. -----
const SIDE = 1024;
interface Tiles { blade: Int8Array; soil: Int8Array; wide: Int8Array; rock: Int8Array; heath: Int8Array }
type Mips = [Tiles, Tiles];
let made: Mips | null = null;

function bytes(f: Float32Array, gain: number): Int8Array {
  const o = new Int8Array(f.length);
  for (let i = 0; i < f.length; i++) { const v = f[i] * gain; o[i] = v > 127 ? 127 : v < -127 ? -127 : v; }
  return o;
}

/** Noise in octaves, each a cell size and a strength. Fine ones make soil, broad ones the patches a man's length across. */
function noiseTile(octaves: readonly (readonly [number, number])[], gain: number, seed: number): Int8Array {
  const f = new Float32Array(SIDE * SIDE);
  octaves.forEach(([cell, amp], k) => {
    const n = SIDE / cell;
    const o = seed + k * 61;
    const left = new Uint8Array(SIDE);
    const right = new Uint8Array(SIDE);
    const ease = new Float32Array(SIDE);
    for (let x = 0; x < SIDE; x++) { const i = (x / cell) | 0; left[x] = i + o; right[x] = ((i + 1) % n) + o; ease[x] = smooth(x / cell - i); }
    for (let y = 0; y < SIDE; y++) {
      const p = left[y] << 8;
      const q = right[y] << 8;
      const b = ease[y];
      for (let x = 0; x < SIDE; x++) {
        const a = ease[x];
        const u = NOISE[p | left[x]] * (1 - a) + NOISE[p | right[x]] * a;
        const v = NOISE[q | left[x]] * (1 - a) + NOISE[q | right[x]] * a;
        f[y * SIDE + x] += amp * (u + (v - u) * b - 0.5);
      }
    }
  });
  return bytes(f, gain);
}

/** Blades: thousands of short strokes, dark at the foot and pale at the tip, leaning with the wind and in clumps. */
function bladeTile(soil: Int8Array): Int8Array {
  const f = new Float32Array(SIDE * SIDE);
  const r = stream(4021);
  for (let i = 0; i < 60000; i++) {
    const x = r() * SIDE;
    const y = r() * SIDE;
    const clump = soil[(y | 0) * SIDE + (x | 0)] / 127;
    const len = 4 + r() * 7 + clump * 4;
    const lean = (r() - 0.36) * 0.9;
    const tone = (r() < 0.52 ? 1 : -0.8) * (0.5 + r() * 0.75) + clump * 0.25;
    for (let s = 0; s < len; s++) {
      const k = s / len;
      const px = x + lean * s * (0.6 + k * 0.6);
      const X = px | 0;
      const u = px - X;
      const row = ((y - s) & (SIDE - 1)) * SIDE;
      const v = tone * (0.25 + k) - (1 - k) * 0.3;
      const a = row + (X & (SIDE - 1));
      const b = row + ((X + 1) & (SIDE - 1));
      f[a] += (v - f[a]) * (1 - u) * 0.75;
      f[b] += (v - f[b]) * u * 0.75;
    }
  }
  return bytes(f, 118);
}

const ROCKY = 512;
/** Rock: broken into blocks, each face set at its own angle to the light, with dark cracks between. */
function rockTile(soil: Int8Array): Int8Array {
  const f = new Float32Array(ROCKY * ROCKY);
  for (const [n, m, amp, crack] of [[6, 8, 0.66, 0.06], [17, 21, 0.42, 0.08]]) {
    const cw = ROCKY / n;
    const ch = ROCKY / m;
    const r = stream(n * 7 + 1);
    const c = Array.from({ length: n * m }, () => ({ x: r(), y: r(), l: r() * 2 - 1, gx: (r() - 0.7) * 1.4, gy: (r() - 0.75) * 1.5 }));
    for (let y = 0; y < ROCKY; y++) for (let x = 0; x < ROCKY; x++) {
      const w = soil[y * 2 * SIDE + x * 2] / 127;
      const w2 = soil[((y * 2 + 311) & (SIDE - 1)) * SIDE + ((x * 2 + 97) & (SIDE - 1))] / 127;
      const u = x / cw + w * 0.32;
      const v = y / ch + w2 * 0.32;
      const i = Math.floor(u);
      const j = Math.floor(v);
      let a = 9;
      let b = 9;
      let best = c[0];
      let bx = 0;
      let by = 0;
      for (let q = -1; q < 2; q++) for (let p = -1; p < 2; p++) {
        const k = c[((j + q + m) % m) * n + ((i + p + n) % n)];
        const dx = i + p + k.x - u;
        const dy = j + q + k.y - v;
        const d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; best = k; bx = dx; by = dy; } else if (d < b) b = d;
      }
      const edge = Math.sqrt(b) - Math.sqrt(a);
      const face = best.l * 0.72 - (bx * best.gx + by * best.gy) * 0.42 + (by + bx * 0.7) * 0.2;
      f[y * ROCKY + x] += amp * face - (edge < crack ? (1 - edge / crack) * 0.75 * amp : 0);
    }
  }
  for (let i = 0; i < f.length; i++) f[i] += soil[(i * 5) % soil.length] * 0.0019;
  return bytes(f, 105);
}

/** Low growth seen from above, heather or fern: cushions crowded together, each lit on its left and dark where it meets the next. */
function heathTile(soil: Int8Array): Int8Array {
  const f = new Float32Array(ROCKY * ROCKY).fill(-0.7);
  const r = stream(611);
  for (let i = 0; i < 5200; i++) {
    const x = r() * ROCKY;
    const y = r() * ROCKY;
    const a = 3 + r() * 8;
    const b = a * (0.6 + r() * 0.15);
    const tone = (r() - 0.5) * 0.5;
    for (let q = Math.floor(y - b); q <= y + b; q++) for (let p = Math.floor(x - a); p <= x + a; p++) {
      const k = (q & (ROCKY - 1)) * ROCKY + (p & (ROCKY - 1));
      const u = (p - x) / a;
      const v = (q - y) / b;
      const d = Math.sqrt(u * u + v * v) + soil[(k * 2 + 5) % soil.length] / 260;
      if (d > 1) continue;
      const l = tone - u * 0.42 - v * 0.62 - d * d * d * 0.45 + 0.22 + (NOISE[(k * 31) & 65535] - 0.5) * 0.9;
      f[k] += (l - f[k]) * Math.min(1, (1 - d) * 3);
    }
  }
  return bytes(f, 112);
}

/** The same at half the size, for squares painted at one pixel to one. */
function half(t: Int8Array): Int8Array {
  const side = Math.sqrt(t.length);
  const n = side / 2;
  const o = new Int8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * 2 * side + x * 2;
    o[y * n + x] = (t[k] + t[k + 1] + t[k + side] + t[k + side + 1]) / 3.2;
  }
  return o;
}
function tiles(): Mips {
  if (!made) {
    const soil = noiseTile([[64, 0.4], [16, 0.32], [8, 0.2], [4, 0.2], [2, 0.16]], 330, 3);
    const t = { soil, wide: noiseTile([[256, 0.3], [128, 0.36], [64, 0.26], [32, 0.2], [8, 0.1]], 330, 97), blade: bladeTile(soil), rock: rockTile(soil), heath: heathTile(soil) };
    made = [{ soil: half(t.soil), wide: half(t.wide), blade: half(t.blade), rock: half(t.rock), heath: half(t.heath) }, t];
  }
  return made;
}

// ---- The slow fields. -----
const F = 14;
/** The steps of a crag: how much rock it takes, and how tall it stands. */
const EDGE = [0.34, 0.74];
const TALL = [10, 12];
const [SHORE, LIGHT, PATCH, MOSS, UP, ROCK, WX, WY, BECK, WILD, CAST, FORD, POOL, MASS] = Array.from({ length: F }, (_, i) => i);

/** The small swells of the ground, which the rules' heights are too coarse to hold. For its light only. */
const swell = (x: number, y: number): number => noise(x * 0.011 + 3, y * 0.013) * 74 + noise(x * 0.031, y * 0.036 + 9) * 19;

/** On the fell, ribs and gullies run down the slope. */
const ribs = (x: number, y: number) => noise(x * 0.0105 + noise(x * 0.004, y * 0.006) * 3, y * 0.0032 + 17) * 150 + noise(x * 0.031, y * 0.009 + 50) * 34;

function fields(gr: Ground, x: number, y: number, o: Float32Array, k: number): void {
  const shore = gr.shore(x, y);
  const beck = gr.beckAt(x, y);
  const a = noise(x * 0.0062, y * 0.0075);
  const b = noise(x * 0.019 + 9, y * 0.023);
  const c = noise(x * 0.052, y * 0.066 + 5);
  const h = gr.heightAt(x, y);
  const moss = gr.read(gr.moss, x, y);
  const crag = gr.read(gr.crag, x, y);
  const wet = smooth((shore + 30) / 30);
  o[k + SHORE] = shore;
  const e = 5;
  const tilt = ((swell(x + e, y) - swell(x - e, y)) * 0.8 + (swell(x, y + e) - swell(x, y - e)) * 0.35) / (e * 2);
  const rib = h > 80 ? smooth((h - 80) / 150) * ((ribs(x + 6, y) - ribs(x - 6, y)) / 12) * 0.33 : 0;
  o[k + LIGHT] = gr.read(gr.shade, x, y) * (1 - wet * 0.8) + rib + tilt * (1 - wet * 0.85) * (1 - smooth(moss * 1.6) * 0.6) * (1 - smooth((h - 170) / 160) * 0.5) * 0.8;
  o[k + PATCH] = (a * 0.5 + b * 0.32 + c * 0.18 - 0.5) * 2.4;
  o[k + MOSS] = moss + (b - 0.5) * 0.46 + (c - 0.5) * 0.24;
  o[k + UP] = h + (b - 0.5) * 60 + (c - 0.5) * 34 + (a - 0.5) * 60;
  const ridge = h > 80 ? noise(x * 0.0125 + 20, y * 0.031) * 0.75 + noise(x * 0.04, y * 0.07 + 8) * 0.25 + noise(x * 0.0037, y * 0.005 + 70) * 0.5 - 0.885 : -1;
  const high = smooth((h - 90) / 130);
  const bones = smooth(ridge * 7) * high;
  // How tall it stands changes more slowly than where it is, or its brow would fold over itself.
  o[k + MASS] = Math.min(1.3, crag * 1.3 + smooth((ridge + 0.03) * 4.4) * high * 1.2);
  o[k + ROCK] = Math.min(1.2, crag * 1.5 + bones + (c - 0.5) * 0.6 * Math.min(1, (crag + bones) * 4) + (noise(x * 0.12, y * 0.15) - 0.5) * 0.2 * Math.min(1, (crag + bones) * 5));
  o[k + WX] = (noise(x * 0.0075 + 60, y * 0.0075) - 0.5) * 60;
  o[k + WY] = (noise(x * 0.0075, y * 0.0075 + 90) - 0.5) * 60;
  o[k + BECK] = beck;
  o[k + WILD] = noise(x * 0.0105 + 31, y * 0.013 + 7) * 0.65 + b * 0.2 + c * 0.15;
  o[k + CAST] = gr.read(gr.cast, x, y);
  o[k + POOL] = noise(x * 0.026 + 14, y * 0.06 + 3) * 0.75 + noise(x * 0.07, y * 0.13) * 0.25;
  o[k + FORD] = gr.read(gr.ford, x, y);
}

/** The square whose top left corner is (cx, cy) in its own steps, as pixels ready for a canvas. */
export function paintChunk(gr: Ground, season: number, cx: number, cy: number, res: Res = 1): Uint8ClampedArray {
  const out = new Uint8ClampedArray(CHUNK * CHUNK * 4);
  const T = tiles()[res - 1];
  const N = (SIDE / 2) * res;
  const mask = N - 1;
  const L = LOOK[season];
  const winter = season === 3;
  const span = CHUNK / res;
  const x0 = cx * span;
  const y0 = cy * span;
  const px = 1 / res;

  // Which point of the ground shows at each pixel. Between rows of the height field the slope is even, so whole runs are laid at once.
  const seen = new Float32Array(CHUNK * CHUNK).fill(-1);
  const depth = gr.map.h * 55 + 200;
  const SEG = 16;
  let near = -1;
  let far = 1e9;
  for (let i = 0; i < CHUNK; i++) {
    const x = x0 + (i + 0.5) * px;
    const from = Math.max(0, Math.floor((y0 - TOP) / SEG) * SEG - SEG);
    let s0 = TOP + from - gr.heightAt(x, from) - y0;
    for (let y = from; y < depth; y += SEG) {
      const s1 = TOP + y + SEG - gr.heightAt(x, y + SEG) - y0;
      if (y - 490 + TOP > y0 + span) break;
      if (s1 > s0 && s1 > 0 && s0 < span) {
        const a = Math.max(0, Math.ceil(s0 * res - 0.5));
        const b = Math.min(CHUNK - 1, Math.floor(s1 * res - 0.5));
        const k = SEG / (s1 - s0);
        for (let q = a; q <= b; q++) seen[q * CHUNK + i] = y + ((q + 0.5) * px - s0) * k;
        if (b >= a) { if (y < far) far = y; if (y + SEG > near) near = y + SEG; }
      }
      s0 = s1;
    }
  }

  // The slow fields on a net of the ground.
  const STEP = res === 2 ? 4 : 8;
  const gx = Math.floor(x0 / STEP) - 4;
  const gy = Math.floor(Math.max(0, far) / STEP) - 5;
  const gw = Math.ceil(span / STEP) + 8;
  const gh = near < 0 ? 0 : Math.ceil(near / STEP) - gy + 4;
  const net = new Float32Array(gw * gh * F);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) fields(gr, (gx + i) * STEP, (gy + j) * STEP, net, (j * gw + i) * F);

  const at = new Float32Array(F);
  const bank = (x: number, y: number, f: number): number => {
    const a = Math.max(0, Math.min(gw - 1.01, x / STEP - gx));
    const b = Math.max(0, Math.min(gh - 1.01, y / STEP - gy));
    const i = a | 0;
    const j = b | 0;
    const u = a - i;
    const v = b - j;
    const k = (j * gw + i) * F + f;
    return (net[k] * (1 - u) + net[k + F] * u) * (1 - v) + (net[k + gw * F] * (1 - u) + net[k + gw * F + F] * u) * v;
  };

  // The colour in hand. In an array, because numbers shared with the small functions below are slow as plain variables.
  const C = new Float64Array(3);
  const put = (t: Rgb, k: number) => { C[0] += (t[0] - C[0]) * k; C[1] += (t[1] - C[1]) * k; C[2] += (t[2] - C[2]) * k; };
  const tint = (r: number, g: number, b: number, k: number) => { C[0] += (r - C[0]) * k; C[1] += (g - C[1]) * k; C[2] += (b - C[2]) * k; };
  const shingle = SHINGLE[season];
  for (let q = 0; q < CHUNK; q++) {
    const sy = y0 + (q + 0.5) * px;
    for (let i = 0; i < CHUNK; i++) {
      const k = q * CHUNK + i;
      const y = seen[k];
      const x = x0 + (i + 0.5) * px;
      const o = k * 4;
      if (y < 0) {
        // Beyond the last fell there is only cloud, seen from above.
        const c = cloud(x, sy);
        out[o] = 138 + c * 52; out[o + 1] = 152 + c * 46; out[o + 2] = 162 + c * 40; out[o + 3] = 255;
        continue;
      }
      const a = x / STEP - gx;
      const b = y / STEP - gy;
      const gi = a | 0;
      const gj = b | 0;
      const u = a - gi;
      const v = b - gj;
      const p = (gj * gw + gi) * F;
      const p2 = p + gw * F;
      const w00 = (1 - u) * (1 - v);
      const w10 = u * (1 - v);
      const w01 = (1 - u) * v;
      const w11 = u * v;
      for (let f = 0; f < F; f++) at[f] = net[p + f] * w00 + net[p + F + f] * w10 + net[p2 + f] * w01 + net[p2 + F + f] * w11;

      // The textures lie on the picture, so blades never stretch on a slope. A slow drift keeps their repeat out of sight.
      const tx = ((x + at[WX]) * res) & mask;
      const ty = ((sy + at[WY]) * res) & mask;
      const blade = T.blade[ty * N + tx] / 127;
      const soil = T.soil[ty * N + (((tx * 1 + 37 * res)) & mask)] / 127;
      // Patches a man's length across.
      const wide = T.wide[(((sy - at[WX]) * res) & mask) * N + (((x + at[WY]) * res) & mask)] / 127;

      const beck = at[BECK] + soil * 1.6;
      const river = at[SHORE] + soil * 1.3;
      const inside = Math.max(river, beck);
      let light = at[LIGHT];
      const cast = at[CAST];
      if (inside > 0) {
        // Water: the bed shows through at the edge, and the bank stands over it and shades it.
        const isBeck = beck > river;
        const deep = isBeck ? smooth((beck + 1) / 8) * 0.72 : smooth((river + wide * 9 + soil * 2.5) / 21) * (1 - at[FORD] * 0.75);
        const c = L.bed;
        const g = 1 + soil * 0.62 + blade * 0.1;
        C[0] = c[0] * g; C[1] = c[1] * g; C[2] = c[2] * g;
        put(L.shallow, Math.min(0.88, 0.16 + deep * 1.3));
        put(L.deep, deep * 0.94);
        const t = 1 + wide * 0.09 + soil * 0.035;
        C[0] *= t; C[1] *= t; C[2] *= t;
        const reach = isBeck ? 3.2 : 11;
        const over = Math.max(bank(x - reach, y - reach * 0.5, SHORE), bank(x - reach, y - reach * 0.5, BECK) * 1.6);
        const north = Math.max(bank(x, y - 5, SHORE), bank(x, y - (isBeck ? 3 : 5), BECK) * 1.6);
        tint(9, 17, 22, 0.42 * smooth((reach * 0.7 - over) / (reach * 1.5)) + 0.16 * smooth(1 - (north + 2) / 6));
        // A line of light where it laps the lit side, broken.
        if (inside < 1.5 && soil > 0.02) tint(176, 184, 172, 0.26);
        if (winter && inside < 1.5 + wide * 8 + soil * 3.5) tint(176, 194, 206, 0.55);
        light *= 0.25;
      } else {
        const dry = at[PATCH] + wide * 0.34 + soil * 0.14;
        const up = at[UP] + wide * 26 + soil * 18;
        const wild = at[WILD] + wide * 0.09 + soil * 0.05;
        let grassy = 1;
        C[0] = L.grass[0]; C[1] = L.grass[1]; C[2] = L.grass[2];
        if (dry > 0) put(L.dry, smooth(dry * 1.15) * 0.75);
        else put(L.lush, smooth(-dry * 1.6));
        const fell = smooth((up - 46) / 90);
        put(L.moor, fell * 0.8);
        if (fell > 0) {
          const brack = smooth((wild - 0.53) * 11) * smooth((up - 52) / 40) * (1 - smooth((up - 210) / 80));
          put(L.bracken, brack * 0.8);
          put(L.heather, smooth((0.51 - wild) * 9) * smooth((up - 90) / 60) * 0.85);
          const heath = smooth((0.51 - wild) * 9) * smooth((up - 90) / 60);
          if (heath > 0 || brack > 0) {
            const low = T.heath[(ty & (N / 2 - 1)) * (N / 2) + (tx & (N / 2 - 1))] / 127;
            const h = Math.max(heath, brack);
            put(brack > heath ? L.fern[1] : wide > -0.05 ? L.bloom[1] : L.bloom[0], h * smooth(low * 1.2 + 0.05) * (brack > heath ? 0.7 : 0.6));
            const g = 1 + (low * 0.44 + blade * 0.16) * h;
            C[0] *= g; C[1] *= g; C[2] *= g;
            grassy -= h * 0.8;
          }
        }
        // Worn and stony places, never many.
        const bare = smooth((soil * 0.6 + wide * 0.75 - 0.5) * 5) * 0.5;
        put(L.soil, bare);
        grassy -= bare * 0.7;
        const moss = at[MOSS] + soil * 0.2 + wide * 0.16 + blade * 0.06;
        let pool = 0;
        let still = 0;
        if (moss > 0.26) {
          const m = smooth((moss - 0.26) * 2.6);
          put(L.peat, m * (0.66 + wide * 0.3));
          if (wide > 0) put(L.rush[1], m * wide * 0.55);
          grassy -= m * 0.35;
          still = (0.36 - at[POOL] - soil * 0.02 - wide * 0.06) * 6.5 - (1 - smooth((moss - 0.36) * 6)) * 1.4;
          pool = smooth(still * 1.5);
        }
        // Crag stands up out of the turf in steps. Each step has a top, shown lifted, and a broken face below it.
        let stony = 0;
        let face = 0;
        if (at[ROCK] > 0.1 || bank(x, y + 12, ROCK) > 0.24) {
          const chip = T.rock[(ty & (N / 2 - 1)) * (N / 2) + (tx & (N / 2 - 1))] / 127;
          // The edge follows only the slower fields: fine grain there would break it into specks.
          const rough = wide * 0.17;
          const c = L.rock;
          // Scree at its foot, and its shadow on the ground to the right.
          const r = at[ROCK] + rough + soil * 0.05 + chip * 0.05;
          const scree = smooth((r - 0.12) * 6) * smooth((chip + soil * 0.6) * 4) * 0.7;
          const sc = 0.82 + chip * 0.5;
          C[0] += (c[0] * sc - C[0]) * scree; C[1] += (c[1] * sc - C[1]) * scree; C[2] += (c[2] * sc - C[2]) * scree;
          tint(12, 17, 24, 0.5 * smooth((bank(x - 11, y - 1, ROCK) + rough * 0.6 - 0.3) * 6));
          tint(14, 15, 14, 0.42 * smooth((at[ROCK] + rough * 0.6 - 0.24) * 9));
          grassy *= 1 - scree;
          const stone = (g: number, k: number, way: number) => {
            C[0] += (c[0] * g + (g > 0.9 ? 6 : 0) - C[0]) * k; C[1] += (c[1] * g + (g > 0.9 ? 4 : 0) - C[1]) * k; C[2] += (c[2] * g + (g < 0.6 ? 5 : 0) - C[2]) * k;
            face += (way - face) * k;
            stony += (1 - stony) * k;
          };
          for (let step = 0; step < 2; step++) {
            const lift = TALL[step] * (0.12 + at[MASS] * 1.15 + wide * 0.2);
            const top = bank(x, y + lift, ROCK) + rough - EDGE[step];
            const foot = at[ROCK] + rough * 0.6 - EDGE[step];
            // Turf creeps up to it and over its lip, so where one ends and the other begins is a few points wide.
            const low = smooth(foot * 26 + 0.4);
            const high = smooth(top * 26 + 0.35 + soil * 0.25);
            if (low <= 0 && high <= 0) break;
            if (low > 0 && high < 1) {
              // The face is in half shade, split from top to bottom, darkest at its foot.
              const split = T.rock[((ty * 0.8) & (N / 2 - 1)) * (N / 2) + ((tx * 2.3) & (N / 2 - 1))] / 127;
              const turn = bank(x + 5, y, ROCK) - bank(x - 5, y, ROCK);
              stone(Math.max(0.34, 0.58 + Math.max(-0.2, Math.min(0.26, turn * 1.1)) + split * 0.6 + chip * 0.32 + soil * 0.2 - smooth(1 - foot * 7) * 0.2), low, -0.9);
            }
            if (high > 0) {
              // The left brow takes the sun, the right falls away from it. Long cracks run through, and hollows hold the damp.
              const turn = bank(x + 5, y + lift, ROCK) - bank(x - 5, y + lift, ROCK);
              const big = T.rock[((ty * 0.45 + 60) & (N / 2 - 1)) * (N / 2) + ((tx * 0.45 + 31) & (N / 2 - 1))] / 127;
              const crack = smooth((-big - 0.3) * 3.4);
              stone(Math.max(0.46, 0.88 + chip * 0.46 + big * 0.13 + soil * 0.16 + wide * 0.16 + Math.max(-0.34, Math.min(0.32, turn * 1.3)) + (1 - smooth(Math.abs(top - 0.03) * 34)) * 0.2 - crack * 0.22), high, 0.42 + chip * 0.22 - crack * 0.3);
            }
          }
          // Lichen, and turf on the ledges.
          if (face > 0 && wide > 0.02) put(L.moor, stony * smooth((wide - 0.1) * 4) * 0.42);
          if (face > 0 && soil > 0.22) put(L.lush, stony * smooth((soil - 0.22) * 5) * 0.45);
          grassy *= 1 - stony;
        }
        const g = 1 + blade * 0.42 * grassy + soil * 0.15 * (1 - stony);
        C[0] *= g; C[1] *= g; C[2] *= g * (1 - blade * 0.05 * grassy);

        // The margin: wet ground, and shingle where the current drops it.
        const river2 = river > -34 ? river : -34;
        let wet = 0;
        if (river2 > -34 || beck > -9) {
          const beach = smooth((at[WILD] - 0.5) * 9 + at[FORD] * 2.4) * smooth((river2 + 13 + wide * 9) / 5) + smooth((beck + 2.2 + soil * 3.4 + wide * 3) / 3) * 0.5;
          if (beach > 0) {
            const s = 0.94 + soil * 0.62;
            const e = Math.min(1, beach);
            C[0] += (shingle[0] * s - C[0]) * e; C[1] += (shingle[1] * s - C[1]) * e; C[2] += (shingle[2] * s - C[2]) * e;
          }
          wet = Math.max(smooth((river2 + 7 + soil * 3) / 7), smooth((beck + 3.5) / 3.5));
          tint(44, 37, 27, wet * (0.36 + wide * 0.3 - Math.min(1, beach) * 0.12));
          // Where the bank faces us its cut side shows, brown and in shade.
          const front = Math.max(bank(x, y + 4.5, SHORE), bank(x, y + 2.6, BECK));
          if (front > 0) tint(58, 46, 33, smooth(front / 3) * Math.max(0.12, 0.62 + soil * 0.5 - Math.min(1, beach) * 0.5));
        }
        if (pool > 0) {
          // Wet peat first, then brown water, darker as it deepens. The far half gives back the sky, in long soft streaks.
          put(L.peat, pool * (0.55 + soil * 0.3));
          const water = smooth(still * 1.7 - 0.42 + soil * 0.16);
          if (water > 0) {
            const deep = smooth(still * 1.1 - 0.2);
            if (winter) tint(150 + wide * 16 - deep * 22, 163 + wide * 14 - deep * 19, 172 + wide * 12 - deep * 14, water * 0.8);
            else {
              tint(L.deep[0] * (1 - deep * 0.3) + 8, L.deep[1] * (0.86 - deep * 0.26) + 4, L.deep[2] * (0.76 - deep * 0.2), water * 0.92);
              const far = smooth((bank(x, y - 9, POOL) - bank(x, y + 9, POOL)) * 6 + 0.42);
              const streak = T.wide[(((sy * 2.6 + 40) * res) & mask) * N + (((x * 0.5) * res) & mask)] / 127;
              tint(142, 160, 164, water * (0.1 + far * (0.3 + streak * 0.34)));
            }
            grassy *= 1 - water;
          }
        }
        if (winter) {
          // Snow lies deep on the high ground and in hollows, thin on the windward side, and the grass comes through.
          const lie = 0.66 + wide * 0.62 + soil * 0.3 + blade * 0.3 * grassy + at[PATCH] * -0.12 + smooth((up - 40) / 160) * 0.5 - light * 0.3
            - Math.min(1, moss > 0.3 ? 0.18 : 0) - wet * 1.1 - smooth(still * 1.7 - 0.5) * 0.9 - stony * (0.4 - face * 0.95);
          const sn = Math.max(0.16, smooth((lie - 0.2) * 1.9)) * (1 - smooth(still * 1.7 - 0.42) * 0.85);
          const s = 0.955 + wide * 0.05 + soil * 0.07 + blade * 0.04;
          C[0] += (SNOW[0] * s - C[0]) * sn; C[1] += (SNOW[1] * s - C[1]) * sn; C[2] += (SNOW[2] * s - C[2]) * sn;
          // Snow goes blue in shade, where grass only goes dark.
          const dim = Math.max(0, Math.min(1, -light * 1.15 + cast * 0.8)) * sn;
          put(SNOW_SHADE, dim * 0.85);
          light *= 1 - sn * 0.72;
          C[0] *= 1 - cast * 0.3 * (1 - sn);
        }
      }
      if (light > 0) tint(255, 226, 150, Math.min(1, light * 1.05) * 0.36);
      else tint(8, 14, 20, Math.min(1, -light * 1.05) * 0.52);
      if (cast > 0 && !winter) tint(12, 19, 32, cast * 0.4);
      // The far fells fade.
      if (y < 700) {
        const c = cloud(x, sy);
        const m = 1 - smooth(y / 700);
        tint(138 + c * 52, 152 + c * 46, 162 + c * 40, Math.min(1, m * 0.42 + smooth(1 - (y - c * 60) / 130) * 0.8));
      }
      out[o] = C[0]; out[o + 1] = C[1]; out[o + 2] = C[2]; out[o + 3] = 255;
    }
  }
  if (near >= 0) grow(new Pen(out, x0, y0, res), gr, season, x0, x0 + span, far, near);
  return out;
}

/** Marks laid straight on the pixels, in the picture's own measure. What falls outside the square is left for its neighbour. */
class Pen {
  constructor(readonly o: Uint8ClampedArray, readonly x0: number, readonly y0: number, readonly res: number) {}
  private dot(i: number, j: number, c: Rgb, a: number): void {
    if (i < 0 || j < 0 || i >= CHUNK || j >= CHUNK || a <= 0) return;
    const k = (j * CHUNK + i) * 4;
    const o = this.o;
    o[k] += (c[0] - o[k]) * a; o[k + 1] += (c[1] - o[k + 1]) * a; o[k + 2] += (c[2] - o[k + 2]) * a;
  }
  off(x: number, y: number, m: number): boolean {
    const s = CHUNK / this.res;
    return x < this.x0 - m || y < this.y0 - m || x > this.x0 + s + m || y > this.y0 + s + m;
  }
  /** A blade: bent over at its tip, and thinner there. */
  blade(x: number, y: number, dx: number, h: number, c: Rgb, a: number, w = 1): void {
    const n = Math.max(2, Math.ceil(h * this.res * 1.15));
    for (let s = 0; s <= n; s++) {
      const t = s / n;
      const X = (x + dx * t * t - this.x0) * this.res - 0.5;
      const j = Math.round((y - h * t * (1 - 0.12 * t) - this.y0) * this.res - 0.5);
      const i = Math.floor(X);
      const u = X - i;
      const k = a * (1 - t * 0.35) * Math.min(1, w);
      this.dot(i, j, c, (1 - u) * k);
      this.dot(i + 1, j, c, u * k);
      if (w > 1.2) this.dot(i + (u > 0.5 ? 2 : -1), j, c, k * (w - 1) * 0.6 * (1 - t));
    }
  }
  /** A soft spot. */
  dab(x: number, y: number, rx: number, ry: number, c: Rgb, a: number, hard = 2): void {
    const s = this.res;
    const X = (x - this.x0) * s - 0.5;
    const Y = (y - this.y0) * s - 0.5;
    const A = rx * s + 0.5;
    const B = ry * s + 0.5;
    for (let j = Math.floor(Y - B); j <= Y + B + 1; j++) for (let i = Math.floor(X - A); i <= X + A + 1; i++) {
      const d = ((i - X) / A) ** 2 + ((j - Y) / B) ** 2;
      if (d < 1) this.dot(i, j, c, a * Math.min(1, (1 - d) * hard));
    }
  }
  /** A stone, worked as a lump in the round: pale to the left and above, dark at its foot, with a shadow to the right. */
  stone(x: number, y: number, r: number, seed: number, c: Rgb, snow: boolean, afloat = false): void {
    if (this.off(x, y, r * 3)) return;
    if (!afloat) this.dab(x + r * 0.62, y + r * 0.28, r * 1.35, r * 0.72, [10, 12, 14], 0.5, 1.6);
    const s = this.res;
    const X = (x - this.x0) * s - 0.5;
    const Y = (y - r * 0.32 - this.y0) * s - 0.5;
    const A = r * s;
    const f1 = noise(seed * 0.37, 2) * 6;
    const flat = 0.66 + noise(seed * 0.71, 9) * 0.2;
    const tint = 0.86 + noise(seed * 0.93, 4) * 0.28;
    for (let j = Math.floor(Y - A); j <= Y + A + 1; j++) for (let i = Math.floor(X - A * 1.1); i <= X + A * 1.1 + 1; i++) {
      const u = (i - X) / A;
      const v = (j - Y) / (A * flat);
      const bump = noise(u * 1.7 + seed * 0.13, v * 1.7 + seed * 0.29);
      const d = Math.sqrt(u * u + v * v) * (0.86 + Math.abs(noise(u * 1.1 + f1, v * 1.1 + seed) - 0.5) * 0.9);
      const e = Math.min(1, (1 - d) * A * 0.8 + 0.1);
      if (e <= 0) continue;
      const l = tint * (0.86 - u * 0.36 - v * 0.42 + (bump - 0.5) * 0.7);
      const k = Math.max(0.3, Math.min(1.45, l));
      const top = snow && v < -0.02 + (bump - 0.5) * 0.7;
      this.dot(i, j, top ? [214 + k * 14, 222 + k * 12, 230 + k * 8] : [c[0] * k + (k > 1 ? 8 : 0), c[1] * k + (k > 1 ? 4 : 0), c[2] * k], e);
    }
  }
}

const cloud = (x: number, y: number) => smooth((noise(x * 0.004, y * 0.009) * 0.6 + noise(x * 0.011, y * 0.026 + 5) * 0.28 + noise(x * 0.033, y * 0.07) * 0.12 - 0.3) * 2.2);

/** What stands in the grass, from the back forward. */
function grow(pen: Pen, gr: Ground, season: number, l: number, r: number, far: number, near: number): void {
  const CELL = 20;
  const L = LOOK[season];
  const f = new Float32Array(F);
  const winter = season === 3;
  const pick = (c: Rgb[], t: number) => c[Math.max(0, Math.min(c.length - 1, Math.floor(t * c.length)))];
  const lit = (c: Rgb, v: number): Rgb => (v > 0 ? [c[0] + (255 - c[0]) * v * 0.3, c[1] + (226 - c[1]) * v * 0.3, c[2] + (150 - c[2]) * v * 0.3] : [c[0] * (1 + v * 0.5), c[1] * (1 + v * 0.48), c[2] * (1 + v * 0.42)]);
  const stones = gr.stones.filter(s => s.x > l - 12 && s.x < r + 12 && s.y > far - 40 && s.y < near + 40).sort((a, b) => a.y - b.y);
  for (const s of stones) {
    const y = TOP + s.y - gr.heightAt(s.x, s.y);
    // Under the water round it, the stone goes on, and its shadow lies on the water.
    pen.dab(s.x + s.r * 0.7, y + s.r * 0.4, s.r * 1.7, s.r * 0.9, [12, 22, 28], 0.42, 1.5);
    pen.stone(s.x, y, s.r, s.seed, L.rock, winter, true);
  }
  for (let j = Math.floor(far / CELL) - 1; j <= near / CELL + 1; j++) for (let i = Math.floor(l / CELL) - 1; i <= r / CELL + 1; i++) {
    if (i < 0 || j < 0) continue;
    const rand = stream(Math.imul(i, 73856093) ^ Math.imul(j, 19349663));
    const x = (i + rand()) * CELL;
    const y = (j + rand()) * CELL;
    const Y = TOP + y - gr.heightAt(x, y);
    if (y < 210 || pen.off(x, Y, 26)) continue;
    fields(gr, x, y, f, 0);
    const shore = f[SHORE];
    const beck = f[BECK];
    if (shore > 5 || beck > -1) continue;
    if (gr.heightAt(x, y) > 40 && gr.hidden(x, y)) continue;
    const v = Math.max(-1, Math.min(1, f[LIGHT] - f[CAST] * 0.7));
    const p = rand();
    const lean = 0.9 + rand() * 1.2;
    const spray = (n: number, h: number, wide: number, c: Rgb[], a: number, w = 1) => {
      pen.dab(x + 1.2, Y, wide * 0.9, wide * 0.36, [14, 18, 10], winter ? 0.14 : 0.26, 1.3);
      for (let q = 0; q < n; q++) {
        const u = (q + rand()) / n - 0.5;
        pen.blade(x + u * wide, Y + rand() * 1.6 - Math.abs(u), u * wide * 1.3 + lean, h * (0.62 + rand() * 0.5), lit(pick(c, rand()), v + (rand() - 0.5) * 0.3), a, w);
      }
    };
    // Reeds, in beds along the slack water.
    if (shore > -11) {
      if (noise(x * 0.021 + 77, y * 0.03) > 0.47 && f[FORD] < 0.15 && p < 0.86) {
        spray(7 + Math.floor(rand() * 6), 10 + rand() * 7, 9, L.reed, 0.85, 1.1);
        if (season > 0 && rand() < 0.4) for (let q = 0; q < 2; q++) { const u = (rand() - 0.5) * 6; const h = 13 + rand() * 4; pen.blade(x + u, Y, 1.4, h, L.reed[2], 0.8); pen.dab(x + u + 1.3, Y - h + 0.8, 0.8, 2, [74, 50, 32], 0.9, 3); }
      } else if (p < 0.5) for (let q = 0; q < 4; q++) pen.stone(x + (rand() - 0.5) * 16, Y + (rand() - 0.5) * 9, 0.8 + rand() * rand() * 2.6, Math.floor(rand() * 999), L.rock, winter);
      continue;
    }
    if (beck > -14 && p < 0.55) {
      if (p < 0.33) for (let q = 0; q < 3; q++) { const X = x + (rand() - 0.5) * 7; if (gr.beckAt(X, y) < -1) pen.stone(X, Y + (rand() - 0.5) * 6, 1.1 + rand() * rand() * 3, Math.floor(rand() * 999), L.rock, winter); }
      else spray(6, 7 + rand() * 4, 6, L.rush, 0.8);
      continue;
    }
    if (f[ROCK] > 0.2) {
      if (p < 0.42 && f[ROCK] < 0.75) {
        const n = 2 + Math.floor(rand() * 4);
        for (let q = 0; q < n; q++) pen.stone(x + (rand() - 0.5) * 17, Y + (rand() - 0.5) * 12, 0.9 + rand() * rand() * 4.2, Math.floor(rand() * 999), L.rock, winter);
      }
      continue;
    }
    if (f[MOSS] > 0.4) {
      if (p < 0.4) spray(6 + Math.floor(rand() * 6), 6 + rand() * 6, 7, L.rush, 0.82);
      else if (p < 0.47 && season < 2) {
        // Cotton grass.
        spray(4, 6, 6, L.rush, 0.6);
        for (let q = 0; q < 6; q++) { const u = (rand() - 0.5) * 13; const h = 5 + rand() * 4; pen.blade(x + u, Y + rand() * 4, 0.9, h, L.rush[2], 0.55); pen.dab(x + u + 0.9, Y + 1 - h, 1.05, 1.15, [226, 224, 212], 0.85, 2); }
      }
      continue;
    }
    const up = f[UP];
    if (up > 100 && f[WILD] < 0.47) {
      // Heather, in low cushions.
      if (p < 0.3) for (let q = 0; q < 2; q++) {
        const X = x + (rand() - 0.5) * 16;
        const Z = Y + (rand() - 0.5) * 10;
        const s = 2.6 + rand() * 2.6;
        pen.dab(X + 1.4, Z + 0.9, s * 1.25, s * 0.66, [16, 14, 12], winter ? 0.2 : 0.36, 1.4);
        for (let b = 0; b < 9; b++) { const u = rand() - 0.5; const w = rand() - 0.5; pen.dab(X + u * s * 1.8, Z - 1 + w * s, 0.7 + rand() * 0.6, 0.6 + rand() * 0.4, lit(pick(L.bloom, rand()), v - u * 0.5 - w * 0.6), 0.85); }
      }
      continue;
    }
    if (up > 68 && up < 260 && f[WILD] > 0.55) {
      // Bracken: arched fronds from one root.
      if (p < (winter ? 0.25 : 0.72)) for (let q = 0; q < 7; q++) {
        const a = (q / 7) * 6.28 + rand();
        const c = lit(pick(L.fern, rand()), v - Math.cos(a) * 0.35);
        const s = 4 + rand() * 3.4;
        for (let b = 0; b < 6; b++) { const t = (b + 1) / 6; pen.dab(x + Math.cos(a) * s * t, Y - Math.sin(t * 2.4) * 3.4 + Math.sin(a) * s * 0.5 * t, 1.25 * (1.15 - t * 0.8), 0.75, c, 0.75); }
      }
      continue;
    }
    if (p < 0.27) spray(5 + Math.floor(rand() * 5), 4 + rand() * 4, 5, L.blade, 0.7);
    else if (p < 0.62) for (let q = 0; q < 3; q++) pen.blade(x + (rand() - 0.5) * 16, Y + (rand() - 0.5) * 12, lean, 3 + rand() * 3, lit(pick(L.blade, rand()), v), 0.6);
    else if (p > 0.988) pen.stone(x, Y, 1.8 + rand() * 3.2, Math.floor(rand() * 999), L.rock, winter);
    if (L.flowers.length && up < 90 && noise(x * 0.012 + 200, y * 0.014) > 0.6 && rand() < 0.62) {
      // One kind to a drift.
      const c = pick(L.flowers, noise(x * 0.004, y * 0.004 + 60) * 1.6 - 0.3);
      for (let q = 3 + Math.floor(rand() * 4); q > 0; q--) { const X = x + (rand() - 0.5) * 17; const Z = Y + (rand() - 0.5) * 12; pen.dab(X + 0.3, Z + 0.7, 0.8, 0.5, [20, 30, 12], 0.4); pen.dab(X, Z, 0.62 + rand() * 0.3, 0.55, c, 0.92, 3); }
    }
  }
}
