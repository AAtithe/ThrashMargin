/**
 * Bands and levies on the ground: who stands where, and what he is doing there. The state knows a band as a place and a
 * number of men; here they are so many men, each with his own place in the column, the line or the ring about a tower.
 *
 * It keeps what the state does not hold and the rules never read: where each man was last seen, so that he walks to his
 * next place and does not jump there, and who has fallen, so that he lies where he fell. With motion off, everybody is
 * simply where he should be.
 */
import { MUSTER, NEVER_BURNT, count, isTower, roomIn } from '../sim/warrules';
import { network, walkByRoad } from '../sim/route';
import { GOODS, RULES } from '../sim/rules';
import type { Arm, Band, Building, Fight, GameState, Good, Men, Siege } from '../sim/types';
import { LANES, lanesOf } from './buildings';
import { banner, drawLivePart } from './buildings/live';
import { LOOSED, POLE, ramAt, shaftOf, shot } from './arms';
import { TENT_ROOM, drawPole, drawRam } from './camp';
import { wind } from './fx';
import { TOP, type Ground } from './ground';
import { K, type P2, type Season } from './kit';
import { STRIDE, hash, offOf, type Animal, type Beast, type Person, type Pony } from './people';
import { layShade, lay, type Kept, type Sprites } from './sprites';
import { DECK, WET, along, stepsAt, type Line, type Ways } from './ways';

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t: number) => { const k = clamp(t); return k * k * (3 - 2 * k); };
const frac = (v: number) => v - Math.floor(v);
/** The colours of the border clans come after the four houses'. */
const HUE = (side: number) => (side < 0 ? 4 : side);
const RIDE = 19;

/** The way a man goes, carried on from frame to frame (scene.ts keeps the same for everybody else). */
export interface Tread { walk: number; pace: number; v: number; stretch: number; rush: number }
interface Man extends Tread {
  id: number; arm: Arm;
  /** Where he is on the flat of the ground, and how far a bridge lifts him. */
  x: number; y: number; lift: number; a: number;
  /** Where that shows. */
  px: number; py: number;
  hit: number; shot: number;
  /** He has not come yet, or has gone in at a door. */
  hid: boolean;
  /** Nobody saw him come: he is where he should be, and does not walk there. */
  snap: boolean;
  /** On his way home, and gone when he gets there. */
  to?: P2; until?: number;
}
interface Host { men: Man[]; seen: number; fought: number; routed: boolean; prey: 'cow' | 'sheep'; next: number; cheer: number; who: number; house: number; /** The last beat on which those within shot back. */ volley: number }
/** Where a man should be, which way he looks, and what he does there. */
interface Place { x: number; y: number; dx: number; dy: number; act?: Person['act']; lift?: number; over?: number; load?: Good | null; foot?: boolean; run?: boolean; hide?: boolean; aim?: number; march?: boolean }
interface Fallen { x: number; y: number; id: number; arm: Arm; house: number; at: number; tick: number; dx: number }
interface Flight { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; at: number; long: number; stay: number; brand?: boolean }
interface Runner extends Tread { x: number; y: number; to: P2; /** The way there by the paths, a place at a time, and how far a bridge lifts him at each. */ way: readonly [number, number, number][]; at: number; lift: number; id: number; beast?: Beast; as?: Person['as']; a: number; wait: number }
interface Field { x: number; y: number; ux: number; uy: number; seen: number }
interface Camp { tents: { x: number; y: number; v: number; lord: boolean }[]; fires: P2[]; ring: P2[]; gear: P2 | null; key: string }

export interface Stray { kind: Beast; x: number; y: number; d: number; id: number; roam?: number; flip?: boolean; go?: Animal['go']; t?: number; fade?: number }
/** What a frame of the scene lends, and what it takes back. */
export interface Muster {
  s: GameState; dales: readonly GameState[];
  g: CanvasRenderingContext2D; h: CanvasRenderingContext2D;
  t: number; dt: number; clock: number; passed: number; season: Season; size: number; near: boolean; frame: number;
  seen: (x: number, y: number, m?: number) => boolean;
  add: (d: number, draw: () => void) => void;
  folk: { o: Person; d: number }[]; beasts: Stray[]; ponies: { o: Pony; d: number }[];
  smokes: { x: number; y: number; k: number; id: number }[];
  splash: { x: number; y: number; id: number }[];
  heap: (goods: readonly Good[]) => Kept | null;
  /** Where whoever is being placed has his middle, on dry land. */
  dry: P2;
  /** The bands that may be seen (warread.ts, inView). */
  bands: readonly Band[];
  /** Those with nothing to do on a holy day, at each of the butts. */
  practice: readonly { x: number; y: number; level: number; n: number; id: number }[];
}

export class Hosts {
  private readonly hosts = new Map<string, Host>();
  private fallen: Fallen[] = [];
  private flights: Flight[] = [];
  private runners: Runner[] = [];
  private readonly fields = new Map<string, Field>();
  private readonly camps = new Map<number, Camp>();
  private readonly shut = new Map<number, boolean>();
  private readonly stands = new Map<number, { key: string; at: P2 }>();
  private last = -1;
  /** Where nobody walks through as things are: a fight, and robbers at a door. An oval of the flat ground each. */
  hot: { x: number; y: number; rx: number; ry: number }[] = [];
  private walls: { of: string; at: readonly (readonly [number, number, number, number])[] } = { of: '', at: [] };
  constructor(private readonly ground: Ground, private readonly ways: Ways, private readonly sprites: Sprites, private readonly tread: (g: Tread, gone: number, stride: number, dt: number) => void) {}

  /** Something is still going on that the state has done with: men on their way home, the fallen, an arrow in the grass. */
  get busy(): boolean { return this.hosts.size + this.fallen.length + this.flights.length + this.runners.length > 0; }
  private high(x: number, y: number): number { return TOP + y - this.ground.heightAt(x, y); }

  /** The band under a point of the picture, or null. */
  pick(x: number, y: number): number | null {
    let best: number | null = null;
    let bd = 17;
    for (const [key, h] of this.hosts) if (key[0] === 'b') for (const m of h.men) {
      if (m.hid || m.to) continue;
      const d = Math.hypot(m.px - x, (m.py - 10 - y) * 0.72);
      if (d < bd) { bd = d; best = h.who; }
    }
    return best;
  }
  /** The ground a band covers, as it shows: left, top, right and foot. */
  bounds(id: number): [number, number, number, number] | null {
    const h = this.hosts.get(`b${id}`);
    const up = h?.men.filter(m => !m.hid && !m.to);
    if (!up?.length) return null;
    return [Math.min(...up.map(m => m.px)) - 15, Math.min(...up.map(m => m.py)) - 34, Math.max(...up.map(m => m.px)) + 15, Math.max(...up.map(m => m.py)) + 7];
  }

  /** How far a building has burnt, 0 to 1, and whether anybody is still at it. */
  alight(s: GameState, house: number, b: Building, clock: number): number {
    if (b.up) {
      const band = s.war?.bands.find(q => q.stage === 'work' && fires(q, b) && q.against === house && q.target === b.id);
      return band ? clamp(((clock - band.t0) / Math.max(1, band.t1 - band.t0) - 0.14) / 0.6) : 0;
    }
    return !b.mason && b.masonAt > 0 ? clamp(1 - (clock - b.masonAt - 20) / BURNS) : 0;
  }

  /** Nobody is under arms anywhere: only whose gates stand open is kept, so that their shutting is seen. */
  quiet(dales: readonly GameState[]): void {
    if (this.hot.length) this.hot = [];
    dales.forEach((d, house) => { if (d.guard) this.shut.set(house, d.guard.shut); });
  }

  muster(c: Muster): void {
    const { s, t, dt } = c;
    const w = s.war;
    this.hot = [];
    if (!w) return;
    // A tick that has gone back is another game, or the same one opened again.
    if (s.tick < this.last) { this.hosts.clear(); this.fallen = []; this.flights = []; this.runners = []; this.fields.clear(); this.shut.clear(); }
    this.last = s.tick;
    const of = c.dales.map(d => `${d.orders}.${d.buildings.length}`).join();
    if (this.walls.of !== of) this.walls = { of, at: c.dales.flatMap(d => d.buildings.filter(b => b.kind !== 'bridge' && b.kind !== 'butts').map(b => { const [x, y] = this.ground.flat(b.node); const [w, h] = b.kind === 'hall' ? [97, 60] : b.kind === 'chapel' ? [68, 42] : RULES[b.kind].size > 1 ? [52, 34] : [37, 25]; return [x, y + 2, w, h] as const; })) };
    for (const b of c.bands) this.band(c, b, w.fights, w.sieges);
    c.dales.forEach((d, house) => { if (d.guard) this.home(c, d, house, w.fights); });
    for (const [key, h] of this.hosts) {
      if (h.seen === c.frame) continue;
      // Nobody is there one moment and gone the next: they go off home, on their feet.
      if (dt === 0 || !h.men.length) { this.hosts.delete(key); continue; }
      h.seen = c.frame - 1;
      const d = c.dales[h.house] ?? undefined;
      for (const m of h.men) if (!m.to) this.leave(m, d, t);
      this.place(c, h, h.men[0]?.id ?? 0, h.house, () => null);
      if (!h.men.length) this.hosts.delete(key);
    }
    this.shoot(c);
    this.dead(c);
    this.run(c);
  }

