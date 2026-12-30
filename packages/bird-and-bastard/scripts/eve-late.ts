/** Lady Day 1484: four grown houses, the greatest of them of 250 households. What a late story is measured by. */
import '../src/sim/allwings';
import { readFileSync } from 'node:fs';
import { fromEve } from '../src/sim/eve';
import type { Difficulty, GameState } from '../src/sim/types';

const raw = JSON.parse(readFileSync(new URL('../src/data/eve.json', import.meta.url), 'utf8')) as unknown;
export const eve = (difficulty: Difficulty = 'hard', seed = 'late'): GameState => fromEve(raw, { id: 'late', name: 'Late', difficulty, open: false, seed, createdAt: 0 });
