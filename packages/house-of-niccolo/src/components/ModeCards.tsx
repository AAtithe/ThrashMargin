/**
 * The cards the ways to play add (sim/modes.ts): Story's teaching card when a part of the house
 * opens, and free play's card when the goal is met. Both are drawn on the charter scroll every
 * other card uses, and both stay mounted under the other cards (`hidden`, returned after every hook)
 * so a chapter card or the menu opening over them does not lose them.
 *
 * What each save has been shown is remembered in this browser, as the introduction is:
 * `hn_taught_<id>` (the systems whose card was shown) and `hn_goal_<id>` (the goal card).
 */
import { useEffect, useRef } from 'react';
import { CHAPTERS, formatDate } from '../sim/content';
import { SYSTEM, systemsOpenedAt, unlockChapter, type GoalStatus } from '../sim/modes';
import type { GameState, SystemId } from '../sim/types';
import { Scroll } from './Reports';
import { Stat, d } from './ui';

const taughtKey = (id: string) => `hn_taught_${id}`;
const goalKey = (id: string) => `hn_goal_${id}`;

/**
 * The systems this browser has shown a Story save's card for. A save never opened here before starts
 * with everything that opened before its current chapter (and the first chapter's, which the
 * introduction covers), so a long game opened on a new machine is not a queue of old lessons; what
 * the current chapter opened is still taught.
 */
export function readTaught(s: GameState): SystemId[] {
  try {
    const v = JSON.parse(localStorage.getItem(taughtKey(s.id)) ?? 'null');
    if (Array.isArray(v)) return v.filter((x): x is SystemId => typeof x === 'string' && x in SYSTEM);
  } catch { /* fall through */ }
  const known = [...systemsOpenedAt(0), ...(s.story?.open ?? []).filter(id => unlockChapter(id) < s.chapter.index)];
  const list = [...new Set(known)];
  writeTaught(s.id, list);
  return list;
}

export function writeTaught(id: string, list: SystemId[]): void {
  try { localStorage.setItem(taughtKey(id), JSON.stringify(list)); } catch { /* private mode: shown again next time */ }
}

export function goalSeen(id: string): boolean {
  try { return localStorage.getItem(goalKey(id)) === '1'; } catch { return true; }
}

export function markGoalSeen(id: string): void {
  try { localStorage.setItem(goalKey(id), '1'); } catch { /* private mode */ }
}

/** Story: a part of the house has just opened. Its name, what it is for, and a way to find it. */
export function TeachCard({ id, hidden, onShow, onClose }: {
  id: SystemId;
  hidden: boolean;
  /** Take the player to the control the system is about. */
  onShow: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!hidden) ref.current?.focus({ preventScroll: true }); }, [hidden, id]);
  if (hidden) return null;
  const def = SYSTEM[id];
  const ch = CHAPTERS[def.chapter];
  return (
    <Scroll title={def.name} kicker={`Open to your house · Chapter ${ch.index + 1}, ${ch.title}`} onEscape={onClose}
      foot={
        <span className="hn-row" style={{ gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="kit-btn kit-btn--quiet nr-btn" onClick={onClose}>Carry on</button>
          <button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" data-teach={id} onClick={onShow}>Show me</button>
        </span>
      }>
      <div data-teach-card={id}>
        <p className="hn-teach-blurb">{def.blurb}</p>
        <p>{def.teach}</p>
      </div>
    </Scroll>
  );
}

const PLACE = ['first', 'second', 'third', 'fourth', 'fifth'];

/** Free play: the goal is met. The game plays on to 1484 for the final ledger. */
export function GoalCard({ g, hidden, onClose }: { g: GoalStatus; hidden: boolean; onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!hidden) ref.current?.focus({ preventScroll: true }); }, [hidden]);
  if (hidden) return null;
  return (
    <Scroll title="The goal is met" kicker="Free play" onEscape={onClose}
      foot={<button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" data-goal-card="" onClick={onClose}>Play on</button>}>
      <p className="hn-ledger-place">
        {g.metDay !== null ? `On ${formatDate(g.metDay)} ` : ''}the house reached what you set it: {g.text.replace(/^The goal: /, '').replace(/\.$/, '')}.
      </p>
      <div className="hn-card" style={{ margin: '0.4rem 0 0.8rem' }}>
        <Stat label="Net worth" icon="worth" value={d(g.worth)} tone="good" />
        <Stat label="Your place" icon="standing" value={`${PLACE[g.place - 1]} of five`} />
      </div>
      <p>The world goes on. Play on to the first day of 1484 for the final chronicle, and see how far past the mark the house can climb.</p>
    </Scroll>
  );
}
