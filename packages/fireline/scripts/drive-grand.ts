/**
 * Grand War, phase G0 (fireline-grand-war-design.md): the foundations a multi-hour four-sided
 * Continental game needs. Its sections run inside scripts/drive.ts; the long-battle save is deep-only
 * (DEEP_SECTIONS).
 *
 *  - Saves as tables (src/sim/pack.ts, `packRows`): units, structures and the adaptive commanders'
 *    memory, exact both ways, malformed tables refused, older packed saves still loading.
 */
import { grandTradePlan } from '../src/sim/aiGrand';
import { setAutopilotAi } from '../src/sim/ai';
import { creditRenown, feared, gainRenown, generalName, renownOf, renownOn } from '../src/sim/renown';
import { takePrisoner } from '../src/sim/prisoners';
import { preyFor } from '../src/sim/aiHeroes';
import { playPrint } from './drive-general';
import { RENOWN_ASSASSIN, RENOWN_CITY, RENOWN_FEAR, RENOWN_FEAR_TERMS, RENOWN_FEAR_WAR, RENOWN_GENERAL, RENOWN_MAX, RENOWN_STRUCTURE, SIDE_NAMES, SITE_CAPTURE_TICKS } from '../src/sim/rules';
import { partsStore } from '../src/sim/chains';
import { CARGO_CREDIT_SHARE, CARGO_TILES, PARTS_LOW } from '../src/sim/rules';
import { migrateState as migrateCargo } from '../src/sim/state';
import { cargoProblem } from '../src/sim/grandTrade';
import { processAction } from '../src/sim/actions';
import { allCities, citiesFullProblem, cityLevel, citiesOf, districtCap, districtsOf, grandOn, isDistrict, townCentre, townsOf } from '../src/sim/cities';
import { canQueue, placementProblem } from '../src/sim/commands';
import { deployProblem } from '../src/sim/engineering';
import { cityCounts, cityHousing, foundingProblem, townGarrisonMax } from '../src/sim/grand';
import { answerProblem, diplomacyOn, diplomacyProblem, endsOf, fears, hasMet, idx, isTurned, proposalScore, strengthOf, trustOf, turnedUntilOf, turnProblem, warInterest } from '../src/sim/grandDiplomacy';
import { isAlly, isEnemy, stanceOf } from '../src/sim/sides';
import { endOf, routeCap, routeProblem, routesOf, tradeOn, tripValue } from '../src/sim/grandTrade';
import { isWalkable } from '../src/sim/map';
import { packRows, packState, TABLES_V1, unpackRows } from '../src/sim/pack';
import {
  CONVOY_COST,
  ROUTE_COST,
  TRADE_MIN,
  BREACH_OTHERS,
  BREACH_VICTIM,
  BUILDINGS,
  CITY_BEAT,
  DIPLO_BEAT,
  PROPOSAL_COOL,
  TREATY_KEPT,
  TREATY_MINUTES,
  TRUST_START,
  TURN_COOL,
  TURN_EXPOSED,
  TURN_TICKS,
  TURN_TRUST,
  TURN_WAR,
  SPY_SPOT_RANGE,
  CITY_FOUNDED_POP,
  CITY_FOUNDING_COST,
  CITY_GAP,
  CITY_START_POP,
  SITE_MAX_CREW,
  CITY_BUILDERS,
  CONSTRUCTION_PREP_SHARE,
  DEFAULT_SETUP,
  GRAND_OPTION_KEYS,
  GRAND_PRESET_ORDER,
  GRAND_PRESETS,
  HOUSING,
  TOWN_INCOME,
  TOWN_SIZE,
  type BuildingKind,
  type Owner,
} from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, migrateState, normaliseGrand, normaliseSetup } from '../src/sim/state';
import { freeWorkers, territoryGrid } from '../src/sim/territory';
import { buildersOf, CONSTRUCTION_TICKS, constructionOn, prepTicks, siteWork } from '../src/sim/construction';
import { occupancy } from '../src/sim/grid';
import { buildTicksFor, countBuildings, hasBuilding } from '../src/sim/state';
import type { Building, GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;
const json = (x: unknown): string => JSON.stringify(x);
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/** A four-sided Continental battle with the full economy: what a Grand War will be built on. */
export const grandBattle = (seed: string, sides: 2 | 3 | 4 = 4): GameState =>
  createInitialState(`grand-${seed}`, seed, {
    seed,
    difficulty: 'normal',
    createdAt: 0,
    autopilot: true,
    setup: {
      map: 'random', tech: 'advanced', sides, mode: 'ffa', size: 'continental', research: 'lines', pace: 'long',
      sites: true, industry: true, supply: true, territory: true, production: true, upkeep: true, seasons: true,
    },
  });

function rowsTests(ok: Ok): void {
  const objs = [
    { id: 1, order: { type: 'idle' }, path: [], hp: 60 },
    { id: 2, order: { type: 'idle' }, path: [], hp: 60 },
    { id: 3, order: { type: 'move', x: 4 }, path: [5, 6], hp: 12.345678901234567 },
    { id: 4, hp: 60, order: { type: 'idle' }, path: [] },
    { id: 5, order: { type: 'idle' }, gone: undefined, path: [], hp: 60 },
    { id: 6, order: null, path: [], hp: -0.5, ty: 1e-323 },
  ];
  const t = packRows(objs);
  const back = unpackRows(copy(t));
  ok(back !== null && json(back) === json(objs), 'a table gives back every object, every value and the key order');
  ok(t.k.length === 3, `one shape per distinct key order (${t.k.length})`);
  ok(back !== null && !('gone' in back[4]), 'a key holding undefined is left out, as JSON leaves it out');
  ok(back !== null && back[0].order !== back[1].order && back[0].path !== back[1].path, 'defaults come back as fresh copies, never shared between rows');
  ok(json(t).length < json(objs).length, `smaller than the list (${json(t).length} against ${json(objs).length} bytes)`);
  ok(json(unpackRows(packRows([]))) === '[]', 'an empty list round-trips');
  const wide = [Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`k${i}`, i]))];
  ok(json(unpackRows(copy(packRows(wide)))) === json(wide), 'an object wider than a mask holds is kept whole');
  const good = copy(t);
  ok(unpackRows(null) === null && unpackRows({ k: [], r: [] }) === null, 'a table without its parts is refused');
  ok(unpackRows({ ...good, r: [[9, 0]] }) === null, 'a row naming no shape is refused');
  ok(unpackRows({ ...good, r: [[0, 1]] }) === null, 'a row with fewer values than its mask is refused');
  ok(unpackRows({ ...good, r: [[0, 0, 7]] }) === null, 'a row with more values than its mask is refused');
  ok(unpackRows({ ...good, r: [[0, 2 ** 20]] }) === null, 'a mask beyond its shape is refused');
  ok(unpackRows({ ...good, k: [[1]] }) === null, 'a key that is not text is refused');
}

function saveTests(ok: Ok): void {
  let s = grandBattle('g0-save');
  while (s.tick < 600 * 4) s = processAction(s, { type: 'tick', n: 50 });
  const packed = copy(packState(s)) as Record<string, unknown>;
  ok(packed.tables === TABLES_V1 && !Array.isArray(packed.units) && !Array.isArray(packed.buildings), 'a packed save keeps units and structures as tables');
  const back = migrateState(copy(packed));
  ok(back !== null && json(back) === json(migrateState(copy(s))), 'it loads to exactly the battle');
  const old = { ...copy(packed), units: copy(s.units), buildings: copy(s.buildings), ai: copy(s.ai) } as Record<string, unknown>;
  delete old.tables;
  const oldBack = migrateState(old);
  ok(oldBack !== null && json(oldBack) === json(migrateState(copy(s))), 'a packed save from before tables loads exactly as it did');
  ok(migrateState({ ...copy(packed), tables: 2 }) === null, 'a tables version this build does not know is refused');
  ok(migrateState({ ...copy(packed), units: { k: [], d: [], r: [[0, 0]] } }) === null, 'a save whose unit table is malformed is refused, not loaded half-made');
  let a = migrateState(copy(s))!;
  let b = back!;
  for (let i = 0; i < 24; i++) {
    a = processAction(a, { type: 'tick', n: 50 });
    b = processAction(b, { type: 'tick', n: 50 });
  }
  ok(json(a) === json(b), 'two minutes on, the battle loaded from tables is the battle itself');
}

/** Deep: thirty minutes of a four-sided Continental battle with the full economy. */
function longSaveTests(ok: Ok): void {
  let s = grandBattle('g0-long');
  let worst = 0;
  let worstAt = 0;
  while (s.winner === null && s.tick < 600 * 30) {
    s = processAction(s, { type: 'tick', n: 50 });
    if (s.tick % 3000 === 0) {
      const p = json(packState(s));
      if (p.length > worst) {
        worst = p.length;
        worstAt = s.tick;
      }
      const back = migrateState(JSON.parse(p));
      ok(back !== null && json(back) === json(migrateState(copy(s))), `minute ${s.tick / 600}: the packed save loads to exactly the battle`);
    }
  }
  const raw = json(s).length;
  ok(worst < 150 * 1024, `the largest save in thirty minutes is ${(worst / 1024).toFixed(0)} KB (minute ${worstAt / 600}); the battle unpacked is ${(raw / 1024).toFixed(0)} KB at the end`);
}

// ---------------------------------------------------------------------------------------------
// G1: presets, cities, founding, towns, dominion

/** A Grand War battle of a preset, the player's side under the harness's hand (no autopilot). */
export const presetBattle = (preset: 'frontier' | 'grand' | 'epic', seed: string, autopilot = false): GameState =>
  createInitialState(`gw-${seed}`, seed, { seed, difficulty: 'normal', createdAt: 0, autopilot, setup: GRAND_PRESETS[preset] });

/** A frontier battle, cleared of every unit, the computer sides left with nothing to spend: for staging by hand. */
function staged(seed: string, preset: 'frontier' | 'grand' = 'frontier'): GameState {
  const s = copy(presetBattle(preset, seed));
  s.units = [];
  for (const p of s.players.slice(1)) {
    p.credits = 0;
    p.fuel = 0;
    p.alloys = 0;
    p.food = 0;
  }
  // Staged powers have met (first contact is tested on its own, in "G2: first contact").
  if (s.grand?.met) s.grand.met = '1'.repeat(s.grand.met.length);
  return s;
}

const tick = (s: GameState, n: number): GameState => {
  let out = s;
  for (let left = n; left > 0 && out.winner === null; left -= 50) out = processAction(out, { type: 'tick', n: Math.min(50, left) });
  return out;
};

function presetTests(ok: Ok): void {
  const setupKeys = [...Object.keys(DEFAULT_SETUP), 'grand'].sort().join(',');
  for (const p of GRAND_PRESET_ORDER) {
    const setup = GRAND_PRESETS[p];
    ok(Object.keys(setup).sort().join(',') === setupKeys, `${p}: the preset states every setup key`);
    ok(json(Object.keys(setup.grand!)) === json(GRAND_OPTION_KEYS), `${p}: the preset states every Grand War option, in order`);
    ok(json(normaliseSetup(setup)) === json(setup), `${p}: the preset is its own normal form`);
  }
  ok(normaliseSetup(DEFAULT_SETUP).grand === undefined && !('grand' in normaliseSetup(DEFAULT_SETUP)), 'the Battle preset (an ordinary skirmish) has no grand block at all');
  ok(normaliseSetup({ ...GRAND_PRESETS.grand, sites: false }).grand === undefined, 'Grand War needs neutral sites');
  ok(normaliseSetup({ ...GRAND_PRESETS.grand, production: false }).grand === undefined, 'and advanced production');
  ok(normaliseSetup({ ...GRAND_PRESETS.grand, tech: 'standard' }).grand === undefined, 'and advanced tech');
  ok(normaliseGrand({ preset: 'nonsense' }) === null && normaliseGrand(7) === null, 'an unknown preset is no block');
  const junk = normaliseGrand({ preset: 'epic', construction: 'maybe', townsPerSide: 99, townStrength: -1, diplomacy: 'yes', dominionShare: 10, dominionMinutes: 1.5, timeLimit: -3 })!;
  ok(json(junk) === json(GRAND_PRESETS.epic.grand), 'every bad value takes its preset\'s');
  const plain = createInitialState('plain', 'plain', { seed: 'plain', difficulty: 'normal', createdAt: 0, setup: { ...DEFAULT_SETUP, sites: true } });
  ok(!grandOn(plain) && !plain.grand && plain.buildings.every(b => b.pop === undefined) && !townsOf(plain).length, 'a skirmish has no cities, no towns and no grand state');
}

