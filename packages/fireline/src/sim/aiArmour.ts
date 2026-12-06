/**
 * Round 11: the computer and Armour Command (fireline-round11-vehicles.md section 3). Everything here
 * answers "as before" without `setup.armourCommand` (armourAiOn false) and on Easy, so a battle without
 * the toggle, every older save, every mission and every Easy commander plays exactly as it did.
 *
 * Section 3.1 (Normal and harder, with the toggle; the fixes are behind it so that battles without it
 * replay as before):
 *  - Anti-air against armed aircraft only (armedAir): unarmed scouts buy none.
 *  - Repair Trucks go to the hurt: an idle truck drives to the most hurt own vehicle within
 *    TRUCK_REACH (mendHurt).
 *  - Loadouts from Mk I: Smoke launchers and fuel tanks where they fit as soon as they open, Side skirts
 *    on the heavier hulls once Heavy assembly lands (armourLoadouts).
 *
 * Section 3.2 and 3.3 (Normal, Hard and Brutal; the tuning marked Hard is Hard and Brutal only):
 *  - Research: Heavy assembly after Armour plating, Combat engineering after Heavy plating; Hard adds
 *    Breakthrough, the Bulwark character Hull-down (armourResearch).
 *  - One Armour Works once Heavy assembly is done (armourStructures).
 *  - The mix by measured worth (armourMix): Flame Tank 4, Bastion 2, the Buggy at half; Tank Destroyers
 *    when the enemy fields armour, Mortar Carriers when it fields infantry, two APCs a wave on Hard.
 *  - Tank Destroyers between waves wait in ambush on the approach to the base (ambushes).
 *  - APCs take four soldiers aboard at home and set them down near the target (apcs).
 *  - One Pioneer: mines across the main approach, MINE_OUT tiles out from the yard, then wrecks
 *    recovered near home (pioneers).
 *  - The Smoke screen on the wave as it comes within SMOKE_REACH of an enemy defence (useSmoke).
 *  - Hard: the wave's guns (Artillery, Mortar and Missile Carriers) keep GUN_BACK tiles behind its body
 *    (gunLine), and a wave of FLANK_WAVE or more sends its FLANK_SIZE fastest vehicles round to one side
 *    of the enemy's body to strike side and rear arcs (flank).
 *
 * Pure like the rest of src/sim/: no clock, no dice; every choice is a function of the state.
 */
import { isAir } from './air';
import { armourCommandOn, doLayMine, layMineProblem, minesLeft } from './armour';
import { characterOf } from './characters';
import { canQueue, doMove, doQueue, doStance } from './commands';
import { buildingCentre, dist, distToBuilding } from './grid';
import { doPower, powerProblem } from './mission';
import { doBoard, doUnload, unloadProblem } from './transport';
import { ARMOUR_COMMAND_GATES, HEAVY_WORKS_KINDS, MODULES, UNITS, UPGRADES, UPGRADE_LINE, hardPlay, type BuildingKind, type Difficulty, type ModuleId, type Owner, type UnitKind, type UpgradeId } from './rules';
import { isAlly } from './sides';
import { LATE_HEAVY, lateGame } from './aiTiers';
import { unitSpecOf } from './specs';
import { countBuildings, lineCount } from './state';
import type { Building, GameState, Unit } from './types';

type Pt = { x: number; y: number };

/** True when the commander plays Armour Command in this battle (the toggle, never a mission). */
export const armourAiOn = (s: GameState): boolean => !!s.setup?.armourCommand && armourCommandOn(s);

/** Normal and harder play the section; Easy never does. */
const plays = (diff: Difficulty): boolean => diff === 'normal' || hardPlay(diff);

const has = (s: GameState, owner: Owner, id: UpgradeId): boolean => !!s.players[owner].upgrades?.includes(id);
const isVehicle = (u: Unit): boolean => UNITS[u.kind].category === 'vehicle';

function toward(a: Pt, b: Pt, by: number): Pt {
  const d = dist(a.x, a.y, b.x, b.y) || 1;
  return { x: a.x + ((b.x - a.x) / d) * by, y: a.y + ((b.y - a.y) / d) * by };
}
function middleOf(us: Unit[]): Pt {
  let x = 0;
  let y = 0;
  for (const u of us) {
    x += u.x;
    y += u.y;
  }
  return { x: x / us.length, y: y / us.length };
}
const clampTo = (s: GameState, p: Pt): Pt => ({ x: Math.max(1.5, Math.min(s.mapW - 1.5, p.x)), y: Math.max(1.5, Math.min(s.mapH - 1.5, p.y)) });
/** A point `side` tiles off the line from a to b, at b. */
function aside(a: Pt, b: Pt, side: number): Pt {
  const d = dist(a.x, a.y, b.x, b.y) || 1;
  return { x: b.x - ((b.y - a.y) / d) * side, y: b.y + ((b.x - a.x) / d) * side };
}

