/**
 * What the page itself has to do with growing things, frame by frame: trees that sway and are felled, corn in the wind, a flag. And how much room
 * each wants, how many of it there are and where scrub grows. The painting of them, which is long, is in flora.ts and is done by the workers.
 */
import { sway, wind } from './fx';
import { K, lit, SHADE_ALPHA, SHADOW, SNOW, stream, type Ctx, type P2, type Season } from './kit';

const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
const smooth = (v: number): number => { const k = clamp(v); return k * k * (3 - 2 * k); };

export type TreeKind = 'oak' | 'ash' | 'birch' | 'thorn' | 'pine' | 'holly';
export const TREES: readonly TreeKind[] = ['oak', 'ash', 'birch', 'thorn', 'pine', 'holly'];
/** How many of each kind before one repeats. */
export const TREE_VARIANTS = 8;
/** Room round the foot: half its width, above and below. The shadow reaches further than the tree. */
export const TREE_ROOM: readonly [number, number, number] = [82, 66, 34];
/** How freely each moves in the wind, for `sway`. */
export const GIVE: Readonly<Record<TreeKind, number>> = { oak: 0.85, ash: 1.15, birch: 1.6, thorn: 0.75, pine: 1, holly: 0.6 };

/**
 * A kept tree drawn leaning with the wind. `x`, `y` is its foot on the picture; the canvas shows from `w` left of the
 * foot to `w` right of it and from `up` above, `h` tall in all; `lean` comes from `sway`. The foot stays where it is,
 * and the crown goes furthest: the picture is laid in three bands, each leaning more than the one below.
 */
export function drawSwaying(g: CanvasRenderingContext2D, sprite: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, up: number, h: number, scale = 1, lean = 0): void {
  if (Math.abs(lean) < 0.002) { g.drawImage(sprite, x - w * scale, y - up * scale, w * 2 * scale, h * scale); return; }
  const q = sprite.height / h;
  // The canvas is wide enough for the shadow; the tree itself keeps to the middle of it, and only that is drawn.
  const mid = Math.min(w, 36);
  const sx = ((w - mid) / (w * 2)) * sprite.width;
  const sw = (mid / w) * sprite.width;
  const low = Math.min(h - up, 9);
  const over = 0.6;
  // From the ground up, so each band's edge is hidden by the next. At height s above the foot of a band the picture has
  // moved by what the bands below have come to, and by lean * (s - from). There are hundreds of trees, so the leaning is
  // put on and taken off again by hand, and not by keeping the whole state of the canvas three times for each.
  let shift = 0;
  let from = 0;
  for (let i = 0; i < 3; i++) {
    const to = up * BANDS[i][0];
    const m = lean * BANDS[i][1];
    const foot = i ? from : -low;
    const top = -to * scale;
    const tall = to - foot + (i ? over : 0);
    // x' = x + shift + -m * (y + from), about the tree's own foot.
    const dx = x + (shift - m * from) * scale;
    g.transform(1, 0, -m, 1, dx + m * y - x, 0);
    g.drawImage(sprite, sx, (up - to) * q, sw, tall * q, x - mid * scale, y + top, mid * 2 * scale, tall * scale);
    g.transform(1, 0, m, 1, -(dx + m * y - x), 0);
    shift += m * (to - from);
    from = to;
  }
}
/** How far up each band goes, and how much it leans. */
const BANDS = [[0.22, 0.25], [0.55, 0.85], [1, 1.35]];

/**
 * A tree coming down, `fall` from 0 to 1. It shivers under the axe, hangs, then goes over faster and faster, strikes,
 * springs back once on its own boughs and lies still. `way` is 1 to fall to the right, -1 to the left. The stump is
 * left standing. Pair it with fx.drawDust from `fall` 0.78 on. Give it the tree's kept `shade`: it is
 * drawn here, swinging in under the tree, so leave it out of the shadow layer. `wide` is half its width, if that is not the tree's.
 */
