/**
 * Naval Command (round 12; setup.navalCommand, src/sim/navalcommand.ts, fireline-round12-naval.md
 * section 2): the harness sections. Each rule is proved by what happens in the simulation: mines,
 * mending, survivors and shells measured off real ticks on a real Coast map. Imported by drive.ts, so
 * its assertions count in the main totals; the whole computer battle is a deep section.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { canQueue, placementProblem } from '../src/sim/commands';
import { linesFor, navalCommandOn } from '../src/sim/fortify';
import { dist, occupancy } from '../src/sim/grid';
import { powerProblem } from '../src/sim/mission';
import { bombardShip, dockOnly, gunneryMul, gunnerySight, laySeaMineProblem, revealTicks, seaMineSeen, seaMinesLeft, wolfpackReload } from '../src/sim/navalcommand';
import { stealthSeen } from '../src/sim/sites';
import { FIELD_FROM_YARD, SUB_SAFE, creepSteps, landingGap, navalAiOn, navalBombard, navalExtras, navalOrder, navalResearch, navalStructure, navalSweeper, seaStation, subPrey, yardReach } from '../src/sim/aiNavalCommand';
import {
  BATTLE_LINES,
  BOMBARD_REACH,
  BOMBARD_SHELLS,
  BUILDINGS,
  BUILD_MENU,
  DAMAGE_VS,
  DC_CAP,
  DC_QUIET_TICKS,
  DEFAULT_SETUP,
  DOCK_BUILD,
  DOCK_KINDS,
  DOCK_MEND_HP,
  GRAND_PRESETS,
  GUNNERY_SHORE,
  LEGACY_SETUP,
  LINES,
  NAVAL_COMMAND_GATES,
  NAVAL_COMMAND_KINDS,
  NAVAL_MENU,
  POWERS,
  SEAMINE_CAP,
  SEAMINE_CLEAR_TICKS,
  SEAMINE_DAMAGE,
  SEAMINE_LOAD,
  SKIRMISH_POWERS,
  STEALTH_REVEAL_TICKS,
  SURVIVOR_HP,
  SURVIVOR_RANGE,
  UNITS,
  UNLOAD_RADIUS,
  UPGRADES,
  WOLFPACK_RELOAD,
  WOLFPACK_REVEAL,
  type BuildingKind,
  type Owner,
  type SkirmishSetup,
  type UnitKind,
  type UpgradeId,
} from '../src/sim/rules';
import { addBuilding, addUnit, buildTicksFor, createInitialState, migrateState, normaliseSetup, researchGateOf, techAllowed, unlocked, visibility } from '../src/sim/state';
import type { GameState, Projectile, Unit } from '../src/sim/types';
import { landNear, seaNear } from './drive-naval';

type Ok = (cond: unknown, what: string) => void;

const ON: Partial<SkirmishSetup> = { map: 'coast', tech: 'advanced', research: 'lines', credits: 50000, navalCommand: true };
const OFF: Partial<SkirmishSetup> = { ...ON, navalCommand: false };
const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const fresh = (setup: Partial<SkirmishSetup> = ON, seed = 'navcmd', autopilot = false, difficulty: 'easy' | 'normal' | 'hard' = 'normal'): GameState =>
  createInitialState(seed, seed, { seed, createdAt: 0, setup, autopilot, difficulty });
function tick(s: GameState, n = 1): GameState {
  for (let left = n; left > 0; left -= 500) s = processAction(s, { type: 'tick', n: Math.min(500, left) });
  return s;
}
const unitIn = (s: GameState, id: number) => s.units.find(u => u.id === id);
const water = (s: GameState, x: number, y: number) => s.tiles[Math.floor(y) * s.mapW + Math.floor(x)] === 'w';

/** Every computer commander switched off: these sections test the rules, not the commander. */
function quiet(fn: (ok: Ok) => void): (ok: Ok) => void {
  return ok => {
    for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
    try {
      fn(ok);
    } finally {
      for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(null, o);
    }
  };
}

/** A Coast battle with every unit gone, the whole map scouted, and the open water nearest the middle (`mid`). */
function arena(setup: Partial<SkirmishSetup> = ON, seed = 'navcmd-arena'): { s: GameState; mid: { x: number; y: number } } {
  const s = fresh(setup, seed);
  s.units = [];
  s.explored = '1'.repeat(s.mapW * s.mapH);
  for (const m of s.ai) m.nextAttack = 1e9;
  const mid = seaNear(s, s.mapW / 2, s.mapH / 2);
  return { s, mid };
}
/** The first spot, from the bottom half down, where side 0 may place `kind` (anywhere on the map). */
function spotFor(s: GameState, kind: BuildingKind, from = Math.floor(s.mapH / 2)): { x: number; y: number } | null {
  const occ = occupancy(s);
  for (let y = from; y < s.mapH; y++) for (let x = 0; x < s.mapW; x++) if (placementProblem(s, 0, kind, x, y, occ, { anywhere: true }) === null) return { x, y };
  return null;
}
/** The structures the line and the ships ask for, in a row along the top (power, a lab, a Tech Centre, a Factory). */
function standAll(s: GameState, owner: Owner = 0): void {
  let x = 2;
  for (const k of ['power', 'power', 'power', 'power', 'power', 'researchlab', 'techcentre', 'factory'] as BuildingKind[]) {
    addBuilding(s, owner, k, x, 1, -100);
    x += BUILDINGS[k].w + 1;
  }
}
/** A unit standing still where it is put, never answering fire. */
function post(s: GameState, owner: Owner, kind: UnitKind, x: number, y: number): Unit {
  const u = addUnit(s, owner, kind, x, y);
  u.stance = 'hold';
  return u;
}
const shot = (owner: Owner, shooter: number, weapon: Projectile['weapon'] = 'shell'): Projectile =>
  ({ id: 0, owner, weapon, fromX: 0, fromY: 0, toX: 0, toY: 0, firedAt: 0, hitAt: 0, target: 0, damage: 50, splash: 0, shooter }) as Projectile;

// ---------------------------------------------------------------------------------------------

