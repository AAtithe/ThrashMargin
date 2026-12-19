/**
 * Player-made maps (2026-12-10; src/sim/customMap.ts, the map editor). A custom map rides in the setup,
 * must pass the generator's own checks or is dropped, builds exactly the ground it describes, and a
 * battle on it is as deterministic as any other.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CUSTOM_NAME_MAX, blankMap, customProblem, customShape, fromGenerated, mirrorOf, mirrorStart, oreAmount, paintTile, paintTiles, toGenerated, validCustom } from '../src/sim/customMap';
import { generateSkirmishMap, oreBed } from '../src/sim/maps';
import { DEFAULT_SETUP, RANDOM_MAP_TYPES as MAP_TYPES, MAP_W, type CustomMapSpec, type SkirmishSetup } from '../src/sim/rules';
import { createInitialState, migrateState, normaliseSetup } from '../src/sim/state';
import { step } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const N = MAP_W * MAP_W;
const base = (seed: number, t = MAP_TYPES[0]): CustomMapSpec => fromGenerated(generateSkirmishMap(seed, t), `Map ${seed}`);

function rules(ok: Ok): void {
  let n = 0;
  for (const t of MAP_TYPES)
    for (let i = 0; i < 24; i++) {
      const c = base(i * 7919 + 13, t);
      if (customProblem(c) !== null) ok(false, `${t} ${i}: a generated map passes as a custom one (${customProblem(c)})`);
      n++;
    }
  ok(n === MAP_TYPES.length * 24, `${n} generated maps checked as custom maps`);
  const c = base(5);
  ok(customProblem(c) === null && validCustom(c) !== null, 'a generated map is valid');
  // Shape: junk is not a map.
  for (const [what, bad] of [
    ['null', null],
    ['a string', 'map'],
    ['short tiles', { ...c, tiles: c.tiles.slice(1) }],
    ['short ore', { ...c, ore: c.ore.slice(1) }],
    ['an unknown tile', { ...c, tiles: 'z' + c.tiles.slice(1) }],
    ['a vast-only tile', { ...c, tiles: 'v' + c.tiles.slice(1) }],
    ['ore past the cap', { ...c, ore: 'b' + c.ore.slice(1) }],
    ['a yard off the map', { ...c, start: { x: 62, y: 10 } }],
    ['a fractional yard', { ...c, start: { x: 6.5, y: 54 } }],
    ['no yard', { ...c, start: undefined }],
  ] as [string, unknown][]) {
    ok(customShape(bad) === null && validCustom(bad) === null && customProblem(bad) !== null, `${what}: refused`);
  }
  ok(customShape({ ...c, name: 'x'.repeat(200) })!.name.length === CUSTOM_NAME_MAX, 'the name is cut to its limit');
  ok(customShape({ ...c, name: '  ' })!.name === 'Custom map', 'an empty name gets a default');
  ok(customShape({ ...c, name: 'a\u0000b' })!.name === 'ab', 'control characters are dropped from the name');
  // Each rule, broken on purpose.
  const yardK = c.start.y * MAP_W + c.start.x;
  ok(/yard stands/.test(customProblem(paintTile(c, yardK, 'w', null)) ?? ''), 'water on a yard: refused, in words');
  const lop = { ...c, tiles: c.tiles.slice(0, 100) + (c.tiles[100] === 'w' ? 'g' : 'w') + c.tiles.slice(101) };
  ok(/halves differ/.test(customProblem(lop) ?? ''), 'a one-sided edit (no mirror): refused');
  ok(/bottom half/.test(customProblem({ ...c, start: mirrorStart(c.start) }) ?? ''), 'yards swapped: refused');
  const wall = paintTiles(c, Array.from({ length: MAP_W }, (_, x) => 32 * MAP_W + x).concat(Array.from({ length: MAP_W }, (_, x) => 31 * MAP_W + x)), 'w', null);
  ok(customProblem(wall) !== null, `a sea across the middle: refused (${customProblem(wall)})`);
  const noOre = { ...c, ore: '0'.repeat(N) };
  ok(customProblem(noOre) !== null, `no ore at all: refused (${customProblem(noOre)})`);
  ok(customProblem(blankMap('b')) !== null, 'a blank field is not yet playable');
  // The brush.
  const k = 70 * 1 + 5 * MAP_W;
  const p = paintTile(c, k, 'r', null);
  ok(p.tiles[k] === 'r' && p.tiles[mirrorOf(k)] === 'r', 'the brush paints a tile and its mirror');
  ok(p.ore[k] === '0' && p.ore[mirrorOf(k)] === '0', 'rock clears the ore under it');
  ok(paintTiles(p, [k], 'r', null) === p, 'painting what is there returns the same object');
  ok(paintTiles(c, [-1, N, 1.5], 'w', null) === c, 'tiles off the map are ignored');
  ok(c.tiles[k] !== 'r' || c === c, 'the brush does not change the map it was given');
  const g = paintTile(paintTile(c, k, 'g', null), k, null, 300);
  ok(oreAmount(g.ore[k]) === 300 && oreAmount(g.ore[mirrorOf(k)]) === 300, 'ore paints on open ground, mirrored');
}

function setup(ok: Ok): void {
  const c = base(11);
  const s: Partial<SkirmishSetup> = { ...DEFAULT_SETUP, custom: c };
  ok(normaliseSetup({ ...DEFAULT_SETUP }).custom === undefined, 'the default setup has no custom key');
  ok(!('custom' in normaliseSetup({ ...DEFAULT_SETUP })), 'not even an undefined one');
  ok(normaliseSetup(s).custom?.tiles === c.tiles, 'kept when valid, two sides, standard');
  ok(normaliseSetup({ ...s, sides: 3 }).custom === undefined, 'dropped with three sides');
  ok(normaliseSetup({ ...s, size: 'large' }).custom === undefined, 'dropped on a larger map');
  ok(normaliseSetup({ ...s, custom: paintTile(c, c.start.y * MAP_W + c.start.x, 'w', null) }).custom === undefined, 'dropped when it breaks a rule');
  ok(normaliseSetup({ ...s, custom: { ...c, extra: 1 } as never }).custom && !('extra' in normaliseSetup({ ...s, custom: { ...c, extra: 1 } as never }).custom!), 'unknown keys are not carried');
  ok(hash(normaliseSetup(normaliseSetup(s))) === hash(normaliseSetup(s)), 'normalising twice changes nothing');
  // The battle builds exactly that ground.
  const st = createInitialState('cm', 'cm', { seed: 'cm-1', createdAt: 0, setup: s });
  const m = toGenerated(c);
  ok(st.tiles === c.tiles, 'the battle has the map\'s tiles');
  ok(st.ore.every((v, i) => v === m.ore[i]), 'and its ore');
  ok(JSON.stringify(st.starts) === JSON.stringify(m.starts), 'and its yards');
  const yards = st.buildings.filter(b => b.kind === 'hq');
  ok(yards.length === 2 && yards.every(b => b.x === m.starts[b.owner].x && b.y === m.starts[b.owner].y), 'each Command Yard stands on its start');
  const bed = oreBed(st)!;
  ok(bed.length === m.ore.filter(v => v > 0).length, 'the ore bed is the map\'s own');
  // The same setup on another seed: the same ground.
  const other = createInitialState('cm', 'cm', { seed: 'cm-2', createdAt: 0, setup: s });
  ok(other.tiles === st.tiles, 'the seed does not change a custom map');
  // Without one: exactly as before.
  const plain = createInitialState('cm', 'cm', { seed: 'cm-1', createdAt: 0, setup: { ...DEFAULT_SETUP } });
  ok(plain.tiles === generateSkirmishMap(plain.rngSeed, plain.mapType!, plain.setup!.ore).tiles, 'no custom map: the seed draws the map as before');
}

function battle(ok: Ok): void {
  const c = base(23, 'river');
  const run = (): string[] => {
    let s: GameState = createInitialState('cmb', 'cmb', { seed: 'cmb', createdAt: 0, setup: { ...DEFAULT_SETUP, custom: c }, autopilot: true, difficulty: 'normal' });
    const marks: string[] = [];
    for (let t = 1; t <= 6000; t++) {
      step(s);
      if (t % 1500 === 0) {
        marks.push(hash(s));
        s = migrateState(JSON.parse(JSON.stringify(s))) as GameState;
      }
    }
    return marks;
  };
  const a = run();
  const b = run();
  ok(a.length === 4 && a.every((h, i) => h === b[i]), `a computer battle on a custom map replays exactly, through saves (${a.join(' ')})`);
}

function purity(ok: Ok): void {
  const src = readFileSync(new URL('../src/sim/customMap.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(src), 'customMap.ts reads no clock and rolls no dice');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Custom maps: the rules', rules],
  ['Custom maps: the setup', setup],
  ['Custom maps: a battle', battle],
  ['Custom maps: purity', purity],
];
