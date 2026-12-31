/**
 * The dales a player has, and beginning and forgetting one: all the lobby needs. The rules are not fetched for it (hooks/fetched.ts): the game
 * screen, which has them, opens a dale for itself (useGameHybrid.ts). On the account where there is a token, in this browser otherwise.
 */
import { useCallback, useEffect, useState } from 'react';
import { API, authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import { getToken } from '../lib/portalAuth';
import { SAVE_MESSAGES } from '../lib/saveQueue';
import { INDEX_KEY, newId, readIndex, stateKey, type SaveMeta } from './dalelist';
import { HOUSE_LOST, houseFor, rowFor, seedOf, type Lone } from './eveHouse';
import { mend } from './fetched';
import { letGo } from './unsaved';
import type { Setup } from '../sim/types';

export const SESSION_EXPIRED =
  'Your sign-in has expired. Use "Sign out" above, then sign in again to reach your dales.';
export const ENDPOINT = `${API}/api/play/bird-and-bastard`;

export interface Dales {
  saves: SaveMeta[];
  savesLoaded: boolean;
  /** The list would not come: whoever has dales is not to be told that he has none. And how to ask for it again. */
  lost: false | 'line' | 'access';
  again: () => void;
  error: string | null;
  createGame: (name: string, setup: Setup, seed?: string, /** A chapter by itself, with its house ready made, and not a dale of 1345. */ lone?: Lone) => Promise<string | null>;
  deleteGame: (gameId: string) => void | Promise<void>;
}

/** Said when the rules themselves would not come. */
const RULES_LOST = 'The game could not be fetched, so nothing was begun. Check your connection, and try again.';

function useAccount(on: boolean): Dales {
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [savesLoaded, setSavesLoaded] = useState(false);
  const [lost, setLost] = useState<false | 'line' | 'access'>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSaves = useCallback(async () => {
    try {
      const res = await fetch(ENDPOINT, { headers: authHeaders() });
      if (res.status === 401) {
        setError(SESSION_EXPIRED);
        return;
      }
      if (!res.ok) { setLost(res.status === 403 ? 'access' : 'line'); return; }
      const data = await res.json();
      setSaves(data.saves ?? []);
      setLost(false);
    } catch {
      setLost('line');
    } finally {
      setSavesLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (on) fetchSaves();
  }, [on, fetchSaves]);

  const createGame = useCallback<Dales['createGame']>(
    async (name, setup, seed, lone) => {
      setError(null);
      try {
        // The house is in hand before anything is asked of the server, so that a file that will not come leaves nothing behind it.
        const put = lone ? await Promise.all([import('./house'), import('../sim/eve').then(m => (lone === 'piel' ? m.loadPiel() : m.loadEve()))]).then(([m]) => m.putHouse, () => null) : null;
        if (lone && !put) { if (!(await mend())) setError(HOUSE_LOST); return null; }
        const res = await fetch(ENDPOINT, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ setup, ...(lone ? rowFor(name, seed ?? '', lone) : { name, seed }) }) });
        if (res.status === 401) {
          setError(SESSION_EXPIRED);
          return null;
        }
        const data = await readJson(res);
        if (!data) { setError(serverFailure('settling the dale', res)); return null; }
        if (!res.ok) {
          setError(data.message ?? 'Failed to settle the dale');
          return null;
        }
        if (put) {
          // Nobody goes to the dale before the house is in it (eveHouse.ts).
          const s = await houseFor({ id: data.gameId, name, seed: seedOf(seed ?? ''), difficulty: setup.difficulty, open: setup.open, createdAt: Date.now() }, lone!);
          const { how } = await put(ENDPOINT, s, data.version);
          // Opened on another device meanwhile, it was given it there.
          if (how !== 'saved' && how !== 'conflict') {
            await fetch(`${ENDPOINT}?id=${encodeURIComponent(data.gameId)}`, { method: 'DELETE', headers: authHeaders() }).catch(() => {});
            await fetchSaves();
            setError(how === 'expired' ? SESSION_EXPIRED : how === 'full' ? SAVE_MESSAGES.full : 'The house could not be put on your account, so nothing was begun. Check your connection, and try again.');
            return null;
          }
        }
        return data.gameId as string;
      } catch {
        setError('Network error: failed to settle the dale');
        return null;
      }
    },
    [fetchSaves],
  );

  const deleteGame = useCallback(async (gameId: string) => {
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}`, { method: 'DELETE', headers: authHeaders() });
      if (!res.ok) throw new Error();
      setSaves(prev => prev.filter(s => s.id !== gameId));
      letGo(gameId);
      setError(null);
    } catch {
      setError('That dale could not be deleted just now. Check your connection, and try again.');
    }
  }, []);

  return { saves, savesLoaded, lost, again: () => { setSavesLoaded(false); void fetchSaves(); }, error, createGame, deleteGame };
}

/** In this browser's own storage, used only when the stored user has no server token (useGameLocal.ts). */
function useBrowser(): Dales {
  const [saves, setSaves] = useState<SaveMeta[]>(readIndex);
  const [error, setError] = useState<string | null>(null);

  const createGame = useCallback<Dales['createGame']>(async (name, setup, seed, lone) => {
    setError(null);
    const id = newId();
    const createdAt = Date.now();
    try {
      const { createInitialState, writeSave, fitFor } = await import('./store');
      await fitFor(setup);
      const s = lone ? await houseFor({ id, name, seed: seedOf(seed ?? ''), difficulty: setup.difficulty, open: setup.open, createdAt }, lone) : createInitialState(id, name, { setup, seed, createdAt });
      if (!writeSave(s)) { setError('This browser will not take the save, so nothing was begun.'); return null; }
    } catch {
      if (!(await mend())) setError(lone ? HOUSE_LOST : RULES_LOST);
      return null;
    }
    setSaves(readIndex());
    return id;
  }, []);

  const deleteGame = useCallback((id: string) => {
    try {
      localStorage.removeItem(stateKey(id));
      localStorage.setItem(INDEX_KEY, JSON.stringify(readIndex().filter(m => m.id !== id)));
    } catch {
      /* ignore */
    }
    setSaves(readIndex());
  }, []);

  return { saves, savesLoaded: true, lost: false, again: () => setSaves(readIndex()), error, createGame, deleteGame };
}

/** `list` false: for a screen that begins a dale and shows none. */
export function useDales(list = true): Dales {
  // Both hooks always run (hooks cannot be conditional) and one is used.
  const account = useAccount(list && !!getToken());
  const browser = useBrowser();
  return getToken() ? account : browser;
}
