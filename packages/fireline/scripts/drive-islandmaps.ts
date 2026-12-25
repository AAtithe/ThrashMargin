/**
 * The Island and Expanse maps (fireline-maps-island-expanse.md): the harness sections. The maps at
 * every size and side count, the Arsenal's placement, capture, pay, Destroyers and hold win measured
 * off real ticks, saves, the Expanse's faster aircraft (and every other map's unchanged), the
 * commander going to sea for the Arsenal, and purity. Imported by drive.ts, so its assertions count in
 * the main totals; the whole computer battles are a deep section.
 */
import { existsSync, readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { generateSkirmishMap, mapProblem, randomMapType, sidesProblem } from '../src/sim/maps';
import { isWalkable } from '../src/sim/map';
import { packState, unpackState } from '../src/sim/pack';
import { airSpeedOf } from '../src/sim/research';
import {
  ARSENAL_CAPTURE_TICKS,
  ARSENAL_HOLD_TICKS,
  ARSENAL_INCOME,
  ARSENAL_SHIP_CAP,
  ARSENAL_SHIP_TICKS,
  AVIONICS_SPEED,
  DEFAULT_SETUP,
  DERRICK_TICKS,
  EXPANSE_AIR_SPEED,
  MAP_TYPES,
  RANDOM_MAP_TYPES,
  SITES,
  type MapSize,
  type MapType,
  type Owner,
  type SkirmishSetup,
} from '../src/sim/rules';
import { arsenalHeld, arsenalOf, arsenalSpot, islandOf, sitesProblem } from '../src/sim/sites';
import { addUnit, createInitialState, migrateState } from '../src/sim/state';
import { seedFromString } from '../src/sim/rng';
import type { GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const fresh = (setup: Partial<SkirmishSetup>, seed = 'isle', autopilot = false, difficulty: 'easy' | 'normal' | 'hard' = 'normal'): GameState =>
  createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...DEFAULT_SETUP, ...setup }, autopilot, difficulty });
function tick(s: GameState, n = 1): GameState {
  for (let left = n; left > 0; left -= 500) s = processAction(s, { type: 'tick', n: Math.min(500, left) });
  return s;
}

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

/** An Island battle with every unit gone and every commander's attack put off. */
function islandArena(setup: Partial<SkirmishSetup> = {}, seed = 'isle-arena'): GameState {
  const s = fresh({ map: 'island', ...setup }, seed);
  s.units = [];
  for (const m of s.ai) m.nextAttack = 1e9;
  return s;
}

/** Riflemen of `owner` on the island beside the Arsenal's west face. */
function landBeside(s: GameState, owner: Owner, n = 2): void {
  const a = arsenalOf(s)!;
  for (let i = 0; i < n; i++) addUnit(s, owner, 'rifleman', a.x - 0.5, a.y + 0.5 + i);
}

function maps(ok: Ok): void {
  const sizes: [MapSize, number][] = [
    ['standard', 12],
    ['large', 6],
    ['huge', 3],
  ];
  for (const type of ['island', 'expanse'] as MapType[])
    for (const [size, seeds] of sizes)
      for (const n of [2, 3, 4] as const) {
        let bad = 0;
        let isles = 0;
        let fallback = 0;
        for (let i = 1; i <= seeds; i++) {
          const m = generateSkirmishMap(seedFromString(`isle-map-${i}`), type, 'normal', n, size);
          if ((n === 2 ? mapProblem(m) : sidesProblem(m)) !== null) bad++;
          const isle = islandOf(m);
          if (isle) isles++;
          if (type === 'island' && !arsenalSpot(m, 'island')) fallback++;
          if (type === 'island' && isle) {
            // Ringed by sea: no island tile is reachable on foot, every one of its neighbours off it is water.
            let ringed = true;
            for (let k = 0; k < isle.length; k++) {
              if (!isle[k]) continue;
              for (const nk of [k - 1, k + 1, k - m.w, k + m.w]) if (!isle[nk] && m.tiles[nk] !== 'w') ringed = false;
            }
            if (!ringed) bad++;
          }
        }
        ok(bad === 0, `${type} ${size} ${n} sides: every map legal (${bad} of ${seeds} not)`);
        if (type === 'island') ok(isles === seeds && fallback === 0, `${type} ${size} ${n} sides: a central island ringed by sea and room for the Arsenal on every map (${isles}, ${fallback})`);
        else ok(isles === 0, `${type} ${size} ${n} sides: no island off every road`);
      }
  // Every older map type: still no island off the roads, so connected() and mapProblem read them as before.
  for (const type of RANDOM_MAP_TYPES) ok(islandOf(generateSkirmishMap(seedFromString('isle-old'), type)) === null, `${type}: no central island`);
  // The Expanse's two bases in opposite corners: the far end of the diagonal.
  const e = generateSkirmishMap(seedFromString('isle-expanse'), 'expanse');
  const [a, b] = e.starts;
  ok(Math.hypot(a.x - b.x, a.y - b.y) > e.w * 0.95, `the Expanse's bases are a diagonal apart (${Math.round(Math.hypot(a.x - b.x, a.y - b.y))} tiles on a ${e.w} map)`);
  const c = generateSkirmishMap(seedFromString('isle-expanse'), 'classic');
  ok(Math.hypot(a.x - b.x, a.y - b.y) > Math.hypot(c.starts[0].x - c.starts[1].x, c.starts[0].y - c.starts[1].y) + 10, 'and further apart than on the Classic map');
  // Neither is drawn at random.
  const drawn = new Set<MapType>();
  for (let i = 0; i < 600; i++) drawn.add(randomMapType(seedFromString(`isle-r${i}`)));
  ok(!drawn.has('island') && !drawn.has('expanse') && drawn.size === RANDOM_MAP_TYPES.length, 'Random draws only the first seven types');
  ok(MAP_TYPES.includes('island') && MAP_TYPES.includes('expanse'), 'both are in MAP_TYPES, for the lobby');
}

