import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { SESSION_EXPIRED } from '../hooks/useGameCloud';
import { SAVE_MESSAGES } from '../lib/saveQueue';
import { clearToken } from '../lib/portalAuth';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { Button, LiveRegion } from '../lib/Kit';
import PortalNav from '../components/PortalNav';
import MapView, { cityPoint, unitPoint, type ClientPt, type MapControl, type OrderOutcome, type Selection } from '../components/MapView';
import { ShortcutsSheet } from '../components/Shortcuts';
import {
  ChapterPanel, CityPanel, ContractsPanel, HousePanel, RivalsPanel, UnitPanel,
} from '../components/panels';
import { NewsPanel } from '../components/NewsPanel';
import { LedgerPanel } from '../components/LedgerPanel';
import { useSaleNews } from '../components/TradePanel';
import { AlertsBar, LEVEL_LABEL } from '../components/AlertsBar';
import { FinalChronicle, Modal, PauseScreen, SinceCard } from '../components/Reports';
import { GoalCard, TeachCard, goalSeen, markGoalSeen, readTaught, writeTaught } from '../components/ModeCards';
import GuidedTour, { planTour, tourRecord, type RouteEditorState, type TourPlan, type TourView } from '../components/GuidedTour';
import { armSound, play, type Cue } from '../components/sound';
import { alerts, type Alert } from '../sim/alerts';
import { finalReport, summarySince, type SinceSummary } from '../sim/summary';
import { d, dShort } from '../components/ui';
import { Icon, type IconName } from '../components/icons';
import { refusal } from '../sim/actions';
import { CHAPTERS, CITY, END_YEAR, HOUSES, REGION_NAMES, formatDate, shortDate } from '../sim/content';
import type { Chronicle, GameAction, GameState } from '../sim/types';
import { creditLimit, netWorth } from '../sim/world';
import { findPath } from '../sim/map';
import {
  MODE_INFO, SYSTEM, chapterText, freeIntro, goalStatus, modeOf, systemOpen, systemsOpenedAt, unlockChapter,
} from '../sim/modes';
import type { SystemId } from '../sim/types';
import { FONT, UI } from '../theme';
import { BattlePopup } from '../components/BattleReport';
import { armiesOn } from '../sim/armies';

/** Days per second at each speed. */
const SPEEDS: readonly { label: string; rate: number; icon: IconName }[] = [
  { label: 'Pause', rate: 0, icon: 'pause' },
  { label: 'Slow', rate: 0.5, icon: 'slow' },
  { label: 'Normal', rate: 1, icon: 'normal' },
  { label: 'Fast', rate: 3, icon: 'fast' },
  { label: 'Very fast', rate: 8, icon: 'veryfast' },
];
const TICK_MS = 250;
/**
 * While the clock runs, the side panel is redrawn with the passing days at most this often (an order,
 * or the clock stopping, redraws it at once). Its pages are read, not watched, and the ledger's and a
 * city's are costly to build four times a second at Very fast.
 */
const PANEL_EVERY_MS = 600;

type Tab = 'selected' | 'house' | 'condotte' | 'chapter' | 'rivals' | 'chronicle' | 'ledger';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'selected', label: 'Selected', icon: 'selected' },
  { id: 'house', label: 'House', icon: 'house' },
  { id: 'condotte', label: 'Condotte', icon: 'condotte' },
  { id: 'chapter', label: 'Chapter', icon: 'chapter' },
  { id: 'rivals', label: 'Rivals', icon: 'rivals' },
  { id: 'chronicle', label: 'News', icon: 'chronicle' },
  { id: 'ledger', label: 'Ledger', icon: 'ledger' },
];

const introKey = (id: string) => `hniccolo_intro_${id}`;
const PLACE_SHORT = ['1st', '2nd', '3rd', '4th', '5th'];
/** The day (and wall time) this browser last saw a save at: for the "since you last played" card. */
const seenKey = (id: string) => `hn_seen_${id}`;
/** A save opened more than this long after it was last played, further on in game time, gets the card. */
const SINCE_AFTER_MS = 5 * 60_000;

function readSeen(id: string): { day: number; at: number } | null {
  try {
    const v = JSON.parse(localStorage.getItem(seenKey(id)) ?? 'null');
    return v && typeof v.day === 'number' && typeof v.at === 'number' ? v : null;
  } catch {
    return null;
  }
}

/** Notes (info-level alerts) the player has put away, by alert id, per save. */
const dismissKey = (id: string) => `hn_dismissed_${id}`;
function readDismissed(id: string): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(dismissKey(id)) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}
function writeDismissed(id: string, ids: Set<string>) {
  try {
    if (ids.size) localStorage.setItem(dismissKey(id), JSON.stringify([...ids]));
    else localStorage.removeItem(dismissKey(id));
  } catch { /* private mode */ }
}

/** A chronicle entry's identity across clones of the state (the reducer clones, so not by reference). */
const entryKey = (c: Chronicle) => `${c.day}|${c.kind}|${c.text}`;

/** The cue a new chronicle entry deserves, if any. */
function cueFor(c: Chronicle): Cue | null {
  if (c.kind === 'arrival') return 'arrival';
  if (c.kind === 'chapter' && c.tone === 'story' && / is complete\./.test(c.text)) return 'fanfare';
  if (c.kind === 'contract' && c.tone === 'good' && /fulfilled/.test(c.text)) return 'fanfare';
  if ((c.kind === 'rival' || c.kind === 'raid') && (c.tone === 'bad' || c.tone === 'warn')) return 'scheme';
  if (c.kind === 'debt' && c.tone === 'bad') return 'alarm';
  return null;
}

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

/**
 * Full screen for the game screen's root (the Fullscreen API). `enabled` is false where the browser
 * offers none (an iPhone's Safari), and the control is then not shown at all. `on` follows
 * fullscreenchange, so it stays true to the page when the browser's own Escape leaves full screen;
 * `leftAt` is when it last did, so that Escape is not also taken as the game's.
 */
function useFullscreen(ref: React.RefObject<HTMLElement>) {
  const enabled = typeof document !== 'undefined' && !!document.fullscreenEnabled;
  const [on, setOn] = useState(false);
  const leftAt = useRef(0);
  useEffect(() => {
    const read = () => {
      const now = !!document.fullscreenElement && document.fullscreenElement === ref.current;
      setOn(was => {
        if (was && !now) leftAt.current = performance.now();
        return now;
      });
    };
    document.addEventListener('fullscreenchange', read);
    return () => document.removeEventListener('fullscreenchange', read);
  }, [ref]);
  const toggle = useCallback(async (): Promise<string | null> => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (ref.current) await ref.current.requestFullscreen({ navigationUI: 'hide' });
      return null;
    } catch {
      return 'The browser would not go to full screen just now.';
    }
  }, [ref]);
  return { enabled, on, toggle, leftAt };
}

/** The tabs the letter keys open (the shortcuts sheet, components/Shortcuts.tsx, lists them). */
const TAB_KEYS: Record<string, Tab> = { i: 'selected', b: 'house', k: 'condotte', g: 'chapter', r: 'rivals', n: 'chronicle', l: 'ledger' };
const TAB_KEY_OF = Object.fromEntries(Object.entries(TAB_KEYS).map(([k, v]) => [v, k.toUpperCase()])) as Record<Tab, string>;

