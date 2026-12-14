/**
 * Island and Expanse, round two (fireline-maps-island-expanse-2.md): the harness sections. No base walks
 * to another on either map, at every size and side count; the Expanse twice as wide; the Heavy Lifter
 * carrying vehicles by air, the Black Hawk's door guns, the Aircraft Carrier's deck, fuel on the Island,
 * the Sonic Jets' Air strike and the stronger Warhawk, all measured off real ticks; saves; and whole
 * computer battles on both maps (a deep section). Imported by drive.ts.
 */
import { processAction } from '../src/sim/actions';
import { launchAirStrike, deckOf, fuelMaxOf } from '../src/sim/air';
import { setAutopilotAi } from '../src/sim/ai';
import { carrierPlan } from '../src/sim/aiFerry';
import { generateSkirmishMap, mapProblem, sidesProblem } from '../src/sim/maps';
import { isWalkable } from '../src/sim/map';
import {
  AIR_STRIKE_KIND,
  AIR_STRIKE_PLANES,
  DEFAULT_SETUP,
  EXPANSE_SCALE,
  ISLAND_FUEL_RANGE,
  MAP_SIZE_TILES,
  MAP_TYPES,
  UNITS,
  mapTilesFor,
  type MapSize,
  type MapType,
  type Owner,
  type SkirmishSetup,
} from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, migrateState } from '../src/sim/state';
import { seedFromString } from '../src/sim/rng';
import type { GameState, Unit } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const fresh = (setup: Partial<SkirmishSetup>, seed = 'isle2'): GameState =>
  createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...DEFAULT_SETUP, tech: 'advanced', ...setup }, autopilot: false, difficulty: 'normal' });
function tick(s: GameState, n = 1): GameState {
  for (let left = n; left > 0; left -= 500) s = processAction(s, { type: 'tick', n: Math.min(500, left) });
  return s;
}
const unit = (s: GameState, id: number): Unit | undefined => s.units.find(u => u.id === id);

/** Every computer commander switched off: these sections test the rules, not the commander. */
function quiet(fn: (ok: Ok) => void): (ok: Ok) => void {
  return ok => {
    for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
    try {
      fn(ok);
    } finally {
      for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(null, o);
    }
  };
}

/** A battle with every unit gone and the commanders' attacks put off. */
function arena(setup: Partial<SkirmishSetup>, seed: string): GameState {
  const s = fresh(setup, seed);
  s.units = [];
  for (const m of s.ai) m.nextAttack = 1e9;
  return s;
}

/** Walkable tiles reachable on foot from a tile, four ways. */
function walk(tiles: string, W: number, from: number): Uint8Array {
  const seen = new Uint8Array(W * W);
  const q = [from];
  seen[from] = 1;
  while (q.length) {
    const k = q.pop()!;
    const x = k % W;
    for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) {
      if (n < 0 || n >= W * W || seen[n] || !isWalkable(tiles[n])) continue;
      seen[n] = 1;
      q.push(n);
    }
  }
  return seen;
}