  /** Round a building and not through it: a point inside its yard is moved to the edge, unless that is where he is going. */
  private round(x: number, y: number, tx: number, ty: number): P2 {
    for (const [bx, by, w, h] of this.walls.at) {
      const [dx, dy] = [(x - bx) / w, (y - by) / h];
      if (dx > 1 || dx < -1 || dy > 1 || dy < -1) continue;
      const q = Math.hypot(dx, dy);
      if (q >= 1 || q < 0.01 || Math.hypot((tx - bx) / w, (ty - by) / h) < 1.02) continue;
      // Pushed out and a little on, the shorter way about.
      const [gx, gy] = [(tx - x) / w, (ty - y) / h];
      const side = Math.sign(dx * gy - dy * gx) || 1;
      const a = Math.atan2(dy, dx) + side * (1 - q) * 0.5;
      return [bx + Math.cos(a) * w, by + Math.sin(a) * h];
    }
    return [x, y];
  }

  /** The nearest place to this one that is not in somebody's yard. */
  private out(p: Place): Place {
    for (const [bx, by, w, h] of this.walls.at) {
      const [dx, dy] = [(p.x - bx) / w, (p.y - by) / h];
      if (dx > 1 || dx < -1 || dy > 1 || dy < -1) continue;
      const q = Math.hypot(dx, dy);
      if (q < 1) { const k = 1.03 / Math.max(q, 0.05); p.x = bx + dx * k * w; p.y = by + dy * k * h; }
    }
    return p;
  }

  // ------------------------------------------------------------------------------------------------------ who they are

  /** The men of a band by name, as near as may be the same as they were last frame. */
  private host(key: string, men: Men, who: number, c: Muster, at: P2, struck: boolean, from?: (i: number) => P2): Host {
    let h = this.hosts.get(key);
    if (!h) { h = { men: [], seen: 0, fought: -99, routed: false, prey: 'cow', next: 0, cheer: 0, who, house: 0, volley: -1 }; this.hosts.set(key, h); }
    h.seen = c.frame;
    for (const arm of ['horse', 'bill', 'bow'] as const) {
      const have = h.men.filter(m => m.arm === arm && !m.to);
      for (let n = have.length; n < men[arm]; n++) {
        const id = who * 61 + h.next++;
        const [x, y] = from && c.dt > 0 ? from(h.next) : at;
        h.men.push({ id, arm, x, y, lift: 0, a: 0, walk: hash(id, 1) * 20, pace: 0, v: 0, stretch: 1, rush: 0, px: x, py: this.high(x, y), hit: -9, shot: -1, hid: false, snap: !from || c.dt === 0 });
      }
      for (let n = have.length; n > men[arm]; n--) {
        // Whoever is in front is likeliest to go down.
        const [m] = have.splice(Math.floor(hash(who + n, c.s.tick) * Math.min(have.length, 6)), 1);
        if (struck && !m.hid) {
          h.men.splice(h.men.indexOf(m), 1);
          this.fallen.push({ x: m.x, y: m.y, id: m.id, arm, house: 0, at: c.t, tick: c.s.tick, dx: Math.cos(m.a) < 0 ? -1 : 1 });
          const by = h.men[Math.floor(hash(m.id, 5) * h.men.length)];
          if (by) by.hit = c.t + 0.15;
        } else this.leave(m, c.dales[0], c.t);
      }
    }
    h.men.sort((p, q) => ORDER[p.arm] - ORDER[q.arm] || p.id - q.id);
    return h;
  }
  /** Off home: to a cottage near by. */
  private leave(m: Man, d: GameState | undefined, t: number): void {
    let [bx, by, bd] = [m.x + 60, m.y + 40, 1e9];
    for (const b of d?.buildings ?? []) if (b.kind === 'cottage' && b.up) { const [x, y] = this.ground.flat(b.node); const q = Math.hypot(x - m.x, y - m.y) * (0.7 + hash(b.id, m.id) * 0.6); if (q < bd && q > 40) { bd = q; [bx, by] = [x + 5, y + 24]; } }
    m.to = [bx, by];
    m.until = t + 14;
  }

  // ----------------------------------------------------------------------------------------------------------- the bands

  private band(c: Muster, b: Band, fights: readonly Fight[], sieges: readonly Siege[]): void {
    const { t, clock } = c;
    const line = this.ways.line(b.path);
    const last = b.path.length - 1;
    const going = (b.stage === 'out' || b.stage === 'home') && b.i < last;
    const i = Math.min(b.i, last);
    let far = line.far[i * 8] ?? 0;
    if (going) far += ((line.far[(i + 1) * 8] ?? far) - far) * clamp((clock - b.t0) / Math.max(1, b.t1 - b.t0));
    const here = along(line, stepsAt(line, far));
    // Far out of sight they are only a number.
    if (!c.seen(here.x, here.y, 520)) { this.hosts.delete(`b${b.id}`); return; }
    const f = fights.find(q => q.a === b.id || q.b === b.id);
    const old = this.hosts.get(`b${b.id}`);
    const at: P2 = [here.x, here.d];
    const mine = b.side >= 0 ? c.dales[b.side] : undefined;
    const h = this.host(`b${b.id}`, b.men, b.id, c, at, !!f || (!!old && t - old.fought < 1.5), b.stage === 'gather' && mine ? n => this.cottage(mine, b.from, n, at) : undefined);
    const house = HUE(b.side);
    this.own(h, house, f ? (f.a === b.id ? f.fellA : f.fellB) : 0, f, at, c);
    if (f) {
      h.fought = t;
      const fd = this.field(c, f, b, here);
      this.line(c, h, house, f, fd, f.a === b.id ? -1 : 1);
      return;
    }
    if (c.dt > 0 && t - h.fought < 0.6 && b.stage === 'home' && !b.loot.length && !b.beasts) h.routed = true;
    if (b.stage !== 'home') h.routed = false;
    else if (!old && b.morale < 55 && !b.loot.length && !b.beasts) h.routed = true;
    const target = b.against >= 0 ? c.dales[b.against]?.buildings.find(q => q.id === b.target) : undefined;
    if (target?.kind === 'sheepfold') h.prey = 'sheep'; else if (target?.kind === 'vaccary') h.prey = 'cow';
    if (b.stage === 'gather') {
      // They come in by ones and twos, and stand about till all are there.
      const in_ = (clock - b.t0) / Math.max(1, b.t1 - b.t0);
      this.crowd(c, h, house, at, [0.3, 1], n => c.dt === 0 || in_ * 1.4 > n / h.men.length);
      return;
    }
    if (b.stage === 'work' && target) { this.work(c, b, h, house, target); return; }
    if (b.stage === 'sit' && target) { this.sit(c, h, b.id, house, target, sieges.find(x => x.band === b.id)); return; }
    this.column(c, b, h, house, line, far, going);
  }

