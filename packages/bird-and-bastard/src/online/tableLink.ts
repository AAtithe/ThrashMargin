/**
 * One browser's end of a match between people (dalegarth-design.md, D11; packages/relay/README.md): the line to the relay, the match as this browser
 * works it out, and nothing for the screen to know of sockets. The idea is The House of Niccolò's (src/online/houseLink.ts there).
 *
 *  - It opens the relay with a seat's ticket from the portal, and again with a fresh one whenever the line drops, until the match ends or `close`.
 *  - The relay's clock is the match's. It stamps each order with the tick it takes effect; `pump` carries the match toward the relay's latest frame
 *    (sim/lockstep.ts), so many milliseconds of work at a time, so that catching up after a reload never holds the page.
 *  - Between frames the picture runs on smoothly: `at` is the tick the picture is at, a little behind the relay, and never ahead of the match.
 *  - Every CHECK_EVERY ticks it sends the match's fingerprint, for the relay to compare; every SAVE_EVERY it offers the portal a save point, and once more
 *    at the end, so that the last page can be opened again by whoever sat there.
 *  - A match that is over here is not over for the relay until every seat still in has said so: the line is kept, and the word given again whenever it comes
 *    back, until the page is left. `aside` says the same for a house that is gone: nobody waits for it, and it may look on.
 *  - `order` sends one of this seat's orders. Nothing is done here until the relay sends it back stamped, so that every browser does it on the same tick.
 *
 * No React, and no clock of its own but for the wait it shows: it runs under Node in a test as it does in a browser.
 */
import { CHECK_EVERY, SAVE_EVERY, TICK_MS, advanceTo, stateHash, type SeatOrder } from '../sim/lockstep';
import { LEAVE_TABLE } from '../sim/online';
import { reportOf } from '../sim/onlineMatch';
import type { GameAction, GameState } from '../sim/types';

export type LinkStatus = 'connecting' | 'waiting' | 'playing' | 'desync' | 'ended' | 'refused' | 'closed';
/** The largest order the relay carries, as JSON (packages/relay/src/room.ts). */
const ORDER_BYTES = 4096;

export interface RelayClock {
  /** Milliseconds a tick now: the slowest pace any seat still in has asked for. */
  ms: number;
  /** What each seat has asked for. */
  prefs: number[];
  /** The seat that has stopped the clock, or null while it runs. */
  pausedBy: number | null;
  pausesLeft: number[];
}
export interface TableLinkOptions {
  /** The match to start from: the opening one, or the agreed save point. */
  start: GameState;
  seat: number;
  /** A fresh ticket and where the relay is, from the portal. A string is the reason there is none. `again`: worth asking once more by itself. */
  getTicket: () => Promise<{ ticket: string; url: string } | { why: string; again: boolean }>;
  /** The status, the clock, or who is waited for has changed. */
  onChange?: () => void;
  /** This browser's match has ended, with the winning house, or -1 when it is shared. Once. */
  onEnd?: (winner: number, tick: number, hash: string, state: GameState) => void;
  onSavePoint?: (tick: number, hash: string, state: GameState) => void;
  /** The relay would not take something, and why. */
  onDropped?: (reason: string) => void;
  /** The relay has a seat as out, closed out or gone: its signed word, for the portal. */
  onClosedOut?: (seat: number, proof: string) => void;
  /** Another seat has told the relay that the match is over, or that it only looks on: the portal may have its word by now. */
  onOver?: (seat: number) => void;
  /** The relay has begun afresh from a save point this match has gone past: open that, and sit down again. */
  onBehind?: () => void;
  /** For tests: the WebSocket class. */
  WebSocketImpl?: typeof WebSocket;
}

/**
 * How often a table is sat down at again by itself, when the relay stands somewhere else in the match: after half a second, and twice as long each time, and
 * after a few tries not at all until the player asks. `well` once a match is going on: the next time is the first again.
 */
export class Returns {
  static readonly MOST = 5;
  private n = 0;
  /** Milliseconds to wait before the next try, or null when there have been enough. */
  next(): number | null { return this.n >= Returns.MOST ? null : 500 * 2 ** this.n++; }
  well(): void { this.n = 0; }
}

export class TableLink {
  state: GameState;
  status: LinkStatus = 'connecting';
  /** Why the line is refused, for the screen. */
  reason = '';
  /** The relay refused the seat because he has left the table, whatever the portal has heard of it. */
  left = false;
  /** The relay's latest frame: the match may go on to this tick. */
  upTo: number;
  /** The tick the picture is at, with the part of a tick that has gone since. */
  at: number;
  /** Seats the relay waits for. */
  missing: number[] = [];
  /** Since when it has waited, by this browser's clock. */
  waitingSince: number | null = null;
  desyncAt: number | null = null;
  clock: RelayClock | null = null;
  /** The winning house once this browser's match is over. */
  winner: number | null = null;
  /** Whether it has ever sat down at the relay: until then there is nothing to come back to. */
  sat = false;
  readonly seat: number;
  private orders: SeatOrder[] = [];
  private seen = new Set<string>();
  /** Which room of the relay this is: another has other orders, under the same numbers. */
  private begun = '';
  private unsent = 0;
  private ws: WebSocket | null = null;
  private closedByUs = false;
  private ended = false;
  private onlooker = false;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last = 0;
  private readonly opts: TableLinkOptions;

