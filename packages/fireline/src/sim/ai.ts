import { aiDefuse, aiDefuseTraps, aiDodgePaint, aiHijackDodge, aiSnatchCounter } from './commandos';
import { aiRebuild } from './bridges';
import { doctrinePlan } from './aiDoctrine';
import { grandHasPrey, grandTradePlan, grandWaveHeld, grandWaveTarget } from './aiGrand';
import { CHAIN_BUILDINGS } from './chains';
import { cityWithRoom, grandOn, isDistrict } from './cities';
import { creepFocus, navalPlan, navalSpot } from './aiNaval';
import { carrierPlan, ferryPlan } from './aiFerry';
import { isShip } from './naval';
import { isAir } from './air';
import { canQueue, doAttack, doCancel, doHarvest, doMove, doPlace, doQueue, doRally, doRepair, doSell, goodsFor, placementProblem } from './commands';
import { buildingCentre, dist, distToBuilding, doorTile, dockTile, frontDir, nearestPassable, occupancy, onMap, passable, laneRow, tileAt } from './grid';
import { airPlan, airStructures, vehiclePrice } from './aiAir';
import { engineeringPlan, expansionSpot } from './aiEngineering';
import { doPower, powerProblem } from './mission';
import { next } from './rng';
import { EXTRA_LINE_RESERVE, SURPLUS_BARRACKS, SURPLUS_FACTORIES, extraLine, reserveRadius, scaledFor, sharpOn, sharpPlan, stageDistance, surplusOn, veteranPlay } from './aiScale';
import {
  BARRAGE_DAMAGE,
  BUILDINGS,
  CRUISE_DAMAGE,
  DAMAGE_VS,
  MISSILE_DAMAGE,
  PACED_HOLD_ARMY,
  PACED_HOLD_RADIUS,
  PACED_ORE_FLOOR,
  POWERS,
  SELL_RETURN,
  UNITS,
  type BuildingKind,
  type Difficulty,
  type DifficultySpec,
  type Owner,
  type SupportPower,
  type UnitKind,
} from './rules';
import { costFor, countBuildings, difficultyFor, isStructure, lineCount, log, openingClock, oreLeft, pacedResearch, gridOf, producerFor, readyStructure, techAllowed, unlocked } from './state';
import { isAlly, isEnemy } from './sides';
import { alliedPlan, chooseEnemy, enemyLists } from './aiSides';
import type { AiMemory, AiMode, Building, GameState, Unit } from './types';
import { buildingSpec, buildingSpecOf, factionOf, unitSpec, unitSpecOf } from './specs';
// round5:D. Neutral sites and tier three (fireline-round5-design.md, workstream D).
import { sitesPlan } from './aiSites';
import { LATE_HEAVY, LATE_TECH, lateWant, lateGame, lateTechWaiting, tiersPlan } from './aiTiers';
import { MAX_QUARTERS, farmUrgent, depotSpot, depotToward, economyPlan, expansionTarget, fuelHunting, industryPlanFor, chainsPlanFor, unclaimedOre, wellFocus } from './aiEconomy';
import { hasGoods, industryOn } from './industry';
import { crewNeed, crewWanted, housed, territoryOn } from './territory';
import { CREW, hardPlay } from './rules';
import { isProducer, linkedHubs, servedBy, serveRangeOf, supplyOn } from './supply';
// round6:B. Heroes in free play (fireline-round6-design.md, workstream B).
import { heroesNeedTechCentre, heroKeptBack, heroPlan } from './aiHeroes';
// round6:C. Generals (fireline-round6-design.md, workstream C).
import { generalLeads, generalPlan } from './aiGenerals';
// round7:fortification. The Fortification line: structures' full health and Point Defence's place.
import { structureMaxHp } from './fortify';
import { pointDefenceFocus } from './aiFortification';
import { interceptable } from './fortification';
// round7:structures begin.
import { strategicExtra, strategicFocus, strategicPlanFor, structuresPlan } from './aiStructures';
// Round 10: Infantry Command's commander (fireline-round10-infantry.md section 3).
import { clearGarrisons, holdGround, infantryAiOn, infantryBrake, infantryPick, infantryStructures, medicsWait, picketKeepers, picketSpot, skyGuard, useRangers } from './aiInfantry';
// Round 11: the computer and Armour Command (fireline-round11-vehicles.md section 3).
import { armourAiOn, armourField, armourMix, armourStructures, busyLine, flakGate, wantPioneer } from './aiArmour';
import { apparentHp, apparentKind, apparentSpecOf } from './structures';
// round7:structures end.
// round7:adaptive begin. The adaptive commander (fireline-round7-adaptive.md): every hook returns its input unchanged when off.
import { openingGuard, openingOf, roadKind, roadPoint, roadSide } from './aiOpening';
import { WAVE_PATIENCE, armourThreat, bracing, counterPunch, holdWave, outmatched, sampleFoe, teamArmyValue } from './aiStrength';
import { mapScale } from './aiScale';
import { hitsAir, hitsGround } from './rules';
import { upkeepAllows } from './upkeep';
import { holdOn } from './victory';
import { arsenalOf, siteCentre } from './sites';
// Commander characters (2026-11-28; characters.ts): every hook returns its input unchanged when off.
import { characterMix, characterNews, characterSpec, characterTactics } from './characters';
import { planMix, planSpec, planStep, planTactics, planTarget } from './aiPlans';
// Battlefield events (2026-11-28; events.ts): the commander's party for a crate or the beacon.
import { eventsPlan } from './aiEvents';
/** Round 9: tiles from the yard within which enemy ground troops count toward holding a wave at home. */
const THREAT_REACH = 18;
/** Hold victory: how much nearer, in tiles, an enemy-held site counts as a wave's target. */
const HOLD_SITE_BONUS = 12;
import { adaptAfter, adaptGreed, adaptInterval, adaptMix, adaptSiegeHold, adaptObserve, adaptShare, adaptStage, adaptTarget, adaptWaveSize, adaptiveOn, TIMING_JITTER } from './aiAdapt';
// round7:adaptive end.

/**
 * The computer commander. It plays by the same rules and the same orders as the player: it pays
 * for everything, places structures through the same placement check, and its units fight with
 * the same code. Two things differ, both stated in the lobby: it sees the whole map, and on Hard
 * its refineries pay a quarter more.
 *
 * Runs every `period` ticks (Easy is slowest to react). Everything it remembers lives in
 * `s.ai[owner]`, so a replay makes the same decisions. Its arrays are only ever replaced, never
 * changed in place, because `cloneState` copies the memory shallowly.
 *
 * Each decision, in order:
 *  1. Economy first: no refinery or no hauler outranks everything, with queued units cancelled
 *     and spare structures sold to pay for it if need be. A generator goes up before power would
 *     run short, not after.
 *  2. Damaged structures are repaired while credits allow.
 *  3. Units, in a mix that answers what the opponent is fielding.
 *  4. The army: badly hurt units pull back, the base and the haulers are defended, buggies raid
 *     the opponent's haulers (Normal and Hard), and attack waves gather at a staging point, go
 *     in together, regroup when strung out, pick off haulers, artillery and turrets first, and
 *     fall back when broken.
 *
 * In a skirmish on advanced tech (techAllowed: never in a mission, never on standard tech, where
 * all of this is skipped and the commander plays exactly as before) it also:
 *  - builds through the Tech Centre, a Repair Bay, Rocket Turrets, a short sandbag screen in front
 *    of its forward turrets (Normal and Hard, and only where it leaves every route open), and on
 *    Hard a Strike Command;
 *  - trains grenadiers, medics, flame tanks, missile carriers and Bastions, weighted against what
 *    the opponent fields;
 *  - sends hurt vehicles to its Repair Bay, keeps medics with the wave's infantry, and pulls its
 *    units out from under an incoming missile;
 *  - calls its support powers: a recon sweep as a wave sets off, the barrage on the densest knot of
 *    defences or troops it can find, the missile on the opponent's most valuable ground.
 */

/** How each difficulty fights, beyond the numbers in rules.ts that the lobby describes. */
interface Tactics {
  /** Haulers wanted beyond one per refinery (at most four in all). */
  extraHaulers: number;
  /** Buggies in a hauler raid; 0 for none. */
  raidSize: number;
  firstRaid: number;
  raidInterval: number;
  /** Units under this share of health, outside a wave, pull back home. 0 for never. */
  retreatBelow: number;
  /** Structures under this share of health are repaired. */
  repairBelow: number;
  /** Credits kept back before paying for repairs. */
  repairReserve: number;
  /** Explicit attack orders on haulers, artillery and turrets in reach. */
  focus: boolean;
  /** Wave pulls together when strung out. */
  regroup: boolean;
  /** Unit mix follows what the opponent fields. */
  counter: boolean;
  /** Share of a wave that must reach the staging point before it sets off. */
  gatherShare: number;
  // ---- Advanced tech only ----
  /** Rocket Turrets wanted. */
  rocketTurrets: number;
  /** Sandbag walls in the screen in front of the forward turrets. */
  walls: number;
  /** Builds a Strike Command. */
  strike: boolean;
  /** Refineries wanted once the Tech Centre stands (more income for the heavy units). */
  lateRefineries: number;
  /** Aims its barrage and missile at the best target in sight; otherwise at the nearest structure. */
  aimPowers: boolean;
  /** Smallest value (credits' worth of the opponent's things) the barrage is spent on. */
  barrageWorth: number;
  /** Moves its units out from under an enemy missile. */
  dodge: boolean;
  /** Vehicles under this share of health go to the Repair Bay (0 for never). */
  bayBelow: number;
  // ---- Round 9 (fireline-round9-air.md 3.2): sharper play, in a skirmish only (tacticsFor, never a
  // mission or a War for the Planet battle). The values below for Easy are the play before round 9.
  /** After the first wave, a wave goes as soon as the reserve reaches its size, clock or no clock. */
  earlyWave: boolean;
  /** Reinforcements this many strong stream to the wave in the field without waiting for the clock (0: never). */
  stream: number;
  /** Share of WAVE_PATIENCE an outmatched or bracing wave is held for. */
  patience: number;
  /** Enemy ground troops near the yard (credits' worth) that hold a wave at home; fewer are left to the
   *  defenders, so a lone scout no longer cancels it (0: any armed enemy, as before). */
  threatWorth: number;
  /** Credits in hand before a production line beyond the first is filled (EXTRA_LINE_RESERVE before). */
  lineReserve: number;
  /** Most haulers wanted (four before). */
  haulerCap: number;
}

const TACTICS: Record<Difficulty, Tactics> = {
  easy: {
    extraHaulers: 0,
    raidSize: 0,
    firstRaid: 0,
    raidInterval: 0,
    retreatBelow: 0,
    repairBelow: 0.4,
    repairReserve: 900,
    focus: false,
    regroup: false,
    counter: false,
    gatherShare: 0.6,
    rocketTurrets: 0,
    walls: 0,
    strike: false,
    lateRefineries: 1,
    aimPowers: false,
    barrageWorth: 0,
    dodge: false,
    bayBelow: 0,
    earlyWave: false,
    stream: 0,
    patience: 1,
    threatWorth: 0,
    lineReserve: EXTRA_LINE_RESERVE,
    haulerCap: 4,
  },
  normal: {
    extraHaulers: 1,
    raidSize: 2,
    firstRaid: 4200,
    raidInterval: 2400,
    retreatBelow: 0.3,
    repairBelow: 0.6,
    repairReserve: 600,
    focus: true,
    regroup: true,
    counter: true,
    gatherShare: 0.75,
    rocketTurrets: 1,
    walls: 3,
    strike: false,
    lateRefineries: 3,
    aimPowers: true,
    barrageWorth: 1500,
    dodge: true,
    bayBelow: 0.4,
    earlyWave: true,
    stream: 5,
    patience: 1,
    threatWorth: 700,
    lineReserve: EXTRA_LINE_RESERVE,
    haulerCap: 4,
  },
  hard: {
    extraHaulers: 2,
    raidSize: 3,
    firstRaid: 3000,
    raidInterval: 1800,
    retreatBelow: 0.3,
    repairBelow: 0.7,
    repairReserve: 400,
    focus: true,
    regroup: true,
    counter: true,
    gatherShare: 0.8,
    rocketTurrets: 1,
    walls: 3,
    strike: true,
    lateRefineries: 3,
    aimPowers: true,
    barrageWorth: 1200,
    dodge: true,
    bayBelow: 0.5,
    earlyWave: true,
    stream: 4,
    patience: 0.5,
    threatWorth: 1200,
    lineReserve: 400,
    haulerCap: 6,
  },
  // Round 9 (fireline-round9-air.md 3.4): Hard's sharpened play with every hold and patience cut further.
  brutal: {
    extraHaulers: 3,
    raidSize: 4,
    firstRaid: 2400,
    raidInterval: 1500,
    retreatBelow: 0.4,
    repairBelow: 0.8,
    repairReserve: 200,
    focus: true,
    regroup: true,
    counter: true,
    gatherShare: 0.75,
    rocketTurrets: 1,
    walls: 2,
    strike: true,
    lateRefineries: 4,
    aimPowers: true,
    barrageWorth: 900,
    dodge: true,
    bayBelow: 0.6,
    earlyWave: true,
    stream: 3,
    patience: 0.25,
    threatWorth: 1800,
    lineReserve: 200,
    haulerCap: 8,
  },
};

/** The play before round 9: what every mission and War for the Planet battle keeps (see tacticsFor). */
const BEFORE_ROUND9: Partial<Tactics> = { earlyWave: false, stream: 0, patience: 1, threatWorth: 0, lineReserve: EXTRA_LINE_RESERVE, haulerCap: 4 };
const HARD_BEFORE_ROUND9: Partial<Tactics> = { rocketTurrets: 2, walls: 5 };

/**
 * A difficulty's tactics for this battle. Round 9's sharper play (fireline-round9-air.md 3.2) is for
 * skirmishes only: a campaign mission's commander and a War for the Planet battle play as before.
 */
function tacticsFor(s: GameState, diff: Difficulty, owner?: Owner): Tactics {
  // The fortified-road test side (aiOpening.ts, harness only) keeps Hard's earlier defences: it is a scripted turtle.
  // 2026-12-08: the veteran commander (Colonel and Marshal, aiScale.ts veteranPlay) fights with Brutal's
  // tactics: its hauler raids, its larger economy, its shorter patience and quicker reinforcements.
  const play = sharpOn(s) && owner !== undefined && diff === 'hard' && veteranPlay(s, owner, diff) ? 'brutal' : diff;
  if (sharpOn(s)) return owner !== undefined && hardPlay(diff) && roadSide(owner) ? { ...TACTICS[play], ...HARD_BEFORE_ROUND9 } : TACTICS[play];
  return { ...TACTICS[diff], ...BEFORE_ROUND9, ...(hardPlay(diff) ? HARD_BEFORE_ROUND9 : {}) };
}

export type AiFn = (s: GameState, owner: Owner) => void;

/**
 * Test hook for scripts/ai-ladder.ts only: play one side with a different commander (the frozen
 * first-build AI), to measure this one against it. Nothing in the game calls it, and with no
 * hook set (the default) both sides run the commander below.
 */
const hooks: (AiFn | null)[] = [null, null, null, null];
export function setAutopilotAi(fn: AiFn | null, owner: Owner = 0): void {
  hooks[owner] = fn;
}

/** The difficulty a side plays at: side 0 only plays at all in the harness (autopilot). */
export function aiDifficulty(s: GameState, owner: Owner): Difficulty {
  return owner === 0 && s.autopilotDifficulty ? s.autopilotDifficulty : s.difficulty;
}

import { aceAi } from './ace';

