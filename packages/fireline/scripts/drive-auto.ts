/**
 * Standing orders (src/sim/autoOrders.ts): Scout the map for recon aircraft and Hunt structures for
 * armed units. Run inside `npm run drive`.
 */
import { processAction } from '../src/sim/actions';
import { addBuilding } from '../src/sim/state';
import { AIR_AMMO } from '../src/sim/rules';
import type { GameState } from '../src/sim/types';
import { airArena, copy, padWith, put, quietCommander, tick, tickUntil, unitIn } from './drive-air';

type Ok = (cond: unknown, what: string) => void;

const explored = (s: GameState) => s.explored.split('').filter(c => c === '1').length;
const allSeen = (s: GameState) => {
  s.explored = '1'.repeat(s.mapW * s.mapH);
};

function refusals(ok: Ok): void {
  const { s, cx, cy } = airArena('auto-refuse');
  const { craft } = padWith(s, 0, cx - 8, cy + 4, ['reconplane']);
  const tank = put(s, 0, 'tank', cx, cy);
  const hauler = put(s, 0, 'hauler', cx + 1, cy);
  const enemy = put(s, 1, 'tank', cx + 3, cy);
  const same = (a: Parameters<typeof processAction>[1], what: string) => ok(processAction(s, a) === s, `rejected: ${what}`);
  same({ type: 'auto', ids: [tank.id], mode: 'scout' }, 'scouting with a tank');
  same({ type: 'auto', ids: [hauler.id], mode: 'hunt' }, 'hunting with a hauler');
  same({ type: 'auto', ids: [craft[0].id], mode: 'hunt' }, 'hunting with an unarmed recon plane');
  same({ type: 'auto', ids: [enemy.id], mode: 'hunt' }, "hunting with the enemy's tank");
  same({ type: 'auto', ids: [tank.id], mode: 'nonsense' as never }, 'an unknown standing order');
  same({ type: 'auto', ids: [], mode: 'hunt' }, 'nobody named');
  const seen = copy(s);
  allSeen(seen);
  ok(processAction(seen, { type: 'auto', ids: [craft[0].id], mode: 'scout' }) === seen, 'rejected: scouting a map already seen');
  // Mixed selections: only those that can take the order do.
  const m = processAction(s, { type: 'auto', ids: [craft[0].id, tank.id], mode: 'scout' });
  ok(unitIn(m, craft[0].id)!.auto === 'scout' && unitIn(m, tank.id)!.auto === undefined, 'in a mixed selection only recon aircraft scout');
  const h = processAction(s, { type: 'auto', ids: [craft[0].id, tank.id, hauler.id], mode: 'hunt' });
  ok(unitIn(h, tank.id)!.auto === 'hunt' && !unitIn(h, craft[0].id)!.auto && !unitIn(h, hauler.id)!.auto, 'and only armed units hunt');
}

function scouting(ok: Ok): void {
  const { s, cx, cy } = airArena('auto-scout');
  const { craft } = padWith(s, 0, cx - 8, cy + 4, ['reconplane', 'reconplane']);
  const [a, b] = craft.map(u => u.id);
  const e0 = explored(s);
  let t = processAction(s, { type: 'auto', ids: [a, b], mode: 'scout' });
  ok(unitIn(t, a)!.auto === 'scout', 'Scout the map gives the standing order');
  const before = t.explored;
  t = tickUntil(t, x => unitIn(x, a)!.order.type === 'move', 20);
  const ua = unitIn(t, a)!;
  const ub = unitIn(t, b)!;
  ok(ua.order.type === 'move' && ua.autoGoal !== undefined && before[ua.autoGoal] === '0', 'a scout heads for unseen ground');
  ok(ub.autoGoal !== undefined && ub.autoGoal !== ua.autoGoal, 'two scouts head for different ground');
  // Long enough for a refuel or two: the explored map keeps growing and nobody stops early.
  let refuelled = false;
  let relaunched = false;
  for (let i = 0; i < 6000; i++) {
    t = processAction(t, { type: 'tick' });
    const u = unitIn(t, a);
    if (!u) break;
    if (u.order.type === 'rearm') refuelled = true;
    if (refuelled && u.order.type === 'move') relaunched = true;
    if (!u.auto) break;
  }
  const e1 = explored(t);
  ok(e1 > e0 + (t.mapW * t.mapH) / 4, `the scouts see much more of the map (${e0} tiles, then ${e1} of ${t.mapW * t.mapH})`);
  ok(refuelled && relaunched, 'a scout low on fuel goes home to refuel, then out again');

  // The last of the map: once nothing is unseen the order ends, they go home, and the player is told.
  const last = copy(t);
  allSeen(last);
  const done = tick(last, 6);
  const da = unitIn(done, a)!;
  ok(!da.auto && da.order.type === 'rearm', 'with the whole map seen the scouts stop and head home');
  ok(done.log.some(l => /whole map is scouted/.test(l.text)), 'and the player is told');

  // Any other order takes a scout over; Stop and Return to base end it too.
  const mid = tick(processAction(s, { type: 'auto', ids: [a, b], mode: 'scout' }), 10);
  const moved = tick(processAction(mid, { type: 'move', ids: [a], x: cx + 0.5, y: cy + 0.5 }), 6);
  ok(!unitIn(moved, a)!.auto && unitIn(moved, b)!.auto === 'scout', 'a move order ends the standing order, for that unit only');
  const stopped = processAction(mid, { type: 'stop', ids: [a] });
  ok(!unitIn(stopped, a)!.auto, 'Stop ends it');
  const home = processAction(mid, { type: 'home', ids: [b] });
  ok(!unitIn(home, b)!.auto, 'Return to base ends it');
  const idle = tick(stopped, 20);
  ok(unitIn(idle, a)!.order.type !== 'move' || !unitIn(idle, a)!.autoGoal, 'and a stopped scout stays stopped');

  // Replay: the same orders give the same battle.
  const r1 = tick(processAction(s, { type: 'auto', ids: [a, b], mode: 'scout' }), 1500);
  const r2 = tick(processAction(s, { type: 'auto', ids: [a, b], mode: 'scout' }), 1500);
  ok(JSON.stringify(r1) === JSON.stringify(r2), 'scouting replays exactly');
}

