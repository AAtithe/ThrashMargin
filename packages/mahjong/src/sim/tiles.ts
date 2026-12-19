/**
 * The 144 tiles of a Hong Kong set.
 *
 * A tile has an id (0 to 143, one per physical tile) and a kind (0 to 41, what is printed on it).
 * Hands hold ids, so React can key them and a tile can be followed across the table; every rule
 * reads kinds.
 *
 *   kinds  0..8   Characters 1-9   (wan)
 *          9..17  Dots 1-9         (circles)
 *         18..26  Bamboo 1-9
 *         27..30  Winds: East, South, West, North
 *         31..33  Dragons: Red, Green, White
 *         34..37  Flowers: Plum, Orchid, Chrysanthemum, Bamboo   (bonus tiles)
 *         38..41  Seasons: Spring, Summer, Autumn, Winter        (bonus tiles)
 *
 * Kinds 0..33 have four copies each (ids kind*4 .. kind*4+3); each bonus tile exists once
 * (ids 136..143).
 */

export type Suit = 'characters' | 'dots' | 'bamboo';
export type TileId = number;
export type Kind = number;

export const PLAYING_KINDS = 34;
export const ALL_KINDS = 42;
export const TILE_COUNT = 144;

export const WIND_NAMES = ['East', 'South', 'West', 'North'] as const;
export const DRAGON_NAMES = ['Red', 'Green', 'White'] as const;
export const FLOWER_NAMES = ['Plum', 'Orchid', 'Chrysanthemum', 'Bamboo'] as const;
export const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
const SUITS: Suit[] = ['characters', 'dots', 'bamboo'];
const SUIT_LABEL: Record<Suit, string> = { characters: 'Characters', dots: 'Dots', bamboo: 'Bamboo' };

export function kindOf(id: TileId): Kind {
  return id < 136 ? Math.floor(id / 4) : 34 + (id - 136);
}

export const isSuited = (k: Kind) => k < 27;
export const isWind = (k: Kind) => k >= 27 && k <= 30;
export const isDragon = (k: Kind) => k >= 31 && k <= 33;
export const isHonour = (k: Kind) => k >= 27 && k <= 33;
export const isBonus = (k: Kind) => k >= 34;
export const isFlower = (k: Kind) => k >= 34 && k <= 37;
export const isSeason = (k: Kind) => k >= 38;
export const suitOf = (k: Kind): Suit | null => (k < 27 ? SUITS[Math.floor(k / 9)] : null);
export const suitIndex = (k: Kind) => (k < 27 ? Math.floor(k / 9) : -1);
/** 1 to 9 for a suited tile, 0 otherwise. */
export const rankOf = (k: Kind) => (k < 27 ? (k % 9) + 1 : 0);
export const isTerminal = (k: Kind) => k < 27 && (k % 9 === 0 || k % 9 === 8);
export const isTerminalOrHonour = (k: Kind) => isTerminal(k) || isHonour(k);
/** The seat (0 East .. 3 North) a flower or season belongs to. */
export const bonusSeat = (k: Kind) => (k - 34) % 4;

export const windKind = (wind: number): Kind => 27 + wind;

export const THIRTEEN_ORPHANS: Kind[] = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];

/** "5 Dots", "Red Dragon", "East Wind", "Plum (flower 1)". */
export function kindName(k: Kind): string {
  if (k < 27) return `${rankOf(k)} ${SUIT_LABEL[suitOf(k)!]}`;
  if (isWind(k)) return `${WIND_NAMES[k - 27]} Wind`;
  if (isDragon(k)) return `${DRAGON_NAMES[k - 31]} Dragon`;
  if (isFlower(k)) return `${FLOWER_NAMES[k - 34]} (flower ${k - 33})`;
  return `${SEASON_NAMES[k - 38]} (season ${k - 37})`;
}

/** A short label for the corner of a tile: "5", "E", "R", "1". */
export function kindIndexLabel(k: Kind): string {
  if (k < 27) return String(rankOf(k));
  if (isWind(k)) return 'ESWN'[k - 27];
  if (isDragon(k)) return 'RGW'[k - 31];
  return String(((k - 34) % 4) + 1);
}

export function suitLabel(s: Suit): string {
  return SUIT_LABEL[s];
}

/** Ids in table order: suits, then winds, dragons, bonus; copies together. */
export function sortIds(ids: readonly TileId[]): TileId[] {
  return [...ids].sort((a, b) => kindOf(a) - kindOf(b) || a - b);
}

/** Counts of each playing kind (34 entries) for a list of ids. Bonus tiles are ignored. */
export function countKinds(ids: readonly TileId[]): number[] {
  const c = new Array(PLAYING_KINDS).fill(0);
  for (const id of ids) {
    const k = kindOf(id);
    if (k < PLAYING_KINDS) c[k]++;
  }
  return c;
}

export function allTileIds(withBonus: boolean): TileId[] {
  const n = withBonus ? TILE_COUNT : 136;
  return Array.from({ length: n }, (_, i) => i);
}
