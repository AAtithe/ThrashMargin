/**
 * What has the screen. Several things can want it at once, most of all at a chapter's turn, and one order is held to by all of them:
 *
 *   0. a field. While there is one nothing else is going on: it has the whole window, brief and reckoning and all, and the dale is not drawn under it
 *   1. an empty dale, and then a death at the head of the house, and who follows. It fell before whatever else is waiting, and what is asked next is asked of the new man.
 *      With anybody at the door it waits, unless the chapter is over
 *   2. the end: a chapter closed, or the last of them closed. Nothing can be ordered, so nothing else matters
 *   3. the page a chapter opens with, the years between first. Until it is put away the new chapter has not begun
 *      What Bosworth meant for the house comes here too, once, straight off the field or when it has been heard of
 *   4. the note of the first raid, which is read once, with the alarm above it
 *   5. a question: the pestilence, or one of the chapter's. The clock waits on it. With anybody at the door it waits folded, under the alarm, but not on the road, where nothing can be done about it
 *   6. the muster, which waits as a question does, and can be folded as one can; and then the road, a page to two days. A letter that comes on the road
 *      is a question, and so is read before they walk on
 *      The landing of 1487 is the muster's fellow: it waits and folds in the same way
 *   7. the chapter's page asked for again
 *   8. the reeve's account, which waits for all of these, and for anybody at the door
 *   In Rivals there are no chapters: its last page comes first of all, then the note of the first raid, then the reeve's account. At a table of people
 *   the way out, and a match that cannot go on, come before those, and the clock stops for none of them.
 *   9. the guided start, the levy lesson, the word that time stands still, and advice: these stand aside for everything above
 *
 * What gives way is not lost. It is there when what was before it has been dealt with.
 */
import { mustering } from '../sim/abroad';
import { landing } from '../sim/pielbase';
import { CHAPTERS, startOf } from '../sim/chapters';
import type { GameState } from '../sim/types';

export type Front = 'field' | 'lost' | 'succession' | 'end' | 'close' | 'last' | 'opening' | 'raid' | 'pestilence' | 'question' | 'muster' | 'landing' | 'march' | 'ending' | 'again' | 'account' | 'table' | 'match' | null;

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
  /** Bosworth has been fought, and the player has not been told what it means for the house. */
  fought: boolean;
  /** Somebody heads the house whom the player has not been told of. */
  dead: boolean;
  /** Something of the table of people has the screen: the way out, or a match that cannot go on. */
  table?: boolean;
}

/** A chapter that has not begun to be played: no tick of it has gone by. */
export const unopened = (s: GameState) => !!s.saga && s.status === 'active' && !s.saga.done && s.tick === (s.saga.coda?.from ?? startOf(CHAPTERS[s.saga.chapter - 1]));

export function frontOf(s: GameState, w: Wants): Front {
  if (w.table) return 'table';
  if (s.rivals) return s.status === 'ended' && !w.over ? 'match' : w.told ? 'raid' : w.account && s.accounts.length > 0 ? 'account' : null;
  if (s.field) return 'field';
  if (s.status === 'ended' && s.result === 'lost' && !w.over) return 'lost';
  if (w.dead && !unopened(s)) return 'succession';
  if (s.status === 'ended' && s.result !== 'lost' && !w.over) return !s.saga ? 'end' : s.saga.done ? 'last' : 'close';
  if (s.saga && unopened(s) && w.read !== s.saga.chapter) return 'opening';
  if (w.fought) return 'ending';
  if (w.told) return 'raid';
  if (s.chapter.stage === 'warned' && s.chapter.choice === null) return 'pestilence';
  if (s.saga?.ask) return 'question';
  if (mustering(s)) return 'muster';
  if (landing(s)) return 'landing';
  if (s.march) return 'march';
  if (w.again && s.saga) return 'again';
  return w.account && s.accounts.length > 0 ? 'account' : null;
}
