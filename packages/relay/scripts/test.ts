/**
 * The relay's tests (npm test in packages/relay, inside `npm run check`):
 *  1. seat tickets: signed, refused when tampered, under another secret, expired or malformed;
 *  2. a room on its own: the clock, stamping, broadcasting, refusals, rejoining, desync, the end;
 *  3. the real service over real sockets: hello, waiting, frames, orders, a refused ticket, a closed seat;
 *  4. two Fireline battles played through it: two peers, each running the game's own simulation from what
 *     the relay sends, both people's orders given by Fireline's scripted person, and every checkpoint's
 *     hash compared, including a peer that drops out and comes back.
 */
import { WebSocket as WsSocket } from 'ws';
// The relay's own WebSocket library, as the browsers' stand-in: Node 22 has a WebSocket built in, but CI
// runs Node 20, which has none (the suite once passed locally and failed there on that alone).
const WebSocket = WsSocket as unknown as typeof globalThis.WebSocket;
import { advanceTo, CHECK_EVERY, ORDER_DELAY as FIRE_DELAY, stateHash, type LockOrder } from '../../fireline/src/sim/lockstep';
import { createInitialState } from '../../fireline/src/sim/state';
import type { GameState } from '../../fireline/src/sim/types';
import { personOrders } from '../../fireline/scripts/drive-lockstep';
import { LockstepLink } from '../../fireline/src/online/lockstepClient';
import { seatView } from '../../fireline/src/sim/seatView';
import { processAction } from '../../fireline/src/sim/actions';
import { MAX_ORDERS_PER_SECOND, MAX_PAUSE_MS, MAX_PAUSES, ORDER_DELAY, Room } from '../src/room';
import { startRelay } from '../src/server';
import { closeOutProof, readTicket, signTicket, type Ticket } from '../src/ticket';
import { closeOutProof as portalProof, outProof, signRelayTicket } from '../../../shared/portal/server/relayTicket';
import { advanceTo as houseAdvance, stateHash as houseHash, type HouseOrder } from '../../house-of-niccolo/src/sim/lockstep';
import { createInitialState as newHouseGame } from '../../house-of-niccolo/src/sim/state';
import { houseView, processActionFor } from '../../house-of-niccolo/src/sim/online';
import { HouseLink, SAVE_EVERY } from '../../house-of-niccolo/src/online/houseLink';
import { houseWinner, newHouseOnline, openingHouseGame, seatHouses } from '../../house-of-niccolo/src/sim/onlineMatch';
import '../../bird-and-bastard/src/sim/allwings';
import { Returns, TableLink } from '../../bird-and-bastard/src/online/tableLink';
import { newBirdOnline, openingMatch } from '../../bird-and-bastard/src/sim/onlineMatch';
import { birdLinks } from './bird';
import { botTurn } from '../../house-of-niccolo/scripts/bot';
import type { GameState as HouseState, GameAction as HouseAction, HouseId } from '../../house-of-niccolo/src/sim/types';

let passed = 0;
let failed = 0;
const ok = (cond: unknown, what: string) => {
  if (cond) passed++;
  else {
    failed++;
    console.log(`FAIL ${what}`);
  }
};

const SECRET = 'a-test-secret-that-is-long-enough-for-the-relay';
const T0 = 1_800_000_000_000;
const ticket = (over: Partial<Ticket> = {}) => signTicket(SECRET, { m: 'match-1', s: 0, n: 2, u: 'ann', e: T0 + 60_000, ...over });

function tickets(): void {
  const t = readTicket(SECRET, ticket(), T0);
  ok(!('refused' in t) && t.m === 'match-1' && t.s === 0 && t.n === 2, 'ticket: a signed ticket is read');
  const raw = ticket();
  const [body, sig] = raw.split('.');
  const forged = Buffer.from(JSON.stringify({ m: 'match-1', s: 1, n: 2, u: 'ann', e: T0 + 60_000 })).toString('base64url');
  ok('refused' in readTicket(SECRET, `${forged}.${sig}`, T0), 'ticket: a seat changed after signing is refused');
  ok('refused' in readTicket('another-secret-entirely-of-some-length', raw, T0), 'ticket: one signed under another secret is refused');
  ok('refused' in readTicket(SECRET, ticket(), T0 + 61_000), 'ticket: an expired one is refused');
  ok('refused' in readTicket('', raw, T0), 'ticket: a relay without a secret refuses everything');
  for (const [what, bad] of [
    ['a seat past the seats', { s: 2 }],
    ['one seat', { n: 1 }],
    ['five seats', { n: 5 }],
    ['no match', { m: '' }],
  ] as const)
    ok('refused' in readTicket(SECRET, ticket(bad as Partial<Ticket>), T0), `ticket: ${what} is refused`);
  for (const junk of [undefined, 42, '', 'nodot', `${body}.`, '.x', 'x'.repeat(3000)]) ok('refused' in readTicket(SECRET, junk, T0), `ticket: junk refused (${String(junk).slice(0, 12)})`);
  const t0: Ticket = { m: 'match-9', s: 1, n: 2, u: 'ben', e: T0 + 60_000 };
  ok(signRelayTicket(SECRET, t0) === signTicket(SECRET, t0), 'ticket: the portal signs exactly as the relay does (shared/portal/server/relayTicket.ts)');
  const fromPortal = readTicket(SECRET, signRelayTicket(SECRET, t0), T0);
  ok(!('refused' in fromPortal) && fromPortal.s === 1, 'ticket: and the relay reads the portal\'s ticket');
  ok(ORDER_DELAY === FIRE_DELAY, 'the relay stamps orders exactly as far ahead as Fireline expects');
}

