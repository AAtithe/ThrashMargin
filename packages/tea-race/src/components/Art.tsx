import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { HUD, UI } from '../theme';
import { CAPTAIN_COLOURS, type ShipClassId } from '../sim/rules';
import { GOOD_BY_ID } from '../sim/content';

/**
 * The game's illustrations, all inline SVG so they theme with the page and cost no requests.
 *
 * Drawn as small engraved vignettes rather than icons: line work in `currentColor`, washes from the
 * UI tokens, so a card coloured for a storm draws its storm in the storm's colour and the whole set
 * follows light and dark mode without a second palette. Nothing here knows about game state.
 */

// ---------------------------------------------------------------------------
// Dice
// ---------------------------------------------------------------------------

const PIPS: Record<number, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.27, 0.25], [0.73, 0.25], [0.27, 0.5], [0.73, 0.5], [0.27, 0.75], [0.73, 0.75]],
};

/** One die face. `tone` colours the pips; a spent die is drawn faint. */
export function Die({
  value,
  size = 18,
  tone = UI.text,
  faint = false,
  title,
}: {
  value: number;
  size?: number;
  tone?: string;
  faint?: boolean;
  title?: string;
}) {
  const pips = PIPS[value] ?? [];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      style={{ display: 'inline-block', verticalAlign: 'middle', opacity: faint ? 0.45 : 1, flex: '0 0 auto' }}
      role="img"
      aria-label={title ?? `a ${value}`}
    >
      <rect x={1} y={1} width={18} height={18} rx={4} fill={UI.panel} stroke={tone} strokeWidth={1.3} />
      {pips.map(([x, y], i) => (
        <circle key={i} cx={1 + x * 18} cy={1 + y * 18} r={1.75} fill={tone} />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Ships, in profile
// ---------------------------------------------------------------------------

/**
 * A ship side-on, by hull class, in the same rig and line language as `ShipPortrait`: one `RIGS`
 * entry per class drives both (mast heights, square tiers per mast, a gaff mizzen for the barque, the
 * Indiaman's raised stern and gunport band). Canvas `--tr-sail` with `--tr-sail-shade` on the leeward
 * edge, hull `--tr-wood-dark`, ink `--tr-wood-edge`. Her owner's colour is the band along the hull,
 * the swallow-tail at the main truck and the ensign; `pennant` (gold in the tea race) flies at the
 * fore truck. A damaged ship has lost her fore-topmast and shows a broken stump. Bow to the right.
 */
export function ShipProfile({
  shipClass = 'clipper',
  colour,
  width = 64,
  damaged = false,
  pennant,
  heel = 0,
}: {
  shipClass?: ShipClassId;
  colour: string;
  width?: number;
  damaged?: boolean;
  /** A small flag at the fore truck — gold for a ship in the tea race. */
  pennant?: string;
  /** Degrees of heel, for a ship being driven. */
  heel?: number;
}) {
  const cls: ShipClassId = shipClass === 'barque' || shipClass === 'indiaman' ? shipClass : 'clipper';
  const rig = RIGS[cls];
  const deck = 31;
  const k = 0.52; // RIGS heights are drawn for the 100-unit portrait
  // Fore, main, mizzen: RIGS order. Side-on, the fore is at the bow (right).
  const masts = [57, 40, 23].map((x, i) => ({ x, h: rig.heights[i] * k, tiers: rig.tiers[i] }));
  const course = rig.course * 0.66;
  const sternTop = rig.indiaman ? deck - 5 : deck - 2;
  const keelY = deck + rig.depth * 0.6;
  const ink = HUD.woodEdge;

  const sails: ReactNode[] = [];
  masts.forEach((m, mi) => {
    const broken = damaged && mi === 0;
    const h = broken ? m.h * 0.5 : m.h;
    if (m.tiers === 0) {
      // Gaff mizzen, set abaft the mast.
      const top = deck - h + 3;
      sails.push(
        <path key={`g${mi}`} d={`M${m.x - 0.6} ${deck - 2.5} L${m.x - 0.6} ${top} L${m.x - 11} ${top + 3} Q${m.x - 12} ${deck - 9} ${m.x - 13.5} ${deck - 3} Z`} fill={HUD.sail} stroke={ink} strokeWidth={0.6} />,
        <path key={`gs${mi}`} d={`M${m.x - 0.8} ${top + 0.6} L${m.x - 3} ${top + 1.2} L${m.x - 3} ${deck - 2.8} L${m.x - 0.8} ${deck - 2.6} Z`} fill={HUD.sailShade} />,
      );
      return;
    }
    const tiers = broken ? Math.max(1, m.tiers - 2) : m.tiers;
    const span = h - 3;
    const tierH = (broken ? m.h - 3 : span) / m.tiers;
    for (let t = 0; t < tiers; t++) {
      const yb = deck - 2.5 - tierH * t;
      const yt = yb - tierH + 0.9;
      const wb = course * (1 - t * 0.16);
      const wt = course * (1 - (t + 1) * 0.16) + 1;
      sails.push(
        <g key={`${mi}-${t}`}>
          <path
            d={`M${m.x - wt / 2} ${yt} L${m.x + wt / 2} ${yt} Q${m.x + wb / 2 + 0.9} ${(yt + yb) / 2} ${m.x + wb / 2} ${yb} Q${m.x} ${yb + 1.4} ${m.x - wb / 2} ${yb} Q${m.x - wb / 2 + 0.9} ${(yt + yb) / 2} ${m.x - wt / 2} ${yt} Z`}
            fill={HUD.sail}
            stroke={ink}
            strokeWidth={0.6}
          />
          <path d={`M${m.x + wt / 2 - 1.8} ${yt + 0.3} L${m.x + wt / 2} ${yt} Q${m.x + wb / 2 + 0.9} ${(yt + yb) / 2} ${m.x + wb / 2} ${yb} L${m.x + wb / 2 - 2.2} ${yb + 0.3} Z`} fill={HUD.sailShade} />
          <line x1={m.x - wt / 2 - 0.4} y1={yt} x2={m.x + wt / 2 + 0.4} y2={yt} stroke={ink} strokeWidth={0.7} />
        </g>,
      );
    }
  });

  const fore = masts[0];
  const main = masts[1];
  const mizzen = masts[2];
  const foreH = damaged ? fore.h * 0.5 : fore.h;
  const hull = `M5 ${sternTop} L9 ${sternTop} Q40 ${deck + 1.6} 72 ${deck - 2} Q68 ${keelY - 1} 58 ${keelY} L17 ${keelY} Q8 ${keelY - 2} 6 ${deck} Z`;

  return (
    <svg width={width} height={width * 0.62} viewBox="0 0 80 50" style={{ display: 'block', overflow: 'visible', flex: '0 0 auto' }} aria-hidden="true">
      <path d="M0 43 Q10 40 20 43 T40 43 T60 43 T80 43" fill="none" stroke={HUD.seaMid} strokeWidth={1} opacity={0.8} />
      <path d="M4 47 Q14 44 24 47 T44 47 T64 47 T84 47" fill="none" stroke={HUD.seaShallow} strokeWidth={0.8} opacity={0.7} />
      <g transform={`rotate(${heel} 40 40)`}>
        {/* Bowsprit, forestay and jibs to the fore topmast head. */}
        <line x1={70} y1={deck - 1.6} x2={79} y2={deck - 7} stroke={HUD.woodDark} strokeWidth={1.2} strokeLinecap="round" />
        <line x1={79} y1={deck - 7} x2={fore.x} y2={deck - foreH} stroke={ink} strokeWidth={0.35} />
        <path d={`M${fore.x + 1} ${deck - foreH + 3} L78 ${deck - 6.5} L${fore.x + 4} ${deck - 3} Z`} fill={HUD.sail} stroke={ink} strokeWidth={0.6} />
        {cls === 'clipper' && !damaged && (
          <path d={`M${fore.x + 1} ${deck - foreH + 1} L79 ${deck - 7.4} L${fore.x + 7} ${deck - foreH + 9} Z`} fill={HUD.sailShade} stroke={ink} strokeWidth={0.5} />
        )}
        {/* Spanker abaft a square-rigged mizzen. */}
        {mizzen.tiers > 0 && (
          <path d={`M${mizzen.x - 1} ${deck - 3} L${mizzen.x - 1} ${deck - mizzen.h * 0.55} L${mizzen.x - 11} ${deck - mizzen.h * 0.45} L${mizzen.x - 13} ${deck - 3.4} Z`} fill={HUD.sail} stroke={ink} strokeWidth={0.6} />
        )}
        {masts.map((m, i) => {
          const h = damaged && i === 0 ? foreH : m.h;
          return <line key={m.x} x1={m.x} y1={deck} x2={m.x} y2={deck - h - 1} stroke={HUD.woodDark} strokeWidth={1.2} strokeLinecap="round" />;
        })}
        {sails}
        {damaged && <path d={`M${fore.x} ${deck - foreH - 1} l3 -2.4 l-0.8 -2`} stroke={UI.bad} strokeWidth={1.2} fill="none" strokeLinecap="round" />}
        {/* Swallow-tail at the main truck in her owner's colour; a racing pennant at the fore. */}
        <path d={`M${main.x} ${deck - main.h - 1} l9 1.4 l-3 2 l3 2 l-9 1.4 Z`} fill={colour} stroke={ink} strokeWidth={0.5} />
        {pennant && !damaged && <path d={`M${fore.x} ${deck - fore.h - 1} l7 1.8 l-7 1.8 Z`} fill={pennant} stroke={ink} strokeWidth={0.35} />}
        {/* Hull, the owner's band, a brass strake. */}
        <path d={hull} fill={HUD.woodDark} stroke={ink} strokeWidth={0.8} strokeLinejoin="round" />
        <path d={`M8 ${sternTop + 2.6} Q40 ${deck + 4.4} 70 ${deck + 0.4}`} fill="none" stroke={colour} strokeWidth={2.4} />
        <path d={`M10 ${sternTop + 5} Q40 ${deck + 6.8} 66 ${deck + 3}`} fill="none" stroke={HUD.brass} strokeWidth={0.6} />
        {rig.indiaman && (
          <g>
            <path d={`M12 ${sternTop + 7.4} Q40 ${deck + 8.6} 64 ${deck + 5}`} fill="none" stroke={HUD.brassBright} strokeWidth={2.4} />
            {[18, 26, 34, 42, 50, 58].map(x => (
              <rect key={x} x={x - 1.2} y={deck + 6.6 - (x > 40 ? (x - 40) * 0.06 : 0)} width={2.4} height={2} fill={ink} />
            ))}
            {[0, 1].map(i => (
              <rect key={i} x={6.2} y={sternTop + 1.2 + i * 2.4} width={2.2} height={1.5} fill={HUD.brassBright} stroke={ink} strokeWidth={0.3} />
            ))}
          </g>
        )}
        {/* Ensign at the stern. */}
        <line x1={6.5} y1={sternTop} x2={4.5} y2={sternTop - 7} stroke={ink} strokeWidth={0.6} />
        <path d={`M4.5 ${sternTop - 7} l-4 0.7 l0.3 3 l4 -0.7 Z`} fill={colour} stroke={ink} strokeWidth={0.4} />
        <path d={`M72 ${keelY - 2} q4 2 8 1`} fill="none" stroke={HUD.seaFoam} strokeWidth={1} strokeLinecap="round" />
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Vignettes
// ---------------------------------------------------------------------------

export type VignetteKind =
  | 'storm'
  | 'piracy'
  | 'insurance'
  | 'contract'
  | 'event'
  | 'declare'
  | 'lapse'
  | 'victory'
  | 'teaRace'
  | 'derelict'
  | 'castaways'
  | 'trader'
  | 'pilot'
  | 'crackOn'
  | 'spar'
  | 'repair'
  | 'deliver';

const wave = (y: number, o = 1, w = 0.9) => (
  <path
    d={`M0 ${y} Q6 ${y - 3} 12 ${y} T24 ${y} T36 ${y} T48 ${y}`}
    fill="none"
    stroke="currentColor"
    strokeWidth={w}
    opacity={o}
  />
);

/** A tiny ship for inside a vignette. */
const littleShip = (x: number, y: number, s = 1, damaged = false) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-9 0 L9 0 Q7 4 4 4 L-6 4 Q-8 3 -9 0 Z" fill="currentColor" />
    <line x1={-3} y1={0} x2={-3} y2={damaged ? -6 : -12} stroke="currentColor" strokeWidth={0.9} />
    <line x1={3} y1={0} x2={3} y2={-13} stroke="currentColor" strokeWidth={0.9} />
    {!damaged && <path d="M-6 -11 L0 -11 L-0.5 -3 L-5.5 -3 Z" fill={UI.panel} stroke="currentColor" strokeWidth={0.6} />}
    <path d="M0 -12 L6 -12 L5.5 -3 L0.5 -3 Z" fill={UI.panel} stroke="currentColor" strokeWidth={0.6} />
  </g>
);

const SCENES: Record<VignetteKind, ReactNode> = {
  storm: (
    <>
      <path d="M8 14 Q8 6 17 7 Q20 1 28 4 Q36 2 38 9 Q45 10 42 16 Z" fill={UI.panelRaised} stroke="currentColor" strokeWidth={0.9} />
      <path d="M24 16 L20 25 L25 25 L21 33" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" />
      <g transform="rotate(-14 24 36)">{littleShip(30, 37, 0.8)}</g>
      {wave(41, 1, 1.1)}
      {wave(45, 0.6)}
      <path d="M6 20 l-2 6 M12 20 l-2 6 M36 20 l-2 6 M42 20 l-2 6" stroke="currentColor" strokeWidth={0.6} opacity={0.6} />
    </>
  ),
  piracy: (
    <>
      <path d="M14 8 L34 8 Q36 16 34 24 L14 24 Z" fill="currentColor" />
      <line x1={14} y1={6} x2={14} y2={42} stroke="currentColor" strokeWidth={1.2} />
      <circle cx={24} cy={14} r={3.4} fill={UI.panel} />
      <rect x={22.2} y={16} width={3.6} height={2} fill={UI.panel} />
      <path d="M18 20 L30 23 M30 20 L18 23" stroke={UI.panel} strokeWidth={1.4} />
      {wave(42, 1)}
      {wave(46, 0.5)}
    </>
  ),
  insurance: (
    <>
      <rect x={12} y={6} width={24} height={32} fill={UI.panel} stroke="currentColor" strokeWidth={0.9} />
      <path d="M16 12 H32 M16 16 H32 M16 20 H28 M16 24 H30" stroke="currentColor" strokeWidth={0.7} opacity={0.6} />
      <circle cx={30} cy={33} r={5} fill="currentColor" />
      <path d="M27.5 33 l2 2 l3.5 -4" stroke={UI.panel} strokeWidth={1.2} fill="none" />
    </>
  ),
  contract: (
    <>
      <path d="M10 8 H34 L38 12 V40 H10 Z" fill={UI.panel} stroke="currentColor" strokeWidth={0.9} />
      <path d="M14 15 H32 M14 20 H34 M14 25 H30" stroke="currentColor" strokeWidth={0.7} opacity={0.6} />
      <circle cx={30} cy={33} r={4} fill={UI.bad} opacity={0.85} />
      <path d="M28 37 l-1 5 l3 -2 l3 2 l-1 -5" fill={UI.bad} opacity={0.85} />
    </>
  ),
  event: (
    <>
      <rect x={6} y={10} width={36} height={28} fill={UI.panel} stroke="currentColor" strokeWidth={0.9} />
      <rect x={9} y={13} width={30} height={6} fill="currentColor" />
      <path d="M9 23 H24 M9 27 H24 M9 31 H24 M9 35 H20" stroke="currentColor" strokeWidth={0.7} opacity={0.6} />
      <rect x={27} y={23} width={12} height={12} fill={UI.panelRaised} stroke="currentColor" strokeWidth={0.6} />
    </>
  ),
  declare: (
    <>
      <path d="M24 6 L27.5 17 H39 L29.8 23.8 L33.2 35 L24 28 L14.8 35 L18.2 23.8 L9 17 H20.5 Z" fill="currentColor" />
      <path d="M8 40 H40" stroke="currentColor" strokeWidth={0.9} />
    </>
  ),
  lapse: (
    <>
      <rect x={12} y={8} width={24} height={30} fill={UI.panel} stroke="currentColor" strokeWidth={0.9} />
      <path d="M12 8 L36 38 M36 8 L12 38" stroke={UI.bad} strokeWidth={1.6} />
    </>
  ),
  victory: (
    <>
      <path d="M10 34 L12 14 L19 22 L24 10 L29 22 L36 14 L38 34 Z" fill="currentColor" />
      <rect x={10} y={35} width={28} height={4} fill="currentColor" />
      <circle cx={24} cy={10} r={2} fill={UI.panel} />
    </>
  ),
  teaRace: (
    <>
      <rect x={4} y={26} width={14} height={13} fill={UI.tintBrass} stroke="currentColor" strokeWidth={0.9} />
      <path d="M4 30 H18 M11 26 V39" stroke="currentColor" strokeWidth={0.6} opacity={0.7} />
      <path d="M7 34 q2 -3 4 0 q2 3 4 0" fill="none" stroke="currentColor" strokeWidth={0.7} />
      {littleShip(32, 30, 1.05)}
      <path d="M41 6 V20" stroke="currentColor" strokeWidth={0.9} />
      <path d="M41 6 H47 V11 H41 Z" fill="currentColor" />
      <path d="M41 6 H44 V8.5 H41 Z M44 8.5 H47 V11 H44 Z" fill={UI.panel} />
      {wave(39, 0.9)}
      {wave(44, 0.5)}
    </>
  ),
  derelict: (
    <>
      <g transform="rotate(18 24 30)">
        <path d="M8 30 L38 30 Q36 37 32 37 L12 37 Q9 35 8 30 Z" fill="currentColor" />
        <line x1={18} y1={30} x2={18} y2={22} stroke="currentColor" strokeWidth={1.1} />
        <path d="M18 22 l4 -3" stroke="currentColor" strokeWidth={1.1} />
        <line x1={28} y1={30} x2={28} y2={25} stroke="currentColor" strokeWidth={1.1} />
      </g>
      {wave(40, 1)}
      {wave(45, 0.5)}
      <circle cx={38} cy={10} r={3} fill="none" stroke="currentColor" strokeWidth={0.7} opacity={0.6} />
    </>
  ),
  castaways: (
    <>
      <path d="M6 36 Q24 26 42 36 Z" fill={UI.tintBrass} stroke="currentColor" strokeWidth={0.8} />
      <path d="M30 34 Q31 22 28 12" fill="none" stroke="currentColor" strokeWidth={1.3} />
      <path d="M28 12 q-8 -2 -12 4 M28 12 q8 -3 12 3 M28 12 q-3 -6 -9 -6 M28 12 q4 -6 10 -5" fill="none" stroke="currentColor" strokeWidth={1} />
      <path d="M14 30 Q12 22 16 16 Q12 12 15 8" fill="none" stroke="currentColor" strokeWidth={0.8} opacity={0.6} strokeDasharray="2 2" />
      {wave(41, 1)}
      {wave(46, 0.5)}
    </>
  ),
  trader: (
    <>
      <path d="M8 32 L38 32 Q36 38 30 38 L14 38 Q9 37 8 32 Z" fill="currentColor" />
      <line x1={22} y1={32} x2={22} y2={8} stroke="currentColor" strokeWidth={1} />
      <path d="M22 8 Q36 14 34 30 L22 30 Z" fill={UI.panel} stroke="currentColor" strokeWidth={0.8} />
      <path d="M23 13 H31 M23 18 H34 M23 23 H34" stroke="currentColor" strokeWidth={0.5} opacity={0.6} />
      <rect x={10} y={27} width={6} height={5} fill={UI.tintBrass} stroke="currentColor" strokeWidth={0.6} />
      {wave(42, 1)}
      {wave(46, 0.5)}
    </>
  ),
  pilot: (
    <>
      <path d="M12 34 L32 34 Q30 39 26 39 L16 39 Q13 38 12 34 Z" fill="currentColor" />
      <line x1={22} y1={34} x2={22} y2={20} stroke="currentColor" strokeWidth={0.9} />
      <path d="M22 20 L30 32 L22 32 Z" fill={UI.panel} stroke="currentColor" strokeWidth={0.7} />
      <rect x={34} y={10} width={6} height={8} fill={UI.tintBrass} stroke="currentColor" strokeWidth={0.8} />
      <path d="M37 8 v2 M33 18 h8" stroke="currentColor" strokeWidth={0.8} />
      <path d="M37 14 m-5 0 a5 5 0 1 0 10 0 a5 5 0 1 0 -10 0" fill="none" stroke={UI.brass} strokeWidth={0.5} opacity={0.6} />
      <path d="M2 26 q4 -2 6 0 q3 2 6 0" fill="none" stroke="currentColor" strokeWidth={0.7} opacity={0.6} />
      {wave(43, 1)}
    </>
  ),
  crackOn: (
    <>
      <g transform="rotate(-12 24 32)">{littleShip(24, 32, 1.4)}</g>
      <path d="M38 34 q4 -6 8 -4 M36 30 q5 -8 10 -7 M40 38 q3 -3 7 -2" fill="none" stroke="currentColor" strokeWidth={0.8} />
      <path d="M2 14 H12 M0 19 H9 M3 24 H11" stroke="currentColor" strokeWidth={0.8} opacity={0.6} />
      {wave(42, 1, 1.1)}
      {wave(46, 0.5)}
    </>
  ),
  spar: (
    <>
      {littleShip(24, 34, 1.4, true)}
      <path d="M20 10 l6 5 m-6 0 l6 -5" stroke={UI.bad} strokeWidth={1.4} />
      <path d="M30 14 l9 6" stroke="currentColor" strokeWidth={1.3} />
      {wave(42, 1)}
      {wave(46, 0.5)}
    </>
  ),
  repair: (
    <>
      <path d="M10 38 L30 18" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />
      <rect x={26} y={8} width={14} height={8} rx={1} transform="rotate(45 33 12)" fill="currentColor" />
      <path d="M14 14 L34 34" stroke="currentColor" strokeWidth={1.2} strokeDasharray="2 2" opacity={0.6} />
      <path d="M6 42 H42" stroke="currentColor" strokeWidth={0.9} />
    </>
  ),
  deliver: (
    <>
      <path d="M8 40 H40" stroke="currentColor" strokeWidth={0.9} />
      <line x1={12} y1={40} x2={12} y2={8} stroke="currentColor" strokeWidth={1.2} />
      <line x1={12} y1={8} x2={34} y2={12} stroke="currentColor" strokeWidth={1.2} />
      <line x1={30} y1={11} x2={30} y2={22} stroke="currentColor" strokeWidth={0.7} />
      <rect x={25} y={22} width={10} height={8} fill={UI.tintBrass} stroke="currentColor" strokeWidth={0.8} />
      <rect x={18} y={32} width={10} height={8} fill={UI.tintBrass} stroke="currentColor" strokeWidth={0.8} />
      <rect x={29} y={32} width={10} height={8} fill={UI.tintBrass} stroke="currentColor" strokeWidth={0.8} />
    </>
  ),
};

/** A small engraved scene, drawn in its colour. */
export function Vignette({
  kind,
  size = 44,
  colour,
  style,
}: {
  kind: VignetteKind;
  size?: number;
  colour?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      style={{ display: 'block', flex: '0 0 auto', color: colour ?? UI.textSoft, overflow: 'hidden', ...style }}
      aria-hidden="true"
    >
      {SCENES[kind]}
    </svg>
  );
}

/** A single tea chest, the race's mark wherever it appears. */
export function TeaChest({ size = 14, colour = UI.brass }: { size?: number; colour?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" style={{ display: 'inline-block', verticalAlign: 'middle' }} aria-hidden="true">
      <rect x={1.5} y={3} width={13} height={11} fill={UI.tintBrass} stroke={colour} strokeWidth={1.1} />
      <path d="M1.5 6.5 H14.5 M8 3 V14" stroke={colour} strokeWidth={0.8} />
      <path d="M4 10 q1.5 -2 3 0 q1.5 2 3 0" fill="none" stroke={colour} strokeWidth={0.8} />
    </svg>
  );
}

/**
 * The lobby's banner: three clippers racing up-Channel on a long swell, a tea chest on the quay.
 * The sea and sky are one SVG stretched to the width; the ships are the same profiles the fleet
 * panel uses, laid over it, so the banner and the game draw ships the same way.
 */
export function Hero({ height = 132 }: { height?: number }) {
  return (
    <div style={{ position: 'relative', height, overflow: 'hidden', border: `1px solid ${UI.rule}`, background: UI.panel }} aria-hidden="true">
      <svg viewBox="0 0 600 132" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <rect x={0} y={0} width={600} height={132} fill={UI.tintBrass} />
        <circle cx={470} cy={48} r={22} fill="none" stroke={UI.brass} strokeWidth={1} opacity={0.6} />
        {[0, 1, 2, 3, 4].map(i => (
          <line key={i} x1={440 - i * 4} y1={58 + i * 5} x2={500 + i * 4} y2={58 + i * 5} stroke={UI.brass} strokeWidth={0.6} opacity={0.35} />
        ))}
        <path d="M0 86 Q40 80 90 84 Q140 78 190 86 L190 92 L0 92 Z" fill={UI.panelRaised} stroke={UI.ruleStrong} strokeWidth={0.8} />
        <path d="M520 90 Q560 78 600 82 L600 92 L520 92 Z" fill={UI.panelRaised} stroke={UI.ruleStrong} strokeWidth={0.8} />
        <rect x={0} y={92} width={600} height={40} fill={UI.tintVerdigris} />
        {[0, 1, 2, 3].map(r => (
          <path
            key={r}
            d={`M${-20 + (r % 2) * 15} ${98 + r * 8} ${Array.from({ length: 22 }, () => 'q7 -3 14 0 t14 0').join(' ')}`}
            fill="none"
            stroke={UI.verdigris}
            strokeWidth={0.9 - r * 0.12}
            opacity={0.65 - r * 0.12}
          />
        ))}
        <path d="M300 30 l4 -3 l4 3 M318 22 l3 -2 l3 2 M285 40 l3 -2 l3 2" fill="none" stroke={UI.textSoft} strokeWidth={0.8} />
      </svg>
      <div style={{ position: 'absolute', left: '8%', bottom: 14 }}>
        <ShipProfile colour={CAPTAIN_COLOURS[1]} width={96} heel={-4} />
      </div>
      <div style={{ position: 'absolute', left: '36%', bottom: 8 }}>
        <ShipProfile colour={CAPTAIN_COLOURS[0]} width={128} heel={-6} pennant={UI.brass} />
      </div>
      <div style={{ position: 'absolute', left: '66%', bottom: 18 }}>
        <ShipProfile colour={CAPTAIN_COLOURS[2]} width={80} heel={-3} shipClass="barque" />
      </div>
      <div style={{ position: 'absolute', left: '2%', bottom: 44 }}>
        <TeaChest size={20} />
      </div>
    </div>
  );
}

/** A ship's renown: two stars, filled as she becomes a smart ship, then a famous one. */
export function RenownStars({ level, size = 11 }: { level: 0 | 1 | 2; size?: number }) {
  const star = 'M6 0.6 L7.6 4.2 L11.5 4.5 L8.5 7 L9.5 10.9 L6 8.8 L2.5 10.9 L3.5 7 L0.5 4.5 L4.4 4.2 Z';
  return (
    <svg width={size * 2 + 2} height={size} viewBox="0 0 26 12" style={{ display: 'inline-block', verticalAlign: 'middle' }} aria-label={['no renown yet', 'a smart ship', 'a famous clipper'][level]}>
      {[0, 1].map(i => (
        <path key={i} d={star} transform={`translate(${i * 13} 0)`} fill={i < level ? UI.brass : 'none'} stroke={UI.brass} strokeWidth={0.9} />
      ))}
    </svg>
  );
}

// ===========================================================================
// The Command Deck (tea-race-command-deck-design.md)
//
// Folk-painted rather than engraved: flat washes from the --tr-* tokens (HUD in theme.ts), a dark
// hand-drawn outline, the captain's colour where a captain would fly it. All original art.
// ===========================================================================

/** A unique, CSS-safe id for an SVG <clipPath> or gradient in one instance. */
function useSvgId(prefix: string): string {
  return `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

// ---------------------------------------------------------------------------
// Ship portrait, three-quarter view
// ---------------------------------------------------------------------------

type Rig = {
  /** Mast heights, fore to mizzen, before perspective. */
  heights: [number, number, number];
  /** Square-sail tiers per mast; 0 means a fore-and-aft (gaff) sail only. */
  tiers: [number, number, number];
  /** Width of the course (the lowest square sail). */
  course: number;
  /** Raised stern and gunports. */
  indiaman: boolean;
  /** Hull depth below the rail. */
  depth: number;
};

const RIGS: Record<ShipClassId, Rig> = {
  // Tall, raked, four tiers of canvas on every mast and a slim hull.
  clipper: { heights: [44, 50, 40], tiers: [4, 4, 4], course: 19, indiaman: false, depth: 13 },
  // A freighter: broad, short square sails on fore and main, a gaff mizzen, a deep hull.
  barque: { heights: [38, 41, 33], tiers: [3, 3, 0], course: 23, indiaman: false, depth: 16 },
  // Three tiers, a high stern with a gallery, a chequered band of gunports.
  indiaman: { heights: [40, 45, 36], tiers: [3, 3, 3], course: 21, indiaman: true, depth: 15 },
};

/**
 * A ship's portrait for the selection panel: three-quarter view from off her port bow, under sail
 * on a turquoise sea. Each hull class has its own rig (see RIGS). Her owner's colour is the band
 * along the hull, the swallow-tail at the main truck and the ensign at the stern. An unknown class
 * draws as a clipper.
 */
export function ShipPortrait({ shipClass, colour, size = 96 }: { shipClass?: string; colour: string; size?: number }) {
  const cls: ShipClassId = shipClass === 'barque' || shipClass === 'indiaman' ? shipClass : 'clipper';
  const rig = RIGS[cls];
  const clip = useSvgId('trp-clip');
  const sky = useSvgId('trp-sky');

  // The rail runs from the bow (front left, lower) to the stern (back right, higher).
  const bow = { x: 14, y: 66 };
  const stern = { x: 84, y: 57 };
  const railY = (x: number) => bow.y + ((x - bow.x) * (stern.y - bow.y)) / (stern.x - bow.x);
  const sternTop = rig.indiaman ? stern.y - 5 : stern.y;
  const keel = (x: number) => railY(x) + rig.depth - (x > 70 ? (x - 70) * 0.5 : 0);

  const masts = [28, 48, 67].map((x, i) => {
    const depthScale = 1 - i * 0.06; // further aft is further away
    return { x, base: railY(x), h: rig.heights[i] * depthScale, tiers: rig.tiers[i], scale: depthScale };
  });

  const sails: ReactNode[] = [];
  masts.forEach((m, mi) => {
    if (m.tiers === 0) {
      // Gaff mizzen: a fore-and-aft sail set abaft the mast.
      const top = m.base - m.h + 6;
      sails.push(
        <path
          key={`g${mi}`}
          d={`M${m.x + 1} ${m.base - 3} L${m.x + 1} ${top} L${m.x + 15} ${top + 4} Q${m.x + 17} ${m.base - 10} ${m.x + 19} ${m.base - 4} Z`}
          fill={HUD.sail}
          stroke={HUD.woodEdge}
          strokeWidth={0.8}
        />,
        <path key={`gs${mi}`} d={`M${m.x + 1} ${top + 1} L${m.x + 4} ${top + 2} L${m.x + 4} ${m.base - 3.5} L${m.x + 1} ${m.base - 3} Z`} fill={HUD.sailShade} />,
      );
      return;
    }
    const span = m.h - 4;
    const tierH = span / m.tiers;
    for (let t = 0; t < m.tiers; t++) {
      const yb = m.base - 4 - tierH * t;
      const yt = yb - tierH + 1.2;
      const wb = rig.course * m.scale * (1 - t * 0.16);
      const wt = rig.course * m.scale * (1 - (t + 1) * 0.16) + 1;
      // Braced round a little: the leeward (right, aft) edge sits higher and nearer the mast, so the
      // sail reads as angled to the viewer, and its foot bellies forward.
      const lx = (w: number) => m.x - w * 0.56;
      const rx = (w: number) => m.x + w * 0.44;
      const lift = 1.6 * m.scale;
      sails.push(
        <g key={`s${mi}-${t}`}>
          <path
            d={`M${lx(wt)} ${yt} L${rx(wt)} ${yt - lift} Q${rx(wb) + 1.6} ${(yt + yb) / 2 - lift} ${rx(wb)} ${yb - lift} Q${m.x} ${yb + 2.4} ${lx(wb)} ${yb} Q${lx(wb) - 1.4} ${(yt + yb) / 2} ${lx(wt)} ${yt} Z`}
            fill={HUD.sail}
            stroke={HUD.woodEdge}
            strokeWidth={0.75}
          />
          <path
            d={`M${rx(wt) - 2.4} ${yt - lift + 0.4} L${rx(wt)} ${yt - lift} Q${rx(wb) + 1.6} ${(yt + yb) / 2 - lift} ${rx(wb)} ${yb - lift} L${rx(wb) - 3} ${yb - lift + 0.6} Z`}
            fill={HUD.sailShade}
          />
          <line x1={lx(wt) - 0.5} y1={yt} x2={rx(wt) + 0.5} y2={yt - lift} stroke={HUD.woodEdge} strokeWidth={0.9} />
        </g>,
      );
    }
  });

  const fore = masts[0];
  const main = masts[1];
  const mizzen = masts[2];
  const flagTop = main.base - main.h - 1;
  const hullPath = `M${bow.x} ${bow.y} L${stern.x - 2} ${sternTop} L${stern.x + 1} ${sternTop} L${stern.x + 1} ${keel(stern.x) - 6} Q${stern.x - 2} ${keel(80)} ${76} ${keel(76)} L${26} ${keel(26)} Q${bow.x + 2} ${keel(bow.x) - 5} ${bow.x} ${bow.y} Z`;
  const bandY = (x: number) => railY(x) + 3.2;

  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`a ${cls}`} style={{ display: 'block', flex: '0 0 auto' }}>
      <defs>
        <clipPath id={clip}>
          <rect x={0} y={0} width={100} height={100} rx={6} />
        </clipPath>
        <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: HUD.skyHigh }} />
          <stop offset="1" style={{ stopColor: HUD.sky }} />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect x={0} y={0} width={100} height={100} fill={`url(#${sky})`} />
        {/* A painted cloud or two, and gulls. */}
        <path d="M58 18 q4 -6 10 -2 q5 -4 9 1 q6 0 5 5 L57 22 q-3 -2 1 -4 Z" fill={HUD.sail} opacity={0.6} />
        <path d="M8 30 q3 -4 7 -1 q4 -3 7 1 l-15 1 Z" fill={HUD.sail} opacity={0.45} />
        <path d="M80 34 l2.5 -1.6 l2.5 1.6 M88 28 l2 -1.3 l2 1.3" fill="none" stroke={HUD.woodEdge} strokeWidth={0.7} />
        {/* Sea: deep water behind, shallows' turquoise in the foreground swell. */}
        <rect x={0} y={68} width={100} height={32} fill={HUD.seaMid} />
        <rect x={0} y={66} width={100} height={4} fill={HUD.seaDeep} />
        <path d="M0 84 Q12 80 25 84 T50 84 T75 84 T100 84 L100 100 L0 100 Z" fill={HUD.seaShallow} opacity={0.75} />
        {/* Stays, bowsprit and jibs. */}
        <line x1={bow.x} y1={bow.y} x2={1} y2={bow.y - 9} stroke={HUD.woodDark} strokeWidth={1.4} />
        <line x1={1} y1={bow.y - 9} x2={fore.x} y2={fore.base - fore.h} stroke={HUD.woodEdge} strokeWidth={0.4} />
        <path d={`M${fore.x - 1} ${fore.base - fore.h + 6} L3 ${bow.y - 8.5} L${bow.x + 3} ${bow.y - 3} Z`} fill={HUD.sail} stroke={HUD.woodEdge} strokeWidth={0.7} />
        {cls === 'clipper' && (
          <path d={`M${fore.x - 1} ${fore.base - fore.h + 2} L1.5 ${bow.y - 9.5} L${bow.x - 3} ${bow.y - 9} Z`} fill={HUD.sailShade} stroke={HUD.woodEdge} strokeWidth={0.6} />
        )}
        {masts.map(m => (
          <line key={m.x} x1={m.x} y1={m.base} x2={m.x} y2={m.base - m.h - 1} stroke={HUD.woodDark} strokeWidth={1.5 * m.scale} strokeLinecap="round" />
        ))}
        {/* Spanker abaft the mizzen, for the square-rigged mizzens. */}
        {mizzen.tiers > 0 && (
          <path
            d={`M${mizzen.x + 1} ${mizzen.base - 3} L${mizzen.x + 1} ${mizzen.base - mizzen.h * 0.55} L${mizzen.x + 12} ${mizzen.base - mizzen.h * 0.45} L${mizzen.x + 14} ${mizzen.base - 4} Z`}
            fill={HUD.sail}
            stroke={HUD.woodEdge}
            strokeWidth={0.7}
          />
        )}
        {sails}
        {/* Swallow-tail at the main truck, in her owner's colour. */}
        <path d={`M${main.x} ${flagTop} l10 1.5 l-3.5 2.2 l3.5 2.2 l-10 1.5 Z`} fill={colour} stroke={HUD.woodEdge} strokeWidth={0.6} />
        {/* Hull. */}
        <path d={hullPath} fill={HUD.woodDark} stroke={HUD.woodEdge} strokeWidth={1} strokeLinejoin="round" />
        {/* The deck, just seen over the near rail. */}
        <path d={`M${bow.x} ${bow.y} L${stern.x - 2} ${sternTop} L${stern.x - 5} ${sternTop - 1.6} L${bow.x + 6} ${bow.y - 2.4} Z`} fill={HUD.wood} stroke={HUD.woodEdge} strokeWidth={0.6} />
        {/* Varnished strake and the captain's band. */}
        <path d={`M${bow.x + 1} ${bandY(bow.x + 1)} L${stern.x} ${bandY(stern.x)}`} stroke={colour} strokeWidth={2.6} />
        <path d={`M${bow.x + 3} ${bandY(bow.x + 3) + 2.4} L${stern.x} ${bandY(stern.x) + 2.4}`} stroke={HUD.brass} strokeWidth={0.7} />
        {rig.indiaman && (
          <g>
            <path d={`M${bow.x + 6} ${bandY(bow.x + 6) + 5} L${stern.x} ${bandY(stern.x) + 5}`} stroke={HUD.brassBright} strokeWidth={3} />
            {[22, 30, 38, 46, 54, 62, 70].map(x => (
              <rect key={x} x={x} y={bandY(x) + 3.6} width={3} height={2.8} fill={HUD.woodEdge} />
            ))}
            {/* Stern gallery windows. */}
            {[0, 1, 2].map(i => (
              <rect key={i} x={stern.x - 2.2} y={sternTop + 1.4 + i * 2.6} width={2.6} height={1.6} fill={HUD.brassBright} stroke={HUD.woodEdge} strokeWidth={0.3} />
            ))}
          </g>
        )}
        {/* Ensign at the stern. */}
        <line x1={stern.x} y1={sternTop} x2={stern.x + 4} y2={sternTop - 8} stroke={HUD.woodEdge} strokeWidth={0.6} />
        <path d={`M${stern.x + 4} ${sternTop - 8} l6 1 l-0.5 4 l-6 -1 Z`} fill={colour} stroke={HUD.woodEdge} strokeWidth={0.4} />
        {/* Bow wave and wake. */}
        <path d={`M${bow.x - 2} ${keel(bow.x) - 2} q-3 3 -8 3 M${bow.x + 2} ${keel(bow.x + 4)} q-1 4 -9 6`} fill="none" stroke={HUD.seaFoam} strokeWidth={1.4} strokeLinecap="round" />
        <path d={`M20 ${keel(20) + 2} Q50 ${keel(50) + 5} 96 ${keel(90) + 1}`} fill="none" stroke={HUD.seaFoam} strokeWidth={1} opacity={0.75} />
        <path d="M4 90 q6 -2 12 0 M60 92 q6 -2 12 0 M34 96 q5 -2 10 0" fill="none" stroke={HUD.seaFoam} strokeWidth={0.8} opacity={0.8} />
      </g>
      <rect x={0.5} y={0.5} width={99} height={99} rx={6} fill="none" stroke={HUD.woodEdge} strokeWidth={1} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Goods
// ---------------------------------------------------------------------------

/**
 * One glyph per good, on a 24-unit grid. `fill` is the good's own colour (goods.json), `ink` the
 * outline. Unknown goods fall back to a plain crate.
 */
const GOOD_GLYPHS: Record<string, (fill: string, ink: string) => ReactNode> = {
  // A bolt of cloth, folded.
  cloth: (f, k) => (
    <>
      <path d="M4 8 L20 8 L20 18 L4 18 Z" fill={f} stroke={k} />
      <path d="M4 11.5 H20 M4 14.5 H20" stroke={k} strokeWidth={0.7} />
      <path d="M20 8 q2.5 5 0 10" fill="none" stroke={k} />
      <path d="M5.6 8 V18" stroke={k} strokeWidth={0.6} strokeDasharray="1 1" />
    </>
  ),
  // A tea chest with a leaf painted on.
  tea: (f, k) => (
    <>
      <rect x={4} y={7} width={16} height={13} fill={f} stroke={k} />
      <path d="M4 10.5 H20" stroke={k} strokeWidth={0.8} />
      <path d="M12 18 q-4 -2.5 0 -6 q4 3.5 0 6 Z M12 18 V12.5" fill="none" stroke={k} strokeWidth={0.8} />
    </>
  ),
  // A roll of silk with a ribbon flowing off it.
  silk: (f, k) => (
    <>
      <path d="M6 6 q6 4 0 9 q-3 -4 0 -9 Z" fill={f} stroke={k} />
      <path d="M6 6 L15 6 q3 4.5 0 9 L6 15" fill={f} stroke={k} />
      <path d="M15 15 q3 2 2 5 q4 -1 5 -4" fill="none" stroke={k} />
    </>
  ),
  // A sack of spices, tied, with a few grains spilled.
  spices: (f, k) => (
    <>
      <path d="M8 8 L16 8 Q20 13 18 20 L6 20 Q4 13 8 8 Z" fill={f} stroke={k} />
      <path d="M8 8 L10 5 M16 8 L14 5 M9 8.4 H15" fill="none" stroke={k} />
      <circle cx={20} cy={20} r={0.9} fill={k} />
      <circle cx={21.6} cy={18.4} r={0.7} fill={k} />
    </>
  ),
  // A pressed bale with three straps.
  cotton: (f, k) => (
    <>
      <rect x={4} y={7} width={16} height={12} rx={2.5} fill={f} stroke={k} />
      <path d="M8 7 V19 M12 7 V19 M16 7 V19" stroke={k} strokeWidth={0.8} />
      <path d="M9 7 q1 -3 3 -2 q2 -2 3 1" fill={f} stroke={k} strokeWidth={0.8} />
    </>
  ),
  // A ball wrapped in leaves.
  opium: (f, k) => (
    <>
      <circle cx={12} cy={13} r={7} fill={f} stroke={k} />
      <path d="M12 6 Q9 13 12 20 M12 6 Q15 13 12 20 M5.3 11 Q12 9 18.7 11" fill="none" stroke={k} strokeWidth={0.7} />
    </>
  ),
  // A fleece.
  wool: (f, k) => (
    <>
      <path d="M6 17 q-3 -2 -1 -5 q-1 -4 3 -4 q1 -3 4 -2 q3 -2 5 1 q4 0 3 4 q3 2 0 5 q0 3 -4 2 q-2 2 -5 0 q-3 1 -5 -1 Z" fill={f} stroke={k} />
      <path d="M8.5 12.5 q1.5 -1.6 3 0 M12.5 15.5 q1.5 -1.6 3 0" fill="none" stroke={k} strokeWidth={0.8} />
    </>
  ),
  // A coffee bean.
  coffee: (f, k) => (
    <>
      <ellipse cx={12} cy={12} rx={6} ry={8} transform="rotate(30 12 12)" fill={f} stroke={k} />
      <path d="M9 6.5 q5 5.5 6 11" fill="none" stroke={k} strokeWidth={1.6} />
    </>
  ),
  // A sugarloaf in its paper.
  sugar: (f, k) => (
    <>
      <path d="M12 3 L18 18 L6 18 Z" fill={f} stroke={k} strokeLinejoin="round" />
      <path d="M7.2 15 L16.8 15 L18 18 L19 21 L5 21 L6 18 Z" fill={HUD.rope} stroke={k} strokeLinejoin="round" />
    </>
  ),
  // A hand of tobacco leaves, tied at the stem.
  tobacco: (f, k) => (
    <>
      <path d="M12 21 Q4 13 7 4 Q12 9 12 21 Z" fill={f} stroke={k} />
      <path d="M12 21 Q20 13 17 4 Q12 9 12 21 Z" fill={f} stroke={k} />
      <path d="M12 21 V9 M10 19.5 H14" stroke={k} strokeWidth={0.8} />
    </>
  ),
  // A cask with hoops.
  rum: (f, k) => (
    <>
      <path d="M7 4 Q4.5 12 7 20 L17 20 Q19.5 12 17 4 Z" fill={f} stroke={k} />
      <path d="M6 8 H18 M6 16 H18" stroke={k} />
      <circle cx={12} cy={12} r={1} fill={k} />
    </>
  ),
  // Three log ends, stacked.
  timber: (f, k) => (
    <>
      {[[7.5, 16], [16.5, 16], [12, 8.5]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={4.2} fill={f} stroke={k} />
          <circle cx={x} cy={y} r={1.8} fill="none" stroke={k} strokeWidth={0.6} />
        </g>
      ))}
    </>
  ),
  // A stretched hide.
  hides: (f, k) => (
    <>
      <path d="M8 4 L16 4 Q17 7 20 7 Q18 12 20 17 Q17 17 16 20 L8 20 Q7 17 4 17 Q6 12 4 7 Q7 7 8 4 Z" fill={f} stroke={k} strokeLinejoin="round" />
      <path d="M9 7 H15 Q15.6 9 17.4 9.4 Q16 12 17.4 14.6 Q15.6 15 15 17 H9 Q8.4 15 6.6 14.6 Q8 12 6.6 9.4 Q8.4 9 9 7 Z" fill="none" stroke={k} strokeWidth={0.6} strokeDasharray="1 1.1" />
    </>
  ),
  // A tusk.
  ivory: (f, k) => <path d="M5 20 Q4 9 17 4 Q20 4 19 6 Q10 10 9 20 Z" fill={f} stroke={k} strokeLinejoin="round" />,
  // A coil of jute rope.
  jute: (f, k) => (
    <>
      <circle cx={12} cy={12} r={8} fill={f} stroke={k} />
      <path d="M12 12 m-1.5 0 a1.5 1.5 0 1 1 3 0 a3.2 3.2 0 1 1 -6.4 0 a5 5 0 1 1 10 0" fill="none" stroke={k} strokeWidth={0.8} />
    </>
  ),
  // Indigo cakes: two dye blocks.
  indigo: (f, k) => (
    <>
      <path d="M3 13 L9 10 L15 13 L9 16 Z" fill={f} stroke={k} strokeLinejoin="round" />
      <path d="M3 13 V18 L9 21 V16 M15 13 V18 L9 21" fill={f} stroke={k} strokeLinejoin="round" />
      <path d="M11 7 L16 4.5 L21 7 L16 9.5 Z M11 7 V11 L13 12 M21 7 V11 L16 13.5 V9.5" fill={f} stroke={k} strokeLinejoin="round" />
    </>
  ),
  // A heap, shovelled.
  guano: (f, k) => (
    <>
      <path d="M3 20 Q7 10 12 9 Q17 10 21 20 Z" fill={f} stroke={k} strokeLinejoin="round" />
      <path d="M14 9 L19 3 M18 2 L21 4.5" stroke={k} strokeLinecap="round" />
    </>
  ),
  // A ginger jar.
  porcelain: (f, k) => (
    <>
      <path d="M9 4 H15 V6 Q20 9 18 16 Q17 20 12 21 Q7 20 6 16 Q4 9 9 6 Z" fill={f} stroke={k} strokeLinejoin="round" />
      <path d="M7 11 Q12 13.5 17 11 M9 15 q3 -2 6 0" fill="none" stroke={k} strokeWidth={0.7} />
      <circle cx={12} cy={16.6} r={1.1} fill="none" stroke={k} strokeWidth={0.6} opacity={0.8} />
    </>
  ),
  // A bottle.
  wine: (f, k) => (
    <>
      <path d="M10.5 3 H13.5 V8 Q17 10 17 13 V21 H7 V13 Q7 10 10.5 8 Z" fill={f} stroke={k} strokeLinejoin="round" />
      <rect x={8.5} y={14} width={7} height={4} fill={HUD.sail} stroke={k} strokeWidth={0.6} />
    </>
  ),
};

const CRATE = (f: string, k: string) => (
  <>
    <rect x={4} y={6} width={16} height={14} fill={f} stroke={k} />
    <path d="M4 6 L20 20 M20 6 L4 20" stroke={k} strokeWidth={0.7} />
  </>
);

/**
 * A cargo glyph for one good (goods.json): tea chest, opium ball, cotton bale, a cask of rum and so
 * on. Filled with the good's own colour and outlined in the HUD text colour, so it reads on a
 * --tr-hud-slot in either mode. Labelled with the good's name for screen readers.
 */
export function GoodIcon({ good, size = 24 }: { good: string; size?: number }) {
  const info = GOOD_BY_ID[good];
  const fill = info?.colour ?? HUD.rope;
  const glyph = GOOD_GLYPHS[good] ?? CRATE;
  const ink = goodInk(info?.colour);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={info?.name ?? good}
      style={{ display: 'inline-block', verticalAlign: 'middle', flex: '0 0 auto', overflow: 'visible' }}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* The rim: the whole glyph in the HUD text colour, drawn wider underneath, so the silhouette
          clears 3:1 against --tr-hud-slot and --tr-hud-panel in both modes whatever the fill. */}
      <g strokeWidth={3.1}>{glyph(HUD.hudText, HUD.hudText)}</g>
      {/* The glyph, its inner lines in an ink chosen against its own fill (goodInk). */}
      <g strokeWidth={1.3}>{glyph(fill, ink)}</g>
    </svg>
  );
}

/** Relative luminance of a #rrggbb content colour, or null for anything else (a token). */
function luminance(hex: string | undefined): number | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex ?? '');
  if (!m) return null;
  const c = [0, 2, 4]
    .map(i => parseInt(m[1].slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/**
 * The ink for a good's inner lines, chosen against the good's own fill, which is the same in both
 * modes: --tr-wood-edge (dark in both modes) on a light fill, --tr-on-wood (light in both modes) on a
 * dark one. All nineteen clear 3:1 in both modes (lowest: tobacco 3.3, hides 3.7, rum 3.9).
 */
export function goodInk(fill: string | undefined): string {
  const l = luminance(fill);
  return l !== null && l < 0.19 ? HUD.onWood : HUD.woodEdge;
}

// ---------------------------------------------------------------------------
// Banners, seals and the wind
// ---------------------------------------------------------------------------

/** A captain's swallow-tail flag on a short staff with a brass finial. `size` is its height. */
export function CaptainBanner({ colour, size = 28 }: { colour: string; size?: number }) {
  return (
    <svg width={size * 0.9} height={size} viewBox="0 0 27 30" aria-hidden="true" style={{ display: 'inline-block', verticalAlign: 'middle', flex: '0 0 auto' }}>
      <line x1={4} y1={3} x2={4} y2={29} stroke={HUD.woodEdge} strokeWidth={2.8} strokeLinecap="round" />
      <line x1={4} y1={3} x2={4} y2={28.6} stroke={HUD.rope} strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={4} cy={2.6} r={2.2} fill={HUD.brassBright} stroke={HUD.woodEdge} strokeWidth={0.6} />
      <path d="M5 4.5 Q13 3 25 5.5 L19 10.5 L25 15.5 Q14 13.5 5 16 Z" fill={colour} stroke={HUD.woodEdge} strokeWidth={0.9} strokeLinejoin="round" />
      {/* A painted fold and a pale stripe, the way a hand-sewn flag catches the light. */}
      <path d="M5 8.5 Q13 7 21 9" fill="none" stroke={HUD.sail} strokeWidth={1.3} opacity={0.6} />
      <path d="M12 4 Q11 10 12 14.6" fill="none" stroke={HUD.woodEdge} strokeWidth={0.6} opacity={0.35} />
    </svg>
  );
}

/**
 * A red wax seal with a ragged poured edge and an embossed ring. With `letter` it carries that
 * letter (the first is used); without, a fouled anchor.
 */
export function WaxSeal({ size = 32, letter }: { size?: number; letter?: string }) {
  // The poured edge: a circle whose radius wobbles at fixed points, so every seal is the same seal.
  const wobble = [0, 1.1, -0.4, 0.8, -0.9, 0.5, 1.2, -0.6, 0.3, -1, 0.9, -0.2, 0.6, -0.7];
  const edge = wobble
    .map((w, i) => {
      const a = (i / wobble.length) * Math.PI * 2;
      const r = 14.2 + w;
      return `${i === 0 ? 'M' : 'L'}${(16 + Math.cos(a) * r).toFixed(2)} ${(16 + Math.sin(a) * r).toFixed(2)}`;
    })
    .join(' ');
  const ch = letter?.trim().charAt(0).toUpperCase();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={ch ? `seal ${ch}` : 'seal'} style={{ display: 'inline-block', verticalAlign: 'middle', flex: '0 0 auto' }}>
      <path d={`${edge} Z`} fill={HUD.seal} stroke={HUD.sealDark} strokeWidth={0.8} strokeLinejoin="round" />
      <circle cx={16} cy={16} r={10.2} fill={HUD.sealDark} />
      <circle cx={16} cy={16} r={9.2} fill={HUD.seal} />
      <circle cx={16} cy={16} r={8.2} fill="none" stroke={HUD.sealDark} strokeWidth={0.5} strokeDasharray="1 1.2" />
      {ch ? (
        <text
          x={16}
          y={16}
          textAnchor="middle"
          dominantBaseline="central"
          fill={HUD.onSeal}
          style={{ font: '700 11px var(--tr-font-display)' }}
        >
          {ch}
        </text>
      ) : (
        <g fill="none" stroke={HUD.onSeal} strokeWidth={1.2} strokeLinecap="round">
          <circle cx={16} cy={10.2} r={1.4} />
          <path d="M16 11.6 V22 M12.5 13.8 H19.5 M10.8 18.5 Q11.5 22.4 16 22.4 Q20.5 22.4 21.2 18.5" />
        </g>
      )}
      <path d="M8 10 Q11 6.5 15 6" fill="none" stroke={HUD.onSeal} strokeWidth={0.8} opacity={0.35} strokeLinecap="round" />
    </svg>
  );
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

/** Compass bearing in degrees for a point name ('NE', 'ssw') or a number of degrees; null if calm or unknown. */
function bearingOf(direction: string | undefined): number | null {
  if (!direction) return null;
  const d = direction.trim().toUpperCase();
  const i = POINTS.indexOf(d);
  if (i >= 0) return i * 22.5;
  const n = Number(d);
  return d !== '' && Number.isFinite(n) ? ((n % 360) + 360) % 360 : null;
}

/**
 * A small brass compass for the resource bar, with an arrow flying downwind. `direction` names
 * where the wind blows FROM, the way a sailor names it (a north-east monsoon is 'NE'), as a compass
 * point or degrees. Calm or unknown draws the rose with a still centre and no arrow.
 */
export function CompassWind({ direction, size = 28 }: { direction?: string; size?: number }) {
  const from = bearingOf(direction);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      role="img"
      aria-label={from === null ? 'wind: calm' : `wind from ${direction}`}
      style={{ display: 'inline-block', verticalAlign: 'middle', flex: '0 0 auto' }}
    >
      <circle cx={16} cy={16} r={15} fill={HUD.brass} stroke={HUD.woodEdge} strokeWidth={1} />
      <circle cx={16} cy={16} r={12.6} fill={HUD.hudPanel} stroke={HUD.brassBright} strokeWidth={0.8} />
      {/* The rose: four long points, four short. */}
      {[0, 45, 90, 135, 180, 225, 270, 315].map(a => {
        const long = a % 90 === 0;
        return (
          <path
            key={a}
            d={`M16 ${long ? 4.6 : 8} L17.3 15 L14.7 15 Z`}
            transform={`rotate(${a} 16 16)`}
            fill={a === 0 ? HUD.seal : HUD.hudTextSoft}
            opacity={long ? 0.9 : 0.5}
          />
        );
      })}
      {from !== null ? (
        // Downwind is the bearing plus 180: the arrow's head points where the wind goes.
        <g transform={`rotate(${from + 180} 16 16)`}>
          <path d="M16 26 L16 8" stroke={HUD.hudText} strokeWidth={1.8} strokeLinecap="round" />
          <path d="M16 5 L19.4 10 L16 8.8 L12.6 10 Z" fill={HUD.hudText} />
          <path d="M16 26 L13.4 28.4 M16 26 L18.6 28.4 M16 23.4 L13.4 25.8 M16 23.4 L18.6 25.8" stroke={HUD.hudText} strokeWidth={1} strokeLinecap="round" />
        </g>
      ) : (
        <circle cx={16} cy={16} r={2.2} fill="none" stroke={HUD.hudTextSoft} strokeWidth={1} />
      )}
      <circle cx={16} cy={16} r={1.3} fill={HUD.brassBright} stroke={HUD.woodEdge} strokeWidth={0.5} />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// HUD icons (round two): one family for the command card and the resource bar
// ---------------------------------------------------------------------------

/**
 * Props for every Icon*. Drawn on the same 24-unit grid as GoodIcon, with the same round caps and
 * joins: a 1.6 line in `currentColor` (so an icon takes its button's or counter's text colour) and a
 * soft wash of the same colour inside, or of `accent` when given (a token, never a hex literal).
 */
export interface HudIconProps {
  size?: number;
  /** Fill for the wash inside the line; defaults to currentColor at low opacity. */
  accent?: string;
  /** Spoken name; without it the icon is decorative (aria-hidden), which is right inside a labelled button. */
  title?: string;
}

function HudSvg({ size = 20, title, children }: { size?: number; title?: string; children: ReactNode }) {
  return (
    <svg
      className="tr-hud-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{ display: 'inline-block', verticalAlign: 'middle', flex: '0 0 auto', overflow: 'visible' }}
    >
      {children}
    </svg>
  );
}

/** The wash inside an icon's line. */
const wash = (accent?: string) => (accent ? { fill: accent, fillOpacity: 1 } : { fill: 'currentColor', fillOpacity: 0.18 });

/** Roll: two dice, one tumbled. */
export function IconRoll({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <rect x={3} y={8} width={11} height={11} rx={2.5} {...wash(accent)} />
      <rect x={11.5} y={3.5} width={9} height={9} rx={2.2} transform="rotate(14 16 8)" {...wash(accent)} />
      <g fill="currentColor" stroke="none">
        <circle cx={6} cy={11} r={1.1} />
        <circle cx={8.5} cy={13.5} r={1.1} />
        <circle cx={11} cy={16} r={1.1} />
        <circle cx={14.6} cy={6.6} r={1} />
        <circle cx={17.6} cy={9.4} r={1} />
      </g>
    </HudSvg>
  );
}

/** Cast off: a bellied sail on a hull, over a swell. */
export function IconCastOff({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <path d="M11 3 V16" />
      <path d="M11 4 Q18 8 17.5 15 L11 15 Z" {...wash(accent)} />
      <path d="M10 6 Q5.5 10 6 14.5 L10 14.5 Z" {...wash(accent)} />
      <path d="M4 16.5 H20 L18 19.5 H6 Z" {...wash(accent)} />
      <path d="M3 22 q2.25 -1.4 4.5 0 t4.5 0 t4.5 0 t4.5 0" />
    </HudSvg>
  );
}

/** Load: a crate with an arrow up into the hold. */
export function IconLoad({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <rect x={4} y={11} width={16} height={10} rx={1.5} {...wash(accent)} />
      <path d="M4 15 H20 M9 11 V21 M15 11 V21" strokeWidth={1.1} />
      <path d="M12 9 V2.5 M9 5.5 L12 2.5 L15 5.5" />
    </HudSvg>
  );
}

/** Sell: a stack of coins and one rolling away. */
export function IconSell({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <ellipse cx={9} cy={17.5} rx={6} ry={2.5} {...wash(accent)} />
      <path d="M3 17.5 V14 M15 17.5 V14" />
      <ellipse cx={9} cy={14} rx={6} ry={2.5} {...wash(accent)} />
      <path d="M3 14 V10.5 M15 14 V10.5" />
      <ellipse cx={9} cy={10.5} rx={6} ry={2.5} {...wash(accent)} />
      <circle cx={18.5} cy={6.5} r={3.5} {...wash(accent)} />
      <path d="M18.5 5 V8" strokeWidth={1.2} />
    </HudSvg>
  );
}

/** Centre: a sighting ring on the selected ship. */
export function IconCentre({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <circle cx={12} cy={12} r={7} {...wash(accent)} />
      <path d="M12 2 V6 M12 18 V22 M2 12 H6 M18 12 H22" />
      <circle cx={12} cy={12} r={1.8} fill="currentColor" stroke="none" />
    </HudSvg>
  );
}

/** Next ship: an arrow sweeping on to the next. */
export function IconNextShip({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <circle cx={12} cy={12} r={9} {...wash(accent)} />
      <path d="M7 12 H16.5 M13 8.5 L16.5 12 L13 15.5" />
    </HudSvg>
  );
}

/** Exchange: a merchant's balance. */
export function IconExchange({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <path d="M12 3 V20 M8 21 H16 M4.5 6.5 H19.5" />
      <circle cx={12} cy={4} r={1} fill="currentColor" stroke="none" />
      <path d="M4.5 6.5 L2 13 M4.5 6.5 L7 13 M19.5 6.5 L17 13 M19.5 6.5 L22 13" strokeWidth={1.1} />
      <path d="M1.8 13 H7.2 Q6.6 16 4.5 16 Q2.4 16 1.8 13 Z" {...wash(accent)} />
      <path d="M16.8 13 H22.2 Q21.6 16 19.5 16 Q17.4 16 16.8 13 Z" {...wash(accent)} />
    </HudSvg>
  );
}

/** Fleet: a swallow-tail house flag on its staff. */
export function IconFleet({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <path d="M5 21 V3" />
      <path d="M5 4 H19 L15.5 8.5 L19 13 H5 Z" {...wash(accent)} />
      <path d="M3 21 H8" />
    </HudSvg>
  );
}

/** Coin: a sovereign with a pound sign. */
export function IconCoin({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <circle cx={12} cy={12} r={9} {...wash(accent)} />
      <circle cx={12} cy={12} r={6.6} strokeWidth={0.9} strokeDasharray="0.1 1.9" />
      <path d="M14.4 8.6 Q13.9 7.4 12.6 7.4 Q10.6 7.4 10.6 9.6 V15.6 M9.2 12 H13.2 M9 15.8 H15" strokeWidth={1.4} />
    </HudSvg>
  );
}

/** Share: a share certificate with its seal and ribbon. */
export function IconShare({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <path d="M3.5 5 H20.5 V17 H3.5 Z" {...wash(accent)} />
      <path d="M6.5 8.5 H14 M6.5 11.5 H12" strokeWidth={1.1} />
      <circle cx={16.5} cy={14} r={2.6} fill="currentColor" stroke="none" fillOpacity={0.85} />
      <path d="M15.2 16.2 L14.4 21 L16.5 19.6 L18.6 21 L17.8 16.2" />
    </HudSvg>
  );
}

/** Ship: a small clipper under two sails. */
export function IconShip({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <path d="M8.5 3 V15 M15.5 5 V15" />
      <path d="M5 5.5 H12 Q12.8 9.5 12 13 H5 Q4.2 9.5 5 5.5 Z" {...wash(accent)} />
      <path d="M12.5 7 H18.5 Q19.2 10 18.5 13 H12.5" {...wash(accent)} />
      <path d="M2.5 15.5 H21.5 L19 19.5 H5.5 Z" {...wash(accent)} />
      <path d="M2 22 q2.5 -1.4 5 0 t5 0 t5 0 t5 0" strokeWidth={1.2} />
    </HudSvg>
  );
}

/** Compass: a ring and a two-tone needle. */
export function IconCompass({ size, accent, title }: HudIconProps) {
  return (
    <HudSvg size={size} title={title}>
      <circle cx={12} cy={12} r={9} {...wash(accent)} />
      <path d="M12 4.5 L14.2 12 L12 19.5 L9.8 12 Z" />
      <path d="M12 4.5 L14.2 12 H9.8 Z" fill="currentColor" stroke="none" />
      <circle cx={12} cy={12} r={1} fill="currentColor" stroke="none" />
    </HudSvg>
  );
}

/** Every HUD icon by name, for a command list that names its icon as data. */
export const HUD_ICONS = {
  roll: IconRoll,
  castOff: IconCastOff,
  load: IconLoad,
  sell: IconSell,
  centre: IconCentre,
  nextShip: IconNextShip,
  exchange: IconExchange,
  fleet: IconFleet,
  coin: IconCoin,
  share: IconShare,
  ship: IconShip,
  compass: IconCompass,
} as const;
export type HudIconName = keyof typeof HUD_ICONS;

// ---------------------------------------------------------------------------
// Coin burst
// ---------------------------------------------------------------------------

/**
 * A handful of coins thrown up and out from a point, for money coming in. Place it with `style`
 * (left/top) inside a positioned box, and remount it (a new `key`) for each gain; it plays once and
 * stays invisible after. The fan is fixed, not random, so every burst is the same burst. Drawn by
 * .tr-coin-burst and .tr-coin in styles.css, hidden under Motion off and reduced motion.
 */
export function CoinBurst({ count = 7, spread = 34, style, className }: { count?: number; spread?: number; style?: CSSProperties; className?: string }) {
  const n = Math.max(1, Math.min(12, Math.round(count)));
  const coins = Array.from({ length: n }, (_, i) => {
    // Fan across the upper half-circle, a little uneven so it reads as thrown, not placed.
    const t = n === 1 ? 0.5 : i / (n - 1);
    const angle = Math.PI * (1.12 + 0.76 * t);
    const reach = spread * (0.7 + 0.3 * ((i * 7) % 5) / 4);
    const coinStyle = {
      '--dx': `${(Math.cos(angle) * reach).toFixed(1)}px`,
      '--dy': `${(Math.sin(angle) * reach).toFixed(1)}px`,
      '--spin': `${i % 2 ? 540 : -540}deg`,
      '--delay': `${(i % 3) * 40}ms`,
    } as CSSProperties;
    return <span key={i} className="tr-coin" style={coinStyle} />;
  });
  return (
    <span className={className ? `tr-coin-burst ${className}` : 'tr-coin-burst'} style={style} aria-hidden="true">
      {coins}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Goods on the quay
// ---------------------------------------------------------------------------

/** How a good travels: what its stack on a quay is built from. */
export type Packaging = 'chest' | 'crate' | 'bale' | 'sack' | 'cask' | 'logs';

const PACKAGING: Record<string, Packaging> = {
  tea: 'chest',
  opium: 'chest',
  porcelain: 'crate',
  ivory: 'crate',
  indigo: 'crate',
  silk: 'bale',
  cloth: 'bale',
  cotton: 'bale',
  wool: 'bale',
  jute: 'bale',
  tobacco: 'bale',
  hides: 'bale',
  spices: 'sack',
  coffee: 'sack',
  sugar: 'sack',
  guano: 'sack',
  rum: 'cask',
  wine: 'cask',
  timber: 'logs',
};

export const packagingOf = (good: string): Packaging => PACKAGING[good] ?? 'crate';

/** `a` blended toward `b`, both tokens or content colours. Used as a style value, never an attribute. */
const tint = (a: string, b: string, pct: number) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;

/** One package standing on (x, y), bottom-left corner, 10 wide, lit from the top left. */
function packageAt(kind: Packaging, x: number, y: number, fill: string, key: string): ReactNode {
  const ink = HUD.woodEdge;
  const side = { fill: tint(fill, HUD.woodEdge, 70) };
  const top = { fill: tint(fill, HUD.sail, 62) };
  const face = { fill };
  const sw = 0.55;
  const d = 2.4; // oblique depth
  switch (kind) {
    case 'chest':
    case 'crate': {
      const h = 8;
      return (
        <g key={key} stroke={ink} strokeWidth={sw} strokeLinejoin="round">
          <path d={`M${x} ${y - h} l${d} ${-d * 0.6} h10 l${-d} ${d * 0.6} Z`} style={top} />
          <path d={`M${x + 10} ${y} v${-h} l${d} ${-d * 0.6} v${h} Z`} style={side} />
          <rect x={x} y={y - h} width={10} height={h} style={face} />
          {kind === 'crate' ? (
            <path d={`M${x + 0.6} ${y - 0.6} L${x + 9.4} ${y - h + 0.6} M${x} ${y - h / 2} h10`} strokeWidth={0.4} fill="none" />
          ) : (
            <path d={`M${x} ${y - h + 2.2} h10 M${x + 1.4} ${y - h} v${h} M${x + 8.6} ${y - h} v${h}`} strokeWidth={0.4} fill="none" />
          )}
        </g>
      );
    }
    case 'bale': {
      const h = 7.6;
      return (
        <g key={key} stroke={ink} strokeWidth={sw} strokeLinejoin="round">
          <path d={`M${x + 1} ${y - h} q-0.4 -1.6 ${d} ${-d * 0.6} h8 q${d - 0.6} 0.2 ${-d + 1.4} ${d * 0.6} Z`} style={top} />
          <path d={`M${x + 9.6} ${y - 0.4} q1.6 -${h / 2} 0 ${-h} l${d - 0.8} ${-d * 0.6} q1.2 ${h / 2} 0 ${h} Z`} style={side} />
          <rect x={x} y={y - h} width={10} height={h} rx={2.2} style={face} />
          <path d={`M${x + 3.3} ${y - h} v${h} M${x + 6.7} ${y - h} v${h}`} stroke={tint(fill, HUD.woodEdge, 45)} strokeWidth={0.7} fill="none" />
        </g>
      );
    }
    case 'sack': {
      const h = 6.4;
      return (
        <g key={key} stroke={ink} strokeWidth={sw} strokeLinejoin="round">
          <path
            d={`M${x + 0.4} ${y - 0.4} Q${x - 0.6} ${y - h / 2} ${x + 1.2} ${y - h} Q${x + 5} ${y - h - 1.6} ${x + 9} ${y - h} Q${x + 11.2} ${y - h / 2} ${x + 9.8} ${y - 0.3} Q${x + 5} ${y + 0.8} ${x + 0.4} ${y - 0.4} Z`}
            style={face}
          />
          <path d={`M${x + 1.6} ${y - h + 0.8} Q${x + 5} ${y - h - 0.6} ${x + 8.4} ${y - h + 0.8}`} stroke={HUD.sail} strokeOpacity={0.55} strokeWidth={0.9} fill="none" />
          <path d={`M${x + 8.8} ${y - h + 0.4} l1.6 -1.2 M${x + 9.4} ${y - h + 0.9} l1.8 -0.4`} strokeWidth={0.5} fill="none" />
        </g>
      );
    }
    case 'cask': {
      const r = 4.6;
      const cx = x + 5;
      const cy = y - r;
      return (
        <g key={key} stroke={ink} strokeWidth={sw}>
          <circle cx={cx} cy={cy} r={r} style={face} />
          <circle cx={cx} cy={cy} r={r - 1.3} fill="none" stroke={tint(fill, HUD.woodEdge, 45)} strokeWidth={0.7} />
          <path d={`M${cx - 2.4} ${cy - 2.6} q-1 1.4 -0.6 3`} stroke={HUD.sail} strokeOpacity={0.6} strokeWidth={0.7} fill="none" />
          <circle cx={cx} cy={cy} r={0.6} fill={ink} stroke="none" />
        </g>
      );
    }
    case 'logs': {
      const r = 4.4;
      const cx = x + 5;
      const cy = y - r;
      return (
        <g key={key} stroke={ink} strokeWidth={sw}>
          <circle cx={cx} cy={cy} r={r} style={face} />
          <circle cx={cx} cy={cy} r={2.6} fill="none" strokeWidth={0.4} />
          <circle cx={cx} cy={cy} r={1.1} fill="none" strokeWidth={0.4} />
        </g>
      );
    }
  }
}

/**
 * A warehouse stack of one good, drawn to stand on (x, y) inside an existing <svg>: tea in chests,
 * cotton in strapped bales, spices in sacks, rum in casks, timber in log ends. `level` 1 to 3 is how
 * full the stack is (the harbour scene reads it from the price band: a cheap quay is a full one).
 * The front package carries a cream shipping label with the good's own glyph from GoodIcon, so a
 * stack reads as the same good as the icon everywhere else. Decorative: label the scene, not this.
 */
export function GoodStack({ good, level, x = 0, y = 0, scale = 1 }: { good: string; level: 1 | 2 | 3; x?: number; y?: number; scale?: number }) {
  const info = GOOD_BY_ID[good];
  const fill = info?.colour ?? HUD.rope;
  const kind = packagingOf(good);
  const rows = level === 3 ? [3, 3, 2] : level === 2 ? [3, 2] : [2];
  const round = kind === 'cask' || kind === 'logs';
  const unitH = kind === 'sack' ? 6.2 : round ? (kind === 'cask' ? 8.4 : 7.6) : kind === 'bale' ? 7.6 : 8;
  const step = 10.4;
  const parts: ReactNode[] = [];
  rows.forEach((count, row) => {
    // Round goods nest into the hollows of the row below; square ones sit square, slightly set back.
    const width = count * step;
    const x0 = -width / 2 + (round ? 0 : row * 0.9);
    const y0 = -row * (round ? unitH - 0.9 : unitH);
    for (let i = 0; i < count; i++) parts.push(packageAt(kind, x0 + i * step, y0, fill, `${row}-${i}`));
  });
  const glyph = GOOD_GLYPHS[good] ?? CRATE;
  const frontX = -rows[0] * step / 2 + Math.floor(rows[0] / 2) * step;
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} aria-hidden="true">
      <ellipse cx={1.2} cy={0.6} rx={rows[0] * 5.6 + 2} ry={2.1} fill={HUD.shadowAmbient} />
      {parts}
      {/* The shipping label: cream card, the good's glyph, a stencilled rule. */}
      <g transform={`translate(${frontX + 1.6} ${-unitH + (round ? 1.1 : 1.6)})`}>
        <rect width={6.8} height={round ? 6.2 : 5.2} rx={0.8} fill={HUD.sail} stroke={HUD.woodEdge} strokeWidth={0.35} />
        <g transform={`translate(0.5 ${round ? 0.2 : -0.3}) scale(0.24)`} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
          {glyph(fill, HUD.woodEdge)}
        </g>
      </g>
    </g>
  );
}
