import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FONT, HUD, UI } from '../theme';
import { CAPTAIN_COLOURS } from '../sim/rules';
import { Button as KitButton, type ButtonProps as KitButtonProps } from '../lib/Kit';

/**
 * Small shared primitives, so every panel in the game agrees on its edges and its type scale.
 *
 * Round four of the Command Deck (tea-race-element-design.md 2.6 to 2.8, G-10): every panel section
 * is the standard card, a parchment face (--tr-card) with a fine brass hairline, 12px corners and
 * a layered soft shadow, worn through the `.tr-hud-card` class so dark mode's lantern light comes
 * with it (and `.tr-card`, the standard card's own class, as it lands in styles.css). Titles are
 * the display serif, data the sans with tabular figures, labels small tracked eyebrows.
 */

/**
 * Inside a card the portal's --ui-* words are re-pointed at the Command Deck's ink, so every child
 * that colours itself with UI.text, UI.textSoft or UI.brass reads in the card's warm inks (each
 * checked to AA on --tr-card and --tr-card-raised in both modes), and the kit's buttons and fields
 * take card faces. Custom properties only: no colour is written here.
 */
export const cardInk = {
  '--ui-text': 'var(--tr-hud-text)',
  '--ui-text-soft': 'var(--tr-hud-text-soft)',
  '--ui-text-faint': 'var(--tr-hud-text-soft)',
  '--ui-brass': 'var(--tr-hud-accent)',
  '--ui-good': 'var(--tr-gain)',
  '--ui-bad': 'var(--tr-loss)',
  '--ui-rule': 'var(--tr-quiet-rule)',
  '--ui-panel': 'var(--tr-card)',
  '--ui-panel-raised': 'var(--tr-card-raised)',
  '--kit-text': 'var(--tr-hud-text)',
  '--kit-text-soft': 'var(--tr-hud-text-soft)',
  '--kit-text-faint': 'var(--tr-hud-text-soft)',
  '--kit-surface': 'var(--tr-card-raised)',
  '--kit-field': 'var(--tr-card-raised)',
  '--kit-rule': 'var(--tr-hairline)',
  '--kit-rule-strong': 'var(--tr-hairline)',
  '--kit-accent': 'var(--tr-hud-accent)',
  '--kit-on-accent': 'var(--tr-card-raised)',
  '--kit-danger': 'var(--tr-loss)',
} as CSSProperties;

/** The class list of the standard card (see the note at the top). */
export const CARD_CLASS = 'tr-card tr-hud-card';

/**
 * The standard card's face, for a card that cannot wear the class (an SVG host, a portal): the
 * same hairline, corner and layered shadow as `.tr-hud-card`.
 */
export const cardFace: CSSProperties = {
  background: HUD.card,
  color: HUD.hudText,
  border: `1px solid ${HUD.hairline}`,
  borderRadius: 12,
  boxShadow: `inset 0 1px 0 var(--tr-specular-soft), 0 1px 2px ${HUD.shadowContact}, 0 16px 36px -12px ${HUD.shadowAmbient}`,
};

/**
 * An item inside a card (a commission, a ship, a share line): a raised parchment tile with a soft
 * hairline and a 10px corner, a little lift under it.
 */
export const tile: CSSProperties = {
  background: HUD.cardRaised,
  // Longhands, not the `border` shorthand: tileChosen overrides the colour, and React warns when
  // a rerender changes a longhand while the shorthand is set.
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: HUD.hairlineSoft,
  borderRadius: 10,
  boxShadow: `0 1px 2px ${HUD.shadowContact}`,
};

/** The same tile chosen (the focused commission, the selected ship): an accent edge and ring. */
export const tileChosen: CSSProperties = {
  ...tile,
  borderColor: HUD.hudAccent,
  boxShadow: `inset 0 0 0 1px ${HUD.hudAccent}, 0 1px 2px ${HUD.shadowContact}, 0 6px 14px -6px ${HUD.shadowAmbient}`,
};

/** A section heading inside a card: the display serif, small. */
export const cardTitle: CSSProperties = {
  margin: 0,
  fontFamily: FONT.display,
  fontSize: '1rem',
  fontWeight: 600,
  letterSpacing: '0.005em',
  lineHeight: 1.2,
  color: UI.text,
};

/**
 * A captain's colour as text (2.5, G-01): the seat's ink token, which clears AA on the cards in
 * both modes, never the raw identity hex (that stays for swatches, banners and flags). A colour
 * that is not a seat's falls back to the card's text ink.
 */
export function captainInk(colour: string | undefined): string {
  const seat = CAPTAIN_COLOURS.findIndex(c => c.toLowerCase() === (colour ?? '').toLowerCase());
  return seat >= 0 ? `var(--tr-cap-ink-${seat + 1}, var(--tr-hud-text))` : 'var(--tr-hud-text)';
}

