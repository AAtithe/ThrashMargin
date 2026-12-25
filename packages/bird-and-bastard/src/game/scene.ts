/**
 * Draws the dale from the state: ground, roads, fields, buildings, trees and people, sorted by depth. It
 * only reads the state. Where people stand between two steps is worked out from the ticks they set off and
 * arrive, so movement is smooth at any speed.
 */
import { step } from '../sim/lattice';
import { manorsOf, WASTE, type Land } from '../sim/land';
import { HOUSES, dales } from '../sim/realm';
import { mapFor, slopeAt, type DaleMap } from '../sim/maps';
import { doorOf, fieldsFor, siteProblem } from '../sim/build';
import { landOf, raiseCost } from '../sim/growth';
import { cropOf } from '../sim/farm';
import { network, occupied, roadCanEnd, type Net } from '../sim/route';
import { roadLoad } from '../sim/why';
import { isHome } from '../sim/tick';
import { BRINGS, FLAG_CAP, GOODS, ROCK_LOADS, RULES, SEASON, seasonOf } from '../sim/rules';
import type { Building, GameState, Good, Kind, Road } from '../sim/types';
import { BUILD, Sketch, carrier, drawLoad, person, sheep, stream, tone, tree, wheel, type LoadArt } from './art';
import { GroundStore } from './groundStore';
import { Ground, TOP, TX, TY } from './ground';

export type View = 'dale' | 'load' | 'ground' | 'land';
export interface Camera { x: number; y: number; z: number }
/** What is chosen: yours, or a neighbour's when `house` says so. */
export type Picked = { type: 'building' | 'road' | 'flag' | 'manor'; id: number; house?: number } | null;
export interface Overlay {
  view: View;
  picked: Picked;
  /** Choosing a place for this building. */
  placing: Kind | null;
  /** Leading a road from this node; `way` is the way it would take. */
  from: number | null;
  way: number[] | null;
  hover: number | null;
}

export const LOAD_ART: Record<Good, LoadArt> = { timber: 'log', boards: 'boards', stone: 'stone', oats: 'sack', meal: 'sack', bread: 'bread', fish: 'fish', peat: 'peat',
  slate: 'slate', barley: 'barley', hay: 'hay', wool: 'fleece', hides: 'hide', ore: 'ore', charcoal: 'charcoal', malt: 'malt', web: 'web', cloth: 'cloth', leather: 'leather', iron: 'iron', dairy: 'dairy', meat: 'meat', ale: 'ale', tools: 'tools', arms: 'arms' };
export const ART: Record<Kind, string> = { hall: 'hall', cottage: 'cottage', woodcutter: 'woodcutter', coppice: 'coppice', sawpit: 'saw', quarry: 'quarry', farm: 'farm', mill: 'mill', bakehouse: 'bakehouse', peat: 'peat', fishery: 'fishery', store: 'barn',
  chapel: 'chapel', meadow: 'meadow', sheepfold: 'fold', vaccary: 'byre', malthouse: 'malthouse', brewhouse: 'brewhouse', weaver: 'weaver', bridge: 'bridgepost', fulling: 'fulling', tannery: 'tannery', slate: 'slate', ironpit: 'ironpit', charcoal: 'charcoal', bloomery: 'bloomery', smithy: 'smithy', stable: 'stable', market: 'cross', quay: 'quay' };
/** Room each drawing needs round its foot: half width, above, below. And its scale beside the people. */
const ROOM: Record<string, [number, number, number]> = { hall: [124, 118, 74], quarry: [70, 60, 40], fishery: [64, 60, 36], chapel: [112, 104, 66], slate: [70, 60, 40], quay: [74, 70, 44] };
const SCALE: Partial<Record<Kind, number>> = { hall: 0.92, farm: 0.92, quarry: 0.7, fishery: 0.72, store: 0.92, peat: 0.95, chapel: 0.6, slate: 0.7, vaccary: 0.86, sheepfold: 0.8, fulling: 0.86, bloomery: 0.86, charcoal: 0.8, ironpit: 0.85, quay: 0.72, market: 0.86, stable: 0.9 };
const COATS = ['#c0392b', '#2f6fd6', '#e0a526', '#3f9142', '#8e44ad'];
/** Where a chimney stands on each drawing, and how much it smokes. */
const SMOKE: Partial<Record<Kind, [number, number, number]>> = { cottage: [5, -24, 0.55], bakehouse: [12, -32, 0.95], hall: [26, -44, 0.8], farm: [-18, -36, 0.6], brewhouse: [-12, -32, 0.9], smithy: [-11, -30, 0.9], bloomery: [-17, -30, 1.2], charcoal: [-11, -18, 1.1], malthouse: [22, -24, 0.7] };
/** Those that smoke only while there is work in hand. */
const FIRED: ReadonlySet<Kind> = new Set<Kind>(['bakehouse', 'brewhouse', 'smithy', 'bloomery', 'charcoal', 'malthouse']);

