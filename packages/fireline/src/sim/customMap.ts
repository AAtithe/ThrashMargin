/**
 * Player-made maps (2026-12-10; the map editor, src/pages/MapEditor.tsx). A custom map rides in the
 * skirmish setup and is held to exactly the rules every generated two-sided map must pass
 * (mapProblem): point symmetric, both yards on clear ground with room to build, bases connected by
 * at least two routes, no stranded ground, ore only on walkable ground, home, expansion and
 * contested fields. So a custom battle is as fair as a generated one, and a hand-edited setup that
 * breaks a rule is simply dropped (normaliseSetup) rather than trusted.
 *
 * Pure: no clock, no dice.
 */
import { isWalkable, type GeneratedMap } from './map';
import { mapProblem } from './maps';
import { MAP_H, MAP_W, ORE_TILE_MAX, type CustomMapSpec } from './rules';

/** The ground a custom map may use; the vast-only tiles (ravines, ruins) stay with the vast generator. */
export const CUSTOM_TILES = ['g', 'd', 'w', 'r', 't'] as const;
export type CustomTile = (typeof CUSTOM_TILES)[number];
/** Ore is stored in steps of this much (one base-36 digit a tile, '0' to 'a'). */
export const ORE_STEP = 50;
export const ORE_STEPS = Math.floor(ORE_TILE_MAX / ORE_STEP);
export const CUSTOM_NAME_MAX = 40;
const N = MAP_W * MAP_H;

/** The tile that mirrors k (rotated 180 degrees about the centre). */
export const mirrorOf = (k: number): number => N - 1 - k;
/** Side 1's yard, from side 0's (a yard is three tiles square). */
export const mirrorStart = (st: { x: number; y: number }) => ({ x: MAP_W - 1 - (st.x + 2), y: MAP_H - 1 - (st.y + 2) });

export const oreChar = (amount: number): string => Math.max(0, Math.min(ORE_STEPS, Math.round(amount / ORE_STEP))).toString(36);
export const oreAmount = (c: string): number => {
  const n = parseInt(c, 36);
  return Number.isFinite(n) && n >= 0 && n <= ORE_STEPS ? n * ORE_STEP : 0;
};

export function cleanMapName(raw: unknown): string {
  const t = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, CUSTOM_NAME_MAX) : '';
  return t || 'Custom map';
}

/** The shape alone: right lengths, known codes, a yard on the map. Null if it is not a custom map at all. */
export function customShape(raw: unknown): CustomMapSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<CustomMapSpec>;
  if (typeof r.tiles !== 'string' || r.tiles.length !== N || typeof r.ore !== 'string' || r.ore.length !== N) return null;
  if (!/^[gdwrt]+$/.test(r.tiles) || !/^[0-9a]+$/.test(r.ore)) return null;
  const st = r.start;
  if (!st || !Number.isInteger(st.x) || !Number.isInteger(st.y) || st.x < 0 || st.y < 0 || st.x + 3 > MAP_W || st.y + 3 > MAP_H) return null;
  return { name: cleanMapName(r.name), tiles: r.tiles, ore: r.ore, start: { x: st.x, y: st.y } };
}

export function toGenerated(c: CustomMapSpec): GeneratedMap {
  const ore = new Array<number>(N);
  for (let k = 0; k < N; k++) ore[k] = oreAmount(c.ore[k]);
  return { w: MAP_W, h: MAP_H, tiles: c.tiles, ore, starts: [{ ...c.start }, mirrorStart(c.start)] };
}

/** A generated two-sided standard map as a custom one: the editor's starting point. Ore is rounded to its steps. */
export function fromGenerated(m: GeneratedMap, name: string): CustomMapSpec {
  let tiles = '';
  let ore = '';
  for (let k = 0; k < N; k++) {
    const t = (CUSTOM_TILES as readonly string[]).includes(m.tiles[k]) ? m.tiles[k] : isWalkable(m.tiles[k]) ? 'g' : 'r';
    tiles += t;
    // Ore never rounds to nothing, so a generated field keeps every tile it had.
    ore += m.ore[k] > 0 ? oreChar(Math.max(ORE_STEP, m.ore[k])) : '0';
  }
  return { name: cleanMapName(name), tiles, ore, start: { ...m.starts[0] } };
}

/** Why this map cannot be played, in words for the editor, or null when it passes every rule. */
export function customProblem(raw: unknown): string | null {
  const c = customShape(raw);
  if (!c) return 'not a 64 by 64 map';
  const p = mapProblem(toGenerated(c));
  return p === null ? null : (PROBLEM_WORDS[p] ?? p);
}

/** The setup's custom map, or null when it has none or it breaks a rule. */
export function validCustom(raw: unknown): CustomMapSpec | null {
  const c = customShape(raw);
  return c && mapProblem(toGenerated(c)) === null ? c : null;
}

const PROBLEM_WORDS: Record<string, string> = {
  'not symmetric': 'The two halves differ: paint with the mirror on.',
  'starts not mirrored': 'The yards are not mirrored.',
  'side 0 must start in the bottom half, side 1 in the top': 'Your yard must be in the bottom half of the map.',
  'yard off the map': 'A yard is off the map.',
  'yard not on clear ground': 'A yard stands on water, rock, trees or ore.',
  'too little buildable ground by a base': 'Too little open ground around a yard to build a base.',
  'bases not connected': 'No route on land between the two yards.',
  'unreachable ground': 'Some open ground cannot be reached from the yards: fill it or open a way in.',
  'ore on unwalkable ground': 'Ore lies on water, rock or trees.',
  'no ore field near the bases': 'No ore field near the yards.',
  'no expansion': 'Each side needs a second ore field nearer its own yard.',
  'no contested ore field': 'No ore field halfway between the yards.',
  'only one route between the bases': 'Only one route between the yards: open a second.',
};

/** Paint one tile and its mirror (the editor's brush). Ore on ground that cannot hold it is cleared. */
export function paintTile(c: CustomMapSpec, k: number, tile: CustomTile | null, ore: number | null): CustomMapSpec {
  return paintTiles(c, [k], tile, ore);
}

/** Paint several tiles and their mirrors at once; the same object when nothing changes. */
export function paintTiles(c: CustomMapSpec, ks: number[], tile: CustomTile | null, ore: number | null): CustomMapSpec {
  const t = c.tiles.split('');
  const o = c.ore.split('');
  for (const k of ks) {
    if (!Number.isInteger(k) || k < 0 || k >= N) continue;
    for (const i of k === mirrorOf(k) ? [k] : [k, mirrorOf(k)]) {
      if (tile) t[i] = tile;
      if (ore !== null) o[i] = oreChar(ore);
      if (!isWalkable(t[i])) o[i] = '0';
    }
  }
  const tiles = t.join('');
  const oreS = o.join('');
  return tiles === c.tiles && oreS === c.ore ? c : { ...c, tiles, ore: oreS };
}

/** A blank field of grass with side 0's yard at the generator's usual place. Fails the rules until it has ore. */
export function blankMap(name: string): CustomMapSpec {
  return { name: cleanMapName(name), tiles: 'g'.repeat(N), ore: '0'.repeat(N), start: { x: 6, y: MAP_H - 10 } };
}
