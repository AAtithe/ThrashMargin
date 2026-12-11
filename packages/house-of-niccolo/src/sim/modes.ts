/**
 * Three ways to play on one engine (`options.mode`):
 *
 *   - classic: the game as it was first built. Eight chapters open the map region by region; every
 *     system (trade, works, credit, arms, banks, agents) is open from the first day. It replays
 *     byte for byte as before modes existed (scripts/drive.ts checks the recorded hashes).
 *   - story: the same eight chapters, but the house's systems open one chapter at a time, so a new
 *     player meets one idea at a time. Every order for a system not yet open is refused with the
 *     chapter it opens in, Story's objectives use only what is open, and the hostile houses do not
 *     scheme against the player until agents open (the player could not answer them before).
 *   - free: every system and every region open from day one, no chapters and no chapter cards;
 *     the player chooses how it ends (the richest house on 1 January 1484, or a net worth reached),
 *     the difficulty and Varied fortunes (on by default). Bankruptcy still ends it.
 *
 * Everything here is a pure read or a no-op in classic, and draws no dice, so classic is unchanged.
 */
import { CHAPTERS, END_DAY, HOUSES, formatDate, type ChapterDef } from './content';
import type { FreeGoal, GameAction, GameMode, GameState, HouseId, SystemId } from './types';
import { log, makeUnit, netWorth } from './world';
import { armCompany } from './armies';

// ---------------------------------------------------------------------------------------------
// The modes and their presets.

export const MODES: GameMode[] = ['classic', 'story', 'free'];

/** The mode the lobby offers a new player first. */
export const DEFAULT_MODE: GameMode = 'story';

export interface ModeDef {
  id: GameMode;
  name: string;
  /** One line for the lobby. */
  blurb: string;
}

export const MODE_INFO: Record<GameMode, ModeDef> = {
  story: { id: 'story', name: 'Story', blurb: 'The eight chapters, opening one part of the house at a time: the best way to learn the game.' },
  classic: { id: 'classic', name: 'Classic', blurb: 'The eight chapters with every part of the house open from the first day.' },
  free: { id: 'free', name: 'Free play', blurb: 'The whole map and every part of the house from 1460, no chapters, and an end of your choosing.' },
};

/** The net worths a free play game may be set to reach (the lobby's choices). */
export const GOAL_TARGETS = [250000, 500000, 1000000] as const;

/** Bounds on a free play target, for a create call that names its own. */
export const GOAL_MIN = 50000;
export const GOAL_MAX = 10000000;

export interface ModePreset {
  /** Varied fortunes when the create call leaves it out (variety.ts). */
  variety: boolean;
  /** Free play's goal when the create call leaves it out; null in the chapter modes. */
  goal: FreeGoal | null;
  /** Which objective table the chapters use, or none. */
  objectives: 'classic' | 'story' | 'none';
  /** Systems open one chapter at a time (SYSTEMS); otherwise all are open from the start. */
  unlocks: boolean;
  /** The map opens region by region with the chapters; otherwise every region is open. */
  mapByChapter: boolean;
  /** The house starts with Astorre's company and the Burgundian winter quarters offer. */
  startCompany: boolean;
  /**
   * A share of net worth a year that every house, the player's and the four rivals', pays on top of
   * its household (tick.ts, ai.ts). Zero in the chapter modes. Free play opens every system on the
   * first day, so without it a fortune of 500,000 was a mid-game milestone; paid by all five houses
   * alike, it slows every fortune and leaves the race between them as it was.
   */
  household: number;
  /**
   * Armies (armies.ts): battles reported on the map and in the news, a company's stance and its
   * captain falling back from a hopeless battle, named captains with a trait, ranks and a record,
   * sorties against garrisons, escorts for mule trains, patrols that hunt brigands, and a swift
   * bonus for a campaign won early. Off in Classic, which stays the faithful game.
   */
  armies: boolean;
}

/**
 * Every mode states every toggle (CLAUDE.md invariant 3; the harness asserts it), so a rule added
 * later cannot leak into a mode by omission. Classic is the faithful game.
 */