  /** A column on the move, or halted on the road. */
  private column(c: Muster, b: Band, h: Host, house: number, line: Line, far: number, going: boolean): void {
    const { t } = c;
    const long = line.far[line.far.length - 1] ?? 0;
    const herd = Math.min(14, b.beasts);
    const loads = b.loot.flatMap(([g, n]) => Array<Good>(Math.min(12, n)).fill(g));
    const riders = h.men.filter(m => m.arm === 'horse' && !m.to).length;
    const foot = h.men.filter(m => !m.to).length - riders;
    const wide = foot > 12 ? 3 : 2;
    /** So far behind the head of the column, and so far to one side of the way. */
    const spot = (lag: number, side: number, id: number): Place => {
      const back = far - lag;
      const p = along(line, stepsAt(line, clamp(back, 0, long)));
      const m = Math.hypot(p.dx, p.dy) || 1;
      let [x, y] = [p.x - (p.dy / m) * side, p.d + (p.dx / m) * side];
      if (back < 0) { const a = hash(id, 31) * Math.PI * 2; const r = Math.min(46, -back * 0.55) * (0.5 + hash(id, 33) * 0.5); x += Math.cos(a) * r; y += Math.sin(a) * r * 0.7; }
      return { x, y, dx: p.dx, dy: p.dy, lift: p.over === DECK ? this.high(p.x, p.d) - p.y : 0, over: p.over, march: going };
    };
    // It strings out and closes up again as it goes; tighter when they have something to lose, and in no order at all when they run.
    const open = (h.routed ? 1.5 : 1) * (1 + 0.24 * Math.sin(t * 0.21 + b.id * 1.7));
    const start = herd ? 26 + Math.ceil(herd / 3) * 13 : 0;
    let n = -1;
    let laden = 0;
    this.place(c, h, h.men[0]?.id ?? 0, house, m => {
      n++;
      const horse = m.arm === 'horse';
      const row = horse ? Math.floor(n / 2) : Math.floor((n - riders) / wide);
      const col = horse ? (n % 2) * 2 - 1 : wide === 3 ? ((n - riders) % 3) - 1 : ((n - riders) % 2) * 2 - 1;
      let lag = (horse ? row * 27 : Math.ceil(riders / 2) * 27 + row * 17.5) * open + (hash(m.id, 3) - 0.5) * 11 + Math.sin(t * 0.6 + m.id) * 2;
      if (n === 0) lag = 0; else if (herd && n > 1) lag += start;
      const side = n === 0 ? 0 : col * (horse ? 10 : 9.5) + (hash(m.id, 4) - 0.5) * 7 + Math.sin(t * 0.37 + m.id * 2) * 2.4;
      const p = spot(lag, side * (h.routed ? 2 : 1), m.id);
      if (!horse && n > 0 && laden < loads.length) p.load = loads[laden++];
      if (h.routed) { p.act = 'flee'; p.run = true; }
      return p;
    });
    // What cannot be carried on the shoulder goes on a pony, led or driven.
    for (let k = 0; laden < loads.length && k < 4; k++) {
      const p = spot(Math.ceil(riders / 2) * 27 + 14 + k * 26 + start, k % 2 ? 6 : -6, b.id + k);
      const y = this.high(p.x, p.y) - (p.lift ?? 0);
      if (c.seen(p.x, y)) c.ponies.push({ d: p.y + 3 + (p.over === DECK ? 24 : 0), o: { x: p.x, y, dx: p.dx, dy: p.dy, walk: far, loads: [loads[laden] ?? null, loads[laden + 1] ?? null], t, id: b.id * 5 + k, season: c.season, pace: going ? 1 : 0, k: c.size, near: c.near } });
      laden += 2;
    }
    for (let k = 0; k < herd; k++) {
      const id = b.id * 37 + k;
      const p = spot(22 + (Math.floor(k / 3) * 13 + hash(id, 3) * 8) * open, ((k % 3) - 1) * 11 + (hash(id, 4) - 0.5) * 8 + Math.sin(t * 0.5 + k * 2) * 4, id);
      const y = this.high(p.x, p.y) - (p.lift ?? 0);
      if (c.seen(p.x, y)) c.beasts.push({ kind: h.prey, x: p.x, y, d: p.y + 2 + (p.over === DECK ? 24 : 0), id, t, go: { ...unit(p.dx, p.dy, Math.sin(t * 0.8 + k) * 0.2), walk: far + k * 5, pace: going ? 1 : 0 } });
    }
    // The dog works from one edge of them to the other, low and quick.
    if (herd) for (let k = 0; k < (herd > 5 ? 2 : 1); k++) {
      const q = Math.sin(t * 1.5 + k * 2.6 + b.id);
      const p = spot(24 + Math.ceil(herd / 3) * 13 * (k ? 0.45 : 1), q * 27, b.id + k);
      const y = this.high(p.x, p.y) - (p.lift ?? 0);
      const m = Math.hypot(p.dx, p.dy) || 1;
      const v = Math.cos(t * 1.5 + k * 2.6 + b.id) * 1.2;
      if (c.seen(p.x, y)) c.beasts.push({ kind: 'dog', x: p.x, y, d: p.y + 3, id: b.id * 3 + k, t, go: { ...unit(p.dx / m - (p.dy / m) * v, p.dy / m + (p.dx / m) * v), walk: far * 1.3 + q * 27, pace: 1, run: true } });
    }
  }

  /** Standing about in one place, the banner in front. */
  private crowd(c: Muster, h: Host, house: number, [x, y]: P2, [fx, fy]: P2, here: (n: number) => boolean = () => true, tight = false, /** The banner is in the ground beside them already. */ planted = false): void {
    c.dry = [x, y];
    const all = h.men.filter(m => !m.to);
    const wide = clamp(Math.ceil(Math.sqrt(all.length * 2)), 2, 9);
    const m0 = Math.hypot(fx, fy) || 1;
    const [ux, uy] = [fx / m0, fy / m0];
    const sad = this.fallen.filter(q => q.house === house && Math.hypot(q.x - x, q.y - y) < 190 && c.s.tick - q.tick < 240 && c.t - q.at > 2).slice(0, 3);
    // Loosely, and never quite square to us.
    const skew = Math.abs(ux) > 0.7 ? 0.42 : 0;
    let n = -1;
    this.place(c, h, planted ? -1 : all[0]?.id ?? 0, house, m => {
      n++;
      if (!here(n)) return { x: m.x, y: m.y, dx: 0, dy: 1, hide: true };
      const [row, col] = n ? [Math.floor((n - 1) / wide), ((n - 1) % wide) - (Math.min(wide, all.length - 1 - Math.floor((n - 1) / wide) * wide) - 1) / 2] : [-1, 0];
      const gap = m.arm === 'horse' ? 29 : tight ? 16.5 : 24;
      const j = tight ? 3 : 11;
      const [back, side] = [row * (tight ? 17 : 22) + 8 + (hash(m.id, 6) - 0.5) * j, col * gap + (hash(m.id, 7) - 0.5) * j];
      const p: Place = { x: x - ux * back - uy * side + skew * side, y: y - uy * back * 0.9 + ux * side * 0.8, dx: ux + (hash(m.id, 8) - 0.5) * 0.7, dy: uy, act: 'guard' };
      // Two go down on their knees by each of their own who has fallen.
      const by = n ? sad[Math.floor((n - 1) / 2)] : undefined;
      if (by && m.arm !== 'horse' && n <= sad.length * 2) { const k = n % 2 ? -1 : 1; return { x: by.x + k * 11, y: by.y - 2 + (n % 2) * 3, dx: -k, dy: 0.2, act: 'kneel' }; }
      if (h.cheer > c.t) p.act = 'cheer';
      return this.out(p);
    });
  }

  // ----------------------------------------------------------------------------------------------------------- a fight

  /** Where two lines meet, and which way they face. Settled when they come up, and kept till it is over. */
  private field(c: Muster, f: Fight, b: Band, here: { dx: number; dy: number }): Field {
    const key = `${f.node}/${f.a}/${f.b}/${f.sideB}`;
    let q = this.fields.get(key);
    if (!q) {
      const [x, y] = this.open(...this.ways.spot(f.node));
      const foe = this.hosts.get(f.a === b.id ? (f.b ? `b${f.b}` : `g${f.sideB}`) : `b${f.a}`);
      const own = this.hosts.get(`b${b.id}`);
      let [ux, uy] = [here.dx, here.dy];
      const mid = (h: Host): P2 => [h.men.reduce((n, m) => n + m.x, 0) / h.men.length, h.men.reduce((n, m) => n + m.y, 0) / h.men.length];
      if (foe?.men.length && own?.men.length && c.dt > 0) { const [p, r] = [mid(own), mid(foe)]; if (Math.hypot(r[0] - p[0], r[1] - p[1]) > 20) [ux, uy] = [r[0] - p[0], r[1] - p[1]]; }
      if (f.a !== b.id) { ux = -ux; uy = -uy; }
      // A line is best seen from its end, so it never quite faces us.
      if (Math.abs(ux) < 0.01) ux = hash(f.node, 3) < 0.5 ? -1 : 1;
      uy = clamp(uy / Math.abs(ux), -0.5, 0.5); ux = Math.sign(ux);
      const m = Math.hypot(ux, uy);
      if (this.fields.size > 12) for (const [k, v] of this.fields) if (v.seen < c.frame - 60) this.fields.delete(k);
      this.fields.set(key, (q = { x, y, ux: ux / m, uy: uy / m, seen: c.frame }));
    }
    q.seen = c.frame;
    return q;
  }

  /** Where a fight at a node is drawn: beside it, if there is a wall in the way. */
  fieldAt(node: number): P2 { const [x, y] = this.open(...this.ways.spot(node)); return [x, this.high(x, y)]; }
  /** The clearest ground within a few paces: nobody draws up a line across a mill. */
  private open(x: number, y: number): P2 {
    const walls = this.walls.at.filter(p => Math.hypot(p[0] - x, p[1] - y) < 380);
    let best: P2 = [x, y];
    let top = -1e9;
    for (const r of [0, 30, 60, 90, 120]) for (let i = 0; i < (r ? 12 : 1); i++) {
      const [px, py] = [x + Math.cos(i * 0.524) * r, y + Math.sin(i * 0.524) * r * 0.8];
      let q = -r;
      for (const [i2, j2] of [[0, 0], [-60, -45], [60, 45], [-60, 40], [60, -40]]) { if (this.ground.isWater(px + i2, py + j2)) q -= 170; for (const [wx, wy, ww, wh] of walls) { const m = Math.hypot((wx - px - i2) / ww, (wy - py - j2) / wh); if (m < 1.6) q -= (1.6 - m) * 70; } }
      if (q > top) { top = q; best = [px, py]; }
    }
    return best;
  }

