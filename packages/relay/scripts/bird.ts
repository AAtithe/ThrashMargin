/**
 * Rivals (Rise of The Bird and The Bastard) through the relay over real sockets, by the browser's own end of the line (src/online/tableLink.ts there): three
 * people ordering, one line cut, a pace and a pause, a save point agreed, the relay begun afresh, one getting up and one closed out.
 */
import '../../bird-and-bastard/src/sim/allwings';
import { WebSocket } from 'ws';
import { ORDER_DELAY as BIRD_DELAY, SAVE_EVERY, TICK_MS as BIRD_TICK, openSavePoint, savePoint, stateHash } from '../../bird-and-bastard/src/sim/lockstep';
import { houseView, noTerms, offersTo } from '../../bird-and-bastard/src/sim/online';
import { newBirdOnline, openingMatch } from '../../bird-and-bastard/src/sim/onlineMatch';
import { refusal } from '../../bird-and-bastard/src/sim/orders';
import { TableLink } from '../../bird-and-bastard/src/online/tableLink';
import type { GameAction, GameState } from '../../bird-and-bastard/src/sim/types';
import { ORDER_DELAY, TICK_MS } from '../src/room';
import { startRelay } from '../src/server';
import { closeOutProof, signTicket } from '../src/ticket';

export async function birdLinks(ok: (c: unknown, what: string) => void, secret: string): Promise<void> {
  ok(BIRD_DELAY === ORDER_DELAY && BIRD_TICK === TICK_MS, 'bird: its orders are stamped, and its clock goes, exactly as the relay has it (sim/lockstep.ts)');
  let skew = 0;
  let relay = await startRelay({ secret, port: 0, tickMs: 2, now: () => Date.now() + skew });
  const record = newBirdOnline('Three houses', 'relay-test', ['ann', 'ben', 'cat'], { years: 8, difficulty: 'fair' });
  const opening = openingMatch(record, 'bird');
  /** The portal, as far as this wants one: what each seat says of each save point, and the last that all have said the same of. */
  const said = [0, 1, 2].map(() => new Map<number, string>());
  let kept: { tick: number; raw: string } | null = null;
  const words: { seat: number; proof: string }[] = [];
  let afresh = 0;
  const from = (): GameState => (kept ? openSavePoint(JSON.parse(kept.raw))! : opening);
  const sit = (seat: number): TableLink => new TableLink({
    start: from(), seat, WebSocketImpl: WebSocket as unknown as typeof globalThis.WebSocket,
    getTicket: async () => ({ ticket: signTicket(secret, { m: 'bird', s: seat, n: 3, u: `p${seat}`, e: Date.now() + skew + 60_000, co: 300_000, ca: 'LEAVE_TABLE', ...(kept ? { t0: kept.tick } : {}) }), url: `ws://127.0.0.1:${relay.port()}` }),
    onSavePoint: (tick, hash, s) => { said[seat].set(tick, hash); if (made.filter(l => l.status !== 'closed').every(l => said[l.seat].get(tick) === hash) && tick > (kept?.tick ?? 0)) kept = { tick, raw: JSON.stringify(savePoint(s)) }; },
    onClosedOut: (s, proof) => words.push({ seat: s, proof }),
    onBehind: () => { afresh++; made[seat] = sit(seat); },
  });
  const made: TableLink[] = [];
  for (const k of [0, 1, 2]) made.push(sit(k));
  const now = () => performance.now();
  let sent = 0;
  const given = [0, 0, 0];
  /** What each orders, as the screen does it: tried on his own view first. */
  const turn = (l: TableLink) => {
    const v = houseView(l.state, l.seat);
    const t = noTerms();
    t.truce = 1 + (Math.floor(l.state.tick / 100) % 3);
    t.gives.silver = 12;
    const want: GameAction[] = [{ type: 'TRADE', good: 'peat', sell: 20 + (Math.floor(l.state.tick / 50) % 9), buy: 0 }, { type: 'OFFER', house: 1 + (Math.floor(l.state.tick / 200) % 2), terms: t }, ...offersTo(v).slice(0, 1).map((b): GameAction => ({ type: 'TAKE', bargain: b.id }))];
    for (const a of want) if (refusal(v, a) === null && l.order(a) === null) sent++;
  };
  const timer = setInterval(() => {
    for (const l of made.slice()) {
      if (l.status === 'closed' || l.status === 'refused') continue;
      l.pump(now, 6);
      if (l.status === 'playing' && l.behind < 40 && l.state.tick >= given[l.seat] + 50) { given[l.seat] = l.state.tick; turn(l); }
    }
  }, 2);
  const until = async (cond: () => boolean, ms: number) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await new Promise(r => setTimeout(r, 5)); return cond(); };
  try {
    ok(await until(() => made.every(l => l.status === 'playing' && l.state.tick > 100), 20_000), 'bird link: three sit down and play');
    made[1].speed(0.25);
    ok(await until(() => made.every(l => l.clock?.ms === 8), 3000), 'bird link: one asks for a slower pace than the relay has, and gets the slowest there is');
    (made[1] as unknown as { send(m: object): void }).send({ t: 'speed', ms: 2 });
    await until(() => made.every(l => l.clock?.ms === 2), 3000);
    made[2].pause();
    ok(await until(() => made.every(l => l.clock?.pausedBy === 2 && l.clock.pausesLeft[2] === 2), 3000), 'bird link: one stops the clock, and all see who');
    await until(() => made.every(l => l.behind === 0), 5000);
    const held = made.map(l => l.state.tick);
    await new Promise(r => setTimeout(r, 120));
    ok(made.every((l, i) => l.state.tick === held[i]) && new Set(made.map(l => stateHash(l.state))).size === 1, 'bird link: it stands still, and all three have the same match');
    made[0].resume();
    ok(await until(() => made.every(l => l.state.tick > held[0] + 20), 5000), 'bird link: another starts it again');
    (made[1] as unknown as { ws: WebSocket }).ws.close();
    ok(await until(() => made[1].status === 'connecting' && made[1].order({ type: 'POSTURE', posture: 'none' }) !== null, 3000), 'bird link: a line cut, and an order over it is not taken for given');
    ok(await until(() => made.every(l => l.status === 'playing'), 10_000), 'bird link: it mends itself with a fresh ticket');
    ok(await until(() => kept !== null, 60_000) && kept!.tick % SAVE_EVERY === 0, 'bird link: a save point all three agree on');
    ok(await until(() => made.every(l => l.state.tick > kept!.tick + 150), 20_000), 'bird link: and they play on past it');
    // The relay goes, and one in its place knows nothing of the room.
    const at = kept!.tick;
    await relay.close();
    await until(() => made.every(l => l.status === 'connecting'), 5000);
    relay = await startRelay({ secret, port: 0, tickMs: 2, now: () => Date.now() + skew });
    ok(await until(() => afresh === 3 && made.every(l => l.status === 'playing'), 30_000), `bird link: a relay begun afresh, and all three go back to the save point (${afresh})`);
    given.fill(at);
    ok(await until(() => made.every(l => l.state.tick > at + 400), 30_000) && relay.rooms.get('bird')!.desyncAt === null, 'bird link: and play on from it in step');
    ok(made[0].state.rivals!.told.length > 0 && sent > 60, `bird link: with bargains struck between them all the while (${sent} orders)`);
    // One gets up, and one is closed out.
    made[2].leave();
    ok(await until(() => made.slice(0, 2).every(l => l.state.rivals!.seats[2].left && l.status === 'playing'), 10_000), 'bird link: one gets up, and the computer has his house in both the others');
    made[1].close();
    ok(await until(() => made[0].status === 'waiting' && made[0].missing.join() === '1', 5000), 'bird link: one goes away, and the last waits for him');
    skew += 4 * 60_000;
    await new Promise(r => setTimeout(r, 100));
    ok(made[0].status === 'waiting', 'bird link: four minutes on, he still waits');
    skew += 61_000;
    ok(await until(() => words.length > 0 && words[0].seat === 1 && words[0].proof === closeOutProof(secret, 'bird', 1), 5000), 'bird link: past five he has the relay’s word for it');
    ok(await until(() => made[0].status === 'ended' && made[0].winner === 0 && made[0].state.rivals!.over?.why === 'table', 10_000), 'bird link: and with nobody left at the table he has won');
  } finally {
    clearInterval(timer);
    for (const l of made) l.close();
    await relay.close();
  }
}
