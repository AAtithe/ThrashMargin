import { ambushDamageMul, ambushSpeedMul, columnSpeedMul, doctrineStep, doctrineTakenMul } from './doctrine';
import { talentStructureKill } from './doctrineTalents';
import { autoStep } from './autoOrders';
import { runAi } from './ai';
import { abilityCooldown, hasTalent } from './mission';
import { guardSplit } from './bodyguard';
import { lightAura, postStep } from './commandPost';
import { rivalKill } from './rivals';
import { creditRenown } from './renown';
import { assassinate, blowCover, forgedFor, spiesStep, spyErrandStep, takenAlive, tellForged } from './spies';
import { type ErrandHooks } from './heroErrand';
import { prisonersStep, rescueErrandStep, takenOnFall } from './prisoners';
import { chargesStep, commandoErrandStep, commandoTick, defuseErrandStep, ejectCrew, hijackErrandStep, snatchErrandStep, trapsStep } from './commandos';
import { taskStep } from './bridges';
import { engineerErrandStep, engineerSearchStep, engineerSweepStep } from './engineers';
// heroes:E3.
import { engineerTick, rigsStep, worksStep } from './engineers';
// The Ace's kill marks, painted or plain (fireline-heroes-design.md §3 A1). No-ops without an Ace.
import { aceFireMul, platoonReloadMul, platoonSpeedMul, aceAfoot, aceBailOut, aceFallen, aceFocusBonus, aceHit, aceMark, aceTick, dreadLapse, dreadReloadMul } from './ace';
import { ASSASSIN_COOLDOWN_MUL, TALENT_REGEN_PER_SECOND, TICKS_PER_SECOND } from './rules';
import { survivalStep, survivalVictory } from './survival';
// round6:B. Heroes in free play: the hero tick in a skirmish with heroes on.
import { labWorking, productionOn, productionStep, spendMunition, truckStep } from './production';
import { chainsStep, partsWarnStep, payRepairParts } from './chains';
import { SHORT_RELOAD, shortOfUpkeep, upkeepStep } from './upkeep';
import { eventsStep } from './events';
import { seasonsStep } from './seasons';
import { holdStep } from './victory';
import { grandStep } from './grand';
import { diplomacyStep } from './grandDiplomacy';
// heroes:ransom.
import { ransomStep } from './ransom';
import { tradeStep } from './grandTrade';
import { constructionStep } from './construction';
import { staffed, territoryOn, unstaffed } from './territory';
import { cutOff, supplied, supplyOn, supplyStep } from './supply';
import { industryStep } from './industry';
import { enlistHeroes, heroesInPlay } from './heroes';
import { spreadOre } from './maps';
import {
  dist,
  distToTarget,
  dockTile,
  findRoute,
  nearestPassable,
  occupancy,
  passable,
  targetPoint,
  tileOf,
  type Target,
  doorTile,
  frontDir,
} from './grid';
import { next } from './rng';
import {
  BUILDINGS,
  DAMAGE_VS,
  DIFFICULTIES,
  RANKS,
  FLIGHT_TICKS,
  HARVEST_PER_SCOOP,
  HAULER_FIELD_RADIUS,
  ORE_REGROW_AMOUNT,
  ORE_REGROW_TICKS,
  ORE_SPREAD_TICKS,
  exploreTicksFor,
  pathBudgetFor,
  ORE_TILE_MAX,
  REPAIR_COST_SHARE,
  SCOOP_TICKS,
  UNITS,
  UNLOAD_PER_TICK,
  REFINERY_HOLD,
  VET_DAMAGE,
  VET_NAMES,
  VET_RELOAD,
  VET_REPAIR_SHARE,
  VET_REPAIR_TICKS,
  vetFor,
  ENGINEER_REPAIR_PER_TICK,
  ENGINEER_REPAIR_RANGE,
  CAPTURE_TICKS,
  HERO_ABILITY,
  OVERDRIVE_RELOAD,
  OVERDRIVE_SPEED,
  SNATCH_SPEED,
  MEDIC_HEAL,
  MEDIC_HEAL_TICKS,
  MEDIC_RANGE,
  MEDIC_SEEK,
  REPAIR_BAY_HP,
  REPAIR_BAY_RANGE,
  REPAIR_BAY_TICKS,
  SALVAGE_SHARE,
  SELF_REPAIR_TICKS,
  hitsAir,
  hitsGround,
  hitsNaval,
  type Category,
  type BuildingKind,
  type Owner,
  type UnitKind,
  type Weapon,
} from './rules';
import { canHit, isAir, launchAircraft, updateAircraft, type AirHooks } from './air';
// Air Command (round 9): the Jammer's field, the Air strike leaving, radar warnings.
import { airCommandStep, jamMulAt } from './aircommand';
// Infantry Command (round 10): cover, digging in, suppression, braced teams and the Marksman's camouflage.
import { bracing, countStill, infantryCommandOn, infantryStep, infantryTakenMul, suppressHit, suppressed } from './infantry';
// Armour Command (round 11): facing armour, the hull's turn, the fixed gun, mines, wrecks, the Works and smoke.
import { armourCommandOn, armourStep, armourTakenMul, backingOff, breakthroughSpeed, countVehicleStill, gunOnTarget, isVehicle, noteThreat, noteWreck, turnHull, veiled, type ArmourHooks } from './armour';
import { bailOut } from './transport';
import { HEAVY_WORKS_KINDS, MINE_DAMAGE, REVERSE_SPEED } from './rules';
// Naval Command (round 12): sea mines, the Dry Dock, damage control, Wolf packs and Fleet gunnery.
import { gunneryMul, navalCommandOn, navalCommandStep, noteStruck, wolfpackReload, type NavalHooks } from './navalcommand';
import { DOCK_KINDS, SEAMINE_DAMAGE } from './rules';
import { survivors } from './transport';
import {
  antiAirTakenMulOf,
  buildRateOf,
  damageMulOf,
  damageTakenMul,
  fieldRepairOf,
  incomeMulOf,
  infantrySpeedOf,
  kindDamageMulOf,
  reloadMulOf,
  researchStep,
  salvageOf,
  splashMulOf,
  upgradeNewUnit,
  vehicleSpeedOf,
} from './research';
import { cargoMaxOf, fitModules, moduleSpeedOf, weaponOf } from './loadout';
import { finishPlace, spawnSurvivors } from './commands';
import { menderStep } from './engineering';
import {
  abilityProblem,
  completeCapture,
  doAbility,
  evaluateMission,
  gainHeroXp,
  heroDamageMul,
  isDetected,
  killXp,
  noteDestroyed,
  noteFallen,
} from './mission';
import {
  addUnit,
  alarm,
  buildTicksFor,
  isStructure,
  log,
  maxHpOf,
  powerOf,
  producerFor,
  productionLines,
  sabotaged,
  syncSkirmishPowers,
  updateExplored,
  sideIncome,
  rankBuildRate,
  rankOf,
} from './state';
import { computerSides, enemiesOf, isAlly, isEnemy, peopleOf, sidesOf, startOf, teamOf } from './sides';
import type { Building, GameState, Projectile, QueueItem, Unit } from './types';
// round5:D. Neutral sites and tier three (fireline-round5-design.md, workstream D).
import { seenBy, sitesStep } from './sites';
// Round 6 groundwork: per-side specs and perks (fireline-round6-design.md).
import { buildingSpec, buildingSpecOf, perksFor, unitSpec, unitSpecOf } from './specs';
// round6:C. Generals (fireline-round6-design.md, workstream C).
import { auraWeapon, fieldGenerals, generalFalls, generalHas, generalsStep, inAura } from './generals';
// heroes:F2/F3. The field General's rank and morale.
import { generalKill, generalRankStep, waverReload } from './generalRank';
// heroes:F1. The field General's orders.
import { generalOrdersStep, orderDamageMul, orderSpeedMul } from './generalOrders';
import { lostAboard, transportStep } from './transport';
import { canReach, isShip, launchTile, navalStep } from './naval';
// round7:planet begin
import { planetReinforce } from './planetLinks';
// round7:planet end
// round7:review begin. The after-action review: recording (src/sim/history.ts). Reads only; never changes play.
import { noteBuildingDeath, noteKill, noteUnitDeath, recordHistory } from './history';
// round7:review end.
// round7:fortification. The Fortification line (fireline-round7-fortification.md).
import { fortificationStep, notePressure } from './fortification';
import { domeStep } from './support';
import { shelterMul, structureMaxHp } from './fortify';
// round7:structures begin. Structure upgrades and strategic structures (fireline-round7-structures.md).
import { apparentSpecOf, bunkersFallen, bunkersStep, isOutpost, levelRateOf, loadIncomeMulOf, structuresStep, unloadMulOf, upgradeTakenOf } from './structures';
import { BUNKER_DAMAGE, BUNKER_RANGE, GARRISON_BURN, SUPPRESS_RELOAD, SUPPRESS_SPEED, canHide, type UnitSpec } from './rules';
// High tiers (2026-11-28; hightiers.ts).
import { BREACH_DAMAGE, BREACH_RADIUS, DISMOUNT_TAKEN, DISMOUNT_TICKS, MELTDOWN_DAMAGE, MELTDOWN_RADIUS, SPIN_DECAY_TICKS, SPIN_MAX, SPIN_STEP } from './rules';
import { designateMul, isDismounted, promotionFor } from './hightiers';
// round7:structures end.

/** A ship after something on land, or anything on land after a ship (aircraft aside): the naval war's give-up rules apply. */
/** Supply lines: a cut-off refinery counts as this many tiles further when a hauler chooses where to unload. */
const CUT_REFINERY_PENALTY = 1000;

function crossDomain(u: Unit, t: Target): boolean {
  if (t.unit && isAir(t.unit)) return false;
  return isShip(u) !== !!(t.unit && isShip(t.unit));
}


/**
 * One tick of the battle, applied in place to a state the caller has already cloned.
 *
 * Order within a tick: production, the computer's decisions, every unit, every structure, shells
 * landing, units nudged apart, the dead removed, ore regrowth, fog, victory. Units are processed in
 * id order, always, so a replay makes the same choices.
 */

interface Ctx {
  occ: Int32Array;
  units: Map<number, Unit>;
  buildings: Map<number, Building>;
  /** Path searches still allowed this tick. Spreads the cost of a big group order over ticks. */
  pathBudget: number;
  /** Per side: true while its power is short. */
  power: boolean[];
  /** Dock pads and factory doors, which idle units step off. */
  keepClear: Set<number>;
  /** Per side: its vehicles' speed multiplier (Engine tuning), 1 without. */
  vehicleSpeed: number[];
  /** Per side: its infantry's speed multiplier (Motorised infantry), 1 without. */
  infantrySpeed: number[];
  /** What the aircraft borrow from here (air.ts). */
  air: AirHooks;
  /** Grand War G0: the units by map cell for target finding, built on first use (`nearIndex`). */
  near?: Near | null;
}

// ---- Target finding by map cell (Grand War G0, fireline-grand-war-design.md) ------------------------
//
// acquire used to test every unit on the map, so its cost grew with the square of the armies; a
// four-sided Continental game with seven hundred units spent most of its tick there. The index puts
// each unit's position in s.units into a NEAR_CELL-tile cell; a search reads only the cells round its
// square, widened by NEAR_MARGIN, and visits the candidates in s.units order, so it picks exactly the
// unit the full scan picked (ties go to the first in the list, as before). Built once a tick on first
// use; the unit loop moves each unit's entry after its update; anything that may move units outside
// the loop drops the index (`ctx.near = null`), and a units array replaced wholesale is noticed by
// identity. Units appended after the build are scanned one by one. `setNearCheck(true)` (the
// harness) runs the full scan beside every search and throws on any difference.

const NEAR_CELL = 8;
/** Tiles a unit may have moved since its entry was made (another unit's update can shift it). */
const NEAR_MARGIN = 3;

interface Near {
  arr: Unit[];
  len: number;
  cols: number;
  cells: Map<number, number[]>;
  /** Per index in arr: its cell. */
  cellOf: Int32Array;
}

let nearCheck = false;
/** The harness's exactness check: every indexed search is compared with the full scan. */
export function setNearCheck(on: boolean): void {
  nearCheck = on;
}

function nearIndex(s: GameState, ctx: Ctx): Near {
  if (ctx.near && ctx.near.arr === s.units && s.units.length >= ctx.near.len) return ctx.near;
  const cols = Math.ceil(s.mapW / NEAR_CELL) + 1;
  const cells = new Map<number, number[]>();
  const cellOf = new Int32Array(s.units.length);
  s.units.forEach((u, i) => {
    const c = Math.floor(u.y / NEAR_CELL) * cols + Math.floor(u.x / NEAR_CELL);
    cellOf[i] = c;
    const list = cells.get(c);
    if (list) list.push(i);
    else cells.set(c, [i]);
  });
  ctx.near = { arr: s.units, len: s.units.length, cols, cells, cellOf };
  return ctx.near;
}

/** After unit i of the indexed array has moved: its entry follows it. */
function nearMoved(ctx: Ctx, arr: Unit[], i: number): void {
  const n = ctx.near;
  if (!n || n.arr !== arr || i >= n.len) return;
  const u = arr[i];
  const c = Math.floor(u.y / NEAR_CELL) * n.cols + Math.floor(u.x / NEAR_CELL);
  const was = n.cellOf[i];
  if (c === was) return;
  const old = n.cells.get(was)!;
  old.splice(old.indexOf(i), 1);
  const list = n.cells.get(c);
  if (list) list.push(i);
  else n.cells.set(c, [i]);
  n.cellOf[i] = c;
}

/** Indices into s.units that may lie within `range` of (x, y), in list order. */
function nearCandidates(s: GameState, ctx: Ctx, x: number, y: number, range: number): Uint32Array {
  const n = nearIndex(s, ctx);
  const r = range + NEAR_MARGIN;
  const c0 = Math.max(0, Math.floor((x - r) / NEAR_CELL));
  const c1 = Math.floor((x + r) / NEAR_CELL);
  const r0 = Math.max(0, Math.floor((y - r) / NEAR_CELL));
  const r1 = Math.floor((y + r) / NEAR_CELL);
  let count = 0;
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= Math.min(c1, n.cols - 1); col++) count += n.cells.get(row * n.cols + col)?.length ?? 0;
  const tail = s.units.length - n.len;
  const out = new Uint32Array(count + tail);
  let k = 0;
  for (let row = r0; row <= r1; row++)
    for (let col = c0; col <= Math.min(c1, n.cols - 1); col++) {
      const list = n.cells.get(row * n.cols + col);
      if (list) for (const i of list) out[k++] = i;
    }
  // A typed array sorts numerically, and fast.
  out.subarray(0, count).sort();
  for (let i = n.len; i < s.units.length; i++) out[k++] = i;
  return out;
}

