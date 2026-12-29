import { useCallback, useEffect, useRef, useState } from 'react';
import { processAction } from '../sim/orders';
import { packState } from '../sim/pack';
import { API, authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import type { GameAction, GameState, Setup } from '../sim/types';
import { SPOILT, readSave, type SaveMeta } from './useGameLocal';
import { HOUSE_LOST, houseFor, houseOwed, rowFor, seedOf, waitsForHouse } from './eveHouse';
import { createSaver, SAVE_ERRORS, SAVE_MESSAGES, type SaveOutcome, type Saver } from '../lib/saveQueue';

export const SESSION_EXPIRED =
  'Your sign-in has expired. Use "Sign out" above, then sign in again to reach your dales.';

const ENDPOINT = `${API}/api/play/bird-and-bastard`;
/** The clock moves the dale ten times a second; it is saved every fifteen, and at once after an order. */
export const SAVE_EVERY_MS = 15_000;

/** How long the house of 1484 may take on its way to the server before it is taken to be lost. */
const HOUSE_MS = 45_000;
/** The house, put in its row, and waited for. The save queue does the rest from the version this gives. */
async function putHouse(s: GameState, version: number | undefined): Promise<{ how: SaveOutcome; version?: number }> {
  const stop = new AbortController();
  const late = window.setTimeout(() => stop.abort(), HOUSE_MS);
  try {
    const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(s.id)}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ state: packState(s), version }), signal: stop.signal });
    if (!res.ok) return { how: ({ 409: 'conflict', 404: 'missing', 401: 'expired', 413: 'full' } as Record<number, SaveOutcome>)[res.status] ?? 'failed' };
    const data = await readJson(res);
    return { how: 'saved', version: typeof data?.version === 'number' ? data.version : undefined };
  } catch {
    return { how: 'failed' };
  } finally {
    window.clearTimeout(late);
  }
}

/**
 * Cloud persistence for signed-in players, in the shared `games` table (`game = 'bird_bastard'`).
 * The client is authoritative. Orders save at once; the clock's ADVANCE saves at most every 15
 * seconds (and when the page is hidden), the way Fireline saves a real-time battle.
 */
export function useGameCloud() {
  const [state, setState] = useState<GameState | null>(null);
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [savesLoaded, setSavesLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<GameState | null>(null);
  const dirty = useRef(false);

  const saver = useRef<Saver | null>(null);
  if (!saver.current) {
    saver.current = createSaver(ENDPOINT, authHeaders, outcome => {
      if (outcome === 'saved') setError(prev => (prev && SAVE_ERRORS.has(prev) ? null : prev));
      else setError(outcome === 'expired' ? SESSION_EXPIRED : SAVE_MESSAGES[outcome]);
    });
  }

  const flush = useCallback(() => {
    if (dirty.current && latest.current) {
      dirty.current = false;
      saver.current?.save(latest.current.id, packState(latest.current));
    }
  }, []);

  useEffect(() => {
    const t = window.setInterval(flush, SAVE_EVERY_MS);
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const fetchSaves = useCallback(async () => {
    try {
      const res = await fetch(ENDPOINT, { headers: authHeaders() });
      if (res.status === 401) {
        setError(SESSION_EXPIRED);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setSaves(data.saves ?? []);
    } catch {
      /* non-fatal: the lobby shows what it already has */
    } finally {
      setSavesLoaded(true);
    }
  }, []);

  useEffect(() => {
    fetchSaves();
  }, [fetchSaves]);

  const createGame = useCallback(
    async (name: string, setup: Setup, seed?: string, eve?: boolean): Promise<string | null> => {
      setError(null);
      try {
        // The house is in hand before anything is asked of the server, so that a file that will not come leaves nothing behind it.
        if (eve && !(await import('../sim/eve').then(m => m.loadEve()).then(() => true, () => false))) { setError(HOUSE_LOST); return null; }
        const res = await fetch(ENDPOINT, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ setup, ...(eve ? rowFor(name, seed ?? '') : { name, seed }) }) });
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
        let s: GameState = data.state;
        let version = data.version;
        if (eve) {
          // Nobody goes to the dale before the house is in it (eveHouse.ts).
          s = await houseFor({ id: data.gameId, name, seed: seedOf(seed ?? ''), difficulty: setup.difficulty, open: setup.open, createdAt: Date.now() });
          const put = await putHouse(s, version);
          if (put.how === 'conflict') { await fetchSaves(); return data.gameId as string; } // Opened on another device meanwhile, and given it there.
          if (put.how !== 'saved') {
            await fetch(`${ENDPOINT}?id=${encodeURIComponent(data.gameId)}`, { method: 'DELETE', headers: authHeaders() }).catch(() => {});
            await fetchSaves();
            setError(put.how === 'expired' ? SESSION_EXPIRED : put.how === 'full' ? SAVE_MESSAGES.full : 'The house of 1484 could not be put on your account, so nothing was begun. Check your connection, and try again.');
            return null;
          }
          version = put.version;
        }
        latest.current = s;
        setState(s);
        saver.current?.reset(data.gameId, version);
        await fetchSaves();
        return data.gameId as string;
      } catch {
        setError('Network error: failed to settle the dale');
        return null;
      }
    },
    [fetchSaves],
  );

  const loadGame = useCallback(async (gameId: string, again = false): Promise<void> => {
    setError(null);
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}`, { headers: authHeaders() });
      if (res.status === 401) {
        setError(SESSION_EXPIRED);
        return;
      }
      const data = await readJson(res);
      if (!data) { setError(serverFailure('loading the dale', res)); return; }
      if (!res.ok) {
        setError(data.message ?? 'Failed to load the dale');
        return;
      }
      let migrated = readSave(data.state);
      if (!migrated) {
        setError(SPOILT);
        return;
      }
      let version = data.version;
      if (waitsForHouse(migrated)) {
        // Begun as Bosworth by itself and cut off before the house was in it: it is given it now, and is never shown without.
        const owed = await houseOwed(migrated).catch(() => null);
        const put = owed ? await putHouse(owed, version) : null;
        if (put?.how === 'conflict' && !again) { await loadGame(gameId, true); return; }
        if (!owed || put?.how !== 'saved') {
          setError(put?.how === 'expired' ? SESSION_EXPIRED : put?.how === 'full' ? SAVE_MESSAGES.full : 'This dale is still waiting for its house of 1484, which could not be put in it. Check your connection, and try again.');
          return;
        }
        migrated = owed;
        version = put.version;
      }
      saver.current?.reset(gameId, version);
      latest.current = migrated;
      setState(migrated);
    } catch {
      setError('Network error: failed to load the dale');
    }
  }, []);

  const dispatch = useCallback((action: GameAction) => {
    setState(prev => {
      if (!prev) return prev;
      let next: GameState;
      try {
        next = processAction(prev, action);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return prev;
      }
      if (next === prev) return prev;
      latest.current = next;
      if ((action.type === 'ADVANCE' || (action.type === 'FIGHT' && next.field?.won === prev.field?.won)) && next.status === prev.status && next.chapter.stage === prev.chapter.stage && next.saga?.ask === prev.saga?.ask) {
        dirty.current = true;
      } else {
        dirty.current = false;
        saver.current?.save(next.id, packState(next));
      }
      return next;
    });
  }, []);

  const deleteGame = useCallback(async (gameId: string) => {
    try {
      await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}`, { method: 'DELETE', headers: authHeaders() });
      setSaves(prev => prev.filter(s => s.id !== gameId));
    } catch {
      /* ignore */
    }
  }, []);

  return { state, error, savesLoaded, saves, createGame, loadGame, dispatch, deleteGame, flush };
}
