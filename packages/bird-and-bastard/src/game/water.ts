/**
 * What moves on the ground: the current, and the shade of clouds. Both are pure functions of the time, in seconds,
 * and stand still when it does. The water itself is in the painted squares; this lays only what moves on it.
 *
 * Nothing is clipped. Every mark has a place found once to lie in open water, and room there to drift in.
 */
import { NOISE, STRIDE, TOP, noise, type Beck, type Ground } from './ground';
import { kept, stream, type Ctx } from './kit';

interface Eddy { x: number; y: number; /** The way the water runs. */ dx: number; dy: number; run: number; deep: number; seed: number; /** Its own number, by which its ripples rise and are lost. */ id: number }
/** A patch of small waves, for one place in the river. */
interface Patch { x: number; y: number; dx: number; dy: number; w: number; run: number; seed: number; /** A pool in the moss: slow, and hardly stirred. */ calm?: boolean; id: number }
/** Where a wave comes in: the edge of the sand, and the way out to sea from it. */
interface Surf { x: number; y: number; dx: number; dy: number; seed: number; big: number }
interface Fall { b: Beck; x: number; y: number; lean: number; steep: number; half: number; seed: number }
interface Found { river: Eddy[]; patches: Patch[]; becks: Fall[][]; surf: Surf[] }
const found = new WeakMap<Ground, Found>();

/** The places where water can be seen to move, left to right. Found once for a ground. */
function find(gr: Ground): Found {
  let f = found.get(gr);
  if (f) return f;
  if (!gr.map.river.length) { f = { river: [], patches: [], becks: fallsOf(gr), surf: [] }; found.set(gr, f); return f; }
  const m = gr.map;
  const river: Eddy[] = [];
  const GX = 17;
  const GY = 8;
  for (let i = 0; i * GX < gr.w; i++) {
    const col = Math.max(0, Math.min(m.w - 1, Math.round((i * GX) / 64 - 0.5)));
    let lo = m.river[col];
    let hi = lo;
    for (let c = Math.max(0, col - 1); c <= Math.min(m.w - 1, col + 1); c++) { lo = Math.min(lo, m.river[c]); hi = Math.max(hi, m.river[c]); }
    for (let y = (lo - 0.6) * 55; y < (hi + 1.7) * 55; y += GY) {
      const j = Math.round(y / GY);
      const h = (a: number) => NOISE[((j * 7 + a) & 255) << 8 | (i & 255)];
      const x = (i + h(1)) * GX;
      const yy = (j + h(2)) * GY;
      const s = gr.shore(x, yy);
      if (s < 2.5) continue;
      // Along the bank, and downstream, which is to the right.
      const gx = gr.shore(x + 9, yy) - gr.shore(x - 9, yy);
      const gy = gr.shore(x, yy + 9) - gr.shore(x, yy - 9);
      const k = Math.hypot(gx, gy);
      let dx = 1;
      let dy = 0;
      if (k > 4) { dx = -gy / k; dy = gx / k; if (dx < 0) { dx = -dx; dy = -dy; } }
      let run = 15;
      while (run > 3 && (gr.shore(x + dx * run, yy + dy * run) < 1.5 || gr.shore(x - dx * run, yy - dy * run) < 1.5)) run -= 2;
      river.push({ x, y: TOP + yy - gr.heightAt(x, yy), dx, dy, run, deep: Math.min(1, s / 24), seed: h(3) + i * 0.137, id: 0 });
    }
  }
  // Patches overlap, so between them the whole surface is in movement. Each fits inside the banks where it lies.
  const patches: Patch[] = [];
  for (let i = 0; i < river.length; i++) {
    const e = river[i];
    if (e.deep < 0.3 || i % 5) continue;
    const s = e.deep * 24;
    patches.push({ x: e.x, y: e.y, dx: e.dx, dy: e.dy, w: 22 + s * 2.1, run: Math.min(e.run, 11), seed: e.seed, id: 0 });
  }
  // Pools in the moss lie where the ground is painted wettest (paint.ts), and only the wind moves them.
  for (let j = 0; j * 26 < gr.h; j++) for (let i = 0; i * 30 < gr.w; i++) {
    const [x, y] = [i * 30 + (j % 2) * 15, j * 26];
    if (y >= m.h * 55 || gr.read(gr.moss, x, y) < 0.55 || noise(x * 0.026 + 14, y * 0.06 + 3) * 0.75 + noise(x * 0.07, y * 0.13) * 0.25 > 0.22) continue;
    patches.push({ x, y: TOP + y - gr.heightAt(x, y), dx: 1, dy: 0, w: 24, run: 3, seed: NOISE[((j & 255) << 8) | (i & 255)] * 9, calm: true, id: 0 });
  }
  patches.sort((a, b) => a.x - b.x);
  river.sort((a, b) => a.x - b.x);
  patches.forEach((p, i) => { p.id = i; });
  river.forEach((e, i) => { e.id = i; });
  f = { river, patches, becks: fallsOf(gr), surf: [] };
  found.set(gr, f);
  return f;
}
const fallsOf = (gr: Ground): Fall[][] => gr.becks.map(b => {
    const out: Fall[] = [];
    for (let i = 1; i < b.xs.length - 1; i++) for (let q = 0; q < 2; q++) {
      const y = b.y0 + (i + q / 2) * STRIDE;
      const x = gr.beckX(b, y);
      const half = gr.beckAt(x, y);
      if (half < 1.5 || gr.shore(x, y) > 0 || gr.hidden(x, y)) continue;
      const Y = TOP + y - gr.heightAt(x, y);
      // The way it runs: down the picture, or up it from a fell on the near side.
      const y2 = b.up ? y - STRIDE : y + STRIDE;
      const Y2 = TOP + y2 - gr.heightAt(gr.beckX(b, y2), y2);
      out.push({ b, x, y: Y, lean: gr.beckX(b, y2) - x, steep: Y2 - Y, half, seed: NOISE[((i & 255) << 8) | (q * 91 + 13)] });
    }
    return out;
  });

