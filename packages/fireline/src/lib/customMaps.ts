/**
 * The player's own maps (the map editor, 2026-12-10), kept in this browser under fl_maps. A map
 * reaches the server only inside a battle's setup, where normaliseSetup checks it again; nothing
 * here is trusted by the battle.
 */
import { customShape } from '../sim/customMap';
import type { CustomMapSpec } from '../sim/rules';

const KEY = 'fl_maps';
export const SAVED_MAPS_MAX = 24;

export interface SavedMap extends CustomMapSpec {
  id: string;
  /** When it was last saved, for ordering; set by the caller (Date.now in the page, never in the sim). */
  savedAt: number;
}

export function readMaps(): SavedMap[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const out: SavedMap[] = [];
    for (const r of raw) {
      const c = customShape(r);
      if (c && typeof r.id === 'string' && r.id) out.push({ ...c, id: r.id.slice(0, 40), savedAt: Number(r.savedAt) || 0 });
    }
    return out.sort((a, b) => b.savedAt - a.savedAt).slice(0, SAVED_MAPS_MAX);
  } catch {
    return [];
  }
}

function writeMaps(list: SavedMap[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, SAVED_MAPS_MAX)));
    return true;
  } catch {
    return false;
  }
}

/** Saves (or replaces by id) a map; false when storage is blocked or full. */
export function saveMap(m: SavedMap): boolean {
  return writeMaps([m, ...readMaps().filter(x => x.id !== m.id)]);
}

export function deleteMap(id: string): boolean {
  return writeMaps(readMaps().filter(x => x.id !== id));
}

/** The map as a setup carries it (no id or date). */
export const asSpec = (m: CustomMapSpec): CustomMapSpec => ({ name: m.name, tiles: m.tiles, ore: m.ore, start: { ...m.start } });
