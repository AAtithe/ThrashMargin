/**
 * The House of Niccolò's icon set: small illustrated pictures for the goods, the buildings, the
 * units and troops, and the figures in the header. Original drawings on a 24-unit grid, bold enough
 * to read at 16 to 20 pixels.
 *
 * Every colour is a CSS variable (`--ic-*`, defined in both the light and the dark block of
 * styles.css), so an icon is drawn in daylight or candlelight with the rest of the screen. The
 * outline is `--ic-line`; the "chrome" glyphs (speed controls) draw in `currentColor` instead, so
 * they follow the text of the button they sit in.
 *
 * An icon is decorative (aria-hidden) unless it is given a `title`, which makes it an image with
 * that accessible name. Next to a word that already says the same thing, leave the title off.
 */
import type { CSSProperties, ReactNode } from 'react';

const C = {
  line: 'var(--ic-line)',
  gold: 'var(--ic-gold)',
  goldDark: 'var(--ic-gold-dark)',
  goldHi: 'var(--ic-gold-hi)',
  paper: 'var(--ic-paper)',
  ink: 'var(--ic-ink)',
  red: 'var(--ic-red)',
  wine: 'var(--ic-wine)',
  blue: 'var(--ic-blue)',
  sea: 'var(--ic-sea)',
  green: 'var(--ic-green)',
  wood: 'var(--ic-wood)',
  woodLight: 'var(--ic-wood-light)',
  wool: 'var(--ic-wool)',
  stone: 'var(--ic-stone)',
  plaster: 'var(--ic-plaster)',
  roof: 'var(--ic-roof)',
  steel: 'var(--ic-steel)',
  steelDark: 'var(--ic-steel-dark)',
  fur: 'var(--ic-fur)',
  furDark: 'var(--ic-fur-dark)',
  fish: 'var(--ic-fish)',
  glass: 'var(--ic-glass)',
  glassHi: 'var(--ic-glass-hi)',
  silk: 'var(--ic-silk)',
  silkDark: 'var(--ic-silk-dark)',
  dye: 'var(--ic-dye)',
  clay: 'var(--ic-clay)',
  sack: 'var(--ic-sack)',
  spice: 'var(--ic-spice)',
  sand: 'var(--ic-sand)',
  skin: 'var(--ic-skin)',
  cloak: 'var(--ic-cloak)',
  smoke: 'var(--ic-smoke)',
  crest: 'var(--ic-crest)',
} as const;

/** A thin inner line (folds, staves, text on a page). */
const thin = { strokeWidth: 0.9 } as const;

/** Wool: a fleece drawn as overlapping bumps, outlined once round the outside. */
function fleece(): ReactNode {
  const blobs: [number, number, number][] = [[7.4, 13.2, 4.2], [12, 9, 4.6], [16.6, 13.2, 4.2], [12, 16.4, 4.4]];
  return (
    <>
      {blobs.map(([x, y, r], i) => <circle key={`o${i}`} cx={x} cy={y} r={r} strokeWidth={1.7} />)}
      {blobs.map(([x, y, r], i) => <circle key={`f${i}`} cx={x} cy={y} r={r - 0.85} fill={C.wool} stroke="none" />)}
      <path d="M9.6 12.4c.9-1.1 2.5-1.1 3.1.3M12.6 16c1-.8 2.3-.6 2.7.6M14.6 10.6c.8-.6 1.8-.4 2.1.5" {...thin} />
    </>
  );
}

