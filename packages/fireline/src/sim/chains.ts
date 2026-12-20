/**
 * Production chains (2026-12-18, `setup.chains` with advanced production;
 * fireline-chains-and-hemisphere-design.md). Pure, like the rest of src/sim/: no clock, no dice;
 * every structure works on the tick count, offset by its id.
 *
 * - Rubber. A Rubber Plantation taps a rubber every PLANTATION_TICKS, slower in the lean season (it
 *   follows the Farms' beat, seasons.ts). A Synthetic Rubber Plant turns SYNTH_FUEL fuel into one
 *   rubber instead: the answer for a side short of land, paid in fuel that upkeep also wants.
 * - Rations. A Field Kitchen cooks KITCHEN_FOOD food and KITCHEN_FUEL fuel into KITCHEN_RATIONS
 *   rations. Soldiers' upkeep is paid in rations first and food after (upkeep.ts), one for one, so a
 *   Kitchen stretches food by half again; lose it and the army is back on raw food, never starved by
 *   the setting alone.
 * - Parts. An Assembly Plant makes parts from alloys and rubber: the first structure that needs two
 *   chains running at once. Vehicles, ships and aircraft are paid PARTS_SHARE of their price in parts,
 *   taken out of the alloy share, so the whole price is the same (industry.ts goodsPart).
 *
 * A structure without its crew (territory.ts) does nothing, as everywhere. Off (absent), every reader
 * here returns what it did before, so every older battle replays unchanged.
 */
import { eraBeat, eraMul } from './eras';
import { productionOn } from './production';
import {
  ASSEMBLY_ALLOYS,
  ASSEMBLY_PARTS,
  ASSEMBLY_RUBBER,
  ASSEMBLY_TICKS,
  FARM_TICKS,
  KITCHEN_FOOD,
  KITCHEN_FUEL,
  KITCHEN_RATIONS,
  KITCHEN_TICKS,
  PARTS_STORE_BASE,
  PARTS_STORE_PER_PLANT,
  PLANTATION_TICKS,
  RATIONS_STORE_BASE,
  RATIONS_STORE_PER_KITCHEN,
  RUBBER_STORE_BASE,
  RUBBER_STORE_PER_SOURCE,
  START_PARTS,
  START_RATIONS,
  START_RUBBER,
  SYNTH_FUEL,
  SYNTH_TICKS,
  GRAND_CHAIN_COST,
  PARTS_LOW,
  PLANTATION_HOLD,
  PARTS_SHARE,
  PARTS_VALUE,
  REPAIR_PARTS_SHARE,
  REPAIR_WEAR_SCALE,
  UNITS,
  type BuildingKind,
  type Owner,
} from './rules';
import { farmBeat } from './seasons';
import { unstaffed } from './territory';
import { paysInGoods } from './industry';
import { supplied } from './supply';
import type { Building, GameState, Unit } from './types';

/** True in a skirmish with advanced production and production chains on. */
export const chainsOn = (s: GameState): boolean => productionOn(s) && s.setup?.chains === true;

/** The structures that exist only with production chains on. */
export const CHAIN_BUILDINGS: BuildingKind[] = ['plantation', 'synthrubber', 'kitchen', 'assembly'];

const countOwn = (s: GameState, owner: Owner, kinds: BuildingKind[]): number => {
  let n = 0;
  for (const b of s.buildings) if (b.owner === owner && kinds.includes(b.kind) && b.hp > 0) n++;
  return n;
};

/** How much rubber this side may hold: a base and more per Plantation or Synthetic Rubber Plant. */
export const rubberStore = (s: GameState, owner: Owner): number => RUBBER_STORE_BASE + RUBBER_STORE_PER_SOURCE * countOwn(s, owner, ['plantation', 'synthrubber']);
/** How many rations this side may hold: a base and more per Field Kitchen. */
export const rationsStore = (s: GameState, owner: Owner): number => RATIONS_STORE_BASE + RATIONS_STORE_PER_KITCHEN * countOwn(s, owner, ['kitchen']);
/** How many parts this side may hold: a base and more per Assembly Plant. */
export const partsStore = (s: GameState, owner: Owner): number => PARTS_STORE_BASE + PARTS_STORE_PER_PLANT * countOwn(s, owner, ['assembly']);

/** Every side's opening rubber, rations and parts: called once, as a battle with chains is created. */
export function startChains(s: GameState): void {
  if (!chainsOn(s)) return;
  for (const p of s.players) {
    p.rubber = START_RUBBER;
    p.rations = START_RATIONS;
    p.parts = START_PARTS;
  }
}

/** A Plantation's beat: PLANTATION_TICKS, stretched as the season stretches a Farm's, and shortened by food techs. */
export function plantationBeat(s: GameState, owner: Owner): number {
  const season = Math.round((PLANTATION_TICKS * farmBeat(s)) / FARM_TICKS);
  return eraBeat(season, eraMul(s, owner, 'food'));
}