export function runAi(s: GameState, owner: Owner): void {
  // A passive mission enemy makes no decisions at all: its outpost and scripted units still fight
  // whatever comes in range, through the engine's own targeting.
  if (missionMode(s, owner) === 'passive') return;
  const hook = hooks[owner];
  // The fortified-road test side (aiOpening.ts, harness only): a ready turret goes on its road.
  const ready = openingOf(owner) ? readyStructure(s, owner) : null;
  if (roadKind(owner, ready)) {
    const spot = findSpotNear(s, owner, ready!, roadPoint(s, owner));
    if (spot) doPlace(s, owner, ready!, spot.x, spot.y);
  }
  if (hook) hook(s, owner);
  else {
    commander(s, owner);
    // The Ace's kill marks (ace.ts): its own Ace painted for an attack, its units on an enemy Ace they know. A no-op without an Ace.
    aceAi(s, owner);
    // The Commando's charges (commandos.ts, C1): a soldier sent to defuse one it has seen. A no-op without charges.
    aiDefuse(s, owner);
    // heroes:E4. A blown bridge near home: its Engineer or Pioneers rebuild it (bridges.ts). A no-op until one is blown.
    aiRebuild(s, owner);
    // heroes:C3. A painted target it sees: out from under it, and fire on the Commando. A no-op without a beam.
    aiDodgePaint(s, owner);
    // heroes:C4. A vehicle of its own being taken: it drives off (a moving vehicle is safe). A no-op otherwise.
    aiHijackDodge(s, owner);
    // heroes:C5. A tripwire it has seen: the nearest soldier defuses it. A no-op without one.
    aiDefuseTraps(s, owner);
    // heroes:C6. Its General or hero being carried off: everything armed near goes for the Commando. A no-op otherwise.
    aiSnatchCounter(s, owner);
  }
  // The scripted-opening test (aiOpening.ts, harness only): a side on a fixed opening keeps to it.
  openingGuard(s, owner);
}

interface Pt {
  x: number;
  y: number;
}

/** How the computer behaves on this side: a mission's mode for every computer side, 'normal' otherwise. */
export function missionMode(s: GameState, owner: Owner): AiMode {
  // A planet battle (fireline-planet-design.md, section 14.4) gives each seat its own behaviour.
  return s.mission ? (owner !== 0 ? s.mission.ai : 'normal') : s.planet ? (s.planet.ai[owner] ?? 'normal') : 'normal';
}

/**
 * The difficulty's numbers, adjusted for a mission mode. Raid: small waves twice as often. The
 * other modes use the numbers as they are; defend is handled by never letting a wave or raid fall due.
 */
function tuned(d: DifficultySpec, mode: AiMode): DifficultySpec {
  if (mode !== 'raid') return d;
  return {
    ...d,
    firstAttack: Math.round(d.firstAttack / 2),
    attackInterval: Math.round(d.attackInterval / 2),
    firstWave: 3,
    waveGrowth: 1,
    waveCap: Math.min(6, d.waveCap),
  };
}

// round6:D. Formations and squads: the waves' formation moves (fireline-round6-design.md).
import { doFormationMove } from './commands';

/** Territory: most Watchtowers built to make room, and the kinds no Watchtower makes room for. */
const ROOM_TOWERS = 4;
/** 2026-12-12: how long a structure that found no spot is held out of the plan (three minutes). */
const NO_SPOT_TICKS = 1800;
const NOT_FOR_ROOM: BuildingKind[] = ['watchtower', 'wall', 'shipyard', 'fuelwell', 'depot'];

