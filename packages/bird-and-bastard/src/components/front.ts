/**
 * What has the screen. Several things can want it at once, most of all at a chapter's turn, and one order is held to by all of them:
 *
 *   1. the end: an empty dale, a chapter closed, or the last of them closed. Nothing can be ordered, so nothing else matters
 *   2. the page a chapter opens with, the years between first. Until it is put away the new chapter has not begun
 *   3. the note of the first raid, which is read once, with the alarm above it
 *   4. a question: the pestilence, or one of the chapter's. The clock waits on it. With anybody at the door it waits folded, under the alarm
 *   5. the chapter's page asked for again
 *   6. the reeve's account, which waits for all of these, and for anybody at the door
 *   7. the guided start, the levy lesson, the word that time stands still, and advice: these stand aside for everything above
 *
 * What gives way is not lost. It is there when what was before it has been dealt with.
 */
import { CHAPTERS, tickOf } from '../sim/chapters';
import type { GameState } from '../sim/types';

export type Front = 'lost' | 'end' | 'close' | 'last' | 'opening' | 'raid' | 'pestilence' | 'question' | 'again' | 'account' | null;

export interface Wants {
  /** The end has been read and put away. */
  over: boolean;
  /** The chapter whose opening page has been read. */
  read: number;
  /** The note of the first raid is up. */
  told: boolean;
  /** The chapter's page has been asked for. */
  again: boolean;
  account: boolean;
}

/** A chapter that has not begun to be played: no tick of it has gone by. */
export const unopened = (s: GameState) => !!s.saga && s.status === 'active' && !s.saga.done && s.tick === tickOf(CHAPTERS[s.saga.chapter - 1].from);

export function frontOf(s: GameState, w: Wants): Front {
  if (s.status === 'ended' && !w.over) return s.result === 'lost' ? 'lost' : !s.saga ? 'end' : s.saga.done ? 'last' : 'close';
  if (s.saga && unopened(s) && w.read !== s.saga.chapter) return 'opening';
  if (w.told) return 'raid';
  if (s.chapter.stage === 'warned' && s.chapter.choice === null) return 'pestilence';
  if (s.saga?.ask) return 'question';
  if (w.again && s.saga) return 'again';
  return w.account && s.accounts.length > 0 ? 'account' : null;
}
