/**
 * How finely the dale is drawn on a sharp screen that cannot keep up. It goes by the time from one frame to the next, as
 * it is seen, over a few seconds at once, and by how much of that the page itself was at work: where the page is what is
 * slow the smallest things are left out, and where it is the laying of so many points, there are fewer of them. It comes
 * down a step soon and goes up again late, and never while a hand is on the map. It is hardly ever fewer than three points to
 * two pixels, which is as few as cannot be seen, and at rest, with time and the view both standing, there are always as many as
 * there can be. A machine that keeps up is never touched,
 * nor a screen with one point to each pixel: everything would only be blurred.
 */
/** Points of the picture to each pixel of the page. */
const POINTS = [2, 1.5, 1.2];
/** The last of them can be seen, if it is looked for: it is only for a machine that draws fewer than sixteen frames in a second with everything else done. */
const CRAWL = 62;
/** Frames slower than this (in milliseconds, the middle one of a second and a half) are too slow, and quicker than this leaves room for more. */
const SLOW = 36;
const QUICK = 21;
const LOOK = 1500;
/** The part of a frame that the page's own work must be for that to be what is slow. */
const OWN = 0.62;
/** How long it must have been quick before it goes up, at first: twice as long each time that turns out wrong. */
const WAIT = 7000;
/** While pictures are being painted the frames are slow for that alone, and fewer points would have them all painted again: it is not judged by then, unless it goes on for as long as this. */
const PAINTING = 25000;

/** So slow that there is no use in going down by steps, whatever else is going on. */
const HOPELESS = 95;
/** What this device was found to need the last time, so that the next dale opens as it will go on. */
const KEPT = 'bird_ease';
const kept = (): number => { try { return Number(localStorage.getItem(KEPT)) || 0; } catch { return 0; } };

const middle = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1];

export class Ease {
  private fewer = 0;
  private spare = false;
  private gaps: number[] = [];
  private works: number[] = [];
  private since = 0;
  /** When it began to be quick, or -1 just after going up. */
  private quick = 0;
  /** Looks one after another that were too slow: one alone may only be something else that was going on. */
  private slow = 0;
  private wait = WAIT;
  /** When the painting now going on began, or -1. */
  private painting = -1;
  private readonly sharp = window.devicePixelRatio || 1;

  /** `steps`: how many times the points may be brought down. */
  constructor(private readonly steps = POINTS.length - 1) { const n = this.sharp > 1 ? kept() : 0; if (n) { this.spare = true; this.fewer = Math.min(steps, n - 1); } }

  /** Nothing has moved for a while, so that it does not matter how long a frame takes. */
  rest = false;

  get dpr(): number { return Math.min(this.sharp, POINTS[this.rest ? 0 : this.fewer]); }
  /** Whether the smallest things are left out: a face, a blade of corn. */
  get plain(): boolean { return this.spare; }

  /** After each frame: how long since the last, how much of it the page was at work, whether this is a good moment to change anything, and whether pictures are still being painted for the view. */
  took(now: number, gap: number, work: number, free: boolean, painting: boolean): void {
    if (!painting) this.painting = -1; else if (this.painting < 0) this.painting = now;
    // A tab that was away, or the first frames of all.
    if (gap > 1500 || this.sharp <= 1) { this.gaps = []; this.works = []; this.since = now; return; }
    this.gaps.push(gap);
    this.works.push(work);
    if (this.gaps.length > 240) { this.gaps.shift(); this.works.shift(); }
    if (now - this.since < LOOK || this.gaps.length < 4 || !free) return;
    const mid = middle(this.gaps);
    // The points are for when things move: while nothing does, all that is asked is whether to leave out what is smallest.
    const early = this.rest || (painting && now - this.painting < PAINTING);
    if (mid > HOPELESS && (!this.spare || (!early && this.fewer < this.steps))) {
      this.spare = true;
      if (!early) this.fewer = this.steps;
      this.gaps = []; this.works = []; this.since = now; this.slow = this.quick = 0;
      this.keep();
      return;
    }
    if (early) { this.gaps = []; this.works = []; this.since = now; return; }
    const own = middle(this.works) / mid;
    this.gaps = [];
    this.works = [];
    this.since = now;
    this.slow = mid > SLOW ? this.slow + 1 : 0;
    if (this.slow > 1) {
      if (this.quick < 0) this.wait *= 2;
      this.quick = 0;
      this.slow = 1;
      if (!this.spare && (own > OWN || this.fewer > 0)) this.spare = true;
      else if (!this.fewer || (this.fewer < this.steps && mid > CRAWL)) this.fewer++;
    } else if (mid < QUICK && (this.fewer || this.spare)) {
      if (this.quick <= 0) this.quick = now;
      else if (now - this.quick > this.wait) { if (this.fewer) this.fewer--; else this.spare = false; this.quick = -1; }
    } else if (this.quick > 0) this.quick = 0;
    this.keep();
  }
  private keep(): void { try { if (this.spare) localStorage.setItem(KEPT, String(this.fewer + 1)); else localStorage.removeItem(KEPT); } catch { /* it is found out again */ } }
}