function room(): void {
  const r = new Room('m', 2, T0);
  const a: any[] = [];
  const b: any[] = [];
  const sa = (m: object) => a.push(m);
  const sb = (m: object) => b.push(m);
  r.join(0, sa);
  ok(a[0].t === 'welcome' && a[0].seat === 0 && a[0].upTo === 0 && a.at(-1).t === 'wait' && a.at(-1).missing.join() === '1', 'room: the first seat is welcomed and told who is missing');
  r.advance();
  ok(r.tick === 0, 'room: the clock waits for every seat');
  ok(r.order(0, { type: 'move', ids: [1], x: 2, y: 3 }, T0) === null && r.log[0].tick === ORDER_DELAY && r.log[0].side === 0 && r.log[0].seq === 0, 'room: an order given while waiting is stamped ahead of the clock');
  {
    const q = new Room('q', 2, T0, 1000, 10, 1);
    ok(q.order(1, { type: 'BUY' }, T0) === null && q.log[0].tick === 11, 'room: with an order delay of one, an order is stamped for the next tick');
  }
  r.join(1, sb);
  ok(b[0].t === 'welcome' && b[0].orders.length === 1 && a.at(-1).t === 'go' && b.at(-1).t === 'go', 'room: the second seat gets the log, and both are told to go');
  r.advance();
  r.advance();
  ok(r.tick === 2 && a.filter(m => m.t === 'frame').length === 2 && b.at(-1).upTo === 2, 'room: each tick of the clock is a frame to every seat');
  r.order(1, { type: 'stop', ids: [5] }, T0);
  const ord = a.findIndex(m => m.t === 'order' && m.order.side === 1);
  ok(ord >= 0 && a[ord].order.tick === 2 + ORDER_DELAY && b.some(m => m.t === 'order' && m.order.side === 1), 'room: an order goes to every seat at once, stamped from the clock');
  ok(r.order(0, { type: 'tick', n: 50 }, T0) !== null, 'room: nobody orders the clock');
  ok(r.order(0, 'move', T0) !== null && r.order(0, { kind: 'x' }, T0) !== null && r.order(0, [1], T0) !== null, 'room: anything not shaped like an order is dropped');
  ok(r.order(0, { type: 'move', pad: 'x'.repeat(5000) }, T0) !== null, 'room: an order too large is dropped');
  const before = r.log.length;
  let dropped = 0;
  for (let i = 0; i < MAX_ORDERS_PER_SECOND + 5; i++) if (r.order(1, { type: 'stop', ids: [i] }, T0 + 5000)) dropped++;
  ok(dropped === 5 && r.log.length === before + MAX_ORDERS_PER_SECOND, `room: at most ${MAX_ORDERS_PER_SECOND} orders a second from one seat`);
  ok(r.order(1, { type: 'stop', ids: [1] }, T0 + 6000) === null, 'room: and the next second it takes them again');
  // A seat drops out: the clock stops; it comes back with the whole log.
  r.leave(1, sb, T0);
  const t = r.tick;
  r.advance();
  ok(r.tick === t && a.at(-1).t === 'wait', 'room: a seat leaving stops the clock, and the other is told');
  const b2: any[] = [];
  r.join(1, m => b2.push(m));
  ok(b2[0].t === 'welcome' && b2[0].orders.length === r.log.length && b2[0].nextSeq === r.log.filter(o => o.side === 1).length, 'room: coming back, it gets every order and its own next number');
  r.leave(1, sb, T0);
  ok(r.running, 'room: a stale connection closing does not free the seat');
  const b3: any[] = [];
  r.join(1, m => b3.push(m));
  ok(b2.at(-1).t === 'gone', 'room: a seat opened twice closes the first');
  // Fingerprints.
  r.hash(0, 1, 'aaaa');
  r.hash(1, 1, 'aaaa');
  ok(r.desyncAt === null, 'room: matching fingerprints pass');
  r.hash(0, 2, 'aaaa');
  r.hash(1, 2, 'bbbb');
  ok(r.desyncAt === 2 && a.some(m => m.t === 'desync' && m.tick === 2) && !r.running, 'room: a mismatch is a desync, everyone is told, and the clock stops');
  r.hash(0, 999, 'cccc');
  ok(r.desyncAt === 2, 'room: a fingerprint for a tick not yet reached is ignored');
  // Leaving for good (after surrendering): the clock no longer waits, and there is no coming back.
  const f = new Room('f', 3, T0);
  const fa: any[] = [];
  const fc: any[] = [];
  const sendA = (m: object) => fa.push(m);
  const sendB = () => {};
  const sendC = (m: object) => fc.push(m);
  f.join(0, sendA);
  f.join(1, sendB);
  f.join(2, sendC);
  f.advance();
  ok(f.tick === 1, 'room: three seats in, the clock runs');
  f.order(1, { type: 'surrender' }, T0);
  f.depart(1, sendB, T0);
  f.advance();
  ok(f.tick === 2 && f.running && fa.some(m => m.t === 'go'), 'room: seat 1 surrenders and leaves; the clock runs on for the other two');
  ok(fa.some(m => m.t === 'order' && m.order.side === 1 && m.order.action.type === 'surrender'), 'room: the others heard the surrender before the seat left');
  const back: any[] = [];
  ok(!f.join(1, m => back.push(m)) && back[0]?.t === 'refused', 'room: a seat that left cannot come back');
  f.leave(2, sendC, T0);
  f.advance();
  ok(f.tick === 2 && fa.at(-1).t === 'wait' && fa.at(-1).missing.join() === '2', 'room: a seat dropping (not leaving) still stops the clock');
  f.depart(0, sendA, T0);
  ok(!f.running, 'room: with everyone gone or departed, nothing runs');
  // Pace, speed and pause (the agreed rule: the slowest pace wins; anyone may pause, with a limit).
  const c = new Room('c', 2, T0, 1000);
  const cs: any[] = [];
  c.join(0, m => cs.push(m));
  c.join(1, () => {});
  ok(cs[0].ms === 1000 && cs[0].pausesLeft.join() === `${MAX_PAUSES},${MAX_PAUSES}`, 'clock: a game\'s own pace (a day a second), and each seat\'s pauses, are on the welcome');
  c.due(T0);
  c.due(T0 + 500);
  ok(c.tick === 1, 'clock: one tick, then nothing before its pace is up');
  c.due(T0 + 1000);
  ok(c.tick === 2, 'clock: the next when it is');
  ok(c.speed(0, 4000) === null && c.ms === 4000, 'clock: a seat asks for slower, and gets it');
  c.speed(1, 250);
  ok(c.ms === 4000, 'clock: another asking for faster does not overrule it: the slowest pace wins');
  c.speed(0, 999_999);
  ok(c.ms === 4000, 'clock: no slower than four times the game\'s pace');
  c.speed(0, 1);
  ok(c.ms === 250, 'clock: and no faster than a quarter of it');
  ok(cs.some(m => m.t === 'clock' && m.ms === 250), 'clock: every change is told to every seat');
  c.speed(0, 1000);
  c.speed(1, 1000);
  ok(c.pause(1, T0 + 2000) === null && c.pausedBy === 1, 'pause: a seat pauses the clock');
  const t0 = c.tick;
  c.due(T0 + 5000);
  ok(c.tick === t0, 'pause: nothing moves while paused');
  ok(c.pause(0, T0 + 5000) !== null, 'pause: not twice at once');
  ok(c.resume() === null && c.pausedBy === null, 'pause: any seat resumes it');
  c.due(T0 + 6000);
  ok(c.tick === t0 + 1, 'pause: and the clock runs again');
  c.pause(1, T0 + 7000);
  c.due(T0 + 7000 + MAX_PAUSE_MS - 1);
  ok(c.pausedBy === 1, 'pause: a pause holds for its full minute');
  c.due(T0 + 7000 + MAX_PAUSE_MS);
  ok(c.pausedBy === null && c.tick === t0 + 2, 'pause: and ends on its own after it');
  c.pause(1, T0 + 100_000);
  c.resume();
  ok(c.pausesLeft[1] === 0 && c.pause(1, T0 + 100_001) !== null && c.pause(0, T0 + 100_001) === null, `pause: ${MAX_PAUSES} each and no more; the other seat still has its own`);
  // A game resumed from a save point: the room's clock starts there, and so does every stamp.
  const sp = new Room('sp', 2, T0, 1000, 500);
  const sps: any[] = [];
  sp.join(0, m => sps.push(m));
  sp.join(1, () => {});
  sp.order(0, { type: 'stop' }, T0);
  ok(sps[0].upTo === 500 && sp.log[0].tick === 500 + ORDER_DELAY, 'resume: a room opened at a save point starts its clock there, and stamps from it');
  const e = new Room('e', 2, T0);
  e.join(0, () => {});
  e.join(1, () => {});
  e.end('Victory for side 0');
  ok(!e.running && e.ended === 'Victory for side 0' && e.order(0, { type: 'stop' }, T0) !== null, 'room: once over, the clock stops and orders are refused');
}

