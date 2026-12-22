import type { ReactNode } from 'react';
import { HUD } from '../../theme';

/**
 * The harbour scene's small figures: berthed ships, the harbour master, a gull, the quay cat, and the
 * trees and quay furniture the regional quays share. Each draws inside an existing <svg>, standing
 * on (x, y), in the same line and light as Art.tsx (ink is --tr-wood-edge, light from the top left).
 * Colours are tokens, or `mix` of two tokens, set as style values so color-mix() resolves.
 */
export const mix = (a: string, b: string, pct: number) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;
export const INK = HUD.woodEdge;

export const SCENE = {
  skin: mix(HUD.sand, HUD.seal, 82),
  coat: mix(HUD.seaDeep, HUD.woodEdge, 78),
  coatLight: mix(HUD.seaDeep, HUD.sail, 72),
  window: 'var(--tr-ps-window)',
  glow: 'var(--tr-ps-glow)',
} as const;

/**
 * One of the viewer's ships tied up, bow to the quay (right), sails furled on the yards. Her owner's
 * colour is the hull band, the swallow-tail at the main truck and the ensign; the selected ship
 * carries a brass rail light. `s` scales her (further ships are smaller); `y` is her waterline.
 */
export function MooredShip({
  x,
  y,
  s = 1,
  colour,
  shipClass,
  lead = false,
}: {
  x: number;
  y: number;
  s?: number;
  colour: string;
  shipClass?: string;
  lead?: boolean;
}) {
  const barque = shipClass === 'barque';
  const indiaman = shipClass === 'indiaman';
  const k = barque ? 0.86 : indiaman ? 0.93 : 1;
  const masts = [
    { x: -15, h: 48 * k },
    { x: 1, h: 55 * k },
    { x: 16, h: 47 * k },
  ];
  const deck = -10;
  // Sheer: the rail rises toward bow and stern; a fine bow (right) and a rounded counter stern.
  const hull = barque
    ? `M-32 ${deck - 3} Q0 ${deck + 1.4} 31 ${deck - 2.4} Q31 -4 25 0 L-25 0 Q-31 -2 -32 ${deck - 3} Z`
    : `M-32 ${deck - 3.4} Q0 ${deck + 1.2} 33 ${deck - 3.6} Q29 -2.4 21 0 L-24 0 Q-30 -2.6 -32 ${deck - 3.4} Z`;
  const railAt = (px: number) => deck + 1.2 - 4.4 * (px / 32) ** 2;
  const yards = (m: { x: number; h: number }, i: number) => {
    const tiers = barque && i === 0 ? 0 : 4;
    const out: ReactNode[] = [];
    for (let t = 0; t < tiers; t++) {
      const yy = railAt(m.x) - 7 - ((m.h - 11) / tiers) * t;
      const w = 16 * k * (1 - t * 0.16);
      const loose = t === 1;
      out.push(
        <g key={`${i}-${t}`}>
          {loose && (
            // The topsail hung loose to dry: slack canvas, its foot curving.
            <path
              d={`M${m.x - w / 2 + 0.8} ${yy} L${m.x + w / 2 - 0.8} ${yy} Q${m.x + w / 2 - 0.4} ${yy + 4} ${m.x + w / 2 - 1.4} ${yy + 6.4} Q${m.x} ${yy + 4.6} ${m.x - w / 2 + 1.4} ${yy + 6.4} Q${m.x - w / 2 + 0.4} ${yy + 4} ${m.x - w / 2 + 0.8} ${yy} Z`}
              fill={HUD.sail}
              stroke={INK}
              strokeWidth={0.4}
            />
          )}
          {loose && <path d={`M${m.x + w / 2 - 3} ${yy + 0.4} Q${m.x + w / 2 - 1} ${yy + 3.4} ${m.x + w / 2 - 1.6} ${yy + 6}`} fill="none" stroke={HUD.sailShade} strokeWidth={1.4} />}
          <line x1={m.x - w / 2} y1={yy} x2={m.x + w / 2} y2={yy} stroke={INK} strokeWidth={0.75} strokeLinecap="round" />
          {!loose && (
            // A furled sail: a fat pale roll lashed along the top of the yard.
            <rect x={m.x - w / 2 + 1} y={yy - 2} width={w - 2} height={2.1} rx={1.05} fill={HUD.sail} stroke={INK} strokeWidth={0.35} />
          )}
        </g>,
      );
    }
    return out;
  };
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {/* Her reflection, broken by the water. */}
      <g opacity={0.22} transform="scale(1 -0.55)">
        <path d={hull} fill={HUD.woodDark} />
        {masts.map(m => (
          <line key={m.x} x1={m.x} y1={railAt(m.x)} x2={m.x} y2={railAt(m.x) - m.h} stroke={HUD.woodDark} strokeWidth={1.1} />
        ))}
      </g>
      <g className="tr-ps-anim tr-ps-bob">
        {/* Standing rigging: forestay to the jib-boom, backstays to the taffrail. */}
        <path
          d={`M46 ${deck - 10} L${masts[2].x} ${railAt(masts[2].x) - masts[2].h} M46 ${deck - 10} L${masts[2].x} ${railAt(masts[2].x) - masts[2].h * 0.55} M${masts[2].x} ${railAt(masts[2].x) - masts[2].h} L${masts[1].x} ${railAt(masts[1].x) - masts[1].h * 0.96} L${masts[0].x} ${railAt(masts[0].x) - masts[0].h * 0.98} M${masts[0].x} ${railAt(masts[0].x) - masts[0].h} L-32 ${deck - 4}`}
          fill="none"
          stroke={INK}
          strokeWidth={0.35}
          opacity={0.7}
        />
        <line x1={30} y1={deck - 3.4} x2={46} y2={deck - 10} stroke={HUD.woodDark} strokeWidth={1.3} strokeLinecap="round" />
        {masts.map((m, i) => (
          <g key={m.x}>
            <line x1={m.x} y1={railAt(m.x)} x2={m.x} y2={railAt(m.x) - m.h} stroke={HUD.woodDark} strokeWidth={1.5} strokeLinecap="round" />
            <circle cx={m.x} cy={railAt(m.x) - m.h - 0.6} r={0.8} fill={HUD.brass} />
            {yards(m, i)}
          </g>
        ))}
        {barque && <path d={`M${masts[0].x} ${deck - 4} L${masts[0].x - 13} ${deck - 6} L${masts[0].x} ${railAt(masts[0].x) - masts[0].h * 0.7} Z`} fill={HUD.sail} stroke={INK} strokeWidth={0.5} />}
        {/* Swallow-tail at the main truck. */}
        <path
          className="tr-ps-anim tr-ps-flutter"
          d={`M${masts[1].x} ${railAt(masts[1].x) - masts[1].h} l10 1.6 l-3.4 2.1 l3.4 2.1 l-10 1.6 Z`}
          fill={colour}
          stroke={INK}
          strokeWidth={0.5}
        />
        {/* Hull, deck line, the owner's band, a brass strake. */}
        <path d={hull} fill={HUD.woodDark} stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />
        <path d={`M-31 ${deck - 0.6} Q0 ${deck + 4} 31 ${deck - 0.8}`} fill="none" stroke={colour} strokeWidth={2.6} />
        <path d={`M-29 ${deck + 2.6} Q0 ${deck + 6.4} 28 ${deck + 2}`} fill="none" stroke={HUD.brass} strokeWidth={0.6} />
        <path d={`M-31 ${deck - 2.6} Q0 ${deck + 1.6} 32 ${deck - 2.8}`} fill="none" stroke={HUD.woodShine} strokeWidth={0.9} />
        {/* Stern windows and a carved figurehead. */}
        {[0, 1, 2].map(i => <rect key={i} x={-30.4} y={deck - 1.6 + i * 2.2} width={1.6} height={1.3} style={{ fill: SCENE.window }} />)}
        <path d={`M31.6 ${deck - 3.6} q2.4 0.4 2 2.6 q-1.4 -0.4 -2 -0.4`} fill={HUD.brassBright} stroke={INK} strokeWidth={0.3} />
        {indiaman &&
          [-20, -12, -4, 4, 12, 20].map(gx => <rect key={gx} x={gx} y={deck + 1.6} width={2.6} height={2} fill={INK} />)}
        {/* Copper sheathing at the waterline. */}
        <path d={`M-24 -0.6 L22 -0.6`} stroke={HUD.coin} strokeWidth={1.2} opacity={0.8} />
        {/* Ensign at the stern. */}
        <line x1={-31} y1={deck - 3.4} x2={-35} y2={deck - 12} stroke={INK} strokeWidth={0.5} />
        <path className="tr-ps-anim tr-ps-flutter" d={`M-35 ${deck - 12} l-6 0.8 l0.4 3.6 l6 -0.8 Z`} fill={colour} stroke={INK} strokeWidth={0.4} />
        {lead && <circle cx={-26} cy={deck - 5.6} r={1.3} fill={SCENE.glow} stroke={INK} strokeWidth={0.3} />}
      </g>
      {/* Water lapping along her side. */}
      <path className="tr-ps-anim tr-ps-lap" d="M-30 1.4 q5 -1.4 10 0 t10 0 t10 0 t10 0 t10 0 t10 0" fill="none" stroke={HUD.seaFoam} strokeWidth={0.9} opacity={0.75} />
    </g>
  );
}

