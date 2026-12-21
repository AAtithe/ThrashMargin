/**
 * HUD icons that the shared set in Art.tsx does not carry, drawn to the same grid (24 units, a
 * 1.6 stroke in currentColor, a soft wash for the filled parts, round caps and joins). Decorative
 * inside a labelled control, so aria-hidden.
 *
 * Round four adds the command card's design orders (insure, crack on, repair, buy a ship, more), the
 * Close glyph that replaces the text "✕", and the world-event glyphs that replace the news line's
 * text characters (tea-race-element-design.md 2.9: no text characters as icons).
 */
import type { ReactNode } from 'react';

function Svg({ size = 20, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      className="tr-hud-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      style={{ display: 'inline-block', verticalAlign: 'middle', flex: '0 0 auto', overflow: 'visible' }}
    >
      {children}
    </svg>
  );
}

type P = { size?: number };

export function IconPlot({ size = 20 }: P) {
  return (
    <Svg size={size}>
      {/* Three waypoints joined by a dashed course, the last one flagged. */}
      <circle cx={4.5} cy={18.5} r={2} fill="currentColor" fillOpacity={0.18} />
      <circle cx={12} cy={11} r={2} fill="currentColor" fillOpacity={0.18} />
      <path d="M6 17 L10.5 12.5 M13.6 10 L17.5 7.5" strokeDasharray="2 2.2" />
      <path d="M19 9 V2.5 L23 4 L19 5.6" fill="currentColor" fillOpacity={0.18} />
    </Svg>
  );
}

/** Close: two crossed strokes, drawn (not the system font's "✕"). */
export function IconClose({ size = 16 }: P) {
  return (
    <Svg size={size}>
      <path d="M6 6 L18 18 M18 6 L6 18" strokeWidth={1.9} />
    </Svg>
  );
}

/** Fold: a single bar (the alert feed's fold button). */
export function IconFold({ size = 16 }: P) {
  return (
    <Svg size={size}>
      <path d="M6 12 H18" strokeWidth={1.9} />
    </Svg>
  );
}

/** Insure: a shield with an anchor. */
export function IconInsure({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <path d="M12 2.6 L19.5 5.4 V11 C19.5 15.8 16.4 19.4 12 21.4 C7.6 19.4 4.5 15.8 4.5 11 V5.4 Z" fill="currentColor" fillOpacity={0.18} />
      <circle cx={12} cy={7.6} r={1.3} />
      <path d="M12 9 V16.6 M9.4 11.2 H14.6 M8.2 14 C8.8 16 10.2 16.8 12 16.8 C13.8 16.8 15.2 16 15.8 14" />
    </Svg>
  );
}

/** Crack on: a bellied sail with speed lines behind it. */
export function IconCrackOn({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <path d="M13 3 V20" />
      <path d="M13.6 4 C19.5 6.5 20.5 13 14 17.5 Z" fill="currentColor" fillOpacity={0.18} />
      <path d="M2.5 8 H8.5 M1.5 12 H9.5 M3.5 16 H8.5" />
      <path d="M9 20.5 H19" />
    </Svg>
  );
}

/** Repair: a mallet over a plank. */
export function IconRepair({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <rect x={3} y={16} width={18} height={4} rx={1} fill="currentColor" fillOpacity={0.18} />
      <path d="M7 16 V20 M12 16 V20 M17 16 V20" strokeWidth={1.1} />
      <rect x={10.2} y={2.8} width={9.5} height={4.6} rx={1.2} transform="rotate(30 15 5)" fill="currentColor" fillOpacity={0.18} />
      <path d="M12.6 7.8 L7.2 14.2" strokeWidth={2} />
    </Svg>
  );
}

/** Buy a ship: a hull on a slipway. */
export function IconBuyShip({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <path d="M3.5 13 H17.5 L15.4 17 H6.2 Z" fill="currentColor" fillOpacity={0.18} />
      <path d="M10.5 13 V4 M10.5 5 L15 11 H10.5" />
      <path d="M2 21 L22 17" />
      <path d="M19.5 3.5 V8.5 M17 6 H22" />
    </Svg>
  );
}

