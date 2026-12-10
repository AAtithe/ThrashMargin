/**
 * The eight chapters, after the novels. Each has four objectives; finishing them pays a reward,
 * opens new regions of the map, and starts the next chapter.
 */
import { CHAPTERS } from './content';
import { CYPRUS } from './contracts';
import { CHAPTER_WARS, activeWars, startWar } from './history';
import { recordChapter } from './ledger';
import { checkGoal, chapterText, goalObjectives, openSystems, presetOf } from './modes';
import type { GameState, GoodId, SystemId } from './types';
import { adjustStanding, earn, log, netWorth, strength as companyStrength } from './world';

export interface Objective {
  text: string;
  /** Progress toward the target, for the bar. */
  have: number;
  need: number;
  /**
   * The figures say met but it is not settled yet (free play's richest house before 1484): shown as
   * this word, not ticked.
   */
  provisional?: string;
}

const sold = (s: GameState, g: GoodId) => s.houses.player.stats.sold[g] ?? 0;
const soldIn = (s: GameState, region: string, g: GoodId) => s.houses.player.stats.soldIn[region]?.[g] ?? 0;
const has = (s: GameState, kind: string, city?: string) =>
  s.buildings.some(b => b.owner === 'player' && b.kind === kind && (!city || b.city === city));
const count = (s: GameState, kind: string) => s.buildings.filter(b => b.owner === 'player' && b.kind === kind).length;
const visited = (s: GameState, city: string) => s.houses.player.stats.visited.includes(city);
const worth = (s: GameState) => netWorth(s, 'player');
const yes = (b: boolean): [number, number] => [b ? 1 : 0, 1];

/** An objective. `needs`: the systems it asks the house to use (Story checks they are open by then). */
type ObjDef = { text: string; eval: (s: GameState) => [number, number]; needs?: SystemId[] };

