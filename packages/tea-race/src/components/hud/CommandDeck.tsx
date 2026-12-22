/**
 * The command deck along the foot of the game screen, in the RTS shape: the minimap, the selected
 * ship (portrait, class, where she is, her hold as cargo slots) or the selected group, a command card
 * of orders with their hotkeys, and the turn's one primary action at the right.
 *
 * Presentation only. Each command is handed in already wired to the same handler the panels use, and
 * the primary action (the roll and end-turn buttons the guided tour rings) is rendered by the game
 * screen and passed in whole, so its element ids live on exactly one element.
 *
 * Round four (tea-race-element-design.md 5.7 and 5.8), round 13:
 *   - A command keeps one shape in every state (G-25): a disabled order is the same lacquered button
 *     with a muted face, the same icon size, and a short reason (two or three words, `shortReason`)
 *     on one line under the label, so the grid never reflows. The full reason is its title, a styled
 *     tooltip on hover or keyboard focus, its aria-describedby, and what a tap or long press shows.
 *   - Disabled orders are `aria-disabled`, not `disabled`, so a keyboard user can reach one and read
 *     why, and a tap on a phone opens the full reason (the compact button shows a short one, never
 *     under 12px: G-12).
 *   - Orders past the card's ten slots go under More, a small popover with the same buttons.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FONT, HUD } from '../../theme';
import { SHIP_CLASSES, slotsOf, DEFAULT_SHIP_CLASS } from '../../sim/rules';
import { goodName, portName } from '../../sim/content';
import { positionText } from '../../sim/movement';
import type { Ship } from '../../sim/types';
import { GoodIcon, HUD_ICONS, ShipPortrait, type HudIconName } from './HudArt';
import { IconGroup, IconMore } from './HudIcons';
import CommandPopover from './CommandPopover';
import { shortReason } from './shortReason';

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
  /** Why it is disabled: the title, tooltip and description while it is (and what a tap shows). */
  reason?: string;
  /** The tile's one-line form of the reason; leave it out to derive it (`shortReason`), as every order does. */
  short?: string;
  /** A toggle's state (Insure): shown as a pressed button with a brass rim. */
  pressed?: boolean;
  /** One of the three kept on a phone's single row. */
  phone?: boolean;
  /**
   * Shorter faces for a narrow tile, longest first (round 14). The tile shows the first of `label`
   * and these that fits its measured width, so no label is ever cut off; the full `label` stays the
   * accessible name, the title and what a tap explains.
   */
  shortLabels?: string[];
  /** Show `detail` only while a short face is showing (the full label already says it: Cast off: Lisbon). */
  detailWhenShort?: boolean;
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
  /** A phone's ship badge was tapped: open (or close) the fleet panel with her card. */
  onIdentity?: () => void;
  /** The panel the badge opens is open. */
  identityOpen?: boolean;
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

/** Show (a command and its button) or hide (null) the deck's one styled tooltip. */
export type CommandTip = (cmd: Command | null, el?: HTMLElement) => void;

