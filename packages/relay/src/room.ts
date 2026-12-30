/**
 * One match's room: the relay's whole job, without the network, so it can be tested on its own.
 *
 * The relay keeps the battle's clock and stamps every order, so no order can ever arrive late:
 *  - The clock runs only while every seat is connected, at TICK_MS a tick. Each tick it sends every seat
 *    `{ t: 'frame', upTo }`: the battle may now advance to `upTo`, every order before it being final.
 *  - An order from a seat is stamped `{ tick: clock + ORDER_DELAY, side: seat, seq }`, kept in the log and
 *    sent at once to every seat, before the frame that reaches its tick (one connection keeps its order).
 *  - A seat that joins, or comes back, is sent the whole log, and replays the battle from its start.
 *  - A seat whose game is over says so (`over`). Nobody waits for it after that, though it may stay; the others are
 *    told, and play on until every seat still in has said the same. Only then has the room ended: one seat's word
 *    stops nobody.
 *  - Each seat sends `{ t: 'hash', tick, hash }` at checkpoints; when two seats disagree about one tick the
 *    room tells everyone (`desync`) and stops the clock. A desync is a bug; nothing smooths it over.
 *
 * The relay never runs the game and never judges an order: every browser runs the same reducer, which
 * refuses an illegal order identically everywhere. It only checks an order's shape and size.
 */

import { randomUUID } from 'node:crypto';

/** Must equal ORDER_DELAY in packages/fireline/src/sim/lockstep.ts (scripts/test.ts checks it). */
export const ORDER_DELAY = 3;
/** One tick of a Fireline battle: ten a second. */
export const TICK_MS = 100;
/** The largest order the relay carries, as JSON. */
export const MAX_ORDER_BYTES = 4096;
/** Orders a seat may give in one second; past it the rest are dropped and the seat is told. */
export const MAX_ORDERS_PER_SECOND = 40;
/** The longest battle the relay keeps: two hours of ticks, then the room ends it. */
export const MAX_TICKS = 2 * 60 * 60 * 10;
/** Pauses each seat may call in one game (the agreed rule: anyone may pause, with a limit). */
export const MAX_PAUSES = 3;
/** The longest a pause lasts before the clock runs again on its own. */
export const MAX_PAUSE_MS = 60_000;

export interface Order {
  tick: number;
  side: number;
  seq: number;
  action: unknown;
}

/** Something the room sends to one seat's connection. */
export type Send = (msg: object) => void;

export class Room {
  readonly id: string;
  readonly seats: number;
  tick = 0;
  log: Order[] = [];
  desyncAt: number | null = null;
  ended: string | null = null;
  /** The connection now holding each seat, if any. */
  private conns: (Send | null)[];
  /** Seats whose player has left the battle for good (surrendered): the clock no longer waits for them. */
  departed: boolean[];
  /** Seats that have said the game is over, or that only watch: nobody waits for them, and they may come and go. */
  said: boolean[];
  /** What tells this room from another of the same match: a relay begun afresh numbers its orders from the beginning again. */
  begun = randomUUID();
  from: number;
  private last = 'The battle is over';
  private seq: number[];
  private hashes = new Map<number, Map<number, string>>();
  private sent: { second: number; count: number }[];
  /** When the room last had nobody in it, for the server to clear idle rooms. */
  emptySince: number | null;
  /** The game's own pace: milliseconds a tick (Fireline's a tenth of a second, a day in the House). */
  readonly baseMs: number;
  /** Each seat's asked-for pace; the clock runs at the slowest of those still in (the agreed rule). */
  private prefs: number[];
  /** The seat that paused the clock, and when the pause runs out; null while it runs. */
  pausedBy: number | null = null;
  private pausedUntil = 0;
  /** Pauses each seat has left. */
  pausesLeft: number[];
  private nextAt = 0;

  /** Ticks between an order and its stamp: ORDER_DELAY unless the ticket names the game's own. */
  readonly delay: number;
  /** Close-out (the ticket's `co`, `ca`): how long a seat may be away while others wait, the order given for it, and the relay's signed word. */
  readonly closeOut: { ms: number; action: string; prove: (seat: number, why?: 'closed' | 'left') => string } | null;
  /** When each seat was last connected (or the room opened), for close-out. */
  private awaySince: number[];
  /** Since when someone has been here waiting for a missing seat; null while nobody waits. */
  private waitingSince: number | null = null;
  /** Seats the relay closed out (they are departed too). */
  closedOut: boolean[];

