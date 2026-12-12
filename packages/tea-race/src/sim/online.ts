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
import type { GameAction, GameState } from './types';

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

type FieldKind = 'id' | 'ids' | 'bool' | 'lots' | readonly string[];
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
  DECLARE: {},
  END_TURN: {},
};

function fits(kind: FieldKind, v: unknown): boolean {
  if (kind === 'id') return typeof v === 'string' && ID.test(v);
  if (kind === 'ids') return Array.isArray(v) && v.length <= 32 && v.every(x => typeof x === 'string' && ID.test(x));
  if (kind === 'bool') return typeof v === 'boolean';
  if (kind === 'lots') return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 100;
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
