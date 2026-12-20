import { memo, useMemo } from 'react';
import { PORT_BY_ID } from '../../sim/content';
import { CHART as BACKDROP, PORT_POINTS } from '../../sim/geography';
import type { PortId } from '../../sim/types';
import { KIT, LANDC, SEA } from './tokens';

/**
 * Little illustrated landmarks at the signature ports, so the chart reads as a place and not a
 * diagram: a lighthouse at Liverpool, the clock tower at London, pagodas at Foochow and Shanghai,
 * palms in the tropics, Table Mountain over the Cape, domes in Bombay and Calcutta.
 *
 * Original drawings, one line weight throughout (0.7, the same as the forts and the ships), lit
 * from the top left like the land. Each is drawn standing on its origin, about 16 units tall;
 * `AT` places it beside its port, away from the port's name.
 */
const INK = 'var(--tr-wood-edge, #3a2210)';
const LW = 0.7;
const SAIL = 'var(--tr-sail, #fbf4e2)';
const SHADE = 'var(--tr-sail-shade, #ddcca6)';

type Kind = 'lighthouse' | 'clock' | 'pagoda' | 'palms' | 'table' | 'dome';

const AT: [PortId, Kind][] = [
  ['liverpool', 'lighthouse'],
  ['london', 'clock'],
  ['foochow', 'pagoda'],
  ['shanghai', 'pagoda'],
  ['havana', 'palms'],
  ['batavia', 'palms'],
  ['colombo', 'palms'],
  ['zanzibar', 'palms'],
  ['cape_town', 'table'],
  ['bombay', 'dome'],
  ['calcutta', 'dome'],
  ['rio', 'table'],
];

/** Where the port's name sits, as a direction to keep clear of. */
const LABEL_DIR: Record<string, [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

/**
 * Each landmark stands on dry land beside its port, clear of the port's name and of the berth to
 * the north-east where ships tie up: candidate spots round the port are tried nearest first and the
 * first whose footing is on land wins. Worked out once, against the land shape itself.
 */
function placements(): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = document.createElement('canvas').getContext('2d');
  } catch {
    ctx = null;
  }
  const land = ctx ? new Path2D(BACKDROP.land.join(' ')) : null;
  const onLand = (x: number, y: number) => (ctx && land ? ctx.isPointInPath(land, x, y) : true);
  for (const [id] of AT) {
    const p = PORT_POINTS[id];
    const port = PORT_BY_ID[id];
    if (!p || !port) continue;
    const [lx, ly] = LABEL_DIR[port.labelSide] ?? LABEL_DIR.e;
    let best: [number, number] = [0, 0];
    let found = false;
    // Sweep outwards from the side opposite the name, alternating either way round.
    const base = Math.atan2(-ly, -lx);
    const order = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8];
    const L = 1.3; // tested at a typical lift, so the glyph's whole footing is on land
    const strict = [[0, 0], [-10, 0], [10, 0], [0, -12], [-7, -7], [7, -7]];
    const loose = [[0, 0], [-4, 0], [4, 0], [0, -8]];
    for (const pts of [strict, loose])
    for (const r of [14, 18, 23, 28]) {
      if (found) break;
      for (const k of order) {
        if (found) break;
        const a = base + (k * Math.PI) / 8;
        const ux = Math.cos(a), uy = Math.sin(a);
        if (ux * lx + uy * ly > 0.35) continue; // towards the name
        if (ux > 0.25 && uy < -0.25) continue; // the berth
        const x = p.x + ux * r * L, y = p.y + uy * r * L;
        const ok = pts.every(([ox, oy]) => onLand(x + ox * L, y + oy * L));
        if (ok) {
          best = [ux * r, uy * r];
          found = true;
        }
      }
      if (found) break;
    }
    if (found) out[id] = best;
  }
  return out;
}