  private line(c: Muster, h: Host, house: number, f: Fight, q: Field, way: -1 | 1): void {
    const { t, clock } = c;
    c.dry = [q.x, q.y];
    if (!this.hot.some(k => k.x === q.x && k.y === q.y)) this.hot.push({ x: q.x, y: q.y, rx: 138, ry: 104 });
    const all = h.men.filter(m => !m.to);
    const arrows = f.round < 2;
    // The last of the shooting, and then they come on at a run.
    const near = f.round > 1 ? 1 : f.round === 1 ? ease((13 - (f.next - clock)) / 13) : 0;
    const gap = 70 + (12 - 70) * near;
    const bows = all.filter(m => m.arm === 'bow').length;
    // A horse wants half as much room again as a man, to either side and behind, so a mounted band stands fewer to a rank.
    const horse = all.filter(m => m.arm === 'horse').length > all.length * 0.4;
    const front = clamp(Math.ceil((all.length - (arrows ? bows : 0)) / 2), Math.min(all.length, 3), horse ? 7 : 10);
    // Each side looks at the other, which way that is; the front of it gives and takes a step all along the line.
    const [ux, uy] = [-q.ux * way, -q.uy * way];
    const [vx, vy] = [-uy, ux];
    // The banner is carried in the second rank, behind the middle.
    const lead = all[0]?.id ?? 0;
    const rest = all.slice(1);
    const order = arrows ? [...rest.filter(m => m.arm !== 'bow'), ...rest.filter(m => m.arm === 'bow')] : rest;
    const seat = new Map(order.map((m, i) => [m.id, i]));
    this.place(c, h, lead, house, m => {
      const i = seat.get(m.id) ?? -1;
      const shooter = arrows && m.arm === 'bow';
      const spread = horse && !shooter ? 31 : m.arm === 'horse' ? 29 : 19;
      const rank = i < 0 ? 1.5 : shooter ? 1.7 : Math.floor(i / front);
      const file = i < 0 ? 0 : shooter ? i - (order.length - bows) - (bows - 1) / 2 : (i % front) - (Math.min(front, order.length - Math.floor(i / front) * front) - 1) / 2;
      const push = near > 0.9 ? Math.sin(t * 0.9 + file * 0.7) * 4.5 * (way > 0 ? 1 : -1) : 0;
      const back = gap + (m.arm === 'horse' ? 13 : 0) + rank * (horse ? 38 : m.arm === 'horse' ? 33 : 23) + (hash(m.id, 6) - 0.5) * 7;
      const s = file * spread + (hash(m.id, 7) - 0.5) * 5;
      const p: Place = { x: q.x - ux * back + (vx + Math.sign(vy) * 0.42) * s + q.ux * push, y: q.y - uy * back + vy * s * 0.86 + q.uy * push, dx: ux, dy: uy + (hash(m.id, 8) - 0.5) * 0.3, run: near > 0.05 && near < 1 };
      if (shooter) { p.act = near > 0.3 ? 'hold' : 'loose'; p.aim = 0.5; this.loosed(c, m, p, [q.x + ux * (58 + hash(m.id, Math.floor(t)) * 40), q.y + uy * 60 + (hash(Math.floor(t * 3), m.id) - 0.5) * 100], 0); }
      else p.act = near < 1 && arrows ? 'brace' : rank < 1 ? 'strike' : 'brace';
      if (m.id === lead) p.act = 'guard';
      if (t - m.hit < 0.9 && t > m.hit) p.act = 'reel';
      return this.out(p);
    });
  }
  /** Send off an arrow at the moment his string goes. */
  private loosed(c: Muster, m: Man, p: Place, to: P2, z1: number, stay = 9): void {
    if (c.dt === 0) return;
    const { n, u } = shot({ t: c.t + m.id * 0.13 } as Person, offOf(m.id));
    if (u < LOOSED || u > 0.8 || m.shot === n) return;
    if (m.shot >= 0 && this.flights.length < 170 && m.pace < 0.4) this.flights.push({ x0: m.x + p.dx * 8, y0: m.y + p.dy * 5, z0: 19 * c.size, x1: to[0], y1: to[1], z1, at: c.t, long: 0.35 + Math.hypot(to[0] - m.x, to[1] - m.y) / 230, stay });
    m.shot = n;
  }

  // ---------------------------------------------------------------------------------------------- robbing and burning

