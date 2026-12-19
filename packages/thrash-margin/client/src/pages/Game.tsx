/**
 * The game screen: the board fills the window, a tabbed panel slides over it from the right when
 * wanted (a bottom sheet on a phone), and a top bar holds the treasury, actions left, undo and
 * End turn. The panel opens when a territory is picked or a tab is chosen, and closes on Esc, the
 * close button, or a click on open sea, so the map is the map until the player asks for more.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  CAMPAIGN_SCENARIOS, FACTION_COLORS, NEUTRAL, UNLIMITED_AP, atPeace, defenceOf, effectsOf, researchOf, explain, factionName,
  foodOf, goldOf, incomeOf, matOf, neighboursOf, presetConfig, terrainOf, troopsOf, visibleTo, type GameAction, type GameState,
  fxOf,
  WONDER_BY_ID,
} from 'shared/sim';
import Icon from '../components/Icon';
import LogPanel from '../components/LogPanel';
import MapView, { type MapFx, type MapMarks } from '../components/MapView';
import ReplayBanner from '../components/ReplayBanner';
import {
  Coach, DispatchModal, EndTurnConfirm, EventModal, HelpModal, LedgerModal, PassScreen, VictoryScreen, WaitingScreen, reportHasNews,
} from '../components/Modals';
import { AttackOrders, MoveOrders } from '../components/OrdersPanel';
import RealmPanel from '../components/RealmPanel';
import ResearchPanel from '../components/ResearchPanel';
import TerritoryPanel from '../components/TerritoryPanel';
import { Button, Chip } from '../components/ui';
import { battleOutcome, boardAt, deriveBeats, type Beat } from '../game/replay';
import { paced, signed, useCountUp, useFloats, usePace, useSkipOnInput, useSteps } from '../lib/motion';
import { marksFor, orderKind, previewAttack, suggestColumns, undoable } from '../game/plan';
import { useGameHybrid } from '../hooks/useGameHybrid';
import type { GameHook } from '../hooks/types';
import type { OnlineInfo } from '../hooks/useGameMatch';
import { MatchBar } from '../lib/MatchBar';
import { FONT, MAP, UI } from '../theme';
import ThemeToggle from '../components/ThemeToggle';
import MotionToggle from '../components/MotionToggle';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { LiveRegion } from '../lib/Kit';
import { SESSION_EXPIRED } from '../lib/api';
import { clearToken } from '../lib/token';
import GuidedTour, { hasSeenGuidedTour, planFirstTurn, type TourPlan } from '../components/GuidedTour';

type Tab = 'command' | 'realm' | 'research' | 'log';
type FloatKind = 'gold' | 'food' | 'mat' | 'influence' | 'pop';

/** An End turn being replayed on screen: the board before, the board after, and the beats between. */
interface Replay { id: number; before: GameState; after: GameState; beats: Beat[] }

/** Whether a hot-seat hand-over screen is due before the board may be shown. Never online: each player has their own screen. */
function passNeeded(state: GameState, readyFor: string | null, online: boolean): boolean {
  if (online) return false;
  const hotseat = state.config.hotseat && Object.values(state.factions).filter(x => x.human && !x.eliminated).length > 1;
  const me = state.activeFaction;
  return hotseat && state.status === 'active' && readyFor !== `${state.turn}-${me}` && (state.turn > 1 || me !== 1);
}

/** Where a game remembers the last dispatch dismissed (its turn key), so a reload does not repeat it. */
const dispatchKey = (gameId: string) => `tm_dispatch_seen_${gameId}`;
function readSeenDispatch(gameId: string | undefined): string | null {
  if (!gameId) return null;
  try { return localStorage.getItem(dispatchKey(gameId)); } catch { return null; }
}
/** A per-browser choice: stop warning about unspent actions at End turn (starvation still warns). */
const QUIET_AP_KEY = 'tm_end_turn_quiet_ap';
function readQuietAp(): boolean {
  try { return localStorage.getItem(QUIET_AP_KEY) === '1'; } catch { return false; }
}

/**
 * What ending the turn now would cost the active faction: troops lost to hunger at the coming
 * income (the engine's own rule: the deficit, halved and rounded up with Supply Lines, never more
 * troops than there are) and actions left unspent (none when actions are unlimited).
 */
function endTurnCosts(state: GameState): { starve: number; unspent: number } {
  const me = state.activeFaction;
  const f = state.factions[me];
  const after = f.resources.food + incomeOf(state, me).foodNet;
  let starve = 0;
  if (after < 0) {
    starve = -after;
    if (effectsOf(fxOf(f)).starveHalf) starve = Math.ceil(starve / 2);
    starve = Math.min(starve, troopsOf(state, me));
  }
  const unspent = state.actionsLeft >= UNLIMITED_AP ? 0 : Math.max(0, state.actionsLeft);
  return { starve, unspent };
}

/**
 * Keyed on the game id so moving to another game (the campaign's next act) starts from a clean
 * screen: no undo history, selection or dismissed dialogs carried over from the last game.
 */
export default function GameRoute() {
  const { id } = useParams<{ id: string }>();
  return <SavedGame key={id} id={id} />;
}

function SavedGame({ id }: { id: string | undefined }) {
  const game = useGameHybrid();
  return <GameScreen id={id} game={game} />;
}

/**
 * The game screen, for a saved game or an online match (pages/Match.tsx). Online, `online` names
 * the faction this browser plays: the screen shows a waiting card on the other player's turn, and
 * leaves out what only makes sense on one screen (undo, the hand-over, the guided turn, rematch).
 */
