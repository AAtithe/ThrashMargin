/**
 * Mahjong's palette as CSS variable references. The values, one set per mode, are in styles.css;
 * never put a hex colour in a component.
 */
export const UI = {
  ground: 'var(--ui-ground)',
  panel: 'var(--ui-panel)',
  raised: 'var(--ui-panel-raised)',
  rule: 'var(--ui-rule)',
  ruleStrong: 'var(--ui-rule-strong)',
  text: 'var(--ui-text)',
  soft: 'var(--ui-text-soft)',
  faint: 'var(--ui-text-faint)',
  accent: 'var(--ui-accent)',
  accentSoft: 'var(--ui-accent-soft)',
  gold: 'var(--ui-gold)',
  goldSoft: 'var(--ui-gold-soft)',
  jade: 'var(--ui-jade)',
  jadeSoft: 'var(--ui-jade-soft)',
  good: 'var(--ui-good)',
  bad: 'var(--ui-bad)',
  scrim: 'var(--ui-scrim)',
  shadow: 'var(--ui-shadow)',
};

export const FELT = {
  text: 'var(--felt-text)',
  soft: 'var(--felt-soft)',
  line: 'var(--felt-line)',
  glow: 'var(--felt-glow)',
  chip: 'var(--felt-chip)',
};

export const TILE = {
  faceA: 'var(--tile-face-a)',
  faceB: 'var(--tile-face-b)',
  edge: 'var(--tile-edge)',
  side: 'var(--tile-side)',
  backA: 'var(--tile-back-a)',
  backB: 'var(--tile-back-b)',
  backRim: 'var(--tile-back-rim)',
  ink: 'var(--tile-ink)',
  red: 'var(--tile-red)',
  green: 'var(--tile-green)',
  blue: 'var(--tile-blue)',
  gold: 'var(--tile-gold)',
  pink: 'var(--tile-pink)',
  purple: 'var(--tile-purple)',
  index: 'var(--tile-index)',
  shine: 'var(--tile-shine)',
  shadow: 'var(--tile-shadow)',
};

export const FONT = {
  body: 'var(--kit-font)',
  display: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
  cjk: '"Noto Serif CJK TC", "Noto Serif CJK SC", "Songti TC", "Songti SC", "PMingLiU", "MingLiU", "SimSun", "STSong", serif',
};

export function signedPoints(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `\u2212${Math.abs(n)}` : '0';
}
