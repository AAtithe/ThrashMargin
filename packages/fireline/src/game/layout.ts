import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * How the battle screen arranges itself, read from the window rather than guessed from the
 * device name.
 *
 * - `touch`: the main pointer is a finger. Shows the command bar and swaps the wording of hints,
 *   the tour and the controls sheet. Input handling does not depend on it: every pointer event is
 *   routed by its own `pointerType`, so a touchscreen laptop works with both.
 * - `stacked`: a narrow, upright window. The battlefield goes on top and the build panel below it.
 * - `compact`: too narrow for the full top bar whatever it holds. Speed, sound, the tour and the
 *   controls sheet move into a Menu. A wider window is measured instead (`useBarFit`).
 * - `short`: a phone on its side. The sidebar narrows so the battlefield keeps its width.
 * - `phone`: a phone either way up: as narrow as the console's own phone breakpoint (760px, the
 *   width at which the hero bar starts to scroll), or a touch screen on its side. The bar row
 *   (heroes, powers, the General) folds into one line with a Heroes button and a drawer.
 */
export interface Layout {
  touch: boolean;
  stacked: boolean;
  compact: boolean;
  short: boolean;
  phone: boolean;
}

function read(): Layout {
  if (typeof window === 'undefined') return { touch: false, stacked: false, compact: false, short: false, phone: false };
  const w = window.innerWidth;
  const h = window.innerHeight;
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return {
    touch,
    stacked: w <= 760 && h >= w,
    compact: w < 1100,
    short: h < 520,
    phone: w <= 760 || (touch && h < 520),
  };
}

export function useLayout(): Layout {
  const [layout, setLayout] = useState(read);
  useEffect(() => {
    const update = () =>
      setLayout(prev => {
        const next = read();
        return prev.touch === next.touch && prev.stacked === next.stacked && prev.compact === next.compact && prev.short === next.short && prev.phone === next.phone
          ? prev
          : next;
      });
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    mq?.addEventListener?.('change', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      mq?.removeEventListener?.('change', update);
    };
  }, []);
  return layout;
}

/**
 * How much of the top bar is out in the row, fullest first:
 *   0 everything; 1 the display settings in the Menu, Fullscreen still in the row; 2 speed, sound,
 *   saving and help in the Menu too; 3 Fullscreen in the Menu as well.
 */
export type BarFit = 0 | 1 | 2 | 3;

/**
 * Measures the top bar and gives the fullest arrangement that fits it. The bar's width depends on
 * the fonts, the side names, the save status and "Exit fullscreen" being longer than "Fullscreen", so
 * no breakpoint is right for it: one at 1100px left Fullscreen off the edge of every window under
 * 1430px, and the shell clips, so nothing could bring it back. `floor` is the least it may start from.
 * Settled before paint, so no arrangement that does not fit is ever seen.
 */
export function useBarFit(floor: BarFit): { barRef: (el: HTMLElement | null) => void; fit: BarFit } {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const [level, setLevel] = useState<BarFit>(0);
  /** The width each arrangement last needed when it did not fit: it is tried again only at that width. */
  const need = useRef<number[]>([]);
  const fit = Math.max(level, floor) as BarFit;
  const barRef = useCallback((el: HTMLElement | null) => setBar(el), []);
  useLayoutEffect(() => {
    if (!bar) return;
    const measure = () => {
      const last = bar.lastElementChild;
      if (!last) return;
      const box = bar.getBoundingClientRect();
      const wanted = last.getBoundingClientRect().right - box.left + parseFloat(getComputedStyle(bar).paddingRight);
      if (wanted > box.width + 1) {
        if (fit === 3) return;
        need.current[fit] = wanted;
        setLevel((fit + 1) as BarFit);
      } else if (fit > floor && box.width >= (need.current[fit - 1] ?? 0)) {
        setLevel((fit - 1) as BarFit);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const watch = new ResizeObserver(measure);
    watch.observe(bar);
    for (const child of Array.from(bar.children)) watch.observe(child);
    return () => watch.disconnect();
  }, [bar, fit, floor]);
  return { barRef, fit };
}