function Lighthouse({ animate }: { animate: boolean }) {
  return (
    <g>
      <circle cx={0} cy={-15} r={6} fill={KIT.brassBright} opacity={0.35} className={animate ? 'tr-map-pulse tr-map-anim' : undefined} />
      <path d="M-4.5 0 L4.5 0 L3.5 -2 L-3.5 -2 Z" fill={KIT.rope} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
      <path d="M-3 -2 L-2 -12 L2 -12 L3 -2 Z" fill={SAIL} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
      <path d="M-2.7 -5 L2.7 -5 L2.45 -7.6 L-2.45 -7.6 Z" fill={KIT.seal} />
      <path d="M0.5 -2 L1 -12 L2 -12 L3 -2 Z" fill={SHADE} opacity={0.7} />
      <rect x={-2} y={-15} width={4} height={3} fill={KIT.brassBright} stroke={INK} strokeWidth={LW} />
      <path d="M-2.6 -15 L0 -17.6 L2.6 -15 Z" fill={KIT.seal} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
    </g>
  );
}

function Clock() {
  return (
    <g>
      <rect x={-2.6} y={-13} width={5.2} height={13} fill={LANDC.sand} stroke={INK} strokeWidth={LW} />
      <rect x={0.6} y={-13} width={2} height={13} fill={KIT.rope} opacity={0.6} />
      <circle cx={0} cy={-10} r={1.7} fill={SAIL} stroke={INK} strokeWidth={0.5} />
      <path d="M0 -10 L0 -11.2 M0 -10 L0.8 -10" stroke={INK} strokeWidth={0.4} />
      <path d="M-3 -13 L0 -19 L3 -13 Z" fill={KIT.wood} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
      <path d="M-2 -4 h4 M-2 -7 h4" stroke={INK} strokeWidth={0.35} opacity={0.6} />
    </g>
  );
}

function Pagoda() {
  const roof = (y: number, w: number) => `M${-w} ${y} Q${-w * 0.5} ${y - 0.6} ${-w * 0.45} ${y - 2.2} L${w * 0.45} ${y - 2.2} Q${w * 0.5} ${y - 0.6} ${w} ${y} Q0 ${y - 1} ${-w} ${y} Z`;
  return (
    <g>
      <rect x={-2.6} y={-4} width={5.2} height={4} fill={SAIL} stroke={INK} strokeWidth={LW} />
      <rect x={-2} y={-8.5} width={4} height={3} fill={SAIL} stroke={INK} strokeWidth={LW} />
      <rect x={-1.4} y={-12.5} width={2.8} height={2.6} fill={SAIL} stroke={INK} strokeWidth={LW} />
      <path d={roof(-3.6, 5.6)} fill={KIT.seal} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
      <path d={roof(-8, 4.6)} fill={KIT.seal} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
      <path d={roof(-12.2, 3.6)} fill={KIT.seal} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
      <line x1={0} y1={-14.4} x2={0} y2={-17} stroke={INK} strokeWidth={LW} />
    </g>
  );
}

function Palm({ x, h, lean }: { x: number; h: number; lean: number }) {
  const tx = x + lean, ty = -h;
  const frond = (a: number, len: number) => {
    const r = (a * Math.PI) / 180;
    const ex = tx + Math.cos(r) * len, ey = ty + Math.sin(r) * len;
    const cx = tx + Math.cos(r) * len * 0.5, cy = ty + Math.sin(r) * len * 0.5 - 2.2;
    return `M${tx} ${ty} Q${cx} ${cy} ${ex} ${ey}`;
  };
  return (
    <g>
      <path d={`M${x} 0 Q${x + lean * 0.2} ${-h * 0.5} ${tx} ${ty}`} fill="none" stroke={KIT.wood} strokeWidth={1.4} strokeLinecap="round" />
      <path d={`M${x} 0 Q${x + lean * 0.2} ${-h * 0.5} ${tx} ${ty}`} fill="none" stroke={INK} strokeWidth={0.35} strokeDasharray="0.8 1.2" />
      <g fill="none" stroke={LANDC.jungleDark} strokeWidth={1.5} strokeLinecap="round">
        {[200, 235, 275, 310, 345, 160].map(a => (
          <path key={a} d={frond(a, 5.5)} />
        ))}
      </g>
      <circle cx={tx} cy={ty + 0.6} r={0.9} fill={KIT.wood} />
    </g>
  );
}

