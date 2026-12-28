/**
 * Every man of a battle, taken from pages of figures painted beforehand. A page is one kind of man, doing one thing,
 * facing one way: so many frames of it across, and FACES different men down. The workers paint them (work.ts), at just
 * the size they are shown, so that a frame of the picture only lays them down, point for point.
 */
import { LOOSED, momentOf, type Armed } from '../arms';
import type { Hands } from '../hands';
import { hash, castPerson, offOf, person, STRIDE, type Person } from '../people';
import type { Lend, Pad, Painted } from '../picture';
import type { Ctx, Season } from '../kit';
import { shut } from '../sprites';
import { kitKey } from './dress';

export type Act = 'stand' | 'march' | 'run' | 'charge' | 'brace' | 'loose' | 'strike' | 'reel' | 'fall' | 'lie' | 'flee' | 'cheer';
/** How many frames there are of each. */
export const FRAMES: Record<Act, number> = { stand: 2, march: 8, run: 8, charge: 8, brace: 2, loose: 9, strike: 9, reel: 3, fall: 5, lie: 1, flee: 8, cheer: 4 };
/** How far through a shot or a blow each frame of it is: thick where the arm is quick. */
export const AT: Partial<Record<Act, readonly number[]>> = { loose: [0.03, 0.13, 0.22, 0.32, 0.42, 0.52, 0.62, 0.72, 0.86], strike: [0.02, 0.14, 0.26, 0.38, 0.46, 0.53, 0.6, 0.7, 0.85] };
/** Different men to a page, and who they are. */
export const FACES = 4;
const WHO = [2, 7, 16, 21];
/** Against the size of the dale's carriers. */
export const SIZE = 1.14;
/** How far a man goes in one round of his legs, by what he is doing; and a horse. */
export const ROUND = { march: STRIDE * SIZE * 1.02, run: STRIDE * SIZE * 1.75, horse: 19 * SIZE, gallop: 19 * SIZE * 2.3 } as const;

/** The room a figure has: half its width, how far up, and how far below where it stands; and the same for its shadow, to left and right. */
interface Room { half: number; up: number; low: number; left: number; right: number; top: number; foot: number }
const FOOT: Room = { half: 26, up: 32, low: 13, left: 14, right: 40, top: 14, foot: 18 };
const HORSE: Room = { half: 35, up: 52, low: 17, left: 24, right: 50, top: 18, foot: 26 };
const DOWN: Room = { half: 27, up: 22, low: 17, left: 26, right: 26, top: 16, foot: 16 };
export const riding = (a: Armed, act: Act): boolean => a.arm === 'horse' && !a.foot && act !== 'fall' && act !== 'lie';
export const roomOf = (a: Armed, act: Act): Room => (act === 'fall' || act === 'lie' ? DOWN : riding(a, act) ? HORSE : FOOT);

export interface FigureAsk { kit: Armed; act: Act; /** In sixteenths of a turn, as Company.face. */ face: number; season: Season; res: number; /** Points of a shadow to one of the figure: it is soft, and a half or less will do. */ soft: number }
export interface Page { body: Painted; shade: Painted; /** Points to a cell, across and down. */ w: number; h: number; sw: number; sh: number; res: number; /** Points to a pixel of the world in the shadow. */ dim: number; room: Room; frames: number; /** What of each cell has anything in it: left, top, right and foot, in points from its corner. For the figure and for his shadow, frame by frame and then man by man. Most of a cell is air, and laying air costs as much as laying iron. */ body4: Int16Array; shade4: Int16Array }

/** The fifth part of each man's blows are parried, and the rest are his own way of striking. */
const kindly = (id: number, want: number): number => { for (let n = 0; n < 60; n++) { const q = hash(n, id); if (want === 0 ? q < 0.4 : q > 0.5 && q < 0.75) return n; } return 0; };