const CATEGORIES: Category[] = ['building', 'infantry', 'vehicle', 'air', 'naval'];

export function step(s: GameState): void {
  if (s.winner !== null) return;
  s.tick++;
  const ctx: Ctx = {
    occ: occupancy(s),
    units: new Map(s.units.map(u => [u.id, u])),
    buildings: new Map(s.buildings.map(b => [b.id, b])),
    pathBudget: pathBudgetFor(s.setup?.size ?? 'standard'),
    power: sidesOf(s).map(o => powerOf(s, o).low),
    keepClear: new Set(),
    // Doctrine Generals (doctrine.ts): Iron Column's speed, exactly 1 without it.
    vehicleSpeed: sidesOf(s).map(o => vehicleSpeedOf(s, o) * columnSpeedMul(s, o)),
    infantrySpeed: sidesOf(s).map(o => infantrySpeedOf(s, o)),
    air: null as unknown as AirHooks,
  };
  ctx.air = {
    lookup: id => lookup(ctx, id),
    acquire: (owner, x, y, range, w) => acquire(s, owner, x, y, range, false, w, ctx),
    fire: (owner, sx, sy, w, t, shooter, mul) => fire(s, owner, sx, sy, w, t, shooter, mul),
    nextOrder,
  };

  campaignTimers(s);
  production(s, ctx);

  // Each computer side decides every `period` ticks: side 1 on the period, sides 2 and 3 a quarter
  // and three quarters of the way through it, and side 0 (the harness's autopilot) half way.
  // 2026-12-08: a rank may set its own period (Colonel and Marshal decide every 2 ticks, rules.ts RANKS).
  const r = rankOf(s);
  const d = r && RANKS[r].period ? { period: RANKS[r].period! } : DIFFICULTIES[s.difficulty];
  for (const o of computerSides(s)) if (!(s.survival && o === 1) && s.tick % d.period === (o === 1 ? 0 : Math.floor((d.period * (o === 2 ? 1 : 3)) / 4))) runAi(s, o);
  if (s.autopilot && s.tick % DIFFICULTIES[s.autopilotDifficulty ?? s.difficulty].period === Math.floor(DIFFICULTIES[s.autopilotDifficulty ?? s.difficulty].period / 2)) runAi(s, 0);
  // The AI may have placed a structure or ordered units; refresh what it could have changed.
  ctx.occ = occupancy(s);
  ctx.buildings = new Map(s.buildings.map(b => [b.id, b]));
  ctx.units = new Map(s.units.map(u => [u.id, u]));
  const MAP_W = s.mapW;
  for (const b of s.buildings) {
    if (b.kind === 'refinery') {
      const d = dockTile(s, b);
      ctx.keepClear.add(d.x + d.y * MAP_W);
    } else if (b.kind === 'barracks' || b.kind === 'factory') {
      const door = doorTile(s, b);
      ctx.keepClear.add(door.x + door.y * MAP_W);
    }
  }

  // round6:C begin. Generals (fireline-round6-design.md): the command aura scan, one call under this line.
  generalsStep(s);
  // heroes:F1. The field General's orders: spent Hold and Charge marks taken off (generalOrders.ts).
  generalOrdersStep(s);
  // heroes:F2/F3. Waver marks run out, wavering infantry pinned, an Old soldier mending (generalRank.ts).
  generalRankStep(s);
  // heroes:F5. The command post: a General given an order walks out, one whose post is gone is thrown out (commandPost.ts).
  if (s.setup?.commandPost) postStep(s);
  // round6:C end.
  {
    const arr = s.units;
    for (let i = 0; i < arr.length; i++) {
      const u = arr[i];
      if (u.hp <= 0) continue;
      updateUnit(s, ctx, u);
      nearMoved(ctx, arr, i);
    }
  }
  // Grand War G0: what follows may move, add or replace units; the index is built again on first use.
  ctx.near = null;
  // The air war: infantry climbing into Troop Carriers, and carriers setting them down.
  transportStep(s);
  // Air Command (round 9): the Air strike's fighters leave, and radar warns side 0. A no-op without it.
  airCommandStep(s);
  // Infantry Command (round 10): suppression wears off. A no-op without it.
  infantryStep(s);
  // Armour Command (round 11): mines, wrecks, the Armour Works and smoke. A no-op without it.
  if (s.setup?.armourCommand) armourStep(s, armourHooks);
  // Naval Command (round 12): sea mines, the Dry Docks and damage control. A no-op without it.
  if (s.setup?.navalCommand) navalCommandStep(s, navalHooks);
  // round7:structures begin. Infantry going into Fortified Bunkers. A no-op without strategic structures.
  bunkersStep(s);
  // round7:structures end.
  // The naval war: Naval Yards mending the ships beside them.
  navalStep(s);
  // round6:B begin. Heroes in free play: the hero tick also runs in a skirmish with setup.heroes
  // (this condition may widen; nothing else here changes). A mission and a planet battle run it as
  // main built them; a planet battle states heroes: false, so it never enlists.
  // Spies (fireline-spies-design.md): covers blown by an enemy Spy or Intelligence Centre. No Spy, no-op.
  spiesStep(s);
  if (s.mission || s.planet) heroes(s, ctx);
  else if (heroesInPlay(s)) {
    enlistHeroes(s);
    heroes(s, ctx);
  }
  // round6:B end.
  for (const b of s.buildings) if (b.hp > 0) updateBuilding(s, ctx, b);
  // Doctrine Generals' signature powers (doctrine.ts): charging, Iron Column, Jamming, the Feint's phantoms. Only with the command.
  if (s.setup?.generalCommand) doctrineStep(s);
  // Industry (2026-11-21): Fuel Wells pump and Foundries smelt. A no-op without setup.industry.
  // Supply lines (2026-11-21): producers cut off from every yard work for their own site, and what
  // they hold flows home once they are linked again. No-ops without setup.supply.
  const cutSites = supplyOn(s) ? new Set(sidesOf(s).flatMap(o => cutOff(s, o).map(b => b.id))) : undefined;
  industryStep(
    s,
    ctx.power,
    cutSites,
    // Territory and workforce (2026-11-21): a structure without its crew stops. A no-op without it.
    territoryOn(s) ? new Set(sidesOf(s).flatMap(o => unstaffed(s, o).map(b => b.id))) : undefined,
  );
  supplyStep(s);
  // round7:structures begin. Upgrades under way, and Supply Caches mending and changing hands. No-ops with both off.
  structuresStep(s, ctx.power);
  // round7:structures end.
  // Advanced production (2026-11-22): Farms, Munitions Works, meals and Supply Trucks. No-ops without it.
  const idleCrews: ReadonlySet<number> = productionOn(s) ? new Set(sidesOf(s).flatMap(o => unstaffed(s, o).map(b => b.id))) : new Set();
  productionStep(s, ctx.power, idleCrews);
  // Production chains (2026-12-18): Plantations, Synthetic Rubber Plants, Kitchens and Assembly Plants. A no-op without them.
  chainsStep(s, ctx.power, idleCrews, cutSites);
  // Production chains: the player hears when parts run out, and what to build. A no-op without them.
  partsWarnStep(s, log);
  truckStep(s);
  // Army upkeep (2026-11-27): on the minute, every army eats and burns fuel. A no-op without it.
  upkeepStep(s, log);
  // Seasons and spoilage (2026-11-27): the season turns, food rots, hoards decay. A no-op without them.
  seasonsStep(s, log);
  // round5:D begin. Neutral sites (fireline-round5-design.md): one call into sites.ts (capture,
  // derrick income, hospital healing), under this line. A no-op without s.sites.
  sitesStep(s);
  // round5:D end.
  // Battlefield events (2026-11-28, events.ts): drops, ore strikes and the relief column. A no-op without s.events.
  eventsStep(s);
  // round7:planet begin. A planet battle on battle rules 3: reinforcement waves arrive. A no-op otherwise.
  planetReinforce(s);
  // round7:planet end
  if (s.charges?.length) chargesStep(s, chargeHooks(s));
  // heroes:E3. The Engineer's rigs (engineers.ts): those set off go up. A no-op without any.
  if (s.rigs?.length) rigsStep(s, rigHooks(s));
  // heroes:C5. The Commando's tripwires: run out, or set off by an enemy walking into one (commandos.ts).
  if (s.traps?.length) trapsStep(s, chargeHooks(s));
  // round7:fortification begin. Counter-battery and Point Defence, after every shot of the tick and
  // before any lands. A no-op in a battle without the Fortification line.
  fortificationStep(s);
  // round7:fortification end.
  // Iron Domes (support.ts): what falls inside one is brought down. A no-op without s.domes.
  domeStep(s);
  landProjectiles(s, ctx);
  separate(s, ctx);
  // High tiers: Atomic Tanks and Reactor Complexes destroyed this tick blow up before they go.
  if (s.setup?.highTiers) breaches(s);
  removeDead(s);
  // heroes:G0.5. Prisoners freed by a prison taken or destroyed, or given up for a replacement. A no-op without any.
  prisonersStep(s);
  // Skirmish powers go with the last of their structures, at once.
  syncSkirmishPowers(s);

  if (s.tick % ORE_REGROW_TICKS === 0) {
    for (let k = 0; k < s.ore.length; k++) {
      const o = s.ore[k];
      if (o > 0 && o < ORE_TILE_MAX) s.ore[k] = Math.min(ORE_TILE_MAX, o + ORE_REGROW_AMOUNT);
    }
  }
  // Round 5: on large and huge maps a worked-out field spreads back from its edges (rules.ts).
  if (s.tick % ORE_SPREAD_TICKS === 0 && (s.setup?.size ?? 'standard') !== 'standard') spreadOre(s, ctx.occ);
  if (s.tick % exploreTicksFor(s.setup?.size ?? 'standard') === 0) updateExplored(s);
  // Standing orders (autoOrders.ts): scouts to unseen ground, hunters to found structures.
  autoStep(s);
  if (s.effects.length && s.effects[0].at < s.tick - 40) s.effects = s.effects.filter(e => e.at >= s.tick - 40);

  // A mission is decided by its objectives; a skirmish by who still has structures.
  if (s.mission) evaluateMission(s);
  else {
    // Grand War (grand.ts): cities eat and grow, towns fight and pay, dominion and the time limit. A no-op otherwise.
    grandStep(s, log);
    // Grand War diplomacy (grandDiplomacy.ts): the beat. A no-op without it.
    diplomacyStep(s, log);
    // heroes:ransom. Offers over prisoners voided or lapsed, and the computer's bargains (ransom.ts). A no-op without prisoners.
    ransomStep(s);
    // Grand War trade (grandTrade.ts): convoys paid on arrival, lost ones replaced. A no-op without it.
    tradeStep(s);
    // Grand War construction (construction.ts): free workers build the sites laid. A no-op without it.
    constructionStep(s, (c, o, k, x, y) => {
      finishPlace(c, o, k, x, y);
      tell(c, o, `${BUILDINGS[k].name} is built.`, 'good');
    });
    // Hold victory (2026-11-27): the sites score on the minute, and a team at the target wins.
    if (s.winner === null) holdStep(s, log);
    // Survival (survival.ts): the waves. A no-op without it.
    if (s.winner === null) survivalStep(s, log);
    if (s.winner === null) checkVictory(s);
  }
  // round7:review begin. The after-action review: the history's sample and events (a no-op without s.history).
  if (s.history) recordHistory(s);
  // round7:review end.
}

// ---------------------------------------------------------------------------------------------
// Campaign: cooldowns, recon sweeps, heroes and demolition charges

function campaignTimers(s: GameState): void {
  if (s.powers) {
    for (const side of s.powers) {
      for (const k of Object.keys(side) as (keyof typeof side)[]) {
        const v = side[k]!;
        if (v > 0) side[k] = v - 1;
      }
    }
  }
  if (s.recon && s.recon.length && s.recon.some(r => r[3] <= s.tick)) s.recon = s.recon.filter(r => r[3] > s.tick);
}

const overdrive = (u: Unit) => u.hero?.active?.kind === 'overdrive';

function heroes(s: GameState, ctx: Ctx): void {
  for (const u of s.units) {
    const h = u.hero;
    if (!h || u.hp <= 0) continue;
    if (h.abilityCd > 0) h.abilityCd--;
    // Hero talents: field repairs, a little health back every second (rules.ts TALENT_REGEN_PER_SECOND).
    if (h.talents && s.tick % TICKS_PER_SECOND === 0 && hasTalent(u, 'regen')) {
      const max = maxHpOf(u);
      if (u.hp < max) u.hp = Math.min(max, u.hp + Math.max(1, Math.round(max * TALENT_REGEN_PER_SECOND)));
    }
    // The Ace: a lapsed give-away, the repaint, and her dread while painted (ace.ts).
    if (u.kind === 'ace') aceTick(s, u, v => credit(s, u.owner, v.owner, u, { unit: v }));
    // The Commando: a satchel back, and a charge being planted (commandos.ts, C1).
    else if (u.kind === 'commando') commandoTick(s, u);
    const a = h.active;
    if (a?.kind === 'overdrive' && s.tick >= a.until) delete h.active;
    else if (a?.kind === 'capture') {
      const b = ctx.buildings.get(a.target);
      const moved = u.order.type !== 'idle' || u.path.length > 0;
      // Hurt by anything (a shell, a mine, a burst, a bomb) since it began: interrupted (G0.1). Healed: the mark rises.
      const hurt = a.hp !== undefined && u.hp < a.hp;
      if (a.hp !== undefined && u.hp > a.hp) a.hp = u.hp;
      if (!b || b.hp <= 0 || isAlly(s, b.owner, u.owner) || moved || hurt || distToTarget(u.x, u.y, { building: b }) > HERO_ABILITY.engineer.range + 0.6) {
        delete h.active;
        tell(s, u.owner, 'Capture interrupted.', 'bad');
      } else {
        const n = Math.round(a.progress * CAPTURE_TICKS) + 1;
        a.progress = Math.min(1, n / CAPTURE_TICKS);
        if (n >= CAPTURE_TICKS) completeCapture(s, u, b);
      }
    }
    // The Engineer patches up friendly vehicles beside him, and sweeps his side's structures (engineers.ts, E2).
    if (u.kind === 'engineer') {
      // heroes:E3. Rigging his own structure or defusing an enemy's rig.
      if (h.active?.kind === 'rig' || h.active?.kind === 'unrig' || /* heroes:E5 */ h.active?.kind === 'reverse') engineerTick(s, u);
      // heroes:E4. A sandbag line he is raising.
      if (h.works) worksStep(s, u);
      engineerSweepStep(s, u);
      engineerSearchStep(s, u);
      for (const v of s.units) {
        if (v.owner !== u.owner || v.hp <= 0 || UNITS[v.kind].category !== 'vehicle') continue;
        const max = maxHpOf(v);
        if (v.hp >= max || dist(u.x, u.y, v.x, v.y) > ENGINEER_REPAIR_RANGE) continue;
        v.hp = Math.min(max, v.hp + ENGINEER_REPAIR_PER_TICK);
      }
    }
  }
}

