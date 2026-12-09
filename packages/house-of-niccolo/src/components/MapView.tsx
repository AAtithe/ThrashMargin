/**
 * The map: a painted countryside (public/terrain.svg, from scripts/build-map.mjs) with the game drawn
 * over it: dirt roads and dotted sea lanes, settlements by wealth, the house's banners, units.
 * Wheel or pinch to zoom, drag to pan (one finger or two). Click a city or a unit to select it; with
 * one of your units selected, right-click a city, long-press it on a touch screen, or use "Send to"
 * and click one, to order it there.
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
import { CITIES, CITY, ROUTES, UNIT } from '../sim/content';
import { bestEdge, cityOpen, findPath, routeKey } from '../sim/map';
import type { GameState, HouseId, Unit } from '../sim/types';
import '../map.css';

type Pt = [number, number];
type Kind = 'land' | 'sea';

const W = positionsJson.width;
const H = positionsJson.height;
const POS = positionsJson.positions as unknown as Record<string, Pt>;
const LANES = lanesJson.lanes as unknown as Record<string, Pt[]>;
const PORT_FACING = lanesJson.ports as unknown as Record<string, Pt>;
const DUSK = lanesJson.dusk as unknown as Record<string, string>;
const LANDWARD = (lanesJson as unknown as { land: Record<string, string> }).land;
const MIN_K = 1;
const MAX_K = 12;
const TERRAIN = `${import.meta.env.BASE_URL}terrain.svg`;

export type Selection = { kind: 'city'; id: string } | { kind: 'unit'; id: string } | null;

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
            <ellipse cx={1} cy={0.4} rx={2} ry={0.7} className="m-shadow" />
            <path d="M0 0.5V-17" className="map-pole" />
            {f.kind === 'agency' && <path className="map-flag" d="M0.4 -16.6H9.6L7.2 -13.6L9.6 -10.6H0.4Z" />}
            {f.kind === 'bank' && (
              <>
                <path className="map-flag" d="M0.4 -16.6H9V-9.4L4.7 -7.6L0.4 -9.4Z" />
                <circle cx={4.7} cy={-12.6} r={2} className="map-flag-coin" />
              </>
            )}
            {f.kind === 'workshop' && (
              <>
                <path className="map-flag" d="M0.4 -16.6L10.4 -13.4L0.4 -10.2Z" />
                <path className="map-flag-mark" d="M2.4 -14.6L4.8 -12.2M2.2 -12.4L4.4 -14.8" />
              </>
            )}
          </g>
        );
      })}
    </g>
  );
}

// ---------------------------------------------------------------------------------------------
// Units, in sprite units, facing right; mirrored when heading west
// ---------------------------------------------------------------------------------------------

const HOUSE_FILL: Record<HouseId, string> = {
  player: 'var(--map-house-player)',
  stpol: 'var(--map-house-stpol)',
  doria: 'var(--map-house-doria)',
  vatachino: 'var(--map-house-vatachino)',
  medici: 'var(--map-house-medici)',
};

function mule(x: number, fill: string, key: string) {
  return (
    <g key={key} transform={`translate(${x} 0)`}>
      <path d="M-3 -1V1.6M-1.6 -1V1.8M1.8 -1V1.6M3.1 -1V1.8" className="u-thin" />
      <ellipse cx={0} cy={-3} rx={4.2} ry={2.4} className="u-mule u-ink" />
      <path d="M3 -4.2L5.6 -7.2L7.4 -6.2L5.2 -3.2Z" className="u-mule u-ink" />
      <path d="M5.6 -7.2L5.4 -9.2L6.4 -7.6" className="u-mule-shade u-ink" />
      <path d="M-4 -3.4L-5.6 -1.6" className="u-thin" />
      <path d="M-3 -8.6H2.6V-4.2H-3Z" fill={fill} className="u-ink" />
      <path d="M-0.2 -8.6V-4.2" className="u-thin" />
    </g>
  );
}

/** A unit's picture; memoised, since it changes only with its kind and house. */
const UnitArt = memo(function UnitArt({ kind, fill }: { kind: Unit['kind']; fill: string }) {
  switch (kind) {
    case 'mule':
      return <g>{mule(-5.5, fill, 'm1')}{mule(5.5, fill, 'm2')}</g>;
    case 'cog':
      return (
        <g className="u-ship">
          <path d="M-11 3.2Q0 5.6 11 3.2" className="u-wake" />
          <path d="M-10 -3.4H10.6L8.4 2.6Q0 4.4 -8 2.6Z" className="u-hull u-ink" />
          <path d="M-10.6 -3.4V-6.2H-5.6V-3.4M6 -3.4V-6H10.8V-3.4" className="u-hull u-ink" />
          <path d="M0 -3.4V-22" className="u-thin" />
          <path d="M-6.4 -19.6Q0 -18.4 6.4 -19.6Q7.6 -12.4 6.4 -6.8Q0 -5.4 -6.4 -6.8Q-7.6 -12.4 -6.4 -19.6Z" fill={fill} className="u-ink" />
          <path d="M-2 -19V-7M2 -19V-7" className="u-thin" opacity={0.5} />
          <path d="M0 -22L5.6 -20.6L0 -19.2Z" fill={fill} className="u-ink" />
        </g>
      );
    case 'galley':
      return (
        <g className="u-ship">
          <path d="M-15 3.4Q0 5 15 3.4" className="u-wake" />
          <path d="M-12 -0.6L-15 4.6M-7.5 -0.4L-9.5 5M-3 -0.4L-4.5 5.2M1.5 -0.4L0.5 5.2M6 -0.4L5.5 5" className="u-thin" />
          <path d="M-14 -2.4H12L16 -4.6L13.6 1.2H-12.6Z" className="u-hull u-ink" />
          <path d="M1 -2.4V-18" className="u-thin" />
          <path d="M1.4 -18L-11 -3.6H9.4Z" fill={fill} className="u-ink" />
          <path d="M-14 -2.4L-16.4 -4.4" className="u-thin" />
        </g>
      );
    case 'company':
      return (
        <g>
          <path d="M-7 1.6L-4.6 -15M7.2 1.6L4.4 -15" className="u-thin" />
          <path d="M0 2V-23" className="u-ink" fill="none" />
          <path d="M0.4 -22.6H12L9.4 -19.4L12 -16.2H0.4Z" fill={fill} className="u-ink" />
          <path d="M-5.6 -11H5.6V-4.2Q5.6 1 0 3.4Q-5.6 1 -5.6 -4.2Z" fill={fill} className="u-ink" />
          <path d="M-3.8 -8.6L0 -4.4L3.8 -8.6" className="u-thin" stroke="var(--map-flag-mark)" />
        </g>
      );
    default:
      return (
        <g>
          <path d="M-4.8 1.6Q-4 -6 -1.8 -9.2H1.8Q4 -6 4.8 1.6Z" fill={fill} className="u-ink" />
          <circle cx={0} cy={-11.6} r={3.1} fill={fill} className="u-ink" />
          <circle cx={0.9} cy={-11.2} r={1.5} className="u-face" />
          <path d="M3.4 -4L6.6 -7.2" className="u-thin" />
        </g>
      );
  }
});

