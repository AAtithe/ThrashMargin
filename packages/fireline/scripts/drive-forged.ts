/**
 * Spies: forged orders (fireline-spies-design.md §13). Its sections run inside scripts/drive.ts.
 *
 * A Spy who gets into an enemy War Factory stops its production for SPY_SABOTAGE_TICKS, as before, and
 * leaves forged orders: the next vehicle it finishes within FORGED_TICKS after that comes out on his side
 * (two with his side's working Intelligence Centre), paid for by them, and drives for his yard.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { buildingCentre } from '../src/sim/grid';
import { BUILDINGS, FORGED_TICKS, SPY_SABOTAGE_TICKS, type BuildingKind, type Owner, type SkirmishSetup, type UnitKind } from '../src/sim/rules';
import { doAbility } from '../src/sim/mission';
import { forgedFor } from '../src/sim/spies';
import { addBuilding, addUnit, createInitialState, migrateState } from '../src/sim/state';
import { startOf } from '../src/sim/sides';
import type { Building, GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);
const SETUP: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', credits: 20000, strategicBuildings: true, heroes: true };

function tick(s: GameState, n: number): GameState {
  let x = s;
  for (let left = n; left > 0 && x.winner === null; left -= 50) x = processAction(x, { type: 'tick', n: Math.min(50, left) });
  return x;
}

function quiet(fn: (ok: Ok) => void): (ok: Ok) => void {
  return ok => {
    for (const o of [1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
    try {
      fn(ok);
    } finally {
      for (const o of [1, 2, 3] as Owner[]) setAutopilotAi(null, o);
    }
  };
}

/**
 * Side `victim`'s War Factory (and Generators) in its base, the other side's Spy hero standing beside it
 * with Infiltrate ready. No other units.
 */
function scene(seed = 'forged', victim: Owner = 1) {
  const s = createInitialState(seed, seed, { seed, createdAt: 0, setup: SETUP });
  s.units = [];
  const spySide: Owner = victim === 1 ? 0 : 1;
  const put = (owner: Owner, kind: BuildingKind, x: number, y: number): Building => {
    for (let yy = y - 1; yy <= y + BUILDINGS[kind].h; yy++) for (let xx = x - 1; xx <= x + BUILDINGS[kind].w; xx++) if (xx >= 0 && yy >= 0 && xx < s.mapW && yy < s.mapH) s.ore[yy * s.mapW + xx] = 0;
    return addBuilding(s, owner, kind, x, y, -100);
  };
  const hq = s.buildings.find(b => b.owner === victim && b.kind === 'hq')!;
  const dir = hq.x < s.mapW / 2 ? 1 : -1;
  put(victim, 'power', hq.x + dir * 2, hq.y - 7);
  put(victim, 'power', hq.x - dir * 4, hq.y - 7);
  const fac = put(victim, 'factory', hq.x + dir * 6, hq.y + 5);
  const c = buildingCentre(fac);
  const spy = addUnit(s, spySide, 'spy', c.x, fac.y - 0.5);
  spy.hero = { level: 1, xp: 0, abilityCd: 0 };
  return { s, fac, spy, spySide, victim };
}

const bOf = (s: GameState, id: number) => s.buildings.find(b => b.id === id)!;
const fresh = (before: GameState, after: GameState, kind: UnitKind) => after.units.filter(u => u.kind === kind && !before.units.some(v => v.id === u.id));