function setup(ok: Ok): void {
  ok(DEFAULT_SETUP.navalCommand === true, 'a new skirmish has Naval Command on');
  ok(LEGACY_SETUP.navalCommand === false, 'the legacy setup has it off');
  ok(Object.values(GRAND_PRESETS).every(p => p.navalCommand === true), 'every Grand War preset has it on');
  ok(normaliseSetup({ map: 'coast', tech: 'advanced', research: 'lines' }).navalCommand === false, 'a setup without the key reads as off');
  ok(normaliseSetup({ ...DEFAULT_SETUP }).navalCommand === true, 'the default setup keeps it on');
  ok(normaliseSetup({ ...DEFAULT_SETUP, navalCommand: 'yes' as never }).navalCommand === false, 'anything but true reads as off');
  ok(normaliseSetup({ ...DEFAULT_SETUP, tech: 'standard' }).navalCommand === false, 'standard tech never has it');
  ok(normaliseSetup({ ...DEFAULT_SETUP, research: 'classic' }).navalCommand === false, 'classic research never has it (it is a development line)');
  const s = fresh();
  ok(navalCommandOn(s) && !navalCommandOn(fresh(OFF)), 'on in its battle, off without it');
  const m = fresh();
  m.mission = {} as GameState['mission'];
  ok(!navalCommandOn(m), 'never in a mission');
  for (const k of NAVAL_COMMAND_KINDS) {
    ok(techAllowed(s, 0, k), `${k}: allowed with Naval Command`);
    ok(!techAllowed(fresh(OFF), 0, k), `${k}: refused without it`);
  }
  ok(linesFor(s)[linesFor(s).length - 1] === 'navalcommand', 'the Naval Command line closes the tree');
  ok(!linesFor(fresh(OFF)).includes('navalcommand'), 'and is absent without it');
  // The thirty-two combinations of the five toggled lines, each in its order after the five.
  for (let bits = 0; bits < 32; bits++) {
    const st = { ...ON, fortification: !!(bits & 1), airCommand: !!(bits & 2), infantryCommand: !!(bits & 4), armourCommand: !!(bits & 8), navalCommand: !!(bits & 16) };
    const want = [...Object.keys(LINES), ...(bits & 1 ? ['fortification'] : []), ...(bits & 2 ? ['aircommand'] : []), ...(bits & 4 ? ['infantrycommand'] : []), ...(bits & 8 ? ['armourcommand'] : []), ...(bits & 16 ? ['navalcommand'] : [])];
    ok(linesFor(fresh(st)).join() === want.join(), `lines with toggles ${bits}: ${want.slice(5).join(', ') || 'the five'}`);
  }
  ok(!(LINES as Record<string, unknown>)['navalcommand'], 'never one of the five standing development lines');
  ok(BATTLE_LINES.navalcommand.marks.join() === 'drydocks,navalstrike' && BATTLE_LINES.navalcommand.fork.join() === 'wolfpacks,gunnery', 'Dry docks, Naval strike, then the doctrine fork');
  ok(UPGRADES.drydocks.cost === 2500 && UPGRADES.navalstrike.cost === 3500 && UPGRADES.wolfpacks.cost === 4500 && UPGRADES.gunnery.cost === 4500, 'the line at 2500, 3500 and 4500 a doctrine');
  ok(UPGRADES.drydocks.ticks === 900 && UPGRADES.navalstrike.ticks === 1100 && UPGRADES.wolfpacks.ticks === 1300 && UPGRADES.gunnery.ticks === 1300, 'and 900, 1100 and 1300 ticks');
  ok(UPGRADES.drydocks.requires.includes('shipyard') && UPGRADES.navalstrike.requires.includes('techcentre'), 'Dry docks wants a Naval Yard; Naval strike a Tech Centre as well');
  // Its lists: appended, so nothing already listed moves.
  ok(BUILD_MENU.slice(-6, -4).join() === 'drydock,coastalgun', 'the Dry Dock and the Coastal Gun close the Structures list, before production chains\' four');
  // Round two appends the Aircraft Carrier after them.
  ok(NAVAL_MENU.slice(-4, -1).join() === 'frigate,minesweeper,cruiser' && NAVAL_MENU[NAVAL_MENU.length - 1] === 'aircraftcarrier', 'the Frigate, the Minesweeper and the Cruiser follow the older ships, and the Aircraft Carrier closes the Naval list');
  ok(NAVAL_MENU.slice(0, 5).join() === 'gunboat,destroyer,landingcraft,submarine,battleship', "the five older ships keep their places");
  ok(SKIRMISH_POWERS.bombard === 'drydock', 'Shore bombardment comes from the Dry Dock');
  ok(UNITS.frigate.cost === 1100 && UNITS.frigate.hp === 560 && UNITS.frigate.weapon?.canHitAir && UNITS.frigate.weapon.canHitGround === false, 'the Frigate: 1100 credits, 560 health, missiles at aircraft alone');
  ok(UNITS.cruiser.cost === 2400 && UNITS.cruiser.hp === 1100 && UNITS.cruiser.weapon?.range === 13 && UNITS.cruiser.weapon.minRange === 4, 'the Cruiser: 2400 credits, 1100 health, thirteen tiles of reach and none inside four');
  ok(UNITS.minesweeper.cost === 900 && UNITS.minesweeper.sweeper === true, 'the Minesweeper: 900 credits, and it sweeps');
  ok(BUILDINGS.drydock.cost === 2400 && BUILDINGS.drydock.w === 3 && BUILDINGS.coastalgun.cost === 1300 && BUILDINGS.coastalgun.weapon?.range === 9, 'the Dry Dock (2400, 3 by 3) and the Coastal Gun (1300, nine tiles)');
  ok(DAMAGE_VS.seamine.ship === 1 && DAMAGE_VS.seamine.infantry === 0 && DAMAGE_VS.seamine.building === 0 && DAMAGE_VS.seamine.heavy === 0, 'a sea mine hurts ships alone');
}

function gating(ok: Ok): void {
  const s = fresh();
  ok(researchGateOf(s, 'submarine') === NAVAL_COMMAND_GATES.submarine && NAVAL_COMMAND_GATES.submarine === 'calibration', 'the Submarine wants Calibration');
  ok(researchGateOf(s, 'battleship') === 'drydocks', 'the Battleship wants Dry docks');
  const off = fresh(OFF);
  ok(researchGateOf(off, 'battleship') !== 'drydocks' && researchGateOf(off, 'submarine') !== 'calibration', 'without it, both stand where they stood');
  ok(researchGateOf(s, 'gunboat') === researchGateOf(off, 'gunboat') && researchGateOf(s, 'destroyer') === researchGateOf(off, 'destroyer'), 'the Patrol Boat and the Destroyer keep their gates');
  ok(researchGateOf(s, 'frigate') === 'drydocks' && researchGateOf(s, 'cruiser') === 'navalstrike' && researchGateOf(s, 'minesweeper') === 'navalstrike', "the new ships behind their own marks");
  ok(researchGateOf(s, 'drydock') === 'drydocks' && researchGateOf(s, 'coastalgun') === 'drydocks', 'both structures behind Dry docks');
}

