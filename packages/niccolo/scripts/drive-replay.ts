/**
 * Banco di Niccolò replays exactly from its seed (src/sim/rng.ts). The prerequisite for online play
 * (multiplayer-scope.md §4.3): a server can only run the week a browser ran, and get the same result,
 * if the week's dice come from the save rather than from Math.random.
 *
 * 1. The engine's source reads no clock, no Math.random, and keeps no state of its own between calls.
 * 2. Whole games, campaign and free play, played twice from the same seed, are byte-identical; a game
 *    saved to JSON mid-way and resumed carries on identically; a different seed gives a different game.
 * 3. An action that rolls nothing leaves the seed alone; ids drawn from the dice are unique.
 * 4. A save from before the seed existed still plays, and replays, taking its dice from its id.
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { createInitialState } from '../src/sim/state';
import { processAction } from '../src/sim/actions';
import { openStream, randomId } from '../src/sim/rng';
import type { GameAction, GameState } from '../src/sim/types';

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = '') {
  if (ok) pass++;
  else { fail++; console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`); }
}

// ---------------------------------------------------------------------------
console.log('\n1. The engine source');
// ---------------------------------------------------------------------------
{
  // Run from the package folder (npm run drive does), since the bundle does not sit beside this file.
  const dir = join(process.cwd(), 'src', 'sim');
  for (const file of readdirSync(dir).filter(f => f.endsWith('.ts'))) {
    // Comments may mention Math.random (to say why it is not used); code may not.
    const code = readFileSync(join(dir, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .replace(/`[^`]*`/g, '``');
    check(`${file}: no Math.random`, !/Math\.random/.test(code));
    check(`${file}: no clock`, !/Date\.now|performance\.now|new Date\(\)/.test(code));
    check(`${file}: no module-level state`, !/^(let|var) /m.test(code));
  }
}

/**
 * A scripted player: answers every pending event with its first choice, writes a loan and places an
 * agent early (both draw ids from the dice), and otherwise advances the week. Anything the engine
 * refuses comes back unchanged, the same way every time.
 */
function play(start: GameState, weeks: number, onWeek?: (s: GameState, w: number) => GameState): GameState {
  let s = start;
  const extras: GameAction[] = [
    { type: 'WRITE_LOAN', kind: 'merchant', florins: 5, termWeeks: 8 },
    { type: 'PLACE_AGENT', placement: { type: 'city', cityId: 'venice' }, name: 'A clerk' },
  ];
  for (let w = 0; w < weeks && !s.insolvent; w++) {
    for (let guard = 0; guard < 10 && s.pendingEvents.length > 0; guard++) {
      const answered = processAction(s, { type: 'RESOLVE_EVENT', eventId: s.pendingEvents[0], choiceIndex: 0 });
      if (answered === s) break;
      s = answered;
    }
    if (s.week === 2) for (const a of extras) s = processAction(s, a); // a refused order changes nothing
    const advanced = processAction(s, { type: 'ADVANCE_WEEK' });
    if (advanced === s) break;
    s = advanced;
    if (onWeek) s = onWeek(s, w);
  }
  return s;
}

const json = (s: GameState) => JSON.stringify(s);

// ---------------------------------------------------------------------------
console.log('\n2. Whole games replay');
// ---------------------------------------------------------------------------
const games: [string, () => GameState][] = [
  ['campaign', () => createInitialState('replay-c', 'C', { skipPrologue: true, seed: 11 })],
  ['campaign from the prologue', () => createInitialState('replay-p', 'P', { seed: 12 })],
  ['free play, three rivals', () => createInitialState('replay-f', 'F', { freeplay: true, rivals: 3, seed: 13 })],
];
for (const [label, fresh] of games) {
  const a = play(fresh(), 40);
  const b = play(fresh(), 40);
  check(`${label}: forty weeks are played`, a.week >= 20, `week ${a.week}`);
  check(`${label}: the same seed gives the same game, byte for byte`, json(a) === json(b));
  check(`${label}: the dice moved`, a.rngSeed !== fresh().rngSeed);

  // Saved to JSON at week 15 and resumed: the rest is the same.
  let saved = '';
  const straight = play(fresh(), 30, (s, w) => { if (w === 14) saved = json(s); return s; });
  const resumed = play(JSON.parse(saved) as GameState, 15);
  check(`${label}: a save resumed mid-game carries on identically`, json(resumed) === json(straight),
    `week ${resumed.week} vs ${straight.week}`);

  const other = play({ ...fresh(), rngSeed: 999 }, 40);
  check(`${label}: another seed gives another game`, json(other) !== json(a));
}

// ---------------------------------------------------------------------------
console.log('\n3. The seed and the ids');
// ---------------------------------------------------------------------------
{
  const s0 = { ...createInitialState('seed-x', 'X', { skipPrologue: true, seed: 5 }), pendingEvents: [] };
  const quiet = processAction(s0, { type: 'DISMISS_COUNSEL' });
  check('an action that rolls nothing leaves the seed alone', quiet.rngSeed === s0.rngSeed);
  const week = processAction(s0, { type: 'ADVANCE_WEEK' });
  check('a week moves the seed on', week.rngSeed !== s0.rngSeed);
  check('the same state and action give the same week', json(processAction(s0, { type: 'ADVANCE_WEEK' })) === json(week));
  check('processing does not change the state it was given', s0.rngSeed === 5 && s0.week === 0);

  let l = processAction(s0, { type: 'WRITE_LOAN', kind: 'merchant', florins: 5, termWeeks: 8 });
  l = processAction(l, { type: 'WRITE_LOAN', kind: 'merchant', florins: 5, termWeeks: 8 });
  const ids = (l.obligations ?? []).map(o => o.id);
  check('two loans get two ids', ids.length >= 2 && new Set(ids).size === ids.length, ids.join(','));
  const stream = openStream(1);
  const many = new Set(Array.from({ length: 5000 }, () => randomId(stream.rand, 'x')));
  check('5,000 ids drawn from one stream are all different', many.size === 5000);
}

// ---------------------------------------------------------------------------
console.log('\n4. A save from before the seed');
// ---------------------------------------------------------------------------
{
  const { rngSeed: _dropped, ...old } = createInitialState('old-save', 'Old', { skipPrologue: true });
  const legacy = old as GameState;
  check('the old save has no seed', legacy.rngSeed === undefined);
  const a = play(legacy, 20);
  const b = play(JSON.parse(JSON.stringify(legacy)) as GameState, 20);
  check('it still plays', a.week >= 10, `week ${a.week}`);
  check('and takes a seed from its first roll', typeof a.rngSeed === 'number');
  check('and replays exactly, taking its dice from its id', json(a) === json(b));
  check('a new game takes its seed from its id by default',
    createInitialState('same-id', 'A').rngSeed === createInitialState('same-id', 'B').rngSeed
      && createInitialState('same-id', 'A').rngSeed !== createInitialState('other-id', 'A').rngSeed);
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
