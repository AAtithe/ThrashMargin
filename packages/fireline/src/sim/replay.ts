/**
 * Battle replays (2026-12-10). A skirmish created with `record` keeps, beside its state, how it was
 * started and every order the player gave that changed it, each with the tick it was given on. The
 * engine is deterministic, so starting again from the same options and giving the same orders on the
 * same ticks plays the same battle, frame for frame: that is the replay.
 *
 * Bounded: at most REPLAY_MAX_ORDERS orders and REPLAY_MAX_BYTES of them; past either the log is marked
 * full and stops growing (the battle plays on; it just cannot be watched again). Never in a mission or
 * a planet battle, never on vast or Continental maps or in a Grand War, whose saves are near the
 * portal's 512 KB limit already.
 *
 * Pure: no clock (createdAt is the caller's, kept from the battle's own creation), no dice. Ticks are
 * not recorded: they are what replaying does between orders.
 */
import type { SkirmishSetup, Difficulty } from './rules';
import type { GameAction, GameState } from './types';

export const REPLAY_VERSION = 1;
export const REPLAY_MAX_ORDERS = 4000;
export const REPLAY_MAX_BYTES = 160 * 1024;

export interface ReplayLog {
  v: number;
  /** createInitialState's arguments, as the battle was created. */
  id: string;
  name: string;
  seed: string;
  difficulty: Difficulty;
  createdAt: number;
  autopilot?: boolean;
  setup: SkirmishSetup;
  /** Every order that changed the battle: [tick, action]. */
  orders: [number, GameAction][];
  /** Rough size of `orders` as JSON, kept so the cap costs nothing to check. */
  bytes: number;
  /** Set once a cap was reached: no more orders are kept and the battle cannot be replayed. */
  full?: true;
}

/** Whether a battle with this setup may record: skirmishes only, and not the largest saves. */
export function mayRecord(setup: SkirmishSetup | null | undefined): boolean {
  if (!setup) return false;
  if (setup.grand) return false;
  const size = setup.size as string;
  return size !== 'vast' && size !== 'continental';
}

/** The opening log for a new battle (createInitialState calls it when asked to record). */
export function newReplay(s: GameState, id: string, name: string, difficulty: Difficulty, createdAt: number, autopilot: boolean): ReplayLog | undefined {
  if (s.mission || s.planet || !s.setup || !mayRecord(s.setup)) return undefined;
  return { v: REPLAY_VERSION, id, name, seed: s.seedText, difficulty, createdAt, ...(autopilot ? { autopilot: true } : {}), setup: s.setup, orders: [], bytes: 0 };
}

/**
 * Records `a`, given on `prev` and producing `next`, onto next's log. Ticks and refused orders are not
 * kept. Never edits prev's log in place (the states before stay as they were).
 */
export function recordOrder(prev: GameState, next: GameState, a: GameAction): GameState {
  const log = next.replay;
  if (!log || log.full || next === prev || a.type === 'tick') return next;
  const entry: [number, GameAction] = [prev.tick, a];
  const size = JSON.stringify(entry).length + 1;
  if (log.orders.length >= REPLAY_MAX_ORDERS || log.bytes + size > REPLAY_MAX_BYTES) {
    next.replay = { ...log, full: true };
    return next;
  }
  next.replay = { ...log, orders: log.orders.concat([entry]), bytes: log.bytes + size };
  return next;
}

/** Whether a state's log can be watched: present, not full, from this version. */
export function canReplay(s: GameState): boolean {
  return !!s.replay && !s.replay.full && s.replay.v === REPLAY_VERSION;
}

/** A replay in progress: the state, and where in the orders it is. */
export interface ReplayCursor {
  s: GameState;
  /** Index of the next order to give. */
  i: number;
}

/**
 * Advances a replay by one tick: first every order recorded for the current tick, then the tick.
 * `create` and `apply` are passed in (state.ts's createInitialState and actions.ts's processAction) so
 * this file imports neither and the engine keeps one import direction.
 */
export function replayStep(log: ReplayLog, c: ReplayCursor, apply: (s: GameState, a: GameAction) => GameState): ReplayCursor {
  let { s, i } = c;
  while (i < log.orders.length && log.orders[i][0] <= s.tick) {
    s = apply(s, log.orders[i][1]);
    i++;
  }
  if (s.winner === null) s = apply(s, { type: 'tick', n: 1 });
  return { s, i };
}

/** The setup and options to start the replay from (createInitialState's arguments). */
export function replayStart(log: ReplayLog): { id: string; name: string; opts: { seed: string; difficulty: Difficulty; createdAt: number; setup: SkirmishSetup; autopilot?: boolean } } {
  return { id: log.id, name: log.name, opts: { seed: log.seed, difficulty: log.difficulty, createdAt: log.createdAt, setup: log.setup, ...(log.autopilot ? { autopilot: true } : {}) } };
}

/** How long the recorded battle ran, in ticks, as far as the log can tell: the save's own tick. */
export function replayLength(s: GameState): number {
  return s.tick;
}