export function GameScreen({ id, game, online = null }: { id: string | undefined; game: GameHook; online?: OnlineInfo | null }) {
  const nav = useNavigate();
  const { state, loadGame } = game;

  const [selected, setSelected] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [columns, setColumns] = useState<Map<number, number>>(new Map());
  const [tab, setTab] = useState<Tab>('command');
  const [undoStack, setUndoStack] = useState<GameState[]>([]);
  const [modal, setModal] = useState<'ledger' | 'help' | null>(null);
  const [seenDispatch, setSeenDispatch] = useState<string | null>(() => readSeenDispatch(id));
  const [endConfirm, setEndConfirm] = useState<{ starve: number; unspent: number } | null>(null);
  const [quietAp, setQuietAp] = useState(readQuietAp);
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [hover, setHover] = useState<{ id: number; x: number; y: number } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const layout = usePanelLayout();
  const [flash, setFlash] = useState<Set<number>>(new Set());
  const [endHidden, setEndHidden] = useState(false);
  const prevOwners = useRef<number[] | null>(null);

  // Motion (presentation only: the state above is always final and already saved).
  const pace = usePace();
  const [replay, setReplay] = useState<Replay | null>(null);
  const replayRef = useRef<Replay | null>(null);
  const [battle, setBattle] = useState<MapFx | null>(null);
  // One float list per resource chip. Kept for 1.6s: the CSS float runs 1.1s, and a second marker
  // on the same chip (food: harvest, then upkeep) starts 120ms after the first.
  const goldFloats = useFloats(1600);
  const foodFloats = useFloats(1600);
  const matFloats = useFloats(1600);
  const influenceFloats = useFloats(1600);
  const popFloats = useFloats(1600);
  const floats: Record<FloatKind, ReturnType<typeof useFloats>> = { gold: goldFloats, food: foodFloats, mat: matFloats, influence: influenceFloats, pop: popFloats };
  const floatsRef = useRef(floats);
  floatsRef.current = floats;
  /** Float a resource change up from its chip ("+12", "−3 upkeep"), green for a gain, red for a cost. */
  const floatOn = useCallback((k: FloatKind, amount: number, note?: string) => {
    if (amount) floatsRef.current[k].push(signed(amount) + (note ? ` ${note}` : ''), amount >= 0 ? UI.good : UI.bad);
  }, []);
  const fxSeq = useRef(0);
  /**
   * The guided turn, once started. Latched in state rather than recomputed per render: the plan
   * names a particular neighbour and a particular building, chosen from the board as it stood
   * when the run opened, and one that re-picked itself every render would rewrite the steps under
   * the player's feet the moment anything changed.
   */
  const [tourPlan, setTourPlan] = useState<TourPlan | null>(null);
  /** Whether the once-per-browser offer has already been considered for this campaign. */
  const [tourOffered, setTourOffered] = useState(false);
  /** The territory the guided turn is pointing at, so a phone's map pans to it. */
  const [tourFocus, setTourFocus] = useState<number | null>(null);

  useEffect(() => { if (id) void loadGame(id); }, [id, loadGame]);
  // Keys must not reach a board the player cannot see (hot seat hand-over, the dispatch, the end).
  const keysBlocked = useRef(false);

  // Territories that changed hands since the last render flash once.
  useEffect(() => {
    if (!state) return;
    const owners = state.nodes.map(n => n.owner);
    const prev = prevOwners.current;
    prevOwners.current = owners;
    if (!prev || prev.length !== owners.length) return;
    // An End turn about to be replayed flashes each territory on its own beat instead.
    if (replayRef.current?.after === state && replayRef.current.beats.length) return;
    const changed = new Set(owners.map((o, i) => (o !== prev[i] ? i : -1)).filter(i => i >= 0));
    if (!changed.size) return;
    setFlash(changed);
    const t = window.setTimeout(() => setFlash(new Set()), 1100);
    return () => window.clearTimeout(t);
  }, [state]);

  // Battle effects clear themselves once their animation has run (chip floats remove themselves).
  useEffect(() => {
    if (!battle) return;
    const t = window.setTimeout(() => setBattle(null), Math.max(200, paced(1300)));
    return () => window.clearTimeout(t);
  }, [battle]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // The chronicle, read aloud: each change to the log announces its new entries (oldest first) in a
  // polite live region, so a screen reader hears what the AI turns and the player's own orders did
  // without opening the Chronicle tab. Nothing is announced for the log the game loaded with.
  const [news, setNews] = useState('');
  const logTop = useRef<GameState['log'][number] | null | undefined>(undefined);
  useEffect(() => {
    if (!state) return;
    const log = state.log;
    const prev = logTop.current;
    logTop.current = log[0] ?? null;
    if (prev === undefined || log[0] === prev) return;
    const at = prev === null ? log.length : log.indexOf(prev);
    const fresh = log.slice(0, at < 0 ? Math.min(log.length, 6) : at).slice(0, 6).reverse();
    if (fresh.length) setNews(fresh.map(l => l.message).join(' '));
  }, [state]);

  // Offer the guided turn unasked on a campaign that has not moved yet, the first time this
  // browser sees one. Every hook lives above the early return further down; one placed after it
  // renders conditionally, which typechecks and then blanks the screen.
  useEffect(() => {
    if (tourOffered || !state || online) return;
    if (state.status !== 'active' || state.turn > 1) return;
    setTourOffered(true);
    if (hasSeenGuidedTour()) return;
    const plan = planFirstTurn(state);
    if (plan) setTourPlan(plan);
  }, [state, tourOffered, online]);

  const visible = useMemo(() => (state ? visibleTo(state, state.activeFaction) : new Set<number>()), [state]);

  const clear = useCallback(() => { setSelected(null); setTarget(null); setColumns(new Map()); }, []);

  const act = useCallback((action: GameAction) => {
    if (!state) return;
    const why = explain(state, action);
    const before = state;
    const next = game.dispatch(action);
    if (!next) { setToast(why ?? 'That cannot be done right now.'); return; }
    if (!online && action.type !== 'END_TURN' && undoable(action, before, next)) setUndoStack(s => [...s, before].slice(-20));
    else setUndoStack([]);
    if (action.type === 'ATTACK' || action.type === 'MOVE' || action.type === 'ANNEX') {
      setTarget(null);
      setColumns(new Map());
      const sel = selected !== null ? next.nodes[selected] : null;
      if (!sel || sel.owner !== next.activeFaction) setSelected(null);
    }
    if (action.type === 'END_TURN') { clear(); setTab('command'); }

    // Motion: replay the AI turns, show what a battle cost, float resource changes. Never with
    // motion off, so that setting leaves the game exactly as it always was.
    if (paced(1000) <= 0) return;
    const me = before.activeFaction;
    const id = ++fxSeq.current;
    if (action.type === 'END_TURN') {
      const beats = deriveBeats(before, next, me);
      const rp = beats.length ? { id, before, after: next, beats } : null;
      replayRef.current = rp;
      setReplay(rp);
      const inc = next.reports[me]?.income;
      // Income and upkeep land on the same faction's chips; in hot seat the bar now shows another.
      if (inc && next.activeFaction === me) {
        floatOn('gold', inc.gold);
        floatOn('food', inc.food);
        floatOn('food', -inc.upkeep, 'upkeep');
        floatOn('mat', inc.mat);
        floatOn('influence', inc.influence);
        floatOn('pop', inc.population);
      }
      return;
    }
    // Anything else the player does: float what it cost or earned.
    const a = before.factions[me].resources, b = next.factions[me].resources;
    const diff: Array<[FloatKind, number]> = [['gold', b.gold - a.gold], ['food', b.food - a.food], ['mat', b.mat - a.mat], ['influence', b.influence - a.influence], ['pop', b.population - a.population]];
    for (const [k, d] of diff) floatOn(k, d);
    if (action.type === 'ATTACK') {
      const o = battleOutcome(before, next, action);
      const fx: MapFx = { key: id, nodes: new Map([[action.toId, o.captured ? 'pop' : 'shake']]), floats: [] };
      // Green: what the defender lost. Red: what the assault cost you (at the source if it failed).
      if (o.defenderLoss) fx.floats.push({ node: action.toId, text: signed(-o.defenderLoss), tone: 'good', dx: o.captured && o.attackerLoss ? -12 : 0 });
      if (o.attackerLoss) fx.floats.push({ node: o.captured ? action.toId : action.fromId, text: signed(-o.attackerLoss), tone: 'bad', dx: o.captured && o.defenderLoss ? 12 : 0 });
      setBattle(fx);
    }
  }, [state, game, selected, clear, floatOn, online]);

  const undo = useCallback(() => {
    if (!undoStack.length || state?.status !== 'active') return;
    game.restore(undoStack[undoStack.length - 1]);
    setUndoStack(undoStack.slice(0, -1));
    setTarget(null);
    setColumns(new Map());
  }, [game, undoStack, state]);

  const endTurnNow = useCallback(() => { setEndConfirm(null); act({ type: 'END_TURN' }); }, [act]);
  /**
   * End turn, from the button or E. Warns first when troops would starve or actions are unspent.
   * Never while the guided turn is running (its End turn step must go straight through), and not
   * about unspent actions on the tutorial map, whose coach tells the player to end the turn there.
   */
  const endTurn = useCallback(() => {
    if (!state) return;
    const c = endTurnCosts(state);
    const unspent = quietAp || state.config.mapId === 'tutorial' ? 0 : c.unspent;
    if (!tourPlan && (c.starve > 0 || unspent > 0)) { setEndConfirm({ starve: c.starve, unspent }); return; }
    endTurnNow();
  }, [state, quietAp, tourPlan, endTurnNow]);
  const dismissDispatch = useCallback((key: string) => {
    setSeenDispatch(key);
    if (id) { try { localStorage.setItem(dispatchKey(id), key); } catch { /* private mode: it shows again on reload */ } }
  }, [id]);
  const rematch = useCallback(async () => {
    if (!state) return;
    const newId = await game.createGame(state.config, state.name);
    if (newId) nav(`/game/${newId}`);
  }, [state, game, nav]);

  const pick = useCallback((nid: number | null) => {
    if (!state) return;
    if (nid === null) { clear(); setSheetOpen(false); return; }
    const me = state.activeFaction;
    const n = state.nodes[nid];
    setTab('command');
    setSheetOpen(true);
    if (nid === selected) { clear(); return; }
    if (selected !== null && state.nodes[selected].owner === me) {
      const marks = marksFor(state, selected, null, new Map());
      if (n.owner !== me && marks.attack.has(nid)) {
        setTarget(nid);
        setColumns(suggestColumns(state, selected, nid));
        return;
      }
      if (n.owner === me && marks.move.has(nid) && state.nodes[selected].troops > 1) {
        setTarget(nid);
        return;
      }
    }
    setSelected(nid);
    setTarget(null);
    setColumns(new Map());
  }, [state, selected, clear]);

  const planAssault = useCallback((nid: number) => {
    if (!state) return;
    const me = state.activeFaction;
    const borders = state.edges.flatMap(([a, b]) => (a === nid ? [b] : b === nid ? [a] : []))
      .filter(m => state.nodes[m].owner === me)
      .sort((a, b) => state.nodes[b].troops - state.nodes[a].troops);
    if (!borders.length) return;
    setSelected(borders[0]);
    setTarget(nid);
    setColumns(suggestColumns(state, borders[0], nid));
  }, [state]);

  // Keyboard: Esc clears, E ends the turn, Z undoes, L ledger, ? help.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
      if (keysBlocked.current && e.key !== 'Escape') return;
      if (e.key === 'Escape') { if (!modal && !endConfirm) { clear(); setSheetOpen(false); } }
      else if (e.key === 'e' || e.key === 'E') { if (!modal && !endConfirm && !e.repeat && state?.status === 'active' && !state.pendingEvent) endTurn(); }
      else if (e.key === 'z' || e.key === 'Z') { if (!modal) undo(); }
      else if (e.key === 'l' || e.key === 'L') setModal(m => (m === 'ledger' ? null : 'ledger'));
      else if (e.key === '?') setModal(m => (m === 'help' ? null : 'help'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clear, endTurn, undo, modal, state, endConfirm]);

  // The AI replay: which beat is showing. Held back while a hot-seat hand-over screen is up.
  // `useSteps` reports the beat on screen (0 … count-1, then count when done); everything below
  // reads `beat.index` as beats *revealed*, so beat i on screen is i + 1 revealed.
  const durations = useMemo(() => replay?.beats.map(b => b.ms) ?? [], [replay]);
  const replayLive = !!replay && !!state && state === replay.after && !passNeeded(state, readyFor, !!online);
  const steps = useSteps(replayLive && replay ? replay.id : null, durations);
  const beat = { index: steps.playing ? steps.index + 1 : durations.length, playing: steps.playing, skip: steps.skip };
  useSkipOnInput(beat.playing, beat.skip);

  const nextAct = useCallback(async () => {
    if (!state || state.config.campaignScenario === undefined) return;
    const next = CAMPAIGN_SCENARIOS[state.config.campaignScenario + 1];
    if (!next) return;
    const newId = await game.createGame(presetConfig(next.diff, {
      mapId: next.mapId,
      campaignScenario: next.index,
      campaignBonusGold: next.bonusGold,
      campaignBonusTechs: next.bonusTechs,
    }), next.title);
    if (newId) nav(`/game/${newId}`);
  }, [state, game, nav]);

  if (!state) {
    return (
      // Loading until there is a state or an error: the first render comes before the load has even
      // started, and this used to read "Campaign not found." for that one frame.
      <>
      <LiveRegion message="" />
      <LoadingScreen
        motif="territories"
        caption="Loading the campaign…"
        accent={UI.accent}
        error={!id ? 'Campaign not found.' : game.error === SESSION_EXPIRED ? SIGN_IN_AGAIN : game.error}
        actions={
          game.error === SESSION_EXPIRED ? (
            <Button tone="primary" onClick={() => { clearToken(); nav('/'); }}>Sign in again</Button>
          ) : (
            <>
              {id && <Button tone="primary" onClick={() => void loadGame(id)}>Try again</Button>}
              <Button tone="quiet" onClick={() => nav('/')}>Back to the lobby</Button>
            </>
          )
        }
      />
      </>
    );
  }

  const replayingNow = beat.playing && !!replay;
  const me = state.activeFaction;
  const f = state.factions[me];
  const inc = incomeOf(state, me);
  const over = state.status !== 'active';
  const hotseat = state.config.hotseat && Object.values(state.factions).filter(x => x.human && !x.eliminated).length > 1;
  const turnKey = `${state.turn}-${me}`;
  const needPass = !online && hotseat && !over && readyFor !== turnKey && (state.turn > 1 || me !== 1);
  // Online, the other player's turn: their board, their treasury. A waiting card covers it until the
  // match comes back to this browser's faction (useGameMatch asks the server every few seconds).
  const theirTurn = !!online && !over && me !== online.faction;
  const matchBar = online ? (
    <MatchBar
      status={online.status}
      mySeat={online.seat}
      seats={online.seats}
      turnSeat={online.turnSeat}
      turnSeats={online.turnSeats}
      turnSince={online.turnSince}
      turnHours={online.turnHours}
      serverTime={online.serverTime}
      receivedAt={online.receivedAt}
      nameOf={seat => online.playerOf(seat + 1) ?? factionName(state, seat + 1)}
      piece="realm"
      onHandover={online.handover}
      onLeave={online.leave}
      idPrefix="tm"
    />
  ) : null;
  const report = state.reports[me];
  const dispatchDue = !needPass && !theirTurn && !over && !state.pendingEvent && seenDispatch !== turnKey && reportHasNews(report);
  // Keys stay blocked from the moment a dispatch is due, even while the replay holds it back.
  keysBlocked.current = needPass || theirTurn || dispatchDue || over || !!endConfirm;
  // The replay plays first; whatever interrupts the board (dispatch, decision, the end) follows it.
  const replaying = replayingNow;
  const showDispatch = dispatchDue && !replaying;
  const mapState = replaying && replay ? { ...state, nodes: boardAt(replay.before, replay.after, replay.beats, beat.index) } : state;
  const current = replaying && replay ? replay.beats[beat.index - 1] : undefined;
  const mapFx: MapFx | null = current && current.node !== null && replay
    ? {
      key: replay.id * 1000 + beat.index,
      nodes: new Map([[current.node, current.kind === 'repelled' ? 'shake' : current.againstViewer ? 'hit' : 'pop']]),
      floats: current.viewerLoss ? [{ node: current.node, text: signed(-current.viewerLoss), tone: 'bad' }] : [],
    }
    : battle;
  const kind = orderKind(state, selected, target);
  // Territories hit while away pulse, but only once the replay has shown them being hit.
  const marks: MapMarks = { ...marksFor(state, selected, target, columns), hit: new Set(replayingNow ? [] : report?.attacksSuffered.map(a => a.target) ?? []) };
  const sel = selected !== null ? state.nodes[selected] : null;
  const unlimited = state.actionsLeft >= UNLIMITED_AP;
  const showDiplomacy = state.config.enableDiplomacy || state.config.enableSpies;
  const fc = FACTION_COLORS[me];
  const phone = layout === 'sheet';
  const tabs = ([['command', sel ? 'Orders' : 'Overview'], ['realm', 'Realm'], ...(state.config.enableTechTree ? [['research', 'Research']] : []), ['log', 'Chronicle']] as Array<[Tab, string]>);
  /** A first turn the run could teach from the board as it stands, or null if there isn't one. */
  const tourCandidate: TourPlan | null = tourPlan || online ? null : planFirstTurn(state);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: UI.ground, overflow: 'hidden' }}>
      <LiveRegion message={news} />
      {/* ── Top bar ── On a phone it is two rows: the turn and its commands, then the treasury with
          the actions left. The secondary controls (ledger, help, motion, light/dark, save state)
          fold into one menu there, so the map keeps the height. */}
      <header className="tm-topbar" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 14, padding: '8px 14px', background: UI.panel, borderBottom: `1px solid ${UI.rule}`, flexShrink: 0 }}>
        <button type="button" className="tm-link-btn tm-back" onClick={() => nav('/')} title="Back to the lobby" aria-label="Back to the lobby" style={{ background: 'none', border: 'none', color: UI.textSoft, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0', minHeight: phone ? 40 : 32 }}>
          <span style={{ transform: 'rotate(180deg)', display: 'inline-flex' }}><Icon name="next" /></span>
          <span className="tm-hide-mobile" style={{ fontFamily: FONT.display, fontSize: 16, color: UI.text, fontWeight: 600 }}>Thrash Margin</span>
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: fc.fill, border: `1px solid ${fc.edge}` }} />
          <span key={state.turn} className={pace === 'off' ? undefined : 'tm-anim-pop'} style={{ fontSize: 13, fontWeight: 600, display: 'inline-block', whiteSpace: 'nowrap' }}>Turn {state.turn}</span>
          {hotseat && <span className="tm-hide-mobile" style={{ fontSize: 12, color: UI.textSoft }}>{factionName(state, me)}{online && me === online.faction ? ' (you)' : ''}</span>}
        </div>
        {!phone && <ApPips key={me} left={state.actionsLeft} max={unlimited ? 0 : Math.max(state.actionsLeft, state.config.apPerTurn)} unlimited={unlimited} animate={pace !== 'off'} />}
        <div className="tm-chips" key={pace === 'off' ? undefined : `chips-${me}`} style={{ display: 'flex', alignItems: 'center', gap: 14, overflowX: 'auto', flex: 1, minWidth: 0 }}>
          {phone && <ApPips key={me} left={state.actionsLeft} max={unlimited ? 0 : Math.max(state.actionsLeft, state.config.apPerTurn)} unlimited={unlimited} animate={pace !== 'off'} />}
          <Chip kind="gold" value={f.resources.gold} rate={inc.gold} animate floats={floats.gold.items} />
          <Chip kind="food" value={f.resources.food} rate={inc.foodNet} title={`Food: grow ${inc.food}, troops eat ${inc.upkeep}`} animate floats={floats.food.items} />
          <Chip kind="mat" value={f.resources.mat} rate={inc.mat} animate floats={floats.mat.items} />
          {showDiplomacy && <Chip kind="influence" value={f.resources.influence} rate={inc.influence} animate floats={floats.influence.items} />}
          {(f.resources.population > 0 || inc.population > 0) && <Chip kind="pop" value={f.resources.population} rate={inc.population} animate floats={floats.pop.items} />}
        </div>
        <span className="tm-spacer" />
        {!phone && (
          <>
            <MotionToggle style={{ borderColor: UI.rule, color: UI.textSoft }} />
            <ThemeToggle style={{ borderColor: UI.rule, color: UI.textSoft }} />
            <SaveBadge status={game.saveStatus} />
          </>
        )}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {!phone && (
            <>
              <IconButton icon="ledger" label="Ledger (L)" onClick={() => setModal('ledger')} />
              <IconButton icon="help" label="How to play (?)" onClick={() => setModal('help')} />
            </>
          )}
          {tourCandidate && (
            <Button tone="quiet" icon="flag" onClick={() => setTourPlan(tourCandidate)} title="Guided turn: walk through one turn" ariaLabel={phone ? 'Guided turn' : undefined}>
              <span className="tm-hide-mobile">Guided turn</span>
            </Button>
          )}
          {!online && <IconButton icon="undo" label={undoStack.length ? 'Undo (Z)' : 'Nothing to undo'} onClick={undo} disabled={!undoStack.length || over} />}
          {over && endHidden && <Button tone="quiet" onClick={() => setEndHidden(false)}>Results</Button>}
          <Button id="tm-end-turn" tone="primary" icon="next" onClick={endTurn} disabled={over || !!state.pendingEvent}
            title={state.pendingEvent ? `Answer "${state.pendingEvent.title}" first` : 'End your turn (E)'} ariaLabel={phone ? 'End turn' : undefined}>
            <span className="tm-hide-mobile">End turn</span>
            <span className="tm-show-mobile" aria-hidden="true">End</span>
          </Button>
          {phone && <MoreMenu saveStatus={game.saveStatus} onLedger={() => setModal('ledger')} onHelp={() => setModal('help')} />}
        </div>
      </header>
      {matchBar && !theirTurn && <div style={{ padding: '0 14px', borderBottom: `1px solid ${UI.rule}` }}>{matchBar}</div>}

      {state.lastEvent && !over && (
        <div style={{ padding: '6px 14px', fontSize: 12, background: UI.panelSunk, borderBottom: `1px solid ${UI.rule}`, color: UI.textSoft, display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ width: 6, height: 6, borderRadius: 3, background: state.lastEvent.tone === 'positive' ? UI.good : state.lastEvent.tone === 'negative' ? UI.bad : UI.accent }} />
          <b style={{ color: UI.text }}>{state.lastEvent.title}.</b> {state.lastEvent.message}
        </div>
      )}

      <div className="tm-body" style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
        <MapView
          state={mapState} visible={visible} selected={selected} target={target} marks={marks} flash={flash}
          onPick={pick} onHover={(nid, x, y) => setHover(nid === null ? null : { id: nid, x, y })}
          focus={target ?? tourFocus ?? selected}
          inset={layout === 'sheet'
            ? { right: 0, bottom: sheetOpen ? Math.round(window.innerHeight * 0.55) : 52 }
            : { right: sheetOpen ? layout.panelWidth + 24 : 0, bottom: 0 }}
          fx={mapFx}
          overlay={replaying && replay ? <ReplayBanner state={state} beats={replay.beats} index={beat.index} onSkip={beat.skip} /> : null}
        />

        {/* With the panel away, its tabs wait at the top right of the board. */}
        {layout !== 'sheet' && !sheetOpen && (
          <nav className="tm-panel-launcher" aria-label="Open a panel"
            style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 4, padding: 4, background: MAP.control, border: `1px solid ${UI.ruleStrong}`, borderRadius: 10, boxShadow: `0 6px 18px ${UI.shadow}`, zIndex: 30 }}>
            {tabs.map(([t, label]) => (
              <button key={t} type="button" className="tm-btn" onClick={() => { setTab(t); setSheetOpen(true); }}
                style={{ padding: '7px 11px', background: 'none', border: 'none', borderRadius: 7, color: UI.text, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                {label}
              </button>
            ))}
          </nav>
        )}

        {/* ── Panel ── */}
        <aside className={`tm-sidebar${sheetOpen ? ' open' : ''}`} aria-hidden={!sheetOpen && layout !== 'sheet'}
          style={{ background: UI.panel, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <button type="button" className="tm-sheet-handle" onClick={() => setSheetOpen(v => !v)} aria-expanded={sheetOpen}
            style={{ alignItems: 'center', justifyContent: 'space-between', width: '100%', minHeight: 52, padding: '14px 16px', background: 'none', border: 'none', borderBottom: `1px solid ${UI.rule}`, color: UI.text, cursor: 'pointer', textAlign: 'left', flexShrink: 0 }}>
            <span style={{ fontSize: 13, fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sel ? sel.name : 'Your realm'}</span>
            <span aria-hidden="true" style={{ transform: sheetOpen ? 'rotate(90deg)' : 'rotate(-90deg)', transition: 'transform 0.2s', display: 'inline-flex', color: UI.textSoft }}><Icon name="next" /></span>
          </button>
          <nav style={{ display: 'flex', alignItems: 'stretch', borderBottom: `1px solid ${UI.rule}`, flexShrink: 0 }}>
            {tabs.map(([t, label]) => (
              <button key={t} type="button" className="tm-tab" aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}
                style={{ flex: 1, padding: '10px 4px', background: 'none', border: 'none', borderBottom: `2px solid ${tab === t ? UI.accent : 'transparent'}`, color: tab === t ? UI.text : UI.textSoft, fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
                {label}
              </button>
            ))}
            <button type="button" className="tm-panel-close tm-link-btn" onClick={() => setSheetOpen(false)} aria-label="Close the panel (Esc)" title="Close the panel (Esc)"
              style={{ width: 38, flexShrink: 0, background: 'none', border: 'none', borderLeft: `1px solid ${UI.rule}`, color: UI.textSoft, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" size={14} />
            </button>
          </nav>
          <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'grid', alignContent: 'start', gap: 10 }}>
            {state.config.mapId === 'tutorial' && !over && !tourPlan && tab === 'command' && <Coach state={state} selected={selected} target={target} />}
            {tab === 'command' && (
              kind === 'attack' && selected !== null && target !== null ? (
                <AttackOrders state={state} target={target} visible={visible.has(target)} columns={columns} setColumns={setColumns} act={act} onCancel={() => { setTarget(null); setColumns(new Map()); }} />
              ) : kind === 'move' && selected !== null && target !== null ? (
                <MoveOrders state={state} selected={selected} target={target} act={act} onCancel={() => setTarget(null)} />
              ) : sel ? (
                <TerritoryPanel state={state} node={sel} visible={visible.has(sel.id)} act={act} onPlanAssault={planAssault} />
              ) : (
                <RealmPanel state={state} act={act} onJump={nid => pick(nid)} />
              )
            )}
            {tab === 'realm' && <RealmPanel state={state} act={act} onJump={nid => pick(nid)} />}
            {tab === 'research' && <ResearchPanel state={state} act={act} />}
            {tab === 'log' && <LogPanel state={state} />}
          </div>
        </aside>
      </div>

      {hover && <HoverCard state={state} id={hover.id} x={hover.x} y={hover.y} seen={visible.has(hover.id)} />}
      {toast && (
        <div role="status" style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 250, maxWidth: '90vw' }}>
          <div key={toast} className="tm-anim-rise" style={{ background: UI.panelRaised, border: `1px solid ${UI.warn}`, color: UI.text, padding: '9px 14px', borderRadius: 8, fontSize: 13 }}>
            {toast}
          </div>
        </div>
      )}
      {game.error && state && (
        <div role="alert" style={{ position: 'fixed', left: 12, bottom: 12, background: UI.dangerBg, border: `1px solid ${UI.bad}`, color: UI.dangerText, padding: '8px 12px', borderRadius: 8, fontSize: 12.5, zIndex: 250, maxWidth: 420 }}>{game.error}</div>
      )}

      {/* The guided turn. It draws nothing while the hand-over screen, the dispatch, an event or a
          modal owns the display: all of them are modal, and a ring round a control underneath one
          points at something that cannot be clicked. Hidden rather than unmounted — the run's
          memory and its place in the walk live inside it, so unmounting it for the end-of-turn
          dispatch sent the card back to step 1 as soon as the dispatch was dismissed. */}
      {tourPlan && !over && (
        <GuidedTour
          view={{ state, selected, target }}
          plan={tourPlan}
          onFinish={() => setTourPlan(null)}
          // Also while the AI turns replay after End turn: the closing card used to show during the
          // replay and then vanish under the dispatch that follows it.
          hidden={needPass || replaying || showDispatch || !!state.pendingEvent || !!modal || !!endConfirm}
          onFocusTerritory={setTourFocus}
        />
      )}

      {needPass && <PassScreen state={state} onReady={() => setReadyFor(turnKey)} />}
      {theirTurn && online && <WaitingScreen state={state} online={online} onLobby={() => nav('/')} bar={matchBar} />}
      {!needPass && !theirTurn && !replaying && state.pendingEvent && !over && <EventModal state={state} event={state.pendingEvent} act={act} />}
      {showDispatch && report && <DispatchModal state={state} report={report} onClose={() => dismissDispatch(turnKey)} onPick={nid => { dismissDispatch(turnKey); pick(nid); }} />}
      {endConfirm && !over && (
        <EndTurnConfirm starve={endConfirm.starve} unspent={endConfirm.unspent} quietAp={quietAp}
          onQuietAp={v => { setQuietAp(v); try { localStorage.setItem(QUIET_AP_KEY, v ? '1' : '0'); } catch { /* not remembered */ } }}
          onEnd={endTurnNow} onBack={() => setEndConfirm(null)} />
      )}
      {over && !endHidden && !replaying && (online
        ? <VictoryScreen state={state} viewer={online.faction} onLobby={() => nav('/')} onClose={() => setEndHidden(true)} />
        : <VictoryScreen state={state} onLobby={() => nav('/')} onNext={nextAct} onRematch={() => void rematch()} onClose={() => setEndHidden(true)} />)}
      {modal === 'ledger' && <LedgerModal state={state} onClose={() => setModal(null)} onPick={nid => pick(nid)} />}
      {modal === 'help' && <HelpModal onClose={() => setModal(null)} />}
    </div>
  );
}

