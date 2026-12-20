/**
 * A mahjong tile, drawn in SVG: an ivory face on a jade back, seen slightly from above so its
 * thickness shows. Every face is drawn here (no images, no fonts beyond the system's CJK serif for
 * the characters), so tiles stay sharp at any size and follow light and dark mode through the
 * --tile-* variables.
 *
 * The small index in the corner (a number or a letter) is a learner's aid: real tiles do not carry
 * it, and the Learn page and table both let you turn it off.
 */
import type { CSSProperties, ReactElement } from 'react';
import { FONT, TILE } from '../theme';
import { isBonus, isDragon, isWind, kindIndexLabel, kindName, rankOf, suitIndex, type Kind } from '../sim/tiles';

const VW = 64;
const VH = 86;
const CX = 32;
const CY = 38.5;

/** Gradients shared by every tile. Rendered once, by TileDefs, at the root of the app. */
export function TileDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute', width: 0, height: 0 }} aria-hidden focusable={false}>
      <defs>
        <linearGradient id="mj-face" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" style={{ stopColor: TILE.faceA }} />
          <stop offset="1" style={{ stopColor: TILE.faceB }} />
        </linearGradient>
        <linearGradient id="mj-back" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" style={{ stopColor: TILE.backA }} />
          <stop offset="1" style={{ stopColor: TILE.backB }} />
        </linearGradient>
        <radialGradient id="mj-shine" cx="0.3" cy="0.2" r="0.9">
          <stop offset="0" style={{ stopColor: TILE.shine, stopOpacity: 0.55 }} />
          <stop offset="0.6" style={{ stopColor: TILE.shine, stopOpacity: 0 }} />
        </radialGradient>
      </defs>
    </svg>
  );
}

// ---- Faces -----------------------------------------------------------------------------------

function Dot({ x, y, r, c }: { x: number; y: number; r: number; c: string }) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={c} />
      <circle cx={x} cy={y} r={r * 0.74} fill={TILE.faceA} />
      <circle cx={x} cy={y} r={r * 0.56} fill={c} />
      <circle cx={x} cy={y} r={r * 0.22} fill={TILE.faceA} />
    </g>
  );
}

const DOTS: Record<number, [number, number, string][]> = {
  2: [[32, 22, 'g'], [32, 55, 'b']],
  3: [[18, 19, 'b'], [32, 38.5, 'r'], [46, 58, 'g']],
  4: [[20, 22, 'b'], [44, 22, 'g'], [20, 55, 'g'], [44, 55, 'b']],
  5: [[19, 19, 'b'], [45, 19, 'g'], [32, 38.5, 'r'], [19, 58, 'g'], [45, 58, 'b']],
  6: [[21, 15, 'g'], [43, 15, 'g'], [21, 39, 'r'], [43, 39, 'r'], [21, 60, 'r'], [43, 60, 'r']],
  7: [[18, 13, 'g'], [32, 20, 'g'], [46, 27, 'g'], [22, 45, 'r'], [42, 45, 'r'], [22, 62, 'r'], [42, 62, 'r']],
  8: [[21, 13, 'b'], [43, 13, 'b'], [21, 30, 'b'], [43, 30, 'b'], [21, 47, 'b'], [43, 47, 'b'], [21, 64, 'b'], [43, 64, 'b']],
  9: [[17, 16, 'b'], [32, 16, 'b'], [47, 16, 'b'], [17, 38.5, 'r'], [32, 38.5, 'r'], [47, 38.5, 'r'], [17, 61, 'g'], [32, 61, 'g'], [47, 61, 'g']],
};
const DOT_R: Record<number, number> = { 2: 10, 3: 8.5, 4: 9, 5: 8, 6: 7.8, 7: 6.8, 8: 7, 9: 7 };
const colour = (c: string) => (c === 'r' ? TILE.red : c === 'g' ? TILE.green : TILE.blue);

