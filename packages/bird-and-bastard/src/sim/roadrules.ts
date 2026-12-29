/** The numbers of the road to Bosworth and of the two smaller fields (dalegarth-design.md, D9), in one place. bosworth.ts and questions.ts have what is done with them. */
import { FIRST_YEAR, SEASON, YEAR } from './rules';
import type { EndingKey, Pace } from './types';

/** Stages of the road, a page to each. A stage is two days. */
export const MARCH_DAYS = 6;
// ---- The days of August 1485, in ticks. The dale runs seven to a day while you are away from it.
const SUMMER = (1485 - FIRST_YEAR) * YEAR + SEASON;
/** The first or so: Lord Stanley calls his friends out, before anybody has landed. With raiders at the door it waits for them to go, as long as it can. */
export const CALLED = SUMMER + 250;
export const CALLED_LAST = CALLED + 20;
/** The tenth: they set out. */
export const OUT = SUMMER + 310;
export const STAGE = 14;
/** The twenty-second. */
export const THE_DAY = SUMMER + 390;
/** Early in September: whoever is coming home is home. By Michaelmas, when the king's pardon to these counties is out, it is known what he thinks. */
export const HOME = THE_DAY + 90;
export const KNOWN = HOME + 70;
/** Ticks a man is missed for: from the call, when he goes home to find his bill, until he is back at work. About five weeks, and all of them before the corn is cut. */
export const AWAY = HOME - CALLED;
/** The day of August a stage ends on. */
export const dayOf = (stage: number) => 9 + stage * 2;

export const MILES = 185;
export const PACES: Record<Pace, { label: string; miles: number; does: string; feet: number; heart: number }> = {
  easy: { label: 'Easy', miles: 25, does: '25 miles in the two days. Feet are 6 the better for it, and hearts 2.', feet: 6, heart: 2 },
  steady: { label: 'Steady', miles: 30, does: '30 miles in the two days. Feet are 5 the worse for it, and hearts 1.', feet: -5, heart: -1 },
  hard: { label: 'Hard', miles: 37, does: '37 miles in the two days. Feet are 18 the worse for it, and hearts 6.', feet: -18, heart: -6 },
};
/** Miles lost to a stage of rain, what it does to feet, and one stage in so many is one. */
export const WET = { miles: 3, feet: 4, in: 3 } as const;
/** What a stage on half bread takes from hearts, and one on less. */
export const HALF_BREAD = 8;
export const NO_BREAD = 14;
/** Men a load of bread feeds for a stage, and loads a pony carries. Each man has his first stage's bread in his own wallet. */
export const EATS = 40;
export const PACK = 2;
/** Loads an early tide has off the ponies on the sands: never more than one stage's bread. The muster takes as much over, when there is so much. */
export const TIDE = 2;
/** Miles already behind them when they set out, for men who had been kept ready. */
export const READY_MILES = 12;
export const WAYPOINTS: readonly [number, string][] = [
  [0, 'Eskdale'], [6, 'Ulpha'], [14, 'Broughton'], [23, 'Ulverston'], [40, 'Lancaster'], [65, 'Preston'], [82, 'Wigan'], [96, 'Warrington'], [108, 'Knutsford'], [116, 'Holmes Chapel'], [132, 'Newcastle under Lyme'], [141, 'Stone'], [160, 'Rugeley'], [168, 'Lichfield'],
];
// ---- The two smaller fields.
export type SmallField = 'millom' | 'solway';
/** Who is asked for, and how many at the least; one man in so many who are sent under another does not come back; ticks until those you lead are home; and what it teaches bowmen. */
export const SMALL: Record<SmallField, { bill: number; bow: number; horse: number; least: number; oneIn: number; home: number; practice: number }> = {
  millom: { bill: 32, bow: 16, horse: 0, least: 24, oneIn: 8, home: 20, practice: 4 },
  solway: { bill: 28, bow: 20, horse: 12, least: 24, oneIn: 8, home: 40, practice: 4 },
};
/** What a field won brings, and what Hudleston thinks of one lost: figures the questions state (questions.ts). */
export const SMALL_BRINGS = {
  /** Hudleston asked you; two of those who rose were Penningtons, and their cousin hears who broke them. `lord` is the king in 1466, and Gloucester in 1482. */
  millom: { lord: 6, house: 12, silver: 720, lost: -4, other: -8 },
  solway: { lord: 8, house: 10, silver: 960, lost: -4, other: 0 },
} as const;
// ---- What comes of Bosworth, in pence.
export const GIVEN: Record<EndingKey, number> = { honour: 9600, thanks: 4800, late: 1200, home: 0, pardon: -4800, attainted: 0 };
/** What a promise to whoever won is worth to a house that kept it. */
export const KEPT_WORD = 2400;