// Where there are many rivers, lakes and a sea the whole of it would take seconds to go over, and most is never looked at.
// So it is gone over a square at a time, as each comes into view.
const SQUARE = 512;
interface Seen { at: string; f: Found }
const pieces = new WeakMap<Ground, { squares: Map<string, Found>; last: Seen | null }>();
function around(gr: Ground, l: number, t: number, r: number, b: number): Found {
  const whole = find(gr);
  if (gr.map.river.length) return whole;
  let p = pieces.get(gr);
  if (!p) pieces.set(gr, (p = { squares: new Map(), last: null }));
  // Water lies no higher than this above the ground's own plane.
  const [i0, j0, i1, j1] = [Math.max(0, Math.floor(l / SQUARE)), Math.max(0, Math.floor((t - TOP) / SQUARE)), Math.floor(Math.min(gr.w, r) / SQUARE), Math.floor((Math.min(gr.h, b) - TOP + 260) / SQUARE)];
  const at = [i0, j0, i1, j1].join();
  if (p.last?.at === at) return p.last.f;
  const f: Found = { river: [], patches: [], becks: whole.becks, surf: [] };
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const key = `${i}/${j}`;
    let q = p.squares.get(key);
    if (!q) {
      if (p.squares.size > 160) p.squares.clear();
      p.squares.set(key, (q = square(gr, i * SQUARE, j * SQUARE)));
    }
    f.river.push(...q.river); f.patches.push(...q.patches); f.surf.push(...q.surf);
  }
  f.river.sort((a, b) => a.x - b.x);
  f.patches.sort((a, b) => a.x - b.x);
  p.last = { at, f };
  return f;
}
function square(gr: Ground, x0: number, y0: number): Found {
  const f: Found = { river: [], patches: [], becks: [], surf: [] };
  const m = gr.map;
  const GX = 17;
  const GY = 8;
  for (let i = Math.ceil(x0 / GX); i * GX < x0 + SQUARE; i++) for (let j = Math.ceil(y0 / GY); j * GY < y0 + SQUARE; j++) {
    const h = (a: number) => NOISE[((j * 7 + a) & 255) << 8 | (i & 255)];
    const x = (i + h(1)) * GX;
    const y = (j + h(2)) * GY;
    if (y >= m.h * 55 || gr.read(gr.water, x, y) < 0.3) continue;
    const out = gr.read(gr.deep!, x, y);
    // Far from land few marks do for much water.
    if (out > 0.12 && (i * 5 + j * 3) % 8) continue;
    const s = gr.shore(x, y);
    if (s < 2.5) continue;
    const salt = gr.read(gr.salt!, x, y) > 0.3;
    const gx = gr.shore(x + 9, y) - gr.shore(x - 9, y);
    const gy = gr.shore(x, y + 9) - gr.shore(x, y - 9);
    const k = Math.hypot(gx, gy);
    let dx = 1;
    let dy = 0;
    // These rivers run to the west and the south.
    if (k > 4) { dx = -gy / k; dy = gx / k; if (dy - dx * 0.6 < 0) { dx = -dx; dy = -dy; } }
    let run = 15;
    while (run > 3 && (gr.shore(x + dx * run, y + dy * run) < 1.5 || gr.shore(x - dx * run, y - dy * run) < 1.5)) run -= 2;
    const Y = TOP + y - gr.heightAt(x, y);
    const id = i * 1021 + j;
    const seed = h(3) + i * 0.137;
    f.river.push({ x, y: Y, dx, dy, run, deep: Math.min(1, s / 24), seed, id });
    if (s > 7 && (out > 0.12 ? h(4) < 0.5 : id % 5 === 0)) f.patches.push({ x, y: Y, dx, dy, w: out > 0.12 ? 110 + out * 90 : 22 + Math.min(24, s) * 2.1, run: Math.min(run, out > 0.12 ? 15 : 11), seed, id, calm: !salt && out > 0.12 });
  }
  // The edge of the open sea.
  for (let i = Math.ceil(x0 / 22); i * 22 < x0 + SQUARE; i++) for (let j = Math.ceil(y0 / 18); j * 18 < y0 + SQUARE; j++) {
    const h = NOISE[((j * 13 + 5) & 255) << 8 | (i & 255)];
    let [x, y] = [(i + h) * 22, (j + 0.5) * 18];
    if (y >= m.h * 55 || gr.read(gr.salt!, x, y) < 0.15) continue;
    const s = gr.shore(x, y);
    if (s < -14 || s > 14) continue;
    const gx = gr.shore(x + 14, y) - gr.shore(x - 14, y);
    const gy = gr.shore(x, y + 14) - gr.shore(x, y - 14);
    const k = Math.hypot(gx, gy);
    if (k < 6) continue;
    const [dx, dy] = [gx / k, gy / k];
    x -= (dx * s * 28) / k; y -= (dy * s * 28) / k;
    // Only where there is water enough before it for a wave to make.
    const big = gr.read(gr.deep!, x + dx * 190, y + dy * 190);
    if (big < 0.16 || Math.abs(gr.shore(x, y)) > 5) continue;
    f.surf.push({ x, y: TOP + y - gr.heightAt(x, y), dx, dy, seed: h, big: Math.min(1, big * 2.2) });
  }
  // Pools in the moss.
  for (let j = Math.ceil(y0 / 26); j * 26 < y0 + SQUARE; j++) for (let i = Math.ceil(x0 / 30); i * 30 < x0 + SQUARE; i++) {
    const [x, y] = [i * 30 + (j % 2) * 15, j * 26];
    if (y >= m.h * 55 || gr.read(gr.moss, x, y) < 0.55 || noise(x * 0.026 + 14, y * 0.06 + 3) * 0.75 + noise(x * 0.07, y * 0.13) * 0.25 > 0.22) continue;
    f.patches.push({ x, y: TOP + y - gr.heightAt(x, y), dx: 1, dy: 0, w: 24, run: 3, seed: NOISE[((j & 255) << 8) | (i & 255)] * 9, calm: true, id: i * 1021 + j });
  }
  return f;
}
/** Patches of waves seen from above: thin crests, dark below and pale above, fading out all round. Made once for a sky. */
const waves = new Map<number, HTMLCanvasElement[]>();
const PW = 160;
const PH = 72;
function wavelets(season: number): HTMLCanvasElement[] {
  let w = waves.get(season);
  if (w) return w;
  const pale = [[176, 204, 206], [170, 198, 202], [180, 188, 178], [160, 180, 194]][season];
  w = [0, 1, 2, 3].map(id => {
    const c = document.createElement('canvas');
    c.width = PW;
    c.height = PH;
    const g = c.getContext('2d')!;
    const d = g.createImageData(PW, PH);
    // The surface: long low waves, bent and broken by slower ones. Its slope is what catches the sky.
    const lift = (x: number, y: number) => {
      const b = noise(x * 0.03 + id * 31, y * 0.05) * 9;
      return noise(x * 0.055 + id * 17, y * 0.2 + b) * 0.6 + noise(x * 0.12 + id * 5, y * 0.42 + b * 1.4 + 40) * 0.4;
    };
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const u = (x / PW - 0.5) * 2;
      const v = (y / PH - 0.5) * 2;
      const edge = Math.max(0, 1 - (u * u + v * v));
      const s = (lift(x, y + 1) - lift(x, y - 1)) * 4.2;
      const k = Math.max(0, Math.abs(s) - 0.12) * edge;
      const i = (y * PW + x) * 4;
      const up = s > 0;
      d.data[i] = up ? pale[0] : 6; d.data[i + 1] = up ? pale[1] : 20; d.data[i + 2] = up ? pale[2] : 28;
      d.data[i + 3] = 255 * Math.min(0.6, k * k * (up ? 1.5 : 1.1) + k * 0.12);
    }
    g.putImageData(d, 0, 0);
    return c;
  });
  waves.set(season, w);
  return w;
}
const chance = (n: number, k: number) => NOISE[((Math.imul(n, 37) + k * 53) & 255) << 8 | ((n >> 3) * 11 + n + k * 7) & 255];