const docks = quiet((ok: Ok) => {
  const { s } = arena();
  standAll(s);
  const yardAt = spotFor(s, 'shipyard')!;
  ok(!!yardAt, `a shore spot for the Naval Yard (${yardAt?.x}, ${yardAt?.y})`);
  addBuilding(s, 0, 'shipyard', yardAt.x, yardAt.y, -100);
  ok(!canQueue(s, 0, 'building', 'drydock'), 'no Dry Dock before Dry docks');
  ok(!canQueue(s, 0, 'naval', 'battleship'), 'no Battleship before Dry docks');
  s.players[0].upgrades = ['drydocks', 'navalstrike'];
  ok(canQueue(s, 0, 'building', 'drydock') && canQueue(s, 0, 'building', 'coastalgun'), 'with it: the Dry Dock and the Coastal Gun');
  ok(canQueue(s, 0, 'naval', 'frigate') && canQueue(s, 0, 'naval', 'minesweeper'), 'the Frigate and (with Naval strike) the Minesweeper from the Naval Yard');
  ok(!unlocked(s, 0, 'battleship') && !unlocked(s, 0, 'cruiser'), 'but no capital ship without a Dry Dock');
  // The shore rule.
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const occ = occupancy(s);
  ok(placementProblem(s, 0, 'drydock', hq.x, hq.y + 5, occ, { anywhere: true }) !== null, 'a Dry Dock inland: refused');
  ok(placementProblem(s, 0, 'coastalgun', hq.x, hq.y + 5, occ, { anywhere: true }) !== null, 'a Coastal Gun inland: refused');
  const dockAt = spotFor(s, 'drydock')!;
  const gunAt = spotFor(s, 'coastalgun')!;
  ok(!!dockAt && !!gunAt, `both have shore spots (${dockAt?.x}, ${dockAt?.y}; ${gunAt?.x}, ${gunAt?.y})`);
  const dock = addBuilding(s, 0, 'drydock', dockAt.x, dockAt.y, -100);
  ok(unlocked(s, 0, 'battleship') && unlocked(s, 0, 'cruiser'), 'with a Dry Dock: the Battleship and the Cruiser');
  ok(dockOnly(s, 'battleship') && dockOnly(s, 'cruiser') && !dockOnly(s, 'destroyer') && !dockOnly(fresh(OFF), 'battleship'), 'the capital ships are Dock-only, and only with Naval Command');
  ok(DOCK_KINDS.every(k => buildTicksFor(s, 0, k) === Math.round(UNITS[k].buildTicks * DOCK_BUILD)), `a Dry Dock builds them in ${DOCK_BUILD} of their time`);
  ok(buildTicksFor(fresh(OFF), 0, 'battleship') === UNITS.battleship.buildTicks, 'without it the Battleship takes its old time');
  // Production: the Battleship goes to the Dry Dock's line, the Patrol Boat to the Yard's.
  const p = copy(s);
  p.players[0].queues.naval = [
    { kind: 'battleship', progress: buildTicksFor(p, 0, 'battleship') },
    { kind: 'gunboat', progress: UNITS.gunboat.buildTicks },
  ];
  const t = tick(p, 3);
  const bs = t.units.find(u => u.kind === 'battleship');
  const gb = t.units.find(u => u.kind === 'gunboat');
  ok(!!bs && !!gb, 'both come out on the same tick, one per line');
  ok(!!bs && water(t, bs.x, bs.y) && dist(bs.x, bs.y, dock.x + 1.5, dock.y + 1.5) < dist(bs.x, bs.y, yardAt.x + 1.5, yardAt.y + 1.5), 'the Battleship out of the Dry Dock');
  // A capital ship with only a Naval Yard waits on the queue, never building at the Yard.
  const y = copy(p);
  y.buildings = y.buildings.filter(b => b.kind !== 'drydock');
  y.players[0].queues.naval = [{ kind: 'battleship', progress: 0 }, { kind: 'gunboat', progress: 0 }];
  const y2 = tick(y, 20);
  ok(y2.players[0].queues.naval[0].kind === 'battleship' && y2.players[0].queues.naval[0].progress === 0 && y2.players[0].queues.naval[1].progress > 0, 'with the Dock lost, the Battleship waits and the Yard builds the Patrol Boat behind it');
  // The Dry Dock mends ships beside it, fast.
  const m = copy(s);
  const near = seaNear(m, dock.x + 1.5, dock.y + 1.5);
  const ship = post(m, 0, 'destroyer', near.x, near.y);
  ship.hp = 100;
  ship.struck = m.tick;
  const noDock = copy(m);
  noDock.buildings = noDock.buildings.filter(b => b.kind !== 'drydock');
  const mended = unitIn(tick(m, 50), ship.id)!.hp - 100;
  const yardOnly = unitIn(tick(noDock, 50), ship.id)!.hp - 100;
  ok(mended - yardOnly >= DOCK_MEND_HP * 4 && mended - yardOnly <= DOCK_MEND_HP * 5, `a hurt Destroyer beside the Dry Dock mends ${mended} in 50 ticks, ${mended - yardOnly} of it the Dock's (${DOCK_MEND_HP} every 10)`);
  // The Coastal Gun hits a ship nine tiles out.
  const g = copy(s);
  const gun = addBuilding(g, 0, 'coastalgun', gunAt.x, gunAt.y, -100);
  let target: { x: number; y: number } | null = null;
  for (let k = 0; k < g.tiles.length && !target; k++) {
    if (g.tiles[k] !== 'w') continue;
    const x = (k % g.mapW) + 0.5;
    const yy = ((k / g.mapW) | 0) + 0.5;
    const d = dist(x, yy, gun.x + 1, gun.y + 1);
    if (d > 7 && d < 8.5) target = { x, y: yy };
  }
  ok(!!target, 'open water eight tiles off the gun');
  const foe = post(g, 1, 'destroyer', target!.x, target!.y);
  const g2 = tick(g, 120);
  ok(unitIn(g2, foe.id)!.hp < UNITS.destroyer.hp, `the Coastal Gun hits a Destroyer eight tiles out (${UNITS.destroyer.hp - unitIn(g2, foe.id)!.hp} damage)`);
});

