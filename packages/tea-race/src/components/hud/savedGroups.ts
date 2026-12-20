/**
 * Saved groups (tea-race-element-design.md 7.1): Ctrl+Shift+1 to 3 keeps the current selection in a
 * slot; 1 to 3 brings it back (or, with the slot empty, selects your first, second or third ship, as
 * the keys always did).
 *
 * Why Ctrl+Shift and not Ctrl: Ctrl+1 to 3 (Cmd on a Mac) is the browser's own "go to tab N" in
 * Chrome, Edge, Firefox and Safari, and a page cannot take it back, so the plain chord would switch
 * tabs under the player. Ctrl+Shift+digit is free in all four. The key is read by its position
 * (`KeyboardEvent.code`, Digit1 to Digit3), because Shift turns the character into "!", "@" or "£".
 *
 * Client-side intent, kept in this browser: `tea_race_groups_<game id>` as
 * { [captainId]: [slot1, slot2, slot3] }, each slot a list of ship ids or null. Per captain, so a
 * hot-seat table's players never recall each other's groups. A ship sold or lost drops out on recall.
 */
import { useCallback, useEffect, useState } from 'react';

export const GROUP_SLOTS = 3;
type Slots = (string[] | null)[];
type Store = Record<string, Slots>;

const keyFor = (gameId: string | undefined) => `tea_race_groups_${gameId ?? 'none'}`;

function load(gameId: string | undefined): Store {
  if (!gameId) return {};
  try {
    const raw = JSON.parse(localStorage.getItem(keyFor(gameId)) ?? '{}');
    if (!raw || typeof raw !== 'object') return {};
    const out: Store = {};
    for (const [cap, slots] of Object.entries(raw)) {
      if (!Array.isArray(slots)) continue;
      out[cap] = Array.from({ length: GROUP_SLOTS }, (_, i) => {
        const s = slots[i];
        return Array.isArray(s) && s.every(x => typeof x === 'string') && s.length > 0 ? (s as string[]) : null;
      });
    }
    return out;
  } catch {
    return {};
  }
}

function save(gameId: string | undefined, store: Store) {
  if (!gameId) return;
  try {
    const kept = Object.fromEntries(Object.entries(store).filter(([, s]) => s.some(Boolean)));
    if (Object.keys(kept).length === 0) localStorage.removeItem(keyFor(gameId));
    else localStorage.setItem(keyFor(gameId), JSON.stringify(kept));
  } catch {
    // Blocked storage: the groups last as long as the page.
  }
}

export function useSavedGroups(gameId: string | undefined, captainId: string | null) {
  const [store, setStore] = useState<Store>(() => load(gameId));
  useEffect(() => setStore(load(gameId)), [gameId]);
  const slots: Slots = (captainId && store[captainId]) || EMPTY;

  /** Keep `ids` in slot `n` (0-based); an empty list clears it. */
  const setSlot = useCallback(
    (n: number, ids: string[]) => {
      if (!captainId || n < 0 || n >= GROUP_SLOTS) return;
      setStore(prev => {
        const mine = [...(prev[captainId] ?? EMPTY)];
        mine[n] = ids.length ? [...ids] : null;
        const next = { ...prev, [captainId]: mine };
        save(gameId, next);
        return next;
      });
    },
    [gameId, captainId],
  );

  return { slots, setSlot };
}

const EMPTY: Slots = Array.from({ length: GROUP_SLOTS }, () => null);

export type GroupSlotsState = ReturnType<typeof useSavedGroups>;