// ---- 3.1: anti-air, Repair Trucks, loadouts -----------------------------------------------------

/**
 * The enemy aircraft the anti-air plan answers: with the toggle (Normal and harder), armed ones only,
 * so a Recon Plane or an unarmed drone buys no Flak Track. The list as given otherwise.
 */
export function armedAir(s: GameState, diff: Difficulty, air: Unit[]): Unit[] {
  if (!armourAiOn(s) || !plays(diff)) return air;
  return air.filter(u => !!unitSpecOf(s, u).weapon);
}

/** Tiles within which an idle Repair Truck goes to a hurt vehicle. */
export const TRUCK_REACH = 12;
/** A vehicle under this share of its health is hurt enough to go to. */
const HURT = 0.8;

/** Idle Repair Trucks drive to the most hurt own vehicle within TRUCK_REACH (each truck its own). */
export function mendHurt(s: GameState, owner: Owner, diff: Difficulty, units: Unit[]): void {
  if (!armourAiOn(s) || !plays(diff)) return;
  const taken = new Set<number>();
  for (const t of units) {
    if (t.kind !== 'repairtruck' || t.order.type !== 'idle' || t.engage) continue;
    let best: Unit | null = null;
    let worst = HURT;
    for (const u of units) {
      if (u === t || !isVehicle(u) || isAir(u) || taken.has(u.id) || u.kind === 'repairtruck') continue;
      const share = u.hp / (u.maxHp ?? UNITS[u.kind].hp);
      if (share >= worst || dist(u.x, u.y, t.x, t.y) > TRUCK_REACH) continue;
      worst = share;
      best = u;
    }
    if (!best) continue;
    taken.add(best.id);
    if (dist(best.x, best.y, t.x, t.y) > 1.5) doMove(s, owner, [t.id], best.x, best.y, false);
  }
}

/**
 * The difficulty's loadout table with Armour Command's picks (Normal and harder): Smoke launchers and
 * fuel tanks on every combat vehicle they fit, Side skirts on the heavier hulls, the difficulty's own
 * modules first where it has them (the caller fits the first that are open, up to the kind's slots).
 * The table as given otherwise (the same object).
 */
export function armourLoadouts(s: GameState, diff: Difficulty, table: Partial<Record<UnitKind, ModuleId[]>>): Partial<Record<UnitKind, ModuleId[]>> {
  if (!armourAiOn(s) || !plays(diff)) return table;
  const out: Partial<Record<UnitKind, ModuleId[]>> = { ...table };
  const add = (k: UnitKind, ms: ModuleId[]) => {
    const list = [...(out[k] ?? [])];
    for (const m of ms) if (!list.includes(m) && MODULES[m].fits.includes(k)) list.push(m);
    out[k] = list;
  };
  add('tank', ['skirts', 'smoke']);
  add('bastion', ['skirts']);
  add('flametank', ['skirts']);
  add('tankdestroyer', ['longbarrel', 'skirts']);
  add('apc', ['skirts']);
  add('buggy', ['fueltank']);
  add('mortar', ['fueltank']);
  return out;
}

// ---- Research -----------------------------------------------------------------------------------

/**
 * The research list with Armour Command's marks put in (Normal and harder): Heavy assembly after
 * Armour plating, Combat engineering after Heavy plating (each appended when the list lacks its
 * anchor), and on Hard Breakthrough after that; the Bulwark character takes Hull-down instead. The
 * list as given without the toggle or on Easy (the same array).
 */
export function armourResearch(s: GameState, owner: Owner, diff: Difficulty, list: UpgradeId[]): UpgradeId[] {
  if (!armourAiOn(s) || !plays(diff)) return list;
  const out: UpgradeId[] = list.filter(id => id !== 'heavyassembly' && id !== 'combateng' && id !== 'breakthrough' && id !== 'hulldown');
  const after = (anchor: UpgradeId, id: UpgradeId) => {
    const at = out.indexOf(anchor);
    if (at >= 0) out.splice(at + 1, 0, id);
    else out.push(id);
  };
  after('plating', 'heavyassembly');
  after('plating2', 'combateng');
  const chosen = s.players[owner].doctrines?.armourcommand as UpgradeId | undefined;
  const doctrine = chosen ?? (characterOf(s, owner) === 'bulwark' ? 'hulldown' : hardPlay(diff) ? 'breakthrough' : null);
  if (doctrine) after('combateng', doctrine);
  return lateGates(s, owner, out);
}

