import { useCallback, useRef, useState } from 'react';
import { isCurrentShape, migrateState, newGame } from '../sim/state';
import { copied, renamed } from './rename';
import { processAction } from '../sim/actions';
import { yearOf } from '../sim/content';
import type { Difficulty, GameAction, GameState } from '../sim/types';

const INDEX_KEY = 'hniccolo_saves';
const stateKey = (id: string) => `hniccolo_save_${id}`;

export interface SaveMeta {
  id: string;
  name: string;
  /** The year the house has reached. Called `turn` to match every other game's lobby. */
  turn: number;
  status: 'active' | 'completed';
  savedAt: number;
}

function readIndex(): SaveMeta[] {
  const raw = localStorage.getItem(INDEX_KEY);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as SaveMeta[];
  } catch {
    return [];
  }
}

const writeIndex = (idx: SaveMeta[]) => localStorage.setItem(INDEX_KEY, JSON.stringify(idx));

function upsertIndex(s: GameState): SaveMeta[] {
  const idx = readIndex();
  const meta: SaveMeta = { id: s.id, name: s.name, turn: yearOf(s.day), status: s.status === 'ended' ? 'completed' : 'active', savedAt: Date.now() };
  const next = idx.some(e => e.id === s.id) ? idx.map(e => (e.id === s.id ? meta : e)) : [meta, ...idx];
  writeIndex(next);
  return next;
}

/**
 * localStorage persistence. Reached only when there is no token, which the sign-in gate means is
 * never in normal play; it stays because the hybrid pattern is the portal's.
 */
export function useGameLocal() {
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saves, setSaves] = useState<SaveMeta[]>(readIndex);
  const latestRef = useRef<GameState | null>(null);

  const createGame = useCallback((name?: string, seed?: string, difficulty?: Difficulty, variety = false): string => {
    const id = crypto.randomUUID();
    const fresh = newGame(id, name?.trim() || 'Charetty', { seed, createdAt: Date.now(), difficulty, variety });
    localStorage.setItem(stateKey(id), JSON.stringify(fresh));
    setSaves(upsertIndex(fresh));
    setState(fresh);
    setError(null);
    return id;
  }, []);

  const loadGame = useCallback((gameId: string) => {
    try {
      const raw = localStorage.getItem(stateKey(gameId));
      const parsed = migrateState(raw ? JSON.parse(raw) : null);
      if (!isCurrentShape(parsed)) {
        setError('House not found, or from an older version of the game');
        return;
      }
      setState(parsed);
      setError(null);
    } catch {
      setError('Could not load the house');
    }
  }, []);

  const dispatch = useCallback((action: GameAction) => {
    setState(prev => {
      if (!prev) return prev;
      try {
        const next = processAction(prev, action);
        if (next === prev) return prev;
        if (action.type !== 'ADVANCE' || next.day % 15 === 0 || next.status !== prev.status) {
          localStorage.setItem(stateKey(next.id), JSON.stringify(next));
          setSaves(upsertIndex(next));
        }
        return next;
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return prev;
      }
    });
  }, []);

  const copyGame = useCallback((name: string): string | null => {
    const cur = latestRef.current;
    if (!cur) return null;
    const id = crypto.randomUUID();
    const copy = copied(cur, id, name);
    try {
      localStorage.setItem(stateKey(id), JSON.stringify(copy));
      setSaves(upsertIndex(copy));
      return id;
    } catch {
      setError('Could not save a copy: the browser\'s storage is full.');
      return null;
    }
  }, []);

  const renameGame = useCallback((name: string) => {
    setState(prev => {
      if (!prev) return prev;
      const next = renamed(prev, name);
      localStorage.setItem(stateKey(next.id), JSON.stringify(next));
      setSaves(upsertIndex(next));
      return next;
    });
  }, []);

  const deleteGame = useCallback((gameId: string) => {
    localStorage.removeItem(stateKey(gameId));
    const next = readIndex().filter(e => e.id !== gameId);
    writeIndex(next);
    setSaves(next);
  }, []);

  latestRef.current = state;

  return { state, error, savesLoaded: true, saves, createGame, copyGame, renameGame, loadGame, dispatch, deleteGame, flush: () => {} };
}