/**
 * One tick: Plantations tap, Synthetic Plants, Kitchens and Assembly Plants run their cycles. `low`
 * marks the sides short of power (a powered structure then runs at half speed); `idle` holds
 * structures without a crew.
 */
export function chainsStep(s: GameState, low: ArrayLike<boolean>, idle: ReadonlySet<number>, cut: ReadonlySet<number> = NO_CUT): void {
  if (!chainsOn(s)) return;
  for (const b of s.buildings) {
    if (b.hp <= 0 || idle.has(b.id) || !CHAIN_BUILDINGS.includes(b.kind)) continue;
    const p = s.players[b.owner];
    if (!p) continue;
    const slow = low[b.owner] && b.kind !== 'plantation' ? 2 : 1;
    const beat =
      (b.kind === 'plantation' ? plantationBeat(s, b.owner) : b.kind === 'synthrubber' ? SYNTH_TICKS : b.kind === 'kitchen' ? KITCHEN_TICKS : ASSEMBLY_TICKS) * slow;
    if ((s.tick + b.id) % beat !== 0) continue;
    // Supply lines (supply.ts): a cut-off Plantation taps into its own store; the others stop.
    if (cut.has(b.id)) {
      if (b.kind === 'plantation' && (b.held ?? 0) < PLANTATION_HOLD) b.held = (b.held ?? 0) + 1;
      continue;
    }
    if (b.kind === 'plantation') {
      if ((p.rubber ?? 0) < rubberStore(s, b.owner)) p.rubber = (p.rubber ?? 0) + 1;
    } else if (b.kind === 'synthrubber') {
      if ((p.fuel ?? 0) < SYNTH_FUEL || (p.rubber ?? 0) >= rubberStore(s, b.owner)) continue;
      p.fuel = (p.fuel ?? 0) - SYNTH_FUEL;
      p.rubber = (p.rubber ?? 0) + 1;
    } else if (b.kind === 'kitchen') {
      if ((p.food ?? 0) < KITCHEN_FOOD || (p.fuel ?? 0) < KITCHEN_FUEL) continue;
      if ((p.rations ?? 0) + KITCHEN_RATIONS > rationsStore(s, b.owner)) continue;
      p.food = (p.food ?? 0) - KITCHEN_FOOD;
      p.fuel = (p.fuel ?? 0) - KITCHEN_FUEL;
      p.rations = (p.rations ?? 0) + KITCHEN_RATIONS;
    } else {
      if ((p.alloys ?? 0) < ASSEMBLY_ALLOYS || (p.rubber ?? 0) < ASSEMBLY_RUBBER) continue;
      if ((p.parts ?? 0) + ASSEMBLY_PARTS > partsStore(s, b.owner)) continue;
      p.alloys = (p.alloys ?? 0) - ASSEMBLY_ALLOYS;
      p.rubber = (p.rubber ?? 0) - ASSEMBLY_RUBBER;
      p.parts = (p.parts ?? 0) + ASSEMBLY_PARTS;
    }
  }
}

/** Whether a chain structure would run now: a Plantation with room, the others with their inputs and room (the screen's working light). */
export function chainWorking(s: GameState, b: Building): boolean {
  const p = s.players[b.owner];
  if (!p || b.hp <= 0) return false;
  if (!supplied(s, b)) return b.kind === 'plantation' && (b.held ?? 0) < PLANTATION_HOLD;
  if (b.kind === 'plantation') return (p.rubber ?? 0) < rubberStore(s, b.owner);
  if (b.kind === 'synthrubber') return (p.fuel ?? 0) >= SYNTH_FUEL && (p.rubber ?? 0) < rubberStore(s, b.owner);
  if (b.kind === 'kitchen') return (p.food ?? 0) >= KITCHEN_FOOD && (p.fuel ?? 0) >= KITCHEN_FUEL && (p.rations ?? 0) + KITCHEN_RATIONS <= rationsStore(s, b.owner);
  if (b.kind === 'assembly') return (p.alloys ?? 0) >= ASSEMBLY_ALLOYS && (p.rubber ?? 0) >= ASSEMBLY_RUBBER && (p.parts ?? 0) + ASSEMBLY_PARTS <= partsStore(s, b.owner);
  return false;
}

/**
 * Why this side has run out of parts, and what to build: the first missing link of the chain, as a
 * sentence the player can act on. Null while parts are not short (PARTS_LOW) or without chains.
 */
