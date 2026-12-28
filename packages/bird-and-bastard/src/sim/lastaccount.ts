/** The page the game closes with: 1345 against 1485, line by line (dalegarth-design.md, D9). SLOT, built with bosworth.ts. */
import type { GameState } from './types';

export interface LastAccount {
  title: string;
  text: string;
  /** Then and now, each with where the figure comes from. */
  lines: { name: string; then: number; now: number; pence?: boolean; why: string }[];
  heads: { name: string; from: number; to: number; text: string }[];
  companies: { name: string; went: number; home: number; text: string }[];
  /** What became of the Stanleys of Dalegarth in fact. */
  fact: string;
}
export const lastAccount = (_s: GameState): LastAccount | null => null;
