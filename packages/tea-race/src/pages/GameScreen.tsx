import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useGameHybrid, type GameHook } from '../hooks/useGameHybrid';
import type { OnlineInfo } from '../hooks/useGameMatch';
import { MatchBar } from '../lib/MatchBar';
import { useAiReplay } from '../hooks/useAiReplay';
import { TumblingDice } from '../components/Motion';
import { sourcesFor, planRoute, portName, goodName, PORT_BY_ID, PORTS } from '../sim/content';
import { planFastestRoute, seasonOf, windForShip } from '../sim/weather';
import { DEFAULT_SHIP_CLASS, MAX_SHIPS, REPAIR_PRICE, SHIP_CLASSES, slotsOf, type ShipClassId } from '../sim/rules';
import { processAction } from '../sim/actions';
import { portStruck } from '../sim/events';
import { canCrackOn } from '../sim/seamanship';
import { FONT, HUD, UI, captainInk, money } from '../theme';
import MapView from '../components/MapView';
import ContractBoard from '../components/ContractBoard';
import FleetPanel from '../components/FleetPanel';
import PortPanel from '../components/PortPanel';
import CountingHouse from '../components/CountingHouse';
import PortLedger from '../components/PortLedger';
import RivalFleets from '../components/RivalFleets';
import EventCards from '../components/EventCards';
import MarketBoard from '../components/MarketBoard';
import { livePrice, sellsFor } from '../sim/voyage';
import { ladingPrice, saleProceeds } from '../sim/pricing';
import { offersAwaiting, shipsAwaitingOrders } from '../sim/attention';
import CaptainsTable from '../components/CaptainsTable';
import ChronicleLog from '../components/ChronicleLog';
import HandoverCard from '../components/HandoverCard';
import { Button, bodySmall } from '../components/ui';
import GuidedTour, { hasSeenGuidedTour, planFirstRun, type TourPlan } from '../components/GuidedTour';
import type { Contract, GameAction, GameState, GoodId, PortId, Ship } from '../sim/types';
import ThemeToggle from '../components/ThemeToggle';
import MotionToggle from '../components/MotionToggle';
import TeaRacePanel from '../components/TeaRacePanel';
import SeamanshipPanel from '../components/SeamanshipPanel';
import ChartersPanel from '../components/ChartersPanel';
import ShippingGazette, { frontPage } from '../components/ShippingGazette';
import CareerPanel from '../components/CareerPanel';
import LettersPanel from '../components/LettersPanel';
import { RACE_FINISH, TEA_RACE_PORTS, openRace, raceLots } from '../sim/seamanship';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { SESSION_EXPIRED } from '../hooks/useGameCloud';
import { clearToken } from '../lib/portalAuth';
import { PORT_POINTS } from '../sim/geography';
import ResourceBar from '../components/hud/ResourceBar';
import Minimap, { type ViewRect } from '../components/hud/Minimap';
import CommandDeck, { type Command } from '../components/hud/CommandDeck';
import AlertFeed, { type HudNote } from '../components/hud/AlertFeed';
import CommandPopover from '../components/hud/CommandPopover';
import KeySheet from '../components/hud/KeySheet';
import { useHotkeys, type HotkeyGate, type HotkeyHandlers, type OrderKey } from '../components/hud/useHotkeys';
import { shipPoint } from '../components/hud/geo';
import { useDeckHeight } from '../components/hud/useDeckHeight';
import { useBoardEvents } from '../components/hud/useBoardEvents';
import { pathThrough, useStandingOrders } from '../components/hud/standingOrders';
import { IconBuyShip, IconClose, IconCrackOn, IconInsure, IconPlot, IconRepair, IconContested, IconEscort, IconMarque, IconRaid } from '../components/hud/HudIcons';
import { GoodIcon } from '../components/hud/HudArt';
import EndScene from '../components/scenes/EndScene';
import SoundToggle from '../audio/SoundToggle';
import { play } from '../audio/sound';
import { useSavedGroups, type GroupSlotsState } from '../components/hud/savedGroups';
import type { GroupSlot } from '../components/hud/CommandDeck';
import { berthPrice, berthTarget, berthsAt, bidRefusal, contestedOn, quayOutlook, waitingAt } from '../sim/quays';
import { escortFee, escortRefusal, escortRisk, marqueRefusal, privateerOf, privateersOn, raidOdds, raidPrize, raidRefusal, raidTargets } from '../sim/privateers';
import { MARQUE_FEE, RAID_REACH } from '../sim/rules';
import { compoundRefusal } from '../sim/composition';
import { WAREHOUSE_LOTS, atWharf, earlyWord, establishmentAt, storeRefusal, takeRefusal, upgradesOn, warehouseAt } from '../sim/upgrades';
import { IconWarehouse } from '../components/hud/HudIcons';

/** A saved game (/game/:id), on this account or in this browser. */
export default function SavedGame() {
  const { id } = useParams();
  const game = useGameHybrid();
  return <GameScreen id={id} game={game} online={null} />;
}

/**
 * The game screen, for a saved game or an online match (pages/Match.tsx). Online, `online` names the
 * captain this browser plays: only that captain's turn offers orders, and every other captain's turn
 * reads as theirs, exactly as a computer captain's does offline.
 */
