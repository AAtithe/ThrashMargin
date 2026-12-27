/** What a sheet that has the whole screen owes the keyboard: it comes to the sheet, stays in it, and goes back where it was. */
import { useEffect, useRef } from 'react';

const STOPS = 'button:not([disabled]), summary, a[href], input:not([disabled]), [tabindex="0"]';

export function useDialog<T extends HTMLElement>() {
  const box = useRef<T>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const from = document.activeElement as HTMLElement | null;
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const stops = [...el.querySelectorAll<HTMLElement>(STOPS)].filter(x => x.offsetParent !== null);
      if (!stops.length) return;
      const [first, last] = [stops[0], stops[stops.length - 1]];
      const at = document.activeElement;
      if (e.shiftKey ? at === first || at === el : at === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };
    el.addEventListener('keydown', key);
    return () => { el.removeEventListener('keydown', key); if (from?.isConnected && from !== document.body) from.focus({ preventScroll: true }); };
  }, []);
  return box;
}

/** What of each edge of the screen is taken by a notch or a round corner, in pixels (styles.css, --st and the rest), for what is placed by hand. */
export function insets(): { top: number; right: number; bottom: number; left: number } {
  const c = getComputedStyle(document.documentElement);
  const px = (n: string) => parseFloat(c.getPropertyValue(n)) || 0;
  return { top: px('--st'), right: px('--sr'), bottom: px('--sb'), left: px('--sl') };
}
