/**
 * The road to Bosworth, as a strip of it for each page of the march: the fell above the Duddon, the sands of Leven and Kent
 * with their guide, Lancaster, the plain by Preston and Warrington, the woods and heaths of Staffordshire, and the camp by
 * night near Atherstone. The men who go along it are the men who went, at one figure a man. Drawing only, by the same hands
 * as the field (picture.ts), and it knows nothing of the rules or of any screen: whoever wants a strip gives it a canvas.
 */
import { TENT_ROOM } from '../camp';
import { SCRUB_ROOM, TREE_ROOM, type TreeKind } from '../growing';
import { SHADE, SHADE_ALPHA, type Season } from '../kit';
import { CELL, type FieldPlan } from '../../sim/fields';
import type { FieldArm } from '../../sim/types';
import type { Armed } from '../arms';
import { BUILDING_ROOM } from '../buildings/sorts';
import { drawLight, drawSplash, glow, smoke, wind } from '../fx';
import { Hands } from '../hands';
import { castPerson, hash, person, pony, type Person } from '../people';
import type { Recipe } from '../picture';
import { Sprites, facing, lay, layShade, type Kept } from '../sprites';
import { drawCloudShade, drawWater } from '../water';
import { FACES, Figures, ROUND } from './figures';
import { Land, PX, type Lie } from './land';
import { Still } from './still';

/** Squares along a strip and across it. */
const [LONG, WIDE] = [64, 14];
interface House { kind: Extract<Recipe, { t: 'house' }>['kind']; level: number; v: number; x: number; y: number }
interface Leg extends Lie { title: string; ground: (x: number, y: number) => string; height: (x: number, y: number) => number; /** Where the head of them is as the page opens, in squares: beside whatever there is to see. */ from: number; houses?: House[]; night?: boolean; guide?: boolean; season: Season }
const near = (x: number, y: number, cx: number, cy: number, r: number) => Math.hypot(x - cx, (y - cy) * 1.4) < r;
const across = (at: (x: number) => number, wear: number, track = false) => [{ at: Array.from({ length: 12 }, (_, i): [number, number] => { const x = -7 + (i * (LONG + 14)) / 11; return [x, at(x)]; }), wear, track }];
const bank = (x: number, y: number, a: number, b: number) => 4.4 + Math.sin(x * a) * 2 + Math.sin(y * b + x * 0.2) * 1.8;