export const OBJECTIVES: ObjDef[][] = [
  [
    { text: 'Enlarge the Bruges dyeworks to level 2', eval: s => [s.buildings.find(b => b.owner === 'player' && b.kind === 'workshop' && b.city === 'bruges')?.level ?? 0, 2] },
    { text: 'Sell 80 bales of cloth', eval: s => [sold(s, 'cloth'), 80] },
    { text: 'Fulfil a condotta with a company of your own', eval: s => [s.houses.player.stats.contractsDone, 1] },
    { text: 'Reach a net worth of 6,000 ducats', eval: s => [worth(s), 6000] },
  ],
  [
    { text: 'Bring any of your units to Trebizond', eval: s => yes(visited(s, 'trebizond')) },
    { text: 'Sell 100 bales of silk in Italy', eval: s => [soldIn(s, 'italy', 'silk'), 100] },
    { text: 'Open an agency in Florence', eval: s => yes(has(s, 'agency', 'florence')) },
    { text: 'Reach a net worth of 14,000 ducats', eval: s => [worth(s), 14000] },
  ],
  [
    { text: 'Fulfil a condotta in Cyprus (Famagusta or Kouklia)', eval: s => yes(CYPRUS.some(c => s.houses.player.stats.servedIn.includes(c))) },
    { text: 'Build the sugar estate at Kouklia', eval: s => yes(has(s, 'workshop', 'kouklia')) },
    { text: 'Sell 200 chests of sugar', eval: s => [sold(s, 'sugar'), 200] },
    { text: 'Reach a net worth of 26,000 ducats', eval: s => [worth(s), 26000] },
  ],
  [
    { text: 'Bring any of your units to Timbuktu', eval: s => yes(visited(s, 'timbuktu')) },
    { text: 'Sell 60 marks of gold', eval: s => [sold(s, 'gold'), 60] },
    { text: 'Open a bank of your own', eval: s => [count(s, 'bank'), 1] },
    { text: 'Reach a net worth of 42,000 ducats', eval: s => [worth(s), 42000] },
  ],
  [
    { text: 'Open agencies in Edinburgh and Alexandria', eval: s => [(has(s, 'agency', 'edinburgh') ? 1 : 0) + (has(s, 'agency', 'alexandria') ? 1 : 0), 2] },
    { text: 'Complete or foil 4 schemes (agents\' missions, rivals caught)', eval: s => [s.houses.player.stats.missionsDone + s.houses.player.stats.schemesFoiled, 4] },
    { text: 'Have a prince repay a loan', eval: s => [s.houses.player.stats.loansRepaid, 1] },
    { text: 'Reach a net worth of 100,000 ducats', eval: s => [worth(s), 100000] },
  ],
  [
    { text: 'Sell 250 lasts of stockfish or timbers of furs', eval: s => [sold(s, 'stockfish') + sold(s, 'furs'), 250] },
    { text: 'Rout a rival company in battle, or sabotage two rival works', eval: s => [Math.max(s.houses.player.stats.battlesWon * 2, s.houses.player.stats.sabotaged), 2] },
    { text: 'Reach a standing of 60', eval: s => [s.houses.player.standing, 60] },
    { text: 'Reach a net worth of 220,000 ducats', eval: s => [worth(s), 220000] },
  ],
  [
    { text: 'Fulfil three condotte in this chapter', eval: s => [s.houses.player.stats.contractsDone - s.chapter.contractsAtStart, 3] },
    { text: 'Run three workshops', eval: s => [count(s, 'workshop'), 3] },
    { text: 'Hold a company of strength 400 or more', eval: s => [Math.round(Math.max(0, ...s.units.filter(u => u.owner === 'player' && u.kind === 'company').map(u => companyStrength(u)))), 400] },
    { text: 'Reach a net worth of 380,000 ducats', eval: s => [worth(s), 380000] },
  ],
  [
    { text: 'Run banks in five cities', eval: s => [count(s, 'bank'), 5] },
    { text: 'Reach a standing of 80', eval: s => [s.houses.player.standing, 80] },
    { text: 'Out-worth St Pol, Doria and the Vatachino', eval: s => yes(['stpol', 'doria', 'vatachino'].every(h => netWorth(s, h as 'stpol') < worth(s))) },
    { text: 'Reach a net worth of 650,000 ducats', eval: s => [worth(s), 650000] },
  ],
];

/** The most loops any one of the house's trade routes has run. */
const routeTrips = (s: GameState) => Math.max(0, ...Object.values(s.ledger?.lifetime ?? {}).map(l => l.trips));

/**
 * Story's objectives: each chapter's title, regions and spirit, using only the systems open by then
 * (modes.ts SYSTEMS). The first chapter has no condotta (companies open in the third), so it asks for
 * a trade route instead; the second asks for works of your own in Florence, its new system. From the
 * third on they are Classic's, whose every system is open in Story by the chapter that asks for it.
 */
