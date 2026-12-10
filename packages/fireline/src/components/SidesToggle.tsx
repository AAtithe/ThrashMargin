import { useState } from 'react';
import { setSidePalette, storedSidePalette, type SidePalette } from '../lib/sidePalette';

/**
 * One button that switches the side colours between Standard and Distinct (lib/sidePalette.ts),
 * styled like the Motion and theme buttons beside it. The chrome changes at once; the battlefield's
 * paint from the next battle opened, since its sprites are drawn once per battle.
 */
export default function SidesToggle({ style }: { style?: React.CSSProperties }) {
  const [p, setP] = useState<SidePalette>(storedSidePalette);
  const next: SidePalette = p === 'distinct' ? 'standard' : 'distinct';
  const label = p === 'distinct' ? 'Sides: distinct' : 'Sides: standard';
  return (
    <button
      type="button"
      data-testid="sides-toggle"
      onClick={() => {
        setSidePalette(next);
        setP(next);
      }}
      title={`Side colours. Distinct keeps sides apart for colour-blind players. Click for ${next}; the battlefield changes from the next battle.`}
      aria-label={`${label}. Switch to ${next}`}
      style={{
        background: 'transparent',
        border: '1px solid var(--portal-btn-rule)',
        color: 'var(--portal-link)',
        borderRadius: 4,
        padding: '0.15rem 0.5rem',
        fontSize: '0.72rem',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {label}
    </button>
  );
}
