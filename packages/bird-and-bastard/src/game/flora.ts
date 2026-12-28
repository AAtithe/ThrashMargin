/**
 * What grows in the dale: trees, scrub, ploughland and its corn, the outcrops of stone, and the flag on its pole.
 * Drawing only. Things that stand still are drawn on a Stage about (0, 0), with (0, 0) where they meet the ground,
 * and kept; what moves is drawn each frame from the kept picture. As with the buildings, the caller calls `flush`.
 *
 * A tree is grown, not stamped: a trunk, limbs to each mass of the crown, and twigs to each spray of leaves. Winter
 * shows the same limbs the leaves hung on, so a tree is the same tree all the year.
 */
import { K, SHADE, SHADE_ALPHA, SHADOW, SNOW, Stage, lit, mix, stream, type Ctx, type P2, type P3, type Season } from './kit';
import { sway, wind } from './fx';

const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
const smooth = (v: number): number => { const k = clamp(v); return k * k * (3 - 2 * k); };
const show = (p: P3): P2 => [p[0], p[1] - p[2] * K];
const lerp = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ------------------------------------------------------------------------------------------------------------ leaves

/** Five tones from deep shade to full sun, spread to sixteen. */
type Ramp = string[];
const ramp = (c: readonly string[]): Ramp => Array.from({ length: 16 }, (_, i) => { const v = (i / 15) * (c.length - 1); const k = Math.min(c.length - 2, Math.floor(v)); return mix(c[k], c[k + 1], v - k); });
const tone = (r: Ramp, v: number): string => r[Math.max(0, Math.min(15, Math.round(v * 15)))];
const blend = (a: Ramp, b: Ramp, t: number): Ramp => a.map((c, i) => mix(c, b[i], t));

/** A spray of leaves: where it is, how big, how much light it has, and its colours. */
interface Spray { p: P3; r: number; v: number; c: Ramp; far: number; up: number }
type Leaf = 'broad' | 'small' | 'needle' | 'holly';

/** The leaves of one spray. The side toward the sun is paler, and a few leaves at its edge stand clear of the rest. */
function spray(g: Ctx, s: Spray, leaf: Leaf, n: number, rand: () => number, size: number): void {
  const [x, y] = show(s.p);
  const { r, v } = s;
  // The dark behind the leaves, ragged so it never shows as a ball.
  g.fillStyle = tone(s.c, v - 0.34);
  g.beginPath();
  for (let i = 0; i < 4; i++) { const a = rand() * TAU; const d = rand() * r * 0.5; const q = r * (0.32 + rand() * 0.24); const px = x + Math.cos(a) * d; const py = y + 0.5 + Math.sin(a) * d * 0.8; g.moveTo(px + q, py); g.ellipse(px, py, q, q * 0.75, 0, 0, TAU); }
  g.fill();
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU;
    const d = Math.sqrt(rand()) * (1 + (rand() < 0.12 ? 0.25 : 0));
    const u = Math.cos(a) * d;
    const w = Math.sin(a) * d;
    // Later leaves lie on top and nearer the light.
    const l = v - u * 0.17 - w * 0.2 + (rand() - 0.5) * 0.3 + (i / n - 0.6) * 0.16;
    const px = x + u * r;
    const py = y + w * r * 0.82;
    if (leaf === 'needle') {
      g.strokeStyle = tone(s.c, l);
      g.lineWidth = 0.55 * size;
      const e = -1.57 + u * 1.5 + (rand() - 0.5) * 0.9;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + Math.cos(e) * 2.1 * size, py + Math.sin(e) * 1.7 * size);
      g.stroke();
      continue;
    }
    const q = (leaf === 'small' ? 0.62 : leaf === 'holly' ? 0.74 : 0.86) * size * (0.75 + rand() * 0.5);
    g.fillStyle = leaf === 'holly' && rand() < 0.07 && l > 0.45 ? '#aebcab' : tone(s.c, l);
    g.beginPath();
    g.ellipse(px, py, q * 1.25, q * 0.72, rand() * 3.14, 0, TAU);
    g.fill();
  }
}

/** Snow caught on a spray: on its top, and ragged below. */
function snowOn(g: Ctx, s: Spray, rand: () => number, k = 1): void {
  if (s.up < 0.12) return;
  const [x, y] = show(s.p);
  const n = Math.round(5 + s.up * 6 * k);
  for (let i = 0; i < n; i++) {
    const u = (rand() - 0.5) * 1.7;
    const h = (1 - u * u) * 0.6;
    g.fillStyle = mix('#8fa3b6', SNOW, clamp(0.35 + s.v * 0.7 - u * 0.2 + (rand() - 0.5) * 0.25));
    g.beginPath();
    g.ellipse(x + u * s.r * 0.95, y - h * s.r + rand() * s.r * 0.55 * k, 0.8 + rand() * 0.9, 0.5 + rand() * 0.4, (rand() - 0.5) * 0.7, 0, TAU);
    g.fill();
  }
}

/** The light on a thing that faces this way: sky over all, and the sun from the left. */
const daylight = (x: number, y: number, z: number): number => { const n = Math.hypot(x, y, z) || 1; return 0.3 + 0.12 * (z / n) + 0.5 * Math.max(-0.25, (-x * 0.7 + y * 0.12 + z * 0.62) / n); };

/** A bough from a to b, narrowing, bent a little; lit along its left. */
function bough(g: Ctx, a: P3, b: P3, r0: number, r1: number, bend: P3, bark: string, season: Season): void {
  const N = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 4));
  const at = (t: number): P2 => { const p = lerp(a, b, t); const k = Math.sin(t * Math.PI); return show([p[0] + bend[0] * k, p[1] + bend[1] * k, p[2] + bend[2] * k]); };
  let p = at(0);
  for (let i = 1; i <= N; i++) {
    const q = at(i / N);
    const w = r0 + (r1 - r0) * ((i - 0.5) / N);
    const steep = Math.abs(q[1] - p[1]) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1);
    g.lineWidth = w * 2;
    g.strokeStyle = lit(bark, 0.5);
    g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke();
    if (w > 0.3) {
      const o = w * 0.42;
      g.lineWidth = w * 1.05;
      g.strokeStyle = lit(bark, 0.98);
      g.beginPath(); g.moveTo(p[0] - o * steep, p[1] - o * (1 - steep)); g.lineTo(q[0] - o * steep, q[1] - o * (1 - steep)); g.stroke();
      if (season === 3 && steep < 0.86) { g.lineWidth = Math.min(1.5, w * 0.95); g.strokeStyle = mix('#b4c3d0', SNOW, 0.75); g.beginPath(); g.moveTo(p[0], p[1] - w * 0.72); g.lineTo(q[0], q[1] - w * 0.72); g.stroke(); }
    }
    p = q;
  }
}

/** Grass, or snow, gathered at the foot of a thing, so it grows out of the ground and does not sit on it. */
function rooted(st: Stage, x: number, y: number, w: number, rand: () => number): void {
  const g = st.g;
  st.patch(x + w * 0.12, y + 0.4, w * 1.1, w * 0.5, '14,16,8', 0.42);
  turf(g, x, y, w, st.season, rand);
}
/** The blades themselves, standing before the foot of it. */
function turf(g: Ctx, x: number, y: number, w: number, season: Season, rand: () => number): void {
  const c = season === 3 ? ['#c9d5dd', '#8b8a6c', '#dfe7ea'] : season === 2 ? ['#5b5a2c', '#77703c', '#3e411f'] : ['#3c4c20', '#56692f', '#2c3a19'];
  g.lineWidth = 0.5;
  for (let i = 0, n = Math.round(w * 2.2); i < n; i++) {
    const u = (rand() - 0.5) * 2;
    const px = x + u * w * 0.75;
    const py = y + Math.sqrt(1 - u * u) * w * 0.24 + rand() * 0.6;
    g.strokeStyle = c[Math.floor(rand() * 3)];
    g.beginPath(); g.moveTo(px, py); g.lineTo(px + (rand() - 0.4) * 1.6, py - 1.2 - rand() * 2); g.stroke();
  }
}

// ------------------------------------------------------------------------------------------------------------- trees

export type TreeKind = 'oak' | 'ash' | 'birch' | 'thorn' | 'pine' | 'holly';
export const TREES: readonly TreeKind[] = ['oak', 'ash', 'birch', 'thorn', 'pine', 'holly'];
/** How many of each kind before one repeats. */
export const TREE_VARIANTS = 8;
/** Room round the foot: half its width, above and below. The shadow reaches further than the tree. */
export const TREE_ROOM: readonly [number, number, number] = [82, 66, 34];
/** How freely each moves in the wind, for `sway`. */
export const GIVE: Readonly<Record<TreeKind, number>> = { oak: 0.85, ash: 1.15, birch: 1.6, thorn: 0.75, pine: 1, holly: 0.6 };

interface Habit {
  /** Height, how far up the crown begins, half its width, and the height of its widest part within it. */
  h: number; bole: number; w: number; belly: number;
  /** Masses in the crown, how large they are, and sprays on each. */
  lobes: number; lobe: number; sprays: number; r: number;
  leaf: Leaf; leaves: number; size: number; trunk: number; bark: string; twig: string; droop: number;
  /** Colours for spring, summer and autumn, and a second for autumn that some masses have turned to already. */
  c: readonly (readonly string[])[];
}
const HABIT: Record<TreeKind, Habit> = {
  oak: {
    h: 50, bole: 0.26, w: 20, belly: 0.5, lobes: 13, lobe: 7.6, sprays: 17, r: 3.1, leaf: 'broad', leaves: 15, size: 1, trunk: 2.5, bark: '#6b6450', twig: '#5a5041', droop: 0,
    c: [['#232d12', '#40501f', '#667634', '#8d994c', '#b5b76f'], ['#141d0d', '#273618', '#415428', '#64773a', '#929f5c'], ['#26190d', '#4a3218', '#775223', '#a07636', '#c4a05a'], ['#1f2411', '#3d441d', '#64692e', '#8b8740', '#b0a65c']],
  },
  ash: {
    h: 55, bole: 0.34, w: 16, belly: 0.58, lobes: 11, lobe: 6.4, sprays: 13, r: 3.3, leaf: 'broad', leaves: 12, size: 0.86, trunk: 1.9, bark: '#84836f', twig: '#746f5c', droop: 0.1,
    c: [['#2a331a', '#4b5a2b', '#728042', '#97a25b', '#bcc280'], ['#1b2716', '#324425', '#506539', '#75894f', '#a0ad72'], ['#38340f', '#605a20', '#8d8234', '#b3a44c', '#d0c375'], ['#27300f', '#465320', '#6b7834', '#929a4c', '#b6b96c']],
  },
  birch: {
    h: 53, bole: 0.24, w: 10.5, belly: 0.4, lobes: 14, lobe: 4.3, sprays: 12, r: 2.7, leaf: 'small', leaves: 15, size: 0.92, trunk: 1.35, bark: '#cfc9bb', twig: '#5d4c43', droop: 0.85,
    c: [['#303b18', '#556628', '#7f8f40', '#a6b15c', '#c9ce87'], ['#26301a', '#404f29', '#62743c', '#8a9a55', '#b3bb7a'], ['#4b3a0f', '#7d611c', '#ad892f', '#ccaa4c', '#e0c87c'], ['#384012', '#5e6622', '#8b8c37', '#b3ac50', '#d1c878']],
  },
  thorn: {
    h: 27, bole: 0.16, w: 13.5, belly: 0.48, lobes: 10, lobe: 5.2, sprays: 14, r: 2.5, leaf: 'small', leaves: 15, size: 0.9, trunk: 1.5, bark: '#6a6452', twig: '#584c43', droop: 0,
    c: [['#28331a', '#485829', '#6e7e42', '#97a262', '#c0c494'], ['#17210f', '#2b3a1b', '#47592c', '#6b7c42', '#98a469'], ['#2a1b10', '#4e331d', '#785029', '#9b713f', '#b99b66'], ['#262610', '#48471d', '#6f682d', '#948543', '#b7a565']],
  },
  pine: {
    h: 56, bole: 0.42, w: 14, belly: 0.5, lobes: 9, lobe: 5.6, sprays: 13, r: 3, leaf: 'needle', leaves: 26, size: 1, trunk: 1.9, bark: '#80604a', twig: '#5d4a3a', droop: 0,
    c: [['#101a12', '#1f3021', '#364c32', '#566b45', '#838f64']],
  },
  holly: {
    h: 33, bole: 0.05, w: 10.5, belly: 0.3, lobes: 13, lobe: 4.7, sprays: 13, r: 2.5, leaf: 'holly', leaves: 16, size: 0.92, trunk: 1.3, bark: '#77766a', twig: '#55544a', droop: 0,
    c: [['#0c150f', '#17271b', '#28402b', '#435f42', '#738866']],
  },
};
const RAMPS = new Map<string, Ramp>();
const rampOf = (kind: TreeKind, i: number): Ramp => { const k = `${kind}${i}`; let r = RAMPS.get(k); if (!r) RAMPS.set(k, (r = ramp(HABIT[kind].c[Math.min(i, HABIT[kind].c.length - 1)]))); return r; };