export const MODE_PRESETS: Record<GameMode, ModePreset> = {
  classic: { variety: false, goal: null, objectives: 'classic', unlocks: false, mapByChapter: true, startCompany: true, household: 0, armies: false },
  story: { variety: false, goal: null, objectives: 'story', unlocks: true, mapByChapter: true, startCompany: false, household: 0, armies: true },
  free: { variety: true, goal: { kind: 'richest' }, objectives: 'none', unlocks: false, mapByChapter: false, startCompany: true, household: 0.075, armies: true },
};

export function modeOf(s: GameState): GameMode {
  return s.options?.mode ?? 'classic';
}

export function presetOf(s: GameState): ModePreset {
  return MODE_PRESETS[modeOf(s)] ?? MODE_PRESETS.classic;
}

/** A goal as given by a create call, made safe: null outside free play, a sensible one inside it. */
export function cleanGoal(mode: GameMode, goal: unknown): FreeGoal | null {
  if (mode !== 'free') return null;
  const g = goal as Partial<FreeGoal> | null | undefined;
  if (g && g.kind === 'target') {
    const w = Math.round(Number((g as { worth?: unknown }).worth));
    if (Number.isFinite(w) && w >= GOAL_MIN && w <= GOAL_MAX) return { kind: 'target', worth: w };
  }
  if (g && g.kind === 'richest') return { kind: 'richest' };
  return MODE_PRESETS.free.goal ? { ...MODE_PRESETS.free.goal } : { kind: 'richest' };
}

// ---------------------------------------------------------------------------------------------
// Story's systems.

export interface SystemDef {
  id: SystemId;
  name: string;
  /** One line: what it covers. */
  blurb: string;
  /** The chapter (an index into CHAPTERS, 0 for the first) it opens in. */
  chapter: number;
  /** Two or three sentences for the card the UI shows when it opens. */
  teach: string;
  /** The start of the refusal while it is shut: "<locked> in chapter 4, Scales of Gold." */
  locked: string;
  /** The orders it covers, for the UI (BUILD is split by kind: see systemFor). */
  orders: string[];
}

export const SYSTEMS: SystemDef[] = [
  {
    id: 'trade', name: 'Trade', chapter: 0,
    blurb: 'Buying and selling, mule trains and ships, trade routes, agencies, and the Bruges dyeworks.',
    teach: 'Buy where a good is made and sell where it is wanted: each city\'s market shows what it produces and what it craves. '
      + 'A trade route lets a train or a ship run its loop by itself, buying and selling at every stop. '
      + 'An agency gives the house a warehouse and a better price in its city, and the Bruges dyeworks turns wool, alum and dyes into cloth there.',
    locked: 'Trade is open',
    orders: ['MOVE', 'STOP', 'BUY', 'SELL', 'TRANSFER', 'BUY_UNIT (trains and ships)', 'SET_ROUTE', 'GUARDS', 'BUILD (agency, and enlarging works you own)'],
  },
  {
    id: 'works', name: 'Workshops and shipyards', chapter: 1,
    blurb: 'A workshop in any city with a craft of its own, and shipyards in ports.',
    teach: 'Many cities have a craft of their own: glass at Venice, arms at Milan and Cologne, cloth at Florence, sugar on Cyprus. '
      + 'A workshop makes it every day into your agency\'s warehouse for a daily wage, so keep it fed and sell what it makes. '
      + 'A shipyard builds ships a fifth cheaper, and galleys in its port.',
    locked: 'Workshops outside Bruges, and shipyards, open',
    orders: ['BUILD (workshop, shipyard)'],
  },
  {
    id: 'credit', name: 'The Medici credit line', chapter: 1,
    blurb: 'Borrow from the Medici, and repay, at ten in the hundred a year.',
    teach: 'Tommaso Portinari will now lend to your house: the line grows with your net worth, your banks and your standing, and you may spend on it as if it were cash. '
      + 'Interest is ten in the hundred a year, and spare cash over 2,000 pays the debt down by itself. '
      + 'Stay over your limit for 91 days and the Medici break the house up.',
    locked: 'The Medici credit line opens',
    orders: ['BORROW', 'REPAY'],
  },
  {
    id: 'arms', name: 'Companies and condotte', chapter: 2,
    blurb: 'Hire a company troop by troop, serve princes under contract, patrol the roads; barracks.',
    teach: 'Princes at war pay well for a company that arrives on time. Hire lances, crossbowmen and guns where a city offers them, take a condotta from the Condotte page and march to its city by the date: a garrison serves its days, a campaign must win its engagements. '
      + 'Astorre\'s company is back in your service at Bruges. Set each company\'s stance, let it escort a mule train, or patrol to hunt the brigands on the roads near it.',
    locked: 'Companies and condotte open',
    orders: ['RECRUIT', 'TAKE_CONTRACT', 'PATROL', 'STANCE', 'ESCORT', 'BUILD (barracks)'],
  },
  {
    id: 'banking', name: 'Banks and loans to princes', chapter: 3,
    blurb: 'Banks for a steady income and more credit, and loans to the princes of their cities.',
    teach: 'A bank takes deposits for a steady income, more in a rich city and for a house of standing, and adds to your Medici credit. '
      + 'It also lends to the prince of its city: 500 ducats at least, for a year, at 8 in the hundred, or 18 if he is at war. '
      + 'A prince who repays thinks better of you; one who cannot loses you the money.',
    locked: 'Banks open',
    orders: ['BUILD (bank)', 'LEND'],
  },
  {
    id: 'agents', name: 'Agents and missions', chapter: 4,
    blurb: 'Agents at court, watching a rival, sabotaging their works, or on guard.',
    teach: 'An agent is bought wherever you have an agency. Send one to court for a prince\'s favour, to watch a rival\'s books and schemes, to sabotage a rival\'s works, or to guard a court against slander and fire. '
      + 'Your rivals have agents too, and from now on St Pol and Doria will move against you: a guard or a watcher is how you catch them.',
    locked: 'Agents open',
    orders: ['BUY_UNIT (agent)', 'MISSION'],
  },
];

