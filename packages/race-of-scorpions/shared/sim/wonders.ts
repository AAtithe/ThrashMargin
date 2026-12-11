/**
 * Wonders (`enableWonders`): six one-of-a-kind works, each of which exactly one faction in the game
 * can build. The first to finish one locks it for everyone. A wonder stands in a territory: whoever
 * holds that territory holds the wonder, so taking it takes the wonder too, which makes the
 * territory a target and the race a war as well as an economy.
 *
 * A wonder's effect is the same effect data a technology or a leader's trait carries (`TechFx`),
 * summed through the holder's effect list (`fxOf`, tech.ts), so it reaches production, combat and
 * costs through the one path every number reads. A faction's wonders are kept on its
 * FactionState (`wonders`) beside the territory's own `wonder`, and the two move together on
 * capture; the harness checks they always agree.
 *
 * The works are real places; the effects are this game's own. Pure data.
 */
import type { TechFx } from './tech';
import type { TerrainType } from './types';

export interface WonderDef {
  id: string;
  name: string;
  /** Where and when the real one stood, for the card. */
  origin: string;
  /** Settlement level the territory needs to raise it. */
  level: number;
  /** A terrain the territory must have, when the work needs one. */
  terrain?: TerrainType;
  cost: { gold: number; mat: number };
  desc: string;
  fx: TechFx;
}

export const WONDERS: WonderDef[] = [
  {
    id: 'pharos', name: 'Pharos of Alexandria', origin: 'Alexandria, 3rd century BC', level: 2, terrain: 'coast',
    cost: { gold: 45, mat: 45 }, desc: 'Every coast territory you hold gives +2 gold and +1 food. Built on the coast.',
    fx: { terrain: { coast: { gold: 2, food: 1 } } },
  },
  {
    id: 'grand_bazaar', name: 'Grand Bazaar', origin: 'Constantinople, 15th century', level: 2,
    cost: { gold: 50, mat: 40 }, desc: 'Every market and grand market gives +2 gold, and the exchange takes 2 more lots of each resource a turn.',
    fx: { family: { market: { gold: 2 } }, tradeLots: 2 },
  },
  {
    id: 'library', name: 'Library of Alexandria', origin: 'Alexandria, 3rd century BC', level: 3,
    cost: { gold: 50, mat: 60 }, desc: 'Every technology costs a quarter less gold and materials.',
    fx: { researchPct: 25 },
  },
  {
    id: 'colosseum', name: 'Colosseum', origin: 'Rome, AD 80', level: 3,
    cost: { gold: 60, mat: 70 }, desc: 'Bread and circuses: troop upkeep is cut by a fifth.',
    fx: { upkeepMult: 0.8 },
  },
  {
    id: 'terracotta', name: 'Terracotta Army', origin: 'Xianyang, 3rd century BC', level: 3,
    cost: { gold: 60, mat: 70 }, desc: 'Recruits cost 1 gold less, and every territory you hold holds 2 more troops.',
    fx: { recruitDiscount: 1, capFlat: 2 },
  },
  {
    id: 'great_wall', name: 'Great Wall', origin: 'Northern China, 7th century BC onwards', level: 3,
    cost: { gold: 65, mat: 80 }, desc: 'Every territory you hold defends at +2.',
    fx: { defFlat: 2 },
  },
];

export const WONDER_BY_ID: Record<string, WonderDef> = Object.fromEntries(WONDERS.map(w => [w.id, w]));
export const isWonderId = (v: unknown): v is string => typeof v === 'string' && Object.prototype.hasOwnProperty.call(WONDER_BY_ID, v);

/** The effect-list id a wonder is summed under (tech.ts). Never a research id. */
export const WONDER_FX_PREFIX = 'wonder:';

/** What a wonder adds to the score: a monument is worth as much as two territories. */
export const WONDER_SCORE = 20;
