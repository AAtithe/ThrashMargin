import { GAME_PACES, MAP_SIZE_FOR, MAP_SIZE_TILES, hardPlay, type Difficulty, type DifficultySpec, type GamePace, type MapSize, type SkirmishSetup } from './rules';
import type { GameState } from './types';

/**
 * The computer's numbers for the size of the map (fireline-round5-design.md, workstream B).
 *
 * On a standard map every function here returns exactly what it always did: `scaledFor` returns
 * the difficulty it was given (the same object), and the two distances are the literals the wave
 * code used before round 5 (30 and 10). On a large or huge map the walk to the enemy is longer
 * and there is more ore to build on, so the commander waits longer before its first attack,
 * attacks less often but with more, stages further forward and recruits from further out.
 *
 * Pure: reads the state's setup and size, never the clock or a random stream. Does not import
 * state.ts, so createInitialState can use it.
 */

/** The map's size, as the setup says. Missions and saves from before round 5: standard. */
const sizeOf = (s: GameState): MapSize => s.setup?.size ?? 'standard';

/**
 * How much bigger this map is than a standard one for the same number of sides: 1 on standard, 1.5
 * on a large two-sided map, 2 on a huge one (1.33 and 1.67 with four sides).
 */
export function mapScale(s: GameState): number {
  if (sizeOf(s) === 'standard') return 1;
  const n = s.players.length;
  const sides = (n === 3 || n === 4 ? n : 2) as 2 | 3 | 4;
  return damped(Math.max(1, s.mapW / MAP_SIZE_FOR[sides]), sides);
}

/**
 * Vast maps (2026-11-22): beyond a huge map's scale, each number grows at VAST_SCALE_RATE of the
 * rate above, so a vast two-sided map (raw scale 4) plays at 3 rather than 4. Linear growth would
 * have put Normal's first attack five and a half times later than on a standard map and given
 * every side 24 more turrets, and the battle's tick time grows with what is on the field
 * (perf-fire.ts, build log). Large and huge are below the knee and unchanged.
 */
export const VAST_SCALE_RATE = 0.5;
function damped(k: number, sides: 2 | 3 | 4): number {
  const knee = MAP_SIZE_TILES.huge[sides] / MAP_SIZE_FOR[sides];
  return k <= knee ? k : knee + (k - knee) * VAST_SCALE_RATE;
}

/**
 * How each number grows with the scale above, per unit of (scale - 1), tuned with whole battles
 * and the AI ladder on larger maps (round 5 build log): the first attack 150% later per unit, the
 * interval twice as long, two more in the first wave, four more in the largest, one more refinery
 * and eight more turrets. On a large two-sided map (scale 1.5) Normal's first attack comes at
 * 1.75 times its standard tick, its interval 1.5 times.
 */
export const AI_SCALE = {
  firstAttack: 1.5,
  attackInterval: 1,
  firstWave: 2,
  waveCap: 4,
  /** Extra refineries per unit of scale (the computer has more fields to work). */
  refineries: 1,
  /** Extra turrets per unit of scale: a base holds out longer, so the battle runs longer. */
  turrets: 8,
  /** The staging point: 10 tiles from home on a standard map, and this much further per unit. */
  stage: 8,
  /** The reserve a wave recruits from: within 30 tiles of home on a standard map, scaled with the map. */
  reserve: 30,
};

/** The difficulty's numbers for this map's size. Standard size at the Quick pace: `d` itself. */
export function scaledFor(s: GameState, d: DifficultySpec): DifficultySpec {
  const scaled = scaledBy(mapScale(s), d);
  return s.mission || s.planet ? scaled : patienceCapped(scaled, d, s.setup?.pace);
}

/**
 * The patience cap (2026-11-27). The game size's own slowdown (`attackMul`, round 6) was tuned on
 * standard maps; the Long and Epic sizes then gained larger maps by default, and the map's slowdown
 * above was multiplied on top. Normal's first wave came at 21 minutes on Long and 45 on Epic, then
 * one every 12 and 24 minutes: a commander that hardly attacked. Combined, the first attack now
 * comes no later than FIRST_ATTACK_CAP times the difficulty's own (or the size's own multiplier, if
 * larger), and waves come at most ATTACK_INTERVAL_CAP times as far apart. Never in a mission or a
 * War for the Planet battle, whose balance is its own.
 */
