import { memo } from 'react';
import { MARK } from './tokens';

/**
 * The weather on the chart: a storm cell over each leg the season makes dangerous (the sim's own
 * `stormRating`, read by the caller), drifting slowly up and down its lane with rain falling under
 * it, and on the season's worst water an occasional flash of lightning.
 *
 * Presentation only. Every moving part carries `tr-map-anim`: with Motion off or reduced motion the
 * cell sits still over its stretch of sea, the rain hangs as streaks, and the flash never shows.
 */

/** A soft, dark rain cloud's shadow on the water. Rendered once in the chart's <defs>. */
export function WeatherDefs() {
  return (
    <radialGradient id="tr-storm-cell">
      <stop offset="0" stopColor="var(--tr-storm-cell, var(--tr-storm-ink, #1c2632))" stopOpacity={0.42} />
      <stop offset="0.55" stopColor="var(--tr-storm-cell, var(--tr-storm-ink, #1c2632))" stopOpacity={0.2} />
      <stop offset="1" stopColor="var(--tr-storm-cell, var(--tr-storm-ink, #1c2632))" stopOpacity={0} />
    </radialGradient>
  );
}

function StormCellImpl({
  x,
  y,
  ux,
  uy,
  severe,
  lift,
  seed,
  animate = true,
}: {
  /** False holds the cell still (off the visible pane, say): no drift, the rain hanging, no flash. */
  animate?: boolean;
  /** Where the cell sits: a third of the way along the leg. */
  x: number;
  y: number;
  /** The leg's direction as a unit vector, so the drift follows the lane. */
  ux: number;
  uy: number;
  severe: boolean;
  lift: number;
  /** Puts each cell's drift and flash out of step with the others. */
  seed: number;
}) {
  const s = Math.min(lift, 1.6);
  const reach = severe ? 16 : 11;
  const dur = 19 + (seed % 7) * 1.7;
  const flashDur = 9 + (seed % 5) * 2.3;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} pointerEvents="none">
      <g
        className={animate ? 'tr-map-storm tr-map-anim' : undefined}
        style={{
          ['--tr-sdx' as string]: `${(ux * reach).toFixed(2)}px`,
          ['--tr-sdy' as string]: `${(uy * reach).toFixed(2)}px`,
          animationDuration: `${dur}s`,
          animationDelay: `${-(seed % 11) * 1.9}s`,
        }}
      >
        {/* The cell's shadow on the sea, wider for the worst weather. */}
        <ellipse cx={0} cy={2} rx={severe ? 34 : 26} ry={severe ? 17 : 13} fill="url(#tr-storm-cell)" />
        {/* By lantern light a dark shadow vanishes on the dark sea: a faint pale haze of rain instead. */}
        <ellipse className="tr-map-lm-glow" cx={0} cy={3} rx={severe ? 28 : 21} ry={severe ? 12 : 9} fill="url(#tr-lm-glow)" />
        {/* Rain: slanted streaks, falling while motion is on. */}
        {/* One path for the five streaks, so the falling rain is one animation, not five. */}
        <path
          d={[-11, -6, -1, 4, 9].map((rx, i) => `M${rx} ${-2 + (i % 2) * 2} L${rx - 3} ${9 + (i % 2) * 2}`).join(' ')}
          stroke={MARK.stormInk}
          strokeWidth={0.8}
          strokeLinecap="round"
          strokeDasharray="3 2.4"
          fill="none"
          opacity={0.7}
          className={animate ? 'tr-map-rain tr-map-anim' : undefined}
          style={animate ? { animationDuration: `${0.7 + (seed % 3) * 0.12}s` } : undefined}
        />
        {/* The cloud itself, over its rain. */}
        <g transform="translate(0 -10)">
          <path
            d="M-13 2 Q-14 -4.5 -7 -4.5 Q-4.6 -11 2 -9 Q9 -12.5 11.5 -4.5 Q17 -3.5 15 2 Z"
            fill={MARK.storm}
            stroke={MARK.stormInk}
            strokeWidth={1.1}
            strokeLinejoin="round"
            opacity={0.95}
          />
          {/* Lit top, shaded belly (light from the top left). */}
          <path d="M-9 0.5 Q0 3 12 0.5 Q13.5 1.5 15 2 L-13 2 Z" fill={MARK.stormInk} opacity={0.22} />
          <path d="M-9 0.5 Q0 3 12 0.5" fill="none" stroke={MARK.stormInk} strokeWidth={0.5} opacity={0.5} />
          {severe && (
            <>
              <path d="M2 4 L-1 9 L2 9 L0 14" fill="none" stroke={MARK.stormInk} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
              <path d="M2 4 L-1 9 L2 9 L0 14" fill="none" stroke={MARK.lightning} strokeWidth={1.1} strokeLinejoin="round" strokeLinecap="round" />
            </>
          )}
        </g>
        {severe && animate && (
          <g className="tr-map-flash tr-map-anim" style={{ animationDuration: `${flashDur}s`, animationDelay: `${-(seed % 13) * 0.9}s` }}>
            <ellipse cx={0} cy={-6} rx={22} ry={14} fill={MARK.lightning} opacity={0.45} />
            <path d="M3 -4 L-2 4 L2 4 L-2 13" fill="none" stroke={MARK.lightning} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
          </g>
        )}
      </g>
      <title>{severe ? 'The worst weather of the season' : 'Stormy this season'}</title>
    </g>
  );
}

export const StormCell = memo(StormCellImpl);
