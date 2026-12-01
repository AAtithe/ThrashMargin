import { extraLine } from './aiScale';
import { refundGoods } from './industry';
import { airRoleOf, airRoom, ammoMax, isAir, parkAircraft } from './air';
import { isShip } from './naval';
import { OUTMATCH_RESEARCH, outmatched } from './aiStrength';
import { lateGame } from './aiTiers';
import { canQueue, doAttack, doMove, doQueue, doSell } from './commands';
import { canRide, doBoard, doUnload, isStill } from './transport';
import { buildingCentre, dist, distToBuilding } from './grid';
import { doLoadout, loadoutCost, loadoutOf, loadoutProblem } from './loadout';
import { canResearch, doDoctrine, doResearch, doctrineProblem, researchCostOf } from './research';
import {
  BUILDINGS,
  DIFFICULTIES,
  HELIPAD_SLOTS,
  MAX_QUEUE,
  PACED_ORE_FLOOR,
  MODULES,
  UNITS,
  UPGRADES,
  UPGRADE_LINE,
  airSlotsOf,
  hitsGround,
  type AirRole,
  type BuildingKind,
  type Difficulty,
  type Faction,
  type ModuleId,
  type Owner,
  type UnitKind,
  type UpgradeId,
} from './rules';
import { costFor, countBuildings, difficultyFor, isStructure, lineCount, oreLeft, pacedResearch, powerOf, queueCap, researchModeOf, techAllowed, unlocked } from './state';
import { isEnemy } from './sides';
import type { Building, GameState, Unit } from './types';
import { buildingSpec, buildingSpecOf, factionOf, menuOf, unitSpec, unitSpecOf } from './specs';
// round7:fortification. The commander and the Fortification line (aiFortification.ts).
import { fortificationNext, wantsPointDefence } from './aiFortification';
import { aiChoosePath, eraNext, researchReady } from './aiEras';
import { erasOn } from './eras';
// round7:structures begin.
import { apparentSpecOf, strategicOn } from './structures';
// round7:structures end.

/**
 * The computer commander's air power, anti-air and research (fireline-round4-design.md, workstream
 * A). Called once a decision from the commander in ai.ts, after its own structures and units, and
 * only on advanced tech (never in a mission, never on standard tech, where it returns at once).
 *
 *  - Anti-air in proportion to the opponent's aircraft: Skyhunters, Flak Tracks and Flak Cannons,
 *    and none at all while the opponent has no aircraft.
 *  - Once its economy and the plan's turrets stand, and out of credits to spare: a Research Lab, then
 *    a Helipad (two on Hard).
 *  - Research in a fixed order by difficulty, while credits allow: the `classic` list in a classic
 *    battle, the `lines` list (with its doctrines) in a development-lines one (round 5).
 *  - Development lines only: a fixed loadout per vehicle kind by difficulty, fitted as each module
 *    is unlocked, and none while the economy is in crisis or the ore is running out.
 *  - Aircraft up to its plan and its Helipads' room.
 *  - Strikes: Gunships at the opponent's haulers and artillery, where the fewest anti-air guns
 *    cover them; Bombers at the thickest cluster of its structures. Aircraft not on a strike are
 *    kept parked on their pads (a rearm order), so the ground army's waves never take them along.
 *  - The air war (2026-11-10): Interceptors in proportion to the opponent's aircraft (Normal and
 *    Hard), bought as anti-air is (before the army is ready, once a Research Lab stands), with a
 *    Helipad more to hold them. Parked, they scramble by themselves (air.ts); an enemy aircraft over
 *    its haulers or structures, out of scramble range, draws one sent by the commander. A Recon
 *    Plane (Normal and Hard) once the opponent fields a Stealth Tank, bought the same way, sent over
 *    the one nearest its base and kept on it so its guns can see it. A Heavy Bomber on Hard, flown
 *    with the Bombers. Airlift raids with a Troop Carrier (Normal and Hard): see airlift() below.
 */

interface AirTactics {
  helipads: number;
  gunships: number;
  bombers: number;
  /**
   * Research order: `classic` is the round 4 list; `lines` for a development-lines battle; `paced`
   * replaces `lines` when the battle's size uses paced research (round 6): each line's Mk II
   * straight after its Mk I.
   */
  research: { classic: UpgradeId[]; lines: UpgradeId[]; paced: UpgradeId[] };
  /** Development lines only: the modules wanted per vehicle kind, in the order they are fitted. */
  loadouts: Partial<Record<UnitKind, ModuleId[]>>;
  /** Gunships that go together on a strike. */
  gunshipGroup: number;
  /** Ticks between strikes. */
  strikeInterval: number;
  /** Anti-air wanted per enemy aircraft: Skyhunters, Flak Tracks; Flak Cannons per two aircraft. */
  skyhuntersPer: number;
  flaktracksPer: number;
  flakCannons: number;
  /** Interceptors wanted per enemy aircraft, and at most. */
  interceptorsPer: number;
  interceptorsMax: number;
  /** A Recon Plane against Stealth Tanks. */
  recon: boolean;
  /** Heavy Bombers, once a Tech Centre and a Research Lab stand. */
  heavyBombers: number;
  /** Troop Carriers for airlift raids, and how many infantry it sends in one. */
  carriers: number;
  airliftSize: number;
}

/**
 * Ore left on the map (credits' worth) below which nothing new goes on air or research. Maps start
 * with 50,000 to 75,000 and are mostly mined out between the 20th and 30th minute.
 */
const AIR_ORE_FLOOR = 20000;
/** Tiles from its haulers or structures within which an enemy aircraft draws one of its Interceptors. */
const DEFEND_RANGE = 8;

