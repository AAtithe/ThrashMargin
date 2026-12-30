/** The shapes of Rivals (dalegarth-design.md, D11): four houses alike, a person or the computer in each, and a winner. */
import type { Feud, Good, Lease, Memo, Report, Suit, Way } from './types';

/** Years a match may last, chosen when it is begun. Nought: the game is not Rivals. */
export type MatchYears = 0 | 8 | 14 | 20;

/** What only one house has, and Percy's opinion of it. Yours stands where it does in every game: in the realm, and in the war's reports. */
export interface RivalOwn {
  standing: number;
  courted: number;
  gained: Record<Way, number>;
  reports: Report[];
}
export interface RivalSeat {
  /** Whoever plays it, by the name he goes by at the table. Empty when it is the computer's. */
  name: string;
  person: boolean;
  /** A person had it and has left the table. The computer runs it, and it cannot win. */
  left: boolean;
  /** Its people are gone, and its land is for sale. */
  failed: boolean;
  /** What the planner remembers (plan.ts), and what the computer does of its own policy (rivalsmind.ts). */
  memo: Memo;
  /** Null for the house whose state this is. */
  own: RivalOwn | null;
}

/** One side of a bargain. Nothing is said by nought, by an empty list, or by -1 for a manor. */
export interface BargainSide {
  silver: number;
  goods: [Good, number][];
  /** A manor given outright, or -1. */
  manor: number;
  /** A manor let for twelve years, or -1, and what whoever takes it pays each Michaelmas, the first year's when it is taken. */
  lease: number;
  rent: number;
}
/** What two houses would do for each other. */
export interface Terms {
  /** What the house that offers would hand over. */
  gives: BargainSide;
  /** What it wants for it. */
  asks: BargainSide;
  /** Years of truce, or nought. */
  truce: number;
  /** The two houses joined by marriage. */
  wed: boolean;
}
export interface Bargain extends Terms {
  id: number;
  from: number;
  to: number;
  /** The tick it was offered, and the tick it lapses. */
  at: number;
  until: number;
}
/** A word given between two houses, the lower numbered first. */
export interface Pledge {
  a: number;
  b: number;
  from: number;
  until: number;
}
/** What came of a bargain or a word, for everybody to read. The last twenty. */
export interface Told {
  tick: number;
  text: string;
  /** The houses it is about. */
  who: number[];
}
export interface MatchEnd {
  tick: number;
  /** The house that has won, or -1 when it is shared. */
  winner: number;
  /** All those who share it, or the winner alone. */
  shared: number[];
  why: 'time' | 'half' | 'last' | 'table' | 'gone';
}

export interface Rivals {
  /** Four, one to a house, in the order of the houses. */
  seats: RivalSeat[];
  /** Whether people elsewhere may be at the table: such a match goes on when your own house is gone. */
  table: boolean;
  /** The next number for a bargain or a band. */
  next: number;
  bargains: Bargain[];
  truces: Pledge[];
  weddings: Pledge[];
  /** What lies between the other houses. What touches yours is where it always is: the war's feuds, and the realm's leases and suits. */
  feuds: Feud[];
  leases: Lease[];
  suits: Suit[];
  told: Told[];
  /** By house: the tick until which Percy's court will hear nobody else against it, having heard one suit to its end. */
  heard: number[];
  /** By house: loads a house of the computer's has taken in bargains since the season began. It has no use for more than a visit's worth. */
  bought?: number[];
  /** Whoever holds more than half the worth of the valley, and since when. */
  half: { house: number; since: number } | null;
  over: MatchEnd | null;
  /** News on its way to people in other seats. Empty whenever anybody can look. */
  post: { to: number; node: number | null; text: string; tone: Report['tone'] }[];
}