function Palms() {
  return (
    <g>
      <ellipse cx={0} cy={0.2} rx={6.5} ry={1.4} fill={LANDC.sand} stroke={INK} strokeWidth={0.4} />
      <Palm x={-2.2} h={11} lean={-2.5} />
      <Palm x={2} h={13.5} lean={2.2} />
    </g>
  );
}

function Table({ animate }: { animate: boolean }) {
  return (
    <g>
      <path d="M-12 0 L-7.5 -8.5 L6.5 -9 L12 0 Z" fill={LANDC.jungle} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
      <path d="M1 -9 L6.5 -9 L12 0 L5 0 Z" fill={LANDC.jungleDark} opacity={0.8} />
      <path d="M-12 0 L-7.5 -8.5 L-4 -8.6 L-8 0 Z" fill={LANDC.sand} opacity={0.35} />
      <path d="M-7.5 -8.5 L-5 -6.5 L-2 -8.2 L1 -6.4 L4 -8 L6.5 -9" fill="none" stroke={INK} strokeWidth={0.4} opacity={0.6} />
      {/* The tablecloth: a cloud lying along the top. */}
      <path
        d="M-8.5 -8.6 q1.5 -2.6 4 -1.6 q1.6 -2.4 4.2 -0.9 q2.3 -1.9 4.4 0 q2.4 -0.6 3 1.8 Z"
        fill={SEA.foam}
        stroke={INK}
        strokeWidth={0.45}
        opacity={0.92}
        className={animate ? 'tr-map-cloth tr-map-anim' : undefined}
      />
    </g>
  );
}

function Dome() {
  return (
    <g>
      <rect x={-5} y={-4.5} width={10} height={4.5} fill={SAIL} stroke={INK} strokeWidth={LW} />
      <path d="M-1.2 0 L-1.2 -2.4 Q0 -3.6 1.2 -2.4 L1.2 0" fill={KIT.woodDark} />
      <path d="M-3.4 -4.5 Q-3.8 -9.5 0 -11.5 Q3.8 -9.5 3.4 -4.5 Z" fill={KIT.brassBright} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
      <path d="M0.6 -11 Q3.6 -9.2 3.2 -4.5 L1.4 -4.5 Q1.8 -8.6 0.6 -11 Z" fill={KIT.brass} opacity={0.8} />
      <line x1={0} y1={-11.5} x2={0} y2={-14} stroke={INK} strokeWidth={LW} />
      {[-6.4, 6.4].map(x => (
        <g key={x}>
          <rect x={x - 0.8} y={-9} width={1.6} height={9} fill={SAIL} stroke={INK} strokeWidth={0.5} />
          <path d={`M${x - 1.1} -9 L${x} -11.2 L${x + 1.1} -9 Z`} fill={KIT.brassBright} stroke={INK} strokeWidth={0.5} />
        </g>
      ))}
    </g>
  );
}

function Glyph({ kind, animate }: { kind: Kind; animate: boolean }) {
  switch (kind) {
    case 'lighthouse': return <Lighthouse animate={animate} />;
    case 'clock': return <Clock />;
    case 'pagoda': return <Pagoda />;
    case 'palms': return <Palms />;
    case 'table': return <Table animate={animate} />;
    case 'dome': return <Dome />;
  }
}

function LandmarksImpl({ lift, animate }: { lift: number; animate: boolean }) {
  const spots = useMemo(placements, []);
  // Capped: on a phone the ports grow a lot, and the spots were found for a glyph of about this size.
  const l = Math.min(lift, 1.3);
  const s = l * 1.25;
  return (
    <g pointerEvents="none">
      {AT.map(([id, kind]) => {
        const p = PORT_POINTS[id];
        const at = spots[id];
        if (!p || !at) return null;
        return (
          <g key={id} transform={`translate(${p.x + at[0] * l} ${p.y + at[1] * l}) scale(${s})`}>
            {/* A soft contact shadow so each sits on the ground rather than floating over it. */}
            <ellipse cx={1.5} cy={0.4} rx={6} ry={1.5} fill={INK} opacity={0.22} />
            <Glyph kind={kind} animate={animate} />
          </g>
        );
      })}
    </g>
  );
}

export default memo(LandmarksImpl);
