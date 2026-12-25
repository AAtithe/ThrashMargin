// Planet battles in the engine (fireline-planet-design.md, sections 9.5 and 14.6). W2.
//
// A planet battle is a skirmish (createInitialState, which already does 2 to 4 sides, teams,
// starts and map types) with the planet's forces laid over it: each side's structures, units,
// heroes, research, doctrines and loadouts, plus `s.planet` for the Command Yard and time-limit
// victory rule. Story missions and MissionSpec are not involved at all.
//
// Pure: no unseeded dice, no clock. The same setup and ids always give the same GameState.

import { processAction } from '../sim/actions';
import { fitModules } from '../sim/loadout';
import { focusFor, placeHeroes, placeNear, placeUnits, startCentre, toward } from '../sim/mission';
import { upgradeNewUnit } from '../sim/research';
import { BUILDINGS, MODULES, MODULE_SLOTS, POWERS, UNITS, vetFor, type BuildingKind, type MapSize, type ModuleId, type Owner, type SupportPower, type UnitKind } from '../sim/rules';
import { WOUNDED_BELOW } from './rules';
import { teamOf } from '../sim/sides';
import { createInitialState, maxHpOf, syncSkirmishPowers, updateExplored } from '../sim/state';
import { grantSupport } from '../sim/planetLinks';
import { NO_PERKS } from '../campaign/progression';
import type { GameState } from '../sim/types';
import { ARMY_KINDS, type ArmyKind, type BattleReport, type BattleSetup, type BattleUnit, type CityBuildingId, type ReportLinks } from './types';

/** Most survivors a report carries per side (section 4). */
export const REPORT_SURVIVORS_MAX = 60;
/** Kills are reported as integers 0..999 (section 9.6). */
const KILLS_MAX = 999;
/** How far in front of its Command Yard a side's troops muster, in tiles. */
const MUSTER_DISTANCE = 4;

const isArmyKind = (k: string): k is ArmyKind => (ARMY_KINDS as string[]).includes(k);

// ---- Map size by stakes (section 9.7) ---------------------------------------------------------

/** A city of this level or more is a big city: a capital starts at 3, and a city grows to 5. */
export const BIG_CITY_LEVEL = 4;

/** What a battle is fought for, as far as its map size goes. */
export interface BattleStakes {
  /** Sides in the battle, 2 to 4 (principals and allies). */
  sides: number;
  /** The level of the city fought over, 1 to 5. */
  cityLevel: number;
  /** The region is the defender's capital. */
  capital: boolean;
}

/**
 * The map size a battle's stakes call for. A frontier or minor battle (two sides over a city below
 * BIG_CITY_LEVEL that is not a capital) stays standard. A big city, a capital, or a battle of three
 * or four sides is large. Nothing is huge: a huge map with three or four sides (144 and 160 tiles)
 * took up to 152 seconds to Simulate against about 3 on a standard map, and a whole save with one
 * runs close to the 256 KB limit, so the biggest stakes (a capital with three or more sides) are
 * large too, which with four sides is already a 128-tile map. Pure.
 */
export function battleMapSize(k: BattleStakes): 'standard' | 'large' {
  if (k.capital || k.cityLevel >= BIG_CITY_LEVEL || k.sides >= 3) return 'large';
  return 'standard';
}

/** The map size a setup is fought on: its `mapSize`, or standard when it has none (every setup made before version 2). */
export const battleMapSizeOf = (setup: Pick<BattleSetup, 'mapSize'>): MapSize => (setup.mapSize === 'large' || setup.mapSize === 'huge' ? setup.mapSize : 'standard');

/** The modules of a loadout that exist, fit this kind and fit its slots, in order. */
function cleanLoadout(kind: UnitKind, mods: ModuleId[] | undefined): ModuleId[] {
  if (!mods || UNITS[kind].category !== 'vehicle') return [];
  const slots = MODULE_SLOTS[kind] ?? 0;
  const out: ModuleId[] = [];
  for (const m of mods) {
    if (out.length >= slots) break;
    if (m in MODULES && MODULES[m].fits.includes(kind) && !out.includes(m)) out.push(m);
  }
  return out;
}

