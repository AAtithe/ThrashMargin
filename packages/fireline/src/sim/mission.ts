import { doDoctrinePower, doctrinePowerProblem, isDoctrinePower } from './doctrine';
import { kesselFate, kesselFor, kesselStep } from './ace';
import { buildingCentre, dist, distToBuilding, dockTile, frontRow, laneRow, occupancy, onMap, passable, tileAt } from './grid';
import { generateMap, isWalkable } from './map';
import { next, seedFromString } from './rng';
import {
  BARRAGE_DAMAGE,
  BARRAGE_GAP,
  BARRAGE_SHELLS,
  BARRAGE_SPLASH,
  BUILDINGS,
  DIFFICULTIES,
  FLIGHT_TICKS,
  HERO_ABILITY,
  HERO_COOLDOWN_PER_LEVEL,
  HERO_DAMAGE_PER_LEVEL,
  TALENT_COOLDOWN_MUL,
  TALENT_DAMAGE_MUL,
  TALENT_HP_MUL,
  talentEffects,
  type TalentEffect,
  HERO_HP_PER_LEVEL,
  HERO_XP_ABILITY,
  HERO_XP_STRUCTURE,
  OVERDRIVE_TICKS,
  POWERS,
  MISSILE_DAMAGE,
  RECON_TICKS,
  REINFORCEMENTS,
  SIDE_NAMES,
  SPY_BLACKOUT_TICKS,
  DETECTOR_RANGE,
  SPY_SABOTAGE_TICKS,
  FORGED_TICKS,
  SPY_STEAL_MAX,
  SPY_STEAL_SHARE,
  UNITS,
  ORDER_QUEUE_MAX,
  heroLevelFor,
  CRUISE_DAMAGE,
  IRON_DOME_SHOTS,
  IRON_DOME_TICKS,
  SMOKE_TICKS,
  MISSION_STRUCTURE_POWERS,
  PARADROP,
  PARADROP_CLEARANCE,
  SETTLED_MAX,
  type BuildingKind,
  type HeroKind,
  type Owner,
  type SupportPower,
  type UnitKind,
} from './rules';
import { computerSides, isAlly, isEnemy, peopleOf, playedByPerson, sidesOf, startOf } from './sides';
import { addBuilding, addUnit, exploredOf, isStructure, log, newAiMemory, setupOf, updateExplored } from './state';
// round6:B. Heroes in free play: the revive cooldown for a skirmish hero that falls.
import { ACE_MARKS_MAX, HERO_REVIVE_TICKS, TICKS_PER_SECOND } from './rules';
// round7:planet begin
import { spendSupport } from './planetLinks';
// round7:planet end
import { buildingSpecOf, perksFor, unitSpecOf } from './specs';
import type {
  Building,
  GameState,
  MissionContext,
  MissionRuntime,
  MissionOutcome,
  MissionSpec,
  ObjectiveRuntime,
  ObjectiveSpec,
  PlayerState,
  SpawnSpec,
  Unit,
} from './types';
// round7:review begin. The after-action review: the history a new mission starts.
import { newHistory } from './history';
// Air Command (round 9): the Air strike.
import { launchAirStrike } from './air';
// Infantry Command (round 10): the Rangers.
import { rangerKinds } from './infantry';
// Naval Command (round 12): Shore bombardment.
import { bombardShip } from './navalcommand';
import { BOMBARD_DAMAGE, BOMBARD_REACH, BOMBARD_SHELLS, BOMBARD_SPLASH, BOMBARD_TICKS } from './rules';
import { tell } from './state';
import { cutLine } from './commandPost';
import { grantUpgrade, stealableUpgrade, upgradeNewUnit } from './research';
// Spies (fireline-spies-design.md): an Intelligence Centre's analysts, and the Research Lab's secrets.
import { intelActive } from './structures';
import { turnCommander, turnProblem } from './grandDiplomacy';
import { INTEL_SPY_BOOST, SPY_RESEARCH_SETBACK, SPY_WARY_TICKS, UPGRADES } from './rules';
import { commandoProblem, doCommando } from './commandos';
// heroes:E3.
import { rigTrip, startUnrig } from './engineers';
// round7:review end.

/**
 * Missions, heroes, stealth and support powers in the simulation. Pure, like the rest of sim/:
 * no Math.random, no clock. The query functions (`*Problem`, `isDetected`, `heroUnit`,
 * `missionOutcome`, `objectiveLabel`) never change the state; the `do*` and `note*` functions
 * work in place on a state the reducer has already cloned.
 */

// ---------------------------------------------------------------------------------------------
// Setting a mission up

const newPlayer = (owner: Owner, credits: number): PlayerState => ({
  owner,
  name: SIDE_NAMES[owner],
  credits,
  queues: { building: [], infantry: [], vehicle: [], air: [], naval: [] },
  stats: { built: 0, trained: 0, lost: 0, killed: 0, harvested: 0 },
});

/** The centre of a side's Command Yard site: a skirmish's own (s.starts), else the original sites missions use. */
export const startCentre = (s: GameState, owner: Owner) => {
  const st = startOf(s, owner);
  return { x: st.x + 1.5, y: st.y + 1.5 };
};

export function toward(a: { x: number; y: number }, b: { x: number; y: number }, by: number): { x: number; y: number } {
  const d = dist(a.x, a.y, b.x, b.y) || 1;
  return { x: a.x + ((b.x - a.x) / d) * by, y: a.y + ((b.y - a.y) / d) * by };
}

/**
 * Whether a structure fits at (x, y) for a mission's opening layout: the same ground rules as
 * placing one in play (clear walkable ground, no ore, nobody standing there, refinery docks kept
 * free), without the "near your base" rule, and with a one-tile lane kept all round so a base
 * never walls itself in, as the computer's own builder does.
 */
function siteOk(s: GameState, occ: Int32Array, owner: Owner, kind: BuildingKind, x: number, y: number): boolean {
  const spec = BUILDINGS[kind];
  const lane = laneRow(s, owner, y, spec.h);
  if (!onMap(s, x - 1, y - 1) || !onMap(s, x + spec.w, y + spec.h) || !onMap(s, x, lane)) return false;
  for (let ty = y - 1; ty <= y + spec.h; ty++)
    for (let tx = x - 1; tx <= x + spec.w; tx++) {
      const k = tileAt(s, tx, ty);
      if (occ[k]) return false;
      const inside = tx >= x && tx < x + spec.w && ty >= y && ty < y + spec.h;
      if (inside && (!isWalkable(s.tiles[k]) || s.ore[k] > 0)) return false;
    }
  // The lane in front stays clear too: units leave barracks and factories there.
  for (let tx = x - 1; tx <= x + spec.w; tx++) if (onMap(s, tx, lane) && occ[tileAt(s, tx, lane)]) return false;
  for (const u of s.units) if (u.x >= x - 0.2 && u.x < x + spec.w + 0.2 && u.y >= y - 0.2 && u.y < y + spec.h + 0.2) return false;
  for (const b of s.buildings) {
    if (b.kind !== 'refinery') continue;
    const d = dockTile(s, b);
    if (d.x >= x && d.x < x + spec.w && d.y >= y && d.y < y + spec.h) return false;
  }
  if (kind === 'refinery') {
    const fy = frontRow(s, owner, y, spec.h);
    if (!onMap(s, x + 1, fy) || !isWalkable(s.tiles[tileAt(s, x + 1, fy)])) return false;
  }
  return true;
}

/** Puts a structure as near `focus` as the ground allows. Null if there is nowhere within reach. */
export function placeNear(s: GameState, owner: Owner, kind: BuildingKind, focus: { x: number; y: number }): Building | null {
  const spec = BUILDINGS[kind];
  const occ = occupancy(s);
  const fx = Math.round(focus.x);
  const fy = Math.round(focus.y);
  const cands: [number, number, number][] = [];
  for (let y = fy - 16; y <= fy + 16; y++)
    for (let x = fx - 16; x <= fx + 16; x++) {
      if (!onMap(s, x, y)) continue;
      cands.push([x, y, (x + spec.w / 2 - focus.x) ** 2 + (y + spec.h / 2 - focus.y) ** 2]);
    }
  cands.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
  for (const [x, y] of cands) {
    if (!siteOk(s, occ, owner, kind, x, y)) continue;
    const b = addBuilding(s, owner, kind, x, y, -100);
    if (kind === 'refinery') {
      const d = dockTile(s, b);
      const h = addUnit(s, owner, 'hauler', d.x + 0.5, d.y + 0.5);
      h.order = { type: 'harvest', phase: 'seek', tile: -1, refinery: b.id };
    }
    return b;
  }
  return null;
}