/**
 * The late game (aiTiers.ts lateGame) with Armour Command: the research the heavy late vehicles
 * (LATE_HEAVY) wait for goes first, until one of them is open. Armour Command gates them behind its
 * research (ARMOUR_COMMAND_GATES: the Rail Tank Heavy plating, the Rotary Cannon Autoloaders, the
 * Atomic Tank Combat engineering, and the Rail and Atomic Tanks an Armour Works, so Heavy assembly);
 * the difficulty's order put those marks last, so a held late game on DEFAULT_SETUP fielded no heavy
 * vehicle by minute 35 (build log, round 11 fix). The kind whose missing research costs least is
 * chosen, its line's earlier mark first. The list as given before the late game or once one is open.
 */
function lateGates(s: GameState, owner: Owner, list: UpgradeId[]): UpgradeId[] {
  if (!lateGame(s, owner)) return list;
  let best: UpgradeId[] | null = null;
  let bestCost = Infinity;
  for (const [kind] of LATE_HEAVY) {
    const chain: UpgradeId[] = [];
    const need = (id: UpgradeId) => {
      const pos = UPGRADE_LINE[id];
      if (pos && pos.mark > 1) {
        const before = (Object.keys(UPGRADE_LINE) as UpgradeId[]).find(k => UPGRADE_LINE[k]!.line === pos.line && UPGRADE_LINE[k]!.mark === pos.mark - 1);
        if (before) need(before);
      }
      if (!has(s, owner, id) && !chain.includes(id)) chain.push(id);
    };
    const gate = ARMOUR_COMMAND_GATES[kind];
    if (gate) need(gate);
    if (HEAVY_WORKS_KINDS.includes(kind)) need('heavyassembly');
    // One already open (or open but for its structures): nothing to hurry.
    if (!chain.length) return list;
    const cost = chain.reduce((a, id) => a + UPGRADES[id].cost, 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = chain;
    }
  }
  if (!best) return list;
  const first = best;
  return [...first, ...list.filter(id => !first.includes(id))];
}

// ---- Structures ---------------------------------------------------------------------------------

/** The Armour Works in the plan (ai.ts nextStructure), once Heavy assembly is done. Empty otherwise. */
export function armourStructures(s: GameState, owner: Owner, diff: Difficulty | null): [BuildingKind, number][] {
  if (!diff || !plays(diff) || !armourAiOn(s) || !has(s, owner, 'heavyassembly')) return [];
  return [['armourworks', 1]];
}

// ---- The mix ------------------------------------------------------------------------------------

/**
 * The vehicle weights with Armour Command's (Normal and harder): Flame Tank 4 and Bastion 2 (more as
 * the enemy calls for them), the Buggy at half outside raids, and the new kinds: Tank Destroyers
 * against armour, Mortar Carriers against infantry, and on Hard up to APC_WAVE APCs. The weights as
 * given otherwise (the same array). Kinds not yet open are left for the caller's draw to pass over.
 */
export const APC_WAVE = 2;
export function armourMix(s: GameState, owner: Owner, diff: Difficulty, vehicles: [UnitKind, number][], armourHeavy: boolean, infantryHeavy: boolean, units: Unit[]): [UnitKind, number][] {
  if (!armourAiOn(s) || !plays(diff)) return vehicles;
  const out = vehicles.map(([k, w]): [UnitKind, number] => {
    if (k === 'flametank') return [k, Math.max(w, 4)];
    if (k === 'bastion') return [k, Math.max(w, 2)];
    if (k === 'buggy') return [k, w * 0.5];
    return [k, w];
  });
  out.push(['tankdestroyer', armourHeavy ? 3 : 1]);
  out.push(['mortar', infantryHeavy ? 2 : 0.5]);
  if (hardPlay(diff)) {
    const apcs = units.filter(u => u.kind === 'apc').length + s.players[owner].queues.vehicle.filter(q => q.kind === 'apc').length;
    if (apcs < APC_WAVE) out.push(['apc', 1]);
  }
  return out;
}

/**
 * One Pioneer (Normal and harder), queued once Combat engineering is done and an Armour Works stands,
 * when the vehicle queue is free and the credits allow. True when queued.
 */
