/**
 * The game's palette as CSS variable references. The values, one set per mode, are in styles.css; never put
 * a hex colour in a component. (The drawn dale, game/, keeps daylight colours in both modes by design.)
 */
export const UI = {
  ground: 'var(--ui-ground)',
  panel: 'var(--ui-panel)',
  raised: 'var(--ui-panel-raised)',
  rule: 'var(--ui-rule)',
  text: 'var(--ui-text)',
  soft: 'var(--ui-text-soft)',
  faint: 'var(--ui-text-faint)',
  accent: 'var(--ui-accent)',
  bad: 'var(--ui-bad)',
};
