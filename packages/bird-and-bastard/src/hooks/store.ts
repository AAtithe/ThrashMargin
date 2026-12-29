/** Putting a dale into this browser's own storage. The lobby fetches this, and the rules with it, only to begin one here. */
import { packState } from '../sim/pack';
import { createInitialState } from '../sim/state';
import { yearOf } from '../sim/rules';
import { INDEX_KEY, readIndex, stateKey, type SaveMeta } from './dalelist';
import type { GameState } from '../sim/types';

export { createInitialState };

const statusOf = (s: GameState) => (s.status !== 'ended' ? 'active' : s.result === 'lost' ? 'defeated' : 'victory');

export function writeSave(s: GameState): boolean {
  try {
    localStorage.setItem(stateKey(s.id), JSON.stringify(packState(s)));
    const meta: SaveMeta = { id: s.id, name: s.name, turn: yearOf(s.tick), status: statusOf(s), savedAt: Date.now() };
    localStorage.setItem(INDEX_KEY, JSON.stringify([meta, ...readIndex().filter(m => m.id !== s.id)].slice(0, 50)));
    return true;
  } catch {
    return false; // storage full or private mode: play continues unsaved
  }
}
