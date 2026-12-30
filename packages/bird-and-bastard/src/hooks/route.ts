/**
 * Where the player is: at the list of dales, in one of them, or at a table of people. Three addresses are all there are, and the library the other games find theirs with
 * is seventeen thousand bytes of script that everybody would fetch before the first screen of play.
 */
import { useCallback, useSyncExternalStore } from 'react';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
const movers = new Set<() => void>();
const watch = (f: () => void) => {
  movers.add(f);
  window.addEventListener('popstate', f);
  return () => { movers.delete(f); window.removeEventListener('popstate', f); };
};
const here = () => window.location.pathname;

/** The dale the address names, or null at the list. An address that means nothing is the list. */
function daleAt(path: string, what: 'game' | 'online'): string | null {
  const m = /^\/(game|online)\/([^/]+)\/?$/.exec(path.startsWith(`${BASE}/`) ? path.slice(BASE.length) : path);
  try { return m && m[1] === what ? decodeURIComponent(m[2]) : null; } catch { return null; }
}
export const useDale = (): string | null => daleAt(useSyncExternalStore(watch, here), 'game');
/** The match between people the address names (pages/OnlineTable.tsx), or null. */
export const useTable = (): string | null => daleAt(useSyncExternalStore(watch, here), 'online');

/** Go to an address of the game's own. `replace` leaves the one before it out of the browser's history. */
export function useNavigate(): (to: string, how?: { replace?: boolean }) => void {
  return useCallback((to, how) => {
    if (BASE + to === here()) return;
    window.history[how?.replace ? 'replaceState' : 'pushState'](null, '', BASE + to);
    movers.forEach(f => f());
  }, []);
}

const KEY = 'bird_wanted';
/** The dale or the table (`game/...`, `online/...`) somebody signed out came for by its address, so that signing in leads to it. Without an argument, which it was. */
export function wanted(id?: string | null): string | null {
  try {
    if (id) sessionStorage.setItem(KEY, id); else if (id === null) sessionStorage.removeItem(KEY);
    return sessionStorage.getItem(KEY);
  } catch { return null; }
}