/** A toast beside a point on the screen (where an order was given), kept inside the window. */
function nearStyle(at: ClientPt): React.CSSProperties {
  const w = Math.min(288, window.innerWidth - 16);
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, at.x - 24));
  const below = at.y + 18 + 72 < window.innerHeight;
  return below ? { left, top: at.y + 18, maxWidth: w } : { left, top: Math.max(8, at.y - 84), maxWidth: w };
}
/** How far an arrow key pans, as a share of the map, and how much a zoom key zooms. */
const PAN_STEP = 0.15;
const ZOOM_STEP = 1.25;

/**
 * An online game (multiplayer-scope.md §4.6, pages/OnlineHouse.tsx): the screen shows this seat's own view
 * of the game, its orders go to the relay rather than the reducer, and its clock is the relay's, shared by
 * everyone. Everything else, every panel and order, is the same screen: the view puts this person's house in
 * the player's place, so the screen's 'player' is theirs.
 */
export interface OnlineSeat {
  /** The view's id (online-<match>), for the per-game notes kept on this device. */
  id: string;
  /** The house this seat plays, as the table names it ('The Charetty house', 'St Pol and Ribérac'). */
  houseName: string;
  view: GameState | null;
  /** Sends an order; a sentence when it cannot be sent (the house broken up, the link down). */
  order: (a: GameAction) => string | null;
  /** The shared clock as a speed button (0 paused, 1 Slow ... 4 Very fast), and asking for one. */
  speedIndex: number;
  clockLabel: string;
  chooseSpeed: (i: number) => void;
  /** Smooths the map between days: the share of the day gone by (0 when held). */
  frac: number;
  /** The place figure in the header: among the people's houses only. */
  place: { value: string; full: string; tone?: 'warn' };
  /** Shown above the map: who plays, the clock, orders on their way, the connection. */
  bar: ReactNode;
  /** The Goal tab online: the table's rule and standings, in place of free play's goal among five houses. */
  goal: ReactNode;
  /** The online menu's own part: pauses left, leaving the game. */
  menu: (close: () => void) => ReactNode;
  /** The game's end, as the portal and this browser see it, or null while it runs. */
  over: ReactNode | null;
}

const NO_SAVES: never[] = [];
const NOTHING = () => {};

