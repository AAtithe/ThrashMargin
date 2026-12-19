import { useCallback, useState } from 'react';
import { createInitialState, migrateState, processAction, type GameAction, type GameState, type NewGameOptions } from '../sim/state';
import type { SaveMeta } from './useGameCloud';

/**
 * Saves in this browser's localStorage, used only when the stored user has no server token (the
 * same fallback every game on the portal has; see useGameHybrid). The lobby's sign-in gate still
 * applies: this is never reached without a stored account.
 */
const INDEX_KEY = 'mahjong_saves';
const stateKey = (id: string) => `mahjong_save_${id}`;

function isCurrentShape(raw: unknown): raw is GameState {
  const s = raw as Partial<GameState> | null;
  return !!s && s.schema === 1 && Array.isArray(s.players) && s.players.length === 4 && Array.isArray(s.wall) && typeof s.phase === 'string';
}

function readIndex(): SaveMeta[] {
  try {
    const v = JSON.parse(localStorage.getItem(INDEX_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeSave(s: GameState) {
  try {
    localStorage.setItem(stateKey(s.id), JSON.stringify(s));
    const meta: SaveMeta = { id: s.id, name: s.name, turn: s.handNo, status: s.phase === 'gameOver' ? 'victory' : 'active', savedAt: Date.now() };
    localStorage.setItem(INDEX_KEY, JSON.stringify([meta, ...readIndex().filter(m => m.id !== s.id)].slice(0, 50)));
  } catch {
    /* storage full or private mode: play continues unsaved */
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

  const createGame = useCallback((name?: string, opts?: Omit<NewGameOptions, 'createdAt'>): string | null => {
    const id = newId();
    const s = createInitialState(id, name ?? 'Mahjong', { ...opts, createdAt: Date.now() });
    writeSave(s);
    setState(s);
    setSaves(readIndex());
    return id;
  }, []);

  const loadGame = useCallback((id: string) => {
    try {
      const raw = JSON.parse(localStorage.getItem(stateKey(id)) || 'null');
      if (!isCurrentShape(raw)) {
        setError('That game could not be found in this browser.');
        return;
      }
      setError(null);
      setState(migrateState(raw));
    } catch {
      setError('That game could not be read.');
    }
  }, []);

  const dispatch = useCallback((action: GameAction) => {
    setState(prev => {
      if (!prev) return prev;
      const next = processAction(prev, action);
      if (next === prev) return prev;
      writeSave(next);
      return next;
    });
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

  return { state, error, saves, savesLoaded: true, createGame, loadGame, dispatch, deleteGame };
}
