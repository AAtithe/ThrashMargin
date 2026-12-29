/**
 * What the account would not take, or was never asked to: kept in this browser until it does. It is put back when the dale is opened again, but
 * only over the very save it was played on from. If anything has been saved since, from here or elsewhere, that is the later and this is let go.
 */
import type { GameState } from '../sim/types';

const key = (id: string) => `bird_unsaved_${id}`;
/** A dale at a moment, in a line: enough to know whether two are the same one. */
export const momentOf = (s: GameState): string => [s.tick, s.orders, s.saga?.chapter ?? 0, s.march?.day ?? '', s.field ? `${s.field.id}/${s.field.tick}` : '', s.status].join('/');

export function holdBack(id: string, from: string, state: unknown): boolean {
  try {
    localStorage.setItem(key(id), JSON.stringify({ from, state }));
    return true;
  } catch {
    letGo(id); // Half a dale from an earlier moment is no use beside a later one.
    return false;
  }
}
export function letGo(id: string): void {
  try { localStorage.removeItem(key(id)); } catch { /* private mode: there is nothing there */ }
}
/** What was kept back of this dale, if it goes on from the save the account has. */
export function heldBack(id: string, saved: GameState): unknown {
  try {
    const v = JSON.parse(localStorage.getItem(key(id)) || 'null');
    if (!v) return null;
    if (v.from === momentOf(saved)) return v.state;
    letGo(id);
  } catch {
    letGo(id);
  }
  return null;
}

/** Set when the screen has fallen over. Nothing is saved after it: what made it fall may be in the dale by now, and the save before it is sound. */
let fallen = false;
export const fell = (yes: boolean): void => { fallen = yes; };
export const hasFallen = (): boolean => fallen;
