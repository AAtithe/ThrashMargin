/**
 * Raids, feuds and sieges (dalegarth-design.md §10). THE CONTRACT: the signatures below are fixed, so that the rules, the
 * screens and the picture can be built at the same time. The bodies are the rules' to write; until then they say nothing
 * is happening, which is also what every one of them must say where conflict is off.
 */
import type { Arm, Band, BandAim, Feud, GameAction, GameState, Good, Kind, Men, Side, Siege } from './types';

/** Riders from over the border: they belong to no house. */
export const RIDERS: Side = -3;
export const ARMS_KINDS: readonly Arm[] = ['bill', 'bow', 'horse'];
export const ARM_NAME: Record<Arm, string> = { bill: 'billmen', bow: 'archers', horse: 'border horse' };
export const FIGHT_ROUND = 20;
export const noMen = (): Men => ({ bill: 0, bow: 0, horse: 0 });
export const count = (m: Men): number => m.bill + m.bow + m.horse;

export type WarOrder = Extract<GameAction, { type: 'LEVY' | 'STAND_DOWN' | 'POST' | 'POSTURE' | 'SHUT' | 'RAID' | 'CHASE' | 'RELIEVE' | 'RECALL' | 'SETTLE' | 'ARBITRATE' }>;
const WAR_ORDERS: readonly string[] = ['LEVY', 'STAND_DOWN', 'POST', 'POSTURE', 'SHUT', 'RAID', 'CHASE', 'RELIEVE', 'RECALL', 'SETTLE', 'ARBITRATE'];
export const isWarOrder = (a: GameAction): a is WarOrder => WAR_ORDERS.includes(a.type);
/** Why an order cannot be given, in a sentence for the screen, or null. */
export function warRefusal(_s: GameState, _a: WarOrder): string | null { return 'There is no war in this dale.'; }
/** An order that has not been refused, on a draft. */
export function warOrder(_s: GameState, _a: WarOrder): void {}

// ---------------------------------------------------------------------------------------------
// What the screens ask. Every one is a pure reading of the state: nothing here may change it or roll its dice.

/** What calling up these men would cost, worked out before the order is given. */
export interface LevyForecast {
  men: number;
  /** Hands standing idle now, who would go first. */
  free: number;
  /** Then these jobs would stand empty: how many hands from each kind of work. */
  leaves: { kind: Kind | 'carrier'; hands: number }[];
  /** Loads fewer by the end of the coming harvest, for as long as they are kept until then: what the acceptance test holds this to. */
  harvest: number;
  /** Loads fewer in the next season, by good, the greatest first. */
  season: [Good, number][];
  /** What they would draw from the stores, and what is there. */
  needs: { good: Good; n: number; have: number }[];
  ponies: number;
  /** Pence a season to keep them. */
  pay: number;
}
export function levyForecast(_s: GameState, _men: Men, _manors: number[] | null): LevyForecast | null { return null; }
/** The most of each arm that could be called now. */
export function mostMen(_s: GameState): Men { return noMen(); }

/** Trouble in sight. The nearest and the worst first. */
export interface Alarm {
  band: Band;
  who: string;
  /** Rough numbers: a watch counts heads in tens, or in fives from a beacon. */
  about: number;
  /** Ticks until it reaches what it is making for, as far as anyone can tell; -1 when it is going away. */
  ticks: number;
  toward: string;
}
export function alarms(_s: GameState): Alarm[] { return []; }
/** The nodes a watch would light its beacon for, for the picture and for choosing where to build one. */
export function sight(_s: GameState): readonly boolean[] | null { return null; }

/** What a raid would find, as far as your people know. */
export interface RaidForecast {
  there: number;
  back: number;
  /** Men thought to be within call of it. */
  guard: number;
  /** Your chance of coming away with something, in a hundred. */
  odds: number;
  /** What is likely to be brought away. */
  loot: [Good, number][];
  beasts: number;
  /** What it does to the feud, to their favour and to your standing with Percy. */
  heat: number;
  favour: number;
  standing: number;
}
export function raidForecast(_s: GameState, _house: number, _target: number, _men: Men, _aim: BandAim): RaidForecast | null { return null; }
/** Their buildings a band could go against, best first. */
export function raidTargets(_s: GameState, _house: number): { id: number; kind: Kind; node: number; says: string }[] { return []; }
/** The price of peace: who would pay whom, how much, and whether they would take it. `says` is the reason, either way. */
export interface Terms { pence: number; youPay: boolean; willing: boolean; says: string }
export function termsOf(_s: GameState, _house: number): Terms | null { return null; }
export const feudWith = (s: GameState, house: number): Feud | undefined => s.war?.feuds.find(f => f.house === house);
export const siegeOf = (s: GameState, building: number): Siege | undefined => s.war?.sieges.find(x => x.building === building && x.against === 0);
/** How strong men would be at a node: arms, practice, walls and ground. Whole numbers. */
export function strengthOf(_s: GameState, _side: Side, _men: Men, _node: number): number { return 0; }
/** How a band is named on the screen: "Hudleston’s men", "Riders from over the Solway", "Your men". */
export function bandName(_s: GameState, _b: Band): string { return ''; }

// ---------------------------------------------------------------------------------------------
// The clock.

/** How often the world of arms is looked at while a band is abroad. Otherwise it keeps the court's pace (realm.ts). */
export const WAR_LOOK = 10;
/** Everything of war that falls on this tick. `s` is a draft, called only on multiples of WAR_LOOK, so any number of ticks at once is the same as one by one. */
export function warTurn(_s: GameState): void {}
