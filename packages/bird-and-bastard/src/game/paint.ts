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
  ['#5e767b', '#7d8b51', '#8a8f58', '#8a7450', '#7f835e', '#7d8080', '#9fb1ba', '#dfe3dc'],
  ['#58717a', '#6e7f47', '#7d874f', '#66753f', '#7c7d58', '#797d7c', '#8ea9b8', '#dedfd2'],
  ['#566a70', '#7d804a', '#8d8250', '#87603c', '#7f6e4c', '#777877', '#9aa6ab', '#e0d6c0'],
  ['#56666e', '#a4a795', '#b0afa0', '#9b8c7a', '#c9cdce', '#777c80', '#a3afb8', '#dde1e2'],
].map(r => r.map(hex));
const DARK = [30, 40, 48];
const SUN = [250, 236, 196];
const SNOW = [232, 236, 239];
const PEAT = [70, 60, 46];

/** The square whose top left corner is (cx, cy) in CHUNK steps, as pixels ready for a canvas. */
export function paintChunk(gr: Ground, season: number, cx: number, cy: number): Uint8ClampedArray {
  const out = new Uint32Array(CHUNK * CHUNK);
  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  const [water, floor, rough, brack, high, crag, skyA, skyB] = TINT[season];
  const shingle = season === 3 ? [178, 180, 176] : [150, 146, 130];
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
      const w = fbm(x * 0.0125, y * 0.02);
      const wet = gr.read(gr.water, x, y);
      const grain = NOISE[((y & 255) << 8) | (x & 255)] - 0.5;
      const tuft = NOISE[((((y >> 1) + 31) & 255) << 8) | (((x >> 1) + 17) & 255)] - 0.5;
      const clump = NOISE[((((y >> 2) + 77) & 255) << 8) | (((x >> 2) + 39) & 255)] - 0.5;
      const edge = (0.3 - wet) * TY + (w - 0.5) * 7;
      let lit: number;
      if (edge < 0) {
        const deep = smooth(-edge / 9);
        R = water[0]; G = water[1]; B = water[2];
        put(shingle, (1 - deep) * 0.5);
        put([42, 56, 58], deep * 0.3);
        put([206, 217, 219], smooth((noise(x * 0.03 + y * 0.01, y * 0.42) - 0.58) * 5) * (0.2 + 0.3 * deep));
        lit = 1 + grain * 0.05;
      } else {
        const up = h0 + (w - 0.5) * 70;
        R = floor[0]; G = floor[1]; B = floor[2];
        put(rough, smooth((w - 0.42) * 4) * 0.5);
        put(rough, smooth((up - 12) / 40));
        if (up > 50) put(brack, smooth((up - 50) / 60) * smooth((noise(x * 0.016 + 8, y * 0.03) - 0.3) * 3));
        if (up > 130) put(high, smooth((up - 130) / 80));
        const moss = gr.read(gr.moss, x, y);
        if (moss > 0.12) {
          const m = smooth((moss - 0.12 + (w - 0.5) * 0.5) * 3);
          put(PEAT, m * 0.62);
          put([96, 112, 116], m * smooth((noise(x * 0.05, y * 0.11) - 0.62) * 8) * 0.8);
        }
        const steep = gr.read(gr.crag, x, y);
        const rocky = h0 > 60 || steep > 0.1 ? noise(x * 0.028 + 20, y * 0.045) : 0;
        const cr = rocky ? Math.min(1, smooth((rocky - 0.6) * 7) * smooth((h0 - 80) / 90) + steep * 1.3) : 0;
        if (cr > 0.02) {
          put(crag, Math.min(0.92, cr));
          put(DARK, cr * smooth((noise(x * 0.16, y * 0.07) - 0.55) * 6) * 0.42);
          put([206, 208, 200], cr * smooth((noise(x * 0.12 + 9, y * 0.1) - 0.62) * 6) * 0.4);
        }
        put(shingle, smooth(1 - edge / 5) * 0.7);
        const bk = gr.read(gr.beck, x, y) + clump * 0.12;
        if (bk > 0.56) { put(shingle, smooth((bk - 0.56) * 7) * 0.6); if (bk > 0.76) put([170, 188, 192], 0.8); }
        if (season === 3) put(SNOW, Math.min(0.9, smooth((up - 60) / 90) * (0.95 - cr * 0.65) + 0.22 * smooth((w - 0.42) * 5)));
        lit = 1.05 + gr.read(gr.shade, x, y) * 1.3 + tuft * 0.13 + grain * 0.12 + clump * 0.09 + (w - 0.5) * 0.3;
      }
      if (lit > 1) put(SUN, Math.min(0.5, (lit - 1) * 0.85));
      else put(DARK, Math.min(0.62, (1 - lit) * 0.9));
      const far = smooth((h0 - 60) / 240);
      put(skyB, far * 0.22);
      put(skyA, far * 0.18);
      const v = pack(R, G, B);
      for (let q = Math.max(0, a); q < b && q < CHUNK; q++) out[q * CHUNK + i] = v;
    }
  }
  return new Uint8ClampedArray(out.buffer);
}
