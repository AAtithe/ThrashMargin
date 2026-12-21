/**
 * The living chart's colours, as CSS variable references with a fallback each. The values for
 * light and dark live in styles.css (`--tr-*`); the fallbacks only show if a token is missing, so
 * the chart never renders as black shapes. Never append hex alpha to one of these: use opacity.
 *
 * The MARK tokens below are set in both blocks of styles.css; the fallbacks are their light values.
 */
export const SEA = {
  deep: 'var(--tr-sea-deep, #1d5878)',
  mid: 'var(--tr-sea-mid, #2c86a6)',
  shallow: 'var(--tr-sea-shallow, #5cc6c2)',
  foam: 'var(--tr-sea-foam, #eef8f1)',
  /** The far ocean (Southern Ocean, mid-Pacific): read by the bake for the deep-water band. */
  abyss: 'var(--tr-sea-abyss, #154866)',
} as const;

export const LANDC = {
  sand: 'var(--tr-sand, #e9d39e)',
  jungle: 'var(--tr-jungle, #4d8038)',
  jungleDark: 'var(--tr-jungle-dark, #2c5424)',
} as const;

export const KIT = {
  wood: 'var(--tr-wood, #8a5a32)',
  woodDark: 'var(--tr-wood-dark, #5c381b)',
  woodEdge: 'var(--tr-wood-edge, #3a2210)',
  brass: 'var(--tr-brass, #c8963a)',
  brassBright: 'var(--tr-brass-bright, #e8c574)',
  rope: 'var(--tr-rope, #c9a86a)',
  seal: 'var(--tr-seal, #b3302a)',
  gain: 'var(--tr-gain, #2c6527)',
  loss: 'var(--tr-loss, #a12d27)',
  select: 'var(--tr-select, #f2c94c)',
  sail: 'var(--tr-sail, #fbf4e2)',
  sailShade: 'var(--tr-sail-shade, #ddcca6)',
  coin: 'var(--tr-coin, #e3b44a)',
} as const;

/** Marks on the sea and the chart's own furniture (the MARK tokens: section 2.3 of the bible). */
export const MARK = {
  /** Dark keyline under the selection ring and every two-tone mark on water (principle 9). */
  selectEdge: 'var(--tr-select-edge, #3a2210)',
  /** Halo behind chart names and figures. */
  labelHalo: 'var(--tr-label-halo, rgba(248,241,224,.86))',
  /** Piratical lane dashes. */
  pirateLane: 'var(--tr-pirate-lane, #4a0f0b)',
  /** Fair-wind chevron face (over a selectEdge keyline). */
  wind: 'var(--tr-wind, #e8c574)',
  /** Becalmed circle. */
  calm: 'var(--tr-calm, #a12d27)',
  /** Tea: race pennants, tea crates, renown stars, the race-port flag. */
  tea: 'var(--tr-tea, #f3c35a)',
  /** The race's own colour: the finish flag's light squares. */
  race: 'var(--tr-race, #f3c35a)',
  /** Damage cross and torn sail. */
  damage: 'var(--tr-damage, #b3261e)',
  storm: 'var(--tr-storm, #eef2f4)',
  stormInk: 'var(--tr-storm-ink, #3d4a57)',
  lightning: 'var(--tr-lightning, #fff6c8)',
  pirate: 'var(--tr-pirate, #1e1410)',
  pirateBone: 'var(--tr-pirate-bone, #efe3c6)',
  /** Admiralty dispatch pennant. */
  errand: 'var(--tr-errand, #2f6fb8)',
  /** Hover ring on a rival's ship. */
  rivalRing: 'var(--tr-rival-ring, #fff6e2)',
  /** A struck port's grey flag. */
  struck: 'var(--tr-struck, #8b8f93)',
  /**
   * A fort's stone (walls and towers). The rope colour in light; in dark the rope token is dimmed for
   * the HUD's wood and the forts sank into the dark land, so the chart keeps a lit stone of its own.
   */
  fortStone: 'var(--tr-fort-stone, #c9a86a)',
} as const;

/**
 * One ink line for everything drawn on the chart at sprite scale (bible 2.10): 0.6 for outlines,
 * 0.8 for masts and spars, 0.9 for flagpoles. Ships, landmarks and forts all read these.
 */
export const LINE = { ink: KIT.woodEdge, w: 0.6, spar: 0.8, pole: 0.9 } as const;

/**
 * Mode-aware defaults for the chart tokens styles.css does not carry (a struck port's grey flag, a fort's stone),
 * in a cascade layer so that any value set in styles.css wins. Injected by MapStyles. Every other
 * chart token lives in both blocks of styles.css.
 */
export const CHART_TOKEN_DEFAULTS = `
@layer tr-chart-defaults{
:root{--tr-struck:#8b8f93;--tr-fort-stone:#c9a86a}
:root[data-theme="dark"]{--tr-struck:#7d858c;--tr-fort-stone:#bf9f68}
}`;