/** Silver birch: dark scars across white bark, and black at the foot. */
function birchBark(g: Ctx, top: P3, r: number, rand: () => number): void {
  g.lineCap = 'butt';
  for (let i = 0; i < 15; i++) {
    const t = rand() * rand() * 0.9;
    const p = show(lerp([0, 0, 0], top, t));
    g.strokeStyle = `rgba(38,32,30,${0.75 - t * 0.5})`;
    g.lineWidth = 0.35 + rand() * 0.5;
    g.beginPath(); g.moveTo(p[0] - r * (0.2 + rand() * 0.7), p[1]); g.lineTo(p[0] + r * (0.2 + rand() * 0.8), p[1] + 0.2); g.stroke();
  }
  g.lineCap = 'round';
}

/** What each of the eight has lived through. */
const LIVES: readonly { tall: number; wide: number; lean: number; dead?: true; ivy?: true; fork?: true; thin?: true }[] = [
  { tall: 1, wide: 1.02, lean: 0 }, { tall: 0.86, wide: 1.2, lean: -1 }, { tall: 1.06, wide: 0.8, lean: 0.6 }, { tall: 0.92, wide: 1.05, lean: -0.6, dead: true },
  { tall: 0.94, wide: 1, lean: 5 }, { tall: 1, wide: 0.92, lean: 0.4, ivy: true }, { tall: 0.95, wide: 1.12, lean: 1.4, fork: true }, { tall: 1.03, wide: 0.96, lean: -2, thin: true },
];

/** What lies and grows at the foot of a tree: a fallen stick, and by season bluebells, toadstools, windfall leaves. */
function floorOf(g: Ctx, kind: TreeKind, x0: number, y0: number, W: number, season: Season, rand: () => number): void {
  const at = (q: number): P2 => { const a = rand() * TAU; const d = Math.sqrt(rand()) * W * q; return [x0 + Math.cos(a) * d, y0 + 1.6 + Math.sin(a) * d * 0.45]; };
  if (kind !== 'thorn') for (let i = 0; i < 2; i++) {
    const [x, y] = at(0.8); const a = (rand() - 0.5) * 1.6; const l = 2.4 + rand() * 3.4;
    for (const [o, c] of [[0.5, 'rgba(14,12,8,.4)'], [0, season === 3 ? '#8d857a' : '#7d6c55']] as [number, string][]) { g.strokeStyle = c; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x + o, y + o); g.lineTo(x + Math.cos(a) * l + o, y + Math.sin(a) * l * 0.6 + o); g.moveTo(x + Math.cos(a) * l * 0.5 + o, y + Math.sin(a) * l * 0.3 + o); g.lineTo(x + Math.cos(a) * l * 0.7 + 1 + o, y - 1.1 + o); g.stroke(); }
  }
  if (season === 0 && (kind === 'oak' || kind === 'birch')) for (let i = 0; i < 34; i++) { const [x, y] = at(0.95); const h = 1.3 + rand() * 1.4; g.strokeStyle = '#4c6430'; g.lineWidth = 0.35; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 0.4, y - h); g.stroke(); g.fillStyle = rand() < 0.5 ? '#6a72b4' : '#565e9e'; g.beginPath(); g.ellipse(x + 0.6, y - h + 0.2, 0.42, 0.55, 0.3, 0, TAU); g.fill(); }
  if (season === 2) for (let i = 0; i < 5; i++) { const [x, y] = at(0.6); const c = kind === 'birch' ? '#b04228' : '#a9834f'; g.strokeStyle = '#d8ceb6'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 1.2); g.stroke(); g.fillStyle = c; g.beginPath(); g.ellipse(x, y - 1.5, 1, 0.62, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(244,234,214,.7)'; g.beginPath(); g.arc(x - 0.3, y - 1.7, 0.2, 0, TAU); g.fill(); }
  if (season === 3 || season === 0) for (let i = 0; i < 16; i++) { const [x, y] = at(1); g.fillStyle = `rgba(${rand() < 0.5 ? '120,84,50' : '92,66,42'},.6)`; g.beginPath(); g.ellipse(x, y, 0.7, 0.4, rand() * 3, 0, TAU); g.fill(); }
}

/**
 * A tree at (0, 0). `age` runs from 0, a sapling to the knee, to 1, full grown: a young one has fewer masses of
 * leaf, and never looks like a small copy of an old one.
 */
