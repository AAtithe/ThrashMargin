/**
 * The hands that paint off the page's own thread: a few workers, and one list of what is wanted. Everybody who wants
 * something painted asks for it afresh every frame, with how much it matters; what nobody asks for again is forgotten,
 * so a view that has moved on never waits for the one before. Where a browser cannot paint in a worker, the page does it
 * itself, one thing a frame.
 */
import type { MapSize } from '../sim/types';
import type { Ground } from './ground';
import { doJob, type Done, type Job, type can } from './work';

/** What comes first. The bare ground before anything that stands on it, and nothing finer until all of it is there. */
export const RANK = { draft: 0, missing: 1, paths: 2, ground: 3, better: 4, ahead: 6 } as const;
/** How much a worker is given before it has handed back the last: many small things, or one large and a little beside. The page may be a while coming round with more. */
const FULL = 6;
/** Milliseconds of a frame the page gives to that. */
const HELP = 22;
/** By the first letter of its name: a picture, something laid on the ground, or the ground. */
const WEIGHT: Record<string, number> = { p: 1, l: 3, g: 4 };

interface Ask { rank: number; job: () => Job; done: (d: Done) => void; seen: number }
interface Slot { w: Worker; load: number; /** Whether it can draw as well as paint ground: null until it has said. */ draws: boolean | null; mine: Set<string> }
interface Sent { done: (d: Done) => void; slot: Slot | null; weight: number }

export class Hands {
  private readonly asks = new Map<string, Ask>();
  private readonly sent = new Map<string, Sent>();
  private slots: Slot[] = [];
  /** What could not be painted, and how often that was tried: it is not asked for for ever. */
  private readonly failed = new Map<string, number>();
  private frame = 0;
  /** Whether the page lends a hand itself: while the dale is opening, when there is nothing on the screen yet to hold up. */
  help = true;
  /** How many of each sort they have done and how long it took them, for whoever is looking into it. */
  readonly took: Record<string, [number, number]> = {};

  constructor(n: number) {
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./groundWorker.ts', import.meta.url), { type: 'module' });
        const slot: Slot = { w, load: 0, draws: null, mine: new Set() };
        w.onmessage = (e: MessageEvent<{ hello: ReturnType<typeof can> } | { id: string; done: Done | null; ms: number }>) => {
          if ('hello' in e.data) { if (e.data.hello === 'none') gone(); else { slot.draws = e.data.hello === 'all'; this.give(); } return; }
          this.back(e.data.id, e.data.done, e.data.ms);
        };
        // A worker that cannot start (an old browser, a blocked script) leaves the painting to the rest, or to the page.
        const gone = () => { w.terminate(); this.slots = this.slots.filter(s => s !== slot); for (const id of slot.mine) this.sent.delete(id); };
        w.onerror = gone;
        this.slots.push(slot);
      }
    } catch { this.slots = []; }
  }
  /** Give each a copy of the ground, which takes far longer to build than to copy. */
  lend(seed: string, size: MapSize, g: Ground): void { for (const s of this.slots) s.w.postMessage({ lend: [seed, size, { ...g }] }); }
  close(): void {
    for (const s of this.slots) s.w.terminate();
    this.slots = [];
    this.asks.clear();
    this.sent.clear();
  }

  /** Ask for this, or say again that it is still wanted. `job` is made up only when somebody takes it. */
  ask(id: string, rank: number, job: () => Job, done: (d: Done) => void): void {
    if (this.sent.has(id) || (this.failed.get(id) ?? 0) > 2) return;
    this.asks.set(id, { rank, job, done, seen: this.frame });
  }
  /** Ask once for something that will be wanted whatever is on the screen by then. A later order of the same name takes its place. */
  order(id: string, rank: number, job: () => Job, done: (d: Done) => void): void { this.asks.set(id, { rank, job, done, seen: Infinity }); this.give(); }

  /** At the end of every frame: what was not asked for in it is forgotten, and the rest is given out. */
  turn(): void {
    for (const [id, a] of this.asks) if (a.seen < this.frame) this.asks.delete(id);
    this.give();
    if (this.help) this.pitchIn();
    this.frame++;
  }
  private pitchIn(): void {
    const until = performance.now() + HELP;
    for (const [id, a] of [...this.asks].filter(q => q[1].rank < RANK.ground).sort((p, q) => p[1].rank - q[1].rank)) { this.alone(id, a); if (performance.now() > until) return; }
  }
  private alone(id: string, a: Ask): void {
    this.asks.delete(id);
    this.sent.set(id, { done: a.done, slot: null, weight: 0 });
    doJob(a.job(), d => this.back(id, d, 0)).catch(e => { console.error(e); this.back(id, null, 0); });
  }
  private back(id: string, done: Done | null, ms: number): void {
    const s = this.sent.get(id);
    if (!s) return;
    this.sent.delete(id);
    if (s.slot) { s.slot.mine.delete(id); s.slot.load -= s.weight; }
    const t = (this.took[id[0]] ??= [0, 0]);
    t[0]++;
    t[1] += ms;
    if (done) s.done(done); else this.failed.set(id, (this.failed.get(id) ?? 0) + 1);
    if (s.slot) this.give();
  }
  private give(): void {
    if (!this.asks.size) return;
    // While the page helps, a worker is not given a pile that the page could be getting on with.
    const full = this.help ? WEIGHT.g : FULL;
    const able = this.slots.some(s => s.draws !== false);
    const line = [...this.asks].sort((a, b) => a[1].rank - b[1].rank);
    let alone = 0;
    for (const [id, a] of line) {
      // One that cannot draw can still paint ground, which is only numbers.
      const ground = id.startsWith('g');
      if (this.slots.length && (able || ground)) {
        let slot: Slot | null = null;
        for (const s of this.slots) if (s.draws !== null && (s.draws || ground) && (!slot || s.load < slot.load)) slot = s;
        // Where the page has to do the drawing itself, a full worker must not hold that up.
        if (!slot || slot.load >= full) { if (able) return; continue; }
        const weight = WEIGHT[id[0]] ?? 1;
        if (this.sent.has(id)) continue;
        if (slot.load && slot.load + weight > full) { if (able) return; continue; }
        const job = a.job();
        slot.load += weight;
        slot.mine.add(id);
        this.sent.set(id, { done: a.done, slot, weight });
        this.asks.delete(id);
        slot.w.postMessage({ id, job });
      } else if (alone++ < 1) {
        this.alone(id, a);
      }
    }
  }
}

let one: Hands | null = null;
/** The page's own. A small screen is a phone, with less memory to give to each of them. */
export function hands(): Hands {
  return (one ??= new Hands(Math.max(1, Math.min(small() ? 2 : 3, (navigator.hardwareConcurrency || 2) - 1))));
}
export function dismiss(): void { one?.close(); one = null; }
export const small = (): boolean => Math.min(window.innerWidth, window.innerHeight) < 600;
