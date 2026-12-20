/**
 * The whole world at a glance: land, ports, every ship as a dot in her captain's colour, and the
 * part of the chart on screen as a box. Click or tap anywhere to send the chart there.
 */
import { useMemo, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { CHART as BACKDROP, PORT_POINTS, VB_HEIGHT, VB_WIDTH } from '../../sim/geography';
import { UI, HUD } from '../../theme';
import type { Captain, Ship } from '../../sim/types';
import { shipPoint } from './geo';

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
}

export default function Minimap({ ships, captains, selectedShipId, viewerId, view, onJump, width = 200, style }: MinimapProps) {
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

  const jumpFrom = (e: MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onJump(((e.clientX - r.left) / r.width) * VB_WIDTH, ((e.clientY - r.top) / r.height) * VB_HEIGHT);
  };
  // Arrow keys nudge the view by a tenth of the world, for anyone not using a pointer.
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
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
      aria-label="Minimap: click to move the chart there"
      viewBox={`0 0 ${VB_WIDTH} ${VB_HEIGHT}`}
      width={width}
      height={height}
      onClick={jumpFrom}
      onKeyDown={onKey}
      style={{ display: 'block', cursor: 'crosshair', background: HUD.seaDeep, border: `2px solid ${HUD.brass}`, borderRadius: 3, flex: '0 0 auto', ...style }}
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
      {dots.map(({ s, p }) => (
        <circle
          key={s.id}
          cx={p.x}
          cy={p.y}
          r={s.id === selectedShipId ? 22 : 15}
          fill={colourOf[s.ownerId] ?? UI.text}
          stroke={s.id === selectedShipId ? HUD.select : HUD.woodEdge}
          strokeWidth={s.id === selectedShipId ? 8 : 4}
        />
      ))}
      {boxes.map((b, i) => (
        <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke={HUD.select} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