export function drawTree(st: Stage, kind: TreeKind, variant: number, age = 1, x0 = 0, y0 = 0): void {
  const o = HABIT[kind];
  const v = ((Math.round(variant) % TREE_VARIANTS) + TREE_VARIANTS) % TREE_VARIANTS;
  const rand = stream(TREES.indexOf(kind) * 977 + v * 131 + 17);
  const { season } = st;
  // Each has had its own life, and shows it: one spread in the open, one drawn up among others, one going back at the
  // top, one blown over a little, one in ivy, one forked from the ground, one thin of leaf.
  const life = LIVES[v];
  const ever = kind === 'pine' || kind === 'holly';
  const bare = season === 3 && !ever;
  const k = 0.16 + 0.84 * Math.pow(clamp(age), 0.8);
  // No two of an age stand the same height or spread the same.
  const H = o.h * (0.84 + rand() * 0.2) * k * life.tall;
  const W = o.w * (0.86 + rand() * 0.28) * (0.3 + 0.7 * k) * life.wide;
  const lean = ((rand() - 0.45) * (kind === 'thorn' ? 7 : 3.4) + life.lean * (kind === 'pine' ? 0.5 : 1)) * k;
  const n = Math.max(2, Math.round(o.lobes * (life.thin ? 0.8 : 1) * (0.86 + rand() * 0.24) * (0.12 + 0.88 * k * k)));
  const lobeR = o.lobe * (0.5 + 0.5 * k);
  const foot: P3 = [x0, y0, 0];
  const bole = H * (o.bole + (rand() - 0.5) * 0.08) * (kind === 'pine' && v % 2 ? 0.3 : 1);
  const young = kind === 'pine' && (v % 2 === 1 || age < 0.6);
  const limbs: { a: P3; b: P3; r0: number; r1: number; bend: P3; c: string }[] = [];
  const twigs: { a: P3; b: P3; m: P3 }[] = [];
  const sprays: Spray[] = [];
  const R = o.trunk * (0.4 + 0.6 * k) * (0.88 + rand() * 0.3);
  const top: P3 = [x0 + lean, y0, H * (young || kind === 'birch' || kind === 'holly' ? 0.95 : 0.72)];
  const axis = (t: number): P3 => lerp(foot, top, clamp(t));
  const jitter = (q: number): number => (rand() - 0.5) * q;
  /** A second stem from the same root, and how far off it goes. */
  const forked = life.fork && !young && kind !== 'holly' && age > 0.5;
  const second = -W * 0.42;
  const add = (p: P3, r: number, nx: number, ny: number, nz: number, c: Ramp, shade: number): void => {
    if (p[2] < 1.2) return;
    sprays.push({ p, r, v: clamp(daylight(nx, ny, nz) * shade + jitter(0.1), 0.05, 1), c, far: p[1] + p[2] * 0.55, up: nz / (Math.hypot(nx, ny, nz) || 1) });
  };
  const turned = (i: number): Ramp => {
    if (ever) return rampOf(kind, 0);
    if (season === 2) return blend(rampOf(kind, 3), rampOf(kind, 2), clamp(0.15 + rand() * 1.1 + (i % 3) * 0.1));
    return blend(rampOf(kind, season === 0 ? 0 : 1), rampOf(kind, season === 0 ? 1 : 0), rand() * 0.22);
  };

  if (young) {
    // A young pine: whorls of boughs, each a year's growth, shorter toward the top.
    const tiers = Math.max(3, Math.round(9 * k));
    for (let j = 0; j < tiers; j++) {
      const t = Math.pow(j / tiers, 0.92);
      const z = bole * 0.8 + (H - bole * 0.8) * t;
      const long = W * 1.02 * Math.pow(1 - t, 0.82) * (0.82 + rand() * 0.3) + 1.2;
      const count = Math.max(4, Math.round(9 - t * 4));
      const turn = rand() * TAU;
      for (let i = 0; i < count; i++) {
        const a = turn + (i / count) * TAU + jitter(0.5);
        const l = long * (0.72 + rand() * 0.42);
        if (rand() < 0.07) continue;
        const from = axis(z / H / 0.95);
        const tip: P3 = [from[0] + Math.cos(a) * l, from[1] + Math.sin(a) * l * 0.8, z - l * 0.1 + 1];
        limbs.push({ a: from, b: tip, r0: 0.45, r1: 0.2, bend: [0, 0, -l * 0.08], c: o.twig });
        for (let q = l > 7 ? 0.32 : 0.55; q <= 1.02; q += 2.5 / l) {
          const p = lerp(from, tip, q);
          add([p[0] + jitter(1.6), p[1] + jitter(1.6), p[2] + jitter(1)], (1.5 + (1 - q) * 1.1) * (0.7 + k * 0.3), Math.cos(a) * q, Math.sin(a) * q, 0.62 + (q - 0.5) * 0.3, rampOf(kind, 0), 0.62 + q * 0.42);
        }
      }
    }
    for (let i = 0; i < 4; i++) add([top[0] + jitter(0.8), top[1], top[2] - i * 1.5], 1.2, -0.2, 0, 1, rampOf(kind, 0), 1);
  } else {
    const half = (H - bole) / 2;
    const mid = bole + half * 2 * o.belly;
    const spin = rand() * TAU;
    for (let i = 0; i < n; i++) {
      // Masses set round the crown by the golden angle, thrown off it a little; the topmost near the middle.
      const f = (i + 0.5) / n;
      const u = 1 - 2 * f;
      const ring = Math.sqrt(Math.max(0, 1 - u * u)) * (0.72 + rand() * 0.42);
      const a = spin + i * 2.39996 + jitter(0.7);
      const zc = u > 0 ? mid + (H - lobeR * 0.7 - mid) * u : mid + (mid - bole) * u * 0.85;
      const taper = kind === 'birch' || kind === 'holly' ? 1 - clamp((zc - mid) / (H - mid)) * 0.55 : 1;
      const reach = Math.max(0, W - lobeR * 0.55) * ring * taper;
      const t0 = clamp((zc / H) * 0.72 - 0.06 + rand() * 0.06, bole / H * 0.75, 0.93);
      const from = axis(t0);
      const c: P3 = [x0 + lean * (zc / H) + Math.cos(a) * reach, y0 + Math.sin(a) * reach * 0.86, zc + jitter(2.4 * k)];
      if (kind === 'pine') c[2] = Math.max(c[2], bole);
      const r = lobeR * (0.76 + rand() * 0.5);
      if (forked && i % 2) { const s = clamp(t0 / 0.93); from[0] = x0 + second * s + lean * s * 0.4; from[1] = y0 + 0.4; }
      limbs.push({ a: from, b: c, r0: R * (0.5 - t0 * 0.2), r1: 0.42, bend: [jitter(2.5 * k), 0, kind === 'birch' ? 2.2 * k : -1.4 * k + jitter(2 * k)], c: kind === 'birch' && t0 > 0.45 ? '#6f6052' : kind === 'pine' ? '#8a6246' : o.bark });
      const own = turned(i);
      const drop = (season === 2 ? 0.66 : season === 0 ? 0.76 : 0.94) * (life.thin ? 0.8 : 1);
      const count = Math.round(o.sprays * (0.55 + 0.45 * k) * (r / lobeR));
      const flat = kind === 'pine' ? 0.5 : 0.82;
      for (let j = 0; j < count; j++) {
        // Leaves hang on the outside of each mass, thinner beneath.
        const q = 1 - 1.62 * ((j + rand() * 0.8) / count);
        const b = rand() * TAU;
        const s = Math.sqrt(Math.max(0, 1 - q * q));
        const e = 0.78 + rand() * 0.36;
        const d: P3 = [Math.cos(b) * s, Math.sin(b) * s * 0.9, q];
        const p: P3 = [c[0] + d[0] * r * e, c[1] + d[1] * r * e, c[2] + d[2] * r * e * flat];
        if (o.droop) p[2] -= rand() * o.droop * 3.4 * k * (1 - q * 0.6);
        // A twig leaves its limb part of the way along and sweeps up and out from it, as growth does; it never bursts
        // from one point.
        const along = 0.42 + rand() * 0.62;
        const root = lerp(from, c, along);
        const dir: P3 = [c[0] - from[0], c[1] - from[1], c[2] - from[2]];
        const m = lerp(root, p, 0.5);
        twigs.push({ a: root, b: p, m: [m[0] + dir[0] * 0.13, m[1] + dir[1] * 0.13, m[2] + dir[2] * 0.13 + (o.droop > 0.5 ? 2.4 : 0.6)] });
        if (bare || rand() > drop) continue;
        // Its light is part its own mass's and part the whole crown's; the low and the inmost are in shade.
        const wx = (p[0] - x0) / (W || 1);
        const wz = (p[2] - mid) / (half || 1);
        const deep = 0.66 + 0.4 * clamp((p[2] - bole) / (H - bole)) + 0.06 * Math.hypot(wx, wz);
        add(p, o.r * (0.62 + 0.38 * k) * (0.72 + rand() * 0.5), d[0] * 0.62 + wx * 0.5, d[1] * 0.6, d[2] * 0.75 + wz * 0.34, own, deep);
      }
    }
  }

  // Wood that has died back stands out of the crown, silver and bare; a storm leaves stubs lower down.
  const dead: typeof limbs = [];
  const grown = !young && age > 0.7;
  if (grown && life.dead && kind !== 'holly') for (let i = 0; i < 3; i++) {
    // One great antler and two less, never a pair.
    const a = axis([0.8, 0.62, 0.9][i] + jitter(0.08));
    const q = [0.22, -0.72, 0.5][i] * (rand() < 0.8 ? 1 : -1) * (0.7 + rand() * 0.5);
    const b: P3 = [a[0] + q * W * 0.75, a[1] + jitter(4), H * ([1.08, 0.86, 0.97][i] + jitter(0.06))];
    dead.push({ a, b, r0: 0.75, r1: 0.2, bend: [q * 2.4, 0, -1.2], c: '#9d9686' });
    for (let j = 0; j < 3; j++) { const f = lerp(a, b, 0.45 + j * 0.2); dead.push({ a: f, b: [f[0] + jitter(7) + q * 2, f[1], f[2] + 2 + rand() * 4], r0: 0.34, r1: 0.12, bend: [0, 0, 0.5], c: '#a8a292' }); }
  }
  if (grown && kind !== 'holly' && kind !== 'thorn') for (let i = 0; i < 1 + (v % 3 === 1 ? 1 : 0); i++) {
    const a = axis(bole / H * (0.7 + rand() * 0.5)); const q = rand() < 0.5 ? -1 : 1; const l = R + 1.2 + rand() * 3;
    dead.push({ a, b: [a[0] + q * l * 0.8, a[1] + 1, a[2] + 2 + rand() * 3], r0: 0.6, r1: 0.34, bend: [q * 0.5, 0, -0.6], c: mix(o.bark, '#b0a890', 0.35) });
  }

  // Shadow: the crown's own shape on the grass, with the gaps left in it.
  const sh = st.shade;
  const drop = (p: P3): P2 => [p[0] + p[2] * SHADOW[0], p[1] + p[2] * SHADOW[1]];
  sh.beginPath();
  const fray = stream(v + 71);
  for (const s of sprays) for (let i = 0; i < 3; i++) { const q = drop(s.p); const e = fray() * TAU; const d = i ? s.r * 0.75 : 0; const r = s.r * (i ? 0.48 : 0.86); q[0] += Math.cos(e) * d; q[1] += Math.sin(e) * d * 0.7; sh.moveTo(q[0] + r, q[1]); sh.ellipse(q[0], q[1], r, r * 0.68, 0.32, 0, TAU); }
  sh.fill();
  sh.strokeStyle = sh.fillStyle;
  sh.lineCap = 'round';
  const thrown = (a: P3, b: P3, w: number): void => { sh.lineWidth = w; sh.beginPath(); sh.moveTo(...drop(a)); sh.lineTo(...drop(b)); sh.stroke(); };
  thrown(foot, axis(0.5), R * 1.9);
  thrown(axis(0.5), top, R * 1.1);
  if (forked) thrown(foot, [x0 + second, y0, H * 0.66], R * 1.3);
  for (const l of [...limbs, ...dead]) thrown(l.a, l.b, Math.max(0.6, l.r0 * 1.3));
  if (bare) for (const w of twigs) { thrown(w.a, w.m, 0.35); thrown(w.m, w.b, 0.3); }

  st.at(y0, () => {
    const g = st.g;
    rooted(st, x0, y0, R * 2.6 + 1.5, rand);
    const litter = season === 2 ? rampOf(kind, 2) : null;
    if (litter && !ever) for (let i = 0, m = 46 * k; i < m; i++) {
      // What has come down already lies round it, most of it downwind.
      const a = rand() * TAU; const d = Math.sqrt(rand()) * W * 1.05;
      g.fillStyle = tone(litter, 0.4 + rand() * 0.5);
      g.globalAlpha = 0.75;
      g.beginPath(); g.ellipse(x0 + 3 + Math.cos(a) * d, y0 + 1 + Math.sin(a) * d * 0.5, 0.75, 0.42, rand() * 3, 0, TAU); g.fill();
      g.globalAlpha = 1;
    }
    if (grown && !ever) floorOf(g, kind, x0, y0, W, season, rand);
    const back = limbs.filter(l => l.b[1] < y0 - 0.5);
    const front = limbs.filter(l => l.b[1] >= y0 - 0.5);
    const order = sprays.sort((p, q) => p.far - q.far);
    const half = order.findIndex(s => s.far > y0 + (bole + H) * 0.24);
    const cut = half < 0 ? order.length : half;
    const paint = (list: Spray[]) => { for (const s of list) { spray(g, s, o.leaf, Math.round(o.leaves * (s.r / o.r) * (young ? 1.15 : 1) * (season === 2 && !ever ? 0.8 : 1)), rand, o.size); if (season === 3 && ever) snowOn(g, s, rand, kind === 'pine' ? 1.15 : 0.9); } };
    const stroke = (list: typeof limbs) => list.forEach(l => bough(g, l.a, l.b, l.r0, l.r1, l.bend, l.c, season));
    const fine = (list: typeof twigs) => {
      // Winter: each spray is a fan of fine twigs, finer than a pixel, so the crown reads as a haze with limbs in it.
      for (const w of list) {
        const a = show(w.a); const b = show(w.b); const m = show(w.m);
        const dx = b[0] - a[0]; const dy = b[1] - a[1];
        const len = Math.hypot(dx, dy) || 1;
        const pale = dx < 0 || dy < -len * 0.5;
        g.strokeStyle = lit(o.twig, pale ? 1.02 : 0.7);
        g.lineWidth = 0.5;
        g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...m, ...b); g.stroke();
        g.lineWidth = 0.22;
        g.strokeStyle = lit(mix(o.twig, '#8d857a', 0.35), pale ? 1.1 : 0.78);
        g.beginPath();
        // Side shoots fork forward off it, alternately, with their own forks.
        const e0 = Math.atan2(b[1] - m[1], b[0] - m[0]);
        for (let i = 0; i < 7; i++) {
          const t = 0.3 + (i / 7) * 0.7;
          const px = a[0] * (1 - t) * (1 - t) + 2 * m[0] * t * (1 - t) + b[0] * t * t;
          const py = a[1] * (1 - t) * (1 - t) + 2 * m[1] * t * (1 - t) + b[1] * t * t;
          const e = e0 + (i % 2 ? 1 : -1) * (0.35 + rand() * 0.5);
          const q = 1.6 + rand() * 2.6;
          const ex = px + Math.cos(e) * q; const ey = py + Math.sin(e) * q + (o.droop > 0.5 ? q * 0.7 : -0.3);
          g.moveTo(px, py); g.lineTo(ex, ey);
          g.moveTo(px + (ex - px) * 0.5, py + (ey - py) * 0.5); g.lineTo(ex + (rand() - 0.5) * 2, ey - rand() * 1.4);
        }
        g.stroke();
        if (rand() < 0.5 && Math.abs(dx) > Math.abs(dy) * 0.5) { g.strokeStyle = 'rgba(226,234,240,.8)'; g.lineWidth = 0.42; g.beginPath(); g.moveTo(m[0], m[1] - 0.1); g.lineTo(b[0], b[1] - 0.4); g.stroke(); }
      }
    };
    const thin = !bare && kind !== 'holly' && !young;
    const trunk = () => {
    // The foot flares where the roots go in.
    for (const [a, q] of [[-1, 0.8], [1, 0.7], [0.25, 0.9]]) bough(g, [x0 + a * R * 0.3, y0, R * 1.9], [x0 + a * R * 1.45, y0 + 0.5, 0], R * 0.55 * q, 0.25, [-a * R * 0.3, 0, -R * 0.3], mix(o.bark, '#4a4a34', 0.45), 1);
    const upper = kind === 'pine' ? '#94694a' : o.bark;
    bough(g, foot, axis(0.5), R, R * 0.68, [lean * -0.12, 0, 0], kind === 'pine' ? '#6e5a49' : o.bark, 1);
    bough(g, axis(0.48), top, R * 0.68, 0.45, [lean * 0.1, 0, 0], upper, 1);
    if (forked) { bough(g, [x0 - R * 0.5, y0 + 0.3, 0], [x0 + second * 0.55, y0 + 0.4, H * 0.36], R * 0.72, R * 0.5, [second * -0.12, 0, 0], o.bark, 1); bough(g, [x0 + second * 0.53, y0 + 0.4, H * 0.34], [x0 + second, y0 + 0.4, H * 0.68], R * 0.5, 0.4, [second * 0.06, 0, 0], upper, 1); }
    };
    if (young) trunk();
    stroke(back);
    if (bare) fine(twigs.filter(w => w.b[1] < y0));
    paint(order.slice(0, cut));
    if (!young) trunk();
    if (kind === 'birch') birchBark(g, top, R, rand);
    else { g.strokeStyle = 'rgba(22,15,10,.35)'; g.lineWidth = 0.35; for (let i = 0; i < R * 11; i++) { const t = rand() * 0.5; const p = show(axis(t)); const s = jitter(R * 1.4); g.beginPath(); g.moveTo(p[0] + s, p[1]); g.lineTo(p[0] + s * 0.95 + jitter(0.5), p[1] - 2 - rand() * 2.5); g.stroke(); } if (kind !== 'pine' && R > 1.4) { g.fillStyle = 'rgba(96,108,58,.4)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(x0 + R * (0.1 - rand() * 0.9), y0 - rand() * H * 0.14, 0.7, 0.9, 0, 0, TAU); g.fill(); } } }
    turf(g, x0, y0 + 0.5, R * 1.8 + 1.2, season, rand);
    if (!young) stroke(front);
    if (bare) fine(twigs.filter(w => w.b[1] >= y0));
    paint(order.slice(cut));
    if (thin) { g.globalAlpha = season === 1 ? (life.thin || life.dead ? 0.6 : 0.36) : 0.6; for (const l of front) if (l.a[2] < H * 0.5) bough(g, l.a, lerp(l.a, l.b, 0.6), l.r0 * 0.8, 0.35, l.bend, l.c, season); g.globalAlpha = 1; }
    dead.forEach(l => bough(g, l.a, l.b, l.r0, l.r1, l.bend, l.c, season));
    if (life.ivy && grown && (kind === 'oak' || kind === 'ash' || kind === 'thorn')) {
      // Ivy keeps its leaves all winter, thick on the bole and out along the first boughs.
      for (let i = 0; i < 190; i++) {
        const t = Math.pow(rand(), 1.35) * 0.62; const p = show(axis(t)); const q = (R * (1 - t * 0.4) + 1.1) * (1 + 0.4 * Math.sin(t * 19)); const u = (rand() + rand() - 1) * q;
        g.fillStyle = lit(['#26371f', '#34492a', '#48603a'][Math.floor(rand() * 3)], 1.12 - (u / q) * 0.3 - rand() * 0.15); g.beginPath(); g.ellipse(p[0] + u, p[1] + jitter(1.4), 0.72, 0.52, rand() * 3, 0, TAU); g.fill();
      }
      if (season === 3) { g.fillStyle = 'rgba(228,236,241,.75)'; for (let i = 0; i < 9; i++) { const p = show(axis(rand() * 0.5)); g.beginPath(); g.ellipse(p[0] - R * 0.6 + jitter(1.6), p[1], 0.8, 0.45, 0, 0, TAU); g.fill(); } }
    }
    if (grown && !ever && season !== 1 && season !== 2 && v % 3 === 1 && (kind === 'ash' || kind === 'oak' || kind === 'birch')) {
      // Rooks, or a crow by itself: last year's nests, high in the forks.
      for (let i = 0; i < (kind === 'ash' ? 3 : 1); i++) {
        const l = limbs[(i * 4 + 1) % limbs.length]; const p = show(lerp(l.a, l.b, 0.82));
        for (let j = 0; j < 34; j++) { const a = rand() * TAU; const d = Math.sqrt(rand()); const px = p[0] + Math.cos(a) * d * 1.35; const py = p[1] + Math.sin(a) * d * 1.45; g.strokeStyle = lit('#5e4d3c', 0.72 + rand() * 0.5 - Math.sin(a) * d * 0.25); g.lineWidth = 0.32; g.beginPath(); g.moveTo(px - 0.8, py + jitter(1.3)); g.lineTo(px + 0.8, py + jitter(1.3)); g.stroke(); }
        if (season === 3) { g.fillStyle = SNOW; g.beginPath(); g.ellipse(p[0] - 0.2, p[1] - 1.35, 1, 0.36, 0, 0, TAU); g.fill(); }
      }
    }
    // Catkins on the birch, and bunches of keys on the ash.
    if ((kind === 'birch' && season === 0) || (kind === 'ash' && season === 2)) for (const s of order) if (rand() < 0.4) { const [px, py] = show(s.p); const a = px + jitter(s.r * 1.8); const b = py + jitter(s.r * 1.2); g.strokeStyle = kind === 'birch' ? '#b59c4c' : '#7a5a33'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(a, b); g.lineTo(a + 0.2, b + 1.5); if (kind === 'ash') { g.moveTo(a + 0.6, b); g.lineTo(a + 0.8, b + 1.3); } g.stroke(); }
    const spot = (count: number, c: readonly string[], r: number) => { for (let i = 0; i < count && order.length; i++) { const s = order[Math.floor(rand() * order.length)]; const [px, py] = show(s.p); g.fillStyle = c[Math.floor(rand() * c.length)]; g.beginPath(); g.arc(px + jitter(s.r * 1.8), py + jitter(s.r * 1.6), r * (0.7 + rand() * 0.6), 0, TAU); g.fill(); } };
    if (kind === 'thorn' && season === 0) for (const s of order.filter(q => q.v > 0.34)) { const [px, py] = show(s.p); for (let i = 0; i < 5; i++) if (rand() < 0.34 + s.v * 0.4) { g.fillStyle = mix('#a3a68c', '#ece9db', clamp(s.v * 0.9 + rand() * 0.4)); g.beginPath(); g.ellipse(px + jitter(s.r * 1.7), py - 0.4 + jitter(s.r * 1.3), 0.62, 0.42, 0, 0, TAU); g.fill(); } };
    if (kind === 'thorn' && season === 2) spot(Math.round(70 * k * k), ['#8f2f22', '#a93f2a', '#6d2219'], 0.5);
    if (kind === 'holly' && season >= 2 && v % 2 === 0) spot(Math.round(48 * k * k), ['#a02a1f', '#b9382a', '#7f1f18'], 0.55);
    if (season === 3) { g.fillStyle = 'rgba(228,235,240,.8)'; g.beginPath(); g.ellipse(x0 - R * 0.6, y0 + 0.5, R * 1.7, R * 0.5, 0, 0, TAU); g.fill(); }
  });
}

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

// ------------------------------------------------------------------------------------------------------------- scrub

export type ScrubKind = 'bush' | 'bracken' | 'gorse' | 'bramble' | 'hedge' | 'stump' | 'log' | 'reeds' | 'heather' | 'tussock' | 'stones' | 'flowers';
export const SCRUB: readonly ScrubKind[] = ['bush', 'bracken', 'gorse', 'bramble', 'hedge', 'stump', 'log', 'reeds', 'heather', 'tussock', 'stones', 'flowers'];
export const SCRUB_VARIANTS = 6;
/** Room round the middle: half its width, above and below. */
export const SCRUB_ROOM: readonly [number, number, number] = [40, 22, 15];

const SCRUB_C = {
  bush: [['#222c15', '#3c4c23', '#5e7038', '#849350', '#abb57a'], ['#182110', '#2c3a1c', '#475a2d', '#6b7c43', '#959f66'], ['#2b2010', '#4e3d1c', '#77622c', '#9d8743', '#bfac6a']],
  gorse: [['#141d12', '#25341d', '#3c4f2c', '#5b6c3f', '#808c5a']],
  bramble: [['#1f2814', '#374624', '#556639', '#788654', '#a0a87c'], ['#1f2a16', '#394927', '#596b3a', '#7c8d52', '#a6af78'], ['#24160f', '#46291a', '#6d4327', '#8f6a3d', '#ae9462']],
} as const;
const SCRUB_R: Record<string, Ramp[]> = {};
function scrubRamp(k: keyof typeof SCRUB_C, season: Season): Ramp {
  const all = (SCRUB_R[k] ??= SCRUB_C[k].map(c => ramp(c)));
  return all[Math.min(all.length - 1, season)];
}

/** A low mound of leaf, its shadow with it. */
function mound(st: Stage, x: number, y: number, w: number, h: number, c: Ramp, leaf: Leaf, rand: () => number, thin = 1): Spray[] {
  const out: Spray[] = [];
  const n = Math.round(((w * h) / 5.2 + 5) * thin);
  for (let i = 0; i < n; i++) {
    const a = rand() * TAU;
    const q = rand();
    const s = Math.sqrt(1 - q * q);
    const lump = 0.8 + 0.24 * Math.sin(a * 3 + w) + rand() * 0.16;
    const p: P3 = [x + Math.cos(a) * s * w * lump, y + Math.sin(a) * s * w * 0.55 * lump, 1 + q * h * lump];
    out.push({ p, r: 1.7 + rand() * 1.1, v: clamp(daylight(Math.cos(a) * s, Math.sin(a) * s, q + 0.15) * (0.72 + q * 0.34) + (rand() - 0.5) * 0.12), c, far: p[1] + p[2] * 0.5, up: q });
  }
  const sh = st.shade;
  sh.beginPath();
  for (const s of out) { const px = s.p[0] + s.p[2] * SHADOW[0]; const py = s.p[1] + s.p[2] * SHADOW[1]; sh.moveTo(px + s.r, py); sh.ellipse(px, py, s.r * 1.1, s.r * 0.75, 0, 0, TAU); }
  sh.fill();
  st.at(y, () => {
    st.patch(x + 1, y + 0.5, w * 1.05, w * 0.55, '12,15,8', 0.42);
    for (const s of out.sort((p, q) => p.far - q.far)) spray(st.g, s, leaf, 10, rand, 0.86);
    if (st.season === 3) for (const s of out) snowOn(st.g, s, rand, 0.8);
  });
  return out;
}

/** Bare stems of a bush in winter. */
function stems(st: Stage, x: number, y: number, w: number, h: number, c: string, rand: () => number): void {
  const sh = st.shade;
  sh.strokeStyle = sh.fillStyle;
  sh.lineWidth = 0.6;
  st.at(y, () => {
    const g = st.g;
    st.patch(x + 1, y + 0.5, w, w * 0.5, '40,46,54', 0.32);
    for (let i = 0; i < w * 5; i++) {
      const a = (rand() - 0.5) * 2;
      const len = h * (0.55 + rand() * 0.6);
      const px = x + a * w * 0.35; const py = y + (rand() - 0.5) * w * 0.4;
      g.strokeStyle = lit(c, a < 0.1 ? 0.9 + rand() * 0.25 : 0.55 + rand() * 0.2);
      g.lineWidth = 0.35 + rand() * 0.4;
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + a * w * 0.25, py - len * 0.7, px + a * w * 0.75 + (rand() - 0.5) * 2, py - len); g.stroke();
      if (rand() < 0.35) { g.fillStyle = 'rgba(228,236,241,.85)'; g.beginPath(); g.ellipse(px + a * w * 0.5, py - len * 0.82, 1.1, 0.5, a, 0, TAU); g.fill(); }
    }
  });
  sh.beginPath();
  for (let i = 0; i < w * 2; i++) { const u = (rand() - 0.5) * w; sh.moveTo(x + u, y); sh.lineTo(x + u * 1.6 + h * 0.8, y + h * 0.3 + (rand() - 0.5) * 2); }
  sh.stroke();
}

