import { memo } from 'react';
import { VB_HEIGHT, VB_WIDTH } from '../../sim/geography';

/**
 * Fog of the sea (bible 8.1), the chart's side: a soft veil over every water beyond the viewer's
 * sight, with a clear, feathered circle round each of their ships and each port they see from.
 *
 * Painted once per change, not per frame: one SVG mask (a white sheet with a soft black hole per
 * sight point, in every world copy on screen) over a flat wash of `--tr-sea-fog` and a tiled layer of
 * thicker wisps. The wisps drift slowly by a CSS transform under `tr-map-anim`, so Motion off and
 * prefers-reduced-motion leave them still; nothing here re-renders while the chart pans, since its
 * props only change when a ship moves, sight changes, or the pan crosses into another world copy.
 * Mode-aware through the token (light mist by day, dark haze by night). Takes no pointer.
 */

/** One drifting tile of wisps, in chart units (the drift moves exactly one tile, so it loops). */
const TILE_W = 640;
const TILE_H = 420;
const WISPS: [number, number, number, number, number][] = [
  // cx, cy, rx, ry, opacity
  [90, 70, 150, 42, 0.55],
  [380, 40, 120, 30, 0.4],
  [540, 150, 170, 46, 0.5],
  [210, 210, 190, 50, 0.45],
  [470, 300, 140, 38, 0.5],
  [80, 340, 160, 44, 0.42],
  [320, 390, 120, 28, 0.35],
];

function SeaFog({
  centres,
  radius,
  offsetsKey,
}: {
  /** Sight points in chart units (one world copy); repeated into every copy on screen. */
  centres: { x: number; y: number }[];
  /** Clear radius in chart units. */
  radius: number;
  /** The world copies on screen, as `copies.join(',')` (offsets in chart units). */
  offsetsKey: string;
}) {
  const offsets = offsetsKey.split(',').map(Number).filter(Number.isFinite);
  if (!offsets.length) return null;
  const x0 = Math.min(...offsets);
  const w = Math.max(...offsets) + VB_WIDTH - x0;
  const r = Math.max(20, radius);
  // A wide feathered edge (at least 20 units, about a quarter of the radius), so sight fades out
  // into the haze rather than ending at a hard ring.
  const feather = Math.max(20, r * 0.28);
  const solid = Math.max(0, (r - feather) / r);
  return (
    <g pointerEvents="none" data-sea-fog="" aria-hidden="true">
      <defs>
        <radialGradient id="tr-sea-fog-hole">
          <stop offset="0" stopColor="#000" stopOpacity={1} />
          <stop offset={solid} stopColor="#000" stopOpacity={1} />
          <stop offset={solid + (1 - solid) * 0.55} stopColor="#000" stopOpacity={0.55} />
          <stop offset="1" stopColor="#000" stopOpacity={0} />
        </radialGradient>
        <mask id="tr-sea-fog-mask" maskUnits="userSpaceOnUse" x={x0} y={0} width={w} height={VB_HEIGHT}>
          <rect x={x0} y={0} width={w} height={VB_HEIGHT} fill="#fff" />
          {offsets.map(o =>
            centres.map((c, i) => (
              <circle key={`${o}:${i}`} cx={c.x + o} cy={c.y} r={r} fill="url(#tr-sea-fog-hole)" data-sea-fog-hole="" />
            )),
          )}
        </mask>
        <pattern id="tr-sea-fog-wisps" patternUnits="userSpaceOnUse" width={TILE_W} height={TILE_H}>
          {WISPS.map(([cx, cy, rx, ry, op], i) => (
            <g key={i} opacity={op * 0.6}>
              <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#tr-sea-fog-wisp)" />
              {/* The same wisp wrapped round the tile's edge, so the tiling never shows a seam. */}
              {cx + rx > TILE_W && <ellipse cx={cx - TILE_W} cy={cy} rx={rx} ry={ry} fill="url(#tr-sea-fog-wisp)" />}
              {cx - rx < 0 && <ellipse cx={cx + TILE_W} cy={cy} rx={rx} ry={ry} fill="url(#tr-sea-fog-wisp)" />}
            </g>
          ))}
        </pattern>
        <radialGradient id="tr-sea-fog-wisp">
          <stop offset="0" stopColor="var(--tr-sea-fog, rgba(196,214,222,.55))" stopOpacity={1} />
          <stop offset="1" stopColor="var(--tr-sea-fog, rgba(196,214,222,.55))" stopOpacity={0} />
        </radialGradient>
      </defs>
      <g mask="url(#tr-sea-fog-mask)">
        <rect x={x0} y={0} width={w} height={VB_HEIGHT} fill="var(--tr-sea-fog, rgba(196,214,222,.55))" />
        <g className="tr-map-fogdrift tr-map-anim">
          <rect x={x0} y={0} width={w + TILE_W} height={VB_HEIGHT} fill="url(#tr-sea-fog-wisps)" />
        </g>
      </g>
    </g>
  );
}

export default memo(SeaFog);
