import type { Op } from '../shared/plan';

/**
 * The last plan this device saw, kept so the next open shows it at once, before the server answers
 * (the Founder's Ledger's pattern). Keyed by account, so a second account on the same device never
 * sees the first one's plan; removed on sign-out with every other `tm_cache:` key
 * (shared/portal/client/session.ts).
 *
 * It is a copy for speed, never the record. It holds the server's plan as last received, its
 * version, and the edits not yet saved; on every open the server's plan replaces the copy and the
 * unsaved edits are sent on top of it.
 */
const PREFIX = 'tm_cache:wedding:';

export interface CachedPlan {
  id: string;
  role: 'owner' | 'member';
  people: unknown[];
  state: unknown;
  version: number;
  ops: Op[];
}

export function readPlanCache(userId: string | undefined): CachedPlan | null {
  if (!userId) return null;
  try {
    const c = JSON.parse(localStorage.getItem(PREFIX + userId) ?? 'null');
    if (!c || typeof c.id !== 'string' || !c.state || typeof c.state !== 'object') return null;
    return {
      id: c.id,
      role: c.role === 'owner' ? 'owner' : 'member',
      people: Array.isArray(c.people) ? c.people : [],
      state: c.state,
      version: typeof c.version === 'number' ? c.version : 0,
      ops: Array.isArray(c.ops) ? c.ops : [],
    };
  } catch {
    return null;
  }
}

/** Best effort: full or blocked storage only costs the next open its head start. */
export function writePlanCache(userId: string | undefined, c: CachedPlan): void {
  if (!userId) return;
  try {
    localStorage.setItem(PREFIX + userId, JSON.stringify(c));
  } catch {
    /* storage full or blocked */
  }
}

export function clearPlanCache(userId: string | undefined): void {
  if (!userId) return;
  try {
    localStorage.removeItem(PREFIX + userId);
  } catch {
    /* storage blocked */
  }
}