function startTests(ok: Ok): void {
  for (const p of GRAND_PRESET_ORDER)
    for (const seed of ['st-a', 'st-b', 'st-c']) {
      const s = presetBattle(p, seed);
      const sides = s.players.length;
      const towns = townsOf(s);
      ok(grandOn(s) && s.grand?.dominion === null, `${p} ${seed}: a Grand War battle, dominion clock clear`);
      ok(s.buildings.filter(b => b.kind === 'hq').every(b => b.pop === CITY_START_POP), `${p} ${seed}: every Command Yard is a city of ${CITY_START_POP}`);
      ok(towns.length === sides * s.setup!.grand!.townsPerSide, `${p} ${seed}: ${towns.length} towns, ${s.setup!.grand!.townsPerSide} per side`);
      ok(towns.every(t => t.owner === null && t.garrison === townGarrisonMax(s)), `${p} ${seed}: every town independent, its militia full`);
      let sound = true;
      for (const t of towns)
        for (let y = t.y; y < t.y + TOWN_SIZE; y++) for (let x = t.x; x < t.x + TOWN_SIZE; x++) if (!isWalkable(s.tiles[y * s.mapW + x] as never) || s.ore[y * s.mapW + x] > 0) sound = false;
      ok(sound, `${p} ${seed}: every town on clear ground`);
      // Fair: each side's distances to the towns, sorted, are the same (within the nudge for three sides).
      const yards = s.buildings.filter(b => b.kind === 'hq').sort((a, b) => a.owner - b.owner).map(b => ({ x: b.x + 1.5, y: b.y + 1.5 }));
      const nearest = yards.map(y => Math.min(...towns.map(t => Math.hypot(townCentre(t).x - y.x, townCentre(t).y - y.y))));
      const spread = Math.max(...nearest) - Math.min(...nearest);
      ok(spread <= (sides === 3 ? 6 : 1.5), `${p} ${seed}: every side's nearest town is as far (spread ${spread.toFixed(1)} tiles)`);
      const again = presetBattle(p, seed);
      ok(json(townsOf(again)) === json(towns), `${p} ${seed}: the towns are placed the same every time`);
    }
}

/** Puts a structure of `kind` for side 0 at the first spot round (cx, cy) its placement allows, ignoring the queue. */
function build(s: GameState, kind: BuildingKind, cx: number, cy: number, owner: Owner = 0): Building | null {
  for (let r = 0; r < 18; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = Math.floor(cx) + dx;
        const y = Math.floor(cy) + dy;
        if (placementProblem(s, owner, kind, x, y) === null) return addBuilding(s, owner, kind, x, y);
      }
  return null;
}

function cityTests(ok: Ok): void {
  let s = staged('city-a');
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const c = { x: hq.x + 1.5, y: hq.y + 1.5 };
  ok(cityHousing(s, hq) === HOUSING.hq, `a bare city's housing is its yard's (${HOUSING.hq})`);
  const gridBefore = territoryGrid(s).reduce((n, o) => n + (o === 0 ? 1 : 0), 0);
  for (let i = 0; i < 6; i++) build(s, 'quarters', c.x + 4, c.y + 4);
  const housing = cityHousing(s, hq);
  ok(housing > HOUSING.hq, `Quarters round it raise its housing to ${housing}`);
  s.players[0].food = 400;
  const pop0 = hq.pop!;
  s = tick(s, CITY_BEAT);
  const city1 = s.buildings.find(b => b.id === hq.id)!;
  ok(city1.pop === pop0 + 1, `one beat: the city grows by one (${pop0} to ${city1.pop})`);
  s = tick(s, CITY_BEAT * 60);
  const grown = s.buildings.find(b => b.id === hq.id)!;
  ok(grown.pop === cityHousing(s, grown), `thirty minutes on: the city has filled its housing (${grown.pop} of ${cityHousing(s, grown)})`);
  ok(cityLevel(grown.pop!) > 1, `and risen to level ${cityLevel(grown.pop!)}`);
  const gridAfter = territoryGrid(s).reduce((n, o) => n + (o === 0 ? 1 : 0), 0);
  ok(gridAfter > gridBefore, `a bigger city claims more ground (${gridBefore} to ${gridAfter} tiles)`);
  // Lose the Quarters: it shrinks, a person a beat, to its floor.
  const lost = copy(s);
  lost.buildings = lost.buildings.filter(b => b.kind !== 'quarters' || b.owner !== 0);
  const after = tick(lost, CITY_BEAT * 80);
  ok(after.buildings.find(b => b.id === hq.id)!.pop === HOUSING.hq, 'its Quarters lost, a city shrinks back to its floor, never below');
  // Districts: as many as its level allows.
  const d = copy(after);
  const city = d.buildings.find(b => b.id === hq.id)!;
  const cap = districtCap(cityLevel(city.pop!));
  let placed = districtsOf(d, city).length;
  for (let i = 0; i < 30 && placed < cap; i++) {
    if (!build(d, 'farm', c.x - 5, c.y - 5)) break;
    placed = districtsOf(d, city).length;
  }
  ok(placed === cap, `a level ${cityLevel(city.pop!)} city holds ${cap} districts (${placed} built)`);
  let refusal: string | null = null;
  for (let y = city.y - 12; y < city.y + 12 && !refusal; y++)
    for (let x = city.x - 12; x < city.x + 12 && !refusal; x++) {
      const why = placementProblem(d, 0, 'farm', x, y);
      if (why && /City full/.test(why)) refusal = why;
    }
  ok(refusal !== null, `one more is refused: "${refusal}"`);
  // And it is refused before anything is paid: with every city full, the Farm cannot even be queued.
  ok(citiesFullProblem(d, 0, 'farm') !== null && !canQueue(d, 0, 'building', 'farm'), 'with every city full, a district cannot be queued, so nothing is paid for it');
  ok(citiesFullProblem(d, 0, 'quarters') === null, 'Quarters, which grow a city, are never held back');
  ok(isDistrict('farm') && !isDistrict('quarters') && !isDistrict('turret'), 'housing and defences are never districts');
}

function foundingTests(ok: Ok): void {
  const s = staged('found-a');
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const near = addUnit(s, 0, 'basetruck', hq.x + 1.5 + 8, hq.y + 1.5);
  ok(deployProblem(s, 0, near.id) === 'Too close to a city', 'a truck cannot found a city beside another');
  const town = townsOf(s)[0];
  const tc = townCentre(town);
  const byTown = addUnit(s, 0, 'basetruck', tc.x + 6, tc.y + 0.5);
  ok(/Too close/.test(deployProblem(s, 0, byTown.id) ?? ''), 'nor beside a town');
  // Far from everything: legal while a city can spare settlers, refused once none can.
  hq.pop = HOUSING.hq + CITY_FOUNDING_COST + 2;
  let truck: ReturnType<typeof addUnit> | null = null;
  for (let y = 4; y < s.mapH - 4 && !truck; y += 3)
    for (let x = 4; x < s.mapW - 4 && !truck; x += 3) {
      if (foundingProblem(s, 0, x + 0.5, y + 0.5) !== null) continue;
      const u = addUnit(s, 0, 'basetruck', x + 0.5, y + 0.5);
      if (deployProblem(s, 0, u.id) === null) truck = u;
      else s.units = s.units.filter(v => v.id !== u.id);
    }
  ok(truck !== null, 'far from every city and town, with settlers to spare, a truck may found a city');
  if (!truck) return;
  const poor = copy(s);
  poor.buildings.find(b => b.id === hq.id)!.pop = HOUSING.hq + CITY_FOUNDING_COST - 1;
  ok(deployProblem(poor, 0, truck.id) === `No city can spare ${CITY_FOUNDING_COST} settlers`, `but not while no city can spare ${CITY_FOUNDING_COST} settlers above its floor`);
  const before = copy(s);
  const after = processAction(s, { type: 'deploy', id: truck.id });
  const yard = after.buildings.find(b => b.kind === 'fieldyard' && b.owner === 0);
  ok(!!yard && yard.pop === CITY_FOUNDED_POP, `the Field Yard is a new city of ${CITY_FOUNDED_POP}`);
  ok(after.buildings.find(b => b.id === hq.id)!.pop === hq.pop! - CITY_FOUNDING_COST, `its settlers left the Command Yard's city (${hq.pop} to ${after.buildings.find(b => b.id === hq.id)!.pop})`);
  ok(json(s) === json(before), 'the action left its input untouched');
  ok(citiesOf(after, 0).length === 2 && allCities(after).length === citiesOf(after, 0).length + after.players.length - 1, 'side 0 now has two cities');
  const refusedMove = processAction(after, { type: 'undeploy', id: yard!.id });
  ok(refusedMove === after, 'a city does not pack up: the action is refused (the same state)');
  const tooClose = processAction(before, { type: 'deploy', id: near.id });
  ok(tooClose === before, 'a refused founding returns the same state');
}

function townTests(ok: Ok): void {
  const s = staged('town-a');
  const town = townsOf(s)[0];
  const c = townCentre(town);
  const max = townGarrisonMax(s);
  // A lone rifleman beside it is shot.
  const lone = addUnit(s, 0, 'rifleman', c.x + 3, c.y + 0.5);
  const hp0 = lone.hp;
  let a = tick(s, 30);
  const hit = a.units.find(u => u.id === lone.id);
  ok(!hit || hit.hp < hp0, 'an independent town fires on a soldier in reach');
  ok(townsOf(a)[0].garrison! < max, 'and the soldier wears its militia down a little');
  // A column: the militia breaks, then infantry take it.
  const b = staged('town-a');
  const t2 = townsOf(b)[0];
  const c2 = townCentre(t2);
  for (let i = 0; i < 10; i++) addUnit(b, 0, 'tank', c2.x - 4 + (i % 5) * 1.5, c2.y + 3.5 + Math.floor(i / 5));
  for (let i = 0; i < 6; i++) addUnit(b, 0, 'rifleman', c2.x - 3 + i, c2.y - 3);
  let broken = b;
  let at = -1;
  for (let i = 0; i < 200 && at < 0; i++) {
    broken = tick(broken, 10);
    if (townsOf(broken).find(x => x.id === t2.id)!.garrison === 0) at = broken.tick;
  }
  ok(at > 0, `ten tanks break its militia (${at > 0 ? ((at - b.tick) / 10).toFixed(0) : '-'} seconds)`);
  const capBefore = townsOf(broken).find(x => x.id === t2.id)!;
  ok(capBefore.owner === null, 'broken, it is not yet taken');
  let taken = broken;
  for (let i = 0; i < 30 && townsOf(taken).find(x => x.id === t2.id)!.owner === null; i++) taken = tick(taken, 10);
  const held = townsOf(taken).find(x => x.id === t2.id)!;
  ok(held.owner === 0, 'its militia broken, infantry take it');
  const credits = taken.players[0].credits;
  const later = tick(taken, 600);
  ok(later.players[0].credits >= credits + TOWN_INCOME * 10, `a held town pays (${Math.round(later.players[0].credits - credits)} in a minute)`);
  ok(cityCounts(later).byTeam.get(0) === 2, 'and counts as a city for its holder');
  const grid = territoryGrid(later);
  const tc = townCentre(held);
  ok(grid[Math.floor(tc.x) + Math.floor(tc.y) * later.mapW + 4] === 0 || grid[Math.floor(tc.x) + 4 + Math.floor(tc.y) * later.mapW] === 0, 'it claims the ground round it');
  // Held and left alone, its militia regrows to half.
  const calm = copy(later);
  calm.units = calm.units.filter(u => u.owner !== 0 || u.kind === 'basetruck');
  const regrown = tick(calm, 6000);
  const g = townsOf(regrown).find(x => x.id === t2.id)!.garrison!;
  ok(g === Math.round(max / 2), `held and left alone, its militia regrows to half (${g})`);
  // Garrisoned, infantry beside it cannot take it.
  const c3 = staged('town-b');
  const t3 = townsOf(c3)[0];
  const cc = townCentre(t3);
  for (let i = 0; i < 4; i++) addUnit(c3, 0, 'rifleman', cc.x - 2 + i, cc.y - 2.5);
  const tried = tick(c3, 120);
  const still = townsOf(tried).find(x => x.id === t3.id)!;
  ok(still.owner === null && still.capture === null, 'while its militia stands, infantry beside a town cannot take it');
}