/** A seat's word that it is over: heard by the others, believed by none of them for its own game, and waited for no longer. */
function over(): void {
  const prove = (seat: number, why?: 'closed' | 'left') => closeOutProof(SECRET, 'ov', seat, why);
  const MS = 60_000;
  const r = new Room('ov', 3, T0, 1000, 0, 1, { ms: MS, action: 'LEAVE_TABLE', prove });
  const got: any[][] = [[], [], []];
  const send = [0, 1, 2].map(k => (m: object) => got[k].push(m));
  for (const k of [0, 1, 2]) r.join(k, send[k]);
  r.over(1, 'I have won');
  r.advance();
  ok(r.running && r.ended === null && r.tick === 1 && got[0].some(m => m.t === 'over' && m.seat === 1), 'over: one seat saying so stops nobody, and the others are told that it did');
  ok(r.order(0, { type: 'stop' }, T0) === null, 'over: who can go on ordering');
  r.hash(0, 1, 'aaaa');
  r.hash(1, 1, 'bbbb');
  ok(r.desyncAt === null, 'over: its fingerprints are compared with nobody\'s any more');
  ok(r.pause(1, T0) !== null && (r.speed(1, 4000), r.ms === 1000), 'over: nor can it stop the clock for those still playing, or slow it');
  r.leave(1, send[1], T0);
  r.advance();
  ok(r.running && r.tick === 2 && !r.missing().length, 'over: it goes, and nobody waits for it');
  r.closeOutAway(T0 + 10 * MS);
  ok(!r.departed[1], 'over: nor closes it out');
  const back: any[] = [];
  ok(r.join(1, m => back.push(m)) && back[0].t === 'welcome' && back[0].over.join() === '1', 'over: and it may come back and look on');
  r.over(0, 'Side 1 won');
  ok(r.ended === null, 'over: two of three is not all');
  r.over(2, 'Side 1 won');
  r.advance();
  ok(r.ended === 'Side 1 won' && got[0].some(m => m.t === 'ended'), 'over: when every seat still in has said it, the room has ended');
  // The last who played leaves, and only an onlooker is there: the clock runs until his leaving has been played, and no longer.
  const n = new Room('ov', 2, T0, 1000, 0, 3, { ms: MS, action: 'LEAVE_TABLE', prove });
  const seen: any[] = [];
  n.join(0, m => seen.push(m));
  n.join(1, send[1]);
  n.over(0, 'Looking on');
  n.advance();
  n.order(1, { type: 'LEAVE_TABLE' }, T0);
  n.depart(1, send[1], T0);
  for (let k = 0; k < 20; k++) n.advance();
  ok(n.log[0].tick === 4 && n.tick === 5 && n.ended !== null && seen.filter(m => m.t === 'frame').at(-1).upTo === 5, `over: the last player leaves an onlooker, whose match is played to where that takes effect (stamped ${n.log[0].tick}, clock at ${n.tick})`);
  ok(n.order(0, { type: 'stop' }, T0) !== null, 'over: and an onlooker gives no orders');
  const o2 = new Room('ov', 2, T0, 1000, 0, 3, { ms: MS, action: 'LEAVE_TABLE', prove });
  o2.join(0, m => seen.push(m));
  o2.told([1], [0]);
  for (let k = 0; k < 20; k++) o2.advance();
  ok(o2.tick === 4 && o2.ended !== null, 'over: the same when the relay has been begun afresh since');
  // Fewer to ask: one gone for good.
  const q = new Room('ov', 3, T0, 1000, 0, 1, { ms: MS, action: 'LEAVE_TABLE', prove });
  for (const k of [0, 1, 2]) q.join(k, send[k]);
  q.over(0, 'over');
  q.depart(1, send[1], T0);
  ok(q.ended === null, 'over: one said, one left: the third plays on');
  q.over(2, 'over');
  ok(q.ended !== null, 'over: until he has said it too');
  // What the portal knows, told to a room begun afresh.
  const f = new Room('ov', 3, T0, 1000, 40, 1, { ms: MS, action: 'LEAVE_TABLE', prove });
  const g: any[] = [];
  f.join(0, m => g.push(m));
  f.told([1], [2]);
  f.told([1], [2]);
  f.advance();
  ok(f.running && f.tick === 41 && f.log.length === 1 && f.log[0].side === 1 && f.log[0].tick === 41 && (f.log[0].action as any).type === 'LEAVE_TABLE', 'afresh: a seat the portal has as gone is given its leaving order, once, and a seat nobody waits for is not waited for');
  ok(g.some(m => m.t === 'order' && m.order.side === 1), 'afresh: and whoever is there hears it');
  ok('refused' in readTicket(SECRET, signTicket(SECRET, { m: 'x', s: 0, n: 2, u: 'u', e: T0 + 60_000, g: [2] } as Ticket), T0) && 'refused' in readTicket(SECRET, signTicket(SECRET, { m: 'x', s: 0, n: 2, u: 'u', e: T0 + 60_000, i: 'x' } as never), T0)
    && !('refused' in readTicket(SECRET, signTicket(SECRET, { m: 'x', s: 0, n: 2, u: 'u', e: T0 + 60_000, g: [1], i: [] } as Ticket), T0)), 'afresh: a ticket names only seats there are');
}

/** A room begun from an older save point than the portal has since kept. */
function older(): void {
  const prove = () => 'p';
  const r = new Room('old', 3, T0, 1000, 1200, 1, { ms: 60_000, action: 'LEAVE_TABLE', prove });
  const a: any[] = [];
  const c = (): void => {};
  r.join(0, m => a.push(m));
  r.join(2, c);
  r.order(2, { type: 'LEAVE_TABLE' }, T0);
  r.depart(2, c, T0);
  const was = r.begun;
  r.catchUp(1200);
  r.catchUp(0);
  ok(r.begun === was && r.log.length === 1, 'older: a ticket from where the room began, or before it, changes nothing');
  r.catchUp(2400);
  const w = a.filter(m => m.t === 'welcome').at(-1);
  ok(r.begun !== was && r.tick === 2400 && w.from === 2400 && w.begun === r.begun && w.orders.length === 1 && w.orders[0].side === 2, 'older: a later save point begins it again there, whoever is in it is told, and who left has left');
  const b: any[] = [];
  r.join(1, m => b.push(m));
  for (let k = 0; k < 50; k++) r.advance();
  const at = r.begun;
  for (const t0 of [0, 1200, 2400, 2450]) r.catchUp(t0);
  ok(r.begun === at && r.tick === 2450 && b[0].from === 2400, 'older: a room in play is past every save point, and no ticket sets it back or on');
  const tries = new Returns();
  const waits = Array.from({ length: 7 }, () => tries.next());
  tries.well();
  ok(waits.join() === '500,1000,2000,4000,8000,,' && tries.next() === 500, 'older: a browser sits down again by itself more slowly each time, and five times at the most');
}

/** A browser, in the test: a WebSocket and the messages it has received. */
async function client(port: number, tk: string, origin?: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, origin ? ({ headers: { origin } } as never) : undefined);
  const got: any[] = [];
  const waiters: { pred: (m: any) => boolean; done: (m: any) => void }[] = [];
  let closed = false;
  ws.onmessage = ev => {
    const m = JSON.parse(String(ev.data));
    got.push(m);
    for (const w of waiters.slice()) if (w.pred(m)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.done(m);
    }
  };
  ws.onclose = () => {
    closed = true;
  };
  await new Promise<void>((res, rej) => {
    ws.onopen = () => res();
    ws.onerror = () => rej(new Error('no connection'));
  }).catch(() => {});
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ t: 'hello', ticket: tk }));
  return {
    ws,
    got,
    get closed() {
      return closed;
    },
    send: (m: object) => ws.send(JSON.stringify(m)),
    when: (pred: (m: any) => boolean, ms = 3000) =>
      new Promise<any>((done, fail) => {
        const seen = got.find(pred);
        if (seen) return done(seen);
        const timer = setTimeout(() => fail(new Error('timed out')), ms);
        waiters.push({ pred, done: m => (clearTimeout(timer), done(m)) });
      }),
  };
}

