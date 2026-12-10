import { useCallback, useEffect, useRef, useState } from 'react';
import { isCurrentShape, migrateState, newGame } from '../sim/state';
import { copied, renamed } from './rename';
import { processAction } from '../sim/actions';
import { yearOf } from '../sim/content';
import type { Difficulty, FreeGoal, GameAction, GameMode, GameSetup, GameState } from '../sim/types';

const INDEX_KEY = 'hniccolo_saves';
const stateKey = (id: string) => `hniccolo_save_${id}`;

export interface SaveMeta {
  id: string;
  name: string;
  /** The year the house has reached. Called `turn` to match every other game's lobby. */
  turn: number;
  status: 'active' | 'completed';
  savedAt: number;
  /**
   * The way to play and free play's goal, for the lobby's list. Left out by saves listed before
   * modes, which are all classic (the lobby sent no mode then, and migrateState makes them classic).
   */
  mode?: GameMode;
  goal?: FreeGoal | null;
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

/** The result of "Save a copy": the copy's id, or why it could not be made. */
export type CopyResult = { id: string } | { error: string };

/** What the local path says when the browser will not take a save. */
export const LOCAL_SAVE_FULL = 'This browser\'s storage is full, so progress here is not being saved. Delete some old houses from the lobby, then carry on.';
/** The clock's days are written at most this often (and at once when the page is hidden or left). */
const LOCAL_SAVE_EVERY_MS = 15_000;

function upsertIndex(s: GameState): SaveMeta[] {
  const idx = readIndex();
  const meta: SaveMeta = { id: s.id, name: s.name, turn: yearOf(s.day), status: s.status === 'ended' ? 'completed' : 'active', savedAt: Date.now(), mode: s.options?.mode ?? 'classic', goal: s.options?.goal ?? null };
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
  /** The clock has moved since the last write: written by flush, on a timer, and when the page goes. */
  const dirty = useRef(false);

  /** Write a state now. A full store is reported, never thrown: the game in hand carries on. */
  const write = useCallback((s: GameState): boolean => {
    try {
      localStorage.setItem(stateKey(s.id), JSON.stringify(s));
      setSaves(upsertIndex(s));
      setError(prev => (prev === LOCAL_SAVE_FULL ? null : prev));
      return true;
    } catch {
      setError(LOCAL_SAVE_FULL);
      return false;
    }
  }, []);

  const flush = useCallback(() => {
    const cur = latestRef.current;
    if (!dirty.current || !cur) return;
    dirty.current = false;
    write(cur);
  }, [write]);

  useEffect(() => {
    const t = window.setInterval(flush, LOCAL_SAVE_EVERY_MS);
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

  const createGame = useCallback((name?: string, seed?: string, difficulty?: Difficulty, variety = false, setup?: GameSetup): string => {
    const id = crypto.randomUUID();
    const fresh = newGame(id, name?.trim() || 'Charetty', { seed, createdAt: Date.now(), difficulty, variety, mode: setup?.mode ?? 'classic', goal: setup?.goal ?? null });
    localStorage.setItem(stateKey(id), JSON.stringify(fresh));
    setSaves(upsertIndex(fresh));
    latestRef.current = fresh;
    dirty.current = false;
    setState(fresh);
    setError(null);
    return id;
  }, []);

  const loadGame = useCallback((gameId: string) => {
    if (latestRef.current?.id !== gameId) flush();
    try {
      const raw = localStorage.getItem(stateKey(gameId));
      const parsed = migrateState(raw ? JSON.parse(raw) : null);
      if (!isCurrentShape(parsed)) {
        setError('House not found, or from an older version of the game');
        return;
      }
      latestRef.current = parsed;
      dirty.current = false;
      setState(parsed);
      setError(null);
    } catch {
      setError('Could not load the house');
    }
  }, [flush]);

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
      latestRef.current = next;
      // Orders, a chapter won and the game's end are written at once; the clock's days with the
      // next flush (every fifteen seconds of wall time, or when the page is hidden or left).
      if (action.type === 'ADVANCE' && next.status === prev.status && next.chapter.index === prev.chapter.index) {
        dirty.current = true;
      } else {
        dirty.current = false;
        write(next);
      }
      return next;
    });
  }, [write]);

  const copyGame = useCallback((name: string): CopyResult => {
    const cur = latestRef.current;
    if (!cur) return { error: 'There is no house open to copy.' };
    const id = crypto.randomUUID();
    const copy = copied(cur, id, name);
    try {
      localStorage.setItem(stateKey(id), JSON.stringify(copy));
      setSaves(upsertIndex(copy));
      return { id };
    } catch {
      return { error: 'The browser\'s storage is full. Delete some old houses from the lobby, then try again.' };
    }
  }, []);

  const renameGame = useCallback((name: string) => {
    setState(prev => {
      if (!prev) return prev;
      const next = renamed(prev, name);
      latestRef.current = next;
      dirty.current = false;
      write(next);
      return next;
    });
  }, [write]);

  const deleteGame = useCallback((gameId: string) => {
    localStorage.removeItem(stateKey(gameId));
    const next = readIndex().filter(e => e.id !== gameId);
    writeIndex(next);
    setSaves(next);
  }, []);

  return { state, error, savesLoaded: true, saves, createGame, copyGame, renameGame, loadGame, dispatch, deleteGame, flush };
}
