/** Paints one square of the ground, pixel by pixel. Runs in a worker (groundWorker.ts); pure of the page. */
import { hex, mix, stream } from './art';
import { TOP, TY, type Ground } from './ground';

export const CHUNK = 256;

const NOISE = (() => {
  const r = stream(77);
  const a = new Float32Array(65536);
  for (let i = 0; i < a.length; i++) a[i] = r();
  return a;
})();
const smooth = (t: number) => { const k = t < 0 ? 0 : t > 1 ? 1 : t; return k * k * (3 - 2 * k); };
export function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  const p = (j & 255) << 8;
  const q = ((j + 1) & 255) << 8;
  const r = i & 255;
  const s = (i + 1) & 255;
  return (NOISE[p | r] * (1 - a) + NOISE[p | s] * a) * (1 - b) + (NOISE[q | r] * (1 - a) + NOISE[q | s] * a) * b;
}
const fbm = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.29 + noise(x * 4.3, y * 4.3 + 5) * 0.16;

/** By season: water, floor, rough grass, bracken, high fell, crag, sky top, sky foot. */
const TINT = [
  ['#3f7fae', '#79ab3f', '#93b148', '#ad9449', '#9aa653', '#96989a', '#8fc0e0', '#dcecf2'],
  ['#3a7cb0', '#5f9c36', '#74a53a', '#8fa040', '#949c4c', '#939597', '#7fb8e0', '#dcecf2'],
  ['#3c78a4', '#8a9c38', '#a9a040', '#b4702e', '#a08848', '#908f8e', '#9ab8cc', '#ecdcc0'],
  ['#4a7c9c', '#cfdbe0', '#dde6ea', '#c4b8a4', '#e6eef2', '#8b9198', '#a8c0d0', '#e4ecf0'],
].map(r => r.map(hex));
const DARK = [26, 30, 44];
const SUN = [255, 246, 176];
const SNOW = [240, 246, 250];
const PEAT = [104, 74, 44];

