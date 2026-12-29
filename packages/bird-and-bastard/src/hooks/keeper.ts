/**
 * Whoever keeps one dale on the account, for as long as this page is open. He is not the screen's: a screen put away with a save still on its way
 * leaves him to see it in, and the same dale opened again finds him, knowing what he has sent. Two dales have two keepers, so no answer is ever
 * booked against the wrong one.
 */
import { authHeaders } from '../lib/api';
import { readJson } from '../lib/apiReply';
import { createSaver, SAVE_MESSAGES, type SaveOutcome, type Saver } from '../lib/saveQueue';
import type { GameState } from '../sim/types';
import { savedForm } from './store';
import { hasFallen, heldBack, holdBack, letGo, markOf, onFall, whose } from './unsaved';
import { ENDPOINT, SESSION_EXPIRED } from './useDales';

type Trouble = Exclude<SaveOutcome, 'saved'> | 'slow' | 'denied';
/** What is said in a dale of a save that did not go through, and what can be done about it is on a button beside it (SaveTrouble.tsx). */
export const SAVE_TROUBLE: Record<Trouble, string> = {
  failed: 'The dale could not be saved to your account just now. It is kept on this device meanwhile, and will be tried again every few seconds. You can play on.',
  slow: 'The dale is taking a long time to reach your account. It is kept on this device meanwhile, and will be tried again if it does not arrive. You can play on.',
  expired: 'Your sign-in has expired, so the dale is kept on this device and not on your account. Sign in again, and it goes on from here.',
  denied: 'This game has been turned off for your account, so the dale is kept on this device and not on your account. If it is turned on again, it goes on from here.',
  full: 'Your account has no room left, so the dale is kept on this device only. Delete some old games, from any lobby, and it will be saved.',
  conflict: 'This dale has been played in another tab or on another device since you opened it here, so this one has stopped saving. Load it again to go on from there.',
  missing: 'This dale has been deleted from your account, so nothing here is being saved.',
};

/** Milliseconds a save may be on its way before it is spoken of, and before it is given up and sent again: a late dale up a slow line takes twenty seconds. */
const SLOW_MS = 10_000;
const LIMIT_MS = 45_000;
/** How long a dale opened again waits for its own last save. */
const SETTLE_MS = 6000;
/** How long the row may take to be read, when a refused save is looked into. */
const ASK_MS = 15_000;
const newMark = () => { const c = new Uint32Array(3); crypto.getRandomValues(c); return [...c].map(n => n.toString(36)).join(''); };
type Stamped = { stamp?: string };

export class Keeper {
  private latest: GameState | null = null;
  /** The last of the dale that was on the screen. */
  private drawn: GameState | null = null;
  /** There is something the queue has not been given; something is on its way; and how the last one went. */
  private dirty = false;
  private flying = false;
  private how: SaveOutcome = 'saved';
  /** Another device or a deletion has taken the dale over: nothing from here is worth keeping. */
  private over = false;
  private from = '';
  private sent: string[] = [];
  /** The mark last given to the queue, and the mark that last left. */
  private given = '';
  private left = '';
  private readonly by = newMark();
  /** Whose dale it is. Asked once: signing in again begins by forgetting who was signed in, and the last of the play is held after that. */
  private readonly user = whose();
  private readonly saver: Saver;
  /** Who is told of trouble: the screen that is up, or nobody. */
  tell: ((said: string | null) => void) | null = null;

  constructor(private readonly id: string) {
    this.saver = createSaver(ENDPOINT, authHeaders, (how, _id, status) => this.came(how, status), {
      limitMs: LIMIT_MS, slowMs: SLOW_MS,
      onSlow: () => { if (this.hold()) this.tell?.(SAVE_TROUBLE.slow); },
      onSend: (_id, state) => {
        this.flying = true;
        this.left = (state as Stamped).stamp ?? '';
        this.sent = [...this.sent, this.left].slice(-400);
        // What broke the screen may leave after it: what is held must know of it, to be put back over it.
        if (hasFallen()) this.fall();
      },
      settle: (_id, state) => this.settle(state),
    });
    onFall(() => this.fall());
  }