export const FIRST_ATTACK_CAP = 2.5;
export const ATTACK_INTERVAL_CAP = 2;
function patienceCapped(d: DifficultySpec, unscaled: DifficultySpec, pace: GamePace | undefined): DifficultySpec {
  const mul = (GAME_PACES[pace ?? 'quick'] ?? GAME_PACES.quick).attackMul;
  // `unscaled` (before the map's slowdown) carries the size's multiplier; the difficulty's own numbers are those over it.
  const first = Math.round((unscaled.firstAttack / mul) * Math.max(mul, FIRST_ATTACK_CAP));
  const interval = Math.round((unscaled.attackInterval / mul) * ATTACK_INTERVAL_CAP);
  if (d.firstAttack <= first && d.attackInterval <= interval) return d;
  return { ...d, firstAttack: Math.min(d.firstAttack, first), attackInterval: Math.min(d.attackInterval, interval) };
}

/**
 * The same for a setup not yet played (the lobby's enemy cards): the scale its map will have.
 * createInitialState builds the map at MAP_SIZE_TILES, so this equals mapScale of the battle.
 */
export function scaledForSetup(setup: Pick<SkirmishSetup, 'sides' | 'size'> & { pace?: GamePace }, d: DifficultySpec): DifficultySpec {
  const size = setup.size ?? 'standard';
  return patienceCapped(scaledBy(size === 'standard' ? 1 : damped(Math.max(1, MAP_SIZE_TILES[size][setup.sides] / MAP_SIZE_FOR[setup.sides]), setup.sides), d), d, setup.pace);
}

function scaledBy(k: number, d: DifficultySpec): DifficultySpec {
  if (k === 1) return d;
  const e = k - 1;
  return {
    ...d,
    firstAttack: Math.round(d.firstAttack * (1 + AI_SCALE.firstAttack * e)),
    attackInterval: Math.round(d.attackInterval * (1 + AI_SCALE.attackInterval * e)),
    firstWave: d.firstWave + Math.round(AI_SCALE.firstWave * e),
    waveCap: d.waveCap + Math.round(AI_SCALE.waveCap * e),
    refineries: d.refineries + Math.round(AI_SCALE.refineries * e),
    turrets: d.turrets + Math.round(AI_SCALE.turrets * e),
  };
}

/** A wave recruits only units within this many tiles of home. Standard: 30, as always. */
export function reserveRadius(s: GameState): number {
  const k = mapScale(s);
  return k === 1 ? 30 : Math.round(AI_SCALE.reserve * k);
}

/** How far from home, toward the enemy, new units gather. Standard: 10, as always. */
export function stageDistance(s: GameState): number {
  const k = mapScale(s);
  return k === 1 ? 10 : Math.round(10 + AI_SCALE.stage * (k - 1));
}

/**
 * Production lines (one per producer): the computer fills a line beyond the first only with this many
 * credits in hand, so the saving it does by taking back units not yet started still has some to take.
 * Never in a campaign mission: the missions were balanced on one line, so their commanders keep it.
 */
export const EXTRA_LINE_RESERVE = 1000;
export const extraLine = (s: GameState, credits: number, reserve = EXTRA_LINE_RESERVE): boolean => !s.mission && credits >= reserve;

/**
 * Round 9 (fireline-round9-air.md 3.1 and 3.2): the sharper commander, with `setup.sharpCommander`
 * (on for a new skirmish, absent on an older setup). Every round 9 change to the commander reads this,
 * so a battle without the toggle, a campaign mission and a War for the Planet battle play exactly as
 * before.
 */
// Brutal (round 9, 3.4) plays the sharper commander whatever the setup says (Grand War's presets leave it
// off): a battle whose computer sides are at Brutal reads as sharp throughout.
export const sharpOn = (s: GameState): boolean => !s.mission && !s.planet && (s.setup?.sharpCommander === true || s.difficulty === 'brutal');