function commander(s: GameState, owner: Owner): void {
  const diff = aiDifficulty(s, owner);
  const mode = missionMode(s, owner);
  // The game pace (round 6) scales the attack timing; a mission always reads 'quick'.
  // round5:B begin. Larger maps (fireline-round5-design.md): the numbers scaled for the map's size
  // (aiScale.ts); 'standard' maps unchanged.
  // Commander characters (characters.ts): the side's character adjusts the scaled numbers and its tactics.
  // Round 9: Hard's plan in a skirmish (aiScale.ts sharpPlan): two refineries more, fewer turrets.
  // 2026-12-12: the long-game plan taken up, reviewed and changed (aiPlans.ts; nothing with plans off).
  planStep(s, owner);
  const d = planSpec(s, owner, sharpPlan(s, diff, characterSpec(s, owner, scaledFor(s, tuned(difficultyFor(s, diff, owner), mode))), roadSide(owner)));
  // round5:B end.
  const t = planTactics(s, owner, characterTactics(s, owner, tacticsFor(s, diff, owner)));
  const mem = s.ai[owner];
  normalise(mem);
  // round7:adaptive begin. A look round and the plan reconsidered, every few seconds (aiAdapt.ts).
  adaptObserve(s, owner);
  // round7:adaptive end.
  // Defend: build, repair and fight off attackers, but never send a wave or a raid. Pushed back at
  // every decision, so nothing can fall due in between.
  if (mode === 'defend') {
    mem.nextAttack = Math.max(mem.nextAttack, s.tick + 100000);
    mem.nextRaid = Math.max(mem.nextRaid, s.tick + 100000);
  }
  // Raid: the first wave comes at the raid timing, not the skirmish one the memory started with.
  if (mode === 'raid' && mem.wave === 0) mem.nextAttack = Math.min(mem.nextAttack, d.firstAttack);
  // The advanced tech: a skirmish set up with it. Never a mission, never standard tech, where none
  // of the advanced play below runs and the commander plays exactly as it always has.
  const adv = !s.mission && techAllowed(s, owner, 'techcentre');
  const mine = s.buildings.filter(b => b.owner === owner);
  if (!mine.length) return;
  // Walls are not structures: never the anchor, never a wave's target.
  const anchor = mine.find(b => b.kind === 'hq') ?? mine.find(isStructure) ?? mine[0];
  const home = buildingCentre(anchor);
  // Everything on another team is the enemy. With several enemies the lists hold all of them and
  // the first enemy Command Yard stands for "their base".
  // round4:B begin. Choosing among several enemies (fireline-round4-design.md, workstream B) replaces
  // the lines from here to "round4:B end", keeping the names enemy, enemyHome, units and foes.
  // With several enemies, `enemy` and `enemyHome` are the chosen enemy's (chooseEnemy, aiSides.ts);
  // `foes` is every enemy's units, so defence still answers anyone. One enemy: as before.
  const aimedAt = chooseEnemy(s, owner);
  const { enemy, enemyHome } = enemyLists(s, owner, aimedAt);
  const units = s.units.filter(u => u.owner === owner);
  const foes = s.units.filter(u => isEnemy(s, owner, u.owner));
  // round4:B end.
  const p = s.players[owner];
  const vq = p.queues.vehicle;
  const iq = p.queues.infantry;

  // 1. Economy and structures.
  const haulers = units.filter(u => u.kind === 'hauler');
  const refineries = countBuildings(s, owner, 'refinery');
  const noRefinery = refineries === 0;
  const noHauler = haulers.length === 0 && !vq.some(q => q.kind === 'hauler');
  const canBuildHauler = unlocked(s, owner, 'hauler');
  // 2026-11-29: never a crisis on a mined-out map (advanced tech): a refinery there earns nothing, and
  // saving for one cancelled and requeued a Grenadier for forty minutes (drive-structures r7-b).
  const minedOut = adv && oreLeft(s) <= 0;
  const crisis = !minedOut && (noRefinery || (noHauler && !p.queues.building.some(q => q.kind === 'refinery')));

  let saving = false;
  const ready = readyStructure(s, owner);
  if (ready) {
    const spot = ready === 'wall' ? wallSpot(s, owner, home, enemyHome) : (expansionSpot(s, owner, ready, enemyHome) ?? findSpot(s, owner, ready, home, enemyHome) ?? widerSpot(s, owner, ready, home, enemyHome));
    if (spot) doPlace(s, owner, ready, spot.x, spot.y);
    else {
      doCancel(s, owner, 'building', ready);
      // 2026-12-12: and held out of the plan for a while. The plan is one line, so a structure that
      // can never stand (a Depot or Watchtower with no legal spot toward its field) was bought,
      // cancelled and bought again for the rest of the battle, and nothing behind it was ever built:
      // a commander held 54,000 credits at minute 28 with no Foundry and one Refinery. Under industry
      // only, where its fields and borders make such a structure: every other battle plays as before
      // (drive-size.ts holds them to the build before round 6).
      if (industryOn(s)) mem.noSpot = { ...mem.noSpot, [ready]: s.tick + NO_SPOT_TICKS };
    }
  } else if (p.queues.building.length === 0 && mine.some(b => b.kind === 'hq' || b.kind === 'fieldyard') && !(adv && pacedResearch(s) && oreLeft(s) <= 0)) {
    // (Paced research, round 6: on a mined-out map no new structure is bought. Credits that can
    // never be earned again go on units for the last push, not on a structure lost late.)
    // Only with a Command Yard: a mission outpost has none, and a structure it queued could never
    // be built, leaving its credits stuck in the queue.
    let want = nextStructure(s, owner, d, noHauler && !canBuildHauler, adv ? diff : null);
    // 2026-11-29: and no refinery bought there at all (the credits go on units for the last push).
    if (want === 'refinery' && minedOut) want = null;
    // With the advanced tech, the costly extras wait until the army at home is up to the next
    // wave's size and to the opponent's army: until then the credits go on units, and the extra
    // is bought out of the surplus.
    let held = false;
    if (want && adv && isExtra(s, owner, want, d)) {
      const armed = units.filter(u => unitSpecOf(s, u).weapon).length;
      const foeArmy = s.units.filter(u => isEnemy(s, owner, u.owner) && unitSpecOf(s, u).weapon).length;
      // 2026-11-25: and, at a paced game size, while outmatched by value (aiStrength.ts).
      // 2026-12-07: in the late game (aiTiers.ts lateGame) the next wave's size only, as the tier plan
      // reads it: a seat a third the size of its opponent held its Repair Bay from minute 19 to 33, and
      // the Armour Works after it in the plan, so it never fielded a heavy vehicle.
      const late = lateGame(s, owner);
      if (armed < Math.max(Math.min(d.waveCap, d.firstWave + mem.wave * d.waveGrowth), late ? 0 : foeArmy * 0.9) || (!late && pacedResearch(s) && outmatched(s, owner))) {
        held = true;
        // 2026-12-12: with industry, the plan goes on past a held extra to the next structure that is
        // none. Industry puts a Watchtower or Depot toward a field (an extra) early in the plan, ahead
        // of the Foundry and the second Refinery, and a commander whose army never reached the wave's
        // size held it for good: no Foundry, one Refinery and 53,000 credits at minute 28. Without
        // industry the extras come after the essentials, and nothing changes.
        want = industryOn(s) ? nextStructure(s, owner, d, noHauler && !canBuildHauler, adv ? diff : null, k => isExtra(s, owner, k, d)) : null;
      }
    }
    // Once the turrets stand (the plan done, or only an extra left), a sandbag screen in front of
    // them, a wall at a time, only where one fits without closing a route, and tried every few
    // seconds rather than every decision.
    if ((!want || held) && adv && t.walls && !crisis && p.credits > 500 && s.tick % 240 < d.period) {
      if (countBuildings(s, owner, 'wall') < t.walls && countBuildings(s, owner, 'turret') >= d.turrets && wallSpot(s, owner, home, enemyHome))
        want = 'wall';
    }
    // Territory and workforce: no room inside the borders for it, so a Watchtower to push them out first.
    // Only for a structure the borders are what limit (a Naval Yard needs a shore, a Fuel Well a field,
    // a Depot a link), and at most ROOM_TOWERS standing: uncapped, a commander whose Naval Yard could
    // find no shore built thirteen (fireline-design.md).
    if (
      want &&
      territoryOn(s) &&
      !NOT_FOR_ROOM.includes(want) &&
      countBuildings(s, owner, 'watchtower') < ROOM_TOWERS &&
      unlocked(s, owner, 'watchtower') &&
      !((mem.noSpot?.watchtower ?? -1) > s.tick) &&
      !findSpot(s, owner, want, home, enemyHome)
    )
      want = 'watchtower';
    if (want) {
      if (canQueue(s, owner, 'building', want)) doQueue(s, owner, 'building', want);
      else if (unlocked(s, owner, want)) {
        saving = true;
        if (crisis && (want === 'refinery' || want === 'power')) raiseFunds(s, owner, buildingSpec(s, owner, want).cost);
      }
    }
  }

  // Haulers beyond one per refinery: a refinery unloads far faster than one hauler can fill.
  const wantHaulers = Math.min(t.haulerCap, refineries + t.extraHaulers);
  if (haulers.length < wantHaulers && !vq.some(q => q.kind === 'hauler') && canBuildHauler) {
    if (canQueue(s, owner, 'vehicle', 'hauler')) doQueue(s, owner, 'vehicle', 'hauler');
    else if (haulers.length === 0) {
      // No hauler at all: nothing else matters until one is on its way.
      saving = true;
      raiseFunds(s, owner, vehiclePrice(s, owner, 'hauler'));
    }
  }

  // Broke: no hauler, none queued, no refinery on the way and not enough to buy one.
  // With the advanced tech, also broke when the map's ore is all gone: no income can come, so
  // waiting only lets the army waste away (and the extras are sold off below for one last push).
  const dry = adv && oreLeft(s) <= 0;
  const broke =
    (dry && p.credits < 1000) ||
    (!s.units.some(u => u.owner === owner && u.kind === 'hauler') &&
      !vq.some(q => q.kind === 'hauler') &&
      !p.queues.building.some(q => q.kind === 'refinery') &&
      p.credits < vehiclePrice(s, owner, 'hauler'));
  if (dry && p.credits < 300 && !p.queues.building.length && standingProducer(s, owner)) {
    // Paced research (round 6): the defences go too, so two sides that have spent everything on a
    // mined-out map still find the credits for a last push, and the battle ends.
    const sell: BuildingKind[] = pacedResearch(s)
      ? ['strikecommand', 'repairbay', 'techcentre', 'uplink', 'wall', 'researchlab', 'rocketturret', 'turret']
      : ['strikecommand', 'repairbay', 'techcentre', 'uplink', 'wall'];
    const extra = sell
      .map(k => s.buildings.find(b => b.owner === owner && b.kind === k))
      .find(b => !!b);
    if (extra) doSell(s, owner, extra.id);
  }

  // 2. Repairs, most important structures first, two at a time, while credits allow.
  const repairOrder: BuildingKind[] = [
    'hq',
    'refinery',
    'factory',
    'turret',
    'rocketturret',
    'power',
    'techcentre',
    'strikecommand',
    'barracks',
    'repairbay',
    'uplink',
  ];
  // raiseFunds may have sold one. Walls are never repaired: a new one costs less.
  const standing = s.buildings.filter(b => b.owner === owner && isStructure(b));
  let repairing = standing.filter(b => b.repairing).length;
  if ((saving || crisis) && repairing) {
    for (const b of standing) if (b.repairing) doRepair(s, b.id);
    repairing = 0;
  } else {
    const hurt = standing
      .filter(b => !b.repairing && b.hp < /* round7:fortification */ structureMaxHp(s, b) * t.repairBelow && repairOrder.includes(b.kind))
      .sort((a, b) => repairOrder.indexOf(a.kind) - repairOrder.indexOf(b.kind) || a.id - b.id);
    for (const b of hurt) {
      if (repairing >= 2 || p.credits < t.repairReserve) break;
      doRepair(s, b.id);
      repairing++;
    }
  }

  // 3. Units. A defending mission enemy only replaces losses up to the garrison it started with: with
  // a refinery and no cap, the outpost in Demolition trained a rifleman every five seconds and had
  // over fifty by the time the Commando arrived.
  if (mode === 'defend') {
    const armed = units.filter(u => unitSpecOf(s, u).weapon && !u.hero).length;
    if (mem.garrison === undefined) mem.garrison = armed;
    if (armed >= mem.garrison) saving = true;
  }
  const foeArmed = foes.filter(u => unitSpecOf(s, u).weapon);
  // 2026-11-25: at a paced game size the read is by value, in infantry-equivalents (a rifleman's price),
  // not by head: six rocketeers and nine tanks read as infantry-heavy by head, and the commander kept
  // training grenadiers into a tank column (aiStrength.ts). Every other game reads by head, as before.
  const byValue = pacedResearch(s);
  const weigh = (list: Unit[]) => (byValue ? list.reduce((a, u) => a + UNITS[u.kind].cost, 0) / UNITS.rifleman.cost : list.length);
  const foeInfantry = weigh(foeArmed.filter(u => unitSpecOf(s, u).armor === 'infantry'));
  const foeArmour = weigh(foeArmed) - foeInfantry;
  const foeTurrets = enemy.filter(b => b.kind === 'turret' || b.kind === 'rocketturret').length;
  const raidBuggies = units.filter(u => u.kind === 'buggy').length;
  // Paced research (round 6): short of the next research, with an army at home and no enemy near
  // it, the unit purchases below wait so the credits build up. Since the merge with main's naval
  // war the army is the land army (ships do not count) and ship purchases wait too (navalPlan):
  // on a Coast map at the Standard pace the commander otherwise kept buying ships while its land
  // army wasted away (drive-size.ts, the starvation guard).
  let pacedHold = false;
  // Round 9: and unpaced research on Normal and Hard in a skirmish (aiAir.ts saveResearch), which sets researchFor likewise.
  if (adv && (pacedResearch(s) || sharpOn(s)) && mem.researchFor && p.credits < mem.researchFor) {
    const armedHome = units.filter(u => unitSpecOf(s, u).weapon && u.kind !== 'hauler' && !isShip(u)).length;
    const threat = foes.some(u => unitSpecOf(s, u).weapon && dist(u.x, u.y, home.x, home.y) < PACED_HOLD_RADIUS);
    // 2026-11-25: and never while outmatched in the field (aiStrength.ts): the army comes first.
    // The fortified-road test side (aiOpening.ts) holds its army at home on purpose, so never banks.
    pacedHold = armedHome >= PACED_HOLD_ARMY && !threat && !outmatched(s, owner) && !roadSide(owner);
  }
  if (pacedHold) saving = true;
  // 2026-11-29: the late game (aiTiers.ts lateGame): a tier structure under way is paid for before
  // more line units, unless the enemy is at the gates. Measured: the Prototype Works otherwise stood
  // in the queue for six minutes while every credit went on tanks, and tier four never came.
  // 2026-12-07: and a tier structure the plan is ready to raise but cannot yet pay for (lateTechWaiting).
  if (adv && !saving && lateGame(s, owner) && (p.queues.building.some(q => LATE_TECH.includes(q.kind as BuildingKind)) || lateTechWaiting(s, owner))) {
    const threat = foes.some(u => unitSpecOf(s, u).weapon && dist(u.x, u.y, home.x, home.y) < PACED_HOLD_RADIUS);
    if (!threat) saving = true;
  }
  // Round 10 and 11 follow-up (aiTiers.ts lateWant): with Infantry or Armour Command, the next tier
  // structure is saved for before it can be queued, unless the enemy is at the gates.
  if (adv && !saving && (infantryAiOn(s) || armourAiOn(s)) && p.queues.building.length === 0 && lateWant(s, owner)) {
    const threat = foes.some(u => unitSpecOf(s, u).weapon && dist(u.x, u.y, home.x, home.y) < PACED_HOLD_RADIUS);
    if (!threat) saving = true;
  }
  // The Island map (fireline-maps-island-expanse.md): its Arsenal is taken only from the sea, so with a
  // factory and a refinery up, no Naval Yard yet and an army at home, the commander banks for the yard
  // (aiNaval.ts) before more troops, unless the enemy is at the gates. No other map has an Arsenal.
  if (adv && !saving && arsenalOf(s) && techAllowed(s, owner, 'shipyard') && s.ai[owner].navalShore && countBuildings(s, owner, 'factory') > 0 && countBuildings(s, owner, 'refinery') > 0 && countBuildings(s, owner, 'shipyard') === 0) {
    const armedHome = units.filter(u => unitSpecOf(s, u).weapon && u.kind !== 'hauler' && !isShip(u)).length;
    const threat = foes.some(u => unitSpecOf(s, u).weapon && dist(u.x, u.y, home.x, home.y) < PACED_HOLD_RADIUS);
    if (armedHome >= 4 && !threat) saving = true;
  }
  // round6:A begin. Two armies (fireline-round6-design.md): A may change the unit choices from here
  // to "round6:A end" (and the lists in advancedUnits and nextStructure) by the side's army;
  // Meridian's choices stay exactly as they are.
  // Round 11: whether the commander is saving with its vehicle lines resting (for a structure, research
  // or a dear vehicle), so that the extra lines are kept busy at the end of the turn (busyLine below).
  let rested = saving;
  if (!saving && adv) {
    const nextRaid = mem.raidIds.length > 0 ? Infinity : Math.max(mem.nextRaid, t.firstRaid);
    rested = advancedUnits(s, owner, t, units, foeInfantry, foeArmour, foeTurrets, raidBuggies, nextRaid);
  } else if (!saving) {
    // Two, as with one Barracks; more (a line per Barracks) only from credits to spare.
    if (iq.length < 2 || (iq.length < lineCount(s, owner, 'infantry') + 1 && extraLine(s, p.credits, t.lineReserve))) {
      let riflemen = 0.6;
      if (t.counter && foeArmed.length >= 4) riflemen = foeInfantry > foeArmour * 1.5 ? 0.8 : foeArmour > foeInfantry * 1.5 ? 0.35 : 0.6;
      // round7:adaptive begin. The share answers what it has seen (aiAdapt.ts).
      riflemen = adaptShare(s, owner, 'rifleman', 'rocketeer', riflemen, 'infantry');
      // Commander characters: the side's taste (characters.ts); unchanged without one.
      {
        const plain: [UnitKind, number][] = [['rifleman', riflemen], ['rocketeer', 1 - riflemen]];
        const m = planMix(s, owner, characterMix(s, owner, plain));
        if (m !== plain) riflemen = m[0][1] / (m[0][1] + m[1][1]);
      }
      // round7:adaptive end.
      const kind: UnitKind = draw(s) < riflemen ? 'rifleman' : 'rocketeer';
      if (upkeepAllows(s, owner, kind) && canQueue(s, owner, 'infantry', kind)) doQueue(s, owner, 'infantry', kind);
    }
    if (vq.length < 1 || (vq.length < lineCount(s, owner, 'vehicle') && extraLine(s, p.credits, t.lineReserve))) {
      const roll = draw(s);
      let tank = 0.55;
      let buggy = 0.23;
      if (t.counter) {
        if (foeInfantry > foeArmour * 1.5 && foeArmed.length >= 4) buggy = 0.33;
        if (foeTurrets >= 3) {
          tank = 0.5;
          buggy = 0.15;
        }
      }
      // round7:adaptive begin. The weights answer what it has seen (aiAdapt.ts).
      if (adaptiveOn(s, owner)) [tank, buggy] = ((m: [UnitKind, number][]) => {
        const sum = m.reduce((a, [, w]) => a + w, 0);
        return [m[0][1] / sum, m[1][1] / sum];
      })(adaptMix(s, owner, [['tank', tank], ['buggy', buggy], ['artillery', 1 - tank - buggy]], 'vehicle').slice(0, 3));
      // Commander characters: the side's taste (characters.ts); unchanged without one.
      {
        const plain: [UnitKind, number][] = [['tank', tank], ['buggy', buggy], ['artillery', 1 - tank - buggy]];
        const m = planMix(s, owner, characterMix(s, owner, plain));
        if (m !== plain) {
          const sum = m.reduce((a, [, w]) => a + w, 0);
          [tank, buggy] = [m[0][1] / sum, m[1][1] / sum];
        }
      }
      // round7:adaptive end.
      let kind: UnitKind = roll < tank ? 'tank' : roll < tank + buggy ? 'buggy' : 'artillery';
      // Keep the raiding party up to strength once raids are due.
      if (t.raidSize && raidBuggies < t.raidSize && s.tick >= t.firstRaid - 900) kind = 'buggy';
      if (!unlocked(s, owner, kind)) kind = 'tank';
      if (upkeepAllows(s, owner, kind) && canQueue(s, owner, 'vehicle', kind)) doQueue(s, owner, 'vehicle', kind);
    }
  }
  // round6:A end.

  // round4:A. Air units, anti-air and research (fireline-round4-design.md, workstream A): one call
  // into aiAir.ts goes on the line below this comment, and nothing else in this function changes.
  airPlan(s, owner, home, enemy, foes);
  // The naval war: the navy, on a map with a sea both bases border (aiNaval.ts).
  navalPlan(s, owner, home, enemy, foes, pacedHold);
  // Island and Expanse, round two: with no way across on foot, the army is ferried (aiFerry.ts). A no-op on every other map.
  ferryPlan(s, owner, home, enemy, foes, aiDifficulty(s, owner), new Set([...mem.raidIds, ...(mem.siteParties ?? []).flatMap(q => q.ids)]));
  // Round two, the Island: an Aircraft Carrier that takes the strike aircraft within fuel reach of the far shore (aiFerry.ts).
  carrierPlan(s, owner, home, enemyHome, aiDifficulty(s, owner));

  // round5:C begin. Engineering vehicles (fireline-round5-design.md): one call into aiEngineering.ts
  // goes on the line below this comment, and nothing else in this function changes.
  engineeringPlan(s, owner, home, enemyHome, units, foes, aiDifficulty(s, owner));
  // Grand War: trade routes (aiGrand.ts). A no-op otherwise.
  grandTradePlan(s, owner);
  // round5:C end.
  // round5:D begin. Neutral sites and tier three (fireline-round5-design.md): one call into
  // aiSites.ts goes on the line below this comment, and nothing else in this function changes.
  sitesPlan(s, owner, home, enemyHome, units, foes);
  // round5:D end.
  // High tiers (2026-11-28; aiTiers.ts): tier three's additions, tiers four and five. A no-op without them.
  tiersPlan(s, owner, home, enemyHome, units, foes);
  // round6:B begin. Heroes in free play (fireline-round6-design.md): one call into aiHeroes.ts goes
  // on the line below this comment (recruiting and errands), and nothing else in this function changes.
  heroPlan(s, owner, home, enemy, units, foes);
  // round6:B end.
  // round6:C begin. Generals (fireline-round6-design.md): one call into aiGenerals.ts goes on the
  // line below this comment (recruiting, keeping with the wave, retreating), and nothing else here.
  generalPlan(s, owner, home, enemyHome, units);
  // round6:C end.
  // Industry (2026-11-21): a drained Fuel Well sold, so the plan can put one by another field. A no-op without industry.
  economyPlan(s, owner);
  // round7:structures begin. Upgrades, the Bunker's garrison and the Decoys' looks (aiStructures.ts).
  // Returns at once on Easy and with both toggles off.
  if (adv) structuresPlan(s, owner, diff, home, units, foes, new Set([...mem.waveIds, ...mem.raidIds]));
  // round7:structures end.

  // Round 11 (aiArmour.ts): while saving, the extra vehicle lines kept busy from 1500 credits. Last, after
  // every plan that takes back units not yet started to pay for something, so what it queues starts.
  // 2026-12-07: not while a late-game tier structure waits for its price (lateTechWaiting): from 1500
  // credits the lines took every credit, and the Battlefield Command (4000) never came.
  if (rested && adv && mode !== 'defend' && armourAiOn(s) && !lateTechWaiting(s, owner)) busyLine(s, owner, diff, kind => upkeepAllows(s, owner, kind));

  // Producers send new units to a staging point on the side facing the enemy.
  const stage = openGround(s, owner, toward(home, enemyHome, stageDistance(s)));
  for (const b of standing) {
    // Only a producer still standing: one sold or lost since `standing` was read (raiseFunds, the structures
    // plan) is gone from s.buildings (a Brutal ladder battle met one).
    if ((b.kind === 'barracks' || b.kind === 'factory') && !b.rally && s.buildings.some(x => x.id === b.id)) doRally(s, b.id, stage.x, stage.y);
  }

  // round7:adaptive begin. Where a wave gathers: the staging point, or on a flank a second one (aiAdapt.ts).
  const waveStage = adaptStage(s, owner, stage, home, enemyHome);
  // round7:adaptive end.

  // 4. The army.
  const alive = new Map(units.map(u => [u.id, u]));
  let waveIds = mem.waveIds.filter(id => alive.has(id));
  let raidIds = mem.raidIds.filter(id => alive.has(id));
  // Ships have their own plan (aiNaval.ts) and never join a wave, so never a wave's formation either.
  const army = units.filter(u => unitSpecOf(s, u).weapon && !keptBack(s, u) && !isShip(u));
  const inWave = new Set(waveIds);
  const inRaid = new Set(raidIds);
  const retreatTo = openGround(s, owner, toward(home, enemyHome, 4));
  // Advanced tech: hurt vehicles go to the Repair Bay instead, to the free tiles round it.
  const bay = adv && t.bayBelow > 0 ? nearestOwn(standing, 'repairbay', home.x, home.y) : null;
  const bayTiles = bay ? bayStands(s, bay) : [];
  const bayC = bay ? buildingCentre(bay) : null;
  const atBay = (x: number, y: number) => !!bay && distToBuilding(x, y, bay) < 2.5;
  const retreating = (u: Unit) =>
    u.order.type === 'move' && (dist(u.order.x, u.order.y, retreatTo.x, retreatTo.y) < 3 || (!!bayC && atBay(u.order.x, u.order.y)));
  const toBay = (u: Unit) => !!bayTiles.length && UNITS[u.kind].category === 'vehicle';
  const maxHp = (u: Unit) => u.maxHp ?? unitSpecOf(s, u).hp;

  // Badly hurt units outside a wave come home rather than die for nothing.
  if (t.retreatBelow > 0) {
    const back: number[] = [];
    const mend: Unit[] = [];
    for (const u of army) {
      if (toBay(u)) {
        // A vehicle outside a wave, or one in a wave that is out of the fight and nearly done for.
        const share = inWave.has(u.id) ? t.bayBelow * 0.5 : t.bayBelow;
        if (u.hp >= maxHp(u) * share || (inWave.has(u.id) && u.engage) || atBay(u.x, u.y) || retreating(u)) continue;
        mend.push(u);
        if (inRaid.has(u.id)) inRaid.delete(u.id);
        if (inWave.has(u.id)) inWave.delete(u.id);
        continue;
      }
      if (inWave.has(u.id) || u.hp >= unitSpecOf(s, u).hp * t.retreatBelow) continue;
      if (dist(u.x, u.y, home.x, home.y) < 9 || retreating(u)) continue;
      back.push(u.id);
      if (inRaid.has(u.id)) inRaid.delete(u.id);
    }
    if (back.length) doMove(s, owner, back, retreatTo.x, retreatTo.y, false);
    mend.forEach((u, i) => {
      const k = bayTiles[(u.id + i) % bayTiles.length];
      doMove(s, owner, [u.id], (k % s.mapW) + 0.5, ((k / s.mapW) | 0) + 0.5, false);
    });
    raidIds = raidIds.filter(id => inRaid.has(id));
    if (mend.length) waveIds = waveIds.filter(id => inWave.has(id));
  }

  // Advanced tech: get out from under an enemy missile while it is in the air.
  if (adv && t.dodge) dodgeMissiles(s, owner, units);

  // Battlefield events (aiEvents.ts): a party racing for a crate or holding a beacon is out of the
  // reserve, so no wave recruits it on its way. Nothing without events.
  const inEvent = new Set(eventsPlan(s, owner, army.filter(u => !retreating(u)), new Set([...inWave, ...inRaid]), home, foes, diff));
  const reserve = army.filter(u => !inWave.has(u.id) && !inRaid.has(u.id) && !inEvent.has(u.id) && !retreating(u));
  const free = (u: Unit) => u.order.type === 'idle' || (u.order.type === 'move' && dist(u.order.x, u.order.y, stage.x, stage.y) < 4);

  // Defend the base: a structure hit lately, or armed enemies close to the yard.
  let threat: Pt | null = s.tick - mem.hurtTick < 40 ? { x: mem.hurtX, y: mem.hurtY } : null;
  if (!threat) {
    let best = 15;
    for (const f of foeArmed) {
      const fd = dist(f.x, f.y, home.x, home.y);
      if (fd < best) {
        best = fd;
        threat = { x: f.x, y: f.y };
      }
    }
  }
  // Round 9 (fireline-round9-air.md 3.2): what holds a wave at home. Any threat did, so a lone scout
  // near the yard, or a single shot at a structure, cancelled the wave that was due. With
  // `threatWorth`, only enemy ground troops worth that much within reach of the yard do; anything less
  // is left to the defenders, which still answer every threat below.
  let held = !!threat;
  if (threat && t.threatWorth > 0) {
    let worth = 0;
    for (const f of foeArmed) if (!isAir(f) && dist(f.x, f.y, home.x, home.y) < THREAT_REACH) worth += UNITS[f.kind].cost;
    held = worth >= t.threatWorth;
  }
  // Round 10 and 11 follow-up (2026-12-06): with Infantry or Armour Command, a structure hit in the
  // enemy's half of the map (nearer its yard than ours) draws no defenders from home. A forward refinery
  // beside the enemy's assembly area came under fire, the whole home reserve marched to it, into the
  // massed enemy, and was lost before any wave was due (drive-hightiers, the held battle). Defenders
  // still answer anything in our own half, and every threat as before without the toggles.
  if (threat && (infantryAiOn(s) || armourAiOn(s)) && dist(threat.x, threat.y, enemyHome.x, enemyHome.y) < dist(threat.x, threat.y, home.x, home.y)) threat = null;
  if (threat) {
    const defenders = reserve.filter(u => free(u) && dist(u.x, u.y, home.x, home.y) < 22).map(u => u.id);
    // A wave still gathering at home turns round to help.
    if (mem.wavePhase === 1) for (const id of waveIds) if (alive.get(id)!.order.type !== 'attack') defenders.push(id);
    if (defenders.length) doMove(s, owner, defenders, threat.x, threat.y, true);
  }

  // Defend the haulers: nearby reserves answer anything armed close to one, and a badly hurt
  // hauler runs for its refinery.
  if (t.retreatBelow > 0) {
    for (const h of haulers) {
      const near = foeArmed.find(f => dist(f.x, f.y, h.x, h.y) < 5);
      if (!near) continue;
      const helpers = reserve
        .filter(u => free(u) && dist(u.x, u.y, h.x, h.y) < 16)
        .slice(0, 4)
        .map(u => u.id);
      if (helpers.length) doMove(s, owner, helpers, near.x, near.y, true);
      if (h.hp < unitSpec(s, owner, 'hauler').hp * 0.5 && h.order.type === 'harvest' && h.order.phase !== 'return' && h.order.phase !== 'unload') {
        const ref = nearestOwn(standing, 'refinery', h.x, h.y);
        if (ref) doHarvest(s, owner, [h.id], undefined, ref.id);
      }
    }
  }

  // Raids: a few buggies hunt the opponent's haulers away from its turrets, and leave when they
  // run into a turret or have taken too much.
  if (t.raidSize > 0 && enemy.length) {
    // Grand War: an enemy trade convoy is as good a prey as a hauler.
    const foeHaulers = foes.filter(u => u.kind === 'hauler' || !!u.convoy);
    const turrets = enemy.filter(b => b.kind === 'turret');
    const turretNear = (x: number, y: number, r: number) => turrets.some(b => distToBuilding(x, y, b) < r);
    const safest = (from: Pt): Unit | null => {
      let best: Unit | null = null;
      let bestScore = -Infinity;
      for (const h of foeHaulers) {
        let safety = 20;
        for (const b of turrets) safety = Math.min(safety, distToBuilding(h.x, h.y, b));
        if (safety < 7) continue;
        const score = safety - dist(from.x, from.y, h.x, h.y) * 0.3;
        if (score > bestScore) {
          bestScore = score;
          best = h;
        }
      }
      return best;
    };
    if (raidIds.length === 0) {
      if (s.tick >= Math.max(mem.nextRaid, t.firstRaid)) {
        const buggies = reserve.filter(u => u.kind === 'buggy' && free(u) && u.hp >= unitSpec(s, owner, 'buggy').hp * 0.6);
        const target = buggies.length >= t.raidSize ? safest(stage) : null;
        if (target) {
          raidIds = buggies.slice(0, t.raidSize).map(u => u.id);
          mem.raidTarget = target.id;
          tellCharacter(s, owner);
          mem.nextRaid = s.tick; // While a raid is out, nextRaid holds the tick it set out.
          doAttack(s, owner, raidIds, target.id);
        }
      }
    } else {
      const raiders = raidIds.map(id => alive.get(id)!);
      const hp = raiders.reduce((a, u) => a + u.hp, 0);
      const full = raiders.length * unitSpec(s, owner, 'buggy').hp;
      const lead = raiders[0];
      const danger = raiders.some(u => turretNear(u.x, u.y, 7)) || hp < full * 0.45 || s.tick - mem.nextRaid > 1500;
      let target = foeHaulers.find(h => h.id === mem.raidTarget) ?? null;
      if (!danger && !target) {
        target = safest(lead);
        if (target) mem.raidTarget = target.id;
      }
      if (danger || !target) {
        doMove(s, owner, raidIds, stage.x, stage.y, false);
        raidIds = [];
        mem.raidTarget = 0;
        mem.nextRaid = s.tick + t.raidInterval;
      } else {
        const strays = raiders.filter(u => !(u.order.type === 'attack' && u.order.target === target!.id)).map(u => u.id);
        if (strays.length) doAttack(s, owner, strays, target.id);
      }
    }
  }

  // Attack waves.
  const waveUnits = () => waveIds.map(id => alive.get(id)!);
  // round7:adaptive begin. A siege waits for a larger wave (aiAdapt.ts); unchanged when off.
  const size = adaptWaveSize(s, owner, Math.min(d.waveCap, d.firstWave + mem.wave * d.waveGrowth), d.waveCap);
  // round7:adaptive end.
  // Round 10, section 4 (aiInfantry.ts): the weapon teams and Marksmen holding the picket stay out of
  // the waves. None without Infantry Command or on Easy.
  const keepers = adv ? picketKeepers(s, owner, diff, reserve, home, reserveRadius(s)) : new Set<number>();
  // And two Skyhunters stay at home against air strikes (section 3.1); none without Infantry Command.
  const skyHome = adv ? skyGuard(s, reserve, home, reserveRadius(s)) : new Set<number>();
  const recruits = (): Unit[] => {
    // Leave the raiders' buggies at home for the next raid.
    let keep = broke ? 0 : t.raidSize;
    return reserve.filter(u => {
      if (keepers.has(u.id) || skyHome.has(u.id)) return false;
      // 2026-11-27: on a mined-out map the wounded go too: nothing is coming to replace them.
      if (!broke && !dry && u.hp < unitSpecOf(s, u).hp * 0.45) return false;
      if (!broke && dist(u.x, u.y, home.x, home.y) > reserveRadius(s)) return false;
      if (u.order.type !== 'idle' && u.order.type !== 'move' && u.order.type !== 'attackMove') return false;
      if (u.kind === 'buggy' && keep > 0) {
        keep--;
        return false;
      }
      return true;
    });
  };
  // The adaptive commander's counter-punch and brace (aiStrength.ts, 2026-11-27).
  const adapting = adaptiveOn(s, owner);
  if (adapting) sampleFoe(s, owner, aimedAt);
  // 2026-12-06: a hold. The commander's own clock never puts the next wave further off than its first
  // attack (openingClock) or an interval with the adaptive jitter from now; a nextAttack beyond both was
  // pushed there to hold the waves (the fortified road's opening, a harness holding the attacks), and the
  // two waves that go without the clock, the counter-punch and Brutal's measured wave, keep it. Never in
  // a mission or a planet battle (where Defend lives), which set their own clocks. Nothing changes
  // without a hold.
  const holding =
    !s.mission && !s.planet && mem.nextAttack > s.tick + Math.round(d.attackInterval * (1 + TIMING_JITTER)) && mem.nextAttack > openingClock(s, owner);
  const punch = adapting && !broke && !holding && counterPunch(s, owner, aimedAt);
  // Round 9: how long an outmatched or bracing wave may wait past due (WAVE_PATIENCE, shortened on Hard).
  const patience = t.patience === 1 ? WAVE_PATIENCE * d.attackInterval : Math.round(WAVE_PATIENCE * d.attackInterval * t.patience);
  // Brutal (round 9, 3.4): waves sized against the defender's measured strength (its army and armed
  // structures, by price). A reserve worth BRUTAL_EDGE times the defence goes at once, clock or no clock;
  // one worth under BRUTAL_SHORT of it waits, within its patience, for more.
  // 2026-12-08: and the veteran commander, Colonel and Marshal (aiScale.ts veteranPlay).
  const brutal = veteranPlay(s, owner, diff);
  let brutalGo = false;
  let brutalShort = false;
  if (brutal && mem.wavePhase === 0 && !held && !holding) {
    const fit = recruits();
    const defence = defenceWorth(s, owner, aimedAt);
    const worth = fit.reduce((a, u) => a + UNITS[u.kind].cost, 0);
    brutalGo = fit.length >= d.firstWave && s.tick >= d.firstAttack / 2 && worth >= BRUTAL_EDGE * defence;
    brutalShort = worth < BRUTAL_SHORT * defence && s.tick - mem.nextAttack < patience;
  }
  if (mem.wavePhase === 0) {
    // Round 9 (fireline-round9-air.md 3.2): after the first wave, a full reserve goes without waiting for
    // the clock, once half an interval has passed since the last wave set out. The clock alone kept an
    // army that had long reached the wave's size at home (69% of a long game's army sat near the yard).
    const early = t.earlyWave && mem.wave > 0 && s.tick >= mem.nextAttack - Math.round(d.attackInterval / 2);
    // Grand War: at peace with everyone, a wave still forms to take a free town (aiGrand.ts).
    if (!held && (s.tick >= mem.nextAttack || punch || early || brutalGo) && (enemy.length || grandHasPrey(s, owner))) {
      const fit = recruits();
      // A wave that has waited a whole extra interval goes with what it has; with no income left
      // and none coming, everything goes now, since waiting can only make it weaker.
      // Broke: what remains goes, but on a mined-out map only once there is nothing left to train or
      // sell for it (aiAir.ts lastStand), so the last force strikes together, not a rifleman at a time.
      // 2026-11-29: a queue with nothing left to train it (its Barracks or War Factory gone) counts as
      // empty: a Grenadier stuck in one held back the last push for good (drive-structures r7-b).
      const idleQueue = (cat: 'infantry' | 'vehicle') => p.queues[cat].length === 0 || !producerFor(s, owner, cat);
      const spent = idleQueue('infantry') && idleQueue('vehicle') && (p.credits < UNITS.rifleman.cost || !canQueue(s, owner, 'infantry', 'rifleman'));
      const overdue = (s.tick >= mem.nextAttack + d.attackInterval && fit.length >= d.firstWave) || (broke && fit.length > 0 && (!dry || spent)) || (dry && fit.length > 0 && spent);
      // 2026-11-25 (aiStrength.ts): at a paced game size, a commander clearly outmatched in the field
      // keeps its army at home beside its turrets rather than sending it into a stronger one, unless
      // broke. Only one of two sides can be outmatched at a time, so the stronger one still comes.
      // 2026-11-27: weighed against the side the wave is aimed at, and held at most WAVE_PATIENCE
      // intervals past due (holdWave): a hold with no end left the computer passive.
      const hold = pacedResearch(s) && !broke && holdWave(s, owner, aimedAt, s.tick - mem.nextAttack, patience);
      // Bracing against an armour column of its own size: the wave waits at home, within its patience.
      const brace = adapting && !punch && s.tick - mem.nextAttack < patience && bracing(s, owner, aimedAt);
      // 2026-11-29: a siege masses until it outweighs the enemy's army and defences (aiAdapt.ts); off: false.
      const siegeHold = !broke && !punch && adaptSiegeHold(s, owner, aimedAt, s.tick - mem.nextAttack, Math.round(d.attackInterval * t.patience));
      if (!hold && !brace && !siegeHold && !(brutalShort && !overdue) && (fit.length >= size || overdue || brutalGo || (punch && fit.length >= Math.ceil(d.firstWave / 2)))) {
        waveIds = fit.map(u => u.id);
        mem.wavePhase = 1;
        mem.waveTick = s.tick;
        // round6:D begin. Formations: the wave gathers (a shape may be passed to doMove here).
        // round7:adaptive: at waveStage (the staging point itself unless the plan is a flank).
        doMove(s, owner, waveIds, waveStage.x, waveStage.y, true);
        // round6:D end.
        tellCharacter(s, owner);
        mem.wave++;
        // 2026-11-29: the adaptive commander varies the time between waves (aiAdapt.ts); unchanged when off.
        mem.nextAttack = s.tick + adaptInterval(s, owner, d.attackInterval);
      }
    }
  } else if (waveIds.length === 0) {
    mem.wavePhase = 0;
  } else if (mem.wavePhase === 1) {
    const members = waveUnits();
    // round7:adaptive: waveStage (the staging point itself unless the plan is a flank).
    const gathered = members.filter(u => dist(u.x, u.y, waveStage.x, waveStage.y) < 6).length;
    if (!held && (gathered >= members.length * t.gatherShare || s.tick - mem.waveTick > 450) && !(pacedResearch(s) && !broke && holdWave(s, owner, aimedAt, s.tick - mem.waveTick, patience))) {
      mem.wavePhase = 2;
      mem.waveTick = s.tick;
      mem.waveSize = members.length;
      // round7:adaptive begin. From waveStage; a raid or an expansion hunt aims at what it has seen (aiAdapt.ts).
      // Grand War: with diplomacy, peace can leave a gathered wave no enemy to aim at.
      // 2026-12-12: and under a long-game plan, at what the plan goes for (aiPlans.ts; unchanged without one).
      const aim = enemy.length ? planTarget(s, owner, adaptTarget(s, owner, pickTarget(enemy, foes, waveStage, t.focus, home, s, owner), waveStage), enemy, waveStage) : null;
      // Grand War: every other wave, any wave for which a town is nearer than the enemy, and a wave with
      // no enemy left, takes a town.
      const target = grandWaveTarget(s, owner, waveStage, aim, mem.wave) ?? aim;
      // round7:adaptive end.
      if (!target) {
        // Nobody left to fight and no town to take: the wave stands down at the staging point.
        doMove(s, owner, waveIds, stage.x, stage.y, false);
        waveIds = [];
        mem.wavePhase = 0;
      } else {
      // round6:D begin. Formations: the wave sets off to attack (a wedge, in D's plan).
      // Advanced tech only: a wedge, armour at the tip, keeping to its slowest member's pace.
      // Integration: a field General near the wave leads it (generalLeads; none with Generals off).
      // Never in a planet battle: War for the Planet's battles play as main built them
      // (fireline-round6-design.md, section 10).
      if (adv && !s.planet) doFormationMove(s, owner, [...waveIds, ...generalLeads(s, owner, waveIds)], target.x, target.y, true, 'wedge');
      else doMove(s, owner, waveIds, target.x, target.y, true);
      // round6:D end.
      // Brutal (round 9, 3.4): on a map larger than standard, a wave of ten or more comes in two prongs,
      // the second half by a point off to one side of the target, so the defence faces two ways.
      if (brutal && mapScale(s) > 1 && waveIds.length >= 10) secondProng(s, owner, waveIds, waveStage, target);
      // A recon sweep over where the wave is going, as it sets off.
      if (adv && powerProblem(s, owner, 'recon', target.x, target.y) === null) doPower(s, owner, 'recon', target.x, target.y);
      }
    } else if (!held) {
      // round7:adaptive: waveStage (the staging point itself unless the plan is a flank).
      const lost = members.filter(u => u.order.type === 'idle' && dist(u.x, u.y, waveStage.x, waveStage.y) >= 6).map(u => u.id);
      if (lost.length) doMove(s, owner, lost, waveStage.x, waveStage.y, true);
    }
  } else {
    const members = waveUnits();
    if (!broke && mem.waveSize >= 3 && members.length < Math.max(2, Math.ceil(mem.waveSize * 0.35))) {
      // Broken: survivors fall back to the staging point and join the next wave.
      doMove(s, owner, waveIds, stage.x, stage.y, false);
      waveIds = [];
      mem.wavePhase = 0;
      mem.nextAttack = Math.min(mem.nextAttack, s.tick + Math.round(d.attackInterval / 2));
    } else if (enemy.length) {
      // The body of the wave: members near the middle. Stragglers far behind (stuck, or
      // still walking from home) are not waited for.
      let core = members;
      let centre = middle(members);
      const near = members.filter(u => dist(u.x, u.y, centre.x, centre.y) < 12);
      if (near.length >= members.length / 2) {
        core = near;
        centre = middle(near);
      }
      // round7:adaptive begin. A raid or an expansion hunt aims at what it has seen (aiAdapt.ts).
      // Grand War: a wave sent for a town keeps to it until its team holds it (aiGrand.ts).
      const target = grandWaveHeld(s, owner) ?? planTarget(s, owner, adaptTarget(s, owner, pickTarget(enemy, foes, centre, t.focus, home, s, owner), centre), enemy, centre);
      // round7:adaptive end.
      let spread = 0;
      for (const u of core) spread = Math.max(spread, dist(u.x, u.y, centre.x, centre.y));
      const fighting = members.some(u => u.engage);
      if (t.regroup && !fighting && core.length >= 4 && spread > 7 && s.tick - mem.waveTick > 150) {
        // Strung out on the march: pull together a little short of the centre, toward the target.
        const meet = openGround(s, owner, toward(centre, target, 2));
        // round6:D begin. Formations: the wave regroups (a box, in D's plan).
        // Advanced tech only, and never in a planet battle: a box, the Medics and Repair Trucks inside.
        if (adv && !s.planet) {
          const ids = core.map(u => u.id);
          doFormationMove(s, owner, [...ids, ...generalLeads(s, owner, ids)], meet.x, meet.y, true, 'box');
        } else doMove(s, owner, core.map(u => u.id), meet.x, meet.y, true);
        // round6:D end.
        mem.waveTick = s.tick;
      } else {
        const idle = members.filter(u => u.order.type === 'idle' && !u.engage).map(u => u.id);
        if (idle.length) doMove(s, owner, idle, target.x, target.y, true);
      }
      if (t.focus) focusFire(s, owner, members, foes, enemy);
      // Brutal (round 9, 3.4): fire on the weakest exposed enemy in reach, to kill it rather than spread the damage.
      if (brutal) focusWeakest(s, owner, members, foes);
      // Reinforcements: when the next wave is due, what has gathered at home joins this one.
      if (!held && s.tick >= mem.nextAttack) {
        const fit = recruits();
        if (fit.length >= Math.min(size, d.firstWave) || (broke && fit.length > 0)) {
          const ids = fit.map(u => u.id);
          doMove(s, owner, ids, target.x, target.y, true);
          waveIds = waveIds.concat(ids);
          mem.waveSize = waveIds.length;
          mem.wave++;
          mem.nextAttack = s.tick + adaptInterval(s, owner, d.attackInterval);
        }
      } else if (!held && t.stream > 0) {
        // Round 9 (fireline-round9-air.md 3.2): between waves, `stream` or more gathered at home go to
        // the wave's body together, without waiting for the clock (the wave's own count and clock are
        // left alone). Before, they stood at the staging point until the next wave fell due.
        const fit = recruits();
        if (fit.length >= t.stream) {
          const ids = fit.map(u => u.id);
          doMove(s, owner, ids, centre.x, centre.y, true);
          waveIds = waveIds.concat(ids);
          mem.waveSize = waveIds.length;
        }
      }
    } else if (s.setup?.grand) {
      // Grand War, at peace with everyone: a wave sent for a town keeps to it until it is taken, then
      // comes home so the next wave can form (with no enemy the branch above never runs, and the
      // wave would stand where it took the town for the rest of the war).
      const town = grandWaveHeld(s, owner);
      if (town) {
        const idle = members.filter(u => u.order.type === 'idle' && !u.engage).map(u => u.id);
        if (idle.length) doMove(s, owner, idle, town.x, town.y, true);
      } else {
        doMove(s, owner, waveIds, stage.x, stage.y, false);
        waveIds = [];
        mem.wavePhase = 0;
      }
    }
  }

  // Round 10 (aiInfantry.ts): with Infantry Command, infantry holds ground forward between waves, a
  // wave clears manned Bunkers in its path, and the Rangers drop. Nothing without it.
  let picketAt: Pt | null = null;
  if (adv && infantryAiOn(s)) {
    const taken = new Set([...waveIds, ...raidIds]);
    const span = dist(home.x, home.y, enemyHome.x, enemyHome.y);
    const picket = picketSpot(s, openGround(s, owner, toward(home, enemyHome, Math.min(stageDistance(s) + 12, reserveRadius(s) - 4, span * 0.4))));
    const idle = reserve.filter(u => !taken.has(u.id) && alive.has(u.id));
    picketAt = picket;
    if (!threat) holdGround(s, owner, diff, idle, stage, picket, keepers, home, mem.wavePhase !== 1);
    const out = mem.wavePhase === 2 ? waveIds.map(id => alive.get(id)!) : [];
    if (out.length) clearGarrisons(s, owner, out, middle(out), enemy);
    useRangers(s, owner, diff, out, enemy, picket, idle.filter(u => dist(u.x, u.y, picket.x, picket.y) < 5));
  }

  // Round 11 (aiArmour.ts): with Armour Command, Repair Trucks to the hurt, Tank Destroyers in ambush,
  // the Pioneer's mines and recovery, APCs, the Smoke screen, and on Hard the gun line and the flank.
  if (adv && armourAiOn(s)) {
    const taken = new Set([...waveIds, ...raidIds]);
    const free = reserve.filter(u => !taken.has(u.id) && alive.has(u.id));
    const out = mem.wavePhase === 2 ? waveIds.map(id => alive.get(id)!).filter(Boolean) : [];
    armourField(s, owner, diff, units, free, out, home, enemyHome, enemy, foes);
  }

  if (adv) {
    // Medics keep with the wave's infantry while it is out, and wait at the staging point otherwise.
    const waveInf = mem.wavePhase === 2 ? waveIds.map(id => alive.get(id)!).filter(u => UNITS[u.kind].category === 'infantry') : [];
    // Round 10, section 4: with Infantry Command, at the picket once infantry holds it (aiInfantry.ts).
    const meet = waveInf.length >= 2 ? middle(waveInf) : medicsWait(s, owner, diff, stage, picketAt);
    const near = waveInf.length >= 2 ? 3 : 6;
    const follow = units.filter(u => UNITS[u.kind].medic && u.order.type === 'idle' && dist(u.x, u.y, meet.x, meet.y) > near).map(u => u.id);
    if (follow.length) doMove(s, owner, follow, meet.x, meet.y, false);
    useStrikes(s, owner, t, home, enemy, foes, mem.wavePhase === 2 ? waveIds.map(id => alive.get(id)!) : []);
    // Doctrine Generals' signature power (aiDoctrine.ts): a no-op without the Generals' command.
    if (s.setup?.generalCommand) doctrinePlan(s, owner, home, enemy, foes, mem.wavePhase === 2 ? waveIds.map(id => alive.get(id)!) : [], threat);
  }

  // round4:B. Allies (fireline-round4-design.md, workstream B): one call into aiSides.ts goes on the
  // line below this comment.
  alliedPlan(s, owner, home, stage, waveIds.concat(raidIds), !!threat);

  mem.waveIds = waveIds;
  mem.raidIds = raidIds;
  // round7:adaptive begin. Notice a broken wave and where (aiAdapt.ts).
  adaptAfter(s, owner);
  // round7:adaptive end.
}