function placement(ok: Ok): void {
  for (const sites of [false, true])
    for (const n of [2, 3, 4] as const) {
      const s = fresh({ map: 'island', sites, sides: n, mode: 'ffa', factions: Array(n).fill('meridian'), generalPicks: Array(n).fill(null) } as Partial<SkirmishSetup>, `isle-place-${n}`);
      const ars = (s.sites ?? []).filter(x => x.kind === 'arsenal');
      ok(ars.length === 1, `${n} sides, sites ${sites ? 'on' : 'off'}: one Arsenal`);
      const a = ars[0];
      ok(a && a.owner === null && a.capture === null && a.heldSince === undefined, 'neutral, nobody at it');
      ok(a && Math.abs(a.x + SITES.arsenal.w / 2 - s.mapW / 2) <= 0.5 && Math.abs(a.y + SITES.arsenal.h / 2 - s.mapH / 2) <= 0.5, 'at the middle of the map');
      ok(sitesProblem(s) === null, `sitesProblem passes (${sitesProblem(s)})`);
      ok((s.sites ?? []).filter(x => x.kind !== 'arsenal').length === (sites ? (s.sites!.length - 1) : 0), 'the other sites only with sites on');
    }
  for (const type of MAP_TYPES.filter(t => t !== 'island')) {
    const s = fresh({ map: type, sites: true }, `isle-none-${type}`);
    ok(!(s.sites ?? []).some(x => x.kind === 'arsenal') && sitesProblem(s) === null, `${type}: no Arsenal`);
  }
  // A misplaced Arsenal, or none, is caught.
  const s = fresh({ map: 'island' }, 'isle-bad');
  const moved = copy(s);
  moved.sites![0].x -= 1;
  ok(sitesProblem(moved) !== null, 'an Arsenal off the middle is a problem');
  const gone = copy(s);
  gone.sites = [];
  ok(sitesProblem(gone) !== null, 'an Island battle with no Arsenal is a problem');
  const stray = fresh({ map: 'coast' }, 'isle-stray');
  stray.sites = [{ ...s.sites![0], id: stray.nextId++ }];
  ok(sitesProblem(stray) !== null, 'an Arsenal off the Island map is a problem');
}

