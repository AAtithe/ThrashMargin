/**
 * The years nobody plays (dalegarth-design.md §5). A pure function of the closing state and the policy: what carries over,
 * what decays, who dies, and a line and a figure for each in the chronicle. Every load and penny goes through the books.
 */
import { CHAPTERS, openChapter, tickOf } from './chapters';
import type { GameState, Policy } from './types';

export const POLICIES: Record<Policy, { label: string; does: string }> = {
  plant: { label: 'Plant', does: 'More households, less silver.' }, save: { label: 'Save', does: 'More silver, fewer repairs.' }, arm: { label: 'Arm', does: 'Better kit, slower growth.' },
};
/** Everything counted from a tick, moved on by so many ticks: work in hand goes on where it stood. */
export function moveClock(_s: GameState, _by: number): void { /* D8 */ }
/** From a closed chapter to the first tick of the next. On a draft. */
export function passYears(s: GameState, policy: Policy): void {
  const next = CHAPTERS[s.saga!.chapter];
  const at = tickOf(next.from);
  s.saga!.tale = { from: CHAPTERS[s.saga!.chapter - 1].to, to: next.from, policy, lines: [], figures: [] };
  moveClock(s, at - s.tick);
  s.tick = at;
  s.status = 'active';
  s.result = null;
  openChapter(s, next.no);
}
