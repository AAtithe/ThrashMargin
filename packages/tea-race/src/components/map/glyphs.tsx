/**
 * Small drawn glyphs the chart and its cards share, in place of text characters (which render
 * differently on every platform: bible 2.9, G-17). Each is centred on its origin.
 */

/** Crossed cutlasses: piracy. `size` is the glyph's width in the caller's units. */
export function Swords({ size = 10, colour = 'currentColor', keyline }: { size?: number; colour?: string; keyline?: string }) {
  const k = size / 10;
  const blade = 'M-4.2 -4.2 L3.4 3.4';
  const blade2 = 'M4.2 -4.2 L-3.4 3.4';
  const guards = 'M1.6 4.6 L4.6 1.6 M-1.6 4.6 L-4.6 1.6';
  const grips = 'M3.4 3.4 L4.6 4.6 M-3.4 3.4 L-4.6 4.6';
  return (
    <g transform={`scale(${k})`} fill="none" strokeLinecap="round">
      {keyline && <path d={`${blade} ${blade2} ${guards} ${grips}`} stroke={keyline} strokeWidth={2.6} />}
      <path d={`${blade} ${blade2}`} stroke={colour} strokeWidth={1.3} />
      <path d={guards} stroke={colour} strokeWidth={1.1} />
      <path d={grips} stroke={colour} strokeWidth={1.6} />
    </g>
  );
}

/** The swords as an inline icon for HTML text (the hover card's piracy row). */
export function SwordsIcon({ size = 14, title }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="-6 -6 12 12" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title} style={{ display: 'inline-block', verticalAlign: '-2px', flex: '0 0 auto' }}>
      <Swords size={10} colour="currentColor" />
    </svg>
  );
}

/** Zoom glyphs for the chart's buttons, on a 20-unit box in currentColor. */
export function ZoomGlyph({ kind }: { kind: 'in' | 'out' | 'fit' }) {
  return (
    <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {kind === 'in' && <path d="M10 4.5 V15.5 M4.5 10 H15.5" />}
      {kind === 'out' && <path d="M4.5 10 H15.5" />}
      {kind === 'fit' && <path d="M4 8 V4 H8 M12 4 H16 V8 M16 12 V16 H12 M8 16 H4 V12" />}
    </svg>
  );
}