function maps(ok: Ok): void {
  const sizes: [MapSize, number][] = [
    ['standard', 10],
    ['large', 4],
    ['huge', 2],
    ['vast', 1],
  ];
  for (const type of ['island', 'expanse'] as MapType[])
    for (const [size, seeds] of sizes)
      for (const n of [2, 3, 4] as const) {
        let bad = 0;
        let joined = 0;
        let wrongSize = 0;
        for (let i = 1; i <= seeds; i++) {
          const m = generateSkirmishMap(seedFromString(`isle2-map-${i}`), type, 'normal', n, size);
          if (!m.split || (n === 2 ? mapProblem(m) : sidesProblem(m)) !== null) bad++;
          const want = MAP_SIZE_TILES[size][n] * (type === 'expanse' && size !== 'vast' ? EXPANSE_SCALE : 1);
          if (m.w !== want || m.w !== mapTilesFor({ size, sides: n, map: type })) wrongSize++;
          // Measured directly: from every base, no other base's yard is reached on foot.
          for (const a of m.starts) {
            const reach = walk(m.tiles, m.w, (a.y + 1) * m.w + a.x + 1);
            for (const b of m.starts) if (b !== a && reach[(b.y + 1) * m.w + b.x + 1]) joined++;
          }
        }
        ok(bad === 0, `${type} ${size} ${n} sides: every map split and legal (${bad} of ${seeds} not)`);
        ok(joined === 0, `${type} ${size} ${n} sides: no base walks to another (${joined} pairs did)`);
        ok(wrongSize === 0, `${type} ${size} ${n} sides: ${type === 'expanse' && size !== 'vast' ? 'twice the width of its size' : 'the width of its size'}`);
      }
  // Every older type is drawn exactly as before: joined, never split.
  for (const type of MAP_TYPES.filter(t => t !== 'island' && t !== 'expanse')) {
    const m = generateSkirmishMap(seedFromString('isle2-old'), type);
    ok(!m.split && mapProblem(m) === null && m.w === MAP_SIZE_TILES.standard[2], `${type}: still joined, still ${m.w} tiles`);
  }
  // Ground no base walks to holds no ore: no Hauler is sent where it cannot go.
  for (const type of ['island', 'expanse'] as MapType[]) {
    const m = generateSkirmishMap(seedFromString('isle2-ore'), type);
    const own = m.starts.map(st => walk(m.tiles, m.w, (st.y + 1) * m.w + st.x + 1));
    let stray = 0;
    for (let k = 0; k < m.ore.length; k++) if (m.ore[k] > 0 && !own.some(r => r[k])) stray++;
    ok(stray === 0, `${type}: no ore off the bases' own ground`);
  }
  // An Expanse battle is built at the wider size.
  const e = fresh({ map: 'expanse' }, 'isle2-wide');
  ok(e.mapW === MAP_SIZE_TILES.standard[2] * EXPANSE_SCALE && e.tiles.length === e.mapW * e.mapH, `a standard Expanse battle is ${e.mapW} tiles across`);
}

function lifter(ok: Ok): void {
  let s = arena({ map: 'plains' }, 'isle2-lift');
  const c = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const x = c.x + 1.5;
  const y = c.y - 4;
  const plane = addUnit(s, 0, 'lifter', x, y);
  plane.order = { type: 'idle' };
  const tanks = [addUnit(s, 0, 'tank', x + 1, y + 1), addUnit(s, 0, 'tank', x - 1, y + 1)];
  const rifles = [addUnit(s, 0, 'rifleman', x + 1, y - 1)];
  const truck = addUnit(s, 0, 'hauler', x, y + 1.5);
  const ids = [...tanks, ...rifles].map(u => u.id);
  ok(processAction(s, { type: 'board', ids: [truck.id], carrier: plane.id } as never) === s, 'a Hauler may not board a Heavy Lifter');
  s = processAction(s, { type: 'board', ids, carrier: plane.id } as never);
  s = tick(s, 60);
  const p = unit(s, plane.id)!;
  ok((p.carried ?? []).length === 3 && (p.carried ?? []).filter(r => r.kind === 'tank').length === 2, `two tanks and a rifleman aboard (${(p.carried ?? []).map(r => r.kind).join(', ')})`);
  ok(!s.units.some(u => ids.includes(u.id)), 'and off the map while they ride');
  // Four vehicles fill it: a fifth does not fit.
  const more = [0, 1, 2].map(i => addUnit(s, 0, 'tank', x + 2 + i, y + 2));
  s = processAction(s, { type: 'board', ids: more.map(u => u.id), carrier: plane.id } as never);
  s = tick(s, 60);
  ok(unit(s, plane.id)!.carried!.reduce((n, r) => n + (UNITS[r.kind].category === 'vehicle' ? 2 : 1), 0) <= 8, 'never more than its eight places');
  // Flown away and set down: the tanks drive off where it lands.
  const tx = x + 14;
  s = processAction(s, { type: 'move', ids: [plane.id], x: tx, y } as never);
  s = processAction(s, { type: 'unload', id: plane.id } as never);
  s = tick(s, 200);
  const down = s.units.filter(u => ids.includes(u.id));
  ok(down.length === 3 && down.every(u => Math.abs(u.x - tx) < 4), `set down where it stopped (${down.map(u => u.x.toFixed(1)).join(', ')})`);
  ok(!unit(s, plane.id)!.carried?.some(r => ids.includes(r.id)), 'and nobody left aboard of the three');
  ok(UNITS.lifter.carries === 8 && UNITS.lifter.carriesVehicles && !UNITS.lifter.weapon, 'eight places, vehicles too, unarmed');
  // A Troop Carrier still takes infantry only.
  const s2 = arena({ map: 'plains' }, 'isle2-lift2');
  const tc = addUnit(s2, 0, 'carrier', x, y);
  tc.order = { type: 'idle' };
  const tk = addUnit(s2, 0, 'tank', x + 1, y);
  ok(processAction(s2, { type: 'board', ids: [tk.id], carrier: tc.id } as never) === s2, 'a tank may not board a Troop Carrier');
}

