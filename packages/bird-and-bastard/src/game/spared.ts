/** The way a slow machine is drawn for (spare.ts), fetched when there is one: a quick machine has no use for it. */

/** Points along a side of the squares it is done in. */
export const CELL = 32;
let have: typeof import('./spare') | null = null;
let asked = false;
/** It, or null until it is here: the picture is drawn the ordinary way meanwhile, and if it cannot be fetched at all. */
export function frugal(): typeof import('./spare') | null {
  if (!have && !asked) { asked = true; import('./spare').then(m => { have = m; }, () => undefined); }
  return have;
}
