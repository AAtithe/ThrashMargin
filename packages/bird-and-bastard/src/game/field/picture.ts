/**
 * The picture of a field battle, in the look of the dale: the same ground, sun, trees and people. It is given the state of
 * the field, the clock and where the view lies, and draws; it reads the state and never writes to it. The screen owns the
 * view (FieldMap.tsx): a corner in paces and so many pixels to a pace. Hills stand up in the picture, so a point of the
 * screen is a place on the ground only through `under`.
 *
 *   land.ts     the ground made from the plan, and every measure
 *   still.ts    the ground laid down, trodden, with the fallen on it
 *   ranks.ts    where every man is and what he is doing
 *   figures.ts  the men as painted by the workers
 *   air.ts      arrows, dust and smoke
 *   marks.ts    what is chosen and where it is going
 *   tags.ts     the plates
 */
import { GUN_ROOM } from '../camp';
import { drawSwaying, SCRUB_ROOM, TREE_ROOM, treeLean } from '../growing';
import { kept, SHADE, SHADE_ALPHA } from '../kit';
import { FIELDS, CELL } from '../../sim/fields';
import type { Company, Field, FieldId } from '../../sim/types';
import { drawLight, drawSplash, drawWeather, rain, wind } from '../fx';
import { Hands, dismiss, small as phone } from '../hands';
import { animal, hash } from '../people';
import { Sprites, facing, lay, layShade } from '../sprites';
import { drawCloudShade, drawWater } from '../water';
import { Air } from './air';
import { LIVERY, coatOf } from './dress';
import { FACES, Figures, FRAMES, type Page } from './figures';
import { Land, PX } from './land';
import { GOLD, extent, ring, way } from './marks';
import { CREW, Ranks, clamp, type Body, type Event } from './ranks';
import { Still, lies } from './still';
import { Tags, whose, type Asked, type Whose } from './tags';

/** What the screen has the picture mark. The last three may be left out. */
export interface FieldShown {
  chosen: readonly number[];
  /** The company under the pointer or the mark. */
  over: number | null;
  /** An order waits for whom it is against. */
  aiming: boolean;
  /** Where an order being given would lead, for each of these: a place in tenths of a pace, or a company. */
  lead?: readonly { id: number; x: number; y: number; foe?: number; hot?: boolean }[];
  /** Enemies within reach of whoever is chosen. */
  reach?: readonly number[];
  /** Pixels of the screen under other things, where no plate should lie. */
  covered?: { top: number; foot: number; right?: number; left?: number };
}
export interface View { x: number; y: number; z: number }

/** What a thing on the field is, for the drawing of it. */
const enum Is { Man, Tree, Bush, Fallen, Horse, Gun, Crowd }
interface Thing { d: number; is: Is; b: Body | null; i: number; /** The page he is on, and the piece of the canvas it may touch, shadow and all. */ p: Page | null; x: number; y: number; w: number; h: number }
/** The most points to a pixel of the world a figure is painted at. Closer than that he is let grow a little soft: a page of him would weigh too much. */
const FINEST = 2.6;
/** Below this many pixels of the screen to one of the world, a company that is not at blows is drawn whole, from a picture of it made a few times a second. On a slow machine those at blows are too. */
const FAR = 0.62;
/** The same where the machine is slow. */
const NEARER = 1.05;
/** Milliseconds such a picture lasts while they move. Those who stand keep theirs until something changes. */
const LASTS = 62;
/** The same on a slow machine, in frames: in time it would be nearly every one of them. */
const REST = 5;
interface Crowd { key: string; at: number; made: number; x: number; y: number; body: HTMLCanvasElement; shade: HTMLCanvasElement; /** Where its corner is, in points of the screen from the corner of the world, and the same of the shadow in its own measure. */ bx: number; by: number; sx: number; sy: number; used: number; /** Where it was last laid, and whether it is a new picture since. */ lx: number; ly: number; fresh: boolean; /** Which pieces of the picture, and of the shadow, have anything on them: across and down, two and two. */ spots: Set<number>; dim: Set<number>; /** Its shadow is laid in the picture itself, under the men, for a slow machine: fitted to the screen when it is made, and not at every frame. */ baked: boolean }
/** Points along a side of a square of the canvas that is either drawn afresh or let lie. */
const PATCH = 64;
/** Points along a side of a square of the shadow layer. A whole number of the screen's at every size, so that no join shows. */
const BIT = 34;
/** The same of the pieces a company's own picture and its shadow are reckoned in: only where there is a man, or the shadow of one, is anything laid. */
const SPOT = 32;

export class FieldPicture {
  /** The size of the ground, in paces. */
  readonly w: number;
  readonly h: number;
  readonly land: Land;
  readonly ranks: Ranks;
  private readonly hands: Hands;
  private readonly sprites: Sprites;
  private readonly figures: Figures;
  private readonly still: Still;
  private readonly air: Air;
  readonly tags = new Tags();
  private readonly shadow = document.createElement('canvas');
  private seconds = -1;
  private last = 0;
  private scale = 0;
  private res = 0;
  private big = 1;
  private part = 0.5;
  /** Which trees and hedges have men about them, and are drawn among them; the rest lie with the ground. */
  private about: { at: number; trees: boolean[]; hedges: boolean[] } = { at: -1e9, trees: [], hedges: [] };
  private settled = 0;
  private things: Thing[] = [];
  private view = { x: 0, y: 0, z: 1 };
  private f: Field | null = null;
  private tick = -1;
  private spray: { x: number; y: number; at: number; id: number }[] = [];
  /** Whoever makes the noise listens here: what happened in the frame just drawn, who is about, and where we stand. */
  heard: ((e: readonly Event[], b: Iterable<Body>, view: { x: number; y: number; reach: number }, gone: number) => void) | null = null;

  constructor(id: FieldId) {
    const plan = FIELDS[id];
    this.w = plan.w * CELL;
    this.h = plan.h * CELL;
    this.land = new Land(plan);
    // The dale's are not wanted while a field has the window.
    dismiss();
    this.hands = new Hands(Math.max(1, Math.min(phone() ? 2 : 3, (navigator.hardwareConcurrency || 2) - 1)));
    this.hands.help = false;
    this.sprites = new Sprites(this.hands);
    this.figures = new Figures(this.hands, this.land.season);
    if (phone()) this.figures.most = 48e6;
    this.still = new Still(this.land, this.hands, this.figures);
    this.still.misty = true;
    this.ranks = new Ranks(this.land);
    this.air = new Air(this.land, this.still);
  }
  close(): void { for (const c of this.crowds.values()) c.body.width = c.shade.width = 0; this.crowds.clear(); this.still.close(); this.sprites.close(); this.figures.clear(); this.tags.clear(); this.hands.close(); this.shadow.width = this.shadow.height = 0; }
  /** Every picture thrown away and made again: the browser has lost what was on them. */
  afresh(/** There was no room for them all: less is kept from now on. */ less = false): void { if (less) { this.still.less = this.sprites.less = true; this.figures.most = Math.min(this.figures.most, 20e6); } this.crowds.clear(); kept.forEach(f => f()); this.still.afresh(); this.sprites.close(); this.figures.clear(); this.tags.clear(); }
  /** Nothing of the ground or the men is wanting. */
  get whole(): boolean { return this.still.lacking + this.figures.lacking + this.sprites.lacking === 0; }
  /** And nothing is still to be made finer. */
  get full(): boolean { return this.whole && this.still.rough + this.figures.rough + this.sprites.rough === 0; }

