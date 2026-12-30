/**
 * What the portal keeps of a match between people, and how every browser opens the same match from it (dalegarth-design.md, D11). The portal does not run the match.
 * It keeps the name, the seed (chosen there), the years, the computer's difficulty, who sits where, and what each browser says of how it ended.
 *
 * Seat i of the match on the portal is house i of the valley: Stanley, Pennington, Hudleston, Broughton. The seats nobody takes are the computer's, and one of
 * those may win. Each seat still in reports the winning house its own match came to. When all agree that is the result, and when any two do not it is disputed.
 * Whoever leaves has lost. The last one at the table has not won by being the last: his own match says how it ended (rivals.ts, `standUp`), and that is waited for.
 * A house that is gone (`out`) is waited for by nobody, and its player may look on or go as he likes.
 *
 * Pure. What is not an action, or not this seat's to do, gives the same object back.
 */
import { MATCH_YEARS, endsAt } from './online';
import { PRESETS } from './rules';
import { createInitialState } from './state';
import type { MatchYears } from './rivalstypes';
import type { Difficulty, GameState } from './types';

/** Away this long while the others wait, and the relay closes a seat out. */
export const CLOSE_OUT_MS = 5 * 60_000;
export const SEATS_LEAST = 2;
export const SEATS_MOST = 4;
/** The winner reported when it is shared, or nobody's. */
export const SHARED = -1;

export interface BirdOnline {
  kind: 'bird-online';
  name: string;
  seed: string;
  years: Exclude<MatchYears, 0>;
  /** How good the computer is in the seats nobody took. */
  difficulty: Difficulty;
  names: string[];
  /** The winning house each browser reported, SHARED, or null while it has not. */
  reports: (number | null)[];
  gone: boolean[];
  /** Seats whose house is gone: absent until there is one. */
  out?: boolean[];
  status: 'playing' | 'over' | 'disputed';
  /** The winning house, which may be one of the computer's, or SHARED; null while it is played, and when it is disputed. */
  winner: number | null;
}
/** The settings somebody asked for, or null when they are not settings: for the portal, before a match is made. */
export function matchSettings(raw: unknown): Pick<BirdOnline, 'years' | 'difficulty'> | null {
  const r = (raw ?? {}) as { years?: unknown; difficulty?: unknown };
  const years = r.years ?? 14;
  const difficulty = r.difficulty ?? 'fair';
  return (MATCH_YEARS as readonly unknown[]).includes(years) && (difficulty === 'gentle' || difficulty === 'fair' || difficulty === 'hard') ? { years: years as BirdOnline['years'], difficulty } : null;
}
export const newBirdOnline = (name: string, seed: string, names: string[], x: Pick<BirdOnline, 'years' | 'difficulty'>): BirdOnline => ({
  kind: 'bird-online', name, seed, years: x.years, difficulty: x.difficulty, names, reports: names.map(() => null), gone: names.map(() => false), status: 'playing', winner: null,
});
/** The match every browser opens: the same seed, made at time 0, with the same people in the same seats. */
export const openingMatch = (o: BirdOnline, matchId: string): GameState => createInitialState(`online-${matchId}`, o.name, { seed: o.seed, createdAt: 0, people: o.names, setup: { ...PRESETS.rivals.setup, rivals: o.years, difficulty: o.difficulty } });
/** What a browser reports once its match is over: the winning house, or SHARED. Null while it is played. */
export const reportOf = (s: GameState): number | null => s.rivals?.over ? s.rivals.over.winner : null;
/** The tick a match can last to: for whoever asks how long the relay must keep it. */
export const lastTick = (o: Pick<BirdOnline, 'years'>): number => endsAt(o.years);

/** A match with somebody's word on it that nobody has touched for so long is settled on the words there are. */
export const LAPSE_MS = 7 * 24 * 3600_000;
const isOut = (o: BirdOnline, i: number): boolean => !!o.out?.[i];
const agreed = (o: BirdOnline, said: (number | null)[]): BirdOnline =>
  said.every(r => r === said[0]) ? { ...o, status: 'over', winner: said[0] } : { ...o, status: 'disputed', winner: null };
/** Settled when every seat still playing has said how it ended. Where none is, whoever looked on to the end has the word; where nobody is at the table at all, nobody has won. */
function settle(o: BirdOnline): BirdOnline {
  const at = o.names.flatMap((_, i) => (o.gone[i] ? [] : [i]));
  const playing = at.filter(i => !isOut(o, i));
  if (!at.length) return { ...o, status: 'over', winner: null };
  if (playing.length) { const words = playing.map(i => o.reports[i]); return words.some(r => r === null) ? o : agreed(o, words); }
  const word = at.map(i => o.reports[i]).find(r => r !== null);
  return word === undefined ? o : { ...o, status: 'over', winner: word };
}
const mark = (l: readonly boolean[] | undefined, o: BirdOnline, seat: number): boolean[] => o.names.map((_, i) => !!l?.[i] || i === seat);
export function applyBirdOnline(state: unknown, seat: number, action: unknown): unknown {
  const o = state as BirdOnline;
  if (!o || o.kind !== 'bird-online' || o.status !== 'playing' || !Number.isInteger(seat) || seat < 0 || seat >= o.names.length || o.gone[seat]) return state;
  const a = action as { type?: unknown; winner?: unknown } | null;
  if (!a || typeof a !== 'object') return state;
  // Whoever has said how it ended has seen it through: he cannot leave it afterwards, nor be put out of it, and his word stands.
  if (a.type === 'concede') return o.reports[seat] === null ? settle({ ...o, gone: mark(o.gone, o, seat) }) : state;
  if (a.type === 'out') return isOut(o, seat) || o.reports[seat] !== null ? state : settle({ ...o, out: mark(o.out, o, seat) });
  if (a.type !== 'report' || !Number.isInteger(a.winner) || (a.winner as number) < SHARED || (a.winner as number) > 3 || o.reports[seat] !== null) return state;
  return settle({ ...o, reports: o.reports.map((r, i) => (i === seat ? (a.winner as number) : r)) });
}
/** The seats nobody waits for: those that have said how it ended, and those whose house is gone. */
export const idleBirdOnline = (state: unknown): number[] => { const o = state as BirdOnline; return o.names.flatMap((_, i) => (!o.gone[i] && (o.reports[i] !== null || isOut(o, i)) ? [i] : [])); };
/** Where somebody has said how it ended and the others never did: settled on what was said, after LAPSE_MS untouched. With nobody's word there is nothing to settle, and it waits. */
export function lapseBirdOnline(state: unknown, idleMs: number): unknown {
  const o = state as BirdOnline;
  if (o.kind !== 'bird-online' || o.status !== 'playing' || idleMs < LAPSE_MS) return state;
  const words = o.reports.filter((r, i) => r !== null && !o.gone[i] && !isOut(o, i));
  return words.length ? agreed(o, words) : state;
}
export const finishedBirdOnline = (state: unknown): boolean => (state as BirdOnline).status !== 'playing';
export const retireBirdOnline = (state: unknown, seat: number): unknown => applyBirdOnline(state, seat, { type: 'concede' });
export const titleBirdOnline = (state: unknown): string => (state as BirdOnline).name;