/** The Commando's remote charges (commandos.ts, C1): dead ones dropped, those set off going off. */
const chargeHooks = (s: GameState) => ({
  // The Commando's side takes the kill, and he the credit while he stands.
  credit: (side: Owner, b: Building, commando: Unit | undefined) => credit(s, side, b.owner, commando && commando.hp > 0 && commando.owner === side ? commando : undefined, { building: b }),
  alarm: (owner: Owner) => alarmTo(s, owner, 'base', 'Our base is under attack.', 300),
  // heroes:C2. A unit lost on a blown bridge: a kill for the Commando's side when it is an enemy's.
  kill: (side: Owner, v: Unit, commando: Unit | undefined) => {
    if (isEnemy(s, side, v.owner)) credit(s, side, v.owner, commando && commando.hp > 0 && commando.owner === side ? commando : undefined, { unit: v });
  },
});

// heroes:E3 begin.
/** The Engineer's rigs (engineers.ts): an enemy hurt as by a shell of the rigging side, the kill booked as any other. */
const rigHooks = (s: GameState) => ({
  hurt: (side: Owner, killer: Unit | undefined, v: Unit, damage: number) => {
    const p: Projectile = { id: 0, owner: side, weapon: 'artillery', fromX: v.x, fromY: v.y, toX: v.x, toY: v.y, firedAt: s.tick, hitAt: s.tick, target: 0, damage, splash: 0, shooter: killer?.id ?? 0 };
    hurt(s, { unit: v }, damage, p, killer?.id ?? 0);
  },
});
// heroes:E3 end.

/** A kill: the sides' tallies, and the killer's rank and (for a hero) experience. */
function credit(s: GameState, by: Owner, victimOwner: Owner, killer: Unit | undefined, t: Target): void {
  // round7:review begin. The after-action review: the kill, for the history (reads only).
  if (s.history) noteKill(s, by, victimOwner, killer, t);
  // round7:review end.
  s.players[by].stats.killed++;
  s.players[victimOwner].stats.lost++;
  // heroes:D2. A side's first enemy structure opens its first doctrine talent (doctrineTalents.ts). Only with the command.
  if (t.building && s.setup?.generalCommand && isStructure(t.building)) talentStructureKill(s, by);
  // heroes:D4. A field General killed by his doctrine's rival (rivals.ts). Only with the command.
  if (t.unit && t.unit.kind === 'general' && s.setup?.generalCommand) rivalKill(s, by, victimOwner);
  // heroes:D5. Renown in a Grand War begun with field Generals (renown.ts): absent, nothing.
  if (s.grand?.renown) creditRenown(s, by, victimOwner, killer, t);
  // Salvage crews (development lines): paid for every enemy vehicle or aircraft destroyed.
  if (t.unit && salvageOf(s, by)) {
    const cat = UNITS[t.unit.kind].category;
    if (cat === 'vehicle' || cat === 'air') s.players[by].credits += Math.floor(SALVAGE_SHARE * unitSpecOf(s, t.unit).cost);
  }
  if (!killer) return;
  killer.kills++;
  // heroes:F2. A kill inside a General's aura earns him merit (and, with Old soldier, counts twice). Generals on only.
  if (killer.aura !== undefined && t.unit) generalKill(s, killer, t.unit);
  const rank = vetFor(killer.kills);
  if (rank > killer.vet) {
    killer.vet = rank;
    tell(s, killer.owner, `${unitSpecOf(s, killer).name} promoted to ${VET_NAMES[rank]}.`, 'good');
  }
  if (killer.hero) gainHeroXp(s, killer, t.building ? killXp(t.building, true) : killXp(t.unit!, false));
  // The Ace: a kill mark for each enemy unit (ace.ts).
  if (killer.kind === 'ace' && killer.hero && t.unit) aceMark(s, killer, t.unit);
}

// ---------------------------------------------------------------------------------------------
// Production

function production(s: GameState, ctx: Ctx): void {
  for (const owner of sidesOf(s)) {
    const p = s.players[owner];
    const perks = perksFor(s, owner);
    // round6:C begin. Generals: a doctrine's build speed on some kinds alone (Hale's turrets) may refine this.
    const perk = perks ? perks.buildSpeedMul : 1;
    // round6:C end.
    // Difficulty levels (2026-11-29): a computer side builds at its rank's speed (1 without a rank).
    const rankRate = rankBuildRate(s, owner);
    const rate = (ctx.power[owner] ? 0.5 : 1) * (rankRate !== 1 ? perk * rankRate : perk);
    // Advanced production: research waits for a crewed Research Lab.
    if (p.research && labWorking(s, owner)) researchStep(s, owner, ctx.power[owner]);
    for (const cat of CATEGORIES) {
      // Units: one line per producer, each working its own item (productionLines, state.ts).
      if (cat !== 'building') {
        const q = p.queues[cat];
        if (!q?.length) continue;
        const lines = productionLines(s, owner, cat);
        if (!lines.length) continue;
        const assembly = buildRateOf(s, owner, cat);
        // The items on the lines this tick, taken before any comes out (the next starts next tick).
        // Armour Command (round 11): the Works-only kinds go to an Armour Works line, never another.
        // Naval Command (round 12): likewise the Dock-only kinds to a Dry Dock line.
        const pairs =
          cat === 'vehicle' && s.setup?.armourCommand && armourCommandOn(s)
            ? worksPairs(q, lines)
            : cat === 'naval' && s.setup?.navalCommand && navalCommandOn(s)
              ? worksPairs(q, lines, DOCK_KINDS, 'drydock')
              : null;
        const active = pairs ? pairs.map(pr => pr[0]) : q.slice(0, lines.length);
        active.forEach((item, i) => {
          const producer = pairs ? pairs[i][1] : lines[i];
          const total = buildTicksFor(s, owner, item.kind);
          if (item.progress >= total) {
            spawnFromQueue(s, ctx, owner, cat, item, producer);
            return;
          }
          // Territory and workforce: a producer without its crew builds nothing, like one a Spy has stopped.
          if (sabotaged(s, producer) || !staffed(s, producer)) return;
          // round7:structures begin. A producer raised a level works faster (1 at level 1).
          const lr = levelRateOf(producer);
          if (lr !== 1) {
            item.progress = Math.min(total, item.progress + (assembly !== 1 ? rate * assembly : rate) * lr);
            if (item.progress >= total) spawnFromQueue(s, ctx, owner, cat, item, producer);
            return;
          }
          // round7:structures end.
          item.progress = Math.min(total, item.progress + (assembly !== 1 ? rate * assembly : rate));
          if (item.progress >= total) spawnFromQueue(s, ctx, owner, cat, item, producer);
        });
        continue;
      }
      // A mission's players have no air queue.
      const head = p.queues[cat]?.[0];
      if (!head) continue;
      const total = buildTicksFor(s, owner, head.kind);
      // Structures: one at a time, finished and waiting to be placed.
      if (head.progress >= total) continue;
      const producer = producerFor(s, owner, cat);
      if (!producer || sabotaged(s, producer)) continue;
      // Assembly lines (development lines): every queue but the building one.
      const assembly = buildRateOf(s, owner, cat);
      // round7:structures begin. A Command Yard (or Field Yard) raised a level builds faster.
      const yardRate = levelRateOf(producer);
      if (yardRate !== 1) head.progress = Math.min(total, head.progress + (assembly !== 1 ? rate * assembly : rate) * yardRate);
      else
      // round7:structures end.
      head.progress = Math.min(total, head.progress + (assembly !== 1 ? rate * assembly : rate));
      if (head.progress >= total) tell(s, owner, `${nameOf(s, owner, head.kind)} ready. Choose where to place it.`, 'good');
    }
  }
}

const nameOf = (s: GameState, owner: Owner, kind: BuildingKind | UnitKind): string =>
  kind in UNITS ? unitSpec(s, owner, kind as UnitKind).name : buildingSpec(s, owner, kind as BuildingKind).name;

/**
 * Armour Command (round 11): the vehicle queue's items on its lines this tick. An Armour Works line
 * takes the first Works-only item (HEAVY_WORKS_KINDS) and failing that the first other one; every
 * other line the first item that is not Works-only. Each item on one line at most.
 */
function worksPairs(q: QueueItem[], lines: Building[], only: readonly UnitKind[] = HEAVY_WORKS_KINDS, at: BuildingKind = 'armourworks'): [QueueItem, Building][] {
  const used = new Set<number>();
  const out: [QueueItem, Building][] = [];
  const isWorks = (it: QueueItem) => (only as readonly string[]).includes(it.kind);
  for (const b of lines) {
    let pick = -1;
    if (b.kind === at) {
      pick = q.findIndex((it, i) => !used.has(i) && isWorks(it));
      if (pick < 0) pick = q.findIndex((_, i) => !used.has(i));
    } else pick = q.findIndex((it, i) => !used.has(i) && !isWorks(it));
    if (pick < 0) continue;
    used.add(pick);
    out.push([q[pick], b]);
  }
  return out;
}

/** Naval Command (round 12): the hooks navalCommandStep calls. A sea mine going off is a hit like any other (hurt). */
const navalHooks: NavalHooks = {
  boom: (s, u, m) =>
    hurt(s, { unit: u }, SEAMINE_DAMAGE, { id: 0, owner: m.owner, weapon: 'seamine', fromX: m.x, fromY: m.y, toX: u.x, toY: u.y, firedAt: s.tick, hitAt: s.tick, target: u.id, damage: SEAMINE_DAMAGE, splash: 0, shooter: 0 }, 0),
  log: (s, text, tone) => log(s, text, tone),
};

/** Armour Command (round 11): the hooks armourStep calls. A mine going off is a hit like any other (hurt). */
const armourHooks: ArmourHooks = {
  boom: (s, u, m) =>
    hurt(s, { unit: u }, MINE_DAMAGE, { id: 0, owner: m.owner, weapon: 'mine', fromX: m.x, fromY: m.y, toX: u.x, toY: u.y, firedAt: s.tick, hitAt: s.tick, target: u.id, damage: MINE_DAMAGE, splash: 0, shooter: 0 }, 0),
  log: (s, text, tone) => log(s, text, tone),
};

/** Takes a finished item off its queue (wherever it stands in it now). */
function takeItem(s: GameState, owner: Owner, cat: Category, item: QueueItem): QueueItem {
  const q = s.players[owner].queues[cat];
  q.splice(q.indexOf(item), 1);
  return item;
}

/** A finished item comes out of the structure whose line built it. */
function spawnFromQueue(s: GameState, ctx: Ctx, owner: Owner, cat: Category, item: QueueItem, producer: Building): void {
  if (cat === 'air') {
    // Aircraft lift off the Helipad itself: no door, no ground to clear.
    const head = takeItem(s, owner, cat, item);
    const a = addUnit(s, owner, head.kind as UnitKind, producer.x + 1, producer.y + 1);
    launchAircraft(s, a, producer);
    upgradeNewUnit(s, a);
    // High tiers: Battlefield Command's field promotion (0 without one).
    a.vet = Math.max(a.vet, promotionFor(s, owner), UNITS[a.kind].startVet ?? 0);
    ctx.units.set(a.id, a);
    s.players[owner].stats.trained++;
    if (producer.rally) a.order = { type: 'move', x: producer.rally.x, y: producer.rally.y };
    tell(s, owner, `${unitSpecOf(s, a).name} ready.`);
    return;
  }
  // Ships come out on the open water nearest the Naval Yard; everything else at the door.
  const door = doorTile(s, producer);
  const ex = door.x + 0.5;
  const ey = door.y + 0.5;
  const k = cat === 'naval' ? launchTile(s, ctx.occ, producer) : nearestPassable(s, ctx.occ, ex, ey, 5);
  if (k < 0) return; // Exit blocked: stays finished on its line and tries next tick.
  const head = takeItem(s, owner, cat, item);
  const kind = head.kind as UnitKind;
  const MAP_W = s.mapW;
  // Forged orders (spies.ts): a War Factory a Spy has been into may build this one for his side.
  // Never a hero: one forged Ace gave a side two of them (drive-heroes "never more than one", seed b); the orders wait for the next vehicle.
  const to = producer.forged && !UNITS[kind].hero ? forgedFor(s, producer, owner) : owner;
  const u = addUnit(s, to, kind, (k % MAP_W) + 0.5, ((k / MAP_W) | 0) + 0.5);
  u.fx = 0;
  u.fy = frontDir(s, to);
  upgradeNewUnit(s, u);
  fitModules(u, head.modules);
  // High tiers: Battlefield Command's field promotion (0 without one).
  u.vet = Math.max(u.vet, promotionFor(s, to), UNITS[u.kind].startVet ?? 0);
  ctx.units.set(u.id, u);
  s.players[to].stats.trained++;
  if (to !== owner) {
    // Forged: it makes for its new side's yard (a Hauler goes to work for it).
    tellForged(s, owner, to, unitSpecOf(s, u).name);
    if (kind === 'hauler') u.order = { type: 'harvest', phase: 'seek', tile: -1, refinery: 0 };
    else {
      const home = startOf(s, to);
      u.order = { type: 'move', x: home.x + 0.5, y: home.y + 0.5 };
    }
    return;
  }
  if (kind === 'hauler') {
    u.order = { type: 'harvest', phase: 'seek', tile: -1, refinery: 0 };
  } else if (producer.rally) {
    u.order = { type: 'move', x: producer.rally.x, y: producer.rally.y };
  } else {
    // Step clear of the door.
    u.order = { type: 'move', x: u.x, y: Math.max(0.5, Math.min(u.y + 1.5 * frontDir(s, owner), s.mapH - 0.5)) };
  }
  tell(s, owner, `${unitSpec(s, owner, kind).name} ready.`);
}

// ---------------------------------------------------------------------------------------------
// Movement

// round6:D. Formations and squads: keep pace (fireline-round6-design.md).
import { squadPace } from './formations';
import { tell, alarmTo } from './state';