const AIR_TACTICS: Record<Difficulty, AirTactics> = {
  easy: {
    helipads: 1,
    gunships: 1,
    bombers: 0,
    research: { classic: ['refining'], lines: ['refining'], paced: ['refining', 'plating', 'refining2', 'plating2'] },
    loadouts: {},
    gunshipGroup: 1,
    strikeInterval: 3000,
    skyhuntersPer: 1,
    flaktracksPer: 0,
    flakCannons: 1,
    interceptorsPer: 0,
    interceptorsMax: 0,
    recon: false,
    heavyBombers: 0,
    carriers: 0,
    airliftSize: 0,
  },
  normal: {
    helipads: 1,
    gunships: 1,
    bombers: 1,
    research: {
      classic: ['refining', 'plating', 'calibration', 'airframes', 'engines', 'countermeasures'],
      lines: ['refining', 'plating', 'calibration', 'airframes', 'engines', 'refining2', 'plating2', 'reactive'],
      paced: ['refining', 'engines', 'engines2', 'fieldrepair', 'refining2', 'plating', 'plating2', 'reactive', 'calibration', 'autoloaders', 'airframes'],
    },
    loadouts: { tank: ['longbarrel'], hauler: ['orecage'] },
    gunshipGroup: 1,
    strikeInterval: 1500,
    skyhuntersPer: 2,
    flaktracksPer: 0.5,
    flakCannons: 2,
    interceptorsPer: 0.5,
    interceptorsMax: 1,
    recon: true,
    heavyBombers: 0,
    carriers: 1,
    airliftSize: 5,
  },
  hard: {
    helipads: 2,
    gunships: 2,
    bombers: 2,
    research: {
      classic: ['refining', 'calibration', 'plating', 'engines', 'airframes', 'countermeasures'],
      lines: ['refining', 'calibration', 'plating', 'engines', 'airframes', 'refining2', 'plating2', 'autoloaders', 'heat', 'composite', 'engines2'],
      paced: ['refining', 'engines', 'engines2', 'fieldrepair', 'refining2', 'calibration', 'autoloaders', 'heat', 'plating', 'plating2', 'composite', 'airframes'],
    },
    loadouts: {
      tank: ['longbarrel', 'tracks'],
      bastion: ['longbarrel', 'tracks'],
      flametank: ['tracks', 'smoke'],
      buggy: ['fueltank'],
      hauler: ['orecage'],
    },
    gunshipGroup: 2,
    strikeInterval: 1200,
    skyhuntersPer: 2,
    flaktracksPer: 1,
    flakCannons: 3,
    interceptorsPer: 0.5,
    interceptorsMax: 2,
    recon: true,
    heavyBombers: 1,
    carriers: 1,
    airliftSize: 6,
  },
};

/**
 * Round 6 (fireline-round6-design.md, workstream A): each army's changes to its air plan. Meridian
 * flies today's numbers; Ashen's Kestrels are cheaper and rearm sooner, so on Hard it keeps one
 * more of them.
 */
const AIR_FACTION_TACTICS: Record<Faction, Partial<Record<Difficulty, Partial<AirTactics>>>> = {
  meridian: {},
  ashen: {
    hard: { gunships: 3 },
  },
};

/**
 * This side's aircraft kind for a role: the first on its army's Air list (the Gunship and Bomber for
 * Meridian, the Kestrel and Firebrand for Ashen). `heavy` asks for one that takes a whole Helipad (the
 * Heavy Bomber), otherwise one that does not, so a bomber role never picks the heavy one by its place
 * on the list. Read by its spec, never by a kind's name.
 */
function airKindFor(s: GameState, owner: Owner, role: AirRole, heavy = false): UnitKind | null {
  // High tiers' aircraft (drones, Pathfinder, Stratos) are bought by aiTiers.ts, never as the role's staple.
  const k = menuOf(factionOf(s, owner), 'air').find(k => UNITS[k as UnitKind]?.airRole === role && !UNITS[k as UnitKind].tier && airSlotsOf(k as UnitKind) >= HELIPAD_SLOTS === heavy);
  return (k as UnitKind | undefined) ?? null;
}

/** The structures and anti-air units that count as anti-air cover, and how far each reaches. */
function coverOf(s: GameState, enemy: Building[], foes: Unit[]): { x: number; y: number; r: number; b?: Building }[] {
  const out: { x: number; y: number; r: number; b?: Building }[] = [];
  for (const b of enemy) if (b.kind === 'flakcannon') out.push({ x: b.x + 0.5, y: b.y + 0.5, r: (buildingSpecOf(s, b).weapon?.range ?? 7) + 1, b });
  for (const u of foes) {
    if (u.kind !== 'flaktrack' && u.kind !== 'skyhunter' && airRoleOf(u) !== 'intercept') continue;
    out.push({ x: u.x, y: u.y, r: (unitSpecOf(s, u).weapon?.range ?? 6) + 1 });
  }
  return out;
}

/** How many anti-air guns cover the point (x, y). */
function danger(cover: { x: number; y: number; r: number; b?: Building }[], x: number, y: number): number {
  let n = 0;
  for (const c of cover) if ((c.b ? distToBuilding(x, y, c.b) : dist(x, y, c.x, c.y)) <= c.r) n++;
  return n;
}

import { characterSpec } from './characters';