const seaMines = quiet((ok: Ok) => {
  const { s, mid } = arena();
  s.players[0].upgrades = ['drydocks', 'navalstrike'];
  ok(laySeaMineProblem(fresh(OFF), 0, []) !== null, 'without Naval Command: refused');
  const sw = post(s, 0, 'minesweeper', mid.x, mid.y);
  ok(seaMinesLeft(sw) === SEAMINE_LOAD, `a Minesweeper carries ${SEAMINE_LOAD}`);
  ok(laySeaMineProblem(s, 0, [999]) === 'Choose a Minesweeper', 'no Minesweeper chosen: refused');
  ok(laySeaMineProblem(s, 0, [sw.id]) === null, 'a Minesweeper with mines: allowed');
  const laid = processAction(s, { type: 'laySeaMine', ids: [sw.id] });
  ok(laid !== s && laid.seaMines?.length === 1 && unitIn(laid, sw.id)!.seaMines === SEAMINE_LOAD - 1, 'one mine laid, three left');
  ok(processAction(laid, { type: 'laySeaMine', ids: [sw.id] }) === laid, 'a second on the same tile: the same state');
  ok(processAction(s, { type: 'laySeaMine', ids: 'all' } as never) === s, 'a malformed order: the same state');
  const mine = laid.seaMines![0];
  // Seen: own always, an enemy's only by a detector or a Minesweeper near.
  ok(seaMineSeen(laid, mine, 0) && !seaMineSeen(laid, mine, 1), 'seen by its own side, not by the enemy');
  // An enemy ship sails into it.
  const hit = copy(laid);
  const sweeperAway = unitIn(hit, sw.id)!;
  const away = seaNear(hit, mid.x + 8, mid.y);
  sweeperAway.x = away.x;
  sweeperAway.y = away.y;
  const foe = post(hit, 1, 'destroyer', mine.x, mine.y);
  const h2 = tick(hit, 2);
  ok(!h2.seaMines?.length, 'the mine goes off under an enemy ship');
  ok(UNITS.destroyer.hp - (unitIn(h2, foe.id)?.hp ?? 0) === SEAMINE_DAMAGE, `for ${SEAMINE_DAMAGE}`);
  // Never by an own ship or an enemy Minesweeper; the enemy Minesweeper clears it instead.
  const own = copy(laid);
  post(own, 0, 'destroyer', mine.x, mine.y);
  ok(tick(own, 5).seaMines?.length === 1, 'an own ship sails over it');
  const clr = copy(laid);
  unitIn(clr, sw.id)!.x = away.x;
  unitIn(clr, sw.id)!.y = away.y;
  const esw = post(clr, 1, 'minesweeper', mine.x, mine.y);
  ok(seaMineSeen(clr, mine, 1), 'an enemy Minesweeper beside it sees it');
  const c1 = tick(clr, SEAMINE_CLEAR_TICKS - 2);
  ok(c1.seaMines?.length === 1 && unitIn(c1, esw.id)!.hp === UNITS.minesweeper.hp, 'it never sets it off, and the clearing takes its time');
  const c2 = tick(c1, 4);
  ok(!c2.seaMines?.length, `cleared in ${SEAMINE_CLEAR_TICKS} ticks`);
  // A detector sees one from further away.
  const det = copy(laid);
  const sub = post(det, 1, 'destroyer', away.x, away.y);
  ok(UNITS.destroyer.detector ? seaMineSeen(det, mine, 1) === dist(sub.x, sub.y, mine.x, mine.y) <= 6 : true, 'a Destroyer detects mines as it detects Submarines');
  // The side's cap.
  const cap = copy(s);
  cap.seaMines = Array.from({ length: SEAMINE_CAP }, (_, i) => ({ id: 9000 + i, owner: 0 as Owner, x: 0.5 + i, y: 0.5 }));
  ok(laySeaMineProblem(cap, 0, [sw.id]) !== null, `${SEAMINE_CAP} down: no more`);
  // Empty, then restocked beside a Naval Yard.
  const e = copy(s);
  const ew = unitIn(e, sw.id)!;
  ew.seaMines = 0;
  ok(laySeaMineProblem(e, 0, [sw.id])?.startsWith('No mines left'), 'an empty Minesweeper: refused');
  const yardAt = spotFor(e, 'shipyard')!;
  const yard = addBuilding(e, 0, 'shipyard', yardAt.x, yardAt.y, -100);
  const by = seaNear(e, yard.x + 1.5, yard.y + 1.5);
  ew.x = by.x;
  ew.y = by.y;
  const e2 = tick(e, 12);
  ok(seaMinesLeft(unitIn(e2, sw.id)!) === SEAMINE_LOAD, 'restocked beside its Naval Yard');
});

const damageControl = quiet((ok: Ok) => {
  const { s, mid } = arena();
  const u = post(s, 0, 'destroyer', mid.x, mid.y);
  u.hp = 100;
  const t = tick(s, 2000);
  const cap = Math.floor(UNITS.destroyer.hp * DC_CAP);
  ok(unitIn(t, u.id)!.hp === cap, `a quiet ship mends at sea to ${DC_CAP} of its health (${unitIn(t, u.id)!.hp} of ${cap})`);
  const h = copy(s);
  unitIn(h, u.id)!.struck = h.tick;
  const h2 = tick(h, DC_QUIET_TICKS - 10);
  ok(unitIn(h2, u.id)!.hp === 100, 'not while it was hit in the last fifteen seconds');
  const h3 = tick(h2, 40);
  ok(unitIn(h3, u.id)!.hp > 100, 'and once it has been quiet that long it starts');
  const hi = copy(s);
  unitIn(hi, u.id)!.hp = cap + 10;
  ok(unitIn(tick(hi, 500), u.id)!.hp === cap + 10, 'never above the cap');
  const off = arena(OFF);
  const v = post(off.s, 0, 'destroyer', off.mid.x, off.mid.y);
  v.hp = 100;
  ok(unitIn(tick(off.s, 1000), v.id)!.hp === 100, 'without Naval Command, no mending at sea');
});