/**
 * Where units standing in a city wait: trains and companies on dry land, ships on the water, away
 * from the towns next door and from straight below (where the name goes). From the build's table of
 * how much land lies each way (map-lanes.json `land`, 16 directions from east, clockwise). The best
 * directions first, at least 45 degrees apart; a crowd beyond them takes a second ring.
 */
function fanAngles(city: string, sea: boolean): number[] {
  const land = LANDWARD[city] ?? '9999999999999999';
  const [cx, cy] = POS[city] ?? [0, 0];
  const near = CITIES.filter(o => o.id !== city).map(o => POS[o.id] ?? [0, 0]).filter(([ox, oy]) => Math.hypot(ox - cx, oy - cy) < 30);
  const scored: { i: number; a: number; score: number }[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const dry = Number(land[i]) / 9;
    let score = 3 * (sea ? 1 - dry : dry);
    const below = Math.sin(a);
    if (below > 0.5) score -= 2.4 * (below - 0.5);
    score -= 0.15 * below;
    // Where a unit stands at the usual zooms, 8 to 14 sheet units out: not on the next town.
    for (const out of [8, 11, 14]) {
      const px = cx + Math.cos(a) * out, py = cy + Math.sin(a) * out;
      for (const [ox, oy] of near) {
        const d = Math.hypot(px - ox, py - oy);
        if (d < 10) score -= 1.4 * (1 - d / 10);
      }
    }
    scored.push({ i, a, score });
  }
  scored.sort((p, q) => q.score - p.score || p.i - q.i);
  const best = scored[0].score;
  const out: typeof scored = [];
  for (const c of scored) {
    if (out.length >= 2 && c.score < best - 1.6) break;
    if (out.every(o => Math.min((o.i - c.i + 16) % 16, (c.i - o.i + 16) % 16) >= 2)) out.push(c);
  }
  return out.map(o => o.a);
}
const FANS: Record<string, { land: number[]; sea: number[] }> = {};
for (const c of CITIES) FANS[c.id] = { land: fanAngles(c.id, false), sea: fanAngles(c.id, true) };

