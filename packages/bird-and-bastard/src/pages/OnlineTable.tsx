/**
 * A match between people (dalegarth-design.md, D11), at /online/:id. Before it begins: its code, who has sat down, and what the match will be. While it is
 * played: the game's own screen from this seat's house (GameScreen, `table`), in step with the others through the relay (online/tableLink.ts). Afterwards:
 * how it ended, and its last page again for as long as the portal has it.
 *
 * The portal keeps the record (sim/onlineMatch.ts) and the save point that every seat has agreed on. Every browser opens the same match from them, works it
 * out for itself, and says who won; the portal settles it from all of them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Game } from './GameScreen';
import { MatchEnd } from '../components/Match';
import { LeaveSheet, StopSheet, TableBar, WordSheet, said, type Sitter } from '../components/Table';
import { SideMark } from '../components/warwords';
import PortalNav from '../components/PortalNav';
import { fetchWing } from '../hooks/wings';
import { useNavigate, wanted } from '../hooks/route';
import { dismiss, hands } from '../game/hands';
import { NOT_OPEN, insist, tables } from '../online/portal';
import { Returns, TableLink } from '../online/tableLink';
import type { Table } from '../online/table';
import { Button } from '../lib/Kit';
import { BusyLabel, LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { POLL_MS, showCode, type MatchView } from '../lib/matchClient';
import { clearToken, getStoredUser, hasGameAccess } from '../lib/portalAuth';
import { TICK_MS, openSavePoint, savePoint } from '../sim/lockstep';
import { MATCH_HOUSES, houseView } from '../sim/online';
import { openingMatch, type BirdOnline } from '../sim/onlineMatch';
import { DIFFICULTY } from '../sim/rules';
import type { GameState } from '../sim/types';

type View = MatchView<BirdOnline>;
/** How long the table waits before it writes to whoever is missing, so that people sitting down together are not written to. */
const CALL_AFTER = 20_000;
/** How long another browser's word that it is over is left for this one to come to the same: longer than any line is behind. */
const DIFFER_AFTER = 15_000;
const SIGNED_OUT = 'signed_out';
const none = () => {};

