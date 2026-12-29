/**
 * Draws the dale from the state: ground, paths, fields, woods, buildings and people, sorted by depth. It only reads the
 * state. Where people stand between two steps is worked out from the ticks they set off and arrive, so movement is
 * smooth at any speed.
 *
 * Two things are kept here that the state does not hold, and neither is ever read by the rules: how each walker was
 * last seen, so that he turns and slows like a man and not like a counter; and what stood there a moment ago, so that a
 * felled tree is seen to fall and a finished house to settle.
 */
import { drawCorn, drawFelling, drawFlag, drawSwaying, FIELD_ROOM, laid as layField, OUTCROP_ROOM, OUTCROP_VARIANTS, TREE_ROOM, treeLean, type Joined, type TreeKind } from './growing';
import { rounded, kept, SHADE_ALPHA, stream, type P2, type Season } from './kit';
import { HOLDER } from '../theme';
import { around, step } from '../sim/lattice';
import { manorsOf, WASTE, type Land } from '../sim/land';
import { HOUSES, dales } from '../sim/realm';
import { slopeAt, type DaleMap } from '../sim/maps';
import { CHAPTERS, landOpen } from '../sim/chapters';
import { alarms, inView, warRefusal } from '../sim/war';
import { isTower } from '../sim/warrules';
import { fieldOf } from '../sim/warroad';
import { doorOf, fieldsFor, siteProblem } from '../sim/build';
import { landOf, quicker } from '../sim/growth';
import { cropOf } from '../sim/farm';
import { network, occupied, roadCanEnd, stepTicks, type Net } from '../sim/route';
import { roadLoad } from '../sim/why';
import { roadOpen } from '../sim/manor';
import { isHome } from '../sim/tick';
import { busyHands, totalHands } from '../sim/logistics';
import { GOES_OUT, inSeason } from '../sim/work';
import { BRINGS, BUILD_TICKS, FLAG_CAP, GOODS, PACKMEN_AT, RECIPES, ROCK_LOADS, RULES, OFFROAD_STEP, SEASON, TREE_GROWS, seasonOf } from '../sim/rules';
import type { Band, Building, GameState, Good, Kind, Road, Walker } from '../sim/types';
import { BUILDING_ROOM, VARIANTS, shoreVariant } from './buildings/sorts';
import { ANCHORS, FIRES, askAbout, drawFire, drawLive, learnt, unknown } from './standing';
import { lightStep, drawDust, drawLight, drawSplash, drawWeather, glow, rainAt, reek, smoke, wind } from './fx';
import type { Hosts } from './host';
import { SMOULDERS, hosted, hostsHere, type Tread } from './hosted';
import { GroundStore } from './groundStore';
import { TOP, TX, TY, groundFor, type Ground } from './ground';
import { Laid, type Laying, type Plough, type Standing } from './laid';
import { DONE, NEEDS, extras, type SceneKind } from './life';
import { another, LADEN, STRIDE, animal, castPerson, drawFlock, person, pony, stackLoads, type Act, type Animal, type Beast, type Person, type Pony } from './people';
import { dismiss, hands } from './hands';
import { Plates } from './plates';
import { SIDE as CELL, Spare } from './spare';
import { Sprites, bounds, facing, lay, layShade, solidAt, type Kept } from './sprites';
import { drawCloudShade, drawWater } from './water';
import { DECK, WET, PER, Ways, along, stepsAt, trace, type Line } from './ways';

export { HOLDER };
export type View = 'dale' | 'load' | 'ground' | 'land';
export interface Camera { x: number; y: number; z: number }
/** What is chosen: yours, or a neighbour's when `house` says so. */
export type Picked = { type: 'building' | 'road' | 'flag' | 'manor' | 'band'; id: number; house?: number } | null;
export interface Overlay {
  view: View;
  picked: Picked;
  /** Choosing a place for this building. */
  placing: Kind | null;
  /** Leading a road from this node; `way` is the way it would take. */
  from: number | null;
  way: number[] | null;
  hover: number | null;
  /** Choosing where the men at home are to stand. */
  posting?: boolean;
}

const mark = { good: '#ffd83a', edge: '#1c2522', pick: '#a4f7a6', bad: '#c2402f' };
/** The same as dyed cloth, for the flags on each house's paths. */
const CLOTH = ['#3f74c4', '#a04030', '#c39434', '#d3cab2'];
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

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t: number) => { const k = clamp(t); return k * k * (3 - 2 * k); };
const frac = (v: number) => v - Math.floor(v);
/** The small square a point of the picture is in. */
const cell = (x: number, y: number) => Math.round(y / 12) * 8192 + Math.round(x / 12);
/** A fixed number from 0 to 1 for a pair of whole numbers. */
const hash = (a: number, b: number) => frac(Math.sin(a * 127.1 + b * 311.7 + 3.7) * 43758.5453);

interface Stray { kind: Beast; x: number; y: number; d: number; id: number; roam?: number; flip?: boolean; go?: Animal['go']; t?: number; fade?: number }
interface Tree { n: number; x: number; y: number; d: number; kind: TreeKind; v: number; k: number; /** The node nearest, for one that has not its own. */ at?: number }
/** How a walker was last seen. */
interface Gait { x: number; y: number; /** Ground covered, for his legs. */ walk: number; /** The way he faces. */ a: number; pace: number; seen: number; /** How fast the ground goes by, how long he steps out for it, and how far it outruns his legs. */ v: number; stretch: number; rush: number; /** Which way the river lies, if it is near enough to be looked at, and when that was last asked. */ river?: number | null; asked?: number; gaze?: number; heed?: number }
/** A small scene of village life, set at a place, and how far its people have come to it: 0 indoors, 1 there. */
interface Scenelet { kind: SceneKind; id: number; x: number; y: number; d: number; dx: number; dy: number; from: P2 | null; /** A corner to go round on the way. */ by?: P2; come: number; /** On their way home again. */ leaves: boolean; orders: string }
/** One errand along a path, from standing to standing: when it began and will end, and from which node to which. */
interface Errand { to: number; t0: number; t1: number; from: number; /** Which side of his pony the man is on: before it, whichever way they go. */ lead: number; seen: number }
interface Dale { d: GameState; net: Net; house: number; land: DaleMap }
/** Clear ground in the yards where animals are kept: a place for the dog, and a patch for the hens with its half width and depth. */
const YARDS: Partial<Record<Kind, { dog: P2; hens: P2; over: P2 }>> = { hall: { dog: [-24, 25], hens: [36, 39], over: [9, 3] }, farm: { dog: [-26, 51], hens: [22, 50], over: [15, 3] }, cottage: { dog: [-22, 37], hens: [15, 35], over: [12, 4] } };
/** How long a scene lasts, in ticks: half a season. Each keeps its own time, so they do not all change at once. */
const SCENE = 300;
/** The moment at which water and cloth stand still, where they do. */
const STOOD = 40;
/** And how many homes there are to one of them. */
const HOMES_TO_ONE = 3;
/** A box in pixels of the world: left, top, right and foot. */
type Box = readonly [number, number, number, number];
interface Thing { box?: Box; d: number; draw: () => void; /** Whoever goes about, and not what stands. */ goes: boolean; /** Less than that, without its shadow. */ solid?: Box; of?: unknown; /** Lay down his shadow. */ cast?: (on: CanvasRenderingContext2D) => void; /** How plain he is to be seen, if not wholly. */ fade?: number }
/** Strides a second at the most. He steps out further as he goes quicker, but at the highest speed of the clock nobody could move his legs so fast. */
const CADENCE = 4;
const PONY = 19;
/** Ticks he takes to stoop to a load at the end of a path, and to come up to his pace. */
const STOOP = 2.4;
/**
 * How far along an errand he is, 0 to 1, when so much of its time has gone: up to his pace, evenly on, and down again
 * before he stops. `ramp` is the part of the time spent on each of those.
 */
const stroll = (k: number, ramp: number): number => {
  const top = 1 / (1 - ramp);
  if (k <= 0) return 0;
  if (k >= 1) return 1;
  return k < ramp ? (top * k * k) / (2 * ramp) : k > 1 - ramp ? 1 - (top * (1 - k) * (1 - k)) / (2 * ramp) : top * (k - ramp / 2);
};
/** How long a tree takes to come down and be cleared away, in seconds. */
const FALL = 2.3;
const CLEAR = 1.6;
/** Building kinds that go down to the water, or are no more than a hole in the ground, and so want no footing. */
const DOWN_TO_WATER = new Set<Kind>(['bridge', 'mill', 'fulling', 'quay', 'fishery', 'quarry', 'slate', 'ironpit', 'meadow']);
/** Building kinds whose men are at their work whenever the piece is in hand. */
const atWork = (b: Building) => b.up && b.staff > 0 && (RECIPES[b.kind] ? b.sown === 1 : false);

/** How `fieldOf` (warroad.ts) marks shallow water a man can wade. */
const FORDED = 3;

export class Scene {
  readonly map: DaleMap;
  readonly ground: Ground;
  readonly store: GroundStore;
  private readonly hands = hands();
  private readonly sprites = new Sprites(this.hands);
  private readonly ways: Ways;
  /** The bare ground, and what lies on it, fitted to the screen. And whether each was all there and at rest when last looked at. */
  private readonly plates = { ground: new Plates(), laid: new Plates() };
  private rest = { ground: false, laid: false };
  private less = false;
  private readonly laid: Laid;
  private wood: { of: string; at: Tree[] } = { of: '', at: [] };
  private sites: { key: string; at: [number, number][] } = { key: '', at: [] };
  private readonly flock: { kind: Beast; x: number; y: number; d: number; id: number }[] = [];
  private readonly fishing = new Map<number, number>();
  private marked = '';
  /** The network of the state last drawn: worked out once a state, not once a frame. */
  private nets: { of: GameState; all: Dale[] } | null = null;
  private readonly spots = new Map<number, Tree>();
  private readonly unders = new Map<number, Tree | null>();
  private woods: { key: readonly unknown[]; trees: string } = { key: [], trees: '' };
  private readonly plots = new Map<number, Path2D>();
  private bounds: { key: string; lines: Map<number, Path2D>; /** Your own as they are walked: nobody wears a line across a river. */ dry: Path2D; /** Where the stones on them stand. */ stones: [number, number, number][] } = { key: '', lines: new Map(), dry: new Path2D(), stones: [] };
  /** What lies on the ground, looked at again every few ticks. */
  private lie: { /** Those shooting at the butts, on a holy day. */ practice: { x: number; y: number; level: number; n: number; id: number }[]; when: string; of: Laying | null; fields: { n: number; x: number; y: number; f: Plough }[]; idle: { x: number; y: number; d: number; id: number }[]; season: Season; orders: string } = { practice: [], season: 0, orders: '', when: '', of: null, fields: [], idle: [] };
  private gardens: { key: string; at: Tree[]; /** Ground that is walked on or ploughed, and ground that is built on, in small squares. */ trod: Set<number>; built: Set<number> } = { key: '', at: [], trod: new Set(), built: new Set() };
  private readonly scenes = new Map<string, Scenelet>();
  private readonly loiter = new Map<number, { x: number; y: number; d: number; id: number; on: boolean; k: number }>();
  private readonly due = new Set<string>();
  private readonly barren = new Map<string, string>();
  private readonly banks = new Map<number, { at: P2; dx: number; dy: number }[]>();
  private timber: { of: string; at: Set<number> } = { of: '', at: new Set() };
  private readonly gaits = new Map<number, Gait>();
  private readonly errands = new Map<number, Errand>();
  private readonly falls: { tree: Tree; at: number; season: Season }[] = [];
  private readonly puffs: { x: number; y: number; d: number; at: number; k: number; id: number; long: number }[] = [];
  /** Fields as they lay last season, while they give way to this one's. */
  private before: { fields: { n: number; x: number; y: number; f: Plough }[]; season: Season; at: number } | null = null;
  private stood: { trees: string; built: Map<number, number>; goods: Map<number, number>; tick: number } | null = null;
  private readonly shadow = document.createElement('canvas');
  /** The picture as it was a frame ago, for a machine that cannot keep up (spare.ts). */
  private spare: Spare | null = null;
  /** How much of a war, besides the men, was in the last frame. */
  private mustered = 0;
  private lit = '';
  /** Then nothing that only stirs is drawn at every frame: this is the time each such thing was last drawn at. */
  private readonly holds = new Map<number, number>();
  /** The picture's own seconds, at the last frame. */
  time = 0;
  private clock = 0;
  private readonly places = new Map<number, Gait & { there: boolean }>();
  private frame = 0;
  /** Everybody under arms, once there is anything of the kind to draw (hosted.ts). */
  private hosts: Hosts | null = null;
  private host(): Hosts | null { return (this.hosts ??= (h => h && new h.Hosts(this.ground, this.ways, this.sprites, tread))(hosted())); }
  /** Which houses have trouble in sight, and which have shut themselves up. Asked once a state. */
  private trouble: { of: GameState | null; alarm: boolean[]; shut: boolean[]; bands: Band[] } = { of: null, alarm: [], shut: [], bands: [] };
  private posts: { of: string; at: number[] } = { of: '', at: [] };

  constructor(seed: string, size: GameState['setup']['size'], maker: string | undefined) {
    this.ground = groundFor(seed, size, maker);
    this.map = this.ground.map;
    this.hands.lend(seed, size, this.ground);
    this.store = new GroundStore(this.ground, seed, size, this.hands);
    this.ways = new Ways(this.ground);
    let n = 7;
    for (let i = 0; i < seed.length; i++) n = (n * 31 + seed.charCodeAt(i)) % 99991;
    this.laid = new Laid(this.ground, this.ways, this.sprites, n, this.hands, { seed, size, maker });
    // Sheep in small flocks on the fell, and a heron here and there at the water.
    const r = stream(404);
    const m = this.map;
    const fell = m.ground.flatMap((g, k) => ((g === 'i' || g === 'f') && slopeAt(m, k) <= 4 ? [k] : []));
    for (let i = 0; i < Math.min(m.river.length ? 26 : 90, fell.length / 40); i++) {
      const at = fell[Math.floor(r() * fell.length)];
      const [fx, fy] = this.ground.flat(at);
      for (let k = 3 + Math.floor(r() * 5); k > 0; k--) this.beast('sheep', fx + (r() - 0.5) * 90, fy + (r() - 0.5) * 66, i * 20 + k);
    }
    for (let k = 0; k < m.ground.length; k++) if (m.ground[k] === 'w' && hash(k, 8) < 0.035) {
      const [fx, fy] = this.ground.flat(k);
      for (let q = 0; q < 40; q += 3) if (this.ground.shore(fx, fy - q) < 5) { if (this.ground.shore(fx, fy - q) > -3) this.beast('heron', fx, fy - q, k); break; }
    }
  }
  private beast(kind: Beast, x: number, y: number, id: number): void {
    if (kind === 'sheep' && this.ground.isWater(x, y)) return;
    this.flock.push({ kind, x, y: TOP + y - this.ground.heightAt(x, y), d: y, id });
  }

  close(): void { this.plates.ground.clear(); this.plates.laid.clear(); this.store.close(); this.laid.close(); this.sprites.close(); this.spare?.close(); dismiss(); }

  /** Every picture thrown away and made again: the browser has lost what was on them. */
  afresh(/** There was no room for them all: from now on less is kept, though it takes longer to draw. */ less = false): void {
    if (less) this.less = this.sprites.less = true;
    kept.forEach(f => f());
    this.spare?.drop();
    this.plates.ground.clear(); this.plates.laid.clear(); this.store.clear(); this.laid.clear(); this.sprites.close();
    this.rest = { ground: false, laid: false };
    this.hands.help = true;
  }

  /** How the last frame stood: nothing of the ground, the paths and the buildings wanting, or nothing finer either. */
  get whole(): 'none' | 'shown' | 'full' {
    if (this.store.lacking + this.laid.lacking + this.sprites.lacking + unknown()) return 'none';
    return this.store.rough + this.laid.rough + this.sprites.rough ? 'shown' : 'full';
  }

  /** Whether so much is being painted that a frame is slow for that alone, and not for what is in it. */
  get painting(): boolean { return this.whole === 'none' || this.store.rough + this.laid.rough + this.sprites.rough > 12; }

