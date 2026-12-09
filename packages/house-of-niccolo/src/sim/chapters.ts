/**
 * The eight chapters, after the novels. Each has four objectives; finishing them pays a reward,
 * opens new regions of the map, and starts the next chapter.
 */
import { CHAPTERS } from './content';
import { CHAPTER_WARS, activeWars, startWar } from './history';
import { recordChapter } from './ledger';
import type { GameState, GoodId } from './types';
import { adjustStanding, earn, log, netWorth, strength as companyStrength } from './world';

export interface Objective {
  text: string;
  /** Progress toward the target, for the bar. */
  have: number;
  need: number;
}

const sold = (s: GameState, g: GoodId) => s.houses.player.stats.sold[g] ?? 0;
const soldIn = (s: GameState, region: string, g: GoodId) => s.houses.player.stats.soldIn[region]?.[g] ?? 0;
const has = (s: GameState, kind: string, city?: string) =>
  s.buildings.some(b => b.owner === 'player' && b.kind === kind && (!city || b.city === city));
const count = (s: GameState, kind: string) => s.buildings.filter(b => b.owner === 'player' && b.kind === kind).length;
const visited = (s: GameState, city: string) => s.houses.player.stats.visited.includes(city);
const worth = (s: GameState) => netWorth(s, 'player');
const yes = (b: boolean): [number, number] => [b ? 1 : 0, 1];

type ObjDef = { text: string; eval: (s: GameState) => [number, number] };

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
    { text: 'Fulfil a condotta in Cyprus (Famagusta or Kouklia)', eval: s => yes(s.contracts.some(c => c.holder === 'player' && c.status === 'done' && (c.city === 'famagusta' || c.city === 'kouklia'))) },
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
    { text: 'Reach a net worth of 80,000 ducats', eval: s => [worth(s), 80000] },
  ],
  [
    { text: 'Sell 250 lasts of stockfish or timbers of furs', eval: s => [sold(s, 'stockfish') + sold(s, 'furs'), 250] },
    { text: 'Rout a rival company in battle, or sabotage two rival works', eval: s => [Math.max(s.houses.player.stats.battlesWon * 2, s.houses.player.stats.sabotaged), 2] },
    { text: 'Reach a standing of 60', eval: s => [s.houses.player.standing, 60] },
    { text: 'Reach a net worth of 150,000 ducats', eval: s => [worth(s), 150000] },
  ],
  [
    { text: 'Fulfil three condotte in this chapter', eval: s => [s.houses.player.stats.contractsDone - s.chapter.contractsAtStart, 3] },
    { text: 'Run three workshops', eval: s => [count(s, 'workshop'), 3] },
    { text: 'Hold a company of strength 400 or more', eval: s => [Math.round(Math.max(0, ...s.units.filter(u => u.owner === 'player' && u.kind === 'company').map(u => companyStrength(u)))), 400] },
    { text: 'Reach a net worth of 250,000 ducats', eval: s => [worth(s), 250000] },
  ],
  [
    { text: 'Run banks in five cities', eval: s => [count(s, 'bank'), 5] },
    { text: 'Reach a standing of 80', eval: s => [s.houses.player.standing, 80] },
    { text: 'Out-worth St Pol, Doria and the Vatachino', eval: s => yes(['stpol', 'doria', 'vatachino'].every(h => netWorth(s, h as 'stpol') < worth(s))) },
    { text: 'Reach a net worth of 400,000 ducats', eval: s => [worth(s), 400000] },
  ],
];


export function objectives(s: GameState): Objective[] {
  const defs = OBJECTIVES[Math.min(s.chapter.index, OBJECTIVES.length - 1)];
  return defs.map(d => {
    const [have, need] = d.eval(s);
    return { text: d.text, have: Math.min(have, need), need };
  });
}

/** Checked every day; once a week is plenty for the net-worth sums, so weekly unless cheap. */
export function checkChapter(s: GameState): void {
  if (s.chapter.won || s.status !== 'active') return;
  if (s.day % 3 !== 0) return;
  const objs = objectives(s);
  if (!objs.every(o => o.have >= o.need)) return;
  const ch = CHAPTERS[s.chapter.index];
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
  const ch = CHAPTERS[index];
  if (ch.opens.length) log(s, 'chapter', `New regions open to your house: ${ch.opens.join(', ')}.`, 'story');
  log(s, 'chapter', `${ch.title}. ${ch.intro}`, 'story');
  // A chapter whose story needs a war starts one if history has none running there.
  const w = CHAPTER_WARS[index];
  if (w && !activeWars(s).some(x => x.theatre.some(c => w.theatre.includes(c)))) {
    startWar(s, w, s.day, s.day + 420);
  }
}