/**
 * Units the wave, raid and retreat code leaves alone because a plan of their own commands them
 * (round 6). None before round 6, so `army` is every armed unit, as it always was.
 */
function keptBack(s: GameState, u: Unit): boolean {
  // round6:B begin. Heroes in free play: true for a skirmish hero its own plan commands (aiHeroes.ts).
  if (heroKeptBack(s, u)) return true;
  // round6:B end.
  // round6:C begin. Generals: true for the field General, which its own plan keeps behind the wave.
  if (u.kind === 'general') return true;
  // round6:C end.
  // Round two: an armed transport (the Black Hawk) is the ferry's (aiFerry.ts), never a wave's.
  if (UNITS[u.kind].category === 'air' && UNITS[u.kind].carries) return true;
  return false;
}

/**
 * Commander characters (characters.ts): the first time a computer side sends a wave or a raid, side 0
 * is told what kind of commander it faces, once a battle. Nothing without characters.
 */
function tellCharacter(s: GameState, owner: Owner): void {
  if (owner === 0) return;
  const key = `character-${owner}`;
  if (s.alarms[key] !== undefined) return;
  const news = characterNews(s, owner);
  if (!news) return;
  s.alarms[key] = s.tick;
  log(s, news, 'info');
}

/** Memory from a save made before these fields existed. */
function normalise(mem: AiMemory): void {
  if (!Array.isArray(mem.waveIds)) mem.waveIds = [];
  if (!Array.isArray(mem.raidIds)) mem.raidIds = [];
  if (typeof mem.wavePhase !== 'number') mem.wavePhase = 0;
  if (typeof mem.waveTick !== 'number') mem.waveTick = 0;
  if (typeof mem.waveSize !== 'number') mem.waveSize = 0;
  if (typeof mem.raidTarget !== 'number') mem.raidTarget = 0;
  if (typeof mem.nextRaid !== 'number') mem.nextRaid = 0;
}