/** A sawn stump: pale rings, dark bark, moss on its cold side. `r` is its radius and `z` how high it stands. */
function stump(g: Ctx, x: number, y: number, r: number, z: number, seed: number, old = false, season: number = 1): void {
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

/** One frond of bracken: a spine that arches over, and leaflets shorter toward the tip. */
function frond(g: Ctx, x: number, y: number, a: number, len: number, c: Ramp, v: number): void {
  const sx = Math.cos(a) * len; const sy = Math.sin(a) * len * 0.42;
  for (let i = 1; i <= 8; i++) {
    const t = i / 8;
    const h = Math.sin(t * 2.5) * len * 0.62;
    const px = x + sx * t; const py = y + sy * t - h;
    const w = (1 - t * 0.82) * len * 0.24;
    g.strokeStyle = tone(c, v + (t - 0.5) * 0.2);
    g.lineWidth = 0.75;
    g.beginPath(); g.moveTo(px - w * 0.7, py + 0.5); g.lineTo(px, py - 0.25); g.lineTo(px + w * 0.7, py + 0.6); g.stroke();
  }
}

/** Low growth and old wood, for looks alone. The caller flushes. */
export function drawScrub(st: Stage, kind: ScrubKind, variant: number, season: Season = st.season): void {
  const v = ((variant % SCRUB_VARIANTS) + SCRUB_VARIANTS) % SCRUB_VARIANTS;
  const rand = stream(SCRUB.indexOf(kind) * 613 + v * 89 + 5);
  const { g } = st;
  const winter = season === 3;
  const n = 1 + (v % 3);
  switch (kind) {
    case 'bush': case 'bramble': case 'gorse': {
      const at: P2[] = [[0, 0], [-10, 3.5], [9, -3]];
      for (let i = 0; i < n; i++) {
        const [x, y] = at[i];
        const w = (kind === 'bramble' ? 7.6 : 5.6) * (0.75 + rand() * 0.4) * (i ? 0.72 : 1);
        const h = (kind === 'bush' ? 8.5 : kind === 'gorse' ? 6.8 : 4.8) * (0.75 + rand() * 0.4) * (i ? 0.75 : 1);
        if (winter && kind === 'bush') { stems(st, x, y, w, h, '#6b5a48', rand); continue; }
        const s = mound(st, x, y, w, h, scrubRamp(kind, winter ? 2 : season), kind === 'gorse' ? 'needle' : 'small', rand, season === 2 ? 0.8 : winter ? 0.6 : 1);
        const dots = kind === 'gorse' ? (season === 0 ? 46 : season === 1 ? 12 : 5) : kind === 'bramble' && season === 2 ? 12 : kind === 'bramble' && season === 1 ? 9 : 0;
        const c = kind === 'gorse' ? ['#c9a22e', '#dcbb48', '#a88322'] : season === 2 ? ['#241524', '#5c2030', '#1b1220'] : ['#dcd5d0', '#cfc0c4'];
        if (dots) st.at(y + 0.1, () => { for (let j = 0; j < dots; j++) { const q = s[Math.floor(rand() * s.length)]; const p = show(q.p); g.fillStyle = c[Math.floor(rand() * c.length)]; g.beginPath(); g.arc(p[0] + (rand() - 0.5) * q.r * 2, p[1] + (rand() - 0.5) * q.r * 1.6, 0.55, 0, TAU); g.fill(); } });
      }
      if (kind === 'bramble') st.at(4, () => { g.lineWidth = 0.4; for (let i = 0; i < 7; i++) { const a = rand() * TAU; const x = Math.cos(a) * 6; const y = Math.sin(a) * 3; g.strokeStyle = 'rgba(94,70,52,.8)'; g.beginPath(); g.moveTo(x * 0.6, y * 0.6 - 3.5); g.quadraticCurveTo(x * 1.2, y - 5.5, x * 1.8, y * 1.6); g.stroke(); } });
      return;
    }
    case 'hedge': {
      // A laid hedge, a little over a cart's length, gappy at the foot.
      for (let i = 0; i < 9; i++) {
        const x = -25 + i * 6.2 + rand() * 2; const y = Math.sin(i * 0.7 + v) * 2;
        const h = 6 + rand() * 2.8;
        // A gap where the beasts have pushed through, and the laid stems showing in it.
        if (i === 2 + v) { st.at(y + 0.5, () => { for (let q = 0; q < 6; q++) st.line([x - 4 + q * 1.1, y], [x - 1.5 + q * 1.1 + rand() * 3, y - 2.4 - rand() * 2.6], lit('#6b5a45', 0.8 + rand() * 0.4), 0.6); turf(g, x, y + 0.8, 4, season, rand); }); continue; }
        if (season !== 3 && i % 2) st.at(y + 0.2, () => { const c = season === 2 ? ['#a23a28', '#7a2a1e'] : season === 0 ? ['#e6e2d2', '#d4cfba'] : ['#d3a0a6', '#e3cfcb']; for (let q = 0; q < 9; q++) st.disc(x + (rand() - 0.5) * 8, y - 2 - rand() * h * 0.8, 0.48, c[q % 2]); });
        if (winter) stems(st, x, y, 4.6, h, '#5e5044', rand); else mound(st, x, y, 4.4, h, scrubRamp('bush', season), 'small', rand, 1.15);
      }
      return;
    }
    case 'bracken': {
      const C = ramp(winter ? ['#33241a', '#5a412c', '#7d5f42', '#9c805e', '#c3b29a'] : season === 2 ? ['#2e1c0d', '#5a3a1b', '#8a5c2a', '#ab7f41', '#c8a468'] : season === 0 ? ['#26331a', '#455829', '#6d8139', '#98a854', '#bac57c'] : ['#1b2812', '#33451f', '#51672f', '#768a47', '#a0ae6c']);
      for (let i = 0; i < 3 + n; i++) {
        const x = (rand() - 0.5) * 30; const y = (rand() - 0.5) * 12; const l = (winter ? 3.8 : 5.6) + rand() * 2.8;
        st.shade.beginPath(); st.shade.ellipse(x + 3, y + 1.6, l * 1.05, l * 0.45, 0.2, 0, TAU); st.shade.fill();
        st.at(y, () => { for (let j = 0, m = winter ? 7 : 12; j < m; j++) { const a = -Math.PI + (j / m) * TAU + rand() * 0.4; const b = j % 2 ? a : -a; frond(g, x, y, b, l * (0.75 + rand() * 0.4), C, 0.52 - Math.cos(b) * 0.2 + (rand() - 0.5) * 0.16); } if (winter) { g.fillStyle = 'rgba(226,234,240,.8)'; for (let j = 0; j < 7; j++) { g.beginPath(); g.ellipse(x + (rand() - 0.5) * l * 1.6, y - rand() * l * 0.6, 1.3, 0.6, 0, 0, TAU); g.fill(); } } });
      }
      return;
    }
    case 'stump': {
      st.shade.beginPath(); st.shade.ellipse(3, 1.2, 4.6, 1.9, 0.25, 0, TAU); st.shade.fill();
      st.at(0, () => { st.patch(0, 0.5, 6, 2.8, '16,15,8', 0.5); stump(g, 0, 0, 2.3 + rand() * 0.8, 2.6 + rand() * 1.4, v + 3, v % 2 === 0, season); rooted(st, 0, 0.8, 4, rand); });
      return;
    }
    case 'log': {
      const a = (v / 5 - 0.5) * 1.3; const L = 8 + rand() * 9; const r = 1.7 + rand() * 0.6;
      const c = Math.cos(a); const s = Math.sin(a) * 0.6;
      st.cast([[-c * L, -s * L, 0], [c * L, s * L, 0], [c * L, s * L, r * 2], [-c * L, -s * L, r * 2]]);
      st.at(2, () => {
        st.line([-c * L, -s * L + 0.8], [c * L, s * L + 0.8], 'rgba(10,9,6,.5)', r * 2 + 1.6);
        for (const [o, w, k] of [[0, 2, 0.45], [-r * 0.45, 1.25, 0.82], [-r * 0.9, 0.5, 1.12]]) st.line([-c * L, -s * L - r + o + 0.6], [c * L, s * L - r + o + 0.6], lit('#6e6150', k), r * w);
        for (let i = 0; i < 26; i++) { const t = rand() * 2 - 1; st.disc(c * L * t, s * L * t - r * (0.9 + rand() * 0.9), 0.5 + rand() * 0.6, winter ? SNOW : rand() < 0.5 ? 'rgba(98,114,54,.8)' : 'rgba(128,136,76,.65)'); }
        g.fillStyle = '#a58a62'; g.beginPath(); g.ellipse(-c * L, -s * L - r + 0.5, r * 0.6, r, 0, 0, TAU); g.fill();
        g.fillStyle = 'rgba(70,46,26,.55)'; g.beginPath(); g.ellipse(-c * L, -s * L - r + 0.5, r * 0.25, r * 0.5, 0, 0, TAU); g.fill();
        st.line([c * L * 0.3, s * L * 0.3 - r], [c * L * 0.3 + 4, s * L * 0.3 - r - 5.5], lit('#6e6150', 0.8), 0.9);
      });
      return;
    }
    case 'reeds': {
      const C = winter ? ['#8c7f5a', '#b0a37a', '#6b5f42'] : season === 2 ? ['#8a7a42', '#ab9a5c', '#665a30'] : ['#4f6230', '#76884a', '#3a4a24'];
      for (let i = 0; i < 26 + n * 12; i++) {
        const x = (rand() + rand() - 1) * 17; const y = (rand() - 0.5) * 7; const l = 7 + rand() * 8; const b = (rand() - 0.35) * 4;
        st.at(y, () => { g.strokeStyle = C[Math.floor(rand() * 3)]; g.lineWidth = 0.45 + rand() * 0.35; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + b * 0.2, y - l * 0.6, x + b, y - l); g.stroke(); if (i % 5 === 0) { st.line([x + b * 0.92, y - l + 0.3], [x + b * 1.05, y - l - 2.2], season === 0 ? '#7a6a3e' : '#4d3421', 1.1); } });
        if (i % 2) { st.shade.lineWidth = 0.6; st.shade.strokeStyle = st.shade.fillStyle; st.shade.beginPath(); st.shade.moveTo(x, y); st.shade.lineTo(x + l * 0.9, y + l * 0.3); st.shade.stroke(); }
      }
      return;
    }
    case 'heather': case 'flowers': case 'tussock': {
      const grass = winter ? ['#a7a07e', '#867d5e', '#c9d3d8'] : season === 2 ? ['#8d7f49', '#a99a60', '#6a6034'] : kind === 'tussock' ? ['#5f6f38', '#87924f', '#434f26'] : ['#4b5b2a', '#687a3b', '#37451e'];
      const bloom = kind === 'heather' ? (season === 1 || season === 2 ? ['#76506a', '#8d6680', '#5f3f55'] : ['#4d4036', '#5d5040', '#3c342c']) : season === 0 ? ['#d8c75c', '#e4dcc0', '#cdb646'] : ['#d9d6c8', '#a88aa8', '#d2bd5c'];
      for (let i = 0; i < 4 + n * 2; i++) {
        const x = (rand() - 0.5) * 36; const y = (rand() - 0.5) * 15;
        if (kind !== 'flowers') { st.shade.beginPath(); st.shade.ellipse(x + 1.6, y + 0.8, 3.4, 1.3, 0.2, 0, TAU); st.shade.fill(); }
        st.at(y, () => {
          for (let j = 0, m = kind === 'tussock' ? 17 : 12; j < m; j++) { const u = (rand() - 0.5) * 2; const l = (kind === 'tussock' ? 4.6 : 2.8) * (0.6 + rand() * 0.6); g.strokeStyle = grass[Math.floor(rand() * 3)]; g.lineWidth = 0.45; g.beginPath(); g.moveTo(x + u * 0.9, y + rand() * 0.6); g.quadraticCurveTo(x + u * 1.3, y - l * 0.8, x + u * 2.9, y - l * (1 - Math.abs(u) * 0.35)); g.stroke(); }
          if (kind !== 'tussock' && !winter) for (let j = 0; j < (kind === 'heather' ? 15 : 5); j++) { g.fillStyle = bloom[Math.floor(rand() * 3)]; g.beginPath(); g.arc(x + (rand() - 0.5) * 6, y - 1 - rand() * 2.6, kind === 'heather' ? 0.5 : 0.58, 0, TAU); g.fill(); }
        });
      }
      return;
    }
    case 'stones': {
      for (let i = 0; i < 2 + n * 2; i++) rock(st, (rand() - 0.5) * 30, (rand() - 0.5) * 11, 1.6 + rand() * rand() * 5, rand, 0.55);
    }
  }
}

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

