import { useCallback, useEffect, useRef, useState } from 'react';
import { packState } from '../sim/pack';
import { createInitialState, isCurrentShape, migrateState } from '../sim/state';
import { processAction } from '../sim/orders';
import { yearOf } from '../sim/rules';
import { HOUSE_LOST, houseFor, seedOf } from './eveHouse';
import type { GameAction, GameState, Setup } from '../sim/types';

/** Said of a save that is there and cannot be played: spoilt, or made by a build whose ground is not this one's. Nothing is written over it. */
export const SPOILT = 'This dale’s save is damaged, or was made by a version of the game that this one cannot read, so it cannot be opened. It has been left as it was, and your other dales are not touched.';
/** A stored state read and checked, or null. A reader that falls over on it means the same as one that will not have it. */
export function readSave(raw: unknown): GameState | null {
  try {
    const s = migrateState(raw);
    return isCurrentShape(s) ? s : null;
  } catch {
    return null;
  }
}

export interface SaveMeta {
  id: string;
  name: string;
  /** The year the dale has reached. Called `turn` to match every other game's lobby. */
  turn: number;
  status: string;
  savedAt: number;
}

/**
 * Saves in this browser's localStorage, used only when the stored user has no server token (the same
 * fallback every game on the portal has; see useGameHybrid). The lobby's sign-in gate still applies:
 * this is never reached without a stored account.
 */
const INDEX_KEY = 'bird_saves';
const stateKey = (id: string) => `bird_save_${id}`;
const EVERY_MS = 15_000;

function readIndex(): SaveMeta[] {
  try {
    const v = JSON.parse(localStorage.getItem(INDEX_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const statusOf = (s: GameState) => (s.status !== 'ended' ? 'active' : s.result === 'lost' ? 'defeated' : 'victory');

function writeSave(s: GameState): boolean {
  try {
    localStorage.setItem(stateKey(s.id), JSON.stringify(packState(s)));
    const meta: SaveMeta = { id: s.id, name: s.name, turn: yearOf(s.tick), status: statusOf(s), savedAt: Date.now() };
    localStorage.setItem(INDEX_KEY, JSON.stringify([meta, ...readIndex().filter(m => m.id !== s.id)].slice(0, 50)));
    return true;
  } catch {
    return false; // storage full or private mode: play continues unsaved
  }
}

function newId(): string {
  // Not part of the game's dice: an id only names the save.
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return c.randomUUID();
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function useGameLocal() {
  const [state, setState] = useState<GameState | null>(null);
  const [saves, setSaves] = useState<SaveMeta[]>(readIndex);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<GameState | null>(null);
  const dirty = useRef(false);

  const write = useCallback((s: GameState) => {
    dirty.current = false;
    if (!writeSave(s)) setError('This browser will not take the save, so progress here is not being kept.');
  }, []);
  const flush = useCallback(() => {
    if (dirty.current && latest.current) write(latest.current);
  }, [write]);

  useEffect(() => {
    const t = window.setInterval(flush, EVERY_MS);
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

  const createGame = useCallback(async (name: string, setup: Setup, seed?: string, eve?: boolean): Promise<string | null> => {
    const id = newId();
    let s: GameState;
    try {
      const createdAt = Date.now();
      s = eve ? await houseFor({ id, name, seed: seedOf(seed ?? ''), difficulty: setup.difficulty, open: setup.open, createdAt }) : createInitialState(id, name, { setup, seed, createdAt });
    } catch {
      setError(HOUSE_LOST);
      return null;
    }
    latest.current = s;
    write(s);
    setState(s);
    setSaves(readIndex());
    return id;
  }, [write]);

  const loadGame = useCallback((id: string) => {
    let raw: unknown = null;
    try { raw = JSON.parse(localStorage.getItem(stateKey(id)) || 'null'); } catch { raw = 'spoilt'; }
    if (raw === null) { setError('That dale could not be found in this browser.'); return; }
    const s = readSave(raw);
    if (!s) { setError(SPOILT); return; }
    setError(null);
    latest.current = s;
    setState(s);
  }, []);

  const dispatch = useCallback((action: GameAction) => {
    setState(prev => {
      if (!prev) return prev;
      const next = processAction(prev, action);
      if (next === prev) return prev;
      latest.current = next;
      if ((action.type === 'ADVANCE' || (action.type === 'FIGHT' && next.field?.won === prev.field?.won)) && next.status === prev.status && next.chapter.stage === prev.chapter.stage && next.saga?.ask === prev.saga?.ask) dirty.current = true;
      else write(next);
      return next;
    });
  }, [write]);

  const deleteGame = useCallback((id: string) => {
    try {
      localStorage.removeItem(stateKey(id));
      localStorage.setItem(INDEX_KEY, JSON.stringify(readIndex().filter(m => m.id !== id)));
    } catch {
      /* ignore */
    }
    setSaves(readIndex());
  }, []);

  return { state, error, saves, savesLoaded: true, createGame, loadGame, dispatch, deleteGame, flush };
}
