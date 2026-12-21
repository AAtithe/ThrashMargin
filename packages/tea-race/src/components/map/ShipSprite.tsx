import { FLAG } from './morph';
import { memo } from 'react';
import { propsEqual } from './memoEq';
import type { ShipClassId } from '../../sim/rules';
import { KIT, LANDC, LINE, MARK, SEA } from './tokens';

/**
 * A ship under sail, side on, the way strategy maps show their fleets: a varnished hull with her
 * captain's colour along the sheer, three masts of bellied canvas lit from the top left with their
 * lee halves in shade, a jib, and her house pennant at the main truck. Drawn about her waterline at
 * the origin, bow to the east; `facing: 'w'` mirrors her.
 *
 * One rig per class, in the same language as the portrait (`RIGS` in Art.tsx), so a player can tell
 * the hulls apart on the chart at a glance:
 *
 *   clipper   tall and raked, three tiers of square sail on every mast, a slim hull with the sheer
 *             rising to the bow; three crates on deck
 *   barque    shorter and broader square sails on fore and main, a gaff mizzen, a deep, full hull
 *             with a blunt bow; four crates
 *   indiaman  shorter, heavier rig, a raised stern with a lit gallery, and a chequered gunport band
 *
 * Fittings show too: a row of gunports on any armed ship, a copper line at the waterline of a
 * coppered one. Damage breaks the fore topgallant and tears its sail; the tea pennant flies at the
 * fore truck on a race runner. One line weight throughout (`LINE`, shared with landmarks and forts).
 */
const INK = LINE.ink;
const LW = LINE.w;
const SAIL = KIT.sail;
const SHADE = KIT.sailShade;

/** One square sail on a mast at `mx`, head at y1, foot at y2, bellied forward (+x). */
function squareSail(mx: number, y1: number, y2: number, wTop: number, wFoot: number) {
  const belly = (y2 - y1) * 0.3;
  return `M${mx - wTop / 2} ${y1} L${mx + wTop / 2} ${y1} Q${mx + wFoot / 2 + belly} ${(y1 + y2) / 2} ${mx + wFoot / 2} ${y2} Q${mx} ${y2 - 0.9} ${mx - wFoot / 2} ${y2} Q${mx - wFoot / 2 + belly} ${(y1 + y2) / 2} ${mx - wTop / 2} ${y1} Z`;
}
/** The lee (aft) half of the same sail, in shade. */
function sailShade(mx: number, y1: number, y2: number, wTop: number, wFoot: number) {
  const belly = (y2 - y1) * 0.3;
  return `M${mx - wTop / 2} ${y1} L${mx - wTop * 0.1} ${y1} L${mx - wFoot * 0.1} ${y2 - 0.5} Q${mx - wFoot * 0.3} ${y2 - 0.7} ${mx - wFoot / 2} ${y2} Q${mx - wFoot / 2 + belly} ${(y1 + y2) / 2} ${mx - wTop / 2} ${y1} Z`;
}

interface SpriteRig {
  /** Masts aft to fore: x, height above the deck, square tiers (0 = gaff sail only). */
  masts: { x: number; h: number; tiers: number }[];
  /** Width of the course (lowest square sail). */
  course: number;
  /** Hull outline: rail at stern and bow, the bow's rake, the keel depth. */
  hull: { stern: number; bow: number; sternY: number; bowY: number; keel: number; rake: number };
  /** Raised poop with a stern gallery. */
  poop: boolean;
  /** Chequered gunport band always shown. */
  gunBand: boolean;
  crates: number;
  /** Where the bowsprit starts. */
  sprit: [number, number, number, number];
}

const RIGS: Record<ShipClassId, SpriteRig> = {
  clipper: {
    masts: [
      { x: -5.2, h: 16.4, tiers: 4 },
      { x: 0.8, h: 20.5, tiers: 4 },
      { x: 6.4, h: 18, tiers: 4 },
    ],
    course: 9.6,
    hull: { stern: -11.6, bow: 12.4, sternY: -2.3, bowY: -3.7, keel: 3.2, rake: 3.5 },
    poop: false,
    gunBand: false,
    crates: 3,
    sprit: [11.4, -3.3, 17.6, -6.6],
  },
  barque: {
    masts: [
      { x: -5.6, h: 13.5, tiers: 0 },
      { x: 0.4, h: 16.8, tiers: 3 },
      { x: 6, h: 15.6, tiers: 3 },
    ],
    course: 11.6,
    hull: { stern: -12, bow: 12, sternY: -2.6, bowY: -3.4, keel: 4.3, rake: 1.6 },
    poop: false,
    gunBand: false,
    crates: 4,
    sprit: [11.2, -3.1, 16.2, -5.6],
  },
  indiaman: {
    masts: [
      { x: -5, h: 14.8, tiers: 3 },
      { x: 0.8, h: 18.5, tiers: 3 },
      { x: 6.4, h: 16.4, tiers: 3 },
    ],
    course: 10.6,
    hull: { stern: -11.8, bow: 12.2, sternY: -2.4, bowY: -3.6, keel: 3.9, rake: 2.4 },
    poop: true,
    gunBand: true,
    crates: 3,
    sprit: [11.2, -3.2, 16.8, -6.2],
  },
};

