/**
 * The hands that paint off the page's own thread: a few workers, and one list of what is wanted. Everybody who wants
 * something painted asks for it afresh every frame, with how much it matters; what nobody asks for again is forgotten,
 * so a view that has moved on never waits for the one before. Where a browser cannot paint in a worker, the page fetches
 * the means and does it itself, one thing a frame.
 */
import type { MapSize } from '../sim/types';
import type { Ground } from './ground';
import { mend } from '../hooks/fetched';
import type { Done, Job, can } from './work';

/** What comes first. The bare ground before anything that stands on it, and nothing finer until all of it is there. */
export const RANK = { draft: 0, missing: 1, paths: 2, ground: 3, better: 4, ahead: 6 } as const;
/** How much a worker is given before it has handed back the last: many small things, or one large and a little beside. The page may be a while coming round with more. */
const FULL = 6;
/** The same where the page takes longer than this (in milliseconds) from one frame to the next: two of the largest, so that no worker stands idle until it comes round. */
const SLOW = 70;
const LADEN = 8;
/** Milliseconds of a frame the page gives to that. */
const HELP = 22;
/** By the first letter of its name: a picture, a page of figures, something laid on the ground, or the ground. */
const WEIGHT: Record<string, number> = { a: 1, p: 1, f: 2, l: 3, v: 3, g: 4 };

/** Milliseconds, counted only while frames are being drawn, that a worker may be silent: before the page stops waiting for one that is still starting, and before one is given up for dead. */
const PATIENT = 3000;
const DEAD = 20000;
/** Past so many failures a thing is left alone, and after this long tried again. The last try is the page's own. */
const TRIES = 3;
const AGAIN = 30000;

interface Ask { rank: number; job: () => Job; done: (d: Done) => void; seen: number }
interface Slot { w: Worker; load: number; /** Whether it can draw as well as paint ground: null until it has said. */ draws: boolean | null; mine: Set<string>; /** How long it has owed an answer. */ quiet: number }
interface Sent { ask: Ask; slot: Slot | null; weight: number }

export class Hands {
  private readonly asks = new Map<string, Ask>();
  private readonly sent = new Map<string, Sent>();
  private slots: Slot[] = [];
  /** What could not be painted, and how often that was tried: it is not asked for for ever. */
  private readonly failed = new Map<string, number>();
  private forgave = 0;
  private frame = 0;
  /** Milliseconds from one frame to the next, of late, and when the last one was. */
  private gap = 16;
  private at = 0;
  /** Whether the page lends a hand itself: while the dale is opening, when there is nothing on the screen yet to hold up. */
  help = true;
  /** How many of each sort they have done and how long it took them, for whoever is looking into it. */
  readonly took: Record<string, [number, number]> = {};