export const STORY_OBJECTIVES: ObjDef[][] = [
  [
    { text: 'Enlarge the Bruges dyeworks to level 2', eval: OBJECTIVES[0][0].eval, needs: ['trade'] },
    { text: 'Sell 80 bales of cloth', eval: OBJECTIVES[0][1].eval, needs: ['trade'] },
    { text: 'Run a trade route once round', eval: s => [routeTrips(s), 1], needs: ['trade'] },
    { text: 'Reach a net worth of 6,000 ducats', eval: OBJECTIVES[0][3].eval },
  ],
  [
    { text: 'Bring any of your units to Trebizond', eval: OBJECTIVES[1][0].eval, needs: ['trade'] },
    { text: 'Sell 100 bales of silk in Italy', eval: OBJECTIVES[1][1].eval, needs: ['trade'] },
    { text: 'Open a cloth workshop in Florence', eval: s => yes(has(s, 'workshop', 'florence')), needs: ['trade', 'works'] },
    { text: 'Reach a net worth of 14,000 ducats', eval: OBJECTIVES[1][3].eval },
  ],
  [
    { ...OBJECTIVES[2][0], needs: ['arms'] },
    { ...OBJECTIVES[2][1], needs: ['works'] },
    { ...OBJECTIVES[2][2], needs: ['trade'] },
    OBJECTIVES[2][3],
  ],
  [
    { ...OBJECTIVES[3][0], needs: ['trade'] },
    { ...OBJECTIVES[3][1], needs: ['trade'] },
    { ...OBJECTIVES[3][2], needs: ['banking'] },
    OBJECTIVES[3][3],
  ],
  [
    { ...OBJECTIVES[4][0], needs: ['trade'] },
    { ...OBJECTIVES[4][1], needs: ['agents'] },
    { ...OBJECTIVES[4][2], needs: ['banking'] },
    OBJECTIVES[4][3],
  ],
  [
    { ...OBJECTIVES[5][0], needs: ['trade', 'works'] },
    { ...OBJECTIVES[5][1], needs: ['agents'] },
    OBJECTIVES[5][2],
    OBJECTIVES[5][3],
  ],
  [
    { ...OBJECTIVES[6][0], needs: ['arms'] },
    { ...OBJECTIVES[6][1], needs: ['works'] },
    { ...OBJECTIVES[6][2], needs: ['arms'] },
    OBJECTIVES[6][3],
  ],
  [
    { ...OBJECTIVES[7][0], needs: ['banking'] },
    OBJECTIVES[7][1],
    OBJECTIVES[7][2],
    OBJECTIVES[7][3],
  ],
];

/** The objective table a game's chapters use: Classic's, Story's, or none (free play). */
export function objectiveTable(s: GameState): ObjDef[][] | null {
  const t = presetOf(s).objectives;
  return t === 'story' ? STORY_OBJECTIVES : t === 'classic' ? OBJECTIVES : null;
}

/** The current chapter's objectives; in free play, the goal as an objective. */
export function objectives(s: GameState): Objective[] {
  const table = objectiveTable(s);
  if (!table) return goalObjectives(s);
  const defs = table[Math.min(s.chapter.index, table.length - 1)];
  return defs.map(d => {
    const [have, need] = d.eval(s);
    return { text: d.text, have: Math.min(have, need), need };
  });
}

/** Checked every day; once a week is plenty for the net-worth sums, so weekly unless cheap. */
export function checkChapter(s: GameState): void {
  if (s.chapter.won || s.status !== 'active') return;
  if (s.day % 3 !== 0) return;
  // Free play has no chapters: a target goal is checked here instead.
  if (!objectiveTable(s)) return checkGoal(s);
  const objs = objectives(s);
  if (!objs.every(o => o.have >= o.need)) return;
  const ch = chapterText(s, s.chapter.index);
  earn(s, 'player', ch.reward.cash, 'rewards');
  adjustStanding(s, 'player', ch.reward.standing);
  log(s, 'chapter', `${ch.title} is complete. ${ch.outro}${ch.reward.cash ? ` The house banks ${ch.reward.cash} ducats.` : ''}`, 'story');
  s.chapter.pendingCard = s.chapter.index;
  recordChapter(s, s.chapter.index);
  if (s.chapter.index >= CHAPTERS.length - 1) {
    s.chapter.won = true;
    s.chapter.wonDay = s.day;
    return;
  }
  beginChapter(s, s.chapter.index + 1);
}

export function beginChapter(s: GameState, index: number): void {
  s.chapter.index = index;
  s.chapter.began = s.day;
  s.chapter.contractsAtStart = s.houses.player.stats.contractsDone;
  const ch = chapterText(s, index);
  if (ch.opens.length) log(s, 'chapter', `New regions open to your house: ${ch.opens.join(', ')}.`, 'story');
  log(s, 'chapter', `${ch.title}. ${ch.intro}`, 'story');
  // Story: the chapter's systems open (a no-op in the other modes).
  openSystems(s, index);
  // A chapter whose story needs a war starts one if history has none running there.
  const w = CHAPTER_WARS[index];
  if (w && !activeWars(s).some(x => x.theatre.some(c => w.theatre.includes(c)))) {
    startWar(s, w, s.day, s.day + 420);
  }
}

