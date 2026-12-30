import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../lib/Kit';
import { LoadingScreen } from '../lib/Loading';
import { matchApi, showCode, POLL_MS, type MatchView } from '../lib/matchClient';
import { getStoredUser } from '../lib/portalAuth';
import PortalNav from '../components/PortalNav';
import { Modal } from '../components/Reports';
import { HouseLink, type RelayClock } from '../online/houseLink';
import { houseView } from '../sim/online';
import { CLOSE_OUT_MS, houseWinner, openingHouseGame, seatHouses, type HouseOnline } from '../sim/onlineMatch';
import { isCurrentShape } from '../sim/state';
import { d, Title } from '../components/ui';
import { formatDate, HOUSES } from '../sim/content';
import type { GameAction, GameState } from '../sim/types';
import { netWorth } from '../sim/world';
import { FONT, UI } from '../theme';
import GameScreen, { type OnlineSeat } from './GameScreen';

const api = matchApi<HouseOnline>('house-of-niccolo');

/**
 * The speed buttons' paces online, in days a second, as the relay's milliseconds a day. The relay keeps a
 * pace within a quarter and four times the House's own (a day a second), so Very fast is four days a
 * second here rather than the eight of a game alone, and Fast two.
 */
const RATES = [0, 0.5, 1, 2, 4];
const msFor = (i: number) => Math.round(1000 / RATES[i]);
/** The button nearest the relay's clock: 0 while paused. */
function speedIndexOf(c: RelayClock | null): number {
  if (!c) return 0;
  if (c.pausedBy !== null) return 0;
  const rate = 1000 / c.ms;
  let best = 1;
  for (let i = 1; i < RATES.length; i++) if (Math.abs(Math.log(RATES[i] / rate)) < Math.abs(Math.log(RATES[best] / rate))) best = i;
  return best;
}
const SPEED_NAMES = ['Paused', 'Slow', 'Normal', 'Fast', 'Very fast'];
const PLACE = ['1st', '2nd', '3rd', '4th'];

/**
 * An online game of the House (multiplayer-scope.md §4.6), at /online/:id. While the match waits in its
 * lobby this shows its invite code, who is in, and Start for the host; once it runs, the game itself, from
 * this seat's own house (GameScreen with `online`), played in step with the others through the relay
 * (online/houseLink.ts); once over, how it ended.
 *
 * The portal keeps the record (src/sim/onlineMatch.ts) and the agreed save point; every browser builds the
 * same game from them and plays it in step through the relay. Each offers a save point every game month,
 * and reports the winner its game reached; the portal settles the result from every report.
 */
export default function OnlineHouse() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const user = getStoredUser();
  const [match, setMatch] = useState<MatchView<HouseOnline> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const read = useCallback(async () => {
    const r = await api.get(id);
    if (r.ok && r.data.match) {
      setMatch(r.data.match);
      setError(null);
    } else if (!r.ok) setError(r.message);
  }, [id]);

  useEffect(() => {
    if (!user) {
      navigate('/', { replace: true });
      return;
    }
    void read();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [read, attempt]);

  const waiting = match?.status === 'lobby';
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => void read(), POLL_MS);
    return () => window.clearInterval(t);
  }, [waiting, read]);

  if (!match) {
    return (
      <div style={SHELL}>
        <PortalNav variant="header" />
        <LoadingScreen
          fullPage={false}
          motif="ledger"
          caption="Finding the table…"
          error={error}
          actions={
            <>
              <Button tone="primary" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
              <Link to="/" style={{ color: UI.brass, fontSize: '0.85rem', alignSelf: 'center' }}>← Back to your houses</Link>
            </>
          }
        />
        <PortalNav variant="footer" />
      </div>
    );
  }

  const o = match.state;
  if (match.status === 'active' && o && o.status === 'playing' && !o.gone[match.seat]) {
    return <Playing key={match.id} match={match} onSettled={() => void read()} />;
  }

  const full = match.seats.every(s => s.userId);
  const isHost = match.hostId === user?.userId;
  const houses = seatHouses(match.seats.length);
  const start = async () => {
    setBusy(true);
    const r = await api.start(match.id);
    setBusy(false);
    if (!r.ok) setError(r.message);
    void read();
  };
  const leave = async () => {
    setBusy(true);
    await api.leave(match.id);
    navigate('/');
  };
  return (
    <div style={SHELL}>
      <PortalNav variant="header" />
      <main style={PAGE}>
        <div style={CARD} className="hn-parchment" data-testid="hn-online-card">
          <p style={KICKER}>The House of Niccolò · Online</p>
          <h1 style={TITLE}>{match.name ?? 'Online fortunes'}</h1>
          {match.status === 'lobby' ? (
            <>
              <p style={TEXT}>
                {full
                  ? 'Every merchant is at the table.'
                  : 'Send the others this code. They join from The House of Niccolò’s lobby, under Online fortunes.'}
              </p>
              {match.inviteCode && <p style={CODE} data-testid="hn-online-code">{showCode(match.inviteCode)}</p>}
              <ul style={{ ...TEXT, paddingLeft: '1.1rem' }}>
                {match.seats.map(s => (
                  <li key={s.seat}>
                    {s.username ?? 'Waiting for a merchant'}
                    <span style={{ color: UI.textFaint }}> · {houseName(houses[s.seat])}</span>
                  </li>
                ))}
              </ul>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {isHost && (
                  <Button tone="primary" data-testid="hn-online-start" disabled={!full || busy}
                    disabledReason={!full ? 'Waiting for every seat to be taken.' : undefined} onClick={() => void start()}>
                    Open the books
                  </Button>
                )}
                <Button data-testid="hn-online-leave" disabled={busy} onClick={() => void leave()}>{isHost ? 'Close the table' : 'Leave'}</Button>
              </div>
              {!isHost && full && <p style={TEXT}>Waiting for the host to begin.</p>}
            </>
          ) : (
            <p style={TEXT} data-testid="hn-online-result">{resultText(match)}</p>
          )}
          {error && <p role="alert" style={ALERT}>{error}</p>}
          <Link to="/" style={{ color: UI.brass, fontSize: '0.9rem' }}>← Back to your houses</Link>
        </div>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}

