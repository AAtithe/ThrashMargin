/** The squares the ground is painted in, and what a worker has to be told to paint what lies on one. */
import type { Line } from './ways';
import type { Season } from './kit';

/** Points to the side of a square of bare ground, and how many of them to a pixel of the world. */
export const CHUNK = 512;
export type Res = 1 | 2;

export interface Way { path: readonly number[]; wear: number; track: boolean }
/** One square, and all there is on it and close about it. */
export interface Patch {
  x0: number; y0: number; w: number; res: number; season: Season; seed: number;
  ways: { r: Way; l: Line }[];
  /** From each building's door to its flag, each where it is on the picture. */
  doors: { from: [number, number]; to: [number, number] }[];
  yards: { x: number; y: number; w: number; d: number }[];
  /** Nodes with nothing on them, where scrub may grow, and nodes that are ploughed. */
  wild: number[];
  tilled: number[];
}
/** Points along a side of a square. */
export const SIDE = 512;
export const touches = (b: readonly number[], x: number, y: number, w: number, m: number): boolean => b[2] > x - m && b[0] < x + w + m && b[3] > y - m && b[1] < y + w + m;
