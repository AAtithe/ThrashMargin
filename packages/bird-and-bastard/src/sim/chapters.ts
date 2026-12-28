/**
 * The chapters (dalegarth-design.md §5 and "D8 as it is to be built"): when each is played, what it asks, what is put to the
 * head of the house in it, and what it opens. Nothing here acts in a dale without `saga`.
 */
import { DIFFICULTY, FIRST_YEAR, YEAR } from './rules';
import { homesIn } from './growth';
import type { Objective } from './objectives';
import type { GameState, Result, Saga } from './types';

export interface Choice {
  id: string;
  label: string;
  /** What it does, with its figures. Nothing an answer does is hidden from whoever gives it, but where the text says so. */
  does: string;
}
export interface Question {
  title: string;
  text: string;
  choices: readonly Choice[];
}
export interface Chapter {
  no: number;
  title: string;
  /** Lady Day of the first year, and of the year it closes. */
  from: number;
  to: number;
  /** The page a chapter opens with: where the family stands and what the trouble is. */
  opening: string;
  /** What it opens, in a line each. */
  opens: readonly string[];
  /** The last aim, on which it is judged. */
  aim: string;
  /** What of it is recorded and what is invented. */
  note: string;
}

const BLANK = { opening: '', opens: [], aim: '', note: '' } as const;
export const CHAPTERS: readonly Chapter[] = [
  { no: 1, title: 'The Heiress', from: 1345, to: 1351, ...BLANK },
  { no: 2, title: 'Empty Tofts', from: 1362, to: 1370, ...BLANK },
  { no: 3, title: 'Ponsonby', from: 1386, to: 1394, ...BLANK },
  { no: 4, title: 'The Sea Gate', from: 1415, to: 1423, ...BLANK },
  { no: 5, title: 'Dalegarth', from: 1437, to: 1445, ...BLANK },
  { no: 6, title: 'The King on the Fell', from: 1461, to: 1467, ...BLANK },
  { no: 7, title: 'Gloucester’s North', from: 1478, to: 1484, ...BLANK },
];
export const tickOf = (year: number) => (year - FIRST_YEAR) * YEAR;
export const chapterOf = (s: GameState): Chapter | null => (s.saga ? CHAPTERS[s.saga.chapter - 1] : null);

export const newSaga = (): Saga => ({ chapter: 1, ask: null, answers: [], marks: {}, past: [], tale: null, lords: null, done: false });
export const copySaga = (g: Saga): Saga => ({
  ...g, answers: g.answers.slice(), marks: { ...g.marks }, past: g.past.slice(), lords: g.lords && g.lords.map(l => ({ ...l, deeds: l.deeds.slice() })),
});

/** The aims of the chapter in hand. In the first they are the first chapter's own (objectives.ts). */
export const aimsOf = (_s: GameState): readonly Objective[] | null => null;

/** How the chapter would be judged if it closed today. */
export function judge(s: GameState): Result {
  const n = homesIn(s);
  return n >= DIFFICULTY[s.setup.difficulty].goal ? 'thriving' : n >= 5 ? 'held' : 'faded';
}

/** Who your overlord is said to be: Percy is not named before the third chapter. */
export const overlord = (s: GameState): string => (s.saga && s.saga.chapter < 3 ? 'your overlord' : 'Percy');

/** Why the chapter that has just closed was judged as it was, in a sentence. */
export const whyJudged = (s: GameState): string => {
  const c = s.saga?.past[s.saga.past.length - 1];
  return c ? `${c.households} ${c.households === 1 ? 'household' : 'households'} on Lady Day, against the ${DIFFICULTY[s.setup.difficulty].goal} set at the beginning.` : '';
};

/** What is put to the head of the house, as the screen shows it. */
export const questionOf = (_s: GameState): Question | null => null;
/** Why an answer cannot be given, or null. */
export const answerRefusal = (s: GameState, ask: string, choice: string): string | null =>
  !s.saga?.ask ? 'Nothing is asked of you.' : s.saga.ask.id !== ask || !questionOf(s)?.choices.some(c => c.id === choice) ? 'That is not what is asked.' : null;
/** An answer that has not been refused, on a draft. */
export function answer(s: GameState, choice: string): void {
  s.saga!.answers.push([s.saga!.ask!.id, choice]);
  s.saga!.ask = null;
}

/** Called for every tick of a dale with chapters, after everything else: events fall due here, and questions are put. */
export function chapterTick(_s: GameState): void { /* D8 */ }
/** Everything a chapter changes as it opens: settings turned on, land opened, lords met. On a draft, at its first tick. */
export function openChapter(s: GameState, no: number): void {
  s.saga!.chapter = no;
  if (no > 1) s.setup = { ...s.setup, growth: true };
  s.chapter = { ...s.chapter, met: [] };
}
/** The chapter in which a manor of the Western Lakes can first be gained, walled or built on by anybody who does not begin with it. */
export const landOpen = (_s: GameState, _manor: number): boolean => true;