  /** It is over, and somebody has it; and it is raining. For the ear (noise.ts). */
  get over(): boolean { return this.f?.won != null; }
  get rains(): boolean { return !!this.f?.marks.rain; }

  /** The place on the ground that shows at a point of the picture, in tenths of a pace: what an order goes to. The point is as the screen measures it, in tenths of a pace from the corner of the field, and knows nothing of hills. */
  under(x: number, y: number): { x: number; y: number } { return this.land.under(...this.land.pixel(x / 10, y / 10)); }
  /** Where a place on the ground shows, in the same measure: for whatever the screen lays over it, or to bring it into view. */
  shows(x: number, y: number): { x: number; y: number } {
    const [fx, fy] = this.land.flat(x / 10, y / 10);
    const [a, b] = this.land.shown(fx, this.land.high(fx, fy));
    return { x: Math.round(a * 10), y: Math.round(b * 10) };
  }
  /** What a company covers as it shows, in paces: left, top, right and foot. */
  bounds(id: number): [number, number, number, number] | null {
    const b = this.ranks.bodies.get(id);
    if (!b?.men.length) return null;
    return [...this.land.shown(b.box[0], b.box[1]), ...this.land.shown(b.box[2], b.box[3])] as [number, number, number, number];
  }

  /** The company at a point of the picture, or near enough to it: its plate, then its men. */
  pick(f: Field, x: number, y: number, slack: number): Company | null {
    const { view: v } = this;
    const give = (slack / 10) * v.z;
    const find = (id: number | null) => (id === null ? null : f.companies.find(c => c.id === id && c.men > 0) ?? null);
    const tag = this.tags.at((x / 10 - v.x) * v.z, (y / 10 - v.y) * v.z, Math.max(2, give));
    if (tag !== null) return find(tag);
    const [px, py] = this.land.pixel(x / 10, y / 10);
    let best: number | null = null;
    let far = 13 + (slack / 10) * PX;
    for (const b of this.ranks.bodies.values()) {
      if (b.c.state === 'gone' || px < b.box[0] - 90 || px > b.box[2] + 90 || py < b.box[1] - 110 || py > b.box[3] + 90) continue;
      for (const m of b.men) { const d = Math.hypot(m.x - px, (m.py - 9 - py) * 0.75); if (d < far) { far = d; best = b.id; } }
    }
    return find(best);
  }

  /** Let so much of the battle go by without drawing it, half a second or less at a time: the fallen and the trodden ground are then as they would have been. */
  pass(f: Field, /** What is in the air stays there: for the last second or two before it is drawn. */ keep = false): void { this.happen(this.ranks.step(f, f.tick, false), this.ranks.t, () => keep); if (!keep) this.air.clear(); this.still.lie(this.ranks.downs, this.ranks.t); }