/**
 * Credits for the one thing the economy cannot do without: cancel queued units (refunded in
 * full), then sell what can be spared, least useful first. Never the yard, a generator, a
 * refinery or a factory.
 */
function raiseFunds(s: GameState, owner: Owner, need: number): void {
  const p = s.players[owner];
  if (p.credits >= need) return;
  const order: BuildingKind[] = !s.mission && techAllowed(s, owner, 'techcentre')
    ? ['strikecommand', 'repairbay', 'uplink', 'rocketturret', 'turret', 'techcentre', 'barracks']
    : ['uplink', 'turret', 'barracks'];
  const refund = (b: Building) => Math.floor((buildingSpecOf(s, b).cost * SELL_RETURN * (b.hp / /* round7:fortification */ structureMaxHp(s, b))) / 10) * 10;
  // Nothing at all if even every queued unit and every spare structure would not reach the sum:
  // taking back the last troops a broke side is training only stopped its last stand (a Coast
  // battle cancelled and requeued one Grenadier every decision for twenty minutes).
  let reach = p.credits;
  for (const cat of ['vehicle', 'infantry'] as const) for (const q of p.queues[cat]) if (q.kind !== 'hauler') reach += costFor(s, owner, q.kind) + (q.extra ?? 0);
  for (const b of s.buildings) if (b.owner === owner && order.includes(b.kind)) reach += refund(b);
  if (reach < need) return;
  for (const cat of ['vehicle', 'infantry'] as const) {
    const q = p.queues[cat];
    while (q.length && p.credits < need) {
      const last = q[q.length - 1];
      if (last.kind === 'hauler') break;
      doCancel(s, owner, cat, last.kind);
    }
  }
  if (p.credits >= need) return;
  // Selling only helps if there is no income coming: with a hauler working, wait for it.
  if (s.units.some(u => u.owner === owner && u.kind === 'hauler') && countBuildings(s, owner, 'refinery') > 0) return;
  // And only if selling everything spare would actually reach the sum: otherwise keep it all.
  // With the advanced tech, the expensive extras go first: the economy comes before all of them.
  const spare = s.buildings.filter(v => v.owner === owner && order.includes(v.kind));
  if (p.credits + spare.reduce((a, b) => a + refund(b), 0) < need) return;
  for (const kind of order) {
    const b = spare.find(v => v.kind === kind);
    if (b) {
      doSell(s, owner, b.id);
      return;
    }
  }
}

/**
 * Where a wave goes next. Haulers, artillery and turrets count as nearer than they are; other
 * structures by how much they matter. Easy just walks to the nearest structure from home.
 */