  /** The nearest mark to a point, when one is near enough to be meant: nobody hits a mark exactly. */
  snap(s: GameState, kind: Kind, x: number, y: number): number | null {
    let best: number | null = null;
    let bd = 76;
    for (const [n] of this.marks(s, kind)) {
      const [px, py] = this.ground.at(n);
      const d = Math.hypot(px - x, (py - y) * 1.1);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // ------------------------------------------------------------------------------------------------------- the pictures

  /** Which of its kind a building is. Each hall is its own, by whose seat it is; a fishery is laid out by where the water lies. */
  private variant(b: Building): number {
    if (b.kind === 'hall') return Math.max(0, this.map.seats.indexOf(b.node));
    if (b.kind !== 'fishery') return b.id % VARIANTS;
    let v = this.fishing.get(b.node);
    if (v === undefined) {
      v = 0;
      const [x, y] = this.ground.flat(b.node);
      for (let r = 14; r <= 62 && !v; r += 4) for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        // Open water, and room for a boat on it: a beck will not do.
        if (this.ground.shore(x + Math.cos(a) * r, y + Math.sin(a) * r) > 0 && this.ground.shore(x + Math.cos(a) * (r + 14), y + Math.sin(a) * (r + 14)) > 4) { v = shoreVariant(a, r); break; }
      }
      this.fishing.set(b.node, v);
    }
    return v;
  }
  /**
   * A building as it stands. Whatever was last seen there stays until there is a picture of what it has become: a
   * house just finished, burnt or raised a storey is never for a moment gone.
   */
  private house(b: Building, season: Season): Kept | null {
    const v = this.variant(b);
    const room = BUILDING_ROOM(b.kind, b.level);
    if (b.up) {
      const name = `${b.kind}/${b.level}/${v}`;
      const empty = b.kind === 'cottage' && !isHome(b);
      const key = `${name}/${season}${empty ? '/empty' : ''}`;
      return this.hold(b, key, this.sprites.get(key, room, v * 13 + 3, season, { t: 'house', kind: b.kind, level: b.level, v, empty }, { other: empty ? `${name}/${season}` : `${name}/${(season + 3) % 4}` }));
    }
    const cost = RULES[b.kind].cost;
    const total = Math.max(1, GOODS.reduce((n, q) => n + (cost[q] ?? 0), 0));
    const p = Math.round(clamp((b.done + (b.sown === 1 ? 0.5 : 0)) / total) * 24) / 24;
    // What has been brought and not yet built in.
    let used = b.done;
    const left: Partial<Record<string, number>> = {};
    let name = '';
    for (const q of GOODS) { const n = b.stock[q]; const u = Math.min(used, n); used -= u; if (n - u > 0) { left[q] = n - u; name += `${q[0]}${n - u}`; } }
    const [w, up, down] = room;
    // Until the walls are going up again, what raiders left of it.
    if (b.masonAt > 0 && !b.mason && p < 0.12) {
      const ruin = `ruin/${b.kind}/${b.level}/${v}/${season}/${name}`;
      return this.hold(b, ruin, this.sprites.get(ruin, [w + 8, up + 6, down + 14], v * 13 + 3, season, { t: 'ruin', kind: b.kind, level: b.level, v, left }));
    }
    const site = `site/${b.kind}/${v}/${season}/${p}/${name}`;
    return this.hold(b, site, this.sprites.get(site, [w + 8, up + 6, down + 14], v * 13 + 3, season, { t: 'site', kind: b.kind, level: b.level, v, p: Math.min(0.999, p), left }));
  }
  private hold(b: Building, key: string, kept: Kept | null): Kept | null {
    if (kept) { this.seenAt.set(b.node, { id: b.id, kind: b.kind, key }); return kept; }
    const was = this.seenAt.get(b.node);
    // Not what stood there before it was pulled down for this.
    return was?.id === b.id && was.kind === b.kind ? this.sprites.old(was.key) : null;
  }
  private readonly seenAt = new Map<number, { id: number; kind: Kind; key: string }>();
  private works(b: Building, season: Season): Kept | null {
    const v = this.variant(b);
    const [w, up, down] = BUILDING_ROOM(b.kind, b.level);
    return this.sprites.get(`works/${b.kind}/${b.level}/${v}/${season}`, [w, up + 6, down + 10], v * 13 + 3, season, { t: 'works', kind: b.kind, level: b.level, v });
  }
  private tree(kind: TreeKind, v: number, season: Season, age = 1): Kept | null {
    const a = Math.round(age * 6) / 6;
    return this.sprites.get(`tree/${kind}/${v}/${season}/${a}`, TREE_ROOM, 1, season, { t: 'tree', kind, v, age: a }, { other: `tree/${kind}/${v}/${(season + 3) % 4}/${a}`, slim: [38, 10] });
  }
  private rock(n: number, left: number, season: Season): Kept | null {
    const k = clamp(Math.ceil((left / ROCK_LOADS) * 3), 1, 3) as 1 | 2 | 3;
    const v = n % OUTCROP_VARIANTS;
    return this.sprites.get(`rock/${v}/${k}/${season}`, OUTCROP_ROOM, v + 1, season, { t: 'rock', v, left: k });
  }
  private heap(goods: readonly Good[], season: Season): Kept | null {
    const list = goods.slice(0, 12).sort();
    return this.sprites.get(`heap/${season === 3 ? 3 : 1}/${list.join()}`, [34, 34, 14], 1, season, (body, shade) => stackLoads(body, shade, list, 0, 0));
  }
  private bridge(b: Building, season: Season): { kept: Kept | null; x: number; y: number; d: number } {
    const [a, z] = this.ways.banks(b);
    const [p, q] = [this.ways.at(a), this.ways.at(z)];
    const [x, y] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const room = [Math.abs(p[0] - q[0]) / 2 + 40, Math.abs(p[1] - q[1]) / 2 + 40, Math.abs(p[1] - q[1]) / 2 + 34] as const;
    return { kept: this.sprites.get(`deck/${b.id}/${b.node}/${b.level}/${season}`, room, b.id * 7 + 1, season, { t: 'deck', ends: [[p[0] - x, p[1] - y], [q[0] - x, q[1] - y]], level: b.level }), x, y, d: Math.min(p[2], q[2]) };
  }

  /** The rail on our side of it, to go over whoever is crossing. */
  private rail(b: Building, season: Season): Kept | null {
    const [a, z] = this.ways.banks(b);
    const [p, q] = [this.ways.at(a), this.ways.at(z)];
    const [x, y] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const room = [Math.abs(p[0] - q[0]) / 2 + 18, Math.abs(p[1] - q[1]) / 2 + 34, Math.abs(p[1] - q[1]) / 2 + 12] as const;
    return this.sprites.get(`rail/${b.id}/${b.node}/${b.level}/${season}`, room, b.id * 7 + 1, season, { t: 'rail', ends: [[p[0] - x, p[1] - y], [q[0] - x, q[1] - y]], level: b.level });
  }

  /** A flag flies in one of so many ways, each drawn once: there may be hundreds, and the wind takes them all. */
  private flag(g: CanvasRenderingContext2D, x: number, y: number, t: number, full: boolean, season: Season, house: number): void {
    const w = Math.round(clamp(wind(t, x, y) / 1.2) * 6);
    const blow = 0.08 + w * 0.19;
    const n = Math.floor(frac(t * 1.02 + hash(Math.round(x), Math.round(y))) * 18);
    const p = this.sprites.get(`flag/${full ? 'f' : house}/${season === 3 ? 3 : 1}/${w}/${n}`, [34, 34, 12], 1, season, { t: 'flag', at: ((n / 18) * Math.PI * 2) / (4.6 + clamp(blow, 0.05, 1.3) * 3.2), blow, full, cloth: CLOTH[house] }, { other: `flag/${full ? 'f' : house}/${season === 3 ? 3 : 1}/${w}/${(n + 17) % 18}`, idle: true });
    if (p) lay(g, p, x, y); else drawFlag(g, x, y, t, blow, full, season, CLOTH[house]);
  }

  /** The leaves do not all turn in one night: each tree and roof goes over to the new season in its own time, a little behind the ground. */
  private turned(s: GameState, id: number): Season {
    const now = seasonOf(s.tick) as Season;
    return this.store.turn < 0.15 + hash(id, 6) * 0.75 ? ((now + 3) % 4) as Season : now;
  }

  /** Trees are placed once for each state of the woods. */
  private trees(trees: string): Tree[] {
    if (this.wood.of === trees) return this.wood.at;
    const at: Tree[] = [];
    for (let n = 0; n < trees.length; n++) if (trees[n] === '1') { at.push(this.spot(n)); const young = this.under(n); if (young) at.push(young); }
    this.wood = { of: trees, at };
    return at;
  }
  /** The young growth at a tree's side. It is that tree's, and goes when it goes: one node is one tree to the rules. */
  private under(n: number): Tree | null {
    let u = this.unders.get(n);
    if (u !== undefined) return u;
    const t = this.spot(n);
    u = null;
    if (hash(n, 15) < 0.72) {
      const a = hash(n, 16) * Math.PI * 2;
      const [fx, fy] = [t.x + Math.cos(a) * 27, t.d + Math.sin(a) * 20];
      const kind: TreeKind = hash(n, 17) < 0.3 ? 'holly' : hash(n, 17) < 0.62 ? 'thorn' : t.kind === 'oak' ? 'birch' : t.kind;
      if (!this.ground.isWater(fx, fy) && !this.map.beck[n]) u = { n, x: fx, y: TOP + fy - this.ground.heightAt(fx, fy), d: fy, kind, v: Math.floor(hash(n, 18) * 8), k: 0.56 + hash(n, 19) * 0.26 };
    }
    this.unders.set(n, u);
    return u;
  }
  private spot(n: number): Tree {
    let t = this.spots.get(n);
    if (t) return t;
    const g = this.map.ground[n];
    const r = stream(n * 17 + 3);
    const p = r();
    const [fx, fy] = this.ground.flat(n);
    let [dx, dy] = [(r() - 0.5) * 34, (r() - 0.5) * 26];
    if (this.ground.isWater(fx + dx, fy + dy)) { dx *= 0.3; dy *= 0.3; }
    const kind: TreeKind = g === 'f' ? (p < 0.55 ? 'thorn' : p < 0.8 ? 'pine' : 'birch') : g === 'i' ? (p < 0.4 ? 'birch' : p < 0.66 ? 'thorn' : p < 0.9 ? 'pine' : 'holly') : p < 0.4 ? 'oak' : p < 0.62 ? 'ash' : p < 0.76 ? 'birch' : p < 0.84 ? 'thorn' : p < 0.94 ? 'pine' : 'holly';
    t = { n, x: fx + dx, y: TOP + fy + dy - this.ground.heightAt(fx + dx, fy + dy), d: fy + dy, kind, v: Math.floor(r() * 8), k: 0.86 + r() * 0.34 };
    this.spots.set(n, t);
    return t;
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

  /** Whose beacons are lit, and who is shut up in a tower. */
  private look(s: GameState, all: Dale[]): void {
    if (this.trouble.of === s) return;
    const w = s.war;
    this.trouble = {
      of: s, bands: w ? inView(s) : [],
      alarm: all.map(({ house }) => !!w && (house ? w.bands.some(b => b.against === house && b.seen > 0 && b.stage !== 'home') : alarms(s).length > 0)),
      shut: all.map(({ d }) => !!d.guard?.shut && d.buildings.some(isTower)),
    };
  }

  /** Every house's dale with its paths, worked out once a state and not once a frame. */
  private all(s: GameState): Dale[] {
    if (this.nets?.of !== s) {
      const old = this.nets?.all;
      this.nets = { of: s, all: dales(s).map((d, house) => (old?.[house]?.d === d ? old[house] : { d, net: network(d), house, land: landOf(d) })) };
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
    const dry = new Path2D();
    const stones: [number, number, number][] = [];
    const sides = new Map<number, [number, number, number, number][]>();
    const m = this.map;
    for (let n = 0; n < l.of.length; n++) for (let d = 0; d < 6; d++) {
      const k = step(m, n, d);
      const o = owner[l.of[n]] ?? WASTE;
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
      for (const line of joined(of)) {
        let next = 24;
        let on = false;
        line.forEach(([x, y], i) => {
          const q = this.corner(x, y);
          if (i) p.lineTo(...q); else p.moveTo(...q);
          if (!o) { if (this.ground.isWater(x, y)) on = false; else if (on) dry.lineTo(...q); else { dry.moveTo(...q); on = true; } }
          if (o || !i) return;
          const [a, b] = line[i - 1];
          next -= Math.hypot(x - a, y - b);
          if (next > 0) return;
          next = 52 + hash(Math.round(x), Math.round(y)) * 20;
          if (!this.ground.isWater(x, y)) stones.push([q[0], q[1], Math.round(x * 3 + y)]);
        });
      }
      lines.set(o, p);
    }
    this.bounds = { key, lines, dry, stones };
    return lines;
  }

  /** Where a fight at a node is drawn, on the picture. */
  fightAt(node: number): readonly [number, number] { return this.host()?.fieldAt(node) ?? (([x, y]) => [x, y] as const)(this.ground.at(node)); }

  /** The nearest node to a point on the picture, each where its path would run. */
  nodeAt(x: number, y: number): number {
    let best = -1;
    let bd = 1e9;
    for (let n = 0; n < this.map.w * this.map.h; n++) {
      if (Math.abs(((n % this.map.w) + 0.75) * TX - x) > 110) continue;
      const [px, py] = this.ways.at(n);
      const d = (px - x) ** 2 + ((py - y) * 1.1) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /** The flag nearest to a point on the picture, if there is one so near: what a finger that is leading a path is most likely after. */
  flagNear(s: GameState, x: number, y: number, reach: number): number | null {
    let best: number | null = null;
    for (const f of s.flags) { const [px, py] = this.ways.at(f.node); const d = Math.min(Math.hypot(px - x, py - y), Math.hypot(px + 3 - x, py - 13 - y)); if (d < reach) { reach = d; best = f.node; } }
    return best;
  }

  /** What stands at a point on the picture: a building, a flag or a road. A finger covers what it presses, and may miss by `about` so many pixels of the picture. */
  pick(s: GameState, x: number, y: number, about = 0): Picked {
    let best: Picked = null;
    // A flag's own pole and cloth first: it often stands in front of a wall.
    let bd = 11;
    const flags = (reach: number) => {
      bd = reach;
      for (const f of s.flags) {
        const [px, py] = this.ways.at(f.node);
        const d = Math.min(Math.hypot(px + 3 - x, (py - 13 - y) * 0.7), Math.hypot(px - x, py - y));
        if (d < bd) { bd = d; best = { type: 'flag', id: f.id }; }
      }
      return best;
    };
    const band = this.hosts?.pick(x, y) ?? null;
    if (band !== null) return { type: 'band', id: band };
    if (flags(11)) return best;
    const every = dales(s).map((d, house) => ({ d, tag: house ? { house } : {} }));
    const season = seasonOf(s.tick) as Season;
    // By the drawing itself: whatever of a building is under the finger, the nearest to the front first.
    const built = (x: number, y: number): Picked => {
      let front = -1;
      for (const { d: dale, tag } of every) for (const b of dale.buildings) {
        const [px, py, depth] = this.ground.at(b.node);
        if (b.kind === 'bridge' && b.up) {
          const w = this.bridge(b, season);
          if (w.d >= front && w.kept && Math.abs(w.x - x) < w.kept.bw + 8 && y > w.y - w.kept.up - 8 && y < w.y - w.kept.up + w.kept.bh + 8 && solidAt(w.kept, x - w.x, y - w.y)) { front = w.d; best = { type: 'building', id: b.id, ...tag }; }
          // Its landing answers for it too, when nothing else is there.
          else if (!best && Math.hypot(px - x, py - y) < 24) { front = -1; best = { type: 'building', id: b.id, ...tag }; }
          continue;
        }
        if (depth < front || Math.abs(px - x) > 150 || Math.abs(py - y) > 170) continue;
        const foot = RULES[b.kind].size === 1 ? 32 : 46;
        const p = b.up ? this.house(b, season) : null;
        const on = p ? solidAt(p, x - px, y - py) : Math.hypot((px - x) / foot, (py - 6 - y) / (foot * 0.7)) < 1;
        if (on) { front = depth; best = { type: 'building', id: b.id, ...tag }; }
      }
      return best;
    };
    if (built(x, y)) return best;
    if (flags(Math.max(25, about))) return best;
    if (about) for (let i = 0; i < 8; i++) if (built(x + Math.cos(i * 0.785) * about * 0.7, y + Math.sin(i * 0.785) * about * 0.7)) return best;
    bd = Math.max(23, about);
    for (const r of s.roads) {
      const l = this.ways.line(r.path);
      if (x < l.box[0] - bd || x > l.box[2] + bd || y < l.box[1] - bd || y > l.box[3] + bd) continue;
      for (let i = 0; i < l.x.length; i++) { const d = Math.hypot(l.x[i] - x, l.y[i] - y); if (d < bd) { bd = d; best = { type: 'road', id: r.id }; } }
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


  /** Nodes worth holding: where your own paths meet, and the fords and bridges near them. */
  private postsOf(s: GameState): number[] {
    const of = `${s.id}/${s.orders}/${s.flags.length}`;
    if (this.posts.of !== of) {
      const at = new Set<number>();
      for (const f of s.flags) if (warRefusal(s, { type: 'POST', node: f.node }) === null) at.add(f.node);
      const free = (n: number) => warRefusal(s, { type: 'POST', node: n }) === null;
      for (const b of s.buildings) if (b.kind === 'bridge' && b.up) for (const n of this.ways.banks(b)) if (free(n)) at.add(n);
      fieldOf(s).walk.forEach((w, n) => { if (w === FORDED && free(n)) at.add(n); });
      this.posts = { of, at: [...at] };
    }
    return this.posts.at;
  }

  // ------------------------------------------------------------------------------------------------- what lies and stands

  /**
   * A thorn in blossom by the cottage, a yew by the chapel, a holly at the corner of the yard. They are small, and stand
   * hard against a wall, and are never of a kind that is felled for building: so nobody takes them for timber.
   */
  private garden(all: Dale[]): Tree[] {
    const key = all.map(q => `${q.d.orders}.${q.d.buildings.length}.${q.d.roads.length}`).join();
    if (this.gardens.key === key) return this.gardens.at;
    const trod = new Set<number>();
    const built = new Set<number>();
    const tread = (x: number, y: number, r: number) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) trod.add(cell(x + i * 12, y + j * 12)); };
    for (const { d } of all) {
      for (const r of d.roads) { const l = this.ways.line(r.path); for (let i = 0; i < l.x.length; i += 2) tread(l.x[i], l.y[i], 1); }
      for (const b of d.buildings) { const [x, y] = this.ground.at(b.node); const [rx, ry] = b.kind === 'hall' ? [8, 5] : b.kind === 'chapel' ? [6, 4] : b.kind === 'cottage' ? [3, 2] : [5, 3]; for (let j = -ry; j <= ry; j++) for (let i = -rx; i <= rx; i++) built.add(cell(x + i * 12, y + j * 12)); for (const n of b.fields) { const [fx, fy] = this.ground.at(n); tread(fx, fy, 3); } }
    }
    const at: Tree[] = [];
    for (const { d, house } of all) for (const b of d.buildings) {
      const id = b.id * 8 + house;
      if (b.kind === 'market' || b.kind === 'bridge' || b.kind === 'fishery') continue;
      if (b.kind !== 'cottage' && b.kind !== 'chapel' && b.kind !== 'hall' && b.kind !== 'farm' && hash(id, 40) > 0.3) continue;
      const [x, y, dep] = this.ground.at(b.node);
      const grand = b.kind === 'hall' || b.kind === 'chapel';
      const want = b.kind === 'hall' ? 3 : b.kind === 'chapel' ? 3 : hash(id, 41) < 0.85 ? 1 + (hash(id, 42) < 0.45 ? 1 : 0) : 0;
      for (let i = 0, n = 0; i < 16 && n < want; i++) {
        const a = hash(id, i + 50) * Math.PI * 2;
        // Never before the door.
        if (Math.sin(a) > 0.8) continue;
        const [rx, ry] = b.kind === 'hall' ? [118, 74] : b.kind === 'chapel' ? [80, 56] : b.kind === 'cottage' ? [47, 32] : [74, 50];
        const [dx, dy] = [Math.cos(a) * rx, Math.sin(a) * ry * (Math.sin(a) > 0 ? 0.95 : 1.05)];
        const spot = cell(x + dx, y + dy);
        if (trod.has(spot) || (b.kind !== 'cottage' && built.has(spot)) || this.ground.isWater(x + dx, dep + dy)) continue;
        tread(x + dx, y + dy, 1);
        at.push({ n: 1e6 + id * 20 + i, x: x + dx, y: y + dy, d: dep + dy, kind: b.kind === 'chapel' || hash(id, i + 90) > (grand ? 0.5 : 0.78) ? 'holly' : 'thorn', v: Math.floor(hash(id, i + 70) * 8), k: 0.5 + hash(id, i + 80) * 0.16, at: b.node });
        n++;
      }
    }
    this.gardens = { key, at, trod, built };
    return at;
  }

  // ------------------------------------------------------------------------------------------------------ village life

  /** Whether there is clear grass for so much room about a point: off every path, field, yard and tree, and dry. */
  private clear(x: number, y: number, w: number, d: number, door = false): boolean {
    const { trod, built } = this.gardens;
    for (let j = -d; j <= d; j += Math.min(12, d)) for (let i = -w; i <= w; i += Math.min(12, w)) {
      const c = cell(x + i, y + j);
      if (trod.has(c) || (!door && built.has(c)) || this.timber.at.has(c)) return false;
    }
    return true;
  }
  /** Places on the river's bank within a short walk of a house. */
  private shores(node: number): { at: P2; dx: number; dy: number }[] {
    let out = this.banks.get(node);
    if (out) return out;
    out = [];
    const [x, y] = this.ground.flat(node);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2 + hash(node, 3);
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      for (let r = 40; r < 300; r += 12) {
        if (this.ground.shore(x + dx * r, y + dy * r) < -3) continue;
        let k = r;
        // Two may kneel side by side there, so it must be dry a step to either hand.
        const edge = () => Math.max(...[-8, 0, 8].map(i => this.ground.shore(x + dx * k + i, y + dy * k + 1)));
        while (k > 30 && edge() > -1.5) k -= 2;
        // Open water before them, not a corner of it.
        if (this.ground.shore(x + dx * (k + 22), y + dy * (k + 22)) > 6) out.push({ at: [x + dx * k, y + dy * k], dx, dy });
        break;
      }
    }
    this.banks.set(node, out);
    return out;
  }

  /** Set one scene by this building, or say that there is no room for it. */
  private set(kind: SceneKind, b: Building, id: number): Scenelet | null {
    const { w, d, at } = NEEDS[kind];
    const [x, y] = this.ground.at(b.node);
    const [gx, gy] = this.ground.flat(b.node);
    const make = (fx: number, fy: number, dx = 0, dy = 1, from: P2 | null = null): Scenelet => ({ kind, id, x: fx, y: TOP + fy - this.ground.heightAt(fx, fy), d: fy, dx, dy, from, come: 0, leaves: false, orders: this.gardens.key });
    // Nor on the moss or among crags, where nobody would sit or play.
    const free = (fx: number, fy: number, door = false, half = w) => this.ground.read(this.ground.moss, fx, fy) < 0.3 && this.ground.read(this.ground.crag, fx, fy) < 0.3 && !this.ground.isWater(fx, fy) && ![[-w, 0], [w, 0], [0, d + 6], [-w, d + 6], [w, d + 6]].some(([i, j]) => this.ground.isWater(fx + i, fy + j)) && this.clear(fx, TOP + fy - this.ground.heightAt(fx, fy), half, d, door);
    const { door: out, bed, green } = ANCHORS(b.kind, b.level, this.variant(b));
    const door: P2 = [x + (out ? out[0] : 5), y + (out ? out[1] : 22)];
    if (at === 'bank') {
      const all = this.shores(b.node);
      for (let i = 0; i < all.length; i++) {
        const q = all[(i + Math.floor(hash(id, 5) * all.length)) % all.length];
        const py = TOP + q.at[1] - this.ground.heightAt(...q.at);
        if (this.clear(q.at[0], py, w, d)) return make(q.at[0], q.at[1], q.dx, q.dy);
      }
      return null;
    }
    if (at === 'plot') {
      // At the open front of the cottage's own garden, which lies at the back on one side or the other (buildings/homes.ts).
      if (!bed) return null;
      const q = make(gx + bed[0] + (hash(id, 8) - 0.5) * 5, gy + bed[1], (hash(id, 9) - 0.5) * 0.7, -1, door);
      if (this.gardens.trod.has(cell(q.x, q.y)) || this.ground.isWater(gx + bed[0], gy + bed[1])) return null;
      q.d = gy + 6;
      // Round the end of the house, not through it.
      q.by = [q.x + Math.sign(bed[0]) * 2, y + 17];
      return q;
    }
    if (kind === 'market') return make(gx + (hash(id, 8) - 0.5) * 6, gy + 21, 0, 1, [x, y + 44]);
    if (kind === 'packmen') {
      // Ponies want room, so they stand where there is some, as near as may be: three of them, or two where it is tight.
      for (const n of [3, 2]) {
        let best: P2 | null = null;
        let bd = 1e9;
        for (let j = -26; j <= 26; j++) for (let i = -30; i <= 30; i++) {
          const m = Math.hypot(i, j * 1.25);
          if (m < bd && m > 5 && this.clear(x + i * 12, y + j * 12, n * 11, 9) && free(gx + i * 12, gy + j * 12, false, n * 11)) { bd = m; best = [gx + i * 12, gy + j * 12]; }
        }
        if (best) return make(best[0], best[1], n);
      }
      return null;
    }
    for (let i = 0; i < 14; i++) {
      const [u, v] = [hash(id, i + 20), hash(id, i + 50)];
      let [dx, dy] = [0, 0];
      if (at === 'door') { dx = (u - 0.5) * 44; dy = 29 + v * 9; }
      // Within the churchyard wall, before the door.
      else if (b.kind === 'chapel') return green ? make(gx + green[0] + (u - 0.5) * 5, gy + green[1], 0, 1, door) : null;
      else if (at === 'own') { dx = (u - 0.5) * 120; dy = 44 + v * 40; }
      // Beside or before the house, where whoever comes out of the door can walk to it without going through the wall.
      else { const a = -0.25 + u * (Math.PI + 0.5); const r = 62 + v * 42 + i * 2; dx = Math.cos(a) * (r + w * 0.4); dy = Math.sin(a) * r * 0.72 + 8; }
      if (free(gx + dx, gy + dy, at !== 'green')) return make(gx + dx, gy + dy, 0, 1, door);
    }
    return null;
  }

  /** Which scenes there should be now. The homes take turns; nobody comes out in the snow, and few in the rain. */
  private stage(s: GameState, all: Dale[], season: Season, t: number, dt: number, seen: (x: number, y: number, m?: number) => boolean): void {
    if (this.timber.of !== this.wood.of) {
      // The crown hides whoever is behind it, as well as the trunk standing in the way.
      const at = new Set<number>();
      for (const tr of this.wood.at) for (let i = -1; i <= 1; i++) for (let j = -3; j <= 0; j++) at.add(cell(tr.x + i * 12, tr.y + j * 12 * tr.k));
      this.timber = { of: this.wood.of, at };
    }
    const wet = season === 0 ? rainAt(t) : season === 2 ? rainAt(t + 3108) : 0;
    const wanted = this.due;
    // Who should be out is asked a few times a second; how far they have got, every frame.
    const look = this.frame < 4 || this.frame % 10 === 0 || dt === 0;
    if (look) wanted.clear();
    const ask = (key: string, seed: number, from: readonly Building[], kinds: readonly SceneKind[]) => {
      wanted.add(key);
      let q = this.scenes.get(key);
      if (q && q.orders !== this.gardens.key) {
        // Something has been built or laid: whoever is now in its way is gone from there.
        const { w, d, at } = NEEDS[q.kind];
        if (at === 'plot' || q.kind === 'packmen' || q.kind === 'mass' || q.kind === 'priest' || q.kind === 'monks' || q.kind === 'market' || this.clear(q.x, q.y, w, d, at === 'door' || at === 'own')) q.orders = this.gardens.key; else { this.scenes.delete(key); q = undefined; }
      }
      // Each is asked once: where there was no room, there will be none until something changes.
      const tried = this.barren.get(key);
      if (q || tried === this.gardens.key) return;
      /** Not on top of another scene, nor the same thing over again next door. */
      const apart = (p: Scenelet) => { for (const o of this.scenes.values()) { const m = Math.hypot(o.x - p.x, o.y - p.y); if (m < 40 || (m < 330 && o.kind === p.kind && !o.leaves)) return false; } return true; };
      for (const b of from) {
        // Not yet told where its door is: it is asked again in a moment.
        if (!ANCHORS(b.kind, b.level, this.variant(b)).work.length && unknown()) return;
        const [x, y] = this.ground.at(b.node);
        // Out of sight there is nothing to set.
        if (!seen(x, y, 420)) return;
        const id = b.id * 97 + seed;
        const first = Math.floor(hash(id, 7) * kinds.length);
        for (let i = 0; i < Math.min(9, kinds.length) && !q; i++) { const p = this.set(kinds[(first + i * 4) % kinds.length], b, id * 16 + i); if (p && apart(p)) q = p; }
        if (q) break;
      }
      if (!q) { if (this.barren.size > 400) this.barren.clear(); this.barren.set(key, this.gardens.key); return; }
      // What was going on when the view was opened has been going on for a while.
      q.come = this.frame < 4 || dt === 0 ? 1 : 0;
      this.scenes.set(key, q);
    };
    const into = s.tick % SEASON;
    if (look && season !== 3) for (const { d: dale, house } of all) {
      // Nobody spins at the door with raiders in the dale.
      if (this.trouble.alarm[house] || this.trouble.shut[house]) continue;
      const homes = dale.buildings.filter(isHome);
      const fine = season === 1 ? 1 : 0.82;
      let left = Math.floor((homes.length / HOMES_TO_ONE) * fine * (wet > 0.25 ? 0.3 : 1));
      const up = (kind: Kind) => dale.buildings.filter(b => b.kind === kind && b.up);
      const one = (what: string, w: number, b: Building, kind: SceneKind) => { if (left > 0) { left--; ask(`${house}/${what}/${w}`, w * 13 + house, [b], [kind]); } };
      const day = Math.floor(s.tick / SCENE);
      const chapels = up('chapel');
      const chapel = chapels[Math.floor(s.tick / SEASON) % Math.max(1, chapels.length)];
      if (chapel && wet < 0.25) {
        // The first days of a season are a feast, and there is a mass between.
        if (homes.length > 3 && into < 110) one('mass', Math.floor(s.tick / SEASON), chapel, 'mass');
        else if (hash(day, chapel.id) < 0.6) one('priest', day, chapel, house === 3 || hash(chapel.id, 5) < 0.3 ? 'monks' : 'priest');
      }
      const [market] = up('market');
      if (market && hash(day, 61) < 0.75) one('market', day, market, 'market');
      const folds = up('sheepfold');
      if (folds.length && hash(day, 62) < 0.7) one('fold', day, folds[day % folds.length], 'fold');
      // The packmen trade on one day of the season. They come in a little before it, and are a while loading.
      const hall = market ?? up('hall')[0];
      if (hall && s.setup.manor && roadOpen(dale) && into > PACKMEN_AT - 50 && into < PACKMEN_AT + 130) one('packmen', Math.floor(s.tick / SEASON), hall, 'packmen');
      // Every few homes share one scene between them and take turns at it, each few by their own hours.
      for (let i = 0; i < left; i++) {
        const w = Math.floor((s.tick + i * 137 + house * 59) / SCENE);
        const few = Array.from({ length: HOMES_TO_ONE }, (_, n) => homes[i * HOMES_TO_ONE + ((n + w) % HOMES_TO_ONE)]).filter(b => b);
        ask(`${house}/${i}/${w}`, w * 13 + house, few, DONE[season]);
      }
    }
    for (const [key, q] of this.scenes) {
      const want = wanted.has(key) && !(wet > 0.25 && q.come < 0.1);
      q.leaves = !want;
      const far = !q.from ? 46 : q.by ? Math.hypot(q.by[0] - q.from[0], q.by[1] - q.from[1]) + Math.hypot(q.x - q.by[0], q.y - q.by[1]) : Math.hypot(q.x - q.from[0], q.y - q.from[1]);
      // At a walk, whatever the speed of the clock: a scene is for looking at, and nothing waits on it.
      if (dt === 0) q.come = want ? 1 : 0;
      else q.come = clamp(q.come + ((want ? 1 : -1.3) * dt * 21) / Math.max(24, far));
      if (q.come <= 0 && !want) this.scenes.delete(key);
    }
  }

  /** Everybody in the scenes in view, put among the rest. */
  private live(t: number, season: Season, seen: (x: number, y: number, m?: number) => boolean, near: boolean, folk: { o: Person; d: number }[], beasts: Stray[], ponies: { o: Pony; d: number; fade?: number }[], add: (d: number, draw: () => void, box?: Box, name?: string, a?: unknown, b?: number) => void, g: CanvasRenderingContext2D, h: CanvasRenderingContext2D, held: (id: number, every: number) => number): void {
    for (const q of this.scenes.values()) {
      if (q.come <= 0 || !seen(q.x, q.y, 70)) continue;
      const now = q.come >= 1 ? held(q.id + 7e8, 2) : t;
      const own = now + hash(q.id, 9) * 31;
      const there = q.come >= 1;
      const set = ease((q.come - 0.55) / 0.35);
      let n = 0;
      for (const e of extras(q.kind, q.id, own, q.dx, q.dy)) {
        n++;
        if (e.person) {
          const { x, y, ...as } = e.person;
          const o: Person = { walk: 0, dx: 0, dy: 1, pace: 0, ...as, x: q.x + x, y: q.y + y, id: q.id + (as.id ?? 0) % 97, t: own, role: 'settler', season, k: 1.1, near };
          if (as.act === 'talk') o.id = as.id!;
          // What is only a nod or a turn of the hand cannot be seen from further off, and a kept figure costs next to nothing.
          if (!near && (as.act === 'talk' || as.act === 'heed')) o.act = null;
          let d = q.d + y;
          if (!there) {
            // Out of the door and across to it, and home again the same way; from the river they go off up the bank.
            let [fx, fy] = q.from ?? [q.x - clamp(q.dx, -1, 1) * 46, q.y - q.dy * 40];
            let [tx, ty] = [q.x + x, q.y + y];
            const to = ty;
            const all = clamp(q.come * 1.15 - hash(o.id, 4) * 0.15);
            let k = all;
            if (q.by) {
              const [a, b] = [Math.hypot(q.by[0] - fx, q.by[1] - fy), Math.hypot(tx - q.by[0], ty - q.by[1])];
              const turn = a / (a + b);
              if (k < turn) { k /= turn; [tx, ty] = q.by; } else { k = (k - turn) / (1 - turn); [fx, fy] = q.by; }
            }
            const [ax, ay] = [tx - fx, ty - fy];
            const far = Math.hypot(ax, ay);
            o.x = fx + ax * k; o.y = fy + ay * k; d += o.y - to;
            o.act = null; o.dx = ax; o.dy = ay; o.walk = far * k; o.pace = 1; o.stretch = 1; o.fade = ease(all * (q.from ? 9 : 2.6));
            if (q.leaves) { o.dx = -ax; o.dy = -ay; o.walk = far * (1 - k); }
          }
          folk.push({ d: d + 4, o });
        } else if (e.beast) { if (set > 0) { const { kind, x, y, up = 0, ...as } = e.beast; beasts.push({ fade: set, kind, x: q.x + x, y: q.y + y - up, d: q.d + y + (up ? 6 : 3), t: own, ...as }); } }
        else if (e.pony && !near) {
          // From further off a pony standing is a pony standing: one picture does for as long as it is there.
          const { x, y, ...as } = e.pony;
          const p = set > 0 && this.sprites.get(`pack/${as.id}/${season}`, [34, 32, 16], 1, season, (body, shade) => pony(body, shade, { ...as, x: 0, y: 0, walk: 0, t: 2, season, pace: 0, k: 1.12, near }));
          if (p) { h.globalAlpha = set; layShade(h, p, q.x + x, q.y + y); h.globalAlpha = 1; add(q.d + y + 3, () => { g.globalAlpha = set; lay(g, p, q.x + x, q.y + y); g.globalAlpha = 1; }, [q.x + x - p.w, q.y + y - p.up, q.x + x + p.w, q.y + y + p.h - p.up], `q${q.id}/${n}`, p, set); }
        } else if (e.pony) { if (set > 0) ponies.push({ fade: set, d: q.d + e.pony.y + 3, o: { ...e.pony, x: q.x + e.pony.x, y: q.y + e.pony.y, walk: 0, t: own, season, pace: 0, k: 1.12, near } }); }
        else if (e.prop && set > 0) {
          const { draw, cast, still } = e.prop;
          if (cast) { h.save(); h.globalAlpha = set; h.translate(q.x, q.y); cast(h); h.restore(); }
          const name = `prop/${q.kind}/${q.id}/${n}/${near}`;
          add(q.d + e.prop.y + 4, () => {
            if (still) { const p = this.sprites.get(name, [30, 22, 10], 1, season, body => draw(body as CanvasRenderingContext2D, near)); if (p) { g.globalAlpha = set; lay(g, p, q.x, q.y); g.globalAlpha = 1; } return; }
            g.save(); g.globalAlpha = set; g.translate(q.x, q.y); g.lineCap = g.lineJoin = 'round'; draw(g, near); g.restore(); }, [q.x - 56, q.y - 60, q.x + 56, q.y + 30], `q${q.id}/${n}`, set, still ? 0 : own);
        }
      }
    }
  }

  /** Everything on the ground or throwing a shadow, looked at again a few times a second at most. */
  private gather(s: GameState, all: Dale[], land: Land | null, season: Season): void {
    const orders = `${s.id}/${s.orders}/${learnt()}`;
    // While the new season waits for its ground, fields and paths lie as they did.
    const waits = this.store.turn < 0.06;
    if (waits && this.lie.of && this.lie.orders === orders) return;
    const lies = waits ? ((season + 3) % 4) as Season : season;
    const when = `${orders}/${Math.floor(s.tick / 5)}/${lies}/${this.store.turn < 1 ? Math.floor(this.store.turn * 12) : 'all'}`;
    if (this.lie.when === when) return;
    if (this.lie.of && this.lie.season !== lies && this.lie.of.key.startsWith(`${s.id}/`)) this.before = { fields: this.lie.fields, season: this.lie.season, at: performance.now() };
    const m = this.map;
    const fields: { n: number; x: number; y: number; f: Plough }[] = [];
    const standing: Standing[] = [];
    const ways: Laying['ways'] = [];
    const doors: Laying['doors'] = [];
    const yards: Laying['yards'] = [];
    const taken = new Set<number>();
    const tilled = new Set<number>();
    const idle: { x: number; y: number; d: number; id: number }[] = [];
    const into = (s.tick % SEASON) / SEASON;
    const practice: typeof this.lie.practice = [];
    for (const { d: dale, house } of all) {
      for (const b of dale.buildings) {
        const [x, y] = this.ground.at(b.node);
        const own = new Set(b.fields);
        const crop = cropOf(b, dale.harvest);
        b.fields.forEach((n, i) => {
          const state = !b.up ? 'turf' : season === 0 ? (i < b.sown ? (into > 0.75 ? 'shoot' : 'plough') : 'stubble') : i >= b.sown ? 'fallow' : season === 1 ? 'green' : season === 2 ? (crop && i < Math.floor((b.reaped * b.sown) / crop) ? 'stubble' : 'gold') : 'stubble';
          let bits = 0;
          for (let d = 0; d < 6; d++) if (own.has(step(m, n, d))) bits |= 1 << d;
          const f: Plough = { state, v: n % 6, bits, edge: hash(b.id, 4) < 0.7 ? 'wall' : 'balk' };
          taken.add(n);
          tilled.add(n);
          const [fx, fy] = this.ground.at(n);
          fields.push({ n, x: fx, y: fy, f });
        });
        taken.add(b.node);
        if (!DOWN_TO_WATER.has(b.kind)) { const [gx, gy] = this.ground.flat(b.node); const big = b.kind === 'hall' ? [92, 60] : RULES[b.kind].size > 1 ? [58, 36] : [37, 26]; yards.push({ x: gx, y: gy + 4, w: big[0], d: big[1] }); }
        if (RULES[b.kind].size > 1) for (const n of around(m, b.node)) taken.add(n);
        if (b.kind === 'hall') for (const n of around(m, b.node)) for (const k of around(m, n)) taken.add(k);
        const { door: out, work: [from] } = ANCHORS(b.kind, b.level, this.variant(b));
        const door = dale.flags.find(f => f.id === b.flag);
        if (door && b.kind !== 'bridge') { taken.add(door.node); if (out || from) doors.push({ from: out ? [x + out[0], y + out[1]] : [x + (from ? from.x * 0.6 : 6), y + (from ? Math.max(14, from.y) : 20)], to: door.node, key: b.id }); }
        const now = this.turned(s, b.id);
        if (b.kind !== 'bridge' || !b.up) standing.push({ node: b.node, key: `b${b.kind}${b.level}${b.up ? now : `${b.masonAt && !b.mason ? 'r' : ''}${b.done}.${b.sown}.${GOODS.reduce((n, q) => n + b.stock[q], 0)}`}${b.mason ? 'm' : ''}`, x, y, k: 1, kept: () => this.house(b, now) });
        if (b.kind === 'bridge' && b.up) { const q = this.bridge(b, lies); standing.push({ node: this.ways.banks(b)[0], key: `k${b.level}`, x: q.x, y: q.y, k: 1, kept: () => this.bridge(b, lies).kept }); }
      }
      for (const r of dale.roads) ways.push({ path: r.path, wear: Math.min(3, Math.floor(r.w0 / 140)), track: r.track });
      for (const [n, due] of dale.saplings) { const t = this.spot(n); const age = 0.2 + 0.7 * (1 - Math.max(0, due - s.tick) / TREE_GROWS); standing.push({ node: n, key: `s${Math.round(age * 6)}`, x: t.x, y: t.y, k: t.k, kept: () => this.tree('birch', n % 8, lies, age) }); taken.add(n); }
      for (const [n, left] of dale.rocks) {
        // Each house has its own count of the stone on its own land; what nobody holds is as it was, in yours.
        if (land && Math.max(0, s.realm!.owner[land.of[n]]) !== house) continue;
        const [x, y] = this.ground.at(n);
        taken.add(n);
        standing.push({ node: n, key: `r${Math.ceil((left / ROCK_LOADS) * 3)}`, x, y, k: 1, kept: () => this.rock(n, left, lies) });
      }
      // Hands with nothing to do stand about their own doors, fewer in the cold.
      let free = Math.max(0, totalHands(dale) - busyHands(dale)) * (season === 3 ? 0.5 : 1);
      if (this.trouble.alarm[house] || this.trouble.shut[house]) continue;
      // Every man of sixteen is to shoot on Sundays and holy days, by the King's own order.
      // At the quarter days there is a feast, and somebody will always shoot for the ale.
      const feast = s.tick % SEASON < 130;
      if (season !== 3 && (feast || (free >= 1 && Math.floor(s.tick / 60) % 3 === house % 3))) for (const b of dale.buildings) if (b.kind === 'butts' && b.up) { const [x, y] = this.ground.flat(b.node); const n = Math.max(feast ? 2 : 1, Math.min(4, Math.ceil(free / 2))); practice.push({ x, y, level: b.level, n, id: b.id * 8 + house }); free -= n; }
      for (const b of dale.buildings) if (free >= 1 && isHome(b) && hash(b.id, Math.floor(s.tick / 400)) < 0.7) {
        const [x, y, d] = this.ground.at(b.node);
        const a = ANCHORS(b.kind, b.level, this.variant(b)).work;
        const at = a[Math.floor(hash(b.id, 2) * a.length)] ?? { x: -12, y: 26 };
        idle.push({ x: x + at.x + (hash(b.id, 3) - 0.5) * (b.kind === 'hall' ? 4 : 12), y: y + at.y + 4, d: d + at.y + 14, id: b.id * 3 + house });
        free--;
      }
    }
    for (const t of this.garden(all)) standing.push({ node: t.at!, key: `g${t.n}`, x: t.x, y: t.y, k: t.k, kept: () => this.tree(t.kind, t.v, this.turned(s, t.n)) });
    for (const t of this.wood.at) standing.push({ node: t.n, key: 't', x: t.x, y: t.y, k: t.k, kept: () => this.tree(t.kind, t.v, this.turned(s, t.n)) });
    this.lie = { practice, when, fields, idle, season: lies, orders, of: { key: when, season: lies, ways, doors, yards, standing, taken, tilled } };
  }

  /** What has changed since it was last looked at, for show: trees that have come down, walls that have gone up, loads set down. */
  private notice(s: GameState, all: Dale[], trees: string, t: number, season: Season, still: boolean, seen: (x: number, y: number, m?: number) => boolean): void {
    const was = this.stood;
    if (was && was.tick === s.tick && was.trees === trees) return;
    const now = { trees, built: new Map<number, number>(), goods: new Map<number, number>(), tick: s.tick };
    const show = was !== null && !still && s.tick > was.tick && s.tick - was.tick < 60;
    const puff = (x: number, y: number, d: number, k: number, long: number) => { if (seen(x, y) && this.puffs.length < 60) this.puffs.push({ x, y, d, at: t, k, id: Math.round(x + y * 3), long }); };
    if (show && was.trees !== trees) for (let n = 0; n < trees.length; n++) if (was.trees[n] === '1' && trees[n] !== '1') { const tree = this.spot(n); if (!seen(tree.x, tree.y)) continue; this.falls.push({ tree, at: t, season }); const young = this.under(n); if (young) this.falls.push({ tree: young, at: t + 0.5, season }); }
    for (const { d, house } of all) {
      for (const b of d.buildings) {
        const key = b.id * 8 + house;
        const v = b.up ? b.level + 100 : b.done;
        now.built.set(key, v);
        const old = was?.built.get(key);
        if (!show || old === undefined || old === v) continue;
        const [x, y, z] = this.ground.at(b.node);
        const big = v > 100 ? 5 : 1;
        for (let i = 0; i < big; i++) puff(x + (hash(b.id, i) - 0.5) * 50, y + 6 + hash(i, b.id) * 18, z + 30, v > 100 ? 2.2 : 1.2, 1.1 + hash(i, 2) * 0.6);
      }
      for (const f of d.flags) {
        const key = f.id * 8 + house;
        now.goods.set(key, f.goods.length);
        if (show && f.goods.length > (was.goods.get(key) ?? 99)) { const [x, y, z] = this.ways.at(f.node); puff(x + 1, y + 9, z + 10, 0.55, 0.55); }
      }
    }
    this.stood = now;
  }

  /** Where each man who is keeping out of the way of a fight stands on his path, which is not where the rules have him. */
  private readonly held = new Map<number, number>();
  /** And how far each has gone out of sight who has nowhere on his path to stand clear of it, 0 to 1. */
  private readonly away = new Map<number, number>();
  /**
   * Nobody walks through a fight, or up to a door that is being robbed. The rules take no notice of either, so the picture
   * holds a man back at the edge of it, or walks him out of it, and lets him catch up when it is over.
   */
  private aside(key: number, l: Line, far: number, dt: number, still: boolean, passed: number): { far: number; way: number; held: boolean; /** How much of him is to be seen. */ fade?: number } {
    const hot = this.hosts?.hot ?? [];
    const old = this.held.get(key);
    if (old === undefined && !hot.some(q => l.box[0] < q.x + q.rx && l.box[2] > q.x - q.rx && l.box[1] < q.y + q.ry && l.box[3] > q.y - q.ry - 60)) return { far, way: 0, held: false };
    const long = l.far[l.far.length - 1];
    const within = (u: number) => { const p = along(l, stepsAt(l, u)); return hot.some(q => ((p.x - q.x) / q.rx) ** 2 + ((p.d - q.y) / q.ry) ** 2 < 1); };
    const at = clamp(old ?? far, 0, long);
    let to = far;
    if (within(at)) {
      // The nearer way out, or as far off as his path goes.
      to = -1;
      for (let k = 8; k <= long && to < 0; k += 8) to = at - k >= 0 && !within(at - k) ? at - k : at + k <= long && !within(at + k) ? at + k : -1;
      if (to < 0) to = at < long / 2 ? 0 : long;
    } else {
      // On toward where he should be, and no farther than the edge of it.
      const way = Math.sign(far - at);
      for (let u = at; way && (far - u) * way > 0; u += way * 8) if (within(u + way * 8)) { to = u; break; }
      if (old === undefined && to === far && !within(far)) return { far, way: 0, held: false };
    }
    const go = still ? long : dt * 80 + passed * 7;
    const now = Math.abs(to - at) <= go ? to : at + Math.sign(to - at) * go;
    if (now === far && !within(far)) this.held.delete(key); else this.held.set(key, now);
    // Where the whole of his path lies in the thick of it there is nowhere on it to stand: he is off into the woods, and comes back to it when it is over.
    const gone = clamp((this.away.get(key) ?? 0) + (within(now) && Math.abs(now - to) < 1 ? 1 : -1) * (still ? 1 : dt * 1.4));
    if (gone > 0) this.away.set(key, gone); else this.away.delete(key);
    return { far: now, way: Math.abs(now - at) > 0.02 ? Math.sign(now - at) : 0, held: true, fade: gone > 0 ? 1 - gone : undefined };
  }

  /** His legs, his turning and his stopping, carried on from where he was last seen. */
  private gait(key: number, x: number, y: number, dx: number, dy: number, moving: boolean, k: number, dt: number, stride = STRIDE): Gait {
    let g = this.gaits.get(key);
    const to = Math.atan2(dy, dx);
    if (!g || Math.abs(g.x - x) + Math.abs(g.y - y) > 90) {
      g = { x, y, walk: hash(key, 1) * 30, a: to, pace: moving ? 1 : 0, seen: this.frame, v: 0, stretch: 1, rush: 0 };
      this.gaits.set(key, g);
      return g;
    }
    const gone = Math.hypot(x - g.x, y - g.y);
    tread(g, gone, stride * k, dt);
    if (dt > 0) {
      if (moving && (dx || dy)) { let q = to - g.a; q -= Math.round(q / (Math.PI * 2)) * Math.PI * 2; g.a += q * Math.min(1, dt * 9); }
      const go = moving && gone > 0.02 ? 1 : 0;
      g.pace += Math.sign(go - g.pace) * Math.min(Math.abs(go - g.pace), dt * 4.5);
    } else { g.a = dx || dy ? to : g.a; g.pace = moving ? 1 : 0; }
    g.x = x; g.y = y; g.seen = this.frame;
    return g;
  }

  /** Nobody walks with his eyes on the road for ever: he looks about him, and at the river when it is by. */
  private looks(a: Gait, key: number, p: { x: number; d: number }, t: number): void {
    if (a.asked === undefined || this.frame - a.asked > 50) {
      a.asked = this.frame - Math.floor(hash(key, 7) * 12);
      a.river = null;
      let best = -4;
      for (let i = 0; i < 6; i++) { const e = (i / 6) * Math.PI * 2; const w = this.ground.shore(p.x + Math.cos(e) * 44, p.d + Math.sin(e) * 44); if (w > best) { best = w; a.river = e; } }
    }
    const n = Math.floor(t / 2.8 + hash(key, 2) * 9);
    const q = frac(t / 2.8 + hash(key, 2) * 9);
    const k = ease(q * 5) * ease((1 - q) * 5);
    const luck = hash(n, key);
    a.gaze = undefined;
    if (a.river != null && luck < 0.45) { let e = a.river - a.a; e -= Math.round(e / (Math.PI * 2)) * Math.PI * 2; if (Math.abs(e) < 2.2) { a.gaze = e; a.heed = k; } } else if (luck > 0.72) { a.gaze = (luck - 0.86) * 7; a.heed = k * 0.8; }
  }

  /** Where a hand is on his way to his place at the work, or null once he stands there. */
  private place(key: number, x: number, y: number, dt: number, passed: number): Gait | null {
    const p = this.places.get(key);
    if (!p || p.seen < this.frame - 4 || !dt) { this.places.set(key, { x, y, walk: 0, a: 0, pace: 0, seen: this.frame, there: true, v: 0, stretch: 1, rush: 0 }); return null; }
    p.seen = this.frame;
    const far = Math.hypot(x - p.x, y - p.y);
    if (p.there && far < 13) { p.x = x; p.y = y; return null; }
    const go = Math.min(far, Math.max(34 * dt, passed * 4.6));
    p.there = far - go < 1;
    if (p.there) { p.x = x; p.y = y; return null; }
    p.a = Math.atan2(y - p.y, x - p.x);
    p.x += Math.cos(p.a) * go;
    p.y += Math.sin(p.a) * go;
    tread(p, go, STRIDE * 1.12, dt);
    return p;
  }

  /**
   * One frame. `clock` is the tick with its fraction, `t` the seconds for wind and water, which stand still
   * when the player has turned motion off. `moving` is while the view is being brought in or out, and `plain` leaves out
   * what is smallest, for a machine that cannot keep up.
   */
  draw(screen: CanvasRenderingContext2D, s: GameState, cam: Camera, width: number, height: number, dpr: number, clock: number, t: number, over: Overlay, moving = false, plain = false): void {
    const season = seasonOf(s.tick) as Season;
    const { z } = cam;
    const scale = dpr * z;
    // At rest or going over the dale, the picture keeps to whole points of the screen, so that what has been fitted to it once will do again.
    const [X, Y] = moving ? [cam.x * scale, cam.y * scale] : [Math.round(cam.x * scale), Math.round(cam.y * scale)];
    let [L, T] = [X / scale, Y / scale];
    let [R, B] = [L + width / z, T + height / z];
    const dt = clamp(t - this.time, 0, 0.1);
    const still = dt === 0;
    const passed = clamp(clock - this.clock, 0, 20);
    this.clock = clock;
    this.time = t;
    this.frame++;
    another();
    const small = Math.min(width, height) < 600;
    this.sprites.begin(scale, moving, small);
    let g = screen;
    /** Where the corner of the canvas that is being drawn on lies. */
    let [cx, cy] = [X, Y];
    const world = () => g.setTransform(scale, 0, 0, scale, -cx, -cy);
    const ready = () => {
      world();
      facing(g.canvas, scale, cx, cy);
      g.globalAlpha = 1;
      // The pictures are kept at nearly the size they are shown, so the plain way of fitting them is enough.
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'low';
    };
    ready();
    const { rest, plates, store, laid } = this;
    const ground = (on: CanvasRenderingContext2D | null) => store.draw(on, scale, season, L, T, R, B, moving, small);
    // A very large sharp screen has a graphics card behind it, and fitting it would only take memory.
    const fitted = !this.less && !moving && width * height * dpr * dpr < 7e6;
    /** Slow, and with no tents, wagons or banners of war in view: only what changes is drawn. */
    const armed = this.mustered > 0;
    // What is kept is kept in squares, and those at the edge are drawn whole.
    if (plain && fitted) { L = (Math.floor(X / CELL) * CELL) / scale; T = (Math.floor(Y / CELL) * CELL) / scale; R = L + ((Math.ceil((width * dpr) / CELL) + 1) * CELL) / scale; B = T + ((Math.ceil((height * dpr) / CELL) + 1) * CELL) / scale; }
    let sparing = plain && fitted && rest.ground && rest.laid && !this.before && over.view !== 'load' && !armed && (rest.ground = ground(null));
    const groundSign = (...q: [number, number, number, number]) => store.sign(...q);
    const groundLay = (c: CanvasRenderingContext2D, ...q: [number, number, number, number]) => store.lay(c, ...q);
    const bottom = () => {
      g.fillStyle = season === 3 ? '#c4cdd1' : '#53693a';
      g.fillRect(L, T, R - L, B - T);
      if (fitted && rest.ground && (rest.ground = ground(null))) { plates.ground.draw(g, scale, X, Y, groundSign, groundLay); world(); }
      else rest.ground = ground(g);
      drawWater(g, this.ground, L, T, R, B, plain ? STOOD : t, season);
    };
    if (!sparing) bottom();
    const seen = (x: number, y: number, m = 60) => x > L - m && x < R + m && y > T - m && y < B + m;
    const all = this.all(s);
    const net = all[0].net;
    this.look(s, all);
    const { alarm, shut } = this.trouble;
    const land = s.realm ? manorsOf(s) : null;
    this.ways.stand(all.length > 1 ? all.flatMap(q => q.d.buildings) : s.buildings);
    const woodland = this.woodland(s);
    const trees = this.trees(woodland);
    this.notice(s, all, woodland, t, season, still, seen);
    this.gather(s, all, land, season);
    // The first paths are led to the doors, and wait to be told where the doors are.
    if (!unknown() || this.laid.begun) this.laid.set(this.lie.of!);
    const faded = over.view !== 'dale' || over.placing !== null || over.from !== null;
    const close = z > 0.6;
    // Near enough for a face to be a face: below this, features are only noise and are left out.
    const near = scale > 1.75 && !plain;

    // The shadows of everything are gathered on one layer and laid down together.
    const h = this.shadow.getContext('2d')!;
    const part = dpr > 1.4 ? 0.3 : 0.38;
    const q = scale * part;
    const [sw, sh2] = [Math.ceil((R - L) * q - 1e-6), Math.ceil((B - T) * q - 1e-6)];
    if (this.shadow.width !== sw || this.shadow.height !== sh2) { this.shadow.width = sw; this.shadow.height = sh2; }
    h.setTransform(1, 0, 0, 1, 0, 0);
    h.clearRect(0, 0, sw, sh2);
    h.setTransform(q, 0, 0, q, -L * q, -T * q);
    const lies = this.lie.season;
    /** Ploughland as it is in view, or will be before long. */
    const till = (list: typeof this.lie.fields, when: Season) => {
      const out: { x: number; y: number; east: number; south: number; p: Kept; of: string }[] = [];
      for (const { x, y, n, f } of list) {
        if (!seen(x, y, 50 + 256 / scale)) continue;
        const p = laid.field(f, when);
        const [east, south] = laid.slope(n);
        if (p) out.push({ x, y, east, south, p, of: `${n}${f.state}${f.bits}${p.res}${when}` });
      }
      return out;
    };
    /** Shadows of what lies on the ground, kept back until it is known whether any are wanted. */
    const later: (() => void)[] = [];
    const plough = (c: CanvasRenderingContext2D, q: ReturnType<typeof till>[number], shade = false) => layField(c, shade ? q.p.shade : q.p.body, q.x, q.y, FIELD_ROOM, q.east, q.south);
    const come = this.before ? clamp((performance.now() - this.before.at) / 1800) : 1;
    if (this.before && come < 1) for (const q of till(this.before.fields, this.before.season)) plough(g, q); else this.before = null;
    const fields = till(this.lie.fields, lies);
    if (sparing) later.push(() => { for (const q of fields) plough(h, q, true); }); else for (const q of fields) plough(h, q, true);
    const shades = (c: CanvasImageSource, x: number, y: number, w: number, from?: [number, number, number]) => { if (sparing) later.push(() => { if (from) h.drawImage(c, from[0], from[1], from[2], from[2], x, y, w, w); else h.drawImage(c, x, y, w, w); }); else if (from) h.drawImage(c, from[0], from[1], from[2], from[2], x, y, w, w); else h.drawImage(c, x, y, w, w); };
    const lying = (on: CanvasRenderingContext2D | null) => laid.draw(on, scale, L, T, R, B, shades, moving, small);
    const within = (q: { x: number; y: number }, x0: number, y0: number, x1: number, y1: number) => q.x > x0 - 50 && q.x < x1 + 50 && q.y > y0 - 50 && q.y < y1 + 50;
    const laidSign = (...q: [number, number, number, number]) => { let s = laid.sign(...q); for (const f of fields) if (within(f, ...q)) s += f.of; return s; };
    const laidLay = (c: CanvasRenderingContext2D, ...q: [number, number, number, number]) => { for (const f of fields) if (within(f, ...q)) plough(c, f); laid.lay(c, ...q); };
    if (sparing && !(rest.laid = lying(null))) { sparing = false; for (const f of later) f(); bottom(); }
    const spare = sparing ? (this.spare ??= new Spare()) : null;
    if (spare) {
      const own = land ? this.edges(s, land) && this.bounds.key : '';
      spare.begin(screen.canvas.width, screen.canvas.height, scale, X, Y, `${s.id}/${season}/${faded ? JSON.stringify(over.picked) : ''}/${s.saga?.chapter ?? ''}/${own}`);
      plates.ground.ready(screen.canvas, scale, X, Y, groundSign, groundLay);
      plates.laid.ready(screen.canvas, scale, X, Y, laidSign, laidLay);
      for (const l of [plates.ground, plates.laid]) for (const q of l.now) if (q.t.fresh) spare.points(q.x, q.y, 256, 256);
      for (const [x, y, w] of laid.recast) spare.box(x, y, x + w, y + w);
    } else {
      this.spare?.drop();
    }
    laid.recast.length = 0;
    if (spare) { /* laid down below, once it is known which squares of it are wanted */ }
    else if (fitted && !this.before && rest.laid && (rest.laid = lying(null))) {
      plates.laid.draw(g, scale, X, Y, laidSign, laidLay);
      world();
    } else {
      g.globalAlpha = ease(come);
      for (const q of fields) plough(g, q);
      g.globalAlpha = 1;
      rest.laid = lying(g);
    }
    if (land && over.view === 'dale' && !spare) this.merestones(g, h, s, land, season, seen);

    const inView = (r: Road) => { const b = this.ways.line(r.path).box; return b[2] > L - 40 && b[0] < R + 40 && b[3] > T - 40 && b[1] < B + 40; };
    const roads = all.flatMap(({ d: dale, net: ways, house, land: m }) => dale.roads.filter(inView).map(r => ({ r, ways, house, dale, land: m, l: this.ways.line(r.path) })));
    if (over.view === 'load') this.load(g, roads, t);

    const things: Thing[] = [];
    /** `name`, `a` and `b` say what it is and how it looks, for whoever only draws what has changed. Nothing said, and all of it is drawn. */
    const add = (d: number, draw: () => void, box?: Box, name?: string, a?: unknown, b = 0, goes = false, solid?: Box, cast?: Thing['cast'], fade?: number) => { if (spare) { if (box) spare.note(!goes, name!, a, Math.round(b * 500), ...box); else spare.whole = true; } things.push({ d, draw, box, goes, solid, of: a, cast, fade }); };
    const about = (x: number, y: number, half: number, up: number, low: number): Box => [x - half, y - up, x + half, y + low];
    const fits = (p: Kept | null, x: number, y: number, k = 1): Box => (p ? [x - p.w * k, y - p.up * k, x + p.w * k, y + (p.h - p.up) * k] : about(x, y, 90, 100, 60));
    /** As much of a tree as can hide anybody. */
    const hides = (p: Kept | null, x: number, y: number, k = 1): Box | undefined => p ? [x - Math.min(p.bw, 36) * k, y - p.up * k, x + Math.min(p.bw, 36) * k, y + (p.bh - p.up) * k] : undefined;
    /** The time for something that only stirs: on a slow machine, that of the last of every so many frames. */
    const held = (id: number, every: number): number => {
      if (!plain || still) return t;
      let q = this.holds.get(id);
      if (q === undefined || q > t || (this.frame + id) % every === 0) this.holds.set(id, (q = t));
      return q;
    };
    if (this.holds.size > 4000) this.holds.clear();
    const body = (p: Kept | null, x: number, y: number, k = 1) => { if (p) lay(g, p, x, y, k); };

    for (const { x, y, n, f } of this.lie.fields) if (close && !plain && come > 0.5 && (f.state === 'green' || f.state === 'gold') && seen(x, y)) drawCorn(g, f.state, f.v, x, y, t, undefined, [0, 1, 2, 3, 4, 5].map(i => !!(f.bits & (1 << i))) as unknown as Joined, this.laid.slope(n)[0]);

    // Woods.
    const chopped = new Set<number>();
    for (const { d: dale } of all) for (const w of dale.walkers) if (w.role === 'out' && w.act) chopped.add(w.path[w.path.length - 1]);
    for (const list of [trees, this.gardens.at]) for (const tr of list) {
      if (!seen(tr.x, tr.y, 90)) continue;
      const p = this.tree(tr.kind, tr.v, this.turned(s, tr.n));
      const struck = !still && chopped.has(tr.n);
      add(tr.d, () => {
        if (!p) return;
        if (faded) g.globalAlpha = 0.55;
        let lean = close && !plain ? treeLean(tr.kind, t, tr.x, tr.y, tr.n) : 0;
        if (struck) lean += 0.012 * Math.sin(t * 24) * Math.max(0, Math.sin(t * 4.4)) ** 3;
        drawSwaying(g, p.body, tr.x, tr.y, p.bw, p.up, p.bh, tr.k, lean);
        g.globalAlpha = 1;
      }, fits(p, tr.x, tr.y, tr.k), `t${tr.n}`, p, struck ? t : 0, false, hides(p, tr.x, tr.y, tr.k));
    }
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const { tree: tr, at, season: when } = this.falls[i];
      const age = t - at;
      if (age > FALL + CLEAR || still) { this.falls.splice(i, 1); continue; }
      const p = this.tree(tr.kind, tr.v, when);
      const fall = clamp(0.12 + age / FALL);
      if (p && seen(tr.x, tr.y, 100)) add(tr.d + 1, () => {
        g.globalAlpha = 1 - ease((age - FALL) / CLEAR);
        drawFelling(g, p.body, tr.x, tr.y, p.bw, p.up, p.h, tr.k, fall, 1, t, p.shade, p.w);
        drawDust(g, tr.x + 34 * tr.k, tr.y, (fall - 0.78) / 0.22, 1.7, tr.n);
        g.globalAlpha = 1;
      }, about(tr.x, tr.y, 125, 110, 60), `f${tr.n}`, p, t, true);
    }
    const chosen = (type: string, id: number, house: number) => over.picked?.type === type && over.picked.id === id && (over.picked.house ?? 0) === house;
    for (const { d: dale, house } of all) {
      for (const [n, due] of dale.saplings) {
        const tr = this.spot(n);
        if (!seen(tr.x, tr.y)) continue;
        const p = this.tree('birch', n % 8, lies, 0.2 + 0.7 * (1 - Math.max(0, due - s.tick) / TREE_GROWS));
        add(tr.d, () => { if (p) drawSwaying(g, p.body, tr.x, tr.y, p.bw, p.up, p.bh, tr.k, close && !plain ? treeLean('birch', t, tr.x, tr.y, n) * 1.4 : 0); }, fits(p, tr.x, tr.y, tr.k), `s${n}`, p);
      }
      for (const [n, left] of dale.rocks) {
        if (land && Math.max(0, s.realm!.owner[land.of[n]]) !== house) continue;
        const [x, y, d] = this.ground.at(n);
        if (!seen(x, y)) continue;
        const p = this.rock(n, left, lies);
        add(d, () => body(p, x, y), fits(p, x, y), `r${n}`, p);
      }
    }

    // Buildings, with whatever moves about them, and the hands at work there.
    const folk: { o: Person; d: number }[] = [];
    const ponies: { o: Pony; d: number; fade?: number }[] = [];
    const beasts: Stray[] = [];
    const size = Math.max(1.12, 1.12 / Math.sqrt(z));
    const smokes: { x: number; y: number; k: number; id: number }[] = [];
    const glows: { x: number; y: number; r: number; a: number }[] = [];
    const through = (s.tick % SEASON) / SEASON;
    const dusk = season === 3 ? 0.85 : season === 2 ? ease((through - 0.35) / 0.6) * 0.8 : season === 0 ? 0.35 * (1 - ease(through / 0.4)) : 0;
    let household = 0;
    const reeks: { x: number; y: number; k: number; w: number }[] = [];
    const worker = (b: Building, i: number, x: number, y: number, d: number, act: Person['act'], dx = 0, dy = 0, walk = 0, pace = 0, role: Person['role'] = 'worker', props = true) => {
      const o: Person = { x, y, dx, dy, walk, act, t: t + b.id * 0.37 + i * 1.9, id: b.id * 7 + i * 3 + 1, role, season, pace, k: 1.12, props, near };
      // From one job to the next he goes on his feet, and takes up the tool when he gets there.
      const at = this.place((b.id * 8 + household) * 4 + i, x, y, dt, passed);
      if (at) { o.x = at.x; o.y = at.y; o.dx = Math.cos(at.a); o.dy = Math.sin(at.a); o.walk = at.walk; o.stretch = at.stretch; o.rush = at.rush; o.pace = 1; o.act = null; d += at.y - y; }
      folk.push({ d, o });
    };
    for (const { d: dale, house } of all) for (const b of dale.buildings) {
      const [x, y, d] = this.ground.at(b.node);
      if (!seen(x, y, 150)) continue;
      const working = atWork(b);
      household = house;
      const picked = chosen('building', b.id, house);
      const v = this.variant(b);
      const lived = (b.kind !== 'cottage' || isHome(b)) && !shut[house];
      const war = s.war;
      const fire = war ? ((b.up ? war.bands.length : b.masonAt) ? this.host()?.alight(s, house, b, clock) ?? 0 : 0) : 0;
      const held0 = !!war && isTower(b) && (shut[house] || war.sieges.some(q => q.building === b.id && q.against === house));
      if (war && (fire > 0 || (b.masonAt > 0 && !b.up && !b.mason && s.tick - b.masonAt < SMOULDERS))) {
        // The smoke of it is seen from the next dale, and hangs about the ruin long after.
        const k = b.up ? fire : Math.max(fire, 0.3 * (1 - (s.tick - b.masonAt) / SMOULDERS));
        for (const f of FIRES(b.kind, b.level, v).slice(0, 2)) reeks.push({ x: x + f.x, y: y + f.y + (b.up ? 0 : 16), k, w: f.w });
        if (this.douse(s, b, house)) this.buckets(b, house, x, y, d, t, still, near, size, season, folk);
      }
      const own = b.id * 8 + house;
      const stands = b.kind !== 'bridge' || !b.up;
      const p = stands ? this.house(b, this.turned(s, b.id)) : null;
      const poles = b.mason && stands ? this.works(b, season) : null;
      // What turns, turns; the washing and the banners hang still on a slow machine.
      const turns = working && (b.kind === 'mill' || b.kind === 'fulling');
      const lt = plain ? (turns ? held(own + 1e8, 2) : STOOD) : t;
      const flutter = plain ? 0.4 : wind(t, x, y);
      const looks = (working ? 1 : 0) + (lived ? 2 : 0) + (alarm[house] ? 4 : 0) + (held0 ? 8 : 0) + (b.fire > s.tick ? 16 : 0) + (shut[house] ? 32 : 0) + (poles ? 64 : 0);
      if (stands) add(d + 4, () => {
        if (faded && !picked) g.globalAlpha = 0.66;
        body(p, x, y);
        if (poles) body(poles, x, y);
        if (b.up && z > 0.42 && seen(x, y, 110)) {
          g.translate(x, y);
          drawLive(g, b.kind, b.level, v, { on: working || (!RECIPES[b.kind] && b.kind !== 'fishery'), t: lt + b.id * 1.7, season, wind: flutter, house, lived, alarm: alarm[house], shut: held0, robbed: war !== null && (b.fire > s.tick || shut[house]) && (b.kind === 'vaccary' || b.kind === 'sheepfold') });
          g.translate(-x, -y);
        }
        if (fire > 0.01) { const down = b.up ? 0 : 15; g.translate(x, y + down); drawFire(g, b.kind, b.level, v, fire, t + b.id, wind(t, x, y)); g.translate(-x, -y - down); }
        g.globalAlpha = 1;
      }, fits(p, x, y), `b${own}`, p, fire > 0.01 ? t : looks + (turns ? lt : 0));
      if (b.kind === 'bridge' && b.up) { const w = this.bridge(b, lies); add(w.d - 20, () => body(w.kept, w.x, w.y), fits(w.kept, w.x, w.y), `d${own}`, w.kept); }
      if (b.pile) {
        const goods = GOODS.flatMap(k => Array<Good>(Math.min(4, b.pile![k])).fill(k));
        if (goods.length) { const p = this.heap(goods, season); const [hx, hy] = [x - 30, y + 32]; if (p) { layShade(h, p, hx, hy); add(d + 34, () => body(p, hx, hy), fits(p, hx, hy), `i${own}`, p); } }
      }
      const { smoke: flues, glow: fires, work } = ANCHORS(b.kind, b.level, v);
      if (b.up && lived) {
        for (const f of flues) if (f.always || working) smokes.push({ x: x + f.x, y: y + f.y, k: f.k, id: b.id });
        if (dusk > 0.05) for (const f of fires) glows.push({ x: x + f.x, y: y + f.y, r: f.r, a: (plain ? Math.round(dusk * 8) / 8 : dusk) * (season === 3 ? 0.6 : 0.8) });
      }
      if (alarm[house] && b.kind === 'watch' && b.up) reeks.push({ x: x + 10, y: y - (b.level < 3 ? 44 : 50) - b.level * 3, k: 0.8, w: 10 });
      if (!close && z < 0.45) continue;
      // The watch does not come down with the rest.
      if (b.kind === 'watch' && b.up && (b.staff > 0 || shut[house]) && work[0]) { const a = work[0]; worker(b, 0, x + a.x, y + a.y, d + a.y + 6, alarm[house] ? 'cheer' : 'shade'); continue; }
      if (shut[house]) continue;
      // Hens scratch about most doors, and a dog lies by some.
      if (close && b.up && lived && season !== 3 && (b.kind === 'cottage' || b.kind === 'farm' || b.kind === 'hall')) {
        const hens = b.kind === 'cottage' ? (hash(b.id, 11) < 0.4 ? 2 : 0) : 3;
        const { dog, hens: [ax, ay], over: [ox, oy] } = YARDS[b.kind]!;
        for (let i = 0; i < hens; i++) beasts.push({ kind: 'hen', x: x + ax + ((i + hash(b.id, i + 20)) / hens - 0.5) * 2 * ox, y: y + ay + (hash(b.id, i + 30) - 0.5) * 2 * oy, d: d + ay, id: b.id * 9 + i });
        if (hash(b.id, 12) < (b.kind === 'cottage' ? 0.14 : 0.9)) beasts.push({ kind: 'dog', x: x + dog[0], y: y + dog[1], d: d + dog[1], id: b.id * 9 + 8, roam: 0.45 });
      }
      if (b.staff < 1 && !b.mason) continue;
      const rests = work.filter(a => a.act === 'carry' || a.act === 'none');
      const tasks = work.filter(a => a.act !== 'carry' && a.act !== 'none');
      if (!b.up || b.mason) {
        const busy = b.mason ? s.tick < b.masonAt : b.sown === 1;
        const n = Math.max(1, b.staff);
        for (let i = 0; i < n && i < 2; i++) worker(b, i, x - 20 + i * 38, y + 27 + i * 3, d + 40, busy ? 'hammer' : null, busy ? (i ? -1 : 1) : 0, busy ? -0.25 : 0, 0, 0, 'mason');
        if (!b.up) continue;
      }
      if (b.kind === 'farm') { this.farm(b, dale, season, t, still, x, y, d, rests, worker, beasts); continue; }
      const away = GOES_OUT.has(b.kind) && dale.walkers.some(w => (w.role === 'out' || w.role === 'back') && w.to === b.id);
      for (let i = away ? 1 : 0; i < b.staff && i < 3; i++) {
        const a = working ? tasks[i % Math.max(1, tasks.length)] ?? rests[0] : rests[i % Math.max(1, rests.length)] ?? tasks[0];
        if (!a) continue;
        const act = working && a.act !== 'carry' && a.act !== 'none' ? a.act : null;
        if (act === 'saw' && i > 0) continue; // one drawing is both sawyers
        const side = a.x > 0 ? -1 : 1;
        worker(b, i, x + a.x, y + a.y, act === 'saw' ? d + 26 : d + a.y + 6, act, act ? side : 0, act ? 0.32 : 0, 0, 0, 'worker', act !== 'saw' && act !== 'knead');
      }
    }
    for (const a of this.flock) if (z > (a.kind === 'heron' ? 0.6 : 0.42) && seen(a.x, a.y, 30)) beasts.push(a);
    // Nobody is there one moment and gone the next.
    for (const p of this.loiter.values()) p.on = false;
    for (const p of this.lie.idle) { const q = this.loiter.get(p.id); if (q) { q.x = p.x; q.y = p.y; q.d = p.d; q.on = true; } else this.loiter.set(p.id, { ...p, on: true, k: still || this.frame < 4 ? 1 : 0 }); }
    for (const [id, p] of this.loiter) {
      p.k = still ? (p.on ? 1 : 0) : clamp(p.k + (p.on ? dt : -dt) * 1.4);
      if (!p.on && p.k <= 0) this.loiter.delete(id);
      else if (close && seen(p.x, p.y, 30)) folk.push({ d: p.d, o: { x: p.x, y: p.y, dx: 0, dy: 0, walk: 0, t, id, role: 'settler', season, pace: 0, k: 1.1, near, fade: p.k } });
    }
    if (z > 0.7) { this.stage(s, all, season, t, dt, seen); this.live(t, season, seen, near, folk, beasts, ponies, add, g, h, held); }

    // Flags, and the loads that wait at them.
    for (const { d: dale, house } of all) for (const f of dale.flags) {
      const [x, y, d] = this.ways.at(f.node);
      if (!seen(x, y, 50)) continue;
      // A full flag is news only on your own paths.
      const full = !house && f.goods.length >= FLAG_CAP;
      const p = f.goods.length ? this.heap(f.goods.map(l => l.g), season) : null;
      if (p) { layShade(h, p, x + 1, y + 10); add(d + 9, () => body(p, x + 1, y + 10), fits(p, x + 1, y + 10), `h${f.node}`, p); }
      const ft = held(f.node + 2e8, 7);
      add(d + 1, () => this.flag(g, x, y, ft, full, season, house), about(x, y, 34, 36, 14), `g${f.node}`, full, ft, true);
    }

    // Everybody on the move.
    const spans = all.flatMap(({ d: dale }) => dale.buildings.filter(b => b.kind === 'bridge' && b.up).map(b => { const { x, y } = this.bridge(b, lies); const [a, c] = this.ways.banks(b).map(n => this.ways.at(n)); return { b, x, y, w: Math.abs(a[0] - c[0]) / 2 + 14, h: Math.abs(a[1] - c[1]) / 2 + 22, front: -1 }; }));
    /** Those on the road, who may meet. */
    const goers: Person[] = [];
    const splash: { x: number; y: number; id: number }[] = [];
    const move = (key: number, l: Line, far: number, way: number, going: boolean, k: number, side = 0, stride = STRIDE, dry = false) => {
      const p = along(l, stepsAt(l, far));
      const [dx, dy] = [p.dx * way, p.dy * way];
      const m = Math.hypot(dx, dy) || 1;
      const [x, y] = [p.x - (dy / m) * side, p.y + (dx / m) * side];
      const a = this.gait(key, x, y, dx, dy, going, k, dt, stride);
      if (p.over === WET && !dry && going && close && !still) splash.push({ x, y, id: key });
      if (p.over === DECK) for (const c of spans) if (Math.abs(c.x - x) < c.w && Math.abs(c.y - y) < c.h) c.front = Math.max(c.front, p.d + 24);
      if (near) this.looks(a, key, p, t);
      return { x, y, d: p.d + (p.over === DECK ? 24 : 3), a, slope: clamp(p.climb * way * 2.4, -1, 1) };
    };
    const total = (l: Line) => l.far[l.far.length - 1];
    if (!this.hosts?.hot.length && this.held.size > 300) this.held.clear();
    if (!this.hosts?.hot.length && this.away.size) this.away.clear();
    for (const { r, l, house, land: m } of roads) {
      const c = r.c;
      if (!c || shut[house]) continue;
      const going = c.i !== c.to;
      const last = r.path.length - 1;
      const key = r.id * 8 + house;
      // The whole errand is timed as one, so that he goes at one pace over long steps and short, and stops once.
      let e = this.errands.get(key);
      if (!e || e.to !== c.to || e.from > last || (going && (c.t0 >= e.t1 || c.t0 < e.t0))) {
        let t1 = c.t0;
        const way = Math.sign(c.to - c.i);
        for (let i = c.i; i !== c.to; i += way) t1 += stepTicks(m, r.path[i], r.path[i + way], r.track);
        this.errands.set(key, (e = { to: c.to, from: c.i, t0: c.t0, t1, lead: e?.lead ?? (way || 1), seen: this.frame }));
      }
      e.seen = this.frame;
      const way = going ? Math.sign(c.to - c.i) : Math.sign(e.lead) || 1;
      const long = total(l);
      // He stops beside the heap at a flag, not on it; a pony and its man want more room.
      const room = Math.min(long * 0.24, r.pony ? 20 : 13);
      const stop = (i: number) => clamp(l.far[Math.round((i * (l.far.length - 1)) / Math.max(1, last))], room, long - room);
      let far = stop(c.i);
      let stoop = 0;
      if (going && !still) {
        const all = Math.max(1, e.t1 - e.t0);
        const now = clock - e.t0;
        const from = e.from === 0 || e.from === last ? Math.min(STOOP, all * 0.1) : 0;
        const to = e.to === 0 || e.to === last ? Math.min(STOOP, all * 0.1) : 0;
        const walk = all - from - to;
        far = stop(e.from) + (stop(e.to) - stop(e.from)) * stroll((now - from) / walk, Math.min(0.15, 4 / walk));
        stoop = Math.max(from && now < from ? 1 - ease(now / from) : 0, to && now > all - to ? ease((now - all + to) / to) : 0);
      } else if (going) far = (stop(c.i) + stop(c.i + way)) / 2;
      const wait = this.aside(key, l, far, dt, still, passed);
      far = wait.far;
      const [on, face] = wait.held ? [wait.way !== 0, wait.way || way] : [going, way];
      if (wait.held) stoop = 0;
      const stride = c.load ? LADEN : STRIDE;
      if (r.pony) {
        // He leads it by the head, on the near side; when they turn about he walks round to it.
        e.lead += Math.sign(way - e.lead) * Math.min(Math.abs(way - e.lead), still ? 2 : dt * 2.4 + passed * 0.12);
        const p = move(key, l, far - way * 5, face, on, size, 0, PONY, r.track);
        const o = move(key + 4e6, l, clamp(far + e.lead * 15, 0, long), face, on, size, 4, STRIDE, r.track);
        if (seen(p.x, p.y)) ponies.push({ d: p.d, fade: wait.fade, o: { x: p.x, y: p.y, ...legs(p.a), loads: [c.load?.g ?? null, c.second?.g ?? null], t, id: r.id, season, k: size, near, hand: [o.x, o.y - 9.6 * size] } });
        if (seen(o.x, o.y)) { const who: Person = { x: o.x, y: o.y, ...legs(o.a), t, id: r.id * 5 + house, role: 'carrier', season, k: size, stoop, slope: o.slope, near, fade: wait.fade }; folk.push({ d: o.d, o: who }); goers.push(who); }
        continue;
      }
      const p = move(key, l, far, face, on, size, going ? 1.6 : 4, stride, r.track);
      if (seen(p.x, p.y)) { const who: Person = { x: p.x, y: p.y, ...legs(p.a), load: c.load?.g ?? null, t, id: r.id * 5 + house, role: 'carrier', season, k: size, stoop, tired: c.stuck, wait: c.stuck, slope: p.slope, near, fade: wait.fade }; folk.push({ d: p.d, o: who }); goers.push(who); }
    }
    for (const { d: dale, net: ways, house, land: m } of all) {
      let flags: Set<number> | null = null;
      if (shut[house]) continue;
      for (const w of dale.walkers) {
        const rough = w.role === 'out' || w.role === 'back';
        const l = rough ? this.trip(w, ways) : this.ways.route(w.path, (flags ??= new Set(dale.flags.map(f => f.node))));
        if (l.box[2] < L - 40 || l.box[0] > R + 40 || l.box[3] < T - 40 || l.box[1] > B + 40) continue;
        const last = w.path.length - 1;
        const going = !w.act && w.i < last;
        const b = ways.building(w.to);
        const good = w.role === 'back' && b ? BRINGS[b.kind]?.[b.turn % (BRINGS[b.kind]?.length ?? 1)] ?? RULES[b.kind].gives : null;
        let far = l.far[w.i * PER];
        if (going) {
          // Timed from door to door, as the carriers are.
          let [t0, t1] = [w.t0, w.t0];
          const ticks = (i: number) => (rough ? OFFROAD_STEP : stepTicks(m, w.path[i], w.path[i + 1]));
          for (let i = 0; i < w.i; i++) t0 -= ticks(i);
          for (let i = w.i; i < last; i++) t1 += ticks(i);
          far = still ? (far + l.far[(w.i + 1) * PER]) / 2 : total(l) * stroll((clock - t0) / Math.max(1, t1 - t0), Math.min(0.15, 4 / Math.max(1, t1 - t0)));
        }
        const wait = this.aside(w.id * 8 + house + 8e6, l, far, dt, still, passed);
        const p = move(w.id * 8 + house + 8e6, l, wait.far, wait.way || 1, wait.held ? wait.way !== 0 : going, size, 0, good ? LADEN : STRIDE);
        if (!seen(p.x, p.y)) continue;
        if (w.act && b && !wait.held) { this.toil(b, w, p.x, p.y, p.d, t, folk, season, near); continue; }
        const who: Person = { x: p.x, y: p.y, ...legs(p.a), load: good, t, id: w.id * 5 + house, role: w.role === 'builder' ? 'mason' : w.role === 'carrier' ? 'carrier' : 'worker', season, k: size, slope: p.slope, near, fade: wait.fade };
        folk.push({ d: p.d, o: who });
        goers.push(who);
      }
    }
    this.mustered = 0;
    if (s.war && (s.war.bands.length || this.hosts?.busy || this.lie.practice.length || all.some(q => q.d.guard?.shut || q.d.guard?.men.bill || q.d.guard?.men.bow || q.d.guard?.men.horse || (q.d.guard?.post ?? -1) >= 0))) this.host()?.muster({ s, dales: all.map(q => q.d), bands: this.trouble.bands, dry: [0, 0], g, h, t, dt, clock, passed, season, size, near, frame: this.frame, seen, add: (d: number, draw: () => void) => { this.mustered++; add(d, draw); }, folk, beasts, ponies, smokes, splash, heap: goods => this.heap(goods, season), practice: close ? this.lie.practice : [] });
    else if (s.war && hostsHere()) this.host()?.quiet(all.map(q => q.d));
    // Two who pass on the road look at each other and nod.
    if (near && !still) for (let i = 0; i < goers.length; i++) for (let j = i + 1; j < goers.length; j++) {
      const [a, b] = [goers[i], goers[j]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const m = Math.hypot(dx, dy);
      if (m > 34 || m < 1 || a.dx * b.dx + a.dy * b.dy > 0.2 || (a.pace! < 0.3 && b.pace! < 0.3)) continue;
      const k = ease((34 - m) / 16);
      if (k <= (a.heed ?? 0) && a.nods) continue;
      a.gaze = turnTo(a, dx, dy); b.gaze = turnTo(b, -dx, -dy);
      a.heed = b.heed = k; a.nods = b.nods = true;
    }
    // Whoever is on a bridge is seen between its two rails.
    for (const c of spans) if (c.front >= 0) { const p = this.rail(c.b, lies); if (p) add(c.front + 0.5, () => lay(g, p, c.x, c.y), fits(p, c.x, c.y), `a${c.b.id}`, p); }
    if (this.frame % 900 === 0) for (const [k, a] of this.gaits) if (a.seen < this.frame - 900) this.gaits.delete(k);
    if (this.frame % 900 === 200) for (const [k, a] of this.errands) if (a.seen < this.frame - 900) this.errands.delete(k);
    if (this.frame % 900 === 450) for (const [k, a] of this.places) if (a.seen < this.frame - 900) this.places.delete(k);

    // Shadows of whoever moves, and then the whole layer at once.
    // From a little way off a man walking is taken from frames already drawn; one who stands or works is always drawn whole.
    const fine = scale > 1.35 && folk.length < 140 && !plain;
    if (plain && !still) {
      // Whoever walks goes at every frame; who works, at every second; who only stands about, now and then.
      for (const { o } of folk) if (o.pace === 0 && !o.fade) o.t += held(o.id + 3e8, o.act ? 2 : 5) - t;
      beasts.forEach((a, i) => { if (!a.go) beasts[i] = { ...a, t: (a.t ?? t) + held(a.id + 5e8, a.kind === 'sheep' ? 7 : 4) - t }; });
    }
    const beastly = (a: Stray): Animal => ({ x: a.x, y: a.y, t: a.t ?? t, id: a.id, season, roam: a.roam, flip: a.flip, go: a.go, near });
    for (const { o } of folk) { o.fine = fine || (scale > 0.8 && !plain && o.pace !== 1 && !o.as); o.rough = plain; }
    if (!spare) {
      for (const { o } of folk) { h.globalAlpha = o.fade ?? 1; castPerson(h, o); }
      for (const p of ponies) { h.globalAlpha = p.fade ?? 1; pony(null, h, p.o); }
      for (const a of beasts) { h.globalAlpha = a.fade ?? 1; animal(null, h, a.kind, beastly(a)); }
      h.globalAlpha = 1;
    }
    if (!faded && !plain) drawFlock(null, h, L, T, R, B, t, season);
    for (const { d, o } of folk) { const k = o.k ?? 1; const works = !!o.act && (!o.pace || o.act === 'plough'); add(d, () => person(g, o), works ? about(o.x, o.y, 60 * k, 48 * k, 20 * k) : [o.x - 20 * k, o.y - 38 * k, o.x + 32 * k, o.y + 12 * k], `p${o.id}${o.role}`, o.act, o.t + o.walk, true, works || o.load ? undefined : [o.x - 10 * k, o.y - 28 * k, o.x + 24 * k, o.y + 7 * k], on => castPerson(on, o), o.fade); }
    for (const p of ponies) add(p.d, () => { g.globalAlpha = p.fade ?? 1; pony(g, null, p.o); g.globalAlpha = 1; }, about(p.o.x, p.o.y, 62, 50, 26), `y${p.o.id}`, null, p.o.t, true, undefined, on => pony(null, on, p.o), p.fade);
    for (const a of beasts) add(a.d, () => { g.globalAlpha = a.fade ?? 1; animal(g, null, a.kind, beastly(a)); g.globalAlpha = 1; }, a.kind === 'ox' || a.kind === 'cow' || a.kind === 'pony' ? about(a.x, a.y, 52, 46, 24) : about(a.x, a.y, a.kind === 'hen' || a.kind === 'goose' ? 14 : 22, 20, 10), `e${a.id}${a.kind}`, a.fade, a.t ?? t, true, undefined, on => animal(null, on, a.kind, beastly(a)), a.fade);
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      const age = (t - p.at) / p.long;
      if (age >= 1 || still) { this.puffs.splice(i, 1); continue; }
      add(p.d, () => drawDust(g, p.x, p.y, age, p.k, p.id), about(p.x, p.y, 44 * p.k, 50 * p.k, 16 * p.k), `u${p.id}`, null, t, true);
    }
    for (const p of splash) add(p.y - TOP + 200, () => drawSplash(g, p.x, p.y, frac(t * 2.2 + hash(p.id, 1)), 0.55, p.id), about(p.x, p.y, 16, 22, 10), `w${p.id}`, null, t, true);
    const reach = (m: { x: number; y: number; k: number }): Box => [m.x - 26 * m.k, m.y - 74 * m.k, m.x + 112 * m.k, m.y + 14 * m.k];
    const drift = smokes.filter(m => seen(m.x, m.y, 70)).map((m, i) => ({ ...m, k: m.k * 1.05, t: held(m.id * 4 + (i & 3) + 6e8, 4) }));
    if (spare) {
      drift.forEach((m, i) => spare.note(false, `m${m.id}/${i}`, null, m.t, ...reach(m)));
      glows.forEach((a, i) => spare.note(true, `l${i}`, null, a.a, ...about(a.x, a.y, a.r * 2, a.r * 2, a.r * 2)));
      reeks.forEach((m, i) => { if (seen(m.x, m.y, 190)) spare.note(false, `k${i}`, null, t, m.x - 100, m.y - 190, m.x + 190, m.y + 30); });
    }
    const want = spare?.settle();
    const turn = this.store.turn;
    const [dawn, day] = turn < 1 ? [(season + 3) % 4, 1 + 0.4 * turn] : [season, through];
    const shade = SHADE_ALPHA * (faded ? 0.7 : 1) * (season === 3 ? 0.82 : 1);
    if (spare) { g = spare.still; [cx, cy] = [spare.left, spare.top]; }
    g.save();
    if (spare && want) {
      spare.cut();
      ready();
      const on = (x: number, y: number, w: number, h: number) => want((x + X) / scale, (y + Y) / scale, (x + w + X) / scale, (y + h + Y) / scale);
      plates.ground.lay(g, on, X - cx, Y - cy);
      world();
      drawWater(g, this.ground, L, T, R, B, STOOD, season);
      plates.laid.lay(g, on, X - cx, Y - cy);
      world();
      if (land && over.view === 'dale') this.merestones(g, h, s, land, season, seen);
      for (const f of later) f();
    }
    if (!spare || want) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = shade;
      g.drawImage(this.shadow, L * scale - cx, T * scale - cy, sw / part, sh2 / part);
      g.globalAlpha = 1;
      world();
    }

    things.sort((a, b) => a.d - b.d);
    if (!spare) for (const th of things) th.draw();
    else {
      if (want) for (const th of things) if (!th.goes && (!th.box || want(...th.box))) th.draw();
      if (want) for (const a of glows) if (seen(a.x, a.y)) { g.globalAlpha = a.a; glow(g, a.x, a.y, a.r * 1.5, STOOD); }
      g.restore();
      // What is chosen is drawn over the light, so with anything chosen the whole screen is made up again.
      const lit = `${dawn}/${lightStep(day)}`;
      const busy = over.picked !== null || over.placing !== null || over.from !== null || over.posting || over.view !== 'dale';
      // And once more when it no longer is, to be rid of it.
      const all = busy || this.lit !== lit;
      this.lit = busy ? '' : lit;
      g = screen;
      [cx, cy] = [X, Y];
      g.save();
      const shown = spare.show(g, all, lit, (c, rects) => { c.setTransform(dpr, 0, 0, dpr, 0, 0); drawLight(c, width, height, dawn, 0, day, false, rects); });
      ready();
      this.goers(g, spare.move, c => { g = c; }, things, shown, shade);
      world();
    }

    // The air.
    if (!spare) for (const a of glows) if (seen(a.x, a.y)) { g.globalAlpha = a.a; glow(g, a.x, a.y, a.r * 1.5, plain ? STOOD : t); }
    g.globalAlpha = 1;
    for (const m of drift) smoke(g, m.x, m.y, m.t + m.id * 3, m.k, wind(m.t, m.x, m.y), close && !plain ? 18 : 9);
    for (const m of reeks) if (seen(m.x, m.y, 190)) reek(g, m.x, m.y, t, (0.62 + m.k * 0.7) * (m.w < 20 ? 0.62 : 0.8 + m.w / 160), wind(t, m.x, m.y), Math.round((close && !plain ? 24 : 14) * (0.4 + m.k * 0.6)));
    if (!faded && !plain) drawFlock(g, null, L, T, R, B, t, season);
    // From far off the shade of a cloud is no more than a stain, so it fades out.
    if (!plain) drawCloudShade(g, L, T, R, B, t, season, clamp((z - 0.55) / 0.2));
    if (land && s.saga) this.veil(g, s, land, L, T, R, B, season);
    g.restore();
    if (!spare) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const air = plain ? 0 : faded ? 0.4 : close ? 1 : 0.65;
      // The first snow comes a little before the ground is white.
      const early = season === 2 ? ease((through - 0.965) / 0.035) : 0;
      if (air) drawWeather(g, width, height, season === 2 ? t + 1554 : t, season, air * (1 - early * 0.7));
      if (air && early > 0) drawWeather(g, width, height, t, 3, air * early);
      drawLight(g, width, height, dawn, plain ? 0 : t, day);
    }
    world();

    // What is chosen, and what is being chosen, over the light so that it is always plain.
    if (over.picked?.type === 'road') {
      const r = net.road(over.picked.id);
      if (r) { g.beginPath(); trace(g, this.ways.line(r.path)); g.lineCap = g.lineJoin = 'round'; g.lineWidth = 8 / Math.sqrt(z); g.strokeStyle = 'rgba(14,20,16,.5)'; g.stroke(); g.lineWidth = 4 / Math.sqrt(z); g.strokeStyle = mark.pick; g.stroke(); }
    }
    if (over.picked?.type === 'flag') for (const { d: dale, house } of all) for (const f of dale.flags) if (chosen('flag', f.id, house)) { const [x, y] = this.ways.at(f.node); ring(g, x, y, 21, z, 1, mark.pick); }
    if (over.picked?.type === 'building') for (const { d: dale, house } of all) for (const b of dale.buildings) if (chosen('building', b.id, house)) this.corners(g, b, dale, season, z);
    if (over.picked?.type === 'band') this.about(g, s, over.picked.id, z);
    if (land && (over.view === 'land' || over.picked?.type === 'manor')) this.bound(g, s, land, over, z, seen, season);
    this.choosing(g, s, over, season, t, z, seen);
    askAbout(this.hands);
    if (this.hands.help && this.whole !== 'none') this.hands.help = false;
    this.hands.turn();
  }

  /**
   * Whoever goes about, over what stands, which has been drawn already: their shadows, and then themselves from the furthest to the nearest. He that has something
   * before him is drawn on `aside` first, and whatever hides him taken out of him there.
   */
  private goers(g: CanvasRenderingContext2D, aside: CanvasRenderingContext2D, /** Have them draw on this one. */ on: (c: CanvasRenderingContext2D) => void, things: readonly Thing[], shown: (x0: number, y0: number, x1: number, y1: number) => boolean, shade: number): void {
    const meet = (a: Box, b: Box) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const open: Thing[] = [];
    const behind: { th: Thing; by: [Kept, Box, Box][] }[] = [];
    things.forEach((th, i) => {
      if (!th.goes || !shown(...th.box!)) return;
      const by: [Kept, Box, Box][] = [];
      for (let j = i + 1; j < things.length; j++) {
        const q = things[j];
        if (q.goes || !q.box || !meet(q.box, th.box!)) continue;
        const p = q.of as Kept | null | undefined;
        if (!p?.body) continue;
        // Its picture lies in its box as it was fitted there.
        const k = (q.box[2] - q.box[0]) / (p.w * 2);
        const x = (q.box[0] + q.box[2]) / 2 - p.bw * k;
        const all: Box = [x, q.box[1], x + p.bw * 2 * k, q.box[1] + p.bh * k];
        const body = q.solid ?? all;
        if (meet(body, th.solid ?? th.box!)) by.push([p, all, body]);
      }
      if (by.length) behind.push({ th, by }); else open.push(th);
    });
    for (const th of open) if (th.cast) { g.globalAlpha = shade * (th.fade ?? 1); th.cast(g); }
    g.globalAlpha = 1;
    if (behind.length) {
      const { canvas } = aside;
      aside.setTransform(1, 0, 0, 1, 0, 0);
      aside.clearRect(0, 0, canvas.width, canvas.height);
      aside.setTransform(g.getTransform());
      const at = g.getTransform();
      on(aside);
      for (const { th, by } of behind) {
        if (th.cast) { aside.globalAlpha = shade * (th.fade ?? 1); th.cast(aside); aside.globalAlpha = 1; }
        th.draw();
        const b = th.box!;
        aside.globalCompositeOperation = 'destination-out';
        for (const [p, all, body] of by) {
          // Of what hides him, only as much as he covers.
          const [x0, y0, x1, y1] = [Math.max(b[0], body[0]), Math.max(b[1], body[1]), Math.min(b[2], body[2]), Math.min(b[3], body[3])];
          if (x1 - x0 < 0.5 || y1 - y0 < 0.5) continue;
          const [fx, fy] = [p.body.width / (all[2] - all[0]), p.body.height / (all[3] - all[1])];
          aside.drawImage(p.body, (x0 - all[0]) * fx, (y0 - all[1]) * fy, (x1 - x0) * fx, (y1 - y0) * fy, x0, y0, x1 - x0, y1 - y0);
        }
        aside.globalCompositeOperation = 'source-over';
      }
      on(g);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(canvas, 0, 0);
      g.setTransform(at);
    }
    for (const th of open) th.draw();
  }

  /** The way out to a tree, a rock or the water, ending beside it and not in it. */
  private trip(w: Walker, ways: Net): Line {
    const b = ways.building(w.to);
    const out = w.role === 'out';
    const far = out ? w.path[w.path.length - 1] : w.path[0];
    const [bx, by] = this.ground.flat(b?.node ?? far);
    const a = b && ANCHORS(b.kind, b.level, this.variant(b)).work[0];
    const home: P2 = [bx + (a?.x ?? 0), by + (a?.y ?? 20)];
    let away: P2 = this.ways.spot(far);
    if (b?.kind === 'woodcutter') { const t = this.spot(far); away = [t.x - 13.5, t.d + 1.5]; }
    else if (b?.kind === 'quarry') { const [x, y] = this.ground.flat(far); away = [x - 27, y + 9]; }
    else if (b?.kind === 'fishery') away = this.bank(far).at;
    return this.ways.line(w.path, out ? { from: home, to: away } : { from: away, to: home });
  }
  /** Where a man stands to fish, and the way he looks. */
  private bank(n: number): { at: P2; dx: number; dy: number } {
    const [x, y] = this.ground.flat(n);
    const wet = around(this.map, n).find(k => this.map.ground[k] === 'w');
    if (wet === undefined) return { at: [x, y], dx: 0, dy: 1 };
    const [wx, wy] = this.ground.flat(wet);
    const m = Math.hypot(wx - x, wy - y);
    const [dx, dy] = [(wx - x) / m, (wy - y) / m];
    let k = 0;
    while (k < 60 && this.ground.shore(x + dx * (k + 5), y + dy * (k + 5)) < 0) k += 3;
    return { at: [x + dx * k, y + dy * k], dx, dy };
  }
  /** A man at the far end of his errand, doing what he went for. */
  private toil(b: Building, w: Walker, x: number, y: number, d: number, t: number, folk: { o: Person; d: number }[], season: Season, near: boolean): void {
    const act: Act = b.kind === 'woodcutter' ? 'chop' : b.kind === 'quarry' || b.kind === 'slate' || b.kind === 'ironpit' ? 'pick' : b.kind === 'fishery' ? 'fish' : b.kind === 'meadow' ? 'mow' : 'dig';
    const q = act === 'fish' ? this.bank(w.path[w.path.length - 1]) : { dx: 1, dy: act === 'chop' ? -0.05 : 0.25 };
    // At a tree or a rock the thing itself is there to be struck.
    folk.push({ d: d + 5, o: { x, y, dx: q.dx, dy: q.dy, walk: 0, act, t: t + hash(w.id, 3) * 5, id: w.id * 5, role: 'worker', season, pace: 0, k: 1.12, props: act !== 'chop' && b.kind !== 'quarry', near } });
  }

  /** The farm's year: a plough team in spring with a sower behind, scythes at harvest, and small jobs about the yard between. */
  private farm(b: Building, dale: GameState, season: Season, t: number, still: boolean, x: number, y: number, d: number, rests: { x: number; y: number }[], worker: (b: Building, i: number, x: number, y: number, d: number, act: Act | null, dx?: number, dy?: number, walk?: number, pace?: number) => void, beasts: { kind: Beast; x: number; y: number; d: number; id: number }[]): void {
    const crop = cropOf(b, dale.harvest);
    const n = b.fields.length;
    const sowing = season === 0 && b.on && b.sown < n;
    const reaping = season === 2 && b.on && b.reaped < crop;
    if ((sowing || reaping) && n) {
      const i = sowing ? b.sown : Math.min(n - 1, Math.floor((b.reaped * b.sown) / Math.max(1, crop)));
      const [fx, fy, fd] = this.ground.at(b.fields[Math.min(n - 1, i)]);
      for (let k = 0; k < b.staff; k++) {
        if (sowing) {
          // Up one furrow and down the next, with a slow swing round at each headland.
          const T = 11;
          const u = (still ? 0.3 : t / T + b.id * 0.3) - k * 0.16;
          const lap = Math.floor(u * 2);
          const f = frac(u * 2);
          const go = ease(f * 1.02);
          const down = lap % 2 === 0 ? 1 : -1;
          const turn = ease((f - 0.84) / 0.16) - (1 - ease(f / 0.16));
          const a = (down > 0 ? 1 : -1) * Math.PI / 2 + turn * (Math.PI / 2);
          const py = fy + down * (go - 0.5) * 34 + (k ? 0 : 0);
          const px = fx - 9 + (hash(lap, b.id) - 0.5) * 6 + k * 9;
          if (!k) worker(b, k, px - Math.cos(a) * 14, py - Math.sin(a) * 14, fd + 12, 'plough', Math.cos(a), Math.sin(a), u * 2 * 36, 1);
          else worker(b, k, px, py, fd + 14, 'sow', Math.cos(a), Math.sin(a), u * 2 * 36, 1);
        } else {
          const u = frac((still ? 0.4 : t / 17) + k * 0.5 + b.id * 0.21);
          worker(b, k, fx - 17 + k * 20, fy + 20 - u * 34, fd + 26 - u * 34, 'scythe', 0.72, -0.5, 0, 0);
        }
      }
      if (reaping) return;
    } else for (let k = 0; k < b.staff; k++) {
      const a = rests[k % Math.max(1, rests.length)] ?? { x: 20, y: 28 };
      worker(b, k, x + a.x - k * 15, y + a.y, d + a.y + 6, season === 3 || k ? null : 'rake', season === 3 || k ? 0 : -1, season === 3 || k ? 0 : 0.35);
    }
    if (season !== 0 || !sowing) beasts.push({ kind: 'ox', x: x + 42, y: y + 16, d: d + 18, id: b.id * 9 + 5 });
  }

  /** Whether there is anybody to put a fire out, and nobody to stop them. */
  private douse(s: GameState, b: Building, house: number): boolean {
    if (b.up || this.trouble.shut[house] || s.tick - b.masonAt > SMOULDERS * 0.6) return false;
    const [x, y] = this.ground.flat(b.node);
    return !s.war!.bands.some(q => { if (q.against !== house || q.stage === 'gather') return false; const [i, j] = this.ground.flat(q.path[Math.min(q.i, q.path.length - 1)]); return Math.hypot(i - x, j - y) < 330; });
  }
  /** The neighbours, with whatever will hold water: some throw, and some run to and fro. */
  private buckets(b: Building, house: number, x: number, y: number, d: number, t: number, still: boolean, near: boolean, size: number, season: Season, folk: { o: Person; d: number }[]): void {
    for (let i = 0; i < 7; i++) {
      const id = b.id * 17 + i + house;
      const own = t + hash(id, 3) * 9;
      const o: Person = { x: 0, y: 0, dx: 0, dy: -1, walk: 0, pace: 0, act: 'bucket', t: own, id, role: 'settler', season, k: size, near };
      if (i < 4) { o.x = x - 34 + i * 22 + hash(id, 4) * 6; o.y = y + 27 + Math.sin(i * 1.2) * 8; o.dx = (1.5 - i) * 0.3; } else {
        // A bow of a path out to the water and back, so that no two run through each other.
        const u = still ? 0.2 + i * 0.1 : frac(own / 9);
        const out = u < 0.5;
        const k = (out ? u : 1 - u) * 2;
        o.x = x - 20 - k * 88 + i * 6; o.y = y + 38 + Math.sin(k * 3) * (out ? 15 : 5) + (i - 4) * 5;
        o.dx = out ? -1 : 1; o.dy = 0.1; o.pace = 1; o.stretch = 1.6; o.walk = own * 26;
      }
      folk.push({ o, d: d + (o.y - y) + 4 });
    }
  }

  /** A band that has been chosen: corners about it on the ground, as about a building, and how much heart it has. */
  private about(g: CanvasRenderingContext2D, s: GameState, id: number, z: number): void {
    const q = this.hosts?.bounds(id);
    const b = s.war?.bands.find(n => n.id === id);
    if (!q || !b) return;
    this.frameOf(g, 0, 0, q[0] - 6, q[1] - 6, q[2] + 6, q[3] + 6, z);
    // How much heart another man's band has left is his to know.
    if (b.side === 0) this.barOver(g, (q[0] + q[2]) / 2, q[1] - 6, q[2] - q[0], b.morale / 100, z);
  }
  private frameOf(g: CanvasRenderingContext2D, x: number, y: number, l: number, t: number, r: number, f: number, z: number): void {
    const k = 1 / Math.sqrt(z);
    const arm = Math.min(16, (r - l) * 0.2) * Math.max(1, k);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const path = () => { g.beginPath(); for (const [cx, cy, i, j] of [[l, t, 1, 1], [r, t, -1, 1], [r, f, -1, -1], [l, f, 1, -1]]) { g.moveTo(x + cx, y + cy + j * arm * 0.85); g.lineTo(x + cx, y + cy); g.lineTo(x + cx + i * arm, y + cy); } };
    path(); g.lineWidth = 5.4 * k; g.strokeStyle = 'rgba(10,18,12,.62)'; g.stroke();
    path(); g.lineWidth = 2.5 * k; g.strokeStyle = mark.pick; g.stroke();
  }
  private barOver(g: CanvasRenderingContext2D, mid: number, top: number, wide: number, bar: number, z: number): void {
    const k = 1 / Math.sqrt(z);
    const w = Math.min(74, wide * 0.72) * Math.max(1, k * 0.9);
    const h = 5 * k;
    const [bx, by] = [mid - w / 2, top - 9 * k - h];
    g.fillStyle = 'rgba(12,12,10,.82)';
    g.fillRect(bx - 1.2 * k, by - 1.2 * k, w + 2.4 * k, h + 2.4 * k);
    g.fillStyle = bar < 0.26 ? '#e8604c' : bar < 0.55 ? '#e4b341' : '#7fd487';
    g.fillRect(bx, by, w * clamp(bar, 0.02), h);
  }

  /** How hard each path is worked. Never by colour alone: the band widens with the load, and a full road carries dark arrows, the way its loads are going. */
  private load(g: CanvasRenderingContext2D, near: { r: Road; ways: Net; dale: GameState; l: Line }[], t: number): void {
    g.lineCap = g.lineJoin = 'round';
    for (const { r, ways, dale, l } of near) {
      const q = roadLoad(dale, r, ways);
      const full = q.level === 'full';
      g.beginPath();
      trace(g, l);
      const w = 5 + q.share * 0.05 + (full ? 2.5 : 0);
      g.globalAlpha = 0.75;
      g.lineWidth = w + 2.4; g.strokeStyle = 'rgba(18,22,18,.5)'; g.stroke();
      g.lineWidth = w;
      g.strokeStyle = full ? '#c8452f' : q.level === 'busy' ? '#e2b61f' : '#3f8f8a';
      g.stroke();
      if (full) {
        const way = r.c && r.c.to < r.c.i ? -1 : 1;
        const long = l.far[l.far.length - 1];
        g.beginPath();
        for (let f = 9 + frac(t * 0.5) * 17; f < long - 6; f += 17) {
          const p = along(l, stepsAt(l, way > 0 ? f : long - f));
          const m = Math.hypot(p.dx, p.dy) || 1;
          const [dx, dy] = [(p.dx / m) * way, (p.dy / m) * way];
          const k = w * 0.42;
          g.moveTo(p.x - dx * k - dy * k, p.y - dy * k + dx * k); g.lineTo(p.x + dx * k * 0.6, p.y + dy * k * 0.6); g.lineTo(p.x - dx * k + dy * k, p.y - dy * k - dx * k);
        }
        g.globalAlpha = 0.9; g.strokeStyle = '#2a0f0a'; g.lineWidth = 1.7; g.stroke();
      }
      g.globalAlpha = 1;
    }
  }

  /** What is chosen: corners about it on the ground, and a bar of how its work or its store stands. */
  private corners(g: CanvasRenderingContext2D, b: Building, dale: GameState, season: Season, z: number): void {
    // A bridge is its span, not the stones at its landing.
    const span = b.kind === 'bridge' && b.up ? this.bridge(b, season) : null;
    const [x, y] = span ? [span.x, span.y] : this.ground.at(b.node);
    const p = span ? span.kept : this.house(b, season);
    const half = RULES[b.kind].size === 1 ? 34 : 46;
    let [l, t, r, f] = b.up && p ? bounds(p) : [-half, -34, half, 30];
    l -= 6; t -= 6; r += 6; f = Math.max(f + 5, 20);
    this.frameOf(g, x, y, l, t, r, f, z);
    const bar = standing(b, dale);
    if (bar !== null) this.barOver(g, x + (l + r) / 2, y + t, r - l, bar, z);
  }

  /** The marks for whatever the player is placing or leading. */
  private choosing(g: CanvasRenderingContext2D, s: GameState, over: Overlay, season: Season, t: number, z: number, seen: (x: number, y: number, m?: number) => boolean): void {
    const big = Math.max(1, 0.8 / Math.sqrt(z));
    const cross = (x: number, y: number) => { for (const [w, c] of [[6, 'rgba(20,12,10,.6)'], [3.2, mark.bad]] as [number, string][]) { g.lineCap = 'round'; g.strokeStyle = c; g.lineWidth = w * big; g.beginPath(); g.moveTo(x - 10, y - 7); g.lineTo(x + 10, y + 7); g.moveTo(x + 10, y - 7); g.lineTo(x - 10, y + 7); g.stroke(); } };
    if (over.placing || over.view === 'ground') for (const [n, sz] of this.marks(s, over.placing)) {
      const [x, y] = this.ground.at(n);
      if (!seen(x, y, 10) || n === over.hover) continue;
      // A disc lying on the ground, wider for a larger building; in the ground view a wide one has a ring as well.
      const q = (sz === 3 ? 13 : sz === 2 ? 9.5 : 6.5) * big;
      g.fillStyle = 'rgba(255,253,242,.8)';
      g.strokeStyle = 'rgba(28,37,34,.75)';
      g.lineWidth = 1.3 * big;
      g.beginPath(); g.ellipse(x, y, q, q * 0.62, 0, 0, 7); g.fill(); g.stroke();
      if (sz === 3) { g.beginPath(); g.ellipse(x, y, q * 0.5, q * 0.31, 0, 0, 7); g.stroke(); }
    }
    if (over.posting) {
      // Anywhere a man can stand will do; the marks are where it tells: flags, fords and doors.
      for (const n of this.postsOf(s)) {
        const [x, y] = this.ways.at(n);
        if (!seen(x, y, 10) || n === over.hover) continue;
        const q = 6.5 * big;
        g.fillStyle = 'rgba(255,253,242,.8)'; g.strokeStyle = 'rgba(28,37,34,.75)'; g.lineWidth = 1.3 * big;
        g.beginPath(); g.ellipse(x, y, q, q * 0.62, 0, 0, 7); g.fill(); g.stroke();
      }
      if (over.hover !== null) {
        const [x, y, d] = this.ways.at(over.hover);
        if (warRefusal(s, { type: 'POST', node: over.hover }) !== null) cross(x, y);
        else {
          ring(g, x, y, 30, z);
          this.host()?.plant({ g, h: this.shadow.getContext('2d')!, t, season, seen, add: (_, draw) => draw() }, x, d, 0);
        }
      }
    }
    if (over.placing && over.hover !== null) {
      const kind = over.placing;
      const ok = this.marks(s, kind).some(k => k[0] === over.hover);
      const [x, y] = this.ground.at(over.hover);
      if (!ok) { cross(x, y); return; }
      // What it will take: the plot, the fields a farm would plough, and the flag at its door.
      const m = landOf(s);
      const door = doorOf(m, over.hover);
      if (kind === 'farm') {
        const plots = fieldsFor(m, occupied(s), s, over.hover);
        for (const n of plots) {
          const [fx, fy] = this.ground.at(n);
          let bits = 0;
          for (let d = 0; d < 6; d++) if (plots.includes(step(this.map, n, d))) bits |= 1 << d;
          const f = this.laid.field({ state: 'plough', v: n % 6, bits, edge: 'wall' }, season);
          if (!f) continue;
          g.globalAlpha = 0.8;
          layField(g, f.body, fx, fy, FIELD_ROOM, ...this.laid.slope(n));
          g.globalAlpha = 1;
        }
      }
      const half = RULES[kind].size === 1 ? 44 : kind === 'chapel' ? 76 : 62;
      g.fillStyle = 'rgba(255,216,58,.3)'; g.strokeStyle = 'rgba(28,37,34,.8)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(x, y + 4, half, half * 0.56, 0, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = mark.good; g.lineWidth = 1.2; g.stroke();
      const v = 1;
      const p = this.sprites.get(`${kind}/1/${v}/${season}`, BUILDING_ROOM(kind, 1), v * 13 + 3, season, { t: 'house', kind, level: 1, v }, { other: `${kind}/1/${v}/${(season + 3) % 4}` });
      if (p) { g.globalAlpha = 0.3; layShade(g, p, x, y); g.globalAlpha = 0.94; lay(g, p, x, y); g.globalAlpha = 1; }
      if (door >= 0) { const [dx, dy] = this.ways.at(door); drawFlag(g, dx, dy, t, wind(t, dx, dy), false, season); }
    }
    if (over.from !== null) {
      const [x, y] = this.ways.at(over.from);
      for (const f of s.flags) if (f.node !== over.from) { const [fx, fy] = this.ways.at(f.node); if (seen(fx, fy, 10)) ring(g, fx, fy, 18, z, 0.75); }
      if (over.way) {
        // The very line it will be worn along.
        const l = this.ways.line(over.way);
        g.lineCap = g.lineJoin = 'round';
        g.beginPath(); trace(g, l);
        g.lineWidth = 9 * big; g.strokeStyle = 'rgba(20,24,18,.72)'; g.stroke();
        g.lineWidth = 5 * big; g.strokeStyle = mark.good; g.stroke();
      } else if (over.hover !== null && !roadCanEnd(landOf(s), occupied(s), over.hover)) { const [hx, hy] = this.ways.at(over.hover); cross(hx, hy); }
      ring(g, x, y, 22, z);
    }
  }

  /** Stones and stakes along your own bounds, and a worn line between them: as anybody walking the bounds would find it. */
  private merestones(g: CanvasRenderingContext2D, h: CanvasRenderingContext2D, s: GameState, l: Land, season: Season, seen: (x: number, y: number, m?: number) => boolean): void {
    if (!this.edges(s, l).get(0)) return;
    const line = this.bounds.dry;
    g.lineCap = 'round';
    g.globalAlpha = season === 3 ? 0.18 : 0.24;
    g.lineWidth = 2.6; g.strokeStyle = season === 3 ? '#8a8676' : '#c8b684'; g.stroke(line);
    g.globalAlpha *= 0.6;
    g.lineWidth = 1; g.strokeStyle = '#2c2a1c'; g.stroke(line);
    g.globalAlpha = 1;
    for (const [x, y, id] of this.bounds.stones) {
      if (!seen(x, y, 12)) continue;
      const k = 0.85 + hash(id, 1) * 0.4;
      const lean = (hash(id, 2) - 0.5) * 1.6;
      h.beginPath(); h.ellipse(x + 4, y + 1, 5 * k, 1.8 * k, 0.3, 0, 7); h.fill();
      if (id % 3) {
        g.fillStyle = 'rgba(16,14,10,.4)'; g.beginPath(); g.ellipse(x + 0.4, y + 0.3, 2.8 * k, 1.2 * k, 0, 0, 7); g.fill();
        const tall = 7 * k;
        const side = (a: number, b: number, c: string) => { g.fillStyle = c; g.beginPath(); g.moveTo(x + a * k, y); g.lineTo(x + a * 0.8 * k + lean, y - tall); g.lineTo(x + b * 0.8 * k + lean, y - tall - 0.5); g.lineTo(x + b * k, y); g.fill(); };
        side(-2.2, 2.2, '#5f5b52'); side(-2.2, 0.4, '#99948a');
        // The mark of whose they are, on the side in the sun.
        g.fillStyle = CLOTH[0]; g.globalAlpha = 0.8; g.fillRect(x - 1.5 * k + lean * 0.7, y - tall * 0.82, 2.2 * k, 2.2); g.globalAlpha = 1;
        if (season === 3) { g.fillStyle = '#dde4e8'; g.beginPath(); g.ellipse(x + lean, y - tall - 0.4, 2 * k, 0.9, 0, 0, 7); g.fill(); }
      } else {
        g.strokeStyle = '#4b3a29'; g.lineWidth = 1.7; g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean, y - 11 * k); g.stroke();
        g.strokeStyle = '#8d7350'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x - 0.4, y); g.lineTo(x + lean - 0.4, y - 11 * k); g.stroke();
        g.strokeStyle = CLOTH[0]; g.lineWidth = 2; g.beginPath(); g.moveTo(x + lean * 0.75, y - 8.4 * k); g.lineTo(x + lean, y - 10.6 * k); g.stroke();
      }
    }
  }

  /** A thin mist over land that no chapter has opened yet: to be seen, and plainly not to be had. One point of it to each node, so its edge is as soft as weather. */
  private mist: { key: string; c: HTMLCanvasElement } | null = null;
  private veil(g: CanvasRenderingContext2D, s: GameState, l: Land, L: number, T: number, R: number, B: number, season: Season): void {
    const shut = l.manors.filter(m => !landOpen(s, m.id)).map(m => m.id);
    if (!shut.length) return;
    const key = `${season}/${shut.join()}`;
    if (this.mist?.key !== key) {
      const c = this.mist?.c ?? document.createElement('canvas');
      c.width = Math.ceil(this.ground.w / TX) + 1;
      c.height = Math.ceil(this.ground.h / TY) + 1;
      const q = c.getContext('2d')!;
      q.fillStyle = ['#a9b6b4', '#a8b3ac', '#b0aea2', '#b7c3cc'][season];
      for (const id of shut) for (const n of l.manors[id].nodes) { if (this.map.salt?.[n]) continue; const [x, y] = this.ground.at(n); q.fillRect(Math.floor(x / TX), Math.floor(y / TY), 1, 2); }
      this.mist = { key, c };
    }
    const a = Math.max(0, L / TX);
    const b = Math.max(0, T / TY);
    const w = Math.min(this.mist.c.width - a, (R - L) / TX);
    const h = Math.min(this.mist.c.height - b, (B - T) / TY);
    if (w <= 0 || h <= 0) return;
    g.globalAlpha = 0.4;
    g.drawImage(this.mist.c, a, b, w, h, a * TX, b * TY, w * TX, h * TY);
    g.globalAlpha = 1;
  }

  /** Whose land is whose, in the land view: every holder's, named as well as coloured. */
  private bound(g: CanvasRenderingContext2D, s: GameState, l: Land, over: Overlay, z: number, seen: (x: number, y: number, m?: number) => boolean, season: Season): void {
    const owner = s.realm!.owner;
    const whole = over.view === 'land';
    const lines = this.edges(s, l);
    g.lineCap = 'round';
    if (whole) for (const m of l.manors) {
      const o = owner[m.id];
      g.globalAlpha = o === 0 ? 0.11 : o > 0 ? 0.26 : 0.12;
      g.fillStyle = HOLDER[o] ?? '#8c8c80';
      g.fill(this.plot(l, m.id));
    }
    // Yours last, so that it lies over a neighbour's where the two meet.
    if (whole) for (const [o, line] of [...lines].sort((p, q) => q[0] - p[0])) {
      g.globalAlpha = 1;
      for (const [w, c] of [[5, mark.edge], [2.8, HOLDER[o]]] as [number, string][]) { g.lineWidth = w / Math.sqrt(z); g.strokeStyle = c; g.stroke(line); }
    }
    g.globalAlpha = 1;
    if (over.picked?.type === 'manor') {
      g.globalAlpha = 0.3; g.fillStyle = '#ffffff'; g.fill(this.plot(l, over.picked.id)); g.globalAlpha = 1;
    }
    if (!whole) return;
    // The corners and bar about what is chosen, which no name may cross.
    let held: [number, number, number, number] | null = null;
    if (over.picked?.type === 'building') {
      const b = this.nets!.all[over.picked.house ?? 0]?.d.buildings.find(q => q.id === over.picked!.id);
      const p = b?.up && b.kind !== 'bridge' ? this.house(b, season) : null;
      if (b && p) { const [x, y] = this.ground.at(b.node); const q = bounds(p); held = [x + q[0], y + q[1] - 26 / z, x + q[2], y + q[3]]; }
    }
    // Lettered at one size on the screen however near the view is, on a dark plate.
    const u = 1 / z;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    for (const m of l.manors) {
      let [x, y] = this.ground.at(m.at);
      if (!seen(x, y, 60 * u)) continue;
      const o = owner[m.id];
      const sale = s.realm!.sale.some(q => q.manor === m.id);
      const who = o === 0 ? 'Yours' : o > 0 ? HOUSES.find(h => h.key === s.realm!.houses[o - 1].key)!.name : (o === WASTE ? 'Waste' : sale ? 'For sale' : 'Freehold') + (s.saga && m.opens && !landOpen(s, m.id) ? `, open from ${CHAPTERS[m.opens - 1].from}` : '');
      const [big, small] = [`700 ${15 * u}px "Alegreya Sans", sans-serif`, `500 ${13 * u}px "Alegreya Sans", sans-serif`];
      g.font = big;
      let w = g.measureText(m.name).width;
      g.font = small;
      w = Math.max(w, g.measureText(who).width) + 16 * u;
      const tall = 38 * u;
      if (held && x + w / 2 > held[0] && x - w / 2 < held[2] && y + tall / 2 > held[1] && y - tall / 2 < held[3]) y = held[1] - tall / 2 - 6 * u;
      const top = y - tall / 2;
      g.fillStyle = 'rgba(24,19,12,.8)';
      g.beginPath(); rounded(g, x - w / 2, top, w, tall, 4 * u); g.fill();
      g.fillStyle = HOLDER[o] ?? '#8c8c80';
      g.fillRect(x - w / 2, top + 4 * u, 3 * u, tall - 8 * u);
      g.font = big; g.fillStyle = '#fffdf2'; g.fillText(m.name, x + u, top + 16 * u);
      g.font = small; g.fillStyle = '#f1e6b8'; g.fillText(who, x + u, top + 31 * u);
    }
  }

}