export function GameScreen({ id, game, online }: { id: string | undefined; game: GameHook; online: OnlineInfo | null }) {
  const navigate = useNavigate();
  const { state, error, loadGame, dispatch } = game;

  const [selectedShipId, setSelectedShipId] = useState<string | null>(null);
  const [targetPort, setTargetPort] = useState<PortId | null>(null);
  const [focusedContract, setFocusedContract] = useState<Contract | null>(null);

  useEffect(() => {
    if (id && (!state || state.id !== id)) loadGame(id);
    // loadGame is stable per hook; re-running on every state change would refetch in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const captain = state?.captains[state.activeIndex] ?? null;
  /** Whether this screen gives the active captain's orders: a human captain, and online, this browser's. */
  const mine = !!captain && captain.kind === 'human' && (!online || captain.id === online.captainId);
  const myShips = useMemo(
    () => (state && captain ? state.ships.filter(s => s.ownerId === captain.id) : []),
    [state, captain],
  );

  // Keep a sensible ship selected as turns pass, without fighting the player's own choice.
  useEffect(() => {
    if (!captain) return;
    if (selectedShipId && myShips.some(s => s.id === selectedShipId)) return;
    const docked = myShips.find(s => s.location);
    setSelectedShipId((docked ?? myShips[0])?.id ?? null);
    setTargetPort(null);
  }, [captain, myShips, selectedShipId]);

  /**
   * Ships of yours tied up with their dice already rolled and nowhere to go — a wasted roll, and
   * very easy to miss at a four-ship fleet. See sim/attention.ts; the judgement lives there so the
   * harness can hold it down.
   *
   * Placed above the `if (!state)` bail-out below, not beside the code that uses it: hooks after an
   * early return render conditionally, and React counts them. Putting it lower crashed the whole
   * screen with "rendered more hooks than during the previous render" — which typechecks perfectly
   * and only shows up in a browser.
   */
  const awaiting = useMemo(
    () =>
      state && captain && state.phase === 'act' && captain.id === state.captains[state.activeIndex]?.id
        ? shipsAwaitingOrders(state, captain.id)
        : [],
    [state, captain],
  );
  // Offers at sea that lapse with the turn. Above the early return for the same reason as `awaiting`.
  const offers = useMemo(
    () => (state && captain && state.phase === 'act' ? offersAwaiting(state, captain.id) : []),
    [state, captain],
  );
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  // The computer captains' turns, replayed on the board after you end yours. Above the early
  // return, like every hook here.
  // The captain the screen is shown to: the captain at the helm when human, else the table's first
  // human (a computer seat's turn is never shown from its own side).
  // Online, always this browser's own captain, whoever is at the helm.
  const viewerId = online ? online.captainId : captain?.kind === 'human' ? captain.id : state?.captains.find(c => c.kind === 'human')?.id ?? null;
  const replay = useAiReplay(state);

  /**
   * The two panels that float over the chart. The chart is the board; the exchange (left) and the
   * fleet and orders (right) slide in when they are wanted and away when they are not.
   */
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const [ordersOpen, setOrdersOpen] = useState(false);
  const layout = usePanelLayout();
  // Where there is not room for both beside a usable chart, opening one puts the other away.
  const openExchange = (open: boolean) => {
    setExchangeOpen(open);
    if (open && layout.oneAtATime) setOrdersOpen(false);
  };
  const openOrders = (open: boolean) => {
    setOrdersOpen(open);
    if (open && layout.oneAtATime) setExchangeOpen(false);
  };
  const exchangeRef = useRef<HTMLElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const ordersRef = useRef<HTMLElement | null>(null);

  // Orders slide in once a human captain has rolled: that is the moment there is something to do.
  const actKey = state && mine && state.phase === 'act' ? `${state.turn}` : null;
  useEffect(() => {
    if (actKey) openOrders(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actKey]);

  /**
   * The HUD (resource bar, minimap, command deck, alert feed). Its state lives here, above the early
   * return like every hook. `viewRect` is the part of the chart on screen, reported by the chart;
   * `jumpTo` asks the chart to centre on a point (the nonce makes a repeat jump to the same point
   * count). Esc, which used to be bound here alone, is now one of the HUD's hotkeys.
   */
  const [viewRect, setViewRect] = useState<ViewRect | null>(null);
  const [jumpTo, setJumpTo] = useState<{ x: number; y: number; nonce: number } | null>(null);
  const jump = (x: number, y: number) => setJumpTo(prev => ({ x, y, nonce: (prev?.nonce ?? 0) + 1 }));
  const [minimapOpen, setMinimapOpen] = useState(false); // phones, and 721 to 999px (the header); the deck shows it from 1000px
  const [alertsOpen, setAlertsOpen] = useState(() => window.innerWidth >= 1200);
  const [keySheetOpen, setKeySheetOpen] = useState(false);
  const hud = useRef<{ handlers: HotkeyHandlers; gate: HotkeyGate }>({ handlers: {}, gate: { blocked: true, myTurn: false } });
  useHotkeys(hud);
  // Re-measured when the deck can have changed shape: loaded, phone or not.
  const deckHeight = useDeckHeight(`${!!state}|${layout.sheet}`);
  // Never carry a half-pressed confirmation into somebody else's turn.
  useEffect(() => {
    setConfirmingEnd(false);
  }, [state?.turn]);

  /**
   * The guided run, once it has been started. Latched in state rather than recomputed per render
   * on purpose: the plan is chosen from the board as it stood when the tour opened, and a plan
   * that silently re-picked itself every time a rival filled a commission would rewrite the steps
   * under the player's feet.
   */
  const [tourPlan, setTourPlan] = useState<TourPlan | null>(null);
  /** Whether the once-per-browser offer has already been considered for this screen. */
  const [tourOffered, setTourOffered] = useState(false);

  // Open the run unasked on a game that has not moved yet, the first time this browser sees one.
  // Hooks live above the `if (!state)` bail-out below; one placed after it renders conditionally,
  // which typechecks, passes the harness, and blanks the screen.
  useEffect(() => {
    // No guided run online: it would hold the table up while the others wait.
    if (tourOffered || !state || !captain || online) return;
    if (captain.kind !== 'human' || state.phase === 'over' || state.round > 1 || state.turn > 1) return;
    setTourOffered(true);
    if (hasSeenGuidedTour()) return;
    const ship = state.ships.find(sh => sh.ownerId === captain.id && sh.location) ?? null;
    if (!ship) return;
    const plan = planFirstRun(state, captain, ship, priceLookup(state, captain.id));
    if (plan) setTourPlan(plan);
  }, [state, captain, tourOffered]);

  /**
   * The control the guided run is ringing, and keeping the panel that holds it in view. On a phone
   * (and on any chart too narrow for both) only one panel is open at a time, so the game's own
   * moves can put the target away under a live step: the roll slides Fleet and orders in, which
   * closes the exchange, and a step waiting on a port in the ledger was left pointing at nothing.
   * Reacting only to a new target id cannot see that, because the target never changed.
   *
   * The rule: the panel is (re)opened, and the control scrolled to once, whenever the target
   * changes or the game moves on (a new turn, phase or seat), polled until the panel has stayed
   * open for two ticks so that a panel closed by the same render's effects is caught. Then it
   * stops. A player who opens the other panel or closes this one on purpose mid-step (to buy a
   * ship, or to see the chart) is left alone until the step, its target, or the game moves on;
   * those are the moments the game itself rearranges the panels, so the run reasserts what it
   * asks for exactly then and never fights a deliberate choice in between.
   */
  const [tourTarget, setTourTarget] = useState<string | null>(null);
  const tourMoment = state ? `${state.turn}|${state.phase}|${state.activeIndex}` : '';
  useEffect(() => {
    if (!tourTarget) return;
    let stopped = false;
    let openTicks = 0;
    const tick = () => {
      if (stopped) return;
      const el = document.getElementById(tourTarget);
      if (!el) return; // may appear only once the player acts; keep looking
      const inExchange = !!exchangeRef.current?.contains(el);
      if (!inExchange && !ordersRef.current?.contains(el)) {
        stopped = true; // on the chart or the turn bar: nothing to open
        return;
      }
      const panel = (inExchange ? exchangeRef : ordersRef).current!;
      if (!panel.classList.contains('open')) {
        openTicks = 0;
        if (inExchange) openExchange(true);
        else openOrders(true);
        return; // measure on a later tick, once the panel has slid in
      }
      if (++openTicks < 2) return;
      // Scrolling any earlier measures a panel still in motion, and on a phone that left the
      // control tucked under the sheet's own title strip with the spotlight framing an empty gap.
      const body = el.closest('.tr-panel-body');
      if (body) {
        const t = el.getBoundingClientRect(), b = body.getBoundingClientRect();
        if (t.top < b.top + 8 || t.bottom > b.bottom - 8) el.scrollIntoView({ block: 'center', behavior: 'auto' });
      }
      stopped = true;
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourTarget, tourMoment]);

  /**
   * Round three of the HUD. Above the early return like every hook.
   *
   * What just happened on the board (the rivals' replay included): a pulse for the chart, the
   * alert feed's fresh lines, and a sound cue (audio/sound.ts; off unless the player turns it on).
   */
  const boardView = replay.frame?.state ?? state;
  /**
   * Escorts and privateers (round seven, bible 8.3), for the chart: the ships sailing with an escort and
   * those carrying a letter of marque. Both undefined with the rule off. Memoised here, above the
   * early return, so the chart gets the same Set until the board changes.
   */
  const privateerMarks = useMemo(() => {
    if (!boardView || !privateersOn(boardView)) return { escorted: undefined, privateers: undefined };
    return {
      escorted: new Set(boardView.ships.filter(sh => sh.escorted).map(sh => sh.id)),
      privateers: new Set(boardView.ships.filter(sh => sh.marque).map(sh => sh.id)),
    };
  }, [boardView]);
  /** Contested quays: a port's berths as the viewer sees them (`quayOutlook`), or undefined with the rule off. */
  const berthInfo = useMemo(() => {
    if (!boardView || !viewerId || !contestedOn(boardView)) return undefined;
    return (portId: PortId) => {
      const o = quayOutlook(boardView, portId, viewerId);
      return Number.isFinite(o.berths) ? { berths: o.berths, berthed: o.berthed, waiting: o.waiting } : null;
    };
  }, [boardView, viewerId]);
  /**
   * Port upgrades on the chart: every captain's establishments at each of their agents' ports
   * (establishmentAt), and the ships lying at their own wharves (atWharf). Public, like holds and
   * cash. Undefined where the rule is off. Above the early return, like every hook here.
   */
  const establishments = useMemo(() => {
    if (!boardView || !upgradesOn(boardView)) return undefined;
    const out: Partial<Record<PortId, { captainId: string; tier: 1 | 2 | 3 }[]>> = {};
    for (const c of boardView.captains) {
      for (const port of c.agents ?? []) {
        const tier = establishmentAt(boardView, c.id, port);
        if (tier > 0) (out[port] ??= []).push({ captainId: c.id, tier: tier as 1 | 2 | 3 });
      }
    }
    return out;
  }, [boardView]);
  const wharfShips = useMemo(() => {
    if (!boardView || !upgradesOn(boardView)) return undefined;
    return new Set(boardView.ships.filter(sh => atWharf(boardView, sh)).map(sh => sh.id));
  }, [boardView]);
  const boardEvents = useBoardEvents({
    log: boardView?.log ?? null,
    ships: boardView?.ships ?? [],
    captains: boardView?.captains ?? [],
    action: replay.frame?.action ?? null,
    viewerId: online ? online.captainId : captain?.kind === 'human' ? captain.id : null,
  });
  // The ship's bell at the top of each of a human captain's turns.
  const bellKey = state && captain?.kind === 'human' && state.phase === 'roll' ? `${state.id}|${state.turn}` : null;
  useEffect(() => {
    if (bellKey) play('bell');
  }, [bellKey]);

  /**
   * Standing orders (components/hud/standingOrders.ts): a voyage of several ports plotted for one
   * ship, kept in this browser. `plotting` is the plan being drawn: while it is set, a port clicked
   * on the chart is added to it rather than chosen as the next port.
   */
  const standing = useStandingOrders(id);
  const [plotting, setPlotting] = useState<{ shipId: string; ports: PortId[] } | null>(null);
  const fleetSig = state ? state.ships.map(sh => `${sh.id}@${sh.location ?? '-'}`).join(',') : '';
  useEffect(() => {
    if (state) standing.reconcile(state.ships);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fleetSig]);
  // Each turn she lies at a port with orders, her next port is offered pre-selected. Never issued:
  // the player still presses Cast off.
  const selShip = state?.ships.find(sh => sh.id === selectedShipId) ?? null;
  const nextLeg = selShip ? standing.orders[selShip.id]?.[0] ?? null : null;
  const offerKey =
    state && captain?.kind === 'human' && selShip?.location && selShip.ownerId === captain.id && nextLeg && nextLeg !== selShip.location && !plotting && (state.phase === 'roll' || state.phase === 'act')
      ? `${selShip.id}|${selShip.location}|${state.turn}|${state.phase}|${nextLeg}`
      : null;
  useEffect(() => {
    if (!offerKey || !nextLeg) return;
    setTargetPort(nextLeg);
    setFocusedContract(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerKey]);
  // Plotting belongs to one ship and one seat: a new turn or another selection ends it.
  useEffect(() => {
    setPlotting(p => (p && p.shipId !== selectedShipId ? null : p));
  }, [selectedShipId]);
  useEffect(() => {
    setPlotting(null);
  }, [state?.activeIndex]);

  /**
   * Round four. Group selection (phase 2, tea-race-element-design.md 7.1): `group` holds every
   * selected ship once two or more are selected (the first is `selectedShipId`, whose card and
   * course the screen shows); empty means a single selection, exactly as before. Shift-click on a
   * ship adds or drops her; the chart's marquee selects the viewer's ships inside it. Whether Shift
   * was held is read from the press itself, so the chart needs no new click signature.
   */
  const [group, setGroup] = useState<string[]>([]);
  const shiftHeld = useRef(false);
  // Cleared every render below (the state is the truth once React has caught up); see selectionNow.
  const selNow = useRef<string[] | null>(null);
  selNow.current = null;
  useEffect(() => {
    const onDown = (e: PointerEvent | MouseEvent) => {
      shiftHeld.current = e.shiftKey;
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('click', onDown, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('click', onDown, true);
    };
  }, []);
  // A group belongs to one seat; a ship sold or lost drops out of it.
  const mySig = myShips.map(sh => sh.id).join(',');
  useEffect(() => {
    setGroup(g => {
      const kept = g.filter(gid => myShips.some(sh => sh.id === gid));
      return kept.length > 1 ? (kept.length === g.length ? g : kept) : [];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mySig]);
  useEffect(() => {
    setGroup([]);
  }, [state?.activeIndex]);
  /** What the HUD itself has to say this turn (a group order's summary), shown atop the alerts. */
  const [notes, setNotes] = useState<HudNote[]>([]);
  useEffect(() => {
    setNotes([]);
  }, [state?.turn]);
  /** Saved groups (Ctrl+Shift+1 to 3, recalled with 1 to 3), kept per captain in this browser. */
  const savedGroups: GroupSlotsState = useSavedGroups(id, captain?.id ?? null);
  /** The command card's popovers: the goods picker for Load, the sale picker, the ship classes. */
  const [picker, setPicker] = useState<'load' | 'sell' | 'buy' | 'berth' | 'raid' | 'warehouse' | null>(null);
  useEffect(() => {
    setPicker(null);
  }, [state?.turn, state?.phase, selectedShipId]);

  if (!state) {
    return (
      <LoadingScreen
        motif="clipper"
        caption="Loading the voyage…"
        error={error === SESSION_EXPIRED ? SIGN_IN_AGAIN : error}
        actions={
          error === SESSION_EXPIRED ? (
            <Button tone="primary" onClick={() => { clearToken(); navigate('/'); }}>Sign in again</Button>
          ) : (
            <>
              {id && <Button tone="primary" onClick={() => void loadGame(id)}>Try again</Button>}
              <Button onClick={() => navigate('/')}>Back to the lobby</Button>
            </>
          )
        }
      />
    );
  }

  const selectedShip = state.ships.find(s => s.id === selectedShipId) ?? null;
  /**
   * What the shared board shows: the real state, or a step of the computer captains' turns while
   * they are being replayed. Only the public board follows the replay — the chart, the exchange,
   * the table and the log. Your own panels and the turn controls always read the real state, so
   * nothing you can do is ever behind the playback.
   */
  const view = replay.frame?.state ?? state;
  const replayCaptain = replay.frame ? view.captains.find(c => c.id === replay.frame!.captainId) ?? null : null;
  const replayText = replay.frame && replayCaptain ? replay.frame.text : null;
  const priceFor = priceLookup(state, captain?.id ?? '');
  const isHuman = mine;
  const canAct = state.phase === 'act' && isHuman;

  const mustRoll = state.phase === 'roll' && isHuman;
  const over = state.phase === 'over';
  const season = (state.hazards?.weather ?? false) ? seasonOf(state.round) : null;

  /** Where a voyage plotted from here starts: her berth, or the end of the passage she is on. */
  const plotFrom: PortId | null = selectedShip
    ? selectedShip.location ?? (selectedShip.voyage ? selectedShip.voyage.route[selectedShip.voyage.route.length - 1] ?? null : null)
    : null;
  const shipOrders = selectedShip ? standing.orders[selectedShip.id] ?? null : null;
  /** The course drawn on the chart: what the selected ship is running, or what she's being sent on,
   *  continued through her standing orders (or the plan being drawn). */
  const plannedRoute: PortId[] | null = (() => {
    if (plotting && selectedShip && plotFrom) return pathThrough(plotFrom, plotting.ports) ?? [plotFrom];
    const base = baseRoute();
    if (!shipOrders || !selectedShip) return base;
    const end = base ? base[base.length - 1] : plotFrom;
    if (!end) return base;
    const rest = pathThrough(end, shipOrders);
    return rest ? [...(base ?? [end]), ...rest.slice(1)] : base;
  })();
  function baseRoute(): PortId[] | null {
    if (!selectedShip) return null;
    if (selectedShip.voyage) return [selectedShip.voyage.legFrom, ...selectedShip.voyage.route];
    if (selectedShip.location && targetPort && targetPort !== selectedShip.location) {
      // Draw the course she would actually be given: fastest in this season when there is weather,
      // shortest when there is not.
      const route = season
        ? planFastestRoute(selectedShip.location, targetPort, season, selectedShip.fittings?.copper)
        : planRoute(selectedShip.location, targetPort);
      return route ? [selectedShip.location, ...route.path] : null;
    }
    if (focusedContract) {
      const from = selectedShip.location;
      if (!from) return null;
      const carrying = selectedShip.hold.some(lot => lot.good === focusedContract.good);
      // Empty, she wants the nearest port that stocks it — the card names a buyer, not a seller.
      const to = carrying
        ? focusedContract.destination
        : sourcesFor(focusedContract.good, from)[0];
      if (!to) return null;
      const route = planRoute(from, to);
      return route ? [from, ...route.path] : null;
    }
    return null;
  }

  const winner = state.winnerId ? state.captains.find(c => c.id === state.winnerId) : null;

  /** A run the tour could teach from where the fleet stands right now, or null if there isn't one
   *  (nothing affordable, nothing reachable, or every ship at sea). Cheap enough to recompute. */
  const tourCandidate: TourPlan | null = (() => {
    if (!captain || !isHuman || over || online) return null;
    const docked = myShips.find(sh => sh.location) ?? null;
    return docked ? planFirstRun(state, captain, docked, priceFor) : null;
  })();

  const tourOwner = tourPlan ? state.captains.find(c => c.id === tourPlan.captainId) ?? null : null;
  const insetPx = layout.sheet
    ? { left: 0, right: 0, bottom: exchangeOpen || ordersOpen ? Math.round((boardRef.current?.clientHeight ?? window.innerHeight) * 0.58) : 0 }
    : {
        left: exchangeOpen ? layout.exchangeWidth + 20 : 0,
        right: ordersOpen ? layout.ordersWidth + 20 : 0,
        bottom: 0,
      };
  /**
   * What the chart keeps clear when it centres and keeps things in view: the panels (insetPx), plus
   * on a wide screen the alert feed down the left (and the exchange launcher above it) while it is
   * open, so port names never settle under them. The feed is 250px wide at 12px from the edge.
   */
  const feedShown = !over && !layout.sheet && alertsOpen;
  /**
   * The band along the chart's top held by the launchers (and, beneath them, the Gazette and the replay
   * bar): on a phone the exchange launcher's row (12px from the edge, 40px tall, 12px clear), on a wide
   * screen the same while either launcher is out. Port names, floats and the fit keep below it.
   */
  const launcherBand = layout.sheet ? 64 : !exchangeOpen || !ordersOpen ? 60 : 0;
  const mapInset = { ...(feedShown ? { ...insetPx, left: insetPx.left + 12 + 268 + 8 } : insetPx), top: launcherBand };
  const focusPort = targetPort ?? selectedShip?.location ?? myShips.find(sh => sh.location)?.location ?? null;

  // The race, if one is running. Plain values, not a hook — this is below the early return.
  const race = openRace(view);
  const chartRace = race
    ? {
        ports: TEA_RACE_PORTS,
        finish: RACE_FINISH,
        runners: new Set(view.ships.filter(sh => raceLots(sh, race).length > 0).map(sh => sh.id)),
      }
    : null;

  // --- The HUD's commands -------------------------------------------------------------------
  // Every one calls what the panels already call: the same dispatch, the same selection setters,
  // or a click on the panel's own button, so the rules and the tour see exactly what they did.
  const phone = layout.sheet;
  const selectShip = (shipId: string) => {
    // As the fleet panel's own onSelect does. A plain selection ends any group.
    setSelectedShipId(shipId);
    setTargetPort(null);
    setGroup([]);
    selNow.current = [shipId];
  };
  /**
   * The selection as it stands right now, kept in step synchronously so two presses inside one
   * render (a fast Shift-click, then another) build on each other rather than on a stale render.
   */
  const selectionNow = (): string[] => selNow.current ?? (group.length > 1 ? group : selectedShipId ? [selectedShipId] : []);
  const applySelection = (next: string[]) => {
    selNow.current = next;
    if (next.length === 0) return;
    if (next.length === 1) {
      setGroup([]);
      if (next[0] !== selectedShipId) {
        setSelectedShipId(next[0]);
        setTargetPort(null);
      }
      return;
    }
    setGroup(next);
    if (!next.includes(selectedShipId ?? '')) setSelectedShipId(next[0]);
  };
  /** Shift-click: add one of your ships to the selection, or drop her from it. */
  const toggleInGroup = (shipId: string) => {
    const base = selectionNow();
    applySelection(base.includes(shipId) ? base.filter(x => x !== shipId) : [...base, shipId]);
  };
  /**
   * The chart's marquee: the viewer's ships inside it, added to the selection (Ctrl or Cmd held, or a
   * Shift-click on one ship, which the chart reports as a one-ship additive box) or replacing it. A
   * Shift-click on a ship already selected drops her, as an RTS does.
   */
  const boxSelect = (ids: string[], additive: boolean) => {
    const mine = ids.filter(x => myShips.some(sh => sh.id === x));
    if (mine.length === 0) return;
    if (additive && mine.length === 1) {
      toggleInGroup(mine[0]);
      return;
    }
    const base = additive ? selectionNow() : [];
    applySelection([...new Set([...base, ...mine])]);
  };
  const cycleShip = (dir: 1 | -1) => {
    if (myShips.length === 0) return;
    const i = myShips.findIndex(sh => sh.id === selectedShipId);
    selectShip(myShips[(i + dir + myShips.length) % myShips.length].id);
  };
  const centreOn = (shipId: string | null) => {
    const sh = shipId ? state.ships.find(x => x.id === shipId) : null;
    const p = sh ? shipPoint(sh) : null;
    if (p) jump(p.x, p.y);
  };
  const roll = () => {
    if (mustRoll) dispatch({ type: 'ROLL' });
  };
  const endTurn = () => {
    // One extra click, never a block: waiting in port for cash or a better card is a real move, so
    // the warning must be dismissible by simply repeating yourself.
    if ((awaiting.length > 0 || offers.length > 0) && !confirmingEnd) {
      setConfirmingEnd(true);
      return;
    }
    setConfirmingEnd(false);
    setOrdersOpen(false);
    replay.arm(state);
    dispatch({ type: 'END_TURN' });
  };

  const notYours = !isHuman ? `${captain?.name ?? 'Another captain'} is at the helm` : over ? 'The voyage is over' : null;
  const docked = selectedShip?.location ?? null;
  const slots = selectedShip ? slotsOf(selectedShip.shipClass) : 0;
  const needsShip = !selectedShip ? 'Choose a ship first' : null;
  const actReason = notYours ?? (mustRoll ? 'Roll for the wind first' : !canAct ? 'Not now' : null);

  /**
   * The selection the orders go to: the group when two or more ships are selected, else the one ship.
   * Only the viewer's own ships are ever in it.
   */
  const selection: Ship[] = group.length > 1
    ? group.map(gid => myShips.find(sh => sh.id === gid)).filter((sh): sh is Ship => !!sh)
    : selectedShip && selectedShip.ownerId === captain?.id ? [selectedShip] : [];
  const grouped = selection.length > 1;

  /**
   * Saved groups. 1 to 3 recall slot N when it still holds any of your ships (one left is a plain
   * selection), else select your Nth ship as the keys always did. Ctrl+Shift+N keeps the selection.
   */
  const groupIds = (n: number) => (savedGroups.slots[n] ?? []).filter(gid => myShips.some(sh => sh.id === gid));
  const recallGroup = (n: number): boolean => {
    const ids = groupIds(n);
    if (ids.length === 0) return false;
    applySelection(ids);
    return true;
  };
  const saveGroup = (n: number) => {
    const ids = selection.map(sh => sh.id);
    if (ids.length === 0) return;
    savedGroups.setSlot(n, ids);
    note(`Group ${n + 1} kept: ${selection.map(sh => sh.name).join(', ')}. Press ${n + 1} to bring ${ids.length === 1 ? 'her' : 'them'} back.`);
  };
  const selectionKey = [...selection.map(sh => sh.id)].sort().join(',');
  const groupSlots: GroupSlot[] = savedGroups.slots.map((_, i) => {
    const ids = groupIds(i);
    return {
      index: i,
      count: ids.length,
      active: ids.length > 0 && [...ids].sort().join(',') === selectionKey,
      names: ids.map(gid => myShips.find(sh => sh.id === gid)?.name ?? '').join(', '),
    };
  });

  /** Whether the rules would take an action now: an illegal action returns the very same state. */
  const legal = (action: GameAction) => processAction(state, action) !== state;
  const note = (text: string, tone?: HudNote['tone']) => setNotes(n => [{ id: Date.now() + n.length, text, tone }, ...n].slice(0, 3));
  /** What an action would move the active captain's cash by (a sale's takings, a lading's price). */
  const cashDelta = (action: GameAction) => {
    const next = processAction(state, action);
    if (next === state || !captain) return null;
    return (next.captains.find(c => c.id === captain.id)?.cash ?? captain.cash) - captain.cash;
  };

  /**
   * Issue one order per ship, in ship order, through the same dispatch the panels use. Each is tried
   * against the state the earlier ones leave (the reducer is pure), so a ship the rules refuse is
   * skipped rather than dispatched, and the feed gets one line saying what was done and skipped.
   */
  const runEach = (verb: string, items: { ship: Ship; action: GameAction | null; why?: string }[]) => {
    let s: GameState = state;
    const done: string[] = [];
    const skipped: string[] = [];
    for (const it of items) {
      const next = it.action ? processAction(s, it.action) : s;
      if (!it.action || next === s) {
        skipped.push(`${it.ship.name}${it.why ? ` (${it.why})` : ''}`);
        continue;
      }
      dispatch(it.action);
      s = next;
      done.push(it.ship.name);
    }
    if (items.length > 1 || skipped.length) {
      const parts = [done.length ? `${verb}: ${done.join(', ')}.` : `${verb}: no ship could.`];
      if (skipped.length) parts.push(`Skipped ${skipped.join(', ')}.`);
      note(parts.join(' '), done.length === 0 ? 'loss' : skipped.length ? 'warn' : undefined);
    }
  };

  /** The course a ship would be given to `to`: fastest this season under weather, else shortest. */
  const courseFor = (sh: Ship, to: PortId) => {
    if (!sh.location || sh.location === to) return null;
    const route = season ? planFastestRoute(sh.location, to, season, sh.fittings?.copper) : planRoute(sh.location, to);
    return route ?? planRoute(sh.location, to);
  };

  // --- Cast off: SAIL_TO for the port chosen on the chart, exactly as the panel's Cast off sends it.
  const castAction = (sh: Ship): GameAction | null => {
    const c = targetPort ? courseFor(sh, targetPort) : null;
    return c && targetPort ? { type: 'SAIL_TO', shipId: sh.id, destination: targetPort, via: c.path } : null;
  };
  const castReason = grouped
    ? actReason ?? (!targetPort ? 'Choose a port on the chart' : selection.some(sh => { const a = castAction(sh); return a && legal(a); }) ? null : 'None of them can sail there')
    : actReason ?? needsShip ?? (!docked ? 'She is at sea' : !targetPort || targetPort === docked ? 'Choose a port on the chart' : !courseFor(selectedShip!, targetPort) ? 'No sea route there' : !legal(castAction(selectedShip!)!) ? 'She cannot sail there now' : null);
  const castOff = () => {
    if (castReason || !targetPort) return;
    if (grouped) runEach(`Cast off for ${portName(targetPort)}`, selection.map(sh => ({ ship: sh, action: castAction(sh), why: !sh.location ? 'at sea' : sh.location === targetPort ? 'already there' : 'no route' })));
    else {
      const a = castAction(selectedShip!);
      if (a) dispatch(a);
    }
    // As the panel's own Cast off does (onClearTarget).
    setTargetPort(null);
  };

  // --- Load: BUY_CARGO, as the panel's load buttons send it. One lot per press (per ship in a group).
  const loadGoods: GoodId[] = [...new Set(selection.flatMap(sh => (sh.location ? PORT_BY_ID[sh.location]?.supplies ?? [] : [])))];
  const loadOptions = loadGoods.map(good => {
    const ships = selection.filter(sh => sh.location && PORT_BY_ID[sh.location]?.supplies.includes(good));
    const ok = ships.filter(sh => legal({ type: 'BUY_CARGO', shipId: sh.id, good }));
    const first = ships[0];
    const price = first?.location ? priceFor(first.location, good) : 0;
    const wanted = state.contracts.some(c => c.good === good && c.fills.length < 2);
    const why = ok.length ? null : ships.every(sh => sh.hold.length >= slotsOf(sh.shipClass)) ? 'Hold full' : (captain?.cash ?? 0) < price ? `Needs ${money(price)}` : 'Not loading here';
    return { good, ships, ok, price, wanted, why };
  });
  const loadable = loadOptions.filter(o => o.ok.length > 0);
  /**
   * Contested quays (round six, bible 8.2; the rule is sim/quays.ts): a ship in the roads off a full
   * quay can neither load nor land until she has a berth, and may bid for one (BID_BERTH).
   */
  const contested = contestedOn(state);
  const inRoads = contested && !grouped && !!selectedShip?.roads && selectedShip.location !== null;
  const roadsPort = inRoads ? selectedShip!.location! : null;
  const harbourPrice = roadsPort ? berthPrice(state, roadsPort) : 0;
  const berthVictim = inRoads ? berthTarget(state, selectedShip!.id) : null;
  const roadsReason = inRoads ? 'In the roads: no berth' : null;
  const bidReason = actReason ?? (grouped ? 'One ship at a time' : needsShip ?? (!docked ? 'She is at sea' : !inRoads ? 'She has a berth' : bidRefusal(state, selectedShip!.id)));
  const loadReason = actReason ?? roadsReason ?? (selection.length === 0 ? 'Choose a ship first'
    : grouped ? (loadable.length ? null : selection.every(sh => !sh.location) ? 'They are all at sea' : 'Nothing any of them can load')
    : !docked ? 'She is at sea' : selectedShip!.hold.length >= slots ? 'Her hold is full' : (PORT_BY_ID[docked]?.supplies.length ?? 0) === 0 ? 'Nothing to load here' : loadable.length === 0 ? (portStruck(state, docked) ? 'The port is struck' : loadOptions.some(o => o.why?.startsWith('Needs')) ? 'Not enough money' : 'Nothing to load here') : null);
  const loadGood = (good: GoodId) => {
    const opt = loadOptions.find(o => o.good === good);
    if (!opt) return;
    if (grouped) runEach(`Loaded ${goodName(good)}`, selection.map(sh => ({ ship: sh, action: opt.ships.includes(sh) ? { type: 'BUY_CARGO', shipId: sh.id, good } : null, why: !sh.location ? 'at sea' : opt.ships.includes(sh) ? (sh.hold.length >= slotsOf(sh.shipClass) ? 'hold full' : 'cannot pay') : 'not sold there' })));
    else dispatch({ type: 'BUY_CARGO', shipId: selectedShip!.id, good });
  };
  const load = () => {
    if (loadReason) return;
    // One good on offer, one ship: it loads at once, as its own button would. Otherwise, choose.
    if (!grouped && loadable.length === 1 && loadOptions.length === 1) loadGood(loadable[0].good);
    else setPicker(p => (p === 'load' ? null : 'load'));
  };

  // --- Sell: DELIVER a commission (the panel's Land buttons), or SELL_CARGO at the quay.
  type SaleOption = { key: string; label: string; action: GameAction; takings: number | null; land: boolean };
  const salesFor = (sh: Ship): SaleOption[] => {
    if (!sh.location) return [];
    const out: SaleOption[] = [];
    for (const c of state.contracts) {
      if (c.destination !== sh.location || c.fills.length >= 2 || !sh.hold.some(l => l.good === c.good)) continue;
      const action: GameAction = { type: 'DELIVER', shipId: sh.id, contractId: c.id };
      if (!legal(action)) continue;
      const units = sh.hold.filter(l => l.good === c.good).length;
      out.push({ key: `land-${c.id}`, label: `Land ${units} \u00d7 ${goodName(c.good)} on the commission`, action, takings: cashDelta(action), land: true });
    }
    if (state.hazards?.quaysideSales) {
      for (const good of [...new Set(sh.hold.map(l => l.good))]) {
        const action: GameAction = { type: 'SELL_CARGO', shipId: sh.id, good };
        if (!legal(action)) continue;
        const units = sh.hold.filter(l => l.good === good).length;
        out.push({ key: `sell-${good}`, label: `Sell ${units} \u00d7 ${goodName(good)} at the quay`, action, takings: cashDelta(action), land: false });
      }
    }
    return out;
  };
  const sales = !grouped && selectedShip ? salesFor(selectedShip) : [];
  const groupLandings = grouped ? selection.map(sh => ({ ship: sh, best: salesFor(sh).filter(o => o.land).sort((x, y) => (y.takings ?? 0) - (x.takings ?? 0))[0] ?? null })) : [];
  const landsHere = !grouped && sales.some(o => o.land);
  const sellReason = actReason ?? roadsReason ?? (selection.length === 0 ? 'Choose a ship first'
    : grouped ? (groupLandings.some(g => g.best) ? null : 'No commission any of them can land')
    : !docked ? 'She is at sea' : selectedShip!.hold.length === 0 ? 'Her hold is empty' : sales.length === 0 ? (portStruck(state, docked) ? 'The port is struck' : 'No buyer for her cargo here') : null);
  const sell = () => {
    if (sellReason) return;
    if (grouped) runEach('Landed', groupLandings.map(g => ({ ship: g.ship, action: g.best?.action ?? null, why: !g.ship.location ? 'at sea' : 'nothing to land' })));
    else if (sales.length === 1) dispatch(sales[0].action);
    else setPicker(p => (p === 'sell' ? null : 'sell'));
  };

  // --- The design orders, offered only where the game has the rule.
  const hz = state.hazards;
  const insureOn = !!hz?.piracy;
  const anyUninsured = selection.some(sh => !sh.insured);
  const insureReason = notYours ?? (!canAct && !mustRoll ? 'Not now' : !canAct ? 'Roll for the wind first' : selection.length === 0 ? 'Choose a ship first' : null);
  const insure = () => {
    if (insureReason) return;
    const insured = grouped ? anyUninsured : !selectedShip!.insured;
    runEach(insured ? 'Insured' : 'Policy closed', selection.map(sh => ({ ship: sh, action: (sh.insured ?? false) === insured ? null : { type: 'SET_INSURANCE', shipId: sh.id, insured }, why: insured ? 'already insured' : 'not insured' })));
  };

  const crackOn = !!hz?.pressSail;
  const crackReason = actReason ?? (grouped ? 'One ship at a time' : needsShip ?? (state.crackedOn?.[selectedShip!.id] !== undefined ? 'Driven this turn already' : selectedShip!.damaged ? 'She is damaged' : !canCrackOn(state, selectedShip!) ? 'She cannot be driven now' : null));
  const doCrackOn = () => !crackReason && dispatch({ type: 'CRACK_ON', shipId: selectedShip!.id });

  const repairOn = !!(hz?.pressSail || hz?.encounters);
  const repairReason = actReason ?? (grouped ? 'One ship at a time' : needsShip ?? (!selectedShip!.damaged ? 'She is sound' : !docked ? 'She is at sea' : !legal({ type: 'REPAIR_SHIP', shipId: selectedShip!.id }) ? (portStruck(state, docked) ? 'The port is struck' : `Needs ${money(REPAIR_PRICE)}`) : null));
  const doRepair = () => !repairReason && dispatch({ type: 'REPAIR_SHIP', shipId: selectedShip!.id });

  const classesOn = !!hz?.shipClasses;
  const hulls = (classesOn ? (Object.keys(SHIP_CLASSES) as ShipClassId[]) : [DEFAULT_SHIP_CLASS]).map(id => ({ id, hull: SHIP_CLASSES[id], ok: legal({ type: 'BUY_SHIP', shipClass: id }) }));
  const cheapest = Math.min(...hulls.map(h => h.hull.price));
  const buyReason = actReason ?? (myShips.length >= MAX_SHIPS ? `Fleet full at ${MAX_SHIPS} ships` : !hulls.some(h => h.ok) ? `Needs ${money(cheapest)}` : null);
  const buyShip = () => {
    if (buyReason) return;
    if (hulls.length === 1) dispatch({ type: 'BUY_SHIP', shipClass: hulls[0].id });
    else setPicker(p => (p === 'buy' ? null : 'buy'));
  };

  /** Start drawing a plan for the selected ship, or finish the one being drawn (an empty plan clears). */
  const togglePlot = () => {
    if (plotting) {
      standing.setPlan(plotting.shipId, plotting.ports.length ? plotting.ports : null);
      setPlotting(null);
      // Offer the first leg at once, as each later turn will.
      const first = plotting.ports[0];
      const sh = state.ships.find(x => x.id === plotting.shipId);
      if (first && sh?.location && first !== sh.location) setTargetPort(first);
      return;
    }
    if (!selectedShip) return;
    setPlotting({ shipId: selectedShip.id, ports: [] });
    setFocusedContract(null);
  };
  const cancelOrders = () => {
    if (plotting) setPlotting(null);
    else if (selectedShip) {
      standing.setPlan(selectedShip.id, null);
      setTargetPort(null);
    }
  };
  const plotDisabled = !plotting && (!!replay.frame || !selectedShip || selectedShip.ownerId !== captain?.id || !isHuman || over || !plotFrom || grouped);

  const cmdRoll: Command = {
    id: 'cmd-roll',
    icon: 'roll',
    label: 'Roll',
    hotkey: 'R',
    onClick: roll,
    disabled: !mustRoll || !!replay.frame,
    reason: replay.frame ? 'Watching the rivals' : notYours ?? (state.phase === 'act' ? 'Rolled this turn' : 'Not now'),
  };
  const cmdCast: Command = {
    id: 'cmd-cast-off',
    icon: 'castOff',
    label: targetPort && !castReason ? `Cast off: ${portName(targetPort)}` : 'Cast off',
    // Narrow tiles: the port moves to the detail line, then the verb shortens (a phone at 320).
    shortLabels: targetPort && !castReason ? ['Cast off', 'Sail'] : ['Sail'],
    detail: targetPort && !castReason ? portName(targetPort) : undefined,
    detailWhenShort: true,
    hotkey: 'O',
    onClick: castOff,
    disabled: !!castReason,
    reason: castReason ?? undefined,
    phone: true,
  };
  const cmdLoad: Command = { id: 'cmd-load', icon: 'load', label: 'Load', hotkey: 'L', onClick: load, disabled: !!loadReason, reason: loadReason ?? undefined, pressed: picker === 'load' ? true : undefined, phone: true };
  const cmdSell: Command = { id: 'cmd-sell', icon: 'sell', label: grouped || landsHere ? 'Land' : 'Sell', hotkey: 'S', onClick: sell, disabled: !!sellReason, reason: sellReason ?? undefined, pressed: picker === 'sell' ? true : undefined, phone: true };
  const cmdPlot: Command = {
    id: 'cmd-plot',
    iconNode: <IconPlot size={20} />,
    label: plotting ? `Done (${plotting.ports.length})` : shipOrders ? 'Re-plot' : 'Plot voyage',
    shortLabels: plotting ? [`Done ${plotting.ports.length}`] : ['Plot'],
    hotkey: 'V',
    onClick: () => togglePlot(),
    disabled: plotDisabled,
    reason: replay.frame ? 'Watching the rivals' : notYours ?? (grouped ? 'One ship at a time' : needsShip ?? 'Not now'),
  };
  // In the roads her Load slot becomes the bid (she cannot load there anyway); H opens it any time.
  // Ports where a ship waits in the roads off a full quay.
  const contestedPorts = contested
    ? [...new Set(view.ships.filter(sh => sh.roads && sh.location !== null && sh.location !== undefined).map(sh => sh.location as PortId))]
    : undefined;
  const cmdBerth: Command | null = contested
    ? {
        id: 'cmd-berth',
        iconNode: <IconContested size={20} />,
        label: 'Bid for a berth',
        shortLabels: ['Bid', 'Berth'],
        hotkey: 'H',
        onClick: () => { if (!bidReason) setPicker(p => (p === 'berth' ? null : 'berth')); },
        disabled: !!bidReason,
        reason: bidReason ?? undefined,
        pressed: picker === 'berth' ? true : undefined,
        phone: true,
      }
    : null;
  /**
   * Escorts and privateers (round seven, bible 8.3; the rule is sim/privateers.ts). Shown only while the
   * rule is in force. Each order is disabled with the reader's own refusal, and enabled only when the
   * reducer would take it. At sea her Load and Sell slots are dead (she can do neither there), so a
   * privateer's Raid takes the Load slot and, on the turn she clears port, the Escort takes the Sell
   * slot, exactly as the bid takes Load in the roads; otherwise all three are under More.
   */
  const privOn = privateersOn(state);
  const pShip = privOn && !grouped && selectedShip && selectedShip.ownerId === captain?.id ? selectedShip : null;
  const pAtSea = !!pShip && pShip.location === null;
  const escortCost = pShip ? escortFee(state, pShip) : 0;
  const escortWater = pShip ? escortRisk(state, pShip) : 0;
  const waterWord = escortWater >= 0.5 ? 'High risk' : escortWater >= 0.25 ? 'Some risk' : 'Low risk';
  const escortReason = !privOn ? null : actReason ?? (grouped ? 'One ship at a time' : needsShip ?? (!pShip ? 'Not now' : escortRefusal(state, pShip.id) ?? (legal({ type: 'HIRE_ESCORT', shipId: pShip.id }) ? null : 'Not now')));
  const cmdEscort: Command | null = privOn
    ? {
        id: 'cmd-escort',
        iconNode: <IconEscort size={20} />,
        label: pShip?.escorted ? 'Escorted' : escortCost > 0 ? `Escort ${money(escortCost)}` : 'Escort',
        shortLabels: pShip?.escorted ? ['Escort'] : escortCost > 0 ? ['Escort'] : [],
        hotkey: 'G',
        onClick: () => { if (!escortReason && pShip) dispatch({ type: 'HIRE_ESCORT', shipId: pShip.id }); },
        disabled: !!escortReason,
        reason: escortReason ?? undefined,
        detail: `Covers ${waterWord.toLowerCase()}`,
        pressed: pShip?.escorted ? true : undefined,
        phone: true,
      }
    : null;
  const marqueHolder = privOn && captain ? privateerOf(state, captain.id) : null;
  const marqueReason = !privOn ? null : actReason ?? (grouped ? 'One ship at a time' : needsShip ?? (!pShip ? 'Not now' : marqueRefusal(state, pShip.id) ?? (legal({ type: 'TAKE_MARQUE', shipId: pShip.id }) ? null : 'Not now')));
  const cmdMarque: Command | null = privOn
    ? {
        id: 'cmd-marque',
        iconNode: <IconMarque size={20} />,
        label: pShip?.marque ? 'Letter held' : 'Letter of marque',
        shortLabels: pShip?.marque ? ['Letter'] : ['Marque'],
        hotkey: 'M',
        onClick: () => { if (!marqueReason && pShip) dispatch({ type: 'TAKE_MARQUE', shipId: pShip.id }); },
        disabled: !!marqueReason,
        reason: marqueReason ?? undefined,
        detail: marqueHolder && marqueHolder.id !== pShip?.id ? `${money(MARQUE_FEE)}, moves from ${marqueHolder.name}` : money(MARQUE_FEE),
        pressed: pShip?.marque ? true : undefined,
      }
    : null;
  const raidList = pShip ? raidTargets(state, pShip.id) : [];
  const raidReason = !privOn ? null : actReason ?? (grouped ? 'One ship at a time' : needsShip ?? (!pShip ? 'Not now' : raidRefusal(state, pShip.id)));
  const raidOnCard = !!pShip?.marque && pAtSea;
  const escortOnCard = pAtSea && pShip!.sailedTurn === state.turn;
  const cmdRaid: Command | null = privOn
    ? {
        id: 'cmd-raid',
        iconNode: <IconRaid size={20} />,
        label: 'Raid',
        hotkey: 'X',
        onClick: () => { if (!raidReason) setPicker(p => (p === 'raid' ? null : 'raid')); },
        disabled: !!raidReason,
        reason: raidReason ?? undefined,
        detail: `${raidList.length} in reach`,
        pressed: picker === 'raid' ? true : undefined,
        phone: true,
      }
    : null;
  /** Whether the chart draws the selected privateer's reach: while the picker is open, or she can raid. */
  const raidArc = pShip && raidOnCard && (picker === 'raid' || !raidReason) ? { shipId: pShip.id, reach: RAID_REACH } : null;
  const privMore: Command[] = [
    ...(cmdEscort && !escortOnCard ? [cmdEscort] : []),
    ...(cmdMarque ? [cmdMarque] : []),
    ...(cmdRaid && !raidOnCard ? [cmdRaid] : []),
  ];
  /**
   * Port upgrades (round eight, bible 8.4; the rule is sim/upgrades.ts). When the selected ship lies at
   * a quay where her owner has a warehouse, a Store/Take order (U) opens a picker of the goods she can
   * put ashore and the lots she can take aboard, each checked with the reducer. Under More on every
   * screen (the card's ten slots are full), first in its list while she lies there.
   */
  const whOn = upgradesOn(state);
  const whShip = whOn && !grouped && selectedShip && selectedShip.ownerId === captain?.id ? selectedShip : null;
  const whPort = whShip?.location && !whShip.roads && establishmentAt(state, whShip.ownerId, whShip.location) >= 2 ? whShip.location : null;
  const whStruck = whPort ? portStruck(state, whPort) : false;
  const whLots = whPort && whShip ? warehouseAt(state, whShip.ownerId, whPort) : [];
  const whChoices = whShip && whPort
    ? [
        ...[...new Set(whShip.hold.map(l => l.good))].map(good => {
          const action: GameAction = { type: 'STORE_CARGO', shipId: whShip.id, good };
          const refusal = storeRefusal(state, whShip.id, good, whStruck);
          const lot = whShip.hold.find(l => l.good === good)!;
          return { key: `store-${good}`, store: true, good, paid: lot.paid, action, ok: refusal === null && legal(action), why: refusal ?? 'Not now' };
        }),
        ...[...new Set(whLots.map(l => l.good))].map(good => {
          const action: GameAction = { type: 'TAKE_CARGO', shipId: whShip.id, good };
          const refusal = takeRefusal(state, whShip.id, good, whStruck);
          const lot = whLots.find(l => l.good === good)!;
          return { key: `take-${good}`, store: false, good, paid: lot.paid, action, ok: refusal === null && legal(action), why: refusal ?? 'Not now' };
        }),
      ]
    : [];
  const whReason = !whOn ? null : actReason ?? (grouped ? 'One ship at a time' : needsShip ?? (!docked ? 'She is at sea' : whShip?.roads ? 'In the roads: no berth' : !whPort ? 'No warehouse of hers here' : whStruck ? 'The dockers are out' : whChoices.length === 0 ? 'Nothing to move' : null));
  const cmdWarehouse: Command | null = whOn
    ? {
        id: 'cmd-warehouse',
        iconNode: <IconWarehouse size={20} />,
        label: 'Store / Take',
        shortLabels: ['Store'],
        hotkey: 'U',
        onClick: () => {
          if (whReason) return;
          setPicker(p => (p === 'warehouse' ? null : 'warehouse'));
        },
        disabled: !!whReason,
        reason: whReason ?? undefined,
        detail: whPort ? `${whLots.length} of ${WAREHOUSE_LOTS} ashore` : undefined,
        pressed: picker === 'warehouse' ? true : undefined,
      }
    : null;
  const cmdInsure: Command | null = insureOn
    ? { id: 'cmd-insure', iconNode: <IconInsure size={20} />, label: grouped ? (anyUninsured ? 'Insure all' : 'Close policies') : selectedShip?.insured ? 'Insured' : 'Insure', shortLabels: grouped ? (anyUninsured ? ['Insure'] : ['Close all', 'Close']) : ['Insure'], hotkey: 'I', onClick: insure, disabled: !!insureReason, reason: insureReason ?? undefined, pressed: !grouped && selectedShip ? !!selectedShip.insured : undefined }
    : null;
  const more: Command[] = [
    ...(insureOn ? [cmdPlot] : []),
    ...(crackOn ? [{ id: 'cmd-crack-on', iconNode: <IconCrackOn size={20} />, label: 'Crack on', shortLabels: ['Drive'], hotkey: 'K', onClick: doCrackOn, disabled: !!crackReason, reason: crackReason ?? undefined }] : []),
    ...(repairOn ? [{ id: 'cmd-repair', iconNode: <IconRepair size={20} />, label: 'Repair', hotkey: 'P', onClick: doRepair, disabled: !!repairReason, reason: repairReason ?? undefined }] : []),
    { id: 'cmd-buy-ship', iconNode: <IconBuyShip size={20} />, label: 'Buy a ship', shortLabels: ['Buy ship', 'Buy'], hotkey: 'B', onClick: buyShip, disabled: !!buyReason, reason: buyReason ?? undefined, pressed: picker === 'buy' ? true : undefined },
    ...privMore,
  ];
  // First in the list while she lies at her warehouse, last otherwise (where it waits, disabled).
  if (cmdWarehouse) {
    if (whPort) more.unshift(cmdWarehouse);
    else more.push(cmdWarehouse);
  }
  /** On a phone the deck's row keeps Cast off, Load and Sell; everything else is behind its More. */
  const phoneMore: Command[] = [
    ...(whPort && cmdWarehouse ? [cmdWarehouse] : []),
    cmdInsure,
    cmdPlot,
    ...more.filter(c => c.id !== 'cmd-plot' && !(whPort && c.id === 'cmd-warehouse')),
  ].filter((c): c is Command => !!c);
  const commands: Command[] = [
    cmdRoll,
    cmdCast,
    inRoads && cmdBerth ? cmdBerth : raidOnCard && cmdRaid ? cmdRaid : cmdLoad,
    escortOnCard && cmdEscort ? cmdEscort : cmdSell,
    cmdInsure ?? cmdPlot,
    {
      id: 'cmd-centre',
      icon: 'centre',
      label: 'Centre',
      hotkey: 'C',
      onClick: () => centreOn(selectedShipId),
      disabled: !selectedShip,
      reason: 'Choose a ship first',
    },
    {
      id: 'cmd-next-ship',
      icon: 'nextShip',
      label: 'Next ship',
      shortLabels: ['Next'],
      hotkey: ']',
      onClick: () => cycleShip(1),
      disabled: myShips.length < 2,
      reason: myShips.length === 0 ? 'No ships' : 'Only one ship',
    },
    { id: 'cmd-exchange',
      icon: 'exchange', label: exchangeOpen ? 'Close exchange' : 'Exchange', shortLabels: exchangeOpen ? ['Close exch.', 'Close'] : ['Market'], hotkey: 'E', onClick: () => openExchange(!exchangeOpen) },
    { id: 'cmd-fleet',
      icon: 'fleet', label: ordersOpen ? 'Close fleet' : 'Fleet', shortLabels: ordersOpen ? ['Close'] : [], hotkey: 'F', onClick: () => openOrders(!ordersOpen) },
  ];
  const byKey: Record<OrderKey, Command | null> = {
    o: cmdCast,
    l: cmdLoad,
    s: cmdSell,
    i: cmdInsure,
    v: cmdPlot,
    k: more.find(c => c.id === 'cmd-crack-on') ?? null,
    p: more.find(c => c.id === 'cmd-repair') ?? null,
    b: more.find(c => c.id === 'cmd-buy-ship') ?? null,
    h: cmdBerth,
    g: cmdEscort,
    m: cmdMarque,
    x: cmdRaid,
    u: cmdWarehouse,
  };

  hud.current = {
    gate: { blocked: state.phase === 'handover' || over || keySheetOpen, myTurn: isHuman && !over && !replay.frame },
    handlers: {
      roll,
      endOrRoll: () => (mustRoll ? roll() : canAct ? endTurn() : undefined),
      nextShip: cycleShip,
      selectShip: i => {
        if (!recallGroup(i) && myShips[i]) selectShip(myShips[i].id);
      },
      saveGroup,
      centre: () => centreOn(selectedShipId),
      exchange: () => openExchange(!exchangeOpen),
      fleet: () => openOrders(!ordersOpen),
      order: k => {
        const c = byKey[k];
        if (c && !c.disabled) c.onClick();
      },
      escape: () => {
        if (picker) {
          setPicker(null);
        } else if (plotting) {
          setPlotting(null);
        } else if (exchangeOpen || ordersOpen) {
          setExchangeOpen(false);
          setOrdersOpen(false);
        } else if (group.length > 1) {
          // A group falls back to its first ship.
          setGroup([]);
        } else {
          // The selection itself always holds one of your ships; Esc drops the course being drawn.
          setTargetPort(null);
          setFocusedContract(null);
        }
      },
      keySheet: () => setKeySheetOpen(o => !o),
    },
  };

  /** The wind on the selected ship's leg, and roughly where it blows from, for the bar's compass. */
  const wind = (() => {
    const w = season && selectedShip ? windForShip(selectedShip, season) : null;
    if (!w) return null;
    const from =
      w.band === 'trades' ? 'E'
      : w.band === 'westerlies' || w.band === 'forties' ? 'W'
      : w.band === 'monsoon' ? (season === 'summer' || season === 'spring' ? 'SW' : 'NE')
      : undefined; // the doldrums and the horse latitudes: no steady wind to point
    return { from, label: w.label };
  })();
  const minimap = (
    <Minimap
      ships={view.ships}
      captains={view.captains}
      selectedShipId={selectedShipId}
      viewerId={online ? online.captainId : captain?.id ?? null}
      view={viewRect}
      onJump={jump}
      width={200}
    />
  );
  const jumpToPort = (port: PortId) => {
    const p = PORT_POINTS[port];
    if (p) jump(p.x, p.y);
  };

  /**
   * Early word from a wharf (port upgrades): the one thing on the screen for one captain's eyes only.
   * Shown to the human at the helm (in a solo game, the table's one human, rivals' turns included);
   * never during a hot-seat handover, never for a computer's seat, never once the game is over.
   */
  const humans = state.captains.filter(c => c.kind === 'human');
  /** What the alert feed's In force row holds, counted as the feed counts it (for the phone menu). */
  const inForceCount = over ? 0 : (state.events?.length ?? 0) + (state.declaration ? 1 : 0) + (contested ? 1 : 0) + (privOn ? 1 : 0) + (whOn ? 1 : 0);
  /** The broke captain's exit is open to the human at the helm (sim/composition.ts): the feed says so. */
  const compoundOpen = canAct && isHuman && !!captain && compoundRefusal(state, captain.id) === null;
  const showCompound = () => {
    openOrders(true);
    window.setTimeout(() => {
      const el = document.getElementById('compound-button') ?? document.getElementById('tr-section-counting-house');
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: 'auto' });
      el.focus();
    }, ordersOpen ? 0 : 300);
    if (phone) setAlertsOpen(false);
  };
  const wordFor = over || state.phase === 'handover' ? null : isHuman ? captain!.id : humans.length === 1 ? humans[0].id : null;
  const word = whOn && wordFor ? earlyWord(state, wordFor) : [];

  const turnNote = canAct && (confirmingEnd || awaiting.length > 0 || offers.length > 0) ? (
    <span id="tr-turn-note" style={{ color: UI.warn }}>
      {offers.length > 0 && <>{offers.map(o => `${o.headline}: unanswered, it lapses when you end the turn`).join('. ')}. </>}
      {awaiting.length > 0 &&
        awaiting.map(w => `${w.shipName} lies at ${w.portName} with ${w.pointsUnspent} pts unspent: ${w.hint}`).join('. ') + '.'}
    </span>
  ) : null;

  return (
    <div style={{ ...page, ['--tr-deck-h' as string]: `${deckHeight}px` }}>
      {/* --- Resource bar (was the header) -------------------------------------------------- */}
      {/* The season, which had its own banner row, is one of the bar's figures now; its hint (green
          chevrons are fair wind, crossed swords piratical waters) is the figure's title. */}
      <ResourceBar
        state={state}
        captain={captain}
        shipsOwned={myShips.length}
        season={over ? null : season}
        wind={wind}
        over={over}
        phone={phone}
        online={online ? { captainId: online.captainId } : null}
        menuExtras={
          <>
            <Button tone="quiet" onClick={() => setMinimapOpen(o => !o)} aria-pressed={minimapOpen}>
              {minimapOpen ? 'Hide the minimap' : 'Show the minimap'}
            </Button>
            <Button tone="quiet" onClick={() => setAlertsOpen(o => !o)} aria-pressed={alertsOpen}>
              {alertsOpen ? 'Hide the alerts' : 'Show the alerts'}
              {!alertsOpen && inForceCount > 0 ? ` (${inForceCount} in force)` : ''}
            </Button>
            {/* The card's other orders (Insure, Crack on, Repair, Buy a ship, Plot voyage) are the
                deck's More on a phone now, beside the orders they belong with. */}
            {shipOrders && !plotting && (
              <Button tone="quiet" onClick={cancelOrders}>
                Cancel standing orders
              </Button>
            )}
          </>
        }
        controls={
          <>
            {/* Dressed as the quiet Buttons beside them, so the bar's controls are one size. */}
            <MotionToggle className="kit-btn kit-btn--quiet" style={{ whiteSpace: 'nowrap' }} />
            <SoundToggle className="kit-btn kit-btn--quiet" style={{ whiteSpace: 'nowrap' }} />
            <ThemeToggle className="kit-btn kit-btn--quiet" style={{ whiteSpace: 'nowrap' }} />
            {/* Offered whenever a run can actually be planned from where the fleet stands, not only
                on turn one: a player who skipped the tour, or who came back to a half-played game,
                should still be able to ask for it. */}
            {tourCandidate && !tourPlan && (
              <Button tone="quiet" onClick={() => setTourPlan(tourCandidate)}>
                Guided run
              </Button>
            )}
            {layout.narrowDesk && (
              // One word, the same whichever way it is set (the header has no room at 721 for "Show
              // minimap" beside the money): pressed shows the minimap over the chart's corner, and its
              // name says which way a press goes.
              <Button tone="quiet" onClick={() => setMinimapOpen(o => !o)} aria-pressed={minimapOpen} aria-label={minimapOpen ? 'Hide the minimap' : 'Show the minimap'} style={{ whiteSpace: 'nowrap' }}>
                Minimap
              </Button>
            )}
            {!phone && (
              <Button tone="quiet" onClick={() => setKeySheetOpen(true)} title="Keys (?)" aria-label="Keys">
                ?
              </Button>
            )}
            <Button tone="quiet" onClick={() => navigate('/')}>
              Lobby
            </Button>
          </>
        }
      />
      {online && online.status === 'active' && (
        <div style={{ padding: '0 1rem', borderBottom: `1px solid ${UI.rule}` }}>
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
            nameOf={seat => online.seats.find(x => x.seat === seat)?.username ?? `seat ${seat + 1}`}
            piece="captain"
            onHandover={online.handover}
            onLeave={online.leave}
            idPrefix="tr"
          />
        </div>
      )}

      {/* The era, when the game ramps up over time, is the resource bar's Stage counter (its
          popover says what the next stage brings); the strip that repeated it here is gone. */}

      {/* The news line and the declaration banner, which each cost the chart a strip of height, are
          the alert feed's "In force" head now (and the claim is also a counter in the bar). */}

      {/* --- Board -------------------------------------------------------------------- */}
      {/* The chart is the board and fills it. The exchange floats in from the left and the fleet
          and orders from the right, each when wanted; the turn's one big button sits on the chart
          along the bottom. `.tr-panel` in styles.css turns both panels into bottom sheets on a
          phone. */}
      <main style={board} className="tr-board">
        {/* The chart and everything floating over it. On a phone the turn bar is docked below this
            box rather than floating in it, so the bottom sheets rise from above the bar: the open
            sheet, the turn's button and the chart left between them never cover one another. */}
        <div ref={boardRef} style={chartArea}>
        <MapView
          struckPorts={PORTS.filter(p => portStruck(state, p.id)).map(p => p.id)}
          ships={view.ships}
          captains={view.captains}
          contracts={view.contracts}
          selectedShipId={selectedShipId}
          plannedRoute={plannedRoute}
          shipPoints={selectedShip && state.phase === 'act' && selectedShip.ownerId === captain?.id ? state.sailPoints[selectedShip.id] ?? 0 : null}
          pulse={boardEvents.pulse}
          viewerId={viewerId}
          season={season}
          showPiracy={state.hazards?.piracy ?? false}
          race={chartRace}
          errandPorts={isHuman && captain ? (captain.errands ?? []).map(e => e.port) : []}
          focusPort={focusPort}
          inset={mapInset}
          contestedPorts={contestedPorts}
          escorted={privateerMarks.escorted}
          privateers={privateerMarks.privateers}
          raidArc={raidArc}
          berthInfo={berthInfo}
          establishments={establishments}
          wharfShips={wharfShips}
          onPortClick={portId => {
            if (plotting) {
              // Drawing standing orders: the port joins the plan (twice in a row means nothing).
              setPlotting(p => (p && p.ports[p.ports.length - 1] !== portId && !(p.ports.length === 0 && portId === plotFrom) ? { ...p, ports: [...p.ports, portId] } : p));
              return;
            }
            setTargetPort(portId);
            setFocusedContract(null);
            if (canAct) openOrders(true);
          }}
          onShipClick={shipId => {
            // Only your own ships take orders; a rival's sprite is for looking at. Shift adds her to
            // the selection (or drops her), as an RTS does.
            if (!myShips.some(sh => sh.id === shipId)) return;
            if (shiftHeld.current) toggleInGroup(shipId);
            else selectShip(shipId);
          }}
          onBoxSelect={boxSelect}
          selectedShipIds={selection.map(sh => sh.id)}
          onViewChange={setViewRect}
          jumpTo={jumpTo}
        />

        {/* The alert feed down the left of the chart, under the exchange's launcher. On a phone it
            is opened from the menu and sits over the top of the chart. */}
        {!over && (!phone || alertsOpen) && !(phone && (exchangeOpen || ordersOpen)) && (
          <AlertFeed
            log={view.log}
            captains={view.captains}
            round={view.round}
            open={alertsOpen}
            onToggle={setAlertsOpen}
            fresh={boardEvents.fresh}
            events={over ? [] : state.events ?? []}
            declaration={over ? null : state.declaration}
            notes={notes}
            live={replay.frame && replayCaptain && replayText ? { key: replay.index, text: replayText, colour: replayCaptain.colour, who: replayCaptain.name } : null}
            contested={contested && !over}
            privateers={privOn && !over}
            upgrades={whOn && !over}
            word={word}
            gameId={state.id}
            onCompound={compoundOpen ? showCompound : null}
            viewerId={viewerId}
            ships={view.ships}
            onJump={port => {
              jumpToPort(port);
              if (phone) setAlertsOpen(false);
            }}
            style={{
              position: 'absolute',
              zIndex: 23,
              left: insetPx.left + 12,
              top: phone ? 64 : exchangeOpen ? 12 : 72,
              ...(phone ? { right: 12, width: 'auto' } : null),
            }}
          />
        )}
        {/* On a phone the minimap is opened from the menu, over the top of the chart; from 721 to
            999px from the header (the panels sit beside the chart there, so they do not hide it). */}
        {minimapOpen && ((phone && !(exchangeOpen || ordersOpen)) || layout.narrowDesk) && (
          <div style={{ position: 'absolute', zIndex: 25, left: 12, bottom: 12 }}>
            <Minimap
              ships={view.ships}
              captains={view.captains}
              selectedShipId={selectedShipId}
              viewerId={online ? online.captainId : captain?.id ?? null}
              view={viewRect}
              onJump={jump}
              width={Math.max(140, Math.min(200, window.innerWidth - 175))}
            />
          </div>
        )}

        {/* What the rest of the table did while you waited, at the top of your own turn. */}
        {isHuman && captain && !over && (
          // Kept mounted but out of sight under a phone's sheet, and while the rivals' turns replay
          // (the replay is showing the same news as it happens): it remembers being folded, and an
          // unmount would forget that and print the paper again.
          <div
            className="tr-gazette"
            style={{
              ...gazetteSlot,
              left: insetPx.left + 12,
              right: insetPx.right + 12,
              display: replay.frame || (layout.sheet && (exchangeOpen || ordersOpen)) ? 'none' : undefined,
            }}
          >
            <ShippingGazette key={captain.id} state={state} viewer={captain} />
          </div>
        )}

        {/* The rivals' turns, narrated one step at a time while the chart and the exchange play
            them back. Skip (or any key or click) shows the result at once. */}
        {replay.frame && replayCaptain && (
          <div className="tr-gazette" style={{ ...replaySlot, left: insetPx.left + 12, right: insetPx.right + 12 }}>
            <div className="tr-hud-card tr-replay-bar" style={{ ['--tr-replay-colour' as string]: replayCaptain.colour }} role="status" aria-live="polite" data-replay-bar>
              <span className="tr-replay-bar__dot" style={{ background: replayCaptain.colour }} aria-hidden="true" />
              <span className="tr-replay-bar__who" style={{ color: captainInk(replayCaptain.colour) }}>{replayCaptain.name}</span>
              {replay.frame.action.type === 'ROLL' && (
                <span key={`dice-${replay.index}`} style={{ display: 'inline-flex', gap: '0.2rem', alignItems: 'center' }}>
                  {view.ships
                    .filter(sh => sh.ownerId === replayCaptain.id && view.dice[sh.id])
                    .slice(0, 4)
                    .map(sh => (
                      <TumblingDice key={sh.id} values={view.dice[sh.id]} tumble size={15} tone={UI.brass} />
                    ))}
                </span>
              )}
              <span key={replay.index} className="tm-anim-rise tr-replay-bar__text" style={{ fontFamily: FONT.body, fontSize: '0.8rem', lineHeight: 1.35, flex: '1 1 16rem', minWidth: 0 }}>
                {replayText ?? replay.frame.text}
              </span>
              <span className="tr-replay-bar__count">
                {replay.index + 1}/{replay.count}
              </span>
              <Button tone="quiet" onClick={replay.skip} title="Show the result now (or press any key)">
                Skip
              </Button>
              <span className="tr-replay-bar__progress" aria-hidden="true" style={{ width: `${((replay.index + 1) / Math.max(1, replay.count)) * 100}%` }} />
            </div>
          </div>
        )}

        {/* Drawing standing orders: what is plotted so far, and the way out. */}
        {plotting && selectedShip && (
          <div className="tr-hud-card tr-card-enter tr-plot-banner" role="status" aria-live="polite">
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: '1 1 14rem', minWidth: 0 }}>
              <span className="tr-eyebrow">Plotting {selectedShip.name}'s voyage</span>
              <span style={{ fontFamily: FONT.body, fontSize: '0.8rem', color: HUD.hudText }}>
                {plotting.ports.length === 0
                  ? 'Click ports on the chart in the order she should call.'
                  : [plotFrom, ...plotting.ports].filter(Boolean).map(p => portName(p as PortId)).join(' → ')}
              </span>
            </span>
            <span style={{ display: 'flex', gap: '0.4rem' }}>
              {plotting.ports.length > 0 && (
                <Button tone="quiet" onClick={() => setPlotting(p => (p ? { ...p, ports: p.ports.slice(0, -1) } : p))}>
                  Undo
                </Button>
              )}
              <Button tone="quiet" onClick={cancelOrders}>
                Cancel
              </Button>
              <Button tone="primary" className="tr-seal-btn" onClick={togglePlot}>
                {plotting.ports.length ? 'Set orders' : 'Close'}
              </Button>
            </span>
          </div>
        )}

        {/* With a panel away, the button that brings it back waits at its edge of the chart. */}
        {!exchangeOpen && (
          <button type="button" className="tr-launcher tr-hud-card" style={{ ...launcher, left: 12 }} onClick={() => openExchange(true)}>
            The exchange
            <span style={launcherNote}>{state.rules === 'voyage' ? 'prices' : `${state.contracts.filter(c => c.fills.length < 2).length} commissions`}</span>
          </button>
        )}
        {!ordersOpen && (
          <button type="button" className="tr-launcher tr-hud-card" style={{ ...launcher, right: 12 }} onClick={() => openOrders(true)}>
            {mine ? 'Your fleet and orders' : 'Fleets and log'}
            {awaiting.length > 0 && <span style={{ ...launcherNote, color: UI.warn }}>{awaiting.length} awaiting orders</span>}
          </button>
        )}

        <aside
          ref={exchangeRef}
          className={`tr-panel tr-panel-left${exchangeOpen ? ' open' : ''}`}
          aria-hidden={!exchangeOpen}
          aria-label="The exchange"
        >
          <PanelHead title="The exchange" onClose={() => setExchangeOpen(false)} />
          <div style={panelBody} className="tr-panel-body">
          {/* While the race is on it is the most important thing on the board, so it leads. */}
            {race && <TeaRacePanel state={view} viewerId={viewerId} />}
            {state.rules === 'voyage' ? (
              <MarketBoard
                state={view}
                reference={selectedShip}
                onPortClick={port => setTargetPort(port as PortId)}
              />
            ) : (
            <ContractBoard
              contracts={view.contracts}
              captains={view.captains}
              reference={selectedShip}
              round={state.round}
              deadlines={state.hazards?.deadlines ?? false}
              focusedId={focusedContract?.id ?? null}
              onFocus={contract => {
                setFocusedContract(prev => (prev?.id === contract.id ? null : contract));
                setTargetPort(null);
              }}
            />
            )}
            {!race && <TeaRacePanel state={view} viewerId={viewerId} />}
            <CaptainsTable state={view} />
            <PortLedger
              contracts={state.contracts}
              reference={selectedShip}
              targetPort={targetPort}
              onPortClick={portId => {
                setTargetPort(portId);
                setFocusedContract(null);
              }}
            />
          </div>
        </aside>

        <aside
          ref={ordersRef}
          id="game-sidebar"
          className={`tr-panel tr-panel-right${ordersOpen ? ' open' : ''}`}
          aria-hidden={!ordersOpen}
          aria-label="Your fleet and orders"
        >
          <PanelHead title={mine ? 'Your fleet and orders' : 'Fleets and log'} onClose={() => setOrdersOpen(false)} />
          <div style={panelBody} className="tr-panel-body">
          {captain && (
            <>
              <FleetPanel
                ships={myShips}
                captain={captain}
                sailPoints={state.sailPoints}
                dice={state.dice}
                selectedShipId={selectedShipId}
                rolled={state.phase === 'act'}
                turn={state.turn}
                deadlines={state.hazards?.deadlines ?? false}
                raceYear={race?.year ?? null}
                crackedOn={state.crackedOn}
                renownOn={state.hazards?.renown ?? false}
                onSelect={shipId => {
                  setSelectedShipId(shipId);
                  setTargetPort(null);
                  setGroup([]);
                }}
              />

              {/* Orders first: in a panel that slides in, what you do every turn must not sit
                  below what you read once a game. */}
              {/* Keyed by ship and berth, so a new port's business arrives with a short rise. */}
              <div
                key={`${selectedShip?.id ?? 'none'}@${selectedShip?.location ?? 'sea'}`}
                id="orders-port-panel"
                className="tm-anim-rise"
              >
              <PortPanel
                ship={selectedShip}
                captain={captain}
                contracts={state.contracts}
                sailPoints={state.sailPoints}
                targetPort={targetPort}
                onClearTarget={() => setTargetPort(null)}
                dispatch={dispatch}
                enabled={canAct}
                sellable={state.hazards?.quaysideSales ?? false}
                agentsOn={state.hazards?.agents ?? false}
                shipSaleOn={(state.hazards?.wages || state.hazards?.loans) ?? false}
                fleetSize={myShips.length}
                priceFor={priceFor}
                paysFor={(port, good) =>
                  (state.rules === 'voyage' ? sellsFor(state, port, good) : null) ??
                  saleProceeds(state, captain?.id ?? '', port, good)
                }
                season={season}
                piracyOn={state.hazards?.piracy ?? false}
                berthed={selectedShip?.location ? myShips.filter(sh => sh.location === selectedShip.location) : undefined}
                state={state}
              />
              </div>

              <SeamanshipPanel
                state={state}
                captain={captain}
                ships={myShips}
                dispatch={dispatch}
                enabled={canAct}
              />

              {/* Beside the other things that lapse with the turn: a letter unanswered is declined. */}
              <LettersPanel state={state} captain={captain} dispatch={dispatch} enabled={canAct} />

              <CountingHouse
                state={state}
                captain={captain}
                fleetSize={myShips.length}
                ships={myShips}
                dispatch={dispatch}
                enabled={canAct}
              />

              <CareerPanel state={state} captain={captain} dispatch={dispatch} enabled={isHuman && (state.phase === 'act' || state.phase === 'roll')} />

              <ChartersPanel state={state} captain={captain} />
            </>
          )}

          <RivalFleets state={view} viewerId={viewerId} />
          <ChronicleLog log={view.log} captains={view.captains} />
          </div>
        </aside>

        </div>

        {/* The command deck along the foot of the board, under the chart rather than over it, so the
            chart and its panels end above it and need no inset for it. Its primary action is the
            turn bar's own control: the roll and end-turn buttons keep their ids (the guided run
            rings them, and its driver clicks them) and live on exactly one element each, here. */}
        <CommandDeck
          ship={selectedShip && selectedShip.ownerId === captain?.id ? selectedShip : null}
          group={grouped ? selection : undefined}
          colour={captain?.colour ?? UI.text}
          points={selectedShip && state.phase === 'act' ? state.sailPoints[selectedShip.id] ?? 0 : null}
          // On a phone the confirmation (End it anyway, Wait) takes the row's room from the orders, so
          // the deck stays one row and never rises into the guided run's card.
          commands={phone && confirmingEnd ? [] : commands}
          more={phone ? phoneMore : more}
          pickerOpen={picker !== null}
          phone={phone}
          groups={groupSlots}
          onRecallGroup={recallGroup}
          onIdentity={() => openOrders(!ordersOpen)}
          identityOpen={ordersOpen}
          minimap={phone ? undefined : minimap}
          orders={
            shipOrders && !plotting ? (
              <span className="tr-orders-line" title="Standing orders: her next port is offered each turn she lies in port">
                <IconPlot size={14} />
                <span className="tr-orders-line__route">Orders: {shipOrders.map(p => portName(p)).join(' → ')}</span>
                <button type="button" className="tr-icon-btn tr-orders-cancel" onClick={cancelOrders} aria-label="Cancel standing orders" title="Cancel standing orders">
                  <IconClose size={12} />
                </button>
              </span>
            ) : undefined
          }
          note={turnNote}
          primary={
            over ? (
                <span style={{ ...bodySmall, color: UI.brass }}>
                  {/* Free play closes with a reckoning, not a company changing hands. */}
                  {winner
                    ? state.rules === 'voyage'
                      ? `The season closes. ${winner.name} finishes richest.`
                      : `${winner.name} carried the company.`
                    : 'The voyage is over.'}
                </span>
              ) : mustRoll ? (
                // The HUD's own primary control (a wax seal in a brass bezel), not a kit Button: the
                // kit's classes would fight its look. While the rivals' turns replay it waits (no
                // breath, "Rivals sailing"); a press still skips the replay and rolls, as it always did,
                // and keeps the id the guided run and its driver click.
                <button
                  type="button"
                  id="roll-button"
                  className={`tr-hud-primary${replay.frame ? ' tr-hud-primary--waiting' : ' tr-hud-primary--ready'}`}
                  onClick={roll}
                  title={replay.frame ? 'The rivals are sailing: press to skip to your roll (R or Space)' : 'Roll for the wind (R or Space)'}
                  aria-keyshortcuts="R Space"
                >
                  {replay.frame ? (
                    <span className="tr-seal-stack">
                      <span>{phone ? 'Rivals…' : 'Rivals sailing…'}</span>
                      <small>{phone ? 'Skip' : 'Skip to your roll'}</small>
                    </span>
                  ) : phone ? (
                    'Roll'
                  ) : (
                    `Take the wind: roll for ${myShips.length === 1 ? 'her' : 'the fleet'}`
                  )}
                </button>
              ) : canAct ? (
                <>
                  <button
                    type="button"
                    id="end-turn-button"
                    className={`tr-hud-primary${awaiting.length === 0 && offers.length === 0 ? ' tr-hud-primary--ready' : ''}${confirmingEnd ? ' tr-hud-primary--confirm' : ''}`}
                    onClick={endTurn}
                    title="End the turn (Space)"
                    aria-keyshortcuts="Space"
                    aria-describedby={turnNote ? 'tr-turn-note' : undefined}
                  >
                    {confirmingEnd ? 'End it anyway' : phone ? 'End turn' : 'End the turn'}
                  </button>
                  {confirmingEnd && (
                    <Button tone="quiet" onClick={() => setConfirmingEnd(false)}>
                      {phone ? 'Wait' : 'Wait, give her orders'}
                    </Button>
                  )}
                </>
              ) : (
                <span data-testid={online ? 'tr-waiting' : undefined} style={{ ...bodySmall, color: UI.textFaint }}>
                  {online && captain?.kind === 'human'
                    ? `${captain.name} has the turn. This screen moves on by itself when they end it; you can leave and come back.`
                    : `${captain?.name} is taking their turn…`}
                </span>
              )
          }
        />
        {picker === 'load' && (
          <CommandPopover anchorId="cmd-load" title={grouped ? `Load each of ${selection.length} ships` : `Load ${selectedShip?.name ?? ''}`} onClose={() => setPicker(null)}>
            <div className="tr-pick-list">
              {loadOptions.map(o => (
                <button key={o.good} type="button" className="tr-pick" aria-disabled={o.ok.length === 0 || undefined} onClick={() => o.ok.length > 0 && loadGood(o.good)}>
                  <GoodIcon good={o.good} size={22} />
                  <span className="tr-pick__name">
                    {goodName(o.good)}
                    {o.wanted && <span className="tr-pick__star" title="A face-up commission wants it"> ★</span>}
                    {grouped && <small> · {o.ok.length} of {selection.length} ships</small>}
                  </span>
                  <span className="tr-pick__value">{o.why && o.ok.length === 0 ? o.why : money(o.price)}</span>
                </button>
              ))}
            </div>
            <p className="tr-pick-note">One lot a press{grouped ? ' for each ship' : ''}; the card stays open to load more. Prices as the quay asks them.</p>
          </CommandPopover>
        )}
        {picker === 'sell' && !grouped && (
          <CommandPopover anchorId="cmd-sell" title={`${selectedShip?.name ?? ''}: land or sell`} onClose={() => setPicker(null)}>
            <div className="tr-pick-list">
              {sales.map(o => (
                <button key={o.key} type="button" className="tr-pick" onClick={() => dispatch(o.action)}>
                  <span className="tr-pick__name">{o.label}</span>
                  {o.takings !== null && <span className="tr-pick__value" style={{ color: HUD.gain }}>+{money(o.takings)}</span>}
                </button>
              ))}
            </div>
          </CommandPopover>
        )}
        {picker === 'buy' && (
          <CommandPopover anchorId="cmd-buy-ship" title="Buy a ship" onClose={() => setPicker(null)}>
            <div className="tr-pick-list">
              {hulls.map(h => (
                <button key={h.id} type="button" className="tr-pick" aria-disabled={!h.ok || undefined} onClick={() => { if (h.ok) { dispatch({ type: 'BUY_SHIP', shipClass: h.id }); setPicker(null); } }}>
                  <span className="tr-pick__name">
                    {h.hull.name}
                    <small> · {h.hull.slots} slots{h.hull.speed !== 0 ? `, ${h.hull.speed} speed` : ''}</small>
                  </span>
                  <span className="tr-pick__value">{h.ok ? money(h.hull.price) : `Needs ${money(h.hull.price)}`}</span>
                </button>
              ))}
            </div>
            <p className="tr-pick-note">She fits out at the home port.</p>
          </CommandPopover>
        )}
        {/* Contested quays: the bid. The legal choices are the sim's own (each checked with the reducer);
            a refused one stays in the list with its reason, as the hull picker does. */}
        {picker === 'berth' && inRoads && roadsPort && selectedShip && (() => {
          const victimOwner = berthVictim ? state.captains.find(c => c.id === berthVictim.ownerId) : null;
          const cash = captain?.cash ?? 0;
          // The rule takes the berth at the harbour price whatever is offered above it (no other bidder
          // can answer), so the one sensible bid is the price itself: no larger amounts are offered.
          const bids = [harbourPrice].map(amount => {
            const action: GameAction = { type: 'BID_BERTH', shipId: selectedShip.id, amount };
            const ok = legal(action);
            return { amount, action, ok, why: ok ? null : cash < amount ? `Needs ${money(amount)}` : bidReason ?? 'Not now' };
          });
          return (
            <CommandPopover anchorId="cmd-berth" title={`A berth at ${portName(roadsPort)}`} onClose={() => setPicker(null)} width={340}>
              <p className="tr-pick-note tr-berth-why" data-berth-why>
                Quay full: all {berthsAt(roadsPort)} berths taken, {waitingAt(state, roadsPort).length} waiting in the roads.
                {berthVictim
                  ? ` A bid puts ${victimOwner ? `${victimOwner.name}'s ` : ''}${berthVictim.name} out to the roads: she has lain longest without trading.`
                  : ' Every ship at the quay has traded this round: none can be put out.'}
              </p>
              <div className="tr-pick-list" role="group" aria-label="Bids">
                {bids.map(b => (
                  <button
                    key={b.amount}
                    type="button"
                    className="tr-pick"
                    data-bid={b.amount}
                    aria-disabled={!b.ok || undefined}
                    title={b.ok ? `Pay ${money(b.amount)} to the bank for the berth` : b.why ?? undefined}
                    onClick={() => { if (b.ok) { dispatch(b.action); setPicker(null); } }}
                  >
                    <span className="tr-pick__name">
                      Pay the harbour price
                      <small> · to the bank, {waitingAt(state, roadsPort).length > 1 ? 'higher with more ships waiting' : 'rising with every ship waiting'}</small>
                    </span>
                    <span className="tr-pick__value">{b.ok ? money(b.amount) : b.why}</span>
                  </button>
                ))}
              </div>
              <p className="tr-pick-note">Or wait: she warps in at the start of your next turn if a berth frees.</p>
            </CommandPopover>
          );
        })()}
        {/* Escorts and privateers: the raid. Each rival in reach (raidTargets), her prize and the plain odds of the contested roll; every live choice is checked with
            the reducer, and a refused one stays listed with the reader's reason. */}
        {picker === 'raid' && pShip && (() => {
          const choices = raidList.map(t => {
            const action: GameAction = { type: 'RAID', shipId: pShip.id, targetId: t.id };
            const ok = legal(action);
            const odds = raidOdds(state, pShip.id, t.id);
            const prize = raidPrize(t);
            const owner = state.captains.find(c => c.id === t.ownerId) ?? null;
            const pct = odds ? Math.round(odds.chance * 100) : 0;
            const defenders = [
              odds && odds.defence > 0 ? `defends +${odds.defence}` : 'no defence',
              t.escorted ? 'escorted' : null,
              t.insured ? 'insured' : null,
            ].filter(Boolean).join(', ');
            return { t, action, ok, why: ok ? null : raidRefusal(state, pShip.id, t.id) ?? 'Not now', odds, prize, owner, pct, defenders };
          });
          return (
            <CommandPopover anchorId="cmd-raid" title={`Raise the flag: ${pShip.name}`} onClose={() => setPicker(null)} width={360}>
              <div className="tr-pick-list" role="group" aria-label="Rivals in reach">
                {choices.map(c => (
                  <button
                    key={c.t.id}
                    type="button"
                    className="tr-pick"
                    data-raid-target={c.t.id}
                    aria-disabled={!c.ok || undefined}
                    title={c.ok ? `Raid ${c.t.name}: ${c.pct}% to take her ${c.prize ? goodName(c.prize.good) : 'cargo'}; a loss damages ${pShip.name}` : c.why ?? undefined}
                    onClick={() => { if (c.ok) { dispatch(c.action); setPicker(null); } }}
                  >
                    <span className="tr-raid-dot" style={{ backgroundColor: c.owner?.colour ?? UI.textFaint }} aria-hidden="true" />
                    {c.prize && <GoodIcon good={c.prize.good} size={22} />}
                    <span className="tr-pick__name">
                      {c.owner ? `${c.owner.name}'s ` : ''}{c.t.name}
                      <small> · {c.prize ? `${goodName(c.prize.good)} (paid ${money(c.prize.paid)})` : 'no prize'} · {c.defenders}</small>
                    </span>
                    <span className="tr-raid-odds">
                      {c.ok ? (
                        <>
                          <span className="tr-raid-odds__pct" data-tone={c.pct >= 55 ? 'good' : c.pct < 35 ? 'poor' : undefined}>{c.pct}%</span>
                          <small>to win</small>
                        </>
                      ) : (
                        <small>{c.why}</small>
                      )}
                    </span>
                  </button>
                ))}
              </div>
              <p className="tr-pick-note">
                2d6 each, ties to the defender. A win takes her dearest lot into your hold (her underwriters pay an insured owner); a loss damages {pShip.name}. Either way the raid ends her sailing this turn.
              </p>
            </CommandPopover>
          );
        })()}
        {/* Port upgrades: Store / Take at her warehouse. Each choice is checked with the reducer; a
            refused one stays listed with the sim's own reason, as the hull picker does. */}
        {picker === 'warehouse' && whShip && whPort && (
          <CommandPopover anchorId="cmd-warehouse" title={`${whShip.name}: the warehouse at ${portName(whPort)}`} onClose={() => setPicker(null)} width={340}>
            <p className="tr-pick-note">
              {whLots.length} of {WAREHOUSE_LOTS} lots ashore; her hold {whShip.hold.length} of {slotsOf(whShip.shipClass)}. No money changes hands, and a lot keeps ageing ashore.
            </p>
            <div className="tr-pick-list" role="group" aria-label="Store or take">
              {whChoices.map(c => (
                <button
                  key={c.key}
                  type="button"
                  className="tr-pick"
                  data-warehouse-pick={c.key}
                  aria-disabled={!c.ok || undefined}
                  title={c.ok ? (c.store ? `Put one lot of ${goodName(c.good)} ashore` : `Take one lot of ${goodName(c.good)} aboard`) : c.why}
                  onClick={() => { if (c.ok) dispatch(c.action); }}
                >
                  <GoodIcon good={c.good} size={22} />
                  <span className="tr-pick__name">
                    {c.store ? 'Store' : 'Take'} {goodName(c.good)}
                    <small> · {c.store ? 'from her hold' : 'from the warehouse'}, paid {money(c.paid)}</small>
                  </span>
                  <span className="tr-pick__value">{c.ok ? (c.store ? 'Ashore' : 'Aboard') : c.why}</span>
                </button>
              ))}
            </div>
            <p className="tr-pick-note">One lot a press; the card stays open to move more.</p>
          </CommandPopover>
        )}
      </main>

      {online && error && (
        <div role="alert" style={onlineAlert}>
          {error}
        </div>
      )}

      {/* Notable events pop as cards so the game can be watched rather than read. Their stack is
          fixed to the window's foot and clears the command deck by itself: styles.css offsets it by
          --tr-deck-h, which the root above sets from the deck's measured height. */}
      <EventCards
        log={view.log}
        captains={view.captains}
        viewerId={viewerId}
        inGazette={isHuman && captain && !over ? new Set(frontPage(state, captain).map(st => st.seq)) : undefined}
      />

      {/* --- Overlays -------------------------------------------------------------------- */}
      {/* Kept mounted through the hot-seat handover (`hidden`), never unmounted: remounting threw
          away the step and the tour's memory and restarted it from the welcome card. The view is
          the plan owner's, not the active seat's — see `TourPlan.captainId`.
          Also hidden while the rivals' turns replay: its scrim would dim the replay, and its card would
          be talking about the player's own move while the screen shows someone else's. */}
      {tourPlan && tourOwner && !over && (
        <GuidedTour
          onTargetChange={setTourTarget}
          view={{
            state,
            captain: tourOwner,
            ship: state.ships.find(sh => sh.id === tourPlan.shipId) ?? null,
            targetPort,
            focusedContract,
            selectedShipId,
            priceFor: priceLookup(state, tourOwner.id),
          }}
          plan={tourPlan}
          hidden={state.phase === 'handover' || !!replay.frame}
          onFinish={() => setTourPlan(null)}
        />
      )}

      {keySheetOpen && <KeySheet onClose={() => setKeySheetOpen(false)} />}

      {state.phase === 'handover' && captain && (
        <HandoverCard
          state={state}
          next={captain}
          onReady={() => dispatch({ type: 'ACKNOWLEDGE_HANDOVER' })}
        />
      )}

      {/* The close as a full scene: sunrise and the fleet for a human captain's win, fog and a lone
          ship for a computer captain's (components/scenes/EndScene.tsx). Same words, standings and
          button as the card it replaced. */}
      {over && winner && <EndScene state={state} winner={winner} onLobby={() => navigate('/')} />}
    </div>
  );
}

/**
 * What a quay charges for a good under the ruleset in play. Hoisted out of the Orders panel's props
 * so the guided run prices its plan exactly the way the panel will price the button it spotlights.
 */
function priceLookup(state: GameState, captainId: string) {
  return (port: PortId, good: GoodId): number =>
    state.rules === 'voyage' ? livePrice(state, port, good) : ladingPrice(state, captainId, port, good);
}

const page: React.CSSProperties = {
  height: '100dvh',
  minHeight: '100vh',
  overflow: 'clip',
  display: 'flex',
  flexDirection: 'column',
  background: UI.ground,
  color: UI.text,
  fontFamily: FONT.body,
};

/**
 * The board: the chart filling everything below the banners, with the panels and the launchers
 * floating over it and the command deck docked along its foot. `overflow: clip` rather than `hidden`, so that a scrollIntoView
 * from the guided run (aimed at a control inside a closed, off-screen panel) cannot scroll the
 * board sideways the way it can scroll an `overflow: hidden` box.
 */
const board: React.CSSProperties = {
  position: 'relative',
  flex: 1,
  minHeight: 0,
  overflow: 'clip',
  display: 'flex',
  flexDirection: 'column',
};

/** The chart's own box inside the board: the panels, launchers and zoom controls are placed in it. */
const chartArea: React.CSSProperties = {
  position: 'relative',
  flex: 1,
  minHeight: 0,
  overflow: 'clip',
};

const panelBody: React.CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.7rem',
  padding: '0.7rem',
};

/**
 * The narration of the rivals' turns while they replay. It floats where the Shipping Gazette sits
 * (top of the chart, between the launchers), which waits for the replay to finish before it shows.
 */
const replaySlot: React.CSSProperties = {
  position: 'absolute',
  top: 56,
  zIndex: 33,
  margin: '0 auto',
  maxWidth: 620,
  transition: 'left 0.25s ease, right 0.25s ease',
};


const gazetteSlot: React.CSSProperties = {
  position: 'absolute',
  top: 56,
  zIndex: 22,
  margin: '0 auto',
  maxWidth: 620,
  maxHeight: 'calc(100% - 150px)',
  overflowY: 'auto',
};

const launcher: React.CSSProperties = {
  position: 'absolute',
  top: 12,
  zIndex: 24,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 1,
  padding: '0.45rem 0.8rem',
  // Face, border, radius and shadow come from .tr-hud-card (styles.css), like the HUD's other cards.
  fontFamily: FONT.ui,
  fontSize: '0.9rem',
  fontWeight: 600,
  cursor: 'pointer',
};

const launcherNote: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.6rem',
  fontWeight: 600,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: HUD.hudTextSoft,
};

/** A panel's title strip, with the button that puts it away (the standard card's head, 5.12). */
function PanelHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="tr-panel-head">
      <span className="tr-panel-head__title">{title}</span>
      <button type="button" onClick={onClose} aria-label={`Close ${title.toLowerCase()} (Esc)`} title="Close (Esc)" className="tr-close-btn">
        <IconClose size={16} />
      </button>
    </div>
  );
}

