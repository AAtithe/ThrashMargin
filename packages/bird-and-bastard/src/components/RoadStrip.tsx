/** The road as they walk it: a strip of the country over the page of the march (game/field/road.ts), with as many on it as went. */
import { useEffect, useRef } from 'react';
import { RoadPicture, type Marching } from '../game/field/road';
import { usePace } from '../lib/motion';

const SAYS = ['The fell above the Duddon, and your men on the way down it.', 'The sands of Leven and Kent at low water, with your men behind the guide.', 'The road by Lancaster, under the castle.', 'The plain by Preston and Warrington.', 'The woods of Staffordshire.', 'The camp by night, near Atherstone.'];

export function RoadStrip({ leg, men, ponies, tired }: { leg: number; men: readonly Marching[]; ponies: number; tired: number }) {
  const at = useRef<HTMLCanvasElement>(null);
  const still = usePace() === 'off';
  const live = useRef({ men, ponies, tired, still });
  live.current = { men, ponies, tired, still };
  useEffect(() => {
    const c = at.current!;
    const g = c.getContext('2d', { alpha: false })!;
    const p = new RoadPicture(leg);
    let raf = 0;
    let seconds = 0;
    let faults = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const l = live.current;
      if (!l.still) seconds += Math.min(0.1, (now - last) / 1000);
      last = now;
      const [w, h] = [c.clientWidth, c.clientHeight];
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      // The page is there to be read whatever becomes of its picture.
      try { p.draw(g, w, h, dpr, seconds, l.men, l.ponies, l.tired); } catch (e) { if (faults++ < 2) console.error(e); g.reset?.(); }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); p.close(); };
  }, [leg]);
  return <canvas ref={at} className="bb-road-strip" role="img" aria-label={SAYS[Math.max(0, Math.min(SAYS.length - 1, leg))]} data-testid="road-strip" />;
}
