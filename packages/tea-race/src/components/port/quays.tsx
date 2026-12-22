import type { ReactNode } from 'react';
import { HUD } from '../../theme';
import type { Port } from '../../sim/types';
import { Bollard, GumTree, INK, Palm, Pine, SCENE, mix } from './figures';

/**
 * The regional quays of the harbour scene, each in layers (far shore, a vessel in the bay, the
 * buildings, the quay itself, a framing foreground), drawn for a viewBox 160 units tall and `vw`
 * wide so the scene never stretches: a wider panel simply shows more waterfront.
 *
 * Geometry shared by every quay: the horizon at y 92; the quay's back edge at 118, its front edge at
 * 132, its face down to 150, open water below. Buildings stand on 119 and are overlapped by the quay.
 * Ships lie in the water left of `qx`, where the quay begins.
 *
 * Original drawings. Colours are tokens or `mix` of two tokens, so every quay follows light and dark
 * mode; dark mode's lantern-lit windows come from --tr-ps-window, set by the scene's style block.
 *
 * Depth by night. The far shore is mixed toward `AIR` (--tr-ps-air), which is the sky by day and a
 * darker night air in dark mode, so the hills stack as silhouettes against the horizon's glow instead
 * of melting into it; moonlit rims (`tr-ps-rim`) pick out their crests, the roofs and the quay's edge,
 * and lit windows throw a little glow (`tr-ps-winglow`). Both are hidden by day.
 *
 * Tall landmarks keep clear of the harbour master's bubble: the scene passes the bubble's lower-left
 * corner (`Avoid`), and Table Mountain, the Sugarloaf, the peaks, the Andes and the pagoda or great
 * dome are placed left of it, or squeezed or lowered when there is no room left of it.
 */

export type QuayStyle = 'brick' | 'pagoda' | 'domes' | 'americas' | 'cape' | 'gum';
type Mountain = 'table' | 'sugarloaf' | 'andes' | 'peaks' | 'none';

export const HORIZON = 92;
export const QUAY_BACK = 118;
export const QUAY_FRONT = 132;
export const QUAY_FACE = 150;
const BASE = 119;

/** The far shore's air: the sky by day, a darker night air in dark mode (the scene's style block). */
const AIR = 'var(--tr-ps-air)';
const RIM = 'tr-ps-rim';

/**
 * The harbour master's bubble, in viewBox units: anything drawn above `y` must stay left of `x`.
 * Null when there is no bubble to keep clear of.
 */
export type Avoid = { x: number; y: number } | null;

/** A landmark's tall parts: each spans L..R and rises to `top`. */
type Part = { L: number; R: number; top: number };

/**
 * The transform that keeps a landmark's tall parts clear of the bubble: none if they already are,
 * else a shift left, and a squeeze when the shift would run it off the scene. `foot` is the left end
 * of the whole shape, which may run a little past the scene's edge but not far.
 */
function clearOf(parts: Part[], foot: number, avoid: Avoid): string | undefined {
  if (!avoid) return undefined;
  const hit = parts.filter(p => p.top < avoid.y);
  if (!hit.length) return undefined;
  const R = Math.max(...hit.map(p => p.R));
  const limit = avoid.x - 6;
  if (R <= limit) return undefined;
  const d = R - limit;
  const minFoot = -18;
  if (foot - d >= minFoot) return `translate(${(-d).toFixed(2)} 0)`;
  // Squeeze foot..R into minFoot..limit, never below half width.
  const k = Math.max(0.5, (limit - minFoot) / Math.max(1, R - foot));
  return `translate(${(minFoot - foot * k).toFixed(2)} 0) scale(${k.toFixed(3)} 1)`;
}

const STYLE_BY_REGION: Record<string, QuayStyle> = {
  britain: 'brick',
  europe: 'brick',
  far_east: 'pagoda',
  indian_ocean: 'domes',
  east_indies: 'domes',
  caribbean: 'americas',
  north_america: 'americas',
  south_america: 'americas',
  pacific_america: 'americas',
  africa: 'cape',
  australasia: 'gum',
};

const MOUNTAIN_BY_PORT: Record<string, Mountain> = {
  cape_town: 'table',
  rio: 'sugarloaf',
  valparaiso: 'andes',
  callao: 'andes',
  mauritius: 'peaks',
  hong_kong: 'peaks',
};

export interface QuayLook {
  style: QuayStyle;
  palms: boolean;
  mountain: Mountain;
  /** Southern Europe whitewash and terracotta, instead of northern brick. */
  south: boolean;
  seed: number;
}

export function quayLookFor(port: Port): QuayLook {
  const lat = Math.abs(port.lat);
  let style = STYLE_BY_REGION[port.region] ?? 'brick';
  // Alexandria is filed under Europe for trade, but its waterfront is domes and minarets; Mauritius
  // is an Indian Ocean sugar island whose look is the Cape's, white walls under green peaks.
  if (port.id === 'alexandria') style = 'domes';
  if (port.id === 'mauritius') style = 'cape';
  let seed = 7;
  for (let i = 0; i < port.id.length; i++) seed = (seed * 31 + port.id.charCodeAt(i)) >>> 0;
  return { style, palms: lat < 26, mountain: MOUNTAIN_BY_PORT[port.id] ?? 'none', south: lat < 45, seed };
}

