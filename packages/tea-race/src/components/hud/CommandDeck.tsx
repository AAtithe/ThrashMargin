/**
 * The command deck along the foot of the game screen, in the RTS shape: the minimap, the selected
 * ship (portrait, class, where she is, her hold as cargo slots), a command card of orders with their
 * hotkeys, and the turn's one primary action at the right.
 *
 * Presentation only. Each command is handed in already wired to the same handler the panels use, and
 * the primary action (the roll and end-turn buttons the guided tour rings) is rendered by the game
 * screen and passed in whole, so its element ids live on exactly one element.
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { FONT, HUD } from '../../theme';
import { SHIP_CLASSES, slotsOf, DEFAULT_SHIP_CLASS } from '../../sim/rules';
import { goodName } from '../../sim/content';
import { positionText } from '../../sim/movement';
import type { Ship } from '../../sim/types';
import { GoodIcon, HUD_ICONS, ShipPortrait, type HudIconName } from './HudArt';

export interface Command {
  /** Element id, prefixed `cmd-` so it never collides with a tour target. */
  id: string;
  label: string;
  /** The command card's icon, drawn above the label. */
  icon?: HudIconName;
  /** Shown as the hotkey badge. */
  hotkey?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Why it is disabled, shown as visible text on the button while it is. */
  reason?: string;
  /** One of the three kept on a phone's single row. */
  phone?: boolean;
}

export interface CommandDeckProps {
  ship: Ship | null;
  colour: string;
  /** Sail points she has this turn, when rolled. */
  points: number | null;
  commands: Command[];
  /** The roll / end-turn controls, rendered by the game screen. */
  primary: ReactNode;
  /** A line under the primary action (awaiting orders, offers lapsing). */
  note?: ReactNode;
  minimap?: ReactNode;
  phone: boolean;
}

export function CommandButton({ cmd, compact }: { cmd: Command; compact?: boolean }) {
  const reasonId = useId();
  const showReason = !!cmd.disabled && !!cmd.reason;
  // The reason sits over the foot of the button but outside it, so the disabled button's dimming
  // does not dim the one line that says why (the kit's disabledReason pattern, fitted to a card).
  return (
    <span style={{ position: 'relative', display: 'flex', width: '100%', minWidth: 0 }}>
      <button
        type="button"
        id={cmd.id}
        className="tr-hud-btn"
        disabled={cmd.disabled}
        aria-describedby={showReason ? reasonId : undefined}
        aria-keyshortcuts={cmd.hotkey}
        onClick={cmd.onClick}
        style={compact ? cmdBtnCompact : cmdBtn}
        title={showReason ? `${cmd.label}: ${cmd.reason}` : cmd.hotkey ? `${cmd.label} (${cmd.hotkey})` : cmd.label}
      >
        {cmd.icon && !showReason && (() => {
          const Icon = HUD_ICONS[cmd.icon];
          return <Icon size={compact ? 18 : 20} />;
        })()}
        <span style={{ display: 'block', maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: showReason ? (compact ? -16 : -14) : 0 }}>
          {cmd.label}
        </span>
        {cmd.hotkey && !compact && <span className="tr-hud-key">{cmd.hotkey}</span>}
      </button>
      {showReason && (
        <span
          id={reasonId}
          className="kit-reason"
          style={compact ? { ...reasonLine, fontSize: '0.58rem', bottom: 3 } : reasonLine}
        >
          {cmd.reason}
        </span>
      )}
    </span>
  );
}

