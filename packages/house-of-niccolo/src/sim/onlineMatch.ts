/**
 * The House of Niccolò online on the portal (multiplayer-scope.md §4.6): what the server keeps for a
 * game between people, and how every browser opens the same game from it.
 *
 * The server does not run the game: it is real time, played in lockstep in the browsers (lockstep.ts)
 * through the relay. The record is small: the game's name and seed (chosen on the server), which rival
 * house each seat after the first plays (seat 0 is the player's house), the players' names, and how it
 * ended, from each browser's report.
 *
 * How it ends: the game runs to the first day of 1484 (or until only one house of a person is left);
 * the house of a person worth the most then has won. A house the Medici break up, the player's included,
 * is out and the others play on (decided with the owner, December 2026). Every seat still in reports the winner its own
 * game reached; when all agree, that is the result, and any two that differ make it disputed. A seat
 * that leaves has lost; with two seats the other has then won at once.
 *
 * Pure: no clock, no dice. An illegal action returns the same object.
 */
import { AI_HOUSES } from './ai';
import { createInitialState } from './state';
import type { AiHouseId, GameState, HouseId } from './types';
import { netWorth } from './world';

/**
 * The owner's rule (December 2026): someone away this long while the others wait is closed out by the relay,
 * their house handed on as if they had left the table, so nobody is left waiting.
 */
export const CLOSE_OUT_MS = 5 * 60_000;

export interface HouseOnline {
  kind: 'house-online';
  name: string;
  seed: string;
  /** The rival house each seat after the first plays, in seat order (seat 0 plays 'player'). */
  people: AiHouseId[];
  names: string[];
  /** The winning seat each browser reported, or null while it has not. */
  reports: (number | null)[];
  gone: boolean[];
  status: 'playing' | 'over' | 'disputed';
  winner: number | null;
}

/** The houses seats play: the player's for seat 0, then the rivals in their own order. */
export function seatHouses(seats: number): HouseId[] {
  return ['player', ...AI_HOUSES.slice(0, Math.max(0, Math.min(3, seats - 1)))];
}

export function newHouseOnline(name: string, seed: string, names: string[]): HouseOnline {
  return {
    kind: 'house-online', name, seed, people: seatHouses(names.length).slice(1) as AiHouseId[], names,
    reports: names.map(() => null), gone: names.map(() => false), status: 'playing', winner: null,
  };
}

/** The game every browser plays: free play, variety on, the same seed, created at time 0, people seated. */
export function openingHouseGame(o: HouseOnline, matchId: string): GameState {
  return createInitialState(`online-${matchId}`, o.names[0] ?? 'Claes', { seed: o.seed, createdAt: 0, mode: 'free', variety: true, goal: { kind: 'richest' }, people: o.people });
}

/**
 * The winning seat of a game that is over, by each browser alike: the seat whose house (of the people,
 * none ruined) is worth the most, the lower seat on a tie. Null while the game runs.
 */
export function houseWinner(s: GameState, o: HouseOnline): number | null {
  const houses = seatHouses(o.names.length);
  // Online the player's ruin no longer ends the game: every ruined house, the player's too, is out.
  const standing = houses.map((h, i) => ({ i, h })).filter(x => !s.ruined?.includes(x.h) && !s.left?.includes(x.h));
  if (s.status !== 'ended' && standing.length > 1) return null;
  if (!standing.length) return null;
  return standing.reduce((a, b) => (netWorth(s, b.h) > netWorth(s, a.h) ? b : a)).i;
}

function settle(o: HouseOnline): HouseOnline {
  if (o.status !== 'playing') return o;
  const stayed = o.gone.flatMap((g, i) => (g ? [] : [i]));
  if (stayed.length === 0) return { ...o, status: 'over', winner: null };
  // One left of two has won: beaten, his game would have been over before the other left. Where the leaver had a word on
  // how it ended, true or false, it is this seat's own that settles it.
  if (o.names.length === 2 && stayed.length === 1) {
    const word = o.reports[stayed[0]];
    return word === null && o.reports.some(r => r !== null) ? o : { ...o, status: 'over', winner: word ?? stayed[0] };
  }
  const reports = stayed.map(i => o.reports[i]);
  if (reports.some(r => r === null)) return o;
  return reports.every(r => r === reports[0]) ? { ...o, status: 'over', winner: reports[0] } : { ...o, status: 'disputed', winner: null };
}

/** A seat's action: the winner its game reached, or leaving (losing). */
export function applyHouseOnline(state: unknown, seat: number, action: unknown): unknown {
  const o = state as HouseOnline;
  if (!o || o.kind !== 'house-online' || o.status !== 'playing') return state;
  if (!Number.isInteger(seat) || seat < 0 || seat >= o.names.length || o.gone[seat]) return state;
  const a = action as { type?: string; winner?: unknown };
  if (!a || typeof a !== 'object') return state;
  if (a.type === 'concede') return settle({ ...o, gone: o.gone.map((g, i) => g || i === seat) });
  if (a.type === 'report') {
    if (!Number.isInteger(a.winner) || (a.winner as number) < 0 || (a.winner as number) >= o.names.length || o.reports[seat] !== null) return state;
    return settle({ ...o, reports: o.reports.map((r, i) => (i === seat ? (a.winner as number) : r)) });
  }
  return state;
}

export const finishedHouseOnline = (state: unknown): boolean => (state as HouseOnline).status !== 'playing';
/**
 * A seat goes: by its own leaving, or closed out for being away. Whoever has said how it ended may well be away, and is
 * not put out of it for that; but to leave is to lose, whatever was said first, or a forfeit could be made a dispute.
 */
export const retireHouseOnline = (state: unknown, seat: number, x?: { why: string }): unknown =>
  x?.why === 'closed' && (state as HouseOnline).reports[seat] !== null ? state : applyHouseOnline(state, seat, { type: 'concede' });
/** Seats that have said how it ended: nobody waits for them. */
export const idleHouseOnline = (state: unknown): number[] => (state as HouseOnline).reports.flatMap((r, i) => (r !== null && !(state as HouseOnline).gone[i] ? [i] : []));

export const titleHouseOnline = (state: unknown): string => (state as HouseOnline).name;
