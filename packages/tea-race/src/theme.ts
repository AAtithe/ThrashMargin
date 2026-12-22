/**
 * The Tea Race's visual identity, in one place.
 *
 * Two chart treatments were mocked up and shown before any of this was built (the lesson this repo
 * has now learned three times over on Niccolo's map: prototype a look, get a reaction, then write
 * the code). Both are kept here and `CHART_STYLE` picks between them — switching the whole board
 * is one word, so neither direction is wasted work.
 *
 * The surrounding UI palette is deliberately NOT a third scheme. It is the ship's-log chrome the
 * chart sits inside: dark slate ground, brass and verdigris for the two things that matter most
 * (money and the sea), warm paper for text. Slab serif for display, because a 19th-century
 * shipping notice is exactly what a commission card is.
 */

import { CAPTAIN_COLOURS } from './sim/rules';

export type ChartStyleName = 'engraver' | 'printed';

export interface ChartPalette {
  sea: string;
  land: string;
  coast: string;
  graticule: string;
  equator: string;
  /** A sea leg nobody is currently sailing. */
  route: string;
  /** The leg a selected ship is running. */
  routeLive: string;
  port: string;
  portHome: string;
  /** A port named by one of the five face-up commissions. */
  portContract: string;
  label: string;
  labelHalo: string;
  distance: string;
  /** A leg whose prevailing wind is fair this season. */
  windFair: string;
  /** A leg that has to be beaten against. */
  windFoul: string;
  /** Waters that carry a piracy rating. */
  piracy: string;
  /** The Great Tea Race: the tea ports, the finish, a ship carrying the new season. */
  tea: string;
  /** Ships damaged by driving or a reef. */
  damage: string;
}

export const CHART_PALETTES: Record<ChartStyleName, ChartPalette> = {
  // Dark, high-contrast, bone coastline on near-black water.
  engraver: {
    sea: '#0a151a',
    land: '#16242b',
    coast: '#e2d3ae',
    graticule: '#1f3540',
    equator: '#2c4a58',
    route: '#3f5f6b',
    routeLive: '#d98f3c',
    port: '#e8d9b4',
    portHome: '#d98f3c',
    portContract: '#6fb0a4',
    label: '#cfc3a4',
    labelHalo: '#0a151a',
    distance: '#5d7684',
    windFair: '#7fb069',
    windFoul: '#c2606a',
    piracy: '#c2606a',
    tea: '#e0ae55',
    damage: '#e0707a',
  },
  // Pale, like a printed board on a table.
  printed: {
    sea: '#b9c8c6',
    land: '#e7dcc0',
    coast: '#6d6046',
    graticule: '#a8b8b6',
    equator: '#8b9c99',
    route: '#8a7f68',
    routeLive: '#a8342f',
    port: '#3a3226',
    portHome: '#a8342f',
    portContract: '#2c6f66',
    label: '#2f2a20',
    labelHalo: '#dfe6e4',
    distance: '#7d7159',
    windFair: '#2f6b3a',
    windFoul: '#a8342f',
    piracy: '#8c2b26',
    tea: '#9a6b12',
    damage: '#b3261e',
  },
};

/** Change this one word to reskin the entire board. */
export const CHART_STYLE: ChartStyleName = 'printed';

export const CHART = CHART_PALETTES[CHART_STYLE];

/** The chrome the chart sits in. */
/*
 * Every colour below is a CSS variable reference; the light and dark values live in styles.css and
 * lib/colorScheme.ts picks between them. Never append hex alpha (`${UI.bad}55`): add a token.
 */
export const UI = {
  ground: 'var(--ui-ground)',
  panel: 'var(--ui-panel)',
  panelRaised: 'var(--ui-panel-raised)',
  rule: 'var(--ui-rule)',
  ruleStrong: 'var(--ui-rule-strong)',

  text: 'var(--ui-text)',
  textSoft: 'var(--ui-text-soft)',
  textFaint: 'var(--ui-text-faint)',

  brass: 'var(--ui-brass)',
  verdigris: 'var(--ui-verdigris)',
  ensign: 'var(--ui-ensign)',

  /** Semantic, and separate from the accent hue above. */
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
} as const;

/**
 * The Command Deck HUD (tea-race-command-deck-design.md): a golden-age-of-sail chart table, carved
 * wood and brass around a parchment face. Values, light and dark, are in styles.css. HUD text goes
 * in hudText / hudTextSoft / hudAccent / gain / loss on hudPanel or hudSlot; onWood on wood; onSeal
 * on seal; woodEdge on brass. Those pairs are checked to WCAG AA in both modes.
 */