/** Where a structure of this kind goes in an opening layout: turrets out front, refineries toward ore. */
export function focusFor(s: GameState, kind: BuildingKind, home: { x: number; y: number }, enemy: { x: number; y: number }) {
  if (kind === 'turret' || kind === 'rocketturret') return toward(home, enemy, 6);
  // Sandbags in a band ahead of the turrets: the base's outer line.
  if (kind === 'wall') return toward(home, enemy, 8);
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
    if (best >= 0) return toward(home, { x: (best % s.mapW) + 0.5, y: ((best / s.mapW) | 0) + 0.5 }, Math.min(bestD * 0.6, 7));
  }
  return home;
}

/** The free tile nearest (x, y): passable, not in `taken`. Searched ring by ring, in a fixed order. */
function freeTile(s: GameState, occ: Int32Array, taken: Set<number>, x: number, y: number, maxR = 10): number {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  for (let r = 0; r <= maxR; r++) {
    let best = -1;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (!passable(s, occ, nx, ny)) continue;
        const k = tileAt(s, nx, ny);
        if (taken.has(k)) continue;
        const d = (nx + 0.5 - x) ** 2 + (ny + 0.5 - y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = k;
        }
      }
    if (best >= 0) return best;
  }
  return -1;
}

/** Adds units one to a tile around (x, y). Returns those that found room. */
export function placeUnits(s: GameState, owner: Owner, kinds: UnitKind[], x: number, y: number): Unit[] {
  const occ = occupancy(s);
  const taken = new Set<number>();
  for (const u of s.units) taken.add(tileAt(s, Math.floor(u.x), Math.floor(u.y)));
  const out: Unit[] = [];
  for (const kind of kinds) {
    if (!(kind in UNITS)) continue;
    const k = freeTile(s, occ, taken, x, y);
    if (k < 0) continue;
    taken.add(k);
    out.push(addUnit(s, owner, kind, (k % s.mapW) + 0.5, ((k / s.mapW) | 0) + 0.5));
  }
  return out;
}

/** Full health of a hero at a level, with side 0's Armour perk. */
export function heroMaxHp(s: GameState, u: Unit, level: number): number {
  const perks = perksFor(s, u.owner);
  const perk = perks ? perks.unitHpMul : 1;
  const talent = hasTalent(u, 'hp') ? TALENT_HP_MUL : 1;
  return Math.max(1, Math.round(unitSpecOf(s, u).hp * perk * (1 + HERO_HP_PER_LEVEL * (level - 1)) * talent));
}

export function setMaxHp(u: Unit, v: number): void {
  // Absent maxHp means UNITS[kind].hp (maxHpOf), whatever the side's army.
  if (v === UNITS[u.kind].hp) delete u.maxHp;
  else u.maxHp = v;
}

/**
 * Heroes placed around (x, y) with their carried xp: level from xp, full health from the level (and
 * side 0's Armour perk), half of it for a wounded hero. Unknown kinds and repeats are skipped.
 * Returns the heroes that found room. Used by missions and planet battles alike.
 */
export function placeHeroes(s: GameState, owner: Owner, heroes: { kind: HeroKind; xp: number; wounded: boolean; talents?: string; marks?: number }[], x: number, y: number): Unit[] {
  const list = heroes.filter((h, i, all) => UNITS[h.kind]?.hero && all.findIndex(o => o.kind === h.kind) === i);
  const placed = placeUnits(s, owner, list.map(h => h.kind), x, y);
  for (const u of placed) {
    const carried = list.find(h => h.kind === u.kind)!;
    const xp = Math.max(0, Math.floor(carried.xp || 0));
    const level = heroLevelFor(xp);
    u.hero = { level, xp, abilityCd: 0 };
    // Hero talents: only when the career has chosen any, so a hero without them is the same object as before.
    const t = typeof carried.talents === 'string' && /^[ab-]{1,2}$/.test(carried.talents) && /[ab]/.test(carried.talents) ? carried.talents : undefined;
    if (t) u.hero.talents = t;
    // The Ace's kill marks, carried from her last mission (ace.ts): only when she has any.
    const marks = Math.min(ACE_MARKS_MAX, Math.floor(Number.isFinite(carried.marks) ? carried.marks! : 0));
    if (u.kind === 'ace' && marks > 0) u.hero.marks = marks;
    const max = heroMaxHp(s, u, level);
    setMaxHp(u, max);
    u.hp = carried.wounded ? Math.max(1, Math.round(max / 2)) : max;
  }
  return placed;
}

/** A fresh battle set up from a mission spec and the campaign's context. Deterministic. */
export function createMissionState(spec: MissionSpec, ctx: MissionContext): GameState {
  const seedText = spec.seed.trim().slice(0, 64) || spec.id;
  const rngSeed = seedFromString(seedText);
  const map = generateMap(rngSeed);
  // Brutal (round 9) is never a mission's commander: a spec naming it plays Normal, as an unknown one does.
  const difficulty = spec.difficulty in DIFFICULTIES && spec.difficulty !== 'brutal' ? spec.difficulty : 'normal';
  const d = DIFFICULTIES[difficulty];
  const perks = { ...ctx.perks };
  const powers0: Partial<Record<SupportPower, number>> = {};
  for (const p of [...spec.powers, ...ctx.extraPowers]) if (p in POWERS) powers0[p] = 0;
  const allowed: (BuildingKind | UnitKind)[] = [];
  for (const k of [...spec.tech, ...ctx.extraTech]) if (!allowed.includes(k)) allowed.push(k);

  const s: GameState = {
    version: 1,
    id: ctx.id,
    name: ctx.name || spec.title,
    createdAt: ctx.createdAt,
    seedText,
    rngSeed,
    difficulty,
    tick: 0,
    tiles: map.tiles,
    ore: map.ore,
    mapW: map.w,
    mapH: map.h,
    explored: '0'.repeat(map.w * map.h),
    units: [],
    buildings: [],
    players: [newPlayer(0, Math.max(0, spec.player.credits + perks.extraStartCredits)), newPlayer(1, Math.max(0, spec.enemy.credits))],
    teams: [0, 1],
    projectiles: [],
    effects: [],
    ai: [newAiMemory(d.firstAttack), newAiMemory(d.firstAttack)],
    autopilot: false,
    nextId: 1,
    winner: null,
    log: [{ tick: 0, text: `${spec.title}. ${spec.summary}`, tone: 'info' }],
    alarms: {},
    mission: {
      id: spec.id,
      ai: spec.enemy.ai,
      objectives: spec.objectives.map(newObjective),
      bonus: spec.bonus.map(newObjective),
      timeLimit: spec.timeLimit ?? null,
      fired: [],
      result: null,
      triggers: spec.triggers.map(t => ({ ...t, ...('spawn' in t && t.spawn ? { spawn: { ...t.spawn } } : {}) })),
      ...(spec.structurePowers ? { structurePowers: [[], []] } : {}),
      ...(ctx.level && ctx.level !== 'normal' ? { level: ctx.level } : {}),
      // Major Kessel (ace.ts, A4): in the missions that name him, until he is destroyed.
      ...(kesselFor(spec, ctx.kessel) ? { kessel: kesselFor(spec, ctx.kessel)! } : {}),
    },
    perks,
    powers: [powers0, {}],
    allowed,
    blackoutUntil: [0, 0],
    recon: [],
  };

  const home0 = startCentre(s, 0);
  const home1 = startCentre(s, 1);
  const site0 = startOf(s, 0);
  const site1 = startOf(s, 1);
  // Side 0: a Command Yard only if the spec asks for one.
  if (spec.player.structures.includes('hq')) addBuilding(s, 0, 'hq', site0.x, site0.y, -100);
  for (const k of spec.player.structures) if (k !== 'hq' && k in BUILDINGS) placeNear(s, 0, k, focusFor(s, k, home0, home1));
  // Side 1: a full base has a Command Yard; an outpost is its structures alone, laid out the same way.
  if (spec.enemy.base === 'full') addBuilding(s, 1, 'hq', site1.x, site1.y, -100);
  for (const k of spec.enemy.structures) if (k !== 'hq' && k in BUILDINGS) placeNear(s, 1, k, focusFor(s, k, home1, home0));

  // Troops stand on the side of their base that faces the middle of the map.
  const muster0 = toward(home0, home1, spec.player.structures.length ? 4 : 0);
  const muster1 = toward(home1, home0, spec.enemy.base === 'full' || spec.enemy.structures.length ? 4 : 0);
  placeUnits(s, 0, spec.player.units, muster0.x, muster0.y);
  const heroes = spec.player.heroes.filter((h, i, all) => all.indexOf(h) === i && ctx.heroes[h] && UNITS[h]?.hero);
  placeHeroes(
    s,
    0,
    heroes.map(kind => ({ kind, xp: ctx.heroes[kind]!.xp, wounded: ctx.heroes[kind]!.wounded, talents: ctx.heroes[kind]!.talents, marks: ctx.heroes[kind]!.marks })),
    muster0.x,
    muster0.y,
  );
  placeUnits(s, 1, spec.enemy.units, muster1.x, muster1.y);
  if (spec.convoy) placeConvoy(s, spec.convoy);
  // heroes:E3. The enemy's rigged structure, laid before the battle by no Engineer (engineers.ts).
  const rigged = spec.rigged ? s.buildings.find(b => b.owner === 1 && b.kind === spec.rigged) : undefined;
  if (rigged) s.rigs = [{ b: rigged.id, side: 1, by: 0, at: 0 }];
  if (spec.structurePowers) syncStructurePowers(s);
  updateExplored(s);
  // round7:review begin. The after-action review: a mission records its history too (src/sim/history.ts).
  s.history = newHistory(s.players.length);
  // round7:review end.
  return s;
}

