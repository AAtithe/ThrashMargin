/**
 * The first chapter as it has always played: a fingerprint of whole games by the scripted player, for dales without
 * growth. A rule added behind a switch must leave these alone. `npx tsx scripts/golden.ts` prints them anew; change
 * GOLDEN in drive.ts only on purpose, and say so in the commit.
 */
import '../src/sim/allwings';
import { createInitialState } from '../src/sim/state';
import { CHAPTER_END } from '../src/sim/rules';
import { playBot, STEADY } from './bot';
import type { GameState } from '../src/sim/types';

/** What must not change, by name, so that a new field elsewhere does not disturb it. */
export function fingerprint(s: GameState): string {
  const goods = ['timber', 'boards', 'stone', 'oats', 'meal', 'bread', 'fish', 'peat'] as const;
  const text = [
    s.tick, s.rng, s.silver, s.result, s.chapter.dead, s.nextId, s.roads.length,
    ...goods.flatMap(g => [s.book[g].made, s.book[g].in, s.book[g].used, s.book[g].sold]),
    ...s.buildings.map(b => `${b.id}.${b.kind}.${b.node}.${b.staff}.${b.adults}.${b.heart}.${b.health}`),
    ...s.accounts.map(a => `${a.closed}.${a.held?.kind}.${a.held?.lost}`),
  ].join('|');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}
export function goldenRun(): string[] {
  const out: string[] = [];
  for (const [seed, setup, plan] of [
    ['g1', { mode: 'story', difficulty: 'gentle' }, STEADY], ['g2', { mode: 'story', difficulty: 'hard' }, { ...STEADY, choice: 'open', tenure: 'customary' }],
    ['g3', { mode: 'story', difficulty: 'fair' }, { ...STEADY, tenure: 'husbandman', wage: 'good', spaced: false }], ['g4', { mode: 'plain', size: 'dale', difficulty: 'fair' }, STEADY],
  ] as [string, unknown, typeof STEADY][]) out.push(fingerprint(playBot(createInitialState('id', 'Dale', { seed, setup, createdAt: 1 }), CHAPTER_END + 10, plan)));
  return out;
}
if (process.argv[1]?.endsWith('golden.ts')) console.log(JSON.stringify(goldenRun()));
