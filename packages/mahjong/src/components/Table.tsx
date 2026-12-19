/**
 * The pieces of the table: an opponent's seat, a pond of discards, the compass in the middle and a
 * row of declared sets.
 */
import type { CSSProperties } from 'react';
import Tile from './Tile';
import { FELT, FONT, TILE } from '../theme';
import { seatWind, type GameState, type Meld } from '../sim/state';
import { WIND_NAMES, kindOf } from '../sim/tiles';

const WIND_CHARS = ['東', '南', '西', '北'];

export function WindBadge({ wind, dealer, size = 22 }: { wind: number; dealer?: boolean; size?: number }) {
  return (
    <span
      title={`${WIND_NAMES[wind]} seat${dealer ? ' (dealer)' : ''}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        borderRadius: 6,
        background: dealer ? FELT.glow : FELT.chip,
        color: dealer ? TILE.ink : FELT.text,
        fontFamily: FONT.cjk,
        fontWeight: 700,
        fontSize: size * 0.62,
        flex: 'none',
      }}
    >
      {WIND_CHARS[wind]}
    </span>
  );
}

export function MeldRow({ melds, w, showIndex, seatOf }: { melds: Meld[]; w: number; showIndex: boolean; seatOf?: number }) {
  if (!melds.length) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: Math.max(4, w * 0.25), alignItems: 'flex-end' }}>
      {melds.map((m, i) => (
        <div key={i} data-testid={seatOf === 0 ? 'my-meld' : undefined} title={meldTitle(m)} style={{ display: 'flex', gap: 1, alignItems: 'flex-end' }}>
          {m.tiles.map((t, j) => {
            // A concealed kong shows its two end tiles face down, as at a real table.
            const down = m.concealed && m.type === 'kong' && (j === 0 || j === 3);
            return <Tile key={t} kind={kindOf(t)} w={w} faceDown={down} showIndex={showIndex} sideways={!down && m.claimed === t} />;
          })}
        </div>
      ))}
    </div>
  );
}

function meldTitle(m: Meld): string {
  const what = m.type === 'chow' ? 'Chow (a run)' : m.type === 'pung' ? 'Pung (three of a kind)' : m.concealed ? 'Concealed kong (four of a kind)' : 'Kong (four of a kind)';
  return m.claimed !== null ? `${what}, made with a claimed discard (the tile turned sideways)` : what;
}

export function BonusRow({ tiles, w }: { tiles: number[]; w: number }) {
  if (!tiles.length) return null;
  return (
    <div style={{ display: 'flex', gap: 1 }} title="Flowers and seasons set aside">
      {tiles.map(t => (
        <Tile key={t} kind={kindOf(t)} w={w} showIndex />
      ))}
    </div>
  );
}

export function SeatPanel({
  s,
  seat,
  compact,
  showIndex,
  style,
  className,
}: {
  s: GameState;
  seat: number;
  compact: boolean;
  showIndex: boolean;
  style?: CSSProperties;
  className?: string;
}) {
  const p = s.players[seat];
  const wind = seatWind(s, seat);
  const active = (s.phase === 'discard' && s.turn === seat) || (s.phase === 'claim' && s.claims[seat] === null);
  const backs = p.hand.length;
  return (
    <div
      className={[className, active ? 'mj-pulse' : ''].filter(Boolean).join(' ')}
      data-testid={`seat-${seat}`}
      style={{
        background: FELT.chip,
        border: `1px solid ${active ? FELT.glow : FELT.line}`,
        borderRadius: 12,
        padding: compact ? '6px 7px' : '8px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        minWidth: 0,
        ...style,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
        <WindBadge wind={wind} dealer={wind === 0} size={compact ? 20 : 24} />
        <span style={{ fontWeight: 700, color: FELT.text, fontSize: compact ? '0.8rem' : '0.92rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name}</span>
        {!compact && <span style={{ marginLeft: 'auto', color: FELT.soft, fontSize: '0.8rem', fontVariantNumeric: 'tabular-nums' }}>{p.score}</span>}
      </div>
      {compact ? (
        <div style={{ color: FELT.soft, fontSize: '0.72rem', lineHeight: 1.35 }}>
          <span style={{ fontVariantNumeric: 'tabular-nums', color: FELT.text }}>{p.score}</span> · {backs} tiles
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 1 }} aria-label={`${backs} concealed tiles`}>
          {Array.from({ length: backs }, (_, i) => (
            <Tile key={i} kind={null} faceDown w={15} />
          ))}
        </div>
      )}
      <MeldRow melds={p.melds} w={compact ? 15 : 22} showIndex={showIndex && !compact} />
      <BonusRow tiles={p.bonus} w={compact ? 13 : 18} />
    </div>
  );
}

export function Pond({ s, seat, w, showIndex, className }: { s: GameState; seat: number; w: number; showIndex: boolean; className?: string }) {
  const p = s.players[seat];
  const latest = s.lastDiscard && s.lastDiscard.seat === seat ? s.lastDiscard.tile : null;
  return (
    <div className={`mj-pond ${className ?? ''}`} data-testid={`pond-${seat}`} aria-label={`${p.name}'s discards`} style={{ maxWidth: w * 6 + 12, minHeight: w * 1.35 }}>
      {p.discards.map(t => (
        <Tile key={t} kind={kindOf(t)} w={w} showIndex={showIndex} latest={t === latest} enter={t === latest ? 'drop' : undefined} />
      ))}
    </div>
  );
}

export function Compass({ s, size }: { s: GameState; size: number }) {
  const positions: Record<number, CSSProperties> = {
    0: { bottom: 4, left: '50%', transform: 'translateX(-50%)' },
    1: { right: 4, top: '50%', transform: 'translateY(-50%)' },
    2: { top: 4, left: '50%', transform: 'translateX(-50%)' },
    3: { left: 4, top: '50%', transform: 'translateY(-50%)' },
  };
  const whose = s.phase === 'discard' ? s.turn : s.phase === 'claim' && s.lastDiscard ? s.lastDiscard.seat : -1;
  return (
    <div
      className="mj-compass"
      data-testid="compass"
      style={{
        position: 'relative',
        width: size,
        height: size,
        borderRadius: 16,
        color: FELT.text,
        flex: 'none',
      }}
    >
      {[0, 1, 2, 3].map(seat => {
        const lit = seat === whose;
        return (
          <span
            key={seat}
            style={{
              position: 'absolute',
              ...positions[seat],
              fontFamily: FONT.cjk,
              fontWeight: 700,
              fontSize: size * 0.15,
              color: lit ? FELT.glow : FELT.soft,
              textShadow: lit ? '0 0 8px var(--felt-glow)' : 'none',
            }}
            title={`${s.players[seat].name}: ${WIND_NAMES[seatWind(s, seat)]}`}
          >
            {WIND_CHARS[seatWind(s, seat)]}
          </span>
        );
      })}
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <span style={{ fontSize: size * 0.085, letterSpacing: '0.08em', textTransform: 'uppercase', color: FELT.soft }}>Round</span>
        <span style={{ fontFamily: FONT.cjk, fontSize: size * 0.24, fontWeight: 700, lineHeight: 1 }} title={`${WIND_NAMES[s.roundWind]} round`}>
          {WIND_CHARS[s.roundWind]}
        </span>
        <span data-testid="wall-count" style={{ fontSize: size * 0.09, color: FELT.soft, fontVariantNumeric: 'tabular-nums' }}>
          {s.wall.length} in wall
        </span>
      </div>
    </div>
  );
}