export function airPlan(s: GameState, owner: Owner, home: { x: number; y: number }, enemy: Building[], foes: Unit[]): void {
  if (s.mission || !techAllowed(s, owner, 'helipad')) return;
  const diff: Difficulty = owner === 0 && s.autopilotDifficulty ? s.autopilotDifficulty : s.difficulty;
  // Commander characters (characters.ts): the side's character, as the commander reads it; unchanged without one.
  const d = characterSpec(s, owner, difficultyFor(s, diff, owner));
  const over = AIR_FACTION_TACTICS[factionOf(s, owner)][diff];
  const t = over ? { ...AIR_TACTICS[diff], ...over } : AIR_TACTICS[diff];
  const p = s.players[owner];
  const count = (k: BuildingKind) => countBuildings(s, owner, k);
  const mine = s.units.filter(u => u.owner === owner);
  const queued = (kind: UnitKind) => mine.filter(u => u.kind === kind).length + Object.values(p.queues).reduce((a, q) => a + (q ?? []).filter(i => i.kind === kind).length, 0);

  // With no refinery or no hauler the economy comes first: strikes only.
  const crisis = count('refinery') === 0 || !mine.some(u => u.kind === 'hauler');
  const lines = researchModeOf(s) === 'lines';
  const ore = oreLeft(s);
  // 0. Loadouts (development lines): the difficulty's modules, as each is unlocked; none while the
  // economy is in crisis or the ore is running out (the last credits buy hulls, not modules).
  if (lines) fitLoadouts(s, owner, t, crisis || ore < AIR_ORE_FLOOR);
  // The commander spends every credit on units as it comes in. Anything here is paid for by taking
  // back units queued but not yet started, and (but for anti-air) only once the army at home is up
  // to the next wave's size and to the opponent's army, as the commander's own extras are.
  const mem = s.ai[owner];
  const armed = mine.filter(u => unitSpecOf(s, u).weapon && !isAir(u)).length;
  // An army that can take ground: not aircraft, and not ships (the naval war), which cannot reach a
  // structure inland. The last stand and recovery read this.
  const landArmed = mine.filter(u => unitSpecOf(s, u).weapon && !isAir(u) && !isShip(u)).length;
  const foeArmy = foes.filter(u => unitSpecOf(s, u).weapon && !isAir(u)).length;
  const paced0 = pacedResearch(s);
  // 2026-11-25: at a paced game size, never while outmatched by value (aiStrength.ts): a head count let 19
  // infantry read as ready against 15 tanks, and the commander bought a Helipad and a gunship instead.
  const armyReady = armed >= Math.max(Math.min(d.waveCap, d.firstWave + mem.wave * d.waveGrowth), foeArmy * 0.9) && !(paced0 && outmatched(s, owner));

  // 1. Anti-air, in proportion to what the opponent flies.
  // High tiers: a Stratos cannot be fought, so it buys no anti-air.
  const foeAir = foes.filter(u => isAir(u) && !UNITS[u.kind].untouchable).length;
  if (foeAir > 0 && !crisis) {
    if (queued('skyhunter') < Math.min(8, Math.ceil(foeAir * t.skyhuntersPer)) && p.queues.infantry.length < queueCap(s, owner, 'infantry') && fund(s, owner, unitSpec(s, owner, 'skyhunter').cost))
      if (canQueue(s, owner, 'infantry', 'skyhunter')) doQueue(s, owner, 'infantry', 'skyhunter');
    if (queued('flaktrack') < Math.min(4, Math.ceil(foeAir * t.flaktracksPer)) && p.queues.vehicle.length < queueCap(s, owner, 'vehicle') && fund(s, owner, vehiclePrice(s, owner, 'flaktrack')))
      if (canQueue(s, owner, 'vehicle', 'flaktrack')) doQueue(s, owner, 'vehicle', 'flaktrack');
    const cannons = count('flakcannon') + (p.queues.building.some(q => q.kind === 'flakcannon') ? 1 : 0);
    if (cannons < Math.min(t.flakCannons, Math.ceil(foeAir / 2))) queueStructure(s, owner, 'flakcannon');
  }
  // Interceptors are anti-air too, so they come before the army is ready, as Skyhunters do: once a
  // Research Lab stands, one on the Helipads' room, or a Helipad more to hold them.
  // Round 6 merge: every aircraft kind below is the army's own for its role (airKindFor).
  const interceptKind = airKindFor(s, owner, 'intercept');
  const scoutKind = airKindFor(s, owner, 'scout');
  const interceptors = interceptKind && foeAir > 0 && !crisis ? Math.min(t.interceptorsMax, Math.ceil(foeAir * t.interceptorsPer)) : 0;
  if (interceptKind && interceptors > 0 && count('researchlab') > 0 && queued(interceptKind) < interceptors) {
    if (airRoom(s, owner) > 0) {
      if ((p.queues.air.length === 0 || (p.queues.air.length < lineCount(s, owner, 'air') && extraLine(s, p.credits))) && fund(s, owner, unitSpec(s, owner, interceptKind).cost) && canQueue(s, owner, 'air', interceptKind)) doQueue(s, owner, 'air', interceptKind);
    } else if (count('helipad') < t.helipads + 1) queueStructure(s, owner, 'helipad');
  }
  // A Recon Plane against Stealth Tanks, likewise ahead of the army: its guns cannot hit what they cannot see.
  const stealthy = foes.filter(f => UNITS[f.kind].stealth && isEnemy(s, owner, f.owner));
  const recon = scoutKind && t.recon && stealthy.length > 0 && !crisis ? 1 : 0;
  if (scoutKind && recon && count('helipad') > 0 && queued(scoutKind) < recon) {
    if (airRoom(s, owner) > 0) {
      if ((p.queues.air.length === 0 || (p.queues.air.length < lineCount(s, owner, 'air') && extraLine(s, p.credits))) && fund(s, owner, unitSpec(s, owner, scoutKind).cost) && canQueue(s, owner, 'air', scoutKind)) doQueue(s, owner, 'air', scoutKind);
    } else if (count('helipad') < t.helipads + 1) queueStructure(s, owner, 'helipad');
  }
  // With the map's ore running low, what credits are left go on the army, not on structures,
  // aircraft or research that pay back only over time; with it all gone, the last stand below.
  if (ore <= 0) lastStand(s, owner, landArmed);
  // Broke with no income and no way to buy one back: sell what it can live without (recover).
  else if (crisis) recover(s, owner, landArmed);
  // An opponent with nothing left that shoots: everything idle goes in, wave or no wave.
  mopUp(s, owner, mine);
  // Paced research (round 6, development lines at a size above Quick): the Lab comes early and
  // research starts without waiting for the army or the aircraft, while the map has ore to pay for
  // it. Short of the price, the commander notes what it is saving for (the hold in ai.ts reads it).
  const paced = pacedResearch(s);
  // round7:fortification begin. Point Defence while being shelled, once the doctrine is researched.
  if (!crisis && wantsPointDefence(s, owner, diff, ore)) queueStructure(s, owner, 'pointdefence');
  // round7:fortification end.
  // The era tree (aiEras.ts): the next era's path as soon as its door opens; free, so before anything else.
  const eras = erasOn(s);
  if (eras) aiChoosePath(s, owner);
  if (paced) {
    delete mem.researchFor;
    if (!crisis && ore >= PACED_ORE_FLOOR && count('researchlab') < 1 && !p.queues.building.some(q => q.kind === 'researchlab'))
      if (count('factory') > 0 && count('refinery') >= d.refineries && count('turret') >= 1) queueStructure(s, owner, 'researchlab');
    // 2026-11-25: no new research while outmatched in the field (aiStrength.ts): the credits go on the
    // army. The Fortification line is the exception: it answers shelling, which a side behind needs most.
    if (!p.research && count('researchlab') > 0 && !crisis && ore >= PACED_ORE_FLOOR) {
      // 2026-11-29: not in the late game (aiTiers.ts lateGame): there, falling behind in research is the larger risk.
      const behind = outmatched(s, owner, OUTMATCH_RESEARCH) && !lateGame(s, owner);
      const fort0 = /* round7:fortification */ fortificationNext(s, owner, diff);
      // The era tree: a Fortification mark its era does not yet allow waits, and the list skips such marks.
      const fort = fort0 && (!eras || researchReady(s, owner, fort0)) ? fort0 : null;
      const next = fort ?? (behind ? null : eras ? eraNext(s, owner, t.research.paced) : nextResearch(s, owner, t.research.paced, true));
      const pos = next && UPGRADE_LINE[next];
      if (next && pos && pos.mark === 3) {
        const line = pos.line;
        if (!p.doctrines?.[line] && doctrineProblem(s, owner, line, next) === null) doDoctrine(s, owner, line, next);
      }
      if (next) {
        const cost = researchCostOf(s, next, owner);
        if (p.credits >= cost && canResearch(s, owner, next)) doResearch(s, owner, next);
        else mem.researchFor = cost;
      }
    }
  }
  if (crisis || !armyReady || ore < AIR_ORE_FLOOR) {
    strikes(s, owner, t, home, enemy, foes, mine.filter(isAir));
    return;
  }

  // 2. A Research Lab and Helipads, once the economy and the turrets stand.
  // Interceptors and a Recon Plane, when the opponent gives a reason, take a Helipad more.
  // A Troop Carrier takes a Helipad place, and a Heavy Bomber a whole pad more.
  const heavyKind = airKindFor(s, owner, 'bomb', true);
  const transportKind = airKindFor(s, owner, 'transport');
  const carriers = transportKind ? t.carriers : 0;
  const heavy = heavyKind && t.heavyBombers > 0 && unlocked(s, owner, heavyKind) ? t.heavyBombers : 0;
  const pads = t.helipads + (interceptors + recon + carriers > 0 ? 1 : 0) + heavy;
  const based = count('factory') > 0 && count('uplink') > 0 && count('refinery') >= d.refineries && count('turret') >= d.turrets;
  if (based) {
    if (count('researchlab') < 1) queueStructure(s, owner, 'researchlab');
    else if (count('helipad') < pads) queueStructure(s, owner, 'helipad');
  }

  // 3. Aircraft, up to the plan and the Helipads' room: Interceptors and the Recon Plane first.
  let saving = based && (count('researchlab') < 1 || count('helipad') < pads);
  if (airRoom(s, owner) > 0) {
    // By role, from the army's own Air list: the Gunship and Bomber, or Ashen's Kestrel and Firebrand;
    // the air war's Interceptor, Recon Plane, Troop Carrier and Heavy Bomber for both.
    const strafe = airKindFor(s, owner, 'strafe');
    const bomb = airKindFor(s, owner, 'bomb');
    const want: UnitKind | null =
      interceptKind && queued(interceptKind) < interceptors
        ? interceptKind
        : scoutKind && queued(scoutKind) < recon
          ? scoutKind
          : strafe && queued(strafe) < t.gunships
            ? strafe
            : bomb && queued(bomb) < t.bombers
              ? bomb
              : transportKind && queued(transportKind) < carriers
                ? transportKind
                : heavyKind && queued(heavyKind) < heavy
                  ? heavyKind
                  : null;
    if (want && unlocked(s, owner, want)) {
      saving = true;
      if ((p.queues.air.length === 0 || (p.queues.air.length < lineCount(s, owner, 'air') && extraLine(s, p.credits))) && fund(s, owner, unitSpec(s, owner, want).cost) && canQueue(s, owner, 'air', want)) doQueue(s, owner, 'air', want);
    }
  }

  // 4. Research, in the difficulty's order, once the Helipads stand and the aircraft are on their way.
  // Skipped when paced: the paced block above has already done the research.
  if (!paced && !saving && !p.research && count('researchlab') > 0) {
    const list = lines ? t.research.lines : t.research.classic;
    const next = eras ? eraNext(s, owner, list) : nextResearch(s, owner, list, lines);
    const pos = next && lines ? UPGRADE_LINE[next] : undefined;
    if (next && pos && pos.mark === 3) {
      // Doctrines are free: commit the line first.
      const line = pos.line;
      if (!p.doctrines?.[line] && doctrineProblem(s, owner, line, next) === null) doDoctrine(s, owner, line, next);
    }
    if (next && fund(s, owner, researchCostOf(s, next, owner)) && canResearch(s, owner, next)) doResearch(s, owner, next);
  }

  // 5. Strikes.
  strikes(s, owner, t, home, enemy, foes, mine.filter(isAir));
}

