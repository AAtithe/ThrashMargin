import { isWalkable, type GeneratedMap } from './map';
import { seedFromString, stream } from './rng';
import type { GameState } from './types';
import { MAP_SIZE_FOR, MAP_SIZE_TILES, MAP_SIZES, MAP_TILES_MAX_BALANCED, mapTilesOf, mapWidthsFor, MAP_TYPES, MAP_W, RANDOM_MAP_TYPES, ORE_LEVELS, ORE_SPREAD_AMOUNT, ORE_TILE_MAX, sizeHasHazards, type MapSize, type MapType, type OreLevel } from './rules';
import { carveTile, layRavines, layRuins, settleBridges, type HazardBrush, type HazardCounts } from './hazards';

/**
 * Skirmish battlefields, one generator per map type. The campaign never comes here: its missions
 * are laid out against generateMap() in map.ts, which stays exactly as it was.
 *
 * Every map this returns is checked by mapProblem() before it is handed out:
 *  - point-symmetric (each tile equals its partner rotated 180 degrees about the centre), so both
 *    sides start with the same ground and the same ore;
 *  - side 0's Command Yard in the bottom half and side 1's, its mirror, in the top half, which the
 *    "front row" rule in grid.ts relies on; the yard's x position varies with the seed;
 *  - at least two distinct routes between the bases (cut the shortest one and another remains);
 *  - four to eight ore fields: one near each base, expansions, and a contested middle;
 *  - everything walkable reachable from both bases, and clear buildable ground round each yard.
 *
 * Everything is painted through a symmetric brush (a tile and its partner at once), so a feature
 * that crosses the middle, such as a river ford, is whole on both sides. An attempt that fails the
 * checks is thrown away and the next is drawn from the same seed, so the result is deterministic.
 */

/** Buildable tiles (walkable, no ore, not the yard) required within 8 tiles (Chebyshev) of each yard's centre. */
export const MIN_BASE_GROUND = 140;
/** Ore fields: tiles with ore, 8-connected. */
export const MIN_ORE_FIELDS = 4;
export const MAX_ORE_FIELDS = 8;
/** Large and huge maps (round 5): more ore fields, so more may be counted. */
export const MAX_ORE_FIELDS_LARGE = 24;
/** Vast maps: more again. */
export const MAX_ORE_FIELDS_VAST = 44;
/** Continental: maps wider than vast's widest. */
export const MAX_ORE_FIELDS_CONTINENTAL = 80;
const VAST_TILES_WIDEST = 320;
/** Ravines, ruined cities and ruined hamlets in side 0's half of a vast two-sided map (the brush gives side 1 the mirror). */
/** Continental (2026-11-27): more of everything, for about twice vast's ground. */
export const CONTINENTAL_HAZARDS_2: HazardCounts = { ravines: 14, cities: 6, hamlets: 18, cityR: 14, cityRSpread: 8 };
export const CONTINENTAL_HAZARDS_SIDES: HazardCounts = { ravines: 10, cities: 4, hamlets: 12, cityR: 12, cityRSpread: 7 };
export const VAST_HAZARDS_2: HazardCounts = { ravines: 8, cities: 3, hamlets: 10, cityR: 13, cityRSpread: 7 };
/** The same in side 0's wedge of a vast map of three or four sides. */
export const VAST_HAZARDS_SIDES: Record<3 | 4, HazardCounts> = {
  3: { ravines: 6, cities: 2, hamlets: 7, cityR: 11, cityRSpread: 6 },
  4: { ravines: 6, cities: 2, hamlets: 7, cityR: 11, cityRSpread: 6 },
};
/** Ground ore may be laid on: grass, dirt and woods (cleared for it). Never water, rock, a ravine, ruins, a street or a bridge. */
const oreGround = (c: string) => c === 'g' || c === 'd' || c === 't';
/** Island: the central island's radius in tiles on the standard map (scaled with the map). */
export const ISLAND_RADIUS = 5.5;
/**
 * Expanse: how far from the centre, across the diagonal, its two walls stand (standard map; scaled). Round
 * two: the outer wall is closed from edge to edge, so each base's plateau is its own (it was 22, with gaps).
 */
export const EXPANSE_WALLS: [number, number] = [19, 9];
/**
 * Split maps (fireline-maps-island-expanse-2.md): ground that belongs to no base is kept only as a real
 * body of ground, at least this many tiles on the standard map (scaled by the map's area); smaller
 * pockets become rock.
 */
export const NEUTRAL_MIN_GROUND = 30;
/** Whether a map type is drawn split, every base on ground of its own (round two). */
export const splitType = (type: MapType): boolean => type === 'island' || type === 'expanse';
/** Radius kept clear and buildable round each Command Yard. */
const CLEARING = 8.5;
const ATTEMPTS = 24;

/** The map type a 'random' setup resolves to, from the seed. */
export function randomMapType(seed: number): MapType {
  const r = stream((seed ^ 0x5bd1e995) >>> 0);
  r.float();
  return RANDOM_MAP_TYPES[Math.floor(r.float() * RANDOM_MAP_TYPES.length)];
}

export function generateSkirmishMap(seed: number, type: MapType, ore: OreLevel = 'normal', sides: 2 | 3 | 4 = 2, size: MapSize = 'standard'): GeneratedMap {
  const kind: MapType = MAP_TYPES.includes(type) ? type : 'classic';
  const level: OreLevel = ore in ORE_LEVELS ? ore : 'normal';
  // Round 5: anything but a known size is standard.
  const z: MapSize = MAP_SIZES.includes(size) ? size : 'standard';
  // Three or four sides: their own generator, below. Two sides: exactly the original path (at
  // standard size; larger sizes stretch the same layout, draftSkirmishMap).
  if (sides === 3 || sides === 4) return generateSidesMap(seed, kind, level, sides, z);
  let last: GeneratedMap | null = null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const sub = (seed + Math.imul(attempt, 0x9e3779b1)) >>> 0;
    const m = draftSkirmishMap(sub, kind, level, z);
    if (mapProblem(m) === null) return m;
    last = m;
  }
  // Every type passes within a few attempts on every seed the harness sweeps; this is a guard.
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const m = draftSkirmishMap((seed + 0x51ed27 + attempt) >>> 0, 'plains', level, z);
    if (mapProblem(m) === null) return m;
  }
  return last!;
}

// ---------------------------------------------------------------------------------------------

interface Pt {
  x: number;
  y: number;
}

