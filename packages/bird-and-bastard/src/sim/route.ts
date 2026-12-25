/** What stands where, the way a load goes along the roads, and the way a new road finds. All derived, never saved. */
import { around, within } from './lattice';
import { isWet, passable, type DaleMap } from './maps';
import { SLOPE_TICKS, STEP, STEP_MAX, WET_TICKS } from './rules';
import type { Building, Flag, GameState, Road } from './types';

/** Ticks to walk from one node to the next along a road. Up or down cost alike. */
export function stepTicks(m: DaleMap, a: number, b: number): number {
  const climb = Math.abs(m.height[a] - m.height[b]);
  return Math.min(STEP_MAX, STEP + Math.max(0, climb - 1) * SLOPE_TICKS) + (isWet(m, b) || isWet(m, a) ? WET_TICKS : 0);
}

export const pathTicks = (m: DaleMap, path: readonly number[]) => path.reduce((t, n, i) => (i ? t + stepTicks(m, path[i - 1], n) : 0), 0);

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
}

export function network(s: GameState): Net {
  const flags = new Map(s.flags.map(f => [f.id, f]));
  const buildings = new Map(s.buildings.map(b => [b.id, b]));
  const roads = new Map(s.roads.map(r => [r.id, r]));
  const at = new Map<number, Road[]>(s.flags.map(f => [f.id, []]));
  for (const r of s.roads) {
    at.get(r.a)?.push(r);
    at.get(r.b)?.push(r);
  }
  const dists = new Map<number, Map<number, number>>();
  const to = (flag: number) => {
    let d = dists.get(flag);
    if (d) return d;
    d = new Map([[flag, 0]]);
    const open = new Set([flag]);
    while (open.size) {
      let best = -1;
      let bd = Infinity;
      for (const f of open) {
        const v = d.get(f)!;
        if (v < bd || (v === bd && f < best)) { best = f; bd = v; }
      }
      open.delete(best);
      for (const r of at.get(best) ?? []) {
        const o = r.a === best ? r.b : r.a;
        const v = bd + r.len;
        if (v < (d.get(o) ?? Infinity)) { d.set(o, v); open.add(o); }
      }
    }
    dists.set(flag, d);
    return d;
  };
  return {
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
  };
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
  passable(m, n) && !o.flag.has(n) && !o.road.has(n) && !o.building.has(n) && !o.field.has(n);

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