  private work(c: Muster, b: Band, h: Host, house: number, x: Building): void {
    const { t, clock } = c;
    const [bx, by] = this.ground.flat(x.node);
    c.dry = [bx, by + 10];
    const hall = x.kind === 'hall';
    this.hot.push({ x: bx, y: by + 12, rx: hall ? 175 : 118, ry: hall ? 122 : 82 });
    const w = hall ? 98 : RULES[x.kind].size > 1 ? 54 : 38;
    // How far before its middle the ground is clear of it.
    const fore = hall ? 66 : 25;
    const k = clamp((clock - b.t0) / Math.max(1, b.t1 - b.t0));
    const burn = fires(b, x);
    const goods = GOODS.filter(g => x.stock[g] > 0 && g !== 'peat' && g !== 'stone' && g !== 'timber');
    const herd = !burn && (x.kind === 'vaccary' || x.kind === 'sheepfold') ? Math.min(10, 2 + x.level * 2) : 0;
    const heap: P2 = [bx - (hall ? 46 : w + 20), by + fore + (hall ? 34 : 9)];
    const n0 = h.men.filter(m => !m.to).length;
    let n = -1;
    let down = 0;
    this.place(c, h, h.men[0]?.id ?? 0, house, m => {
      n++;
      const ring = (): Place => { const a = Math.PI * (0.05 + 0.9 * frac(n * 0.382 + 0.2)); const r = w + 26 + hash(m.id, 6) * 16; return { x: bx + Math.cos(a) * r * 1.15, y: by + 12 + Math.sin(a) * r * (hall ? 0.86 : 0.72), dx: Math.cos(a), dy: Math.sin(a) * 0.6 + 0.2, act: 'guard' }; };
      if (n === 0) return { x: bx + w * 0.5, y: by + (hall ? 96 : w * 0.72 + 14), dx: 0.4, dy: 1, act: 'guard' };
      if (burn) {
        const torches = Math.min(5, Math.max(1, Math.ceil(n0 / 3)));
        if (n > torches || k > 0.72) return ring();
        const u = (n - 0.5) / torches;
        const p: Place = { x: bx + (u - 0.5) * w * 1.7, y: by + fore + 5 + Math.sin(u * Math.PI) * 12, dx: (0.5 - u) * 0.9, dy: -1, act: 'torch', foot: true };
        if (m.arm === 'horse') down++;
        // The brand leaves his hand as his arm comes over.
        const T = 3.2 * (0.94 + offOf(m.id) * 0.12);
        const q = (c.t + m.id * 0.13) / T + offOf(m.id) * 7;
        const turn = Math.floor(q);
        if (c.dt > 0 && frac(q) > 0.46 && frac(q) < 0.6 && m.shot !== turn) { if (m.shot >= 0 && m.pace < 0.4) this.flights.push({ x0: m.x, y0: m.y - 3, z0: 20, x1: bx + (u - 0.5) * w * 0.9, y1: by - 2, z1: 26, at: t, long: 0.75, stay: 1.2, brand: true }); m.shot = turn; }
        return p;
      }
      const door: P2 = [bx + 5, by + fore];
      if (n <= Math.ceil(n0 / 5) && k < 0.32) { if (m.arm === 'horse') down++; return { x: door[0] + (n % 2 ? -11 : 11) * (1 + Math.floor((n - 1) / 2)), y: door[1] + 3, dx: n % 2 ? 1 : -1, dy: -0.7, act: 'chop', foot: true }; }
      if (goods.length && n % 2 && n < 12) {
        // Out with a load, and back for another.
        if (m.arm === 'horse') down++;
        const u = frac(c.clock / 74 + hash(m.id, 9));
        const out = u < 0.5;
        const v = ease((out ? u : 1 - u) * 2);
        const s = 3 + (hash(m.id, 10) - 0.5) * 16;
        return { x: door[0] + (heap[0] - door[0]) * v, y: door[1] + (heap[1] - door[1]) * v + s, dx: out ? heap[0] - door[0] : door[0] - heap[0], dy: out ? heap[1] - door[1] : door[1] - heap[1], load: out && k > 0.2 ? goods[n % goods.length] : null, foot: true, march: true };
      }
      return ring();
    });
    // Ponies left standing while their riders are busy.
    for (let i = 0; i < Math.min(6, down); i++) { const [x0, y0] = [bx + w + 26 + (i % 3) * 19, by + 6 + Math.floor(i / 3) * 21]; const y = this.high(x0, y0); if (c.seen(x0, y)) c.beasts.push({ kind: 'pony', x: x0, y, d: y0 + 3, id: b.id * 7 + i, roam: 0.15, t: t + i * 3 }); }
    const out = goods.length ? Math.floor(Math.max(0, k - 0.2) * 9) : 0;
    if (out > 0) { const p = c.heap(Array.from({ length: out }, (_, i) => goods[i % goods.length])); const y = this.high(...heap); if (p && c.seen(heap[0], y)) { layShade(c.h, p, heap[0], y); c.add(heap[1] + 4, () => lay(c.g, p, heap[0], y)); } }
    // What they have driven off already waits on the grass while they are at another door.
    for (let i = 0; i < Math.min(12, b.beasts); i++) {
      const id = b.id * 37 + 20 + i;
      const [ex, ey] = [heap[0] - 44 - (i % 4) * 18 + hash(id, 6) * 8, heap[1] + 20 + Math.floor(i / 4) * 15 + hash(id, 7) * 5];
      const y = this.high(ex, ey);
      if (c.seen(ex, y)) c.beasts.push({ kind: h.prey, x: ex, y, d: ey + 2, id, t, roam: 0.3 });
    }
    for (let i = 0; i < herd; i++) {
      // Turned out of the yard one after another, and held together on the grass.
      const u = clamp((k - 0.12 - i * 0.055) / 0.3);
      const id = b.id * 37 + i;
      const [x0, y0] = [bx - 18 + hash(id, 3) * 36, by + 20 + hash(id, 5) * 10];
      const [x1, y1] = [heap[0] - 26 + (i % 4) * 17 + hash(id, 6) * 8, heap[1] + 16 + Math.floor(i / 4) * 15 + hash(id, 7) * 5];
      const [ex, ey] = [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
      const y = this.high(ex, ey);
      const go = u > 0 && u < 1;
      if (c.seen(ex, y)) c.beasts.push({ kind: h.prey, x: ex, y, d: ey + 2, id, t, roam: 0.3, ...(go ? { go: { ...unit(x1 - x0, y1 - y0), walk: Math.hypot(x1 - x0, y1 - y0) * u, pace: 1 } } : {}) });
    }
  }

  // --------------------------------------------------------------------------------------------------- before a tower

  /** Where a besieger puts his tents and his fires: on dry ground clear of walls, out of bowshot. */
  private camp(c: Muster, x: Building, n: number): Camp {
    const key = `${x.id}/${x.node}/${Math.ceil(n / 5)}`;
    let q = this.camps.get(x.node);
    if (q?.key === key) return q;
    const [bx, by] = this.ground.flat(x.node);
    /** Clear of every yard by so much. */
    const open = (px: number, py: number, r: number) => this.walls.at.every(([wx, wy, w, h]) => Math.abs(wx - px) > w + r || Math.abs(wy - py) > h + r * 0.7);
    const roads: P2[] = c.dales.flatMap(d => d.flags.map(f => this.ways.spot(f.node))).filter(p => Math.hypot(p[0] - bx, p[1] - by) < 340);
    const corn: P2[] = c.dales.flatMap(d => d.buildings.flatMap(b => b.fields.map(k => this.ground.flat(k)))).filter(p => Math.hypot(p[0] - bx, p[1] - by) < 340);
    const free = (px: number, py: number, r: number) => corn.every(p => Math.abs(p[0] - px) > 34 + r || Math.abs(p[1] - py) > 30 + r * 0.7) && this.ground.read(this.ground.moss, px, py) < 0.45 && !this.ground.isWater(px, py) && !this.ground.isWater(px + r, py) && !this.ground.isWater(px - r, py) && !this.ground.isWater(px, py + r * 0.6) && open(px, py, r) && roads.every(p => Math.hypot(p[0] - px, p[1] - py) > r * 0.9);
    q = { tents: [], fires: [], ring: [], gear: null, key };
    const want = clamp(Math.ceil(n / 5) + 1, 2, 6);
    for (let i = 0; i < 110 && q.tents.length < want; i++) {
      const a = 0.35 + i * 2.399;
      // Near by for choice, and further off where the village leaves no room.
      const r = 172 + (i % 5) * 17 + Math.floor(i / 22) * 34;
      const [px, py] = [bx + Math.cos(a) * r, by + Math.sin(a) * r * 0.72 + 8];
      if (!free(px, py, 26) || q.tents.some(p => Math.hypot(p.x - px, (p.y - py) * 1.3) < 52)) continue;
      q.tents.push({ x: px, y: py, v: i, lord: !q.tents.length });
    }
    for (const p of q.tents) { const [px, py] = [p.x + (p.x < bx ? 34 : -34), p.y + 15]; if (q.fires.length < 3 && free(px, py, 9) && q.fires.every(o => Math.hypot(o[0] - px, o[1] - py) > 60)) q.fires.push([px, py]); }
    // The ring: at each bearing the nearest dry place out of bowshot that is nobody's yard.
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      for (const r of [146, 164, 128, 184]) {
        const [px, py] = [bx + Math.cos(a) * r, by + Math.sin(a) * r * 0.71 + 6];
        if (!this.ground.isWater(px, py) && this.ground.read(this.ground.moss, px, py) < 0.6 && corn.every(p => Math.abs(p[0] - px) > 34 || Math.abs(p[1] - py) > 30) && open(px, py, 5)) { q.ring.push([px, py]); break; }
      }
    }
    for (let i = 0; i < 48 && !q.gear; i++) { const a = 1.57 + (i % 2 ? 1 : -1) * Math.ceil((i % 16) / 2) * 0.37; const r = 128 + Math.floor(i / 16) * 32; const p: P2 = [bx + Math.cos(a) * r, by + Math.sin(a) * r * 0.76]; if (free(p[0], p[1], 27) && q.tents.every(o => Math.hypot(o.x - p[0], (o.y - p[1]) * 1.3) > 62)) q.gear = p; }
    this.camps.set(x.node, q);
    return q;
  }

