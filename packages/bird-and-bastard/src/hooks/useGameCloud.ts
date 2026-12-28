import { useCallback, useEffect, useRef, useState } from 'react';
import { processAction } from '../sim/orders';
import { packState } from '../sim/pack';
import { API, authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import type { GameAction, GameState, Setup } from '../sim/types';
import { SPOILT, readSave, type Made, type SaveMeta } from './useGameLocal';
import { createSaver, SAVE_ERRORS, SAVE_MESSAGES, type Saver } from '../lib/saveQueue';

export const SESSION_EXPIRED =
  'Your sign-in has expired. Use "Sign out" above, then sign in again to reach your dales.';

const ENDPOINT = `${API}/api/play/bird-and-bastard`;
/** The clock moves the dale ten times a second; it is saved every fifteen, and at once after an order. */
export const SAVE_EVERY_MS = 15_000;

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
    async (name: string, setup: Setup, seed?: string, made?: Made): Promise<string | null> => {
      setError(null);
      try {
        const res = await fetch(ENDPOINT, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ name, setup, seed }) });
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
        // The row is there with its id; what is to be played in it is made here, and put in its place at once.
        const s: GameState = made ? made(data.gameId, Date.now()) : data.state;
        latest.current = s;
        setState(s);
        saver.current?.reset(data.gameId, data.version);
        if (made) saver.current?.save(data.gameId, packState(s));
        await fetchSaves();
        return data.gameId as string;
      } catch {
        setError('Network error: failed to settle the dale');
        return null;
      }
    },
    [fetchSaves],
  );

  const loadGame = useCallback(async (gameId: string) => {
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
      const migrated = readSave(data.state);
      if (!migrated) {
        setError(SPOILT);
        return;
      }
      saver.current?.reset(gameId, data.version);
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
