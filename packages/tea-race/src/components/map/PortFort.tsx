import { memo } from 'react';
import { FLAG } from './morph';
import { propsEqual } from './memoEq';
import { KIT, LINE, MARK, SEA } from './tokens';
import { ESTAB_MARK } from './labels';

/**
 * A port as a small harbour fort: a bastion wall with crenels, a round tower, a quay, and a pennant
 * that flutters. Drawn about its own origin (the port's point); the caller scales it by `lift`.
 * The pennant flies from the pole away from the quay's berth fan (`pennant`: west unless the fan
 * opens westward, map/labels.ts `pennantSide`), clear of the ships berthed there.
 *
 * Its flag says what the port means to the viewer this turn (bible 4.13), by priority:
 *
 *   target     the port being plotted to: seal-red flag, a solid brass ring, a little larger
 *   struck     a strike shuts it: a grey flag at half mast and a bar across the gate
 *   race       a tea-race port: the tea flag
 *   landable   a commission the selected ship can land here now: brass flag, solid ring, crate badge
 *   contract   a commission names it: brass flag and a slow brass glow under the walls
 *   errand     the viewer carries Admiralty dispatches for it: the blue pennant
 *   home       the larger keep with two towers and the house flag (seal red)
 *   plain      a pale pennant
 *
 * Anything that applies but does not win the flag becomes a badge on the walls (a tea chest, a
 * crate, a blue pennant, an agent's brass plaque), so nothing is lost.
 */
export interface FortFlags {
  contract?: boolean;
  landable?: boolean;
  race?: boolean;
  errand?: boolean;
  agent?: boolean;
  struck?: boolean;
  target?: boolean;
  /** Contested quays (bible 8.2): ships are bidding for its berths. A badge, never the flag. */
  contested?: boolean;
}

export type FortState = 'target' | 'struck' | 'race' | 'landable' | 'contract' | 'errand' | 'home' | 'plain';

export function fortState(home: boolean, f: FortFlags): FortState {
  if (f.target) return 'target';
  if (f.struck) return 'struck';
  if (f.race) return 'race';
  if (f.landable) return 'landable';
  if (f.contract) return 'contract';
  if (f.errand) return 'errand';
  return home ? 'home' : 'plain';
}

const INK = LINE.ink;