/** How long the table waits before emailing whoever is missing, so people sitting down together are not. */
const CALL_GRACE_MS = 20_000;

/** How long until the relay closes out whoever the table waits for: "4:12". */
function countdown(since: number | null): string {
  const left = Math.max(0, CLOSE_OUT_MS - (since === null ? 0 : Date.now() - since));
  const sec = Math.ceil(left / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

const houseName = (h: string) => (h === 'player' ? 'The Charetty house' : HOUSES.find(x => x.id === h)?.name ?? h);

function resultText(match: MatchView<HouseOnline>): string {
  const o = match.state;
  if (!o) return 'The game is over.';
  if (match.seats[match.seat]?.retired === 'closed') {
    return 'You were away more than five minutes while the others waited, so the table played on without you: you are out of this game, and your house was handed on. The result shows here once it is over.';
  }
  if (o.status === 'playing' && o.gone[match.seat]) return 'You left the table. The game goes on without you: the result shows here once it is over.';
  if (o.status === 'disputed') return 'The games at the table disagreed about who won, so nobody is credited.';
  if (o.winner === match.seat) return 'Your house is the richest at the table. The game is yours.';
  if (o.winner !== null) return `${o.names[o.winner]}’s house is the richest at the table.`;
  return 'The game is over.';
}

/** The game itself, while the match runs. */
function Playing({ match, onSettled }: { match: MatchView<HouseOnline>; onSettled: () => void }) {
  const navigate = useNavigate();
  const record = match.state!;
  const seat = match.seat;
  const houses = useMemo(() => seatHouses(record.names.length), [record.names.length]);
  const me = houses[seat];
  // Built once per match: a fresh read of the record must never restart the game.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const opening = useMemo(() => openingHouseGame(record, match.id), [match.id]);
  const [, setFrame] = useState(0);
  const [link, setLink] = useState<HouseLink | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const reported = useRef(false);
  const versionRef = useRef(match.version);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  /** When the game last moved a day, for smoothing the map between days. */
  const dayAt = useRef({ day: -1, at: 0 });

  // Opens from the agreed save point if there is one, else from the opening game; the link lives as long as
  // this screen (opened by an effect, so React's deliberate second mount closes the first).
  useEffect(() => {
    let live = true;
    let made: HouseLink | null = null;
    void (async () => {
      const sp = await api.savePoint(match.id);
      if (!live) return;
      if (!sp.ok) {
        setLoadError(sp.message);
        return;
      }
      const saved = sp.data.state;
      const start = saved && isCurrentShape(saved) && sp.data.tick > 0 && (saved as GameState).day === opening.day + sp.data.tick ? (saved as GameState) : opening;
      made = new HouseLink({
        start, openingDay: opening.day, houses, seat,
        winnerOf: s => houseWinner(s, record),
        getTicket: async () => {
          const r = await api.ticket(match.id);
          return r.ok ? { ticket: r.data.ticket, url: r.data.url } : r.message;
        },
        onChange: () => setFrame(n => (n + 1) % 1_000_000),
        onDropped: reason => setNote(reason),
        // The relay closed someone out: pass its signed word on, so the portal retires the seat too. Every
        // browser at the table does; the second and later are refused harmlessly.
        onClosedOut: (closed, proof) => { void api.closeOut(match.id, closed, proof).then(() => settled.current()); },
        // A save point every game month: this seat's word and the game itself. The portal keeps it once
        // every seat still in has said the same; a failure is harmless (the next month tries again).
        onSavePoint: (tick, hash, state) => { void api.checkpoint(match.id, tick, hash, state); },
        onEnd: winner => {
          if (reported.current) return;
          reported.current = true;
          const send = (tries: number): void => {
            void api.get(match.id).then(g => {
              if (g.ok && g.data.match && (g.data.match.status !== 'active' || g.data.match.state?.status !== 'playing')) return settled.current();
              void api.act(match.id, { type: 'report', winner }).then(r => {
                if (r.ok || r.code === 'not_active') settled.current();
                else if (r.status === 0 && tries > 1) window.setTimeout(() => send(tries - 1), 2000);
              });
            });
          };
          send(5);
        },
      });
      setLink(made);
    })();
    return () => {
      live = false;
      made?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id, seat]);

  // The game moves as the relay's frames come: pumped four times a second, as the screen's own clock runs.
  useEffect(() => {
    if (!link) return;
    const t = window.setInterval(() => {
      const moved = link.pump();
      if (link.state.day !== dayAt.current.day) dayAt.current = { day: link.state.day, at: performance.now() };
      if (moved || link.clock) setFrame(n => (n + 1) % 1_000_000);
    }, 250);
    return () => window.clearInterval(t);
  }, [link]);

  // Someone leaving ends a game of two on the portal, not in the game: watch for it.
  useEffect(() => {
    const t = window.setInterval(() => {
      void api.get(match.id, versionRef.current).then(r => {
        if (!r.ok || !r.data.match) return;
        versionRef.current = r.data.match.version;
        if (r.data.match.status !== 'active' || r.data.match.state?.status !== 'playing') settled.current();
      });
    }, POLL_MS);
    return () => window.clearInterval(t);
  }, [match.id]);

  // The table calls whoever it waits for (an email each, at most every half hour, on the server), once per
  // spell of waiting: without it someone could be closed out without knowing the table had sat down.
  const [called, setCalled] = useState<string[]>([]);
  const callFor = useRef<number | null>(null);
  const waitingSince = link?.waitingSince ?? null;
  const missingKey = link?.missing.join(',') ?? '';
  useEffect(() => {
    if (!link || waitingSince === null || callFor.current === waitingSince || !missingKey) return;
    // A grace of CALL_GRACE_MS first: people sitting down together are never emailed.
    const t = window.setTimeout(() => {
      if (link.waitingSince !== waitingSince || !link.missing.length) return;
      callFor.current = waitingSince;
      void api.summon(match.id, link.missing).then(r => { if (r.ok) setCalled(r.data.emailed ?? []); });
    }, Math.max(0, CALL_GRACE_MS - (Date.now() - waitingSince)));
    return () => window.clearTimeout(t);
  }, [link, waitingSince, missingKey, match.id]);
  useEffect(() => { if (waitingSince === null) setCalled([]); }, [waitingSince]);

  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), 5000);
    return () => window.clearTimeout(t);
  }, [note]);

  const full = link?.state ?? null;
  // This seat's own view, rebuilt only when the game moves (a whole view per render would be waste).
  const view = useMemo(() => (full ? houseView(full, me) : null), [full, me]);
  const ruined = !!full?.ruined?.includes(me);

  const order = useCallback((a: GameAction): string | null => {
    if (!link) return 'Not connected yet.';
    if (left) return 'You have left the table.';
    if (link.state.ruined?.includes(me)) return 'Your house was broken up by the Medici. You can watch the others play on.';
    if (link.winner !== null) return 'The game is over.';
    if (a.type === 'ADVANCE') return null;
    return link.order(a) ? null : link.status === 'connecting' ? 'Reconnecting: try again in a moment.' : 'The order could not be sent.';
  }, [link, left, me]);

  const chooseSpeed = useCallback((i: number) => {
    if (!link?.clock) return;
    const paused = link.clock.pausedBy !== null;
    if (i === 0) {
      if (!paused) {
        if ((link.clock.pausesLeft[seat] ?? 0) <= 0) setNote('You have used your three pauses.');
        else link.pause();
      }
      return;
    }
    if (paused) link.resume();
    link.speed(msFor(i));
  }, [link, seat]);

  if (!link || !full || !view) {
    return (
      <div style={SHELL}>
        <PortalNav variant="header" />
        <LoadingScreen fullPage={false} motif="ledger" caption="Taking your seat at the table…" error={loadError}
          actions={<Link to="/" style={{ color: UI.brass, fontSize: '0.85rem' }}>← Back to your houses</Link>} />
        <PortalNav variant="footer" />
      </div>
    );
  }

  const clock = link.clock;
  const names = record.names;
  const sIdx = speedIndexOf(clock);
  const myPref = clock?.prefs[seat];
  const slowest = clock && myPref !== undefined && clock.ms > myPref ? clock.prefs.indexOf(clock.ms) : -1;
  const clockLabel = !clock
    ? 'Waiting for the clock'
    : clock.pausedBy !== null
      ? clock.pausedBy === seat ? 'Paused by you' : `Paused by ${names[clock.pausedBy]}`
      : `${SPEED_NAMES[sIdx]} pace${slowest >= 0 && slowest !== seat ? `, as ${names[slowest]} asks` : ''}`;
  const frac = clock && clock.pausedBy === null && link.status === 'playing' && link.behind <= 1
    ? Math.min(0.95, (performance.now() - dayAt.current.at) / clock.ms)
    : 0;

  // The people's houses, richest first: the place in the header and the table in the bar.
  const standings = houses
    .map((h, i) => ({ i, h, name: names[i], worth: netWorth(full, h), out: !!full.ruined?.includes(h) || !!full.left?.includes(h) || !!record.gone[i], gone: !!full.left?.includes(h) }))
    .sort((a, b) => Number(a.out) - Number(b.out) || b.worth - a.worth);
  const myPlace = standings.findIndex(x => x.i === seat);
  const place = ruined
    ? { value: 'Out', full: 'Your house was broken up', tone: 'warn' as const }
    : { value: PLACE[myPlace] ?? '-', full: `${PLACE[myPlace]} of the ${houses.length} houses played by people`, tone: myPlace === 0 ? undefined : ('warn' as const) };

  const statusText = left
    ? 'You have left the table.'
    : link.status === 'refused'
      ? link.reason
      : link.status === 'desync'
        ? 'The games at the table have gone out of step: it cannot go on.'
        : link.status === 'connecting'
          ? 'Connecting…'
          : link.status === 'waiting'
            ? `Waiting for ${link.missing.map(k => names[k]).join(' and ')}: the table plays on without them in ${countdown(link.waitingSince)}`
            : link.behind > 7
              ? `Catching up: ${formatDate(view.day)}…`
              : ruined
                ? 'Your house is out. The others play on.'
                : `At the table with ${names.filter((_, k) => k !== seat).join(' and ')}`;
  const inFlight = link.inFlight;
  // Those emailed who are still missing (someone who has since sat down is not named).
  const stillCalled = link.status === 'waiting' ? called.filter(n => link.missing.some(k => names[k] === n)) : [];

  const bar = (
    <div className="hn-online-bar" data-testid="hn-online-bar" data-status={link.status} role="status">
      <span className="hn-online-status">{statusText}</span>
      {stillCalled.length > 0 && <span className="hn-online-flight">{stillCalled.join(' and ')} {stillCalled.length > 1 ? 'have' : 'has'} been emailed</span>}
      {inFlight > 0 && <span className="hn-online-flight">{inFlight === 1 ? 'An order on its way' : `${inFlight} orders on their way`}</span>}
      <span className="hn-online-table">
        {standings.map(x => (
          <span key={x.i} className={`hn-online-house${x.i === seat ? ' is-me' : ''}${x.out ? ' is-out' : ''}`}>
            {x.name}{x.gone ? ' (left)' : x.out ? ' (out)' : ''} {d(x.worth)}
          </span>
        ))}
      </span>
      {note && <span className="hn-online-note" role="alert">{note}</span>}
    </div>
  );

  const leave = async () => {
    link.leave();
    if (link.winner !== null) { navigate('/'); return; }
    setLeft(true);
    await api.leave(match.id);
    navigate('/');
  };
  const menu = (close: () => void) => (
    <LeaveMenu pausesLeft={clock?.pausesLeft[seat] ?? 0} player={me === 'player'} onLeave={() => void leave()} onClose={close} />
  );

  const over = link.winner !== null ? (
    <Modal title={link.winner === seat ? 'The richest house at the table' : `${names[link.winner]} wins`} kicker={`The House of Niccolò · ${formatDate(full.day)}`}
      onClose={() => navigate('/')} button="Back to your houses">
      <p>
        {link.winner === seat
          ? 'Of the houses played by people, yours is worth the most. The game is yours.'
          : `Of the houses played by people, ${names[link.winner]}’s is worth the most.`}
      </p>
      <ol>
        {standings.map(x => <li key={x.i}>{x.name}{x.gone ? ', left the table' : x.out ? ', broken up' : ''}: {d(x.worth)}</li>)}
      </ol>
      <p className="hn-soft">Every browser at the table reports this; the portal records it once they agree.</p>
    </Modal>
  ) : null;

  const goal = (
    <div data-testid="hn-online-goal">
      <p className="hn-kicker">Online · {record.name}</p>
      <Title icon="worth">The table</Title>
      <p style={{ margin: '0 0 0.8rem', lineHeight: 1.55 }}>
        On 1 January 1484 the house worth the most, of those played by people, wins. The houses the computer plays
        (the Medici and the rest) do not count. A house the Medici break up is out, and so is anyone who leaves the table, or is away five minutes while the others wait.
      </p>
      <table className="hn-table" style={{ width: '100%' }}>
        <thead><tr><th>Place</th><th>Merchant</th><th style={{ textAlign: 'right' }}>Worth</th></tr></thead>
        <tbody>
          {standings.map((x, k) => (
            <tr key={x.i} style={x.i === seat ? { fontWeight: 700 } : undefined}>
              <td>{x.out ? 'Out' : PLACE[k]}</td>
              <td>{x.name}{x.i === seat ? ' (you)' : ''}{x.gone ? (x.h === 'player' ? ', left the table' : ', left: the computer plays it') : ''}<div style={{ fontSize: '0.8rem', color: UI.textSoft, fontWeight: 400 }}>{houseName(x.h)}</div></td>
              <td style={{ textAlign: 'right' }}>{d(x.worth)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const seatProps: OnlineSeat = {
    id: view.id, houseName: houseName(me), goal, view, order, speedIndex: sIdx, clockLabel, chooseSpeed, frac, place, bar, menu, over,
  };
  return <GameScreen online={seatProps} />;
}

function LeaveMenu({ pausesLeft, player, onLeave, onClose }: { pausesLeft: number; player: boolean; onLeave: () => void; onClose: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <>
      <p>
        The clock does not stop for this menu: the others play on. Pause stops it for everyone, for up to a minute.
        You have {pausesLeft === 1 ? 'one pause' : `${pausesLeft} pauses`} left.
      </p>
      <p className="hn-soft">
        When the table stops for the day, close the page: the game is kept every month and starts again from there when you all come back. While the others play, five minutes away closes you out, as leaving does.
        Leaving the table is for good, and you cannot win. {player
          ? 'Your house takes no more orders; its trade routes run on.'
          : 'The computer runs your house from then on, as it runs the other rivals.'}
      </p>
      {sure ? (
        <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>Leave the table for good?</span>
          <Button tone="danger" data-testid="hn-online-concede" onClick={onLeave}>Leave the table</Button>
          <Button onClick={() => setSure(false)}>Stay</Button>
        </p>
      ) : (
        <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button onClick={onClose}>Back to the game</Button>
          <Button tone="quiet" onClick={() => setSure(true)}>Leave the table…</Button>
        </p>
      )}
    </>
  );
}

const SHELL: CSSProperties = { minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground, color: UI.text, fontFamily: FONT.body };
const PAGE: CSSProperties = { flex: 1, display: 'grid', placeItems: 'center', padding: '1rem' };
const CARD: CSSProperties = { maxWidth: 480, width: '100%', border: `1px solid ${UI.rule}`, padding: '1.4rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' };
const KICKER: CSSProperties = { margin: 0, fontSize: '0.72rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: UI.textSoft };
const TITLE: CSSProperties = { margin: 0, fontFamily: FONT.display, fontSize: '1.6rem' };
const TEXT: CSSProperties = { margin: 0, fontSize: '0.95rem', color: UI.text, lineHeight: 1.5 };
const CODE: CSSProperties = { margin: 0, fontFamily: FONT.data, fontSize: '1.6rem', letterSpacing: '0.1em', color: UI.text };
const ALERT: CSSProperties = { margin: 0, fontSize: '0.85rem', color: UI.text, border: `1px solid ${UI.bad}`, background: UI.tintBad, padding: '0.5rem 0.7rem' };
