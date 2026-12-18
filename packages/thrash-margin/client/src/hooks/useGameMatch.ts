import { useCallback, useEffect, useRef, useState } from 'react';
import { migrateState, processAction } from 'shared/sim';
import type { GameAction, GameState } from 'shared/sim';
import { POLL_MS, matchApi, type MatchSeat, type MatchStatus, type MatchView } from '../lib/matchClient';
import { SESSION_EXPIRED } from '../lib/api';
import type { GameHook } from './types';

const api = matchApi<GameState>('thrash-margin');

/** What the game screen needs to know about an online match, beside the board itself. */
export interface OnlineInfo {
  matchId: string;
  status: MatchStatus;
  /** The faction this browser plays (seat 0 is faction 1, seat 1 is faction 2: api/game/match.ts). */
  faction: number;
  seats: MatchSeat[];
  isHost: boolean;
  inviteCode: string | null;
  /** The player's name for a faction, or null for a computer faction. */
  playerOf: (faction: number) => string | null;
  /** This browser's seat. */
  seat: number;
  /** The match's turn clock as the server last gave it, and when that was read. */
  turnSeat: number | null;
  turnSeats: number[];
  turnSince: string | null;
  turnHours: number | null;
  serverTime: string;
  receivedAt: number;
  /** Leave the match (the computer takes the realm); hand the stalled seat on turn to the computer. */
  leave: () => Promise<string | null>;
  handover: (seat: number) => Promise<string | null>;
}

/**
 * Online play for Thrash Margin: the same GameHook the screen already uses, driven by a match.
 *
 * The server runs every move (api/game/match.ts). This hook applies a move locally first, with the
 * same engine and from the same board, so the screen answers at once exactly as it does offline;
 * then it sends the moves to the server one at a time, in order, each carrying the version it was
 * made on. The two results cannot differ (npm run test:api plays a whole match and compares them
 * after every move), so the server's reply only confirms. If the server ever refuses a move, the
 * local board is thrown away and the server's is loaded: the server is the truth, never this tab.
 *
 * While it is the other player's turn, or the match waits in its lobby, it asks the server every few
 * seconds whether anything has changed; the "no change" answer carries no board.
 */
export function useGameMatch(matchId: string | undefined): GameHook & { online: OnlineInfo | null; reload: () => Promise<void> } {
  const [state, setState] = useState<GameState | null>(null);
  const [view, setView] = useState<MatchView<GameState> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const ref = useRef<GameState | null>(null);
  const version = useRef(0);
  const queue = useRef<GameAction[]>([]);
  const busy = useRef(false);

  const take = useCallback((m: MatchView<GameState>) => {
    setView(m);
    setReceivedAt(Date.now());
    version.current = m.version;
    const s = m.state ? migrateState(m.state) : null;
    ref.current = s;
    setState(s);
  }, []);

  const reload = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    const r = await api.get(matchId);
    setLoading(false);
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
            : r.status === 0 ? `${r.message} Your last move was not sent; the board shows the last one the server has.`
              : `${r.message} The board shows the match as the server has it.`);
          await reload();
          return;
        }
        queue.current.shift();
        version.current = r.data.version;
        const { turnSeat, turnSeats, turnSince, serverTime } = r.data;
        setView(v => (v ? { ...v, version: r.data.version, status: r.data.status, turnSeat, turnSeats: turnSeats ?? [], turnSince, serverTime } : v));
        setReceivedAt(Date.now());
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  }, [matchId, reload]);

  const dispatch = useCallback((action: GameAction) => {
    const prev = ref.current;
    const seat = view?.seat;
    if (!prev || seat === undefined || prev.activeFaction !== seat + 1) return null;
    const next = processAction(prev, action);
    if (next === prev) return null;
    ref.current = next;
    setState(next);
    setError(null);
    queue.current.push(action);
    void pump();
    return next;
  }, [view?.seat, pump]);

  useEffect(() => { void reload(); }, [reload]);

  // Ask whether anything has changed while there is nothing for this browser to do: the lobby, or
  // the other player's turn. Paused while the tab is hidden; a returning tab asks at once.
  const myTurn = !!state && !!view && state.activeFaction === view.seat + 1;
  const retired = !!view?.seats.find(x => x.seat === view.seat)?.retired;
  const waiting = !!view && (view.status === 'lobby' || (view.status === 'active' && (!myTurn || retired)));
  const live = !!view && (view.status === 'lobby' || view.status === 'active');
  useEffect(() => {
    // On your own turn it still asks, ten times less often, in case the turn was taken from you
    // (handed to the computer after the time limit) while this tab stood open.
    if (!matchId || !live) return;
    let stopped = false;
    const poll = async () => {
      if (stopped || document.hidden || busy.current) return;
      const r = await api.get(matchId, version.current);
      if (stopped || !r.ok || !r.data.match || queue.current.length) return;
      take(r.data.match);
    };
    const t = window.setInterval(() => { void poll(); }, waiting ? POLL_MS : POLL_MS * 10);
    const onShow = () => { if (!document.hidden) void poll(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { stopped = true; window.clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [matchId, live, waiting, take]);

  const leave = useCallback(async () => {
    if (!matchId) return 'No match.';
    const r = await api.leave(matchId);
    if (!r.ok) return r.message;
    await reload();
    return null;
  }, [matchId, reload]);

  const handover = useCallback(async (target: number) => {
    if (!matchId) return 'No match.';
    const r = await api.handover(matchId, target);
    await reload();
    return r.ok ? null : r.message;
  }, [matchId, reload]);

  const online: OnlineInfo | null = view && matchId ? {
    matchId,
    status: view.status,
    faction: view.seat + 1,
    seats: view.seats,
    isHost: view.seat === 0,
    inviteCode: view.inviteCode,
    playerOf: (f: number) => view.seats[f - 1]?.username ?? null,
    seat: view.seat,
    turnSeat: view.turnSeat,
    turnSeats: view.turnSeats ?? (view.turnSeat === null ? [] : [view.turnSeat]),
    turnSince: view.turnSince,
    turnHours: view.turnHours,
    serverTime: view.serverTime,
    receivedAt,
    leave,
    handover,
  } : null;

  return {
    state,
    error,
    loading,
    saveStatus: error ? 'error' : sending ? 'saving' : 'saved',
    saves: [],
    savesLoaded: true,
    // A match is created from the lobby and never replaced from the game screen.
    createGame: async () => null,
    loadGame,
    dispatch,
    // No undo online: a move the server has accepted is part of the other player's game too.
    restore: () => {},
    deleteGame: async () => {},
    online,
    reload,
  };
}
