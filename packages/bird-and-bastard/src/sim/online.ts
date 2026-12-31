/**
 * Rivals between people (dalegarth-design.md, D11). This is the door: the screens, the browser's link to the relay and the portal take everything of a
 * match from here, from lockstep.ts and from onlineMatch.ts.
 *
 * All of it is a wing (wings.ts), wanted by `setup.rivals` alone: fetchWing('rivals') before createInitialState for a match, or before a saved one goes on.
 * Reading a save of one wants nothing.
 *
 * To begin one alone:  createInitialState(id, name, { setup: { ...PRESETS.rivals.setup, rivals: 8 | 14 | 20, difficulty }, seed, createdAt }).
 * It is a game like any other: processAction, refusal, ADVANCE and the ordinary save. Your house is house 0. In a match played by several, seat i is
 * house i of the state everybody keeps, and houseView(s, i) is that state with house i in the place of 0: give the view to the ordinary screens. Every
 * order's refusal is refusalFor(s, i, order), or refusal(view, order), which is the same thing.
 *
 * What a screen reads of a view `v` (all of it said to house 0 of the view):
 *   v.rivals.seats[i]            who plays house i: name, person, left, failed.        MATCH_HOUSES (realm.ts): their names. houseName(v, i), the, The.
 *   ranking(v)                   the standing: first to last, with land in pence, share of the valley, manors, households. No silver in it.
 *   whatDecides(v)               what would decide it, in a sentence or two.            endsAt(v.setup.rivals): the tick of the last Michaelmas.
 *   leader(v)                    whoever is ahead in the second half, whom no computer's house will bargain land or peace with; or -1.
 *   v.rivals.half                who holds more than half the valley, and since when.
 *   v.rivals.over                how it ended, or null; howItEnded(v) in words. The state's status is 'ended' then.
 *   v.rivals.told                the last twenty things told to everybody: bargains struck, truces broken, suits, houses gone.
 *   v.rivals.bargains            offers open: `to === 0` are to you, `from === 0` are yours. Others' are there too, and are nobody's business.
 *   bargainSays(v, terms)        a bargain in words, the giver's side first.             offersTo(v), offersFrom(v).
 *   priceOf(v, house, terms)     what a computer's house would say to such an offer, line by line, and whether it takes it; null for a person.
 *   truceOf(v, 0, h), kinOf(v, 0, h), feudOf(v, 0, h)   the tick a truce or a kinsman's peace runs to, or 0; and the feud between two houses.
 *   nobodyRides(v)               before raids may begin, a sentence to stand beside any offer of a truce; null after.
 *   standingWith(v, i)           Percy's opinion of house i.        speaksFor(suit, i): whether a serjeant speaks for house i in it.
 *   v.realm.leases, v.realm.suits, v.war.feuds, v.war.reports, v.news, v.accounts, v.year   yours, as in every game.
 *   oddsOf, wallFee, realm.priceOf (land), raidForecast, raidTargets, levyForecast, alarms, inView   as in every game.
 *
 * Orders beside the ordinary ones:
 *   { type: 'OFFER', house, terms }   terms from noTerms(): { gives, asks: { silver, goods, manor, lease, rent }, truce (years, 0 to TRUCE_MOST), wed }
 *   { type: 'TAKE' | 'REFUSE' | 'WITHDRAW', bargain }    { type: 'BREAK', house }  breaks a truce.
 * Not to be had in a match (refused, with the reason): MARRY, LEASE and SETTLE, which are bargains here; GIFT but to Percy (-1); BUY of another house's land.
 *
 * Pure: no clock, no dice. A refused order returns the same object.
 */
import { cleanAction } from './rivalsclean';
import { processAction, refusal } from './orders';
import { leader, standUp } from './rivals';
import { priceOf as priced, type Price } from './rivalsbargain';
import { played } from './rivalsseat';
import { sitAt } from './rivalsswap';
import type { Bargain, Terms } from './rivalstypes';
import type { GameAction, GameState } from './types';

export { bargainSays, landWorth, noTerms, nothing, sideSays, termsFrom, KIN_YEARS, OFFER_STANDS, TRUCE_MOST, WORD_NEEDS, type Price, type PriceLine } from './rivalsbargain';
export { endsAt, howItEnded, landOfEach, leader, ranking, valleyWorth, whatDecides, type Rank } from './rivals';
export { BREAK_COSTS, MATCH_WAR_FROM, feudOf, kinOf, matchAward, nobodyRides, standingWith, truceOf } from './rivalswar';
export { MATCH_HOUSES, The, houseName, the } from './realm';
export { MATCH_START, MATCH_YEARS, isBargainOrder, people, played } from './rivalsseat';
export { speaksFor } from './rivalsswap';

const seated = (s: GameState, seat: number): boolean => !!s.rivals && Number.isInteger(seat) && seat >= 0 && seat < 4;
/** The match as whoever has house `seat` sees it: his house is house 0 of what is returned. House 0's is the state itself. */
export const houseView = (s: GameState, seat: number): GameState => (seated(s, seat) ? sitAt(s, seat) : s);

/** An order given by house `seat`, whoever has it. */
export function orderAs(s: GameState, seat: number, a: GameAction): GameState {
  if (seat === 0) return processAction(s, a);
  const v = sitAt(s, seat);
  const n = processAction(v, a);
  return n === v ? s : sitAt(n, seat);
}
const WAITS = 'The match is over.';
/** Why whoever has a seat could not give an order, or null. The clock is nobody's to move. */
export function refusalFor(s: GameState, seat: number, raw: unknown): string | null {
  if (!seated(s, seat)) return 'There is no such seat.';
  if (!played(s, seat)) return 'Nobody at the table has that house.';
  if (s.rivals!.over) return WAITS;
  const a = cleanAction(raw);
  if (!a || a.type === 'ADVANCE') return 'That is not an order.';
  return refusal(houseView(s, seat), a);
}
/**
 * An order from whoever has a seat: for house 0 exactly what processAction gives, and for every other the same rule with that house in its place. What comes from
 * another browser is not to be trusted to be an order at all, so it is read field by field first. Refused, the same object back.
 */
export function processActionFor(s: GameState, seat: number, raw: unknown): GameState {
  if (!seated(s, seat) || !played(s, seat) || s.rivals!.over) return s;
  const a = cleanAction(raw);
  return !a || a.type === 'ADVANCE' ? s : orderAs(s, seat, a);
}

/** The order a browser sends when its player gets up for good, and the relay gives for whoever has been away too long (lockstep.ts applies it). */
export const LEAVE_TABLE = 'LEAVE_TABLE' as const;
/** Whoever has a seat leaves it, on the tick his order lands. The computer has the house from then, and it cannot win. Only where people play together. */
export const leaveTable = (s: GameState, seat: number): GameState => (seated(s, seat) && s.rivals!.table && played(s, seat) && !s.rivals!.over ? standUp(s, seat) : s);

export const offersTo = (v: GameState): Bargain[] => v.rivals?.bargains.filter(b => b.to === 0) ?? [];
export const offersFrom = (v: GameState): Bargain[] => v.rivals?.bargains.filter(b => b.from === 0) ?? [];
/** What a house of the computer's would say to an offer of yours, or null where a person must answer for himself. */
export const priceOf = (v: GameState, house: number, terms: Terms): Price | null => (v.rivals && Number.isInteger(house) && house > 0 && house < 4 ? priced(v, house, terms, leader(v) === 0) : null);