/** One attempt at a map, before the checks: exported for the harness to measure how often attempts pass. */
export function draftSkirmishMap(seed: number, type: MapType, oreLevel: OreLevel, size: MapSize = 'standard'): GeneratedMap {
  const rng = stream(seed);
  // The map's own size. Standard: MAP_W by MAP_H, and every scaled number below is exactly the
  // original (k = 1). Large and huge: the same layout stretched by k, with more of everything.
  // Round two: an Expanse is wider than other maps of its size (EXPANSE_SCALE).
  const W = mapTilesOf(size, 2, type);
  const H = W;
  const NN = W * H;
  const ks = W / MAP_W;
  const split = splitType(type);
  const big = size !== 'standard';
  /** A length on the standard map, scaled to this one (unchanged on standard). */
  const sc = (v: number) => v * ks;
  const si = (v: number) => Math.round(v * ks);
  const idx = (x: number, y: number) => y * W + x;
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const mirrorOf = (i: number) => NN - 1 - i;
  const t: string[] = new Array(NN).fill('g');
  const ore: number[] = new Array(NN).fill(0);

  const lattice = (step: number) => {
    const gw = Math.ceil(W / step) + 2;
    const gh = Math.ceil(H / step) + 2;
    const g: number[] = [];
    for (let i = 0; i < gw * gh; i++) g.push(rng.float() * 2 - 1);
    return (x: number, y: number) => {
      const fx = x / step;
      const fy = y / step;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const sx = fx - x0;
      const sy = fy - y0;
      const ex = sx * sx * (3 - 2 * sx);
      const ey = sy * sy * (3 - 2 * sy);
      const v = (a: number, b: number) => g[b * gw + a];
      const top = v(x0, y0) * (1 - ex) + v(x0 + 1, y0) * ex;
      const bot = v(x0, y0 + 1) * (1 - ex) + v(x0 + 1, y0 + 1) * ex;
      return top * (1 - ey) + bot * ey;
    };
  };
  /** Smooth 1-D noise in [-1, 1], for wobbling lines. */
  const wobble = (step: number) => {
    const g: number[] = [];
    for (let i = 0; i < Math.ceil(W / step) + 3; i++) g.push(rng.float() * 2 - 1);
    return (x: number) => {
      const f = Math.max(0, x) / step;
      const i = Math.floor(f);
      const s = f - i;
      const e = s * s * (3 - 2 * s);
      return g[i] * (1 - e) + g[i + 1] * e;
    };
  };

  // 1. Ground from noise, by type, then made symmetric: the top half copies the bottom half.
  const P = TERRAIN[type];
  const lakes = lattice(11);
  const ridges = lattice(7);
  const woods = lattice(5);
  const soil = lattice(6);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const w = lakes(x, y);
      const r = ridges(x, y);
      const f = woods(x, y) + rng.float() * 0.25;
      let c = soil(x, y) > 0.3 ? 'd' : 'g';
      if (w < P.water) c = 'w';
      else if (Math.abs(r) < P.ridge && w > -0.2) c = 'r';
      else if (f > P.trees) c = 't';
      t[idx(x, y)] = c;
    }
  for (let k = 0; k < NN / 2; k++) t[k] = t[mirrorOf(k)];

  /** The symmetric brush. */
  const paint = (x: number, y: number, c: string) => {
    if (!inBounds(x, y)) return;
    const k = idx(x, y);
    t[k] = t[mirrorOf(k)] = c;
    if (!isWalkable(c)) ore[k] = ore[mirrorOf(k)] = 0;
  };
  const disc = (cx: number, cy: number, r: number, c: string, rough = 0) => {
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++)
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        const d = Math.sqrt((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2);
        if (d <= r + (rough ? (rng.float() - 0.5) * rough : 0)) paint(x, y, c);
      }
  };

  // 2. Where the bases go: side 0 low on the map, its x drawn from the seed; side 1 is its mirror.
  // Expanse: the bottom-left corner, as far from the rival as the map allows. Every other type draws
  // exactly as before.
  const sx = type === 'expanse' ? rng.int(si(5), si(8)) : rng.int(si(5), W - si(8));
  const sy = type === 'expanse' ? H - rng.int(si(8), si(11)) : H - rng.int(si(9), si(11));
  const start0 = { x: sx, y: sy };
  const start1 = { x: W - 1 - (sx + 2), y: H - 1 - (sy + 2) };
  const b0: Pt = { x: sx + 1.5, y: sy + 1.5 };
  const b1: Pt = { x: W - b0.x, y: H - b0.y };
  const CX = W / 2;
  const CY = H / 2;
  /** Which way the middle of the map lies from side 0's base, across. */
  const inward = b0.x < CX - 4 ? 1 : b0.x > CX + 4 ? -1 : rng.float() < 0.5 ? -1 : 1;
  /** Across the map at right angles to the line between the bases: every point C + k * perp is as far from one base as the other. */
  const span = dist(b0, b1);
  const perp = { x: (b0.y - b1.y) / span, y: (b1.x - b0.x) / span };

  // 2b. Vast maps: ravines and ruined cities, in side 0's half (the brush mirrors them), before
  // the type's features so a river or a canyon wall still has its way, and before the tracks so
  // every track bridges the ravines it crosses (carveTile).
  const hazards = sizeHasHazards(size);
  /** Tiles a track was carved through (both of a pair), for the ravines laid after the tracks. */
  const tracked = new Uint8Array(hazards ? NN : 0);
  const brush: HazardBrush = {
    rng,
    at: (x, y) => (inBounds(x, y) ? t[idx(x, y)] : 'w'),
    paint,
    inRegion: p => p.x >= 3 && p.x <= W - 3 && p.y >= CY + 1 && p.y <= H - 3,
    keepOut: [
      { p: b0, r: CLEARING + 7 },
      { p: { x: CX, y: CY }, r: 10 },
    ],
    pick: () => ({ x: 3 + rng.float() * (W - 6), y: CY + 1 + rng.float() * (H - CY - 4) }),
    track: (x, y) => inBounds(x, y) && tracked[idx(x, y)] === 1,
  };
  if (hazards) layRuins(brush, size === 'continental' ? CONTINENTAL_HAZARDS_2 : VAST_HAZARDS_2);

  // 3. The type's own features.
  const contested: Pt[] = [];
  let extraFields = 0;
  /** Split maps: the Island's sea reaches this far toward side 0 (rows below it are the coast); the Expanse's plateau starts this far across the diagonal. */
  let seaEdge = 0;
  let plateau = 0;
  /** A wobbling dirt track three tiles wide (and its mirror), through whatever is in the way. */
  const carve = (ax: number, ay: number, bx: number, by: number) => {
    const steps = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
    let wob = 0;
    for (let i = 0; i <= steps; i++) {
      wob = Math.max(-4, Math.min(4, wob + (rng.float() - 0.5) * 0.9));
      // The wobble fades out at both ends, so the track arrives where it was sent.
      const fade = Math.min(1, i / 4, (steps - i) / 4);
      const x = Math.round(ax + ((bx - ax) * i) / steps + wob * 0.7 * fade);
      const y = Math.round(ay + ((by - ay) * i) / steps - wob * 0.7 * fade);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!inBounds(x + dx, y + dy)) continue;
          paint(x + dx, y + dy, carveTile(t[idx(x + dx, y + dy)]));
          if (hazards) tracked[idx(x + dx, y + dy)] = tracked[mirrorOf(idx(x + dx, y + dy))] = 1;
        }
    }
  };
  if (type === 'classic') {
    // Wobbling dirt tracks between the bases and up a flank, as the original map has.
    carve(b0.x, b0.y, b1.x, b1.y);
    carve(b0.x, b0.y - 8, CX + inward * rng.int(si(-6), si(6)), si(6));
    // Larger maps: a second track up the other flank as well.
    if (big) carve(b0.x, b0.y - 8, CX - inward * rng.int(si(10), si(16)), si(6));
    contested.push({ x: CX, y: CY });
  } else if (type === 'river') {
    // A river along the middle, wobbling, narrowing to nothing at the centre column so the two
    // painted halves meet. Three crossings: a ford on each flank and an island midstream.
    const wob = wobble(9);
    const width = 2 + rng.float() * 0.8;
    const centreY = (x: number) => CY + wob(x) * sc(3.5) * Math.min(1, Math.max(0, (CX - (x + 0.5)) / 6));
    for (let x = 0; x < CX; x++)
      for (let y = CY - si(12); y < CY + si(12); y++) {
        const d = Math.abs(y + 0.5 - centreY(x));
        if (d < width) paint(x, y, 'w');
        else if (d < width + 1.2 && t[idx(x, y)] !== 'w') paint(x, y, 'd');
      }
    const ford = rng.int(si(5), si(20));
    const fw = rng.int(3, 4);
    // Larger maps: a second ford on each flank, between the first and the island.
    const fords = big ? [ford, rng.int(si(20) + 5, CX - 9)] : [ford];
    for (const f of fords)
      for (let x = f; x < f + fw; x++)
        for (let y = CY - si(12); y < CY + si(12); y++) if (Math.abs(y + 0.5 - centreY(x)) < width + 1.2) paint(x, y, 'd');
    // The island and the shallows that reach it from both banks.
    disc(CX, CY, 3.6, 'g', 0.6);
    for (let x = CX - 2; x < CX + 2; x++) for (let y = CY - 6; y < CY + 6; y++) if (t[idx(x, y)] === 'w') paint(x, y, 'd');
    contested.push({ x: CX, y: CY });
  } else if (type === 'highlands') {
    // A ridge right across the middle, broken by three narrow passes (the middle one holding the
    // contested ore), and shorter spurs of rock on each side that split the approaches.
    const wob = wobble(8);
    const passes = [rng.int(si(4), si(19)), CX - 2];
    // Larger maps: a third pass on each flank.
    if (big) passes.push(rng.int(si(19) + 5, CX - 9));
    // Painted on the left half only, its wobble fading to nothing at the centre column so the
    // brush's right half meets it.
    for (let x = 0; x < CX; x++) {
      const y = Math.round(CY - 1 + wob(x) * 3 * Math.min(1, Math.max(0, (CX - (x + 0.5)) / 6)));
      if (passes.some(p => x >= p && x < p + 3)) {
        // A pass: open ground right through, whatever the noise put there.
        for (let dy = -4; dy <= 5; dy++) paint(x, y + dy, 'd');
        continue;
      }
      for (let dy = -1; dy <= 1; dy++) paint(x, y + dy, 'r');
      if (rng.float() < 0.4) paint(x, y + 2, 'r');
    }
    // Spurs: short ridges, on side 0's half (the brush mirrors them), clear of the base.
    const spurs = Math.round(rng.int(3, 5) * ks * ks);
    for (let i = 0, tries = 0; i < spurs && tries < 40 * ks * ks; tries++) {
      const a = { x: 2 + rng.float() * (W - 4), y: CY + 4 + rng.float() * sc(16) };
      const len = 7 + rng.float() * 9;
      const dx = rng.float() * 2 - 1;
      const dy = (rng.float() * 2 - 1) * 0.6;
      const m = Math.sqrt(dx * dx + dy * dy) || 1;
      const b = { x: a.x + (dx / m) * len, y: a.y + (dy / m) * len };
      if (dist(a, b0) < CLEARING + 3 || dist(b, b0) < CLEARING + 3 || dist({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b0) < CLEARING + 2) continue;
      if (b.y < CY + 3) continue;
      const nearPass = (p: Pt) => passes.some(q => dist(p, { x: q + 1.5, y: CY }) < 9 || dist(p, { x: W - q - 1.5, y: CY }) < 9);
      if (nearPass(a) || nearPass(b)) continue;
      for (let s = 0; s <= len; s++) {
        const x = Math.round(a.x + ((b.x - a.x) * s) / len);
        const y = Math.round(a.y + ((b.y - a.y) * s) / len);
        paint(x, y, 'r');
        paint(x + 1, y, 'r');
        if (rng.float() < 0.5) paint(x, y + 1, 'r');
      }
      i++;
    }
    // Tracks from both bases to each pass (the brush adds the mirrored pass's), so every pass is a
    // way through rather than a dead end behind the woods.
    for (const p of passes) {
      const c = { x: Math.min(p + 1.5, CX), y: CY };
      carve(b0.x, b0.y, c.x, c.y + 4);
      carve(c.x, c.y - 4, b1.x, b1.y);
    }
    contested.push({ x: CX, y: CY });
  } else if (type === 'lakes') {
    const pairs = Math.round(rng.int(3, 4) * ks * ks);
    let placed = 0;
    for (let tries = 0; tries < 60 * ks * ks && placed < pairs; tries++) {
      const r = 2.5 + rng.float() * 3;
      const p = { x: 3 + rng.float() * (W - 6), y: CY + 2 + rng.float() * sc(20) };
      if (dist(p, b0) < CLEARING + r + 2 || dist(p, b1) < CLEARING + r + 2) continue;
      disc(p.x, p.y, r, 'w', 1.2);
      placed++;
    }
    if (rng.float() < 0.65) {
      // A lake in the very middle: the contested ore lies either side of it.
      disc(CX, CY, 2.5 + rng.float() * 2, 'w', 1);
      const off = rng.int(si(9), si(13));
      const side = { x: CX + perp.x * off, y: CY + perp.y * off };
      contested.push(side);
      // Tracks from both bases to the ground beside it (the brush adds the other side's).
      carve(b0.x, b0.y, side.x, side.y);
      carve(side.x, side.y, b1.x, b1.y);
    } else {
      contested.push({ x: CX, y: CY });
      // A track between the bases (and its mirror), across the water where it must: a causeway.
      carve(b0.x, b0.y, b1.x, b1.y);
    }
  } else if (type === 'coast') {
    // A sea across the middle, stopping short of both edges: the land corridors round its two ends
    // are the only ways between the bases, and the contested ore lies in them, each as far from
    // one base as from the other. Painted on the bottom half (the brush mirrors it), with a
    // wobbling shore and a few rock islets.
    const shore = wobble(7);
    const ends = wobble(6);
    const halfW = sc(9);
    const corridor = si(9);
    for (let y = Math.floor(CY); y < CY + halfW + 3; y++)
      for (let x = 0; x < W; x++) {
        const depth = halfW + shore(x) * 1.6;
        const end = corridor + ends(y) * 1.5;
        // The sea's ends are rounded off toward its shore.
        const off = y + 0.5 - CY;
        const taper = off > depth - 3 ? (off - (depth - 3)) * 1.2 : 0;
        if (off < depth && x + 0.5 >= end + taper && x + 0.5 <= W - end - taper) paint(x, y, 'w');
        else if (off < depth + 1 && x + 0.5 >= end + taper - 1 && x + 0.5 <= W - end - taper + 1 && t[idx(x, y)] !== 'w') paint(x, y, 'd');
      }
    // A harbour: a bay off the sea toward each base (the brush gives side 1 its own), so the shore
    // lies at about the edge of the base's clearing.
    const hx = Math.max(corridor + 6, Math.min(W - corridor - 6, b0.x));
    disc(hx, CY + halfW + sc(2.5), sc(3.2), 'w', 0.6);
    const islets = Math.round(rng.int(1, 3) * ks * ks);
    for (let i = 0; i < islets; i++) disc(corridor + 6 + rng.float() * (W - 2 * corridor - 12), CY + 1.5 + rng.float() * (halfW - 4), 0.8 + rng.float() * 0.9, 'r', 0.5);
    // Where the line as far from one base as the other crosses each corridor.
    const reach = (CX - corridor / 2) / Math.max(0.35, Math.abs(perp.x));
    contested.push(
      { x: CX + perp.x * reach, y: CY + perp.y * reach },
      { x: CX - perp.x * reach, y: CY - perp.y * reach },
    );
  } else if (type === 'island') {
    // Island (fireline-maps-island-expanse.md): a wide sea across the middle, the land corridors round
    // its ends long and narrow, and in the middle of the sea an island no army can walk to, where
    // the Arsenal stands (sites.ts). Painted like the Coast's sea on the bottom half (the brush
    // mirrors it), with a harbour bay toward each base.
    const shore = wobble(7);
    const ends = wobble(6);
    const halfW = sc(10);
    const corridor = si(8);
    for (let y = Math.floor(CY); y < CY + halfW + 3; y++)
      for (let x = 0; x < W; x++) {
        const depth = halfW + shore(x) * 1.4;
        const end = corridor + ends(y) * 1.2;
        const off = y + 0.5 - CY;
        const taper = off > depth - 3 ? (off - (depth - 3)) * 1.2 : 0;
        // Round two: the sea runs from edge to edge, so each shore is its own coast (split).
        const across = split || (x + 0.5 >= end + taper && x + 0.5 <= W - end - taper);
        const shoreline = split || (x + 0.5 >= end + taper - 1 && x + 0.5 <= W - end - taper + 1);
        if (off < depth && across) paint(x, y, 'w');
        else if (off < depth + 1 && shoreline && t[idx(x, y)] !== 'w') paint(x, y, 'd');
      }
    const hx = split ? Math.max(6, Math.min(W - 6, b0.x)) : Math.max(corridor + 6, Math.min(W - corridor - 6, b0.x));
    disc(hx, CY + halfW + sc(1.5), sc(3.2), 'w', 0.6);
    // The island: open ground round the centre, a beach on its rim, ISLAND_RADIUS across.
    disc(CX, CY, sc(ISLAND_RADIUS) + 1, 'w');
    disc(CX, CY, sc(ISLAND_RADIUS), 'd', 0.5);
    disc(CX, CY, sc(ISLAND_RADIUS) - 1.2, 'g');
    // Round two: no shared ground, so no contested field; each coast has another field of its own instead.
    extraFields = 1;
    seaEdge = CY + halfW + 2;
  } else if (type === 'expanse') {
    // Expanse (fireline-maps-island-expanse.md): the bases in opposite corners, and rock walls across
    // the diagonal between them that make the ground routes wind. Measured across the diagonal
    // (`across`, negative on side 0's side) and along it (`along`, 0 on the line between the bases):
    // an outer wall with two gaps near its middle, then an inner wall open only at its two ends, so
    // an army walks out to a flank and back. The brush gives side 1 the mirror.
    const wob = wobble(8);
    const outer = sc(EXPANSE_WALLS[0]);
    const inner = sc(EXPANSE_WALLS[1]);
    const gapAt = sc(6);
    const innerSpan = sc(26);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - CX;
        const dy = y + 0.5 - CY;
        const across = (dx - dy) / Math.SQRT2;
        const along = (dx + dy) / Math.SQRT2;
        if (across >= 0) continue;
        // Round two: read inside the wobble's table (along + W ran past its end, where it read NaN and
        // left gaps in the wall wherever the diagonal is longest).
        const w = (split ? wob(Math.max(0, Math.min(W - 1, along * 0.7 + W / 2))) : wob(along + W)) * 1.2;
        // Round two: the outer wall closed from edge to edge (split), and thicker, so no army crosses it.
        if (split ? Math.abs(across + outer + w) < 1.6 : Math.abs(across + outer + w) < 1.2 && Math.abs(Math.abs(along) - gapAt) > 2) paint(x, y, 'r');
        if (Math.abs(across + inner + w * 0.6) < 1.2 && Math.abs(along) < innerSpan) paint(x, y, 'r');
      }
    if (split) {
      // The neutral upland between the plateaus: crags and tarns, reached only by air (the brush mirrors them).
      const crags = Math.round(4 * ks * ks);
      for (let i = 0; i < crags; i++) {
        const a = (rng.float() * 2 - 1) * W * 0.6;
        const c = -rng.float() * (outer - 4);
        const p = { x: CX + (a + c) / Math.SQRT2, y: CY + (a - c) / Math.SQRT2 };
        disc(p.x, p.y, 1 + rng.float() * 1.8, rng.float() < 0.65 ? 'r' : 'w', 0.8);
      }
      extraFields = 1;
      plateau = -outer - 2.5;
    } else contested.push({ x: CX, y: CY });
  } else if (type === 'plains') {
    extraFields = 1;
    const off = rng.float() < 0.5 ? 0 : rng.int(si(8), si(12));
    contested.push({ x: CX + perp.x * off, y: CY + perp.y * off });
  } else {
    // Canyon: cliffs fill the middle band, cut by long corridors running from one side to the other.
    const top = rng.int(si(16), si(19));
    for (let y = top; y < H - top; y++) for (let x = 0; x < W; x++) paint(x, y, 'r');
    /**
     * One corridor down the band (the brush adds its mirror), with tracks from both bases to its
     * ends so neither end is a dead end. Returns where it crosses the middle row.
     */
    const corridor = (cx: number, amp: number, half: number) => {
      const wob = wobble(7);
      for (let y = top - 1; y <= H - top; y++) {
        const c = cx + wob(y) * amp;
        for (let x = Math.floor(c - half); x <= Math.ceil(c + half); x++)
          if (Math.abs(x + 0.5 - c) <= half) paint(x, y, rng.float() < 0.2 ? 'd' : 'g');
      }
      carve(b0.x, b0.y, cx + wob(H - top) * amp, H - top + 1);
      carve(cx + wob(top - 1) * amp, top - 2, b1.x, b1.y);
      return (y: number) => cx + wob(y) * amp;
    };
    const flankX = corridor(rng.int(si(9), si(19)), 3, 2.6);
    // Larger maps: a second corridor on each flank.
    if (big) corridor(rng.int(si(19) + 6, CX - 8), 3, 2.6);
    // Two corridors: the contested ore sits in them, where each crosses the line of points as far
    // from one base as the other. If that is outside the cliffs, or by chance, a third corridor
    // down the middle holds it instead.
    let mid: Pt | null = null;
    let best = 1.5;
    for (let y = top + 4; y <= H - top - 4; y++) {
      const x = flankX(y);
      const off = Math.abs((x - CX) * (b1.x - b0.x) + (y - CY) * (b1.y - b0.y)) / span;
      if (off < best) {
        best = off;
        mid = { x, y };
      }
    }
    if (!mid || rng.float() < 0.5) {
      corridor(CX, 1.2, 2.4);
      contested.push({ x: CX, y: CY });
    } else contested.push(mid);
  }

  // 3b. Vast maps: the ravines, now that the tracks are down (they bridge every track they cross).
  if (hazards) layRavines(brush, size === 'continental' ? CONTINENTAL_HAZARDS_2 : VAST_HAZARDS_2);

  // 4. Clear, buildable ground round each base.
  disc(b0.x, b0.y, CLEARING, 'g');

  // 5. Ore: a field near each base, an expansion further out, the contested middle, and on the
  // plains another pair. Ore is laid on land only, never over water or rock.
  const lv = ORE_LEVELS[oreLevel];
  const fields: Pt[] = [];
  const field = (c: Pt, radius: number, rich: number) => {
    const r = radius + lv.radius;
    for (let y = Math.floor(c.y - r - 1); y <= Math.ceil(c.y + r + 1); y++)
      for (let x = Math.floor(c.x - r - 1); x <= Math.ceil(c.x + r + 1); x++) {
        if (!inBounds(x, y)) continue;
        const d = Math.sqrt((x + 0.5 - c.x) ** 2 + (y + 0.5 - c.y) ** 2);
        if (d > r + rng.float() * 0.8 - 0.4) continue;
        const k = idx(x, y);
        if (!oreGround(t[k])) continue;
        if (t[k] === 't') paint(x, y, 'g');
        const amount = Math.round((ORE_TILE_MAX * rich * lv.amount * (1.15 - d / (r + 1)) * (0.75 + rng.float() * 0.25)) / 10) * 10;
        ore[k] = ore[mirrorOf(k)] = Math.max(60, Math.min(ORE_TILE_MAX, amount));
      }
    fields.push(c, { x: W - c.x, y: H - c.y });
  };
  /** Whether a field of radius r fits at c: clear of the bases' ground, other fields and its own mirror, mostly on land. */
  const fits = (c: Pt, r: number, nearBase = false) => {
    if (c.x < r + 1 || c.y < r + 1 || c.x > W - r - 1 || c.y > H - r - 1) return false;
    // Island: no ore on the island, which no Hauler can reach.
    if (type === 'island' && dist(c, { x: CX, y: CY }) < sc(ISLAND_RADIUS) + r + 2) return false;
    // Split maps: every field on side 0's own ground (the brush gives side 1 the mirror), where its Haulers walk.
    if (split && type === 'island' && c.y - r < seaEdge + 1.5) return false;
    if (split && type === 'expanse' && (c.x - CX - (c.y - CY)) / Math.SQRT2 + r > plateau) return false;
    const minBase = nearBase ? CLEARING + r - 0.5 : CLEARING + r + 3;
    if (dist(c, b0) < minBase || dist(c, b1) < minBase) return false;
    const m = { x: W - c.x, y: H - c.y };
    if (!(c.x === m.x && c.y === m.y) && dist(c, m) < 2 * r + 4) return false;
    if (fields.some(f => dist(f, c) < 2 * r + 4)) return false;
    let land = 0;
    let all = 0;
    for (let y = Math.floor(c.y - r); y <= Math.ceil(c.y + r); y++)
      for (let x = Math.floor(c.x - r); x <= Math.ceil(c.x + r); x++) {
        if (!inBounds(x, y) || (x + 0.5 - c.x) ** 2 + (y + 0.5 - c.y) ** 2 > r * r) continue;
        all++;
        if (oreGround(t[idx(x, y)])) land++;
      }
    return land >= all * 0.7;
  };
  // The contested field first, so nothing else crowds it out: where the type wants it, else the
  // nearest open ground on the line of points as far from one base as from the other (the
  // perpendicular bisector of the bases, through the centre). Off the centre it comes as a pair,
  // one either side, each as far from both bases.
  const bisector = (k: number): Pt => ({ x: CX + perp.x * k, y: CY + perp.y * k });
  const middles = [...contested, ...[0, 3, -3, 6, -6, 9, -9, 12, -12].map(v => bisector(sc(v)))];
  for (const r of split ? [] : [3.5, 2.5]) {
    const c = middles.find(p => fits(p, r));
    if (c) {
      field(c, r, 1.1);
      break;
    }
  }
  // Near the base: toward the middle first, then the other ways round.
  const homeTries: Pt[] = [
    { x: b0.x + inward * 11, y: b0.y - 4 },
    { x: b0.x + inward * 8.5, y: b0.y - 8.5 },
    { x: b0.x, y: b0.y - 12 },
    { x: b0.x - inward * 8.5, y: b0.y - 8.5 },
    { x: b0.x - inward * 11, y: b0.y - 4 },
    { x: b0.x + inward * 12, y: b0.y + 2 },
    { x: b0.x - inward * 12, y: b0.y + 2 },
  ];
  const home = homeTries.find(p => fits(p, 3.5, true));
  if (home) field(home, 3.5, 1);
  else {
    const small = homeTries.find(p => fits(p, 2.5, true));
    if (small) field(small, 2.5, 1.2);
  }
  // Larger maps: a second field of each side's own, behind or beside its base, where a later
  // refinery is safe; and contested fields out on the flanks, each pair as far from both bases.
  if (big) {
    const backTries: Pt[] = [
      { x: b0.x - inward * 12, y: b0.y + 3 },
      { x: b0.x - inward * 10, y: b0.y + 7 },
      { x: b0.x + inward * 12, y: b0.y + 3 },
      { x: b0.x + inward * 10, y: b0.y + 7 },
      { x: b0.x - inward * 14, y: b0.y - 2 },
      { x: b0.x + inward * 14, y: b0.y - 2 },
      { x: b0.x - inward * 9, y: b0.y - 12 },
    ];
    const back = backTries.find(p => fits(p, 3, true));
    if (back) field(back, 3, 0.95);
    const flanks = size === 'continental' ? 6 : size === 'vast' ? 4 : size === 'huge' ? 2 : 1;
    const offsets = [16, 20, 24, 28, 32, 36, 40].flatMap(v => [sc(v), -sc(v)]);
    for (let i = 0; i < flanks; i++) {
      const c = offsets.map(bisector).find(p => fits(p, 3));
      if (c) field(c, 3, 1);
    }
  }
  // Expansions: further out, still on side 0's half (the brush gives side 1 the mirror). Larger
  // maps have more of them, further out.
  const expansions = 1 + extraFields + (size === 'continental' ? 10 : size === 'vast' ? 6 : size === 'huge' ? 3 : size === 'large' ? 2 : 0);
  for (let i = 0; i < expansions; i++) {
    for (let tries = 0; tries < 50; tries++) {
      const p = { x: 4 + rng.float() * (W - 8), y: CY + 5 + rng.float() * (H - CY - 9) };
      const d = dist(p, b0);
      if (d < 14 || d > sc(30)) continue;
      if (!fits(p, 3.5)) continue;
      field(p, 3.5, 0.95);
      break;
    }
  }

  // 5b. Vast maps: a bridge left with no ravine beside it is dirt (settleBridges).
  if (hazards) settleBridges(t, W);

  // 6. Anything a unit cannot reach from the bases becomes rock, and loses its ore.
  // (From both, so the result stays symmetric even when they are cut off from each other, which
  // the checks then refuse.)
  const reach = flood(t, idx(Math.floor(b0.x), Math.floor(b0.y)), undefined, W);
  const reach1 = flood(t, idx(Math.floor(b1.x), Math.floor(b1.y)), undefined, W);
  // Island: the island itself stays, reached by sea or air.
  const isle = type === 'island' ? flood(t, idx(Math.floor(CX), Math.floor(CY)), undefined, W) : null;
  // Split maps: every real body of ground no base reaches stays too (keepNeutral), without ore.
  const neutral = split ? keepNeutral(t, W, [reach, reach1], NEUTRAL_MIN_GROUND * ks * ks) : null;
  for (let k = 0; k < NN; k++) {
    if (!reach[k] && !reach1[k] && !(isle && isle[k]) && !(neutral && neutral[k]) && isWalkable(t[k])) {
      t[k] = 'r';
      ore[k] = 0;
    }
    if (split && !reach[k] && !reach1[k]) ore[k] = 0;
  }
  return { w: W, h: H, tiles: t.join(''), ore, starts: [start0, start1], ...(split ? { split: true as const } : {}) };
}

