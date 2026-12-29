/**
 * Men under arms, fights and burnings are drawn by host.ts, which is long, and which a dale at peace has no use for: it is fetched when there is first
 * something of the kind to draw, or quietly before. A picture without it is whole but for them.
 */
import { NEVER_BURNT } from '../sim/warrules';
import type { Band, Building } from '../sim/types';
import { mend } from '../hooks/fetched';

let have: typeof import('./host') | null = null;
let coming: Promise<void> | null = null;
export function fetchHosts(): Promise<void> {
  return (coming ??= import('./host').then(m => { have = m; }, async e => { coming = null; await mend(); throw e; }));
}
/** Milliseconds before one that did not come is asked for again. */
const AGAIN = 4000;
let asked = -AGAIN;
/** What draws them, or null for the moment: then it is on its way. */
export function hosted(): typeof import('./host') | null {
  if (!have && performance.now() - asked > AGAIN) { asked = performance.now(); fetchHosts().catch(() => {}); }
  return have;
}
export const hostsHere = (): boolean => have !== null;

/** The way a man goes, carried on from frame to frame (scene.ts keeps the same for everybody else). */
export interface Tread { walk: number; pace: number; v: number; stretch: number; rush: number }
/** Ticks a building's ruin smokes. */
export const SMOULDERS = 700;
/** Whether this door is one they fire: the first two, of a band that came to burn, and never stone (warfare.ts, work). */
export const fires = (b: Pick<Band, 'aim' | 'been'>, at: Building | undefined): boolean => b.aim === 'burn' && (b.been?.length ?? 0) < 2 && !!at && !NEVER_BURNT.includes(at.kind);