/** One to a page of the march, in order. */
export const LEGS: readonly Leg[] = [
  {
    title: 'fell', from: 41, season: 1, trees: ['birch', 'thorn', 'birch', 'holly'], roads: across(x => 7.5 + Math.sin(x * 0.13) * 1.6, 1.3),
    ground: (x, y) => { const b = x - 45 - Math.round(Math.sin(y * 0.6)); return b >= 0 && b < 2 ? (y >= 5 && y <= 11 ? 'f' : '~') : near(x, y, 14, 4, 2.6) || near(x, y, 53, 10, 3.4) || near(x, y, 38, 4, 2.4) ? 'w' : near(x, y, 27, 11, 3) ? 'm' : '.'; },
    height: (x, y) => Math.max(0, Math.min(9, Math.round(bank(x, y, 0.21, 0.5) * (x > 38 ? Math.max(0, (Math.abs(x - 46) - 2) / 8) : 1) + (y < 3 ? 2 : 0)))),
  },
  {
    title: 'sands', from: 34, season: 1, guide: true, trees: ['thorn'], roads: [], sand: (x, y) => y > 1.2 + Math.sin(x * 0.3) * 0.8 && x > 3 + Math.sin(y * 0.9) && x < 61,
    ground: (x, y) => { const b = x - 30 - Math.round(Math.sin(y * 0.4) * 2); return b >= 0 && b < 6 ? 'f' : x > 6 && near(x, y, 16, 13, 4) ? '~' : '.'; },
    height: (_, y) => (y < 1 ? 2 : 0),
  },
  {
    title: 'lancaster', from: 40, season: 1, trees: ['ash', 'oak', 'thorn', 'ash'], roads: across(x => 8 + Math.sin(x * 0.1) * 0.7, 2.4, true),
    ground: (x, y) => (near(x, y, 13, 4, 2.4) || near(x, y, 53, 11, 3) ? 'w' : (y === 10 && x > 14 && x < 27) || (y === 5 && x > 50) ? 'h' : '.'),
    height: (x, y) => (near(x, y, 33, 2, 9) ? Math.max(0, Math.round(4 - Math.hypot(x - 33, (y - 2) * 1.4) * 0.6)) : 0),
    houses: [{ kind: 'pele', level: 3, v: 0, x: 33, y: 5.5 }, { kind: 'chapel', level: 3, v: 1, x: 40, y: 5.9 }, ...[[21, 6], [24.4, 5.7], [28.4, 6.1], [36.6, 6.2], [44, 6.1], [47.3, 5.8], [27, 9.9], [30.8, 10.2], [34.7, 9.9], [38.6, 10.3], [43, 10]].map(([x, y], i): House => ({ kind: 'cottage', level: 2, v: i, x, y }))],
  },
  {
    title: 'plain', from: 36, season: 1, trees: ['ash', 'thorn', 'ash', 'oak'], roads: across(x => 7 + Math.sin(x * 0.07 + 1) * 0.9, 2.2),
    ground: (x, y) => (near(x, y, 46, 11, 5) ? 'm' : (y === 5 && (x < 25 || x > 32)) || (y === 9 && x < 37) || ((x === 12 || x === 19 || x === 40 || x === 52) && y < 5) || ((x === 16 || x === 27) && y > 9) ? 'h' : '.'),
    height: () => 0, houses: [{ kind: 'farm', level: 2, v: 1, x: 28.5, y: 5 }],
  },
  {
    title: 'staffordshire', from: 38, season: 1, trees: ['oak', 'birch', 'oak', 'holly'], roads: across(x => 7.4 + Math.sin(x * 0.16) * 1, 2),
    ground: (x, y) => (Math.abs(y - 7.2) > 1.7 + Math.sin(x * 0.7) * 0.6 && Math.sin(x * 0.17 + 1) + Math.sin(y * 0.8) * 0.3 > -0.1 ? 'w' : '.'),
    height: (x, y) => Math.max(0, Math.round(1.6 + Math.sin(x * 0.18) * 1.7 + (y < 4 ? 1 : 0))),
  },
  { title: 'camp', from: 0, season: 1, night: true, trees: ['oak', 'ash', 'oak', 'thorn'], roads: across(() => 12, 2), ground: (x, y) => (near(x, y, 12, 1, 4) || near(x, y, 52, 2, 5) ? 'w' : y === 0 && x > 18 && x < 44 ? 'h' : '.'), height: () => 0 },
];

export interface Marching { arm: FieldArm; men: number }

export class RoadPicture {
  private readonly leg: Leg;
  private readonly land: Land;
  private readonly hands = new Hands(1);
  private readonly sprites = new Sprites(this.hands);
  private readonly figures: Figures;
  private readonly still: Still;
  private readonly shadow = document.createElement('canvas');
  private readonly seen: { x: number; y: number; d: number; draw: () => Kept | null; k: number }[] = [];
  private scale = 0;
  private settled = 0;