  constructor(id: string, seats: number, now: number, baseMs = TICK_MS, startTick = 0, delay = ORDER_DELAY,
    closeOut: { ms: number; action: string; prove: (seat: number, why?: 'closed' | 'left') => string } | null = null) {
    this.id = id;
    this.closeOut = closeOut;
    this.awaySince = Array(seats).fill(now);
    this.closedOut = Array(seats).fill(false);
    // Every message on one connection arrives in order, so an order is always sent before the frame that
    // reaches its stamp: any delay of a tick or more is safe. Fireline keeps three; the House uses one day.
    this.delay = delay;
    // A game resumed from a save point: the clock (and so every order's stamp) starts there.
    this.tick = startTick;
    this.from = startTick;
    this.seats = seats;
    this.baseMs = baseMs;
    this.prefs = Array(seats).fill(baseMs);
    this.pausesLeft = Array(seats).fill(MAX_PAUSES);
    this.conns = Array(seats).fill(null);
    this.departed = Array(seats).fill(false);
    this.said = Array(seats).fill(false);
    this.seq = Array(seats).fill(0);
    this.sent = Array.from({ length: seats }, () => ({ second: 0, count: 0 }));
    this.emptySince = now;
  }

  get running(): boolean {
    return (
      this.ended === null && this.desyncAt === null && (this.departed.some((d, i) => !d && !this.said[i]) || this.pending) && this.conns.every((c, i) => c !== null || this.departed[i] || this.said[i])
    );
  }

  /** An order is stamped for a tick that has not been played: the clock runs on until it has, though nobody but onlookers is left to see it. */
  private get pending(): boolean {
    return this.log.length > 0 && this.log[this.log.length - 1].tick >= this.tick;
  }

  /** Seats with nobody connected that the others wait for. */
  missing(): number[] {
    return this.conns.flatMap((c, i) => (c || this.departed[i] || this.said[i] ? [] : [i]));
  }

  /**
   * A connection takes its seat (a second connection for one seat replaces the first, which is told).
   * It is sent the whole log and where the clock stands; everyone hears who is still missing.
   */
  join(seat: number, send: Send): boolean {
    if (this.departed[seat]) {
      send({ t: 'refused', why: this.closedOut[seat] ? 'closed' : 'left', reason: this.closedOut[seat] ? 'You were away too long and were closed out of this game' : 'You have left this battle' });
      return false;
    }
    const old = this.conns[seat];
    if (old) old({ t: 'gone', reason: 'This seat was opened somewhere else' });
    this.conns[seat] = send;
    this.emptySince = null;
    this.welcome(seat, send);
    this.tellWaiting();
    return true;
  }
  private welcome(seat: number, send: Send): void {
    send({ t: 'welcome', begun: this.begun, from: this.from, seat, seats: this.seats, upTo: this.tick, orders: this.log, nextSeq: this.seq[seat], desyncAt: this.desyncAt, ended: this.ended, over: this.said.flatMap((x, i) => (x ? [i] : [])), ...this.clock() });
  }

  /**
   * What the portal knows and this relay may not (the ticket's `g` and `i`): a room begun afresh has forgotten who
   * left, and a line can go down before a leaving is heard. A seat gone for good has its leaving order given, if it
   * has not been, so that every browser plays on without it alike; whom nobody waits for is not waited for.
   */
  told(gone: readonly number[], idle: readonly number[]): void {
    for (const seat of gone) {
      if (this.departed[seat] || !this.closeOut) continue;
      this.give(seat, { type: this.closeOut.action });
      this.departed[seat] = true;
      const c = this.conns[seat];
      this.conns[seat] = null;
      c?.({ t: 'refused', why: 'left', reason: 'You have left this battle' });
    }
    for (const seat of idle) this.said[seat] = true;
    if (gone.length || idle.length) this.tellWaiting();
  }
  /**
   * The portal has kept a save point this room has not reached: it was begun from an older one. Whoever has stood here
   * agreed to the later one before he came, or it would not have been kept, so nobody has anything to lose by it: the
   * room begins again there, and everybody in it is told, as by a relay begun afresh. A room in play is always past every
   * save point agreed in it, and a ticket's word on that is the portal's, so no seat can bring this about by itself.
   */
  catchUp(t0: number): void {
    if (t0 <= this.tick) return;
    this.tick = this.from = t0;
    this.begun = randomUUID();
    this.log = [];
    this.seq.fill(0);
    this.said.fill(false);
    this.hashes.clear();
    this.desyncAt = null;
    this.ended = null;
    this.departed.forEach((d, i) => { if (d && this.closeOut) this.give(i, { type: this.closeOut.action }); });
    this.conns.forEach((c, i) => { if (c) this.welcome(i, c); });
  }
  private give(seat: number, action: unknown): void {
    const o: Order = { tick: this.tick + this.delay, side: seat, seq: this.seq[seat]++, action };
    this.log.push(o);
    this.broadcast({ t: 'order', order: o });
  }

