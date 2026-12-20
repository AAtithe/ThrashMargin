/**
 * Production chains (2026-12-18, setup.chains; src/sim/chains.ts, fireline-chains-and-hemisphere-design.md).
 * Its sections run inside scripts/drive.ts and count in its totals.
 */
import { createHash } from 'node:crypto';
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { createMissionState } from '../src/sim/mission';
import { missionContext, newCampaign } from '../src/campaign/progression';
import { MISSIONS } from '../src/campaign/missions';
import {
  ALLOY_VALUE,
  ASSEMBLY_ALLOYS,
  ASSEMBLY_PARTS,
  ASSEMBLY_RUBBER,
  ASSEMBLY_TICKS,
  BUILD_MENU,
  DEFAULT_SETUP,
  GRAND_PRESETS,
  INDUSTRY_ALLOY_SHARE,
  KITCHEN_FOOD,
  KITCHEN_FUEL,
  KITCHEN_RATIONS,
  KITCHEN_TICKS,
  LEGACY_SETUP,
  PARTS_LOW,
  GRAND_CHAIN_COST,
  BUILDINGS,
  PLANTATION_HOLD,
  SUPPLY_FLOW_GOODS,
  SUPPLY_TICKS,
  TRUCK_RUBBER,
  REPAIR_PARTS_SHARE,
  REPAIR_WEAR_SCALE,
  PARTS_SHARE,
  PARTS_STORE_BASE,
  PARTS_STORE_PER_PLANT,
  PARTS_VALUE,
  PLANTATION_TICKS,
  RUBBER_STORE_BASE,
  RUBBER_STORE_PER_SOURCE,
  START_PARTS,
  START_RATIONS,
  START_RUBBER,
  SYNTH_FUEL,
  SYNTH_TICKS,
  UNITS,
  type Owner,
  type SkirmishSetup,
  type UnitKind,
} from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, fullCostFor, maxHpOf, migrateState, normaliseSetup, techAllowed } from '../src/sim/state';
import { CHAIN_BUILDINGS, chainsOn, chainsStep, partsAdvice, partsStore, partsWarnStep, payRepairParts, plantationBeat, rubberStore } from '../src/sim/chains';
import { menderStep } from '../src/sim/engineering';
import { cutOff, isProducer, supplied, supplyStep } from '../src/sim/supply';
import { chainWorking } from '../src/sim/chains';

