import { useCallback, useEffect, useState, useRef } from 'react';
import { processAction } from '../sim/actions';
import { isCurrentShape, migrateState } from '../sim/state';
import { API, authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import type { GameAction, GameState } from '../sim/types';
import type { SaveMeta } from './useGameLocal';
import type { HouseBoard, Lot, Rival } from './useGameHybrid';
import { createSaver, SAVE_ERRORS, SAVE_MESSAGES, type Saver } from '../lib/saveQueue';

/** See Steady Eddie's useGameCloud for why an expired token is reported rather than cleared. */
export const SESSION_EXPIRED =
  'Your sign-in has expired. Use "Sign out" above, then sign in again to reach your characters.';

const ENDPOINT = `${API}/api/play/niccolo-rising`;

/**
 * Cloud persistence for signed-in players, in the shared `games` table (`game = 'niccolo_rising'`).
 * For an ordinary character the client is authoritative and mirrors each accepted action's state to
 * the server. A rejected action, or a TICK that changed nothing, returns the same object and is never
 * written.
 *
 * A character kept by the server (GameState.keptByServer) is never saved from here. Each action is
 * shown at once with the same reducer and the browser's clock, then sent on its own, in order, to
 * `act=1`, where the server runs it at its own time; once nothing is left to send, the screen takes
 * the server's character, so the server's clock is the one that counts. A refusal shows the
 * reducer's own reason and the server's character. TICKs stay here: they only move bars and timers,
 * which every action brings up to date on the server anyway.
 */
export function useGameCloud() {
  const [state, setState] = useState<GameState | null>(null);
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  // False until the first list request has answered, either way: the lobby shows placeholder rows
  // until then, so an empty list is never mistaken for "you have no saved games".
  const [savesLoaded, setSavesLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sendQueue = useRef<GameAction[]>([]);
  const sending = useRef(false);

  // Saves go through one queue: one request in flight, always the latest state, carrying the
  // version the game was loaded at, so another tab's newer progress is never overwritten
  // (lib/saveQueue.ts). Kept in a ref so every render shares it.
  const afterSave = useRef<() => void>(() => {});
  const saver = useRef<Saver | null>(null);
  if (!saver.current) {
    saver.current = createSaver(ENDPOINT, authHeaders, outcome => {
      if (outcome === 'saved') {
        setError(prev => (prev && SAVE_ERRORS.has(prev) ? null : prev));
        afterSave.current();
      } else {
        setError(outcome === 'expired' ? SESSION_EXPIRED : SAVE_MESSAGES[outcome]);
      }
    });
  }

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
    async (name?: string, seed?: string, keptByServer = false): Promise<string | null> => {
      setError(null);
      try {
        const res = await fetch(ENDPOINT, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ name, seed, keptByServer }) });
        if (res.status === 401) {
          setError(SESSION_EXPIRED);
          return null;
        }
        const data = await readJson(res);
        if (!data) { setError(serverFailure('creating the character', res)); return null; }
        if (!res.ok) {
          setError(data.message ?? 'Failed to create the character');
          return null;
        }
        setState(data.state);
        saver.current?.reset(data.gameId, data.version);
        await fetchSaves();
        return data.gameId as string;
      } catch {
        setError('Network error: failed to create the character');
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
      if (!data) { setError(serverFailure('loading the character', res)); return; }
      if (!res.ok) {
        setError(data.message ?? 'Failed to load the character');
        return;
      }
      const migrated = migrateState(data.state);
      if (!isCurrentShape(migrated)) {
        setError('That character is from an older version of the game');
        return;
      }
      saver.current?.reset(gameId, data.version);
      setState(migrated);
    } catch {
      setError('Network error: failed to load the character');
    }
  }, []);

  /** Sends a kept character's actions one at a time; see the comment at the top. */
  const pump = useCallback(async (gameId: string) => {
    if (sending.current) return;
    sending.current = true;
    try {
      while (sendQueue.current.length) {
        const action = sendQueue.current[0];
        let res: Response;
        try {
          res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}&act=1`, {
            method: 'POST', headers: authHeaders(), body: JSON.stringify({ action }),
          });
        } catch {
          sendQueue.current = [];
          setError('Network error: your last action was not sent. The character shows the last one the server has.');
          await loadGame(gameId);
          return;
        }
        if (res.status === 401) { sendQueue.current = []; setError(SESSION_EXPIRED); return; }
        const data = await readJson(res);
        if (!res.ok || !data) {
          sendQueue.current = [];
          setError(data?.message ?? serverFailure('sending that action', res));
          if (data?.state) setState(migrateState(data.state));
          else await loadGame(gameId);
          return;
        }
        sendQueue.current.shift();
        // Take the server's character once nothing else is on its way, so the server's clock counts.
        if (!sendQueue.current.length) setState(migrateState(data.state));
      }
    } finally {
      sending.current = false;
    }
  }, [loadGame]);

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
      if (prev.keptByServer) {
        if (action.type !== 'TICK') {
          sendQueue.current.push(action);
          void pump(prev.id);
        }
        return next;
      }
      saver.current?.save(next.id, next);
      return next;
    });
  }, [pump]);

  const deleteGame = useCallback(async (gameId: string) => {
    try {
      await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}`, { method: 'DELETE', headers: authHeaders() });
      setSaves(prev => prev.filter(s => s.id !== gameId));
    } catch {
      /* ignore */
    }
  }, []);

  /** Other accounts' kept characters this kept character could duel (api/game/index.ts, rivals=1). */
  const listRivals = useCallback(async (gameId: string): Promise<Rival[] | string> => {
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}&rivals=1`, { headers: authHeaders() });
      if (res.status === 401) return SESSION_EXPIRED;
      const data = await readJson(res);
      if (!res.ok || !data) return data?.message ?? serverFailure('listing rivals', res);
      return Array.isArray(data.rivals) ? data.rivals : [];
    } catch {
      return 'Network error: could not list the other players.';
    }
  }, []);

  /**
   * A duel with another account's kept character, run by the server against both stored characters
   * at its own time. Any of this character's actions still on their way go first. The server's
   * character, as the fight left it, replaces this one either way.
   */
  const duelRival = useCallback(async (gameId: string, rivalId: string): Promise<string | null> => {
    while (sending.current || sendQueue.current.length) await new Promise(r => window.setTimeout(r, 50));
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}&duel=${encodeURIComponent(rivalId)}`, {
        method: 'POST', headers: authHeaders(),
      });
      if (res.status === 401) return SESSION_EXPIRED;
      const data = await readJson(res);
      if (data?.state) setState(migrateState(data.state));
      if (!res.ok || !data) return data?.message ?? serverFailure('fighting that duel', res);
      return null;
    } catch {
      return 'Network error: the duel was not fought.';
    }
  }, []);

  /**
   * One market request (api/game/index.ts): any actions still on their way go first, and the
   * character the server answers with, changed or not, replaces this one.
   */
  const marketCall = useCallback(async (gameId: string, query: string, body?: unknown): Promise<string | null> => {
    while (sending.current || sendQueue.current.length) await new Promise(r => window.setTimeout(r, 50));
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}&${query}`, {
        method: 'POST', headers: authHeaders(), ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      if (res.status === 401) return SESSION_EXPIRED;
      const data = await readJson(res);
      if (data?.state) setState(migrateState(data.state));
      if (!res.ok || !data) return data?.message ?? serverFailure('trading at the Waterhalle', res);
      return null;
    } catch {
      return 'Network error: nothing was traded.';
    }
  }, []);

  const listLots = useCallback(async (gameId: string): Promise<Lot[] | string> => {
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}&market=1`, { headers: authHeaders() });
      if (res.status === 401) return SESSION_EXPIRED;
      const data = await readJson(res);
      if (!res.ok || !data) return data?.message ?? serverFailure('reading the market', res);
      return Array.isArray(data.listings) ? data.listings : [];
    } catch {
      return 'Network error: could not read the market.';
    }
  }, []);
  const putUpLot = useCallback((gameId: string, itemId: string, qty: number, price: number) =>
    marketCall(gameId, 'stall=1', { itemId, qty, price }), [marketCall]);
  const takeDownLot = useCallback((gameId: string, lotId: string) =>
    marketCall(gameId, `unstall=${encodeURIComponent(lotId)}`), [marketCall]);
  const buyLot = useCallback((gameId: string, lotId: string, qty: number) =>
    marketCall(gameId, `purchase=${encodeURIComponent(lotId)}`, { qty }), [marketCall]);

  const listHouses = useCallback(async (gameId: string): Promise<HouseBoard | string> => {
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(gameId)}&houses=1`, { headers: authHeaders() });
      if (res.status === 401) return SESSION_EXPIRED;
      const data = await readJson(res);
      if (!res.ok || !data) return data?.message ?? serverFailure('reading the houses', res);
      return { houses: Array.isArray(data.houses) ? data.houses : [], house: data.house ?? null };
    } catch {
      return 'Network error: could not read the houses.';
    }
  }, []);
  const foundHouse = useCallback((gameId: string, name: string) => marketCall(gameId, 'found=1', { name }), [marketCall]);
  const joinHouse = useCallback((gameId: string, code: string) => marketCall(gameId, 'join=1', { code }), [marketCall]);
  const quitHouse = useCallback((gameId: string) => marketCall(gameId, 'quit=1'), [marketCall]);
  const expelMember = useCallback((gameId: string, memberId: string) =>
    marketCall(gameId, `expel=${encodeURIComponent(memberId)}`), [marketCall]);

  return {
    state, error, savesLoaded, saves, createGame, loadGame, dispatch, deleteGame, listRivals, duelRival,
    listLots, putUpLot, takeDownLot, buyLot, listHouses, foundHouse, joinHouse, quitHouse, expelMember,
  };
}