/**
 * A rival's ship tied up at the same quay: public information, drawn smaller and plainer than the
 * viewer's own so they never read as hers. Bare masts and yards, no canvas, no rigging, no brass; her
 * captain's colour on the hull band and a pennant at the main. `y` is her waterline, facing the quay
 * (right) like the viewer's ships; `roads` draws her anchored out in the roads, without the bob.
 */
export function RivalShip({ x, y, s = 0.55, colour, roads = false }: { x: number; y: number; s?: number; colour: string; roads?: boolean }) {
  const masts = [-13, 1, 14];
  const hull = 'M-28 -11 Q0 -7.4 29 -11.4 Q26 -2.4 19 0 L-21 0 Q-27 -2.4 -28 -11 Z';
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} opacity={roads ? 0.82 : 0.94}>
      <g opacity={0.18} transform="scale(1 -0.5)">
        <path d={hull} fill={HUD.woodDark} />
      </g>
      <g className={roads ? undefined : 'tr-ps-anim tr-ps-bob'}>
        {masts.map((mx, i) => {
          const h = i === 1 ? 46 : 40;
          return (
            <g key={mx}>
              <line x1={mx} y1={-9} x2={mx} y2={-9 - h} style={{ stroke: 'var(--tr-ps-spar)' }} strokeWidth={1.6} strokeLinecap="round" />
              {[0.3, 0.55, 0.8].map(t => (
                <line key={t} x1={mx - 7 * (1.1 - t * 0.5)} y1={-9 - h * t} x2={mx + 7 * (1.1 - t * 0.5)} y2={-9 - h * t} style={{ stroke: 'var(--tr-ps-spar)' }} strokeWidth={1} strokeLinecap="round" />
              ))}
            </g>
          );
        })}
        <path d={`M1 -55 l11 1.8 l-11 1.8 Z`} fill={colour} stroke={INK} strokeWidth={0.6} />
        <line x1={28} y1={-11} x2={40} y2={-17} style={{ stroke: 'var(--tr-ps-spar)' }} strokeWidth={1.4} strokeLinecap="round" />
        <path d={hull} fill={mix(HUD.woodDark, HUD.woodEdge, 60)} stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
        <path d="M-27 -8.4 Q0 -4.8 28 -8.8" fill="none" stroke={colour} strokeWidth={3} />
        <path className="tr-ps-rim" d="M-27.6 -11.4 Q0 -7.8 28.6 -11.8" fill="none" stroke={HUD.sail} strokeWidth={0.9} strokeOpacity={0.5} />
      </g>
    </g>
  );
}

