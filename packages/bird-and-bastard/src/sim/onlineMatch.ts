/**
 * What the portal keeps of a match between people, and how every browser opens the same match from it (dalegarth-design.md, D11). The portal does not run the match.
 * It keeps the name, the seed (chosen there), the years, the computer's difficulty, who sits where, and what each browser says of how it ended.
 *
 * Seat i of the match on the portal is house i of the valley: Stanley, Pennington, Hudleston, Broughton. The seats nobody takes are the computer's, and one of
 * those may win. Each seat still in reports the winning house its own match came to. When all agree that is the result, and when any two do not it is disputed.
 * Whoever leaves has lost, and when only one is still at the table he has won, here as in the match itself (rivals.ts, `standUp`).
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

function settle(o: BirdOnline): BirdOnline {
  const stayed = o.gone.flatMap((g, i) => (g ? [] : [i]));
  if (stayed.length <= 1) return { ...o, status: 'over', winner: stayed[0] ?? null };
  const said = stayed.map(i => o.reports[i]);
  if (said.some(r => r === null)) return o;
  return said.every(r => r === said[0]) ? { ...o, status: 'over', winner: said[0] } : { ...o, status: 'disputed', winner: null };
}
export function applyBirdOnline(state: unknown, seat: number, action: unknown): unknown {
  const o = state as BirdOnline;
  if (!o || o.kind !== 'bird-online' || o.status !== 'playing' || !Number.isInteger(seat) || seat < 0 || seat >= o.names.length || o.gone[seat]) return state;
  const a = action as { type?: unknown; winner?: unknown } | null;
  if (!a || typeof a !== 'object') return state;
  if (a.type === 'concede') return settle({ ...o, gone: o.gone.map((g, i) => g || i === seat) });
  if (a.type !== 'report' || !Number.isInteger(a.winner) || (a.winner as number) < SHARED || (a.winner as number) > 3 || o.reports[seat] !== null) return state;
  return settle({ ...o, reports: o.reports.map((r, i) => (i === seat ? (a.winner as number) : r)) });
}
export const finishedBirdOnline = (state: unknown): boolean => (state as BirdOnline).status !== 'playing';
export const retireBirdOnline = (state: unknown, seat: number): unknown => applyBirdOnline(state, seat, { type: 'concede' });
export const titleBirdOnline = (state: unknown): string => (state as BirdOnline).name;