function pickTarget(enemy: Building[], foes: Unit[], from: Pt, focus: boolean, home: Pt, s?: GameState, viewer?: Owner): Pt {
  if (!focus) return buildingCentre(nearestBuilding(enemy, home.x, home.y));
  const bonus: Partial<Record<BuildingKind, number>> = {
    turret: 8,
    rocketturret: 8,
    refinery: 6,
    strikecommand: 6,
    techcentre: 5,
    factory: 4,
    uplink: 3,
    repairbay: 3,
    power: 2,
    barracks: 2,
    hq: 1,
  };
  let best: Pt = buildingCentre(enemy[0]);
  let bestScore = Infinity;
  for (const b of enemy) {
    const c = buildingCentre(b);
    // round7:structures: by what the structure looks like (a Decoy passes for its disguise).
    const score = dist(from.x, from.y, c.x, c.y) - (bonus[s && viewer !== undefined ? apparentKind(s, b, viewer) : b.kind] ?? 0);
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  // Hold victory (2026-11-27): a site the enemy holds is worth more than any structure, since holding
  // it is how they win; the wave retakes it (infantry in the wave capture it as they stand by).
  if (s && viewer !== undefined && holdOn(s))
    for (const site of s.sites ?? []) {
      if (site.owner === null || !isEnemy(s, viewer, site.owner)) continue;
      const c = siteCentre(site);
      const score = dist(from.x, from.y, c.x, c.y) - HOLD_SITE_BONUS;
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }
  for (const u of foes) {
    if (u.kind !== 'hauler' && u.kind !== 'artillery' && u.kind !== 'missilecarrier') continue;
    const score = dist(from.x, from.y, u.x, u.y) - 9;
    if (score < bestScore) {
      bestScore = score;
      best = { x: u.x, y: u.y };
    }
  }
  return best;
}

/**
 * Explicit attack orders on the targets that matter most, for the wave members whose weapons
 * work on them: haulers, artillery and turrets almost in range, for units not already in a
 * firefight. Units already on such an order
 * keep it; when the target dies they go idle and the wave re-targets them.
 */
function focusFire(s: GameState, owner: Owner, members: Unit[], foes: Unit[], enemy: Building[]): void {
  const priority: { id: number; x: number; y: number; armor: 'heavy' | 'light' | 'building'; b?: Building }[] = [];
  for (const u of foes)
    if (u.kind === 'hauler' || u.kind === 'artillery' || u.kind === 'missilecarrier') priority.push({ id: u.id, x: u.x, y: u.y, armor: unitSpecOf(s, u).armor as 'heavy' | 'light' });
  // round7:structures: a Decoy passing for a turret is picked as one (apparentKind; b.kind otherwise).
  for (const b of enemy) if (apparentKind(s, b, owner) === 'turret' || apparentKind(s, b, owner) === 'rocketturret') priority.push({ id: b.id, x: b.x + 0.5, y: b.y + 0.5, armor: 'building', b });
  if (!priority.length) return;
  const ids = new Set(priority.map(q => q.id));
  const armed = new Set(foes.filter(f => unitSpecOf(s, f).weapon && f.kind !== 'artillery' && f.kind !== 'missilecarrier').map(f => f.id));
  const orders = new Map<number, number[]>();
  for (const u of members) {
    if (u.order.type === 'attack' && ids.has(u.order.target)) continue;
    if (u.order.type !== 'attackMove' && u.order.type !== 'idle') continue;
    // Never turn away from something that is shooting back: that fight comes first.
    if (u.engage && armed.has(u.engage)) continue;
    const w = unitSpecOf(s, u).weapon;
    if (!w) continue;
    let best = 0;
    // Only targets about to come into range, so nobody chases across the map.
    let bestD = w.range + 1;
    for (const q of priority) {
      if (DAMAGE_VS[w.kind][q.armor] < 0.6) continue;
      const qd = q.b ? distToBuilding(u.x, u.y, q.b) : dist(u.x, u.y, q.x, q.y);
      if (qd < bestD) {
        bestD = qd;
        best = q.id;
      }
    }
    if (!best) continue;
    const list = orders.get(best);
    if (list) list.push(u.id);
    else orders.set(best, [u.id]);
  }
  for (const [target, list] of orders) doAttack(s, owner, list, target);
}

// ---- Brutal (round 9, fireline-round9-air.md 3.4) ------------------------------------------------

/** A reserve worth this many times the defence goes at once; one worth under BRUTAL_SHORT of it waits. */
const BRUTAL_EDGE = 1.4;
const BRUTAL_SHORT = 0.9;

/** The defender's measured strength: the aimed-at team's army and its armed structures, by price. */
function defenceWorth(s: GameState, owner: Owner, target: Owner | null): number {
  if (target === null) return 0;
  let v = teamArmyValue(s, target);
  for (const b of s.buildings) if (b.hp > 0 && isAlly(s, target, b.owner) && buildingSpecOf(s, b).weapon) v += buildingSpecOf(s, b).cost;
  return v;
}

/** The second half of a wave by a flank point beside the target (multi-prong, larger maps). */
function secondProng(s: GameState, owner: Owner, ids: number[], from: Pt, target: Pt): void {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  // Perpendicular to the line of attack, on the side away from the map's nearer edge, ten tiles out.
  let px = -dy / len;
  let py = dx / len;
  const sideA = { x: target.x + px * 10, y: target.y + py * 10 };
  if (sideA.x < 4 || sideA.y < 4 || sideA.x > s.mapW - 4 || sideA.y > s.mapH - 4) {
    px = -px;
    py = -py;
  }
  const flank = openGround(s, owner, { x: Math.max(3, Math.min(s.mapW - 4, target.x + px * 10 - (dx / len) * 6)), y: Math.max(3, Math.min(s.mapH - 4, target.y + py * 10 - (dy / len) * 6)) });
  const half = ids.slice(Math.ceil(ids.length / 2));
  if (half.length) doMove(s, owner, half, flank.x, flank.y, true);
}

/**
 * Each wave member's fire on the weakest enemy unit already in its reach (least health for the damage
 * its weapon does to it), so damage kills rather than spreads. Only targets in range, never a chase.
 */
function focusWeakest(s: GameState, owner: Owner, members: Unit[], foes: Unit[]): void {
  const orders = new Map<number, number[]>();
  for (const u of members) {
    if (u.order.type !== 'attackMove' && u.order.type !== 'idle' && u.order.type !== 'attack') continue;
    const w = unitSpecOf(s, u).weapon;
    if (!w) continue;
    let best: Unit | null = null;
    let bestScore = Infinity;
    for (const f of foes) {
      if (f.hp <= 0 || Math.abs(f.x - u.x) > w.range || Math.abs(f.y - u.y) > w.range || dist(u.x, u.y, f.x, f.y) > w.range) continue;
      const air = UNITS[f.kind].category === 'air';
      if (air ? !hitsAir(w) : !hitsGround(w)) continue;
      if (UNITS[f.kind].stealth || f.kind === 'spy') continue;
      const mul = DAMAGE_VS[w.kind][unitSpecOf(s, f).armor];
      if (!(mul > 0)) continue;
      const score = f.hp / mul;
      if (score < bestScore || (score === bestScore && best && f.id < best.id)) {
        bestScore = score;
        best = f;
      }
    }
    if (!best) continue;
    if (u.order.type === 'attack' && u.order.target === best.id) continue;
    const list = orders.get(best.id);
    if (list) list.push(u.id);
    else orders.set(best.id, [u.id]);
  }
  for (const [target, list] of orders) doAttack(s, owner, list, target);
}

function nearestOwn(mine: Building[], kind: BuildingKind, x: number, y: number): Building | null {
  const list = mine.filter(b => b.kind === kind);
  return list.length ? nearestBuilding(list, x, y) : null;
}

function middle(list: Unit[]): Pt {
  let x = 0;
  let y = 0;
  for (const u of list) {
    x += u.x;
    y += u.y;
  }
  return { x: x / list.length, y: y / list.length };
}

function draw(s: GameState): number {
  const r = next(s.rngSeed);
  s.rngSeed = r.seed;
  return r.value;
}

function toward(a: Pt, b: Pt, by: number): Pt {
  const d = dist(a.x, a.y, b.x, b.y) || 1;
  return { x: a.x + ((b.x - a.x) / d) * by, y: a.y + ((b.y - a.y) / d) * by };
}

/**
 * The nearest point to `p` with clear ground two tiles all round: somewhere an army can wait.
 * A side in the top half (side 1) searches in the mirrored order, so on the point-symmetric map both sides choose the
 * mirror image of each other's spot rather than both leaning top-left.
 */
function openGround(s: GameState, owner: Owner, p: Pt): Pt {
  const occ = occupancy(s);
  const cx = Math.floor(p.x);
  const cy = Math.floor(p.y);
  const sign = frontDir(s, owner);
  for (let r = 0; r <= 10; r++)
    for (let iy = -r; iy <= r; iy++)
      for (let ix = -r; ix <= r; ix++) {
        if (Math.max(Math.abs(ix), Math.abs(iy)) !== r) continue;
        const dx = ix * sign;
        const dy = iy * sign;
        let ok = true;
        for (let ey = -2; ey <= 2 && ok; ey++)
          for (let ex = -2; ex <= 2; ex++)
            if (!passable(s, occ, cx + dx + ex, cy + dy + ey)) {
              ok = false;
              break;
            }
        if (ok) return { x: cx + dx + 0.5, y: cy + dy + 0.5 };
      }
  return p;
}

function nearestBuilding(list: Building[], x: number, y: number): Building {
  let best = list[0];
  let bestD = Infinity;
  for (const b of list) {
    const c = buildingCentre(b);
    const d = dist(x, y, c.x, c.y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** True while this side has a Barracks or a War Factory to spend credits in. */
function standingProducer(s: GameState, owner: Owner): boolean {
  return s.buildings.some(b => b.owner === owner && (b.kind === 'barracks' || b.kind === 'factory'));
}

/**
 * Paced research (round 6) with ore enough on the map to research (PACED_ORE_FLOOR): the Tech
 * Centre is built early, in the plan. Once the map is nearly mined out it is an extra again, as in
 * round 5, so a side that has lost its Tech Centre late never saves for one instead of buying units.
 */
function pacedTech(s: GameState): boolean {
  return pacedResearch(s) && mapOre(s) >= PACED_ORE_FLOOR;
}

/** Ore left on the map, in credits. */
function mapOre(s: GameState): number {
  return oreLeft(s);
}

/** A structure beyond what the economy and the basic defences need (advanced tech only). */
function isExtra(s: GameState, owner: Owner, kind: BuildingKind, d: DifficultySpec): boolean {
  // Paced research (round 6): the Tech Centre is part of the plan, not an extra the army gate holds.
  if (kind === 'techcentre' && pacedTech(s)) return false;
  // 2026-11-29: the adaptive siege's extra refineries (aiAdapt.ts adaptGreed) are part of its plan, not extras.
  if (kind === 'refinery') return countBuildings(s, owner, 'refinery') >= d.refineries + adaptGreed(s, owner);
  // Supply lines and territory: pushing out toward a field waits for the army, like the other extras
  // (a commander that expanded first fielded a sixth of its opponent's army at minute 8). A Depot
  // that reconnects something cut off is no extra.
  // 2026-12-12: except while hunting for fuel (aiEconomy.ts fuelHunting): a side with no Fuel Well
  // pumping soon has no vehicles to make an army of, so waiting for the army waits for ever.
  if ((kind === 'watchtower' || kind === 'depot') && fuelHunting(s, owner)) return false;
  if (kind === 'watchtower') return true;
  if (kind === 'depot') return !depotSpot(s, owner);
  // round7:structures: the strategic structures (aiStructures.ts); null for every other kind.
  const r7 = strategicExtra(s, owner, kind);
  if (r7 !== null) return r7;
  // round6:B begin. Heroes in free play: with heroes on, on Hard, the Tech Centre is the way to the
  // Academy and goes up in its turn (aiHeroes.ts, heroesNeedTechCentre).
  if (kind === 'techcentre' && heroesNeedTechCentre(s, aiDifficulty(s, owner))) return false;
  // round6:B end.
  return kind === 'techcentre' || kind === 'strikecommand' || kind === 'repairbay' || kind === 'rocketturret';
}

/**
 * The next structure to build. A refinery comes first whenever there is none, and whenever there
 * is no hauler and no factory to build one (a refinery brings its own). A generator goes up
 * before a structure would take power below a safe margin, never after the lights dim.
 */
function nextStructure(
  s: GameState,
  owner: Owner,
  d: DifficultySpec,
  needRefineryForHauler: boolean,
  advanced: Difficulty | null,
  /** 2026-12-12: kinds the plan passes over (the held extras); the fixed checks before it are unchanged. */
  skip?: (k: BuildingKind) => boolean,
): BuildingKind | null {
  const pw = gridOf(s, owner);
  const headroom = pw.made - pw.used;
  const count = (k: BuildingKind) => countBuildings(s, owner, k);
  // 2026-12-12: a structure that last found no spot waits its turn out (NO_SPOT_TICKS).
  const noSpot = (k: BuildingKind) => (s.ai[owner]?.noSpot?.[k] ?? -1) > s.tick;
  // Territory and workforce (2026-11-21): Quarters before a structure whose crew would not be housed.
  const crewShort = (k: BuildingKind) => territoryOn(s) && crewWanted(s, owner) + crewNeed(s, owner, k) > housed(s, owner) && countBuildings(s, owner, 'quarters') < MAX_QUARTERS;
  const powerFor = (k: BuildingKind): BuildingKind => {
    if (!unlocked(s, owner, k)) return 'power';
    if (k !== 'quarters' && crewShort(k)) return headroom + buildingSpec(s, owner, 'quarters').power < 10 ? 'power' : 'quarters';
    return headroom + buildingSpec(s, owner, k).power < 10 ? 'power' : k;
  };
  if (count('refinery') === 0) return powerFor('refinery');
  if (needRefineryForHauler && count('refinery') < 4) return powerFor('refinery');
  if (headroom < 25 && count('power') < 12) return 'power';
  // Territory and workforce: anything standing without its crew is housed first.
  if (territoryOn(s) && crewWanted(s, owner) > housed(s, owner) && count('quarters') < MAX_QUARTERS) return powerFor('quarters');
  // Advanced production (2026-11-26): a Farm first when food is nearly gone. Never without it.
  if (farmUrgent(s, owner) && unlocked(s, owner, 'farm')) return powerFor('farm');
  // Supply lines (2026-11-21): a cut-off producer is reconnected before anything else. Never without them.
  if (depotSpot(s, owner) && unlocked(s, owner, 'depot') && !noSpot('depot')) return powerFor('depot');
  const t = advanced ? tacticsFor(s, advanced, owner) : null;
  const armourPlan = !!t && pacedResearch(s) && armourThreat(s, owner);
  const plan: [BuildingKind, number][] = t
    ? [
        // Advanced tech: the original base first (the early army matters more than any tech),
        // then the Repair Bay, the Tech Centre, Rocket Turrets, a refinery more to pay for the
        // heavy units, and on Hard the Strike Command.
        ['barracks', 1],
        ['factory', 1],
        // Industry (2026-11-21): the chain right after the first factory; nothing without industry.
        ...industryPlanFor(s, owner),
        ['refinery', d.refineries],
        // Production chains (2026-12-18): rubber and parts once the Refineries stand; nothing without them.
        ...chainsPlanFor(s, owner),
        ['turret', 1],
        ['uplink', 1],
        // 2026-11-29: against a turtle, the adaptive commander out-grows it (aiAdapt.ts adaptGreed; 0 off).
        ...(adaptGreed(s, owner) ? ([['refinery', d.refineries + adaptGreed(s, owner)], ['factory', d.factories + 1]] as [BuildingKind, number][]) : []),
        // 2026-11-25: facing armour at a paced size (aiStrength.ts), a second War Factory and Rocket
        // Turrets, the anti-armour defence, come before the rest of the plan.
        ...(armourPlan ? ([['factory', 2], ['rocketturret', 2]] as [BuildingKind, number][]) : []),
        // Round 9 (fireline-round9-air.md 3.1): the Research Lab and Helipads in the plan itself, once
        // airPlan's gates are open (aiAir.ts airStructures; nothing until then). Ahead of a larger map's
        // extra turrets: the gate already asks for the difficulty's own.
        ...airStructures(s, owner),
        ['turret', d.turrets],
        // round7:structures: a Fortified Bunker under artillery pressure (Normal and Hard; nothing otherwise).
        ...strategicPlanFor(s, owner, advanced, 'early'),
        // Paced research (round 6): the Tech Centre before the second factory, for the Mk IIs.
        ...(pacedTech(s) ? [['techcentre', 1] as [BuildingKind, number]] : []),
        ['factory', d.factories],
        ['repairbay', t.bayBelow > 0 ? 1 : 0],
        ['techcentre', 1],
        // Round 10: the Infantry School once Field training is done (aiInfantry.ts; nothing without Infantry Command).
        ...infantryStructures(s, owner, advanced),
        // Round 11: the Armour Works once Heavy assembly is done (aiArmour.ts; nothing without Armour Command).
        ...armourStructures(s, owner, advanced),
        ['rocketturret', t.rocketTurrets],
        ['refinery', Math.max(d.refineries, t.lateRefineries)],
        ['strikecommand', t.strike ? 1 : 0],
        ['repairbay', 1],
        // round7:structures: a Supply Cache with a wave in the field, and on Hard an Intelligence Centre and Decoys.
        ...strategicPlanFor(s, owner, advanced, 'late'),
      ]
    : [
        ['barracks', 1],
        ['factory', 1],
        // Industry (2026-11-21): the chain right after the first factory; nothing without industry.
        ...industryPlanFor(s, owner),
        ['refinery', d.refineries],
        // Production chains (2026-12-18): rubber and parts once the Refineries stand; nothing without them.
        ...chainsPlanFor(s, owner),
        ['turret', 1],
        ['uplink', 1],
        ['turret', d.turrets],
        ['factory', d.factories],
      ];
  // Surplus production (aiScale.ts): money banked and not being spent becomes more producers.
  if (surplusOn(s, s.players[owner].credits))
    plan.push(['factory', Math.max(1, d.factories) + SURPLUS_FACTORIES], ['barracks', 1 + SURPLUS_BARRACKS]);
  // Grand War: with every city's districts full, a district waits for a city to grow (or be founded).
  const roomless = grandOn(s) && !cityWithRoom(s, owner);
  for (const [k, n] of plan) {
    if (count(k) >= n) continue;
    if (!unlocked(s, owner, k)) continue;
    if (noSpot(k)) continue;
    if (skip?.(k)) continue;
    if (roomless && isDistrict(k)) continue;
    return powerFor(k);
  }
  // Grand War: and the cities grow on housing.
  if (roomless && count('quarters') < MAX_QUARTERS && unlocked(s, owner, 'quarters')) return powerFor('quarters');
  return null;
}

/**
 * Somewhere legal to put a structure, nearest a focus point, keeping a one-tile lane free all
 * round so the base never walls itself in. Turrets go out toward the enemy; refineries toward ore.
 */
function findSpot(s: GameState, owner: Owner, kind: BuildingKind, home: Pt, enemyHome: Pt): Pt | null {
  // The naval war: a Naval Yard on the shore, and Generators toward it while it is out of reach.
  if (kind === 'shipyard') return navalSpot(s, owner, home);
  // Naval Command (round 12): the Dry Dock and the Coastal Gun on the same shore.
  if (kind === 'drydock' || kind === 'coastalgun') return navalSpot(s, owner, home, kind);
  if (kind === 'depot') {
    const fix = depotSpot(s, owner);
    if (fix) return fix;
    const target = expansionTarget(s, owner, home);
    return target ? depotToward(s, owner, target) : null;
  }
  // Production chains (2026-12-20): a chain structure must stand in a linked hub's supply, and by
  // minute 12 of a Grand War the ground round the Command Yard is full while the side's other cities
  // (Field Yards, hubs too) and Depots have room. So each linked hub is tried, nearest home first. The
  // chain's four only, so every structure of a battle without chains is placed exactly as before.
  if (CHAIN_BUILDINGS.includes(kind) && supplyOn(s)) {
    const hubs = linkedHubs(s, owner)
      .map(b => buildingCentre(b))
      .sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y) || a.x - b.x || a.y - b.y);
    for (const h of hubs) {
      const spot = findSpotNear(s, owner, kind, h);
      if (spot) return spot;
    }
    // None with a clear ring and lane round it (the supplied ground round a crowded yard has none, and a
    // Grand War seat bought and cancelled its Assembly Plant every minute for half an hour): any legal,
    // supplied spot, nearest a hub. None of the four trains units, so none needs the lane below.
    return chainSpot(s, owner, kind, hubs);
  }
  // round7:structures begin. The strategic structures each have their own place (aiStructures.ts).
  const r7 = strategicFocus(s, owner, kind, home, enemyHome);
  if (r7) return findSpotNear(s, owner, kind, r7);
  // round7:structures end.
  // Territory: a Watchtower toward the nearest ore outside the borders, else toward the enemy.
  if (kind === 'watchtower') {
    const ore = expansionTarget(s, owner, home) ?? unclaimedOre(s, owner, home);
    return findSpotNear(s, owner, kind, ore ?? toward(home, enemyHome, 9));
  }
  let focus = (kind === 'power' && creepFocus(s, owner)) || home;
  // Grand War: a district goes by a city with room for it.
  if (isDistrict(kind) && grandOn(s)) {
    const city = cityWithRoom(s, owner);
    if (city) focus = { x: city.x + 1, y: city.y + 1 };
  }
  if (kind === 'turret' || kind === 'rocketturret') focus = toward(home, enemyHome, 7);
  // The Repair Bay on the near side, where the army comes home; the costliest structures behind.
  if (kind === 'repairbay') focus = toward(home, enemyHome, 4);
  // Industry: a Fuel Well beside the nearest field rich enough to feed it.
  if (kind === 'fuelwell') focus = wellFocus(s, owner, home) ?? home;
  if (kind === 'techcentre' || kind === 'strikecommand') focus = toward(home, enemyHome, -4);
  // round7:fortification: Point Defence beside the structure last shelled, or the Command Yard.
  if (kind === 'pointdefence') focus = pointDefenceFocus(s, owner) ?? home;
  if (kind === 'refinery') {
    let best = -1;
    let bestD = Infinity;
    for (let k = 0; k < s.ore.length; k++) {
      if (s.ore[k] <= 0) continue;
      const d = dist(home.x, home.y, (k % s.mapW) + 0.5, ((k / s.mapW) | 0) + 0.5);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    if (best >= 0) focus = toward(home, { x: (best % s.mapW) + 0.5, y: ((best / s.mapW) | 0) + 0.5 }, Math.min(bestD * 0.6, 7));
  }
  return findSpotNear(s, owner, kind, focus);
}

/**
 * 2026-11-29: where a finished structure goes when findSpot's ground round its focus is full. By
 * twenty minutes a base's twelve tiles round the Command Yard are taken, and the structure was
 * cancelled and queued again for ever: in a held battle the Prototype Works was finished and
 * cancelled every 25 seconds from minute 20 to 30, so tier three's vehicles and all of tiers four
 * and five never came. Tries behind the base, then to either side, then beside each other
 * structure it owns (nearest the yard first). Never a wall, a turret or a strategic structure,
 * whose places are chosen for a reason: those still give way when there is no room.
 */
function widerSpot(s: GameState, owner: Owner, kind: BuildingKind, home: Pt, enemyHome: Pt): Pt | null {
  if (kind === 'wall' || kind === 'turret' || kind === 'rocketturret' || kind === 'shipyard' || kind === 'depot' || strategicFocus(s, owner, kind, home, enemyHome)) return null;
  const d = dist(home.x, home.y, enemyHome.x, enemyHome.y) || 1;
  const ux = (enemyHome.x - home.x) / d;
  const uy = (enemyHome.y - home.y) / d;
  const focuses: Pt[] = [
    { x: home.x - ux * 12, y: home.y - uy * 12 },
    { x: home.x - uy * 14, y: home.y + ux * 14 },
    { x: home.x + uy * 14, y: home.y - ux * 14 },
  ];
  const own = s.buildings
    .filter(b => b.owner === owner && isStructure(b) && b.hp > 0)
    .map(b => buildingCentre(b))
    .sort((a, b) => dist(a.x, a.y, home.x, home.y) - dist(b.x, b.y, home.x, home.y) || a.x - b.x || a.y - b.y);
  for (const c of own) if (dist(c.x, c.y, home.x, home.y) > 8) focuses.push(c);
  for (const f of focuses) {
    const x = Math.max(1, Math.min(s.mapW - 2, f.x));
    const y = Math.max(1, Math.min(s.mapH - 2, f.y));
    const spot = findSpotNear(s, owner, kind, { x, y });
    if (spot) return spot;
  }
  return null;
}

/**
 * Production chains (2026-12-20): the legal spot for a chain structure in a hub's supply, nearest one of
 * these hub centres (in order), without findSpotNear's clear ring. Null when there is none.
 */
function chainSpot(s: GameState, owner: Owner, kind: BuildingKind, hubs: Pt[]): Pt | null {
  const spec = buildingSpec(s, owner, kind);
  const occ = occupancy(s);
  const linked = linkedHubs(s, owner);
  const range = serveRangeOf(s, owner);
  for (const h of hubs) {
    const r = Math.ceil(range) + 1;
    let best: Pt | null = null;
    let bestD = Infinity;
    for (let y = Math.floor(h.y) - r; y <= Math.floor(h.y) + r; y++)
      for (let x = Math.floor(h.x) - r; x <= Math.floor(h.x) + r; x++) {
        if (!onMap(s, x, y)) continue;
        const c = { x: x + spec.w / 2, y: y + spec.h / 2 };
        const d = (c.x - h.x) ** 2 + (c.y - h.y) ** 2;
        if (d >= bestD || !servedBy(linked, c, range) || placementProblem(s, owner, kind, x, y, occ)) continue;
        best = { x, y };
        bestD = d;
      }
    if (best) return best;
  }
  return null;
}

/** The legal spot for a structure nearest a focus point, keeping a one-tile lane free all round. */
function findSpotNear(s: GameState, owner: Owner, kind: BuildingKind, focus: Pt): Pt | null {
  const spec = buildingSpec(s, owner, kind);
  const occ = occupancy(s);
  const candidates: [number, number, number][] = [];
  const fx = Math.round(focus.x);
  const fy = Math.round(focus.y);
  for (let y = fy - 12; y <= fy + 12; y++)
    for (let x = fx - 12; x <= fx + 12; x++) {
      if (!onMap(s, x, y)) continue;
      const cx = x + spec.w / 2;
      const cy = y + spec.h / 2;
      candidates.push([x, y, (cx - focus.x) ** 2 + (cy - focus.y) ** 2]);
    }
  // Ties broken in mirrored order for side 1, so both sides build mirror-image bases.
  const sign = frontDir(s, owner);
  candidates.sort((a, b) => a[2] - b[2] || sign * (a[1] - b[1]) || sign * (a[0] - b[0]));
  // Supply lines: a Refinery, Fuel Well or Foundry only where a linked hub supplies it, so nothing
  // the commander builds starts cut off (a far Refinery stranded its haulers' credits on site).
  const hubs = supplyOn(s) && isProducer(kind) ? linkedHubs(s, owner) : null;
  for (const [x, y] of candidates) {
    if (hubs && !servedBy(hubs, { x: x + spec.w / 2, y: y + spec.h / 2 })) continue;
    if (placementProblem(s, owner, kind, x, y, occ)) continue;
    let clear = true;
    for (let ty = y - 1; ty <= y + spec.h && clear; ty++)
      for (let tx = x - 1; tx <= x + spec.w; tx++) {
        if (onMap(s, tx, ty) && occ[tileAt(s, tx, ty)]) {
          clear = false;
          break;
        }
      }
    // Leave the row below clear as well, where units come out of barracks and factories.
    const lane = laneRow(s, owner, y, spec.h);
    if (clear && onMap(s, x, lane)) {
      for (let tx = x - 1; tx <= x + spec.w; tx++) if (onMap(s, tx, lane) && occ[tileAt(s, tx, lane)]) clear = false;
    }
    if (clear) return { x, y };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Advanced tech (a skirmish set up with it): the new units, walls, the Repair Bay and the powers.

/**
 * One draw over weighted choices, leaving out what this side cannot train yet. Null when nothing
 * is left (the caller falls back to the basic unit). `fixed` is a roll to use instead of a draw.
 */
function weighted(s: GameState, owner: Owner, choices: [UnitKind, number][], fixed?: number): UnitKind | null {
  const open = choices.filter(([k, w]) => w > 0 && techAllowed(s, owner, k) && unlocked(s, owner, k));
  const total = open.reduce((a, [, w]) => a + w, 0);
  if (!total) return null;
  let roll = (fixed ?? draw(s)) * total;
  for (const [k, w] of open) {
    roll -= w;
    if (roll < 0) return k;
  }
  return open[open.length - 1][0];
}

/**
 * Units with the advanced tech: a medic for every six soldiers (one at most on Easy), grenadiers
 * as the backbone of the infantry, and tanks and flame tanks as the backbone of the vehicles,
 * with artillery, missile carriers and Bastions alongside. Normal and Hard weight it all against
 * what the opponent fields: grenades and flame against infantry, rockets, tanks, missiles and
 * Bastions against armour, artillery, missiles and Bastions (which outrange or outlast turrets)
 * against a ring of turrets. The weights come from equal-credit fights between the kinds in the
 * open: grenadiers beat riflemen and rocketeers outright, tanks and flame tanks beat everything on
 * foot, and missile carriers and Bastions lose a straight fight for their price.
 */
function advancedUnits(
  s: GameState,
  owner: Owner,
  t: Tactics,
  units: Unit[],
  foeInfantry: number,
  foeArmour: number,
  foeTurrets: number,
  raidBuggies: number,
  nextRaid: number,
): boolean {
  const p = s.players[owner];
  const iq = p.queues.infantry;
  const vq = p.queues.vehicle;
  const read = t.counter && foeInfantry + foeArmour >= 4;
  // Round 6, workstream A: this side's army, and whether any other side plays a different one.
  const army = factionOf(s, owner);
  const twoArmies = s.players.some((_, o) => factionOf(s, o as Owner) !== army);
  const infantryHeavy = read && foeInfantry > foeArmour * 1.5;
  const armourHeavy = read && foeArmour > foeInfantry * 1.5;
  const fortified = t.counter && foeTurrets >= 3;
  // 2026-11-25: facing armour at a paced size, tanks first (aiStrength.ts).
  const armourFirst = armourHeavy && pacedResearch(s);
  // Vehicles first. The choice is fixed until something more is trained (a roll from the count
  // trained, not a draw), so a dear vehicle is saved for rather than re-rolled into a cheap one;
  // while it is saved for, the infantry queue holds one at a time once there are a few soldiers.
  let waiting = 0;
  let waitingFor: UnitKind | null = null;
  const soldiers = units.filter(u => UNITS[u.kind].category === 'infantry' && unitSpecOf(s, u).weapon && !UNITS[u.kind].hero).length;
  // Round 11: one Pioneer, once Combat engineering and an Armour Works allow (aiArmour.ts; nothing without Armour Command).
  if (armourAiOn(s)) wantPioneer(s, owner, aiDifficulty(s, owner), units, t.lineReserve);
  // One vehicle a line (a line per War Factory). A line beyond the first is filled only from credits
  // to spare (extraLine): the commander saves for structures and tier three by taking back units not
  // yet started, and with every line busy there would be none to take back.
  if (vq.length < lineCount(s, owner, 'vehicle') && (vq.length === 0 || extraLine(s, p.credits, t.lineReserve)) && countBuildings(s, owner, 'factory') > 0) {
    const roll = next((p.stats.trained + 1) * 7919 + owner * 104729).value;
    const vehicles: [UnitKind, number][] = [
      ['tank', armourHeavy ? 6 : 5],
      ['buggy', (infantryHeavy ? 1.5 : armourHeavy ? 0.3 : 1) * (fortified ? 0.5 : 1)],
      ['artillery', 0.8 + (infantryHeavy ? 0.7 : 0) + (fortified ? 1.2 : 0)],
      ['missilecarrier', 0.5 + (armourHeavy ? 0.7 : 0) + (fortified ? 1.5 : 0)],
      ['flametank', infantryHeavy ? 5 : armourHeavy ? 1 : 3],
      ['bastion', 0.5 + (armourHeavy ? 0.5 : 0) + (fortified ? 1 : 0)],
    ];
    // 2026-11-25: at a paced size against armour, the measured answers (aiAdapt.ts MATCHUPS: tanks +1.52
    // against heavy armour per credit; artillery -2.66, missile carriers -2.5, Bastions -0.23): tanks,
    // and the siege bonus waits until the armour is dealt with (aiStrength.ts).
    if (armourFirst) for (const e of vehicles) e[1] = e[0] === 'tank' ? 8 : e[0] === 'bastion' ? 1 : 0.2;
    // Round 6, workstream A: Ashen's Raider Bikes against armour and haulers.
    if (army === 'ashen') vehicles.push(['raider', infantryHeavy ? 0.6 : armourHeavy ? 2 : 1.4]);
    // 2026-11-29: the late game (aiTiers.ts): the heavy vehicles join the main mix once unlocked.
    if (lateGame(s, owner)) for (const e of LATE_HEAVY) vehicles.push([e[0], e[1]]);
    // round7:adaptive begin. The weights answer what it has seen (aiAdapt.ts); unchanged when off.
    // Round 11: Armour Command's weights and kinds (aiArmour.ts; the same array without it).
    const mix = armourMix(s, owner, aiDifficulty(s, owner), vehicles, armourHeavy, infantryHeavy, units);
    let kind = weighted(s, owner, flakGate(s, owner, aiDifficulty(s, owner), adaptMix(s, owner, planMix(s, owner, characterMix(s, owner, mix)), 'vehicle')), roll) ?? 'tank';
    // round7:adaptive end.
    // Keep the raiding party up to strength in time for the next raid (not while one is out).
    if (t.raidSize && raidBuggies < t.raidSize && s.tick >= nextRaid - 900 && unlocked(s, owner, 'buggy')) kind = 'buggy';
    // Army upkeep: no new machine while the army already runs short of fuel (upkeep.ts).
    if (!upkeepAllows(s, owner, kind)) {
      // nothing: the fuel goes to the machines already in the field
    } else if (canQueue(s, owner, 'vehicle', kind)) doQueue(s, owner, 'vehicle', kind);
    else if (unlocked(s, owner, kind) && hasGoods(p, goodsFor(s, owner, kind))) {
      // 2026-12-12: saved for only when credits are what it lacks. Short of fuel or alloys (industry),
      // saving credits brings it no nearer, and the wait throttled the infantry for as long as the
      // stock stayed empty, so the credits piled up instead.
      waiting = vehiclePrice(s, owner, kind);
      waitingFor = kind;
    }
  }
  // With ten soldiers, a vehicle being saved for holds the infantry back altogether; against
  // massed infantry it takes fourteen (grenadiers are worth more there than any vehicle short of
  // a flame tank).
  // 2026-11-25: at a paced game size, against armour, from six soldiers: tanks answer tanks far better
  // than cheap infantry does, and the infantry otherwise took every credit a tank needed (aiStrength.ts).
  const holdInfantry = waiting > 0 && soldiers >= (armourFirst ? 6 : infantryHeavy && waitingFor !== 'flametank' ? 14 : 10) && p.credits < waiting + 250;
  // Infantry: two queued as with one Barracks; more (a line per Barracks) only from credits to spare.
  const iLines = lineCount(s, owner, 'infantry');
  // 2026-11-25: against armour at a paced size, past six soldiers the infantry waits unless a tank's
  // price is to spare, so the War Factory line is never starved by cheap infantry (aiStrength.ts).
  const tankFirst = armourFirst && soldiers >= 6 && p.credits < vehiclePrice(s, owner, 'tank') + 250 && countBuildings(s, owner, 'factory') > 0;
  // Round 10, section 4: with Infantry Command, none while enough soldiers already stand outside the waves (aiInfantry.ts).
  const braked = infantryBrake(s, owner, aiDifficulty(s, owner), units);
  const iRoom = holdInfantry || tankFirst || braked ? 0 : waiting ? 1 : 2;
  if (iq.length < iRoom || (!holdInfantry && !tankFirst && !braked && !waiting && iq.length < iLines + 1 && extraLine(s, p.credits, t.lineReserve))) {
    const medics = units.filter(u => UNITS[u.kind].medic).length + iq.filter(q => q.kind === 'medic').length;
    let kind: UnitKind | null = null;
    // Round 10: with Infantry Command, Normal and harder pick by role (aiInfantry.ts); null otherwise.
    const medicDue = medics < Math.min(t.counter ? 3 : 1, Math.floor(soldiers / 6));
    const byRole = medicDue ? null : infantryPick(s, owner, aiDifficulty(s, owner), units, armourHeavy, infantryHeavy, fortified);
    if (medicDue) kind = 'medic';
    else if (byRole) kind = byRole;
    else {
      const infantry: [UnitKind, number][] = [
        ['rifleman', infantryHeavy ? 1 : armourHeavy ? 1 : 2],
        ['rocketeer', infantryHeavy ? 1 : armourHeavy ? 5 : 1.5],
        ['grenadier', armourFirst ? 0.5 : (infantryHeavy ? 6 : armourHeavy ? 2 : 4) + (fortified ? 1 : 0)],
      ];
      // Round 6, workstream A: Meridian's Sappers against defences and armour, in a battle with two
      // armies only, so a battle of Meridian alone (every default battle) draws exactly as before.
      if (army === 'meridian' && twoArmies) infantry.push(['sapper', fortified ? 1.5 : armourHeavy ? 1 : 0.6]);
      // round7:adaptive begin. The weights answer what it has seen (aiAdapt.ts); unchanged when off.
      kind = weighted(s, owner, adaptMix(s, owner, planMix(s, owner, characterMix(s, owner, infantry)), 'infantry'));
      // round7:adaptive end.
    }
    kind = kind ?? 'rifleman';
    if (upkeepAllows(s, owner, kind) && canQueue(s, owner, 'infantry', kind)) doQueue(s, owner, 'infantry', kind);
  }
  return waiting > 0;
}

/** The free tiles beside a Repair Bay's footprint, where a vehicle is mended. */
function bayStands(s: GameState, bay: Building): number[] {
  const occ = occupancy(s);
  const spec = buildingSpecOf(s, bay);
  const out: number[] = [];
  for (let y = bay.y - 1; y <= bay.y + spec.h; y++)
    for (let x = bay.x - 1; x <= bay.x + spec.w; x++) {
      if (x >= bay.x && x < bay.x + spec.w && y >= bay.y && y < bay.y + spec.h) continue;
      if (passable(s, occ, x, y)) out.push(tileAt(s, x, y));
    }
  return out;
}

/** Units within reach of an enemy missile's blast walk out of it while it is in the air. */
function dodgeMissiles(s: GameState, owner: Owner, units: Unit[]): void {
  for (const m of s.projectiles) {
    if ((m.weapon !== 'missile' && m.weapon !== 'cruise') || isAlly(s, m.owner, owner)) continue;
    const r = m.splash + 1;
    for (const u of units) {
      if (u.kind === 'hauler' || u.order.type === 'harvest') continue;
      const d = dist(u.x, u.y, m.toX, m.toY);
      if (d >= r) continue;
      if (u.order.type === 'move' && dist(u.order.x, u.order.y, m.toX, m.toY) >= r) continue;
      const away = d > 0.1 ? { x: m.toX + ((u.x - m.toX) / d) * (r + 1.5), y: m.toY + ((u.y - m.toY) / d) * (r + 1.5) } : { x: u.x + r + 1.5, y: u.y };
      const x = Math.max(0.5, Math.min(s.mapW - 0.5, away.x));
      const y = Math.max(0.5, Math.min(s.mapH - 0.5, away.y));
      doMove(s, owner, [u.id], x, y, false);
    }
  }
}

type ArmorClass = 'infantry' | 'light' | 'heavy' | 'building' | 'aircraft' | 'ship';

/**
 * The opponent's things a blast at (x, y) would hurt, in credits' worth destroyed: each one's cost
 * times the share of its hit points the blast would take (all of it at most). Structures count in
 * full and defences a little more; units count for less (`unitShare`), since they can move.
 */
function blastWorth(
  s: GameState,
  enemy: Building[],
  foes: Unit[],
  x: number,
  y: number,
  radius: number,
  damageAt: (d: number, armor: ArmorClass) => number,
  unitShare: number,
  viewer?: Owner,
): number {
  let worth = 0;
  for (const b of enemy) {
    const d = distToBuilding(x, y, b);
    if (d > radius) continue;
    // round7:structures: what the structure looks like to the side aiming (a Decoy passes for its disguise).
    const spec = viewer !== undefined ? apparentSpecOf(s, b, viewer) : buildingSpecOf(s, b);
    const hp = viewer !== undefined ? apparentHp(s, b, viewer) : b.hp;
    worth += spec.cost * Math.min(1, damageAt(d, 'building') / Math.max(1, hp)) * (spec.weapon ? 1.25 : 1);
  }
  for (const u of foes) {
    const d = dist(x, y, u.x, u.y);
    if (d > radius) continue;
    const spec = unitSpecOf(s, u);
    worth += spec.cost * Math.min(1, damageAt(d, spec.armor) / Math.max(1, u.hp)) * unitShare;
  }
  return worth;
}

/** The point among the opponent's structures and units where a blast is worth most. */
function bestBlast(
  s: GameState,
  enemy: Building[],
  foes: Unit[],
  radius: number,
  damageAt: (d: number, armor: ArmorClass) => number,
  unitShare: number,
  bonus: (x: number, y: number) => number,
  viewer?: Owner,
): { x: number; y: number; worth: number } | null {
  let best: { x: number; y: number; worth: number } | null = null;
  const candidates: Pt[] = [...enemy.map(b => buildingCentre(b)), ...foes.map(u => ({ x: u.x, y: u.y }))];
  for (const c of candidates) {
    const worth = blastWorth(s, enemy, foes, c.x, c.y, radius, damageAt, unitShare, viewer) * bonus(c.x, c.y);
    if (!best || worth > best.worth) best = { x: c.x, y: c.y, worth };
  }
  return best;
}

/**
 * The barrage and the missile, when charged. Normal and Hard aim: the barrage at the densest knot
 * of defences or troops (worth half as much again near its own attacking wave, which it softens up
 * the way in for), the missile at the opponent's most valuable ground. Easy simply fires at the
 * nearest of the opponent's structures.
 */
function useStrikes(s: GameState, owner: Owner, t: Tactics, home: Pt, enemy: Building[], foes: Unit[], wave: Unit[]): void {
  const pw = s.powers?.[owner];
  if (!pw || !enemy.length) return;
  const fire = (power: SupportPower, at: Pt) => {
    if (powerProblem(s, owner, power, at.x, at.y) === null) doPower(s, owner, power, at.x, at.y);
  };
  const crude = () => buildingCentre(nearestBuilding(enemy, home.x, home.y));
  const centre = wave.length >= 3 ? middle(wave) : null;
  if (pw.barrage === 0) {
    if (!t.aimPowers) fire('barrage', crude());
    else {
      // Eight shells over the area: a point inside it takes about two of them.
      const r = POWERS.barrage.radius;
      const at = bestBlast(
        s,
        enemy,
        foes,
        r,
        (_d, armor) => 2 * BARRAGE_DAMAGE * 0.75 * DAMAGE_VS.artillery[armor],
        0.6,
        (x, y) => (centre && dist(x, y, centre.x, centre.y) < 10 ? 1.5 : 1),
        owner,
      );
      if (at && at.worth >= t.barrageWorth) fire('barrage', at);
    }
  }
  if (pw.missile === 0) {
    if (!t.aimPowers) fire('missile', crude());
    else {
      const r = POWERS.missile.radius;
      const at = bestBlast(s, enemy, foes, r, (d, armor) => MISSILE_DAMAGE * (1 - (0.5 * d) / r) * DAMAGE_VS.missile[armor], 0.4, () => 1, owner);
      if (at && at.worth >= 1500) fire('missile', at);
    }
  }
  if (pw.cruise === 0) {
    if (!t.aimPowers) fire('cruise', crude());
    else {
      // A tight blast: worth most on a valuable structure, and on armour that has stopped moving.
      const r = POWERS.cruise.radius;
      const at = bestBlast(s, enemy, foes, r, (d, armor) => CRUISE_DAMAGE * (1 - (0.5 * d) / r) * DAMAGE_VS.cruise[armor], 0.3, () => 1, owner);
      if (at && at.worth >= 700) fire('cruise', at);
    }
  }
  // Not under a scripted opening (aiOpening.ts, test only): it fields a fixed army, and the drop is not in it.
  if (pw.paradrop === 0 && wave.length >= 3 && openingOf(owner) === null) {
    // Paratroopers join the attacking wave: at its middle, or a little short of it when the middle
    // is too close to the opponent's structures for a drop.
    const c = middle(wave);
    for (const at of [c, toward(c, home, 4), toward(c, home, 8)]) {
      if (powerProblem(s, owner, 'paradrop', at.x, at.y) !== null) continue;
      doPower(s, owner, 'paradrop', at.x, at.y);
      break;
    }
  }
  if (pw.irondome === 0) {
    const at = domeSpot(s, owner);
    if (at) fire('irondome', at);
  }
  // Brutal (round 9, 3.4): the Air strike (Air Command's Airfield grants it) on the heaviest concentration
  // of enemy units, rockets at 1.5 times damage. Easy, Normal and Hard never call it.
  // 2026-12-08: and the veteran commander (aiScale.ts veteranPlay).
  if (pw.airstrike === 0 && veteranPlay(s, owner, aiDifficulty(s, owner))) {
    const r = POWERS.airstrike.radius;
    const at = bestBlast(s, [], foes, r, (_d, armor) => 10 * 36 * 1.5 * 0.4 * DAMAGE_VS.rocket[armor], 1, () => 1, owner);
    if (at && at.worth >= 1200) fire('airstrike', at);
  }
}

/**
 * Where an Iron Dome would save most right now: the centre of the heaviest enemy fire about to land
 * on this side's structures or units (a missile strike counts as six shells, a cruise missile as
 * three), if it is worth at least three shells. Null when nothing much is coming.
 */
export function domeSpot(s: GameState, owner: Owner): Pt | null {
  if (!s.projectiles.length) return null;
  const units = new Map(s.units.map(u => [u.id, u]));
  const own = s.buildings.filter(b => b.owner === owner && b.hp > 0);
  const mine = s.units.filter(u => u.owner === owner && u.hp > 0 && UNITS[u.kind].category !== 'air');
  const incoming = s.projectiles.filter(p => {
    if (!isEnemy(s, owner, p.owner) || p.hitAt - s.tick < 4 || !interceptable(units, p)) return false;
    const reach = p.splash + 0.5;
    return own.some(b => distToBuilding(p.toX, p.toY, b) <= reach) || mine.some(u => dist(p.toX, p.toY, u.x, u.y) <= reach);
  });
  if (!incoming.length) return null;
  const weight = (p: { weapon: string }) => (p.weapon === 'missile' ? 6 : p.weapon === 'cruise' ? 3 : 1);
  const r = POWERS.irondome.radius;
  let best: Pt | null = null;
  let bestW = 2;
  for (const c of incoming) {
    let w = 0;
    for (const p of incoming) if (dist(c.toX, c.toY, p.toX, p.toY) <= r - 0.5) w += weight(p);
    if (w > bestW) {
      bestW = w;
      best = { x: c.toX, y: c.toY };
    }
  }
  return best;
}

/**
 * A tile for the next sandbag wall: a short line across the way in, two tiles in front of a
 * forward turret, facing the opponent. Only a tile clear of every structure, and only if, with
 * the wall in place, every door and dock in the base is still reachable from the staging ground
 * and the walk to the opponent's base is no more than two tiles longer.
 */
export function wallSpot(s: GameState, owner: Owner, home: Pt, enemyHome: Pt): Pt | null {
  const occ = occupancy(s);
  const own = s.buildings.filter(b => b.owner === owner);
  const towers = own.filter(b => (b.kind === 'turret' || b.kind === 'rocketturret') && dist(b.x, b.y, home.x, home.y) < 14);
  if (!towers.length) return null;
  const stage = openGround(s, owner, toward(home, enemyHome, 10));
  const start = nearestPassable(s, occ, stage.x, stage.y);
  const goal = nearestPassable(s, occ, enemyHome.x, enemyHome.y, 10);
  if (start < 0 || goal < 0) return null;
  const needed: number[] = [goal];
  for (const b of own) {
    const pad = b.kind === 'barracks' || b.kind === 'factory' ? doorTile(s, b) : b.kind === 'refinery' ? dockTile(s, b) : null;
    if (pad && passable(s, occ, pad.x, pad.y)) needed.push(tileAt(s, pad.x, pad.y));
  }
  const before = walk(s, occ, start, -1);
  if (before[goal] < 0) return null;
  for (const tw of towers) {
    const c = buildingCentre(tw);
    const f = toward(c, enemyHome, 2.5);
    const len = dist(c.x, c.y, enemyHome.x, enemyHome.y) || 1;
    const px = -(enemyHome.y - c.y) / len;
    const py = (enemyHome.x - c.x) / len;
    for (const k of [0, -1, 1, -2, 2]) {
      const x = Math.floor(f.x + px * k);
      const y = Math.floor(f.y + py * k);
      if (!onMap(s, x, y) || placementProblem(s, owner, 'wall', x, y, occ)) continue;
      // A tile clear of every structure (walls may touch walls).
      let clear = true;
      for (let ty = y - 1; ty <= y + 1 && clear; ty++)
        for (let tx = x - 1; tx <= x + 1; tx++) {
          const o = onMap(s, tx, ty) ? occ[tileAt(s, tx, ty)] : 0;
          if (o && !s.buildings.some(b => b.id === o && BUILDINGS[b.kind].wall)) {
            clear = false;
            break;
          }
        }
      if (!clear || needed.includes(tileAt(s, x, y))) continue;
      const after = walk(s, occ, start, tileAt(s, x, y));
      if (needed.every(n => after[n] >= 0) && after[goal] <= before[goal] + 2) return { x, y };
    }
  }
  return null;
}

const STEPS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** Steps from `start` to every tile over open ground (4-way), with `blocked` also closed; -1 where unreachable. */
function walk(s: GameState, occ: Int32Array, start: number, blocked: number): Int32Array {
  const steps = new Int32Array(s.mapW * s.mapH).fill(-1);
  const queue = new Int32Array(s.mapW * s.mapH);
  let head = 0;
  let tail = 0;
  steps[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const k = queue[head++];
    const x = k % s.mapW;
    const y = (k / s.mapW) | 0;
    for (const [dx, dy] of STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!passable(s, occ, nx, ny)) continue;
      const n = tileAt(s, nx, ny);
      if (n === blocked || steps[n] >= 0) continue;
      steps[n] = steps[k] + 1;
      queue[tail++] = n;
    }
  }
  return steps;
}


// round7:structures begin. For the harness (scripts/drive-structures.ts): where this side's commander
// would aim a charged barrage or missile at its chosen enemy now, by the same reckoning as useStrikes
// (Normal and Hard's aim, without the bonus near its own wave). Null when there is nothing to aim at.
export function aimStrike(s: GameState, owner: Owner, power: 'barrage' | 'missile'): { x: number; y: number; worth: number } | null {
  const { enemy } = enemyLists(s, owner, chooseEnemy(s, owner));
  const foes = s.units.filter(u => isEnemy(s, owner, u.owner));
  if (power === 'barrage') {
    const r = POWERS.barrage.radius;
    return bestBlast(s, enemy, foes, r, (_d, armor) => 2 * BARRAGE_DAMAGE * 0.75 * DAMAGE_VS.artillery[armor], 0.6, () => 1, owner);
  }
  const r = POWERS.missile.radius;
  return bestBlast(s, enemy, foes, r, (d, armor) => MISSILE_DAMAGE * (1 - (0.5 * d) / r) * DAMAGE_VS.missile[armor], 0.4, () => 1, owner);
}
// round7:structures end.