const survivorsSection = quiet((ok: Ok) => {
  ok(SURVIVOR_RANGE === UNLOAD_RADIUS && SURVIVOR_HP === 0.5, 'survivors reach the land a Landing Craft could unload on, at half health');
  const run = (setup: Partial<SkirmishSetup>) => {
    const { s } = arena(setup);
    // A sea tile with land within two tiles.
    let at: { x: number; y: number } | null = null;
    for (let k = 0; k < s.tiles.length && !at; k++) {
      if (s.tiles[k] !== 'w') continue;
      const x = (k % s.mapW) + 0.5;
      const y = ((k / s.mapW) | 0) + 0.5;
      const land = landNear(s, x, y);
      if (dist(land.x, land.y, x, y) <= 1.5 && y > s.mapH / 2) at = { x, y };
    }
    const lc = post(s, 0, 'landingcraft', at!.x, at!.y);
    const a = addUnit(s, 0, 'rifleman', 0, 0);
    const b = addUnit(s, 0, 'rifleman', 0, 0);
    s.units = s.units.filter(u => u.id !== a.id && u.id !== b.id);
    lc.carried = [a, b];
    lc.hp = 1;
    const foe = post(s, 1, 'destroyer', at!.x, at!.y);
    foe.stance = 'guard';
    const lost0 = s.players[0].stats.lost;
    let t = s;
    for (let i = 0; i < 200 && unitIn(t, lc.id); i++) t = tick(t);
    return { t, a, b, lost: t.players[0].stats.lost - lost0, lcGone: !unitIn(t, lc.id) };
  };
  const on = run(ON);
  ok(on.lcGone, 'the Landing Craft is sunk');
  const ra = unitIn(on.t, on.a.id);
  const rb = unitIn(on.t, on.b.id);
  ok(!!ra && !!rb, 'with Naval Command both riflemen swim ashore');
  ok(!!ra && ra.hp <= Math.round(UNITS.rifleman.hp * SURVIVOR_HP) && !water(on.t, ra.x, ra.y), `on land, at half health or less (${ra?.hp})`);
  const off = run(OFF);
  ok(off.lcGone && !unitIn(off.t, off.a.id) && !unitIn(off.t, off.b.id), 'without it they go down with it');
});

function doctrines(ok: Ok): void {
  const { s, mid } = arena();
  const sub = post(s, 0, 'submarine', mid.x, mid.y);
  const ship = post(s, 0, 'destroyer', mid.x + 1, mid.y);
  const tank = post(s, 1, 'tank', 5, 5);
  ok(wolfpackReload(s, sub) === 1 && revealTicks(s, sub) === STEALTH_REVEAL_TICKS, 'no doctrine: the Submarine as before');
  s.players[0].upgrades = ['wolfpacks'];
  ok(wolfpackReload(s, sub) === WOLFPACK_RELOAD && wolfpackReload(s, ship) === 1, `Wolf packs: Submarines reload in ${WOLFPACK_RELOAD} of the time, nothing else`);
  ok(revealTicks(s, sub) === Math.round(STEALTH_REVEAL_TICKS * WOLFPACK_REVEAL), 'and a shot gives one away for half as long');
  // A Submarine that has fired is seen while the window is open, and no longer after the shorter one.
  sub.lastShot = s.tick;
  const late = copy(s);
  late.tick += Math.round(STEALTH_REVEAL_TICKS * WOLFPACK_REVEAL) + 1;
  const lateSub = unitIn(late, sub.id)!;
  const plain = copy(late);
  plain.players[0].upgrades = [];
  ok(!stealthSeen(late, lateSub, 1) && stealthSeen(plain, unitIn(plain, sub.id)!, 1), 'past the shorter window the Wolf packs Submarine has slipped away, where a plain one is still given away');
  const off = arena(OFF).s;
  off.players[0].upgrades = ['wolfpacks'];
  ok(wolfpackReload(off, post(off, 0, 'submarine', 1, 1)) === 1, 'the doctrine does nothing without Naval Command');
  // Fleet gunnery.
  const g = copy(s);
  g.players[0].upgrades = ['gunnery'];
  const gs = unitIn(g, ship.id)!;
  ok(gunneryMul(g, unitIn(g, tank.id), shot(0, gs.id)) === GUNNERY_SHORE, `a ship's hit on a unit ashore: x${GUNNERY_SHORE}`);
  ok(gunneryMul(g, undefined, shot(0, gs.id)) === GUNNERY_SHORE, 'and on a structure');
  ok(gunneryMul(g, unitIn(g, sub.id), shot(0, gs.id)) === 1, 'not on a ship');
  const plane = post(g, 1, 'gunship', 6, 6);
  ok(gunneryMul(g, plane, shot(0, gs.id)) === 1, 'not on an aircraft');
  const gtank = post(g, 0, 'tank', 8, 8);
  ok(gunneryMul(g, unitIn(g, tank.id), shot(0, gtank.id)) === 1, "not on a tank's hit");
  ok(gunneryMul(s, unitIn(s, tank.id), shot(0, ship.id)) === 1, 'not without the doctrine');
  ok(gunnerySight(g, gs) && !gunnerySight(s, ship) && !gunnerySight(g, gtank), 'its ships see a tile further; nothing else does');
  const seenWith = visibility(g, 0).filter(Boolean).length;
  ok(seenWith >= visibility(s, 0).filter(Boolean).length, 'and the side sees at least as much with it');
}