export default function GameScreen({ online }: { online?: OnlineSeat } = {}) {
  const params = useParams();
  const id = online ? online.id : params.id;
  const navigate = useNavigate();
  const hybrid = useGameHybrid();
  // Online, refusals the relay link gives come back as a sentence; the toast is defined below, so by a ref.
  const toastRef = useRef<((t: string) => void) | null>(null);
  const onlineOrder = online?.order;
  const onlineDispatch = useCallback((a: GameAction) => {
    const no = onlineOrder?.(a);
    if (no) toastRef.current?.(no);
  }, [onlineOrder]);
  const { state, error, loadGame, dispatch, flush, saves, savesLoaded, copyGame, renameGame } = online
    ? { ...hybrid, state: online.view, error: null, loadGame: NOTHING, dispatch: onlineDispatch, flush: NOTHING, saves: NO_SAVES, savesLoaded: true }
    : hybrid;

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
  /** A word to the player; `at`, a point on the screen to show it beside (an order's refusal, by the pointer). */
  const [toast, setToast] = useState<{ text: string; n: number; at?: ClientPt } | null>(null);
  /** The keyboard shortcuts sheet, and whether it was opened from the Menu (closing it goes back there). */
  const [keysOpen, setKeysOpen] = useState(false);
  const keysFromMenu = useRef(false);
  const mapControl = useRef<MapControl | null>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const fs = useFullscreen(screenRef);
  const [focus, setFocus] = useState<{ x: number; y: number; n: number; cover?: number } | null>(null);
  const [introSeen, setIntroSeen] = useState(true);
  const [snap, setSnap] = useState<Snap>('peek');
  const sheetRef = useRef<HTMLElement>(null);
  /** A finger, not a mouse: the map's hints speak of a long press rather than a right-click. */
  const touch = useMedia('(hover: none), (pointer: coarse)');
  /** The phone layout: the panel is a bottom sheet over the map. */
  const sheetLayout = useMedia('(max-width: 900px)');
  const mainRef = useRef<HTMLDivElement>(null);
  const acc = useRef(0);
  const lastSpeed = useRef(2);
  /** The pause screen (also the game's menu), the "since you last played" card, and the final chronicle. */
  const [pauseOpen, setPauseOpen] = useState(false);
  const [since, setSince] = useState<SinceSummary | null>(null);
  const [finalOpen, setFinalOpen] = useState(true);
  const speedBeforePause = useRef(0);
  /** Where this sitting began, for the pause screen's summary. */
  const session = useRef<{ id: string; day: number; state: GameState } | null>(null);
  /** The save whose "last seen" day has been read (and may now be written). */
  const seenFor = useRef<string | null>(null);
  const [live, setLive] = useState<{ text: string; n: number }>({ text: '', n: 0 });
  /** The guided first session (components/GuidedTour.tsx): its plan while it runs, and what its step needs. */
  const [tourPlan, setTourPlan] = useState<TourPlan | null>(null);
  const [tourStep, setTourStep] = useState<{ hold: boolean; target: string | null }>({ hold: false, target: null });
  const onTourStep = useCallback((st: { hold: boolean; target: string | null }) => {
    setTourStep(prev => (prev.hold === st.hold && prev.target === st.target ? prev : st));
  }, []);
  /** What the city panel deals from, and the route editor's draft: the tour points inside both. */
  const [hold, setHold] = useState<{ city: string; id: string } | null>(null);
  const [editor, setEditor] = useState<RouteEditorState | null>(null);
  /** The player's own clicks, counted: a tour step asks for a click, not for a state that may already hold. */
  const [nonce, setNonce] = useState({ select: 0, tab: 0, speed: 0 });
  const bump = useCallback((k: 'select' | 'tab' | 'speed') => setNonce(n => ({ ...n, [k]: n[k] + 1 })), []);
  const onlineSpeed = online?.chooseSpeed;
  const onlineGoal = online?.goal;
  const chooseSpeed = useCallback((i: number) => {
    // Online the clock is the relay's: a speed button asks it for a pace, or for a pause.
    if (onlineSpeed) onlineSpeed(i);
    else setSpeed(i);
    bump('speed');
  }, [bump, onlineSpeed]);
  /** The speed the buttons show: the relay's clock online, this screen's own otherwise. */
  const shownSpeed = online ? online.speedIndex : speed;

  useEffect(() => armSound(), []);

  /**
   * Story's teaching cards: the systems this browser has shown a card for (components/ModeCards.tsx),
   * read once per save. Free play's goal card: shown once, when the goal is met.
   */
  const [taught, setTaught] = useState<{ id: string; list: SystemId[] } | null>(null);
  const [goalShown, setGoalShown] = useState<{ id: string; seen: boolean } | null>(null);
  const storyId = s && modeOf(s) === 'story' ? s.id : null;
  const freeId = s && modeOf(s) === 'free' ? s.id : null;
  useEffect(() => {
    const cur = latest.current;
    if (storyId && cur && cur.id === storyId) setTaught({ id: storyId, list: readTaught(cur) });
  }, [storyId]);
  useEffect(() => {
    if (freeId) setGoalShown({ id: freeId, seen: goalSeen(freeId) });
  }, [freeId]);
  const taughtList = taught && s && taught.id === s.id ? taught.list : null;
  /** The next system to teach: open in the save, not yet shown here (and not the first chapter's, which the introduction covers). */
  const teachId: SystemId | null = s && taughtList
    ? (s.story?.open ?? []).find(x => unlockChapter(x) > 0 && !taughtList.includes(x)) ?? null
    : null;
  /**
   * After "Show me" the next card waits a few seconds, so the control just shown is seen before
   * another lesson covers it (the second chapter opens two systems at once).
   */
  const [teachRest, setTeachRest] = useState(false);
  useEffect(() => {
    if (!teachRest) return;
    const t = window.setTimeout(() => setTeachRest(false), 5000);
    return () => window.clearTimeout(t);
  }, [teachRest]);
  const markTaught = useCallback((x: SystemId) => {
    setTaught(prev => {
      if (!prev || prev.list.includes(x)) return prev;
      const list = [...prev.list, x];
      writeTaught(prev.id, list);
      return { id: prev.id, list };
    });
  }, []);
  const goal = useMemo(() => (s ? goalStatus(s) : null), [s]);
  const goalCardDue = !online && !!s && !!goal && goal.met && s.status === 'active' && !!goalShown && goalShown.id === s.id && !goalShown.seen;
  const closeGoal = useCallback(() => {
    setGoalShown(prev => {
      if (prev) markGoalSeen(prev.id);
      return prev ? { ...prev, seen: true } : prev;
    });
  }, []);
  /** Polite announcements: a part of the house opening, the goal met. */
  const [news, setNews] = useState<{ text: string; n: number }>({ text: '', n: 0 });

  useEffect(() => {
    if (!id) return;
    try {
      setIntroSeen(localStorage.getItem(introKey(id)) === '1');
    } catch {
      setIntroSeen(true);
    }
  }, [id]);

  // This sitting starts when the save is first shown.
  useEffect(() => {
    if (s && session.current?.id !== s.id) session.current = { id: s.id, day: s.day, state: s };
  }, [s]);

  // Since you last played: read the day this browser last saw the save, once its list (and so its
  // savedAt) is in. Opened long after it was last played, and further on in game time, the factor reports.
  useEffect(() => {
    if (!s || !savesLoaded || seenFor.current === s.id) return;
    seenFor.current = s.id;
    if (online) return;
    const seen = readSeen(s.id);
    const lastAt = saves.find(x => x.id === s.id)?.savedAt ?? seen?.at ?? Date.now();
    if (seen && s.day > seen.day && Date.now() - lastAt > SINCE_AFTER_MS) setSince(summarySince(s, seen.day));
  }, [s, savesLoaded, saves]);
  // ...and keep it up to date as the game is played here.
  const seenDay = s?.day;
  const seenId = s?.id;
  useEffect(() => {
    if (seenId === undefined || seenDay === undefined || seenFor.current !== seenId) return;
    try { localStorage.setItem(seenKey(seenId), JSON.stringify({ day: seenDay, at: Date.now() })); } catch { /* private mode */ }
  }, [seenId, seenDay]);

  // Alerts: what waits on the player, most urgent first. A note (info) can be put away; it stays
  // away while its condition holds, and comes back if the condition clears and returns.
  // The previous list goes back in, so an alert near its threshold (cash running low) does not flicker.
  const prevAlerts = useRef<{ id: string; list: Alert[] } | null>(null);
  const alertList = useMemo(() => {
    if (!s) return [];
    const prev = prevAlerts.current && prevAlerts.current.id === s.id ? prevAlerts.current.list : undefined;
    const list = alerts(s, prev);
    prevAlerts.current = { id: s.id, list };
    return list;
  }, [s]);
  const [dismissed, setDismissed] = useState<{ id: string; ids: Set<string> }>({ id: '', ids: new Set() });
  const saveId = s?.id;
  useEffect(() => {
    if (saveId) setDismissed({ id: saveId, ids: readDismissed(saveId) });
  }, [saveId]);
  useEffect(() => {
    if (!saveId || dismissed.id !== saveId || dismissed.ids.size === 0) return;
    const present = new Set(alertList.map(a => a.id));
    const kept = new Set([...dismissed.ids].filter(x => present.has(x)));
    if (kept.size === dismissed.ids.size) return;
    writeDismissed(saveId, kept);
    setDismissed({ id: saveId, ids: kept });
  }, [alertList, dismissed, saveId]);
  const dismissedIds = dismissed.id === saveId ? dismissed.ids : null;
  const shownAlerts = useMemo(
    () => (dismissedIds?.size ? alertList.filter(a => !(a.level === 'info' && dismissedIds.has(a.id))) : alertList),
    [alertList, dismissedIds],
  );
  const hiddenNotes = alertList.length - shownAlerts.length;
  const dismissAlert = useCallback((a: Alert) => {
    if (!saveId || a.level !== 'info') return;
    setDismissed(prev => {
      const ids = new Set(prev.id === saveId ? prev.ids : []);
      ids.add(a.id);
      writeDismissed(saveId, ids);
      return { id: saveId, ids };
    });
  }, [saveId]);
  const restoreNotes = useCallback(() => {
    if (!saveId) return;
    writeDismissed(saveId, new Set());
    setDismissed({ id: saveId, ids: new Set() });
  }, [saveId]);
  // The alarm and the spoken warning: once for an alert that turns urgent, not again while it stays
  // in the list, however often its level changes.
  const urgentSeen = useRef<{ id: string; ids: Set<string> } | null>(null);
  useEffect(() => {
    if (!s) return;
    const prev = urgentSeen.current && urgentSeen.current.id === s.id ? urgentSeen.current : null;
    const present = new Set(alertList.map(a => a.id));
    const ids = new Set([...(prev?.ids ?? [])].filter(x => present.has(x)));
    const fresh = alertList.filter(a => a.level === 'urgent' && !ids.has(a.id));
    for (const a of fresh) ids.add(a.id);
    urgentSeen.current = { id: s.id, ids };
    if (!prev || !fresh.length) return;
    setLive(l => ({ text: `${LEVEL_LABEL.urgent}: ${fresh.map(a => a.text).join(' ')}`, n: l.n + 1 }));
    play('alarm');
  }, [alertList, s]);

  // On a phone the sheet raised full stops below the alerts (and any save warning), so its handle
  // is never under them and can always be pressed to lower it.
  const hasState = !!s;
  useEffect(() => {
    const main = mainRef.current;
    const wrap = main?.querySelector<HTMLElement>('.hn-map-wrap');
    if (!main || !wrap) return;
    const measure = () => {
      const gap = Math.max(12, Math.round(wrap.getBoundingClientRect().top - main.getBoundingClientRect().top) + 6);
      main.style.setProperty('--hn-sheet-gap', `${gap}px`);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    ro.observe(main);
    return () => ro.disconnect();
  }, [hasState]);

  // Sounds for news as it is written: an arrival, a win, a rival's scheme. Rate-limited in sound.ts.
  const chronTop = useRef<{ id: string; key: string } | null>(null);
  useEffect(() => {
    if (!s) return;
    const prev = chronTop.current;
    chronTop.current = { id: s.id, key: s.chronicle[0] ? entryKey(s.chronicle[0]) : '' };
    if (!prev || prev.id !== s.id || !s.chronicle.length) return;
    const fresh: Chronicle[] = [];
    for (const c of s.chronicle) {
      if (entryKey(c) === prev.key || fresh.length >= 12) break;
      fresh.push(c);
    }
    const cues = fresh.map(cueFor).filter((c): c is Cue => c !== null);
    // The most telling of what just happened: a win, then a scheme, then an alarm, then an arrival.
    const order: Cue[] = ['fanfare', 'scheme', 'alarm', 'arrival'];
    const best = order.find(c => cues.includes(c));
    if (best) play(best);
  }, [s]);

  // A teaching card or the goal card waits behind the others and comes up when they are closed.
  const otherModal = !!s && (s.chapter.pendingCard !== null || s.status !== 'active' || !introSeen || pauseOpen || since !== null || keysOpen);
  const teachUp = !!teachId && !otherModal && !teachRest;
  const goalUp = goalCardDue && !otherModal && !teachUp;
  const modalOpen = otherModal || teachUp || goalUp;
  useEffect(() => {
    if (teachId && teachUp) setNews(n => ({ text: `Open to your house: ${SYSTEM[teachId].name}. ${SYSTEM[teachId].blurb}`, n: n.n + 1 }));
  }, [teachId, teachUp]);
  const goalWords = goal?.text ?? '';
  useEffect(() => {
    if (goalUp) setNews(n => ({ text: `The goal is met. ${goalWords}`, n: n.n + 1 }));
  }, [goalUp, goalWords]);
  const tourOn = !!tourPlan && !!s && s.status === 'active';
  // The tour holds the clock on every step that teaches something other than time passing.
  const tourHold = tourOn && tourStep.hold;
  const running = !online && !!s && !modalOpen && speed > 0 && !tourHold;
  useEffect(() => { if (tourHold && speed > 0) setSpeed(0); }, [tourHold, speed]);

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

  const showToast = useCallback((text: string, at?: ClientPt) => setToast(t => ({ text, n: (t?.n ?? 0) + 1, at })), []);
  toastRef.current = showToast;
  // Each sale made by hand says what it fetched against what it cost (TradePanel.tsx).
  useSaleNews(s, showToast);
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
    bump('select');
    setTab('selected');
    setTargeting(false);
    const u = latest.current?.units.find(x => x.id === uid);
    if (u) {
      const [x, y] = unitPoint(u, 0);
      setFocus(f => ({ x, y, n: (f?.n ?? 0) + 1 }));
    }
  }, [bump]);
  const selectCity = useCallback((cid: string, centre = true) => {
    setSelection({ kind: 'city', id: cid });
    bump('select');
    setTab('selected');
    setTargeting(false);
    if (centre) {
      const [x, y] = cityPoint(cid);
      setFocus(f => ({ x, y, n: (f?.n ?? 0) + 1 }));
    }
  }, [bump]);

  // A new page of the ledger opens at its top, not wherever the last one was scrolled to.
  const panelRef = useRef<HTMLDivElement>(null);
  const panelKey = `${tab}:${selection?.kind ?? ''}:${selection?.id ?? ''}`;
  useEffect(() => { panelRef.current?.scrollTo?.({ top: 0 }); }, [panelKey]);

  const selectedUnit = selection?.kind === 'unit' && s ? s.units.find(u => u.id === selection.id) : undefined;
  const canOrder = !!selectedUnit && selectedUnit.owner === 'player';

  // "Send to" wants a city tapped on the map: on a phone, the sheet drops out of the way.
  useEffect(() => { if (targeting) setSnap('peek'); }, [targeting]);

  // Stable across ticks (the unit is read when the order is given), so the panel need not redraw for it.
  const selectedUnitRef = useRef(selectedUnit);
  selectedUnitRef.current = selectedUnit;
  /**
   * Send the selected unit to a city: a right-click, a long press, a tap while choosing, or "Send to".
   * Through the sim's own MOVE and nothing else; its refusal, if any, is shown beside the pointer
   * (`at`). On the city the unit already stands in, the city's page opens instead: the obvious thing.
   */
  const order = useCallback((city: string, at?: ClientPt): OrderOutcome => {
    const u = selectedUnitRef.current;
    const cur = latest.current;
    if (!u || !cur || u.owner !== 'player') return 'none';
    if (u.at === city && u.path.length === 0) {
      selectCity(city, false);
      return 'opened';
    }
    const a: GameAction = { type: 'MOVE', unitId: u.id, to: city };
    const no = refusal(cur, a);
    if (no) {
      showToast(no, at);
      setNews(n => ({ text: no, n: n.n + 1 }));
      return 'refused';
    }
    const from = u.at ?? u.to;
    const p = from ? findPath(cur, 'player', u.kind, from, city) : null;
    dispatch(a);
    setTargeting(false);
    const days = p ? Math.max(1, Math.ceil(p.days + (u.at ? 0 : Math.max(0, u.legDays - u.progress)))) : 0;
    setNews(n => ({ text: `${u.name} sets out for ${CITY[city]?.name ?? city}${days ? `, ${days} day${days === 1 ? '' : 's'}` : ''}.`, n: n.n + 1 }));
    return 'sent';
  }, [dispatch, selectCity, showToast]);

  const openPause = useCallback(() => {
    setSpeed(sp => {
      speedBeforePause.current = sp;
      return 0;
    });
    setPauseOpen(true);
  }, []);
  const resume = useCallback(() => {
    setPauseOpen(false);
    setSpeed(speedBeforePause.current || 0);
  }, []);

  /** A page of the panel, as its tab does: on a phone, a lowered sheet rises so the page can be read. */
  const openTab = useCallback((id: Tab) => {
    setTab(id);
    bump('tab');
    setSnap(sn => (sn === 'peek' ? 'half' : sn));
  }, [bump]);
  /** Bring a point of the sheet to the middle of the map. */
  const centreOn = useCallback((x: number, y: number) => setFocus(f => ({ x, y, n: (f?.n ?? 0) + 1 })), []);
  const openKeys = useCallback((fromMenu: boolean) => {
    keysFromMenu.current = fromMenu;
    if (fromMenu) setPauseOpen(false);
    else {
      // The sheet holds the clock as the Menu does, and gives it back as it was.
      setSpeed(sp => {
        speedBeforePause.current = sp;
        return 0;
      });
    }
    setKeysOpen(true);
  }, []);
  const closeKeys = useCallback(() => {
    setKeysOpen(false);
    if (keysFromMenu.current) setPauseOpen(true);
    else setSpeed(speedBeforePause.current || 0);
  }, []);
  const toggleFullscreen = useCallback(() => {
    void fs.toggle().then(why => { if (why) showToast(why); });
  }, [fs, showToast]);

  /**
   * The keyboard (the list the player sees is components/Shortcuts.tsx: keep the two in step). Never
   * while typing in a field, and never with Ctrl, Cmd or Alt held (the browser's). With a card or the
   * Menu up, only Escape, and that is the card's own. Escape steps back one thing at a time: stop
   * choosing where to send, close a town's list of units, deselect, then open the Menu. Full screen's
   * own Escape is the browser's: it does not reach here, and one just after leaving is ignored.
   */
  const onlineKeys = useRef<{ speedIndex: number; chooseSpeed: (i: number) => void } | null>(null);
  onlineKeys.current = online ? { speedIndex: online.speedIndex, chooseSpeed: online.chooseSpeed } : null;
  const keyState = useRef({ targeting, blocked: false, selection, fsEnabled: false });
  keyState.current = {
    targeting,
    selection,
    fsEnabled: fs.enabled,
    // The pause screen opens over a finished game too, once its chronicle is closed.
    blocked: !!s && (s.chapter.pendingCard !== null || (!introSeen && s.status === 'active') || pauseOpen || since !== null
      || (s.status === 'ended' && finalOpen) || teachUp || goalUp || keysOpen),
  };
  const fsLeftAt = fs.leftAt;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const k = keyState.current;
      if (e.key === 'Escape') {
        if (e.defaultPrevented || k.blocked) return;
        if (performance.now() - fsLeftAt.current < 400) return;
        if (k.targeting) setTargeting(false);
        else if (mapControl.current?.closeStack()) { /* the town's list closed */ }
        else if (k.selection) setSelection(null);
        else openPause();
        return;
      }
      if (k.blocked) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      // Arrows belong to whatever has the focus (a select's options, the sheet's handle, the worth
      // chart) unless that is the page itself or the map.
      const free = !t || t === document.body || !!t.closest('.hn-map-wrap');
      const pan = (fx: number, fy: number) => { e.preventDefault(); mapControl.current?.pan(fx, fy); };
      switch (key) {
        case 'ArrowLeft': if (free) pan(-PAN_STEP, 0); return;
        case 'ArrowRight': if (free) pan(PAN_STEP, 0); return;
        case 'ArrowUp': if (free) pan(0, -PAN_STEP); return;
        case 'ArrowDown': if (free) pan(0, PAN_STEP); return;
        case 'a': pan(-PAN_STEP, 0); return;
        case 'd': pan(PAN_STEP, 0); return;
        case 'w': pan(0, -PAN_STEP); return;
        case 's': pan(0, PAN_STEP); return;
        case 'e': case ']': e.preventDefault(); mapControl.current?.zoom(ZOOM_STEP); return;
        case 'q': case '[': e.preventDefault(); mapControl.current?.zoom(1 / ZOOM_STEP); return;
      }
      if (e.repeat) return;
      const shared = onlineKeys.current;
      if (shared && (key === ' ' || key === 'p' || key === '+' || key === '=' || key === '-' || key === '_')) {
        // Online the keys ask the shared clock, as its buttons do.
        e.preventDefault();
        const cur = shared.speedIndex;
        if (key === ' ' || key === 'p') {
          if (cur > 0) lastSpeed.current = cur;
          shared.chooseSpeed(cur > 0 ? 0 : lastSpeed.current || 2);
        } else shared.chooseSpeed(key === '+' || key === '=' ? Math.min(SPEEDS.length - 1, cur + 1) : Math.max(0, cur - 1));
        bump('speed');
      } else if (key === ' ' || key === 'p') {
        e.preventDefault();
        setSpeed(sp => {
          if (sp > 0) { lastSpeed.current = sp; return 0; }
          return lastSpeed.current || 2;
        });
        bump('speed');
      } else if (/^[1-5]$/.test(key)) chooseSpeed(Number(key) - 1);
      else if (key === '+' || key === '=') {
        setSpeed(sp => Math.min(SPEEDS.length - 1, sp + 1));
        bump('speed');
      } else if (key === '-' || key === '_') {
        setSpeed(sp => Math.max(0, sp - 1));
        bump('speed');
      } else if (key === '.' || key === ',' || key === '>' || key === '<') {
        // Your units in turn, from the one selected.
        const cur = latest.current;
        const mine = cur?.units.filter(u => u.owner === 'player') ?? [];
        if (!mine.length) return;
        const sel = k.selection?.kind === 'unit' ? mine.findIndex(u => u.id === k.selection!.id) : -1;
        const by = key === '.' || key === '>' ? 1 : -1;
        const next = sel < 0 ? (by > 0 ? 0 : mine.length - 1) : (sel + by + mine.length) % mine.length;
        selectUnit(mine[next].id);
      } else if (key === 'c' || key === 'Home') {
        e.preventDefault();
        const cur = latest.current;
        if (!cur) return;
        const sel = k.selection;
        const u = sel?.kind === 'unit' ? cur.units.find(x => x.id === sel.id) : undefined;
        if (u) centreOn(...unitPoint(u, 0));
        else if (sel?.kind === 'city') centreOn(...cityPoint(sel.id));
        else centreOn(...cityPoint(cur.buildings.find(b => b.owner === 'player' && b.kind === 'agency')?.city ?? 'bruges'));
      } else if (TAB_KEYS[key]) {
        const cur = latest.current;
        if (TAB_KEYS[key] === 'condotte' && cur && !systemOpen(cur, 'arms')) return;
        openTab(TAB_KEYS[key]);
      } else if (key === 'm') openPause();
      else if (key === 'f') { if (k.fsEnabled) toggleFullscreen(); }
      else if (key === '?' || key === 'h') openKeys(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openPause, bump, chooseSpeed, selectUnit, centreOn, openTab, openKeys, toggleFullscreen, fsLeftAt]);

  // The tour's step names an element: bring it within reach. On a phone, a control in the panel
  // needs the sheet raised and a city on the map needs it lowered; a city or train the step points
  // at on the map is brought to the middle of it.
  const tourTarget = tourOn ? tourStep.target : null;
  useEffect(() => {
    if (!tourTarget) return;
    const el = document.getElementById(tourTarget);
    if (!el) return;
    if (el.closest('#hn-sheet-panel')) setSnap(sn => (sn === 'peek' ? 'half' : sn));
    else if (el.closest('.hn-map')) {
      setSnap('peek');
      const cur = latest.current;
      const city = /^hn-city-(.+)$/.exec(tourTarget)?.[1];
      const unit = /^hn-unit-(.+)$/.exec(tourTarget)?.[1];
      const u = unit ? cur?.units.find(x => x.id === unit) : undefined;
      const at = city ? cityPoint(city) : u ? unitPoint(u, 0) : null;
      if (at) setFocus(f => ({ x: at[0], y: at[1], n: (f?.n ?? 0) + 1 }));
    }
  }, [tourTarget]);

  const startTour = useCallback(() => {
    const cur = latest.current;
    if (!cur) return;
    const p = planTour(cur);
    if ('why' in p) { showToast(p.why); return; }
    setSpeed(0);
    setTargeting(false);
    setTourStep({ hold: true, target: null });
    setTourPlan(p);
  }, [showToast]);
  const endTour = useCallback(() => setTourPlan(null), []);

  // An alert does the obvious thing: select its unit or city, or open the page it is about.
  const onAlert = useCallback((a: Alert) => {
    const raise = () => setSnap(sn => (sn === 'peek' ? 'half' : sn));
    switch (a.action) {
      case 'select-unit':
        if (a.unitId) selectUnit(a.unitId);
        else if (a.city) selectCity(a.city);
        raise();
        break;
      case 'select-city':
        if (a.city) selectCity(a.city);
        raise();
        break;
      case 'open-condotte': setTab('condotte'); raise(); break;
      case 'open-rivals': setTab('rivals'); raise(); break;
      case 'read-chapter': setTab('chapter'); raise(); break;
      case 'repay':
      case 'open-house':
        setTab('house');
        raise();
        // The credit line: scrolled to and its amount focused, ready to repay or borrow.
        window.setTimeout(() => {
          const el = document.getElementById('hn-credit');
          el?.scrollIntoView({ block: 'start' });
          el?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
        }, 60);
        break;
      default:
        if (a.unitId) selectUnit(a.unitId);
        else if (a.city) selectCity(a.city);
    }
  }, [selectUnit, selectCity]);

  /**
   * A teaching card's "Show me": the page the system lives on, with its control brought into view in
   * the panel and lit for a moment. Only the panel scrolls (scrollIntoView would scroll the 100dvh
   * screen itself, as the guided tour learned).
   */
  const showMe = useCallback((x: SystemId) => {
    const cur = latest.current;
    if (!cur) return;
    markTaught(x);
    setTeachRest(true);
    let target = '';
    let city: string | null = null;
    const company = cur.units.find(u => u.owner === 'player' && u.kind === 'company');
    const agencyCity = cur.buildings.find(b => b.owner === 'player' && b.kind === 'agency')?.city ?? 'bruges';
    if (x === 'credit') { setTab('house'); target = 'hn-credit'; }
    else if (x === 'arms') {
      if (company) { selectUnit(company.id); target = 'hn-company-offers'; }
      else setTab('condotte');
    } else if (x === 'works') {
      // A workshop where the city has a craft: Florence's cloth, which Story's second chapter asks for.
      // Without an agency there the workshop cannot be built yet, so the agency is what is shown.
      city = cur.cities.florence && systemOpen(cur, 'works') ? 'florence' : agencyCity;
      const agency = cur.buildings.some(b => b.owner === 'player' && b.kind === 'agency' && b.city === city);
      target = agency ? 'hn-building-workshop' : 'hn-build-agency';
    } else if (x === 'banking') { city = agencyCity; target = 'hn-building-bank'; }
    else if (x === 'agents') { city = agencyCity; target = 'hn-buy-unit-agent'; }
    else setTab('chapter');
    if (city) selectCity(city);
    setSnap(sn => (sn === 'peek' ? 'half' : sn));
    if (!target) return;
    window.setTimeout(() => {
      // The city to the middle of the map that can be seen: on a phone the raised sheet hides its foot.
      const map = document.querySelector('.hn-map')?.getBoundingClientRect();
      const sheet = sheetRef.current?.getBoundingClientRect();
      if (city && map) {
        const over = sheet && sheet.left < map.right - 1 && sheet.right > map.left + 1 ? Math.max(0, map.bottom - sheet.top) : 0;
        const [cx, cy] = cityPoint(city);
        setFocus(f => ({ x: cx, y: cy, n: (f?.n ?? 0) + 1, cover: over }));
      }
      const el = document.getElementById(target);
      const panel = document.getElementById('hn-sheet-panel');
      if (!el || !panel) return;
      const r = el.getBoundingClientRect(), box = panel.getBoundingClientRect();
      if (r.top < box.top || r.bottom > box.bottom) panel.scrollTop += r.top - box.top - Math.max(0, (box.height - r.height) / 3);
      el.classList.remove('hn-showme');
      void el.offsetWidth;
      el.classList.add('hn-showme');
      window.setTimeout(() => el.classList.remove('hn-showme'), 2600);
      (el.matches('button') ? el : el.querySelector<HTMLElement>('button:not([disabled]), input'))?.focus({ preventScroll: true });
    }, 350);
  }, [markTaught, selectCity, selectUnit]);

  const sessionSummary = useMemo(() => {
    if (!pauseOpen || !s) return null;
    const ses = session.current && session.current.id === s.id ? session.current : null;
    return summarySince(s, ses?.day ?? s.day, ses?.state);
  }, [pauseOpen, s]);
  const report = useMemo(() => (s && s.status === 'ended' ? finalReport(s) : null), [s]);
  const tourView: TourView | null = useMemo(() => (s ? { s, selection, tab, targeting, speed, hold, editor, touch, nonce } : null),
    [s, selection, tab, targeting, speed, hold, editor, touch, nonce]);
  const tourWhy = useMemo(() => {
    if (!pauseOpen || !s) return null;
    const p = planTour(s);
    return 'why' in p ? p.why : null;
  }, [pauseOpen, s]);

  // The panel's state: the live one, or while the clock runs the one it last drew, for up to
  // PANEL_EVERY_MS after a day passes. Decided from what was last committed (refs written in an
  // effect), so a double render in development decides the same way.
  const panelShown = useRef<{ s: GameState; at: number } | null>(null);
  const lastS = useRef<GameState | null>(null);
  const held = panelShown.current;
  const tabWanted = tab;
  const panelS: GameState | null = s && (running || !!online) && held && held.s.id === s.id && lastS.current?.id === s.id
    && lastS.current.day !== s.day && performance.now() - held.at < PANEL_EVERY_MS ? held.s : s;
  useEffect(() => {
    lastS.current = s;
    if (panelS && panelShown.current?.s !== panelS) panelShown.current = { s: panelS, at: performance.now() };
  });

  const panel = useMemo(() => {
    const ps = panelS;
    if (!ps) return null;
    // Story: the Condotte tab is not shown until companies open; the chapter's page stands in.
    const tab = tabWanted === 'condotte' && !systemOpen(ps, 'arms') ? 'chapter' : tabWanted;
    if (tab === 'selected') {
      if (selection?.kind === 'city') {
        return (
          <CityPanel s={ps} act={act} why={why} cityId={selection.id} onSelectUnit={selectUnit}
            onSendHere={canOrder ? order : null} onHold={setHold} />
        );
      }
      if (selection?.kind === 'unit') {
        return (
          <UnitPanel s={ps} act={act} why={why} unitId={selection.id} targeting={targeting}
            onTarget={() => setTargeting(t => !t)} onSelectCity={c => selectCity(c)} onEditor={setEditor} />
        );
      }
      return <p className="hn-soft">{touch ? 'Tap' : 'Click'} a city or a unit on the map.</p>;
    }
    if (tab === 'house') return <HousePanel s={ps} act={act} why={why} onSelectUnit={selectUnit} onSelectCity={c => selectCity(c)} />;
    if (tab === 'condotte') return <ContractsPanel s={ps} onSelectUnit={selectUnit} onSelectCity={c => selectCity(c)} />;
    if (tab === 'chapter') return onlineGoal ?? <ChapterPanel s={ps} />;
    if (tab === 'rivals') return <RivalsPanel s={ps} />;
    if (tab === 'ledger') return <LedgerPanel s={ps} onSelectUnit={selectUnit} onSelectCity={c => selectCity(c)} />;
    return <NewsPanel s={ps} onSelectCity={c => selectCity(c)} />;
  }, [panelS, tabWanted, selection, targeting, canOrder, order, act, why, selectUnit, selectCity, touch, onlineGoal]);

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
  const mode = modeOf(s);
  const chapter = chapterText(s, s.chapter.index);
  const pending = s.chapter.pendingCard;
  // Story hides a tab with nothing open on it (the Condotte until companies open); free play's
  // chapter tab is its goal.
  const tabs = TABS.filter(t => !(t.id === 'condotte' && !systemOpen(s, 'arms')))
    .map(t => (t.id === 'chapter' && mode === 'free' ? { ...t, label: 'Goal', icon: 'worth' as IconName } : t));
  const shownTab: Tab = tabs.some(t => t.id === tab) ? tab : 'chapter';

  /**
   * A figure in the header: a parchment plaque with its icon in a medallion and its name beneath.
   * `full` is the figure in words for the tooltip and screen readers, where the plaque shows it short.
   */
  const headStat = (label: string, value: string, icon: IconName, tone?: 'warn' | 'bad', extra?: string, full = value) => (
    <span className={`hn-res${tone ? ` is-${tone}` : ''}${extra ? ` ${extra}` : ''}`} title={`${label}: ${full}`}>
      <span className="hn-res-medal"><Icon name={icon} size={20} /></span>
      <span className="hn-res-text">
        {full === value
          ? <span className="hn-res-val">{value}</span>
          : <><span className="hn-res-val" aria-hidden>{value}</span><span className="kit-sr-only">{full}</span></>}
        <span className="hn-res-label">{label}</span>
      </span>
    </span>
  );
  const worth = netWorth(s, 'player');
  const saveProblem = error && s ? error : null;

  return (
    <div className="hn-screen" ref={screenRef} data-fullscreen={fs.on ? '1' : undefined} style={{ background: UI.ground, color: UI.text, fontFamily: FONT.body }}>
      <PortalNav variant="header" sound />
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
              <span className="hn-res-label">{online ? online.clockLabel : running ? `${SPEEDS[speed].label} pace` : tourHold && !modalOpen ? 'Held for the lesson' : 'Time stands still'}</span>
            </span>
          </span>
        </div>
        <div className="hn-head-group hn-speed" role="group" aria-label="Speed">
          {SPEEDS.map((sp, i) => (
            <button key={sp.label} id={`hn-speed-${i}`} type="button" className="kit-btn kit-btn--small nr-btn hn-woodbtn"
              aria-pressed={s.status === 'active' && shownSpeed === i} onClick={() => chooseSpeed(i)} disabled={s.status !== 'active'}
              title={`${sp.label} (key ${i + 1}${i === 0 ? '; P or Space pauses and resumes' : ''})`} aria-keyshortcuts={i === 0 ? `${i + 1} P Space` : String(i + 1)}>
              <Icon name={sp.icon} size={14} /><span className="hn-speed-label">{sp.label}</span>
              <kbd className="hn-speed-key" aria-hidden>{i + 1}</kbd>
            </button>
          ))}
        </div>
        <div className="hn-head-tools">
          <button type="button" className="kit-btn kit-btn--small nr-btn hn-woodbtn hn-menu-btn" onClick={openPause}
            title={touch ? 'Pause and open the menu' : 'Pause and open the menu (M; ? lists every key)'} aria-label="Menu: pause, save a copy, rename" aria-keyshortcuts="M">
            <Icon name="menu" size={18} /><span className="hn-menu-label">Menu</span>
          </button>
          {/* Full screen, where the browser offers it (not on an iPhone's Safari: no dead control there). */}
          {fs.enabled && (
            <Button size="small" className="nr-btn hn-woodbtn hn-full-btn" id="hn-fullscreen" onClick={toggleFullscreen}
              aria-pressed={fs.on} aria-label={fs.on ? 'Leave full screen' : 'Full screen'} aria-keyshortcuts="F"
              title={touch ? (fs.on ? 'Leave full screen' : 'Full screen') : `${fs.on ? 'Leave full screen' : 'Full screen'} (F)`}>
              <Icon name={fs.on ? 'fullscreenexit' : 'fullscreen'} size={18} />
            </Button>
          )}
        </div>
        <div className="hn-head-group hn-head-group--figures">
          {headStat('Cash', dShort(h.cash), 'ducats', h.cash < 0 ? 'bad' : undefined, undefined, d(h.cash))}
          {headStat('Owed', dShort(h.debt), 'debt', h.debt > limit ? 'bad' : h.debt > 0 ? 'warn' : undefined, undefined, d(h.debt))}
          {headStat('Worth', dShort(worth), 'worth', undefined, undefined, d(worth))}
          {headStat('Standing', String(Math.round(h.standing)), 'standing')}
          {online
            ? headStat('Place', online.place.value, 'chapter', online.place.tone, 'hn-res--chapter', online.place.full)
            : goal
            ? goal.goal.kind === 'target'
              ? headStat('Goal', goal.met ? 'Met' : `${Math.min(99, Math.floor((goal.worth / goal.target) * 100))}%`, 'chapter', undefined, 'hn-res--chapter',
                `${goal.met ? 'met' : `${d(goal.worth)} of ${d(goal.target)}`}; ${PLACE_SHORT[goal.place - 1]} of the five houses`)
              : headStat('Place', goal.met ? 'Won' : PLACE_SHORT[goal.place - 1], 'chapter', goal.place === 1 ? undefined : 'warn', 'hn-res--chapter',
                `${PLACE_SHORT[goal.place - 1]} of the five houses; the goal is to be the richest on 1 January 1484`)
            : headStat('Chapter', `Ch. ${chapter.index + 1}`, 'chapter', undefined, 'hn-res--chapter', `${chapter.index + 1} of ${CHAPTERS.length}, ${chapter.title}`)}
        </div>
      </header>
      <div className="hn-main" ref={mainRef}>
        <div className="hn-map-col">
        {online?.bar}
        <AlertsBar list={shownAlerts} onAct={onAlert} onDismiss={dismissAlert} hidden={hiddenNotes} onRestore={restoreNotes} />
        {saveProblem && (
          <div className="hn-savebar" role="alert">
            <Icon name="seal" size={18} />
            <span className="hn-savebar-text">{saveProblem}</span>
            {saveProblem === SAVE_MESSAGES.conflict && (
              <button type="button" className="kit-btn kit-btn--small nr-btn" onClick={() => window.location.reload()}>Reload</button>
            )}
            {saveProblem === SESSION_EXPIRED && (
              <button type="button" className="kit-btn kit-btn--small nr-btn" onClick={() => { clearToken(); navigate('/'); }}>Sign in again</button>
            )}
          </div>
        )}
        <div className="hn-map-wrap">
          <MapView s={s} selection={selection} frac={online ? online.frac : running ? frac : 0} focus={focus} targeting={targeting}
            onSelect={sel => {
              setSelection(sel);
              bump('select');
              if (sel) setTab('selected');
              // On a touch screen, tapping one of your units makes the next tap on a town its order
              // (the bar says so, with Cancel). Not during the guided session, which teaches Send to.
              const u = sel?.kind === 'unit' ? latest.current?.units.find(x => x.id === sel.id) : undefined;
              setTargeting(!!u && u.owner === 'player' && touch && !tourOn);
            }}
            onOrder={order}
            onCancelTarget={() => setTargeting(false)}
            onNote={(text, at) => showToast(text, at)}
            control={mapControl} />
          {/* Armies (Story and Free play): the player's newest battle, until put away. */}
          {armiesOn(s) && <BattlePopup s={s} hidden={modalOpen || !!tourPlan} onShow={selectUnit} />}
          {targeting && (
            <div className="hn-hint" data-targeting-bar="">
              <span>{touch ? 'Tap' : 'Click'} a city to send <strong>{selectedUnit?.name ?? 'the unit'}</strong> there.{touch ? '' : ' Escape cancels.'}</span>
              {touch && <button type="button" className="kit-btn kit-btn--small nr-btn hn-hint-cancel" onClick={() => setTargeting(false)}>Cancel</button>}
            </div>
          )}
          {/* On a phone the hint is about the map: shown only while the unit's own page is the one up. */}
          {!targeting && canOrder && !(sheetLayout && (tab !== 'selected' || snap === 'full')) && (
            <div className="hn-hint is-quiet">
              {touch
                ? `Long-press a city to send ${selectedUnit!.name} there.`
                : `Right-click a city to send ${selectedUnit!.name} there; hover one for the days.`}
            </div>
          )}
        </div>
        </div>
        <aside className="hn-side hn-wood hn-studs" aria-label="Details" data-snap={snap} ref={sheetRef}>
          <SheetHandle snap={snap} setSnap={setSnap} title={sheetTitle} sheetRef={sheetRef} />
          <nav className="hn-tabs" aria-label="Panels">
            {tabs.map(t => (
              <button key={t.id} id={`hn-tab-${t.id}`} type="button" className="kit-btn kit-btn--small hn-tab"
                aria-pressed={shownTab === t.id} aria-keyshortcuts={TAB_KEY_OF[t.id]}
                title={touch ? undefined : `${t.label} (${TAB_KEY_OF[t.id]})`}
                onClick={() => openTab(t.id)}>
                <Icon name={t.icon} size={20} />
                <span className="hn-tab-label">{t.label}</span>
              </button>
            ))}
          </nav>
          <div className="hn-panel hn-parchment" id="hn-sheet-panel" ref={panelRef}>{panel}</div>
        </aside>
        {toast && (
          <div className={`hn-toast${toast.at ? ' is-near' : ''}`} role="status" key={toast.n} data-toast=""
            style={toast.at ? nearStyle(toast.at) : undefined}>
            <Icon name="seal" size={20} /><span>{toast.text}</span>
          </div>
        )}
      </div>
      <LiveRegion message={live.text} nonce={live.n} politeness="assertive" />
      <LiveRegion message={news.text} nonce={news.n} />

      {online && !introSeen && s.status === 'active' && (
        <Modal title="An online game" kicker="The House of Niccolò · Online" onClose={() => {
          try { localStorage.setItem(introKey(s.id), '1'); } catch { /* private mode */ }
          setIntroSeen(true);
        }} button="Open the books">
          <p>
            You play {online.houseName}. The other houses at the table are played by people; the rest by the computer.
            Every part of the business is open from today, as in free play.
          </p>
          <p>
            The clock is shared, and it runs whether or not a card is open. It goes at the slowest pace anyone at the table asks for:
            your speed buttons ask for one. Pause stops it for everyone, for up to a minute, three times a game each.
            An order lands on the next day, the same day in everyone's game.
          </p>
          <p className="hn-soft">
            The game runs to {END_YEAR}. The house worth the most then, of those played by people, wins. A house the Medici break up is out;
            the others play on. When the table stops for the day, close the page: the game is kept every month and starts again from there. While the others are playing, five minutes away closes you out of the game and hands your house on, so nobody is left waiting.
          </p>
        </Modal>
      )}
      {!online && !introSeen && s.status === 'active' && pending === null && (
        <Modal title={mode === 'free' ? 'Free play' : 'Bruges, 1460'} kicker={`The House of Niccolò · ${MODE_INFO[mode].name}`} onClose={() => {
          try { localStorage.setItem(introKey(s.id), '1'); } catch { /* private mode */ }
          setIntroSeen(true);
          setSpeed(2);
        }} button="Open the books" offer={{
          label: 'Show me the trade',
          onClick: () => {
            try { localStorage.setItem(introKey(s.id), '1'); } catch { /* private mode */ }
            setIntroSeen(true);
            startTour();
          },
        }}>
          <p>{mode === 'free' ? freeIntro(s.options.goal) : chapterText(s, 0).intro}</p>
          <p>
            {mode === 'story'
              ? 'You hold the Charetty agency and dyeworks in Bruges and a mule train. Story mode starts small: trade is open now, and each chapter opens one more part of the business, with a card to explain it. '
              : `You hold the Charetty agency and dyeworks in Bruges, a mule train, and Astorre's company, idle in the town: Burgundy offers it
              winter quarters, an offer that lapses on 2 March unless you take it. ${mode === 'free' ? 'Every region and every part of the business is open from today. ' : ''}`}
            The world moves in real time: a day a second at Normal.{' '}
            {touch ? 'The clock buttons at the top pause it and set the speed.' : 'Space or P pauses; keys 1 to 5 set the speed. Press ? for every key.'}
          </p>
          <p>
            {touch
              ? 'Tap a city to see its market and build. Tap one of your units, then tap a city to send it there (or long-press the city, or press Send to). '
              : 'Click a city to see its market and build. Click one of your units, then right-click a city to send it there (hover first to see the days; Send to does the same). '}
            Give a ship or train a trade route and it will run it alone. {mode === 'free'
              ? 'The Goal tab shows how the house stands against your goal and the other four houses.'
              : 'The Chapter tab shows what this chapter asks of you.'}
          </p>
          <p className="hn-soft">
            Rivals: {HOUSES.map(x => x.name).join(', ')}. The game runs to {END_YEAR}, about two and a half hours at Normal speed.
          </p>
          <p className="hn-soft">
            New to the trade? Show me the trade is a guided first session on this house: buy cloth, carry it to a better market,
            sell it, and set a route. It can be skipped at any step, and the Menu offers it again.
          </p>
        </Modal>
      )}

      {pending !== null && s.status === 'active' && (() => {
        const done = chapterText(s, pending);
        const next = pending + 1 < CHAPTERS.length ? chapterText(s, pending + 1) : null;
        const opened = mode === 'story' && next ? systemsOpenedAt(next.index) : [];
        return (
          <Modal title={`${done.title}: done`} kicker={`Chapter ${pending + 1} of ${CHAPTERS.length}`} onClose={() => act({ type: 'READ_CHAPTER' })}
            button={next ? `Begin ${next.title}` : 'Play on'}>
            <p>{done.outro}</p>
            {done.reward.cash > 0 && <p style={{ color: UI.good, fontWeight: 700 }}>The house receives {d(done.reward.cash)} and {done.reward.standing} standing.</p>}
            {next && (
              <>
                <h3>Chapter {pending + 2}: {next.title}</h3>
                <p>{next.intro}</p>
                {next.opens.length > 0 && (
                  <p className="hn-soft">Now open to your house: {next.opens.map(r => REGION_NAMES[r] ?? r).join(', ')}.</p>
                )}
                {opened.length > 0 && (
                  <div className="hn-card hn-next-system">
                    {opened.map(x => (
                      <p key={x} style={{ margin: '0.2rem 0' }}><strong>New to your house: {SYSTEM[x].name}.</strong> {SYSTEM[x].blurb}</p>
                    ))}
                    <p className="hn-soft" style={{ margin: '0.3rem 0 0' }}>A card explains {opened.length > 1 ? 'each' : 'it'} when you begin.</p>
                  </div>
                )}
              </>
            )}
          </Modal>
        );
      })()}

      {teachId && s.status === 'active' && (
        <TeachCard id={teachId} hidden={!teachUp} onClose={() => markTaught(teachId)} onShow={() => showMe(teachId)} />
      )}
      {goalCardDue && goal && <GoalCard g={goal} hidden={!goalUp} onClose={closeGoal} />}

      {since && introSeen && pending === null && s.status === 'active' && (
        <SinceCard sum={since} onClose={() => setSince(null)} />
      )}

      {online && pauseOpen && (
        <Modal title="The house at the table" kicker="Menu · Online" onClose={resume} button="Back to the game">
          {online.menu(resume)}
          <p className="hn-soft">
            <button type="button" className="kit-btn kit-btn--small nr-btn" onClick={() => openKeys(true)}>Keyboard shortcuts</button>
          </p>
        </Modal>
      )}
      {!online && pauseOpen && sessionSummary && (
        <PauseScreen s={s} sum={sessionSummary} onResume={resume}
          onCopy={async name => {
            flush();
            return Promise.resolve(copyGame(name));
          }}
          onRename={name => renameGame(name)}
          onFinal={report ? () => { setPauseOpen(false); setFinalOpen(true); } : null}
          onLeave={() => { flush(); navigate('/'); }}
          controls={{ keys: () => openKeys(true), fullscreen: fs.enabled ? { on: fs.on, toggle: toggleFullscreen } : null, touch }}
          tour={{
            start: () => { setPauseOpen(false); startTour(); },
            why: tourWhy,
            done: tourRecord(s.id) === 'done',
            running: tourOn,
          }} />
      )}

      {keysOpen && <ShortcutsSheet onClose={closeKeys} fullscreen={fs.enabled} />}

      {tourOn && tourView && (
        <GuidedTour key={`${s.id}`} view={tourView} plan={tourPlan!} onEnd={endTour} onStep={onTourStep} hidden={modalOpen} />
      )}

      {online?.over}
      {!online && report && finalOpen && !pauseOpen && (
        <FinalChronicle s={s} r={report} touch={touch} onClose={() => setFinalOpen(false)} onLeave={() => { flush(); navigate('/'); }} />
      )}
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
