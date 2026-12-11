/**
 * The map: a painted countryside (public/terrain.svg, from scripts/build-map.mjs) with the game drawn
 * over it: dirt roads and dotted sea lanes, settlements by wealth, the house's banners, units.
 * Wheel or pinch to zoom, drag to pan (one finger or two). Click a city or a unit to select it; with
 * one of your units selected, right-click a city (or a unit standing in one), long-press it on a touch
 * screen, or use "Send to" and click one, to order it there. While one of yours is selected, a mouse
 * over a city previews the way and the days (or why it cannot go), and an order rings the city.
 *
 * Two stacked svgs, the same size, viewBox and view transform. Underneath, `MapArt`: the terrain,
 * roads and lanes, danger marks, the selected unit's trade route and the towns' houses, none of which
 * moves while the clock runs, so the browser paints it once per pan or zoom (it sits on a layer of its
 * own) rather than on every frame. Over it, the live map, which takes every click: units, names,
 * banners, rings and each town's hit area. Anything animated is on the live map, never on the art.
 *
 * Three spaces are in play. Sheet units are the 1600 x 1271 map. The view transform (pan `tx`, `ty`,
 * zoom `k`) is applied inside the svg, whose viewBox is fitted to the element by `slice`, a further
 * scale `s0`. Settlements and units are drawn in sprite units, which are screen pixels at the default
 * zoom and shrink as the map zooms out; names are drawn in plain screen pixels.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import positionsJson from '../content/positions.json';
import lanesJson from '../content/map-lanes.json';
import { CITIES, CITY, GOOD, ROUTES, UNIT } from '../sim/content';
import { refusal } from '../sim/actions';
import { bestEdge, cityOpen, findPath, routeKey } from '../sim/map';
import type { Battle, GameState, HouseId, Unit } from '../sim/types';
import { strength } from '../sim/world';
import { usePace } from '../lib/motion';
import { Icon } from './icons';
import { ArmyMapLayer } from './ArmyMapLayer';
import '../map.css';

type Pt = [number, number];
type Kind = 'land' | 'sea';

const W = positionsJson.width;
const H = positionsJson.height;
const POS = positionsJson.positions as unknown as Record<string, Pt>;
const LANES = lanesJson.lanes as unknown as Record<string, Pt[]>;
const PORT_FACING = lanesJson.ports as unknown as Record<string, Pt>;
const DUSK = lanesJson.dusk as unknown as Record<string, string>;
const GROUND_JSON = (lanesJson as unknown as { ground: { cell: number; w: number; h: number; rows: string[] } }).ground;
const MIN_K = 1;
const MAX_K = 12;
const TERRAIN = `${import.meta.env.BASE_URL}terrain.svg`;

/** The ground in GROUND_JSON.cell-unit cells (from the build, run-length coded by row): 0 sea, 1 land, 2 lake. */
const GROUND = (() => {
  const { w, h, rows } = GROUND_JSON;
  const a = new Uint8Array(w * h);
  rows.forEach((row, y) => {
    let x = 0;
    for (const run of row.split(',')) {
      const kind = Number(run[0]), n = parseInt(run.slice(1), 36);
      if (kind) a.fill(kind, y * w + x, y * w + x + n);
      x += n;
    }
  });
  return a;
})();
/** The ground at a sheet point: 0 sea, 1 land, 2 lake; off the sheet is sea. */
function groundAt(x: number, y: number): number {
  const c = GROUND_JSON.cell;
  const gx = Math.floor(x / c), gy = Math.floor(y / c);
  if (gx < 0 || gy < 0 || gx >= GROUND_JSON.w || gy >= GROUND_JSON.h) return 0;
  return GROUND[gy * GROUND_JSON.w + gx];
}

export type Selection = { kind: 'city'; id: string } | { kind: 'unit'; id: string } | null;

/** A point on the screen (client pixels), where an order was given: a refusal is shown beside it. */
export type ClientPt = { x: number; y: number };
/**
 * What came of an order to a city: `sent` (the unit set out), `opened` (it already stands there, so
 * the city's page opened instead), `refused` (the sim's reason was shown) or `none` (no unit of yours).
 */
export type OrderOutcome = 'sent' | 'opened' | 'refused' | 'none';

/** What the keyboard asks of the map (GameScreen's shortcuts). */
export interface MapControl {
  /** Pan by a fraction of the map's width and height. */
  pan: (fx: number, fy: number) => void;
  /** Zoom about the middle of the map. */
  zoom: (factor: number) => void;
  /** Close the open stack's list; false when none was open. */
  closeStack: () => boolean;
}

interface View {
  k: number;
  tx: number;
  ty: number;
}

function clampView(v: View): View {
  const k = Math.min(MAX_K, Math.max(MIN_K, v.k));
  const tx = Math.min(0, Math.max(W - W * k, v.tx));
  const ty = Math.min(0, Math.max(H - H * k, v.ty));
  return { k, tx, ty };
}

function centreOn(x: number, y: number, k: number): View {
  return clampView({ k, tx: W / 2 - x * k, ty: H / 2 - y * k });
}

/** The view zoomed by `factor` about the sheet point (px, py), which stays where it is on screen. */
function zoomView(v: View, px: number, py: number, factor: number): View {
  const k = Math.min(MAX_K, Math.max(MIN_K, v.k * factor));
  const r = k / v.k;
  return clampView({ k, tx: px - (px - v.tx) * r, ty: py - (py - v.ty) * r });
}

/** Movement, in screen pixels, that turns a press into a drag: a finger wobbles more than a mouse. */
const DRAG_MOUSE = 5;
const DRAG_TOUCH = 8;
/** A press held this long on a city, without moving past DRAG_TOUCH, sends the selected unit there. */
const LONG_PRESS_MS = 500;
/** After a long press fires, clicks are ignored this long: the finger's release is not a tap. */
const LONG_PRESS_SWALLOW_MS = 400;

// ---------------------------------------------------------------------------------------------
// Lanes: the drawn path of every route, which units follow too
// ---------------------------------------------------------------------------------------------

interface Lane {
  pts: Pt[];
  cum: number[];
  len: number;
}

const LANE_CACHE = new Map<string, Lane>();

/** The path from city a to city b over land or sea, falling back to the other medium, then a line. */
function laneOf(a: string, b: string, kind: Kind): Lane {
  const cacheKey = `${a}>${b}>${kind}`;
  const hit = LANE_CACHE.get(cacheKey);
  if (hit) return hit;
  const fwd = a < b;
  const key = (k: Kind) => (fwd ? `${a}|${b}|${k}` : `${b}|${a}|${k}`);
  const raw = LANES[key(kind)] ?? LANES[key(kind === 'sea' ? 'land' : 'sea')];
  const pts: Pt[] = raw ? (fwd ? raw : [...raw].reverse()) : [POS[a] ?? [0, 0], POS[b] ?? [0, 0]];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const lane = { pts, cum, len: cum[cum.length - 1] };
  LANE_CACHE.set(cacheKey, lane);
  return lane;
}

