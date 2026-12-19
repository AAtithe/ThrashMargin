import { useCallback, useEffect, useRef, useState } from 'react';
import { tryAction } from '../sim/actions';
import type { BancoView, Standing } from '../sim/online';
import type { GameAction, GameState } from '../sim/types';
import { POLL_MS, matchApi, type MatchSeat, type MatchStatus, type MatchView } from '../lib/matchClient';
import { SESSION_EXPIRED, useGameCloud } from './useGameCloud';

const api = matchApi<BancoView>('niccolo');

type GameHook = ReturnType<typeof useGameCloud>;

/** What the game screen needs to know about an online match, beside the house itself. */
export interface BancoOnline {
  matchId: string;
  status: MatchStatus;
  seat: number;
  seats: MatchSeat[];
  isHost: boolean;
  inviteCode: string | null;
  name: string | null;
  /** Every house at the table: name, net worth, and whether its week is in. */
  table: BancoView['table'];
  /** This house's week is in: no more orders until the week turns. */
  ended: boolean;
  /** Set once the match is decided: the final standings, best first. */
  result: Standing[] | null;
  turnSeat: number | null;
  turnSeats: number[];
  turnSince: string | null;
  turnHours: number | null;
  serverTime: string;
  receivedAt: number;
  /** Orders are still on their way to the server. */
  sending: boolean;
  endWeek: () => Promise<void>;
  leave: () => Promise<string | null>;
  handover: (seat: number) => Promise<string | null>;
}

/**
 * Banco di Niccolò online: the same interface the game screen takes from a save, driven by a match.
 *
 * The screen's state is this seat's own house, as the server's view gives it. An order runs at once
 * against that house through the single-player engine (`tryAction`), exactly as the server will run
 * it (the house carries its own dice in the view, so even an id drawn for a new loan matches), then
 * goes to the server; the screen shows the engine's own reason if it is refused. The week's advance
 * becomes ending this house's week: the orders still on their way are sent first, then END_WEEK, and
 * the match is read again. While the week is in and the others are still giving theirs, or the
 * match waits in its lobby, it asks the server every few seconds whether anything has changed.
 */
export function useBancoMatch(matchId: string | undefined): GameHook & { online: BancoOnline | null; reload: () => Promise<void> } {
  const [view, setView] = useState<MatchView<BancoView> | null>(null);
  const [house, setHouse] = useState<GameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const ref = useRef<GameState | null>(null);
  const version = useRef(0);
  const queue = useRef<GameAction[]>([]);
  const busy = useRef(false);

  const take = useCallback((m: MatchView<BancoView>) => {
    setView(m);
    setReceivedAt(Date.now());
    version.current = m.version;
    const h = m.state ? m.state.house : null;
    ref.current = h;
    setHouse(h);
  }, []);

  const reload = useCallback(async () => {
    if (!matchId) return;
    const r = await api.get(matchId);
    if (r.ok && r.data.match) { setError(null); take(r.data.match); return; }
    if (!r.ok) setError(r.code === 'signed_out' ? SESSION_EXPIRED : r.message);
  }, [matchId, take]);

  /** Sends queued orders one at a time. On a refusal, drops the rest and reads the match again. */
  const pump = useCallback(async () => {
    if (busy.current || !matchId) return;
    busy.current = true;
    setSending(true);
    try {
      while (queue.current.length) {
        const r = await api.act(matchId, queue.current[0]);
        if (!r.ok) {
          queue.current = [];
          setError(r.code === 'signed_out' ? SESSION_EXPIRED
            : r.status === 0 ? `${r.message} Your last order was not sent; the house shows the last one the server has.`
              : `${r.message} The house shows the match as the server has it.`);
          await reload();
          return;
        }
        queue.current.shift();
        version.current = r.data.version;
        // Once nothing else is on its way, take the house as the server has it. The two agree on
        // every order; this keeps them agreeing even if some rule ever turned on the order of an
        // object's keys, which Postgres does not keep.
        if (!queue.current.length && r.data.state?.house) {
          ref.current = r.data.state.house;
          setHouse(r.data.state.house);
        }
      }
    } finally {
      busy.current = false;
      setSending(false);
    }
  }, [matchId, reload]);

  const drained = useCallback(async () => {
    await pump();
    while (busy.current) await new Promise(r => window.setTimeout(r, 50));
  }, [pump]);

  const endWeek = useCallback(async () => {
    if (!matchId) return;
    await drained();
    const r = await api.act(matchId, { type: 'END_WEEK' });
    if (!r.ok) setError(r.message);
    else setError(null);
    await reload();
  }, [matchId, drained, reload]);

  const ended = !!view?.state?.ended;
  const dispatch = useCallback((action: GameAction) => {
    const prev = ref.current;
    if (!prev || view?.status !== 'active') return;
    if (ended) { setError('Your week is in. The week turns when every house has ended theirs.'); return; }
    if (action.type === 'ADVANCE_WEEK') { void endWeek(); return; }
    const r = tryAction(prev, action);
    if (r.refusal) { setError(r.refusal); return; }
    if (r.state === prev) return;
    ref.current = r.state;
    setHouse(r.state);
    setError(null);
    queue.current.push(action);
    void pump();
  }, [view?.status, ended, endWeek, pump]);

  useEffect(() => { void reload(); }, [reload]);

  // While there is nothing for this house to do (the lobby, or its week in), ask every few seconds;
  // during its own week, ten times less often, in case its seat was handed over or the match ended.
  const live = !!view && (view.status === 'lobby' || view.status === 'active');
  const waiting = !!view && (view.status === 'lobby' || ended);
  useEffect(() => {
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

  const online: BancoOnline | null = view && matchId ? {
    matchId,
    status: view.status,
    seat: view.seat,
    seats: view.seats,
    isHost: view.seat === 0,
    inviteCode: view.inviteCode,
    name: view.name,
    table: view.state?.table ?? [],
    ended,
    result: view.state?.result ?? null,
    turnSeat: view.turnSeat,
    turnSeats: view.turnSeats ?? (view.turnSeat === null ? [] : [view.turnSeat]),
    turnSince: view.turnSince,
    turnHours: view.turnHours,
    serverTime: view.serverTime,
    receivedAt,
    sending,
    endWeek,
    leave,
    handover,
  } : null;

  return {
    state: house,
    error,
    savesLoaded: true,
    saves: [],
    // A match is created from the lobby, and never deleted from the game screen: Leave match is.
    createGame: (async () => null) as unknown as GameHook['createGame'],
    loadGame: (async () => { await reload(); }) as unknown as GameHook['loadGame'],
    dispatch,
    deleteGame: (async () => {}) as unknown as GameHook['deleteGame'],
    online,
    reload,
  };
}
