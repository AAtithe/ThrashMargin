/**
 * Whether Piel, 1487 asks anything of the dale (src/sim/piel.ts): the same houses played by somebody who answers what is put to him and does nothing else, by somebody who presses
 * the one decision and nothing else, and by the scripted player. A chapter that the first of them thrives in is a chapter that plays itself.
 *
 *   npx tsx scripts/piel-idle.ts <seeds> [from] [gentle,fair,hard] [lone,turn,early,late,stay,stand,word] [idle,arms,heed,script] [shut,paid,sued,ford,earl, or `each`: one a house, in turn] [prefix of the seeds]
 */
import '../src/sim/allwings';
import { readFileSync } from 'node:fs';
import { totalHands, busyHands } from '../src/sim/logistics';
import { homesIn } from '../src/sim/growth';
import { armed, armsFor, cornIn, laid, wanted } from '../src/sim/piel';
import { processAction } from '../src/sim/orders';
import { fromPiel } from '../src/sim/eve';
import { waits } from '../src/sim/tick';
import type { Difficulty, GameState } from '../src/sim/types';
import { toAccount, toMuster, toPiel } from './piel';
import type { PielPlan } from './piel-plans';
import { SOUND, playChapter, playHeeding, sagaTurn, type RoadPlan } from './saga';

const RAW: unknown = JSON.parse(readFileSync(new URL('../src/data/piel.json', import.meta.url), 'utf8'));
export const lone = (difficulty: Difficulty, seed: string): GameState => fromPiel(RAW, { id: 'piel', name: 'Piel', difficulty, open: false, seed, createdAt: 0 });
/** Answers, and lets the days go by. */
export function playIdle(s: GameState, piel: PielPlan = 'shut', each?: (s: GameState) => void): GameState {
  while (s.status === 'active') { s = waits(s) ? sagaTurn(s, {}, { ...SOUND, piel }) : processAction(s, { type: 'ADVANCE', ticks: 50 }); each?.(s); }
  return s;
}
/** The same, but for one order to the packmen on the first day: arms, as many as are asked for. */
export const playArms = (s: GameState, piel: PielPlan): GameState => playIdle(processAction(s, { type: 'TRADE', good: 'arms', sell: 99, buy: Math.min(99, armsFor(s)) }), piel);
export type How = 'idle' | 'arms' | 'heed' | 'script';
export const PLAY: Record<How, (s: GameState, piel: PielPlan) => GameState> = {
  idle: playIdle, arms: playArms, heed: (s, piel) => playHeeding(s, 9, undefined, undefined, undefined, piel).s, script: (s, piel) => playChapter(s, {}, { ...SOUND, piel }),
};

const EACH: readonly PielPlan[] = ['shut', 'paid', 'ford', 'sued', 'earl'];
if (process.argv[1]?.endsWith('scripts/piel-idle.ts')) {
  const [n = '3', from = '0', hard = 'gentle,fair,hard', houses = 'lone', hows = 'idle,heed,script', plans = 'shut', seed = 'idle'] = process.argv.slice(2);
  for (const d of hard.split(',') as Difficulty[]) for (let i = Number(from); i < Number(from) + Number(n); i++) {
    const day = houses === 'lone' ? null : toMuster(d, `${seed}-${i}`);
    for (const [k, h] of houses.split(',').entries()) {
      const s0 = h === 'lone' ? lone(d, `${seed}-${i}`) : toPiel(toAccount(day!, h as RoadPlan));
      for (const how of hows.split(',') as How[]) for (const plan of plans === 'each' ? [EACH[(i + k) % EACH.length]] : (plans.split(',') as PielPlan[])) {
        const s = PLAY[how](s0, plan);
        const c = s.saga!.coda!;
        console.log([d, i, h, how, plan, c.end, s.result, `met ${s.chapter.met.join() || '-'}`, `corn ${cornIn(s0)}>${cornIn(s)}/${wanted(s)}`, `armed ${armed(s) ? 1 : 0}`, `laid ${laid(s) - laid(s0)}`, `homes ${homesIn(s0)}>${homesIn(s)}`, `£${(s.silver / 240).toFixed(1)}`, `hands ${busyHands(s)}/${totalHands(s)}`, `king ${s.saga!.lords!.find(l => l.key === 'crown')!.favour}`].join(' '));
      }
    }
  }
}