  /**
   * A player leaves the battle for good, after surrendering in it (their surrender order is already in
   * the log, sent on this same connection first). The clock runs on without them; they cannot come back.
   */
  depart(seat: number, send: Send, now: number): void {
    if (this.conns[seat] !== send) return;
    this.departed[seat] = true;
    this.conns[seat] = null;
    if (this.conns.every(c => c === null)) this.emptySince = now;
    // The others have the relay's word for it, for the portal: whoever left may not have reached it himself.
    if (this.closeOut) this.broadcast({ t: 'closed', seat, why: 'left', proof: this.closeOut.prove(seat, 'left') });
    this.tellWaiting();
    this.endIfAllSaid('Everybody else has left');
  }

  /** A connection closed. Only the connection holding the seat frees it. */
  leave(seat: number, send: Send, now: number): void {
    if (this.conns[seat] !== send) return;
    this.conns[seat] = null;
    this.awaySince[seat] = now;
    if (this.conns.every(c => c === null)) this.emptySince = now;
    this.tellWaiting();
  }

  private tellWaiting(): void {
    const missing = this.missing();
    this.broadcast(missing.length ? { t: 'wait', missing } : { t: 'go', upTo: this.tick });
  }

  private broadcast(msg: object): void {
    for (const c of this.conns) if (c) c(msg);
  }

  /** An order from a seat: shape and rate checked, stamped, kept and sent to everyone. Null when taken. */
  order(seat: number, action: unknown, now: number): string | null {
    if (this.ended !== null) return 'The battle is over';
    if (!action || typeof action !== 'object' || Array.isArray(action) || typeof (action as { type?: unknown }).type !== 'string') return 'Not an order';
    if ((action as { type: string }).type === 'tick') return 'Nobody orders the clock';
    if (this.said[seat] && (action as { type: string }).type !== this.closeOut?.action) return 'Your game is over';
    if (JSON.stringify(action).length > MAX_ORDER_BYTES) return 'The order is too large';
    const second = Math.floor(now / 1000);
    const r = this.sent[seat];
    if (r.second !== second) {
      r.second = second;
      r.count = 0;
    }
    if (++r.count > MAX_ORDERS_PER_SECOND) return 'Too many orders at once';
    const o: Order = { tick: this.tick + this.delay, side: seat, seq: this.seq[seat]++, action };
    this.log.push(o);
    this.broadcast({ t: 'order', order: o });
    return null;
  }

  /** A seat's fingerprint of the battle at a tick (a departed seat's no longer count). Two seats disagreeing is a desync: everyone is told, and the clock stops. */
  hash(seat: number, tick: unknown, hash: unknown): void {
    if (!Number.isInteger(tick) || (tick as number) < 0 || (tick as number) > this.tick || typeof hash !== 'string' || hash.length > 64 || this.said[seat]) return;
    const t = tick as number;
    let at = this.hashes.get(t);
    if (!at) {
      at = new Map();
      this.hashes.set(t, at);
    }
    at.set(seat, hash);
    if (this.desyncAt === null && new Set(at.values()).size > 1) {
      this.desyncAt = t;
      this.broadcast({ t: 'desync', tick: t, hashes: Object.fromEntries(at) });
    }
    // Once every seat still played has reported a tick, it is settled and forgotten.
    if (at.size >= this.departed.filter((d, i) => !d && !this.said[i]).length) this.hashes.delete(t);
    for (const k of this.hashes.keys()) if (k < this.tick - 600) this.hashes.delete(k);
  }

  /**
   * A seat says its battle is over, or that it only watches from now on: it is waited for no longer, and the others
   * are told. The clock stops for good when every seat still in has said it.
   */
  over(seat: number, reason: string): void {
    if (this.ended !== null || this.said[seat] || this.departed[seat]) return;
    this.said[seat] = true;
    this.broadcast({ t: 'over', seat });
    this.tellWaiting();
    this.endIfAllSaid(reason);
  }
  private endIfAllSaid(reason: string): void {
    this.last = reason;
    if (!this.pending && this.said.some(Boolean) && this.said.every((x, i) => x || this.departed[i])) this.end(reason);
  }
  /** The room is done with: the clock stops for everyone. */
  end(reason: string): void {
    if (this.ended !== null) return;
    this.ended = reason.slice(0, 200);
    this.broadcast({ t: 'ended', reason: this.ended, upTo: this.tick });
  }