/**
 * The convoy: side 0's units at (x, y), sent along the route as one move order and the rest
 * queued, so the player may take over at any point. Its ids and its way are kept on the mission.
 */
function placeConvoy(s: GameState, c: NonNullable<MissionSpec['convoy']>): void {
  const route = c.route.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y)).slice(0, 1 + ORDER_QUEUE_MAX);
  const units = placeUnits(s, 0, c.kinds, c.x, c.y);
  if (route.length) {
    for (const u of units) {
      u.order = { type: 'move', x: route[0].x, y: route[0].y };
      u.queue = route.slice(1).map(p => ({ type: 'move', x: p.x, y: p.y }));
    }
  }
  s.mission!.convoy = units.map(u => u.id);
  s.mission!.convoyRoute = [{ x: c.x, y: c.y }, ...route.map(p => ({ x: p.x, y: p.y }))];
}

function newObjective(spec: ObjectiveSpec): ObjectiveRuntime {
  // A hero to keep alive starts the battle alive: that objective reads full from the outset.
  return { spec: { ...spec }, label: objectiveLabel(spec), done: false, failed: false, progress: spec.kind === 'keepAlive' ? 1 : 0 };
}

// ---------------------------------------------------------------------------------------------
// Words

const plural = (name: string) => (/[^aeiou]y$/.test(name) ? `${name.slice(0, -1)}ies` : `${name}s`);
const article = (name: string) => (/^[aeiou]/i.test(name) ? 'an' : 'a');
/** "The Spy" in the middle of a sentence. */
const heroName = (kind: HeroKind) => UNITS[kind].name.replace(/^The /, 'the ');
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function duration(ticks: number): string {
  const secs = Math.round(ticks / 10);
  if (secs >= 60 && secs % 60 === 0) {
    const m = secs / 60;
    return `${m} minute${m === 1 ? '' : 's'}`;
  }
  if (secs > 60) {
    const m = Math.floor(secs / 60);
    return `${m} minute${m === 1 ? '' : 's'} ${secs % 60} seconds`;
  }
  return `${secs} second${secs === 1 ? '' : 's'}`;
}

