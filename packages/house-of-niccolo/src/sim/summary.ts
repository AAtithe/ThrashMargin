/**
 * Summaries for the "since you last played" screen and the end of the game. Pure reads of the state
 * (and its ledger); nothing here writes or rolls.
 */
import { CHAPTERS, GOOD, GOOD_IDS, HOUSES } from './content';
import { objectives, type Objective } from './chapters';
import { ledgerView, seriesPoints, type RouteRow, type SeriesPoint } from './ledger';
import { chapterText, goalStatus, modeOf, type GoalStatus } from './modes';
import type { AiHouseId, Chronicle, ChronicleKind, GameMode, GameState, GoodId, HouseId } from './types';
import { netWorth } from './world';

/** Kinds that always count as notable in a summary, whatever their tone. */
const NOTABLE_KINDS: ChronicleKind[] = ['chapter', 'war', 'history', 'plague', 'debt', 'revolt', 'rival', 'contract'];
export const SUMMARY_ENTRIES = 30;

export function isNotable(c: Chronicle): boolean {
  return c.tone !== 'info' || NOTABLE_KINDS.includes(c.kind);
}

export interface SinceSummary {
  fromDay: number;
  toDay: number;
  days: number;
  /** True when the opening figures are exact (from `before`, or a monthly point on that very day). */
  exact: boolean;
  cash: { from: number; to: number; change: number };
  worth: { from: number; to: number; change: number };
  debt: { from: number; to: number; change: number };
  /** Notable chronicle entries since `fromDay`, newest first, at most SUMMARY_ENTRIES. */
  entries: Chronicle[];
  /** How many entries of each kind were written since (all of them, not only the notable). */
  counts: Partial<Record<ChronicleKind, number>>;
  /** Chapters completed since, with the day (always empty in free play). */
  chaptersDone: { index: number; title: string; day: number }[];
  /**
   * The chapter under way and its objectives. In free play, which has no chapters, the goal stands in
   * for it: title 'Free play', `won` when the goal is met, and the goal as its one objective.
   */
  chapter: { index: number; title: string; won: boolean; objectives: Objective[] };
  mode: GameMode;
  /** Free play's goal and how it stands; null in the chapter modes. */
  goal: GoalStatus | null;
}

/** The last monthly point on or before a day (the first point if none is that early). */
function pointAt(points: SeriesPoint[], day: number): SeriesPoint | null {
  let best: SeriesPoint | null = null;
  for (const p of points) {
    if (p.day <= day) best = p;
    else break;
  }
  return best ?? points[0] ?? null;
}

/**
 * What happened since `fromDay`. Pass the state as it was then (`before`) for exact opening figures;
 * without it they come from the nearest monthly point at or before that day.
 */
export function summarySince(s: GameState, fromDay: number, before?: GameState): SinceSummary {
  const from = Math.max(0, Math.min(fromDay, s.day));
  const nowCash = Math.round(s.houses.player.cash);
  const nowDebt = Math.round(s.houses.player.debt);
  const nowWorth = netWorth(s, 'player');
  let open: { cash: number; debt: number; worth: number };
  let exact: boolean;
  if (before && before.houses?.player) {
    open = { cash: Math.round(before.houses.player.cash), debt: Math.round(before.houses.player.debt), worth: netWorth(before, 'player') };
    exact = true;
  } else {
    const p = pointAt(seriesPoints(s), from);
    open = p ? { cash: p.cash, debt: p.debt, worth: p.worth } : { cash: nowCash, debt: nowDebt, worth: nowWorth };
    exact = !!p && p.day === from;
  }
  const since = s.chronicle.filter(c => c.day > from || (from === 0 && c.day === 0));
  const counts: Partial<Record<ChronicleKind, number>> = {};
  for (const c of since) counts[c.kind] = (counts[c.kind] ?? 0) + 1;
  const chaptersDone: SinceSummary['chaptersDone'] = [];
  (s.ledger?.chapters ?? []).forEach((d, i) => {
    if (d !== null && d > from && d <= s.day) chaptersDone.push({ index: i, title: CHAPTERS[i]?.title ?? `Chapter ${i + 1}`, day: d });
  });
  const idx = Math.min(s.chapter.index, CHAPTERS.length - 1);
  const free = modeOf(s) === 'free';
  return {
    fromDay: from,
    toDay: s.day,
    days: s.day - from,
    exact,
    cash: { from: open.cash, to: nowCash, change: nowCash - open.cash },
    worth: { from: open.worth, to: nowWorth, change: nowWorth - open.worth },
    debt: { from: open.debt, to: nowDebt, change: nowDebt - open.debt },
    entries: since.filter(isNotable).slice(0, SUMMARY_ENTRIES),
    counts,
    chaptersDone,
    chapter: { index: idx, title: free ? 'Free play' : chapterText(s, idx).title, won: s.chapter.won, objectives: objectives(s) },
    mode: modeOf(s),
    goal: goalStatus(s),
  };
}

