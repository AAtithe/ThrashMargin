/**
 * The relay (multiplayer-scope.md §3.4 and §4.5): a small WebSocket service that carries a lockstep
 * battle's orders between the browsers playing it. It holds no database and runs no game.
 *
 *   RELAY_SECRET   shared with the portal, which signs the seat tickets (ticket.ts). Required.
 *   PORT           where to listen (default 8787).
 *   RELAY_ORIGINS  comma-separated origins allowed to connect (the portal's), or unset in development.
 *
 * Messages are JSON text. A browser opens a connection and sends `{ t: 'hello', ticket }` first; nothing
 * else is read before it. Then `{ t: 'order', action }`, `{ t: 'hash', tick, hash }` and
 * `{ t: 'over', reason }` and `{ t: 'leave' }` (gone for good, after surrendering). The room (room.ts) says what comes back.
 */
import { createServer, type Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { Room, TICK_MS } from './room';
import { closeOutProof, readTicket } from './ticket';

/** Rooms nobody has been in for this long are cleared. */
const IDLE_MS = 30 * 60 * 1000;
/** A connection that has not said hello in this long is closed. */
const HELLO_MS = 10 * 1000;
/** The largest message the relay reads. */
const MAX_MESSAGE = 8 * 1024;

export interface RelayOptions {
  secret: string;
  port?: number;
  origins?: string[];
  /** The clock: Date.now unless a test gives another. */
  now?: () => number;
  /** Milliseconds a tick: TICK_MS (ten a second) unless a test runs the battle faster. */
  tickMs?: number;
}

export interface Relay {
  server: Server;
  rooms: Map<string, Room>;
  port: () => number;
  close: () => Promise<void>;
}

export function startRelay(opts: RelayOptions): Promise<Relay> {
  const now = opts.now ?? Date.now;
  const rooms = new Map<string, Room>();
  const server = createServer((req, res) => {
    // A health check for the host, and nothing else over plain HTTP.
    res.writeHead(req.url === '/health' ? 200 : 404, { 'content-type': 'text/plain' });
    res.end(req.url === '/health' ? `ok ${rooms.size}` : 'Not found');
  });
  const wss = new WebSocketServer({
    server,
    maxPayload: MAX_MESSAGE,
    verifyClient: ({ origin }: { origin?: string }) => !opts.origins?.length || (!!origin && opts.origins.includes(origin)),
  });

  wss.on('connection', (ws: WebSocket) => {
    let room: Room | null = null;
    let seat = -1;
    const send = (msg: object) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
    };
    const refuse = (reason: string) => {
      send({ t: 'refused', reason });
      ws.close(4001, reason.slice(0, 100));
    };
    const hello = setTimeout(() => refuse('No hello'), HELLO_MS);

    ws.on('message', (data, isBinary) => {
      if (isBinary) return refuse('Text only');
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return refuse('Not JSON');
      }
      if (!msg || typeof msg !== 'object') return refuse('Not a message');
      if (!room) {
        if (msg.t !== 'hello') return refuse('Say hello first');
        const t = readTicket(opts.secret, msg.ticket, now());
        if ('refused' in t) return refuse(t.refused);
        let r = rooms.get(t.m);
        if (!r) {
          r = new Room(t.m, t.n, now(), t.r ?? opts.tickMs ?? TICK_MS, t.t0 ?? 0, t.d,
            t.co !== undefined && t.ca !== undefined ? { ms: t.co, action: t.ca, prove: (seat, why) => closeOutProof(opts.secret, t.m, seat, why) } : null);
          rooms.set(t.m, r);
        }
        if (r.seats !== t.n) return refuse('The ticket does not match the room');
        clearTimeout(hello);
        r.catchUp(t.t0 ?? 0);
        room = r;
        seat = t.s;
        if (!room.join(seat, send)) {
          room = null;
          ws.close(4001, 'Left');
        } else room.told(t.g ?? [], t.i ?? []);
        return;
      }
      if (msg.t === 'order') {
        const why = room.order(seat, msg.action, now());
        if (why) send({ t: 'dropped', reason: why });
      } else if (msg.t === 'hash') room.hash(seat, msg.tick, msg.hash);
      else if (msg.t === 'speed' || msg.t === 'pause' || msg.t === 'resume') {
        const why = msg.t === 'speed' ? room.speed(seat, msg.ms) : msg.t === 'pause' ? room.pause(seat, now()) : room.resume();
        if (why) send({ t: 'dropped', reason: why });
      }
      else if (msg.t === 'over') room.over(seat, typeof msg.reason === 'string' ? msg.reason : 'The battle is over');
      else if (msg.t === 'leave') {
        room.depart(seat, send, now());
        room = null;
        ws.close(1000, 'Left');
      }
    });
    ws.on('close', () => {
      clearTimeout(hello);
      if (room) room.leave(seat, send, now());
    });
    ws.on('error', () => ws.terminate());
  });

  // One clock for every room; idle rooms cleared as it goes.
  const clock = setInterval(() => {
    const t = now();
    for (const [id, r] of rooms) {
      r.due(t);
      if (r.emptySince !== null && t - r.emptySince > IDLE_MS) rooms.delete(id);
    }
  }, Math.min(opts.tickMs ?? TICK_MS, 20));

  return new Promise(resolve => {
    server.listen(opts.port ?? 8787, () => {
      resolve({
        server,
        rooms,
        port: () => {
          const a = server.address();
          return typeof a === 'object' && a ? a.port : 0;
        },
        close: () =>
          new Promise<void>(done => {
            clearInterval(clock);
            for (const c of wss.clients) c.terminate();
            wss.close(() => server.close(() => done()));
          }),
      });
    });
  });
}

// Run directly (npm start): the service itself.
if (process.argv[1] && /server\.ts$/.test(process.argv[1])) {
  const secret = process.env.RELAY_SECRET ?? '';
  if (secret.length < 32) {
    console.error('RELAY_SECRET must be set, at least 32 characters, and the same as the portal\'s.');
    process.exit(1);
  }
  const origins = (process.env.RELAY_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  startRelay({ secret, port: Number(process.env.PORT) || 8787, origins }).then(r => console.log(`relay listening on ${r.port()}`));
}
