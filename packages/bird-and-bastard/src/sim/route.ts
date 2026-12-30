/** What stands where, the way a load goes along the roads, and the way a new road finds. All derived, never saved. */
import { around, step, within } from './lattice';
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

/** What of one sort stands at a node. */
export interface Plot<T> {
  has(node: number): boolean;
  get(node: number): T | undefined;
}
export interface Occupied {
  flag: Plot<Flag>;
  /** Roads by the nodes strictly between their flags. */
  road: Plot<Road>;
  building: Plot<Building>;
  /** Fields, by the farm that works them. */
  field: Plot<Building>;
}

/** Where each of a list stands on the ground, by its place in the list. Never changed once made. */
class Stood {
  private constructor(private readonly at: Int32Array, private readonly marks: readonly unknown[]) {}
  static of<T>(list: readonly T[], size: number, mark: (x: T) => unknown, put: (x: T, on: (node: number) => void) => void): Stood {
    const at = new Int32Array(size).fill(-1);
    list.forEach((x, i) => put(x, n => { at[n] = i; }));
    return new Stood(at, list.map(mark));
  }
  /** Whether it is still true of this list: a path, a farm's fields and a node are never changed, only put away for others. */
  true<T>(list: readonly T[], size: number, mark: (x: T) => unknown): boolean {
    const n = list.length;
    if (n !== this.marks.length || size !== this.at.length) return false;
    for (let i = 0; i < n; i++) if (mark(list[i]) !== this.marks[i]) return false;
    return true;
  }
  plot<T>(list: readonly T[]): Plot<T> {
    const at = this.at;
    return { has: n => at[n] >= 0, get: n => { const i = at[n]; return i >= 0 ? list[i] : undefined; } };
  }
}
const flagAt = (f: Flag) => f.node;
const roadAt = (r: Road) => r.path;
const houseAt = (b: Building) => b.node;
const tilled = (b: Building) => b.fields;
/** One to a house, as with the ways below, and checked against the lists each time it is asked for. */
const stood = new Map<string, { flag: Stood; road: Stood; building: Stood; field: Stood }>();
export function occupied(s: Pick<GameState, 'id' | 'trees' | 'flags' | 'roads' | 'buildings'>): Occupied {
  const size = s.trees.length;
  const { flags, roads, buildings } = s;
  let k = stood.get(s.id);
  const was = k;
  if (!k) { if (stood.size > 7) stood.clear(); stood.set(s.id, (k = {} as NonNullable<typeof k>)); }
  if (!was?.flag.true(flags, size, flagAt)) k.flag = Stood.of(flags, size, flagAt, (f, on) => on(f.node));
  if (!was?.road.true(roads, size, roadAt)) k.road = Stood.of(roads, size, roadAt, (r, on) => { for (let i = 1; i < r.path.length - 1; i++) on(r.path[i]); });
  if (!was?.building.true(buildings, size, houseAt)) k.building = Stood.of(buildings, size, houseAt, (b, on) => on(b.node));
  if (!was?.field.true(buildings, size, tilled)) k.field = Stood.of(buildings, size, tilled, (b, on) => b.fields.forEach(on));
  return { flag: k.flag.plot(flags), road: k.road.plot(roads), building: k.building.plot(buildings), field: k.field.plot(buildings) };
}

/** Ticks by road from every flag to one of them. A flag with no way there is missing. */
export interface Ways {
  get(flag: number): number | undefined;
  has(flag: number): boolean;
}
/** The road network of one moment, with distances worked out as they are asked for. */
export interface Net {
  flag(id: number): Flag | undefined;
  building(id: number): Building | undefined;
  road(id: number): Road | undefined;
  roadsAt(flag: number): Road[];
  /** Ticks by road from each flag to this one; a flag with no way there is missing. */
  to(flag: number): Ways;
  /** The road a load at `from` takes next on its way to flag `to`. */
  next(from: number, to: number): Road | null;
  /** The road this load, lying at this flag, waits for: its own choice if it made one, else the shortest way. */
  way(from: number, l: Load): Road | null;
  /** A load as it is set down here: where a second road also leads nearer, it joins the shorter queue. */
  laid(from: number, l: Load): Load;
}