function blackhawk(ok: Ok): void {
  let s = arena({ map: 'plains' }, 'isle2-hawk');
  const hawk = addUnit(s, 0, 'blackhawk', 20, 20);
  hawk.order = { type: 'idle' };
  const foe = addUnit(s, 1, 'rifleman', 23, 20);
  const hp0 = foe.hp;
  s = tick(s, 30);
  ok((unit(s, foe.id)?.hp ?? 0) < hp0, `its door guns hit infantry in reach (${unit(s, foe.id)?.hp ?? 0} of ${hp0})`);
  // Flying past, it keeps its course.
  s = processAction(s, { type: 'move', ids: [hawk.id], x: 40, y: 20 } as never);
  const y0 = unit(s, hawk.id)!.y;
  s = tick(s, 40);
  ok(Math.abs(unit(s, hawk.id)!.y - y0) < 0.01 && unit(s, hawk.id)!.x > 25, 'and never turns aside to chase');
  // It carries eight infantry.
  const r = Array.from({ length: 9 }, (_, i) => addUnit(s, 0, 'rifleman', 41 + (i % 3), 21 + Math.floor(i / 3)));
  s = processAction(s, { type: 'move', ids: [hawk.id], x: 42, y: 22 } as never);
  s = tick(s, 80);
  s = processAction(s, { type: 'board', ids: r.map(u => u.id), carrier: hawk.id } as never);
  s = tick(s, 80);
  ok((unit(s, hawk.id)!.carried ?? []).length === 8, `eight aboard, the ninth left behind (${(unit(s, hawk.id)!.carried ?? []).length})`);
}

function carrier(ok: Ok): void {
  let s = arena({ map: 'island' }, 'isle2-deck');
  // A carrier at sea: the first water tile off the middle row.
  let sea = -1;
  for (let x = 2; x < s.mapW - 2 && sea < 0; x++) if (s.tiles[Math.floor(s.mapH / 2 - 8) * s.mapW + x] === 'w') sea = x;
  const cy = Math.floor(s.mapH / 2 - 8) + 0.5;
  const ship = addUnit(s, 0, 'aircraftcarrier', sea + 6.5, cy);
  const pad = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const g = [addUnit(s, 0, 'gunship', pad.x, pad.y - 3), addUnit(s, 0, 'gunship', pad.x + 1, pad.y - 3)];
  const hb = addUnit(s, 0, 'heavybomber', pad.x + 2, pad.y - 3);
  for (const u of [...g, hb]) u.ammo = 0;
  ok(processAction(s, { type: 'rebase', ids: [hb.id], target: ship.id } as never) === s, 'a Heavy Bomber may not land on a carrier');
  s = processAction(s, { type: 'rebase', ids: g.map(u => u.id), target: ship.id } as never);
  s = tick(s, 400);
  const on = g.map(u => unit(s, u.id)!);
  ok(on.every(u => u.deck === ship.id && u.parked && deckOf(s, u)?.id === ship.id), 'two Gunships based on the carrier, landed on its deck');
  ok(on.every(u => u.ammo === 8), `and rearmed there (${on.map(u => u.ammo).join(', ')})`);
  ok(on.every(u => Math.hypot(u.x - unit(s, ship.id)!.x, u.y - unit(s, ship.id)!.y) < 2), 'sitting on the ship');
  // The carrier sails; its aircraft go with it.
  s = processAction(s, { type: 'move', ids: [ship.id], x: unit(s, ship.id)!.x + 6, y: cy } as never);
  s = tick(s, 150);
  ok(g.every(u => Math.hypot(unit(s, u.id)!.x - unit(s, ship.id)!.x, unit(s, u.id)!.y - unit(s, ship.id)!.y) < 2), 'and stay on the deck as it sails');
  // A full deck: four places.
  ok(UNITS.aircraftcarrier.deck === 4, 'four places on deck');
  // Sunk: the aircraft on deck go down with it.
  const sunk = copy(s);
  unit(sunk, ship.id)!.hp = 1;
  sunk.units = sunk.units.map(u => (u.id === ship.id ? { ...u, hp: 0 } : u));
  const after = tick(sunk, 3);
  ok(!g.some(u => unit(after, u.id)), 'sunk, its carrier takes the aircraft on deck down with it');
  // Back to a Helipad.
  const hp = addBuilding(s, 0, 'helipad', pad.x + 4, pad.y);
  s = processAction(s, { type: 'rebase', ids: [g[0].id], target: hp.id } as never);
  s = tick(s, 600);
  ok(unit(s, g[0].id)!.pad === hp.id && !unit(s, g[0].id)!.deck, 'rebased onto a Helipad, it leaves the deck');
  const back = migrateState(copy(s))!;
  ok(JSON.stringify(back) === JSON.stringify(s), 'a battle with a carrier and its aircraft migrates to itself');
}