function capture(ok: Ok): void {
  let s = islandArena();
  landBeside(s, 0, 2);
  s = tick(s, ARSENAL_CAPTURE_TICKS - 1);
  let a = arsenalOf(s)!;
  ok(a.owner === null && a.capture?.by === 0 && a.capture.progress > 0.99 && a.capture.progress < 1, `not taken a tick short of ${ARSENAL_CAPTURE_TICKS / 10} seconds (${a.capture?.progress})`);
  s = tick(s, 1);
  a = arsenalOf(s)!;
  ok(a.owner === 0 && a.capture === null && a.heldSince === s.tick, `taken at ${ARSENAL_CAPTURE_TICKS / 10} seconds, the hold clock started`);
  ok(s.log.some(l => /Arsenal taken/.test(l.text)), 'and the log says so');
  // A defender standing beside it holds the capture off.
  let d = copy(s);
  landBeside(d, 1, 2);
  for (const u of d.units) if (u.owner === 0) u.hp = 0;
  d.units = d.units.filter(u => u.hp > 0);
  d = tick(d, 50);
  ok(arsenalOf(d)!.owner === 0, 'an undefended holder still holds it for now');
  landBeside(d, 0, 1);
  const before = arsenalOf(d)!.capture?.progress ?? 0;
  d = tick(d, 20);
  ok((arsenalOf(d)!.capture?.progress ?? 0) <= before, 'with both teams beside it, the capture is paused');
  // Retaken: the clock starts again from the new holder.
  let r = copy(s);
  r.units = r.units.filter(u => u.owner !== 0);
  landBeside(r, 1, 2);
  r = tick(r, ARSENAL_CAPTURE_TICKS);
  ok(arsenalOf(r)!.owner === 1 && arsenalOf(r)!.heldSince === r.tick, 'retaken, its hold clock restarted');
}

function pay(ok: Ok): void {
  let s = islandArena({}, 'isle-pay');
  landBeside(s, 0, 2);
  s = tick(s, ARSENAL_CAPTURE_TICKS);
  // Run to a tick before a pay tick, then compare with the same battle with the Arsenal neutral.
  while ((s.tick + 1) % DERRICK_TICKS !== 0) s = tick(s, 1);
  const neutral = copy(s);
  neutral.sites = neutral.sites!.map(x => (x.kind === 'arsenal' ? { ...x, owner: null, heldSince: undefined } : x));
  const held = tick(s, 1);
  const none = tick(neutral, 1);
  ok(held.players[0].credits - none.players[0].credits === ARSENAL_INCOME, `pays ${ARSENAL_INCOME} on the pay tick (${held.players[0].credits - none.players[0].credits})`);
  ok(held.players[1].credits === none.players[1].credits, 'and nothing to anyone else');
}

function ships(ok: Ok): void {
  let s = islandArena({}, 'isle-ships');
  landBeside(s, 0, 2);
  s = tick(s, ARSENAL_CAPTURE_TICKS);
  s = tick(s, ARSENAL_SHIP_TICKS - 1);
  ok(!s.units.some(u => u.fromArsenal), 'no Destroyer a tick short of 90 seconds');
  s = tick(s, 1);
  const d = s.units.filter(u => u.fromArsenal);
  ok(d.length === 1 && d[0].kind === 'destroyer' && d[0].owner === 0, 'a Destroyer for the holder at 90 seconds');
  ok(d.length === 1 && s.tiles[Math.floor(d[0].y) * s.mapW + Math.floor(d[0].x)] === 'w', 'launched on water');
  ok(s.log.some(l => /launched a Destroyer/.test(l.text)), 'and the log says so');
  // The cap: no more while ARSENAL_SHIP_CAP of its own sail.
  let c = copy(s);
  for (let i = 1; i < ARSENAL_SHIP_CAP; i++) {
    const u = addUnit(c, 0, 'destroyer', d[0].x, d[0].y);
    u.fromArsenal = true;
  }
  const at = c.units.length;
  c = tick(c, ARSENAL_SHIP_TICKS);
  ok(c.units.filter(u => u.fromArsenal).length === ARSENAL_SHIP_CAP && c.units.length <= at, `none past ${ARSENAL_SHIP_CAP} afloat`);
}