function DotsFace({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <g>
        <circle cx={CX} cy={CY} r={21} fill={TILE.green} />
        <circle cx={CX} cy={CY} r={18} fill={TILE.faceA} />
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return <circle key={i} cx={CX + Math.cos(a) * 14.5} cy={CY + Math.sin(a) * 14.5} r={2.4} fill={i % 2 ? TILE.blue : TILE.green} />;
        })}
        <circle cx={CX} cy={CY} r={10} fill={TILE.red} />
        <circle cx={CX} cy={CY} r={7} fill={TILE.faceA} />
        <circle cx={CX} cy={CY} r={4.6} fill={TILE.red} />
        <circle cx={CX} cy={CY} r={1.8} fill={TILE.faceA} />
      </g>
    );
  }
  return (
    <g>
      {DOTS[rank].map(([x, y, c], i) => (
        <Dot key={i} x={x} y={y} r={DOT_R[rank]} c={colour(c)} />
      ))}
    </g>
  );
}

function Stick({ x, y, len, c, tilt = 0 }: { x: number; y: number; len: number; c: string; tilt?: number }) {
  const top = y - len / 2;
  return (
    <g transform={tilt ? `rotate(${tilt} ${x} ${y})` : undefined}>
      <rect x={x - 3.6} y={top} width={7.2} height={len} rx={3.4} fill={c} />
      <rect x={x - 1.1} y={top + 2} width={1.6} height={len - 4} rx={0.8} fill={TILE.faceA} opacity={0.55} />
      <rect x={x - 4.4} y={y - 1} width={8.8} height={2} rx={1} fill={c} />
      <rect x={x - 4.4} y={top + 0.6} width={8.8} height={2} rx={1} fill={c} />
      <rect x={x - 4.4} y={top + len - 2.6} width={8.8} height={2} rx={1} fill={c} />
    </g>
  );
}

const STICKS: Record<number, [number, number, number, string, number?][]> = {
  2: [[32, 22, 26, 'g'], [32, 55, 26, 'b']],
  3: [[32, 22, 26, 'b'], [20, 55, 26, 'g'], [44, 55, 26, 'g']],
  4: [[20, 22, 26, 'g'], [44, 22, 26, 'b'], [20, 55, 26, 'b'], [44, 55, 26, 'g']],
  5: [[17, 22, 26, 'g'], [47, 22, 26, 'b'], [32, 38.5, 26, 'r'], [17, 55, 26, 'b'], [47, 55, 26, 'g']],
  6: [[17, 22, 26, 'g'], [32, 22, 26, 'g'], [47, 22, 26, 'g'], [17, 55, 26, 'b'], [32, 55, 26, 'b'], [47, 55, 26, 'b']],
  7: [[32, 14, 17, 'r'], [17, 38, 17, 'g'], [32, 38, 17, 'g'], [47, 38, 17, 'g'], [17, 61, 17, 'b'], [32, 61, 17, 'b'], [47, 61, 17, 'b']],
  8: [[12, 22, 26, 'g'], [26, 22, 26, 'g', 18], [38, 22, 26, 'g', -18], [52, 22, 26, 'g'], [12, 55, 26, 'b'], [26, 55, 26, 'b', -18], [38, 55, 26, 'b', 18], [52, 55, 26, 'b']],
  9: [[17, 15, 18, 'g'], [32, 15, 18, 'r'], [47, 15, 18, 'b'], [17, 38.5, 18, 'g'], [32, 38.5, 18, 'r'], [47, 38.5, 18, 'b'], [17, 62, 18, 'g'], [32, 62, 18, 'r'], [47, 62, 18, 'b']],
};

/** The one of bamboo: traditionally a bird. This one is a little jade sparrow on a branch. */
function Bird() {
  return (
    <g>
      <path d="M10 62 Q32 56 56 64" stroke={TILE.gold} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      <path d="M40 42 Q56 30 58 14 Q50 26 44 30 Q52 18 50 8 Q44 22 38 30 Z" fill={TILE.blue} />
      <path d="M41 40 Q54 34 57 22 Q48 30 42 33 Z" fill={TILE.green} />
      <ellipse cx={30} cy={44} rx={15} ry={11} fill={TILE.green} />
      <path d="M17 46 Q22 56 34 54 Q26 50 22 42 Z" fill={TILE.red} />
      <path d="M28 40 Q38 36 44 44 Q36 46 28 40 Z" fill={TILE.blue} />
      <circle cx={18} cy={33} r={8} fill={TILE.green} />
      <path d="M14 26 Q16 20 22 24 Q18 24 17 28 Z" fill={TILE.red} />
      <circle cx={16} cy={32} r={2.2} fill={TILE.faceA} />
      <circle cx={16} cy={32} r={1.1} fill={TILE.ink} />
      <path d="M10 34 L4 36 L10 37 Z" fill={TILE.gold} />
      <path d="M27 54 L26 61 M33 54 L34 61" stroke={TILE.red} strokeWidth={1.8} strokeLinecap="round" />
    </g>
  );
}

