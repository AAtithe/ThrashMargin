import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CHART, FONT, UI, money } from '../theme';
import { sourcesFor, LEGS, PORTS, PORT_BY_ID, planRoute } from '../sim/content';
import { PORT_POINTS, VB_HEIGHT, VB_WIDTH, unwrapRun, wrapDx, wrapPanX } from '../sim/geography';
import MapStyles from './map/MapStyles';
import WaveLayer from './map/WaveLayer';
import { Land, LandDefs, SeaBands } from './map/LandLayer';
import PortFort from './map/PortFort';
import ShipSprite from './map/ShipSprite';
import PortTooltip from './map/PortTooltip';
import Landmarks from './map/Landmarks';
import { CloudLayer, Grain, Gulls, SeaLife, Vignette } from './map/Ambient';
import { useBakedChart } from './map/bake';
import { KIT, LANDC, SEA } from './map/tokens';
import { destinationOf } from '../sim/movement';
import { planFastestRoute, stormRating, windFor, type Season } from '../sim/weather';
import { easeInOut, paced, usePace, useSkipOnInput, useTween } from '../lib/motion';
import { piracyRating } from '../sim/hazards';
import { RENOWN_FAMOUS, RENOWN_SMART } from '../sim/rules';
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
  /** Screen pixels covered by panels floating over the chart, so fitting and panning avoid them. */
  inset?: { left: number; right: number; bottom: number };
  /** Clicking a ship's sprite on the chart (never fired by the end of a drag). */
  onShipClick?: (shipId: string) => void;
  /**
   * The visible chart rectangle in chart units, for a minimap: `x` wrapped into 0..worldW. Called
   * when the pan, zoom or pane size changes, at most every 60ms, not every animation frame.
   */
  onViewChange?: (rect: ViewRect) => void;
  /** Centre the chart on a point in chart units whenever `nonce` changes (animated unless motion is off). */
  jumpTo?: { x: number; y: number; nonce: number } | null;
}

export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
  worldW: number;
  worldH: number;
}

/** Names on the chart follow the light or dark mode: the HUD's ink, on a halo of its ground. */
const INK = UI.text;
const HALO = UI.ground;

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

const LABEL_OFFSET: Record<string, [number, number]> = {
  n: [0, -14],
  s: [0, 20],
  e: [12, 5],
  w: [-12, 5],
};
type Anchor = 'start' | 'middle' | 'end';
const LABEL_ANCHOR: Record<string, Anchor> = { n: 'middle', s: 'middle', e: 'start', w: 'end' };

