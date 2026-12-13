// Cloud when there is a token, localStorage otherwise. Both hooks always run (hooks cannot be
// conditional) and only one's return value is used: the pattern every game in the portal shares.
import { useGameCloud } from './useGameCloud';
import { useGameLocal } from './useGameLocal';
import { getToken } from '../lib/portalAuth';
import type { Difficulty, GameAction, GameSetup, GameState } from '../sim/types';
import type { CopyResult, SaveMeta } from './useGameLocal';

export interface GameHook {
  state: GameState | null;
  error: string | null;
  saves: SaveMeta[];
  savesLoaded: boolean;
  /** `setup`: the mode and free play's goal (modes.ts); left out, classic. */
  createGame: (name?: string, seed?: string, difficulty?: Difficulty, variety?: boolean, setup?: GameSetup) => string | null | Promise<string | null>;
  /** Write the open game as a new save under another name; the open game carries on. The copy's id, or why not. */
  copyGame: (name: string) => CopyResult | Promise<CopyResult>;
  /** Rename the open house (the save's name and the player's house), and save at once. */
  renameGame: (name: string) => void;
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