/**
 * How the panels sit, matching `.tr-panel` in styles.css: beside each other over a wide chart, one
 * at a time over a narrower one, and as a bottom sheet on a phone.
 */
function usePanelLayout() {
  const read = () => {
    const w = window.innerWidth;
    return {
      sheet: w <= 720,
      // 721 to 999px: the deck has no room for its minimap (styles.css, .tr-deck-minimap), so the
      // header offers it as phones' menu does, over the chart (round 15).
      narrowDesk: w > 720 && w < 1000,
      oneAtATime: w <= 1360,
      exchangeWidth: w <= 1100 ? 280 : 300,
      ordersWidth: w <= 1100 ? 340 : 370,
    };
  };
  const [layout, setLayout] = useState(read);
  useEffect(() => {
    const onResize = () =>
      setLayout(prev => {
        const next = read();
        return prev.sheet === next.sheet && prev.narrowDesk === next.narrowDesk && prev.oneAtATime === next.oneAtATime && prev.exchangeWidth === next.exchangeWidth ? prev : next;
      });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return layout;
}
/** A refused or unsent online move: shown over the board, since the board has just been reloaded. */
const onlineAlert: React.CSSProperties = {
  position: 'fixed',
  top: 64,
  left: '50%',
  transform: 'translateX(-50%)',
  maxWidth: 'min(560px, calc(100vw - 24px))',
  background: UI.panel,
  border: `1px solid ${UI.bad}`,
  color: UI.text,
  padding: '0.5rem 0.8rem',
  fontSize: '0.85rem',
  zIndex: 45,
  boxSizing: 'border-box',
};
