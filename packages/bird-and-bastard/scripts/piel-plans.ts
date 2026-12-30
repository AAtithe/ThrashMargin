/** The scripted player of Piel, 1487 (src/sim/piel.ts): one plan for each way through it, and what a sound one would do of its own accord. */
import { answerRefusal, questionOf } from '../src/sim/chapters';
import { landingOf } from '../src/sim/piel';
import { STAND_LEAST } from '../src/sim/pielrules';
import { processAction, refusal } from '../src/sim/orders';
import type { CodaEnd, GameState } from '../src/sim/types';

/** By the ending each is meant to come to. */
export type PielPlan = CodaEnd;
export const PIEL_PLANS: readonly PielPlan[] = ['ford', 'corn', 'earl', 'both', 'paid', 'shut', 'sued', 'named'];
/** What each says, best first; what is not here is answered as SOUND has it. */
const SOUND: Record<string, string[]> = { fells: ['none'], dearth: ['ask'], again: ['ask'], bench: ['none'], lovell: ['none'], oath: ['swear'], call: ['silver', 'none'], stoke: ['on'], barn: ['none'], progress: ['word', 'earl', 'truth'] };
const SAYS: Record<PielPlan, Record<string, string[]>> = {
  ford: { asked: ['hold', 'shut'] },
  corn: { asked: ['hold', 'shut'], fells: ['tell'], progress: ['silver'] },
  earl: { call: ['men', 'none'], asked: ['shut'], barn: ['send'] },
  both: { call: ['men', 'none'], asked: ['sell'], progress: ['earl', 'own', 'deny'] },
  paid: { oath: ['surety'], fells: ['feed', 'none'], lovell: ['ponies', 'none'], asked: ['sell'], progress: ['own', 'deny'], barn: ['boat', 'none'] },
  shut: { asked: ['shut'], call: ['none'] },
  sued: { fells: ['feed', 'none'], call: ['none'], asked: ['go', 'sell'], barn: ['boat', 'none'], progress: ['earl', 'sue', 'corn'] },
  named: { fells: ['feed', 'none'], call: ['none'], asked: ['go', 'sell'], progress: ['wait'] },
};
export function pielAnswer(s: GameState, plan: PielPlan = 'ford'): string {
  const ask = s.saga!.ask!.id;
  const open = questionOf(s)!.choices.filter(c => answerRefusal(s, ask, c.id) === null);
  if (!open.length) throw new Error(`no answer can be given to ${ask}`);
  return (SAYS[plan][ask] ?? SOUND[ask] ?? []).find(id => open.some(c => c.id === id)) ?? open[0].id;
}
/** Whoever means to stand hides nothing, whoever means to shut the door hides all he can, and the one who is to lose keeps only a handful by him. */
export function pielHides(s: GameState, plan: PielPlan = 'ford'): number {
  const { ready } = landingOf(s);
  return plan === 'shut' || plan === 'earl' ? ready : plan === 'corn' ? Math.max(0, ready - STAND_LEAST - 2) : 0;
}
/** The ford: left to the captain, or, by the one who is to lose it, to nobody. */
export function pielTurn(s: GameState, plan: PielPlan = 'ford'): GameState {
  if (s.field!.won !== null) return processAction(s, { type: 'LEAVE' });
  if (plan !== 'corn' && refusal(s, { type: 'HAND_OVER' }) === null) s = processAction(s, { type: 'HAND_OVER' });
  return processAction(s, { type: 'FIGHT', ticks: 600 });
}
