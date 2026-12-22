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
  /** 1 to 3: recall saved group N if there is one, else select ship N (0-based). */
  selectShip?: (index: number) => void;
  /** Ctrl+Shift+1 to 3: keep the current selection as group N (0-based). */
  saveGroup?: (index: number) => void;
  centre?: () => void;
  exchange?: () => void;
  fleet?: () => void;
  escape?: () => void;
  keySheet?: () => void;
  /** Orders on the command card, by its own handler (which refuses while the order is disabled). */
  order?: (key: OrderKey) => void;
}

/** The command card's order keys (tea-race-element-design.md 5.10). */
export type OrderKey = 'o' | 'l' | 's' | 'i' | 'k' | 'p' | 'b' | 'v' | 'h' | 'g' | 'm' | 'x' | 'u';

export interface HotkeyGate {
  /** A modal or handover card is up: nothing fires. */
  blocked: boolean;
  /** It is the viewer's turn: orders keys may fire. */
  myTurn: boolean;
}

export const HOTKEYS: { keys: string; what: string; group: 'Turn' | 'Orders' | 'Ships' | 'View' | 'Panels' }[] = [
  { group: 'Turn', keys: 'R', what: 'Roll for the wind' },
  { group: 'Turn', keys: 'Space', what: 'Roll, or end the turn once rolled' },
  { group: 'Orders', keys: 'O', what: 'Cast off for the port chosen on the chart' },
  { group: 'Orders', keys: 'L', what: 'Load: pick a good (loads at once if only one is offered)' },
  { group: 'Orders', keys: 'S', what: 'Sell: land her cargo on a commission, or sell at the quay' },
  { group: 'Orders', keys: 'I', what: 'Insure her, or close the policy (when the game has underwriters)' },
  { group: 'Orders', keys: 'K', what: 'Crack on for an extra die (when the rule is on)' },
  { group: 'Orders', keys: 'P', what: 'Repair a damaged ship at the quay' },
  { group: 'Orders', keys: 'B', what: 'Buy a ship' },
  { group: 'Orders', keys: 'V', what: 'Plot a voyage of several ports' },
  { group: 'Orders', keys: 'H', what: 'Bid for a berth from the roads (when quays are contested)' },
  { group: 'Orders', keys: 'G', what: 'Guard her: hire an escort on the turn she clears port (with privateers)' },
  { group: 'Orders', keys: 'M', what: 'Take a letter of marque for an armed ship at a quay (with privateers)' },
  { group: 'Orders', keys: 'X', what: 'Raid: raise the flag on a laden rival near her on her leg (with privateers)' },
  { group: 'Orders', keys: 'U', what: 'Store a lot in her warehouse, or take one aboard (with port upgrades)' },
  { group: 'Ships', keys: '] [', what: 'Next ship, previous ship (Tab too, when nothing has focus)' },
  { group: 'Ships', keys: '1 2 3', what: 'Recall saved group 1, 2 or 3; with none saved there, select your first, second or third ship' },
  { group: 'Ships', keys: 'Ctrl+Shift+1 2 3', what: 'Save the selection as group 1, 2 or 3 (Ctrl+1 is the browser\u2019s own tab key)' },
  { group: 'Ships', keys: 'Shift+click', what: 'Add a ship to the selection or drop her; drag a box on the chart to select several' },
  { group: 'View', keys: 'C', what: 'Centre the chart on the selected ship' },
  { group: 'View', keys: 'W A S D', what: 'Pan the chart while it has focus (arrows too)' },
  { group: 'Panels', keys: 'E', what: 'Open or close the exchange' },
  { group: 'Panels', keys: 'F', what: 'Open or close your fleet and orders' },
  { group: 'Panels', keys: 'Esc', what: 'Close the panels, then the group, then clear the course' },
  { group: 'Panels', keys: '?', what: 'Show or hide this sheet' },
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
 * Tab picks the next ship only while nothing has focus (the page itself). The chart's ports and ships
 * are keyboard focus targets, so taking Tab there would trap keyboard users; `]` and `[` are the
 * always-on next and previous ship keys.
 */
function ownsTab(el: Element | null): boolean {
  return !el || el === document.body || el === document.documentElement;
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
      if (e.defaultPrevented) return;
      const { handlers: h, gate: g } = ref.current;
      const active = document.activeElement;
      // Saving a group is the one chord with modifiers (savedGroups.ts says why Ctrl+Shift). Read by
      // the key's position: Shift turns the digit into a symbol. Selection is a view action, so it
      // works on any turn, but never while typing or over a dialog.
      const slot = e.code === 'Digit1' ? 0 : e.code === 'Digit2' ? 1 : e.code === 'Digit3' ? 2 : -1;
      if (slot >= 0 && e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey) {
        if (g.blocked || typing(active) || inDialog(active) || modalOpen() || !h.saveGroup) return;
        h.saveGroup(slot);
        e.preventDefault();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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
        case ']':
          if (h.nextShip) { h.nextShip(1); e.preventDefault(); }
          return;
        case '[':
          if (h.nextShip) { h.nextShip(-1); e.preventDefault(); }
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
        // The chart takes W A S D to pan while it has focus and prevents the default, so S sells
        // only when the chart is not focused (defaultPrevented is checked first, above).
        case 'o':
        case 'l':
        case 's':
        case 'i':
        case 'k':
        case 'p':
        case 'b':
        case 'v':
        case 'h':
        case 'g':
        case 'm':
        case 'x':
        case 'u':
          if (g.myTurn && h.order) { h.order(k); e.preventDefault(); }
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ref]);
}
