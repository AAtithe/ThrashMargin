/** The numbers of raids and feuds (dalegarth-design.md §10), in one place, and what the smallest of the rules read. */
import { SEASON, YEAR } from './rules';
import type { Arm, Building, Difficulty, GameState, Good, Guard, Kind, Men, RaidBook, Side, War } from './types';

/** Riders from over the border: they belong to no house. */
export const RIDERS: Side = -3;
export const ARMS_KINDS: readonly Arm[] = ['bill', 'bow', 'horse'];
export const ARM_NAME: Record<Arm, string> = { bill: 'billmen', bow: 'archers', horse: 'border horse' };
export const FIGHT_ROUND = 20;
/** How often the world of arms is looked at while a band is abroad. Otherwise it keeps the court's pace (realm.ts). */
export const WAR_LOOK = 10;
export const noMen = (): Men => ({ bill: 0, bow: 0, horse: 0 });
export const count = (m: Men): number => m.bill + m.bow + m.horse;
export const plus = (a: Men, b: Men): Men => ({ bill: a.bill + b.bill, bow: a.bow + b.bow, horse: a.horse + b.horse });
export const less = (a: Men, b: Men): Men => ({ bill: a.bill - b.bill, bow: a.bow - b.bow, horse: a.horse - b.horse });

/** Nobody sets out before Lady Day 1351. */
export const WAR_FROM = 6 * YEAR;
/** The tier a house must be before it calls men, or is worth robbing. */
export const WAR_TIER = 1;

// ---- Men.
/** So many men of an arm draw a load. */
export const MEN_A_LOAD = 2;
/** No more than two hands in three answer the call. */
export const CALL_MOST = { of: 2, in: 3 } as const;
/** Pence a man, on the day he is called and at each quarter day he is kept. */
export const PAY = 1;
/** Ticks for men to arm and come in to the hall. */
export const MUSTER = 60;
/** A season's service is owed in a year. Past it hearts fall. */
export const SERVICE = SEASON;
/** What a man is worth in the line. An archer is worth more with every ten years, or tens, of practice. */
export const WORTH: Record<Arm, number> = { bill: 10, bow: 7, horse: 12 };
export const BOW_PRACTICE = 10;
/** Hands in a dale who can shoot at all, in a hundred and ten: a few always, and with every year at the butts more. */
export const BOWMEN = { always: 10, of: 110 } as const;
/** Practice gained at each quarter day with butts, and lost without. */
export const PRACTICE_UP = 2;
export const PRACTICE_DOWN = 1;

// ---- The road.
export type Pace = 'foot' | 'ride' | 'drive';
/** Ticks a step over open ground. Beasts are driven at a beast's pace. */
export const PACE: Record<Pace, number> = { foot: 9, ride: 7, drive: 12 };
export const CLIMB = 3;
export const SOFT = 4;
export const FORD = 24;

// ---- Watching. A first beacon gives half a minute more of a neighbour's men than your own land does (measured: 150 ticks to 450).
export const SIGHT = 45;
export const SIGHT_LEVEL = 5;
export const SIGHT_HEIGHT_MOST = 12;
export const SKYLINE = 30;

// ---- Towers.
/** Grown people a tower or a strong hall holds, for each level. */
export const ROOM = 24;
export const HALL_HOLDS = 3;
export const isTower = (b: Building): boolean => b.up && (b.kind === 'pele' || (b.kind === 'hall' && b.level >= HALL_HOLDS));
export const roomIn = (b: Building): number => (isTower(b) ? b.level * ROOM : 0);
/** Nothing within so many steps of a tower with people in it can be touched. */
export const reachOf = (b: Building): number => 12 + b.level * 3;
/** Ticks the gates stay shut after the last raider was seen coming, and how long when nobody was in sight at all. */
export const ALL_QUIET = 100;
export const FALSE_ALARM = 400;
/** Said when they are shut in good time. */
export const STOWED = ' The beasts are in the yard, and whatever could be carried is under the roof.';
/** Loads of food carried in when a siege begins, for each level. */
export const LARDER = 10;
/** No tower yields sooner than this, however bare it is. */
export const HOLDS_LEAST = 100;
/** People within so many steps make for a besieged tower. */
export const FLEE = 14;