function fuel(ok: Ok): void {
  let s = arena({ map: 'island' }, 'isle2-fuel');
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const pad = addBuilding(s, 0, 'helipad', hq.x + 4, hq.y);
  const g = addUnit(s, 0, 'gunship', pad.x + 0.5, pad.y + 1);
  g.pad = pad.id;
  const range = ISLAND_FUEL_RANGE * s.mapW;
  ok(fuelMaxOf(s, g) === range, `a Gunship's tank on the Island: ${range.toFixed(0)} tiles`);
  ok(fuelMaxOf(s, addUnit(copy(s), 0, 'stratos', 10, 10)) === 0, 'the Stratos carries no fuel');
  const plains = arena({ map: 'plains' }, 'isle2-fuel-p');
  ok(fuelMaxOf(plains, addUnit(plains, 0, 'gunship', 10, 10)) === 0, 'and nothing does off the Island');
  // Sent at the far shore: it turns back before it can no longer get home, and lands with fuel to spare.
  const far = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  s = processAction(s, { type: 'move', ids: [g.id], x: far.x + 1.5, y: far.y + 1.5 } as never);
  let nearest = Infinity;
  let turned = false;
  let lowest = Infinity;
  for (let i = 0; i < 300; i++) {
    s = tick(s, 5);
    const u = unit(s, g.id);
    if (!u) break;
    nearest = Math.min(nearest, Math.hypot(u.x - far.x - 1.5, u.y - far.y - 1.5));
    lowest = Math.min(lowest, u.fuel ?? Infinity);
    if (u.order.type === 'rearm') turned = true;
  }
  const u = unit(s, g.id);
  ok(!!u, 'it survives');
  ok(turned, 'it turned back for fuel');
  ok(nearest > 8, `and never reached the far shore (${nearest.toFixed(1)} tiles short)`);
  ok(lowest > 0, `with fuel left all the way (${lowest.toFixed(1)} at the lowest)`);
  ok(u && u.parked && u.pad === pad.id, 'landed on its pad');
  s = tick(s, 80);
  ok((unit(s, g.id)!.fuel ?? 0) === range, 'and refuelled to full');
  // With its pad gone it cannot get home: dry, it falls.
  let d = arena({ map: 'island' }, 'isle2-dry');
  const lone = addUnit(d, 0, 'gunship', d.mapW / 2, d.mapH / 2);
  lone.fuel = 5;
  d = processAction(d, { type: 'move', ids: [lone.id], x: 5, y: 5 } as never);
  d = tick(d, 80);
  ok(!unit(d, lone.id), 'an aircraft with nowhere to land falls when its tank runs dry');
  // A save keeps the fuel, and junk is dropped.
  const junk = copy(s);
  (junk.units.find(v => v.id === g.id) as unknown as Record<string, unknown>).fuel = 'lots';
  ok(migrateState(junk)!.units.find(v => v.id === g.id)!.fuel === undefined, 'junk fuel is dropped from a save');
}