function BambooFace({ rank }: { rank: number }) {
  if (rank === 1) return <Bird />;
  return (
    <g>
      {STICKS[rank].map(([x, y, len, c, tilt], i) => (
        <Stick key={i} x={x} y={y} len={len} c={colour(c)} tilt={tilt} />
      ))}
    </g>
  );
}

const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const WIND_CHARS = ['東', '南', '西', '北'];
const FLOWER_CHARS = ['梅', '蘭', '菊', '竹'];
const SEASON_CHARS = ['春', '夏', '秋', '冬'];

function Glyph({ ch, x = CX, y, size, fill }: { ch: string; x?: number; y: number; size: number; fill: string }) {
  return (
    <text x={x} y={y} fontSize={size} fontFamily={FONT.cjk} fontWeight={700} textAnchor="middle" dominantBaseline="central" fill={fill}>
      {ch}
    </text>
  );
}

function CharacterFace({ rank }: { rank: number }) {
  return (
    <g>
      <Glyph ch={NUMERALS[rank - 1]} y={23} size={26} fill={TILE.ink} />
      <Glyph ch="萬" y={56} size={28} fill={TILE.red} />
    </g>
  );
}

function FlowerFace({ i }: { i: number }) {
  const c = [TILE.pink, TILE.purple, TILE.gold, TILE.green][i];
  return (
    <g>
      <path d="M32 58 Q30 46 33 34" stroke={TILE.green} strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <path d="M31 50 Q22 46 20 52 Q26 54 31 50 Z" fill={TILE.green} />
      {Array.from({ length: 5 }, (_, p) => {
        const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
        return <ellipse key={p} cx={32 + Math.cos(a) * 8} cy={27 + Math.sin(a) * 8} rx={6.4} ry={5} transform={`rotate(${(a * 180) / Math.PI} ${32 + Math.cos(a) * 8} ${27 + Math.sin(a) * 8})`} fill={c} />;
      })}
      <circle cx={32} cy={27} r={4} fill={TILE.gold} />
      <circle cx={32} cy={27} r={1.6} fill={TILE.red} />
      <Glyph ch={FLOWER_CHARS[i]} y={66} size={13} fill={TILE.ink} />
    </g>
  );
}

function SeasonFace({ i }: { i: number }) {
  const c = [TILE.green, TILE.red, TILE.gold, TILE.blue][i];
  return (
    <g>
      <circle cx={CX} cy={34} r={19} fill="none" stroke={c} strokeWidth={1.6} strokeDasharray="3 2.4" />
      <Glyph ch={SEASON_CHARS[i]} y={34} size={26} fill={c} />
      <path d="M14 63 Q23 57 32 63 T50 63" stroke={c} strokeWidth={2} fill="none" strokeLinecap="round" />
    </g>
  );
}

function WhiteDragon() {
  return (
    <g fill="none" stroke={TILE.blue}>
      <rect x={13} y={11} width={38} height={55} rx={3} strokeWidth={3.4} />
      <rect x={18.5} y={16.5} width={27} height={44} rx={1.5} strokeWidth={1.4} />
    </g>
  );
}

function Face({ kind }: { kind: Kind }) {
  if (kind < 27) {
    const r = rankOf(kind);
    const s = suitIndex(kind);
    if (s === 0) return <CharacterFace rank={r} />;
    if (s === 1) return <DotsFace rank={r} />;
    return <BambooFace rank={r} />;
  }
  if (isWind(kind)) return <Glyph ch={WIND_CHARS[kind - 27]} y={CY} size={40} fill={TILE.ink} />;
  if (isDragon(kind)) {
    if (kind === 31) return <Glyph ch="中" y={CY} size={44} fill={TILE.red} />;
    if (kind === 32) return <Glyph ch="發" y={CY} size={40} fill={TILE.green} />;
    return <WhiteDragon />;
  }
  if (kind <= 37) return <FlowerFace i={kind - 34} />;
  return <SeasonFace i={kind - 38} />;
}

