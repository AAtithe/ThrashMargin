/**
 * The dale's ground, made from a seed and never saved: a valley with a river, a beck, fells to the
 * north and woods to the south. Plain arithmetic only (no trigonometry or powers), so every browser
 * builds the same ground; a save carries its checksum. `mapProblem` says why a ground would not do,
 * and the maker tries the next one until it finds a dale that can be played.
 *
 * All that makes ground in this file, in lakes.ts and in land.ts is the first maker's (makers.ts), and is finished with: not a node of it may move, or saves that people have will
 * not open. Ground to be made differently is a second maker's, in files of its own.
 */
import { around, distance, within, type Grid } from './lattice';
import { FIRST, MAKERS } from './makers';
import { roll, seedFromString } from './rng';
import { MAP_DIMS, ROCK_LOADS } from './rules';
import type { GameState, MapSize } from './types';

/** g inbye grass, m water meadow, i intake (fellside), f open fell, s moss, c crag, w water, d sand the tide covers (the Western Lakes only). */
export type Ground = 'g' | 'm' | 'i' | 'f' | 's' | 'c' | 'w' | 'd';

export interface DaleMap extends Grid {
  height: number[];
  ground: Ground[];
  /** Water nodes that can be waded, and so carry a road. */
  ford: boolean[];
  /** The beck: too wet to build on, easily stepped over. */
  beck: boolean[];
  /** The river's row at each column. Empty on the Western Lakes, where there are many and none of them goes straight across. */
  river: number[];
  /** Which water is the sea's: no mill turns by it, and only there can a quay stand. Nothing where the ground has no sea. */
  salt?: readonly boolean[];
  trees: string;
  rocks: [number, number][];
  hall: number;
  /** Where each house's hall stands, the player's first. One, but on the ground of four houses. */
  seats: number[];
  sum: number;
  /** Whose work it is (makers.ts). Not in the sum. */
  maker?: string;
  /** Which nodes this house may build on and walk over. Only on the copy growth.ts makes, where land is held by manors. */
  own?: readonly boolean[];
  /** The manor of each node, beside `own`. */
  part?: readonly number[];
  /** Water nodes carried by a bridge: walked dry. Only on the copy growth.ts makes (`landOf`). */
  bridge?: ReadonlySet<number>;
}

