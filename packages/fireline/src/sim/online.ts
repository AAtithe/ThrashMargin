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
import { DEFAULT_SETUP, MAP_TYPES, type MapType, type OreLevel, type SkirmishSetup } from './rules';
import { createInitialState, normaliseSetup } from './state';
import type { GameState } from './types';

export interface FireOnline {
  kind: 'fireline-online';
  name: string;
  /** The battle's seed, chosen by the server. */
  seed: string;
  /** The skirmish setup, always two sides on a standard map. */
  setup: SkirmishSetup;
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
}

export function cleanChoices(raw: unknown): FireOnlineChoices {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const setup = normaliseSetup({ map: r.map as never, ore: r.ore as never, credits: r.credits as never });
  return { map: setup.map, ore: setup.ore, credits: setup.credits };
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
    sides: 2,
    mode: 'ffa',
    size: 'standard',
    rank: undefined,
    grand: undefined,
  });
}

export function newOnline(name: string, seed: string, setup: SkirmishSetup, names: string[]): FireOnline {
  return { kind: 'fireline-online', name, seed, setup, names, reports: names.map(() => null), gone: names.map(() => false), status: 'playing', winner: null };
}

/**
 * The battle every browser plays: the same id, name, seed and setup, created at time 0, with side 1
 * played by the second person. Identical in every browser by construction, so lockstep starts in step.
 */
export function openingBattle(o: FireOnline, matchId: string): GameState {
  return createInitialState(`online-${matchId}`, o.name, { createdAt: 0, seed: o.seed, setup: o.setup, humans: [1] });
}

/** Settles the result from the reports and departures, once it can be settled. */
function settle(o: FireOnline): FireOnline {
  if (o.status !== 'playing') return o;
  const goneSeats = o.gone.flatMap((g, i) => (g ? [i] : []));
  if (goneSeats.length) {
    const stayed = o.gone.flatMap((g, i) => (g ? [] : [i]));
    // Everyone gone: nobody won. Otherwise the one who stayed.
    return { ...o, status: 'over', winner: stayed.length === 1 ? stayed[0] : null };
  }
  if (o.reports.some(r => r === null)) return o;
  const agreed = o.reports.every(r => r === o.reports[0]);
  return agreed ? { ...o, status: 'over', winner: o.reports[0] } : { ...o, status: 'disputed', winner: null };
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
    if (o.reports[seat] !== null) return state;
    return settle({ ...o, reports: o.reports.map((r, i) => (i === seat ? a.winner : r)) });
  }
  return state;
}

export const finishedOnline = (state: unknown): boolean => (state as FireOnline).status !== 'playing';

/** Leaving a running battle is conceding it. */
export const retireOnline = (state: unknown, seat: number): unknown => applyOnline(state, seat, { type: 'concede' });

export const titleOnline = (state: unknown): string => (state as FireOnline).name;
