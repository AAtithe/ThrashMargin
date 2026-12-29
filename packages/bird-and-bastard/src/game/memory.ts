/**
 * What is painted once and kept can be taken away: a phone short of memory empties every canvas of a page that is out of sight, and some
 * browsers say so (contextrestored) and some do not. So one canvas is kept to be looked at when the page comes back. If it is empty, so are the
 * rest, and every canvas of the page is told what the browser should have said.
 */
export function keepPictures(): () => void {
  let c: HTMLCanvasElement;
  const paint = () => {
    // Large enough to lie where the others do, and not be kept apart for being small.
    c = document.createElement('canvas');
    c.width = c.height = 300;
    const g = c.getContext('2d');
    if (g) { g.fillStyle = '#fff'; g.fillRect(0, 0, 300, 300); }
  };
  const empty = (): boolean => {
    try { const g = c.getContext('2d') as (CanvasRenderingContext2D & { isContextLost?: () => boolean }) | null; return !!g && (g.isContextLost?.() || g.getImageData(150, 150, 1, 1).data[3] === 0); } catch { return false; }
  };
  let t = 0;
  const back = () => {
    if (document.visibilityState !== 'visible') return;
    window.clearTimeout(t);
    t = window.setTimeout(() => {
      const lost = empty();
      c.width = c.height = 0;
      paint();
      if (lost) document.querySelectorAll('canvas').forEach(x => x.dispatchEvent(new Event('contextrestored')));
    }, 200);
  };
  paint();
  document.addEventListener('visibilitychange', back);
  window.addEventListener('pageshow', back);
  return () => { window.clearTimeout(t); document.removeEventListener('visibilitychange', back); window.removeEventListener('pageshow', back); c.width = c.height = 0; };
}

/** Frames one after another that could not be drawn, and the least time, in milliseconds, between one clearing out and the next. */
const MANY = 6;
const REST = 5000;
/** When drawing fails again and again there is as like as not no room for one canvas more: everything kept is let go, and made again as it is wanted. */
export class Trouble {
  private run = 0;
  private at = -REST;
  constructor(private readonly clear: () => void) {}
  drew(): void { this.run = 0; }
  failed(now: number): void {
    if (++this.run < MANY || now - this.at < REST) return;
    this.run = 0;
    this.at = now;
    this.clear();
  }
}
