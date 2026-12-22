/**
 * Online play: the rules the server runs for a match (api/game/match.ts) and the browser runs to
 * show a move at once (hooks/useGameMatch.ts). Both call `applyOnline`, so the two cannot disagree.
 *
 * Built on hot seat. A match seats its players as the first human captains, p1 to pN in seat order,
 * after which come the computer captains the host asked for; END_TURN already plays every computer
 * captain until the next human's turn. Two things change online:
 *
 *  - Only the seat whose captain has the turn may move. The server decides whose turn it is.
 *  - There is no handover card. On one device it stops the next player taking a turn without
 *    noticing the device changed hands; online each player has their own screen, so the pause is
 *    taken at once, inside the same move, and the next captain starts at their roll.
 *
 * Pure like the rest of sim/: no clock, no dice outside rng.ts. An illegal or malformed move returns
 * the same state object, which the server reads as a refusal.
 */
import { processAction } from './actions';
import { nextAiAction } from './ai';
import { LOG_LIMIT } from './rules';
import type { AiProfile, GameAction, GameState, LogEntry } from './types';

/** The captain a seat plays. Humans are seated first, so seat 0 is p1. */
export const captainOfSeat = (seat: number): string => `p${seat + 1}`;

/** The seat a captain is played from, or null for a computer captain. */
export function seatOfCaptain(state: GameState, captainId: string): number | null {
  const c = state.captains.find(x => x.id === captainId);
  if (!c || c.kind !== 'human') return null;
  const n = Number(captainId.slice(1));
  return Number.isInteger(n) && n >= 1 ? n - 1 : null;
}

/** True when the seat's captain has the turn and the game is still being played. */
export const isSeatsTurn = (state: GameState, seat: number): boolean =>
  state.phase !== 'over' && state.captains[state.activeIndex]?.id === captainOfSeat(seat);

export const finishedOnline = (state: GameState): boolean => state.phase === 'over';

// ---------------------------------------------------------------------------
// The shape check
// ---------------------------------------------------------------------------

type FieldKind = 'id' | 'ids' | 'bool' | 'lots' | 'money' | readonly string[];
type Shape = Record<string, { kind: FieldKind; optional?: boolean }>;

const ID = /^[A-Za-z0-9_-]{1,48}$/;
const SHIP = { kind: 'id' as const };

/**
 * Every action a player may send, and the fields it carries. Anything else, any field not listed,
 * and any value of the wrong shape is refused before the reducer sees it. The reducer still decides
 * whether the move is legal: this only stops what no screen could have sent.
 * ACKNOWLEDGE_HANDOVER is absent on purpose: online, the handover is taken by applyOnline.
 */
const SHAPES: Partial<Record<GameAction['type'], Shape>> = {
  ROLL: {},
  SAIL_TO: { shipId: SHIP, destination: { kind: 'id' }, via: { kind: 'ids', optional: true } },
  BUY_CARGO: { shipId: SHIP, good: { kind: 'id' } },
  DELIVER: { shipId: SHIP, contractId: { kind: 'id' } },
  JETTISON: { shipId: SHIP, good: { kind: 'id', optional: true } },
  SELL_CARGO: { shipId: SHIP, good: { kind: 'id' } },
  BUY_SHIP: { shipClass: { kind: ['clipper', 'barque', 'indiaman'], optional: true } },
  SELL_SHIP: { shipId: SHIP },
  BUY_FITTING: { shipId: SHIP, fitting: { kind: ['guns', 'copper'] } },
  SET_INSURANCE: { shipId: SHIP, insured: { kind: 'bool' } },
  BUY_STOCK: { stock: { kind: ['eastern', 'pacific', 'atlantic'] }, lots: { kind: 'lots', optional: true } },
  SELL_STOCK: { stock: { kind: ['eastern', 'pacific', 'atlantic'] }, lots: { kind: 'lots', optional: true } },
  HIRE_AGENT: { port: { kind: 'id' } },
  TAKE_LOAN: {},
  REPAY_LOAN: {},
  BUY_SHARE: {},
  SELL_SHARE: {},
  HOSTILE_BID: { targetId: { kind: 'id' } },
  CRACK_ON: { shipId: SHIP },
  REPAIR_SHIP: { shipId: SHIP },
  RESOLVE_ENCOUNTER: { shipId: SHIP, accept: { kind: 'bool' } },
  ANSWER_LETTER: { accept: { kind: 'bool' } },
  LEARN_SKILL: {
    skill: { kind: ['weatherEye', 'driver', 'navigator', 'haggler', 'factor', 'merchantPrince', 'bosun', 'gunner', 'commodore'] },
  },
  // Phase 3 (contested quays, escorts and privateers, port upgrades) and compounding with creditors.
  COMPOUND: {},
  BID_BERTH: { shipId: SHIP, amount: { kind: 'money' } },
  HIRE_ESCORT: { shipId: SHIP },
  TAKE_MARQUE: { shipId: SHIP },
  RAID: { shipId: SHIP, targetId: { kind: 'id' } },
  UPGRADE_PORT: { port: { kind: 'id' } },
  STORE_CARGO: { shipId: SHIP, good: { kind: 'id' } },
  TAKE_CARGO: { shipId: SHIP, good: { kind: 'id' } },
  DECLARE: {},
  END_TURN: {},
};