/** Player-facing words for an objective, e.g. "Destroy 2 enemy Gun Turrets". */
export function objectiveLabel(o: ObjectiveSpec): string {
  switch (o.kind) {
    case 'destroyAll':
      return 'Destroy every enemy unit and structure';
    case 'destroy': {
      const name = BUILDINGS[o.building]?.name ?? o.building;
      return o.count === 1 ? `Destroy the enemy ${name}` : `Destroy ${o.count} enemy ${plural(name)}`;
    }
    case 'survive':
      return `Survive for ${duration(o.ticks)}`;
    case 'keepAlive':
      return `${capital(heroName(o.hero))} must survive`;
    case 'infiltrate':
      return `Infiltrate the enemy ${BUILDINGS[o.building]?.name ?? o.building}`;
    case 'capture':
      return `Capture the enemy ${BUILDINGS[o.building]?.name ?? o.building}`;
    case 'reach':
      return o.who === 'any' ? 'Reach the marked point' : `Get ${heroName(o.who)} to the marked point`;
    case 'holdZone':
      return o.reset
        ? `Hold the marked area for ${duration(o.ticks)} without losing it`
        : `Hold the marked area for ${duration(o.ticks)}`;
    case 'harvest':
      return `Harvest ${o.credits} credits of ore`;
    case 'build': {
      const name = BUILDINGS[o.building]?.name ?? o.building;
      return o.count === 1 ? `Build ${article(name)} ${name}` : `Build ${o.count} ${plural(name)}`;
    }
    case 'escort':
      return o.count === 1 ? 'Bring a convoy vehicle to the marked point' : `Bring ${o.count} convoy vehicles to the marked point`;
    case 'destroyWithin': {
      const name = BUILDINGS[o.building]?.name ?? o.building;
      const what = o.count === 1 ? `the enemy ${name}` : `${o.count} enemy ${plural(name)}`;
      return `Destroy ${what} within ${duration(o.ticks)}`;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Queries

/** The hero of this kind on side `owner`, if alive. */
export function heroUnit(s: GameState, owner: Owner, kind: HeroKind): Unit | undefined {
  return s.units.find(u => u.owner === owner && u.kind === kind && u.hp > 0 && !!u.hero);
}

// Whether side `by` can see a unit: spies.ts holds the Spy's cover rule (fireline-spies-design.md).
export { isDetected } from './spies';

const over = (s: GameState) => s.winner !== null || !!s.mission?.result;

/** Why this hero cannot use its ability on that target now, or null if it can. */
export function abilityProblem(s: GameState, owner: Owner, heroId: number, target?: number): string | null {
  if (over(s)) return 'The battle is over';
  const u = s.units.find(v => v.id === heroId);
  if (!u || u.owner !== owner || u.hp <= 0 || !u.hero) return 'No such hero';
  const kind = u.kind as HeroKind;
  const spec = HERO_ABILITY[kind];
  // The Commando (commandos.ts, C1): Detonate with no target, a charge planted with one.
  if (kind === 'commando') return commandoProblem(s, u, target);
  // The Ace on foot (ace.ts, A2): no tank, no Overdrive.
  if (kind === 'ace' && u.hero.afoot) return 'On foot, the Ace has no tank to overdrive';
  if (u.hero.active?.kind === 'capture') return 'Already capturing';
  // heroes:E3. Rigging or defusing a rig (engineers.ts).
  if (u.hero.active?.kind === 'rig') return 'Busy rigging';
  if (u.hero.active?.kind === 'unrig') return 'Busy defusing';
  // heroes:E5.
  if (u.hero.active?.kind === 'reverse') return 'Busy dismantling';
  if (u.hero.abilityCd > 0) return `${spec.name} is not ready`;
  if (spec.target === 'none') return null;
  const b = Number.isInteger(target) ? s.buildings.find(v => v.id === target && v.hp > 0) : undefined;
  if (!b || !isEnemy(s, owner, b.owner)) return 'Choose an enemy structure';
  if (kind === 'engineer' && b.kind === 'hq') return 'A Command Yard cannot be captured';
  if (kind === 'spy' && b.kind === 'turret') return 'Nothing to learn in a Gun Turret';
  if (kind === 'spy' && b.wary !== undefined && s.tick < b.wary) return `They are on guard there for ${Math.ceil((b.wary - s.tick) / TICKS_PER_SECOND)}s`;
  if (distToBuilding(u.x, u.y, b) > spec.range) return 'Move closer first';
  return null;
}

/** Why side `owner` cannot call this power at (x, y) now, or null if it can. */
/**
 * What every other side a person plays hears of a support power: an enemy's (where `at` is given, only
 * if that side has scouted the spot), and an ally's when there is anything to say. Side 0 alone outside
 * online battles, exactly as the `else if (isEnemy(s, 0, owner))` messages it replaces.
 */
function warnOthers(
  s: GameState,
  owner: Owner,
  at: [number, number] | null,
  enemy: [string, 'info' | 'good' | 'bad'],
  ally?: [string, 'info' | 'good' | 'bad'],
): void {
  for (const p of peopleOf(s)) {
    if (p === owner) continue;
    // Any side not an enemy hears the ally's message, as the else branch did (a power at peace included).
    const m = isEnemy(s, p, owner) ? enemy : ally;
    if (!m) continue;
    if (at && isEnemy(s, p, owner) && exploredOf(s, p)?.[tileAt(s, Math.floor(at[0]), Math.floor(at[1]))] !== '1') continue;
    tell(s, p, m[0], m[1]);
  }
}

export function powerProblem(s: GameState, owner: Owner, power: SupportPower, x: number, y: number): string | null {
  if (over(s)) return 'The battle is over';
  if (!(power in POWERS)) return 'No such power';
  const cd = s.powers?.[owner]?.[power];
  if (cd === undefined) return `${POWERS[power].name} is not available`;
  if (cd > 0) return `${POWERS[power].name} is not ready`;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !onMap(s, Math.floor(x), Math.floor(y))) return 'Choose a point on the map';
  // Doctrine Generals' signature powers, and recon under Radar Jamming (doctrine.ts). Only with the command.
  if (s.setup?.generalCommand) {
    const why = doctrinePowerProblem(s, owner, power, x, y);
    if (why !== null) return why;
  }
  // Ground this side has not scouted: never for a computer side, which sees the whole map (exploredOf null).
  const seenBy = exploredOf(s, owner);
  const unscouted = (k: number): boolean => seenBy !== null && seenBy[k] !== '1';
  if (power === 'paradrop' || /* Infantry Command (round 10) */ power === 'rangers') {
    // Paratroopers (and the Rangers) land on open ground the side has scouted (the computer sees the
    // whole map), never on top of the enemy's base.
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (unscouted(tileAt(s, tx, ty))) return power === 'rangers' ? 'The Rangers need ground you have scouted' : 'Paratroopers need ground you have scouted';
    if (!passable(s, occupancy(s), tx, ty)) return 'Choose open ground for the drop';
    if (s.buildings.some(b => b.hp > 0 && isEnemy(s, owner, b.owner) && isStructure(b) && distToBuilding(x, y, b) <= PARADROP_CLEARANCE))
      return 'Too close to enemy structures for a drop';
  }
  // Air Command (round 9): the Air strike flies over ground the side has scouted (the computer sees the whole map).
  if (power === 'airstrike' && unscouted(tileAt(s, Math.floor(x), Math.floor(y)))) return 'The Air strike needs ground you have scouted';
  // Armour Command (round 11): the Smoke screen goes down on ground the side has scouted.
  if (power === 'smoke' && unscouted(tileAt(s, Math.floor(x), Math.floor(y)))) return 'The Smoke screen needs ground you have scouted';
  // Naval Command (round 12): Shore bombardment on scouted ground within reach of one of the side's warships.
  if (power === 'bombard') {
    if (unscouted(tileAt(s, Math.floor(x), Math.floor(y)))) return 'Shore bombardment needs ground you have scouted';
    if (!bombardShip(s, owner, x, y)) return `Shore bombardment needs a warship within ${BOMBARD_REACH} tiles`;
  }
  return null;
}

/** The outcome once s.mission.result is set; null while the mission is still running. */
export function missionOutcome(s: GameState): MissionOutcome | null {
  const m = s.mission;
  if (!m || !m.result) return null;
  const won = m.result === 'won';
  const heroes: MissionOutcome['heroes'] = {};
  for (const [kind, xp] of Object.entries(m.fallen ?? {})) heroes[kind as HeroKind] = { xp: xp ?? 0, alive: false };
  // The Ace standing at the end brings her kill marks home (ace.ts).
  for (const u of s.units) if (u.owner === 0 && u.hero && u.hp > 0) heroes[u.kind as HeroKind] = { xp: u.hero.xp, alive: true, ...(u.hero.marks ? { marks: u.hero.marks } : {}) };
  // heroes:C4. The Commando inside a hijacked vehicle at the end comes home too.
  for (const v of s.units) if (v.owner === 0 && v.crewOf?.hero && v.hp > 0) heroes[v.crewOf.kind as HeroKind] = { xp: v.crewOf.hero.xp, alive: true };
  return {
    missionId: m.id,
    won,
    stars: won ? 1 + m.bonus.filter(o => o.done).length : 0,
    ticks: s.tick,
    kills: s.players[0].stats.killed,
    losses: s.players[0].stats.lost,
    heroes,
    ...(m.stolen?.length ? { stolen: m.stolen.slice() } : {}),
    ...(m.kessel ? { kessel: kesselFate(s) } : {}),
  };
}

// ---------------------------------------------------------------------------------------------
// Heroes

export const heroDamageMul = (u: Unit): number =>
  u.hero ? (1 + HERO_DAMAGE_PER_LEVEL * (u.hero.level - 1)) * (hasTalent(u, 'damage') ? TALENT_DAMAGE_MUL : 1) : 1;
/** Whether a hero holds a talent with this effect (rules.ts HERO_TALENTS). */
export const hasTalent = (u: Unit, effect: TalentEffect): boolean =>
  !!u.hero?.talents && talentEffects(u.kind as HeroKind, u.hero.talents).includes(effect);

export function abilityCooldown(kind: HeroKind, level: number, talents?: string): number {
  const t = talents && talentEffects(kind, talents).includes('cooldown') ? TALENT_COOLDOWN_MUL : 1;
  return Math.round(HERO_ABILITY[kind].cooldown * (1 - HERO_COOLDOWN_PER_LEVEL * (level - 1)) * t);
}

/** Xp for a hero; a level gained raises its health and damage, shows an effect and is logged. */
export function gainHeroXp(s: GameState, u: Unit, amount: number): void {
  if (!u.hero || amount <= 0) return;
  u.hero.xp += amount;
  const level = heroLevelFor(u.hero.xp);
  if (level <= u.hero.level) return;
  const before = heroMaxHp(s, u, u.hero.level);
  u.hero.level = level;
  const after = heroMaxHp(s, u, level);
  setMaxHp(u, after);
  u.hp = Math.min(after, u.hp + (after - before));
  s.effects.push({ id: s.nextId++, kind: 'levelup', x: u.x, y: u.y, at: s.tick, size: level });
  tell(s, u.owner, `${unitSpecOf(s, u).name} reached level ${level}.`, 'good');
}

/** Xp a hero earns for destroying this. */
export const killXp = (victim: { kind: string }, isBuilding: boolean): number =>
  isBuilding ? HERO_XP_STRUCTURE : Math.max(5, Math.floor(UNITS[victim.kind as UnitKind].cost / 20));

function revealArea(s: GameState, cx: number, cy: number, r: number): void {
  const chars = s.explored.split('');
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(s.mapH - 1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(s.mapW - 1, Math.ceil(cx + r)); x++)
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) chars[tileAt(s, x, y)] = '1';
  s.explored = chars.join('');
}

/** Applies a hero's ability that abilityProblem has passed, on a cloned state. */
export function doAbility(s: GameState, owner: Owner, heroId: number, target?: number): void {
  const u = s.units.find(v => v.id === heroId)!;
  const h = u.hero!;
  const kind = u.kind as HeroKind;
  const say = (text: string, tone: 'info' | 'good' | 'bad' = 'good') => tell(s, owner, text, tone);
  if (kind === 'commando') {
    doCommando(s, u, target);
    return;
  }
  if (kind === 'ace') {
    h.active = { kind: 'overdrive', until: s.tick + OVERDRIVE_TICKS };
    h.abilityCd = abilityCooldown(kind, h.level, h.talents);
    say('The Ace: overdrive.');
    return;
  }
  const b = s.buildings.find(v => v.id === target)!;
  const c = buildingCentre(b);
  const name = buildingSpecOf(s, b).name;
  if (kind === 'engineer') {
    // heroes:E3. A rig his side can see on it is defused first (engineers.ts); then Capture again.
    if (startUnrig(s, u, b)) return;
    // The cooldown starts when the capture succeeds; an interrupted one can be tried again at once.
    // Its health now: any loss below it interrupts the capture (tick.ts, fireline-heroes-design.md G0.1).
    h.active = { kind: 'capture', target: b.id, progress: 0, hp: u.hp };
    u.order = { type: 'idle' };
    u.engage = 0;
    u.path = [];
    u.pathGoal = -1;
    u.queue = [];
    say(`The Engineer is taking over the enemy ${name}.`, 'info');
    return;
  }
  h.abilityCd = abilityCooldown(kind, h.level, h.talents);
  // heroes:E3. A rigged structure (engineers.ts): it goes up with the Spy inside, and nothing is learned.
  if (rigTrip(s, b, u)) {
    u.hp = 0;
    return;
  }
  // round6:B. Heroes in free play: the player hears of an enemy hero at work on their base.
  if (!s.mission && owner !== 0 && b.owner === 0) log(s, `An enemy Spy got into our ${name}.`, 'bad');
  // The Spy. A working Intelligence Centre of his own side makes each of these half as strong again.
  const enemy = b.owner;
  const boost = intelActive(s, owner) ? INTEL_SPY_BOOST : 1;
  const secs = (ticks: number) => Math.round(ticks / 10);
  s.effects.push({ id: s.nextId++, kind: 'infiltrate', x: c.x, y: c.y, at: s.tick, size: 0 });
  // On guard afterwards: this structure, or for a Generator the side's whole grid.
  for (const g of b.kind === 'power' ? s.buildings.filter(x => x.owner === enemy && x.kind === 'power') : [b]) g.wary = s.tick + SPY_WARY_TICKS;
  switch (b.kind) {
    case 'refinery': {
      const take = Math.min(Math.round(SPY_STEAL_MAX * boost), Math.floor(s.players[enemy].credits * Math.min(1, SPY_STEAL_SHARE * boost)));
      s.players[enemy].credits -= take;
      s.players[owner].credits += take;
      say(`The Spy stole ${take} credits from the enemy Refinery.`);
      break;
    }
    case 'power': {
      const until = sidesOf(s).map(o => s.blackoutUntil?.[o] ?? 0);
      const ticks = Math.round(SPY_BLACKOUT_TICKS * boost);
      until[enemy] = Math.max(until[enemy], s.tick + ticks);
      s.blackoutUntil = until;
      say(`The Spy cut the enemy power for ${secs(ticks)} seconds.`);
      break;
    }
    case 'uplink':
      if (owner === 0) s.explored = '1'.repeat(s.mapW * s.mapH);
      else if (exploredOf(s, owner) !== null) s.exploredBy = s.exploredBy!.map((e, o) => (o === owner ? '1'.repeat(s.mapW * s.mapH) : e));
      say('The Spy tapped the enemy Uplink: the whole map is revealed.');
      break;
    case 'factory':
    case 'barracks':
    {
      const ticks = Math.round(SPY_SABOTAGE_TICKS * boost);
      b.sabotagedUntil = s.tick + ticks;
      // Forged orders (spies.ts): then the War Factory's next vehicle comes out on his side.
      if (b.kind === 'factory') b.forged = [owner, s.tick + ticks + FORGED_TICKS, boost > 1 ? 2 : 1];
      say(
        b.kind === 'factory'
          ? `The Spy sabotaged the enemy ${name}: production stopped for ${secs(ticks)} seconds, and he left forged orders: the next ${boost > 1 ? 'two vehicles' : 'vehicle'} it builds will come out on our side.`
          : `The Spy sabotaged the enemy ${name}: production stopped for ${secs(ticks)} seconds.`,
      );
      break;
    }
    case 'techcentre': {
      // In a campaign mission: the plans of a machine they field and we may not build, ours for this
      // battle, and for the campaign on a win. Anywhere else, or nothing to copy: as a Research Lab.
      const bp = owner === 0 && s.mission && s.allowed ? stealableBlueprint(s, enemy) : null;
      if (bp) {
        s.allowed = [...s.allowed!, bp];
        s.mission!.stolen = [...(s.mission!.stolen ?? []), bp];
        say(`The Spy copied the plans for the enemy ${UNITS[bp].name}: we can build it now, and keep it if we win.`);
        break;
      }
    }
    // falls through
    case 'researchlab': {
      // A technology they have finished and we can use, else a setback to what they are researching.
      const stolen = stealableUpgrade(s, owner, enemy);
      if (stolen) {
        grantUpgrade(s, owner, stolen);
        say(`The Spy stole ${UPGRADES[stolen].name} from the enemy ${name}.`);
        tell(s, enemy, `An enemy Spy stole ${UPGRADES[stolen].name} from our ${name}.`, 'bad');
      } else {
        const r = s.players[enemy].research;
        if (r) r.progress = Math.floor(r.progress * (1 - Math.min(1, SPY_RESEARCH_SETBACK * boost)));
        say(r ? `Nothing new in their ${name}, but the Spy set back their ${UPGRADES[r.id].name}.` : `Nothing worth taking in their ${name}.`, r ? 'good' : 'info');
      }
      break;
    }
    case 'hq': {
      if (owner === 0) for (const e of s.buildings) if (e.owner === enemy) {
        const ec = buildingCentre(e);
        revealArea(s, ec.x, ec.y, buildingSpecOf(s, e).sight + 2);
      }
      // Their next wave: half the growth it has built up, and later.
      const mem = s.ai[enemy];
      const d = DIFFICULTIES[s.difficulty];
      mem.wave = Math.floor(mem.wave / 2);
      mem.nextAttack = Math.max(mem.nextAttack, s.tick) + Math.floor(d.attackInterval / 2);
      say('The Spy read the enemy plans: their base is revealed and their next attack weakened.');
      // In a Grand War with diplomacy, a computer power's commander is turned toward his side too.
      if (turnProblem(s, owner, enemy) === null) turnCommander(s, owner, enemy, log);
      break;
    }
    default:
      break;
  }
  // heroes:F5. In a Command Yard or an Uplink he also cuts the enemy General's line (commandPost.ts).
  if ((b.kind === 'hq' || b.kind === 'uplink') && s.setup?.commandPost) cutLine(s, enemy, say);
  // The listening post (spies.ts): his side's bug stays inside until they find it.
  if (b.hp > 0 && b.owner === enemy) {
    b.bug = owner;
    say(`The Spy left a listening post in the enemy ${name}.`, 'info');
  }
  noteEvent(s, 'infiltrate', b.kind, owner);
  gainHeroXp(s, u, HERO_XP_ABILITY);
}

/**
 * Spies: the most valuable kind `enemy` fields (standing or queued) that side 0's tech list lacks and
 * that side 0 could build with what its list allows (its structures all on it), or null. Missions only.
 */
export function stealableBlueprint(s: GameState, enemy: Owner): UnitKind | null {
  const allowed = s.allowed;
  if (!allowed) return null;
  const seen = new Set<UnitKind>();
  for (const u of s.units) if (u.owner === enemy && u.hp > 0) seen.add(u.kind);
  for (const q of Object.values(s.players[enemy].queues)) for (const it of q ?? []) if (it.kind in UNITS) seen.add(it.kind as UnitKind);
  let best: UnitKind | null = null;
  for (const k of [...seen].sort()) {
    const spec = UNITS[k];
    if (spec.hero || allowed.includes(k) || !spec.requires.every(r => allowed.includes(r))) continue;
    if (!best || spec.cost > UNITS[best].cost) best = k;
  }
  return best;
}

/** Finishes an Engineer's capture: the structure changes sides. */
export function completeCapture(s: GameState, u: Unit, b: Building): void {
  // heroes:E3. A rig of theirs he did not see: it goes up instead (engineers.ts).
  if (rigTrip(s, b, u)) {
    delete u.hero!.active;
    return;
  }
  const from = b.owner;
  b.owner = u.owner;
  b.engage = 0;
  b.rally = null;
  b.repairing = false;
  b.tx = -b.tx;
  b.ty = -b.ty;
  delete b.sabotagedUntil;
  delete b.forged;
  // heroes:E5. Where it came from, for reverse engineering (engineers.ts); taken back, it is plain again.
  if (from !== u.owner) b.takenFrom = from;
  const c = buildingCentre(b);
  s.effects.push({ id: s.nextId++, kind: 'captured', x: c.x, y: c.y, at: s.tick, size: Math.max(BUILDINGS[b.kind].w, BUILDINGS[b.kind].h) });
  tell(s, u.owner, `The Engineer captured the enemy ${buildingSpecOf(s, b).name}.`, 'good');
  // Each side hears its own half: the taker the capture, the loser the loss.
  tell(s, from, `Our ${buildingSpecOf(s, b).name} has been captured.`, 'bad');
  noteEvent(s, 'capture', b.kind, u.owner);
  const h = u.hero!;
  delete h.active;
  h.abilityCd = abilityCooldown(u.kind as HeroKind, h.level, h.talents);
  gainHeroXp(s, u, HERO_XP_ABILITY);
}

// ---------------------------------------------------------------------------------------------
// Support powers

/** The middle of a side's base: its Command Yard, else its first structure, else its troops. */
export function baseCentre(s: GameState, owner: Owner): { x: number; y: number } {
  let first: Building | undefined;
  for (const b of s.buildings) {
    if (b.owner !== owner) continue;
    if (b.kind === 'hq') return buildingCentre(b);
    if (!first || b.id < first.id) first = b;
  }
  if (first) return buildingCentre(first);
  let n = 0;
  let x = 0;
  let y = 0;
  for (const u of s.units)
    if (u.owner === owner) {
      n++;
      x += u.x;
      y += u.y;
    }
  return n ? { x: x / n, y: y / n } : startCentre(s, owner);
}

/** The passable tile on the edge of the map nearest a point. -1 if the whole edge is blocked. */
function edgeTileNear(s: GameState, occ: Int32Array, p: { x: number; y: number }): number {
  let best = -1;
  let bestD = Infinity;
  const consider = (x: number, y: number) => {
    if (!passable(s, occ, x, y)) return;
    const d = (x + 0.5 - p.x) ** 2 + (y + 0.5 - p.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = tileAt(s, x, y);
    }
  };
  for (let x = 0; x < s.mapW; x++) {
    consider(x, 0);
    consider(x, s.mapH - 1);
  }
  for (let y = 1; y < s.mapH - 1; y++) {
    consider(0, y);
    consider(s.mapW - 1, y);
  }
  return best;
}

function draw(s: GameState): number {
  const r = next(s.rngSeed);
  s.rngSeed = r.seed;
  return r.value;
}

/** Calls a support power that powerProblem has passed, on a cloned state. */
export function doPower(s: GameState, owner: Owner, power: SupportPower, x: number, y: number): void {
  const perks = perksFor(s, owner);
  const mul = perks ? perks.powerCooldownMul : 1;
  const powers: NonNullable<GameState['powers']> = s.powers ? s.powers : sidesOf(s).map(() => ({}));
  powers[owner] = { ...powers[owner], [power]: Math.max(1, Math.round(POWERS[power].cooldown * mul)) };
  s.powers = powers;
  // round7:planet begin. A planet battle's limited support power loses a use.
  spendSupport(s, owner, power);
  // round7:planet end
  const say = (text: string) => tell(s, owner, text, 'good');
  // Doctrine Generals' signature powers (doctrine.ts), each announced under its General's name.
  if (isDoctrinePower(power)) return doDoctrinePower(s, owner, power, x, y);
  if (power === 'recon') {
    // s.recon is what the people see: side 0's sweeps carry no side, an online player's carry theirs.
    // The computer already sees the whole map, so its sweep reveals nothing to anyone and leaves no mark.
    if (!playedByPerson(s, owner)) return;
    const r = POWERS.recon.radius;
    s.recon = [...(s.recon ?? []), owner === 0 ? [x, y, r, s.tick + RECON_TICKS] : [x, y, r, s.tick + RECON_TICKS, owner]];
    s.effects.push({ id: s.nextId++, kind: 'recon', x, y, at: s.tick, size: r });
    updateExplored(s);
    say('Recon sweep under way.');
    return;
  }
  if (power === 'missile') {
    // One missile from the base, landing FLIGHT_TICKS.missile later. The marker at the target is
    // drawn for both sides from the moment it is called, so the target has a few seconds to scatter.
    const r = POWERS.missile.radius;
    const from = baseCentre(s, owner);
    s.projectiles.push({
      id: s.nextId++,
      owner,
      weapon: 'missile',
      fromX: from.x,
      fromY: from.y,
      toX: x,
      toY: y,
      firedAt: s.tick,
      hitAt: s.tick + FLIGHT_TICKS.missile,
      target: 0,
      damage: MISSILE_DAMAGE,
      splash: r,
      shooter: 0,
    });
    s.effects.push({ id: s.nextId++, kind: 'missile', x, y, at: s.tick, size: r });
    say('Missile launched.');
    warnOthers(s, owner, null, ['Enemy missile launch detected. Clear the marked area.', 'bad'], ['Allied missile launched.', 'info']);
    return;
  }
  if (power === 'cruise') {
    // One fast, low missile from the base: no marker for the target, only the launch on the radio.
    const r = POWERS.cruise.radius;
    const from = baseCentre(s, owner);
    s.projectiles.push({
      id: s.nextId++,
      owner,
      weapon: 'cruise',
      fromX: from.x,
      fromY: from.y,
      toX: x,
      toY: y,
      firedAt: s.tick,
      hitAt: s.tick + FLIGHT_TICKS.cruise,
      target: 0,
      damage: CRUISE_DAMAGE,
      splash: r,
      shooter: 0,
    });
    s.effects.push({ id: s.nextId++, kind: 'cruise', x: from.x, y: from.y, x2: x, y2: y, at: s.tick, size: r });
    say('Cruise missile away.');
    warnOthers(s, owner, null, ['Enemy cruise missile inbound.', 'bad']);
    return;
  }
  if (power === 'smoke') {
    // Armour Command (round 11): a bank of smoke; nothing inside is seen by an enemy beyond SMOKE_SEEN (armour.ts).
    const r = POWERS.smoke.radius;
    s.smokes = [...(s.smokes ?? []), [x, y, r, s.tick + SMOKE_TICKS, owner]];
    s.effects.push({ id: s.nextId++, kind: 'smoke', x, y, at: s.tick, size: r });
    say('Smoke screen laid.');
    warnOthers(s, owner, [x, y], ['The enemy has laid smoke.', 'info']);
    return;
  }
  if (power === 'bombard') {
    // Naval Command (round 12): the nearest warship's guns, eight shells over BOMBARD_TICKS (navalcommand.ts).
    const r = POWERS.bombard.radius;
    const from = bombardShip(s, owner, x, y) ?? { x, y };
    const gap = Math.max(1, Math.round(BOMBARD_TICKS / BOMBARD_SHELLS));
    for (let i = 0; i < BOMBARD_SHELLS; i++) {
      let dx = 0;
      let dy = 0;
      for (let tries = 0; tries < 8; tries++) {
        dx = draw(s) * 2 - 1;
        dy = draw(s) * 2 - 1;
        if (dx * dx + dy * dy <= 1) break;
      }
      const toX = Math.max(0, Math.min(s.mapW - 0.01, x + dx * r));
      const toY = Math.max(0, Math.min(s.mapH - 0.01, y + dy * r));
      s.projectiles.push({
        id: s.nextId++,
        owner,
        weapon: 'artillery',
        fromX: from.x,
        fromY: from.y,
        toX,
        toY,
        firedAt: s.tick,
        hitAt: s.tick + FLIGHT_TICKS.artillery + i * gap,
        target: 0,
        damage: BOMBARD_DAMAGE,
        splash: BOMBARD_SPLASH,
        shooter: 0,
      });
    }
    s.effects.push({ id: s.nextId++, kind: 'barrage', x, y, at: s.tick, size: r });
    say('Shore bombardment on its way.');
    warnOthers(s, owner, [x, y], ['Enemy ships are shelling the shore.', 'bad']);
    return;
  }
  if (power === 'irondome') {
    // A shield over the area: support.ts brings down what falls inside it until it is spent.
    const r = POWERS.irondome.radius;
    s.domes = [...(s.domes ?? []), [x, y, r, s.tick + IRON_DOME_TICKS, owner, IRON_DOME_SHOTS]];
    s.effects.push({ id: s.nextId++, kind: 'dome', x, y, at: s.tick, size: r });
    say('Iron Dome is up.');
    warnOthers(s, owner, null, ['The enemy has raised an Iron Dome.', 'info']);
    return;
  }
  if (power === 'airstrike') {
    // Air Command (round 9): two fighters in from the base's edge of the map, one pass, and away (air.ts).
    const home = baseCentre(s, owner);
    const planes = launchAirStrike(s, owner, home, x, y);
    s.effects.push({ id: s.nextId++, kind: 'airstrike', x, y, x2: planes[0]?.x ?? x, y2: planes[0]?.y ?? y, at: s.tick, size: POWERS.airstrike.radius });
    say('Air strike inbound.');
    warnOthers(s, owner, null, ['Enemy aircraft on a strike run.', 'bad']);
    return;
  }
  if (power === 'rangers') {
    // Infantry Command (round 10): the Rangers land dug in (their stillness full), Field training's
    // health and all; a kind the side has not researched drops as a Rifleman (infantry.ts).
    const units = placeUnits(s, owner, rangerKinds(s, owner), x, y);
    for (const u of units) {
      upgradeNewUnit(s, u);
      u.settled = SETTLED_MAX;
    }
    s.effects.push({ id: s.nextId++, kind: 'paradrop', x, y, at: s.tick, size: units.length });
    say('The Rangers are down and dug in.');
    warnOthers(s, owner, [x, y], ['Enemy Rangers sighted.', 'bad']);
    return;
  }
  if (power === 'paradrop') {
    const units = placeUnits(s, owner, PARADROP, x, y);
    s.effects.push({ id: s.nextId++, kind: 'paradrop', x, y, at: s.tick, size: units.length });
    say('Paratroopers are down.');
    warnOthers(s, owner, [x, y], ['Enemy paratroopers sighted.', 'bad']);
    return;
  }
  if (power === 'barrage') {
    const r = POWERS.barrage.radius;
    const from = baseCentre(s, owner);
    for (let i = 0; i < BARRAGE_SHELLS; i++) {
      // A point in the disc, by rejection: no trigonometry in the simulation.
      let dx = 0;
      let dy = 0;
      for (let tries = 0; tries < 8; tries++) {
        dx = draw(s) * 2 - 1;
        dy = draw(s) * 2 - 1;
        if (dx * dx + dy * dy <= 1) break;
      }
      const toX = Math.max(0, Math.min(s.mapW - 0.01, x + dx * r));
      const toY = Math.max(0, Math.min(s.mapH - 0.01, y + dy * r));
      s.projectiles.push({
        id: s.nextId++,
        owner,
        weapon: 'artillery',
        fromX: from.x,
        fromY: from.y,
        toX,
        toY,
        firedAt: s.tick,
        hitAt: s.tick + FLIGHT_TICKS.artillery + i * BARRAGE_GAP,
        target: 0,
        damage: BARRAGE_DAMAGE,
        splash: BARRAGE_SPLASH,
        shooter: 0,
      });
    }
    s.effects.push({ id: s.nextId++, kind: 'barrage', x, y, at: s.tick, size: r });
    say('Artillery barrage on its way.');
    return;
  }
  // Reinforcements, at the edge of the map nearest the base, walking in toward it.
  const home = baseCentre(s, owner);
  const occ = occupancy(s);
  const edge = edgeTileNear(s, occ, home);
  if (edge < 0) return;
  const ex = (edge % s.mapW) + 0.5;
  const ey = ((edge / s.mapW) | 0) + 0.5;
  const units = placeUnits(s, owner, REINFORCEMENTS, ex, ey);
  const goal = toward({ x: ex, y: ey }, home, Math.min(6, dist(ex, ey, home.x, home.y)));
  for (const u of units) u.order = { type: 'move', x: goal.x, y: goal.y };
  s.effects.push({ id: s.nextId++, kind: 'reinforce', x: ex, y: ey, at: s.tick, size: units.length });
  say('Reinforcements have arrived.');
}

// ---------------------------------------------------------------------------------------------
// The mission as it plays

/** An infiltration or capture just happened: objectives that wanted it are done. */
export function noteEvent(s: GameState, kind: 'infiltrate' | 'capture', building: BuildingKind, by: Owner): void {
  if (!s.mission || by !== 0) return;
  for (const o of [...s.mission.objectives, ...s.mission.bonus])
    if (o.spec.kind === kind && o.spec.building === building && !o.done) {
      o.done = true;
      o.progress = 1;
    }
}

/** An enemy structure has been destroyed: counts toward "destroy" objectives. */
export function noteDestroyed(s: GameState, b: Building): void {
  if (!s.mission || !isEnemy(s, 0, b.owner)) return;
  for (const o of [...s.mission.objectives, ...s.mission.bonus]) {
    const sp = o.spec;
    if ((sp.kind !== 'destroy' && sp.kind !== 'destroyWithin') || sp.building !== b.kind || o.done || o.failed) continue;
    const count = Math.max(1, sp.count);
    const n = Math.round(o.progress * count) + 1;
    o.progress = Math.min(1, n / count);
    if (n >= count) o.done = true;
  }
}

/** A hero has fallen: out for the rest of the battle, remembered for the debrief. */
export function noteFallen(s: GameState, u: Unit): void {
  // round6:B. Heroes in free play: a skirmish hero may be recruited again after HERO_REVIVE_TICKS,
  // keeping its experience (heroes.ts). Missions are untouched: their heroes stay out once fallen.
  if (u.hero && !s.mission && setupOf(s).heroes === true && setupOf(s).tech === 'advanced') {
    const p = s.players[u.owner];
    p.heroFallen = { ...p.heroFallen, [u.kind]: { at: s.tick + HERO_REVIVE_TICKS, xp: u.hero.xp } };
    tell(s, u.owner, `${unitSpecOf(s, u).name} has fallen. Recruit again in ${HERO_REVIVE_TICKS / TICKS_PER_SECOND} seconds, at half price.`, 'bad');
    return;
  }
  if (!u.hero || u.owner !== 0) return;
  if (s.mission) s.mission.fallen = { ...s.mission.fallen, [u.kind]: u.hero.xp };
  if (s.planet) s.planet.fallen = { ...s.planet.fallen, [u.kind]: u.hero.xp };
  log(s, `${unitSpecOf(s, u).name} has fallen.`, 'bad');
}

/**
 * Spies (fireline-spies-design.md): whether a Spy alone could still finish this mission, every objective
 * left being one he can do himself. A base lost with only an unseen Spy standing is a lost mission: no
 * one could ever find him, and Blackout ran on for 45 minutes.
 */
function spyCanFinish(m: MissionRuntime): boolean {
  return m.objectives.every(o => o.done || o.spec.kind === 'infiltrate' || o.spec.kind === 'reach' || o.spec.kind === 'keepAlive');
}

/** Units arriving by a trigger. */
export function spawnGroup(s: GameState, sp: SpawnSpec): Unit[] {
  // Spies: the Combine may send in an agent of its own (a Spy without a hero's ability or levels).
  const agent = sp.kind === 'spy' && sp.owner !== 0;
  if (!(sp.kind in UNITS) || (UNITS[sp.kind].hero && !agent) || !Number.isFinite(sp.x) || !Number.isFinite(sp.y)) return [];
  const kinds: UnitKind[] = new Array(Math.max(0, Math.min(40, Math.floor(sp.count)))).fill(sp.kind);
  const units = placeUnits(s, sp.owner, kinds, sp.x, sp.y);
  if (sp.order === 'attackMove') {
    const tx = Number.isFinite(sp.tx) ? sp.tx! : sp.x;
    const ty = Number.isFinite(sp.ty) ? sp.ty! : sp.y;
    for (const u of units) u.order = unitSpecOf(s, u).weapon ? { type: 'attackMove', x: tx, y: ty } : { type: 'move', x: tx, y: ty };
  }
  return units;
}

function evalObjective(s: GameState, o: ObjectiveRuntime): void {
  const sp = o.spec;
  if (sp.kind === 'keepAlive') {
    const fell = s.mission!.fallen?.[sp.hero] !== undefined;
    o.failed = fell;
    o.progress = fell ? 0 : 1;
    return;
  }
  if (o.done || o.failed) return;
  switch (sp.kind) {
    case 'destroyAll': {
      let left = 0;
      for (const b of s.buildings) if (isEnemy(s, 0, b.owner)) left++;
      // An enemy agent is not counted: unseen, he could hold a won battle open for good.
      for (const u of s.units) if (isEnemy(s, 0, u.owner) && u.kind !== 'spy') left++;
      const killed = s.players[0].stats.killed;
      o.progress = left === 0 ? 1 : killed / (killed + left);
      if (left === 0) o.done = true;
      return;
    }
    case 'survive':
      o.progress = Math.min(1, s.tick / Math.max(1, sp.ticks));
      if (s.tick >= sp.ticks) o.done = true;
      return;
    case 'reach':
      for (const u of s.units) {
        if (u.owner !== 0 || (sp.who !== 'any' && u.kind !== sp.who)) continue;
        if (dist(u.x, u.y, sp.x, sp.y) <= sp.r) {
          o.done = true;
          o.progress = 1;
          return;
        }
      }
      return;
    case 'holdZone': {
      let mine = false;
      let theirs = false;
      for (const u of s.units) {
        if (dist(u.x, u.y, sp.x, sp.y) > sp.r) continue;
        if (u.owner === 0) mine = true;
        else if (isEnemy(s, 0, u.owner)) theirs = true;
      }
      if (mine && !theirs) {
        const total = Math.max(1, sp.ticks);
        const n = Math.round(o.progress * total) + 1;
        o.progress = Math.min(1, n / total);
        if (n >= total) o.done = true;
      } else if (sp.reset && theirs && !mine) o.progress = 0;
      return;
    }
    case 'escort': {
      const ids = s.mission!.convoy ?? [];
      const need = Math.max(1, sp.count);
      let alive = 0;
      let there = 0;
      let lead = 0;
      const route = s.mission!.convoyRoute ?? [];
      for (const u of s.units) {
        if (u.owner !== 0 || u.hp <= 0 || !ids.includes(u.id)) continue;
        alive++;
        if (dist(u.x, u.y, sp.x, sp.y) <= sp.r) there++;
        lead = Math.max(lead, alongRoute(route, u.x, u.y));
      }
      if (there >= need) {
        o.done = true;
        o.progress = 1;
      } else if (alive < need) o.failed = true;
      else o.progress = Math.min(1, lead);
      return;
    }
    case 'destroyWithin':
      // The count moves in noteDestroyed; the clock is checked here.
      if (s.tick > sp.ticks) o.failed = true;
      return;
    case 'harvest':
      o.progress = Math.min(1, s.players[0].stats.harvested / Math.max(1, sp.credits));
      if (s.players[0].stats.harvested >= sp.credits) o.done = true;
      return;
    case 'build': {
      let n = 0;
      for (const b of s.buildings) if (b.owner === 0 && b.kind === sp.building) n++;
      o.progress = Math.min(1, n / Math.max(1, sp.count));
      if (n >= sp.count) o.done = true;
      return;
    }
    case 'infiltrate':
    case 'capture':
      // These move when the event happens (noteEvent). With no enemy structure of the kind left,
      // one never can: fail it rather than leave the mission open with nothing to do.
      if (!s.buildings.some(b => b.kind === sp.building && b.hp > 0 && isEnemy(s, 0, b.owner))) o.failed = true;
      return;
    // destroy moves when the event happens (noteDestroyed).
    default:
      return;
  }
}

/** How far along a route (0 at its start, 1 at its end) the point of it nearest (x, y) lies. */
function alongRoute(route: { x: number; y: number }[], x: number, y: number): number {
  if (route.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < route.length; i++) total += dist(route[i - 1].x, route[i - 1].y, route[i].x, route[i].y);
  if (total <= 0) return 1;
  let best = Infinity;
  let at = 0;
  let acc = 0;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1];
    const b = route[i];
    const len = dist(a.x, a.y, b.x, b.y);
    const t = len > 0 ? Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (len * len))) : 0;
    const d = dist(x, y, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    if (d < best) {
      best = d;
      at = acc + t * len;
    }
    acc += len;
  }
  return at / total;
}

