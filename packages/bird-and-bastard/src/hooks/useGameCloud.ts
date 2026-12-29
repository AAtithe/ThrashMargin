import { useCallback, useEffect, useRef, useState } from 'react';
import { processAction } from '../sim/orders';
import { authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import type { GameAction, GameState } from '../sim/types';
import { SPOILT, readSave } from './useGameLocal';
import { houseOwed, waitsForHouse } from './eveHouse';
import { putHouse } from './house';
import { savedForm } from './store';
import { hasFallen, heldBack, holdBack, letGo, momentOf } from './unsaved';
import { ENDPOINT, SESSION_EXPIRED } from './useDales';
import { createSaver, SAVE_MESSAGES, type SaveOutcome, type Saver } from '../lib/saveQueue';

/** The clock moves the dale ten times a second; it is saved every fifteen, and at once after an order. */
export const SAVE_EVERY_MS = 15_000;
/** What is said in a dale of a save that did not go through, and what can be done about it is on a button beside it (SaveTrouble.tsx). */
export const SAVE_TROUBLE: Record<Exclude<SaveOutcome, 'saved'>, string> = {
  failed: 'The dale could not be saved to your account just now. It is kept on this device meanwhile, and will be tried again every few seconds. You can play on.',
  expired: 'Your sign-in has expired, so the dale is kept on this device and not on your account. Sign in again, and it goes on from here.',
  full: 'Your account has no room left, so the dale is kept on this device only. Delete some old games, from any lobby, and it will be saved.',
  conflict: 'This dale has been played in another tab or on another device since you opened it here, so this one has stopped saving. Load it again to go on from there.',
  missing: 'This dale has been deleted from your account, so nothing here is being saved.',
};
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
  const latest = useRef<GameState | null>(null);
  const dirty = useRef(false);

  const saver = useRef<Saver | null>(null);
  /** Whether a save is on its way, and how the last one went. The queue asks for the headers as each one leaves. */
  const sent = useRef<{ flying: boolean; how: SaveOutcome }>({ flying: false, how: 'saved' });
  /** The dale as it was last given to the queue, as it last left, and the moment of the last that arrived. */
  const given = useRef<GameState | null>(null);
  const left = useRef<GameState | null>(null);
  const safe = useRef('');
  /** Once another device or a deletion has taken the dale over, nothing from here is worth keeping. */
  const over = useRef(false);
  const holding = useCallback(() => !!latest.current && !over.current && holdBack(latest.current.id, safe.current, savedForm(latest.current)), []);
  if (!saver.current) {
    saver.current = createSaver(ENDPOINT, () => { sent.current.flying = true; left.current = given.current; return authHeaders(); }, (outcome, id) => {
      sent.current = { flying: false, how: outcome };
      if (outcome === 'saved') {
        if (left.current) safe.current = momentOf(left.current);
        letGo(id);
        setError(prev => (prev && TROUBLES.has(prev) ? null : prev));
      } else if (outcome === 'conflict' || outcome === 'missing') {
        over.current = true;
        letGo(id);
        setError(SAVE_TROUBLE[outcome]);
      } else {
        // Tried again with the clock's next save, and held here till one goes through.
        dirty.current = true;
        setError(holding() ? SAVE_TROUBLE[outcome] : outcome === 'expired' ? SESSION_EXPIRED : SAVE_MESSAGES[outcome]);
      }
    });
  }
  const send = useCallback((s: GameState) => { given.current = s; saver.current?.save(s.id, savedForm(s)); }, []);

  const flush = useCallback(() => {
    if (dirty.current && latest.current && !hasFallen()) {
      dirty.current = false;
      send(latest.current);
    }
  }, [send]);
  /** The page is going, and a save sent now may never arrive: it is held here as well, and let go of when it is seen to have. */
  const parting = useCallback(() => {
    if (dirty.current && !hasFallen()) holding();
    flush();
  }, [flush, holding]);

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
    const onHide = () => { if (document.visibilityState === 'hidden') parting(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', parting);
    window.addEventListener('online', flush);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', parting);
      window.removeEventListener('online', flush);
      parting();
    };
  }, [flush, parting]);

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
      safe.current = momentOf(migrated);
      over.current = false;
      // What this device played on from that very save and could not send goes on from where it was.
      const held = heldBack(gameId, migrated);
      const on = held ? readSave(held) : null;
      sent.current = { flying: false, how: 'saved' };
      latest.current = on ?? migrated;
      setState(on ?? migrated);
      if (on) { dirty.current = true; flush(); }
    } catch {
      setError('The dale could not be reached. Check your connection, and try again.');
    }
  }, [flush]);

  const dispatch = useCallback((action: GameAction) => {
    setState(prev => {
      if (!prev) return prev;
      let next: GameState;
      try {
        next = processAction(prev, action);
      } catch (e) {
        flush();
        setBroken({ why: e });
        return prev;
      }
      if (next === prev) return prev;
      latest.current = next;
      if ((action.type === 'ADVANCE' || (action.type === 'FIGHT' && next.field?.won === prev.field?.won)) && next.status === prev.status && next.chapter.stage === prev.chapter.stage && next.saga?.ask === prev.saga?.ask) {
        dirty.current = true;
      } else {
        dirty.current = false;
        send(next);
      }
      return next;
    });
  }, [flush, send]);
  // The rules have fallen over. What was played up to then is saved, and the page says so (Fault.tsx).
  if (broken) throw broken.why;

  return { state, error, loadGame, dispatch, flush, keep };
}
