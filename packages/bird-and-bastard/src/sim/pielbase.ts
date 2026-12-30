/**
 * What the rest of the engine needs of the ninth chapter, Piel, 1487, whether its rules (piel.ts) are here or not: its dates, whether it can be begun,
 * and its shape in a save.
 */
import { FIRST_YEAR, GOODS, SEASON, YEAR } from './rules';
import type { Coda, GameState, Own } from './types';

/** Chapters of the story itself. The ninth is a coda, and is only ever gone on to by asking (GameAction CODA). */
export const STORY = 8;
export const PIEL = 9;
const on = (year: number, season: number, tick: number): number => (year - FIRST_YEAR) * YEAR + season * SEASON + tick;
/** Michaelmas 1485, when the last account is made up, and Christmas 1487: corn is cut in this dale between Michaelmas and Christmas, and parliament met that November. */
export const OPENS = on(1485, 2, 0);
export const CLOSES = on(1487, 3, 0);
/** A story that was carried on past its last account can still go on to Piel until Lady Day 1487. After that the summer is too near. */
export const LAST_CALL = on(1487, 0, 0);
/** They landed on 4 June 1487, and it is heard of on the fifth. With raiders at the door the news waits a little for them to go. */
export const LANDED = on(1487, 0, 470);
export const LANDED_LAST = LANDED + 30;
/** Two days after it is heard of, the company is at the ford. */
export const COMES = 20;
/** Word of Stoke, which was fought on the sixteenth. */
export const TOLD = on(1487, 0, 580);
/** When those who were there are home: the Earl's men by the high road, and Broughton's by any other. */
export const HOME_EARL = on(1487, 1, 60);
export const HOME_REBEL = on(1487, 1, 120);
/** What was put on the fell is down again so many ticks after the company has gone. */
export const DOWN = 30;
/** Michaelmas 1487, when a bond is called in; and November, when parliament has said who is a traitor. */
export const BOUND = on(1487, 2, 0);
export const ACT = on(1487, 2, 300);
/** Everything that is ever put to the head of the house in it, for a save to be checked by. */
export const ASKS: readonly string[] = ['fells', 'lovell', 'oath', 'call', 'asked', 'stoke', 'barn', 'progress'];

export const inPiel = (s: GameState): boolean => s.saga?.chapter === PIEL;
/** The landing has been heard of, and nothing goes on until it is said who hides and who stands. */
export const landing = (s: GameState): boolean => (s.saga?.marks.landing ?? 0) === 1 && inPiel(s);

/** Why the story cannot go on to Piel, in words for the screen, or null. */
export function codaRefusal(s: GameState): string | null {
  const g = s.saga;
  if (!g || !g.done || g.chapter !== STORY || s.result === 'lost') return g?.chapter === PIEL ? 'This story has gone on to Piel already.' : 'Piel, 1487 follows the last account of a story, and there is none here yet.';
  if (!g.ending) return 'This house never came to Bosworth, and Piel follows from what it did there.';
  if (g.ending.king !== 'henry') return 'King Richard has the crown here, and nobody landed at Piel against him. It can be played by itself: it is in the list of games to begin, as Piel, 1487.';
  if (!s.buildings.some(b => b.homes > 0)) return 'There is nobody left on the land.';
  if (s.tick >= LAST_CALL) return 'This dale has gone past Lady Day 1487, and it is too late to begin. Piel, 1487 can be played by itself, from the list of games.';
  return null;
}

const ownCopy = (l: readonly Own[]): Own[] => l.map(c => ({ ...c, from: c.from.map(([b, n]): [number, number] => [b, n]) }));
export const copyCoda = (c: Coda): Coda => ({
  ...c, deeds: c.deeds.slice(), then: { ...c.then }, hid: { ...c.hid, goods: c.hid.goods.map(([g, n]) => [g, n]) }, took: { ...c.took }, men: c.men && { ...c.men, companies: ownCopy(c.men.companies) },
});
const whole = (...n: unknown[]): boolean => n.every(Number.isSafeInteger);
/** A coda as a save keeps it: there in the ninth chapter and nowhere else. */
export function codaShape(s: GameState): boolean {
  const g = s.saga!;
  const c = g.coda;
  if (!!c !== (g.chapter === PIEL)) return false;
  if (!c) return true;
  return whole(c.from, c.friend, c.hid?.men, c.hid?.ponies, c.took?.loads, c.took?.ponies, c.took?.pence) && !!g.ending && typeof c.was === 'string' && Array.isArray(c.deeds) && !!c.then && Object.values(c.then).every(n => whole(n))
    && Array.isArray(c.hid.goods) && c.hid.goods.every(r => Array.isArray(r) && GOODS.includes(r[0]) && whole(r[1]) && r[1] >= 0)
    && [null, 'sold', 'held', 'lost', 'shut', 'went'].includes(c.did) && [null, 'ford', 'corn', 'earl', 'both', 'paid', 'shut', 'sued', 'named'].includes(c.end)
    && (c.men === null || (Array.isArray(c.men.companies) && whole(c.men.dead) && (c.men.to === 'derby' || c.men.to === 'broughton')));
}