export function CommandButton({ cmd, compact, onExplain, onTip }: { cmd: Command; compact?: boolean; onExplain?: (cmd: Command) => void; onTip?: CommandTip }) {
  const reasonId = useId();
  const disabled = !!cmd.disabled;
  // Disabled: the short reason on the tile's one line, the full one in the title, the tooltip and
  // aria-describedby (round 13). The short form is derived from the full one, so they always agree.
  const full = disabled ? cmd.reason : undefined;
  const short = disabled ? cmd.short ?? shortReason(cmd.reason) : undefined;
  const detail = !disabled && !compact ? cmd.detail : undefined;
  // A detail the full label already carries is for the eye only: the name says it once.
  const echo = !!detail && !!cmd.detailWhenShort;
  const Icon = cmd.icon && !cmd.iconNode ? HUD_ICONS[cmd.icon] : null;
  const faces = [cmd.label, ...(cmd.shortLabels ?? []).filter(f => f && f !== cmd.label)];
  const faceKey = faces.join('\u0001');
  const btnRef = useRef<HTMLButtonElement | null>(null);
  // Which face fits (round 14): measured, never guessed from the screen's width, and set on the
  // element rather than in state, so the text changes by CSS alone and nothing under a click is
  // replaced. Every face stays rendered; the ones not showing keep their natural width, out of flow.
  useLayoutEffect(() => {
    const btn = btnRef.current;
    if (!btn) return;
    const fit = () => {
      const box = btn.querySelector<HTMLElement>('.tr-cmd__label');
      if (!box) return;
      const room = box.clientWidth;
      const spans = box.querySelectorAll<HTMLElement>('.tr-cmd__face');
      let pick = spans.length - 1;
      for (let i = 0; i < spans.length; i++) {
        if (spans[i].getBoundingClientRect().width <= room + 0.5) { pick = i; break; }
      }
      if (btn.dataset.face !== String(pick)) btn.dataset.face = String(pick);
    };
    fit();
    if (faces.length < 2 || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(fit);
    ro.observe(btn);
    let live = true;
    document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faceKey, compact]);
  return (
    <button
      ref={btnRef}
      type="button"
      id={cmd.id}
      className={`tr-hud-btn tr-cmd${compact ? ' tr-cmd--compact' : ''}`}
      aria-disabled={disabled || undefined}
      aria-pressed={cmd.pressed === undefined ? undefined : cmd.pressed}
      aria-describedby={full || (detail && !echo) ? reasonId : undefined}
      aria-keyshortcuts={cmd.hotkey}
      data-detail={detail ? '' : undefined}
      data-detail-short={detail && cmd.detailWhenShort ? '' : undefined}
      onClick={() => (disabled ? onExplain?.(cmd) : cmd.onClick())}
      // A long press on a touch screen gives the whole reason, as a tap does.
      onContextMenu={full ? e => { e.preventDefault(); onExplain?.(cmd); } : undefined}
      onPointerEnter={e => { if (full && e.pointerType === 'mouse') onTip?.(cmd, e.currentTarget); }}
      onPointerLeave={() => onTip?.(null)}
      onFocus={e => { if (full && e.currentTarget.matches(':focus-visible')) onTip?.(cmd, e.currentTarget); }}
      onBlur={() => onTip?.(null)}
      onKeyDown={e => { if (e.key === 'Escape') onTip?.(null); }}
      title={full ? `${cmd.label}: ${full}` : cmd.hotkey ? `${cmd.label} (${cmd.hotkey})` : cmd.label}
    >
      <span className="tr-cmd__icon" aria-hidden="true">
        {cmd.iconNode ?? (Icon ? <Icon size={compact ? 18 : 20} /> : null)}
      </span>
      {/* The faces, the full label first: the one that fits shows (data-face), the rest are hidden
          but measured. Only the full label is read out; a short face is for the eye. */}
      <span className="tr-cmd__label">
        {faces.map((f, i) => (
          <span key={i} className="tr-cmd__face" data-i={i} aria-hidden={i > 0 ? true : undefined}>{f}</span>
        ))}
      </span>
      {/* One element for the line in every state, so a tile turning live never swaps what is under
          the pointer. The short reason is for the eye; the full one, hidden, is the description. */}
      <span id={detail && !echo ? reasonId : undefined} className={`tr-cmd__reason${detail ? ' tr-cmd__detail' : ''}`} aria-hidden={short || echo ? true : undefined}>
        {short ?? detail ?? ''}
      </span>
      {full && (
        <span id={reasonId} className="tr-visually-hidden" aria-hidden="true">
          {full}
        </span>
      )}
      {cmd.hotkey && !compact && <span className="tr-hud-key" aria-hidden="true">{cmd.hotkey}</span>}
    </button>
  );
}

/**
 * The deck's one styled tooltip for a disabled order's full reason: fixed above the button (the deck
 * and the More card both clip what overhangs them), clamped to the window, with an arrow down to it.
 * Never takes the pointer, so it cannot cover what it explains from a click.
 */
function CommandTipCard({ tip }: { tip: { id: string; text: string; el: HTMLElement } }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const r = tip.el.getBoundingClientRect();
    const w = card.offsetWidth;
    const cx = r.left + r.width / 2;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, cx - w / 2));
    card.style.left = `${left}px`;
    card.style.bottom = `${window.innerHeight - r.top + 8}px`;
    card.style.setProperty('--tr-tip-arrow', `${Math.max(12, Math.min(w - 12, cx - left))}px`);
    card.style.visibility = 'visible';
  }, [tip]);
  return (
    <div ref={ref} className="tr-hud-card tr-card-enter tr-cmd-tip" aria-hidden="true">
      {tip.text}
    </div>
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

export default function CommandDeck({ ship, group, colour, points, commands, more, primary, note, minimap, orders, phone, groups, onRecallGroup, onIdentity, identityOpen, pickerOpen = false }: CommandDeckProps) {
  const cls = SHIP_CLASSES[ship?.shipClass ?? DEFAULT_SHIP_CLASS];
  const slots = ship ? slotsOf(ship.shipClass) : 0;
  const [moreOpen, setMoreOpen] = useState(false);
  // A picker opening (from a More order or its hotkey) puts More away: the picker anchors to More
  // or to its own button, never to a button inside a popover that is about to close.
  useEffect(() => {
    if (pickerOpen) setMoreOpen(false);
  }, [pickerOpen]);
  // A tapped disabled order says why, for a moment, above the deck (phones never show a title).
  const [explain, setExplain] = useState<{ id: string } | null>(null);
  const timer = useRef<number | null>(null);
  // The hovered or keyboard-focused disabled order's full reason, as a styled tooltip.
  const [tip, setTip] = useState<{ id: string; text: string; el: HTMLElement } | null>(null);
  const onTip: CommandTip = (cmd, el) => setTip(cmd && el && cmd.reason ? { id: cmd.id, text: cmd.reason, el } : null);
  const onExplain = (cmd: Command) => {
    if (!cmd.reason) return;
    setTip(null);
    setExplain({ id: cmd.id });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setExplain(null), 4000);
  };
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);
  const grouped = !!group && group.length > 1;

  // The tooltip reads the order as it is now: one that has gone live, or whose button has gone (the
  // deck re-rendered without it, More closed), takes its tooltip with it; a changed reason shows.
  const tipCmd = tip ? [...commands, ...(more ?? [])].find(c => c.id === tip.id) : undefined;
  const tipText = tip && tipCmd?.disabled && tipCmd.reason && tip.el.isConnected ? tipCmd.reason : null;
  useEffect(() => {
    if (tip && !tipText) setTip(null);
  });
  const tipCard = tip && tipText ? <CommandTipCard key={tip.id} tip={{ ...tip, text: tipText }} /> : null;

  // Likewise the tapped reason: it reads the order as it is now, and goes once the order is live.
  const explainCmd = explain ? [...commands, ...(more ?? [])].find(c => c.id === explain.id) : undefined;
  const explainText = explainCmd?.disabled && explainCmd.reason ? `${explainCmd.label}: ${explainCmd.reason}` : null;
  const explainLine = explainText ? (
    <div className="tr-hud-card tr-card-enter tr-cmd-explain" role="status">
      {explainText}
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
        {tipCard}
        {note && <div style={{ ...noteStyle, width: '100%', fontSize: '0.74rem', WebkitLineClamp: 2 }}>{note}</div>}
        <div className="tr-deck-row">
          {ship && (
            // Her identity, tappable: it opens the fleet panel with her card. Under 420px the 40px
            // portrait gives way to a small round badge (her initial in a ring of her captain's
            // colour), so the three orders keep room for their short reasons; a group keeps the
            // portrait, for its count badge. Either way the target is 44px tall.
            <button
              type="button"
              className="tr-deck-portrait"
              data-grouped={grouped ? '' : undefined}
              onClick={onIdentity}
              aria-expanded={onIdentity ? !!identityOpen : undefined}
              aria-label={`${grouped ? `${group!.length} ships selected, first ${ship.name}` : ship.name}, ${positionText(ship)}: the fleet panel`}
              title={`${ship.name}, ${positionText(ship)}`}
              style={{ ['--tr-badge-ring' as string]: colour }}
            >
              <span className="tr-deck-portrait__art" aria-hidden="true">
                <ShipPortrait shipClass={ship.shipClass} colour={colour} size={40} />
              </span>
              <span className="tr-deck-badge" aria-hidden="true">{ship.name.replace(/^The\s+/i, '').charAt(0).toUpperCase()}</span>
              {grouped && <span className="tr-group-badge" aria-hidden="true">{group!.length}</span>}
            </button>
          )}
          {keep.map(c => (
            <span key={c.id} style={{ flex: '1 1 0', minWidth: 0, display: 'flex' }}>
              <CommandButton cmd={c} compact onExplain={onExplain} onTip={onTip} />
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
                  onTip={onTip}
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
      {tipCard}
      {/* Under 1000px there is no room for the minimap beside the five-column grid (round 15): CSS
          hides it there rather than letting the orders run under the turn's button. */}
      {minimap && <div className="tr-deck-minimap" style={{ flex: '0 0 auto', alignSelf: 'center' }}>{minimap}</div>}

      <section className="tr-hud-card tr-deck-ship" style={shipPanel} aria-label={grouped ? 'Selected ships' : 'Selected ship'}>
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
          <CommandButton key={c.id} cmd={c} onExplain={onExplain} onTip={onTip} />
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
              <CommandButton key={c.id} cmd={{ ...c, onClick: () => { setMoreOpen(false); c.onClick(); } }} onExplain={onExplain} onTip={onTip} />
            ))}
          </div>
        </CommandPopover>
      )}

      <div className="tr-deck-primary" style={primaryCol}>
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
  // min-width: .tr-deck-ship in styles.css (narrower under 1000px).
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
  // min-width: its columns' own (styles.css), so the cards beside it give way first.
  maxWidth: 640,
  alignContent: 'center',
};

const primaryCol: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'center',
  gap: 4,
  flex: '1 1 200px',
  // min-width: .tr-deck-primary in styles.css (narrower under 1000px).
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