/** One of a page's men at one of its frames. */
export function figureAt(a: FigureAsk, who: number, frame: number): Person {
  const { kit, act } = a;
  const id = WHO[who];
  const off = offOf(id);
  const turn = (a.face / 16) * Math.PI * 2;
  const rides = riding(kit, act);
  const o: Person = { x: 0, y: 0, dx: Math.cos(turn), dy: Math.sin(turn), walk: 0, pace: 0, t: who * 3.1 + frame * 1.7, id, role: 'worker', season: a.season, k: SIZE, fine: a.res >= 0.55, near: a.res > 1.75 ? true : undefined, arms: kit };
  const u = (frame + 0.5) / FRAMES[act];
  const times = AT[act];
  // The legs come round by the ground covered. Each man's own step is taken out, so that all of a page are in step at the same frame.
  const go = (stretch: number) => { o.pace = 1; o.stretch = stretch; o.walk = rides ? (u - hash(id, 2)) * 19 * SIZE * (kit.plate ? 1.14 : 1.02) : (u - off) * STRIDE * SIZE * 0.99; };
  switch (act) {
    case 'stand': o.act = 'guard'; break;
    case 'march': go(1); break;
    case 'run': go(rides ? 2.4 : 1.75); break;
    case 'charge': go(rides ? 2.4 : 1.8); o.act = 'charge'; break;
    case 'flee': go(rides ? 2.4 : 1.8); o.act = 'flee'; break;
    case 'brace': o.act = 'brace'; break;
    case 'loose': o.act = 'loose'; o.aim = 0.62; o.t = momentOf('loose', off, 0, times![frame]); break;
    case 'strike': o.act = 'strike'; o.t = momentOf('strike', off, kindly(id, who % 2), times![frame], rides); break;
    case 'cheer': o.act = 'cheer'; o.t = momentOf('cheer', off, who, u * 0.66, rides); break;
    case 'reel': o.act = 'reel'; o.since = u * 0.9; break;
    case 'fall': o.act = 'fall'; o.since = 0.15 + u * 0.95; break;
    case 'lie': o.act = 'lie'; break;
  }
  return o;
}

/** Paint a page. */
export function paintFigures(a: FigureAsk, lend: Lend): { body: Pad; shade: Pad } & Omit<Page, 'body' | 'shade'> {
  const room = roomOf(a.kit, a.act);
  const n = FRAMES[a.act];
  const { res } = a;
  const soft = res * a.soft;
  const [w, h] = [Math.ceil(room.half * 2 * res), Math.ceil((room.up + room.low) * res)];
  const [sw, sh] = [Math.ceil((room.left + room.right) * soft), Math.ceil((room.top + room.foot) * soft)];
  const g = lend(w * n, h * FACES, 'body').getContext('2d') as Ctx;
  const d = lend(sw * n, sh * FACES, 'shade').getContext('2d') as Ctx;
  g.lineCap = g.lineJoin = 'round';
  for (let j = 0; j < FACES; j++) for (let i = 0; i < n; i++) {
    const o = figureAt(a, j, i);
    // The feet stand on a whole point, so that nobody shivers from one frame to the next.
    d.save(); d.beginPath(); d.rect(i * sw, j * sh, sw, sh); d.clip(); d.setTransform(soft, 0, 0, soft, i * sw + Math.round(room.left * soft), j * sh + Math.round(room.top * soft)); castPerson(d, o); d.restore();
    g.save(); g.beginPath(); g.rect(i * w, j * h, w, h); g.clip(); g.setTransform(res, 0, 0, res, i * w + Math.round(room.half * res), j * h + Math.round(room.up * res)); person(g, o); g.restore();
  }
  const used = (c: Ctx, cw: number, ch: number): Int16Array => {
    const out = new Int16Array(n * FACES * 4);
    const W = cw * n;
    const px = new Uint32Array(c.getImageData(0, 0, W, ch * FACES).data.buffer);
    for (let j = 0; j < FACES; j++) for (let i = 0; i < n; i++) {
      let [x0, y0, x1, y1] = [cw, ch, 0, 0];
      for (let y = 0; y < ch; y++) { const row = (j * ch + y) * W + i * cw; for (let x = 0; x < cw; x++) if (px[row + x] >>> 24 > 3) { if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; y1 = y + 1; } }
      if (x1 <= x0) { x0 = y0 = 0; x1 = y1 = 1; }
      out.set([x0, y0, x1, y1], (j * n + i) * 4);
    }
    return out;
  };
  const [body4, shade4] = [used(g, w, h), used(d, sw, sh)];
  return { body4, shade4, body: g.canvas as Pad, shade: d.canvas as Pad, w, h, sw, sh, res, dim: soft, room, frames: n };
}