export default function CommandDeck({ ship, colour, points, commands, primary, note, minimap, phone }: CommandDeckProps) {
  const cls = SHIP_CLASSES[ship?.shipClass ?? DEFAULT_SHIP_CLASS];
  const slots = ship ? slotsOf(ship.shipClass) : 0;

  if (phone) {
    // One row: portrait, the three key orders, the turn's action. A warning, if any, above it.
    const keep = commands.filter(c => c.phone).slice(0, 3);
    return (
      <div className="tr-hud-frame tr-command-deck" style={deckPhone} aria-label="Command deck">
        {note && <div style={{ ...noteStyle, width: '100%', fontSize: '0.7rem', WebkitLineClamp: 2 }}>{note}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%', minWidth: 0 }}>
          {ship && (
            <span title={`${ship.name}, ${positionText(ship)}`} style={{ flex: '0 0 auto' }}>
              <ShipPortrait shipClass={ship.shipClass} colour={colour} size={40} />
            </span>
          )}
          {keep.map(c => (
            <span key={c.id} style={{ flex: '1 1 0', minWidth: 0, display: 'flex' }}>
              <CommandButton cmd={c} compact />
            </span>
          ))}
          <div style={{ flex: '1.4 1 0', minWidth: 0, display: 'flex', justifyContent: 'flex-end', gap: 4, flexWrap: 'wrap' }}>{primary}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="tr-hud-frame tr-command-deck" style={deck} aria-label="Command deck">
      {minimap && <div style={{ flex: '0 0 auto', alignSelf: 'center' }}>{minimap}</div>}

      <section className="tr-hud-card" style={shipPanel} aria-label="Selected ship">
        {ship ? (
          <>
            <ShipPortrait shipClass={ship.shipClass} colour={colour} size={64} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 }}>
              <span style={{ fontFamily: FONT.display, fontSize: '1rem', color: hudText, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {ship.name}
              </span>
              <span style={{ fontFamily: FONT.ui, fontSize: '0.62rem', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: hudSoft }}>
                {cls.name}
                {points !== null ? ` · ${points} pts` : ''}
              </span>
              <span style={{ fontFamily: FONT.body, fontSize: '0.76rem', color: hudSoft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {positionText(ship)}
              </span>
              <div style={{ display: 'flex', gap: 4 }} aria-label={`Hold: ${ship.hold.length} of ${slots} slots`}>
                {Array.from({ length: slots }, (_, i) => {
                  const lot = ship.hold[i];
                  return (
                    <span key={i} className="tr-hud-slot" data-filled={lot ? '' : undefined} style={slot} title={lot ? goodName(lot.good) : 'Empty slot'}>
                      {lot ? <GoodIcon good={lot.good} size={24} /> : null}
                    </span>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <span style={{ fontFamily: FONT.body, fontSize: '0.8rem', color: hudSoft }}>No ship selected. Press Tab or choose one on the chart.</span>
        )}
      </section>

      <div style={grid} role="group" aria-label="Orders">
        {commands.map(c => (
          <CommandButton key={c.id} cmd={c} />
        ))}
      </div>

      <div style={primaryCol}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>{primary}</div>
        {note && <div style={noteStyle}>{note}</div>}
      </div>
    </div>
  );
}

const hudText = HUD.hudText;
const hudSoft = HUD.hudTextSoft;

const deck: CSSProperties = {
  position: 'relative',
  zIndex: 41,
  flex: '0 0 auto',
  display: 'flex',
  alignItems: 'stretch',
  gap: '0.6rem',
  padding: '0.45rem 0.6rem',
  borderRadius: 0,
  color: hudText,
  minWidth: 0,
  boxSizing: 'border-box',
};

const deckPhone: CSSProperties = {
  ...deck,
  flexDirection: 'column',
  gap: 4,
  padding: '0.35rem 0.45rem calc(0.35rem + env(safe-area-inset-bottom, 0px))',
};

const shipPanel: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.6rem',
  padding: '0.35rem 0.6rem',
  flex: '1 1 220px',
  minWidth: 180,
  maxWidth: 340,
};

const slot: CSSProperties = {
  width: 32,
  height: 32,
  boxSizing: 'border-box',
};

const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(4, minmax(92px, 1fr))',
  gridAutoRows: 'minmax(52px, auto)',
  gap: 4,
  flex: '2 1 400px',
  minWidth: 0,
  maxWidth: 560,
};

const cmdBtn: CSSProperties = {
  minHeight: 52,
  padding: '0.25rem 0.4rem',
  fontSize: '0.8rem',
  fontWeight: 600,
  textAlign: 'center',
  cursor: 'pointer',
  minWidth: 0,
  width: '100%',
  boxSizing: 'border-box',
};

const cmdBtnCompact: CSSProperties = {
  ...cmdBtn,
  minHeight: 52,
  padding: '0.2rem 0.3rem',
  fontSize: '0.78rem',
};

const reasonLine: CSSProperties = {
  position: 'absolute',
  left: 4,
  right: 4,
  bottom: 4,
  pointerEvents: 'none',
  textAlign: 'center',
  color: HUD.hudText,
  fontFamily: FONT.body,
  fontSize: '0.66rem',
  lineHeight: 1.15,
  margin: 0,
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 2,
  overflow: 'hidden',
};

const primaryCol: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  gap: 4,
  flex: '1 1 200px',
  minWidth: 180,
  maxWidth: 300,
};

const noteStyle: CSSProperties = {
  fontFamily: FONT.body,
  fontSize: '0.72rem',
  lineHeight: 1.3,
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 3,
  overflow: 'hidden',
};
