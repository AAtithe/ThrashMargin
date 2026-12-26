// GENERATED from shared/portal/client/ThemeToggle.tsx by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import { useEffect, useState } from 'react';
import { currentScheme, onSchemeChange, setScheme, type Scheme } from './colorScheme';

/**
 * One button that flips the whole portal between light and dark. Styled from the portal variables
 * so it looks the same in every game; pass `style` to fit it into a denser header.
 */
export default function ThemeToggle({ style, className }: { style?: React.CSSProperties; className?: string }) {
  const [scheme, setLocal] = useState<Scheme>(currentScheme);
  useEffect(() => onSchemeChange(setLocal), []);
  const next: Scheme = scheme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={() => setScheme(next)}
      title={`Switch to ${next} mode`}
      aria-label={`Switch to ${next} mode`}
      className={className}
      // Given a className (the game header passes the kit's quiet button), the class styles it.
      style={className ? style : {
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
      {scheme === 'dark' ? 'Light mode' : 'Dark mode'}
    </button>
  );
}
