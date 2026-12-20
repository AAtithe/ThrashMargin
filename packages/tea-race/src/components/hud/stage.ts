/**
 * Where the game stands in its growth, for the resource bar's Stage counter and its popover. The
 * same reading the old stage strip under the bar made (EraBanner), folded into one figure: stages
 * follow the career level when careers are on, the calendar otherwise.
 */
import { currentEra, levelDriven, nextEraOf, scheduleFor, tableLevel } from '../../sim/eras';
import { RULE_LABELS, roman } from '../EraBanner';
import type { GameState } from '../../sim/types';

export interface StageMark {
  era: number;
  name: string;
  /** 0 to 1 along the track. */
  at: number;
  reached: boolean;
  title: string;
}

export interface StageReading {
  era: number;
  of: number;
  name: string;
  /** "Stage 1 of 4" or "Era II". */
  eyebrow: string;
  /** What the next stage brings and how to reach it, or that everything is in play. */
  hint: string;
  /** 0 to 1: how far along the whole ramp the game is. */
  progress: number;
  marks: StageMark[];
}

export function readStage(state: GameState): StageReading | null {
  const plan = state.rampPlan;
  if (!plan) return null;
  const byLevel = levelDriven(plan, state.rules);
  const schedule = scheduleFor(plan, state.rules);
  const current = currentEra(state);
  const shown = schedule.find(e => e.era === (state.era ?? 1)) ?? current;
  const coming = nextEraOf(state);
  const brings = coming ? coming.brings.filter(k => plan[k]).map(k => RULE_LABELS[k] ?? k) : [];
  const level = tableLevel(state);
  const last = schedule[schedule.length - 1];
  const span = byLevel ? Math.max(1, (last.level ?? 1) - 1) : last.from + 17;
  const at = (e: (typeof schedule)[number]) =>
    byLevel ? ((e.level ?? 1) - 1) / span : Math.min(1, (e.from - 1) / span);
  const progress = Math.max(0, Math.min(1, byLevel ? (level - 1) / span : (state.round - 1) / span));
  return {
    era: shown.era,
    of: schedule.length,
    name: shown.name,
    eyebrow: byLevel ? `Stage ${shown.era} of ${schedule.length}` : `Era ${roman(shown.era)}`,
    hint: coming
      ? byLevel
        ? `Reach level ${coming.level} to open ${coming.name.toLowerCase()}${brings.length ? `: ${brings.join(', ')}` : ''}.`
        : `${coming.name} from round ${coming.from}${brings.length ? `: ${brings.join(', ')}` : ''}.`
      : 'Every rule of this game is now in play.',
    progress,
    marks: schedule.map(e => ({
      era: e.era,
      name: e.name,
      at: at(e),
      reached: e.era <= shown.era,
      title: byLevel ? `${e.name}, at level ${e.level}` : `Era ${roman(e.era)}: ${e.name}, from round ${e.from}`,
    })),
  };
}