export interface FinalReport {
  ended: boolean;
  reason: GameState['endReason'];
  day: number;
  /** All five houses, richest first. */
  ranking: { id: HouseId; name: string; worth: number; rank: number; player: boolean }[];
  /** The player's place in the ranking, 1 to 5. */
  place: number;
  /** The eight chapters and when each was done; empty in free play, which has none. */
  chapters: { index: number; title: string; done: boolean; day: number | null }[];
  /** All eight chapters won, or (free play) the goal met. */
  won: boolean;
  wonDay: number | null;
  mode: GameMode;
  /** Free play's goal and whether it was met; null in the chapter modes. */
  goal: GoalStatus | null;
  /** Lifetime routes: the three most and up to three least profitable (warehouses included), never overlapping. */
  bestRoutes: RouteRow[];
  worstRoutes: RouteRow[];
  trade: { bought: number; sold: number; running: number; profit: number };
  /** Goods sold over the game, most first. */
  sold: { good: GoodId; name: string; qty: number }[];
  contracts: { done: number; failed: number };
  battlesWon: number;
  schemesFoiled: number;
  missionsDone: number;
  sabotaged: number;
  loansRepaid: number;
  /** The best month: the highest net worth in the series. */
  peak: { day: number; worth: number } | null;
  /** The biggest events of the game, oldest first. */
  highlights: Chronicle[];
  /** Variety only: rival temperaments and how many extra events fired. */
  variety: { events: number; temper: Record<AiHouseId, string> } | null;
}

export function finalReport(s: GameState): FinalReport {
  const ids: HouseId[] = ['player', ...HOUSES.map(h => h.id as HouseId)];
  const ranking = ids
    .map(id => ({ id, name: s.houses[id].name, worth: netWorth(s, id), rank: 0, player: id === 'player' }))
    .sort((a, b) => b.worth - a.worth || (a.id < b.id ? -1 : 1));
  ranking.forEach((r, i) => { r.rank = i + 1; });
  const view = ledgerView(s);
  const life = view.routes.lifetime.filter(r => r.sold > 0 || r.bought > 0);
  const st = s.houses.player.stats;
  const sold = GOOD_IDS.filter(g => (st.sold[g] ?? 0) > 0)
    .map(g => ({ good: g, name: GOOD[g].name, qty: st.sold[g] ?? 0 }))
    .sort((a, b) => b.qty - a.qty || (a.good < b.good ? -1 : 1));
  let peak: FinalReport['peak'] = null;
  for (const p of view.series) if (!peak || p.worth > peak.worth) peak = { day: p.day, worth: p.worth };
  const chapters = modeOf(s) === 'free' ? [] : CHAPTERS.map((c, i) => {
    const done = i < s.chapter.index || (i === s.chapter.index && s.chapter.won);
    return { index: i, title: c.title, done, day: s.ledger?.chapters[i] ?? null };
  });
  return {
    ended: s.status === 'ended',
    reason: s.endReason,
    day: s.day,
    ranking,
    place: ranking.find(r => r.player)!.rank,
    chapters,
    won: s.chapter.won,
    wonDay: s.chapter.wonDay,
    mode: modeOf(s),
    goal: goalStatus(s),
    bestRoutes: life.slice(0, 3),
    // Never the same line in both lists: with four or five routes the worst are what the best left.
    worstRoutes: life.length > 3 ? life.slice(Math.max(3, life.length - 3)).reverse() : [],
    trade: view.totals.lifetime,
    sold,
    contracts: { done: st.contractsDone, failed: st.contractsFailed },
    battlesWon: st.battlesWon,
    schemesFoiled: st.schemesFoiled,
    missionsDone: st.missionsDone,
    sabotaged: st.sabotaged,
    loansRepaid: st.loansRepaid,
    peak,
    highlights: (s.ledger?.highlights ?? []).slice(),
    variety: s.variety ? { events: s.variety.fired, temper: { ...s.variety.temper } } : null,
  };
}