function dominionTests(ok: Ok): void {
  const s = staged('dom-a');
  const g = s.setup!.grand!;
  const towns = townsOf(s);
  // Hand side 0 every town: it holds 3 + 1 of 6 cities, 67% against 60%.
  s.sites = s.sites!.map(t => (t.kind === 'town' ? { ...t, owner: 0 as Owner, garrison: 0 } : t));
  const { total, byTeam } = cityCounts(s);
  ok(total === towns.length + 3 && byTeam.get(0) === towns.length + 1, `side 0 holds ${byTeam.get(0)} of ${total} cities`);
  let a = tick(s, 20);
  ok(a.grand?.dominion?.team === 0, 'dominion starts its clock');
  const since = a.grand!.dominion!.since;
  a = tick(a, g.dominionMinutes * 600 - (a.tick - since) - 20);
  ok(a.winner === null, 'just short of the time, no winner yet');
  // Break it: one town lost, the clock stops and starts again from nothing.
  const broken = copy(a);
  broken.sites = broken.sites!.map(t => (t.id === towns[0].id ? { ...t, owner: null, garrison: 100 } : t));
  const b = tick(broken, 20);
  ok(b.grand?.dominion === null && b.winner === null, 'a town lost breaks the hold, and the clock stops');
  const won = tick(a, 60);
  ok(won.winner === 0, `held ${g.dominionMinutes} minutes without a break: victory`);
  // Time limit: the team with most cities wins when it runs out; level teams play on.
  const lim = staged('dom-b', 'grand');
  lim.setup = { ...lim.setup!, grand: { ...lim.setup!.grand!, timeLimit: 1, dominionShare: 100 } };
  const level = tick(lim, 700);
  ok(level.winner === null, 'at the time limit, teams level on cities and people play on');
  const people = copy(lim);
  people.buildings.find(b => b.owner === 1 && b.kind === 'hq')!.pop = 30;
  const byPeople = tick(people, 700);
  ok(byPeople.winner === 1, 'level on cities, the team with more people wins');
  const ahead = copy(lim);
  ahead.sites = ahead.sites!.map(t => (t.id === townsOf(ahead)[0].id ? { ...t, owner: 2 as Owner, garrison: 0 } : t));
  const timed = tick(ahead, 700);
  ok(timed.winner === 2, 'at the time limit, the team holding most cities wins');
}

function grandSaveTests(ok: Ok): void {
  let s = presetBattle('grand', 'gsave', true);
  s = tick(s, 600 * 3);
  const packed = copy(packState(s));
  const back = migrateState(copy(packed));
  ok(back !== null && json(back) === json(migrateState(copy(s))), 'a Grand War battle saves and loads exactly (cities, towns, the clock)');
  const junk = copy(s) as GameState & Record<string, unknown>;
  junk.grand = { dominion: { team: 9, since: -4 } } as never;
  junk.buildings[0] = { ...junk.buildings[0], pop: -3 };
  const fixed = migrateState(junk)!;
  ok(fixed.grand?.dominion === null && fixed.buildings[0].pop === undefined, 'a bad clock and a bad population are repaired, not trusted');
  const plain = createInitialState('p', 'p', { seed: 'p', difficulty: 'normal', createdAt: 0, setup: DEFAULT_SETUP });
  const smuggled = { ...copy(plain), grand: { dominion: null } } as GameState;
  smuggled.buildings[0] = { ...smuggled.buildings[0], pop: 40 };
  const clean = migrateState(smuggled)!;
  ok(clean.grand === undefined && clean.buildings[0].pop === undefined, 'outside a Grand War, a save carrying its fields loses them');
}

/** Deep: computer-only Frontier battles, checked every minute; replay exact. */
function wholeGames(ok: Ok): void {
  let levels = 0;
  let takes = 0;
  let founded = 0;
  for (const seed of ['gw-1', 'gw-2', 'gw-3']) {
    let s = presetBattle('frontier', seed, true);
    let sane = true;
    while (s.winner === null && s.tick < 600 * 45) {
      s = tick(s, 600);
      for (const b of allCities(s)) if (!Number.isInteger(b.pop) || b.pop! < (HOUSING[b.kind] ?? 0) || b.pop! > 1000) sane = false;
      for (const t of townsOf(s)) if (!Number.isInteger(t.garrison) || t.garrison! < 0 || t.garrison! > townGarrisonMax(s)) sane = false;
      levels = Math.max(levels, ...allCities(s).map(b => cityLevel(b.pop!)));
    }
    takes += townsOf(s).filter(t => t.owner !== null).length;
    founded += s.buildings.filter(b => b.kind === 'fieldyard' && b.pop !== undefined).length;
    ok(sane, `${seed}: every city and town sound every minute; ended ${s.winner === null ? 'unfinished' : `side ${s.winner} won`} at minute ${(s.tick / 600).toFixed(0)}`);
  }
  ok(levels >= 3, `cities grow: the largest reached level ${levels}`);
  ok(takes > 0, `towns change hands (${takes} held at the ends)`);
  console.log(`  ${founded} cities founded by trucks standing at the ends`);
  const play = (): GameState => tick(presetBattle('frontier', 'gw-replay', true), 600 * 12);
  ok(json(play()) === json(play()), 'a Grand War battle replays byte-identically');
}

// ---------------------------------------------------------------------------------------------
// G2: diplomacy

/** Sets a pair's stance directly (for staging), symmetric, with a treaty end. */
function setStance(s: GameState, a: Owner, b: Owner, st: 'w' | 'c' | 'p' | 'a', ends: number): void {
  const chars = s.grand!.stance!.split('');
  chars[idx(a, b)] = st;
  chars[idx(b, a)] = st;
  const e = s.grand!.ends!.slice();
  e[idx(a, b)] = ends;
  e[idx(b, a)] = ends;
  s.grand = { ...s.grand!, stance: chars.join(''), ends: e };
}

/** Gives side `o` a column of tanks at home: strength for the scoring. */
function army(s: GameState, o: Owner, n: number): void {
  const hq = s.buildings.find(b => b.owner === o && b.kind === 'hq')!;
  for (let i = 0; i < n; i++) addUnit(s, o, 'tank', hq.x + 4.5 + (i % 6), hq.y + 4.5 + Math.floor(i / 6));
}

function diploStartTests(ok: Ok): void {
  for (const p of GRAND_PRESET_ORDER) {
    const s = presetBattle(p, 'dip-start');
    const n = s.players.length;
    ok(diplomacyOn(s), `${p}: diplomacy on`);
    let war = true;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b && (stanceOf(s, a as Owner, b as Owner) !== 'w' || trustOf(s, a as Owner, b as Owner) !== TRUST_START)) war = false;
    ok(war, `${p}: every pair starts at war, trust ${TRUST_START}`);
    ok(s.grand!.temper!.length === n && s.grand!.temper![0] === null && s.grand!.temper!.slice(1).every(t => t !== null), `${p}: each computer power has a temperament (${s.grand!.temper!.slice(1).join(', ')})`);
    ok(json(presetBattle(p, 'dip-start').grand) === json(s.grand), `${p}: the same temperaments every time`);
  }
  const off = createInitialState('o', 'o', { seed: 'o', difficulty: 'normal', createdAt: 0, setup: { ...GRAND_PRESETS.frontier, grand: { ...GRAND_PRESETS.frontier.grand!, diplomacy: false } } });
  ok(!diplomacyOn(off) && off.grand!.stance === undefined, 'with diplomacy off, no table: teams alone decide');
  ok(isEnemy(off, 0, 1) && !isAlly(off, 0, 1), 'and every other power is an enemy');
}

function diploRulesTests(ok: Ok): void {
  const s = staged('dip-rules');
  setStance(s, 0, 1, 'c', 6000);
  setStance(s, 0, 2, 'a', 6000);
  ok(!isEnemy(s, 0, 1) && !isAlly(s, 0, 1), 'at a ceasefire: neither enemy nor ally');
  ok(isAlly(s, 0, 2) && !isEnemy(s, 0, 2), 'in alliance: an ally');
  ok(isEnemy(s, 1, 2), 'two powers still at war fight');
  // Units at peace never fire on each other.
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const mine = addUnit(s, 0, 'tank', hq.x + 6.5, hq.y + 6.5);
  const theirs = addUnit(s, 1, 'tank', hq.x + 8.5, hq.y + 6.5);
  const a = tick(s, 60);
  ok(a.units.find(u => u.id === mine.id)!.hp === mine.hp && a.units.find(u => u.id === theirs.id)!.hp === theirs.hp, 'two tanks at a ceasefire side by side: neither fires');
  // At war, they do.
  const w = copy(s);
  setStance(w, 0, 1, 'w', 0);
  const b = tick(w, 60);
  const hurt = (b.units.find(u => u.id === mine.id)?.hp ?? 0) < mine.hp || (b.units.find(u => u.id === theirs.id)?.hp ?? 0) < theirs.hp;
  ok(hurt, 'at war, they fight');
  // Peace drops attacks under way.
  const c = copy(w);
  c.units.find(u => u.id === mine.id)!.order = { type: 'attack', target: theirs.id };
  c.units.find(u => u.id === mine.id)!.engage = theirs.id;
  c.units.find(u => u.id === theirs.id)!.engage = mine.id;
  army(c, 0, 18);
  const peace = processAction(c, { type: 'diplomacy', to: 1, act: 'ceasefire' });
  if (stanceOf(peace, 0, 1) === 'c') {
    const m = peace.units.find(u => u.id === mine.id)!;
    ok(m.order.type === 'idle' && m.engage === 0 && peace.units.find(u => u.id === theirs.id)!.engage === 0, 'a ceasefire signed drops the attacks under way');
  } else ok(false, 'staged ceasefire was declined');
}

function diploActionTests(ok: Ok): void {
  const s = staged('dip-act');
  const refused = (a: Parameters<typeof processAction>[1], why: string) => ok(processAction(s, a) === s, `refused, the same state: ${why}`);
  refused({ type: 'diplomacy', to: 0, act: 'ceasefire' }, 'a proposal to ourselves');
  refused({ type: 'diplomacy', to: 7 as Owner, act: 'ceasefire' }, 'to no power');
  refused({ type: 'diplomacy', to: 1, act: 'war' }, 'war on a power already at war');
  refused({ type: 'diplomacy', to: 1, act: 'pact' }, 'a pact straight from war');
  refused({ type: 'diplomacy', to: 1, act: 'alliance' }, 'an alliance straight from war');
  refused({ type: 'diplomacy', to: 1, act: 'nonsense' as never }, 'not a step');
  refused({ type: 'answer', offer: 12345, accept: true }, 'an answer to no offer');
  const off = createInitialState('o', 'o', { seed: 'o', difficulty: 'normal', createdAt: 0, setup: DEFAULT_SETUP });
  ok(processAction(off, { type: 'diplomacy', to: 1, act: 'ceasefire' }) === off, 'refused in a skirmish: the same state');
  // A strong player: the weak computer power takes the ceasefire.
  const strong = copy(s);
  army(strong, 0, 30);
  const frozen = json(strong);
  const signed = processAction(strong, { type: 'diplomacy', to: 1, act: 'ceasefire' });
  ok(json(strong) === frozen, 'a legal step leaves its input untouched');
  const score = proposalScore(strong, 1, 0, 'c').score;
  ok(stanceOf(signed, 0, 1) === 'c' && stanceOf(signed, 1, 0) === 'c', `facing a far stronger army, the computer takes a ceasefire (score ${score})`);
  ok(endsOf(signed, 0, 1) === signed.tick + TREATY_MINUTES.c * 600, `for ${TREATY_MINUTES.c} minutes`);
  ok(signed.grand!.cool![idx(0, 1)] === signed.tick + PROPOSAL_COOL, 'and the next proposal waits');
  ok(processAction(signed, { type: 'diplomacy', to: 1, act: 'ceasefire' }) === signed, 'renewing at once is refused (too early), the same state');
  // A weak player: the strong power declines, the step is still taken (and logged).
  const weak = copy(s);
  army(weak, 1, 30);
  const declined = processAction(weak, { type: 'diplomacy', to: 1, act: 'ceasefire' });
  ok(declined !== weak && stanceOf(declined, 0, 1) === 'w' && /declines/.test(declined.log[declined.log.length - 1].text), `the stronger power declines: "${declined.log[declined.log.length - 1].text}"`);
  ok(processAction(declined, { type: 'diplomacy', to: 1, act: 'ceasefire' }) === declined, 'and asking again at once is refused');
  // A breach: war through a running treaty.
  const t0 = copy(signed);
  const trust2 = trustOf(t0, 2, 0);
  const broke = processAction(t0, { type: 'diplomacy', to: 1, act: 'war' });
  ok(stanceOf(broke, 0, 1) === 'w', 'war declared through the ceasefire');
  ok(trustOf(broke, 1, 0) === trustOf(t0, 1, 0) - BREACH_VICTIM && trustOf(broke, 2, 0) === trust2 - BREACH_OTHERS, `a breach: the victim's trust falls ${BREACH_VICTIM}, everyone else's ${BREACH_OTHERS}`);
}