  private sit(c: Muster, h: Host, id: number, house: number, x: Building, siege: Siege | undefined): void {
    const { t, g } = c;
    const [bx, by] = this.ground.flat(x.node);
    c.dry = [bx, by + 10];
    const n0 = h.men.filter(m => !m.to).length;
    const camp = this.camp(c, x, n0);
    const since = siege ? c.clock - siege.since : 999;
    for (const q of camp.tents) {
      const y = this.high(q.x, q.y);
      if (!c.seen(q.x, y, 50)) continue;
      const p = this.sprites.get(`tent/${house}/${q.v % 4}/${q.lord}/${c.season}`, TENT_ROOM, q.v + 3, c.season, { t: 'tent', v: q.v, house, lord: q.lord });
      if (p) { layShade(c.h, p, q.x, y); c.add(q.y + 3, () => lay(g, p, q.x, y)); }
      if (q.lord) c.add(q.y + 3.4, () => { g.save(); drawPole(g, q.x + 17, y + 5, 34); banner(g, { t: 'banner', x: q.x + 17.5, y: y - 29, s: 0.55 }, { on: true, t, season: c.season, wind: wind(t, q.x, y), house }); g.restore(); });
    }
    camp.fires.forEach(([fx, fy], i) => {
      const y = this.high(fx, fy);
      if (!c.seen(fx, y)) return;
      c.add(fy + 1, () => {
        g.fillStyle = 'rgba(24,18,14,.6)'; g.beginPath(); g.ellipse(fx, y + 1, 7, 3.6, 0, 0, 7); g.fill();
        for (let k = 0; k < 7; k++) { const a = k * 0.9; g.fillStyle = k % 2 ? '#8a857a' : '#6d685f'; g.beginPath(); g.ellipse(fx + Math.cos(a) * 6.2, y + 1 + Math.sin(a) * 3.1, 1.5, 1.1, 0, 0, 7); g.fill(); }
        g.strokeStyle = '#4e3b28'; g.lineWidth = 1.5; for (const [a, b] of [[-4, 1], [4, 0.6]]) { g.beginPath(); g.moveTo(fx - a, y + b); g.lineTo(fx + a, y - 1.6); g.stroke(); }
        drawLivePart(g, { t: 'fire', x: fx, y: y - 0.6, s: 0.8, always: true }, { on: true, t: t + i * 5, season: c.season, wind: 0.4 });
        // A pot on three sticks over the first of them.
        if (!i) { g.strokeStyle = '#6b543b'; g.lineWidth = 0.8; for (const k of [-6, 1, 6]) { g.beginPath(); g.moveTo(fx + k, y + (k === 1 ? 3 : 0)); g.lineTo(fx, y - 13); g.stroke(); } g.fillStyle = '#1d1a18'; g.beginPath(); g.ellipse(fx, y - 5.4, 2.5, 2.1, 0, 0, 7); g.fill(); }
      });
      c.smokes.push({ x: fx, y: y - 6, k: 0.75, id: id + i });
    });
    // Where the village leaves no room for ladders and a ram, there are none.
    const [gx, gy] = camp.gear ?? [bx, by];
    const yg = this.high(gx, gy);
    const kit = this.sprites.get(`gear/${id % 2}/${c.season}`, [46, 22, 24], 5, c.season, { t: 'gear', v: id });
    if (kit && camp.gear && c.seen(gx, yg, 50)) { layShade(c.h, kit, gx, yg); c.add(gy, () => lay(g, kit, gx, yg)); }

    // After the first days there is a ram, brought up to the gate for a while and then drawn off to rest its crew.
    const gate: P2 = x.kind === 'hall' ? [bx + 6, by + 62] : [bx + 9, by + 40];
    const ram = camp.gear !== null && n0 >= 7 && since > 150;
    const at = ram && frac(since / 420) < 0.55;
    const [rx, ry] = at ? [gate[0] - 6, gate[1] + 23] : [gx + 30, gy + 4];
    if (ram) {
      const y = this.high(rx, ry);
      const push = at && c.dt >= 0 ? ramAt(t) : -0.3;
      if (c.seen(rx, y)) { c.h.beginPath(); c.h.moveTo(rx - 18, y + 14); c.h.lineTo(rx + 2, y - 16); c.h.lineTo(rx + 25, y - 6); c.h.lineTo(rx + 12, y + 20); c.h.fill(); for (const front of [false, true]) c.add(ry + (front ? 12 : -14), () => { g.save(); g.translate(rx, y); drawRam(g, push, front); g.restore(); }); }
    }
    let n = -1;
    let ringed = 0;
    const watchers = Math.max(3, Math.round(n0 * 0.5));
    this.place(c, h, h.men[0]?.id ?? 0, house, m => {
      n++;
      const lord = camp.tents.find(q => q.lord);
      if (n === 0) return { x: (lord?.x ?? bx) + (lord && lord.x < bx ? 25 : -25), y: (lord?.y ?? by + 130) + 14, dx: bx - (lord?.x ?? bx), dy: by - (lord?.y ?? by), act: 'guard', foot: true };
      if (ram && at && n <= 4) { const k = n % 2 ? -1 : 1; const u = 9 + Math.floor((n - 1) / 2) * 9; return { x: rx - u * 0.34 + k * 9.5, y: ry + u * 0.86 + k * 2 + 2, dx: 0.34, dy: -0.86, act: 'ram', foot: true }; }
      if (camp.gear && m.arm === 'bow' && n % 3 === 0) { // From behind the hurdles, at whatever shows on the parapet.
        const p: Place = { x: gx + (n % 2 ? -26 : 26) + (hash(m.id, 6) - 0.5) * 12, y: gy + 5 + hash(m.id, 7) * 6, dx: bx - gx, dy: by - gy, act: 'loose', aim: 0.62 };
        this.loosed(c, m, p, [bx - 14 + hash(m.id, Math.floor(t)) * 26, by + 2], 34 + x.level * 9, 5);
        return p;
      }
      if (camp.fires.length && n % 3 === 1) { const f = camp.fires[n % camp.fires.length]; const a = 0.3 + n * 1.05; return { x: f[0] + Math.cos(a) * 15, y: f[1] + Math.sin(a) * 9, dx: -Math.cos(a), dy: -Math.sin(a) * 0.7, act: 'warm', foot: true }; }
      // Spread evenly round as much of it as can be stood on; a second man beside the first where there is less.
      const k = ringed++;
      const q = camp.ring[Math.floor((k * camp.ring.length) / Math.max(1, watchers)) % Math.max(1, camp.ring.length)] ?? [bx + 120 + k * 12, by + 60];
      return { x: q[0] + (hash(m.id, 6) - 0.5) * 12, y: q[1] + (hash(m.id, 7) - 0.5) * 9, dx: bx - q[0], dy: by - q[1], act: 'guard', foot: m.arm === 'horse' };
    });
    const mounts = Math.min(6, h.men.filter(m => m.arm === 'horse' && !m.to).length);
    const lord = camp.tents[1] ?? camp.tents[0];
    if (lord) for (let i = 0; i < mounts; i++) { const [px, py] = [lord.x - 30 + (i % 3) * 20, lord.y - 24 - Math.floor(i / 3) * 14]; const y = this.high(px, py); if (c.seen(px, y)) c.beasts.push({ kind: 'pony', x: px, y, d: py, id: id * 7 + i, roam: 0.25, t }); }
    // Those within shoot back.
    if (c.dt > 0) { const q = Math.floor(t / 1.7); const p = h.men[Math.floor(hash(q, 5) * h.men.length)]; if (q !== h.volley && p && hash(q, id) < 0.6 && c.seen(p.px, p.py)) this.flights.push({ x0: bx - 8, y0: by + 4, z0: 44 + x.level * 9, x1: p.x + (hash(q, 7) - 0.5) * 46, y1: p.y + (hash(q, 8) - 0.5) * 30 - 6, z1: 0, at: t, long: 0.8, stay: 7 }); h.volley = q; }
  }

  // -------------------------------------------------------------------------------------------------------- the levy

  /** One of the cottages these men were called from, by turns. */
  private cottage(d: GameState, from: readonly [number, number][], n: number, or: P2): P2 {
    const [id] = from[n % Math.max(1, from.length)] ?? [-1];
    const b = d.buildings.find(q => q.id === id);
    if (!b) return [or[0] + (hash(n, 3) - 0.5) * 160, or[1] + 60];
    const [x, y] = this.ground.flat(b.node);
    return [x + 5, y + 25];
  }
  /** Where a dale's people go when they are shut up: the gate of the best of its towers. */
  gate(d: GameState): P2 | null {
    const b = d.buildings.filter(isTower).sort((p, q) => q.level - p.level || Number(q.kind === 'pele') - Number(p.kind === 'pele'))[0];
    if (!b) return null;
    const [x, y] = this.ground.flat(b.node);
    return b.kind === 'hall' ? [x + 6, y + 60] : [x + 9, y + 37];
  }

  private home(c: Muster, d: GameState, house: number, fights: readonly Fight[]): void {
    const { t, clock } = c;
    const gd = d.guard!;
    const was = this.shut.get(house);
    this.shut.set(house, gd.shut);
    if (was === false && gd.shut && c.dt > 0) this.refuge(c, d);
    const hall = d.buildings[0];
    if (!hall) return;
    const [hx, hy] = this.ground.flat(hall.node);
    const at: P2 = gd.post >= 0 && gd.post !== hall.node ? this.ways.spot(gd.post) : [hx + 6, hy + 92];
    const camp = this.stand(house, at);
    // The place you chose is marked whether or not anybody has got there.
    const planted = house === 0 && gd.post >= 0 && gd.post !== hall.node;
    if (planted) this.plant(c, at[0], at[1], 0);
    const f = fights.find(q => !q.b && q.sideB === house);
    if (!gd.men.bill && !gd.men.bow && !gd.men.horse) return;
    if (!c.seen(at[0], this.high(...at), 520)) { this.hosts.delete(`g${house}`); return; }
    const old = this.hosts.get(`g${house}`);
    const h = this.host(`g${house}`, gd.men, 9000 + house, c, at, !!f || (!!old && t - old.fought < 1.5), old || clock < gd.ready + 20 ? n => this.cottage(d, gd.from, n, at) : undefined);
    this.own(h, house, f?.fellB ?? 0, f, at, c);
    if (f) {
      h.fought = t;
      const a = c.s.war!.bands.find(q => q.id === f.a);
      if (a) { const l = this.ways.line(a.path); const p = along(l, a.i); const q = this.field(c, f, a, p); this.line(c, h, house, f, q, 1); return; }
    }
    if (c.dt > 0 && old && t - h.fought < 0.3 && h.cheer < t) h.cheer = t + 5.5;
    if (gd.shut) {
      const gate = this.gate(d);
      this.place(c, h, h.men[0]?.id ?? 0, house, m => (gate && c.dt > 0 && !m.hid && Math.hypot(m.x - gate[0], m.y - gate[1]) > 8 ? { x: gate[0], y: gate[1], dx: 0, dy: -1, run: true } : { x: m.x, y: m.y, dx: 0, dy: 1, hide: true }));
      return;
    }
    // They face whoever is coming.
    const foe = c.s.war!.bands.filter(b => b.against === house && b.seen > 0 && b.stage !== 'home').map(b => this.ground.flat(b.path[Math.min(b.i, b.path.length - 1)])).sort((p, q) => Math.hypot(p[0] - at[0], p[1] - at[1]) - Math.hypot(q[0] - at[0], q[1] - at[1]))[0];
    const face: P2 = foe ? [foe[0] - at[0], (foe[1] - at[1]) * 0.8] : [0.25, 1];
    const in_ = 1 - (gd.ready - clock) / MUSTER;
    this.crowd(c, h, house, camp, face, n => c.dt === 0 || in_ >= 1 || in_ * 1.3 > n / h.men.length, !!foe, planted);
  }
  /** The open ground by a post, where so many can stand: worked out once for each place. */
  private stand(house: number, at: P2): P2 {
    const key = `${at[0]}/${at[1]}/${this.walls.of}`;
    const old = this.stands.get(house);
    if (old?.key === key) return old.at;
    const q = this.open(...at);
    this.stands.set(house, { key, at: q });
    return q;
  }
  /** A banner driven in where men are to stand. */
  plant(c: Pick<Muster, 'add' | 'g' | 't' | 'season' | 'seen' | 'h'>, x: number, y: number, house: number): void {
    const py = this.high(x, y);
    const { g, t } = c;
    if (!c.seen(x, py)) return;
    c.h.lineWidth = 1.6; c.h.beginPath(); c.h.moveTo(x, py); c.h.lineTo(x + 34, py + 11); c.h.strokeStyle = '#05090f'; c.h.stroke();
    c.add(y - 2, () => { g.save(); drawPole(g, x, py, 37); banner(g, { t: 'banner', x: x + 0.6, y: py - 36, s: 0.66 }, { on: true, t, season: c.season, wind: wind(t, x, py), house }); g.restore(); });
  }

