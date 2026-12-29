// Cloud when there is a token, localStorage otherwise. Both hooks always run (hooks cannot be
// conditional) and only one's return value is used: the pattern every game in the portal shares.
import { useGameCloud } from './useGameCloud';
import { useGameLocal, type SaveMeta } from './useGameLocal';
import { getToken } from '../lib/portalAuth';
import type { GameAction, GameState, Setup } from '../sim/types';

export interface GameHook {
  state: GameState | null;
  error: string | null;
  saves: SaveMeta[];
  savesLoaded: boolean;
  createGame: (name: string, setup: Setup, seed?: string, /** Bosworth by itself: the house of 1484, and not a dale of 1345. */ eve?: boolean) => Promise<string | null>;
  loadGame: (gameId: string) => void | Promise<void>;
  dispatch: (action: GameAction) => void;
  deleteGame: (gameId: string) => void | Promise<void>;
  /** Save now if the clock has moved since the last save. */
  flush: () => void;
}

export function useGameHybrid(): GameHook {
  const cloud = useGameCloud();
  const local = useGameLocal();
  return getToken() ? cloud : local;
}
