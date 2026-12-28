/**
 * The men of each company, one figure a man. The rules know a company as a place, a front and a number of men; here each
 * man has his own place in the ranks, walks to it on his own feet, steps up when the man before him goes down, wheels
 * with the rest, and when they break runs his own way. Nothing here is kept by a save, and the rules never read it: with
 * motion off everybody is simply where he should be.
 *
 * Measures are pixels of the flat (land.ts) and seconds of the battle, which stand still while time is stopped.
 */
import { FILE, LOOSE, RANK, RELEASE } from '../../sim/battle';
import type { Company, CompanyState, Field } from '../../sim/types';
import type { Armed } from '../arms';
import { hash } from '../people';
import { kitKey, kitOf } from './dress';
import { FACES, ROUND, frameAt, riding, type Act } from './figures';
import { PX, type Land } from './land';

/** Men to one gun. */
export const CREW = 5;

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const ease = (t: number) => { const k = clamp(t); return k * k * (3 - 2 * k); };
const frac = (v: number) => v - Math.floor(v);
const TURN = Math.PI / 8;

export interface Man {
  id: number;
  x: number; y: number;
  /** The way he faces, in radians, and how fast he is going. */
  a: number; v: number;
  /** How far through a round of his legs he is. */
  leg: number;
  /** Seconds of the battle at which he was last hit and not hurt. */
  hit: number;
  /** The last shot of his that has been let go. */
  shot: number;
  act: Act; frame: number; face: number;
  /** How far into the ground or the water he is, and where he shows. */
  deep: number; py: number;
  /** His own way out, when they have broken. */
  way: number;
}
export interface Body {
  id: number; c: Company; kit: Armed; key: string;
  /** The middle of the front, on the flat, and the way it faces, eased. */
  x: number; y: number; a: number;
  /** Pixels a second, as it is going. */
  v: number;
  men: Man[];
  files: number;
  next: number;
  /** Seconds since they broke. */
  broke: number;
  /** The same for coming to blows, and whether that has been marked. */
  met: number;
  seen: number;
  /** Where the men are: left, top, right and foot, on the picture. */
  box: [number, number, number, number];
  /** The last time a volley or a gun of theirs was let go. */
  fired: number;
  /** What they are seen to be doing, and since when they have been said to do something else: nobody takes up a bow and puts it down again five times in as many seconds. */
  doing: CompanyState; other: number;
}
export interface Down { x: number; y: number; id: number; at: number; kit: Armed; key: string; face: number; v: number; /** Lies in what lies there: not yet laid on the ground for good. */ laid: boolean }
/** Something that has just happened, for the air (air.ts) and the ear (noise.ts). */
export type Event =
  | { t: 'arrow'; x: number; y: number; to: [number, number]; far: number }
  | { t: 'gun'; x: number; y: number; a: number }
  | { t: 'meet'; x: number; y: number; a: number; wide: number; horse: boolean }
  | { t: 'down'; x: number; y: number }
  | { t: 'break'; x: number; y: number };

/** How a man of this arm goes, for the length of the legs. */
const round = (b: Body, act: Act): number => (riding(b.kit, act) ? (act === 'march' ? ROUND.horse : ROUND.gallop) * (b.kit.plate ? 1.12 : 1) : act === 'march' ? ROUND.march : ROUND.run);

/** Three rows across a gun and behind it: where each of a crew stands, forward of it and to its right, in pixels. */
const CREWED: readonly (readonly [number, number, Act])[] = [[-20, -11, 'stand'], [-24, 10, 'march'], [2, -17, 'brace'], [-6, 17, 'stand'], [-40, 0, 'stand']];

export class Ranks {
  readonly bodies = new Map<number, Body>();
  downs: Down[] = [];
  /** Riderless horses, which go off by themselves. */
  loose: { x: number; y: number; a: number; v: number; at: number; id: number; walk: number }[] = [];
  events: Event[] = [];
  private frame = 0;
  private now: Field | null = null;
  private was: Map<number, Company> = new Map();
  private span = 1;
  /** Seconds of the battle. */
  t = 0;
  private clock = -1;

  constructor(private readonly land: Land) {}