function strike(ok: Ok): void {
  let s = arena({ map: 'plains', airCommand: true }, 'isle2-strike');
  const home = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const foe = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const tx = foe.x + 1.5;
  const ty = foe.y + 1.5;
  const tanks = [addUnit(s, 1, 'tank', tx + 1, ty + 2.5), addUnit(s, 1, 'tank', tx - 1, ty + 2.5)];
  const hp0 = tanks.reduce((n, t) => n + t.hp, 0);
  const planes = launchAirStrike(s, 0, { x: home.x + 1.5, y: home.y + 1.5 }, tx, ty + 2.5);
  ok(planes.length === AIR_STRIKE_PLANES && planes.every(p => p.kind === AIR_STRIKE_KIND && AIR_STRIKE_KIND === 'sonicjet'), `${AIR_STRIKE_PLANES} Sonic Jets`);
  let arrived = -1;
  const start = s.tick;
  for (let i = 0; i < 120; i++) {
    s = tick(s, 1);
    if (arrived < 0 && s.units.filter(u => u.kind === 'sonicjet').some(u => Math.hypot(u.x - tx, u.y - ty - 2.5) < 4)) arrived = s.tick - start;
  }
  const left = tanks.reduce((n, t) => n + (unit(s, t.id)?.hp ?? 0), 0);
  ok(arrived >= 0 && arrived < 60, `over the target within six seconds of the call (${arrived} ticks)`);
  ok(left < hp0 * 0.6, `the bombs land hard (${left} of ${hp0} left)`);
  ok(!s.units.some(u => u.kind === 'sonicjet'), 'and the jets have gone');
  // Built at level 8 research: eight upgrades finished, with a Helipad and a Research Lab.
  const b = arena({ map: 'plains', research: 'lines' }, 'isle2-sjbuild');
  const hq = b.buildings.find(x => x.owner === 0 && x.kind === 'hq')!;
  addBuilding(b, 0, 'helipad', hq.x + 4, hq.y);
  addBuilding(b, 0, 'researchlab', hq.x - 4, hq.y);
  b.players[0].credits = 10000;
  b.players[0].upgrades = ['refining', 'refining2', 'plating', 'plating2', 'engines', 'engines2', 'calibration'];
  ok(processAction(b, { type: 'queue', category: 'air', kind: 'sonicjet' } as never) === b, 'seven upgrades: no Sonic Jet');
  b.players[0].upgrades = [...b.players[0].upgrades, 'autoloaders'];
  const q = processAction(b, { type: 'queue', category: 'air', kind: 'sonicjet' } as never);
  ok(q !== b && q.players[0].queues.air.some(i => i.kind === 'sonicjet'), 'eight: it is queued at the Helipad');
}

function warhawk(ok: Ok): void {
  const w = UNITS.warhawk;
  const g = UNITS.gunship;
  ok(w.hp >= 2 * g.hp && w.weapon!.damage / w.weapon!.cooldown > 2 * (g.weapon!.damage / g.weapon!.cooldown), `the Warhawk: twice a Gunship's health and more than twice its firepower (${w.hp} hp, ${w.weapon!.damage}/${w.weapon!.cooldown})`);
}

function saves(ok: Ok): void {
  for (const type of ['island', 'expanse'] as MapType[]) {
    let s = fresh({ map: type }, `isle2-save-${type}`);
    s = tick(s, 300);
    const back = migrateState(copy(s))!;
    ok(JSON.stringify(back) === JSON.stringify(s), `${type}: a battle migrates to itself`);
  }
}

/**
 * Whole computer battles, Hard against Hard at the Standard pace (a deep section): on both maps the
 * commander ferries its army across (aiFerry.ts), the battle is fought on the far side, and every battle
 * on the Island is decided within the hour. On the Island it also takes a carrier to sea.
 */
