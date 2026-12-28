/** The ways a band goes: over open ground, by ford or bridge, never by deep water; and how far a watch sees. */
import { around, distance, step, within as near } from './lattice';
import { mapFor, passable, type DaleMap } from './maps';
import { groundOf, manorsOf } from './land';
import { CLIMB, FORD, PACE, SIGHT, SIGHT_HEIGHT_MOST, SIGHT_LEVEL, SKYLINE, SOFT, isTower, type Pace } from './warrules';
import type { Building, GameState } from './types';

/** The door of a building: what a band makes for. */
export const doorAt = (s: Pick<GameState, 'seed' | 'setup'>, b: Pick<Building, 'node'>): number => step(mapFor(s.seed, s.setup.size), b.node, 1);

/** The ground of the whole valley as it is walked today, with everybody's bridges and round everybody's walls. */
interface Field { m: DaleMap; walk: Uint8Array; key: string }
const fields = new Map<string, Field>();
export function fieldOf(s: GameState): Field {
  const all = s.realm ? [s, ...s.realm.houses.map(h => h.dale)] : [s];
  let key = `${s.seed}/${s.setup.size}/`;
  let sum = 7;
  for (const d of all) for (const b of d.buildings) { sum = (Math.imul(sum, 31) + b.node) | 0; if (b.kind === 'bridge' && b.up) key += `${b.node},`; }
  key += sum;
  let f = fields.get(key);
  if (!f) {
    const m = mapFor(s.seed, s.setup.size);
    // 0 cannot be walked, 1 can, 2 is soft, 3 is a ford, 4 has a wall on it.
    const walk = new Uint8Array(m.w * m.h);
    for (let n = 0; n < walk.length; n++) walk[n] = !passable(m, n) ? 0 : m.ground[n] === 'w' ? 3 : m.ground[n] === 's' || m.ground[n] === 'd' || m.beck[n] ? 2 : 1;
    for (const d of all) for (const b of d.buildings) { if (b.kind === 'bridge' && b.up) for (const n of b.span) walk[n] = 1; else walk[b.node] = 4; }
    f = { m, walk, key };
    if (fields.size > 6) fields.clear();
    fields.set(key, f);
  }
  return f;
}

const EXTRA = [0, 0, SOFT, FORD, 30] as const;
/** Ticks for a band from one node to the next. */
export function stride(f: Field, a: number, b: number, pace: Pace): number {
  const climb = Math.abs(f.m.height[a] - f.m.height[b]);
  return PACE[pace] + Math.min(4, Math.max(0, climb - 1)) * CLIMB + EXTRA[f.walk[b]];
}

/** Ticks from one node to every other, as far as `to` (or everywhere, without one), and the way back. */
export function spread(f: Field, from: number, pace: Pace, to = -1): { at: Int32Array; back: Int32Array } {
  const at = new Int32Array(f.m.w * f.m.h).fill(-1);
  const back = new Int32Array(at.length).fill(-1);
  const buckets: number[][] = [[from]];
  at[from] = 0;
  for (let c = 0; c < buckets.length; c++) for (const n of buckets[c] ?? []) {
    if (at[n] !== c) continue;
    if (n === to) return { at, back };
    for (const k of around(f.m, n)) {
      if (!f.walk[k]) continue;
      const v = c + stride(f, n, k, pace);
      if (at[k] < 0 || v < at[k]) { at[k] = v; back[k] = n; (buckets[v] ??= []).push(k); }
    }
  }
  return { at, back };
}
export function trace(back: Int32Array, to: number): number[] {
  const path = [to];
  while (back[path[path.length - 1]] >= 0) path.push(back[path[path.length - 1]]);
  return path.reverse();
}

export interface Way { path: number[]; ticks: number }
const ways = new Map<string, Way | null>();
/** The quickest way for a band, or null where there is none. Remembered; nothing may change the path it is given. */
export function wayFor(s: GameState, from: number, to: number, pace: Pace): Way | null {
  const f = fieldOf(s);
  const key = `${f.key}/${from}/${to}/${pace}`;
  let w = ways.get(key);
  if (w === undefined) {
    const { at, back } = spread(f, from, pace, to);
    w = at[to] < 0 ? null : { path: trace(back, to), ticks: at[to] };
    if (ways.size > 60) ways.clear();
    ways.set(key, w);
  }
  return w;
}
export function ticksOf(s: GameState, path: readonly number[], from: number, pace: Pace): number {
  const f = fieldOf(s);
  let t = 0;
  for (let i = from + 1; i < path.length; i++) t += stride(f, path[i - 1], path[i], pace);
  return t;
}