function diploBeatTests(ok: Ok): void {
  // A ceasefire runs out: war again, trust up for a treaty kept.
  const s = staged('dip-beat');
  const at = (Math.floor(s.tick / DIPLO_BEAT) + 1) * DIPLO_BEAT;
  setStance(s, 0, 1, 'c', at);
  setStance(s, 0, 2, 'p', at);
  const t1 = trustOf(s, 0, 1);
  const a = tick(s, at - s.tick);
  ok(stanceOf(a, 0, 1) === 'w' && endsOf(a, 0, 1) === 0, 'a ceasefire that runs out is war again');
  ok(stanceOf(a, 0, 2) === 'c', 'a pact that runs out falls back to a ceasefire');
  ok(trustOf(a, 0, 1) >= t1 + TREATY_KEPT - 1, 'trust rises for a treaty kept');
  // Offers: a strong player, a computer power that would rather have peace, an offer arrives and can be answered.
  let o = staged('dip-offer');
  army(o, 0, 36);
  let offer = null as null | { id: number; from: Owner };
  for (let i = 0; i < 12 && !offer; i++) {
    o = tick(o, DIPLO_BEAT);
    offer = o.grand!.offers![0] ?? null;
  }
  ok(offer !== null, `facing a strong player, a computer power offers a treaty (${offer ? `side ${offer.from}` : 'none'})`);
  if (!offer) return;
  ok(answerProblem(o, offer.id) === null, 'the offer can be answered');
  const yes = processAction(o, { type: 'answer', offer: offer.id, accept: true });
  ok(stanceOf(yes, 0, offer.from) !== 'w' && !yes.grand!.offers!.some(x => x.id === offer!.id), 'accepted: the treaty stands and the offer is gone');
  const no = processAction(o, { type: 'answer', offer: offer.id, accept: false });
  ok(stanceOf(no, 0, offer.from) === 'w' && trustOf(no, offer.from, 0) === trustOf(o, offer.from, 0) - 2, 'declined: still at war, a little trust lost');
  ok(processAction(o, { type: 'answer', offer: offer.id, accept: 'yes' as never }) === o, 'an answer that is not yes or no is refused');
}

function diploSaveTests(ok: Ok): void {
  let s = presetBattle('frontier', 'dip-save', true);
  s = tick(s, 600 * 6);
  const back = migrateState(copy(packState(s)));
  ok(back !== null && json(back) === json(migrateState(copy(s))), 'a battle with diplomacy saves and loads exactly');
  const junk = copy(s);
  const chars = junk.grand!.stance!.split('');
  chars[idx(0, 1)] = 'a';
  junk.grand!.stance = chars.join('');
  const fixed = migrateState(junk)!;
  ok(stanceOf(fixed, 0, 1) === 'w' && stanceOf(fixed, 1, 0) === 'w' && trustOf(fixed, 0, 1) === TRUST_START, 'a lopsided table is not trusted: everyone back at war');
  const bad = copy(s);
  bad.grand!.trust![3] = 400;
  ok(migrateState(bad)!.grand!.trust!.every(v => v >= 0 && v <= 100), 'trust out of bounds is not trusted');
}

/** Deep: computer-only battles with diplomacy, checked every minute. */
function diploWholeGames(ok: Ok): void {
  let treaties = 0;
  let wars = 0;
  for (const seed of ['dip-1', 'dip-2', 'dip-3']) {
    let s = presetBattle('frontier', seed, true);
    let sane = true;
    let lastStance = s.grand!.stance!;
    while (s.winner === null && s.tick < 600 * 40) {
      s = tick(s, 600);
      const g = s.grand!;
      const n = s.players.length;
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++) {
          if (g.stance![idx(a as Owner, b as Owner)] !== g.stance![idx(b as Owner, a as Owner)]) sane = false;
          const t = g.trust![idx(a as Owner, b as Owner)];
          if (!Number.isInteger(t) || t < 0 || t > 100) sane = false;
        }
      for (let k = 0; k < g.stance!.length; k++) {
        if (g.stance![k] !== lastStance[k] && g.stance![k] !== 'w') treaties++;
        if (g.stance![k] === 'w' && lastStance[k] !== 'w') wars++;
      }
      lastStance = g.stance!;
    }
    ok(sane, `${seed}: the table symmetric and trust in bounds every minute; ${s.winner === null ? 'unfinished' : `side ${s.winner} won`} at minute ${(s.tick / 600).toFixed(0)}`);
  }
  ok(treaties > 0, `treaties are made (${treaties / 2} changes of stance toward peace)`);
  console.log(`  ${wars / 2} returns to war`);
  const play = (): GameState => tick(presetBattle('frontier', 'dip-replay', true), 600 * 12);
  ok(json(play()) === json(play()), 'a battle with diplomacy replays byte-identically');
  ok(strengthOf(presetBattle('frontier', 'x'), 0) > 0, 'strength counts the opening army and the city');
}

// ---------------------------------------------------------------------------------------------
// Spies: turning a commander (fireline-spies-design.md §10)

/** A frontier war with Heroes on, staged like `staged`: no units, nothing to spend, everyone met. */
function stagedHeroes(seed: string, diplomacy = true): GameState {
  const setup = { ...GRAND_PRESETS.frontier, heroes: true, grand: { ...GRAND_PRESETS.frontier.grand!, diplomacy } };
  const s = copy(createInitialState(`gw-${seed}`, seed, { seed, difficulty: 'normal', createdAt: 0, setup }));
  s.units = [];
  for (const p of s.players.slice(1)) {
    p.credits = 0;
    p.fuel = 0;
    p.alloys = 0;
    p.food = 0;
  }
  if (s.grand?.met) s.grand.met = '1'.repeat(s.grand.met.length);
  return s;
}

/** A Spy hero of side `o`, ready, beside structure `b`. */
function spyBeside(s: GameState, o: Owner, b: Building): number {
  const u = addUnit(s, o, 'spy', b.x - 1.5, b.y + 0.5);
  u.hero = { level: 1, xp: 0, abilityCd: 0 };
  return u.id;
}