export const SYSTEM: Record<SystemId, SystemDef> = Object.fromEntries(SYSTEMS.map(d => [d.id, d])) as Record<SystemId, SystemDef>;
export const SYSTEM_IDS: SystemId[] = SYSTEMS.map(d => d.id);

/** The chapter (index into CHAPTERS) a system opens in, in Story. */
export function unlockChapter(id: SystemId): number {
  return SYSTEM[id].chapter;
}

/** The systems that open with a chapter, in Story (the first chapter's are open from the start). */
export function systemsOpenedAt(chapter: number): SystemId[] {
  return SYSTEMS.filter(d => d.chapter === chapter).map(d => d.id);
}

export function systemOpen(s: GameState, id: SystemId): boolean {
  if (!presetOf(s).unlocks) return true;
  return !!s.story && s.story.open.includes(id);
}

/** What is open to the house: every system outside Story. */
export function systemsOpen(s: GameState): Record<SystemId, boolean> {
  return Object.fromEntries(SYSTEM_IDS.map(id => [id, systemOpen(s, id)])) as Record<SystemId, boolean>;
}

/**
 * The system an order needs, or null when it needs none beyond trade. Enlarging works the house
 * already owns is always allowed (the Bruges dyeworks in the first chapter of Story).
 */
export function systemFor(s: GameState, a: GameAction): SystemId | null {
  switch (a.type) {
    case 'BORROW':
    case 'REPAY':
      return 'credit';
    case 'RECRUIT':
    case 'TAKE_CONTRACT':
    case 'PATROL':
    case 'STANCE':
    case 'ESCORT':
      return 'arms';
    case 'LEND':
      return 'banking';
    case 'MISSION':
      return 'agents';
    case 'BUY_UNIT':
      return a.kind === 'agent' ? 'agents' : null;
    case 'BUILD':
      if (a.kind === 'bank') return 'banking';
      if (a.kind === 'barracks') return 'arms';
      if (a.kind === 'workshop' || a.kind === 'shipyard') {
        const own = s.buildings.some(b => b.owner === 'player' && b.city === a.city && b.kind === a.kind);
        return own ? null : 'works';
      }
      return null;
    default:
      return null;
  }
}

/** The sentence a locked system's order is refused with: "Banks open in chapter 4, Scales of Gold." */
export function lockedText(id: SystemId): string {
  const ch = SYSTEM[id].chapter;
  return `${SYSTEM[id].locked} in chapter ${ch + 1}, ${CHAPTERS[ch].title}.`;
}