function stepAlong(s: GameState, ctx: Ctx, u: Unit, tx: number, ty: number, popOnArrive: boolean): boolean {
  const speed = unitSpecOf(s, u).speed;
  let sp = overdrive(u) ? speed * OVERDRIVE_SPEED : speed;
  // Engine tuning (research): vehicles only.
  const tuned = ctx.vehicleSpeed[u.owner];
  if (tuned !== 1 && UNITS[u.kind].category === 'vehicle') sp *= tuned;
  // Motorised infantry (research) and the Extra fuel tank (a module).
  const marched = ctx.infantrySpeed[u.owner];
  if (marched !== 1 && UNITS[u.kind].category === 'infantry') sp *= marched;
  if (u.modules) {
    const fuel = moduleSpeedOf(u);
    if (fuel !== 1) sp *= fuel;
  }
  // The Ace's platoon (ace.ts, A3): a member near her keeps up with her Overdrive.
  if (u.platoon !== undefined) sp *= platoonSpeedMul(s, u);
  // round6:D begin. Formations and squads: a squad member's speed capped at its squad's slowest
  // (one lookup; no pathing change). After every other speed, so the cap is the last word; the
  // squad's pace counts the same research and modules (formations.ts, paceOf). Nothing else in
  // stepAlong changes.
  if (u.squad !== undefined) sp = squadPace(s, ctx.units, ctx.occ, u, sp, tuned);
  // round6:D end.
  // Infantry Command (round 10): a pinned-down soldier crawls (u.suppress exists only with it).
  if (u.suppress !== undefined && suppressed(u)) sp *= SUPPRESS_SPEED;
  // heroes:F1. The field General's Hold the line (half speed) or Charge (faster); generalOrders.ts.
  if (u.holdUntil !== undefined || u.chargeUntil !== undefined) sp *= orderSpeedMul(s, u);
  // heroes:C6. The Commando carrying a captive goes at SNATCH_SPEED of his pace.
  if (u.hero?.active?.kind === 'carry') sp *= SNATCH_SPEED;
  // heroes:D6. Reyes's Ambush slows the enemy inside it (doctrine.ts); 1 without an effect in force.
  if (s.doctrineFx) sp *= ambushSpeedMul(s, u);
  // Armour Command (round 11): Breakthrough's vehicles on an attack-move (1 without it).
  if (s.setup?.armourCommand && u.order.type === 'attackMove') {
    const bt = breakthroughSpeed(s, u);
    if (bt !== 1) sp *= bt;
  }
  // Ships keep to open water (the naval layer); everything else to land.
  const sea = isShip(u);
  const dx = tx - u.x;
  const dy = ty - u.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  // Armour Command (round 11): a vehicle falling back under fire reverses, front to the threat, slower
  // (armour.ts backingOff; only Armour Command sets u.threat).
  let reversing = false;
  if (u.threat !== undefined && s.setup?.armourCommand) {
    reversing = backingOff(s, u, dx, dy, d);
    if (reversing) sp *= REVERSE_SPEED;
  }
  let nx: number;
  let ny: number;
  let arrived = false;
  if (d <= sp) {
    nx = tx;
    ny = ty;
    arrived = true;
  } else {
    nx = u.x + (dx / d) * sp;
    ny = u.y + (dy / d) * sp;
  }
  // Look a little further than one step as well: a unit creeping toward a tile that has been
  // blocked since its path was planned would otherwise keep taking clean steps inside its own tile
  // and never notice.
  const look = Math.min(d, Math.max(sp, 0.45));
  const lx = d > 0.0001 ? u.x + (dx / d) * look : nx;
  const ly = d > 0.0001 ? u.y + (dy / d) * look : ny;
  if (!passable(s, ctx.occ, Math.floor(nx), Math.floor(ny), sea) || !passable(s, ctx.occ, Math.floor(lx), Math.floor(ly), sea)) {
    // Paths are smoothed between tile centres, so a unit standing off-centre can clip the corner
    // of a blocked tile on a straight run. Slide along whichever axis is open; failing that, step
    // back toward the centre of the tile it stands on, from where the smoothed line is clear.
    // Without this a hauler could re-path to the same line forever and never move. The stuck
    // count still rises while it slides, so a path that a new structure has cut is re-planned:
    // only a clean step along the path clears it.
    const cx = Math.floor(u.x) + 0.5;
    const cy = Math.floor(u.y) + 0.5;
    const minSlide = sp * 0.25;
    if (Math.abs(nx - u.x) >= minSlide && passable(s, ctx.occ, Math.floor(nx), Math.floor(u.y), sea)) u.x = nx;
    else if (Math.abs(ny - u.y) >= minSlide && passable(s, ctx.occ, Math.floor(u.x), Math.floor(ny), sea)) u.y = ny;
    else {
      const cd = dist(u.x, u.y, cx, cy);
      if (cd > 0.01) {
        const m = Math.min(sp, cd);
        u.x += ((cx - u.x) / cd) * m;
        u.y += ((cy - u.y) / cd) * m;
      }
    }
    u.stuck++;
    if (u.stuck > 8) {
      u.path = [];
      u.pathGoal = -1;
      u.stuck = 0;
    }
    return false;
  }
  u.x = nx;
  u.y = ny;
  u.stuck = 0;
  // High tiers: a Mechanised Infantry carrier on the move has its squad aboard.
  if (u.settled !== undefined) u.settled = 0;
  if (d > 0.0001) {
    u.fx = reversing ? -dx / d : dx / d;
    u.fy = reversing ? -dy / d : dy / d;
  }
  if (arrived && popOnArrive) u.path.shift();
  return arrived;
}

/**
 * Moves a unit toward (gx, gy). Returns true once it has arrived, or once it has got as close as
 * the ground allows. Paths are computed lazily and re-computed when the goal moves.
 */
function travel(s: GameState, ctx: Ctx, u: Unit, gx: number, gy: number): boolean {
  const sea = isShip(u);
  // A ship sent inland goes to the nearest water within reach of the point.
  const goal = nearestPassable(s, ctx.occ, gx, gy, sea ? 10 : 6, sea);
  if (goal < 0) return true;
  const MAP_W = s.mapW;
  const here = tileOf(s, u);
  if (here === goal && u.path.length === 0) {
    // Last stretch inside the goal tile: walk straight to the point if it is in this tile.
    const inTile = Math.floor(gx) + Math.floor(gy) * MAP_W === goal;
    const px = inTile ? gx : (goal % MAP_W) + 0.5;
    const py = inTile ? gy : ((goal / MAP_W) | 0) + 0.5;
    if (dist(u.x, u.y, px, py) < 0.05) return true;
    stepAlong(s, ctx, u, px, py, false);
    return dist(u.x, u.y, px, py) < 0.05;
  }
  const goalMoved = u.pathGoal !== goal;
  if (goalMoved && (u.pathGoal === -1 || s.tick - u.pathTick >= 6 || u.path.length === 0)) {
    if (ctx.pathBudget <= 0) return false;
    ctx.pathBudget--;
    const route = findRoute(s, ctx.occ, here, goal, sea);
    u.path = route.path;
    u.pathGoal = goal;
    u.pathTick = s.tick;
    // A leg of a longer route (regions.ts, the largest maps only): walk it, then ask again.
    if (route.leg) u.pathLeg = true;
    else if (u.pathLeg) delete u.pathLeg;
    if (!u.path.length && !route.leg) return true;
  }
  if (!u.path.length) {
    if (!u.pathLeg) return true; // A partial path has run out: as close as we can get.
    // A leg walked: the next one is worked out on the next tick.
    delete u.pathLeg;
    u.pathGoal = -1;
    return false;
  }
  const k = u.path[0];
  stepAlong(s, ctx, u, (k % MAP_W) + 0.5, ((k / MAP_W) | 0) + 0.5, true);
  return false;
}

/**
 * heroes:C6. A captive's tick: true (he does nothing) while his Commando stands carrying him; otherwise the
 * mark is dropped and false, and he goes on as any unit.
 */
function heldStill(s: GameState, ctx: Ctx, u: Unit): boolean {
  const k = ctx.units.get(u.heldBy!);
  const a = k && k.hp > 0 ? k.hero?.active : undefined;
  if (a?.kind === 'carry' && a.target === u.id) {
    u.engage = 0;
    return true;
  }
  delete u.heldBy;
  return false;
}

function halt(u: Unit): void {
  u.path = [];
  u.pathGoal = -1;
}

/** The current order is done (arrived, or its target is gone): start the next queued one, or idle. */
function nextOrder(u: Unit): void {
  const q = u.queue.length ? u.queue[0] : null;
  if (q) {
    u.queue = u.queue.slice(1);
    u.order = { ...q };
    u.engage = q.type === 'attack' ? q.target : 0;
  } else {
    u.order = { type: 'idle' };
    u.engage = 0;
  }
  halt(u);
}

// ---------------------------------------------------------------------------------------------
// Targets

function lookup(ctx: Ctx, id: number): Target | null {
  const u = ctx.units.get(id);
  if (u && u.hp > 0) return { unit: u };
  const b = ctx.buildings.get(id);
  if (b && b.hp > 0) return { building: b };
  return null;
}

/**
 * Enemy structures side 0's units never pick for themselves: the kinds an unfinished primary capture or
 * infiltrate objective names. Attack-moving through Orlen Yard in Borrowed Steel shot the War Factory down
 * before the Engineer reached it, and with the factory gone the mission could never be won. An
 * explicit attack order on one still goes through.
 */
function sparedKinds(s: GameState): BuildingKind[] | null {
  const m = s.mission;
  if (!m) return null;
  let out: BuildingKind[] | null = null;
  for (const o of m.objectives) if ((o.spec.kind === 'capture' || o.spec.kind === 'infiltrate') && !o.done && !o.failed) (out ??= []).push(o.spec.building);
  return out;
}

/**
 * Nearest enemy within range, preferring things that shoot back over things that do not. Only what
 * the weapon can reach: aircraft when it hits the air (hitsAir), the ground when it hits the ground.
 */
function acquire(s: GameState, owner: Owner, x: number, y: number, range: number, unitsOnly: boolean, w: Weapon, ctx?: Ctx): number {
  const air = hitsAir(w);
  const ground = hitsGround(w);
  const naval = hitsNaval(w);
  let best = 0;
  let bestScore = Infinity;
  const consider = (e: Unit): void => {
    // The cheapest test first: anything outside the square round the range is out of it. (Only
    // filters are reordered, so the pick is the same; it matters on vast maps' bigger armies.)
    const ex = e.x - x;
    const ey = e.y - y;
    if (ex > range || ex < -range || ey > range || ey < -range) return;
    // Grand War: anyone not at war with the side is left alone (with no diplomacy, its own team).
    if (e.hp <= 0 || !isEnemy(s, owner, e.owner)) return;
    const cat = UNITS[e.kind].category;
    // High tiers: the Stratos flies above every weapon.
    if (UNITS[e.kind].untouchable) return;
    // heroes:F5. A General in his command post is out of the fight (commandPost.ts).
    if (e.posted !== undefined) return;
    if (cat === 'air' ? !air : cat === 'naval' ? !naval : !ground) return;
    const d = dist(x, y, e.x, e.y);
    if (d > range) return;
    // A Spy nobody has spotted is never picked as a target.
    if ((e.kind === 'spy' || canHide(e.kind) || aceAfoot(e) || (s.smokes !== undefined && veiled(s, e))) && !seenBy(s, e, owner)) return;
    let score = d + (unitSpecOf(s, e).weapon ? 0 : 1.5);
    // The Ace (ace.ts): a computer side goes for an enemy Ace it knows; in plain colours she is any Tank.
    if (e.kind === 'ace') score -= aceFocusBonus(s, owner, e);
    if (score < bestScore) {
      bestScore = score;
      best = e.id;
    }
  };
  if (ctx) {
    for (const i of nearCandidates(s, ctx, x, y, range)) consider(s.units[i]);
    if (nearCheck) {
      const got = best;
      best = 0;
      bestScore = Infinity;
      for (const e of s.units) consider(e);
      if (got !== best) throw new Error(`acquire by cell picked ${got}, the full scan ${best} (tick ${s.tick}, at ${x}, ${y}, range ${range})`);
    }
  } else for (const e of s.units) consider(e);
  if (unitsOnly || !ground) return best;
  const spare = owner === 0 ? sparedKinds(s) : null;
  for (const b of s.buildings) {
    if (b.hp <= 0 || !isEnemy(s, owner, b.owner)) continue;
    if (spare && spare.includes(b.kind)) continue;
    const d = distToTarget(x, y, { building: b });
    if (d > range) continue;
    // round7:structures: an armed-looking Decoy is picked as an armed structure (apparentSpecOf: the spec itself otherwise).
    const score = d + (apparentSpecOf(s, b, owner).weapon ? 0.5 : 3);
    if (score < bestScore) {
      bestScore = score;
      best = b.id;
    }
  }
  return best;
}

function fire(s: GameState, owner: Owner, sx: number, sy: number, w: Weapon, t: Target, shooter: number, damageMul = 1, from?: UnitSpec): void {
  // Weapon calibration (research): every weapon of the side.
  const calibrated = damageMulOf(s, owner);
  if (calibrated !== 1) damageMul *= calibrated;
  // HEAT rounds (development lines): shells and rockets.
  const heat = kindDamageMulOf(s, owner, w.kind);
  if (heat !== 1) damageMul *= heat;
  // Air Command (round 9): anti-air fired from inside an enemy Jammer's field hits softer. Only a shot
  // at an aircraft, and only with Air Command (no Jammer can exist without it).
  if (t.unit && s.setup?.airCommand && hitsAir(w) && isAir(t.unit)) {
    const jam = jamMulAt(s, owner, sx, sy);
    if (jam !== 1) damageMul *= jam;
  }
  const tp = targetPoint(t);
  let toX = tp.x;
  let toY = tp.y;
  let flight = FLIGHT_TICKS[w.kind];
  if (w.kind === 'artillery') {
    const d = dist(sx, sy, toX, toY);
    flight += Math.round(d * 0.5);
    // Shells scatter a little, and land where the target was, not where it has gone.
    const a = next(s.rngSeed);
    const b = next(a.seed);
    s.rngSeed = b.seed;
    toX += (a.value - 0.5) * 0.9;
    toY += (b.value - 0.5) * 0.9;
  }
  s.effects.push({ id: s.nextId++, kind: 'muzzle', x: sx, y: sy, x2: toX, y2: toY, at: s.tick, size: 0, weapon: w.kind });
  const p: Projectile = {
    id: s.nextId++,
    owner,
    weapon: w.kind,
    fromX: sx,
    fromY: sy,
    toX,
    toY,
    firedAt: s.tick,
    hitAt: s.tick + flight,
    target: t.unit ? t.unit.id : t.building!.id,
    damage: damageMul === 1 ? w.damage : w.damage * damageMul,
    splash: splashOf(s, owner, w),
    shooter,
  };
  // Infantry Command (round 10): a weapon team's suppression and a Shock Trooper's burn ride on the
  // shot (only these kinds set them, and they exist only with it).
  if (from) {
    if (from.suppress) p.suppress = from.suppress;
    if (from.burnsGarrison) p.burn = true;
  }
  if (flight === 0) hit(s, p, shooter);
  else s.projectiles.push(p);
}