function indexColour(kind: Kind): string {
  if (kind < 27) return [TILE.red, TILE.blue, TILE.green][suitIndex(kind)];
  if (isBonus(kind)) return TILE.red;
  return TILE.index;
}

// ---- The tile --------------------------------------------------------------------------------

export interface TileProps {
  kind: Kind | null;
  /** Width in pixels. */
  w?: number;
  faceDown?: boolean;
  showIndex?: boolean;
  selected?: boolean;
  suggested?: boolean;
  latest?: boolean;
  dim?: boolean;
  /** Freshly drawn or dropped: plays the arrival animation once. */
  enter?: 'draw' | 'drop';
  sideways?: boolean;
  onClick?: () => void;
  label?: string;
  testId?: string;
  style?: CSSProperties;
  disabled?: boolean;
}

export function TileArt({ kind, faceDown, showIndex }: { kind: Kind | null; faceDown?: boolean; showIndex?: boolean }): ReactElement {
  return (
    <>
      <ellipse cx={32} cy={84} rx={29} ry={2.2} fill={TILE.shadow} opacity={0.18} />
      <rect x={1} y={7} width={62} height={77} rx={8} fill={TILE.backB} />
      <rect x={1} y={3.5} width={62} height={77} rx={8} fill={faceDown ? TILE.backA : TILE.side} />
      {faceDown ? (
        <>
          <rect x={1} y={0} width={62} height={77} rx={8} fill="url(#mj-back)" stroke={TILE.backRim} strokeWidth={1} />
          <rect x={7} y={6} width={50} height={65} rx={5} fill="none" stroke={TILE.backA} strokeWidth={1.4} opacity={0.9} />
          <path d="M32 22 L44 38.5 L32 55 L20 38.5 Z" fill="none" stroke={TILE.backA} strokeWidth={1.4} />
          <rect x={1} y={0} width={62} height={77} rx={8} fill="url(#mj-shine)" />
        </>
      ) : (
        <>
          <rect x={1} y={0} width={62} height={77} rx={8} fill="url(#mj-face)" stroke={TILE.edge} strokeWidth={1} />
          {kind !== null && <Face kind={kind} />}
          {kind !== null && showIndex && (
            <text x={4.6} y={9.4} fontSize={9} fontWeight={800} fontFamily="system-ui, sans-serif" fill={indexColour(kind)}>
              {kindIndexLabel(kind)}
            </text>
          )}
          <rect x={1} y={0} width={62} height={77} rx={8} fill="url(#mj-shine)" opacity={0.6} />
        </>
      )}
    </>
  );
}

export default function Tile({
  kind,
  w = 44,
  faceDown,
  showIndex = true,
  selected,
  suggested,
  latest,
  dim,
  enter,
  sideways,
  onClick,
  label,
  testId,
  style,
  disabled,
}: TileProps) {
  const h = Math.round((w * VH) / VW);
  const name = label ?? (faceDown || kind === null ? 'A face-down tile' : kindName(kind));
  const cls = [
    'mj-tile',
    selected && 'is-selected',
    suggested && 'is-suggested',
    latest && 'is-latest',
    dim && 'is-dim',
    enter === 'draw' && 'is-new',
    enter === 'drop' && 'is-dropped',
  ]
    .filter(Boolean)
    .join(' ');
  const svg = (
    <svg
      width={sideways ? h : w}
      height={sideways ? w : h}
      viewBox={sideways ? `0 0 ${VH} ${VW}` : `0 0 ${VW} ${VH}`}
      aria-hidden
      focusable={false}
      style={{ display: 'block', overflow: 'visible' }}
    >
      <g transform={sideways ? `translate(${VH} 0) rotate(90)` : undefined}>
        <TileArt kind={kind} faceDown={faceDown} showIndex={showIndex} />
      </g>
    </svg>
  );
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} aria-label={name} aria-pressed={selected ? true : undefined} data-testid={testId} data-kind={kind ?? undefined} style={style} disabled={disabled}>
        {svg}
      </button>
    );
  }
  return (
    <span className={cls} role="img" aria-label={name} data-testid={testId} data-kind={kind ?? undefined} style={style}>
      {svg}
    </span>
  );
}
