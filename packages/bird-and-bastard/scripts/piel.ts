/**
 * Piel, 1487 (src/sim/piel.ts), played by script from the house of 1484 (eve.ts), by way of Bosworth.
 *
 *   npx tsx scripts/piel.ts <seeds> [from] [gentle,fair,hard] [bosworth endings: turn,early,late,stand,stay,king,word] [plans, or `each`: one a seed, in turn]
 *
 * A line for each way out of Bosworth, difficulty and plan: how it ended, how it was judged, and what the house had at the end of it. The road south is taken once a seed
 * for each of the ways, and every plan is played on from there.
 */
import '../src/sim/allwings';
import { whyJudged } from '../src/sim/chapters';
import { homesIn } from '../src/sim/growth';
import { lordOf } from '../src/sim/lords';
import { cornIn } from '../src/sim/piel';
import { CALLED } from '../src/sim/roadrules';
import { processAction, refusal } from '../src/sim/orders';
import type { Difficulty, GameState } from '../src/sim/types';
import { eve } from './eve-late';
import { PIEL_PLANS, type PielPlan } from './piel-plans';
import { SOUND, playChapter, type RoadPlan } from './saga';

/** The dale as it stood on the day before the muster of 1485, and from there to its last account by one road or another. */
export const toMuster = (difficulty: Difficulty, seed: string): GameState => playChapter(eve(difficulty, seed), {}, SOUND, undefined, CALLED - 10);
export const toAccount = (s: GameState, road: RoadPlan): GameState => playChapter(s, {}, { ...SOUND, road });
/** From the last account to the last page of all. */
export function toPiel(s: GameState): GameState {
  const no = refusal(s, { type: 'CODA' });
  if (no) throw new Error(no);
  return processAction(s, { type: 'CODA' });
}
export const playPiel = (s: GameState, piel: PielPlan, each?: (s: GameState) => void): GameState => playChapter(toPiel(s), {}, { ...SOUND, piel }, each);

if (process.argv[1]?.endsWith('scripts/piel.ts')) {
  const [n = '1', from = '0', hard = 'gentle,fair,hard', roads = 'turn', plans = PIEL_PLANS.join()] = process.argv.slice(2);
  for (const d of hard.split(',') as Difficulty[]) for (let i = Number(from); i < Number(from) + Number(n); i++) {
    const day = toMuster(d, `piel-${i}`);
    const seen = new Set<string>();
    for (const [k, road] of (roads.split(',') as RoadPlan[]).entries()) {
      const end = toAccount(day, road);
      const was = end.saga!.ending!.key;
      if (seen.has(was)) continue;
      seen.add(was);
      for (const plan of plans === 'each' ? [PIEL_PLANS[(i + k * 3) % 8]] : (plans.split(',') as PielPlan[])) {
        const t0 = performance.now();
        const s = playPiel(end, plan);
        const c = s.saga!.coda!;
        console.log([d, i, was, plan, c.end, s.result, `homes ${homesIn(end)}>${homesIn(s)}`, `met ${s.chapter.met.join()}`, `crown ${lordOf(s, 'crown')!.favour}`, `earl ${lordOf(s, 'stanley')!.favour}`, `friend ${c.friend}`, `corn ${cornIn(end)}>${cornIn(s)}/${/against the (\d+)/.exec(whyJudged(s))?.[1] ?? '-'}`, `took ${c.took.loads}/${c.took.ponies}/${c.took.pence}`, `men ${c.men ? `${c.men.companies.reduce((k, x) => k + x.went, 0)}-${c.men.dead}` : '-'}`, `ford ${s.saga!.fields?.filter(f => f.of === 'esk').map(f => `${f.went}-${f.dead}`) ?? ''}`, `£${(s.silver / 240).toFixed(0)}`, `${((performance.now() - t0) / 1000).toFixed(1)}s`].join(' '));
      }
    }
  }
}