/** A weapon's splash radius as this side fires it (High-explosive fill widens it). */
function splashOf(s: GameState, owner: Owner, w: Weapon): number {
  const r = w.splash ?? 0;
  if (!r) return r;
  const he = splashMulOf(s, owner);
  return he !== 1 ? r * he : r;
}

function hit(s: GameState, p: Projectile, shooter = 0): void {
  if (p.splash > 0) {
    // Splash spares the firing side and its allies. Anti-air splash reaches only aircraft; every
    // other splash (bombs included) only the ground.
    const antiAir = p.weapon === 'flak' || p.weapon === 'aamissile';
    for (const u of s.units) {
      if (u.hp <= 0 || !isEnemy(s, p.owner, u.owner)) continue;
      if ((UNITS[u.kind].category === 'air') !== antiAir) continue;
      if (UNITS[u.kind].untouchable || u.posted !== undefined) continue;
      const d = dist(p.toX, p.toY, u.x, u.y);
      if (d > p.splash) continue;
      hurt(s, { unit: u }, p.damage * (1 - (0.5 * d) / p.splash), p, shooter);
    }
    for (const b of s.buildings) {
      if (antiAir) break;
      if (b.hp <= 0 || !isEnemy(s, p.owner, b.owner)) continue;
      const d = distToTarget(p.toX, p.toY, { building: b });
      if (d > p.splash) continue;
      // round7:fortification: Hardened shelters (1 without them, and the product is not taken).
      const shelter = shelterMul(s, b, p.weapon);
      hurt(s, { building: b }, shelter === 1 ? p.damage * (1 - (0.5 * d) / p.splash) : p.damage * (1 - (0.5 * d) / p.splash) * shelter, p, shooter);
    }
  } else {
    const u = s.units.find(v => v.id === p.target && v.hp > 0);
    const b = u ? undefined : s.buildings.find(v => v.id === p.target && v.hp > 0);
    // Only bullets and anti-air reach an aircraft; anti-air reaches nothing else.
    const airShot = p.weapon === 'flak' || p.weapon === 'aamissile';
    const torpedo = p.weapon === 'torpedo';
    const cat = u ? UNITS[u.kind].category : null;
    if (u && (cat === 'air' ? !airShot && p.weapon !== 'bullet' : cat === 'naval' ? airShot : airShot || torpedo)) {
      // Missed: it cannot touch that (a torpedo touches ships alone).
    } else if (b && (airShot || torpedo)) {
      // Nor a structure.
    } else if (u) hurt(s, { unit: u }, p.damage, p, shooter);
    else if (b) hurt(s, { building: b }, p.damage, p, shooter);
  }
  if (p.weapon === 'bomb') s.effects.push({ id: s.nextId++, kind: 'bomb', x: p.toX, y: p.toY, at: s.tick, size: p.splash, weapon: p.weapon });
  else if (p.weapon !== 'bullet')
    s.effects.push({ id: s.nextId++, kind: 'boom', x: p.toX, y: p.toY, at: s.tick, size: p.weapon === 'missile' ? 2 : p.weapon === 'cruise' ? 1 : 0, weapon: p.weapon });
}

function hurt(s: GameState, t: Target, raw: number, p: Projectile, shooter: number): void {
  // heroes:F5. Nothing reaches a General in his command post (commandPost.ts); the field exists only with the post on.
  if (t.unit && t.unit.posted !== undefined) return;
  const armor = t.unit ? unitSpecOf(s, t.unit).armor : 'building';
  // Armour forks, armoured cockpits and smoke (development lines).
  if (t.unit) {
    const taken = damageTakenMul(s, t.unit, p.weapon);
    if (taken !== 1) raw *= taken;
    // Infantry Command (round 10): cover and digging in (1 without it, and the product is not taken).
    if (s.setup?.infantryCommand) {
      const dug = infantryTakenMul(s, t.unit, p.weapon, p.splash > 0);
      if (dug !== 1) raw *= dug;
    }
    // Armour Command (round 11): facing armour, Hull-down, Side skirts, Breakthrough (1 without it).
    if (s.setup?.armourCommand) {
      const arc = armourTakenMul(s, t.unit, p);
      if (arc !== 1) raw *= arc;
      noteThreat(s, t.unit, p);
    }
  }
  // Naval Command (round 12): a ship remembers the hit (damage control), and Fleet gunnery's ships hit
  // the shore harder (1 without it).
  if (s.setup?.navalCommand) {
    if (t.unit) noteStruck(s, t.unit);
    const gun = gunneryMul(s, t.unit, p);
    if (gun !== 1) raw *= gun;
  }
  // Countermeasures (research): anti-air does less to the side's aircraft.
  if (armor === 'aircraft' && (p.weapon === 'flak' || p.weapon === 'aamissile')) raw *= antiAirTakenMulOf(s, t.unit!.owner);
  // round7:structures: a structure with an upgrade under way takes more (UPGRADE_DAMAGE_TAKEN).
  if (t.building?.upgrade) raw *= upgradeTakenOf(t.building);
  // Doctrine Generals (doctrine.ts): Hale's Last Stand on its side's own ground (1 without it, and the product is not taken).
  if (s.doctrineFx) {
    const stand = doctrineTakenMul(s, (t.unit ?? t.building!).owner, t.unit);
    if (stand !== 1) raw *= stand;
  }
  // High tiers (hightiers.ts): nothing touches a Stratos; a squad out of its carrier takes less;
  // whatever a Stratos marks takes more from its side. No-ops without high tiers.
  if (s.setup?.highTiers) {
    if (t.unit) {
      if (UNITS[t.unit.kind].untouchable) return;
      if (isDismounted(t.unit)) raw *= DISMOUNT_TAKEN;
    }
    const at = targetPoint(t);
    const mark = designateMul(s, p.owner, at.x, at.y);
    if (mark !== 1) raw *= mark;
  }
  const amount = Math.max(1, Math.round(raw * DAMAGE_VS[p.weapon][armor]));
  const victim = t.unit ?? t.building!;
  if (victim.hp <= 0) return;
  // heroes:F4. The field General's guards take their share of a hit on him (bodyguard.ts). A General
  // outside a squad, and any other unit, goes no further than this test.
  if (t.unit && t.unit.kind === 'general' && t.unit.squad !== undefined) victim.hp -= guardHit(s, t.unit, amount, p, shooter);
  else victim.hp -= amount;
  // The Ace in plain colours: three hits in ten seconds give her away (ace.ts).
  if (t.unit && t.unit.kind === 'ace' && t.unit.hero) aceHit(s, t.unit, p.owner);
  // Infantry Command (round 10): bullets and shells pin infantry down; a Shock Trooper's burst burns
  // a soldier inside the Bunker it hits. No-ops without it.
  if (s.setup?.infantryCommand) {
    if (t.unit) suppressHit(s, t.unit, p.weapon, p.suppress);
    else if (p.burn && t.building!.garrison?.length && infantryCommandOn(s)) burnGarrison(s, t.building!, raw, p, shooter);
  }
  if (t.building) {
    const mem = s.ai[victim.owner];
    mem.hurtTick = s.tick;
    mem.hurtX = t.building.x + 1;
    mem.hurtY = t.building.y + 1;
    alarmTo(s, victim.owner, 'base', 'Our base is under attack.', 300);
    // round7:fortification: the commander's count of indirect fire on its structures.
    if (s.setup?.fortification) notePressure(s, t.building, p);
  } else if (victim.owner === 0 && t.unit!.kind === 'hauler') {
    alarm(s, 'hauler', 'A hauler is under attack.', 300);
  } else {
    // Units under fire defend themselves: an idle unit turns on its attacker (unless that is a
    // Spy it cannot see, or it is itself a Spy, which never picks fights).
    const vu = t.unit!;
    // Aircraft pick their own targets (air.ts), and nobody turns on what its weapon cannot reach.
    if (vu.order.type === 'idle' && vu.stance !== 'hold' && unitSpecOf(s, vu).weapon && !vu.engage && shooter && vu.kind !== 'spy' && !isAir(vu)) {
      const from = s.units.find(v => v.id === shooter);
      if (from && !canHit(unitSpecOf(s, vu).weapon!, { unit: from })) {
        // Out of its reach: it cannot answer.
      } else if (!from || (from.kind !== 'spy' && !canHide(from.kind) && !aceAfoot(from) && !(s.smokes !== undefined && veiled(s, from))) || seenBy(s, from, vu.owner)) vu.engage = shooter;
    }
  }
  // An Engineer under fire loses his grip on a capture.
  if (t.unit && t.unit.hero?.active?.kind === 'capture') {
    delete t.unit.hero.active;
    tell(s, t.unit.owner, 'Capture interrupted.', 'bad');
  }
  if (victim.hp <= 0) {
    victim.hp = 0;
    credit(s, p.owner, victim.owner, s.units.find(v => v.id === shooter), t);
  }
}

/** heroes:F4. A hit of `amount` on the General shared with his guards: each guard takes his share (a kill for the shooter's side if it finishes him), and the General's own part is returned. */
function guardHit(s: GameState, g: Unit, amount: number, p: Projectile, shooter: number): number {
  const split = guardSplit(s, g, amount);
  for (const [u, n] of split.shares) {
    u.hp -= n;
    if (u.hp <= 0) {
      u.hp = 0;
      credit(s, p.owner, u.owner, s.units.find(v => v.id === shooter), { unit: u });
    }
  }
  return split.kept;
}

/**
 * Infantry Command (round 10): a Shock Trooper's burst on a Bunker also burns the first soldier
 * inside for GARRISON_BURN of it (as flame on infantry). One who dies leaves the garrison, a kill for
 * the burst's side.
 */
function burnGarrison(s: GameState, b: Building, raw: number, p: Projectile, shooter: number): void {
  const g = b.garrison!.find(v => v.hp > 0);
  if (!g) return;
  g.hp -= Math.max(1, Math.round(raw * GARRISON_BURN * DAMAGE_VS[p.weapon].infantry));
  if (g.hp > 0) return;
  g.hp = 0;
  const left = b.garrison!.filter(v => v.hp > 0);
  if (left.length) b.garrison = left;
  else delete b.garrison;
  credit(s, p.owner, g.owner, s.units.find(v => v.id === shooter), { unit: g });
  tell(s, g.owner, 'A soldier in a Bunker was burned out.', 'bad');
}

// ---------------------------------------------------------------------------------------------
// Units