const bombard = quiet((ok: Ok) => {
  const { s, mid } = arena();
  standAll(s);
  const yardAt = spotFor(s, 'shipyard')!;
  addBuilding(s, 0, 'shipyard', yardAt.x, yardAt.y, -100);
  const dockAt = spotFor(s, 'drydock')!;
  addBuilding(s, 0, 'drydock', dockAt.x, dockAt.y, -100);
  s.players[0].upgrades = ['drydocks'];
  ok(tick(s, 1).powers?.[0]?.bombard === undefined, 'the Dry Dock alone grants no Shore bombardment');
  s.players[0].upgrades = ['drydocks', 'navalstrike'];
  const t = tick(s, 1);
  ok(t.powers?.[0]?.bombard !== undefined, 'the Dry Dock with Naval strike grants it');
  const ready = copy(t);
  ready.powers![0].bombard = 0;
  // Land within reach of a warship at sea.
  const shore = landNear(ready, mid.x, mid.y);
  ok(powerProblem(ready, 0, 'bombard', shore.x, shore.y) !== null, 'no warship in reach: refused');
  ok(processAction(ready, { type: 'power', power: 'bombard', x: shore.x, y: shore.y } as never) === ready, 'and the same state');
  const ship = post(ready, 0, 'destroyer', mid.x, mid.y);
  ok(bombardShip(ready, 0, shore.x, shore.y)?.id === ship.id, `a Destroyer ${dist(mid.x, mid.y, shore.x, shore.y).toFixed(1)} tiles off gives it`);
  ok(powerProblem(ready, 0, 'bombard', shore.x, shore.y) === null, 'allowed');
  const lc = post(ready, 0, 'landingcraft', mid.x, mid.y + 1);
  ready.units = ready.units.filter(u => u.id !== ship.id);
  ok(bombardShip(ready, 0, shore.x, shore.y) === null && lc.kind === 'landingcraft', 'an unarmed Landing Craft gives none');
  ready.units.push(ship);
  const far = { x: Math.min(ready.mapW - 1, mid.x + BOMBARD_REACH + 3), y: mid.y };
  ok(dist(ship.x, ship.y, far.x, far.y) <= BOMBARD_REACH || powerProblem(ready, 0, 'bombard', far.x, far.y) !== null, `beyond ${BOMBARD_REACH} tiles: refused`);
  const dark = copy(ready);
  dark.explored = '0'.repeat(dark.mapW * dark.mapH);
  ok(powerProblem(dark, 0, 'bombard', shore.x, shore.y) !== null, 'unscouted ground refused');
  const n0 = ready.projectiles.length;
  const b = processAction(ready, { type: 'power', power: 'bombard', x: shore.x, y: shore.y } as never);
  ok(b.projectiles.length - n0 === BOMBARD_SHELLS && b.powers![0].bombard === POWERS.bombard.cooldown, `${BOMBARD_SHELLS} shells on their way, and the power on cooldown`);
  ok(b.projectiles.slice(n0).every(p => dist(p.toX, p.toY, shore.x, shore.y) <= POWERS.bombard.radius + 0.01), 'every shell inside the radius');
  ok(powerProblem(fresh(OFF), 0, 'bombard', 10, 10) !== null, 'not available without Naval Command');
});

function saves(ok: Ok): void {
  const { s, mid } = arena();
  standAll(s);
  const sw = post(s, 0, 'minesweeper', mid.x, mid.y);
  sw.seaMines = 2;
  const d = post(s, 0, 'destroyer', mid.x + 1, mid.y);
  d.struck = 0;
  s.seaMines = [{ id: 9001, owner: 0, x: mid.x, y: mid.y }, { id: 9002, owner: 1, x: mid.x + 2, y: mid.y, clear: 5, by: 0 }];
  const back = migrateState(copy(s))!;
  ok(hash(back) === hash(s), 'a Naval Command save migrates to itself');
  const junk = copy(s) as unknown as Record<string, unknown>;
  junk.seaMines = [{ id: 'x' }, null, { id: 9003, owner: 7, x: 1, y: 1 }, { id: 9004, owner: 0, x: -1, y: 2 }, { id: 9005, owner: 1, x: 3.5, y: 3.5, clear: 999, by: 0 }];
  const j = migrateState(junk as never)!;
  ok(j.seaMines?.length === 1 && j.seaMines[0].id === 9005 && j.seaMines[0].clear === undefined, 'junk sea mines dropped, a bad clearing count reset');
  const junk2 = copy(s);
  junk2.seaMines = 'lots' as never;
  ok(migrateState(junk2)!.seaMines === undefined, 'sea mines that are not a list: none');
  const ju = copy(s);
  unitIn(ju, sw.id)!.seaMines = 99;
  unitIn(ju, d.id)!.struck = 1e9;
  const ju2 = migrateState(ju)!;
  ok(unitIn(ju2, sw.id)!.seaMines === undefined && unitIn(ju2, d.id)!.struck === undefined, 'a load past the full one and a hit from the future: dropped');
  // The same save read without the toggle: every trace gone.
  const offSave = copy(s);
  offSave.setup = { ...offSave.setup!, navalCommand: false };
  addBuilding(offSave, 0, 'drydock', 2, 10, -100);
  offSave.players[0].queues.naval = [{ kind: 'cruiser', progress: 0 }, { kind: 'gunboat', progress: 0 }];
  offSave.powers = [{ bombard: 0 } as never, {} as never];
  const o = migrateState(offSave)!;
  ok(!o.seaMines && !o.units.some(u => NAVAL_COMMAND_KINDS.includes(u.kind) || u.struck !== undefined) && !o.buildings.some(b => b.kind === 'drydock'), 'off: no sea mines, Minesweepers, Dry Docks or hit stamps');
  ok(o.players[0].queues.naval.map(q => q.kind).join() === 'gunboat' && !(o.powers?.[0] && 'bombard' in o.powers[0]), 'off: its queue items and Shore bombardment gone, the rest kept');
}

function offIsAbsent(ok: Ok): void {
  const base = { map: 'coast' as const, tech: 'advanced' as const, research: 'lines' as const };
  let x = fresh({ ...base, navalCommand: false }, 'nc-off', true);
  let y = fresh(base, 'nc-off', true);
  for (let i = 0; i < 8; i++) {
    x = tick(x, 500);
    y = tick(y, 500);
  }
  ok(hash({ ...x, setup: null }) === hash({ ...y, setup: null }), 'off and absent: the same battle for four minutes');
  ok(!x.seaMines && !x.units.some(u => u.struck !== undefined || u.seaMines !== undefined), 'with no sea mines or hit stamps');
  let z = fresh({ ...base, navalCommand: true }, 'nc-off', true);
  z = tick(z, 4000);
  ok(z.tick === 4000, 'with it on the same battle runs on');
}

