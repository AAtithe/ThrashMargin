/**
 * The AI ladder: whole battles, computer against computer, with each side's commander and
 * difficulty chosen separately, over many seeds. It prints win rates and game lengths.
 *
 *   tsx scripts/ai-ladder.ts                        the standard card, 150 seeds per match
 *   tsx scripts/ai-ladder.ts --seeds 40             fewer seeds (noisy: see below)
 *   tsx scripts/ai-ladder.ts --match new:hard,new:normal --match old:normal,new:normal
 *   tsx scripts/ai-ladder.ts --jobs 4 --cap 60000
 *   tsx scripts/ai-ladder.ts --map random              a skirmish setup: advanced tech, map drawn per seed
 *   tsx scripts/ai-ladder.ts --map mix                 every map type in turn (seed 1 classic, 2 river, ...)
 *   tsx scripts/ai-ladder.ts --map river,canyon --tech standard --credits 5000 --ore rich
 *   tsx scripts/ai-ladder.ts --map legacy              no setup at all: the original game (the default)
 *   tsx scripts/ai-ladder.ts --map random --research classic   the five flat upgrades (default: lines)
 *     (--research needs a --map other than legacy: a legacy battle has no setup, so it is always classic
 *     and never plays development lines. Use --map random or --map mix to ladder lines.)
 *   tsx scripts/ai-ladder.ts --map random --pace long  a game pace (fireline-round6b-design.md; "game size" on the cards): quick (the
 *     default, the game before round 6), standard, long or epic. The setup gets the pace and, unless
 *     --credits or --ore is given, the pace's preset credits and ore; side 0's first attack is the
 *     pace's; the default --cap is the pace's (quick and standard 60000, long 90000, epic 150000).
 *     Refused with --map legacy (no setup, so no pace). --pace and --size combine; the cap is the
 *     larger of the two defaults.
 *
 * In a development-lines battle the report adds two Depth tables after the main one: the share of
 * sides that finished at least one Mk II and at least one Mk III, and the median minute the first
 * was finished, by difficulty. Only sides played by the `new` commander count (the frozen ones never
 * run paced research), each side of each battle once (the Normal mirror counts twice for Normal).
 * The second table, "Normal and Hard only", counts only battles between two `new` sides with no Easy
 * side (the Normal mirror and Hard against Normal both ways round), since Normal against Easy ends
 * early by design. A third gives each match's share per side.
 *   tsx scripts/ai-ladder.ts ... --out results.jsonl   also writes every battle as one JSON line
 *   tsx scripts/ai-ladder.ts --map random --size large a larger map (round 5): large or huge; the cap
 *                                                      defaults to 72000 ticks on large, 108000 on huge
 *   tsx scripts/ai-ladder.ts --map random --industry   industry on (2026-11-21): fuel, alloys, Fuel Wells and Foundries
 *   tsx scripts/ai-ladder.ts --map random --industry --supply   and supply lines (Depots; needs --industry)
 *   tsx scripts/ai-ladder.ts --map random --industry --supply --territory   and territory and workforce (needs --supply)
 *   tsx scripts/ai-ladder.ts --map random --structure-upgrades --strategic   round 7: structure upgrades and strategic structures
 *   tsx scripts/ai-ladder.ts ... --territory --production   and advanced production (needs --territory)
 *   tsx scripts/ai-ladder.ts ... --production --upkeep       and army upkeep (2026-11-27; needs --production)
 *   tsx scripts/ai-ladder.ts ... --upkeep --seasons          and seasons and spoilage (needs --upkeep)
 *   tsx scripts/ai-ladder.ts ... --production --chains       and production chains (2026-12-18; needs --production)
 *   tsx scripts/ai-ladder.ts ... --characters --events       commander characters and battlefield events (2026-11-28)
 *   tsx scripts/ai-ladder.ts ... --sites --hold              neutral sites, and hold victory (needs --sites)
 *   tsx scripts/ai-ladder.ts --map random --high-tiers       high tiers (2026-11-28): tier three's additions, tiers four and five
 *   tsx scripts/ai-ladder.ts --map random --eras              the era tree (2026-11-29): eras, the economy tree and paths
 *   tsx scripts/ai-ladder.ts --map random --air-command       Air Command on (round 9; off without the flag)
 *   tsx scripts/ai-ladder.ts --map random --infantry-command  Infantry Command on (round 10; off without the flag)
 *   tsx scripts/ai-ladder.ts --map random --armour-command  Armour Command on (round 11; off without the flag)
 *   tsx scripts/ai-ladder.ts --map random --swift-air         faster aircraft on (2026-12-25; off without the flag)
 *   tsx scripts/ai-ladder.ts --map random --match new:brutal,new:hard --match new:hard,new:brutal
 *     Brutal (round 9, 3.4) against Hard both ways round. Brutal takes its open advantages in either seat
 *     (income, build and research speed, starting credits); Hard keeps the usual seat rule (its income
 *     bonus on side 1 only).
 *   tsx scripts/ai-ladder.ts --factions               the two armies (round 6): Ashen against Meridian
 *                                                      from both seats, and the Meridian mirror, on
 *                                                      --map random unless a map is given
 *   tsx scripts/ai-ladder.ts --match new:normal:ashen,new:normal:meridian   a side's army, by name
 *   tsx scripts/ai-ladder.ts --heroes --generals      round 6's options on: heroes (advanced tech only)
 *                                                      and field Generals, on --map random unless a map
 *                                                      is given; both off by default
 *   tsx scripts/ai-ladder.ts --map random --pace long --fortification   round 7: the Fortification line on
 *                                                      (development lines only); without the flag it is off.
 *                                                      With it the report adds how far each difficulty took
 *                                                      the line, the emplacements built and the shots brought down.
 *   tsx scripts/ai-ladder.ts --map random --match new:hard:adaptive,new:hard:fixed
 *     round 7: the adaptive commander (aiAdapt.ts). A side marked `adaptive` adapts and one marked
 *     `fixed` does not, whatever the setup says (the marker goes after the difficulty, before or after
 *     an army). Unmarked sides follow the setup, which is `--adaptive off` (the default, so the card
 *     reads as before round 7) or `--adaptive on`. Needs a skirmish setup: give --map.
 *
 * A match is `side0,side1`, each side `commander:difficulty` or `commander:difficulty:army` (round 6:
 * `meridian`, the default, or `ashen`; an army needs a skirmish setup), where the commander is `new` (the
 * AI in src/sim/ai.ts), `prev` (the frozen commander from before it learned the advanced tech, in
 * scripts/ai-prev.ts) or `old` (the frozen first build in scripts/ai-baseline.ts). Side 1 plays
 * at `s.difficulty`; side 0 at `s.autopilotDifficulty`. The frozen commanders are swapped in
 * through ai.ts's setAutopilotAi hook, which nothing outside this script uses.
 *
 * With --map other than legacy every battle gets a skirmish setup (tech advanced unless --tech
 * says otherwise), the card pits `new` against `prev` rather than `old`, and every match is also
 * broken down by the map type actually drawn. For the mirror on every map type at 150 seeds
 * each: `--map mix --seeds 900 --match new:normal,new:normal`.
 *
 * Two things to know when reading the numbers:
 * - Only side 1 gets its difficulty's income multiplier (the engine pays the computer side, and
 *   side 1 is the computer in a real game): Hard on side 1 earns 25% more, Easy on side 1 20%
 *   less, while side 0 always earns the base rate. So every pairing is played both ways round,
 *   and the summary averages the two orientations.
 * - The seat itself is worth a lot: in the Normal mirror side 1 wins about three games in four
 *   (where structures open their doors, which way ties break in the engine). The card plays the
 *   mirror so the other rows can be read against it. The cleanest difficulty comparison is the
 *   same seat against the same opponent: side 0 `new normal` against side 1 at each difficulty
 *   (rows "new normal v new easy", the mirror, and "new normal v new hard").
 * - CLAUDE.md: win-rate comparisons need 150+ seeds. At 40 the noise is about +-8 points.
 *
 * The same seed names (`ladder-1` ...) are used for every match, so two matches differ only in
 * who is playing.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { processAction } from '../src/sim/actions';
import { characterSpec } from '../src/sim/characters';
import { setAutopilotAi } from '../src/sim/ai';
// round7:adaptive
import { setAdaptiveOverride, setAdaptiveParts } from '../src/sim/aiAdapt';
import { OPENINGS, OPENING_SPECS, setOpening, type Opening } from '../src/sim/aiOpening';
// round7:adaptive: ablations, ADAPT_PARTS=mix or ADAPT_PARTS=plans adapts only that half (default both).
if (process.env.ADAPT_PARTS) setAdaptiveParts(process.env.ADAPT_PARTS.includes('mix'), process.env.ADAPT_PARTS.includes('plans'));
import { scaledFor } from '../src/sim/aiScale';
import { DIFFICULTIES, FACTIONS, GAME_PACES, GAME_PACE_ORDER, MAP_SIZES, MAP_TYPES, UPGRADE_LINE, difficultyForPace, type Difficulty, type Faction, type GamePace, type MapSize, type MapType, type Owner, type SkirmishSetup, RANKS, type Rank } from '../src/sim/rules';
import { brutalCredits, createInitialState } from '../src/sim/state';
import { setLateGameOverride } from '../src/sim/aiTiers';
import { baselineAi } from './ai-baseline';
import { prevAi } from './ai-prev';

type Commander = 'new' | 'prev' | 'old';
const COMMANDERS: Commander[] = ['new', 'prev', 'old'];
interface Side {
  ai: Commander;
  difficulty: Difficulty;
  /** Round 6: this side's army; absent is Meridian. */
  army?: Faction;
  // round7:adaptive begin
  /** Round 7: forced adaptive (true) or fixed (false); absent follows the setup. */
  adaptive?: boolean;
  // round7:adaptive end
  /** The scripted-opening test: this side plays one fixed opening every game (aiOpening.ts). Absent: none. */
  opening?: Opening;
  /** The late game forced on or off (aiTiers.ts). Absent: the rules decide. */
  late?: boolean;
}
interface Match {
  sides: [Side, Side];
}
interface Result {
  match: number;
  seed: number;
  winner: Owner | null;
  tick: number;
  /** The map type drawn ('legacy' for the original map). */
  map: string;
  /** Development lines only: per side, the tick its first Mk II and first Mk III finished, or null. */
  mk2?: (number | null)[];
  mk3?: (number | null)[];
  /** With high tiers: per side, the heavy vehicles trained (Rail Tanks, Rotary Cannons, Atomic Tanks). */
  heavy?: number[];
}

