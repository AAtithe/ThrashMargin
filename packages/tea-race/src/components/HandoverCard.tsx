import { FONT, HUD, UI, money } from '../theme';
import { Button, CARD_CLASS, captainInk, cardInk } from './ui';
import type { Captain, GameState } from '../sim/types';
import { CaptainBanner, ShipProfile } from './Art';

/**
 * Hotseat pause between two human captains.
 *
 * This is a pause, not a screen — everything in this game is public information, so there is
 * nothing to hide from the next player. What it prevents is the far more common hotseat mistake:
 * taking a turn without noticing the device has changed hands.
 */
export default function HandoverCard({
  state,
  next,
  onReady,
}: {
  state: GameState;
  next: Captain;
  onReady: () => void;
}) {
  const ships = state.ships.filter(s => s.ownerId === next.id);
  const atSea = ships.filter(s => !s.location).length;

  return (
    <div style={backdrop}>
      <div
        className={`${CARD_CLASS} tr-card-enter`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tr-handover-title"
        style={card}
      >
        {/* The next captain's colour as a band along the card's head: identity, never text. */}
        <span aria-hidden="true" style={{ ...band, background: next.colour }} />
        <div style={scene}>
          <CaptainBanner colour={next.colour} size={58} />
          <ShipProfile shipClass={ships[0]?.shipClass} colour={next.colour} width={120} />
        </div>
        <span style={eyebrow}>Round {state.round} · the watch changes</span>
        <h2 id="tr-handover-title" style={{ ...title, color: captainInk(next.colour) }}>
          Pass to {next.name}
        </h2>
        <p style={body}>
          {money(next.cash)} in hand, {next.shares} share{next.shares === 1 ? '' : 's'},{' '}
          {ships.length} ship{ships.length === 1 ? '' : 's'}
          {atSea > 0 && ` (${atSea} at sea)`}.
        </p>
        <Button tone="primary" onClick={onReady} style={{ alignSelf: 'stretch', fontSize: '0.95rem', padding: '0.6rem 1rem', minHeight: 44 }}>
          I'm {next.name}: take the wheel
        </Button>
      </div>
    </div>
  );
}

const backdrop: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: UI.cover,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: '1.5rem',
  zIndex: 40,
};

const card: React.CSSProperties = {
  ...cardInk,
  position: 'relative',
  overflow: 'hidden',
  padding: '1.7rem 1.8rem 1.5rem',
  maxWidth: 460,
  width: '100%',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.7rem',
  boxSizing: 'border-box',
  boxShadow: `inset 0 1px 0 var(--tr-specular-soft), inset 0 0 0 5px ${HUD.card}, inset 0 0 0 6px ${HUD.hairlineSoft}, 0 2px 3px ${HUD.shadowContact}, 0 28px 60px -16px ${HUD.shadowAmbient}`,
};

const band: React.CSSProperties = {
  position: 'absolute',
  top: 0,
  left: 22,
  right: 22,
  height: 5,
  borderRadius: '0 0 4px 4px',
  boxShadow: `0 1px 0 ${HUD.woodEdge}`,
};

/** The banner and the lead ship side by side, on a sunk well like a painted plate. */
const scene: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: '0.9rem',
  padding: '0.7rem 0.9rem 0.5rem',
  borderRadius: 10,
  background: `linear-gradient(180deg, ${HUD.sky}, ${HUD.skyHigh})`,
  boxShadow: `inset 0 1px 3px ${HUD.shadowContact}, inset 0 0 0 1px ${HUD.hairlineSoft}`,
};

const eyebrow: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.64rem',
  fontWeight: 600,
  letterSpacing: '0.14em',
  textTransform: 'uppercase',
  color: HUD.hudAccent,
};

const title: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '1.8rem',
  fontWeight: 600,
  margin: 0,
  lineHeight: 1.1,
};

const body: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.9rem',
  color: HUD.hudTextSoft,
  margin: 0,
  fontVariantNumeric: 'tabular-nums lining-nums',
};
