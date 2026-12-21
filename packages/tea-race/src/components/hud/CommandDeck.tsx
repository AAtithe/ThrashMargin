/**
 * The command deck along the foot of the game screen, in the RTS shape: the minimap, the selected
 * ship (portrait, class, where she is, her hold as cargo slots) or the selected group, a command card
 * of orders with their hotkeys, and the turn's one primary action at the right.
 *
 * Presentation only. Each command is handed in already wired to the same handler the panels use, and
 * the primary action (the roll and end-turn buttons the guided tour rings) is rendered by the game
 * screen and passed in whole, so its element ids live on exactly one element.
 *
 * Round four (tea-race-element-design.md 5.7 and 5.8):
 *   - A command keeps one shape in every state (G-25): the icon stays (smaller while disabled), the
 *     reason sits under the label inside the button's fixed height, so the grid never reflows.
 *   - Disabled orders are `aria-disabled`, not `disabled`, so a keyboard user can reach one and read
 *     why, and a tap on a phone opens the full reason (the compact button shows a short one, never
 *     under 12px: G-12).
 *   - Orders past the card's ten slots go under More, a small popover with the same buttons.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FONT, HUD } from '../../theme';
import { SHIP_CLASSES, slotsOf, DEFAULT_SHIP_CLASS } from '../../sim/rules';
import { goodName, portName } from '../../sim/content';
import { positionText } from '../../sim/movement';
import type { Ship } from '../../sim/types';
import { GoodIcon, HUD_ICONS, ShipPortrait, type HudIconName } from './HudArt';
import { IconGroup, IconMore } from './HudIcons';
import CommandPopover from './CommandPopover';

export interface Command {
  /** Element id, prefixed `cmd-` so it never collides with a tour target. */
  id: string;
  label: string;
  /** The command card's icon, drawn above the label. */
  icon?: HudIconName;
  /** An icon drawn by the HUD itself, for a command the shared set has none for. */
  iconNode?: ReactNode;
  /** Shown as the hotkey badge. */
  hotkey?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Why it is disabled, shown as visible text on the button while it is. */
  reason?: string;
  /** A short form of the reason for a phone's compact button (two words or so). */
  short?: string;
  /** A toggle's state (Insure): shown as a pressed button with a brass rim. */
  pressed?: boolean;
  /** One of the three kept on a phone's single row. */
  phone?: boolean;
  /** A shorter label for a phone's compact button, where the full one would be cut off. */
  phoneLabel?: string;
  /**
   * A line under the label while the order is live (an escort's fee and the water it covers, how many
   * rivals a privateer can reach), in the slot the reason takes while it is disabled, so the button
   * keeps one shape. Not shown on a phone's compact button.
   */
  detail?: string;
}

export interface CommandDeckProps {
  ship: Ship | null;
  /** Two or more of the viewer's ships selected together (phase 2 groups); `ship` is the first. */
  group?: Ship[];
  colour: string;
  /** Sail points she has this turn, when rolled. */
  points: number | null;
  commands: Command[];
  /** Orders that do not fit the card's ten slots: shown under More. */
  more?: Command[];
  /** A picker (Load, Sell, Buy a ship, ...) is open: More closes so the picker anchors on screen. */
  pickerOpen?: boolean;
  /** The roll / end-turn controls, rendered by the game screen. */
  primary: ReactNode;
  /** A line under the primary action (awaiting orders, offers lapsing). */
  note?: ReactNode;
  minimap?: ReactNode;
  /** The selected ship's standing orders, shown under her hold (wide screens). */
  orders?: ReactNode;
  phone: boolean;
  /** The saved groups (Ctrl+Shift+1 to 3), shown as slot chips on the ship card. */
  groups?: GroupSlot[];
  onRecallGroup?: (index: number) => void;
}

/** One saved-group slot as the ship card shows it. */
export interface GroupSlot {
  /** 0-based slot; shown as 1 to 3, the key that recalls it. */
  index: number;
  /** Ships still in the group (0: the slot is empty). */
  count: number;
  /** The selection on screen is exactly this group. */
  active: boolean;
  /** Their names, for the chip's title. */
  names: string;
}