/**
 * The harbour master: a stout man in a navy coat with brass buttons and a peaked cap, ledger under
 * one arm and a hand raised in greeting. About 40 units tall, standing on (x, y), facing left.
 */
export function HarbourMaster({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={0.4} rx={9} ry={1.8} fill={HUD.shadowAmbient} />
      <g className="tr-ps-anim tr-ps-breathe">
        {/* Boots and trousers. */}
        <path d="M-5 -1 h4 v-9 h-3.4 Z M1 -1 h4 l-0.6 -9 h-3.4 Z" fill={mix(HUD.woodEdge, HUD.seaDeep, 70)} stroke={INK} strokeWidth={0.5} />
        <path d="M-6 0 q0 -2 2.4 -2 h2.6 v2 Z M0.6 0 v-2 h2.8 q2.4 0 2.4 2 Z" fill={INK} />
        {/* The coat: long, double-breasted, flared at the skirt. */}
        <path
          d="M-8 -9 Q-9 -20 -6 -27 Q0 -30 6 -27 Q9 -20 8 -9 Q0 -7.4 -8 -9 Z"
          style={{ fill: SCENE.coat }}
          stroke={INK}
          strokeWidth={0.6}
        />
        <path d="M-5.5 -26 Q-6.6 -19 -5.4 -10" fill="none" style={{ stroke: SCENE.coatLight }} strokeWidth={1.2} opacity={0.7} />
        <path d="M0 -27 V-9" stroke={INK} strokeWidth={0.4} />
        {[-24, -20, -16, -12].map(by => (
          <g key={by}>
            <circle cx={-1.8} cy={by} r={0.75} fill={HUD.brassBright} stroke={INK} strokeWidth={0.25} />
            <circle cx={1.8} cy={by} r={0.75} fill={HUD.brassBright} stroke={INK} strokeWidth={0.25} />
          </g>
        ))}
        {/* Ledger under the near arm. */}
        <g transform="rotate(-8 6 -16)">
          <rect x={3.6} y={-20} width={6.4} height={8} rx={0.8} fill={HUD.seal} stroke={INK} strokeWidth={0.5} />
          <path d="M4.4 -19.2 h5 v6.4" fill="none" stroke={HUD.sail} strokeWidth={0.6} />
        </g>
        <path d="M6 -26 Q9.6 -21 8.4 -15" fill="none" style={{ stroke: SCENE.coat }} strokeWidth={3} strokeLinecap="round" />
        {/* The far arm raised in greeting. */}
        <g className="tr-ps-anim tr-ps-wave">
          <path d="M-5.6 -25.6 Q-10 -28 -11.4 -33.6" fill="none" style={{ stroke: SCENE.coat }} strokeWidth={3} strokeLinecap="round" />
          <circle cx={-11.6} cy={-35} r={1.7} style={{ fill: SCENE.skin }} stroke={INK} strokeWidth={0.45} />
        </g>
        {/* Cravat, head, whiskers. */}
        <path d="M-2 -27.5 L0 -24.5 L2 -27.5 Z" fill={HUD.sail} stroke={INK} strokeWidth={0.4} />
        <circle cx={0} cy={-31.6} r={4.6} style={{ fill: SCENE.skin }} stroke={INK} strokeWidth={0.55} />
        <path d="M-4.4 -30.4 q-0.4 3.4 2.6 4 M4.4 -30.4 q0.4 3.4 -2.6 4" fill={HUD.sailShade} stroke={INK} strokeWidth={0.4} />
        <path d="M-2.2 -29.6 q2.2 1.6 4.4 0" fill="none" stroke={INK} strokeWidth={0.6} strokeLinecap="round" />
        <circle cx={-1.6} cy={-32.2} r={0.5} fill={INK} />
        <circle cx={1.6} cy={-32.2} r={0.5} fill={INK} />
        <circle cx={-2.8} cy={-30.6} r={0.9} fill={HUD.seal} opacity={0.25} />
        <circle cx={2.8} cy={-30.6} r={0.9} fill={HUD.seal} opacity={0.25} />
        {/* Peaked cap with a brass badge. */}
        <path d="M-5 -34.6 Q-5 -39 0 -39.2 Q5 -39 5 -34.6 Z" style={{ fill: SCENE.coat }} stroke={INK} strokeWidth={0.5} />
        <path d="M-5.6 -34.6 H4.6 Q3 -33.2 -6.4 -33.6 Z" fill={INK} />
        <circle cx={0} cy={-36.6} r={0.9} fill={HUD.brassBright} stroke={INK} strokeWidth={0.25} />
      </g>
    </g>
  );
}

