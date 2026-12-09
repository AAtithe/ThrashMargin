/**
 * The House of Niccolò's palette. Every colour below is a CSS variable reference; the light
 * (daylight) and dark (candlelight) values live in styles.css and lib/colorScheme.ts picks between
 * them. Never append hex alpha (`${UI.bad}55`): add a token to both blocks instead.
 *
 * Most of the look is in styles.css as classes (wood, parchment, studs, plaques, tabs); these
 * references are for the few colours a component chooses at run time.
 */
export const UI = {
  ground: 'var(--ui-ground)',
  panel: 'var(--ui-panel)',
  panelRaised: 'var(--ui-panel-raised)',
  panelSunk: 'var(--ui-panel-sunk)',
  rule: 'var(--ui-rule)',
  ruleStrong: 'var(--ui-rule-strong)',

  text: 'var(--ui-text)',
  textSoft: 'var(--ui-text-soft)',
  textFaint: 'var(--ui-text-faint)',

  brass: 'var(--ui-brass)',
  onAccent: 'var(--ui-on-accent)',
  verdigris: 'var(--ui-verdigris)',
  ensign: 'var(--ui-ensign)',

  good: 'var(--ui-good)',
  warn: 'var(--ui-warn)',
  bad: 'var(--ui-bad)',

  /** Overlay backdrops, the hotseat privacy cover, and drop shadows. */
  scrim: 'var(--ui-scrim)',
  scrimLight: 'var(--ui-scrim-light)',
  cover: 'var(--ui-cover)',
  shadow: 'var(--ui-shadow)',
  /** Faint washes behind callouts. */
  tintVerdigris: 'var(--ui-tint-verdigris)',
  tintWarn: 'var(--ui-tint-warn)',
  tintBad: 'var(--ui-tint-bad)',
  tintBrass: 'var(--ui-tint-brass)',
  badRule: 'var(--ui-bad-rule)',

  /** Wood (header, frame, tabs) and the cream lettering carved into it. */
  wood: 'var(--ui-wood)',
  woodLight: 'var(--ui-wood-light)',
  woodDark: 'var(--ui-wood-dark)',
  woodDeep: 'var(--ui-wood-deep)',
  woodText: 'var(--ui-wood-text)',
  woodTextSoft: 'var(--ui-wood-text-soft)',
  /** Brass studs and gold. */
  stud: 'var(--ui-stud)',
  gold: 'var(--ui-gold)',
} as const;

/** The font stacks, as CSS variables set once in styles.css. */
export const FONT = {
  display: 'var(--hn-font-display)',
  body: 'var(--hn-font-body)',
  data: 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace',
} as const;

/**
 * Each house's colour as lettering on parchment: the same hue as its swatch (`HOUSE_COLOUR`, and the
 * map's `--map-house-*`), darkened where the swatch itself would fall under 4.5:1 (the Medici gold).
 */
export const HOUSE_INK = {
  player: 'var(--hn-player-ink)',
  stpol: 'var(--hn-stpol-ink)',
  doria: 'var(--hn-doria-ink)',
  vatachino: 'var(--hn-vatachino-ink)',
  medici: 'var(--hn-medici-ink)',
} as const;