/** What the drawing of him wants of the way he goes. */
const legs = (a: Gait) => ({ dx: Math.cos(a.a), dy: Math.sin(a.a), walk: a.walk, pace: a.pace, stretch: a.stretch, rush: a.rush, gaze: a.gaze, heed: a.gaze === undefined ? 0 : a.heed });
/** How far he must turn his head to look that way. */
function turnTo(o: Person, dx: number, dy: number): number { const a = Math.atan2(dy, dx) - Math.atan2(o.dy, o.dx); return a - Math.round(a / (Math.PI * 2)) * Math.PI * 2; }
/** So much ground more under his feet: he steps out as he goes quicker, and his legs come round no faster than legs can. */
function tread(g: Tread, gone: number, stride: number, dt: number): void {
  if (!dt) return;
  const v = gone / dt;
  g.v = g.pace > 0 && g.v > 0 ? g.v + (v - g.v) * Math.min(1, dt * 7) : v;
  const rate = g.v / stride;
  const most = CADENCE * stride * dt;
  g.stretch = clamp(Math.sqrt(rate / 1.45), 0.85, 2.1);
  g.rush = clamp(rate / g.stretch / CADENCE - 1);
  g.walk += Math.min(gone / g.stretch, most);
}

/** How a building stands, 0 to 1: how far it has got, its piece of work, its larder or its people. Null when it has nothing to show. */
function standing(b: Building, s: GameState): number | null {
  if (!b.up) { const cost = RULES[b.kind].cost; return (b.done + (b.sown === 1 ? 0.5 : 0)) / Math.max(1, GOODS.reduce((n, q) => n + (cost[q] ?? 0), 0)); }
  if (b.mason) return 1 - (b.masonAt - s.tick) / Math.max(BUILD_TICKS, BUILD_TICKS * GOODS.reduce((n, q) => n + (b.pile?.[q] ?? 0), 0));
  if (b.kind === 'cottage') return b.adults > 0 ? b.health / 100 : null;
  if (b.kind === 'farm') return seasonOf(s.tick) === 0 ? b.sown / Math.max(1, b.fields.length) : seasonOf(s.tick) === 2 ? b.reaped / Math.max(1, cropOf(b, s.harvest)) : null;
  const recipe = RECIPES[b.kind];
  if (recipe) {
    if (b.staff > 0 && b.sown === 1) { const all = quicker(Math.floor((recipe.ticks * RULES[b.kind].staff) / b.staff), b.level); return 1 - (b.due - s.tick) / all; }
    // Nothing in hand: what stands ready for it, by whichever is shortest.
    const takes = RULES[b.kind].takes;
    const need = GOODS.filter(g => takes[g]);
    return need.length ? Math.min(...need.map(g => b.stock[g] / takes[g]!)) : 0;
  }
  if (GOES_OUT.has(b.kind)) return !b.staff || !inSeason(b, s.tick) ? 0 : null;
  return null;
}

function ring(g: CanvasRenderingContext2D, x: number, y: number, r: number, z: number, a = 1, colour = mark.good): void {
  g.globalAlpha = a;
  for (const [w, c] of [[5, 'rgba(18,24,20,.7)'], [2.6, colour]] as [number, string][]) { g.lineWidth = w / Math.sqrt(z); g.strokeStyle = c; g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0, 0, 7); g.stroke(); }
  g.globalAlpha = 1;
}