/**
 * 2026-12-08: the veteran commander. Brutal's play without Brutal's advantages, for the top two ranks
 * that play Hard (Colonel and Marshal, VETERAN_RANK and above): waves measured against the defence they
 * face, fire on the weakest enemy in reach, two prongs on a larger map, research never paused while
 * behind, and the Air strike. Built for the player who wins at those ranks by turtling, out-earning and
 * out-teching Hard's clockwork waves. A computer side only (side 0 is the player), never a mission or
 * a planet battle; at Brutal it is true exactly as `diff === 'brutal'` was.
 */
export const VETERAN_RANK = 7;
export const veteranPlay = (s: GameState, owner: number, diff: Difficulty): boolean =>
  diff === 'brutal' || (owner !== 0 && !s.mission && !s.planet && (s.setup?.rank ?? 0) >= VETERAN_RANK);

/**
 * Round 9: Hard's build plan in a skirmish. The audit found twelve defensive structures standing on a
 * large map and the second War Factory idle four fifths of the time for want of income, so Hard builds
 * HARD_TURRET_SHARE of its turrets (one on a standard map, three on a large one) and HARD_EXTRA_REFINERIES
 * more refineries, in the early plan (the third came only after the Tech Centre), with a sixth hauler
 * (ai.ts haulerCap). Measured (ladder, Hard from the base-income seat against Normal, 150 seeds): 77%
 * with 0.6 and one more refinery, 84% with 0.35, 87% with 0.35 and two more. Every other difficulty,
 * and every mission: `d` itself, as for the fortified-road test side (`exempt`, aiOpening.ts roadSide),
 * a scripted turtle whose own turrets stand on its road.
 */
export const HARD_TURRET_SHARE = 0.35;
export const HARD_EXTRA_REFINERIES = 2;
export function sharpPlan(s: GameState, diff: Difficulty, d: DifficultySpec, exempt = false): DifficultySpec {
  if (!hardPlay(diff) || !sharpOn(s) || exempt) return d;
  return { ...d, turrets: Math.max(1, Math.round(d.turrets * HARD_TURRET_SHARE)), refineries: d.refineries + HARD_EXTRA_REFINERIES };
}

/**
 * Surplus production (2026-11-22). The build plan stops at the difficulty's factories (one on
 * Normal), so a side earning far more than it can train banks the difference: in a vast Coast
 * battle one commander held 300,000 credits at minute 90 against its rival's 1,000, with the same
 * one barracks and one factory, and the two armies ground each other down at the causeways for 270
 * minutes with no end. On a map larger than standard, a commander holding SURPLUS_CREDITS or more
 * builds another factory, then another barracks, up to SURPLUS_FACTORIES and SURPLUS_BARRACKS more
 * than its plan: money it is not spending becomes an army. Never in a campaign mission, and never
 * on a standard map, whose battles were balanced as they are.
 */
export const SURPLUS_CREDITS = 6000;
export const SURPLUS_FACTORIES = 2;
export const SURPLUS_BARRACKS = 1;
export const surplusOn = (s: GameState, credits: number): boolean => !s.mission && mapScale(s) > 1 && credits >= SURPLUS_CREDITS;


/**
 * 2026-12-12: a structure that last finished with no legal spot (ai.ts NO_SPOT_TICKS) is not queued
 * again until its hold is over, by any part of the commander: the tier plan bought, cancelled and
 * bought again a Prototype Works for ten minutes, and research never started behind it.
 */
export const noSpotHeld = (s: GameState, owner: number, kind: string): boolean => (s.ai[owner]?.noSpot?.[kind as never] ?? -1) > s.tick;

/**
 * Grand War construction (2026-12-12): a Generator site of this side not yet built. Its power counts for
 * nothing until it stands, so the queue helpers (aiAir, aiSites, aiTiers) found power short again and laid
 * a Generator site every decision: five at once in a computer war (drive-grand.ts, cw-1).
 */
export const powerSitePending = (s: GameState, owner: number): boolean => (s.grand?.builds ?? []).some(b => b.owner === owner && b.kind === 'power');