function hunting(ok: Ok): void {
  const { s, cx, cy } = airArena('auto-hunt');
  s.buildings = s.buildings.filter(b => b.owner === 0 || b.kind === 'hq');
  const near = addBuilding(s, 1, 'power', cx + 4, cy - 1, -100);
  const far = addBuilding(s, 1, 'power', cx - 7, cy - 7, -100);
  const wall = addBuilding(s, 1, 'wall', cx + 2, cy + 2, -100);
  for (const b of [near, far]) b.hp = 60;
  const tanks = [put(s, 0, 'tank', cx + 0.5, cy + 0.5), put(s, 0, 'tank', cx + 1.5, cy + 0.5)].map(u => u.id);
  // Nothing found: they wait (the enemy's structures here all lie outside the tanks' sight).
  const blind = copy(s);
  blind.explored = '0'.repeat(s.mapW * s.mapH);
  blind.buildings = blind.buildings.filter(b => b.owner === 0 || Math.abs(b.x - cx) + Math.abs(b.y - cy) > 20);
  ok(blind.buildings.some(b => b.owner === 1), 'the enemy still has structures, unfound');
  const waiting = tick(processAction(blind, { type: 'auto', ids: tanks, mode: 'hunt' }), 10);
  ok(unitIn(waiting, tanks[0])!.auto === 'hunt' && unitIn(waiting, tanks[0])!.order.type === 'idle', 'with no enemy structure found, hunters wait');
  // Found: the nearest first, walls left alone.
  let t = copy(s);
  allSeen(t);
  t = tick(processAction(t, { type: 'auto', ids: tanks, mode: 'hunt' }), 6);
  const o = unitIn(t, tanks[0])!.order;
  ok(o.type === 'attack' && o.target === near.id, 'once found, hunters attack the nearest enemy structure, not the wall');
  t = tickUntil(t, x => !x.buildings.some(b => b.id === near.id), 2000);
  ok(!t.buildings.some(b => b.id === near.id), 'and destroy it');
  t = tick(t, 6);
  const o2 = unitIn(t, tanks[0])!.order;
  ok(o2.type === 'attack' && o2.target !== wall.id && o2.target !== near.id, 'then go on to the next');
  ok(t.buildings.some(b => b.id === wall.id), 'the wall is still standing');
  // Another attack order takes a hunter over.
  const other = processAction(t, { type: 'attack', ids: [tanks[1]], target: wall.id });
  const after = tick(other, 6);
  ok(!unitIn(after, tanks[1])!.auto && unitIn(after, tanks[0])!.auto === 'hunt', 'an attack on something else ends the standing order');

  // Aircraft hunt too, and rearm between strikes.
  const air = airArena('auto-hunt-air');
  const z = air.s;
  z.buildings = z.buildings.filter(b => b.owner === 0 || b.kind === 'hq');
  const target = addBuilding(z, 1, 'power', air.cx + 6, air.cy - 6, -100);
  allSeen(z);
  const { craft } = padWith(z, 0, air.cx - 8, air.cy + 4, ['gunship']);
  let g = tick(processAction(z, { type: 'auto', ids: [craft[0].id], mode: 'hunt' }), 6);
  const go = unitIn(g, craft[0].id)!.order;
  ok(go.type === 'attack' && go.target === target.id, 'a Gunship on the hunt takes off for a found structure');
  let rearmed = false;
  for (let i = 0; i < 3000; i++) {
    g = processAction(g, { type: 'tick' });
    const u = unitIn(g, craft[0].id);
    if (!u || !g.buildings.some(b => b.id === target.id)) break;
    if (u.order.type === 'rearm') rearmed = true;
    if (rearmed && u.order.type === 'attack' && (u.ammo ?? 0) === AIR_AMMO.gunship) break;
  }
  ok(rearmed, 'out of rockets, it goes home to rearm');
  ok(!g.buildings.some(b => b.id === target.id) || unitIn(g, craft[0].id)!.order.type === 'attack', 'and comes back to finish the job');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Standing orders: refusals', quietCommander(refusals)],
  ['Standing orders: Scout the map', quietCommander(scouting)],
  ['Standing orders: Hunt structures', quietCommander(hunting)],
];
