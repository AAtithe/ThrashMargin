/**
 * Spies: Assassinate (fireline-spies-design.md §11). Its sections run inside scripts/drive.ts.
 *
 * A Spy ordered at an enemy hero or General walks up unseen, waits beside him for Infiltrate, kills him,
 * recharges ASSASSIN_COOLDOWN_MUL times as long and is unmasked. Anything else he is ordered at, he
 * shoots, as before. The computer's Spy hunts an enemy hero or General close by.
 */
import { processAction } from '../src/sim/actions';
import { isWalkable } from '../src/sim/map';
import { abilityCooldown } from '../src/sim/mission';
import { ASSASSIN_COOLDOWN_MUL, ASSASSIN_RANGE, DEFAULT_SETUP, HERO_REVIVE_TICKS, SPY_BLOWN_TICKS, type Owner, type UnitKind } from '../src/sim/rules';
import { assassinTarget, coverBlown } from '../src/sim/spies';
import { addUnit, createInitialState, migrateState } from '../src/sim/state';
import { startOf } from '../src/sim/sides';
import type { GameState, Unit } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);

/** A skirmish with heroes on, cleared of units and with the computer held back: for staging by hand. */
function arena(seed = 'assassin'): GameState {
  const s = copy(createInitialState(seed, seed, { seed, difficulty: 'normal', createdAt: 0, setup: { ...DEFAULT_SETUP, tech: 'advanced', heroes: true } }));
  s.units = [];
  for (const m of s.ai) m.nextAttack = 1e9;
  for (const p of s.players.slice(1)) p.credits = 0;
  return s;
}

/** The first walkable tile at least `from` tiles along a row through the map's middle, as a point. */
function open(s: GameState, from: number): { x: number; y: number } {
  const y = Math.floor(s.mapH / 2);
  for (let dy = 0; dy < s.mapH / 2; dy++)
    for (const yy of [y + dy, y - dy]) {
      let run = 0;
      for (let x = from; x < s.mapW - 2; x++) {
        run = isWalkable(s.tiles[yy * s.mapW + x] as never) ? run + 1 : 0;
        if (run >= 12) return { x: x - 11 + 0.5, y: yy + 0.5 };
      }
    }
  throw new Error('no open ground');
}

function hero(s: GameState, o: Owner, kind: UnitKind, x: number, y: number, cd = 0): Unit {
  const u = addUnit(s, o, kind, x, y);
  if (kind !== 'general') u.hero = { level: 1, xp: 0, abilityCd: cd };
  return u;
}

const unit = (s: GameState, id: number): Unit | undefined => s.units.find(u => u.id === id && u.hp > 0);

function until(s: GameState, done: (s: GameState) => boolean, max: number): GameState {
  let t = s;
  for (let n = 0; n < max && !done(t); n += 5) t = processAction(t, { type: 'tick', n: 5 });
  return t;
}

