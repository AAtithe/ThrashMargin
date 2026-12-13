import { applyOps, inverseOf, normalisePlan, type Op, type Plan } from '../shared/plan';

/**
 * Keeps one shared plan in step between this tab and the server.
 *
 * An edit is applied on screen at once and queued as operations. One request is in flight at a
 * time; whatever is queued meanwhile goes next. The server applies the operations to the stored
 * plan and answers with the result, which becomes the new base, and anything still queued is laid
 * on top. So the screen always shows: the server's plan, plus this tab's edits not yet saved.
 *
 * The partner's edits arrive by polling (every POLL_MS while the tab is visible, and on returning
 * to it). A put carries the whole item, so sending one twice after a dropped connection is harmless.
 *
 * Undo keeps the inverse of each edit (the item as it was before), so undoing is just another edit.
 *
 * Opening from the device: a plan shown from the copy kept on this device starts `pending`. Edits
 * are applied and queued but nothing is sent, because the server's version is not known yet. When
 * the server answers, `resolve` makes its plan the base and lays the queued edits on top: each is a
 * whole item, so it lands cleanly on a plan the partner changed meanwhile. The copy kept on the
 * device (`persisted`) is the server's plan plus the edits not yet sent, so a reload or a lost
 * connection keeps them too.
 */
export type SyncStatus = 'saved' | 'saving' | 'offline' | 'expired' | 'denied' | 'gone' | 'refused';

export const STATUS_TEXT: Record<SyncStatus, string> = {
  saved: 'All changes saved',
  saving: 'Saving',
  offline: 'Cannot reach the server. Your changes are kept on this page and will be sent when the connection returns.',
  expired: 'Your sign-in has expired. Sign in again to keep saving; changes since then are not saved.',
  denied: 'Your account no longer has access to the planner, so changes are not being saved.',
  gone: 'This plan no longer exists or is no longer shared with you.',
  refused: '',
};

const OPENING_FROM_DEVICE = 'Shown from this device while the latest plan loads.';

const POLL_MS = 15_000;
const UNDO_DEPTH = 50;

export interface SyncSnapshot {
  plan: Plan;
  status: SyncStatus;
  message: string;
  canUndo: boolean;
}

export class PlanSync {
  private base: Plan;
  private version: number;
  private inflight: Op[] = [];
  private queued: Op[] = [];
  private undoStack: Op[][] = [];
  private view: Plan;
  private status: SyncStatus = 'saved';
  private message = STATUS_TEXT.saved;
  private listeners = new Set<() => void>();
  private snapshot: SyncSnapshot;
  private stopped = false;
  private retryTimer: number | undefined;
  private pollTimer: number | undefined;
  private retryDelay = 2000;
  private pending: boolean;

  constructor(
    private endpoint: string,
    private id: string,
    private headers: () => HeadersInit,
    initial: unknown,
    version: number,
    private onPeople?: (people: unknown) => void,
    opts: { pending?: boolean; ops?: Op[] } = {},
  ) {
    this.base = normalisePlan(initial);
    this.version = version;
    this.pending = !!opts.pending;
    this.queued = Array.isArray(opts.ops) ? [...opts.ops] : [];
    this.view = this.queued.length ? applyOps(this.base, this.queued) ?? this.base : this.base;
    if (this.pending) {
      this.message = this.queued.length ? 'Shown from this device. Your unsaved changes go up once the latest plan arrives.' : OPENING_FROM_DEVICE;
    } else if (this.queued.length) {
      this.status = 'saving';
      this.message = STATUS_TEXT.saving;
    }
    this.snapshot = this.makeSnapshot();
  }

  /** What to keep on the device: the server's plan, its version, and the edits not yet saved. */
  persisted() {
    return { state: this.base, version: this.version, ops: [...this.inflight, ...this.queued] };
  }

  /** The server answered an open that showed the device's copy: its plan becomes the base. */
  resolve(state: unknown, version: number) {
    this.pending = false;
    this.base = normalisePlan(state);
    this.version = version;
    this.rebuild();
    this.set(this.queued.length ? 'saving' : 'saved');
    void this.pump();
  }

