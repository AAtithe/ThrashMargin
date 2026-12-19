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
  /**
   * A sentence or two on what the objective means and how to do it in this game: which panel,
   * which button, which city, and what it needs first. Static words, not state.
   */
  tip?: string;
}

const sold = (s: GameState, g: GoodId) => s.houses.player.stats.sold[g] ?? 0;
const soldIn = (s: GameState, region: string, g: GoodId) => s.houses.player.stats.soldIn[region]?.[g] ?? 0;
const has = (s: GameState, kind: string, city?: string) =>
  s.buildings.some(b => b.owner === 'player' && b.kind === kind && (!city || b.city === city));
const count = (s: GameState, kind: string) => s.buildings.filter(b => b.owner === 'player' && b.kind === kind).length;
const visited = (s: GameState, city: string) => s.houses.player.stats.visited.includes(city);
const worth = (s: GameState) => netWorth(s, 'player');
const yes = (b: boolean): [number, number] => [b ? 1 : 0, 1];

/**
 * An objective. `needs`: the systems it asks the house to use (Story checks they are open by then).
 * `tip`: the advice behind its info button (panels.tsx), checked against the rules here and the
 * labels in the panels; a tip in Story names nothing its chapter has not yet opened.
 */
type ObjDef = { text: string; eval: (s: GameState) => [number, number]; needs?: SystemId[]; tip?: string };

/** Net worth, said once: every chapter's last objective starts with it. */
const WORTH = 'Net worth is on the House tab: cash less what you owe the Medici, plus goods, units and buildings at part of their cost, so borrowing does not raise it.';