/**
 * The battle a setup describes, ready to play. `autopilot` (the computer also plays side 0) is set
 * when no side is human or when asked for (Simulate, the harness).
 */
export function buildPlanetBattle(setup: BattleSetup, ids: { id: string; name: string; createdAt: number }, opts?: { autopilot?: boolean }): GameState {
  const n = setup.sides.length;
  const human = setup.sides.some(x => x.human);
  // round7:planet begin. Battle rules 3: the setup carries the war's links (fireline-round7-planet.md).
  // Round 7's battle-side features (the Fortification line, structure upgrades, strategic structures
  // and the adaptive commander) are on in a war on battle rules 3 and off in every older war, so an
  // older war's battles play exactly as they always did.
  const rules3 = setup.links !== undefined;
  // round7:planet end
  const s = createInitialState(ids.id, ids.name, {
    seed: setup.seedText,
    difficulty: setup.difficulty,
    createdAt: ids.createdAt,
    autopilot: !human || !!opts?.autopilot,
    // Every field stated. Round 6's options are stated off (fireline-round6-design.md, section 10):
    // every seat Meridian, no recruitable heroes (the war brings its own), no field General and no
    // doctrine General, so a planet battle plays exactly as War for the Planet built it.
    setup: {
      map: setup.mapType,
      tech: 'advanced',
      credits: 3000,
      ore: setup.ore,
      sides: n as 2 | 3 | 4,
      mode: n > 2 ? 'teams' : 'ffa',
      // 2026-12-06: the commander's choice of enemy as War for the Planet built it.
      computerFocus: 'low',
      research: 'lines',
      pace: 'quick',
      size: battleMapSizeOf(setup),
      // Battle rules 4 (2026-11-27): neutral sites in a war that asks for them; off in every older war.
      sites: setup.links?.sites === true,
      // round7:fortification: on in a war on battle rules 3.
      fortification: rules3,
      factions: setup.sides.map(() => 'meridian' as const),
      heroes: false,
      generals: false,
      generalPicks: setup.sides.map(() => null),
      generalCommand: false,
      commandPost: false,
      // round7:structures begin. On in a war on battle rules 3; off is a planet battle exactly as before.
      structureUpgrades: rules3,
      strategicBuildings: rules3,
      // round7:structures end.
      // round7:adaptive begin. On in a war on battle rules 3.
      adaptive: rules3,
      // round7:adaptive end.
    },
    teams: setup.sides.map(x => x.team),
  });
  // Only the three riflemen per side stand at the start: every unit goes; the Command Yards stay.
  s.units = [];
  // Perks first, so side 0's Armour perk reaches every unit placed below (addUnit reads it).
  const humanFirst = setup.sides[0]?.human === true;
  if (humanFirst && setup.perks) s.perks = { ...setup.perks };
  const perkPowers: SupportPower[] = humanFirst ? setup.powers.filter((p, i, all) => p in POWERS && all.indexOf(p) === i) : [];

  const centre = { x: s.mapW / 2, y: s.mapH / 2 };
  const city: [number, string][] = [];
  setup.sides.forEach((side, i) => {
    const owner = i as Owner;
    const p = s.players[owner];
    p.credits = Math.max(0, Math.round(side.credits + (owner === 0 && s.perks ? s.perks.extraStartCredits : 0)));
    p.upgrades = side.upgrades.slice();
    // Doctrines only when one is chosen: the shape migrateState gives a lines battle's player.
    if (Object.keys(side.doctrines).length) p.doctrines = { ...side.doctrines };
    const loadouts: Partial<Record<UnitKind, ModuleId[]>> = {};
    for (const [kind, mods] of Object.entries(side.loadouts) as [UnitKind, ModuleId[]][]) {
      if (!(kind in UNITS)) continue;
      const clean = cleanLoadout(kind, mods);
      if (clean.length) loadouts[kind] = clean;
    }
    p.loadouts = loadouts;

    const home = startCentre(s, owner);
    // Structures after the Command Yard (structures[0] is always 'hq'), each as near its spot as
    // the ground allows; a Refinery brings its hauler (placeNear).
    side.structures.forEach((kind, k) => {
      if (k === 0 && kind === 'hq') return;
      if (!(kind in BUILDINGS) || kind === 'hq') return;
      const b = placeNear(s, owner, kind, focusFor(s, kind, home, centre));
      const tag = side.cityTags[k];
      if (b && tag) city.push([b.id, tag]);
    });

    // Units on the muster point, one at a time so each placed unit is matched to its setup entry.
    const muster = toward(home, centre, MUSTER_DISTANCE);
    for (const bu of side.units) {
      if (!isArmyKind(bu.kind)) continue;
      const [u] = placeUnits(s, owner, [bu.kind], muster.x, muster.y);
      if (!u) continue;
      const kills = Number.isInteger(bu.kills) && bu.kills > 0 ? Math.min(KILLS_MAX, bu.kills) : 0;
      u.kills = kills;
      u.vet = vetFor(kills);
      if (bu.core !== null && Number.isInteger(bu.core) && bu.core >= 0) u.core = bu.core;
      upgradeNewUnit(s, u);
      if (UNITS[u.kind].category === 'vehicle') fitModules(u, loadouts[u.kind]);
      // round7:planet begin. Battle rules 3: a wounded or badly supplied vehicle arrives below full health.
      if (rules3 && Number.isInteger(bu.hp) && bu.hp! >= 1 && bu.hp! < 100) u.hp = Math.max(1, Math.round((maxHpOf(u) * bu.hp!) / 100));
      // round7:planet end
    }
    placeHeroes(s, owner, side.heroes.map(h => ({ kind: h.kind, xp: h.xp, wounded: h.wounded })), muster.x, muster.y);
    // round7:planet begin. Battle rules 3, link 3: prepared defences, a staggered sandbag line across
    // the approach about nine tiles in front of the defender's Command Yard.
    if (rules3 && i === setup.defenderSeat && setup.links!.walls > 0) placeWalls(s, owner, home, centre, setup.links!.walls);
    // round7:planet end
  });

  if (perkPowers.length) {
    const powers: NonNullable<GameState['powers']> = s.powers ?? s.players.map(() => ({}));
    powers[0] = { ...powers[0] };
    for (const pw of perkPowers) powers[0][pw] = 0;
    s.powers = powers;
  }
  s.planet = {
    battleId: setup.battleId,
    timeLimit: setup.timeLimit,
    defenderSeat: setup.defenderSeat as Owner,
    ai: setup.sides.map(x => x.ai),
    city,
    ...(perkPowers.length ? { perkPowers } : {}),
  };
  // round7:planet begin. Battle rules 3: support powers (link 2), the reinforcement wave (link 1) and
  // the attacker's harvest rate (link 1) from the setup's links.
  if (rules3) applyLinks(s, setup);
  // round7:planet end
  syncSkirmishPowers(s);
  updateExplored(s);
  return s;
}