/**
 * A mission with structurePowers: each side holds the support power its structures grant
 * (MISSION_STRUCTURE_POWERS), granted on full cooldown when the first stands and lost with the last. A power
 * the mission gave at the start is never touched. Works in place; the lists are replaced, not edited.
 */
function syncStructurePowers(s: GameState): void {
  const m = s.mission;
  if (!m || !m.structurePowers) return;
  const powers: NonNullable<GameState['powers']> = s.powers ?? sidesOf(s).map(() => ({}));
  const held = sidesOf(s).map(o => m.structurePowers![o] ?? []);
  let changed = false;
  for (const o of sidesOf(s)) {
    for (const [power, kind] of Object.entries(MISSION_STRUCTURE_POWERS) as [SupportPower, BuildingKind][]) {
      const has = s.buildings.some(b => b.owner === o && b.kind === kind && b.hp > 0);
      const mine = held[o].includes(power);
      if (has && !mine && powers[o]?.[power] === undefined) {
        powers[o] = { ...powers[o], [power]: POWERS[power].cooldown };
        held[o] = [...held[o], power];
        changed = true;
      } else if (!has && mine) {
        const next = { ...powers[o] };
        delete next[power];
        powers[o] = next;
        held[o] = held[o].filter(p => p !== power);
        changed = true;
      }
    }
  }
  if (!changed) return;
  s.powers = powers;
  m.structurePowers = held;
}