  /** `at` is the page of the march, from 0. Past the last it is the camp. */
  constructor(at: number) {
    const leg = (this.leg = LEGS[Math.max(0, Math.min(LEGS.length - 1, at))]);
    const rows = (of: (x: number, y: number) => string | number) => Array.from({ length: LONG * WIDE }, (_, i) => of(i % LONG, Math.floor(i / LONG))).join('');
    const plan: FieldPlan = { id: 'bosworth', title: `road/${leg.title}`, where: '', brief: '', note: '', w: LONG, h: WIDE, ground: rows(leg.ground), height: rows(leg.height), wet: false, limit: 0, rain: 0, posts: {} };
    this.land = new Land(plan, { ...leg, over: 4 });
    this.figures = new Figures(this.hands, leg.season);
    this.figures.most = 24e6;
    this.still = new Still(this.land, this.hands, this.figures);
    const put = (x: number, y: number, k: number, key: string, room: readonly [number, number, number], seed: number, of: Recipe) => this.seen.push({ x, y: this.land.high(x, y), d: y, k, draw: () => this.sprites.get(key, room, seed, leg.season, of) });
    for (const t of this.land.trees) if (!leg.houses?.some(h => { const [x, y] = this.land.flat(h.x * CELL, h.y * CELL); return Math.hypot(x - t.x, y - t.d) < 90; })) put(t.x, t.d, t.k, `tree/${t.kind}/${t.v}`, TREE_ROOM, 300 + t.v * 7 + t.kind.length, { t: 'tree', kind: t.kind as TreeKind, v: t.v, age: 1 });
    for (const b of this.land.hedges) put(b.x, b.d, b.k, `bush/${b.kind}/${b.v}`, SCRUB_ROOM, 5 + b.v, { t: 'scrub', kind: b.kind, v: b.v });
    for (const h of leg.houses ?? []) { const [x, y] = this.land.flat(h.x * CELL, h.y * CELL); put(x, y, 1, `house/${h.kind}/${h.v}`, BUILDING_ROOM(h.kind, h.level), h.v * 13 + 3, { t: 'house', kind: h.kind, level: h.level, v: h.v }); }
    if (leg.night) TENTS.forEach(([tx, ty], i) => { const [x, y] = this.land.flat(tx * CELL, ty * CELL); put(x, y, 1.15, `tent/${i % 4}/${i === 4}`, TENT_ROOM, i, { t: 'tent', v: i % 4, house: 0, lord: i === 4 }); });
    this.seen.sort((a, b) => a.d - b.d);
  }
  close(): void { this.still.close(); this.sprites.close(); this.figures.clear(); this.hands.close(); this.shadow.width = 0; }
  /** Nothing is wanting of it. */
  get whole(): boolean { return this.still.lacking + this.still.rough + this.sprites.lacking + this.sprites.rough + this.figures.lacking === 0; }