/** A gull standing on (x, y), with a head that turns now and then. */
export function Gull({ x, y, flip = false }: { x: number; y: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      <path d="M-1 0 v-2 M1 0 v-2" stroke={HUD.coinDark} strokeWidth={0.5} />
      <path d="M-4.2 -3.6 Q-1 -6.4 2.6 -4.8 Q3.4 -2.2 0 -2 Q-3 -1.8 -4.2 -3.6 Z" fill={HUD.sail} stroke={INK} strokeWidth={0.4} />
      <path d="M-4.4 -3.8 Q-1.8 -5.2 1 -4.4 L-1.6 -3.2 Z" fill={HUD.sailShade} stroke={INK} strokeWidth={0.3} />
      <g className="tr-ps-anim tr-ps-peck">
        <circle cx={2.4} cy={-5.6} r={1.3} fill={HUD.sail} stroke={INK} strokeWidth={0.35} />
        <path d="M3.6 -5.8 l1.6 0.4 l-1.6 0.4 Z" fill={HUD.coin} />
        <circle cx={2.8} cy={-5.9} r={0.25} fill={INK} />
      </g>
    </g>
  );
}

/** The quay cat, curled asleep, tail twitching. Rope-coloured tabby. */
export function Cat({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <ellipse cx={0} cy={0.2} rx={4.6} ry={0.9} fill={HUD.shadowAmbient} />
      <path d="M-4 0 Q-4.6 -3.6 -0.6 -4 Q3.4 -4.2 4 -1.2 Q4.2 0 3 0 Z" fill={HUD.rope} stroke={INK} strokeWidth={0.4} />
      <path d="M-1.6 -3.8 q0.4 1.4 0 2.6 M0.4 -4 q0.4 1.4 0 2.8" fill="none" stroke={HUD.ropeDark} strokeWidth={0.5} />
      <circle cx={3.4} cy={-1.8} r={1.6} fill={HUD.rope} stroke={INK} strokeWidth={0.4} />
      <path d="M2.6 -3 l0.4 -1.3 l0.8 1 M3.8 -3.2 l0.7 -1.1 l0.5 1.2" fill={HUD.rope} stroke={INK} strokeWidth={0.35} strokeLinejoin="round" />
      <path d="M3 -1.7 q0.4 0.3 0.8 0 M4 -1.7 q0.3 0.3 0.6 0" fill="none" stroke={INK} strokeWidth={0.3} />
      <path className="tr-ps-anim tr-ps-tail" d="M-4 -0.4 q-2.6 0.4 -2.4 -2.2" fill="none" stroke={HUD.rope} strokeWidth={1.1} strokeLinecap="round" />
    </g>
  );
}