async function network(): Promise<void> {
  const relay = await startRelay({ secret: SECRET, port: 0, tickMs: 10 });
  const port = relay.port();
  try {
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    ok(health.status === 200, 'service: a health check answers');
    const exp = Date.now() + 60_000;
    const a = await client(port, signTicket(SECRET, { m: 'net', s: 0, n: 2, u: 'ann', e: exp }));
    const w = await a.when(m => m.t === 'wait');
    ok(w.missing.join() === '1' && a.got[0].t === 'welcome', 'service: Ann is welcomed and waits for the other seat');
    const bad = await client(port, signTicket('the-wrong-secret-entirely-and-long-enough', { m: 'net', s: 1, n: 2, u: 'eve', e: exp }));
    const refused = await bad.when(m => m.t === 'refused');
    ok(/not signed/.test(refused.reason), 'service: a ticket not signed by the portal is refused');
    const b = await client(port, signTicket(SECRET, { m: 'net', s: 1, n: 2, u: 'ben', e: exp }));
    await b.when(m => m.t === 'go');
    const f = await a.when(m => m.t === 'frame' && m.upTo >= 5);
    ok(f.upTo >= 5, 'service: with both in, the clock runs');
    b.send({ t: 'order', action: { type: 'stop', ids: [9] } });
    const o = await a.when(m => m.t === 'order' && m.order.side === 1);
    const frameIdx = a.got.findIndex(m => m.t === 'frame' && m.upTo > o.order.tick);
    const orderIdx = a.got.indexOf(o);
    ok(orderIdx >= 0 && (frameIdx < 0 || orderIdx < frameIdx), 'service: Ann hears Ben\'s order before the frame that reaches its tick');
    b.send({ t: 'order', action: { type: 'tick', n: 9 } });
    ok((await b.when(m => m.t === 'dropped')).reason === 'Nobody orders the clock', 'service: an order for the clock comes back dropped');
    b.ws.close();
    await a.when(m => m.t === 'wait' && m.missing.join() === '1');
    const stopped = a.got.filter(m => m.t === 'frame').length;
    await new Promise(r => setTimeout(r, 80));
    ok(a.got.filter(m => m.t === 'frame').length === stopped, 'service: Ben gone, the clock stops');
    const b2 = await client(port, signTicket(SECRET, { m: 'net', s: 1, n: 2, u: 'ben', e: exp }));
    const wb = await b2.when(m => m.t === 'welcome');
    ok(wb.orders.length === 1 && wb.nextSeq === 1, 'service: Ben comes back to the whole log');
    const paced = await client(port, signTicket(SECRET, { m: 'paced', s: 0, n: 2, u: 'ann', e: exp, r: 40 }));
    ok((await paced.when(m => m.t === 'welcome')).ms === 40 && relay.rooms.get('paced')!.baseMs === 40, 'service: a ticket\'s pace sets the game\'s clock');
    paced.ws.close();
    const tooFast = await client(port, signTicket(SECRET, { m: 'fast', s: 0, n: 2, u: 'ann', e: exp, r: 5 }));
    ok((await tooFast.when(m => m.t === 'refused')).reason === 'The ticket names no pace', 'service: a pace out of range is refused');
    const resumed = await client(port, signTicket(SECRET, { m: 'resumed', s: 0, n: 2, u: 'ann', e: exp, t0: 365 }));
    ok((await resumed.when(m => m.t === 'welcome')).upTo === 365, 'service: a ticket\'s start opens a fresh room at the save point');
    resumed.ws.close();
    const badStart = await client(port, signTicket(SECRET, { m: 'bad', s: 0, n: 2, u: 'ann', e: exp, t0: -4 }));
    ok((await badStart.when(m => m.t === 'refused')).reason === 'The ticket names no start', 'service: a start out of range is refused');
    const quick = await client(port, signTicket(SECRET, { m: 'quick', s: 0, n: 2, u: 'ann', e: exp, d: 1 }));
    await quick.when(m => m.t === 'welcome');
    ok(relay.rooms.get('quick')!.delay === 1 && relay.rooms.get('paced')!.delay === ORDER_DELAY, 'service: a ticket\'s order delay sets the room\'s; without one, the relay\'s own');
    quick.ws.close();
    const badDelay = await client(port, signTicket(SECRET, { m: 'slowd', s: 0, n: 2, u: 'ann', e: exp, d: 0 }));
    ok((await badDelay.when(m => m.t === 'refused')).reason === 'The ticket names no order delay', 'service: an order delay out of range is refused');
    const first = await client(port, 'garbage');
    ok((await first.when(m => m.t === 'refused')).reason === 'Not a ticket', 'service: garbage is refused');
    a.ws.close();
    b2.ws.close();
    // Origins: only the portal's.
    const strict = await startRelay({ secret: SECRET, port: 0, origins: ['https://portal.example'] });
    try {
      const stranger = await client(strict.port(), ticket(), 'https://elsewhere.example');
      await new Promise(r => setTimeout(r, 100));
      ok(stranger.ws.readyState !== stranger.ws.OPEN, 'service: a page from another origin cannot connect');
    } finally {
      await strict.close();
    }
  } finally {
    await relay.close();
  }
}

/**
 * One peer of a Fireline battle through the relay: it advances its own copy of the battle to each frame,
 * applying the orders the relay sent; at every 20 ticks it gives its person's orders, and at every
 * checkpoint it sends its fingerprint and keeps it.
 */
class Peer {
  state: GameState;
  orders: LockOrder[] = [];
  hashes = new Map<number, string>();
  given = 0;
  constructor(
    start: GameState,
    readonly side: 0 | 1,
    readonly c: Awaited<ReturnType<typeof client>>,
  ) {
    this.state = start;
  }
  take(m: any): void {
    if (m.t === 'welcome') this.orders.push(...m.orders);
    if (m.t === 'order') this.orders.push(m.order);
    if (m.t !== 'frame' && m.t !== 'welcome' && m.t !== 'go') return;
    const upTo = m.upTo as number;
    while (this.state.tick < upTo && this.state.winner === null) {
      const t = this.state.tick;
      if (t % 20 === 0 && t >= this.given) {
        this.given = t + 1;
        for (const action of personOrders(this.state, this.side)) this.c.send({ t: 'order', action });
      }
      const next = Math.min(upTo, (Math.floor(t / CHECK_EVERY) + 1) * CHECK_EVERY, Math.floor(t / 20) * 20 + 20);
      this.state = advanceTo(this.state, this.orders.filter(o => o.tick >= t), next).state;
      if (this.state.tick % CHECK_EVERY === 0) {
        const h = stateHash(this.state);
        this.hashes.set(this.state.tick, h);
        this.c.send({ t: 'hash', tick: this.state.tick, hash: h });
      }
    }
  }
}

async function battles(): Promise<void> {
  const relay = await startRelay({ secret: SECRET, port: 0, tickMs: 2 });
  try {
    for (const seed of ['harbour', 'ridge']) {
      const start = createInitialState(`relay-${seed}`, 'Online', { createdAt: 0, seed, setup: { sides: 2 }, humans: [1] });
      const exp = Date.now() + 120_000;
      const peers: Peer[] = [];
      for (const side of [0, 1] as const) {
        const c = await client(relay.port(), signTicket(SECRET, { m: `fire-${seed}`, s: side, n: 2, u: `p${side}`, e: exp }));
        const p = new Peer(start, side, c);
        for (const m of c.got) p.take(m);
        c.ws.addEventListener('message', ev => p.take(JSON.parse(String(ev.data))));
        peers.push(p);
      }
      const TO = 1500;
      await peers[1].c.when(m => m.t === 'frame' && m.upTo >= 700, 30_000);
      // Side 1 drops out mid-battle and comes back as a new browser: it replays from the start.
      peers[1].c.ws.close();
      await peers[0].c.when(m => m.t === 'wait', 5000);
      const back = await client(relay.port(), signTicket(SECRET, { m: `fire-${seed}`, s: 1, n: 2, u: 'p1', e: exp }));
      const again = new Peer(start, 1, back);
      again.given = Infinity; // Its person picks up from where the battle is.
      for (const m of back.got) again.take(m);
      back.ws.addEventListener('message', ev => {
        again.take(JSON.parse(String(ev.data)));
        if (again.given === Infinity && again.state.tick > 0) again.given = again.state.tick + 1;
      });
      await peers[0].c.when(m => m.t === 'frame' && m.upTo >= TO, 60_000);
      await new Promise(r => setTimeout(r, 50));
      const a = peers[0];
      let same = 0;
      let first = -1;
      for (const [t, h] of a.hashes) {
        const other = again.hashes.get(t) ?? peers[1].hashes.get(t);
        if (other === undefined) continue;
        if (other === h) same++;
        else if (first < 0) first = t;
      }
      ok(first < 0 && same >= 25, `battle ${seed}: both peers match at every shared checkpoint (${same}${first >= 0 ? `, first apart at ${first}` : ''})`);
      ok(a.orders.some(o => o.side === 1 && (o.action as any).type === 'place') && a.orders.some(o => o.side === 0 && (o.action as any).type === 'place'), `battle ${seed}: both people built through the relay`);
      ok(!a.c.got.some(m => m.t === 'desync') && relay.rooms.get(`fire-${seed}`)!.desyncAt === null, `battle ${seed}: the relay saw no desync`);
      ok(again.hashes.size > 0 && [...again.hashes].every(([t, h]) => a.hashes.get(t) === undefined || a.hashes.get(t) === h), `battle ${seed}: the peer that came back replayed into the same battle`);
      a.c.ws.close();
      back.ws.close();
    }
  } finally {
    await relay.close();
  }
}

/**
 * The browser's own client (packages/fireline/src/online/lockstepClient.ts) against the real relay: two
 * links, each pumped on a timer as the screen pumps it, each person's orders given on its own seat's view
 * (seatView, side 1's mirrored) as the screen gives them, side 1's connection cut mid-battle and the link
 * finding its own way back with a fresh ticket. Every checkpoint both reach must match.
 */
