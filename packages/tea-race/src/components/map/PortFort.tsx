import { KIT, SEA } from './tokens';

/**
 * A port as a small harbour fort: a bastion wall with crenels, a round tower, a quay, and a pennant
 * that flutters. Drawn about its own origin (the port's point); the caller scales it by `lift`.
 * The pennant flies west of the pole, clear of a ship berthed at the north-east of the quay.
 *
 *   home      the larger keep with two towers and the house flag (seal red)
 *   contract  a commission names it: brass pennant and a slow brass glow under the walls
 *   plain     a pale pennant
 */
export default function PortFort({
  kind,
  hovered,
  animate,
  phase,
}: {
  kind: 'home' | 'contract' | 'plain';
  hovered: boolean;
  animate: boolean;
  /** Seconds of animation delay, so the pennants of a coast do not flutter in step. */
  phase: number;
}) {
  const flag = kind === 'home' ? KIT.seal : kind === 'contract' ? KIT.brassBright : SEA.foam;
  const big = kind === 'home';
  const s = (big ? 1.2 : 1) * (hovered ? 1.25 : 1);
  return (
    <g transform={`scale(${s})`}>
      {kind === 'contract' && (
        <circle r={10} fill="none" stroke={KIT.brassBright} strokeWidth={2.2} className={animate ? 'tr-map-pulse tr-map-anim' : undefined} opacity={0.7} />
      )}
      {/* The quay, a stone apron in the water. */}
      <ellipse cx={0} cy={3.2} rx={8.5} ry={2.6} fill={KIT.woodDark} opacity={0.45} />
      {/* The curtain wall with crenels. */}
      <path
        d="M-6.5 3 L-6.5 -2.5 L-5 -2.5 L-5 -4 L-3.4 -4 L-3.4 -2.5 L-1.4 -2.5 L-1.4 -4 L0.4 -4 L0.4 -2.5 L2.4 -2.5 L2.4 -4 L4 -4 L4 -2.5 L6.5 -2.5 L6.5 3 Z"
        fill={KIT.rope}
        stroke={KIT.woodDark}
        strokeWidth={0.8}
        strokeLinejoin="round"
      />
      {/* Gate. */}
      <path d="M-1.2 3 L-1.2 0.6 Q0 -0.8 1.2 0.6 L1.2 3 Z" fill={KIT.woodDark} />
      {/* Tower, and a second one on the home port's keep. */}
      <rect x={-6.8} y={-8} width={4.2} height={8} fill={KIT.rope} stroke={KIT.woodDark} strokeWidth={0.8} />
      <path d="M-7.4 -8 L-2 -8 L-4.7 -11 Z" fill={KIT.seal} stroke={KIT.woodDark} strokeWidth={0.6} strokeLinejoin="round" />
      {big && (
        <>
          <rect x={3} y={-7} width={4} height={7} fill={KIT.rope} stroke={KIT.woodDark} strokeWidth={0.8} />
          <path d="M2.4 -7 L7.6 -7 L5 -9.8 Z" fill={KIT.seal} stroke={KIT.woodDark} strokeWidth={0.6} strokeLinejoin="round" />
        </>
      )}
      {/* Flagpole and pennant. */}
      <line x1={-4.7} y1={-11} x2={-4.7} y2={-20} stroke={KIT.woodDark} strokeWidth={0.9} />
      <g transform="translate(-4.7 -20)">
        <path
          d={big ? 'M0 0 L-11 1.4 L-9 3.2 L-11 5 L0 5.4 Z' : 'M0 0 L-10 2.2 L0 4.4 Z'}
          fill={flag}
          stroke={KIT.woodDark}
          strokeWidth={0.5}
          strokeLinejoin="round"
          className={animate ? 'tr-map-flutter tr-map-anim' : undefined}
          style={animate ? { animationDelay: `${-phase}s` } : undefined}
        />
      </g>
    </g>
  );
}
