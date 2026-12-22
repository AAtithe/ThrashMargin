import { useEffect, useState } from 'react';

/**
 * The command deck's height in pixels, kept current, so anything fixed to the foot of the window
 * (the event cards) can sit clear of it.
 * `key` re-attaches the observer when the deck may have mounted (the screen renders a loader first).
 */
export function useDeckHeight(key: unknown): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('.tr-command-deck');
    if (!el) return;
    const read = () => setH(prev => (prev === el.offsetHeight ? prev : el.offsetHeight));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [key]);
  return h;
}