// ------------------------------------------------------------------------------------------------------------- stone

/** A block of stone: a broken top that takes the sky, a lit left and a dark right. `moss` 0 to 1. */
function rock(st: Stage, x: number, y: number, r: number, rand: () => number, moss: number, tint = '#858479', cut = false): void {
  const h = r * (0.75 + rand() * 0.5);
  const n = 7;
  const turn = rand() * 0.6;
  const rim = Array.from({ length: n }, (_, i): P3 => { const a = turn + (i / n) * TAU; const q = r * (0.78 + rand() * 0.34); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.62, 0]; });
  const top = rim.map((p): P3 => [x + (p[0] - x) * (cut ? 0.92 : 0.68) - r * 0.06, y + (p[1] - y) * (cut ? 0.92 : 0.66), h * (0.8 + rand() * 0.34)]);
  st.cast([...rim, ...top]);
  const c = mix(tint, rand() < 0.5 ? '#77797c' : '#948d7c', rand() * 0.7);
  st.at(y + r * 0.3, () => {
    const g = st.g;
    st.patch(x + r * 0.15, y + r * 0.2, r * 1.3, r * 0.75, '12,13,9', 0.5);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const mx = (rim[i][0] + rim[j][0]) / 2 - x; const my = (rim[i][1] + rim[j][1]) / 2 - y;
      if (my < -r * 0.2) continue;
      const l = 0.34 + 0.62 * clamp((-mx / r) * 0.75 + 0.42 + (my / r) * 0.12);
      const q = [show(top[i]), show(top[j]), show(rim[j]), show(rim[i])];
      const s = g.createLinearGradient(...q[0], ...q[3]);
      s.addColorStop(0, lit(c, l)); s.addColorStop(1, lit(c, l * 0.68));
      st.poly(q, s);
    }
    const t = top.map(show);
    const s = g.createLinearGradient(x - r, y - h, x + r, y - h * 0.5);
    s.addColorStop(0, lit(st.season === 3 ? SNOW : c, 1.16)); s.addColorStop(1, lit(st.season === 3 ? '#c3d0da' : c, 0.9));
    st.poly(t, s);
    g.save();
    g.beginPath(); [...t, show(rim[1]), show(rim[2]), show(rim[3])].forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.clip();
    // Pits, cracks, lichen and moss; a fresh face has none of it.
    for (let i = 0; i < r * 5; i++) { const a = rand() * TAU; const d = Math.sqrt(rand()) * r; st.disc(x + Math.cos(a) * d, y - h * K * 0.8 + Math.sin(a) * d * 0.7 + rand() * h * 0.4, 0.25 + rand() * 0.5, rand() < 0.5 ? 'rgba(20,20,20,.22)' : 'rgba(228,224,206,.2)'); }
    if (r > 2.5) for (let i = 0; i < 2; i++) { const px = x + (rand() - 0.5) * r; const py = y - h * K; st.line([px, py - r * 0.4], [px + (rand() - 0.5) * r * 0.7, py + h * 0.9], 'rgba(18,17,18,.4)', 0.4); }
    if (st.season !== 3) for (let i = 0; i < r * 7 * moss; i++) st.disc(x + (rand() - 0.6) * r * 1.6, y - h * K + (rand() - 0.6) * r * 0.9, 0.35 + rand() * 0.75, rand() < 0.35 ? 'rgba(176,176,140,.5)' : `rgba(${rand() < 0.5 ? '92,104,54' : '116,122,72'},.55)`);
    g.restore();
  });
}

/** Room round an outcrop: half its width, above and below. */
export const OUTCROP_ROOM: readonly [number, number, number] = [36, 28, 17];
export const OUTCROP_VARIANTS = 5;
/**
 * Stone that can be worked. `left` is 3 untouched, mossy and rounded; 2 opened, with a clean face and blocks lying;
 * 1 nearly gone, a floor of broken stone about the last of it.
 */
export function drawOutcrop(st: Stage, variant: number, left: 1 | 2 | 3): void {
  const v = ((variant % OUTCROP_VARIANTS) + OUTCROP_VARIANTS) % OUTCROP_VARIANTS;
  const rand = stream(v * 311 + 29);
  const { g } = st;
  const flip = v % 2 ? -1 : 1;
  const big: [number, number, number][] = [[-4, -6, 10], [7, -5, 8.4], [-13, -2, 6.6], [2, 1, 7.4], [14, 0, 5.4], [-7, 4, 5]];
  st.at(-30, () => { st.patch(0, 1, 23, 11, left === 3 ? '58,56,38' : '122,112,92', left === 3 ? 0.4 : 0.6); if (left < 3) for (let i = 0; i < 120; i++) { const a = rand() * TAU; const d = Math.sqrt(rand()); st.disc(Math.cos(a) * d * 22, 2 + Math.sin(a) * d * 9, 0.25 + rand() * rand() * 0.8, st.season === 3 && rand() < 0.6 ? '#d5dfe6' : rand() < 0.5 ? '#a09a8b' : '#5c574c'); } });
  big.slice(0, left === 3 ? 6 : left === 2 ? 4 : 2).forEach(([x, y, r], i) => {
    const s = left === 3 ? 1 : left === 2 ? (i === 3 ? 0.62 : 0.92) : 0.52;
    rock(st, x * flip + (rand() - 0.5) * 3, y + (rand() - 0.5) * 2, r * s * (0.88 + rand() * 0.26), rand, left === 3 ? 0.9 : 0.4, left === 3 ? '#7f7f74' : '#8f8d84');
  });
  if (left < 3) {
    // Squared blocks set by, ready for the carrier.
    for (let i = 0; i < (left === 2 ? 4 : 3); i++) rock(st, (i * 5.6 - 6) * flip + rand() * 2, 7 + rand() * 3, 2.2 + rand() * 1.1, rand, 0, '#aba595', true);
  } else for (let i = 0; i < 3; i++) { const x = (rand() - 0.5) * 34; const y = 4 + rand() * 4; st.at(y, () => { const C = ramp(['#26301a', '#46562c', '#6c7b40', '#949d5a', '#b8bd80']); for (let j = 0; j < 7; j++) frond(g, x, y, rand() * TAU, 3.4 + rand() * 1.6, C, 0.35 + rand() * 0.4); }); }
}

// ------------------------------------------------------------------------------------------------------------ fields

export type FieldState = 'turf' | 'plough' | 'shoot' | 'green' | 'gold' | 'stubble' | 'fallow';
export const FIELD_VARIANTS = 6;
/** Room round a field's node: half its width, above and below. */
export const FIELD_ROOM: readonly [number, number, number] = [42, 46, 42];
/** Half of one node's ground: the whole of it, so that neighbours meet. */
const FW = 32;
const FH = 27.5;
/** Twelve ridges to a node, so a row set half a step over still meets ridge to ridge. */
const RIDGE = (FW * 2) / 12;
/** The long S an ox team ploughs; it is nought at each end, so the next node carries it on. */
const bow = (y: number): number => Math.sin((y / FH) * Math.PI) * 1.5;
/** A rough edge that is the same whoever asks. */
const ragged = (v: number, s: number): number => Math.sin(s * 0.37 + v) * 0.9 + Math.sin(s * 0.83 + v * 2.3) * 0.6 + Math.sin(s * 1.9 + v * 5.1) * 0.35;

/** Which of the six neighbours are ploughed too, in the order of lattice.step: E, SE, SW, W, NW, NE. */
export type Joined = readonly [boolean, boolean, boolean, boolean, boolean, boolean];
const ALONE: Joined = [false, false, false, false, false, false];
const ALL: Joined = [true, true, true, true, true, true];