const mark = { good: '#ffd83a', edge: '#1c2522', line: '#1b1713' };
/** The colour each holder's land is drawn in: yours, Pennington, Hudleston, the abbey. */
export const HOLDER: Record<number, string> = { 0: '#ffd83a', 1: '#c8553d', 2: '#4f86b5', 3: '#efe9da' };
/** The sides of a node's brick, by direction (lattice.ts). */
const SIDE = [[0.5, -0.5, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [-0.5, 0.5, 0, 0.5], [-0.5, -0.5, -0.5, 0.5], [-0.5, -0.5, 0, -0.5], [0, -0.5, 0.5, -0.5]] as const;
/** Sides laid end to end into bounds, and the steps of the bricks eased out of them. */
function joined(sides: readonly [number, number, number, number][]): [number, number][][] {
  const key = (x: number, y: number) => `${Math.round(x)}/${Math.round(y)}`;
  const at = new Map<string, number[]>();
  sides.forEach(([a, b, c, d], i) => { for (const k of [key(a, b), key(c, d)]) at.set(k, [...(at.get(k) ?? []), i]); });
  const used = new Set<number>();
  const follow = (from: string): [number, number][] => {
    const out: [number, number][] = [];
    for (let k = from; ; ) {
      const i = at.get(k)?.find(n => !used.has(n));
      if (i === undefined) return out;
      used.add(i);
      const [a, b, c, d] = sides[i];
      const next: [number, number] = key(a, b) === k ? [c, d] : [a, b];
      out.push(next);
      k = key(...next);
    }
  };
  const lines: [number, number][][] = [];
  for (let i = 0; i < sides.length; i++) {
    if (used.has(i)) continue;
    const [a, b] = sides[i];
    const on = follow(key(a, b));
    let line: [number, number][] = [...follow(key(a, b)).reverse(), [a, b], ...on];
    const ring = line.length > 3 && key(...line[0]) === key(...line[line.length - 1]);
    for (let pass = 0; pass < 5; pass++) line = line.map((q, n) => {
      const last = line.length - 1;
      if (!ring && (n === 0 || n === last)) return q;
      const p = line[n === 0 ? last - 1 : n - 1];
      const r = line[n === last ? 1 : n + 1];
      return [(p[0] + q[0] * 2 + r[0]) / 4, (p[1] + q[1] * 2 + r[1]) / 4];
    });
    lines.push(line);
  }
  return lines;
}
const smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
interface Sprite { c: HTMLCanvasElement; w: number; up: number; h: number; solid?: Uint8ClampedArray; line?: HTMLCanvasElement }

export class Scene {
  readonly map: DaleMap;
  readonly ground: Ground;
  readonly store: GroundStore;
  private readonly sprites = new Map<string, Sprite>();
  private wood: { of: string; at: { x: number; y: number; d: number; kind: 'oak' | 'ash' | 'birch' | 'thorn'; v: number; k: number }[] } = { of: '', at: [] };
  private sites: { key: string; at: [number, number][] } = { key: '', at: [] };
  private readonly flock: { x: number; y: number; d: number; f: number }[] = [];
  private marked = '';
  /** The network of the state last drawn: worked out once a state, not once a frame. */
  private nets: { of: GameState; all: { d: GameState; net: Net; house: number }[] } | null = null;
  private readonly spots = new Map<number, Scene['wood']['at'][number]>();
  private woods: { key: readonly unknown[]; trees: string } = { key: [], trees: '' };
  private readonly plots = new Map<number, Path2D>();
  private bounds: { key: string; lines: Map<number, Path2D> } = { key: '', lines: new Map() };

  constructor(seed: string, size: GameState['setup']['size']) {
    this.map = mapFor(seed, size);
    this.ground = new Ground(this.map);
    this.store = new GroundStore(this.ground, seed, size);
    const r = stream(404);
    const fell = this.map.ground.flatMap((g, n) => (g === 'i' || g === 'f' ? [n] : []));
    for (let i = 0; i < Math.min(60, fell.length / 12); i++) {
      const [x, y, d] = this.ground.at(fell[Math.floor(r() * fell.length)]);
      this.flock.push({ x: x + r() * 12, y, d, f: i % 2 });
    }
  }

  private sprite(key: string, w: number, up: number, down: number, draw: (g: CanvasRenderingContext2D) => void, res = 2.4): Sprite {
    let s = this.sprites.get(key);
    if (s) return s;
    const c = document.createElement('canvas');
    c.width = Math.ceil(w * 2 * res);
    c.height = Math.ceil((up + down) * res);
    const g = c.getContext('2d')!;
    g.scale(res, res);
    g.translate(w, up);
    draw(g);
    if (!key.startsWith('field')) edge(c, 0.6 * res);
    s = { c, w, up, h: up + down };
    if (this.sprites.size > 700) this.sprites.clear();
    this.sprites.set(key, s);
    return s;
  }

  /** Which of a drawing's points are the thing itself, and not its shadow. Read once. */
  private solid(p: Sprite): Uint8ClampedArray {
    return (p.solid ??= p.c.getContext('2d')!.getImageData(0, 0, p.c.width, p.c.height).data);
  }
  /** Whether a drawing covers this point, or stands within a finger's breadth of it. */
  private solidAt(p: Sprite, x: number, y: number): boolean {
    const px = this.solid(p);
    const k = p.c.width / (p.w * 2);
    for (const [dx, dy] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, 3], [3, -3], [-3, -3]]) {
      const i = Math.round((x + dx + p.w) * k);
      const j = Math.round((y + dy + p.up) * k);
      if (i >= 0 && j >= 0 && i < p.c.width && j < p.c.height && px[(j * p.c.width + i) * 4 + 3] > 190) return true;
    }
    return false;
  }
  /** The outline of a drawing, in yellow with a dark edge: what is chosen is drawn round, never through. */
  private outline(p: Sprite): HTMLCanvasElement {
    if (p.line) return p.line;
    const { width: w, height: h } = p.c;
    const px = this.solid(p);
    const flat = (colour: number[]): HTMLCanvasElement => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d')!;
      const d = g.createImageData(w, h);
      for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 190) { d.data[i] = colour[0]; d.data[i + 1] = colour[1]; d.data[i + 2] = colour[2]; d.data[i + 3] = 255; }
      g.putImageData(d, 0, 0);
      return c;
    };
    const out = document.createElement('canvas');
    out.width = w; out.height = h;
    const g = out.getContext('2d')!;
    const k = w / (p.w * 2);
    for (const [r, colour] of [[3.4, [28, 37, 34]], [2.5, [255, 216, 58]]] as [number, number[]][]) {
      const c = flat(colour);
      for (let a = 0; a < 20; a++) g.drawImage(c, Math.cos((a * Math.PI) / 10) * r * k, Math.sin((a * Math.PI) / 10) * r * k);
    }
    return (p.line = out);
  }

  /** The nearest mark to a point, when one is near enough to be meant: nobody hits a mark exactly. */
  snap(s: GameState, kind: Kind, x: number, y: number): number | null {
    let best: number | null = null;
    let bd = 46;
    for (const [n] of this.marks(s, kind)) {
      const [px, py] = this.ground.at(n);
      const d = Math.hypot(px - x, (py - y) * 1.4);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  private house(b: Building, season: number): Sprite {
    const art = ART[b.kind];
    const [w, up, down] = ROOM[art] ?? [80, 80, 44];
    const v = b.id % 24;
    // Each level is the same house a generation on: wattle and thatch, then stone, then slate, then limewash.
    const era = b.kind === 'market' ? 2 : b.level - 1;
    return this.sprite(`${art}/${era}/${v}/${season}`, w, up, down, g => BUILD[art](new Sketch(g, v * 13 + 3, season), era, v));
  }

  /** Trees are placed once for each state of the woods. */
  private trees(trees: string): Scene['wood']['at'] {
    if (this.wood.of === trees) return this.wood.at;
    const at: Scene['wood']['at'] = [];
    const m = this.map;
    for (let n = 0; n < trees.length; n++) {
      if (trees[n] !== '1') continue;
      const known = this.spots.get(n);
      if (known) { at.push(known); continue; }
      const r = stream(n * 17 + 3);
      const [x, y, d] = this.ground.at(n);
      const high = m.ground[n] === 'f';
      const p = r();
      const spot: (typeof at)[number] = { x: x + (r() - 0.5) * 15, y: y + (r() - 0.5) * 8, d: d + (r() - 0.5) * 6, kind: high ? 'thorn' : m.ground[n] === 'i' ? (p < 0.55 ? 'birch' : 'thorn') : p < 0.5 ? 'oak' : p < 0.76 ? 'ash' : p < 0.92 ? 'birch' : 'thorn', v: Math.floor(r() * 8), k: 0.8 + r() * 0.25 };
      this.spots.set(n, spot);
      at.push(spot);
    }
    this.wood = { of: trees, at };
    return at;
  }

  /** The woods as they stand: each house fells and plants on its own land, and keeps its own count. */
  private woodland(s: GameState): string {
    if (!s.realm) return s.trees;
    const key = [...dales(s).map(d => d.trees), s.realm.owner.join()];
    if (key.every((k, i) => k === this.woods.key[i])) return this.woods.trees;
    const trees = s.trees.split('');
    const l = manorsOf(s);
    s.realm.owner.forEach((o, id) => { if (o > 0) { const from = s.realm!.houses[o - 1].dale.trees; for (const n of l.manors[id].nodes) trees[n] = from[n]; } });
    this.woods = { key, trees: trees.join('') };
    return this.woods.trees;
  }

  /** Every house's dale with its paths, worked out once a state and not once a frame. */
  private all(s: GameState): { d: GameState; net: Net; house: number }[] {
    if (this.nets?.of !== s) {
      const old = this.nets?.all;
      this.nets = { of: s, all: dales(s).map((d, house) => (old?.[house]?.d === d ? old[house] : { d, net: network(d), house })) };
    }
    return this.nets.all;
  }

  /** A manor's ground, as one shape. */
  private plot(l: Land, id: number): Path2D {
    let p = this.plots.get(id);
    if (!p) {
      p = new Path2D();
      for (const n of l.manors[id].nodes) {
        const [x, y] = this.ground.flat(n);
        // Laid like bricks, each corner on the ground, so neighbours meet on any slope.
        [[-0.5, -0.5], [0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5], [-0.5, 0.5]].forEach(([i, j], k) => { const q = this.corner(x + i * TX, y + j * TY); if (k) p!.lineTo(...q); else p!.moveTo(...q); });
        p.closePath();
      }
      this.plots.set(id, p);
    }
    return p;
  }
  /** A point of the ground, as it is seen. */
  private corner(x: number, y: number): [number, number] {
    return [x, TOP + y - this.ground.heightAt(x, y)];
  }
  /** Where one holder's land meets another's: a line between every two nodes that differ. */
  private edges(s: GameState, l: Land): Map<number, Path2D> {
    const owner = s.realm!.owner;
    const key = owner.join();
    if (this.bounds.key === key) return this.bounds.lines;
    const lines = new Map<number, Path2D>();
    const sides = new Map<number, [number, number, number, number][]>();
    const m = this.map;
    for (let n = 0; n < l.of.length; n++) for (let d = 0; d < 6; d++) {
      const k = step(m, n, d);
      const o = owner[l.of[n]];
      if (k < 0 || o < 0 || owner[l.of[k]] === o) continue;
      let of = sides.get(o);
      if (!of) sides.set(o, (of = []));
      const [x, y] = this.ground.flat(n);
      // The side of the brick that faces that way: east and west whole, the four others half a top or bottom each.
      const [i0, j0, i1, j1] = SIDE[d];
      of.push([x + i0 * TX, y + j0 * TY, x + i1 * TX, y + j1 * TY]);
    }
    for (const [o, of] of sides) {
      const p = new Path2D();
      for (const line of joined(of)) line.forEach(([x, y], i) => { const q = this.corner(x, y); if (i) p.lineTo(...q); else p.moveTo(...q); });
      lines.set(o, p);
    }
    this.bounds = { key, lines };
    return lines;
  }

  /** The nearest node to a point on the picture. */
  nodeAt(x: number, y: number): number {
    let best = -1;
    let bd = 1e9;
    for (let n = 0; n < this.map.w * this.map.h; n++) {
      const [px, py] = this.ground.at(n);
      const d = (px - x) ** 2 + ((py - y) * 1.5) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /** What stands at a point on the picture: a building, a flag or a road. */
  pick(s: GameState, x: number, y: number): Picked {
    let best: Picked = null;
    const every = dales(s).map((d, house) => ({ d, tag: house ? { house } : {} }));
    const season = seasonOf(s.tick);
    // By the drawing itself: whatever of a building is under the finger, the nearest to the front first.
    let front = -1;
    for (const { d: dale, tag } of every) for (const b of dale.buildings) {
      const [px, py, depth] = this.ground.at(b.node);
      if (depth < front || Math.abs(px - x) > 130 || Math.abs(py - y) > 130) continue;
      const foot = b.up ? 0 : RULES[b.kind].size === 1 ? 18 : 28;
      const on = b.up ? this.solidAt(this.house(b, season), (x - px) / (SCALE[b.kind] ?? 1), (y - py) / (SCALE[b.kind] ?? 1)) : Math.hypot((px - x) / foot, (py - 6 - y) / (foot * 0.7)) < 1;
      if (on) { front = depth; best = { type: 'building', id: b.id, ...tag }; }
    }
    if (best) return best;
    let bd = 1;
    bd = 15;
    for (const f of s.flags) {
      const [px, py] = this.ground.at(f.node);
      const d = Math.hypot(px - x, py - 6 - y);
      if (d < bd) { bd = d; best = { type: 'flag', id: f.id }; }
    }
    if (best) return best;
    bd = 14;
    for (const r of s.roads) for (let i = 1; i < r.path.length; i++) for (const t of [0, 0.5, 1]) {
      const [px, py] = this.ground.between(r.path[i - 1], r.path[i], t);
      const d = Math.hypot(px - x, py - y);
      if (d < bd) { bd = d; best = { type: 'road', id: r.id }; }
    }
    return best;
  }

  /** Every node that would take this building, or how big a building each would take. */
  private marks(s: GameState, kind: Kind | null): [number, number][] {
    const land = landOf(s);
    const key = `${kind}/${land.bridge?.size ?? 0}/${s.orders}/${s.buildings.length}/${s.trees === this.marked ? 1 : s.tick}/${s.holds?.join() ?? ''}`;
    this.marked = s.trees;
    if (this.sites.key === key) return this.sites.at;
    const o = occupied(s);
    const at: [number, number][] = [];
    for (let n = 0; n < this.map.w * this.map.h; n++) {
      if (kind) { if (siteProblem(land, o, s, kind, n) === null) at.push([n, RULES[kind].size]); }
      else if (slopeAt(this.map, n) <= 3) {
        const size = siteProblem(land, o, s, 'cottage', n) !== null ? 0 : siteProblem(land, o, s, 'store', n) !== null ? 1 : siteProblem(land, o, s, 'hall', n) !== null ? 2 : 3;
        if (size) at.push([n, size]);
      }
    }
    this.sites = { key, at };
    return at;
  }

  private trace(g: CanvasRenderingContext2D, path: readonly number[]): void {
    g.beginPath();
    path.forEach((n, i) => {
      if (!i) { const [x, y] = this.ground.at(n); g.moveTo(x, y); return; }
      for (const t of [0.34, 0.67, 1]) { const [x, y] = this.ground.between(path[i - 1], n, t); g.lineTo(x, y); }
    });
  }

  /**
   * One frame. `clock` is the tick with its fraction, `t` the seconds for wind and water, which stand still
   * when the player has turned motion off.
   */
  draw(g: CanvasRenderingContext2D, s: GameState, cam: Camera, width: number, height: number, dpr: number, clock: number, t: number, over: Overlay): void {
    const season = seasonOf(s.tick);
    const L = cam.x;
    const T = cam.y;
    const R = cam.x + width / cam.z;
    const B = cam.y + height / cam.z;
    g.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, -cam.x * dpr * cam.z, -cam.y * dpr * cam.z);
    g.fillStyle = season === 3 ? '#cfdbe0' : '#5f9c36';
    g.fillRect(L, T, R - L, B - T);
    g.imageSmoothingQuality = 'high';
    this.store.draw(g, season, L, T, R, B);
    const seen = (x: number, y: number, m = 130) => x > L - m && x < R + m && y > T - m * 0.6 && y < B + m;
    const all = this.all(s);
    const net = all[0].net;
    const land = s.realm ? manorsOf(s) : null;

    // Fields: ridge and furrow, in the state each has reached.
    for (const { d: dale } of all) for (const b of dale.buildings) b.fields.forEach((n, i) => {
      const [x, y] = this.ground.at(n);
      if (!seen(x, y)) return;
      const into = (s.tick % SEASON) / SEASON;
      const crop = cropOf(b, dale.harvest);
      const kind = !b.up ? 'turf' : season === 0 ? (i < b.sown ? (into > 0.75 ? 'shoot' : 'plough') : 'stubble') : i >= b.sown ? 'fallow' : season === 1 ? 'green' : season === 2 ? (crop && i < Math.floor((b.reaped * b.sown) / crop) ? 'stubble' : 'gold') : 'stubble';
      const f = this.sprite(`field/${kind}/${i % 3}/${season === 3 ? 1 : 0}`, 24, 18, 18, q => field(q, kind, i % 3, season === 3));
      g.drawImage(f.c, x - f.w, y - f.up, f.w * 2, f.h);
    });

    for (const { d: dale } of all) for (const b of dale.buildings) if (b.kind === 'bridge' && b.up) { const [x, y] = this.ground.at(b.node); if (seen(x, y, 160)) this.deck(g, b); }

    // Roads: trodden earth, worn wider where the traffic is.
    const inView = (r: Road) => r.path.some(n => seen(...(this.ground.at(n).slice(0, 2) as [number, number]), 40));
    const near = all.flatMap(({ d: dale, net: ways, house }) => dale.roads.filter(inView).map(r => ({ r, ways, house, dale })));
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const mud = season === 3 ? ['#7d7466', '#d8d2c0', '#a89f8c'] : ['#5a3f1e', '#c79a56', '#a17a3e'];
    for (const [w, c, a] of [[6.4, mud[0], 1], [4.6, mud[1], 1], [1, mud[2], 1]] as [number, string, number][]) {
      g.lineWidth = w;
      g.strokeStyle = c;
      g.globalAlpha = a;
      for (const { r } of near) { this.trace(g, r.path); g.stroke(); }
    }
    g.globalAlpha = 1;
    // Tracks: stone laid over the earth, with a kerb.
    for (const [w, c, dash] of [[6.8, '#2e2b26', []], [5, season === 3 ? '#e6e8e6' : '#c9c6ba', []], [5, '#77736a', [0.9, 3.4]]] as [number, string, number[]][]) {
      g.lineWidth = w;
      g.strokeStyle = c;
      g.setLineDash(dash);
      g.lineCap = dash.length ? 'butt' : 'round';
      for (const { r } of near) if (r.track) { this.trace(g, r.path); g.stroke(); }
    }
    g.setLineDash([]);
    g.lineCap = 'round';
    if (over.view === 'load') for (const { r, ways, dale } of near) {
      // Never by colour alone: the band widens with the load, and a full road is broken by dark bars.
      const l = roadLoad(dale, r, ways);
      this.trace(g, r.path);
      g.lineWidth = 5 + l.share * 0.08 + (l.level === 'full' ? 4 : 0);
      g.strokeStyle = l.level === 'full' ? '#c8452f' : l.level === 'busy' ? '#e2b61f' : '#3f8f8a';
      g.globalAlpha = 0.9;
      g.stroke();
      if (l.level === 'full') { g.setLineDash([3, 9]); g.strokeStyle = '#2a0f0a'; g.lineWidth = 5; g.stroke(); g.setLineDash([]); }
      g.globalAlpha = 1;
    }
    if (over.picked?.type === 'road') {
      const r = net.road(over.picked.id);
      if (r) { this.trace(g, r.path); g.lineWidth = 3; g.strokeStyle = mark.good; g.stroke(); }
    }

    // Everything that stands up, back to front.
    const faded = over.view !== 'dale' || over.placing !== null || over.from !== null;
    const things: { d: number; draw: () => void }[] = [];
    const add = (d: number, draw: () => void) => things.push({ d, draw });
    const trees = this.trees(this.woodland(s));
    for (const tr of trees) if (seen(tr.x, tr.y, 60)) add(tr.d, () => {
      const p = this.sprite(`${tr.kind}/${tr.v}/${season}`, 40, 58, 10, q => tree(q, tr.kind, tr.v + 3, season));
      if (faded) g.globalAlpha = 0.5;
      g.drawImage(p.c, tr.x - p.w * tr.k, tr.y - p.up * tr.k, p.w * 2 * tr.k, p.h * tr.k);
      g.globalAlpha = 1;
    });
    for (const { d: dale } of all) for (const [n, due] of dale.saplings) {
      const [x, y, d] = this.ground.at(n);
      if (seen(x, y, 40)) add(d, () => { const k = 0.3 + 0.5 * (1 - Math.max(0, due - s.tick) / 2400); const p = this.sprite(`birch/${n % 8}/${season}`, 40, 58, 10, q => tree(q, 'birch', (n % 8) + 3, season)); g.drawImage(p.c, x - p.w * k, y - p.up * k, p.w * 2 * k, p.h * k); });
    }
    for (const { d: dale, house } of all) for (const [n, left] of dale.rocks) {
      // Each house has its own count of the stone on its own land; what nobody holds is as it was, in yours.
      if (land && Math.max(0, s.realm!.owner[land.of[n]]) !== house) continue;
      const [x, y, d] = this.ground.at(n);
      if (seen(x, y, 60)) add(d, () => { const k = Math.ceil((left / ROCK_LOADS) * 3); const p = this.sprite(`rock/${n % 5}/${k}`, 22, 24, 12, q => outcrop(q, n % 5, k)); g.drawImage(p.c, x - p.w, y - p.up, p.w * 2, p.h); });
    }
    for (const a of this.flock) if (seen(a.x, a.y, 20)) add(a.d, () => sheep(g, a.x, a.y, a.f));

    const chosen = (type: string, id: number, house: number) => over.picked?.type === type && over.picked.id === id && (over.picked.house ?? 0) === house;
    for (const { d: dale, house } of all) for (const b of dale.buildings) {
      const [x, y, d] = this.ground.at(b.node);
      if (!seen(x, y, 150)) continue;
      add(d + 1, () => {
        const p = this.house(b, season);
        const k = SCALE[b.kind] ?? 1;
        const picked = chosen('building', b.id, house);
        if (picked && b.up) g.drawImage(this.outline(p), x - p.w * k, y - p.up * k, p.w * 2 * k, p.h * k);
        if (faded && !picked) g.globalAlpha = 0.62;
        if (b.up) g.drawImage(p.c, x - p.w * k, y - p.up * k, p.w * 2 * k, p.h * k);
        else site(g, x, y, b, p, k);
        g.globalAlpha = 1;
        if (b.pile) works(g, x, y, b);
        if (b.kind === 'mill' && b.up) wheel(g, x - 25, y - 3, 12, b.sown === 1 && b.staff > 0 ? t * 1.4 : 0.3);
        if (b.kind === 'farm' && b.up && b.staff > 0 && (season === 0 || season === 2)) for (let i = 0; i < b.staff; i++) {
          const n = b.fields[Math.min(b.fields.length - 1, (season === 0 ? b.sown : b.reaped) % b.fields.length)];
          const [fx, fy] = this.ground.at(n);
          person(g, { x: fx + i * 9 - 5, y: fy + 4, dir: i ? -1 : 1, phase: 1 + Math.sin(t * 3 + i), tool: season === 2 ? 'scythe' : null, coat: COATS[(b.id + i) % 5], hood: COATS[(b.id + i + 2) % 5] });
        }
        if (picked && !b.up) ring(g, x, y, RULES[b.kind].size === 1 ? 24 : 38, cam.z);
      });
    }
    for (const { d: dale, house } of all) for (const f of dale.flags) {
      const [x, y, d] = this.ground.at(f.node);
      if (seen(x, y, 40)) add(d + 2, () => { stoop(g, x, y, f.goods.map(l => LOAD_ART[l.g]), t + f.id); if (chosen('flag', f.id, house)) ring(g, x, y, 13, cam.z); });
    }

    // People. Carriers are held up in size as the view pulls back, so the network can always be read.
    const size = Math.max(1.22, 1.36 / Math.sqrt(cam.z));
    const along = (path: readonly number[], i: number, j: number, t0: number, t1: number): [number, number, number, number] => {
      const k = Math.max(0, Math.min(1, (clock - t0) / Math.max(1, t1 - t0)));
      const p = this.ground.between(path[i], path[j], k);
      const [ax] = this.ground.flat(path[i]);
      const [bx] = this.ground.flat(path[j]);
      return [p[0], p[1], p[2], bx < ax ? -1 : 1];
    };
    for (const { r } of near) {
      const c = r.c;
      if (!c) continue;
      const going = c.i !== c.to;
      const [x, y, d, dir] = along(r.path, c.i, going ? c.i + Math.sign(c.to - c.i) : c.i, c.t0, c.t1);
      if (!seen(x, y, 40)) continue;
      const resting = !going && !c.load && !r.pony;
      add(d + 3, () => carrier(g, x, y, dir, going ? clock * 0.8 : 0, c.load && LOAD_ART[c.load.g], { k: size, idle: resting ? 1 : 0, hood: COATS[r.id % 5], ponyLoads: r.pony ? [c.load && LOAD_ART[c.load.g], c.second && LOAD_ART[c.second.g]] : null }));
    }
    for (const { d: dale, net: ways } of all) for (const w of dale.walkers) {
      const last = w.i >= w.path.length - 1;
      const [x, y, d, dir] = along(w.path, w.i, w.act || last ? w.i : w.i + 1, w.t0, w.t1);
      if (!seen(x, y, 40)) continue;
      const b = ways.building(w.to);
      const good = w.role === 'back' && b ? BRINGS[b.kind]?.[b.turn] ?? RULES[b.kind].gives : null;
      const phase = w.act ? Math.sin(t * 5) * 0.8 : clock * 0.8;
      add(d + 3, () => person(g, { x, y, dir, phase, k: size * 0.95, coat: COATS[w.id % 5], hood: COATS[(w.id + 2) % 5], gown: w.id % 3 === 0 && w.role !== 'out' && w.role !== 'back' ? 1 : 0, load: good ? LOAD_ART[good] : null }));
    }
    things.sort((p, q) => p.d - q.d);
    for (const th of things) th.draw();

    for (const { d: dale } of all) for (const b of dale.buildings) {
      const m = SMOKE[b.kind];
      if (!m || !b.up || (b.kind === 'cottage' && !isHome(b)) || (FIRED.has(b.kind) && b.sown !== 1)) continue;
      const [x, y] = this.ground.at(b.node);
      if (seen(x, y)) smoke(g, x + m[0], y + m[1], t + b.id * 3, m[2]);
    }

    if (land) this.bound(g, s, land, over, cam.z, seen);

    // What the player is choosing.
    if (over.placing || over.view === 'ground') for (const [n, sz] of this.marks(s, over.placing)) {
      const [x, y] = this.ground.at(n);
      if (!seen(x, y, 10)) continue;
      if (n === over.hover) continue;
      // A disc lying on the ground, wider for a larger building; in the ground view a wide one has a ring as well.
      const q = sz === 3 ? 8 : sz === 2 ? 6 : 4;
      g.fillStyle = 'rgba(255,253,242,.8)';
      g.strokeStyle = 'rgba(28,37,34,.75)';
      g.lineWidth = 0.9;
      g.beginPath(); g.ellipse(x, y, q, q * 0.58, 0, 0, 7); g.fill(); g.stroke();
      if (sz === 3) { g.beginPath(); g.ellipse(x, y, q * 0.5, q * 0.29, 0, 0, 7); g.stroke(); }
    }
    if (over.placing && over.hover !== null) {
      const ok = this.marks(s, over.placing).some(k => k[0] === over.hover);
      const [x, y] = this.ground.at(over.hover);
      if (ok) {
        // What it will take: the plot, the fields a farm would plough, and the flag at its door.
        const m = landOf(s);
        const door = doorOf(m, over.hover);
        if (over.placing === 'farm') for (const n of fieldsFor(m, occupied(s), s, over.hover)) {
          const [fx, fy] = this.ground.at(n);
          const f = this.sprite(`field/plough/0/${season === 3 ? 1 : 0}`, 24, 18, 18, q => field(q, 'plough', 0, season === 3));
          g.globalAlpha = 0.75; g.drawImage(f.c, fx - f.w, fy - f.up, f.w * 2, f.h); g.globalAlpha = 1;
        }
        const half = RULES[over.placing].size === 1 ? 24 : over.placing === 'chapel' ? 46 : 38;
        g.fillStyle = 'rgba(255,216,58,.38)'; g.strokeStyle = mark.edge; g.lineWidth = 1.2;
        g.beginPath(); g.ellipse(x, y, half, half * 0.52, 0, 0, 7); g.fill(); g.stroke();
        if (door >= 0) { const [dx, dy] = this.ground.at(door); stoop(g, dx, dy, [], t); }
        const p = this.sprite(`${ART[over.placing]}/1/${season}`, ...(ROOM[ART[over.placing]] ?? [80, 80, 44]) as [number, number, number], q => BUILD[ART[over.placing!]](new Sketch(q, 16, season), over.placing === 'market' ? 2 : 0, 1));
        const k = SCALE[over.placing] ?? 1;
        g.drawImage(this.outline(p), x - p.w * k, y - p.up * k, p.w * 2 * k, p.h * k);
        g.globalAlpha = 0.92;
        g.drawImage(p.c, x - p.w * k, y - p.up * k, p.w * 2 * k, p.h * k);
        g.globalAlpha = 1;
      } else { g.strokeStyle = '#a3372a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 6, y - 4); g.lineTo(x + 6, y + 4); g.moveTo(x + 6, y - 4); g.lineTo(x - 6, y + 4); g.stroke(); }
    }
    if (over.from !== null) {
      const o = occupied(s);
      const [x, y] = this.ground.at(over.from);
      for (const f of s.flags) if (f.node !== over.from) { const [fx, fy] = this.ground.at(f.node); if (seen(fx, fy, 10)) ring(g, fx, fy, 10, cam.z, 0.7); }
      if (over.way) {
        this.trace(g, over.way);
        g.lineWidth = 6; g.strokeStyle = mark.edge; g.stroke();
        g.lineWidth = 3.4; g.strokeStyle = mark.good; g.stroke();
      } else if (over.hover !== null && !roadCanEnd(landOf(s), o, over.hover)) {
        const [hx, hy] = this.ground.at(over.hover);
        g.strokeStyle = '#a3372a'; g.lineWidth = 2; g.beginPath(); g.moveTo(hx - 5, hy - 3); g.lineTo(hx + 5, hy + 3); g.moveTo(hx + 5, hy - 3); g.lineTo(hx - 5, hy + 3); g.stroke();
      }
      ring(g, x, y, 13, cam.z);
    }
  }

  /** Whose land is whose. Your own bounds always show; the land view shows every holder's, named as well as coloured. */
  private bound(g: CanvasRenderingContext2D, s: GameState, l: Land, over: Overlay, z: number, seen: (x: number, y: number, m?: number) => boolean): void {
    const owner = s.realm!.owner;
    const whole = over.view === 'land';
    const lines = this.edges(s, l);
    g.lineCap = 'round';
    if (whole) for (const m of l.manors) {
      const o = owner[m.id];
      g.globalAlpha = o === 0 ? 0.24 : o > 0 ? 0.3 : 0.12;
      g.fillStyle = HOLDER[o] ?? '#8c8c80';
      g.fill(this.plot(l, m.id));
    }
    // Yours last, so that it lies over a neighbour's where the two meet.
    for (const [o, line] of [...lines].sort((p, q) => q[0] - p[0])) {
      if (!whole && o !== 0) continue;
      g.globalAlpha = 1;
      for (const [w, c] of [[whole ? 5 : 3, mark.edge], [whole ? 2.8 : 1.5, HOLDER[o]]] as [number, string][]) { g.lineWidth = w / Math.sqrt(z); g.strokeStyle = c; g.stroke(line); }
    }
    g.globalAlpha = 1;
    if (over.picked?.type === 'manor') {
      g.globalAlpha = 0.3; g.fillStyle = '#ffffff'; g.fill(this.plot(l, over.picked.id)); g.globalAlpha = 1;
    }
    if (!whole) return;
    const size = Math.min(26, 13 / z);
    g.textAlign = 'center';
    g.lineJoin = 'round';
    for (const m of l.manors) {
      const [x, y] = this.ground.at(m.at);
      if (!seen(x, y, 60)) continue;
      const o = owner[m.id];
      const sale = s.realm!.sale.some(q => q.manor === m.id);
      const who = o === 0 ? 'Yours' : o > 0 ? HOUSES.find(h => h.key === s.realm!.houses[o - 1].key)!.name : o === WASTE ? 'Waste' : sale ? 'For sale' : 'Freehold';
      [[m.name, size, '700'], [who, size * 0.86, '500']].forEach(([text, px, weight], i) => {
        g.font = `${weight} ${px}px "Alegreya Sans", sans-serif`;
        g.lineWidth = size * 0.28;
        g.strokeStyle = 'rgba(28,37,34,.85)';
        g.strokeText(text as string, x, y + i * size * 1.05);
        g.fillStyle = i ? '#f1e6b8' : '#fffdf2';
        g.fillText(text as string, x, y + i * size * 1.05);
      });
    }
  }

  /** A bridge's deck, bank to bank over the water it spans: planks at first, then dressed stone with a parapet. */
  private deck(g: CanvasRenderingContext2D, b: Building): void {
    const m = this.map;
    const step = b.span.length && b.span[0] < b.node ? -m.w : m.w;
    const ends = [b.span[0] - step, ...b.span, b.span[b.span.length - 1] + step].map(n => this.ground.at(n));
    const [ax, ay] = ends[0];
    const [bx, by] = ends[ends.length - 1];
    const stone = b.level > 1;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const [ux, uy] = [(bx - ax) / len, (by - ay) / len];
    const [px, py] = [-uy * 8, ux * 8];
    const rise = (k: number) => Math.sin(k * Math.PI) * 5;
    const at = (k: number, side: number): [number, number] => [ax + (bx - ax) * k + px * side, ay + (by - ay) * k + py * side - rise(k)];
    const strip = (dx: number, dy: number) => { g.beginPath(); for (let i = 0; i <= 12; i++) { const [x, y] = at(i / 12, -1); g.lineTo(x + dx, y + dy); } for (let i = 12; i >= 0; i--) { const [x, y] = at(i / 12, 1); g.lineTo(x + dx, y + dy); } g.closePath(); };
    strip(4, 6); g.fillStyle = 'rgba(24,34,40,.4)'; g.fill();
    strip(0, 0); g.fillStyle = stone ? '#a9a595' : '#8a7250'; g.fill();
    g.lineWidth = 0.6; g.strokeStyle = stone ? 'rgba(50,50,44,.45)' : 'rgba(40,28,14,.6)';
    for (let k = 0.04; k < 1; k += stone ? 0.09 : 0.05) { g.beginPath(); g.moveTo(...at(k, -1)); g.lineTo(...at(k, 1)); g.stroke(); }
    for (const side of [-1, 1]) {
      g.beginPath();
      for (let i = 0; i <= 12; i++) { const [x, y] = at(i / 12, side); g.lineTo(x, y - (stone ? 2 : 4)); }
      g.lineWidth = stone ? 3 : 1.4; g.strokeStyle = stone ? '#7f7c70' : '#5d4b33'; g.stroke();
      if (!stone) for (let i = 0; i <= 4; i++) { const [x, y] = at(i / 4, side); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 5); g.stroke(); }
    }
  }
}

function ring(g: CanvasRenderingContext2D, x: number, y: number, r: number, z: number, a = 1): void {
  g.globalAlpha = a;
  for (const [w, c] of [[3.6, mark.edge], [2.2, mark.good]] as [number, string][]) { g.lineWidth = w / Math.sqrt(z); g.strokeStyle = c; g.beginPath(); g.ellipse(x, y, r, r * 0.55, 0, 0, 7); g.stroke(); }
  g.globalAlpha = 1;
}

/** A flag on its pole, and the loads waiting there. A full one turns yellow and stands taller. */
function stoop(g: CanvasRenderingContext2D, x: number, y: number, goods: LoadArt[], t: number): void {
  const full = goods.length >= FLAG_CAP;
  const up = full ? 1.45 : 1.1;
  const top = 12 + 8 * up;
  g.fillStyle = 'rgba(16,22,30,.42)';
  g.beginPath(); g.ellipse(x + 3, y + 0.4, 5, 1.5, 0, 0, 7); g.fill();
  g.lineCap = 'butt';
  for (const [w, c] of [[2.6, mark.line], [1.2, '#f3e6c0']] as [number, string][]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, y + 0.6); g.lineTo(x, y - top - (w > 2 ? 0.7 : 0)); g.stroke(); }
  const w = Math.sin(t * 3) * 0.8;
  g.fillStyle = full ? mark.good : '#2f6fd6';
  g.strokeStyle = mark.line; g.lineWidth = 0.9; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x + 0.6, y - top); g.quadraticCurveTo(x + 4 * up, y - top + w, x + 8.6 * up, y - top + 2.6 * up + w); g.quadraticCurveTo(x + 4 * up, y - top + 4.2 * up + w, x + 0.6, y - top + 5.4 * up); g.closePath(); g.fill(); g.stroke();
  goods.slice(0, 12).forEach((l, i) => { const r = Math.floor(i / 4); drawLoad(g, l, x + 7 + (i % 4) * 6 + r * 2.4, y + 4 - r * 4.6); });
}

