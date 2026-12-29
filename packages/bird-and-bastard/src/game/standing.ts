/**
 * What the page knows of a building beside its picture: where its door is and its smoke rises, where its hands stand and what moves at it. That is
 * worked out from its plan, and the plans are the workers' (buildings.ts). So it is asked for, once for each look a building may have, and until the
 * answer comes nothing smokes, moves or comes out there. The answer is as quick as the picture, which comes from the same place.
 */
import type { Kind } from '../sim/types';
import { drawLivePart, type LiveState } from './buildings/live';
import type { Anchors } from './buildings/pen';
import { burningAt, drawBurning } from './buildings/fire';
import { nameOf, type Known } from './buildings/sorts';
import type { Hands } from './hands';

const known = new Map<string, Known>();
const wanted = new Map<string, [Kind, number, number]>();
const NOTHING: Known = { anchors: { smoke: [], glow: [], work: [] }, live: [], parts: [], things: 0 };
let times = 0;

function about(kind: Kind, level: number, variant: number): Known {
  const name = nameOf(kind, level, variant);
  const k = known.get(name);
  if (!k) wanted.set(name, [kind, level, variant]);
  return k ?? NOTHING;
}
/** How many have been asked about and not been told of, and how often something has been learnt. */
export const unknown = (): number => wanted.size;
export const learnt = (): number => times;
/** At the end of a frame: everything that was not known in it, asked about at once and before anything is painted. */
export function askAbout(hands: Hands): void {
  if (!wanted.size) return;
  hands.ask('about', -1, () => ({ t: 'about', of: [...wanted] }), d => {
    if (d.t !== 'about') return;
    for (const [name, k] of d.known) { known.set(name, k); wanted.delete(name); }
    times++;
  });
}

export const ANCHORS = (kind: Kind, level: number, variant: number): Anchors => about(kind, level, variant).anchors;
/** `g` is moved so that (0, 0) is the building's node. */
export function drawLive(g: CanvasRenderingContext2D, kind: Kind, level: number, variant: number, s: LiveState): void {
  for (const l of about(kind, level, variant).live) drawLivePart(g, l, s);
}
/** Fire in its roofs, laid over it every frame: `k` from a lick at the eaves to the whole of it alight. */
export function drawFire(g: CanvasRenderingContext2D, kind: Kind, level: number, variant: number, k: number, t: number, wind: number): void {
  drawBurning(g, about(kind, level, variant).parts, k, t, wind);
}
/** Where the smoke of that fire rises, and how wide it is. */
export const FIRES = (kind: Kind, level: number, variant: number): { x: number; y: number; w: number }[] => burningAt(about(kind, level, variant).parts);
