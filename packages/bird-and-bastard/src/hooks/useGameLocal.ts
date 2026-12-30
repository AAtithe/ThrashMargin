import { useCallback, useEffect, useRef, useState } from 'react';
import { isCurrentShape, migrateState } from '../sim/state';
import { processAction } from '../sim/orders';
import { stateKey } from './dalelist';
import { writeSave } from './store';
import { unmarked } from './chapterNote';
import { hasFallen, onFall } from './unsaved';
import type { GameAction, GameState } from '../sim/types';

/** Said of a save that is there and cannot be played: spoilt, or made by a build whose ground is not this one's. Nothing is written over it. */
export const SPOILT = 'This dale’s save is damaged, or was made by a version of the game that this one cannot read, so it cannot be opened. It has been left as it was, and your other dales are not touched.';
/** A stored state read and checked, or null. A reader that falls over on it means the same as one that will not have it. */
export function readSave(raw: unknown): GameState | null {
  try {
    // The stamp is the save's and not the dale's (hooks/keeper.ts).
    const { stamp: _, ...bare } = (raw ?? {}) as { stamp?: string };
    const s = migrateState(raw && typeof raw === 'object' ? bare : raw);
    return isCurrentShape(s) ? unmarked(s) : null;
  } catch {
    return null;
  }
}

/**
 * Saves in this browser's localStorage, used only when the stored user has no server token (the same
 * fallback every game on the portal has; see useGameHybrid). The lobby's sign-in gate still applies:
 * this is never reached without a stored account.
 */
const EVERY_MS = 15_000;

export function useGameLocal() {
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [broken, setBroken] = useState<{ why: unknown } | null>(null);
  const latest = useRef<GameState | null>(null);
  const dirty = useRef(false);
  /** Whether the last save went in. */
  const kept = useRef(true);

  const write = useCallback((s: GameState) => {
    dirty.current = false;
    kept.current = writeSave(s);
    if (!kept.current) setError('This browser will not take the save, so progress here is not being kept.');
  }, []);
  const flush = useCallback(() => {
    if (dirty.current && latest.current && !hasFallen()) write(latest.current);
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

  // Written before it was drawn, an order that breaks the screen is taken back with it.
  const drawn = useRef<GameState | null>(null);
  useEffect(() => { drawn.current = state; }, [state]);
  useEffect(() => onFall(() => { if (drawn.current) writeSave(drawn.current); }), []);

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
      let next: GameState;
      try { next = processAction(prev, action); } catch (e) { flush(); setBroken({ why: e }); return prev; }
      if (next === prev) return prev;
      latest.current = next;
      if ((action.type === 'ADVANCE' || (action.type === 'FIGHT' && next.field?.won === prev.field?.won)) && next.status === prev.status && next.chapter.stage === prev.chapter.stage && next.saga?.ask === prev.saga?.ask) dirty.current = true;
      else write(next);
      return next;
    });
  }, [write, flush]);
  // The rules have fallen over. What was played up to then is saved, and the page says so (Fault.tsx).
  if (broken) throw broken.why;

  /** Save now: whether everything is in the save. */
  const keep = useCallback(async (): Promise<boolean> => { flush(); return kept.current; }, [flush]);

  return { state, error, loadGame, dispatch, flush, keep };
}