/**
 * The moving part of the water, over the painted ground and under everything else. `g` is already in the picture's
 * own measure; l, t, r, b is what of it shows.
 */
export function drawWater(g: Ctx, ground: Ground, l: number, t: number, r: number, b: number, time: number, season: number): void {
  const f = around(ground, l, t, r, b);
  const winter = season === 3;
  const sky = winter ? '176,194,206' : season === 2 ? '184,190,178' : '172,200,204';
  g.save();
  g.lineCap = 'round';
  const sheets = wavelets(season);
  for (const e of f.patches) {
    const k = e.id;
    if (e.x < l - 60) continue;
    if (e.x > r + 60) break;
    if (e.y < t - 40 || e.y > b + 40) continue;
    if (e.calm && winter) continue;
    const u = time / ((5.2 + (e.seed % 1) * 2.4) * (e.calm ? 1.7 : 1)) + e.seed * 9;
    const n = Math.floor(u);
    const p = u - n;
    const s = (p - 0.5) * 2 * e.run;
    const w = e.w * (0.85 + chance(n + k, 6) * 0.3);
    const h = w * 0.45;
    g.save();
    g.globalAlpha = Math.sin(Math.PI * p) ** 1.2 * (e.calm ? 0.24 : winter ? 0.42 : e.w > 90 ? 0.4 : 0.52);
    g.transform(1, e.dy * 0.4, 0, 1, e.x + e.dx * s, e.y + e.dy * s);
    g.drawImage(sheets[Math.floor(chance(n + k, 7) * 4)], -w / 2, -h / 2, w, h);
    g.restore();
  }
  // Strokes are gathered by how strong they are, so the pen changes only a few times.
  const STEPS = 4;
  // And in short runs: the river is gone over from left to right, so a run of marks lies close together, and many small
  // paths are far quicker to draw than one as wide as the screen.
  const run = () => { let n = 0; const all = [new Path2D()]; return { all, next: () => { if (++n % 20 === 0) all.push(new Path2D()); return all[all.length - 1]; } }; };
  const dark = Array.from({ length: STEPS }, run);
  const pale = Array.from({ length: STEPS }, run);
  const glint = run();
  let a = 0;
  let z = f.river.length;
  while (a < z) { const m = (a + z) >> 1; if (f.river[m].x < l - 30) a = m + 1; else z = m; }
  for (let i = a; i < f.river.length; i++) {
    const e = f.river[i];
    if (e.x > r + 30) break;
    if (e.y < t - 20 || e.y > b + 20) continue;
    // Each ripple swells, drifts and is lost, and the next rises a little to one side of it. The middle of the stream is quicker.
    const life = 4.6 - e.deep * 1.7 + e.seed % 1;
    const u = time / life + e.seed * 7;
    const n = Math.floor(u);
    const p = u - n;
    const c = chance(n + e.id * 3, 1);
    if (c < 0.62) continue;
    const force = Math.sin(Math.PI * p) ** 1.4 * (0.2 + c * 0.6);
    const step = Math.min(STEPS - 1, Math.floor(force * STEPS));
    if (force < 0.1) continue;
    const s = (p - 0.5) * 2 * e.run * 0.62;
    const side = (chance(n + e.id, 2) - 0.5) * 5;
    const x = e.x + e.dx * s - e.dy * side;
    const y = e.y + (e.dy * s + e.dx * side) * 0.9 + Math.sin(time * 1.7 + e.seed * 40) * 0.35;
    const len = (2 + c * 5) * Math.min(1, e.run / 9) * (0.6 + force * 0.4);
    const bow = 0.8 + c * 0.9;
    const q = dark[step].next();
    q.moveTo(x - e.dx * len, y - e.dy * len + 0.9);
    q.quadraticCurveTo(x, y - bow + 0.9, x + e.dx * len, y + e.dy * len + 0.9);
    if (c > 0.74) {
      const w = pale[step].next();
      w.moveTo(x - e.dx * len * 0.7, y - e.dy * len * 0.7);
      w.quadraticCurveTo(x, y - bow, x + e.dx * len * 0.6, y + e.dy * len * 0.6);
    }
    // Now and then the sun is caught for a moment.
    if (!winter && c > 0.9 && p > 0.4 && p < 0.6) { const k = Math.sin((p - 0.4) * 5 * Math.PI) * 0.9; const q = glint.next(); q.moveTo(x + k, y); q.ellipse(x, y - 0.4, k * 1.3, k * 0.45, 0, 0, 7); }
  }
  for (let k = 0; k < STEPS; k++) {
    const v = (k + 0.6) / STEPS;
    g.lineWidth = 1.5;
    g.strokeStyle = `rgba(8,24,32,${0.3 * v})`;
    for (const q of dark[k].all) g.stroke(q);
    g.lineWidth = 0.75;
    g.strokeStyle = `rgba(${sky},${0.42 * v})`;
    for (const q of pale[k].all) g.stroke(q);
  }
  g.fillStyle = 'rgba(255,248,222,.75)';
  for (const q of glint.all) g.fill(q);

  // A fish rises: two rings, widening and fading. None under winter's skin of ice.
  if (!winter) for (let i = a; i < f.river.length && f.river[i].x < r; i += 1) {
    const e = f.river[i];
    if ((e.id * 29) % 83 || e.deep < 0.55 || e.y < t || e.y > b) continue;
    const u = time / 11 + e.seed * 5;
    const p = (u - Math.floor(u)) * 11;
    if (p > 2.6 || chance(Math.floor(u) + e.id, 4) < 0.4) continue;
    for (const late of [0, 0.4]) {
      const q = (p - late) / 2.2;
      if (q <= 0 || q >= 1) continue;
      const rad = 1 + 9 * (1 - (1 - q) * (1 - q));
      g.lineWidth = 0.8;
      g.strokeStyle = `rgba(${sky},${0.5 * (1 - q) ** 1.3})`;
      g.beginPath(); g.ellipse(e.x, e.y, rad, rad * 0.62, 0, 0, 7); g.stroke();
      g.strokeStyle = `rgba(8,24,32,${0.3 * (1 - q)})`;
      g.beginPath(); g.ellipse(e.x, e.y + 0.8, rad, rad * 0.62, 0, 0.2, 2.9); g.stroke();
    }
  }

  // The sea comes in: a line of foam runs up the sand, stops, and slides back as a thinner one.
  if (f.surf.length) {
    const comes = Array.from({ length: STEPS }, run);
    const goes = Array.from({ length: STEPS }, run);
    for (const e of f.surf) {
      if (e.x < l - 40 || e.x > r + 40 || e.y < t - 40 || e.y > b + 40) continue;
      for (const late of [0, 0.5]) {
        // Long stretches of the shore keep nearly the same time.
        const u = time / 6.4 + late + noise(e.x * 0.0042, e.y * 0.0042) * 3.4 + e.seed * 0.07;
        const p = u - Math.floor(u);
        const back = p > 0.62;
        const off = back ? 1 + ((p - 0.62) / 0.38) * 9 : 26 * (1 - p / 0.62) ** 1.3 + 1;
        const k = (back ? 1 - (p - 0.62) / 0.38 : Math.min(1, p * 3.4)) * e.big * (0.6 + e.seed * 0.4);
        if (k < 0.08) continue;
        const q = (back ? goes : comes)[Math.min(STEPS - 1, Math.floor(k * STEPS))].next();
        const [x, y] = [e.x + e.dx * off, e.y + e.dy * off * 0.9];
        const len = 11 + e.seed * 8;
        const bow = 2.4 + e.seed * 2;
        q.moveTo(x - e.dy * len, y + e.dx * len * 0.9);
        q.quadraticCurveTo(x - e.dx * bow, y - e.dy * bow, x + e.dy * len, y - e.dx * len * 0.9);
      }
    }
    for (let k = 0; k < STEPS; k++) {
      const v = (k + 0.6) / STEPS;
      g.lineWidth = 2.2; g.strokeStyle = `rgba(232,236,228,${0.62 * v})`;
      for (const q of comes[k].all) g.stroke(q);
      g.lineWidth = 1.1; g.strokeStyle = `rgba(226,230,220,${0.4 * v})`;
      for (const q of goes[k].all) g.stroke(q);
    }
  }

  // Foam: a collar on the upstream side of each stone and a tail below it that wavers.
  const foam = run();
  const thin = run();
  for (const s of ground.stones) {
    if (s.x < l - 20 || s.x > r + 20) continue;
    const y = TOP + s.y - ground.heightAt(s.x, s.y);
    if (y < t - 20 || y > b + 20) continue;
    const k = 0.5 + 0.5 * Math.sin(time * 2.3 + s.seed);
    const w = Math.sin(time * 1.6 + s.seed * 1.7);
    const R = s.r * 1.08;
    const collar = foam.next();
    const tail = thin.next();
    collar.moveTo(s.x - R * 0.2, y - R * 0.5);
    collar.quadraticCurveTo(s.x - R * (1.25 + k * 0.12), y - R * 0.3, s.x - R * 0.75, y + R * (0.42 + k * 0.1));
    for (const q of [-0.35, 0.45]) {
      tail.moveTo(s.x + R * 0.95, y + R * q);
      tail.bezierCurveTo(s.x + R * 1.8, y + R * q + w * 0.6, s.x + R * 2.4, y + R * q * 1.2 - w * 0.9, s.x + R * (3 + k * 0.9), y + R * q * 1.4 + w * 0.7);
    }
  }
  g.lineWidth = 0.9;
  g.strokeStyle = 'rgba(214,224,222,.5)';
  for (const q of foam.all) g.stroke(q);
  g.lineWidth = 0.6;
  g.strokeStyle = 'rgba(206,220,220,.26)';
  for (const q of thin.all) g.stroke(q);

  // The becks: quick, and white where they drop.
  const quick = run();
  const shade = run();
  const white = run();
  for (const beck of f.becks) if (beck.length && beck[0].b.right > l - 60 && beck[0].b.left < r + 60) for (let i = 0; i < beck.length; i++) {
    const e = beck[i];
    if (e.x < l - 20 || e.x > r + 20 || e.y < t - 30 || e.y > b + 30) continue;
    const fall = e.steep / STRIDE - 1;
    const u = time * (1.5 + fall * 0.9) + e.seed * 9;
    const p = u - Math.floor(u);
    const c = chance(Math.floor(u) + i * 5, 3);
    const swell = Math.sin(Math.PI * p);
    const side = (c - 0.5) * 1.5 * e.half;
    const x = e.x + e.lean * p * 1.4 + side;
    const y = e.y + e.steep * p * 1.4;
    const n = swell * (0.2 + c * 0.45);
    const w = (fall > 0.32 ? white : c > 0.45 ? quick : shade).next();
    w.moveTo(x, y);
    w.quadraticCurveTo(x + e.lean * n * 0.5 + (c - 0.5), y + e.steep * n * 0.5, x + e.lean * n, y + e.steep * n);
  }
  g.lineWidth = 0.9;
  g.strokeStyle = 'rgba(8,22,28,.34)';
  for (const q of shade.all) g.stroke(q);
  g.strokeStyle = `rgba(${sky},.3)`;
  g.lineWidth = 0.65;
  for (const q of quick.all) g.stroke(q);
  g.strokeStyle = 'rgba(214,224,224,.4)';
  g.lineWidth = 1.1;
  for (const q of white.all) g.stroke(q);
  g.restore();
}

