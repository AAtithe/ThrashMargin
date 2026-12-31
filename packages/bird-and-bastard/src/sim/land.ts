/**
 * How the ground of four houses is divided. Every node belongs to one manor, worked out from the ground and never
 * saved: a manor is all that lies nearest its middle. Who holds each is in Realm.owner.
 */
import { LAKE_MANORS } from './lakes';
import { MAKERS, groundKey, makerName } from './makers';
import { around, distance, step } from './lattice';
import { mapOf, passable, slopeAt, type DaleMap } from './maps';
import { matchLand } from './rivalsdeal';
import { roll, seedFromString } from './rng';
import type { GameState } from './types';

export const WASTE = -1;
export const FREEHOLD = -2;

export interface Manor {
  id: number;
  name: string;
  /** Its middle, for the view to go to. */
  at: number;
  nodes: number[];
  /** Manors it borders. */
  beside: number[];
  /** Worth in pence, for the ground alone. */
  worth: number;
  /** How doubtful its holder's title is, 0 to 20: what a suit has to work with. */
  doubt: number;
  /** The seat that stands in it, or -1. */
  seat: number;
  /** At the start: a seat's number, or WASTE or FREEHOLD. */
  first: number;
  /** The chapter from which it can be gained, on the Western Lakes only. Missing, it is open from the first. */
  opens?: number;
}
export interface Land {
  manors: readonly Manor[];
  /** The manor of each node. -1 out at sea, which is nobody's. */
  of: readonly number[];
  /** In a match: who holds each at the start (rivalsdeal.ts). Missing where four houses could not be given land alike. */
  dealt?: readonly number[];
}

/** Names of western Cumberland and Furness, set down at random: this is not a map of where they are. */
const NAMES = ['Austhwaite', 'Muncaster', 'Millom', 'Dalton', 'Boot', 'Birker', 'Ulpha', 'Corney', 'Waberthwaite', 'Irton', 'Santon', 'Gosforth', 'Drigg', 'Bootle', 'Whicham', 'Thwaites', 'Whitbeck', 'Ponsonby', 'Calder', 'Haile', 'Wilton', 'Kinniside', 'Nether Wasdale', 'Wasdale Head', 'Miterdale', 'Seathwaite', 'Dunnerdale', 'Kirkby', 'Ireleth', 'Lowick', 'Torver', 'Blawith', 'Woodland', 'Subberthwaite', 'Egton', 'Hawkshead'];
/** What a node of each ground is worth, in quarter pence. */
const WORTH = { g: 9, m: 12, i: 4, f: 1, s: 5, c: 1, w: 0, d: 0 } as const;

const kept = new Map<string, Land>();
/** The manors of a ground. Remembered: they depend on nothing but its seed and size. */
export function manorsOf(s: Pick<GameState, 'seed' | 'setup'>): Land {
  const match = !!s.setup.rivals;
  const key = `${groundKey(s)}${match ? '/match' : ''}`;
  let l = kept.get(key);
  if (!l) {
    l = MAKERS[makerName(s.setup)].land(mapOf(s), s.setup.size, seedFromString(`${s.seed}/manors`));
    if (match) l = matchLand(l);
    if (kept.size > 6) kept.clear();
    kept.set(key, l);
  }
  return l;
}

const tides = new WeakMap<Land, readonly number[]>();
/** The manors with tidal water in them or at their edge: where a boat can lie, and a quay can stand (build.ts). None but on the Western Lakes. */
export function tidal(s: Pick<GameState, 'seed' | 'setup'>): readonly number[] {
  const l = manorsOf(s);
  let t = tides.get(l);
  if (!t) {
    const m = mapOf(s);
    t = m.salt ? l.manors.filter(x => x.nodes.some(n => m.salt![n] || around(m, n).some(k => m.salt![k]))).map(x => x.id) : [];
    tides.set(l, t);
  }
  return t;
}

export function divide(m: DaleMap, seed: number): Land {
  let r = seed;
  const die = (n: number) => { const x = roll(r, n); r = x.seed; return x.value; };
  // Down the valley: each seat has its own column, and two more lie between each pair, in three rows.
  const seats = m.seats.map((n, i) => ({ x: n % m.w, i })).sort((p, q) => p.x - q.x);
  const columns: { x: number; seat: number }[] = [];
  seats.forEach(({ x, i }, k) => {
    columns.push({ x, seat: i });
    const next = seats[k + 1]?.x;
    if (next !== undefined) for (const t of [3, 5]) columns.push({ x: x + Math.floor(((next - x) * t) / 8), seat: -1 });
  });
  columns.unshift({ x: 8, seat: -1 });
  columns.push({ x: m.w - 8, seat: -1 });
  const middles: { at: number; seat: number; first: number }[] = [];
  for (const c of columns) for (const row of [0, 1, 2]) {
    const home = c.seat >= 0 && row === 1;
    const x = home ? c.x : Math.max(2, Math.min(m.w - 3, c.x + (c.seat >= 0 ? 0 : die(7) - 3)));
    const y = home ? Math.floor(m.seats[c.seat] / m.w) + 3 : Math.max(2, Math.min(m.h - 3, m.river[x] + [-34, -2, 18][row] + (c.seat >= 0 ? 0 : die(7) - 3)));
    // Fell is waste. The valley floor has been somebody's since before anyone remembers.
    middles.push({ at: y * m.w + x, seat: home ? c.seat : -1, first: c.seat >= 0 ? c.seat : row === 1 ? FREEHOLD : row === 0 ? WASTE : die(2) ? WASTE : FREEHOLD });
  }
  const of: number[] = [];
  const nodes: number[][] = middles.map(() => []);
  for (let n = 0; n < m.w * m.h; n++) {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < middles.length; i++) {
      if (Math.abs((middles[i].at % m.w) - (n % m.w)) > 40) continue;
      const d = distance(m, middles[i].at, n);
      if (d < bd) { bd = d; best = i; }
    }
    of.push(best);
    nodes[best].push(n);
  }
  const beside = neighboursOf(m, of, middles.length);
  // The seats' own manors have the four first names; the rest are dealt out.
  const names = NAMES.slice(m.seats.length);
  const manors = middles.map((c, id): Manor => {
    return {
      id, name: c.seat >= 0 ? NAMES[c.seat] : names.length ? names.splice(die(names.length), 1)[0] : `Land ${id}`, at: c.at, nodes: nodes[id],
      beside: beside[id], worth: worthOf(m, nodes[id]), doubt: die(21), seat: c.seat, first: c.first,
    };
  });
  return { manors, of };
}