function forgedTests(ok: Ok): void {
  const { s, fac, spy } = scene();
  const a = processAction(s, { type: 'ability', id: spy.id, target: fac.id });
  ok(a !== s, 'the Spy goes in');
  const f = bOf(a, fac.id);
  ok(f.sabotagedUntil === a.tick + SPY_SABOTAGE_TICKS, 'production stops, as before');
  ok(json(f.forged) === json([0, a.tick + SPY_SABOTAGE_TICKS + FORGED_TICKS, 1]), 'and forged orders are left: ours, for one vehicle');
  ok(a.log.some(l => /left forged orders: the next vehicle it builds will come out on our side/.test(l.text)), 'we are told');
  // They queue two tanks (paid for at once, as always).
  const q = copy(a);
  q.players[1].queues.vehicle.push({ kind: 'tank', progress: 0 }, { kind: 'tank', progress: 0 });
  const stopped = tick(q, SPY_SABOTAGE_TICKS - 10);
  ok(stopped.players[1].queues.vehicle[0].progress === 0 && fresh(q, stopped, 'tank').length === 0, 'nothing is built while it is stopped');
  let t = stopped;
  for (let n = 0; n < 200 && fresh(q, t, 'tank').length === 0; n++) t = tick(t, 10);
  const first = fresh(q, t, 'tank');
  ok(first.length === 1 && first[0].owner === 0, 'their first tank comes out ours');
  ok(bOf(t, fac.id).forged === undefined, 'the orders are used up');
  const home = startOf(t, 0);
  ok(first[0].order.type === 'move' && first[0].order.x === home.x + 0.5 && first[0].order.y === home.y + 0.5, 'it makes for our yard');
  ok(t.log.some(l => /Forged orders: a new enemy .* has driven out of their War Factory on our side/.test(l.text)), 'and we hear of it');
  let t2 = t;
  for (let n = 0; n < 200 && fresh(q, t2, 'tank').length < 2; n++) t2 = tick(t2, 10);
  const both = fresh(q, t2, 'tank');
  ok(both.length === 2 && both.filter(u => u.owner === 1).length === 1, 'their second tank is their own');

  // Analysts: with our Intelligence Centre working, two vehicles.
  {
    const x = scene('forged-intel');
    const hq0 = x.s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
    const d = hq0.x < x.s.mapW / 2 ? 1 : -1;
    addBuilding(x.s, 0, 'power', hq0.x - d * 8, hq0.y - 8, -100);
    addBuilding(x.s, 0, 'intelcentre', hq0.x + d * 6, hq0.y + 4, -100);
    const b = processAction(x.s, { type: 'ability', id: x.spy.id, target: x.fac.id });
    ok(bOf(b, x.fac.id).forged?.[2] === 2, 'with our working Intelligence Centre, two vehicles');
    const g = copy(b);
    g.players[1].queues.vehicle.push({ kind: 'tank', progress: 0 }, { kind: 'tank', progress: 0 }, { kind: 'tank', progress: 0 });
    let r = g;
    for (let n = 0; n < 600 && fresh(g, r, 'tank').length < 3; n++) r = tick(r, 10);
    const made = fresh(g, r, 'tank');
    ok(made.length === 3 && made.filter(u => u.owner === 0).length === 2 && made.filter(u => u.owner === 1).length === 1, 'two come out ours, the third theirs');
  }
  // Lapsed: nothing built within FORGED_TICKS after the stop.
  {
    const late = tick(copy(a), SPY_SABOTAGE_TICKS + FORGED_TICKS + 10);
    ok(bOf(late, fac.id).forged === undefined, 'unused, the orders lapse');
    const g = copy(late);
    g.players[1].queues.vehicle.push({ kind: 'tank', progress: 0 });
    let r = g;
    for (let n = 0; n < 200 && fresh(g, r, 'tank').length === 0; n++) r = tick(r, 10);
    ok(fresh(g, r, 'tank')[0]?.owner === 1, 'and the next tank is theirs');
  }
  // A Hauler forged goes to work for us.
  {
    const g = copy(a);
    g.players[1].queues.vehicle.push({ kind: 'hauler', progress: 0 });
    let r = g;
    for (let n = 0; n < 200 && fresh(g, r, 'hauler').length === 0; n++) r = tick(r, 10);
    const h = fresh(g, r, 'hauler')[0];
    ok(h?.owner === 0 && h.order.type === 'harvest', 'a forged Hauler harvests for us');
  }
  // No longer at war: the orders are void.
  {
    const g = copy(a);
    g.tick = bOf(g, fac.id).forged![1] + 1;
    ok(forgedFor(g, bOf(g, fac.id), 1) === 1 && bOf(g, fac.id).forged === undefined, 'past their time they are void');
    const h = copy(a);
    ok(forgedFor(h, bOf(h, fac.id), 0) === 0 && bOf(h, fac.id).forged === undefined, 'a vehicle for the Spy\'s own side is never redirected');
  }
  // Their Spy in our War Factory: the player loses a vehicle and is told.
  {
    const x = scene('forged-ours', 0);
    // The player's actions move side 0 only: their Spy goes in as the computer's would.
    const b = copy(x.s);
    doAbility(b, 1, x.spy.id, x.fac.id);
    ok(bOf(b, x.fac.id).forged?.[0] === 1, 'their Spy leaves forged orders in ours');
    const g = copy(b);
    g.players[0].queues.vehicle.push({ kind: 'tank', progress: 0 });
    let r = g;
    for (let n = 0; n < 200 && fresh(g, r, 'tank').length === 0; n++) r = tick(r, 10);
    ok(fresh(g, r, 'tank')[0]?.owner === 1, 'our tank comes out theirs');
    ok(r.log.some(l => /Forged orders: our new .* drove out of the War Factory for the enemy/.test(l.text)), 'and we are told');
  }
  // A Barracks: sabotage only.
  {
    const x = scene('forged-barracks');
    const hq1 = x.s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
    const bar = addBuilding(x.s, 1, 'barracks', hq1.x, hq1.y + 9, -100);
    const sp = x.s.units.find(u => u.id === x.spy.id)!;
    const bc = buildingCentre(bar);
    sp.x = bc.x;
    sp.y = bar.y - 0.5;
    const b = processAction(x.s, { type: 'ability', id: x.spy.id, target: bar.id });
    ok(bOf(b, bar.id).sabotagedUntil !== undefined && bOf(b, bar.id).forged === undefined, 'a Barracks is sabotaged, never forged');
  }
  // Saves and replay.
  {
    const back = migrateState(copy(a))!;
    ok(json(bOf(back, fac.id).forged) === json(bOf(a, fac.id).forged), 'forged orders survive a save');
    const g = copy(a);
    g.players[1].queues.vehicle.push({ kind: 'tank', progress: 0 });
    ok(json(tick(migrateState(copy(g))!, SPY_SABOTAGE_TICKS + 400)) === json(tick(g, SPY_SABOTAGE_TICKS + 400)), 'and play on the same');
    for (const bad of [[0, 5, 3], [1, 5, 1], [0, 5.5, 1], [9, 5, 1], 'x']) {
      const j = copy(a) as unknown as { buildings: { id: number; forged?: unknown }[] };
      j.buildings.find(b => b.id === fac.id)!.forged = bad;
      ok(migrateState(j)!.buildings.find(b => b.id === fac.id)!.forged === undefined, `unsound forged orders are dropped (${json(bad)})`);
    }
    const again = processAction(copy(s), { type: 'ability', id: spy.id, target: fac.id });
    ok(json(again) === json(a), 'replays byte-identically');
  }
}

export const sections: [string, (ok: Ok) => void][] = [['Spies: forged orders', quiet(forgedTests)]];
