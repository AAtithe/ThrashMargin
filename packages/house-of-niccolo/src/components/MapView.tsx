/**
 * The map: Ptolemy's sheet (public/world.svg, from map/niccolo-map) with the game drawn over it.
 * Wheel or pinch to zoom, drag to pan. Click a city or a unit to select it; with one of your units
 * selected, right-click a city (or use "Send to" and click one) to order it there.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import positionsJson from '../content/positions.json';
import { CITIES, CITY, HOUSE_COLOUR, ROUTES } from '../sim/content';
import { cityOpen, routeKey } from '../sim/map';
import type { GameState, Unit } from '../sim/types';
import { MAP, UI } from '../theme';

const W = positionsJson.width;
const H = positionsJson.height;
const POS = positionsJson.positions as unknown as Record<string, [number, number]>;
const MIN_K = 1;
const MAX_K = 9;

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

export function unitPoint(u: Unit, frac: number): [number, number] {
  if (u.at) return POS[u.at] ?? [0, 0];
  const a = POS[u.from!] ?? [0, 0];
  const b = POS[u.to!] ?? [0, 0];
  const t = u.legDays > 0 ? Math.min(1, (u.progress + frac) / u.legDays) : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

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
  const [view, setView] = useState<View>(() => centreOn(585, 375, 3.4));
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; moved: boolean; pinch: number | null } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (focus) setView(v => centreOn(focus.x, focus.y, Math.max(v.k, 2.6)));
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
    setView(v => {
      const k = Math.min(MAX_K, Math.max(MIN_K, v.k * factor));
      const r = k / v.k;
      return clampView({ k, tx: px - (px - v.tx) * r, ty: py - (py - v.ty) * r });
    });
  }, [toSheet]);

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

  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, moved: true, pinch: Math.hypot(a.x - b.x, a.y - b.y) };
    } else {
      drag.current = { x: e.clientX, y: e.clientY, moved: false, pinch: null };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !drag.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const dr = drag.current;
    if (pointers.current.size >= 2 && dr.pinch) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      zoomAt(mx, my, dist / dr.pinch);
      const [p0x, p0y] = toSheet(dr.x, dr.y);
      const [p1x, p1y] = toSheet(mx, my);
      setView(v => clampView({ ...v, tx: v.tx + (p1x - p0x), ty: v.ty + (p1y - p0y) }));
      drag.current = { x: mx, y: my, moved: true, pinch: dist };
      return;
    }
    const dx = e.clientX - dr.x;
    const dy = e.clientY - dr.y;
    if (!dr.moved && Math.hypot(dx, dy) < 5) return;
    if (!dr.moved) {
      setDragging(true);
      // Capture only once a drag has begun: capturing on press would send the click to the map, not the city.
      svgRef.current?.setPointerCapture?.(e.pointerId);
    }
    const [p0x, p0y] = toSheet(dr.x, dr.y);
    const [p1x, p1y] = toSheet(e.clientX, e.clientY);
    setView(v => clampView({ ...v, tx: v.tx + (p1x - p0x), ty: v.ty + (p1y - p0y) }));
    drag.current = { ...dr, x: e.clientX, y: e.clientY, moved: true };
  };

  const endPointer = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      setTimeout(() => { drag.current = null; }, 0);
      setDragging(false);
    }
  };

  /** A click that ended a drag is not a click. */
  const isClick = () => !drag.current?.moved;

  const k = view.k;
  const px = (n: number) => n / k;

  const selectedUnit = selection?.kind === 'unit' ? s.units.find(u => u.id === selection.id) : undefined;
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

  // Units standing in a city fan out round it, the player's first.
  const placed = useMemo(() => {
    const byCity: Record<string, Unit[]> = {};
    for (const u of s.units) if (u.at) (byCity[u.at] ??= []).push(u);
    const out: { u: Unit; x: number; y: number }[] = [];
    for (const u of s.units) {
      if (u.at) continue;
      const [x, y] = unitPoint(u, frac);
      out.push({ u, x, y });
    }
    for (const [city, list] of Object.entries(byCity)) {
      const [cx, cy] = POS[city] ?? [0, 0];
      const sorted = [...list].sort((a, b) => Number(b.owner === 'player') - Number(a.owner === 'player') || (a.id < b.id ? -1 : 1));
      sorted.forEach((u, i) => {
        const ring = 20 + Math.floor(i / 8) * 13;
        const ang = (i % 8) * (Math.PI / 4) - Math.PI / 2;
        out.push({ u, x: cx + (Math.cos(ang) * ring) / k, y: cy + (Math.sin(ang) * ring) / k });
      });
    }
    // The player's units draw last, on top.
    return out.sort((a, b) => Number(a.u.owner === 'player') - Number(b.u.owner === 'player'));
  }, [s.units, frac, k]);

  const pathLine = useMemo(() => {
    if (!selectedUnit) return null;
    const pts: [number, number][] = [];
    const [x0, y0] = unitPoint(selectedUnit, frac);
    pts.push([x0, y0]);
    if (selectedUnit.to) pts.push(POS[selectedUnit.to]);
    for (const c of selectedUnit.path) pts.push(POS[c]);
    if (pts.length < 2) return null;
    return pts.map(p => p.join(',')).join(' ');
  }, [selectedUnit, frac]);

  const routeLine = useMemo(() => {
    const r = selectedUnit?.route;
    if (!r || r.stops.length < 2) return null;
    return [...r.stops, r.stops[0]].map(st => POS[st.city].join(',')).join(' ');
  }, [selectedUnit]);

  const showLabel = (wealth: number, id: string) =>
    k >= 4.5 || (k >= 2.6 && wealth >= 3) || wealth >= 5 || selection?.id === id;

  return (
    <div className="hn-map">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid slice"
        className={dragging ? 'hn-dragging' : targeting ? 'hn-targeting' : undefined}
        role="application"
        aria-label="Map of the known world, 1460. Drag to pan, scroll or pinch to zoom."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onClick={() => { if (isClick() && !targeting) onSelect(null); }}
        onContextMenu={e => e.preventDefault()}
      >
        <g transform={`translate(${view.tx} ${view.ty}) scale(${k})`}>
          <image href={`${import.meta.env.BASE_URL}world.svg`} x={0} y={0} width={W} height={H} className="hn-paper" />
          {ROUTES.map(r => {
            const a = POS[r.a];
            const b = POS[r.b];
            if (!a || !b) return null;
            const extra = s.routeDanger[routeKey(r.a, r.b)];
            const hot = (extra && extra.until > s.day ? extra.add : 0) + r.danger > 0.02;
            return (
              <line
                key={`${r.a}-${r.b}-${r.kind}`}
                x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]}
                stroke={hot ? MAP.danger : r.kind === 'sea' ? MAP.sea : MAP.road}
                strokeWidth={hot ? 2 : 1.3}
                strokeDasharray={r.kind === 'sea' ? '5 4' : undefined}
                vectorEffect="non-scaling-stroke"
                opacity={0.75}
              />
            );
          })}
          {routeLine && (
            <polyline points={routeLine} fill="none" stroke={HOUSE_COLOUR.player} strokeWidth={3} strokeDasharray="2 5" vectorEffect="non-scaling-stroke" opacity={0.8} />
          )}
          {pathLine && (
            <polyline points={pathLine} fill="none" stroke={MAP.select} strokeWidth={3} vectorEffect="non-scaling-stroke" />
          )}
          {CITIES.map(c => {
            const [x, y] = POS[c.id] ?? [0, 0];
            const open = cityOpen(s, 'player', c.id);
            const mine = playerBuildings[c.id];
            const r = px(4.5 + c.wealth * 1.1);
            const sel = selection?.kind === 'city' && selection.id === c.id;
            const plague = s.cities[c.id].plagueUntil > s.day;
            return (
              <g
                key={c.id}
                data-city={c.id}
                onClick={e => {
                  e.stopPropagation();
                  if (!isClick()) return;
                  if (targeting) onOrder(c.id);
                  else onSelect({ kind: 'city', id: c.id });
                }}
                onContextMenu={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (selectedUnit && selectedUnit.owner === 'player') onOrder(c.id);
                }}
                style={{ cursor: 'pointer' }}
              >
                <circle cx={x} cy={y} r={px(20)} fill="transparent" />
                {sel && <circle cx={x} cy={y} r={r + px(5)} fill="none" stroke={MAP.select} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />}
                {plague && <circle cx={x} cy={y} r={r + px(3)} fill="none" stroke={MAP.plague} strokeWidth={2} strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />}
                {mine?.agency && (
                  <rect x={x - r - px(2.5)} y={y - r - px(2.5)} width={(r + px(2.5)) * 2} height={(r + px(2.5)) * 2}
                    fill="none" stroke={HOUSE_COLOUR.player} strokeWidth={mine.bank ? 3 : 2} vectorEffect="non-scaling-stroke" />
                )}
                <circle cx={x} cy={y} r={r} fill={open ? MAP.city : MAP.closed} stroke={MAP.cityRing} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
                {showLabel(c.wealth, c.id) && (
                  <text
                    x={x + r + px(5)} y={y + px(6)}
                    fontSize={px(17)}
                    fill={open ? MAP.label : MAP.closed}
                    className="hn-map-label"
                    strokeWidth={px(4)}
                    fontStyle={open ? undefined : 'italic'}
                  >
                    {CITY[c.id].name}
                  </text>
                )}
              </g>
            );
          })}
          {placed.map(({ u, x, y }) => {
            const mine = u.owner === 'player';
            const sel = selectedUnit?.id === u.id;
            const size = px(mine ? 9 : 6.5);
            const fill = HOUSE_COLOUR[u.owner];
            const stroke = sel ? MAP.select : mine ? UI.ground : 'none';
            const sw = sel ? 3 : 1.2;
            const shape =
              u.kind === 'mule' ? <rect x={x - size} y={y - size} width={size * 2} height={size * 2} /> :
              u.kind === 'cog' ? <circle cx={x} cy={y} r={size * 1.1} /> :
              u.kind === 'galley' ? <polygon points={`${x},${y - size * 1.4} ${x + size * 1.2},${y} ${x},${y + size * 1.4} ${x - size * 1.2},${y}`} /> :
              u.kind === 'company' ? <polygon points={`${x - size * 1.2},${y - size} ${x + size * 1.2},${y - size} ${x + size * 1.2},${y} ${x},${y + size * 1.4} ${x - size * 1.2},${y}`} /> :
              <circle cx={x} cy={y} r={size * 0.75} />;
            return (
              <g
                key={u.id}
                data-unit={u.id}
                fill={fill}
                stroke={stroke}
                strokeWidth={sw}
                opacity={mine ? 1 : 0.8}
                style={{ cursor: 'pointer' }}
                onClick={e => {
                  e.stopPropagation();
                  if (!isClick()) return;
                  if (targeting && u.at) onOrder(u.at);
                  else onSelect({ kind: 'unit', id: u.id });
                }}
              >
                <circle cx={x} cy={y} r={px(mine ? 15 : 10)} fill="transparent" stroke="none" />
                <g vectorEffect="non-scaling-stroke">{shape}</g>
              </g>
            );
          })}
        </g>
      </svg>
      <div className="hn-zoom">
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Zoom in" onClick={() => setView(v => {
          const r = 1.4;
          return clampView({ k: v.k * r, tx: W / 2 - (W / 2 - v.tx) * r, ty: H / 2 - (H / 2 - v.ty) * r });
        })}>+</button>
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Zoom out" onClick={() => setView(v => {
          const r = 1 / 1.4;
          return clampView({ k: v.k * r, tx: W / 2 - (W / 2 - v.tx) * r, ty: H / 2 - (H / 2 - v.ty) * r });
        })}>−</button>
        <button type="button" className="kit-btn kit-btn--small nr-btn" aria-label="Show the whole map" onClick={() => setView({ k: 1, tx: 0, ty: 0 })}>All</button>
      </div>
    </div>
  );
}

export function cityPoint(id: string): [number, number] {
  return POS[id] ?? [0, 0];
}
