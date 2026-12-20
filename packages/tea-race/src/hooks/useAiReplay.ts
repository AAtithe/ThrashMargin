import { useCallback, useMemo, useState } from 'react';
import { processAction, runAiTurn } from '../sim/actions';
import { paced, usePace, useSkipOnInput, useSteps } from '../lib/motion';
import type { GameAction, GameState } from '../sim/types';
import { fogNarration, fogViewOf } from '../components/hud/fog';

/**
 * Replays the computer captains' turns on screen, step by step, after the player ends a turn.
 *
 * The reducer runs every AI turn inside END_TURN, synchronously, and the result is saved at once —
 * this hook never holds that back. It only re-derives the in-between states for display: the sim is
 * pure and seeded, so running the same AI turns again from the state before END_TURN, through the
 * exported `runAiTurn` with its `observe` callback, produces exactly the states the reducer passed
 * through. The replay is then checked against the state the reducer actually produced, and if they
 * differ in any way it is discarded and the screen simply shows the result, as it always did.
 *
 * How the re-run reaches the AI turns without touching sim/: END_TURN only auto-plays the computer
 * seats when a human is at the table, so the replay hands the reducer a copy in which every captain
 * is marked 'ai' — END_TURN then just advances the seat — and plays each computer turn itself with
 * `runAiTurn`, exactly as endTurn's own loop does. The captains' real kinds are put back on every
 * frame. (A captain's kind is read only by that loop and by the AI's "is it my turn" check, so the
 * swap changes nothing else — and the final comparison would catch it if that ever stopped being so.)
 *
 * Skippable with the Skip control, or any click or key; with motion off nothing is computed at all.
 */

export interface ReplayFrame {
  state: GameState;
  captainId: string;
  action: GameAction;
  /** One line saying what happened, written from the log where the sim wrote one. */
  text: string;
  /** How long this step holds the screen, at full pace, before the next. */
  holdMs: number;
  /**
   * Under fog of the sea: how many of this captain's steps, one after another, happened out of the
   * viewer's sight and are shown as this one frame ("3 moves out of sight"). Absent for a step the
   * viewer could see; `text` is then already the summary, safe to print as it is.
   */
  unseen?: number;
}

/** Long enough to follow, short enough that three rivals take a few seconds, not a minute. */
const HOLD: Partial<Record<GameAction['type'], number>> = {
  ROLL: 750,
  SAIL_TO: 800,
};
const HOLD_DEFAULT = 400;
/** A run of unseen steps holds about as long as one passage: there is nothing to watch. */
const HOLD_UNSEEN = 900;

/** Whether the viewer could have seen this step happen (fog off, her own step, or the ship in sight). */
function stepUnseen(frame: ReplayFrame, viewerId: string | null): boolean {
  if (!viewerId || frame.captainId === viewerId) return false;
  const fog = fogViewOf(frame.state, viewerId);
  if (!fog.visible) return false;
  const shipId = 'shipId' in frame.action ? (frame.action.shipId as string | undefined) : undefined;
  return fogNarration(fog, frame.text, { type: frame.action.type, shipId }, viewerId, frame.state.ships).hidden;
}

function unseenText(run: ReplayFrame[]): string {
  if (run.length > 1) return `${run.length} moves out of sight.`;
  return run[0].action.type === 'SAIL_TO' ? 'A ship puts to sea out of sight.' : 'A ship moves out of sight.';
}

/**
 * Folds each run of one captain's consecutive steps that the viewer could not see into one frame
 * holding the run's last state, so fog shows "3 moves out of sight" once rather than three vague
 * frames. A pure function of the frames and the viewer: the replay stays deterministic. With fog off
 * every step is seen and the frames come back unchanged.
 */
export function groupUnseen(frames: ReplayFrame[], viewerId: string | null): ReplayFrame[] {
  const out: ReplayFrame[] = [];
  let run: ReplayFrame[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const last = run[run.length - 1];
    out.push({ ...last, text: unseenText(run), holdMs: HOLD_UNSEEN, unseen: run.length });
    run = [];
  };
  let changed = false;
  for (const f of frames) {
    if (stepUnseen(f, viewerId)) {
      changed = true;
      if (run.length > 0 && run[0].captainId !== f.captainId) flush();
      run.push(f);
    } else {
      flush();
      out.push(f);
    }
  }
  flush();
  return changed ? out : frames;
}