/** The outline of the ploughed ground: out to its neighbour where there is one, and drawn in, ragged, where not. */
function plot(j: Joined, v: number, over = 0, side = 0.3): P2[] {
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
function inside(p: P2[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}

const SOIL: Record<FieldState, readonly [string, string, string]> = {
  // Ground between, the lit side of a ridge, and its dark side.
  turf: ['#58682f', '#707f40', '#414f23'],
  plough: ['#5d4429', '#80623f', '#38271a'],
  shoot: ['#5c4a2b', '#7a6440', '#3b2c1c'],
  green: ['#4b5227', '#5f6a34', '#2d351a'],
  gold: ['#7b6030', '#a58548', '#4a371c'],
  stubble: ['#93794a', '#a68c57', '#7d653c'],
  fallow: ['#6a6b38', '#85844e', '#4b4b27'],
};
/** The corn: foot, stalk, stalk in the sun, ear, ear in the sun; and how tall it stands. */
const CORN: Partial<Record<FieldState, { c: readonly string[]; tall: number }>> = {
  green: { c: ['#263418', '#3f5025', '#546731', '#6b7f3f', '#8a9a54'], tall: 6.6 },
  gold: { c: ['#6f4b1b', '#9a6d27', '#ba8934', '#cfa246', '#e2c070'], tall: 8.4 },
};

/** A dry stone wall along a line: courses of rubble, throughs, a row of cams on top, and here and there a slip. */
function dryWall(st: Stage, a: P2, b: P2, seed: number, way?: 'gate' | 'stile'): void {
  const rand = stream(seed);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / L; const dy = (b[1] - a[1]) / L;
  const across = Math.abs(dx) > 0.5;
  const slip = rand() < 0.4 ? rand() * L : -99;
  const C = ['#7f7b70', '#8d897c', '#6e6b63', '#989078', '#757873'];
  const mid = L * 0.5;
  for (let s = 0; s < L;) {
    if (way === 'gate' && s > mid - 6.5 && s < mid + 5) { s = mid + 6.5; continue; }
    const step = across ? 3 + rand() * 3 : 2 + rand() * 1.2;
    const m = Math.min(L, s + step * 0.5);
    // It wanders as it goes, and comes back to the line at its ends to meet the next.
    const off = L < 12 ? 0 : (ragged(seed % 7, m) * 0.6 + Math.sin(m * 0.13 + seed) * 1.5) * Math.min(1, m / 6, (L - m) / 6);
    const x = a[0] + dx * m + (across ? 0 : off); const y = a[1] + dy * m + (across ? off : 0);
    const h = (6.4 + rand() * 1) * (Math.abs(m - slip) < 5 ? 0.45 + rand() * 0.2 : 1);
    const w = across ? step : 4.4;
    st.cast([[x - w / 2, y - 1.3, 0], [x + w / 2, y + 1.3, 0], [x - w / 2, y + 1.3, h], [x + w / 2, y - 1.3, h]]);
    const seedy = rand();
    st.at(y + 1, () => {
      const r = stream(Math.floor(seedy * 1e6));
      const g = st.g;
      const snowed = st.season === 3;
      g.fillStyle = 'rgba(18,16,10,.35)';
      g.beginPath(); g.ellipse(x + 0.6, y + 1.7, w * 0.62, 1.3, 0, 0, TAU); g.fill();
      g.fillStyle = '#2b2824'; g.fillRect(x - w / 2 - 0.2, y + 1.4 - h * K, w + 0.4, h * K);
      if (across || m > L - 3) {
        // The face toward us: three or four courses, no joint above a joint.
        for (let z = 0; z < h - 1.4;) { const t = 1.5 + r() * 0.8; for (let u = -w / 2 - r() * 0.4; u < w / 2;) { const f = 1.7 + r() * 2.2; const c = lit(C[Math.floor(r() * 5)], ((snowed ? 0.76 : 0.62) + (z / h) * 0.24) * (0.86 + r() * 0.3)); g.fillStyle = c; g.fillRect(x + u, y + 1.5 - (z + t) * K, Math.min(f, w / 2 - u + 0.5) - 0.35, t * K - 0.3); u += f; } z += t; }
      } else {
        // Seen end on: its sunny side to the left, its dark side to the right.
        g.fillStyle = lit(C[Math.floor(r() * 5)], 0.92); g.fillRect(x - w / 2, y - 1.4 - h * K * 0.55, w * 0.5, h * K * 0.55 + 2.4);
        g.fillStyle = lit(C[Math.floor(r() * 5)], 0.4); g.fillRect(x + w * 0.1, y - 1.4 - h * K * 0.55, w * 0.42, h * K * 0.55 + 2.4);
        g.fillStyle = 'rgba(16,14,12,.4)'; g.fillRect(x - w / 2, y + 0.6, w, 0.5);
      }
      const snowy = st.season === 3;
      const n = across ? 1 + Math.round(w / 3.4) : 2;
      for (let i = 0; i < n; i++) {
        const u = across ? ((i + 0.5) / n - 0.5) * w : (i - 0.5) * 2.1;
        const q = across ? w / n / 1.85 : 1.35;
        const c = C[Math.floor(r() * 5)];
        const cy = y - h * K + 0.5 + (r() - 0.5) * 0.7;
        const e = (r() - 0.5) * 0.5;
        g.fillStyle = lit(c, 0.62);
        g.beginPath(); g.ellipse(x + u + 0.25, cy + 0.55, q, 1.25, e, 0, TAU); g.fill();
        g.fillStyle = snowy ? mix('#c6d2db', SNOW, r()) : lit(c, 1.02 + r() * 0.12);
        g.beginPath(); g.ellipse(x + u - 0.1, cy - (snowy ? 0.2 : 0), q * (snowy ? 1.2 : 0.92), snowy ? 1.3 : 0.95, e, 0, TAU); g.fill();
      }
      if (!snowy) for (let i = 0; i < 2; i++) if (r() < 0.5) { g.fillStyle = `rgba(${r() < 0.5 ? '96,108,56' : '168,166,128'},.6)`; g.beginPath(); g.ellipse(x + (r() - 0.5) * w, y - h * K * (0.4 + r() * 0.7), 0.9, 0.55, 0, 0, TAU); g.fill(); }
    });
    // Things root in it: fern and stonecrop in the joints, ivy hanging over, and grass along the foot.
    const green = rand();
    if (st.season !== 3) st.at(y + 1.3, () => {
      const g = st.g;
      const r = stream(Math.floor(green * 1e6) + 3);
      if (green < 0.09) for (let i = 0; i < 46; i++) { const t = r(); st.disc(x + (r() - 0.5) * (5.5 - t * 2.5), y - h * K + t * h * K + 0.6, 0.6, lit(['#2f4425', '#43592f', '#5a7040'][i % 3], 0.9 + r() * 0.3)); }
      else if (green < 0.17) for (let i = 0; i < 6; i++) { const e = -2.7 + i * 0.45; const py = y - h * K * 0.55; g.strokeStyle = st.season === 2 ? '#8d6a36' : '#5f7a3a'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x, py); g.quadraticCurveTo(x + Math.cos(e) * 1.6, py + Math.sin(e) * 2 , x + Math.cos(e) * 2.8, py + Math.sin(e) * 1.2 + 0.7); g.stroke(); }
      else if (green < 0.24 && st.season === 1) for (let i = 0; i < 3; i++) { const px = x + (i - 1) * 1.4; const z = 6 + r() * 3; st.line([px, y + 1.5], [px + 0.4, y + 1.5 - z], '#5f7a3c', 0.5); for (let q = 0; q < 5; q++) st.disc(px + 0.3 + (q % 2) * 0.5, y + 1.7 - z + q * 0.8, 0.5, q < 1 ? '#c99ab0' : '#a8587c'); }
      if (across) for (let i = 0; i < 4; i++) { const px = x + (r() - 0.5) * w; const c = st.season === 2 ? '#8c8145' : '#5d7236'; st.line([px, y + 2.1], [px + (r() - 0.4) * 1.6, y + 0.4 - r() * 1.6], lit(c, 0.75 + r() * 0.5), 0.45); }
    });
    if (Math.abs(m - slip) < 5) for (let i = 0; i < 2; i++) rock(st, x + (rand() - 0.5) * 6, y + 2.5 + rand() * 2, 1 + rand() * 0.8, rand, 0.2, '#87837a');
    s += step;
  }
  if (way) {
    const [x, y] = [a[0] + dx * mid, a[1] + dy * mid];
    if (way === 'gate') {
      // A hurdle hung between two stoups, and the ground poached where the team turns in.
      st.at(y - 3, () => { st.patch(x, y + 1, 9, 3.6, st.season === 3 ? '120,112,100' : '72,54,34', 0.55); });
      st.cast([[x - 6.4, y, 0], [x + 6.4, y, 0], [x - 6.4, y, 6.4], [x + 6.4, y, 6.4]]);
      st.at(y + 1.2, () => {
        const bar = (p: P2, q: P2, w: number, v = 1) => { st.line([p[0], p[1] + 0.45], [q[0], q[1] + 0.45], 'rgba(18,12,7,.6)', w); st.line(p, q, lit('#8b7558', v), w); };
        for (const z of [1.3, 2.7, 4.1, 5.4]) bar([x - 5.6, y - z], [x + 5.4, y - z - 0.2], 0.62, 0.9 + z * 0.04);
        for (const u of [-5.2, -1.8, 1.8, 5.1]) bar([x + u, y + 0.2], [x + u, y - 6], 0.7, 1.02);
        bar([x - 5, y - 1], [x + 1.6, y - 5.6], 0.5, 0.95);
        for (const u of [-6.6, 6.5]) { st.line([x + u + 0.4, y + 1], [x + u + 0.4, y - 7], '#1e1a16', 2.2); st.line([x + u, y + 1], [x + u, y - 7.2], lit('#8a857a', 0.82), 1.9); st.line([x + u - 0.5, y + 0.8], [x + u - 0.5, y - 7.2], lit('#8a857a', 1.12), 0.7); if (st.season === 3) st.line([x + u - 0.6, y - 7.5], [x + u + 0.7, y - 7.5], SNOW, 0.9); }
      });
    } else st.at(y + 2.4, () => {
      // Through-stones left standing out of the wall for steps, and a trodden place below.
      st.patch(x, y + 3.4, 5, 2, '84,64,40', 0.5);
      for (let i = 0; i < 3; i++) { const px = x - 2.6 + i * 2.1; const py = y + 1.2 - i * 2; slab(st, px, py); }
    });
  }
}
/** A slab end standing out of a wall. */
function slab(st: Stage, x: number, y: number): void {
  st.poly([[x - 1.6, y + 0.9], [x + 1.6, y + 0.9], [x + 1.9, y + 2], [x - 1.3, y + 2]], 'rgba(12,10,8,.5)');
  st.poly([[x - 1.6, y - 0.2], [x + 1.5, y - 0.2], [x + 1.6, y + 1], [x - 1.6, y + 1]], '#5d5950');
  st.poly([[x - 1.5, y - 0.9], [x + 1.4, y - 0.9], [x + 1.6, y], [x - 1.6, y]], st.season === 3 ? SNOW : '#a59f90');
}

/** A balk: the strip of rough grass and weeds left between one man's land and the next. */
function balk(st: Stage, a: P2, b: P2, seed: number): void {
  const rand = stream(seed);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const C = st.season === 3 ? ['#9b926e', '#c5cfd5', '#7d7455'] : st.season === 2 ? ['#81763f', '#9d9058', '#5b5529'] : ['#4c5c2a', '#6d7d3d', '#384520'];
  for (let i = 0, n = L * 2.6; i < n; i++) {
    const t = rand();
    const x = a[0] + (b[0] - a[0]) * t + (rand() - 0.5) * 4.4; const y = a[1] + (b[1] - a[1]) * t + (rand() - 0.5) * 3.4;
    const l = 1.8 + rand() * 3; const u = (rand() - 0.4) * 2.4; const q = Math.floor(rand() * 3); const f = rand();
    st.at(y, () => { st.line([x, y], [x + u, y - l], C[q], 0.55); if (f < 0.035 && st.season < 2) st.disc(x + u, y - l, 0.6, f < 0.02 ? '#d9d3b4' : '#9c4a35'); });
  }
}

/**
 * One node of ploughland about (0, 0). `joined` says which neighbours are fields too: those edges are left open and
 * the ridges run on across them, so a holding looks like one piece. The rest are bounded by a wall or a grass balk.
 * Give every node of one holding the same `edge`. Lay it with `laid`, so it follows the slope.
 */
export function drawField(st: Stage, state: FieldState, variant: number, season: Season = st.season, joined: Joined = ALONE, edge: 'wall' | 'balk' = 'wall'): void {
  const v = ((variant % FIELD_VARIANTS) + FIELD_VARIANTS) % FIELD_VARIANTS;
  const rand = stream(v * 401 + 77);
  const { g } = st;
  const snow = season === 3;
  // Snow goes well over every open edge: a hard edge there would show the soil between two pieces.
  const shape = plot(joined, v, 6, snow ? 2 : 0.3);
  const [soil, bright, dark] = SOIL[state];
  // Where the grass gives way to the plough: trodden, half and half.
  st.at(-90, () => {
    if (!joined.every(Boolean)) {
      g.save();
      g.lineJoin = 'round';
      g.strokeStyle = snow ? 'rgba(150,150,138,.16)' : 'rgba(74,64,36,.16)';
      const p = plot(joined, v);
      const open = (q: P2) => Math.abs(q[0]) < FW - 0.5 && Math.abs(q[1]) < FH - 0.5;
      g.beginPath();
      p.forEach((q, i) => { const n = p[(i + 1) % p.length]; if (open(q) && open(n)) { g.moveTo(...q); g.lineTo(...n); } });
      for (const w of [9, 6, 3.5]) { g.lineWidth = w; g.stroke(); }
      g.restore();
    }
    g.save();
    st.poly(shape);
    g.clip();
    g.fillStyle = snow ? '#cdd4d7' : soil;
    g.fillRect(-50, -50, 100, 100);
    const rough = state === 'turf' || state === 'fallow' || state === 'stubble';
    // Ridge and furrow, lit from the left: each ridge has a bright side and a dark one.
    if (!snow) for (let i = -7; i <= 7; i++) {
      const x = i * RIDGE;
      for (const [o, w, c, a] of [[-1.5, 2.1, bright, rough ? 0.45 : 0.8], [1.7, 1.7, dark, rough ? 0.5 : 0.85], [2.5, 0.8, '#17100a', rough ? 0.16 : 0.42]] as [number, number, string, number][]) {
        g.strokeStyle = c;
        g.globalAlpha = a;
        g.lineWidth = w;
        g.beginPath();
        for (let y = -36; y <= 36; y += 3) { const px = x + o + bow(y) + (rand() - 0.5) * 0.5; if (y > -36) g.lineTo(px, y); else g.moveTo(px, y); }
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    // Clods, stones and straw; broad stains where it lies wet.
    if (!snow) for (let i = 0; i < 5; i++) st.patch((rand() - 0.5) * 60, (rand() - 0.5) * 50, 9 + rand() * 9, 5 + rand() * 5, rand() < 0.5 ? '24,16,8' : '190,164,116', 0.13);
    const clods = snow ? 0 : state === 'plough' ? 900 : state === 'shoot' ? 520 : state === 'stubble' ? 260 : 160;
    for (let i = 0; i < clods; i++) {
      const x = (rand() - 0.5) * 66; const y = (rand() - 0.5) * 66; const r = 0.3 + rand() * rand() * 1.1;
      const side = (((x - bow(y)) / RIDGE) % 1 + 1.5) % 1 - 0.5;
      g.fillStyle = side < 0.05 ? mix(bright, '#b89a6c', rand() * 0.4) : mix(dark, soil, rand() * 0.7);
      g.globalAlpha = 0.75;
      g.fillRect(x, y, r * 1.5, r);
      g.fillStyle = 'rgba(14,9,5,.5)';
      g.fillRect(x + r * 0.5, y + r, r * 1.3, 0.35);
    }
    g.globalAlpha = 1;
    if (snow) {
      // Snow softens the ridges until they are more a swell than a line. No two lie quite the same way, or as deep.
      const lie = Array.from({ length: 17 }, () => [rand(), rand(), rand()]);
      for (let i = -8; i <= 8; i++) {
        const [p, q, o] = lie[i + 8];
        for (let y = -36; y < 36; y += 3) {
          const x = i * RIDGE + bow(y) + (p - 0.5) * 1.6 + Math.sin(y * 0.09 + q * 6) * 0.7;
          const deep = 0.5 + 0.5 * Math.sin(x * 0.09 + v + y * 0.03) * Math.cos(y * 0.11 + v * 2 + o * 2);
          g.fillStyle = `rgba(112,134,156,${0.045 + (1 - deep) * 0.1})`; g.fillRect(x + 0.8, y, 1.6 + q, 3);
          g.fillStyle = `rgba(238,243,245,${0.08 + deep * 0.16})`; g.fillRect(x - 1.8 - o * 0.6, y, 1.3 + p, 3);
        }
      }
      for (let i = 0; i < 9; i++) st.patch((rand() - 0.5) * 58, (rand() - 0.5) * 48, 6 + rand() * 10, 3 + rand() * 5, rand() < 0.5 ? '150,166,182' : '236,240,242', 0.16);
      // Where the wind has blown it thin, soil and stubble show in broken places, always inside this piece.
      const bare = Array.from({ length: 5 }, () => [(rand() - 0.5) * 42, (rand() - 0.5) * 32, 5 + rand() * 8, 3 + rand() * 5]);
      for (let i = 0; i < 620; i++) {
        const [cx, cy, rx, ry] = bare[Math.floor(rand() * 5)];
        const a = rand() * TAU; const d = Math.sqrt(rand());
        const y = cy + Math.sin(a) * ry * d;
        const x = (Math.round((cx + Math.cos(a) * rx * d - bow(y)) / RIDGE + (rand() - 0.5) * 0.45) * RIDGE) + bow(y) + (rand() - 0.5) * 2.2;
        const q = rand();
        g.globalAlpha = 0.75 * (1 - d * d * 0.8);
        g.fillStyle = mix(state === 'stubble' && q > 0.5 ? '#a08a5e' : '#6b5a46', '#8b8172', rand() * 0.6);
        if (q > 0.5) g.fillRect(x, y - 1.2, 0.45, 1.7); else g.fillRect(x, y, 0.8 + rand() * 1.4, 0.5 + rand() * 0.5);
      }
      g.globalAlpha = 1;
    }
    if (rough && state !== 'stubble' && !snow) {
      const C = state === 'turf' ? ['#5f7034', '#7e8d49', '#43521f', '#8f9a56'] : ['#7a7840', '#97925a', '#54562b', '#a89f68'];
      g.lineWidth = 0.45;
      for (let i = 0; i < 1500; i++) { const x = (rand() - 0.5) * 68; const y = (rand() - 0.5) * 66; g.strokeStyle = C[Math.floor(rand() * 4)]; g.globalAlpha = 0.7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.4) * 1.2, y - 0.9 - rand() * (state === 'fallow' ? 2.2 : 1.1)); g.stroke(); }
      g.globalAlpha = 1;
      if (state === 'fallow') for (let i = 0; i < 46; i++) st.disc((rand() - 0.5) * 60, (rand() - 0.5) * 52, 0.4 + rand() * 0.3, ['#d6cda6', '#c0a94c', '#a55d42', '#8d7d98'][Math.floor(rand() * 4)]);
    }
    if (state === 'shoot' && !snow) for (let i = -8; i <= 8; i++) for (const o of [-1.9, -0.3, 1.2]) for (let y = -34; y < 35; y += 1.15) {
      if (rand() < 0.13) continue;
      const x = i * RIDGE + o + bow(y) + (rand() - 0.5) * 0.7;
      g.strokeStyle = ['#5c7a32', '#7f9a48', '#43602a', '#9db060'][Math.floor(rand() * 4)];
      g.lineWidth = 0.42;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 0.5 + (rand() - 0.5), y - 1.5 - rand()); g.moveTo(x, y); g.lineTo(x + 0.7, y - 1.2); g.stroke();
    }
    if (state === 'stubble' && !snow) for (let i = -8; i <= 8; i++) for (const o of [-1.7, 0, 1.6]) for (let y = -34; y < 35; y += 1) {
      const x = i * RIDGE + o + bow(y) + (rand() - 0.5) * 0.7;
      g.strokeStyle = ['#c3a768', '#dcc58c', '#8b6f3d', '#ad9054'][Math.floor(rand() * 4)];
      g.lineWidth = 0.42;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * 0.5, y - 1.4 - rand() * 0.7); g.stroke();
    }
    if (!snow) tilth(g, state, v, season, joined, rand);
    g.restore();
  });
  company(st, state, v, season, rand);

  const corn = snow ? undefined : CORN[state];
  if (corn) {
    const { c, tall } = corn;
    // Where the oats are thin, or laid by the rain.
    const lie = [(rand() - 0.5) * 36, (rand() - 0.5) * 26, v % 3 === 1 ? 8 + rand() * 5 : v === 5 ? 5 : -1];
    const turned = rand() < 0.5 ? -1 : 1;
    const wild = Array.from({ length: v % 2 ? 3 : 1 }, () => [(rand() - 0.5) * 54, (rand() - 0.5) * 44, 4 + rand() * 7]);
    const plan = plot(joined, v, 3.4, 2);
    // Rows go from back to front, so each hides the feet of the one behind: only the front of a stand shows its stalks.
    for (let y = -FH - 3.4; y <= FH + 0.01; y += 1.7) st.at(y - 0.5, () => {
      g.lineCap = 'butt';
      for (let x = -FW - 1.8 + rand(); x < FW; x += 0.98) {
        const px = x + (rand() - 0.5) * 0.9; const py = y + (rand() - 0.5) * 1.2;
        if (!inside(plan, px, py)) continue;
        const side = (((px - bow(py)) / RIDGE) % 1 + 1.5) % 1;
        const off = Math.hypot(px - lie[0], (py - lie[1]) * 1.5) + Math.sin(px * 0.7 + py) * 1.4;
        // Laid by the wind: pressed over in a swirl, and paler for showing its stalks.
        const flat = off < lie[2] ? 0.46 + 0.4 * clamp(off / lie[2]) ** 3 : 1;
        const h = tall * (0.84 + rand() * 0.26) * flat * K - (side > 0.85 ? 1.3 : 0);
        const b = 0.7 + (rand() - 0.5) * 1.3 + (flat < 1 ? turned * (3.6 - Math.abs(py - lie[1]) * 0.12) : 0);
        const q = rand();
        const sunny = flat < 0.95 ? q < 0.7 : side < 0.45 ? q < 0.62 : q < 0.24;
        g.strokeStyle = c[0]; g.lineWidth = 1.05;
        g.beginPath(); g.moveTo(px, py + 0.4); g.lineTo(px + b * 0.25, py - h * 0.5); g.stroke();
        g.strokeStyle = sunny ? c[2] : c[1]; g.lineWidth = 0.72;
        g.beginPath(); g.moveTo(px + b * 0.15, py - h * 0.3); g.lineTo(px + b * 0.6, py - h * 0.82); g.stroke();
        g.strokeStyle = sunny ? c[4] : side > 0.78 ? c[1] : c[3]; g.lineWidth = state === 'gold' ? 0.88 : 0.6;
        g.beginPath(); g.moveTo(px + b * 0.6, py - h * 0.78); g.lineTo(px + b, py - h * 1.08); g.stroke();
        // Poppies, corn marigold and cockle come up in drifts, most of them near an edge.
        const weed = wild.some(([a, d, r]) => Math.hypot(px - a, (py - d) * 1.3) < r) ? 0.13 : 0.004;
        if (q > 0.5 && q < 0.5 + weed && st.season < 3) { const c = state === 'gold' ? ['#a8432c', '#c9a13a'] : ['#b8452e', '#c4543a', '#d8b444', '#8f6f9c']; st.disc(px + b, py - h * 1.06, 0.62, c[Math.floor((q * 997) % 1 * c.length)]); }
      }
      g.lineCap = 'round';
    });
    // The stand throws a shade along its foot, and past its right side.
    st.shade.beginPath();
    plan.forEach(([x, y], i) => (i ? st.shade.lineTo(x + tall * SHADOW[0], y + tall * SHADOW[1]) : st.shade.moveTo(x + tall * SHADOW[0], y + tall * SHADOW[1])));
    st.shade.closePath(); st.shade.fill();
    // But not on itself, nor on the corn that stands against it: only the ground beyond is in its shade.
    st.shade.globalCompositeOperation = 'destination-out';
    st.shade.fillStyle = '#000';
    const whole = plot(ALL, v, 3.4, 2);
    const clear = (dx: number, dy: number, of: P2[]) => { for (const z of [0, 1]) { st.shade.beginPath(); of.forEach(([x, y], i) => (i ? st.shade.lineTo(x + dx, y + dy - z * tall * K) : st.shade.moveTo(x + dx, y + dy - z * tall * K))); st.shade.closePath(); st.shade.fill(); } };
    clear(0, 0, plan);
    [[FW * 2, 0], [FW, FH * 2], [-FW, FH * 2], [-FW * 2, 0], [-FW, -FH * 2], [FW, -FH * 2]].forEach(([dx, dy], i) => { if (joined[i]) clear(dx, dy, whole); });
    st.shade.globalCompositeOperation = 'source-over';
    st.shade.fillStyle = SHADE;
  }
  // Stooks stand in the rows they were cut from, not every piece with as many, and by winter's end they are gone.
  if (state === 'stubble' && season === 2) for (let i = 0; i < [4, 3, 5, 2, 4, 3][v]; i++) stook(st, -21 + (i % 3) * 19 + (rand() - 0.5) * 8 + (i > 2 ? 9 : 0), -13 + Math.floor(i / 3) * 21 + (rand() - 0.5) * 9, rand, 0.86 + rand() * 0.26, rand() < 0.16);

  // The bounds.
  const mark = (st: Stage, a: P2, b: P2, seed: number, way?: 'gate' | 'stile') => (edge === 'wall' ? dryWall(st, a, b, seed, way) : balk(st, a, b, seed));
  const s = v * 1000 + 13;
  const E = FW - 1.6; const T = FH - 1.2;
  // Corners are rounded: each side stops short, and a slant joins them.
  const Q = 6;
  const nw = !joined[3] && !joined[4]; const ne = !joined[0] && !joined[5]; const sw = !joined[3] && !joined[2]; const se = !joined[0] && !joined[1];
  if (!joined[4]) mark(st, [nw ? -E + Q : -FW, -T], [0, -T], s + 1);
  if (!joined[5]) mark(st, [0, -T], [ne ? E - Q : FW, -T], s + 2);
  if (!joined[3]) mark(st, [-E, -T + (nw ? Q : 0)], [-E, T - (sw ? Q : 0)], s + 3);
  if (!joined[0]) mark(st, [E, -T + (ne ? Q : 0)], [E, T - (se ? Q : 0)], s + 4);
  if (!joined[2]) mark(st, [sw ? -E + Q : -FW, T], [0, T], s + 5, v === 2 ? 'gate' : undefined);
  if (!joined[1]) mark(st, [0, T], [se ? E - Q : FW, T], s + 6, v === 4 ? 'stile' : v === 5 ? 'gate' : undefined);
  if (nw) mark(st, [-E, -T + Q], [-E + Q, -T], s + 7);
  if (ne) mark(st, [E - Q, -T], [E, -T + Q], s + 8);
  if (sw) mark(st, [-E, T - Q], [-E + Q, T], s + 9);
  if (se) mark(st, [E - Q, T], [E, T - Q], s + 10);
}