function hold(ok: Ok): void {
  let s = islandArena({}, 'isle-hold');
  landBeside(s, 0, 2);
  s = tick(s, ARSENAL_CAPTURE_TICKS);
  const taken = s.tick;
  // Jump the clock: a holder within a second of the win.
  const near = copy(s);
  near.sites = near.sites!.map(x => (x.kind === 'arsenal' ? { ...x, heldSince: near.tick - ARSENAL_HOLD_TICKS + 10 } : x));
  let w = tick(near, 9);
  ok(w.winner === null && arsenalHeld(w) === ARSENAL_HOLD_TICKS - 1, 'no winner a tick short of eight minutes');
  w = tick(w, 1);
  ok(w.winner === 0 && w.log.some(l => /Victory\. The Arsenal/.test(l.text)), 'held eight minutes: victory');
  const theirs = copy(near);
  theirs.sites = theirs.sites!.map(x => (x.kind === 'arsenal' ? { ...x, owner: 1 } : x));
  theirs.units = theirs.units.filter(u => u.owner !== 0);
  ok(tick(theirs, 10).winner === 1, 'the enemy holding it eight minutes wins');
  // The warning, a minute out.
  const warn = copy(s);
  warn.sites = warn.sites!.map(x => (x.kind === 'arsenal' ? { ...x, heldSince: warn.tick - (ARSENAL_HOLD_TICKS - 600) + 1 } : x));
  ok(tick(warn, 1).log.some(l => /One minute more/.test(l.text)), 'a minute before the win, the log warns');
  ok(taken > 0 && s.winner === null, 'taking it wins nothing at once');
  // No other map has the rule: a coast battle at the same tick is undecided.
  const coast = fresh({ map: 'coast' }, 'isle-hold-coast');
  ok(arsenalOf(coast) === null && arsenalHeld(coast) === 0, 'no Arsenal, nothing held, on the Coast');
}

function saves(ok: Ok): void {
  let s = islandArena({}, 'isle-save');
  landBeside(s, 0, 2);
  s = tick(s, ARSENAL_CAPTURE_TICKS + ARSENAL_SHIP_TICKS);
  ok(s.units.some(u => u.fromArsenal), 'a battle with a held Arsenal and its Destroyer');
  const back = migrateState(copy(s))!;
  ok(JSON.stringify(back) === JSON.stringify(s), 'an Island save migrates to itself');
  const junk = copy(s);
  junk.sites = junk.sites!.map(x => (x.kind === 'arsenal' ? { ...x, heldSince: s.tick + 500 } : x));
  for (const u of junk.units) if (u.fromArsenal) (u as unknown as Record<string, unknown>).fromArsenal = 'yes';
  const j = migrateState(junk)!;
  ok(arsenalOf(j)!.heldSince === j.tick && !j.units.some(u => (u as unknown as Record<string, unknown>).fromArsenal !== undefined), 'a hold from the future starts now; a junk mark is dropped');
  const off = copy(s);
  off.mapType = 'coast';
  ok(!(migrateState(off)!.sites ?? []).some(x => x.kind === 'arsenal'), 'an Arsenal is dropped from a save off the Island map');
  // A vast Island battle packs (its ground from the seed) and unpacks to itself.
  const v = fresh({ map: 'island', size: 'vast' }, 'isle-vast');
  ok(arsenalOf(v) !== null && sitesProblem(v) === null, 'a vast Island battle has its Arsenal');
  const packed = JSON.parse(JSON.stringify(packState(v)));
  const un = migrateState(unpackState(packed) as never);
  ok(!!un && JSON.stringify(un.sites) === JSON.stringify(v.sites) && un.tiles === v.tiles, 'and packs and unpacks to itself');
}

function air(ok: Ok): void {
  const e = fresh({ map: 'expanse' }, 'isle-air');
  ok(airSpeedOf(e, 0) === EXPANSE_AIR_SPEED && airSpeedOf(e, 1) === EXPANSE_AIR_SPEED, `aircraft fly ${EXPANSE_AIR_SPEED} times as fast on the Expanse`);
  e.players[0].upgrades = [...(e.players[0].upgrades ?? []), 'avionics'];
  ok(Math.abs(airSpeedOf(e, 0) - AVIONICS_SPEED * EXPANSE_AIR_SPEED) < 1e-12, 'and Avionics multiplies on top');
  // Swift aircraft (2026-12-25) off: their own speeds. On, drive-swiftair.ts measures them.
  for (const type of MAP_TYPES.filter(t => t !== 'expanse')) ok(airSpeedOf(fresh({ map: type, swiftAir: false }, `isle-air-${type}`), 0) === 1, `${type}: aircraft at their own speed`);
  // Measured: a Gunship's ground covered over ten ticks.
  const flown = (type: MapType): number => {
    let s = fresh({ map: type, swiftAir: false }, 'isle-fly');
    s.units = [];
    for (const m of s.ai) m.nextAttack = 1e9;
    const u = addUnit(s, 0, 'gunship', s.mapW / 2, s.mapH / 2);
    const id = u.id;
    s = processAction(s, { type: 'move', ids: [id], x: s.mapW / 2 + 30, y: s.mapH / 2 } as never);
    s = tick(s, 3);
    const x0 = s.units.find(v => v.id === id)!.x;
    s = tick(s, 10);
    return s.units.find(v => v.id === id)!.x - x0;
  };
  const fast = flown('expanse');
  const plain = flown('plains');
  ok(plain > 0 && Math.abs(fast / plain - EXPANSE_AIR_SPEED) < 0.05, `a Gunship covers ${EXPANSE_AIR_SPEED} times the ground on the Expanse (${fast.toFixed(2)} against ${plain.toFixed(2)})`);
  // A mission never has it.
  const m = fresh({ map: 'expanse' }, 'isle-air-mission');
  m.mission = { id: 'x' } as never;
  ok(airSpeedOf(m, 0) === 1, 'never in a mission');
}