/**
 * The walkable ground at a map's centre that the bases cannot walk to, if there is any: null for none,
 * the island's tiles when it is one body of ground wholly ringed by open water, 'bad' when it is not
 * (touching rock or the map's edge), or when any other walkable ground is out of reach.
 */
export function centralIsland(tiles: string, W: number, reach: Uint8Array, split = false): Uint8Array | null | 'bad' {
  const c = Math.floor(W / 2) * W + Math.floor(W / 2);
  // Round two: on a split map other ground off every base's road is the map's own (splitProblem rules
  // it), so only the body at the centre is asked about.
  if (!isWalkable(tiles[c]) || reach[c]) {
    if (!split) for (let k = 0; k < W * W; k++) if (isWalkable(tiles[k]) && !reach[k]) return 'bad';
    return null;
  }
  const isle = flood(tiles, c, undefined, W);
  for (let k = 0; k < W * W; k++) {
    if (!isle[k]) {
      if (!split && isWalkable(tiles[k]) && !reach[k]) return 'bad';
      continue;
    }
    const x = k % W;
    const y = (k / W) | 0;
    if (x === 0 || y === 0 || x === W - 1 || y === W - 1) return 'bad';
    for (const n of [k - 1, k + 1, k - W, k + W]) if (!isle[n] && tiles[n] !== 'w') return 'bad';
  }
  return isle;
}

