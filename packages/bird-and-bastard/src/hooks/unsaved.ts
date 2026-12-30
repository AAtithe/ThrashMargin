/**
 * What the account has not been seen to take: kept in this browser until it is. It is put back when the dale is opened again, but only over the
 * very save it was played on from, or over one of those sent from here whose answer never came. If anything else has been saved since, that is the
 * later, and this is let go. Each account's is its own: two people may use one computer, and signing out does not take it away, for whoever signs
 * in again goes on from it.
 */
import type { GameState } from '../sim/types';
import { getStoredUser } from '../lib/portalAuth';

export interface Held {
  /** Which open dale put it here: another tab's is not this one's to take away. */
  by: string;
  /** The mark of the save it goes on from, and of everything sent since that may have arrived. */
  from: string;
  sent: string[];
  state: unknown;
  /** It was opened and could not be drawn. It is not put back a second time. */
  broke?: true;
}
export const whose = (): string => String(getStoredUser()?.userId ?? '');
const key = (id: string, user: string) => `bird_unsaved_${user}_${id}`;
/** What tells one save from another: the stamp it was sent with. A save from before there were stamps goes by where the dale stood. */
export const markOf = (raw: unknown, s: GameState): string => {
  const stamp = (raw as { stamp?: unknown } | null)?.stamp;
  return typeof stamp === 'string' ? stamp : [s.tick, s.orders, s.saga?.chapter ?? 0, s.march?.day ?? '', s.field ? `${s.field.id}/${s.field.tick}` : '', s.status].join('/');
};

export function holdBack(id: string, held: Held, user: string): boolean {
  try {
    localStorage.setItem(key(id, user), JSON.stringify(held));
    return true;
  } catch {
    letGo(id, user, held.by); // Half a dale from an earlier moment is no use beside a later one.
    return false;
  }
}
export function heldBack(id: string, user: string): Held | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(id, user)) || 'null');
    return v && typeof v.from === 'string' && Array.isArray(v.sent) && v.state ? v : null;
  } catch {
    return null;
  }
}
/** Let go of what is held, if it was held by this open dale, or whoever held it. */
export function letGo(id: string, user = whose(), by?: string): void {
  try {
    if (by !== undefined && (heldBack(id, user)?.by ?? by) !== by) return;
    localStorage.removeItem(key(id, user));
    localStorage.removeItem(`bird_unsaved_${id}`); // From before it was said whose it was, and so nobody's.
  } catch { /* private mode: there is nothing there */ }
}

/**
 * The screen has fallen over (Fault.tsx). An order is sent before it is drawn, so what made it fall may be in the save by now: whoever keeps the
 * dale is told, and puts the last of it that was drawn where it will be opened from.
 */
let fallen = false;
const keepers = new Set<() => void>();
export const onFall = (f: () => void): (() => void) => { keepers.add(f); return () => { keepers.delete(f); }; };
export const fell = (): void => { if (fallen) return; fallen = true; keepers.forEach(f => { try { f(); } catch { /* the page must still say what happened */ } }); };
export const hasFallen = (): boolean => fallen;