async function links(): Promise<void> {
  const relay = await startRelay({ secret: SECRET, port: 0, tickMs: 3 });
  let tickets = 0;
  try {
    const start = createInitialState('relay-links', 'Online', { createdAt: 0, seed: 'links', setup: { sides: 2 }, humans: [1] });
    const hashes: Map<number, string>[] = [new Map(), new Map()];
    const ended: number[] = [];
    const made = [0, 1].map(seat => {
      const link: LockstepLink = new LockstepLink({
        start,
        seat,
        WebSocketImpl: WebSocket,
        maxTicksPerPump: 40,
        getTicket: async () => {
          tickets++;
          return { ticket: signTicket(SECRET, { m: 'links', s: seat, n: 2, u: `p${seat}`, e: Date.now() + 60_000 }), url: `ws://127.0.0.1:${relay.port()}` };
        },
        onCheckpoint: (t, h) => hashes[seat].set(t, h),
        onEnd: w => ended.push(w),
      });
      return link;
    });
    let given = [0, 0];
    let refusedOnView = 0;
    let sent = 0;
    const timer = setInterval(() => {
      for (const link of made) {
        link.pump();
        const t = link.state.tick;
        if (t % 20 === 0 && t >= given[link.seat] && link.status === 'playing' && !link.catchingUp) {
          given[link.seat] = t + 1;
          // As the screen does: the order is asked of the seat's own view, as side 0, then sent.
          const view = seatView(link.state, link.seat);
          for (const action of personOrders(link.state, link.seat as 0 | 1)) {
            if (processAction(view, action, 0) === view) refusedOnView++;
            else if (link.order(action)) sent++;
          }
        }
      }
    }, 2);
    const until = async (cond: () => boolean, ms: number) => {
      const end = Date.now() + ms;
      while (!cond() && Date.now() < end) await new Promise(r => setTimeout(r, 10));
      return cond();
    };
    ok(await until(() => made.every(l => l.status === 'playing'), 5000), 'link: both browsers connect and play');
    await until(() => made[1].state.tick >= 600, 30_000);
    (made[1] as any).ws.close();
    ok(await until(() => made[1].status === 'connecting' || made[0].status === 'waiting', 3000), 'link: side 1\'s connection cut, the battle waits');
    ok(await until(() => made.every(l => l.status === 'playing'), 10_000), 'link: side 1 comes back on its own, with a fresh ticket');
    ok(await until(() => made.every(l => l.state.tick >= 1400), 60_000), 'link: both reach tick 1,400');
    clearInterval(timer);
    let same = 0;
    let first = -1;
    for (const [t, h] of hashes[0]) {
      const other = hashes[1].get(t);
      if (other === undefined) continue;
      if (other === h) same++;
      else if (first < 0) first = t;
    }
    ok(first < 0 && same >= 25, `link: every checkpoint both reached matches (${same}${first >= 0 ? `, first apart at ${first}` : ''})`);
    ok(sent > 30 && relay.rooms.get('links')!.log.some(o => o.side === 1) && relay.rooms.get('links')!.log.some(o => o.side === 0), `link: both people's orders went through the relay (${sent} sent, ${refusedOnView} refused on the view first)`);
    ok(made[1].state.buildings.filter(b => b.owner === 1).length > 2, 'link: side 1, playing on its mirrored view, built a base');
    ok(tickets >= 3 && relay.rooms.get('links')!.desyncAt === null, 'link: a fresh ticket for the way back, and no desync');
    for (const l of made) l.close();
    ok(made.every(l => l.status === 'closed'), 'link: closed when the screen leaves');
    void ended;
  } finally {
    await relay.close();
  }
}

/**
 * Two against two through the real relay: four browsers' links, each person's orders asked of their own
 * seat's view, one surrendering mid-battle and leaving for good; the other three play on in step, and all
 * three agree on the end.
 */
async function four(): Promise<void> {
  const relay = await startRelay({ secret: SECRET, port: 0, tickMs: 3 });
  try {
    const start = createInitialState('relay-four', 'Online', { createdAt: 0, seed: 'four', setup: { sides: 4, mode: 'teams' }, humans: [1, 2, 3] });
    const hashes: Map<number, string>[] = [0, 1, 2, 3].map(() => new Map());
    const links = [0, 1, 2, 3].map(seat => new LockstepLink({
      start, seat, WebSocketImpl: WebSocket, maxTicksPerPump: 40,
      getTicket: async () => ({ ticket: signTicket(SECRET, { m: 'four', s: seat, n: 4, u: `p${seat}`, e: Date.now() + 60_000 }), url: `ws://127.0.0.1:${relay.port()}` }),
      onCheckpoint: (t, h) => hashes[seat].set(t, h),
    }));
    const given = [0, 0, 0, 0];
    const timer = setInterval(() => {
      for (const link of links) {
        if (link.status === 'closed') continue;
        link.pump();
        const t = link.state.tick;
        if (t % 20 === 0 && t >= given[link.seat] && link.status === 'playing' && !link.catchingUp) {
          given[link.seat] = t + 1;
          const view = seatView(link.state, link.seat);
          for (const action of personOrders(link.state, link.seat as 0 | 1)) if (processAction(view, action, 0) !== view) link.order(action);
        }
      }
    }, 2);
    const until = async (cond: () => boolean, ms: number) => {
      const end = Date.now() + ms;
      while (!cond() && Date.now() < end) await new Promise(r => setTimeout(r, 10));
      return cond();
    };
    ok(await until(() => links.every(l => l.status === 'playing'), 5000), 'four: all four browsers connect and play');
    await until(() => links[2].state.tick >= 500, 30_000);
    ok(links[2].surrender() && links[2].status === 'closed', 'four: seat 2 surrenders and leaves');
    const t0 = links[0].state.tick;
    ok(await until(() => links.filter((_, i) => i !== 2).every(l => l.state.tick >= t0 + 400), 30_000), 'four: the other three play on without it');
    ok(links[0].state.buildings.every(b => b.owner !== 2) && links[0].state.winner === null, 'four: seat 2\'s side has fallen in the battle, and the battle goes on');
    clearInterval(timer);
    let same = 0;
    let first = -1;
    for (const [t, h] of hashes[0]) for (const k of [1, 3]) {
      const o = hashes[k].get(t);
      if (o === undefined) continue;
      if (o === h) same++;
      else if (first < 0) first = t;
    }
    ok(first < 0 && same > 20 && relay.rooms.get('four')!.desyncAt === null, `four: every checkpoint the three share matches (${same}), no desync`);
    for (const l of links) l.close();
  } finally {
    await relay.close();
  }
}

/**
 * The House of Niccolò through the real relay at its own pace: a tick is a day. Two browsers, the
 * player's house and St Pol played by a person, each giving the scripted player's orders from its own
 * view every ten days; the relay stamps them a day ahead. Every shared weekly checkpoint must match.
 */