/** An iron bollard with a turn of rope. */
export function Bollard({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-2 0 v-3.6 q0 -1.2 2 -1.2 q2 0 2 1.2 v3.6 Z" fill={HUD.woodEdge} />
      <ellipse cx={0} cy={-4.6} rx={2.6} ry={0.9} fill={mix(HUD.woodEdge, HUD.sail, 70)} />
      <path d="M-2.1 -2.2 q2.1 1 4.2 0" fill="none" stroke={HUD.rope} strokeWidth={0.9} />
    </g>
  );
}

/** A quay lamp on an iron post; it is lit by lantern light in dark mode (the glow token). */
export function Lamp({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx={0} cy={-21} r={6} className="tr-ps-halo" style={{ fill: SCENE.glow }} />
      <path d="M-0.5 0 V-18 M0.5 0 V-18" stroke={HUD.woodEdge} strokeWidth={0.8} />
      <path d="M-2 0 h4 l-0.8 -1.6 h-2.4 Z" fill={HUD.woodEdge} />
      <path d="M-2 -18 h4 l-0.6 -4.4 h-2.8 Z" style={{ fill: SCENE.window }} stroke={HUD.woodEdge} strokeWidth={0.5} />
      <path d="M-2.4 -22.4 h4.8 l-2.4 -1.8 Z" fill={HUD.woodEdge} />
    </g>
  );
}