export function drawFelling(g: CanvasRenderingContext2D, sprite: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, up: number, h: number, scale: number, fall: number, way: 1 | -1 = 1, t = 0, shade?: CanvasImageSource, wide = w): void {
  const f = clamp(fall);
  const DOWN = 1.43;
  let a: number;
  if (f < 0.3) a = 0.012 * Math.sin(t * 21) * Math.max(0, Math.sin(t * 5.2)) + (f / 0.3) * (f / 0.3) * 0.05;
  else if (f < 0.78) { const s = (f - 0.3) / 0.48; a = 0.05 + (DOWN - 0.05) * Math.pow(s, 2.7); }
  else { const s = (f - 0.78) / 0.22; a = DOWN - 0.13 * Math.sin(s * Math.PI * 1.6) * Math.exp(-s * 3.4) * (s < 1 ? 1 : 0); }
  const flat = clamp(a / DOWN);
  const press = f < 0.78 ? 0 : smooth((f - 0.78) / 0.1);
  const tall = up * scale * 0.82;
  g.save();
  g.translate(x, y);
  if (shade) {
    // The kept shadow, pulled from where the sun throws it to where the tree now lies, and in under it.
    const ax = (way * Math.sin(a) / K + Math.cos(a) * SHADOW[0]) * (1 - press * 0.12);
    const ay = Math.cos(a) * SHADOW[1] + 0.03 * flat;
    const deep = 1 - flat * 0.3;
    g.transform(ax / SHADOW[0], (ay - SHADOW[1] * deep) / SHADOW[0], 0, deep, 0, 0);
    const was = g.globalAlpha;
    g.globalAlpha = was * SHADE_ALPHA;
    g.drawImage(shade, -wide * scale, -up * scale, wide * 2 * scale, h * scale);
    g.globalAlpha = was;
  } else {
  const sx = way * Math.sin(a) * tall + Math.cos(a) * tall * SHADOW[0] / K;
  const sy = Math.cos(a) * tall * SHADOW[1] / K + 2;
  g.rotate(Math.atan2(sy, sx));
  const long = Math.hypot(sx, sy);
  for (const [r, k] of [[1.12, 0.12], [0.95, 0.16], [0.78, 0.16]]) { g.fillStyle = `rgba(5,9,15,${k})`; g.beginPath(); g.ellipse(long * 0.62, 0, long * 0.42 * r, tall * (0.27 - flat * 0.09) * r, 0, 0, TAU); g.fill(); }
  g.fillStyle = 'rgba(5,9,15,.34)';
  g.fillRect(0, -1.4 * scale, long * 0.5, 2.6 * scale);
  }
  g.restore();
  // The cut end lifts as the trunk goes over the hinge, then drops beside the stump.
  g.save();
  g.translate(x + way * flat * 3 * scale, y - Math.sin(flat * Math.PI) * 2.4 * scale - 2.6 * scale * (1 - press * 0.4));
  g.scale(1, K);
  g.rotate(way * a);
  // Lying, its boughs are crushed under it.
  g.scale(scale * (1 - press * 0.17), scale / K);
  const q = sprite.width / (w * 2);
  const keep = up - 2.6;
  g.drawImage(sprite, 0, 0, sprite.width, keep * q, -w, -keep, w * 2, keep);
  g.fillStyle = '#c9a676';
  g.beginPath(); g.ellipse(0, 0.2, 1.7, 0.8, 0, 0, TAU); g.fill();
  g.restore();
  stump(g, x, y, 2.3 * scale, 3, Math.round(x + y));
}
export type ScrubKind = 'bush' | 'bracken' | 'gorse' | 'bramble' | 'hedge' | 'stump' | 'log' | 'reeds' | 'heather' | 'tussock' | 'stones' | 'flowers';
export const SCRUB: readonly ScrubKind[] = ['bush', 'bracken', 'gorse', 'bramble', 'hedge', 'stump', 'log', 'reeds', 'heather', 'tussock', 'stones', 'flowers'];
export const SCRUB_VARIANTS = 6;
/** Room round the middle: half its width, above and below. */
export const SCRUB_ROOM: readonly [number, number, number] = [40, 22, 15];

