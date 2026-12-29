/** The house of 1484 on its way to its row on the server (eveHouse.ts): for the lobby that begins it, and for whoever opens a row that was left waiting. */
import { packState } from '../sim/pack';
import { authHeaders } from '../lib/api';
import { readJson } from '../lib/apiReply';
import type { SaveOutcome } from '../lib/saveQueue';
import type { GameState } from '../sim/types';

/** How long the house of 1484 may take on its way to the server before it is taken to be lost. */
const HOUSE_MS = 45_000;
/** The house, put in its row, and waited for. The save queue does the rest from the version this gives. */
export async function putHouse(endpoint: string, s: GameState, version: number | undefined): Promise<{ how: SaveOutcome; version?: number }> {
  const stop = new AbortController();
  const late = window.setTimeout(() => stop.abort(), HOUSE_MS);
  try {
    const res = await fetch(`${endpoint}?id=${encodeURIComponent(s.id)}`, { method: 'PUT', headers: authHeaders(), body: JSON.stringify({ state: packState(s), version }), signal: stop.signal });
    if (!res.ok) return { how: ({ 409: 'conflict', 404: 'missing', 401: 'expired', 413: 'full' } as Record<number, SaveOutcome>)[res.status] ?? 'failed' };
    const data = await readJson(res);
    return { how: 'saved', version: typeof data?.version === 'number' ? data.version : undefined };
  } catch {
    return { how: 'failed' };
  } finally {
    window.clearTimeout(late);
  }
}