/**
 * The saved groups as three small numbered chips: filled when a group is kept there (with its size),
 * brass-rimmed when it is the selection on screen, hollow when empty. A filled chip recalls its group.
 */
function GroupSlots({ groups, onRecall }: { groups: GroupSlot[]; onRecall?: (index: number) => void }) {
  return (
    <span className="tr-group-slots" role="group" aria-label="Saved groups">
      {groups.map(g =>
        g.count > 0 ? (
          <button
            key={g.index}
            type="button"
            className="tr-group-slot"
            data-active={g.active ? '' : undefined}
            aria-pressed={g.active}
            onClick={() => onRecall?.(g.index)}
            title={`Group ${g.index + 1}: ${g.names} (press ${g.index + 1})`}
            aria-label={`Recall group ${g.index + 1}: ${g.names}`}
          >
            {g.index + 1}
            <small aria-hidden="true">{'\u00d7'}{g.count}</small>
          </button>
        ) : (
          <span key={g.index} className="tr-group-slot tr-group-slot--empty" title={`Group ${g.index + 1} is empty: Ctrl+Shift+${g.index + 1} keeps the selection here`}>
            {g.index + 1}
          </span>
        ),
      )}
    </span>
  );
}

export function CommandButton({ cmd, compact, onExplain }: { cmd: Command; compact?: boolean; onExplain?: (cmd: Command) => void }) {
  const reasonId = useId();
  const disabled = !!cmd.disabled;
  const reason = disabled ? (compact ? cmd.short ?? cmd.reason : cmd.reason) : undefined;
  const detail = !disabled && !compact ? cmd.detail : undefined;
  const Icon = cmd.icon && !cmd.iconNode ? HUD_ICONS[cmd.icon] : null;
  return (
    <button
      type="button"
      id={cmd.id}
      className={`tr-hud-btn tr-cmd${compact ? ' tr-cmd--compact' : ''}`}
      aria-disabled={disabled || undefined}
      aria-pressed={cmd.pressed === undefined ? undefined : cmd.pressed}
      aria-describedby={reason || detail ? reasonId : undefined}
      aria-keyshortcuts={cmd.hotkey}
      data-detail={detail ? '' : undefined}
      onClick={() => (disabled ? onExplain?.(cmd) : cmd.onClick())}
      title={disabled && cmd.reason ? `${cmd.label}: ${cmd.reason}` : cmd.hotkey ? `${cmd.label} (${cmd.hotkey})` : cmd.label}
    >
      <span className="tr-cmd__icon" aria-hidden="true">
        {cmd.iconNode ?? (Icon ? <Icon size={compact ? 18 : 20} /> : null)}
      </span>
      <span className="tr-cmd__label">{compact && cmd.phoneLabel ? cmd.phoneLabel : cmd.label}</span>
      {reason ? (
        <span id={reasonId} className="tr-cmd__reason">
          {reason}
        </span>
      ) : detail ? (
        <span id={reasonId} className="tr-cmd__reason tr-cmd__detail">
          {detail}
        </span>
      ) : null}
      {cmd.hotkey && !compact && <span className="tr-hud-key" aria-hidden="true">{cmd.hotkey}</span>}
    </button>
  );
}