/** A whole computer battle on the Coast with Naval Command on: it finishes without error, and replays byte-identically. */
function battles(ok: Ok): void {
  const run = (seed: string): GameState => {
    let s = fresh({ ...DEFAULT_SETUP, map: 'coast' }, seed, true, 'normal');
    while (s.winner === null && s.tick < 30000) s = tick(s, 500);
    return s;
  };
  const a = run('nc-1');
  const b = run('nc-1');
  ok(a.winner !== null || a.tick >= 30000, `nc-1: ran to ${(a.tick / 600).toFixed(1)} min without error (winner ${a.winner})`);
  ok(hash(a) === hash(b), 'nc-1: replays byte-identically');
  const back = migrateState(copy(a))!;
  ok(back && hash(tick(back, 300)) === hash(tick(a, 300)), 'nc-1: its save plays on exactly');
}

function purity(ok: Ok): void {
  for (const f of ['navalcommand.ts', 'aiNavalCommand.ts']) {
    const url = new URL(`../src/sim/${f}`, import.meta.url);
    if (!existsSync(url)) continue;
    ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(readFileSync(url, 'utf8')), `${f}: no dice and no clock`);
  }
  const { s } = arena();
  ok(processAction(s, { type: 'queue', category: 'naval', kind: 'cruiser' } as never) === s, 'an illegal queue returns the same state');
  ok(processAction(s, { type: 'power', power: 'bombard', x: 10, y: 10 } as never) === s, 'a power not held returns the same state');
  ok(processAction(s, { type: 'laySeaMine', ids: [] }) === s, 'a sea mine with no Minesweeper returns the same state');
}

/** Section 3: the commander's choices, one at a time, on hand-made states. */
const commander = quiet((ok: Ok) => {
  const LIST: UpgradeId[] = ['refining', 'calibration', 'plating', 'autoloaders', 'engines'];
  const off = arena(OFF).s;
  const { s: on, mid } = arena();
  ok(!navalAiOn(off) && navalAiOn(on), 'the commander plays it only with the toggle');
  // Off: everything as it was.
  ok(navalResearch(off, 0, 'hard', LIST) === LIST && navalExtras(off, 0, 'hard', []).length === 0 && navalStructure(off, 0, 'hard', true) === null, 'off: the research list, the ships and the structures as they were');
  const plan: [UnitKind, number][] = [['gunboat', 2], ['submarine', 2], ['battleship', 1]];
  ok(navalOrder(off, 0, plan) === plan, 'off: the plan in its old order');
  ok(landingGap(off, 'hard', 1500) === 3000 && landingGap(on, 'normal', 1500) === 3000 && landingGap(on, 'hard', 1500) === 1500, 'landings every other strike interval, every one on Hard with the toggle');
  ok(yardReach(off) === 14 && yardReach(on) === 22 && creepSteps(off) === 3 && creepSteps(on) === 6, 'the yard looked for over 22 tiles and six Generators of creep, with the toggle');
  // Research: only once a Naval Yard stands, never on Easy.
  ok(navalResearch(on, 0, 'normal', LIST) === LIST, 'no Naval Yard: the list as it was');
  const yardAt = spotFor(on, 'shipyard')!;
  const yard = addBuilding(on, 0, 'shipyard', yardAt.x, yardAt.y, -100);
  ok(navalResearch(on, 0, 'easy', LIST) === LIST, 'Easy: the list as it was');
  const n = navalResearch(on, 0, 'normal', LIST);
  ok(n[0] === 'calibration' && n[1] === 'drydocks' && n.indexOf('navalstrike') === n.indexOf('autoloaders') + 1 && !n.includes('gunnery') && !n.includes('wolfpacks'), 'Normal: Weapon calibration and Dry docks lead, Naval strike after Autoloaders, no doctrine');
  const h = navalResearch(on, 0, 'hard', LIST);
  ok(h.indexOf('gunnery') === h.indexOf('navalstrike') + 1, 'Hard: Fleet gunnery after Naval strike');
  ok(LIST.every(id => h.includes(id)) && h.length === LIST.length + 3 && new Set(h).size === h.length, 'and nothing dropped');
  // Structures.
  ok(navalStructure(on, 0, 'normal', true) === null, 'no structure before Dry docks');
  on.players[0].upgrades = ['drydocks'];
  ok(navalStructure(on, 0, 'easy', true) === null && navalStructure(on, 0, 'normal', false) === 'drydock', 'Normal: a Dry Dock once Dry docks lands; Easy none');
  const dockAt = spotFor(on, 'drydock')!;
  addBuilding(on, 0, 'drydock', dockAt.x, dockAt.y, -100);
  ok(navalStructure(on, 0, 'normal', false) === null && navalStructure(on, 0, 'normal', true) === 'coastalgun', 'Coastal Guns only while enemy ships are near the shore');
  const g1 = spotFor(on, 'coastalgun')!;
  addBuilding(on, 0, 'coastalgun', g1.x, g1.y, -100);
  const g2 = spotFor(on, 'coastalgun')!;
  addBuilding(on, 0, 'coastalgun', g2.x, g2.y, -100);
  ok(navalStructure(on, 0, 'hard', true) === null, 'two at most');
  // Ships.
  ok(navalExtras(on, 0, 'normal', []).map(([k, c]) => `${k}${c}`).join() === 'minesweeper1', 'Normal with no enemy aircraft: one Minesweeper');
  const planes = [post(on, 1, 'gunship', 5, 5), post(on, 1, 'gunship', 6, 5), post(on, 1, 'gunship', 7, 5), post(on, 1, 'reconplane', 8, 5)];
  ok(navalExtras(on, 0, 'normal', planes).map(([k, c]) => `${k}${c}`).join() === 'frigate1,minesweeper1', 'Normal against three armed aircraft: one Frigate (the unarmed one not counted)');
  ok(navalExtras(on, 0, 'hard', planes).map(([k, c]) => `${k}${c}`).join() === 'frigate2,minesweeper1,cruiser1', 'Hard: two Frigates, and a Cruiser');
  on.units = on.units.filter(u => !planes.includes(u));
  ok(navalOrder(on, 0, plan) === plan, 'no Tech Centre: the plan in its old order');
  addBuilding(on, 0, 'techcentre', 2, 1, -100);
  ok(navalOrder(on, 0, plan).map(([k]) => k).join() === 'gunboat,battleship,submarine', 'with one: the Battleship before the Submarine');
  // Submarines: prey away from detectors.
  const sub = post(on, 0, 'submarine', mid.x, mid.y);
  const far = seaNear(on, mid.x + 12, mid.y);
  const guarded = post(on, 1, 'gunboat', far.x, far.y);
  const escort = post(on, 1, 'destroyer', far.x + 1, far.y);
  ok(subPrey(on, 0, sub, [guarded, escort]) === null, 'a Patrol Boat beside a Destroyer: no prey (and the Destroyer never is)');
  const lone = seaNear(on, mid.x - 10, mid.y);
  const alone = post(on, 1, 'gunboat', lone.x, lone.y);
  ok(subPrey(on, 0, sub, [guarded, escort, alone])?.id === alone.id, 'a Patrol Boat alone: the prey');
  ok(dist(escort.x, escort.y, alone.x, alone.y) > SUB_SAFE, `and it is more than ${SUB_SAFE} tiles from the Destroyer`);
  on.units = on.units.filter(u => u !== guarded && u !== escort && u !== alone);
  // The station.
  const hq = on.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const st = seaStation(on, { x: yard.x + 1.5, y: yard.y + 1.5 }, hq);
  ok(!!st && water(on, st.x, st.y), `a station on open water between the shores (${st?.x}, ${st?.y})`);
  ok(seaStation(on, { x: 1, y: 1 }, null) === null, 'no target: no station');
  // The Minesweeper lays its field.
  on.players[0].upgrades = ['drydocks', 'navalstrike'];
  const yc = { x: yard.x + 1.5, y: yard.y + 1.5 };
  const sw = post(on, 0, 'minesweeper', seaNear(on, yc.x, yc.y).x, seaNear(on, yc.x, yc.y).y);
  sw.stance = 'guard';
  let t = on;
  let laid = 0;
  for (let i = 0; i < 4000 && laid < 3; i++) {
    if (i % 20 === 0) navalSweeper(t, 0, t.buildings.find(b => b.id === yard.id)!, yc, st);
    t = tick(t);
    laid = (t.seaMines ?? []).filter(m => m.owner === 0).length;
  }
  ok(laid >= 3, `the Minesweeper lays a field off its yard (${laid} mines)`);
  ok((t.seaMines ?? []).every(m => Math.abs(dist(m.x, m.y, yc.x, yc.y) - FIELD_FROM_YARD) <= 1.01), `each ${FIELD_FROM_YARD} tiles off the yard, give or take one`);
  // Shore bombardment on a defence in reach.
  const b = arena().s;
  b.players[0].upgrades = ['drydocks', 'navalstrike'];
  const bm = seaNear(b, b.mapW / 2, b.mapH / 2);
  const land = landNear(b, bm.x, bm.y);
  post(b, 0, 'destroyer', bm.x, bm.y);
  const turret = addBuilding(b, 1, 'turret', Math.floor(land.x), Math.floor(land.y), -100);
  b.powers = [{ bombard: 0 } as never, {} as never];
  ok(!navalBombard(b, 0, 'easy', [turret]), 'Easy never calls it');
  const n0 = b.projectiles.length;
  ok(navalBombard(b, 0, 'normal', [turret]) && b.projectiles.length - n0 === BOMBARD_SHELLS, 'Normal: on the enemy defence within reach of its fleet');
  ok(!navalBombard(b, 0, 'normal', [turret]), 'and not again while it is on cooldown');
});