/** What the work leaves on the ground of a field: headlands, standing water in the furrows, weeds, loose straw. */
function tilth(g: Ctx, state: FieldState, v: number, season: Season, joined: Joined, rand: () => number): void {
  const [soil, bright, dark] = SOIL[state];
  // The headland, where the team turns: ploughed last, across the rest, or left in grass.
  for (const low of [false, true]) for (const left of [true, false]) {
    if (low ? (left ? joined[2] : joined[1]) : left ? joined[4] : joined[5]) continue;
    const y0 = low ? FH - 8.6 : -FH + 8.4;
    for (let k = 0; k < 4; k++) for (const [o, c, a] of [[0, bright, 0.5], [0.75, dark, 0.55]] as [number, string, number][]) {
      g.strokeStyle = c; g.globalAlpha = a; g.lineWidth = 0.9; g.beginPath();
      for (let x = left ? -FW : 0, first = true; x <= (left ? 0 : FW); x += 4) { const y = y0 + k * 1.5 + o + Math.sin(x * 0.2 + v + k) * 0.5; if (first) g.moveTo(x, y); else g.lineTo(x, y); first = false; }
      g.stroke();
    }
    g.lineWidth = 0.45;
    for (let k = 0; k < 60; k++) { const x = (left ? -rand() : rand()) * FW; const y = y0 + (low ? 2.6 : -1) + rand() * 4; g.globalAlpha = 0.8; g.strokeStyle = season === 2 ? ['#8c8048', '#a89a5e', '#6b6636'][k % 3] : ['#5b7034', '#7b8f47', '#46592a'][k % 3]; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.4) * 1.6, y - 1 - rand() * 2.4); g.stroke(); }
  }
  g.globalAlpha = 1;
  if ((state === 'plough' || state === 'shoot') && season !== 1) for (let i = 0; i < 7; i++) {
    // Rain stands in the furrows, longest where the ground falls away least.
    const x = Math.round((rand() - 0.5) * 11) * RIDGE + 2.6; const y = (rand() - 0.5) * 40; const l = 3 + rand() * 9;
    for (const [w, c] of [[1.3, 'rgba(24,18,12,.5)'], [0.75, 'rgba(118,130,132,.75)'], [0.3, 'rgba(196,208,210,.6)']] as [number, string][]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (let q = 0; q <= 4; q++) { const yy = y + (l * q) / 4; const px = x + bow(yy); if (q) g.lineTo(px, yy); else g.moveTo(px, yy); } g.stroke(); }
  }
  if (state === 'stubble') {
    // Raked and gleaned: some ridges combed bare, straw lying across others in swathes.
    for (let i = -6; i <= 6; i++) { const q = rand(); if (q > 0.6) continue; g.strokeStyle = q < 0.26 ? soil : q < 0.4 ? '#6f5a35' : '#d9c48c'; g.globalAlpha = q < 0.4 ? 0.34 : 0.26; g.lineWidth = 2.6; g.beginPath(); const [a, b] = [-34 + rand() * 24, 34 - rand() * 24]; for (let y = a; y <= b; y += 4) { const x = i * RIDGE + bow(y); if (y === a) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
    g.globalAlpha = 0.85; g.lineWidth = 0.4;
    for (let i = 0; i < 190; i++) { const row = Math.floor((rand() - 0.5) * 6) * RIDGE * 2 + (rand() - 0.5) * 4; const y = (rand() - 0.5) * 62; const a = (rand() - 0.5) * 1.8; const l = 1 + rand() * 1.8; g.strokeStyle = rand() < 0.5 ? '#e6d29a' : '#b79a5c'; g.beginPath(); g.moveTo(row + bow(y), y); g.lineTo(row + bow(y) + Math.cos(a) * l, y + Math.sin(a) * l * 0.7); g.stroke(); }
    g.globalAlpha = 1;
  }
  // Weeds come up wherever the hoe has not been, a few kinds to a piece.
  const weeds = state === 'turf' ? 0 : state === 'stubble' ? 26 : state === 'fallow' ? 40 : 14;
  for (let i = 0, cx = 0, cy = 0; i < weeds; i++) {
    if (i % 7 === 0) { cx = (rand() - 0.5) * 56; cy = (rand() - 0.5) * 46; }
    const x = cx + (rand() - 0.5) * 9; const y = cy + (rand() - 0.5) * 6;
    g.strokeStyle = season === 2 ? '#7a7438' : '#5e7a36'; g.lineWidth = 0.5; g.beginPath();
    for (const a of [-2.7, -2, -1.4, -0.6]) { g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 1.5, y + Math.sin(a) * 1.2); }
    g.stroke();
    if (rand() < 0.3 && season < 3) { g.fillStyle = ['#c24a30', '#d6b64a', '#dcd6c0'][(v + Math.floor(i / 7)) % 3]; g.beginPath(); g.arc(x + 0.2, y - 1.3, 0.55, 0, TAU); g.fill(); }
  }
}