/** The first item of a research list not yet done, whose structures stand, and whose branch is not closed. */
function nextResearch(s: GameState, owner: Owner, list: UpgradeId[], lines: boolean): UpgradeId | undefined {
  const p = s.players[owner];
  return list.find(
    id =>
      !(p.upgrades ?? []).includes(id) &&
      UPGRADES[id].requires.every(k => countBuildings(s, owner, k) > 0) &&
      // A branch whose line already holds the other doctrine is closed (never happens to the plan, but defend).
      !(lines && UPGRADE_LINE[id]?.mark === 3 && p.doctrines?.[UPGRADE_LINE[id]!.line] && p.doctrines[UPGRADE_LINE[id]!.line] !== id),
  );
}

/**
 * The ore is gone and the army with it: the air structures are sold (the Lab first, a Helipad only
 * with no aircraft left to serve) and whatever credits remain become infantry, which the commander's
 * waves send in as a last push. Without this a side can sit for the rest of the battle on a few
 * hundred credits, saving for a structure it will never afford, while its opponent does the same.
 */
/** With the map mined out: structures sold for a last stand, in order (never the yard, a Barracks, turrets, housing or Farms). */
const MINED_OUT_SPARE: BuildingKind[] = ['refinery', 'fuelwell', 'foundry', 'munitions', 'trainingcentre', 'techcentre', 'strikecommand', 'protoworks', 'repairbay', 'uplink', 'shipyard', 'helipad', 'depot', 'factory'];