/** A ship ordered to water beside the coast sails there: with the toggle its slot is the nearest open water, not the nearest land. */
const shipOrders = quiet((ok: Ok) => {
  const run = (setup: Partial<SkirmishSetup>) => {
    const { s } = arena(setup);
    // Open water with land two tiles off, and open water from there out to sea.
    let goal: { x: number; y: number } | null = null;
    for (let k = 0; k < s.tiles.length && !goal; k++) {
      if (s.tiles[k] !== 'w') continue;
      const x = (k % s.mapW) + 0.5;
      const y = ((k / s.mapW) | 0) + 0.5;
      const land = landNear(s, x, y);
      const d = dist(land.x, land.y, x, y);
      if (d >= 1.9 && d <= 2.1 && y > s.mapH / 2) goal = { x, y };
    }
    const start = seaNear(s, goal!.x - 8, goal!.y);
    const u = post(s, 0, 'destroyer', start.x, start.y);
    const t = tick(processAction(s, { type: 'move', ids: [u.id], x: goal!.x, y: goal!.y }), 600);
    const v = unitIn(t, u.id)!;
    return { goal: goal!, end: v };
  };
  const on = run(ON);
  ok(dist(on.end.x, on.end.y, on.goal.x, on.goal.y) < 0.8, `with Naval Command a Destroyer sent to water two tiles off the beach gets there (${dist(on.end.x, on.end.y, on.goal.x, on.goal.y).toFixed(1)} tiles off)`);
  const off = run(OFF);
  ok(dist(off.end.x, off.end.y, off.goal.x, off.goal.y) >= 0.8, 'without it, as before, it stops short at the shore');
});

export const sections: [string, (ok: Ok) => void][] = [
  ['Naval Command: the setup', setup],
  ['Naval Command: research gates', gating],
  ['Naval Command: the Dry Dock and the Coastal Gun', docks],
  ['Naval Command: sea mines', seaMines],
  ['Naval Command: damage control', damageControl],
  ['Naval Command: survivors', survivorsSection],
  ['Naval Command: Wolf packs and Fleet gunnery', doctrines],
  ['Naval Command: Shore bombardment', bombard],
  ['Naval Command: ship orders on the coast', shipOrders],
  ['Naval Command: saves', saves],
  ['Naval Command: off is the old battle', offIsAbsent],
  ["Naval Command: the commander's choices", commander],
  ['Naval Command: whole computer battles', battles],
  ['Naval Command: purity', purity],
];

/** Run on its own: npx tsx scripts/drive-navalcommand.ts */
if (process.argv[1] && process.argv[1].endsWith('drive-navalcommand.ts')) {
  let pass = 0;
  let fail = 0;
  for (const [name, fn] of sections) {
    const t0 = Date.now();
    try {
      fn((cond, what) => {
        if (cond) pass++;
        else {
          fail++;
          console.log(`  FAIL ${name}: ${what}`);
        }
      });
    } catch (e) {
      fail++;
      console.log(`  THROW ${name}: ${(e as Error).stack}`);
    }
    console.log(`${name} (${Date.now() - t0}ms)`);
  }
  console.log(`${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}
