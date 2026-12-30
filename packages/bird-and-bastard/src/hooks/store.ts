/** Putting a dale into this browser's own storage. The lobby fetches this, and the rules with it, only to begin one here. */
import { packState } from '../sim/pack';
import { createInitialState } from '../sim/state';
import { yearOf } from '../sim/rules';
import { INDEX_KEY, readIndex, stateKey, type SaveMeta } from './dalelist';
import type { GameState } from '../sim/types';
import { mustering } from '../sim/abroad';
import { chapterWord } from '../sim/chapters';
import { landing } from '../sim/pielbase';
import { markName } from './chapterNote';

export { createInitialState };

/** What a dale was left in the middle of: the first thing somebody coming back wants to know. */
const leftAt = (s: GameState): string | null => (!s.saga || s.saga.done || s.status === 'ended' ? null : s.field ? (s.field.won === null ? 'a battle waits' : 'its battle is over') : s.march ? 'your men are on the road' : mustering(s) ? 'the muster waits' : landing(s) ? 'an army has landed' : s.saga.ask ? 'a question waits' : null);
/** Its chapter, and that, as they are written after its name for the list of dales. */
function noteOf(s: GameState): string | null {
  const c = chapterWord(s);
  const l = c && leftAt(s);
  return l ? `${c}; ${l}` : c;
}

/** A dale as it is saved, here or on the account: packed, and with its chapter after its name (chapterNote.ts). */
export const savedForm = (s: GameState) => ({ ...packState(s), name: markName(s.name, noteOf(s)) });

const statusOf = (s: GameState) => (s.status !== 'ended' ? 'active' : s.result === 'lost' ? 'defeated' : 'victory');

export function writeSave(s: GameState): boolean {
  try {
    localStorage.setItem(stateKey(s.id), JSON.stringify(savedForm(s)));
    const meta: SaveMeta = { id: s.id, name: markName(s.name, noteOf(s)), turn: yearOf(s.tick), status: statusOf(s), savedAt: Date.now() };
    localStorage.setItem(INDEX_KEY, JSON.stringify([meta, ...readIndex().filter(m => m.id !== s.id)].slice(0, 50)));
    return true;
  } catch {
    return false; // storage full or private mode: play continues unsaved
  }
}