// round7:planet begin. Battle rules 3 helpers.

/** A staggered sandbag line across the approach (walls keep a lane between them, so it is staggered). */
function placeWalls(s: GameState, owner: Owner, home: { x: number; y: number }, centre: { x: number; y: number }, n: number): void {
  const front = toward(home, centre, 9);
  const dx = centre.x - home.x;
  const dy = centre.y - home.y;
  const d = Math.hypot(dx, dy) || 1;
  const px = -dy / d;
  const py = dx / d;
  for (let k = 0; k < n; k++) {
    const off = (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * 2;
    placeNear(s, owner, 'wall', { x: front.x + px * off, y: front.y + py * off });
  }
}

/** The setup's links laid over a built battle: support powers, the wave, and the attacker's harvest rate. */
function applyLinks(s: GameState, setup: BattleSetup): void {
  const links = setup.links!;
  const p = s.planet!;
  const seats = setup.sides.length;
  const support = links.support.filter(g => Number.isInteger(g.seat) && g.seat >= 0 && g.seat < seats && g.power in POWERS).map(g => ({ seat: g.seat as Owner, power: g.power as SupportPower, ...(g.uses !== undefined ? { uses: g.uses } : {}) }));
  if (support.length) {
    p.support = support;
    grantSupport(s, support);
  }
  const atk = setup.sides.findIndex(x => x.role === 'attacker');
  if (links.reinforce && links.reinforce.units.length && atk >= 0) p.reinforce = [{ seat: atk as Owner, at: links.reinforce.at, units: links.reinforce.units.filter(isArmyKind) }];
  if (atk >= 0 && links.trickle !== 100) {
    const mul = Math.max(0, links.trickle) / 100;
    if (atk === 0) s.perks = { ...(s.perks ?? NO_PERKS), harvestMul: (s.perks ?? NO_PERKS).harvestMul * mul };
    else s.sidePerks = { ...s.sidePerks, [atk]: { ...(s.sidePerks?.[atk as Owner] ?? NO_PERKS), harvestMul: mul } };
  }
}

const SEED_KIND: [BuildingKind, CityBuildingId][] = [['refinery', 'refinery'], ['factory', 'factory'], ['researchlab', 'institute']];

/** What a battle on battle rules 3 sends back (links 5 to 7), read from the battle at its end. */
function reportLinks(setup: BattleSetup, s: GameState, sides: { survivors: BattleUnit[] }[]): ReportLinks {
  const atk = setup.sides.findIndex(x => x.role === 'attacker');
  const built: CityBuildingId[] = [];
  if (atk >= 0) {
    for (const [kind, tag] of SEED_KIND) {
      const now = s.buildings.filter(b => b.owner === atk && b.kind === kind && b.hp > 0).length;
      const brought = setup.sides[atk].structures.filter(k => k === kind).length;
      if (now > brought) built.push(tag);
    }
  }
  const clamp = (v: number) => Math.max(0, Math.min(1e6, Math.floor(Number.isFinite(v) ? v : 0)));
  const wounded = setup.sides.map((_, i) => {
    const present = new Set(sides[i].survivors.filter(u => u.core !== null).map(u => u.core as number));
    const out: number[] = [];
    for (const u of s.units) {
      if (u.owner !== i || u.hp <= 0 || u.core === undefined || u.hero || !isArmyKind(u.kind) || UNITS[u.kind].category !== 'vehicle') continue;
      if (u.hp < WOUNDED_BELOW * maxHpOf(u) && present.has(u.core) && !out.includes(u.core)) out.push(u.core);
    }
    return out.sort((a, b) => a - b);
  });
  return {
    built,
    credits: setup.sides.map((_, i) => clamp(s.players[i]?.credits ?? 0)),
    harvested: setup.sides.map((_, i) => clamp(s.players[i]?.stats.harvested ?? 0)),
    wounded,
    // Battle rules 4: the neutral sites each side holds at the end.
    ...(setup.links?.sites ? { sitesHeld: setup.sides.map((_, i) => (s.sites ?? []).filter(x => x.owner === i).length) } : {}),
  };
}
// round7:planet end

/**
 * Survivors of one seat: infantry and vehicles of ARMY_KINDS alive now, core units first, at most 60.
 * Infantry aboard a living Troop Carrier (the air war) are off the map but alive, so they count.
 * (A Landing Craft would count the same way, but a planet battle has no navy: techAllowed.)
 */
function survivorsOf(s: GameState, seat: number): BattleUnit[] {
  const living = s.units.flatMap(u => (u.hp > 0 && u.carried ? [u, ...u.carried] : [u]));
  const mine = living.filter(u => u.owner === seat && u.hp > 0 && isArmyKind(u.kind) && !u.hero);
  const core = mine.filter(u => u.core !== undefined).sort((a, b) => a.core! - b.core! || a.id - b.id);
  const rest = mine.filter(u => u.core === undefined);
  const out: BattleUnit[] = [];
  const seen = new Set<number>();
  for (const u of [...core, ...rest]) {
    if (out.length >= REPORT_SURVIVORS_MAX) break;
    const slot = u.core !== undefined && !seen.has(u.core) ? u.core : null;
    if (slot !== null) seen.add(slot);
    out.push({ kind: u.kind as ArmyKind, kills: Math.max(0, Math.min(KILLS_MAX, Math.floor(u.kills))), core: slot });
  }
  return out;
}

/**
 * The report of a fought battle, or null while it is still running. With `retreat` (the player
 * leaves a battle still running) the player's team is reported beaten with the survivors present
 * now. City damage per building: of the S structures placed for it, D are gone (destroyed or sold;
 * one captured and still standing is intact), so it loses L - floor(L * (S - D) / S) levels.
 */
export function planetBattleReport(setup: BattleSetup, s: GameState, opts?: { retreat?: boolean }): BattleReport | null {
  const running = s.winner === null;
  const retreat = running && !!opts?.retreat;
  if (running && !retreat) return null;
  const defenderTeam = setup.sides[setup.defenderSeat]?.team ?? 1;
  let winner: 'attacker' | 'defender';
  if (retreat) {
    // The leaver is the human side (seat 0), or seat 0 when nobody is human.
    winner = (setup.sides[0]?.team ?? 0) === defenderTeam ? 'attacker' : 'defender';
  } else {
    winner = teamOf(s, s.winner!) === teamOf(s, setup.defenderSeat as Owner) ? 'defender' : 'attacker';
  }
  const fallen = s.planet?.fallen ?? {};
  const sides = setup.sides.map((side, i) => ({
    faction: side.faction,
    survivors: survivorsOf(s, i),
    heroes: side.heroes.map(h => {
      const u = s.units.find(v => v.owner === i && v.kind === h.kind && v.hero && v.hp > 0);
      if (u && u.hero) return { kind: h.kind, xp: Math.max(h.xp, u.hero.xp), alive: true };
      const fell = i === 0 ? fallen[h.kind] : undefined;
      return { kind: h.kind, xp: Math.max(h.xp, fell ?? h.xp), alive: false };
    }),
  }));
  const cityDamage: Partial<Record<CityBuildingId, number>> = {};
  const standing = new Set(s.buildings.filter(b => b.hp > 0).map(b => b.id));
  const placed = new Map<string, { S: number; D: number }>();
  for (const [id, tag] of s.planet?.city ?? []) {
    const e = placed.get(tag) ?? { S: 0, D: 0 };
    e.S++;
    if (!standing.has(id)) e.D++;
    placed.set(tag, e);
  }
  for (const [tag, L] of Object.entries(setup.cityBuildings) as [CityBuildingId, number][]) {
    const e = placed.get(tag);
    if (!e || !e.S || !L) continue;
    const lost = L - Math.floor((L * (e.S - e.D)) / e.S);
    if (lost > 0) cityDamage[tag] = lost;
  }
  return {
    battleId: setup.battleId,
    winner,
    how: retreat ? 'retreat' : 'fought',
    ticks: s.tick,
    sides,
    cityDamage,
    cityLevelLost: winner === 'attacker' ? 1 : 0,
    // round7:planet begin
    ...(setup.links ? { links: reportLinks(setup, s, sides) } : {}),
    // round7:planet end
  };
}

/** Ticks per step while simulating: the engine's own most per action. */
const SIM_STEP = 600;

/**
 * The battle played out by the computer on every side (Simulate), to its end. The time limit
 * guarantees an end; a hard stop at twice the limit (plus a margin) guards a malformed setup.
 */
export function simulateBattle(setup: BattleSetup, createdAt: number): BattleReport {
  let s = buildPlanetBattle(setup, { id: `planet-${setup.battleId}`, name: setup.regionName, createdAt }, { autopilot: true });
  const stop = Math.max(SIM_STEP, setup.timeLimit) * 2 + SIM_STEP;
  while (s.winner === null && s.tick < stop) s = processAction(s, { type: 'tick', n: SIM_STEP });
  const report = planetBattleReport(setup, s) ?? planetBattleReport(setup, s, { retreat: true })!;
  return { ...report, how: 'simulated' };
}