function updateUnit(s: GameState, ctx: Ctx, u: Unit): void {
  // heroes:F5. Inside his command post he neither moves nor fires (commandPost.ts).
  if (u.posted !== undefined) return;
  const spec = unitSpecOf(s, u);
  // The Ace's dread lapses (ace.ts).
  if (u.dread !== undefined) dreadLapse(s, u);
  if (spec.category === 'air') {
    updateAircraft(s, u, ctx.air);
    return;
  }
  // High tiers: a Mechanised Infantry carrier counts its stillness (a step clears it, stepAlong),
  // and a Rotary Cannon out of the fight spins down.
  if (spec.dismount) u.settled = Math.min(DISMOUNT_TICKS, (u.settled ?? 0) + 1);
  // Infantry Command (round 10): every soldier counts its stillness (digging in, braced teams).
  else if (spec.category === 'infantry' && s.setup?.infantryCommand && infantryCommandOn(s)) countStill(u);
  // Armour Command (round 11): every ground vehicle counts its stillness (hull-down, the ambush).
  else if (spec.category === 'vehicle' && s.setup?.armourCommand && armourCommandOn(s)) countVehicleStill(u);
  if (u.spin && !u.engage && (s.tick + u.id) % SPIN_DECAY_TICKS === 0) u.spin--;
  // heroes:C6. Carried off by an enemy Commando: he does nothing of his own accord, until the Commando lets go.
  if (u.heldBy !== undefined && heldStill(s, ctx, u)) return;
  const w = weaponOf(s, u);
  if (u.cooldown > 0) u.cooldown--;
  // Rammed by the Ace (ace.ts, A5): stunned, it neither moves nor fires. u.stun exists only after a ram.
  if (u.stun !== undefined) {
    if (u.stun > s.tick) return;
    delete u.stun;
  }

  if (u.order.type === 'harvest') {
    harvestStep(s, ctx, u);
    return;
  }

  // Elite units patch themselves up between fights.
  const max = u.maxHp ?? spec.hp;
  // Field workshops (development lines) give every vehicle the same repair, never twice.
  if ((u.vet >= 2 || (spec.category === 'vehicle' && fieldRepairOf(s, u.owner))) && !u.engage && u.hp < max && (s.tick + u.id) % VET_REPAIR_TICKS === 0) {
    u.hp = Math.min(max, u.hp + Math.max(1, Math.round(max * VET_REPAIR_SHARE)));
  }
  // The Bastion mends its own armour, slowly, while not fighting.
  if (spec.selfRepair && !u.engage && u.hp < max && (s.tick + u.id) % SELF_REPAIR_TICKS === 0) {
    u.hp = Math.min(max, u.hp + spec.selfRepair);
  }
  if (spec.medic) medic(s, u);
  // round5:C begin. Engineering vehicles (fireline-round5-design.md): one call into engineering.ts
  // for a unit whose spec has `mender`, under this line.
  if (spec.mender) menderStep(s, u);
  // round5:C end.

  // Spies (fireline-spies-design.md): a Spy hero told to attack an enemy structure goes in instead.
  if (
    u.kind === 'spy' &&
    spyErrandStep(
      s,
      u,
      (x, y) => travel(s, ctx, u, x, y),
      () => halt(u),
      () => nextOrder(u),
      target => {
        const why = abilityProblem(s, u.owner, u.id, target);
        if (why === null) doAbility(s, u.owner, u.id, target);
        return why;
      },
      // Assassinate (fireline-spies-design.md §11): the kill booked as any other.
      v => assassinate(s, u, v, Math.round(abilityCooldown('spy', u.hero!.level, u.hero!.talents) * ASSASSIN_COOLDOWN_MUL), () => credit(s, u.owner, v.owner, u, { unit: v })),
    )
  )
    return;
  // heroes:C2/E4/C5. A job at a map point (bridges.ts): blowing or rebuilding a bridge, a tripwire, a defusal.
  if (u.task && taskStep(s, u, { go: (x, y) => travel(s, ctx, u, x, y), stop: () => halt(u), done: () => nextOrder(u) })) return;
  // The hero errand (fireline-heroes-design.md G0.4, heroErrand.ts): the Engineer told to attack a
  // structure walks there and captures or mends it; the Commando, with a satchel, walks there and plants a charge.
  // Defusing (commandos.ts, C1): anyone told to attack his own structure walks to a charge he has seen there.
  const own = s.charges !== undefined && u.order.type === 'attack' ? ctx.buildings.get(u.order.target) : undefined;
  if (u.defuse !== undefined && !(own && isAlly(s, u.owner, own.owner))) delete u.defuse;
  if ((own && isAlly(s, u.owner, own.owner)) || (u.hero && u.order.type === 'attack' && (u.kind === 'engineer' || u.kind === 'commando'))) {
    const hooks: ErrandHooks = {
      go: (x, y) => travel(s, ctx, u, x, y),
      stop: () => halt(u),
      done: () => nextOrder(u),
      use: target => {
        const why = abilityProblem(s, u.owner, u.id, target);
        if (why === null) doAbility(s, u.owner, u.id, target);
        return why;
      },
    };
    if (own && isAlly(s, u.owner, own.owner) && defuseErrandStep(s, u, own, hooks, u.kind === 'engineer' && !!u.hero)) return;
    if (u.hero && u.kind === 'engineer' && engineerErrandStep(s, u, hooks)) return;
    // heroes:G0.5. A Commando sent at a prison holding his side's men gets in and frees them (prisoners.ts).
    if (u.kind === 'commando' && rescueErrandStep(s, u, hooks)) return;
    // heroes:C6. A Commando told to attack an enemy General or hero he may snatch takes him instead (commandos.ts).
    if (u.hero && u.kind === 'commando' && snatchErrandStep(s, u, hooks)) return;
    // heroes:C4. A Commando told to attack an enemy vehicle he may take gets in instead (commandos.ts).
    if (u.hero && u.kind === 'commando' && hijackErrandStep(s, u, hooks)) return;
    if (u.hero && u.kind === 'commando' && commandoErrandStep(s, u, hooks)) return;
  }

  const order = u.order;
  if (order.type === 'attack') {
    const t = lookup(ctx, order.target);
    if (!t || (w && !canHit(w, t))) nextOrder(u);
    else u.engage = order.target;
  }
  if (u.order.type === 'move') u.engage = 0;

  const stance = u.stance;
  if (w && u.order.type === 'idle' && stance === 'hold') {
    // Holding fire: an idle unit neither picks targets nor keeps one.
    u.engage = 0;
  } else if (w && (u.order.type === 'idle' || u.order.type === 'attackMove')) {
    let current = u.engage ? lookup(ctx, u.engage) : null;
    // A Spy that has slipped out of sight is dropped as a target.
    if (current?.unit && (current.unit.kind === 'spy' || canHide(current.unit.kind) || aceAfoot(current.unit) || (s.smokes !== undefined && veiled(s, current.unit))) && !seenBy(s, current.unit, u.owner)) current = null;
    if (!current) u.engage = 0;
    // The Spy never picks targets of its own: it fires only when ordered to.
    if (u.kind !== 'spy' && (s.tick + u.id) % 4 === 0 && (!current || u.order.type === 'idle')) {
      const range = u.order.type === 'idle' && stance !== 'aggressive' ? w.range + 0.5 : spec.sight + 1;
      const found = acquire(s, u.owner, u.x, u.y, range, false, w, ctx);
      if (found && (!current || u.order.type === 'attackMove')) u.engage = found;
    }
    // Infantry Command (round 10): a braced weapon team on attack-move whose target is out of range
    // turns to an enemy already in range rather than walking after it, which would undo its set-up.
    // Only the braced kinds, which exist only with the toggle.
    if (spec.braced && current && u.engage && u.order.type === 'attackMove' && distToTarget(u.x, u.y, current) > w.range) {
      const inRange = acquire(s, u.owner, u.x, u.y, w.range, false, w, ctx);
      if (inRange) u.engage = inRange;
    }
  }

  let firing = false;
  if (u.engage && w) {
    const t = lookup(ctx, u.engage);
    if (!t || !canHit(w, t)) {
      u.engage = 0;
    } else {
      const d = distToTarget(u.x, u.y, t);
      const tp = targetPoint(t);
      if (d <= w.range && d >= (w.minRange ?? 0)) {
        firing = true;
        halt(u);
        aim(u, tp.x, tp.y);
        // Armour Command (round 11): a vehicle in a fight turns its hull to face it; the Tank
        // Destroyer's gun is its hull, and it fires only once the hull is on the target.
        let laid = true;
        if (s.setup?.armourCommand && spec.category === 'vehicle' && armourCommandOn(s)) {
          turnHull(u, tp.x, tp.y);
          if (spec.fixedGun) {
            u.tx = u.fx;
            u.ty = u.fy;
            laid = gunOnTarget(u, tp.x, tp.y);
          }
        }
        // Infantry Command (round 10): a braced weapon team holds fire until it has set up.
        if (u.cooldown === 0 && !(spec.braced && bracing(u)) && laid) {
          const vet = u.vet;
          // round6:C begin. Generals: the aura's damage and reload multipliers, applied here beside
          // veterancy's, only when the unit is inside an aura (so every number is unchanged without one).
          // Inside an aura the shot (fire, then the reload below) uses the aura's copy of the weapon:
          // this block-scoped `w` stands for the unit's own weapon for the rest of this block.
          // Since the merge with development lines the unit's own weapon is weaponOf's (a long barrel
          // counts), as main fires it; without a module it is spec.weapon, as before.
          // heroes:F2: under an Inspiring General, the stronger copy.
          // heroes:F5: from a working command post, the lighter copy.
          const w = inAura(s, u) ? auraWeapon(weaponOf(s, u)!, generalHas(s, u.owner, 'inspiring'), s.setup?.commandPost === true && lightAura(s, u.owner)) : weaponOf(s, u)!;
          // round6:C end.
          // Advanced production: a heavy gun without a munition holds fire (and reloads as if it had fired).
          if (spendMunition(s, u)) fire(s, u.owner, u.x + u.tx * 0.35, u.y + u.ty * 0.35, w, t, u.id, (VET_DAMAGE[vet] ?? 1) * (u.hero ? heroDamageMul(u) : 1) * (u.chargeUntil !== undefined ? orderDamageMul(s, u) : 1) * (s.doctrineFx ? ambushDamageMul(s, u) : 1) * (u.kind === 'ace' && u.hero ? aceFireMul(s, u, t) : 1), spec.suppress || spec.burnsGarrison ? spec : undefined);
          // Infantry Command (round 10): a Marksman's shot gives it away (its bullet lands at once, so
          // stealthStep, which reads shots still in the air, never sees it).
          if (spec.camo) u.lastShot = s.tick;
          // Spies: a Spy who fires gives himself away.
          if (u.kind === 'spy') blowCover(s, u, null);
          // Armour Command (round 11): so does a Tank Destroyer's (its shell may land before stealthStep looks).
          if (spec.ambush) u.lastShot = s.tick;
          u.cooldown = vet ? Math.round(w.cooldown * (VET_RELOAD[vet] ?? 1)) : w.cooldown;
          // heroes:F3. Wavering since its General fell: slower to fire. The mark exists only with Generals on.
          if (u.waver !== undefined && u.waver > s.tick) u.cooldown = waverReload(u.cooldown);
          if (u.hero && overdrive(u)) u.cooldown = Math.max(1, Math.round(u.cooldown * OVERDRIVE_RELOAD));
          // Autoloaders (development lines): ground vehicles.
          const reload = reloadMulOf(s, u);
          if (reload !== 1) u.cooldown = Math.max(1, Math.round(u.cooldown * reload));
          // Naval Command (round 12): Wolf packs' Submarines.
          if (s.setup?.navalCommand) {
            const wolf = wolfpackReload(s, u);
            if (wolf !== 1) u.cooldown = Math.max(1, Math.round(u.cooldown * wolf));
          }
          // Army upkeep: unfed soldiers and unfuelled machines reload slower.
          if (shortOfUpkeep(s, u)) u.cooldown = Math.max(1, Math.round(u.cooldown * SHORT_RELOAD));
          // High tiers: a Rotary Cannon's run spins it up, each shot reloading sooner.
          if (spec.spinUp) {
            u.spin = Math.min(SPIN_MAX, (u.spin ?? 0) + 1);
            u.cooldown = Math.max(1, Math.round(u.cooldown * (1 - SPIN_STEP * u.spin)));
          }
          // Infantry Command (round 10): a pinned-down soldier reloads slower (u.suppress exists only with it).
          if (u.suppress !== undefined && suppressed(u)) u.cooldown = Math.max(1, Math.round(u.cooldown * SUPPRESS_RELOAD));
          // The Ace's dread: a unit wavering near her reloads slower (u.dread exists only near a painted Ace).
          if (u.dread !== undefined) {
            const dm = dreadReloadMul(s, u);
            if (dm !== 1) u.cooldown = Math.max(1, Math.round(u.cooldown * dm));
          }
          // The Ace's platoon (ace.ts, A3): a member near her reloads faster (u.platoon exists only in one).
          if (u.platoon !== undefined) {
            const pm = platoonReloadMul(s, u);
            if (pm !== 1) u.cooldown = Math.max(1, Math.round(u.cooldown * pm));
          }
        }
      } else if (
        u.order.type === 'attack' ||
        // Aircraft are shot at when they come in range but never chased unless ordered: a ground
        // army on attack-move once followed two fleeing gunships across a river into the enemy
        // base and was lost to its defences.
        ((u.order.type === 'attackMove' || (u.order.type === 'idle' && stance === 'aggressive')) && d <= spec.sight + 3 && !(t.unit && isAir(t.unit)))
      ) {
        firing = true;
        let near = false;
        // The naval war: a ship never chases a land target it could not shoot from any water, nor a
        // soldier a ship it could not shoot from any shore.
        if (crossDomain(u, t) && !canReach(s, ctx.occ, u, t, w.range)) {
          firing = false;
          u.engage = 0;
          if (u.order.type === 'attack') nextOrder(u);
        } else if (d < (w.minRange ?? 0)) {
          // Too close for artillery: back away from the target.
          travel(s, ctx, u, u.x + (u.x - tp.x), u.y + (u.y - tp.y));
        } else near = travel(s, ctx, u, tp.x, tp.y);
        aim(u, tp.x, tp.y);
        // The naval war: a ship as close as the water allows to a target still out of range (or
        // a soldier as close as the shore allows to a ship) gives it up rather than wait forever.
        if (near && d > w.range && (isShip(u) || (t.unit && isShip(t.unit)))) {
          firing = false;
          u.engage = 0;
          if (u.order.type === 'attack') nextOrder(u);
        }
      } else if (u.order.type === 'idle' && d <= spec.sight + 1 && u.engage) {
        // Shot at from out of range while idle: close in, but give up beyond sight (or, the naval
        // war, when it could never get in range from where it can go).
        firing = true;
        const near = crossDomain(u, t) && !canReach(s, ctx.occ, u, t, w.range) ? true : travel(s, ctx, u, tp.x, tp.y);
        aim(u, tp.x, tp.y);
        if (near && d > w.range && (isShip(u) || (t.unit && isShip(t.unit)))) {
          firing = false;
          u.engage = 0;
        }
      } else {
        u.engage = 0;
      }
    }
  }

  if (!firing) {
    const o = u.order;
    if (o.type === 'move' || o.type === 'attackMove') {
      if (travel(s, ctx, u, o.x, o.y)) nextOrder(u);
    }
    // Idle on a dock pad or in a factory door: step aside.
    if (u.order.type === 'idle' && (s.tick + u.id) % 10 === 0 && ctx.keepClear.has(tileOf(s, u))) {
      const k = clearSpot(s, ctx, u.x, u.y);
      if (k >= 0) u.order = { type: 'move', x: (k % s.mapW) + 0.5, y: ((k / s.mapW) | 0) + 0.5 };
    }
    // Turret drifts back to the hull's heading.
    u.tx += (u.fx - u.tx) * 0.2;
    u.ty += (u.fy - u.ty) * 0.2;
    normaliseTurret(u);
  }
}

/**
 * A Medic at work: every MEDIC_HEAL_TICKS the most hurt of its own side's infantry within
 * MEDIC_RANGE (never itself) gets MEDIC_HEAL back. Idle and not holding, it walks to the nearest
 * wounded soldier it can see within MEDIC_SEEK; given an order, it follows the order.
 */
function medic(s: GameState, u: Unit): void {
  if ((s.tick + u.id) % MEDIC_HEAL_TICKS === 0) {
    let best: Unit | null = null;
    let bestShare = 1;
    for (const v of s.units) {
      if (v === u || v.owner !== u.owner || v.hp <= 0 || UNITS[v.kind].category !== 'infantry') continue;
      const max = maxHpOf(v);
      if (v.hp >= max || Math.abs(v.x - u.x) > MEDIC_RANGE || Math.abs(v.y - u.y) > MEDIC_RANGE) continue;
      if (dist(u.x, u.y, v.x, v.y) > MEDIC_RANGE) continue;
      const share = v.hp / max;
      if (share < bestShare) {
        bestShare = share;
        best = v;
      }
    }
    if (best) {
      best.hp = Math.min(maxHpOf(best), best.hp + MEDIC_HEAL);
      s.effects.push({ id: s.nextId++, kind: 'heal', x: best.x, y: best.y, at: s.tick, size: 0 });
    }
  }
  if (u.order.type !== 'idle' || u.stance === 'hold' || (s.tick + u.id) % 10 !== 0) return;
  let target: Unit | null = null;
  let bestD = MEDIC_SEEK;
  for (const v of s.units) {
    if (v === u || v.owner !== u.owner || v.hp <= 0 || UNITS[v.kind].category !== 'infantry' || v.hp >= maxHpOf(v)) continue;
    const d = dist(u.x, u.y, v.x, v.y);
    if (d < bestD) {
      bestD = d;
      target = v;
    }
  }
  // Close enough already: stay put and keep healing.
  if (target && bestD > MEDIC_RANGE * 0.6) u.order = { type: 'move', x: target.x, y: target.y };
}

