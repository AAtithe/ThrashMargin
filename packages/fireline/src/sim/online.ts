/**
 * Fireline online (multiplayer-scope.md §4.5): what the portal's server keeps for a one-on-one battle,
 * and how every browser opens the same battle from it.
 *
 * The server does not run the battle: it is real time, and lockstep (lockstep.ts) plays it in the two
 * browsers, their orders carried by the relay (packages/relay). The match record is therefore small: the
 * battle's name, setup and seed, chosen on the server so neither player picks the map, and how it ended.
 *
 * How a battle ends, since the server cannot see it: each browser reports the winner its own simulation
 * reached. When both seats report the same winner, that is the result. A seat that leaves, or concedes,
 * loses at once, and the other's single report then stands alone. Two reports that differ mean the
 * battles were not the same (a desync the relay missed, or a tampered browser): the match ends with no
 * winner, 'disputed', and nobody is credited.
 *
 * Pure: no clock, no dice. An illegal action returns the same object (the platform's convention).
 */
import { DEFAULT_SETUP, MAP_TYPES, type MapType, type OreLevel, type Owner, type SkirmishSetup } from './rules';
import { teamsFor } from './sides';
import { createInitialState, normaliseSetup } from './state';
import type { GameState } from './types';

/**
 * The owner's rule (December 2026): a commander away this long while the others wait is closed out by the
 * relay (they surrender), so nobody is left waiting.
 */
export const CLOSE_OUT_MS = 5 * 60_000;

export interface FireOnline {
  kind: 'fireline-online';
  name: string;
  /** The battle's seed, chosen by the server. */
  seed: string;
  /** The skirmish setup: as many sides as seats, on a standard map. */
  setup: SkirmishSetup;
  /** The team of each seat (sides.ts, teamsFor): [0, 1] one on one, [0, 1, 0, 1] two against two. */
  teams: number[];
  /** Each seat's player name, for the screen. */
  names: string[];
  /** The winner each seat's browser reported, or null while it has not. */
  reports: (number | null)[];
  /** Seats that left or conceded: they have lost. */
  gone: boolean[];
  status: 'playing' | 'over' | 'disputed';
  /** The winning seat once over; null while playing and when disputed. */
  winner: number | null;
}

export type FireOnlineAction = { type: 'report'; winner: number } | { type: 'concede' };

/** The lobby's choices, cleaned: only what a one-on-one battle may change, everything else the default. */
export interface FireOnlineChoices {
  map: MapType | 'random';
  ore: OreLevel;
  credits: number;
  /** How many people: 2 (one on one), 3 or 4. */
  players: 2 | 3 | 4;
  /** Four players only: two against two ('teams'), else every side for itself. */
  mode: 'ffa' | 'teams';
}

export function cleanChoices(raw: unknown): FireOnlineChoices {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const setup = normaliseSetup({ map: r.map as never, ore: r.ore as never, credits: r.credits as never });
  const players = r.players === 3 || r.players === 4 ? r.players : 2;
  return { map: setup.map, ore: setup.ore, credits: setup.credits, players, mode: players === 4 && r.mode === 'teams' ? 'teams' : 'ffa' };
}

/**
 * The setup an online battle is played with: the defaults, the choices, and always two sides on a
 * standard map with no rank (ranks are the computer's terms) and none of the modes that are single-player
 * only. Island and Expanse are kept: both are fair two-sided maps.
 */
export function onlineSetup(c: FireOnlineChoices): SkirmishSetup {
  return normaliseSetup({
    ...DEFAULT_SETUP,
    map: c.map === 'random' || MAP_TYPES.includes(c.map) ? c.map : 'random',
    ore: c.ore,
    credits: c.credits,
    sides: c.players ?? 2,
    mode: c.players === 4 ? c.mode ?? 'ffa' : 'ffa',
    size: 'standard',
    rank: undefined,
    grand: undefined,
  });
}

export function newOnline(name: string, seed: string, setup: SkirmishSetup, names: string[]): FireOnline {
  const teams = teamsFor(names.length, setup.mode);
  return { kind: 'fireline-online', name, seed, setup, teams, names, reports: names.map(() => null), gone: names.map(() => false), status: 'playing', winner: null };
}

/** True when this seat is on the winning side of a finished battle. */
export const wonOnline = (o: FireOnline, seat: number): boolean => o.status === 'over' && o.winner !== null && teamOf(o, seat) === teamOf(o, o.winner);
const teamOf = (o: FireOnline, seat: number): number => (o.teams ?? [0, 1])[seat] ?? seat;

/**
 * The battle every browser plays: the same id, name, seed and setup, created at time 0, with side 1
 * played by the second person. Identical in every browser by construction, so lockstep starts in step.
 */
export function openingBattle(o: FireOnline, matchId: string): GameState {
  const humans = o.names.map((_, i) => i).filter(i => i > 0) as Owner[];
  return createInitialState(`online-${matchId}`, o.name, { createdAt: 0, seed: o.seed, setup: o.setup, humans });
}

/**
 * Settles the result from the reports and departures, once it can be settled. A seat that left has
 * lost. One on one, the other has then won at once. With more seats the battle goes on in the browsers
 * (the leaver surrendered inside it), and every seat still in must report the same winner; any two
 * that differ make it disputed. Everyone gone: over, nobody won.
 */
function settle(o: FireOnline): FireOnline {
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

/** A seat's action: a report of how its battle ended, or conceding. */
export function applyOnline(state: unknown, seat: number, action: unknown): unknown {
  const o = state as FireOnline;
  if (!o || o.kind !== 'fireline-online' || o.status !== 'playing') return state;
  if (!Number.isInteger(seat) || seat < 0 || seat >= o.names.length || o.gone[seat]) return state;
  const a = action as FireOnlineAction;
  if (!a || typeof a !== 'object') return state;
  if (a.type === 'concede') return settle({ ...o, gone: o.gone.map((g, i) => g || i === seat) });
  if (a.type === 'report') {
    if (!Number.isInteger(a.winner) || a.winner < 0 || a.winner >= o.names.length) return state;
    // A seat that has left reports nothing (it lost); only those still in decide.
    if (o.reports[seat] !== null) return state;
    return settle({ ...o, reports: o.reports.map((r, i) => (i === seat ? a.winner : r)) });
  }
  return state;
}

export const finishedOnline = (state: unknown): boolean => (state as FireOnline).status !== 'playing';

/**
 * A seat goes: by its own leaving, which is conceding, or closed out for being away. Whoever has said how it ended may well be away, and is
 * not put out of it for that; but to leave is to lose, whatever was said first, or a forfeit could be made a dispute.
 */
export const retireOnline = (state: unknown, seat: number, x?: { why: string }): unknown =>
  x?.why === 'closed' && (state as FireOnline).reports[seat] !== null ? state : applyOnline(state, seat, { type: 'concede' });

/** Seats that have said how it ended: nobody waits for them. */
export const idleOnline = (state: unknown): number[] => (state as FireOnline).reports.flatMap((r, i) => (r !== null && !(state as FireOnline).gone[i] ? [i] : []));

export const titleOnline = (state: unknown): string => (state as FireOnline).name;