export function partsAdvice(s: GameState, owner: Owner): string | null {
  if (!chainsOn(s)) return null;
  const p = s.players[owner];
  if (!p || (p.parts ?? 0) >= PARTS_LOW) return null;
  const own = (kinds: BuildingKind[]) => s.buildings.filter(b => b.owner === owner && b.hp > 0 && kinds.includes(b.kind));
  const head = 'Out of parts: vehicles, ships and aircraft need them.';
  const plants = own(['assembly']);
  if (!plants.length) return own(['foundry']).length ? `${head} Build an Assembly Plant.` : `${head} Build a Foundry, then an Assembly Plant.`;
  const idle = new Set(unstaffed(s, owner).map(b => b.id));
  if (plants.every(b => idle.has(b.id))) return `${head} Your Assembly Plant has no crew: build Quarters.`;
  if (plants.every(b => !supplied(s, b))) return `${head} Your Assembly Plant is cut off from your yards: build a Depot to link it.`;
  if ((p.rubber ?? 0) < ASSEMBLY_RUBBER) {
    const working = own(['plantation', 'synthrubber']).filter(b => !idle.has(b.id));
    const sources = working.filter(b => supplied(s, b));
    if (working.length && !sources.length) return `${head} Your rubber is cut off from your yards: build a Depot to link it, or send a Supply Truck.`;
    if (!sources.length) return `${head} Your Assembly Plant has no rubber: build a Rubber Plantation, or a Synthetic Rubber Plant where there is no room.`;
    return `${head} Rubber is coming in too slowly: build another Rubber Plantation or a Synthetic Rubber Plant.`;
  }
  if ((p.alloys ?? 0) < ASSEMBLY_ALLOYS) return `${head} Your Assembly Plant has no alloys: build a Foundry, or another one.`;
  return `${head} Your Assembly Plant cannot keep up: build a second one.`;
}

/**
 * The player hears once when parts run out, told what to build (partsAdvice), and once when they are
 * back to PARTS_RECOVERED. Side 0 only; checked every PARTS_CHECK_TICKS. A no-op without chains.
 */
export function partsWarnStep(s: GameState, say: (s: GameState, text: string, tone: 'info' | 'good' | 'bad') => void): void {
  if (!chainsOn(s) || s.tick % PARTS_CHECK_TICKS !== 0) return;
  const p = s.players[0];
  if (!p) return;
  if (!p.partsShort) {
    const advice = partsAdvice(s, 0);
    if (!advice) return;
    p.partsShort = true;
    say(s, advice, 'bad');
  } else if ((p.parts ?? 0) >= PARTS_RECOVERED) {
    delete p.partsShort;
    say(s, 'Parts are coming in again.', 'good');
  }
}
/** How often the parts warning is checked, in ticks (a second). */
const PARTS_CHECK_TICKS = 10;
/** Parts at which a shortage is over: twice the warning level, so the message does not flicker. */
const PARTS_RECOVERED = PARTS_LOW * 2;

/**
 * Mending `amount` of a vehicle whose full health is `max`: with chains on, pays for it in parts
 * (REPAIR_PARTS_SHARE of the vehicle's parts price for a full repair) and returns true, or returns
 * false, taking nothing, when the side has no part in store: the mend does not happen. Kinds paid in
 * credits alone (the Ore Hauler and the trucks) mend free. Always true without chains.
 */
export function payRepairParts(s: GameState, u: Unit, amount: number, max: number): boolean {
  if (!chainsOn(s) || !paysInGoods(u.kind) || amount <= 0 || max <= 0) return true;
  const p = s.players[u.owner];
  if (!p || (p.parts ?? 0) < 1) return false;
  const price = (UNITS[u.kind].cost * PARTS_SHARE) / PARTS_VALUE;
  let wear = (p.repairWear ?? 0) + Math.round(((amount / max) * price * REPAIR_PARTS_SHARE * REPAIR_WEAR_SCALE));
  while (wear >= REPAIR_WEAR_SCALE && (p.parts ?? 0) >= 1) {
    wear -= REPAIR_WEAR_SCALE;
    p.parts = (p.parts ?? 0) - 1;
  }
  // Out of parts with a part still owed: the debt waits for the next part (wear stays under twice the scale).
  wear = Math.min(wear, 2 * REPAIR_WEAR_SCALE - 1);
  if (wear > 0) p.repairWear = wear;
  else delete p.repairWear;
  return true;
}

const NO_CUT: ReadonlySet<number> = new Set();

/**
 * What a kind's price is multiplied by for production chains: GRAND_CHAIN_COST for a chain structure in
 * a Grand War with chains on, else exactly 1 (so every other battle's prices are untouched). The Grand
 * War is read from the setup directly: cities.ts is not imported here.
 */
export const chainCostMul = (s: GameState, kind: BuildingKind | string): number =>
  !!s.setup?.grand && CHAIN_BUILDINGS.includes(kind as BuildingKind) && chainsOn(s) ? GRAND_CHAIN_COST : 1;