function assassinTests(ok: Ok): void {
  const s = arena();
  const p = open(s, 8);
  const spy = hero(s, 0, 'spy', p.x, p.y);
  const prey = hero(s, 1, 'commando', p.x + 8, p.y);
  ok(assassinTarget(s, 0, prey) && !assassinTarget(s, 1, prey), 'an enemy hero is a mark; one\'s own is not');
  const tank = addUnit(s, 1, 'tank', p.x + 9, p.y + 1);
  ok(!assassinTarget(s, 0, tank), 'a tank is not');
  // Ordered at him: he walks up unseen and kills him once beside him.
  const a = processAction(s, { type: 'attack', ids: [spy.id], target: prey.id });
  ok(a !== s, 'the order is taken');
  const done = until(a, x => !unit(x, prey.id), 600);
  const sp = unit(done, spy.id)!;
  ok(!unit(done, prey.id), 'the Spy killed the Commando');
  ok(Math.hypot(sp.x - prey.x, sp.y - prey.y) <= 8, 'up close');
  ok(sp.hp === spy.hp, 'nobody fired on him on the way');
  const full = Math.round(abilityCooldown('spy', 1) * ASSASSIN_COOLDOWN_MUL);
  ok(sp.hero!.abilityCd <= full && sp.hero!.abilityCd >= full - 5, `Infiltrate recharges ${ASSASSIN_COOLDOWN_MUL} times as long (${sp.hero!.abilityCd} of ${full})`);
  ok(coverBlown(done, sp) && sp.blown! > done.tick && sp.blown! <= done.tick + SPY_BLOWN_TICKS, 'and his cover is blown');
  ok(done.log.some(l => /The Spy killed the enemy .* gave himself away/.test(l.text)), 'we are told');
  ok(sp.order.type === 'idle', 'his order ends');
  ok(done.players[0].stats.killed === s.players[0].stats.killed + 1 && sp.kills === 1, 'a kill like any other');
  const fell = done.players[1].heroFallen?.commando;
  ok(!!fell && fell.at > done.tick && fell.at <= done.tick + HERO_REVIVE_TICKS, 'their hero can come back after the usual wait');
  // Not ready: he follows and waits by him, and strikes when it is.
  const slow = copy(s);
  slow.units.find(u => u.id === spy.id)!.hero!.abilityCd = 200;
  let w = processAction(slow, { type: 'attack', ids: [spy.id], target: prey.id });
  w = until(w, x => Math.hypot(unit(x, spy.id)!.x - unit(x, prey.id)!.x, unit(x, spy.id)!.y - unit(x, prey.id)!.y) <= ASSASSIN_RANGE, 300);
  ok(!!unit(w, prey.id) && unit(w, spy.id)!.order.type === 'attack', 'beside him with Infiltrate recharging, he waits');
  // The Commando walks off: the Spy follows.
  const moved = processAction(w, { type: 'move', ids: [prey.id], x: p.x + 4, y: p.y + 3, attackMove: false } as never);
  const off = until(moved, x => !unit(x, prey.id), 400);
  ok(!unit(off, prey.id) && off.tick <= w.tick + 400, `he followed and struck once ready (tick ${off.tick - w.tick} later)`);
  // Anything not a hero: he shoots, and gives himself away.
  const shoot = processAction(copy(s), { type: 'attack', ids: [spy.id], target: tank.id });
  const fired = until(shoot, x => coverBlown(x, unit(x, spy.id)!), 400);
  ok(coverBlown(fired, unit(fired, spy.id)!) && !!unit(fired, tank.id), 'ordered at a tank he shoots, as before, and is unmasked');
  // A General.
  const g = copy(s);
  const gen = hero(g, 1, 'general', p.x + 6, p.y);
  const gd = until(processAction(g, { type: 'attack', ids: [spy.id], target: gen.id }), x => !unit(x, gen.id), 600);
  ok(!unit(gd, gen.id), 'the Spy kills a General too');
  // Their Spy on our hero: we are told.
  const t = copy(s);
  const ours = hero(t, 0, 'engineer', p.x + 2, p.y + 4);
  const theirs = hero(t, 1, 'spy', p.x + 9, p.y + 4);
  theirs.order = { type: 'attack', target: ours.id };
  const lost = until(t, x => !unit(x, ours.id), 600);
  ok(!unit(lost, ours.id) && lost.log.some(l => /An enemy Spy has killed our/.test(l.text)), 'an enemy Spy kills our Engineer, and we hear of it');
  // Saves and replay.
  const mid = until(a, x => x.tick >= a.tick + 20, 20);
  const back = migrateState(copy(mid))!;
  ok(json(until(back, x => !unit(x, prey.id), 600)) === json(until(mid, x => !unit(x, prey.id), 600)), 'saved mid-chase, the kill plays out the same');
  ok(json(until(a, x => !unit(x, prey.id), 600)) === json(done), 'replays byte-identically');
}

/** The computer's Spy, Infiltrate ready, hunts our hero when he comes close. */
function computerTests(ok: Ok): void {
  const s = arena('assassin-ai');
  const p = open(s, 8);
  const spy = hero(s, 1, 'spy', p.x, p.y);
  const ours = hero(s, 0, 'commando', p.x + 7, p.y);
  ours.stance = 'hold';
  const end = until(s, x => !unit(x, ours.id), 1200);
  ok(!unit(end, ours.id), `their Spy hunted and killed our Commando (${end.tick - s.tick} ticks)`);
  ok(end.units.some(u => u.id === spy.id), 'and lived through it');
  const far = copy(s);
  const home = startOf(far, 1);
  const sf = far.units.find(u => u.id === spy.id)!;
  sf.x = home.x + 0.5;
  sf.y = home.y + 0.5;
  const calm = until(far, () => false, 300);
  ok(!!unit(calm, ours.id), 'a hero far off is left alone');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Spies: Assassinate', assassinTests],
  ['Spies: Assassinate, the computer', computerTests],
];