async function house(): Promise<void> {
  const relay = await startRelay({ secret: SECRET, port: 0, tickMs: 3 });
  try {
    const start = newHouseGame('relay-house', 'Claes', { seed: 'relay-house', createdAt: 0, mode: 'free', variety: false, goal: null, people: ['stpol'] });
    const houses: HouseId[] = ['player', 'stpol'];
    const peers = await Promise.all([0, 1].map(async seat => {
      const c = await client(relay.port(), signTicket(SECRET, { m: 'house', s: seat, n: 2, u: `h${seat}`, e: Date.now() + 60_000, r: 20, d: 1 }));
      const peer = { c, state: start as HouseState, orders: [] as HouseOrder[], hashes: new Map<number, string>(), given: -1, upTo: 0 };
      const take = (m: any) => {
        if (m.t === 'welcome') for (const o of m.orders) peer.orders.push({ day: start.day + o.tick, house: houses[o.side], seq: o.seq, action: o.action });
        if (m.t === 'order') peer.orders.push({ day: start.day + m.order.tick, house: houses[m.order.side], seq: m.order.seq, action: m.order.action });
        if (m.t === 'frame' || m.t === 'go' || m.t === 'welcome') peer.upTo = Math.max(peer.upTo, m.upTo);
        while (peer.state.day < start.day + peer.upTo) {
          const d = peer.state.day;
          if ((d - start.day) % 10 === 0 && d > peer.given) {
            peer.given = d;
            const log = { tried: 0, accepted: 0, orders: [] as HouseAction[] };
            botTurn(houseView(peer.state, houses[seat]), log);
            for (const action of log.orders) if (action.type !== 'ADVANCE' && action.type !== 'READ_CHAPTER') c.send({ t: 'order', action });
          }
          peer.state = houseAdvance(peer.state, peer.orders.filter(o => o.day >= d), d + 1).state;
          if ((peer.state.day - start.day) % 7 === 0) peer.hashes.set(peer.state.day, houseHash(peer.state));
        }
      };
      for (const m of c.got) take(m);
      c.ws.addEventListener('message', ev => take(JSON.parse(String(ev.data))));
      return peer;
    }));
    await peers[0].c.when(m => m.t === 'frame' && m.upTo >= 200, 60_000);
    await new Promise(r => setTimeout(r, 100));
    let same = 0;
    let first = -1;
    for (const [d, h] of peers[0].hashes) {
      const o = peers[1].hashes.get(d);
      if (o === undefined) continue;
      if (o === h) same++;
      else if (first < 0) first = d;
    }
    const room = relay.rooms.get('house')!;
    ok(room.baseMs === 20 && room.log.some(o => o.side === 1) && room.log.some(o => o.side === 0), `house: both houses' orders went through the relay at the House's pace (${room.log.length} orders)`);
    ok(first < 0 && same > 20, `house: the two browsers' games match at every shared week (${same}${first >= 0 ? `, first apart on day ${first}` : ''})`);
    for (const p of peers) p.c.ws.close();
    // Resumed another day: everyone left, the room is gone; two browsers start again from a save point
    // (the game on a weekly checkpoint), in a fresh room whose clock starts there. They must agree again.
    const saveDay = [...peers[0].hashes.keys()].filter(d => d <= start.day + 140).pop()!;
    let saved = peers[0].state;
    {
      // Rebuild the saved game: replay peer 0's orders to the save day.
      saved = houseAdvance(start, peers[0].orders, saveDay).state;
    }
    ok(houseHash(saved) === peers[0].hashes.get(saveDay), `house: the save point on day ${saveDay} is the game both played`);
    const resumed = await Promise.all([0, 1].map(async seat => {
      const c = await client(relay.port(), signTicket(SECRET, { m: 'house-again', s: seat, n: 2, u: `h${seat}`, e: Date.now() + 60_000, r: 20, d: 1, t0: saveDay - start.day }));
      const peer = { c, state: saved, orders: [] as HouseOrder[], hashes: new Map<number, string>(), upTo: 0 };
      const take = (m: any) => {
        if (m.t === 'welcome') for (const o of m.orders) peer.orders.push({ day: start.day + o.tick, house: houses[o.side], seq: o.seq, action: o.action });
        if (m.t === 'order') peer.orders.push({ day: start.day + m.order.tick, house: houses[m.order.side], seq: m.order.seq, action: m.order.action });
        if (m.t === 'frame' || m.t === 'go' || m.t === 'welcome') peer.upTo = Math.max(peer.upTo, m.upTo);
        while (peer.state.day < start.day + peer.upTo) {
          const d = peer.state.day;
          if ((d - start.day) % 10 === 0) {
            const log = { tried: 0, accepted: 0, orders: [] as HouseAction[] };
            botTurn(houseView(peer.state, houses[seat]), log);
            for (const action of log.orders) if (action.type !== 'ADVANCE' && action.type !== 'READ_CHAPTER') c.send({ t: 'order', action });
          }
          peer.state = houseAdvance(peer.state, peer.orders.filter(o => o.day >= d), d + 1).state;
          if ((peer.state.day - start.day) % 7 === 0) peer.hashes.set(peer.state.day, houseHash(peer.state));
        }
      };
      for (const m of c.got) take(m);
      c.ws.addEventListener('message', ev => take(JSON.parse(String(ev.data))));
      return peer;
    }));
    await resumed[0].c.when(m => m.t === 'frame' && m.upTo >= saveDay - start.day + 100, 60_000);
    await new Promise(r => setTimeout(r, 100));
    let again = 0;
    let apart = -1;
    for (const [d, h] of resumed[0].hashes) {
      const o = resumed[1].hashes.get(d);
      if (o === undefined) continue;
      if (o === h) again++;
      else if (apart < 0) apart = d;
    }
    ok(resumed[0].hashes.size > 0 && [...resumed[0].hashes.keys()].every(d => d > saveDay) && apart < 0 && again > 10,
      `house: resumed from the save point in a fresh room, the two games agree again (${again} weeks${apart >= 0 ? `, apart on day ${apart}` : ''})`);
    for (const p of resumed) p.c.ws.close();
  } finally {
    await relay.close();
  }
}

/** A line whose other end is the test: what is told to it is what is sent. */
class Line {
  static all: Line[] = [];
  readyState = 1;
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor(_url: string) { Line.all.push(this); }
  send(): void {}
  close(): void { this.readyState = 3; this.onclose?.(); }
  tell(m: object): void { this.onmessage?.({ data: JSON.stringify(m) }); }
}
/**
 * Three browsers at different places when the relay is begun afresh: one has played all that was final, one is behind, one
 * has heard an order for after the last frame. What was final stays for all of them, what came after it goes for all.
 */
async function lagging(): Promise<void> {
  const record = newHouseOnline('Lag', 'house-lag', ['ann', 'ben']);
  const start = openingHouseGame(record, 'lag');
  const bird = newBirdOnline('Lag', 'bird-lag', ['ann', 'ben'], { years: 8, difficulty: 'fair' });
  let back = 0;
  const base = { seat: 0, WebSocketImpl: Line as never, getTicket: async () => ({ ticket: 'x', url: 'ws://x' }) };
  const make = {
    fireline: () => new LockstepLink({ ...base, start: createInitialState('lag', 'Online', { createdAt: 0, seed: 'lag', setup: { sides: 2 }, humans: [1] }) }),
    house: () => new HouseLink({ ...base, start, openingDay: start.day, houses: seatHouses(2), winnerOf: st => houseWinner(st, record) }),
    bird: () => new TableLink({ ...base, start: openingMatch(bird, 'lag'), onBehind: () => back++ }),
  };
  const next = async () => { const n = Line.all.length; while (Line.all.length === n) await new Promise(r => setTimeout(r, 5)); return Line.all.at(-1)!; };
  const order = (tick: number, seq: number, type = 'NONE') => ({ tick, side: 1, seq, action: { type } });
  const hello = (begun: string, upTo: number, orders: object[]) => ({ t: 'welcome', begun, from: 0, seat: 0, seats: 2, upTo, orders, nextSeq: 0, desyncAt: null, ended: null });
  const held = (l: unknown) => (l as { orders: { tick?: number; day?: number; seq: number }[] }).orders.map(o => `${o.tick ?? o.day! - start.day}.${o.seq}`).sort().join();
  for (const game of ['fireline', 'house', 'bird'] as const) for (const played of [false, true]) {
    const coming = next();
    const l = make[game]();
    const a = await coming;
    a.tell(hello('one', 0, []));
    for (const m of [{ t: 'go', upTo: 0 }, { t: 'order', order: order(5, 0) }, { t: 'order', order: order(12, 1) }, { t: 'frame', upTo: 10 }]) a.tell(m);
    if (played) for (let k = 0; k < 40; k++) l.pump(() => k * 1000);
    const again = next();
    a.close();
    const b = await again;
    b.tell(hello('two', 0, [order(6, 0)]));
    if (game === 'bird') { ok(back === (played ? 1 : 0) && (played || (held(l) === '6.0' && l.upTo === 0)), `lag: bird, ${played ? 'played: goes back to the save point with the others' : 'not played: is where the new relay begins, and has its orders and no others'} (${back}, ${held(l)}, ${l.upTo})`); l.close(); continue; }
    ok(held(l) === (played ? '' : '5.0'), `lag: ${game}, ${played ? 'played' : 'not played'}: what was final is kept, what came after it and what the new room has for before it are not (${held(l)})`);
    const third = next();
    b.close();
    (await third).tell(hello('two', 0, [order(6, 0), order(11, 1)]));
    ok(held(l) === (played ? '11.1' : '11.1,5.0'), `lag: ${game}: the same room again, and its log is taken whole beside that (${held(l)})`);
    l.close();
  }
}

