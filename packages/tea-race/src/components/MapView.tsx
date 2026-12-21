import { Fragment, memo, startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FONT, UI, money } from '../theme';
import { sourcesFor, LEGS, PORTS, PORT_BY_ID, planRoute } from '../sim/content';
import { PORT_POINTS, VB_HEIGHT, VB_WIDTH, wrapDx, wrapPanX } from '../sim/geography';
import MapStyles from './map/MapStyles';
import WaveLayer from './map/WaveLayer';
import { Land, LandDefs, SeaBands } from './map/LandLayer';
import PortFort, { FortGlowRing, fortGlowScale } from './map/PortFort';
import ShipSprite from './map/ShipSprite';
import PortTooltip from './map/PortTooltip';
import Landmarks, { LANDMARK_MOVING } from './map/Landmarks';
import { CloudLayer, Grain, Gulls, SEA_LIFE_SPOTS, SeaLife, Vignette } from './map/Ambient';
import { useBakedChart } from './map/bake';
import { StormCell, WeatherDefs } from './map/Weather';
import Pulse, { type PulseKind } from './map/Pulse';
import ShipIntel, { intelSummary, landable } from './map/ShipIntel';
import { Swords, ZoomGlyph } from './map/glyphs';
import { propsEqual } from './map/memoEq';
import { berthSpot, berthTag, stackChip, estabBox, pennantSide, seawardOf, fanSea, shiftTag, roadsSpot, wharfDirOf, wharfJetty, wharfSpot, quayStacks, seaNameInside, tagInside, roadsDirOf, edgeShift, labelBox, LABEL_TRACK, LABEL_TRACK_TIGHT, layoutLabels, layoutSeaNames, overlap, shipCentre, spriteBox, type Box, type BerthLine, type BerthTagGeom, type PortLabel, type SeaName, type SeaShip, type ShipObstacle, type QuaySpot } from './map/labels';
import { legCurve, legSlice, pathD, pointOnLeg, runPath, type Pt as PathPt } from './map/paths';
import { KIT, LINE, MARK, SEA } from './map/tokens';
import { FLAG } from './map/morph';
import { destinationOf } from '../sim/movement';
import { planFastestRoute, stormRating, windFor, type Season } from '../sim/weather';
import { easeInOut, paced, usePace, useSkipOnInput, useTween } from '../lib/motion';
import { piracyRating } from '../sim/hazards';
import { RENOWN_FAMOUS, RENOWN_SMART, SHIP_CLASSES, DEFAULT_SHIP_CLASS, slotsOf } from '../sim/rules';
import type { Captain, Contract, PortId, Ship } from '../sim/types';

interface MapViewProps {
  ships: Ship[];
  captains: Captain[];
  contracts: Contract[];
  selectedShipId: string | null;
  onPortClick: (portId: PortId) => void;
  plannedRoute: PortId[] | null;
  /** Null when this game is played without weather — then no wind is drawn at all. */
  season: Season | null;
  showPiracy: boolean;
  /** Whose ships are "mine" — everyone else's get their captain's name on the chart. */
  viewerId: string | null;
  /** The Great Tea Race, when one is running: its ports are marked and its runners fly a pennant. */
  race?: { ports: PortId[]; finish: PortId; runners: Set<string> } | null;
  /** Ports the viewer carries Admiralty dispatches for, marked with a pennant. */
  errandPorts?: PortId[];
  /**
   * A port to keep in view: the one just clicked, or where the selected ship lies. When it changes
   * and is hidden under a panel or off the edge, the chart pans to it.
   */
  focusPort?: PortId | null;
  /**
   * Screen pixels covered by panels floating over the chart, so fitting and panning avoid them.
   * `top` (optional) is the band along the top edge held by HUD furniture (the fleet launcher on a
   * phone): names, floats and cards keep below it.
   */
  inset?: { left: number; right: number; bottom: number; top?: number };
  /** Clicking a ship's sprite on the chart (never fired by the end of a drag). */
  onShipClick?: (shipId: string) => void;
  /**
   * The visible chart rectangle in chart units, for a minimap: `x` wrapped into 0..worldW. Called
   * when the pan, zoom or pane size changes, at most every 60ms, not every animation frame.
   */
  onViewChange?: (rect: ViewRect) => void;
  /** Centre the chart on a point in chart units whenever `nonce` changes (animated unless motion is off). */
  jumpTo?: { x: number; y: number; nonce: number } | null;
  /**
   * The selected ship's sail points per turn. When given, each flag on the plotted course is
   * labelled with the turn she reaches it ("T1", "T2"); the sail points stay in its tooltip.
   */
  shipPoints?: number | null;
  /**
   * A short burst at a port (a ring, a splash, coins, crates, a flash or crossed swords; 'raid',
   * crossed cannon in smoke; 'escort', a brief shield), played whenever `nonce` changes: the HUD
   * drives it while rivals' turns replay. With `shipId` (a raid's target, say) it plays at that
   * ship's sprite while she is on the chart, else at the port.
   */
  pulse?: { portId: string; kind: PulseKind; colour?: string; nonce: number; shipId?: string } | null;
  /**
   * Box selection: Shift and drag on the chart (or press and hold, then drag, on touch) draws a
   * brass marquee; on release this is called with the ids of every ship whose sprite centre lies
   * inside it (anyone's: the caller keeps the viewer's own). `additive` is true when Ctrl or Cmd
   * was also held, and for a Shift-click on a single ship (then `shipIds` is that one ship). A
   * plain drag still pans. Without this prop Shift-drag pans like any drag.
   */
  onBoxSelect?: (shipIds: string[], additive: boolean) => void;
  /** Further ships in hand (a group): each wears the selection ring, as `selectedShipId` does. */
  selectedShipIds?: string[];
  /** Ports a strike has shut this turn (`portStruck` in sim/events.ts): the fort flies at half mast. */
  struckPorts?: PortId[];
  /**
   * Ports where the viewer keeps an agent. When omitted, read from the viewer's captain
   * (`captain.agents`).
   */
  agentPorts?: PortId[];
  /** Contested quays (bible 8.2): ports where two ships are bidding for a berth; the fort flies crossed pennants. */
  contestedPorts?: PortId[];
  /** Escorts and privateers (bible 8.3): ships with an escort hired for the passage; a small sloop sails in company, astern. */
  escorted?: Set<string>;
  /** Ships carrying their owner's letter of marque: a black swallow-tail with her captain's colour flies over her. */
  privateers?: Set<string>;
  /**
   * A privateer's reach (`RAID_REACH`, in sail points) drawn as a highlighted stretch of her current
   * leg either side of her, not a circle: raids are made on the same leg, either direction.
   */
  raidArc?: { shipId: string; reach: number } | null;
  /**
   * Contested quays: a port's berths, taken and waiting (null where the rule is off). The port card's
   * Berths row reads "2 of 2, 1 waiting" and the fort shows a pip per berth.
   */
  berthInfo?: (portId: PortId) => { berths: number; berthed: number; waiting: number } | null;
  /**
   * Port upgrades (sim/upgrades.ts): each port's establishments by captain. Tier 2 (a warehouse)
   * and tier 3 (a wharf) are marked on the fort in the captain's colour, a wharf also gets its jetty
   * beside the fort, and the port card lists "Warehouse" and "Wharf". Tier 1 (an agent) draws nothing.
   */
  establishments?: Partial<Record<PortId, { captainId: string; tier: 1 | 2 | 3 }[]>>;
  /** Ships lying at their captain's own wharf: drawn tied at its jetty, apart from the berths and the roads. */
  wharfShips?: Set<string>;
}

export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
  worldW: number;
  worldH: number;
}

/** Names on the chart follow the light or dark mode: the HUD's ink, on its own halo token. */
const INK = UI.text;
const HALO = MARK.labelHalo;
/** Ship colour when a captain is unknown. */
const NO_COLOUR = 'var(--tr-hud-text-soft, #5c4630)';
/** How long a finger must rest before a press becomes a hold (port card, or the start of a box). */
const LONG_PRESS_MS = 420;

const ZOOM_MIN = 1;
const ZOOM_MAX = 7;
const DRAG_THRESHOLD = 5;
/**
 * The smallest a port name may appear on screen, in pixels. Labels are authored at 13 chart units,
 * which is plenty on a big monitor and unreadable on a phone or a short laptop, where the chart is
 * drawn at well under one pixel per unit. Below this they are lifted; zoomed in they grow normally.
 */
const MIN_LABEL_PX = 12;
/** Port names are authored at 10.5 units; this keeps them at MIN_LABEL_PX at least. */
const MIN_PX_PER_UNIT = MIN_LABEL_PX / 10.5;
/** And at most this many pixels per unit when zoomed in (a ship's 30 units, about 54px). */
const MAX_PX_PER_UNIT = 1.8;


/** Vertical pan is clamped so the sheet's top and bottom edges never scroll into view. */
const clampPanY = (panY: number, zoom: number) =>
  Math.min(0, Math.max(VB_HEIGHT * (1 - zoom), panY));

/** A quay's berthed ships, or the ships waiting in its roads, and how their tag reads. */
interface Stack {
  /** The port id for a quay; `roads:<port>` for its roads. */
  key: string;
  port: PortId;
  roads: boolean;
  x: number;
  top: number;
  bottom: number;
  lines: BerthLine[];
  open: boolean;
  /** The tag goes under the keels: the roads' or a wharf's lying south of the port, or a quay whose berth fan opens southward. */
  seaward: boolean;
  /** Ships tied at their own wharves (port upgrades): placed like the roads' tag, named only when in hand. */
  wharf?: boolean;
  /**
   * Shown only for a stack of hulls (map/labels.ts `quayStacks`) with nobody there named: just its
   * "+N" chip (`stackChip`, the count it hides) until opened.
   */
  chipOnly?: number;
}