/** A coconut palm, leaning; `lean` in degrees. Standing on (x, y), about 30*s tall. */
export function Palm({ x, y, s = 1, lean = -8, fill = HUD.jungle }: { x: number; y: number; s?: number; lean?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s}) rotate(${lean})`}>
      <path d="M-1.2 0 Q-2 -14 0.6 -28 L2 -28 Q0.4 -14 1.4 0 Z" fill={HUD.wood} stroke={INK} strokeWidth={0.4} />
      {[-24, -18, -12, -6].map(ry => (
        <path key={ry} d={`M-1.4 ${ry} q1.4 0.8 2.8 0`} fill="none" stroke={INK} strokeWidth={0.3} opacity={0.6} />
      ))}
      <g className="tr-ps-anim tr-ps-sway" style={{ transformOrigin: '1.3px -28px' }}>
        {[
          'M1.3 -28 Q-6 -33 -13 -27 Q-6 -30 1.3 -27',
          'M1.3 -28 Q-3 -37 -10 -37 Q-3 -34 1.3 -27',
          'M1.3 -28 Q6 -37 13 -35 Q6 -33 1.3 -27',
          'M1.3 -28 Q9 -31 15 -24 Q8 -28 1.3 -27',
          'M1.3 -28 Q2 -36 1 -40 Q4 -35 1.3 -27',
        ].map((d, i) => (
          <path key={i} d={d} style={{ fill }} stroke={INK} strokeWidth={0.4} strokeLinejoin="round" />
        ))}
        <circle cx={0.4} cy={-26.8} r={1.1} fill={HUD.wood} stroke={INK} strokeWidth={0.3} />
        <circle cx={2.2} cy={-26.6} r={1.1} fill={HUD.wood} stroke={INK} strokeWidth={0.3} />
      </g>
    </g>
  );
}

/** A conifer, for the temperate Americas. */
export function Pine({ x, y, s = 1, fill = HUD.jungleDark }: { x: number; y: number; s?: number; fill?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-0.8 0 h1.6 v-5 h-1.6 Z" fill={HUD.woodDark} />
      <path d="M0 -26 L6 -14 L3 -14 L8 -5 L-8 -5 L-3 -14 L-6 -14 Z" style={{ fill }} stroke={INK} strokeWidth={0.4} strokeLinejoin="round" />
      <path d="M0 -26 L-6 -14 L-3 -14 L-8 -5 L-2 -5 Z" fill={HUD.sail} opacity={0.12} />
    </g>
  );
}

/** A eucalyptus: pale trunk, loose drooping crown. */
export function GumTree({ x, y, s = 1, fill }: { x: number; y: number; s?: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-1.4 0 Q-1 -10 -3 -18 M-1 -9 Q2 -14 5 -20 M-1.6 -14 Q-6 -18 -9 -20" fill="none" stroke={HUD.sail} strokeWidth={2} strokeLinecap="round" />
      <path d="M-1.4 0 Q-1 -10 -3 -18" fill="none" stroke={INK} strokeWidth={0.4} opacity={0.5} />
      <g className="tr-ps-anim tr-ps-sway" style={{ transformOrigin: '0px -18px' }}>
        <path d="M-14 -20 q-1 -6 5 -8 q2 -6 9 -4 q6 -4 10 2 q6 1 4 7 q-3 4 -8 2 q-4 4 -9 1 q-6 3 -11 0 Z" style={{ fill }} stroke={INK} strokeWidth={0.4} />
        <path d="M-10 -26 q4 -3 8 -1 M2 -28 q4 -2 7 1" fill="none" stroke={HUD.sail} strokeOpacity={0.25} strokeWidth={1} />
      </g>
    </g>
  );
}