  constructor(opts: TableLinkOptions) {
    this.opts = opts;
    this.state = opts.start;
    this.seat = opts.seat;
    this.upTo = opts.start.tick;
    this.at = opts.start.tick;
    // A save point may be the last page itself: the match is over already, and there is only the word on it to give.
    this.winner = reportOf(opts.start);
    void this.open();
  }
  private changed(): void { this.opts.onChange?.(); }

  private async open(): Promise<void> {
    if (this.closedByUs) return;
    const t = await this.opts.getTicket().catch(() => ({ why: 'The portal could not be reached.', again: true }));
    if (this.closedByUs) return;
    if ('why' in t) {
      if (t.again) { this.reason = t.why; this.later(); return; }
      if (this.ended) return;
      this.status = 'refused';
      this.reason = t.why;
      this.changed();
      return;
    }
    const WS = this.opts.WebSocketImpl ?? WebSocket;
    let ws: WebSocket;
    try { ws = new WS(t.url); } catch { this.later(); return; }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', ticket: t.ticket }));
    ws.onmessage = ev => this.take(JSON.parse(String(ev.data)));
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.closedByUs || this.status === 'refused' || this.status === 'desync') return;
      this.later();
    };
  }
  /** Again in a little while, and a little longer each time: ten seconds at the most. */
  private later(): void {
    if (!this.ended) this.status = 'connecting';
    // What was sent and had not come back may not have been heard. It is not sent again by itself: the player sees that it did not happen.
    this.unsent = 0;
    this.changed();
    this.timer = setTimeout(() => void this.open(), Math.min(10_000, 500 * 2 ** this.retry++));
  }

  private keep(o: { tick: number; side: number; seq: number; action: unknown }): void {
    const key = `${o.side}.${o.seq}`;
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (o.side === this.seat && this.unsent > 0) this.unsent--;
    if (o.tick >= this.state.tick) this.orders.push({ tick: o.tick, seat: o.side, seq: o.seq, action: o.action });
  }
  private takeClock(m: Record<string, any>): void {
    if (typeof m.ms === 'number') this.clock = { ms: m.ms, prefs: m.prefs ?? [], pausedBy: m.pausedBy ?? null, pausesLeft: m.pausesLeft ?? [] };
  }
  private take(m: Record<string, any>): void {
    switch (m.t) {
      case 'welcome': {
        // A relay begun afresh goes on from the last save point: what was played since is lost to everybody, and all go back to it together, whether they have
        // played it yet or not. Only whoever stands just where it begins has nothing to go back for.
        const afresh = this.begun !== '' && this.begun !== m.begun;
        this.begun = m.begun ?? '';
        if (!this.ended && (m.upTo < this.state.tick || m.from > this.state.tick || (afresh && m.from !== this.state.tick))) { this.close(); this.opts.onBehind?.(); return; }
        if (afresh && !this.ended) { this.upTo = m.upTo; this.at = this.state.tick; }
        this.retry = 0;
        this.unsent = 0;
        this.sat = true;
        // The welcome carries every order there is. A relay begun afresh counts them from the beginning again, so nothing kept from before is to be believed.
        this.orders = [];
        this.seen.clear();
        for (const o of m.orders) this.keep(o);
        this.upTo = Math.max(this.upTo, m.upTo);
        this.takeClock(m);
        if (this.ended || this.onlooker) this.sayOver();
        if (Number.isInteger(m.desyncAt) && !this.ended) { this.status = 'desync'; this.desyncAt = m.desyncAt; }
        break;
      }
      case 'order': this.keep(m.order); break;
      case 'frame':
        this.upTo = Math.max(this.upTo, m.upTo);
        // The screen looks at the match many times a second as it is: a frame by itself is nothing to be told of.
        if (this.status === 'playing') return;
        if (this.status !== 'desync' && this.status !== 'ended') this.status = 'playing';
        break;
      case 'go':
        this.upTo = Math.max(this.upTo, m.upTo);
        this.missing = [];
        this.waitingSince = null;
        if (this.status !== 'desync' && this.status !== 'ended') this.status = 'playing';
        break;
      case 'wait':
        this.missing = m.missing;
        if (this.waitingSince === null) this.waitingSince = Date.now();
        if (this.status !== 'desync' && this.status !== 'ended') this.status = 'waiting';
        break;
      case 'clock': this.takeClock(m); break;
      case 'dropped':
        if (this.unsent > 0) this.unsent--;
        if (typeof m.reason === 'string') this.opts.onDropped?.(m.reason);
        break;
      case 'closed':
        if (typeof m.proof === 'string') this.opts.onClosedOut?.(m.seat, m.proof);
        break;
      case 'over': if (m.seat !== this.seat) this.opts.onOver?.(m.seat); break;
      case 'desync': if (this.ended) break; this.status = 'desync'; this.desyncAt = m.tick; break;
      case 'ended': this.upTo = Math.max(this.upTo, m.upTo ?? this.upTo); break;
      case 'refused':
      case 'gone':
        this.left = m.why === 'left';
        if (!this.ended) this.status = 'refused';
        this.reason = m.reason;
        this.closedByUs = true;
        this.ws?.close();
        break;
    }
    this.changed();
  }

  /**
   * Carry the match on toward the relay's latest frame, for no longer than `spare` milliseconds, and the picture with it. `now` is a clock that only goes
   * forward, in milliseconds. True when the match has moved.
   */
  pump(now: () => number, spare = 9): boolean {
    const t0 = now();
    const dt = this.last ? Math.min(250, t0 - this.last) : 0;
    this.last = t0;
    if (this.status === 'desync') return false;
    // The picture runs at the relay's pace, a tick or two behind its last word; further behind than a second it hurries, and past five it is simply there.
    const pace = this.clock && this.clock.pausedBy === null ? 1 / this.clock.ms : 1 / TICK_MS;
    const behind = this.upTo - this.at;
    if (behind > 50) this.at = this.upTo; else this.at = Math.min(this.upTo, this.at + dt * pace * (behind > 10 ? 3 : behind > 3 ? 1.25 : 1));
    const target = Math.floor(this.at);
    const before = this.state;
    while (this.state.tick < target && this.winner === null) {
      const from = this.state.tick;
      // It stops at each fingerprint and each save point, so that both are taken on their own tick.
      const to = Math.min(target, from + 25, (Math.floor(from / CHECK_EVERY) + 1) * CHECK_EVERY, (Math.floor(from / SAVE_EVERY) + 1) * SAVE_EVERY);
      this.state = advanceTo(this.state, this.orders.filter(o => o.tick >= from && o.tick < to), to).state;
      this.winner = reportOf(this.state);
      if (this.winner !== null) break;
      if (this.state.tick === from) break;
      const [check, save] = [this.state.tick % CHECK_EVERY === 0, this.state.tick % SAVE_EVERY === 0];
      if (check || save) {
        const hash = stateHash(this.state);
        if (check) this.send({ t: 'hash', tick: this.state.tick, hash });
        if (save) this.opts.onSavePoint?.(this.state.tick, hash, this.state);
      }
      if (now() - t0 > spare) break;
    }
    if (this.state !== before) this.orders = this.orders.filter(o => o.tick >= this.state.tick);
    if (this.winner !== null && !this.ended) {
      this.ended = true;
      this.status = 'ended';
      this.at = this.state.tick;
      this.sayOver();
      this.opts.onEnd?.(this.winner, this.state.tick, stateHash(this.state), this.state);
      this.changed();
    }
    return this.state !== before;
  }
  private sayOver(): void {
    const w = this.winner;
    this.send({ t: 'over', reason: w === null ? 'Looking on' : w < 0 ? 'Shared' : `House ${w} won` });
  }
  /** This seat's house is gone: the others are not to wait for it, whether he looks on or goes. */
  aside(): void {
    if (this.onlooker) return;
    this.onlooker = true;
    this.sayOver();
  }
  /** The tick the picture is to be drawn at: never more than a tick past the match. */
  get drawn(): number { return Math.max(this.state.tick, Math.min(this.state.tick + 0.999, this.at)); }
  /** Ticks the match is behind the relay: more than a few means joining, or coming back. */
  get behind(): number { return this.upTo - this.state.tick; }
  /** This seat's orders on their way: sent, or stamped for a tick not reached yet. */
  get inFlight(): number { return this.unsent + this.orders.filter(o => o.seat === this.seat).length; }

  /** Send one of this seat's orders. The reason it could not be sent, or null. */
  order(action: GameAction): string | null {
    if (this.status !== 'playing' && this.status !== 'waiting') return this.status === 'connecting' ? 'The line to the table is down. Try again in a moment.' : 'Nothing can be ordered now.';
    if (JSON.stringify(action).length > ORDER_BYTES) return 'That is too much for one order.';
    if (!this.send({ t: 'order', action })) return 'The line to the table is down. Try again in a moment.';
    this.unsent++;
    this.changed();
    return null;
  }
  /** Ask for a pace, against Normal. */
  speed(x: number): boolean { return this.send({ t: 'speed', ms: Math.round(TICK_MS / x) }); }
  pause(): boolean { return this.send({ t: 'pause' }); }
  resume(): boolean { return this.send({ t: 'resume' }); }
  private send(m: object): boolean {
    if (!this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }
  /** Leave the table for good. The leaving goes as an order first, so that every browser does it on the same tick; then the relay is told that the seat has gone, and does not wait for it. */
  leave(): void {
    if (this.status === 'playing' || this.status === 'waiting' || this.status === 'ended') this.send({ t: 'order', action: { type: LEAVE_TABLE } });
    this.send({ t: 'leave' });
    this.close();
  }
  close(): void {
    this.closedByUs = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
    if (this.status !== 'ended') this.status = 'closed';
  }
}