function turnTests(ok: Ok): void {
  const s = stagedHeroes('turn-a');
  ok(s.setup!.heroes === true && diplomacyOn(s), 'a Grand War with Heroes on keeps them, and its diplomacy');
  const hq1 = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const hq0 = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  ok(stanceOf(s, 0, 1) === 'w' && turnProblem(s, 0, 1) === null, 'at war and met: their commander can be turned');
  ok(turnProblem(s, 1, 0) !== null, 'the player\'s commander never can: the player decides for themself');
  // Our Spy, ordered at their Command Yard from a little way off, walks in.
  const far = copy(s);
  const id = spyBeside(far, 0, hq1);
  const sp = far.units.find(u => u.id === id)!;
  sp.x -= 6;
  const ordered = processAction(far, { type: 'attack', ids: [id], target: hq1.id });
  ok(ordered !== far, 'the right-click order on their Command Yard is taken');
  let t = ordered;
  for (let i = 0; i < 40 && stanceOf(t, 0, 1) === 'w'; i++) t = processAction(t, { type: 'tick', n: 10 });
  const at = turnedUntilOf(t, 1, 0) - TURN_TICKS;
  ok(at > 0 && isTurned(t, 1, 0), `the Spy got in and turned their commander (at tick ${at})`);
  ok(stanceOf(t, 0, 1) === 'c' && endsOf(t, 0, 1) === at + TREATY_MINUTES.c * 600, 'a ceasefire at once, for its usual term');
  ok(trustOf(t, 1, 0) >= TRUST_START + TURN_TRUST - 1, `their trust in us rose by ${TURN_TRUST} (${trustOf(t, 1, 0)})`);
  ok(trustOf(t, 0, 1) === trustOf(s, 0, 1), 'ours in them is our own affair, unchanged');
  ok(t.log.some(l => /turned the commander of the .*ceasefire with us/.test(l.text)), 'and we are told');
  ok(t.buildings.find(b => b.id === hq1.id)!.bug === 0, 'the Spy left his listening post in their Command Yard');
  ok(!isTurned(t, 2, 0) && turnedUntilOf(t, 0, 1) === 0, 'nobody else is turned, and the turn is one way');
  // While turned: less interest in war on us, and they say why they lean.
  const plain = copy(t);
  plain.grand!.turned = plain.grand!.turned!.map(() => 0);
  ok(Math.abs(warInterest(plain, 1, 0).value - warInterest(t, 1, 0).value - TURN_WAR) < 1e-6, `their interest in war on us is ${TURN_WAR} lower while turned`);
  ok(proposalScore(t, 1, 0, 'p').reasons.includes('Their commander leans your way.'), 'their reasons name it');
  ok(!proposalScore(t, 2, 0, 'p').reasons.includes('Their commander leans your way.'), 'and only theirs');
  // Once in TURN_COOL per pair; the turn ends after TURN_TICKS.
  ok(/Turned too lately/.test(turnProblem(t, 0, 1) ?? ''), 'not turned again so soon');
  const later = copy(t);
  later.tick = at + TURN_TICKS;
  ok(!isTurned(later, 1, 0) && turnProblem(later, 0, 1) !== null, `after ${TURN_TICKS / 600} minutes the turn is over, and a new one still waits`);
  later.tick = at + TURN_COOL;
  ok(turnProblem(later, 0, 1) === null, `and after ${TURN_COOL / 600} it may be tried again`);
  // Exposed: their own Spy finds the listening post in the Command Yard while the turn runs.
  const ex = copy(t);
  const theirs = addUnit(ex, 1, 'spy', hq1.x - 1.5, hq1.y + 0.5);
  theirs.hero = { level: 1, xp: 0, abilityCd: 0 };
  ok(Math.hypot(theirs.x - hq1.x, theirs.y - hq1.y) < SPY_SPOT_RANGE + 3, 'their Spy stands at their Command Yard');
  const before = trustOf(ex, 1, 0);
  const found = processAction(ex, { type: 'tick' });
  ok(found.buildings.find(b => b.id === hq1.id)!.bug === undefined, 'he finds the listening post');
  ok(!isTurned(found, 1, 0), 'the turn is exposed and ends');
  ok(trustOf(found, 1, 0) === Math.max(0, before - TURN_EXPOSED), `their trust in us falls by ${TURN_EXPOSED} (${before} to ${trustOf(found, 1, 0)})`);
  ok(stanceOf(found, 0, 1) === 'c', 'the ceasefire signed stands to its term');
  ok(found.log.some(l => /found our Spy's work in their Command Yard/.test(l.text)), 'and we are told');
  ok(turnProblem(found, 0, 1) !== null, 'and a new turn still waits');
  // A computer Spy in our Command Yard: the old effect only; our stance is ours.
  const back = copy(s);
  const enemySpy = spyBeside(back, 1, hq0);
  const direct = copy(back);
  // Through the simulation's own errand: an attack order, then ticks.
  direct.units.find(u => u.id === enemySpy)!.order = { type: 'attack', target: hq0.id };
  let d = direct;
  for (let i = 0; i < 20 && !d.buildings.find(b => b.id === hq0.id)!.bug && d.buildings.find(b => b.id === hq0.id)!.bug !== 1; i++) d = processAction(d, { type: 'tick', n: 5 });
  ok(d.buildings.find(b => b.id === hq0.id)!.bug === 1, 'their Spy got into our Command Yard');
  ok(stanceOf(d, 0, 1) === 'w' && turnedUntilOf(d, 0, 1) === 0 && d.grand!.turned === undefined, 'and our stance is untouched: nobody turns the player');
  // Without diplomacy: nothing to turn.
  const off = stagedHeroes('turn-off', false);
  ok(turnProblem(off, 0, 1) !== null, 'with diplomacy off, there is no commander to turn');
  // Saves: the table round trips; an unsound one is dropped alone.
  const saved = migrateState(copy(packState(t)));
  ok(saved !== null && json(saved.grand!.turned) === json(t.grand!.turned) && isTurned(saved, 1, 0), 'a turned commander saves and loads');
  const junk = copy(t);
  (junk.grand as { turned: unknown }).turned = [1, 2, 3];
  const fixed = migrateState(junk)!;
  ok(fixed.grand!.turned === undefined && stanceOf(fixed, 0, 1) === 'c', 'a junk table of turns is dropped, the rest of the diplomacy kept');
  const old = copy(s);
  delete old.grand!.turned;
  ok(migrateState(old)!.grand!.turned === undefined && turnProblem(migrateState(old)!, 0, 1) === null, 'a war saved before turning loads with nobody turned');
  // Pure: the same play twice is the same state.
  const play = (): GameState => {
    let x = processAction(copy(far), { type: 'attack', ids: [id], target: hq1.id });
    for (let i = 0; i < 40; i++) x = processAction(x, { type: 'tick', n: 10 });
    return x;
  };
  ok(json(play()) === json(play()), 'turning replays byte-identically');
}

/** Deep: computer wars with Heroes on, where the computer's Spies may turn commanders. */
function turnWholeGames(ok: Ok): void {
  let turns = 0;
  for (const seed of ['turn-1', 'turn-2']) {
    const setup = { ...GRAND_PRESETS.frontier, heroes: true };
    let s = createInitialState(`gw-${seed}`, seed, { seed, difficulty: 'normal', createdAt: 0, autopilot: true, setup });
    let sane = true;
    let spies = 0;
    while (s.winner === null && s.tick < 600 * 40) {
      s = tick(s, 600);
      const g = s.grand!;
      if (g.turned && !g.turned.every(v => Number.isInteger(v) && v >= 0 && v <= s.tick + TURN_TICKS)) sane = false;
      if (g.turned?.[idx(1, 0)] || g.turned?.[idx(2, 0)]) sane = false;
      spies = Math.max(spies, s.units.filter(u => u.kind === 'spy').length);
    }
    const n = (s.grand!.turned ?? []).filter(v => v > 0).length;
    turns += n;
    ok(sane, `${seed}: turns in bounds, never by the player's side under autopilot`);
    ok(json(migrateState(copy(packState(s)))) === json(migrateState(copy(s))), `${seed}: saves and loads exactly`);
    console.log(`  ${seed}: ${spies} Spies at most, ${n} commanders turned; ${s.winner === null ? 'unfinished' : `side ${s.winner} won`} at minute ${(s.tick / 600).toFixed(0)}`);
  }
  console.log(`  ${turns} commanders turned by computer Spies in all`);
}

// ---------------------------------------------------------------------------------------------
// G3: trade convoys

/** Side 0 with a second city founded far from its first (for a home route). */
function twoCities(seed: string): { s: GameState; a: Building; b: Building } | null {
  const s = staged(seed);
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  hq.pop = HOUSING.hq + CITY_FOUNDING_COST + 4;
  const c = { x: hq.x + 1.5, y: hq.y + 1.5 };
  for (let r = 26; r < 60; r += 2)
    for (let k = 0; k < 16; k++) {
      const x = Math.round(c.x + r * [1, 1, 0, -1, -1, -1, 0, 1][k % 8] * (k < 8 ? 1 : 0.7));
      const y = Math.round(c.y + r * [0, 1, 1, 1, 0, -1, -1, -1][k % 8] * (k < 8 ? 1 : 0.7));
      if (x < 3 || y < 3 || x > s.mapW - 4 || y > s.mapH - 4 || foundingProblem(s, 0, x + 0.5, y + 0.5) !== null) continue;
      const u = addUnit(s, 0, 'basetruck', x + 0.5, y + 0.5);
      if (deployProblem(s, 0, u.id) !== null) {
        s.units = s.units.filter(v => v.id !== u.id);
        continue;
      }
      const after = processAction(s, { type: 'deploy', id: u.id });
      const yard = after.buildings.find(b => b.kind === 'fieldyard' && b.owner === 0)!;
      after.players[0].credits = 20000;
      return { s: after, a: after.buildings.find(b => b.id === hq.id)!, b: yard };
    }
  return null;
}


/** Production chains (2026-12-19): a route's cargo of rubber, rations or parts. */
function cargoTests(ok: Ok): void {
  const two = twoCities('cargo-a');
  ok(two !== null, 'staged: side 0 has two cities far apart');
  if (!two) return;
  const { a, b } = two;
  const plain = processAction(two.s, { type: 'route', from: a.id, to: b.id });
  const r0 = routesOf(plain, 0)[0];
  ok(cargoProblem(plain, 0, r0.id, 'parts') === 'Cargo needs production chains' && processAction(plain, { type: 'cargo', id: r0.id, cargo: 'parts' }) === plain, 'without chains no route carries cargo: refused, the same state');
  // The same war with chains on.
  const s = copy(plain);
  s.setup = { ...s.setup!, chains: true };
  for (const p of s.players) Object.assign(p, { rubber: 0, rations: 0, parts: 0 });
  const r = routesOf(s, 0)[0];
  ok(processAction(s, { type: 'cargo', id: 999999, cargo: 'parts' }) === s, 'no such route: refused');
  ok(processAction(s, { type: 'cargo', id: r.id, cargo: 'gold' as never }) === s, 'a cargo that is no good: refused');
  ok(processAction(s, { type: 'cargo', id: r.id, cargo: null }) === s, 'credits only, already: refused');
  const full = tripValue(s, r);
  const c = processAction(s, { type: 'cargo', id: r.id, cargo: 'parts' });
  const rc = routesOf(c, 0)[0];
  ok(rc.cargo === 'parts' && !routesOf(s, 0)[0].cargo, 'set: the route carries parts, its input untouched');
  ok(processAction(c, { type: 'cargo', id: r.id, cargo: 'parts' }) === c, 'parts again: refused');
  const v = tripValue(c, rc);
  const d = Math.round(Math.hypot(endOf(c, rc.from)!.at.x - endOf(c, rc.to)!.at.x, endOf(c, rc.from)!.at.y - endOf(c, rc.to)!.at.y));
  ok(v.credits === Math.round(full.credits * CARGO_CREDIT_SHARE) && v.goods === Math.floor(d / CARGO_TILES.parts) && v.goods > 0, `a trip with parts pays ${v.credits} credits (half of ${full.credits}) and ${v.goods} parts`);
  ok(v.food === full.food, 'and its food as before');
  // Driven: the parts arrive, trip after trip, and credits are paid at the cargo rate.
  let run = c;
  for (let i = 0; i < 160 && routesOf(run, 0)[0].trips < 3; i++) run = tick(run, 50);
  const rr = routesOf(run, 0)[0];
  ok(rr.trips >= 2, `the convoy shuttles: ${rr.trips} trips`);
  ok(rr.paid === rr.trips * v.credits, `conservation: ${rr.paid} credits for ${rr.trips} trips of ${v.credits}`);
  ok((run.players[0].parts ?? 0) >= Math.min(partsStore(run, 0), rr.trips * v.goods) - 1, `the parts arrive (${run.players[0].parts} after ${rr.trips} trips of ${v.goods})`);
  // The store's cap: a full store takes no more, and a store over its cap is never cut.
  const capped = copy(run);
  const cap = partsStore(capped, 0);
  capped.players[0].parts = cap + 50;
  let cr = capped;
  const t0 = routesOf(cr, 0)[0].trips;
  for (let i = 0; i < 160 && routesOf(cr, 0)[0].trips < t0 + 1; i++) cr = tick(cr, 50);
  ok(cr.players[0].parts! >= cap + 50 - 1 && cr.players[0].parts! <= cap + 50, 'a store over its cap gains nothing and loses nothing');
  // Back to credits only.
  const back = processAction(c, { type: 'cargo', id: r.id, cargo: null });
  ok(!('cargo' in routesOf(back, 0)[0]) && tripValue(back, routesOf(back, 0)[0]).credits === full.credits, 'credits only again: the full credits');
  // Saves.
  ok(migrateCargo(copy(c))!.grand!.routes![0].cargo === 'parts', 'a save keeps the cargo');
  const off = copy(c);
  off.setup = { ...off.setup!, chains: false };
  ok(!('cargo' in migrateCargo(off)!.grand!.routes![0]), 'without chains a save drops it');
  const junk = copy(c) as unknown as { grand: { routes: Record<string, unknown>[] } };
  junk.grand.routes[0].cargo = 'gold';
  ok(!('cargo' in migrateCargo(junk as never)!.grand!.routes![0]), 'a junk cargo is dropped');
  // The commander: imports parts while they run short, and goes back to credits once they do not.
  const ai = copy(c);
  doCargoReset(ai);
  ai.players[0].parts = PARTS_LOW;
  ai.tick = Math.ceil(ai.tick / 600) * 600;
  grandTradePlan(ai, 0);
  ok(routesOf(ai, 0)[0].cargo === 'parts', 'the commander, short of parts, has its route carry parts');
  ai.players[0].parts = partsStore(ai, 0);
  ai.players[0].rubber = 500;
  ai.tick += 600;
  grandTradePlan(ai, 0);
  ok(!routesOf(ai, 0)[0].cargo, 'nothing short: back to credits only');
  ai.players[0].rubber = 0;
  ai.tick += 600;
  grandTradePlan(ai, 0);
  ok(routesOf(ai, 0)[0].cargo === 'rubber', 'short of rubber with no Plantation: it imports rubber');
}
const doCargoReset = (s: GameState): void => {
  s.grand = { ...s.grand!, routes: s.grand!.routes!.map(({ cargo: _c, ...r }) => r) };
};

function tradeTests(ok: Ok): void {
  const two = twoCities('trade-a');
  ok(two !== null, 'staged: side 0 has two cities far apart');
  if (!two) return;
  const { s, a, b } = two;
  ok(tradeOn(s) && routeCap(s, 0) === 2, 'trade on; two cities run two routes');
  const refused = (act: Parameters<typeof processAction>[1], why: string) => ok(processAction(s, act) === s, `refused, the same state: ${why}`);
  refused({ type: 'route', from: a.id, to: a.id }, 'a route to the same city');
  refused({ type: 'route', from: 999999, to: b.id }, 'from no city');
  const theirs = s.buildings.find(x => x.owner === 1 && x.kind === 'hq')!;
  ok(routeProblem(s, 0, a.id, theirs.id) === 'Foreign trade needs a trade pact or an alliance', 'to a power at war: refused');
  refused({ type: 'route', from: theirs.id, to: a.id }, 'from a city not ours');
  const poor = copy(s);
  poor.players[0].credits = ROUTE_COST - 1;
  ok(processAction(poor, { type: 'route', from: a.id, to: b.id }) === poor, `without ${ROUTE_COST} credits: refused`);
  const before = json(s);
  const open = processAction(s, { type: 'route', from: a.id, to: b.id });
  ok(json(s) === before, 'opening a route leaves its input untouched');
  const r = routesOf(open, 0)[0];
  ok(!!r && open.players[0].credits === s.players[0].credits - ROUTE_COST, `a route opens for ${ROUTE_COST}`);
  const convoy = open.units.find(u => u.id === r.convoy);
  ok(!!convoy && convoy.kind === 'supplytruck' && convoy.convoy?.route === r.id && convoy.order.type === 'move', 'its convoy sets out at once');
  ok(processAction(open, { type: 'route', from: b.id, to: a.id }) === open, 'the same route the other way: refused');
  // Drive it: paid on arrival, exactly the trip's value, again and again.
  const value = tripValue(open, r);
  ok(value.credits > 0 && value.food > 0, `a trip pays ${value.credits} credits and ${value.food} food`);
  let run = open;
  run.players[0].food = 0;
  let paidSeen = 0;
  for (let i = 0; i < 120 && paidSeen < 3; i++) {
    const credits = run.players[0].credits;
    run = tick(run, 50);
    const rr = routesOf(run, 0)[0];
    paidSeen = rr.trips;
    void credits;
  }
  const rr = routesOf(run, 0)[0];
  ok(rr.trips >= 2, `the convoy shuttles: ${rr.trips} trips in ${((run.tick - open.tick) / 600).toFixed(1)} minutes`);
  ok(rr.paid === rr.trips * value.credits, `conservation: ${rr.paid} paid for ${rr.trips} trips of ${value.credits}`);
  // Raided: the convoy is lost, replaced after a while at a price.
  const raid = copy(run);
  const cv = raid.units.find(u => u.id === rr.convoy)!;
  cv.hp = 0;
  const lost = tick(raid, 10);
  const r2 = routesOf(lost, 0)[0];
  ok(r2.convoy === 0 && r2.wait > lost.tick - 10, 'a convoy lost: the route waits for a new one');
  const credits = lost.players[0].credits;
  const back = tick(lost, 650);
  const r3 = routesOf(back, 0)[0];
  ok(r3.convoy > 0 && back.players[0].credits <= credits - CONVOY_COST + 2000, `a new convoy sets out within a minute, for ${CONVOY_COST}`);
  // An end lost: the route closes and its truck is an ordinary truck again.
  const fall = copy(back);
  fall.buildings = fall.buildings.filter(x => x.id !== b.id);
  const closed = tick(fall, 10);
  ok(routesOf(closed, 0).length === 0 && !closed.units.some(u => u.convoy), 'a city lost: its route closes, the convoy an ordinary truck');
  ok(processAction(back, { type: 'unroute', id: r3.id }) !== back && routesOf(processAction(back, { type: 'unroute', id: r3.id }), 0).length === 0, 'a route can be closed by hand');
  ok(processAction(back, { type: 'unroute', id: 4242 }) === back, 'closing no route: refused');
  // Foreign: with a trade pact, a route to the partner's city pays both.
  const pact = copy(back);
  const chars = pact.grand!.stance!.split('');
  chars[idx(0, 1)] = 'p';
  chars[idx(1, 0)] = 'p';
  const ends = pact.grand!.ends!.slice();
  ends[idx(0, 1)] = ends[idx(1, 0)] = pact.tick + 60000;
  pact.grand = { ...pact.grand!, stance: chars.join(''), ends };
  const far = endOf(pact, theirs.id)!;
  const near = [a, b].sort((x, y) => Math.hypot(x.x - far.at.x, x.y - far.at.y) - Math.hypot(y.x - far.at.x, y.y - far.at.y))[0];
  const why = routeProblem(pact, 0, near.id, theirs.id);
  ok(why === null || why === 'Too far for a convoy' || /routes/.test(why), `with a trade pact, a foreign route may open (${why ?? 'ok'})`);
  if (why === null) {
    const fr = processAction(pact, { type: 'route', from: near.id, to: theirs.id });
    const v = tripValue(fr, routesOf(fr, 0).find(x => x.to === theirs.id)!);
    ok(v.partner > 0 && v.credits > v.partner, `a foreign trip pays ${v.credits}, and the partner ${v.partner}`);
    const war = copy(fr);
    const c2 = war.grand!.stance!.split('');
    c2[idx(0, 1)] = 'w';
    c2[idx(1, 0)] = 'w';
    war.grand = { ...war.grand!, stance: c2.join('') };
    const shut = tick(war, 10);
    ok(!routesOf(shut, 0).some(x => x.to === theirs.id), 'at war again, the foreign route closes');
  }
  ok(TRADE_MIN > 0, 'a route has a least length');
}

function tradeSaveTests(ok: Ok): void {
  const two = twoCities('trade-save');
  if (!two) return ok(false, 'staged two cities');
  const open = tick(processAction(two.s, { type: 'route', from: two.a.id, to: two.b.id }), 300);
  const back = migrateState(copy(packState(open)));
  ok(back !== null && json(back) === json(migrateState(copy(open))), 'a battle with a route and its convoy saves and loads exactly');
  const junk = copy(open);
  junk.grand!.routes![0] = { ...junk.grand!.routes![0], trips: -4 };
  const fixed = migrateState(junk)!;
  ok(fixed.grand!.routes!.length === 0 && !fixed.units.some(u => u.convoy), 'a bad route is dropped, and its convoy freed');
}

/** Deep: computer battles open routes, and convoys pay. */
function tradeWholeGames(ok: Ok): void {
  let routes = 0;
  let trips = 0;
  for (const seed of ['trade-1', 'trade-2']) {
    let s = presetBattle('grand', seed, true);
    let conserved = true;
    while (s.winner === null && s.tick < 600 * 40) {
      s = tick(s, 600);
      for (const r of s.grand!.routes!) if (r.paid !== r.paid || r.paid < 0) conserved = false;
    }
    routes += s.grand!.routes!.length;
    trips += s.grand!.routes!.reduce((n, r) => n + r.trips, 0);
    ok(conserved, `${seed}: routes sound every minute`);
  }
  ok(routes > 0 && trips > 0, `the computer trades: ${routes} routes open at the ends, ${trips} trips made`);
}

// ---------------------------------------------------------------------------------------------
// The 2026-11-29 audit: each finding as a test, so it stays found

function auditTests(ok: Ok): void {
  // Towns on every Frontier map (25 of 300 had none before the relaxed spacing).
  let missing = 0;
  for (let i = 0; i < 60; i++) if (townsOf(presetBattle('frontier', `audit-towns-${i}`)).length !== 3) missing++;
  ok(missing === 0, `60 Frontier maps: every one has its three towns (${missing} short)`);

  // Dominion with alliances that do not chain: 0 with 1, 1 with 2 and 3, sides 2 and 3 at war.
  const d = staged('audit-dom', 'grand');
  d.setup = { ...d.setup!, grand: { ...d.setup!.grand!, dominionMinutes: 1 } };
  setStance(d, 0, 1, 'a', 1e8);
  setStance(d, 1, 2, 'a', 1e8);
  setStance(d, 1, 3, 'a', 1e8);
  d.sites = d.sites!.map((x, k) => (x.kind === 'town' ? { ...x, owner: (k % 2 ? 2 : 3) as Owner, garrison: 0 } : x));
  for (const p of d.players) p.credits = 0;
  const dd = tick(d, 900);
  // Counted by bloc: the player's is itself and its direct ally (2 capitals); side 1's is everyone it is
  // allied with directly (all 12). Side 1 holds the dominion, and the player wins with it as its ally.
  ok(cityCounts(d).byTeam.get(0) === 2 && cityCounts(d).byTeam.get(1) === 12, `blocs counted from direct alliances: the player's 2, its ally's 12 (${cityCounts(d).byTeam.get(0)}, ${cityCounts(d).byTeam.get(1)})`);
  const d1 = tick(d, 20);
  ok(d1.grand?.dominion?.team === 1, `the dominion is credited to the power whose bloc holds it, side 1 (${d1.grand?.dominion?.team}), not to the lowest seat`);
  ok(dd.winner === 0, 'and the player, its direct ally, wins with it');
  // Without the alliance with side 1, the player holding 2 of 12 does not win.
  const solo = copy(d);
  setStance(solo, 0, 1, 'w', 0);
  ok(tick(solo, 900).winner !== 0, 'the same map without the alliance: the player, holding 2 of 12, does not win');

  // A destroyed power's treaties end with it, so a conquest is not blocked by them.
  const c = staged('audit-dead');
  setStance(c, 0, 1, 'a', 1e8);
  setStance(c, 1, 2, 'a', 1e8);
  c.buildings = c.buildings.filter(b => b.owner !== 2);
  const cc = tick(c, 40);
  ok(stanceOf(cc, 1, 2) === 'w', 'a power with no structure left loses its treaties');
  ok(cc.winner === 0, `and with it gone, the player and its ally win by conquest (winner ${cc.winner})`);

  // An offer from a power out of the war cannot be accepted.
  const o = staged('audit-offer');
  o.grand = { ...o.grand!, offers: [{ id: 999999, from: 2, kind: 'a', expires: 1e8 }] };
  o.buildings = o.buildings.filter(b => b.owner !== 2);
  ok(processAction(o, { type: 'answer', offer: 999999, accept: true }) === o, 'an offer from a power out of the war is refused');

  // Allied, the trade pact button says why it is closed.
  const a = staged('audit-pact');
  setStance(a, 0, 1, 'a', 1e8);
  ok(diplomacyProblem(a, 0, 1, 'pact') === 'An alliance already includes trade', `allied, a trade pact is refused with the right reason ("${diplomacyProblem(a, 0, 1, 'pact')}")`);

  // A city is not sold.
  const sl = staged('audit-sell');
  const hq = sl.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  ok(processAction(sl, { type: 'sell', id: hq.id } as never) === sl, 'a city cannot be sold');

  // A city is never founded inside another power's borders.
  const f = staged('audit-found');
  const theirs = f.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const grid = territoryGrid(f);
  let inside: { x: number; y: number } | null = null;
  for (let r = 23; r < 40 && !inside; r++)
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const x = theirs.x + 1 + dx * r;
      const y = theirs.y + 1 + dy * r;
      if (x > 2 && y > 2 && x < f.mapW - 3 && y < f.mapH - 3 && grid[x + y * f.mapW] === 1) inside = { x, y };
    }
  if (!inside) {
    // Widen its borders with a Watchtower at the edge of its claim.
    addBuilding(f, 1, 'watchtower', theirs.x + 12, theirs.y);
    const g2 = territoryGrid(f);
    for (let r = 23; r < 30 && !inside; r++) if (g2[theirs.x + 1 + r + (theirs.y + 1) * f.mapW] === 1) inside = { x: theirs.x + 1 + r, y: theirs.y + 1 };
  }
  ok(inside === null || foundingProblem(f, 0, inside.x + 0.5, inside.y + 0.5) === "Inside another power's borders" || /Too close/.test(foundingProblem(f, 0, inside.x + 0.5, inside.y + 0.5) ?? ''), 'a city is never founded inside another power\'s borders');

  // Level at the time limit: said once.
  const l = staged('audit-level', 'grand');
  l.setup = { ...l.setup!, grand: { ...l.setup!.grand!, timeLimit: 1, dominionShare: 100 } };
  const ll = tick(l, 700);
  ok(ll.winner === null && ll.log.filter(x => /level on cities and on people/.test(x.text)).length === 1, 'level at the time limit: said once, and the war goes on');
}

function contactTests(ok: Ok): void {
  const s = presetBattle('frontier', 'contact');
  ok(!hasMet(s, 0, 1) && !hasMet(s, 1, 2), 'at the start nobody has met anybody');
  ok(processAction(s, { type: 'diplomacy', to: 1, act: 'ceasefire' }) === s && /Not met/.test(diplomacyProblem(s, 0, 1, 'ceasefire') ?? ''), 'a ceasefire with a power not met is refused, and says why');
  // Bring a rifleman near side 1's yard: on the next beat they have met.
  const m = copy(s);
  const theirs = m.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  addUnit(m, 0, 'rifleman', theirs.x + 8.5, theirs.y + 1.5);
  const met = tick(m, DIPLO_BEAT);
  ok(hasMet(met, 0, 1) && hasMet(met, 1, 0) && !hasMet(met, 0, 2), 'a soldier near their yard: first contact with that power, and only that one');
  ok(met.log.some(x => /First contact with the Ashen Combine/.test(x.text)), 'the news says so');
  // A war saved before first contact: everyone counts as met.
  const old = copy(s);
  delete old.grand!.met;
  ok(hasMet(migrateState(old)!, 0, 1), 'a war saved before first contact treats every power as met');
}


/** A legal spot for this structure near the player's capital, or null. */
function spotFor(s: GameState, kind: BuildingKind, skip = 0): { x: number; y: number } | null {
  const hq = citiesOf(s, 0)[0];
  let n = 0;
  for (let r = 3; r < 16; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = hq.x + dx;
        const y = hq.y + dy;
        if (x < 0 || y < 0) continue;
        if (placementProblem(s, 0, kind, x, y) === null && n++ === skip) return { x, y };
      }
  return null;
}

/** The player with this structure ready to place (its materials prepared at the Command Yard). */
function ready(s: GameState, kind: BuildingKind): GameState {
  const c = copy(s);
  c.players[0].queues.building = [{ kind, progress: 1e6 }];
  return c;
}

function constructionTests(ok: Ok): void {
  for (const p of GRAND_PRESET_ORDER) ok(GRAND_PRESETS[p].grand!.construction === true, `${p}: workers build every structure`);
  ok(normaliseGrand({ ...GRAND_PRESETS.frontier.grand!, construction: undefined } as never, 3)?.construction === false, 'a Grand War saved before construction keeps placing structures whole');

  const s = staged('build');
  ok(constructionOn(s), 'construction is on in a staged Frontier war');
  ok(CONSTRUCTION_PREP_SHARE > 0 && CONSTRUCTION_PREP_SHARE < 1, 'the Command Yard prepares a share of the work');
  const full = BUILDINGS.refinery.buildTicks;
  ok(buildTicksFor(s, 0, 'refinery') === prepTicks(full) && prepTicks(full) < full, `the Command Yard's time is cut to its share (${buildTicksFor(s, 0, 'refinery')} of ${full})`);
  ok(buildTicksFor(s, 0, 'rifleman') > 0 && buildTicksFor(s, 0, 'rifleman') === buildTicksFor({ ...s, setup: { ...s.setup!, grand: { ...s.setup!.grand!, construction: false } } }, 0, 'rifleman'), 'units train in their usual time');

  // Laying a site.
  const a = ready(s, 'power');
  const at = spotFor(a, 'power')!;
  ok(at !== null, 'a spot for a Generator near the capital');
  const credits = a.players[0].credits;
  const built = a.players[0].stats.built;
  const b = processAction(a, { type: 'place', kind: 'power', x: at.x, y: at.y });
  const site = b.grand?.builds?.[0];
  ok(b !== a && b.grand?.builds?.length === 1, 'placing lays one building site');
  ok(site?.kind === 'power' && site.owner === 0 && site.work === 0 && site.need === siteWork(BUILDINGS.power.buildTicks), 'the site needs the rest of the build time, for a standard crew');
  ok(!b.buildings.some(x => x.owner === 0 && x.kind === 'power' && x.x === at.x && x.y === at.y), 'no structure stands yet');
  ok(b.players[0].queues.building.length === 0 && b.players[0].credits === credits && b.players[0].stats.built === built, 'the queue moves on; nothing more is charged; nothing is counted built yet');
  ok(occupancy(b)[at.y * b.mapW + at.x] === site!.id, 'the site holds its ground');
  ok(placementProblem(ready(b, 'power'), 0, 'power', at.x, at.y) !== null, 'nothing else may be placed on it');
  ok(countBuildings(b, 0, 'power') === countBuildings(a, 0, 'power') + 1, "the site counts in the computer's plans (countBuildings)");
  ok(!hasBuilding(b, 0, 'power') || a.buildings.some(x => x.owner === 0 && x.kind === 'power'), 'a site unlocks nothing');
  ok(b.log.some(l => l.text.includes('building site laid')), 'the news says a site is laid');

  // Workers: free ones, oldest site first, up to the most a site takes.
  const free = buildersOf(b, 0);
  ok(free >= CITY_BUILDERS, `the capital's builders and free workers (${free}; ${freeWorkers(b, 0)} free)`);
  const b1 = tick(b, 10);
  const s1 = b1.grand!.builds![0] ?? { crew: -1, work: -1 };
  ok(s1.crew === Math.min(SITE_MAX_CREW, free), `the site takes up to ${SITE_MAX_CREW} workers (${s1.crew} of ${free})`);
  ok(s1.work === s1.crew * 10, `each worker does a tick's work a tick (${s1.work} in 10 ticks)`);
  const two = ready(b, 'power');
  const at2 = spotFor(two, 'power')!;
  const c = processAction(two, { type: 'place', kind: 'power', x: at2.x, y: at2.y });
  ok(c.grand!.builds!.length === 2, 'a second site');
  const c1 = tick(c, 10);
  const [first, second] = c1.grand!.builds!;
  ok(first.crew === Math.min(SITE_MAX_CREW, free) && second.crew === Math.min(SITE_MAX_CREW, Math.max(0, free - first.crew)), `the oldest site is crewed first (${first.crew}, ${second.crew} of ${free})`);
  const none = copy(c);
  // Structures that need crews until every housed worker crews one.
  for (let k = 0; k < 40 && freeWorkers(none, 0) > 0; k++) {
    const at3 = spotFor(none, 'foundry', 0) ?? spotFor(none, 'barracks', 0);
    if (!at3) break;
    addBuilding(none, 0, spotFor(none, 'foundry', 0) ? 'foundry' : 'barracks', at3.x, at3.y);
  }
  const n1 = tick(none, 10);
  const nb = CITY_BUILDERS * citiesOf(none, 0).length;
  ok(freeWorkers(none, 0) <= 0 && buildersOf(none, 0) === nb, `an emptied capital has no free workers, only its ${nb} builders (${freeWorkers(none, 0)} free)`);
  ok(n1.grand!.builds!.reduce((n, x) => n + x.crew, 0) === Math.min(nb, 2 * SITE_MAX_CREW) && n1.grand!.builds![0].crew === Math.min(SITE_MAX_CREW, nb), `and they still build: the deadlock guard (${n1.grand!.builds!.map(x => x.crew)})`);

  // An enemy close by stops the work.
  const threat = copy(b);
  addUnit(threat, 1, 'rifleman', at.x + 1.5, at.y + 3.5);
  threat.grand!.stance = threat.grand!.stance.replace(/./g, (ch, k) => ch);
  const t1 = tick(threat, 10);
  const ts = t1.grand?.builds?.find(x => x.id === site!.id);
  ok(!isEnemy(threat, 0, 1) || (ts !== undefined && ts.crew === 0 && ts.work === 0), 'an enemy beside the site sends its workers to cover');

  // Finishing.
  const nearly = copy(b);
  nearly.grand!.builds![0].work = nearly.grand!.builds![0].need - 1;
  const done = tick(nearly, CONSTRUCTION_TICKS * 2);
  ok(!done.grand!.builds!.length, 'the finished site is gone');
  const gen = done.buildings.find(x => x.owner === 0 && x.kind === 'power' && x.x === at.x && x.y === at.y);
  ok(gen !== undefined, 'and the structure stands where it was laid');
  ok(done.players[0].stats.built === built + 1, 'counted built once, on completion');
  ok(done.log.some(l => l.text === 'Generator is built.'), 'the news says it is built');
  // A Refinery's hauler comes with the finished structure, not with the site.
  const r = ready(s, 'refinery');
  let rat = null as { x: number; y: number } | null;
  for (let k = 0; k < 200 && !rat; k++) rat = spotFor(r, 'refinery', k);
  if (rat) {
    const haulers = (x: GameState) => x.units.filter(u => u.owner === 0 && u.kind === 'hauler').length;
    const r1 = processAction(r, { type: 'place', kind: 'refinery', x: rat.x, y: rat.y });
    ok(haulers(r1) === haulers(r), 'a Refinery site sends out no hauler');
    r1.grand!.builds![0].work = r1.grand!.builds![0].need;
    const r2 = tick(r1, CONSTRUCTION_TICKS);
    ok(r2.buildings.some(x => x.kind === 'refinery' && x.owner === 0 && x.x === rat!.x) && haulers(r2) === haulers(r) + 1, 'the finished Refinery does');
  } else ok(false, 'a spot for a Refinery near the capital');

  // Calling a site off: everything paid comes back; a bad id changes nothing.
  const paid = b.grand!.builds![0].credits;
  ok(paid > 0, `the site records what was paid (${paid})`);
  const off = processAction(b, { type: 'cancelSite', id: site!.id });
  ok(off !== b && !off.grand!.builds!.length && off.players[0].credits === b.players[0].credits + paid, 'calling it off refunds the price in full');
  ok(processAction(b, { type: 'cancelSite', id: 99999 }) === b, 'calling off a site that is not there is refused (the same state)');
  const theirs = copy(b);
  theirs.grand!.builds![0].owner = 1;
  ok(processAction(theirs, { type: 'cancelSite', id: site!.id }) === theirs, "nor may the player call off another power's site");

  // Districts: a site holds its place in its city.
  const capital = citiesOf(b, 0)[0];
  ok(districtsOf(b, capital).length === districtsOf(a, capital).length, 'a site is not a standing district');

  // Without construction: placed whole, as before.
  const old = copy(a);
  old.setup = { ...old.setup!, grand: { ...old.setup!.grand!, construction: false } };
  const o1 = processAction(old, { type: 'place', kind: 'power', x: at.x, y: at.y });
  ok(o1.buildings.some(x => x.kind === 'power' && x.x === at.x && x.y === at.y) && !o1.grand?.builds?.length, 'without construction a structure is placed whole');

  // Saves: sites survive a save; junk is dropped; a war without construction has none.
  const m = migrateState(copy(c))!;
  ok(json(m.grand!.builds) === json(c.grand!.builds), 'sites survive a save');
  const junk = copy(c);
  (junk.grand!.builds as unknown[]).push({ id: 'x' }, null, { ...junk.grand!.builds![0] }, { ...junk.grand!.builds![0], id: 77777, kind: 'nonsense' }, { ...junk.grand!.builds![0], id: 77778, work: 1e9 });
  ok(json(migrateState(junk)!.grand!.builds) === json(c.grand!.builds), 'junk sites are dropped, duplicates too');
  const offSave = copy(c);
  offSave.setup = { ...offSave.setup!, grand: { ...offSave.setup!.grand!, construction: false } };
  ok(migrateState(offSave)!.grand!.builds === undefined, 'a war without construction keeps no sites');
  ok(json(migrateState(packState(copy(c)) as never)?.grand?.builds) === json(c.grand!.builds), 'sites survive a packed save');
}

/** Whole computer wars with construction: every power builds, and no site is left forever. */
function constructionWholeGames(ok: Ok): void {
  for (const seed of ['cw-1', 'cw-2']) {
    const s0 = presetBattle('frontier', seed, true);
    const start = s0.buildings.length;
    let s = s0;
    let longest = 0;
    const firstSeen = new Map<number, number>();
    for (let m = 0; m < 20 && s.winner === null; m++) {
      s = tick(s, 600);
      for (const b of s.grand?.builds ?? []) {
        if (!firstSeen.has(b.id)) firstSeen.set(b.id, s.tick);
        longest = Math.max(longest, s.tick - firstSeen.get(b.id)!);
      }
    }
    ok(s.buildings.length > start + 8, `${seed}: the powers build (${start} structures to ${s.buildings.length} in 20 minutes)`);
    for (const o of [1, 2] as Owner[]) ok(s.players[o].stats.built >= 4, `${seed}: computer ${o} finishes structures (${s.players[o].stats.built})`);
    ok(longest < 600 * 8, `${seed}: no site stands unfinished for 8 minutes (longest ${Math.round(longest / 600)} min)`);
    const kinds = new Map<string, number>();
    for (const b of s.grand?.builds ?? []) kinds.set(`${b.owner}:${b.kind}`, (kinds.get(`${b.owner}:${b.kind}`) ?? 0) + 1);
    // Watchtowers to make room are capped at four, sites included (ROOM_TOWERS, ai.ts): cw-1 lays three
    // at minute 19 once Armour Command (round 11) changes how its battle goes, all inside that cap.
    ok([...kinds.entries()].every(([k, n]) => n <= 2 || k.endsWith('wall') || k.endsWith('quarters') || (k.endsWith('watchtower') && n <= 4)), `${seed}: the computer lays no pile of the same site (${json([...kinds.entries()])})`);
  }
}

// ---- heroes:D5. Renown (renown.ts) --------------------------------------------------------------------

/** Every computer commander switched off: these sections test the rules, not the commander. */
function quiet(fn: (ok: Ok) => void): (ok: Ok) => void {
  return ok => {
    for (const o of [1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
    try {
      fn(ok);
    } finally {
      for (const o of [1, 2, 3] as Owner[]) setAutopilotAi(null, o);
    }
  };
}

/** A Frontier war with Generals on (and Heroes), units gone, every power met. */
function renownWar(seed: string): GameState {
  const setup = { ...GRAND_PRESETS.frontier, generals: true, heroes: true };
  const s = copy(createInitialState(`gr-${seed}`, seed, { seed, difficulty: 'normal', createdAt: 0, setup }));
  s.units = [];
  if (s.grand?.met) s.grand.met = '1'.repeat(s.grand.met.length);
  return s;
}

function renownTests(ok: Ok): void {
  const plain = createInitialState('gr-plain', 'p', { seed: 'gr-plain', createdAt: 0, setup: GRAND_PRESETS.frontier });
  ok(plain.grand!.renown === undefined && !renownOn(plain), 'a Grand War from its preset (Generals off) keeps no renown');
  const s = renownWar('start');
  ok(json(s.grand!.renown) === json(s.players.map(() => 0)) && renownOn(s), 'with Generals on, every power starts at nothing');
  const sk = createInitialState('gr-sk', 'sk', { seed: 'gr-sk', createdAt: 0, setup: { map: 'plains', tech: 'advanced', generals: true } });
  ok(sk.grand === undefined, 'a skirmish keeps none');
  // Earned, and the fear line crossed both ways.
  const a = copy(s);
  gainRenown(a, 1, RENOWN_FEAR - 1);
  ok(renownOf(a, 1) === RENOWN_FEAR - 1 && !feared(a, 1) && !a.log.some(l => /They fear/.test(l.text)), 'just short of the line: not feared');
  gainRenown(a, 1, 1);
  ok(feared(a, 1) && a.log.some(l => l.text === `They fear the General of the ${SIDE_NAMES[1]}: the ${SIDE_NAMES[1]}'s renown has reached ${RENOWN_FEAR}.`), `at ${RENOWN_FEAR}: "They fear the General of the ${SIDE_NAMES[1]}", told to every power`);
  gainRenown(a, 1, -RENOWN_ASSASSIN);
  ok(!feared(a, 1) && a.log.some(l => /is feared no longer/.test(l.text)), 'falling back under it: feared no longer');
  gainRenown(a, 2, 999);
  ok(renownOf(a, 2) === RENOWN_MAX, `never above ${RENOWN_MAX}`);
  gainRenown(a, 2, -999);
  ok(renownOf(a, 2) === 0, 'never below nothing');
  const doc = copy(s);
  doc.players[1].general = 'kade';
  ok(generalName(doc, 1) === 'General Kade' && generalName(s, 1) === `the General of the ${SIDE_NAMES[1]}`, 'its name: the doctrine General, else the General of the power');
  // What earns it.
  const c = copy(s);
  const enemyHq = c.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const shed = addBuilding(c, 1, 'power', enemyHq.x + 5, enemyHq.y);
  creditRenown(c, 0, 1, undefined, { building: shed });
  ok(renownOf(c, 0) === RENOWN_STRUCTURE, `an enemy structure: ${RENOWN_STRUCTURE}`);
  creditRenown(c, 0, 1, undefined, { building: enemyHq });
  ok(renownOf(c, 0) === RENOWN_STRUCTURE + RENOWN_CITY, `a city's yard: ${RENOWN_CITY}`);
  const gen = addUnit(c, 1, 'general', enemyHq.x - 3, enemyHq.y);
  const tank = addUnit(c, 0, 'tank', enemyHq.x - 5, enemyHq.y);
  creditRenown(c, 0, 1, tank, { unit: gen });
  ok(renownOf(c, 0) === RENOWN_STRUCTURE + RENOWN_CITY + RENOWN_GENERAL, `an enemy General killed: ${RENOWN_GENERAL}`);
  const spy = addUnit(c, 2, 'spy', enemyHq.x - 4, enemyHq.y);
  gainRenown(c, 2, 20);
  creditRenown(c, 2, 1, spy, { unit: gen });
  ok(renownOf(c, 2) === 20 - RENOWN_ASSASSIN, `a Spy's assassination costs ${RENOWN_ASSASSIN} and earns nothing`);
  const rifle = addUnit(c, 1, 'rifleman', enemyHq.x - 6, enemyHq.y);
  const before = renownOf(c, 0);
  creditRenown(c, 0, 1, tank, { unit: rifle });
  ok(renownOf(c, 0) === before, 'a plain soldier earns nothing');
  // Taken prisoner.
  const pr = copy(s);
  const hq0 = pr.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const g1 = addUnit(pr, 1, 'general', hq0.x - 3, hq0.y);
  ok(takePrisoner(pr, g1, 0) && renownOf(pr, 0) === RENOWN_GENERAL, `an enemy General taken prisoner: ${RENOWN_GENERAL}`);
  // A town taken.
  const tw = copy(s);
  const town = townsOf(tw).find(x => x.owner === null)!;
  const site = tw.sites!.find(x => x.id === town.id)!;
  site.garrison = 0;
  site.capture = { by: 0, progress: (SITE_CAPTURE_TICKS - 1) / SITE_CAPTURE_TICKS };
  const tc = townCentre(town);
  addUnit(tw, 0, 'rifleman', site.x - 0.5, tc.y);
  const taken = tick(tw, 50);
  ok(townsOf(taken).find(x => x.id === town.id)!.owner === 0 && renownOf(taken, 0) >= RENOWN_CITY, `a town taken: ${RENOWN_CITY} (${renownOf(taken, 0)})`);
  // Feared: the weaker power wants war less and takes terms sooner, and says why.
  const f = copy(s);
  for (let i = 0; i < 8; i++) addUnit(f, 1, 'tank', enemyHq.x - 4, enemyHq.y + i);
  const plainF = copy(f);
  f.grand!.renown = f.grand!.renown!.map((v, i) => (i === 1 ? RENOWN_FEAR : v));
  ok(strengthOf(f, 2) < strengthOf(f, 1) && fears(f, 2, 1) && !fears(f, 1, 2), 'the weaker power fears the renowned one, not the other way');
  ok(Math.abs(warInterest(plainF, 2, 1).value - warInterest(f, 2, 1).value - RENOWN_FEAR_WAR) < 1e-6, `its interest in war on it is ${RENOWN_FEAR_WAR} lower`);
  const ps = proposalScore(f, 2, 1, 'c');
  ok(ps.score - proposalScore(plainF, 2, 1, 'c').score >= RENOWN_FEAR_TERMS - 1e-6, `a ceasefire scores at least ${RENOWN_FEAR_TERMS} higher (its lower war interest adds more)`);
  ok(ps.reasons.includes(`They fear the General of the ${SIDE_NAMES[1]}.`), 'and the reason says: "They fear the General of the ..."');
  ok(!proposalScore(f, 2, 1, 'a').reasons.some(r => /They fear/.test(r)), 'not for an alliance');
  const strong = copy(f);
  for (let i = 0; i < 20; i++) addUnit(strong, 2, 'tank', 5 + i * 0.3, 5);
  ok(!fears(strong, 2, 1), 'a stronger power fears nobody');
  // The computer's Spy keeps its name clean while its fear hangs on the knife.
  const k = copy(s);
  const kg = addUnit(k, 0, 'general', hq0.x - 3, hq0.y);
  const ks = addUnit(k, 1, 'spy', hq0.x - 6, hq0.y);
  ks.hero = { level: 1, xp: 0, abilityCd: 0 };
  ok(preyFor(k, 1, ks)?.id === kg.id, 'an unfeared power\'s Spy hunts the General');
  k.grand!.renown = k.grand!.renown!.map((v, i) => (i === 1 ? RENOWN_FEAR + 2 : v));
  ok(preyFor(k, 1, ks) === null, 'feared, and the knife would cost it its fear: it leaves him be');
  k.grand!.renown = k.grand!.renown!.map((v, i) => (i === 1 ? RENOWN_FEAR + RENOWN_ASSASSIN : v));
  ok(preyFor(k, 1, ks)?.id === kg.id, 'with renown to spare it goes ahead');
}

function renownSaves(ok: Ok): void {
  const s = renownWar('save');
  s.grand!.renown = s.players.map((_, i) => i * 7);
  const m = migrateState(copy(s))!;
  ok(json(m.grand!.renown) === json(s.grand!.renown), 'a save keeps every power\'s renown');
  const junk = copy(s);
  (junk.grand as unknown as Record<string, unknown>).renown = [1, 'a', 3];
  ok(migrateState(junk)!.grand!.renown === undefined, 'a junk table is dropped');
  const over = copy(s);
  over.grand!.renown = s.players.map(() => RENOWN_MAX + 1);
  ok(migrateState(over)!.grand!.renown === undefined, `one above ${RENOWN_MAX} too`);
  const off = copy(s);
  off.setup = { ...off.setup!, generals: false };
  ok(migrateState(off)!.grand!.renown === undefined, 'without Generals, dropped');
  const older = copy(s);
  delete older.grand!.renown;
  const om = migrateState(older)!;
  ok(om.grand!.renown === undefined && !renownOn(om), 'a war saved before renown loads without it');
  ok(tick(om, 200).grand!.renown === undefined, 'and never gains it');
}

/**
 * A Grand War with Generals on, fingerprinted before round two (drive-general.ts R2 prints). Begun
 * without renown, as every war before D5 was, it must play exactly as it did.
 */
const OLDER_WAR_PRINT = '5622c4d8';

function renownWars(ok: Ok): void {
  const mk = (): GameState => createInitialState('gf-grandgen', 'gf-grandgen', { seed: 'gf-grandgen', createdAt: 0, autopilot: true, setup: { ...GRAND_PRESETS.frontier, generals: true, heroes: true, swiftAir: false } } as never); // aircraft at the speed the print was recorded at
  const older = (): GameState => {
    const s = mk();
    delete s.grand!.renown;
    return s;
  };
  const got = playPrint(older, 9000);
  ok(got === OLDER_WAR_PRINT, `a Generals war begun without renown plays exactly as before (${got})`);
  // With renown: earned in a whole war, replayed byte-identically and through a save.
  let w = mk();
  let most = 0;
  for (let t = 0; t < 9000 && w.winner === null; t += 50) {
    w = processAction(w, { type: 'tick', n: 50 });
    most = Math.max(most, ...(w.grand!.renown ?? [0]));
  }
  ok(most > 0, `renown is earned in a whole computer war (best ${most}; ${json(w.grand!.renown)})`);
  const play = (n: number, saveAt = -1) => {
    let x = mk();
    for (let done = 0; done < n; done += 500) {
      if (done === saveAt) x = migrateState(copy(x))!;
      x = tick(x, 500);
    }
    return x;
  };
  // Compared as saves: a loaded war's grand block keeps migrateGrand's key order, a live one the order its keys arrived in.
  const a = migrateState(copy(play(4000)))!;
  ok(json(a) === json(migrateState(copy(play(4000, 2000)))!), 'a war with renown replays byte-identically through a save');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Grand War G0: tables', rowsTests],
  ['Grand War G0: saves as tables', saveTests],
  ['Grand War G0: a long battle saved', longSaveTests],
  ['Grand War G1: presets', presetTests],
  ['Grand War G1: the start', startTests],
  ['Grand War G1: cities', cityTests],
  ['Grand War G1: founding', foundingTests],
  ['Grand War G1: towns', townTests],
  ['Grand War G1: dominion and the time limit', dominionTests],
  ['Grand War G1: saves', grandSaveTests],
  ['Grand War G1: whole computer battles', wholeGames],
  ['Grand War G2: the start', diploStartTests],
  ['Grand War G2: peace and war in battle', diploRulesTests],
  ['Grand War G2: actions', diploActionTests],
  ['Grand War G2: the beat and offers', diploBeatTests],
  ['Grand War G2: saves', diploSaveTests],
  ['Grand War G2: whole computer battles', diploWholeGames],
  ['Grand War G3: routes and convoys', tradeTests],
  ['Grand War G3: cargo with production chains', cargoTests],
  ['Grand War G3: saves', tradeSaveTests],
  ['Grand War G3: whole computer battles', tradeWholeGames],
  ['Grand War audit: the findings of 2026-11-29', auditTests],
  ['Grand War G2: first contact', contactTests],
  ['Grand War: construction by workers', constructionTests],
  ['Grand War: construction, whole computer battles', constructionWholeGames],
  ['Grand War: Spies turn a commander', turnTests],
  ['Grand War: Spies, whole computer battles', turnWholeGames],
  ['Grand War renown: earned, feared and named', quiet(renownTests)],
  ['Grand War renown: saves', quiet(renownSaves)],
  ['Grand War renown: older wars unchanged, and whole wars', renownWars],
];
