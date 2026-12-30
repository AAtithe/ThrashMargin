/** The road as they walk it: a strip of the country over the page of the march (game/field/road.ts), with as many on it as went. */
import { useEffect, useRef, useState } from 'react';
import { RoadPicture, type Marching } from '../game/field/road';
import { usePace } from '../lib/motion';

const SAYS = ['The fell above the Duddon, and your men on the way down it.', 'The sands of Leven and Kent at low water, with your men behind the guide.', 'The road by Lancaster, under the castle.', 'The plain by Preston and Warrington.', 'The woods of Staffordshire.', 'The camp by night, near Atherstone.'];

export function RoadStrip({ leg, men, ponies, tired }: { leg: number; men: readonly Marching[]; ponies: number; tired: number }) {
  const at = useRef<HTMLCanvasElement>(null);
  const still = usePace() === 'off';
  const live = useRef({ men, ponies, tired, still });
  live.current = { men, ponies, tired, still };
  /** Begun again, because the browser took back what was painted. */
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const c = at.current!;
    const g = c.getContext('2d', { alpha: false });
    if (!g) return;
    const lost = () => setAgain(n => n + 1);
    c.addEventListener('contextrestored', lost);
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
    return () => { cancelAnimationFrame(raf); c.removeEventListener('contextrestored', lost); p.close(); };
  }, [leg, again]);
  return <canvas ref={at} className="bb-road-strip" role="img" aria-label={SAYS[Math.max(0, Math.min(SAYS.length - 1, leg))]} data-testid="road-strip" />;
}
