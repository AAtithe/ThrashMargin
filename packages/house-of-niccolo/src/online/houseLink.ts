/**
 * One browser's end of an online House of Niccolò game (multiplayer-scope.md §4.6): the connection to the
 * relay, the game as this browser computes it, and nothing the screen needs to know about sockets.
 *
 *  - It opens the relay with a seat ticket from the portal (`getTicket`), and again with a fresh one
 *    whenever the connection drops, until the game ends or `close` is called.
 *  - The relay's clock is the game's: a tick is a day, counted from the opening game's first day. The
 *    relay stamps each order with the tick it takes effect; `pump` advances the game towards the relay's
 *    latest frame (lockstep.ts), applying each day's orders before the day runs, a bounded number of days
 *    per call so catching up after joining never freezes the page.
 *  - Every CHECK_EVERY days it sends the game's fingerprint; the relay compares the seats'.
 *  - Every SAVE_EVERY days it offers a save point (`onSavePoint`): the screen sends it to the portal, which
 *    keeps it once every seat still in agrees, and from which a later sitting starts again.
 *  - `order` sends one of this seat's orders. Nothing is applied here until the relay sends it back
 *    stamped, so every browser applies it on the same day.
 *  - `speed`, `pause` and `resume` ask the relay to change the shared clock (the slowest pace asked for
 *    wins; pauses are limited). `clock` is what the relay last said about it.
 *  - When the game reaches its end (houseWinner), it tells the relay and calls `onEnd` once.
 *
 * Framework-free and clock-free (the caller decides when to pump), so it runs under Node in the relay's
 * tests exactly as in the browser.
 */
import { advanceTo, canonical, CHECK_EVERY, stateHash, type HouseOrder, type LockAction } from '../sim/lockstep';
import { LEAVE_TABLE } from '../sim/online';
import type { GameAction, GameState, HouseId } from '../sim/types';

export type LinkStatus = 'connecting' | 'waiting' | 'playing' | 'desync' | 'ended' | 'refused' | 'closed';

/** Days between the save points this browser offers the portal: about a game month. */
export const SAVE_EVERY = 28;

export interface RelayClock {
  /** Milliseconds a day now: the slowest pace any seat still in has asked for. */
  ms: number;
  /** Each seat's asked-for pace. */
  prefs: number[];
  /** The seat that paused the clock, or null while it runs. */
  pausedBy: number | null;
  /** Pauses each seat has left. */
  pausesLeft: number[];
}

interface RelayOrder {
  tick: number;
  side: number;
  seq: number;
  action: GameAction;
}

export interface HouseLinkOptions {
  /** The game to start from: the opening game, or the agreed save point. */
  start: GameState;
  /** The opening game's first day: tick 0 of the relay's clock. */
  openingDay: number;
  /** The house each seat plays, in seat order. */
  houses: HouseId[];
  seat: number;
  /** A fresh ticket and where the relay is, from the portal (op=ticket). A string is a reason it cannot. */
  getTicket: () => Promise<{ ticket: string; url: string } | string>;
  /** The winning seat once the game is over, or null while it runs (onlineMatch.ts, houseWinner). */
  winnerOf: (s: GameState) => number | null;
  /** Called whenever the status, the game, the clock or the waiting list changes. */
  onChange?: () => void;
  /** Called once, with the winning seat, when this browser's game ends. */
  onEnd?: (winner: number) => void;
  /** Called every SAVE_EVERY days with this browser's game there (tick, fingerprint and the game itself). */
  onSavePoint?: (tick: number, hash: string, state: GameState) => void;
  /** Called with the relay's reason when it drops one of this seat's requests (an order too many, no pauses left). */
  onDropped?: (reason: string) => void;
  /** Most days one pump may run. */
  maxDaysPerPump?: number;
  /**
   * Called when a seat is out, closed out by the relay (away too long while the others waited) or gone: its signed word, which
   * the screen passes to the portal so the seat is retired there too (op=closeout).
   */
  onClosedOut?: (seat: number, proof: string) => void;
  /** For tests: the WebSocket class (the browser's, or Node's). */
  WebSocketImpl?: typeof WebSocket;
}

