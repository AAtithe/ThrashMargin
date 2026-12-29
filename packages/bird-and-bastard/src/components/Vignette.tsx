/** The picture at the head of a chapter's page (game/vignette.ts). Decorative. */
import { useEffect, useRef } from 'react';
import { hands } from '../game/hands';
import { shut } from '../game/sprites';

export function Vignette({ no }: { no: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let gone = false;
    const paint = () => {
      const [w, h] = [cv.clientWidth, cv.clientHeight];
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const [W, H] = [Math.round(w * dpr), Math.round(h * dpr)];
      const css = getComputedStyle(cv);
      const [lit, turf] = ['--turf-lit', '--turf'].map(n => css.getPropertyValue(n).trim());
      hands().order('vignette', -1, () => ({ t: 'vignette', ask: { no, W, H, dpr, lit, turf } }), d => {
        if (d.t !== 'square') return;
        if (!gone) { cv.width = W; cv.height = H; cv.getContext('2d')!.drawImage(d.c, 0, 0); }
        shut(d.c);
      });
    };
    paint();
    let w = cv.clientWidth;
    const again = new ResizeObserver(() => { if (cv.clientWidth !== w) { w = cv.clientWidth; paint(); } });
    again.observe(cv);
    cv.addEventListener('contextrestored', paint);
    return () => { gone = true; again.disconnect(); cv.removeEventListener('contextrestored', paint); };
  }, [no]);
  return <canvas ref={ref} className="bb-vignette" aria-hidden="true" />;
}
