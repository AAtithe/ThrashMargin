import { memo } from 'react';
import { SEA } from './tokens';

/**
 * The drifting swell, as its own HTML layer under the chart's SVG.
 *
 * Kept out of the main SVG on purpose: a pattern animated inside it would repaint the whole chart,
 * coastlines and all, every frame. Here the swell is one oversized element drifting by a CSS
 * transform, which the browser composites without repainting anything. It follows the pan exactly
 * (its offset is the pan modulo one tile) and grows with the zoom up to a cap, past which the
 * texture would turn into giant scribbles.
 */
const TILE_W = 96;
const TILE_H = 60;

function WaveLayer({ panX, panY, zoom, scale }: { panX: number; panY: number; zoom: number; scale: number }) {
  if (scale <= 0) return null;
  const k = scale * Math.min(zoom, 2.4);
  const tw = TILE_W * k;
  const th = TILE_H * k;
  // Offsets in screen pixels, in (-tile, 0], so one tile of slack either side covers the pane.
  const mod = (v: number, m: number) => ((v % m) + m) % m - m;
  const ox = mod(panX * scale, tw);
  const oy = mod(panY * scale, th);
  const layer = (id: string, extra: string, phase: number, opacity: number) => (
    <svg
      className={`tr-map-waves tr-map-anim ${extra}`}
      style={{
        position: 'absolute',
        left: ox - tw * 2,
        top: oy - th,
        width: `calc(100% + ${tw * 4}px)`,
        height: `calc(100% + ${th * 2}px)`,
        ['--tr-wave-dx' as string]: `${tw}px`,
        opacity,
      }}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern id={id} width={tw} height={th} patternUnits="userSpaceOnUse" patternTransform={`translate(${phase * tw} ${phase * th})`}>
          <g transform={`scale(${k})`} fill="none" stroke={SEA.foam} strokeLinecap="round">
            <path d="M6 14 q5 -4 10 0 t10 0" strokeWidth={0.9} />
            <path d="M52 30 q4 -3 8 0 t8 0 t8 0" strokeWidth={0.8} />
            <path d="M18 48 q5 -4 10 0" strokeWidth={0.7} />
            <path d="M70 8 q3 -2.5 6 0" strokeWidth={0.6} />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      {layer('tr-wave-a', '', 0, 0.15)}
      {layer('tr-wave-b', 'tr-map-waves-b', 0.5, 0.08)}
    </div>
  );
}

export default memo(WaveLayer);