function lastStand(s: GameState, owner: Owner, armed: number): void {
  const p = s.players[owner];
  if (p.queues.building.length) return;
  // 2026-11-27: with the ore gone, every spare structure becomes troops, army or no army (it used to
  // wait for the army to be gone first, and two sides with a few riflemen each traded them to the cap).
  if (armed > 0 && p.credits >= UNITS.rifleman.cost) {
    const kind: UnitKind = p.credits >= unitSpec(s, owner, 'grenadier').cost && unlocked(s, owner, 'grenadier') ? 'grenadier' : 'rifleman';
    if (p.queues.infantry.length < queueCap(s, owner, 'infantry') && canQueue(s, owner, 'infantry', kind)) doQueue(s, owner, 'infantry', kind);
    return;
  }
  if (p.credits < 300) {
    const flying = s.units.some(u => u.owner === owner && isAir(u));
    const spare = s.buildings.find(b => b.owner === owner && (b.kind === 'researchlab' || b.kind === 'flakcannon' || /* round7:fortification */ b.kind === 'pointdefence' || (b.kind === 'helipad' && !flying)));
    if (spare) {
      doSell(s, owner, spare.id);
      return;
    }
    // 2026-11-27: with the ore gone, everything that only ever earned or built from it is spare too,
    // in this order, and then every Generator but one: two mined-out commanders once sat for an hour
    // on eighteen and twenty-four structures each, neither with the price of a rifleman.
    if (p.credits < UNITS.rifleman.cost) {
      for (const kind of MINED_OUT_SPARE) {
        const b = s.buildings.find(x => x.owner === owner && x.kind === kind && x.hp > 0);
        if (b) {
          doSell(s, owner, b.id);
          return;
        }
      }
      const generators = s.buildings.filter(x => x.owner === owner && x.kind === 'power' && x.hp > 0);
      if (generators.length > 1) {
        doSell(s, owner, generators[generators.length - 1].id);
        return;
      }
      // Last of all the turrets: a trickle of riflemen never breaks a turret line, and two mined-out
      // sides behind theirs traded riflemen to the cap. A last force is worth more than a turret now.
      const turret = s.buildings.find(x => x.owner === owner && (x.kind === 'rocketturret' || x.kind === 'turret') && x.hp > 0);
      if (turret) {
        doSell(s, owner, turret.id);
        return;
      }
    }
  }
  const kind: UnitKind = p.credits >= unitSpec(s, owner, 'grenadier').cost && unlocked(s, owner, 'grenadier') ? 'grenadier' : 'rifleman';
  if (p.queues.infantry.length < queueCap(s, owner, 'infantry') && canQueue(s, owner, 'infantry', kind)) doQueue(s, owner, 'infantry', kind);
}

/**
 * No income, and not the credits to restore it: no refinery and less than one costs, or a refinery
 * and no hauler and less than one costs. Without this both commanders of a long Coast battle once
 * sat for an hour on a few hundred credits each, saving for the one thing that would pay again,
 * with the map's ore still there. Units queued but not started are taken back first (fund); then,
 * one a decision, the structures it can live without are sold, the Research Lab first and Generators
 * never; with nothing left to sell, the last stand: whatever remains goes on infantry.
 */
function recover(s: GameState, owner: Owner, armed: number): void {
  const p = s.players[owner];
  if (p.queues.building.length) return;
  const has = (k: BuildingKind) => s.buildings.some(b => b.owner === owner && b.kind === k && b.hp > 0);
  const hauling = s.units.some(u => u.owner === owner && u.kind === 'hauler') || p.queues.vehicle.some(q => q.kind === 'hauler');
  const need = !has('refinery') ? costFor(s, owner, 'refinery') : !hauling ? costFor(s, owner, 'hauler') : 0;
  if (!need || p.credits >= need || fund(s, owner, need)) return;
  const flying = s.units.some(u => u.owner === owner && isAir(u));
  const sailing = s.units.some(u => u.owner === owner && isShip(u));
  const spare: [BuildingKind, boolean][] = [
    ['researchlab', true],
    ['helipad', !flying],
    ['shipyard', !sailing],
    ['flakcannon', true],
    // round7:fortification: a Point Defence emplacement wins nothing back.
    ['pointdefence', true],
    ['techcentre', true],
    ['strikecommand', true],
    ['repairbay', true],
    // 2026-11-27: the economy's own structures, which earn nothing without a refinery and a hauler.
    // Without them a side broke after its haulers fell kept its Foundry and Munitions Works to the
    // cap, a few hundred credits short of a hauler (fireline-design.md).
    ['munitions', true],
    ['trainingcentre', true],
    ['foundry', true],
    ['fuelwell', true],
  ];
  for (const [kind, ok] of spare) {
    if (!ok) continue;
    const b = s.buildings.find(x => x.owner === owner && x.kind === kind && x.hp > 0);
    if (b) {
      doSell(s, owner, b.id);
      return;
    }
  }
  // No troops and not the price of one: the last resort, structures that cannot win the battle back
  // (a Naval Yard whose ships cannot reach the last enemy structures inland, a Helipad, the Uplink,
  // turrets), and then any Generator but the last: two broke sides once sat for the rest of the
  // battle on five Generators each, neither able to pay for a rifleman. Never the yard, a Barracks,
  // a Factory or a refinery.
  if (armed === 0 && p.credits < UNITS.rifleman.cost) {
    const last: BuildingKind[] = ['shipyard', 'helipad', 'uplink', 'rocketturret', 'turret'];
    for (const kind of last) {
      const b = s.buildings.find(x => x.owner === owner && x.kind === kind && x.hp > 0);
      if (b) {
        doSell(s, owner, b.id);
        return;
      }
    }
    const generators = s.buildings.filter(x => x.owner === owner && x.kind === 'power' && x.hp > 0);
    if (generators.length > 1) {
      doSell(s, owner, generators[generators.length - 1].id);
      return;
    }
  }
  // Nothing left to sell: train what the credits allow, and send everything that can take ground at
  // the opponent now, wave or no wave. Waiting cannot help a side with no income; two such sides
  // once faced each other for an hour, one with a Buggy and a Grenadier idle at home.
  lastStand(s, owner, armed);
  if (armed > 0 && s.tick >= s.ai[owner].nextAttack) allIn(s, owner, s.units.filter(u => u.owner === owner));
}

