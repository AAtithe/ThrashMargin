/**
 * Paints one square of the ground. Runs in a worker (work.ts); pure of the page.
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
/** The same on the ground of a battle. */
const EARTH_SHADE: Rgb = [128, 122, 98];
const MOULD: Rgb[] = [hex('#5e4f2f'), hex('#4b4527'), hex('#80562c'), hex('#6b563c')];
const FALLEN: Rgb[] = [hex('#8f5a2a'), hex('#b07c38'), hex('#6d4424'), hex('#a5672f'), hex('#5a4a2c')];
/** The seed heads of grass. */
const BENT: Rgb[] = [hex('#8f9558'), hex('#a89a72'), hex('#b8a06a'), hex('#a99a78')];
/** Sand the tide has left, by season, and the water over it. */
const SAND: Rgb[] = [hex('#b9a67e'), hex('#c2ad82'), hex('#b3a07c'), hex('#aaa28c')];
interface Tide { shoal: Rgb; near: Rgb; sea: Rgb; far: Rgb }
const TIDE: Tide[] = [
  { shoal: hex('#8f8a6c'), near: hex('#5b7672'), sea: hex('#34565f'), far: hex('#2a4854') },
  { shoal: hex('#918d6e'), near: hex('#557470'), sea: hex('#2d525f'), far: hex('#244555') },
  { shoal: hex('#87826a'), near: hex('#566b68'), sea: hex('#33505a'), far: hex('#29434e') },
  { shoal: hex('#7f7d70'), near: hex('#50646a'), sea: hex('#2c4653'), far: hex('#233a49') },
];
const SHINGLE: Rgb[] = [hex('#93866b'), hex('#97896b'), hex('#8c7f67'), hex('#8d8b86')];

// ---- Textures, made once where they are first wanted. 1024 texels to 512 pixels of the world, and they wrap. -----
const SIDE = 1024;
interface Tiles { blade: Int8Array; soil: Int8Array; wide: Int8Array; rock: Int8Array; heath: Int8Array; bed: Int8Array }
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

/** Rounded stones lying close, the small washed in between the large: the bed of the river, and its shingle. */
function bedTile(soil: Int8Array): Int8Array {
  const f = new Float32Array(ROCKY * ROCKY).fill(-0.8);
  const r = stream(907);
  const N = 5200;
  for (let i = 0; i < N; i++) {
    // Many small, then some middling, and a few large last, that lie on the rest.
    const a = i < N * 0.72 ? 1.8 + r() * 2.2 : i < N * 0.965 ? 3 + r() * 3.6 : 6 + r() * 5;
    const b = a * (0.56 + r() * 0.2);
    const x = r() * ROCKY;
    const y = r() * ROCKY;
    const turn = (r() - 0.5) * 0.9;
    const tone = (r() - 0.45) * 0.85;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    for (let q = Math.floor(y - a); q <= y + a; q++) for (let p = Math.floor(x - a); p <= x + a; p++) {
      const k = (q & (ROCKY - 1)) * ROCKY + (p & (ROCKY - 1));
      const u = ((p - x) * c + (q - y) * s) / a;
      const v = ((q - y) * c - (p - x) * s) / b;
      const d = u * u + v * v + soil[(k * 2 + 9) % soil.length] / 700;
      if (d > 1) continue;
      const l = tone - (u * 0.3 + v * 0.42) * (0.4 + d) - d * d * d * 0.5 + 0.1;
      f[k] += (l - f[k]) * Math.min(1, (1 - d) * 4);
    }
  }
  return bytes(f, 108);
}

/** The same at half the size, for squares painted at one pixel to one. */
function half(t: Int8Array): Int8Array {
  const side = Math.sqrt(t.length);
  const n = side / 2;
  const o = new Int8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * 2 * side + x * 2;
    // Held within what a byte can say: past it a pale place would come out as a dark one, with a hard edge.
    o[y * n + x] = Math.max(-127, Math.min(127, (t[k] + t[k + 1] + t[k + side] + t[k + side + 1]) / 3.2));
  }
  return o;
}
const none = new Int8Array(SIDE * SIDE);
const FLAT: Tiles = { blade: none, soil: none, wide: none, rock: none, heath: none, bed: none };
function tiles(): Mips {
  if (!made) {
    const soil = noiseTile([[64, 0.4], [16, 0.32], [8, 0.2], [4, 0.2], [2, 0.16]], 330, 3);
    const t = { soil, wide: noiseTile([[256, 0.3], [128, 0.36], [64, 0.26], [32, 0.2], [8, 0.1]], 330, 97), blade: bladeTile(soil), rock: rockTile(soil), heath: heathTile(soil), bed: bedTile(soil) };
    made = [{ soil: half(t.soil), wide: half(t.wide), blade: half(t.blade), rock: half(t.rock), heath: half(t.heath), bed: half(t.bed) }, t];
  }
  return made;
}

// ---- The slow fields. -----
const F = 15;
/** The steps of a crag: how much rock it takes, and how tall it stands. */
const EDGE = [0.34, 0.74];
const TALL = [10, 12];
/** In the order they are wanted: the first for every point, the next for land, and the last two only on moss and crag. */
const WET = 8;
const DRY = 13;
const [SHORE, BECK, LIGHT, CAST, WX, WY, WILD, FORD, PATCH, UP, MOSS, ROCK, WOOD, POOL, MASS] = Array.from({ length: F }, (_, i) => i);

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
  const tilt = ((swell(x + e, y) - swell(x - e, y)) * 0.8 + (swell(x, y + e) - swell(x, y - e)) * 0.35) / (e * 2) * gr.swells;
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
  o[k + WOOD] = gr.read(gr.wood, x, y) + (b - 0.5) * 0.3;
}

/** The same again for every square: a megabyte each time is a good deal to clear up after. */
const shown = new Float32Array(CHUNK * CHUNK);

/**
 * The square whose top left corner is (cx, cy) in its own steps, as pixels ready for a canvas. With `every` only one
 * point in so many each way is worked out, and nothing grows in the grass: a draft, to be shown for the moment before the square itself.
 */