export default function MapView({
  ships,
  captains,
  contracts,
  selectedShipId,
  onPortClick,
  plannedRoute,
  season,
  showPiracy,
  viewerId,
  race = null,
  errandPorts = [],
  focusPort = null,
  inset,
  onShipClick,
  onViewChange,
  jumpTo = null,
  shipPoints = null,
  pulse = null,
  onBoxSelect,
  selectedShipIds,
  struckPorts,
  agentPorts,
  contestedPorts,
  escorted,
  privateers,
  raidArc = null,
  berthInfo,
  establishments,
  wharfShips,
}: MapViewProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [view, setView] = useState({ zoom: 1, panX: 0, panY: 0 });
  const [hoveredPort, setHoveredPort] = useState<PortId | null>(null);
  const [hoveredShip, setHoveredShip] = useState<string | null>(null);
  /** The port or ship holding keyboard focus ('port:<id>' or 'ship:<id>'), for its ring. */
  const [focusKey, setFocusKey] = useState<string | null>(null);
  /** A port or ship whose card a finger pinned with a press and hold (touch has no hover). */
  const [pinnedPort, setPinnedPort] = useState<PortId | null>(null);
  const [pinnedShip, setPinnedShip] = useState<string | null>(null);
  /** A crowded quay whose list of names is open: under the pointer, or pinned by a tap on its chip. */
  const [stackHover, setStackHover] = useState<string | null>(null);
  const [stackPinned, setStackPinned] = useState<string | null>(null);
  /** A crowd of ships at sea whose list is open (its key: the crowd's ship ids). */
  const [seaHover, setSeaHover] = useState<string | null>(null);
  const [seaPinned, setSeaPinned] = useState<string | null>(null);
  /** The marquee drawn by a box selection: moved directly, so a drag never re-renders the chart. */
  const marqueeRef = useRef<HTMLDivElement | null>(null);
  const baked = useBakedChart();
  /** The view the still layers were last painted at (see `layerFrame`, by the return below). */
  const anchorRef = useRef<{ zoom: number; panX: number; panY: number; w: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const pace = usePace();
  const animate = pace !== 'off';
  /**
   * Stable handlers for the memoised ship marks: the caller passes fresh closures every render, and a
   * mark that skipped a render must still call the latest one, so these read it from a ref.
   */
  const latest = useRef({ onShipClick, onBoxSelect });
  latest.current = { onShipClick, onBoxSelect };
  const shipClick = useMemo(() => (id: string) => latest.current.onShipClick?.(id), []);
  /**
   * The ship last picked from a tag's list: shown on top of her stack (map/labels.ts `quayStacks`),
   * a rival's too (picking a rival selects nothing), until the selection next changes.
   */
  const [stackPick, setStackPick] = useState<string | null>(null);
  const tagPick = useMemo(() => (id: string) => {
    setStackPick(id);
    // A rival's card pins too (a stack holding the selected ship still shows that one).
    setPinnedShip(id);
    latest.current.onShipClick?.(id);
  }, []);
  const shipShiftClick = useMemo(() => (id: string) => latest.current.onBoxSelect?.([id], true), []);

  /**
   * The chart fills its pane. Its height always shows the whole sheet from pole to pole; its width
   * shows as much of the world as the pane has room for, so a wide screen sees past the date line
   * into the repeated copy beyond it and a phone sees an ocean at a time and pans round. `scale` is
   * screen pixels per chart unit at zoom 1, and `vbWidth` the chart units across.
   */
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      setSize(prev => (prev.w === r.width && prev.h === r.height ? prev : { w: r.width, h: r.height }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = size.h > 0 ? size.h / VB_HEIGHT : 0;
  const vbWidth = scale > 0 ? size.w / scale : VB_WIDTH;
  const insetL = scale > 0 ? (inset?.left ?? 0) / scale : 0;
  const insetR = scale > 0 ? (inset?.right ?? 0) / scale : 0;
  const insetB = scale > 0 ? (inset?.bottom ?? 0) / scale : 0;
  /** The top band in pane pixels and in chart units (zero unless the caller passes `inset.top`). */
  const insetTopPx = Math.max(0, inset?.top ?? 0);
  const insetT = scale > 0 ? insetTopPx / scale : 0;
  /** How much to enlarge marks and names so they never drop below a readable size on screen. */
  // Marks, names and ships hold a screen size between MIN_PX_PER_UNIT and MAX_PX_PER_UNIT pixels per
  // design unit: lifted when the chart is drawn small, and capped when zoomed right in, so a ship
  // never swells to fill the screen and a name never shrinks past reading.
  const lift =
    scale > 0 ? Math.min(MAX_PX_PER_UNIT, Math.max(MIN_PX_PER_UNIT, scale * view.zoom)) / (scale * view.zoom) : 1;

  const colourOf = useMemo(
    () => Object.fromEntries(captains.map(c => [c.id, c.colour])),
    [captains],
  );
  const nameOf = useMemo(
    () => Object.fromEntries(captains.map(c => [c.id, c.name.replace('Capt. ', '')])),
    [captains],
  );

  const contractPorts = useMemo(() => {
    const set = new Set<PortId>();
    for (const c of contracts) {
      if (c.fills.length >= 2) continue;
      set.add(c.destination);
      // Cards name no source, so every port stocking the good is on the race — which is rather the
      // point of dropping the source, and the chart should show it.
      for (const seller of sourcesFor(c.good, c.destination)) set.add(seller);
    }
    return set;
  }, [contracts]);

  /** Every ship in hand: the selected one and any group. */
  const selectedKey = [selectedShipId ?? '', ...(selectedShipIds ?? [])].join(',');
  const selectedSet = useMemo(() => new Set(selectedKey.split(',').filter(Boolean)), [selectedKey]);

  /**
   * What each port means to the viewer this turn, for its fort's flag and badges (map/PortFort.tsx):
   * the port being plotted to, ports a strike has shut, tea-race ports, ports where the selected
   * ship could land a commission now, Admiralty dispatches, and the viewer's agents.
   */
  const fortInfo = useMemo(() => {
    const sel = selectedShipId ? ships.find(s => s.id === selectedShipId) : undefined;
    const landNow = new Set<PortId>();
    if (sel && sel.ownerId === viewerId) for (const c of landable(sel, contracts)) landNow.add(c.destination);
    const viewer = captains.find(c => c.id === viewerId);
    return {
      target: plannedRoute && plannedRoute.length > 1 ? plannedRoute[plannedRoute.length - 1] : null,
      landNow,
      struck: new Set<PortId>(struckPorts ?? []),
      race: new Set<PortId>(race ? [...race.ports, race.finish] : []),
      errand: new Set<PortId>(errandPorts),
      agent: new Set<PortId>(agentPorts ?? viewer?.agents ?? []),
      contested: new Set<PortId>(contestedPorts ?? []),
    };
  }, [selectedShipId, ships, viewerId, contracts, captains, plannedRoute, struckPorts, race, errandPorts, agentPorts, contestedPorts]);

  /** Pan so a chart point sits mid-way across the part of the pane no panel covers. */
  const centreOn = (x: number, y: number | null, zoom: number) => {
    const midX = (insetL + vbWidth - insetR) / 2;
    const midY = (insetT + VB_HEIGHT - insetB) / 2;
    return {
      zoom,
      panX: wrapPanX(midX - x * zoom, zoom),
      panY: y === null ? clampPanY(0, zoom) : clampPanY(midY - y * zoom, zoom),
    };
  };

  /** Back to the whole sheet's height, centred on the port in focus (the player's own waters). */
  const fit = () => {
    const p = focusPort ? PORT_POINTS[focusPort] : null;
    setView(centreOn(p ? p.x : VB_WIDTH / 2, null, 1));
  };

  // Fit once the pane has a size. Not again on resize: that would throw away the player's view.
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || scale <= 0) return;
    fitted.current = true;
    fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale]);

  // A port newly in focus that is hidden under a panel or off the pane is brought into the open.
  useEffect(() => {
    if (!focusPort || scale <= 0) return;
    const p = PORT_POINTS[focusPort];
    if (!p) return;
    setView(prev => {
      // The port is drawn in every copy of the world; measure the copy nearest the middle.
      const mid = (insetL + vbWidth - insetR) / 2;
      let sx = prev.panX + p.x * prev.zoom;
      const span = VB_WIDTH * prev.zoom;
      while (sx - mid > span / 2) sx -= span;
      while (mid - sx > span / 2) sx += span;
      const sy = prev.panY + p.y * prev.zoom;
      const margin = 50 / scale;
      if (sx > insetL + margin && sx < vbWidth - insetR - margin && sy > insetT + margin && sy < VB_HEIGHT - insetB - margin) return prev;
      return centreOn(p.x, p.y, prev.zoom);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPort]);

  /** Zoom about a point given in chart units across the pane (the pane's middle when omitted). */
  const zoomAt = (factor: number, vbX?: number, vbY?: number) =>
    setView(prev => {
      const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, prev.zoom * factor));
      const cx = vbX ?? (insetL + vbWidth - insetR) / 2;
      const cy = vbY ?? (insetT + VB_HEIGHT - insetB) / 2;
      const panX = cx - ((cx - prev.panX) / prev.zoom) * zoom;
      const panY = cy - ((cy - prev.panY) / prev.zoom) * zoom;
      return { zoom, panX: wrapPanX(panX, zoom), panY: clampPanY(panY, zoom) };
    });
  const zoomBy = (factor: number) => zoomAt(factor);

  // Kept in a ref so the native listeners below, attached once, always see the current geometry.
  const live = useRef({ scale, zoomAt });
  live.current = { scale, zoomAt };

  // Scroll-to-zoom needs a real native listener: React registers `wheel` passively and silently
  // ignores preventDefault() inside a JSX onWheel handler.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // A port card capped with its own scroll (and taking the pointer) scrolls itself.
      const card = (e.target as Element | null)?.closest?.('[data-port-card-capped]');
      if (card && getComputedStyle(card).pointerEvents !== 'none') return;
      e.preventDefault();
      if (jumpRaf.current !== null) cancelAnimationFrame(jumpRaf.current);
      jumpRaf.current = null;
      const { scale: sc, zoomAt: z } = live.current;
      // A momentarily zero-sized pane (it happens behind a modal) would make this NaN, and once NaN
      // is in the view state nothing recovers it.
      if (!Number.isFinite(sc) || sc <= 0) return;
      const rect = el.getBoundingClientRect();
      // Trackpads send many small deltas, a mouse wheel a few large ones: scale by the delta.
      const factor = Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.0035);
      z(factor, (e.clientX - rect.left) / sc, (e.clientY - rect.top) / sc);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Keyboard: + and - zoom, 0 fits. Ignored while typing in a field.
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '+' || e.key === '=') live.current.zoomAt(1.3);
      else if (e.key === '-' || e.key === '_') live.current.zoomAt(1 / 1.3);
      else if (e.key === '0') fitRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /**
   * Arrows and WASD pan while the chart itself has focus (it is a tab stop with a visible ring).
   * Deliberately local, not global: the HUD binds its own keys on the window, and none of these.
   */
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || scale <= 0) return;
    // Enter on the chart itself steps onto the port nearest the middle; Tab then walks the ports.
    if (e.key === 'Enter' && e.target === e.currentTarget) {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const r = wrap.getBoundingClientRect();
      const cx = r.left + (inset?.left ?? 0) + (r.width - (inset?.left ?? 0) - (inset?.right ?? 0)) / 2;
      const cy = r.top + (insetTopPx + r.height - (inset?.bottom ?? 0)) / 2;
      let best: SVGElement | null = null;
      let bestD = Infinity;
      wrap.querySelectorAll<SVGElement>('[data-port-focus]').forEach(el => {
        const b = el.getBoundingClientRect();
        const d = Math.hypot(b.left + b.width / 2 - cx, b.top + b.height / 2 - cy);
        if (d < bestD) { bestD = d; best = el; }
      });
      if (best) {
        e.preventDefault();
        (best as SVGElement).focus({ preventScroll: true });
      }
      return;
    }
    const step = (vbWidth - insetL - insetR) * 0.18;
    const stepY = (VB_HEIGHT - insetB - insetT) * 0.18;
    let dx = 0, dy = 0;
    switch (e.key) {
      case 'ArrowLeft': case 'a': case 'A': dx = step; break;
      case 'ArrowRight': case 'd': case 'D': dx = -step; break;
      case 'ArrowUp': case 'w': case 'W': dy = stepY; break;
      case 'ArrowDown': case 's': case 'S': dy = -stepY; break;
      default: return;
    }
    e.preventDefault();
    cancelJump();
    setView(prev => ({
      zoom: prev.zoom,
      panX: wrapPanX(prev.panX + dx, prev.zoom),
      panY: clampPanY(prev.panY + dy, prev.zoom),
    }));
  };

  /** The jump in flight, if any; any hand on the chart (drag, wheel, keys) cancels it. */
  const jumpRaf = useRef<number | null>(null);
  const cancelJump = () => {
    if (jumpRaf.current !== null) cancelAnimationFrame(jumpRaf.current);
    jumpRaf.current = null;
  };
  useEffect(() => cancelJump, []);

  // Jump: centre on a chart point whenever the nonce changes, the short way round the wrap.
  const lastNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!jumpTo || scale <= 0 || jumpTo.nonce === lastNonce.current) return;
    lastNonce.current = jumpTo.nonce;
    if (!Number.isFinite(jumpTo.x) || !Number.isFinite(jumpTo.y)) return;
    cancelJump();
    const from = viewRef.current;
    const to = centreOn(((jumpTo.x % VB_WIDTH) + VB_WIDTH) % VB_WIDTH, jumpTo.y, from.zoom);
    const span = VB_WIDTH * from.zoom;
    let dPan = to.panX - from.panX;
    if (dPan > span / 2) dPan -= span;
    if (dPan < -span / 2) dPan += span;
    const dur = paced(520, pace);
    if (dur <= 0) {
      setView(to);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const k = easeInOut(Math.min(1, (now - t0) / dur));
      setView({
        zoom: from.zoom,
        panX: wrapPanX(from.panX + dPan * k, from.zoom),
        panY: clampPanY(from.panY + (to.panY - from.panY) * k, from.zoom),
      });
      jumpRaf.current = k < 1 ? requestAnimationFrame(step) : null;
    };
    jumpRaf.current = requestAnimationFrame(step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo?.nonce, scale]);

  // Report the visible rectangle, throttled to one call per 60ms with the latest value.
  const viewRef = useRef(view);
  viewRef.current = view;
  const viewCb = useRef(onViewChange);
  viewCb.current = onViewChange;
  const viewTimer = useRef<number | null>(null);
  const rectNow = (): ViewRect => {
    const v = viewRef.current;
    const x = -v.panX / v.zoom;
    return {
      x: ((x % VB_WIDTH) + VB_WIDTH) % VB_WIDTH,
      y: -v.panY / v.zoom,
      w: vbWidth / v.zoom,
      h: VB_HEIGHT / v.zoom,
      worldW: VB_WIDTH,
      worldH: VB_HEIGHT,
    };
  };
  const rectFn = useRef(rectNow);
  rectFn.current = rectNow;
  useEffect(() => {
    if (!viewCb.current || scale <= 0 || viewTimer.current !== null) return;
    viewTimer.current = window.setTimeout(() => {
      viewTimer.current = null;
      // A transition: the caller re-renders its whole deck on this (the minimap), and that work
      // must yield to the next pan frame rather than hold it up.
      const rect = rectFn.current();
      startTransition(() => viewCb.current?.(rect));
    }, 60);
  }, [view, vbWidth, scale]);
  useEffect(() => () => {
    if (viewTimer.current !== null) window.clearTimeout(viewTimer.current);
  }, []);

  /**
   * Floating money: when a captain's cash changes between renders, "+£240" or "−£52" rises over
   * their ship in port (or their first ship). Read from the props alone, so the sim knows nothing
   * of it; nothing floats on the first render, nor with motion off.
   */
  const prevCash = useRef<Record<string, number> | null>(null);
  const floatSeq = useRef(0);
  const floatTimers = useRef<number[]>([]);
  const [floats, setFloats] = useState<{ id: number; captainId: string; amount: number }[]>([]);
  useEffect(() => {
    const prev = prevCash.current;
    prevCash.current = Object.fromEntries(captains.map(c => [c.id, c.cash]));
    if (!prev) return;
    const life = paced(1700, pace);
    if (life <= 0) return;
    const added = captains
      .filter(c => prev[c.id] !== undefined && c.cash !== prev[c.id])
      .map(c => ({ id: ++floatSeq.current, captainId: c.id, amount: c.cash - prev[c.id] }));
    if (!added.length) return;
    setFloats(list => [...list, ...added].slice(-8));
    const ids = new Set(added.map(f => f.id));
    floatTimers.current.push(window.setTimeout(() => setFloats(list => list.filter(f => !ids.has(f.id))), life + 80));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captains]);
  useEffect(() => () => floatTimers.current.forEach(t => window.clearTimeout(t)), []);

  /**
   * Port pulses for the rivals' replayed turns: each new `pulse.nonce` adds one burst at its port,
   * removed when it has played. With motion off it is still shown, still, for a moment.
   */
  const [pulses, setPulses] = useState<{ portId: string; kind: PulseKind; colour?: string; nonce: number; shipId?: string }[]>([]);
  const lastPulse = useRef<number | null>(null);
  const pulseTimers = useRef<number[]>([]);
  useEffect(() => {
    if (!pulse || pulse.nonce === lastPulse.current) return;
    lastPulse.current = pulse.nonce;
    if (!PORT_POINTS[pulse.portId as PortId] && !(pulse.shipId && ships.some(sh => sh.id === pulse.shipId))) return;
    const item = { ...pulse };
    setPulses(list => [...list.filter(x => x.nonce !== item.nonce), item].slice(-6));
    const life = Math.max(900, paced(1300, pace));
    pulseTimers.current.push(window.setTimeout(() => setPulses(list => list.filter(x => x.nonce !== item.nonce)), life));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pulse?.nonce]);
  useEffect(() => () => pulseTimers.current.forEach(t => window.clearTimeout(t)), []);

  /**
   * Drag to pan, pinch to zoom. The pane only captures the pointer once it has moved past a few
   * pixels, so a tap on a port still reaches the port; a click that ends a drag is swallowed so
   * letting go over a port does not also lay a course to it.
   */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const travelled = useRef(0);
  const pinch = useRef<number | null>(null);
  /**
   * A box selection in progress: armed by Shift on a mouse press, or by a press held still for
   * LONG_PRESS_MS on touch. While armed the pointer draws the marquee instead of panning.
   */
  const box = useRef<{ x0: number; y0: number; x1: number; y1: number; armed: boolean; additive: boolean } | null>(null);
  const holdTimer = useRef<number | null>(null);
  /** What a held press started on, for the card it pins when the finger lifts without moving. */
  const holdOn = useRef<{ port: PortId | null; ship: string | null }>({ port: null, ship: null });
  /** Set when a hold has done its work, so the click that follows it is swallowed. */
  const swallowClick = useRef(false);
  const clearHold = () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };
  useEffect(() => clearHold, []);

  const drawMarquee = () => {
    const el = marqueeRef.current;
    const b = box.current;
    const wrap = wrapRef.current;
    if (!el || !wrap) return;
    if (!b || !b.armed || travelled.current <= DRAG_THRESHOLD) {
      el.removeAttribute('data-on');
      return;
    }
    const r = wrap.getBoundingClientRect();
    const x = Math.min(b.x0, b.x1) - r.left;
    const y = Math.min(b.y0, b.y1) - r.top;
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.style.width = `${Math.abs(b.x1 - b.x0)}px`;
    el.style.height = `${Math.abs(b.y1 - b.y0)}px`;
    el.setAttribute('data-on', '');
  };

  /** Ships whose sprite centre lies inside a rectangle given in client pixels, any world copy. */
  const shipsInBox = (x0: number, y0: number, x1: number, y1: number): string[] => {
    const wrap = wrapRef.current;
    if (!wrap || scale <= 0) return [];
    const r = wrap.getBoundingClientRect();
    const [lx, hx] = [Math.min(x0, x1) - r.left, Math.max(x0, x1) - r.left];
    const [ly, hy] = [Math.min(y0, y1) - r.top, Math.max(y0, y1) - r.top];
    const out: string[] = [];
    for (const ship of ships) {
      const c = centreOf(ship);
      if (!c) continue;
      const py = (view.panY + (c.y - 9 * lift) * view.zoom) * scale;
      const hit = copies.some(o => {
        const px = (view.panX + (c.x + 2 * lift + o) * view.zoom) * scale;
        return px >= lx && px <= hx && py >= ly && py <= hy;
      });
      if (hit) out.push(ship.id);
    }
    return out;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelJump();
    swallowClick.current = false;
    if (pinnedPort) setPinnedPort(null);
    if (pinnedShip) setPinnedShip(null);
    // A tap anywhere but a quay's names closes a list a tap opened.
    if (stackPinned && !(e.target as Element | null)?.closest?.('[data-berth-tag], [data-roads-tag], [data-wharf-tag]')) setStackPinned(null);
    if (seaPinned && !(e.target as Element | null)?.closest?.('[data-sea-tag]')) setSeaPinned(null);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) {
      travelled.current = 0;
      box.current = null;
      clearHold();
      const t = e.target as Element | null;
      holdOn.current = {
        port: (t?.getAttribute?.('data-port-hit') as PortId | null) ?? null,
        ship: t?.getAttribute?.('data-ship-hit') ?? null,
      };
      if (e.pointerType === 'mouse') {
        if (e.shiftKey && onBoxSelect) {
          box.current = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, armed: true, additive: e.ctrlKey || e.metaKey };
        }
      } else {
        // Touch: a press held still becomes a hold, which pins a card or starts a box.
        const at = { x: e.clientX, y: e.clientY };
        holdTimer.current = window.setTimeout(() => {
          holdTimer.current = null;
          if (pointers.current.size !== 1 || travelled.current > DRAG_THRESHOLD) return;
          box.current = { x0: at.x, y0: at.y, x1: at.x, y1: at.y, armed: true, additive: false };
          swallowClick.current = true;
          const { port, ship } = holdOn.current;
          // A hold on a port or ship shows its card at once; a drag from here becomes a box.
          if (port) setPinnedPort(port);
          else if (ship) setPinnedShip(ship);
        }, LONG_PRESS_MS);
      }
    }
    if (pointers.current.size === 2) {
      clearHold();
      if (box.current) {
        box.current = null;
        drawMarquee();
      }
      const [a, b] = [...pointers.current.values()];
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prevPt = pointers.current.get(e.pointerId);
    if (!prevPt || scale <= 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = wrapRef.current?.getBoundingClientRect();
      if (pinch.current && rect) zoomAt(d / pinch.current, ((a.x + b.x) / 2 - rect.left) / scale, ((a.y + b.y) / 2 - rect.top) / scale);
      pinch.current = d;
      travelled.current = 99;
      return;
    }
    const dx = e.clientX - prevPt.x, dy = e.clientY - prevPt.y;
    travelled.current += Math.abs(dx) + Math.abs(dy);
    const b = box.current;
    if (b && b.armed) {
      // Drawing the marquee: the chart stays put, and nothing re-renders while the box grows.
      b.x1 = e.clientX;
      b.y1 = e.clientY;
      if (travelled.current > DRAG_THRESHOLD && !wrapRef.current?.hasPointerCapture(e.pointerId)) wrapRef.current?.setPointerCapture(e.pointerId);
      if (travelled.current > DRAG_THRESHOLD && (pinnedPort || pinnedShip)) {
        setPinnedPort(null);
        setPinnedShip(null);
      }
      drawMarquee();
      return;
    }
    if (travelled.current <= DRAG_THRESHOLD) return;
    clearHold();
    if (!wrapRef.current?.hasPointerCapture(e.pointerId)) wrapRef.current?.setPointerCapture(e.pointerId);
    if (!dragging) setDragging(true);
    setView(prev => ({
      zoom: prev.zoom,
      panX: wrapPanX(prev.panX + dx / scale, prev.zoom),
      panY: clampPanY(prev.panY + dy / scale, prev.zoom),
    }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    clearHold();
    const b = box.current;
    if (b && b.armed && pointers.current.size === 0) {
      box.current = null;
      drawMarquee();
      if (travelled.current > DRAG_THRESHOLD && e.type !== 'pointercancel') {
        swallowClick.current = true;
        onBoxSelect?.(shipsInBox(b.x0, b.y0, b.x1, b.y1), b.additive);
      }
    }
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) setDragging(false);
  };

  /** The copies of the world the pane can currently see, as offsets in chart units. */
  const copies = (() => {
    const start = -view.panX / view.zoom;
    const end = start + vbWidth / view.zoom;
    const out: number[] = [];
    for (let k = Math.floor(start / VB_WIDTH) - 1; k <= Math.floor(end / VB_WIDTH); k++) out.push(k * VB_WIDTH);
    return out;
  })();

  /**
   * Every leg, already unwrapped so Pacific crossings run the short way off the edge, and carrying
   * this season's wind.
   *
   * The wind mark is the point of this: a chevron at the leg's midpoint pointing the way the wind
   * is fair, so the chart answers "which way round is fast this season" at a glance rather than
   * making the player discover it by sailing. Legs with no fair direction get no chevron.
   */
  const drawnLegs = useMemo(
    () =>
      LEGS.map(leg => {
        const a = PORT_POINTS[leg.a];
        const b = PORT_POINTS[leg.b];
        const dx = wrapDx(a.x, b.x);

        // Ask both directions; the fair one, if either is, decides where the chevron points.
        const forward = season ? windFor(leg.a, leg.b, season) : null;
        const back = season ? windFor(leg.b, leg.a, season) : null;
        let fairWay: 'forward' | 'back' | null = null;
        let strength = 0;
        let label = '';
        if (forward && back) {
          if (forward.modifier > 0 && forward.modifier >= back.modifier) {
            fairWay = 'forward';
            strength = forward.modifier;
            label = forward.label;
          } else if (back.modifier > 0) {
            fairWay = 'back';
            strength = back.modifier;
            label = back.label;
          } else {
            // Neither way is fair — the doldrums and the horse latitudes.
            label = forward.label;
          }
        }

        // The lane's drawn course (map/paths.ts), and its marks' places along it: the distance and
        // the wind at the middle, the worst pirate waters two thirds along.
        const curve = legCurve(leg.a, leg.b);
        const mid = pointOnLeg(leg.a, leg.b, 0.5);
        const twoThirds = pointOnLeg(leg.a, leg.b, 2 / 3);
        const end = curve.pts[curve.pts.length - 1] ?? { x: a.x + dx, y: b.y };
        return {
          key: `${leg.a}-${leg.b}`,
          x1: a.x,
          y1: a.y,
          x2: end.x,
          y2: end.y,
          d: curve.d,
          mid,
          twoThirds,
          distance: leg.distance,
          /** True for the four Pacific legs — drawn twice so both edges of the seam are covered. */
          wraps: Math.abs(dx) !== Math.abs(b.x - a.x) || curve.pts.some(p => p.x < 0 || p.x > VB_WIDTH),
          /** The copies to draw it in: its own, and one world over for each edge its course runs off. */
          shifts: [0, ...(curve.pts.some(p => p.x < 0) ? [VB_WIDTH] : []), ...(curve.pts.some(p => p.x > VB_WIDTH) ? [-VB_WIDTH] : [])],
          fairWay,
          strength,
          windLabel: label,
          becalmed: Boolean(forward && back && forward.modifier < 0 && back.modifier < 0),
          piracy: showPiracy ? piracyRating(leg.a, leg.b) : 0,
          storm: season ? stormRating(leg.a, leg.b, season) : 0,
        };
      }),
    [season, showPiracy],
  );

  /**
   * Where the storm cells sit. One per stormy leg at most, the worst weather first, on a stretch of
   * the lane clear of every port and of the other cells: in winter every short North Sea leg is
   * stormy, and a cloud on each would bury the home port. Display only.
   */
  const stormSpots = useMemo(() => {
    const out = new Map<string, { x: number; y: number; ux: number; uy: number }>();
    const placed: { x: number; y: number }[] = [];
    const legs = drawnLegs.filter(l => l.storm >= 3).sort((a, b) => b.storm - a.storm);
    for (const leg of legs) {
      for (const t of [1 / 3, 1 / 2, 2 / 3, 1 / 4, 3 / 4]) {
        const [a, b] = leg.key.split('-');
        const at = pointOnLeg(a, b, t);
        const x = at.x;
        const y = at.y;
        const near = (a: { x: number; y: number }, r: number) => {
          let dx = Math.abs(a.x - x) % VB_WIDTH;
          if (dx > VB_WIDTH / 2) dx = VB_WIDTH - dx;
          return Math.hypot(dx, a.y - y) < r;
        };
        if (PORTS.some(p => near(PORT_POINTS[p.id], 40))) continue;
        if (placed.some(c => near(c, 120))) continue;
        out.set(leg.key, { x, y, ux: at.ux, uy: at.uy });
        placed.push({ x, y });
        break;
      }
    }
    return out;
  }, [drawnLegs]);

  /** The course being plotted: the line, and a flag at each port after the first with the
   * distance run to it. */
  const route = useMemo(() => {
    if (!plannedRoute || plannedRoute.length < 2) return null;
    const ids = plannedRoute.filter(id => PORT_POINTS[id]);
    // Along each leg's drawn course (map/paths.ts), as one continuous unwrapped run; a flag where
    // each port falls on it.
    const course = runPath(ids);
    const pts = course.at.map(k => course.pts[k]);
    let run = 0;
    const flags = pts.map((p, i) => {
      if (i > 0) {
        const a = ids[i - 1], b = ids[i];
        const leg = LEGS.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
        run += leg ? leg.distance : 0;
      }
      return { x: p.x, y: p.y, id: ids[i], run, last: i === pts.length - 1 };
    });
    return { d: pathD(course.pts), flags };
  }, [plannedRoute]);

  /**
   * Port upgrades: each port's wharves (tier 3), in their owners' order in `establishments`, as
   * `port:captain,captain;...`, and each ship tied at one with her wharf's place there, as
   * `ship:k,...`. Strings, so a caller building the props afresh every render recomputes nothing.
   */
  const wharfPorts = (() => {
    const parts: string[] = [];
    for (const port of PORTS) {
      const own = (establishments?.[port.id] ?? []).filter(e => e.tier === 3).map(e => e.captainId);
      if (own.length) parts.push(`${port.id}:${own.join(',')}`);
    }
    return parts.join(';');
  })();
  const wharfKey = (() => {
    if (!wharfShips || wharfShips.size === 0) return '';
    const owners = new Map(wharfPorts.split(';').filter(Boolean).map(p => {
      const [port, list] = p.split(':');
      return [port, list.split(',')] as const;
    }));
    const taken = new Map<string, Set<number>>();
    const parts: string[] = [];
    for (const s of ships) {
      if (!s.location || s.roads || !wharfShips.has(s.id)) continue;
      const own = owners.get(s.location) ?? [];
      const used = taken.get(s.location) ?? new Set<number>();
      let k = own.indexOf(s.ownerId);
      // No wharf listed for her owner (or two of hers there): the next place past the listed ones.
      if (k < 0 || used.has(k)) for (k = own.length; used.has(k); k++);
      used.add(k);
      taken.set(s.location, used);
      parts.push(`${s.id}:${k}`);
    }
    return parts.join(',');
  })();
  /** Each port's warehouses and wharves (tier 2 and 3) as `port:tier|captain,...;...`, for the same reason. */
  const estabKey = (() => {
    const parts: string[] = [];
    for (const port of PORTS) {
      const list = (establishments?.[port.id] ?? []).filter(e => e.tier >= 2);
      if (list.length) parts.push(`${port.id}:${list.map(e => `${e.tier}|${e.captainId}`).join(',')}`);
    }
    return parts.join(';');
  })();
  /**
   * What the establishments draw at each port: the fort's row of marks (`"<tier>|<colour>"`, for
   * PortFort), each wharf's jetty (from the wall to where her ship ties up, in chart units at this
   * lift) and the boxes the names keep clear of.
   */
  const estab = useMemo(() => {
    const marks: Partial<Record<PortId, string[]>> = {};
    const jetties: { port: PortId; k: number; colour: string; a: { x: number; y: number }; b: { x: number; y: number }; tie: { x: number; y: number } }[] = [];
    const boxes: { id: string; box: Box }[] = [];
    for (const part of estabKey.split(';')) {
      if (!part) continue;
      const [port, list] = part.split(':') as [PortId, string];
      const p = PORT_POINTS[port];
      if (!p) continue;
      const entries = list.split(',').map(e => ({ tier: e.slice(0, 1), captainId: e.slice(2) }));
      marks[port] = entries.map(e => `${e.tier}|${colourOf[e.captainId] ?? NO_COLOUR}`);
      const eb = estabBox(entries.length, lift, PORT_BY_ID[port]?.home ? 1.2 : 1);
      boxes.push({ id: `estab:${port}`, box: { x0: p.x + eb.x0, y0: p.y + eb.y0, x1: p.x + eb.x1, y1: p.y + eb.y1 } });
    }
    for (const part of wharfPorts.split(';')) {
      if (!part) continue;
      const [port, list] = part.split(':') as [PortId, string];
      const p = PORT_POINTS[port];
      if (!p) continue;
      list.split(',').forEach((captainId, k) => {
        // From the wall to just past where her hull lies, at her waterline (in front of the hull); a
        // ship moored alongside another in narrow waters shares that one's jetty (map/labels.ts `wharfJetty`).
        const { a, b, tie } = wharfJetty(port, k, lift);
        jetties.push({ port, k, colour: colourOf[captainId] ?? NO_COLOUR, a, b, tie });
        const pad = 2.5 * lift;
        boxes.push({ id: `wharf:${port}:${k}`, box: { x0: Math.min(a.x, b.x) - pad, y0: Math.min(a.y, b.y) - pad, x1: Math.max(a.x, b.x) + pad, y1: Math.max(a.y, b.y) + pad } });
      });
    }
    return { marks, jetties, boxes };
  }, [estabKey, wharfPorts, colourOf, lift]);

  /** A wharf ship's place among her port's wharves (map/labels.ts `wharfSpot`). */
  const wharfIdx = useMemo(() => {
    const out: Record<string, number> = {};
    for (const part of wharfKey.split(',')) {
      if (!part) continue;
      const i = part.lastIndexOf(':');
      out[part.slice(0, i)] = Number(part.slice(i + 1));
    }
    return out;
  }, [wharfKey]);
  const atWharf = (s: Ship) => wharfIdx[s.id] !== undefined;

  /**
   * Ships sharing a quay fan out along it instead of stacking on one spot (every fleet starts in the
   * same port). Display only: her true position, and the sailing tween, are unchanged. Each ship's own
   * place: her berth or her place in the roads by arrival, or her wharf's.
   */
  const quayOrder = useMemo(() => {
    const out: Record<string, { index: number; count: number }> = {};
    const byPort: Record<string, string[]> = {};
    // Ships in the roads (contested quays) fan out at their anchorage, apart from those at the quay;
    // a ship at her own wharf (port upgrades) lies at its jetty, by the wharf's place.
    for (const s of ships) {
      if (!s.location) continue;
      if (wharfIdx[s.id] !== undefined) {
        out[s.id] = { index: wharfIdx[s.id], count: 1 };
        continue;
      }
      (byPort[s.roads ? `${s.location}:roads` : s.location] ??= []).push(s.id);
    }
    for (const ids of Object.values(byPort)) ids.forEach((id, i) => (out[id] = { index: i, count: ids.length }));
    return out;
  }, [ships, wharfIdx]);
  /**
   * Where each ship in port is drawn, and how large (map/labels.ts `quayStacks`, `quayScale`). Where
   * the ships lying at a port (berths, roads, wharves) would overlap beyond a touch they are drawn a
   * little smaller, down to 0.8; where even that cannot hold them (a narrow bay at its most crowded),
   * the furthest roads ships and the extra wharf ships collapse into a stack, drawn as one hull at one
   * place (`index`, of `kind`) with a "+N" chip on its tag. `stacks` lists each stack's ships (two or
   * more sharing a place), by `port:kind:place`. Ports not in `scales` draw their ships full size.
   */
  const quayLayout = useMemo(() => {
    const byPort = new Map<string, { ids: string[]; spots: QuaySpot[] }>();
    for (const s of ships) {
      if (!s.location) continue;
      const k = quayOrder[s.id]?.index ?? 0;
      const spot: QuaySpot = s.roads ? { kind: 'roads', k } : wharfIdx[s.id] !== undefined ? { kind: 'wharf', k } : { kind: 'berth', k };
      const g = byPort.get(s.location);
      if (g) {
        g.ids.push(s.id);
        g.spots.push(spot);
      } else byPort.set(s.location, { ids: [s.id], spots: [spot] });
    }
    const scales: Record<string, number> = {};
    const berths: Record<string, { index: number; count: number; kind: QuaySpot['kind'] }> = {};
    const stacks = new Map<string, string[]>();
    for (const [port, { ids, spots }] of byPort) {
      const { scale, place } = quayStacks(port, spots);
      if (scale < 1) scales[port] = scale;
      ids.forEach((id, i) => {
        berths[id] = { index: place[i].k, count: quayOrder[id]?.count ?? 1, kind: place[i].kind };
        const key = `${port}:${place[i].kind}:${place[i].k}`;
        const list = stacks.get(key);
        if (list) list.push(id);
        else stacks.set(key, [id]);
      });
    }
    for (const [key, list] of stacks) if (list.length < 2) stacks.delete(key);
    return { scales, berths, stacks };
  }, [ships, quayOrder, wharfIdx]);
  /** Each ship's drawn place in port (her own, or her stack's). */
  const berths = quayLayout.berths;
  const quayScales = quayLayout.scales;
  /** Where she lies in port, as drawn: at the quay, in the roads or at a wharf (a stack can draw a ship at another kind's place). */
  const drawnKind = (s: Ship): QuaySpot['kind'] => berths[s.id]?.kind ?? (s.roads ? 'roads' : atWharf(s) ? 'wharf' : 'berth');
  /**
   * The ships a stack hides this frame: every one but the ship it shows, which is the one under the
   * pointer, holding focus or selected, else the one last picked from its tag's list (a rival's
   * too) or whose card is pinned, else one in hand, else the viewer's own, else the one whose own
   * place it is. The selected or hovered ship is never the one hidden.
   */
  const focusedShip = focusKey?.startsWith('ship:') ? focusKey.slice(5) : null;
  const stackHidden = useMemo(() => {
    const out = new Set<string>();
    if (quayLayout.stacks.size === 0) return out;
    const byId = new Map(ships.map(s => [s.id, s]));
    for (const [key, ids] of quayLayout.stacks) {
      const list = ids.map(id => byId.get(id)).filter((s): s is Ship => Boolean(s));
      const k = Number(key.slice(key.lastIndexOf(':') + 1));
      const kind = key.split(':')[1];
      const shown =
        list.find(s => s.id === hoveredShip) ??
        list.find(s => s.id === focusedShip) ??
        list.find(s => s.id === selectedShipId) ??
        list.find(s => s.id === stackPick) ??
        list.find(s => s.id === pinnedShip) ??
        list.find(s => selectedSet.has(s.id)) ??
        list.find(s => s.ownerId === viewerId) ??
        list.find(s => quayOrder[s.id]?.index === k && (s.roads ? 'roads' : atWharf(s) ? 'wharf' : 'berth') === kind) ??
        list[0];
      for (const s of list) if (s !== shown) out.add(s.id);
    }
    return out;
    // `atWharf` reads `wharfIdx`, which `quayLayout` follows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quayLayout, ships, quayOrder, hoveredShip, focusedShip, stackPick, pinnedShip, selectedShipId, selectedSet, viewerId]);
  // A pick from a tag's list holds only until the selection next changes.
  useEffect(() => setStackPick(null), [selectedShipId, selectedSet]);
  /** A ship's enlargement this frame: the chart's lift, times her port's crowd scale while she lies there. */
  const liftOf = (s: Ship) => (s.location ? lift * (quayScales[s.location] ?? 1) : lift);
  /**
   * Ships at sea whose sprites would lie on each other on screen fan apart sideways (map/labels.ts
   * `fanSea`), as berths fan along a quay. Display only: by ship id, at this lift; her true place,
   * the lanes and her course are unchanged, and the sprite moves no further than the fan.
   */
  /** Her place this frame before any fan at sea: in port where her place (or her stack's) is drawn. */
  const placeOf = (s: Ship): { x: number; y: number } | null => {
    const b = s.location ? berths[s.id] : undefined;
    if (!s.location || !b || !PORT_POINTS[s.location]) return shipCentre(s, b?.index ?? 0, lift, atWharf(s));
    return b.kind === 'roads' ? roadsSpot(s.location, b.index, lift) : b.kind === 'wharf' ? wharfSpot(s.location, b.index, lift) : berthSpot(s.location, b.index, lift);
  };
  const seaFan = useMemo(() => {
    const list: { id: string; c: { x: number; y: number } }[] = [];
    const fixed: { x: number; y: number }[] = [];
    for (const s of ships) {
      const c = placeOf(s);
      if (!c) continue;
      if (s.location) fixed.push(c);
      else list.push({ id: s.id, c });
    }
    return fanSea(list, lift, fixed);
    // `placeOf` reads `berths` and `wharfIdx`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ships, berths, wharfIdx, lift]);
  /** Where a ship is drawn this frame: her berth in port, her anchorage, or her place at sea (fanned). */
  const centreOf = (s: Ship): { x: number; y: number } | null => {
    const c = placeOf(s);
    const f = s.location ? undefined : seaFan[s.id];
    return c && f ? { x: c.x + f.x, y: c.y + f.y } : c;
  };
  /** The turn a ship making `shipPoints` a turn reaches a point `run` sail points along, if known. */
  const turnOf = (run: number): number | null =>
    shipPoints && shipPoints > 0 && run > 0 ? Math.ceil(run / shipPoints) : null;

  /**
   * Names at each quay with ships (map/labels.ts `berthTag`): one name, the ship under the pointer,
   * holding focus or in hand, with a "+N" chip for her neighbours; the chip opens the full list.
   * A quay with nobody named shows no name, as before. `top` and `bottom` bound the berth stack.
   */
  const stacks = useMemo(() => {
    // Berthed ships and ships waiting in the roads are two groups: a quay's tag sits over its
    // berths, and the roads get their own small tag beside the anchored sprites.
    // Ships at their own wharves (port upgrades) are a third group, beside the fort.
    const byKey = new Map<string, { port: PortId; roads: boolean; wharf: boolean; list: Ship[] }>();
    // By where each is drawn: a ship in a stack belongs to the group of the place she is drawn at.
    for (const s of ships) {
      if (!s.location) continue;
      const kind = drawnKind(s);
      const roads = kind === 'roads';
      const wharf = kind === 'wharf';
      const key = roads ? `roads:${s.location}` : wharf ? `wharf:${s.location}` : s.location;
      const g = byKey.get(key) ?? { port: s.location, roads, wharf, list: [] };
      g.list.push(s);
      byKey.set(key, g);
    }
    const out: Stack[] = [];
    for (const [key, { port, roads, wharf, list }] of byKey) {
      // A group holding a stack is always named, by the hull the stack shows, so its "+N" chip is
      // there to open (map/labels.ts `quayStacks`).
      const hid = list.filter(s => stackHidden.has(s.id));
      const stackShown = hid.length
        ? list.find(s => !stackHidden.has(s.id) && hid.some(h => berths[h.id]?.index === berths[s.id]?.index))
        : undefined;
      const inHand =
        list.find(s => s.id === hoveredShip) ??
        list.find(s => s.id === focusedShip) ??
        list.find(s => s.id === selectedShipId) ??
        list.find(s => selectedSet.has(s.id));
      // The roads are named even with nobody in hand: the viewer's own ship first, else the first.
      const roadsNamed = roads ? list.find(s => s.ownerId === viewerId && !stackHidden.has(s.id)) ?? list[0] : undefined;
      const named = inHand ?? roadsNamed ?? stackShown;
      if (!named) continue;
      const c = centreOf(named);
      if (!c) continue;
      let top = Infinity, bottom = -Infinity;
      for (const s of list) {
        const k = centreOf(s);
        if (!k) continue;
        top = Math.min(top, k.y - 25 * liftOf(s));
        bottom = Math.max(bottom, k.y + 6 * liftOf(s));
      }
      const line = (s: Ship): BerthLine => ({
        id: s.id,
        text: s.ownerId !== viewerId ? nameOf[s.ownerId] ?? '' : s.name,
        rival: s.ownerId !== viewerId,
        colour: colourOf[s.ownerId] ?? NO_COLOUR,
      });
      const rest = list.filter(s => s !== named).sort((a, b) => (berths[a.id]?.index ?? 0) - (berths[b.id]?.index ?? 0));
      const open = list.length > 1 && (stackHover === key || stackPinned === key || (focusedShip !== null && list.some(s => s.id === focusedShip)));
      // The roads' tag goes on the seaward side of the anchorage: under the keels when it lies
      // south of the port, over the masts when north, so it never reaches back over the quay.
      // A wharf's tag goes by the way her own jetty runs (a further wharf can take another bearing).
      const pp = PORT_POINTS[port];
      const jetty = wharf && pp ? { y: (c.y - pp.y) / (Math.hypot(c.x - pp.x, c.y - pp.y) || 1) } : wharfDirOf(port);
      // A quay's names go over the masts, or under the keels where its berth fan opens southward
      // (map/labels.ts `seawardOf`), so they never lie back across the port.
      const seaward = roads ? roadsDirOf(port).y >= -0.2 : wharf ? jetty.y >= -0.2 : seawardOf(port).y > 0.35;
      // A stack with nobody named shows its chip alone, over the hull it draws.
      const chipOnly = !inHand && !roadsNamed && stackShown ? hid.filter(h => berths[h.id]?.index === berths[stackShown.id]?.index).length : undefined;
      if (chipOnly !== undefined && stackShown) {
        const k = centreOf(stackShown);
        if (k) {
          top = k.y - 25 * liftOf(stackShown);
          bottom = k.y + 6 * liftOf(stackShown);
        }
      }
      out.push({ key, port, roads, x: c.x, top, bottom, lines: [line(named), ...rest.map(line)], open, seaward, wharf, chipOnly });
    }
    return out;
    // `centreOf` and `atWharf` read `berths`, `seaFan` and `wharfIdx`, all listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ships, berths, seaFan, wharfIdx, quayScales, lift, hoveredShip, focusedShip, selectedShipId, selectedSet, viewerId, nameOf, colourOf, stackHover, stackPinned, stackHidden]);

  /** A quay's (or the roads') tag geometry, with its names above or below as `below` says. */
  const rawGeom = (st: Stack, below: boolean) =>
    st.chipOnly !== undefined && !st.open
      ? stackChip(st.x, st.top, st.bottom, st.chipOnly, below, lift)
      : st.roads || st.wharf
        ? berthTag(st.x, st.top, st.bottom, st.lines, st.open, below, lift)
        : berthTag(st.x, st.top, st.bottom, st.lines, st.open, below, lift, st.seaward ? undefined : PORT_POINTS[st.port]?.x);
  /** Whether a box (chart units) would sit off the top of the pane or under the HUD band (`inset.top`). */
  const offTop = (b: Box) => scale > 0 && (view.panY + b.y0 * view.zoom) * scale < insetTopPx + 4;

  /**
   * Where each tag goes this frame. A quay's names go over the masts, or under its keels when over
   * them would sit off the top of the pane or under the HUD band. The roads' tag then takes the
   * place, on the seaward side first, then the other, then slid east or west, that covers least of
   * the quay's tag, the ships there and the ports' marks (London's roads lie right beside its berths,
   * and a tag under the anchored ships lay on the quay's names). Measured each frame (a handful of
   * boxes), but the layout below reruns only when a placement flips (`placeKey`).
   */
  const placeKey = (() => {
    const parts: string[] = [];
    const quayBoxes = new Map<string, Box>();
    for (const st of stacks) {
      if (st.roads || st.wharf) continue;
      const below = st.seaward || offTop(rawGeom(st, false).box);
      quayBoxes.set(st.port, rawGeom(st, below).box);
      parts.push(`${st.key}|${below ? 1 : 0}|0`);
    }
    for (const st of stacks) {
      if (!st.roads && !st.wharf) continue;
      const near: Box[] = [];
      for (const s of ships) {
        const c = centreOf(s);
        if (c && Math.abs(c.x - st.x) < 140 * lift && Math.abs(c.y - st.top) < 100 * lift) near.push(spriteBox(c, liftOf(s)));
      }
      // Ports' marks, and their names on their usual side (the names are placed after the tags and
      // step aside for them, but a tag that leaves a name its usual place saves the move).
      for (const port of PORTS) {
        const pt = PORT_POINTS[port.id];
        if (Math.abs(pt.x - st.x) > 200 * lift || Math.abs(pt.y - st.top) > 120 * lift) continue;
        near.push({ x0: pt.x - 7 * lift, y0: pt.y - 12 * lift, x1: pt.x + 7 * lift, y1: pt.y + 4 * lift });
        const lb = labelBox(port.labelSide as 'n' | 's' | 'e' | 'w', port.name.toUpperCase(), lift).box;
        near.push({ x0: pt.x + lb.x0, y0: pt.y + lb.y0, x1: pt.x + lb.x1, y1: pt.y + lb.y1 });
      }
      // The establishments' marks and the wharves' jetties nearby.
      for (const b of estab.boxes) if (Math.abs(b.box.x0 - st.x) < 200 * lift && Math.abs(b.box.y0 - st.top) < 120 * lift) near.push(b.box);
      const quay = quayBoxes.get(st.port);
      const pref = st.seaward;
      let best = { below: pref, dx: 0 };
      let bestScore = Infinity;
      const tries: [boolean, number][] = [[pref, 0], [!pref, 0], [pref, 40], [pref, -40], [!pref, 40], [!pref, -40], [pref, 80], [pref, -80], [!pref, 80], [!pref, -80]];
      for (const [k, [below, dx]] of tries.entries()) {
        const g = shiftTag(rawGeom(st, below), dx * lift);
        let h = offTop(g.box) ? 1e9 : 0;
        if (quay) h += overlap(g.box, quay) * 20;
        for (const n of near) h += overlap(g.box, n) * 6;
        const sc = h + k * 0.5;
        if (sc < bestScore) { bestScore = sc; best = { below, dx }; }
        if (k === 0 && h === 0) break;
      }
      parts.push(`${st.key}|${best.below ? 1 : 0}|${best.dx}`);
    }
    return parts.join(',');
  })();
  /** The placements, parsed once per change of `placeKey`. */
  const places = useMemo(() => {
    const m = new Map<string, { below: boolean; dx: number }>();
    for (const part of placeKey.split(',')) {
      if (!part) continue;
      const [key, below, dx] = part.split('|');
      m.set(key, { below: below === '1', dx: Number(dx) });
    }
    return m;
  }, [placeKey]);
  /** A tag's geometry where this frame puts it. */
  const stackGeom = (st: Stack) => {
    const pl = places.get(st.key);
    return pl ? shiftTag(rawGeom(st, pl.below), pl.dx * lift) : rawGeom(st, st.seaward && !st.roads && !st.wharf);
  };

  /**
   * Names of ships at sea (map/labels.ts `layoutSeaNames`): each placed clear of every sprite and of
   * the names already placed, stepping off with a leader line where it must; three or more ships
   * whose sprites touch share one name with a "+N" chip, like a crowded quay.
   */
  const seaOpen = seaHover ?? seaPinned;
  const seaLayout = useMemo(() => {
    const sea: SeaShip[] = [];
    const sprites: { id: string; box: ReturnType<typeof spriteBox> }[] = [];
    for (const s of ships) {
      const c = centreOf(s);
      if (!c) continue;
      sprites.push({ id: s.id, box: spriteBox(c, liftOf(s)) });
      if (s.location) continue;
      const mine = s.ownerId === viewerId;
      sea.push({
        id: s.id,
        c,
        text: mine ? s.name : nameOf[s.ownerId] ?? '',
        keep: selectedSet.has(s.id),
        mine,
        rival: !mine,
        colour: colourOf[s.ownerId] ?? NO_COLOUR,
      });
    }
    const fixed = [...stacks.map(st => stackGeom(st).box), ...estab.boxes.map(b => b.box)];
    return layoutSeaNames(sea, sprites, fixed, lift, seaOpen, hoveredShip);
  }, [ships, berths, seaFan, quayScales, lift, viewerId, nameOf, colourOf, selectedSet, stacks, places, seaOpen, hoveredShip, estab]);

  /**
   * Where every port's name goes this render, clear of the ships, their names and the quays' names
   * (map/labels.ts), and which ships' own names fade because they lie on a port's name anyway.
   */
  const labels = useMemo(() => {
    const obstacles: ShipObstacle[] = [];
    for (const s of ships) {
      const c = centreOf(s);
      if (!c) continue;
      const keep = selectedSet.has(s.id) || s.id === hoveredShip;
      // In port her name belongs to the quay's tag (below); at sea it is wherever the sea layout put it.
      obstacles.push({ id: s.id, sprite: spriteBox(c, liftOf(s)), name: s.location ? null : seaLayout.names[s.id]?.box ?? null, keep });
    }
    for (const b of seaLayout.boxes) if (b.id.startsWith('sea:')) obstacles.push({ id: b.id, sprite: b.box, name: null, keep: true });
    for (const st of stacks) {
      const g = stackGeom(st);
      obstacles.push({ id: st.roads || st.wharf ? st.key : `berth:${st.port}`, sprite: g.box, name: null, keep: true });
    }
    // Port upgrades: the forts' rows of marks and the wharves' jetties.
    for (const b of estab.boxes) obstacles.push({ id: b.id, sprite: b.box, name: null, keep: true });
    // The obstacles go along too: a name that must slide at the pane's edge re-chooses its side against them.
    const boxes: Box[] = [];
    for (const o of obstacles) {
      boxes.push(o.sprite);
      if (o.name) boxes.push(o.name);
    }
    return { ...layoutLabels(obstacles, lift), boxes };
  }, [ships, berths, seaFan, quayScales, lift, selectedSet, hoveredShip, stacks, places, seaLayout, estab]);

  /** The selected ship is drawn last, so her ring and sails sit over any neighbour's. */
  const drawOrder = useMemo(
    () => [
      ...ships.filter(s => !selectedSet.has(s.id)),
      ...ships.filter(s => selectedSet.has(s.id) && s.id !== selectedShipId),
      ...ships.filter(s => s.id === selectedShipId),
    ],
    [ships, selectedShipId, selectedSet],
  );

  /**
   * Where a captain's money floats from: over their ship in port (else their first ship), lifted
   * clear of the whole berth stack at that quay (every mast, and any name drawn over one), so it
   * never lands on a ship's name. `bottom` is the stack's keel line, for when the top is off-pane.
   */
  const floatAnchor = (captainId: string): { x: number; y: number; bottom: number; key: string } | null => {
    const mine = ships.filter(s => s.ownerId === captainId);
    const ship = mine.find(s => s.location) ?? mine[0];
    if (!ship) return null;
    const own = centreOf(ship);
    if (!own) return null;
    const stack = ship.location ? ships.filter(s => s.location === ship.location && drawnKind(s) === drawnKind(ship)) : [ship];
    let top = own.y - 25 * lift;
    let bottom = own.y + 6 * lift;
    for (const s of stack) {
      const c = centreOf(s);
      if (!c) continue;
      top = Math.min(top, c.y - 25 * lift);
      bottom = Math.max(bottom, c.y + (s.location ? 6 : 20) * lift);
    }
    // Clear of the quay's names too (and its chip), wherever they are drawn this frame.
    const st = ship.location ? stacks.find(k => k.port === ship.location && k.roads === (drawnKind(ship) === 'roads') && Boolean(k.wharf) === (drawnKind(ship) === 'wharf')) : undefined;
    if (st) {
      const g = stackGeom(st);
      if (g.box.y0 < top) top = Math.min(top, g.box.y0);
      if (g.box.y1 > bottom) bottom = Math.max(bottom, g.box.y1);
    }
    return { x: own.x, y: top - 4 * lift, bottom, key: ship.location ?? ship.id };
  };

  /** The legs worth numbering right now: from the selected ship, along the plotted course, and
   * out of the port under the pointer. Every other lane stays a faint line. */
  const activeLegs = useMemo(() => {
    const set = new Set<string>();
    const touching = (port: PortId) => {
      for (const l of LEGS) if (l.a === port || l.b === port) set.add(`${l.a}-${l.b}`);
    };
    const sel = ships.find(s => s.id === selectedShipId);
    if (sel?.location) touching(sel.location);
    else if (sel?.voyage) {
      const a = sel.voyage.legFrom, b = sel.voyage.route[0];
      for (const l of LEGS) if ((l.a === a && l.b === b) || (l.a === b && l.b === a)) set.add(`${l.a}-${l.b}`);
    }
    if (hoveredPort) touching(hoveredPort);
    if (plannedRoute)
      for (let i = 1; i < plannedRoute.length; i++) {
        const a = plannedRoute[i - 1], b = plannedRoute[i];
        for (const l of LEGS) if ((l.a === a && l.b === b) || (l.a === b && l.b === a)) set.add(`${l.a}-${l.b}`);
      }
    return set;
  }, [ships, selectedShipId, hoveredPort, plannedRoute]);

  /**
   * Where each numbered lane's distance goes: at its midpoint, just above the line, unless a port's
   * name (on any side), a port's mark, a ship or a quay's tag is there ("10" under NEW YORK on a
   * phone, "4" under a ship lying at Lisbon); then a little further along either way, above, below
   * or beside the line, whichever is clear first. Chart units, in the leg's own copy.
   */
  const distSpots = useMemo(() => {
    const out = new Map<string, { x: number; y: number }>();
    const k = Math.min(lift, 1.3);
    const gap = 3 * lift;
    const names: Box[] = [];
    for (const port of PORTS) {
      const pt = PORT_POINTS[port.id];
      const lab = labels.ports[port.id];
      // As laid, and on every other side too: a name at the pane's edge or under the chrome is
      // drawn on another side than laid (NEW YORK east of its fort at a phone's left edge), and the
      // lanes are drawn without the pan, so a distance keeps clear of all of them.
      const boxes = [lab?.box, ...(['n', 's', 'e', 'w'] as const).map(sd => labelBox(sd, port.name.toUpperCase(), lift).box)];
      for (const w of [0, -VB_WIDTH, VB_WIDTH]) {
        for (const bx of boxes) if (bx) names.push({ x0: pt.x + w + bx.x0 - gap, y0: pt.y + bx.y0 - gap, x1: pt.x + w + bx.x1 + gap, y1: pt.y + bx.y1 + gap });
        names.push({ x0: pt.x + w - 8 * lift, y0: pt.y - 14 * lift, x1: pt.x + w + 8 * lift, y1: pt.y + 5 * lift });
      }
    }
    // The ships (berthed, in the roads, at their wharves and at sea), the quays' tags, the sea names
    // and the establishments' marks, as the port names' layout saw them: the distances are drawn
    // under the ships, so one laid there (Lisbon's short legs, with a ship lying at Lisbon) was hidden.
    for (const bx of labels.boxes)
      for (const w of [0, -VB_WIDTH, VB_WIDTH]) names.push({ x0: bx.x0 + w - 3 * lift, y0: bx.y0 - 2 * lift, x1: bx.x1 + w + 3 * lift, y1: bx.y1 + 2 * lift });
    for (const leg of drawnLegs) {
      if (!activeLegs.has(leg.key)) continue;
      const half = (String(leg.distance).length * 0.62 * 9 * k) / 2 + 2 * k;
      const h = 9 * k * 0.6 + 2 * k;
      const hitAt = (x: number, y: number) => {
        const b = { x0: x - half, y0: y - h, x1: x + half, y1: y + h };
        let n = 0;
        for (const m of names) n += overlap(b, m);
        return n;
      };
      let best = { x: leg.mid.x, y: leg.mid.y - 6 };
      let bestHit = hitAt(best.x, best.y);
      if (bestHit > 0)
        for (const f of [0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82, 0.5, 0.12, 0.88]) {
          const [la, lb] = leg.key.split('-');
          const at = pointOnLeg(la, lb, f);
          // Above or below the line, or (a lane running north and south past a crowded quay, Lisbon's
          // short legs) beside it, square to its run.
          const side = half + 3 * k;
          const tries: [number, number][] = [[0, -6], [0, 9 * k + 4], [0, -6 - 9 * k - 2], [-at.uy * side, at.ux * side], [at.uy * side, -at.ux * side]];
          for (const [dx, dy] of tries) {
            const hit = hitAt(at.x + dx, at.y + dy);
            if (hit < bestHit) {
              bestHit = hit;
              best = { x: at.x + dx, y: at.y + dy };
            }
          }
        }
      out.set(leg.key, best);
      // Two lanes' numbers never share a place (the short legs out of Lisbon all crowd its waters).
      names.push({ x0: best.x - half - gap, y0: best.y - h - gap, x1: best.x + half + gap, y1: best.y + h + gap });
    }
    return out;
  }, [drawnLegs, activeLegs, labels, lift]);

  /** Quays with ships at them get gulls (a few at most, the home port first). */
  const busyPorts = useMemo(() => {
    const out: PortId[] = [];
    const home = PORTS.find(p => p.home)?.id;
    if (home) out.push(home);
    for (const s of ships) if (s.location && !out.includes(s.location)) out.push(s.location);
    return out.slice(0, 4);
  }, [ships]);

  /**
   * Escorts and privateers: the privateer's reach along her current leg (`raidArc`), from `reach`
   * sail points behind her to as many ahead, clipped to the leg's ends; in chart units, unwrapped
   * from the leg's start, with the copies it needs where it crosses the date line.
   */
  const arc = (() => {
    if (!raidArc || raidArc.reach <= 0) return null;
    const sh = ships.find(x => x.id === raidArc.shipId);
    const v = sh && !sh.location ? sh.voyage : null;
    if (!v || v.legDistance <= 0) return null;
    if (!PORT_POINTS[v.legFrom] || !PORT_POINTS[v.route[0]]) return null;
    // Along the leg's drawn course (map/paths.ts); each end's cross-bar square to the course there.
    const made = 1 - v.legRemaining / v.legDistance;
    const r = raidArc.reach / v.legDistance;
    const t0 = Math.max(0, made - r);
    const t1 = Math.min(1, made + r);
    const pts = legSlice(v.legFrom, v.route[0], t0, t1);
    const ea = pointOnLeg(v.legFrom, v.route[0], t0);
    const eb = pointOnLeg(v.legFrom, v.route[0], t1);
    const ends = [ea, eb].map(e => ({ x: e.x, y: e.y, nx: -e.uy, ny: e.ux }));
    const shifts = [0];
    if (pts.some(p => p.x < 0)) shifts.push(VB_WIDTH);
    if (pts.some(p => p.x > VB_WIDTH)) shifts.push(-VB_WIDTH);
    return { shipId: raidArc.shipId, d: pathD(pts), ends, shifts };
  })();

  /** A fort's kind and the meanings it flies (map/PortFort.tsx). */
  const fortKind = (id: PortId): 'home' | 'contract' | 'plain' =>
    PORT_BY_ID[id]?.home ? 'home' : contractPorts.has(id) ? 'contract' : 'plain';
  const fortFlags = (id: PortId) => ({
    contract: contractPorts.has(id),
    landable: fortInfo.landNow.has(id),
    race: fortInfo.race.has(id),
    errand: fortInfo.errand.has(id),
    agent: fortInfo.agent.has(id),
    struck: fortInfo.struck.has(id),
    target: fortInfo.target === id,
    contested: fortInfo.contested.has(id),
  });

  /** Contested quays: a fort's berth pips (`berthInfo`), or null where the rule is off. */
  const berthPips = (portId: PortId) => {
    const bi = berthInfo?.(portId);
    return bi ? { total: bi.berths, taken: Math.min(bi.berths, bi.berthed) } : null;
  };

  /**
   * The visible stretch of the pane in one world copy's chart units (inside the side insets), and
   * the margin names keep from its edges: port names, sea names and every tag slide inside it.
   */
  /**
   * One small SVG root in an anchored stack (see `anchoredStack`), painted at the anchored view
   * like the anchored layers, with its content in the world copy at `offset`.
   */
  // Called only while rendering the stacks (after `anchoredBox` and `layerTransform` are set below).
  const root = (key: string, offset: number, node: React.ReactNode) => (
    <svg key={key} className="tr-map-root" viewBox={anchoredBox} preserveAspectRatio="xMinYMin meet">
      <g className="tr-map-layer-g" transform={`${layerTransform} translate(${offset} 0)`}>{node}</g>
    </svg>
  );

  /**
   * Whether a chart point (in the world copy at `offset`) lies on the open part of the pane, the
   * side panels excluded, with a margin. Every loop on the chart (flags, bobbing hulls, gulls, sea
   * life, storms) runs only there: each running loop costs every frame some paint, wherever it is,
   * and most of the world's forts are off a phone's pane at any moment. A mark crossing the edge
   * starts or stops its loop; nothing else about it changes.
   */
  const onPane = (x: number, y: number, offset: number) => {
    if (!animate || scale <= 0) return false;
    const m = 48;
    const sx = (view.panX + (x + offset) * view.zoom) * scale;
    const sy = (view.panY + y * view.zoom) * scale;
    return sx > (inset?.left ?? 0) - m && sx < size.w - (inset?.right ?? 0) + m && sy > -m && sy < size.h + m;
  };

  /**
   * One copy of the world's in-map content (the coasts are drawn beneath, for every copy), in four
   * parts, each drawn into its own layer (see the layer notes at the return below):
   *   `base`  the sea's still furniture (lanes, distances, wind, pirate marks);
   *   `life`  its moving furniture (landmarks, sea life, storm cells);
   *   `mid`   the plotted course, the ports' forts and hit targets, gulls and ships;
   *   `top`   every name and tag, pulses and floating money, over the ships.
   */
  const visLeft = (offset: number) => (insetL - view.panX) / view.zoom - offset;
  const visRight = (offset: number) => (vbWidth - insetR - view.panX) / view.zoom - offset;
  const edgePad = 6 / (scale * view.zoom || 1);
  const worldCopy = (offset: number, part: 'base' | 'life' | 'mid' | 'top') => part === 'life' ? (
    // The sea's moving furniture (landmarks, sea life, storm cells), over the still painting, each
    // moving thing in its own small root so its loop repaints only itself.
    <Fragment key={`l${offset}`}>
      {(() => {
        const live = LANDMARK_MOVING.filter(id => onPane(PORT_POINTS[id].x, PORT_POINTS[id].y, offset));
        return (
          <>
            {root(`lm:${offset}`, offset, <Landmarks lift={lift} animate={false} skip={live.join(',')} />)}
            {live.map(id => root(`lm:${id}:${offset}`, offset, <Landmarks lift={lift} animate={animate} ids={id} />))}
          </>
        );
      })()}
      {animate && SEA_LIFE_SPOTS.filter(c => onPane(c.x, c.y, offset)).map(c => root(`life:${c.key}:${offset}`, offset,
        <g className="tr-map-life">
          <SeaLife lift={lift} only={c.key} />
        </g>,
      ))}
      {drawnLegs.map(leg =>
        leg.storm >= 3 && stormSpots.has(leg.key)
          ? leg.shifts.map(shift => {
              // A storm cell drifting along the lane (its course where it sits), with rain and, on
              // the worst water, lightning.
              const at = stormSpots.get(leg.key)!;
              return root(`storm:${leg.key}:${shift}:${offset}`, offset,
                <g transform={shift ? `translate(${shift} 0)` : undefined}>
                  <StormCell
                    x={at.x}
                    y={at.y}
                    ux={at.ux}
                    uy={at.uy}
                    severe={leg.storm >= 4}
                    lift={lift}
                    seed={hashOf(leg.key) % 1000}
                    animate={onPane(at.x + shift, at.y, offset)}
                  />
                </g>,
              );
            })
          : null,
      )}
    </Fragment>
  ) : part === 'base' ? (
    <g key={`u${offset}`} transform={`translate(${offset} 0)`}>
      {drawnLegs.map(leg =>
        // A wrapping leg is drawn from each end, so whichever edge the viewport is looking at has
        // the line running off it.
        leg.shifts.map(shift => (
          <g key={`${leg.key}:${shift}`} transform={shift ? `translate(${shift} 0)` : undefined}>
            {/* Lanes are faint until they matter: brighter, and numbered, only for the legs the
                selected ship can take, the course being plotted and the port under the pointer. */}
            <path
              d={leg.d}
              fill="none"
              stroke={leg.piracy > 0 ? MARK.pirateLane : SEA.foam}
              strokeWidth={(activeLegs.has(leg.key) ? 1.2 : 0.8) * lift}
              strokeDasharray={leg.piracy > 0 ? `${2 * lift} ${4 * lift}` : `${4 * lift} ${6 * lift}`}
              strokeLinecap="round"
              opacity={activeLegs.has(leg.key) ? 0.9 : leg.piracy > 0 ? 0.6 : 0.28}
              data-lane={leg.piracy > 0 ? 'pirate' : 'plain'}
            />
            {activeLegs.has(leg.key) && <text
              data-lane-distance={leg.key}
              x={distSpots.get(leg.key)?.x ?? leg.mid.x}
              y={distSpots.get(leg.key)?.y ?? leg.mid.y - 6}
              fill={SEA.foam}
              fontFamily={FONT.data}
              fontSize={9 * Math.min(lift, 1.3)}
              textAnchor="middle"
              dominantBaseline="middle"
              pointerEvents="none"
              fontWeight={700}
              style={{ fontVariantNumeric: 'tabular-nums' }}
              paintOrder="stroke"
              stroke={MARK.selectEdge}
              strokeWidth={2.6 * Math.min(lift, 1.3)}
              strokeOpacity={0.85}
              strokeLinejoin="round"
            >
              {leg.distance}
            </text>}
            <WindMark leg={leg} lift={lift} active={activeLegs.has(leg.key)} />
            {/* This season's worst weather sits a third of the way along (its cell is in the life
                layer); the worst pirate waters two thirds along, clear of the wind chevron and the
                distance at the midpoint. */}
            {leg.piracy >= 2 && (
              <BlackFlag x={leg.twoThirds.x} y={leg.twoThirds.y} lift={lift} />
            )}
            {leg.piracy > 0 && activeLegs.has(leg.key) && (() => {
              // Crossed swords under the lane's midpoint, one per point of piracy: drawn, not a font glyph.
              const n = Math.min(3, leg.piracy);
              const k = Math.min(lift, 1.3);
              const cx = leg.mid.x;
              const cy = leg.mid.y + 12 * k;
              return (
                <g pointerEvents="none" data-lane-swords={n}>
                  {Array.from({ length: n }, (_, i) => (
                    <g key={i} transform={`translate(${cx + (i - (n - 1) / 2) * 10 * k} ${cy})`}>
                      <Swords size={8 * k} colour={MARK.pirateBone} keyline={MARK.pirate} />
                    </g>
                  ))}
                </g>
              );
            })()}
          </g>
        )),
      )}

    </g>
  ) : part === 'mid' ? (
    <Fragment key={`o${offset}`}>
      {(arc || route) && root(`route:${offset}`, offset, <>
      {arc && (
        // A privateer's reach: the stretch of her leg within `RAID_REACH` sail points either side of
        // her, where she may raise the flag on a laden rival (bible 8.3). Dark under a red face,
        // with a cross-bar at each end; drawn on the lane, under the ships.
        <g pointerEvents="none" data-raid-arc={arc.shipId}>
          {arc.shifts.map(sh => (
            <g key={sh} transform={sh ? `translate(${sh} 0)` : undefined}>
              <path d={arc.d} fill="none" stroke={MARK.selectEdge} strokeWidth={7 * lift} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />
              <path d={arc.d} fill="none" stroke={KIT.loss} strokeWidth={3.2 * lift} strokeLinecap="round" strokeLinejoin="round" />
              {arc.ends.map((e, i) => (
                <g key={i}>
                  <line x1={e.x - e.nx * 6 * lift} y1={e.y - e.ny * 6 * lift} x2={e.x + e.nx * 6 * lift} y2={e.y + e.ny * 6 * lift} stroke={MARK.selectEdge} strokeWidth={3.4 * lift} strokeLinecap="round" />
                  <line x1={e.x - e.nx * 6 * lift} y1={e.y - e.ny * 6 * lift} x2={e.x + e.nx * 6 * lift} y2={e.y + e.ny * 6 * lift} stroke={KIT.loss} strokeWidth={1.6 * lift} strokeLinecap="round" />
                </g>
              ))}
            </g>
          ))}
        </g>
      )}
      {route && (
        <g pointerEvents="none">
          {/* The plotted course: a soft underlay and marching ants along it. */}
          <path d={route.d} stroke={KIT.woodDark} strokeWidth={6 * lift} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={0.35} />
          <path
            d={route.d}
            stroke={KIT.brassBright}
            strokeWidth={2.6 * lift}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={`${9 * lift} ${7 * lift}`}
            className={animate ? 'tr-map-ants tr-map-anim' : undefined}
          />
          {route.flags.slice(1).map((f, i) => { const live = onPane(f.x, f.y, offset); return (
            <g key={`${f.id}:${i}`} transform={`translate(${f.x} ${f.y}) scale(${lift})`}>
              <line x1={3} y1={0} x2={3} y2={-22} stroke={KIT.woodDark} strokeWidth={1.2} />
              <path
                d={FLAG.route}
                fill={f.last ? KIT.seal : KIT.brassBright}
                stroke={KIT.woodDark}
                strokeWidth={0.6}
                className={live ? 'tr-map-fl-route tr-map-anim' : undefined}
              />
              <title>{`${PORT_BY_ID[f.id]?.name ?? f.id}: ${f.run} sail points${turnOf(f.run) ? `, turn ${turnOf(f.run)}` : ''}`}</title>
              {f.run > 0 && (
                <text
                  x={22}
                  y={-17}
                  aria-label={`${f.run} sail points${turnOf(f.run) ? `, reached on turn ${turnOf(f.run)}` : ''}`}
                  fill={INK}
                  fontFamily={FONT.data}
                  fontSize={9}
                  fontWeight={700}
                  paintOrder="stroke"
                  stroke={HALO}
                  strokeWidth={2.6}
                  strokeLinejoin="round"
                  dominantBaseline="middle"
                >
                  {turnOf(f.run) ? `T${turnOf(f.run)}` : f.run}
                </text>
              )}
            </g>
          ); })}
        </g>
      )}
      </>)}

      {(() => {
        // The contract rings of the forts on the pane pulse as one animation (they always pulsed in
        // step), in one small root under the forts; each fort then leaves its own ring out.
        const rings = PORTS.flatMap(port => {
          const p = PORT_POINTS[port.id];
          if (!onPane(p.x, p.y, offset)) return [];
          const k = fortGlowScale(fortKind(port.id), fortFlags(port.id), hoveredPort === port.id || pinnedPort === port.id);
          return k === null ? [] : [{ id: port.id, p, k }];
        });
        return rings.length > 0 && root(`rings:${offset}`, offset,
          <g className="tr-map-pulse tr-map-anim" pointerEvents="none" data-fort-glow="">
            {rings.map(r => (
              <g key={r.id} transform={`translate(${r.p.x} ${r.p.y}) scale(${lift * r.k})`}>
                <FortGlowRing />
              </g>
            ))}
          </g>,
        );
      })()}

      {PORTS.map((port, idx) => {
        const p = PORT_POINTS[port.id];
        const live = onPane(p.x, p.y, offset);
        const jetties = estab.jetties.filter(j => j.port === port.id);
        return root(`fort:${port.id}:${offset}`, offset,
          <g data-port-id={port.id}>
            {/* Port upgrades: each wharf's jetty, from the wall out to where her ship ties up, under
                the fort and the ships: a plank on piles (two tones, so it reads on any water), a
                bollard in its owner's colour at the end. The deck is the light sail token, which holds 3:1 on
                the sea in both modes (rope or wood would not on dark water). */}
            {jetties.map(j => {
              const len = Math.hypot(j.b.x - j.a.x, j.b.y - j.a.y) || 1;
              const piles = Math.max(2, Math.round(len / (6 * lift)));
              return (
                <g key={j.k} pointerEvents="none" data-wharf-jetty={port.id}>
                  <line x1={j.a.x} y1={j.a.y} x2={j.b.x} y2={j.b.y} stroke={LINE.ink} strokeWidth={3.4 * lift} strokeLinecap="round" />
                  <line x1={j.a.x} y1={j.a.y} x2={j.b.x} y2={j.b.y} stroke={KIT.sail} strokeWidth={2.2 * lift} strokeLinecap="round" />
                  {Array.from({ length: piles }, (_, i) => {
                    const t = (i + 0.5) / piles;
                    const x = j.a.x + (j.b.x - j.a.x) * t;
                    const y = j.a.y + (j.b.y - j.a.y) * t;
                    return <line key={i} x1={x} y1={y + 1.1 * lift} x2={x} y2={y + 2.6 * lift} stroke={LINE.ink} strokeWidth={0.8 * lift} strokeLinecap="round" />;
                  })}
                  <circle cx={j.tie.x} cy={j.tie.y} r={1.6 * lift} fill={j.colour} stroke={LINE.ink} strokeWidth={0.6 * lift} />
                </g>
              );
            })}
            {/* pointerEvents="none" is load-bearing: the fort and its contract ring are wider than
                the old mark, so without it a click landing on decoration silently does nothing. */}
            <g transform={`translate(${p.x} ${p.y}) scale(${lift})`} pointerEvents="none">
              <PortFort
                kind={fortKind(port.id)}
                flags={fortFlags(port.id)}
                hovered={hoveredPort === port.id || pinnedPort === port.id}
                animate={live}
                glowApart={live}
                phase={(idx * 0.37) % 1.5}
                berths={berthPips(port.id)}
                estab={estab.marks[port.id]}
                pennant={pennantSide(port.id)}
              />
            </g>
            {/* The click target: invisible and larger than the mark, so a finger can find it. */}
            <circle
              cx={p.x}
              cy={p.y - 3 * lift}
              r={Math.max(10 * lift, 14 / (scale * view.zoom || 1))}
              fill="transparent"
              style={{ cursor: 'pointer' }}
              data-port-hit={port.id}
              onPointerEnter={e => { if (e.pointerType === 'mouse') setHoveredPort(port.id); }}
              onPointerLeave={e => { if (e.pointerType === 'mouse') setHoveredPort(h => (h === port.id ? null : h)); }}
              onClick={e => {
                e.stopPropagation();
                onPortClick(port.id);
              }}
            />
          </g>,
        );
      })}

      {animate && root(`gulls:${offset}`, offset,
        <g className="tr-map-life">
          <Gulls ports={busyPorts.filter(id => onPane(PORT_POINTS[id].x, PORT_POINTS[id].y, offset)).join(',')} lift={lift} />
        </g>,
      )}

      {/* Race ports and Admiralty dispatches are flown by the forts themselves; London keeps its
          chequered finish flag as the one separate mark. */}
      {race && root(`finish:${offset}`, offset, <FinishFlag port={race.finish} lift={lift} />)}

      {drawOrder.map(ship => { const at = centreOf(ship); return root(`ship:${ship.id}:${offset}`, offset,
        <ShipMarker
          ship={ship}
          berth={berths[ship.id]?.index ?? 0}
          wharf={atWharf(ship)}
          drawnAs={ship.location ? berths[ship.id]?.kind : undefined}
          stacked={stackHidden.has(ship.id)}
          fan={ship.location ? undefined : seaFan[ship.id]}
          escorted={escorted?.has(ship.id) ?? false}
          privateer={privateers?.has(ship.id) ?? false}
          crowded={(berths[ship.id]?.count ?? 1) > 1}
          quayScale={ship.location ? quayScales[ship.location] ?? 1 : 1}
          colour={colourOf[ship.ownerId] ?? NO_COLOUR}
          selected={selectedSet.has(ship.id)}
          hovered={ship.id === hoveredShip}
          captainName={nameOf[ship.ownerId] ?? ''}
          isRival={ship.ownerId !== viewerId}
          racing={race?.runners.has(ship.id) ?? false}
          season={season}
          lift={lift}
          animate={animate && !stackHidden.has(ship.id) && (!at || onPane(at.x, at.y, offset))}
          onClick={onShipClick ? shipClick : undefined}
          onShiftClick={onBoxSelect ? shipShiftClick : undefined}
          onHover={setHoveredShip}
          fadeName={labels.fadedShipNames.has(ship.id)}
        />,
      ); })}
    </Fragment>
  ) : (
    <g key={`t${offset}`} transform={`translate(${offset} 0)`}>
      {/* The quays' names (one a quay, with a "+N" chip that opens the rest), over the ships and
          under the port names: a port name wins (bible 4.14 rule 4). */}
      {stacks.map(st => {
        // Kept inside the visible stretch of the pane; not drawn in a copy where its ship is off it.
        const geom = tagInside(stackGeom(st), st.x, visLeft(offset), visRight(offset), edgePad, lift);
        return geom && (
        <BerthTag
          key={st.key}
          port={st.port}
          kind={st.roads ? 'roads' : st.wharf ? 'wharf' : 'quay'}
          geom={geom}
          lift={lift}
          selected={selectedSet}
          fadeName={labels.fadedShipNames.has(st.roads || st.wharf ? st.key : `berth:${st.port}`)}
          onOpen={open => setStackHover(open ? st.key : h => (h === st.key ? null : h))}
          onToggle={() => setStackPinned(v => (v === st.key ? null : st.key))}
          onPick={onShipClick ? tagPick : undefined}
        />
        );
      })}

      {/* Names of ships at sea, over every sprite (a name never sits under another ship), placed
          clear of each other by map/labels.ts `layoutSeaNames`; crowds share one tag. */}
      <g pointerEvents="none" data-sea-names="">
        {ships.map(ship => {
          const n = seaLayout.names[ship.id];
          if (!n || ship.location) return null;
          // Kept inside the visible stretch (flipped or slid); not drawn where she is off it.
          const shown = seaNameInside(n, lift, visLeft(offset), visRight(offset), edgePad);
          if (!shown) return null;
          const mine = ship.ownerId === viewerId;
          return (
            <SeaNameLabel
              key={ship.id}
              name={shown}
              text={mine ? ship.name : nameOf[ship.ownerId] ?? ''}
              rival={!mine}
              colour={colourOf[ship.ownerId] ?? NO_COLOUR}
              selected={selectedSet.has(ship.id)}
              fade={labels.fadedShipNames.has(ship.id)}
              moveKey={anchorOf(ship)}
              lift={lift}
              delayMs={paced(950, pace)}
            />
          );
        })}
      </g>
      {seaLayout.crowds.map(cr => {
        const geom = tagInside(berthTag(cr.x, cr.top, cr.bottom, cr.lines, seaOpen === cr.key, cr.below, lift), cr.x, visLeft(offset), visRight(offset), edgePad, lift);
        return geom && (
        <BerthTag
          key={cr.key}
          port={cr.key}
          kind="sea"
          geom={geom}
          lift={lift}
          selected={selectedSet}
          fadeName={false}
          onOpen={open => setSeaHover(open ? cr.key : h => (h === cr.key ? null : h))}
          onToggle={() => setSeaPinned(v => (v === cr.key ? null : cr.key))}
          onPick={onShipClick}
        />
        );
      })}

      {/* Port names, over the ships so no sprite can hide one, placed clear of them where there is
          room (map/labels.ts), and kept inside the visible stretch of the pane: a name that would
          run off the left or right edge, or under a side panel, slides back in, and a port off
          the visible stretch has no name drawn rather than half of one. */}
      <g pointerEvents="none">
        {PORTS.map(port => {
          const p = PORT_POINTS[port.id];
          const laid = labels.ports[port.id];
          if (!laid) return null;
          const zs = scale * view.zoom || 1;
          /** Where a name on one side ends up: off the top it goes under the port, then it slides inside the pane and clear of the chrome. */
          const fit = (cand: PortLabel): { lab: PortLabel; sx: number } | null => {
            let lab = cand;
            // A name that would sit off the top of the pane, or under the HUD band along the top
            // (`inset.top`, the fleet launcher on a phone), goes under its port instead.
            if (lab.side !== 's' && (view.panY + (p.y + lab.box.y0) * view.zoom) * scale < insetTopPx + 2) {
              lab = { ...lab, side: 's', ...labelBox('s', lab.text, lift, lab.tight) };
            }
            let sx = edgeShift(p.x, lab.box, visLeft(offset), visRight(offset), 6 / zs);
            if (sx === null) return null;
            // The zoom buttons sit over the bottom-right corner: a name level with them slides left
            // of them rather than running underneath (on a phone they are a row along the foot).
            // The compass and cartouche (bottom left) likewise: a name there steps clear to whichever
            // side is nearer, staying inside the pane.
            const ly0 = (view.panY + (p.y + lab.box.y0) * view.zoom) * scale;
            const ly1 = (view.panY + (p.y + lab.box.y1) * view.zoom) * scale;
            const toPx = (x: number) => (view.panX + (x + offset) * view.zoom) * scale;
            for (const r of chromeRects()) {
              if (!(ly1 > r.top && ly0 < r.bottom)) continue;
              const a = toPx(p.x + lab.box.x0 + sx);
              const b = toPx(p.x + lab.box.x1 + sx);
              if (!(b > r.left - 6 && a < r.right + 6)) continue;
              const moveLeft = b - (r.left - 6);
              const moveRight = r.right + 6 - a;
              const paneL = inset?.left ?? 0;
              const canRight = b + moveRight < size.w - (inset?.right ?? 0) - 6;
              const canLeft = a - moveLeft > paneL + 6;
              const px = canLeft && (!canRight || moveLeft <= moveRight) ? -moveLeft : canRight ? moveRight : 0;
              sx += px / zs;
            }
            return { lab, sx };
          };
          let got = fit(laid);
          if (!got) return null;
          /** Another port's name (as laid, either copy over the date line) that a box with the clear gap round it would touch: area, 0 if none. */
          const gap = 4 * lift;
          const nameHit = (c: { lab: PortLabel; sx: number }) => {
            const b = c.lab.box;
            // A full gap above and below, as the layout keeps between names (their drawn halos and
            // ascenders reach past the box).
            const abs = { x0: p.x + b.x0 + c.sx - gap, y0: p.y + b.y0 - gap, x1: p.x + b.x1 + c.sx + gap, y1: p.y + b.y1 + gap };
            let hit = 0;
            for (const o of PORTS) {
              const ob = o.id !== port.id ? labels.ports[o.id] : undefined;
              const op = PORT_POINTS[o.id];
              if (!ob || !op) continue;
              for (const w of [0, -VB_WIDTH, VB_WIDTH]) hit += overlap(abs, { x0: op.x + w + ob.box.x0, y0: op.y + ob.box.y0, x1: op.x + w + ob.box.x1, y1: op.y + ob.box.y1 });
            }
            return hit;
          };
          // A name that has to slide far (under a side panel, past the edge, clear of the zoom
          // buttons) leaves its port and can land on a neighbour's name ("BOMBAY" over "HONG KONG"),
          // and even a short slide can push it onto one (LIVERPOOL into HAMBURG at the pane's edge).
          // Then each other side is tried where it falls, priced by how far it slides and what it
          // would cover: other ports' names most (any touch outweighs a slide), then ships, tags and
          // marks. A short slide that touches nothing still reads as the port's own name and stays.
          if (Math.abs(got.sx) > (got.lab.box.x1 - got.lab.box.x0) * 0.35 || (got.sx !== 0 && nameHit(got) > 0)) {
            const costOf = (c: { lab: PortLabel; sx: number }) => {
              const b = c.lab.box;
              const abs = { x0: p.x + b.x0 + c.sx - gap, y0: p.y + b.y0 - gap / 2, x1: p.x + b.x1 + c.sx + gap, y1: p.y + b.y1 + gap / 2 };
              const names = nameHit(c);
              let hit = names * 4 + (names > 0 ? (b.x1 - b.x0) * (b.y1 - b.y0) * 3 : 0);
              for (const ob of labels.boxes) hit += overlap(abs, ob);
              return Math.abs(c.sx) * (b.y1 - b.y0) + hit;
            };
            let best = costOf(got);
            for (const tight of laid.tight ? [true] : [false, true]) {
              for (const side of ['e', 'w', 's', 'n'] as const) {
                if (side === got.lab.side && !!tight === !!got.lab.tight) continue;
                const c = fit({ side, text: laid.text, ...labelBox(side, laid.text, lift, tight) });
                if (!c) continue;
                // Close tracking only where it saves a touch, never merely a slide.
                const k = costOf(c) + (tight && !laid.tight ? (c.lab.box.x1 - c.lab.box.x0) * (c.lab.box.y1 - c.lab.box.y0) * 0.5 : 0);
                if (k < best - 0.5) {
                  best = k;
                  got = c;
                }
              }
            }
          }
          const { lab, sx } = got;
          const strong = port.home || contractPorts.has(port.id);
          return (
            <text
              key={port.id}
              data-port-label={port.id}
              data-label-side={lab.side}
              data-label-laid={laid.side}
              x={p.x + lab.dx + sx}
              y={p.y + lab.dy}
              fill={INK}
              fontFamily={FONT.body}
              fontSize={10.5 * lift}
              fontWeight={strong ? 700 : 600}
              letterSpacing={lab.tight ? `${LABEL_TRACK_TIGHT}em` : `${LABEL_TRACK}em`}
              data-label-tight={lab.tight ? '' : undefined}
              textAnchor={lab.anchor}
              paintOrder="stroke"
              stroke={HALO}
              strokeWidth={2.8 * lift}
              strokeLinejoin="round"
              textDecoration={fortInfo.target === port.id ? 'underline' : undefined}
            >
              {lab.text}
            </text>
          );
        })}
      </g>

      {pulses.map(pu => {
        // At the ship named (a raid's target), while she is drawn; else at the port.
        const at = pu.shipId ? ships.find(sh => sh.id === pu.shipId) : undefined;
        const sc = at ? centreOf(at) : null;
        const p = sc ? { x: sc.x, y: sc.y - 6 * lift } : PORT_POINTS[pu.portId as PortId];
        if (!p) return null;
        return (
          <g key={pu.nonce} transform={`translate(${p.x} ${p.y - 3 * lift}) scale(${lift})`} data-map-pulse={pu.kind}>
            <Pulse kind={pu.kind} colour={pu.colour} />
          </g>
        );
      })}

      {(() => {
        // Several floats at one quay stack upwards, each a line higher and a beat later.
        const seen: Record<string, number> = {};
        return floats.map(f => {
        const at = floatAnchor(f.captainId);
        if (!at) return null;
        const k = (seen[at.key] = (seen[at.key] ?? -1) + 1);
        const gain = f.amount > 0;
        // Over the stack's masts, unless that is off the top of the pane (the home port sits high
        // on the sheet): then under the keels.
        // The figure rises about 26 units as it fades, so below the keels it starts low enough that
        // its rise ends short of them (and of a name under a ship at sea).
        const above = (view.panY + (at.y - (40 + k * 17) * lift) * view.zoom) * scale > insetTopPx + 4;
        const fy = above ? at.y - k * 17 * lift : at.bottom + (44 + k * 17) * lift;
        return (
          <g key={f.id} transform={`translate(${at.x} ${fy}) scale(${lift})`} pointerEvents="none">
            <g className="tr-map-float tr-map-anim" style={k ? { animationDelay: `${k * 140}ms` } : undefined}>
              <text
                textAnchor="middle"
                fontFamily={FONT.ui}
                fontSize={14}
                fontWeight={700}
                style={{ fontVariantNumeric: 'tabular-nums lining-nums' }}
                fill={gain ? KIT.gain : KIT.loss}
                paintOrder="stroke"
                stroke={HALO}
                strokeWidth={3.6}
                strokeLinejoin="round"
                data-map-float={gain ? 'gain' : 'loss'}
              >
                {(gain ? '+' : '\u2212') + money(Math.abs(f.amount))}
              </text>
            </g>
          </g>
        );
        });
      })()}
    </g>
  );

  /** Pane furniture names must keep clear of: the zoom buttons, and the compass rose with the cartouche. */
  const chromeRects = () => {
    const out = [zoomRect()];
    if (scale > 0) {
      const phone = size.w < 640;
      const roseD = phone ? 36 : 48;
      const left = (inset?.left ?? 0) + 10;
      const bottom = size.h - (inset?.bottom ?? 0) - 12;
      const withCartouche = size.w - (inset?.left ?? 0) - (inset?.right ?? 0) > 620;
      out.push({ left, right: left + 16 + roseD + (withCartouche ? 14 + 236 : 4), top: bottom - 20 - roseD - 18, bottom });
    }
    return out;
  };

  /** The zoom buttons' box in pane pixels (a column of three, or a row on a narrow screen). */
  const zoomRect = () => {
    const row = typeof window !== 'undefined' && window.innerWidth <= 720;
    const w = row ? 44 * 3 + 12 : 44;
    const h = row ? 44 : 44 * 3 + 12;
    const right = size.w - 10 - (inset?.right ?? 0);
    const bottom = size.h - 10 - (inset?.bottom ?? 0);
    return { left: right - w, right, top: bottom - h, bottom };
  };

  /** The world copy (offset in chart units) in which a point sits nearest the middle of the pane. */
  const nearestCopy = (x: number): number => {
    const mid = (insetL + vbWidth - insetR) / 2;
    let best = 0;
    let bestD = Infinity;
    for (const o of copies) {
      const d = Math.abs(view.panX + (x + o) * view.zoom - mid);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  };

  /** A point given keyboard focus off the visible stretch of the pane is brought into the open. */
  const reveal = (x: number, y: number) =>
    setView(prev => {
      const mid = (insetL + vbWidth - insetR) / 2;
      let sx = prev.panX + x * prev.zoom;
      const span = VB_WIDTH * prev.zoom;
      while (sx - mid > span / 2) sx -= span;
      while (mid - sx > span / 2) sx += span;
      const sy = prev.panY + y * prev.zoom;
      const margin = 40 / (scale || 1);
      if (sx > insetL + margin && sx < vbWidth - insetR - margin && sy > insetT + margin && sy < VB_HEIGHT - insetB - margin) return prev;
      return centreOn(x, y, prev.zoom);
    });

  /**
   * The keyboard's way onto the chart: one focusable target per port and per ship, in the copy of
   * the world nearest the middle, ordered left to right as the eye reads the pane. They take no
   * pointer (the drawn marks keep the mouse); focus shows the same card hover does, Enter or Space
   * does what a click does, and arrow keys still pan, since they bubble to the chart.
   */
  const focusLayer = (() => {
    if (scale <= 0) return null;
    const zs = scale * view.zoom || 1;
    const items: { key: string; x: number; y: number; r: number; label: string; act: () => void; enter: () => void }[] = [];
    for (const port of PORTS) {
      const p = PORT_POINTS[port.id];
      const o = nearestCopy(p.x);
      const contract = contractPorts.has(port.id);
      items.push({
        key: `port:${port.id}`,
        x: p.x + o,
        y: p.y - 3 * lift,
        r: Math.max(10 * lift, 14 / zs),
        label: `${port.name}${port.home ? ', home port' : ''}${contract ? ', on a commission' : ''}${
          fortInfo.landNow.has(port.id) ? ', your ship can land a commission here' : ''
        }${fortInfo.race.has(port.id) ? ', a tea race port' : ''}${fortInfo.struck.has(port.id) ? ', shut by a strike' : ''}${
          fortInfo.errand.has(port.id) ? ', your dispatches are for here' : ''
        }${fortInfo.agent.has(port.id) ? ', your agent is here' : ''}${fortInfo.contested.has(port.id) ? ', ships are bidding for its berths' : ''}. Press Enter to plot a course here.`,
        act: () => onPortClick(port.id),
        enter: () => { setHoveredPort(port.id); reveal(p.x, p.y); },
      });
    }
    for (const ship of ships) {
      const c = centreOf(ship);
      if (!c) continue;
      const o = nearestCopy(c.x);
      const mine = ship.ownerId === viewerId;
      const captain = captains.find(k => k.id === ship.ownerId);
      items.push({
        key: `ship:${ship.id}`,
        x: c.x + o,
        y: c.y - 8 * lift,
        r: 14 * lift,
        label: mine
          ? `${ship.name}, your ${classWord(ship)}, ${ship.hold.length} of ${slotsOf(ship.shipClass)} slots full. Press Enter to select her.`
          : intelSummary(ship, captain, contracts),
        act: () => onShipClick?.(ship.id),
        enter: () => { setHoveredShip(ship.id); reveal(c.x, c.y); },
      });
    }
    items.sort((a, b) => a.x - b.x || a.y - b.y);
    return (
      <g data-map-focus-layer="">
        {items.map(it => {
          const kind = it.key.slice(0, 4);
          const id = it.key.slice(5);
          return (
            <g key={it.key}>
              {focusKey === it.key && (
                <g pointerEvents="none" data-focus-ring="">
                  <circle cx={it.x} cy={it.y} r={it.r + 3 * lift} fill="none" stroke={MARK.selectEdge} strokeWidth={4 * lift} opacity={0.85} />
                  <circle cx={it.x} cy={it.y} r={it.r + 3 * lift} fill="none" stroke={KIT.select} strokeWidth={2.2 * lift} />
                </g>
              )}
              <circle
                className="tr-map-focus"
                cx={it.x}
                cy={it.y}
                r={it.r}
                fill="transparent"
                pointerEvents="none"
                tabIndex={0}
                role="button"
                aria-label={it.label}
                aria-describedby={kind === 'port' && focusKey === it.key ? 'tr-map-port-card' : undefined}
                {...(kind === 'port' ? { 'data-port-focus': id } : { 'data-ship-focus': id })}
                onFocus={() => { setFocusKey(it.key); it.enter(); }}
                onBlur={() => {
                  setFocusKey(k => (k === it.key ? null : k));
                  if (kind === 'port') setHoveredPort(h => (h === id ? null : h));
                  else setHoveredShip(h => (h === id ? null : h));
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    e.stopPropagation();
                    it.act();
                  }
                }}
              />
            </g>
          );
        })}
      </g>
    );
  })();

  /** Rival intel: the card over a rival's ship under the pointer or holding focus, in pane pixels. */
  const intel = (() => {
    const shown = hoveredShip ?? pinnedShip;
    if (!shown || scale <= 0 || dragging) return null;
    const ship = ships.find(s => s.id === shown);
    if (!ship || ship.ownerId === viewerId) return null;
    const c = centreOf(ship);
    if (!c) return null;
    const o = nearestCopy(c.x);
    return { ship, x: (view.panX + (c.x + o) * view.zoom) * scale, y: (view.panY + (c.y - 10 * lift) * view.zoom) * scale };
  })();

  /** The hover card's place in pane pixels: the copy of the port nearest the middle of the pane. */
  const shownPort = hoveredPort ?? pinnedPort;
  const tip = (() => {
    if (!shownPort || scale <= 0 || dragging) return null;
    const p = PORT_POINTS[shownPort];
    if (!p) return null;
    const mid = vbWidth / 2;
    let sx = view.panX + p.x * view.zoom;
    const span = VB_WIDTH * view.zoom;
    while (sx - mid > span / 2) sx -= span;
    while (mid - sx > span / 2) sx += span;
    return { x: sx * scale, y: (view.panY + p.y * view.zoom) * scale };
  })();

  /**
   * The chart is drawn as a stack of separate SVG layers, each its own composited layer
   * (`will-change: transform`, `contain: strict`), so a loop running in one never repaints another.
   * Measured on a phone-sized pane at 4x CPU slowdown, any animation inside the old single SVG
   * (a gull, a bobbing hull, the marching ants) repainted the whole chart, coasts and all, every
   * frame: 50 to 117ms a frame at rest. Bottom to top:
   *
   *   base   sea bands, land, coasts, graticule, lanes, distances, wind and pirate marks (still)
   *   life   landmarks, whales and dolphins, storm cells (loops)
   *   mid    the plotted course, forts and their hit targets, gulls, ships (loops)
   *   top    names, tags, pulses, floats, the keyboard's focus layer, compass and cartouche
   *
   * The first three are anchored: painted at `anchorRef`'s view onto a sheet larger than the pane by
   * a margin on every side, and moved by a CSS transform as the chart pans, so a pan only slides
   * bitmaps the compositor already holds. They repaint when the zoom or the pane changes, when the
   * pan has carried the sheet most of a margin, or when their own content changes. Nothing in them
   * depends on the pan. The top layer's names are kept inside the visible stretch of the pane, so
   * it follows the view directly, as the single SVG did. Hit targets ride the transforms (pointer
   * hit-testing follows CSS transforms), and every layer but the bottom passes the pointer through
   * where it draws nothing.
   */
  const marginX = Math.round(Math.max(160, size.w * 0.5));
  const marginY = Math.round(Math.max(80, size.h * 0.3));
  const worldSpan = VB_WIDTH * view.zoom;
  /** A pan difference reduced to the nearest copy of the world (the content repeats every world). */
  const nearestDelta = (d: number) => {
    let r = d % worldSpan;
    if (r > worldSpan / 2) r -= worldSpan;
    if (r < -worldSpan / 2) r += worldSpan;
    return r;
  };
  let anchor = anchorRef.current;
  if (
    scale > 0 &&
    (!anchor ||
      anchor.zoom !== view.zoom ||
      anchor.w !== size.w ||
      anchor.h !== size.h ||
      Math.abs(nearestDelta(view.panX - anchor.panX)) * scale > marginX * 0.75 ||
      Math.abs(view.panY - anchor.panY) * scale > marginY * 0.75)
  ) {
    // Any anchor whose sheet covers the pane is a correct one, so this is safe to settle in render.
    anchor = anchorRef.current = { zoom: view.zoom, panX: view.panX, panY: view.panY, w: size.w, h: size.h };
  }
  const shiftX = anchor ? nearestDelta(view.panX - anchor.panX) * scale : 0;
  const shiftY = anchor ? (view.panY - anchor.panY) * scale : 0;
  /** The world copies the anchored sheet covers (its margins included). */
  const anchoredCopies = (() => {
    if (!anchor || scale <= 0) return copies;
    const start = (-marginX / scale - anchor.panX) / anchor.zoom;
    const end = start + (size.w + 2 * marginX) / scale / anchor.zoom;
    const out: number[] = [];
    for (let k = Math.floor(start / VB_WIDTH); k <= Math.floor(end / VB_WIDTH); k++) out.push(k * VB_WIDTH);
    return out;
  })();
  const anchoredKey = anchoredCopies.join(',');
  const layerTransform = anchor ? `translate(${anchor.panX} ${anchor.panY}) scale(${anchor.zoom})` : '';
  const anchoredBox = viewBoxOf(scale, size.w, size.h, marginX, marginY);
  const sheetStyle: React.CSSProperties = {
    left: -marginX,
    top: -marginY,
    width: size.w + 2 * marginX,
    height: size.h + 2 * marginY,
    transform: `translate3d(${shiftX.toFixed(2)}px, ${shiftY.toFixed(2)}px, 0)`,
  };
  const anchoredSvg = (name: string, children: React.ReactNode, extra?: React.SVGProps<SVGSVGElement>) =>
    anchor && scale > 0 ? (
      <svg className="tr-map-layer" data-map-layer={name} viewBox={anchoredBox} preserveAspectRatio="xMinYMin meet" style={sheetStyle} {...extra}>
        <g className="tr-map-layer-g" transform={layerTransform}>{children}</g>
      </svg>
    ) : null;
  /**
   * An anchored layer of many small SVG roots (made by `root`), one per moving thing and one per
   * port, ship or crowd of still marks: the browser caches painting per root, so a fluttering flag
   * re-records its own fort and nothing else, where inside one SVG it re-recorded every mark in it.
   */
  const anchoredStack = (name: string, children: React.ReactNode) =>
    anchor && scale > 0 ? (
      <div className="tr-map-layer" data-map-layer={name} style={sheetStyle}>
        {children}
      </div>
    ) : null;

  return (
    <div
      ref={wrapRef}
      className="tr-chart"
      tabIndex={0}
      role="region"
      aria-label="World chart. With the chart focused, arrow keys or W A S D pan, plus and minus zoom, 0 fits, and Enter steps onto the ports; then Tab moves between ports and ships and Enter chooses."
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: `radial-gradient(ellipse 80% 70% at 50% 45%, ${SEA.mid}, ${SEA.deep})`,
        touchAction: 'none',
        cursor: dragging ? 'grabbing' : 'grab',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onClickCapture={e => {
        if (travelled.current > DRAG_THRESHOLD || swallowClick.current) {
          e.stopPropagation();
          swallowClick.current = false;
        }
      }}
    >
      <MapStyles />
      <WaveLayer panX={view.panX} panY={view.panY} zoom={view.zoom} scale={scale} />
      {/* Shared paint servers and shapes for every layer below (url(#…) resolves across the page). */}
      <svg className="tr-map-defs" width={0} height={0} aria-hidden="true" focusable="false">
        <defs>
          <LandDefs />
          <WeatherDefs />
          {/* The pale ground behind each landmark in dark mode (map/Landmarks.tsx). */}
          <radialGradient id="tr-lm-glow">
            <stop offset="0" stopColor="var(--tr-sail, #fbf4e2)" stopOpacity={0.34} />
            <stop offset="1" stopColor="var(--tr-sail, #fbf4e2)" stopOpacity={0} />
          </radialGradient>
          <radialGradient id="tr-ship-shadow">
            <stop offset="0" stopColor="var(--tr-wood-edge, #3a2210)" stopOpacity={0.45} />
            <stop offset="0.6" stopColor="var(--tr-wood-edge, #3a2210)" stopOpacity={0.22} />
            <stop offset="1" stopColor="var(--tr-wood-edge, #3a2210)" stopOpacity={0} />
          </radialGradient>
          <radialGradient id="tr-trail">
            <stop offset="0" stopColor="var(--tr-sea-foam, #eef8f1)" stopOpacity={0.9} />
            <stop offset="1" stopColor="var(--tr-sea-foam, #eef8f1)" stopOpacity={0} />
          </radialGradient>
        </defs>
      </svg>
      {anchoredSvg(
        'base',
        <>
          <SeaBands offsets={anchoredKey} under={baked?.under ?? null} />
          <Land offsets={anchoredKey} relief={baked?.relief ?? null} />
          {anchoredCopies.map(o => worldCopy(o, 'base'))}
        </>,
        // The bottom layer alone takes the pointer on open water, as the single SVG did (a drag pans).
        { 'aria-hidden': true, className: 'tr-map-layer tr-map-layer-base' },
      )}
      {anchoredStack('life', anchoredCopies.map(o => worldCopy(o, 'life')))}
      {anchoredStack('mid', anchoredCopies.map(o => worldCopy(o, 'mid')))}
      <svg
        ref={svgRef}
        className="tr-map-layer tr-map-layer-top"
        data-map-layer="top"
        viewBox={`0 0 ${vbWidth.toFixed(2)} ${VB_HEIGHT}`}
        preserveAspectRatio="xMinYMin meet"
        role="group"
        aria-label="World chart of trading ports and sea routes"
      >

        <g className="tr-map-layer-g" transform={`translate(${view.panX} ${view.panY}) scale(${view.zoom})`}>
          {copies.map(o => worldCopy(o, 'top'))}
          {focusLayer}
        </g>

        {/* Fixed to the pane, not the world: a compass rose and the chart's cartouche, kept clear
            of the panels and of the controls along the bottom edge. */}
        {scale > 0 && (() => {
          // Both are designed in screen pixels (k converts), so the cartouche's words never shrink
          // below reading size on a small pane: the rose is 48px across on a desk, 36 on a phone.
          const k = 1 / scale;
          const phone = size.w < 640;
          const roseD = phone ? 36 : 48;
          const cx = insetL + (16 + roseD / 2) * k;
          const cy = VB_HEIGHT - insetB - (20 + roseD / 2) * k;
          return (
            <>
              <CompassRose x={cx} y={cy} k={(roseD / 72) * k} />
              {/* Bottom left beside the rose: at the top it sat over the home waters, where the fleets start. */}
              {size.w - (inset?.left ?? 0) - (inset?.right ?? 0) > 620 && <Cartouche x={cx + (roseD / 2 + 14) * k} y={cy} k={k} />}
            </>
          );
        })()}
      </svg>

      {/* Over the chart, under the panels: cloud shadows drifting a little slower than the pan,
          and the sheet's paper grain. Neither takes a pointer. */}
      <CloudLayer panPx={view.panX * scale} width={size.w} />
      <Vignette />
      <Grain url={baked?.grain ?? null} dark={typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'} />

      {tip && shownPort && (
        <PortTooltip
          id="tr-map-port-card"
          portId={shownPort}
          struck={fortInfo.struck.has(shownPort)}
          agent={fortInfo.agent.has(shownPort)}
          errand={fortInfo.errand.has(shownPort)}
          race={fortInfo.race.has(shownPort)}
          contested={fortInfo.contested.has(shownPort)}
          berthCount={berthInfo?.(shownPort) ?? null}
          establishments={establishments?.[shownPort]}
          wharfShips={wharfShips}
          interactive={!hoveredPort && pinnedPort === shownPort}
          x={tip.x}
          y={tip.y}
          minX={inset?.left ?? 0}
          maxX={size.w - (inset?.right ?? 0)}
          paneH={size.h - (inset?.bottom ?? 0)}
          minY={insetTopPx + 8}
          contracts={contracts}
          ships={ships}
          captains={captains}
          season={season}
          showPiracy={showPiracy}
        />
      )}

      {intel && !tip && (
        <ShipIntel
          ship={intel.ship}
          captain={captains.find(c => c.id === intel.ship.ownerId)}
          contracts={contracts}
          x={intel.x}
          y={intel.y}
          minX={inset?.left ?? 0}
          maxX={size.w - (inset?.right ?? 0)}
          paneH={size.h - (inset?.bottom ?? 0)}
          minY={insetTopPx + 8}
        />
      )}

      {/* The box selection's marquee (Shift and drag, or hold and drag on touch). */}
      <div ref={marqueeRef} className="tr-map-marquee" aria-hidden="true" data-map-marquee="" />

      <div className="tr-zoom" style={{ ...zoomControls, right: 10 + (inset?.right ?? 0), bottom: 10 + (inset?.bottom ?? 0) }}>
        <button type="button" className="tr-map-zoom-btn" onClick={() => zoomBy(1.4)} aria-label="Zoom in (+)" title="Zoom in (+)" disabled={view.zoom >= ZOOM_MAX - 1e-6}>
          <ZoomGlyph kind="in" />
        </button>
        <button type="button" className="tr-map-zoom-btn" onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out (-)" title="Zoom out (-)" disabled={view.zoom <= ZOOM_MIN + 1e-6}>
          <ZoomGlyph kind="out" />
        </button>
        <button type="button" className="tr-map-zoom-btn tr-map-zoom-btn--small" onClick={fit} aria-label="Fit the whole chart (0)" title="Fit the whole chart (0)">
          <ZoomGlyph kind="fit" />
        </button>
      </div>
    </div>
  );
}

/** The viewBox of an anchored sheet: the pane in chart units, grown by the margins on every side. */
function viewBoxOf(scale: number, w: number, h: number, mx: number, my: number): string {
  return `${(-mx / scale).toFixed(3)} ${(-my / scale).toFixed(3)} ${((w + 2 * mx) / scale).toFixed(3)} ${((h + 2 * my) / scale).toFixed(3)}`;
}

/** Her class as a word in a sentence: "clipper", "barque", "Indiaman". */
function classWord(ship: Ship): string {
  const n = SHIP_CLASSES[ship.shipClass ?? DEFAULT_SHIP_CLASS]?.name ?? 'ship';
  return n === 'Indiaman' ? n : n.toLowerCase();
}

/**
 * The wind mark on a leg: a chevron pointing the way the wind is fair, sized by how hard it blows.
 * A leg with no fair direction gets a small open circle instead — calm is information too. Both are
 * two-tone (a dark keyline under a light face) so they read on light shallows and the night sea,
 * and quieter on lanes not in play.
 */
function WindMark({
  leg,
  lift = 1,
  active = false,
}: {
  lift?: number;
  active?: boolean;
  leg: {
    /** The lane's middle and its course there (a unit vector from the leg's first port onwards). */
    mid: { x: number; y: number; ux: number; uy: number };
    fairWay: 'forward' | 'back' | null; strength: number; windLabel: string; becalmed: boolean;
  };
}) {
  const mx = leg.mid.x;
  const my = leg.mid.y;
  const k = Math.min(lift, 1.6);
  const opacity = active ? 0.95 : 0.6;

  if (!leg.fairWay) {
    if (!leg.becalmed) return null;
    return (
      <g pointerEvents="none" opacity={opacity} data-wind="calm">
        <circle cx={mx} cy={my} r={2.6 * k} fill="none" stroke={MARK.selectEdge} strokeWidth={2.4} opacity={0.75} />
        <circle cx={mx} cy={my} r={2.6 * k} fill="none" stroke={MARK.calm} strokeWidth={1.2} />
        <title>{leg.windLabel}</title>
      </g>
    );
  }

  const sign = leg.fairWay === 'forward' ? 1 : -1;
  const angle = (Math.atan2(leg.mid.uy * sign, leg.mid.ux * sign) * 180) / Math.PI;
  const size = (3 + leg.strength * 0.9) * k;
  const d = `M${-size} ${-size * 0.72} L${size} 0 L${-size} ${size * 0.72}`;

  return (
    <g transform={`translate(${mx} ${my}) rotate(${angle})`} pointerEvents="none" opacity={opacity} data-wind="fair">
      <path d={d} fill="none" stroke={MARK.selectEdge} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" opacity={0.8} />
      <path d={d} fill="none" stroke={MARK.wind} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" />
      <title>{leg.windLabel}</title>
    </g>
  );
}

/**
 * A clipper on the chart.
 *
 * Deliberately chunky and filled in her captain's colour, with a wake showing where she is bound.
 * The earlier marker was a thin outline at the same size for everyone, which made it genuinely hard
 * to tell what a rival was up to — and in a game where the whole board is public information, not
 * being able to see the race is just friction.
 */
/** Memoised (see map/memoEq.ts): a pan frame re-renders the chart, not every ship. */
const ShipMarker = memo(function ShipMarker({
  ship,
  colour,
  selected,
  captainName,
  isRival,
  racing,
  season,
  lift = 1,
  hovered = false,
  animate = true,
  onClick,
  onShiftClick,
  onHover,
  berth = 0,
  fan,
  escorted = false,
  privateer = false,
  crowded = false,
  fadeName = false,
  wharf = false,
  quayScale: crowdScale = 1,
  drawnAs,
  stacked = false,
}: {
  ship: Ship;
  /**
   * In port: where she is drawn when that is not her own kind of place (map/labels.ts `quayStacks`:
   * a ship in a stack lies at its place, which may be a berth, the roads or a wharf).
   */
  drawnAs?: 'berth' | 'roads' | 'wharf';
  /** In a stack and not the hull it shows: drawn hidden at its place (named in its tag's list). */
  stacked?: boolean;
  /** In port: her port's crowd scale (map/labels.ts `quayScale`), 1 unless the bay is too narrow for its ships. */
  quayScale?: number;
  /** Port upgrades: she lies at her captain's own wharf (`berth` is then the wharf's place): tied at its jetty. */
  wharf?: boolean;
  /** Escorts and privateers (bible 8.3): an escort sloop sails in company, astern of her. */
  escorted?: boolean;
  /** She carries her owner's letter of marque: a black swallow-tail in her captain's colour flies over her. */
  privateer?: boolean;
  /** At sea: her sideways fan off a neighbour at almost the same spot (display only, chart units). */
  fan?: { x: number; y: number };
  /** A Shift-click on her (box selection's add-one), when the chart offers it. */
  onShiftClick?: (shipId: string) => void;
  /** Her name lies on a port's name: draw it faint so the port reads. */
  fadeName?: boolean;
  /** Her place among the ships at the same quay (0 nearest), and whether she has neighbours. */
  berth?: number;
  crowded?: boolean;
  colour: string;
  selected: boolean;
  hovered?: boolean;
  animate?: boolean;
  onClick?: (shipId: string) => void;
  onHover?: (shipId: string | null) => void;
  captainName: string;
  isRival: boolean;
  racing: boolean;
  season: Season | null;
  /** Enlargement so she stays visible when the chart is drawn small (see MIN_LABEL_PX). */
  lift?: number;
}) {
  // Positioned at her true place, so a move glides but a zoom (which changes `lift`) does not.
  const pos = shipPosition(ship);
  const pace = usePace();
  // Where she was drawn last time, the start of her next passage. With Motion off she jumps
  // straight to her new place (no glide), exactly as under prefers-reduced-motion.
  const last = useRef<{ x: number; y: number } | null>(null);

  // Sailing: when her position changes she follows the route port by port from where she was last
  // drawn, rather than cutting straight across land to the new spot. Display only — the reducer
  // has already moved her; this is the chart catching up.
  const prevShip = useRef<Ship | null>(null);
  const sailSeq = useRef(0);
  // `baseMs` is the full-pace duration; the shared tween paces it.
  const [sail, setSail] = useState<{ id: number; pts: Pt[]; stops: number[]; baseMs: number } | null>(null);
  useLayoutEffect(() => {
    const before = prevShip.current;
    prevShip.current = ship;
    if (!before || !pos || pace === 'off' || anchorOf(before) === anchorOf(ship)) return;
    const from = last.current ?? shipPosition(before);
    if (!from) return;
    const via = waypointsBetween(before, ship, season);
    if (via === null && Math.abs(pos.x - from.x) >= VB_WIDTH / 3) {
      setSail(null);
      return;
    }
    // Along each leg's drawn course (map/paths.ts), port by port; straight when the ports between
    // cannot be told.
    const { pts, stops } = passageCourse(before, ship, via, from, pos);
    const length = pathLength(pts);
    if (length < 0.5) return;
    // Long enough to read as a passage, short enough never to hold the eye.
    const baseMs = Math.min(950, Math.max(380, 260 + length * 1.2));
    if (paced(baseMs, pace) <= 0) return;
    setSail({ id: ++sailSeq.current, pts, stops, baseMs });
    // `pos` is derived from `ship`; watching the anchor is watching her position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorOf(ship)]);
  // The shared tween is key-aware: the very render that starts a passage already reads t = 0, so
  // she is never drawn one frame at the destination first.
  const { t, playing: underWay, skip } = useTween(sail ? sail.id : null, sail ? sail.baseMs : 0);
  useSkipOnInput(underWay, skip);
  const eased = easeInOut(t);
  const at = underWay && sail ? pointAlong(sail.pts, eased, sail.stops) : null;
  // The hop: she lifts a little off the water over each stretch between ports and settles at the
  // next, like a counter moved across a board. Her shadow stays on the water.
  const hop = at ? Math.min(5, (at.segLen * 0.04) / Math.max(lift, 0.01)) * Math.sin(Math.PI * at.segT) : 0;
  // A soft trail fading behind her, sampled back along the same eased course.
  const trail =
    at && sail
      ? Array.from({ length: 18 }, (_, i) => (eased - i * 0.028 > 0 ? pointAlong(sail.pts, Math.max(0, eased - i * 0.028)) : null)).filter(
          (p): p is NonNullable<typeof p> => p !== null,
        )
      : [];
  // A splash when a passage ends at a quay (keyed by the passage, so it plays once).
  const splashKey = !underWay && sail && ship.location && animate ? sail.id : null;

  useEffect(() => {
    if (at) last.current = { x: at.x, y: at.y };
    else if (pos) last.current = { x: pos.x, y: pos.y };
  });
  if (!pos) return null;
  const { x, y, heading, wake } = at ? { ...pos, x: at.x, y: at.y, heading: at.heading, wake: null } : pos;

  const dest = destinationOf(ship);
  const moving = underWay || ship.voyage != null;
  // Side-on sprite: she faces east or west by her heading (90 is due east); in port, east.
  const facing: 'e' | 'w' = Math.sin((heading * Math.PI) / 180) < -0.05 ? 'w' : 'e';
  const phase = (hashOf(ship.id) % 1000) / 1000 * 3.4;
  const clickable = Boolean(onClick);
  // In port she is nudged further off the quay as the port's mark grows with `lift`, and fanned
  // out along it by her berth.
  // In the roads (contested quays) she lies at anchor off the port instead: sails furled, no bob.
  const roads = Boolean(ship.location && (drawnAs ? drawnAs === 'roads' : ship.roads));
  // `pos` is her place at lift 1; the anchorage at this lift and berth is reached by the translate.
  // At her own wharf (port upgrades) she lies tied at its jetty beside the fort, sails furled too.
  const tied = !roads && (drawnAs ? drawnAs === 'wharf' : wharf) && Boolean(ship.location);
  const anchorAt = roads && ship.location && pos ? roadsSpot(ship.location, berth, lift) : tied && ship.location && pos ? wharfSpot(ship.location, berth, lift) : null;
  // At sea she may be fanned off a neighbour lying at almost the same spot (`fan`, display only).
  const fx = !ship.location && fan ? fan.x : 0;
  const fy = !ship.location && fan ? fan.y : 0;
  // At the quay she lies at her berth on the port's seaward side (map/labels.ts `berthSpot`).
  const quayAt = !anchorAt && ship.location && pos ? berthSpot(ship.location, berth, lift) : null;
  const at0 = anchorAt ?? quayAt;
  const bx = at0 && pos ? at0.x - pos.x : fx;
  const by = at0 && pos ? at0.y - pos.y : fy;
  // A crowded port draws her a little smaller (about her own waterline, so her place is unchanged).
  const size = ship.location ? lift * crowdScale : lift;
  const berthTransform = bx || by || size !== 1 ? `translate(${bx} ${by}) scale(${size})` : undefined;
  // Her name is drawn outside her: at sea by the sea-name layer (SeaNameLabel, over every sprite,
  // placed clear of her neighbours), in port by the quay's tag (BerthTag).
  void crowded;
  void fadeName;

  return (
    <g pointerEvents="none" data-ship-id={ship.id} data-stacked={stacked ? '' : undefined} visibility={stacked ? 'hidden' : undefined}>
      {/* Where she has come from on this leg, so a rival's direction is readable at a glance. */}
      {wake && wake.length > 1 && (
        <path
          d={pathD([...wake.slice(0, -1), { x: x + fx, y: y + fy }])}
          fill="none"
          stroke={colour}
          strokeWidth={(selected ? 2 : 1.3) * lift}
          strokeDasharray={`${3 * lift} ${4 * lift}`}
          strokeLinecap="round"
          opacity={0.5}
        />
      )}
      {/* The passage trail: a darker wake under a foam line, so it reads on light and dark water. */}
      {trail.length > 1 &&
        trail.slice(1).map((p, i) => (
          <line
            key={`u${i}`}
            x1={trail[i].x}
            y1={trail[i].y}
            x2={p.x}
            y2={p.y}
            stroke={SEA.deep}
            strokeWidth={(5.6 - i * 0.26) * lift}
            strokeLinecap="round"
            opacity={0.32 * (1 - i / trail.length)}
          />
        ))}
      {trail.length > 1 &&
        trail.slice(1).map((p, i) => (
          <line
            key={i}
            x1={trail[i].x}
            y1={trail[i].y}
            x2={p.x}
            y2={p.y}
            stroke={SEA.foam}
            strokeWidth={(3.8 - i * 0.19) * lift}
            strokeLinecap="round"
            opacity={0.95 * (1 - i / trail.length)}
          />
        ))}
      <g style={{ transform: `translate(${x}px, ${y}px)` }}>
      {/* Enlarged about her own centre; a ship in port is also nudged further off the quay, since
          the port's mark has grown with her. */}
      <g transform={berthTransform}>
        <ShipSprite
          colour={colour}
          facing={facing}
          selected={selected}
          hovered={hovered}
          moving={moving}
          cargo={ship.hold.map(lot => lot.good)}
          racing={racing}
          damaged={Boolean(ship.damaged)}
          animate={animate && !roads && !tied}
          phase={phase}
          hop={hop}
          furled={roads || tied}
          shipClass={ship.shipClass}
          guns={Boolean(ship.fittings?.guns)}
          copper={Boolean(ship.fittings?.copper)}
          rival={isRival}
        />
        {escorted && !ship.location && (
          // Her escort: a small sloop sailing in company, a little astern and to leeward, under one
          // fore-and-aft sail; she bobs with her charge's sea. Two tones on the hull and sail.
          <g
            transform={`translate(${facing === 'e' ? -27 : 31} 5) scale(${facing === 'e' ? 0.62 : -0.62} 0.62)`}
            data-escort=""
            pointerEvents="none"
          >
            <g className={animate ? 'tr-map-bob tr-map-anim' : undefined} style={animate ? { animationDelay: `${-phase - 1.1}s` } : undefined}>
              <path d="M-10 4 Q0 6.5 10 4" fill="none" stroke={SEA.foam} strokeWidth={1.4} strokeLinecap="round" opacity={0.8} />
              <path d="M-9 0 L10 0 L7 3.6 L-7.5 3.6 Z" fill={KIT.wood} stroke={LINE.ink} strokeWidth={0.8} strokeLinejoin="round" />
              <path d="M-8.4 0.9 L9.2 0.9" stroke={colour} strokeWidth={1.1} />
              <line x1={0} y1={0} x2={0} y2={-17} stroke={LINE.ink} strokeWidth={0.9} />
              <path d="M0.8 -16 Q7 -8 9.5 -1.4 L0.8 -1.4 Z" fill={KIT.sail} stroke={LINE.ink} strokeWidth={0.7} strokeLinejoin="round" />
              <path d="M-0.8 -13 Q-5 -7 -6.5 -1.6 L-0.8 -1.6 Z" fill={KIT.sailShade} stroke={LINE.ink} strokeWidth={0.6} strokeLinejoin="round" />
              <path d="M0 -17 L4.6 -15.9 L0 -14.8 Z" fill={colour} stroke={LINE.ink} strokeWidth={0.45} strokeLinejoin="round" />
            </g>
          </g>
        )}
        {privateer && (
          // Her letter of marque: a black swallow-tail with a band of her captain's colour, flown as
          // an ensign from a staff at her taffrail, keylined in bone so it holds 3:1 on light
          // shallows and the night sea.
          <g transform={`translate(${facing === 'e' ? -12.5 : 16.5} -1.5)`} data-marque="" pointerEvents="none">
            <line x1={0} y1={1} x2={0} y2={-11} stroke={MARK.pirateBone} strokeWidth={1.9} strokeLinecap="round" />
            <line x1={0} y1={1} x2={0} y2={-11} stroke={MARK.pirate} strokeWidth={0.9} strokeLinecap="round" />
            <g transform={facing === 'e' ? 'scale(-1 1)' : undefined}>
              <g>
                <path d={FLAG.marque} fill={MARK.pirate} stroke={MARK.pirateBone} strokeWidth={0.8} strokeLinejoin="round" className={animate ? 'tr-map-fl-marque tr-map-anim' : undefined} style={animate ? { animationDelay: `${-phase}s` } : undefined} />
                <path d={FLAG.marqueBand} fill={colour} className={animate ? 'tr-map-fl-marqueband tr-map-anim' : undefined} style={animate ? { animationDelay: `${-phase}s` } : undefined} />
              </g>
            </g>
          </g>
        )}
        {roads && (
          // Her anchor cable from the bow, and the anchor under the water: two tones, so it reads
          // on light shallows and the night sea.
          <g pointerEvents="none" data-roads-anchor="">
            {[{ c: SEA.foam, w: 1.8 }, { c: LINE.ink, w: 0.7 }].map(({ c, w }, i) => (
              <g key={i} stroke={c} strokeWidth={w} fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11.5 -1 L15.5 4" strokeDasharray={i ? '1 0.9' : undefined} />
                <circle cx={15.5} cy={4.9} r={0.9} />
                <path d="M15.5 5.8 V10.2 M14 6.8 H17 M13 8.8 Q15.5 11.6 18 8.8" />
              </g>
            ))}
          </g>
        )}
        {splashKey !== null && (
          <g key={splashKey} pointerEvents="none">
            <ellipse cx={0} cy={3.6} rx={12} ry={3.4} fill="none" stroke={SEA.foam} strokeWidth={1.2} className="tr-map-splash tr-map-anim" />
            <ellipse cx={0} cy={3.6} rx={7} ry={2} fill="none" stroke={SEA.foam} strokeWidth={0.9} className="tr-map-splash tr-map-anim" style={{ animationDelay: '120ms' }} />
            {[-6, -2, 3, 7].map((dx, i) => (
              <circle key={i} cx={dx} cy={1 - (i % 2) * 1.5} r={0.8} fill={SEA.foam} className="tr-map-drop tr-map-anim" style={{ animationDelay: `${i * 40}ms` }} />
            ))}
          </g>
        )}
      {/* Renown, as stars over a ship that has earned it. */}
      {(ship.renown ?? 0) >= RENOWN_SMART &&
        Array.from({ length: (ship.renown ?? 0) >= RENOWN_FAMOUS ? 2 : 1 }, (_, i) => (
          <path
            key={i}
            d="M0 -3.2 L0.9 -1 L3.2 -1 L1.4 0.4 L2 2.7 L0 1.4 L-2 2.7 L-1.4 0.4 L-3.2 -1 L-0.9 -1 Z"
            transform={`translate(${-12 - i * 6.5} -16)`}
            fill={MARK.tea}
            stroke={MARK.selectEdge}
            strokeWidth={0.7}
            strokeLinejoin="round"
            data-renown=""
          />
        ))}
      {ship.damaged && (
        <g data-damage="">
          <path d="M12 -16 l5 5 m0 -5 l-5 5" stroke={MARK.selectEdge} strokeWidth={3} strokeLinecap="round" opacity={0.8} />
          <path d="M12 -16 l5 5 m0 -5 l-5 5" stroke={MARK.damage} strokeWidth={1.7} strokeLinecap="round" />
        </g>
      )}
      {/* The click target: the whole sprite, only when the chart takes ship clicks (and she is not
          hidden in a stack: its tag's list picks her). */}
      {clickable && !stacked && (
        <rect
          x={-14}
          y={-24}
          width={32}
          height={30}
          fill="transparent"
          pointerEvents="all"
          style={{ cursor: 'pointer' }}
          data-ship-hit={ship.id}
          onPointerEnter={() => onHover?.(ship.id)}
          onPointerLeave={() => onHover?.(null)}
          onClick={e => {
            e.stopPropagation();
            if (e.shiftKey && onShiftClick) onShiftClick(ship.id);
            else onClick?.(ship.id);
          }}
        />
      )}
      </g>
      </g>
      <title>
        {`${ship.name}, ${captainName}'s ${classWord(ship)}. ${
          ship.hold.length ? `${ship.hold.length} of ${slotsOf(ship.shipClass)} slots full` : 'running light'
        }${dest ? `, bound for ${PORT_BY_ID[dest]?.name ?? dest}` : ship.roads ? ', at anchor in the roads' : wharf ? ', at her wharf' : ', in port'}`}
      </title>
    </g>
  );
}, propsEqual);

/**
 * A ship's name at sea, where map/labels.ts `layoutSeaNames` put it: a pennant in her captain's
 * colour (a swallow-tail for the viewer's own, a plain triangle for a rival's) beside the name in
 * the chart's ink on its halo, and a thin leader line back to her hull when the name stands a step
 * off. Drawn above every sprite, so no ship can cover it.
 *
 * The sprite glides on a passage while this layer already knows her new place, so after a move
 * the name waits out the passage and fades in (keyed by her position, `moveKey`); never on first
 * show, and at once under Motion off or reduced motion (the class is a `tr-map-anim`).
 */
function SeaNameLabel({
  name,
  text,
  rival,
  colour,
  selected,
  fade,
  moveKey,
  lift,
  delayMs,
}: {
  name: SeaName;
  text: string;
  rival: boolean;
  colour: string;
  selected: boolean;
  fade: boolean;
  moveKey: string;
  lift: number;
  delayMs: number;
}) {
  const prevKey = useRef<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  useLayoutEffect(() => {
    const before = prevKey.current;
    prevKey.current = moveKey;
    if (before !== null && before !== moveKey && delayMs > 0) setMoved(moveKey);
  }, [moveKey, delayMs]);
  const fadeIn = moved === moveKey;
  const { x, y, anchor, box, leader } = name;
  const tx0 = box.x0 + 7 * lift;
  const px = tx0 - 6 * lift;
  const py = y - 6.4 * lift;
  const pennant = rival
    ? `M${px} ${py} l${4.6 * lift} ${2.2 * lift} l${-4.6 * lift} ${2.2 * lift} Z`
    : `M${px} ${py} l${4.6 * lift} ${0.5 * lift} l${-1.3 * lift} ${1.7 * lift} l${1.3 * lift} ${1.7 * lift} l${-4.6 * lift} ${0.5 * lift} Z`;
  return (
    <g opacity={fade ? 0.28 : 1} data-sea-name={name.id} data-sea-place={name.place}>
      <g key={moveKey} className={fadeIn ? 'tr-map-namein tr-map-anim' : undefined} style={fadeIn ? { animationDelay: `${delayMs}ms` } : undefined}>
        {leader && (
          <>
            <line x1={leader.x1} y1={leader.y1} x2={leader.x2} y2={leader.y2} stroke={HALO} strokeWidth={2.2 * lift} strokeLinecap="round" />
            <line x1={leader.x1} y1={leader.y1} x2={leader.x2} y2={leader.y2} stroke={LINE.ink} strokeWidth={0.7 * lift} strokeLinecap="round" opacity={0.7} data-sea-leader="" />
          </>
        )}
        <path d={pennant} fill={colour} stroke={LINE.ink} strokeWidth={LINE.w * lift} strokeLinejoin="round" data-name-pennant={rival ? 'triangle' : 'swallow'} />
        <text
          x={x}
          y={y}
          fill={INK}
          fontFamily={FONT.body}
          fontSize={9 * lift}
          fontWeight={selected ? 700 : 600}
          letterSpacing="0.04em"
          textAnchor={anchor}
          paintOrder="stroke"
          stroke={HALO}
          strokeWidth={2.8 * lift}
          strokeLinejoin="round"
        >
          {text}
        </text>
      </g>
    </g>
  );
}

/**
 * A quay's names (map/labels.ts `berthTag`): the ship named, in the chart's ink beside a pennant in
 * her captain's colour (a swallow-tail for the viewer's own, a plain triangle for a rival's, as on
 * her masthead), and a "+N" chip when others share the quay. Hovering or focusing the chip, or a
 * tap on it, opens one line a ship; a click on a line picks that ship. Drawn in chart units.
 */
function BerthTag({
  port,
  kind = 'quay',
  geom,
  lift,
  selected,
  fadeName,
  onOpen,
  onToggle,
  onPick,
}: {
  /** The quay's port id, or a sea crowd's key. */
  port: string;
  /**
   * A quay's names (`data-berth-tag`), its roads (`data-roads-tag`), the ships at its wharves
   * (`data-wharf-tag`) or a crowd at sea (`data-sea-tag`).
   */
  kind?: 'quay' | 'roads' | 'wharf' | 'sea';
  geom: BerthTagGeom;
  lift: number;
  selected: Set<string>;
  fadeName: boolean;
  onOpen: (open: boolean) => void;
  onToggle: () => void;
  onPick?: (shipId: string) => void;
}) {
  const open = geom.rows.length > 1;
  const { box, chip } = geom;
  return (
    <g
      data-berth-tag={kind === 'quay' ? port : undefined}
      data-sea-tag={kind === 'sea' ? port : undefined}
      data-roads-tag={kind === 'roads' ? port : undefined}
      data-wharf-tag={kind === 'wharf' ? port : undefined}
      data-berth-open={open ? '' : undefined}
      opacity={fadeName && !open ? 0.35 : 1}
      onPointerEnter={e => { if (e.pointerType === 'mouse' && chip) onOpen(true); }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') onOpen(false); }}
    >
      {open && (
        // The open list's ground: a soft card so a column of names reads over masts and water.
        <rect
          x={box.x0 - 3 * lift}
          y={box.y0 - 3 * lift}
          width={box.x1 - box.x0 + 6 * lift}
          height={box.y1 - box.y0 + 6 * lift}
          rx={4 * lift}
          fill={MARK.labelHalo}
          stroke={LINE.ink}
          strokeOpacity={0.35}
          strokeWidth={0.6 * lift}
          pointerEvents="all"
        />
      )}
      {geom.rows.map(({ line, left, y }) => {
        const px = left - 6 * lift;
        const py = y - 6.4 * lift;
        const pennant = line.rival
          ? `M${px} ${py} l${4.6 * lift} ${2.2 * lift} l${-4.6 * lift} ${2.2 * lift} Z`
          : `M${px} ${py} l${4.6 * lift} ${0.5 * lift} l${-1.3 * lift} ${1.7 * lift} l${1.3 * lift} ${1.7 * lift} l${-4.6 * lift} ${0.5 * lift} Z`;
        return (
          <g
            key={line.id}
            data-berth-name={line.id}
            style={open && onPick ? { cursor: 'pointer' } : undefined}
            pointerEvents={open && onPick ? 'all' : 'none'}
            onClick={open && onPick ? e => { e.stopPropagation(); onPick(line.id); } : undefined}
          >
            <path d={pennant} fill={line.colour} stroke={LINE.ink} strokeWidth={LINE.w * lift} strokeLinejoin="round" />
            <text
              x={left}
              y={y}
              fill={INK}
              fontFamily={FONT.body}
              fontSize={9 * lift}
              fontWeight={selected.has(line.id) ? 700 : 600}
              letterSpacing="0.04em"
              textAnchor="start"
              paintOrder="stroke"
              stroke={HALO}
              strokeWidth={2.8 * lift}
              strokeLinejoin="round"
            >
              {line.text}
            </text>
          </g>
        );
      })}
      {chip && (
        <g
          data-berth-chip=""
          role="button"
          aria-label={open ? 'Close the list of ships here' : `${chip.text.slice(1)} more ships ${kind === 'roads' ? 'waiting in the roads' : kind === 'wharf' ? 'at their wharves' : 'here'}: show their names`}
          aria-expanded={open}
          pointerEvents="all"
          style={{ cursor: 'pointer' }}
          onClick={e => { e.stopPropagation(); onToggle(); }}
        >
          {/* A touch-sized target around the small chip. */}
          <rect x={chip.x - 4 * lift} y={chip.y - 4 * lift} width={chip.w + 8 * lift} height={chip.h + 8 * lift} fill="transparent" />
          <rect
            x={chip.x}
            y={chip.y}
            width={chip.w}
            height={chip.h}
            rx={chip.h / 2}
            fill={open ? KIT.brassBright : 'var(--tr-card, #f8f1e0)'}
            stroke={LINE.ink}
            strokeWidth={LINE.w * lift}
          />
          <text
            x={chip.x + chip.w / 2}
            y={chip.y + chip.h * 0.74}
            textAnchor="middle"
            fontFamily={FONT.ui}
            fontSize={8 * lift}
            fontWeight={700}
            fill={open ? MARK.selectEdge : INK}
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {chip.text}
          </text>
        </g>
      )}
    </g>
  );
}

/** A small stable hash, so each ship bobs out of step with the rest. */
function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Pt = { x: number; y: number };

/** Everything about a ship's position that changes when she moves. */
function anchorOf(ship: Ship): string {
  if (ship.location) return ship.location;
  const v = ship.voyage;
  return v ? `${v.legFrom}>${v.route.join('>')}:${v.legRemaining}/${v.legDistance}` : '';
}

/**
 * The ports a ship sailed through between two of her positions, in order, or null when that cannot
 * be told for certain (then she glides straight, as she always did).
 *
 * At sea the remaining route is in her voyage. Leaving port it is not — the reducer plotted it — so
 * it is planned again the way doSailTo plans it (fastest for the season with weather, shortest
 * without) and accepted only if it agrees with where she actually is now.
 */
function waypointsBetween(before: Ship, after: Ship, season: Season | null): PortId[] | null {
  const here = after.location ?? after.voyage?.legFrom ?? null;
  if (!here) return null;
  if (before.voyage) {
    if (here === before.voyage.legFrom) return [];
    const k = before.voyage.route.indexOf(here);
    if (k < 0) return null;
    // Arriving in port, the last stop is her berth, drawn as the end point.
    return before.voyage.route.slice(0, after.location ? k : k + 1);
  }
  if (!before.location) return null;
  if (here === before.location) return [];
  const dest = after.location ?? destinationOf(after);
  if (!dest) return null;
  // A player may pick the shortest course over the fastest, so both are tried.
  const from = before.location;
  const candidates = [
    season ? planFastestRoute(from, dest, season, before.fittings?.copper) : null,
    planRoute(from, dest),
  ];
  for (const planned of candidates) {
    if (!planned) continue;
    const full = [from, ...planned.path];
    const k = full.indexOf(here);
    if (k < 0) continue;
    if (after.voyage && full[k + 1] !== after.voyage.route[0]) continue;
    // Her remaining route must be the rest of this one, or it is not the course she was given.
    if (after.voyage && full.slice(k + 1).join('>') !== after.voyage.route.join('>')) continue;
    return full.slice(1, after.location ? k : k + 1);
  }
  return null;
}

/** Make each step take the short way round the wrapped chart. */
function unwrapPath(pts: Pt[]): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[i - 1];
    out.push({ x: prev.x + wrapDx(prev.x, pts[i].x), y: pts[i].y });
  }
  // The last point is where she is really drawn; keep it exact when the unwrap agrees.
  return out;
}

function pathLength(pts: Pt[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return n;
}

/**
 * The point a fraction `t` of the way along a polyline, the heading there (from the course a few
 * samples either side, so a curve's fine samples never flicker her facing), and how far through the
 * stretch between two ports she is (`stops`: the indices in `pts` where she passes a port; without
 * them each segment is its own stretch).
 */
function pointAlong(pts: Pt[], t: number, stops?: number[]): Pt & { heading: number; segT: number; segLen: number } {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = cum[cum.length - 1] ?? 0;
  const left = total * Math.min(1, Math.max(0, t));
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = cum[i] - cum[i - 1];
    if (seg === 0) continue;
    if (left <= cum[i] || i === pts.length - 1) {
      const f = Math.min(1, (left - cum[i - 1]) / seg);
      const back = pts[Math.max(0, i - 3)];
      const ahead = pts[Math.min(pts.length - 1, i + 2)];
      const [hx, hy] = ahead.x === back.x && ahead.y === back.y ? [b.x - a.x, b.y - a.y] : [ahead.x - back.x, ahead.y - back.y];
      let segT = f;
      let segLen = seg;
      if (stops && stops.length > 1) {
        let k = 1;
        while (k < stops.length - 1 && stops[k] < i) k++;
        const s0 = cum[stops[k - 1]] ?? 0;
        const s1 = cum[stops[k]] ?? total;
        segLen = s1 - s0;
        segT = segLen > 0 ? Math.min(1, Math.max(0, (left - s0) / segLen)) : 1;
      }
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        heading: (Math.atan2(hy, hx) * 180) / Math.PI + 90,
        segT,
        segLen,
      };
    }
  }
  const end = pts[pts.length - 1];
  return { ...end, heading: 0, segT: 1, segLen: 0 };
}

/**
 * Her passage between two positions along the legs' drawn courses (map/paths.ts): the rest of the
 * leg she was on, each leg through the ports she passed (`via`, from `waypointsBetween`), and the
 * leg she is on now as far as she has made, ending at her berth in port. One continuous unwrapped
 * run from `from` (where she was last drawn) to `to` (her place now), with the indices of the ports
 * passed (`stops`, first and last included) for the hop. Without `via`, straight, as before.
 */
function passageCourse(before: Ship, after: Ship, via: PortId[] | null, from: Pt, to: Pt): { pts: Pt[]; stops: number[] } {
  if (via === null) {
    const pts = unwrapPath([from, to]);
    return { pts, stops: [0, pts.length - 1] };
  }
  const pts: Pt[] = [{ x: from.x, y: from.y }];
  const stops: number[] = [0];
  /** Lay more course on, the copy of it nearest where the run has got to. */
  const append = (more: PathPt[]) => {
    if (!more.length) return;
    const prev = pts[pts.length - 1];
    const dx = Math.round((prev.x - more[0].x) / VB_WIDTH) * VB_WIDTH;
    for (let i = 1; i < more.length; i++) pts.push({ x: more[i].x + dx, y: more[i].y });
  };
  const made = (v: NonNullable<Ship['voyage']>) => (v.legDistance > 0 ? 1 - v.legRemaining / v.legDistance : 0);
  const bv = before.voyage;
  const av = after.location ? null : after.voyage;
  let cur: PortId | null = before.location ?? null;
  if (bv && via.length === 0 && av && av.legFrom === bv.legFrom && av.route[0] === bv.route[0]) {
    // Further along the same leg.
    append(legSlice(bv.legFrom, bv.route[0], made(bv), made(av)));
  } else {
    if (bv) {
      append(legSlice(bv.legFrom, bv.route[0], made(bv), 1));
      cur = bv.route[0];
      stops.push(pts.length - 1);
    }
    if (cur) append([PORT_POINTS[cur]]);
    for (const id of via) {
      if (!cur || id === cur) {
        cur = id;
        continue;
      }
      append(legCurve(cur, id).pts);
      stops.push(pts.length - 1);
      cur = id;
    }
    if (after.location) {
      if (cur && after.location !== cur) {
        append(legCurve(cur, after.location).pts);
        stops.push(pts.length - 1);
      }
    } else if (av) {
      if (cur && av.legFrom !== cur) {
        append(legCurve(cur, av.legFrom).pts);
        stops.push(pts.length - 1);
      }
      append(legSlice(av.legFrom, av.route[0], 0, made(av)));
    }
  }
  // End exactly where she is drawn now (her berth, or her place on the leg), the near copy.
  const prev = pts[pts.length - 1];
  const end = { x: to.x + Math.round((prev.x - to.x) / VB_WIDTH) * VB_WIDTH, y: to.y };
  if (Math.hypot(end.x - prev.x, end.y - prev.y) > 0.01) pts.push(end);
  else pts[pts.length - 1] = end;
  if (stops[stops.length - 1] !== pts.length - 1) stops.push(pts.length - 1);
  return { pts, stops };
}

/** Where a ship is drawn, which way she heads, and the start of her leg for the wake. */
function shipPosition(
  ship: Ship,
): { x: number; y: number; heading: number; wake: Pt[] | null } | null {
  let x: number;
  let y: number;
  let heading = 0;
  let wake: Pt[] | null = null;

  if (ship.location) {
    const p = PORT_POINTS[ship.location];
    if (!p) return null;
    // At her first berth on the port's seaward side, clear of its mark; in the roads, at anchor offshore.
    const r = ship.roads ? roadsSpot(ship.location, 0, 1) : berthSpot(ship.location, 0, 1);
    x = r.x;
    y = r.y;
  } else if (ship.voyage) {
    const v = ship.voyage;
    if (!PORT_POINTS[v.legFrom] || !PORT_POINTS[v.route[0]]) return null;
    // Along the leg's drawn course (map/paths.ts), heading by its tangent where she is.
    const progress = v.legDistance > 0 ? 1 - v.legRemaining / v.legDistance : 0;
    const at = pointOnLeg(v.legFrom, v.route[0], progress);
    x = at.x;
    y = at.y;
    heading = at.heading;
    // The course she has sailed on this leg, for her wake.
    wake = legSlice(v.legFrom, v.route[0], 0, progress);
  } else {
    return null;
  }
  return { x, y, heading, wake };
}

/**
 * London's chequered finish flag while the Great Tea Race is running. The race ports themselves fly
 * the tea flag on their forts (map/PortFort.tsx), so this is the race's one separate mark.
 */
function FinishFlag({ port, lift = 1 }: { port: PortId; lift?: number }) {
  const p = PORT_POINTS[port];
  if (!p) return null;
  return (
    <g transform={`translate(${p.x} ${p.y}) scale(${lift}) translate(5 -30)`} pointerEvents="none" data-finish-flag="">
      <line x1={0} y1={0} x2={0} y2={22} stroke={LINE.ink} strokeWidth={LINE.pole} />
      <rect x={0} y={0} width={13} height={8.4} fill={MARK.race} stroke={LINE.ink} strokeWidth={LINE.w} />
      {[0, 1, 2, 3, 4, 5].map(i => (
        <rect key={i} x={(i % 3) * 4.33} y={Math.floor(i / 3) * 4.2} width={4.33} height={4.2} fill={(i + Math.floor(i / 3)) % 2 ? 'none' : LINE.ink} />
      ))}
      <rect x={0} y={0} width={13} height={8.4} fill="none" stroke={LINE.ink} strokeWidth={LINE.w} />
      <title>The tea race finishes in London</title>
    </g>
  );
}

/** The black flag, over the most piratical waters on the chart: a skull over crossed bones. */
function BlackFlag({ x, y, lift = 1 }: { x: number; y: number; lift?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${Math.min(lift, 1.6)}) translate(0 -14)`} pointerEvents="none" data-black-flag="">
      <line x1={0} y1={0} x2={0} y2={14} stroke={LINE.ink} strokeWidth={LINE.pole} />
      <path d="M0 0 H10 L8.5 3.5 L10 7 H0 Z" fill={MARK.pirate} stroke={MARK.pirateBone} strokeWidth={0.4} strokeLinejoin="round" />
      <circle cx={4.6} cy={2.6} r={1.3} fill={MARK.pirateBone} />
      <path d="M2.8 5.4 L6.4 6.2 M6.4 5.4 L2.8 6.2" stroke={MARK.pirateBone} strokeWidth={0.6} strokeLinecap="round" />
      <title>Notorious pirate waters</title>
    </g>
  );
}

/** An eight-point compass rose in brass on a dark wooden boss; `k` converts its 72-unit design. */
function CompassRose({ x, y, k = 1 }: { x: number; y: number; k?: number }) {
  const r = 36;
  const point = (angle: number, long: boolean) => {
    const len = long ? r : r * 0.55;
    const w = long ? 7 : 5;
    return (
      <g key={angle} transform={`rotate(${angle})`}>
        <path d={`M0 ${-len} L${w} 0 L0 0 Z`} fill={KIT.brass} />
        <path d={`M0 ${-len} L${-w} 0 L0 0 Z`} fill={KIT.brassBright} stroke={LINE.ink} strokeWidth={0.8} />
      </g>
    );
  };
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} pointerEvents="none" data-compass-rose="">
      <circle r={r * 0.9} fill={KIT.woodDark} opacity={0.6} />
      <circle r={r * 0.8} fill="none" stroke={KIT.brass} strokeWidth={2.4} />
      <circle r={r * 0.7} fill="none" stroke={KIT.rope} strokeWidth={0.8} strokeDasharray="1.5 2.5" />
      {[45, 135, 225, 315].map(a => point(a, false))}
      {[0, 90, 180, 270].map(a => point(a, true))}
      <circle r={4} fill={KIT.seal} stroke={LINE.ink} strokeWidth={0.8} />
      {/* North: a red point over the brass one. */}
      <path d={`M0 ${-r} L-3.4 -10 L3.4 -10 Z`} fill={KIT.seal} stroke={LINE.ink} strokeWidth={0.8} strokeLinejoin="round" />
      <text
        y={-r - 7}
        textAnchor="middle"
        fontFamily={FONT.display}
        fontSize={17}
        fontWeight={700}
        fill={KIT.brassBright}
        paintOrder="stroke"
        stroke={LINE.ink}
        strokeWidth={3.4}
        strokeLinejoin="round"
      >
        N
      </text>
    </g>
  );
}

/**
 * The chart's title cartouche: a parchment scroll with a brass hairline, after the cartouches on old
 * sheets, and the wax seal at its right end clear of the words. Designed in screen pixels (`k`
 * converts to chart units), so its subtitle stays at 11px on any pane; `x` is its left end and `y`
 * its middle.
 */
function Cartouche({ x, y, k = 1 }: { x: number; y: number; k?: number }) {
  const w = 232;
  const h = 46;
  const curl = 9;
  // The scroll: a card with rolled ends.
  const body = `M${curl} ${-h / 2} H${w - curl} Q${w} ${-h / 2} ${w} ${-h / 2 + curl} V${h / 2 - curl} Q${w} ${h / 2} ${w - curl} ${h / 2} H${curl} Q0 ${h / 2} 0 ${h / 2 - curl} V${-h / 2 + curl} Q0 ${-h / 2} ${curl} ${-h / 2} Z`;
  const tx = (w - 30) / 2 + 4;
  return (
    <g transform={`translate(${x} ${y}) scale(${k})`} pointerEvents="none" data-cartouche="">
      <path d={body} transform="translate(0 2)" fill={LINE.ink} opacity={0.28} />
      <path d={body} fill="var(--tr-card, #f8f1e0)" stroke="var(--tr-hairline, #d3b97f)" strokeWidth={1} />
      {/* Rolled ends, lit from the top left. */}
      <path d={`M${curl} ${-h / 2} Q0 ${-h / 2} 0 ${-h / 2 + curl} V${h / 2 - curl} Q0 ${h / 2} ${curl} ${h / 2} Q${curl + 4} 0 ${curl} ${-h / 2} Z`} fill="var(--tr-card-raised, #fffaf0)" stroke="var(--tr-hairline, #d3b97f)" strokeWidth={1} />
      <path d={`M${w - curl} ${-h / 2} Q${w} ${-h / 2} ${w} ${-h / 2 + curl} V${h / 2 - curl} Q${w} ${h / 2} ${w - curl} ${h / 2} Q${w - curl - 4} 0 ${w - curl} ${-h / 2} Z`} fill="var(--tr-hud-slot, #efe3c6)" stroke="var(--tr-hairline, #d3b97f)" strokeWidth={1} />
      <rect x={curl + 6} y={-h / 2 + 4} width={w - 2 * curl - 12} height={h - 8} rx={3} fill="none" stroke="var(--tr-hairline-soft, rgba(160,120,50,.22))" strokeWidth={1} />
      <text x={tx} y={-3} textAnchor="middle" fontFamily={FONT.display} fontSize={14} fontWeight={600} fill="var(--tr-hud-text, #2b1c0e)" letterSpacing="0.1em">
        THE TEA RACE
      </text>
      <text x={tx} y={13} textAnchor="middle" fontFamily={FONT.display} fontSize={11.5} fontStyle="italic" fill="var(--tr-hud-text-soft, #5c4630)">
        A chart of the clipper routes, 1860s
      </text>
      {/* The wax seal at the right end, clear of the words. */}
      <g transform={`translate(${w - curl - 12} 0)`}>
        <path d="M0 -10 Q4 -9.6 6.4 -7 Q10 -5.4 9.6 -1 Q10.6 3.6 7 6.4 Q4.6 10 0 9.6 Q-4.4 10.4 -7 6.6 Q-10.4 3.8 -9.6 -0.6 Q-10.2 -5.2 -6.6 -7.4 Q-4.2 -10.2 0 -10 Z" fill={KIT.seal} stroke="var(--tr-seal-dark, #6e1712)" strokeWidth={1} />
        <circle r={5.6} fill="none" stroke="var(--tr-seal-dark, #6e1712)" strokeWidth={0.9} opacity={0.8} />
        <path d="M-3 -2.6 Q0 -4.6 3 -2.6 M0 -3.6 V3.6 M-2.6 3 H2.6" fill="none" stroke="var(--tr-on-seal, #fff4dc)" strokeWidth={1} strokeLinecap="round" opacity={0.85} />
      </g>
    </g>
  );
}

const zoomControls: React.CSSProperties = {
  position: 'absolute',
  right: 10,
  bottom: 10,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

/* The zoom buttons themselves are styled by `.tr-map-zoom-btn` in map/MapStyles.tsx, on the HUD's
   card tokens, which carry the AA contrast in both modes. */