  /** Something here is not known to be on the account. */
  private get owing(): boolean { return !this.over && (this.dirty || this.flying || this.how !== 'saved'); }
  private hold(s = this.latest): boolean {
    return !!s && !this.over && holdBack(this.id, { by: this.by, from: this.from, sent: this.sent, state: savedForm(s) }, this.user);
  }
  private came(how: SaveOutcome, status?: number): void {
    this.flying = false;
    this.how = how;
    if (how === 'saved') {
      this.from = this.left;
      this.sent = [];
      if (hasFallen()) { this.fall(); return; }
      // Something given since is still to go, and the page may be gone before it does.
      if ((this.dirty || this.given !== this.left) && document.visibilityState === 'hidden') this.hold(); else letGo(this.id, this.user, this.by);
      this.tell?.(null);
    } else if (how === 'conflict' || how === 'missing') {
      this.over = true;
      letGo(this.id, this.user, this.by);
      this.tell?.(SAVE_TROUBLE[how]);
    } else {
      // Tried again with the clock's next save, and held here till one goes through.
      this.dirty = true;
      const said = how === 'failed' && status === 403 ? 'denied' : how;
      if (hasFallen()) { this.fall(); return; }
      this.tell?.(this.hold() ? SAVE_TROUBLE[said] : how === 'expired' ? SESSION_EXPIRED : SAVE_MESSAGES[how]);
    }
  }
  /** A save refused as out of date: is what the account has one of ours, whose answer was lost? */
  private async settle(state: unknown): Promise<{ version: number; stored: boolean } | 'unknown' | null> {
    const stop = new AbortController();
    const late = setTimeout(() => stop.abort(), ASK_MS);
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(this.id)}`, { headers: authHeaders(), signal: stop.signal });
      const row = res.ok ? await readJson(res) : null;
      if (!row || typeof row.version !== 'number') return 'unknown';
      const mark = (row.state as Stamped | null)?.stamp;
      return mark && this.sent.includes(mark) ? { version: row.version, stored: mark === (state as Stamped).stamp } : null;
    } catch {
      return 'unknown';
    } finally {
      clearTimeout(late);
    }
  }
  private send(): void {
    if (!this.latest) return;
    this.dirty = false;
    this.given = newMark();
    this.saver.save(this.id, { ...savedForm(this.latest), stamp: this.given });
  }

  /** The dale as it now is. `now`: an order, sent at once; the clock's own steps wait for the next flush. */
  play(s: GameState, now: boolean): void { this.latest = s; if (now) this.send(); else this.dirty = true; }
  flush(): void { if (this.dirty && !hasFallen()) this.send(); }
  /** The page or the screen is going, and what is on its way or not yet sent may never arrive: it is held as well, and let go of when it is seen to have. */
  part(): void { this.flush(); if (this.owing && !hasFallen()) this.hold(); }
  /** Save now and wait for it: whether everything is in the save. */
  async keep(ms: number): Promise<boolean> {
    if (this.how === 'failed') this.dirty = true;
    this.flush();
    await this.quiet(ms);
    return !this.flying && this.how === 'saved' && !this.dirty;
  }
  private async quiet(ms: number): Promise<void> {
    const until = Date.now() + ms;
    do await new Promise(r => setTimeout(r, 40)); while (this.flying && Date.now() < until);
  }
  /** Before the dale is asked for: its own last save is waited for, or it would come as it was before it. */
  async ready(): Promise<void> { if (this.flying) await this.quiet(SETTLE_MS); }

  /** The dale has come from the account. Gives it as it is to be played: as it came, or as it was played on from there. */
  open(raw: unknown, saved: GameState, version: number | undefined, read: (raw: unknown) => GameState | null): GameState {
    const mark = markOf(raw, saved);
    const held = heldBack(this.id, this.user);
    // What is still in this page is the later of the two, and is there even where the browser would not hold it.
    const mine = this.owing && this.latest ? { from: this.from, sent: this.sent, on: this.latest } : held && !held.broke ? { from: held.from, sent: held.sent, on: read(held.state) } : null;
    const on = mine?.on && (mark === mine.from || mine.sent.includes(mark)) ? mine.on : null;
    if (!on && held) letGo(this.id, this.user);
    this.saver.reset(this.id, version);
    this.over = false;
    this.how = 'saved';
    this.from = mark;
    this.sent = on ? mine!.sent : [];
    this.latest = on ?? saved;
    this.drawn = null;
    // Not sent until it has been drawn: a dale that breaks the screen stays off the account.
    this.dirty = !!on;
    if (on) this.hold();
    return this.latest;
  }
  /** On the screen, and sound. */
  drew(s: GameState): void { const first = !this.drawn; this.drawn = s; if (first) this.flush(); }
  /** The screen has fallen: the dale is to be opened again as it was last drawn. If it never was, whatever was put back is not to be again. */
  private fall(): void {
    if (this.drawn) { this.hold(this.drawn); return; }
    const held = heldBack(this.id, this.user);
    if (held?.by === this.by) holdBack(this.id, { ...held, broke: true }, this.user);
  }
}

const all = new Map<string, Keeper>();
export function keeperOf(id: string): Keeper {
  const key = `${whose()}/${id}`;
  let k = all.get(key);
  if (!k) all.set(key, (k = new Keeper(id)));
  return k;
}