/** Which manors meet. */
function neighboursOf(m: DaleMap, of: readonly number[], count: number): number[][] {
  const beside = Array.from({ length: count }, () => new Set<number>());
  for (let n = 0; n < of.length; n++) for (const d of [0, 1, 2]) {
    const k = step(m, n, d);
    if (k >= 0 && of[k] !== of[n] && of[k] >= 0 && of[n] >= 0) { beside[of[n]].add(of[k]); beside[of[k]].add(of[n]); }
  }
  return beside.map(b => [...b].sort((p, q) => p - q));
}
const worthOf = (m: DaleMap, nodes: readonly number[]) => Math.floor(nodes.reduce((t, n) => t + (WORTH[m.ground[n]] + (slopeAt(m, n) <= 1 && m.ground[n] === 'g' ? 3 : 0)), 0) / 24) * 6;

/** How far out a manor's shore rights run: far enough for a quay and its boats. */
const OFFSHORE = 3;
/** The manors of the Western Lakes, by name and place (lakes.ts). Only how doubtful each title is goes by the dice. */
export function lakeLand(m: DaleMap, seed: number): Land {
  let r = seed;
  const seeds = LAKE_MANORS.flatMap((x, id) => x.at.map(([a, b]) => ({ id, x: a, y: b })));
  const near: number[] = m.ground.map((_, n) => (m.salt![n] ? 99 : 0));
  let edge = near.flatMap((v, n) => (v ? [] : [n]));
  for (let d = 1; d <= OFFSHORE; d++) { const next: number[] = []; for (const n of edge) for (const k of around(m, n)) if (near[k] > d) { near[k] = d; next.push(k); } edge = next; }
  const nodes: number[][] = LAKE_MANORS.map(() => []);
  const of = near.map((v, n) => {
    if (v > OFFSHORE) return -1;
    const y = Math.floor(n / m.w);
    const x = (n % m.w) + (y & 1) / 2;
    let best = 0;
    let bd = Infinity;
    for (const s of seeds) { const d = (s.x - x) * (s.x - x) * 4 + (s.y - y) * (s.y - y) * 3; if (d < bd) { bd = d; best = s.id; } }
    nodes[best].push(n);
    return best;
  });
  const beside = neighboursOf(m, of, LAKE_MANORS.length);
  return {
    of,
    manors: LAKE_MANORS.map((x, id): Manor => {
      const doubt = roll(r, 21);
      r = doubt.seed;
      // Its name stands at its middle, or as near as anybody can.
      const [a, b] = x.at[0];
      const off = (n: number) => distance(m, n, b * m.w + a);
      const at = nodes[id].filter(n => passable(m, n) && m.ground[n] !== 'w').reduce((p, n) => (off(n) < off(p) ? n : p));
      return { id, name: x.name, at: x.seat === undefined ? at : m.seats[x.seat], nodes: nodes[id], beside: beside[id], worth: worthOf(m, nodes[id]), doubt: doubt.value, seat: x.seat ?? -1, first: x.first === 'waste' ? WASTE : x.first === 'free' ? FREEHOLD : x.first, opens: x.opens };
    }),
  };
}

/** Which nodes a set of manors covers. */
const fields = new Map<string, readonly boolean[]>();
export function groundOf(s: Pick<GameState, 'seed' | 'setup'>, holds: readonly number[]): readonly boolean[] {
  const key = `${groundKey(s)}/${holds.join()}`;
  let g = fields.get(key);
  if (!g) {
    const has = new Set(holds);
    g = manorsOf(s).of.map(i => has.has(i));
    if (fields.size > 24) fields.clear();
    fields.set(key, g);
  }
  return g;
}

/** Nodes at the edge of a manor's land, for drawing where it ends. */
export const edgeOf = (m: DaleMap, l: Land, id: number) => l.manors[id].nodes.filter(n => around(m, n).some(k => l.of[k] !== id));