/** Smooth value noise, 0 to 1. */
export function noiseField(seed: number): (x: number, y: number) => number {
  const cells: number[] = [];
  let s = seed;
  for (let i = 0; i < 1024; i++) {
    const r = roll(s, 1024);
    s = r.seed;
    cells.push(r.value / 1024);
  }
  const at = (i: number, j: number) => cells[((j & 31) << 5) | (i & 31)];
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const a = u * u * (3 - 2 * u);
    const b = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

/** The steepest step from a node to any neighbour. */
export function slopeAt(m: DaleMap, node: number): number {
  let most = 0;
  for (const n of around(m, node)) most = Math.max(most, Math.abs(m.height[n] - m.height[node]));
  return most;
}

export const isWet = (m: DaleMap, n: number) => (m.ground[n] === 's' || m.ground[n] === 'd' || m.ford[n] || m.beck[n]) && !m.bridge?.has(n);
/** Where the bones of the fell show: crag, or fellside too steep to hold its turf. Not every dale has crag; every one has this. */
export const isScar = (m: DaleMap, n: number) => m.ground[n] === 'c' || ((m.ground[n] === 'f' || m.ground[n] === 'i') && slopeAt(m, n) >= 5);
export const passable = (m: DaleMap, n: number) => m.ground[n] !== 'c' && (m.ground[n] !== 'w' || m.ford[n]);

/** Columns of the four halls, before each finds level ground. */
const SEATS_AT = [32, 96, 160, 224] as const;

function make(seed: number, w: number, h: number, four = false): DaleMap {
  const n1 = noiseField(seed);
  const n2 = noiseField(seed ^ 0x5bd1e995);
  const n3 = noiseField(seed ^ 0x1b873593);
  const size = w * h;
  const height: number[] = new Array(size).fill(0);
  const ground: Ground[] = new Array(size).fill('g');
  const ford: boolean[] = new Array(size).fill(false);
  const beck: boolean[] = new Array(size).fill(false);
  const river: number[] = [];
  const base = Math.floor(h * 0.64);
  for (let x = 0; x < w; x++) river.push(Math.round(base + (n1(x * 0.085, 3.5) - 0.5) * 15 + (n1(x * 0.21, 9.5) - 0.5) * 3));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const north = river[x] - y;
      let up = (n2(x * 0.3, y * 0.3) > 0.62 ? 1 : 0) + 1;
      const floor = 8 + Math.round((n1(x * 0.09, 20.5) - 0.5) * 5);
      if (north > floor) {
        const d = north - floor;
        const big = 1.5 + n1(x * 0.05 + 7, 1.5) * 1.5;
        up += d * big + (n2(x * 0.13, y * 0.17) - 0.5) * Math.min(14, d * 1.6);
      } else if (north < -6) {
        const d = -north - 6;
        up += Math.min(12, d * (0.5 + n2(x * 0.1, 8.5)));
      }
      height[k] = Math.max(1, Math.min(60, Math.round(up)));
      if (Math.abs(north) <= 1) height[k] = 1;
    }
  }
  // One pass of smoothing takes out single-node bumps, so the floor can be built on.
  const rough = height.slice();
  for (let k = 0; k < size; k++) {
    const near = around({ w, h }, k);
    height[k] = Math.round((rough[k] * 3 + near.reduce((t, n) => t + rough[n], 0)) / (3 + near.length));
  }

  const m: DaleMap = { w, h, height, ground, ford, beck, river, trees: '', rocks: [], hall: -1, seats: [], sum: 0 };
  // The river: an unbroken chain of water, so nothing slips across between two nodes.
  for (let x = 0; x < w; x++) {
    const from = x ? Math.min(river[x - 1], river[x]) : river[x];
    const to = x ? Math.max(river[x - 1], river[x]) : river[x];
    for (let y = from; y <= to; y++) {
      const k = y * w + x;
      ground[k] = 'w';
      height[k] = 0;
    }
  }
  for (let k = 0; k < size; k++) {
    if (ground[k] === 'w') continue;
    const x = k % w;
    const y = Math.floor(k / w);
    const north = river[x] - y;
    const s = slopeAt(m, k);
    if (s >= 7) ground[k] = 'c';
    else if (height[k] >= 16) ground[k] = 'f';
    else if (height[k] >= 5) ground[k] = 'i';
    else if (Math.abs(north) <= 2) ground[k] = 'm';
    else if (n3(x * 0.19, y * 0.24) > 0.73 && s <= 2) ground[k] = 's';
  }
  // The beck, from the fell to the river, a short walk west of where the hall will stand: the mill's place.
  for (const at of four ? SEATS_AT : [Math.floor(w * 0.56)]) {
    let bx = at - 7 - Math.round(n1(5.5 + (four ? at : 0), 5.5) * 4);
    for (let y = 0; y < h; y++) {
      const k = y * w + bx;
      if (ground[k] === 'w') break;
      if (ground[k] === 'c') ground[k] = 'f';
      beck[k] = true;
      const d = n2(y * 0.4, 30.5);
      // The next row down has two neighbours of this node; take either, never a jump.
      const right = y & 1 ? bx + 1 : bx;
      const left = right - 1;
      bx = Math.max(1, Math.min(w - 2, d > 0.5 ? right : left));
    }
  }
  // Two fords, each the whole depth of the river at one column.
  const spots = four ? SEATS_AT.map((x, i) => x + Math.round(n2(2.5 + i * 9, 2.5) * 3)) : [Math.floor(w * 0.56) + Math.round(n2(2.5, 2.5) * 3), Math.floor(w * 0.2) + Math.round(n2(4.5, 4.5) * 3)];
  for (const x of spots) for (let y = 0; y < h; y++) if (ground[y * w + x] === 'w') ford[y * w + x] = true;

  // On the ground of four houses, each has a moss of its own.
  if (four) SEATS_AT.forEach((sx, i) => {
    const x = sx + (n2(i * 7 + 1.5, 60.5) > 0.5 ? 8 : -6);
    const y = river[x] - 6;
    for (const n of within(m, y * w + x, 2)) if (ground[n] === 'g' && !beck[n] && slopeAt(m, n) <= 2) ground[n] = 's';
  });

  // Trees: thick to the south, along the intake and by the water, thin on the floor, few on the fell.
  let s = seed ^ 0x2545f491;
  const chars: string[] = [];
  for (let k = 0; k < size; k++) {
    const x = k % w;
    const y = Math.floor(k / w);
    const north = river[x] - y;
    const g = ground[k];
    const patch = n3(x * 0.19 + 40, y * 0.24);
    let odds = 0;
    if (north < -6) odds = patch > 0.4 ? 62 : 14;
    else if (g === 'i') odds = patch > 0.5 ? 40 : 6;
    else if (g === 'f') odds = patch > 0.72 ? 12 : 1;
    else if (g === 'g' || g === 'm') odds = patch > 0.6 ? 26 : 5;
    const r = roll(s, 100);
    s = r.seed;
    chars.push(r.value < odds && !beck[k] ? '1' : '0');
  }
  // Outcrops: threes of workable stone where the floor meets the fell.
  const taken = new Set<number>();
  for (let i = 0; i < Math.max(3, Math.floor(w / 18)); i++) {
    const r = roll(s, w - 10);
    s = r.seed;
    // The first of four houses' outcrops are laid one to each.
    const x = four && i < 8 ? SEATS_AT[i % 4] - 9 + (r.value % 19) : 5 + r.value;
    for (let y = 2; y < h; y++) {
      const k = y * w + x;
      if (ground[k] !== 'i' || beck[k]) continue;
      for (const n of [k, ...around(m, k).slice(0, 2)]) if (!taken.has(n) && ground[n] !== 'w' && !beck[n]) taken.add(n);
      break;
    }
  }
  m.rocks = [...taken].sort((a, b) => a - b).map(n => [n, ROCK_LOADS]);
  for (const n of taken) chars[n] = '0';

  // The hall: level ground north of the river near the first ford.
  const seatBy = (x: number) => within(m, Math.max(0, river[x] - 5) * w + x + 1, 8).find(n => ground[n] === 'g' && !beck[n] && slopeAt(m, n) <= 1 && river[n % w] - Math.floor(n / w) >= 4) ?? -1;
  // Of four, the player's is one of the two in the middle, so there is a neighbour on each side.
  const first = seed & 1 ? 1 : 2;
  m.seats = four ? [first, ...[0, 1, 2, 3].filter(i => i !== first)].map(i => seatBy(spots[i])) : [seatBy(spots[0])];
  m.hall = m.seats[0];
  for (const seat of m.seats) if (seat >= 0) for (const n of within(m, seat, 4)) chars[n] = '0';
  m.trees = chars.join('');
  m.sum = checksum(m);
  return m;
}
/** By which a save knows the ground it was made on. */
export function checksum(m: DaleMap): number {
  let sum = 17;
  for (let k = 0; k < m.w * m.h; k++) sum = (Math.imul(sum, 31) + m.height[k] * 8 + m.ground[k].charCodeAt(0) + (m.ford[k] ? 2 : 0) + (m.beck[k] ? 4 : 0) + (m.trees[k] === '1' ? 1 : 0)) | 0;
  return sum;
}