/** The nearest passable tile that is not a dock or a door, within a few tiles. */
function clearSpot(s: GameState, ctx: Ctx, x: number, y: number): number {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  for (let r = 1; r <= 4; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (!passable(s, ctx.occ, cx + dx, cy + dy)) continue;
        const k = (cy + dy) * s.mapW + cx + dx;
        if (!ctx.keepClear.has(k)) return k;
      }
  return -1;
}

function aim(o: { x: number; y: number; tx: number; ty: number }, x: number, y: number): void {
  const dx = x - o.x;
  const dy = y - o.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.0001) return;
  o.tx = dx / d;
  o.ty = dy / d;
}

function normaliseTurret(u: Unit): void {
  const d = Math.sqrt(u.tx * u.tx + u.ty * u.ty);
  if (d < 0.0001) {
    u.tx = u.fx;
    u.ty = u.fy;
  } else {
    u.tx /= d;
    u.ty /= d;
  }
}

// ---------------------------------------------------------------------------------------------
// Harvesting

/**
 * The ore tile a hauler should work next: the nearest, with tiles another of its side's haulers is
 * working counted four tiles further. A hauler assigned to a field looks only within
 * HAULER_FIELD_RADIUS of the field's tile; once nothing is left there the assignment lapses and it
 * takes the nearest ore anywhere, as an unassigned hauler does.
 */
