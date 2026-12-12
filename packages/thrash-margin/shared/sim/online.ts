import type { FactionId, GameState } from './types';
import { apFor } from './state';
import { addHeadline, addLog } from './victory';
import { playAiTurn } from './ai';
import { processAction } from './turn';

/**
 * Online play's two rules beyond the move itself, kept here with the rest of the pure engine so the
 * server and the harness run the same code. Seat 0 is faction 1 and seat 1 is faction 2, the hot
 * seat's two humans.
 */
const ONLINE_SEATS = 2;

/** The seat the match waits on, keyed by turn and faction so every new turn starts a new clock. */
export function turnOfTm(state: GameState): { seat: number; key: string } | null {
  if (state.status !== 'active') return null;
  const f = state.factions[state.activeFaction];
  if (!f?.human || state.activeFaction > ONLINE_SEATS) return null;
  return { seat: state.activeFaction - 1, key: `${state.turn}:${state.activeFaction}` };
}

/**
 * The seat's faction handed to the computer for the rest of the match: its player left, or ran out of
 * time. From here it is an ordinary computer faction (the difficulty's income and action budget
 * included), playing by the same rules. If it was that faction's turn, the computer answers any event
 * waiting on it, plays the turn and ends it, and END_TURN moves on to the other player as always. If no
 * human faction is left standing, the game's own victory check ends it. Pure, like the sim.
 */
export function retireTm(state: GameState, seat: number): GameState {
  const fid = (seat + 1) as FactionId;
  const fac = state.factions[fid];
  if (state.status !== 'active' || !fac?.human) return state;
  let s: GameState = { ...state, factions: { ...state.factions, [fid]: { ...fac, human: false } } };
  const message = `${fac.name} has left the table. The computer plays on for them.`;
  s = addHeadline(addLog(s, { faction: fid, kind: 'system', message }), message);
  if (s.activeFaction !== fid) return s;
  s = { ...s, actionsLeft: Math.min(s.actionsLeft, apFor(s, fid)) };
  if (s.pendingEvent && s.pendingEvent.faction === fid) {
    const options = s.pendingEvent.choices.map((_, k) => processAction(s, { type: 'CHOICE', choiceIndex: k }));
    const answered = options.find(n => n !== s);
    s = answered ?? { ...s, pendingEvent: null };
  }
  s = playAiTurn(s);
  if (s.status !== 'active') return s;
  const ended = processAction(s, { type: 'END_TURN' });
  return ended;
}