interface Kept { page: Page; used: number; act: Act; face: number }
/** Pages held for one kind of man, by what he does and which way he faces. */
type Of = Map<string, Kept>;

/** The pages there are, and the asking for more. */
export class Figures {
  private readonly of = new Map<string, Of>();
  private bytes = 0;
  private frame = 0;
  private gone: Page[] = [];
  /** Kinds of men for whom there is no page at all as yet, and pages that something else is standing in for. */
  lacking = 0;
  rough = 0;
  most = 110e6;
  soft = 0.5;
  constructor(private readonly hands: Hands, private readonly season: Season) {}

  begin(): void {
    this.frame++;
    this.lacking = this.rough = 0;
    this.gone.forEach(empty);
    this.gone = [];
    if (this.bytes < this.most) return;
    const all = [...this.of.values()].flatMap(m => [...m].map(([k, q]) => ({ m, k, q }))).sort((a, b) => a.q.used - b.q.used);
    for (const { m, k, q } of all) {
      if (this.bytes < this.most * 0.75 || q.used >= this.frame - 2) break;
      m.delete(k); this.bytes -= size(q.page); this.gone.push(q.page);
    }
  }
  /** The page wanted, or the best there is until it comes: the same thing at another size, or facing nearly the same way, or whatever he was doing last. */
  get(kit: Armed, act: Act, face: number, res: number, ahead = false): Page | null {
    const key = kitKey(kit);
    let m = this.of.get(key);
    if (!m) this.of.set(key, (m = new Map()));
    const name = `${act}/${face}`;
    const q = m.get(name);
    if (q) q.used = this.frame;
    if (q && q.page.res === res) return q.page;
    this.hands.ask(`f${res}/${this.season}/${key}/${name}`, ahead ? 5 : q ? 4 : 1.5, () => ({ t: 'figures', ask: { kit, act, face, season: this.season, res, soft: this.soft } }), d => { if (d.t === 'figures') this.keep(m!, name, act, face, d.p); });
    if (ahead) return null;
    if (q) { this.rough++; return q.page; }
    let best: Kept | null = null;
    let bs = 1e9;
    const down = act === 'fall' || act === 'lie';
    for (const p of m.values()) {
      if ((p.act === 'fall' || p.act === 'lie') !== down) continue;
      const turn = Math.abs(((p.face - face + 24) % 16) - 8);
      const s = turn + (p.act === act ? 0 : FRAMES[p.act] === FRAMES[act] ? 4 : 6);
      if (s < bs) { bs = s; best = p; }
    }
    if (best) { best.used = this.frame; this.rough++; return best.page; }
    this.lacking++;
    return null;
  }
  private keep(m: Of, name: string, act: Act, face: number, page: Page): void {
    const old = m.get(name);
    if (old) { this.bytes -= size(old.page); this.gone.push(old.page); }
    m.set(name, { page, used: this.frame, act, face });
    this.bytes += size(page);
  }
  clear(): void {
    for (const m of this.of.values()) for (const q of m.values()) empty(q.page);
    this.gone.forEach(empty);
    this.gone = [];
    this.of.clear();
    this.bytes = 0;
  }
}
const size = (p: Page) => (p.body.width * p.body.height + p.shade.width * p.shade.height) * 4;
const empty = (p: Page) => { shut(p.body); shut(p.shade); };

/** Which frame of a shot or a blow this is, by how far through it he is. */
export function frameAt(act: Act, u: number): number {
  const times = AT[act];
  if (!times) return Math.min(FRAMES[act] - 1, Math.floor(u * FRAMES[act]));
  let i = times.length - 1;
  while (i > 0 && u < (times[i] + times[i - 1]) / 2) i--;
  return i;
}
export { LOOSED };
