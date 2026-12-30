/**
 * What the rest of the rules ask about whoever sits in the houses' seats. In every game but Rivals there is one person and he has house 0, and
 * each of these gives the answer it always was. Rivals itself is behind rivals.ts.
 */
import type { GameState, Kind, Report, Side, Stock, Tally } from './types';

/**
 * What each of the four houses of a match begins with, whatever the difficulty: a township, so that land, law and arms are open to it from the first, and a
 * match of eight years is about them.
 */
export const MATCH_START: { silver: number; stock: Partial<Stock>; homes: number; also: readonly Kind[] } = {
  silver: 960, stock: { timber: 24, boards: 28, stone: 28, oats: 24, bread: 30, fish: 6, peat: 24, tools: 1, arms: 2 }, homes: 12,
  also: ['mill', 'bakehouse', 'woodcutter', 'sawpit', 'chapel', 'farm', 'peat', 'quarry'],
};

/** Whether a person gives a house's orders, and is told what befalls it. */
export const played = (s: GameState, side: Side): boolean => (s.rivals ? side >= 0 && s.rivals.seats[side].person : side === 0);
/** The houses that people play. */
export const people = (s: GameState): number[] => (s.rivals ? s.rivals.seats.flatMap((x, i) => (x.person ? [i] : [])) : [0]);
/** News for whoever plays a house: yours at once, and anybody else's when the look or the order is done (rivals.ts, `deliver`). */
export function sayTo(s: GameState, to: Side, text: string, tone: Report['tone'] = 'plain', node: number | null = null): void {
  if (!played(s, to)) return;
  if (to > 0) { s.rivals!.post.push({ to, node, text, tone }); return; }
  s.news.push({ tick: s.tick, text, tone });
  if (s.news.length > 40) s.news.splice(0, s.news.length - 40);
  if (node === null) return;
  s.war!.reports.push({ tick: s.tick, node, text, tone });
  if (s.war!.reports.length > 12) s.war!.reports.shift();
}
/** The count of what one house has done to another, where there is a feud between them. */
export function tallyOf(s: GameState, by: Side, to: Side): Tally | undefined {
  if (by === 0) return s.war!.feuds.find(f => f.house === to)?.done;
  if (to === 0) return s.war!.feuds.find(f => f.house === by)?.had;
  const f = s.rivals?.feuds.find(x => (x.of === by && x.house === to) || (x.of === to && x.house === by));
  return f && (f.of === by ? f.done : f.had);
}
