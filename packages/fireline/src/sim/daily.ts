/**
 * The daily challenge (2026-12-10). One survival battle a day (survival.ts), the same for every player:
 * the seed, the map and every option come from the UTC date alone, so two players on the same day
 * fight exactly the same waves. Any number of attempts; the best counts. The results table is kept by
 * the server (api/game/index.ts, table fireline_daily), which works the score out from the saved
 * battle itself rather than taking a number from the browser.
 *
 * Honest about trust: the browser runs the battle, so a determined player could still forge a save.
 * The board is friendly, not a competition with prizes. Every daily battle carries its replay log
 * (replay.ts), so an entry can be checked by playing it again (`isDailyBattle` is the cheap part).
 *
 * Pure: the caller passes the time; nothing here reads a clock.
 */
import { seedFromString } from './rng';
import { DEFAULT_SETUP, RANDOM_MAP_TYPES, type Difficulty, type SkirmishSetup } from './rules';
import { normaliseSetup } from './state';
import type { GameState } from './types';

export const DAILY_DIFFICULTY: Difficulty = 'normal';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** The UTC day for a time in milliseconds: "2026-12-10". */
export function dailyDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Whether a string is a well-formed day ("YYYY-MM-DD", a real date). */
export function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !DAY_RE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
}

export const dailySeed = (day: string): string => `daily-${day}`;

/**
 * The first day whose challenge has faster aircraft (setup.swiftAir, 2026-12-25): a whole day changes at once,
 * so everyone on a day's table flew the same aircraft and a run begun before the change still counts.
 */
export const DAILY_SWIFT_FROM = '2027-01-01';

/** The day's setup: survival on the day's map, advanced tech, nothing drawn from outside the date. */
export function dailySetup(day: string): SkirmishSetup {
  const h = seedFromString(`daily-map-${day}`);
  // Coast needs ships to reach some of it; survival's waves come by land, so it is left out.
  // The original seven (RANDOM_MAP_TYPES): Island and Expanse each carry a rule of their own.
  const maps = RANDOM_MAP_TYPES.filter(m => m !== 'coast');
  return normaliseSetup({
    ...DEFAULT_SETUP,
    map: maps[h % maps.length],
    sides: 2,
    size: 'standard',
    sites: false,
    victory: 'conquest',
    survival: true,
    characters: false,
    events: false,
    credits: 3000,
    ore: 'normal',
    swiftAir: day >= DAILY_SWIFT_FROM,
  });
}

export const dailyName = (day: string): string => `Daily challenge ${day}`;

/** Whether a battle is the day's challenge as the server created it: the seed, the setup, the difficulty and a replay. */
export function isDailyBattle(s: GameState, day: string): boolean {
  if (!isDay(day) || s.daily !== day) return false;
  if (s.seedText !== dailySeed(day) || s.difficulty !== DAILY_DIFFICULTY || s.autopilot) return false;
  if (!s.setup || JSON.stringify(normaliseSetup(s.setup)) !== JSON.stringify(dailySetup(day))) return false;
  return !!s.survival && !!s.replay && s.replay.seed === dailySeed(day);
}