  /** Where the road runs at so many pixels from its beginning, and which way. */
  private along(far: number): { x: number; y: number; a: number } {
    const l = this.land.roads[0]?.l;
    if (!l) { const [x, y] = this.land.flat(-40, 72 + Math.sin(far * 0.0022) * 8); return { x: x + far, y, a: 0 }; }
    let [lo, hi] = [0, l.far.length - 2];
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (l.far[m] <= far) lo = m; else hi = m - 1; }
    const u = Math.max(0, Math.min(1, (far - l.far[lo]) / Math.max(0.01, l.far[lo + 1] - l.far[lo])));
    const [a, b] = [Math.max(0, lo - 3), Math.min(l.far.length - 1, lo + 4)];
    return { x: l.x[lo] + (l.x[lo + 1] - l.x[lo]) * u, y: l.d[lo] + (l.d[lo + 1] - l.d[lo]) * u, a: Math.atan2(l.d[b] - l.d[a], l.x[b] - l.x[a]) };
  }

  /** Draw it over a canvas `w` by `h`. `seconds` that stand still hold everybody where he is. `tired` slows them, 0 to 1. */
  draw(g: CanvasRenderingContext2D, w: number, h: number, dpr: number, seconds: number, men: readonly Marching[], ponies = 0, tired = 0): void {
    const { land, leg } = this;
    const z = Math.max(h / (WIDE * CELL * PX * 0.92), w < 520 ? 0.46 : 0.52);
    const scale = z * dpr;
    const now = performance.now();
    if (scale !== this.scale) { this.settled = this.scale ? now + 150 : 0; this.scale = scale; }
    const kinds: Armed[] = men.flatMap(m => Array.from({ length: m.men }, (): Armed => ({ arm: m.arm, house: 0, late: true })));
    // Two and two, the horse first, and the ponies with the bread behind.
    kinds.sort((a, b) => ORDER[a.arm] - ORDER[b.arm]);
    const rows: number[] = [];
    let long = 0;
    for (let i = 0; i < kinds.length; i += 2) { rows.push(long); long += kinds[i].arm === 'horse' ? 27 : 14.5; }
    const all = long + ponies * 24;
    const end = (land.roads[0]?.l.far.at(-1) ?? (LONG + 8) * CELL * PX) - 60;
    const run = Math.max(900, end - all - 300);
    const gone = seconds * (15 - tired * 4);
    const head = leg.night ? 0 : all + 200 + ((gone + Math.max(0, (leg.from + 7) * CELL * PX - all - 200)) % run);
    const mid = leg.night ? null : this.along(head - Math.min(all / 2, (w / z) * 0.36));
    const [cx, cy] = mid ? [mid.x, mid.y] : land.flat((LONG / 2) * CELL, 6.6 * CELL);
    const [L, T] = [Math.max(20, Math.min(land.ground.w - w / z - 20, cx - w / z / 2)), Math.max(land.high(cx, land.flat(0, -3 * CELL)[1]), land.high(cx, cy) - h / z / 2)];
    const [X, Y] = [Math.round(L * scale), Math.round(T * scale)];
    const [R, B] = [L + w / z, T + h / z];
    this.sprites.begin(scale, now < this.settled, true);
    this.figures.begin();
    this.figures.soft = 0.5;
    const res = Math.round(scale * 250) / 250;
    facing(g.canvas, scale, X, Y);
    const world = () => g.setTransform(scale, 0, 0, scale, -X, -Y);
    world();
    g.globalAlpha = 1;
    if (this.still.ready(g, scale, X, Y, now < this.settled, true, res, 1, [], 0)) this.still.spread(g);
    world();
    if (land.wet || leg.sand) drawWater(g, land.ground, L, T, R, B, seconds, leg.season);

    const s = this.shadow.getContext('2d')!;
    const [sw, sh] = [Math.ceil(w * dpr * 0.5), Math.ceil(h * dpr * 0.5)];
    if (this.shadow.width !== sw || this.shadow.height !== sh) { this.shadow.width = sw; this.shadow.height = sh; }
    s.setTransform(1, 0, 0, 1, 0, 0); s.clearRect(0, 0, sw, sh);
    const q = scale * 0.5;
    s.setTransform(q, 0, 0, q, -X * 0.5, -Y * 0.5);
    s.fillStyle = SHADE;
    const things: { d: number; draw: () => void }[] = [];
    for (const t of this.seen) {
      if (t.x < L - 140 || t.x > R + 140 || t.y < T - 90 || t.y > B + 160) continue;
      const p = t.draw();
      if (p) { layShade(s, p, t.x, t.y, t.k); things.push({ d: t.d, draw: () => lay(g, p, t.x, t.y, t.k) }); }
    }
    /** Whoever sits in the light of a fire. */
    const lit: { d: number; draw: () => void }[] = [];
    const live = (o: Person, d: number) => { castPerson(s, o); (leg.night ? lit : things).push({ d, draw: () => person(g, o) }); };
    const fires: [number, number][] = [];
    /** Whoever is drawn whole is cut off where the water has him. */
    const sunk = (x: number, y: number, deep: number, draw: () => void) => { if (deep < 0.5) { draw(); return; } g.save(); g.beginPath(); g.rect(x - 60, y - 90, 120, 91.5); g.clip(); draw(); g.restore(); };
    /** The water parts about his legs, trails behind him, and is thrown up at every other step or so. */
    const wading = (x: number, y: number, deep: number, id: number, horse: boolean) => {
      if (deep < 1.5) return;
      const k = horse ? 2 : 1;
      const beat = Math.sin(seconds * 5 + id * 1.9);
      g.lineCap = 'round'; g.lineWidth = 0.9;
      g.strokeStyle = 'rgba(240,247,246,.55)'; g.beginPath(); g.ellipse(x, y + 0.4, (3.6 + beat * 0.5) * k, 1.4 * k, 0, 0.2, Math.PI - 0.2); g.stroke();
      g.strokeStyle = 'rgba(240,247,246,.42)'; g.beginPath(); for (const v of [-1, 1]) { g.moveTo(x - 3 * k, y + 0.6 + v * 1.2 * k); g.lineTo(x - (9 + beat) * k, y + 0.6 + v * 2.7 * k); } g.stroke();
      const u = (seconds * 0.9 + hash(id, 11) * 3) % 3;
      if (u < 0.7) drawSplash(g, x + 3 * k, y, 0.06 + u, 0.75 * Math.sqrt(k), id);
    };
    if (leg.night) this.camp(live, fires, kinds, seconds);
    else {
      kinds.forEach((kit, i) => {
        const back = rows[i >> 1] + (hash(i, 1) - 0.5) * 5 * (1 + tired);
        const p = this.along(head - back);
        const side = (i % 2 ? 1 : -1) * (kit.arm === 'horse' ? 9 : 6.4) + (hash(i, 2) - 0.5) * 3.4;
        const [x, y] = [p.x - Math.sin(p.a) * side, p.y + Math.cos(p.a) * side];
        if (x < L - 40 || x > R + 40) return;
        const page = this.figures.get(kit, 'march', Math.round((p.a / Math.PI) * 8) & 15, res);
        if (!page) return;
        const deep = land.deep(x, y);
        const py = land.high(x, y);
        const frame = Math.floor((((head - back) / (kit.arm === 'horse' ? ROUND.horse : ROUND.march) + hash(i, 5)) % 1) * 8);
        const [cxp, cyp] = [frame * page.w, (i % FACES) * page.h];
        const r = page.room;
        // What he throws on the water is broken up by it.
        if (deep < 2) s.drawImage(page.shade, frame * page.sw, (i % FACES) * page.sh, page.sw, page.sh, x - r.left, py - r.top, page.sw / page.dim, page.sh / page.dim);
        const tall = deep > 0.3 ? Math.min(page.h, Math.ceil((r.up - deep + 1.2) * page.res)) : page.h;
        things.push({ d: y, draw: () => { g.setTransform(1, 0, 0, 1, 0, 0); const u = scale / page.res; g.drawImage(page.body, cxp, cyp, page.w, tall, Math.round(x * scale - X) - r.half * scale, Math.round((py + deep) * scale - Y) - r.up * scale, page.w * u, tall * u); world(); wading(x, py, deep, i, kit.arm === 'horse'); } });
      });
      for (let i = 0; i < ponies; i++) {
        const p = this.along(head - long - 26 - i * 24);
        const o = { x: p.x, y: land.high(p.x, p.y), dx: Math.cos(p.a), dy: Math.sin(p.a), walk: head + i * 7, loads: ['bread', 'bread'] as const, t: seconds, id: i * 3 + 1, season: leg.season, pace: 1, k: 1.05 };
        const deep = land.deep(p.x, p.y);
        if (deep < 2) pony(null, s, o);
        things.push({ d: p.y, draw: () => { sunk(o.x, o.y, deep, () => pony(g, null, { ...o, y: o.y + deep })); wading(o.x, o.y, deep, 90 + i, true); } });
      }
      // Nobody crosses the sands without one who crossed them yesterday.
      if (leg.guide) { const p = this.along(head + 58); const [y, deep] = [land.high(p.x, p.y), land.deep(p.x, p.y)]; const o: Person = { x: p.x, y: y + deep, dx: Math.cos(p.a), dy: Math.sin(p.a), walk: head, pace: 1, t: seconds, id: 3, role: 'worker', as: 'elder', season: leg.season, k: 1.12, load: 'tools' }; if (deep < 2) castPerson(s, o); things.push({ d: p.y, draw: () => { sunk(p.x, y, deep, () => person(g, o)); wading(p.x, y, deep, 7, false); } }); }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = leg.night ? 0.2 : SHADE_ALPHA; g.drawImage(this.shadow, 0, 0, sw * 2, sh * 2); g.globalAlpha = 1;
    world();
    things.sort((a, b) => a.d - b.d).forEach(t => t.draw());
    lit.sort((a, b) => a.d - b.d);
    if (!leg.night) drawCloudShade(g, L, T, R, B, seconds, leg.season);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (leg.night) {
      // Night: everything goes blue and dark, and then the fires are put back.
      g.globalCompositeOperation = 'multiply'; g.fillStyle = '#62709c'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
      world();
      for (const [x, y] of fires) {
        for (const r of [190, 90]) glow(g, x, y - 4, r, seconds);
        fire(g, x, y, seconds);
      }
      for (const t of lit) t.draw();
      for (const [x, y] of fires) smoke(g, x, y - 12, seconds, 0.9, wind(seconds, x, y), 10);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    } else drawLight(g, w, h, leg.season, seconds, 0.4, true);
    // Where the strip begins again nobody is seen to jump.
    if (!leg.night) { const u = (gone + Math.max(0, (leg.from + 7) * CELL * PX - all - 200)) % run; const dark = Math.max(0, 1 - u / 14, 1 - (run - u) / 14); if (dark > 0 && gone > 20) { g.fillStyle = `rgba(20,18,12,${dark.toFixed(2)})`; g.fillRect(0, 0, w, h); } }
    this.hands.turn();
  }

  /** About the fires, after dark: some down on their hams, some standing, and one who watches. */
  private camp(live: (o: Person, d: number) => void, fires: [number, number][], kinds: readonly Armed[], t: number): void {
    const n = Math.min(26, kinds.length);
    FIRES.forEach(([fx, fy], k) => {
      const [x, y] = this.land.flat(fx * CELL, fy * CELL);
      fires.push([x, this.land.high(x, y)]);
      for (let i = k; i < n; i += FIRES.length) {
        const j = (i - k) / FIRES.length;
        const a = 0.4 + j * 0.86 + k;
        const sits = hash(i, 3) < 0.72;
        const r = sits ? 27 : 46;
        const [px, py] = [x + Math.cos(a) * r, y + Math.sin(a) * r * 0.72];
        live({ x: px, y: this.land.high(px, py), dx: x - px, dy: y - py, walk: 0, pace: 0, t: t + i * 1.7, id: i * 5 + 2, role: 'worker', season: 1, k: 1.12, act: sits ? 'warm' : 'guard', arms: { ...kinds[i], foot: true } }, py);
      }
    });
  }
}
const ORDER: Record<FieldArm, number> = { horse: 0, arms: 1, bow: 2, bill: 3, pike: 4, gun: 5 };
const FIRES: readonly (readonly [number, number])[] = [[24.6, 7.1], [32.4, 7.5], [40.2, 6.9]];
const TENTS: readonly (readonly [number, number])[] = [[21.6, 6.2], [25.4, 5.9], [28.8, 6.3], [36.4, 6.2], [32.8, 6], [39.6, 5.8], [43.4, 6.2], [20.4, 8], [44.6, 8.1]];

/** A small fire of sticks on the ground. */
function fire(g: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  g.lineCap = 'round';
  for (const [a, b, c, d] of [[-7, 1, 6, -2], [-5, -2, 7, 2], [0, 3, 1, -4]]) { g.strokeStyle = '#2a1a10'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + a, y + b); g.lineTo(x + c, y + d); g.stroke(); }
  for (const [k, c, a] of [[1, '#c4491c', 0.7], [0.72, '#f0892c', 0.85], [0.4, '#ffe19a', 0.95]] as const) {
    g.globalAlpha = a; g.fillStyle = c; g.beginPath();
    for (let i = 0; i < 4; i++) { const h = (9 + 6 * Math.sin(t * 7 + i * 2.1) + 3 * Math.sin(t * 13 + i)) * k; const px = x - 4 + i * 2.7; g.moveTo(px - 2.6 * k, y); g.quadraticCurveTo(px - 2.8 * k, y - h * 0.5, px + Math.sin(t * 5 + i) * 1.6, y - h); g.quadraticCurveTo(px + 3 * k, y - h * 0.45, px + 2.6 * k, y); }
    g.fill();
  }
  g.globalAlpha = 1;
}