/**
 * The opponent has no armed unit left anywhere: every idle armed unit of ours goes at its structure
 * nearest it, attack-move, whatever the wave's size. Without this a winning side whose only armed
 * units were ships, or too few for its next wave, could sit for an hour beside an opponent reduced
 * to a Barracks and three Generators. Units already ordered somewhere are left alone.
 */
function mopUp(s: GameState, owner: Owner, mine: Unit[]): void {
  // An attack like any other: not before the commander's first attack is due (a scripted hold-off,
  // or a harness's quiet battle, sets that far off).
  if (s.tick < s.ai[owner].nextAttack) return;
  // Every enemy unit and structure on the map, seen or not: the commander already knows the map. A
  // side defending with turrets alone is not defenceless: the waves deal with it as ever.
  // 2026-11-27: a weapon that cannot fire at the ground (an Interceptor's) defends nothing from an
  // attack on the ground: one Interceptor once kept a side with no other army safe to the cap.
  if (s.units.some(f => f.hp > 0 && unitSpecOf(s, f).weapon && unitSpecOf(s, f).weapon!.canHitGround !== false && isEnemy(s, owner, f.owner))) return;
  if (s.buildings.some(b => b.hp > 0 && buildingSpecOf(s, b).weapon && isEnemy(s, owner, b.owner))) return;
  allIn(s, owner, mine);
}

/**
 * Every idle armed unit that can take ground (not aircraft, not ships, which cannot reach a structure
 * inland), attack-move at the opponent's structure nearest it.
 */