export const OBJECTIVES: ObjDef[][] = [
  [
    { text: 'Enlarge the Bruges dyeworks to level 2', eval: s => [s.buildings.find(b => b.owner === 'player' && b.kind === 'workshop' && b.city === 'bruges')?.level ?? 0, 2],
      tip: 'Open Bruges on the map and, under Your house here, press Enlarge (2,800 d) on the Dyeworks; the Medici line pays what your cash cannot. Each level eats 2 wool, 1 alum and 1 madder and woad a day from the Bruges warehouse (wool is cheapest in London, madder in Antwerp), so keep them bought in.' },
    { text: 'Sell 80 bales of cloth', eval: s => [sold(s, 'cloth'), 80],
      tip: 'The dyeworks puts its cloth in the Bruges warehouse: sell it from Bruges\'s Market (Deal from: Warehouse), or carry it by mule train to Paris, Cologne or Italy, where it fetches more. Every bale sold anywhere counts, by hand or on a trade route.' },
    { text: 'Fulfil a condotta with a company of your own', eval: s => [s.houses.player.stats.contractsDone, 1],
      tip: 'Select Astorre\'s company (House tab, Units) and press Take it on Burgundy\'s winter quarters at Bruges under Condotte you could take: it lapses on 2 March, and the company need only stay 100 days. Any other offer will do if the company has the strength it asks and reaches the city by its date.' },
    { text: 'Reach a net worth of 6,000 ducats', eval: s => [worth(s), 6000],
      tip: `${WORTH} Keep the dyeworks fed and its cloth sold, and Astorre's condotta pays a bonus when it is done.` },
  ],
  [
    { text: 'Bring any of your units to Trebizond', eval: s => yes(visited(s, 'trebizond')),
      tip: 'Trebizond opens with this chapter, at the far end of the Black Sea: select any unit of yours, press Send to… and click Trebizond. A round ship sails there; a mule train crosses the sea on paid passage.' },
    { text: 'Sell 100 bales of silk in Italy', eval: s => [soldIn(s, 'italy', 'silk'), 100],
      tip: 'Buy silk cheap at Trebizond or Tabriz and sell it in Milan, Venice, Genoa, Florence, Rome or Naples: only sales in those six cities count. A round ship, bought in a port where you have an agency, carries 90 bales to a mule train\'s 24.' },
    { text: 'Open an agency in Florence', eval: s => yes(has(s, 'agency', 'florence')),
      tip: 'Open Florence on the map and press Build (400 d) beside Agency under Your house here. It gives you a warehouse and a better price there, and every other building in a city needs one first.' },
    { text: 'Reach a net worth of 14,000 ducats', eval: s => [worth(s), 14000],
      tip: `${WORTH} Silk from the Black Sea sold in Italy is this chapter's best trade.` },
  ],
  [
    { text: 'Fulfil a condotta in Cyprus (Famagusta or Kouklia)', eval: s => yes(CYPRUS.some(c => s.houses.player.stats.servedIn.includes(c))),
      tip: 'While this stands a garrison is always on offer at Famagusta or Kouklia (see the Condotte tab). Select a company with the strength it asks, Astorre\'s or one you hire, and press Take it under Condotte you could take: it marches there, by sea passage, and serves its days.' },
    { text: 'Build the sugar estate at Kouklia', eval: s => yes(has(s, 'workshop', 'kouklia')),
      tip: 'Open Kouklia on the map, Build its Agency (400 d) under Your house here, then Build the Sugar estate (1,400 d). It needs nothing fed in: each level makes 3 chests of sugar a day into the warehouse for 9 d in wages, and stops when the warehouse is full.' },
    { text: 'Sell 200 chests of sugar', eval: s => [sold(s, 'sugar'), 200],
      tip: 'Every chest sold anywhere counts: take the Kouklia estate\'s sugar, or buy it cheap at Kouklia, Famagusta or Alexandria, and sell it in Italy or the north, where it fetches far more.' },
    { text: 'Reach a net worth of 26,000 ducats', eval: s => [worth(s), 26000],
      tip: `${WORTH} Kouklia's sugar and the condotte of Cyprus pay best now.` },
  ],
  [
    { text: 'Bring any of your units to Timbuktu', eval: s => yes(visited(s, 'timbuktu')),
      tip: 'Timbuktu opens with this chapter, 38 days\' march inland from Gambia: select any unit of yours, press Send to… and click Timbuktu (a mule train crosses the sea on paid passage). The road is dangerous, so hire guards for a train that carries anything.' },
    { text: 'Sell 60 marks of gold', eval: s => [sold(s, 'gold'), 60],
      tip: 'Buy gold where it is cheap, at Timbuktu above all, or at Gambia, Tunis, Cairo and Alexandria, and sell it where it is dear: Bruges, Venice, Florence and Genoa. Every mark sold anywhere counts.' },
    { text: 'Open a bank of your own', eval: s => [count(s, 'bank'), 1],
      tip: 'Open a city where you have an agency (Bruges has one) and press Build (2,600 d) beside Bank under Your house here. It earns deposits every day, more in a rich city, adds to your Medici credit, and lets you lend to the prince there.' },
    { text: 'Reach a net worth of 42,000 ducats', eval: s => [worth(s), 42000],
      tip: `${WORTH} A bank adds a steady income, and gold has the widest margins on the map.` },
  ],
  [
    { text: 'Open agencies in Edinburgh and Alexandria', eval: s => [(has(s, 'agency', 'edinburgh') ? 1 : 0) + (has(s, 'agency', 'alexandria') ? 1 : 0), 2],
      tip: 'Open each city on the map and press Build (400 d) beside Agency under Your house here. Edinburgh opens with this chapter; Alexandria has been open since the third chapter.' },
    { text: 'Complete or foil 4 schemes (agents\' missions, rivals caught)', eval: s => [s.houses.player.stats.missionsDone + s.houses.player.stats.schemesFoiled, 4],
      tip: 'Buy an Agent (250 d) under Buy in a city where you have an agency, select it and give it a mission: Go to court (150 d in gifts, 20 days) always counts when done, while Watch them and Sabotage need the rival to have works in that city. A rival\'s scheme caught by your agent on Guard the house, or while you watch that house, counts too.' },
    { text: 'Have a prince repay a loan', eval: s => [s.houses.player.stats.loansRepaid, 1],
      tip: 'With a bank built, open the House tab, put the sum in the box under The Medici line (500 at least, paid from cash) and press Lend beside the bank\'s city under Lend to princes. The prince repays with interest a year later; one at war pays more but defaults more often.' },
    { text: 'Reach a net worth of 100,000 ducats', eval: s => [worth(s), 100000],
      tip: `${WORTH} Loans to princes count at their full amount while they are out.` },
  ],
  [
    { text: 'Sell 250 lasts of stockfish or timbers of furs', eval: s => [sold(s, 'stockfish') + sold(s, 'furs'), 250],
      tip: 'Buy stockfish at Thule or Danzig, or furs at Danzig or Caffa, and sell them where they are dear: furs in Florence, Venice, Alexandria or Constantinople, stockfish in Venice, Lisbon, Cologne or Bruges. The two add together, and a Stockfish drying works at Thule turns a barrel of salt into five lasts a day.' },
    { text: 'Rout a rival company in battle, or sabotage two rival works', eval: s => [Math.max(s.houses.player.stats.battlesWon * 2, s.houses.player.stats.sabotaged), 2],
      tip: 'Send an agent to a city where a rival has works (the Rivals tab lists them), choose the house under Against and press Sabotage: about half succeed after 12 days, more while you watch that house, and an agent caught costs standing. Or break a rival\'s company in battle, which happens when yours and theirs serve opposite sides of one war in the same city.' },
    { text: 'Reach a standing of 60', eval: s => [s.houses.player.standing, 60],
      tip: 'Standing (House tab) rises by 1 for each garrison served, 3 for each campaign completed and with every chapter\'s reward; a repaid loan of 2,000 ducats or more adds 1 while you are below 60. A broken condotta costs 4, and an agent caught or a slander at court 2.' },
    { text: 'Reach a net worth of 220,000 ducats', eval: s => [worth(s), 220000],
      tip: `${WORTH} Workshops and banks pay by the day; an idle ship, train or company only costs upkeep.` },
  ],
  [
    { text: 'Fulfil three condotte in this chapter', eval: s => [s.houses.player.stats.contractsDone - s.chapter.contractsAtStart, 3],
      tip: 'Only condotte finished since this chapter began count. Duke Charles\'s war hires companies round Geneva, Nancy and Cologne, and garrisons are offered across the map (Condotte tab): a garrison only has to sit out its days, a campaign must win its engagements.' },
    { text: 'Run three workshops', eval: s => [count(s, 'workshop'), 3],
      tip: 'Any three of your workshops count, the Bruges dyeworks among them. Open an agency in a city with a craft (glass at Venice, arms at Milan or Cologne, cloth at Florence or Ghent, sugar at Kouklia or Madeira, stockfish at Thule), then press Build beside its workshop.' },
    { text: 'Hold a company of strength 400 or more', eval: s => [Math.round(Math.max(0, ...s.units.filter(u => u.owner === 'player' && u.kind === 'company').map(u => companyStrength(u)))), 400],
      tip: 'One company must reach it. Strength is each man\'s worth (a lance 4, a gun 7, a handgunner 2.2, a crossbowman 1.5), raised by up to half for veterancy: select the company in a city that hires men (Milan hires all four) or has your barracks, and use Hire into this company.' },
    { text: 'Reach a net worth of 380,000 ducats', eval: s => [worth(s), 380000],
      tip: `${WORTH} A condotta's daily pay rises with your company's strength, up to twice what the employer asked for.` },
  ],
  [
    { text: 'Run banks in five cities', eval: s => [count(s, 'bank'), 5],
      tip: 'Each bank needs your agency in its city first: Build the Agency (400 d), then Build beside Bank (2,600 d) under Your house here. The richest cities, Bruges, Venice, Milan, Florence, Constantinople, Alexandria and Cairo, pay the most in deposits.' },
    { text: 'Reach a standing of 80', eval: s => [s.houses.player.standing, 80],
      tip: 'Past 60, loans to princes add no standing: it now comes from condotte, 3 for each campaign completed and 1 for each garrison served. A broken condotta costs 4 and a slander at court 2, which an agent on Guard the house at that court prevents.' },
    { text: 'Out-worth St Pol, Doria and the Vatachino', eval: s => yes(['stpol', 'doria', 'vatachino'].every(h => netWorth(s, h as 'stpol') < worth(s))),
      tip: 'The Rivals tab shows each house\'s net worth beside yours; the Medici do not count. Sabotage idles a rival\'s works for months, and an agent watching a house can foil its schemes against you.' },
    { text: 'Reach a net worth of 650,000 ducats', eval: s => [worth(s), 650000],
      tip: `${WORTH} Five banks, their loans to princes and every ship and train on a route are the house at full stretch.` },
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
    // The Medici do not lend until the second chapter, so the first chapter's tips speak of cash only.
    { text: 'Enlarge the Bruges dyeworks to level 2', eval: OBJECTIVES[0][0].eval, needs: ['trade'],
      tip: 'Open Bruges on the map and, under Your house here, press Enlarge (2,800 d) on the Dyeworks: it is paid from cash, so sell cloth first. Each level eats 2 wool, 1 alum and 1 madder and woad a day from the Bruges warehouse (wool is cheapest in London, madder in Antwerp), and stops when they run out.' },
    { ...OBJECTIVES[0][1], needs: ['trade'] },
    { text: 'Run a trade route once round', eval: s => [routeTrips(s), 1], needs: ['trade'],
      tip: 'Select your mule train and press Plan one under Trade route: add two cities or more, give each stop a good to Buy or Sell, and press Set the route. It counts once the train has worked every stop on it.' },
    { text: 'Reach a net worth of 6,000 ducats', eval: OBJECTIVES[0][3].eval,
      tip: 'Net worth is on the House tab: your cash less any debt, plus goods, trains and buildings at part of their cost. Keep the dyeworks fed and sell its cloth for more than its wool, alum and madder cost.' },
  ],
  [
    { ...OBJECTIVES[1][0], needs: ['trade'] },
    { ...OBJECTIVES[1][1], needs: ['trade'] },
    { text: 'Open a cloth workshop in Florence', eval: s => yes(has(s, 'workshop', 'florence')), needs: ['trade', 'works'],
      tip: 'Open Florence on the map, Build its Agency (400 d) under Your house here, then Build the Cloth workshop (1,400 d). Like the Bruges dyeworks it eats wool, alum and madder and woad, all on sale in Florence\'s own market.' },
    OBJECTIVES[1][3],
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
    return { text: d.text, have: Math.min(have, need), need, ...(d.tip ? { tip: d.tip } : {}) };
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