export function wantPioneer(s: GameState, owner: Owner, diff: Difficulty, units: Unit[], reserve: number): boolean {
  if (!armourAiOn(s) || !plays(diff) || !has(s, owner, 'combateng') || countBuildings(s, owner, 'armourworks') < 1) return false;
  const p = s.players[owner];
  if (units.some(u => u.kind === 'pioneer') || p.queues.vehicle.some(q => q.kind === 'pioneer')) return false;
  if (p.queues.vehicle.length > 0 || p.credits < UNITS.pioneer.cost + reserve || !canQueue(s, owner, 'vehicle', 'pioneer')) return false;
  doQueue(s, owner, 'vehicle', 'pioneer');
  return true;
}

/** Credits from which the extra vehicle lines are kept busy while the commander saves (section 3.2). */
export const BUSY_LINE_CREDITS = 1500;
/** The Works kinds the extra line takes at an idle Armour Works, dearest first. */
const WORKS_PICKS: UnitKind[] = ['atomictank', 'railtank', 'bastion'];

/**
 * The extra lines kept busy (Normal and harder, with the toggle; section 3.2). Every line is filled
 * from the difficulty's line reserve already, except while the commander saves: for a structure or
 * research (the unit purchases wait) or for a dear vehicle it has rolled (ai.ts advancedUnits,
 * `waiting`). Then, from BUSY_LINE_CREDITS, a side with a second vehicle line (a second War Factory or
 * the Armour Works) keeps one vehicle on the queue for each line beyond the first, one a turn: with
 * an Armour Works standing the dearest Works kind it can pay for (only the Works builds those, and
 * faster), otherwise a Battle Tank. The first line rests, so the saving still gets there. True when it
 * queued one. Nothing without the toggle or on Easy.
 */
export function busyLine(s: GameState, owner: Owner, diff: Difficulty, upkeepOk: (kind: UnitKind) => boolean): boolean {
  if (!armourAiOn(s) || !plays(diff)) return false;
  const p = s.players[owner];
  if (p.credits < BUSY_LINE_CREDITS || p.queues.vehicle.length >= lineCount(s, owner, 'vehicle') - 1) return false;
  const works = countBuildings(s, owner, 'armourworks') > 0;
  const picks: UnitKind[] = works ? [...WORKS_PICKS, 'tank'] : ['tank'];
  for (const kind of picks) {
    if (!upkeepOk(kind) || !canQueue(s, owner, 'vehicle', kind)) continue;
    doQueue(s, owner, 'vehicle', kind);
    return true;
  }
  return false;
}

// ---- In the field -------------------------------------------------------------------------------

/** Tiles out from the yard toward the enemy at which the Pioneer lays its mines. */
export const MINE_OUT = 10;
/** Tiles out from home at which Tank Destroyers wait in ambush. */
export const AMBUSH_OUT = 8;
/** Tiles from an enemy defence within which the wave lays smoke on itself. */
export const SMOKE_REACH = 8;
/** Tiles from its target at which an APC sets its soldiers down. */
export const APC_DROP = 5;
/** Tiles behind the wave's body that its guns keep (Hard). */
export const GUN_BACK = 2;
/** A wave this size or more flanks (Hard), with this many of its fastest vehicles. */
export const FLANK_WAVE = 8;
export const FLANK_SIZE = 3;
/** Tiles to the side of the enemy's body the flank goes. */
const FLANK_WIDE = 6;

const DEFENCES: BuildingKind[] = ['turret', 'rocketturret', 'flakcannon', 'samsite', 'pointdefence', 'bunker'];
const GUNS: UnitKind[] = ['artillery', 'mortar', 'missilecarrier'];

/** The spots across the main approach where the Pioneer lays, MINE_OUT tiles out, one tile apart. */
export function mineSpots(home: Pt, enemyHome: Pt): Pt[] {
  const out: Pt[] = [];
  const c = toward(home, enemyHome, MINE_OUT);
  for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const p = aside(home, c, k);
    out.push({ x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 });
  }
  return out;
}

/**
 * Armour Command in the field, once a tick of the commander (Normal and harder, with the toggle):
 * Repair Trucks, Tank Destroyers in ambush, the Pioneer, APCs, the Smoke screen, and on Hard the gun
 * line and the flank. Units in `busy` (the wave, a raid) are the wave's and are steered only by the
 * wave's own rules here.
 */
