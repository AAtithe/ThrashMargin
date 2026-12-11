/**
 * A toggletip: a small "i" button beside a line, and a bubble of advice under it.
 *
 * It opens on hover (a mouse), on keyboard focus, and on a tap or click, which pins it open until
 * the next tap, a tap anywhere else, Escape or leaving with the keyboard. One group (`useTipGroup`)
 * holds which tip is open, so only one is open at a time. The bubble is always in the page, hidden
 * while shut, so the button's `aria-describedby` reads it to a screen reader either way.
 *
 * The button (`TipButton`) and the bubble (`TipBubble`) are placed apart, sharing an id: the bubble
 * goes in the page's flow under the line it explains, at the full width of that line's block, so it
 * can never be wider than the panel, push the page sideways on a phone, or lie over another control
 * (an overlay once covered the next objective's button). Colours are `--ui-*` tokens (styles.css),
 * the 40px phone target is the kit's (`kit-btn`), and nothing in it moves, with motion or without.
 */
import { useCallback, useEffect, useId, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

export interface TipGroup {
  open: string | null;
  pinned: boolean;
  show: (id: string, pin: boolean) => void;
  hide: (id?: string) => void;
}

/** Which tip in a list is open, with the document's Escape and outside-tap closing it. */
export function useTipGroup(): TipGroup {
  const [state, setState] = useState<{ open: string | null; pinned: boolean }>({ open: null, pinned: false });
  const show = useCallback((id: string, pin: boolean) => setState({ open: id, pinned: pin }), []);
  const hide = useCallback((id?: string) => setState(s => (id === undefined || s.open === id ? { open: null, pinned: false } : s)), []);
  const open = state.open;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Taken here, so the game screen does not also open its pause screen.
      e.preventDefault();
      const btn = document.getElementById(`${open}-btn`);
      const inside = !!btn && (btn === document.activeElement || btn.parentElement?.contains(document.activeElement));
      setState({ open: null, pinned: false });
      if (inside) btn?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      const bubble = document.getElementById(open);
      // Its own bubble keeps it; any tip's button decides by its click (a press on another tip's
      // button switches to that one there, so nothing moves under the pointer between press and click).
      if (t && (bubble?.contains(t) || t.closest?.('.hn-tip-btn'))) return;
      setState({ open: null, pinned: false });
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);
  return { open: state.open, pinned: state.pinned, show, hide };
}

/** A tip's id, for its button and its bubble. */
export function useTipId(): string {
  return `hn-tip-${useId().replace(/:/g, '')}`;
}

/**
 * Hover state shared by a tip's button and its bubble. Leaving either closes a peek after a moment,
 * so the pointer can cross from the button to the bubble and read it (WCAG 1.4.13, hoverable).
 */
const hover: Record<string, { over: boolean; timer: number | null }> = {};
function hoverOf(id: string) {
  return (hover[id] ??= { over: false, timer: null });
}
function pointerHandlers(group: TipGroup, id: string) {
  const h = hoverOf(id);
  const cancel = () => {
    if (h.timer !== null) window.clearTimeout(h.timer);
    h.timer = null;
  };
  return {
    cancel,
    onPointerEnter: (e: ReactPointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      h.over = true;
      cancel();
      // A peek never takes the place of a tip pinned open by a click or a tap.
      if (group.open !== id && !(group.open && group.pinned)) group.show(id, false);
    },
    onPointerLeave: (e: ReactPointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      h.over = false;
      cancel();
      const pinned = group.open === id && group.pinned;
      h.timer = window.setTimeout(() => {
        h.timer = null;
        if (!h.over && !pinned) group.hide(id);
      }, 200);
    },
  };
}

/** The "i" button. `label` is its accessible name ("How to: Sell 80 bales of cloth"). */
export function TipButton({ group, id, label }: { group: TipGroup; id: string; label: string }) {
  const isOpen = group.open === id;
  const { cancel, ...pointer } = pointerHandlers(group, id);
  useEffect(() => () => {
    const h = hover[id];
    if (h?.timer != null) window.clearTimeout(h.timer);
    delete hover[id];
  }, [id]);
  return (
    <button
      type="button"
      id={`${id}-btn`}
      className="kit-btn kit-btn--small kit-btn--quiet hn-tip-btn"
      aria-label={label}
      aria-expanded={isOpen}
      aria-controls={id}
      aria-describedby={id}
      data-tip-open={isOpen ? (group.pinned ? 'pinned' : 'peek') : undefined}
      {...pointer}
      onFocus={e => {
        // Keyboard focus opens it; a mouse or a finger opens it by the click that follows.
        if (!isOpen && e.currentTarget.matches(':focus-visible')) group.show(id, false);
      }}
      onBlur={e => {
        // Leaving by the keyboard closes it. Focus moving to another tip's button does not: that
        // button's click switches, and closing here first would move it from under the pointer.
        const to = e.relatedTarget as Element | null;
        if (to?.closest?.('.hn-tip-btn')) return;
        if (isOpen && !hoverOf(id).over) group.hide(id);
      }}
      onClick={() => {
        cancel();
        if (isOpen && group.pinned) group.hide(id);
        else group.show(id, true);
      }}
    >
      <span aria-hidden className="hn-tip-i">i</span>
    </button>
  );
}

/** The bubble: always in the page (for `aria-describedby`), hidden while shut. */
export function TipBubble({ group, id, children }: { group: TipGroup; id: string; children: ReactNode }) {
  const { onPointerEnter, onPointerLeave } = pointerHandlers(group, id);
  return <span id={id} role="tooltip" className="hn-tip" hidden={group.open !== id} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}>{children}</span>;
}