/** Why a dale cannot be played, or null. Everything the first years need must be within reach of the hall. */
export function mapProblem(m: DaleMap): string | null {
  if (m.hall < 0) return 'no level ground for the hall';
  const near = within(m, m.hall, 16).filter(n => passable(m, n));
  const count = (f: (n: number) => boolean) => near.filter(f).length;
  if (count(n => (m.ground[n] === 'g' || m.ground[n] === 'm') && slopeAt(m, n) <= 1) < 90) return 'too little plough land';
  if (count(n => m.trees[n] === '1') < 40) return 'too few trees';
  if (count(n => m.ground[n] === 's') < 6) return 'no peat';
  if (!m.rocks.some(([n]) => distance(m, n, m.hall) <= 18)) return 'no stone';
  if (!within(m, m.hall, 9).some(n => m.beck[n] || m.ground[n] === 'w')) return 'no water';
  if (!m.ford.some(Boolean)) return 'no ford';
  // Both banks can be walked to.
  const seen = new Set([m.hall]);
  const queue = [m.hall];
  for (let i = 0; i < queue.length; i++) for (const n of around(m, queue[i])) if (!seen.has(n) && passable(m, n)) { seen.add(n); queue.push(n); }
  if (m.river.length) { if (!near.some(n => m.river[n % m.w] - Math.floor(n / m.w) < -3 && seen.has(n))) return 'the far bank cannot be reached'; }
  else {
    // Among many rivers the far bank is whatever is reached by a ford and not without one.
    const dry = new Set([m.hall]);
    const way = [m.hall];
    for (let i = 0; i < way.length; i++) for (const n of around(m, way[i])) if (!dry.has(n) && passable(m, n) && m.ground[n] !== 'w' && distance(m, n, m.hall) <= 16) { dry.add(n); way.push(n); }
    if (!near.some(n => m.ground[n] !== 'w' && seen.has(n) && !dry.has(n))) return 'the far bank cannot be reached';
  }
  if (near.filter(n => seen.has(n)).length < near.length * 0.9) return 'the ground is broken up';
  return null;
}

/** The dale for a seed and size: the first of the seed's grounds that can be played. */
export function buildMap(seed: string, size: MapSize): DaleMap {
  const { w, h } = MAP_DIMS[size];
  const first = seedFromString(`${seed}/${size}`);
  let last: DaleMap | null = null;
  const four = !!MAP_DIMS[size].seats;
  for (let i = 0; i < 60; i++) {
    last = make((first + Math.imul(i, 7919)) | 0, w, h, four);
    const at = last;
    if (at.seats.every(hall => mapProblem({ ...at, hall }) === null)) return last;
  }
  return last!;
}

const made = new Map<string, DaleMap>();
/** A maker's ground, kept: a map depends on nothing but its name, so remembering it changes no result. */
export function mapFor(seed: string, size: MapSize, maker: string | undefined): DaleMap {
  const name = maker ?? FIRST;
  // There is one Western Lakes, whatever dice are thrown on it.
  const key = size === 'lakes' ? `${name}/lakes` : `${name}/${seed}/${size}`;
  let m = made.get(key);
  if (!m) {
    m = { ...MAKERS[name].map(seed, size), maker: name };
    if (made.size > 6) made.clear();
    made.set(key, m);
  }
  return m;
}
/** The ground a game is played on. */
export const mapOf = (s: Pick<GameState, 'seed' | 'setup'>): DaleMap => mapFor(s.seed, s.setup.size, s.setup.maker);