/** Where riders come down off the fell to reach a place: one of the ways there is, by a die from 0 to 99. */
export function overFell(s: GameState, to: number, die: number, pace: Pace): number {
  const f = fieldOf(s);
  const { at } = spread(f, to, pace);
  const x = to % f.m.w;
  const top: number[] = [];
  for (let i = 1; i < f.m.w - 1; i++) { const n = f.m.w + i; if (at[n] > 0 && Math.abs(i - x) <= 40) top.push(n); }
  if (!top.length) for (let i = 1; i < f.m.w - 1; i++) for (const n of [f.m.w + i, (f.m.h - 2) * f.m.w + i]) if (at[n] > 0) top.push(n);
  if (!top.length) return -1;
  top.sort((p, q) => at[p] - at[q] || p - q);
  return top[Math.floor((Math.min(12, top.length) * die) / 100)];
}

// ---------------------------------------------------------------------------------------------
// Watching.

/** A beacon with somebody on it. In time of trouble the watch does not come down with the rest. */
const lit = (s: GameState, b: Building) => b.kind === 'watch' && b.up && b.on && (b.staff > 0 || s.guard!.shut);
/** Whether there is a beacon to be lit at all. */
export const watching = (s: GameState): boolean => s.guard !== null && s.buildings.some(b => lit(s, b));
/** How far a beacon sees: by its own height above the valley, and the ground's. */
export const beaconSees = (m: DaleMap, b: Pick<Building, 'node' | 'level'>): number => SIGHT + (b.level - 1) * SIGHT_LEVEL + Math.min(SIGHT_HEIGHT_MOST, Math.floor(m.height[b.node] / 2));
/** Whether a dale's own people can see a node: on its land, from its beacons, or from the head of a tower. */
export function sees(s: GameState, node: number): boolean {
  if (!s.guard) return false;
  const l = manorsOf(s);
  if (!s.holds || s.holds.includes(l.of[node])) return true;
  return watched(s, node);
}
/** Whether a beacon or a tower sees a node. */
const watched = (s: GameState, node: number): boolean => {
  const m = mapFor(s.seed, s.setup.size);
  return s.buildings.some(b => (lit(s, b) && distance(m, b.node, node) <= beaconSees(m, b)) || (isTower(b) && distance(m, b.node, node) <= 10 + b.level * 2));
};
/** Whether a beacon sees men up on the fell top. They stand against the sky, so it is farther than it sees in the valley, and nobody else sees them at all, whoever's land it is. */
export const skyline = (s: GameState, node: number): boolean => {
  const m = mapFor(s.seed, s.setup.size);
  return !!s.guard && s.buildings.some(b => lit(s, b) && distance(m, b.node, node) <= beaconSees(m, b) + SKYLINE);
};
const seen = new Map<string, readonly boolean[]>();
export function sightOf(s: GameState): readonly boolean[] | null {
  if (!s.guard || !s.holds) return null;
  const m = mapFor(s.seed, s.setup.size);
  const eyes = s.buildings.filter(b => lit(s, b) || isTower(b)).map((b): [number, number] => [b.node, b.kind === 'watch' ? beaconSees(m, b) : 10 + b.level * 2]);
  const key = `${s.seed}/${s.setup.size}/${s.holds.join()}/${eyes.join('/')}`;
  let l = seen.get(key);
  if (!l) {
    const out = groundOf(s, s.holds).slice();
    for (const [n, r] of eyes) for (const k of near(m, n, r)) out[k] = true;
    l = out;
    if (seen.size > 8) seen.clear();
    seen.set(key, l);
  }
  return l;
}
/** The best a beacon would see from a node, for choosing where to build one. */
export const wouldSee = (s: GameState, node: number): number => beaconSees(mapFor(s.seed, s.setup.size), { node, level: 1 });