export class HouseLink {
  state: GameState;
  status: LinkStatus = 'connecting';
  /** Why the link is refused or closed, for the screen. */
  reason = '';
  /** The relay's latest frame, as a tick: the game may advance to openingDay + upTo. */
  upTo = 0;
  /** Seats the relay is waiting for. */
  missing: number[] = [];
  /** Seats the relay closed out (away too long while the others waited). */
  closedOut: number[] = [];
  /** When the relay began waiting for someone, by this browser's clock: the screen counts down to the close-out. */
  waitingSince: number | null = null;
  /** The tick two fingerprints differed at, when the relay reported a desync. */
  desyncAt: number | null = null;
  clock: RelayClock | null = null;
  /** The winning seat, once this browser's game is over. */
  winner: number | null = null;
  readonly seat: number;
  readonly house: HouseId;
  private orders: HouseOrder[] = [];
  private seen = new Set<string>();
  /** Which room of the relay this is, and the tick up to which an earlier one had the last word. */
  private begun = '';
  private final = 0;
  /** This seat's orders sent and not yet come back from the relay. */
  private unsent = 0;
  private ws: WebSocket | null = null;
  private closedByUs = false;
  private ended = false;
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly opts: HouseLinkOptions;

  constructor(opts: HouseLinkOptions) {
    this.opts = opts;
    // In the one key order every browser uses (lockstep.ts, canonical): a save point read back from the
    // portal comes in Postgres's order, and would otherwise play on differently from the others' games.
    this.state = canonical(opts.start);
    this.seat = opts.seat;
    this.house = opts.houses[opts.seat];
    this.upTo = opts.start.day - opts.openingDay;
    void this.open();
  }

  /** The relay's tick for a day of the game. */
  tickOf(day: number): number {
    return day - this.opts.openingDay;
  }

  private changed(): void {
    this.opts.onChange?.();
  }

