import { useCallback, useEffect, useState, useRef } from 'react';
import { migrateState, processAction } from '../sim/state';
import { API, authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import type { NewGameOptions } from '../sim/state';
import type { GameAction, GameState } from '../sim/state';
import { createSaver, SAVE_ERRORS, SAVE_MESSAGES, type Saver } from '../lib/saveQueue';

/**
 * The `tm_token` JWT this hook sends (see api/_lib/auth.ts) expires after 7 days by default. Every
 * endpoint 401s once that happens, and without a distinct message the player just sees games
 * silently fail to list or start with no clue why — the token sits in localStorage still looking
 * "signed in", because PortalNav only checks that it is present, not that it still verifies.
 *
 * This exact failure hit Niccolo in production. Carried over deliberately, along with the reason it
 * does NOT clear the token automatically: useGameHybrid re-reads getToken() on every render, so
 * clearing here would flip the hook from cloud to local on the very next render and swallow this
 * message before anyone read it. The header's own "Sign out" is the explicit next step.
 */
export const SESSION_EXPIRED =
  'Your sign-in has expired. Use "Sign out" above, then sign in again to reach your cloud games.';

export interface SaveMeta {
  id: string;
  name: string;
  turn: number;
  status: string;
  savedAt: number;
}

/**
 * Cloud persistence, backed by the portal's shared `games` table (game = 'mahjong'). The client is
 * authoritative; this hook mirrors every accepted action's state to the server through the save
 * queue, which keeps one request in flight and always sends the latest state.
 */
export function useGameCloud() {
  const [state, setState] = useState<GameState | null>(null);
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  // False until the first list request has answered, either way: the lobby shows placeholder rows
  // until then, so an empty list is never mistaken for "you have no saved games".
  const [savesLoaded, setSavesLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Saves go through one queue: one request in flight, always the latest state, carrying the
  // version the game was loaded at, so another tab's newer progress is never overwritten
  // (lib/saveQueue.ts). Kept in a ref so every render shares it.
  const afterSave = useRef<() => void>(() => {});
  const saver = useRef<Saver | null>(null);
  if (!saver.current) {
    saver.current = createSaver(`${API}/api/play/mahjong`, authHeaders, outcome => {
      if (outcome === 'saved') {
        setError(prev => (prev && SAVE_ERRORS.has(prev) ? null : prev));
        afterSave.current();
      } else {
        setError(outcome === 'expired' ? SESSION_EXPIRED : SAVE_MESSAGES[outcome]);
      }
    });
  }

  const fetchSaves = useCallback(async () => {
    try {
      const res = await fetch(`${API}/api/play/mahjong`, { headers: authHeaders() });
      if (res.status === 401) {
        setError(SESSION_EXPIRED);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setSaves(data.saves ?? []);
    } catch {
      /* non-fatal — the lobby just shows what it already has */
    } finally {
      setSavesLoaded(true);
    }
  }, []);

  afterSave.current = fetchSaves;

  useEffect(() => {
    fetchSaves();
  }, [fetchSaves]);

  const createGame = useCallback(
    async (name?: string, opts?: Omit<NewGameOptions, 'createdAt'>): Promise<string | null> => {
      setError(null);
      try {
        const res = await fetch(`${API}/api/play/mahjong`, {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify({ name, settings: opts?.settings, seed: opts?.seed, playerName: opts?.playerName }),
        });
        if (res.status === 401) {
          setError(SESSION_EXPIRED);
          return null;
        }
        const data = await readJson(res);
        if (!data) { setError(serverFailure('starting the game', res)); return null; }
        if (!res.ok) {
          setError(data.message ?? 'Failed to start the game');
          return null;
        }
        setState(data.state);
        saver.current?.reset(data.gameId, data.version);
        await fetchSaves();
        return data.gameId as string;
      } catch {
        setError('Network error: failed to start the game');
        return null;
      }
    },
    [fetchSaves],
  );

  const loadGame = useCallback(async (gameId: string) => {
    setError(null);
    try {
      const res = await fetch(`${API}/api/play/mahjong?id=${gameId}`, { headers: authHeaders() });
      if (res.status === 401) {
        setError(SESSION_EXPIRED);
        return;
      }
      const data = await readJson(res);
      if (!data) { setError(serverFailure('loading the game', res)); return; }
      if (!res.ok) {
        setError(data.message ?? 'Failed to load the game');
        return;
      }
      saver.current?.reset(gameId, data.version);
      setState(migrateState(data.state));
    } catch {
      setError('Network error: failed to load the game');
    }
  }, []);

  const dispatch = useCallback(
    (action: GameAction) => {
      setState(prev => {
        if (!prev) return prev;
        let next: GameState;
        try {
          next = processAction(prev, action);
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
          return prev;
        }
        if (next === prev) return prev; // rejected — nothing to sync
        setError(null);
        // Saved on the player's own moves and whenever a hand or the game ends. The computer
        // players' moves in between are not: they are a pure function of the state (sim/ai.ts),
        // so a reload replays exactly the same moves from the last save. Saving every one of them
        // sent about eighty writes a hand.
        const own = !('seat' in action) || action.seat === 0;
        if (own || next.phase === 'handEnd' || next.phase === 'gameOver') saver.current?.save(next.id, next);
        return next;
      });
    },
    [fetchSaves],
  );

  const deleteGame = useCallback(async (gameId: string) => {
    try {
      await fetch(`${API}/api/play/mahjong?id=${gameId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      setSaves(prev => prev.filter(s => s.id !== gameId));
    } catch {
      /* ignore */
    }
  }, []);

  return { state, error, savesLoaded, saves, createGame, loadGame, dispatch, deleteGame };
}