/**
 * What small thing, if any, stands at a node, the same every time. Kinds keep to their ground, and gather: `w`, the
 * width of the map in nodes, lets a patch spread over neighbours in every direction. Nothing here is as tall as a
 * young tree, so nobody takes it for timber. `dx`, `dy` move it off the node, clear of the middle where feet go.
 */
export function scrubAt(node: number, ground: string, seed: number, w = 97): { kind: ScrubKind; variant: number; dx: number; dy: number; k: number } | null {
  if (ground === 'w' || ground === 'd') return null;
  const x = node % w; const y = Math.floor(node / w);
  const cell = (i: number, j: number, q: number): number => stream(seed * 7 + i * 7349 + j * 9151 + q * 101)();
  // Two broad patchworks: how thick it grows here, and what kind rules.
  const near = (s: number, q: number): number => { const a = x / s; const b = y / s; const i = Math.floor(a); const j = Math.floor(b); const u = smooth(a - i); const v = smooth(b - j); return (cell(i, j, q) * (1 - u) + cell(i + 1, j, q) * u) * (1 - v) + (cell(i, j + 1, q) * (1 - u) + cell(i + 1, j + 1, q) * u) * v; };
  const r = stream(seed * 31 + node * 53 + 11);
  const thick = near(4.3, 1);
  if (r() > (thick - 0.3) * (ground === 'g' || ground === 'm' ? 1.05 : 1.35)) return null;
  const rule = clamp(near(5.1, 2) * 1.5 - 0.25 + (r() - 0.5) * 0.24, 0, 0.999);
  const lists: Record<string, ScrubKind[]> = {
    g: ['bush', 'bramble', 'flowers', 'tussock', 'stump', 'flowers', 'bush', 'log'],
    m: ['flowers', 'tussock', 'flowers', 'bush', 'flowers', 'tussock'],
    i: ['bracken', 'gorse', 'bracken', 'stones', 'bramble', 'bracken', 'heather', 'stump'],
    f: ['heather', 'stones', 'heather', 'tussock', 'stones', 'bracken'],
    s: ['reeds', 'tussock', 'reeds', 'tussock', 'tussock'],
    c: ['stones', 'heather', 'stones'],
  };
  const list = lists[ground] ?? lists.g;
  const side = r() < 0.5 ? -1 : 1;
  return { kind: list[Math.floor(rule * list.length)], variant: Math.floor(r() * SCRUB_VARIANTS), dx: side * (9 + r() * 13), dy: (r() - 0.5) * 24, k: 0.8 + r() * 0.35 };
}
/** Room round an outcrop: half its width, above and below. */
export const OUTCROP_ROOM: readonly [number, number, number] = [36, 28, 17];
export const OUTCROP_VARIANTS = 5;
export type FieldState = 'turf' | 'plough' | 'shoot' | 'green' | 'gold' | 'stubble' | 'fallow';
export const FIELD_VARIANTS = 6;
/** Room round a field's node: half its width, above and below. */
export const FIELD_ROOM: readonly [number, number, number] = [42, 46, 42];
/** Half of one node's ground: the whole of it, so that neighbours meet. */
export const FW = 32;
export const FH = 27.5;
/** Twelve ridges to a node, so a row set half a step over still meets ridge to ridge. */
export const RIDGE = (FW * 2) / 12;
/** The long S an ox team ploughs; it is nought at each end, so the next node carries it on. */
export const bow = (y: number): number => Math.sin((y / FH) * Math.PI) * 1.5;
/** A rough edge that is the same whoever asks. */
export const ragged = (v: number, s: number): number => Math.sin(s * 0.37 + v) * 0.9 + Math.sin(s * 0.83 + v * 2.3) * 0.6 + Math.sin(s * 1.9 + v * 5.1) * 0.35;
/** Which of the six neighbours are ploughed too, in the order of lattice.step: E, SE, SW, W, NW, NE. */
export type Joined = readonly [boolean, boolean, boolean, boolean, boolean, boolean];
export const ALONE: Joined = [false, false, false, false, false, false];
export const ALL: Joined = [true, true, true, true, true, true];

