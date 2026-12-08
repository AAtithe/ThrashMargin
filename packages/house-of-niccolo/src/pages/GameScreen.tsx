import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { SESSION_EXPIRED } from '../hooks/useGameCloud';
import { clearToken } from '../lib/portalAuth';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { Button } from '../lib/Kit';
import PortalNav from '../components/PortalNav';
import MapView, { cityPoint, unitPoint, type Selection } from '../components/MapView';
import {
  ChapterPanel, ChroniclePanel, CityPanel, ContractsPanel, HousePanel, RivalsPanel, UnitPanel,
} from '../components/panels';
import { d } from '../components/ui';
import { refusal } from '../sim/actions';
import { CHAPTERS, CITY, END_YEAR, HOUSES, REGION_NAMES, formatDate } from '../sim/content';
import type { GameAction, GameState } from '../sim/types';
import { creditLimit, netWorth } from '../sim/world';
import { FONT, UI } from '../theme';

/** Days per second at each speed. */
const SPEEDS = [
  { label: 'Pause', rate: 0 },
  { label: 'Slow', rate: 0.5 },
  { label: 'Normal', rate: 1 },
  { label: 'Fast', rate: 3 },
  { label: 'Very fast', rate: 8 },
] as const;
const TICK_MS = 250;

type Tab = 'selected' | 'house' | 'condotte' | 'chapter' | 'rivals' | 'chronicle';
const TABS: { id: Tab; label: string }[] = [
  { id: 'selected', label: 'Selected' },
  { id: 'house', label: 'House' },
  { id: 'condotte', label: 'Condotte' },
  { id: 'chapter', label: 'Chapter' },
  { id: 'rivals', label: 'Rivals' },
  { id: 'chronicle', label: 'Chronicle' },
];

const introKey = (id: string) => `hniccolo_intro_${id}`;