/** More orders: three dots on a card. */
export function IconMore({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <rect x={3} y={6} width={18} height={12} rx={3} fill="currentColor" fillOpacity={0.12} />
      <circle cx={8} cy={12} r={1.3} fill="currentColor" />
      <circle cx={12} cy={12} r={1.3} fill="currentColor" />
      <circle cx={16} cy={12} r={1.3} fill="currentColor" />
    </Svg>
  );
}

/** A group of ships (the group card's eyebrow). */
export function IconGroup({ size = 16 }: P) {
  return (
    <Svg size={size}>
      <path d="M2 15 H11 L9.6 18 H3.4 Z M15 13 H22 L20.8 15.6 H16.2 Z" fill="currentColor" fillOpacity={0.18} />
      <path d="M6.5 15 V7 L10 13 M18.5 13 V6.5 L21 11" />
    </Svg>
  );
}

/* --- World events (the "in force" chips that replace the news line) ------------------------- */

/** A strike: a struck flag on a staff. */
export function IconStrike({ size = 14 }: P) {
  return (
    <Svg size={size}>
      <path d="M5 21 V3" />
      <path d="M5 4 H18 L15 8.5 L18 13 H5" fill="currentColor" fillOpacity={0.2} />
      <path d="M9 7 L13 10.5 M13 7 L9 10.5" />
    </Svg>
  );
}

/** An embargo: a barred ring. */
export function IconEmbargo({ size = 14 }: P) {
  return (
    <Svg size={size}>
      <circle cx={12} cy={12} r={8.5} fill="currentColor" fillOpacity={0.14} />
      <path d="M6 18 L18 6" strokeWidth={2} />
    </Svg>
  );
}

/** A glut: an arrow falling onto a heap. */
export function IconGlut({ size = 14 }: P) {
  return (
    <Svg size={size}>
      <path d="M12 3 V14 M7.5 9.5 L12 14 L16.5 9.5" strokeWidth={1.9} />
      <path d="M4 20 H20" />
    </Svg>
  );
}

/** A shortage: an arrow rising from an empty shelf. */
export function IconShortage({ size = 14 }: P) {
  return (
    <Svg size={size}>
      <path d="M12 20 V9 M7.5 13.5 L12 9 L16.5 13.5" strokeWidth={1.9} />
      <path d="M4 4 H20" />
    </Svg>
  );
}

/** A bounty: a four-pointed star. */
export function IconBounty({ size = 14 }: P) {
  return (
    <Svg size={size}>
      <path d="M12 2.5 L14.2 9.8 L21.5 12 L14.2 14.2 L12 21.5 L9.8 14.2 L2.5 12 L9.8 9.8 Z" fill="currentColor" fillOpacity={0.22} />
    </Svg>
  );
}

/** A declaration: a seal on a scroll. */
export function IconDeclare({ size = 18 }: P) {
  return (
    <Svg size={size}>
      <path d="M5 3.5 H16 V17 H5 Z" fill="currentColor" fillOpacity={0.14} />
      <path d="M8 7.5 H13 M8 10.5 H13" />
      <circle cx={16} cy={17} r={4} fill="currentColor" fillOpacity={0.35} />
      <path d="M14.5 20.5 L13.5 23 M17.5 20.5 L18.5 23" />
    </Svg>
  );
}

/** Out of sight: a spyglass's ring crossed by drifting fog. */
export function IconUnseen({ size = 16 }: P) {
  return (
    <Svg size={size}>
      <circle cx={12} cy={12} r={7.5} fill="currentColor" fillOpacity={0.12} />
      <path d="M3 10 C6 8.5 8 11.5 11 10 S16 8.5 21 10" />
      <path d="M3 14.5 C6 13 8 16 11 14.5 S16 13 21 14.5" />
    </Svg>
  );
}