/** The outline of the ploughed ground: out to its neighbour where there is one, and drawn in, ragged, where not. */
export function plot(j: Joined, v: number, over = 0, side = 0.3): P2[] {
  const IN = 3.6;
  // The far side stands further off, so corn there does not hide its wall.
  const FAR = 8;
  const p: P2[] = [];
  const n = 8;
  // Each end is two halves, one against each neighbour in the next row.
  const topAt = (left: boolean) => (left ? j[4] : j[5]);
  const lowAt = (left: boolean) => (left ? j[2] : j[1]);
  const l = j[3] ? -FW - side : -FW + IN;
  const r = j[0] ? FW + 0.6 : FW - IN;
  const run = (y: (left: boolean) => number, joined: (left: boolean) => boolean, back: boolean, s: number) => {
    const q: P2[] = [];
    for (const left of [true, false]) for (let i = 0; i <= n; i++) {
      const a = left ? l : 0; const b = left ? 0 : r;
      const x = a + ((b - a) * i) / n;
      q.push([x, y(left) + (joined(left) ? 0 : ragged(v + s, x))]);
    }
    p.push(...(back ? q.reverse() : q));
  };
  run(left => (topAt(left) ? -FH - over : -FH + FAR), topAt, false, 1);
  for (let i = 1; i < n; i++) { const y = -FH + IN + ((FH * 2 - IN * 2) * i) / n; p.push([r + (j[0] ? 0 : ragged(v + 2, y)), y]); }
  run(left => (lowAt(left) ? FH + over : FH - IN), lowAt, true, 3);
  for (let i = n - 1; i > 0; i--) { const y = -FH + IN + ((FH * 2 - IN * 2) * i) / n; p.push([l + (j[3] ? 0 : ragged(v + 4, y)), y]); }
  // Where the ground turns a corner of its own, the ox team could not reach, so the corner is cut across.
  const CUT = 8.5;
  const trim = (sx: number, sy: number) => { for (const q of p) { const e = Math.abs(q[0] * sx - FW) + Math.abs(q[1] * sy - FH); if (q[0] * sx > 0 && q[1] * sy > 0 && e < CUT + 4) { const m = (CUT + 4 - e) / 2; q[0] -= sx * m; q[1] -= sy * m; } } };
  if (!j[3] && !j[4]) trim(-1, -1);
  if (!j[0] && !j[5]) trim(1, -1);
  if (!j[3] && !j[2]) trim(-1, 1);
  if (!j[0] && !j[1]) trim(1, 1);
  return p;
}