  draw(g: CanvasRenderingContext2D, f: Field, cam: View, w: number, h: number, dpr: number, clock: number, seconds: number, shown: FieldShown): void {
    const { land } = this;
    const now = performance.now();
    if (this.f && (f.id !== this.f.id || f.tick < this.tick)) { this.still.clean(); this.air.clear(); this.spray = []; }
    this.f = f;
    this.tick = f.tick;
    this.keepUp(now);
    this.still.slow = this.plain;
    const passed = this.seconds < 0 ? 0 : clamp(seconds - this.seconds, 0, 0.1);
    if (passed > 0) this.last = now;
    // Seconds that have stood for more than a slow frame mean that motion is off.
    const quiet = now - this.last > 120;
    this.seconds = seconds;
    const gone = this.ranks.step(f, clock, quiet);
    const t = this.ranks.t;
    this.view = { x: cam.x, y: cam.y, z: cam.z };

    // The world in pixels, and so many points of the screen to each.
    const scale = (cam.z * dpr) / PX;
    if (Math.abs(scale - this.scale) > 1e-6) { this.settled = this.scale ? now + 170 : 0; this.scale = scale; }
    const moving = now < this.settled;
    const [L, T] = land.pixel(cam.x, cam.y);
    const [X, Y] = [Math.round(L * scale), Math.round(T * scale)];
    const [R, B] = [L + (w * dpr) / scale, T + (h * dpr) / scale];
    const small = Math.min(w, h) < 600;
    this.sprites.begin(scale, moving, small);
    this.figures.begin();
    this.part = this.figures.soft = dpr > 1.4 ? 0.34 : 0.5;
    // From far off a man is drawn a little larger than he is, or an army is only dust.
    const big = (this.big = clamp(0.62 / (scale / dpr), 1, 1.5));
    if (!moving || !this.res) this.res = Math.max(0.24, Math.min(FINEST, Math.round(scale * big * 250) / 250));
    const { res } = this;
    const world = () => g.setTransform(scale, 0, 0, scale, -X, -Y);
    world();
    facing(g.canvas, scale, X, Y);
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'low';
    const seen = (x: number, y: number, m = 50) => x > L - m && x < R + m && y > T - m && y < B + m;

    this.happen(gone, t, seen);
    const tree = (i: number) => { const r = land.trees[i]; return this.sprites.get(`tree/${r.kind}/${r.v}`, TREE_ROOM, 300 + r.v * 7 + r.kind.length, land.season, { t: 'tree', kind: r.kind, v: r.v, age: 1 }); };
    const bush = (i: number) => { const r = land.hedges[i]; return this.sprites.get(`bush/${r.kind}/${r.v}`, SCRUB_ROOM, 5 + r.v, land.season, { t: 'scrub', kind: r.kind, v: r.v }); };
    this.sort(now, scale / dpr > 0.95 && !quiet && !this.plain);
    const least = Math.max(0.4, Math.round(scale * 250) / 250);
    const rough: { x: number; y: number }[] = [];
    const grown = (h: CanvasRenderingContext2D | null, x0: number, y0: number, x1: number, y1: number) => {
      for (const shade of h ? [true, false] : [false]) for (const [list, on, of, m] of [[land.hedges, this.about.hedges, bush, 45], [land.trees, this.about.trees, tree, 92]] as const) list.forEach((r, i) => {
        if (on[i] || r.x < x0 - m || r.x > x1 + m || r.y < y0 - m || r.y > y1 + m) return;
        const p = of(i);
        if (!h && (!p || Math.abs(p.res - least) > 0.003)) rough.push(r);
        if (!p || !h) return;
        if (shade) { h.globalAlpha = SHADE_ALPHA; layShade(h, p, r.x, r.y, r.k); h.globalAlpha = 1; } else lay(h, p, r.x, r.y, r.k);
      });
    };
    grown(null, -1e9, -1e9, 1e9, 1e9);
    this.still.growth = { draw: grown, rough: (x0, y0, x1, y1) => rough.reduce((k, r) => (r.x > x0 - 92 && r.x < x1 + 92 && r.y > y0 - 92 && r.y < y1 + 92 ? k + 1 : k), 0) };
    const tiled = this.still.ready(g, scale, X, Y, moving, small, res, big, this.ranks.downs, t);
    // On a slow machine the wind blows five times a second, and the water stands.
    const air = this.plain ? Math.floor(seconds * 5) / 5 : seconds;
    const puffs = wind(air, (L + R) / 2, (T + B) / 2);

    // Which squares of the canvas anything has stirred in.
    const [W, H] = [g.canvas.width, g.canvas.height];
    const [across, down] = [Math.ceil(W / PATCH), Math.ceil(H / PATCH)];
    const dirty = new Uint8Array(across * down);
    const touch = (x: number, y: number, a: number, b: number) => { for (let j = Math.max(0, Math.floor(y / PATCH)); j < down && j * PATCH < y + b; j++) for (let i = Math.max(0, Math.floor(x / PATCH)); i < across && i * PATCH < x + a; i++) dirty[j * across + i] = 1; };
    const { part } = this;
    const q = scale * part;
    const [ox, oy] = [-X * part, -Y * part];
    let n = 0;
    const add = (d: number, is: Is, b: Body | null, i: number) => { const o = (this.things[n] ??= { d: 0, is, b: null, i: 0, p: null, x: 0, y: 0, w: 0, h: 0 }); n++; o.d = d; o.is = is; o.b = b; o.i = i; o.p = null; return o; };
    const near = scale / dpr > 0.5;
    const spread = (o: Thing, x: number, y: number, side: number, up: number, low: number) => { o.x = (x - side) * scale - X; o.y = (y - up) * scale - Y; o.w = side * 2 * scale; o.h = (up + low) * scale; };
    this.about.trees.forEach((on, i) => { const r = land.trees[i]; if (on && seen(r.x, r.y, 90)) spread(add(r.d, Is.Tree, null, i), r.x, r.y, 86, 70, 38); });
    this.about.hedges.forEach((on, i) => { const r = land.hedges[i]; if (on && seen(r.x, r.y, 45)) spread(add(r.d, Is.Bush, null, i), r.x, r.y, 44, 26, 20); });
    for (const b of this.ranks.bodies.values()) {
      if (!b.men.length || b.box[2] < L - 60 || b.box[0] > R + 40 || b.box[3] < T - 30 || b.box[1] > B + 60) continue;
      const whole = scale / dpr < (this.plain ? NEARER : FAR) && !moving && (b.c.state !== 'fight' || (this.plain && scale / dpr < FAR)) && b.c.state !== 'rout' && b.c.state !== 'gone' && b.kit.arm !== 'gun' ? this.crowd(b, scale, q, now) : null;
      if (whole) {
        const o = add(b.men.reduce((m, q) => Math.max(m, q.y), 0) - 4, Is.Crowd, b, 0);
        const [x, y] = [Math.round(whole.bx + (b.x - whole.x) * scale - X), Math.round(whole.by + (b.y - whole.y) * scale - Y)];
        const [u, v] = [Math.round(whole.sx + (b.x - whole.x) * q + ox) / part, Math.round(whole.sy + (b.y - whole.y) * q + oy) / part];
        if (whole.baked) { o.x = x; o.y = y; o.w = whole.body.width; o.h = whole.body.height; }
        else { o.x = Math.min(x, u); o.y = Math.min(y, v); o.w = Math.max(x + whole.body.width, u + whole.shade.width / part) - o.x; o.h = Math.max(y + whole.body.height, v + whole.shade.height / part) - o.y; }
        if (whole.fresh || whole.lx !== x || whole.ly !== y) {
          for (const k of whole.spots) touch(x + (k & 1023) * SPOT - 3, y + (k >> 10) * SPOT - 3, SPOT + 6, SPOT + 6);
          for (const k of whole.dim) touch(u + ((k & 1023) * SPOT) / part - 3, v + ((k >> 10) * SPOT) / part - 3, SPOT / part + 6, SPOT / part + 6);
        }
        whole.fresh = false; whole.lx = x; whole.ly = y;
      }
      else for (let i = 0; i < b.men.length; i++) { const m = b.men[i]; if (!seen(m.x, m.py, 45)) continue;
        const p = this.figures.get(b.kit, m.act, m.face, res);
        if (!p) continue;
        const o = add(m.y, Is.Man, b, i);
        o.p = p;
        const at = ((m.id % FACES) * p.frames + Math.min(m.frame, p.frames - 1)) * 4;
        const [k, e] = [(scale * big) / p.res, (scale * big) / p.dim];
        const [x, y] = [m.x * scale - X, m.py * scale - Y];
        const l = Math.min(p.body4[at] * k - p.room.half * scale * big, p.shade4[at] * e - p.room.left * scale * big);
        const u = Math.min(p.body4[at + 1] * k - p.room.up * scale * big, p.shade4[at + 1] * e - p.room.top * scale * big);
        o.x = x + l - 2; o.y = y + u - 2;
        o.w = Math.max(p.body4[at + 2] * k - p.room.half * scale * big, p.shade4[at + 2] * e - p.room.left * scale * big) - l + 5;
        o.h = Math.max(p.body4[at + 3] * k - p.room.up * scale * big, p.shade4[at + 3] * e - p.room.top * scale * big) - u + 5 + m.deep * scale;
        touch(o.x, o.y, o.w, o.h);
      }
      if (b.kit.arm === 'gun') for (let i = 0; i < Math.ceil(b.men.length / CREW); i++) { const [x, y, d] = this.gunAt(b, i); spread(add(d, Is.Gun, b, i), x, y, 44, 34, 28); }
    }
    this.ranks.downs.forEach((d, i) => { if (d.laid) return; const o = add(d.y - 2, Is.Fallen, null, i); spread(o, d.x, land.high(d.x, d.y), 46, 40, 30); touch(o.x, o.y, o.w, o.h); });
    this.ranks.loose.forEach((d, i) => { if (!seen(d.x, land.high(d.x, d.y))) return; const o = add(d.y, Is.Horse, null, i); spread(o, d.x, land.high(d.x, d.y), 40, 34, 26); touch(o.x, o.y, o.w, o.h); });
    this.things.length = n;
    const things = this.things.sort((a, b) => a.d - b.d);


    // The banners fly, whoever stands under them.
    const bearers = this.bearers();
    const flies = air !== this.flew;
    this.flew = air;
    for (const o of things) if (o.is === Is.Man || o.is === Is.Crowd) {
      const m = o.is === Is.Man ? o.b!.men[o.i] : o.b!.men.find(k => k.id === bearers.get(o.b!.id));
      if (!m || bearers.get(o.b!.id) !== m.id) continue;
      const k = 1.36 * clamp(0.62 / (scale / dpr), 1, 2.5);
      const [x, y, w0, h0] = [(m.x - 6) * scale - X, (m.py - 31 * k - 26) * scale - Y, (30 * k + 14) * scale, (31 * k + 34) * scale];
      if (o.is === Is.Man || flies) touch(x, y, w0, h0);
      const [e, z] = [Math.max(o.x + o.w, x + w0), Math.max(o.y + o.h, y + h0)];
      o.x = Math.min(o.x, x); o.y = Math.min(o.y, y); o.w = e - o.x; o.h = z - o.y;
    }
    for (const [x, y, r] of this.air.where(t, puffs)) touch((x - r) * scale - X, (y - r) * scale - Y, r * 2 * scale, r * 2 * scale);
    for (const o of this.spray) touch((o.x - 12) * scale - X, (o.y - 16) * scale - Y, 24 * scale, 24 * scale);
    this.markings(f, shown, (x, y, r) => touch((x - r) * scale - X, (land.high(x, y) - r) * scale - Y, r * 2 * scale, r * 2 * scale));
    if (tiled) for (const [x, y] of this.still.changed()) touch(x, y, 256, 256);
    this.settle(f, shown, L, T, scale / dpr, w, h, dpr, now, quiet, (x, y, a, b) => touch(x * dpr - 1, y * dpr - 1, a * dpr + 2, b * dpr + 2));

    // Where nothing has changed since the last frame, that is still what is on the canvas; and on a slow machine it is let lie.
    const same = `${this.plain}/${X}/${Y}/${scale}/${W}/${H}/${dpr}/${this.sorted}/${JSON.stringify(shown)}`;
    const kept = this.plain && tiled && !moving && !(this.sprites.lacking + this.sprites.rough) && this.held.same === same && this.held.on === g.canvas && this.held.dirty.length === dirty.length;
    const now1 = dirty.slice();
    let want: ((x: number, y: number, w: number, h: number) => boolean) | undefined;
    g.save();
    if (kept) {
      let k = 0;
      for (let i = 0; i < dirty.length; i++) if ((dirty[i] |= this.held.dirty[i])) k++;
      if (k < dirty.length * 0.7) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.beginPath();
        for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) if (dirty[j * across + i]) { let e = i; while (e < across && dirty[j * across + e]) e++; g.rect(i * PATCH, j * PATCH, (e - i) * PATCH, PATCH); i = e; }
        g.clip();
        want = (x, y, a, b) => { for (let j = Math.max(0, Math.floor(y / PATCH)); j < down && j * PATCH < y + b; j++) for (let i = Math.max(0, Math.floor(x / PATCH)); i < across && i * PATCH < x + a; i++) if (dirty[j * across + i]) return true; return false; };
      }
    }
    // If anything goes wrong before the end, nothing of this frame is to be relied on.
    this.held = { same: '', dirty: now1, on: g.canvas };

    if (tiled) this.still.spread(g, want);
    world();
    if (land.wet) drawWater(g, land.ground, L, T, R, B, this.plain ? 40 : seconds, land.season);
    this.marked(g, f, shown, scale / dpr, this.plain ? 0 : seconds);

    // Shadows go on a layer of their own and are laid down together, so that no two make a darker one.
    const s = this.shadow.getContext('2d')!;
    const [sw, sh] = [Math.ceil(w * dpr * part), Math.ceil(h * dpr * part)];
    if (this.shadow.width !== sw || this.shadow.height !== sh) { this.shadow.width = sw; this.shadow.height = sh; }
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.clearRect(0, 0, sw, sh);

    // Only the parts of the layer that have a shadow on them are laid down: rows of squares, of which few are ever wanted.
    const [cols, rows] = [Math.ceil(sw / BIT), Math.ceil(sh / BIT)];
    const bits = new Uint8Array(cols * rows);
    const shaded = (x: number, y: number, w0: number, h0: number) => { for (let j = Math.max(0, Math.floor(y / BIT)); j < rows && j * BIT < y + h0; j++) for (let i = Math.max(0, Math.floor(x / BIT)); i < cols && i * BIT < x + w0; i++) bits[j * cols + i] = 1; };
    const large = (x: number, y: number) => shaded((x - 90) * q + ox, (y - 70) * q + oy, 190 * q, 120 * q);
    // First every shadow. A man's is laid in the measure of the layer itself, so that nothing need be set for each.
    for (let k = 0; k < n; k++) {
      const o = things[k];
      if (want && !want(o.x, o.y, o.w, o.h)) continue;
      if (o.is === Is.Man) {
        const m = o.b!.men[o.i];
        const p = o.p!;
        const u = (q * big) / p.dim;
        const [x, y] = [m.x * q + ox - p.room.left * q * big, (m.py + m.deep * 0.4) * q + oy - p.room.top * q * big];
        const col = Math.min(m.frame, p.frames - 1);
        const row = m.id % FACES;
        const at = (row * p.frames + col) * 4;
        const [x0, y0] = [p.shade4[at], p.shade4[at + 1]];
        const [cw, ch] = [p.shade4[at + 2] - x0, p.shade4[at + 3] - y0];
        if (Math.abs(u - 1) < 0.006) s.drawImage(p.shade, col * p.sw + x0, row * p.sh + y0, cw, ch, Math.round(x) + x0, Math.round(y) + y0, cw, ch);
        else s.drawImage(p.shade, col * p.sw + x0, row * p.sh + y0, cw, ch, x + x0 * u, y + y0 * u, cw * u, ch * u);
        shaded(x + x0 * u, y + y0 * u, cw * u, ch * u);
        continue;
      }
      if (o.is === Is.Crowd) {
        const c = this.crowds.get(o.b!.id)!;
        if (c.baked) continue;
        const [x, y] = [Math.round(c.sx + (o.b!.x - c.x) * q + ox), Math.round(c.sy + (o.b!.y - c.y) * q + oy)];
        s.drawImage(c.shade, x, y);
        for (const k of c.dim) shaded(x + (k & 1023) * SPOT, y + (k >> 10) * SPOT, SPOT, SPOT);
        continue;
      }
      s.setTransform(q, 0, 0, q, ox, oy);
      const [lx, ly] = o.is === Is.Tree ? [land.trees[o.i].x, land.trees[o.i].y] : o.is === Is.Bush ? [land.hedges[o.i].x, land.hedges[o.i].y] : o.is === Is.Gun ? this.gunAt(o.b!, o.i) : o.is === Is.Horse ? [this.ranks.loose[o.i].x, land.high(this.ranks.loose[o.i].x, this.ranks.loose[o.i].y)] : [this.ranks.downs[o.i].x, land.high(this.ranks.downs[o.i].x, this.ranks.downs[o.i].y)];
      large(lx, ly);
      if (o.is === Is.Tree) { const r = land.trees[o.i]; const p = tree(o.i); if (p) layShade(s, p, r.x, r.y, r.k); }
      else if (o.is === Is.Bush) { const r = land.hedges[o.i]; const p = bush(o.i); if (p) layShade(s, p, r.x, r.y, r.k); }
      else if (o.is === Is.Gun) { const [x, y] = this.gunAt(o.b!, o.i); const p = this.cannon(o.b!); if (p) layShade(s, p, x, y, 1.1); }
      else if (o.is === Is.Horse) this.horse(null, s, o.i);
      else this.falling(s, true, o.i, t, res);
      s.setTransform(1, 0, 0, 1, 0, 0);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = SHADE_ALPHA;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (!bits[j * cols + i]) continue;
      let k = i;
      while (k < cols && bits[j * cols + k]) k++;
      const [x, y, w0, h0] = [i * BIT, j * BIT, Math.min(sw, k * BIT) - i * BIT, Math.min(sh, (j + 1) * BIT) - j * BIT];
      g.drawImage(this.shadow, x, y, w0, h0, x / part, y / part, w0 / part, h0 / part);
      i = k;
    }
    g.globalAlpha = 1;

    // Then everybody and everything, from the back to the front.
    for (let k = 0; k < n; k++) {
      const o = things[k];
      if (want && !want(o.x, o.y, o.w, o.h)) continue;
      if (o.is === Is.Man) {
        const m = o.b!.men[o.i];
        const { p } = o;
        if (p) {
          const r = p.room;
          const col = Math.min(m.frame, p.frames - 1);
          const row = m.id % FACES;
          const at = (row * p.frames + col) * 4;
          const [x0, y0] = [p.body4[at], p.body4[at + 1]];
          // Up to the knee in it, what is under the water is not there to be seen.
          const tall = Math.max(1, (m.deep > 0.3 ? Math.min(p.body4[at + 3], Math.ceil((r.up - m.deep + 1.2) * p.res)) : p.body4[at + 3]) - y0);
          const wide = p.body4[at + 2] - x0;
          const [cx, cy] = [col * p.w + x0, row * p.h + y0];
          const y = m.py + m.deep;
          if (Math.abs(p.res - scale * big) < 0.0021) g.drawImage(p.body, cx, cy, wide, tall, Math.round(m.x * scale - X) - Math.round(r.half * p.res) + x0, Math.round(y * scale - Y) - Math.round(r.up * p.res) + y0, wide, tall);
          else { const u = (scale * big) / p.res; g.drawImage(p.body, cx, cy, wide, tall, m.x * scale - X - r.half * scale * big + x0 * u, y * scale - Y - r.up * scale * big + y0 * u, wide * u, tall * u); }
          if (m.deep > 1.5 && near) { world(); this.ripple(g, m, air); g.setTransform(1, 0, 0, 1, 0, 0); }
        }
        if (bearers.get(o.b!.id) === m.id) { world(); this.banner(g, f, o.b!, m.x, m.py + m.deep, scale / dpr, air); g.setTransform(1, 0, 0, 1, 0, 0); }
        continue;
      }
      if (o.is === Is.Crowd) {
        const b = o.b!;
        const c = this.crowds.get(b.id)!;
        g.drawImage(c.body, Math.round(c.bx + (b.x - c.x) * scale - X), Math.round(c.by + (b.y - c.y) * scale - Y));
        const m = b.men.find(k => k.id === bearers.get(b.id));
        if (m) { world(); this.banner(g, f, b, m.x, m.py + m.deep, scale / dpr, air); g.setTransform(1, 0, 0, 1, 0, 0); }
        continue;
      }
      world();
      if (o.is === Is.Tree) { const r = land.trees[o.i]; const p = tree(o.i); if (p) { if (near && !quiet && !this.plain) drawSwaying(g, p.body, r.x, r.y, p.bw, p.up, p.bh, r.k, treeLean(r.kind, seconds, r.x, r.y, o.i)); else lay(g, p, r.x, r.y, r.k); } }
      else if (o.is === Is.Bush) { const r = land.hedges[o.i]; const p = bush(o.i); if (p) lay(g, p, r.x, r.y, r.k); }
      else if (o.is === Is.Gun) { const [x, y] = this.gunAt(o.b!, o.i); const p = this.cannon(o.b!); if (p) lay(g, p, x, y, 1.1); }
      else if (o.is === Is.Horse) this.horse(g, null, o.i);
      else this.falling(g, false, o.i, t, res);
      g.setTransform(1, 0, 0, 1, 0, 0);
    }
    world();
    this.air.most = this.plain ? 34 : 110;
    this.air.low(g, t, seen, puffs);
    for (let i = this.spray.length - 1; i >= 0; i--) { const p = this.spray[i]; const u = (t - p.at) / 0.7; if (u >= 1 || u < 0) this.spray.splice(i, 1); else if (seen(p.x, p.y)) drawSplash(g, p.x, p.y, u, 0.8, p.id); }
    this.air.high(g, t, seen, scale);
    if (!this.plain) drawCloudShade(g, L, T, R, B, seconds, land.season);
    for (const l of shown.lead ?? []) {
      const b = this.ranks.bodies.get(l.id);
      if (!b?.men.length) continue;
      const e = l.foe !== undefined ? this.ranks.bodies.get(l.foe) : undefined;
      if (e) way(g, land, [b.x, b.y], [e.x, e.y], scale / dpr, GOLD, !!l.hot, seconds * 14);
      else this.leads(g, b, land.flat(l.x / 10, l.y / 10), !!l.hot, scale / dpr, seconds, false);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.plain) {
      if (f.marks.rain) rain(g, w, h, seconds, 0.7);
      else if (land.season === 3) drawWeather(g, w, h, seconds, 3, 0.35);
      drawLight(g, w, h, land.season, seconds, 0.4, true);
    }
    this.tags.draw(g, dpr, want && ((x, y, a, b) => want!(x * dpr, y * dpr, a * dpr, b * dpr)));
    g.restore();
    this.held.same = same;
    this.hands.turn();
    this.frame++;
    for (const [id, c] of this.crowds) if (c.used < this.frame - 60) { c.body.width = c.shade.width = 0; this.crowds.delete(id); }
    this.heard?.(this.ranks.events, this.ranks.bodies.values(), { x: (L + R) / 2, y: (T + B) / 2, reach: (R - L) / 2 }, gone);
  }

  // --------------------------------------------------------------------------------------------------- what happens

  private happen(gone: number, t: number, seen: (x: number, y: number, m?: number) => boolean): void {
    const { land, air, still } = this;
    for (const e of this.ranks.events) {
      if (e.t === 'arrow') air.arrow(e.x, e.y, e.to, t);
      else if (e.t === 'gun') air.gun(e.x, e.y, e.a, t);
      else if (e.t === 'meet') for (let i = 0; i < Math.min(12, e.wide / 14); i++) { const s = (hash(i, Math.round(e.x)) - 0.5) * e.wide; air.dust(e.x - Math.sin(e.a) * s + Math.cos(e.a) * 8, e.y + Math.cos(e.a) * s + Math.sin(e.a) * 8, t + i * 0.03, e.horse ? 1.9 : 1.4, 1.3); }
    }
    if (gone <= 0) return;
    const beat = Math.floor(t * 20);
    for (const b of this.ranks.bodies.values()) {
      const horse = b.kit.arm === 'horse';
      for (const m of b.men) {
        const fast = m.v > (horse ? 45 : 26);
        const fights = m.act === 'strike';
        const die = hash(m.id, beat);
        // Feet wear the grass, hooves far more, and a line that fights in one place most of all.
        if ((m.v > 6 && die < gone * (horse ? 5 : 2.4)) || (fights && die < gone * 1.6)) {
          const [x, y] = [m.x + (hash(beat, m.id) - 0.5) * 9, m.y + (hash(beat + 1, m.id) - 0.5) * 7];
          if (!land.inWater(x, y)) still.trod(x, land.high(x, y), m.id + beat, horse || fights);
        }
        if (!seen(m.x, m.py, 60)) continue;
        if (fast && m.deep < 1 && die > 1 - gone * (horse ? 1.5 : 0.22) && land.season !== 3) air.dust(m.x - Math.cos(m.a) * 9, m.y - Math.sin(m.a) * 7 + 1, t, horse ? 1.15 : 0.6, horse ? 1.5 : 1);
        if (m.deep > 1.6 && m.v > 7 && die > 1 - gone * 1.4 && this.spray.length < 50 && land.inWater(m.x, m.y)) this.spray.push({ x: m.x + Math.cos(m.a) * 3, y: m.py, at: t, id: m.id });
      }
    }
  }

  /**
   * A whole company on a picture of its own, or null while its figures are still being painted. From far off nobody can
   * tell whether a leg has moved in the last sixteenth of a second, and an army of a thousand is laid down in twenty strokes.
   */
  private crowd(b: Body, scale: number, q: number, now: number): Crowd | null {
    const { res, big } = this;
    let c = this.crowds.get(b.id);
    let stir = false;
    let sum = b.men.length;
    for (const m of b.men) { if (m.v > 0.5 || (m.act !== 'stand' && m.act !== 'brace')) stir = true; sum = (sum * 31 + m.id + Math.round(m.x) * 7 + Math.round(m.y) * 13 + m.face) % 1000003; }
    const key = `${res}/${stir ? b.men.length : `${sum}/${b.men[0].act}`}/${this.plain}`;
    if (c) c.used = this.frame;
    if (c && c.key === key && (!stir || (this.plain ? this.frame - c.made < REST : now - c.at < LASTS))) return c;
    const pages: Page[] = [];
    for (const m of b.men) { const p = this.figures.get(b.kit, m.act, m.face, res); if (!p || p.res !== res) return c && c.key.startsWith(`${res}/`) ? c : null; pages.push(p); }
    if (!c) this.crowds.set(b.id, (c = { key: '', at: 0, made: -1, x: 0, y: 0, body: document.createElement('canvas'), shade: document.createElement('canvas'), bx: 0, by: 0, sx: 0, sy: 0, used: this.frame, lx: 0, ly: 0, fresh: true, spots: new Set(), dim: new Set(), baked: false }));
    const r = pages[0].room;
    const [l, t, e, k] = [b.box[0], b.box[1], b.box[2], b.box[3]];
    const { part } = this;
    c.baked = this.plain;
    c.sx = Math.floor((l - r.left * big) * q) - 2; c.sy = Math.floor((t - r.top * big) * q) - 2;
    const [sw, sh] = [Math.ceil((e + r.right * big) * q) - c.sx + 4, Math.ceil((k + r.foot * big + 6) * q) - c.sy + 4];
    c.bx = Math.floor((l - r.half * big) * scale) - 2; c.by = Math.floor((t - r.up * big) * scale) - 2;
    let [right, foot] = [Math.ceil((e + r.half * big) * scale) + 4, Math.ceil((k + r.low * big + 6) * scale) + 4];
    if (c.baked) { c.bx = Math.min(c.bx, Math.floor(c.sx / part)); c.by = Math.min(c.by, Math.floor(c.sy / part)); right = Math.max(right, Math.ceil((c.sx + sw) / part)); foot = Math.max(foot, Math.ceil((c.sy + sh) / part)); }
    const size = (o: HTMLCanvasElement, w: number, h: number) => { if (o.width < w || o.height < h || o.width > w * 2 + 40) { o.width = w; o.height = h; } else o.getContext('2d')!.clearRect(0, 0, o.width, o.height); return o.getContext('2d')!; };
    const g = size(c.body, right - c.bx, foot - c.by);
    const s = size(c.shade, sw, sh);
    c.spots.clear(); c.dim.clear();
    const mark = (on: Set<number>, x: number, y: number, w: number, h: number) => { for (let j = Math.max(0, Math.floor(y / SPOT)); j * SPOT < y + h; j++) for (let i = Math.max(0, Math.floor(x / SPOT)); i * SPOT < x + w; i++) on.add(j * 1024 + i); };
    const order = b.men.map((_, i) => i).sort((i, j) => b.men[i].y - b.men[j].y);
    for (const i of order) {
      const m = b.men[i];
      const p = pages[i];
      const at = Math.min(m.frame, p.frames - 1);
      const row = m.id % FACES;
      const [x, y] = [Math.round((m.x - r.left * big) * q) - c.sx, Math.round((m.py + m.deep * 0.4 - r.top * big) * q) - c.sy];
      const z = (row * p.frames + at) * 4;
      const [x0, y0, x1, y1] = [p.shade4[z], p.shade4[z + 1], p.shade4[z + 2], p.shade4[z + 3]];
      if (x1 <= x0 || y1 <= y0) continue;
      s.drawImage(p.shade, at * p.sw + x0, row * p.sh + y0, x1 - x0, y1 - y0, x + x0, y + y0, x1 - x0, y1 - y0);
      if (c.baked) mark(c.spots, (x + x0 + c.sx) / part - c.bx - 1, (y + y0 + c.sy) / part - c.by - 1, (x1 - x0) / part + 2, (y1 - y0) / part + 2); else mark(c.dim, x + x0, y + y0, x1 - x0, y1 - y0);
    }
    if (c.baked) { g.globalAlpha = SHADE_ALPHA; g.drawImage(c.shade, 0, 0, sw, sh, c.sx / part - c.bx, c.sy / part - c.by, sw / part, sh / part); g.globalAlpha = 1; }
    for (const i of order) {
      const m = b.men[i];
      const p = pages[i];
      const at = Math.min(m.frame, p.frames - 1);
      const row = m.id % FACES;
      const z = (row * p.frames + at) * 4;
      const [x0, y0, x1] = [p.body4[z], p.body4[z + 1], p.body4[z + 2]];
      const tall = (m.deep > 0.3 ? Math.min(p.body4[z + 3], Math.ceil((r.up - m.deep + 1.2) * p.res)) : p.body4[z + 3]) - y0;
      if (tall < 1 || x1 <= x0) continue;
      const [x, y] = [Math.round(m.x * scale) - Math.round(r.half * p.res) - c.bx, Math.round((m.py + m.deep) * scale) - Math.round(r.up * p.res) - c.by];
      g.drawImage(p.body, at * p.w + x0, row * p.h + y0, x1 - x0, tall, x + x0, y + y0, x1 - x0, tall);
      mark(c.spots, x + x0, y + y0, x1 - x0, tall);
    }
    c.fresh = true;
    // They take turns, so that no frame has them all to do.
    c.made = this.frame - (c.made < 0 ? b.id % REST : 0);
    c.key = key; c.at = now + (b.id % 5) * 3; c.x = b.x; c.y = b.y;
    return c;
  }

  /** Settle, now and then, which trees have anybody about them. Close to, all of them are drawn afresh, for they stir in the wind. */
  private sort(now: number, all: boolean): void {
    const { about, land } = this;
    if (now - about.at < 380 && all === this.stirs) return;
    about.at = now;
    this.stirs = all;
    const boxes = [...this.ranks.bodies.values()].filter(b => b.men.length).map(b => b.box);
    const settle = (list: readonly { x: number; y: number }[], on: boolean[]) => list.forEach((r, i) => {
      const is = all || boxes.some(b => r.x > b[0] - 95 && r.x < b[2] + 95 && r.y > b[1] - 60 && r.y < b[3] + 110);
      if (is !== on[i]) { if (on[i] !== undefined || is) this.still.change(r.x, r.y); on[i] = is; this.sorted++; }
    });
    settle(land.trees, about.trees);
    settle(land.hedges, about.hedges);
  }
  private stirs = false;
  /** Changed whenever a tree is taken up from the ground, or laid down with it. */
  private sorted = 0;
  /** The wind's time at the last frame. */
  private flew = -1;
  /** What the canvas has on it: how the view lay, and which squares had something stirring in them. */
  private held: { same: string; dirty: Uint8Array; on: HTMLCanvasElement | null } = { same: '', dirty: new Uint8Array(0), on: null };
  /** The machine cannot keep up: cloud shadow and the dusk at the edge are left out, which are the whole screen gone over twice for very little, and a company is drawn as one from nearer to. */
  plain = false;
  private gaps: number[] = [];
  private drawn = 0;
  private quick = 0;
  /** Judged by the time from one frame to the next, over a second or so. It comes down soon and goes back late. */
  private keepUp(now: number): void {
    const gap = now - this.drawn;
    this.drawn = now;
    if (gap > 1200 || !this.whole) { this.gaps = []; return; }
    this.gaps.push(gap);
    if (this.gaps.length < 8 || this.gaps.reduce((a, b) => a + b, 0) < 900) return;
    const mid = this.gaps.sort((a, b) => a - b)[this.gaps.length >> 1];
    this.gaps = [];
    if (mid > 30) { this.plain = true; this.quick = 0; } else if (this.plain && mid < 19 && ++this.quick > 12) { this.plain = false; this.quick = -24; } else if (mid >= 19) this.quick = Math.min(0, this.quick);
  }
  private readonly crowds = new Map<number, Crowd>();
  private frame = 0;

  // --------------------------------------------------------------------------------------------------- what stands there

  private falling(g: CanvasRenderingContext2D, shade: boolean, i: number, t: number, res: number): void {
    const d = this.ranks.downs[i];
    const u = clamp((t - d.at) / 1.05);
    const p = this.figures.get(d.kit, u >= 1 ? 'lie' : 'fall', lies(d.face), res);
    this.figures.get(d.kit, 'lie', lies(d.face), res, true);
    if (!p) return;
    const col = Math.min(p.frames - 1, Math.floor(u * FRAMES.fall));
    const r = p.room;
    const py = this.land.high(d.x, d.y);
    const v = d.id % FACES;
    const k = this.big;
    if (shade) g.drawImage(p.shade, col * p.sw, v * p.sh, p.sw, p.sh, d.x - r.left * k, py - r.top * k, (p.sw * k) / p.dim, (p.sh * k) / p.dim);
    else g.drawImage(p.body, col * p.w, v * p.h, p.w, p.h, d.x - r.half * k, py - r.up * k, (p.w * k) / p.res, (p.h * k) / p.res);
  }
  private horse(g: CanvasRenderingContext2D | null, shade: CanvasRenderingContext2D | null, i: number): void {
    const h = this.ranks.loose[i];
    if (shade) shade.fillStyle = SHADE;
    animal(g, shade, 'pony', { x: h.x, y: this.land.high(h.x, h.y), t: this.ranks.t, id: h.id, season: this.land.season, k: 1.1, go: { dx: Math.cos(h.a), dy: Math.sin(h.a), walk: h.walk / 2, pace: 1, run: true } });
  }
  /** Where one of their guns stands, as it shows, and its depth. */
  private gunAt(b: Body, i: number): [number, number, number] {
    const guns = Math.ceil(b.men.length / CREW);
    const s = (i - (guns - 1) / 2) * 52;
    const [x, y] = [b.x - Math.sin(b.a) * s - Math.cos(b.a) * 8, b.y + Math.cos(b.a) * s - Math.sin(b.a) * 8];
    return [x, this.land.high(x, y), y];
  }
  private cannon(b: Body) { const face = Math.round((b.a / Math.PI) * 8) & 15; return this.sprites.get(`gun/${face}`, GUN_ROOM, 3, this.land.season, { t: 'cannon', face }); }
  private ripple(g: CanvasRenderingContext2D, m: { x: number; y: number; py: number; id: number; v: number }, s: number): void {
    g.strokeStyle = this.land.inWater(m.x, m.y) ? 'rgba(220,234,236,.5)' : 'rgba(60,66,40,.45)';
    g.lineWidth = 0.6;
    const r = 3.4 + (m.v > 4 ? Math.sin(s * 6 + m.id) * 0.8 + 0.8 : Math.sin(s * 1.3 + m.id) * 0.3);
    g.beginPath(); g.ellipse(m.x, m.py, r, r * 0.42, 0, 0, Math.PI * 2); g.stroke();
  }

  // --------------------------------------------------------------------------------------------------- banners

  /** Who carries the banner of each company: a man in the second rank, behind the middle. Those who run have thrown it down. */
  private bearers(): Map<number, number> {
    const out = new Map<number, number>();
    for (const b of this.ranks.bodies.values()) {
      if (!b.men.length || b.c.state === 'rout' || b.c.state === 'gone') continue;
      const n = b.men.length;
      out.set(b.id, b.men[b.kit.arm === 'gun' ? n - 1 : Math.min(n - 1, (n > b.files ? b.files : 0) + Math.floor(Math.min(b.files, n) / 2))].id);
    }
    return out;
  }
  /**
   * A plain cloth on a pole. Yours has a swallow's tail, a friend's runs to a point, an enemy's is square; a captain's is
   * half as large again. From far off it is drawn larger than it is, for it is what tells one crowd of men from another.
   */
  private banner(g: CanvasRenderingContext2D, f: Field, b: Body, x: number, y: number, z: number, s: number): void {
    const party = f.parties[b.c.party];
    const led = !!party.captain?.alive && party.captain.company === b.id;
    const who: Whose = whose(f, b.c);
    const cloth = LIVERY[coatOf(party, b.c.party)].cloth;
    const k = (led ? 1.36 : 1) * clamp(0.62 / z, 1, 2.5);
    const seat = b.kit.arm === 'horse' ? 13 : 0;
    const top = 31 * k + seat + 4;
    const blow = wind(s, x, y);
    const [LONG, H] = [(who === 'yours' || led ? 21 : 17) * k, 11.5 * k];
    g.lineCap = 'butt';
    for (const [c, w, o] of [['#33271a', 1.9, 0], ['#c2a676', 0.8, -0.35]] as const) { g.strokeStyle = c; g.lineWidth = w * Math.sqrt(k); g.beginPath(); g.moveTo(x + o, y - 6 - seat); g.lineTo(x + o, y - top - 1.5 * k); g.stroke(); }
    g.fillStyle = led ? '#f0cf6a' : '#d8dde0'; g.beginPath(); g.arc(x, y - top - 2 * k, (led ? 1.7 : 1.1) * k, 0, 7); g.fill();
    const n = 7;
    const slack = clamp(1.05 - blow * 1.35, 0.05, 0.75);
    const wave = (u: number) => u * 5.6 - s * (4 + blow * 3) + b.id;
    const at = (u: number, v: number): [number, number] => {
      const w = Math.sin(wave(u)) * (0.3 + u) * (0.7 + blow) * 1.25 * k;
      const taper = who === 'friend' || who === 'one' || who === 'waits' ? 1 - u * 0.86 : 1;
      return [x + 0.6 + u * LONG * (1 - slack * 0.42), y - top + u * u * LONG * slack * 0.75 + w + H * (0.5 + (v - 0.5) * taper)];
    };
    const bands = cloth.length;
    for (let j = 0; j < bands; j++) for (let i = 0; i < n; i++) {
      const [u0, u1] = [i / n, Math.min(1, (i + 1.12) / n)];
      const [v0, v1] = [j / bands, (j + 1) / bands];
      // The last of a swallow's tail is cut in, from both corners to the middle.
      const p = i === n - 1 && who === 'yours' ? (j ? [at(u0, 0.5), at(1.14, 1), at(u0, 1)] : [at(u0, 0), at(1.14, 0), at(u0, bands > 1 ? 0.5 : 1)]) : [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
      g.fillStyle = cloth[j];
      g.beginPath(); p.forEach((r, m) => (m ? g.lineTo(r[0], r[1]) : g.moveTo(r[0], r[1]))); g.closePath(); g.fill();
      const fold = Math.cos(wave((u0 + u1) / 2));
      if (Math.abs(fold) > 0.25) { g.fillStyle = fold > 0 ? `rgba(255,246,214,${(fold * 0.24).toFixed(2)})` : `rgba(16,10,14,${(-fold * 0.34).toFixed(2)})`; g.fill(); }
    }
  }

  // --------------------------------------------------------------------------------------------------- marks and plates

  /** Whereabouts `marked` and the leads draw, near enough: a place on the flat, and how far about it. */
  private markings(f: Field, shown: FieldShown, touch: (x: number, y: number, r: number) => void): void {
    const { bodies } = this.ranks;
    const line = (b: Body, x: number, y: number) => { const n = Math.ceil(Math.hypot(x - b.x, y - b.y) / 60); for (let i = 0; i <= n; i++) touch(b.x + ((x - b.x) * i) / n, b.y + ((y - b.y) * i) / n, 48); touch(x, y, Math.hypot(...extent(b)) + 34); };
    for (const b of bodies.values()) {
      const chosen = shown.chosen.includes(b.id);
      const who = whose(f, b.c);
      if (!b.men.length || !(chosen || shown.over === b.id || shown.reach?.includes(b.id) || (shown.aiming && who !== 'yours' && who !== 'friend'))) continue;
      touch(b.x, b.y, Math.hypot(...extent(b)) + 34);
      const o = b.c.order;
      if (!chosen) continue;
      if (o.do === 'go') line(b, ...this.land.flat(o.x / 10, o.y / 10));
      else if (o.do === 'at' || o.do === 'charge') { const e = bodies.get(o.foe); if (e) line(b, e.x, e.y); }
    }
    for (const l of shown.lead ?? []) {
      const b = bodies.get(l.id);
      const e = l.foe !== undefined ? bodies.get(l.foe) : undefined;
      if (b) { if (e) line(b, e.x, e.y); else line(b, ...this.land.flat(l.x / 10, l.y / 10)); }
    }
  }
  /** On the ground, under everybody's feet. */
  private marked(g: CanvasRenderingContext2D, f: Field, shown: FieldShown, scale: number, s: number): void {
    const { bodies } = this.ranks;
    const reach = new Set(shown.reach ?? []);
    const u = scale > 0.7 ? 1 : 0.8;
    for (const b of bodies.values()) {
      if (!b.men.length || b.c.state === 'gone' || b.c.state === 'rout') continue;
      const chosen = shown.chosen.includes(b.id);
      const over = shown.over === b.id;
      const who = whose(f, b.c);
      const mark = reach.has(b.id) || (shown.aiming && who !== 'yours' && who !== 'friend');
      if (!chosen && !over && !mark) continue;
      ring(g, this.land, b, ...extent(b), scale, chosen ? GOLD : mark ? '#ff9a7a' : '#fdf8e8', (chosen ? 3 : over ? 2.6 : 1.8) * u, chosen || over ? [] : [7, 5], chosen ? 'rgba(255,216,58,.13)' : '');
    }
    for (const id of shown.chosen) {
      const b = bodies.get(id);
      if (!b?.men.length || shown.lead?.some(l => l.id === id)) continue;
      const o = b.c.order;
      if (o.do === 'go') this.leads(g, b, this.land.flat(o.x / 10, o.y / 10), false, scale, s, true);
      else if ((o.do === 'at' || o.do === 'charge') && b.c.state !== 'fight') { const e = bodies.get(o.foe); if (e?.men.length) way(g, this.land, [b.x, b.y], [e.x + Math.cos(e.a) * 12, e.y + Math.sin(e.a) * 12], scale, GOLD, o.do === 'charge', s * 14); }
    }
  }
  /** The way to a place, and the ground they would cover when they had come to it. */
  private leads(g: CanvasRenderingContext2D, b: Body, to: [number, number], hot: boolean, scale: number, s: number, faint: boolean): void {
    if (Math.hypot(to[0] - b.x, to[1] - b.y) < 30) return;
    way(g, this.land, [b.x, b.y], to, scale, GOLD, hot, s * 14);
    ring(g, this.land, { x: to[0], y: to[1], a: Math.atan2(to[1] - b.y, to[0] - b.x) }, ...extent(b), scale, GOLD, faint ? 1.4 : 2.2, [6, 5]);
  }
  private settle(f: Field, shown: FieldShown, L: number, T: number, z: number, w: number, h: number, dpr: number, now: number, still: boolean, touch: (x: number, y: number, w: number, h: number) => void): void {
    const list: Asked[] = [];
    const reach = new Set(shown.reach ?? []);
    for (const b of this.ranks.bodies.values()) {
      if (!b.men.length || b.c.men <= 0 || b.c.state === 'gone') continue;
      const lift = b.kit.arm === 'horse' ? 40 : 30;
      const [x0, y0, x1, y1] = b.box;
      const who = whose(f, b.c);
      const over = shown.over === b.id;
      list.push({ id: b.id, c: b.c, whose: who, coat: coatOf(f.parties[b.c.party], b.c.party), box: [(x0 - L) * z, (y0 - lift - T) * z - 2, (x1 - L) * z, (y1 + 5 - T) * z], shown: { chosen: shown.chosen.includes(b.id), over, aimed: reach.has(b.id) || (shown.aiming && over && who !== 'yours' && who !== 'friend') } });
    }
    const c = shown.covered;
    this.tags.settle(list, [c?.left ?? 0, c?.top ?? 0, w - (c?.right ?? 0), h - (c?.foot ?? 0)], dpr, z * PX, now, still, touch);
  }
}
