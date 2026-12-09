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
import { Icon, type IconName } from '../components/icons';
import { refusal } from '../sim/actions';
import { CHAPTERS, CITY, END_YEAR, HOUSE_COLOUR, HOUSES, REGION_NAMES, formatDate, shortDate } from '../sim/content';
import type { GameAction, GameState } from '../sim/types';
import { creditLimit, netWorth } from '../sim/world';
import { FONT, HOUSE_INK, UI } from '../theme';

/** Days per second at each speed. */
const SPEEDS: readonly { label: string; rate: number; icon: IconName }[] = [
  { label: 'Pause', rate: 0, icon: 'pause' },
  { label: 'Slow', rate: 0.5, icon: 'slow' },
  { label: 'Normal', rate: 1, icon: 'normal' },
  { label: 'Fast', rate: 3, icon: 'fast' },
  { label: 'Very fast', rate: 8, icon: 'veryfast' },
];
const TICK_MS = 250;

type Tab = 'selected' | 'house' | 'condotte' | 'chapter' | 'rivals' | 'chronicle';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'selected', label: 'Selected', icon: 'selected' },
  { id: 'house', label: 'House', icon: 'house' },
  { id: 'condotte', label: 'Condotte', icon: 'condotte' },
  { id: 'chapter', label: 'Chapter', icon: 'chapter' },
  { id: 'rivals', label: 'Rivals', icon: 'rivals' },
  { id: 'chronicle', label: 'Chronicle', icon: 'chronicle' },
];

const introKey = (id: string) => `hniccolo_intro_${id}`;

/**
 * Under 900px the panel is a bottom sheet over the map, at one of three heights: `peek` (its handle,
 * with the selection's name, and the tabs), `half` and `full`. Its handle is dragged, or tapped (or
 * pressed, or arrowed) to step through them. Above 900px the sheet is the side panel and this is unused.
 */
type Snap = 'peek' | 'half' | 'full';
const SNAPS: readonly Snap[] = ['peek', 'half', 'full'];