/** A contested quay: two hulls bow to bow at a bollard. */
export function IconContested({ size = 16 }: P) {
  return (
    <Svg size={size}>
      <path d="M2.5 13 H9.5 L8 17 H4 Z" fill="currentColor" fillOpacity={0.22} />
      <path d="M14.5 13 H21.5 L20 17 H16 Z" fill="currentColor" fillOpacity={0.22} />
      <path d="M12 8 V18 M10.2 8 H13.8" strokeWidth={1.9} />
      <path d="M6 13 V6.5 M18 13 V6.5" />
    </Svg>
  );
}

/** Escorts and privateers (8.3): a shield over a small sloop, for the Escort order. */
export function IconEscort({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <path d="M12 2.8 L19 5.4 V11 C19 15.4 16 18.6 12 20.6 C8 18.6 5 15.4 5 11 V5.4 Z" fill="currentColor" fillOpacity={0.16} />
      <path d="M12 7 V14.5 M12 7 L15.5 13.2 H12" />
      <path d="M8.2 15 H15.8 L14.6 16.8 H9.4 Z" fill="currentColor" fillOpacity={0.3} />
    </Svg>
  );
}

/** A letter of marque: a sealed commission with a swallow-tail pennant. */
export function IconMarque({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <path d="M4.5 4.5 H15 V19.5 H4.5 Z" fill="currentColor" fillOpacity={0.12} />
      <path d="M7 8.5 H12.5 M7 11.5 H12.5 M7 14.5 H10" strokeWidth={1.3} />
      <circle cx={14.5} cy={17} r={2.4} fill="currentColor" fillOpacity={0.4} />
      <path d="M18 3 V12 M18 3 H22 L20.3 4.9 L22 6.8 H18" fill="currentColor" fillOpacity={0.3} />
    </Svg>
  );
}

/** A raid: two crossed cannon under a puff of smoke. */
export function IconRaid({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <path d="M4 19 L15.5 7.5 M20 19 L8.5 7.5" strokeWidth={2.4} />
      <circle cx={4.5} cy={18.5} r={1.6} fill="currentColor" />
      <circle cx={19.5} cy={18.5} r={1.6} fill="currentColor" />
      <path d="M9.5 5.2 C9.5 3.6 11 2.6 12 3.3 C12.8 2.3 14.6 2.7 14.6 4.2 C15.8 4.3 16 6 14.8 6.4 H9.8 C8.7 6.2 8.6 5.3 9.5 5.2 Z" fill="currentColor" fillOpacity={0.22} strokeWidth={1.2} />
    </Svg>
  );
}

/** Privateers in force: a swallow-tail flag on a short staff, for the "In force" chip. */
export function IconPrivateer({ size = 14 }: P) {
  return (
    <Svg size={size}>
      <path d="M5 21 V3" strokeWidth={1.9} />
      <path d="M5 4 H20 L16.5 8.5 L20 13 H5 Z" fill="currentColor" fillOpacity={0.45} />
    </Svg>
  );
}

/** Port upgrades (8.4): a gabled warehouse with a loading door and a bale at its foot. */
export function IconWarehouse({ size = 20 }: P) {
  return (
    <Svg size={size}>
      <path d="M3.5 10 L12 4 L20.5 10 V20 H3.5 Z" fill="currentColor" fillOpacity={0.14} />
      <path d="M9 20 V13.5 H15 V20" />
      <path d="M9 16.5 H15" strokeWidth={1.2} />
      <path d="M10.5 8.6 H13.5" strokeWidth={1.3} />
    </Svg>
  );
}

/** A wharf of her own: a jetty on piles with a bollard, a small hull alongside. */
export function IconWharf({ size = 16 }: P) {
  return (
    <Svg size={size}>
      <path d="M2.5 10 H21.5" strokeWidth={2.2} />
      <path d="M5 10 V20 M11 10 V20 M17 10 V20" strokeWidth={1.3} />
      <path d="M18.5 10 V6.5 M17 6.5 H20" strokeWidth={1.7} />
      <path d="M3.5 14.5 H14 L12.4 17.5 H5 Z" fill="currentColor" fillOpacity={0.3} />
    </Svg>
  );
}
