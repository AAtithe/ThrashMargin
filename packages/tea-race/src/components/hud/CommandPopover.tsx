/**
 * A small card that opens above a command button: the More orders, and the Load and Sell pickers.
 * Fixed-positioned from the anchor's box (the deck clips anything that overhangs it), with a brass
 * arrow down to the button. Escape or a click elsewhere closes it and focus returns to the anchor;
 * on open, focus goes to its first control. Not modal: the chart stays live behind it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { IconClose } from './HudIcons';

export default function CommandPopover({ anchorId, title, onClose, children, width = 300 }: { anchorId: string; title: string; onClose: () => void; children: ReactNode; width?: number }) {
  const card = useRef<HTMLDivElement | null>(null);
  const [box, setBox] = useState<{ left: number; bottom: number; arrow: number } | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const place = () => {
      const a = document.getElementById(anchorId)?.getBoundingClientRect();
      if (!a) return;
      const w = Math.min(width, window.innerWidth - 16);
      const left = Math.max(8, Math.min(window.innerWidth - w - 8, a.left + a.width / 2 - w / 2));
      setBox({ left, bottom: window.innerHeight - a.top + 10, arrow: a.left + a.width / 2 - left });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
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
    const anchor = document.getElementById(anchorId);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!card.current?.contains(t) && !anchor?.contains(t)) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        anchor?.focus();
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
        <button type="button" className="tr-pop-close" onClick={() => { close.current(); document.getElementById(anchorId)?.focus(); }} aria-label={`Close ${title.toLowerCase()}`}>
          <IconClose size={14} />
        </button>
      </div>
      {children}
    </div>
  );
}