/**
 * Why an order is refused because its system is not yet open (Story only), or null. Repaying a debt
 * the house has run up (upkeep beyond its cash draws on the Medici) is never refused.
 */
export function lockedReason(s: GameState, a: GameAction): string | null {
  if (!presetOf(s).unlocks) return null;
  const id = systemFor(s, a);
  if (!id || systemOpen(s, id)) return null;
  if (a.type === 'REPAY' && s.houses.player.debt > 0) return null;
  return lockedText(id);
}

/** Story: open the systems of a chapter, each with a chronicle entry. A no-op in the other modes. */
export function openSystems(s: GameState, chapter: number): void {
  if (!presetOf(s).unlocks) return;
  if (!s.story) s.story = { open: [] };
  for (const id of systemsOpenedAt(chapter)) {
    if (s.story.open.includes(id)) continue;
    s.story.open.push(id);
    const d = SYSTEM[id];
    log(s, 'chapter', `Open to your house: ${d.name.toLowerCase()}. ${d.blurb}`, 'story');
    if (id === 'arms' && !s.units.some(u => u.owner === 'player' && u.kind === 'company')) {
      // Astorre comes back from the south with his company, small and owed money, as in 1460.
      const company = makeUnit(s, 'player', 'company', 'bruges', 'Astorre\'s company');
      company.troops = { lance: 8, crossbow: 20, handgun: 0, gun: 0 };
      company.veterancy = 0.3;
      if (presetOf(s).armies) armCompany(s, company);
      log(s, 'fleet', 'Astorre\'s company is back at Bruges and in your service, looking for a prince to pay it.', 'good', 'bruges');
    }
  }
}

/** Story: the systems that should be open at a chapter (all of them once the game is won). */
export function systemsDueAt(chapter: number): SystemId[] {
  return SYSTEMS.filter(d => d.chapter <= chapter).map(d => d.id);
}

// ---------------------------------------------------------------------------------------------
// Story's words where they differ from Classic's: the first chapter has no company in it.

const STORY_TEXT: Partial<Record<number, Partial<Pick<ChapterDef, 'intro' | 'outro'>>>> = {
  0: {
    intro: 'Bruges, 1460. Marian de Charetty\'s dyeworks, one mule train, and a lad called Claes who sees further than anyone thinks. Astorre and his company are away south for the winter. Feed the dyeworks, sell its cloth, set a train on a trade route of its own, and make the house pay.',
    outro: 'The dyeworks run, the trains come home full, and the Charetty name is worth more than it was. Florence and the East are calling, and the Medici will lend.',
  },
  1: {
    outro: 'Silk from the Black Sea fills Italian looms with your mark on the bales, and your own works stand in Florence. Cyprus is at war, and Astorre is on his way home.',
  },
  4: {
    intro: 'Scotland and Egypt, Edinburgh and Alexandria. Men are hunting a unicorn, and from now on St Pol and Doria will be hunting you: set an agent to watch them, or to guard.',
  },
};

/** A chapter's title, words, regions and reward as this game tells it (Story has its own words). */
export function chapterText(s: GameState, index: number): ChapterDef {
  const c = CHAPTERS[Math.max(0, Math.min(index, CHAPTERS.length - 1))];
  const o = modeOf(s) === 'story' ? STORY_TEXT[c.index] : undefined;
  return o ? { ...c, ...o } : c;
}

/** Free play's opening words. */
export function freeIntro(goal: FreeGoal | null): string {
  return `Bruges, 1460: the Charetty dyeworks, a mule train and Astorre's company, and the whole map open to your house. ${goalText(goal)} Play on to the first day of 1484.`;
}

// ---------------------------------------------------------------------------------------------
// Free play's goal.

