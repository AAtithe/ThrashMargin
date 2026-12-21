import { memo } from 'react';
import { PORT_POINTS, project } from '../../sim/geography';
import type { PortId } from '../../sim/types';
import { SEA } from './tokens';
import { DOLPHIN, GULL, SPOUT } from './morph';

/**
 * The chart's ambient life: gulls wheeling over busy quays, a whale blowing now and then and
 * dolphins arcing in the open ocean, slow cloud shadows drifting over everything, and a fine paper
 * grain. Sparse on purpose. Every moving part is a CSS animation carrying `tr-map-anim` (the blow, the dolphins' leap and the
 * gulls' wings morph their own outlines, map/morph.ts, rather than move by a transform), so Motion:
 * off and prefers-reduced-motion stop it, and nothing here re-renders while the chart pans.
 * With motion off the creatures are not drawn at all; the clouds and grain stay as still texture.
 */

const INK = 'var(--tr-wood-edge, #3a2210)';

/** A pair of gulls circling a port. */
function GullsImpl({ ports: portsKey, lift }: { ports: string; lift: number }) {
  // A comma-joined string, so the memo compares by value.
  const ports = (portsKey ? portsKey.split(',') : []) as PortId[];
  return (
    <g pointerEvents="none">
      {ports.map((id, i) => {
        const p = PORT_POINTS[id];
        if (!p) return null;
        return (
          <g key={id} transform={`translate(${p.x + 6 * lift} ${p.y - 30 * lift}) scale(${lift})`}>
            {[0, 1].map(k => (
              <g
                key={k}
                className="tr-map-orbit tr-map-anim"
                style={{ animationDuration: `${11 + k * 4 + i}s`, animationDelay: `${-(i * 3 + k * 5)}s`, animationDirection: k ? 'reverse' : 'normal' }}
              >
                {/* The invisible ring centres the orbit on the origin (transform-box: fill-box). */}
                <circle r={9 + k * 4} fill="none" stroke="none" />
                <g transform={`translate(${9 + k * 4} 0)`}>
                  <path
                    className="tr-map-flap tr-map-anim"
                    style={{ animationDelay: `${-(k * 0.3 + i * 0.2)}s` }}
                    d={GULL}
                    fill="none"
                    stroke={SEA.foam}
                    strokeWidth={0.9}
                    strokeLinecap="round"
                  />
                  <path d="M-3 0 Q-1.5 -1.6 0 0 Q1.5 -1.6 3 0" fill="none" stroke={INK} strokeWidth={0.35} opacity={0.6} transform="translate(0.4 0.5)" />
                </g>
              </g>
            ))}
          </g>
        );
      })}
    </g>
  );
}
export const Gulls = memo(GullsImpl);

/** Open-ocean spots for the whales and dolphins, by longitude and latitude. */
const WHALES = [project(-38, 33), project(80, -28), project(-150, 22), project(150, -38)];
const DOLPHINS = [project(-25, 5), project(60, -8), project(-120, -10)];

/** Where each creature swims, by key ('w0' a whale, 'd1' dolphins), for the caller's culling. */
export const SEA_LIFE_SPOTS: { key: string; x: number; y: number }[] = [
  ...WHALES.map((p, i) => ({ key: `w${i}`, x: p.x, y: p.y })),
  ...DOLPHINS.map((p, i) => ({ key: `d${i}`, x: p.x, y: p.y })),
];

/**
 * `only`, when given, is a comma-joined list of the creatures to draw (keys as in SEA_LIFE_SPOTS):
 * the caller passes those on the visible part of the pane, since they are never still and a loop
 * off screen still costs every frame its paint.
 */