/**
 * How the panel sits: floating over the right of the board (with its width, which the board needs
 * to know so it can fit and pan round it), or as a bottom sheet on a narrow screen. The widths
 * and the 720px switch match `.tm-sidebar` in styles.css.
 */
function usePanelLayout(): 'sheet' | { panelWidth: number } {
  const read = () => {
    const w = window.innerWidth;
    return w <= 720 ? 'sheet' as const : { panelWidth: w <= 1100 ? 320 : 360 };
  };
  const [layout, setLayout] = useState(read);
  useEffect(() => {
    const onResize = () => setLayout(prev => {
      const next = read();
      return prev === next || (prev !== 'sheet' && next !== 'sheet' && prev.panelWidth === next.panelWidth) ? prev : next;
    });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return layout;
}

function ApPips({ left, max, unlimited, animate }: { left: number; max: number; unlimited: boolean; animate: boolean }) {
  // Pips drain and refill one at a time rather than all at once (snaps with motion off).
  const counted = useCountUp(left, 120 * Math.max(1, max));
  const lit = animate ? counted : left;
  if (unlimited) return <Chip kind="ap" value="∞" title="Unlimited actions" />;
  return (
    <div title={`${left} of ${max} actions left`} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      <Icon name="ap" color={UI.ap} size={15} />
      {Array.from({ length: max }, (_, i) => (
        <span key={i} style={{ width: 9, height: 9, borderRadius: 2, background: i < lit ? UI.ap : 'transparent', border: `1px solid ${i < lit ? UI.ap : UI.ruleStrong}`, ...(animate ? { transition: 'background 0.15s, border-color 0.15s' } : {}) }} />
      ))}
    </div>
  );
}

function IconButton({ icon, label, onClick, disabled }: { icon: 'ledger' | 'help' | 'undo'; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="tm-btn tm-icon-btn" onClick={onClick} disabled={disabled} title={label} aria-label={label}
      style={{ width: 32, height: 32, borderRadius: 7, background: UI.panelRaised, border: `1px solid ${UI.ruleStrong}`, color: UI.text, cursor: disabled ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={15} />
    </button>
  );
}

/**
 * The phone's menu: the top bar's secondary controls, folded into one button so the map keeps the
 * height. Every control in it is also reachable from the keyboard shortcuts (L, ?) on a desktop,
 * where the bar shows them all.
 */
function MoreMenu({ saveStatus, onLedger, onHelp }: { saveStatus: string; onLedger: () => void; onHelp: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);
  const item: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 40, padding: '8px 10px', background: 'none', border: 'none', borderRadius: 7, color: UI.text, fontSize: 13.5, cursor: 'pointer', textAlign: 'left' };
  const toggle: React.CSSProperties = { ...item, fontSize: 13.5, color: UI.text, border: 'none', borderRadius: 7 };
  const saveText = saveStatus === 'saving' ? 'Saving' : saveStatus === 'saved' ? 'Saved' : saveStatus === 'error' ? 'Not saved' : '';
  const choose = (fn: () => void) => () => { setOpen(false); fn(); };
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" id="tm-more" className="tm-btn tm-icon-btn" onClick={() => setOpen(v => !v)} aria-expanded={open} aria-controls="tm-more-menu" aria-label="More: ledger, help and display"
        style={{ width: 32, height: 32, borderRadius: 7, background: UI.panelRaised, border: `1px solid ${saveStatus === 'error' ? UI.bad : UI.ruleStrong}`, color: saveStatus === 'error' ? UI.bad : UI.text, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="more" size={15} />
      </button>
      {open && (
        <div id="tm-more-menu" role="group" aria-label="More" className="tm-modal"
          style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 200, width: 230, padding: 6, display: 'grid', gap: 2, background: UI.panel, border: `1px solid ${UI.ruleStrong}`, borderRadius: 10, boxShadow: `0 14px 40px ${UI.shadow}` }}>
          <button type="button" className="tm-btn tm-row-hover" style={item} onClick={choose(onLedger)}><Icon name="ledger" size={15} />Ledger</button>
          <button type="button" className="tm-btn tm-row-hover" style={item} onClick={choose(onHelp)}><Icon name="help" size={15} />How to play</button>
          <div style={{ height: 1, background: UI.rule, margin: '4px 2px' }} />
          <MotionToggle style={toggle} />
          <ThemeToggle style={toggle} />
          {saveText && <div role="status" style={{ padding: '6px 10px 4px', fontSize: 12, color: saveStatus === 'error' ? UI.bad : UI.textSoft }}>{saveText}</div>}
        </div>
      )}
    </div>
  );
}

function SaveBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    saving: ['Saving', UI.textFaint],
    saved: ['Saved', UI.textFaint],
    error: ['Not saved', UI.bad],
    idle: ['', UI.textFaint],
  };
  const [text, color] = map[status] ?? map.idle;
  if (!text) return null;
  return <span className="tm-hide-mobile" style={{ fontSize: 11, color, whiteSpace: 'nowrap' }}>{text}</span>;
}