export function Panel({
  title,
  aside,
  children,
  style,
  large = false,
}: {
  title?: string;
  aside?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
  /** A page's own card (the lobby) rather than a panel section: a larger display title. */
  large?: boolean;
}) {
  return (
    <section className={CARD_CLASS} style={{ ...panelStyle, ...style }}>
      {title && (
        <header style={panelHeader}>
          <h2 style={large ? { ...panelTitle, fontSize: '1.3rem' } : panelTitle}>{title}</h2>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

/**
 * The game's Button: the portal kit's Button (lib/Kit.tsx, styled by lib/kit.css through the
 * --kit-* mapping in styles.css), so hover, press, focus, disabled, the 40px phone target and the
 * visible disabled reason are written once for the whole portal. Kept as a thin wrapper so no call
 * site changes; `ariaLabel` is the old spelling of `aria-label`.
 */
export function Button({ ariaLabel, ...rest }: KitButtonProps & { ariaLabel?: string }) {
  return <KitButton aria-label={ariaLabel} {...rest} />;
}

type Tone = KitButtonProps['tone'] & string;

/**
 * A link dressed as a Button, for navigation. A <button> inside an <a> is two nested interactive
 * controls (keyboard users meet it twice, screen readers announce it oddly); this is one. It wears
 * the kit's button classes, so it matches the Buttons beside it in every state.
 */
export function ButtonLink({
  to,
  children,
  tone = 'default',
  style,
}: {
  to: string;
  children: ReactNode;
  tone?: Tone;
  style?: CSSProperties;
}) {
  return (
    <Link to={to} className={tone === 'default' ? 'kit-btn' : `kit-btn kit-btn--${tone}`} style={style}>
      {children}
    </Link>
  );
}

/**
 * A small rounded chip: a dot of `colour` (a good's or a captain's identity colour, shown as a
 * swatch, never as text) and the label in the card's ink.
 */
export function Pill({ children, colour }: { children: ReactNode; colour: string }) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.3rem',
        fontFamily: FONT.ui,
        fontSize: '0.7rem',
        fontWeight: 500,
        fontVariantNumeric: 'tabular-nums lining-nums',
        color: UI.text,
        background: HUD.cardRaised,
        border: `1px solid ${HUD.hairlineSoft}`,
        borderRadius: 999,
        padding: '0.12rem 0.5rem 0.12rem 0.35rem',
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 8, height: 8, borderRadius: 4, background: colour, boxShadow: `0 0 0 1px ${HUD.woodEdge}`, flex: '0 0 auto' }}
      />
      {children}
    </span>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <span style={labelStyle}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p style={{ ...bodySmall, color: UI.textFaint, margin: 0 }}>{children}</p>;
}

const panelStyle: CSSProperties = {
  ...cardInk,
  padding: '0.8rem 0.9rem 0.9rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.65rem',
  boxSizing: 'border-box',
  color: UI.text,
};

const panelHeader: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  justifyContent: 'space-between',
  gap: '0.6rem',
  flexWrap: 'wrap',
  paddingBottom: '0.5rem',
  borderBottom: `1px solid ${HUD.hairlineSoft}`,
};

const panelTitle: CSSProperties = cardTitle;

/** The small tracked eyebrow (2.6): a section's or a figure's label. */
export const labelStyle: CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.62rem',
  fontWeight: 600,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: UI.textFaint,
};

export const bodySmall: CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.8rem',
  lineHeight: 1.45,
  color: UI.textSoft,
};

export const dataText: CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.76rem',
  fontWeight: 500,
  fontVariantNumeric: 'tabular-nums lining-nums',
  color: UI.text,
};

/*
 * Small drawn marks for the panels (2.9, G-17: no text characters as icons, since each platform
 * draws them differently). The same line language as Art.tsx's command icons: a 24-unit grid, a
 * 1.6 stroke, currentColor. Decorative unless given a title.
 */
function Mark({ size = 12, title, children }: { size?: number; title?: string; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{ display: 'inline-block', verticalAlign: '-0.12em', flex: '0 0 auto' }}
    >
      {children}
    </svg>
  );
}

/** Done: a tick. */
export function MarkCheck({ size, title }: { size?: number; title?: string }) {
  return (
    <Mark size={size} title={title}>
      <path d="M4.5 12.5l4.6 4.6L19.5 6.8" strokeWidth={2.2} />
    </Mark>
  );
}

/** A price above or below its reckoning: a small solid triangle. */
export function MarkTrend({ dir, size, title }: { dir: 'up' | 'down'; size?: number; title?: string }) {
  return (
    <Mark size={size} title={title}>
      <path d={dir === 'up' ? 'M12 5l7.5 12h-15z' : 'M12 19L4.5 7h15z'} fill="currentColor" />
    </Mark>
  );
}

/** A wanted good, a favoured choice: a five-pointed star. */
export function MarkStar({ size, title }: { size?: number; title?: string }) {
  return (
    <Mark size={size} title={title}>
      <path d="M12 3.5l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 17l-5.3 2.8 1.1-5.9-4.4-4.1 6-.8z" fill="currentColor" strokeWidth={1.2} />
    </Mark>
  );
}

/** Close or dismiss: a drawn cross. */
export function MarkClose({ size, title }: { size?: number; title?: string }) {
  return (
    <Mark size={size} title={title}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" strokeWidth={2} />
    </Mark>
  );
}

/** A sunk progress well and its brass fill (career, charters, the race). */
export const progressTrack: CSSProperties = {
  display: 'block',
  height: 7,
  background: HUD.hudSlot,
  border: `1px solid ${HUD.hairlineSoft}`,
  borderRadius: 999,
  boxShadow: `inset 0 1px 2px ${HUD.shadowContact}`,
  overflow: 'hidden',
};
export const progressFill: CSSProperties = {
  display: 'block',
  height: '100%',
  borderRadius: 999,
  background: `linear-gradient(90deg, ${HUD.brass}, ${HUD.brassBright})`,
};
