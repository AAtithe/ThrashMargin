/**
 * What the rest of the rules ask about whoever sits in the houses' seats. In every game but Rivals there is one person and he has house 0, and
 * each of these gives the answer it always was. Rivals itself is behind rivals.ts.
 */
import type { MatchYears } from './rivalstypes';
import type { GameAction, GameState, Kind, Report, Side, Stock, Tally } from './types';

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

// ---------------------------------------------------------------------------------------------
// Reading a save, and what is an order.

export const MATCH_YEARS: readonly Exclude<MatchYears, 0>[] = [8, 14, 20];
const whole = (n: unknown): boolean => typeof n === 'number' && Number.isSafeInteger(n);
const house = (n: unknown): boolean => whole(n) && (n as number) >= 0 && (n as number) < 4;
/** Whether the match in a save is one, and whole. A save damaged here would open, and then fall over. */
export function matchShape(s: GameState): boolean {
  const v = s.rivals!;
  if (!MATCH_YEARS.includes(s.setup.rivals as 8) || typeof v !== 'object' || !Array.isArray(v.seats) || v.seats.length !== 4 || !whole(v.next) || typeof v.table !== 'boolean') return false;
  if (![v.bargains, v.truces, v.weddings, v.feuds, v.leases, v.suits, v.told, v.post].every(Array.isArray)) return false;
  if (!v.seats.every((x, i) => x && typeof x.name === 'string' && typeof x.person === 'boolean' && typeof x.left === 'boolean' && typeof x.failed === 'boolean' && !!x.memo && typeof x.memo === 'object' && (i === s.seat ? x.own === null : !!x.own && whole(x.own.standing) && Array.isArray(x.own.reports) && !!x.own.gained))) return false;
  if (!Array.isArray(v.heard) || v.heard.length !== 4 || !v.heard.every(whole)) return false;
  if (!v.bargains.every(b => b && house(b.from) && house(b.to) && whole(b.id) && whole(b.until) && !!b.gives && !!b.asks && Array.isArray(b.gives.goods) && Array.isArray(b.asks.goods))) return false;
  return [...v.truces, ...v.weddings].every(x => x && house(x.a) && house(x.b) && whole(x.until)) && v.feuds.every(f => f && house(f.of) && house(f.house) && !!f.done && !!f.had) && (v.half === null || house(v.half.house)) && (v.over === null || Array.isArray(v.over.shared));
}

/** Orders there are in a match. The chapters', the field's and the pestilence's are not among them. */
const NOT_HERE: readonly string[] = ['CONTINUE', 'TURN', 'CHOOSE', 'ANSWER', 'SCHOOL', 'MUSTER', 'MARCH', 'FIELD', 'FIGHT', 'HAND_OVER', 'LEAVE', 'CODA'];
export const matchOrder = (a: GameAction): boolean => !NOT_HERE.includes(a.type);

const BARGAINS: readonly string[] = ['OFFER', 'TAKE', 'REFUSE', 'WITHDRAW', 'BREAK'];
export type BargainOrder = Extract<GameAction, { type: 'OFFER' | 'TAKE' | 'REFUSE' | 'WITHDRAW' | 'BREAK' }>;
export const isBargainOrder = (a: GameAction): a is BargainOrder => BARGAINS.includes(a.type);