// ---- Raids.
/** Ticks at the work: driving out stock, or setting a fire. */
export const LIFT_TICKS = 140;
export const BURN_TICKS = 180;
export const GATHER_TICKS = 60;
/** Loads and beasts so many men will be burdened with in all, before they turn for home. */
export const laden = (men: number): number => men * 2;
/** Loads carried off out of any one place: a pony takes one, and two men on foot take one between them, for it is a long way over the fell. */
export const carries = (men: Men): number => men.horse + Math.ceil((men.bill + men.bow) / 2);
/** Where nobody stirs against them, raiders go on from door to door: so many places, each within so many steps of the last. */
export const DOORS = 3;
export const NEXT_DOOR = 16;
/** Riders lie up on the fell so long before they come down. Nobody goes up there but the watch: only a beacon sees them. */
export const LIE_UP = 300;
/** How long nobody will come to live in a dale where raiders went from door to door and nobody stirred. */
export const SHY = YEAR + 2 * SEASON;
/** What men who have had that warning gain by choosing their ground. */
export const CHOSEN = 15;
/** Ticks of warning in which a dale drives its beasts away and hides what it can: a beacon gives it, and hardly anything else does. */
export const DRIVEN_IN = 450;
/** What a beast is worth on the hoof, in ticks of a vaccary's work: what is lost there is what is gained elsewhere. */
export const BEAST_TICKS = 170;
/** A beacon alight so many ticks tells raiders they are looked for. Where the dale could put enough men in their way to turn them back, so many in a hundred do not wait to see it done. */
export const LOOKED_FOR = 240;
export const THINK_AGAIN = 70;
/** Raiders come for stock and not for a battle: they go home from anything stronger than this many hundredths of themselves. */
export const NERVE = 175;
/** What is called against them where there is time to call it: enough to be let alone. */
export const PLENTY = 180;
/** With a tower to go to, men stand only when they are so many hundredths of what is coming. Without one, when they are its match. */
export const STAND_AT = 120;
/** A neighbour with no tower turns out for his own byre against rather more than himself. Yours do not, unasked: that is for you to say. */
export const TURN_OUT = 80;
/** Riders who burn when they have taken what they came for, in a hundred. */
export const TORCHES = 40;
/** Men at a post step out to meet whoever comes within so many steps. */
export const MEET = 3;
/** A raid that has not finished its business by now goes home. */
export const RAID_MOST = 3 * SEASON;
export const CHASE_MOST = 2 * SEASON;
export const SIEGE_MOST = 3 * SEASON;
/** Chance in a hundred that somebody caught in the open where raiders are at work is killed. */
export const CAUGHT = 65;
export const NEVER_BURNT: readonly Kind[] = ['hall', 'pele', 'bridge', 'store', 'quay'];
/** A homeless household gives up after so long. */
export const HOMELESS = 2 * SEASON;

// ---- Trouble. A look every TROUBLE ticks; one raid on a quiet dale in 4, 3 and 2 years.
export const TROUBLE = 200;
export const ONE_IN: Record<Difficulty, number> = { gentle: 42, fair: 31, hard: 21 };
export const STRONG: Record<Difficulty, number> = { gentle: 80, fair: 100, hard: 120 };
export const BIGGEST = 30;

// ---- Feuds.
export const HEAT = { lift: 15, burn: 30, dead: 7, siege: 20, taken: 25 } as const;
export const FAVOUR = { lift: -12, burn: -25, dead: -3, siege: -15, taken: -40 } as const;
export const STANDING = { lift: -3, burn: -6, dead: -1, siege: -5, taken: -15 } as const;
export const GRUDGE = 15;
export const FEUD_FAVOUR = 15;
export const RAID_HEAT = 25;
export const SIEGE_HEAT = 75;
export const PRICE_DEAD = 480;
export const PRICE_BURNT = 120;
/** What a lifted load or beast is put at when the tally is cast: the price of a load of meat. */
export const PRICE_LIFTED = 24;
export const TRUCE = 5 * YEAR;
/** And after a tower has yielded. */
export const YIELDED = 2 * YEAR;
export const PERCY_FEE = 120;
export const RANSOM = 240;

/** An indentured man's fee: when he seals, and at every Michaelmas. */
export const INDENTURE = 120;
/** The most a house of its tier may keep, so many to a tier. */
export const KEEP_MOST = 6;
/** Ticks before indentured men who have been beaten will stand again. */
export const RALLY = 2 * SEASON;
/** Everybody at home who would stand: the levy, and those kept by indenture, who come with bills of their own. */
export const standing = (g: Guard): Men => (g.kept ? { ...g.men, bill: g.men.bill + g.kept.men } : g.men);

export const newGuard = (): Guard => ({ men: noMen(), from: [], away: noMen(), awayFrom: [], ready: 0, alert: 0, pent: 0, post: -1, since: 0, served: 0, posture: 'stand', shut: false, practice: 0, dead: 0, burnt: 0 });
export const newWar = (rng: number, houses: number): War => ({ rng, bands: [], fights: [], sieges: [], feuds: [], grudge: new Array(houses + 1).fill(100), reports: [], taken: [] });

const rows = (l: readonly [number, number][]): [number, number][] => l.map(([b, n]) => [b, n]);
export const copyRaidBook = (r: RaidBook): RaidBook => ({ taken: goods(r.taken), lost: goods(r.lost), won: goods(r.won) });
const goods = (l: readonly [Good, number][]): [Good, number][] => l.map(([g, n]) => [g, n]);
/** So many loads put down to war, beside what the book already says of them. */
export function noted(d: GameState, how: keyof RaidBook, g: Good, n: number): void {
  if (!d.guard || n <= 0) return;
  const l = (d.guard.raid ??= { taken: [], lost: [], won: [] })[how];
  const x = l.find(r => r[0] === g);
  if (x) x[1] += n; else l.push([g, n]);
}
export const loadsOf = (r: RaidBook | undefined, how: keyof RaidBook, g: Good): number => r?.[how].find(x => x[0] === g)?.[1] ?? 0;
export const copyGuard = (g: Guard): Guard => ({ ...g, ...(g.kept ? { kept: { ...g.kept } } : {}), ...(g.raid ? { raid: copyRaidBook(g.raid) } : {}), men: { ...g.men }, from: rows(g.from), away: { ...g.away }, awayFrom: rows(g.awayFrom) });
export const copyWar = (w: War): War => ({
  ...w, bands: w.bands.map(b => ({ ...b, men: { ...b.men }, loot: goods(b.loot), ...(b.been ? { been: b.been.slice() } : {}), from: rows(b.from) })), fights: w.fights.map(f => ({ ...f })), sieges: w.sieges.map(x => ({ ...x })),
  feuds: w.feuds.map(f => ({ ...f, done: { ...f.done }, had: { ...f.had } })), grudge: w.grudge.slice(), reports: w.reports.slice(), taken: w.taken.map(x => ({ ...x })),
});