function battles(ok: Ok): void {
  // The commander goes to sea for the Arsenal: Hard against Hard on the Island at the Standard pace.
  let taken = 0;
  let decided = 0;
  let landed = 0;
  const seeds = 4;
  for (let i = 1; i <= seeds; i++) {
    const name = `isle-battle-${i}`;
    const setup = { ...DEFAULT_SETUP, map: 'island', pace: 'standard' } as SkirmishSetup;
    const s = createInitialState(name, name, { seed: name, createdAt: 0, autopilot: true, difficulty: 'hard', setup });
    s.autopilotDifficulty = 'hard';
    let st = s;
    let lifted = false;
    while (st.winner === null && st.tick < 18000) {
      st = tick(st, 50);
      if (st.ai.some(m => m.landing && m.landing.target < 0)) lifted = true;
      if (st.tick % 600 === 0 && arsenalOf(st)!.owner !== null) taken++;
    }
    if (lifted) landed++;
    if (st.winner !== null) decided++;
    ok(sitesProblem(st) === null, `${name}: the Arsenal is still sound at the end (${sitesProblem(st)})`);
  }
  ok(landed >= seeds - 1, `the commander sails a landing at the Arsenal in most battles (${landed} of ${seeds})`);
  ok(taken > 0, 'and takes it');
  // Round two: with no way across on foot every attack lands from the sea or the air, so one battle may run on.
  ok(decided >= seeds - 1, `battles decided within 30 minutes (${decided} of ${seeds})`);
}

function purity(ok: Ok): void {
  for (const f of ['sites.ts', 'maps.ts', 'research.ts']) {
    const url = new URL(`../src/sim/${f}`, import.meta.url);
    if (!existsSync(url)) continue;
    // Comments may name what the file never calls.
    const code = readFileSync(url, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(code), `${f}: no dice and no clock`);
  }
  const s = islandArena({}, 'isle-pure');
  ok(processAction(s, { type: 'queue', category: 'naval', kind: 'destroyer' } as never) === s, 'an illegal queue on the Island returns the same state');
  // Same seed, same battle.
  const a = tick(islandArena({}, 'isle-replay'), 200);
  const b = tick(islandArena({}, 'isle-replay'), 200);
  ok(JSON.stringify(a) === JSON.stringify(b), 'an Island battle replays exactly');
  ok(isWalkable('g') && !isWalkable('w'), 'water is not walked');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Island and Expanse: the maps', maps],
  ['Island and Expanse: the Arsenal placed', placement],
  ['Island and Expanse: the Arsenal taken', quiet(capture)],
  ['Island and Expanse: the Arsenal pays', quiet(pay)],
  ['Island and Expanse: the Arsenal launches Destroyers', quiet(ships)],
  ['Island and Expanse: the Arsenal held eight minutes', quiet(hold)],
  ['Island and Expanse: saves', quiet(saves)],
  ['Island and Expanse: faster aircraft on the Expanse', quiet(air)],
  ['Island and Expanse: whole computer battles', battles],
  ['Island and Expanse: purity', purity],
];

/** Run on its own: npx tsx scripts/drive-islandmaps.ts */
if (process.argv[1] && process.argv[1].endsWith('drive-islandmaps.ts')) {
  let pass = 0;
  let fail = 0;
  for (const [name, fn] of sections) {
    const t0 = Date.now();
    try {
      fn((cond, what) => {
        if (cond) pass++;
        else {
          fail++;
          console.log(`  FAIL ${name}: ${what}`);
        }
      });
    } catch (e) {
      fail++;
      console.log(`  THROW ${name}: ${(e as Error).stack}`);
    }
    console.log(`${name} (${Date.now() - t0}ms)`);
  }
  console.log(`${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}