/**
 * Every action the online check knows. scripts/drive.ts reads the game's own GameAction list and fails
 * while any action but ACKNOWLEDGE_HANDOVER is missing here: a new order must be sendable online too
 * (eight were missing once, after the phase 3 round, and would have been refused in every online game).
 */
export const ONLINE_ACTIONS = Object.keys(SHAPES);

function fits(kind: FieldKind, v: unknown): boolean {
  if (kind === 'id') return typeof v === 'string' && ID.test(v);
  if (kind === 'ids') return Array.isArray(v) && v.length <= 32 && v.every(x => typeof x === 'string' && ID.test(x));
  if (kind === 'bool') return typeof v === 'boolean';
  if (kind === 'lots') return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 100;
  // A sum of money (a berth bid): the reducer decides whether it is enough; this only refuses nonsense.
  if (kind === 'money') return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1_000_000_000;
  return typeof v === 'string' && kind.includes(v);
}

/** A move as a screen could have sent it, or null. Returns a fresh object holding only known fields. */
export function parseAction(raw: unknown): GameAction | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  const type = body.type;
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(SHAPES, type)) return null;
  const shape = SHAPES[type as GameAction['type']]!;
  for (const key of Object.keys(body)) if (key !== 'type' && !(key in shape)) return null;
  const out: Record<string, unknown> = { type };
  for (const [key, spec] of Object.entries(shape)) {
    const v = body[key];
    if (v === undefined) {
      if (!spec.optional) return null;
      continue;
    }
    if (!fits(spec.kind, v)) return null;
    out[key] = Array.isArray(v) ? [...v] : v;
  }
  return out as unknown as GameAction;
}

// ---------------------------------------------------------------------------
// One move
// ---------------------------------------------------------------------------

/** A seat's move: the new state, or the same object when it is refused. */
export function applyOnline(state: GameState, seat: number, raw: unknown): GameState {
  if (!isSeatsTurn(state, seat)) return state;
  const action = parseAction(raw);
  if (!action) return state;
  const next = processAction(state, action);
  if (next === state) return state;
  return next.phase === 'handover' ? processAction(next, { type: 'ACKNOWLEDGE_HANDOVER' }) : next;
}

// ---------------------------------------------------------------------------
// Whose turn, and handing a seat to the computer
// ---------------------------------------------------------------------------

/**
 * The seat the match waits on, and a key that changes with every turn (`turn` counts every
 * captain's turn, so two turns in a row for the same seat still differ). Null once the game is over,
 * or while a computer captain has the turn, which never lasts past a move.
 */
export function turnOfOnline(state: GameState): { seat: number; key: string } | null {
  if (state.phase === 'over') return null;
  const c = state.captains[state.activeIndex];
  if (!c || c.kind !== 'human') return null;
  const seat = seatOfCaptain(state, c.id);
  return seat === null ? null : { seat, key: String(state.turn) };
}

const PROFILES: AiProfile[] = ['racer', 'speculator', 'financier'];

/**
 * The seat's captain handed to the computer for the rest of the game: its player left, or ran out of
 * time. The computer plays exactly as a computer rival does, by the same rules. If it was that
 * seat's turn, the computer plays the turn out and ends it, and the game moves on to the next
 * captain with a player, exactly as END_TURN always does. Pure, like everything in sim/: the same
 * state and seat always give the same result, so a match replays from its log.
 */
export function retireOnline(state: GameState, seat: number): GameState {
  if (state.phase === 'over') return state;
  const id = captainOfSeat(seat);
  const i = state.captains.findIndex(c => c.id === id);
  if (i < 0 || state.captains[i].kind !== 'human') return state;
  const who = state.captains[i];
  let s: GameState = {
    ...state,
    captains: state.captains.map((c, j) =>
      j === i ? { ...c, kind: 'ai' as const, aiProfile: c.aiProfile ?? PROFILES[j % PROFILES.length] } : c,
    ),
  };
  const entry: LogEntry = {
    seq: s.nextLogSeq,
    turn: s.turn,
    round: s.round,
    captainId: who.id,
    kind: 'event',
    text: `${who.name} has left the table. The computer plays their captain from here.`,
  };
  const log = [...s.log, entry];
  s = { ...s, nextLogSeq: s.nextLogSeq + 1, log: log.length > LOG_LIMIT ? log.slice(log.length - LOG_LIMIT) : log };
  if (s.activeIndex !== i) return s;

  // It was their turn: the computer plays it out, as it plays any rival's.
  if (s.phase === 'handover') s = processAction(s, { type: 'ACKNOWLEDGE_HANDOVER' });
  if (s.phase === 'roll') s = processAction(s, { type: 'ROLL' });
  for (let guard = 0; guard < 40; guard++) {
    const a = nextAiAction(s);
    if (!a || a.type === 'END_TURN') break;
    const after = processAction(s, a);
    if (after === s) break;
    s = after;
  }
  s = processAction(s, { type: 'END_TURN' });
  return s.phase === 'handover' ? processAction(s, { type: 'ACKNOWLEDGE_HANDOVER' }) : s;
}
