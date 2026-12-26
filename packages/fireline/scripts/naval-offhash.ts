/**
 * Naval Command (round 12): five 20-minute computer battles with the toggle off, three of them on the
 * Coast map, hashed without their setup. Run before and after a change to prove the toggle-off battle
 * is the old battle.
 *   npx tsx scripts/naval-offhash.ts
 */
import { createHash } from 'node:crypto';
import { processAction } from '../src/sim/actions';
import { createInitialState } from '../src/sim/state';
import { DEFAULT_SETUP, GRAND_PRESETS, LEGACY_SETUP, type SkirmishSetup } from '../src/sim/rules';
import type { GameState } from '../src/sim/types';

const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const off = (s: SkirmishSetup, extra: Partial<SkirmishSetup> = {}): Partial<SkirmishSetup> => ({ ...s, ...extra, navalCommand: false, swiftAir: false }) as Partial<SkirmishSetup>;
const runs: [string, Partial<SkirmishSetup>, 'easy' | 'normal' | 'hard'][] = [
  ['default, coast, normal', off(DEFAULT_SETUP, { map: 'coast' }), 'normal'],
  ['default, coast, hard', off(DEFAULT_SETUP, { map: 'coast' }), 'hard'],
  ['default, hard, random', off(DEFAULT_SETUP, { map: 'random' }), 'hard'],
  ['legacy, coast, normal', { ...LEGACY_SETUP, map: 'coast' }, 'normal'],
  ['grand, normal', off(Object.values(GRAND_PRESETS)[0]), 'normal'],
];
for (const [name, setup, d] of runs) {
  let s: GameState = createInitialState('noff-' + name, 'noff-' + name, { seed: 'noff-' + name, createdAt: 0, setup, autopilot: true, difficulty: d });
  s.autopilotDifficulty = d;
  while (s.tick < 12000 && s.winner === null) s = processAction(s, { type: 'tick', n: 500 });
  console.log(name.padEnd(26), s.tick, hash({ ...s, setup: null }));
}
