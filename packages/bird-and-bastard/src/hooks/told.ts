/** What this device has told of each dale already: how the house came out of Bosworth, and who has headed it. */
import { getStoredUser } from '../lib/portalAuth';
import { yearOf } from '../sim/rules';
import type { GameState } from '../sim/types';

const READ = 'bird_ended';
const reads = (): string[] => { try { const v = JSON.parse(localStorage.getItem(READ) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
/** Whether this device has shown a house its ending. */
export const endingRead = (id: string): boolean => reads().includes(id);
export function readEnding(id: string): void {
  try { localStorage.setItem(READ, JSON.stringify([...reads().filter(x => x !== id), id].slice(-60))); } catch { /* private mode: it is told again on opening the dale */ }
}

const KEY = 'bird_heads';
function kept(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
/** How many heads there have been that the player knows of. Where this device has kept no count, a man who has headed the house for a year is no news. */
export function headsRead(s: GameState): number {
  if (!s.family) return 0;
  const n = s.family.heads.length;
  const had = kept()[s.id];
  if (typeof had === 'number' && had >= 1 && had <= n) return had;
  return n > 1 && s.family.heads[n - 1].from === yearOf(s.tick) ? n - 1 : n;
}
export function readHeads(id: string, n: number): void {
  const all = kept();
  delete all[id];
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...Object.entries(all), [id, n]].slice(-60)))); } catch { /* private mode: it may be told again on opening the dale */ }
}

/** Accounts on this device that have been offered the first match's guide (components/MatchTour.tsx). */
const MATCH = 'bird_match_tour';
const guided = (): string[] => { try { const v = JSON.parse(localStorage.getItem(MATCH) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const me = (): string => getStoredUser()?.userId ?? '';
export const matchRead = (): boolean => guided().includes(me());
export function readMatch(): void {
  try { localStorage.setItem(MATCH, JSON.stringify([...new Set([...guided(), me()])].slice(-20))); } catch { /* private mode: it is offered again */ }
}