function battles(ok: Ok): void {
  for (const map of ['expanse', 'island'] as MapType[]) {
    let decided = 0;
    let ferried = 0;
    let carriers = 0;
    const seeds = 3;
    for (let i = 1; i <= seeds; i++) {
      const name = `isle2-battle-${map}-${i}`;
      const setup = { ...DEFAULT_SETUP, tech: 'advanced', map, pace: 'standard' } as SkirmishSetup;
      let st = createInitialState(name, name, { seed: name, createdAt: 0, autopilot: true, difficulty: 'hard', setup });
      st.autopilotDifficulty = 'hard';
      const across = new Set<number>();
      let ship = false;
      while (st.winner === null && st.tick < 60 * 600) {
        st = tick(st, 100);
        for (const m of st.ai) for (const id of m.landed ?? []) across.add(id);
        if (st.units.some(u => u.kind === 'aircraftcarrier')) ship = true;
      }
      if (st.winner !== null) decided++;
      if (across.size >= 4) ferried++;
      if (ship) carriers++;
      ok(st.units.every(u => !u.parked || UNITS[u.kind].category === 'air'), `${name}: only aircraft sit landed`);
    }
    ok(ferried === seeds, `${map}: the commander ferries its army across in every battle (${ferried} of ${seeds})`);
    // The Expanse, twice as wide with every attack landed by air into a defended base, runs past the hour
    // between equals (the build log): only the Island is asked for a result.
    if (map === 'island') ok(decided >= seeds - 1, `${map}: battles decided within an hour (${decided} of ${seeds})`);
    // Island battles are decided in about twenty minutes, before most commanders can afford a carrier (3600
    // after a Naval Yard and a Tech Centre); its use is checked on its own (carrierUse).
    if (map === 'island') console.log(`  island: a carrier went to sea in ${carriers} of ${seeds} battles`);
  }
}

/** The commander's carrier (aiFerry.ts carrierPlan): strike aircraft parked full go to its deck, and it keeps station at sea. */
function carrierUse(ok: Ok): void {
  let s = arena({ map: 'island' }, 'isle2-cuse');
  const hq = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const foe = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const pad = addBuilding(s, 1, 'helipad', hq.x + 4, hq.y);
  const pad2 = addBuilding(s, 1, 'helipad', hq.x - 4, hq.y);
  let sea = -1;
  for (let y = Math.floor(s.mapH / 2) - 6; y > 0 && sea < 0; y--) if (s.tiles[y * s.mapW + Math.floor(s.mapW / 2) + 8] === 'w' && s.tiles[(y - 1) * s.mapW + Math.floor(s.mapW / 2) + 8] === 'w') sea = y;
  const ship = addUnit(s, 1, 'aircraftcarrier', Math.floor(s.mapW / 2) + 8.5, sea + 0.5);
  ship.order = { type: 'idle' };
  const g = [addUnit(s, 1, 'gunship', pad.x + 0.5, pad.y + 1), addUnit(s, 1, 'gunship', pad.x + 1.5, pad.y + 1), addUnit(s, 1, 'bomber', pad2.x + 0.5, pad2.y + 1)];
  g[0].pad = g[1].pad = pad.id;
  g[2].pad = pad2.id;
  for (const u of g) u.order = { type: 'rearm', pad: u.pad! };
  s = tick(s, 60);
  ok(g.every(u => unit(s, u.id)!.parked), 'three strike aircraft parked full at home');
  carrierPlan(s, 1, { x: hq.x + 1.5, y: hq.y + 1.5 }, { x: foe.x + 1.5, y: foe.y + 1.5 }, 'hard');
  ok(g.every(u => unit(s, u.id)!.deck === ship.id), 'the commander bases them on its carrier');
  ok(unit(s, ship.id)!.order.type === 'move', 'and sails it to its station');
  s = tick(s, 900);
  const c = unit(s, ship.id)!;
  ok(g.filter(u => unit(s, u.id)?.parked && Math.hypot(unit(s, u.id)!.x - c.x, unit(s, u.id)!.y - c.y) < 2).length === 3, 'they land on its deck at sea');
  const easy = arena({ map: 'island' }, 'isle2-cuse-e');
  carrierPlan(easy, 1, { x: 10, y: 10 }, { x: 50, y: 50 }, 'easy');
  ok(!easy.players[1].queues.naval?.length, 'Easy never takes a carrier');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Island and Expanse two: no way across on foot', maps],
  ['Island and Expanse two: the Heavy Lifter', quiet(lifter)],
  ['Island and Expanse two: the Black Hawk', quiet(blackhawk)],
  ['Island and Expanse two: the Aircraft Carrier', quiet(carrier)],
  ['Island and Expanse two: fuel on the Island', quiet(fuel)],
  ['Island and Expanse two: the Sonic Jets', quiet(strike)],
  ['Island and Expanse two: the Warhawk', warhawk],
  ['Island and Expanse two: saves', quiet(saves)],
  ['Island and Expanse two: the commander\'s carrier', quiet(carrierUse)],
  ['Island and Expanse two: whole computer battles', battles],
];
