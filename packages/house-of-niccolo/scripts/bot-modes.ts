/**
 * The scripted players in Story and Free play. Each wraps a Classic player (scripts/bot.ts, and the
 * banker and captain for the ladder) rather than changing it, so the Classic games those players
 * play are exactly as before.
 *
 *   - storyBot: the player as it is, whose orders for a system not yet open are simply refused, plus
 *     the work Story asks for that Classic does another way: a workshop in Florence for the second
 *     chapter, and a mule train to Timbuktu in the fourth (an agent goes in Classic, and agents do
 *     not open until the fifth).
 *   - freeBot: free play has no chapters, so the player is shown the chapter its year would be in
 *     (the year each chapter of the novels begins) and plays that chapter's work across the open map.
 *
 * Like the players they wrap, they act only through processAction.
 */
import { canRecruit, refusal } from '../src/sim/actions';
import { CHAPTERS, yearOf } from '../src/sim/content';
import { findPath } from '../src/sim/map';
import { systemOpen } from '../src/sim/modes';
import type { GameState, Unit } from '../src/sim/types';
import { building, strength, warehouse } from '../src/sim/world';
import { act, mine, traders, visited } from './bot-banker';
import type { BotLog } from './bot';

export type Bot = (s: GameState, log: BotLog) => GameState;

function build(s: GameState, city: string, kind: 'agency' | 'workshop', log: BotLog, reserve: number): GameState {
  if (building(s, 'player', city, kind)) return s;
  if (kind !== 'agency' && !building(s, 'player', city, 'agency')) s = build(s, city, 'agency', log, reserve);
  if (kind !== 'agency' && !building(s, 'player', city, 'agency')) return s;
  const a = { type: 'BUILD' as const, city, kind };
  if (refusal(s, a)) return s;
  const cost = kind === 'agency' ? 400 : 1400;
  if (s.houses.player.cash < cost + reserve) return s;
  return act(s, a, log);
}

/** Story's own chapter work, after the wrapped player's turn. */
function storyWork(s: GameState, log: BotLog): GameState {
  if (s.status !== 'active') return s;
  const ch = s.chapter.won ? CHAPTERS.length : s.chapter.index;
  // Before the credit line opens the house has only its cash. The wrapped players feed the dyeworks
  // only with 1,500 in hand (in Classic the line is behind them), so a house that spent down to
  // a few hundred enlarging it could sit for years with the works idle: feed it a smaller batch, a
  // day's worth when the purse is thin.
  if (!systemOpen(s, 'credit') && s.houses.player.cash < 1500 && s.houses.player.cash > 60) {
    const w = warehouse(s, 'player', 'bruges');
    const k = s.houses.player.cash < 400 ? 1 : 4;
    for (const [g, n] of [['wool', 2 * k], ['alum', k], ['dyes', k]] as const) {
      const have = w?.goods[g] ?? 0;
      if (have < Math.max(1, n / 2) && !refusal(s, { type: 'BUY', unitId: null, city: 'bruges', good: g, qty: n - have })) {
        s = act(s, { type: 'BUY', unitId: null, city: 'bruges', good: g, qty: n - have }, log);
      }
    }
  }
  // Astorre's company comes back small in the third chapter (in Classic it has grown since 1460). A
  // company worn down below every offer in a city with no recruits would sit there: walk it to a
  // city that hires lances.
  if (systemOpen(s, 'arms')) {
    for (const co of mine(s, 'company')) {
      if (!co.at || co.task.kind !== 'none' || co.path.length || strength(co) >= 120 || s.houses.player.cash < 3000) continue;
      if (canRecruit(s, co.at, 'lance') || canRecruit(s, co.at, 'crossbow')) continue;
      const to = ['venice', 'milan', 'genoa', 'florence', 'bruges'].find(c => canRecruit(s, c, 'lance') && findPath(s, 'player', 'company', co.at!, c));
      if (to) s = act(s, { type: 'MOVE', unitId: co.id, to }, log);
    }
  }
  // The second chapter: works of the house's own in Florence.
  if (ch >= 1) s = build(s, 'florence', 'workshop', log, 600);
  // The fourth: Timbuktu by mule train while there are no agents to send (passage by sea to the
  // Gambia, then the road). Not the first train, which carries the dyeworks' cloth.
  if (ch >= 3 && !visited(s, 'timbuktu') && !systemOpen(s, 'agents')) {
    const bound = (u: Unit) => u.to === 'timbuktu' || u.path[u.path.length - 1] === 'timbuktu';
    const mules = traders(s).filter(u => u.kind === 'mule');
    if (!mules.some(bound)) {
      let scout = mules.slice(1).find(u => u.at && !u.to);
      if (!scout && s.houses.player.cash > 600 && !refusal(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'mule' })) {
        const before = new Set(s.units.map(u => u.id));
        s = act(s, { type: 'BUY_UNIT', city: 'bruges', kind: 'mule' }, log);
        scout = s.units.find(u => !before.has(u.id));
      }
      if (scout && scout.at && findPath(s, 'player', 'mule', scout.at, 'timbuktu')) {
        s = act(s, { type: 'MOVE', unitId: scout.id, to: 'timbuktu' }, log);
      }
    }
  }
  return s;
}

/** A Classic player taught Story's order of things. */
export function storyBot(bot: Bot): Bot {
  return (s, log) => storyWork(bot(s, log), log);
}

/** The chapter of the novels a year falls in, for free play's scripted player. */
export function chapterOfYear(day: number): number {
  const year = yearOf(day);
  let k = 0;
  for (const c of CHAPTERS) if (c.year <= year) k = c.index;
  return k;
}

/**
 * A Classic player in free play: shown the chapter its year would be, then given back the real
 * (unchanging) chapter. Only its own orders see the borrowed chapter; the day is never advanced
 * under it.
 */
export function freeBot(bot: Bot): Bot {
  return (s, log) => {
    const real = s.chapter.index;
    const t = bot({ ...s, chapter: { ...s.chapter, index: chapterOfYear(s.day) } }, log);
    return { ...t, chapter: { ...t.chapter, index: real } };
  };
}

/** The wrapper a mode's games are played with. */
export function forMode(mode: GameState['options']['mode'], bot: Bot): Bot {
  return mode === 'story' ? storyBot(bot) : mode === 'free' ? freeBot(bot) : bot;
}
