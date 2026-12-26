import { remapKey } from '../lib/keymap';
import KeyBindingsPanel from '../components/KeyBindingsPanel';
import { canReplay, replayStart, replayStep, type ReplayLog } from '../sim/replay';
import { createInitialState } from '../sim/state';
import { survivalScore, survivalTime } from '../sim/survival';
import { boardProblem, canRide } from '../sim/transport';
// round7:structures.
import { canGarrison, garrisonProblem } from '../sim/structures';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { isCampaignSave } from '../campaign/save';
import { isPlanetSave, type PlanetSave } from '../planet/save';
import type { CampaignSave } from '../campaign/types';
import { HERO_KEYS, HeroBar, HeroesButton, heroName, ObjectivesPanel, PowerBar, SkirmishPowerBar, abilityBlock, type Targeting } from '../components/CampaignHud';
import GuidedTour, { hasSeenGuidedTour } from '../components/GuidedTour';
import FullscreenToggle from '../components/FullscreenToggle';
import MotionToggle from '../components/MotionToggle';
import SidesToggle from '../components/SidesToggle';
import ThemeToggle from '../components/ThemeToggle';
import { AIR_LIFT, TILE } from '../game/art';
import { useBarFit, useLayout } from '../game/layout';
import Minimap, { ALERT_MS, type Alert } from '../game/Minimap';
import { Renderer, type Camera, type Overlay } from '../game/renderer';
import { BUILD_KEYS, menuFor, pressBuild, tabsFor, type Tab } from '../game/Sidebar';
// round7:review begin. The after-action review: its button, on the end card, the paused card and the menu.
import { ReviewButton } from '../components/Review';
import GrandPanel from '../components/GrandPanel';
// round7:review end.
import BuildWindow, { BuildRail, RAIL_W } from '../game/BuildWindow';
// Round 8: the build window's groups, unlock watch, planning numbers and quick bar (fireline-round8-build-window.md).
import QuickBar from '../game/QuickBar';
import { buildingSpecFor, factionOf as armyOf, unitSpecFor } from '../sim/specs';
import { advise, groupOf, keyedList, nextStop, openKinds, standingKey, type Advice, type Group, type Kind } from '../game/buildPlan';
import { QUICK_KEYS, clearFresh, markFresh, noteIncome, noteScouting, pins, scouted, techNews, updateNews } from '../game/buildStores';
// fireline-heroes-design.md section 6: the right bar that never scrolls, and the Tech tree button's news.
import { RightBar } from '../game/RightBar';
import { NO_NEWS, addFlag, addUnlocks, clearNews, newestNews, newsQueued, researchNews, researchSeen, researchStarted, type NewsItem, type NewsTab, type ResearchSeen } from '../game/techNews';
import { airRoom, rebaseProblem } from '../sim/air';
import { researchProblem } from '../sim/research';
import { MUSIC_LABEL, MUSIC_LEVELS, sound } from '../game/sound';
import { statusOf, useSaves } from '../hooks/useSaves';
import SaveLoadPanel, { type BattleFiles } from '../components/SaveLoadPanel';
import CampaignFlow from './Campaign';
import PlanetFlow from './Planet';
import { campaignSaves } from './campaignSaves';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { easeOut, paced, usePace } from '../lib/motion';
import { clearToken, getStoredUser } from '../lib/portalAuth';
import { processAction } from '../sim/actions';
import { seatView } from '../sim/seatView';
import { asSeen, paintProblem } from '../sim/ace';
import type { LockstepLink } from '../online/lockstepClient';
import { placementProblem } from '../sim/commands';
import { citiesFullProblem } from '../sim/cities';
import { occupancy } from '../sim/grid';
import { abilityProblem, baseCentre, heroUnit, powerProblem } from '../sim/mission';
import { radarJammed } from '../sim/doctrine';
import { ambushRadius, jammingRadius } from '../sim/doctrineTalents';
import { assassinTarget } from '../sim/spies';
import { defuseFits, hijackable, hijackGuarded, markProblem, satchelsOf, snatchable } from '../sim/commandos';
import { engineerErrandFits, fieldworksProblem, ownJob } from '../sim/engineers';
import { taskFor } from '../sim/bridges';
import { unitSpecOf } from '../sim/specs';
import {
  BUILDINGS,
  HERO_ABILITY,
  HERO_KINDS,
  MAX_QUEUE,
  POWERS,
  TICKS_PER_SECOND,
  DEFUSE_TICKS,
  BRIDGE_REPAIR_TICKS,
  PAINT_RANGE,
  PAINT_TICKS,
  TRAP_MAX,
  UNITS,
  type BuildingKind,
  type HeroKind,
  type SupportPower,
  type UnitKind,
} from '../sim/rules';
import { isAlly, isEnemy, sidesOf, wonBy } from '../sim/sides';
import { categoryOf, costFor, difficultyLabel, isStructure, lineCount, powerOf, queueCap, readyStructure, unlocked } from '../sim/state';
import type { GameAction, GameState, Unit } from '../sim/types';
import { FONT, UI } from '../theme';
import { disbandQuestion, isSupport, selectionActions } from '../game/selectionActions';
import { ConfirmContext, ConfirmDialog, type Ask } from '../game/Confirm';
import { canDisband } from '../sim/commands';
// round6:B. Heroes in free play (fireline-round6-design.md): the hero bar and keys in a skirmish with heroes on.
import { heroesInPlay, reviveWait } from '../sim/heroes';
// round6:C. Generals (fireline-round6-design.md, workstream C).
import { GeneralButton, generalPress } from '../components/Generals';
import { DoctrineTalentPicker } from '../components/DoctrineTalents';
// heroes:F1. The field General's orders.
import { generalOrderProblem } from '../sim/generalOrders';
import { rankPickProblem } from '../sim/generalRank';
import { GENERAL_TALENT_NAMES, type GeneralTalent } from '../sim/rules';
import { fieldGenerals } from '../sim/generals';
import { GENERAL_ORDER_NAMES, type GeneralOrderKind } from '../sim/rules';

const TICK_MS = 1000 / TICKS_PER_SECOND;
const SAVE_EVERY_MS = 15000;
const ZOOM_MIN = 0.55;
const ZOOM_MAX = 1.7;
/** How far a finger may wander, in CSS pixels, and still count as a tap rather than a drag. */
const TAP_SLOP = 10;
/** How long the battlefield's "under attack" chip stays up after the last hit, in milliseconds. */
const ALERT_CHIP_MS = 8000;
/** Alerts closer than this (tiles) within this long (ms) of one already pinged share its ping. */
const ALERT_MERGE_TILES = 6;
const ALERT_MERGE_MS = 6000;
const SPEEDS = [
  { label: 'Slow', value: 0.6 },
  { label: 'Normal', value: 1 },
  { label: 'Fast', value: 1.6 },
];

/**
 * One screen per save: opening another battle from the Save and load panel changes the id, and the
 * key gives it a fresh screen and a fresh save queue. The old queue still sends the battle being
 * left (saved as it unmounts), so switching never drops that last save.
 */
export default function GameScreen() {
  const { id } = useParams();
  return <GameScreenFor key={id} />;
}

/**
 * Loads the battle, then hands it to <Battle>. Split so that every hook in Battle runs on every
 * render: the loading and error branches return before Battle mounts, never in the middle of it.
 */
