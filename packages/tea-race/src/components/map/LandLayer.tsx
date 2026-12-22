import { memo } from 'react';
import { CHART as BACKDROP, VB_HEIGHT, VB_WIDTH } from '../../sim/geography';
import { KIT, LANDC, SEA } from './tokens';

/**
 * The chart's coasts and land, painted soft.
 *
 * The blurred work (shallows glow, the land's shadow on the water, inland relief) is baked once into
 * bitmaps by `bake.ts`; this layer places those images and adds the few crisp vector strokes that
 * must stay sharp at any zoom: one foam line at the shore, the sand rim, the land's own edge.
 * Until the bake lands (a few frames after mount) a plain vector fallback stands in.
 *
 * Drawn in two passes over every copy of the world (water under all copies, then the land of all
 * copies) so a copy's glow can never paint over its neighbour's coast at the date line. `offsets`
 * is a comma-joined string so the memo compares by value and a pan never re-renders the coasts.
 */
const LAND_D = BACKDROP.land.join(' ');

/** Shared defs: the land shape and its clip. Render once inside <defs>. */
export function LandDefs() {
  return (
    <>
      <path id="tr-land-shape" d={LAND_D} />
      <clipPath id="tr-land-clip" clipPathUnits="userSpaceOnUse">
        <path d={LAND_D} />
      </clipPath>
    </>
  );
}

const use = '#tr-land-shape';

function SeaBandsImpl({ offsets, under }: { offsets: string; under: string | null }) {
  const xs = offsets.split(',').map(Number);
  return (
    <g pointerEvents="none" fill="none" strokeLinejoin="round" strokeLinecap="round">
      {xs.map(x => (
        <g key={x} transform={`translate(${x} 0)`}>
          {under ? (
            <image href={under} x={0} y={0} width={VB_WIDTH} height={VB_HEIGHT} preserveAspectRatio="none" />
          ) : (
            <>
              <use href={use} stroke={SEA.shallow} strokeWidth={14} opacity={0.35} />
              <use href={use} stroke={SEA.shallow} strokeWidth={6} opacity={0.6} />
            </>
          )}
          {/* The graticule over the baked depths, so the deep band does not swallow it. */}
          {BACKDROP.graticule.map((d, i) => (
            <path key={`g${i}`} d={d} stroke={SEA.foam} strokeWidth={0.5} opacity={0.08} />
          ))}
          <path d={BACKDROP.equator} stroke={SEA.foam} strokeWidth={0.8} strokeDasharray="2 7" opacity={0.18} />
          {/* The one crisp line: surf breaking on the shore, with a faint wash beyond it. */}
          <use href={use} stroke={SEA.foam} strokeWidth={3.2} opacity={0.22} />
          <use href={use} stroke={SEA.foam} strokeWidth={1.1} opacity={0.85} />
        </g>
      ))}
    </g>
  );
}

function LandImpl({ offsets, relief }: { offsets: string; relief: string | null }) {
  const xs = offsets.split(',').map(Number);
  return (
    <g pointerEvents="none">
      {xs.map(x => (
        <g key={x} transform={`translate(${x} 0)`}>
          <use href={use} fill={LANDC.jungle} />
          <g clipPath="url(#tr-land-clip)">
            {/* A sand wash mutes the green to sage before the relief darkens the interior to olive. */}
            <use href={use} fill={LANDC.sand} opacity={0.24} />
            {relief && <image href={relief} x={0} y={0} width={VB_WIDTH} height={VB_HEIGHT} preserveAspectRatio="none" />}
            <use href={use} fill="none" stroke={LANDC.sand} strokeWidth={11} opacity={0.35} strokeLinejoin="round" />
            <use href={use} fill="none" stroke={LANDC.sand} strokeWidth={4.2} opacity={0.95} strokeLinejoin="round" />
          </g>
          <use href={use} fill="none" stroke={KIT.woodDark} strokeWidth={0.6} strokeLinejoin="round" opacity={0.55} />
        </g>
      ))}
    </g>
  );
}

export const SeaBands = memo(SeaBandsImpl);
export const Land = memo(LandImpl);