export function inside(p: P2[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}
/** The corn: foot, stalk, stalk in the sun, ear, ear in the sun; and how tall it stands. */
export const CORN: Partial<Record<FieldState, { c: readonly string[]; tall: number }>> = {
  green: { c: ['#263418', '#3f5025', '#546731', '#6b7f3f', '#8a9a54'], tall: 6.6 },
  gold: { c: ['#6f4b1b', '#9a6d27', '#ba8934', '#cfa246', '#e2c070'], tall: 8.4 },
};

/**
 * Lays a kept field (or its shade) over sloping ground. `east` and `south` are how much the ground on the picture
 * drops for each pixel that way: (y at the east edge less y at the west) / 64, and the same down the picture / 55 less
 * the flat. With both taken from the same ground, neighbours meet without a step.
 */
export function laid(g: Ctx, sprite: CanvasImageSource, x: number, y: number, room: readonly [number, number, number], east = 0, south = 0): void {
  const [w, up, low] = room;
  g.save();
  g.transform(1, east, 0, 1 + south, x, y);
  g.drawImage(sprite, -w, -up, w * 2, up + low);
  g.restore();
}

/**
 * The wind running through standing corn, over the kept field, each frame. The ears bow as a gust passes and show
 * their pale side, so a gust is seen as a bright wave crossing the field. Draws nothing for ground without corn.
 */
export function drawCorn(g: Ctx, state: FieldState, variant: number, x: number, y: number, t: number, blow?: number, joined: Joined = ALONE, east = 0): void {
  const corn = CORN[state];
  if (!corn) return;
  const v = ((variant % FIELD_VARIANTS) + FIELD_VARIANTS) % FIELD_VARIANTS;
  const { tall, c } = corn;
  const l = joined[3] ? -FW : -FW + 5; const r = joined[0] ? FW : FW - 5;
  const all = tufts(v);
  // Two strokes for the field: the ears in the light of the gust, and the hollow that follows it.
  g.save();
  const own = blow === undefined ? 1 : blow / Math.max(0.08, wind(t, x, y));
  // The wind is read every eight pixels across: it changes slowly, and the ears are many.
  const at = Array.from({ length: 12 }, (_, i) => wind(t, x - 36 + i * 8, y) * own);
  const lines: number[][] = [[], []];
  for (let i = 0; i < all.length; i += 3) {
    const px = all[i]; const py = all[i + 1]; const h = all[i + 2];
    if (px < l || px > r || (py < -FH + 7 && !(px < 0 ? joined[4] : joined[5])) || (py > FH - 5 && !(px < 0 ? joined[2] : joined[1]))) continue;
    const q = (px + py * 0.38 + 44) / 8;
    const n = Math.max(0, Math.min(9, Math.floor(q)));
    const w = at[n] + (at[n + 1] - at[n]) * clamp(q - n);
    const shake = Math.sin(t * 5.2 + h * 40 - px * 0.09);
    // Few ears show in a light air, and nearly all at the height of a gust.
    // On the broad gust ride short waves, a few paces apart: this is what the eye follows across a field.
    const roll = Math.sin((x + px) * 0.075 + (y + py) * 0.034 - t * 3.4) * 0.62 + Math.sin((x + px) * 0.041 - (y + py) * 0.05 - t * 2.3 + 1) * 0.38;
    const up = w * 0.9 + roll * (0.16 + w * 0.5) + shake * 0.06;
    const b = 0.6 + w * 2.2 + (roll + 0.3) * w * 1.5 + shake * w * 0.5;
    const e = y + py + px * east - tall * K * (0.94 + ((h * 7) % 1) * 0.18) + b * 0.3;
    if (up > 0.42 + h * 0.62) lines[0].push(x + px + b * 0.3, e + 2.1, x + px + b, e - 0.2);
    else if (up < 0.34 - h * 0.4) lines[1].push(x + px, e + 3, x + px + b * 0.6, e + 0.6);
  }
  // Close to, an ear is a sliver and not a chip.
  const near = g.getTransform().a > 1.75;
  g.lineCap = near ? 'round' : 'butt';
  const was = g.globalAlpha;
  [[0.8, 0.85, state === 'gold' ? '#ecd294' : '#a5b374'], [0.5, 1, c[1]]].forEach(([a, w, col], i) => {
    g.globalAlpha = was * (a as number);
    g.lineWidth = (w as number) * (near ? 0.56 : 1);
    g.strokeStyle = col as string;
    g.beginPath();
    for (let k = 0, q = lines[i]; k < q.length; k += 4) { g.moveTo(q[k], q[k + 1]); g.lineTo(q[k + 2], q[k + 3]); }
    g.stroke();
  });
  g.restore();
}
const TUFTS: Float32Array[] = [];

function tufts(v: number): Float32Array {
  if (TUFTS[v]) return TUFTS[v];
  const r = stream(v * 53 + 9);
  const a = new Float32Array(3 * 460);
  for (let i = 0; i < a.length; i += 3) { a[i] = (r() - 0.5) * FW * 2; a[i + 1] = (r() - 0.5) * FH * 2; a[i + 2] = r(); }
  return (TUFTS[v] = a);
}

/**
 * The flag of a stopping place, its foot at (x, y). Cloth held along the pole: in a breeze a wave runs out from the
 * pole and grows toward the fly; in a lull it hangs. It is in the colour of the house whose path it is, or yellow and
 * taller when no more loads can be set down.
 */
export function drawFlag(g: Ctx, x: number, y: number, t: number, blow: number, full = false, season: Season = 1, cloth = '#3f74c4'): void {
  const id = Math.abs(Math.round(x * 3 + y * 5)) % 97;
  const tall = full ? 29 : 24;
  const long = full ? 14.5 : 12.5;
  const deep = full ? 8.4 : 7.4;
  const w = clamp(blow, 0.05, 1.3);
  g.save();
  g.translate(x, y);
  g.lineCap = 'round';
  g.fillStyle = 'rgba(12,12,8,.4)';
  g.beginPath(); g.ellipse(0.8, 0.3, 2.8, 1.2, 0, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(5,9,15,.3)'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(0.4, 0.2); g.lineTo(tall * SHADOW[0], tall * SHADOW[1]); g.stroke();
  // The pole gives a little.
  const bend = w * 0.7 + Math.sin(t * 2.3 + id) * w * 0.35;
  const pole = (z: number): P2 => { const k = z / tall; return [bend * k * k, -z]; };
  for (const [o, lw, c] of [[0.25, 1.7, '#3a2c1e'], [-0.2, 0.8, '#a58a66']] as [number, number, string][]) { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(o, 0.4); g.quadraticCurveTo(o, -tall * 0.55, pole(tall)[0] + o, -tall); g.stroke(); }
  g.fillStyle = season === 3 ? SNOW : '#8d7350';
  g.beginPath(); g.ellipse(pole(tall)[0], -tall - 0.4, 1.05, 0.75, 0, 0, TAU); g.fill();
  // How far it flies: with little wind it falls away from the pole.
  const fly = smooth((w - 0.02) / 0.62);
  const N = 9;
  const speed = 4.6 + w * 3.2;
  const top: P2[] = []; const low: P2[] = []; const face: number[] = [];
  let px = pole(tall - 0.8)[0] + 0.4; let py = -tall + 0.9;
  let hx = pole(tall - 0.8 - deep)[0] + 0.4;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const wave = u * 5.4 - t * speed + id;
    const amp = (0.12 + u * 0.55) * (0.45 + w * 0.55);
    const a = (1 - fly) * (1.18 - u * 0.1) + 0.1 + Math.sin(wave) * amp * (0.35 + fly * 0.65);
    top.push([px, py]);
    // The lower edge lags the upper, and gathers in when it hangs.
    const lag = Math.sin(wave - 0.7) * u * 0.9 * fly;
    const d = deep * (1 - u * 0.12) * (1 - (1 - fly) * 0.25 * u);
    low.push([hx + (px - hx) * (0.12 + 0.88 * u) + (i ? lag * 0.4 : 0) - (1 - fly) * u * 1.6, py + d + lag * 0.5]);
    face.push(Math.cos(wave) * (0.25 + u * 0.75));
    if (i === 0) hx = low[0][0];
    px += Math.cos(a) * (long / N) * (0.9 + fly * 0.1);
    py += Math.sin(a) * (long / N);
  }
  const base = full ? '#d9a436' : cloth;
  // A swallowtail, its two points a little worn.
  const quad = (a: P2, b: P2, c: P2, d: P2, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.lineTo(...d); g.closePath(); g.fill(); };
  for (let i = 0; i < N; i++) {
    const col = lit(base, 0.96 + face[i] * 0.3);
    const m0: P2 = [(top[i][0] + low[i][0]) / 2, (top[i][1] + low[i][1]) / 2];
    // A sliver over the next strip hides the seam.
    const q: P2 = [0.18, 0];
    const nx = (p: P2): P2 => [p[0] + q[0], p[1]];
    if (i < N - 2) quad(top[i], nx(top[i + 1]), nx(low[i + 1]), low[i], col);
    else {
      const k = (i - N + 3) / 2;
      const k0 = (i - N + 2) / 2;
      const gap = (e: number, s: number, p: P2, f: number): P2 => [p[0], (top[i + f][1] + low[i + f][1]) / 2 + s * e * deep * 0.36];
      quad(top[i], nx(top[i + 1]), nx(gap(k, -1, [(top[i + 1][0] + low[i + 1][0]) / 2, 0], 1)), gap(k0, -1, m0, 0), col);
      quad(gap(k0, 1, m0, 0), nx(gap(k, 1, [(top[i + 1][0] + low[i + 1][0]) / 2, 0], 1)), nx(low[i + 1]), low[i], lit(base, 0.88 + face[i] * 0.28));
    }
  }
  // A pale stripe through it, and the hem at the pole.
  g.strokeStyle = full ? 'rgba(250,232,180,.55)' : 'rgba(214,220,226,.5)'; g.lineWidth = deep * 0.13;
  g.beginPath();
  for (let i = 0; i <= N - 2; i++) { const a = top[i]; const b = low[i]; g[i ? 'lineTo' : 'moveTo'](a[0] + (b[0] - a[0]) * 0.5, a[1] + (b[1] - a[1]) * 0.5); }
  g.stroke();
  g.strokeStyle = lit(base, 0.55); g.lineWidth = 0.6;
  g.beginPath(); g.moveTo(...top[0]); g.lineTo(...low[0]); g.stroke();
  g.restore();
}
/** The lean of a kept tree at this moment, for `drawSwaying`: `sway` with the tree's own give. */
export const treeLean = (kind: TreeKind, t: number, x: number, y: number, id: number): number => sway(t, x, y, id, GIVE[kind]);

/** A sawn stump: pale rings, dark bark, moss on its cold side. `r` is its radius and `z` how high it stands. */
export function stump(g: Ctx, x: number, y: number, r: number, z: number, seed: number, old = false, season: number = 1): void {
  const rand = stream(seed);
  const b = g.createLinearGradient(x - r, 0, x + r, 0);
  b.addColorStop(0, '#7d6d57'); b.addColorStop(0.45, '#55483a'); b.addColorStop(1, '#241c16');
  g.fillStyle = b;
  g.beginPath();
  g.moveTo(x - r, y - z);
  g.quadraticCurveTo(x - r * 1.05, y - 0.6, x - r * 1.6, y + 0.5);
  g.quadraticCurveTo(x - r * 0.4, y + r * 0.35, x, y + r * 0.62);
  g.quadraticCurveTo(x + r * 0.6, y + r * 0.35, x + r * 1.55, y + 0.4);
  g.quadraticCurveTo(x + r * 1.05, y - 0.6, x + r, y - z);
  g.fill();
  g.fillStyle = season === 3 ? '#dfe7ec' : old ? '#8b8069' : '#c4a273';
  g.beginPath(); g.ellipse(x, y - z, r, r * 0.52, 0.04, 0, TAU); g.fill();
  if (season === 3) return;
  g.lineWidth = 0.3;
  for (const k of [0.72, 0.44, 0.2]) { g.strokeStyle = `rgba(84,56,30,${old ? 0.3 : 0.45})`; g.beginPath(); g.ellipse(x - r * 0.08, y - z, r * k, r * 0.5 * k, 0, 0, TAU); g.stroke(); }
  if (old) for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? '92,108,52' : '118,128,70'},.7)`; g.beginPath(); g.ellipse(x + (rand() - 0.3) * r * 1.6, y - rand() * z * 1.2, 0.8, 0.5, 0, 0, TAU); g.fill(); }
}