/** Vertical pan is clamped so the sheet's top and bottom edges never scroll into view. */
const clampPanY = (panY: number, zoom: number) =>
  Math.min(0, Math.max(VB_HEIGHT * (1 - zoom), panY));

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
}: MapViewProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [view, setView] = useState({ zoom: 1, panX: 0, panY: 0 });
  const [hoveredPort, setHoveredPort] = useState<PortId | null>(null);
  const [hoveredShip, setHoveredShip] = useState<string | null>(null);
  const baked = useBakedChart();
  const [dragging, setDragging] = useState(false);
  const pace = usePace();
  const animate = pace !== 'off';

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

  /** Pan so a chart point sits mid-way across the part of the pane no panel covers. */
  const centreOn = (x: number, y: number | null, zoom: number) => {
    const midX = (insetL + vbWidth - insetR) / 2;
    const midY = (VB_HEIGHT - insetB) / 2;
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
      if (sx > insetL + margin && sx < vbWidth - insetR - margin && sy > margin && sy < VB_HEIGHT - insetB - margin) return prev;
      return centreOn(p.x, p.y, prev.zoom);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPort]);

  /** Zoom about a point given in chart units across the pane (the pane's middle when omitted). */
  const zoomAt = (factor: number, vbX?: number, vbY?: number) =>
    setView(prev => {
      const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, prev.zoom * factor));
      const cx = vbX ?? (insetL + vbWidth - insetR) / 2;
      const cy = vbY ?? (VB_HEIGHT - insetB) / 2;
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
    const step = (vbWidth - insetL - insetR) * 0.18;
    const stepY = (VB_HEIGHT - insetB) * 0.18;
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
      viewCb.current?.(rectFn.current());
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
   * Drag to pan, pinch to zoom. The pane only captures the pointer once it has moved past a few
   * pixels, so a tap on a port still reaches the port; a click that ends a drag is swallowed so
   * letting go over a port does not also lay a course to it.
   */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const travelled = useRef(0);
  const pinch = useRef<number | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelJump();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1) travelled.current = 0;
    if (pointers.current.size === 2) {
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
    if (travelled.current <= DRAG_THRESHOLD) return;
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

        return {
          key: `${leg.a}-${leg.b}`,
          x1: a.x,
          y1: a.y,
          x2: a.x + dx,
          y2: b.y,
          distance: leg.distance,
          /** True for the four Pacific legs — drawn twice so both edges of the seam are covered. */
          wraps: Math.abs(dx) !== Math.abs(b.x - a.x),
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

  /** The course being plotted: the line, and a flag at each port after the first with the
   * distance run to it. */
  const route = useMemo(() => {
    if (!plannedRoute || plannedRoute.length < 2) return null;
    const ids = plannedRoute.filter(id => PORT_POINTS[id]);
    const pts = unwrapRun(ids.map(id => PORT_POINTS[id]));
    let run = 0;
    const flags = pts.map((p, i) => {
      if (i > 0) {
        const a = ids[i - 1], b = ids[i];
        const leg = LEGS.find(l => (l.a === a && l.b === b) || (l.a === b && l.b === a));
        run += leg ? leg.distance : 0;
      }
      return { x: p.x, y: p.y, id: ids[i], run, last: i === pts.length - 1 };
    });
    return { d: pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(''), flags };
  }, [plannedRoute]);

  /**
   * Ships sharing a quay fan out along it instead of stacking on one spot (every fleet starts in the
   * same port). Display only: her true position, and the sailing tween, are unchanged.
   */
  const berths = useMemo(() => {
    const out: Record<string, { index: number; count: number }> = {};
    const byPort: Record<string, string[]> = {};
    for (const s of ships) if (s.location) (byPort[s.location] ??= []).push(s.id);
    for (const ids of Object.values(byPort)) ids.forEach((id, i) => (out[id] = { index: i, count: ids.length }));
    return out;
  }, [ships]);
  /** The selected ship is drawn last, so her ring and sails sit over any neighbour's. */
  const drawOrder = useMemo(
    () => [...ships.filter(s => s.id !== selectedShipId), ...ships.filter(s => s.id === selectedShipId)],
    [ships, selectedShipId],
  );

  /** Where a captain's money floats from: their ship in port, else their first ship. */
  const floatAnchor = (captainId: string): { x: number; y: number } | null => {
    const mine = ships.filter(s => s.ownerId === captainId);
    const ship = mine.find(s => s.location) ?? mine[0];
    const pos = ship ? shipPosition(ship) : null;
    return pos ? { x: pos.x, y: pos.y } : null;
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

  /** Quays with ships at them get gulls (a few at most, the home port first). */
  const busyPorts = useMemo(() => {
    const out: PortId[] = [];
    const home = PORTS.find(p => p.home)?.id;
    if (home) out.push(home);
    for (const s of ships) if (s.location && !out.includes(s.location)) out.push(s.location);
    return out.slice(0, 4);
  }, [ships]);

  /** One full copy of the world's in-map content (the coasts are drawn beneath, for every copy). */
  const worldCopy = (offset: number) => (
    <g key={offset} transform={`translate(${offset} 0)`}>
      <Landmarks lift={lift} animate={animate} />
      {animate && (
        <g className="tr-map-life">
          <SeaLife lift={lift} />
        </g>
      )}
      {drawnLegs.map(leg =>
        // A wrapping leg is drawn from each end, so whichever edge the viewport is looking at has
        // the line running off it.
        (leg.wraps ? [0, leg.x2 > leg.x1 ? -VB_WIDTH : VB_WIDTH] : [0]).map(shift => (
          <g key={`${leg.key}:${shift}`} transform={shift ? `translate(${shift} 0)` : undefined}>
            {/* Lanes are faint until they matter: brighter, and numbered, only for the legs the
                selected ship can take, the course being plotted and the port under the pointer. */}
            <line
              x1={leg.x1}
              y1={leg.y1}
              x2={leg.x2}
              y2={leg.y2}
              stroke={leg.piracy > 0 ? KIT.loss : SEA.foam}
              strokeWidth={(activeLegs.has(leg.key) ? 1.2 : 0.8) * lift}
              strokeDasharray={leg.piracy > 0 ? `${2 * lift} ${4 * lift}` : `${4 * lift} ${6 * lift}`}
              strokeLinecap="round"
              opacity={activeLegs.has(leg.key) ? 0.85 : leg.piracy > 0 ? 0.45 : 0.28}
            />
            {activeLegs.has(leg.key) && <text
              x={(leg.x1 + leg.x2) / 2}
              y={(leg.y1 + leg.y2) / 2 - 6}
              fill={SEA.foam}
              fontFamily={FONT.data}
              fontSize={9 * Math.min(lift, 1.3)}
              textAnchor="middle"
              dominantBaseline="middle"
              pointerEvents="none"
              opacity={0.95}
              fontWeight={700}
              paintOrder="stroke"
              stroke={SEA.deep}
              strokeWidth={2.4 * Math.min(lift, 1.3)}
              strokeOpacity={0.6}
            >
              {leg.distance}
            </text>}
            <WindMark leg={leg} lift={lift} />
            {/* This season's worst weather, a third of the way along; the worst pirate waters two
                thirds along, clear of the wind chevron and the distance at the midpoint. */}
            {leg.storm >= 3 && (
              <StormCloud x={leg.x1 + (leg.x2 - leg.x1) / 3} y={leg.y1 + (leg.y2 - leg.y1) / 3} severe={leg.storm >= 4} lift={lift} />
            )}
            {leg.piracy >= 2 && (
              <BlackFlag x={leg.x1 + ((leg.x2 - leg.x1) * 2) / 3} y={leg.y1 + ((leg.y2 - leg.y1) * 2) / 3} lift={lift} />
            )}
            {leg.piracy > 0 && activeLegs.has(leg.key) && (
              <text
                x={(leg.x1 + leg.x2) / 2}
                y={(leg.y1 + leg.y2) / 2 + 12}
                fill={KIT.loss}
                fontFamily={FONT.data}
                fontSize={9}
                textAnchor="middle"
                dominantBaseline="middle"
                pointerEvents="none"
              >
                {'\u2694'.repeat(Math.min(3, leg.piracy))}
              </text>
            )}
          </g>
        )),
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
          {route.flags.slice(1).map((f, i) => (
            <g key={`${f.id}:${i}`} transform={`translate(${f.x} ${f.y}) scale(${lift})`}>
              <line x1={3} y1={0} x2={3} y2={-22} stroke={KIT.woodDark} strokeWidth={1.2} />
              <path
                d="M3 -22 L19 -18.5 L3 -15 Z"
                fill={f.last ? KIT.seal : KIT.brassBright}
                stroke={KIT.woodDark}
                strokeWidth={0.6}
                className={animate ? 'tr-map-flutter tr-map-anim' : undefined}
                style={animate ? { transformOrigin: '0% 50%' } : undefined}
              />
              {f.run > 0 && (
                <text
                  x={22}
                  y={-17}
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
                  {f.run}
                </text>
              )}
            </g>
          ))}
        </g>
      )}

      {PORTS.map((port, idx) => {
        const p = PORT_POINTS[port.id];
        const onContract = contractPorts.has(port.id);
        // A ship berths to the north-east of the quay, so a name that would sit over her (north)
        // steps aside to the west while she is in.
        const berthed = ships.some(s => s.location === port.id);
        const side = berthed && port.labelSide === 'n' ? 'w' : port.labelSide;
        const [ox, oy] = LABEL_OFFSET[side] ?? LABEL_OFFSET.e;
        const dx = ox * lift, dy = oy * lift;
        return (
          <g key={port.id} data-port-id={port.id}>
            {/* pointerEvents="none" is load-bearing: the fort and its contract ring are wider than
                the old mark, so without it a click landing on decoration silently does nothing. */}
            <g transform={`translate(${p.x} ${p.y}) scale(${lift})`} pointerEvents="none">
              <PortFort
                kind={port.home ? 'home' : onContract ? 'contract' : 'plain'}
                hovered={hoveredPort === port.id}
                animate={animate}
                phase={(idx * 0.37) % 1.5}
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
              onPointerEnter={() => setHoveredPort(port.id)}
              onPointerLeave={() => setHoveredPort(h => (h === port.id ? null : h))}
              onClick={e => {
                e.stopPropagation();
                onPortClick(port.id);
              }}
            />
            <text
              x={p.x + dx}
              y={p.y + dy}
              fill={INK}
              fontFamily={FONT.body}
              fontSize={10.5 * lift}
              fontWeight={port.home || onContract ? 700 : 600}
              letterSpacing="0.12em"
              textAnchor={LABEL_ANCHOR[side] ?? 'start'}
              paintOrder="stroke"
              stroke={HALO}
              strokeWidth={2.6 * lift}
              strokeOpacity={0.62}
              strokeLinejoin="round"
              /* Always-on labels near clickable marks must not eat their clicks. */
              pointerEvents="none"
            >
              {port.name.toUpperCase()}
            </text>
          </g>
        );
      })}

      {animate && (
        <g className="tr-map-life">
          <Gulls ports={busyPorts} lift={lift} />
        </g>
      )}

      {race && <RaceMarks race={race} lift={lift} />}
      {errandPorts.map(id => (
        <AdmiraltyPennant key={id} port={id} lift={lift} />
      ))}

      {drawOrder.map(ship => (
        <ShipMarker
          key={ship.id}
          ship={ship}
          berth={berths[ship.id]?.index ?? 0}
          crowded={(berths[ship.id]?.count ?? 1) > 1}
          colour={colourOf[ship.ownerId] ?? CHART.port}
          selected={ship.id === selectedShipId}
          hovered={ship.id === hoveredShip}
          captainName={nameOf[ship.ownerId] ?? ''}
          isRival={ship.ownerId !== viewerId}
          racing={race?.runners.has(ship.id) ?? false}
          season={season}
          lift={lift}
          animate={animate}
          onClick={onShipClick}
          onHover={setHoveredShip}
        />
      ))}

      {floats.map(f => {
        const at = floatAnchor(f.captainId);
        if (!at) return null;
        const gain = f.amount > 0;
        // Over her masts, unless that is off the top of the pane (the home port sits high on the
        // sheet): then under her keel.
        const fy = (view.panY + (at.y - 50 * lift) * view.zoom) * scale > 0 ? at.y - 26 * lift : at.y + 34 * lift;
        return (
          <g key={f.id} transform={`translate(${at.x} ${fy}) scale(${lift})`} pointerEvents="none">
            <g className="tr-map-float tr-map-anim">
              <text
                textAnchor="middle"
                fontFamily={FONT.display}
                fontSize={15}
                fontWeight={700}
                fill={gain ? KIT.gain : KIT.loss}
                paintOrder="stroke"
                stroke={HALO}
                strokeWidth={3.4}
                strokeLinejoin="round"
              >
                {(gain ? '+' : '\u2212') + money(Math.abs(f.amount))}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );

  /** The hover card's place in pane pixels: the copy of the port nearest the middle of the pane. */
  const tip = (() => {
    if (!hoveredPort || scale <= 0 || dragging) return null;
    const p = PORT_POINTS[hoveredPort];
    if (!p) return null;
    const mid = vbWidth / 2;
    let sx = view.panX + p.x * view.zoom;
    const span = VB_WIDTH * view.zoom;
    while (sx - mid > span / 2) sx -= span;
    while (mid - sx > span / 2) sx += span;
    return { x: sx * scale, y: (view.panY + p.y * view.zoom) * scale };
  })();

  const offsetsKey = copies.join(',');

  return (
    <div
      ref={wrapRef}
      className="tr-chart"
      tabIndex={0}
      role="region"
      aria-label="World chart. With the chart focused, arrow keys or W A S D pan, plus and minus zoom, 0 fits."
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
        if (travelled.current > DRAG_THRESHOLD) e.stopPropagation();
      }}
    >
      <MapStyles />
      <WaveLayer panX={view.panX} panY={view.panY} zoom={view.zoom} scale={scale} />
      <svg
        ref={svgRef}
        viewBox={`0 0 ${vbWidth.toFixed(2)} ${VB_HEIGHT}`}
        preserveAspectRatio="xMinYMin meet"
        style={{ position: 'relative', display: 'block', width: '100%', height: '100%', userSelect: 'none' }}
        role="img"
        aria-label="World chart of trading ports and sea routes"
      >
        <defs>
          <LandDefs />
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

        <g transform={`translate(${view.panX} ${view.panY}) scale(${view.zoom})`}>
          <SeaBands offsets={offsetsKey} under={baked?.under ?? null} />
          <Land offsets={offsetsKey} relief={baked?.relief ?? null} />
          {copies.map(worldCopy)}
        </g>

        {/* Fixed to the pane, not the world: a compass rose and the chart's cartouche, kept clear
            of the panels and of the controls along the bottom edge. */}
        <CompassRose x={insetL + 58} y={VB_HEIGHT - insetB - 70} />
        {/* Bottom left beside the rose: at the top it sat over the home waters, where the fleets start. */}
        {vbWidth - insetL - insetR > 700 && <Cartouche x={insetL + 112} y={VB_HEIGHT - insetB - 70} />}
      </svg>

      {/* Over the chart, under the panels: cloud shadows drifting a little slower than the pan,
          and the sheet's paper grain. Neither takes a pointer. */}
      <CloudLayer panPx={view.panX * scale} width={size.w} />
      <Vignette />
      <Grain url={baked?.grain ?? null} dark={typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark'} />

      {tip && hoveredPort && (
        <PortTooltip
          portId={hoveredPort}
          x={tip.x}
          y={tip.y}
          minX={inset?.left ?? 0}
          maxX={size.w - (inset?.right ?? 0)}
          paneH={size.h - (inset?.bottom ?? 0)}
          contracts={contracts}
          ships={ships}
          captains={captains}
          season={season}
          showPiracy={showPiracy}
        />
      )}

      <div className="tr-zoom" style={{ ...zoomControls, right: 10 + (inset?.right ?? 0), bottom: 10 + (inset?.bottom ?? 0) }}>
        <button style={zoomButton} onClick={() => zoomBy(1.4)} aria-label="Zoom in (+)" title="Zoom in (+)">
          +
        </button>
        <button style={zoomButton} onClick={() => zoomBy(1 / 1.4)} aria-label="Zoom out (-)" title="Zoom out (-)">
          −
        </button>
        <button
          style={{ ...zoomButton, fontSize: '0.6rem' }}
          onClick={fit}
          aria-label="Fit the whole chart (0)"
          title="Fit the whole chart (0)"
        >
          fit
        </button>
      </div>
    </div>
  );
}

/**
 * The wind mark on a leg: a chevron pointing the way the wind is fair, sized by how hard it blows.
 * A leg with no fair direction gets a small open circle instead — calm is information too.
 */
function WindMark({
  leg,
  lift = 1,
}: {
  lift?: number;
  leg: {
    x1: number; y1: number; x2: number; y2: number;
    fairWay: 'forward' | 'back' | null; strength: number; windLabel: string; becalmed: boolean;
  };
}) {
  const mx = (leg.x1 + leg.x2) / 2;
  const my = (leg.y1 + leg.y2) / 2;

  if (!leg.fairWay) {
    if (!leg.becalmed) return null;
    return (
      <circle cx={mx} cy={my} r={2.6 * Math.min(lift, 1.6)} fill="none" stroke={CHART.windFoul} strokeWidth={1} opacity={0.75} pointerEvents="none">
        <title>{leg.windLabel}</title>
      </circle>
    );
  }

  const sign = leg.fairWay === 'forward' ? 1 : -1;
  const angle = (Math.atan2((leg.y2 - leg.y1) * sign, (leg.x2 - leg.x1) * sign) * 180) / Math.PI;
  const size = (3 + leg.strength * 0.9) * Math.min(lift, 1.6);

  return (
    <g transform={`translate(${mx} ${my}) rotate(${angle})`} pointerEvents="none">
      <path
        d={`M${-size} ${-size * 0.72} L${size} 0 L${-size} ${size * 0.72}`}
        fill="none"
        stroke={KIT.brassBright}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.9}
      />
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
function ShipMarker({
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
  onHover,
  berth = 0,
  crowded = false,
}: {
  ship: Ship;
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
  // Where she was drawn last time, so a move can glide rather than jump. Skipped on the first draw
  // and on a Pacific crossing, where the chart wraps and a glide would sweep across the whole world.
  // This straight CSS glide is what motion "off" keeps, unchanged; at full and quick pace the
  // sailing below replaces it.
  const last = useRef<{ x: number; y: number } | null>(null);
  const glide =
    pace === 'off' && pos !== null && last.current !== null && Math.abs(pos.x - last.current.x) < VB_WIDTH / 3;

  // Sailing: when her position changes she follows the route port by port from where she was last
  // drawn, rather than cutting straight across land to the new spot. Display only — the reducer
  // has already moved her; this is the chart catching up.
  const prevShip = useRef<Ship | null>(null);
  const sailSeq = useRef(0);
  // `baseMs` is the full-pace duration; the shared tween paces it.
  const [sail, setSail] = useState<{ id: number; pts: Pt[]; baseMs: number } | null>(null);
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
    const pts = unwrapPath([from, ...(via ?? []).map(id => PORT_POINTS[id]).filter(Boolean), pos]);
    const length = pathLength(pts);
    if (length < 0.5) return;
    // Long enough to read as a passage, short enough never to hold the eye.
    const baseMs = Math.min(950, Math.max(380, 260 + length * 1.2));
    if (paced(baseMs, pace) <= 0) return;
    setSail({ id: ++sailSeq.current, pts, baseMs });
    // `pos` is derived from `ship`; watching the anchor is watching her position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorOf(ship)]);
  // The shared tween is key-aware: the very render that starts a passage already reads t = 0, so
  // she is never drawn one frame at the destination first.
  const { t, playing: underWay, skip } = useTween(sail ? sail.id : null, sail ? sail.baseMs : 0);
  useSkipOnInput(underWay, skip);
  const eased = easeInOut(t);
  const at = underWay && sail ? pointAlong(sail.pts, eased) : null;
  // The hop: she lifts a little off the water over each stretch between ports and settles at the
  // next, like a counter moved across a board. Her shadow stays on the water.
  const hop = at ? Math.min(5, (at.segLen * 0.04) / Math.max(lift, 0.01)) * Math.sin(Math.PI * at.segT) : 0;
  // A soft trail fading behind her, sampled back along the same eased course.
  const trail =
    at && sail
      ? Array.from({ length: 13 }, (_, i) => (eased - i * 0.03 > 0 ? pointAlong(sail.pts, Math.max(0, eased - i * 0.03)) : null)).filter(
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
  const bx = ship.location ? 13 * (lift - 1) + berth * 10 * lift : 0;
  const by = ship.location ? -13 * (lift - 1) - berth * 7 * lift : 0;
  const berthTransform = bx || by || lift !== 1 ? `translate(${bx} ${by}) scale(${lift})` : undefined;
  // Names on a crowded quay only for the ship in hand or under the pointer; at sea, always.
  const showName = !ship.location || selected || hovered;
  void crowded;

  return (
    <g pointerEvents="none" data-ship-id={ship.id}>
      {/* Where she has come from on this leg, so a rival's direction is readable at a glance. */}
      {wake && (
        <line
          x1={wake.x}
          y1={wake.y}
          x2={x}
          y2={y}
          stroke={colour}
          strokeWidth={(selected ? 2 : 1.3) * lift}
          strokeDasharray={`${3 * lift} ${4 * lift}`}
          strokeLinecap="round"
          opacity={0.5}
        />
      )}
      {trail.length > 1 &&
        trail.slice(1).map((p, i) => (
          <line
            key={i}
            x1={trail[i].x}
            y1={trail[i].y}
            x2={p.x}
            y2={p.y}
            stroke={SEA.foam}
            strokeWidth={(3.6 - i * 0.24) * lift}
            strokeLinecap="round"
            opacity={0.85 * (1 - i / trail.length)}
          />
        ))}
      <g
        style={{
          transform: `translate(${x}px, ${y}px)`,
          transition: glide ? 'transform 700ms cubic-bezier(0.33, 0, 0.2, 1)' : 'none',
        }}
      >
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
          animate={animate}
          phase={phase}
          hop={hop}
        />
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
            fill={CHART.tea}
            stroke={CHART.port}
            strokeWidth={0.4}
          />
        ))}
      {ship.damaged && (
        <path
          d="M12 -16 l5 5 m0 -5 l-5 5"
          stroke={CHART.damage}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      )}
      {showName && (() => {
        // A small pennant in her captain's colour beside a name in the chart's own ink: the colour
        // identifies, the ink reads, in either mode.
        const text = isRival ? captainName : ship.name;
        const ly = ship.location ? -27 : 17;
        const half = text.length * 2.75;
        return (
          <g>
            <path d={`M${-half - 6} ${ly - 6.4} l4.6 2.2 l-4.6 2.2 Z`} fill={colour} stroke="var(--tr-wood-edge, #3a2210)" strokeWidth={0.4} />
            <text
              x={1.5}
              y={ly}
              fill={INK}
              fontFamily={FONT.body}
              fontSize={9}
              fontWeight={selected ? 700 : 600}
              letterSpacing="0.04em"
              textAnchor="middle"
              paintOrder="stroke"
              stroke={HALO}
              strokeWidth={2.6}
              strokeOpacity={0.7}
              strokeLinejoin="round"
            >
              {text}
            </text>
          </g>
        );
      })()}
      {/* The click target: the whole sprite, only when the chart takes ship clicks. */}
      {clickable && (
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
            onClick?.(ship.id);
          }}
        />
      )}
      </g>
      </g>
      <title>
        {`${ship.name}, ${captainName}. ${
          ship.hold.length ? `${ship.hold.length} of 3 slots full` : 'running light'
        }${dest ? `, bound for ${PORT_BY_ID[dest]?.name ?? dest}` : ', in port'}`}
      </title>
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

/** The point a fraction `t` of the way along a polyline, and the heading of that stretch. */
function pointAlong(pts: Pt[], t: number): Pt & { heading: number; segT: number; segLen: number } {
  const total = pathLength(pts);
  let left = total * Math.min(1, Math.max(0, t));
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg === 0) continue;
    if (left <= seg || i === pts.length - 1) {
      const f = Math.min(1, left / seg);
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        heading: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90,
        segT: f,
        segLen: seg,
      };
    }
    left -= seg;
  }
  const end = pts[pts.length - 1];
  return { ...end, heading: 0, segT: 1, segLen: 0 };
}

/** Where a ship is drawn, which way she heads, and the start of her leg for the wake. */
function shipPosition(
  ship: Ship,
): { x: number; y: number; heading: number; wake: { x: number; y: number } | null } | null {
  let x: number;
  let y: number;
  let heading = 0;
  let wake: { x: number; y: number } | null = null;

  if (ship.location) {
    const p = PORT_POINTS[ship.location];
    if (!p) return null;
    // Just off the quay so she never covers the port's own mark.
    x = p.x + 13;
    y = p.y - 13;
  } else if (ship.voyage) {
    const from = PORT_POINTS[ship.voyage.legFrom];
    const to = PORT_POINTS[ship.voyage.route[0]];
    if (!from || !to) return null;
    const progress =
      ship.voyage.legDistance > 0 ? 1 - ship.voyage.legRemaining / ship.voyage.legDistance : 0;
    const dx = wrapDx(from.x, to.x);
    x = from.x + dx * progress;
    y = from.y + (to.y - from.y) * progress;
    heading = (Math.atan2(to.y - from.y, dx) * 180) / Math.PI + 90;
    wake = { x: from.x, y: from.y };
  } else {
    return null;
  }
  return { x, y, heading, wake };
}

/**
 * The race on the chart: a tea chest at each port the new season comes down to, and a chequered
 * flag over London. Only while a race is running, so the chart is not carrying furniture for a
 * contest that is not on.
 */
function RaceMarks({ race, lift = 1 }: { race: { ports: PortId[]; finish: PortId }; lift?: number }) {
  const finish = PORT_POINTS[race.finish];
  return (
    <g pointerEvents="none">
      {race.ports.map(id => {
        const p = PORT_POINTS[id];
        if (!p) return null;
        return (
          <g key={id} transform={`translate(${p.x} ${p.y}) scale(${lift}) translate(-19 -8)`}>
            <rect x={0} y={0} width={9} height={7.5} fill={CHART.labelHalo} stroke={CHART.tea} strokeWidth={1.2} />
            <path d="M0 2.6 H9 M4.5 0 V7.5" stroke={CHART.tea} strokeWidth={0.7} />
            <title>New-season tea is loading here</title>
          </g>
        );
      })}
      {finish && (
        <g transform={`translate(${finish.x} ${finish.y}) scale(${lift}) translate(-4 -30)`}>
          <line x1={0} y1={0} x2={0} y2={24} stroke={CHART.port} strokeWidth={1.4} />
          <rect x={0} y={0} width={14} height={9} fill={CHART.labelHalo} stroke={CHART.port} strokeWidth={0.8} />
          {[0, 1, 2, 3].map(i => (
            <rect key={i} x={(i % 2) * 7 + (i > 1 ? 3.5 : 0)} y={i > 1 ? 4.5 : 0} width={3.5} height={4.5} fill={CHART.tea} />
          ))}
          <title>The tea race finishes in London</title>
        </g>
      )}
    </g>
  );
}

/** A storm cloud with rain, over a leg that is dangerous this season. Gently drifts. */
function StormCloud({ x, y, severe, lift = 1 }: { x: number; y: number; severe: boolean; lift?: number }) {
  // Lifted like the wind marks, and capped the same way, so a small chart still shows the weather.
  return (
    <g transform={`translate(${x} ${y}) scale(${Math.min(lift, 1.6)}) translate(0 -10)`} pointerEvents="none" opacity={0.85}>
      <g className="tr-drift">
        <path
          d="M-11 2 Q-12 -4 -6 -4 Q-4 -10 2 -8 Q8 -11 10 -4 Q15 -3 13 2 Z"
          fill={CHART.labelHalo}
          stroke={CHART.coast}
          strokeWidth={0.9}
        />
        <path d="M-6 5 l-2 4 M0 5 l-2 4 M6 5 l-2 4" stroke={CHART.windFoul} strokeWidth={1} strokeLinecap="round" />
        {severe && <path d="M2 4 L-1 9 L2 9 L0 14" fill="none" stroke={CHART.windFoul} strokeWidth={1.2} strokeLinejoin="round" />}
      </g>
      <title>{severe ? 'The worst weather of the season' : 'Stormy this season'}</title>
    </g>
  );
}

/** The black flag, over the most piratical waters on the chart. */
function BlackFlag({ x, y, lift = 1 }: { x: number; y: number; lift?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${Math.min(lift, 1.6)}) translate(0 -14)`} pointerEvents="none">
      <line x1={0} y1={0} x2={0} y2={14} stroke={CHART.port} strokeWidth={1} />
      <path d="M0 0 H10 L8.5 3.5 L10 7 H0 Z" fill={CHART.port} />
      <circle cx={4.6} cy={2.8} r={1.3} fill={CHART.labelHalo} />
      <path d="M2.8 5.4 L6.4 6.2 M6.4 5.4 L2.8 6.2" stroke={CHART.labelHalo} strokeWidth={0.6} />
      <title>Notorious pirate waters</title>
    </g>
  );
}

/** A blue Admiralty pennant over a port the viewer carries dispatches for. */
function AdmiraltyPennant({ port, lift = 1 }: { port: PortId; lift?: number }) {
  const p = PORT_POINTS[port];
  if (!p) return null;
  return (
    <g transform={`translate(${p.x} ${p.y}) scale(${lift}) translate(6 -26)`} pointerEvents="none">
      <line x1={0} y1={0} x2={0} y2={20} stroke={CHART.port} strokeWidth={1.2} />
      <path d="M0 0 L14 3.5 L0 7 Z" fill={CHART.portContract} stroke={CHART.port} strokeWidth={0.5} />
      <title>Your Admiralty dispatches are for here</title>
    </g>
  );
}

/** An eight-point compass rose in brass on a dark wooden boss. */
function CompassRose({ x, y }: { x: number; y: number }) {
  const r = 36;
  const point = (angle: number, long: boolean) => {
    const len = long ? r : r * 0.55;
    const w = long ? 7 : 5;
    return (
      <g key={angle} transform={`rotate(${angle})`}>
        <path d={`M0 ${-len} L${w} 0 L0 0 Z`} fill={KIT.brass} />
        <path d={`M0 ${-len} L${-w} 0 L0 0 Z`} fill={KIT.brassBright} stroke={KIT.woodDark} strokeWidth={0.6} />
      </g>
    );
  };
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      <circle r={r * 0.86} fill={KIT.woodDark} opacity={0.55} />
      <circle r={r * 0.8} fill="none" stroke={KIT.brass} strokeWidth={2} />
      <circle r={r * 0.7} fill="none" stroke={KIT.rope} strokeWidth={0.6} strokeDasharray="1.5 2.5" />
      {[45, 135, 225, 315].map(a => point(a, false))}
      {[0, 90, 180, 270].map(a => point(a, true))}
      <circle r={3.2} fill={KIT.seal} stroke={KIT.woodDark} strokeWidth={0.6} />
      <text
        y={-r - 6}
        textAnchor="middle"
        fontFamily={FONT.display}
        fontSize={14}
        fontWeight={700}
        fill={KIT.brassBright}
        paintOrder="stroke"
        stroke={KIT.woodDark}
        strokeWidth={3}
      >
        N
      </text>
    </g>
  );
}

/** The chart's title block: a carved board with a brass rim and a wax seal, after the cartouches on
 * old sheets. */
function Cartouche({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      <rect x={0} y={2} width={212} height={54} rx={6} fill={KIT.woodDark} opacity={0.35} />
      <rect x={0} y={0} width={212} height={54} rx={6} fill={LANDC.sand} stroke={KIT.woodDark} strokeWidth={2} />
      <rect x={4} y={4} width={204} height={46} rx={4} fill="none" stroke={KIT.brass} strokeWidth={1.2} />
      <path d="M10 27 h18 M184 27 h18" stroke={KIT.rope} strokeWidth={1.4} strokeDasharray="3 2" />
      <text x={106} y={24} textAnchor="middle" fontFamily={FONT.display} fontSize={15} fill={INK} letterSpacing="0.06em">
        THE TEA RACE
      </text>
      <text x={106} y={40} textAnchor="middle" fontFamily={FONT.body} fontSize={10} fontStyle="italic" fill={INK} opacity={0.8}>
        A chart of the clipper routes, 1860s
      </text>
      <circle cx={200} cy={48} r={8} fill={KIT.seal} stroke={KIT.woodDark} strokeWidth={0.8} />
      <path d="M196 48 h8 M200 44 v8" stroke={KIT.brassBright} strokeWidth={1} opacity={0.8} />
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

/* Brass-rimmed buttons on the HUD's own panel colours, which carry the AA contrast in both modes. */
const zoomButton: React.CSSProperties = {
  width: 44,
  height: 44,
  border: `2px solid ${KIT.brass}`,
  outline: `1px solid ${KIT.woodDark}`,
  background: UI.panelRaised,
  color: UI.text,
  fontFamily: FONT.data,
  fontSize: '1.1rem',
  lineHeight: 1,
  cursor: 'pointer',
  borderRadius: 6,
  boxShadow: `0 2px 6px ${UI.shadow}`,
};