  /** The open could not reach the server: the device's copy stays on screen, and says so. */
  openFailed(status: 'offline' | 'expired' | 'denied' | 'gone', message?: string) {
    this.set(status, message);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = () => this.snapshot;

  /** Starts polling; returns the stop function. Safe to call again after stopping (StrictMode does). */
  start() {
    this.stopped = false;
    const tick = () => {
      if (document.visibilityState === 'visible') void this.poll();
    };
    this.pollTimer = window.setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', this.kick);
    return () => {
      this.stopped = true;
      window.clearInterval(this.pollTimer);
      window.clearTimeout(this.retryTimer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', this.kick);
    };
  }

  /** Apply edits now and queue them for the server. Returns false if the plan refused them. */
  edit(ops: Op[], record = true): boolean {
    if (this.halted()) return false;
    const next = applyOps(this.view, ops);
    if (!next) {
      this.set('refused', 'That list is as long as the planner keeps.');
      return false;
    }
    if (next === this.view) return true;
    if (record) {
      // Inverses in reverse order, each taken against the plan as it stood just before that op.
      let p = this.view;
      const inv: Op[] = [];
      for (const op of ops) {
        inv.unshift(inverseOf(p, op));
        p = applyOps(p, [op]) ?? p;
      }
      this.undoStack.push(inv);
      if (this.undoStack.length > UNDO_DEPTH) this.undoStack.shift();
    }
    this.queued.push(...ops);
    this.view = next;
    if (this.pending && this.status === 'saved') this.set('saving', 'Kept on this device; it is saved once the latest plan arrives.');
    this.emit();
    void this.pump();
    return true;
  }

  undo() {
    const inv = this.undoStack.pop();
    if (inv) this.edit(inv, false);
    else this.emit();
  }

  private halted() {
    return this.stopped || this.status === 'expired' || this.status === 'denied' || this.status === 'gone';
  }

  private kick = () => {
    if (this.pending) return;
    window.clearTimeout(this.retryTimer);
    void this.pump();
  };

  private async pump(): Promise<void> {
    if (this.pending) return;
    if (this.inflight.length || !this.queued.length || this.halted()) return;
    this.inflight = this.queued.splice(0, 200);
    this.set('saving');
    let res: Response;
    try {
      res = await fetch(`${this.endpoint}?id=${encodeURIComponent(this.id)}`, {
        method: 'PATCH',
        headers: this.headers(),
        body: JSON.stringify({ ops: this.inflight }),
      });
    } catch {
      return this.retryLater();
    }
    const body = await res.json().catch(() => null);
    if (res.ok && body && typeof body.version === 'number') {
      this.base = normalisePlan(body.state);
      this.version = body.version;
      this.inflight = [];
      this.retryDelay = 2000;
      this.rebuild();
      this.set(this.queued.length ? 'saving' : 'saved');
      return this.pump();
    }
    if (res.status === 401) return this.halt('expired');
    if (res.status === 403) return this.halt('denied');
    if (res.status === 404) return this.halt('gone');
    if (res.status === 400 || res.status === 413) {
      // Refused on its merits: drop this batch, show why, carry on with the rest.
      this.inflight = [];
      this.rebuild();
      this.set('refused', body?.message ?? 'The server refused that change.');
      return this.pump();
    }
    return this.retryLater();
  }

  private retryLater() {
    this.queued.unshift(...this.inflight);
    this.inflight = [];
    this.set('offline');
    window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => void this.pump(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 30_000);
  }

  private halt(s: SyncStatus) {
    this.inflight = [];
    this.set(s);
  }

  /** Fetches the plan if the partner changed it. Skipped while this tab has edits on the way. */
  async poll(): Promise<void> {
    if (this.pending || this.halted() || this.inflight.length || this.queued.length) return;
    try {
      const res = await fetch(`${this.endpoint}?id=${encodeURIComponent(this.id)}&since=${this.version}`, { headers: this.headers() });
      if (res.status === 401) return this.halt('expired');
      if (res.status === 403) return this.halt('denied');
      if (res.status === 404) return this.halt('gone');
      if (!res.ok) return;
      const body = await res.json().catch(() => null);
      if (!body || body.unchanged || typeof body.version !== 'number') return;
      if (this.inflight.length || this.queued.length) return; // an edit started while this was in flight
      this.base = normalisePlan(body.state);
      this.version = body.version;
      this.onPeople?.(body.plan?.people);
      this.rebuild();
      this.emit();
    } catch {
      /* the next poll tries again */
    }
  }

  private rebuild() {
    this.view = applyOps(this.base, [...this.inflight, ...this.queued]) ?? this.base;
  }

  private set(s: SyncStatus, message = '') {
    this.status = s;
    this.message = message || STATUS_TEXT[s];
    this.emit();
  }

  private makeSnapshot(): SyncSnapshot {
    return { plan: this.view, status: this.status, message: this.message, canUndo: this.undoStack.length > 0 };
  }

  private emit() {
    this.snapshot = this.makeSnapshot();
    for (const l of this.listeners) l();
  }
}
