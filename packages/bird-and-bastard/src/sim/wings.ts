/**
 * The wings of the engine (dalegarth-design.md, D11): rules that a young dale cannot need yet, kept out of the first load. A wing is a file that gives
 * out what the rest of the engine may ask of it (fieldwing.ts). The game's screen fetches it before a dale can want it (hooks/wings.ts); the harness,
 * the scripts, a server and a worker fit every wing at the start by importing allwings.ts.
 *
 * To make one of your own: its file, a line in `Wings`, a line in `WANTED`, a line in allwings.ts and one in hooks/wings.ts, and its files in
 * LATER (scripts/size.mjs). What stays outside asks for it by `wing('mine').something(s)`, behind a test that is never true of a dale that `WANTED`
 * would not have fetched it for. Types may be imported from anywhere: they weigh nothing. Reading a save, and making a new dale, must want no wing.
 */
import { CHAPTERS, endOf } from './chapters';
import { YEAR } from './rules';
import type { GameState } from './types';

/** Every wing, and what it gives. */
export interface Wings {
  /** Battles, the march and the endings: battle.ts, bosworth.ts, host.ts and theirs. */
  field: typeof import('./fieldwing');
  /** The ninth chapter: piel.ts and theirs. It leans on the field, which is wanted from the sixth. */
  piel: typeof import('./pielwing');
  /** A match for land between four houses alike, with people in any of the seats: rivals.ts, online.ts and theirs. */
  rivals: typeof import('./rivalswing');
  /** What the story asks, and the years between its chapters: questions.ts and between.ts. */
  story: typeof import('./storywing');
}
export type WingName = keyof Wings;

const fitted = new Map<WingName, Wings[WingName]>();
export function fit<K extends WingName>(name: K, w: Wings[K]): void { fitted.set(name, w); }
export const isFitted = (name: WingName): boolean => fitted.has(name);
/** For the harness, which tries what happens without one. */
export function unfit(name: WingName): void { fitted.delete(name); }
/** A wing, to be asked something. It is never answered for: a rule that is not here stops the game, and does not pass for one with nothing to say. */
export function wing<K extends WingName>(name: K): Wings[K] {
  const w = fitted.get(name);
  if (!w) throw new Error(`The rules of the ${name} are wanted, and have not been fetched (sim/wings.ts).`);
  return w as Wings[K];
}

const chapter = (s: GameState): number => s.saga?.chapter ?? 0;
/**
 * When each is wanted. `now`: something the dale does or is ordered to do next might ask for it, with a year or more to spare, so nothing is done until
 * it is here. `soon`: a chapter before that, when it is worth fetching while there is nothing else to do.
 */
const WANTED: Record<WingName, { now: (s: GameState) => boolean; soon: (s: GameState) => boolean }> = {
  // The first field is in the winter of 1465, in the sixth chapter.
  field: { now: s => chapter(s) > 5 || !!s.field || !!s.march, soon: s => chapter(s) > 4 },
  // Nothing is asked of it until a story has gone on to Piel, and whoever is offered that has it fetched before the page is turned (components/PielOffer.tsx).
  piel: { now: s => !!s.saga?.coda, soon: s => chapter(s) > 7 },
  // From the first tick to the last, and in no other game. Founding a match asks for it too, before there is any state to look at.
  rivals: { now: s => !!s.setup.rivals, soon: () => false },
  // The first question is in 1362, in the second chapter, and the first years between are chosen when the first closes.
  story: { now: s => chapter(s) > 1 || (chapter(s) === 1 && s.tick >= endOf(CHAPTERS[0]) - YEAR), soon: s => chapter(s) > 0 },
};
const NAMES = Object.keys(WANTED) as WingName[];
/** The wings this dale may want at its next order or tick. */
export const needs = (s: GameState): WingName[] => NAMES.filter(n => WANTED[n].now(s));
/** Those, and what it will want before long. */
export const mayNeed = (s: GameState): WingName[] => NAMES.filter(n => WANTED[n].now(s) || WANTED[n].soon(s));
