/**
 * The whole world at a glance: land, ports, every ship as a dot in her captain's colour, and the
 * part of the chart on screen as a box. Click or tap anywhere to send the chart there.
 */
import { useMemo, useRef, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { CHART as BACKDROP, PORT_POINTS, VB_HEIGHT, VB_WIDTH } from '../../sim/geography';
import { UI, HUD } from '../../theme';
import type { Captain, Ship } from '../../sim/types';
import { shipPoint } from './geo';
import { ghostPoint, type Ghost } from './fog';

export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
  worldW: number;
  worldH: number;
}

export interface MinimapProps {
  ships: Ship[];
  captains: Captain[];
  selectedShipId: string | null;
  viewerId: string | null;
  view: ViewRect | null;
  onJump: (x: number, y: number) => void;
  width?: number;
  style?: CSSProperties;
  /** Under fog of the sea: rival ships where they were last seen, drawn as faded hollow dots. */
  ghosts?: Ghost[] | null;
}

export default function Minimap({ ships, captains, selectedShipId, viewerId, view, onJump, width = 200, style, ghosts }: MinimapProps) {
  const height = Math.round((width * VB_HEIGHT) / VB_WIDTH);
  const colourOf = useMemo(() => Object.fromEntries(captains.map(c => [c.id, c.colour])), [captains]);
  const dots = ships
    .map(s => ({ s, p: shipPoint(s) }))
    .filter((d): d is { s: Ship; p: { x: number; y: number } } => d.p !== null)
    // Your own ships on top.
    .sort((a, b) => Number(a.s.ownerId === viewerId) - Number(b.s.ownerId === viewerId));

  // The visible box, wrapped onto the sheet: it can straddle the date line, so it may be two boxes.
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  if (view && view.w > 0) {
    const ww = view.worldW || VB_WIDTH;
    const w = Math.min(view.w, ww);
    const x = ((view.x % ww) + ww) % ww;
    const y = Math.max(0, view.y);
    const h = Math.min(view.h, (view.worldH || VB_HEIGHT) - y);
    boxes.push({ x, y, w: Math.min(w, ww - x), h });
    if (x + w > ww) boxes.push({ x: 0, y, w: x + w - ww, h });
  }

  const toWorld = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * VB_WIDTH, y: ((e.clientY - r.top) / r.height) * VB_HEIGHT };
  };
  const jumpFrom = (e: MouseEvent<SVGSVGElement>) => {
    const p = toWorld(e);
    onJump(p.x, p.y);
  };
  // Where the pointer last rested over the map: Enter or Space jumps there, else to the selected ship.
  const hover = useRef<{ x: number; y: number } | null>(null);
  const selected = ships.find(s => s.id === selectedShipId) ?? null;
  // Arrow keys nudge the view by a tenth of the world, for anyone not using a pointer.
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const p = hover.current ?? (selected ? shipPoint(selected) : null);
      if (p) onJump(p.x, p.y);
      return;
    }
    if (!view) return;
    const cx = view.x + view.w / 2, cy = view.y + view.h / 2;
    const step = VB_WIDTH / 10;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step / 2], ArrowDown: [0, step / 2] };
    const m = d[e.key];
    if (!m) return;
    e.preventDefault();
    onJump(cx + m[0], cy + m[1]);
  };

  return (
    <svg
      className="tr-hud-minimap"
      role="button"
      tabIndex={0}
      aria-label="Minimap: click to move the chart there. Arrow keys move the view; Enter centres on the selected ship"
      viewBox={`0 0 ${VB_WIDTH} ${VB_HEIGHT}`}
      width={width}
      height={height}
      onClick={jumpFrom}
      onMouseMove={e => (hover.current = toWorld(e))}
      onMouseLeave={() => (hover.current = null)}
      onKeyDown={onKey}
      style={{ display: 'block', cursor: 'crosshair', background: HUD.seaDeep, flex: '0 0 auto', ...style }}
    >
      <g fill={HUD.sand} stroke="none">
        {BACKDROP.land.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      <g fill={HUD.brass}>
        {Object.entries(PORT_POINTS).map(([id, p]) => (
          <circle key={id} cx={p.x} cy={p.y} r={7} opacity={0.75} />
        ))}
      </g>
      {(ghosts ?? []).map(g => {
        const p = ghostPoint(g);
        if (!p) return null;
        // Last seen, not there now: a faded dot with a ring in her colour (at 200px the sheet is an eighth
        // of chart size, so a dash would not read), under the live ones.
        return (
          <circle key={`ghost-${g.shipId}`} data-ghost={g.shipId} cx={p.x} cy={p.y} r={17} fill={colourOf[g.captainId] ?? UI.text} fillOpacity={0.28} stroke={colourOf[g.captainId] ?? UI.text} strokeWidth={6} strokeOpacity={0.7}>
            <title>{`${g.name ?? 'A rival ship'}: last seen round ${g.round}`}</title>
          </circle>
        );
      })}
      {dots.map(({ s, p }) => (
        <circle
          key={s.id}
          cx={p.x}
          cy={p.y}
          r={s.id === selectedShipId ? 22 : 15}
          fill={colourOf[s.ownerId] ?? UI.text}
          stroke={s.id === selectedShipId ? HUD.select : HUD.selectEdge}
          strokeWidth={s.id === selectedShipId ? 8 : 4}
        />
      ))}
      {boxes.map((b, i) => (
        // Two-tone, like every mark on the sea: a dark keyline under the bright face.
        <g key={i} fill="none" vectorEffect="non-scaling-stroke">
          <rect x={b.x} y={b.y} width={b.w} height={b.h} stroke={HUD.selectEdge} strokeWidth={3.5} vectorEffect="non-scaling-stroke" />
          <rect x={b.x} y={b.y} width={b.w} height={b.h} stroke={HUD.select} strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
        </g>
      ))}
    </svg>
  );
}
