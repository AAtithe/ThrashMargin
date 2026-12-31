/**
 * The chapter over many dales: how often the scripted plan holds it, by difficulty.
 *   npm run ladder:bird -- [seeds] [difficulty] [plan]     (150 seeds or more before believing a comparison:
 *   CLAUDE.md; name a difficulty or a plan to run the parts side by side)
 */
import '../src/sim/allwings';
import { createInitialState } from '../src/sim/state';
import { meanHeart } from '../src/sim/manor';
import { money } from '../src/sim/money';
import { households } from '../src/sim/tick';
import { CHAPTER_END } from '../src/sim/rules';
import { playBot, STEADY, type Plan } from './bot';

const seeds = Number(process.argv[2] ?? 150);
const PLANS: Record<string, Plan> = {
  steady: STEADY,
  open: { ...STEADY, choice: 'open' },
  whole: { ...STEADY, spaced: false },
  'good wage': { ...STEADY, wage: 'good' },
  'no wage': { ...STEADY, wage: 'none' },
  tenants: { ...STEADY, tenure: 'customary' },
  strips: { ...STEADY, tenure: 'husbandman' },
  idle: { ...STEADY, opening: [], choice: 'shut' },
};
const [, , , onlyDifficulty, onlyPlan] = process.argv;
for (const difficulty of ['gentle', 'fair', 'hard'].filter(d => !onlyDifficulty || d === onlyDifficulty)) {
  for (const [name, plan] of Object.entries(PLANS).filter(([n]) => !onlyPlan || n === onlyPlan)) {
    const tally: Record<string, number> = { thriving: 0, held: 0, faded: 0, lost: 0 };
    let homes = 0; let peak = 0; let dead = 0; let met = 0; let silver = 0; let heart = 0;
    for (let i = 0; i < seeds; i++) {
      const s = playBot(createInitialState('x', 'ladder', { seed: `ladder-${i}`, setup: { mode: 'story', difficulty }, createdAt: 0 }), CHAPTER_END + 100, plan);
      tally[s.result ?? 'lost']++;
      homes += households(s); peak += s.chapter.peak; dead += s.chapter.dead; met += s.chapter.met.length; silver += s.silver; heart += meanHeart(s);
    }
    console.log(`${difficulty.padEnd(7)} ${name.padEnd(7)} thriving ${tally.thriving} held ${tally.held} faded ${tally.faded} lost ${tally.lost} | homes ${(homes / seeds).toFixed(1)} peak ${(peak / seeds).toFixed(1)} dead ${(dead / seeds).toFixed(1)} aims ${(met / seeds).toFixed(1)}/5 silver ${money(Math.round(silver / seeds))} heart ${Math.round(heart / seeds)}`);
  }
}
