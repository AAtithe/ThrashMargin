/**
 * A small card that opens above a command button: the More orders, and the Load and Sell pickers.
 * Fixed-positioned from the anchor's box (the deck clips anything that overhangs it), with a brass
 * arrow down to the button. Escape or a click elsewhere closes it and focus returns to the anchor;
 * on open, focus goes to its first control. Not modal: the chart stays live behind it.
 *
 * The anchor is the first of these that is actually on screen: the named button, then More, then
 * the deck itself. A hotkey can open a picker whose own button is folded under More (or under a
 * More popover that is closing as the picker opens); anchoring to a button that is not drawn left
 * the card measured against nothing, off screen.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconClose } from './HudIcons';

/** On screen: drawn, with a box inside the window, and not inside another popover (More closes). */
function onScreen(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.closest('.tr-cmd-pop')) return false;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  if (r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

/** The element a popover opens above: its own button if on screen, else More, else the deck. */
export function resolveAnchor(anchorId: string): HTMLElement | null {
  for (const el of [document.getElementById(anchorId), document.getElementById('cmd-more'), document.querySelector('.tr-command-deck')]) {
    if (onScreen(el)) return el;
  }
  return null;
}

export default function CommandPopover({ anchorId, title, onClose, children, width = 300 }: { anchorId: string; title: string; onClose: () => void; children: ReactNode; width?: number }) {
  const card = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<{ left: number; bottom: number; arrow: number } | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  const anchorEl = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const place = () => {
      const el = resolveAnchor(anchorId);
      anchorEl.current = el;
      const w = Math.min(width, window.innerWidth - 16);
      // Nothing on screen to point at: the middle of the window, just above its foot.
      const a = el?.getBoundingClientRect() ?? { left: window.innerWidth / 2, width: 0, top: window.innerHeight - 96 };
      const left = Math.max(8, Math.min(window.innerWidth - w - 8, a.left + a.width / 2 - w / 2));
      const arrow = Math.max(14, Math.min(w - 14, a.left + a.width / 2 - left));
      setBox(b => (b && b.left === left && b.bottom === window.innerHeight - a.top + 10 && b.arrow === arrow ? b : { left, bottom: window.innerHeight - a.top + 10, arrow }));
    };
    place();
    // Once more on the next frame: a More popover that opened this picker closes in the same
    // moment, and the deck may settle under it.
    const raf = window.requestAnimationFrame(place);
    window.addEventListener('resize', place);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
    };
  }, [anchorId, width]);

  // Focus its first live control once it is placed: before that it is `visibility: hidden`, which
  // cannot take focus (so a hotkey that opened it, then Enter, did nothing).
  const placed = box !== null;
  useEffect(() => {
    if (!placed) return;
    const c = card.current;
    const first =
      c?.querySelector<HTMLElement>('button:not([aria-disabled="true"]):not(.tr-pop-close)') ??
      c?.querySelector<HTMLElement>('button');
    first?.focus();
  }, [placed]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!card.current?.contains(t) && !anchorEl.current?.contains(t)) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        anchorEl.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [anchorId]);

  return (
    <div
      ref={card}
      className="tr-hud-card tr-card-enter tr-cmd-pop"
      role="group"
      aria-label={title}
      style={box ? { left: box.left, bottom: box.bottom, width: Math.min(width, window.innerWidth - 16), ['--tr-pop-arrow' as string]: `${box.arrow}px` } : { visibility: 'hidden' }}
    >
      <div className="tr-cmd-pop__head">
        <span className="tr-eyebrow">{title}</span>
        <button type="button" className="tr-pop-close" onClick={() => { close.current(); anchorEl.current?.focus(); }} aria-label={`Close ${title.toLowerCase()}`}>
          <IconClose size={14} />
        </button>
      </div>
      {children}
    </div>
  );
}
