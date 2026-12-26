/** What stands where, the way a load goes along the roads, and the way a new road finds. All derived, never saved. */
import { around, within } from './lattice';
import { isWet, passable, type DaleMap } from './maps';
import { SLOPE_TICKS, STEP, STEP_MAX, TRACK_SLOPE, TRACK_STEP, WET_TICKS } from './rules';
import type { Building, Flag, GameState, Load, Road } from './types';

/** Ticks to walk from one node to the next along a road. Up or down cost alike. */
export function stepTicks(m: DaleMap, a: number, b: number, track = false): number {
  const climb = Math.abs(m.height[a] - m.height[b]);
  // A stoned track is quicker, eases the slopes and stands clear of the wet.
  if (track) return Math.min(STEP_MAX, TRACK_STEP + Math.max(0, climb - 1) * TRACK_SLOPE);
  return Math.min(STEP_MAX, STEP + Math.max(0, climb - 1) * SLOPE_TICKS) + (isWet(m, b) || isWet(m, a) ? WET_TICKS : 0);
}

export const pathTicks = (m: DaleMap, path: readonly number[], track = false) => path.reduce((t, n, i) => (i ? t + stepTicks(m, path[i - 1], n, track) : 0), 0);

export interface Occupied {
  flag: Map<number, Flag>;
  /** Roads by the nodes strictly between their flags. */
  road: Map<number, Road>;
  building: Map<number, Building>;
  /** Fields, by the farm that works them. */
  field: Map<number, Building>;
}

export function occupied(s: GameState): Occupied {
  const o: Occupied = { flag: new Map(), road: new Map(), building: new Map(), field: new Map() };
  for (const f of s.flags) o.flag.set(f.node, f);
  for (const r of s.roads) for (let i = 1; i < r.path.length - 1; i++) o.road.set(r.path[i], r);
  for (const b of s.buildings) {
    o.building.set(b.node, b);
    for (const n of b.fields) o.field.set(n, b);
  }
  return o;
}

/** The road network of one moment, with distances worked out as they are asked for. */
export interface Net {
  flag(id: number): Flag | undefined;
  building(id: number): Building | undefined;
  road(id: number): Road | undefined;
  roadsAt(flag: number): Road[];
  /** Ticks by road from each flag to this one; a flag with no way there is missing. */
  to(flag: number): Map<number, number>;
  /** The road a load at `from` takes next on its way to flag `to`. */
  next(from: number, to: number): Road | null;
  /** The road this load, lying at this flag, waits for: its own choice if it made one, else the shortest way. */
  way(from: number, l: Load): Road | null;
  /** A load as it is set down here: where a second road also leads nearer, it joins the shorter queue. */
  laid(from: number, l: Load): Load;
}

/** One to a house: with one between four, each wiped the others' and every tick worked them all out again. */
const kept = new Map<string, { key: string; dists: Map<number, Map<number, number>> }>();
export function network(s: GameState): Net {
  const flags = new Map(s.flags.map(f => [f.id, f]));
  const buildings = new Map(s.buildings.map(b => [b.id, b]));
  const roads = new Map(s.roads.map(r => [r.id, r]));
  const at = new Map<number, Road[]>(s.flags.map(f => [f.id, []]));
  for (const r of s.roads) {
    at.get(r.a)?.push(r);
    at.get(r.b)?.push(r);
  }
  // Distances depend on the paths alone, which only an order or a bridge changes, so they are kept from one call to the next.
  let key = '';
  for (const r of s.roads) key += `${r.id}:${r.len},`;
  let mine = kept.get(s.id);
  if (!mine || mine.key !== key) {
    if (!mine && kept.size > 7) kept.clear();
    kept.set(s.id, (mine = { key, dists: new Map() }));
  }
  const dists = mine.dists;
  const to = (flag: number) => {
    let d = dists.get(flag);
    if (d) return d;
    d = new Map([[flag, 0]]);
    // Flags by the tick they are reached at: every path is a small whole number long.
    const reached: number[][] = [[flag]];
    for (let v = 0; v < reached.length; v++) for (const f of reached[v] ?? []) {
      if (d.get(f) !== v) continue;
      for (const r of at.get(f) ?? []) {
        const o = r.a === f ? r.b : r.a;
        const w = v + r.len;
        if (w < (d.get(o) ?? Infinity)) { d.set(o, w); (reached[w] ??= []).push(o); }
      }
    }
    dists.set(flag, d);
    return d;
  };
  const other = (r: Road, f: number) => (r.a === f ? r.b : r.a);
  const net: Net = {
    flag: id => flags.get(id),
    building: id => buildings.get(id),
    road: id => roads.get(id),
    roadsAt: id => at.get(id) ?? [],
    to,
    next(from, target) {
      if (from === target) return null;
      const d = to(target);
      let best: Road | null = null;
      let bd = Infinity;
      for (const r of at.get(from) ?? []) {
        const v = d.get(r.a === from ? r.b : r.a);
        if (v !== undefined && (v + r.len < bd || (v + r.len === bd && best && r.id < best.id))) { best = r; bd = v + r.len; }
      }
      return best;
    },
    way(from, l) {
      const b = buildings.get(l.to);
      if (!b) return null;
      const r = l.via === undefined ? undefined : roads.get(l.via);
      if (r && (r.a === from || r.b === from)) {
        const d = to(b.flag);
        if ((d.get(other(r, from)) ?? Infinity) < (d.get(from) ?? 0)) return r;
      }
      return net.next(from, b.flag);
    },
    laid(from, l) {
      const plain = { g: l.g, to: l.to };
      const b = buildings.get(l.to);
      if (!s.setup.growth || !b || b.flag === from) return plain;
      const d = to(b.flag);
      const here = d.get(from);
      if (here === undefined) return plain;
      // Only roads that end nearer than this, so no load can ever go round in a ring.
      const ways = (at.get(from) ?? []).filter(r => (d.get(other(r, from)) ?? Infinity) < here);
      if (ways.length < 2) return plain;
      const queue = flags.get(from)!.goods.map(x => net.way(from, x)?.id);
      const cost = (r: Road) => d.get(other(r, from))! + r.len * (1 + queue.filter(q => q === r.id).length * (r.pony ? 1 : 2) + (r.c?.stuck ? 2 : 0));
      let best = ways[0];
      for (const r of ways) if (cost(r) < cost(best) || (cost(r) === cost(best) && r.id < best.id)) best = r;
      return best.id === net.next(from, b.flag)?.id ? plain : { ...plain, via: best.id };
    },
  };
  return net;
}