/** Who keeps a field company: crows on the broken ground, and in one piece of the six a coat on a pole to be rid of them. */
function company(st: Stage, state: FieldState, v: number, season: Season, rand: () => number): void {
  if (v === 1 && (state === 'plough' || state === 'stubble' || state === 'shoot')) for (let i = 0; i < 4; i++) {
    const x = -14 + rand() * 30; const y = -8 + rand() * 20; const w = rand() < 0.5 ? 1 : -1; const down = rand() < 0.5;
    st.at(y, () => {
      const { g } = st;
      g.fillStyle = 'rgba(8,8,10,.4)'; g.beginPath(); g.ellipse(x + 1, y + 0.3, 1.9, 0.6, 0, 0, TAU); g.fill();
      g.fillStyle = '#17181d'; g.beginPath(); g.ellipse(x, y - 1.2, 1.5, 0.82, w * (down ? 0.35 : -0.25), 0, TAU); g.fill();
      g.beginPath(); g.moveTo(x - w * 1, y - 1.3); g.lineTo(x - w * 2.5, y - (down ? 1.9 : 0.8)); g.lineTo(x - w * 0.8, y - 0.7); g.fill();
      const hy = down ? y - 0.7 : y - 2.1; st.disc(x + w * 1.35, hy, 0.62, '#1b1c22'); st.line([x + w * 1.8, hy + 0.1], [x + w * 2.5, hy + 0.35], '#4a463e', 0.35);
      g.strokeStyle = 'rgba(120,132,160,.5)'; g.lineWidth = 0.3; g.beginPath(); g.moveTo(x - w * 0.9, y - 1.6); g.lineTo(x + w * 0.6, y - 1.75); g.stroke();
      st.line([x, y - 0.6], [x, y + 0.2], '#2a2622', 0.3);
    });
  }
  if (v === 4 && season < 3 && (state === 'shoot' || state === 'green' || state === 'gold')) {
    const [x, y] = [3 + rand() * 6, 4];
    st.cast([[x - 0.6, y, 0], [x + 0.6, y, 0], [x - 5, y, 13], [x + 5, y, 13], [x, y, 18]]);
    st.at(y + 0.2, () => {
      const { g } = st;
      st.line([x, y], [x + 0.4, y - 16], '#5b4732', 0.9);
      st.line([x - 5.6, y - 11.4], [x + 5.9, y - 12.2], '#6d573d', 0.8);
      // An old coat, out at the elbows, stuffed with straw.
      st.poly([[x - 5, y - 12.4], [x + 5.2, y - 13], [x + 5, y - 10.2], [x + 2.4, y - 10.2], [x + 2.9, y - 4.4], [x + 1.2, y - 5.2], [x - 0.6, y - 4], [x - 2.4, y - 4.8], [x - 1.9, y - 10], [x - 4.9, y - 9.8]], '#6a5a4a');
      st.poly([[x - 5, y - 12.4], [x, y - 12.7], [x - 0.3, y - 4.2], [x - 2.4, y - 4.8], [x - 1.9, y - 10], [x - 4.9, y - 9.8]], '#83715c');
      g.strokeStyle = '#cdb06c'; g.lineWidth = 0.4; g.beginPath();
      for (let i = 0; i < 5; i++) { g.moveTo(x - 5, y - 11); g.lineTo(x - 7 - rand(), y - 12.4 + i * 0.7); g.moveTo(x + 5, y - 11.6); g.lineTo(x + 7 + rand(), y - 13 + i * 0.7); g.moveTo(x, y - 4.8); g.lineTo(x - 1.6 + i * 0.8, y - 2.8); }
      g.stroke();
      st.disc(x + 0.3, y - 15, 1.7, '#b49c70'); st.disc(x - 0.1, y - 15.3, 1.1, '#cbb586');
      st.poly([[x - 2.7, y - 16], [x + 3.3, y - 16.4], [x + 1.6, y - 17], [x + 0.6, y - 19.4], [x - 1.1, y - 17]], '#4a3b2c');
    });
  }
}

/** Sheaves stood up together to dry: `k` its size, and one that has been blown down lies where it fell. */
function stook(st: Stage, x: number, y: number, rand: () => number, k = 1, down = false): void {
  if (down) {
    st.at(y, () => {
      const { g } = st;
      st.patch(x + 0.6, y + 0.8, 5.5, 2.2, '30,20,8', 0.55);
      for (let i = 0; i < 26; i++) { const q = (rand() - 0.5) * 2; g.strokeStyle = lit(rand() < 0.5 ? '#cfae69' : '#a9864a', 1.05 - q * 0.2); g.lineWidth = 0.45; g.beginPath(); g.moveTo(x - 4.4, y + q * 1.7); g.quadraticCurveTo(x, y + q * 0.7 - 0.7, x + 4.6, y + q * 1.9 - 0.4 + (rand() - 0.5)); g.stroke(); }
      st.line([x - 0.3, y - 1.4], [x, y + 0.6], 'rgba(70,48,20,.8)', 0.6);
    });
    return;
  }
  st.cast([[x - 3.6 * k, y, 0], [x + 3.6 * k, y, 0], [x, y + 1.8, 0], [x - 2.2 * k, y, 8 * k], [x + 2.2 * k, y, 8 * k]]);
  const tip = (rand() - 0.5) * 1.6;
  st.at(y + 1, () => {
    const { g } = st;
    st.patch(x + 0.8, y + 0.8, 6 * k, 2.6 * k, '30,20,8', 0.6);
    // Sheaves leaning in on each other, tied at the waist and splayed at foot and ear; one laid over the top keeps off the rain.
    for (const [u, d] of [[0.55, -1], [-0.45, -1], [0.9, 0], [-0.95, 0], [0.42, 0.9], [-0.4, 1]]) {
      const foot = x + u * 4 * k; const waist = x + (u * 2.1 + tip * 0.5) * k; const top = x + (u * 2.5 + tip) * k; const by = y + d;
      const v = u < 0 ? 1.08 : 0.72;
      st.poly([[foot - 1.4 * k, by + 0.6], [waist - 0.8 * k, by - 4.6 * k], [top - 1.5 * k, by - 8.2 * k], [top + 1.4 * k, by - 8 * k], [waist + 0.8 * k, by - 4.6 * k], [foot + 1.4 * k, by + 0.6]], lit('#96753f', v * 0.88));
      for (let i = 0; i < 9; i++) {
        const q = (rand() - 0.5) * 2;
        g.strokeStyle = lit(rand() < 0.5 ? '#c9a968' : '#a9864a', v * (0.86 + rand() * 0.3) - q * 0.1); g.lineWidth = 0.45;
        g.beginPath(); g.moveTo(foot + q * 1.4 * k, by + 0.5); g.lineTo(waist + q * 0.7 * k, by - 4.6 * k); g.lineTo(top + q * 1.6 * k, by - 7.8 * k - rand()); g.stroke();
      }
      st.line([waist - 0.9 * k, by - 4.5 * k], [waist + 0.9 * k, by - 4.4 * k], 'rgba(70,48,20,.8)', 0.55);
    }
    if (tip > 0.25) for (let i = 0; i < 16; i++) { const q = (rand() - 0.5) * 2; g.strokeStyle = lit(rand() < 0.5 ? '#dcc07c' : '#b08d50', 1.02 - q * 0.2); g.lineWidth = 0.5; g.beginPath(); g.moveTo(x + (tip - 4) * k, y - 6.4 * k + q); g.quadraticCurveTo(x + tip * k, y - 9.6 * k + q, x + (tip + 4.2) * k, y - 6 * k + q * 1.4); g.stroke(); }
  });
}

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

// ------------------------------------------------------------------------------------------------------------- flag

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