/** The square whose top left corner is (cx, cy) in CHUNK steps, as pixels ready for a canvas. */
export function paintChunk(gr: Ground, season: number, cx: number, cy: number): Uint8ClampedArray {
  const out = new Uint32Array(CHUNK * CHUNK);
  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  const [water, floor, rough, brack, high, crag, skyA, skyB] = TINT[season];
  const shingle = season === 3 ? [196, 200, 200] : [206, 184, 128];
  // Past the last row: hills on the south edge lift it up the picture, and would leave a bare strip below.
  const depth = gr.h - TOP + 400;
  const pack = (r: number, g: number, b: number) => (0xff000000 | (Math.min(255, b) << 16) | (Math.min(255, g) << 8) | Math.min(255, r)) >>> 0;
  let R = 0;
  let G = 0;
  let B = 0;
  const put = (t: readonly number[], k: number) => { R += (t[0] - R) * k; G += (t[1] - G) * k; B += (t[2] - B) * k; };
  for (let i = 0; i < CHUNK; i++) {
    const x = x0 + i;
    // The sky, wherever the fells leave it showing.
    if (y0 < TOP + 8) for (let j = 0; j < CHUNK && y0 + j < TOP + 8; j++) {
      const y = y0 + j;
      const c = smooth((fbm(x * 0.0032, y * 0.012 + 40) - 0.42) * 3.4);
      const s = mix(mix(skyA, skyB, Math.min(1, y / 240)), [247, 245, 238], c * 0.7);
      out[j * CHUNK + i] = pack(s[0], s[1], s[2]);
    }
    // The ground, from the back forward, so near slopes cover far ones. Only rows that could show in this square.
    const from = Math.max(0, y0 - TOP - 2);
    const to = Math.min(depth - 1, y0 + CHUNK - TOP + 320);
    let hh = gr.heightAt(x, from);
    for (let y = from; y < to; y++) {
      const next = gr.heightAt(x, y + 1);
      const a = Math.round(y - hh + TOP) - y0;
      const b = Math.max(a + 1, Math.round(y + 1 - next + TOP) - y0);
      const h0 = hh;
      hh = next;
      if (b <= 0 || a >= CHUNK) continue;
      // Flat colours, each with a hard edge against the next; light in steps; and a pattern of tufts, not a haze of grain.
      const w = fbm(x * 0.0125, y * 0.02);
      const wet = gr.read(gr.water, x, y);
      const px = x >> 1;
      const py = y >> 1;
      const speck = NOISE[((py & 255) << 8) | (px & 255)];
      const rag = (NOISE[((((y >> 2) + 77) & 255) << 8) | (((x >> 2) + 39) & 255)] - 0.5) * 3;
      const edge = (0.3 - wet) * TY + (w - 0.5) * 7;
      const set = (t: readonly number[], k = 1) => { R = t[0] * k; G = t[1] * k; B = t[2] * k; };
      let lit = 1;
      if (edge < 0) {
        set(water, edge > -2.2 ? 0.7 : edge > -7 ? 1.12 : 1);
        // Ripples: short bright strokes in rows.
        const row = y >> 2;
        if (edge < -4 && (y & 3) === 1 && noise(x * 0.09 + row * 7.3, row * 1.7) > 0.7) put([232, 246, 252], 0.75);
      } else {
        const up = h0 + (w - 0.5) * 70 + rag * 3;
        set(up > 130 ? high : up > 52 && noise(x * 0.016 + 8, y * 0.03) > 0.46 ? brack : up > 26 || w > 0.58 + rag * 0.01 ? rough : floor);
        const moss = gr.read(gr.moss, x, y);
        let bare = false;
        if (moss > 0.3 + (w - 0.5) * 0.5 + rag * 0.02) {
          const pool = noise(x * 0.05, y * 0.11) > 0.67;
          set(pool ? water : PEAT, pool ? 0.95 : speck > 0.84 ? 1.25 : 1);
          bare = true;
        }
        const steep = gr.read(gr.crag, x, y);
        const rocky = h0 > 60 || steep > 0.1 ? noise(x * 0.028 + 20, y * 0.045) : 0;
        const cr = rocky ? Math.min(1, smooth((rocky - 0.6) * 7) * smooth((h0 - 80) / 90) + steep * 1.3) : 0;
        if (cr > 0.42) {
          // Facets: one face lit, the next in shade, with a dark crack between.
          const f = noise(x * 0.11, y * 0.06);
          set(crag, f > 0.58 ? 1.24 : f > 0.44 ? 0.96 : 0.68);
          if (Math.abs(f - 0.44) < 0.018) set(crag, 0.42);
          bare = true;
        }
        if (edge < 3.4) { set(shingle, edge < 1 ? 0.62 : speck > 0.7 ? 1.12 : 0.96); bare = true; }
        const bk = gr.read(gr.beck, x, y) + rag * 0.04;
        if (bk > 0.6) { set(bk > 0.72 ? water : shingle, bk > 0.72 ? (speck > 0.86 ? 1.5 : 1.1) : 0.8); bare = true; }
        if (season === 3 && up > 90 && cr < 0.42) set(SNOW);
        // Tufts, two dark and one light to each clump.
        if (!bare) {
          const t = NOISE[((((y >> 2) * 3 + 11) & 255) << 8) | (((x >> 2) * 5 + 17) & 255)];
          if (t > 0.93) set([R, G, B], (x & 3) === 0 || (x & 3) === 2 ? 0.8 : 1);
          else if (t < 0.045) set([R, G, B], (y & 3) < 2 ? 1.13 : 1);
        }
        lit = 1.02 + gr.read(gr.shade, x, y) * 1.7;
        lit = Math.round(lit * 7) / 7;
      }
      if (lit > 1) put(SUN, Math.min(0.34, (lit - 1) * 0.62));
      else put(DARK, Math.min(0.46, (1 - lit) * 0.8));
      const v = pack(R, G, B);
      for (let q = Math.max(0, a); q < b && q < CHUNK; q++) out[q * CHUNK + i] = v;
    }
  }
  return new Uint8ClampedArray(out.buffer);
}