const ICONS = {
  // ------------------------------------------------------------------ goods
  wool: fleece(),
  cloth: (
    <>
      <path d="M3 7.5h13.5v10H3z" fill={C.red} />
      <path d="M6.8 7.5v10M10.6 7.5v10" stroke={C.wool} strokeWidth={1.1} />
      <ellipse cx="16.5" cy="12.5" rx="3.2" ry="5" fill={C.red} />
      <ellipse cx="16.5" cy="12.5" rx="1.3" ry="2.3" fill={C.wine} {...thin} />
      <path d="M3 17.5l2.4 3.4 2.6-3.4" fill={C.red} />
    </>
  ),
  alum: (
    <>
      <path d="M9 3.5l5 3v10.5l-5 3.2-5-3.2V6.5z" fill={C.wool} />
      <path d="M4 6.5l5 3 5-3M9 9.5v10.7" {...thin} />
      <path d="M17.2 9.5l3 2v7l-3 2-2.8-1.9" fill={C.glassHi} />
      <path d="M14.4 11.4l2.8-1.9M17.2 9.5v11" {...thin} />
    </>
  ),
  dyes: (
    <>
      <path d="M13.5 10.5l5.5-7.5" stroke={C.wood} strokeWidth={2.2} />
      <path d="M13.5 10.5l5.5-7.5" {...thin} />
      <path d="M3 11.5h18c0 5-4 9-9 9s-9-4-9-9z" fill={C.clay} />
      <ellipse cx="12" cy="11.5" rx="9" ry="2.6" fill={C.dye} />
      <path d="M7 15.8c1.6.9 3.2 1.2 5 1.2" {...thin} />
    </>
  ),
  wine: (
    <>
      <path d="M6 3.5h12c1.6 5.5 1.6 11.5 0 17H6c-1.6-5.5-1.6-11.5 0-17z" fill={C.wood} />
      <path d="M10 3.5c-.7 5.5-.7 11.5 0 17M14 3.5c.7 5.5.7 11.5 0 17" {...thin} />
      <path d="M5.1 7.7h13.8M5.1 16.3h13.8" strokeWidth={1.6} />
      <circle cx="12" cy="12" r="1.8" fill={C.wine} />
    </>
  ),
  salt: (
    <>
      <path d="M2.5 19.5c2-6.5 5.2-10.5 9.5-10.5s7.5 4 9.5 10.5z" fill={C.wool} />
      <path d="M8.5 14.5h1.6v1.6H8.5zM12.6 12.4h1.6V14h-1.6zM14.6 16.2h1.6v1.6h-1.6zM10.4 17.4h1.4v1.4h-1.4z" {...thin} fill={C.glassHi} />
      <path d="M1.8 20.2h20.4" />
    </>
  ),
  silk: (
    <>
      <path d="M3 13.5c3-3 6 3 9 0s6 3 9 0v4c-3 3-6-3-9 0s-6-3-9 0z" fill={C.silkDark} />
      <path d="M3 6.5c3-3 6 3 9 0s6 3 9 0v6c-3 3-6-3-9 0s-6-3-9 0z" fill={C.silk} />
      <path d="M5 9.2c2-1.4 4 1.4 6 0M14 9.2c2-1.4 3.6 1.2 5 .2" stroke={C.wool} strokeWidth={1} />
    </>
  ),
  spices: (
    <>
      <path d="M7.5 9.5c-3.2 3-3.2 11 4.5 11s7.7-8 4.5-11z" fill={C.sack} />
      <path d="M7.5 9.5L6 5.8l3 1.6 3-2.6 3 2.6 3-1.6-1.5 3.7z" fill={C.spice} />
      <path d="M7.4 9.6h9.2" stroke={C.red} strokeWidth={1.6} />
      <circle cx="19.6" cy="19.4" r="1.3" fill={C.spice} />
      <circle cx="21.4" cy="17.2" r="1" fill={C.spice} />
      <circle cx="4.2" cy="19.8" r="1.1" fill={C.spice} />
    </>
  ),
  sugar: (
    <>
      <path d="M11 3.6c.5-1 1.5-1 2 0L18 16H6z" fill={C.wool} />
      <path d="M6 16h12l1.2 4.6H4.8z" fill={C.blue} />
      <path d="M5.4 18.2h13.2" stroke={C.wool} strokeWidth={1} />
      <path d="M10.4 7.5c-.6 2-1.1 4-1.4 6" stroke={C.glassHi} strokeWidth={1} />
    </>
  ),
  gold: (
    <>
      <path d="M2.4 20l1.9-4.6h7.2l1.9 4.6z" fill={C.gold} />
      <path d="M11.4 20l1.9-4.6h7.2l1.9 4.6z" fill={C.gold} />
      <path d="M6.9 15.2l1.9-4.6h7.2l1.9 4.6z" fill={C.gold} />
      <path d="M5.2 16.6h5.4M14.2 16.6h5.4M9.7 11.8h5.4" stroke={C.goldHi} strokeWidth={1} />
      <path d="M18.6 5.2l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" fill={C.goldHi} {...thin} />
    </>
  ),
  furs: (
    <>
      <path d="M8 3c1 1.6 2.8 2.2 4 2.2S15 4.6 16 3c1.1 1.9 1 3.1.2 4.2L19.4 9l-1.2 3 1.2 3-3.1 1 .9 4.2c-1.2.1-3-.1-4.1-1L12 22l-1.1-2.8c-1.1.9-2.9 1.1-4.1 1l.9-4.2-3.1-1 1.2-3-1.2-3 3.2-1.8C7 6.1 6.9 4.9 8 3z" fill={C.fur} />
      <path d="M12 6.2v12.4" stroke={C.furDark} strokeWidth={2} />
      <path d="M12 6.2v12.4" {...thin} />
    </>
  ),
  stockfish: (
    <>
      <path d="M3.5 12c3-4.2 9.5-5.2 13.5-2l4-3.2-1 5.2 1 5.2-4-3.2c-4 3.2-10.5 2.2-13.5-2z" fill={C.fish} />
      <circle cx="7.2" cy="11.4" r="0.95" fill={C.line} stroke="none" />
      <path d="M9.6 9.4c.9 1.6.9 3.6 0 5.2M12.4 10.4l1.6 1.6-1.6 1.6" {...thin} />
      <path d="M3.5 12H1.8" strokeWidth={1.2} />
    </>
  ),
  glass: (
    <>
      <path d="M6.8 3h10.4c0 5.2-2.1 8.4-5.2 8.4S6.8 8.2 6.8 3z" fill={C.glass} />
      <path d="M12 11.4v6" strokeWidth={1.7} />
      <path d="M7.6 20.6c.8-2.4 8-2.4 8.8 0z" fill={C.glass} />
      <path d="M9 4.8c.1 2 .7 3.6 1.7 4.4" stroke={C.glassHi} strokeWidth={1.2} />
    </>
  ),
  arms: (
    <>
      <path d="M5.5 15.5c0-7 2.8-11.5 6.5-11.5s6.5 4.5 6.5 11.5z" fill={C.steel} />
      <path d="M8.2 10.4h7.6M12 10.4v5.1" stroke={C.steelDark} strokeWidth={2.2} />
      <path d="M3.6 20c2-1 3.2-2 3.2-4.5h10.4c0 2.5 1.2 3.5 3.2 4.5z" fill={C.steelDark} />
      <path d="M9 6.3c.8-.9 1.8-1.3 3-1.3" stroke={C.glassHi} strokeWidth={1} />
    </>
  ),

  // ------------------------------------------------------------------ buildings
  agency: (
    <>
      <path d="M4 11h12v9.5H4z" fill={C.plaster} />
      <path d="M2.4 11.4L10 4.2l7.6 7.2z" fill={C.roof} />
      <path d="M8.5 15h3v5.5h-3z" fill={C.wood} />
      <path d="M16 13.4h4.2M19.2 13.4v1.6" strokeWidth={1.2} />
      <path d="M17.4 15h3.6v2.8h-3.6z" fill={C.gold} />
      <path d="M5.4 13h2v1.8h-2z" fill={C.glass} {...thin} />
    </>
  ),
  workshop: (
    <>
      <path d="M14 5.5h3v6h-3z" fill={C.roof} />
      <path d="M15.4 4.2c-1-1 .9-1.8 0-3M18.4 4c1-1-.7-2 .9-3" stroke={C.smoke} strokeWidth={1.2} />
      <path d="M3 12h13v8.5H3z" fill={C.plaster} />
      <path d="M1.8 12.4L9.5 6l7.7 6.4z" fill={C.roof} />
      <path d="M5 14.2h3.2v3H5z" fill={C.gold} />
      <path d="M10.4 15h4v5.5h-4z" fill={C.wood} />
      <path d="M19 20.5v-6l2.6 1.4v4.6" fill={C.stone} {...thin} />
    </>
  ),
  bank: (
    <>
      <path d="M2 9.2L12 4l10 5.2z" fill={C.stone} />
      <path d="M3 9.2h18v2H3z" fill={C.stone} />
      <path d="M4.6 11.2h2v6.8h-2zM9 11.2h2v6.8H9zM13 11.2h2v6.8h-2zM17.4 11.2h2v6.8h-2z" fill={C.plaster} />
      <path d="M2.4 18h19.2v2.6H2.4z" fill={C.stone} />
      <circle cx="12" cy="7.4" r="1.4" fill={C.gold} {...thin} />
    </>
  ),
  shipyard: (
    <>
      <path d="M19 20.6V4.6M19 4.6h-6.4M13.6 4.6v3.6" strokeWidth={1.6} />
      <path d="M12.8 8.2c0 1 1.6 1 1.6 0" {...thin} />
      <path d="M6 15V10.6M8.8 15V9.6M11.6 15V9.6M14.4 15v-4.4" stroke={C.wood} strokeWidth={1.6} />
      <path d="M2.4 15h13.8l-2.2 4.2H4.8z" fill={C.wood} />
      <path d="M1.6 21h21" strokeWidth={1.4} />
    </>
  ),
  barracks: (
    <>
      <path d="M12 5V1.4" strokeWidth={1.2} />
      <path d="M12.2 1.4h4l-1 1.3 1 1.3h-4z" fill={C.red} {...thin} />
      <path d="M5.5 8.2V5h2.6v2h2.4V5h3v2h2.4V5h2.6v3.2z" fill={C.stone} />
      <path d="M6 8.2h12v12.3H6z" fill={C.stone} />
      <path d="M10 20.5v-3.2a2 2 0 0 1 4 0v3.2z" fill={C.wood} />
      <path d="M8.4 11h1.6v2.4H8.4zM14 11h1.6v2.4H14z" fill={C.line} stroke="none" />
    </>
  ),

  // ------------------------------------------------------------------ units
  mule: (
    <>
      <path d="M19.4 10.8c1.6.2 2 2.4 1.4 4.6" strokeWidth={1.3} />
      <path d="M8.5 15v5.2M10.8 15.2v5M16.2 15.2v5M18.4 15v5.2" strokeWidth={1.8} />
      <ellipse cx="13.6" cy="12.4" rx="6.2" ry="3.6" fill={C.fur} />
      <path d="M8.6 11.6L5.4 7.3 3 8.2l.6 2.6 2.4 1.2 2.6 1.4z" fill={C.fur} />
      <path d="M5 7.4l-.5-3.4 1.7 2.6M6 7l.8-3.2.4 3" fill={C.fur} {...thin} />
      <rect x="10.2" y="6.4" width="7.4" height="5" rx="1.2" fill={C.sack} />
      <path d="M13.9 6.4v5" {...thin} />
    </>
  ),
  cog: (
    <>
      <path d="M12 13.4V2.6" strokeWidth={1.6} />
      <path d="M6.8 4.2h10.4c.6 2.6.6 5.4 0 8H6.8c-.6-2.6-.6-5.4 0-8z" fill={C.wool} />
      <path d="M12 4.2v8M7 8.2h10" stroke={C.red} strokeWidth={1.3} />
      <path d="M2.6 13.4h18.8l-2.6 5H5.2z" fill={C.wood} />
      <path d="M2.6 13.4v-2.2h4.2v2.2M17.2 13.4v-2.2h4.2v2.2" fill={C.wood} {...thin} />
      <path d="M1.6 21c2-1 4 1 6.1 0s4 1 6.1 0 4 1 6.1 0" stroke={C.sea} strokeWidth={1.4} />
    </>
  ),
  galley: (
    <>
      <path d="M13.2 13V3.6" strokeWidth={1.4} />
      <path d="M7.2 11.6L19.4 2.6l-6 9.8z" fill={C.wool} />
      <path d="M6 16.2l-2 4M9 16.2l-1.4 4M12 16.2l-.8 4M15 16.2l-.2 4M18 16.2l.4 4" strokeWidth={1.3} />
      <path d="M1.6 12.8h20.8l-3 3.8H5z" fill={C.wood} />
      <path d="M1.6 12.8L.8 11.2" strokeWidth={1.3} />
    </>
  ),
  company: (
    <>
      <path d="M5.8 3.2h13.4l-3 4 3 4H5.8z" fill={C.red} />
      <circle cx="11" cy="7.2" r="1.9" fill={C.gold} {...thin} />
      <path d="M5 3.4V22" stroke={C.wood} strokeWidth={2.4} />
      <path d="M5 3.4V22" {...thin} />
      <path d="M5 .9l-1.3 2.4h2.6z" fill={C.steel} {...thin} />
    </>
  ),
  agent: (
    <>
      <path d="M12 2.8c-4.2 0-6.4 3.6-6.4 7.8v10.6h12.8V10.6c0-4.2-2.2-7.8-6.4-7.8z" fill={C.cloak} />
      <path d="M9 10.6c0-1.9 1.3-3.2 3-3.2s3 1.3 3 3.2c0 1.9-1.4 3.2-3 3.2s-3-1.3-3-3.2z" fill={C.skin} />
      <path d="M13 15.2h6.4v4.4H13z" fill={C.paper} />
      <circle cx="16.2" cy="17.4" r="1.1" fill={C.red} stroke="none" />
    </>
  ),

  // ------------------------------------------------------------------ troops
  lance: (
    <>
      <path d="M3.4 20.6L18.2 5.8" stroke={C.wood} strokeWidth={2.4} />
      <path d="M3.4 20.6L18.2 5.8" {...thin} />
      <path d="M21 3l-1.3 4.2-2.9-2.9z" fill={C.steel} />
      <path d="M15.4 8.6l4.2 2.4-2.6.3 1.8 2.1-4.6-1.6z" fill={C.red} />
      <path d="M5.2 15.6l3.2 3.2-4.4 1.2z" fill={C.steel} />
    </>
  ),
  crossbow: (
    <>
      <path d="M12 6.4V21.4" stroke={C.wood} strokeWidth={2.6} />
      <path d="M12 6.4V21.4" {...thin} />
      <path d="M2.6 10.4c5.4-4.6 13.4-4.6 18.8 0" stroke={C.steelDark} strokeWidth={2.2} />
      <path d="M2.6 10.4L12 13.4l9.4-3" strokeWidth={1} />
      <path d="M12 13.4V2.4M10.6 3.8L12 2.2l1.4 1.6" stroke={C.line} strokeWidth={1.3} />
    </>
  ),
  handgun: (
    <>
      <path d="M2.8 20.4l9.4-7.4" stroke={C.wood} strokeWidth={2.4} />
      <path d="M2.8 20.4l9.4-7.4" {...thin} />
      <rect x="9.6" y="8.8" width="10.6" height="3.8" rx="1" transform="rotate(-38 14.9 10.7)" fill={C.steel} />
      <circle cx="20.4" cy="4.8" r="1.7" fill={C.smoke} {...thin} />
      <circle cx="22" cy="2.6" r="1.1" fill={C.smoke} {...thin} />
    </>
  ),
  gun: (
    <>
      <path d="M11.8 16.4l9.4 4" stroke={C.wood} strokeWidth={2.4} />
      <rect x="2.4" y="7.4" width="15.6" height="5.4" rx="2.2" transform="rotate(-14 10.2 10.1)" fill={C.steelDark} />
      <path d="M3.4 7.6l.9 4.8" stroke={C.steel} strokeWidth={1.4} />
      <circle cx="9.4" cy="16.2" r="4.2" fill={C.wood} />
      <path d="M9.4 12v8.4M5.2 16.2h8.4" {...thin} />
      <circle cx="9.4" cy="16.2" r="1" fill={C.line} stroke="none" />
    </>
  ),

  // ------------------------------------------------------------------ the house's figures
  ducats: (
    <>
      <ellipse cx="8.4" cy="18.6" rx="6" ry="2.2" fill={C.goldDark} />
      <ellipse cx="8.4" cy="16.4" rx="6" ry="2.2" fill={C.gold} />
      <ellipse cx="8.4" cy="13.8" rx="6" ry="2.2" fill={C.gold} />
      <circle cx="16.6" cy="10" r="5.6" fill={C.gold} />
      <circle cx="16.6" cy="10" r="3.6" stroke={C.goldDark} strokeWidth={1} />
      <path d="M16.6 7.6v4.6M15 9.2c.6.3 1.1.8 1.6 1.4.5-.6 1-1.1 1.6-1.4" strokeWidth={1} />
    </>
  ),
  debt: (
    <>
      <path d="M5 3h10l4 4v14H5z" fill={C.paper} />
      <path d="M15 3v4h4" fill={C.paper} {...thin} />
      <path d="M8 9h6M8 12h8M8 15h4.4" stroke={C.ink} strokeWidth={1} />
      <circle cx="15.4" cy="17.4" r="2.8" fill={C.red} />
      <path d="M14.2 17.4h2.4" stroke={C.wool} strokeWidth={1} />
    </>
  ),
  worth: (
    <>
      <path d="M3 10.4c0-4 3-5.4 9-5.4s9 1.4 9 5.4z" fill={C.woodLight} />
      <path d="M3 10.4h18v9.6H3z" fill={C.wood} />
      <path d="M8 5.6V20M16 5.6V20" stroke={C.gold} strokeWidth={1.8} />
      <path d="M10.4 10.4h3.2v3.6h-3.2z" fill={C.gold} />
      <path d="M3 10.4h18" />
    </>
  ),
  standing: (
    <>
      <path d="M4 15.4l.9-7 3.6 4L12 5.2l3.5 7.2 3.6-4 .9 7z" fill={C.gold} />
      <path d="M4 15.4h16v4H4z" fill={C.gold} />
      <circle cx="8" cy="17.4" r="1" fill={C.red} stroke="none" />
      <circle cx="12" cy="17.4" r="1.15" fill={C.blue} stroke="none" />
      <circle cx="16" cy="17.4" r="1" fill={C.red} stroke="none" />
      <circle cx="4.9" cy="8" r="1.2" fill={C.gold} />
      <circle cx="12" cy="4.6" r="1.2" fill={C.gold} />
      <circle cx="19.1" cy="8" r="1.2" fill={C.gold} />
    </>
  ),
  date: (
    <>
      <path d="M7 4.6c0 4.2 5 5.4 5 7.4s-5 3.2-5 7.4h10c0-4.2-5-5.4-5-7.4s5-3.2 5-7.4z" fill={C.glassHi} />
      <path d="M8.7 7.2h6.6c-.8 1.6-2.3 2.6-3.3 3.3-1-.7-2.5-1.7-3.3-3.3z" fill={C.sand} stroke="none" />
      <path d="M8 19.2c.5-2 3-3 4-3.2 1 .2 3.5 1.2 4 3.2z" fill={C.sand} stroke="none" />
      <path d="M12 11.2v4.6" stroke={C.sand} strokeWidth={0.8} />
      <path d="M4.6 2.4h14.8v2.2H4.6zM4.6 19.4h14.8v2.2H4.6z" fill={C.wood} />
    </>
  ),
  chapter: (
    <>
      <path d="M12 6.2c-2.2-1.6-5.2-2-9-1.6v13.2c3.8-.4 6.8 0 9 1.6z" fill={C.paper} />
      <path d="M12 6.2c2.2-1.6 5.2-2 9-1.6v13.2c-3.8-.4-6.8 0-9 1.6z" fill={C.paper} />
      <path d="M5.4 8.4c1.6-.1 3 .1 4.4.6M5.4 11.2c1.6-.1 3 .1 4.4.6M5.4 14c1.6-.1 3 .1 4.4.6" stroke={C.ink} strokeWidth={0.8} />
      <path d="M15.2 5.2v8.2l1.3-1.1 1.3 1.1V4.7" fill={C.red} {...thin} />
    </>
  ),
  rivals: (
    <>
      <path d="M3.4 3.6h9v6.2c0 4-2.5 6.6-4.5 7.6-2-1-4.5-3.6-4.5-7.6z" fill={C.red} />
      <path d="M11.6 7h9v6.2c0 4-2.5 6.6-4.5 7.6-2-1-4.5-3.6-4.5-7.6z" fill={C.blue} />
      <path d="M14 10.6l2.1 2.1 2.1-2.1M16.1 12.7v3.6" stroke={C.gold} strokeWidth={1.4} />
    </>
  ),
  chronicle: (
    <>
      <path d="M4.6 4.4h10.8v14.8a1.8 1.8 0 0 1-1.8 1.8H4.6z" fill={C.paper} />
      <path d="M7 8h6M7 11h6M7 14h4" stroke={C.ink} strokeWidth={0.9} />
      <path d="M21.4 1.8c-5 1-8.6 5.8-9.8 11.8l1.1.5c2.9-5 5.8-7 8.7-12.3z" fill={C.wool} />
      <path d="M11.6 13.6l-1.4 3.4" strokeWidth={1.3} />
    </>
  ),

  /** The ledger: an account book open on a column of figures, a stack of coin beside it. */
  ledger: (
    <>
      <path d="M3 5.2h12.4v15.2H3z" fill={C.paper} />
      <path d="M3 5.2h2.6v15.2H3z" fill={C.red} />
      <path d="M8 9h5M8 11.8h5M8 14.6h5" stroke={C.ink} strokeWidth={0.9} />
      <path d="M11 7.6v9" stroke={C.ink} strokeWidth={0.7} />
      <ellipse cx="18.4" cy="18.6" rx="3" ry="1.3" fill={C.goldDark} />
      <path d="M15.4 15.6v3h6v-3" fill={C.gold} stroke="none" />
      <ellipse cx="18.4" cy="15.6" rx="3" ry="1.3" fill={C.gold} />
      <path d="M15.4 15.6v3M21.4 15.6v3" />
    </>
  ),
  /** An alert: a hand bell, as a town crier rings. */
  bell: (
    <>
      <path d="M12 3.6c3.4 0 5.4 2.6 5.4 6.2v3.4l2 3.2H4.6l2-3.2V9.8c0-3.6 2-6.2 5.4-6.2z" fill={C.gold} />
      <path d="M8.6 8.6c.4-1.6 1.6-2.6 3-2.8" stroke={C.goldHi} strokeWidth={1.2} />
      <path d="M4.6 16.4h14.8" />
      <circle cx="12" cy="18.8" r="1.8" fill={C.goldDark} />
      <path d="M10.6 2.2h2.8v1.6h-2.8z" fill={C.wood} />
    </>
  ),
  /** The game menu: a rolled scroll tied with a ribbon. */
  menu: (
    <>
      <path d="M6 4.4h12.4v13.4H6z" fill={C.paper} />
      <path d="M8.6 8h7.2M8.6 10.8h7.2M8.6 13.6h4.6" stroke={C.ink} strokeWidth={0.9} />
      <ellipse cx="6" cy="11.1" rx="2" ry="6.7" fill={C.paper} />
      <ellipse cx="18.4" cy="11.1" rx="2" ry="6.7" fill={C.paper} />
      <path d="M11 17.8l-1.6 3.8 2.6-1.4 2.6 1.4-1.6-3.8z" fill={C.red} {...thin} />
    </>
  ),

  // ------------------------------------------------------------------ the panels
  city: (
    <>
      <path d="M9 20.5V7.4l3-3.8 3 3.8v13.1z" fill={C.stone} />
      <path d="M3 20.5v-8.6l3-3 3 3v8.6zM15 20.5v-8.6l3-3 3 3v8.6z" fill={C.plaster} />
      <path d="M2.6 11.9L6 8.4l3.4 3.5M14.6 11.9L18 8.4l3.4 3.5" fill={C.roof} />
      <path d="M11 11h2v2.6h-2zM5 14h2v2h-2zM17 14h2v2h-2z" fill={C.line} stroke="none" />
      <path d="M2 20.5h20" />
    </>
  ),
  house: (
    <>
      <path d="M3.6 9.6h16.8v10.8H3.6z" fill={C.plaster} />
      <path d="M2.4 9.8L12 3.6l9.6 6.2z" fill={C.roof} />
      <path d="M6 13.6a1.2 1.2 0 0 1 2.4 0v2H6zM15.6 13.6a1.2 1.2 0 0 1 2.4 0v2h-2.4z" fill={C.glass} {...thin} />
      <path d="M10 20.4v-4a2 2 0 0 1 4 0v4z" fill={C.wood} />
      <circle cx="12" cy="7.6" r="1.2" fill={C.gold} {...thin} />
    </>
  ),
  condotte: (
    <>
      <path d="M4.4 3.4l12.4 12.4M19.6 3.4L7.2 15.8" stroke={C.steel} strokeWidth={2.4} />
      <path d="M4.4 3.4l12.4 12.4M19.6 3.4L7.2 15.8" {...thin} />
      <path d="M13.8 18.4l4.8-4.8M5.4 13.6l4.8 4.8" stroke={C.gold} strokeWidth={2} />
      <path d="M17.6 17.6l2.8 2.8M6.4 17.6l-2.8 2.8" stroke={C.wood} strokeWidth={2.2} />
    </>
  ),
  selected: (
    <>
      <circle cx="12" cy="12" r="9" fill={C.paper} />
      <path d="M12 4.6l2.2 7.4H9.8z" fill={C.red} {...thin} />
      <path d="M12 19.4L9.8 12h4.4z" fill={C.steel} {...thin} />
      <circle cx="12" cy="12" r="1.1" fill={C.gold} {...thin} />
    </>
  ),
  /** "Send to": a waymarker's arrow pointing down the road. */
  sendto: (
    <>
      <path d="M2.8 8.4h11V4.6L21.4 12l-7.6 7.4v-3.8h-11z" fill={C.gold} />
      <path d="M5.4 12h6.4" stroke={C.goldDark} strokeWidth={1.2} />
    </>
  ),
  crest: (
    <>
      <path d="M4 3h16v7.4c0 5.6-4.4 9.2-8 10.6-3.6-1.4-8-5-8-10.6z" fill={C.crest} />
      <path d="M4.4 13.6L12 7.4l7.6 6.2" stroke={C.gold} strokeWidth={2.6} />
      <circle cx="12" cy="15.6" r="1.6" fill={C.gold} {...thin} />
    </>
  ),
  seal: (
    <>
      <path d="M12 2.2l2 1.6 2.5-.5 1 2.4 2.4 1-.5 2.5 1.6 2-1.6 2 .5 2.5-2.4 1-1 2.4-2.5-.5-2 1.6-2-1.6-2.5.5-1-2.4-2.4-1 .5-2.5L2.6 12l1.6-2-.5-2.5 2.4-1 1-2.4 2.5.5z" fill={C.red} />
      <circle cx="12" cy="12" r="5" stroke={C.wine} strokeWidth={1} />
      <path d="M12 8.6v6.8M9 10.4l3 1.6 3-1.6" stroke={C.wine} strokeWidth={1.2} />
    </>
  ),
  check: (
    <>
      <circle cx="12" cy="12" r="9" fill={C.green} />
      <path d="M7.6 12.4l3 3 5.8-6.2" stroke={C.wool} strokeWidth={2.2} />
    </>
  ),
  open: <circle cx="12" cy="12" r="7.5" fill={C.paper} strokeWidth={1.6} />,

  // ------------------------------------------------------------------ the clock (currentColor)
  pause: <path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z" fill="currentColor" stroke="none" />,
  slow: <path d="M9 5.5l8 6.5-8 6.5z" fill="none" stroke="currentColor" strokeWidth={1.8} />,
  normal: <path d="M8 5l10 7-10 7z" fill="currentColor" stroke="none" />,
  fast: <path d="M3.5 5.5l8 6.5-8 6.5zM12.5 5.5l8 6.5-8 6.5z" fill="currentColor" stroke="none" />,
  veryfast: <path d="M1.5 6.5l7 5.5-7 5.5zM8.5 6.5l7 5.5-7 5.5zM15.5 6.5l7 5.5-7 5.5z" fill="currentColor" stroke="none" />,
  /** Full screen: four corners pushed outward; and drawn back in to leave it. */
  fullscreen: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" strokeWidth={2.2} />,
  fullscreenexit: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" fill="none" stroke="currentColor" strokeWidth={2.2} />,
  /** The keyboard shortcuts: a key cap. */
  keys: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth={1.8} />
      <path d="M6 10h1.5M10 10h1.5M14 10h1.5M18 10h.01M7 14h10" stroke="currentColor" strokeWidth={1.8} />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, title, className, style }: {
  name: IconName;
  size?: number;
  /** The accessible name. Leave it out when a word beside the icon already says it. */
  title?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={`hn-icon${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      focusable="false"
      fill="none"
      stroke={C.line}
      strokeWidth={1.5}
      strokeLinejoin="round"
      strokeLinecap="round"
      style={style}
    >
      {ICONS[name]}
    </svg>
  );
}

/** Whether a string names an icon (goods, building, unit and troop ids all do). */
export function hasIcon(name: string): name is IconName {
  return Object.prototype.hasOwnProperty.call(ICONS, name);
}
