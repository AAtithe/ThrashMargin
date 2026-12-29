/** What there is to know of the buildings without their plans: how many of each there are, how much room they want, and where the archers stand. The page has this; the plans, which are long, are the workers'. */
import type { P2, P3 } from '../kit';
import type { Kind } from '../../sim/types';
import type { Anchors, Live, Part } from './pen';

/** What a plan knows of itself beside its picture: where the smoke rises and the hands stand, what moves, the houses it is made of, and how many things are in it. */
export interface Known { anchors: Anchors; live: Live[]; parts: Part[]; things: number }

/** How many cottages (or anything else) there are before one repeats. Any whole number may be given as a variant. */
export const VARIANTS = 24;
/** A fishery is laid out by where the water lies: 16 ways to look, and how many steps to the bank. 0 is one with no water near, which has a pool of its own. */
export const shoreVariant = (a: number, far: number): number => 1 + ((Math.round((a / (Math.PI * 2)) * 16) + 32) % 16) * 5 + Math.max(0, Math.min(4, Math.round((far - 14) / 12)));
export const ways = (kind: Kind) => (kind === 'fishery' ? 81 : VARIANTS);

/** Bridges, folds and markets are never raised, and are the same at any level (orders.ts). */
export const tier = (kind: Kind, level: number) => (kind === 'bridge' || kind === 'sheepfold' || kind === 'market' ? 0 : Math.max(0, Math.min(3, Math.round(level) - 1)));
/** The name of one look of a building: its kind, its height and which of its kind it is. */
export const nameOf = (kind: Kind, level: number, variant: number): string => `${kind}/${tier(kind, level)}/${((variant % ways(kind)) + ways(kind)) % ways(kind)}`;

/** Measured from the drawings at their largest, shadows and builders' poles included (scripts/look/buildings.html?m=room). */
const ROOM: Record<Kind, [number, number, number]> = {
  bakehouse: [70, 52, 45], bloomery: [71, 55, 48], brewhouse: [60, 61, 46], bridge: [38, 23, 30], chapel: [85, 101, 56],
  charcoal: [65, 47, 45], coppice: [65, 54, 49], cottage: [64, 67, 43], farm: [74, 64, 55], fishery: [97, 101, 86],
  fulling: [70, 65, 53], hall: [137, 158, 87], ironpit: [64, 46, 42], malthouse: [81, 57, 45], market: [62, 53, 47],
  meadow: [49, 50, 48], mill: [80, 68, 56], peat: [53, 36, 49], quarry: [61, 35, 46], quay: [80, 61, 60],
  sawpit: [57, 60, 50], sheepfold: [48, 44, 42], slate: [54, 34, 51], smithy: [70, 67, 45], stable: [64, 60, 51],
  store: [80, 63, 50], tannery: [69, 63, 48], vaccary: [65, 58, 52], weaver: [64, 66, 46], woodcutter: [53, 48, 43],
  pele: [90, 128, 52], watch: [50, 54, 36], butts: [66, 44, 50],
};
/** Half the width a building's canvas needs, and how far it reaches above and below its node, in pixels at full size. */
export function BUILDING_ROOM(kind: Kind, level: number): [number, number, number] {
  // Only the hall, the chapel and the pele grow tall, so a low one need not carry the space for it.
  const [w, above, below] = ROOM[kind];
  return [w, tier(kind, level) < 2 && (kind === 'hall' || kind === 'pele') ? 100 : above, below];
}

/** Where each archer stands and which mark he shoots at, by level: from, then the middle of the mark and its height. */
export const LANES: readonly { from: P2; to: P3 }[] = [{ from: [32, 30], to: [-27, -9, 8] }, { from: [19, 37], to: [-38, 0, 8] }, { from: [43, 22], to: [-13, -19, 8] }, { from: [6, 42], to: [-46, 9, 7] }];
/** How many can shoot at once. */
export const lanesOf = (level: number): number => Math.min(4, level < 2 ? 2 : level < 3 ? 3 : 4);