/** Whether a media query matches, kept up to date. */
function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const read = () => setMatch(mq.matches);
    read();
    mq.addEventListener?.('change', read);
    return () => mq.removeEventListener?.('change', read);
  }, [query]);
  return match;
}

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
  const [snap, setSnap] = useState<Snap>('peek');
  const sheetRef = useRef<HTMLElement>(null);
  /** A finger, not a mouse: the map's hints speak of a long press rather than a right-click. */
  const touch = useMedia('(hover: none), (pointer: coarse)');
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

  // A new page of the ledger opens at its top, not wherever the last one was scrolled to.
  const panelRef = useRef<HTMLDivElement>(null);
  const panelKey = `${tab}:${selection?.kind ?? ''}:${selection?.id ?? ''}`;
  useEffect(() => { panelRef.current?.scrollTo?.({ top: 0 }); }, [panelKey]);

  const selectedUnit = selection?.kind === 'unit' && s ? s.units.find(u => u.id === selection.id) : undefined;
  const canOrder = !!selectedUnit && selectedUnit.owner === 'player';

  // "Send to" wants a city tapped on the map: on a phone, the sheet drops out of the way.
  useEffect(() => { if (targeting) setSnap('peek'); }, [targeting]);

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
  const sheetTitle = selection?.kind === 'city'
    ? CITY[selection.id]?.name ?? 'A city'
    : selection?.kind === 'unit'
      ? s.units.find(u => u.id === selection.id)?.name ?? 'A unit'
      : 'Nothing selected';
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
      panel = <p className="hn-soft">Click a city or a unit on the map.</p>;
    }
  } else if (tab === 'house') panel = <HousePanel s={s} act={act} why={why} onSelectUnit={selectUnit} onSelectCity={c => selectCity(c)} />;
  else if (tab === 'condotte') panel = <ContractsPanel s={s} onSelectUnit={selectUnit} onSelectCity={c => selectCity(c)} />;
  else if (tab === 'chapter') panel = <ChapterPanel s={s} />;
  else if (tab === 'rivals') panel = <RivalsPanel s={s} />;
  else panel = <ChroniclePanel s={s} onSelectCity={c => selectCity(c)} />;

  /** A figure in the header: a parchment plaque with its icon in a medallion and its name beneath. */
  const headStat = (label: string, value: string, icon: IconName, tone?: 'warn' | 'bad', extra?: string) => (
    <span className={`hn-res${tone ? ` is-${tone}` : ''}${extra ? ` ${extra}` : ''}`} title={`${label}: ${value}`}>
      <span className="hn-res-medal"><Icon name={icon} size={20} /></span>
      <span className="hn-res-text">
        <span className="hn-res-val">{value}</span>
        <span className="hn-res-label">{label}</span>
      </span>
    </span>
  );

  return (
    <div className="hn-screen" style={{ background: UI.ground, color: UI.text, fontFamily: FONT.body }}>
      <PortalNav variant="header" />
      <header className="hn-head hn-wood">
        <div className="hn-head-group">
          <Link to="/" className="hn-brand" onClick={() => flush()}>
            <Icon name="crest" size={26} /><span className="hn-brand-name">The House of Niccolò</span>
          </Link>
          <span className="hn-res hn-res--date">
            <span className="hn-res-medal"><Icon name="date" size={20} /></span>
            <span className="hn-res-text">
              <span className="hn-res-val" aria-live="off" data-day={s.day}>
                <span className="hn-date-long">{formatDate(s.day)}</span>
                <span className="hn-date-short">{shortDate(s.day)}</span>
              </span>
              <span className="hn-res-label">{running ? `${SPEEDS[speed].label} pace` : 'Time stands still'}</span>
            </span>
          </span>
        </div>
        <div className="hn-head-group hn-speed" role="group" aria-label="Speed">
          {SPEEDS.map((sp, i) => (
            <button key={sp.label} type="button" className="kit-btn kit-btn--small nr-btn hn-woodbtn"
              aria-pressed={s.status === 'active' && speed === i} onClick={() => setSpeed(i)} disabled={s.status !== 'active'} title={`${sp.label} (key ${i + 1})`}>
              <Icon name={sp.icon} size={14} /><span className="hn-speed-label">{sp.label}</span>
            </button>
          ))}
        </div>
        <div className="hn-head-group hn-head-group--figures">
          {headStat('Cash', d(h.cash), 'ducats', h.cash < 0 ? 'bad' : undefined)}
          {headStat('Owed', d(h.debt), 'debt', h.debt > limit ? 'bad' : h.debt > 0 ? 'warn' : undefined)}
          {headStat('Worth', d(netWorth(s, 'player')), 'worth')}
          {headStat('Standing', String(Math.round(h.standing)), 'standing')}
          {headStat('Chapter', `${chapter.index + 1}. ${chapter.title}`, 'chapter', undefined, 'hn-res--chapter')}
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
          {targeting && (
            <div className="hn-hint">
              {touch ? 'Tap' : 'Click'} a city to send {selectedUnit?.name ?? 'the unit'} there.{touch ? ' ' : ' Escape cancels.'}
              {touch && <button type="button" className="kit-btn kit-btn--small nr-btn hn-hint-cancel" onClick={() => setTargeting(false)}>Cancel</button>}
            </div>
          )}
          {!targeting && canOrder && (
            <div className="hn-hint is-quiet">{touch ? 'Long-press' : 'Right-click'} a city to send {selectedUnit!.name} there.</div>
          )}
        </div>
        <aside className="hn-side hn-wood hn-studs" aria-label="Details" data-snap={snap} ref={sheetRef}>
          <SheetHandle snap={snap} setSnap={setSnap} title={sheetTitle} sheetRef={sheetRef} />
          <nav className="hn-tabs" aria-label="Panels">
            {TABS.map(t => (
              <button key={t.id} type="button" className="kit-btn kit-btn--small hn-tab"
                aria-pressed={tab === t.id} onClick={() => {
                  setTab(t.id);
                  // On a phone a tab chosen with the sheet lowered opens it, so the page can be read.
                  setSnap(sn => (sn === 'peek' ? 'half' : sn));
                }}>
                <Icon name={t.icon} size={20} />
                <span className="hn-tab-label">{t.label}</span>
              </button>
            ))}
          </nav>
          <div className="hn-panel hn-parchment" id="hn-sheet-panel" ref={panelRef}>{panel}</div>
        </aside>
        {toast && <div className="hn-toast" role="status" key={toast.n}><Icon name="seal" size={20} /><span>{toast.text}</span></div>}
      </div>

      {!introSeen && s.status === 'active' && pending === null && (
        <Modal title="Bruges, 1460" kicker="The House of Niccolò" onClose={() => {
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
            Click a city to see its market and build. Click a unit, then right-click a city ({touch ? 'or long-press it, ' : ''}or press Send to) to order it there. Give a ship
            or train a trade route and it will run it alone. The Chapter tab shows what this chapter asks of you.
          </p>
          <p className="hn-soft">
            Rivals: {HOUSES.map(x => x.name).join(', ')}. The game runs to {END_YEAR}, about two and a half hours at Normal speed.
          </p>
        </Modal>
      )}

      {pending !== null && s.status === 'active' && (
        <Modal title={`${CHAPTERS[pending].title}: done`} kicker={`Chapter ${pending + 1} of ${CHAPTERS.length}`} onClose={() => act({ type: 'READ_CHAPTER' })}
          button={pending + 1 < CHAPTERS.length ? `Begin ${CHAPTERS[pending + 1].title}` : 'Play on'}>
          <p>{CHAPTERS[pending].outro}</p>
          {CHAPTERS[pending].reward.cash > 0 && <p style={{ color: UI.good, fontWeight: 700 }}>The house receives {d(CHAPTERS[pending].reward.cash)} and {CHAPTERS[pending].reward.standing} standing.</p>}
          {pending + 1 < CHAPTERS.length && (
            <>
              <h3>Chapter {pending + 2}: {CHAPTERS[pending + 1].title}</h3>
              <p>{CHAPTERS[pending + 1].intro}</p>
              {CHAPTERS[pending + 1].opens.length > 0 && (
                <p className="hn-soft">Now open to your house: {CHAPTERS[pending + 1].opens.map(r => REGION_NAMES[r] ?? r).join(', ')}.</p>
              )}
            </>
          )}
        </Modal>
      )}

      {s.status === 'ended' && <EndLedger s={s} />}
    </div>
  );
}

/**
 * The bottom sheet's handle (shown under 900px only): a grip and the selection's name. Drag it to
 * any height and it settles on the nearest of the three; tap it (or press Enter or Space) to step
 * peek, half, full and back; the up and down arrows step one way. The heights are the stylesheet's
 * (`--hn-peek`, half the space, and all of it but `--hn-sheet-gap`), so a drag settles where CSS puts it.
 */
function SheetHandle({ snap, setSnap, title, sheetRef }: {
  snap: Snap;
  setSnap: (s: Snap) => void;
  title: string;
  sheetRef: React.RefObject<HTMLElement>;
}) {
  const drag = useRef<{ id: number; y0: number; h0: number; moved: boolean } | null>(null);
  /** Set when a drag ends, so the click that the release raises does not also step the sheet. */
  const dragged = useRef(false);

  const heights = (): Record<Snap, number> => {
    const el = sheetRef.current;
    const room = el?.parentElement?.clientHeight ?? 600;
    const css = el ? getComputedStyle(el) : null;
    const peek = parseFloat(css?.getPropertyValue('--hn-peek') ?? '') || 104;
    const gap = parseFloat(css?.getPropertyValue('--hn-sheet-gap') ?? '') || 12;
    return { peek, half: room / 2, full: room - gap };
  };

  const end = (e: React.PointerEvent, settle: boolean) => {
    const dr = drag.current;
    const el = sheetRef.current;
    if (!dr || dr.id !== e.pointerId) return;
    drag.current = null;
    if (!dr.moved || !el) return;
    dragged.current = true;
    const h = el.getBoundingClientRect().height;
    const hs = heights();
    // The nearest height to where it was let go, leaning a little the way the finger was going.
    const aim = h + (h > dr.h0 ? 32 : -32);
    const next = settle ? SNAPS.reduce((best, sn) => (Math.abs(hs[sn] - aim) < Math.abs(hs[best] - aim) ? sn : best)) : snap;
    el.classList.remove('is-dragging');
    el.style.removeProperty('height');
    setSnap(next);
  };

  const step = (by: number) => {
    const i = SNAPS.indexOf(snap) + by;
    setSnap(SNAPS[Math.max(0, Math.min(SNAPS.length - 1, i))]);
  };

  const label = snap === 'full' ? 'lower the panel' : snap === 'half' ? 'raise the panel to full height' : 'raise the panel';
  return (
    <button
      type="button"
      className="hn-sheet-handle"
      aria-expanded={snap !== 'peek'}
      aria-controls="hn-sheet-panel"
      aria-label={`${title}: ${label}`}
      data-snap={snap}
      onPointerDown={e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const el = sheetRef.current;
        if (!el) return;
        drag.current = { id: e.pointerId, y0: e.clientY, h0: el.getBoundingClientRect().height, moved: false };
        dragged.current = false;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* lifted already */ }
      }}
      onPointerMove={e => {
        const dr = drag.current;
        const el = sheetRef.current;
        if (!dr || dr.id !== e.pointerId || !el) return;
        const dy = e.clientY - dr.y0;
        if (!dr.moved && Math.abs(dy) < 6) return;
        dr.moved = true;
        const hs = heights();
        el.classList.add('is-dragging');
        el.style.height = `${Math.round(Math.max(hs.peek, Math.min(hs.full, dr.h0 - dy)))}px`;
      }}
      onPointerUp={e => end(e, true)}
      onPointerCancel={e => end(e, false)}
      onClick={() => {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        setSnap(SNAPS[(SNAPS.indexOf(snap) + 1) % SNAPS.length]);
      }}
      onKeyDown={e => {
        if (e.key === 'ArrowUp') { e.preventDefault(); step(1); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
      }}
    >
      <span className="hn-sheet-grip" aria-hidden />
      <span className="hn-sheet-title">{title}</span>
      <span className="hn-sheet-chevron" aria-hidden />
    </button>
  );
}