  /** Take a state, and how far the clock is past it. Returns the seconds of the battle gone by since the last frame. */
  step(f: Field, clock: number, still: boolean): number {
    this.frame++;
    this.events = [];
    const old = this.now;
    if (f !== old) {
      if (!old || old.id !== f.id || f.tick < old.tick || f.tick - old.tick > 60) { this.bodies.clear(); this.downs = []; this.loose = []; this.was = new Map(); this.span = 1; this.clock = clock; this.t = f.tick / 10; }
      else if (f.tick > old.tick) { this.was = new Map(old.companies.map(c => [c.id, c])); this.span = f.tick - old.tick; }
      this.now = f;
    }
    const gone = clamp((clock - this.clock) / 10, 0, 0.6);
    this.clock = clock;
    this.t += gone;
    // What is shown is a step behind what is known: from the last state to this one, in as long as the step took.
    const k = still ? 1 : clamp((clock - f.tick) / this.span);
    for (const c of f.companies) this.company(f, c, k, gone, still);
    for (const [id, b] of this.bodies) if (b.seen !== this.frame) this.bodies.delete(id);
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const h = this.loose[i];
      h.a += Math.sin(this.t * 0.7 + h.id) * 0.5 * gone;
      const q = h.v * ease((this.t - h.at) / 0.8) * gone;
      h.x += Math.cos(h.a) * q; h.y += Math.sin(h.a) * q; h.walk += q;
      if (this.t - h.at > 14 || still) this.loose.splice(i, 1);
    }
    return gone;
  }

  private company(f: Field, c: Company, k: number, dt: number, still: boolean): void {
    let b = this.bodies.get(c.id);
    if (c.men <= 0 && !b?.men.length) return;
    const p = this.was.get(c.id) ?? c;
    const [x1, y1] = this.land.flat(c.x / 10, c.y / 10);
    const [x0, y0] = this.land.flat(p.x / 10, p.y / 10);
    // Nobody is carried across the field between two looks: a leap is a leap.
    const near = Math.hypot(x1 - x0, y1 - y0) < 60 * this.span;
    const x = near ? x0 + (x1 - x0) * k : x1;
    const y = near ? y0 + (y1 - y0) * k : y1;
    const face = c.face * TURN;
    const t = this.t;
    if (!b) {
      if (c.state === 'gone') return;
      const kit = kitOf(f, c);
      b = { id: c.id, c, kit, key: kitKey(kit), x, y, a: face, v: 0, men: [], files: c.files, next: 0, broke: c.state === 'rout' ? t - 6 : -1, met: -99, seen: 0, box: [0, 0, 0, 0], fired: -1, doing: c.state, other: -1 };
      this.bodies.set(c.id, b);
    }
    b.seen = this.frame;
    const was = b.c;
    b.c = c;
    if (c.state === 'rout' && was.state !== 'rout') { b.broke = t; this.events.push({ t: 'break', x, y }); }
    if (c.state !== 'rout' && c.state !== 'gone') b.broke = -1;
    if (c.state === 'fight' && was.state !== 'fight' && t - b.met > 4) { b.met = t; this.events.push({ t: 'meet', x, y, a: face, wide: (c.files * FILE[c.arm] * PX) / 10, horse: c.arm === 'horse' }); }
    if (c.state === b.doing) b.other = -1;
    else if (b.other < 0) b.other = t;
    if (c.state !== b.doing && (still || t - b.other > 0.55 || c.state === 'fight' || c.state === 'rout' || c.state === 'gone' || c.state === 'run')) { b.doing = c.state; b.other = -1; }
    const doing = b.doing;
    // The front swings round and is not turned like a page.
    const swing = Math.atan2(Math.sin(face - b.a), Math.cos(face - b.a));
    const about = Math.abs(swing) > 1.9 && !still;
    b.a = still || about ? face : b.a + clamp(swing, -1.5 * dt, 1.5 * dt);
    const gone = Math.hypot(x - b.x, y - b.y);
    if (dt > 0) b.v += (gone / dt - b.v) * Math.min(1, dt * 5);
    b.x = x; b.y = y;

    const wide = (FILE[c.arm] * PX) / 10;
    const deep = (RANK[c.arm] * PX) / 10;
    const [ux, uy] = [Math.cos(b.a), Math.sin(b.a)];
    const files = Math.max(1, c.arm === 'gun' ? Math.ceil(c.men / CREW) : c.files);
    const foe = c.foe >= 0 ? this.bodies.get(c.foe) : undefined;
    // Those who have come, and those who are no more.
    while (b.men.length < c.men) {
      const id = c.id * 97 + b.next++;
      const [r, q] = [Math.floor(b.men.length / files), b.men.length % files];
      const s = (q - (files - 1) / 2) * wide;
      b.men.push({ id, x: x - ux * r * deep - uy * s, y: y - uy * r * deep + ux * s, a: b.a, v: 0, leg: hash(id, 5), hit: -9, shot: -1, act: 'stand', frame: 0, face: c.face, deep: 0, py: 0, way: (hash(id, 6) - 0.5) * 1.3 });
    }
    while (b.men.length > c.men) this.fell(b, files, foe, still);
    if (files !== b.files || about) { b.files = files; this.dress(b, files); }

    const broken = c.state === 'rout' || (c.state === 'gone');
    const running = b.v > (c.arm === 'horse' ? 62 : 27);
    const moving = b.v > 2.5;
    const n = b.men.length;
    const far = b.broke >= 0 ? t - b.broke : 0;
    const [fx, fy] = foe ? [foe.x - Math.cos(foe.a) * 14, foe.y - Math.sin(foe.a) * 14] : [0, 0];
    const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
    const crowd = c.arm === 'gun';
    const wary = !moving && !crowd && c.order.do !== 'reserve' && doing === 'stand' && this.pressed(f, b);
    for (let i = 0; i < n; i++) {
      const m = b.men[i];
      const rank = crowd ? 0 : Math.floor(i / files);
      const row = crowd ? 0 : Math.min(files, n - rank * files);
      const file = (i % files) - (row - 1) / 2;
      const loose = c.arm === 'arms' ? 2.6 : c.arm === 'horse' ? 6.5 : 6;
      let back = rank * deep + (hash(m.id, 1) - 0.5) * loose;
      let side = file * wide + (hash(m.id, 2) - 0.5) * loose;
      let act: Act = moving ? (running ? (c.order.do === 'charge' || c.state === 'run' ? 'charge' : 'run') : 'march') : 'stand';
      let look = b.a;
      let tx: number;
      let ty: number;
      if (crowd) {
        const g = Math.floor(i / CREW);
        const guns = Math.ceil(n / CREW);
        const [fw, rt, does] = CREWED[i % CREW];
        const s = (g - (guns - 1) / 2) * 52;
        back = -fw + 8; side = s + rt;
        if (!moving) act = doing === 'loose' && does === 'march' ? 'brace' : does === 'march' ? 'stand' : does;
      }
      if (broken) {
        // Every man for himself: they spread as they go, and no two keep the same pace.
        const wild = ease(far / 3.5);
        const own = hash(m.id, 8);
        back = back * (1 - wild * 0.3) + (own - 0.35) * 130 * wild;
        side = side * (1 + wild * 0.5) + (m.way + (hash(m.id, 9) - 0.5)) * 62 * wild + Math.sin(t * 0.9 + m.id) * 5 * wild;
        act = 'flee';
        look = b.a + m.way * 0.35 + Math.sin(t * 0.8 + m.id * 1.7) * 0.2;
      } else if (doing === 'fight') {
        act = rank < 1 ? 'strike' : 'brace';
        // The line gives and takes; the front of it is never straight for long.
        const push = Math.sin(t * 0.8 + file * 0.6 + c.id) * 3 + Math.sin(t * 2.3 + m.id) * 1.4;
        if (!rank) back -= push + 2;
        if (rank === 1 && hash(m.id, Math.floor(t / 3)) < 0.4) { act = 'strike'; back -= deep * 0.35; }
        if (foe) {
          // Struck from the side, whoever is nearest turns to it.
          const [dx, dy] = [fx - (b.x - ux * back - uy * side), fy - (b.y - uy * back + ux * side)];
          const ahead = (dx * ux + dy * uy) / (Math.hypot(dx, dy) || 1);
          if (ahead < 0.45) {
            const d = Math.hypot(dx, dy);
            const edge = Math.hypot(b.x - ux * deep - fx, b.y - uy * deep - fy);
            if (d < edge) { look = Math.atan2(dy, dx); act = 'strike'; } else act = 'brace';
          } else if (rank < 2) look = b.a + clamp(Math.atan2(Math.sin(Math.atan2(dy, dx) - b.a), Math.cos(Math.atan2(dy, dx) - b.a)), -0.5, 0.5) * 0.6;
        }
      } else if (doing === 'loose' && !crowd) {
        act = c.arm === 'bow' ? 'loose' : c.arm === 'horse' ? 'stand' : 'brace';
        if (foe) look = Math.atan2(foe.y - b.y, foe.x - b.x);
      } else if (wary) act = 'brace';
      tx = b.x - ux * back - uy * side;
      ty = b.y - uy * back + ux * side;

      // He makes for his place at a pace he can keep, a little quicker than the rest if he has fallen behind.
      const [dx, dy] = [tx - m.x, ty - m.y];
      const d = Math.hypot(dx, dy);
      if (still || d > 420) { m.x = tx; m.y = ty; m.v = moving ? b.v : 0; }
      else if (dt > 0) {
        const most = Math.max(b.v * 1.45, broken ? 40 : 24) + (c.arm === 'horse' ? 26 : 8);
        const go = Math.min(d, Math.min(most, b.v * 0.9 + d * 2.6) * dt);
        // A pace or two is not worth the walking when all the rest stand.
        const s = !moving && d < 2.2 && act !== 'strike' ? 0 : go;
        if (d > 0.01) { m.x += (dx / d) * s; m.y += (dy / d) * s; }
        m.v += (s / dt - m.v) * Math.min(1, dt * 7);
      }
      const walks = m.v > (c.arm === 'horse' ? 9 : 5);
      if (walks && !still) {
        const quick = c.arm === 'horse' ? 62 : 30;
        if (act === 'stand' || act === 'brace' || (act === 'loose' && d > 6) || (act === 'strike' && d > 16) || act === 'march') act = m.v > quick ? 'run' : 'march';
        // Out of his place by more than a step he looks where he goes, and not where the company does.
        if (d > 13 && !broken) look = Math.atan2(dy, dx);
      }
      const turn = Math.atan2(Math.sin(look - m.a), Math.cos(look - m.a));
      m.a = still ? look : m.a + clamp(turn, -5 * dt, 5 * dt);
      m.face = Math.round(m.a / TURN) & 15;
      m.deep = this.land.deep(m.x, m.y);
      m.py = this.land.high(m.x, m.y);
      this.motion(b, m, act, dt, still, foe);
      if (m.x < box[0]) box[0] = m.x;
      if (m.x > box[2]) box[2] = m.x;
      if (m.py < box[1]) box[1] = m.py;
      if (m.py > box[3]) box[3] = m.py;
    }
    b.box = box;
    if (crowd && doing === 'loose' && !still && dt > 0) {
      // Each gun in its turn; a gun is a long while loading.
      const guns = Math.ceil(n / CREW);
      // They go off one after another, about the moment the rules have them fire.
      const q = (t * 10 - c.since - RELEASE) / LOOSE.gun;
      const turn = Math.floor(q) * guns + Math.floor(clamp((q - Math.floor(q)) * 14, 0, guns - 1));
      if (turn !== b.fired) { if (turn >= 0 && turn > b.fired) { const s = ((turn % guns) - (guns - 1) / 2) * 52; this.events.push({ t: 'gun', x: b.x - uy * s + ux * 12, y: b.y + ux * s + uy * 12, a: b.a }); } b.fired = turn; }
    }
    if (c.state === 'gone' && (still || far > 30)) this.bodies.delete(c.id);
  }

  /** Whether an enemy is so near that nobody stands at ease. */
  private pressed(f: Field, b: Body): boolean {
    const side = f.parties[b.c.party].side;
    for (const o of this.bodies.values()) {
      if (o.c.party === b.c.party || o.c.state === 'gone' || o.c.state === 'rout') continue;
      const s = f.parties[o.c.party].side;
      if (s !== -1 && side !== -1 && s !== side && Math.abs(o.x - b.x) < 620 && Math.abs(o.y - b.y) < 520) return true;
    }
    return false;
  }

  /** The frame he is at. */
  private motion(b: Body, m: Man, act: Act, dt: number, still: boolean, foe?: Body): void {
    const t = this.t;
    const own = hash(m.id, 41);
    if (t - m.hit < 0.5 && !still && act !== 'flee') { m.act = 'reel'; m.frame = frameAt('reel', (t - m.hit) / 0.5); return; }
    m.act = act;
    switch (act) {
      case 'march': case 'run': case 'charge': case 'flee':
        m.leg = frac(m.leg + (m.v * dt) / round(b, act));
        m.frame = Math.floor(m.leg * 8);
        break;
      case 'loose': {
        // They shoot by the volley, as the rules have it, but no two let go at quite the same moment.
        const q = (t * 10 - b.c.since - RELEASE) / LOOSE.bow + 0.6 - own * 0.07;
        const n = Math.floor(q);
        const u = q - n;
        m.frame = still ? 4 : frameAt('loose', u);
        if (still || dt === 0 || u < 0.6 || u > 0.9 || m.shot === n) break;
        if (m.shot >= 0 && foe && foe.men.length) {
          const at = foe.men[Math.floor(hash(m.id, n) * foe.men.length)];
          this.events.push({ t: 'arrow', x: m.x, y: m.y, to: [at.x + (hash(n, m.id) - 0.5) * 46, at.y + (hash(n + 1, m.id) - 0.5) * 46], far: Math.hypot(at.x - m.x, at.y - m.y) });
        }
        m.shot = n;
        break;
      }
      case 'strike': {
        const T = 1.55 * (0.9 + own * 0.3);
        m.frame = still ? 3 + (m.id % 4) : frameAt('strike', frac(t / T + own * 7));
        // Some blows are felt: one of those before him staggers.
        if (!still && dt > 0 && foe && foe.men.length && hash(m.id, Math.floor(t * 4)) < dt * 0.16) foe.men[Math.floor(hash(m.id, Math.floor(t * 9)) * Math.min(foe.files, foe.men.length))].hit = t;
        break;
      }
      case 'cheer': m.frame = still ? 1 : frameAt('cheer', frac(t / 1.9 + own)); break;
      case 'stand': m.frame = still ? 0 : Math.floor(t / 5.3 + own * 9) & 1; break;
      case 'brace': m.frame = still ? 0 : Math.floor(t / 0.9 + own * 9) & 1; break;
      default: m.frame = 0;
    }
  }

  /** One goes down, and the man behind him steps up into his place. */
  private fell(b: Body, files: number, foe: Body | undefined, still: boolean): void {
    const n = b.men.length;
    const c = b.c;
    let i: number;
    if (c.state === 'rout' || c.state === 'gone') i = Math.floor(hash(n, c.id) * n);
    else if (foe && c.state === 'fight') {
      // Whoever is nearest to the enemy, and one of the first few of those.
      const [fx, fy] = [foe.x, foe.y];
      const near = b.men.map((m, k) => [k, Math.hypot(m.x - fx, m.y - fy) + hash(m.id, n) * 34] as const).sort((p, q) => p[1] - q[1]);
      i = near[0][0];
    } else i = Math.floor(hash(n * 7, c.id) * n);
    const m = b.men[i];
    const face = m.face;
    this.downs.push({ x: m.x, y: m.y, id: m.id, at: still ? -99 : this.t, kit: { ...b.kit, plate: b.kit.plate || undefined }, key: b.key, face, v: m.id % FACES, laid: false });
    this.events.push({ t: 'down', x: m.x, y: m.y });
    if (b.kit.arm === 'horse' && hash(m.id, 3) < 0.6 && !still) this.loose.push({ x: m.x, y: m.y, a: b.a + Math.PI + (hash(m.id, 4) - 0.5) * 2.4, v: 90 + hash(m.id, 7) * 50, at: this.t, id: m.id, walk: 0 });
    // Up the file, one after another; and the gap at the back is made good by the last man there is.
    let k = i;
    while (k + files < n) { b.men[k] = b.men[k + files]; k += files; }
    if (k !== n - 1) b.men[k] = b.men[n - 1];
    b.men.length = n - 1;
  }

  /** Everybody to the place nearest him when the ranks are made up afresh. */
  private dress(b: Body, files: number): void {
    const [ux, uy] = [Math.cos(b.a), Math.sin(b.a)];
    const ahead = (m: Man) => m.x * ux + m.y * uy;
    const over = (m: Man) => -m.x * uy + m.y * ux;
    const by = [...b.men].sort((p, q) => ahead(q) - ahead(p) || p.id - q.id);
    const out: Man[] = [];
    for (let i = 0; i < by.length; i += files) out.push(...by.slice(i, i + files).sort((p, q) => over(p) - over(q) || p.id - q.id));
    b.men = out;
  }
}