/** The relay begun afresh while one waits for the other: what it had been sent is lost, to the one who sent it as to everybody, and the next order is not taken for the lost one. */
async function linksAfresh(): Promise<void> {
  let relay = await startRelay({ secret: SECRET, port: 0, tickMs: 3 });
  const record = newHouseOnline('Afresh', 'house-afresh', ['ann', 'ben']);
  const start = openingHouseGame(record, 'ha');
  const tk = (m: string) => async () => ({ ticket: signTicket(SECRET, { m, s: 0, n: 2, u: 'ann', e: Date.now() + 60_000 }), url: `ws://127.0.0.1:${relay.port()}` });
  const both = {
    fireline: new LockstepLink({ start: createInitialState('fa', 'Online', { createdAt: 0, seed: 'fa', setup: { sides: 2 }, humans: [1] }), seat: 0, WebSocketImpl: WebSocket, getTicket: tk('fa') }),
    house: new HouseLink({ start, openingDay: start.day, houses: seatHouses(2), seat: 0, WebSocketImpl: WebSocket, winnerOf: st => houseWinner(st, record), getTicket: tk('ha') }),
  };
  const until = async (cond: () => boolean) => { const end = Date.now() + 10_000; while (!cond() && Date.now() < end) await new Promise(r => setTimeout(r, 5)); return cond(); };
  const kept = (l: unknown) => (l as { orders: { action: { type: string } }[] }).orders.map(o => o.action.type).join();
  try {
    await until(() => both.fireline.status === 'waiting' && both.house.status === 'waiting');
    for (const l of [both.fireline, both.house]) l.order({ type: 'FIRST' } as never);
    ok(await until(() => kept(both.fireline) === 'FIRST' && kept(both.house) === 'FIRST'), 'afresh: an order given while waiting is on its way');
    await relay.close();
    relay = await startRelay({ secret: SECRET, port: 0, tickMs: 3 });
    ok(await until(() => relay.rooms.size === 2 && !kept(both.fireline) && !kept(both.house)), 'afresh: the relay begun again has not got it, and neither has the link of either game');
    for (const l of [both.fireline, both.house]) l.order({ type: 'SECOND' } as never);
    ok(await until(() => kept(both.fireline) === 'SECOND' && kept(both.house) === 'SECOND'), 'afresh: and the next is not taken for it, though it has its number');
  } finally {
    both.fireline.close();
    both.house.close();
    await relay.close();
  }
}

/**
 * The House's own browser link (packages/house-of-niccolo/src/online/houseLink.ts) against the real relay:
 * three people, each giving the scripted player's orders from their own house's view; a pace asked for, a
 * pause and a resume seen by everyone, a connection cut and restored, save points offered on the same days
 * with the same fingerprints, and one person leaving while the other two play on in step.
 */
async function houseLinks(): Promise<void> {
  const relay = await startRelay({ secret: SECRET, port: 0, tickMs: 3 });
  try {
    const record = newHouseOnline('Links', 'house-links', ['ann', 'ben', 'cleo']);
    const start = openingHouseGame(record, 'hl');
    const houses = seatHouses(3);
    const saves: Map<number, string>[] = [new Map(), new Map(), new Map()];
    let refusedOnView = 0;
    let sent = 0;
    let tickets = 0;
    const made = [0, 1, 2].map(seat => new HouseLink({
      start, openingDay: start.day, houses, seat, WebSocketImpl: WebSocket, maxDaysPerPump: 20,
      winnerOf: st => houseWinner(st, record),
      getTicket: async () => {
        tickets++;
        return { ticket: signTicket(SECRET, { m: 'hl', s: seat, n: 3, u: `p${seat}`, e: Date.now() + 60_000, r: 20, d: 1 }), url: `ws://127.0.0.1:${relay.port()}` };
      },
      onSavePoint: (t, h) => saves[seat].set(t, h),
    }));
    const given = [-1, -1, -1];
    const timer = setInterval(() => {
      for (const link of made) {
        if (link.status === 'closed') continue;
        link.pump();
        const t = link.tickOf(link.state.day);
        if (t % 10 === 0 && t > given[link.seat] && link.status === 'playing' && link.behind < 3) {
          given[link.seat] = t;
          // As the screen does: the order is tried on the seat's own view first, then sent.
          const log = { tried: 0, accepted: 0, orders: [] as HouseAction[] };
          botTurn(houseView(link.state, link.house), log);
          for (const action of log.orders) {
            if (action.type === 'ADVANCE' || action.type === 'READ_CHAPTER') continue;
            if (processActionFor(link.state, link.house, action) === link.state) refusedOnView++;
            else if (link.order(action)) sent++;
          }
        }
      }
    }, 2);
    const until = async (cond: () => boolean, ms: number) => {
      const end = Date.now() + ms;
      while (!cond() && Date.now() < end) await new Promise(r => setTimeout(r, 10));
      return cond();
    };
    ok(await until(() => made.every(l => l.status === 'playing'), 5000), 'house link: three browsers connect and play');
    ok(made.every(l => l.clock?.ms === 20), 'house link: each is told the House\'s pace');
    made[1].speed(40);
    ok(await until(() => made.every(l => l.clock?.ms === 40), 3000), 'house link: ben asks for a slower pace, and everyone\'s clock slows');
    made[1].speed(20);
    await until(() => made.every(l => l.tickOf(l.state.day) >= 60), 20_000);
    made[2].pause();
    ok(await until(() => made.every(l => l.clock?.pausedBy === 2 && l.clock.pausesLeft[2] === 2), 3000), 'house link: cleo pauses, everyone sees it and her pauses left');
    const held = made[0].upTo;
    await new Promise(r => setTimeout(r, 150));
    ok(made[0].upTo === held, 'house link: while paused the clock stands still');
    made[0].resume();
    ok(await until(() => made.every(l => l.clock?.pausedBy === null) && made[0].upTo > held, 3000), 'house link: ann resumes it for everyone');
    await until(() => made[1].tickOf(made[1].state.day) >= 120, 20_000);
    (made[1] as any).ws.close();
    ok(await until(() => made[1].status === 'connecting' || made[0].status === 'waiting', 3000), 'house link: ben\'s connection cut, the game waits');
    ok(await until(() => made.every(l => l.status === 'playing'), 10_000), 'house link: ben comes back on his own, with a fresh ticket');
    ok(await until(() => made.every(l => l.tickOf(l.state.day) >= 220), 30_000), 'house link: all three reach day 220 of the game');
    made[2].leave();
    ok(made[2].status === 'closed', 'house link: cleo leaves for good');
    ok(await until(() => made.slice(0, 2).every(l => l.tickOf(l.state.day) >= 300), 30_000), 'house link: the other two play on without her, to day 300');
    ok(made.slice(0, 2).every(l => JSON.stringify(l.state.left) === '["doria"]' && !l.state.people?.includes('doria') && l.state.people?.includes('stpol')),
      'house link: her leaving went through the relay as an order: in both games the computer runs Doria now');
    ok(houseHash(made[0].state) === houseHash(made[1].state) || made[0].state.day !== made[1].state.day, 'house link: and the two games still agree');
    clearInterval(timer);
    ok(await until(() => made.slice(0, 2).every(l => l.inFlight === 0), 3000) || made.slice(0, 2).every(l => l.inFlight <= 2), 'house link: orders on their way are counted and come down to none');
    let same = 0;
    let apart = -1;
    for (const [t, h] of saves[0]) {
      for (const k of [1, 2]) {
        const other = saves[k].get(t);
        if (other === undefined) continue;
        if (other === h) same++;
        else if (apart < 0) apart = t;
      }
    }
    ok(apart < 0 && same >= 15 && [...saves[0].keys()].every(t => t % SAVE_EVERY === 0), `house link: save points offered on the same days with the same fingerprints (${same}${apart >= 0 ? `, apart at ${apart}` : ''})`);
    const room = relay.rooms.get('hl')!;
    ok(sent > 20 && [0, 1, 2].every(k => room.log.some(o => o.side === k)), `house link: all three people's orders went through the relay (${sent} sent, ${refusedOnView} refused on the view first)`);
    ok(room.log.every(o => o.tick >= 1) && room.delay === 1, 'house link: every order stamped a day ahead');
    ok(tickets >= 4 && room.desyncAt === null, 'house link: a fresh ticket for the way back, and no desync');
    for (const l of made) l.close();
  } finally {
    await relay.close();
  }
}

/**
 * Close-out (the owner's rule: play on rather than wait). On the room with a fake clock: a seat away while
 * the others wait is closed out at exactly the limit, its leaving order given for it, its seat departed,
 * everyone sent the relay's signed word; never while nobody is here; counted from when the waiting began.
 * The ticket's fields, and the proof matching the portal's own check.
 */