export function armourField(
  s: GameState,
  owner: Owner,
  diff: Difficulty,
  units: Unit[],
  reserve: Unit[],
  wave: Unit[],
  home: Pt,
  enemyHome: Pt,
  enemy: Building[],
  foes: Unit[],
): void {
  if (!armourAiOn(s) || !plays(diff)) return;
  mendHurt(s, owner, diff, units);
  ambushes(s, owner, reserve, home, enemyHome);
  pioneers(s, owner, units, home, enemyHome, foes);
  apcs(s, owner, units, reserve, wave, enemy, foes);
  useSmoke(s, owner, wave, enemy);
  if (hardPlay(diff) && wave.length) {
    gunLine(s, owner, wave);
    flank(s, owner, wave, foes);
  }
}

/** Idle Tank Destroyers in the reserve wait in ambush on the approach, spread across it, holding fire until it comes. */
function ambushes(s: GameState, owner: Owner, reserve: Unit[], home: Pt, enemyHome: Pt): void {
  const tds = reserve.filter(u => u.kind === 'tankdestroyer' && u.order.type === 'idle' && !u.engage).sort((a, z) => a.id - z.id);
  if (!tds.length) return;
  const c = toward(home, enemyHome, AMBUSH_OUT);
  tds.forEach((u, i) => {
    const side = i % 2 ? -1 - Math.floor(i / 2) * 2 : 1 + Math.floor(i / 2) * 2;
    const at = clampTo(s, aside(home, c, side));
    if (dist(u.x, u.y, at.x, at.y) > 1.5) doMove(s, owner, [u.id], at.x, at.y, false);
    else if (u.stance !== 'guard') doStance(s, owner, [u.id], 'guard');
  });
}

/** The Pioneer: mines across the approach while it has any and the side may lay more; then restocks or recovers wrecks. */
function pioneers(s: GameState, owner: Owner, units: Unit[], home: Pt, enemyHome: Pt, foes: Unit[]): void {
  for (const p of units) {
    if (p.kind !== 'pioneer' || p.order.type !== 'idle') continue;
    // Never into a fight: an armed enemy close by sends it home.
    if (foes.some(f => !isAir(f) && unitSpecOf(s, f).weapon && dist(f.x, f.y, p.x, p.y) < 6)) {
      if (dist(p.x, p.y, home.x, home.y) > 4) doMove(s, owner, [p.id], home.x, home.y, false);
      continue;
    }
    const laid = new Set((s.mines ?? []).filter(m => isAlly(s, m.owner, owner)).map(m => `${Math.floor(m.x)},${Math.floor(m.y)}`));
    const spot = mineSpots(home, enemyHome).find(m => !laid.has(`${Math.floor(m.x)},${Math.floor(m.y)}`));
    if (spot && minesLeft(p) > 0) {
      if (Math.floor(p.x) === Math.floor(spot.x) && Math.floor(p.y) === Math.floor(spot.y)) {
        if (layMineProblem(s, owner, [p.id]) === null) doLayMine(s, owner, [p.id]);
      } else doMove(s, owner, [p.id], spot.x, spot.y, false);
      continue;
    }
    if (spot && minesLeft(p) === 0) {
      const works = s.buildings.find(b => b.owner === owner && b.hp > 0 && (b.kind === 'armourworks' || b.kind === 'repairbay'));
      if (works && distToBuilding(p.x, p.y, works) > 1.5) {
        const c = buildingCentre(works);
        doMove(s, owner, [p.id], c.x, c.y, false);
        continue;
      }
    }
    // Recovery: the nearest wreck within 20 tiles of home with no armed enemy beside it.
    let best: Pt | null = null;
    let bd = 20;
    for (const w of s.wrecks ?? []) {
      const d = dist(w.x, w.y, home.x, home.y);
      if (d >= bd || foes.some(f => unitSpecOf(s, f).weapon && dist(f.x, f.y, w.x, w.y) < 6)) continue;
      bd = d;
      best = w;
    }
    if (best && dist(p.x, p.y, best.x, best.y) > 0.8) doMove(s, owner, [p.id], best.x, best.y, false);
  }
}

/**
 * APCs (Hard builds them): an empty one in the reserve takes up to four idle Rocketeers or Riflemen
 * from beside it; one with the wave sets them down once it is within APC_DROP of an enemy.
 */