  /** Milliseconds a tick now: the slowest pace asked for by a seat still in the game. */
  get ms(): number {
    let ms = 0;
    this.prefs.forEach((p, i) => {
      if (!this.departed[i] && !this.said[i]) ms = Math.max(ms, p);
    });
    return ms || this.baseMs;
  }

  private clock() {
    return { ms: this.ms, prefs: this.prefs.slice(), pausedBy: this.pausedBy, pausesLeft: this.pausesLeft.slice() };
  }

  /** A seat asks for a pace: from a quarter to four times the game's own. The slowest asked for wins. */
  speed(seat: number, ms: unknown): string | null {
    if (typeof ms !== 'number' || !Number.isFinite(ms)) return 'Not a pace';
    this.prefs[seat] = Math.round(Math.min(this.baseMs * 4, Math.max(this.baseMs / 4, ms)));
    this.broadcast({ t: 'clock', ...this.clock() });
    return null;
  }

  /** A seat pauses the clock: once at a time, MAX_PAUSES times a game, for at most MAX_PAUSE_MS. */
  pause(seat: number, now: number): string | null {
    if (this.said[seat]) return 'Your game is over: only those still playing may stop the clock';
    if (this.pausedBy !== null) return 'The clock is already paused';
    if (this.pausesLeft[seat] <= 0) return 'You have used your pauses';
    this.pausesLeft[seat]--;
    this.pausedBy = seat;
    this.pausedUntil = now + MAX_PAUSE_MS;
    this.broadcast({ t: 'clock', ...this.clock() });
    return null;
  }

  /** Any seat resumes a paused clock. */
  resume(): string | null {
    if (this.pausedBy === null) return 'The clock is running';
    this.pausedBy = null;
    this.broadcast({ t: 'clock', ...this.clock() });
    return null;
  }

  /**
   * The server's clock calls this often: when the room runs, is not paused, and its next tick is due at
   * the room's pace, the clock moves one tick. A pause that has run out ends on its own.
   */
  due(now: number): void {
    this.closeOutAway(now);
    if (!this.running) return;
    if (this.pausedBy !== null) {
      if (now < this.pausedUntil) return;
      this.resume();
    }
    if (now < this.nextAt) return;
    // Reckoned from when it was due, not from when it was looked at: the server looks every twenty milliseconds, and a pace of twenty-five would be one of forty.
    this.nextAt = Math.max(this.nextAt, now - 20) + this.ms;
    this.advance();
  }

  /**
   * Close-out (the owner's rule): while at least one seat is here and waiting, a seat away for
   * `closeOut.ms` (counted from when the waiting began, or from when it went, whichever is later) is closed
   * out. The relay gives that seat's leaving order for it, stamped like any order, so every browser applies
   * it on the same tick; the seat is then departed (the clock stops waiting for it, and it cannot come back),
   * and everyone is sent the relay's signed word, which a browser passes to the portal. Nobody is closed out
   * while nobody is here: a table that all left together waits for the first to come back.
   */
  closeOutAway(now: number): void {
    const co = this.closeOut;
    if (!co || this.ended !== null || this.desyncAt !== null) return;
    const here = this.conns.some(c => c !== null);
    const missing = this.missing();
    if (!here || missing.length === 0) {
      this.waitingSince = null;
      return;
    }
    if (this.waitingSince === null) this.waitingSince = now;
    let closed = false;
    for (const seat of missing) {
      if (now - Math.max(this.awaySince[seat], this.waitingSince) < co.ms) continue;
      this.give(seat, { type: co.action, closedOut: true });
      this.departed[seat] = true;
      this.closedOut[seat] = true;
      this.broadcast({ t: 'closed', seat, why: 'closed', proof: co.prove(seat) });
      closed = true;
    }
    if (closed) {
      this.waitingSince = null;
      this.tellWaiting();
      this.endIfAllSaid('Everybody else is out');
    }
  }

  /** One tick of the clock, while every seat is here: everyone may advance to the new tick. */
  advance(): void {
    if (!this.running) return;
    if (this.tick >= MAX_TICKS) {
      this.end('The battle reached the relay\'s two-hour limit');
      return;
    }
    this.tick++;
    this.broadcast({ t: 'frame', upTo: this.tick });
    this.endIfAllSaid(this.last);
  }
}