  constructor(n: number) {
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./groundWorker.ts', import.meta.url), { type: 'module' });
        const slot: Slot = { w, load: 0, draws: null, mine: new Set(), quiet: 0 };
        w.onmessage = (e: MessageEvent<{ hello: ReturnType<typeof can> } | { id: string; done: Done | null; ms: number }>) => {
          slot.quiet = 0;
          if ('hello' in e.data) { if (e.data.hello === 'none') this.gone(slot); else { slot.draws = e.data.hello === 'all'; this.give(); } return; }
          this.back(e.data.id, e.data.done, e.data.ms);
        };
        // A worker that cannot start (an old browser, a blocked script) leaves the painting to the rest, or to the page.
        w.onerror = () => this.gone(slot);
        this.slots.push(slot);
      }
    } catch { /* those there are, or none */ }
  }
  /** One of them has died, or as good as: what it had in hand goes back on the list. */
  private gone(slot: Slot): void {
    slot.w.terminate();
    this.slots = this.slots.filter(s => s !== slot);
    for (const id of slot.mine) {
      const s = this.sent.get(id);
      this.sent.delete(id);
      // It may be the thing itself that killed it.
      if (s) this.fail(id, s.ask);
    }
    slot.mine.clear();
  }
  private fail(id: string, a: Ask): void {
    const n = (this.failed.get(id) ?? 0) + 1;
    this.failed.set(id, n);
    // What is asked for every frame will be asked for again. An order is given once.
    if (a.seen === Infinity && n < TRIES && !this.asks.has(id)) this.asks.set(id, a);
  }
  /** Give each a copy of the ground, which takes far longer to build than to copy. */
  lend(seed: string, size: MapSize, g: Ground): void { this.lands.push([seed, size, g]); for (const s of this.slots) s.w.postMessage({ lend: [seed, size, { ...g }] }); }
  private lands: [string, MapSize, Ground][] = [];
  private shutUp = false;
  close(): void {
    this.shutUp = true;
    for (const s of this.slots) s.w.terminate();
    this.slots = [];
    this.asks.clear();
    this.sent.clear();
  }

  /** Ask for this, or say again that it is still wanted. `job` is made up only when somebody takes it. */
  ask(id: string, rank: number, job: () => Job, done: (d: Done) => void): void {
    if (this.sent.has(id) || (this.failed.get(id) ?? 0) >= TRIES) return;
    this.asks.set(id, { rank, job, done, seen: this.frame });
  }
  /** Ask once for something that will be wanted whatever is on the screen by then. A later order of the same name takes its place. */
  order(id: string, rank: number, job: () => Job, done: (d: Done) => void): void { this.failed.delete(id); this.asks.set(id, { rank, job, done, seen: Infinity }); this.give(); }

  /** What has been ordered and not done. */
  owed(): [string, Ask][] { return [...this.asks, ...[...this.sent].map(([id, s]) => [id, s.ask] as [string, Ask])].filter(q => q[1].seen === Infinity); }

  /** At the end of every frame: what was not asked for in it is forgotten, and the rest is given out. */
  turn(): void {
    const now = performance.now();
    const step = Math.min(100, now - this.at);
    this.gap += (Math.min(400, now - this.at) - this.gap) * 0.2;
    this.at = now;
    for (const s of [...this.slots]) if (s.load || s.draws === null) { s.quiet += step; if (s.quiet > DEAD) this.gone(s); }
    if (now - this.forgave > AGAIN) { this.failed.clear(); this.forgave = now; }
    for (const [id, a] of this.asks) if (a.seen < this.frame) this.asks.delete(id);
    this.give();
    if (this.help && ready) this.pitchIn();
    this.frame++;
  }
  private pitchIn(): void {
    const until = performance.now() + HELP;
    for (const [id, a] of [...this.asks].filter(q => q[1].rank < RANK.ground).sort((p, q) => p[1].rank - q[1].rank)) { this.alone(id, a); if (performance.now() > until) return; }
  }
  private alone(id: string, a: Ask): void {
    this.asks.delete(id);
    this.sent.set(id, { ask: a, slot: null, weight: 0 });
    brushes().then(w => {
      if (this.shutUp) return;
      for (const l of this.lands.splice(0)) w.lend(...l);
      return w.doJob(a.job(), d => this.back(id, d, 0));
    }).catch(e => { console.error(e); this.back(id, null, 0); });
  }
  private back(id: string, done: Done | null, ms: number): void {
    const s = this.sent.get(id);
    if (!s) return;
    this.sent.delete(id);
    if (s.slot) { s.slot.mine.delete(id); s.slot.load -= s.weight; }
    const t = (this.took[id[0]] ??= [0, 0]);
    t[0]++;
    t[1] += ms;
    if (done) s.ask.done(done); else this.fail(id, s.ask);
    if (s.slot) this.give();
  }
  private give(): void {
    if (!this.asks.size) return;
    // While the page helps, a worker is not given a pile that the page could be getting on with.
    const full = this.help ? WEIGHT.g : this.gap > SLOW ? LADEN : FULL;
    const starting = this.slots.some(s => s.draws === null && s.quiet < PATIENT);
    const able = this.slots.some(s => s.draws);
    const line = [...this.asks].sort((a, b) => a[1].rank - b[1].rank);
    let alone = 0;
    for (const [id, a] of line) {
      if (this.sent.has(id)) continue;
      // One that cannot draw can still paint ground, which is only numbers.
      const ground = id.startsWith('g');
      const last = (this.failed.get(id) ?? 0) === TRIES - 1;
      let slot: Slot | null = null;
      if (!last) for (const s of this.slots) if ((s.draws || (ground && s.draws === false)) && (!slot || s.load < slot.load)) slot = s;
      if (!slot) {
        if (starting && !last) continue;
        if (alone++ < 1) this.alone(id, a);
        continue;
      }
      const weight = WEIGHT[id[0]] ?? 1;
      // Where the page has to do the drawing itself, a full worker must not hold that up.
      if (slot.load >= full || (slot.load && slot.load + weight > full)) { if (able) return; continue; }
      const job = a.job();
      this.asks.delete(id);
      try { slot.w.postMessage({ id, job }); } catch (e) { console.error(e); this.fail(id, a); continue; }
      slot.load += weight;
      slot.mine.add(id);
      this.sent.set(id, { ask: a, slot, weight });
    }
  }
}

/** How to paint, for the page itself: a script as large as the rest of the game, which the workers have of their own and the page fetches only where there is no worker to ask. */
let ready = false;
let coming: Promise<typeof import('./work')> | null = null;
function brushes(): Promise<typeof import('./work')> {
  return (coming ??= import('./work').then(w => { ready = true; return w; }, async e => { coming = null; await mend(); throw e; }));
}

let one: Hands | null = null;
/** The page's own, one fewer than would leave the page alone on its processor: the browser wants one too, to put the picture on the screen, and where it has none every frame waits. A small screen is a phone, with less memory to give to each of them. */
export function hands(): Hands {
  if (!one) {
    one = new Hands(Math.max(1, Math.min(small() ? 2 : 3, (navigator.hardwareConcurrency || 2) - 2)));
    for (const [id, a] of left.splice(0)) one.order(id, a.rank, a.job, a.done);
  }
  return one;
}
/** Orders given once are not lost with them: whoever is next has them. */
export function dismiss(): void { if (one) left = one.owed(); one?.close(); one = null; }
let left: ReturnType<Hands['owed']> = [];
export const small = (): boolean => Math.min(window.innerWidth, window.innerHeight) < 600;
