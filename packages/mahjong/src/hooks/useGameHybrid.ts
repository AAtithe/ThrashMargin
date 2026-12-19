// Cloud saves when the session has a server token, this browser's storage otherwise: the same
// switch every game on the portal makes. Both hooks always run (hooks cannot be conditional); only
// one's result is used.
import { useGameCloud, type SaveMeta } from './useGameCloud';
import { useGameLocal } from './useGameLocal';
import { getToken } from '../lib/portalAuth';
import type { GameAction, GameState, NewGameOptions } from '../sim/state';

export interface GameHook {
  state: GameState | null;
  error: string | null;
  saves: SaveMeta[];
  savesLoaded: boolean;
  createGame: (name?: string, opts?: Omit<NewGameOptions, 'createdAt'>) => string | null | Promise<string | null>;
  loadGame: (gameId: string) => void | Promise<void>;
  dispatch: (action: GameAction) => void;
  deleteGame: (gameId: string) => void | Promise<void>;
}

export function useGameHybrid(): GameHook {
  const cloud = useGameCloud();
  const local = useGameLocal();
  return getToken() ? cloud : local;
}