function GameScreenFor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = getStoredUser();
  const saves = useSaves();
  // The campaign's calls (create, load, save of a CampaignSave) alongside the skirmish ones.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const camp = useMemo(() => campaignSaves(saves), [saves.cloud, saves.load, saves.save]);
  const [state, setState] = useState<GameState | CampaignSave | PlanetSave | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const { load } = camp;

  useEffect(() => {
    if (!user) {
      navigate('/', { replace: true });
      return;
    }
    if (!id) return;
    let live = true;
    setFailed(false);
    load(id).then(s => {
      if (!live) return;
      if (s) setState(s);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
    // `user` is read once; the lobby is where sign-in changes are handled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt, load]);

  if (!state) {
    return (
      <LoadingScreen
        motif="territories"
        caption="Deploying to the battlefield…"
        error={failed ? (saves.expired ? SIGN_IN_AGAIN : saves.error ?? 'The battle could not be loaded.') : null}
        actions={
          <div style={{ display: 'flex', gap: 8 }}>
            {saves.expired ? (
              <button
                type="button"
                className="fl-chrome-btn"
                style={chromeBtn}
                onClick={() => {
                  clearToken();
                  navigate('/');
                }}
              >
                Sign in again
              </button>
            ) : (
              <button type="button" className="fl-chrome-btn" style={chromeBtn} onClick={() => setAttempt(a => a + 1)}>
                Try again
              </button>
            )}
            <Link to="/" className="fl-chrome-btn" style={{ ...chromeBtn, textDecoration: 'none' }}>
              Back to the lobby
            </Link>
          </div>
        }
      />
    );
  }
  if (isCampaignSave(state)) {
    return <CampaignFlow initial={state} save={camp.save} saveError={saves.error} lastSaved={saves.lastSaved} cloud={saves.cloud} />;
  }
  // War for the Planet (fireline-planet-design.md, section 17): the whole war, battles included.
  if (isPlanetSave(state)) {
    return <PlanetFlow initial={state} save={camp.save} saveError={saves.error} lastSaved={saves.lastSaved} cloud={saves.cloud} />;
  }
  const files: BattleFiles = { list: saves.saves, loaded: saves.savesLoaded, refresh: saves.refresh, copy: saves.copy };
  return <Battle initial={state} save={saves.save} saveError={saves.error} lastSaved={saves.lastSaved} cloud={saves.cloud} files={files} />;
}

/**
 * An online battle (multiplayer-scope.md §4.5, src/pages/OnlineBattle.tsx): the battle comes from the
 * relay through `link`, shown from this seat's side (seatView: side 1 sees it mirrored, as side 0). The
 * clock is the relay's, so there is no pause, speed, saving or guided tour; an order goes to the relay
 * and is applied when it comes back stamped, in this browser and the other alike.
 */
export interface OnlineBattle {
  link: LockstepLink;
  /** The status line in place of the clock controls: who is waiting, catching up, a desync. */
  status: ReactNode;
}

/**
 * Battle replays (replay.ts): /replay/:id loads the save, starts its battle again from the log and
 * plays it in the battle screen with no orders taken and nothing saved.
 */
export function ReplayScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = getStoredUser();
  const saves = useSaves();
  const [state, setState] = useState<GameState | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { load } = saves;
  useEffect(() => {
    if (!user) {
      navigate('/', { replace: true });
      return;
    }
    if (!id) return;
    let live = true;
    load(id).then(s => {
      if (!live) return;
      if (!s || !('players' in s)) setFailed('The battle could not be loaded.');
      else if (!canReplay(s as GameState)) setFailed('This battle has no replay: it was started before replays, or its recording ran past the size limit.');
      else setState(s as GameState);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, load]);
  const start = useMemo(() => {
    if (!state?.replay) return null;
    const st = replayStart(state.replay);
    return createInitialState(st.id, st.name, st.opts);
  }, [state]);
  if (!state || !start) {
    return (
      <LoadingScreen
        motif="territories"
        caption="Loading the recording…"
        error={failed}
        actions={
          <Link to="/" className="fl-chrome-btn" style={{ ...chromeBtn, textDecoration: 'none' }}>
            Back to the lobby
          </Link>
        }
      />
    );
  }
  return <Battle initial={start} save={() => {}} saveError={null} lastSaved={null} cloud={saves.cloud} replay={{ log: state.replay!, endTick: state.tick, id: state.id }} />;
}

/** What a campaign battle adds to the screen: where "back" goes, and the debrief at the end. */
export interface CampaignBattle {
  leaveLabel: string;
  onLeave: () => void;
  /**
   * Drawn over the battlefield in place of the skirmish end card: once `s.mission.result` is set
   * (`endWhen: 'mission'`, the default), or once `s.winner` is set (`'winner'`, a planet battle).
   */
  renderEnd: (s: GameState) => ReactNode;
  endWhen?: 'mission' | 'winner';
}

// round6:D. Formations and squads: the period key and control groups kept per battle (fireline-round6-design.md).
import { cycleFormation, GROUPS_SYNC_CODE, rememberGroup, restoreGroups } from '../game/Formations';
import { DOCTRINE_INSTANT, FORMATION_NAMES } from '../sim/rules';

export function Battle({
  initial,
  save,
  saveError,
  lastSaved,
  cloud,
  campaign,
  files,
  replay,
  online,
}: {
  initial: GameState;
  /** Battle replays (replay.ts): watch this log, from `initial` (its start). No orders, no saves. */
  replay?: { log: ReplayLog; endTick: number; id: string };
  save: (s: GameState) => void;
  saveError: string | null;
  lastSaved: number | null;
  cloud: boolean;
  campaign?: CampaignBattle;
  /** A skirmish's saves, for the Save and load panel's copy and open; a campaign or war battle has none. */
  files?: BattleFiles;
  /** An online battle: the relay's link and this seat's status line. `initial` is already this seat's view. */
  online?: OnlineBattle;
}) {
  const onlineRef = useRef(online);
  onlineRef.current = online;
  /** When the online battle last moved a tick, for drawing between ticks. */
  const lastStep = useRef(0);
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const cur = useRef(initial);
  const prev = useRef(initial);
  const savedState = useRef<GameState>(initial);
  const acc = useRef(0);
  const renderer = useRef<Renderer | null>(null);
  if (!renderer.current) renderer.current = new Renderer(initial.tiles, undefined, initial.mapW, initial.mapH);
  // The ground's painter is a worker that lives as long as the battle screen: let it go on leaving.
  useEffect(() => () => renderer.current?.dispose(), []);
  // The music bed plays only while a battle screen is open.
  useEffect(() => () => sound.stopMusic(), []);
  // Open on the Command Yard; in a mission with no base, on the middle of our units.
  const hq = initial.buildings.find(b => b.owner === 0 && b.kind === 'hq');
  const ours = initial.units.filter(u => u.owner === 0);
  const opening = hq
    ? { x: hq.x, y: hq.y }
    : ours.length
      ? { x: ours.reduce((a, u) => a + u.x, 0) / ours.length - 1, y: ours.reduce((a, u) => a + u.y, 0) / ours.length - 1 }
      : null;
  const cam = useRef<Camera>({ x: opening ? opening.x * TILE - 300 : 0, y: opening ? opening.y * TILE - 260 : 0, zoom: 1, w: 800, h: 600 });
  const overlay = useRef<Overlay>({ selected: new Set(), hover: 0, placement: null, drag: null, pings: [] });
  const keys = useRef(new Set<string>());
  const mouse = useRef({ x: -1, y: -1, inside: false, downX: 0, downY: 0, down: false, pan: false, panX: 0, panY: 0, camX: 0, camY: 0, lastClick: 0 });
  const groups = useRef(new Map<string, number[]>());
  // Fingers on the battlefield, by pointer id, and the gesture they are making. One finger pans
  // (or draws a box in box mode), two pinch to zoom, and a finger lifted without moving is a tap.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({
    kind: 'none' as 'none' | 'tap' | 'pan' | 'box' | 'pinch',
    x0: 0,
    y0: 0,
    camX: 0,
    camY: 0,
    zoom: 1,
    dist: 0,
    midX: 0,
    midY: 0,
    lastTap: 0,
    lastTapId: 0,
    /** When a finger last touched the map. Browsers follow a tap with a made-up mouse move. */
    lastTouch: -Infinity,
  });
  const windowLayout = useLayout();
  // The top bar is measured: a window wide enough on paper still folds it when its contents do not fit.
  const { barRef, fit: barFit } = useBarFit(windowLayout.compact ? 2 : 0);
  const layout = { ...windowLayout, compact: barFit >= 2 };
  const opened = useRef(false);
  const [menu, setMenu] = useState(false);
  const [boxMode, setBoxMode] = useState(false);
  const boxRef = useRef(boxMode);
  boxRef.current = boxMode;
  /** A building-target ability ordered out of range: the hero walks there and uses it on arrival. */
  // Combat alerts: every recent ping (drawn by the minimap) and the latest hit, which Space jumps to.
  const alerts = useRef<Alert[]>([]);
  const lastAlert = useRef<Alert | null>(null);
  const [toast, setToast] = useState<{ text: string; n: number; tone?: 'good' } | null>(null);
  const toastTimer = useRef(0);

  const [, setHud] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [placing, setPlacingState] = useState<BuildingKind | null>(null);
  const [attackMode, setAttackMode] = useState(false);
  const [tab, setTab] = useState<Tab>('building');
  // Round 8: the structure group the hotkeys act on.
  const [group, setGroup] = useState<Group>('economy');
  // The build window (BuildWindow.tsx): open or not, and whether placing a structure closed it, so
  // it comes back on the same tab once the structure is placed or placement is cancelled.
  const [buildOpen, setBuildOpenState] = useState(false);
  const buildOpenRef = useRef(false);
  // fireline-heroes-design.md U2.3: the same window, docked on the left by Build and the rail, or on
  // the right against the bar by the Tech tree button. One window at a time.
  const [buildSide, setBuildSideState] = useState<'left' | 'right'>('left');
  const buildSideRef = useRef<'left' | 'right'>('left');
  const setBuildSide = useCallback((side: 'left' | 'right') => {
    buildSideRef.current = side;
    setBuildSideState(side);
  }, []);
  // What the Tech tree button opened on: the advisor's suggestion (or the newest news) and the news
  // it was showing, for the window's header. Cleared when the window moves left or closes.
  const [techOpening, setTechOpening] = useState<{ suggest: Advice | null; target: { kind: string; tab: Tab } | null; news: NewsItem[]; n: number } | null>(null);
  const reopenAfterPlacing = useRef(false);
  const [help, setHelp] = useState(false);
  // The Save and load panel (components/SaveLoadPanel.tsx), and a Save now waiting on the server.
  const [saveOpen, setSaveOpen] = useState(false);
  const saveOpenRef = useRef(false);
  saveOpenRef.current = saveOpen;
  const [saving, setSaving] = useState(false);
  // The open Sell or Disband question (game/Confirm.tsx), asked in the page so fullscreen survives it.
  const [ask, setAsk] = useState<Ask | null>(null);
  const closeAsk = useCallback(() => setAsk(null), []);
  // Grand War (fireline-grand-war-design.md): the war's panel (cities, diplomacy, trade).
  const [grandOpen, setGrandOpen] = useState(false);
  // Campaign: a hero ability or support power waiting for its click on the map.
  const [targeting, setTargetingState] = useState<Targeting>(null);
  const targetingRef = useRef<Targeting>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const zoneRefs = useRef<(HTMLDivElement | null)[]>([]);
  // Missiles in flight, by projectile id: a ring on each target, moved with the view every frame.
  const missileRefs = useRef(new Map<number, HTMLDivElement>());
  // Heroes fielded in this mission, kept after they fall so the bar can say so.
  const fielded = useRef(new Set<HeroKind>());
  if (!fielded.current.size) for (const u of initial.units) if (u.owner === 0 && u.hero) fielded.current.add(u.kind as HeroKind);
  // The guided run opens by itself on a fresh battle for anyone who has not finished or skipped it
  // in this browser; the Tour button reopens it at any time. Bumping `tourRun` remounts it, so a
  // reopened run always starts on the welcome card.
  // The tour teaches a skirmish base; a campaign battle never opens it.
  const [tourOpen, setTourOpen] = useState(() => !online && !replay && !initial.mission && !initial.planet && !hasSeenGuidedTour(!!initial.setup?.grand) && initial.tick < 600 && initial.winner === null);
  const [tourRun, setTourRun] = useState(0);
  // On a phone the bar row is one line with a Heroes button; the hero cards open in a drawer over the map.
  const [heroDrawer, setHeroDrawer] = useState(false);
  const heroesButtonRef = useRef<HTMLButtonElement>(null);
  const heroDrawerRef = useRef<HTMLDivElement>(null);
  // The drawer takes focus when it opens, so a keyboard or screen reader lands in it.
  useEffect(() => {
    if (heroDrawer) heroDrawerRef.current?.focus({ preventScroll: true });
  }, [heroDrawer]);
  const [soundPrefs, setSoundPrefs] = useState(sound.prefs);
  const changeSound = useCallback((p: Partial<typeof soundPrefs>) => {
    sound.unlock();
    sound.setPrefs(p);
    setSoundPrefs(sound.prefs);
  }, []);
  const pausedRef = useRef(paused);
  const speedRef = useRef(speed);
  const placingRef = useRef(placing);
  const attackRef = useRef(attackMode);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const groupRef = useRef(group);
  groupRef.current = group;
  pausedRef.current = paused || help || menu || saveOpen;
  speedRef.current = speed;
  placingRef.current = placing;
  attackRef.current = attackMode;
  targetingRef.current = targeting;

  const refresh = useCallback(() => setHud(n => (n + 1) % 1000000), []);

  const setPlacing = useCallback((k: BuildingKind | null) => {
    setPlacingState(k);
    placingRef.current = k;
    if (!k) overlay.current.placement = null;
  }, []);

  /** Open or close the build window. Closing hands focus back to the Build button unless told not to. */
  const setBuildOpen = useCallback((open: boolean, refocus = true) => {
    if (buildOpenRef.current === open) return;
    buildOpenRef.current = open;
    setBuildOpenState(open);
    const back = buildSideRef.current === 'right' ? 'fl-tech-open' : 'fl-build-open';
    if (!open && refocus) window.setTimeout(() => document.getElementById(back)?.focus({ preventScroll: true }), 0);
  }, []);

  /** The Build button and the backquote key. Opening while placing puts the structure back to Ready. */
  const toggleBuild = useCallback(() => {
    reopenAfterPlacing.current = false;
    // The tech tree's window on the right moves left, staying open (U2.5: "Build moves it left").
    if (buildOpenRef.current && buildSideRef.current === 'right') {
      setBuildSide('left');
      setTechOpening(null);
      return;
    }
    if (!buildOpenRef.current && placingRef.current) setPlacing(null);
    setBuildSide('left');
    setTechOpening(null);
    setBuildOpen(!buildOpenRef.current);
  }, [setBuildOpen, setPlacing, setBuildSide]);

  /**
   * A button on the build rail: the window slides out on that list, or goes away if that list is
   * already showing. Focus stays on the rail. Opening while placing puts the structure back to Ready.
   */
  const pickRail = useCallback(
    (t: Tab) => {
      reopenAfterPlacing.current = false;
      if (buildOpenRef.current && tabRef.current === t && buildSideRef.current === 'left') {
        setBuildOpen(false, false);
        return;
      }
      if (placingRef.current) setPlacing(null);
      setBuildSide('left');
      setTechOpening(null);
      setTab(t);
      setBuildOpen(true);
    },
    [setBuildOpen, setPlacing, setBuildSide],
  );

  /**
   * The Tech tree button and V (U2.3): the window docked on the right, in tree view, on the tab of the
   * advisor's suggestion (whether or not the advisor's rings are on), or of the newest news. Opening
   * it clears the news; the window's header keeps what it said. Pressed again, it closes.
   */
  const openTech = useCallback(() => {
    reopenAfterPlacing.current = false;
    if (buildOpenRef.current && buildSideRef.current === 'right') {
      setBuildOpen(false);
      setTechOpening(null);
      return;
    }
    if (placingRef.current) setPlacing(null);
    const st = cur.current;
    const news = techNews.get();
    const suggest = advise(st, scouted(st));
    const newest = newestNews(news);
    const target = suggest ? { kind: suggest.kind as string, tab: suggest.tab as Tab } : newest ? { kind: newest.kind ?? '', tab: newest.tab as Tab } : null;
    if (target && (tabsFor(st).includes(target.tab) || target.tab === 'research')) {
      setTab(target.tab);
      if (target.tab === 'building' && target.kind) setGroup(groupOf(target.kind));
    }
    setTechOpening(o => ({ suggest, target, news: [...news.items], n: (o?.n ?? 0) + 1 }));
    updateNews(clearNews);
    setBuildSide('right');
    setBuildOpen(true);
  }, [setBuildOpen, setPlacing, setBuildSide]);

  // Placing a structure closes the window, so the placement cursor is never under it; it comes back
  // on the same tab when the structure is placed or placement is cancelled.
  useEffect(() => {
    if (placing) {
      if (buildOpenRef.current) {
        reopenAfterPlacing.current = true;
        setBuildOpen(false, false);
      }
    } else if (reopenAfterPlacing.current) {
      reopenAfterPlacing.current = false;
      setBuildOpen(true);
    }
  }, [placing, setBuildOpen]);

  const setTargeting = useCallback((t: Targeting) => {
    setTargetingState(t);
    targetingRef.current = t;
    if (!t && ringRef.current) ringRef.current.style.display = 'none';
  }, []);

  const showToast = useCallback((text: string, ms = 1800, tone?: 'good') => {
    window.clearTimeout(toastTimer.current);
    setToast(t => ({ text, n: (t?.n ?? 0) + 1, tone }));
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // Round 8: unlock moments. When what stands (or what is researched) changes, anything newly
  // buildable is marked new (its tab's dot, its card's glow) and a message names it. Nothing fires
  // for what a battle loads with.
  const unlockSeen = useRef<{ id: string; key: string; kinds: Set<string>; open: Set<Kind> } | null>(null);
  useEffect(() => {
    const st = cur.current;
    const key = standingKey(st);
    const prev = unlockSeen.current;
    if (prev && prev.id === st.id && prev.key === key) return;
    const kinds = new Set(st.buildings.filter(b => b.owner === 0 && b.hp > 0).map(b => b.kind as string));
    const open = openKinds(st);
    if (prev && prev.id === st.id) {
      const added = [...open].filter(k => !prev.open.has(k));
      if (added.length) {
        markFresh(added.map(k => ({ kind: k, tab: categoryOf(k) })));
        const f = armyOf(st, 0);
        const nameOf = (k: string) => (k in BUILDINGS ? buildingSpecFor(f, k as BuildingKind).name : unitSpecFor(f, k as UnitKind).name);
        // The Tech tree button lights with the same news (U2.2).
        updateNews(n => addUnlocks(n, added.map(k => ({ kind: k, tab: categoryOf(k) as NewsTab, name: nameOf(k) }))));
        const built = [...kinds].filter(k => !prev.kinds.has(k)).map(nameOf);
        const names = added.map(nameOf);
        const list = names.length > 4 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
        showToast(`${built.length ? `${built.join(' and ')} ready` : 'Research done'}: ${list} unlocked`, 4200, 'good');
      }
    } else {
      clearFresh();
      techNews.set(NO_NEWS);
    }
    unlockSeen.current = { id: st.id, key, kinds, open };
  });
  // U2.2: research on offer, diffed the same way. "Research ready" when a Lab first stands or an
  // upgrade opens; "Lab idle" when research ends with more on offer. Nothing for what a battle loads with.
  const researchSeenRef = useRef<{ id: string; key: string; seen: ResearchSeen } | null>(null);
  useEffect(() => {
    const st = cur.current;
    const p0 = st.players[0];
    const key = `${standingKey(st)}|${p0.research?.id ?? ''}|${(p0.paths ?? []).join(',')}|${JSON.stringify(p0.doctrines ?? {})}`;
    const prev = researchSeenRef.current;
    if (prev && prev.id === st.id && prev.key === key) return;
    const seen = researchSeen(st);
    if (prev && prev.id === st.id) {
      const flag = researchNews(prev.seen, seen);
      if (flag) updateNews(n => addFlag(n, flag));
    }
    researchSeenRef.current = { id: st.id, key, seen };
  });

  // Battle replays: where in the log the watched battle is.
  const replayAt = useRef(0);
  const dispatch = useCallback(
    (a: GameAction): boolean => {
      // A replay takes no orders: the recording gives them.
      if (replay) return false;
      const next = processAction(cur.current, a);
      if (next === cur.current) {
        if (a.type === 'queue' || a.type === 'place') sound.play('denied');
        if (a.type === 'queue') {
          // Say why, in the order the rules check it.
          const s = cur.current;
          const q = s.players[0].queues[a.category];
          if (s.allowed && !s.allowed.includes(a.kind)) showToast('Not available in this mission');
          else if (!unlocked(s, 0, a.kind)) {
            const needs = (a.kind in BUILDINGS ? BUILDINGS[a.kind as BuildingKind] : UNITS[a.kind as UnitKind]).requires;
            showToast(`Needs a ${needs.filter(r => !s.buildings.some(b => b.owner === 0 && b.kind === r)).map(r => BUILDINGS[r].name).join(' and a ')}`);
          } else if (a.category === 'building' && q.length) showToast('One structure at a time');
          else if (q.length >= queueCap(s, 0, a.category)) showToast(lineCount(s, 0, a.category) > 1 ? 'Queue full' : 'Queue full: another of this building adds a production line');
          else if (a.category === 'air' && airRoom(s, 0) <= 0) showToast('Every Helipad is full: build another');
          else if (a.category === 'building' && citiesFullProblem(s, 0, a.kind as BuildingKind)) showToast(citiesFullProblem(s, 0, a.kind as BuildingKind)!, 3200);
          else if (s.players[0].credits < costFor(s, 0, a.kind)) showToast('Insufficient funds');
        }
        if (a.type === 'research') {
          sound.play('denied');
          const why = researchProblem(cur.current, 0, a.upgrade);
          if (why === 'Not enough credits') showToast('Insufficient funds');
          else if (why) showToast(why);
        }
        return false;
      }
      // Online: the order goes to the relay and comes back stamped; nothing is applied here before then.
      const link = onlineRef.current?.link;
      if (link) {
        if (!link.order(a)) {
          showToast('Not connected: the order was not sent');
          return false;
        }
      } else cur.current = next;
      // Queuing an item clears its news; starting research clears the research notes (U2.2).
      if (a.type === 'queue') updateNews(n => newsQueued(n, a.kind));
      else if (a.type === 'research') updateNews(n => researchStarted(newsQueued(n, a.upgrade)));
      if (a.type === 'queue' || a.type === 'cancel' || a.type === 'research' || a.type === 'cancelResearch') sound.play('queue');
      else if (a.type === 'place') sound.play('place');
      else if (a.type === 'move' || a.type === 'attack' || a.type === 'harvest' || a.type === 'rally' || a.type === 'stop' || a.type === 'ability' || a.type === 'power' || a.type === 'auto' || a.type === 'paint')
        sound.play('order');
      refresh();
      return true;
    },
    [refresh, showToast],
  );

  const doSave = useCallback(() => {
    if (replay) return;
    if (savedState.current === cur.current) return;
    savedState.current = cur.current;
    save(cur.current);
  }, [save]);

  // Save now: sent even when nothing has changed since the last save, so the answer is about this
  // moment. The saving flag clears when the save reports back (lastSaved or saveError changes).
  const savingSince = useRef(0);
  const saveNow = useCallback(() => {
    if (replay) return;
    savedState.current = cur.current;
    savingSince.current = Date.now();
    setSaving(true);
    save(cur.current);
  }, [save]);
  const saveOutcome = useRef({ lastSaved, saveError });
  useEffect(() => {
    const was = saveOutcome.current;
    saveOutcome.current = { lastSaved, saveError };
    if (!saving || (was.lastSaved === lastSaved && was.saveError === saveError)) return;
    setSaving(false);
    if (!saveOpenRef.current) showToast(saveError ? 'Not saved: see the message above' : `Saved ${cloud ? 'to your account' : 'in this browser'}`, 2200, saveError ? undefined : 'good');
  }, [lastSaved, saveError, saving, cloud, showToast]);
  // A save that never reports back (a lost request) must not leave the button spinning.
  useEffect(() => {
    if (!saving) return;
    const t = window.setTimeout(() => setSaving(false), 15000);
    return () => window.clearTimeout(t);
  }, [saving]);

  // ---- Coordinates and picking -------------------------------------------------------------
  const toWorld = (sx: number, sy: number) => ({ x: (cam.current.x + sx / cam.current.zoom) / TILE, y: (cam.current.y + sy / cam.current.zoom) / TILE });

  const pick = useCallback((wx: number, wy: number): number => {
    const s = cur.current;
    const vis = renderer.current!.visible(s);
    let best = 0;
    let bestD = Infinity;
    for (const u of s.units) {
      if (u.owner !== 0 && !vis[Math.floor(u.y) * s.mapW + Math.floor(u.x)]) continue;
      const r = UNITS[u.kind].category === 'infantry' ? 0.35 : 0.55;
      // Aircraft are drawn lifted above their shadow: pick them where they are drawn.
      const d = Math.hypot(u.x - wx, u.y - (UNITS[u.kind].category === 'air' ? AIR_LIFT : 0) - wy);
      if (d < r && d < bestD) {
        bestD = d;
        best = u.id;
      }
    }
    if (best) return best;
    for (const b of s.buildings) {
      const spec = BUILDINGS[b.kind];
      if (wx >= b.x && wx < b.x + spec.w && wy >= b.y && wy < b.y + spec.h) {
        if (b.owner !== 0 && s.explored.charCodeAt(b.y * s.mapW + b.x) !== 49) continue;
        return b.id;
      }
    }
    return 0;
  }, []);

  const ownSelectedUnits = () => cur.current.units.filter(u => u.owner === 0 && overlay.current.selected.has(u.id));

  const centreOn = useCallback((tx: number, ty: number) => {
    const c = cam.current;
    c.x = tx * TILE - c.w / c.zoom / 2;
    c.y = ty * TILE - c.h / c.zoom / 2;
    clampCam(c, cur.current);
  }, []);

  const jumpToAlert = useCallback(() => {
    const a = lastAlert.current;
    if (a) centreOn(a.x, a.y);
  }, [centreOn]);

  /** Placement from the build menu or its hotkeys: entering it leaves attack-move. */
  const choosePlacing = useCallback(
    (k: BuildingKind | null) => {
      setPlacing(k);
      if (k) {
        setAttackMode(false);
        setTargeting(null);
      }
    },
    [setPlacing, setTargeting],
  );

  // ---- Campaign: heroes, abilities and support powers ------------------------------------------
  const heroOrder = (): HeroKind[] => {
    for (const u of cur.current.units) if (u.owner === 0 && u.hero) fielded.current.add(u.kind as HeroKind);
    return HERO_KINDS.filter(k => fielded.current.has(k));
  };

  /** Select a hero; selecting the same one again centres the view on it. */
  const selectHero = useCallback(
    (kind: HeroKind) => {
      const u = heroUnit(cur.current, 0, kind);
      if (!u) return;
      const ov = overlay.current;
      if (ov.selected.size === 1 && ov.selected.has(u.id)) centreOn(u.x, u.y);
      else {
        ov.selected = new Set([u.id]);
        sound.play('select');
      }
      refresh();
    },
    [centreOn, refresh],
  );

  /** Use a hero's ability: at once when it needs no target, otherwise wait for a click on a structure. */
  const triggerAbility = useCallback(
    (kind: HeroKind) => {
      const s = cur.current;
      const u = heroUnit(s, 0, kind);
      if (!u) return;
      const block = abilityBlock(s, u);
      if (block) {
        sound.play('denied');
        showToast(block);
        return;
      }
      if (HERO_ABILITY[kind].target === 'none') {
        if (!dispatch({ type: 'ability', id: u.id })) showToast(abilityProblem(s, 0, u.id) ?? 'Not now');
        return;
      }
      setPlacing(null);
      setAttackMode(false);
      const t = targetingRef.current;
      setTargeting(t?.kind === 'ability' && t.heroId === u.id ? null : { kind: 'ability', heroId: u.id, hero: kind });
    },
    [dispatch, setPlacing, setTargeting, showToast],
  );

  const choosePower = useCallback(
    (p: SupportPower) => {
      setPlacing(null);
      setAttackMode(false);
      const t = targetingRef.current;
      // Doctrine Generals (doctrine.ts): Last Stand and Iron Column need no point; they go at once, from the base.
      if (DOCTRINE_INSTANT.includes(p)) {
        const s = cur.current;
        const at = baseCentre(s, 0);
        const problem = powerProblem(s, 0, p, at.x, at.y);
        if (problem || !dispatch({ type: 'power', power: p, x: at.x, y: at.y })) {
          sound.play('denied');
          showToast(problem ?? 'Not now');
        }
        setTargeting(null);
        return;
      }
      setTargeting(t?.kind === 'power' && t.power === p ? null : { kind: 'power', power: p });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setPlacing, setTargeting],
  );

  /** The click that completes a targeting mode. Stays in the mode after a refused click, saying why. */
  const fireTargeting = (wx: number, wy: number) => {
    const t = targetingRef.current;
    if (!t) return;
    const s = cur.current;
    const now = performance.now();
    if (t.kind === 'power') {
      const x = Math.floor(wx) + 0.5;
      const y = Math.floor(wy) + 0.5;
      const problem = powerProblem(s, 0, t.power, x, y);
      if (problem || !dispatch({ type: 'power', power: t.power, x, y })) {
        sound.play('denied');
        showToast(problem ?? 'Not now');
        return;
      }
      overlay.current.pings.push({ x, y, at: now, kind: 'attack' });
      setTargeting(null);
      return;
    }
    // heroes:C3. The Commando's Paint: the point clicked, within his reach.
    if (t.kind === 'paint') {
      const problem = markProblem(s, 0, t.heroId, wx, wy);
      if (problem || !dispatch({ type: 'mark', id: t.heroId, x: wx, y: wy })) {
        sound.play('denied');
        showToast(problem ?? 'Not now');
        return;
      }
      showToast(`Painting the target: shells in ${Math.round(PAINT_TICKS / TICKS_PER_SECOND)} seconds if he holds still`);
      overlay.current.pings.push({ x: wx, y: wy, at: now, kind: 'attack' });
      setTargeting(null);
      return;
    }
    const id = pick(wx, wy);
    const b = s.buildings.find(x => x.id === id);
    if (!b || b.owner === 0) {
      sound.play('denied');
      showToast('Click an enemy structure');
      return;
    }
    const problem = abilityProblem(s, 0, t.heroId, b.id);
    // The hero errand (fireline-heroes-design.md G0.4): the hero's own order walks him there and uses
    // the ability on arrival, in the game itself, so a reload keeps it. The Spy and the Engineer wait
    // beside it for a recharge. (The Commando's Detonate needs no click: commandos.ts.)
    const waits = t.hero === 'spy' || t.hero === 'engineer';
    if ((problem === 'Move closer first' || (waits && problem?.endsWith('is not ready'))) && dispatch({ type: 'attack', ids: [t.heroId], target: b.id })) {
      const later = problem !== 'Move closer first';
      showToast(
        t.hero === 'spy'
          ? later ? 'The Spy will go in once Infiltrate is ready' : 'The Spy is going in'
          : t.hero === 'engineer'
            ? later ? 'The Engineer will take it once Capture is ready' : 'The Engineer is going to take it'
            : 'The Commando is going to plant a charge',
      );
      overlay.current.pings.push({ x: wx, y: wy, at: now, kind: 'attack' });
      setTargeting(null);
      return;
    }
    if (problem || !dispatch({ type: 'ability', id: t.heroId, target: b.id })) {
      sound.play('denied');
      showToast(problem ?? 'Not now');
      return;
    }
    overlay.current.pings.push({ x: wx, y: wy, at: now, kind: 'attack' });
    setTargeting(null);
  };

  /** Control-group badges for the renderer (contract 3): unit id to digit, newest group winning. */
  const syncGroupBadges = () => {
    const m = new Map<number, number>();
    for (const [digit, ids] of groups.current) for (const id of ids) m.set(id, Number(digit));
    (overlay.current as Overlay & { groupOf?: Map<number, number> }).groupOf = m;
  };

  // ---- Orders -------------------------------------------------------------------------------
  /** Tiles short of a fight that support units halt when sent into it with fighting units. */
  const SUPPORT_STANDOFF = 6;
  const command = useCallback(
    (wx: number, wy: number, forceAttackMove: boolean) => {
      const s = cur.current;
      const ov = overlay.current;
      const target = pick(wx, wy);
      const mine = ownSelectedUnits();
      const now = performance.now();
      // A single producer selected: set its rally point.
      const building = s.buildings.find(b => ov.selected.has(b.id) && b.owner === 0);
      if (!mine.length && building) {
        if (dispatch({ type: 'rally', id: building.id, x: wx, y: wy })) ov.pings.push({ x: wx, y: wy, at: now, kind: 'rally' });
        return;
      }
      if (!mine.length) return;
      const ids = mine.map(u => u.id);
      // Shift held: add the order to the end of each unit's waypoint queue.
      const queue = keys.current.has('Shift');
      const targetUnit = s.units.find(u => u.id === target);
      const targetBuilding = s.buildings.find(b => b.id === target);
      const enemy = (targetUnit && targetUnit.owner !== 0) || (targetBuilding && targetBuilding.owner !== 0);
      // Support (Medics, Repair Trucks and the like) sent to a fight alongside fighting units stays
      // behind it: it halts SUPPORT_STANDOFF tiles short of the target, on the side the force comes
      // from, and mends from there. A squad in formation keeps its shape instead (support sits inside).
      // The Engineer hero given a structure to take or mend is on his own errand (engineers.ts), never held back.
      const onErrand = (u: Unit) => targetBuilding !== undefined && engineerErrandFits(s, u, targetBuilding.id);
      const support = mine.some(u => u.squad !== undefined) || !mine.some(u => !isSupport(u) && UNITS[u.kind].weapon) ? [] : mine.filter(u => isSupport(u) && !onErrand(u));
      const holdBack = () => {
        const fighters = mine.filter(u => !isSupport(u));
        const cx = fighters.reduce((a, u) => a + u.x, 0) / fighters.length;
        const cy = fighters.reduce((a, u) => a + u.y, 0) / fighters.length;
        const d = Math.hypot(wx - cx, wy - cy);
        // Already within the stand-off: support stays where it is.
        if (d <= SUPPORT_STANDOFF) return;
        const k = (d - SUPPORT_STANDOFF) / d;
        dispatch({ type: 'move', ids: support.map(u => u.id), x: cx + (wx - cx) * k, y: cy + (wy - cy) * k, queue });
      };
      // heroes:C5. Ctrl + right-click with the Commando: a tripwire laid there. A right-click on an enemy
      // tripwire we have seen, with infantry: they defuse it (commandos.ts).
      if (!targetUnit && !targetBuilding) {
        const ctrl = keys.current.has('Control') || keys.current.has('Meta');
        const jobs = mine.filter(u => {
          const j = taskFor(s, u, wx, wy, 'trap');
          return j === 'defuse' || (j === 'trap' && ctrl);
        });
        if (jobs.length && dispatch({ type: 'task', ids: jobs.map(u => u.id), x: wx, y: wy, act: 'trap' })) {
          const laying = taskFor(s, jobs[0], wx, wy, 'trap') === 'trap';
          showToast(laying ? 'The Commando is going to lay a tripwire there' : jobs.some(u => u.kind === 'engineer') ? 'The Engineer is going to defuse the tripwire' : `Defusing the tripwire: ${Math.round(DEFUSE_TICKS / TICKS_PER_SECOND)} seconds beside it`);
          const rest = mine.filter(u => !jobs.includes(u)).map(u => u.id);
          if (rest.length) dispatch({ type: 'move', ids: rest, x: wx, y: wy, queue });
          ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
          return;
        }
        if (ctrl && mine.some(u => u.kind === 'commando' && u.hero)) showToast(mine.find(u => u.kind === 'commando')!.hero!.satchels === 0 ? 'The Commando has no satchel left' : `The Commando has ${TRAP_MAX} tripwires laid already`);
      }
      // heroes:C2/E4. A bridge (vast maps, bridges.ts): the Commando on his own blows it, an Engineer hero or
      // Pioneers rebuild a blown one, and soldiers defuse an enemy charge we have seen on it.
      if (!targetUnit && !targetBuilding && s.tiles[Math.floor(wy) * s.mapW + Math.floor(wx)] === 'b') {
        const jobs = mine.filter(u => {
          const j = taskFor(s, u, wx, wy, 'bridge');
          return j !== null && (j !== 'blow' || mine.length === 1);
        });
        if (jobs.length && dispatch({ type: 'task', ids: jobs.map(u => u.id), x: wx, y: wy, act: 'bridge' })) {
          const j = taskFor(s, jobs[0], wx, wy, 'bridge');
          showToast(
            j === 'blow'
              ? 'The Commando is going to plant a charge on the bridge: Detonate to blow it'
              : j === 'rebuild'
                ? `Rebuilding the bridge: ${Math.round(BRIDGE_REPAIR_TICKS / TICKS_PER_SECOND)} seconds beside it`
                : 'Defusing the charge on the bridge',
          );
          const rest = mine.filter(u => !jobs.includes(u)).map(u => u.id);
          if (rest.length) dispatch({ type: 'move', ids: rest, x: wx, y: wy, queue });
          ov.pings.push({ x: wx, y: wy, at: now, kind: j === 'blow' ? 'attack' : 'move' });
          return;
        }
      }
      if (enemy) {
        // Spies (fireline-spies-design.md): the Spy given an enemy structure walks there and goes in.
        const spy = targetBuilding ? mine.find(u => u.kind === 'spy' && u.hero) : undefined;
        if (spy && targetBuilding) {
          const why = abilityProblem(s, 0, spy.id, targetBuilding.id);
          if (why && why !== 'Move closer first' && !why.endsWith('is not ready')) showToast(`The Spy: ${why}`);
          else if (mine.length === 1) showToast(why?.endsWith('is not ready') ? 'The Spy will go in once Infiltrate is ready' : 'The Spy is going in');
        }
        // Assassinate (§11): the Spy given an enemy hero or General follows him and kills him.
        // The Ace in plain colours (ace.ts) is a Tank to us here as on the map: no toast names her.
        const seenTarget = targetUnit ? asSeen(s, targetUnit, 0) : undefined;
        const killer = seenTarget && assassinTarget(s, 0, seenTarget) ? mine.find(u => u.kind === 'spy' && u.hero) : undefined;
        if (killer && seenTarget && mine.length === 1)
          showToast(killer.hero!.abilityCd > 0 ? `The Spy will follow the ${unitSpecOf(s, seenTarget).name} and strike once Infiltrate is ready` : `The Spy is going after the ${unitSpecOf(s, seenTarget).name}`);
        // The hero errand (G0.4): the Engineer given an enemy structure walks there and takes it; the
        // Commando, his charge ready, walks there and plants it. Both in the game itself.
        const errand = targetBuilding ? mine.filter(u => engineerErrandFits(s, u, targetBuilding.id)) : [];
        if (targetBuilding && mine.length === 1) {
          const eng = errand[0];
          const com = mine[0].kind === 'commando' && mine[0].hero ? mine[0] : undefined;
          if (eng) showToast(eng.hero!.abilityCd > 0 ? 'The Engineer will take it once Capture is ready' : 'The Engineer is going to take it');
          else if (mine[0].kind === 'engineer' && mine[0].hero && targetBuilding.kind === 'hq') showToast('The Engineer: a Command Yard cannot be captured');
          else if (com) showToast(satchelsOf(com) > 0 ? 'The Commando is going to plant a charge' : 'The Commando has no satchel left: he will shoot at it');
        }
        // heroes:C6. The Commando given an enemy General or hero below a quarter of his health: he snatches him.
        if (seenTarget && mine.length === 1 && mine[0].kind === 'commando' && mine[0].hero && snatchable(s, mine[0], seenTarget))
          showToast('The Commando is going to snatch him and carry him to our Command Yard');
        // heroes:C4. The Commando given an enemy vehicle he may take: he walks to it and gets in.
        if (targetUnit && mine.length === 1 && mine[0].kind === 'commando' && mine[0].hero && hijackable(s, mine[0], targetUnit)) {
          showToast(hijackGuarded(s, 0, targetUnit) ? 'Their infantry guard it: the Commando will shoot at it' : 'The Commando is going to take it: it must stand still while he gets in');
        }
        dispatch({ type: 'attack', ids, target, queue });
        const haulers = mine.filter(u => !UNITS[u.kind].weapon && !support.includes(u) && !errand.includes(u)).map(u => u.id);
        if (haulers.length) dispatch({ type: 'move', ids: haulers, x: wx, y: wy, queue });
        if (support.length) holdBack();
        ov.pings.push({ x: wx, y: wy, at: now, kind: 'attack' });
        return;
      }
      if (forceAttackMove && support.length) {
        const rest = mine.filter(u => !support.includes(u)).map(u => u.id);
        if (dispatch({ type: 'move', ids: rest, x: wx, y: wy, attackMove: true, queue })) {
          holdBack();
          ov.pings.push({ x: wx, y: wy, at: now, kind: 'attack' });
        }
        return;
      }
      // A Commando's charge we have spotted on one of our structures (commandos.ts, C1): soldiers walk to it and defuse it.
      if (targetBuilding && targetBuilding.owner === 0) {
        const defusers = mine.filter(u => defuseFits(s, u, targetBuilding.id)).map(u => u.id);
        if (defusers.length && dispatch({ type: 'attack', ids: defusers, target: targetBuilding.id, queue })) {
          showToast(mine.some(u => u.kind === 'engineer' && defusers.includes(u.id)) ? 'The Engineer is going to defuse the charge' : `Defusing the charge: ${Math.round(DEFUSE_TICKS / TICKS_PER_SECOND)} seconds beside it`);
          const rest = mine.filter(u => !defusers.includes(u.id)).map(u => u.id);
          if (rest.length) dispatch({ type: 'move', ids: rest, x: wx, y: wy, queue });
          ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
          return;
        }
      }
      // The Engineer hero on one of our own damaged structures: he walks there and mends it (engineers.ts, E1).
      if (targetBuilding && targetBuilding.owner === 0) {
        const menders = mine.filter(onErrand).map(u => u.id);
        if (menders.length && dispatch({ type: 'attack', ids: menders, target: targetBuilding.id, queue })) {
          // heroes:E3. Or rig it, when it is whole (engineers.ts).
          const job = ownJob(s, mine[0], targetBuilding);
          if (mine.length === 1 && job === 'reverse') showToast(`The Engineer is going to take the captured ${BUILDINGS[targetBuilding.kind].name} apart`);
          else if (mine.length === 1) showToast(job === 'rig' ? (mine[0].hero!.abilityCd > 0 ? `The Engineer will rig the ${BUILDINGS[targetBuilding.kind].name} once Capture is ready` : `The Engineer is going to rig the ${BUILDINGS[targetBuilding.kind].name}`) : `The Engineer is going to mend the ${BUILDINGS[targetBuilding.kind].name}`);
          const rest = mine.filter(u => !menders.includes(u.id)).map(u => u.id);
          if (rest.length) dispatch({ type: 'move', ids: rest, x: wx, y: wy, queue });
          ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
          return;
        }
      }
      // round7:structures begin. Infantry on one of our own Fortified Bunkers: they walk to it and go in.
      if (targetBuilding && targetBuilding.owner === 0 && targetBuilding.kind === 'bunker') {
        const riders = mine.filter(canGarrison).map(u => u.id);
        if (riders.length) {
          const rest = mine.filter(u => !canGarrison(u)).map(u => u.id);
          if (dispatch({ type: 'garrison', ids: riders, bunker: targetBuilding.id })) ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
          else showToast(garrisonProblem(s, 0, riders, targetBuilding.id) ?? 'Cannot garrison');
          if (rest.length) dispatch({ type: 'move', ids: rest, x: wx, y: wy, queue });
          return;
        }
      }
      // round7:structures end.
      // Round two: aircraft on one of our own Aircraft Carriers (or a Helipad or Airfield): they base there.
      const padTarget = targetBuilding && targetBuilding.owner === 0 && (targetBuilding.kind === 'helipad' || targetBuilding.kind === 'airfield') ? targetBuilding : null;
      const deckTarget = targetUnit && targetUnit.owner === 0 && UNITS[targetUnit.kind].deck ? targetUnit : null;
      if (deckTarget || padTarget) {
        const flyers = mine.filter(u => UNITS[u.kind].category === 'air').map(u => u.id);
        if (flyers.length) {
          const where = (deckTarget ?? padTarget)!.id;
          const rest = mine.filter(u => UNITS[u.kind].category !== 'air').map(u => u.id);
          if (dispatch({ type: 'rebase', ids: flyers, target: where })) ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
          else showToast(rebaseProblem(s, 0, flyers, where) ?? 'Cannot land there');
          if (rest.length) dispatch({ type: 'move', ids: rest, x: wx, y: wy, queue });
          return;
        }
      }
      // Infantry on one of our own Troop Carriers: they walk to it and climb in; anything else moves there.
      if (targetUnit && targetUnit.owner === 0 && UNITS[targetUnit.kind].carries) {
        const riders = mine.filter(u => canRide(u, targetUnit)).map(u => u.id);
        if (riders.length) {
          const rest = mine.filter(u => !canRide(u, targetUnit) && u.id !== targetUnit.id).map(u => u.id);
          if (dispatch({ type: 'board', ids: riders, carrier: targetUnit.id })) ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
          else showToast(boardProblem(s, 0, riders, targetUnit.id) ?? 'Cannot board');
          if (rest.length) dispatch({ type: 'move', ids: rest, x: wx, y: wy, queue });
          return;
        }
      }
      // heroes:E4. Ctrl + right-click open ground with the Engineer alone selected: a sandbag line there (engineers.ts).
      if (!targetUnit && !targetBuilding && mine.length === 1 && mine[0].kind === 'engineer' && mine[0].hero && (keys.current.has('Control') || keys.current.has('Meta'))) {
        const why = fieldworksProblem(s, 0, mine[0].id, wx, wy);
        if (why === null && dispatch({ type: 'fieldworks', id: mine[0].id, x: wx, y: wy })) {
          showToast('The Engineer is going to raise sandbags');
          ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
        } else showToast(`The Engineer: ${why ?? 'cannot raise sandbags there'}`);
        return;
      }
      const haulerIds = mine.filter(u => u.kind === 'hauler').map(u => u.id);
      const others = mine.filter(u => u.kind !== 'hauler').map(u => u.id);
      if (haulerIds.length && targetBuilding && targetBuilding.kind === 'refinery') {
        dispatch({ type: 'harvest', ids: haulerIds, refinery: targetBuilding.id });
        if (others.length) dispatch({ type: 'move', ids: others, x: wx, y: wy, attackMove: forceAttackMove });
        ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
        return;
      }
      const tile = Math.floor(wy) * s.mapW + Math.floor(wx);
      if (haulerIds.length && s.ore[tile] > 0 && s.explored.charCodeAt(tile) === 49) {
        dispatch({ type: 'harvest', ids: haulerIds, tile });
        if (others.length) dispatch({ type: 'move', ids: others, x: wx, y: wy, attackMove: forceAttackMove });
        ov.pings.push({ x: wx, y: wy, at: now, kind: 'move' });
        return;
      }
      if (dispatch({ type: 'move', ids, x: wx, y: wy, attackMove: forceAttackMove, queue })) {
        ov.pings.push({ x: wx, y: wy, at: now, kind: forceAttackMove ? 'attack' : 'move' });
      }
    },
    [dispatch, pick],
  );

  const updatePlacement = useCallback((sx: number, sy: number) => {
    const kind = placingRef.current;
    if (!kind) return;
    const s = cur.current;
    const spec = BUILDINGS[kind];
    const w = toWorld(sx, sy);
    const tx = Math.round(w.x - spec.w / 2);
    const ty = Math.round(w.y - spec.h / 2);
    const why = placementProblem(s, 0, kind, tx, ty, occupancy(s));
    overlay.current.placement = { kind, tx, ty, ok: why === null, why };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Selecting ---------------------------------------------------------------------------
  /** Select own units inside a screen-space box. */
  const selectInBox = (d: { x0: number; y0: number; x1: number; y1: number }, additive: boolean) => {
    const ov = overlay.current;
    const s = cur.current;
    const a = toWorld(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1));
    const b = toWorld(Math.max(d.x0, d.x1), Math.max(d.y0, d.y1));
    const inBox = s.units.filter(u => u.owner === 0 && u.x >= a.x && u.x <= b.x && u.y >= a.y && u.y <= b.y);
    // A box with fighting units in it leaves the haulers out, the way you almost always want.
    const fighters = inBox.filter(u => u.kind !== 'hauler');
    const chosen = fighters.length ? fighters : inBox;
    if (additive) chosen.forEach(u => ov.selected.add(u.id));
    else ov.selected = new Set(chosen.map(u => u.id));
    if (chosen.length) sound.play('select');
    refresh();
  };

  /** Every own unit of one kind inside the view. */
  const selectKindOnScreen = (kind: string) => {
    const c = cam.current;
    const x0 = c.x / TILE;
    const y0 = c.y / TILE;
    const x1 = x0 + c.w / c.zoom / TILE;
    const y1 = y0 + c.h / c.zoom / TILE;
    overlay.current.selected = new Set(
      cur.current.units.filter(u => u.owner === 0 && u.kind === kind && u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1).map(u => u.id),
    );
  };

  /** Select one thing; a producer opens its own build list. */
  const selectOne = (id: number) => {
    overlay.current.selected = new Set([id]);
    const b = cur.current.buildings.find(x => x.id === id);
    if (b && b.owner === 0) {
      if (b.kind === 'barracks') setTab('infantry');
      if (b.kind === 'factory') setTab('vehicle');
      if (b.kind === 'helipad' || b.kind === 'airfield') setTab('air');
      if (b.kind === 'shipyard') setTab('naval');
      if (b.kind === 'hq') setTab('building');
    }
    sound.play('select');
  };

  /** The selection panel's chips: the selection becomes exactly these units. */
  const replaceSelection = (ids: number[]) => {
    overlay.current.selected = new Set(ids);
    sound.play('select');
    refresh();
  };
  // Development builds only: the sidebar check (scripts/tours/fireline-sidebar.cjs) selects by id,
  // as a structure has no control group to press. Never in a production bundle.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __flSelect?: (ids: number[]) => void }).__flSelect = replaceSelection;
  });

  /** Every fighting unit you own: the touch stand-in for a box drawn round the whole army. */
  const selectArmy = () => {
    const ids = cur.current.units.filter(u => u.owner === 0 && u.kind !== 'hauler').map(u => u.id);
    overlay.current.selected = new Set(ids);
    if (ids.length) sound.play('select');
    refresh();
  };

  const goHome = () => {
    const yard = cur.current.buildings.find(b => b.owner === 0 && b.kind === 'hq') ?? cur.current.buildings.find(b => b.owner === 0);
    if (yard) centreOn(yard.x + 1.5, yard.y + 1.5);
  };

  /**
   * A finger lifted without moving. A touch screen has no right button, so a tap does what the
   * situation calls for: with your units selected, a tap on open ground, ore, a refinery or an
   * enemy is an order; a tap on one of your own units or structures selects it instead.
   */
  const tap = (sx: number, sy: number) => {
    const s = cur.current;
    const ov = overlay.current;
    const w = toWorld(sx, sy);
    if (targetingRef.current) {
      fireTargeting(w.x, w.y);
      return;
    }
    if (placingRef.current) {
      updatePlacement(sx, sy);
      const p = ov.placement;
      if (p && p.ok && dispatch({ type: 'place', kind: p.kind, x: p.tx, y: p.ty })) setPlacing(null);
      else {
        sound.play('denied');
        // Say why: a red outline alone left a player unable to tell a rule from a bug.
        if (p?.why) showToast(p.why, 3200);
      }
      refresh();
      return;
    }
    if (attackRef.current) {
      command(w.x, w.y, true);
      setAttackMode(false);
      return;
    }
    const id = pick(w.x, w.y);
    const now = performance.now();
    const g = gesture.current;
    const double = id !== 0 && id === g.lastTapId && now - g.lastTap < 350;
    g.lastTap = now;
    g.lastTapId = id;
    const unit = s.units.find(u => u.id === id);
    const building = s.buildings.find(b => b.id === id);
    const mine = ownSelectedUnits();
    const selectedBuilding = s.buildings.find(b => ov.selected.has(b.id) && b.owner === 0);
    if (unit && unit.owner === 0) {
      if (double) selectKindOnScreen(unit.kind);
      else selectOne(id);
    } else if (building && building.owner === 0) {
      // Haulers selected and a refinery tapped: send them to unload there.
      if (building.kind === 'refinery' && mine.some(u => u.kind === 'hauler')) command(w.x, w.y, false);
      // The Engineer hero selected and a damaged structure of ours tapped: he goes to mend it.
      else if (mine.some(u => engineerErrandFits(s, u, building.id))) command(w.x, w.y, false);
      // Soldiers selected and a structure of ours tapped where a charge has been spotted: they defuse it (commandos.ts).
      else if (mine.some(u => defuseFits(s, u, building.id))) command(w.x, w.y, false);
      else selectOne(id);
    } else if (id) {
      // An enemy: attack it with what is selected, or look at it when nothing of yours is.
      if (mine.length) command(w.x, w.y, false);
      else selectOne(id);
    } else if (mine.length) {
      command(w.x, w.y, false);
    } else if (selectedBuilding && (selectedBuilding.kind === 'barracks' || selectedBuilding.kind === 'factory')) {
      command(w.x, w.y, false);
    } else {
      ov.selected = new Set();
    }
    refresh();
  };

  // ---- Pointer input on the battlefield -----------------------------------------------------
  const pinchOf = () => {
    const [p, q] = [...touches.current.values()];
    return { dist: Math.max(1, Math.hypot(p.x - q.x, p.y - q.y)), midX: (p.x + q.x) / 2, midY: (p.y + q.y) / 2 };
  };

  const touchDown = (e: React.PointerEvent<HTMLCanvasElement>, sx: number, sy: number) => {
    touches.current.set(e.pointerId, { x: sx, y: sy });
    const g = gesture.current;
    const c = cam.current;
    mouse.current.inside = false;
    if (touches.current.size === 2) {
      Object.assign(g, { kind: 'pinch', zoom: c.zoom, camX: c.x, camY: c.y, ...pinchOf() });
      overlay.current.drag = null;
    } else if (touches.current.size === 1) {
      Object.assign(g, { kind: 'tap', x0: sx, y0: sy, camX: c.x, camY: c.y });
    }
  };

  const touchMove = (e: React.PointerEvent<HTMLCanvasElement>, sx: number, sy: number) => {
    if (!touches.current.has(e.pointerId)) return;
    touches.current.set(e.pointerId, { x: sx, y: sy });
    const g = gesture.current;
    const c = cam.current;
    if (g.kind === 'pinch' && touches.current.size >= 2) {
      const p = pinchOf();
      // Keep the map point under the first midpoint under the fingers as they move and spread.
      const wx = g.camX + g.midX / g.zoom;
      const wy = g.camY + g.midY / g.zoom;
      c.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, (g.zoom * p.dist) / g.dist));
      c.x = wx - p.midX / c.zoom;
      c.y = wy - p.midY / c.zoom;
      clampCam(c, cur.current);
      return;
    }
    if (g.kind === 'tap' && Math.hypot(sx - g.x0, sy - g.y0) > TAP_SLOP) g.kind = boxRef.current ? 'box' : 'pan';
    if (g.kind === 'pan') {
      c.x = g.camX - (sx - g.x0) / c.zoom;
      c.y = g.camY - (sy - g.y0) / c.zoom;
      clampCam(c, cur.current);
    } else if (g.kind === 'box') {
      overlay.current.drag = { x0: g.x0, y0: g.y0, x1: sx, y1: sy };
    }
  };

  const touchUp = (e: React.PointerEvent<HTMLCanvasElement>, sx: number, sy: number) => {
    if (!touches.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g.kind === 'pinch') {
      // The pinch is over only when both fingers are up; the second one lifting is not a tap.
      if (touches.current.size === 0) g.kind = 'none';
      return;
    }
    if (touches.current.size) return;
    const kind = g.kind;
    g.kind = 'none';
    if (e.type === 'pointercancel') {
      overlay.current.drag = null;
      return;
    }
    if (kind === 'box' && overlay.current.drag) {
      const d = overlay.current.drag;
      overlay.current.drag = null;
      selectInBox(d, false);
      setBoxMode(false);
    } else if (kind === 'tap') {
      tap(sx, sy);
    }
  };

  const local = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  };

  /** A mouse event that is really the browser echoing a recent touch, not a mouse. */
  const echo = (e: React.PointerEvent<HTMLCanvasElement>) => e.pointerType !== 'touch' && performance.now() - gesture.current.lastTouch < 1000;

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // A touch on the map puts the hero drawer away, as a tap outside any sheet does.
    setHeroDrawer(false);
    const { sx, sy } = local(e);
    const m = mouse.current;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      gesture.current.lastTouch = performance.now();
      touchDown(e, sx, sy);
      return;
    }
    if (echo(e)) return;
    if (e.button === 1) {
      m.pan = true;
      m.panX = sx;
      m.panY = sy;
      m.camX = cam.current.x;
      m.camY = cam.current.y;
      e.preventDefault();
      return;
    }
    if (e.button === 2) {
      if (targetingRef.current) {
        setTargeting(null);
        return;
      }
      if (placingRef.current) {
        setPlacing(null);
        return;
      }
      if (attackRef.current) {
        setAttackMode(false);
        return;
      }
      const w = toWorld(sx, sy);
      command(w.x, w.y, false);
      return;
    }
    if (e.button !== 0) return;
    if (targetingRef.current) {
      const w = toWorld(sx, sy);
      fireTargeting(w.x, w.y);
      return;
    }
    if (placingRef.current) {
      updatePlacement(sx, sy);
      const p = overlay.current.placement;
      if (p && p.ok && dispatch({ type: 'place', kind: p.kind, x: p.tx, y: p.ty })) setPlacing(null);
      else if (p?.why) showToast(p.why, 3200);
      return;
    }
    if (attackRef.current) {
      const w = toWorld(sx, sy);
      command(w.x, w.y, true);
      setAttackMode(false);
      return;
    }
    m.down = true;
    m.downX = sx;
    m.downY = sy;
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { sx, sy } = local(e);
    if (e.pointerType === 'touch') {
      gesture.current.lastTouch = performance.now();
      touchMove(e, sx, sy);
      return;
    }
    // Without this, the echo of a tap near the edge of the map would start edge-scrolling and
    // carry the view away from the base with nobody touching anything.
    if (echo(e)) return;
    const m = mouse.current;
    m.x = sx;
    m.y = sy;
    m.inside = true;
    if (m.pan) {
      cam.current.x = m.camX - (sx - m.panX) / cam.current.zoom;
      cam.current.y = m.camY - (sy - m.panY) / cam.current.zoom;
      clampCam(cam.current, cur.current);
      return;
    }
    if (m.down && Math.hypot(sx - m.downX, sy - m.downY) > 5) {
      overlay.current.drag = { x0: m.downX, y0: m.downY, x1: sx, y1: sy };
    }
    const w = toWorld(sx, sy);
    overlay.current.hover = pick(w.x, w.y);
    updatePlacement(sx, sy);
    placeRing(sx, sy);
  };

  /** The support power's area, following the pointer while a power is being aimed. */
  const placeRing = (sx: number, sy: number) => {
    const el = ringRef.current;
    const t = targetingRef.current;
    if (!el) return;
    // heroes:D2. Ilse's Wide jamming widens her ring (doctrineTalents.ts).
    const r = t?.kind === 'power' ? (t.power === 'jamming' ? jammingRadius(cur.current, 0) : /* heroes:D6 */ t.power === 'ambush' ? ambushRadius(cur.current, 0) : POWERS[t.power].radius) : 0;
    if (!r || !mouse.current.inside) {
      el.style.display = 'none';
      return;
    }
    const d = r * 2 * TILE * cam.current.zoom;
    el.style.display = 'block';
    el.style.width = el.style.height = `${d}px`;
    el.style.transform = `translate(${sx - d / 2}px, ${sy - d / 2}px)`;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { sx, sy } = local(e);
    if (e.pointerType === 'touch') {
      gesture.current.lastTouch = performance.now();
      touchUp(e, sx, sy);
      return;
    }
    if (echo(e)) return;
    const m = mouse.current;
    if (m.pan) {
      m.pan = false;
      return;
    }
    if (!m.down || e.button !== 0) return;
    m.down = false;
    const ov = overlay.current;
    const s = cur.current;
    if (ov.drag) {
      const d = ov.drag;
      ov.drag = null;
      selectInBox(d, e.shiftKey);
      return;
    }
    const w = toWorld(sx, sy);
    const id = pick(w.x, w.y);
    const now = performance.now();
    const double = now - m.lastClick < 320;
    m.lastClick = now;
    const unit = s.units.find(u => u.id === id);
    if (unit && unit.owner === 0 && double) {
      // Double-click: every unit of that kind on screen.
      selectKindOnScreen(unit.kind);
    } else if (unit && unit.owner === 0 && e.shiftKey) {
      if (ov.selected.has(id)) ov.selected.delete(id);
      else ov.selected.add(id);
    } else if (id) {
      selectOne(id);
    } else if (!e.shiftKey) {
      // Clicking open ground with units selected leaves them selected; right-click gives orders.
      if (!ownSelectedUnits().length) ov.selected = new Set();
    }
    refresh();
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const c = cam.current;
    const r = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const before = { x: c.x + sx / c.zoom, y: c.y + sy / c.zoom };
    c.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, c.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    c.x = before.x - sx / c.zoom;
    c.y = before.y - sy / c.zoom;
    clampCam(c, cur.current);
  };

  // ---- Keyboard -----------------------------------------------------------------------------
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // Ctrl+S (Cmd+S on a Mac): save now, never the browser's Save Page.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!onlineRef.current) saveNow();
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      // The Save and load panel takes Escape itself; no battle hotkey acts behind it.
      if (saveOpenRef.current) return;
      keys.current.add(e.key);
      const ov = overlay.current;
      // Rebindable keys (lib/keymap.ts): a key the player moved a command to reads as its default.
      const k = remapKey(e.key.toLowerCase());
      if (e.code === 'Backquote' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // ` opens and closes the build window.
        e.preventDefault();
        toggleBuild();
        return;
      }
      // Round 8: the quick bar's slots, F1 F2 F3 F4 F6 F7 (F5 is left to the browser).
      const quick = (QUICK_KEYS as readonly string[]).indexOf(e.key);
      if (quick >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const kind = pins.get()[quick];
        if (kind) {
          const cat = categoryOf(kind);
          if (!menuFor(cat, cur.current).includes(kind)) showToast('That item is not in this battle');
          else pressBuild(cur.current, cat, kind, placingRef.current, dispatch, choosePlacing, e.shiftKey);
        }
        return;
      }
      const buildIndex = (BUILD_KEYS as readonly string[]).indexOf(k);
      if (buildIndex >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Q W E R T Y (then U I J K L B N D ;): the open list's items in order, the active group's
        // on Structures (round 8); Shift queues five units.
        const kind = keyedList(cur.current, tabRef.current, groupRef.current)[buildIndex];
        if (kind) pressBuild(cur.current, tabRef.current, kind, placingRef.current, dispatch, choosePlacing, e.shiftKey);
        return;
      }
      if (e.key === 'Tab') {
        // Round 8: through each structure group, then each other list.
        e.preventDefault();
        const next = nextStop(cur.current, tabRef.current, groupRef.current, e.shiftKey);
        setTab(next.tab);
        setGroup(next.group);
        return;
      }
      // round6:B begin. Heroes in free play (fireline-round6-design.md): Z X C V and F in a skirmish
      // with heroes on (F runs the ability only when the selection is exactly one hero). B may change
      // the two blocks from here to "round6:B end".
      const freeHeroes = !cur.current.mission && heroesInPlay(cur.current);
      // V: the tech tree (U2.1), rebindable as 'techtree'. Where heroes are in play V is also the
      // fourth hero: the hero keeps it while one stands in that place, and V opens the tree otherwise.
      // A key the player moved the tree to always opens it.
      const raw = e.key.toLowerCase();
      if (k === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const st = cur.current;
        const fourth = st.mission || st.planet ? heroOrder()[3] : freeHeroes ? skirmishHeroes(st)[3] : undefined;
        const heroThere = !!fourth && (freeHeroes || fielded.current.has(fourth));
        if (raw !== 'v' || !heroThere) {
          e.preventDefault();
          openTech();
          return;
        }
      }
      // A hero key keeps its hero when the command on it was moved elsewhere (remapKey reads it as nothing).
      const heroKey = (HERO_KEYS as readonly string[]).indexOf(k || raw);
      if ((cur.current.mission || cur.current.planet || freeHeroes) && heroKey >= 0 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Z X C V: heroes 1 to 4 in bar order; twice to jump to the hero. A skirmish's bar holds the
        // heroes standing, in the campaign's order (a planet battle's is the campaign's bar).
        const kind = (freeHeroes ? skirmishHeroes(cur.current) : heroOrder())[heroKey];
        if (kind) selectHero(kind);
        return;
      }
      if ((cur.current.mission || cur.current.planet) && k === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // F: the selected hero's ability.
        const u = cur.current.units.find(x => x.owner === 0 && x.hero && ov.selected.has(x.id));
        if (u) triggerAbility(u.kind as HeroKind);
        return;
      }
      if (freeHeroes && k === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey && ov.selected.size === 1) {
        // F in a skirmish with heroes on: the hero's ability when the selection is exactly one hero;
        // anything else falls through to the selection's command below, as without heroes.
        const u = cur.current.units.find(x => x.owner === 0 && x.hero && ov.selected.has(x.id));
        if (u) {
          triggerAbility(u.kind as HeroKind);
          return;
        }
      }
      // round6:B end.
      if (!cur.current.mission && k === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // F in a skirmish: the selection's first command that can go (selectionActions.ts), if any.
        const st = cur.current;
        const units = st.units.filter(x => x.owner === 0 && ov.selected.has(x.id));
        const building = units.length ? null : (st.buildings.find(x => x.owner === 0 && ov.selected.has(x.id)) ?? null);
        const go = selectionActions(st, { units, building }).find(x => !x.problem && !x.spec.noKey);
        if (go) dispatch(go.action);
        return;
      }
      // round6:C begin. Generals: the 0 key selects your General (twice jumps to it).
      if (!cur.current.mission && e.key === '0' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const press = generalPress(cur.current, ov.selected);
        if (press && 'centre' in press) centreOn(press.centre.x, press.centre.y);
        else if (press) {
          ov.selected = press.select;
          sound.play('select');
        }
        if (press) refresh();
        return;
      }
      // round6:C end.
      // heroes:F1. The field General's orders: [ Hold the line, ] Charge, \ Rally (rebindable; Generals on).
      if (!cur.current.mission && !e.ctrlKey && !e.metaKey && !e.altKey && (k === '[' || k === ']' || k === '\\') && fieldGenerals(cur.current)) {
        orderGeneral(k === '[' ? 'hold' : k === ']' ? 'charge' : 'rally');
        return;
      }
      // round6:D begin. Formations and squads: the period key (e.code 'Period') sets the selection's
      // formation, cycling line, column, wedge, box and none.
      // Control groups are kept per battle in this browser (game/Formations.tsx): filled in from
      // storage on the first key, and each Ctrl + digit recorded before the branch below makes it.
      if (restoreGroups(groups.current, cur.current.id)) {
        syncGroupBadges();
        refresh();
      }
      if (e.code === GROUPS_SYNC_CODE) return;
      if (/^[1-9]$/.test(e.key) && (e.ctrlKey || e.metaKey)) {
        rememberGroup(cur.current.id, e.key, ownSelectedUnits().map(u => u.id));
        refresh();
      }
      if (e.code === 'Period' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const go = cycleFormation(cur.current, ownSelectedUnits(), e.shiftKey);
        if (!go) showToast('Select two or more of your ground units to form up');
        else if (dispatch(go)) showToast(go.type === 'formation' && go.shape !== 'none' ? `Formation: ${FORMATION_NAMES[go.shape]}` : 'No formation');
        return;
      }
      // round6:D end.
      if (e.key === 'Escape') {
        // The controls sheet hides the build window, so it goes first; then the window, then the rest.
        // Grand War: its panel, open over everything, goes before them all.
        if (grandOpen) setGrandOpen(false);
        else if (help) setHelp(false);
        else if (buildOpenRef.current) {
          reopenAfterPlacing.current = false;
          setBuildOpen(false);
        } else if (targetingRef.current) setTargeting(null);
        else if (placingRef.current) setPlacing(null);
        else if (attackRef.current) setAttackMode(false);
        else {
          ov.selected = new Set();
          refresh();
        }
      } else if (k === 'a' && !e.ctrlKey && !e.metaKey) {
        if (ownSelectedUnits().length) {
          setAttackMode(true);
          setTargeting(null);
        }
      } else if (k === 's' && !e.ctrlKey && !e.metaKey) {
        const ids = ownSelectedUnits().map(u => u.id);
        if (ids.length) dispatch({ type: 'stop', ids });
      } else if (e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Disband the selection, after asking: the way out for units stuck where no order frees them.
        const units = ownSelectedUnits();
        const ids = units.map(u => u.id);
        if (units.length && canDisband(cur.current, 0, ids))
          setAsk({
            text: disbandQuestion(units),
            yes: 'Disband',
            onYes: () => {
              dispatch({ type: 'disband', ids });
              refresh();
            },
          });
      } else if (k === 'p' && !e.ctrlKey && !e.metaKey) {
        // Online, the clock is shared: nobody pauses it alone.
        if (!onlineRef.current) setPaused(p => !p);
      } else if (e.key === ' ') {
        // Space never presses a focused button here; it jumps to the latest combat alert.
        e.preventDefault();
        jumpToAlert();
      } else if (k === 'h' || e.key === 'Home') {
        goHome();
      } else if (/^[1-9]$/.test(e.key)) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          groups.current.delete(e.key);
          groups.current.set(e.key, ownSelectedUnits().map(u => u.id));
          syncGroupBadges();
        } else {
          const live = new Set(cur.current.units.filter(u => u.owner === 0).map(u => u.id));
          const ids = (groups.current.get(e.key) ?? []).filter(id => live.has(id));
          if (ids.length) {
            const same = ids.length === ov.selected.size && ids.every(id => ov.selected.has(id));
            ov.selected = new Set(ids);
            if (same) {
              const units = cur.current.units.filter(u => live.has(u.id) && ov.selected.has(u.id));
              const cx = units.reduce((a, u) => a + u.x, 0) / units.length;
              const cy = units.reduce((a, u) => a + u.y, 0) / units.length;
              centreOn(cx, cy);
            }
            refresh();
          }
        }
      } else if (k === 'g' && !e.ctrlKey && !e.metaKey) {
        const b = cur.current.buildings.find(x => ov.selected.has(x.id) && x.owner === 0);
        // heroes:C3. The Commando alone selected: Paint, which wants a click on the point.
        const sel = ownSelectedUnits();
        const com = !b && sel.length === 1 && sel[0].kind === 'commando' && sel[0].hero ? sel[0] : undefined;
        if (b) dispatch({ type: 'repair', id: b.id });
        else if (com) {
          const cd = com.hero!.paintCd;
          if (com.hero!.paint || cd) {
            sound.play('denied');
            showToast(com.hero!.paint ? 'Already painting' : `Paint is ready in ${Math.ceil(cd! / TICKS_PER_SECOND)}s`);
          } else {
            setPlacing(null);
            setAttackMode(false);
            const t = targetingRef.current;
            setTargeting(t?.kind === 'paint' ? null : { kind: 'paint', heroId: com.id });
          }
        }
      } else if (e.key === '?') {
        setHelp(h => !h);
      } else if (k === 'm' && !e.ctrlKey && !e.metaKey) {
        changeSound({ muted: !sound.prefs.muted });
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.key);
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, refresh, setPlacing, centreOn, help, grandOpen, changeSound, choosePlacing, jumpToAlert, selectHero, triggerAbility, setTargeting, toggleBuild, setBuildOpen, saveNow, openTech]);

  // Browsers only allow audio after the player has touched the page.
  useEffect(() => {
    const unlock = () => sound.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // ---- The loop: simulation at ten ticks a second, drawing every frame ----------------------
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastTick = cur.current.tick;
    let heardLog = cur.current.log.length ? cur.current.log[cur.current.log.length - 1] : null;
    let heardWinner = cur.current.winner !== null || !!cur.current.mission?.result;
    // Hits already in a loaded save are not news.
    let seenHurt = cur.current.ai[0].hurtTick;
    let haulerHp = new Map<number, number>();
    for (const u of cur.current.units) if (u.owner === 0 && u.kind === 'hauler') haulerHp.set(u.id, u.hp);
    const raiseAlert = (x: number, y: number, kind: Alert['kind'], at: number) => {
      lastAlert.current = { x, y, at, kind };
      const list = alerts.current.filter(a => at - a.at < Math.max(ALERT_MS, ALERT_MERGE_MS));
      if (!list.some(a => at - a.at < ALERT_MERGE_MS && Math.hypot(a.x - x, a.y - y) < ALERT_MERGE_TILES)) list.push({ x, y, at, kind });
      // Mutated in place: the minimap holds this array and reads it every frame.
      alerts.current.length = 0;
      alerts.current.push(...list);
    };
    const frame = (now: number) => {
      const dt = Math.min(250, now - last);
      last = now;
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (canvas && wrap) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = wrap.clientWidth;
        const h = wrap.clientHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${h}px`;
        }
        const c = cam.current;
        c.w = w;
        c.h = h;
        // A phone's view is too small for the fixed opening offset to show the base: on a narrow
        // battlefield, open centred on the Command Yard instead, once its real size is known.
        if (!opened.current && w > 0) {
          opened.current = true;
          if (w < 700 && hq) centreOn(hq.x + 1.5, hq.y + 1.5);
        }
        clampCam(c, cur.current);

        // Scrolling: arrow keys, or the pointer resting at the edge of the view.
        const pan = (dt / 1000) * 700 / c.zoom;
        const k = keys.current;
        const m = mouse.current;
        let dx = 0;
        let dy = 0;
        if (k.has('ArrowLeft')) dx -= pan;
        if (k.has('ArrowRight')) dx += pan;
        if (k.has('ArrowUp')) dy -= pan;
        if (k.has('ArrowDown')) dy += pan;
        if (m.inside && !m.down && !m.pan && document.hasFocus()) {
          const edge = 14;
          if (m.x >= 0 && m.x < edge) dx -= pan;
          if (m.x > w - edge) dx += pan;
          if (m.y >= 0 && m.y < edge) dy -= pan;
          if (m.y > h - edge) dy += pan;
        }
        if (dx || dy) {
          c.x += dx;
          c.y += dy;
          clampCam(c, cur.current);
          if (placingRef.current) updatePlacement(m.x, m.y);
        }

        let alpha = 1;
        const live = onlineRef.current?.link;
        if (live) {
          // Online: as far as the relay allows, shown from this seat's side; drawn between ticks by time.
          if (live.pump()) {
            prev.current = cur.current;
            cur.current = seatView(live.state, live.seat);
            lastStep.current = now;
            refresh();
          }
          alpha = live.catchingUp ? 1 : Math.min(1, (now - lastStep.current) / TICK_MS);
        } else if (!pausedRef.current && cur.current.winner === null && !cur.current.mission?.result && !(replay && cur.current.tick >= replay.endTick)) {
          acc.current += dt * speedRef.current;
          let n = 0;
          // A replay may run at up to sixteen ticks a frame (its fastest speeds).
          while (acc.current >= TICK_MS && n < (replay ? 16 : 4)) {
            prev.current = cur.current;
            if (replay) {
              const c = replayStep(replay.log, { s: cur.current, i: replayAt.current }, processAction);
              cur.current = c.s;
              replayAt.current = c.i;
              if (c.s.tick >= replay.endTick) break;
            } else cur.current = processAction(cur.current, { type: 'tick' });
            acc.current -= TICK_MS;
            n++;
          }
          if (n === (replay ? 16 : 4)) acc.current = 0;
          alpha = acc.current / TICK_MS;
        } else {
          prev.current = cur.current;
        }
        // The music bed (game/sound.ts): heat from the shots in flight; calm while paused or over.
        if (sound.unlocked && sound.prefs.music > 0) {
          const st = cur.current;
          const live = !pausedRef.current && st.winner === null && !st.mission?.result;
          if (live) sound.startMusic();
          sound.musicStep(live ? Math.min(1, st.projectiles.length / 24) : 0, now / 1000);
        }
        const ctx = canvas.getContext('2d');
        if (ctx) renderer.current!.draw(ctx, cur.current, prev.current, alpha, c, overlay.current, now, dpr);
        // Campaign: rings over the places an objective sends you (extraction, a zone to hold).
        const zones = zoneRefs.current;
        if (zones.length) {
          const goals = missionZones(cur.current);
          zones.forEach((el, i) => {
            const z = goals[i];
            if (!el || !z) return;
            const d = z.r * 2 * TILE * c.zoom;
            el.style.width = el.style.height = `${d}px`;
            el.style.transform = `translate(${(z.x * TILE - c.x) * c.zoom - d / 2}px, ${(z.y * TILE - c.y) * c.zoom - d / 2}px)`;
          });
        }
        if (missileRefs.current.size) {
          for (const [id, el] of missileRefs.current) {
            const p = cur.current.projectiles.find(x => x.id === id);
            if (!p) continue;
            const d = POWERS.missile.radius * 2 * TILE * c.zoom;
            el.style.width = el.style.height = `${d}px`;
            el.style.transform = `translate(${(p.toX * TILE - c.x) * c.zoom - d / 2}px, ${(p.toY * TILE - c.y) * c.zoom - d / 2}px)`;
          }
        }
        if (targetingRef.current?.kind === 'power') placeRing(m.x, m.y);
        if (cur.current.tick !== lastTick) {
          lastTick = cur.current.tick;
          // Drop selections of things that have died.
          const sel = overlay.current.selected;
          if (sel.size) {
            const alive = new Set<number>();
            for (const u of cur.current.units) if (sel.has(u.id)) alive.add(u.id);
            for (const b of cur.current.buildings) if (sel.has(b.id)) alive.add(b.id);
            if (alive.size !== sel.size) overlay.current.selected = alive;
          }
          if (placingRef.current && readyStructure(cur.current, 0) !== placingRef.current) setPlacing(null);
          // Combat alerts: a structure hit (the side's own memory of it) or a hauler losing health.
          const mem = cur.current.ai[0];
          if (mem.hurtTick > seenHurt) {
            seenHurt = mem.hurtTick;
            raiseAlert(mem.hurtX, mem.hurtY, 'base', now);
          }
          const hp = new Map<number, number>();
          for (const u of cur.current.units) {
            if (u.owner !== 0 || u.kind !== 'hauler') continue;
            const was = haulerHp.get(u.id);
            if (was !== undefined && u.hp < was) raiseAlert(u.x, u.y, 'hauler', now);
            hp.set(u.id, u.hp);
          }
          haulerHp = hp;
          // Interface sounds from what the battle reported this tick.
          const log = cur.current.log;
          let from = heardLog ? log.lastIndexOf(heardLog) + 1 : 0;
          if (from === 0 && heardLog) from = Math.max(0, log.length - 2);
          for (let i = from; i < log.length; i++) {
            const l = log[i];
            if (/under attack|missile launch/i.test(l.text)) sound.play('alarm');
            else if (/ ready/i.test(l.text)) sound.play('ready');
          }
          if (log.length) heardLog = log[log.length - 1];
          const result = cur.current.mission?.result;
          if ((cur.current.winner !== null || result) && !heardWinner) {
            heardWinner = true;
            sound.play((result ? result === 'won' : wonBy(cur.current, 0)) ? 'victory' : 'defeat');
          }
          if (cur.current.winner !== null || result) doSave();
          refresh();
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [doSave, refresh, setPlacing, updatePlacement, centreOn]);

  // ---- Saving -------------------------------------------------------------------------------
  useEffect(() => {
    const iv = window.setInterval(doSave, SAVE_EVERY_MS);
    const hide = () => {
      if (document.visibilityState === 'hidden') {
        doSave();
        // Online, the battle goes on without this tab: the relay's clock is not ours to stop.
        if (!onlineRef.current) setPaused(true);
      }
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', doSave);
    return () => {
      window.clearInterval(iv);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', doSave);
      doSave();
    };
  }, [doSave]);

  useEffect(() => {
    if (paused) doSave();
  }, [paused, doSave]);

  // ---- Render -------------------------------------------------------------------------------
  const s = cur.current;
  const vis = renderer.current!.visible(s);
  // Round 8: the build window's income rate and the enemy kinds seen (game/buildStores.ts).
  noteIncome(s);
  noteScouting(s, vis);
  const power = powerOf(s, 0);
  // Doctrine Generals (doctrine.ts): an enemy's Radar Jamming takes the radar down while it lasts.
  const uplinkOnline = s.buildings.some(b => b.owner === 0 && b.kind === 'uplink') && !power.low && !(s.doctrineFx && radarJammed(s, 0) > 0);
  const alert = lastAlert.current && performance.now() - lastAlert.current.at < ALERT_CHIP_MS ? lastAlert.current : null;
  const secs = Math.floor(s.tick / TICKS_PER_SECOND);
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const recent = s.log.slice(-5).reverse();
  const cursor = placing ? 'copy' : attackMode || targeting ? 'crosshair' : overlay.current.hover ? 'pointer' : 'default';
  const mission = s.mission ?? null;
  const ended = s.winner !== null || !!mission?.result;
  const big = layout.touch ? touchBtn : null;
  const verb = layout.touch ? 'tap' : 'click';
  const stopHint = layout.touch ? 'Tap the button below to stop.' : 'Right-click or Esc to stop.';
  const saveStatus = (
    <span
      className="fl-d-save"
      data-state={saveError ? 'error' : lastSaved ? 'saved' : 'idle'}
      title={saveError ?? (lastSaved ? `Saved ${cloud ? 'to your account' : 'in this browser'}. Saves every 15 seconds.` : 'Saves every 15 seconds')}
    >
      <span className="fl-d-led" aria-hidden="true" />
      {saveError ? 'Not saving' : lastSaved ? 'Saved' : 'Autosave'}
    </span>
  );
  const openSaves = () => {
    setMenu(false);
    setSaveOpen(true);
  };
  const saveButton = (
    <button
      type="button"
      className="fl-d-btn"
      style={big ?? undefined}
      data-testid="save-button"
      title="Save now, save a copy or open another battle (Ctrl+S saves now)"
      aria-haspopup="dialog"
      onClick={openSaves}
    >
      Save
    </button>
  );
  const speedButtons = (
    <div className="fl-d-seg" role="group" aria-label="Game speed">
      {SPEEDS.map(sp => (
        <button key={sp.label} type="button" className="fl-d-btn" style={big ?? undefined} aria-pressed={speed === sp.value} onClick={() => setSpeed(sp.value)}>
          {sp.label}
        </button>
      ))}
    </div>
  );
  const pauseButton = (
    <button
      type="button"
      className="fl-d-btn fl-d-pause"
      data-paused={paused ? '1' : '0'}
      onClick={() => setPaused(p => !p)}
      data-testid="pause"
      title={paused ? 'Resume (P)' : 'Pause (P)'}
    >
      <span className="fl-d-glyph" data-glyph={paused ? 'play' : 'pause'} aria-hidden="true" />
      <span className="fl-d-btn-label">{paused ? 'Resume' : 'Pause'}</span>
    </button>
  );
  // On a touch screen the slider draws its own track and a 24px thumb (styles.css), and the track's
  // filled part follows the volume through `--vol`; a mouse keeps the browser's own slider.
  const rangeStyle = layout.touch
    ? ({ ...(layout.compact ? { width: 110 } : null), '--vol': soundPrefs.volume } as CSSProperties)
    : layout.compact
      ? { width: 110 }
      : undefined;
  const soundControls = (
    <div className="fl-d-sound">
      <button
        type="button"
        className="fl-d-btn"
        style={big ? { ...big, minWidth: 82 } : { minWidth: 82 }}
        data-testid="sound-button"
        aria-pressed={!soundPrefs.muted}
        title="Sound on or off (M)"
        onClick={() => changeSound({ muted: !soundPrefs.muted })}
      >
        <span className="fl-d-glyph" data-glyph={soundPrefs.muted ? 'mute' : 'sound'} aria-hidden="true" />
        {soundPrefs.muted ? 'Sound off' : 'Sound on'}
      </button>
      <input
        type="range"
        className="fl-d-range"
        min={0}
        max={1}
        step={0.05}
        value={soundPrefs.volume}
        aria-label="Volume"
        disabled={soundPrefs.muted}
        onChange={e => changeSound({ volume: Number(e.target.value) })}
        style={rangeStyle}
      />
      {/* The music bed (2026-12-10): Off, Low, Full, under the volume above. */}
      <button
        type="button"
        className="fl-d-btn"
        style={big ?? undefined}
        data-testid="music-button"
        title="Music: off, low or full"
        onClick={() => {
          const i = MUSIC_LEVELS.findIndex(v => Math.abs(v - soundPrefs.music) < 0.01);
          changeSound({ music: MUSIC_LEVELS[(i + 1) % MUSIC_LEVELS.length] });
        }}
      >
        {MUSIC_LABEL(soundPrefs.music)}
      </button>
    </div>
  );
  // The tour teaches a skirmish base; a campaign or planet battle has no Tour button.
  const tourButton = mission || s.planet || online ? null : (
    <button
      type="button"
      className="fl-d-btn"
      style={big ?? undefined}
      data-testid="tour-button"
      title="Replay the guided first battle"
      onClick={() => {
        setMenu(false);
        setTourRun(n => n + 1);
        setTourOpen(true);
      }}
    >
      Tour
    </button>
  );
  // The portal's own toggles, fitted into the console: same height and face as its buttons.
  const menuButton = (
    <button type="button" className="fl-d-btn fl-d-menu" aria-expanded={menu} aria-haspopup="dialog" data-testid="menu-button" onClick={() => setMenu(m => !m)}>
      Menu
    </button>
  );
  // In the Menu a finger gets 40px display buttons: on a touch screen 1100px wide or more the Menu is
  // the only place they are.
  const sheetViewBtn: CSSProperties = layout.touch ? { padding: '6px 10px', minHeight: 40 } : { padding: '6px 10px' };
  const viewBtn: CSSProperties = { height: 26, padding: '0 7px', border: '1px solid transparent', background: 'transparent', color: UI.textSoft, fontSize: '0.72rem', borderRadius: 3 };
  // With a mouse, Fullscreen stays in the row at any width it fits (barFit 3 is where it does not).
  const fullscreenInBar = !layout.touch && !layout.stacked && barFit < 3;
  const ownSelected = s.units.some(u => u.owner === 0 && overlay.current.selected.has(u.id));
  const modal = !!(placing || targeting);
  // Phones and touch screens get the build window as a full-screen sheet; everywhere else it slides
  // out of the build rail down the battlefield's left edge.
  const sheet = layout.touch || layout.stacked;
  const railShown = !sheet && !help && !ended;
  // On a touch screen the command bar takes the foot of the map; the campaign's hero and power
  // bar and the battle feed sit above it.
  const barLift = layout.touch && !ended ? 56 : 0;
  const zones = mission ? missionZones(s) : [];
  const missiles = s.projectiles.filter(p => p.weapon === 'missile');
  const incoming = ended ? null : missiles.filter(p => isEnemy(s, 0, p.owner)).sort((a, b) => a.hitAt - b.hitAt)[0] ?? null;
  const skirmishPowers = !mission && !s.planet && !ended && !!s.powers && s.setup?.tech === 'advanced';
  // A planet battle: the heroes brought and every power held (perk powers and those of standing structures).
  const planetBar = !!s.planet && !ended;
  // On a phone the dock runs the height of the map (banners, feed, then the bar row as one strip),
  // and the hero cards wait in a drawer behind the strip's Heroes button.
  const phoneDock = layout.phone;
  const stripHeroes: HeroKind[] = mission || planetBar ? heroOrder() : skirmishPowers && heroesInPlay(s) ? skirmishHeroes(s) : [];
  const freeHeroBar = skirmishPowers && heroesInPlay(s);
  const showStripHeroes = phoneDock && !ended && (stripHeroes.length > 0 || freeHeroBar);
  const drawerOpen = heroDrawer && showStripHeroes;
  const closeHeroDrawer = (refocus: boolean) => {
    setHeroDrawer(false);
    if (refocus) heroesButtonRef.current?.focus({ preventScroll: true });
  };
  // heroes:F1. The field General's orders, from his buttons and keys; a refused one says why.
  function orderGeneral(order: GeneralOrderKind) {
    const why = generalOrderProblem(cur.current, 0, order);
    if (why) {
      sound.play('denied');
      showToast(why);
      return;
    }
    if (dispatch({ type: 'generalOrder', order })) {
      sound.play('select');
      showToast(`General: ${GENERAL_ORDER_NAMES[order]}`, 1800, 'good');
      refresh();
    }
  }
  // heroes:F2. The General's pick at a rank, from his button or the selection panel.
  function rankGeneral(pick: GeneralTalent) {
    const why = rankPickProblem(cur.current, 0, pick);
    if (why) {
      sound.play('denied');
      showToast(why);
      return;
    }
    if (dispatch({ type: 'generalRank', pick })) {
      sound.play('select');
      showToast(`General: ${GENERAL_TALENT_NAMES[pick]}`, 1800, 'good');
      refresh();
    }
  }
  const pressGeneral = () => {
    const press = generalPress(cur.current, overlay.current.selected);
    if (press && 'centre' in press) centreOn(press.centre.x, press.centre.y);
    else if (press) {
      overlay.current.selected = press.select;
      sound.play('select');
    }
    if (press) refresh();
  };
  const heroCards = (heroes: HeroKind[]) => (
    <HeroBar
      s={s}
      heroes={heroes}
      selected={overlay.current.selected}
      targeting={targeting}
      onSelect={k => {
        selectHero(k);
        if (phoneDock) closeHeroDrawer(true);
      }}
      onAbility={k => {
        triggerAbility(k);
        if (phoneDock) closeHeroDrawer(true);
      }}
      // The Ace's kill marks (ace.ts): repaint her, marks painted on or plain colours.
      onPaint={id => {
        if (!dispatch({ type: 'paint', id })) showToast(paintProblem(cur.current, 0, id) ?? 'Not now');
      }}
    />
  );
  // The centred banners (a hint, an incoming missile, low power). On a phone they head the dock, in
  // flow above the battle feed, so the two take separate lanes and never lie over each other.
  const banners = (
  <div className="fl-banners">
    {(placing || attackMode || targeting) && (
      <div className="fl-hint" data-testid="hint">
        {placing
          ? `Place the ${BUILDINGS[placing].name}: ${verb} open ground near your base. ${layout.touch ? 'Drag to look around.' : stopHint}`
          : targeting?.kind === 'ability'
            ? `${HERO_ABILITY[targeting.hero].name}: ${verb} an enemy structure for ${heroName(targeting.hero)}. ${stopHint}`
            : targeting?.kind === 'power'
              ? `${POWERS[targeting.power].name}: ${verb} the map to call it in. ${stopHint}`
              : targeting?.kind === 'paint'
                ? `Paint: ${verb} a point within ${PAINT_RANGE} tiles of the Commando. He must hold still. ${stopHint}`
              : `Attack-move: ${verb} where to go. Units fight anything they meet on the way.`}
      </div>
    )}
    {incoming && (
      <button
        type="button"
        className="fl-missile-warn"
        role="alert"
        data-testid="missile-warning"
        onClick={() => centreOn(incoming.toX, incoming.toY)}
        title="Jump to the target"
      >
        <strong>Enemy missile incoming</strong>
        <span>Impact in {Math.max(0, Math.ceil((incoming.hitAt - s.tick) / TICKS_PER_SECOND))}s. Move everything out of the red ring.</span>
      </button>
    )}
    {power.low && !ended && (
      <div className="fl-lowpower" role="status" data-testid="low-power">
        <strong>Low power</strong> {power.made}/{power.used}. Production at half speed, turrets slowed, radar down. Build a
        Generator.
      </div>
    )}
  </div>
  );
  const leave = () => {
    doSave();
    if (campaign) campaign.onLeave();
    else navigate('/');
  };

  return (
    <ConfirmContext.Provider value={setAsk}>
    <div style={shell} className="fl-shell">
      <header ref={barRef} className="fl-d-top" data-fit={barFit} data-compact={layout.compact ? '1' : '0'} data-touch={layout.touch ? '1' : '0'}>
        <button type="button" className="fl-d-btn fl-d-back" onClick={leave} data-testid="leave">
          <span aria-hidden="true">←</span> <span className="fl-d-btn-label">{campaign ? campaign.leaveLabel : 'Lobby'}</span>
        </button>
        {!layout.stacked && (
          <div className="fl-d-ident">
            <span className="fl-d-mark">FIRELINE</span>
            {!layout.compact && (
              <span className="fl-d-op" title={`${s.name} · ${online ? "One on one" : difficultyLabel(s)}`}>
                {s.name} · {online ? "One on one" : difficultyLabel(s)}
              </span>
            )}
          </div>
        )}
        <span className="fl-d-clock" title="Battle time">
          <span className="fl-d-clock-label" aria-hidden="true">
            T+
          </span>
          <span data-testid="clock">{clock}</span>
        </span>
        {!layout.stacked && <SideNames state={s} />}
        <span style={{ flex: 1 }} />
        {layout.compact ? (
          <>
            {online ? online.status : saveError && <span className="fl-d-save" data-state="error">Not saving</span>}
            {!online && pauseButton}
            {fullscreenInBar && (
              <div className="fl-d-group fl-d-view" role="group" aria-label="Display">
                <FullscreenToggle style={viewBtn} />
              </div>
            )}
            {menuButton}
          </>
        ) : (
          <>
            {online ? (
              <div className="fl-d-group" role="group" aria-label="Online battle">
                {online.status}
              </div>
            ) : (
              <>
                <div className="fl-d-group" role="group" aria-label="Saving">
                  {saveStatus}
                  {saveButton}
                </div>
                <div className="fl-d-group" role="group" aria-label="Battle clock">
                  <span className="fl-d-group-label" aria-hidden="true">Speed</span>
                  {speedButtons}
                  {pauseButton}
                </div>
              </>
            )}
            <div className="fl-d-group" role="group" aria-label="Sound">
              {soundControls}
            </div>
            <div className="fl-d-group" role="group" aria-label="Help">
              {tourButton}
              <button type="button" className="fl-d-btn fl-d-help" onClick={() => setHelp(true)} aria-label="Controls" title="Controls">
                ?
              </button>
            </div>
            {/* On a touch screen the display settings, set once and rarely touched, go in the Menu, so the
                rest of the row can be a finger's size and still fit at 1100px. */}
            {!layout.touch && (
              <div className="fl-d-group fl-d-view" role="group" aria-label="Display">
                {barFit === 0 && (
                  <>
                    <MotionToggle style={viewBtn} />
                    <SidesToggle style={viewBtn} />
                    <ThemeToggle style={viewBtn} />
                  </>
                )}
                <FullscreenToggle style={viewBtn} />
              </div>
            )}
            {(layout.touch || barFit > 0) && menuButton}
          </>
        )}
      </header>

      {menu && (barFit > 0 || layout.touch) && (
        <div style={menuScrim} onClick={() => setMenu(false)}>
          <div
            role="dialog"
            aria-label="Battle menu"
            className="fl-d-sheet"
            data-touch={layout.touch ? '1' : '0'}
            style={menuSheet}
            onClick={e => e.stopPropagation()}
            data-testid="menu"
          >
            <div style={{ fontSize: '0.85rem', color: UI.textSoft }}>
              {s.name} · {online ? "One on one" : difficultyLabel(s)}
            </div>
            <SideNames state={s} />
            {/* The full row already holds these. */}
            {layout.compact && (
              <>
                {!online && saveStatus}
                {!online && (
                  <div style={menuRow}>
                    <span style={menuLabel}>Speed</span>
                    {speedButtons}
                  </div>
                )}
                <div style={menuRow}>
                  <span style={menuLabel}>Sound</span>
                  {soundControls}
                </div>
              </>
            )}
            <div style={menuRow}>
              <span style={menuLabel}>Display</span>
              <ThemeToggle style={sheetViewBtn} />
              <MotionToggle style={sheetViewBtn} />
              <SidesToggle style={sheetViewBtn} />
              {!fullscreenInBar && <FullscreenToggle style={sheetViewBtn} />}
            </div>
            <div style={menuRow}>
              <span style={menuLabel}>Saves</span>
              <button type="button" className="fl-d-btn" style={touchBtn} data-testid="menu-save" onClick={openSaves}>
                Save and load
              </button>
            </div>
            <div style={{ ...menuRow, justifyContent: 'flex-end' }}>
              {/* round7:review begin. The review of the battle so far. */}
              <ReviewButton s={s} label="Review so far" style={touchBtn} />
              {/* round7:review end. */}
              {layout.compact && tourButton}
              {layout.compact && (
                <button
                  type="button"
                  className="fl-d-btn"
                  style={touchBtn}
                  onClick={() => {
                    setMenu(false);
                    setHelp(true);
                  }}
                >
                  Controls
                </button>
              )}
              <button type="button" className="fl-d-btn fl-d-primary" style={touchBtn} onClick={() => setMenu(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {saveError && <div style={errorStrip}>{saveError}</div>}

      {saveOpen && (
        <SaveLoadPanel
          s={s}
          cloud={cloud}
          lastSaved={lastSaved}
          saveError={saveError}
          saving={saving}
          files={files}
          onSaveNow={saveNow}
          onOpen={id => {
            doSave();
            setSaveOpen(false);
            navigate(`/game/${id}`);
          }}
          onClose={() => setSaveOpen(false)}
        />
      )}

      <div style={{ ...body, flexDirection: layout.stacked ? 'column' : 'row', flexWrap: 'nowrap' }}>
        <div
          ref={wrapRef}
          style={{
            position: 'relative',
            flex: 1,
            minWidth: 0,
            minHeight: layout.stacked ? 180 : 0,
            overflow: 'hidden',
            background: '#050707',
            // The build rail's width, so the quick bar and the battle feed sit clear of it.
            ...(railShown ? ({ '--fl-rail': `${RAIL_W}px` } as CSSProperties) : null),
          }}
        >
          <canvas
            ref={canvasRef}
            id="fl-battlefield"
            data-testid="battlefield"
            data-placing={placing ?? ''}
            data-placement={overlay.current.placement ? (overlay.current.placement.ok ? 'ok' : 'bad') : ''}
            data-placement-why={overlay.current.placement?.why ?? ''}
            style={{ display: 'block', cursor, touchAction: 'none' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={() => {
              mouse.current.inside = false;
              if (ringRef.current) ringRef.current.style.display = 'none';
            }}
            onContextMenu={e => e.preventDefault()}
            onWheel={onWheel}
          />
          {zones.map((z, i) => (
            <div
              key={i}
              ref={el => {
                zoneRefs.current[i] = el;
              }}
              className="fl-zone"
              data-done={z.done ? '1' : '0'}
              aria-hidden="true"
            >
              <span>{z.label}</span>
            </div>
          ))}
          {missiles.map(p => (
            <div
              key={p.id}
              ref={el => {
                if (el) missileRefs.current.set(p.id, el);
                else missileRefs.current.delete(p.id);
              }}
              className="fl-missile-mark"
              data-owner={p.owner}
              data-testid="missile-mark"
              aria-hidden="true"
            >
              <span>{Math.max(0, Math.ceil((p.hitAt - s.tick) / TICKS_PER_SECOND))}</span>
            </div>
          ))}
          <div ref={ringRef} className="fl-target-ring" aria-hidden="true" />
          {!phoneDock && banners}
          {alert && !ended && (
            <button type="button" className="fl-alert-chip" data-testid="alert-chip" data-kind={alert.kind} onClick={jumpToAlert}>
              <span className="fl-alert-dot" aria-hidden="true" />
              {alert.kind === 'base' ? 'Base under attack' : 'Hauler under attack'}
              <kbd>Space</kbd>
            </button>
          )}
          {toast && (
            <div key={toast.n} className="fl-toast" role="status" data-testid="toast" data-tone={toast.tone ?? 'bad'}>
              {toast.text}
            </div>
          )}
          {layout.touch && !ended && (
            // While placing or aiming, the one button goes to the corner: centred, it sat under the
            // ground near the base, and a phone's tap adjustment snapped taps meant for the map onto it.
            <div style={modal ? { ...commandBar, left: 'auto' } : commandBar} data-testid="command-bar">
              {modal ? (
                <button
                  type="button"
                  className="fl-cmd"
                  onClick={() => {
                    setPlacing(null);
                    setTargeting(null);
                  }}
                >
                  <CmdGlyph name="clear" />
                  {placing ? 'Stop placing' : 'Cancel'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="fl-cmd"
                    aria-pressed={boxMode}
                    data-testid="box-mode"
                    title="Then drag on the map to select the units inside the box"
                    onClick={() => setBoxMode(b => !b)}
                  >
                    <CmdGlyph name="box" />
                    Box
                  </button>
                  <button type="button" className="fl-cmd" id="fl-select-army" data-testid="select-army" onClick={selectArmy}>
                    <CmdGlyph name="army" />
                    Army
                  </button>
                  <button
                    type="button"
                    className="fl-cmd"
                    aria-pressed={attackMode}
                    data-testid="attack-move"
                    title="Attack-move: then tap where to go, and they fight anything met on the way"
                    disabled={!ownSelected}
                    onClick={() => setAttackMode(a => !a)}
                  >
                    <CmdGlyph name="attack" />
                    Attack
                  </button>
                  <button
                    type="button"
                    className="fl-cmd"
                    disabled={!ownSelected}
                    onClick={() => {
                      const ids = ownSelectedUnits().map(u => u.id);
                      if (ids.length) dispatch({ type: 'stop', ids });
                    }}
                  >
                    <CmdGlyph name="stop" />
                    Stop
                  </button>
                  <button
                    type="button"
                    className="fl-cmd"
                    disabled={overlay.current.selected.size === 0}
                    onClick={() => {
                      overlay.current.selected = new Set();
                      setAttackMode(false);
                      refresh();
                    }}
                  >
                    <CmdGlyph name="clear" />
                    Clear
                  </button>
                  <button type="button" className="fl-cmd" onClick={goHome}>
                    <CmdGlyph name="base" />
                    Base
                  </button>
                </>
              )}
            </div>
          )}
          {mission && !ended && !phoneDock && <ObjectivesPanel s={s} onLocate={centreOn} touch={layout.touch} />}
          {/* The battle feed and the bar row share one dock along the foot of the map, in flow: the
              feed always sits on the row's real height, so a row that wraps on a phone lifts the feed
              instead of covering its lowest lines. The row keeps a one-line minimum height, which is
              where the feed sat before, so a row that fits on one line changes nothing. */}
          <div
            className="fl-dock"
            style={barLift ? { bottom: 10 + barLift } : undefined}
            data-lifted={barLift ? '1' : undefined}
            data-phone={phoneDock ? '1' : undefined}
            data-testid="battle-dock"
          >
          {/* On a phone the objectives head the dock, in flow above the banners and the feed: they
              take their own lane at the top right and give way (scrolling inside) before the feed. */}
          {phoneDock && mission && !ended && <ObjectivesPanel s={s} onLocate={centreOn} phone />}
          {phoneDock && banners}
          <div
            className="fl-d-feed"
            style={{ maxWidth: layout.stacked ? 'calc((100% + 20px) * 0.9)' : 'min(calc((100% + 20px) * 0.6), 520px)' }}
            role="log"
            aria-live="polite"
            aria-label="Battle feed"
            data-testid="battle-feed"
          >
            {(layout.stacked || phoneDock ? recent.slice(0, 3) : recent).map(l => {
              const tone = l.tone ?? 'info';
              return (
                <div key={`${l.tick}-${l.text}`} data-tone={tone} data-age={feedAge(s.tick - l.tick)}>
                  <span className="fl-feed-ico" aria-hidden="true">
                    {FEED_GLYPH[tone] ?? FEED_GLYPH.info}
                  </span>
                  <span className="fl-feed-t">{battleTime(l.tick)}</span>
                  <span className="fl-feed-text">{l.text}</span>
                </div>
              );
            })}
          </div>
          {/* round6:B begin. Heroes in free play: the hero bar also shows in a skirmish with heroes on; B may
              change the two bars from here to "round6:B end". */}
          {phoneDock && (mission || planetBar || skirmishPowers) && !ended && (
            // A phone: one line. The Heroes button (its cards in a drawer above the strip), the powers
            // with short names, and the General's star; the drawer lies over the map and moves nothing.
            <div className="fl-barstrip-wrap">
              {drawerOpen && (
                <div
                  ref={heroDrawerRef}
                  id="fl-hero-drawer"
                  className="fl-hero-drawer"
                  role="dialog"
                  aria-modal="false"
                  aria-label="Heroes"
                  tabIndex={-1}
                  data-testid="hero-drawer"
                  onKeyDown={e => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      closeHeroDrawer(true);
                    }
                  }}
                >
                  <div className="fl-hero-drawer-head">
                    <span>Heroes</span>
                    <button type="button" className="fl-hero-drawer-close" data-testid="hero-drawer-close" onClick={() => closeHeroDrawer(true)}>
                      Close
                    </button>
                  </div>
                  {/* The fallen first: the red dot on the Heroes button is about them. */}
                  {freeHeroBar && <HeroRevive s={s} />}
                  {heroCards(stripHeroes)}
                  {!stripHeroes.length && !s.players[0].heroFallen && <p className="fl-hero-drawer-none">No hero stands. Recruit one at the Academy.</p>}
                </div>
              )}
              <div className="fl-cbar fl-barstrip" data-testid="bar-row">
                {showStripHeroes && (
                  <HeroesButton
                    ref={heroesButtonRef}
                    s={s}
                    heroes={stripHeroes}
                    open={drawerOpen}
                    targeting={targeting}
                    selected={overlay.current.selected}
                    onToggle={() => (drawerOpen ? closeHeroDrawer(false) : setHeroDrawer(true))}
                  />
                )}
                {skirmishPowers ? (
                  <SkirmishPowerBar s={s} targeting={targeting} onPower={choosePower} compact />
                ) : (
                  <PowerBar s={s} targeting={targeting} onPower={choosePower} compact />
                )}
                {skirmishPowers && <GeneralButton s={s} selected={overlay.current.selected} compact onPress={pressGeneral} onOrder={orderGeneral} onRank={rankGeneral} />}
                {skirmishPowers && <DoctrineTalentPicker s={s} dispatch={dispatch} compact />}
              </div>
            </div>
          )}
          {!phoneDock && mission && !ended && (
            <div className="fl-cbar" data-testid="bar-row">
              {heroCards(heroOrder())}
              <PowerBar s={s} targeting={targeting} onPower={choosePower} />
            </div>
          )}
          {!phoneDock && planetBar && (
            <div className="fl-cbar" data-testid="bar-row">
              {heroCards(heroOrder())}
              <PowerBar s={s} targeting={targeting} onPower={choosePower} />
            </div>
          )}
          {!phoneDock && skirmishPowers && (
            <div className="fl-cbar" data-testid="bar-row">
              {heroesInPlay(s) && (
                <>
                  {heroCards(skirmishHeroes(s))}
                  <HeroRevive s={s} />
                </>
              )}
              <SkirmishPowerBar s={s} targeting={targeting} onPower={choosePower} />
              {/* round6:integration. C's General button, in the same row as B's hero bar. */}
              <GeneralButton s={s} selected={overlay.current.selected} inline onPress={pressGeneral} onOrder={orderGeneral} onRank={rankGeneral} />
              {/* heroes:D2. The doctrine talent on offer (doctrineTalents.ts). */}
              <DoctrineTalentPicker s={s} dispatch={dispatch} />
            </div>
          )}
          {/* round6:B end. */}
          </div>
          {/* round6:C begin. Generals: the General's button (select, its aura, its replacement timer) goes below.
              Integration: it sits in the bar row above, beside the hero and power bars (fieldGenerals
              implies advanced tech, so that row is always there), so the three wrap together on a phone. */}
          {/* round6:C end. */}
          {railShown && (
            <BuildRail state={s} tab={tab} open={buildOpen} touch={layout.touch} onPick={pickRail}>
              <QuickBar state={s} dispatch={dispatch} placing={placing} setPlacing={choosePlacing} inRail />
            </BuildRail>
          )}
          {buildOpen && !help && !ended && (
            <BuildWindow
              key={buildSide}
              state={s}
              tab={tab}
              setTab={setTab}
              group={group}
              setGroup={setGroup}
              dispatch={dispatch}
              placing={placing}
              setPlacing={choosePlacing}
              touch={layout.touch}
              sheet={sheet}
              side={buildSide}
              opening={buildSide === 'right' ? techOpening : null}
              onLocate={centreOn}
              onClose={() => {
                reopenAfterPlacing.current = false;
                setBuildOpen(false);
                setTechOpening(null);
              }}
            />
          )}
          {!help && !ended && !layout.touch && !railShown && <QuickBar state={s} dispatch={dispatch} placing={placing} setPlacing={choosePlacing} />}
          {/* round7:pause begin. A tactical pause: the battle holds but the map stays live, so
              orders, selections, queues and placements can be given while time stands still. A
              banner, not a scrim, so nothing on the battlefield is covered. */}
          {paused && !help && !ended && !saveOpen && (
            <div style={pauseBanner}>
              <div className="fl-d-card fl-d-paused" role="status" aria-label="Paused" style={pauseCard}>
                <span className="fl-d-glyph fl-d-paused-glyph" data-glyph="pause" aria-hidden="true" />
                <div>
                  <h2 className="fl-d-card-title" style={{ margin: 0 }}>Paused</h2>
                  <p className="fl-d-card-sub" style={{ margin: 0 }}>
                    Time is holding and your progress is saved. Orders, queues and placements still work: plan, then resume.
                  </p>
                </div>
                <button type="button" className="fl-d-btn fl-d-primary" onClick={() => setPaused(false)}>
                  Resume <kbd>P</kbd>
                </button>
                {/* round7:review begin. The review of the battle so far. */}
                <ReviewButton s={s} label="Review so far" />
                {/* round7:review end. */}
                <button type="button" className="fl-d-btn" onClick={openSaves} data-testid="paused-save">
                  Save and load
                </button>
              </div>
            </div>
          )}
          {/* round7:pause end */}
          {grandOpen && !help && !ended && (
            <div style={scrim} onClick={() => setGrandOpen(false)}>
              <GrandPanel state={s} dispatch={dispatch} onClose={() => setGrandOpen(false)} />
            </div>
          )}
          {help && (
            <div style={scrim} onClick={() => setHelp(false)}>
              <div className="fl-d-card fl-d-help-card fl-scroll" role="dialog" aria-label="Controls" onClick={e => e.stopPropagation()}>
                <header className="fl-d-card-head">
                  <h2 className="fl-d-card-title">Controls</h2>
                  <button type="button" className="fl-d-btn" onClick={() => setHelp(false)}>
                    Close
                  </button>
                </header>
                <Controls campaign={!!mission} touch={layout.touch} />
                {!layout.touch && <KeyBindingsPanel />}
              </div>
            </div>
          )}
          {campaign?.endWhen === 'winner'
            ? s.winner !== null && campaign.renderEnd(s)
            : mission && campaign
              ? mission.result
                ? campaign.renderEnd(s)
                : null
              : s.winner !== null && <EndCard state={s} onLobby={() => navigate('/')} onReplay={!replay && canReplay(s) ? () => navigate(`/replay/${s.id}`) : undefined} />}
          {replay && (
            <div className="fl-replay-banner" role="status" data-testid="replay-banner">
              <span>
                Replay · {battleTime(s.tick)} of {battleTime(replay.endTick)}
                {s.tick >= replay.endTick && s.winner === null ? ' · end of the recording' : ''}
              </span>
              <button type="button" className="fl-d-btn" onClick={() => navigate(`/game/${replay.id}`)}>
                Leave the replay
              </button>
            </div>
          )}
        </div>

        {tourOpen && (
          <GuidedTour
            key={tourRun}
            view={{ s, selected: [...overlay.current.selected], placing, tab, group, touch: layout.touch, buildOpen: buildOpen && !help && !ended, sheet, grandOpen }}
            onFinish={() => setTourOpen(false)}
            hidden={paused || help || menu || saveOpen || ended || grandOpen}
          />
        )}

        {/* The right bar (fireline-heroes-design.md section 6): a fixed column that never scrolls. */}
        <RightBar
          form={layout.stacked ? 'stacked' : layout.short ? 'short' : 'column'}
          style={
            layout.stacked
              ? { ...sidebar, width: '100%', flex: '0 0 44%', height: '44%', borderLeft: 'none', borderTop: `1px solid ${UI.ruleStrong}`, padding: 8 }
              : layout.short
                ? { ...sidebar, width: SHORT_BAR_W, flex: `0 0 ${SHORT_BAR_W}px`, padding: 8 }
                : sidebar
          }
          state={s}
          touch={layout.touch}
          selected={overlay.current.selected}
          dispatch={dispatch}
          onSelect={replaceSelection}
          onCentre={centreOn}
          tab={tabsFor(s).includes(tab) ? tab : 'building'}
          group={group}
          placing={placing}
          setPlacing={choosePlacing}
          buildOpen={buildOpen && buildSide === 'left'}
          techOpen={buildOpen && buildSide === 'right'}
          onToggleBuild={toggleBuild}
          onOpenTech={openTech}
          onOpenTab={t => {
            setBuildSide('left');
            setTechOpening(null);
            setTab(t);
            setBuildOpen(true);
          }}
          onOpenGrand={() => {
            // The build window lies above everything else; it would cover the panel.
            reopenAfterPlacing.current = false;
            setBuildOpen(false);
            setGrandOpen(true);
          }}
          minimap={<Minimap state={s} vis={vis} online={uplinkOnline} cam={cam.current} onJump={centreOn} alerts={alerts.current} selected={overlay.current.selected} />}
        />
      </div>
      {ask && <ConfirmDialog ask={ask} onClose={closeAsk} />}
    </div>
    </ConfirmContext.Provider>
  );
}

/** Places on the map an objective sends the player to, for the rings drawn over the battlefield. */
function missionZones(s: GameState): { x: number; y: number; r: number; label: string; done: boolean }[] {
  const out: { x: number; y: number; r: number; label: string; done: boolean }[] = [];
  for (const o of s.mission?.objectives ?? []) {
    const sp = o.spec;
    if (sp.kind === 'reach') out.push({ x: sp.x, y: sp.y, r: sp.r, label: sp.who === 'any' ? 'Rendezvous' : 'Extraction', done: o.done });
    else if (sp.kind === 'holdZone') out.push({ x: sp.x, y: sp.y, r: sp.r, label: 'Hold', done: o.done });
    else if (sp.kind === 'escort') out.push({ x: sp.x, y: sp.y, r: sp.r, label: 'Convoy', done: o.done });
  }
  return out;
}

function clampCam(c: Camera, s: GameState) {
  const MAP_W = s.mapW;
  const MAP_H = s.mapH;
  const vw = c.w / c.zoom;
  const vh = c.h / c.zoom;
  // Room to scroll past the edge, so a structure in a corner can be brought out from under the
  // objectives panel, the hero bar or the alerts (a 64px margin left a corner uplink unclickable).
  const m = Math.max(64, Math.min(vw, vh) * 0.4);
  c.x = Math.max(-m, Math.min(MAP_W * TILE - vw + m, c.x));
  c.y = Math.max(-m, Math.min(MAP_H * TILE - vh + m, c.y));
  if (vw > MAP_W * TILE + 2 * m) c.x = (MAP_W * TILE - vw) / 2;
  if (vh > MAP_H * TILE + 2 * m) c.y = (MAP_H * TILE - vh) / 2;
}

/** The key table. Campaign keys are listed in a campaign battle and on How to play. */
export function Controls({ campaign = false, skirmish = !campaign, touch = false }: { campaign?: boolean; skirmish?: boolean; touch?: boolean }) {
  const mouseRows: [string, string][] = [
    ['Left-click / drag', 'Select a unit or structure; drag a box to select a group'],
    ['Double-click', 'Select every unit of that kind on screen'],
    ['Right-click', 'Move, attack, harvest, or set a rally point for a selected producer'],
    ['A then click', 'Attack-move: go there, fighting anything met on the way'],
    ['Shift + right-click', 'Queue another order after the current one (waypoints, up to 12)'],
    ['Stance buttons', 'Aggressive chases anything in sight; Guard (default) holds and returns fire; Hold fire never shoots unordered'],
    ['S', 'Stop'],
    ['Ctrl + 1–9', 'Make a group; press the number to select it, twice to jump to it'],
    ['` (backquote) or Build', 'Open or close the build window: every structure, unit and upgrade, laid out by what each needs'],
    ['Q W E R T Y', 'Build or train the first to sixth item in the list the Build button names, window open or closed (the letter is on each button)'],
    [
      'U I J K L B N D ;',
      'With advanced tech: the seventh to fifteenth item in that list (; is the semicolon key). Structures past the fifteenth (the Fortress, the Naval Yard and, with heroes on, the Command Academy) have no key: click them in the build window',
    ],
    ['Shift + click or key', 'Queue five infantry or vehicles at once'],
    ['Tab', 'Next build list: Structures, Infantry, Vehicles, then Air and Research when you have them (Shift + Tab goes back)'],
    ['V', "The tech tree, docked on the right on the advisor's suggestion; the Tech tree button at the top of the right bar lights and names what is new (where a fourth hero stands, V selects him instead)"],
    ['Production strip', 'Under the Build button: click an item to cancel the last one queued; click a ready structure to place it'],
    ['G', 'Toggle repair on the selected structure; with the Commando alone selected, Paint (then click the point)'],
    // round6:B begin. Heroes in free play: the Z X C V row for a skirmish with heroes on.
    ...(skirmish
      ? ([
          [
            'Z X C V, F (heroes on)',
            "Skirmish with heroes on: select hero 1 to 4 in the hero bar, twice to jump to it; F uses the hero's ability when that hero alone is selected",
          ],
        ] as [string, string][])
      : []),
    // round6:B end.
    // round6:C begin. Generals: the 0 row.
    ...(skirmish ? ([['0', 'Skirmish with Generals on: select your General; twice to jump to it']] as [string, string][]) : []),
    // round6:C end.
    // round6:D begin. Formations and squads: the period row.
    ['. (period)', 'Formation for the selected units: line, column, wedge, box, then none (Shift + . goes back). Moving exactly those units keeps it'],
    // round6:D end.
    ['F', "Skirmish: the selection's own command when it has one, such as Deploy (the key shows on its button)"],
    ['Arrows / screen edge', 'Scroll; middle-drag to pan; wheel to zoom'],
    ['H', 'Jump to your Command Yard'],
    ['Space', 'Jump to the last combat alert (pinged on the minimap)'],
    ['P', 'Pause'],
    ['Ctrl + S', 'Save now (Save in the header also saves a copy or opens another battle)'],
    ['M', 'Sound on or off'],
    ['O', 'Hide or show the mission objectives (campaign)'],
    ['Esc', 'Close the build window; otherwise cancel placement, attack-move or aiming; clear selection'],
    ['Fullscreen button', 'Fill the whole screen with the battle; Esc leaves fullscreen'],
  ];
  const touchRows: [string, string][] = [
    ['Tap', 'Select one of your units or structures'],
    ['Tap with units selected', 'Move to open ground, attack an enemy, harvest ore, or unload at a refinery'],
    ['Double-tap a unit', 'Select every unit of that kind on screen'],
    ['Box, then drag', 'Select the units inside the box'],
    ['Army', 'Select every fighting unit you own'],
    ['Attack, then tap', 'Attack-move: go there, fighting anything met on the way'],
    ['Barracks or Factory, then tap', 'Set where new units gather'],
    ['Stance buttons', 'Aggressive chases anything in sight; Guard (default) holds and returns fire; Hold fire never shoots unordered'],
    ['Drag / pinch', 'Look around / zoom'],
    ['Minimap', 'Tap to jump there, once a Comms Uplink is powered'],
    ['Build', 'Open the build window; × at its top closes it'],
    ['Long press a build button', 'Its numbers: cost, health, weapon, what it needs'],
    ['× on a build button', 'Cancel it for a full refund'],
    ['Production strip', 'Under Build: tap an item to open its list, its × to cancel the last one queued, a ready structure to place it'],
    ['Base', 'Jump to your Command Yard'],
    // round6:integration. Formations and control groups on touch (workstream D's buttons).
    ['Line, Column, Wedge, Box', 'In the selection panel: the selected units form up and keep it on the move; None breaks it up'],
    ['Group chips, + Group', 'Under the formation buttons: + Group makes the selection a group; tap a chip to select it, twice to jump to it'],
  ];
  const rows = touch ? touchRows : mouseRows;
  const campaignRows: [string, string][] = touch
    ? [
        ['Hero bar', 'Campaign: tap a hero to select it, twice to jump to it; tap its ability, then an enemy structure if it needs one'],
        ['Power button, then tap', 'Campaign: call a support power (Recon sweep, Artillery barrage, Reinforcements) on that spot'],
      ]
    : [
    ['Z X C V', 'Campaign: select hero 1 to 4 in the hero bar; twice to jump to it'],
    ['F', "Campaign: the selected hero's ability (Infiltrate and Capture then want a click on an enemy structure; the Commando's Detonate goes at once)"],
    ['Power button, then click', 'Campaign: call a support power (Recon sweep, Artillery barrage, Reinforcements) on that spot'],
      ];
  const skirmishRows: [string, string][] = [
    [
      touch ? 'Skirmish power, then tap' : 'Skirmish power, then click',
      'Advanced tech: a Comms Uplink grants a Recon sweep, a Tech Centre an Artillery barrage, a Strike Command a Missile strike',
    ],
  ];
  return (
    <table className="fl-d-keys">
      <tbody>
        {[...rows, ...(campaign ? campaignRows : []), ...(skirmish ? skirmishRows : [])].map(([k, v], i) => (
          <tr key={`${i}-${k}`}>
            <th scope="row">{k}</th>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** True while a side still has a structure standing. */
const standingSide = (state: GameState, o: number) => state.buildings.some(b => b.owner === o && isStructure(b));

/**
 * The computer sides of a battle of three or four, each named in its colour, allies marked, and a
 * side that is out struck through. Nothing in a two-sided battle.
 */
function SideNames({ state }: { state: GameState }) {
  if (state.players.length <= 2) return null;
  return (
    <span className="fl-d-sides" style={{ minWidth: (state.players.length - 1) * 64 - 8 }} data-testid="side-names">
      {sidesOf(state)
        .filter(o => o !== 0)
        .map(o => {
          const out = !standingSide(state, o);
          return (
            <span
              key={o}
              style={{ color: UI.side[o], fontWeight: 600, whiteSpace: 'nowrap', textDecoration: out ? 'line-through' : undefined, opacity: out ? 0.6 : 1 }}
              title={`${state.players[o].name}: ${isAlly(state, 0, o) ? 'your ally' : 'enemy'}${out ? ', out of the battle' : ''}`}
            >
              {state.players[o].name}
              <span style={{ color: UI.textFaint, fontWeight: 400 }}> {isAlly(state, 0, o) ? '(ally)' : ''}</span>
            </span>
          );
        })}
    </span>
  );
}

/** Names joined as "A", "A and B" or "A, B and C". */
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * Who won, for a battle of three or four sides: the winning team by name, or in a free-for-all the
 * player alone (a victory) or the sides still standing when the player fell (a defeat).
 */
function winningLine(state: GameState): string | null {
  if (state.players.length <= 2 || state.winner === null) return null;
  const names = (os: number[]) => andList(os.map(o => (o === 0 ? 'you' : state.players[o].name)));
  const team = sidesOf(state).filter(o => isAlly(state, o, state.winner!));
  if (team.length > 1) return `Winning team: ${names(team)}.`;
  if (state.winner === 0) return 'You are the last side standing.';
  const left = sidesOf(state).filter(o => o !== 0 && standingSide(state, o));
  return left.length ? `Still standing: ${names(left)}.` : null;
}

/** A feed line's age, for its fade in CSS: just in, a few seconds old, or old (still readable). */
function feedAge(ticks: number): 'new' | 'mid' | 'old' {
  return ticks < 3 * TICKS_PER_SECOND ? 'new' : ticks < 20 * TICKS_PER_SECOND ? 'mid' : 'old';
}

const FEED_GLYPH: Record<string, string> = { good: '▲', bad: '▼', info: '•' };

/** Battle time as the top bar shows it, m:ss. */
function battleTime(tick: number): string {
  const secs = Math.floor(tick / TICKS_PER_SECOND);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

/** "36 seconds", "1 minute 5 seconds", "12 minutes" for the end card's sentence. */
function spokenDuration(secs: number): string {
  const m = Math.floor(secs / 60);
  const r = secs % 60;
  const sec = `${r} ${r === 1 ? 'second' : 'seconds'}`;
  if (!m) return sec;
  const min = `${m} ${m === 1 ? 'minute' : 'minutes'}`;
  return r ? `${min} ${sec}` : min;
}

/** How long the end card's figures take to count up, at full pace (motion.ts scales it). */
const END_COUNT_MS = 1100;
/** Each row of the table starts this fraction of the run after the one above it. */
const END_ROW_STAGGER = 0.08;

/**
 * Raw progress, 0 to 1, of the end card's count-up: run once, on its own frame loop, and ended at
 * once (1) when motion is off. Every figure it scales lands on its exact value at 1.
 */
function useEndProgress(): number {
  const pace = usePace();
  const [t, setT] = useState(() => (paced(END_COUNT_MS, pace) <= 0 ? 1 : 0));
  useEffect(() => {
    const dur = paced(END_COUNT_MS, pace);
    if (dur <= 0) {
      setT(1);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      setT(k);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // Run once: a pace change mid-count only matters for the first second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return t;
}

/** A row's share of the count-up, eased, starting a little after the row above. */
function rowShare(t: number, i: number): number {
  return easeOut(Math.max(0, Math.min(1, (t - i * END_ROW_STAGGER) / (1 - 4 * END_ROW_STAGGER))));
}

function EndCard({ state, onLobby, onReplay }: { state: GameState; onLobby: () => void; onReplay?: () => void }) {
  const t = useEndProgress();
  const won = wonBy(state, 0);
  const secs = Math.floor(state.tick / TICKS_PER_SECOND);
  // One column per side: You and Enemy in a two-sided battle, each side by name with more.
  const two = state.players.length === 2;
  const cols = sidesOf(state).map(o => ({
    o,
    label: o === 0 ? 'You' : two ? 'Enemy' : state.players[o].name,
    colour: two ? (o === 0 ? UI.team : UI.enemy) : UI.side[o],
  }));
  const stat = (k: keyof GameState['players'][number]['stats']) => state.players.map(p => p.stats[k]);
  // The third field: true when fewer is better (the side with the fewest losses leads that row).
  const rows: [string, number[], boolean][] = [
    ['Structures built', stat('built'), false],
    ['Units trained', stat('trained'), false],
    ['Enemy destroyed', stat('killed'), false],
    ['Losses', stat('lost'), true],
    ['Credits harvested', stat('harvested'), false],
  ];
  const line = winningLine(state);
  const mine = state.players[0].stats;
  const ratio = mine.killed / Math.max(1, mine.lost);
  const head = rowShare(t, 0);
  const heads: [string, string, string][] = [
    ['Battle time', battleTime(Math.round(state.tick * head)), 'time'],
    ['Kills per loss', (Math.round(ratio * head * 10) / 10).toFixed(1), 'ratio'],
    ['Credits harvested', Math.round(Math.floor(mine.harvested) * head).toLocaleString('en-GB'), 'credits'],
  ];
  return (
    <div style={scrim} className="fl-d-end-scrim">
      <div className="fl-d-end" role="dialog" aria-label={won ? 'Victory' : 'Defeat'} data-won={won ? '1' : '0'} data-testid="end-card" data-status={statusOf(state)}>
        <div className="fl-d-end-band">
          <p className="fl-d-end-eyebrow">
            {state.name} · {difficultyLabel(state)}
          </p>
          <h2 className="fl-d-end-title">{state.survival ? 'THE LINE HAS FALLEN' : won ? 'VICTORY' : 'DEFEAT'}</h2>
          {state.survival ? (
            <p className="fl-d-end-sub" data-testid="survival-result">
              Held {survivalTime(state.survival.endedAt ?? state.tick)} and broke {state.survival.held} of {state.survival.wave} wave{state.survival.wave === 1 ? '' : 's'}. Score{' '}
              {survivalScore(state).toLocaleString('en-GB')}.
            </p>
          ) : (
          <p className="fl-d-end-sub">
            {won ? (two ? 'The Ashen Combine has been driven from the field' : 'Every enemy has been driven from the field') : 'Your last structure has fallen'} after{' '}
            {spokenDuration(secs)}.
          </p>
          )}
          {line && (
            <p className="fl-d-end-team" data-testid="winning-team">
              {line}
            </p>
          )}
        </div>
        <div className="fl-d-end-body">
          <div className="fl-d-end-heads" data-testid="end-headlines">
            {heads.map(([label, value, key]) => (
              <div key={key} className="fl-d-end-head" data-key={key}>
                <span className="fl-d-end-head-val">{value}</span>
                <span className="fl-d-end-head-label">{label}</span>
              </div>
            ))}
          </div>
          <h3 className="fl-d-sect">After-action report</h3>
          <table className="fl-d-end-stats">
            <thead>
              <tr>
                <th scope="col">
                  <span className="fl-d-visually-hidden">Measure</span>
                </th>
                {cols.map(c => (
                  <th key={c.o} scope="col" style={{ color: c.colour }}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([l, vals, fewer], i) => {
                const shown = cols.map(c => Math.floor(vals[c.o] ?? 0));
                const top = Math.max(1, ...shown);
                const empty = shown.every(v => v === 0);
                const best = fewer ? Math.min(...shown) : Math.max(...shown);
                const leads = !empty && shown.filter(v => v === best).length === 1;
                const k = rowShare(t, i);
                return (
                  <tr key={l} data-empty={empty ? '1' : undefined}>
                    <th scope="row">{l}</th>
                    {cols.map((c, ci) => {
                      const v = shown[ci];
                      const lead = leads && v === best;
                      return (
                        <td key={c.o} data-lead={lead ? '1' : undefined} style={lead ? ({ '--d-col': c.colour } as CSSProperties) : undefined}>
                          <span className="fl-d-end-val">
                            {lead && (
                              <span className="fl-d-end-chev" aria-hidden="true">
                                ▸
                              </span>
                            )}
                            {Math.round(v * k).toLocaleString('en-GB')}
                          </span>
                          {!empty && (
                            <span className="fl-d-end-bar" aria-hidden="true">
                              <span style={{ width: `${((v / top) * 100 * k).toFixed(1)}%`, background: c.colour }} />
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="fl-d-end-foot">
          {/* round7:review begin. The after-action review. */}
          <ReviewButton s={state} />
          {/* round7:review end. */}
          {onReplay && (
            <button type="button" className="fl-d-btn" onClick={onReplay} data-testid="watch-replay">
              Watch the replay
            </button>
          )}
          <button type="button" className="fl-d-btn fl-d-primary" onClick={onLobby} autoFocus>
            Back to the lobby
          </button>
        </div>
      </div>
    </div>
  );
}

const shell: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  background: UI.ground,
  color: UI.text,
  fontFamily: FONT.body,
  // overflow: in styles.css (.fl-shell), where it can fall back from clip to hidden.
};

const body: CSSProperties = {
  flex: 1,
  display: 'flex',
  minHeight: 0,
  flexWrap: 'wrap',
};

/**
 * Width and padding only: the bar never scrolls (overflow hidden, its layout in .fl-d-side in
 * styles.css, fireline-heroes-design.md U1.2), and the console face is there too.
 */
const sidebar: CSSProperties = {
  width: 268,
  flex: '0 0 268px',
  height: '100%',
  overflow: 'hidden',
  padding: 10,
};
/** A phone on its side: the bar is wide enough for the radar beside credits, power and Build. */
const SHORT_BAR_W = 280;

/** Finger-sized: 40px tall, the smallest target that is reliable on a phone. */
const touchBtn: CSSProperties = { minHeight: 40, padding: '6px 12px', fontSize: '0.85rem' };

const commandBar: CSSProperties = {
  position: 'absolute',
  left: 6,
  right: 6,
  bottom: 6,
  display: 'flex',
  gap: 4,
  justifyContent: 'center',
};

/** The phone command bar's pictures: simple strokes in the button's own colour (styles.css .fl-cmd). */
const CMD_PATHS: Record<'box' | 'army' | 'attack' | 'stop' | 'clear' | 'base', string> = {
  box: 'M3 3h4M9 3h4M3 13h4M9 13h4M3 3v4M3 9v4M13 3v4M13 9v4',
  army: 'M5 6.5a2 2 0 1 0 0-.01M11 6.5a2 2 0 1 0 0-.01M1.5 13c.5-2.5 2-3.5 3.5-3.5S8 10.5 8.5 13M7.5 13c.5-2.5 2-3.5 3.5-3.5s3 1 3.5 3.5',
  attack: 'M8 2v4M8 10v4M2 8h4M10 8h4M8 4.5a3.5 3.5 0 1 0 .01 0',
  stop: 'M4 4h8v8H4z',
  clear: 'M4 4l8 8M12 4l-8 8',
  base: 'M2.5 8L8 3l5.5 5M4 7v6h8V7M6.5 13v-3.5h3V13',
};

function CmdGlyph({ name }: { name: keyof typeof CMD_PATHS }) {
  return (
    <svg className="fl-cmd-ico" viewBox="0 0 16 16" width={16} height={16} aria-hidden="true" focusable="false">
      <path d={CMD_PATHS[name]} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const menuScrim: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1500,
  background: UI.scrim,
  display: 'flex',
  justifyContent: 'flex-end',
  alignItems: 'flex-start',
  padding: 8,
};

const menuSheet: CSSProperties = {
  background: 'linear-gradient(180deg, var(--d-console-hi), var(--ui-panel) 90px)',
  border: '1px solid var(--d-btn-rule)',
  borderTop: `3px solid ${UI.accent}`,
  borderRadius: 8,
  padding: 14,
  width: 'min(360px, 100%)',
  // Taller than a phone on its side: it scrolls, or Close and the last rows would be out of reach.
  boxSizing: 'border-box',
  maxHeight: '100%',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  boxShadow: `0 10px 40px ${UI.shadow}`,
};

const menuRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };

const menuLabel: CSSProperties = { fontSize: '0.75rem', color: UI.textFaint, width: 52 };

export const chromeBtn: CSSProperties = {
  fontFamily: 'inherit',
  fontSize: '0.8rem',
  padding: '4px 10px',
  border: `1px solid ${UI.rule}`,
  background: UI.panelRaised,
  color: UI.text,
  borderRadius: 3,
  cursor: 'pointer',
};

const scrim: CSSProperties = {
  position: 'absolute',
  inset: 0,
  background: UI.scrim,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
};

// round7:pause begin
/** The tactical pause's banner: across the top of the battlefield, letting clicks through beside it. */
const pauseBanner: CSSProperties = {
  position: 'absolute',
  top: 12,
  left: 0,
  right: 0,
  display: 'flex',
  justifyContent: 'center',
  padding: '0 16px',
  pointerEvents: 'none',
};
const pauseCard: CSSProperties = {
  pointerEvents: 'auto',
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  textAlign: 'left',
  gap: 14,
  padding: '12px 18px',
  maxWidth: 680,
  width: 'auto',
};
// round7:pause end

const errorStrip: CSSProperties = {
  padding: '6px 12px',
  background: UI.tintBad,
  color: UI.bad,
  fontSize: '0.8rem',
  borderBottom: `1px solid ${UI.rule}`,
};

// round6:B begin. Heroes in free play (fireline-round6-design.md): the skirmish hero bar's order and
// the fallen heroes' recruit timers.
/** A skirmish's hero bar: side 0's heroes standing, in the campaign's order. */
function skirmishHeroes(s: GameState): HeroKind[] {
  return HERO_KINDS.filter(k => s.units.some(u => u.owner === 0 && u.kind === k && u.hp > 0 && !!u.hero));
}

/** Side 0's fallen heroes and when each may be recruited again (at half price). */
function HeroRevive({ s }: { s: GameState }) {
  const fallen = HERO_KINDS.filter(k => s.players[0].heroFallen?.[k]);
  if (!fallen.length) return null;
  return (
    <div className="fl-hero-revive" data-testid="hero-revive">
      {fallen.map(k => {
        const wait = reviveWait(s, 0, k);
        return (
          <span key={k} data-hero={k}>
            {UNITS[k].name}: {wait > 0 ? `recruit again in ${Math.ceil(wait / TICKS_PER_SECOND)}s` : 'ready to recruit, half price'}
          </span>
        );
      })}
    </div>
  );
}
// round6:B end.
