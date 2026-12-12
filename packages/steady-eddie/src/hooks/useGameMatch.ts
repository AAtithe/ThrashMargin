import { useCallback, useEffect, useRef, useState } from 'react';
import { migrateState } from '../sim/state';
import { applyOnline, haulierOfSeat, isSeatsTurn } from '../sim/online';
import type { GameAction, GameState } from '../sim/types';
import { POLL_MS, matchApi, type MatchSeat, type MatchStatus, type MatchView } from '../lib/matchClient';
import { SESSION_EXPIRED } from './useGameCloud';
import type { GameHook } from './useGameHybrid';

const api = matchApi<GameState>('steady-eddie');

/** What the game screen needs to know about an online match, beside the board itself. */
export interface OnlineInfo {
  matchId: string;
  status: MatchStatus;
  /** The haulier this browser plays (seat 0 is p1: src/sim/online.ts). */
  haulierId: string;
  seats: MatchSeat[];
  isHost: boolean;
  inviteCode: string | null;
}

/**
 * Online play for Steady Eddie (forked from The Tea Race's hook; keep the two in step): the same GameHook the screen already uses, driven by a match.
 *
 * The server runs every move with src/sim/online.ts. This hook runs the same function first, from the
 * same board, so the screen answers at once exactly as it does offline; then it sends the moves to the
 * server one at a time, in order, each carrying the version it was made on. The two results cannot
 * differ (the harness and npm run test:api both check it), so the server's reply only confirms. If the
 * server ever refuses a move, the local board is thrown away and the server's is loaded.
 *
 * While another haulier has the turn, or the match waits in its lobby, it asks the server every few
 * seconds whether anything has changed; the "no change" answer carries no board.
 */
export function useGameMatch(matchId: string | undefined): GameHook & { online: OnlineInfo | null; reload: () => Promise<void>; sending: boolean } {
  const [state, setState] = useState<GameState | null>(null);
  const [view, setView] = useState<MatchView<GameState> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const ref = useRef<GameState | null>(null);
  const version = useRef(0);
  const queue = useRef<GameAction[]>([]);
  const busy = useRef(false);

  const take = useCallback((m: MatchView<GameState>) => {
    setView(m);
    version.current = m.version;
    const s = m.state ? migrateState(m.state) : null;
    ref.current = s;
    setState(s);
  }, []);

  const reload = useCallback(async () => {
    if (!matchId) return;
    const r = await api.get(matchId);
    if (r.ok && r.data.match) { setError(null); take(r.data.match); return; }
    if (!r.ok) setError(r.code === 'signed_out' ? SESSION_EXPIRED : r.message);
  }, [matchId, take]);

  const loadGame = useCallback(async (_id: string) => { await reload(); }, [reload]);

  /** Sends queued moves one at a time. On a refusal, drops the rest and loads the server's board. */
  const pump = useCallback(async () => {
    if (busy.current || !matchId) return;
    busy.current = true;
    setSending(true);
    try {
      while (queue.current.length) {
        const action = queue.current[0];
        const r = await api.act(matchId, action, version.current);
        if (!r.ok) {
          queue.current = [];
          setError(r.code === 'signed_out' ? SESSION_EXPIRED
            : r.status === 0 ? `${r.message} Your last order was not sent; the board shows the last one the server has.`
              : `${r.message} The board shows the match as the server has it.`);
          await reload();
          return;
        }
        queue.current.shift();
        version.current = r.data.version;
        setView(v => (v ? { ...v, version: r.data.version, status: r.data.status } : v));
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  }, [matchId, reload]);

  const seat = view?.seat;
  const dispatch = useCallback((action: GameAction) => {
    const prev = ref.current;
    if (!prev || seat === undefined) return;
    const next = applyOnline(prev, seat, action);
    if (next === prev) return;
    ref.current = next;
    setState(next);
    setError(null);
    queue.current.push(action);
    void pump();
  }, [seat, pump]);

  useEffect(() => { void reload(); }, [reload]);

  // Ask whether anything has changed while there is nothing for this browser to do: the lobby, or
  // another haulier's turn. Paused while the tab is hidden; a returning tab asks at once.
  const myTurn = !!state && seat !== undefined && isSeatsTurn(state, seat);
  const waiting = !!view && (view.status === 'lobby' || (view.status === 'active' && !myTurn));
  useEffect(() => {
    if (!matchId || !waiting) return;
    let stopped = false;
    const poll = async () => {
      if (stopped || document.hidden || busy.current) return;
      const r = await api.get(matchId, version.current);
      if (stopped || !r.ok || !r.data.match || queue.current.length) return;
      take(r.data.match);
    };
    const t = window.setInterval(() => { void poll(); }, POLL_MS);
    const onShow = () => { if (!document.hidden) void poll(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { stopped = true; window.clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [matchId, waiting, take]);

  const online: OnlineInfo | null = view && matchId ? {
    matchId,
    status: view.status,
    haulierId: haulierOfSeat(view.seat),
    seats: view.seats,
    isHost: view.seat === 0,
    inviteCode: view.inviteCode,
  } : null;

  return {
    state,
    error,
    saves: [],
    savesLoaded: true,
    // A match is created from the lobby and never replaced from the game screen.
    createGame: async () => null,
    loadGame,
    dispatch,
    deleteGame: async () => {},
    online,
    reload,
    sending,
  };
}