/** 250000 as "250,000" (no locale: the simulation's words are the same everywhere). */
function thousands(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function goalText(goal: FreeGoal | null): string {
  if (!goal) return '';
  return goal.kind === 'target'
    ? `The goal: a house worth ${thousands(goal.worth)} ducats.`
    : 'The goal: the richest of the five houses on 1 January 1484.';
}

export interface GoalStatus {
  goal: FreeGoal;
  /** What the goal says, for a heading. */
  text: string;
  /** Met: the target reached, or (richest) first on the last day. */
  met: boolean;
  metDay: number | null;
  /** The game is over and the goal was not met. */
  failed: boolean;
  worth: number;
  /** The target (target goals), or the richest rival's worth (richest). */
  target: number;
  /** The house's place among the five today, 1 to 5. */
  place: number;
}

const HOUSE_IDS: HouseId[] = ['player', ...HOUSES.map(h => h.id as HouseId)];

/** The player's place by net worth among the five houses, 1 to 5. */
export function placeOf(s: GameState): number {
  const mine = netWorth(s, 'player');
  return 1 + HOUSE_IDS.filter(id => id !== 'player' && netWorth(s, id) > mine).length;
}

export function goalStatus(s: GameState): GoalStatus | null {
  const goal = s.options?.goal;
  if (modeOf(s) !== 'free' || !goal) return null;
  const worth = netWorth(s, 'player');
  const richest = Math.max(...HOUSE_IDS.filter(id => id !== 'player').map(id => netWorth(s, id)));
  const met = s.chapter.won;
  return {
    goal,
    text: goalText(goal),
    met,
    metDay: s.chapter.wonDay,
    failed: s.status === 'ended' && !met,
    worth,
    target: goal.kind === 'target' ? goal.worth : richest,
    place: placeOf(s),
  };
}

/** Free play's goals explained, for the info button beside the goal (chapters.ts tips for the rest). */
export const GOAL_TIPS = {
  target: 'Net worth is on the House tab: cash less what you owe the Medici, plus goods, units, buildings and loans to princes at part of their value. '
    + 'Every region and every part of the house is open from the first day, and every house pays a household on its worth, so it has to keep growing.',
  richest: 'On 1 January 1484 your net worth must top St Pol, Doria, the Vatachino and the Medici; first place before then shows as leading, not done. '
    + 'The five houses below are ranked by net worth today, and sabotage idles a rival\'s works for months.',
} as const;

/** Free play's goal as objectives, for the panel that shows a chapter's in the other modes. */
export function goalObjectives(s: GameState): { text: string; have: number; need: number; provisional?: string; tip?: string }[] {
  const goal = s.options?.goal;
  if (!goal) return [];
  if (goal.kind === 'target') {
    const need = goal.worth;
    return [{ text: `Reach a net worth of ${thousands(need)} ducats`, have: Math.min(netWorth(s, 'player'), need), need, tip: GOAL_TIPS.target }];
  }
  // Out-worth the four rivals; met for good only on the last day, so first place before then is a lead.
  const behind = 4 - (placeOf(s) - 1);
  const leading = behind === 4 && !s.chapter.won && s.status === 'active';
  return [{ text: 'Be the richest of the five houses on 1 January 1484', have: s.chapter.won ? 4 : behind, need: 4, ...(leading ? { provisional: 'leading' } : {}), tip: GOAL_TIPS.richest }];
}

/** Free play, every few days: a target reached wins the game, which plays on to 1484. */
export function checkGoal(s: GameState): void {
  const goal = s.options.goal;
  if (!goal || goal.kind !== 'target' || s.chapter.won || s.status !== 'active') return;
  const worth = netWorth(s, 'player');
  if (worth < goal.worth) return;
  s.chapter.won = true;
  s.chapter.wonDay = s.day;
  log(s, 'chapter', `On ${formatDate(s.day)} the house is worth ${thousands(worth)} ducats: the goal is met. Play on to 1484 for the final ledger.`, 'story');
}

/** Free play, on the last day: the richest house wins. A no-op in the other modes. */
export function settleGoal(s: GameState): void {
  if (modeOf(s) !== 'free' || s.day < END_DAY) return;
  const goal = s.options.goal;
  if (!goal || goal.kind !== 'richest' || s.chapter.won) return;
  if (placeOf(s) === 1) {
    s.chapter.won = true;
    s.chapter.wonDay = s.day;
    log(s, 'chapter', 'The first day of 1484, and no house in Christendom is worth more than yours: the goal is met.', 'story');
  } else {
    log(s, 'chapter', `The first day of 1484, and your house stands ${['', 'first', 'second', 'third', 'fourth', 'fifth'][placeOf(s)]} of the five: the goal is not met.`, 'story');
  }
}