/** Terrain noise thresholds by type: below `water` is water, a band `ridge` wide is rock, above `trees` is woods. */
const TERRAIN: Record<MapType, { water: number; ridge: number; trees: number }> = {
  classic: { water: -0.5, ridge: 0.06, trees: 0.62 },
  river: { water: -0.75, ridge: 0.04, trees: 0.6 },
  highlands: { water: -0.75, ridge: 0.07, trees: 0.68 },
  lakes: { water: -0.5, ridge: 0.03, trees: 0.66 },
  plains: { water: -0.85, ridge: 0.02, trees: 0.74 },
  canyon: { water: -0.8, ridge: 0.04, trees: 0.64 },
  // The sea is drawn by the type itself; the noise adds few ponds.
  coast: { water: -0.9, ridge: 0.03, trees: 0.68 },
  island: { water: -0.9, ridge: 0.03, trees: 0.7 },
  // Expanse: open country; the walls are drawn by the type itself.
  expanse: { water: -0.85, ridge: 0.02, trees: 0.72 },
};

const dist = (a: Pt, b: Pt) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

/**
 * Split maps: the walkable ground none of `reaches` covers that forms bodies of at least `min` tiles, as a
 * mask (four ways, as units walk). Smaller pockets are left out, for the caller to turn to rock.
 */
function keepNeutral(t: string[], W: number, reaches: Uint8Array[], min: number): Uint8Array {
  const keep = new Uint8Array(W * W);
  const seen = new Uint8Array(W * W);
  for (let k = 0; k < W * W; k++) {
    if (seen[k] || !isWalkable(t[k]) || reaches.some(r => r[k])) continue;
    const body = flood(t, k, undefined, W);
    const list: number[] = [];
    for (let j = 0; j < W * W; j++) if (body[j]) list.push(j);
    for (const j of list) seen[j] = 1;
    if (list.length >= min) for (const j of list) keep[j] = 1;
  }
  return keep;
}

/** Walkable tiles reachable from `from`, four ways (units never cut corners, so this is what they can walk). */
function flood(t: string[] | string, from: number, blocked?: Uint8Array, W = MAP_W): Uint8Array {
  const reach = new Uint8Array((W * W));
  if (!isWalkable(t[from]) || blocked?.[from]) return reach;
  const q: number[] = [from];
  reach[from] = 1;
  while (q.length) {
    const k = q.pop()!;
    const x = k % W;
    const y = (k / W) | 0;
    if (x > 0) visit(k - 1);
    if (x < W - 1) visit(k + 1);
    if (y > 0) visit(k - W);
    if (y < W - 1) visit(k + W);
  }
  return reach;
  function visit(n: number) {
    if (reach[n] || !isWalkable(t[n]) || blocked?.[n]) return;
    reach[n] = 1;
    q.push(n);
  }
}

/** Shortest walk between two tiles (four ways), as tile indices from `a` to `b`; empty if there is none. */
export function shortestWalk(tiles: string, a: number, b: number, blocked?: Uint8Array, W = Math.round(Math.sqrt(tiles.length))): number[] {
  const came = new Int32Array((W * W)).fill(-1);
  came[a] = a;
  let q = [a];
  while (q.length && came[b] < 0) {
    const nq: number[] = [];
    for (const k of q) {
      const x = k % W;
      const y = (k / W) | 0;
      const ns = [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, y > 0 ? k - W : -1, y < W - 1 ? k + W : -1];
      for (const n of ns) {
        if (n < 0 || came[n] >= 0 || !isWalkable(tiles[n]) || blocked?.[n]) continue;
        came[n] = k;
        nq.push(n);
      }
    }
    q = nq;
  }
  if (came[b] < 0) return [];
  const out: number[] = [];
  for (let k = b; k !== a; k = came[k]) out.push(k);
  out.push(a);
  return out.reverse();
}

/**
 * Whether there are two distinct routes between the bases: block a band two tiles either side of
 * the shortest walk (outside the bases' own ground, `spare` tiles round each yard) and look for
 * another. Returns the second route, or an empty list if cutting the first leaves none.
 */
export function secondRoute(m: GeneratedMap, spare = 11): number[] {
  const W = m.w;
  const idx = (x: number, y: number) => y * W + x;
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < W;
  const a = idx(m.starts[0].x + 1, m.starts[0].y + 1);
  const b = idx(m.starts[1].x + 1, m.starts[1].y + 1);
  const first = shortestWalk(m.tiles, a, b, undefined, W);
  if (!first.length) return [];
  const ax = m.starts[0].x + 1.5;
  const ay = m.starts[0].y + 1.5;
  const bx = m.starts[1].x + 1.5;
  const by = m.starts[1].y + 1.5;
  const blocked = new Uint8Array((W * W));
  for (const k of first) {
    const x = k % W;
    const y = (k / W) | 0;
    if (Math.hypot(x + 0.5 - ax, y + 0.5 - ay) <= spare || Math.hypot(x + 0.5 - bx, y + 0.5 - by) <= spare) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inBounds(x + dx, y + dy)) blocked[idx(x + dx, y + dy)] = 1;
  }
  return shortestWalk(m.tiles, a, b, blocked, W);
}

/** Ore fields: groups of ore tiles touching (eight ways). Returns each field's tiles. */
export function oreFields(ore: number[], W = Math.round(Math.sqrt(ore.length))): number[][] {
  const idx = (x: number, y: number) => y * W + x;
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < W;
  const seen = new Uint8Array((W * W));
  const out: number[][] = [];
  for (let k = 0; k < (W * W); k++) {
    if (seen[k] || ore[k] <= 0) continue;
    const group: number[] = [];
    const q = [k];
    seen[k] = 1;
    while (q.length) {
      const c = q.pop()!;
      group.push(c);
      const x = c % W;
      const y = (c / W) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!inBounds(x + dx, y + dy)) continue;
          const n = idx(x + dx, y + dy);
          if (seen[n] || ore[n] <= 0) continue;
          seen[n] = 1;
          q.push(n);
        }
    }
    out.push(group);
  }
  return out;
}

/** A base's own ore field lies within this many tiles of its yard's centre. */
export const HOME_FIELD_RANGE = 16;

/** The middle of an ore field, in tile coordinates. */
export function fieldCentre(tiles: number[], W = MAP_W): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const k of tiles) {
    x += (k % W) + 0.5;
    y += ((k / W) | 0) + 0.5;
  }
  return { x: x / tiles.length, y: y / tiles.length };
}

/** Buildable tiles (walkable, no ore, outside the yard) within 8 tiles of a yard placed at `st`. */
export function baseGround(m: GeneratedMap, st: { x: number; y: number }): number {
  const W = m.w;
  const idx = (x: number, y: number) => y * W + x;
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < W;
  let n = 0;
  for (let y = st.y + 1 - 8; y <= st.y + 1 + 8; y++)
    for (let x = st.x + 1 - 8; x <= st.x + 1 + 8; x++) {
      if (!inBounds(x, y)) continue;
      if (x >= st.x && x < st.x + 3 && y >= st.y && y < st.y + 3) continue;
      const k = idx(x, y);
      if (isWalkable(m.tiles[k]) && m.ore[k] === 0) n++;
    }
  return n;
}