/** A unit's hit circle, in sprite units before its own size: radius, and its centre above the feet. */
const UNIT_HIT_R = 14;
const UNIT_HIT_CITY_R = 10;
const UNIT_HIT_Y = -6;
/** The city's hit circle is its tier radius plus this. */
const CITY_HIT_PAD = 6;

/**
 * How far out a unit standing in a city must stand, in sprite units, so that its hit circle stays
 * clear of the city's: a click on the town always selects the town.
 */
function standOff(cityR: number, ang: number, size: number, start: number): number {
  const hr = UNIT_HIT_CITY_R * size, hy = UNIT_HIT_Y * size;
  let ring = start;
  while (Math.hypot(Math.cos(ang) * ring, Math.sin(ang) * ring + hy) - hr < cityR + CITY_HIT_PAD + 1.5) ring += 1;
  return ring;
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
  s, selection, onSelect, onOrder, targeting, frac, focus,
}: {
  s: GameState;
  selection: Selection;
  onSelect: (sel: Selection) => void;
  /** Right-click (or a click while targeting) on a city with one of your units selected. */
  onOrder: (city: string) => void;
  targeting: boolean;
  /** Fraction of the current day elapsed, so units glide between ticks. */
  frac: number;
  /** Centre the view here when it changes. */
  focus: { x: number; y: number; n: number } | null;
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
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; id: number } | null>(null);
  /**
   * Until when clicks are swallowed: the release after a long press raises a click on the city
   * (sometimes after the gesture has been forgotten), which would select it as well as order to it.
   */
  const swallowUntil = useRef(0);
  /** The city a long press just ordered a unit to, for a moment's ring. */
  const [pressCue, setPressCue] = useState<{ city: string; n: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  // The latest selected unit and order handler, for a long press that fires a render or two later.
  const selectedRef = useRef<Unit | undefined>(undefined);
  const onOrderRef = useRef(onOrder);
  const dusk = useDusk();
  const terrain = useTerrain(dusk);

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
    if (focus) setView(v => centreOn(focus.x, focus.y, Math.max(v.k, 4)));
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
        const fire = () => {
          press.current = null;
          if (selectedRef.current?.owner !== 'player') return;
          if (drag.current) drag.current.moved = true;
          swallowUntil.current = performance.now() + LONG_PRESS_SWALLOW_MS;
          onOrderRef.current(city);
          setPressCue(c => ({ city, n: (c?.n ?? 0) + 1 }));
          navigator.vibrate?.(12);
        };
        press.current = { id: e.pointerId, timer: setTimeout(fire, LONG_PRESS_MS) };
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
  /** Strokes with vector-effect non-scaling-stroke are measured in screen pixels already. */
  const u = 1;

  const selectedUnit = selection?.kind === 'unit' ? s.units.find(x => x.id === selection.id) : undefined;
  selectedRef.current = selectedUnit;
  onOrderRef.current = onOrder;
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
          <circle r={8.5} className={`map-danger-badge${soft}`} />
          {r.kind === 'sea' ? (
            <>
              <path d="M-4 -1.2A4 4 0 1 1 4 -1.2V1.4H-4Z" className={`map-danger-skull${soft}`} />
              <circle cx={-1.6} cy={-1.4} r={1.1} className="map-danger-badge" stroke="none" />
              <circle cx={1.6} cy={-1.4} r={1.1} className="map-danger-badge" stroke="none" />
              <path d="M-2.6 2.6V4.6M0 2.6V4.6M2.6 2.6V4.6" className={`map-danger-mark${soft}`} />
            </>
          ) : (
            <path d="M-4.6 -4.6L4.6 4.6M4.6 -4.6L-4.6 4.6M-5 2.4L-2.4 5M5 2.4L2.4 5" className={`map-danger-mark${soft}`} />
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
      pts.push(...tail(legLane(selectedUnit), legT(selectedUnit, frac)));
      at = selectedUnit.to;
    } else if (at) {
      pts.push(POS[at]);
    }
    for (const c of selectedUnit.path) {
      if (!at) break;
      pts.push(...laneOf(at, c, hopKind(selectedUnit, at, c)).pts.slice(1));
      at = c;
    }
    return pts.length >= 2 ? linePoints(pts) : null;
  }, [selectedUnit, frac]);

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

  // Units standing in a city wait round it on land (ships on the water), the player's first. Laid out
  // again only when who stands where changes, not on every tick (the names' placement follows it).
  const unitsRef = useRef(s.units);
  unitsRef.current = s.units;
  const standKey = s.units.filter(x => x.at).map(x => `${x.id}@${x.at}`).join('|');
  const standingSlots = useMemo(() => {
    const byCity: Record<string, Unit[]> = {};
    for (const x of unitsRef.current) if (x.at) (byCity[x.at] ??= []).push(x);
    const out: { u: Unit; x: number; y: number; flip: boolean; inCity: true }[] = [];
    for (const [city, list] of Object.entries(byCity)) {
      const [cx, cy] = POS[city] ?? [0, 0];
      const r = TIERS[Math.min(5, Math.max(1, CITY[city]?.wealth ?? 1))].r;
      const fans = FANS[city] ?? { land: [-Math.PI / 2], sea: [-Math.PI / 2] };
      const sorted = [...list].sort((a, b) => Number(b.owner === 'player') - Number(a.owner === 'player') || (a.id < b.id ? -1 : 1));
      const used = { land: 0, sea: 0 };
      for (const x of sorted) {
        const medium = UNIT[x.kind].medium === 'sea' && PORT_FACING[city] ? 'sea' : 'land';
        const fan = fans[medium];
        const n = used[medium]++;
        const ang = fan[n % fan.length];
        const size = x.owner === 'player' ? 1.3 : 0.95;
        const ring = standOff(r, ang, size, r + 8) + Math.floor(n / fan.length) * 22;
        out.push({ u: x, x: cx + Math.cos(ang) * ring * q, y: cy + Math.sin(ang) * ring * q, flip: Math.cos(ang) < -0.2, inCity: true });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [standKey, q]);
  // The same places, with each unit as it is now (its name and hold may have changed).
  const standing = useMemo(() => {
    const now = new Map(s.units.map(x => [x.id, x]));
    return standingSlots.map(p => ({ ...p, u: now.get(p.u.id) ?? p.u }));
  }, [standingSlots, s.units]);

  // Units on the road follow their lane; the player's draw last, on top.
  const placed = useMemo(() => {
    const out: { u: Unit; x: number; y: number; flip: boolean; inCity?: boolean; under?: boolean }[] = [...standing];
    for (const x of s.units) {
      if (x.at || !x.from || !x.to) continue;
      const lane = legLane(x);
      const t = legT(x, frac);
      const [px, py] = along(lane, t);
      const [ax] = along(lane, Math.max(0, t - 0.02));
      const [bx] = along(lane, Math.min(1, t + 0.02));
      // Passing over a town (leaving or reaching it), a unit draws beneath the town, so a click on the
      // town still finds the town; the rest of the unit still takes its own clicks.
      const size = x.owner === 'player' ? 1.3 : 0.95;
      const hy = py + UNIT_HIT_Y * size * q, hr = UNIT_HIT_R * size * q;
      const under = CITIES.some(c => {
        const [cx, cy] = POS[c.id] ?? [0, 0];
        return Math.hypot(px - cx, hy - cy) < hr + (TIERS[Math.min(5, Math.max(1, c.wealth))].r + CITY_HIT_PAD) * q;
      });
      out.push({ u: x, x: px, y: py, flip: bx < ax, under });
    }
    return out.sort((a, b) => Number(a.u.owner === 'player') - Number(b.u.owner === 'player') || a.y - b.y);
  }, [standing, s.units, frac, q]);

  // Names on banners: the most important first, each beside its own town where it covers no other
  // name, no other town and no unit waiting in a town, and inside the visible map. A banner that
  // cannot find such a place within one and a half banner heights of its anchor (below its town, or
  // above it) is left out at this zoom; the selected city's always shows. On a narrow map banners are
  // smaller and fewer. Laid out in screen pixels: sheet units times zoomPx.
  const narrow = box.w < 600;
  const labScale = narrow ? 0.8 : 1;
  const labels = useMemo(() => {
    const lab = labScale;
    const show = (wealth: number, id: string) =>
      selection?.id === id || (narrow
        ? zoomPx >= 3.4 || (zoomPx >= 2.6 && wealth >= 3) || (zoomPx >= 1.8 && wealth >= 4) || (zoomPx >= 1 && wealth >= 5)
        : zoomPx >= 2.4 || (zoomPx >= 1.3 && wealth >= 3) || wealth >= 5);
    const order = [...CITIES].sort((a, b) =>
      Number(selection?.id === b.id) - Number(selection?.id === a.id) || b.wealth - a.wealth || (a.id < b.id ? -1 : 1));
    type Box = { x0: number; y0: number; x1: number; y1: number };
    const hit = (b: Box, o: Box) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0;
    // The visible map, in the same pixels (the svg is centred on the sheet by slice).
    const vx0 = (W / 2 - box.w / (2 * s0) - view.tx) * s0, vx1 = (W / 2 + box.w / (2 * s0) - view.tx) * s0;
    const vy0 = (H / 2 - box.h / (2 * s0) - view.ty) * s0, vy1 = (H / 2 + box.h / (2 * s0) - view.ty) * s0;
    const EDGE = 6;
    // Every town's houses, and every unit waiting in a town, are in the way of other towns' names.
    const towns: { id: string; b: Box }[] = CITIES.map(c => {
      const [x, y] = POS[c.id];
      const r = TIERS[Math.min(5, Math.max(1, c.wealth))].r * spriteScale;
      return { id: c.id, b: { x0: x * zoomPx - r * 0.85, x1: x * zoomPx + r * 0.85, y0: y * zoomPx - r * 0.9, y1: y * zoomPx + r * 0.55 } };
    });
    const units: Box[] = standingSlots.map(p => {
      const sz = (p.u.owner === 'player' ? 1.3 : 0.95) * spriteScale;
      return { x0: p.x * zoomPx - 12 * sz, x1: p.x * zoomPx + 12 * sz, y0: p.y * zoomPx - 22 * sz, y1: p.y * zoomPx + 3 * sz };
    });
    const placedBoxes: Box[] = [{ x0: vx1 - box.zw - 4, x1: vx1, y0: vy1 - box.zh - 4, y1: vy1 }];
    const out: { id: string; x: number; y: number; dx: number; dy: number; w: number }[] = [];
    const h = 20 * lab;
    const cap = 1.5 * h;
    const nudges: [number, number][] = [[0, 0], [0, 0.75], [0.75, 0], [-0.75, 0], [0.75, 0.6], [-0.75, 0.6], [0, 1.5], [1.5, 0], [-1.5, 0], [1.1, 1.1], [-1.1, 1.1]];
    for (const c of order) {
      if (!show(c.wealth, c.id)) continue;
      const selected = selection?.id === c.id;
      const [x, y] = POS[c.id];
      const sx = x * zoomPx, sy = y * zoomPx;
      // Far outside the visible map: nothing to place.
      if (!selected && (sx < vx0 - 60 || sx > vx1 + 60 || sy < vy0 - 60 || sy > vy1 + 60)) continue;
      const name = CITY[c.id].name;
      const w = Math.round(name.length * 7.4 + 16);
      const hw = (w / 2 + 9) * lab;
      const r = TIERS[Math.min(5, Math.max(1, c.wealth))].r * spriteScale;
      const anchors: [number, number][] = [[0, r * 0.6 + 14 * lab], [0, -r * 1.05 - 12 * lab]];
      const boxAt = (dx: number, dy: number): Box => ({ x0: sx + dx - hw, x1: sx + dx + hw, y0: sy + dy - 10 * lab, y1: sy + dy + 13 * lab });
      /** Moved inside the visible map, or null if that takes it too far from where it belongs. */
      const inside = (dx: number, dy: number, limit: number): [number, number] | null => {
        const b = boxAt(dx, dy);
        const mx = b.x0 < vx0 + EDGE ? vx0 + EDGE - b.x0 : b.x1 > vx1 - EDGE ? vx1 - EDGE - b.x1 : 0;
        const my = b.y0 < vy0 + EDGE ? vy0 + EDGE - b.y0 : b.y1 > vy1 - EDGE ? vy1 - EDGE - b.y1 : 0;
        return Math.hypot(mx, my) <= limit ? [dx + mx, dy + my] : null;
      };
      let at: [number, number] | null = null;
      search: for (const [ax, ay] of anchors) {
        for (const [nx, ny] of nudges) {
          if (Math.hypot(nx, ny) * h > cap + 0.01) continue;
          const moved = inside(ax + nx * h, ay + ny * h, cap);
          if (!moved) continue;
          const b = boxAt(moved[0], moved[1]);
          if (placedBoxes.some(o => hit(b, o))) continue;
          if (towns.some(t => t.id !== c.id && hit(b, t.b))) continue;
          if (units.some(o => hit(b, o))) continue;
          at = moved;
          break search;
        }
      }
      if (!at && selected) at = inside(anchors[0][0], anchors[0][1], 3 * h) ?? anchors[0];
      if (!at) continue;
      placedBoxes.push(boxAt(at[0], at[1]));
      out.push({ id: c.id, x, y, dx: at[0], dy: at[1], w });
    }
    return out;
  }, [zoomPx, spriteScale, selection, narrow, labScale, box, s0, view.tx, view.ty, standingSlots]);

  const cityClick = (id: string) => (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isClick()) return;
    if (targeting) onOrder(id);
    else onSelect({ kind: 'city', id });
  };
  const cityMenu = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // A touch screen's long press raises a context menu too; the long press has its own timer.
    if (drag.current?.touch) return;
    if (selectedUnit && selectedUnit.owner === 'player') onOrder(id);
  };

  const unitEl = ({ u: x, x: px, y: py, flip, inCity, under }: (typeof placed)[number]) => {
    const mine = x.owner === 'player';
    const sel = selectedUnit?.id === x.id;
    const size = mine ? 1.3 : 0.95;
    return (
      <g
        key={x.id}
        id={`hn-unit-${x.id}`}
        data-unit={x.id}
        className={mine ? 'map-unit' : 'map-unit map-unit--rival'}
        transform={`translate(${px} ${py}) scale(${q * size})`}
        style={{ cursor: 'pointer' }}
        pointerEvents={under && sel ? 'none' : undefined}
        onClick={e => {
          e.stopPropagation();
          if (!isClick()) return;
          if (targeting && x.at) onOrder(x.at);
          else onSelect({ kind: 'unit', id: x.id });
        }}
      >
        <title>{`${x.name} (${UNIT[x.kind].name})`}</title>
        <circle r={inCity ? UNIT_HIT_CITY_R : UNIT_HIT_R} cy={UNIT_HIT_Y} fill="transparent" />
        {sel && <ellipse cx={0} cy={1.5} rx={14} ry={6} className="u-sel" pointerEvents="none" />}
        <ellipse cx={1} cy={1.8} rx={9} ry={2.4} className="m-shadow" pointerEvents="none" />
        <g transform={flip ? 'scale(-1 1)' : undefined} pointerEvents="none">
          <UnitArt kind={x.kind} fill={HOUSE_FILL[x.owner]} />
        </g>
      </g>
    );
  };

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
        className={`hn-map-live${dragging ? ' hn-dragging' : targeting ? ' hn-targeting' : ''}`}
        role="application"
        aria-label="Map of the known world, 1460. Drag to pan, scroll or pinch to zoom. With a unit selected, right-click or long-press a city to send it there."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onClick={() => { if (isClick() && !targeting) onSelect(null); }}
        onContextMenu={e => e.preventDefault()}
      >
        <g transform={transform}>
          {pathLine && (
            <>
              <polyline points={pathLine} className="map-path-edge" strokeWidth={8 * u} vectorEffect="non-scaling-stroke" />
              <polyline points={pathLine} className="map-path" strokeWidth={3.2 * u} strokeDasharray={`${10 * u} ${6 * u}`} vectorEffect="non-scaling-stroke" />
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
          {placed.filter(p => !p.under && p.u.owner !== 'player').map(unitEl)}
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
          {placed.filter(p => !p.under && p.u.owner === 'player').map(unitEl)}
          {/* The selected unit stays in sight over a town, but leaves the town its clicks. */}
          {placed.filter(p => p.under && p.u.id === selectedUnit?.id).map(unitEl)}
        </g>
      </svg>
      <div className="map-zoom" ref={zoomRef}>
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Zoom in" onClick={() => zoomMiddle(1.4)}>+</button>
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Zoom out" onClick={() => zoomMiddle(1 / 1.4)}>−</button>
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Show the whole map" onClick={() => setView({ k: 1, tx: 0, ty: 0 })}>All</button>
      </div>
    </div>
  );
}