/** A small deterministic generator, so one port always draws the same waterfront. */
function rng(seed: number) {
  let s = seed || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const fill = (c: string) => ({ fill: c });

/**
 * A soft range of hills across the width: `n` crests between `lo` and `hi`. `d` is the filled shape,
 * `crest` its top line alone, for the moonlit rim.
 */
function hills(vw: number, base: number, lo: number, hi: number, n: number, r: () => number): { d: string; crest: string } {
  const pts: [number, number][] = [];
  const step = vw / n;
  for (let i = 0; i <= n + 1; i++) pts.push([i * step - step * 0.3 + r() * step * 0.4, lo + (hi - lo) * r()]);
  let crest = `M-10 ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    crest += ` Q${x1 + (x2 - x1) / 2} ${Math.min(y1, y2) - 3} ${x2} ${y2}`;
  }
  crest += ` L${vw + 10} ${pts[pts.length - 1][1]}`;
  return { d: `M-10 ${base} L${crest.slice(1)} L${vw + 10} ${base} Z`, crest };
}

/** A moonlit rim along a crest or roof line: drawn only in dark mode. */
const rim = (key: string, d: string, w = 0.6, o = 0.55) => (
  <path key={key} className={RIM} d={d} fill="none" stroke={HUD.sail} strokeWidth={w} strokeOpacity={o} strokeLinejoin="round" strokeLinecap="round" />
);

function windows(x: number, top: number, w: number, rows: number, cols: number, arch = false): ReactNode[] {
  const out: ReactNode[] = [];
  const gx = w / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = x + gx * c + gx / 2 - 1.5;
      const wy = top + r * 9;
      // By night each lit window throws a little glow onto its wall.
      out.push(<rect key={`g${r}-${c}`} className="tr-ps-winglow" x={wx - 1.4} y={wy - 1.2} width={5.8} height={6.8} rx={1.6} style={fill(SCENE.glow)} />);
      out.push(
        arch ? (
          <path key={`${r}-${c}`} d={`M${wx} ${wy + 5} v-3 a1.5 1.5 0 0 1 3 0 v3 Z`} style={fill(SCENE.window)} stroke={INK} strokeWidth={0.3} />
        ) : (
          <rect key={`${r}-${c}`} x={wx} y={wy} width={3} height={4.2} style={fill(SCENE.window)} stroke={INK} strokeWidth={0.3} />
        ),
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Far shores
// ---------------------------------------------------------------------------

function farShore(look: QuayLook, vw: number, avoid: Avoid): ReactNode {
  const r = rng(look.seed);
  const haze1 = mix(HUD.jungle, AIR, look.style === 'pagoda' ? 22 : 26);
  const haze2 = mix(HUD.jungle, AIR, 46);
  const steep = look.style === 'pagoda';
  const h1 = hills(vw, HORIZON + 1, steep ? 52 : 70, steep ? 76 : 84, steep ? 7 : 4, r);
  const layers: ReactNode[] = [<path key="h1" d={h1.d} style={fill(haze1)} />, rim('h1r', h1.crest, 0.5, 0.4)];
  const m = look.mountain;
  if (m === 'table') {
    const x = vw * 0.18;
    const at = clearOf([{ L: x - 10, R: x + 64, top: 57 }, { L: x + 92, R: x + 108, top: 66 }], x - 30, avoid);
    layers.push(
      <g key="table" transform={at}>
        <path d={`M${x - 30} ${HORIZON} L${x - 10} 58 L${x + 62} 57 L${x + 80} 74 L${x + 92} ${HORIZON} Z`} style={fill(mix(HUD.jungle, AIR, 38))} />
        <path d={`M${x - 10} 58 L${x + 62} 57 L${x + 64} 61 L${x - 9} 62 Z`} style={fill(mix(HUD.sail, AIR, 30))} opacity={0.8} />
        {/* The tablecloth: cloud spilling over the flat top. */}
        <path className="tr-ps-anim tr-ps-drift-far" d={`M${x - 6} 58 q8 -6 20 -3 q10 -5 22 -1 q12 -4 24 2 q-30 4 -66 2 Z`} fill={HUD.sail} opacity={0.85} />
        <path d={`M${x + 84} ${HORIZON} L${x + 96} 66 Q${x + 100} 60 ${x + 104} 66 L${x + 118} ${HORIZON} Z`} style={fill(mix(HUD.jungle, AIR, 34))} />
        {rim('tr', `M${x - 22} 74 L${x - 10} 58 L${x + 62} 57 L${x + 72} 66`, 0.7)}
        {rim('lr', `M${x + 90} 76 L${x + 96} 66 Q${x + 100} 60 ${x + 104} 66 L${x + 110} 76`)}
      </g>,
    );
  } else if (m === 'sugarloaf') {
    const x = vw * 0.22;
    const at = clearOf([{ L: x - 8, R: x + 8, top: 46 }, { L: x + 52, R: x + 86, top: 42 }], x - 16, avoid);
    layers.push(
      <g key="sl" transform={at}>
        <path d={`M${x + 40} ${HORIZON} Q${x + 60} 40 ${x + 70} 44 Q${x + 84} 60 ${x + 100} ${HORIZON} Z`} style={fill(mix(HUD.jungle, AIR, 30))} />
        <path d={`M${x - 16} ${HORIZON} Q${x - 10} 48 ${x} 46 Q${x + 9} 48 ${x + 15} ${HORIZON} Z`} style={fill(mix(HUD.jungle, AIR, 40))} />
        {rim('slr', `M${x - 13} 70 Q${x - 10} 48 ${x} 46 Q${x + 4} 47 ${x + 7} 52`, 0.7)}
        {rim('sl2r', `M${x + 50} 62 Q${x + 60} 42 ${x + 70} 44 Q${x + 76} 50 ${x + 80} 56`)}
      </g>,
    );
  } else if (m === 'andes') {
    // A peak under the bubble is drawn lower, so its snow stays in sight below it.
    const peaks = [0.1, 0.32, 0.55, 0.8].map((t, i) => {
      const px = t * vw;
      const natural = 42 + i * 4;
      const under = avoid && px + 14 > avoid.x && natural < avoid.y + 3;
      return { px, top: under ? Math.min(HORIZON - 18, avoid.y + 4) : natural };
    });
    layers.push(
      <g key="andes">
        {peaks.map(({ px, top }, i) => {
          const sp = (HORIZON - top) / (HORIZON - 42 - i * 4);
          return (
            <g key={i}>
              <path d={`M${px - 40 * sp} ${HORIZON} L${px} ${top} L${px + 44 * sp} ${HORIZON} Z`} style={fill(mix(HUD.seaDeep, AIR, 26))} />
              <path d={`M${px - 10 * sp} ${top + 8 * sp} L${px} ${top} L${px + 11 * sp} ${top + 9 * sp} L${px + 5 * sp} ${top + 7 * sp} L${px} ${top + 11 * sp} L${px - 5 * sp} ${top + 7 * sp} Z`} fill={HUD.sail} opacity={0.9} />
              {rim(`ar${i}`, `M${px - 24 * sp} ${top + 20 * sp} L${px} ${top}`, 0.7, 0.6)}
            </g>
          );
        })}
      </g>,
    );
  } else if (m === 'peaks') {
    const at = clearOf([{ L: vw * 0.08, R: vw * 0.46, top: 48 }], -10, avoid);
    layers.push(
      <g key="pk" transform={at}>
        <path d={`M-10 ${HORIZON} L${vw * 0.12} 54 L${vw * 0.2} 64 L${vw * 0.3} 48 L${vw * 0.42} 68 L${vw * 0.55} ${HORIZON} Z`} style={fill(mix(HUD.jungle, AIR, 38))} />
        {rim('pkr', `M${vw * 0.04} 66 L${vw * 0.12} 54 L${vw * 0.2} 64 L${vw * 0.3} 48 L${vw * 0.36} 58`, 0.7)}
      </g>,
    );
  }
  const h2 = hills(vw, HORIZON + 1, 80, 88, 5, r);
  layers.push(<path key="h2" d={h2.d} style={fill(haze2)} />, rim('h2r', h2.crest, 0.5, 0.35));
  // A distant landmark on the near hills: a spire, a pagoda, a dome, kept left of the bubble.
  const lx = avoid && avoid.y > 62 ? Math.max(vw * 0.12, Math.min(vw * 0.34, avoid.x - 34)) : vw * 0.34;
  if (look.style === 'brick') {
    layers.push(
      <g key="spire" style={fill(haze2)}>
        <path d={`M${lx} 86 v-12 l2 -10 l2 10 v12 Z`} />
        <path d={`M${lx + 26} 86 v-10 h3 v10 Z`} />
        <path className="tr-ps-anim tr-ps-smoke" d={`M${lx + 27.5} 75 q-3 -4 1 -7 q4 -3 0 -7`} fill="none" stroke={HUD.sail} strokeWidth={2} strokeLinecap="round" opacity={0.5} />
      </g>,
    );
  } else if (look.style === 'pagoda') {
    layers.push(
      <g key="far-pagoda" style={fill(mix(HUD.jungle, AIR, 34))}>
        {[0, 1, 2, 3].map(t => (
          <path key={t} d={`M${lx - 7 + t * 1.4} ${70 - t * 5} h${14 - t * 2.8} l1.6 -1.4 h${-17.2 + t * 2.8} Z M${lx - 4 + t} ${70 - t * 5} h${8 - t * 2} v3.6 h${-8 + t * 2} Z`} />
        ))}
      </g>,
    );
  } else if (look.style === 'domes') {
    layers.push(
      <g key="far-dome" style={fill(haze2)}>
        <path d={`M${lx - 9} 88 v-6 h18 v6 Z M${lx - 6} 82 q6 -12 12 0 Z M${lx} 70 v-3`} stroke={haze2} strokeWidth={0.6} />
        <path d={`M${lx + 20} 88 v-16 h2 v16 Z M${lx + 19} 72 q2 -4 4 0 Z`} />
      </g>,
    );
  }
  if (look.palms || look.style === 'gum') {
    const tint = mix(HUD.jungleDark, AIR, 52);
    for (let i = 0; i < 6; i++) {
      const tx = vw * (0.05 + i * 0.17) + r() * 10;
      layers.push(
        look.style === 'gum' ? (
          <path key={`ft${i}`} d={`M${tx - 8} 90 q-1 -6 4 -7 q2 -5 7 -3 q5 -2 6 3 q4 2 1 7 Z`} style={fill(tint)} />
        ) : (
          <path key={`fp${i}`} d={`M${tx} 90 q0.6 -6 1 -11 M${tx + 1} 79 q-4 -1 -6 2 M${tx + 1} 79 q4 -2 6 1 M${tx + 1} 79 q-2 -3 -4 -4 M${tx + 1} 79 q3 -3 5 -3`} fill="none" stroke={tint} strokeWidth={1} strokeLinecap="round" />
        ),
      );
    }
  }
  return <g className="tr-ps-anim tr-ps-drift-far">{layers}</g>;
}

// ---------------------------------------------------------------------------
// A vessel out in the bay
// ---------------------------------------------------------------------------

function bayVessel(look: QuayLook, x: number): ReactNode {
  const y = HORIZON + 6;
  const hull = <path d="M-9 0 h18 l-2.4 2.6 h-13.2 Z" fill={HUD.woodDark} stroke={INK} strokeWidth={0.4} />;
  let rig: ReactNode;
  switch (look.style) {
    case 'pagoda':
      // A junk: battened sails, rust red, the stern raised.
      rig = (
        <>
          <path d="M-9 0 l-2 -3 h4 Z" fill={HUD.woodDark} />
          {[-3, 3].map((mx, i) => (
            <g key={mx}>
              <path d={`M${mx} 0 V${-14 + i * 2}`} stroke={INK} strokeWidth={0.5} />
              <path d={`M${mx} ${-13 + i * 2} q5 1 6 4 l0.6 8 h-6.6 Z`} style={fill(mix(HUD.seal, HUD.coinDark, 55))} stroke={INK} strokeWidth={0.35} />
              {[0, 1, 2].map(b => (
                <path key={b} d={`M${mx} ${-10 + i * 2 + b * 3} h${6.2 + b * 0.2}`} stroke={INK} strokeWidth={0.25} />
              ))}
            </g>
          ))}
        </>
      );
      break;
    case 'domes':
    case 'cape':
      // A dhow or a lugger: one raked lateen sail.
      rig = (
        <>
          <path d="M0 0 V-12" stroke={INK} strokeWidth={0.5} />
          <path d="M-8 -3 L7 -15 Q6 -7 3 -1 Z" fill={HUD.sail} stroke={INK} strokeWidth={0.4} />
        </>
      );
      break;
    case 'brick':
      // A paddle tug: funnel and a smudge of smoke.
      rig = (
        <>
          <rect x={-4} y={-3} width={7} height={3} fill={HUD.sailShade} stroke={INK} strokeWidth={0.3} />
          <rect x={-1} y={-8} width={2.4} height={5} fill={INK} />
          <path className="tr-ps-anim tr-ps-smoke" d="M0 -9 q-4 -3 -2 -6 q2 -3 -3 -5" fill="none" stroke={HUD.sailShade} strokeWidth={1.8} strokeLinecap="round" opacity={0.7} />
        </>
      );
      break;
    default:
      // A schooner or cutter: fore-and-aft sails.
      rig = (
        <>
          <path d="M-2 0 V-14 M4 0 V-12" stroke={INK} strokeWidth={0.5} />
          <path d="M-1.6 -13.5 L-1.6 -1 L-8 -1 Z" fill={HUD.sail} stroke={INK} strokeWidth={0.35} />
          <path d="M4.4 -11.5 L4.4 -1 L-1 -1 Z" fill={HUD.sail} stroke={INK} strokeWidth={0.35} />
          <path d="M4.4 -11 L10 -1 L5 -1 Z" fill={HUD.sailShade} stroke={INK} strokeWidth={0.3} />
        </>
      );
  }
  return (
    <g transform={`translate(${x} ${y}) scale(0.62)`} opacity={0.92}>
      <g className="tr-ps-anim tr-ps-sail-by">
        {rig}
        {hull}
        <path d="M-9 3.4 h18" stroke={HUD.seaFoam} strokeWidth={0.6} opacity={0.6} />
      </g>
    </g>
  );
}

// ---------------------------------------------------------------------------
// Buildings
// ---------------------------------------------------------------------------

function brickWarehouse(x: number, w: number, h: number, south: boolean, kind: number, key: string): ReactNode {
  const top = BASE - h;
  if (south) {
    // Southern Europe: pastel limewash, terracotta hipped roofs, shutters.
    const paints = [mix(HUD.sail, HUD.sky, 84), mix(HUD.coin, HUD.sail, 42), mix(HUD.seal, HUD.sail, 30), mix(HUD.seaShallow, HUD.sail, 34)];
    const wall = paints[kind % paints.length];
    const roof = mix(HUD.seal, HUD.coin, 58);
    return (
      <g key={key}>
        <rect x={x} y={top} width={w} height={h} style={fill(wall)} stroke={INK} strokeWidth={0.5} />
        <path d={`M${x - 2} ${top + 0.4} L${x + 5} ${top - 6} H${x + w - 5} L${x + w + 2} ${top + 0.4} Z`} style={fill(roof)} stroke={INK} strokeWidth={0.45} />
        {rim('r', `M${x - 1.6} ${top - 0.2} L${x + 5} ${top - 6.4} H${x + w - 5}`)}
        {[0.3, 0.6].map(t => <path key={t} d={`M${x + 2 + t * 4} ${top - 2.6 + t} H${x + w - 2 - t * 4}`} stroke={INK} strokeWidth={0.25} opacity={0.4} />)}
        {windows(x + 2, top + 4, w - 4, Math.max(1, Math.floor((h - 10) / 9)), Math.max(2, Math.round(w / 10)))}
        <rect x={x + w / 2 - 2.8} y={BASE - 9} width={5.6} height={9} fill={HUD.jungleDark} stroke={INK} strokeWidth={0.3} />
      </g>
    );
  }
  const wall = mix(HUD.seal, HUD.wood, kind % 2 ? 40 : 50);
  const wallShade = mix(HUD.seal, HUD.woodEdge, 42);
  const roof = mix(HUD.seaDeep, HUD.woodDark, 40);
  const gable = kind % 3 !== 1;
  return (
    <g key={key}>
      {gable ? (
        <path d={`M${x} ${BASE} V${top} L${x + w / 2} ${top - w * 0.3} L${x + w} ${top} V${BASE} Z`} style={fill(wall)} stroke={INK} strokeWidth={0.5} />
      ) : (
        // A flat parapet with a cornice and a name band.
        <path d={`M${x} ${BASE} V${top - 3} H${x + w} V${BASE} Z`} style={fill(wall)} stroke={INK} strokeWidth={0.5} />
      )}
      <path d={`M${x + w * 0.8} ${BASE} V${top} H${x + w} V${BASE} Z`} style={fill(wallShade)} opacity={0.55} />
      {gable ? (
        <>
          <path d={`M${x - 2} ${top + 0.6} L${x + w / 2} ${top - w * 0.3 - 1.4} L${x + w + 2} ${top + 0.6}`} fill="none" style={{ stroke: roof }} strokeWidth={2.4} strokeLinejoin="round" />
          {rim('r', `M${x - 2} ${top - 0.7} L${x + w / 2} ${top - w * 0.3 - 2.7}`)}
        </>
      ) : (
        <>
          <rect x={x - 1.4} y={top - 4.6} width={w + 2.8} height={2.2} style={fill(mix(HUD.sailShade, HUD.woodDark, 70))} stroke={INK} strokeWidth={0.35} />
          {rim('r', `M${x - 1.4} ${top - 4.8} H${x + w + 1.4}`)}
          <rect x={x + w * 0.2} y={top + 0.6} width={w * 0.6} height={3.4} style={fill(mix(HUD.sail, HUD.sailShade, 60))} stroke={INK} strokeWidth={0.3} />
        </>
      )}
      {[0.3, 0.55, 0.8].map(t => <path key={t} d={`M${x} ${top + h * t} h${w}`} stroke={INK} strokeWidth={0.25} opacity={0.35} />)}
      {/* Loading doors up the middle, a hoist beam at the top. */}
      {Array.from({ length: Math.max(1, Math.floor((h - 6) / 10)) }, (_, i) => (
        <rect key={i} x={x + w / 2 - 2.6} y={BASE - 9 - i * 10} width={5.2} height={7.4} fill={HUD.woodDark} stroke={INK} strokeWidth={0.3} />
      ))}
      <path d={`M${x + w / 2} ${top - (gable ? w * 0.16 : 1)} h6 M${x + w / 2 + 5.4} ${top - (gable ? w * 0.16 : 1)} V${top + 8}`} stroke={INK} strokeWidth={0.5} fill="none" />
      {windows(x + 1, top + 5, w / 2 - 4, Math.floor((h - 10) / 9), 2, !gable)}
      {windows(x + w / 2 + 3, top + 5, w / 2 - 4, Math.floor((h - 10) / 9), 2, !gable)}
    </g>
  );
}

function crane(x: number, hang: string): ReactNode {
  return (
    <g key="crane">
      <path d={`M${x} ${QUAY_BACK + 6} V70 M${x - 3} ${QUAY_BACK + 6} L${x} 78 L${x + 3} ${QUAY_BACK + 6}`} stroke={HUD.woodDark} strokeWidth={1.6} fill="none" strokeLinejoin="round" />
      <path d={`M${x} 72 L${x - 34} 64 M${x} 80 L${x - 34} 64 M${x} 70 L${x + 8} 76`} stroke={HUD.woodDark} strokeWidth={1.1} fill="none" />
      <rect x={x + 5} y={75} width={6} height={5} fill={HUD.woodEdge} />
      <g className="tr-ps-anim tr-ps-swing" style={{ transformOrigin: `${x - 33}px 64px` }}>
        <path d={`M${x - 33} 64 V96`} stroke={INK} strokeWidth={0.4} />
        <rect x={x - 37} y={96} width={8} height={6} rx={1.4} style={fill(hang)} stroke={INK} strokeWidth={0.45} />
      </g>
    </g>
  );
}

function godown(x: number, w: number, h: number, key: string): ReactNode {
  const top = BASE - h;
  const roof = mix(HUD.seaDeep, HUD.jungleDark, 42);
  return (
    <g key={key}>
      <rect x={x} y={top} width={w} height={h} style={fill(mix(HUD.sail, HUD.sky, 78))} stroke={INK} strokeWidth={0.5} />
      <rect x={x} y={BASE - 7} width={w} height={7} style={fill(mix(HUD.sailShade, HUD.woodDark, 70))} />
      <path
        d={`M${x - 5} ${top + 1} Q${x + 2} ${top - 1} ${x + 6} ${top - 7} H${x + w - 6} Q${x + w - 2} ${top - 1} ${x + w + 5} ${top + 1} Q${x + w / 2} ${top - 2} ${x - 5} ${top + 1} Z`}
        style={fill(roof)}
        stroke={INK}
        strokeWidth={0.5}
      />
      <path d={`M${x + 6} ${top - 7} H${x + w - 6}`} stroke={HUD.brass} strokeWidth={0.8} />
      {rim('r', `M${x - 4.6} ${top + 0.4} Q${x + 2} ${top - 1.6} ${x + 6} ${top - 7.6} H${x + w - 6}`)}
      {[0.25, 0.5, 0.75].map(t => (
        <rect key={t} x={x + w * t - 2.6} y={BASE - 13} width={5.2} height={8} fill={HUD.seal} stroke={INK} strokeWidth={0.3} />
      ))}
      {windows(x + 2, top + 3, w - 4, 1, Math.max(2, Math.round(w / 9)))}
    </g>
  );
}

function pagodaTower(x: number): ReactNode {
  const tiers = 5;
  const roof = mix(HUD.seaDeep, HUD.jungleDark, 42);
  const out: ReactNode[] = [];
  for (let t = 0; t < tiers; t++) {
    const w = 22 - t * 3.2;
    const y = BASE - 10 - t * 11;
    out.push(
      <g key={t}>
        <rect x={x - w / 2 + 2.5} y={y - 1} width={w - 5} height={10} fill={HUD.seal} stroke={INK} strokeWidth={0.4} />
        <rect x={x - 1.4} y={y + 2.4} width={2.8} height={4} style={fill(SCENE.window)} />
        <path d={`M${x - w / 2 - 4} ${y} Q${x - w / 2} ${y - 1} ${x - w / 2 + 2} ${y - 5} H${x + w / 2 - 2} Q${x + w / 2} ${y - 1} ${x + w / 2 + 4} ${y} Q${x} ${y - 2} ${x - w / 2 - 4} ${y} Z`} style={fill(roof)} stroke={INK} strokeWidth={0.45} />
      </g>,
    );
  }
  out.push(<path key="fin" d={`M${x} ${BASE - 10 - tiers * 11 + 6} V${BASE - 10 - tiers * 11 - 4}`} stroke={HUD.brass} strokeWidth={1.2} strokeLinecap="round" />);
  return <g key="pagoda">{out}</g>;
}

function domeHall(x: number, w: number, key: string, big: boolean): ReactNode {
  const h = big ? 22 : 16;
  const top = BASE - h;
  const wall = big ? mix(HUD.sand, HUD.coin, 70) : mix(HUD.sail, HUD.sky, 82);
  const dr = big ? w * 0.26 : w * 0.2;
  return (
    <g key={key}>
      <rect x={x} y={top} width={w} height={h} style={fill(wall)} stroke={INK} strokeWidth={0.5} />
      <path d={`M${x - 1} ${top} h${w + 2} v2.4 h${-w - 2} Z`} style={fill(mix(HUD.sand, HUD.woodDark, 70))} stroke={INK} strokeWidth={0.3} />
      {/* An arcade along the front. */}
      {Array.from({ length: Math.max(2, Math.round(w / 7)) }, (_, i) => {
        const ax = x + (w / Math.max(2, Math.round(w / 7))) * (i + 0.5);
        return <path key={i} d={`M${ax - 2} ${BASE} v-6 a2 2 0 0 1 4 0 v6 Z`} style={fill(SCENE.window)} stroke={INK} strokeWidth={0.3} />;
      })}
      {big && windows(x + 2, top + 5, w - 4, 1, Math.round(w / 8), true)}
      {/* The dome: onion profile with a brass finial, and two small chhatris on the corners. */}
      <path d={`M${x + w / 2 - dr} ${top} Q${x + w / 2 - dr - 2} ${top - dr * 1.1} ${x + w / 2} ${top - dr * 1.9} Q${x + w / 2 + dr + 2} ${top - dr * 1.1} ${x + w / 2 + dr} ${top} Z`} style={fill(big ? mix(HUD.sail, HUD.sky, 85) : wall)} stroke={INK} strokeWidth={0.5} />
      <path d={`M${x + w / 2 - dr * 0.5} ${top - dr * 0.4} Q${x + w / 2 - dr * 0.6} ${top - dr * 1.2} ${x + w / 2} ${top - dr * 1.7}`} fill="none" stroke={HUD.sail} strokeOpacity={0.6} strokeWidth={0.9} />
      <path d={`M${x + w / 2} ${top - dr * 1.9} v-3`} stroke={HUD.brass} strokeWidth={0.9} />
      {rim('r', `M${x + w / 2 - dr - 0.6} ${top - dr * 0.5} Q${x + w / 2 - dr - 2} ${top - dr * 1.2} ${x + w / 2} ${top - dr * 1.9}`)}
      {big &&
        [x + 3, x + w - 3].map(cx => (
          <g key={cx}>
            <path d={`M${cx - 2.6} ${top} v-4 h5.2 v4`} fill="none" stroke={INK} strokeWidth={0.4} />
            <path d={`M${cx - 3.4} ${top - 4} q3.4 -5 6.8 0 Z`} style={fill(wall)} stroke={INK} strokeWidth={0.4} />
          </g>
        ))}
    </g>
  );
}

function clapboard(x: number, w: number, h: number, paint: string, balcony: boolean, key: string): ReactNode {
  const top = BASE - h;
  return (
    <g key={key}>
      <path d={`M${x} ${BASE} V${top} L${x + w / 2} ${top - 7} L${x + w} ${top} V${BASE} Z`} style={fill(paint)} stroke={INK} strokeWidth={0.5} />
      {Array.from({ length: Math.floor(h / 3) }, (_, i) => (
        <path key={i} d={`M${x} ${top + 3 + i * 3} h${w}`} stroke={INK} strokeWidth={0.2} opacity={0.3} />
      ))}
      <path d={`M${x - 1.6} ${top + 0.8} L${x + w / 2} ${top - 7.8} L${x + w + 1.6} ${top + 0.8}`} fill="none" stroke={HUD.woodDark} strokeWidth={1.8} strokeLinejoin="round" />
      {rim('r', `M${x - 1.6} ${top - 0.3} L${x + w / 2} ${top - 8.9}`)}
      {windows(x + 1, top + 3, w - 2, Math.floor((h - 9) / 9), Math.max(2, Math.round(w / 9)))}
      <rect x={x + w / 2 - 3} y={BASE - 9} width={6} height={9} fill={HUD.woodDark} stroke={INK} strokeWidth={0.3} />
      {balcony && <path d={`M${x} ${top + h * 0.45} h${w} M${x} ${top + h * 0.45 + 3} h${w} ${Array.from({ length: Math.round(w / 3) }, (_, i) => `M${x + i * 3 + 1.5} ${top + h * 0.45} v3`).join(' ')}`} stroke={INK} strokeWidth={0.4} />}
    </g>
  );
}

function capeGable(x: number, w: number, h: number, key: string): ReactNode {
  const top = BASE - h;
  const white = mix(HUD.sail, HUD.sky, 86);
  return (
    <g key={key}>
      <rect x={x} y={top} width={w} height={h} style={fill(white)} stroke={INK} strokeWidth={0.5} />
      {/* The curved Cape Dutch gable over the door. */}
      <path d={`M${x + w / 2 - 7} ${top} q-1 -3 2 -4 q0 -4 5 -5 q5 1 5 5 q3 1 2 4 Z`} style={fill(white)} stroke={INK} strokeWidth={0.5} />
      {rim('r', `M${x + w / 2 - 7.4} ${top - 0.6} q-0.6 -2.6 2 -3.8 q0 -4 5.4 -5.4`)}
      <path d={`M${x - 2} ${top + 0.5} L${x + w / 2 - 7} ${top - 3} M${x + w + 2} ${top + 0.5} L${x + w / 2 + 7} ${top - 3}`} stroke={mix(HUD.woodDark, HUD.sailShade, 70)} strokeWidth={2.6} strokeLinecap="round" />
      <rect x={x + w / 2 - 2.8} y={BASE - 10} width={5.6} height={10} fill={HUD.jungleDark} stroke={INK} strokeWidth={0.3} />
      {windows(x + 1, top + 4, w / 2 - 5, Math.max(1, Math.floor((h - 8) / 9)), 1)}
      {windows(x + w / 2 + 4, top + 4, w / 2 - 5, Math.max(1, Math.floor((h - 8) / 9)), 1)}
    </g>
  );
}

function bondStore(x: number, w: number, h: number, key: string): ReactNode {
  const top = BASE - h;
  const stone = mix(HUD.sand, HUD.coin, 72);
  return (
    <g key={key}>
      <rect x={x} y={top} width={w} height={h} style={fill(stone)} stroke={INK} strokeWidth={0.5} />
      {Array.from({ length: Math.floor(h / 4) }, (_, i) => (
        <path key={i} d={`M${x} ${top + 4 + i * 4} h${w}`} stroke={INK} strokeWidth={0.2} opacity={0.3} />
      ))}
      <path d={`M${x - 2} ${top + 0.5} L${x + 4} ${top - 6} H${x + w - 4} L${x + w + 2} ${top + 0.5} Z`} style={fill(mix(HUD.seaDeep, HUD.sail, 55))} stroke={INK} strokeWidth={0.4} />
      {rim('r', `M${x - 1.6} ${top - 0.2} L${x + 4} ${top - 6.4} H${x + w - 4}`)}
      {Array.from({ length: Math.round(w / 3) }, (_, i) => (
        <path key={`c${i}`} d={`M${x + 2 + i * 3} ${top - 5} v5`} stroke={INK} strokeWidth={0.2} opacity={0.4} />
      ))}
      {windows(x + 1, top + 4, w - 2, Math.max(1, Math.floor((h - 10) / 9)), Math.max(2, Math.round(w / 9)), true)}
      <rect x={x + w / 2 - 3} y={BASE - 9} width={6} height={9} fill={HUD.woodDark} stroke={INK} strokeWidth={0.3} />
    </g>
  );
}

function buildings(look: QuayLook, vw: number, qx: number, hang: string, avoid: Avoid): ReactNode {
  const r = rng(look.seed ^ 0x5bd1);
  const out: ReactNode[] = [];
  const trees: ReactNode[] = [];
  let x = qx + 12;
  const end = vw + 8;
  let i = 0;
  // The tall landmark goes left of centre, and left of the harbour master's bubble when it reaches
  // down that far (the pagoda's finial stands at 50, the great dome's at 74).
  const tallTop = look.style === 'pagoda' ? 50 : 74;
  const tallW = look.style === 'pagoda' ? 26 : 42;
  let landmarkAt = qx + Math.min(70, (vw - qx) * 0.28);
  if (avoid && avoid.y > tallTop) landmarkAt = Math.max(qx + 12, Math.min(landmarkAt, avoid.x - tallW - 6));
  let landmarkDone = false;
  while (x < end) {
    if (!landmarkDone && x + 20 > landmarkAt) {
      landmarkDone = true;
      if (look.style === 'pagoda') {
        out.push(pagodaTower(x + 12));
        x += 26;
        continue;
      }
      if (look.style === 'domes') {
        out.push(domeHall(x, 40, `dh${i++}`, true));
        x += 42;
        continue;
      }
    }
    const w = 30 + r() * 18;
    const k = `b${i++}`;
    switch (look.style) {
      case 'brick':
        out.push(brickWarehouse(x, w, look.south ? 22 + r() * 12 : 26 + r() * 22, look.south, i, k));
        break;
      case 'pagoda':
        out.push(godown(x, w, 15 + r() * 7, k));
        break;
      case 'domes':
        out.push(domeHall(x, w * 0.8, k, false));
        break;
      case 'americas': {
        const paints = [mix(HUD.seaShallow, HUD.sail, 45), mix(HUD.coin, HUD.sail, 50), mix(HUD.seal, HUD.sail, 40), mix(HUD.jungle, HUD.sail, 40)];
        out.push(clapboard(x, w * 0.85, 20 + r() * 14, paints[i % paints.length], look.palms, k));
        break;
      }
      case 'cape':
        out.push(capeGable(x, w * 0.85, 17 + r() * 8, k));
        break;
      case 'gum':
        out.push(bondStore(x, w, 20 + r() * 12, k));
        break;
    }
    // Trees between some buildings.
    if (r() < 0.55) {
      const tx = x + w * (look.style === 'domes' ? 0.8 : 0.85) + 2;
      if (look.style === 'gum') trees.push(<GumTree key={`t${i}`} x={tx} y={BASE} s={0.9 + r() * 0.3} fill={mix(HUD.jungle, HUD.sky, 72)} />);
      else if (look.palms) trees.push(<Palm key={`t${i}`} x={tx} y={BASE} s={0.85 + r() * 0.3} lean={-10 + r() * 20} />);
      else if (look.style === 'americas') trees.push(<Pine key={`t${i}`} x={tx} y={BASE} s={0.9 + r() * 0.4} />);
    }
    x += (look.style === 'domes' ? w * 0.8 : look.style === 'americas' || look.style === 'cape' ? w * 0.85 : w) + 2 + r() * 4;
  }
  return (
    <g className="tr-ps-anim tr-ps-drift-mid">
      {out}
      {trees}
      {look.style === 'brick' && crane(qx + 10, hang)}
      {look.style === 'pagoda' && lanternString(qx + 6, vw)}
    </g>
  );
}

function lanternString(x0: number, vw: number): ReactNode {
  const x1 = Math.min(vw - 70, x0 + 110);
  const pts = [0.15, 0.35, 0.55, 0.75, 0.92].map(t => x0 + (x1 - x0) * t);
  return (
    <g key="lanterns">
      <path d={`M${x0} 96 Q${(x0 + x1) / 2} 104 ${x1} 96`} fill="none" stroke={INK} strokeWidth={0.4} />
      {pts.map((px, i) => {
        const t = (px - x0) / (x1 - x0);
        const py = 96 + 16 * t * (1 - t);
        return (
          <g key={i} className="tr-ps-anim tr-ps-swing" style={{ transformOrigin: `${px}px ${py}px` }}>
            <ellipse cx={px} cy={py + 3} rx={2.2} ry={2.8} fill={HUD.seal} stroke={INK} strokeWidth={0.35} />
            <path d={`M${px - 1.4} ${py + 0.6} h2.8 M${px - 1.4} ${py + 5.4} h2.8`} stroke={HUD.brass} strokeWidth={0.6} />
            <ellipse cx={px - 0.6} cy={py + 2.4} rx={0.7} ry={1.2} style={fill(SCENE.glow)} />
          </g>
        );
      })}
    </g>
  );
}

// ---------------------------------------------------------------------------
// The quay
// ---------------------------------------------------------------------------

function quayBody(look: QuayLook, vw: number, qx: number): ReactNode {
  const timber = look.style === 'americas';
  const ghats = look.style === 'domes';
  const deck = timber ? HUD.wood : ghats ? mix(HUD.sand, HUD.coin, 68) : look.style === 'gum' ? mix(HUD.sand, HUD.coin, 64) : mix(HUD.sailShade, HUD.woodDark, 66);
  const face = timber ? HUD.woodDark : ghats ? mix(HUD.sand, HUD.woodDark, 62) : look.style === 'gum' ? mix(HUD.sand, HUD.woodDark, 60) : mix(HUD.sailShade, HUD.woodEdge, 46);
  const out: ReactNode[] = [];
  // Deck, receding: its back edge a little in from the front so it reads as a surface.
  out.push(<path key="deck" d={`M${qx + 4} ${QUAY_BACK} H${vw + 2} V${QUAY_FRONT} H${qx - 4} Z`} style={fill(deck)} />);
  // Shade under the buildings, light toward the front edge: the deck reads as a lit surface.
  out.push(<path key="deck-shade" d={`M${qx + 4} ${QUAY_BACK} H${vw + 2} V${QUAY_BACK + 4} H${qx + 3} Z`} fill={HUD.shadowAmbient} />);
  if (!timber) {
    // Paving setts receding: joints converge a little toward the back.
    for (let x = qx + 10; x < vw; x += 14) out.push(<path key={`pv${x}`} d={`M${x} ${QUAY_BACK + 4} L${x - 2} ${QUAY_FRONT}`} stroke={INK} strokeWidth={0.22} opacity={0.22} />);
    out.push(<path key="pv-row" d={`M${qx + 2} ${QUAY_BACK + 8.5} H${vw + 2}`} stroke={INK} strokeWidth={0.22} opacity={0.2} />);
  }
  out.push(<path key="lip" d={`M${qx + 4} ${QUAY_BACK} H${vw + 2}`} stroke={INK} strokeWidth={0.5} opacity={0.5} />);
  out.push(rim('front-rim', `M${qx - 3} ${QUAY_FRONT + 0.3} H${vw + 2}`, 0.6, 0.5));
  out.push(<path key="light" d={`M${qx - 3} ${QUAY_FRONT - 0.6} H${vw + 2}`} stroke={HUD.sail} strokeWidth={0.8} opacity={0.45} />);
  if (timber) {
    for (let y = QUAY_BACK + 3; y < QUAY_FRONT; y += 3.4) out.push(<path key={`pl${y}`} d={`M${qx} ${y} H${vw + 2}`} stroke={INK} strokeWidth={0.25} opacity={0.35} />);
    // Piles and cross-bracing, open water seen between them.
    out.push(<rect key="face-shadow" x={qx - 4} y={QUAY_FRONT} width={vw - qx + 8} height={QUAY_FACE - QUAY_FRONT} style={fill(mix(HUD.seaDeep, HUD.woodEdge, 60))} />);
    for (let x = qx - 2; x < vw + 4; x += 9) {
      out.push(<rect key={`pile${x}`} x={x} y={QUAY_FRONT} width={3.2} height={QUAY_FACE - QUAY_FRONT + 4} fill={face} stroke={INK} strokeWidth={0.35} />);
      out.push(<path key={`br${x}`} d={`M${x + 3.2} ${QUAY_FRONT + 2} L${x + 9} ${QUAY_FACE - 3}`} stroke={face} strokeWidth={1.1} />);
    }
    out.push(<rect key="beam" x={qx - 4} y={QUAY_FRONT} width={vw - qx + 8} height={2.6} fill={HUD.woodDark} stroke={INK} strokeWidth={0.4} />);
  } else if (ghats) {
    // Ghats: broad steps down to the water.
    const steps = 5;
    for (let s = 0; s < steps; s++) {
      const y = QUAY_FRONT + s * ((QUAY_FACE - QUAY_FRONT) / steps);
      out.push(<rect key={`st${s}`} x={qx - 4 - s * 2} y={y} width={vw - qx + 8 + s * 2} height={(QUAY_FACE - QUAY_FRONT) / steps + 0.4} style={fill(s % 2 ? face : deck)} />);
      out.push(<path key={`stl${s}`} d={`M${qx - 4 - s * 2} ${y} H${vw + 2}`} stroke={INK} strokeWidth={0.3} opacity={0.45} />);
    }
  } else {
    out.push(<rect key="face" x={qx - 4} y={QUAY_FRONT} width={vw - qx + 8} height={QUAY_FACE - QUAY_FRONT} style={fill(face)} />);
    for (let row = 0; row < 4; row++) {
      const y = QUAY_FRONT + 4.5 * row;
      out.push(<path key={`c${row}`} d={`M${qx - 4} ${y} H${vw + 2}`} stroke={INK} strokeWidth={0.3} opacity={0.35} />);
      for (let x = qx - 4 + (row % 2 ? 6 : 0); x < vw; x += 12) {
        out.push(<path key={`j${row}-${x}`} d={`M${x} ${y} v4.5`} stroke={INK} strokeWidth={0.3} opacity={0.3} />);
      }
    }
    // A timber fender and mooring rings.
    out.push(<rect key="fender" x={qx - 4} y={QUAY_FRONT} width={vw - qx + 8} height={1.8} fill={HUD.woodDark} />);
    for (let x = qx + 20; x < vw; x += 46) out.push(<circle key={`ring${x}`} cx={x} cy={QUAY_FRONT + 7} r={1.5} fill="none" stroke={HUD.woodEdge} strokeWidth={0.6} />);
  }
  // A green line of weed and the face's reflection in the water.
  out.push(<path key="weed" d={`M${qx - 6} ${QUAY_FACE} H${vw + 2}`} style={{ stroke: mix(HUD.jungleDark, HUD.seaDeep, 60) }} strokeWidth={1.4} />);
  out.push(<rect key="refl" x={qx - 6} y={QUAY_FACE + 0.6} width={vw - qx + 8} height={7} style={fill(face)} opacity={0.22} />);
  // Furniture on the deck.
  out.push(<Bollard key="bol1" x={qx + 1} y={QUAY_FRONT - 1} />);
  out.push(<Bollard key="bol2" x={vw - 62} y={QUAY_FRONT - 1} />);
  return <g>{out}</g>;
}

/** Things nearest the eye, framing the top-left corner: fronds, lanterns, gum leaves, a block and tackle. */
function foreground(look: QuayLook): ReactNode {
  const leaf = mix(HUD.jungleDark, HUD.woodEdge, 78);
  if (look.palms && look.style !== 'gum') {
    return (
      <g className="tr-ps-anim tr-ps-sway-fore" style={{ transformOrigin: '-6px -6px' }}>
        {[
          'M-6 -6 Q14 0 26 18 Q12 8 -6 6',
          'M-6 -6 Q20 -4 40 6 Q18 4 -6 2',
          'M-6 -6 Q6 6 10 30 Q2 12 -6 8',
        ].map((d, i) => (
          <path key={i} d={d} style={fill(leaf)} opacity={0.92} />
        ))}
        {[[4, 2], [14, 5], [24, 9]].map(([cx, cy]) => (
          <path key={cx} d={`M${cx} ${cy} l3 4`} stroke={HUD.jungle} strokeWidth={0.6} opacity={0.6} />
        ))}
      </g>
    );
  }
  if (look.style === 'gum') {
    return (
      <g className="tr-ps-anim tr-ps-sway-fore" style={{ transformOrigin: '-4px -4px' }}>
        <path d="M-4 -4 Q14 4 30 6" fill="none" stroke={HUD.woodDark} strokeWidth={1.2} />
        {[6, 12, 18, 24, 30].map((lx, i) => (
          <path key={lx} d={`M${lx} ${1 + i * 1.2} q-2 6 1 11 q3 -5 -1 -11 Z`} style={fill(mix(HUD.jungle, HUD.woodEdge, 70))} opacity={0.9} />
        ))}
      </g>
    );
  }
  return null;
}

export interface QuayLayers {
  far: ReactNode;
  bay: ReactNode;
  mid: ReactNode;
  quay: ReactNode;
  fore: ReactNode;
}

/** Every layer of one port's waterfront, for a scene `vw` units wide with the quay starting at `qx`. */
export function quayLayers(look: QuayLook, vw: number, qx: number, hang: string, avoid: Avoid = null): QuayLayers {
  return {
    far: farShore(look, vw, avoid),
    bay: bayVessel(look, Math.max(26, qx * 0.55)),
    mid: buildings(look, vw, qx, hang, avoid),
    quay: quayBody(look, vw, qx),
    fore: foreground(look),
  };
}

// ---------------------------------------------------------------------------
// The viewer's own establishment (port upgrades, 8.4)
// ---------------------------------------------------------------------------

/** Width of the viewer's warehouse on the quay, door to door, for the scene to leave room. */
export const OWN_WAREHOUSE_W = 36;

/**
 * Her warehouse at this port: a stout gabled store standing on the back of the quay, its boards in
 * her colour, a name band and her swallow-tail on the ridge, the loading doors open. `x` is its left
 * edge. The stored lots are drawn by the scene, stacked at its door on the quay front.
 */
export function OwnWarehouse({ x, colour, wharf }: { x: number; colour: string; wharf: boolean }) {
  const w = OWN_WAREHOUSE_W;
  const h = 26;
  const top = BASE - h;
  const ridge = top - 10;
  const wall = mix(colour, HUD.sail, 82);
  const shade = mix(colour, HUD.woodEdge, 60);
  const roof = mix(colour, HUD.woodDark, 55);
  const cx = x + w / 2;
  return (
    <g aria-hidden="true">
      {/* Shadow on the deck, then the walls. */}
      <path d={`M${x - 1} ${BASE + 0.5} H${x + w + 4} L${x + w + 1} ${BASE + 3} H${x - 3} Z`} fill={HUD.shadowAmbient} />
      <path d={`M${x} ${BASE} V${top} L${cx} ${ridge} L${x + w} ${top} V${BASE} Z`} style={fill(wall)} stroke={INK} strokeWidth={0.55} />
      <path d={`M${x + w * 0.78} ${BASE} V${top + 0.4} L${x + w} ${top} V${BASE} Z`} style={fill(shade)} opacity={0.5} />
      {/* Weatherboards. */}
      {[0.22, 0.42, 0.62, 0.82].map(t => (
        <path key={t} d={`M${x} ${top + h * t} h${w}`} stroke={INK} strokeWidth={0.25} opacity={0.35} />
      ))}
      <path d={`M${x - 2.4} ${top + 0.8} L${cx} ${ridge - 1.6} L${x + w + 2.4} ${top + 0.8}`} fill="none" style={{ stroke: roof }} strokeWidth={2.6} strokeLinejoin="round" />
      {/* Name band across the gable, a brass rule under it. */}
      <rect x={x + 5} y={top + 1.4} width={w - 10} height={4.2} rx={0.6} style={fill(mix(HUD.sail, HUD.sailShade, 70))} stroke={INK} strokeWidth={0.3} />
      <path d={`M${x + 8} ${top + 3.5} H${x + w - 8}`} style={{ stroke: colour }} strokeWidth={1.2} strokeLinecap="round" />
      {/* The doors, open: dark inside, one leaf folded back each side. */}
      <rect x={cx - 7.2} y={BASE - 14.2} width={14.4} height={14.2} style={fill(mix(colour, HUD.woodEdge, 75))} stroke={INK} strokeWidth={0.35} />
      <rect x={cx - 6} y={BASE - 13} width={12} height={13} fill={HUD.woodDark} stroke={INK} strokeWidth={0.35} />
      <path d={`M${cx - 6} ${BASE - 13} l-3.2 1.4 V${BASE - 0.4} l3.2 0.4 Z M${cx + 6} ${BASE - 13} l3.2 1.4 V${BASE - 0.4} l-3.2 0.4 Z`} style={fill(shade)} stroke={INK} strokeWidth={0.3} />
      {/* A hoist beam over the doors, its rope and hook. */}
      <path d={`M${cx} ${top + 7} h7 M${cx + 6.4} ${top + 7} V${BASE - 15}`} stroke={INK} strokeWidth={0.5} fill="none" />
      <path d={`M${cx + 6.4} ${BASE - 15} q1.4 0.6 0 2`} stroke={INK} strokeWidth={0.45} fill="none" />
      {/* Her swallow-tail on the ridge; a wharf flies a second, longer one. */}
      <path d={`M${cx} ${ridge - 1} V${ridge - 11}`} stroke={INK} strokeWidth={0.55} />
      <path d={`M${cx} ${ridge - 11} h8 l-2.4 2.2 l2.4 2.2 h-8 Z`} style={fill(colour)} stroke={INK} strokeWidth={0.3} />
      {wharf && <path d={`M${x + 2} ${top - 0.4} V${top - 7} M${x + 2} ${top - 7} h6 l-1.8 1.6 l1.8 1.6 h-6`} style={{ stroke: INK, fill: colour }} strokeWidth={0.3} />}
    </g>
  );
}

/**
 * Her wharf: a short private jetty of planks on piles, run out from the quay's end along her ship's
 * side, with a bollard and a post at its head flying her colour. `x0` is where it leaves the quay,
 * `x1` its outer end (to the left), `y` the plank deck (just above the waterline of the ship at it).
 */
export function PrivateJetty({ x0, x1, y, colour }: { x0: number; x1: number; y: number; colour: string }) {
  const piles: ReactNode[] = [];
  for (let x = x1 + 2; x < x0; x += 8) {
    piles.push(<rect key={x} x={x} y={y + 3} width={1.8} height={160 - y} fill={HUD.woodDark} stroke={INK} strokeWidth={0.25} />);
  }
  return (
    <g aria-hidden="true">
      <rect x={x1} y={y + 3.4} width={x0 - x1} height={6} fill={HUD.seaDeep} opacity={0.2} />
      {piles}
      {/* The plank deck, its lit top edge and a fender in her colour along the face. */}
      <rect x={x1} y={y} width={x0 - x1} height={3.4} style={fill(mix(HUD.wood, HUD.sail, 80))} stroke={INK} strokeWidth={0.4} />
      <path d={`M${x1} ${y + 0.4} H${x0}`} stroke={HUD.sail} strokeWidth={0.5} opacity={0.6} />
      <path d={`M${x1 + 1} ${y + 3} H${x0}`} style={{ stroke: colour }} strokeWidth={0.9} />
      {Array.from({ length: Math.floor((x0 - x1) / 3.2) }, (_, i) => (
        <path key={i} d={`M${x1 + 3.2 * (i + 1)} ${y} v2.6`} stroke={INK} strokeWidth={0.2} opacity={0.4} />
      ))}
      {/* Mooring posts standing up from the deck. */}
      {[0.35, 0.7].map(t => (
        <rect key={t} x={x1 + (x0 - x1) * t} y={y - 3.6} width={1.6} height={3.8} fill={HUD.woodDark} stroke={INK} strokeWidth={0.25} />
      ))}
      <Bollard x={x1 + 5} y={y + 0.2} />
      {/* The post at its head, her colour on it. */}
      <path d={`M${x1 + 1.2} ${y + 0.4} V${y - 9}`} stroke={INK} strokeWidth={0.7} />
      <path d={`M${x1 + 1.2} ${y - 9} h-6 l1.8 1.6 l-1.8 1.6 h6 Z`} style={fill(colour)} stroke={INK} strokeWidth={0.3} />
    </g>
  );
}