/** What is wrong with a skirmish map, or null if it meets every rule above. */
export function mapProblem(m: GeneratedMap): string | null {
  if (m.starts.length > 2) return sidesProblem(m);
  // Two sides: 64 tiles square (standard) or one of the larger sizes, MAP_SIZE_TILES.
  const W = m.w;
  if (m.h !== W || !mapWidthsFor(2).includes(W)) return 'wrong size';
  const big = W !== MAP_W;
  const idx = (x: number, y: number) => y * W + x;
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < W;
  const mirrorOf = (i: number) => W * W - 1 - i;
  if (m.tiles.length !== (W * W) || m.ore.length !== (W * W)) return 'wrong size';
  for (let k = 0; k < (W * W) / 2; k++) if (m.tiles[k] !== m.tiles[mirrorOf(k)] || m.ore[k] !== m.ore[mirrorOf(k)]) return 'not symmetric';
  const [s0, s1] = m.starts;
  if (s1.x !== W - 1 - (s0.x + 2) || s1.y !== W - 1 - (s0.y + 2)) return 'starts not mirrored';
  if (s0.y < W / 2 || s1.y + 3 > W / 2) return 'side 0 must start in the bottom half, side 1 in the top';
  for (const st of m.starts)
    for (let y = st.y; y < st.y + 3; y++)
      for (let x = st.x; x < st.x + 3; x++) {
        if (!inBounds(x, y)) return 'yard off the map';
        const k = idx(x, y);
        if (!isWalkable(m.tiles[k]) || m.ore[k] > 0) return 'yard not on clear ground';
      }
  for (const st of m.starts) if (baseGround(m, st) < MIN_BASE_GROUND) return 'too little buildable ground by a base';
  const a = idx(s0.x + 1, s0.y + 1);
  const reach = flood(m.tiles, a, undefined, W);
  if (m.split) return splitProblem(m, [reach, flood(m.tiles, idx(s1.x + 1, s1.y + 1), undefined, W)]);
  if (!reach[idx(s1.x + 1, s1.y + 1)]) return 'bases not connected';
  // An island at the centre that no army can walk to (the Island map) is the one ground allowed
  // out of reach on foot: it must be ringed by water, so a Landing Craft can reach it.
  const isle = centralIsland(m.tiles, W, reach);
  if (isle === 'bad') return 'unreachable ground off the centre, or an island not ringed by sea';
  for (let k = 0; k < (W * W); k++) {
    if (isWalkable(m.tiles[k]) && !reach[k] && !(isle && isle[k])) return 'unreachable ground';
    if (m.ore[k] > 0 && !isWalkable(m.tiles[k])) return 'ore on unwalkable ground';
  }
  const fields = oreFields(m.ore, W).filter(f => f.length >= 5);
  if (fields.length < MIN_ORE_FIELDS || fields.length > (W > VAST_TILES_WIDEST ? MAX_ORE_FIELDS_CONTINENTAL : W > MAP_TILES_MAX_BALANCED ? MAX_ORE_FIELDS_VAST : big ? MAX_ORE_FIELDS_LARGE : MAX_ORE_FIELDS)) return `${fields.length} ore fields`;
  // One near each base, an expansion of each side's own, and one contested between them.
  const c0 = { x: s0.x + 1.5, y: s0.y + 1.5 };
  const c1 = { x: s1.x + 1.5, y: s1.y + 1.5 };
  const centres = fields.map(f => fieldCentre(f, W));
  if (!centres.some(p => dist(p, c0) < HOME_FIELD_RANGE)) return 'no ore field near the bases';
  if (centres.filter(p => dist(p, c0) < dist(p, c1) - 3).length < 2) return 'no expansion';
  if (!centres.some(p => Math.abs(dist(p, c0) - dist(p, c1)) < 3)) return 'no contested ore field';
  if (!secondRoute(m).length) return 'only one route between the bases';
  return null;
}

/**
 * The rules for a split map (fireline-maps-island-expanse-2.md), of any side count, given each base's
 * ground (`reaches`, one flood per base, in seat order): no base walks to another; ground no base
 * reaches is only real bodies of ground (NEUTRAL_MIN_GROUND, scaled) and holds no ore; every base has a
 * field near it and at least one more on its own ground.
 */
function splitProblem(m: GeneratedMap, reaches: Uint8Array[]): string | null {
  const W = m.w;
  const n = m.starts.length;
  const tileOf = (st: { x: number; y: number }) => (st.y + 1) * W + st.x + 1;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && reaches[i][tileOf(m.starts[j])]) return 'a split map with a way across on foot';
  const base = (W / (n === 2 ? MAP_W : MAP_SIZE_FOR[n as 3 | 4])) ** 2;
  const seen = new Uint8Array(W * W);
  for (let k = 0; k < W * W; k++) {
    const own = reaches.some(r => r[k]);
    if (m.ore[k] > 0 && (!isWalkable(m.tiles[k]) || !own)) return 'ore off every base\'s ground';
    if (own || seen[k] || !isWalkable(m.tiles[k])) continue;
    const body = flood(m.tiles, k, undefined, W);
    let size = 0;
    for (let j = 0; j < W * W; j++) if (body[j]) {
      seen[j] = 1;
      size++;
    }
    if (size < NEUTRAL_MIN_GROUND * base) return 'a pocket of ground no base reaches';
  }
  const fields = oreFields(m.ore, W).filter(f => f.length >= 5);
  for (let i = 0; i < n; i++) {
    const st = m.starts[i];
    const c = { x: st.x + 1.5, y: st.y + 1.5 };
    const mine = fields.filter(f => reaches[i][f[0]]);
    if (!mine.some(f => dist(fieldCentre(f, W), c) < HOME_FIELD_RANGE)) return 'no ore field near a base';
    if (mine.length < 2) return 'no expansion on a base\'s own ground';
  }
  const most = n === 2
    ? W > VAST_TILES_WIDEST ? MAX_ORE_FIELDS_CONTINENTAL : W > MAP_TILES_MAX_BALANCED ? MAX_ORE_FIELDS_VAST : W !== MAP_W ? MAX_ORE_FIELDS_LARGE : MAX_ORE_FIELDS
    : W > MAP_TILES_MAX_BALANCED ? 16 * n + 2 : 10 * n + 2;
  if (fields.length > most) return `${fields.length} ore fields`;
  return null;
}

// ---- Three and four sides (fireline-round4-design.md, workstream B) ---------------------------
//
// A battle of three or four sides is fought on a larger square map (MAP_SIZE_FOR): 80 tiles a side
// for three, 96 for four. The generator draws one wedge of the map, the part round side 0's base
// (a quarter for four sides, a third for three), and every other side's wedge is that one turned
// about the centre, so every side starts with the same ground, the same ore and the same distance
// to its rivals:
//  - four sides: a quarter turn, exactly (tile (x, y) matches (N-1-y, x)). Side 0 bottom left,
//    side 1 top right (opposite), side 2 bottom right, side 3 top left; in a 2 against 2 the
//    allies, sides 0 and 2, share the bottom of the map.
//  - three sides: a third of a turn, by the constants -0.5 and 0.8660254037844386, rounded to
//    tiles, so the match is close rather than exact (sidesFairness measures it, and sidesProblem
//    refuses a map whose sites differ by more than SIDES_TOLERANCE). The playing field is a disc;
//    the corners are rock. Side 0 bottom centre, side 1 upper right, side 2 upper left.
// Inside its wedge the drawing is also mirrored about the line from the centre through side 0's
// base, so a feature that reaches the edge of the wedge (a river, a ridge, a track to a
// neighbour) meets its turned copy on the other side of the edge.
//
// Every wedge holds: a clearing round the base, a home ore field in front of it, a track to the
// centre and a track to each neighbour, an ore field on the border with each neighbour (shared by
// the two), and a rich field in the centre shared by everyone. The type's features go on top.

/** cos(180 / sides degrees): how far out along a wedge's edge the track to a neighbour crosses it. */
const EDGE_COS: Record<3 | 4, number> = { 3: 0.5, 4: 0.7071067811865476 };
const ROT_C = -0.5;
const ROT_S = 0.8660254037844386;
/** The side whose base lies k turns round from side 0's (k = 0, 1, 2, 3). */
export const SEAT_AT_TURN: Record<3 | 4, (0 | 1 | 2 | 3)[]> = { 3: [0, 2, 1], 4: [0, 3, 1, 2] };
/** Three sides: the largest difference allowed between sites, as a share of the largest (buildable ground, home ore, walking distance to each rival). */
export const SIDES_TOLERANCE = 0.12;

interface Vec {
  dx: number;
  dy: number;
}

/** One turn round the centre, from a side's wedge to the next. */
function turn(n: 3 | 4, v: Vec): Vec {
  return n === 4 ? { dx: -v.dy, dy: v.dx } : { dx: ROT_C * v.dx - ROT_S * v.dy, dy: ROT_S * v.dx + ROT_C * v.dy };
}
/** One turn back. */
function unturn(n: 3 | 4, v: Vec): Vec {
  return n === 4 ? { dx: v.dy, dy: -v.dx } : { dx: ROT_C * v.dx + ROT_S * v.dy, dy: -ROT_S * v.dx + ROT_C * v.dy };
}
/** Whether a point (relative to the centre) lies in side 0's wedge: bottom left for four sides, bottom for three. */
function inWedge0(n: 3 | 4, v: Vec): boolean {
  return n === 4 ? v.dx <= 0 && v.dy >= 0 : v.dy > 0 && v.dx * v.dx <= 3 * v.dy * v.dy;
}

function generateSidesMap(seed: number, type: MapType, oreLevel: OreLevel, n: 3 | 4, size: MapSize = 'standard'): GeneratedMap {
  let last: GeneratedMap | null = null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const sub = (seed + Math.imul(attempt, 0x9e3779b1)) >>> 0;
    const m = draftSidesMap(sub, type, oreLevel, n, size);
    if (sidesProblem(m) === null) return m;
    last = m;
  }
  // A guard, as for two sides: every type passes within a few attempts on every seed swept.
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const m = draftSidesMap((seed + 0x51ed27 + attempt) >>> 0, 'plains', oreLevel, n, size);
    if (sidesProblem(m) === null) return m;
  }
  return last!;
}