export default function GameScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state, error, loadGame, dispatch, flush } = useGameHybrid();

  useEffect(() => {
    if (id && state?.id !== id) void loadGame(id);
  }, [id, state?.id, loadGame]);

  const s = state && state.id === id ? state : null;
  const latest = useRef<GameState | null>(s);
  latest.current = s;

  const [speed, setSpeed] = useState(0);
  const [frac, setFrac] = useState(0);
  const [selection, setSelection] = useState<Selection>({ kind: 'city', id: 'bruges' });
  const [tab, setTab] = useState<Tab>('chapter');
  const [targeting, setTargeting] = useState(false);
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [focus, setFocus] = useState<{ x: number; y: number; n: number } | null>(null);
  const [introSeen, setIntroSeen] = useState(true);
  const acc = useRef(0);
  const lastSpeed = useRef(2);

  useEffect(() => {
    if (!id) return;
    try {
      setIntroSeen(localStorage.getItem(introKey(id)) === '1');
    } catch {
      setIntroSeen(true);
    }
  }, [id]);

  const modalOpen = !!s && (s.chapter.pendingCard !== null || s.status !== 'active' || !introSeen);
  const running = !!s && !modalOpen && speed > 0;

  // The clock: every quarter second, add the speed's share of a day and send whole days.
  useEffect(() => {
    if (!running) return;
    const rate = SPEEDS[speed].rate;
    const t = setInterval(() => {
      if (document.hidden) return;
      acc.current += (rate * TICK_MS) / 1000;
      const whole = Math.floor(acc.current);
      if (whole > 0) {
        acc.current -= whole;
        dispatch({ type: 'ADVANCE', days: Math.min(30, whole) });
      }
      setFrac(acc.current);
    }, TICK_MS);
    return () => clearInterval(t);
  }, [running, speed, dispatch]);

  // Save when the page is hidden or left.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [flush]);

  const showToast = useCallback((text: string) => setToast(t => ({ text, n: (t?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const act = useCallback((a: GameAction) => {
    const cur = latest.current;
    if (!cur) return;
    const why = refusal(cur, a);
    if (why) {
      showToast(why);
      return;
    }
    dispatch(a);
  }, [dispatch, showToast]);

  const why = useCallback((a: GameAction) => (latest.current ? refusal(latest.current, a) : 'Loading.'), []);

  const selectUnit = useCallback((uid: string) => {
    setSelection({ kind: 'unit', id: uid });
    setTab('selected');
    setTargeting(false);
    const u = latest.current?.units.find(x => x.id === uid);
    if (u) {
      const [x, y] = unitPoint(u, 0);
      setFocus(f => ({ x, y, n: (f?.n ?? 0) + 1 }));
    }
  }, []);
  const selectCity = useCallback((cid: string, centre = true) => {
    setSelection({ kind: 'city', id: cid });
    setTab('selected');
    setTargeting(false);
    if (centre) {
      const [x, y] = cityPoint(cid);
      setFocus(f => ({ x, y, n: (f?.n ?? 0) + 1 }));
    }
  }, []);

  const selectedUnit = selection?.kind === 'unit' && s ? s.units.find(u => u.id === selection.id) : undefined;
  const canOrder = !!selectedUnit && selectedUnit.owner === 'player';

  const order = useCallback((city: string) => {
    if (!selectedUnit || selectedUnit.owner !== 'player') return;
    act({ type: 'MOVE', unitId: selectedUnit.id, to: city });
    setTargeting(false);
  }, [selectedUnit, act]);

  // Keys: space pauses, 1 to 5 set the speed, Escape cancels "Send to".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') setTargeting(false);
      else if (e.key === ' ') {
        e.preventDefault();
        setSpeed(sp => {
          if (sp > 0) { lastSpeed.current = sp; return 0; }
          return lastSpeed.current || 2;
        });
      } else if (/^[1-5]$/.test(e.key)) setSpeed(Number(e.key) - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!s) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground, color: UI.text, fontFamily: FONT.body }}>
        <PortalNav variant="header" />
        <LoadingScreen
          fullPage={false}
          motif="ledger"
          caption="The factor unlocks the counting house. Fetching your books…"
          error={state && state.id === id ? null : error === SESSION_EXPIRED ? SIGN_IN_AGAIN : error}
          actions={
            error === SESSION_EXPIRED ? (
              <Button tone="primary" onClick={() => { clearToken(); navigate('/'); }}>Sign in again</Button>
            ) : (
              <>
                {id && <Button tone="primary" onClick={() => void loadGame(id)}>Try again</Button>}
                <Link to="/" style={{ color: UI.brass, fontSize: '0.85rem', alignSelf: 'center' }}>← Back to your houses</Link>
              </>
            )
          }
        />
        <PortalNav variant="footer" />
      </div>
    );
  }

  const h = s.houses.player;
  const limit = creditLimit(s);
  const chapter = CHAPTERS[Math.min(s.chapter.index, CHAPTERS.length - 1)];
  const pending = s.chapter.pendingCard;

  let panel;
  if (tab === 'selected') {
    if (selection?.kind === 'city') {
      panel = (
        <CityPanel s={s} act={act} why={why} cityId={selection.id} onSelectUnit={selectUnit}
          onSendHere={canOrder ? order : null} />
      );
    } else if (selection?.kind === 'unit') {
      panel = (
        <UnitPanel s={s} act={act} why={why} unitId={selection.id} targeting={targeting}
          onTarget={() => setTargeting(t => !t)} onSelectCity={c => selectCity(c)} />
      );
    } else {
      panel = <p style={{ color: UI.textSoft, fontSize: '0.85rem' }}>Click a city or a unit on the map.</p>;
    }
  } else if (tab === 'house') panel = <HousePanel s={s} act={act} why={why} onSelectUnit={selectUnit} onSelectCity={c => selectCity(c)} />;
  else if (tab === 'condotte') panel = <ContractsPanel s={s} onSelectUnit={selectUnit} onSelectCity={c => selectCity(c)} />;
  else if (tab === 'chapter') panel = <ChapterPanel s={s} />;
  else if (tab === 'rivals') panel = <RivalsPanel s={s} />;
  else panel = <ChroniclePanel s={s} onSelectCity={c => selectCity(c)} />;

  const headStat = (label: string, value: string, colour?: string) => (
    <span style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
      <span style={{ color: UI.textSoft }}>{label} </span>
      <span style={{ color: colour ?? UI.text, fontVariantNumeric: 'tabular-nums' }}>{value}</span>
    </span>
  );

  return (
    <div className="hn-screen" style={{ background: UI.ground, color: UI.text, fontFamily: FONT.body }}>
      <PortalNav variant="header" />
      <header className="hn-head">
        <div className="hn-head-group">
          <Link to="/" style={{ color: UI.brass, fontFamily: FONT.display, textDecoration: 'none' }} onClick={() => flush()}>The House of Niccolò</Link>
          <span style={{ fontFamily: FONT.display, fontSize: '1rem', minWidth: '9.5rem' }} aria-live="off" data-day={s.day}>{formatDate(s.day)}</span>
        </div>
        <div className="hn-head-group" role="group" aria-label="Speed">
          {SPEEDS.map((sp, i) => (
            <button key={sp.label} type="button" className={`kit-btn kit-btn--small nr-btn${speed === i ? ' kit-btn--primary' : ''}`}
              aria-pressed={speed === i} onClick={() => setSpeed(i)} disabled={s.status !== 'active'}>
              {sp.label}
            </button>
          ))}
        </div>
        <div className="hn-head-group">
          {headStat('Cash', d(h.cash), h.cash < 0 ? UI.bad : undefined)}
          {headStat('Owed', d(h.debt), h.debt > limit ? UI.bad : h.debt > 0 ? UI.warn : undefined)}
          {headStat('Worth', d(netWorth(s, 'player')))}
          {headStat('Standing', String(Math.round(h.standing)))}
          {headStat('Chapter', `${chapter.index + 1}. ${chapter.title}`)}
        </div>
      </header>
      <div className="hn-main">
        <div className="hn-map-wrap">
          <MapView s={s} selection={selection} frac={running ? frac : 0} focus={focus} targeting={targeting}
            onSelect={sel => {
              setSelection(sel);
              if (sel) setTab('selected');
            }}
            onOrder={order} />
          {targeting && <div className="hn-hint">Click a city to send {selectedUnit?.name ?? 'the unit'} there. Escape cancels.</div>}
          {!targeting && canOrder && <div className="hn-hint" style={{ borderColor: UI.rule }}>Right-click a city to send {selectedUnit!.name} there.</div>}
          {toast && <div className="hn-toast" role="status" key={toast.n}>{toast.text}</div>}
        </div>
        <aside className="hn-side" aria-label="Details">
          <nav className="hn-tabs" aria-label="Panels">
            {TABS.map(t => (
              <button key={t.id} type="button" className={`kit-btn kit-btn--small nr-btn${tab === t.id ? ' kit-btn--primary' : ''}`}
                aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </nav>
          <div className="hn-panel">{panel}</div>
        </aside>
      </div>

      {!introSeen && s.status === 'active' && pending === null && (
        <Modal title="Bruges, 1460" onClose={() => {
          try { localStorage.setItem(introKey(s.id), '1'); } catch { /* private mode */ }
          setIntroSeen(true);
          setSpeed(2);
        }} button="Open the books">
          <p>{CHAPTERS[0].intro}</p>
          <p>
            You hold the Charetty agency and dyeworks in Bruges, a mule train, and Astorre's company in winter quarters under a Burgundian
            contract. The world moves in real time: a day a second at Normal. Space pauses; keys 1 to 5 set the speed.
          </p>
          <p>
            Click a city to see its market and build. Click a unit, then right-click a city (or press Send to) to order it there. Give a ship
            or train a trade route and it will run it alone. The Chapter tab shows what this chapter asks of you.
          </p>
          <p style={{ color: UI.textSoft }}>
            Rivals: {HOUSES.map(x => x.name).join(', ')}. The game runs to {END_YEAR}, about two and a half hours at Normal speed.
          </p>
        </Modal>
      )}

      {pending !== null && s.status === 'active' && (
        <Modal title={`${CHAPTERS[pending].title}: done`} onClose={() => act({ type: 'READ_CHAPTER' })}
          button={pending + 1 < CHAPTERS.length ? `Begin ${CHAPTERS[pending + 1].title}` : 'Play on'}>
          <p>{CHAPTERS[pending].outro}</p>
          {CHAPTERS[pending].reward.cash > 0 && <p style={{ color: UI.good }}>The house receives {d(CHAPTERS[pending].reward.cash)} and {CHAPTERS[pending].reward.standing} standing.</p>}
          {pending + 1 < CHAPTERS.length && (
            <>
              <h3 style={{ fontFamily: FONT.display, color: UI.brass, fontWeight: 'normal', margin: '1rem 0 0.3rem' }}>
                Chapter {pending + 2}: {CHAPTERS[pending + 1].title}
              </h3>
              <p>{CHAPTERS[pending + 1].intro}</p>
              {CHAPTERS[pending + 1].opens.length > 0 && (
                <p style={{ color: UI.textSoft }}>Now open to your house: {CHAPTERS[pending + 1].opens.map(r => REGION_NAMES[r] ?? r).join(', ')}.</p>
              )}
            </>
          )}
        </Modal>
      )}

      {s.status === 'ended' && <EndLedger s={s} />}
      <PortalNav variant="footer" />
    </div>
  );
}

function Modal({ title, children, onClose, button }: { title: string; children: React.ReactNode; onClose: () => void; button: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="hn-modal-back" role="dialog" aria-modal="true" aria-label={title}>
      <div className="hn-modal" style={{ fontSize: '0.9rem', lineHeight: 1.55 }}>
        <h2 style={{ fontFamily: FONT.display, color: UI.brass, fontWeight: 'normal', margin: '0 0 0.6rem' }}>{title}</h2>
        {children}
        <div style={{ marginTop: '1rem' }}>
          <button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" onClick={onClose}>{button}</button>
        </div>
      </div>
    </div>
  );
}

function EndLedger({ s }: { s: GameState }) {
  const rows = (['player', 'stpol', 'doria', 'vatachino', 'medici'] as const)
    .map(id => ({ id, name: s.houses[id].name, worth: netWorth(s, id) }))
    .sort((a, b) => b.worth - a.worth);
  const st = s.houses.player.stats;
  const place = rows.findIndex(r => r.id === 'player') + 1;
  const bankrupt = s.endReason === 'bankrupt';
  return (
    <div className="hn-modal-back" role="dialog" aria-modal="true" aria-label="The final ledger">
      <div className="hn-modal" style={{ fontSize: '0.9rem', lineHeight: 1.55 }}>
        <h2 style={{ fontFamily: FONT.display, color: UI.brass, fontWeight: 'normal', margin: '0 0 0.6rem' }}>
          {bankrupt ? 'The Medici call in the debt' : `${END_YEAR}: the final ledger`}
        </h2>
        <p>
          {bankrupt
            ? `On ${formatDate(s.day)} the Bruges branch closed your line. The house is sold up to pay it.`
            : `${s.chapter.won ? 'Every chapter done. ' : `You reached chapter ${s.chapter.index + 1} of ${CHAPTERS.length}. `}Your house finishes ${place === 1 ? 'first' : `in place ${place}`} of five.`}
        </p>
        <table className="hn-table" style={{ margin: '0.6rem 0' }}>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}><td style={{ color: r.id === 'player' ? UI.brass : UI.text }}>{r.name}</td><td className="num">{d(r.worth)}</td></tr>
            ))}
          </tbody>
        </table>
        <p style={{ color: UI.textSoft }}>
          Condotte completed {st.contractsDone}, battles won {st.battlesWon}, missions done {st.missionsDone}, schemes foiled {st.schemesFoiled},
          cities visited {st.visited.length} of {Object.keys(CITY).length}.
        </p>
        <div style={{ marginTop: '1rem' }}>
          <Link to="/" className="kit-btn kit-btn--primary nr-btn" style={{ textDecoration: 'none' }}>Back to your houses</Link>
        </div>
      </div>
    </div>
  );
}
