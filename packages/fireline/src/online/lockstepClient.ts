/**
 * One browser's end of an online battle (multiplayer-scope.md §4.5): the connection to the relay, the
 * battle as this browser computes it, and nothing the screen needs to know about sockets.
 *
 *  - It opens the relay with a seat ticket from the portal (`getTicket`), and opens it again with a
 *    fresh one whenever the connection drops, until the battle ends or `close` is called.
 *  - The relay's orders are kept as they come; `pump` advances the battle towards the relay's latest
 *    frame, applying each order at its tick (lockstep.ts), a bounded number of ticks per call so a long
 *    replay after joining never freezes the page.
 *  - At every CHECK_EVERY ticks it sends the battle's fingerprint; the relay compares the seats'.
 *  - `order` sends one of this seat's orders. Nothing is applied here until the relay sends it back
 *    stamped, so this browser and the other apply it at the same tick.
 *  - When the battle is won, it says so to the relay and calls `onEnd` once with the winner.
 *
 * Framework-free and clock-free (the caller decides when to pump), so it runs under Node in the relay's
 * tests exactly as in the browser.
 */
import { advanceTo, CHECK_EVERY, stateHash, type LockOrder } from '../sim/lockstep';
import type { GameAction, GameState } from '../sim/types';

export type LinkStatus = 'connecting' | 'waiting' | 'playing' | 'desync' | 'ended' | 'refused' | 'closed';

export interface LinkOptions {
  start: GameState;
  seat: number;
  /** A fresh ticket and where the relay is, from the portal (op=ticket). A string is a reason it cannot. */
  getTicket: () => Promise<{ ticket: string; url: string } | string>;
  /** Called whenever the status, the battle or the waiting list changes. */
  onChange?: () => void;
  /** Called once, with the winning side, when this browser's battle ends. */
  onEnd?: (winner: number) => void;
  /** Called at every checkpoint with this browser's fingerprint (the same one sent to the relay). */
  onCheckpoint?: (tick: number, hash: string) => void;
  /** Most ticks one pump may run: a replay after joining spreads over several frames. */
  maxTicksPerPump?: number;
  /**
   * Called when a seat is out, closed out by the relay (away too long while the others waited) or gone: its signed word, which
   * the screen passes to the portal so the seat is retired there too (op=closeout).
   */
  onClosedOut?: (seat: number, proof: string) => void;
  /** For tests: the WebSocket class (the browser's, or Node's). */
  WebSocketImpl?: typeof WebSocket;
}

export class LockstepLink {
  state: GameState;
  status: LinkStatus = 'connecting';
  /** Why the link is refused or closed, for the screen. */
  reason = '';
  /** The relay's latest frame: the battle may advance to here. */
  upTo = 0;
  /** Seats the relay is waiting for. */
  missing: number[] = [];
  /** Seats the relay closed out (away too long while the others waited). */
  closedOut: number[] = [];
  /** When the relay began waiting for someone, by this browser's clock: the screen counts down to the close-out. */
  waitingSince: number | null = null;
  /** The tick two fingerprints differed at, when the relay reported a desync. */
  desyncAt: number | null = null;
  readonly seat: number;
  private orders: LockOrder[] = [];
  private seen = new Set<string>();
  /** Which room of the relay this is, and the tick up to which an earlier one had the last word. */
  private begun = '';
  private final = 0;
  private ws: WebSocket | null = null;
  private closedByUs = false;
  private ended = false;
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly opts: LinkOptions;

  constructor(opts: LinkOptions) {
    this.opts = opts;
    this.state = opts.start;
    this.seat = opts.seat;
    void this.open();
  }

  private changed(): void {
    this.opts.onChange?.();
  }

