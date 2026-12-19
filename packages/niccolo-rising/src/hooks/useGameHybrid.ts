// Cloud when there is a token, localStorage otherwise. Both hooks always run (hooks cannot be
// conditional) and only one's return value is used: the pattern every game in the portal shares.
import { useGameCloud } from './useGameCloud';
import { useGameLocal } from './useGameLocal';
import { getToken } from '../lib/portalAuth';
import type { GameAction, GameState } from '../sim/types';
import type { SaveMeta } from './useGameLocal';

export interface GameHook {
  state: GameState | null;
  error: string | null;
  saves: SaveMeta[];
  /** False until the first saves list has answered (always true for the local hook). */
  savesLoaded: boolean;
  /** `keptByServer`: a character kept by the server (cloud only; the local hook ignores it). */
  createGame: (name?: string, seed?: string, keptByServer?: boolean) => string | null | Promise<string | null>;
  loadGame: (gameId: string) => void | Promise<void>;
  dispatch: (action: GameAction) => void;
  deleteGame: (gameId: string) => void | Promise<void>;
  /** Other accounts' kept characters, for a kept character to duel (cloud only). */
  listRivals?: (gameId: string) => Promise<Rival[] | string>;
  /** Duel one of them; answers an error message, or null when the fight happened (cloud only). */
  duelRival?: (gameId: string, rivalId: string) => Promise<string | null>;
}

/** Another account's character kept by the server, as the server lists it: never its stats. */
export interface Rival {
  id: string;
  name: string;
  level: number;
  owner: string;
  status: 'free' | 'infirmary' | 'steen' | 'travelling' | 'abroad';
  /** When an Infirmary or Steen stay ends, or a journey arrives; null otherwise. */
  until: number | null;
}

export function useGameHybrid(): GameHook {
  const cloud = useGameCloud();
  const local = useGameLocal();
  return getToken() ? cloud : local;
}
