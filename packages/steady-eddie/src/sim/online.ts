/**
 * Online play: the rules the server runs for a match (api/game/match.ts) and the browser runs to
 * show a move at once (hooks/useGameMatch.ts). Both call `applyOnline`, so the two cannot disagree.
 *
 * Forked with the rest of the engine from The Tea Race's sim/online.ts; keep the two in step.
 *
 * Built on hot seat. A match seats its players as the first human hauliers, p1 to pN in seat order,
 * after which come the computer hauliers the host asked for; END_TURN already plays every computer
 * haulier until the next human's turn. Two things change online:
 *
 *  - Only the seat whose haulier has the turn may move. The server decides whose turn it is.
 *  - There is no handover card. On one device it stops the next player taking a turn without
 *    noticing the device changed hands; online each player has their own screen, so the pause is
 *    taken at once, inside the same move, and the next haulier starts at their roll.
 *
 * Pure like the rest of sim/: no clock, no dice outside rng.ts. An illegal or malformed move returns
 * the same state object, which the server reads as a refusal.
 */
import { processAction } from './actions';
import { nextAiAction } from './ai';
import { LOG_LIMIT } from './rules';
import type { AiProfile, GameAction, GameState, LogEntry } from './types';

/** The haulier a seat plays. Humans are seated first, so seat 0 is p1. */
export const haulierOfSeat = (seat: number): string => `p${seat + 1}`;

/** The seat a haulier is played from, or null for a computer haulier. */
export function seatOfHaulier(state: GameState, haulierId: string): number | null {
  const c = state.hauliers.find(x => x.id === haulierId);
  if (!c || c.kind !== 'human') return null;
  const n = Number(haulierId.slice(1));
  return Number.isInteger(n) && n >= 1 ? n - 1 : null;
}

/** True when the seat's haulier has the turn and the game is still being played. */
export const isSeatsTurn = (state: GameState, seat: number): boolean =>
  state.phase !== 'over' && state.hauliers[state.activeIndex]?.id === haulierOfSeat(seat);

export const finishedOnline = (state: GameState): boolean => state.phase === 'over';

// ---------------------------------------------------------------------------
// The shape check
// ---------------------------------------------------------------------------

type FieldKind = 'id' | 'ids' | 'bool' | 'lots' | readonly string[];
type Shape = Record<string, { kind: FieldKind; optional?: boolean }>;

const ID = /^[A-Za-z0-9_-]{1,48}$/;
const VEHICLE = { kind: 'id' as const };

/**
 * Every action a player may send, and the fields it carries. Anything else, any field not listed,
 * and any value of the wrong shape is refused before the reducer sees it. The reducer still decides
 * whether the move is legal: this only stops what no screen could have sent.
 * ACKNOWLEDGE_HANDOVER is absent on purpose: online, the handover is taken by applyOnline.
 */
const SHAPES: Partial<Record<GameAction['type'], Shape>> = {
  ROLL: {},
  DRIVE_TO: { vehicleId: VEHICLE, destination: { kind: 'id' }, via: { kind: 'ids', optional: true } },
  BUY_CARGO: { vehicleId: VEHICLE, good: { kind: 'id' } },
  DELIVER: { vehicleId: VEHICLE, contractId: { kind: 'id' } },
  DUMP: { vehicleId: VEHICLE, good: { kind: 'id', optional: true } },
  SELL_CARGO: { vehicleId: VEHICLE, good: { kind: 'id' } },
  BUY_VEHICLE: { vehicleClass: { kind: ['rigid_7_5', 'rigid_18', 'artic_44'], optional: true } },
  BUY_FITTING: { vehicleId: VEHICLE, fitting: { kind: ['tracker', 'aeroKit'] } },
  SET_INSURANCE: { vehicleId: VEHICLE, insured: { kind: 'bool' } },
  BUY_STOCK: { stock: { kind: ['southern', 'central', 'northern'] }, lots: { kind: 'lots', optional: true } },
  SELL_STOCK: { stock: { kind: ['southern', 'central', 'northern'] }, lots: { kind: 'lots', optional: true } },
  TAKE_LOAN: {},
  REPAY_LOAN: {},
  BUY_SHARE: {},
  SELL_SHARE: {},
  HOSTILE_BID: { targetId: { kind: 'id' } },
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

// ---------------------------------------------------------------------------
// Whose turn, and handing a seat to the computer
// ---------------------------------------------------------------------------

/**
 * The seat the match waits on, and a key that changes with every turn (`turn` counts every
 * haulier's turn, so two turns in a row for the same seat still differ). Null once the game is over,
 * or while a computer haulier has the turn, which never lasts past a move.
 */
export function turnOfOnline(state: GameState): { seat: number; key: string } | null {
  if (state.phase === 'over') return null;
  const c = state.hauliers[state.activeIndex];
  if (!c || c.kind !== 'human') return null;
  const seat = seatOfHaulier(state, c.id);
  return seat === null ? null : { seat, key: String(state.turn) };
}

const PROFILES: AiProfile[] = ['racer', 'speculator', 'financier'];

/**
 * The seat's haulier handed to the computer for the rest of the game: its player left, or ran out of
 * time. The computer plays exactly as a computer rival does, by the same rules. If it was that
 * seat's turn, the computer plays the turn out and ends it, and the game moves on to the next
 * haulier with a player, exactly as END_TURN always does. Pure, like everything in sim/: the same
 * state and seat always give the same result, so a match replays from its log.
 */
export function retireOnline(state: GameState, seat: number): GameState {
  if (state.phase === 'over') return state;
  const id = haulierOfSeat(seat);
  const i = state.hauliers.findIndex(c => c.id === id);
  if (i < 0 || state.hauliers[i].kind !== 'human') return state;
  const who = state.hauliers[i];
  let s: GameState = {
    ...state,
    hauliers: state.hauliers.map((c, j) =>
      j === i ? { ...c, kind: 'ai' as const, aiProfile: c.aiProfile ?? PROFILES[j % PROFILES.length] } : c,
    ),
  };
  const entry: LogEntry = {
    seq: s.nextLogSeq,
    turn: s.turn,
    round: s.round,
    haulierId: who.id,
    kind: 'event',
    text: `${who.name} has left the table. The computer plays their haulier from here.`,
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
