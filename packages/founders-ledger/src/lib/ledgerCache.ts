/**
 * The last ledger this device saw, kept on the device so the next open shows it at once, before the
 * server answers. Keyed by account, so a second account on the same phone never sees the first one's
 * ledger; removed on sign-out with every other `tm_cache:` key (shared/portal/client/session.ts).
 *
 * It is a copy for speed, never the record: the server's ledger is checked on every open and wins
 * whenever it is newer (another device saved after this one). Only a copy newer than the server's,
 * which means changes made here that never reached it, is sent up.
 */
const PREFIX = 'tm_cache:founders-ledger:';

export interface CachedLedger {
  id: string;
  state: Record<string, unknown>;
  /** Whether the coach was on when this copy was written; used until the server says otherwise. */
  ai: boolean;
}

export function readCache(userId: string | undefined): CachedLedger | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(PREFIX + userId);
    if (!raw) return null;
    const c = JSON.parse(raw);
    return c && typeof c.id === 'string' && c.state && typeof c.state === 'object' ? { id: c.id, state: c.state, ai: c.ai === true } : null;
  } catch {
    return null;
  }
}

/** Best effort: a full or blocked storage only costs the next open its head start. */
export function writeCache(userId: string | undefined, c: CachedLedger): void {
  if (!userId) return;
  try {
    localStorage.setItem(PREFIX + userId, JSON.stringify(c));
  } catch {
    /* storage full or blocked */
  }
}

/** When a ledger state was last changed (the engine stamps updatedAt on every change). */
export const changedAt = (state: unknown): number => {
  const v = (state as { updatedAt?: unknown } | null)?.updatedAt;
  return typeof v === 'number' ? v : 0;
};