import { creditsPart } from '../src/sim/industry';
import { doSell, goodsFor } from '../src/sim/commands';
import { citiesFullProblem, isDistrict } from '../src/sim/cities';
import { CHAIN_BUILDINGS as CHAIN_KINDS } from '../src/sim/chains';
import { INFANTRY_UPKEEP, UPKEEP_TICKS, upkeepStep } from '../src/sim/upkeep';
import type { GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const ALL: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', industry: true, supply: true, territory: true, production: true, chains: true, credits: 20000 };
const PROD: Partial<SkirmishSetup> = { ...ALL, chains: false };
const fresh = (setup: Partial<SkirmishSetup> = ALL, seed = 'chains'): GameState => createInitialState(seed, seed, { seed, createdAt: 0, setup });
const NONE = new Set<number>();
const NO_LOW = [false, false, false, false];
const LOW = [true, true, true, true];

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

function arena(seed = 'chains', setup: Partial<SkirmishSetup> = ALL) {
  const s = fresh(setup, seed);
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const dir = hq.x < s.mapW / 2 ? 1 : -1;
  return { s, hq, dir, at: (dx: number, dy = 0) => ({ x: Math.floor(hq.x + 1.5 + dir * dx), y: Math.floor(hq.y + 1.5 + dy) }) };
}

/** Runs chainsStep for n ticks. */
function run(s: GameState, n: number, low: ArrayLike<boolean> = NO_LOW, idle: ReadonlySet<number> = NONE, cut: ReadonlySet<number> = NONE): void {
  for (let i = 0; i < n; i++) {
    s.tick++;
    chainsStep(s, low, idle, cut);
  }
}

function setup(ok: Ok): void {
  ok(DEFAULT_SETUP.chains === false && LEGACY_SETUP.chains === false, 'both presets state production chains: off');
  ok(Object.values(GRAND_PRESETS).every(p => p.chains === false), 'every Grand War preset states production chains: off');
  ok(normaliseSetup({}).chains === false, 'a setup saved before it reads as off');
  ok(BUILD_MENU.slice(-4).join() === 'plantation,synthrubber,kitchen,assembly', 'the four close the Structures list, so nothing already listed moves');
  ok(normaliseSetup({ industry: true, supply: true, territory: true, production: true, chains: true }).chains === true, 'with advanced production, chains: true is kept');
  ok(normaliseSetup({ industry: true, supply: true, territory: true, chains: true }).chains === false, 'without advanced production it is off whatever the setup says');
  const prod = fresh(PROD);
  ok(!chainsOn(prod) && CHAIN_BUILDINGS.every(k => !techAllowed(prod, 0, k)), 'production alone: no Plantation, Synthetic Plant, Kitchen or Assembly Plant');
  ok(prod.players.every(p => !('rubber' in p) && !('rations' in p) && !('parts' in p)), 'production alone: no rubber, rations or parts held');
  const on = fresh();
  ok(chainsOn(on) && CHAIN_BUILDINGS.every(k => techAllowed(on, 0, k) && techAllowed(on, 1, k)), 'on: all four, for every side');
  ok(on.players.every(p => p.rubber === START_RUBBER && p.rations === START_RATIONS && p.parts === START_PARTS), 'on: every side starts with the opening rubber, rations and parts');
  const c = newCampaign('T');
  const ms = createMissionState(MISSIONS[0], missionContext(c, MISSIONS[0], 'chains', 0));
  ms.setup = { ...normaliseSetup({}), industry: true, supply: true, territory: true, production: true, chains: true };
  ok(!chainsOn(ms) && !techAllowed(ms, 0, 'assembly'), 'never in a mission, even with the flag forced on');
}

function rubber(ok: Ok): void {
  const { s, at } = arena();
  const p = s.players[0];
  const f = at(-6, 4);
  const plant = addBuilding(s, 0, 'plantation', f.x, f.y);
  p.rubber = 0;
  run(s, PLANTATION_TICKS * 10);
  ok(plantationBeat(s, 0) === PLANTATION_TICKS && p.rubber === 10, `a Plantation taps a rubber every ${PLANTATION_TICKS} ticks (${p.rubber} in ${PLANTATION_TICKS * 10})`);
  p.rubber = 0;
  run(s, PLANTATION_TICKS * 10, LOW);
  ok(p.rubber === 10, 'it needs no power: short of power it taps as fast');
  p.rubber = 0;
  run(s, PLANTATION_TICKS * 4, NO_LOW, new Set([plant.id]));
  ok(p.rubber === 0, 'a Plantation without its crew taps nothing');
  ok(rubberStore(s, 0) === RUBBER_STORE_BASE + RUBBER_STORE_PER_SOURCE, 'the rubber store grows by one source');
  p.rubber = rubberStore(s, 0);
  run(s, PLANTATION_TICKS * 3);
  ok(p.rubber === rubberStore(s, 0), 'a full store takes no more');
  // The Synthetic Rubber Plant: fuel into rubber.
  s.buildings = s.buildings.filter(b => b.id !== plant.id);
  const g = at(-6, -4);
  addBuilding(s, 0, 'synthrubber', g.x, g.y);
  p.rubber = 0;
  p.fuel = 10 * SYNTH_FUEL;
  run(s, SYNTH_TICKS * 10);
  ok(p.rubber === 10 && p.fuel === 0, `a Synthetic Plant makes a rubber from ${SYNTH_FUEL} fuel every ${SYNTH_TICKS} ticks (${p.rubber} rubber, ${p.fuel} fuel left)`);
  run(s, SYNTH_TICKS * 3);
  ok(p.rubber === 10, 'without fuel it makes nothing');
  p.fuel = 100;
  run(s, SYNTH_TICKS * 4, LOW);
  ok(p.rubber === 12, 'short of power it runs at half speed');
}

function kitchenAndRations(ok: Ok): void {
  const { s, at } = arena('kitchen', { ...ALL, upkeep: true });
  const p = s.players[0];
  const k = at(-6, 4);
  addBuilding(s, 0, 'kitchen', k.x, k.y);
  p.food = 2 * KITCHEN_FOOD;
  p.fuel = 50;
  p.rations = 0;
  run(s, KITCHEN_TICKS * 2);
  ok(p.rations === 2 * KITCHEN_RATIONS && p.food === 0 && p.fuel === 50 - 2 * KITCHEN_FUEL, `two cycles: ${2 * KITCHEN_RATIONS} rations for ${2 * KITCHEN_FOOD} food and ${2 * KITCHEN_FUEL} fuel`);
  run(s, KITCHEN_TICKS * 2);
  ok(p.rations === 2 * KITCHEN_RATIONS, 'without food it cooks nothing');
  ok(KITCHEN_RATIONS > KITCHEN_FOOD, 'a Kitchen gives more rations than the food it takes');
  // Upkeep: rations first, then food, one for one.
  s.units = s.units.filter(u => u.owner !== 0 || UNITS[u.kind].category !== 'infantry');
  for (let i = 0; i < 5; i++) addUnit(s, 0, 'rifleman', 10.5 + i, 10.5);
  const due = 5 * INFANTRY_UPKEEP;
  p.rations = due - 3;
  p.food = 50;
  s.tick = UPKEEP_TICKS * 3;
  upkeepStep(s, () => {});
  ok(p.rations === 0 && p.food === 47 && !p.upkeepShort, `upkeep of ${due}: ${due - 3} rations then 3 food, and the army is fed`);
  p.rations = 100;
  p.food = 0;
  s.tick = UPKEEP_TICKS * 4;
  upkeepStep(s, () => {});
  ok(p.rations === 100 - due && p.food === 0 && !p.upkeepShort, 'with rations in store and no food the army is still fed');
  // Without chains the old sums exactly: rations are never read.
  const off = arena('kitchen', { ...PROD, upkeep: true }).s;
  off.units = off.units.filter(u => u.owner !== 0 || UNITS[u.kind].category !== 'infantry');
  for (let i = 0; i < 5; i++) addUnit(off, 0, 'rifleman', 10.5 + i, 10.5);
  off.players[0].food = 50;
  (off.players[0] as { rations?: number }).rations = 100;
  off.tick = UPKEEP_TICKS * 3;
  upkeepStep(off, () => {});
  ok(off.players[0].food === 50 - due && off.players[0].rations === 100, 'without chains, upkeep takes food and leaves rations alone');
}

function parts(ok: Ok): void {
  const { s, at } = arena('assembly');
  const p = s.players[0];
  const a = at(-6, 4);
  const plant = addBuilding(s, 0, 'assembly', a.x, a.y);
  p.alloys = 2 * ASSEMBLY_ALLOYS;
  p.rubber = 2 * ASSEMBLY_RUBBER;
  p.parts = 0;
  run(s, ASSEMBLY_TICKS * 2);
  ok(p.parts === 2 * ASSEMBLY_PARTS && p.alloys === 0 && p.rubber === 0, `two cycles: ${2 * ASSEMBLY_PARTS} parts for ${2 * ASSEMBLY_ALLOYS} alloys and ${2 * ASSEMBLY_RUBBER} rubber`);
  p.alloys = 100;
  run(s, ASSEMBLY_TICKS * 2);
  ok(p.parts === 2 * ASSEMBLY_PARTS && p.alloys === 100, 'without rubber it makes nothing: both chains must run');
  p.rubber = 100;
  p.parts = partsStore(s, 0) - ASSEMBLY_PARTS + 1;
  const before = p.parts;
  run(s, ASSEMBLY_TICKS * 2);
  ok(p.parts === before && partsStore(s, 0) === PARTS_STORE_BASE + PARTS_STORE_PER_PLANT, 'no cycle that would overflow the store');
  p.parts = 0;
  run(s, ASSEMBLY_TICKS * 2, NO_LOW, new Set([plant.id]));
  ok(p.parts === 0, 'an Assembly Plant without its crew makes nothing');
}

function prices(ok: Ok): void {
  const on = fresh();
  const off = fresh(PROD);
  const kinds = (Object.keys(UNITS) as UnitKind[]).filter(k => techAllowed(on, 0, k));
  let same = 0;
  let paid = 0;
  for (const k of kinds) {
    const g1 = goodsFor(on, 0, k);
    const g0 = goodsFor(off, 0, k);
    const full = fullCostFor(on, 0, k);
    // The whole price is the same: credits part unchanged, parts taken out of alloys.
    const v1 = creditsPart(on, k, full) + g1.alloys * ALLOY_VALUE + (g1.parts ?? 0) * PARTS_VALUE;
    const v0 = creditsPart(off, k, full) + g0.alloys * ALLOY_VALUE;
    if (Math.abs(v1 - v0) <= ALLOY_VALUE + PARTS_VALUE && g1.fuel === g0.fuel && (g1.food ?? 0) === (g0.food ?? 0)) same++;
    if ((g1.parts ?? 0) > 0) paid++;
    if (g0.alloys > 0 && !g1.parts) ok(false, `${k} pays alloys but no parts with chains on`);
    if (!g0.alloys && g1.parts) ok(false, `${k} pays parts without paying alloys`);
  }
  ok(same === kinds.length, `every kind's whole price is the same with chains on, within rounding (${same} of ${kinds.length})`);
  ok(paid > 10, `vehicles, ships and aircraft pay in parts (${paid} kinds)`);
  const tank = goodsFor(on, 0, 'tank');
  const full = fullCostFor(on, 0, 'tank');
  ok(tank.parts === Math.round((full * PARTS_SHARE) / PARTS_VALUE) && tank.alloys === Math.round((full * (INDUSTRY_ALLOY_SHARE - PARTS_SHARE)) / ALLOY_VALUE), `a tank: ${tank.parts} parts and ${tank.alloys} alloys`);
  ok(!goodsFor(on, 0, 'rifleman').parts && !goodsFor(on, 0, 'hauler').parts, 'soldiers and the Ore Hauler need no parts');
}

const queueing = quiet((ok: Ok): void => {
  const { s, at } = arena('queue');
  const f = at(5, 4);
  addBuilding(s, 0, 'factory', f.x, f.y);
  const p = s.players[0];
  const need = goodsFor(s, 0, 'tank').parts!;
  p.alloys = 500;
  p.parts = need - 1;
  ok(processAction(s, { type: 'queue', category: 'vehicle', kind: 'tank' }) === s, 'short of parts: no tank, the same state back');
  p.parts = need + 5;
  const q = processAction(s, { type: 'queue', category: 'vehicle', kind: 'tank' });
  ok(q !== s && q.players[0].parts === 5 && q.players[0].queues.vehicle.some(i => i.kind === 'tank' && i.parts === need), 'queued: the parts are paid and recorded on the item');
  const back = processAction(q, { type: 'cancel', category: 'vehicle', kind: 'tank' });
  ok(back.players[0].parts === need + 5, 'cancelled: the parts come back');
  const saved = migrateState(copy(q))!;
  ok(saved.players[0].queues.vehicle.find(i => i.kind === 'tank')?.parts === need, 'a save keeps the parts on the queue item');
  const off = copy(q);
  off.setup = { ...off.setup!, chains: false };
  const m = migrateState(off)!;
  ok(!m.players[0].queues.vehicle.some(i => 'parts' in i) && !('parts' in m.players[0]) && !('rubber' in m.players[0]), 'without chains a save drops parts, rubber and rations');
});

function battles(ok: Ok): void {
  const seeds = ['chain-a', 'chain-b', 'chain-c', 'chain-d'];
  let rubbered = 0;
  let assembled = 0;
  let standing = 0;
  let vehicles = 0;
  let sane = 0;
  for (const [i, seed] of seeds.entries()) {
    let s = createInitialState(seed, seed, {
      seed,
      createdAt: 0,
      autopilot: true,
      difficulty: i % 2 ? 'hard' : 'normal',
      setup: { tech: 'advanced', industry: true, supply: true, territory: true, production: true, upkeep: i >= 2, chains: true, map: i % 2 ? 'classic' : 'plains' },
    });
    s.autopilotDifficulty = 'normal';
    const built = new Set<string>();
    let fine = true;
    let parted = false;
    while (s.winner === null && s.tick < 24000) {
      s = processAction(s, { type: 'tick', n: 50 });
      if (!parted && s.units.some(u => UNITS[u.kind].category === 'vehicle' && goodsFor(s, u.owner, u.kind).parts)) parted = true;
      for (const b of s.buildings) if (CHAIN_BUILDINGS.includes(b.kind)) built.add(`${b.owner}:${b.kind}`);
      for (const p of s.players) for (const v of [p.rubber, p.rations, p.parts]) if (!Number.isFinite(v) || (v as number) < 0) fine = false;
      for (const p of s.players) if ((p.rubber ?? 0) > rubberStore(s, p.owner) + 1000 || (p.parts ?? 0) > partsStore(s, p.owner) + 1000) fine = false;
    }
    for (const o of [0, 1] as Owner[]) {
      // A side still standing at the end (the winner, or both in an undecided battle) built the whole
      // chain. A side beaten early may fall before it: the chain comes after the Refineries (ai.ts).
      if (s.winner === null || s.winner === o) {
        standing++;
        if (built.has(`${o}:plantation`) || built.has(`${o}:synthrubber`)) rubbered++;
        if (built.has(`${o}:assembly`)) assembled++;
      }
    }
    if (parted) vehicles++;
    if (fine) sane++;
  }
  ok(rubbered === standing, `every commander still standing at the end got rubber (${rubbered} of ${standing})`);
  ok(assembled === standing, `every commander still standing at the end built an Assembly Plant (${assembled} of ${standing})`);
  ok(vehicles === seeds.length, `vehicles paid in parts are built in every battle (${vehicles} of ${seeds.length})`);
  ok(sane === seeds.length, `rubber, rations and parts stay whole and in bounds all battle (${sane} of ${seeds.length})`);
}

function saves(ok: Ok): void {
  const play = (setup: Partial<SkirmishSetup>, saveAt = -1) => {
    let s = createInitialState('cc', 'cc', { seed: 'cc', createdAt: 0, autopilot: true, setup: { tech: 'advanced', map: 'classic', ...setup } });
    for (let i = 0; i < 120; i++) {
      s = processAction(s, { type: 'tick', n: 50 });
      if (i === saveAt) s = migrateState(JSON.parse(JSON.stringify(s)))!;
    }
    return s;
  };
  const C: Partial<SkirmishSetup> = { industry: true, supply: true, territory: true, production: true, upkeep: true, chains: true };
  const a = play(C);
  ok(hash(a) === hash(play(C)) && hash(a) === hash(play(C, 60)), 'a battle with production chains replays byte-identically, and through a save mid-battle');
  // Off is exactly the battle before chains existed: the flag absent and the flag false play the same.
  const P: Partial<SkirmishSetup> = { industry: true, supply: true, territory: true, production: true, upkeep: true };
  const absent = play(P);
  const falsy = play({ ...P, chains: false });
  ok(hash(absent) === hash(falsy), 'chains: false plays exactly as a setup without the flag');
  ok(hash(absent) !== hash(a), 'and chains on plays differently');
  const junk = copy(a) as unknown as { players: Record<string, unknown>[] };
  junk.players[0].rubber = 'lots';
  junk.players[1].parts = -3;
  junk.players[0].rations = 7.6;
  const m = migrateState(junk)!;
  ok(m.players[0].rubber === 0 && m.players[1].parts === 0 && m.players[0].rations === 7, 'junk rubber, rations and parts load as whole numbers of at least nought');
}


function partsWarning(ok: Ok): void {
  const { s, at } = arena('warn');
  const p = s.players[0];
  const said: { text: string; tone: string }[] = [];
  const say = (_s: GameState, text: string, tone: string) => said.push({ text, tone });
  const check = () => {
    s.tick = Math.ceil((s.tick + 1) / 10) * 10;
    partsWarnStep(s, say);
  };
  ok(partsAdvice(s, 0) === null, 'with the opening parts, no warning');
  check();
  ok(said.length === 0, 'and nothing said');
  // No Assembly Plant, no Foundry: build both.
  s.buildings = s.buildings.filter(b => b.owner !== 0 || !['foundry', 'assembly'].includes(b.kind));
  p.parts = PARTS_LOW - 1;
  ok(/Build a Foundry, then an Assembly Plant/.test(partsAdvice(s, 0) ?? ''), 'no Foundry: build a Foundry, then an Assembly Plant');
  check();
  ok(said.length === 1 && said[0].tone === 'bad' && said[0].text === partsAdvice(s, 0) && p.partsShort === true, 'the player hears it once, as bad news');
  check();
  check();
  ok(said.length === 1, 'and not again while still short');
  const f = at(6, -2);
  addBuilding(s, 0, 'foundry', f.x, f.y);
  ok(/Build an Assembly Plant\.$/.test(partsAdvice(s, 0) ?? ''), 'a Foundry standing: build an Assembly Plant');
  const a = at(-4, 2);
  const plant = addBuilding(s, 0, 'assembly', a.x, a.y);
  p.rubber = 0;
  p.alloys = 100;
  ok(/no rubber: build a Rubber Plantation, or a Synthetic Rubber Plant/.test(partsAdvice(s, 0) ?? ''), 'a plant without rubber: build a Plantation or a Synthetic Plant');
  const g = at(-4, -4);
  addBuilding(s, 0, 'plantation', g.x, g.y);
  ok(/Rubber is coming in too slowly/.test(partsAdvice(s, 0) ?? ''), 'a Plantation standing but rubber still short: more rubber');
  p.rubber = 100;
  p.alloys = 0;
  ok(/no alloys: build a Foundry/.test(partsAdvice(s, 0) ?? ''), 'rubber but no alloys: a Foundry');
  p.alloys = 100;
  ok(/cannot keep up: build a second one/.test(partsAdvice(s, 0) ?? ''), 'everything in store but parts still short: a second plant');
  // Without its crew the plant is the problem, whatever is in store.
  s.buildings = s.buildings.filter(b => b.owner !== 0 || !['hq', 'quarters', 'fieldyard'].includes(b.kind) || b.id === plant.id);
  ok(/no crew: build Quarters/.test(partsAdvice(s, 0) ?? ''), 'a plant without its crew: build Quarters');
  // Back above twice the warning level: the all-clear, once.
  p.parts = PARTS_LOW;
  check();
  ok(said.length === 1 && p.partsShort === true, 'at the warning level itself, still short: no all-clear yet');
  p.parts = PARTS_LOW * 2;
  check();
  ok(said.length === 2 && said[1].tone === 'good' && !('partsShort' in p), 'back to twice the warning level: the all-clear, once');
  check();
  ok(said.length === 2, 'and nothing more');
  // The computer's sides are never warned; a battle without chains never is.
  s.players[1].parts = 0;
  check();
  ok(said.length === 2 && !s.players[1].partsShort, 'side 1 short of parts: nothing said, nothing stored');
  const off = fresh(PROD, 'warn');
  off.players[0].parts = 0;
  off.tick = 10;
  partsWarnStep(off, say);
  ok(said.length === 2 && partsAdvice(off, 0) === null, 'without chains: no warning');
  // Saves keep the flag with chains on, and drop it (and junk) otherwise.
  p.parts = 0;
  p.partsShort = true;
  ok(migrateState(copy(s))!.players[0].partsShort === true, 'a save keeps the warning given');
  const junk = copy(s) as unknown as { players: Record<string, unknown>[] };
  junk.players[0].partsShort = 'yes';
  ok(!('partsShort' in migrateState(junk)!.players[0]), 'a junk flag is dropped');
}


const repairs = quiet((ok: Ok): void => {
  // The rule itself: a full repair costs REPAIR_PARTS_SHARE of the vehicle's parts price, in whole parts.
  const { s, at } = arena('repair');
  const p = s.players[0];
  const tank = addUnit(s, 0, 'tank', 10.5, 10.5);
  const max = maxHpOf(tank);
  const price = (UNITS.tank.cost * PARTS_SHARE) / PARTS_VALUE;
  p.parts = 100;
  delete p.repairWear;
  let mended = 0;
  while (mended < max) {
    const step = Math.min(7, max - mended);
    if (!payRepairParts(s, tank, step, max)) ok(false, 'a mend refused with parts in store');
    mended += step;
  }
  const spent = 100 - p.parts;
  const owed = (p.repairWear ?? 0) / REPAIR_WEAR_SCALE;
  ok(Math.abs(spent + owed - price * REPAIR_PARTS_SHARE) < 0.05, `a full repair of a tank costs ${price * REPAIR_PARTS_SHARE} parts (${spent} taken, ${owed.toFixed(2)} building up)`);
  ok(Number.isInteger(p.parts) && (p.repairWear ?? 0) < REPAIR_WEAR_SCALE, 'parts stay whole; the part in progress stays under one');
  p.parts = 0;
  const before = JSON.stringify(p);
  ok(!payRepairParts(s, tank, 7, max) && JSON.stringify(p) === before, 'no part in store: no mend, and nothing taken');
  const hauler = addUnit(s, 0, 'hauler', 12.5, 10.5);
  ok(payRepairParts(s, hauler, 50, maxHpOf(hauler)) && p.parts === 0, 'the Ore Hauler, paid in credits alone, mends free even with no parts');
  const off = fresh(PROD, 'repair');
  const ot = addUnit(off, 0, 'tank', 10.5, 10.5);
  ok(payRepairParts(off, ot, 7, maxHpOf(ot)) && !('parts' in off.players[0]), 'without chains every mend is free, as before');

  // The Repair Bay in a running battle: mends with parts, stops without, and takes no credits then.
  const bay = at(4, 4);
  const b = addBuilding(s, 0, 'repairbay', bay.x, bay.y);
  const v = addUnit(s, 0, 'tank', b.x + 1, b.y + 2.6);
  s.units = s.units.filter(u => u.owner !== 1);
  v.hp = Math.round(maxHpOf(v) / 2);
  p.parts = 50;
  p.credits = 10000;
  let t = processAction(s, { type: 'tick', n: 100 });
  const tv = t.units.find(u => u.id === v.id)!;
  const paid = (50 - t.players[0].parts!) * REPAIR_WEAR_SCALE + (t.players[0].repairWear ?? 0);
  ok(tv.hp > v.hp && paid > 0, `the Repair Bay mends and charges parts (${v.hp} to ${Math.round(tv.hp)} health, ${(paid / REPAIR_WEAR_SCALE).toFixed(2)} parts)`);
  const dry = copy(s);
  dry.players[0].parts = 0;
  const credits = dry.players[0].credits;
  t = processAction(dry, { type: 'tick', n: 100 });
  const dv = t.units.find(u => u.id === v.id)!;
  ok(dv.hp === v.hp, 'with no parts the Repair Bay mends nothing');
  ok(t.players[0].credits >= credits, 'and takes no credits for it');

  // The Repair Truck: the mobile mend, paid the same way.
  const r = fresh(ALL, 'truck');
  const truck = addUnit(r, 0, 'repairtruck', 20.5, 20.5);
  const hurt = addUnit(r, 0, 'tank', 21.5, 20.5);
  hurt.hp = Math.round(maxHpOf(hurt) / 2);
  truck.stance = 'hold';
  r.players[0].parts = 30;
  const h0 = hurt.hp;
  for (let i = 0; i < 400; i++) {
    r.tick++;
    menderStep(r, truck);
  }
  ok(hurt.hp > h0 && r.players[0].parts! < 30, `the Repair Truck mends in the field and takes parts (${h0} to ${Math.round(hurt.hp)}, ${30 - r.players[0].parts!} parts)`);
  r.players[0].parts = 0;
  hurt.hp = h0;
  for (let i = 0; i < 400; i++) {
    r.tick++;
    menderStep(r, truck);
  }
  ok(hurt.hp === h0, 'with no parts the Repair Truck mends nothing');

  // Saves keep the part in progress with chains on, bounded and whole; junk is dropped.
  s.players[0].repairWear = 640;
  ok(migrateState(copy(s))!.players[0].repairWear === 640, 'a save keeps the part in progress');
  const junk = copy(s) as unknown as { players: Record<string, unknown>[] };
  junk.players[0].repairWear = 'lots';
  ok(!('repairWear' in migrateState(junk)!.players[0]), 'junk is dropped');
  junk.players[0].repairWear = 1e9;
  ok(migrateState(junk)!.players[0].repairWear! < 2 * REPAIR_WEAR_SCALE, 'and an absurd one is bounded');
});


const supplyLines = quiet((ok: Ok): void => {
  const { s, at } = arena('supply');
  const p = s.players[0];
  ok(CHAIN_BUILDINGS.every(isProducer), 'the four are producers: they need supply to deliver');
  const near = (kind: (typeof CHAIN_BUILDINGS)[number], dy: number) => {
    const c = at(-4, dy);
    return addBuilding(s, 0, kind, c.x, c.y);
  };
  const far = (kind: (typeof CHAIN_BUILDINGS)[number], dy: number) => {
    const c = at(26, dy);
    return addBuilding(s, 0, kind, c.x, c.y);
  };
  const home = near('plantation', 2);
  const out = far('plantation', 0);
  ok(supplied(s, home) && !supplied(s, out), 'a Plantation by the yard is supplied; one far out is cut off');
  const cut = new Set(cutOff(s, 0).map(b => b.id));
  ok(cut.has(out.id) && !cut.has(home.id), 'cutOff lists the far one only');
  p.rubber = 0;
  run(s, PLANTATION_TICKS * 10, NO_LOW, NONE, cut);
  ok(p.rubber === 10 && out.held === 10, `cut off, a Plantation taps into its own store (${out.held} held), the supplied one into the side's (${p.rubber})`);
  run(s, PLANTATION_TICKS * (PLANTATION_HOLD + 10), NO_LOW, NONE, cut);
  ok(out.held === PLANTATION_HOLD, `and stops when its store is full (${PLANTATION_HOLD})`);
  ok(!chainWorking(s, out), 'full and cut off, it shows as idle');
  // The three that work on the side's goods stop while cut off.
  const sr = far('synthrubber', -6);
  const k = far('kitchen', 6);
  const a = far('assembly', 10);
  const cut2 = new Set(cutOff(s, 0).map(b => b.id));
  ok([sr, k, a].every(b => cut2.has(b.id)), 'the far Synthetic Plant, Kitchen and Assembly Plant are cut off');
  s.buildings = s.buildings.filter(b => b.id !== home.id);
  Object.assign(p, { rubber: 50, fuel: 100, food: 50, alloys: 100, rations: 0, parts: 0 });
  const before = JSON.stringify([p.rubber, p.fuel, p.food, p.alloys, p.rations, p.parts]);
  run(s, 600, NO_LOW, NONE, cut2);
  ok(JSON.stringify([p.rubber, p.fuel, p.food, p.alloys, p.rations, p.parts]) === before, 'cut off, they make nothing and take nothing');
  ok(![sr, k, a].some(b => chainWorking(s, b)), 'and show as idle');
  run(s, 600, NO_LOW, NONE, NONE);
  ok((p.parts ?? 0) > 0 && (p.rations ?? 0) > 0, 'linked again, they work');
  // Linked again, the held rubber flows home at the supply rate.
  const d = at(18, 0);
  addBuilding(s, 0, 'depot', d.x, d.y);
  const d2 = at(8, 0);
  addBuilding(s, 0, 'depot', d2.x, d2.y);
  ok(supplied(s, out), 'Depots link the far Plantation to the yard');
  p.rubber = 0;
  s.tick = Math.ceil(s.tick / SUPPLY_TICKS) * SUPPLY_TICKS;
  supplyStep(s);
  ok(p.rubber === SUPPLY_FLOW_GOODS && out.held === PLANTATION_HOLD - SUPPLY_FLOW_GOODS, `its held rubber flows home, ${SUPPLY_FLOW_GOODS} at a time`);
  // A save keeps a Plantation's held rubber with chains on.
  ok(migrateState(copy(s))!.buildings.find(b => b.id === out.id)!.held === out.held, 'a save keeps the rubber held on site');

  // The Supply Truck fetches stranded rubber.
  const t = arena('truckrub');
  const tp = t.at(26, 0);
  const plant = addBuilding(t.s, 0, 'plantation', tp.x, tp.y);
  ok(!supplied(t.s, plant), 'a far Plantation, cut off');
  plant.held = TRUCK_RUBBER;
  const t0 = t.at(4, 4);
  const tr = addUnit(t.s, 0, 'supplytruck', t0.x + 0.5, t0.y + 0.5);
  t.s.players[0].rubber = 0;
  let x = t.s;
  let loaded = false;
  for (let i = 0; i < 600 && (x.players[0].rubber ?? 0) < TRUCK_RUBBER; i++) {
    x = processAction(x, { type: 'tick', n: 10 });
    const u = x.units.find(v => v.id === tr.id);
    if (u?.truck?.rubber) {
      loaded = true;
      if (i % 50 === 0) ok(migrateState(copy(x))!.units.find(v => v.id === tr.id)!.truck!.rubber === u.truck.rubber, 'a save keeps the rubber aboard');
    }
  }
  ok(loaded, 'an idle Supply Truck drives to the cut-off Plantation and loads its rubber');
  ok((x.players[0].rubber ?? 0) >= TRUCK_RUBBER, `and brings it home (${x.players[0].rubber} rubber)`);
  ok((x.buildings.find(b => b.id === plant.id)!.held ?? 0) < TRUCK_RUBBER, 'the Plantation holds only what it has tapped since');

  // What the player is told.
  const w = arena('cutadvice');
  const wp = w.s.players[0];
  const fa = w.at(26, 0);
  addBuilding(w.s, 0, 'assembly', fa.x, fa.y);
  wp.parts = 0;
  ok(/Assembly Plant is cut off from your yards: build a Depot/.test(partsAdvice(w.s, 0) ?? ''), 'a cut-off Assembly Plant: build a Depot');
  const na = w.at(-4, 2);
  addBuilding(w.s, 0, 'assembly', na.x, na.y);
  const fp = w.at(26, 8);
  addBuilding(w.s, 0, 'plantation', fp.x, fp.y);
  wp.rubber = 0;
  ok(/rubber is cut off from your yards/.test(partsAdvice(w.s, 0) ?? ''), 'rubber only from a cut-off Plantation: link it or send a truck');

  // Without chains a save drops a Plantation's held rubber (it cannot stand there anyway) and a truck's rubber.
  const off = copy(x);
  off.setup = { ...off.setup!, chains: false };
  const m = migrateState(off)!;
  ok(m.units.every(u => !u.truck?.rubber), 'without chains a truck carries no rubber in a save');
});


function grandPrices(ok: Ok): void {
  const grand = createInitialState('gp', 'gp', { seed: 'gp', createdAt: 0, setup: { ...GRAND_PRESETS.frontier, chains: true } });
  const plain = createInitialState('gp', 'gp', { seed: 'gp', createdAt: 0, setup: GRAND_PRESETS.frontier });
  const skirmish = fresh(ALL, 'gp');
  ok(chainsOn(grand) && !!grand.setup?.grand, 'a Grand War with chains on');
  for (const k of CHAIN_BUILDINGS) {
    const full = fullCostFor(skirmish, 0, k);
    ok(full === BUILDINGS[k].cost, `${k}: full price in a skirmish (${full})`);
    ok(fullCostFor(grand, 0, k) === Math.round(BUILDINGS[k].cost * GRAND_CHAIN_COST), `${k}: ${Math.round(GRAND_CHAIN_COST * 100)}% of its price in a Grand War (${fullCostFor(grand, 0, k)})`);
  }
  const others = ['refinery', 'foundry', 'farm', 'factory', 'tank', 'rifleman'] as const;
  ok(others.every(k => fullCostFor(grand, 0, k) === fullCostFor(plain, 0, k)), 'every other kind costs what it does in a Grand War without chains');
  // Sold: half of what it cost, not half of the catalogue price.
  const hq = grand.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const a = addBuilding(grand, 0, 'assembly', hq.x + 5, hq.y + 5);
  const before = grand.players[0].credits;
  doSell(grand, 0, a.id);
  const refund = grand.players[0].credits - before;
  ok(refund === Math.floor((BUILDINGS.assembly.cost * GRAND_CHAIN_COST * 0.5) / 10) * 10, `a sold Assembly Plant returns half its Grand War price (${refund}), so buying and selling never pays`);
  // They take no city district slot: a city full of districts still takes them.
  ok(CHAIN_KINDS.every(k => !isDistrict(k)) && isDistrict('factory') && isDistrict('refinery'), 'the chain structures are no districts; War Factories and Refineries still are');
  const full = createInitialState('gp2', 'gp2', { seed: 'gp2', createdAt: 0, setup: { ...GRAND_PRESETS.frontier, chains: true } });
  const yard = full.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  for (let i = 0; i < 20; i++) addBuilding(full, 0, 'refinery', yard.x - 8 + (i % 5) * 4, yard.y + 6 + Math.floor(i / 5) * 4);
  ok(citiesFullProblem(full, 0, 'factory') !== null, 'with the city full, a War Factory is refused');
  ok(CHAIN_KINDS.every(k => citiesFullProblem(full, 0, k) === null), 'and every chain structure is still allowed')
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Chains: the setup', setup],
  ['Chains: rubber, tapped and synthetic', rubber],
  ['Chains: the Kitchen, rations and upkeep', kitchenAndRations],
  ['Chains: the Assembly Plant and parts', parts],
  ['Chains: prices in parts', prices],
  ['Chains: the out-of-parts warning', partsWarning],
  ['Chains: repairs paid in parts', repairs],
  ['Chains: supply lines', supplyLines],
  ['Chains: cheaper in a Grand War', grandPrices],
  ['Chains: queueing, refunds and saves', queueing],
  ['Chains: whole computer battles', battles],
  ['Chains: replays and saves', saves],
];
