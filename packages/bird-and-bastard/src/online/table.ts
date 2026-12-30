/** What the game's screen is given when the match is one between people (pages/OnlineTable.tsx): the clock, the pace and the pause are the relay's, and an order is sent and not carried out. */
import type { ReactNode } from 'react';
import type { GameAction } from '../sim/types';

export interface Table {
  /** The tick the picture is at, with the part of a tick that has gone since. */
  clock: () => number;
  /** How fast the shared clock runs, against Normal. */
  speed: number;
  /** Ask for a pace. The slowest anybody asks for is what there is. */
  pace: (x: number) => void;
  paused: boolean;
  /** Whose pause it is, and how long it can last, in a sentence. */
  pausedSays: string;
  pause: () => void;
  resume: () => void;
  /** Send an order. Why it could not be sent, or null. */
  order: (a: GameAction) => string | null;
  /** Under the bar: who is at the table, who is away, and what the line is doing. */
  bar: ReactNode;
  /** What wants the whole screen: the way out, or a match that cannot go on. Shown before anything else. */
  sheet: ReactNode;
  /** On the last page, under the four houses. */
  foot: ReactNode;
  /** Open the way out. */
  menu: () => void;
}