export function paintChunk(gr: Ground, season: number, cx: number, cy: number, res: Res = 1, every = 1): Uint8ClampedArray {
  const side = CHUNK / every;
  const out = new Uint8ClampedArray(side * side * 4);
  // A draft has no grain to it: the grain takes a while to make, and one point in sixteen of it would only be specks.
  const T = every > 1 ? FLAT : tiles()[res - 1];
  const N = (SIDE / 2) * res;
  const mask = N - 1;
  const L = LOOK[season];
  const { ebb, battle } = gr;
  const winter = season === 3;
  const span = CHUNK / res;
  const x0 = cx * span;
  const y0 = cy * span;
  const px = 1 / res;

  // Which point of the ground shows at each pixel. Between rows of the height field the slope is even, so whole runs are laid at once.
  const seen = shown.fill(-1);
  const depth = gr.map.h * 55 + 200;
  const SEG = 16;
  let near = -1;
  let far = 1e9;
  for (let i = every >> 1; i < CHUNK; i += every) {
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
  const STEP = res === 2 && every === 1 ? 4 : 8;
  const gx = Math.floor(x0 / STEP) - 4;
  const gy = Math.floor(Math.max(0, far) / STEP) - 5;
  const gw = Math.ceil(span / STEP) + 8;
  const gh = near < 0 ? 0 : Math.ceil(near / STEP) - gy + 4;
  const net = new Float32Array(gw * gh * F);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) fields(gr, (gx + i) * STEP, (gy + j) * STEP, net, (j * gw + i) * F);
  // Sand, salt and soundings, on the same net, where the ground has a sea and this square any of it.
  let tide: Float32Array | null = null;
  if (gr.sand) {
    const n = new Float32Array(gw * gh * 3);
    let any = false;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const [x, y, k] = [(gx + i) * STEP, (gy + j) * STEP, (j * gw + i) * 3];
      // The grass comes down to it in tongues.
      n[k] = gr.read(gr.sand, x + (noise(x * 0.021, y * 0.024 + 8) - 0.5) * 34 + (gr.ebb ? (noise(x * 0.004 + 3, y * 0.0062) - 0.5) * 210 : 0), y + (noise(x * 0.02 + 60, y * 0.022) - 0.5) * 28);
      n[k + 1] = gr.read(gr.salt!, x, y);
      n[k + 2] = gr.read(gr.deep!, x, y);
      if (n[k] > 0.01 || n[k + 2] > 0.01 || n[k + 1] > 0.01) any = true;
    }
    if (any) tide = n;
  }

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
  /** A ford, over whatever water it is in: a clean pale bed of stones close under it, and the water breaking white across them. */
  const ford = (x: number, sy: number, tx: number, ty: number, wide: number) => {
    const f = smooth(at[FORD] * 2.1 - 0.18 + wide * 0.16);
    if (f <= 0) return;
    const g = 1 + (T.bed[(ty & (N / 2 - 1)) * (N / 2) + (tx & (N / 2 - 1))] / 127) * 0.17 + wide * 0.05;
    tint(196 * g, 192 * g, 164 * g, f * 0.86);
    // Clear water, a hand or two deep, and bluer in the runnels.
    const deep = smooth((noise(x * 0.03, sy * 0.012 + 3) - 0.42) * 4);
    tint(136, 186, 192, f * (0.36 + deep * 0.22));
    const run = T.wide[(((sy * 4.2 + wide * 4 + at[WX]) * res) & mask) * N + (((x * 1.3 + 70) * res) & mask)] / 127;
    tint(240, 247, 245, f * smooth((run - 0.13) * 4.5) * 0.72);
  };
  for (let q = every >> 1; q < CHUNK; q += every) {
    const sy = y0 + (q + 0.5) * px;
    for (let i = every >> 1; i < CHUNK; i += every) {
      const k = q * CHUNK + i;
      const y = seen[k];
      const x = x0 + (i + 0.5) * px;
      const o = (((q / every) | 0) * side + ((i / every) | 0)) * 4;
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
      for (let f = 0; f < WET; f++) at[f] = net[p + f] * w00 + net[p + F + f] * w10 + net[p2 + f] * w01 + net[p2 + F + f] * w11;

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
      let sand = 0;
      let salt = 0;
      let far = 0;
      if (tide) {
        const a = (gj * gw + gi) * 3;
        const b = a + gw * 3;
        sand = tide[a] * w00 + tide[a + 3] * w10 + tide[b] * w01 + tide[b + 3] * w11;
        salt = tide[a + 1] * w00 + tide[a + 4] * w10 + tide[b + 1] * w01 + tide[b + 4] * w11;
        far = tide[a + 2] * w00 + tide[a + 5] * w10 + tide[b + 2] * w01 + tide[b + 5] * w11;
        // Turf gives way to a tidal flat by degrees, in tufts and bare places.
        sand = ebb ? smooth((sand + soil * 0.16 + wide * 0.2 + blade * 0.08 - 0.32) * 2.3) : smooth((sand + soil * 0.05 + wide * 0.12 - 0.3) * 5);
      }
      const cast = at[CAST];
      if (inside > 0 && salt > 0.3 && beck <= river) {
        // The sea: over sand at first, green, then the colour of what is above it. Long streaks lie along it.
        const T3 = TIDE[season];
        const streak = T.wide[(((sy * 1.9 + at[WX]) * res) & mask) * N + (((x * 0.36 + 50) * res) & mask)] / 127;
        const s = 1 + soil * 0.05;
        C[0] = SAND[season][0] * 0.78 * s; C[1] = SAND[season][1] * 0.79 * s; C[2] = SAND[season][2] * 0.78 * s;
        const out = river + wide * 7 + soil * 2;
        put(T3.shoal, smooth(out / 9));
        put(T3.near, smooth((out - 5) / 26));
        put(T3.sea, smooth((far + wide * 0.05 - 0.02) * 2.4));
        put(T3.far, smooth((far + wide * 0.05 - 0.3) * 1.4));
        const t = 1 + streak * 0.07 + wide * 0.05 + soil * 0.03 + (at[PATCH] * 0.03);
        C[0] *= t; C[1] *= t; C[2] *= t;
        // Where the last of a wave runs up, it leaves its edge.
        if (river < 2.4) tint(214, 218, 208, 0.42 * smooth((soil + 0.35) * 2) * smooth(far * 14 + 0.2));
        // Where a river comes down to it, the one turns into the other.
        put(L.deep, (1 - smooth((salt - 0.3) * 2.6)) * 0.7 * smooth(out / 14));
        light *= 0.12;
        if (battle) ford(x, sy, tx, ty, wide);
      } else if (inside > 0) {
        // Water: the bed shows through at the edge, and the bank stands over it and shades it.
        const isBeck = beck > river;
        let line = 0;
        let weed = 0;
        const deep = isBeck ? smooth((beck + 1) / 8) * 0.72 : smooth((river + wide * 11 + soil * 2 - 1) / 27) * (1 - at[FORD] * 0.75);
        const c = L.bed;
        // Stones on the bed, each its own shade, until the water is too deep to see them.
        const peb = T.bed[(ty & (N / 2 - 1)) * (N / 2) + (tx & (N / 2 - 1))] / 127;
        const g = 1 + peb * 0.62 + soil * 0.24;
        C[0] = c[0] * g; C[1] = c[1] * g; C[2] = c[2] * g * (1 - peb * 0.05);
        if (!isBeck && !winter) {
          // Weed, in long tresses the way the current goes.
          const tress = T.wide[(((sy + at[WX] * 0.6) * 2.7 * res) & mask) * N + (((x * 0.42 + 90) * res) & mask)] / 127;
          weed = smooth((at[WILD] - 0.46) * 9) * smooth((river - 2) / 5) * (1 - smooth((river - 20) / 14)) * (1 - at[FORD]) * smooth(tress * 3.4 + 0.25);
          line = tress > 0.12 && deep < 0.8 ? Math.max(0, 1 - Math.abs(river + wide * 7 - 8)) * 0.3 * (1 - at[FORD]) : 0;
        }
        put(L.shallow, Math.min(0.88, 0.06 + deep * 1.3));
        put(L.deep, deep * 0.94);
        if (salt > 0.02 && !isBeck) put(TIDE[season].near, smooth(salt * 2.6) * 0.45 * deep);
        if (weed > 0) tint(L.lush[0] * 0.5, L.lush[1] * 0.78, L.lush[2] * 0.95, weed * 0.5);
        // The bed falls away at a shelf some way out.
        if (!isBeck) tint(L.deep[0] * 0.8, L.deep[1] * 0.86, L.deep[2] * 0.9, smooth((river + wide * 9 + soil * 2 - 17) / 7) * 0.36 * (1 - at[FORD]));
        // Where slack water and quick meet, froth draws out in a thread.
        if (line > 0) tint(196, 208, 204, line);
        // A lake goes down into the dark.
        if (far > 0.04) tint(L.deep[0] * 0.62, L.deep[1] * 0.72, L.deep[2] * 0.86, smooth((far + wide * 0.05 - 0.04) * 4) * 0.8);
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
        if (battle) ford(x, sy, tx, ty, wide);
      } else {
        for (let f = WET; f < DRY; f++) at[f] = net[p + f] * w00 + net[p + F + f] * w10 + net[p2 + f] * w01 + net[p2 + F + f] * w11;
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
        if (fell < 0.7) {
          // Clover and other flat-leaved things crowd out the grass in patches, darker and closer than it.
          const mat = smooth((T.wide[(((sy * 0.8 + at[WY] + 200) * res) & mask) * N + (((x * 0.8 - at[WX] + 60) * res) & mask)] / 127 - 0.26) * 6) * (1 - fell) * (winter ? 0.3 : 1);
          if (mat > 0) {
            const low = T.heath[(ty & (N / 2 - 1)) * (N / 2) + (tx & (N / 2 - 1))] / 127;
            const g = 1 + low * 0.2 * mat;
            tint(L.lush[0] * 1.04, L.lush[1] * 1.1, L.lush[2] * 1.1, mat * 0.36);
            C[0] *= g; C[1] *= g; C[2] *= g;
            grassy -= mat * 0.5;
          }
          // Leaf mould under the trees.
          const wood = at[WOOD] + wide * 0.22 + soil * 0.1;
          if (wood > 0.3) {
            const m = smooth((wood - 0.3) * 2.4) * (season === 0 ? 0.42 : season === 1 ? 0.3 : 0.55);
            const low = T.heath[(ty & (N / 2 - 1)) * (N / 2) + ((tx * 1.0 + 77) & (N / 2 - 1))] / 127;
            const g = 1 + low * 0.3;
            tint(MOULD[season][0] * g, MOULD[season][1] * g, MOULD[season][2] * g, m);
            grassy -= m * 0.6;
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
          for (let f = POOL; f < MASS; f++) at[f] = net[p + f] * w00 + net[p + F + f] * w10 + net[p2 + f] * w01 + net[p2 + F + f] * w11;
          still = (0.36 - at[POOL] - soil * 0.02 - wide * 0.06) * 6.5 - (1 - smooth((moss - 0.36) * 6)) * 1.4;
          pool = smooth(still * 1.5);
          // Bog moss round the pools: bright, and red as the year goes on.
          if (!winter) tint(season === 2 ? 128 : 112, season === 2 ? 88 : 122, 50, m * smooth(1 - Math.abs(still + 0.12) * 2.6) * smooth(0.6 + soil * 1.6) * 0.5);
        }
        // Crag stands up out of the turf in steps. Each step has a top, shown lifted, and a broken face below it.
        let stony = 0;
        let face = 0;
        if (at[ROCK] > 0.1 || bank(x, y + 12, ROCK) > 0.24) {
          const chip = T.rock[(ty & (N / 2 - 1)) * (N / 2) + (tx & (N / 2 - 1))] / 127;
          for (let f = MASS; f < F; f++) at[f] = net[p + f] * w00 + net[p + F + f] * w10 + net[p2 + f] * w01 + net[p2 + F + f] * w11;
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
        if (sand > 0 && ebb) {
          // A wide flat the tide has just left: pale and wet, one even tone from afar. It is ribbed, but that is seen only from close to.
          const near = res > 1 ? 1 : 0.4;
          const rib = T.wide[(((sy * 3.1 + x * 0.5 + at[WY] * 1.4) * res) & mask) * N + (((x * 0.55 - sy * 0.2 + at[WX]) * res) & mask)] / 127;
          const lie = noise(x * 0.0042 + 11, sy * 0.0036 + 4) * 0.7 + noise(x * 0.013, sy * 0.011 + 20) * 0.3 + wide * 0.025;
          const g = 1 + soil * 0.045 + rib * 0.2 * near + (lie - 0.5) * 0.1;
          C[0] += (206 * g - C[0]) * sand; C[1] += (196 * g - C[1]) * sand; C[2] += (172 * g - C[2]) * sand;
          const flat = smooth((sand - 0.72) * 4);
          // The low ground of it holds a film of water, and shines; the lowest of all is a sheet of sky, with no hard edge to it.
          const low = noise((x + at[WY] * 2.6 + sy * 0.34) * 0.0075, (sy + at[WX] * 2.6 - x * 0.22) * 0.0055 + 40) * 0.56 + noise((x - sy * 0.6 + at[WX]) * 0.021, (sy + x * 0.4) * 0.014 + 60) * 0.32 + noise(x * 0.07, sy * 0.05) * 0.12 + wide * 0.03 + rib * 0.035 * near;
          tint(200, 209, 208, flat * smooth((low - 0.42) * 5) * 0.42);
          tint(178, 199, 207, flat * smooth((low - 0.59) * 11) * (0.5 + smooth((low - 0.64) * 9) * 0.24));
          // Toward the river it darkens, and is wet through.
          tint(150, 142, 120, sand * smooth((river2 + 17 + wide * 8) / 17) * 0.42);
          grassy *= 1 - sand;
          light *= 1 - sand * 0.86;
        } else if (sand > 0) {
          // Firm sand, ribbed by the ebb; darker and shining where the water has lately gone or never quite goes.
          const c = SAND[season];
          const rib = T.wide[(((sy * 3.1 + x * 0.5 + at[WY] * 1.4) * res) & mask) * N + (((x * 0.55 - sy * 0.2 + at[WX]) * res) & mask)] / 127;
          const damp = Math.max(smooth((river2 + 30 + wide * 16) / 26), smooth((at[WILD] - 0.5) * 5 + wide * 0.5) * 0.7) * smooth(sand * 1.5 - 0.4);
          const g = 1 + soil * 0.09 + rib * (0.04 + damp * 0.09) + wide * 0.06;
          C[0] += (c[0] * g * (1 - damp * 0.27) - C[0]) * sand; C[1] += (c[1] * g * (1 - damp * 0.25) - C[1]) * sand; C[2] += (c[2] * g * (1 - damp * 0.19) - C[2]) * sand;
          // Water stands between the ribs and gives back the sky.
          tint(148, 164, 164, sand * damp * smooth((rib - 0.12) * 4) * 0.34);
          grassy *= 1 - sand;
          light *= 1 - sand * 0.72;
          // Wrack, along the last high water.
          if (sand < 0.9 && sand > 0.35) tint(62, 52, 36, 0.4 * smooth((soil + wide * 0.5 - 0.1) * 5));
        }
        if (sand < 0.6 && (river2 > -34 || beck > -9)) {
          const beach = smooth((at[WILD] - 0.5) * 9 + at[FORD] * 2.4) * smooth((river2 + 13 + wide * 9) / 5) + smooth((beck + 2.2 + soil * 3.4 + wide * 3) / 3) * 0.5;
          if (beach > 0) {
            const s = 0.93 + (T.bed[(ty & (N / 2 - 1)) * (N / 2) + (tx & (N / 2 - 1))] / 127) * 0.5 + soil * 0.22;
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
            - Math.min(1, moss > 0.3 ? 0.18 : 0) - wet * 1.1 - smooth(still * 1.7 - 0.5) * 0.9 - stony * (0.4 - face * 0.95) - (battle ? 0.5 + smooth(-light * 1.6) * 0.5 : 0);
          const sn = Math.max(battle ? 0.05 : 0.16, smooth((lie - 0.2) * 1.9)) * (1 - smooth(still * 1.7 - 0.42) * 0.85) * (1 - sand * 0.93);
          // The wind has combed it into low ripples across its own way.
          const comb = T.wide[(((sy * 1.7 - x * 0.25) * res) & mask) * N + (((x * 0.7 + sy * 0.3 + 40) * res) & mask)] / 127;
          const s = 0.955 + wide * 0.05 + soil * 0.055 + blade * 0.03 + comb * 0.055;
          C[0] += (SNOW[0] * s - C[0]) * sn; C[1] += (SNOW[1] * s - C[1]) * sn; C[2] += (SNOW[2] * s - C[2]) * sn;
          // Snow goes blue in shade, where grass only goes dark.
          const dim = Math.max(0, Math.min(1, -light * 1.15 + cast * 0.8)) * sn;
          put(battle ? EARTH_SHADE : SNOW_SHADE, dim * 0.85);
          light *= 1 - sn * 0.72;
          C[0] *= 1 - cast * 0.3 * (1 - sn);
        }
      }
      if (light > 0) tint(255, 226, 150, Math.min(1, light * 1.05) * 0.36);
      else if (battle) tint(22, 22, 8, Math.min(1, -light * 1.05) * 0.5);
      else tint(8, 14, 20, Math.min(1, -light * 1.05) * 0.52);
      if (cast > 0 && battle) tint(24, 23, 10, cast * 0.36);
      else if (cast > 0 && !winter) tint(12, 19, 32, cast * 0.4);
      // The far fells fade.
      if (y < 700) {
        const c = cloud(x, sy);
        const m = 1 - smooth(y / 700);
        tint(138 + c * 52, 152 + c * 46, 162 + c * 40, Math.min(1, m * 0.42 + smooth(1 - (y - c * 60) / 130) * 0.8));
      }
      out[o] = C[0]; out[o + 1] = C[1]; out[o + 2] = C[2]; out[o + 3] = 255;
    }
  }
  if (near >= 0 && every === 1) grow(new Pen(out, x0, y0, res), gr, season, x0, x0 + span, far, near);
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
  /** A flat leaf lying any way: broadest a little past its middle, with a paler rib. */
  leaf(x: number, y: number, dx: number, dy: number, w: number, c: Rgb, a: number): void {
    const long = Math.hypot(dx, dy);
    const n = Math.max(2, Math.ceil(long * this.res * 0.8));
    for (let s = 0; s <= n; s++) {
      const t = s / n;
      const r = w * Math.sin(Math.PI * (0.12 + t * 0.86)) * 0.5;
      this.dab(x + dx * t, y + dy * t - t * (1 - t) * long * 0.3, Math.max(0.35, r), Math.max(0.3, r * 0.8), c, a, 3);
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
      // Lichen, in grey and yellow rounds, on the old large ones.
      if (!top && r > 2.1 && !afloat && noise(u * 2.6 + seed * 0.7, v * 2.6 + 3) > 0.68) { const g = noise(seed * 0.3 + u, 7) > 0.55; this.dot(i, j, g ? [168 * k, 158 * k, 96 * k] : [170 * k, 174 * k, 156 * k], e * 0.8); continue; }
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
  lilies(pen, gr, season, l, r, far, near);
  falls(pen, gr, season, l, r, far, near);
  wander(pen, gr, season, l, r, far, near);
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
    if (gr.sand) {
      const bare = gr.read(gr.sand, x, y);
      if (bare > 0.3) {
        const p = rand();
        if (shore > -4) continue;
        if (p < 0.05) pen.stone(x, Y, 0.8 + rand() * 1.6, Math.floor(rand() * 999), L.rock, false);
        else if (p < 0.16) for (let q = 0; q < 5; q++) { const [X, Z] = [x + (rand() - 0.5) * 17, Y + (rand() - 0.5) * 11]; pen.dab(X + 0.5, Z + 0.3, 0.9, 0.4, [70, 58, 40], 0.3, 2); pen.dab(X, Z, 0.45, 0.35, [206, 196, 168], 0.6, 3); }
        else if (p < 0.6 && bare < 0.55) for (let q = 0; q < 7; q++) { const u = (q / 7 - 0.5) * 9; pen.blade(x + u, Y + rand() * 2, u * 0.25 + 1.6, 5 + rand() * 5, winter ? [148, 140, 104] : season === 2 ? [150, 142, 92] : [122, 134, 86], 0.62, 0.9); }
        continue;
      }
      // By salt water there are no reeds: the turf runs out to the edge.
      if (shore > -11 && gr.read(gr.salt!, x, y) > 0.25) continue;
    }
    if (gr.heightAt(x, y) > 40 && gr.hidden(x, y)) continue;
    const v = Math.max(-1, Math.min(1, f[LIGHT] - f[CAST] * 0.7));
    const up = f[UP];
    const p = rand();
    const lean = 0.9 + rand() * 1.2;
    const spray = (n: number, h: number, wide: number, c: Rgb[], a: number, w = 1) => {
      pen.dab(x + 1.2, Y, wide * 0.9, wide * 0.36, [14, 18, 10], winter ? 0.14 : 0.26, 1.3);
      for (let q = 0; q < n; q++) {
        const u = (q + rand()) / n - 0.5;
        pen.blade(x + u * wide, Y + rand() * 1.6 - Math.abs(u), u * wide * 1.3 + lean, h * (0.62 + rand() * 0.5), lit(pick(c, rand()), v + (rand() - 0.5) * 0.3), a, w);
      }
    };
    /**
     * The turf. Grasses stand in clumps with cropped lawn between, and each other thing keeps to the company it likes:
     * clover and daisies in the lawns, dock and thistle on rough ground, ferns and bluebells where there are trees.
     */
    const sward = () => {
      const wood = f[WOOD];
      const near = (m: number): [number, number] => [x + (rand() - 0.5) * m, Y + (rand() - 0.5) * m * 0.66];
      const tall = noise(x * 0.0105 + 11, y * 0.0125) * 0.62 + noise(x * 0.036 + 70, y * 0.044) * 0.38;
      const kind = noise(x * 0.019 + 140, y * 0.022 + 9);
      const high = f[UP] > 90;
      if (wood > 0.34) { floor(near, kind); if (p > 0.42) return; }
      if (p > 0.991) pen.stone(x, Y, 1.8 + rand() * 3.2, Math.floor(rand() * 999), L.rock, winter);
      if (tall < 0.44) {
        // Cropped close by the sheep: hardly a blade stands, and small flowers open flat in it.
        if (winter || high) { if (p < 0.16) for (let q = 0; q < 2; q++) { const [X, Z] = near(16); pen.blade(X, Z, lean * 0.6, 2 + rand() * 2, lit(pick(L.blade, rand()), v), 0.5); } return; }
        if (p < 0.3) for (let q = 0; q < 3; q++) { const [X, Z] = near(17); pen.blade(X, Z, lean * 0.4, 1.4 + rand() * 1.3, lit(pick(L.blade, rand()), v), 0.42); }
        if (kind > 0.55 && p < 0.55 && season < 2) for (let q = 3 + Math.floor(rand() * 6); q > 0; q--) daisy(...near(15), season === 1 && kind > 0.68);
        else if (kind < 0.4 && p < 0.34) plantain(x, Y);
        return;
      }
      const thick = Math.min(1, (tall - 0.44) * 5);
      if (p < 0.13 + thick * 0.3) {
        const n = 4 + Math.floor(rand() * 5 + thick * 3);
        // Four grasses: fine bent, broad cocksfoot, a wiry tussock, and short mixed blades.
        const g = Math.floor(kind * 5.2 + rand() * 0.9 - 1);
        if (g <= 0) {
          pen.dab(x + 1, Y, 4.6, 1.8, [14, 18, 10], winter ? 0.1 : 0.17, 1.3);
          for (let q = 0; q < n + 3; q++) { const u = (rand() - 0.5) * 10; const h = 4.5 + rand() * 4; const d = lean * 1.2 + u * 0.1; pen.blade(x + u, Y + (rand() - 0.5) * 4, d, h, lit(pick(L.blade, rand()), v), 0.5, 0.8); if (season > 0 && rand() < 0.55) pen.dab(x + u + d, Y - h * 0.9, 0.55, 1.1, lit(BENT[season], v), 0.55, 2); }
        } else if (g === 1) {
          spray(n, 4 + rand() * 3, 4.4, L.blade, 0.68, 1.35);
          if (season === 1 || season === 2) for (let q = 0; q < 2; q++) { const u = (rand() - 0.5) * 4; const h = 7 + rand() * 3; pen.blade(x + u, Y, 1.2, h, lit(L.blade[0], v), 0.6); for (const [a, b] of [[1.2, 0], [0.6, 1], [1.9, 1.4]]) pen.dab(x + u + a * 0.7, Y - h * 0.86 + b, 0.42, 0.6, lit(BENT[season], v - 0.35), 0.7, 3); }
        } else if (g === 2) for (let q = 0; q < 2 + n / 3; q++) { const [X, Z] = near(15); for (let b = 0; b < 5; b++) pen.blade(X + (b - 2) * 0.5, Z, (b - 2) * 1.1 + lean * 0.6, 2.6 + rand() * 2, lit(pick(L.blade, rand()), v), 0.58); }
        else spray(n + 3, 4.6 + rand() * 3, 6.4, high ? L.rush : L.blade, 0.6, 0.9);
      } else if (p < 0.62) for (let q = 0; q < 3; q++) { const [X, Z] = near(16); pen.blade(X, Z, lean, 2 + rand() * 2.6, lit(pick(L.blade, rand()), v), 0.5); }
      else if (high) return;
      else if (kind > 0.66 && p < 0.72) thistle(x, Y);
      else if (kind < 0.33 && p < 0.72) dock(x, Y);
      else if (p < 0.65) plantain(x, Y);
      if (L.flowers.length && noise(x * 0.012 + 200, y * 0.014) > 0.58 && rand() < 0.62) {
        // One kind to a drift: cowslips nod, buttercups stand up on wire.
        const c = pick(L.flowers, noise(x * 0.004, y * 0.004 + 60) * 1.6 - 0.3);
        for (let q = 3 + Math.floor(rand() * 5); q > 0; q--) {
          const [X, Z] = near(18);
          const h = 1.2 + rand() * 2.2;
          pen.dab(X + 0.9, Z + 0.3, 0.9, 0.45, [20, 30, 12], 0.34);
          pen.blade(X, Z, 0.4, h, L.blade[2], 0.5);
          pen.dab(X + 0.4, Z - h, 0.4 + rand() * 0.32, 0.42, lit(c, v * 0.6 - rand() * 0.25), 0.9, 3);
        }
      }
    };
    const daisy = (X: number, Z: number, clover: boolean) => {
      if (clover) { pen.dab(X, Z + 0.5, 1, 0.6, [34, 52, 26], 0.45, 2); pen.dab(X, Z - 0.5, 0.8, 0.7, rand() < 0.4 ? [178, 132, 146] : [206, 204, 184], 0.72, 2); return; }
      pen.dab(X + 0.3, Z + 0.5, 0.8, 0.5, [22, 34, 14], 0.35); pen.dab(X, Z, 0.5 + rand() * 0.22, 0.45, lit([228, 226, 212], v * 0.5 - rand() * 0.2), 0.85, 3); pen.dab(X, Z, 0.24, 0.2, [208, 170, 60], 0.6, 3);
    };
    /** Ribbed leaves flat to the ground, and dark heads on bare stalks. */
    const plantain = (X: number, Z: number) => {
      const n = 5 + Math.floor(rand() * 3);
      const turn = rand() * 6;
      const s = 2.2 + rand() * 1.2;
      pen.dab(X + 0.6, Z + 0.4, s, s * 0.6, [14, 20, 10], 0.24, 1.5);
      for (let q = 0; q < n; q++) { const a = turn + (q / n) * 6.28; pen.leaf(X, Z, Math.cos(a) * s, Math.sin(a) * s * 0.6, 1.1, lit(winter ? L.fern[1] : rand() < 0.4 ? L.blade[0] : L.blade[2], v - Math.cos(a) * 0.3), 0.72); }
      if (season === 1 || season === 2) for (let q = 0; q < 2; q++) { const d = (rand() - 0.3) * 2; const h = 3.6 + rand() * 1.6; pen.blade(X, Z, d, h, L.blade[2], 0.6); pen.dab(X + d, Z - h * 0.94, 0.45, 0.95, [76, 60, 40], 0.85, 3); }
    };
    /** Dock: broad leaves and, from summer on, a rusty spire of seed. */
    const dock = (X: number, Z: number) => {
      const s = 2.5 + rand() * 1.4;
      pen.dab(X + 1.4, Z + 0.5, s * 1.1, s * 0.5, [14, 18, 10], winter ? 0.14 : 0.3, 1.4);
      if (!winter) for (let q = 0; q < 6; q++) { const a = -2.9 + q * 0.62 + rand() * 0.4 + (q > 3 ? 1.1 : 0); pen.leaf(X, Z, Math.cos(a) * s, Math.sin(a) * s * 0.7, 1.7, lit(season === 2 && rand() < 0.5 ? L.fern[0] : rand() < 0.4 ? L.blade[0] : L.blade[2], v - Math.cos(a) * 0.4), 0.7); }
      if (season > 0) for (let q = 0; q < 2; q++) { const h = 6.5 + rand() * 3; const d = 0.5 + rand(); pen.blade(X + q * 0.9, Z, d, h, [96, 62, 38], 0.75); for (let b = 0; b < 6; b++) { const t = 0.42 + b * 0.1; pen.dab(X + q * 0.9 + d * t * t + (b % 2 ? 0.4 : -0.4), Z - h * t, 0.42, 0.55, lit(season === 1 ? [128, 88, 58] : [98, 64, 42], v), 0.72, 3); } }
    };
    const thistle = (X: number, Z: number) => {
      for (let q = 0, m = 1 + Math.floor(rand() * 3); q < m; q++) {
        const x1 = X + (rand() - 0.5) * 9; const z1 = Z + (rand() - 0.5) * 5; const h = season === 0 ? 2.4 : 5 + rand() * 3;
        const c: Rgb = winter ? [128, 112, 84] : season === 2 ? [132, 122, 78] : [98, 118, 78];
        pen.dab(x1 + 1.2, z1 + 0.3, 2, 0.8, [14, 18, 10], 0.24, 1.4);
        for (let b = 0; b < (season === 0 ? 7 : 5); b++) { const a = b * 1.26 + rand(); pen.blade(x1, z1, Math.cos(a) * 2.6, 0.8 + Math.max(0, -Math.sin(a)) * 1.4, lit(c, v - Math.cos(a) * 0.3), 0.75, 1.3); }
        if (season === 0) continue;
        pen.blade(x1, z1, 0.5, h, lit(c, v - 0.2), 0.85, 1.2);
        for (let b = 1; b < 5; b++) { const t = b / 5.4; for (const side of [-1, 1]) pen.blade(x1 + 0.5 * t * t, z1 - h * t, side * (1.7 - t), 0.9, lit(c, v - side * 0.25), 0.75); }
        for (const [a, b] of [[0.5, 0], [-0.7, 1.1], [1.6, 1.4]]) { pen.dab(x1 + a, z1 - h + b, 0.6, 0.6, lit(c, v - 0.3), 0.85, 3); if (!winter) pen.dab(x1 + a, z1 - h + b - 0.7, 0.7, 0.5, season === 1 ? [146, 98, 142] : [206, 200, 184], 0.85, 3); }
      }
    };
    /** Under the trees. */
    const floor = (near: (m: number) => [number, number], kind: number) => {
      const leaves = season === 2 ? 11 : season === 3 ? 4 : 3;
      for (let q = 0; q < leaves; q++) { const [X, Z] = near(21); const a = rand() * 3.14; pen.leaf(X, Z, Math.cos(a) * 1.3, Math.sin(a) * 0.8, 0.8, lit(pick(FALLEN, rand()), v), winter ? 0.5 : season === 2 ? 0.8 : 0.45); }
      if (season === 0 && kind > 0.42 && p < 0.72) {
        // Bluebells, thick in the middle of a drift and few at its edge.
        for (let q = 0, m = 5 + (kind - 0.42) * 46; q < m; q++) { const [X, Z] = near(23); const h = 1.8 + rand() * 1.6; pen.blade(X, Z, 0.8, h, lit(L.blade[2], v), 0.55); pen.dab(X + 0.8, Z - h + 0.4, 0.62, 0.72, lit(rand() < 0.5 ? [98, 104, 172] : [80, 84, 150], v), 0.78, 3); }
        return;
      }
      if (p < 0.13) { fern(x, Y, 4 + rand() * 2.4); return; }
      if (p < 0.2) { const a = rand() * 3; const d = 3 + rand() * 5; twig(x, Y, Math.cos(a) * d, Math.sin(a) * d * 0.5); return; }
      if (p < 0.27) { pen.stone(x, Y, 1.4 + rand() * 2.8, Math.floor(rand() * 999), [104, 108, 78], winter); return; }
      if (season === 2 && p < 0.35) for (let q = 2 + Math.floor(rand() * 5); q > 0; q--) toadstool(...near(9), kind > 0.55);
    };
    const twig = (X: number, Z: number, dx: number, dy: number) => {
      for (const [o, c] of [[0.6, [18, 16, 10]], [0, [112, 96, 74]]] as [number, Rgb][]) for (let t = 0; t <= 1; t += 0.06) { pen.dab(X + dx * t + o * 0.6, Z + dy * t + Math.sin(t * 5) * 0.5 + o, 0.5 - t * 0.15, 0.4, c, o ? 0.35 : 0.8); if (t > 0.45 && t < 0.8) pen.dab(X + dx * t + o * 0.6 + (t - 0.45) * 5, Z + dy * t - (t - 0.45) * 7 + o, 0.35, 0.35, c, o ? 0.25 : 0.7); }
    };
    const toadstool = (X: number, Z: number, red: boolean) => {
      pen.dab(X + 0.7, Z + 0.3, 1.2, 0.5, [16, 14, 8], 0.4); pen.blade(X, Z, 0, 1.7, [214, 204, 180], 0.85);
      const c: Rgb = red ? [168, 58, 36] : [176, 130, 76];
      pen.dab(X, Z - 1.8, 1.25, 0.8, c, 0.92, 3); pen.dab(X - 0.35, Z - 2.1, 0.45, 0.3, red ? [232, 222, 206] : [216, 180, 126], 0.8, 3);
    };
    /** Fronds from one crown, arching out all round. */
    const fern = (X: number, Z: number, s: number) => {
      pen.dab(X + 1.2, Z + 0.6, s * 1.05, s * 0.5, [12, 16, 8], winter ? 0.16 : 0.32, 1.4);
      const n = 8;
      for (let q = 0; q < n; q++) {
        const a = (q / n) * 6.28 + rand() * 0.5;
        const c = lit(pick(season === 1 || season === 0 ? L.fern.slice(season === 0 ? 1 : 0, 3) : L.fern, rand()), v - Math.cos(a) * 0.4);
        const l = s * (0.75 + rand() * 0.4);
        for (let b = 1; b < 8; b++) { const t = b / 7.5; const w = (1 - t) * 1.5 + 0.3; const px = X + Math.cos(a) * l * t; const pz = Z + Math.sin(a) * l * 0.55 * t - Math.sin(t * 2.5) * s * 0.42; pen.dab(px, pz, w * (0.5 + Math.abs(Math.sin(a)) * 0.6), 0.45 + w * 0.22, c, 0.68, 2); }
      }
    };
    // Reeds, in beds along the slack water.
    if (shore > -11) {
      if (noise(x * 0.021 + 77, y * 0.03) > 0.47 && f[FORD] < 0.15 && p < 0.86) {
        spray(7 + Math.floor(rand() * 6), 10 + rand() * 7, 9, L.reed, 0.85, 1.1);
        if (season > 0 && rand() < 0.4) for (let q = 0; q < 2; q++) { const u = (rand() - 0.5) * 6; const h = 13 + rand() * 4; pen.blade(x + u, Y, 1.4, h, L.reed[2], 0.8); pen.dab(x + u + 1.3, Y - h + 0.8, 0.8, 2, [74, 50, 32], 0.9, 3); }
      } else if (p > 0.955 && f[WILD] > 0.5 && shore < -3) {
        // Drift left by the last flood.
        const a = (rand() - 0.5) * 0.7;
        const d = 6 + rand() * 7;
        twig(x, Y, Math.cos(a) * d, Math.sin(a) * d);
        for (let q = 0; q < 7; q++) pen.blade(x + (rand() - 0.5) * 12, Y + (rand() - 0.5) * 3, 3 + rand() * 3, 0.4, L.reed[1], 0.6);
      } else if (p < 0.5) for (let q = 0; q < 4; q++) pen.stone(x + (rand() - 0.5) * 16, Y + (rand() - 0.5) * 9, 0.8 + rand() * rand() * 2.6, Math.floor(rand() * 999), L.rock, winter);
      continue;
    }
    if (beck > -14 && p < 0.55) {
      if (p < 0.33) for (let q = 0; q < 3; q++) { const X = x + (rand() - 0.5) * 7; if (gr.beckAt(X, y) < -1) pen.stone(X, Y + (rand() - 0.5) * 6, 1.1 + rand() * rand() * 3, Math.floor(rand() * 999), L.rock, winter); }
      else if (p < 0.4) fern(x, Y, 3.6 + rand() * 2);
      else spray(6, 7 + rand() * 4, 6, L.rush, 0.8);
      continue;
    }
    if (f[ROCK] > 0.2) {
      if (p < 0.42 && f[ROCK] < 0.75) {
        const n = 2 + Math.floor(rand() * 4);
        for (let q = 0; q < n; q++) pen.stone(x + (rand() - 0.5) * 17, Y + (rand() - 0.5) * 12, 0.9 + rand() * rand() * 4.2, Math.floor(rand() * 999), L.rock, winter);
      }
      else if (p < 0.55 && f[ROCK] < 0.6 && up < 240) fern(x, Y, 3 + rand() * 1.8);
      continue;
    }
    if (f[MOSS] > 0.4) {
      if (p < 0.4) spray(6 + Math.floor(rand() * 6), 6 + rand() * 6, 7, L.rush, 0.82);
      else if (p < 0.52 && season < 2) {
        // Cotton grass.
        spray(4, 6, 6, L.rush, 0.6);
        for (let q = 0; q < 6; q++) { const u = (rand() - 0.5) * 13; const h = 5 + rand() * 4; pen.blade(x + u, Y + rand() * 4, 0.9, h, L.rush[2], 0.55); pen.dab(x + u + 0.9, Y + 1 - h, 0.62, 0.8, lit([220, 218, 204], v - 0.1), 0.8, 2); }
      }
      continue;
    }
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
    sward();
  }
}

/** Lilies on slack water at the river's edge and in the bog pools, gathered in rafts. */
function lilies(pen: Pen, gr: Ground, season: number, l: number, r: number, far: number, near: number): void {
  if (season === 3) return;
  const CELL = 58;
  for (let j = Math.floor(far / CELL) - 1; j <= near / CELL + 1; j++) for (let i = Math.floor(l / CELL) - 1; i <= r / CELL + 1; i++) {
    const rand = stream(Math.imul(i, 40503) ^ Math.imul(j, 69069) ^ 77);
    if (rand() > 0.34) continue;
    const x = (i + rand()) * CELL;
    const y = (j + rand()) * CELL;
    if (gr.salt && gr.read(gr.salt, x, y) > 0.12) continue;
    if (gr.shore(x, y) < 3 || gr.shore(x, y) > 13 || gr.read(gr.ford, x, y) > 0.05) continue;
    for (let q = 5 + Math.floor(rand() * 9); q > 0; q--) {
      const X = x + (rand() + rand() - 1) * 20;
      const z = y + (rand() + rand() - 1) * 9;
      const s = 1.3 + rand() * 1.1;
      const c: Rgb = season === 2 && rand() < 0.45 ? [138, 118, 58] : rand() < 0.5 ? [88, 112, 62] : [70, 96, 54];
      const flower = season === 1 && rand() < 0.2;
      const d = gr.shore(X, z);
      if (d < 2 || d > 17) continue;
      const Y = TOP + z - gr.heightAt(X, z);
      pen.dab(X + 0.5, Y + 0.6, s * 1.1, s * 0.6, [8, 20, 24], 0.4, 2);
      pen.dab(X, Y, s, s * 0.55, c, 0.86, 4);
      // The notch in the leaf, and the light on its near half.
      pen.dab(X + s * 0.6, Y - s * 0.12, s * 0.4, 0.28, [20, 40, 40], 0.55, 2);
      pen.dab(X - s * 0.3, Y - s * 0.14, s * 0.5, s * 0.2, [150, 166, 116], 0.4, 2);
      if (flower) { pen.dab(X, Y - 0.7, 1, 0.7, [236, 232, 220], 0.95, 3); pen.dab(X, Y - 0.8, 0.4, 0.3, [214, 178, 70], 0.9, 3); }
    }
  }
}

/** Where a beck comes down steeply it breaks over a sill of stones, tumbled and full of gaps, with white water under. */
function falls(pen: Pen, gr: Ground, season: number, l: number, r: number, far: number, near: number): void {
  for (const b of gr.becks) for (let k = Math.max(1, Math.floor((far - b.y0) / 22) - 1); b.y0 + k * 22 < Math.min(b.y1, near + 20); k++) {
    const rand = stream(Math.imul(k, 7919) ^ Math.round(b.xs[0]));
    const y = b.y0 + (k + rand() * 0.7) * 22;
    const x = gr.beckX(b, y);
    if (x < l - 30 || x > r + 30) continue;
    const half = gr.beckAt(x, y);
    const Y = TOP + y - gr.heightAt(x, y);
    if (half < 1.5 || gr.shore(x, y) > -2 || pen.off(x, Y, 24) || gr.hidden(x, y)) continue;
    const drop = ((gr.heightAt(x, y - 9) - gr.heightAt(x, y + 9)) / 18) * (b.up ? -1 : 1);
    if (drop < 0.12 && rand() > 0.3) continue;
    const steep = Math.min(1, drop * 2.4);
    const n = 3 + Math.floor(half * 0.7);
    const gap = Math.floor(rand() * n);
    for (let q = 0; q < n; q++) {
      const u = ((q + 0.5) / n - 0.5) * 2;
      const X = x + u * (half + 1.6);
      const at = Y + (rand() - 0.5) * (6 + half * 1.3);
      const s = 1.2 + rand() * 1.8 + Math.abs(u) * 0.8;
      const seed = Math.floor(rand() * 999);
      const w = rand();
      if (q === gap || q === gap + 1 || w < 0.24) continue;
      pen.stone(X, at, s, seed, [122, 122, 112], season === 3 && w > 0.5);
    }
    // What pours through the gaps, and the froth it goes into.
    for (let q = 0; q < 5 + steep * 9; q++) {
      const X = x + (rand() - 0.5) * half * 1.7;
      const h = 1.5 + rand() * (2 + steep * 6);
      pen.blade(X, Y + 1.5 + h, 0.3, h, [214, 224, 224], 0.3 + steep * 0.35, 1);
      if (q % 2) pen.dab(X + (rand() - 0.5) * 2, Y + 2 + h, 0.9 + rand() * 1.2, 0.5, [222, 230, 230], 0.28 + steep * 0.3, 1.5);
    }
  }
}

/** Things longer than a tuft of grass: molehills, the sheep's trods along the fell, tracks in the snow. */
function wander(pen: Pen, gr: Ground, season: number, l: number, r: number, far: number, near: number): void {
  // None of them runs further than two of these from where it starts, so every square finds all that cross it.
  const CELL = 210;
  const winter = season === 3;
  const free = (x: number, y: number) => y > 215 && gr.shore(x, y) < -10 && gr.beckAt(x, y) < -4 && gr.read(gr.moss, x, y) < 0.3 && gr.read(gr.crag, x, y) < 0.15;
  for (let j = Math.floor(far / CELL) - 2; j <= near / CELL + 2; j++) for (let i = Math.floor(l / CELL) - 2; i <= r / CELL + 2; i++) {
    const rand = stream(Math.imul(i, 15731) ^ Math.imul(j, 789221) ^ 5);
    let x = (i + rand()) * CELL;
    let y = (j + rand()) * CELL;
    const luck = rand();
    let way = rand() * 6.28;
    const h = gr.heightAt(x, y);
    if (h > 74 && h < 330) {
      if (luck > 0.7) continue;
      // A trod keeps to one height along the slope, worn by a file of sheep.
      for (let side = 0; side < 4; side++) {
        let [px, py] = [x + side * 13 * (rand() - 0.5), y + (side - 1.5) * (20 + rand() * 9)];
        for (let q = 0, n = 26 + rand() * 40; q < n; q++) {
          const dx = gr.heightAt(px + 7, py) - gr.heightAt(px - 7, py);
          const dy = gr.heightAt(px, py + 7) - gr.heightAt(px, py - 7);
          const m = Math.hypot(dx, dy);
          if (m < 0.6) break;
          // Across the slope, always to the right.
          const [tx, ty] = dy < 0 ? [-dy / m, dx / m] : [dy / m, -dx / m];
          px += tx * 2.6; py += ty * 2.6;
          const Y = TOP + py - gr.heightAt(px, py) + Math.sin(q * 0.21 + side) * 0.9;
          if (!free(px, py) || pen.off(px, Y, 6)) continue;
          const k = Math.min(1, q / 7, (n - q) / 7);
          pen.dab(px, Y + 0.9, 2, 0.75, [28, 24, 14], 0.26 * k, 1.2);
          pen.dab(px, Y, 2, 0.75, winter ? [226, 232, 236] : [142, 124, 84], 0.36 * k, 1.2);
        }
      }
      continue;
    }
    if (winter) {
      if (luck > 0.8) continue;
      // A fox goes straight, one foot in front of another; a hare in threes and fours; a bird walks a little and is gone.
      const who = luck < 0.3 ? 0 : luck < 0.58 ? 1 : 2;
      const n = who === 0 ? 70 : who === 1 ? 24 : 26;
      for (let q = 0; q < n; q++) {
        way += (rand() - 0.5) * (who === 0 ? 0.16 : who === 1 ? 0.4 : 0.5);
        const step = (who === 0 ? 3.7 : who === 1 ? 7.5 : 2.2) * (0.86 + rand() * 0.28);
        const [tx, ty] = [Math.cos(way), Math.sin(way) * 0.8];
        x += tx * step; y += ty * step;
        const Y = TOP + y - gr.heightAt(x, y);
        if (!free(x, y) || pen.off(x, Y, 8)) continue;
        const mark = (a: number, b: number, s: number) => { const X = x + tx * a - ty * b; const Z = Y + ty * a + tx * b; pen.dab(X, Z, s, s * 0.75, [112, 134, 160], 0.36 + rand() * 0.2, 1.6); pen.dab(X + s * 0.8, Z + s * 0.6, s * 0.7, s * 0.4, [244, 248, 250], 0.5, 1.5); };
        if (who === 0) mark(0, q % 2 ? 0.45 : -0.45, 0.72);
        else if (who === 1) { mark(1.5, 0.95, 0.75); mark(1.5, -0.95, 0.75); mark(-0.9, 0.2, 0.5); mark(-2, -0.2, 0.5); }
        else { mark(0, q % 2 ? 0.6 : -0.6, 0.36); mark(0.8, q % 2 ? 0.75 : -0.75, 0.3); }
      }
      continue;
    }
    if (luck < 0.36 && gr.read(gr.wood, x, y) < 0.3) for (let q = 4 + Math.floor(rand() * 7); q > 0; q--) {
      // Molehills run in a line, the newest dark and crumbling, the old ones greened over.
      way += (rand() - 0.5) * 2;
      const step = 6 + rand() * rand() * 20;
      x += Math.cos(way) * step; y += Math.sin(way) * step * 0.7;
      const s = 1.8 + rand() * 1.9;
      const old = rand() < 0.4;
      const c: Rgb = old ? [92, 92, 50] : season === 2 ? [86, 67, 46] : [98, 77, 52];
      const Y = TOP + y - gr.heightAt(x, y);
      if (!free(x, y) || pen.off(x, Y, 12)) continue;
      pen.dab(x + s * 0.8, Y + s * 0.2, s * 1.5, s * 0.6, [12, 14, 8], 0.4, 1.3);
      // A heap in the round: the low rim, the body in half light, and the crown to the sun.
      for (const [dx, dy, w, h, k] of [[0.1, 0, 1.25, 0.66, 0.62], [0, -0.3, 1.02, 0.66, 0.84], [-0.16, -0.5, 0.74, 0.5, 1.06], [-0.3, -0.66, 0.42, 0.26, 1.28]]) pen.dab(x + s * dx, Y + s * dy, s * w, s * h, [c[0] * k, c[1] * k, c[2] * k], 0.85, 2.2);
      for (let k = 0; k < 11; k++) { const a = rand() * 6.28; const d = s * (0.3 + rand() * 1.15); pen.dab(x + Math.cos(a) * d, Y - s * 0.2 + Math.sin(a) * d * 0.5, 0.3 + rand() * 0.35, 0.3, rand() < 0.5 ? [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5] : [c[0] * 1.35, c[1] * 1.33, c[2] * 1.26], 0.7, 3); }
    }
  }
}