/** The rig for a class name; anything unknown draws as the clipper. */
export const spriteRigOf = (shipClass: string | undefined): SpriteRig =>
  RIGS[shipClass === 'barque' || shipClass === 'indiaman' ? shipClass : 'clipper'];

function ShipSprite({
  colour,
  facing,
  selected,
  hovered,
  moving,
  cargo,
  racing,
  damaged,
  animate,
  phase,
  hop = 0,
  shipClass,
  guns = false,
  copper = false,
  rival = false,
  furled = false,
}: {
  colour: string;
  facing: 'e' | 'w';
  selected: boolean;
  hovered: boolean;
  moving: boolean;
  /** Goods in her hold, in slot order. */
  cargo: string[];
  racing: boolean;
  damaged: boolean;
  animate: boolean;
  phase: number;
  /** How far she is lifted off the water, in sprite units (the passage's hop). */
  hop?: number;
  shipClass?: ShipClassId;
  guns?: boolean;
  copper?: boolean;
  /** A rival's ship: her hover ring is the pale rival ring, not the selection gold. */
  rival?: boolean;
  /**
   * At anchor in the roads (contested quays, bible 8.2): her canvas furled on the yards, no jib,
   * gaff or spanker set. Bare yards with a furled bundle along each.
   */
  furled?: boolean;
}) {
  const anim = (cls: string) => (animate ? `${cls} tr-map-anim` : undefined);
  // The small loops (her wake running, her house pennant flying) play on the ship in hand or under
  // the pointer: every loop on the chart costs each frame a little paint, and a dozen ships at sea
  // each running three of them held a phone's chart at half its frame rate. Her hull still bobs.
  const lively = animate && (selected || hovered);
  const small = (cls: string) => (lively ? `${cls} tr-map-anim` : undefined);
  const shadowScale = Math.max(0.55, 1 - hop / 26);
  const rig = spriteRigOf(shipClass);
  const { hull } = rig;
  // Hull line: the rail from stern to bow, rising to the bow (the sheer); the bottom runs a little
  // short of each end (the rake of the bow and the counter's tuck).
  const railY = (x: number) => hull.sternY + ((x - hull.stern) * (hull.bowY - hull.sternY)) / (hull.bow - hull.stern);
  const bowFoot = hull.bow - hull.rake;
  const sternFoot = hull.stern + 1.9;
  const poopTop = hull.sternY - 3;
  const hullD = rig.poop
    ? `M${hull.stern} ${poopTop} L${hull.stern + 6.6} ${poopTop + 0.2} L${hull.stern + 7.4} ${railY(hull.stern + 7.4)} L${hull.bow} ${hull.bowY} L${bowFoot} ${hull.keel} L${sternFoot} ${hull.keel} Z`
    : `M${hull.stern} ${hull.sternY} L${hull.bow} ${hull.bowY} L${bowFoot} ${hull.keel} L${sternFoot} ${hull.keel} Z`;
  const waterline = hull.keel - (hull.keel - railY(0)) * 0.42;
  const bottomD = `M${hull.stern + 1} ${waterline} L${hull.bow - (hull.rake * 0.55)} ${waterline - 0.8} L${bowFoot} ${hull.keel} L${sternFoot} ${hull.keel} Z`;
  const bandY = (x: number) => railY(x) + 1.25;
  const fore = rig.masts[2];
  const main = rig.masts[1];
  const mizzen = rig.masts[0];
  const ringRx = 17.5;
  return (
    <g>
      {/* Her soft shadow on the water; it stays on the water, and shrinks, while she hops. */}
      <ellipse cx={0} cy={hull.keel + 0.4} rx={14 * shadowScale} ry={3.6 * shadowScale} fill="url(#tr-ship-shadow)" />
      {selected && (
        <g data-select-ring="">
          {/* Two tones (principle 9): a dark keyline under the gold, so the ring reads on light
              shallows (where gold alone is 1.3:1) and on the night sea alike. */}
          <ellipse cx={0.5} cy={3.8} rx={ringRx} ry={5.8} fill={KIT.select} opacity={0.18} />
          <ellipse cx={0.5} cy={3.8} rx={ringRx} ry={5.8} fill="none" stroke={MARK.selectEdge} strokeWidth={2.6} opacity={0.85} />
          <ellipse cx={0.5} cy={3.8} rx={ringRx} ry={5.8} fill="none" stroke={KIT.select} strokeWidth={1.4} />
          <ellipse cx={0.5} cy={3.8} rx={21} ry={7.6} fill="none" stroke={MARK.selectEdge} strokeWidth={1.7} strokeDasharray="4 4" opacity={0.7} className={anim('tr-map-ants')} />
          <ellipse cx={0.5} cy={3.8} rx={21} ry={7.6} fill="none" stroke={KIT.select} strokeWidth={0.8} strokeDasharray="4 4" className={anim('tr-map-ants')} />
        </g>
      )}
      {!selected && hovered && (
        <g>
          <ellipse cx={0.5} cy={3.8} rx={16.5} ry={5.4} fill="none" stroke={MARK.selectEdge} strokeWidth={2} opacity={0.6} />
          <ellipse cx={0.5} cy={3.8} rx={16.5} ry={5.4} fill="none" stroke={rival ? MARK.rivalRing : KIT.select} strokeWidth={1} />
        </g>
      )}
      <g transform={facing === 'w' ? 'scale(-1 1)' : undefined}>
        {/* Wake: foam streaming off the stern and a bow wave, only while she is under way. */}
        {moving && hop < 2 && (
          <g fill="none" stroke={SEA.foam} strokeLinecap="round">
            <path d="M-10 3 Q-18 2 -27 3.6" strokeWidth={1} strokeDasharray="4 3" className={small('tr-map-wake')} opacity={0.85} />
            <path d="M-9 3.8 Q-16 6 -23 7" strokeWidth={0.8} strokeDasharray="3 3" className={small('tr-map-wake')} opacity={0.6} />
            <path d="M12.5 -1.2 q2.4 2.4 -0.4 4.6" strokeWidth={1.1} opacity={0.9} />
          </g>
        )}
        <g transform={hop ? `translate(0 ${-hop})` : undefined}>
          <g className={anim('tr-map-bob')} style={animate ? { animationDelay: `${-phase}s` } : undefined}>
            <g transform="rotate(4)">
              {/* Bowsprit and jib boom. */}
              <line x1={rig.sprit[0]} y1={rig.sprit[1]} x2={rig.sprit[2]} y2={rig.sprit[3]} stroke={INK} strokeWidth={LINE.pole} strokeLinecap="round" />
              {/* Masts. */}
              {rig.masts.map((m, i) => (
                <line
                  key={i}
                  x1={m.x}
                  y1={railY(m.x)}
                  x2={m.x}
                  y2={railY(m.x) - (damaged && i === 2 ? m.h * 0.62 : m.h)}
                  stroke={INK}
                  strokeWidth={LINE.spar}
                  strokeLinecap="round"
                />
              ))}
              {/* Jib, from the bowsprit to the foremast. */}
              {!furled && (() => {
                const top = railY(fore.x) - fore.h * 0.86;
                const tip = rig.sprit;
                return (
                  <>
                    <path d={`M${tip[2] - 0.4} ${tip[3] + 0.2} Q${fore.x + 4.6} ${top + 7} ${fore.x + 0.3} ${top} L${fore.x + 0.5} ${railY(fore.x) - 1.6} Z`} fill={SAIL} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
                    <path d={`M${fore.x + 0.3} ${top} L${fore.x + 0.5} ${railY(fore.x) - 1.6} L${fore.x + 3.2} ${railY(fore.x) - 2.4} Z`} fill={SHADE} opacity={0.8} />
                  </>
                );
              })()}
              {/* The barque's gaff mizzen: a fore-and-aft sail set abaft the mast. */}
              {!furled && mizzen.tiers === 0 && (() => {
                const base = railY(mizzen.x) - 1.2;
                const top = railY(mizzen.x) - mizzen.h + 1.2;
                const d = `M${mizzen.x - 0.2} ${base} L${mizzen.x - 0.2} ${top} L${mizzen.x - 6.6} ${top + 2.6} Q${mizzen.x - 7.4} ${base - 4} ${mizzen.x - 8.2} ${base} Z`;
                return (
                  <g>
                    <path d={d} fill={SAIL} />
                    <path d={`M${mizzen.x - 0.2} ${top} L${mizzen.x - 2.4} ${top + 0.9} L${mizzen.x - 2.4} ${base} L${mizzen.x - 0.2} ${base} Z`} fill={SHADE} opacity={0.85} />
                    <path d={d} fill="none" stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
                    <line x1={mizzen.x} y1={top} x2={mizzen.x - 6.8} y2={top + 2.6} stroke={INK} strokeWidth={LINE.spar} strokeLinecap="round" />
                    <line x1={mizzen.x} y1={base} x2={mizzen.x - 8.6} y2={base} stroke={INK} strokeWidth={LINE.spar} strokeLinecap="round" />
                  </g>
                );
              })()}
              {/* Square sail: course, topsail, topgallant on each square-rigged mast, lee halves in shade. */}
              {rig.masts.map((m, i) => {
                if (m.tiers === 0) return null;
                const deck = railY(m.x);
                const span = m.h - 2;
                const broken = damaged && i === 2;
                const rows = broken ? m.tiers - (m.tiers > 3 ? 2 : 1) : m.tiers;
                return Array.from({ length: rows }, (_, r) => {
                  const w = rig.course * (1 - r * (m.tiers > 3 ? 0.16 : 0.2));
                  const head = deck - 1.4 - (span / m.tiers) * (r + 1) + 0.9;
                  const foot = deck - 1.4 - (span / m.tiers) * r;
                  const torn = broken && r === rows - 1;
                  if (furled)
                    return (
                      <g key={`${i}-${r}`} data-furled="">
                        <line x1={m.x - w / 2 - 0.4} y1={head} x2={m.x + w / 2 - 0.1} y2={head} stroke={INK} strokeWidth={LINE.spar} strokeLinecap="round" />
                        <rect x={m.x - w / 2 + 0.4} y={head + 0.2} width={w - 1.2} height={1.2} rx={0.6} fill={SAIL} stroke={INK} strokeWidth={LW * 0.7} />
                      </g>
                    );
                  return (
                    <g key={`${i}-${r}`}>
                      <path d={squareSail(m.x, head, foot, w - 1, w)} fill={SAIL} />
                      <path d={sailShade(m.x, head, foot, w - 1, w)} fill={SHADE} opacity={0.85} />
                      <path
                        d={squareSail(m.x, head, foot, w - 1, w)}
                        fill="none"
                        stroke={torn ? MARK.damage : INK}
                        strokeWidth={torn ? 0.9 : LW}
                        strokeDasharray={torn ? '1.4 1' : undefined}
                        strokeLinejoin="round"
                      />
                      {/* The yard the sail hangs from. */}
                      <line x1={m.x - w / 2 - 0.4} y1={head} x2={m.x + w / 2 - 0.1} y2={head} stroke={INK} strokeWidth={LINE.spar} strokeLinecap="round" />
                    </g>
                  );
                });
              })}
              {/* A spanker abaft a square-rigged mizzen. */}
              {!furled && mizzen.tiers > 0 && (
                <path
                  d={`M${mizzen.x - 0.4} ${railY(mizzen.x) - 1.2} L${mizzen.x - 0.4} ${railY(mizzen.x) - mizzen.h * 0.42} L${mizzen.x - 5.2} ${railY(mizzen.x) - mizzen.h * 0.3} L${mizzen.x - 6.2} ${railY(mizzen.x) - 1.2} Z`}
                  fill={SHADE}
                  stroke={INK}
                  strokeWidth={LW}
                  strokeLinejoin="round"
                />
              )}
              {/* Hull: varnished topsides, dark bottom, her captain's band along the sheer. */}
              <path d={hullD} fill={KIT.wood} />
              <path d={bottomD} fill={KIT.woodDark} />
              {copper && (
                <path d={`M${hull.stern + 1.2} ${waterline + 0.1} L${hull.bow - hull.rake * 0.55} ${waterline - 0.7}`} stroke="var(--tr-coin-dark, #9a6a12)" strokeWidth={0.9} strokeLinecap="round" data-copper="" />
              )}
              <path d={`M${hull.stern + 0.5} ${bandY(hull.stern + 0.5)} L${hull.bow - 0.7} ${bandY(hull.bow - 0.7)}`} stroke={colour} strokeWidth={1.5} strokeLinecap="round" />
              {/* The Indiaman's chequered gunport band, or a row of ports on any armed ship. */}
              {(rig.gunBand || guns) && (() => {
                const y = (x: number) => bandY(x) + (rig.gunBand ? 1.7 : 1.5);
                const xs = [-7.6, -4.4, -1.2, 2, 5.2, 8.2];
                return (
                  <g data-gunports="">
                    {rig.gunBand && <path d={`M${hull.stern + 1.4} ${y(hull.stern + 1.4)} L${hull.bow - 1.6} ${y(hull.bow - 1.6)}`} stroke={KIT.brassBright} strokeWidth={1.2} />}
                    {xs.map(x => (
                      <rect key={x} x={x - 0.55} y={y(x) - 0.55} width={1.1} height={1.1} fill={INK} />
                    ))}
                  </g>
                );
              })()}
              <path d={`M${hull.stern} ${hull.sternY + 0.2} L${hull.bow} ${hull.bowY + 0.2}`} stroke="var(--tr-wood-shine, rgba(255,236,200,0.3))" strokeWidth={0.6} />
              {/* A brass strake under her band, as in the portrait. */}
              {!rig.gunBand && !guns && (
                <path d={`M${hull.stern + 1.6} ${bandY(hull.stern + 1.6) + 1.3} L${hull.bow - 2} ${bandY(hull.bow - 2) + 1.3}`} stroke={KIT.brass} strokeWidth={0.4} />
              )}
              {rig.poop && (
                <g>
                  {/* Stern gallery: lit windows under the poop rail. */}
                  {[0, 1, 2].map(i => (
                    <rect key={i} x={hull.stern + 1.2 + i * 1.8} y={poopTop + 0.75} width={1.2} height={1} fill={KIT.brassBright} stroke={INK} strokeWidth={0.25} />
                  ))}
                </g>
              )}
              <path d={hullD} fill="none" stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
              {/* Her ensign at the stern, in her captain's colour. */}
              {(() => {
                const sy = rig.poop ? poopTop : hull.sternY;
                return (
                  <g>
                    <line x1={hull.stern + 0.6} y1={sy} x2={hull.stern - 1.4} y2={sy - 4.6} stroke={INK} strokeWidth={LW} strokeLinecap="round" />
                    <path d={`M${hull.stern - 1.4} ${sy - 4.6} l-3.2 0.5 l0.2 2.2 l3.2 -0.5 Z`} fill={colour} stroke={INK} strokeWidth={0.4} strokeLinejoin="round" />
                  </g>
                );
              })()}
              {/* House pennant at the main truck, in her captain's colour: a swallow-tail on the
                  viewer's own ships, a plain triangle on a rival's (bible 4.16), so whose she is
                  reads from her masthead as well as her colour. */}
              {/* Drawn at the truck and moved there by its group, so its flutter is a morph of a fixed
                  outline (map/morph.ts), and Safari's transform fallback has the path's own
                  transform free to use. */}
              <g transform={`translate(${main.x} ${railY(main.x) - main.h})`}>
                <path
                  d={rival ? FLAG.shipTri : FLAG.shipSwallow}
                  data-house-pennant={rival ? 'triangle' : 'swallow'}
                  fill={colour}
                  stroke={INK}
                  strokeWidth={0.4}
                  strokeLinejoin="round"
                  className={small(rival ? 'tr-map-fl-tri' : 'tr-map-fl-swallow')}
                  style={lively ? { animationDelay: `${-phase * 0.7}s` } : undefined}
                />
              </g>
              {/* The race runner's long tea pennant at the fore truck. */}
              {racing && (
                <path d={`M${fore.x} ${railY(fore.x) - (damaged ? fore.h * 0.62 : fore.h)} l9 1.1 l-9 1.4 Z`} fill={MARK.tea} stroke={INK} strokeWidth={0.4} data-race-pennant="" />
              )}
              {/* Cargo: a crate on deck per filled slot. */}
              {cargo.slice(0, rig.crates).map((good, i) => {
                const step = rig.crates > 3 ? 3 : 3.4;
                const x = -8.4 + i * step;
                return (
                  <rect
                    key={i}
                    x={x}
                    y={railY(x + 1.3) - 2}
                    width={2.6}
                    height={2}
                    rx={0.3}
                    fill={racing && good === 'tea' ? MARK.tea : LANDC.sand}
                    stroke={INK}
                    strokeWidth={0.4}
                  />
                );
              })}
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}

/** Memoised: a pan re-renders the chart, not every ship's rigging (cargo compared by value). */
export default memo(ShipSprite, propsEqual);