function apcs(s: GameState, owner: Owner, units: Unit[], reserve: Unit[], wave: Unit[], enemy: Building[], foes: Unit[]): void {
  const inWave = new Set(wave.map(u => u.id));
  const claimed = new Set<number>();
  for (const c of units) {
    if (c.kind !== 'apc') continue;
    const aboard = c.carried?.length ?? 0;
    if (inWave.has(c.id)) {
      if (!aboard) continue;
      const near = enemy.some(b => distToBuilding(c.x, c.y, b) <= APC_DROP) || foes.some(f => !isAir(f) && dist(f.x, f.y, c.x, c.y) <= APC_DROP);
      if (near && !c.drop && unloadProblem(s, owner, c.id) === null) doUnload(s, owner, c.id);
      continue;
    }
    if (aboard >= (UNITS.apc.carries ?? 4) || c.order.type !== 'idle') continue;
    const riders = reserve
      .filter(u => (u.kind === 'rocketeer' || u.kind === 'rifleman') && u.order.type === 'idle' && !u.boarding && !claimed.has(u.id) && dist(u.x, u.y, c.x, c.y) < 8)
      .sort((a, z) => dist(a.x, a.y, c.x, c.y) - dist(z.x, z.y, c.x, c.y) || a.id - z.id)
      .slice(0, (UNITS.apc.carries ?? 4) - aboard);
    if (!riders.length) continue;
    for (const r of riders) claimed.add(r.id);
    doBoard(s, owner, riders.map(r => r.id), c.id);
  }
}

/** The Smoke screen on the wave's body as it comes within SMOKE_REACH of an enemy defence. */
function useSmoke(s: GameState, owner: Owner, wave: Unit[], enemy: Building[]): void {
  if (wave.length < 3 || s.powers?.[owner]?.smoke !== 0) return;
  const c = middleOf(wave);
  const def = enemy.find(b => b.hp > 0 && DEFENCES.includes(b.kind) && distToBuilding(c.x, c.y, b) <= SMOKE_REACH);
  if (!def) return;
  const at = toward(c, buildingCentre(def), 1.5);
  if (powerProblem(s, owner, 'smoke', at.x, at.y) === null) doPower(s, owner, 'smoke', at.x, at.y);
}

/** Hard: the wave's guns keep GUN_BACK tiles behind its body, on guard, moving up when it does. */
function gunLine(s: GameState, owner: Owner, wave: Unit[]): void {
  const guns = wave.filter(u => GUNS.includes(u.kind));
  const body = wave.filter(u => !GUNS.includes(u.kind) && !isAir(u));
  if (!guns.length || body.length < 3) return;
  const c = middleOf(body);
  // The body's heading: from where the guns are to the body.
  const g = middleOf(guns);
  const back = dist(g.x, g.y, c.x, c.y) < 0.5 ? c : toward(c, g, GUN_BACK);
  for (const u of guns) {
    if (u.engage || u.order.type === 'attack') continue;
    if (u.order.type === 'attackMove' && dist(u.order.x, u.order.y, back.x, back.y) < 2) continue;
    if (dist(u.x, u.y, back.x, back.y) > 3) doMove(s, owner, [u.id], back.x, back.y, true);
  }
}

/** Hard: a big wave in contact sends its fastest vehicles FLANK_WIDE tiles round one side of the enemy's body. */
function flank(s: GameState, owner: Owner, wave: Unit[], foes: Unit[]): void {
  if (wave.length < FLANK_WAVE) return;
  const c = middleOf(wave);
  const near = foes.filter(f => !isAir(f) && unitSpecOf(s, f).weapon && dist(f.x, f.y, c.x, c.y) < 10);
  if (near.length < 3) return;
  const e = middleOf(near);
  const fast = wave
    .filter(u => isVehicle(u) && !GUNS.includes(u.kind) && u.kind !== 'apc' && u.kind !== 'repairtruck' && !u.engage && u.order.type !== 'move')
    .sort((a, z) => unitSpecOf(s, z).speed - unitSpecOf(s, a).speed || a.id - z.id)
    .slice(0, FLANK_SIZE);
  if (fast.length < FLANK_SIZE) return;
  // The side: whichever is nearer the flankers' own middle, fixed by the wave's lowest id for the tie.
  const f = middleOf(fast);
  const left = aside(c, e, FLANK_WIDE);
  const right = aside(c, e, -FLANK_WIDE);
  const to = clampTo(s, dist(f.x, f.y, left.x, left.y) <= dist(f.x, f.y, right.x, right.y) ? left : right);
  const go = fast.filter(u => !(u.order.type === 'attackMove' && dist(u.order.x, u.order.y, to.x, to.y) < 2)).map(u => u.id);
  if (go.length) doMove(s, owner, go, to.x, to.y, true);
}