function SeaLifeImpl({ lift, only }: { lift: number; only?: string }) {
  const live = only === undefined ? null : new Set(only.split(','));
  return (
    <g pointerEvents="none">
      {WHALES.map((p, i) => live && !live.has(`w${i}`) ? null : (
        <g key={`w${i}`} transform={`translate(${p.x} ${p.y}) scale(${lift})`}>
          <g className="tr-map-whale tr-map-anim" style={{ animationDelay: `${-i * 7}s`, animationDuration: `${22 + i * 5}s` }}>
            <path d="M-7 1 Q-5 -3.2 0 -3.4 Q4.6 -3.2 6.4 0.6 Q0 1.8 -7 1 Z" fill="var(--tr-sea-deep, #1d5878)" stroke={INK} strokeWidth={0.5} />
            <path d="M-7 1 l-2.6 -2 M-7 1 l-2.4 1.6" stroke={INK} strokeWidth={0.6} strokeLinecap="round" />
            <path d="M-3 -1.8 Q0 -3 3 -1.8" fill="none" stroke={SEA.foam} strokeWidth={0.4} opacity={0.6} />
            <ellipse cx={0} cy={1.4} rx={9} ry={1.3} fill="none" stroke={SEA.foam} strokeWidth={0.6} opacity={0.7} />
          </g>
          <path
            className="tr-map-spout tr-map-anim"
            style={{ animationDelay: `${-i * 7}s`, animationDuration: `${22 + i * 5}s` }}
            d={SPOUT}
            fill="none"
            stroke={SEA.foam}
            strokeWidth={0.9}
            strokeLinecap="round"
          />
        </g>
      ))}
      {DOLPHINS.map((p, i) => live && !live.has(`d${i}`) ? null : (
        <g key={`d${i}`} transform={`translate(${p.x} ${p.y}) scale(${lift})`}>
          {[0, 1].map(k => (
            <g key={k} transform={`translate(${k * 5} ${k * 3})`}>
              <path
                className="tr-map-dolphin tr-map-anim"
                style={{ animationDelay: `${-(i * 4.3 + k * 0.35)}s`, animationDuration: `${13 + i * 3}s` }}
                d={DOLPHIN}
                fill="var(--tr-sea-deep, #1d5878)"
                stroke={INK}
                strokeWidth={0.4}
                strokeLinejoin="round"
              />
            </g>
          ))}
          <ellipse className="tr-map-ripple tr-map-anim" style={{ animationDelay: `${-i * 4.3}s`, animationDuration: `${13 + i * 3}s` }} cx={8} cy={2} rx={5} ry={1} fill="none" stroke={SEA.foam} strokeWidth={0.5} />
        </g>
      ))}
    </g>
  );
}
export const SeaLife = memo(SeaLifeImpl);

/**
 * Cloud shadows: a few large soft blobs drifting across the chart in an HTML layer over it, moving a
 * little slower than the pan (parallax), so the chart reads as a landscape under a sky.
 * Composited by the browser; nothing is repainted as they drift.
 */
const CLOUDS = [
  { x: 0.08, y: 0.18, w: 440, h: 200 },
  { x: 0.46, y: 0.62, w: 540, h: 230 },
  { x: 0.78, y: 0.28, w: 380, h: 180 },
  { x: 1.12, y: 0.75, w: 480, h: 210 },
  { x: 0.3, y: 0.05, w: 300, h: 140 },
];

function CloudLayerImpl({ panPx, width }: { panPx: number; width: number }) {
  if (width <= 0) return null;
  const period = Math.max(width, 900) * 1.4;
  // 0.8 of the pan: the clouds sit "above" the sea and slide by a little slower.
  const off = ((panPx * 0.8) % period + period) % period - period;
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: off, width: period * 3 }}>
        <div className="tr-map-clouds tr-map-anim" style={{ position: 'absolute', inset: 0, ['--tr-cloud-dx' as string]: `${period}px` }}>
          {[0, 1, 2].map(rep =>
            CLOUDS.map((c, i) => (
              <div
                key={`${rep}-${i}`}
                style={{
                  position: 'absolute',
                  left: rep * period + c.x * period,
                  top: `${c.y * 100}%`,
                  width: c.w,
                  height: c.h,
                  borderRadius: '50%',
                  // A held core before the falloff, so the shadow has a body and not just a smudge.
                  background:
                    'radial-gradient(closest-side, var(--tr-cloud-shadow, rgba(10, 25, 40, 0.2)), var(--tr-cloud-shadow, rgba(10, 25, 40, 0.2)) 32%, transparent)',
                }}
              />
            )),
          )}
        </div>
      </div>
    </div>
  );
}
export const CloudLayer = memo(CloudLayerImpl);

/** A soft vignette, so the eye settles on the middle of the chart like a lit table. */
export function Vignette() {
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        boxShadow: 'inset 0 0 140px 10px var(--tr-vignette, rgba(6, 22, 34, 0.32))',
      }}
    />
  );
}

/** Fine paper grain over the whole chart, fixed to the screen like the texture of the sheet. */
export function Grain({ url, dark }: { url: string | null; dark: boolean }) {
  if (!url) return null;
  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        backgroundImage: `url(${url})`,
        backgroundSize: '160px 160px',
        opacity: dark ? 0.18 : 0.45,
        mixBlendMode: dark ? 'screen' : 'multiply',
      }}
    />
  );
}