function allIn(s: GameState, owner: Owner, mine: Unit[]): void {
  const targets = s.buildings.filter(b => b.hp > 0 && isStructure(b) && isEnemy(s, owner, b.owner));
  if (!targets.length) return;
  for (const u of mine) {
    if (!unitSpecOf(s, u).weapon || isAir(u) || isShip(u) || u.order.type !== 'idle' || u.engage) continue;
    let best = targets[0];
    let bestD = Infinity;
    for (const b of targets) {
      const c = buildingCentre(b);
      const d = dist(u.x, u.y, c.x, c.y);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    const c = buildingCentre(best);
    doMove(s, owner, [u.id], c.x, c.y, true);
  }
}

/**
 * Saves up for something costing `need`: units queued but not yet started (never a hauler or
 * anti-air) are taken back, refunded in full, latest first, until the credits are there. When even
 * that is not enough it still takes them back, so the credits build up over the next decisions
 * instead of going straight into more units. True once `need` is in hand.
 */
export function fund(s: GameState, owner: Owner, need: number): boolean {
  const p = s.players[owner];
  const spare = (k: string) => k !== 'hauler' && k !== 'skyhunter' && k !== 'flaktrack';
  for (const cat of ['vehicle', 'infantry'] as const) {
    const q = p.queues[cat];
    for (let i = q.length - 1; i >= 0 && p.credits < need; i--) {
      if (q[i].progress !== 0 || !spare(q[i].kind)) continue;
      const kind = q[i].kind;
      const extra = q[i].extra ?? 0;
      const [item] = q.splice(i, 1);
      p.credits += costFor(s, owner, kind) + extra;
      refundGoods(p, item);
    }
  }
  return p.credits >= need;
}

/**
 * What the commander budgets for one vehicle of this kind: its base price and the current loadout's
 * modules (none in a classic battle, so the classic sum is unchanged to the credit).
 */
export const vehiclePrice = (s: GameState, owner: Owner, kind: UnitKind): number => unitSpec(s, owner, kind).cost + loadoutCost(loadoutOf(s, owner, kind));

/** Development lines: sets each kind's loadout to the difficulty's modules already unlocked, or none. */
function fitLoadouts(s: GameState, owner: Owner, t: AirTactics, bare: boolean): void {
  const ups = s.players[owner].upgrades ?? [];
  for (const kind of Object.keys(t.loadouts) as UnitKind[]) {
    const want = bare ? [] : (t.loadouts[kind] ?? []).filter(m => ups.includes(MODULES[m].unlock));
    if (loadoutProblem(s, owner, kind, want) === null) doLoadout(s, owner, kind, want);
  }
}

/**
 * Queues a structure when nothing else is building; a Generator first when it would take power too
 * low (as the commander's own plan does).
 */
export function queueStructure(s: GameState, owner: Owner, kind: BuildingKind): void {
  const p = s.players[owner];
  if (p.queues.building.length) return;
  const pw = powerOf(s, owner);
  const want: BuildingKind = pw.made - pw.used + buildingSpec(s, owner, kind).power < 10 ? 'power' : kind;
  if (!unlocked(s, owner, want) || !fund(s, owner, buildingSpec(s, owner, want).cost)) return;
  if (canQueue(s, owner, 'building', want)) doQueue(s, owner, 'building', want);
}

function strikes(
  s: GameState,
  owner: Owner,
  t: AirTactics,
  home: { x: number; y: number },
  enemy: Building[],
  foes: Unit[],
  craft: Unit[],
): void {
  const mem = s.ai[owner];
  const alive = new Map(craft.map(u => [u.id, u]));
  let out = (mem.airIds ?? []).filter(id => alive.has(id));
  const cover = coverOf(s, enemy, foes);
  const parked = (u: Unit) => u.order.type === 'rearm';
  const full = (u: Unit) => (u.ammo ?? 0) >= ammoMax(u);

  // Back from a strike (rearming or parked): no longer out.
  out = out.filter(id => !parked(alive.get(id)!));

  // Gunships still out whose target has gone: the next target near them, or home.
  const targets = foes.filter(f => (f.kind === 'hauler' || f.kind === 'artillery' || f.kind === 'missilecarrier') && isEnemy(s, owner, f.owner));
  const pickFor = (from: { x: number; y: number }): Unit | null => {
    let best: Unit | null = null;
    let bestScore = Infinity;
    for (const f of targets) {
      const risk = danger(cover, f.x, f.y);
      if (risk > 1) continue;
      const score = dist(from.x, from.y, f.x, f.y) + risk * 12 + (f.kind === 'hauler' ? 0 : 4);
      if (score < bestScore) {
        bestScore = score;
        best = f;
      }
    }
    return best;
  };

  // A Gunship out on a strike whose target has gone (now idle): on to the next, or home.
  for (const id of out) {
    const u = alive.get(id)!;
    if (airRoleOf(u) !== 'strafe' || u.order.type !== 'idle') continue;
    const next = (u.ammo ?? 0) > 0 ? pickFor(u) : null;
    if (next) doAttack(s, owner, [u.id], next.id);
  }
  // Anything else idle goes home to its pad; a Recon Plane circling keeps circling until its fuel says.
  for (const u of craft) if (u.order.type === 'idle' && airRoleOf(u) !== 'scout') parkAircraft(s, u);
  out = out.filter(id => !parked(alive.get(id)!));

  const due = s.tick >= (mem.nextAirStrike ?? 0);
  // Gunships: a group of full ones parked at home, at the safest hauler or artillery piece.
  const ready = craft.filter(u => airRoleOf(u) === 'strafe' && parked(u) && full(u) && !out.includes(u.id));
  // A group as large as the plan, or as all the Gunships it has: a lone survivor once sat parked
  // for fourteen minutes waiting for a partner that never came.
  const gunships = craft.filter(u => airRoleOf(u) === 'strafe').length;
  if (due && enemy.length && ready.length > 0 && ready.length >= Math.min(t.gunshipGroup, gunships)) {
    const target = pickFor(home);
    if (target) {
      const ids = ready.map(u => u.id);
      doAttack(s, owner, ids, target.id);
      out = out.concat(ids);
      mem.nextAirStrike = s.tick + t.strikeInterval;
    }
  }
  // round7:structures: strategic structures on (Decoys in play).
  const strat = strategicOn(s);
  // Bombers: each full one at the thickest knot of structures the fewest guns cover.
  const bombers = craft.filter(u => airRoleOf(u) === 'bomb' && parked(u) && full(u) && !out.includes(u.id));
  if (due && bombers.length && enemy.length) {
    let best: Building | null = null;
    let bestScore = -Infinity;
    for (const b of enemy) {
      const c = buildingCentre(b);
      let near = 0;
      // round7:structures: with strategic structures on, a cluster counts by what it looks like it is
      // worth too, so a Decoy passing for a Tech Centre draws the bombers (apparentSpecOf).
      if (strat) {
        for (const o of enemy) if (distToBuilding(c.x, c.y, o) <= 2.5) near += (apparentSpecOf(s, o, owner).weapon ? 1.5 : 1) * (0.6 + apparentSpecOf(s, o, owner).cost / 2500);
      } else {
        for (const o of enemy) if (distToBuilding(c.x, c.y, o) <= 2.5) near += buildingSpecOf(s, o).weapon ? 1.5 : 1;
      }
      const score = near - danger(cover, c.x, c.y) - dist(home.x, home.y, c.x, c.y) * 0.02;
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
    if (best && bestScore > 0.5) {
      const ids = bombers.map(u => u.id);
      doAttack(s, owner, ids, best.id);
      out = out.concat(ids);
      mem.nextAirStrike = s.tick + t.strikeInterval;
    }
  }
  mem.airIds = out;
  airlift(s, owner, t, home, enemy, craft, cover);

  // Interceptors: an enemy aircraft over its haulers or structures draws the nearest one fit to
  // fight (parked full, or aloft with half its missiles), one each. Enemy gunships hunt haulers out
  // at the ore, beyond any Helipad's scramble range, so the commander sends them itself.
  const fighters = craft.filter(u => airRoleOf(u) === 'intercept' && u.stance !== 'hold');
  if (fighters.length) {
    const guarded: { x: number; y: number }[] = s.units.filter(u => u.owner === owner && u.kind === 'hauler' && u.hp > 0);
    const mineB = s.buildings.filter(b => b.owner === owner && b.hp > 0);
    const near = (f: Unit) => guarded.some(g => dist(g.x, g.y, f.x, f.y) <= DEFEND_RANGE) || mineB.some(b => distToBuilding(f.x, f.y, b) <= DEFEND_RANGE);
    const chased = new Set(fighters.map(u => (u.order.type === 'attack' ? u.order.target : 0)));
    for (const f of foes) {
      if (!isAir(f) || UNITS[f.kind].untouchable || !isEnemy(s, owner, f.owner) || chased.has(f.id) || !near(f)) continue;
      let best: Unit | null = null;
      let bestD = Infinity;
      for (const u of fighters) {
        const fit = parked(u) ? full(u) && u.order.type === 'rearm' : u.order.type !== 'attack' && (u.ammo ?? 0) * 2 >= ammoMax(u);
        if (!fit || chased.has(-u.id)) continue;
        const d = dist(u.x, u.y, f.x, f.y);
        if (d < bestD) {
          bestD = d;
          best = u;
        }
      }
      if (!best) break;
      doAttack(s, owner, [best.id], f.id);
      chased.add(f.id);
      chased.add(-best.id);
    }
  }

  // The Recon Plane, fuelled and parked, over the enemy Stealth Tank nearest home, so the guns there
  // can see it. Without one it stays parked.
  const stealthy = foes.filter(f => UNITS[f.kind].stealth && isEnemy(s, owner, f.owner));
  if (stealthy.length) {
    for (const u of craft) {
      // Parked, only once refuelled; aloft, it follows the tank as it moves.
      if (airRoleOf(u) !== 'scout' || (parked(u) && !full(u))) continue;
      let best: Unit | null = null;
      let bestD = Infinity;
      for (const f of stealthy) {
        const d = dist(home.x, home.y, f.x, f.y);
        if (d < bestD) {
          bestD = d;
          best = f;
        }
      }
      const o = u.order;
      const heading = o.type === 'move' ? { x: o.x, y: o.y } : o.type === 'idle' ? { x: u.x, y: u.y } : null;
      if (best && (!heading || dist(heading.x, heading.y, best.x, best.y) > 3)) doMove(s, owner, [u.id], best.x, best.y, false);
    }
  }
}

/** Ticks an airlift may spend boarding before it goes with whoever is aboard, or gives up. */
const AIRLIFT_BOARD_TICKS = 600;
/** Ticks it may spend flying before it gives up and comes home. */
const AIRLIFT_FLY_TICKS = 1800;

/**
 * Airlift raids (Normal and Hard): a parked Troop Carrier takes `airliftSize` idle infantry from home
 * to the opponent's refinery (any structure, without one) that the fewest anti-air guns cover, sets
 * them down three tiles short of it, and they attack-move on it while the carrier flies home. One at
 * a time, every two strike intervals (its own timer, not the strikes'); boarding gives up after a minute (going with whoever is aboard), the
 * flight after three.
 */
function airlift(s: GameState, owner: Owner, t: AirTactics, home: { x: number; y: number }, enemy: Building[], craft: Unit[], cover: { x: number; y: number; r: number; b?: Building }[]): void {
  if (!t.carriers) return;
  const mem = s.ai[owner];
  const lift = mem.airlift ?? null;
  if (lift) {
    const c = craft.find(u => u.id === lift.carrier);
    if (!c) {
      mem.airlift = null;
      return;
    }
    const aboard = c.carried?.length ?? 0;
    if (lift.phase === 'board') {
      const walking = s.units.filter(u => lift.ids.includes(u.id) && u.boarding === c.id).length;
      if ((walking === 0 && aboard > 0) || (s.tick - lift.since > AIRLIFT_BOARD_TICKS && aboard > 0)) {
        doMove(s, owner, [c.id], lift.x, lift.y, false);
        doUnload(s, owner, c.id);
        // Replaced, never changed in place: the memory is copied shallowly between states.
        mem.airlift = { ...lift, ids: lift.ids.slice(), phase: 'fly', since: s.tick };
      } else if (walking === 0 || s.tick - lift.since > AIRLIFT_BOARD_TICKS) {
        mem.airlift = null;
        if (aboard) doUnload(s, owner, c.id);
      }
      return;
    }
    // Flying: once they are out, they go in and the carrier goes home.
    if (aboard === 0) {
      const out = s.units.filter(u => lift.ids.includes(u.id) && u.owner === owner).map(u => u.id);
      const tgt = s.buildings.find(b => b.id === lift.target && b.hp > 0);
      if (out.length) {
        if (tgt) doAttack(s, owner, out, tgt.id);
        else doMove(s, owner, out, lift.x, lift.y, true);
      }
      parkAircraft(s, c);
      mem.airlift = null;
    } else if (s.tick - lift.since > AIRLIFT_FLY_TICKS) {
      parkAircraft(s, c);
      if (!c.drop) doUnload(s, owner, c.id);
      mem.airlift = null;
    }
    return;
  }
  // A new one: a parked carrier, enough idle infantry at home, a target, and the strike timer.
  if (s.tick < (mem.nextAirlift ?? 0) || !enemy.length) return;
  const c = craft.find(u => airRoleOf(u) === 'transport' && u.order.type === 'rearm' && !u.carried?.length && isStill(s, u));
  if (!c) return;
  const busy = new Set([...(mem.waveIds ?? []), ...(mem.raidIds ?? []), ...(mem.siteParties ?? []).flatMap(p => p.ids)]);
  const idle = s.units
    .filter(u => u.owner === owner && canRide(u) && unitSpecOf(s, u).weapon && hitsGround(unitSpecOf(s, u).weapon!) && u.order.type === 'idle' && !busy.has(u.id) && dist(u.x, u.y, home.x, home.y) < 14)
    .sort((a, b) => dist(a.x, a.y, c.x, c.y) - dist(b.x, b.y, c.x, c.y) || a.id - b.id)
    .slice(0, t.airliftSize);
  if (idle.length < Math.min(4, t.airliftSize)) return;
  const refineries = enemy.filter(b => b.kind === 'refinery');
  let best: Building | null = null;
  let bestScore = Infinity;
  for (const b of refineries.length ? refineries : enemy) {
    const ctr = buildingCentre(b);
    const score = danger(cover, ctr.x, ctr.y) * 10 + dist(home.x, home.y, ctr.x, ctr.y) * 0.05;
    if (score < bestScore) {
      bestScore = score;
      best = b;
    }
  }
  if (!best) return;
  const ctr = buildingCentre(best);
  const d = dist(home.x, home.y, ctr.x, ctr.y) || 1;
  const x = ctr.x + ((home.x - ctr.x) / d) * 3;
  const y = ctr.y + ((home.y - ctr.y) / d) * 3;
  doBoard(s, owner, idle.map(u => u.id), c.id);
  mem.airlift = { carrier: c.id, ids: idle.map(u => u.id), x, y, target: best.id, phase: 'board', since: s.tick };
  // Its own timer: sharing the strikes' once held the Bombers back for good.
  mem.nextAirlift = s.tick + t.strikeInterval * 2;
}
