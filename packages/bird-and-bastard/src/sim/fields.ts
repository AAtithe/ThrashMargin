/**
 * The three fields, each its ground and who stands on it (dalegarth-design.md, D9). Content only: battle.ts has the rules.
 * A field is a grid of squares CELL paces on a side; `ground` has a letter a square, row by row, and `height` a figure from 0 to 9.
 */
import type { FieldId } from './types';

export const CELL = 10;
export type Ground = 'open' | 'marsh' | 'wood' | 'hedge' | 'water' | 'ford';
export interface FieldPlan {
  id: FieldId;
  title: string;
  /** Where and when, in a line. */
  where: string;
  /** What you are told before it begins. Paragraphs are split by a blank line. */
  brief: string;
  /** What is recorded, disputed and invented. */
  note: string;
  /** Squares across and down. */
  w: number;
  h: number;
  ground: string;
  height: string;
}
const LETTER: Record<string, Ground> = { '.': 'open', m: 'marsh', w: 'wood', h: 'hedge', '~': 'water', f: 'ford' };
const flat = (id: FieldId, title: string, where: string): FieldPlan => ({ id, title, where, brief: '', note: '', w: 80, h: 52, ground: '.'.repeat(80 * 52), height: '0'.repeat(80 * 52) });
export const FIELDS: Record<FieldId, FieldPlan> = {
  millom: flat('millom', 'The rising near Millom', 'February 1466'),
  solway: flat('solway', 'Over the Solway', 'May 1482'),
  bosworth: flat('bosworth', 'Bosworth', '22 August 1485'),
};
/** What is underfoot at a place in tenths of a pace, and how high it stands. Off the edge is as the edge is. */
const at = (p: FieldPlan, x: number, y: number) => Math.max(0, Math.min(p.h - 1, Math.floor(y / (CELL * 10)))) * p.w + Math.max(0, Math.min(p.w - 1, Math.floor(x / (CELL * 10))));
export const groundAt = (p: FieldPlan, x: number, y: number): Ground => LETTER[p.ground[at(p, x, y)]];
export const heightAt = (p: FieldPlan, x: number, y: number): number => Number(p.height[at(p, x, y)]);