/** One attempt at a map of three or four sides, before the checks. Exported for the harness. */
export function draftSidesMap(seed: number, type: MapType, oreLevel: OreLevel, n: 3 | 4, size: MapSize = 'standard'): GeneratedMap {
  // Round two: an Expanse is wider than other maps of its size (EXPANSE_SCALE).
  const S = mapTilesOf(size, n, type);
  // Round 5: larger maps stretch the same wedge by ks (1 on standard, where every number below is
  // exactly the original) and add fields; see the build log.
  const ks = S / MAP_SIZE_FOR[n];
  const split = splitType(type);
  const big = size !== 'standard';
  const sc = (v: number) => v * ks;
  const si = (v: number) => Math.round(v * ks);
  const NN = S * S;
  const C = S / 2;
  const rng = stream(seed);
  const at = (x: number, y: number) => y * S + x;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S;
  const t: string[] = new Array(NN).fill('g');
  const ore: number[] = new Array(NN).fill(0);
  /** The tile's mirror across side 0's axis (the line from the centre through its base). */
  const mirror = n === 3 ? (x: number, y: number) => at(S - 1 - x, y) : (x: number, y: number) => at(S - 1 - y, S - 1 - x);

  const lattice = (step: number) => {
    const gw = Math.ceil(S / step) + 2;
    const gh = Math.ceil(S / step) + 2;
    const g: number[] = [];
    for (let i = 0; i < gw * gh; i++) g.push(rng.float() * 2 - 1);
    return (x: number, y: number) => {
      const fx = x / step;
      const fy = y / step;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const sx = fx - x0;
      const sy = fy - y0;
      const ex = sx * sx * (3 - 2 * sx);
      const ey = sy * sy * (3 - 2 * sy);
      const v = (a: number, b: number) => g[b * gw + a];
      const top = v(x0, y0) * (1 - ex) + v(x0 + 1, y0) * ex;
      const bot = v(x0, y0 + 1) * (1 - ex) + v(x0 + 1, y0 + 1) * ex;
      return top * (1 - ey) + bot * ey;
    };
  };
  const wobble = (step: number) => {
    const g: number[] = [];
    for (let i = 0; i < Math.ceil((S * 1.5) / step) + 3; i++) g.push(rng.float() * 2 - 1);
    return (x: number) => {
      const f = Math.max(0, x) / step;
      const i = Math.floor(f);
      const s = f - i;
      const e = s * s * (3 - 2 * s);
      return g[i] * (1 - e) + g[i + 1] * e;
    };
  };

  // 1. Ground from noise, by type, then mirrored about side 0's axis.
  const P = TERRAIN[type];
  const lakes = lattice(11);
  const ridges = lattice(7);
  const woods = lattice(5);
  const soil = lattice(6);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const w = lakes(x, y);
      const r = ridges(x, y);
      const f = woods(x, y) + rng.float() * 0.25;
      let c = soil(x, y) > 0.3 ? 'd' : 'g';
      if (w < P.water) c = 'w';
      else if (Math.abs(r) < P.ridge && w > -0.2) c = 'r';
      else if (f > P.trees) c = 't';
      t[at(x, y)] = c;
    }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const k = at(x, y);
      const m = mirror(x, y);
      if (m < k) t[k] = t[m];
    }

  /** The mirrored brush. */
  const paint = (x: number, y: number, c: string) => {
    if (!inside(x, y)) return;
    const k = at(x, y);
    const m = mirror(x, y);
    t[k] = t[m] = c;
    if (!isWalkable(c)) ore[k] = ore[m] = 0;
  };
  const disc = (cx: number, cy: number, r: number, c: string, rough = 0) => {
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++)
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        const d = Math.sqrt((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2);
        if (d <= r + (rough ? (rng.float() - 0.5) * rough : 0)) paint(x, y, c);
      }
  };
  /** A dirt track (and its mirror), `half` tiles either side of a wobbling line, through whatever is in the way. */
  const carve = (ax: number, ay: number, bx: number, by: number, half = 1, sway = 0.7) => {
    const steps = Math.max(1, Math.round(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
    let wob = 0;
    for (let i = 0; i <= steps; i++) {
      wob = Math.max(-4, Math.min(4, wob + (rng.float() - 0.5) * 0.9));
      const fade = Math.min(1, i / 4, (steps - i) / 4);
      const x = Math.round(ax + ((bx - ax) * i) / steps + wob * sway * fade);
      const y = Math.round(ay + ((by - ay) * i) / steps - wob * sway * fade);
      for (let dy = -half; dy <= half; dy++)
        for (let dx = -half; dx <= half; dx++) {
          if (!inside(x + dx, y + dy)) continue;
          paint(x + dx, y + dy, carveTile(t[at(x + dx, y + dy)]));
          if (hazards) tracked[at(x + dx, y + dy)] = tracked[mirror(x + dx, y + dy)] = 1;
        }
    }
  };

  // 2. Side 0's base. Four sides: on the diagonal of the bottom-left quarter. Three: bottom centre
  // (the yard is three tiles wide, so its centre sits half a tile left of the axis).
  const sx = n === 4 ? rng.int(si(13), si(18)) : C - 2;
  const sy = n === 4 ? S - 3 - sx : S - rng.int(si(13), si(16));
  const yard0: Pt = { x: sx + 1.5, y: sy + 1.5 };
  /** Side 0's base on the axis, for laying out the wedge. */
  const b0: Pt = n === 4 ? yard0 : { x: C, y: yard0.y };
  const d = dist(b0, { x: C, y: C });
  const axis: Vec = { dx: (b0.x - C) / d, dy: (b0.y - C) / d };
  /** One edge of the wedge, as a direction from the centre (the mirror gives the other). */
  const edge: Vec = n === 4 ? { dx: 0, dy: 1 } : { dx: ROT_S, dy: 0.5 };
  /** Where the track to a neighbour crosses the edge between their wedges. */
  const rN = d * EDGE_COS[n];
  const cross: Pt = { x: C + edge.dx * rN, y: C + edge.dy * rN };
  const home: Pt = { x: b0.x - axis.dx * 11, y: b0.y - axis.dy * 11 };
  /** A tile's place relative to the edge ray: how far out along it, and how far off it. */
  const fromEdge = (x: number, y: number) => {
    const px = x + 0.5 - C;
    const py = y + 0.5 - C;
    return { along: px * edge.dx + py * edge.dy, off: Math.abs(px * edge.dy - py * edge.dx) };
  };
  const radius = (x: number, y: number) => Math.sqrt((x + 0.5 - C) ** 2 + (y + 0.5 - C) ** 2);

  // 2b. Vast maps: ruined cities in side 0's wedge (the mirror and the turn give every side the
  // same), before the type's features and the tracks; the ravines follow the tracks (3b).
  const hazards = sizeHasHazards(size);
  /** Tiles a track was carved through (and their mirrors), for the ravines. */
  const tracked = new Uint8Array(hazards ? NN : 0);
  /** Which side of the axis the edge lies: the sign of edge x axis. */
  const edgeSide = Math.sign(edge.dx * axis.dy - edge.dy * axis.dx) || 1;
  const brush: HazardBrush = {
    rng,
    at: (x, y) => (inside(x, y) ? t[at(x, y)] : 'w'),
    paint,
    // Inside the wedge, clear of its edges by a few tiles (the turned copies meet there), and
    // inside the playing disc for three sides.
    inRegion: p => {
      const v = { dx: p.x - C, dy: p.y - C };
      if (!inWedge0(n, v) || v.dx * v.dx + v.dy * v.dy > (C - 4) * (C - 4)) return false;
      const e = fromEdge(Math.floor(p.x), Math.floor(p.y));
      // And on the edge's side of the wedge's own axis, two tiles clear of it, so a ravine and
      // its mirror never cross into an X.
      const across = ((p.x - C) * axis.dy - (p.y - C) * axis.dx) * edgeSide;
      return e.off > 3 && across > 2;
    },
    keepOut: [
      { p: b0, r: CLEARING + 7 },
      { p: { x: C, y: C }, r: 10 },
      { p: home, r: 6 },
    ],
    pick: () => {
      // A point at a random place in the wedge: a direction between the axis and the edge
      // (the mirror covers the other half), a distance out from the centre.
      const u = rng.float();
      // The square root spreads the points evenly over the area, not crowded at the centre.
      const out = 10 + Math.sqrt(rng.float()) * (C - 14);
      const v = { dx: axis.dx * (1 - u) + edge.dx * u, dy: axis.dy * (1 - u) + edge.dy * u };
      const m = Math.sqrt(v.dx * v.dx + v.dy * v.dy) || 1;
      return { x: C + (v.dx / m) * out, y: C + (v.dy / m) * out };
    },
    track: (x, y) => inside(x, y) && tracked[at(x, y)] === 1,
  };
  if (hazards) layRuins(brush, size === 'continental' ? CONTINENTAL_HAZARDS_SIDES : VAST_HAZARDS_SIDES[n]);

  // 3. The type's own features.
  let half = 1;
  if (type === 'river') {
    // A river down each edge of the wedge, from near the centre to the map's edge: neighbours are
    // across water from each other. They cross at the track's ford, at an outer ford, or through
    // the centre, an island of ore every side reaches by its own track.
    const wob = wobble(9);
    const outer = rN + rng.int(si(10), si(14));
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const e = fromEdge(x, y);
        if (e.along < 6) continue;
        const width = 1.6 + wob(e.along) * 0.6;
        const ford = e.along >= outer && e.along < outer + 3;
        if (e.off < width) paint(x, y, ford ? 'd' : 'w');
        else if (e.off < width + 1.2 && t[at(x, y)] !== 'w') paint(x, y, 'd');
      }
    disc(C, C, 4, 'g', 0.6);
  } else if (type === 'highlands') {
    // Ridges down each edge of the wedge and an arc across it between the base and the centre:
    // the tracks cut passes through them, and one more pass opens each edge further out.
    const wob = wobble(8);
    const pass = rN + rng.int(si(8), si(12));
    const arc = d * (0.5 + rng.float() * 0.1);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const e = fromEdge(x, y);
        if (e.along >= 5 && e.off < 1.3 + wob(e.along) * 0.5 && !(e.along >= pass && e.along < pass + 3)) paint(x, y, 'r');
        if (Math.abs(radius(x, y) - arc) < 1.1 && inWedge0(n, { dx: x + 0.5 - C, dy: y + 0.5 - C })) paint(x, y, 'r');
      }
  } else if (type === 'lakes') {
    const count = Math.round(rng.int(2, 4) * ks * ks);
    for (let placed = 0, tries = 0; placed < count && tries < 60 * ks * ks; tries++) {
      const r = 2.5 + rng.float() * 3;
      const u = rng.float();
      const out = 8 + rng.float() * (d + 4);
      const v = { dx: axis.dx * (1 - u) + edge.dx * u, dy: axis.dy * (1 - u) + edge.dy * u };
      const m = Math.sqrt(v.dx * v.dx + v.dy * v.dy);
      const p = { x: C + (v.dx / m) * out, y: C + (v.dy / m) * out };
      if (dist(p, b0) < CLEARING + r + 2 || dist(p, home) < r + 5 || dist(p, { x: C, y: C }) < r + 5) continue;
      disc(p.x, p.y, r, 'w', 1.2);
      placed++;
    }
  } else if (type === 'coast') {
    // An inland sea round a central island: every side's shore faces its neighbours across the
    // water. The tracks to the centre, carved below, cross it as causeways.
    const inner = sc(5.5);
    const outer = d - CLEARING - (n === 4 ? 6 : 4);
    const shore = wobble(6);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const r = radius(x, y);
        const e = fromEdge(x, y);
        const wob = shore(Math.max(0, e.along + S / 2)) * 1.2;
        if (r >= inner + wob * 0.4 && r <= outer + wob) paint(x, y, 'w');
      }
  } else if (type === 'island') {
    // fireline-maps-island-expanse.md: coast's inland sea with no causeway, so the central island
    // and its Arsenal are reached only by sea or air.
    const inner = sc(ISLAND_RADIUS);
    const outer = d - CLEARING - (n === 4 ? 6 : 4);
    const shore = wobble(6);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const r = radius(x, y);
        const e = fromEdge(x, y);
        const wob = shore(Math.max(0, e.along + S / 2)) * 1.2;
        if (r <= outer + wob) paint(x, y, r <= inner ? (r > inner - 1 ? 'd' : 'g') : 'w');
        // Round two: a channel down the edge between neighbours, from the inland sea to the map's edge,
        // so every side holds a peninsula of its own (split).
        else if (split && e.along > 0 && e.off < 2.8 + wob * 0.3) paint(x, y, 'w');
        else if (split && e.along > 0 && e.off < 3.8 + wob * 0.3 && t[at(x, y)] !== 'w') paint(x, y, 'd');
      }
  } else if (type === 'expanse') {
    // Walls round the middle and across the way from each base to it, open only near the edges
    // between wedges: every march to the centre goes the long way round.
    const ring = d * 0.38;
    const wall = d * 0.62;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const r = radius(x, y);
        const e = fromEdge(x, y);
        // Round two (split): the walls closed, and a wall down each edge between neighbours from the
        // outer wall to the map's edge, so every base stands on a plateau of its own.
        if (split) {
          if (e.along > 0 && e.off < 1.6 && r > wall - 1.5) paint(x, y, 'r');
          if (!inWedge0(n, { dx: x + 0.5 - C, dy: y + 0.5 - C })) continue;
          if (Math.abs(r - ring) < 1.1 || Math.abs(r - wall) < 1.6) paint(x, y, 'r');
          continue;
        }
        if (e.off < 3.5) continue;
        if (!inWedge0(n, { dx: x + 0.5 - C, dy: y + 0.5 - C })) continue;
        if (Math.abs(r - ring) < 1.1 || Math.abs(r - wall) < 1.1) paint(x, y, 'r');
      }
    if (split) {
      // The neutral upland between the walls: crags and tarns, reached only by air.
      const crags = Math.round(3 * ks * ks);
      for (let i = 0; i < crags; i++) {
        const u = rng.float();
        const out = ring + 2 + rng.float() * (wall - ring - 4);
        const v = { dx: axis.dx * (1 - u) + edge.dx * u, dy: axis.dy * (1 - u) + edge.dy * u };
        const m = Math.sqrt(v.dx * v.dx + v.dy * v.dy) || 1;
        disc(C + (v.dx / m) * out, C + (v.dy / m) * out, 1 + rng.float() * 1.5, rng.float() < 0.65 ? 'r' : 'w', 0.8);
      }
    }
  } else if (type === 'canyon') {
    // A ring of cliffs between the bases and the centre, cut only by the tracks, made wide.
    const inner = sc(7 + rng.float() * 2);
    const outerR = d - CLEARING - 1.5;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const r = radius(x, y);
        if (r >= inner && r <= outerR) paint(x, y, 'r');
      }
    half = 2;
  }
  // Tracks: to the centre and to each neighbour (the mirror gives the other). The Island has no
  // causeway to its centre and the Expanse no straight road.
  if (type !== 'island' && type !== 'expanse') carve(b0.x, b0.y, C, C, half, 0.4);
  // Round two: a split map has no road to a neighbour either.
  if (!split) carve(b0.x, b0.y, cross.x, cross.y, half);
  if (type === 'canyon') carve(cross.x, cross.y, C + edge.dx * 4, C + edge.dy * 4, half);
  // 3b. Vast maps: the ravines, bridging every track they cross.
  if (hazards) layRavines(brush, size === 'continental' ? CONTINENTAL_HAZARDS_SIDES : VAST_HAZARDS_SIDES[n]);

  // 4. Clear, buildable ground round the base.
  disc(b0.x, b0.y, CLEARING, 'g');

  // 5. Ore, on land only: the centre, the home field, and a field on the border with each neighbour.
  const lv = ORE_LEVELS[oreLevel];
  const extra = type === 'plains' ? 1 : 0;
  const field = (c: Pt, size: number, rich: number) => {
    const r = size + lv.radius + extra;
    for (let y = Math.floor(c.y - r - 1); y <= Math.ceil(c.y + r + 1); y++)
      for (let x = Math.floor(c.x - r - 1); x <= Math.ceil(c.x + r + 1); x++) {
        if (!inside(x, y)) continue;
        const dd = Math.sqrt((x + 0.5 - c.x) ** 2 + (y + 0.5 - c.y) ** 2);
        if (dd > r + rng.float() * 0.8 - 0.4) continue;
        const k = at(x, y);
        if (!oreGround(t[k])) continue;
        if (t[k] === 't') paint(x, y, 'g');
        const amount = Math.round((ORE_TILE_MAX * rich * lv.amount * (1.15 - dd / (r + 1)) * (0.75 + rng.float() * 0.25)) / 10) * 10;
        ore[k] = ore[mirror(x, y)] = Math.max(60, Math.min(ORE_TILE_MAX, amount));
      }
  };
  // The Island's centre is the Arsenal's, out of every Hauler's reach.
  if (type !== 'island' && !split) field({ x: C, y: C }, 3.5, 1.1);
  field(home, 3.5, 1);
  const out = rN + 7;
  if (!split) field({ x: C + edge.dx * out, y: C + edge.dy * out }, 3, 0.95);
  else {
    // Round two (split): no shared ground for a border field, so two more fields on the base's own
    // ground instead: behind it, and beside it toward the edge (the mirror makes each a pair).
    field(n === 4 ? { x: b0.x + axis.dx * 11, y: b0.y + axis.dy * 11 } : { x: b0.x + 12, y: b0.y + 2 }, 3, 0.95);
    const side = { x: b0.x - axis.dx * 3 + axis.dy * edgeSide * 12, y: b0.y - axis.dy * 3 - axis.dx * edgeSide * 12 };
    field(side, 3, 0.95);
  }
  if (big && !split) {
    // Larger maps: a second home field behind the base, an expansion half way to the centre, and
    // a second field on each border further out. The turn copies them to every side.
    // Behind: four sides, toward the map's corner; three sides, beside the base (the mirror makes it a pair).
    field(n === 4 ? { x: b0.x + axis.dx * 11, y: b0.y + axis.dy * 11 } : { x: b0.x + 12, y: b0.y + 2 }, 3, 0.95);
    const midway = d * 0.5;
    field({ x: C + axis.dx * midway + axis.dy * 6, y: C + axis.dy * midway - axis.dx * 6 }, 3, 1);
    const out2 = Math.min(out + sc(12), C - 7);
    field({ x: C + edge.dx * out2, y: C + edge.dy * out2 }, 3, 1);
    if (size === 'vast' || size === 'continental') {
      // Vast: two more expansions in the wedge, between the axis and the edge, and a third field
      // on each border, further out again.
      for (const [u, f] of [
        [0.35, 0.72],
        [0.6, 0.38],
      ]) {
        const v = { dx: axis.dx * (1 - u) + edge.dx * u, dy: axis.dy * (1 - u) + edge.dy * u };
        const m = Math.sqrt(v.dx * v.dx + v.dy * v.dy) || 1;
        field({ x: C + (v.dx / m) * d * f, y: C + (v.dy / m) * d * f }, 3, 1);
      }
      const out3 = Math.min(out2 + sc(10), C - 7);
      if (out3 > out2 + 8) field({ x: C + edge.dx * out3, y: C + edge.dy * out3 }, 3, 1);
    }
  }

  // 6. The map: every tile copies the tile it turns back onto in side 0's wedge. Three sides: the
  // corners outside the disc are rock.
  const T: string[] = new Array(NN);
  const O: number[] = new Array(NN).fill(0);
  const rim = (C - 1) * (C - 1);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const k = at(x, y);
      let v: Vec = { dx: x + 0.5 - C, dy: y + 0.5 - C };
      if (n === 3 && v.dx * v.dx + v.dy * v.dy > rim) {
        T[k] = 'r';
        continue;
      }
      for (let i = 0; i < n && !inWedge0(n, v); i++) v = unturn(n, v);
      const qx = Math.max(0, Math.min(S - 1, Math.floor(C + v.dx)));
      const qy = Math.max(0, Math.min(S - 1, Math.floor(C + v.dy)));
      T[k] = t[at(qx, qy)];
      O[k] = ore[at(qx, qy)];
    }

  // 7. The sites: side 0's yard turned round the centre. Each yard and the ring round it is clear.
  const starts: Pt[] = new Array(n);
  let v: Vec = { dx: yard0.x - C, dy: yard0.y - C };
  for (let i = 0; i < n; i++) {
    starts[SEAT_AT_TURN[n][i]] = { x: Math.round(C + v.dx - 1.5), y: Math.round(C + v.dy - 1.5) };
    v = turn(n, v);
  }
  // Turning by a third rounds to tiles, so the clearing is laid again round every site: land
  // within CLEARING of the yard's centre becomes open ground (keeping any ore), and the yard and
  // the ring round it are bare.
  for (const st of starts)
    for (let y = st.y - 9; y < st.y + 12; y++)
      for (let x = st.x - 9; x < st.x + 12; x++) {
        if (!inside(x, y)) continue;
        const k = at(x, y);
        const dd = Math.sqrt((x + 0.5 - (st.x + 1.5)) ** 2 + (y + 0.5 - (st.y + 1.5)) ** 2);
        if (x >= st.x - 1 && x < st.x + 4 && y >= st.y - 1 && y < st.y + 4) {
          T[k] = 'g';
          O[k] = 0;
        } else if (dd <= CLEARING && T[k] !== 'g') T[k] = 'g';
      }

  // 7b. Vast maps: a bridge left with no ravine beside it, here or by the turn's rounding, is dirt.
  if (hazards) settleBridges(T, S);

  // 8. Anything a unit cannot reach from side 0's base becomes rock, and loses its ore; but the
  // Island's central island stays.
  const reach = floodOf(T, S, at(starts[0].x + 1, starts[0].y + 1));
  const isle = type === 'island' ? floodOf(T, S, at(Math.floor(C), Math.floor(C))) : null;
  // Round two (split): each base's own ground, and every real body of ground none reaches, kept without ore.
  const reaches = split ? starts.map(st => floodOf(T, S, at(st.x + 1, st.y + 1))) : [reach];
  const neutral = split ? keepNeutral(T, S, reaches, NEUTRAL_MIN_GROUND * ks * ks) : null;
  for (let k = 0; k < NN; k++) {
    const own = reaches.some(r => r[k]);
    if (!own && !isle?.[k] && !neutral?.[k] && isWalkable(T[k])) {
      T[k] = 'r';
      O[k] = 0;
    }
    if (split && !own) O[k] = 0;
  }
  return { w: S, h: S, tiles: T.join(''), ore: O, starts, ...(split ? { split: true as const } : {}) };
}