  private async open(): Promise<void> {
    if (this.closedByUs || this.ended) return;
    this.status = this.status === 'playing' || this.status === 'waiting' ? this.status : 'connecting';
    const t = await this.opts.getTicket().catch(() => 'The portal could not be reached');
    if (this.closedByUs) return;
    if (typeof t === 'string') {
      this.status = 'refused';
      this.reason = t;
      this.changed();
      return;
    }
    const WS = this.opts.WebSocketImpl ?? WebSocket;
    const ws = new WS(t.url);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', ticket: t.ticket }));
    ws.onmessage = ev => this.take(JSON.parse(String(ev.data)));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.closedByUs || this.ended || this.status === 'refused' || this.status === 'desync') return;
      // Dropped: try again with a fresh ticket, waiting a little longer each time (at most 10 s).
      this.status = 'connecting';
      this.changed();
      const wait = Math.min(10000, 500 * 2 ** this.retry++);
      this.retryTimer = setTimeout(() => void this.open(), wait);
    };
  }

  private keep(o: LockOrder): void {
    const key = `${o.side}.${o.seq}`;
    // An order of the new room for a time the old one had already told: late for whoever played it, and so for all.
    if (o.tick < this.final || this.seen.has(key)) return;
    this.seen.add(key);
    this.orders.push(o);
  }

  private take(m: Record<string, any>): void {
    switch (m.t) {
      case 'welcome':
        this.retry = 0;
        // The welcome carries every order its room has. A relay begun afresh knows none of those before it and numbers
        // its own from the beginning again. What was stamped before the old relay's last frame is final, for whoever
        // has not played it yet as for the others, and stays; what was stamped after it is lost to everybody.
        if (this.begun !== '' && this.begun !== m.begun) this.final = this.upTo;
        this.begun = m.begun ?? '';
        this.orders = this.orders.filter(o => o.tick < this.final);
        this.seen.clear();
        for (const o of m.orders as LockOrder[]) this.keep(o);
        this.upTo = Math.max(this.upTo, m.upTo);
        if (m.desyncAt !== null && m.desyncAt !== undefined) {
          this.status = 'desync';
          this.desyncAt = m.desyncAt;
        }
        break;
      case 'order':
        this.keep(m.order as LockOrder);
        break;
      case 'frame':
      case 'go':
        this.upTo = Math.max(this.upTo, m.upTo);
        if (this.status !== 'desync' && this.status !== 'ended') this.status = 'playing';
        if (m.t === 'go') {
          this.missing = [];
          this.waitingSince = null;
        }
        break;
      case 'wait':
        this.missing = m.missing;
        if (this.waitingSince === null) this.waitingSince = Date.now();
        if (this.status !== 'desync' && this.status !== 'ended') this.status = 'waiting';
        break;
      case 'closed':
        if (Number.isInteger(m.seat) && m.why !== 'left' && !this.closedOut.includes(m.seat)) this.closedOut.push(m.seat);
        if (typeof m.proof === 'string') this.opts.onClosedOut?.(m.seat, m.proof);
        break;
      case 'desync':
        this.status = 'desync';
        this.desyncAt = m.tick;
        break;
      case 'ended':
        this.upTo = Math.max(this.upTo, m.upTo ?? this.upTo);
        break;
      case 'refused':
      case 'gone':
        this.status = 'refused';
        this.reason = m.reason;
        this.closedByUs = true;
        this.ws?.close();
        break;
    }
    this.changed();
  }

  /** Advances the battle towards the relay's latest frame. True when the battle moved. */
  pump(): boolean {
    const max = this.opts.maxTicksPerPump ?? 600;
    const before = this.state;
    let budget = max;
    while (budget > 0 && this.state.tick < this.upTo && this.state.winner === null) {
      const from = this.state.tick;
      const next = Math.min(this.upTo, (Math.floor(from / CHECK_EVERY) + 1) * CHECK_EVERY, from + budget);
      this.state = advanceTo(this.state, this.orders.filter(o => o.tick >= from), next).state;
      budget -= this.state.tick - from;
      if (this.state.tick % CHECK_EVERY === 0 && this.state.tick !== from) {
        const hash = stateHash(this.state);
        this.send({ t: 'hash', tick: this.state.tick, hash });
        this.opts.onCheckpoint?.(this.state.tick, hash);
      }
      if (this.state.tick === from) break;
    }
    // Orders already applied are never needed again.
    if (this.state !== before) this.orders = this.orders.filter(o => o.tick >= this.state.tick);
    if (this.state.winner !== null && !this.ended) {
      this.ended = true;
      this.status = 'ended';
      this.send({ t: 'over', reason: `Side ${this.state.winner} won` });
      this.opts.onEnd?.(this.state.winner);
      this.changed();
    }
    return this.state !== before;
  }

  /** True while the battle is behind the relay by more than a moment: joining, or coming back. */
  get catchingUp(): boolean {
    return this.upTo - this.state.tick > 20;
  }

  /** Sends one of this seat's orders. False when the link cannot carry it now. */
  order(action: GameAction): boolean {
    if (this.status !== 'playing' && this.status !== 'waiting') return false;
    return this.send({ t: 'order', action });
  }

  private send(m: object): boolean {
    if (!this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }

  /**
   * Gives up and leaves for good: the surrender goes to the relay as an order (so every browser applies it
   * at one tick), then the relay is told this seat has left, on the same connection, so it arrives after.
   * False when the link cannot carry it now.
   */
  surrender(): boolean {
    if (!this.order({ type: 'surrender' })) return false;
    this.send({ t: 'leave' });
    this.close();
    return true;
  }

  close(): void {
    this.closedByUs = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.ws?.close();
    this.ws = null;
    if (this.status !== 'ended') this.status = 'closed';
  }
}