/** Where each id stands in its list. The lists of a dale are the same from tick to tick but when something is built, so this is kept. */
class Index {
  readonly ids: Int32Array;
  private readonly at: Int32Array;
  constructor(list: readonly { id: number }[]) {
    this.ids = Int32Array.from(list, x => x.id);
    let top = 0;
    for (const id of this.ids) if (id > top) top = id;
    this.at = new Int32Array(top + 1).fill(-1);
    for (let i = 0; i < list.length; i++) this.at[list[i].id] = i;
  }
  /** Whether it is still true of this list. */
  of(list: readonly { id: number }[]): boolean {
    const n = list.length;
    if (n !== this.ids.length) return false;
    for (let i = 0; i < n; i++) if (list[i].id !== this.ids[i]) return false;
    return true;
  }
  place(id: number): number { return id >= 0 && id < this.at.length ? this.at[id] : -1; }
}
const FAR = 0x7fffffff;
const UNASKED = -2;
/** The ways to one flag: how far each other flag is, and the road it takes first. */
class Towards implements Ways {
  private road: Int32Array | null = null;
  constructor(private readonly flags: Index, readonly ticks: Int32Array) {}
  get first(): Int32Array { return (this.road ??= new Int32Array(this.ticks.length).fill(UNASKED)); }
  get(flag: number): number | undefined { const i = this.flags.place(flag); return i < 0 || this.ticks[i] === FAR ? undefined : this.ticks[i]; }
  has(flag: number): boolean { const i = this.flags.place(flag); return i >= 0 && this.ticks[i] !== FAR; }
}
/** What the paths alone decide: which flag leads to which, and how far everything is. Only an order or a bridge changes it. */
class Paths {
  readonly flags: Index;
  readonly roads: Index;
  private readonly len: Int32Array;
  private readonly ends: Int32Array;
  /** The roads at the flag in place i are at[from[i]] to at[from[i + 1] - 1], by place and in the order of the list; far is the flag at the other end of each, and long how long it is. */
  private readonly from: Int32Array;
  private readonly at: Int32Array;
  private readonly far: Int32Array;
  private readonly long: Int32Array;
  private readonly longest: number;
  private readonly known = new Map<number, Towards>();
  constructor(s: Pick<GameState, 'flags' | 'roads'>, was: Paths | null = null) {
    this.flags = new Index(s.flags);
    this.roads = new Index(s.roads);
    const n = s.roads.length;
    this.len = new Int32Array(n);
    this.ends = new Int32Array(n * 2);
    this.from = new Int32Array(s.flags.length + 1);
    const place = new Int32Array(n * 2);
    let longest = 1;
    for (let i = 0; i < n; i++) {
      const r = s.roads[i];
      this.len[i] = r.len;
      if (r.len > longest) longest = r.len;
      this.ends[i * 2] = r.a;
      this.ends[i * 2 + 1] = r.b;
      for (const k of [0, 1]) { const f = (place[i * 2 + k] = this.flags.place(this.ends[i * 2 + k])); if (f >= 0) this.from[f + 1]++; }
    }
    for (let i = 0; i < s.flags.length; i++) this.from[i + 1] += this.from[i];
    this.longest = longest;
    const next = this.from.slice();
    this.at = new Int32Array(n * 2);
    this.far = new Int32Array(n * 2);
    this.long = new Int32Array(n * 2);
    for (let i = 0; i < n * 2; i++) if (place[i] >= 0) { const k = next[place[i]]++; this.at[k] = i >> 1; this.far[k] = place[i ^ 1]; this.long[k] = this.len[i >> 1]; }
    if (was) this.learn(was);
  }
  roadsAt(i: number): number[] { return Array.from(this.at.subarray(this.from[i], this.from[i + 1])); }
  of(s: Pick<GameState, 'flags' | 'roads'>): boolean {
    if (!this.flags.of(s.flags) || !this.roads.of(s.roads)) return false;
    for (let i = 0; i < s.roads.length; i++) { const r = s.roads[i]; if (r.len !== this.len[i] || r.a !== this.ends[i * 2] || r.b !== this.ends[i * 2 + 1]) return false; }
    return true;
  }
  to(flag: number): Towards {
    let d = this.recall(flag);
    if (d) return d;
    const ticks = new Int32Array(this.from.length - 1).fill(FAR);
    const start = this.flags.place(flag);
    if (start >= 0) {
      // Flags by the tick they are reached at, in a ring of ticks as long as the longest path: each is a small whole number long. A flag may stand in it more than once, and only the soonest counts.
      const ring = new Int32Array(this.longest + 1).fill(-1);
      const next = new Int32Array(this.at.length + 1);
      const who = new Int32Array(this.at.length + 1);
      let made = 1;
      let left = 1;
      ticks[start] = 0;
      who[0] = start;
      next[0] = -1;
      ring[0] = 0;
      for (let v = 0, slot = 0; left > 0; v++, slot = slot === this.longest ? 0 : slot + 1) {
        // Every path is at least a tick long, so nothing is added to the slot that is being read.
        for (let e = ring[slot]; e >= 0; e = next[e]) {
          left--;
          const f = who[e];
          if (ticks[f] !== v) continue;
          for (let j = this.from[f]; j < this.from[f + 1]; j++) {
            const o = this.far[j];
            const w = v + this.long[j];
            if (o < 0 || w >= ticks[o]) continue;
            ticks[o] = w;
            const at = w % (this.longest + 1);
            who[made] = o;
            next[made] = ring[at];
            ring[at] = made++;
            left++;
          }
        }
        ring[slot] = -1;
      }
    }
    d = new Towards(this.flags, ticks);
    this.known.set(flag, d);
    return d;
  }
  /**
   * What was known of the paths as they were, put right for the paths as they are. Laying, sharing out or stoning a path brings flags nearer and never takes one further off, so
   * only what lies about the change has to be asked again. If anything was taken up, or grew longer, nothing is carried over and it is all worked out as it is wanted.
   */
  private learn(was: Paths): void {
    if (!was.known.size && !was.past) return;
    const to = new Int32Array(was.flags.ids.length);
    for (let i = 0; i < to.length; i++) { to[i] = this.flags.place(was.flags.ids[i]); if (to[i] < 0) return; }
    const near = new Set<number>();
    const gone: number[] = [];
    for (let i = 0; i < was.len.length; i++) {
      const k = this.roads.place(was.roads.ids[i]);
      if (k < 0) { gone.push(i); continue; }
      if (this.ends[k * 2] !== was.ends[i * 2] || this.ends[k * 2 + 1] !== was.ends[i * 2 + 1] || this.len[k] > was.len[i]) return;
      if (this.len[k] < was.len[i]) near.add(this.flags.place(this.ends[k * 2])).add(this.flags.place(this.ends[k * 2 + 1]));
    }
    if (gone.length > 4) return;
    for (let k = 0; k < this.len.length; k++) if (was.roads.place(this.roads.ids[k]) < 0) near.add(this.flags.place(this.ends[k * 2])).add(this.flags.place(this.ends[k * 2 + 1]));
    // A path shared out between more flags is gone by its number, and there still.
    for (const i of gone) if ((this.to(was.ends[i * 2]).get(was.ends[i * 2 + 1]) ?? FAR) > was.len[i]) return;
    // Each is put right when it is asked for, from as few changes back as it was last known.
    this.past = { was, to, seeds: [...near].filter(f => f >= 0) };
    this.back = was.back + 1;
    if (this.back > 8) { for (let p: Paths | null = this; p; p = p.past?.was ?? null) for (const flag of p.known.keys()) this.recall(flag); this.past = null; this.back = 0; }
  }
  private past: { was: Paths; to: Int32Array; seeds: number[] } | null = null;
  private back = 0;
  /** What is known of the ways to a flag, put right for the paths as they are; nothing, if it was never asked. */
  private recall(flag: number): Towards | undefined {
    const mine = this.known.get(flag);
    if (mine || !this.past) return mine;
    const { was, to, seeds } = this.past;
    const d = was.recall(flag);
    if (d && this.flags.place(flag) >= 0) {
      const ticks = new Int32Array(this.from.length - 1).fill(FAR);
      for (let i = 0; i < to.length; i++) ticks[to[i]] = d.ticks[i];
      const queue = seeds.slice();
      for (let q = 0; q < queue.length; q++) {
        const f = queue[q];
        if (ticks[f] === FAR) continue;
        for (let j = this.from[f]; j < this.from[f + 1]; j++) {
          const o = this.far[j];
          const w = ticks[f] + this.long[j];
          if (o >= 0 && w < ticks[o]) { ticks[o] = w; queue.push(o); }
        }
      }
      const now = new Towards(this.flags, ticks);
      this.known.set(flag, now);
      return now;
    }
    return undefined;
  }
  /** The place of the road that a load at the flag in this place takes first, or -1: the nearest way, and of two alike the older road. */
  first(from: number, d: Towards): number {
    const first = d.first;
    if (first[from] !== UNASKED) return first[from];
    let best = -1;
    let bd = FAR;
    for (let j = this.from[from]; j < this.from[from + 1]; j++) {
      const v = this.far[j] < 0 ? FAR : d.ticks[this.far[j]];
      if (v === FAR) continue;
      const w = v + this.long[j];
      if (w < bd || (w === bd && this.roads.ids[this.at[j]] < this.roads.ids[best])) { best = this.at[j]; bd = w; }
    }
    return (first[from] = best);
  }
}
/** One to a house: with one between four, each wiped the others' and every tick worked them all out again. */
const kept = new Map<string, { paths: Paths; buildings: Index }>();
/** For the harness: everything that is only remembered, forgotten. */
export function forget(): void { kept.clear(); stood.clear(); }
export function network(s: GameState): Net {
  // Whatever is kept is checked against the lists each time, so it can only ever be what would have been made afresh.
  let mine = kept.get(s.id);
  if (!mine) {
    if (kept.size > 7) kept.clear();
    kept.set(s.id, (mine = { paths: new Paths(s), buildings: new Index(s.buildings) }));
  } else {
    if (!mine.paths.of(s)) mine.paths = new Paths(s, mine.paths);
    if (!mine.buildings.of(s.buildings)) mine.buildings = new Index(s.buildings);
  }
  const { paths, buildings: byId } = mine;
  const { flags, roads, buildings } = s;
  const flag = (id: number): Flag | undefined => flags[paths.flags.place(id)];
  const road = (id: number): Road | undefined => roads[paths.roads.place(id)];
  const building = (id: number): Building | undefined => buildings[byId.place(id)];
  const other = (r: Road, f: number) => (r.a === f ? r.b : r.a);
  const net: Net = {
    flag, building, road,
    roadsAt: id => { const i = paths.flags.place(id); return i < 0 ? [] : paths.roadsAt(i).map(k => roads[k]); },
    to: id => paths.to(id),
    next(from, target) {
      if (from === target) return null;
      const i = paths.flags.place(from);
      if (i < 0) return null;
      const k = paths.first(i, paths.to(target));
      return k < 0 ? null : roads[k];
    },
    way(from, l) {
      const b = building(l.to);
      if (!b) return null;
      const r = l.via === undefined ? undefined : road(l.via);
      if (r && (r.a === from || r.b === from)) {
        const d = paths.to(b.flag);
        if ((d.get(other(r, from)) ?? Infinity) < (d.get(from) ?? 0)) return r;
      }
      return net.next(from, b.flag);
    },
    laid(from, l) {
      const plain = { g: l.g, to: l.to };
      const b = building(l.to);
      if (!s.setup.growth || !b || b.flag === from) return plain;
      const d = paths.to(b.flag);
      const here = d.get(from);
      if (here === undefined) return plain;
      // Only roads that end nearer than this, so no load can ever go round in a ring.
      const ways = net.roadsAt(from).filter(r => (d.get(other(r, from)) ?? Infinity) < here);
      if (ways.length < 2) return plain;
      const queue = flag(from)!.goods.map(x => net.way(from, x)?.id);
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
  const size = m.w * m.h;
  if (paper.cost.length < size) { paper.cost = new Int32Array(size); paper.back = new Int32Array(size); paper.use = new Uint8Array(size); }
  const { cost, back, use } = paper;
  cost.fill(FAR, 0, size);
  use.fill(0, 0, size);
  cost[from] = 0;
  const buckets: (number[] | undefined)[] = [[from]];
  const beside = o.flag.has(from) ? [] : around(m, from);
  for (let c = 0; c < buckets.length && c < reach; c++) {
    const here = buckets[c];
    if (!here) continue;
    if (here.length > 1) here.sort((a, b) => a - b);
    for (let i = 0; i < here.length; i++) {
      const n = here[i];
      if (cost[n] !== c || (use[n] & DONE)) continue;
      use[n] |= DONE;
      if (n !== from) {
        if (goal(n) && roadCanEnd(m, o, n)) {
          const path = [n];
          for (let k = n; k !== from; ) { k = back[k]; path.push(k); }
          // Two flags may not be neighbours, so a road is at least two steps long.
          if (path.length >= 3 && !(beside.includes(n) && !o.flag.has(n))) return path.reverse();
        }
        if (!roadCanPass(m, o, n)) continue;
      }
      for (let dir = 0; dir < 6; dir++) {
        const k = step(m, n, dir);
        if (k < 0) continue;
        // Whether a path may go there at all is asked once for each place.
        if (!(use[k] & ASKED)) use[k] |= roadCanPass(m, o, k) || roadCanEnd(m, o, k) ? ASKED | FIT : ASKED;
        if ((use[k] & DONE) || !(use[k] & FIT)) continue;
        const v = c + stepTicks(m, n, k);
        if (v < cost[k]) {
          cost[k] = v;
          back[k] = n;
          (buckets[v] ??= []).push(k);
        }
      }
    }
  }
  return null;
}
/** What findRoad works on, kept so as not to be made again for every path. It holds nothing between one search and the next. */
const paper = { cost: new Int32Array(0), back: new Int32Array(0), use: new Uint8Array(0) };
const DONE = 1;
const ASKED = 2;
const FIT = 4;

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
