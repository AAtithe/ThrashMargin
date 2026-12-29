import { useCallback, useEffect, useRef, useState } from 'react';
import { processAction } from '../sim/orders';
import { packState } from '../sim/pack';
import { authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import type { GameAction, GameState } from '../sim/types';
import { SPOILT, readSave } from './useGameLocal';
import { houseOwed, waitsForHouse } from './eveHouse';
import { putHouse } from './house';
import { ENDPOINT, SESSION_EXPIRED } from './useDales';
import { createSaver, SAVE_ERRORS, SAVE_MESSAGES, type SaveOutcome, type Saver } from '../lib/saveQueue';

/** The clock moves the dale ten times a second; it is saved every fifteen, and at once after an order. */
export const SAVE_EVERY_MS = 15_000;
/** How long a page that is about to be opened again waits for its last save. */
const KEEP_MS = 8000;

/**
 * Cloud persistence for signed-in players, in the shared `games` table (`game = 'bird_bastard'`).
 * The client is authoritative. Orders save at once; the clock's ADVANCE saves at most every 15
 * seconds (and when the page is hidden), the way Fireline saves a real-time battle.
 */
export function useGameCloud() {
  const [state, setState] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<GameState | null>(null);
  const dirty = useRef(false);

  const saver = useRef<Saver | null>(null);
  /** Whether a save is on its way, and how the last one went. The queue asks for the headers as each one leaves. */
  const sent = useRef<{ flying: boolean; how: SaveOutcome }>({ flying: false, how: 'saved' });
  if (!saver.current) {
    saver.current = createSaver(ENDPOINT, () => { sent.current.flying = true; return authHeaders(); }, outcome => {
      sent.current = { flying: false, how: outcome };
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

  /** Save now and wait for it: whether everything is in the save. */
  const keep = useCallback(async (): Promise<boolean> => {
    // What the last save did not carry is sent again.
    if (sent.current.how === 'failed') dirty.current = true;
    flush();
    const until = Date.now() + KEEP_MS;
    do await new Promise(r => setTimeout(r, 40)); while (sent.current.flying && Date.now() < until);
    return !sent.current.flying && sent.current.how === 'saved';
  }, [flush]);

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
        const put = owed ? await putHouse(ENDPOINT, owed, version) : null;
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

  return { state, error, loadGame, dispatch, flush, keep };
}
