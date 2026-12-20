import { CHART } from '../../theme';
import { KIT, SEA, LANDC } from './tokens';

/**
 * A clipper under sail, side on, the way strategy maps show their fleets: a varnished hull with her
 * captain's colour along the sheer, three masts of bellied square sail lit from the top left with
 * their lee halves in shade, a jib, and her house pennant at the main truck. Drawn about her
 * waterline at the origin, bow to the east; `facing: 'w'` mirrors her.
 *
 * One line weight throughout (0.6, as the landmarks and forts), so ship and shore read as one
 * illustrated set. She heels a few degrees and, when motion allows, bobs; `hop` lifts her off the
 * water mid-passage while her shadow stays on it.
 *
 * Everything in her that carries information is kept: cargo as crates on deck, a broken fore
 * topgallant when damaged, the tea pennant on a race runner.
 */
const INK = 'var(--tr-wood-edge, #3a2210)';
const LW = 0.6;
const SAIL = 'var(--tr-sail, #fbf4e2)';
const SHADE = 'var(--tr-sail-shade, #ddcca6)';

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

const MASTS = [
  { x: -5.2, h: 17.5 },
  { x: 0.8, h: 20.5 },
  { x: 6.4, h: 17 },
];

export default function ShipSprite({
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
}) {
  const anim = (cls: string) => (animate ? `${cls} tr-map-anim` : undefined);
  const shadowScale = Math.max(0.55, 1 - hop / 26);
  return (
    <g>
      {/* Her soft shadow on the water; it stays on the water, and shrinks, while she hops. */}
      <ellipse cx={0} cy={3.6} rx={14 * shadowScale} ry={3.6 * shadowScale} fill="url(#tr-ship-shadow)" />
      {selected && (
        <>
          <ellipse cx={0.5} cy={3.8} rx={17.5} ry={5.8} fill={KIT.select} opacity={0.16} />
          <ellipse cx={0.5} cy={3.8} rx={17.5} ry={5.8} fill="none" stroke={KIT.select} strokeWidth={1.4} />
          <ellipse
            cx={0.5}
            cy={3.8}
            rx={21}
            ry={7.6}
            fill="none"
            stroke={KIT.select}
            strokeWidth={0.8}
            strokeDasharray="4 4"
            className={anim('tr-map-ants')}
            opacity={0.8}
          />
        </>
      )}
      {!selected && hovered && (
        <ellipse cx={0.5} cy={3.8} rx={16.5} ry={5.4} fill="none" stroke={KIT.select} strokeWidth={1} opacity={0.75} />
      )}
      <g transform={facing === 'w' ? 'scale(-1 1)' : undefined}>
        {/* Wake: foam streaming off the stern and a bow wave, only while she is under way. */}
        {moving && hop < 2 && (
          <g fill="none" stroke={SEA.foam} strokeLinecap="round">
            <path d="M-10 3 Q-18 2 -27 3.6" strokeWidth={1} strokeDasharray="4 3" className={anim('tr-map-wake')} opacity={0.85} />
            <path d="M-9 3.8 Q-16 6 -23 7" strokeWidth={0.8} strokeDasharray="3 3" className={anim('tr-map-wake')} opacity={0.6} />
            <path d="M12.5 -1.2 q2.4 2.4 -0.4 4.6" strokeWidth={1.1} opacity={0.9} />
          </g>
        )}
        <g transform={hop ? `translate(0 ${-hop})` : undefined}>
          <g className={anim('tr-map-bob')} style={animate ? { animationDelay: `${-phase}s` } : undefined}>
            <g transform="rotate(4)">
              {/* Bowsprit and jib boom. */}
              <line x1={11.4} y1={-3.3} x2={17.4} y2={-6.4} stroke={INK} strokeWidth={0.9} strokeLinecap="round" />
              {/* Masts. */}
              {MASTS.map((m, i) => (
                <line
                  key={i}
                  x1={m.x}
                  y1={-2.6}
                  x2={m.x}
                  y2={-2.6 - (damaged && i === 2 ? m.h * 0.62 : m.h)}
                  stroke={INK}
                  strokeWidth={0.8}
                  strokeLinecap="round"
                />
              ))}
              {/* Jib, from the bowsprit to the foremast. */}
              <path d="M17 -6.2 Q11 -9.6 6.7 -17.6 L6.9 -4.6 Z" fill={SAIL} stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
              <path d="M6.7 -17.6 L6.9 -4.6 L9.6 -5.6 Z" fill={SHADE} opacity={0.8} />
              {/* Square sail: course, topsail, topgallant on each mast, lee halves in shade. */}
              {MASTS.map((m, i) => {
                const span = m.h - 2;
                const broken = damaged && i === 2;
                const rows = broken ? 2 : 3;
                return Array.from({ length: rows }, (_, r) => {
                  const w = 9.6 - r * 1.9;
                  const head = -4 - (span / 3) * (r + 1) + 0.9;
                  const foot = -4 - (span / 3) * r;
                  const torn = broken && r === rows - 1;
                  return (
                    <g key={`${i}-${r}`}>
                      <path d={squareSail(m.x, head, foot, w - 1, w)} fill={SAIL} />
                      <path d={sailShade(m.x, head, foot, w - 1, w)} fill={SHADE} opacity={0.85} />
                      <path
                        d={squareSail(m.x, head, foot, w - 1, w)}
                        fill="none"
                        stroke={torn ? CHART.damage : INK}
                        strokeWidth={torn ? 0.9 : LW}
                        strokeDasharray={torn ? '1.4 1' : undefined}
                        strokeLinejoin="round"
                      />
                      {/* The yard the sail hangs from. */}
                      <line x1={m.x - w / 2 - 0.4} y1={head} x2={m.x + w / 2 - 0.1} y2={head} stroke={INK} strokeWidth={0.7} strokeLinecap="round" />
                    </g>
                  );
                });
              })}
              {/* Hull: raked bow, a square counter at the stern, varnished topsides, dark bottom. */}
              <path d="M-11.6 -2.3 L12.4 -3.7 L8.9 3.2 L-9.7 3.2 Z" fill={KIT.wood} />
              <path d="M-10.6 0.9 L10.6 0.1 L8.9 3.2 L-9.7 3.2 Z" fill={KIT.woodDark} />
              <path d="M-11.1 -1.1 L11.7 -2.5" stroke={colour} strokeWidth={1.5} strokeLinecap="round" />
              <path d="M-11.4 -2.1 L12.2 -3.5" stroke={'var(--tr-wood-shine, rgba(255,236,200,0.3))'} strokeWidth={0.6} />
              <path d="M-11.6 -2.3 L12.4 -3.7 L8.9 3.2 L-9.7 3.2 Z" fill="none" stroke={INK} strokeWidth={LW} strokeLinejoin="round" />
              {/* House pennant at the main truck. */}
              <path
                d={`M${MASTS[1].x} ${-2.6 - MASTS[1].h} l7.4 1.6 l-7.4 1.6 Z`}
                fill={colour}
                stroke={INK}
                strokeWidth={0.4}
                className={anim('tr-map-flutter')}
                style={animate ? { transformOrigin: '0% 50%', animationDelay: `${-phase * 0.7}s` } : undefined}
              />
              {/* The race runner's long tea pennant at the fore truck. */}
              {racing && (
                <path d={`M${MASTS[2].x} ${-2.6 - MASTS[2].h} l9 1.1 l-9 1.4 Z`} fill={CHART.tea} stroke={INK} strokeWidth={0.4} />
              )}
              {/* Cargo: a crate on deck per filled slot. */}
              {cargo.map((good, i) => (
                <rect
                  key={i}
                  x={-8.4 + i * 3.4}
                  y={-4.6}
                  width={2.6}
                  height={2}
                  rx={0.3}
                  fill={racing && good === 'tea' ? CHART.tea : LANDC.sand}
                  stroke={INK}
                  strokeWidth={0.4}
                />
              ))}
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}
