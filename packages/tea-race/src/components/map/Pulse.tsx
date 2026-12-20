import { KIT, MARK, SEA } from './tokens';
import { Swords } from './glyphs';

/**
 * A short burst at a port while a rival's turn replays, so the chart shows the action an RTS player
 * expects to see: a ring and a splash when a ship comes in, coins when she sells, crates going up
 * when she loads, a flash for a storm and crossed swords for pirates.
 *
 * Drawn standing on the port's point and scaled by the caller. With motion on it plays once (about
 * a second, scaled by the Motion pace). With Motion off or reduced motion the CSS animations stop
 * and the elements rest in their base state: a still ring and the kind's mark, held briefly by the
 * caller and then removed, so the information is never lost with the movement.
 */
export type PulseKind = 'sale' | 'load' | 'storm' | 'pirate' | 'arrive';

export interface PulseSpec {
  portId: string;
  kind: PulseKind;
  colour?: string;
  nonce: number;
}

const KIND_COLOUR: Record<PulseKind, string> = {
  sale: KIT.gain,
  load: KIT.brassBright,
  storm: MARK.storm,
  pirate: MARK.pirate,
  arrive: SEA.foam,
};

export default function Pulse({ kind, colour }: { kind: PulseKind; colour?: string }) {
  const ring = colour ?? KIT_RING[kind];
  return (
    <g pointerEvents="none" className="tr-map-pulsefx">
      <circle r={13} fill="none" stroke={ring} strokeWidth={2.4} className="tr-map-pring tr-map-anim" />
      <circle r={13} fill="none" stroke={KIND_COLOUR[kind]} strokeWidth={1.2} className="tr-map-pring tr-map-anim" style={{ animationDelay: '140ms' }} />
      {kind === 'arrive' && (
        <>
          <ellipse cx={0} cy={2} rx={12} ry={3.6} fill="none" stroke={SEA.foam} strokeWidth={1.3} className="tr-map-splash tr-map-anim" />
          <ellipse cx={0} cy={2} rx={7} ry={2.2} fill="none" stroke={SEA.foam} strokeWidth={1} className="tr-map-splash tr-map-anim" style={{ animationDelay: '120ms' }} />
        </>
      )}
      {kind === 'sale' &&
        [-1, -0.45, 0.1, 0.6, 1].map((k, i) => (
          <g
            key={i}
            className="tr-map-coin tr-map-anim"
            style={{
              ['--tr-cx' as string]: `${(k * 15).toFixed(1)}px`,
              ['--tr-cy' as string]: `${-18 - (i % 2) * 7}px`,
              animationDelay: `${i * 45}ms`,
            }}
          >
            <circle cx={0} cy={-6} r={3.2} fill={KIT.brassBright} stroke={KIT.woodDark} strokeWidth={0.6} />
            <path d="M-1.2 -6 h2.4" stroke={KIT.woodDark} strokeWidth={0.5} />
          </g>
        ))}
      {kind === 'load' &&
        [-7, 0, 7].map((cx, i) => (
          <g key={i} className="tr-map-crate tr-map-anim" style={{ animationDelay: `${i * 90}ms` }}>
            <rect x={cx - 3} y={-14} width={6} height={5} rx={0.6} fill={KIT.rope} stroke={KIT.woodDark} strokeWidth={0.6} />
            <path d={`M${cx - 3} -11.5 h6`} stroke={KIT.woodDark} strokeWidth={0.4} />
          </g>
        ))}
      {kind === 'storm' && (
        <g className="tr-map-ppop tr-map-anim">
          <path d="M2 -22 L-3 -13 L1 -13 L-3 -4" fill="none" stroke={MARK.stormInk} strokeWidth={3.4} strokeLinejoin="round" strokeLinecap="round" />
          <path d="M2 -22 L-3 -13 L1 -13 L-3 -4" fill="none" stroke={MARK.lightning} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
        </g>
      )}
      {kind === 'pirate' && (
        <g className="tr-map-ppop tr-map-anim">
          <circle cx={0} cy={-16} r={7.4} fill={MARK.pirate} stroke={MARK.pirateBone} strokeWidth={0.6} />
          <g transform="translate(0 -16)">
            <Swords size={10} colour={MARK.pirateBone} />
          </g>
        </g>
      )}
    </g>
  );
}

const KIT_RING: Record<PulseKind, string> = {
  sale: KIT.brassBright,
  load: KIT.brass,
  storm: MARK.rivalRing,
  pirate: KIT.loss,
  arrive: MARK.rivalRing,
};