/** A building going up: a staked plot, the materials brought, and the walls as far as they have got. */
function site(g: CanvasRenderingContext2D, x: number, y: number, b: Building, p: Sprite, k: number): void {
  const cost = RULES[b.kind].cost;
  const total = GOODS.reduce((n, q) => n + (cost[q] ?? 0), 0);
  const w = RULES[b.kind].size === 1 ? 17 : 27;
  g.fillStyle = 'rgba(120,98,66,.6)';
  g.beginPath(); g.ellipse(x, y, w, w * 0.45, 0, 0, 7); g.fill();
  const done = Math.min(1, (b.done + (b.sown === 1 ? 0.5 : 0)) / Math.max(1, total));
  if (done > 0) {
    const h = p.h * (1 - (p.up / p.h) * (1 - smooth(done) * 0.7) * 0.55) ;
    const cut = (p.h - h) * (1 - done);
    g.drawImage(p.c, 0, cut * 2.4, p.c.width, p.c.height - cut * 2.4, x - p.w * k, y - (p.up - cut) * k, p.w * 2 * k, (p.h - cut) * k);
  }
  g.strokeStyle = '#6a5639';
  g.lineWidth = 1.2;
  for (const [a, c] of [[-1, -0.4], [1, -0.4], [-1, 0.4], [1, 0.4]]) { g.beginPath(); g.moveTo(x + a * w, y + c * w); g.lineTo(x + a * w, y + c * w - 15 - done * 9); g.stroke(); }
  g.lineWidth = 0.7;
  g.beginPath(); g.moveTo(x - w, y + 0.4 * w - 11); g.lineTo(x + w, y + 0.4 * w - 11); g.stroke();
  let i = 0;
  for (const q of GOODS) for (let n = 0; n < Math.max(0, b.stock[q] - b.done); n++, i++) if (i < 6) drawLoad(g, LOAD_ART[q], x - w * 0.5 + (i % 3) * 9, y + w * 0.5 + 3 - Math.floor(i / 3) * 4);
}