/** The nodes walked along the roads from one flag to another, or null when no road leads there. */
export function walkByRoad(net: Net, from: number, to: number): number[] | null {
  const start = net.flag(from);
  if (!start) return null;
  const out = [start.node];
  let at = from;
  for (let guard = 0; at !== to; guard++) {
    const r = net.next(at, to);
    if (!r || guard > 2000) return null;
    const p = r.a === at ? r.path : r.path.slice().reverse();
    for (let i = 1; i < p.length; i++) out.push(p[i]);
    at = r.a === at ? r.b : r.a;
  }
  return out;
}

/** Whether a flag may stand here: clear, dry enough, and not beside another. */
export function flagProblem(m: DaleMap, o: Occupied, node: number): string | null {
  if (node < 0 || node >= m.w * m.h) return 'Off the edge of the dale.';
  if (m.own && !m.own[node]) return 'That is not your land.';
  if (o.flag.has(node)) return 'There is a flag here already.';
  if (!passable(m, node)) return m.ground[node] === 'c' ? 'Too steep to stand on.' : 'The river is too deep here.';
  if (m.ground[node] === 'w') return 'Flags cannot stand in the ford.';
  if (o.building.has(node)) return 'A building stands here.';
  if (o.field.has(node)) return 'This is ploughed.';
  if (around(m, node).some(n => o.flag.has(n))) return 'Too close to another flag: leave a step between them.';
  return null;
}

/** Whether a road may run through this node between its two flags. */
export const roadCanPass = (m: DaleMap, o: Occupied, n: number) =>
  passable(m, n) && (!m.own || m.own[n]) && !o.flag.has(n) && !o.road.has(n) && !o.building.has(n) && !o.field.has(n);

/** Whether a road may end here: at a flag, or where one could be set (a road's middle included). */
export const roadCanEnd = (m: DaleMap, o: Occupied, n: number) => o.flag.has(n) || flagProblem(m, o, n) === null;

/**
 * The quickest way for a new road from `from` to the first node that `goal` accepts, or null. Used by the
 * screen's preview, the "nearest flag" button and the scripted player alike.
 */
export function findRoad(m: DaleMap, o: Occupied, from: number, goal: (n: number) => boolean, reach = 6000): number[] | null {
  if (!roadCanEnd(m, o, from)) return null;
  const cost = new Map([[from, 0]]);
  const back = new Map<number, number>();
  const buckets: number[][] = [[from]];
  const settled = new Set<number>();
  const beside = o.flag.has(from) ? [] : around(m, from);
  for (let c = 0; c < buckets.length && c < reach; c++) {
    for (const n of (buckets[c] ?? []).sort((a, b) => a - b)) {
      if (settled.has(n) || cost.get(n) !== c) continue;
      settled.add(n);
      if (n !== from) {
        if (goal(n) && roadCanEnd(m, o, n)) {
          const path = [n];
          for (let k = n; k !== from; ) { k = back.get(k)!; path.push(k); }
          // Two flags may not be neighbours, so a road is at least two steps long.
          if (path.length >= 3 && !(beside.includes(n) && !o.flag.has(n))) return path.reverse();
        }
        if (!roadCanPass(m, o, n)) continue;
      }
      for (const k of around(m, n)) {
        if (settled.has(k) || !(roadCanPass(m, o, k) || roadCanEnd(m, o, k))) continue;
        const v = c + stepTicks(m, n, k);
        if (v < (cost.get(k) ?? Infinity)) {
          cost.set(k, v);
          back.set(k, n);
          (buckets[v] ??= []).push(k);
        }
      }
    }
  }
  return null;
}

/** The way over open ground for somebody going out from a workplace: no water, no walls. */
export function walkOut(m: DaleMap, o: Occupied, from: number, to: number, reach: number): number[] | null {
  const back = new Map<number, number>([[from, -1]]);
  const queue = [from];
  const depth = new Map([[from, 0]]);
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i];
    if (n === to) {
      const path: number[] = [];
      for (let k = n; k !== -1; k = back.get(k)!) path.push(k);
      return path.reverse();
    }
    if (depth.get(n)! >= reach) continue;
    for (const k of around(m, n)) {
      if (back.has(k) || (k !== to && (!passable(m, k) || o.building.has(k)))) continue;
      back.set(k, n);
      depth.set(k, depth.get(n)! + 1);
      queue.push(k);
    }
  }
  return null;
}

/** Land within `r` steps that touches water: where a fisher stands. */
export const waterside = (m: DaleMap, node: number, r: number) =>
  within(m, node, r).filter(n => m.ground[n] !== 'w' && around(m, n).some(k => m.ground[k] === 'w'));
