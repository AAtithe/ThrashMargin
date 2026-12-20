/**
 * Side colours (2026-12-10): Standard, or Distinct, a palette that stays apart for the common kinds of
 * colour blindness (after Okabe and Ito: blue, vermillion, reddish purple, yellow), where Standard's
 * red and green sides lean on their marks. Stored in this browser under `fl_sides`.
 *
 * Two halves: the battlefield's canvas paint (theme.ts TEAM, rewritten in place before anything is
 * drawn, so sprites cached later use it) and the chrome's --ui-side-N tokens (styles.css, by the
 * `data-sides` attribute on the root). Applied at start (main.tsx); a change applies to the chrome
 * at once and to the battlefield from the next battle opened.
 */
import { TEAM } from '../theme';

export type SidePalette = 'standard' | 'distinct';
const KEY = 'fl_sides';

type Team = { main: string; dark: string; light: string; stripe: string };
const STANDARD: Record<0 | 1 | 2 | 3, Team> = {
  0: { main: TEAM[0].main, dark: TEAM[0].dark, light: TEAM[0].light, stripe: TEAM[0].stripe },
  1: { main: TEAM[1].main, dark: TEAM[1].dark, light: TEAM[1].light, stripe: TEAM[1].stripe },
  2: { main: TEAM[2].main, dark: TEAM[2].dark, light: TEAM[2].light, stripe: TEAM[2].stripe },
  3: { main: TEAM[3].main, dark: TEAM[3].dark, light: TEAM[3].light, stripe: TEAM[3].stripe },
};
const DISTINCT: Record<0 | 1 | 2 | 3, Team> = {
  0: { main: '#0072b2', dark: '#003d63', light: '#8fd0f5', stripe: '#f0e8d4' },
  1: { main: '#d55e00', dark: '#6e3000', light: '#ffb98a', stripe: '#f0e8d4' },
  2: { main: '#cc79a7', dark: '#6b3456', light: '#f2c6de', stripe: '#1b1a18' },
  3: { main: '#f0e442', dark: '#7d7410', light: '#fff7a8', stripe: '#1b1a18' },
};

export function storedSidePalette(): SidePalette {
  try {
    return localStorage.getItem(KEY) === 'distinct' ? 'distinct' : 'standard';
  } catch {
    return 'standard';
  }
}

/** Paints TEAM and sets the root attribute. Safe to call more than once. */
export function applySidePalette(p: SidePalette = storedSidePalette()): void {
  const src = p === 'distinct' ? DISTINCT : STANDARD;
  for (const o of [0, 1, 2, 3] as const) Object.assign(TEAM[o] as unknown as Team, src[o]);
  if (typeof document !== 'undefined') {
    if (p === 'distinct') document.documentElement.dataset.sides = 'distinct';
    else delete document.documentElement.dataset.sides;
  }
}

export function setSidePalette(p: SidePalette): void {
  try {
    localStorage.setItem(KEY, p);
  } catch {
    // Private browsing: applies for this page only.
  }
  applySidePalette(p);
}