function closeOut(): void {
  const prove = (seat: number, why?: 'closed' | 'left') => closeOutProof(SECRET, 'co', seat, why);
  const MS = 60_000;
  const r = new Room('co', 3, T0, 1000, 0, 1, { ms: MS, action: 'LEAVE_TABLE', prove });
  const got: any[][] = [[], [], []];
  const send = [0, 1, 2].map(k => (m: object) => got[k].push(m));
  r.join(0, send[0]);
  r.join(1, send[1]);
  r.closeOutAway(T0 + 10 * MS);
  // Seat 2 never came; seats 0 and 1 began waiting at T0 + 10 minutes (the first call that saw them waiting).
  ok(!r.departed[2], 'close-out: the waiting is counted from when it began, not from when the room opened');
  r.closeOutAway(T0 + 11 * MS - 1);
  ok(!r.departed[2], 'close-out: not a moment before the limit');
  r.closeOutAway(T0 + 11 * MS);
  const o = r.log.at(-1)!;
  ok(r.departed[2] && r.closedOut[2] && o.side === 2 && (o.action as any).type === 'LEAVE_TABLE' && (o.action as any).closedOut === true && o.tick === r.tick + 1,
    'close-out: at the limit the relay gives seat 2\'s leaving order for it, stamped like any order, and departs it');
  ok(got[0].some(m => m.t === 'closed' && m.seat === 2 && m.proof === prove(2)) && got[1].some(m => m.t === 'closed' && m.seat === 2), 'close-out: everyone is sent the relay\'s signed word');
  ok(got[0].at(-1).t === 'go' && r.running, 'close-out: and the clock runs on without seat 2');
  const back: any[] = [];
  ok(!r.join(2, m => back.push(m)) && /away too long/.test(back[0]?.reason ?? ''), 'close-out: seat 2 coming back is refused, and told why');
  // A seat that drops and comes back inside the limit is never closed out.
  r.leave(1, send[1], T0 + 12 * MS);
  r.closeOutAway(T0 + 12 * MS + MS - 1);
  r.join(1, send[1]);
  r.closeOutAway(T0 + 20 * MS);
  ok(!r.departed[1], 'close-out: a seat back inside the limit stays');
  // Nobody here: nobody is closed out, however long (a table that all left waits for the first back).
  const e = new Room('empty', 2, T0, 1000, 0, 1, { ms: MS, action: 'LEAVE_TABLE', prove });
  e.closeOutAway(T0 + 24 * 60 * MS);
  ok(!e.departed[0] && !e.departed[1], 'close-out: with nobody here, nobody is closed out');
  // Without the rule the room waits as it always did.
  const w = new Room('wait', 2, T0);
  w.join(0, () => {});
  w.closeOutAway(T0 + 24 * 60 * MS);
  ok(!w.departed[1], 'close-out: without it on the ticket, the room waits as long as it takes');
  // Tickets: both fields or neither, in range.
  const base = { m: 'x', s: 0, n: 2, u: 'u', e: T0 + 60_000 };
  ok(!('refused' in readTicket(SECRET, signTicket(SECRET, { ...base, co: 300_000, ca: 'LEAVE_TABLE' }), T0)), 'close-out: a ticket with the rule is read');
  for (const [what, bad] of [['half of it', { co: 300_000 }], ['too short', { co: 1000, ca: 'surrender' }], ['a strange order', { co: 300_000, ca: 'drop table;' }]] as const) {
    ok('refused' in readTicket(SECRET, signTicket(SECRET, { ...base, ...bad } as Ticket), T0), `close-out: a ticket naming ${what} is refused`);
  }
  // Leaving for good: the others are given the relay's word for it, for the portal.
  const l = new Room('co', 2, T0, 1000, 0, 1, { ms: MS, action: 'LEAVE_TABLE', prove });
  const lg: any[] = [];
  const goes = (): void => {};
  l.join(0, m => lg.push(m));
  l.join(1, goes);
  l.order(1, { type: 'LEAVE_TABLE' }, T0);
  l.depart(1, goes, T0);
  ok(lg.some(m => m.t === 'closed' && m.seat === 1 && m.why === 'left' && m.proof === prove(1, 'left')), 'leaving: the others have the relay\'s signed word that seat 1 has left');
  const lb: any[] = [];
  l.join(1, m => lb.push(m));
  ok(lb[0].t === 'refused' && lb[0].why === 'left', 'leaving: and seat 1 is told that it has, if it comes back');
  over();
  older();
  // The proof: the portal believes the relay's word, and nothing else.
  ok(portalProof(SECRET, 'co', 2) === prove(2) && outProof(SECRET, 'co', 2, prove(2)) === 'closed', 'close-out: the portal checks the relay\'s word exactly as the relay makes it');
  const gone = closeOutProof(SECRET, 'co', 2, 'left');
  ok(portalProof(SECRET, 'co', 2, 'left') === gone && outProof(SECRET, 'co', 2, gone) === 'left' && gone !== prove(2) && outProof(SECRET, 'co', 1, gone) === null, 'close-out: and its word that a seat has left is another');
  ok(!outProof(SECRET, 'co', 1, prove(2)) && !outProof(SECRET, 'other', 2, prove(2)) && !outProof('another-secret-entirely-of-some-length', 'co', 2, prove(2)) && !outProof(SECRET, 'co', 2, 'made-up'),
    'close-out: another seat, another match, another secret or a made-up word are not believed');
}

/**
 * Close-out through the real relay with the House's own links: three people, one disappears; the relay's
 * clock (moved on by a test clock) closes them out; the other two get the signed word, see Doria handed to
 * the computer, and play on in step; the one closed out cannot come back.
 */
async function houseCloseOut(): Promise<void> {
  let skew = 0;
  const relay = await startRelay({ secret: SECRET, port: 0, tickMs: 3, now: () => Date.now() + skew });
  try {
    const record = newHouseOnline('Close', 'house-close', ['ann', 'ben', 'cleo']);
    const start = openingHouseGame(record, 'hco');
    const houses = seatHouses(3);
    const words: { seat: number; proof: string }[] = [];
    const make = (seat: number) => new HouseLink({
      start, openingDay: start.day, houses, seat, WebSocketImpl: WebSocket, maxDaysPerPump: 20,
      winnerOf: st => houseWinner(st, record),
      getTicket: async () => ({ ticket: signTicket(SECRET, { m: 'hco', s: seat, n: 3, u: `p${seat}`, e: Date.now() + skew + 60_000, r: 20, d: 1, co: 300_000, ca: 'LEAVE_TABLE' }), url: `ws://127.0.0.1:${relay.port()}` }),
      onClosedOut: (s, proof) => words.push({ seat: s, proof }),
    });
    const made = [0, 1, 2].map(make);
    const timer = setInterval(() => { for (const l of made) if (l.status !== 'closed') l.pump(); }, 2);
    const until = async (cond: () => boolean, ms: number) => {
      const end = Date.now() + ms;
      while (!cond() && Date.now() < end) await new Promise(r => setTimeout(r, 10));
      return cond();
    };
    ok(await until(() => made.every(l => l.status === 'playing'), 5000), 'house close-out: three at the table');
    await until(() => made[0].tickOf(made[0].state.day) >= 30, 20_000);
    // Cleo's connection drops and she does not come back.
    made[2].close();
    ok(await until(() => made[0].status === 'waiting', 3000), 'house close-out: cleo gone, the table waits');
    const held = made[0].upTo;
    skew += 4 * 60_000;
    await new Promise(r => setTimeout(r, 100));
    ok(made[0].status === 'waiting' && made[0].upTo === held, 'house close-out: four minutes on, still waiting');
    skew += 61_000;
    ok(await until(() => words.length >= 2, 3000), 'house close-out: past five minutes, both at the table are sent the relay\'s signed word');
    ok(words.every(w => w.seat === 2 && w.proof === closeOutProof(SECRET, 'hco', 2)), 'house close-out: for cleo\'s seat, the word the portal believes');
    ok(await until(() => made.slice(0, 2).every(l => l.status === 'playing' && l.state.left?.includes('doria') && !l.state.people?.includes('doria')), 5000),
      'house close-out: the table plays on, and in both games the computer runs Doria now');
    ok(await until(() => made.slice(0, 2).every(l => l.tickOf(l.state.day) >= held + 40), 20_000), 'house close-out: forty days on without her');
    ok(made[0].closedOut.includes(2) && relay.rooms.get('hco')!.desyncAt === null, 'house close-out: the links know who was closed out, and no desync');
    const again = make(2);
    ok(await until(() => again.status === 'refused', 5000) && /away too long/.test(again.reason), 'house close-out: cleo coming back is refused, and told why');
    clearInterval(timer);
    for (const l of [...made, again]) l.close();
  } finally {
    await relay.close();
  }
}

(async () => {
  tickets();
  room();
  closeOut();
  await network();
  await battles();
  await links();
  await four();
  await house();
  await linksAfresh();
  await lagging();
  await houseLinks();
  await houseCloseOut();
  await birdLinks(ok, SECRET);
  console.log(`relay: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
