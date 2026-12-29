// GENERATED from shared/portal/client/saveQueue.ts by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
/**
 * Sends a game's saves to the server one at a time, always the latest state.
 *
 * Games save after every move (Fireline and The House of Niccolò on a real-time clock), far faster than a request
 * completes. Saves now carry a version (see api/_lib/saves.ts), so two saves in flight from the same
 * tab would look like a conflict to the server. This keeps exactly one in flight: anything that
 * arrives meanwhile replaces whatever was waiting, and goes as soon as the current one returns,
 * with the version that one came back with.
 *
 * After a conflict (409: saved from another tab or device) or a missing game (404) it stops saving
 * altogether and reports it. Carrying on would only overwrite newer progress, or write nowhere.
 *
 * A save refused for size (413: the save, or the account's storage, is over the limit) is reported
 * but does not stop saving: once the player deletes old games, the next move saves again.
 */
export type SaveOutcome = 'saved' | 'conflict' | 'missing' | 'expired' | 'full' | 'failed';

export const SAVE_MESSAGES: Record<Exclude<SaveOutcome, 'saved'>, string> = {
  conflict:
    'This game has been saved from another tab or device since you opened it, so this tab has stopped saving. Reload the page to continue from the latest save.',
  missing: 'This game no longer exists on the server, so progress here is not being saved.',
  expired: 'Your sign-in has expired. Sign in again to keep saving.',
  full: 'Your account is out of storage, so progress here is not being saved. Delete some old games from the lobby, then carry on.',
  failed: 'Could not reach the server; your latest progress will be saved on the next move.',
};

/** The messages above, so a later successful save can clear one without touching other errors. */
export const SAVE_ERRORS: ReadonlySet<string> = new Set(Object.values(SAVE_MESSAGES));

export interface Saver {
  /** Call after loading or creating a game, with the version the server returned. */
  reset(gameId: string, version: number | undefined): void;
  /** Queue the latest state of a game for saving. */
  save(gameId: string, state: unknown): void;
}

/** What a game may ask of the queue besides. Left out, all of it is off, and the queue does what it always did. */
export interface SaverOptions {
  /** Milliseconds a save may take before it is given up as failed, so that one that hangs does not hold up every later one. */
  limitMs?: number;
  /** Told of a save that has been on its way for `slowMs` and has not come back. */
  slowMs?: number;
  onSlow?: (gameId: string) => void;
  /** Told of each state as it really leaves. */
  onSend?: (gameId: string, state: unknown) => void;
  /**
   * Asked before a 409 is believed. The save before may have been stored and only its reply lost, and then the newer save on the server is this
   * page's own. Answer with the version the server has, and whether that is the very state just refused; 'unknown' where it could not be found out,
   * which is a failed save; null where it is somebody else's, which is the conflict it looked like.
   */
  settle?: (gameId: string, state: unknown) => Promise<{ version: number; stored: boolean } | 'unknown' | null>;
}

export function createSaver(
  endpoint: string,
  headers: () => HeadersInit,
  onResult: (outcome: SaveOutcome, gameId: string, status?: number) => void,
  options: SaverOptions = {},
): Saver {
  let currentId: string | null = null;
  let version: number | undefined;
  let halted = false;
  let inFlight = false;
  let pending: { id: string; state: unknown } | null = null;

  async function pump(): Promise<void> {
    if (inFlight || !pending || halted) return;
    const job = pending;
    pending = null;
    inFlight = true;
    let outcome: SaveOutcome = 'failed';
    let status: number | undefined;
    let again = false;
    const stop = options.limitMs ? new AbortController() : null;
    const late = stop && setTimeout(() => stop.abort(), options.limitMs);
    const slow = options.slowMs && options.onSlow ? setTimeout(() => options.onSlow!(job.id), options.slowMs) : null;
    options.onSend?.(job.id, job.state);
    try {
      const res = await fetch(`${endpoint}?id=${encodeURIComponent(job.id)}`, {
        method: 'PUT',
        headers: headers(),
        body: JSON.stringify({ state: job.state, version }),
        ...(stop ? { signal: stop.signal } : {}),
      });
      status = res.status;
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (job.id === currentId && typeof data.version === 'number') version = data.version;
        outcome = 'saved';
      } else if (res.status === 409) {
        outcome = 'conflict';
        const own = options.settle ? await options.settle(job.id, job.state) : null;
        if (own === 'unknown') outcome = 'failed';
        else if (own && own.version !== version && job.id === currentId) {
          version = own.version;
          if (own.stored) outcome = 'saved';
          else {
            // It goes again over this page's own save, or whatever has been given since goes in its place.
            pending ??= job;
            again = true;
          }
        }
      }
      else if (res.status === 404) outcome = 'missing';
      else if (res.status === 401) outcome = 'expired';
      else if (res.status === 413) outcome = 'full';
    } catch {
      outcome = 'failed';
    } finally {
      inFlight = false;
      if (late) clearTimeout(late);
      if (slow) clearTimeout(slow);
    }
    if (again) { void pump(); return; }
    if (outcome === 'conflict' || outcome === 'missing') {
      halted = true;
      pending = null;
    }
    onResult(outcome, job.id, status);
    void pump();
  }

  return {
    reset(gameId, v) {
      currentId = gameId;
      version = v;
      halted = false;
      pending = null;
    },
    save(gameId, state) {
      if (gameId !== currentId) {
        // A game that was never loaded through reset(): save it without a version check.
        currentId = gameId;
        version = undefined;
        halted = false;
      }
      if (halted) return;
      pending = { id: gameId, state };
      void pump();
    },
  };
}