  /** As many as there is room for make for the tower by the paths, the nearest first, driving what they can before them. The rest make off for the woods. */
  private refuge(c: Muster, d: GameState): void {
    const to = this.gate(d);
    const tower = d.buildings.filter(isTower).sort((p, q) => q.level - p.level || Number(q.kind === 'pele') - Number(p.kind === 'pele'))[0];
    if (!to || !tower) return;
    const net = network(d);
    let room = roomIn(tower) - count(d.guard!.men);
    const far = (b: Building) => { const [x, y] = this.ground.flat(b.node); return Math.hypot(x - to[0], y - to[1]); };
    for (const b of d.buildings.filter(q => q.up && q !== tower).sort((p, q) => far(p) - far(q))) {
      if (this.runners.length > 70 || far(b) > 900) break;
      const lives = b.kind === 'cottage' && b.adults > 0;
      const herd = b.kind === 'vaccary' || b.kind === 'sheepfold';
      if (lives && room < b.adults) {
        // No room: away from the tower and whoever is coming to it, to the first dry ground clear of everybody's yard.
        const [x0, y0] = this.ground.flat(b.node);
        const a0 = Math.atan2(y0 - to[1], x0 - to[0]);
        for (const k of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
          const p: P2 = [x0 + Math.cos(a0 + k) * 170, y0 + Math.sin(a0 + k) * 125];
          const wet = [0.4, 0.7, 1].some(u => this.ground.isWater(x0 + (p[0] - x0) * u, y0 + (p[1] - y0) * u));
          if (wet || this.walls.at.some(([wx, wy, w, h]) => Math.hypot((p[0] - wx) / w, (p[1] - wy) / h) < 1.1)) continue;
          for (const [n, as] of [[0, 'wife'], [1, 'man']] as const) this.runners.push({ x: x0 + 5 + n * 9, y: y0 + 25 + n * 3, to: [p[0] + n * 9, p[1] + n * 5], way: [], at: 0, lift: 0, id: b.id * 9 + n, as, a: a0 + k, walk: 0, pace: 0, v: 0, stretch: 1, rush: 0, wait: c.t + n * 0.4 + hash(b.id, 4) * 1.6 });
          break;
        }
        continue;
      }
      if (lives) room -= b.adults; else if (!herd) continue;
      const path = walkByRoad(net, b.flag, tower.flag);
      if (!path || path.length > 60) continue;
      const l = this.ways.line(path);
      const way: [number, number, number][] = [];
      for (let i = 0; i < l.x.length; i += 4) way.push([l.x[i], l.d[i], l.over[i] === DECK ? this.high(l.x[i], l.d[i]) - l.y[i] : 0]);
      const [x, y] = this.ground.flat(b.node);
      const one = (n: number, as?: Person['as'], beast?: Beast) => this.runners.push({ x: x + 5 + (hash(b.id, n) - 0.5) * 24, y: y + 25 + n * 3, to: [to[0] + (hash(b.id, n + 9) - 0.5) * 8, to[1]], way, at: 0, lift: 0, id: b.id * 9 + n, as, beast, a: 0, walk: 0, pace: 0, v: 0, stretch: 1, rush: 0, wait: c.t + n * 0.35 + hash(b.id, 4) * 1.2 });
      if (lives) { one(0, 'wife'); one(1, 'man'); if (hash(b.id, 6) < 0.5) one(2, 'child'); } else { for (let i = 0; i < 3 + b.level; i++) one(i, undefined, b.kind === 'vaccary' ? 'cow' : 'sheep'); one(7, 'man'); }
    }
  }

  // ----------------------------------------------------------------------------------------- moving and drawing them

  /** A side's dead lie in its own colours; and what fell before anybody was looking lies about the place already. */
  private own(h: Host, house: number, fell: number, f: Fight | undefined, at: P2, c: Muster): void {
    h.house = house;
    for (const q of this.fallen) if (Math.floor(q.id / 61) === h.who) q.house = house;
    if (!f || h.fought > -50 || !fell) return;
    for (let i = this.fallen.filter(q => Math.floor(q.id / 61) === h.who).length; i < fell; i++) { const id = h.who * 61 + 40 + (i % 20); this.fallen.push({ x: at[0] + (hash(id, 3) - 0.5) * 110, y: at[1] + (hash(id, 4) - 0.5) * 90, id, arm: i % 3 ? 'bill' : 'bow', house, at: c.t - 9, tick: c.s.tick, dx: i % 2 ? 1 : -1 }); }
  }

  /** Bring each man on toward where he should be, and hand him over to be drawn. */
  private place(c: Muster, h: Host, lead: number, house: number, where: (m: Man) => Place | null): void {
    const { t, dt, passed, size } = c;
    for (let i = 0; i < h.men.length; i++) {
      const m = h.men[i];
      const p: Place = m.to ? { x: m.to[0], y: m.to[1], dx: 0, dy: 1, run: h.routed } : where(m) ?? { x: m.x, y: m.y, dx: 0, dy: 1 };
      if (p.hide) { m.hid = true; continue; }
      // Nobody takes his stand in the river: he comes in toward the rest until he has grass under him.
      if (!p.march && !m.to) for (let k = 0; k < 4 && this.ground.isWater(p.x, p.y); k++) { p.x += (c.dry[0] - p.x) * 0.3; p.y += (c.dry[1] - p.y) * 0.3; }
      let far = Math.hypot(p.x - m.x, p.y - m.y);
      // Turned out of his own door, he starts from there; anybody else who has not been seen before is simply where he is.
      if (dt === 0 || far > 700 || m.snap) { m.x = p.x; m.y = p.y; far = 0; m.pace = p.march ? 1 : 0; m.a = Math.atan2(p.dy, p.dx); m.lift = p.lift ?? 0; m.v = 0; }
      m.hid = m.snap = false;
      const go = Math.min(far, passed * 8 + dt * clamp(far * 1.3, p.run ? 62 : 30, 170));
      const horse = m.arm === 'horse' && !p.foot;
      if (far > 0.01) {
        const [dx, dy] = [p.x - m.x, p.y - m.y];
        m.x += (dx / far) * go; m.y += (dy / far) * go;
        if (!p.march) [m.x, m.y] = this.round(m.x, m.y, p.x, p.y);
        const moving = go > 0.12;
        if (moving && far > 1.5) turn(m, Math.atan2(dy, dx), dt * 8);
      }
      const arrived = far - go < 1.2;
      if (dt > 0) {
        this.tread(m, go, (horse ? RIDE : STRIDE) * size, dt);
        const pace = go > 0.05 && (!arrived || p.march) ? 1 : 0;
        m.pace += Math.sign(pace - m.pace) * Math.min(Math.abs(pace - m.pace), dt * 5);
        if (arrived) turn(m, Math.atan2(p.dy, p.dx), dt * 6);
      }
      m.lift += ((p.lift ?? 0) - m.lift) * (dt === 0 ? 1 : Math.min(1, dt * 14));
      const y = this.high(m.x, m.y) - m.lift;
      m.px = m.x; m.py = y;
      if (m.to && (arrived || t > (m.until ?? 0) || dt === 0)) { h.men.splice(i--, 1); continue; }
      if (!c.seen(m.x, y, 46)) continue;
      if (p.over === WET && m.pace > 0.5 && dt > 0) c.splash.push({ x: m.x, y, id: m.id });
      const d = m.y + 3 + (p.over === DECK ? 24 : 0);
      const still = m.pace < 0.35;
      const act = p.act === 'flee' ? p.act : still ? p.act ?? (p.load ? null : 'guard') : p.act === 'brace' && p.run && horse ? 'strike' : null;
      const first = m.id === lead && !p.load;
      const o: Person = {
        x: m.x, y, dx: Math.cos(m.a), dy: Math.sin(m.a), walk: m.walk, pace: m.pace, stretch: m.stretch, rush: m.rush, t: t + m.id * 0.13, id: m.id, role: 'worker', season: c.season, k: size, near: c.near,
        act, load: p.load ?? null, aim: p.aim, since: t - m.hit, props: false, arms: { arm: m.arm, house, lead: first && act !== 'flee', foot: p.foot },
      };
      c.folk.push({ o, d });
      if (first && act !== 'flee') {
        // The cloth flies from the head of his pole, wherever he has it.
        const up = (horse ? POLE + 3.4 : POLE - 0.6) * size;
        const x = m.x + Math.cos(m.a) * 3.7 * size;
        c.add(d + 0.4, () => { c.g.save(); banner(c.g, { t: 'banner', x, y: y - up + Math.sin(m.a) * 2.2, s: 0.56 * size }, { on: true, t: t + m.id, season: c.season, wind: Math.max(0.35, wind(t, m.x, y)) + m.pace * 0.2, house }); c.g.restore(); });
      }
    }
  }