/** A charter on a scroll: wooden rollers top and bottom, a title, the text, and a sealed footer. */
function Scroll({ title, kicker, children, foot }: { title: string; kicker?: string; children: React.ReactNode; foot: React.ReactNode }) {
  return (
    <div className="hn-modal-back" role="dialog" aria-modal="true" aria-label={title}>
      <div className="hn-scroll">
        <div className="hn-modal hn-parchment">
          {kicker && <p className="hn-kicker" style={{ textAlign: 'center' }}>{kicker}</p>}
          <h2 className="hn-modal-title">{title}</h2>
          <div className="hn-modal-rule" aria-hidden />
          {children}
          <div className="hn-modal-foot">
            <Icon name="seal" size={40} />
            {foot}
          </div>
        </div>
      </div>
    </div>
  );
}

function Modal({ title, children, onClose, button, kicker }: { title: string; children: React.ReactNode; onClose: () => void; button: string; kicker?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <Scroll title={title} kicker={kicker}
      foot={<button ref={ref} type="button" className="kit-btn kit-btn--primary nr-btn" onClick={onClose}>{button}</button>}>
      {children}
    </Scroll>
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
    <Scroll title={bankrupt ? 'The Medici call in the debt' : `${END_YEAR}: the final ledger`} kicker="The final ledger"
      foot={<Link to="/" className="kit-btn kit-btn--primary nr-btn" style={{ textDecoration: 'none' }}>Back to your houses</Link>}>
        <p className="hn-ledger-place">
          {bankrupt
            ? `On ${formatDate(s.day)} the Bruges branch closed your line. The house is sold up to pay it.`
            : `${s.chapter.won ? 'Every chapter done. ' : `You reached chapter ${s.chapter.index + 1} of ${CHAPTERS.length}. `}Your house finishes ${place === 1 ? 'first' : `in place ${place}`} of five.`}
        </p>
        <table className="hn-table" style={{ margin: '0.6rem 0' }}>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id} style={r.id === 'player' ? { fontWeight: 700 } : undefined}>
                <td style={{ width: '2rem', color: UI.textSoft }}>{i + 1}.</td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span className="hn-swatch" style={{ background: HOUSE_COLOUR[r.id] }} aria-hidden />
                    <span style={{ color: HOUSE_INK[r.id] }}>{r.name}</span>
                  </span>
                </td>
                <td className="num">{d(r.worth)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hn-soft">
          Condotte completed {st.contractsDone}, battles won {st.battlesWon}, missions done {st.missionsDone}, schemes foiled {st.schemesFoiled},
          cities visited {st.visited.length} of {Object.keys(CITY).length}.
        </p>
    </Scroll>
  );
}