/** Up to three of the group's portraits, stacked like cards fanned on the table. */
function GroupCard({ group, colour, groups, onRecall }: { group: Ship[]; colour: string; groups?: GroupSlot[]; onRecall?: (index: number) => void }) {
  const free = group.reduce((n, sh) => n + Math.max(0, slotsOf(sh.shipClass) - sh.hold.length), 0);
  const atSea = group.filter(sh => !sh.location).length;
  return (
    <>
      <span className="tr-group-stack" aria-hidden="true">
        {group.slice(0, 3).map((sh, i) => (
          <span key={sh.id} className="tr-group-stack__ship" style={{ zIndex: 3 - i, marginLeft: i === 0 ? 0 : -22 }}>
            <ShipPortrait shipClass={sh.shipClass} colour={colour} size={44} />
          </span>
        ))}
      </span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span className="tr-eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flex: '1 1 auto', minWidth: 0 }}>
            <IconGroup size={14} /> {group.length} ships selected
          </span>
          {groups && <GroupSlots groups={groups} onRecall={onRecall} />}
        </span>
        <span style={{ fontFamily: FONT.display, fontSize: '0.98rem', color: hudText, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {group.map(sh => sh.name).join(', ')}
        </span>
        <span style={{ fontFamily: FONT.body, fontSize: '0.76rem', color: hudSoft }}>
          {free} slot{free === 1 ? '' : 's'} free across them{atSea ? ` · ${atSea} at sea` : ''}
        </span>
        <span style={{ fontFamily: FONT.body, fontSize: '0.7rem', color: hudSoft }}>
          {groups && groups.some(g => g.active) ? 'Shift-click a ship to add or drop her; Esc keeps the first.' : 'Ctrl+Shift+1 to 3 keeps this group; 1 to 3 brings it back.'}
        </span>
      </div>
    </>
  );
}

export default function CommandDeck({ ship, group, colour, points, commands, more, primary, note, minimap, orders, phone, groups, onRecallGroup, pickerOpen = false }: CommandDeckProps) {
  const cls = SHIP_CLASSES[ship?.shipClass ?? DEFAULT_SHIP_CLASS];
  const slots = ship ? slotsOf(ship.shipClass) : 0;
  const [moreOpen, setMoreOpen] = useState(false);
  // A picker opening (from a More order or its hotkey) puts More away: the picker anchors to More
  // or to its own button, never to a button inside a popover that is about to close.
  useEffect(() => {
    if (pickerOpen) setMoreOpen(false);
  }, [pickerOpen]);
  // A tapped disabled order says why, for a moment, above the deck (phones never show a title).
  const [explain, setExplain] = useState<{ id: string; text: string } | null>(null);
  const timer = useRef<number | null>(null);
  const onExplain = (cmd: Command) => {
    if (!cmd.reason) return;
    setExplain({ id: cmd.id, text: `${cmd.label}: ${cmd.reason}` });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setExplain(null), 4000);
  };
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);
  const grouped = !!group && group.length > 1;

  const explainLine = explain ? (
    <div className="tr-hud-card tr-card-enter tr-cmd-explain" role="status">
      {explain.text}
    </div>
  ) : (
    <span className="tr-visually-hidden" role="status" />
  );

  if (phone) {
    // One row: portrait, the three key orders, the turn's action. A warning, if any, above it.
    const keep = commands.filter(c => c.phone).slice(0, 3);
    return (
      <div className="tr-hud-frame tr-command-deck tr-command-deck--phone" style={deckPhone} aria-label="Command deck">
        {explainLine}
        {note && <div style={{ ...noteStyle, width: '100%', fontSize: '0.74rem', WebkitLineClamp: 2 }}>{note}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, width: '100%', minWidth: 0 }}>
          {ship && (
            <span title={`${ship.name}, ${positionText(ship)}`} style={{ flex: '0 0 auto', position: 'relative' }}>
              <ShipPortrait shipClass={ship.shipClass} colour={colour} size={40} />
              {grouped && <span className="tr-group-badge" aria-label={`${group!.length} ships selected`}>{group!.length}</span>}
            </span>
          )}
          {keep.map(c => (
            <span key={c.id} style={{ flex: '1 1 0', minWidth: 0, display: 'flex' }}>
              <CommandButton cmd={c} compact onExplain={onExplain} />
            </span>
          ))}
          {/* The orders the row has no room for (Insure, Crack on, Repair, Buy a ship, Plot voyage),
              behind one narrow button that opens them as a sheet above the deck. */}
          {more && more.length > 0 && (
            <span className="tr-cmd-more-slot">
              <CommandButton
                compact
                cmd={{ id: 'cmd-more', label: 'More', iconNode: <IconMore size={18} />, pressed: moreOpen, onClick: () => setMoreOpen(o => !o) }}
              />
            </span>
          )}
          <div className="tr-primary-slot" style={{ flex: '0 1 auto', minWidth: 0, display: 'flex', justifyContent: 'flex-end', gap: 4, flexWrap: 'wrap' }}>{primary}</div>
        </div>
        {moreOpen && more && more.length > 0 && (
          <CommandPopover anchorId="cmd-more" title="More orders" onClose={() => setMoreOpen(false)} width={360}>
            <div className="tr-cmd-more-grid tr-cmd-more-grid--phone" role="group" aria-label="More orders">
              {more.map(c => (
                <CommandButton
                  key={c.id}
                  cmd={{ ...c, onClick: () => { setMoreOpen(false); c.onClick(); } }}
                  onExplain={onExplain}
                />
              ))}
            </div>
          </CommandPopover>
        )}
      </div>
    );
  }

  return (
    <div className="tr-hud-frame tr-command-deck" style={deck} aria-label="Command deck">
      {explainLine}
      {minimap && <div style={{ flex: '0 0 auto', alignSelf: 'center' }}>{minimap}</div>}

      <section className="tr-hud-card" style={shipPanel} aria-label={grouped ? 'Selected ships' : 'Selected ship'}>
        {grouped ? (
          <GroupCard group={group!} colour={colour} groups={groups} onRecall={onRecallGroup} />
        ) : ship ? (
          <>
            <ShipPortrait shipClass={ship.shipClass} colour={colour} size={64} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                <span style={{ fontFamily: FONT.display, fontSize: '1rem', color: hudText, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flex: '1 1 auto' }}>
                  {ship.name}
                </span>
                {groups && groups.some(g => g.count > 0) && <GroupSlots groups={groups} onRecall={onRecallGroup} />}
              </span>
              <span style={{ fontFamily: FONT.ui, fontSize: '0.62rem', fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: hudSoft }}>
                {cls.name}
                {points !== null ? ` · ${points} pts` : ''}
                {ship.insured ? ' · insured' : ''}
                {ship.damaged ? ' · damaged' : ''}
              </span>
              <span style={{ fontFamily: FONT.body, fontSize: '0.76rem', color: hudSoft, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {/* Contested quays: a ship at the port but not at a berth says so (sim/quays.ts). */}
                {ship.roads && ship.location ? `in the roads off ${portName(ship.location)}` : positionText(ship)}
              </span>
              <div style={{ display: 'flex', gap: 4 }} aria-label={`Hold: ${ship.hold.length} of ${slots} slots`}>
                {Array.from({ length: slots }, (_, i) => {
                  const lot = ship.hold[i];
                  return (
                    <span key={i} className="tr-hud-slot" data-filled={lot ? '' : undefined} style={slot} title={lot ? `${goodName(lot.good)}, paid £${lot.paid}` : 'Empty slot'}>
                      {lot ? <GoodIcon good={lot.good} size={24} /> : null}
                    </span>
                  );
                })}
              </div>
              {orders}
            </div>
          </>
        ) : (
          <span style={{ fontFamily: FONT.body, fontSize: '0.8rem', color: hudSoft }}>No ship selected. Press ] or choose one on the chart.</span>
        )}
      </section>

      <div style={grid} className="tr-cmd-grid" data-wide={commands.length + (more?.length ? 1 : 0) > 8 ? '' : undefined} role="group" aria-label="Orders">
        {commands.map(c => (
          <CommandButton key={c.id} cmd={c} onExplain={onExplain} />
        ))}
        {more && more.length > 0 && (
          <CommandButton
            cmd={{
              id: 'cmd-more',
              label: moreOpen ? 'Close' : 'More',
              iconNode: <IconMore size={20} />,
              pressed: moreOpen,
              onClick: () => setMoreOpen(o => !o),
            }}
          />
        )}
      </div>
      {moreOpen && more && more.length > 0 && (
        <CommandPopover anchorId="cmd-more" title="More orders" onClose={() => setMoreOpen(false)}>
          <div className="tr-cmd-more-grid" role="group" aria-label="More orders">
            {more.map(c => (
              <CommandButton key={c.id} cmd={{ ...c, onClick: () => { setMoreOpen(false); c.onClick(); } }} onExplain={onExplain} />
            ))}
          </div>
        </CommandPopover>
      )}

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
  gap: 4,
  flex: '2 1 400px',
  minWidth: 0,
  maxWidth: 640,
  alignContent: 'center',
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