function PortFort({
  kind,
  hovered,
  animate,
  phase,
  flags = {},
  berths = null,
  glowApart = false,
  estab,
  pennant = 'w',
}: {
  /** Which way the pennant flies from its pole: away from the port's berth fan. */
  pennant?: 'w' | 'e';
  /**
   * Port upgrades (sim/upgrades.ts): one mark per captain with an establishment here, in their
   * colour, in a row on a parchment plate under the wall: a warehouse roof for a warehouse, a jetty
   * on piles for a wharf. Each entry is `"<tier>|<colour>"` (strings, so the memo compares by value).
   */
  estab?: string[];
  /**
   * The contract glow ring is drawn by the chart instead (`FortGlow`, every ring on screen pulsing
   * as one animation, as they always pulsed in step): leave it out here.
   */
  glowApart?: boolean;
  /**
   * Contested quays (bible 8.2): a pip per berth under the wall, filled brass when taken, hollow
   * when free (at most eight drawn). Null or absent where the rule is off.
   */
  berths?: { total: number; taken: number } | null;
  kind: 'home' | 'contract' | 'plain';
  hovered: boolean;
  animate: boolean;
  /** Seconds of animation delay, so the pennants of a coast do not flutter in step. */
  phase: number;
  flags?: FortFlags;
}) {
  const big = kind === 'home';
  const f: FortFlags = { ...flags, contract: flags.contract || kind === 'contract' };
  const state = fortState(big, f);
  const flag =
    state === 'target' ? KIT.seal
    : state === 'struck' ? MARK.struck
    : state === 'race' ? MARK.tea
    : state === 'landable' || state === 'contract' ? KIT.brassBright
    : state === 'errand' ? MARK.errand
    : state === 'home' ? KIT.seal
    : SEA.foam;
  const s = (big ? 1.2 : 1) * (hovered ? 1.25 : state === 'target' ? 1.15 : 1);
  // Struck: the flag hangs at half mast.
  const flagY = state === 'struck' ? -15.5 : -20;
  const ring = state === 'target' || state === 'landable' ? 'solid' : f.contract ? 'glow' : null;
  return (
    <g transform={`scale(${s})`} data-fort-state={state}>
      {ring === 'glow' && !glowApart && (
        <circle r={10} fill="none" stroke={KIT.brassBright} strokeWidth={2.2} className={animate ? 'tr-map-pulse tr-map-anim' : undefined} opacity={0.7} />
      )}
      {ring === 'solid' && (
        <>
          <circle r={10.5} fill="none" stroke={MARK.selectEdge} strokeWidth={3.2} opacity={0.75} />
          <circle r={10.5} fill="none" stroke={KIT.brassBright} strokeWidth={1.8} />
        </>
      )}
      {/* The quay, a stone apron in the water. */}
      <ellipse cx={0} cy={3.2} rx={8.5} ry={2.6} fill={KIT.woodDark} opacity={0.45} />
      {berths && berths.total > 0 && (
        <g data-fort-berths={`${berths.taken}/${berths.total}`}>
          {Array.from({ length: Math.min(8, berths.total) }, (_, i) => (
            <circle
              key={i}
              cx={(i - (Math.min(8, berths.total) - 1) / 2) * 3.4}
              cy={7.6}
              r={1.25}
              fill={i < berths.taken ? KIT.brassBright : MARK.labelHalo}
              stroke={INK}
              strokeWidth={0.5}
            />
          ))}
        </g>
      )}
      {estab && estab.length > 0 && (
        <g data-fort-estab={estab.length}>
          <rect
            x={-(estab.length * ESTAB_MARK.step) / 2 - 0.6}
            y={ESTAB_MARK.y0}
            width={estab.length * ESTAB_MARK.step + 1.2}
            height={ESTAB_MARK.y1 - ESTAB_MARK.y0}
            rx={1.4}
            fill={KIT.sail}
            stroke={INK}
            strokeWidth={0.5}
          />
          {estab.map((e, i) => {
            const [tier, colour] = [e.slice(0, 1), e.slice(2)];
            const cx = (i - (estab.length - 1) / 2) * ESTAB_MARK.step;
            return tier === '3' ? (
              // A wharf: a plank on three piles, a bollard at its end.
              <g key={i} transform={`translate(${cx} 12.9) scale(1.35) translate(0 -12.1)`} data-fort-estab-mark="wharf">
                <path d="M-1.6 12.4 V14 M0 12.4 V14 M1.6 12.4 V14" stroke={INK} strokeWidth={0.55} strokeLinecap="round" />
                <rect x={-2.3} y={11.1} width={4.6} height={1.5} rx={0.3} fill={colour} stroke={INK} strokeWidth={0.45} />
                <circle cx={1.4} cy={10.5} r={0.75} fill={colour} stroke={INK} strokeWidth={0.4} />
              </g>
            ) : (
              // A warehouse: a broad roof over a low wall with a door.
              <g key={i} transform={`translate(${cx} 12.9) scale(1.35) translate(0 -12)`} data-fort-estab-mark="warehouse">
                <rect x={-1.8} y={11.9} width={3.6} height={2.1} fill={KIT.rope} stroke={INK} strokeWidth={0.4} />
                <path d="M-0.5 14 V12.9 H0.5 V14" fill={KIT.woodDark} />
                <path d="M-2.5 12.2 L0 10 L2.5 12.2 Z" fill={colour} stroke={INK} strokeWidth={0.45} strokeLinejoin="round" />
              </g>
            );
          })}
        </g>
      )}
      {/* The curtain wall with crenels. */}
      <path
        d="M-6.5 3 L-6.5 -2.5 L-5 -2.5 L-5 -4 L-3.4 -4 L-3.4 -2.5 L-1.4 -2.5 L-1.4 -4 L0.4 -4 L0.4 -2.5 L2.4 -2.5 L2.4 -4 L4 -4 L4 -2.5 L6.5 -2.5 L6.5 3 Z"
        fill={MARK.fortStone}
        stroke={INK}
        strokeWidth={LINE.w}
        strokeLinejoin="round"
      />
      {/* Shade on the wall's east face (light from the top left). */}
      <path d="M4 -2.5 L6.5 -2.5 L6.5 3 L4 3 Z" fill={KIT.woodDark} opacity={0.22} />
      {/* Gate. */}
      <path d="M-1.2 3 L-1.2 0.6 Q0 -0.8 1.2 0.6 L1.2 3 Z" fill={KIT.woodDark} />
      {f.struck && <path d="M-2.4 0.4 L2.4 2.8 M2.4 0.4 L-2.4 2.8" stroke={KIT.seal} strokeWidth={0.9} strokeLinecap="round" data-fort-struck="" />}
      {/* Tower, and a second one on the home port's keep. */}
      <rect x={-6.8} y={-8} width={4.2} height={8} fill={MARK.fortStone} stroke={INK} strokeWidth={LINE.w} />
      <rect x={-4} y={-8} width={1.4} height={8} fill={KIT.woodDark} opacity={0.2} />
      <path d="M-7.4 -8 L-2 -8 L-4.7 -11 Z" fill={KIT.seal} stroke={INK} strokeWidth={LINE.w} strokeLinejoin="round" />
      {big && (
        <>
          <rect x={3} y={-7} width={4} height={7} fill={MARK.fortStone} stroke={INK} strokeWidth={LINE.w} />
          <path d="M2.4 -7 L7.6 -7 L5 -9.8 Z" fill={KIT.seal} stroke={INK} strokeWidth={LINE.w} strokeLinejoin="round" />
        </>
      )}
      {/* Flagpole and pennant. */}
      <line x1={-4.7} y1={-11} x2={-4.7} y2={-20} stroke={INK} strokeWidth={LINE.pole} />
      <g transform={`translate(-4.7 ${flagY})${pennant === 'e' ? ' scale(-1 1)' : ''}`} data-fort-pennant={pennant}>
        {/* Two tones on any flag that flies over water: a dark keyline round a light face. */}
        <path
          d={big && state === 'home' ? FLAG.home : FLAG.fort}
          fill={flag}
          stroke={INK}
          strokeWidth={LINE.w}
          strokeLinejoin="round"
          className={animate && state !== 'struck' ? `${big && state === 'home' ? 'tr-map-fl-home' : 'tr-map-fl-fort'} tr-map-anim` : undefined}
          style={animate && state !== 'struck' ? { animationDelay: `${-phase}s` } : undefined}
        />
      </g>
      {/* Badges for meanings that did not win the flag. */}
      {f.race && state !== 'race' && (
        <g transform="translate(-10.6 -1.2)" data-fort-badge="race">
          <rect x={-2} y={-1.7} width={4} height={3.4} rx={0.4} fill={MARK.tea} stroke={INK} strokeWidth={LINE.w} />
          <path d="M-2 -0.5 H2 M0 -1.7 V1.7" stroke={INK} strokeWidth={0.4} />
        </g>
      )}
      {f.landable && (
        <g transform="translate(9.2 0.6)" data-fort-badge="landable">
          <rect x={-2.1} y={-1.8} width={4.2} height={3.6} rx={0.5} fill={KIT.brassBright} stroke={INK} strokeWidth={LINE.w} />
          <path d="M-2.1 -0.6 H2.1 M-2.1 0.6 H2.1" stroke={INK} strokeWidth={0.35} />
        </g>
      )}
      {f.errand && state !== 'errand' && (
        <g data-fort-badge="errand">
          <line x1={5.4} y1={-2.5} x2={5.4} y2={-10} stroke={INK} strokeWidth={LINE.pole * 0.8} />
          <path d="M5.4 -10 L10.4 -8.8 L5.4 -7.6 Z" fill={MARK.errand} stroke={INK} strokeWidth={0.45} strokeLinejoin="round" />
        </g>
      )}
      {f.contested && (
        // Two pennants crossed on their staffs over the tower's west shoulder, seal red over brass.
        <g transform="translate(-10.2 -9.5)" data-fort-badge="contested">
          <line x1={-2.6} y1={3.4} x2={2.6} y2={-3.4} stroke={INK} strokeWidth={LINE.pole * 0.8} strokeLinecap="round" />
          <line x1={2.6} y1={3.4} x2={-2.6} y2={-3.4} stroke={INK} strokeWidth={LINE.pole * 0.8} strokeLinecap="round" />
          <path d="M2.6 -3.4 L6.4 -2.6 L3.1 -1.4 Z" fill={KIT.seal} stroke={INK} strokeWidth={0.4} strokeLinejoin="round" />
          <path d="M-2.6 -3.4 L-6.4 -2.6 L-3.1 -1.4 Z" fill={KIT.brassBright} stroke={INK} strokeWidth={0.4} strokeLinejoin="round" />
        </g>
      )}
      {f.agent && (
        <g transform="translate(3.6 0.4)" data-fort-badge="agent">
          <rect x={-1.6} y={-1.6} width={3.2} height={3.2} rx={0.5} fill={KIT.brass} stroke={INK} strokeWidth={0.45} />
          <path d="M-0.85 1 L0 -1 L0.85 1 M-0.5 0.25 H0.5" fill="none" stroke={INK} strokeWidth={0.45} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
    </g>
  );
}

/**
 * Where a fort's pulsing contract ring is, for drawing it apart from the fort: null when the fort
 * shows no glow ring, else its scale (the fort's own, grown when hovered or plotted to).
 */
export function fortGlowScale(kind: 'home' | 'contract' | 'plain', flags: FortFlags, hovered: boolean): number | null {
  const big = kind === 'home';
  const f: FortFlags = { ...flags, contract: flags.contract || kind === 'contract' };
  const state = fortState(big, f);
  if (state === 'target' || state === 'landable' || !f.contract) return null;
  return (big ? 1.2 : 1) * (hovered ? 1.25 : 1);
}

/** The pulsing ring itself, at a fort's place (the caller translates and scales it). */
export function FortGlowRing() {
  return <circle r={10} fill="none" stroke={KIT.brassBright} strokeWidth={2.2} opacity={0.7} />;
}

/** Memoised: a pan re-renders the chart, not every fort (flags compared by value). */
export default memo(PortFort, propsEqual);