function narrate(before: GameState, after: GameState, action: GameAction, captainId: string): string {
  const name = after.captains.find(c => c.id === captainId)?.name ?? 'A rival';
  if (action.type === 'ROLL') {
    const ships = after.ships.filter(s => s.ownerId === captainId && after.dice[s.id]);
    if (ships.length === 0) return `${name} takes the wind.`;
    // The dice, not the points left: a ship already at sea spends hers the moment the dice land.
    return `${name} rolls: ${ships
      .map(s => `${s.name} ${after.dice[s.id][0] + after.dice[s.id][1]}`)
      .join(', ')}.`;
  }
  // The log already says it in the game's own words.
  const seen = before.log.reduce((m, e) => Math.max(m, e.seq), -1);
  const fresh = after.log.filter(e => e.seq > seen);
  const own = fresh.filter(e => e.captainId === captainId);
  const line = (own[0] ?? fresh[0])?.text;
  if (line) return line;
  switch (action.type) {
    case 'SAIL_TO':
      return `${name} sends a ship to sea.`;
    case 'BUY_CARGO':
      return `${name} takes on cargo.`;
    case 'SELL_CARGO':
    case 'DELIVER':
      return `${name} lands cargo.`;
    default:
      return `${name} is busy at the counting house.`;
  }
}

/** The AI turns between `before` (a human's END_TURN) and `after`, or null if they cannot be shown. */
export function replayFrames(before: GameState, after: GameState): ReplayFrame[] | null {
  if (after.phase === 'over' || after.phase === 'handover') return null;
  const kinds = new Map(before.captains.map(c => [c.id, c.kind]));
  const restore = (s: GameState): GameState => ({
    ...s,
    captains: s.captains.map(c => ({ ...c, kind: kinds.get(c.id) ?? c.kind })),
  });
  const realKind = (s: GameState) => kinds.get(s.captains[s.activeIndex]?.id ?? '') ?? 'ai';

  try {
    const allAi: GameState = { ...before, captains: before.captains.map(c => ({ ...c, kind: 'ai' as const })) };
    let s = processAction(allAi, { type: 'END_TURN' });
    if (s === allAi) return null;

    const frames: ReplayFrame[] = [];
    let guard = 0;
    while (s.phase !== 'over' && realKind(s) === 'ai' && guard++ < s.captains.length) {
      const captainId = s.captains[s.activeIndex].id;
      let last = s;
      s = runAiTurn(s, (next, action) => {
        const shown = restore(next);
        frames.push({
          state: shown,
          captainId,
          action,
          text: narrate(last, next, action, captainId),
          holdMs: HOLD[action.type] ?? HOLD_DEFAULT,
        });
        last = next;
      });
    }
    if (frames.length === 0) return null;
    // Only ever show what really happened.
    if (JSON.stringify(restore(s)) !== JSON.stringify(after)) return null;
    return frames;
  } catch {
    return null;
  }
}

export interface AiReplay {
  /** Call with the state just before dispatching the player's END_TURN. */
  arm: (before: GameState) => void;
  /** The frame on screen, or null when nothing is playing. */
  frame: ReplayFrame | null;
  index: number;
  count: number;
  skip: () => void;
}

/**
 * `viewerId` is the human captain the screen is shown to; under fog the steps she could not see are
 * grouped (`groupUnseen`). Pass null to show every step.
 */
export function useAiReplay(state: GameState | null, viewerId: string | null = null): AiReplay {
  const pace = usePace();
  // The state the player ended the turn from, set by `arm` in the same event as the END_TURN
  // dispatch, so both land in one render.
  const [armed, setArmed] = useState<GameState | null>(null);
  const [replay, setReplay] = useState<{ key: number; frames: ReplayFrame[] } | null>(null);
  const [seen, setSeen] = useState<GameState | null>(state);
  const frames = replay?.frames ?? NO_FRAMES;
  const holds = useMemo(() => frames.map(f => f.holdMs), [frames]);
  const { index, playing, skip } = useSteps(replay?.key ?? null, holds);

  const arm = useCallback((before: GameState) => setArmed(before), []);

  // Worked out during the render that receives the new state, not in an effect after it. An effect
  // runs after the browser has painted, so the end-of-turn board showed for one frame before the
  // replay rewound it: rival ships flicked to their destinations and back, and the event cards saw
  // the log move backwards. Setting state during render makes React re-render before painting.
  if (state !== seen) {
    setSeen(state);
    if (state && armed && state !== armed) {
      setArmed(null);
      const raw = armed.id === state.id && paced(1000, pace) > 0 ? replayFrames(armed, state) : null;
      const f = raw ? groupUnseen(raw, viewerId) : null;
      setReplay(f ? { key: (replay?.key ?? 0) + 1, frames: f } : null);
    } else if (!armed && playing) {
      // The state moved on for some other reason (a load, the player acting): drop the replay.
      setReplay(null);
    }
  }

  useSkipOnInput(playing, skip);

  return {
    arm,
    frame: playing ? frames[index] : null,
    index: Math.min(index, frames.length),
    count: frames.length,
    skip,
  };
}

const NO_FRAMES: ReplayFrame[] = [];