/** Walkable tiles reachable from `from` on a map `w` tiles square, four ways. */
function floodOf(t: string[] | string, w: number, from: number): Uint8Array {
  const reach = new Uint8Array(w * w);
  if (!isWalkable(t[from])) return reach;
  const q: number[] = [from];
  reach[from] = 1;
  while (q.length) {
    const k = q.pop()!;
    const x = k % w;
    const y = (k / w) | 0;
    if (x > 0) visit(k - 1);
    if (x < w - 1) visit(k + 1);
    if (y > 0) visit(k - w);
    if (y < w - 1) visit(k + w);
  }
  return reach;
  function visit(nk: number) {
    if (reach[nk] || !isWalkable(t[nk])) return;
    reach[nk] = 1;
    q.push(nk);
  }
}

/**
 * Length of the shortest walk between two tiles of a map `w` tiles square, eight ways without
 * cutting corners (as units path), diagonal steps counting the square root of 2; -1 if none.
 */
function walkSteps(t: string, w: number, a: number, b: number): number {
  const total = w * w;
  const g = new Float64Array(total).fill(Infinity);
  const done = new Uint8Array(total);
  g[a] = 0;
  // A binary heap of tile indices, ordered by g.
  const heap: number[] = [a];
  const swap = (i: number, j: number) => {
    const x = heap[i];
    heap[i] = heap[j];
    heap[j] = x;
  };
  const push = (k: number) => {
    heap.push(k);
    for (let i = heap.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (g[heap[i]] >= g[heap[p]]) break;
      swap(i, p);
      i = p;
    }
  };
  const pop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && g[heap[l]] < g[heap[m]]) m = l;
        if (r < heap.length && g[heap[r]] < g[heap[m]]) m = r;
        if (m === i) break;
        swap(i, m);
        i = m;
      }
    }
    return top;
  };
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < w && isWalkable(t[y * w + x]);
  while (heap.length) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    if (k === b) return g[b];
    const x = k % w;
    const y = (k / w) | 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || !open(x + dx, y + dy)) continue;
        if (dx && dy && (!open(x + dx, y) || !open(x, y + dy))) continue;
        const nk = (y + dy) * w + x + dx;
        const ng = g[k] + (dx && dy ? Math.SQRT2 : 1);
        if (ng < g[nk]) {
          g[nk] = ng;
          push(nk);
        }
      }
  }
  return -1;
}