export const HUD = {
  seaDeep: 'var(--tr-sea-deep)',
  seaMid: 'var(--tr-sea-mid)',
  seaShallow: 'var(--tr-sea-shallow)',
  seaFoam: 'var(--tr-sea-foam)',
  sand: 'var(--tr-sand)',
  jungle: 'var(--tr-jungle)',
  jungleDark: 'var(--tr-jungle-dark)',
  wood: 'var(--tr-wood)',
  woodDark: 'var(--tr-wood-dark)',
  woodEdge: 'var(--tr-wood-edge)',
  woodGrain: 'var(--tr-wood-grain)',
  woodShine: 'var(--tr-wood-shine)',
  brass: 'var(--tr-brass)',
  brassBright: 'var(--tr-brass-bright)',
  rope: 'var(--tr-rope)',
  ropeDark: 'var(--tr-rope-dark)',
  seal: 'var(--tr-seal)',
  sealDark: 'var(--tr-seal-dark)',
  hudPanel: 'var(--tr-hud-panel)',
  hudSlot: 'var(--tr-hud-slot)',
  hudText: 'var(--tr-hud-text)',
  hudTextSoft: 'var(--tr-hud-text-soft)',
  hudAccent: 'var(--tr-hud-accent)',
  onWood: 'var(--tr-on-wood)',
  onSeal: 'var(--tr-on-seal)',
  gain: 'var(--tr-gain)',
  loss: 'var(--tr-loss)',
  select: 'var(--tr-select)',
  selectGlow: 'var(--tr-select-glow)',
  gainGlow: 'var(--tr-gain-glow)',
  lossGlow: 'var(--tr-loss-glow)',
  floatHalo: 'var(--tr-float-halo)',
  hudShadow: 'var(--tr-hud-shadow)',
  sky: 'var(--tr-sky)',
  skyHigh: 'var(--tr-sky-high)',
  sail: 'var(--tr-sail)',
  sailShade: 'var(--tr-sail-shade)',
  card: 'var(--tr-card)',
  cardRaised: 'var(--tr-card-raised)',
  hairline: 'var(--tr-hairline)',
  hairlineSoft: 'var(--tr-hairline-soft)',
  btnTop: 'var(--tr-btn-top)',
  btnBottom: 'var(--tr-btn-bottom)',
  // Round 13: a disabled command's muted lacquer, its label and its reason (AA on both stops).
  btnOffTop: 'var(--tr-btn-off-top)',
  btnOffBottom: 'var(--tr-btn-off-bottom)',
  btnOffText: 'var(--tr-btn-off-text)',
  btnOffReason: 'var(--tr-btn-off-reason)',
  chip: 'var(--tr-chip)',
  coin: 'var(--tr-coin)',
  coinDark: 'var(--tr-coin-dark)',
  specular: 'var(--tr-specular)',
  shadowContact: 'var(--tr-shadow-contact)',
  shadowAmbient: 'var(--tr-shadow-ambient)',
  quietRule: 'var(--tr-quiet-rule)',
  sealGlow: 'var(--tr-seal-glow)',
  fontDisplay: 'var(--tr-font-display)',
  fontUi: 'var(--tr-font-ui)',
  // Round four (tea-race-element-design.md 2.3): two-tone marks on the sea, the chart's own colours
  // in both modes (they replace CHART), 
  selectEdge: 'var(--tr-select-edge)',
  labelHalo: 'var(--tr-label-halo)',
  tea: 'var(--tr-tea)',
  teaInk: 'var(--tr-tea-ink)',
  race: 'var(--tr-race)',
  damage: 'var(--tr-damage)',
  storm: 'var(--tr-storm)',
  stormInk: 'var(--tr-storm-ink)',
  lightning: 'var(--tr-lightning)',
  pirate: 'var(--tr-pirate)',
  pirateBone: 'var(--tr-pirate-bone)',
  pirateLane: 'var(--tr-pirate-lane)',
  wind: 'var(--tr-wind)',
  calm: 'var(--tr-calm)',
  errand: 'var(--tr-errand)',
  rivalRing: 'var(--tr-rival-ring)',
  seaAbyss: 'var(--tr-sea-abyss)',
  reliefLight: 'var(--tr-relief-light)',
  reliefShade: 'var(--tr-relief-shade)',
  landShadow: 'var(--tr-land-shadow)',
  /** A fort's stone on the chart: lit in dark mode so forts stand off the land. */
  fortStone: 'var(--tr-fort-stone)',
  /** The minimap's veil over the chart off screen. */
  minimapVeil: 'var(--tr-minimap-veil)',
} as const;

/**
 * A captain's colour as TEXT (tea-race-element-design.md 2.5). The seat colours are identity fills,
 * written into the save; as text on a light card they fall to 2.1 to 3.7:1. A name is coloured with
 * its seat's ink token instead (AA in both modes); a colour that is not a seat colour gets the HUD's
 * own text colour. Never colour a name with the raw hex.
 */
const SEAT_HEX = CAPTAIN_COLOURS.map(c => c.toLowerCase());
export function captainInk(colour: string | null | undefined): string {
  const i = colour ? SEAT_HEX.indexOf(colour.toLowerCase()) : -1;
  return i >= 0 ? `var(--tr-cap-ink-${i + 1})` : HUD.hudText;
}

/*
 * Two voices (round two of the Command Deck): a refined book serif for names and headings, and a
 * humanist sans for everything read at a glance, figures tabular (styles.css sets tabular-nums on
 * the body). `body` and `data` are kept as names and now point at the sans, so no screen keeps a
 * third voice; nothing in the HUD is monospace any more. The same stacks are --tr-font-display and
 * --tr-font-ui in styles.css.
 */
const DISPLAY_STACK = '"Iowan Old Style", "Charter", "Bitstream Charter", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
const UI_STACK = '"Seravek", "Avenir Next", "Segoe UI Variable Text", "Segoe UI", Inter, "Noto Sans", Ubuntu, Cantarell, system-ui, sans-serif';

export const FONT = {
  display: DISPLAY_STACK,
  ui: UI_STACK,
  body: UI_STACK,
  data: UI_STACK,
} as const;

export const money = (n: number) => `£${n.toLocaleString('en-GB')}`;
