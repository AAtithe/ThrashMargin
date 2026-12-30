/** The chapter's aims, in the order a sound plan meets them. Each stays met once met. */
import { aimText, aimsOf } from './chapters';
import { DIFFICULTY, FOOD, GOODS, YEAR, plagueOf, yearOf } from './rules';
import type { GameState } from './types';

export interface Objective {
  id: string;
  text: string;
  /** Progress and the figure to reach. */
  at: (s: GameState) => [number, number];
}

const homes = (s: GameState) => s.buildings.reduce((n, b) => n + b.homes, 0);
const stored = (s: GameState) => s.buildings.reduce((n, b) => n + (b.kind === 'hall' || (b.kind === 'store' && b.up) ? FOOD.reduce((t, g) => t + b.stock[g], 0) : 0), 0);

const ALL: readonly Objective[] = [
  { id: 'boards', text: 'Saw 4 loads of boards', at: s => [Math.min(4, s.book.boards.made), 4] },
  { id: 'bread', text: 'Bake 6 loads of havver bread', at: s => [Math.min(6, s.book.bread.made), 6] },
  { id: 'homes', text: 'Bring the dale to 10 households', at: s => [Math.min(10, homes(s)), 10] },
  { id: 'store', text: 'Hold 20 loads of food in store', at: s => [Math.min(20, stored(s)), 20] },
  { id: 'trade', text: 'Sell 10 loads to the packmen', at: s => [Math.min(10, GOODS.reduce((n, g) => n + s.book[g].sold, 0)), 10] },
];
export const objectives = (s: GameState): readonly Objective[] => (s.setup.rivals ? [] : aimsOf(s) ?? ALL.filter(o => o.id !== 'trade' || s.setup.manor));

/** The last aim is the chapter itself, judged on Lady Day 1351. */
export const finalAim = (s: GameState) => (s.setup.rivals ? `Hold the most land at Michaelmas, ${yearOf(s.setup.rivals * YEAR)}` : s.saga ? aimText(s) : `Have ${DIFFICULTY[s.setup.difficulty].goal} households on Lady Day, 1351`);

export function checkObjectives(s: GameState): void {
  for (const o of objectives(s)) {
    if (s.chapter.met.includes(o.id)) continue;
    const [now, need] = o.at(s);
    if (now < need) continue;
    s.chapter.met.push(o.id);
    s.news.push({ tick: s.tick, text: `Done: ${o.text.charAt(0).toLowerCase()}${o.text.slice(1)}.`, tone: 'good' });
  }
}

export const ticksToWarning = (s: GameState) => Math.max(0, plagueOf(s).warned - s.tick);
