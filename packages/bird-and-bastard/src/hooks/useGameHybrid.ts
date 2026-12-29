// Cloud when there is a token, localStorage otherwise. Both hooks always run (hooks cannot be
// conditional) and only one's return value is used: the pattern every game in the portal shares.
// The list of dales, and beginning one, are the lobby's: useDales.ts.
import { useGameCloud } from './useGameCloud';
import { useGameLocal } from './useGameLocal';
import { getToken } from '../lib/portalAuth';
import type { GameAction, GameState } from '../sim/types';

export interface GameHook {
  state: GameState | null;
  error: string | null;
  loadGame: (gameId: string) => void | Promise<void>;
  dispatch: (action: GameAction) => void;
  /** Save now if the clock has moved since the last save. */
  flush: () => void;
  /** The same, waited for: whether everything is in the save. */
  keep: () => Promise<boolean>;
}

export function useGameHybrid(): GameHook {
  const cloud = useGameCloud();
  const local = useGameLocal();
  return getToken() ? cloud : local;
}
