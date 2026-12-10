import { useCallback, useEffect, useRef, useState } from 'react';
import { processAction } from '../sim/actions';
import { isCurrentShape, migrateState } from '../sim/state';
import { API, authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import type { Difficulty, GameAction, GameSetup, GameState } from '../sim/types';
import type { CopyResult, SaveMeta } from './useGameLocal';
import { copied, renamed } from './rename';
import { createSaver, SAVE_ERRORS, SAVE_MESSAGES, type Saver } from '../lib/saveQueue';

export const SESSION_EXPIRED =
  'Your sign-in has expired. Use "Sign out" above, then sign in again to reach your houses.';

const ENDPOINT = `${API}/api/play/house-of-niccolo`;
/** The clock moves the world every second; it is saved every fifteen, and at once after an order. */
export const SAVE_EVERY_MS = 15_000;

/**
 * Cloud persistence for signed-in players, in the shared `games` table (`game = 'house_niccolo'`).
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
      saver.current?.save(latest.current.id, latest.current);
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
    async (name?: string, seed?: string, difficulty?: Difficulty, variety = false, setup?: GameSetup): Promise<string | null> => {
      setError(null);
      try {
        const res = await fetch(ENDPOINT, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ name, seed, difficulty, variety, mode: setup?.mode, goal: setup?.goal }) });
        if (res.status === 401) {
          setError(SESSION_EXPIRED);
          return null;
        }
        const data = await readJson(res);
        if (!data) { setError(serverFailure('founding the house', res)); return null; }
        if (!res.ok) {
          setError(data.message ?? 'Failed to found the house');
          return null;
        }
        latest.current = data.state;
        setState(data.state);
        saver.current?.reset(data.gameId, data.version);
        await fetchSaves();
        return data.gameId as string;
      } catch {
        setError('Network error: failed to found the house');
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
      if (!data) { setError(serverFailure('loading the house', res)); return; }
      if (!res.ok) {
        setError(data.message ?? 'Failed to load the house');
        return;
      }
      const migrated = migrateState(data.state);
      if (!isCurrentShape(migrated)) {
        setError('That house is from an older version of the game');
        return;
      }
      saver.current?.reset(gameId, data.version);
      latest.current = migrated;
      setState(migrated);
    } catch {
      setError('Network error: failed to load the house');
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
      if (action.type === 'ADVANCE' && next.status === prev.status && next.chapter.index === prev.chapter.index) {
        dirty.current = true;
      } else {
        dirty.current = false;
        saver.current?.save(next.id, next);
      }
      return next;
    });
  }, []);

  /**
   * "Save a copy": the same two requests the game already makes, no new endpoint. POST founds a new
   * house (a fresh row under the account's limits), then PUT writes the open game's state over it at
   * version 0, under the new id and name. The open game, its saver and its version are untouched.
   */
  const copyGame = useCallback(async (name: string): Promise<CopyResult> => {
    const cur = latest.current;
    if (!cur) return { error: 'There is no house open to copy.' };
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ name, difficulty: cur.difficulty, variety: cur.options.variety, mode: cur.options.mode, goal: cur.options.goal }),
      });
      if (res.status === 401) return { error: SESSION_EXPIRED };
      const data = await readJson(res);
      if (!data) return { error: serverFailure('saving a copy', res) };
      if (!res.ok) return { error: data.message ?? 'The server would not make the copy.' };
      const newId = data.gameId as string;
      const copy = copied(cur, newId, name);
      const put = await fetch(`${ENDPOINT}?id=${encodeURIComponent(newId)}`, {
        method: 'PUT', headers: authHeaders(), body: JSON.stringify({ state: copy, version: data.version ?? 0 }),
      });
      if (!put.ok) {
        const why = await readJson(put);
        // The new row holds a fresh 1460 game, not a copy: take it away rather than leave a wrong save.
        await fetch(`${ENDPOINT}?id=${encodeURIComponent(newId)}`, { method: 'DELETE', headers: authHeaders() }).catch(() => undefined);
        if (put.status === 401) return { error: SESSION_EXPIRED };
        if (put.status === 413) return { error: SAVE_MESSAGES.full };
        return { error: why?.message ?? 'The server would not take the copy.' };
      }
      await fetchSaves();
      return { id: newId };
    } catch {
      return { error: 'Could not reach the server, so no copy was made. Try again in a moment.' };
    }
  }, [fetchSaves]);

  const renameGame = useCallback((name: string) => {
    setState(prev => {
      if (!prev) return prev;
      const next = renamed(prev, name);
      latest.current = next;
      dirty.current = false;
      saver.current?.save(next.id, next);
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

  return { state, error, savesLoaded, saves, createGame, copyGame, renameGame, loadGame, dispatch, deleteGame, flush };
}