  private async open(): Promise<void> {
    if (this.closedByUs || this.ended) return;
    if (this.status !== 'playing' && this.status !== 'waiting') this.status = 'connecting';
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

  private keep(o: RelayOrder): void {
    const key = `${o.side}.${o.seq}`;
    // An order of the new room for a time the old one had already told: late for whoever played it, and so for all.
    if (o.tick < this.final || this.seen.has(key)) return;
    this.seen.add(key);
    if (o.side === this.seat && this.unsent > 0) this.unsent--;
    const house = this.opts.houses[o.side];
    if (house === undefined) return;
    this.orders.push({ day: this.opts.openingDay + o.tick, house, seq: o.seq, action: o.action });
  }

  private takeClock(m: Record<string, any>): void {
    if (typeof m.ms === 'number') this.clock = { ms: m.ms, prefs: m.prefs ?? [], pausedBy: m.pausedBy ?? null, pausesLeft: m.pausesLeft ?? [] };
  }

  private take(m: Record<string, any>): void {
    switch (m.t) {
      case 'welcome':
        this.retry = 0;
        this.unsent = 0;
        // The welcome carries every order its room has. A relay begun afresh knows none of those before it and numbers
        // its own from the beginning again. What was stamped before the old relay's last frame is final, for whoever
        // has not played it yet as for the others, and stays; what was stamped after it is lost to everybody.
        if (this.begun !== '' && this.begun !== m.begun) this.final = this.upTo;
        this.begun = m.begun ?? '';
        this.orders = this.orders.filter(o => o.day < this.opts.openingDay + this.final);
        this.seen.clear();
        for (const o of m.orders as RelayOrder[]) this.keep(o);
        this.upTo = Math.max(this.upTo, m.upTo);
        this.takeClock(m);
        if (m.desyncAt !== null && m.desyncAt !== undefined) {
          this.status = 'desync';
          this.desyncAt = m.desyncAt;
        }
        break;
      case 'order':
        this.keep(m.order as RelayOrder);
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
      case 'clock':
        this.takeClock(m);
        break;
      case 'dropped':
        if (typeof m.reason === 'string') this.opts.onDropped?.(m.reason);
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

  /** Advances the game towards the relay's latest frame. True when the game moved. */
  pump(): boolean {
    if (this.status === 'desync') return false;
    const target = this.opts.openingDay + this.upTo;
    const before = this.state;
    let budget = this.opts.maxDaysPerPump ?? 120;
    while (budget > 0 && this.state.day < target && this.state.status === 'active' && this.winner === null) {
      const from = this.state.day;
      const t = this.tickOf(from);
      // Stop at each fingerprint and save point, so both are taken on exactly their day.
      const nextCheck = this.opts.openingDay + (Math.floor(t / CHECK_EVERY) + 1) * CHECK_EVERY;
      const nextSave = this.opts.openingDay + (Math.floor(t / SAVE_EVERY) + 1) * SAVE_EVERY;
      const to = Math.min(target, nextCheck, nextSave, from + budget);
      this.state = advanceTo(this.state, this.orders.filter(o => o.day >= from), to).state;
      if (this.state.day === from) break;
      budget -= this.state.day - from;
      const tick = this.tickOf(this.state.day);
      // Every browser puts its game into the one key order at each save point, on the same day: so one that
      // opens from that save point later plays on exactly as these do.
      if (tick % SAVE_EVERY === 0) this.state = canonical(this.state);
      if (tick % CHECK_EVERY === 0 || tick % SAVE_EVERY === 0) {
        const hash = stateHash(this.state);
        if (tick % CHECK_EVERY === 0) this.send({ t: 'hash', tick, hash });
        if (tick % SAVE_EVERY === 0) this.opts.onSavePoint?.(tick, hash, this.state);
      }
      this.winner = this.opts.winnerOf(this.state);
    }
    // Orders already applied are never needed again.
    if (this.state !== before) this.orders = this.orders.filter(o => o.day >= this.state.day);
    if (this.winner === null) this.winner = this.opts.winnerOf(this.state);
    if (this.winner !== null && !this.ended) {
      this.ended = true;
      this.status = 'ended';
      this.send({ t: 'over', reason: `Seat ${this.winner} won` });
      this.opts.onEnd?.(this.winner);
      this.changed();
    }
    return this.state !== before;
  }

  /** Days the game is behind the relay: more than a few means joining, or coming back. */
  get behind(): number {
    return this.opts.openingDay + this.upTo - this.state.day;
  }

  /** This seat's orders on their way: sent, or come back stamped for a day not yet reached. */
  get inFlight(): number {
    return this.unsent + this.orders.filter(o => o.house === this.house).length;
  }

  /** Sends one of this seat's orders. False when the link cannot carry it now. */
  order(action: GameAction): boolean {
    if (this.status !== 'playing' && this.status !== 'waiting') return false;
    if (!this.send({ t: 'order', action })) return false;
    this.unsent++;
    this.changed();
    return true;
  }

  /** Asks for a pace, in milliseconds a day (the relay keeps it within a quarter and four times the game's own). */
  speed(ms: number): boolean {
    return this.send({ t: 'speed', ms });
  }

  pause(): boolean {
    return this.send({ t: 'pause' });
  }

  resume(): boolean {
    return this.send({ t: 'resume' });
  }

  private send(m: object): boolean {
    if (!this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }

  /**
   * Leaves the table for good. The leaving goes to the relay as an order first, so every browser applies it
   * on the same day (online.ts, leaveTable: a rival house goes back to the computer, the player's takes no
   * more orders); then the relay is told this seat has gone, on the same connection, so it arrives after.
   * The screen tells the portal too (the seat concedes).
   */
  leave(): void {
    // Over already: there is nothing left to leave, and to say so would take back the word on who has won.
    if (this.ended) { this.close(); return; }
    if (this.status === 'playing' || this.status === 'waiting') this.send({ t: 'order', action: { type: LEAVE_TABLE } satisfies LockAction });
    this.send({ t: 'leave' });
    this.close();
  }

  close(): void {
    this.closedByUs = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.ws?.close();
    this.ws = null;
    if (this.status !== 'ended') this.status = 'closed';
  }
}