const args = process.argv.slice(2);
const arg = (name: string, fallback: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const SEEDS = Number(arg('--seeds', '150'));
/** Round 6: the two armies' card (Ashen against Meridian from both seats), on a skirmish setup. */
const FACTIONS_CARD = args.includes('--factions');
/** Round 6's setup options: heroes in free play and field Generals. Off by default. */
const HEROES = args.includes('--heroes');
const HIGH_TIERS = args.includes('--high-tiers');
// 2026-11-29: --rank <1-8> sets the setup's difficulty level (rules.ts RANKS): side 1 takes its bonus
// and plays its commander (give side 1 that rank's difficulty in --match); side 0 never takes it.
const RANK = Number(arg('--rank', '0'));
// 2026-11-30: --first <n> starts at seed n (default 1), so a later run adds fresh seeds to an earlier one.
const FIRST = Math.max(1, Math.floor(Number(arg('--first', '1'))) || 1);
// 2026-11-29: --hold-attacks <minutes> holds every side's attacks until then, so battles reach the late game
// (aiTiers.ts lateGame); computer battles otherwise end by about minute 25, before tier four.
const HOLD_TICKS = Math.round(Number(arg('--hold-attacks', '0')) * 600);
const HEAVY = new Set(['railtank', 'rotarygun', 'atomictank']);
const ERAS_ON = args.includes('--eras');
// Round 9: --air-command turns Air Command on (setup.airCommand; off without the flag, as an older setup reads).
const AIR_COMMAND = args.includes('--air-command');
if (AIR_COMMAND && args.includes('--map') === false) throw new Error('--air-command needs a skirmish setup: give --map');
// Round 10: --infantry-command turns Infantry Command on (setup.infantryCommand; off without the flag, as an older setup reads).
const INFANTRY_COMMAND = args.includes('--infantry-command');
if (INFANTRY_COMMAND && args.includes('--map') === false) throw new Error('--infantry-command needs a skirmish setup: give --map');
// Round 11: --armour-command turns Armour Command on (setup.armourCommand; off without the flag, as an older setup reads).
const ARMOUR_COMMAND = args.includes('--armour-command');
if (ARMOUR_COMMAND && args.includes('--map') === false) throw new Error('--armour-command needs a skirmish setup: give --map');
// Round 12: --naval-command turns Naval Command on (setup.navalCommand; off without the flag, as an older setup reads).
const NAVAL_COMMAND = args.includes('--naval-command');
// 2026-12-25: faster aircraft (setup.swiftAir), off unless asked for.
const SWIFT_AIR_ON = args.includes('--swift-air');
if (SWIFT_AIR_ON && args.includes('--map') === false) throw new Error('--swift-air needs a skirmish setup: give --map');
if (NAVAL_COMMAND && args.includes('--map') === false) throw new Error('--naval-command needs a skirmish setup: give --map');
const GENERALS = args.includes('--generals');
const SIZE = arg('--size', 'standard') as MapSize;
if (!MAP_SIZES.includes(SIZE)) throw new Error(`bad size "${SIZE}"`);
const MAP = arg('--map', FACTIONS_CARD || HEROES || GENERALS ? 'random' : 'legacy');
const LEGACY = MAP === 'legacy';
/** Game pace (fireline-round6b-design.md): 'quick' (the default) is the game before round 6. */
const PACE = arg('--pace', 'quick') as GamePace;
if (!GAME_PACE_ORDER.includes(PACE)) throw new Error(`bad pace "${PACE}"`);
if (LEGACY && args.includes('--pace')) throw new Error('--pace needs a --map other than legacy: a legacy battle has no setup, so no pace');
const PACE_CAP: Record<GamePace, number> = { quick: 60000, standard: 60000, long: 90000, epic: 150000 };
const SIZE_CAP: Record<MapSize, number> = { standard: 60000, large: 72000, huge: 108000 };
const CAP = Number(arg('--cap', String(Math.max(PACE_CAP[PACE], SIZE_CAP[SIZE]))));
const JOBS = Math.max(1, Number(arg('--jobs', String(cpus().length))));
const TECH = arg('--tech', 'advanced');
const CREDITS = Number(arg('--credits', String(GAME_PACES[PACE].preset.credits)));
const ORE = arg('--ore', GAME_PACES[PACE].preset.ore);
/** Research mode for a skirmish setup (fireline-round5b-design.md): 'lines' (the default setup's) or 'classic'. */
const RESEARCH = arg('--research', 'lines');
/** Industry (2026-11-21): fuel and alloys beside credits. Needs a skirmish setup. */
const INDUSTRY = args.includes('--industry');
/** Supply lines (2026-11-21): needs industry. */
const SUPPLY = args.includes('--supply');
if (SUPPLY && !INDUSTRY) throw new Error('--supply needs --industry');
/** Territory and workforce (2026-11-21): needs supply lines. */
const TERRITORY = args.includes('--territory');
if (TERRITORY && !SUPPLY) throw new Error('--territory needs --supply');
// round7:structures begin. Structure upgrades and strategic structures (advanced tech only).
const UPGRADES7 = args.includes('--structure-upgrades');
const STRATEGIC7 = args.includes('--strategic');
if ((UPGRADES7 || STRATEGIC7) && LEGACY) throw new Error('--structure-upgrades and --strategic need a --map other than legacy');
// round7:structures end.
/** Advanced production (2026-11-22): needs territory. */
const PRODUCTION = args.includes('--production');
if (PRODUCTION && !TERRITORY) throw new Error('--production needs --territory');
/** Army upkeep (2026-11-27): needs advanced production. */
const CHAINS = args.includes('--chains');
if (CHAINS && !PRODUCTION) throw new Error('--chains needs --production');
const UPKEEP = args.includes('--upkeep');
if (UPKEEP && !PRODUCTION) throw new Error('--upkeep needs --production');
/** Seasons and spoilage (2026-11-27): needs army upkeep. */
const SEASONS = args.includes('--seasons');
if (SEASONS && !UPKEEP) throw new Error('--seasons needs --upkeep');
/** Neutral sites, and hold victory (2026-11-27; --hold needs --sites). */
const SITES_ON = args.includes('--sites');
const HOLD = args.includes('--hold');
if (HOLD && !SITES_ON) throw new Error('--hold needs --sites');
if (LEGACY && INDUSTRY) throw new Error('--industry needs a --map other than legacy: a legacy battle has no setup, so no industry');
// round7:fortification: the Fortification line, stated in every skirmish setup (off without the flag).
const FORTIFICATION = args.includes('--fortification');
// round7:adaptive begin. The setup's adaptive commander for unmarked sides: off unless asked for.
const ADAPTIVE = arg('--adaptive', 'off');
// Round 9: the sharper commander (setup.sharpCommander), on unless `--sharp off` (the commander before round 9).
const SHARP = arg('--sharp', 'on');
// Long-game plans (2026-12-12, aiPlans.ts): off unless `--plans on`. Side 0 never plans, so on pits a
// planning commander (side 1) against one that does not.
const PLANS = arg('--plans', 'off');
if (PLANS !== 'on' && PLANS !== 'off') throw new Error(`bad --plans "${PLANS}"`);
if (ADAPTIVE !== 'on' && ADAPTIVE !== 'off') throw new Error(`bad --adaptive "${ADAPTIVE}"`);
// round7:adaptive end.
// Commander characters and battlefield events (2026-11-28): off unless asked for.
const CHARACTERS = args.includes('--characters');
const EVENTS = args.includes('--events');
if ((CHARACTERS || EVENTS) && LEGACY) throw new Error('--characters and --events need a skirmish setup: give --map');
/** Depth is recorded in development-lines battles only. */
const LINES_BATTLES = !LEGACY && TECH === 'advanced' && RESEARCH === 'lines';
/** The map each seed plays on: 'random' (drawn from the seed), or a list cycled through by seed. */
const MAP_LIST: (MapType | 'random')[] = LEGACY ? [] : MAP === 'mix' ? [...MAP_TYPES] : (MAP.split(',') as (MapType | 'random')[]);
for (const m of MAP_LIST) if (m !== 'random' && !MAP_TYPES.includes(m)) throw new Error(`bad map "${m}"`);
if (TECH !== 'standard' && TECH !== 'advanced') throw new Error(`bad tech "${TECH}"`);
if (RESEARCH !== 'classic' && RESEARCH !== 'lines') throw new Error(`bad research "${RESEARCH}"`);
if ((HEROES || GENERALS) && LEGACY) throw new Error('--heroes and --generals need a skirmish setup: give --map');
if (HEROES && TECH !== 'advanced') throw new Error('heroes need the advanced tech');
function setupFor(seed: number): Partial<SkirmishSetup> | undefined {
  if (LEGACY) return undefined;
  return {
    map: MAP_LIST[(seed - 1) % MAP_LIST.length],
    tech: TECH as SkirmishSetup['tech'],
    credits: CREDITS,
    ore: ORE as SkirmishSetup['ore'],
    research: RESEARCH as SkirmishSetup['research'],
    pace: PACE,
    ...(SIZE !== 'standard' ? { size: SIZE } : {}),
    ...(HEROES ? { heroes: true } : {}),
    ...(GENERALS ? { generals: true } : {}),
    ...(INDUSTRY ? { industry: true } : {}),
    ...(SUPPLY ? { supply: true } : {}),
    ...(TERRITORY ? { territory: true } : {}),
    // round7:fortification
    fortification: FORTIFICATION,
    ...(UPGRADES7 ? { structureUpgrades: true } : {}),
    ...(STRATEGIC7 ? { strategicBuildings: true } : {}),
    // round7:adaptive begin
    adaptive: ADAPTIVE === 'on',
    // round7:adaptive end
    sharpCommander: SHARP === 'on',
    longPlans: PLANS === 'on',
    ...(PRODUCTION ? { production: true } : {}),
    ...(UPKEEP ? { upkeep: true } : {}),
    ...(CHAINS ? { chains: true } : {}),
    ...(SEASONS ? { seasons: true } : {}),
    ...(SITES_ON ? { sites: true } : {}),
    ...(HOLD ? { victory: 'hold' as const } : {}),
    ...(CHARACTERS ? { characters: true } : {}),
    ...(EVENTS ? { events: true } : {}),
    ...(HIGH_TIERS ? { highTiers: true } : {}),
    ...(RANK ? { rank: RANK as Rank } : {}),
    ...(ERAS_ON ? { eras: true } : {}),
    ...(AIR_COMMAND ? { airCommand: true } : {}),
    ...(INFANTRY_COMMAND ? { infantryCommand: true } : {}),
    ...(ARMOUR_COMMAND ? { armourCommand: true } : {}),
    ...(NAVAL_COMMAND ? { navalCommand: true } : {}),
    ...(SWIFT_AIR_ON ? { swiftAir: true } : {}),
  };
}
const AIS = { new: null, prev: prevAi, old: baselineAi } as const;

function parseSide(text: string): Side {
  // round7:adaptive begin. An `adaptive` or `fixed` marker anywhere after the difficulty.
  // The scripted-opening test: an `open-armour`, `open-infantry` or `open-siege` marker after the difficulty.
  const openMark = text.split(':').slice(2).find(p => p.startsWith('open-'));
  const opening = openMark ? (openMark.slice(5) as Opening) : undefined;
  if (opening !== undefined && !OPENINGS.includes(opening)) throw new Error(`bad opening in "${text}"`);
  if (opening !== undefined && LEGACY) throw new Error('a scripted opening needs a skirmish setup: give --map');
  // 2026-11-29: a `nolate` marker forces the late game off (aiTiers.ts lateGame); `late` leaves it to the rules.
  const lateMark = text.split(':').slice(2).find(p => p === 'late' || p === 'nolate');
  const parts = text.split(':').filter(p => p !== openMark && p !== lateMark);
  const marker = parts.slice(2).find(p => p === 'adaptive' || p === 'fixed');
  const [ai, difficulty, army] = parts.filter(p => p !== marker);
  if (marker && LEGACY) throw new Error('the adaptive commander needs a skirmish setup: give --map');
  const adapt = marker ? { adaptive: marker === 'adaptive' } : {};
  // round7:adaptive end.
  if (!COMMANDERS.includes(ai as Commander) || !(difficulty in DIFFICULTIES)) throw new Error(`bad side "${text}"`);
  if (army !== undefined && !FACTIONS.includes(army as Faction)) throw new Error(`bad army in "${text}"`);
  if (army && army !== 'meridian' && LEGACY) throw new Error('an army needs a skirmish setup: give --map');
  return { ai: ai as Commander, difficulty: difficulty as Difficulty, ...(army && army !== 'meridian' ? { army: army as Faction } : {}), ...adapt, ...(opening ? { opening } : {}), ...(lateMark ? { late: lateMark === 'late' } : {}) };
}

/**
 * Round 6: the two armies. Ashen against Meridian at Normal from each seat (the seat alone is worth
 * a lot, so only the two orientations together say anything), the same at Hard, and the Normal
 * Meridian mirror to read them against.
 */
function factionsCard(): Match[] {
  const m = (a: string, b: string): Match => ({ sides: [parseSide(a), parseSide(b)] });
  return [
    m('new:normal:ashen', 'new:normal:meridian'),
    m('new:normal:meridian', 'new:normal:ashen'),
    m('new:hard:ashen', 'new:hard:meridian'),
    m('new:hard:meridian', 'new:hard:ashen'),
    m('new:normal:meridian', 'new:normal:meridian'),
  ];
}

function standardCard(): Match[] {
  const base = LEGACY ? 'old' : 'prev';
  const pair = (a: string, b: string): Match[] => [
    { sides: [parseSide(a), parseSide(b)] },
    { sides: [parseSide(b), parseSide(a)] },
  ];
  return [
    ...pair('new:hard', 'new:normal'),
    ...pair('new:normal', 'new:easy'),
    // Against the frozen commander: the first build on the original game, the commander from
    // before the advanced tech on a skirmish setup.
    ...pair('new:normal', `${base}:normal`),
    ...pair('new:hard', `${base}:hard`),
    // Hard on side 1 earns a quarter more, which swamps everything else in a Hard pairing played
    // both ways round. So each Hard commander also plays from side 0 (base income) against the
    // same Normal opponent on side 1: the same seat against the same opponent.
    ...(LEGACY
      ? []
      : [
          { sides: [parseSide('new:hard'), parseSide('prev:normal')] } as Match,
          { sides: [parseSide('prev:hard'), parseSide('prev:normal')] } as Match,
        ]),
    // The mirror: how much the seat alone is worth, to read the rows above against.
    { sides: [parseSide('new:normal'), parseSide('new:normal')] },
  ];
}

/**
 * The scripted-opening test (fireline-round7-adaptive.md): side 0 plays one fixed opening every game
 * through the Normal commander, never adapting; side 1 is the fixed commander, then the adaptive one,
 * at each level asked for. The adaptive commander does its job if the fixed openings win less often
 * against it than against the fixed commander. Side 0 is the same in both rows, so the seat cancels.
 */
function openingCard(levels: Difficulty[]): Match[] {
  const out: Match[] = [];
  for (const o of OPENINGS)
    for (const d of levels)
      for (const mode of ['fixed', 'adaptive'])
        out.push({ sides: [parseSide(`new:normal:fixed:open-${o}`), parseSide(`new:${d}:${mode}`)] });
  return out;
}

function matchesFromArgs(): Match[] {
  const card = arg('--opening-card', '');
  if (card) {
    const levels = card.split(',') as Difficulty[];
    for (const d of levels) if (!(d in DIFFICULTIES)) throw new Error(`bad --opening-card level "${d}"`);
    return openingCard(levels);
  }
  const out: Match[] = [];
  args.forEach((a, i) => {
    if (a !== '--match') return;
    const [x, y] = args[i + 1].split(',');
    out.push({ sides: [parseSide(x), parseSide(y)] });
  });
  return out.length ? out : FACTIONS_CARD ? factionsCard() : standardCard();
}

function play(m: Match, seed: number): Result & { match: number } {
  setAutopilotAi(AIS[m.sides[0].ai], 0);
  setAutopilotAi(AIS[m.sides[1].ai], 1);
  // round7:adaptive begin
  setAdaptiveOverride(0, m.sides[0].adaptive ?? null);
  setAdaptiveOverride(1, m.sides[1].adaptive ?? null);
  // round7:adaptive end
  setOpening(0, m.sides[0].opening ?? null);
  setOpening(1, m.sides[1].opening ?? null);
  setLateGameOverride(0, m.sides[0].late === false ? false : null);
  setLateGameOverride(1, m.sides[1].late === false ? false : null);
  const name = `ladder-${seed}`;
  const base = setupFor(seed);
  const armies = m.sides.map(sd => sd.army ?? 'meridian');
  const setup = base && armies.some(a => a !== 'meridian') ? { ...base, factions: armies } : base;
  let s = createInitialState(name, name, { seed: name, difficulty: m.sides[1].difficulty, createdAt: 0, autopilot: true, ...(setup ? { setup } : {}) });
  s.autopilotDifficulty = m.sides[0].difficulty;
  // Brutal (round 9, 3.4) takes its open advantages in either seat: the engine pays and speeds side 0 at
  // Brutal under the autopilot (state.ts brutalSide); its starting credits are set here, as
  // createInitialState sets side 1's.
  if (m.sides[0].difficulty === 'brutal') s.players[0].credits = brutalCredits(s.players[0].credits);
  // Side 0's first attack at its own difficulty and the pace, scaled for the map's size as side 1's already is.
  // With characters, on side 0's character's clock (characters.ts), as side 1's already is.
  s.ai[0].nextAttack = characterSpec(s, 0, scaledFor(s, difficultyForPace(m.sides[0].difficulty, PACE))).firstAttack;
  if (HOLD_TICKS) for (const mem of s.ai) mem.nextAttack = Math.max(mem.nextAttack, HOLD_TICKS);
  const heavy = [0, 0];
  const heavySeen = new Set<number>();
  const mk2: (number | null)[] = [null, null];
  const mk3: (number | null)[] = [null, null];
  // round7:fortification: the most emplacements each side had standing, and shots each brought down.
  const pdMax = [0, 0];
  const downs = [0, 0];
  const seenFx = new Set<number>();
  while (s.winner === null && s.tick < CAP) {
    s = processAction(s, { type: 'tick', n: 50 });
    // The hold also keeps raids home: nothing goes out before the hold ends.
    if (HOLD_TICKS && s.tick < HOLD_TICKS) for (const mem of s.ai) mem.nextAttack = Math.max(mem.nextAttack, HOLD_TICKS);
    if (HIGH_TIERS)
      for (const u of s.units)
        if (HEAVY.has(u.kind) && !heavySeen.has(u.id) && u.owner < 2) {
          heavySeen.add(u.id);
          heavy[u.owner]++;
        }
    if (FORTIFICATION) {
      for (const o of [0, 1] as Owner[]) pdMax[o] = Math.max(pdMax[o], s.buildings.filter(b => b.owner === o && b.kind === 'pointdefence' && b.hp > 0).length);
      for (const e of s.effects)
        if (e.kind === 'intercept' && e.size && !seenFx.has(e.id)) {
          seenFx.add(e.id);
          const b = s.buildings.find(x => x.kind === 'pointdefence' && x.x + 0.5 === e.x2 && x.y + 0.5 === e.y2);
          if (b && b.owner <= 1) downs[b.owner]++;
        }
    }
    if (!LINES_BATTLES) continue;
    for (const o of [0, 1] as Owner[]) {
      const ups = s.players[o].upgrades ?? [];
      if (mk2[o] === null && ups.some(id => UPGRADE_LINE[id]?.mark === 2)) mk2[o] = s.tick;
      if (mk3[o] === null && ups.some(id => UPGRADE_LINE[id]?.mark === 3)) mk3[o] = s.tick;
    }
  }
  setAutopilotAi(null, 0);
  setAutopilotAi(null, 1);
  // round7:adaptive begin
  setAdaptiveOverride(0, null);
  setAdaptiveOverride(1, null);
  // round7:adaptive end
  setOpening(0, null);
  setOpening(1, null);
  // round7:fortification: how far each side took the line ('none', 'mk1', 'mk2', or its Mk III branch).
  const stage = (o: Owner) => {
    const ups = s.players[o].upgrades ?? [];
    return ups.includes('pointdef') ? 'pd' : ups.includes('counterbattery') ? 'cb' : ups.includes('shelters') ? 'mk2' : ups.includes('concrete') ? 'mk1' : 'none';
  };
  const fort = FORTIFICATION ? { fort: { stage: [stage(0), stage(1)], pdMax, downs } } : {};
  return { match: -1, seed, winner: s.winner, tick: s.tick, map: s.mapType ?? 'legacy', ...(LINES_BATTLES ? { mk2, mk3 } : {}), ...fort, ...(HIGH_TIERS ? { heavy } : {}) };
}

/** Round 6: with an army named anywhere on the card, every side's label names its army. */
const ARMIES_NAMED = FACTIONS_CARD || args.some((a, i) => args[i - 1] === '--match' && a.includes(':ashen'));
// round7:adaptive: a forced side is labelled `adaptive` or `fixed`.
const label = (sd: Side) =>
  `${sd.ai} ${sd.difficulty}${ARMIES_NAMED ? ` ${sd.army ?? 'meridian'}` : ''}${sd.adaptive === undefined ? '' : sd.adaptive ? ' adaptive' : ' fixed'}${sd.opening ? ` (${OPENING_SPECS[sd.opening].name.toLowerCase()})` : ''}${sd.late === undefined ? '' : sd.late ? ' late' : ' nolate'}`;
const minutes = (ticks: number) => (ticks / 600).toFixed(1);

// Worker: plays every (match, seed) job whose index is k mod n, one JSON line per battle.
const workerAt = args.indexOf('--worker');
if (workerAt >= 0) {
  const [k, n] = args[workerAt + 1].split('/').map(Number);
  const matches = JSON.parse(arg('--spec', '[]')) as Match[];
  let job = 0;
  for (let mi = 0; mi < matches.length; mi++)
    for (let seed = FIRST; seed < FIRST + SEEDS; seed++, job++) {
      if (job % n !== k) continue;
      const r = play(matches[mi], seed);
      process.stdout.write(JSON.stringify({ ...r, match: mi }) + '\n');
    }
} else {
  const matches = matchesFromArgs();
  const total = matches.length * SEEDS;
  console.log(`Fireline AI ladder: ${matches.length} matches x ${SEEDS} seeds = ${total} battles, ${JOBS} jobs, cap ${CAP} ticks`);
  console.log(LEGACY ? 'Setup: none (the original game)' : `Setup: map ${MAP}, tech ${TECH}, ${CREDITS} credits, ${ORE} ore, research ${RESEARCH}, pace ${PACE}, ${SIZE} size${HEROES ? ', heroes on' : ''}${GENERALS ? ', Generals on' : ''}${INDUSTRY ? ', industry on' : ''}${SUPPLY ? ', supply lines on' : ''}${TERRITORY ? ', territory on' : ''}${PRODUCTION ? ', advanced production on' : ''}${UPKEEP ? ', army upkeep on' : ''}${SEASONS ? ', seasons on' : ''}${CHAINS ? ', production chains on' : ''}${SITES_ON ? ', sites on' : ''}${HOLD ? ', hold victory' : ''}${UPGRADES7 ? ', structure upgrades on' : ''}${STRATEGIC7 ? ', strategic structures on' : ''}, adaptive ${ADAPTIVE}, sharp commander ${SHARP}${CHARACTERS ? ', characters on' : ''}${EVENTS ? ', events on' : ''}${HIGH_TIERS ? ', high tiers on' : ''}${HOLD_TICKS ? `, attacks held to ${HOLD_TICKS / 600} min` : ''}${RANK ? `, rank ${RANK} (${RANKS[RANK as Rank].name})` : ''}${ERAS_ON ? ', eras on' : ''}${AIR_COMMAND ? ', Air Command on' : ''}${INFANTRY_COMMAND ? ', Infantry Command on' : ''}${ARMOUR_COMMAND ? ', Armour Command on' : ''}${NAVAL_COMMAND ? ', Naval Command on' : ''}${SWIFT_AIR_ON ? ', swift aircraft on' : ''}`);
  const started = Date.now();
  const results: Result[] = [];
  const script = fileURLToPath(import.meta.url);
  const spec = JSON.stringify(matches);
  const children: ReturnType<typeof spawn>[] = [];
  const workers = Array.from({ length: JOBS }, (_, k) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          ...process.execArgv,
          script,
          ...['--worker', `${k}/${JOBS}`, '--spec', spec, '--seeds', String(SEEDS), '--cap', String(CAP)],
          ...['--map', MAP, '--tech', TECH, '--credits', String(CREDITS), '--ore', ORE, '--research', RESEARCH, '--size', SIZE],
          // round7:adaptive
          ...['--adaptive', ADAPTIVE],
          ...['--sharp', SHARP],
          ...(LEGACY ? [] : ['--pace', PACE]),
          ...(HEROES ? ['--heroes'] : []),
          ...(GENERALS ? ['--generals'] : []),
          ...(INDUSTRY ? ['--industry'] : []),
          ...(SUPPLY ? ['--supply'] : []),
          ...(TERRITORY ? ['--territory'] : []),
          // round7:fortification
          ...(FORTIFICATION ? ['--fortification'] : []),
          ...(UPGRADES7 ? ['--structure-upgrades'] : []),
          ...(STRATEGIC7 ? ['--strategic'] : []),
          ...(PRODUCTION ? ['--production'] : []),
          ...(UPKEEP ? ['--upkeep'] : []),
          ...(SEASONS ? ['--seasons'] : []),
          // 2026-12-19: the first --chains ladder left this out, and its workers played without chains.
          ...(CHAINS ? ['--chains'] : []),
          ...(SITES_ON ? ['--sites'] : []),
          ...(HOLD ? ['--hold'] : []),
          ...(CHARACTERS ? ['--characters'] : []),
          ...(EVENTS ? ['--events'] : []),
          // 2026-11-29: these two were never passed on, so a --high-tiers ladder played without high tiers.
          ...(HIGH_TIERS ? ['--high-tiers'] : []),
          ...(HOLD_TICKS ? ['--hold-attacks', String(HOLD_TICKS / 600)] : []),
          ...(RANK ? ['--rank', String(RANK)] : []),
          ...(FIRST !== 1 ? ['--first', String(FIRST)] : []),
          ...(ERAS_ON ? ['--eras'] : []),
          // Round 10: --air-command was never passed on either, so an Air Command ladder with workers played without it.
          ...(AIR_COMMAND ? ['--air-command'] : []),
          ...(INFANTRY_COMMAND ? ['--infantry-command'] : []),
          ...(ARMOUR_COMMAND ? ['--armour-command'] : []),
          ...(NAVAL_COMMAND ? ['--naval-command'] : []),
          ...(SWIFT_AIR_ON ? ['--swift-air'] : []),
        ],
        { stdio: ['ignore', 'pipe', 'inherit'] },
      );
      children.push(child);
      let buf = '';
      child.stdout!.on('data', (chunk: Buffer) => {
        buf += chunk.toString();
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          results.push(JSON.parse(line) as Result);
          if (results.length % 50 === 0) process.stderr.write(`  ${results.length}/${total}\r`);
        }
      });
      child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`worker ${k} exited ${code}`))));
    }),
  );
  Promise.all(workers).then(() => {
    console.log('');
    const row = (mi: number) => {
      const rs = results.filter(r => r.match === mi);
      const w0 = rs.filter(r => r.winner === 0).length;
      const w1 = rs.filter(r => r.winner === 1).length;
      const done = rs.filter(r => r.winner !== null);
      const avg = done.length ? done.reduce((a, r) => a + r.tick, 0) / done.length : 0;
      const sorted = done.map(r => r.tick).sort((a, b) => a - b);
      const median = sorted.length ? sorted[sorted.length >> 1] : 0;
      return { rs, w0, w1, draws: rs.length - done.length, avg, median };
    };
    const W = Math.max(14, ...matches.flatMap(m => m.sides.map(sd => label(sd).length + 2)));
    console.log('side 0'.padEnd(W) + 'side 1'.padEnd(W) + 'side 0 wins'.padEnd(14) + 'side 1 wins'.padEnd(14) + 'unfinished'.padEnd(12) + 'avg min  median min');
    matches.forEach((m, mi) => {
      const r = row(mi);
      const pct = (w: number) => `${w} (${Math.round((100 * w) / r.rs.length)}%)`;
      console.log(
        label(m.sides[0]).padEnd(W) +
          label(m.sides[1]).padEnd(W) +
          pct(r.w0).padEnd(14) +
          pct(r.w1).padEnd(14) +
          String(r.draws).padEnd(12) +
          minutes(r.avg).padEnd(9) +
          minutes(r.median),
      );
    });
    const stuck = matches
      .map((m, mi) => [mi, results.filter(r => r.match === mi && r.winner === null).map(r => r.seed).sort((a, b) => a - b)] as const)
      .filter(([, seeds]) => seeds.length);
    // By map type, where more than one was played: side 0's wins, side 1's, and unfinished.
    const types = [...new Set(results.map(r => r.map))].sort();
    if (types.length > 1) {
      console.log('\nBy map type (side 0 wins / side 1 wins / unfinished):');
      console.log(''.padEnd(2 * W) + types.map(t => t.padEnd(13)).join(''));
      matches.forEach((m, mi) => {
        const cells = types.map(t => {
          const rs = results.filter(r => r.match === mi && r.map === t);
          const w0 = rs.filter(r => r.winner === 0).length;
          const w1 = rs.filter(r => r.winner === 1).length;
          return `${w0}/${w1}/${rs.length - w0 - w1}`.padEnd(13);
        });
        console.log(`${label(m.sides[0])} v ${label(m.sides[1])}`.padEnd(2 * W) + cells.join(''));
      });
    }
    if (LINES_BATTLES) {
      // Depth: each `new` side of each battle once, for its difficulty.
      const depth = (title: string, keep: (m: Match) => boolean) => {
        console.log(`\n${title}`);
        console.log('difficulty'.padEnd(13) + 'sides'.padEnd(10) + 'Mk II'.padEnd(20) + 'Mk III');
        for (const diff of Object.keys(DIFFICULTIES) as Difficulty[]) {
          let sides = 0;
          const at2: number[] = [];
          const at3: number[] = [];
          for (const r of results) {
            const m = matches[r.match];
            if (!keep(m)) continue;
            for (const o of [0, 1] as const) {
              if (m.sides[o].ai !== 'new' || m.sides[o].difficulty !== diff) continue;
              sides++;
              if (r.mk2?.[o] != null) at2.push(r.mk2[o]!);
              if (r.mk3?.[o] != null) at3.push(r.mk3[o]!);
            }
          }
          if (!sides) continue;
          const cell = (ts: number[]) => {
            const sorted = [...ts].sort((a, b) => a - b);
            return `${Math.round((100 * ts.length) / sides)}%${sorted.length ? `, ${minutes(sorted[sorted.length >> 1])} min` : ''}`;
          };
          console.log(diff.padEnd(13) + String(sides).padEnd(10) + cell(at2).padEnd(20) + cell(at3));
        }
      };
      depth('Depth (share of new sides reaching each, median minute when reached):', () => true);
      depth('Depth, Normal and Hard only (new against new, no Easy side):', m => m.sides.every(sd => sd.ai === 'new' && sd.difficulty !== 'easy'));
      // Per match: Mk II and Mk III shares, side 0 / side 1.
      console.log('\nDepth by match (share of battles, side 0 / side 1):');
      console.log(''.padEnd(28) + 'Mk II'.padEnd(14) + 'Mk III');
      matches.forEach((m, mi) => {
        const rs = results.filter(r => r.match === mi);
        const share = (key: 'mk2' | 'mk3', o: 0 | 1) => Math.round((100 * rs.filter(r => r[key]?.[o] != null).length) / Math.max(1, rs.length));
        console.log(`${label(m.sides[0])} v ${label(m.sides[1])}`.padEnd(28) + `${share('mk2', 0)}/${share('mk2', 1)}`.padEnd(14) + `${share('mk3', 0)}/${share('mk3', 1)}`);
      });
    }
    // round7:fortification: how far each `new` side took the line, by difficulty.
    if (FORTIFICATION) {
      console.log('\nFortification (new sides): share reaching Mk I / Mk II / Counter-battery / Point Defence; emplacements; shots down');
      for (const diff of Object.keys(DIFFICULTIES) as Difficulty[]) {
        let sides = 0;
        const n = { mk1: 0, mk2: 0, cb: 0, pd: 0 };
        let pds = 0;
        let downs = 0;
        for (const r of results as (Result & { fort?: { stage: string[]; pdMax: number[]; downs: number[] } })[]) {
          const m = matches[r.match];
          for (const o of [0, 1] as const) {
            if (m.sides[o].ai !== 'new' || m.sides[o].difficulty !== diff || !r.fort) continue;
            sides++;
            const st = r.fort.stage[o];
            if (st !== 'none') n.mk1++;
            if (st === 'mk2' || st === 'cb' || st === 'pd') n.mk2++;
            if (st === 'cb') n.cb++;
            if (st === 'pd') n.pd++;
            pds += r.fort.pdMax[o];
            downs += r.fort.downs[o];
          }
        }
        if (!sides) continue;
        const pc = (k: number) => `${Math.round((100 * k) / sides)}%`;
        console.log(`${diff.padEnd(8)} ${String(sides).padEnd(5)} ${pc(n.mk1)} / ${pc(n.mk2)} / ${pc(n.cb)} / ${pc(n.pd)}; ${(pds / sides).toFixed(2)} emplacements a side; ${(downs / sides).toFixed(1)} shots down a side`);
      }
    }
    // 2026-11-29: heavy vehicles trained, with high tiers (Rail Tanks, Rotary Cannons, Atomic Tanks).
    if (HIGH_TIERS) {
      console.log('\nHeavy vehicles trained a battle (side 0 / side 1):');
      matches.forEach((m, mi) => {
        const rs = results.filter(r => r.match === mi && r.heavy);
        if (!rs.length) return;
        const avg = (o: number) => (rs.reduce((a, r) => a + r.heavy![o], 0) / rs.length).toFixed(1);
        console.log(`  ${label(m.sides[0])} v ${label(m.sides[1])}: ${avg(0)} / ${avg(1)}`);
      });
    }
    for (const [mi, seeds] of stuck) console.log(`  unfinished, ${label(matches[mi].sides[0])} v ${label(matches[mi].sides[1])}: seeds ${seeds.join(', ')}`);
    // Pairings played both ways round: the first-named side's wins over both orientations.
    const seen = new Set<number>();
    const lines: string[] = [];
    matches.forEach((m, mi) => {
      if (seen.has(mi)) return;
      const mj = matches.findIndex(
        (o, j) => j !== mi && !seen.has(j) && label(o.sides[0]) === label(m.sides[1]) && label(o.sides[1]) === label(m.sides[0]),
      );
      if (mj < 0) return;
      seen.add(mi);
      seen.add(mj);
      const a = row(mi);
      const b = row(mj);
      const wins = a.w0 + b.w1;
      const games = a.rs.length + b.rs.length;
      const rate = wins / games;
      const half = 1.96 * Math.sqrt((rate * (1 - rate)) / games);
      const lo = Math.max(0, rate - half);
      const hi = Math.min(1, rate + half);
      lines.push(
        `${label(m.sides[0])} beats ${label(m.sides[1])} in ${wins} of ${games} (${((100 * wins) / games).toFixed(1)}%, ` +
          `95% interval ${(100 * lo).toFixed(0)}-${(100 * hi).toFixed(0)}%), both ways round`,
      );
    });
    if (lines.length) {
      console.log('');
      for (const l of lines) console.log(l);
    }
    const out = arg('--out', '');
    if (out) writeFileSync(out, results.map(r => JSON.stringify({ ...r, sides: matches[r.match].sides })).join('\n') + '\n');
    console.log(`\n${results.length} battles in ${((Date.now() - started) / 1000).toFixed(0)}s`);
  }, err => {
    for (const c of children) c.kill();
    console.error(err);
    process.exit(1);
  });
}