export default function OnlineTable({ id }: { id: string }) {
  const navigate = useNavigate();
  const user = getStoredUser();
  const allowed = !!user && hasGameAccess(user, 'bird_bastard');
  const [match, setMatch] = useState<View | null>(null);
  const [error, setError] = useState<{ said: string; code?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  /** The match has come to its end in this browser, and its last page is being read: the record settling itself is no reason to take it away. */
  const [reading, setReading] = useState(false);

  const read = useCallback(async () => {
    const r = await tables.get(id);
    if (r.ok) { if (r.data.match) { setMatch(r.data.match); setError(null); } } else setError({ said: r.status === 404 ? 'There is no such table, or you have no seat at it.' : r.message, code: r.code });
  }, [id]);
  useEffect(() => {
    // The same gate as the lobby, which explains itself: nobody signed out sees a table.
    if (!allowed) { if (!user) wanted(`online/${encodeURIComponent(id)}`); navigate('/', { replace: true }); return; }
    wanted(null);
    void read();
    // Fetched while people are still sitting down.
    fetchWing('rivals').catch(none);
  }, [id, allowed]); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = match?.status === 'lobby';
  useEffect(() => {
    if (!waiting) return;
    const t = window.setInterval(() => void read(), POLL_MS);
    return () => window.clearInterval(t);
  }, [waiting, read]);

  const home = () => navigate('/');
  if (!match) {
    const expired = error?.code === SIGNED_OUT;
    return (
      <LoadingScreen motif="ledger" caption="Finding the table" error={expired ? SIGN_IN_AGAIN : error?.said ?? null}
        actions={expired ? <Button tone="primary" onClick={() => { clearToken(); wanted(`online/${encodeURIComponent(id)}`); home(); }}>Sign in again</Button> : <><Button tone="primary" onClick={() => { setError(null); void read(); }}>Try again</Button><Button onClick={home}>Back to your dales</Button></>} />
    );
  }
  const o = match.state;
  if (o && (reading || (match.status === 'active' && o.status === 'playing' && !o.gone[match.seat]))) return <Playing key={match.id} match={match} read={read} reading={() => setReading(true)} leave={home} />;
  if (match.status !== 'lobby') return <Ended match={match} leave={home} />;

  const c = match.config as { name?: string; years?: number; difficulty?: 'gentle' | 'fair' | 'hard' };
  const full = match.seats.every(s => s.userId);
  const host = match.hostId === user?.userId;
  const computers = 4 - match.seats.length;
  const start = async () => {
    setBusy(true);
    const r = await tables.start(match.id);
    setBusy(false);
    if (!r.ok) setError({ said: r.message });
    void read();
  };
  const rise = async () => { setBusy(true); const r = await tables.leave(match.id); if (!r.ok) { setBusy(false); setError({ said: r.message }); return; } home(); };
  return (
    <Page>
      <section className="bb-tablecard" data-testid="table-lobby" aria-labelledby="table-title">
        <h1 id="table-title">A match of {c.years ?? 14} years</h1>
        <p>{full ? 'Everybody has sat down.' : 'Send this code to whoever is to play. They put it in on this game’s own page, under Playing with friends, signed in to an account of their own.'}</p>
        {match.inviteCode && !full && <p className="bb-tablecode" data-testid="table-code"><Copy text={showCode(match.inviteCode)} /></p>}
        <ul className="bb-seats">
          {match.seats.map(s => (
            <li key={s.seat} data-here={s.userId ? '' : undefined}><SideMark side={s.seat === match.seat ? 0 : s.seat || match.seat} size={16} /> <b>{MATCH_HOUSES[s.seat].name}</b> <span>of {MATCH_HOUSES[s.seat].seat}</span><i>{s.username ? (s.seat === match.seat ? `${s.username} (you)` : s.username) : 'Nobody yet'}</i></li>
          ))}
          {Array.from({ length: computers }, (_, i) => match.seats.length + i).map(k => <li key={k} data-here=""><SideMark side={k} size={16} /> <b>{MATCH_HOUSES[k].name}</b> <span>of {MATCH_HOUSES[k].seat}</span><i>The computer, {DIFFICULTY[c.difficulty ?? 'fair'].label.toLowerCase()}</i></li>)}
        </ul>
        <p className="bb-soft">All four houses begin alike. The clock is everybody’s: it goes at the slowest pace anybody asks for, and stops while anybody is away.</p>
        {error && <p role="alert" className="bb-error">{error.said}</p>}
        <div className="bb-row">
          {host && <Button tone="primary" disabled={!full || busy} disabledReason={full ? '' : 'It can begin when every seat is taken.'} onClick={() => void start()} data-testid="table-start">{busy ? <BusyLabel>Beginning</BusyLabel> : 'Begin the match'}</Button>}
          <Button disabled={busy} onClick={() => void rise()} data-testid="table-give-up">{host ? 'Give up the table' : 'Give up your seat'}</Button>
          <Button tone="quiet" onClick={home}>Back to your dales</Button>
        </div>
        {!host && full && <p role="status">It begins when {match.seats.find(s => s.userId === match.hostId)?.username ?? 'whoever opened it'} says so.</p>}
      </section>
    </Page>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <div className="bb-page"><PortalNav /><main>{children}</main><PortalNav variant="footer" /></div>;
}
/** The code, and a button that takes it. */
function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = () => { navigator.clipboard?.writeText(text).then(() => setDone(true), none); };
  return <><b>{text}</b> <Button size="small" onClick={copy}>{done ? 'Copied' : 'Copy'}</Button></>;
}

/** How it ended, for this account. */
function outcome(m: View): { title: string; text: string } {
  const o = m.state;
  const mine = m.seats[m.seat]?.retired;
  const on = o?.status === 'playing';
  if (!o) return { title: 'The table was given up', text: 'Nobody played this match.' };
  if (mine === 'closed') return { title: 'You were closed out', text: `You were away more than five minutes while the others waited, so the match went on without you, and the computer has your house.${on ? ' How it ends is told here once it is over.' : ` ${won(o)}`}` };
  if (on) return { title: 'You left the table', text: 'The match goes on without you, and the computer has your house. How it ends is told here once it is over.' };
  if (o.gone[m.seat]) return { title: 'You left the table', text: won(o) };
  if (o.status === 'unfinished') return { title: 'It was never finished', text: won(o) };
  if (o.status === 'disputed') return { title: 'Nobody is credited', text: 'The browsers at the table did not agree on who had won, so the result stands as nobody’s.' };
  return { title: o.winner === m.seat ? 'You won' : o.winner !== null && o.winner >= 0 ? `${winnerOf(o)} won` : 'It was shared', text: won(o) };
}
const winnerOf = (o: BirdOnline): string => o.names[o.winner!] ?? MATCH_HOUSES[o.winner!].name;
function won(o: BirdOnline): string {
  if (o.status === 'unfinished') return 'Somebody said that it was over, and nothing more was heard from the others for a week. The table is closed, and nobody is credited with a win.';
  if (o.status === 'disputed') return 'The browsers at the table did not agree on who had won.';
  if (o.winner === null) return 'Nobody won it.';
  if (o.winner < 0) return 'Two houses or more ended level in everything, and it is shared.';
  return o.names[o.winner] ? `${o.names[o.winner]} won the match, with the house of ${MATCH_HOUSES[o.winner].name}.` : `${MATCH_HOUSES[o.winner].name} won the match. The computer played it.`;
}

function Ended({ match, leave }: { match: View; leave: () => void }) {
  const said1 = outcome(match);
  const [last, setLast] = useState<GameState | null>(null);
  const [shown, setShown] = useState(true);
  // The last page of the match itself, where its last save point is there to be opened.
  useEffect(() => {
    let gone = false;
    if (!match.state || match.state.status === 'playing') return;
    void Promise.all([tables.savePoint(match.id), fetchWing('rivals')]).then(([r]) => {
      const s = r.ok && r.data.state ? openSavePoint(r.data.state) : null;
      if (!gone && s?.rivals?.over) setLast(houseView(s, match.seat));
    }, none);
    return () => { gone = true; };
  }, [match.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Page>
      <section className="bb-tablecard" data-testid="table-result" aria-labelledby="table-title">
        <h1 id="table-title">{said1.title}</h1>
        <p>{said1.text}</p>
        <div className="bb-row"><Button tone="primary" onClick={leave}>Back to your dales</Button>{last && !shown && <Button onClick={() => setShown(true)}>The four houses, as they ended</Button>}</div>
      </section>
      {last && shown && <MatchEnd state={last} close={() => setShown(false)} leave={leave} look="Put this away" />}
    </Page>
  );
}

/** The match itself, while it is played, and its last page when it is over. */
function Playing({ match, read, reading, leave }: { match: View; read: () => Promise<void>; reading: () => void; leave: () => void }) {
  const record = match.state!;
  const seat = match.seat;
  const [, draw] = useState(0);
  const again = useCallback(() => draw(n => n + 1), []);
  const [link, setLink] = useState<TableLink | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [out, setOut] = useState(false);
  const [looking, setLooking] = useState(false);
  const [sitting, setSitting] = useState(0);
  /** This browser has the match as won because the others are out of it, and one of them has already said otherwise: the player is asked before his word is given. */
  const [held, setHeld] = useState<number | null>(null);
  /** Another browser's word that it is over has been put to him, and he plays on. */
  const [heeded, setHeeded] = useState(false);
  const returns = useRef(new Returns());
  const readNow = useRef(read);
  readNow.current = read;
  const latest = useRef(match);
  latest.current = match;

  useEffect(() => { hands(); return dismiss; }, []);

  // Opened from the agreed save point where there is one, else from the opening, once the rules are here. The line lives as long as this screen.
  useEffect(() => {
    let live = true;
    let made: TableLink | null = null;
    setLost(null);
    void (async () => {
      const [sp] = await Promise.all([tables.savePoint(match.id), fetchWing('rivals')]);
      if (!live) return;
      if (!sp.ok) { setLost(sp.message); return; }
      const saved = sp.data.tick > 0 && sp.data.state ? openSavePoint(sp.data.state) : null;
      if (sp.data.tick > 0 && saved?.tick !== sp.data.tick) { setLost('The match was saved by a newer version of the game than this page has. Open the page again.'); return; }
      const start = saved ?? openingMatch(record, match.id);
      made = new TableLink({
        start, seat,
        getTicket: async () => {
          const r = await tables.ticket(match.id);
          if (r.ok) return { ticket: r.data.ticket, url: r.data.url };
          // The portal has the seat as given up, or the match as over: what the record says is shown instead.
          if (r.code === 'retired' || r.code === 'not_active') void readNow.current();
          return { why: r.code === 'no_relay' ? NOT_OPEN : r.message, again: r.status === 0 || r.status === 500 || r.status === 503 && r.code !== 'no_relay' };
        },
        onChange: again,
        onDropped: setNote,
        onClosedOut: (closed, proof) => { void tables.closeOut(match.id, closed, proof); },
        onSavePoint: (tick, hash, state) => { void tables.checkpoint(match.id, tick, hash, savePoint(state)); },
        onBehind: () => {
          if (!live) return;
          setLink(null);
          const ms = returns.current.next();
          if (ms === null) { setLost('The table could not be taken up where the others are, after several tries. Nothing that was kept of the match is lost. Wait a little, and try again.'); return; }
          setNote('The relay has begun afresh. The match goes on from the last half year that was kept.');
          window.setTimeout(() => { if (live) setSitting(n => n + 1); }, ms);
        },
        onOver: () => { void readNow.current(); },
        onEnd: (winner, tick, hash, state) => {
          reading();
          // The match as it ended is kept first, so that its last page can be opened again; then this browser's word on who won.
          void (async () => {
            await insist(() => tables.checkpoint(match.id, tick, hash, savePoint(state)), 4);
            if (state.rivals!.over!.why === 'table') {
              const r = await tables.get(match.id);
              const o = r.ok ? r.data.match?.state : null;
              if (o?.reports.some((w, k) => k !== seat && !o.gone[k] && !o.out?.[k] && w !== null && w !== winner)) { await readNow.current(); setHeld(winner); return; }
            }
            await report(winner);
          })();
        },
      });
      setLink(made);
    })().catch(() => { if (live) setLost('The rules of the match could not be fetched. Check your connection, and try again.'); });
    return () => { live = false; made?.close(); };
  }, [match.id, seat, sitting]); // eslint-disable-line react-hooks/exhaustive-deps

  // Going on for some way with the others: whatever sent him back before is over with.
  const satAt = useMemo(() => link?.state.tick ?? 0, [link]);
  const well = (link?.state.tick ?? 0) > satAt + 100;
  useEffect(() => { if (well) returns.current.well(); }, [well]);
  const report = async (winner: number) => { await insist(() => tables.act(match.id, { type: 'report', winner })); await readNow.current(); };
  // A house that is gone: the relay and the portal are told that nobody need wait for it, and he may look on or go as he likes.
  const fallen = !!link?.state.rivals!.seats[seat].failed && link.winner === null;
  useEffect(() => {
    if (!link || !fallen) return;
    link.aside();
    void insist(() => tables.act(match.id, { type: 'out' }));
  }, [link, fallen, match.id]);
  // The match went back to a save point in which his house still stands: he is waited for again. Not said until this browser has come to where the others are.
  const risen = !!record.out?.[seat] && !!link && link.status === 'playing' && link.winner === null && !link.state.rivals!.seats[seat].failed && link.behind < 20;
  useEffect(() => { if (risen) void insist(() => tables.act(match.id, { type: 'in' })).then(() => readNow.current()); }, [risen, match.id]);
  // The relay has him as gone, and the portal may never have heard it.
  const left = !!link?.left;
  useEffect(() => { if (left) void insist(() => tables.leave(match.id)).then(() => readNow.current()); }, [left, match.id]);
  // Another browser has said that it is over, and here it goes on.
  const words = record.reports.flatMap((w, k) => (w !== null && k !== seat && !record.gone[k] && !record.out?.[k] ? [{ k, w }] : []));
  const differs = words.length > 0 && !fallen && !!link && link.winner === null && (link.status === 'playing' || link.status === 'waiting') && record.reports[seat] === null;
  const [differing, setDiffering] = useState(false);
  useEffect(() => { setDiffering(false); if (!differs) return; const t = window.setTimeout(() => setDiffering(true), DIFFER_AFTER); return () => window.clearTimeout(t); }, [differs]);

  // Carried on at every frame of the screen; and while the page is out of sight, where there are no frames, by the clock.
  useEffect(() => {
    if (!link) return;
    let raf = 0;
    const now = () => performance.now();
    const frame = () => { raf = requestAnimationFrame(frame); if (link.pump(now)) again(); };
    raf = requestAnimationFrame(frame);
    const t = window.setInterval(() => { if (document.hidden && link.pump(now, 60)) again(); }, 500);
    return () => { cancelAnimationFrame(raf); window.clearInterval(t); };
  }, [link, again]);

  // What the portal says of the table: somebody has left, or been closed out, or the last word on the result has come.
  useEffect(() => {
    const t = window.setInterval(() => { if (latest.current.status === 'active') void readNow.current(); }, POLL_MS * 3);
    return () => window.clearInterval(t);
  }, []);

  // The table writes to whoever it waits for, once to a spell of waiting: nobody is to be closed out who did not know that the others had sat down.
  const [called, setCalled] = useState<string[]>([]);
  const since = link?.waitingSince ?? null;
  const spell = useRef<number | null>(null);
  useEffect(() => {
    if (since === null) { setCalled([]); return; }
    if (!link || spell.current === since) return;
    const t = window.setTimeout(() => {
      if (link.waitingSince !== since || !link.missing.length) return;
      spell.current = since;
      void tables.summon(match.id, link.missing).then(r => { if (r.ok) setCalled(r.data.emailed ?? []); });
    }, Math.max(0, CALL_AFTER - (Date.now() - since)));
    return () => window.clearTimeout(t);
  }, [link, since, match.id]);
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(null), 6000); return () => window.clearTimeout(t); }, [note]);

  const state = link?.state ?? null;
  const view = useMemo(() => (state ? houseView(state, seat) : null), [state, seat]);
  const clock = useCallback(() => link?.drawn ?? 0, [link]);
  if (!link || !view || !state) return <LoadingScreen motif="ledger" caption="Taking your seat" error={lost} actions={<><Button tone="primary" onClick={() => { returns.current.well(); setSitting(n => n + 1); }}>Try again</Button><Button onClick={leave}>Back to your dales</Button></>} />;

  const c = link.clock;
  const names = record.names;
  const speed = c ? [1, 2, 4].reduce((p, x) => (Math.abs(TICK_MS / c.ms - x) < Math.abs(TICK_MS / c.ms - p) ? x : p), 1) : 1;
  const paused = !!c && c.pausedBy !== null;
  const slowest = c && c.prefs[seat] < c.ms ? c.prefs.findIndex(p => p === c.ms) : -1;
  const SPEED = { 1: 'Normal', 2: 'Fast', 4: 'Faster' } as Record<number, string>;
  /** Houses as this seat sees them: his own first, and whoever has the first house in his place. */
  const eye = (k: number) => (k === seat ? 0 : k === 0 ? seat : k);
  const sitters: Sitter[] = names.map((name, k) => ({ seat: k, name, house: eye(k), how: state.rivals!.seats[k].left ? 'left' : link.missing.includes(k) ? 'away' : 'here' }));
  // The relay hears it on the line, and the portal is told until it answers, after this page if need be. The others have the relay's own word for it besides.
  const forGood = async () => { link.leave(); const told = insist(() => tables.leave(match.id)); await Promise.race([told, new Promise(done => window.setTimeout(done, 3000))]); leave(); };
  const rise = () => { link.close(); leave(); };
  const wonBy = (w: number) => (w < 0 ? 'shared' : `won by ${w === seat ? 'you' : names[w] ?? MATCH_HOUSES[w].name}`);
  const word = words[0];
  const asked = word && (held !== null || (differing && !heeded));
  const stop = link.status === 'desync' ? 'desync' : link.status === 'refused' ? link.reason : null;
  const table: Table = {
    clock, speed, paused,
    pausedSays: c?.pausedBy === seat ? 'You have stopped the clock for everybody. It goes on by itself after a minute.' : `${c?.pausedBy != null ? names[c.pausedBy] : 'Somebody'} has stopped the clock. It goes on by itself after a minute at the most, and anybody may start it before.`,
    pace: x => { if (!link.speed(x)) setNote('The line to the table is down. Try again in a moment.'); },
    pause: () => { if ((c?.pausesLeft[seat] ?? 0) <= 0) setNote('You have used your three pauses.'); else link.pause(); },
    resume: () => { link.resume(); },
    order: a => link.order(a),
    bar: <TableBar link={link} sitters={sitters} note={note} called={called} pace={slowest >= 0 ? `${names[slowest]} asks for ${SPEED[Math.round(TICK_MS / c!.ms)] ?? 'a slower pace'}, and that is the pace.` : null} />,
    sheet: out ? <LeaveSheet pauses={c?.pausesLeft[seat] ?? 0} over={link.winner !== null ? 'match' : fallen ? 'house' : null} back={() => setOut(false)} rise={rise} leave={() => void forGood()} />
      : asked ? <WordSheet who={names[word.k]} won={`that it was ${wonBy(word.w)}`} mine={held === null ? null : wonBy(held)}
          agree={() => { setHeld(null); setHeeded(true); link.aside(); void report(word.w); }} stay={() => { const w = held; setHeld(null); setHeeded(true); if (w !== null) void report(w); }} />
      : stop && !looking ? <StopSheet why={stop} leave={rise} look={() => setLooking(true)} again={/somewhere else/.test(stop) ? () => setSitting(n => n + 1) : undefined} /> : null,
    menu: () => { if (out) setOut(false); else if (stop) setLooking(l => !l); else setOut(true); },
    foot: <p className="bb-soft" data-testid="table-word" role="status">{fallen ? 'The others play on. You may stay and look on, or go to your dales and come back: nobody waits for you, and how it ends is told here.' : match.state!.status === 'playing' ? `Every browser at the table says for itself how it ended. Waiting for the word of ${said(names.filter((_, k) => k !== seat && !match.state!.gone[k] && !match.state!.out?.[k] && match.state!.reports[k] === null)) || 'the others'}.` : match.state!.status === 'unfinished' ? 'Nothing was heard from the others for a week, so the table is closed, and nobody is credited.' : match.state!.status === 'disputed' ? 'The browsers at the table did not agree on who had won, so nobody is credited.' : 'Everybody at the table agrees on it, and it is so recorded.'}</p>,
  };
  return <Game state={view} dispatch={none} saveError={null} save={none} leave={rise} table={table} />;
}
