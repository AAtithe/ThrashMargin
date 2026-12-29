import { useCallback, useEffect, useRef, useState } from 'react';
import { processAction } from '../sim/orders';
import { authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import type { GameAction, GameState } from '../sim/types';
import { SPOILT, readSave } from './useGameLocal';
import { houseOwed, waitsForHouse } from './eveHouse';
import { putHouse } from './house';
import { keeperOf, SAVE_TROUBLE, type Keeper } from './keeper';
import { ENDPOINT, SESSION_EXPIRED } from './useDales';
import { SAVE_MESSAGES } from '../lib/saveQueue';

/** The clock moves the dale ten times a second; it is saved every fifteen, and at once after an order. */
export const SAVE_EVERY_MS = 15_000;
const TROUBLES: ReadonlySet<string> = new Set([...Object.values(SAVE_TROUBLE), ...Object.values(SAVE_MESSAGES)]);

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
  const [broken, setBroken] = useState<{ why: unknown } | null>(null);
  const keeper = useRef<Keeper | null>(null);
  /** Which opening is wanted: one that has been given up, or whose screen is gone, is not to come in over what followed it. */
  const turn = useRef(0);

  const flush = useCallback(() => keeper.current?.flush(), []);
  const parting = useCallback(() => keeper.current?.part(), []);
  /** Save now and wait for it: whether everything is in the save. */
  const keep = useCallback(async (): Promise<boolean> => (keeper.current ? keeper.current.keep(KEEP_MS) : true), []);
  // What has been drawn can be opened again, whatever comes after it.
  useEffect(() => { if (state) keeper.current?.drew(state); }, [state]);

  useEffect(() => {
    const t = window.setInterval(flush, SAVE_EVERY_MS);
    const onHide = () => { if (document.visibilityState === 'hidden') parting(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', parting);
    window.addEventListener('online', flush);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', parting);
      window.removeEventListener('online', flush);
      turn.current++;
      parting();
      // He sees his last save in by himself, and has nobody to tell of it.
      if (keeper.current) keeper.current.tell = null;
    };
  }, [flush, parting]);

  const loadGame = useCallback(async (gameId: string, again = false): Promise<void> => {
    setError(null);
    const mine = ++turn.current;
    try {
      const k = keeperOf(gameId);
      await k.ready();
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}`, { headers: authHeaders() });
      if (turn.current !== mine) return;
      if (res.status === 401) {
        setError(SESSION_EXPIRED);
        return;
      }
      const data = await readJson(res);
      if (turn.current !== mine) return;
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
      let raw = data.state as unknown;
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
        raw = null;
      }
      if (turn.current !== mine) return;
      // What this device played on from that very save, and could not send, goes on from where it was.
      const opened = k.open(raw, migrated, version, readSave);
      keeper.current = k;
      k.tell = said => setError(prev => said ?? (prev && TROUBLES.has(prev) ? null : prev));
      setState(opened);
    } catch {
      if (turn.current === mine) setError('The dale could not be reached. Check your connection, and try again.');
    }
  }, []);

  const dispatch = useCallback((action: GameAction) => {
    setState(prev => {
      if (!prev) return prev;
      let next: GameState;
      try {
        next = processAction(prev, action);
      } catch (e) {
        setBroken({ why: e });
        return prev;
      }
      if (next === prev) return prev;
      const clock = (action.type === 'ADVANCE' || (action.type === 'FIGHT' && next.field?.won === prev.field?.won)) && next.status === prev.status && next.chapter.stage === prev.chapter.stage && next.saga?.ask === prev.saga?.ask;
      keeper.current?.play(next, !clock);
      return next;
    });
  }, []);
  // The rules have fallen over: the page says so (Fault.tsx), and the dale is kept as it was last drawn.
  if (broken) throw broken.why;

  return { state, error, loadGame, dispatch, flush, keep };
}
