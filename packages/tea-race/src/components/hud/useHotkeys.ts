/**
 * The game screen's hotkeys. Each binding calls a handler the screen already uses; this file only
 * decides when a key may fire.
 *
 * Never while typing (input, textarea, select, contenteditable), never with a modifier held (so the
 * browser's own shortcuts stay), never while a dialog or the hotseat handover card is up, and the
 * orders keys only on the viewer's own turn. View keys (centre, panels, the key sheet) work any time
 * the screen owns the keyboard.
 */
import { useEffect, type MutableRefObject } from 'react';

export interface HotkeyHandlers {
  roll?: () => void;
  endOrRoll?: () => void;
  nextShip?: (dir: 1 | -1) => void;
  selectShip?: (index: number) => void;
  centre?: () => void;
  exchange?: () => void;
  fleet?: () => void;
  escape?: () => void;
  keySheet?: () => void;
}

export interface HotkeyGate {
  /** A modal or handover card is up: nothing fires. */
  blocked: boolean;
  /** It is the viewer's turn: orders keys may fire. */
  myTurn: boolean;
}

export const HOTKEYS: { keys: string; what: string }[] = [
  { keys: 'R', what: 'Roll for the wind' },
  { keys: 'Space', what: 'Roll, or end the turn once rolled' },
  { keys: 'Tab', what: 'Next ship (Shift+Tab: previous)' },
  { keys: '1 2 3', what: 'Select your first, second or third ship' },
  { keys: 'C', what: 'Centre the chart on the selected ship' },
  { keys: 'E', what: 'Open or close the exchange' },
  { keys: 'F', what: 'Open or close your fleet and orders' },
  { keys: 'Esc', what: 'Close the panels, then clear the course being drawn' },
  { keys: '?', what: 'Show or hide this sheet' },
];

function typing(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/** Focus inside a dialog (the tour card, a confirm, the key sheet) belongs to that dialog. */
function inDialog(el: Element | null): boolean {
  return !!el?.closest?.('[role="dialog"], [role="alertdialog"], [aria-modal="true"]');
}

/**
 * Tab picks the next ship only while the screen itself holds focus: the page, or the chart (marked
 * `data-hud-owns-tab`) outside its panels and buttons. Anywhere else Tab moves focus as usual.
 */
function ownsTab(el: Element | null): boolean {
  if (!el || el === document.body || el === document.documentElement) return true;
  return !!el.closest('[data-hud-owns-tab]') && !el.closest('.tr-panel, button, a, [role="button"]');
}

/** A modal anywhere on the page, focused or not. */
function modalOpen(): boolean {
  return !!document.querySelector('[aria-modal="true"]:not([data-hud-keysheet])');
}

/**
 * Binds the keys once. The caller keeps `ref.current` up to date every render (it is called above the
 * game screen's early return, before the handlers can be built), so the listener never reads stale
 * state.
 */
export function useHotkeys(ref: MutableRefObject<{ handlers: HotkeyHandlers; gate: HotkeyGate }>): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const { handlers: h, gate: g } = ref.current;
      const active = document.activeElement;
      // Escape works even from a field (it was the panels' own key before the HUD), but not over a
      // dialog, which has its own Escape.
      if (e.key === 'Escape') {
        if (!g.blocked && !inDialog(active) && !modalOpen()) h.escape?.();
        return;
      }
      if (typing(active)) return;
      if (e.key === '?' && !g.blocked) {
        h.keySheet?.();
        e.preventDefault();
        return;
      }
      if (g.blocked || inDialog(active) || modalOpen()) return;

      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      // A focused button already answers Space and Enter itself; leave it alone.
      const onButton = active instanceof HTMLButtonElement || active?.getAttribute('role') === 'button';

      switch (k) {
        case 'r':
          if (g.myTurn && h.roll) { h.roll(); e.preventDefault(); }
          return;
        case ' ':
          if (onButton) return;
          if (g.myTurn && h.endOrRoll) { h.endOrRoll(); e.preventDefault(); }
          return;
        case 'Tab':
          // Only when the page itself has focus: inside a panel, Tab must keep moving focus.
          if (!ownsTab(active)) return;
          if (h.nextShip) { h.nextShip(e.shiftKey ? -1 : 1); e.preventDefault(); }
          return;
        case '1':
        case '2':
        case '3':
          h.selectShip?.(Number(k) - 1);
          return;
        case 'c':
          h.centre?.();
          return;
        case 'e':
          h.exchange?.();
          return;
        case 'f':
          h.fleet?.();
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ref]);
}