function HoverCard({ state, id, x, y, seen }: { state: GameState; id: number; x: number; y: number; seen: boolean }) {
  const n = state.nodes[id];
  const me = state.activeFaction;
  const fc = FACTION_COLORS[n.owner] ?? FACTION_COLORS[0];
  const left = Math.min(x + 14, window.innerWidth - 240);
  const owner = n.owner === NEUTRAL ? 'Neutral' : factionName(state, n.owner);
  const research = researchOf(state, n.owner);
  const terrain = terrainOf(n.terrain).label;
  // The best assault on offer from the territories bordering it: the same plan the Orders panel
  // opens with (suggestColumns) and the engine's own forecast of it (previewAttack).
  let forecast: string | null = null;
  if (seen && n.owner !== me && !atPeace(state, me, n.owner)) {
    const borders = neighboursOf(state, id).filter(m => state.nodes[m].owner === me).sort((a, b) => state.nodes[b].troops - state.nodes[a].troops);
    if (borders.length) {
      const p = previewAttack(state, id, suggestColumns(state, borders[0], id));
      forecast = p ? `${p.ratio.toFixed(1)}:1 ${p.tier} with ${p.sent}` : 'No troops to spare next door';
    }
  }
  return (
    <div className="tm-hide-mobile" style={{ position: 'fixed', left, top: y + 14, zIndex: 120, pointerEvents: 'none', background: UI.panel, border: `1px solid ${UI.ruleStrong}`, borderRadius: 8, padding: '8px 10px', fontSize: 12, minWidth: 160, maxWidth: 230, boxShadow: `0 8px 24px ${UI.shadow}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
        <span style={{ width: 8, height: 8, borderRadius: 2, background: fc.fill }} />{n.name}
      </div>
      <div style={{ color: UI.textSoft, marginTop: 2 }}>{owner === n.name ? terrain : `${owner} · ${terrain}`}</div>
      {n.wonder && WONDER_BY_ID[n.wonder] && <div style={{ color: UI.text, marginTop: 2, fontWeight: 600 }}>{WONDER_BY_ID[n.wonder].name}</div>}
      {seen ? (
        <>
          <div style={{ marginTop: 4, color: UI.text }}>{n.troops} troops · defence {defenceOf(n, research)}{n.buildings.length ? ` · ${n.buildings.length} building${n.buildings.length === 1 ? '' : 's'}` : ''}</div>
          <div style={{ marginTop: 2, color: UI.textSoft }}>
            Yields <span style={{ color: UI.text }}>{goldOf(n, research)}</span> gold, <span style={{ color: UI.text }}>{foodOf(n, research)}</span> food, <span style={{ color: UI.text }}>{matOf(n, research)}</span> materials
          </div>
          {forecast && <div style={{ marginTop: 4, color: UI.text, fontWeight: 600 }}>Best assault: {forecast}</div>}
        </>
      ) : <div style={{ marginTop: 4, color: UI.textFaint }}>Unseen</div>}
    </div>
  );
}