/** Masons at a building being raised: the materials brought for it, and poles against the wall once they begin. */
function works(g: CanvasRenderingContext2D, x: number, y: number, b: Building): void {
  const w = b.kind === 'hall' ? 60 : RULES[b.kind].size === 1 ? 17 : 27;
  if (b.mason) {
    g.strokeStyle = '#5d4b33';
    g.lineWidth = 1.1;
    for (const k of [-0.7, 0, 0.7]) { g.beginPath(); g.moveTo(x + k * w, y + w * 0.32); g.lineTo(x + k * w, y - 22); g.stroke(); }
    for (const h of [6, 17]) { g.beginPath(); g.moveTo(x - w * 0.85, y + w * 0.32 - h); g.lineTo(x + w * 0.85, y + w * 0.32 - h); g.stroke(); }
  }
  let i = 0;
  const cost = raiseCost(b, b.level + 1);
  for (const q of GOODS) for (let n = 0; n < Math.min(cost[q] ?? 0, b.pile![q]); n++, i++) if (i < 8) drawLoad(g, LOAD_ART[q], x + w * 0.55 + (i % 2) * 9, y + w * 0.5 + 3 - Math.floor(i / 2) * 4);
}

function smoke(g: CanvasRenderingContext2D, x: number, y: number, t: number, k: number): void {
  for (let i = 0; i < 3; i++) {
    const q = (t * 0.12 + i / 3) % 1;
    const r = (1.4 + q * 3.6) * k;
    g.globalAlpha = q > 0.75 ? (1 - q) * 4 : 1;
    for (const [d, c] of [[0.6, '#8d959a'], [0, '#e2e7e9']] as [number, string][]) { g.fillStyle = c; g.beginPath(); g.ellipse(x + q * 13 * k + Math.sin(q * 7 + i), y - q * 24 * k, r + d, (r + d) * 0.85, 0, 0, 7); g.fill(); }
  }
  g.globalAlpha = 1;
}
/** A dark line round whatever has been drawn, its shadow left out. */
function edge(c: HTMLCanvasElement, r: number): void {
  const g = c.getContext('2d')!;
  const px = g.getImageData(0, 0, c.width, c.height);
  const flat = document.createElement('canvas');
  flat.width = c.width; flat.height = c.height;
  const f = flat.getContext('2d')!;
  const d = f.createImageData(c.width, c.height);
  for (let i = 0; i < px.data.length; i += 4) if (px.data[i + 3] > 190) { d.data[i] = 27; d.data[i + 1] = 23; d.data[i + 2] = 19; d.data[i + 3] = 255; }
  f.putImageData(d, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-over';
  for (let a = 0; a < 12; a++) g.drawImage(flat, Math.cos((a * Math.PI) / 6) * r, Math.sin((a * Math.PI) / 6) * r);
  g.globalCompositeOperation = 'source-over';
}

/** One strip of plough land, about a node wide: flat, with straight hard furrows. */
function field(g: CanvasRenderingContext2D, kind: string, v: number, snow: boolean): void {
  const base: Record<string, [string, string]> = { turf: ['#6f9a3a', '#5a8430'], plough: ['#9a6a38', '#6b4522'], shoot: ['#9a6a38', '#6fb03c'], green: ['#8fb844', '#5f9430'], gold: ['#f0c848', '#c08e24'], stubble: ['#d2aa58', '#a07c38'], fallow: ['#94a848', '#768a38'] };
  const [c, line] = snow ? ['#e2e8ea', '#a89a84'] : base[kind];
  const P = (u: number, w: number): [number, number] => [-18 + u * 36 + (w - 0.5) * 5, (w - 0.5) * 21];
  g.beginPath();
  for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1]]) g.lineTo(...P(u, w));
  g.closePath();
  g.fillStyle = c; g.fill();
  g.lineCap = 'butt';
  for (let i = 0; i < 7; i++) { g.strokeStyle = line; g.lineWidth = 1.7; g.beginPath(); g.moveTo(...P((i + 0.5) / 7, 0.03)); g.lineTo(...P((i + 0.5) / 7, 0.97)); g.stroke(); }
  // Standing corn, in rows across the furrows.
  const tall = kind === 'gold' ? 4 : kind === 'green' ? 3 : kind === 'shoot' ? 1.6 : 0;
  if (tall && !snow) for (let j = 0; j < 7; j++) for (let i = 0; i < 14; i++) { const [x, y] = P((i + 0.5 + ((j + v) % 2) * 0.5) / 14.6, (j + 0.9) / 7.4); g.strokeStyle = i % 2 ? tone(c, 1.2) : line; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - tall); g.stroke(); }
  g.strokeStyle = '#3a2a14'; g.lineWidth = 0.9; g.lineJoin = 'miter';
  g.beginPath(); for (const [u, w] of [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]) g.lineTo(...P(u, w)); g.stroke();
}

/** Workable stone at the foot of the fell, smaller as it is cut away. */
function outcrop(g: CanvasRenderingContext2D, v: number, left: number): void {
  const r = stream(v * 31 + 7);
  g.fillStyle = 'rgba(16,22,30,.42)';
  g.beginPath(); g.ellipse(4, 2, 17, 5, 0, 0, 7); g.fill();
  for (let i = 0; i < 3 + left * 4; i++) {
    const x = -13 + r() * 26;
    const y = 2 - r() * 11 * (1 - Math.abs(x) / 17);
    const q = 3.4 + r() * 4;
    g.fillStyle = tone('#a3a39c', [0.66, 0.92, 1.14][Math.floor(r() * 3)]);
    g.beginPath(); g.moveTo(x - q, y + 2); g.lineTo(x - q * 0.7, y - q * 0.7); g.lineTo(x + q * 0.3, y - q); g.lineTo(x + q, y - q * 0.2); g.lineTo(x + q * 0.8, y + 2.4); g.closePath(); g.fill();
    g.strokeStyle = '#1b1713'; g.lineWidth = 0.8; g.stroke();
  }
}