/** Side 0's structure with the most of side 0's structures within r of its centre: the costliest place for a blast. */
function densestStructure(s: GameState, r: number): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestN = -1;
  for (const b of s.buildings) {
    if (b.owner !== 0 || b.hp <= 0 || !isStructure(b)) continue;
    const c = buildingCentre(b);
    let n = 0;
    for (const e of s.buildings) if (e.owner === 0 && e.hp > 0 && isStructure(e) && distToBuilding(c.x, c.y, e) <= r) n++;
    if (n > bestN) {
      bestN = n;
      best = c;
    }
  }
  return best;
}

/**
 * The computer's barrage and missile in a mission with structurePowers, called once charged: the
 * missile at side 0's densest cluster of structures, the barrage at a knot of three or more of
 * side 0's units, else at side 0's structure nearest the caller's base. A passive enemy never fires.
 */
function missionStrikes(s: GameState): void {
  if (!s.powers || s.mission!.ai === 'passive') return;
  for (const o of computerSides(s)) {
    if (!isEnemy(s, 0, o)) continue;
    const pw = s.powers[o];
    if (!pw) continue;
    if (pw.missile === 0) {
      const at = densestStructure(s, POWERS.missile.radius);
      if (at && powerProblem(s, o, 'missile', at.x, at.y) === null) doPower(s, o, 'missile', at.x, at.y);
    }
    if (pw.barrage === 0) {
      const r = POWERS.barrage.radius;
      let at: { x: number; y: number } | null = null;
      let bestN = 2;
      // Only at troops it can see: a barrage aimed with the whole map in view found the player's
      // rally point deep in their own base every three minutes and killed half of everything there
      // (27 units with one barrage in Firestorm), with nothing a player could do about it. Out of
      // sight, the army is safe; in sight, near their units or structures, it is fair game.
      const watchers = [
        ...s.units.filter(v => v.hp > 0 && v.owner === o).map(v => ({ x: v.x, y: v.y, r: unitSpecOf(s, v).sight })),
        ...s.buildings.filter(b => b.hp > 0 && b.owner === o).map(b => ({ ...buildingCentre(b), r: buildingSpecOf(s, b).sight + Math.max(BUILDINGS[b.kind].w, BUILDINGS[b.kind].h) / 2 })),
      ];
      const seen = (u: { x: number; y: number }) => watchers.some(w => Math.abs(w.x - u.x) <= w.r && Math.abs(w.y - u.y) <= w.r && dist(w.x, w.y, u.x, u.y) <= w.r);
      for (const u of s.units) {
        if (u.owner !== 0 || u.hp <= 0 || !seen(u)) continue;
        let n = 0;
        for (const v of s.units) if (v.owner === 0 && v.hp > 0 && Math.abs(v.x - u.x) <= r && Math.abs(v.y - u.y) <= r && dist(v.x, v.y, u.x, u.y) <= r) n++;
        if (n > bestN) {
          bestN = n;
          at = { x: u.x, y: u.y };
        }
      }
      if (!at) {
        const home = baseCentre(s, o);
        let bestD = Infinity;
        for (const b of s.buildings) {
          if (b.owner !== 0 || b.hp <= 0 || !isStructure(b)) continue;
          const d = distToBuilding(home.x, home.y, b);
          if (d < bestD) {
            bestD = d;
            at = buildingCentre(b);
          }
        }
      }
      if (at && powerProblem(s, o, 'barrage', at.x, at.y) === null) doPower(s, o, 'barrage', at.x, at.y);
    }
  }
}