function findOre(s: GameState, u: Unit): number {
  const h = u.order;
  if (h.type === 'harvest' && h.field !== undefined) {
    const MAP_W = s.mapW;
    const fx = h.field % MAP_W;
    const fy = (h.field / MAP_W) | 0;
    const r = HAULER_FIELD_RADIUS;
    let best = -1;
    let bestD = Infinity;
    const claimed = claimedOre(s, u);
    for (let y = Math.max(0, fy - r); y <= Math.min(s.mapH - 1, fy + r); y++)
      for (let x = Math.max(0, fx - r); x <= Math.min(MAP_W - 1, fx + r); x++) {
        const k = x + y * MAP_W;
        if (s.ore[k] <= 0 || (x - fx) * (x - fx) + (y - fy) * (y - fy) > r * r) continue;
        const d = dist(u.x, u.y, x + 0.5, y + 0.5) + (claimed.has(k) ? 4 : 0);
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
    if (best >= 0) return best;
    delete h.field;
    tell(s, u.owner, 'A hauler has worked out its field and gone to the nearest ore.');
  }
  return nearestOre(s, u);
}

function claimedOre(s: GameState, u: Unit): Set<number> {
  const claimed = new Set<number>();
  for (const v of s.units)
    if (v.id !== u.id && v.owner === u.owner && v.order.type === 'harvest' && v.order.tile >= 0) claimed.add(v.order.tile);
  return claimed;
}

function nearestOre(s: GameState, u: Unit): number {
  const claimed = new Set<number>();
  for (const v of s.units)
    if (v.id !== u.id && v.owner === u.owner && v.order.type === 'harvest' && v.order.tile >= 0) claimed.add(v.order.tile);
  let best = -1;
  let bestD = Infinity;
  const MAP_W = s.mapW;
  for (let k = 0; k < s.ore.length; k++) {
    if (s.ore[k] <= 0) continue;
    const x = (k % MAP_W) + 0.5;
    const y = ((k / MAP_W) | 0) + 0.5;
    const d = dist(u.x, u.y, x, y) + (claimed.has(k) ? 4 : 0);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}

function harvestStep(s: GameState, ctx: Ctx, u: Unit): void {
  const h = u.order;
  if (h.type !== 'harvest') return;
  const p = s.players[u.owner];
  const MAP_W = s.mapW;
  switch (h.phase) {
    case 'seek': {
      if (u.cargo >= cargoMaxOf(u)) {
        h.phase = 'return';
        halt(u);
        return;
      }
      if (h.tile < 0 || s.ore[h.tile] <= 0) {
        h.tile = findOre(s, u);
        halt(u);
        if (h.tile < 0) {
          if (u.cargo > 0) h.phase = 'return';
          return;
        }
      }
      const tx = (h.tile % MAP_W) + 0.5;
      const ty = ((h.tile / MAP_W) | 0) + 0.5;
      const arrived = travel(s, ctx, u, tx, ty);
      if (tileOf(s, u) === h.tile) {
        h.phase = 'gather';
        halt(u);
      } else if (arrived) {
        // Could not reach that tile; try another next tick.
        h.tile = -1;
      }
      return;
    }
    case 'gather': {
      if (tileOf(s, u) !== h.tile || s.ore[h.tile] <= 0) {
        h.phase = 'seek';
        if (s.ore[h.tile] <= 0) h.tile = -1;
        return;
      }
      if ((s.tick + u.id) % SCOOP_TICKS === 0) {
        const cap = cargoMaxOf(u);
        const take = Math.min(HARVEST_PER_SCOOP, s.ore[h.tile], cap - u.cargo);
        s.ore[h.tile] -= take;
        u.cargo += take;
        if (u.cargo >= cap) {
          h.phase = 'return';
          halt(u);
        } else if (s.ore[h.tile] <= 0) {
          h.tile = -1;
          h.phase = 'seek';
        }
      }
      return;
    }
    case 'return': {
      let ref = h.refinery ? ctx.buildings.get(h.refinery) : undefined;
      if (!ref || ref.hp <= 0 || ref.owner !== u.owner || ref.kind !== 'refinery') {
        ref = undefined;
        let bestD = Infinity;
        // Supply lines: a supplied refinery first; a cut-off one only when nothing supplied stands,
        // and never one already full on site.
        const sup = supplyOn(s);
        for (const b of s.buildings) {
          if (b.owner !== u.owner || b.kind !== 'refinery' || b.hp <= 0) continue;
          const cut = sup && !supplied(s, b);
          if (cut && (b.held ?? 0) >= REFINERY_HOLD) continue;
          // Territory and workforce: a refinery without its crew takes no ore.
          if (!staffed(s, b)) continue;
          const dk = dockTile(s, b);
          const d = dist(u.x, u.y, dk.x + 0.5, dk.y + 0.5) + (cut ? CUT_REFINERY_PENALTY : 0);
          if (d < bestD) {
            bestD = d;
            ref = b;
          }
        }
        h.refinery = ref ? ref.id : 0;
        halt(u);
      }
      if (!ref) return; // Nowhere to unload: wait.
      const dk = dockTile(s, ref);
      travel(s, ctx, u, dk.x + 0.5, dk.y + 0.5);
      if (dist(u.x, u.y, dk.x + 0.5, dk.y + 0.5) < 0.1) {
        h.phase = 'unload';
        u.fx = 0;
        u.fy = -1;
        halt(u);
      } else if (u.path.length === 0 && u.pathGoal !== -1 && tileOf(s, u) !== dk.x + dk.y * s.mapW && s.tick - u.pathTick > 40) {
        // Dock unreachable for a long while: forget this refinery and look again.
        h.refinery = 0;
      }
      return;
    }
    case 'unload': {
      const ref = ctx.buildings.get(h.refinery);
      if (!ref || ref.hp <= 0) {
        h.phase = 'return';
        h.refinery = 0;
        return;
      }
      // Territory and workforce: a refinery without its crew takes no ore; look for another.
      if (territoryOn(s) && !staffed(s, ref)) {
        h.phase = 'return';
        h.refinery = 0;
        halt(u);
        return;
      }
      // round7:structures: an Expanded Refinery unloads faster (unloadMulOf: 1 at level 1).
      const amount = Math.min(ref.level ? UNLOAD_PER_TICK * unloadMulOf(ref) : UNLOAD_PER_TICK, u.cargo);
      u.cargo -= amount;
      // Only the computer sides get the difficulty's income multiplier (1 on Normal).
      // A side's Logistics perk (side 0's in a campaign; any side's doctrine in round 6) raises its income.
      const perks = perksFor(s, u.owner);
      // Difficulty levels (2026-11-29): a rank's income, else the difficulty's (computerIncome).
      // Brutal (round 9, 3.4): sideIncome also pays side 0 Brutal's when the harness's autopilot plays it at Brutal.
      let mul = sideIncome(s, u.owner) * (perks ? perks.harvestMul : 1);
      // Refinery efficiency (research).
      const refined = incomeMulOf(s, u.owner);
      if (refined !== 1) mul *= refined;
      // round7:structures: and makes more of every load.
      if (ref.level) mul *= loadIncomeMulOf(ref);
      const credits = Math.round(amount * mul);
      // Supply lines: a cut-off refinery keeps the credits on site; full, its haulers wait.
      if (supplyOn(s) && !supplied(s, ref)) {
        if ((ref.held ?? 0) >= REFINERY_HOLD) {
          // Full on site: take the rest to another refinery, or wait if there is none.
          u.cargo += amount;
          h.phase = 'return';
          h.refinery = 0;
          halt(u);
          return;
        }
        ref.held = (ref.held ?? 0) + credits;
      } else p.credits += credits;
      p.stats.harvested += credits;
      if (u.cargo <= 0) {
        u.cargo = 0;
        h.phase = 'seek';
      }
      return;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Structures

function updateBuilding(s: GameState, ctx: Ctx, b: Building): void {
  const spec = buildingSpecOf(s, b);
  if (b.repairing) {
    // round7:fortification: full health is Reinforced concrete's where the side has it (spec.hp otherwise).
    const full = structureMaxHp(s, b);
    if (b.hp >= full) b.repairing = false;
    else {
      const amount = Math.max(1, Math.round(spec.hp / 200));
      const cost = (amount * spec.cost * REPAIR_COST_SHARE) / spec.hp;
      const p = s.players[b.owner];
      if (p.credits >= cost) {
        p.credits = Math.round((p.credits - cost) * 100) / 100;
        b.hp = Math.min(full, b.hp + amount);
      } else b.repairing = false;
    }
  }
  if (b.kind === 'repairbay') repairBay(s, ctx, b);
  // round7:structures: a Fortified Bunker's garrison fires out.
  if (b.garrison) bunkerFire(s, ctx, b);
  const w = spec.weapon;
  if (!w || s.tick - b.placedAt < 15) return;
  // Short of power, a turret's guns cycle at half speed.
  if (b.cooldown > 0 && (!ctx.power[b.owner] || s.tick % 2 === 0)) b.cooldown--;
  const cx = b.x + spec.w / 2;
  const cy = b.y + spec.h / 2;
  let t = b.engage ? lookup(ctx, b.engage) : null;
  if (t && (distToTarget(cx, cy, t) > w.range || !canHit(w, t))) t = null;
  if (t?.unit && (t.unit.kind === 'spy' || canHide(t.unit.kind) || aceAfoot(t.unit) || (s.smokes !== undefined && veiled(s, t.unit))) && !seenBy(s, t.unit, b.owner)) t = null;
  if (!t && (s.tick + b.id) % 4 === 0) {
    const found = acquire(s, b.owner, cx, cy, w.range, true, w, ctx);
    t = found ? lookup(ctx, found) : null;
  }
  b.engage = t ? (t.unit ? t.unit.id : t.building!.id) : 0;
  if (!t) return;
  const tp = targetPoint(t);
  aim(b, tp.x, tp.y);
  if (b.cooldown === 0) {
    fire(s, b.owner, cx + b.tx * 0.45, cy + b.ty * 0.45, w, t, 0);
    b.cooldown = w.cooldown;
  }
}

/**
 * A Repair Bay mends its side's vehicles standing on or beside it (within REPAIR_BAY_RANGE of its
 * footprint), REPAIR_BAY_HP each every REPAIR_BAY_TICKS (half as often short of power), paid as it
 * goes at REPAIR_COST_SHARE of the vehicle's cost per hit point. With no credits, nothing is mended.
 */
function repairBay(s: GameState, ctx: Ctx, b: Building): void {
  const period = ctx.power[b.owner] ? REPAIR_BAY_TICKS * 2 : REPAIR_BAY_TICKS;
  if ((s.tick + b.id) % period !== 0) return;
  const p = s.players[b.owner];
  for (const v of s.units) {
    if (v.owner !== b.owner || v.hp <= 0 || UNITS[v.kind].category !== 'vehicle') continue;
    const max = maxHpOf(v);
    if (v.hp >= max || distToTarget(v.x, v.y, { building: b }) > REPAIR_BAY_RANGE) continue;
    const amount = Math.min(REPAIR_BAY_HP, max - v.hp);
    const cost = (amount * unitSpecOf(s, v).cost * REPAIR_COST_SHARE) / max;
    if (p.credits < cost) continue;
    // Production chains: the mend is paid in parts as well; none in store, no mend (chains.ts).
    if (!payRepairParts(s, v, amount, max)) continue;
    p.credits = Math.round((p.credits - cost) * 100) / 100;
    v.hp += amount;
    if (Math.floor(s.tick / period) % 4 === 0) s.effects.push({ id: s.nextId++, kind: 'repair', x: v.x, y: v.y, at: s.tick, size: 0 });
  }
}

// round7:structures begin. The Fortified Bunker's garrison at work (structures.ts holds the rest).
/**
 * Each soldier inside fires its own weapon from the Bunker's centre, BUNKER_RANGE further than in the
 * open and at BUNKER_DAMAGE of its strength (its rank still counts), on its own reload. Targets as a
 * turret does: the nearest enemy in range, kept while it stays in range and can be hit.
 */
function bunkerFire(s: GameState, ctx: Ctx, b: Building): void {
  const spec = buildingSpecOf(s, b);
  const cx = b.x + spec.w / 2;
  const cy = b.y + spec.h / 2;
  for (const g of b.garrison!) {
    if (g.cooldown > 0) g.cooldown--;
    const w = weaponOf(s, g);
    if (!w) continue;
    const range = w.range + BUNKER_RANGE;
    let t = g.engage ? lookup(ctx, g.engage) : null;
    if (t && (distToTarget(cx, cy, t) > range || distToTarget(cx, cy, t) < (w.minRange ?? 0) || !canHit(w, t))) t = null;
    if (t?.unit && (t.unit.kind === 'spy' || canHide(t.unit.kind) || aceAfoot(t.unit) || (s.smokes !== undefined && veiled(s, t.unit))) && !seenBy(s, t.unit, b.owner)) t = null;
    if (!t && (s.tick + g.id) % 4 === 0) {
      const found = acquire(s, b.owner, cx, cy, range, false, w, ctx);
      t = found ? lookup(ctx, found) : null;
      if (t && distToTarget(cx, cy, t) < (w.minRange ?? 0)) t = null;
    }
    g.engage = t ? (t.unit ? t.unit.id : t.building!.id) : 0;
    if (!t || g.cooldown > 0) continue;
    // Infantry Command (round 10): Hold the line's garrisons fire at full strength.
    const strength = s.setup?.infantryCommand && s.players[b.owner]?.upgrades?.includes('holdline') ? 1 : BUNKER_DAMAGE;
    fire(s, b.owner, cx, cy, w, t, 0, strength * (VET_DAMAGE[g.vet] ?? 1));
    g.cooldown = g.vet ? Math.round(w.cooldown * (VET_RELOAD[g.vet] ?? 1)) : w.cooldown;
  }
}
// round7:structures end.

function landProjectiles(s: GameState, _ctx: Ctx): void {
  if (!s.projectiles.length) return;
  const keep: Projectile[] = [];
  for (const p of s.projectiles) {
    if (p.hitAt <= s.tick) hit(s, p, p.shooter ?? 0);
    else keep.push(p);
  }
  s.projectiles = keep;
}

// ---------------------------------------------------------------------------------------------
// Crowding: overlapping units push each other apart, never into blocked ground.

function separate(s: GameState, ctx: Ctx): void {
  const buckets = new Map<number, Unit[]>();
  const MAP_W = s.mapW;
  for (const u of s.units) {
    // Aircraft are never pushed and never push: they are not in the crowd at all. Nor a captive being carried (heroes:C6).
    if (u.hp <= 0 || UNITS[u.kind].category === 'air' || u.heldBy !== undefined) continue;
    const k = tileOf(s, u);
    const list = buckets.get(k);
    if (list) list.push(u);
    else buckets.set(k, [u]);
  }
  const radius = (u: Unit) => (UNITS[u.kind].category === 'infantry' ? 0.2 : isShip(u) ? 0.45 : 0.38);
  // Whoever is standing still gives way to whoever is going somewhere, and everybody gives way
  // to a hauler: otherwise an idle crowd on a dock pad freezes the economy.
  const weight = (u: Unit) => (u.kind === 'hauler' ? 0.1 : u.path.length ? 0.25 : 1);
  const push = new Map<number, [number, number]>();
  const add = (u: Unit, x: number, y: number) => {
    const p = push.get(u.id);
    if (p) {
      p[0] += x;
      p[1] += y;
    } else push.set(u.id, [x, y]);
  };
  for (const u of s.units) {
    if (u.hp <= 0 || UNITS[u.kind].category === 'air' || u.heldBy !== undefined) continue;
    const ux = Math.floor(u.x);
    const uy = Math.floor(u.y);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const list = buckets.get((uy + dy) * MAP_W + ux + dx);
        if (!list) continue;
        for (const v of list) {
          if (v.id <= u.id || v.hp <= 0) continue;
          // A ship and a soldier on the beach beside it never push each other.
          if (isShip(u) !== isShip(v)) continue;
          const min = radius(u) + radius(v);
          let ex = v.x - u.x;
          let ey = v.y - u.y;
          let d = Math.sqrt(ex * ex + ey * ey);
          if (d >= min) continue;
          if (d < 0.0001) {
            ex = ((v.id * 7) % 5) - 2 || 1;
            ey = ((v.id * 3) % 5) - 2;
            d = Math.sqrt(ex * ex + ey * ey);
          }
          const overlap = (min - d) * 0.5;
          const wu = weight(u);
          const wv = weight(v);
          const su = wu / (wu + wv);
          add(u, (-ex / d) * overlap * su, (-ey / d) * overlap * su);
          add(v, (ex / d) * overlap * (1 - su), (ey / d) * overlap * (1 - su));
        }
      }
  }
  for (const u of s.units) {
    const p = push.get(u.id);
    if (!p) continue;
    const m = Math.sqrt(p[0] * p[0] + p[1] * p[1]);
    const cap = 0.05;
    const k = m > cap ? cap / m : 1;
    nudge(s, ctx, u, p[0] * k, p[1] * k);
  }
}

function nudge(s: GameState, ctx: Ctx, u: Unit, dx: number, dy: number): void {
  const nx = u.x + dx;
  const ny = u.y + dy;
  if (passable(s, ctx.occ, Math.floor(nx), Math.floor(ny), isShip(u))) {
    u.x = nx;
    u.y = ny;
  }
}

// ---------------------------------------------------------------------------------------------

/**
 * High tiers (hightiers.ts): an Atomic Tank destroyed this tick breaches (BREACH_DAMAGE over
 * BREACH_RADIUS) and a Reactor Complex melts down (MELTDOWN_*), over every enemy of its side in
 * reach, falling off to half at the edge. What either destroys may be another one, which goes off
 * in turn. An abandoned tank (upkeep) is cold and does not breach. Never twice for one thing: each
 * id is spent in this call, and removeDead takes them all away after it.
 */
function breaches(s: GameState): void {
  const spent = new Set<number>();
  for (let round = 0; round < 8; round++) {
    let any = false;
    for (const u of s.units) {
      if (u.hp > 0 || spent.has(u.id) || !UNITS[u.kind].nuclear || u.deserted) continue;
      spent.add(u.id);
      any = true;
      blast(s, u.owner, u.x, u.y, BREACH_DAMAGE, BREACH_RADIUS);
      tell(s, u.owner, 'An Atomic Tank\'s reactor has breached.', 'bad');
    }
    for (const b of s.buildings) {
      if (b.hp > 0 || spent.has(b.id) || !BUILDINGS[b.kind].meltdown) continue;
      spent.add(b.id);
      any = true;
      const spec = buildingSpecOf(s, b);
      blast(s, b.owner, b.x + spec.w / 2, b.y + spec.h / 2, MELTDOWN_DAMAGE, MELTDOWN_RADIUS);
      log(s, b.owner === 0 ? 'Our Reactor Complex has melted down.' : 'A Reactor Complex has melted down.', b.owner === 0 ? 'bad' : 'info');
    }
    if (!any) return;
  }
}

/** One breach or meltdown: every enemy of `owner` within `radius`, ground and air alike (never a Stratos). */
function blast(s: GameState, owner: Owner, x: number, y: number, damage: number, radius: number): void {
  const p: Projectile = { id: 0, owner, weapon: 'artillery', fromX: x, fromY: y, toX: x, toY: y, firedAt: s.tick, hitAt: s.tick, target: 0, damage, splash: radius, shooter: 0 };
  const team = teamOf(s, owner);
  for (const u of s.units) {
    if (u.hp <= 0 || teamOf(s, u.owner) === team || UNITS[u.kind].untouchable || u.posted !== undefined) continue;
    const d = dist(x, y, u.x, u.y);
    if (d <= radius) hurt(s, { unit: u }, damage * (1 - (0.5 * d) / radius), p, 0);
  }
  for (const b of s.buildings) {
    if (b.hp <= 0 || teamOf(s, b.owner) === team) continue;
    const d = distToTarget(x, y, { building: b });
    if (d <= radius) hurt(s, { building: b }, damage * (1 - (0.5 * d) / radius), p, 0);
  }
  s.effects.push({ id: s.nextId++, kind: 'boom', x, y, at: s.tick, size: 3, weapon: 'artillery' });
}

function removeDead(s: GameState): void {
  let fallen: Building[] | null = null;
  if (s.units.some(u => u.hp <= 0)) {
    for (const u of s.units) {
      if (u.hp > 0) continue;
      // heroes:F6. A field General falling alone among enemy infantry is taken prisoner (prisoners.ts).
      if (u.kind === 'general') takenOnFall(s, u);
      // Taken prisoner (takePrisoner): off the field without a boom or a fallen hero's record, a loss in the history.
      if (u.taken) {
        if (s.history) noteUnitDeath(s, u);
        continue;
      }
      // heroes:A2. The Ace's tank destroyed: she bails out on foot instead of falling (ace.ts).
      if (u.kind === 'ace' && u.hero && aceBailOut(s, u)) continue;
      if (u.hero) noteFallen(s, u);
      // The Ace: in free play her kill marks wait on the fallen record for her return (ace.ts).
      if (u.kind === 'ace' && u.hero) aceFallen(s, u);
      // Double agent: a Spy falling in reach of an enemy Intelligence Centre is taken and talks.
      if (u.kind === 'spy') takenAlive(s, u);
      // heroes:F2/F3. The field General falls where he stands: rank lost, his units near him waver (generals.ts).
      if (u.kind === 'general' && fieldGenerals(s) && s.players[u.owner]?.generalUnit === u.id) generalFalls(s, u.owner, { x: u.x, y: u.y });
      // round7:review begin. The after-action review: the loss and any riders aboard, for the history
      // (reads only; before lostAboard, which empties the carrier).
      if (s.history) noteUnitDeath(s, u);
      // round7:review end.
      // Armour Command (round 11): a costly vehicle leaves a wreck, and an APC's passengers bail out.
      if (s.setup?.armourCommand) {
        noteWreck(s, u);
        if (u.carried && isVehicle(u)) bailOut(s, u);
      }
      // Naval Command (round 12): a sunk Landing Craft's riders swim for a beach close by.
      if (s.setup?.navalCommand && u.carried && isShip(u) && navalCommandOn(s)) survivors(s, u);
      if (u.carried) lostAboard(s, u);
      // heroes:C4. A hijacked vehicle's Commando gets out of the wreck at half his health (commandos.ts).
      if (u.crewOf) ejectCrew(s, u, true);
      const size = UNITS[u.kind].category === 'infantry' ? 0 : 1;
      // Army upkeep: a deserter walks away and an abandoned machine stands empty; neither explodes.
      if (!u.deserted) s.effects.push({ id: s.nextId++, kind: 'boom', x: u.x, y: u.y, at: s.tick, size: size === 0 ? 0.5 : 1 });
    }
    s.units = s.units.filter(u => u.hp > 0);
  }
  if (s.buildings.some(b => b.hp <= 0)) {
    for (const b of s.buildings) {
      if (b.hp > 0) continue;
      const spec = buildingSpecOf(s, b);
      s.effects.push({ id: s.nextId++, kind: 'boom', x: b.x + spec.w / 2, y: b.y + spec.h / 2, at: s.tick, size: 2 });
      // Its own side hears of its loss; every other side a person plays, of an enemy's or an ally's.
      tell(s, b.owner, `${spec.name} destroyed.`, 'bad');
      for (const p of peopleOf(s)) if (p !== b.owner) tell(s, p, isEnemy(s, p, b.owner) ? `Enemy ${spec.name} destroyed.` : `Allied ${spec.name} destroyed.`, isEnemy(s, p, b.owner) ? 'good' : 'bad');
      noteDestroyed(s, b);
      // round7:review begin. The after-action review: the structure lost, for the history (reads only).
      if (s.history) noteBuildingDeath(s, b);
      // round7:review end.
    }
    fallen = s.buildings.filter(b => b.hp <= 0);
    s.buildings = s.buildings.filter(b => b.hp > 0);
  }
  if (fallen) {
    // The crews walk out, unless that was the side's last structure and the battle is over.
    const occ = occupancy(s);
    // round7:structures: a fallen Bunker's garrison staggers out first.
    if (fallen.some(b => b.garrison)) bunkersFallen(s, fallen, occ);
    for (const b of fallen) if (s.buildings.some(o => o.owner === b.owner && isStructure(o))) spawnSurvivors(s, b, occ);
  }
}

/**
 * A side is out when it has no structure left (walls are not structures, so a side with nothing but
 * sandbags left has lost); a team is out when all its sides are. The battle ends when the human's
 * team is out (defeat) or is the only team left (victory). `winner` is then the lowest-numbered
 * side of the winning team: side 0 for a victory; for a defeat, the first surviving enemy, or the
 * first enemy at all if nobody is left. Two sides: exactly the original rule (side 1 wins when both
 * fall together).
 */
function checkVictory(s: GameState): void {
  if (s.planet && planetVictory(s, s.planet)) return;
  // Survival: never won, lost when the last structure falls (survival.ts).
  if (s.survival && survivalVictory(s, log)) return;
  const has: boolean[] = s.players.map(() => false);
  // round7:structures: an outpost (a Supply Cache or a Decoy) keeps no side in the battle.
  for (const b of s.buildings) if (isStructure(b) && !isOutpost(b)) has[b.owner] = true;
  const sides = sidesOf(s);
  const alive = (o: Owner) => has[o] || sides.some(a => has[a] && isAlly(s, a, o));
  const ours = alive(0);
  // Every side not allied with ours: with Grand War diplomacy a side at peace still stands in the way of
  // a conquest (enemiesOf would leave it out); otherwise exactly enemiesOf.
  const foes = sides.filter(o => !isAlly(s, 0, o));
  if (ours && foes.some(alive)) return;
  s.winner = ours ? 0 : (foes.find(o => has[o]) ?? foes.find(alive) ?? foes[0]);
  const won = s.winner === 0;
  const text = won
    ? sides.length === 2
      ? 'Victory. The Ashen Combine has been driven from the field.'
      : 'Victory. Every enemy has been driven from the field.'
    : sides.length === 2 || !has[0]
      ? 'Defeat. Our last structure has fallen.'
      : 'Defeat. Our last ally has fallen.';
  log(s, text, won ? 'good' : 'bad');
}

/**
 * War for the Planet (fireline-planet-design.md, section 14.3): the attacking team wins when the
 * principal defender has no Command Yard standing; the defending team wins when the time limit is
 * reached first. `winner` is the lowest seat of the winning team. Returns true when it decided the
 * battle; otherwise the ordinary rule above runs.
 */
function planetVictory(s: GameState, p: NonNullable<GameState['planet']>): boolean {
  const defTeam = teamOf(s, p.defenderSeat);
  const yardStands = s.buildings.some(b => b.owner === p.defenderSeat && b.kind === 'hq' && b.hp > 0);
  let attackersWon: boolean;
  if (!yardStands) attackersWon = true;
  else if (s.tick >= p.timeLimit) attackersWon = false;
  else return false;
  const sides = sidesOf(s);
  const winners = sides.filter(o => (teamOf(s, o) === defTeam) !== attackersWon);
  s.winner = winners[0] ?? (attackersWon ? sides.find(o => teamOf(s, o) !== defTeam)! : p.defenderSeat);
  const humanDefends = teamOf(s, 0) === defTeam;
  const won = isAlly(s, s.winner, 0);
  const text = attackersWon
    ? humanDefends
      ? 'Defeat. Our Command Yard has fallen.'
      : 'Victory. The Command Yard has fallen.'
    : humanDefends
      ? 'Victory. The defenders held.'
      : 'Defeat. The defenders held.';
  log(s, text, won ? 'good' : 'bad');
  return true;
}