/** Three clouds, each a soft ragged shadow. Made small: they are only ever seen blurred. */
let clouds: (HTMLCanvasElement | null)[] = [];
kept.push(() => { clouds = []; waves.clear(); });
const CW = 192;
const CH = 112;
function cloud(id: number): HTMLCanvasElement | null {
  if (clouds[id] !== undefined) return clouds[id];
  const c = document.createElement('canvas');
  c.width = CW;
  c.height = CH;
  const g = c.getContext('2d');
  if (!g) return (clouds[id] = null);
  const d = g.createImageData(CW, CH);
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    const u = (x / CW - 0.5) * 2;
    const v = (y / CH - 0.5) * 2;
    const n = noise(x * 0.035 + id * 40, y * 0.05) * 0.6 + noise(x * 0.085, y * 0.11 + id * 40) * 0.28 + noise(x * 0.2 + id * 9, y * 0.25) * 0.12;
    const k = Math.max(0, Math.min(1, (n * 1.5 - 0.1 - (u * u + v * v) * 0.95) * 2));
    const i = (y * CW + x) * 4;
    d.data[i] = 10; d.data[i + 1] = 17; d.data[i + 2] = 32;
    d.data[i + 3] = 255 * k * k * (3 - 2 * k);
  }
  g.putImageData(d, 0, 0);
  return (clouds[id] = c);
}

/** The shade of clouds going over, slowly, from the west. Laid over everything that stands, before any marks. */
export function drawCloudShade(g: Ctx, l: number, t: number, r: number, b: number, time: number, season: number, k = 1): void {
  if (k <= 0) return;
  const W = 1500;
  const H = 860;
  const ox = time * 13;
  const oy = time * 2.6;
  const alpha = g.globalAlpha;
  g.globalAlpha = alpha * k * [0.18, 0.15, 0.18, 0.15][season];
  for (let j = Math.floor((t - oy) / H) - 1; j <= (b - oy) / H; j++) for (let i = Math.floor((l - ox) / W) - 1; i <= (r - ox) / W; i++) {
    const rand = stream(Math.imul(i, 40503) ^ Math.imul(j, 92821));
    if (rand() < 0.28) continue;
    const c = cloud(Math.floor(rand() * 3));
    const w = 820 + rand() * 640;
    const x = i * W + ox + rand() * (W * 2 - w);
    const y = j * H + oy + rand() * (H * 0.9);
    if (c && x < r && x + w > l && y < b && y + w * 0.56 > t) g.drawImage(c, x, y, w, w * 0.56);
  }
  g.globalAlpha = alpha;
}