const satisfied = (o: ObjectiveRuntime) => o.done || (o.spec.kind === 'keepAlive' && !o.failed);

/**
 * Once a tick: objectives, triggers, then victory or defeat. In a mission this replaces the
 * skirmish rule, so a mission with no base is not lost merely for having no structures.
 */
export function evaluateMission(s: GameState): void {
  const m = s.mission;
  if (!m || m.result) return;
  // Major Kessel arrives when his time comes (ace.ts, A4). A no-op without him.
  if (m.kessel) kesselStep(s);
  for (const o of m.objectives) evalObjective(s, o);
  for (const o of m.bonus) evalObjective(s, o);
  if (m.structurePowers) {
    syncStructurePowers(s);
    missionStrikes(s);
  }

  let spawned = false;
  if (m.triggers)
    m.triggers.forEach((t, i) => {
      if (m.fired.includes(i)) return;
      const due = 'at' in t ? s.tick >= t.at : !!m.objectives[t.afterObjective]?.done;
      if (!due) return;
      m.fired.push(i);
      if (t.spawn) {
        spawnGroup(s, t.spawn);
        if (t.spawn.owner !== 0) spawned = true;
      }
      if (t.say) log(s, t.say, 'info');
    });
  // A group a trigger has just sent reopens "destroy everything": in Borrowed Steel, capturing the
  // factory last finished it on the same tick, and the counter-attack spawned into a won battle.
  if (spawned)
    for (const o of [...m.objectives, ...m.bonus])
      if (o.spec.kind === 'destroyAll' && o.done) {
        o.done = false;
        evalObjective(s, o);
      }

  const failed = m.objectives.find(o => o.failed);
  let lost: string | null = null;
  if (failed)
    lost =
      failed.spec.kind === 'keepAlive'
        ? `${UNITS[failed.spec.hero].name} fell.`
        : failed.spec.kind === 'escort'
          ? 'Too much of the convoy was lost.'
          : failed.spec.kind === 'destroyWithin'
            ? `${failed.label}: time ran out.`
            : failed.spec.kind === 'capture' || failed.spec.kind === 'infiltrate'
              ? `The enemy ${BUILDINGS[failed.spec.building].name} was destroyed before it could be ${failed.spec.kind === 'capture' ? 'captured' : 'infiltrated'}.`
            : `${failed.label}: failed.`;
  const won = !lost && m.objectives.some(o => o.spec.kind !== 'keepAlive') && m.objectives.every(satisfied);
  if (!won && !lost) {
    if (m.timeLimit !== null && s.tick >= m.timeLimit) lost = 'Time ran out.';
    else if (!s.buildings.some(b => b.owner === 0) && !s.units.some(u => u.owner === 0 && (u.kind !== 'spy' || spyCanFinish(m)))) lost = 'All our forces were lost.';
  }
  if (won) {
    for (const o of [...m.objectives, ...m.bonus])
      if (o.spec.kind === 'keepAlive' && !o.failed) {
        o.done = true;
        o.progress = 1;
      }
    m.result = 'won';
    s.winner = 0;
    log(s, 'Mission accomplished.', 'good');
  } else if (lost) {
    m.result = 'lost';
    m.lostBecause = lost;
    s.winner = 1;
    log(s, `Mission failed. ${lost}`, 'bad');
  }
}