/** Ore fields (8-connected groups of ore tiles) on a map `w` tiles square, each as its tiles' centre and size. */
export function fieldsOf(oreList: number[], w: number): { x: number; y: number; size: number }[] {
  const seen = new Uint8Array(w * w);
  const out: { x: number; y: number; size: number }[] = [];
  for (let k = 0; k < w * w; k++) {
    if (seen[k] || oreList[k] <= 0) continue;
    let sx = 0;
    let sy = 0;
    let size = 0;
    const q = [k];
    seen[k] = 1;
    while (q.length) {
      const c = q.pop()!;
      const x = c % w;
      const y = (c / w) | 0;
      sx += x + 0.5;
      sy += y + 0.5;
      size++;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= w) continue;
          const nk = ny * w + nx;
          if (seen[nk] || oreList[nk] <= 0) continue;
          seen[nk] = 1;
          q.push(nk);
        }
    }
    out.push({ x: sx / size, y: sy / size, size });
  }
  return out;
}

/** What each site of a map of three or four sides gets: the measure of how fair it is. */
export interface SidesFairness {
  /** Buildable tiles within 8 of each yard's centre. */
  ground: number[];
  /** Ore (credits' worth) within HOME_FIELD_RANGE of each yard's centre. */
  homeOre: number[];
  /** Walking distance in tiles from each site to each other: walk[a][b]. */
  walk: number[][];
}

export function sidesFairness(m: GeneratedMap): SidesFairness {
  const w = m.w;
  const ground = m.starts.map(st => {
    let c = 0;
    for (let y = st.y + 1 - 8; y <= st.y + 1 + 8; y++)
      for (let x = st.x + 1 - 8; x <= st.x + 1 + 8; x++) {
        if (x < 0 || y < 0 || x >= w || y >= w) continue;
        if (x >= st.x && x < st.x + 3 && y >= st.y && y < st.y + 3) continue;
        const k = y * w + x;
        if (isWalkable(m.tiles[k]) && m.ore[k] === 0) c++;
      }
    return c;
  });
  const homeOre = m.starts.map(st => {
    let c = 0;
    for (let k = 0; k < w * w; k++)
      if (m.ore[k] > 0 && Math.hypot((k % w) + 0.5 - (st.x + 1.5), ((k / w) | 0) + 0.5 - (st.y + 1.5)) < HOME_FIELD_RANGE) c += m.ore[k];
    return c;
  });
  const centre = (st: { x: number; y: number }) => (st.y + 1) * w + st.x + 1;
  const walk = m.starts.map(a => m.starts.map(b => (a === b ? 0 : walkSteps(m.tiles, w, centre(a), centre(b)))));
  return { ground, homeOre, walk };
}

/** (largest - smallest) / largest. */
export const spreadOf = (xs: number[]): number => {
  const hi = Math.max(...xs);
  return hi > 0 ? (hi - Math.min(...xs)) / hi : 0;
};

/** What is wrong with a map of three or four sides, or null if it meets every rule above. */
export function sidesProblem(m: GeneratedMap): string | null {
  const n = m.starts.length;
  if (n !== 3 && n !== 4) return 'wrong number of sides';
  const S = m.w;
  if (!mapWidthsFor(n).includes(S) || m.h !== S || m.tiles.length !== S * S || m.ore.length !== S * S) return 'wrong size';
  const big = S !== MAP_SIZE_FOR[n];
  const at = (x: number, y: number) => y * S + x;
  if (n === 4) {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const k = at(x, y);
        const r = at(S - 1 - y, x);
        if (m.tiles[k] !== m.tiles[r] || m.ore[k] !== m.ore[r]) return 'not symmetric';
      }
    const seats = SEAT_AT_TURN[4];
    for (let i = 0; i < 4; i++) {
      const a = m.starts[seats[i]];
      const b = m.starts[seats[(i + 1) % 4]];
      if (b.x !== S - 3 - a.y || b.y !== a.x) return 'starts not turned';
    }
  }
  const st0 = m.starts[0];
  if (st0.y + 1.5 < S / 2) return 'side 0 must start in the bottom half';
  for (const st of m.starts) if (Math.abs(st.y + 1.5 - S / 2) < 4) return 'a site sits across the middle of the map';
  for (const st of m.starts)
    for (let y = st.y; y < st.y + 3; y++)
      for (let x = st.x; x < st.x + 3; x++) {
        if (x < 0 || y < 0 || x >= S || y >= S) return 'yard off the map';
        const k = at(x, y);
        if (!isWalkable(m.tiles[k]) || m.ore[k] > 0) return 'yard not on clear ground';
      }
  const reach = floodOf(m.tiles, S, at(st0.x + 1, st0.y + 1));
  if (m.split) {
    const own = splitProblem(m, m.starts.map(st => floodOf(m.tiles, S, at(st.x + 1, st.y + 1))));
    if (own) return own;
    const fair = sidesFairness(m);
    if (fair.ground.some(g => g < MIN_BASE_GROUND)) return 'too little buildable ground by a base';
    if (spreadOf(fair.ground) > SIDES_TOLERANCE) return 'buildable ground differs between sites';
    if (spreadOf(fair.homeOre) > SIDES_TOLERANCE) return 'home ore differs between sites';
    return null;
  }
  for (const st of m.starts) if (!reach[at(st.x + 1, st.y + 1)]) return 'bases not connected';
  // The Island map's central island, ringed by water, is the one ground off every road.
  const isle = centralIsland(m.tiles, S, reach);
  if (isle === 'bad') return 'unreachable ground';
  for (let k = 0; k < S * S; k++) {
    if (isWalkable(m.tiles[k]) && !reach[k] && !isle?.[k]) return 'unreachable ground';
    if (m.ore[k] > 0 && !isWalkable(m.tiles[k])) return 'ore on unwalkable ground';
  }
  const fields = fieldsOf(m.ore, S).filter(f => f.size >= 5);
  if (fields.length < n + 1 || fields.length > (S > MAP_TILES_MAX_BALANCED ? 16 * n + 2 : big ? 10 * n + 2 : 3 * n + 2)) return `${fields.length} ore fields`;
  const centres = m.starts.map(st => ({ x: st.x + 1.5, y: st.y + 1.5 }));
  for (const c of centres) if (!fields.some(f => dist(f, c) < HOME_FIELD_RANGE)) return 'no ore field near a base';
  const contested = fields.some(f => {
    const ds = centres.map(c => dist(f, c)).sort((a, b) => a - b);
    return ds[0] > HOME_FIELD_RANGE && ds[1] - ds[0] < 3;
  });
  if (!contested) return 'no contested ore field';
  const fair = sidesFairness(m);
  if (fair.ground.some(g => g < MIN_BASE_GROUND)) return 'too little buildable ground by a base';
  if (spreadOf(fair.ground) > SIDES_TOLERANCE) return 'buildable ground differs between sites';
  if (spreadOf(fair.homeOre) > SIDES_TOLERANCE) return 'home ore differs between sites';
  // Every pair of sites connected; with three, every pair about the same walk apart.
  const pairs: number[] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) pairs.push(fair.walk[a][b]);
  if (pairs.some(p => p < 0)) return 'bases not connected';
  if (n === 3 && spreadOf(pairs) > SIDES_TOLERANCE) return 'walking distances differ between sites';
  return null;
}

// ---- Round 5: where the ore was (fireline-round5-design.md, workstream B) ---------------------

const bedCache = new Map<string, Int32Array>();

/**
 * The tiles of a skirmish battle's map that held ore when the battle began, as tile indices in
 * order: the beds ore spreads back over on large and huge maps (ORE_SPREAD_TICKS). Drawn again
 * from the generator, which is pure, so nothing new is kept on the state and old saves need no
 * migration; remembered here by setup and seed (a cache, never part of the result). Null without
 * a skirmish setup.
 */
export function oreBed(s: Pick<GameState, 'seedText' | 'setup' | 'mapType' | 'mapW'>): Int32Array | null {
  if (!s.setup || !s.mapType || typeof s.seedText !== 'string') return null;
  // The map was drawn from the seed the battle began with (createInitialState), not s.rngSeed,
  // which is the battle's running random stream and moves on with every roll.
  const seed = seedFromString(s.seedText);
  const size = s.setup.size ?? 'standard';
  // A player-made map (customMap.ts): its own ore, as stored in the setup.
  if (s.setup.custom) {
    const list: number[] = [];
    for (let k = 0; k < s.setup.custom.ore.length; k++) if (s.setup.custom.ore[k] !== '0') list.push(k);
    return Int32Array.from(list);
  }
  const key = `${seed}|${s.mapType}|${s.setup.ore}|${s.setup.sides}|${size}`;
  let bed = bedCache.get(key);
  if (!bed) {
    const m = generateSkirmishMap(seed, s.mapType, s.setup.ore, s.setup.sides, size);
    const list: number[] = [];
    if (m.w === s.mapW) for (let k = 0; k < m.ore.length; k++) if (m.ore[k] > 0) list.push(k);
    bed = Int32Array.from(list);
    if (bedCache.size >= 16) bedCache.delete(bedCache.keys().next().value!);
    bedCache.set(key, bed);
  }
  return bed;
}

/**
 * Round 5, large and huge maps: every tile of an ore bed (where ore lay when the battle began) that
 * is empty, walkable, has nothing standing on it and touches a tile with ore (eight ways) regains
 * ORE_SPREAD_AMOUNT. One ring per pass: tiles that regain ore this pass do not count as neighbours
 * until the next.
 */
export function spreadOre(s: GameState, occ: Int32Array): void {
  const bed = oreBed(s);
  if (!bed) return;
  const W = s.mapW;
  const H = s.mapH;
  const grow: number[] = [];
  for (let i = 0; i < bed.length; i++) {
    const k = bed[i];
    if (s.ore[k] > 0 || occ[k] !== 0 || !isWalkable(s.tiles[k])) continue;
    const x = k % W;
    const y = (k / W) | 0;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((dx || dy) && nx >= 0 && ny >= 0 && nx < W && ny < H && s.ore[ny * W + nx] > 0) {
          near = true;
          break;
        }
      }
    if (near) grow.push(k);
  }
  for (const k of grow) s.ore[k] = ORE_SPREAD_AMOUNT;
}