function along(l: Lane, t: number): Pt {
  if (l.pts.length < 2 || l.len === 0) return l.pts[0];
  const d = Math.min(1, Math.max(0, t)) * l.len;
  let i = 1;
  while (i < l.cum.length - 1 && l.cum[i] < d) i++;
  const seg = l.cum[i] - l.cum[i - 1] || 1;
  const f = (d - l.cum[i - 1]) / seg;
  const a = l.pts[i - 1], b = l.pts[i];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** The lane from fraction t to the end. */
function tail(l: Lane, t: number): Pt[] {
  const d = Math.min(1, Math.max(0, t)) * l.len;
  const out: Pt[] = [along(l, t)];
  for (let i = 1; i < l.pts.length; i++) if (l.cum[i] > d) out.push(l.pts[i]);
  return out;
}

const legKind = (u: Unit): Kind => (u.passage || UNIT[u.kind].medium === 'sea' ? 'sea' : 'land');
const legLane = (u: Unit): Lane => laneOf(u.from!, u.to!, legKind(u));
const legT = (u: Unit, frac: number) => (u.legDays > 0 ? Math.min(1, (u.progress + frac) / u.legDays) : 0);
/** The medium a unit of this kind would use between two neighbouring cities. */
const hopKind = (u: Unit, a: string, b: string): Kind => bestEdge(u.kind, a, b)?.edge.kind ?? (UNIT[u.kind].medium === 'sea' ? 'sea' : 'land');

export function unitPoint(u: Unit, frac: number): [number, number] {
  if (u.at) return POS[u.at] ?? [0, 0];
  if (!u.from || !u.to) return [0, 0];
  return along(legLane(u), legT(u, frac));
}

export function cityPoint(id: string): [number, number] {
  return POS[id] ?? [0, 0];
}

/** Where a battle is drawn (ArmyMapLayer): its city, or halfway along the road it was fought on. */
const battlePoint = (b: Battle): Pt => (b.road ? along(laneOf(b.road[0], b.road[1], 'land'), 0.5) : POS[b.city] ?? [0, 0]);

const linePoints = (pts: Pt[]) => pts.map(p => `${Math.round(p[0] * 10) / 10},${Math.round(p[1] * 10) / 10}`).join(' ');
const LANE_POINTS: Record<string, string> = {};
for (const r of ROUTES) LANE_POINTS[`${r.a}|${r.b}|${r.kind}`] = linePoints(laneOf(r.a, r.b, r.kind).pts);

// ---------------------------------------------------------------------------------------------
// The colour scheme, and the night terrain made from the day one
// ---------------------------------------------------------------------------------------------

function useDusk(): boolean {
  const [dusk, setDusk] = useState(() => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark');
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDusk(el.dataset.theme === 'dark');
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return dusk;
}

let duskUrl: Promise<string> | null = null;
let duskReady: string | null = null;
/** The terrain recoloured for night: one download, every colour swapped through the build's table. */
function duskTerrain(): Promise<string> {
  duskUrl ??= fetch(TERRAIN)
    .then(r => {
      if (!r.ok) throw new Error(`terrain ${r.status}`);
      return r.text();
    })
    .then(text => {
      const night = text.replace(/#[0-9a-f]{6}\b|rgba\([^)]*\)/gi, c => DUSK[c] ?? c);
      duskReady = URL.createObjectURL(new Blob([night], { type: 'image/svg+xml' }));
      return duskReady;
    })
    .catch(e => {
      duskUrl = null;
      throw e;
    });
  return duskUrl;
}

function useTerrain(dusk: boolean): string | null {
  const [url, setUrl] = useState<string | null>(() => (dusk ? duskReady : TERRAIN));
  useEffect(() => {
    if (!dusk) {
      setUrl(TERRAIN);
      return;
    }
    if (duskReady) {
      setUrl(duskReady);
      return;
    }
    let live = true;
    setUrl(null);
    duskTerrain().then(u => live && setUrl(u), () => live && setUrl(TERRAIN));
    return () => { live = false; };
  }, [dusk]);
  return url;
}

// ---------------------------------------------------------------------------------------------
// Settlements, in sprite units (screen pixels at the default zoom)
// ---------------------------------------------------------------------------------------------

type Roof = 'a' | 'b' | 'c';
const ROOF: Record<Roof, [string, string]> = { a: ['m-roof', 'm-roof-shade'], b: ['m-roof2', 'm-roof2-shade'], c: ['m-roof3', 'm-roof3-shade'] };

let artKey = 0;
const k_ = () => `a${artKey++}`;

function house(x: number, y: number, s = 1, roof: Roof = 'a', wide = false): ReactElement {
  const w = wide ? 5.2 : 3.6;
  const [r, rs] = ROOF[roof];
  return (
    <g key={k_()} transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={1.2} cy={0.7} rx={w + 1.4} ry={1.5} className="m-shadow" />
      <path d={`M${-w} 0.6V-3.4H${w}V0.6Z`} className="m-wall m-line" />
      <path d={`M${w - 1.6} -3.4H${w}V0.6H${w - 1.6}Z`} className="m-wall-shade" />
      <path d={`M${-w - 0.9} -3L${-w + 1.6} -7.4H${w - 1.6}L${w + 0.9} -3Z`} className={`${r} m-line`} />
      <path d={`M${w - 1.6} -7.4L${w + 0.9} -3H${w - 2.4}Z`} className={rs} />
      <path d="M-0.7 0.6V-1.7H0.7V0.6Z" className="m-door" />
      <rect x={-w + 0.9} y={-2.6} width={1.3} height={1.2} className="m-win" />
      <rect x={w - 2.2} y={-2.6} width={1.3} height={1.2} className="m-win" />
    </g>
  );
}

function tower(x: number, y: number, s = 1, cone = true): ReactElement {
  return (
    <g key={k_()} transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={1} cy={0.6} rx={3.4} ry={1.1} className="m-shadow" />
      <path d="M-2.2 0.6V-7.6H2.2V0.6Z" className="m-stone m-line" />
      <path d="M0.8 0.6V-7.6H2.2V0.6Z" className="m-stone-shade" />
      <rect x={-0.45} y={-5.6} width={0.9} height={1.8} className="m-win" />
      {cone ? (
        <>
          <path d="M-2.9 -7.2L0 -12.6L2.9 -7.2Z" className="m-roof m-line" />
          <path d="M0 -12.6L2.9 -7.2H0.9Z" className="m-roof-shade" />
        </>
      ) : (
        <path d="M-2.7 -7.2V-9.4H-1.5V-8.4H-0.6V-9.4H0.6V-8.4H1.5V-9.4H2.7V-7.2Z" className="m-stone m-line" />
      )}
    </g>
  );
}

function church(x: number, y: number, s = 1, spire = 9, dome = false): ReactElement {
  return (
    <g key={k_()} transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={1.5} cy={0.8} rx={7.5} ry={1.6} className="m-shadow" />
      <path d="M-1.5 0.6V-4.6H6.2V0.6Z" className="m-wall m-line" />
      <path d="M-2.2 -4.2L-0.6 -7.6H5.4L7 -4.2Z" className="m-roof3 m-line" />
      <path d="M5.4 -7.6L7 -4.2H4.6Z" className="m-roof3-shade" />
      <rect x={1.2} y={-3.4} width={1.1} height={2} rx={0.5} className="m-win" />
      <rect x={3.4} y={-3.4} width={1.1} height={2} rx={0.5} className="m-win" />
      {dome ? (
        <>
          <path d="M0.2 -7.2V-9.4H5V-7.2Z" className="m-stone m-line" />
          <path d="M0 -9.3A2.6 3 0 0 1 5.2 -9.3Z" className="m-spire m-line" />
          <path d="M2.6 -12.3V-13.6" className="m-mast" />
        </>
      ) : null}
      <path d="M-4.2 0.6V-8.6H-0.6V0.6Z" className="m-stone m-line" />
      <path d="M-1.7 0.6V-8.6H-0.6V0.6Z" className="m-stone-shade" />
      <rect x={-2.8} y={-6.8} width={0.9} height={1.6} className="m-win" />
      <path d={`M-4.8 -8.2L-2.4 ${-8.6 - spire}L0 -8.2Z`} className="m-spire m-line" />
      <path d={`M-2.4 ${-8.6 - spire}L0 -8.2H-1.6Z`} className="m-spire-shade" />
    </g>
  );
}

function tree(x: number, y: number, s = 1): ReactElement {
  return (
    <g key={k_()} transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={1} cy={0.6} rx={2.6} ry={0.9} className="m-shadow" />
      <circle cy={-2.2} r={2.4} className="m-tree" />
      <circle cx={-0.8} cy={-3} r={1.1} className="m-tree-hi" />
    </g>
  );
}

function wallRing(rx: number, ry: number, front: boolean): ReactElement {
  const d = front ? `M${-rx} 0A${rx} ${ry} 0 0 0 ${rx} 0` : `M${-rx} 0A${rx} ${ry} 0 0 1 ${rx} 0`;
  return (
    <g key={k_()}>
      <path d={d} className="m-wallring" />
      <path d={d} className="m-wallring-top" />
      <path d={d} transform="translate(0 -1.3)" className="m-crenel" />
    </g>
  );
}

/** Each wealth tier: [settlement art, radius]. Drawn back to front. */
const TIERS: Record<number, { art: ReactElement; r: number }> = {
  1: {
    r: 11,
    art: (
      <g>
        {tree(8, -4, 0.8)}
        {house(-4, -2, 0.85, 'b')}
        <ellipse cx={-9} cy={3} rx={1.8} ry={1.4} className="m-hay" />
        {house(4, 1, 0.9, 'a')}
        {house(-1, 5, 0.75, 'a')}
      </g>
    ),
  },
  2: {
    r: 14,
    art: (
      <g>
        {tree(-11, -3, 0.85)}
        {church(1, -4, 0.8, 6)}
        {house(-6, -1, 0.85, 'b', true)}
        {house(8, 0, 0.85, 'a')}
        {house(-2, 5, 0.85, 'a')}
        {house(6, 6, 0.75, 'b')}
        {tree(12, 4, 0.7)}
      </g>
    ),
  },
  3: {
    r: 17,
    art: (
      <g>
        {wallRing(15, 9, false)}
        {house(-7, -4, 0.8, 'b')}
        {church(2, -4, 0.85, 7)}
        {house(-9, 2, 0.85, 'a')}
        {house(1, 3, 0.85, 'a', true)}
        {house(10, 3, 0.8, 'b')}
        {wallRing(15, 9, true)}
        {tower(-15, 1, 0.75, false)}
        {tower(15, 1, 0.75, false)}
        {tower(0, 9.5, 0.85, true)}
      </g>
    ),
  },
  4: {
    r: 20,
    art: (
      <g>
        {wallRing(18, 10.5, false)}
        {tower(0, -10, 0.75, true)}
        {house(-9, -5, 0.85, 'b')}
        {house(9, -5, 0.85, 'a')}
        {church(-3, -2, 0.95, 10)}
        {house(-12, 2, 0.85, 'a')}
        {house(11, 2, 0.9, 'b', true)}
        {house(-4, 5, 0.85, 'a')}
        {house(5, 6, 0.85, 'c')}
        {wallRing(18, 10.5, true)}
        {tower(-18, 0.5, 0.85, true)}
        {tower(18, 0.5, 0.85, true)}
        {tower(-9, 9.5, 0.8, false)}
        {tower(9, 9.5, 0.8, false)}
      </g>
    ),
  },
  5: {
    r: 24,
    art: (
      <g>
        {wallRing(22, 12.5, false)}
        {tower(-11, -11, 0.8, true)}
        {tower(11, -11, 0.8, true)}
        {house(-15, -4, 0.85, 'b')}
        {house(-6, -7, 0.85, 'a', true)}
        {church(3, -5, 1.15, 14, true)}
        {house(14, -4, 0.85, 'a')}
        {house(-12, 3, 0.9, 'a', true)}
        {house(-2, 3, 0.9, 'c')}
        {house(13, 3, 0.9, 'b', true)}
        {house(-7, 8, 0.85, 'a')}
        {house(6, 8, 0.85, 'b')}
        {wallRing(22, 12.5, true)}
        {tower(-22, 0.5, 0.95, true)}
        {tower(22, 0.5, 0.95, true)}
        {tower(-12, 11.5, 0.85, false)}
        {tower(12, 11.5, 0.85, false)}
        <g key="gate" transform="translate(0 13)">
          <path d="M-4.4 0.6V-7H4.4V0.6Z" className="m-stone m-line" />
          <path d="M-1.6 0.6V-3.2A1.6 1.6 0 0 1 1.6 -3.2V0.6Z" className="m-door" />
          <path d="M-5 -6.6V-9H-3.4V-8H-1.6V-9H0V-8H1.6V-9H3.4V-8H5V-6.6Z" className="m-stone m-line" />
        </g>
      </g>
    ),
  },
};

/** A port's quay and a moored boat, on the side facing open water. */
function Quay({ facing, r }: { facing: Pt; r: number }) {
  const ang = (Math.atan2(facing[1], facing[0]) * 180) / Math.PI;
  const bx = facing[0] * (r + 9), by = facing[1] * (r + 9);
  return (
    <g>
      <g transform={`rotate(${ang})`}>
        <path d={`M${r - 6} -1.8H${r + 7}V1.8H${r - 6}Z`} className="m-quay" />
        <circle cx={r + 6} cy={-2.4} r={0.7} className="m-hull" />
        <circle cx={r + 6} cy={2.4} r={0.7} className="m-hull" />
      </g>
      <g transform={`translate(${bx + (facing[1] > 0.3 ? 4 : 0)} ${by + 2})`}>
        <path d="M-5 -1H5L3.6 1.8H-3.6Z" className="m-hull" />
        <path d="M0 -1V-9.5" className="m-mast" />
        <path d="M0.4 -9L4.4 -2.4H0.4Z" className="m-cloth" />
      </g>
    </g>
  );
}

const CitySprite = memo(function CitySprite({ id, wealth }: { id: string; wealth: number }) {
  const tier = TIERS[Math.min(5, Math.max(1, wealth))];
  const facing = PORT_FACING[id];
  return (
    <g className="map-sprite" pointerEvents="none">
      {facing && <Quay facing={facing} r={tier.r} />}
      {tier.art}
    </g>
  );
});

function Banners({ r, agency, bank, workshop }: { r: number; agency: boolean; bank: boolean; workshop: boolean }) {
  const flags: { kind: string; title: string }[] = [];
  if (agency) flags.push({ kind: 'agency', title: 'Your agency' });
  if (bank) flags.push({ kind: 'bank', title: 'Your bank' });
  if (workshop) flags.push({ kind: 'workshop', title: 'Your workshop' });
  return (
    <g>
      {flags.map((f, i) => {
        const x = r * 0.55 + i * 7.5, y = -r * 0.45 - (i % 2) * 2;
        return (
          <g key={f.kind} transform={`translate(${x} ${y})`}>
            <title>{f.title}</title>
            <ellipse cx={1.6} cy={0.4} rx={2.4} ry={0.8} className="m-shadow" />
            <path d="M0 0.5V-17" className="map-pole-edge" />
            <path d="M0 0.5V-17" className="map-pole" />
            <circle cy={-17.6} r={1.1} className="map-finial" />
            <g className="map-flag">
              {f.kind === 'agency' && (
                <>
                  <path className="map-flag-cloth" d="M0.5 -16.6H9.6L7.2 -13.6L9.6 -10.6H0.5Z" />
                  <path className="map-flag-shade" d="M5.4 -16.6H9.6L7.2 -13.6L9.6 -10.6H5.4Q6.2 -13.6 5.4 -16.6Z" />
                  <path className="map-flag-mark" d="M3 -15.2V-12M1.6 -13.6H4.4" />
                </>
              )}
              {f.kind === 'bank' && (
                <>
                  <path className="map-flag-cloth" d="M0.5 -16.6H9V-9.4L4.7 -7.6L0.5 -9.4Z" />
                  <path className="map-flag-shade" d="M6 -16.6H9V-9.4L6.4 -8.3Q6.8 -12.6 6 -16.6Z" />
                  <circle cx={4.7} cy={-12.6} r={2} className="map-flag-coin" />
                </>
              )}
              {f.kind === 'workshop' && (
                <>
                  <path className="map-flag-cloth" d="M0.5 -16.6L10.4 -13.4L0.5 -10.2Z" />
                  <path className="map-flag-shade" d="M6 -15L10.4 -13.4L6 -11.8Q6.6 -13.4 6 -15Z" />
                  <path className="map-flag-mark" d="M2.2 -14.8L4.6 -12.2M2 -12.4L4.4 -15" />
                </>
              )}
            </g>
          </g>
        );
      })}
    </g>
  );
}

// ---------------------------------------------------------------------------------------------
// Units, in sprite units, facing right (mirrored when heading west); feet or waterline at y = 0
// ---------------------------------------------------------------------------------------------

/*
 * Drawn in the towns' hand: a thin warm ink line, light from the upper left (a darker flat shade on
 * the right and underneath, a pale highlight stroke on the left), a soft shadow cast down and to the
 * right. The house's colour is the biggest thing on each: the sail, the packs, the banner and the
 * men's coats, the rider's saddle cloth. House colours are shaded by laying a translucent shade
 * (`u-shade`) or highlight (`u-hi`) over them, so five houses need no fifteen tokens.
 *
 * Two levels of detail (`lod`): full art from about two thirds size, and below that a bold silhouette
 * with the same house colour and no small parts, which would only blur. What moves is marked by class
 * (`u-bob`, `u-wake`, `u-legs-a`/`-b`, `u-oars`, `u-flag`) and posed by map.css from the live map's
 * beat (`useUnitBeat`), mostly only on a unit that is on the road (`is-moving` on its group), so the
 * memoised art never changes as it travels.
 */

const HOUSE_FILL: Record<HouseId, string> = {
  player: 'var(--map-house-player)',
  stpol: 'var(--map-house-stpol)',
  doria: 'var(--map-house-doria)',
  vatachino: 'var(--map-house-vatachino)',
  medici: 'var(--map-house-medici)',
};

type Lod = 'hi' | 'lo';

/** A mule with its packs, feet at (x, 0). */
function mule(x: number, fill: string, key: string, lod: Lod, phase: 'a' | 'b') {
  const other = phase === 'a' ? 'b' : 'a';
  return (
    <g key={key} transform={`translate(${x} 0)`}>
      <path d="M-3 -2.8L-3.5 0.2M2.9 -2.8L3.4 0.2" className={`u-leg u-legs-${phase}`} />
      <path d="M-1.9 -2.8L-1.5 0.2M4 -3L3.8 0.2" className={`u-leg u-legs-${other}`} />
      <path d="M-4.8 -4.6Q-4.9 -2.3 -3 -2.2H3.3Q5 -2.4 4.8 -4.8Q4.1 -6.7 0 -6.5Q-4.3 -6.7 -4.8 -4.6Z" className="u-mule u-line" />
      <path d="M-4.6 -3.5Q0 -1.7 4.6 -3.7Q4.3 -2.4 3.3 -2.2H-3Q-4.3 -2.4 -4.6 -3.5Z" className="u-mule-shade" />
      <path d="M3.4 -5.7L5.6 -9Q6.4 -9.8 7.3 -9.2L8.8 -6.9Q9 -6 8.1 -5.9L6.5 -6.7L5.1 -4.3Z" className="u-mule u-line" />
      <path d="M5.7 -9L5.3 -11.6L6.5 -9.4L6.8 -11.5L7.2 -9.3" className="u-mule u-line" />
      <path d="M-4.7 -5.2Q-6.1 -4.2 -5.7 -2.4" className="u-tail" />
      {lod === 'hi' && <path d="M-3.4 -5.6Q-1.4 -6.4 1.6 -6.2" className="u-hi-line" />}
      <path d="M-4.3 -6.6Q-4.5 -9.4 -2.4 -9.6H2.4Q4.3 -9.4 4.1 -6.6L3.7 -3.6Q0 -2.8 -3.9 -3.6Z" fill={fill} className="u-line" />
      <path d="M1.3 -9.6H2.4Q4.3 -9.4 4.1 -6.6L3.7 -3.6Q2.5 -3.3 1.2 -3.2Q2 -6.4 1.3 -9.6Z" className="u-shade" />
      {lod === 'hi' && (
        <>
          <path d="M-3.2 -8.6Q-3.6 -6.6 -3 -4.6" className="u-hi-line" />
          <path d="M-0.5 -9.5Q-0.8 -6.4 -0.4 -3.1M-4.2 -6.9Q0 -6.1 4 -6.9" className="u-rope" />
          <path d="M-3.1 -9.5Q-3.5 -11.8 -1 -11.8H1.4Q3.7 -11.8 3.1 -9.5Z" className="u-bale u-line" />
        </>
      )}
    </g>
  );
}

/** The drover walking ahead with his staff, feet at (x, 0). */
function drover(x: number) {
  return (
    <g transform={`translate(${x} 0)`}>
      <path d="M-0.6 -4L-1.3 0.1" className="u-leg u-legs-a" />
      <path d="M0.7 -4L1.3 0.1" className="u-leg u-legs-b" />
      <path d="M2.6 0.2L3.4 -10.6" className="u-staff" />
      <path d="M-1.9 -8Q-2.3 -5.2 -2.1 -3.6H2Q2.2 -5.2 1.8 -8Q0 -8.9 -1.9 -8Z" className="u-tunic u-line" />
      <path d="M0.6 -8.5Q2.2 -7.8 2 -3.6H0.8Q1.4 -6 0.6 -8.5Z" className="u-shade" />
      <path d="M1.5 -7.2L2.9 -6.3" className="u-staff" />
      <circle cy={-9.7} r={1.45} className="u-skin u-line" />
      <path d="M-2.5 -10.2H2.5M-1.4 -10.3Q-1.3 -12.2 0 -12.2Q1.3 -12.2 1.4 -10.3" className="u-hat u-line" />
    </g>
  );
}

/** One of a company's men marching right, feet at (x, y): kettle hat, house-coloured coat, a pike. */
function soldier(x: number, y: number, fill: string, phase: 'a' | 'b', pike: boolean) {
  const other = phase === 'a' ? 'b' : 'a';
  return (
    <g transform={`translate(${x} ${y})`}>
      {pike && (
        <>
          <path d="M2 -2.6L-1.6 -25" className="u-pike" />
          <path d="M-1.6 -25L-2.3 -27.6L-0.9 -25.2Z" className="u-steel u-line" />
        </>
      )}
      <path d="M-0.7 -4L-1.5 0.1" className={`u-leg u-legs-${phase}`} />
      <path d="M0.8 -4L1.5 0.1" className={`u-leg u-legs-${other}`} />
      <path d="M-2.3 -8.6Q-2.8 -5.2 -2.5 -3.4H2.5Q2.8 -5.2 2.3 -8.6Q0 -9.6 -2.3 -8.6Z" fill={fill} className="u-line" />
      <path d="M0.7 -9.1Q2.5 -8.6 2.5 -3.4H1Q1.6 -6.3 0.7 -9.1Z" className="u-shade" />
      <path d="M-2.4 -5.6H2.6" className="u-belt" />
      <circle cy={-10.3} r={1.45} className="u-skin u-line" />
      <path d="M-2.9 -10.6H2.9L2.2 -11.1Q1.6 -13.2 0 -13.2Q-1.6 -13.2 -2.2 -11.1Z" className="u-steel u-line" />
      <path d="M-1.2 -11.6Q-0.9 -12.5 0 -12.6" className="u-hi-line" />
    </g>
  );
}

/** A unit's picture; memoised, since it changes only with its kind, house, detail and boat. */
const UnitArt = memo(function UnitArt({ kind, fill, lod, afloat }: { kind: Unit['kind']; fill: string; lod: Lod; afloat: boolean }) {
  const hi = lod === 'hi';
  if (hi) return <UnitBody kind={kind} fill={fill} hi afloat={afloat} />;
  // Zoomed out, a disc of the house's colour under the silhouette, so whose it is still shows when
  // the sail or the coats are a few pixels across.
  return (
    <g>
      <ellipse cx={0.5} cy={0.8} rx={kind === 'galley' ? 15 : 12} ry={4.6} fill={fill} className="u-tag" />
      <UnitBody kind={kind} fill={fill} hi={false} afloat={afloat} />
    </g>
  );
});

function UnitBody({ kind, fill, hi, afloat }: { kind: Unit['kind']; fill: string; hi: boolean; afloat: boolean }) {
  const lod: Lod = hi ? 'hi' : 'lo';
  switch (kind) {
    case 'cog':
      return (
        <g>
          <ellipse cx={1} cy={1.6} rx={13} ry={2.8} className="u-water-shadow" />
          <path d="M-11.5 2Q-16.5 1.2 -21.5 2.8M-10 3.4Q-14.5 4.8 -19.5 4.6M11.6 0.6Q14.2 0.8 15.2 2.4" className="u-wake" />
          <g className="u-bob">
            {hi && <path d="M0 -23.8L11.8 -5.8M0 -23.8L-11.4 -8.4M0 -20.8L-11.4 -8.4" className="u-rig" />}
            <path d="M-0.6 -24.4H0.6V-4H-0.6Z" className="u-wood u-line" />
            <path d="M-11 -4.6L11.6 -5.4Q11.2 0.4 6.6 2.4Q0 3.6 -7.6 2.4Q-10.7 0.6 -11 -4.6Z" className="u-hull u-line" />
            <path d="M-10.4 -0.8Q0 1 10.6 -1.2Q9.2 1.6 6.6 2.4Q0 3.6 -7.6 2.4Q-9.8 1 -10.4 -0.8Z" className="u-hull-shade" />
            {hi && <path d="M-10.4 -3.8Q0 -3 10.9 -4.5M-10.4 -2.2Q0 -1.2 11 -2.8" className="u-plank" />}
            <path d="M-11.8 -4.5V-8.9H-4.6V-4.7Z" className="u-castle u-line" />
            <path d="M-7 -8.9H-4.6V-4.7H-7Z" className="u-castle-shade" />
            <path d="M-12.3 -8.9H-4.1" className="u-rail" />
            <path d="M7.2 -5.1V-7.4H11.9L12.4 -5.3Z" className="u-castle u-line" />
            {hi && <path d="M-10.4 -8.9V-10.4M-8.2 -8.9V-10.4M-6 -8.9V-10.4" className="u-rail" />}
            <path d="M-7.6 -21.2H7.6" className="u-yard" />
            <path d="M-6.9 -20.8Q0 -19.4 6.9 -20.8Q8.6 -13.9 7.1 -7.8Q0 -6.4 -7.1 -7.8Q-8.4 -13.9 -6.9 -20.8Z" fill={fill} className="u-line" />
            <path d="M3.3 -20.3Q5.4 -20.5 6.9 -20.8Q8.6 -13.9 7.1 -7.8Q5.2 -7.3 3.3 -7.2Q4.6 -13.8 3.3 -20.3Z" className="u-shade" />
            {hi && (
              <>
                <path d="M-6.7 -16.3Q0 -15 7.4 -16.3M-7.1 -11.9Q0 -10.6 7.6 -11.9" className="u-seam" />
                <path d="M-5.5 -18.8Q-6.3 -14.2 -5.5 -9.6" className="u-hi-line" />
                <path d="M0 -24.4L6.8 -23.1L0 -21.8Z" fill={fill} className="u-flag u-line" />
              </>
            )}
          </g>
        </g>
      );
    case 'galley':
      return (
        <g>
          <ellipse cx={1} cy={1.6} rx={18} ry={2.8} className="u-water-shadow" />
          <path d="M-16.5 1.8Q-21 1 -25 2.4M-15 3.2Q-19.5 4.6 -23.5 4.4M18.4 -0.4Q20.6 0 21.4 1.6" className="u-wake" />
          <g className="u-bob">
            <g className="u-oars">
              <path d={hi ? 'M-10 -1.4L-14.2 4.6M-6 -1.2L-8.6 5M-2 -1L-3 5.2M2 -1L2.6 5.2M6 -1.2L8 5' : 'M-10 -1.4L-13.6 4.4M-3 -1L-4 5M4 -1L5.4 5'} className="u-oar" />
              {hi && <path d="M-14.2 4.6L-14.8 5.5M-8.6 5L-9 5.9M-3 5.2L-3.1 6.1M2.6 5.2L2.8 6.1M8 5L8.5 5.9" className="u-blade" />}
            </g>
            <path d="M2.1 -3.4L3.4 -17.6" className="u-mast-line" />
            <path d="M-16.4 -3.5H12.6L18.8 -5.6L17.6 -3L14 0.6Q0 1.8 -13.4 0.6Q-16.2 -1 -16.4 -3.5Z" className="u-hull u-line" />
            <path d="M-15.6 -1.2Q0 -0.2 15.6 -1.6L14 0.6Q0 1.8 -13.4 0.6Q-15.2 -0.2 -15.6 -1.2Z" className="u-hull-shade" />
            <path d="M-15.4 -2.4H14.4" stroke={fill} className="u-stripe" />
            <path d="M14.4 -1.8L20 -1L14.2 -0.2" className="u-hull u-line" />
            <path d="M-16.4 -3.5Q-18.9 -5 -18.3 -8.6" className="u-stern" />
            {hi && <path d="M-15.2 -3.5V-6.8H-9.2V-3.5M-15.8 -6.8Q-12.2 -7.8 -8.6 -6.8" className="u-awning u-line" />}
            <path d="M-9.6 -4.4L12.6 -21.6" className="u-yard" />
            <path d="M-9 -4.8L12 -21Q9.6 -12 7.2 -4.7Z" fill={fill} className="u-line" />
            <path d="M8.4 -17.8L12 -21Q9.6 -12 7.2 -4.7H5.4Q8.2 -11 8.4 -17.8Z" className="u-shade" />
            {hi && (
              <>
                <path d="M-6.4 -6.8L7.6 -17.6" className="u-hi-line" />
                <path d="M12.6 -21.6L18.6 -21.8L13.4 -19.6Z" fill={fill} className="u-flag u-line" />
              </>
            )}
          </g>
        </g>
      );
    case 'mule':
      return (
        <g>
          {afloat && <Skiff w={15} />}
          <g transform={afloat ? 'translate(0 -2.4)' : undefined}>
            {mule(-8, fill, 'm1', lod, 'a')}
            {mule(2, fill, 'm2', lod, 'b')}
            {hi && drover(12.6)}
          </g>
        </g>
      );
    case 'company':
      return (
        <g>
          {afloat && <Skiff w={13} />}
          <g transform={afloat ? 'translate(0 -2.4)' : undefined}>
            {hi && soldier(-6.4, -1.4, fill, 'b', true)}
            <path d="M0.9 -3.6V-28.4" className="u-pole" />
            <path d="M1.3 -28H13.2L10 -24.5L13.2 -21H1.3Z" fill={fill} className="u-flag u-line" />
            {hi ? (
              <>
                <path d="M6.6 -21.5V-27.5" className="u-flag-shade" />
                <path d="M4.4 -26V-23M2.9 -24.5H5.9" className="u-mark" />
                <circle cx={0.9} cy={-29} r={0.9} className="u-finial u-line" />
              </>
            ) : (
              <path d="M-6.4 -1L-9.4 -22M6.6 0.6L3.4 -20" className="u-pike" />
            )}
            {soldier(0, 0, fill, 'a', hi)}
            {hi && soldier(6.4, 1, fill, 'b', true)}
          </g>
        </g>
      );
    default:
      // An agent: a rider in a travelling cloak, the house's colours on the saddle cloth and a badge.
      return (
        <g>
          {afloat && <Skiff w={13} />}
          <g transform={afloat ? 'translate(0 -2.4)' : undefined}>
            <path d="M-4.6 -3.8L-5.6 0.1M2.6 -3.8L1.8 0.1" className={`u-leg u-legs-a`} />
            <path d="M-3 -3.8L-2.4 0.1M4.2 -3.8L5.1 0.1" className={`u-leg u-legs-b`} />
            <path d="M-6 -7.4Q-8.6 -6 -7.8 -2.4" className="u-tail" />
            <path d="M-6.2 -6.8Q-6.8 -3.8 -4.7 -3.5H4Q5.8 -3.7 5.6 -6.8Q4.8 -8.8 0 -8.6Q-5.6 -8.8 -6.2 -6.8Z" className="u-horse u-line" />
            <path d="M4.2 -7.8L7 -12Q7.8 -13 8.8 -12.2L10.6 -9.4Q10.8 -8.4 9.8 -8.4L8 -9.4L6.2 -6Z" className="u-horse u-line" />
            <path d="M-5.8 -5Q0 -3 5.4 -5.2Q5.4 -3.8 4 -3.5H-4.7Q-5.9 -3.8 -5.8 -5Z" className="u-horse-shade" />
            <path d="M7 -12L4.6 -8.6" className="u-mane" />
            <path d="M-4.8 -8.6H2.8L3.6 -3.4Q-1 -2.4 -5.2 -3.4Z" fill={fill} className="u-line" />
            <path d="M0.6 -8.6H2.8L3.6 -3.4Q2 -3.1 1.2 -3.1Z" className="u-shade" />
            {hi && <circle cx={-1.3} cy={-5.9} r={1.35} className="u-badge u-line" />}
            <path d="M-1.6 -15.6Q-5.8 -12.6 -6.8 -8.4L-2.6 -8.6Z" className="u-cloak u-line" />
            <path d="M-2.8 -8.6Q-3.8 -12.2 -1.6 -15.6H1Q2.7 -12.4 2.1 -8.6Z" className="u-cloak u-line" />
            {hi && <path d="M-1.7 -14.4Q-2.8 -12 -2.1 -9.6" className="u-hi-line" />}
            <circle cx={0.9} cy={-12.6} r={1.5} fill={fill} className="u-line" />
            <circle cx={0} cy={-16.8} r={1.5} className="u-skin u-line" />
            <path d="M-1.9 -16.2Q-2.2 -19.4 0 -19.4Q1.8 -19.2 1.5 -17.2Q0.3 -18.2 -0.8 -17.6Z" className="u-cloak u-line" />
          </g>
        </g>
      );
  }
}

/** A plain boat under a land unit taking passage by sea. */
function Skiff({ w }: { w: number }) {
  return (
    <g>
      <ellipse cx={1} cy={1.6} rx={w + 1} ry={2.6} className="u-water-shadow" />
      <path d={`M${-w - 1} 2Q${-w - 5} 1.4 ${-w - 9} 2.8`} className="u-wake" />
      <path d={`M${-w} -2.6H${w}Q${w - 1} 1.2 ${w - 4} 1.8H${-w + 3}Q${-w + 0.6} 1 ${-w} -2.6Z`} className="u-hull u-line" />
      <path d={`M${-w + 0.6} -0.4H${w - 0.8}Q${w - 1.6} 1.2 ${w - 4} 1.8H${-w + 3}Q${-w + 1} 1 ${-w + 0.6} -0.4Z`} className="u-hull-shade" />
    </g>
  );
}

/** Under this size on screen (sprite units to pixels) a unit is drawn as its plain silhouette. */
const LOD_HI = 0.72;
/**
 * Ships are drawn smaller than their art: a cog or a galley at the size of a train stood taller than
 * a walled town. Trains, companies and agents keep their size.
 */
const SHIP_SCALE = 0.72;
/**
 * Units never shrink below this sprite scale, though the towns do: zoomed right out a ship was a speck
 * whose house colour could not be told. Positions round a town allow for the difference.
 */
const UNIT_MIN_SCALE = 0.7;

/** A unit's size against the towns': the player's larger, ships smaller. */
function unitSize(u: Unit): number {
  return (u.owner === 'player' ? 1.3 : 0.95) * (UNIT[u.kind].medium === 'sea' ? SHIP_SCALE : 1);
}

/** The stretch of lane either side of a unit, in sheet units, that gives its heading. */
const HEADING_SPAN = 6;
/** The most a ship heels, in degrees, sailing straight up or down the sheet. */
const SHIP_TILT = 7;

/** A unit's hit circle, in sprite units before its own size: radius, and its centre above the feet. */
const UNIT_HIT_R = 14;
const UNIT_HIT_CITY_R = 10;
const UNIT_HIT_Y = -6;
/** The city's hit circle is its tier radius plus this. */
const CITY_HIT_PAD = 6;

const tierR = (city: string) => TIERS[Math.min(5, Math.max(1, CITY[city]?.wealth ?? 1))].r;

/** The most of a lane, at each end, that a unit on the road skips to clear the town (drawnT). */
const DRAWN_END_MAX = 0.36;
/**
 * Where along its lane a unit on the road is drawn (0 to 1). The lanes run from town centre to town
 * centre, so a unit setting out or arriving stood on the town itself, and every departure piled on its
 * houses; it is drawn instead from the edge of one town to the edge of the next (at most DRAWN_END_MAX
 * of the lane each end), with half a unit's width to spare. `q` and `qu` are sheet units per sprite
 * unit for the towns and the units, so their drawn sizes.
 */
function drawnT(u: Unit, frac: number, q: number, qu: number): number {
  const [lo, hi] = drawnEnds(u, q, qu);
  return lo + legT(u, frac) * (hi - lo);
}
/** The first and last places (0 to 1) along its lane where drawnT puts a unit on the road. */
function drawnEnds(u: Unit, q: number, qu: number): [number, number] {
  const lane = legLane(u);
  if (lane.len <= 0 || !u.from || !u.to) return [0, 1];
  const half = 12 * unitSize(u) * qu;
  const m0 = Math.min(DRAWN_END_MAX * lane.len, tierR(u.from) * q + half);
  const m1 = Math.min(DRAWN_END_MAX * lane.len, tierR(u.to) * q + half);
  return [m0 / lane.len, 1 - m1 / lane.len];
}

/**
 * Units on one stretch of road: each keeps CONVOY_KEEP screen pixels to its own right, so two passing
 * each other do not merge, and units within CONVOY_GAP of each other along it are spread CONVOY_STEP
 * apart across it and CONVOY_TRAIL apart along it, so a convoy reads as several units (the last three
 * in sprite units: pixels at the default zoom, more zoomed in).
 */
const CONVOY_KEEP = 3;
const CONVOY_GAP = 22;
const CONVOY_STEP = 7;
const CONVOY_TRAIL = 12;

// ---------------------------------------------------------------------------------------------
// Crowds: who stands where round a city, and what is folded into its stack
// ---------------------------------------------------------------------------------------------

/*
 * A busy city (Bruges, Venice, Milan late in the game) can have a dozen units of five houses standing
 * in it. Drawn round it on fixed fans they piled on each other, on the town and on its name, and none
 * could be picked. Instead, laid out in screen pixels whenever who stands where, the zoom or the
 * selection changes (never per frame):
 *   - each city shows a few units at most (CROWD_CAP: more zoomed in, none of the rivals' zoomed right
 *     out, where they would be a heap of discs); the player's units and the selected one always show,
 *     because the guided tour rings and clicks them on the map by id and the screen pans to them. The
 *     rest fold into one stack per city, a parchment badge with a pip per house and a count, laid out
 *     first so it sits nearest, which opens a list of everyone there;
 *   - each shown unit takes the nearest free slot on rings round the town: a slot is free when the
 *     unit's feet (or a ship's waterline) are on its own ground (the build's ground map: dry land, or
 *     open sea for a ship, so none sits on the bank of a narrow harbour such as London's) and its drawn
 *     box touches no other unit's or stack's, no town's houses, no town's click ring, no town's gates
 *     (where its roads and lanes leave it, and a unit setting out is drawn) and no name's place
 *     (placeNames without a view). Rings are measured in screen pixels, so the spacing holds at every
 *     zoom. A player's unit that finds no free slot takes the nearest slot on its ground regardless; a
 *     rival's folds, and its city is laid out again with the stack first.
 * The names on screen are placed after, round what was placed here.
 */

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxHit = (a: Box, b: Box, pad = 0) => a.x0 < b.x1 + pad && a.x1 + pad > b.x0 && a.y0 < b.y1 + pad && a.y1 + pad > b.y0;

/** What each unit's art covers, in sprite units about its feet, facing right, at size 1. */
const ART_BOX: Record<Unit['kind'], [number, number, number, number]> = {
  mule: [-14, -13, 16, 4],
  company: [-10, -29, 14, 4],
  agent: [-9, -20, 11, 4],
  cog: [-13, -25, 13, 5],
  galley: [-20, -22, 21, 6],
};

/** A unit's screen pixels per sprite unit (`s`, its group's scale), and its art's (`f`: silhouettes of land units are a fifth larger). */
function artScale(u: Unit, unitScale: number): { s: number; f: number; lo: boolean } {
  const s = unitScale * unitSize(u);
  const lo = s < LOD_HI;
  return { s, lo, f: lo && UNIT[u.kind].medium !== 'sea' ? s * 1.2 : s };
}

/** Most units drawn round one city: zoomed in (from CROWD_NEAR), and at the usual zooms. */
const CROWD_CAP = { near: 8, usual: 5 };
/** The sprite scale from which a city shows CROWD_CAP.near. */
const CROWD_NEAR = 1.9;
/** Least gap between two units' boxes, in screen pixels. */
const CROWD_GAP = 2;
/** Rings round a town: how many, and how far apart in screen pixels. */
const RINGS = 16;
const RING_STEP = 7;
const RING_DIRS = 24;
/** The stack marker's height in screen pixels; its hit area on a touch screen. */
const STACK_H = 18;
const STACK_TOUCH = 40;

const HOUSE_ORDER: HouseId[] = ['player', 'stpol', 'doria', 'vatachino', 'medici'];
const KIND_ORDER: Unit['kind'][] = ['galley', 'cog', 'mule', 'company', 'agent'];

/** A banner's width in its own pixels (before the narrow map's scale). */
const labelWidth = (id: string) => Math.round(CITY[id].name.length * 7.4 + 16);

/** Whether a city's name shows at this zoom: the selected city's always does; fewer on a narrow map. */
function labelShown(wealth: number, id: string, zoomPx: number, narrow: boolean, selectedId: string | undefined): boolean {
  return selectedId === id || (narrow
    ? zoomPx >= 3.4 || (zoomPx >= 2.6 && wealth >= 3) || (zoomPx >= 1.8 && wealth >= 4) || (zoomPx >= 1 && wealth >= 5)
    : zoomPx >= 2.4 || (zoomPx >= 1.3 && wealth >= 3) || wealth >= 5);
}

/** A name banner's box in screen pixels, its middle moved (dx, dy) from the town. */
function labelBoxAt(id: string, zoomPx: number, lab: number, dx: number, dy: number): Box {
  const [x, y] = POS[id] ?? [0, 0];
  const sx = x * zoomPx, sy = y * zoomPx;
  const hw = (labelWidth(id) / 2 + 9) * lab;
  return { x0: sx + dx - hw, x1: sx + dx + hw, y0: sy + dy - 10 * lab, y1: sy + dy + 13 * lab };
}

/** Where a banner would rather be: below its town, then above it. */
const labelAnchors = (id: string, spriteScale: number, lab: number): [number, number][] => {
  const r = tierR(id) * spriteScale;
  return [[0, r * 0.6 + 14 * lab], [0, -r * 1.05 - 12 * lab]];
};

/**
 * Names on banners: the most important first, each beside its own town where it covers no other name,
 * no other town and nothing in `avoid`, and (given the visible map, `view`) inside it. A banner that
 * cannot find such a place within one and a half banner heights of its anchor (below its town, or
 * above it) is left out at this zoom; the selected city's always shows. On a narrow map banners are
 * smaller and fewer. In screen pixels: sheet units times zoomPx. Without a view it gives where each
 * name would rather be at this zoom, which the crowds keep clear of.
 */
function placeNames(o: {
  zoomPx: number; spriteScale: number; lab: number; narrow: boolean; selectedId: string | undefined;
  view: Box | null; avoid: Box[];
}): { id: string; x: number; y: number; dx: number; dy: number; w: number }[] {
  const { zoomPx, spriteScale, lab, view } = o;
  const order = [...CITIES].sort((a, b) =>
    Number(o.selectedId === b.id) - Number(o.selectedId === a.id) || b.wealth - a.wealth || (a.id < b.id ? -1 : 1));
  const EDGE = 6;
  const towns: { id: string; b: Box }[] = CITIES.map(c => {
    const [x, y] = POS[c.id];
    const r = tierR(c.id) * spriteScale;
    return { id: c.id, b: { x0: x * zoomPx - r * 0.85, x1: x * zoomPx + r * 0.85, y0: y * zoomPx - r * 0.9, y1: y * zoomPx + r * 0.55 } };
  });
  const placedBoxes: Box[] = [];
  const out: { id: string; x: number; y: number; dx: number; dy: number; w: number }[] = [];
  const h = 20 * lab;
  const cap = 1.5 * h;
  const nudges: [number, number][] = [[0, 0], [0, 0.75], [0.75, 0], [-0.75, 0], [0.75, 0.6], [-0.75, 0.6], [0, 1.5], [1.5, 0], [-1.5, 0], [1.1, 1.1], [-1.1, 1.1]];
  for (const c of order) {
    if (!labelShown(c.wealth, c.id, zoomPx, o.narrow, o.selectedId)) continue;
    const selected = o.selectedId === c.id;
    const [x, y] = POS[c.id];
    const sx = x * zoomPx, sy = y * zoomPx;
    // Far outside the visible map: nothing to place.
    if (view && !selected && (sx < view.x0 - 60 || sx > view.x1 + 60 || sy < view.y0 - 60 || sy > view.y1 + 60)) continue;
    const anchors = labelAnchors(c.id, spriteScale, lab);
    const boxAt = (dx: number, dy: number): Box => labelBoxAt(c.id, zoomPx, lab, dx, dy);
    /** Moved inside the visible map, or null if that takes it too far from where it belongs. */
    const inside = (dx: number, dy: number, limit: number): [number, number] | null => {
      if (!view) return [dx, dy];
      const b = boxAt(dx, dy);
      const mx = b.x0 < view.x0 + EDGE ? view.x0 + EDGE - b.x0 : b.x1 > view.x1 - EDGE ? view.x1 - EDGE - b.x1 : 0;
      const my = b.y0 < view.y0 + EDGE ? view.y0 + EDGE - b.y0 : b.y1 > view.y1 - EDGE ? view.y1 - EDGE - b.y1 : 0;
      return Math.hypot(mx, my) <= limit ? [dx + mx, dy + my] : null;
    };
    let at: [number, number] | null = null;
    search: for (const [ax, ay] of anchors) {
      for (const [nx, ny] of nudges) {
        if (Math.hypot(nx, ny) * h > cap + 0.01) continue;
        const moved = inside(ax + nx * h, ay + ny * h, cap);
        if (!moved) continue;
        const b = boxAt(moved[0], moved[1]);
        if (placedBoxes.some(p => boxHit(b, p))) continue;
        if (towns.some(t => t.id !== c.id && boxHit(b, t.b))) continue;
        if (o.avoid.some(p => boxHit(b, p))) continue;
        at = moved;
        break search;
      }
    }
    if (!at && selected) at = inside(anchors[0][0], anchors[0][1], 3 * h) ?? anchors[0];
    if (!at) continue;
    placedBoxes.push(boxAt(at[0], at[1]));
    out.push({ id: c.id, x, y, dx: at[0], dy: at[1], w: labelWidth(c.id) });
  }
  return out;
}

interface CrowdSlot {
  u: Unit;
  /** Sheet units. */
  x: number;
  y: number;
  flip: boolean;
  inCity: true;
}

/** The units folded away at one city, drawn as one badge. */
interface Stack {
  city: string;
  /** The badge's middle, in sheet units; its size in screen pixels. */
  x: number;
  y: number;
  w: number;
  ids: string[];
  houses: { owner: HouseId; n: number }[];
  /** How many of the city's units are drawn round it besides. */
  shown: number;
}

function layoutCrowds(units: Unit[], o: {
  zoomPx: number;
  spriteScale: number;
  unitScale: number;
  selected: string | null;
  /** Where every name that shows at this zoom would rather be, in screen pixels. */
  names: Box[];
}): { slots: CrowdSlot[]; stacks: Stack[]; boxes: Box[] } {
  const { zoomPx, spriteScale, unitScale } = o;
  const byCity = new Map<string, Unit[]>();
  for (const u of units) {
    if (!u.at) continue;
    const l = byCity.get(u.at);
    if (l) l.push(u);
    else byCity.set(u.at, [u]);
  }
  const slots: CrowdSlot[] = [];
  const stacks: Stack[] = [];
  const boxes: Box[] = [];
  if (!byCity.size) return { slots, stacks, boxes };
  const must = (u: Unit) => u.owner === 'player' || u.id === o.selected;
  // Every town's houses and click ring, in screen pixels.
  const towns = CITIES.map(c => {
    const [x, y] = POS[c.id] ?? [0, 0];
    const r = tierR(c.id) * spriteScale;
    const sx = x * zoomPx, sy = y * zoomPx;
    return { sx, sy, hit: (tierR(c.id) + CITY_HIT_PAD) * spriteScale + 1.5, b: { x0: sx - r * 0.85, x1: sx + r * 0.85, y0: sy - r * 0.9, y1: sy + r * 0.55 } };
  });
  // Every town's gates: where each road and sea lane leaves it, as a unit setting out is drawn there
  // (drawnT), kept clear so the crowd does not block the road and a departing unit is not on top of it.
  const gates: Box[] = [];
  for (const r of ROUTES) {
    const lane = laneOf(r.a, r.b, r.kind);
    for (const [end, from] of [[r.a, true], [r.b, false]] as const) {
      const [ex, ey] = POS[end] ?? [0, 0];
      const out = (tierR(end) * spriteScale + 12 * unitScale) / zoomPx;
      const [gx, gy] = from ? along(lane, Math.min(DRAWN_END_MAX, out / Math.max(1e-6, lane.len))) : along(lane, Math.max(1 - DRAWN_END_MAX, 1 - out / Math.max(1e-6, lane.len)));
      if (Math.hypot(gx - ex, gy - ey) < 1e-6) continue;
      const px = gx * zoomPx, py = gy * zoomPx, hw = 13 * unitScale;
      gates.push({ x0: px - hw, x1: px + hw, y0: py - 20 * unitScale, y1: py + 3 * unitScale });
    }
  }
  // Rivals would be silhouettes on discs: zoomed this far out they all fold.
  const far = unitScale * 0.95 < LOD_HI;
  const cap = far ? 0 : spriteScale >= CROWD_NEAR ? CROWD_CAP.near : CROWD_CAP.usual;
  const playerCount = (l: Unit[]) => l.filter(must).length;
  const order = [...byCity.keys()].sort((a, b) =>
    playerCount(byCity.get(b)!) - playerCount(byCity.get(a)!) || (CITY[b]?.wealth ?? 0) - (CITY[a]?.wealth ?? 0) || (a < b ? -1 : 1));
  for (const city of order) {
    const list = byCity.get(city)!.sort((a, b) =>
      Number(b.id === o.selected) - Number(a.id === o.selected)
      || HOUSE_ORDER.indexOf(a.owner) - HOUSE_ORDER.indexOf(b.owner)
      || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (a.id < b.id ? -1 : 1));
    const [csx, csy] = POS[city] ?? [0, 0];
    const cx = csx * zoomPx, cy = csy * zoomPx;
    const R0 = (tierR(city) + CITY_HIT_PAD) * spriteScale + 4;
    const reach = R0 + RINGS * RING_STEP + 80;
    const near = towns.filter(t => Math.abs(t.sx - cx) < reach && Math.abs(t.sy - cy) < reach);
    const names = o.names.filter(b => b.x1 > cx - reach && b.x0 < cx + reach && b.y1 > cy - reach && b.y0 < cy + reach);
    const doors = gates.filter(b => b.x1 > cx - reach && b.x0 < cx + reach && b.y1 > cy - reach && b.y0 < cy + reach);
    const free = (b: Box, hx: number, hy: number, hr: number) => {
      for (const t of near) if (Math.hypot(hx - t.sx, hy - t.sy) < hr + t.hit || boxHit(b, t.b)) return false;
      for (const n of names) if (boxHit(b, n)) return false;
      for (const g of doors) if (boxHit(b, g)) return false;
      for (const p of boxes) if (boxHit(b, p, CROWD_GAP)) return false;
      return true;
    };
    // Slots on rings, nearest first, gently preferring the sides and above (the name goes below).
    let ring: { x: number; y: number; ang: number; cost: number }[] | null = null;
    const rings = () => {
      if (ring) return ring;
      ring = [];
      for (let i = 0; i < RINGS; i++) {
        const rad = R0 + i * RING_STEP;
        for (let d = 0; d < RING_DIRS; d++) {
          const ang = (d / RING_DIRS) * Math.PI * 2;
          ring.push({ x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad, ang, cost: rad + Math.max(0, Math.sin(ang)) * 8 });
        }
      }
      return ring.sort((p, q) => p.cost - q.cost);
    };
    const place = (u: Unit, force: boolean): boolean => {
      const sea = UNIT[u.kind].medium === 'sea';
      const { s, f } = artScale(u, unitScale);
      const [a, b, c, d] = ART_BOX[u.kind];
      type At = { fx: number; fy: number; flip: boolean; bx: Box };
      let first: At | null = null;
      let found: At | null = null;
      for (const k of rings()) {
        // Facing out from the town; ships float with the waterline on the slot, the rest stand with
        // their box's middle on it.
        const flip = Math.cos(k.ang) < -0.2;
        const x0 = flip ? -c : a, x1 = flip ? -a : c;
        const fx = k.x - ((x0 + x1) / 2) * f;
        const fy = sea ? k.y : k.y - ((b + d) / 2) * f;
        // On its own ground at the middle and both ends of the feet or the hull.
        const want = sea ? 0 : 1;
        const reachX = (sea ? 0.75 : 0.6) * ((x1 - x0) / 2) * f;
        const mx = (fx + ((x0 + x1) / 2) * f) / zoomPx, my = fy / zoomPx;
        if (groundAt(mx, my) !== want || groundAt(mx - reachX / zoomPx, my) !== want || groundAt(mx + reachX / zoomPx, my) !== want) continue;
        const bx = { x0: fx + x0 * f, x1: fx + x1 * f, y0: fy + b * f, y1: fy + d * f };
        first ??= { fx, fy, flip, bx };
        if (free(bx, fx, fy + UNIT_HIT_Y * s, UNIT_HIT_CITY_R * s)) {
          found = { fx, fy, flip, bx };
          break;
        }
      }
      const at = found ?? (force ? first : null);
      if (!at) {
        // Nowhere on its own ground within the rings (never seen): the player's still shows, by the town.
        if (!force) return false;
        const k = rings()[0];
        const fx = k.x, fy = k.y;
        const bx = { x0: fx + a * f, x1: fx + c * f, y0: fy + b * f, y1: fy + d * f };
        boxes.push(bx);
        slots.push({ u, x: fx / zoomPx, y: fy / zoomPx, flip: false, inCity: true });
        return true;
      }
      boxes.push(at.bx);
      slots.push({ u, x: at.fx / zoomPx, y: at.fy / zoomPx, flip: at.flip, inCity: true });
      return true;
    };
    const placeStack = (n: number, houses: number): { x: number; y: number; w: number } => {
      const w = 10 + houses * 9 + String(n).length * 7 + (n > 0 ? 7 : 0);
      let first: { x: number; y: number; bx: Box } | null = null;
      for (const k of rings()) {
        const bx = { x0: k.x - w / 2, x1: k.x + w / 2, y0: k.y - STACK_H / 2, y1: k.y + STACK_H / 2 };
        first ??= { x: k.x, y: k.y, bx };
        if (free(bx, k.x, k.y, STACK_H / 2)) { first = { x: k.x, y: k.y, bx }; break; }
      }
      boxes.push(first!.bx);
      return { x: first!.x / zoomPx, y: first!.y / zoomPx, w };
    };
    const mine = list.filter(must);
    const rivals = list.filter(u => !must(u));
    let room = Math.max(0, cap - mine.length);
    // A badge for one unit hides as much as the unit would: show it instead, zoomed in enough.
    if (!far && rivals.length === room + 1) room++;
    // The stack first, when there will be one: it stands for most of the crowd, so it goes nearest.
    // When there is no room for a unit that was to show, it folds too, and the city is laid out again
    // with its stack first.
    const lay = (withStack: boolean) => {
      const at = withStack ? placeStack(rivals.length, new Set(rivals.map(u => u.owner)).size) : null;
      for (const u of mine) place(u, true);
      const folded: Unit[] = [];
      let shown = 0;
      for (const u of rivals) {
        if (shown < room && place(u, false)) shown++;
        else folded.push(u);
      }
      return { at, folded, shown };
    };
    const mark = { boxes: boxes.length, slots: slots.length };
    let { at, folded, shown } = lay(rivals.length > room);
    if (folded.length && !at) {
      boxes.length = mark.boxes;
      slots.length = mark.slots;
      ({ at, folded, shown } = lay(true));
      // Everyone found room after all: no badge, and no gap where it stood.
      if (!folded.length) boxes.splice(mark.boxes, 1);
    }
    if (at && folded.length) {
      const houses = HOUSE_ORDER.map(owner => ({ owner, n: folded.filter(u => u.owner === owner).length })).filter(h => h.n > 0);
      stacks.push({ city, ...at, ids: folded.map(u => u.id), houses, shown: mine.length + shown });
    }
  }
  return { slots, stacks, boxes };
}

/**
 * The units' life (bobbing, wakes, steps, oars, flags) runs off one beat rather than a CSS animation
 * on each part: a late game has some three hundred moving parts, and Chrome samples every running
 * animation on every frame even when steps() holds it still, which took Very fast on a throttled CPU
 * from about 32 frames a second to 8. Instead, every 0.2s the live map's group gets new `data-b2`
 * (0, 1), `data-b4` (0 to 3) and `data-b16` (0 to 3, a quarter as fast) attributes, and map.css
 * poses each part from them: one restyle five times a second, nothing in between. Still, with no
 * attributes, when motion is off or the system asks for reduced motion.
 */
const BEAT_MS = 200;
function useUnitBeat() {
  const ref = useRef<SVGGElement>(null);
  const pace = usePace();
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    const clear = () => { g.removeAttribute('data-b2'); g.removeAttribute('data-b4'); g.removeAttribute('data-b16'); };
    if (pace === 'off' || reduced) {
      clear();
      return;
    }
    let n = 0;
    const beat = () => {
      g.setAttribute('data-b2', String(n % 2));
      g.setAttribute('data-b4', String(n % 4));
      g.setAttribute('data-b16', String(Math.floor(n / 4) % 4));
      n = (n + 1) % 16;
    };
    beat();
    const t = setInterval(beat, BEAT_MS);
    return () => { clearInterval(t); clear(); };
  }, [pace, reduced]);
  return ref;
}

/** What a unit in a stack's list carries, or its strength, after a "; ". */
function holdSummary(u: Unit): string {
  if (u.kind === 'company') return `; strength ${Math.round(strength(u))}`;
  if (UNIT[u.kind].capacity <= 0) return '';
  const goods = (Object.entries(u.cargo) as [keyof typeof GOOD, number | undefined][])
    .filter(([, n]) => (n ?? 0) > 0)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  if (!goods.length) return '; hold empty';
  const top = goods.slice(0, 2).map(([g, n]) => `${n} ${GOOD[g].name.toLowerCase()}`).join(', ');
  return `; ${top}${goods.length > 2 ? ' and more' : ''}`;
}

/** A touch screen: the stack's hit area grows to STACK_TOUCH. */
function useCoarse(): boolean {
  const [coarse, setCoarse] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches);
  useEffect(() => {
    const mq = window.matchMedia?.('(pointer: coarse)');
    if (!mq) return;
    const on = () => setCoarse(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return coarse;
}

// ---------------------------------------------------------------------------------------------
// The art under the live map: painted once per pan or zoom, not per frame
// ---------------------------------------------------------------------------------------------

const MapArt = memo(function MapArt({ transform, q, terrain, roads, routeLine, dangerMarks, openKey, plagueKey, selCity }: {
  transform: string;
  q: number;
  terrain: string | null;
  roads: ReactElement;
  routeLine: string | null;
  dangerMarks: ReactElement | (ReactElement | null)[] | null;
  /** Per city in CITIES order, '1' where it is open to the player / has plague now. */
  openKey: string;
  plagueKey: string;
  selCity: string | null;
}) {
  return (
    <svg className="hn-map-art" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
      <defs>
        <radialGradient id="hnm-plague">
          <stop offset="0.25" className="map-plague-stop-a" />
          <stop offset="1" className="map-plague-stop-b" />
        </radialGradient>
      </defs>
      <g transform={transform}>
        {terrain && <image href={terrain} x={0} y={0} width={W} height={H} className="map-terrain" preserveAspectRatio="none" />}
        {roads}
        {routeLine && (
          <>
            <polyline points={routeLine} className="map-loop-edge" strokeWidth={8} vectorEffect="non-scaling-stroke" />
            <polyline points={routeLine} className="map-loop" strokeWidth={3} strokeDasharray="2 6" vectorEffect="non-scaling-stroke" />
          </>
        )}
        {dangerMarks}
        {CITIES.map((c, i) => {
          const [x, y] = POS[c.id] ?? [0, 0];
          const tier = TIERS[Math.min(5, Math.max(1, c.wealth))];
          return (
            <g key={c.id} className={openKey[i] === '1' ? 'map-city' : 'map-city map-city--closed'} transform={`translate(${x} ${y}) scale(${q})`}>
              {plagueKey[i] === '1' && <circle r={tier.r + 14} className="map-plague-haze" />}
              {selCity === c.id && <ellipse cx={0} cy={3} rx={tier.r + 7} ry={(tier.r + 7) * 0.58} className="map-select-ring" />}
              <CitySprite id={c.id} wealth={c.wealth} />
            </g>
          );
        })}
      </g>
    </svg>
  );
});

// ---------------------------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------------------------

export default function MapView({
  s, selection, onSelect, onOrder, targeting, frac, focus, onCancelTarget, onNote, control,
}: {
  s: GameState;
  selection: Selection;
  onSelect: (sel: Selection) => void;
  /**
   * Right-click (or a click while targeting, or a long press) on a city with one of your units
   * selected, with where on the screen it was given. Says what came of it.
   */
  onOrder: (city: string, at?: ClientPt) => OrderOutcome;
  targeting: boolean;
  /** A click on open ground while choosing where to send a unit: stop choosing. */
  onCancelTarget?: () => void;
  /** A word beside the pointer: a right-click that orders nothing says why. */
  onNote?: (text: string, at?: ClientPt) => void;
  /** Filled with the map's controls for the keyboard. */
  control?: React.MutableRefObject<MapControl | null>;
  /** Fraction of the current day elapsed, so units glide between ticks. */
  frac: number;
  /** Centre the view here when it changes. */
  /** A point to bring to the middle; `cover`, client pixels hidden at the map's foot (a phone's raised sheet). */
  focus: { x: number; y: number; n: number; cover?: number } | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState<View>(() => centreOn(595, 376, 6));
  const viewRef = useRef(view);
  viewRef.current = view;
  const [box, setBox] = useState<{ w: number; h: number; zw: number; zh: number }>({ w: 1040, h: 780, zw: 44, zh: 120 });
  const zoomRef = useRef<HTMLDivElement>(null);
  /** Every pointer down on the map, by id, where it is now. */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  /**
   * The gesture in hand. `pending` is a press that may yet be a click or a long press; `pan` follows
   * one pointer; `pinch` follows two, zooming by their spread about their midpoint and panning with
   * it. `moved` stays set until just after the last pointer lifts, so the click that ends a drag (or
   * a long press) is not taken as a click.
   */
  const drag = useRef<{
    mode: 'pending' | 'pan' | 'pinch';
    /** Where the press (or the pinch's midpoint) began, and the pointer's last position. */
    x0: number; y0: number; x: number; y: number;
    /**
     * A pinch is measured from its start, not move by move, so a zoom held at its limit by one
     * finger's move is not undone by the other's: the view then, and the fingers' spread then.
     */
    from: View;
    dist: number;
    moved: boolean;
    touch: boolean;
  } | null>(null);
  /** A long press waiting to fire on a city. */
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; id: number; at: ClientPt } | null>(null);
  /**
   * Until when clicks are swallowed: the release after a long press raises a click on the city
   * (sometimes after the gesture has been forgotten), which would select it as well as order to it.
   */
  const swallowUntil = useRef(0);
  /** The city a unit was just ordered to (by any means), for a moment's ring. */
  const [pressCue, setPressCue] = useState<{ city: string; n: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  /** The city whose stack's list of units is open. */
  const [openStack, setOpenStack] = useState<string | null>(null);
  /** The city under the mouse while one of your units is selected: its way and days are previewed. */
  const [hover, setHover] = useState<string | null>(null);
  const coarse = useCoarse();
  // The latest selected unit and order handler, for a long press that fires a render or two later.
  const selectedRef = useRef<Unit | undefined>(undefined);
  const onOrderRef = useRef(onOrder);
  const dusk = useDusk();
  const terrain = useTerrain(dusk);
  const beatRef = useUnitBeat();

  // The opening view: Flanders to Venice, filling the frame.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const r = svg.getBoundingClientRect();
      // The zoom buttons' corner, measured from the bottom right, so no name hides under them.
      const z = zoomRef.current?.getBoundingClientRect();
      const zw = z ? r.right - z.left : 44, zh = z ? r.bottom - z.top : 120;
      if (r.width > 0 && r.height > 0) setBox({ w: r.width, h: r.height, zw, zh });
      return r;
    };
    const r = measure();
    if (r.width > 0 && r.height > 0) {
      const s0 = Math.max(r.width / W, r.height / H);
      const span = r.width < 600 ? 185 : 150;
      const k = Math.min((r.width / s0) / span, (r.height / s0) / 172);
      setView(centreOn(596, 378, k));
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null;
    ro?.observe(svg);
    return () => ro?.disconnect();
  }, []);

  useEffect(() => {
    if (!focus) return;
    // With the foot of the map covered, the point goes to the middle of what can still be seen.
    let dy = 0;
    const r = focus.cover ? svgRef.current?.getBoundingClientRect() : undefined;
    if (r && r.width > 0 && r.height > 0) dy = Math.min(focus.cover!, r.height * 0.8) / 2 / Math.max(r.width / W, r.height / H);
    setView(v => {
      const k = Math.max(v.k, 4);
      return clampView({ k, tx: W / 2 - focus.x * k, ty: H / 2 - dy - focus.y * k });
    });
  }, [focus]);

  /** Client pixels to sheet coordinates (before the pan and zoom). */
  const toSheet = useCallback((cx: number, cy: number): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const m = svg.getScreenCTM();
    if (!m) return [0, 0];
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return [p.x, p.y];
  }, []);

  const zoomAt = useCallback((cx: number, cy: number, factor: number) => {
    const [px, py] = toSheet(cx, cy);
    setView(v => zoomView(v, px, py, factor));
  }, [toSheet]);

  /** The buttons zoom about the middle of the map as it is on screen. */
  const zoomMiddle = useCallback((factor: number) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (r) zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }, [zoomAt]);

  // The keyboard's hold on the map (GameScreen): pan, zoom, and close the stack's list.
  const openStackRef = useRef<string | null>(null);
  useEffect(() => {
    if (!control) return;
    control.current = {
      pan: (fx, fy) => {
        const r = svgRef.current?.getBoundingClientRect();
        if (!r) return;
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const [p0x, p0y] = toSheet(cx, cy);
        const [p1x, p1y] = toSheet(cx - fx * r.width, cy - fy * r.height);
        setView(v => clampView({ ...v, tx: v.tx + (p1x - p0x), ty: v.ty + (p1y - p0y) }));
      },
      zoom: factor => zoomMiddle(factor),
      closeStack: () => {
        const city = openStackRef.current;
        if (!city) return false;
        setOpenStack(null);
        (document.getElementById(`hn-stack-${city}`) as unknown as SVGGElement | null)?.focus?.();
        return true;
      },
    };
    return () => { control.current = null; };
  }, [control, toSheet, zoomMiddle]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const cancelPress = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  useEffect(() => cancelPress, []);
  /** The ring at a city a unit was just sent to. */
  const cue = (city: string) => setPressCue(c => ({ city, n: (c?.n ?? 0) + 1 }));
  useEffect(() => {
    if (!pressCue) return;
    const t = setTimeout(() => setPressCue(null), 700);
    return () => clearTimeout(t);
  }, [pressCue]);

  /** Pan by the move of a screen point from (ax, ay) to (bx, by). */
  const panBy = (ax: number, ay: number, bx: number, by: number) => {
    const [p0x, p0y] = toSheet(ax, ay);
    const [p1x, p1y] = toSheet(bx, by);
    setView(v => clampView({ ...v, tx: v.tx + (p1x - p0x), ty: v.ty + (p1y - p0y) }));
  };

  /** Capture a pointer on the map: only once a drag begins, or a click would go to the map, not the city. */
  const capture = (id: number) => {
    try { svgRef.current?.setPointerCapture?.(id); } catch { /* already lifted */ }
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // A primary pointer going down means no other is down: forget any whose release went elsewhere
    // (lifted off the map before a drag captured it), or the next press would read as a pinch.
    if (e.isPrimary) pointers.current.clear();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const touch = e.pointerType !== 'mouse';
    if (pointers.current.size === 1) {
      drag.current = { mode: 'pending', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, from: viewRef.current, dist: 0, moved: false, touch };
      // A long press on a city (its houses or its name) with one of your units selected sends it there.
      cancelPress();
      const el = (e.target as Element | null)?.closest?.('[data-city], [data-city-label]');
      const city = el?.getAttribute('data-city') ?? el?.getAttribute('data-city-label');
      if (city && touch) {
        const at = { x: e.clientX, y: e.clientY };
        const fire = () => {
          press.current = null;
          if (selectedRef.current?.owner !== 'player') return;
          if (drag.current) drag.current.moved = true;
          swallowUntil.current = performance.now() + LONG_PRESS_SWALLOW_MS;
          if (onOrderRef.current(city, at) === 'sent') cue(city);
          navigator.vibrate?.(12);
        };
        press.current = { id: e.pointerId, at, timer: setTimeout(fire, LONG_PRESS_MS) };
      }
    } else if (pointers.current.size === 2) {
      // A second finger: a pinch, about the midpoint of the two.
      cancelPress();
      const [a, b] = [...pointers.current.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      drag.current = {
        mode: 'pinch', x0: mx, y0: my, x: mx, y: my, from: viewRef.current,
        dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), moved: true, touch: true,
      };
      setDragging(true);
      for (const id of pointers.current.keys()) capture(id);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !drag.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dr = drag.current;
    if (dr.mode === 'pinch') {
      if (pointers.current.size < 2) return;
      const [a, b] = [...pointers.current.values()];
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      // The view at the pinch's start, carried along by its midpoint, then zoomed about where the
      // midpoint is now by the spread since then (zoomAt's arithmetic, in zoomView).
      const [p0x, p0y] = toSheet(dr.x0, dr.y0);
      const [p1x, p1y] = toSheet((a.x + b.x) / 2, (a.y + b.y) / 2);
      const f = dr.from;
      setView(zoomView({ k: f.k, tx: f.tx + (p1x - p0x), ty: f.ty + (p1y - p0y) }, p1x, p1y, dist / dr.dist));
      return;
    }
    if (dr.mode === 'pending') {
      if (Math.hypot(e.clientX - dr.x0, e.clientY - dr.y0) < (dr.touch ? DRAG_TOUCH : DRAG_MOUSE)) return;
      cancelPress();
      dr.mode = 'pan';
      dr.moved = true;
      setDragging(true);
      capture(e.pointerId);
    }
    panBy(dr.x, dr.y, e.clientX, e.clientY);
    dr.x = e.clientX;
    dr.y = e.clientY;
  };

  const endPointer = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (press.current?.id === e.pointerId) cancelPress();
    const dr = drag.current;
    if (pointers.current.size === 1 && dr?.mode === 'pinch') {
      // One finger lifted from a pinch: the other carries on panning from where it is.
      const [rest] = [...pointers.current.values()];
      dr.mode = 'pan';
      dr.x = rest.x;
      dr.y = rest.y;
    } else if (pointers.current.size === 0) {
      // Cleared after the click that follows this release has been seen.
      setTimeout(() => { if (pointers.current.size === 0) drag.current = null; }, 0);
      setDragging(false);
    }
  };

  /** A click that ended a drag, or the release of a long press, is not a click. */
  const isClick = () => !drag.current?.moved && performance.now() >= swallowUntil.current;

  const k = view.k;
  const s0 = Math.max(box.w / W, box.h / H);
  /** Screen pixels to sheet units, at this zoom. */
  const sp = 1 / (k * s0);
  /** Sprite units on screen: full size from the default zoom in, smaller as the map zooms out. */
  const zoomPx = k * s0;
  const spriteScale = Math.min(2.6, Math.max(0.4, zoomPx / 3.4));
  const q = spriteScale * sp;
  /** Units' sprite scale, which stops shrinking sooner than the towns' (UNIT_MIN_SCALE), and its ratio to theirs. */
  const unitScale = Math.max(UNIT_MIN_SCALE, spriteScale);
  const qu = unitScale * sp;
  const uq = unitScale / spriteScale;
  /** Strokes with vector-effect non-scaling-stroke are measured in screen pixels already. */
  const u = 1;

  const selectedUnit = selection?.kind === 'unit' ? s.units.find(x => x.id === selection.id) : undefined;
  selectedRef.current = selectedUnit;
  onOrderRef.current = onOrder;
  openStackRef.current = openStack;
  /** One of your units is selected: a right-click (or hover) on a city means "go there". */
  const ordering = !!selectedUnit && selectedUnit.owner === 'player';
  const playerBuildings = useMemo(() => {
    const m: Record<string, { agency: boolean; bank: boolean; workshop: boolean }> = {};
    for (const b of s.buildings) {
      if (b.owner !== 'player') continue;
      const e = (m[b.city] ??= { agency: false, bank: false, workshop: false });
      if (b.kind === 'agency') e.agency = true;
      if (b.kind === 'bank') e.bank = true;
      if (b.kind === 'workshop') e.workshop = true;
    }
    return m;
  }, [s.buildings]);

  // Roads and lanes, redrawn only when their danger changes.
  const hotKey = ROUTES.map(r => {
    const extra = s.routeDanger[routeKey(r.a, r.b)];
    return (extra && extra.until > s.day ? extra.add : 0) + r.danger > 0.02 ? '1' : '0';
  }).join('');
  const roads = useMemo(() => {
    const land: ReactElement[] = [];
    const landTop: ReactElement[] = [];
    const sea: ReactElement[] = [];
    ROUTES.forEach((r, i) => {
      const pts = LANE_POINTS[`${r.a}|${r.b}|${r.kind}`];
      const hot = hotKey[i] === '1' ? ' is-hot' : '';
      const key = `${r.a}-${r.b}-${r.kind}`;
      if (r.kind === 'sea') {
        sea.push(<polyline key={key} points={pts} className={`map-lane${hot}`} strokeWidth={(hot ? 3.6 : 3) * u} strokeDasharray={`${0.1 * u} ${7 * u}`} vectorEffect="non-scaling-stroke" />);
      } else {
        land.push(<polyline key={key} points={pts} className={`map-road-edge${hot}`} strokeWidth={6.4 * u} vectorEffect="non-scaling-stroke" />);
        landTop.push(<polyline key={key} points={pts} className={`map-road${hot}`} strokeWidth={3.6 * u} strokeDasharray={`${9 * u} ${2 * u}`} vectorEffect="non-scaling-stroke" />);
      }
    });
    return <g>{sea}{land}{landTop}</g>;
  }, [hotKey, u]);

  // A mark at the middle of every risky road or lane: crossed swords for brigands, a skull for corsairs.
  const dangerMarks = useMemo(() => {
    if (zoomPx < 1.6) return null;
    return ROUTES.map((r, i) => {
      const hot = hotKey[i] === '1';
      if (!hot && r.danger < 0.014) return null;
      const [x, y] = along(laneOf(r.a, r.b, r.kind), 0.5);
      const soft = hot ? '' : ' is-soft';
      return (
        <g key={`${r.a}-${r.b}-${r.kind}`} transform={`translate(${x} ${y}) scale(${sp * (hot ? 1 : 0.8)})`} pointerEvents="none">
          <title>{hot ? 'Dangerous: brigands or corsairs about' : 'A risky road'}</title>
          <circle cx={0.8} cy={1.3} r={9.4} className="map-danger-shadow" />
          <circle r={9} className={`map-danger-disc${soft}`} />
          <circle r={6.9} className="map-danger-ring" />
          {r.kind === 'sea' ? (
            <>
              <path d="M-4.6 2.6L4.6 5.4M4.6 2.6L-4.6 5.4" className="map-danger-bone" />
              <path d="M-3.9 -0.8A3.9 3.7 0 1 1 3.9 -0.8Q3.9 1.2 2.4 1.7V3.2H-2.4V1.7Q-3.9 1.2 -3.9 -0.8Z" className="map-danger-skull" />
              <circle cx={-1.5} cy={-0.9} r={1.05} className={`map-danger-eye${soft}`} />
              <circle cx={1.5} cy={-0.9} r={1.05} className={`map-danger-eye${soft}`} />
            </>
          ) : (
            <>
              <path d="M-4.4 4.4L4.6 -4.6M4.4 4.4L-4.6 -4.6" className="map-danger-blade" />
              <path d="M-5.4 2L-2 5.4M5.4 2L2 5.4" className="map-danger-guard" />
            </>
          )}
        </g>
      );
    });
  }, [hotKey, sp, zoomPx]);

  // The selected unit's way ahead, along the roads it will take.
  const pathLine = useMemo(() => {
    if (!selectedUnit) return null;
    const pts: Pt[] = [];
    let at: string | null = selectedUnit.at;
    if (!selectedUnit.at && selectedUnit.from && selectedUnit.to) {
      pts.push(...tail(legLane(selectedUnit), drawnT(selectedUnit, frac, q, qu)));
      at = selectedUnit.to;
    } else if (at) {
      pts.push(POS[at]);
    }
    for (const c of selectedUnit.path) {
      if (!at) break;
      pts.push(...laneOf(at, c, hopKind(selectedUnit, at, c)).pts.slice(1));
      at = c;
    }
    if (pts.length < 2) return null;
    // An arrowhead where the way meets the destination town's edge, pointing on along the road.
    const dest = at ? TIERS[Math.min(5, Math.max(1, CITY[at]?.wealth ?? 1))].r * q : 0;
    let back = dest, i = pts.length - 1;
    let head: Pt = pts[i], from: Pt = pts[i - 1];
    while (i > 0) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (d >= back) {
        const f = d > 0 ? back / d : 0;
        head = [pts[i][0] + (pts[i - 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i - 1][1] - pts[i][1]) * f];
        from = pts[i - 1];
        break;
      }
      back -= d;
      i--;
      head = pts[i];
      from = pts[Math.max(0, i - 1)];
    }
    const ang = (Math.atan2(head[1] - from[1], head[0] - from[0]) * 180) / Math.PI;
    return { points: linePoints(pts), head, ang: Math.round(ang) };
  }, [selectedUnit, frac, q, qu]);

  /**
   * The town a pointer is over, for the order preview: a town, its name, its stack, or a unit
   * standing in it (which stands for it, as a right-click on it does). Null unless one of yours is selected.
   */
  const hoverCity = (el: Element | null): string | null => {
    if (!ordering) return null;
    const hit = el?.closest?.('[data-city], [data-city-label], [data-unit-stack], [data-unit]');
    if (!hit) return null;
    const c = hit.getAttribute('data-city') ?? hit.getAttribute('data-city-label') ?? hit.getAttribute('data-unit-stack');
    if (c) return c;
    const id = hit.getAttribute('data-unit');
    const x = id ? s.units.find(v => v.id === id) : undefined;
    return x && x.id !== selectedUnit?.id ? x.at : null;
  };

  // The order a right-click would give, previewed while the mouse is over a town: the way the unit
  // would take, and its days, or the sim's reason it cannot go (`refusal`, as the order itself would get).
  const preview = useMemo(() => {
    if (!hover || !ordering || !selectedUnit) return null;
    const v = selectedUnit;
    const name = CITY[hover]?.name ?? hover;
    if (v.at === hover && v.path.length === 0) {
      return { city: hover, text: `${name}: right-click to open it`, why: null, open: true, days: 0, points: null };
    }
    const why = refusal(s, { type: 'MOVE', unitId: v.id, to: hover });
    if (why) return { city: hover, text: why, why, open: false, days: 0, points: null };
    const origin = v.at ?? v.to;
    const found = origin ? findPath(s, 'player', v.kind, origin, hover) : null;
    if (!origin || !found) return null;
    const pts: Pt[] = [];
    let days = found.days;
    if (!v.at && v.from && v.to) {
      pts.push(...tail(legLane(v), drawnT(v, frac, q, qu)));
      days += Math.max(0, v.legDays - v.progress);
    } else pts.push(POS[origin]);
    let at = origin;
    for (const c of found.path) {
      pts.push(...laneOf(at, c, hopKind(v, at, c)).pts.slice(1));
      at = c;
    }
    days = Math.max(1, Math.ceil(days));
    return { city: hover, text: `${name} · ${days} day${days === 1 ? '' : 's'}`, why: null, open: false, days, points: pts.length > 1 ? linePoints(pts) : null };
  }, [hover, ordering, selectedUnit, s, frac, q, qu]);

  // Its trade route, stop to stop, over the cities between.
  const routeLine = useMemo(() => {
    const r = selectedUnit?.route;
    if (!selectedUnit || !r || r.stops.length < 2) return null;
    const pts: Pt[] = [POS[r.stops[0].city]];
    const stops = [...r.stops.map(st => st.city), r.stops[0].city];
    for (let i = 0; i + 1 < stops.length; i++) {
      const found = findPath(null, selectedUnit.owner, selectedUnit.kind, stops[i], stops[i + 1]);
      let at = stops[i];
      for (const c of found?.path ?? [stops[i + 1]]) {
        pts.push(...laneOf(at, c, hopKind(selectedUnit, at, c)).pts.slice(1));
        at = c;
      }
    }
    return linePoints(pts);
  }, [selectedUnit]);

  // Units standing in a city: laid out round it, the rest folded into its stack (layoutCrowds). Laid
  // out again only when who stands where, the zoom or the selection changes, not on every tick; the
  // names are placed round the result.
  const narrow = box.w < 600;
  const labScale = narrow ? 0.8 : 1;
  const unitsRef = useRef(s.units);
  unitsRef.current = s.units;
  const standKey = s.units.filter(x => x.at).map(x => `${x.id}@${x.at}`).join('|');
  const selUnitId = selection?.kind === 'unit' ? selection.id : null;
  const crowd = useMemo(() => {
    // Where each name would rather be at this zoom: the crowds keep clear of it.
    const names = placeNames({ zoomPx, spriteScale, lab: labScale, narrow, selectedId: selection?.id, view: null, avoid: [] })
      .map(l => labelBoxAt(l.id, zoomPx, labScale, l.dx, l.dy));
    return layoutCrowds(unitsRef.current, { zoomPx, spriteScale, unitScale, selected: selUnitId, names });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standKey, zoomPx, spriteScale, unitScale, selUnitId, selection?.id, narrow, labScale]);
  // The same places, with each unit as it is now (its name and hold may have changed).
  const standing = useMemo(() => {
    const now = new Map(s.units.map(x => [x.id, x]));
    return crowd.slots.map(p => ({ ...p, u: now.get(p.u.id) ?? p.u }));
  }, [crowd, s.units]);

  /** The visible sheet, with a margin: rivals' units and stacks outside it are not drawn. */
  const margin = 40 * sp;
  const vis = {
    x0: (W / 2 - box.w / (2 * s0) - view.tx) / k - margin, x1: (W / 2 + box.w / (2 * s0) - view.tx) / k + margin,
    y0: (H / 2 - box.h / (2 * s0) - view.ty) / k - margin, y1: (H / 2 + box.h / (2 * s0) - view.ty) / k + margin,
  };
  const inView = (x: number, y: number) => x > vis.x0 && x < vis.x1 && y > vis.y0 && y < vis.y1;

  // Units on the road follow their lane; the player's draw last, on top.
  const placed = useMemo(() => {
    const out: { u: Unit; x: number; y: number; flip: boolean; tilt?: number; inCity?: boolean; under?: boolean }[] = [...standing];
    // Units on one stretch of road at nearly the same place are spread across it (CONVOY_*), so a
    // convoy reads as several units, not one blob; each also keeps a little to its own right.
    const onRoad: { u: Unit; lane: Lane; t: number; key: string; along: number }[] = [];
    for (const x of s.units) {
      if (x.at || !x.from || !x.to) continue;
      const lane = legLane(x);
      const t = drawnT(x, frac, q, qu);
      const fwd = x.from < x.to;
      onRoad.push({ u: x, lane, t, key: `${fwd ? x.from : x.to}|${fwd ? x.to : x.from}|${legKind(x)}`, along: (fwd ? t : 1 - t) * lane.len });
    }
    const spread = new Map<string, { side: number; trail: number }>();
    const byRoad = new Map<string, typeof onRoad>();
    for (const r of onRoad) {
      const l = byRoad.get(r.key);
      if (l) l.push(r);
      else byRoad.set(r.key, [r]);
    }
    const close = (CONVOY_GAP * unitScale) / zoomPx;
    for (const list of byRoad.values()) {
      if (list.length < 2) continue;
      list.sort((a, b) => a.along - b.along);
      for (let i = 0; i < list.length;) {
        let j = i + 1;
        while (j < list.length && list[j].along - list[j - 1].along < close) j++;
        if (j - i > 1) {
          const group = list.slice(i, j).sort((a, b) => (a.u.id < b.u.id ? -1 : 1));
          group.forEach((r, n) => spread.set(r.u.id, { side: n % 2 ? (n + 1) / 2 : -n / 2, trail: n - (group.length - 1) / 2 }));
        }
        i = j;
      }
    }
    for (const { u: x, lane, t: t0 } of onRoad) {
      const convoy = spread.get(x.id);
      // A convoy is also strung out a little along the way (never back over a town), so its units do
      // not sit hull on hull.
      let t = t0;
      if (convoy) {
        const [lo, hi] = drawnEnds(x, q, qu);
        t = Math.min(hi, Math.max(lo, t0 + (convoy.trail * CONVOY_TRAIL * unitScale) / zoomPx / Math.max(1e-6, lane.len)));
      }
      let [px, py] = along(lane, t);
      // The heading: the lane a few sheet units either side (the A* lanes zigzag at a finer grain).
      const dt = HEADING_SPAN / Math.max(1, lane.len);
      const [ax, ay] = along(lane, Math.max(0, t - dt));
      const [bx, by] = along(lane, Math.min(1, t + dt));
      const vx = bx - ax, vy = by - ay, vl = Math.hypot(vx, vy);
      if (vl > 0) {
        // To the unit's right (screen y runs down), and across the road for a convoy.
        const side = (CONVOY_KEEP + (convoy?.side ?? 0) * CONVOY_STEP * unitScale) / zoomPx;
        px += (-vy / vl) * side;
        py += (vx / vl) * side;
      }
      // Facing: east or west by the heading; on a stretch running nearly north or south, by the leg's
      // overall direction, so a lane that wavers about the vertical does not flip the unit to and fro.
      const flip = vl > 0 && Math.abs(vx) > 0.3 * vl ? vx < 0 : (POS[x.to!]?.[0] ?? 0) < (POS[x.from!]?.[0] ?? 0);
      // A ship heels a little, bow up when heading up the sheet, bow down heading down.
      const tilt = vl > 0 && legKind(x) === 'sea' ? Math.max(-1, Math.min(1, vy / vl)) * SHIP_TILT : 0;
      // Passing over a town, a unit draws beneath it, so a click on the town still finds the town; the
      // rest of the unit still takes its own clicks.
      const size = unitSize(x);
      const hy = py + UNIT_HIT_Y * size * qu, hr = UNIT_HIT_R * size * qu;
      const under = CITIES.some(c => {
        const [cx, cy] = POS[c.id] ?? [0, 0];
        return Math.hypot(px - cx, hy - cy) < hr + (TIERS[Math.min(5, Math.max(1, c.wealth))].r + CITY_HIT_PAD) * q;
      });
      out.push({ u: x, x: px, y: py, flip, tilt, under });
    }
    // Rivals' units out of sight are not drawn at all: a late game has sixty of them, and each costs
    // its layout and paint on every frame while the clock runs. The player's always are (the guided
    // tour and the panel find them by id, and pan the map to them), and so is the one selected.
    const seen = out.filter(p => p.u.owner === 'player' || p.u.id === selection?.id || inView(p.x, p.y));
    return seen.sort((a, b) => Number(a.u.owner === 'player') - Number(b.u.owner === 'player') || a.y - b.y);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standing, s.units, frac, q, qu, zoomPx, unitScale, vis.x0, vis.x1, vis.y0, vis.y1, selection?.id]);
  const stacks = crowd.stacks.filter(st => inView(st.x, st.y) || st.city === openStack);

  // Names on banners: the most important first, each beside its own town where it covers no other
  // name, no other town and no unit or stack round a town, and inside the visible map. A banner that
  // cannot find such a place within one and a half banner heights of its anchor (below its town, or
  // above it) is left out at this zoom; the selected city's always shows. On a narrow map banners are
  // smaller and fewer. Laid out in screen pixels: sheet units times zoomPx.
  const labels = useMemo(() => {
    // The visible map, in the same pixels (the svg is centred on the sheet by slice).
    const vx0 = (W / 2 - box.w / (2 * s0) - view.tx) * s0, vx1 = (W / 2 + box.w / (2 * s0) - view.tx) * s0;
    const vy0 = (H / 2 - box.h / (2 * s0) - view.ty) * s0, vy1 = (H / 2 + box.h / (2 * s0) - view.ty) * s0;
    return placeNames({
      zoomPx, spriteScale, lab: labScale, narrow, selectedId: selection?.id,
      view: { x0: vx0, x1: vx1, y0: vy0, y1: vy1 },
      // The zoom buttons' corner, and every unit and stack round a town.
      avoid: [{ x0: vx1 - box.zw - 4, x1: vx1, y0: vy1 - box.zh - 4, y1: vy1 }, ...crowd.boxes],
    });
  }, [zoomPx, spriteScale, selection, narrow, labScale, box, s0, view.tx, view.ty, crowd]);

  /** Order the selected unit to a city, ringing the city when it sets out. */
  const orderTo = (city: string, e: React.MouseEvent) => {
    if (onOrder(city, { x: e.clientX, y: e.clientY }) === 'sent') cue(city);
  };
  const cityClick = (id: string) => (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isClick()) return;
    if (targeting) orderTo(id, e);
    else onSelect({ kind: 'city', id });
  };
  const cityMenu = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // A touch screen's long press raises a context menu too; the long press has its own timer.
    if (drag.current?.touch) return;
    if (ordering) orderTo(id, e);
  };

  const unitEl = ({ u: x, x: px, y: py, flip, tilt, inCity, under }: (typeof placed)[number]) => {
    const mine = x.owner === 'player';
    const sel = selectedUnit?.id === x.id;
    const size = unitSize(x);
    const lod: Lod = unitScale * size >= LOD_HI ? 'hi' : 'lo';
    const ship = UNIT[x.kind].medium === 'sea';
    const afloat = !ship && !x.at && x.passage;
    // A land unit's plain silhouette is drawn a little larger: its parts are smaller than a ship's.
    const turn = [flip ? 'scale(-1 1)' : '', tilt ? `rotate(${Math.round(tilt * 10) / 10})` : '', lod === 'lo' && !ship ? 'scale(1.2)' : ''].join(' ').trim();
    return (
      <g
        key={x.id}
        id={`hn-unit-${x.id}`}
        data-unit={x.id}
        className={`map-unit${mine ? '' : ' map-unit--rival'}${x.at ? '' : ' is-moving'}`}
        transform={`translate(${px} ${py}) scale(${qu * size})`}
        style={{ cursor: 'pointer' }}
        pointerEvents={under && sel ? 'none' : undefined}
        onClick={e => {
          e.stopPropagation();
          if (!isClick()) return;
          // Choosing where to send a unit, another unit stands for the town it is in; another of
          // your own is picked instead, as anywhere else.
          if (targeting && x.at && !(mine && !sel)) orderTo(x.at, e);
          else onSelect({ kind: 'unit', id: x.id });
        }}
        onContextMenu={e => {
          e.preventDefault();
          e.stopPropagation();
          if (drag.current?.touch || !ordering || sel) return;
          // A unit in a town stands for the town: march on it, or sail there. One on the road cannot be met.
          if (x.at) orderTo(x.at, e);
          else onNote?.(`${x.name} is on the road: right-click a town to send ${selectedUnit!.name} there.`, { x: e.clientX, y: e.clientY });
        }}
      >
        <title>{`${x.name} (${UNIT[x.kind].name})`}</title>
        <circle r={inCity ? UNIT_HIT_CITY_R : UNIT_HIT_R} cy={UNIT_HIT_Y} fill="transparent" />
        {sel && (
          <g pointerEvents="none">
            <ellipse cx={0} cy={1.2} rx={ship ? 17 : 15} ry={5.6} className="u-sel-edge" />
            <ellipse cx={0} cy={1.2} rx={ship ? 17 : 15} ry={5.6} className="u-sel" />
          </g>
        )}
        {!ship && !afloat && <ellipse cx={2} cy={0.6} rx={x.kind === 'mule' ? 14 : 9.5} ry={2.2} className="m-shadow" pointerEvents="none" />}
        <g transform={turn || undefined} pointerEvents="none">
          <UnitArt kind={x.kind} fill={HOUSE_FILL[x.owner]} lod={lod} afloat={afloat} />
        </g>
      </g>
    );
  };

  // A city's stack: a click (or Enter or Space) opens the list of everyone there; while choosing where
  // to send a unit, it stands for its city, as a unit standing there does.
  const stackOpen = (city: string, e: React.MouseEvent | React.KeyboardEvent) => {
    if (targeting) {
      const r = (e.currentTarget as Element).getBoundingClientRect();
      const at = 'clientX' in e ? { x: e.clientX, y: e.clientY } : { x: r.left + r.width / 2, y: r.top };
      if (onOrder(city, at) === 'sent') cue(city);
    } else setOpenStack(o => (o === city ? null : city));
  };
  const stackEl = (st: Stack) => {
    const n = st.ids.length;
    const count = `${st.shown ? '+' : ''}${n}`;
    const name = CITY[st.city]?.name ?? st.city;
    const who = st.houses.map(h => `${h.n} ${s.houses[h.owner].name}`).join(', ');
    const hw = Math.max(st.w, coarse ? STACK_TOUCH : st.w + 6) / 2, hh = Math.max(STACK_H, coarse ? STACK_TOUCH : STACK_H + 6) / 2;
    const x0 = -st.w / 2;
    return (
      <g
        key={`stack-${st.city}`}
        id={`hn-stack-${st.city}`}
        data-unit-stack={st.city}
        className="map-stack"
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-expanded={openStack === st.city}
        aria-label={`${n} ${st.shown ? 'more ' : ''}unit${n === 1 ? '' : 's'} at ${name} (${who}): list them`}
        transform={`translate(${st.x} ${st.y}) scale(${sp})`}
        style={{ cursor: 'pointer' }}
        onClick={e => {
          e.stopPropagation();
          if (isClick()) stackOpen(st.city, e);
        }}
        onKeyDown={e => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          e.stopPropagation();
          stackOpen(st.city, e);
        }}
        onContextMenu={cityMenu(st.city)}
      >
        <title>{`${count} at ${name}: ${who}`}</title>
        <rect x={-hw} y={-hh} width={hw * 2} height={hh * 2} fill="transparent" />
        <rect x={x0 + 1.2} y={-STACK_H / 2 + 1.6} width={st.w} height={STACK_H} rx={4} className="map-stack-shadow" pointerEvents="none" />
        <rect x={x0} y={-STACK_H / 2} width={st.w} height={STACK_H} rx={4} className="map-stack-face" pointerEvents="none" />
        {st.houses.map((h, i) => (
          <circle key={h.owner} cx={x0 + 8.5 + i * 9} cy={0} r={3.7} fill={HOUSE_FILL[h.owner]} className="map-stack-pip" pointerEvents="none" />
        ))}
        <text x={x0 + 6 + st.houses.length * 9 + 1} y={4} className="map-stack-count" pointerEvents="none">{count}</text>
        <rect x={x0 - 3} y={-STACK_H / 2 - 3} width={st.w + 6} height={STACK_H + 6} rx={6} className="map-stack-focus" pointerEvents="none" />
      </g>
    );
  };

  // The open stack's list, an HTML panel over the map beside its badge: everyone in the city, the
  // drawn and the folded alike. Picking one selects it (and so draws it). Escape, a click elsewhere or
  // the badge again closes it.
  const listRef = useRef<HTMLDivElement>(null);
  const openAt = openStack ? crowd.stacks.find(st => st.city === openStack) : undefined;
  useEffect(() => {
    if (openStack && !openAt) setOpenStack(null);
  }, [openStack, openAt]);
  useEffect(() => {
    if (!openStack) return;
    listRef.current?.querySelector<HTMLButtonElement>('button[data-pick]')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.('.hn-stack-list') || t?.closest?.(`[data-unit-stack="${openStack}"]`)) return;
      setOpenStack(null);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [openStack]);
  const closeList = (refocus: boolean) => {
    const city = openStack;
    setOpenStack(null);
    if (refocus && city) (document.getElementById(`hn-stack-${city}`) as unknown as SVGGElement | null)?.focus();
  };
  let stackList: ReactElement | null = null;
  if (openAt) {
    const here = s.units.filter(u => u.at === openAt.city).sort((a, b) =>
      HOUSE_ORDER.indexOf(a.owner) - HOUSE_ORDER.indexOf(b.owner) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (a.id < b.id ? -1 : 1));
    // The badge on screen, in the map's own pixels (the svg is centred on the sheet by slice).
    const px = box.w / 2 + (openAt.x * k + view.tx - W / 2) * s0;
    const py = box.h / 2 + (openAt.y * k + view.ty - H / 2) * s0;
    const wide = Math.min(300, box.w - 16);
    const left = Math.min(box.w - wide - 8, Math.max(8, px - wide / 2));
    const below = py < box.h * 0.55;
    const room = below ? box.h - py - STACK_H - 12 : py - STACK_H - 12;
    const name = CITY[openAt.city]?.name ?? openAt.city;
    stackList = (
      <div
        ref={listRef}
        className="hn-stack-list"
        role="dialog"
        aria-label={`Units at ${name}`}
        style={{ left, width: wide, maxHeight: Math.max(120, room), ...(below ? { top: py + STACK_H / 2 + 6 } : { bottom: box.h - py + STACK_H / 2 + 6 }) }}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            closeList(true);
          } else if (e.key === ' ') e.stopPropagation();
        }}
      >
        <div className="hn-stack-head">
          <h3>{`At ${name}`}</h3>
          <button type="button" className="kit-btn kit-btn--small nr-btn hn-stack-close" aria-label="Close the list" onClick={() => closeList(true)}>×</button>
        </div>
        <ul>
          {here.map(u => {
            const sel = selectedUnit?.id === u.id;
            return (
              <li key={u.id}>
                <button type="button" data-pick={u.id} className="kit-btn kit-btn--small nr-btn hn-stack-item" aria-current={sel ? 'true' : undefined}
                  onClick={() => { setOpenStack(null); onSelect({ kind: 'unit', id: u.id }); }}>
                  <span className="hn-stack-item-name">
                    <span className="hn-swatch" style={{ background: HOUSE_FILL[u.owner] }} aria-hidden />
                    <Icon name={u.kind} size={18} />
                    {u.name}
                  </span>
                  <span className="hn-stack-item-side">{`${UNIT[u.kind].name}, ${s.houses[u.owner].name}${u.owner === 'player' ? ' (yours)' : ''}${holdSummary(u)}`}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const transform = `translate(${view.tx} ${view.ty}) scale(${k})`;
  const selCity = selection?.kind === 'city' ? selection.id : null;
  // What the art needs of the game, as strings, so a clock tick that changes none of it changes nothing.
  const openKey = CITIES.map(c => (cityOpen(s, 'player', c.id) ? '1' : '0')).join('');
  const plagueKey = CITIES.map(c => (s.cities[c.id].plagueUntil > s.day ? '1' : '0')).join('');

  return (
    <div className="hn-map map-root">
      <MapArt transform={transform} q={q} terrain={terrain} roads={roads} routeLine={routeLine} dangerMarks={dangerMarks}
        openKey={openKey} plagueKey={plagueKey} selCity={selCity} />
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid slice"
        className={`hn-map-live${dragging ? ' hn-dragging' : targeting ? ' hn-targeting' : ''}${preview && !dragging ? (preview.why ? ' hn-order-no' : ' hn-ordering') : ''}`}
        role="application"
        aria-label="Map of the known world, 1460. Drag to pan, scroll or pinch to zoom. With a unit of yours selected, right-click or long-press a city to send it there. Arrow keys pan, Q and E zoom; press question mark for every key."
        data-preview={preview ? `${preview.city}:${preview.why ? 'no' : preview.open ? 'open' : preview.days}` : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onClick={() => {
          if (!isClick()) return;
          if (targeting) onCancelTarget?.();
          else onSelect(null);
        }}
        onContextMenu={e => {
          e.preventDefault();
          if (drag.current?.touch || !ordering || !selectedUnit) return;
          onNote?.(`Right-click a town to send ${selectedUnit.name} there.`, { x: e.clientX, y: e.clientY });
        }}
        onPointerOver={e => {
          if (e.pointerType !== 'mouse') return;
          const city = hoverCity(e.target as Element | null);
          setHover(h => (h === city ? h : city));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <g transform={transform} ref={beatRef}>
          {preview?.points && (
            <g pointerEvents="none" data-route-preview={preview.city}>
              <polyline points={preview.points} className="map-preview-edge" strokeWidth={6 * u} vectorEffect="non-scaling-stroke" />
              <polyline points={preview.points} className="map-preview" strokeWidth={2.6 * u} strokeDasharray={`${4 * u} ${5 * u}`} vectorEffect="non-scaling-stroke" />
            </g>
          )}
          {pathLine && (
            <>
              <polyline points={pathLine.points} className="map-path-edge" strokeWidth={7 * u} vectorEffect="non-scaling-stroke" />
              <polyline points={pathLine.points} className="map-path" strokeWidth={3.2 * u} strokeDasharray={`${10 * u} ${6 * u}`} vectorEffect="non-scaling-stroke" />
              <g transform={`translate(${pathLine.head[0]} ${pathLine.head[1]}) rotate(${pathLine.ang}) scale(${sp})`} pointerEvents="none">
                <path d="M-10 -7L1 0L-10 7L-7 0Z" className="map-path-head" />
              </g>
            </>
          )}
          {placed.filter(p => p.under && p.u.id !== selectedUnit?.id).map(unitEl)}
          {CITIES.map((c, i) => {
            const [x, y] = POS[c.id] ?? [0, 0];
            const mine = playerBuildings[c.id];
            const tier = TIERS[Math.min(5, Math.max(1, c.wealth))];
            const plague = plagueKey[i] === '1';
            const open = openKey[i] === '1';
            return (
              <g
                key={c.id}
                id={`hn-city-${c.id}`}
                data-city={c.id}
                className="map-city"
                transform={`translate(${x} ${y}) scale(${q})`}
                onClick={cityClick(c.id)}
                onContextMenu={cityMenu(c.id)}
                style={{ cursor: 'pointer' }}
              >
                <title>{`${CITY[c.id].name}${open ? '' : ' (not yet open to your house)'}`}</title>
                <circle r={tier.r + CITY_HIT_PAD} fill="transparent" />
                {pressCue?.city === c.id && (
                  <ellipse key={pressCue.n} data-press-cue="" cx={0} cy={3} rx={tier.r + 7} ry={(tier.r + 7) * 0.58} className="map-press-cue" pointerEvents="none" />
                )}
                {plague && <circle r={tier.r + 9} className="map-plague-ring" pointerEvents="none" />}
                {mine && <Banners r={tier.r} agency={mine.agency} bank={mine.bank} workshop={mine.workshop} />}
              </g>
            );
          })}
          {/* Stacks under the units: a touch screen's larger hit area must not take a unit's tap. */}
          {stacks.map(stackEl)}
          {/* Armies (Story and Free play): recent battles and the house's condotte. */}
          <ArmyMapLayer s={s} q={q} place={battlePoint} cityAt={cityPoint} cityR={tierR} />
          {placed.filter(p => !p.under && p.u.owner !== 'player').map(unitEl)}
          {placed.filter(p => !p.under && p.u.owner === 'player').map(unitEl)}
          {/* The selected unit stays in sight over a town, but leaves the town its clicks. */}
          {placed.filter(p => p.under && p.u.id === selectedUnit?.id).map(unitEl)}
          {/* Names over everything, units included: a galley in Bruges's harbour must not hide "Bruges". */}
          {labels.map(l => {
            const open = cityOpen(s, 'player', l.id);
            const sel = selection?.kind === 'city' && selection.id === l.id;
            const hw = l.w / 2;
            return (
              <g
                key={l.id}
                data-city-label={l.id}
                className={`map-label${open ? '' : ' is-closed'}${sel ? ' is-selected' : ''}`}
                transform={`translate(${l.x} ${l.y}) scale(${sp}) translate(${l.dx} ${l.dy})${labScale !== 1 ? ` scale(${labScale})` : ''}`}
                onClick={cityClick(l.id)}
                onContextMenu={cityMenu(l.id)}
              >
                <path d={`M${-hw + 3} -6.5H${-hw - 9}L${-hw - 5} -1L${-hw - 9} 4.5H${-hw + 3}Z`} className="map-ribbon-tail" />
                <path d={`M${hw - 3} -6.5H${hw + 9}L${hw + 5} -1L${hw + 9} 4.5H${hw - 3}Z`} className="map-ribbon-tail" />
                <rect x={-hw + 1.5} y={-7} width={l.w} height={19} rx={2} className="map-ribbon-shadow" />
                <rect x={-hw} y={-9} width={l.w} height={19} rx={2} className="map-ribbon" />
                <text x={0} y={4.6} textAnchor="middle">{CITY[l.id].name}</text>
              </g>
            );
          })}
          {/* The hovered city's tag, over its name: the days there, or why the unit cannot go. */}
          {preview && !dragging && (() => {
            const [cx, cy] = POS[preview.city] ?? [0, 0];
            const r = TIERS[Math.min(5, Math.max(1, CITY[preview.city]?.wealth ?? 1))].r * spriteScale;
            const tw = Math.min(320, preview.text.length * 6.3 + 18);
            return (
              <g className={`map-preview-tag${preview.why ? ' is-no' : ''}`} pointerEvents="none" data-preview-tag={preview.city}
                transform={`translate(${cx} ${cy}) scale(${sp}) translate(0 ${-(r + 22)})`}>
                <rect x={-tw / 2 + 1.5} y={-10} width={tw} height={21} rx={4} className="map-preview-tag-shadow" />
                <rect x={-tw / 2} y={-11.5} width={tw} height={21} rx={4} className="map-preview-tag-face" />
                <text x={0} y={3.4} textAnchor="middle">{preview.text}</text>
              </g>
            );
          })()}
        </g>
      </svg>
      {stackList}
      <div className="map-zoom" ref={zoomRef}>
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Zoom in" onClick={() => zoomMiddle(1.4)}>+</button>
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Zoom out" onClick={() => zoomMiddle(1 / 1.4)}>−</button>
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Show the whole map" onClick={() => setView({ k: 1, tx: 0, ty: 0 })}>All</button>
      </div>
    </div>
  );
}
