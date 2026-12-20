/**
 * The living chart's colours, as CSS variable references with a fallback each. The values for
 * light and dark live in styles.css (`--tr-*`); the fallbacks only show if a token is missing, so
 * the chart never renders as black shapes. Never append hex alpha to one of these: use opacity.
 */
export const SEA = {
  deep: 'var(--tr-sea-deep, #0f3b57)',
  mid: 'var(--tr-sea-mid, #1b5f7e)',
  shallow: 'var(--tr-sea-shallow, #3fa7a8)',
  foam: 'var(--tr-sea-foam, #e9f4ef)',
} as const;

export const LANDC = {
  sand: 'var(--tr-sand, #e6cf98)',
  jungle: 'var(--tr-jungle, #5f8f4a)',
  jungleDark: 'var(--tr-jungle-dark, #3d6633)',
} as const;

export const KIT = {
  wood: 'var(--tr-wood, #8a5a33)',
  woodDark: 'var(--tr-wood-dark, #4e3020)',
  brass: 'var(--tr-brass, #b8893a)',
  brassBright: 'var(--tr-brass-bright, #e8c060)',
  rope: 'var(--tr-rope, #c9a96e)',
  seal: 'var(--tr-seal, #a8342f)',
  gain: 'var(--tr-gain, #3f9d4f)',
  loss: 'var(--tr-loss, #c4453c)',
  select: 'var(--tr-select, #7fe3c4)',
} as const;