  /** Arrows in the air, and those that have come down. */
  private shoot(c: Muster): void {
    const { t } = c;
    if (c.dt === 0) { this.flights = []; }
    for (const l of c.practice) {
      for (let i = 0; i < Math.min(l.n, lanesOf(l.level)); i++) {
        const { from, to } = LANES[i];
        const id = l.id * 5 + i;
        const [x, y] = [l.x + from[0], l.y + from[1]];
        const py = this.high(x, y);
        if (!c.seen(x, py)) continue;
        const own = t + id * 0.7;
        const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
        const o: Person = { x, y: py, dx, dy, walk: 0, pace: 0, t: own, id, role: 'settler', season: c.season, k: 1.1, near: c.near, act: 'loose', aim: 0.16, as: i === 1 && l.id % 3 === 0 ? 'elder' : 'man', arms: { arm: 'bow', house: 0, plain: true } };
        c.folk.push({ o, d: y + 4 });
        // The last arrow he shot, on its way or in the straw.
        const { u, n } = shot(o, offOf(id));
        const age = u >= LOOSED ? u - LOOSED : u + 1 - LOOSED;
        const k = u >= LOOSED ? n : n - 1;
        const at: P2 = [l.x + to[0] + (hash(k, id) - 0.5) * 9, l.y + to[1]];
        const z1 = to[2] + (hash(k, id + 3) - 0.5) * 8;
        this.arrow(c, { x0: x + dx * 0.1, y0: y + dy * 0.1, z0: 18, x1: at[0], y1: at[1], z1, at: t - age * 3.5, long: 0.36, stay: 99 }, 0.12);
      }
    }
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      if (t - f.at > f.long + f.stay) { this.flights.splice(i, 1); continue; }
      if (c.seen(f.x1, this.high(f.x1, f.y1), 240)) this.arrow(c, f, 0.3);
    }
  }
  private arrow(c: Muster, f: Flight, lob: number): void {
    const { g, t } = c;
    const e = clamp((t - f.at) / f.long);
    const far = Math.hypot(f.x1 - f.x0, f.y1 - f.y0);
    const at = (u: number): [number, number, number] => { const x = f.x0 + (f.x1 - f.x0) * u; const y = f.y0 + (f.y1 - f.y0) * u; const z = f.z0 + (f.z1 - f.z0) * u + far * lob * 4 * u * (1 - u); return [x, this.high(x, y) - z * K, y]; };
    const [x, y, d] = at(e);
    const [px, py] = at(Math.max(0, e - 0.06));
    const down = e >= 1;
    const gone = down ? clamp((f.at + f.long + f.stay - t) * 1.5) : 1;
    if (!down) { c.h.beginPath(); c.h.ellipse(x + 3, this.high(x, d) + 1, 3.4, 0.9, 0.2, 0, 7); c.h.fill(); }
    if (f.brand) {
      if (down && t - f.at - f.long > 0.5) return;
      c.add(d + 14, () => { const s = t * 14; g.save(); g.lineCap = 'round'; g.strokeStyle = '#4e3823'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x - Math.cos(s) * 3, y - Math.sin(s) * 3); g.lineTo(x + Math.cos(s) * 3, y + Math.sin(s) * 3); g.stroke(); for (const [r, q] of [[2.6, 'rgba(226,96,26,.8)'], [1.4, '#ffd98a']] as const) { g.fillStyle = q; g.beginPath(); g.ellipse(x + Math.cos(s) * 3, y + Math.sin(s) * 3 - 1, r, r * 1.2, 0, 0, 7); g.fill(); } g.fillStyle = 'rgba(255,150,50,.35)'; g.beginPath(); g.ellipse((x + px) / 2, (y + py) / 2, 2.2, 2.2, 0, 0, 7); g.fill(); g.restore(); });
      return;
    }
    c.add(down && f.z1 > 0 ? d + 9 : d + 5, () => {
      g.globalAlpha = gone;
      // It stands in what it has hit, at the slant it came in by, and shivers for a moment.
      const shake = down ? Math.sin((t - f.at - f.long) * 60) * 1.6 * Math.exp(-(t - f.at - f.long) * 9) : 0;
      shaftOf(g, [x, y + (down && f.z1 <= 0 ? 1 : 0)], x - px + shake * 0.2, y - py + (down ? shake : 0), 0.95);
      g.globalAlpha = 1;
    });
  }

  /** Those who fell. They lie where they lay for a while; then their friends have carried them off. */
  private dead(c: Muster): void {
    const { t, s } = c;
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const q = this.fallen[i];
      const left = LIES - (s.tick - q.tick);
      if (left <= 0 || this.fallen.length > 90) { this.fallen.splice(i, 1); continue; }
      const y = this.high(q.x, q.y);
      if (!c.seen(q.x, y)) continue;
      const since = c.dt === 0 ? 9 : t - q.at;
      c.folk.push({ d: q.y + (since > 1 ? -4 : 2), o: { x: q.x, y, dx: q.dx, dy: 0.2, walk: 0, pace: 0, t: 0, id: q.id, role: 'worker', season: c.season, k: c.size, near: c.near, act: since > 1.05 ? 'lie' : 'fall', since, arms: { arm: q.arm, house: q.house, foot: true }, fade: left < 30 ? left / 30 : undefined } });
      // His pony stands where it stopped.
      if (q.arm === 'horse' && since > 1) c.beasts.push({ kind: 'pony', x: q.x + q.dx * 26, y: this.high(q.x + q.dx * 26, q.y + 9), d: q.y + 9, id: q.id, roam: 1.4, t });
    }
  }

  private run(c: Muster): void {
    const { t, dt, passed } = c;
    if (dt === 0) { this.runners = []; return; }
    for (let i = this.runners.length - 1; i >= 0; i--) {
      const r = this.runners[i];
      if (t < r.wait) continue;
      // From one turn of the path to the next, each keeping his own side of it, and then in at the gate.
      const v = r.beast ? 44 : r.as === 'child' ? 52 : 60;
      let go = dt * v + Math.max(0, passed - dt * 10) * 5;
      let [dx, dy, far] = [0, 0, 0];
      const step = go;
      for (;;) {
        const w = r.way[r.at];
        const [tx, ty] = w ? [w[0] + (hash(r.id, 12) - 0.5) * 11, w[1] + (hash(r.id, 13) - 0.5) * 9] : r.to;
        [dx, dy] = [tx - r.x, ty - r.y];
        far = Math.hypot(dx, dy);
        if (!w || far > go) break;
        go -= far; r.x = tx; r.y = ty; r.at++;
      }
      r.lift += ((r.way[r.at]?.[2] ?? 0) - r.lift) * Math.min(1, dt * 9);
      if (!r.way[r.at] && far < 4) { this.runners.splice(i, 1); continue; }
      go = Math.min(go, far);
      if (far > 0.01) { r.x += (dx / far) * go; r.y += (dy / far) * go; }
      turn(r, Math.atan2(dy, dx) + Math.sin(t * 1.1 + r.id) * 0.16, dt * 9);
      this.tread(r, step, STRIDE * c.size, dt);
      r.pace = 1;
      const y = this.high(r.x, r.y) - r.lift;
      if (!c.seen(r.x, y)) continue;
      const fade = r.way[r.at] ? 1 : clamp(far / 22);
      const d = r.y + (r.lift > 2 ? 26 : 2);
      if (r.beast) c.beasts.push({ kind: r.beast, x: r.x, y, d, id: r.id, t, fade, go: { ...unit(dx, dy, Math.sin(t + r.id) * 0.2), walk: r.walk * 1.4, pace: 1, run: true } });
      else c.folk.push({ d: d + 1, o: { x: r.x, y, dx: Math.cos(r.a), dy: Math.sin(r.a), walk: r.walk, pace: 1, stretch: r.stretch, rush: r.rush, t: t + r.id, id: r.id, role: 'settler', as: r.as, season: c.season, k: c.size, near: c.near, fade: fade < 1 ? fade : undefined } });
    }
  }
}
/** Whether this door is one they fire: the first two, of a band that came to burn, and never stone (warfare.ts, work). */
export const fires = (b: Pick<Band, 'aim' | 'been'>, at: Building | undefined): boolean => b.aim === 'burn' && (b.been?.length ?? 0) < 2 && !!at && !NEVER_BURNT.includes(at.kind);
const ORDER: Record<Arm, number> = { horse: 0, bill: 1, bow: 2 };
/** Ticks the dead lie on the field, and a building goes on burning once it is down. */
const LIES = 420;
const BURNS = 260;
export const SMOULDERS = 700;
/** One pace that way. */
const unit = (dx: number, dy: number, off = 0): { dx: number; dy: number } => { const m = Math.hypot(dx, dy) || 1; const a = Math.atan2(dy / m, dx / m) + off; return { dx: Math.cos(a), dy: Math.sin(a) }; };
function turn(m: { a: number }, to: number, k: number): void { let q = to - m.a; q -= Math.round(q / (Math.PI * 2)) * Math.PI * 2; m.a += q * Math.min(1, k); }
