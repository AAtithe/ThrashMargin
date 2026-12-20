/**
 * Mahjong's harness: `npm run drive --workspace=packages/mahjong` (in `npm run check`).
 *
 *   - scoring: known hands score exactly what the table says
 *   - hand reading: complete hands, shanten and waits on fixed examples
 *   - whole games played by four computer players over many seeds, every difficulty, length and
 *     faan minimum, with invariants after every action: every tile accounted for, hand sizes,
 *     points conserved, phases consistent
 *   - every illegal action returns the same state object
 *   - byte-identical replay, and a JSON round trip mid-game
 *   - presets state every setting
 *   - a purity scan of src/sim for clocks and Math.random
 *
 *   -- --seeds N   play N seeds per configuration (default 12)
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseAction } from '../src/sim/ai';
import { adviceFor } from '../src/sim/coach';
import { decompositions, groupHand, isWinningShape, shanten, waitingKinds } from '../src/sim/hand';
import { FAAN_TABLE, payments, scoreHand, type MeldShape } from '../src/sim/scoring';
import {
  DEFAULT_SETTINGS,
  PRESETS,
  START_POINTS,
  createInitialState,
  processAction,
  waitingOn,
  type GameAction,
  type GameState,
  type Settings,
} from '../src/sim/state';
import { countKinds, kindOf, type Kind } from '../src/sim/tiles';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let passed = 0;
let failed = 0;
const failures: string[] = [];
function ok(cond: unknown, what: string) {
  if (cond) passed++;
  else {
    failed++;
    if (failures.length < 40) failures.push(what);
  }
}
const args = process.argv.slice(2);
const seedArg = args.indexOf('--seeds');
const SEEDS = seedArg >= 0 ? Number(args[seedArg + 1]) : 12;

// ---- Hand notation for tests: "123m 456p 789s EEE RR" -----------------------------------------
function kinds(spec: string): Kind[] {
  const out: Kind[] = [];
  for (const part of spec.split(/\s+/).filter(Boolean)) {
    const suit = part[part.length - 1];
    const base = { m: 0, p: 9, s: 18 }[suit as 'm' | 'p' | 's'];
    if (base !== undefined) {
      for (const ch of part.slice(0, -1)) out.push(base + Number(ch) - 1);
    } else {
      for (const ch of part) out.push({ E: 27, S: 28, W: 29, N: 30, R: 31, G: 32, H: 33 }[ch as 'E']!);
    }
  }
  return out;
}
function counts(spec: string): number[] {
  const c = new Array(34).fill(0);
  for (const k of kinds(spec)) c[k]++;
  return c;
}
function score(spec: string, opts: Partial<{ melds: MeldShape[]; seat: number; round: number; self: boolean; bonus: Kind[]; flowers: boolean }> = {}) {
  return scoreHand({
    counts: counts(spec),
    melds: opts.melds ?? [],
    bonus: opts.bonus ?? [],
    seatWind: opts.seat ?? 1,
    roundWind: opts.round ?? 0,
    selfDrawn: opts.self ?? false,
    lastTile: false,
    kongReplacement: false,
    flowersInPlay: opts.flowers ?? false,
  });
}
const names = (r: ReturnType<typeof score>) => (r ? r.items.map(i => i.name).sort().join(',') : 'none');

function section(title: string) {
  console.log(`  ${title}`);
}

console.log('Mahjong harness');

// ---- Hand reading ----------------------------------------------------------------------------
section('hand reading');
ok(isWinningShape(counts('123m 456m 789m 123p 55s'), 0), 'standard complete hand');
ok(!isWinningShape(counts('123m 456m 789m 124p 55s'), 0), 'broken hand is not complete');
ok(isWinningShape(counts('11m 22m 33p 44p 55s 66s EE'), 0), 'seven pairs complete');
ok(isWinningShape(counts('19m 19p 19s ESWNRGH H'), 0), 'thirteen orphans complete');
ok(!isWinningShape(counts('11m 22m 33p 44p 55s 66s EE'), 1), 'seven pairs only with nothing declared');
ok(isWinningShape(counts('123m 456m 55s'), 2), 'complete with two declared sets');
ok(decompositions(counts('111m 222m 333m 456p 99s'), 4).length === 2, 'two readings of 111222333 (pungs or chows)');
ok(shanten(counts('123m 456m 789m 123p 5s'), 0) === 0, 'ready hand has shanten 0');
ok(shanten(counts('123m 456m 789m 123p 55s'), 0) === -1, 'complete hand has shanten -1');
ok(shanten(counts('13579m 13579p 147s'), 0) >= 3, 'a scattered hand is far from ready');
ok(JSON.stringify(waitingKinds(counts('123m 456m 789m 23p 55s'), 0)) === JSON.stringify(kinds('14p')), 'two-sided wait on 1 and 4 Dots');
ok(JSON.stringify(waitingKinds(counts('123m 456m 789m 11p 55s'), 0)) === JSON.stringify(kinds('1p 5s')), 'pair wait on either pair');
ok(JSON.stringify(waitingKinds(counts('1112345678999m'), 0)) === JSON.stringify(kinds('123456789m')), 'nine gates waits on all nine');
ok(waitingKinds(counts('123m 456m 789m 1111p'), 0).every(k => k !== 9), 'no wait on a kind already held four times');
{
  const g = groupHand(counts('123m 45p 99s E R 77m'), 0);
  ok(g.some(x => x.role === 'set'), 'grouping finds the set');
  ok(g.some(x => x.role === 'partial' || x.role === 'pair'), 'grouping finds a partial or pair');
  ok(g.reduce((n, x) => n + x.kinds.length, 0) === 11, 'grouping keeps every tile');
}

// ---- Scoring ---------------------------------------------------------------------------------
section('scoring');
{
  const r = score('123m 456m 789p 234s 55s');
  ok(r?.faan === 2 && names(r) === 'All Chows,Concealed hand', `all chows concealed on a discard = 2 (got ${names(r)})`);
  const t = score('123m 456m 789p 234s 55s', { self: true });
  ok(t?.faan === 3, 'self-drawn adds one');
  const pungs = score('111m 999p RRR EEE 55s', { seat: 1, round: 0 });
  ok(pungs !== null && names(pungs).includes('All Pungs') && names(pungs).includes('Dragon pung') && names(pungs).includes('Round wind'), `all pungs with dragon and round wind (got ${names(pungs)})`);
  ok(pungs?.faan === 1 + 3 + 1 + 1, `faan adds up (got ${pungs?.faan})`);
  const pure = score('123m 456m 789m 111m 99m');
  ok(pure !== null && names(pure).includes('Pure One Suit') && pure.faan >= 8, 'pure one suit');
  const mixed = score('123p 456p 789p EEE 55p', { seat: 1, round: 2 });
  ok(mixed !== null && names(mixed).includes('Mixed One Suit') && !names(mixed).includes('Seat wind'), 'mixed one suit; East is not South\'s seat wind');
  const seven = score('11m 22m 33p 44p 55s 66s EE');
  ok(seven?.shape === 'sevenPairs' && seven.faan === 4, `seven pairs = 4 (got ${seven?.faan})`);
  const orphans = score('19m 19p 19s ESWNRGH H');
  ok(orphans?.limit === true && orphans.faan === 13, 'thirteen orphans is the limit');
  const big = score('RRR GGG HHH 123m 55p');
  ok(big !== null && names(big).includes('Big Three Dragons') && big.faan === 1 + 3 + 5 + 0 + 0, `big three dragons (got ${big?.faan}: ${names(big)})`);
  const little = score('RRR GGG HH 123m 456p');
  ok(little !== null && names(little).includes('Little Three Dragons'), 'little three dragons');
  const open = score('456m 55s', { melds: [{ type: 'chow', kind: 0, concealed: false }, { type: 'pung', kind: 31, concealed: false }, { type: 'chow', kind: 9, concealed: false }] });
  ok(open !== null && !names(open).includes('Concealed hand') && names(open).includes('Dragon pung'), 'an open hand is not concealed');
  const ck = score('456m 123p 789s 55s', { melds: [{ type: 'kong', kind: 27, concealed: true }], seat: 0 });
  ok(ck !== null && names(ck).includes('Concealed hand') && names(ck).includes('Seat wind'), 'a concealed kong keeps the hand concealed');
  const chicken = score('123m 456m 789p 234s 55s', { melds: [] , flowers: true, bonus: [35] , seat: 0});
  ok(chicken !== null && !names(chicken).includes('Own flower'), 'flower 2 is not East\'s');
  const own = score('123m 456m 789p 234s 55s', { flowers: true, bonus: [34], seat: 0 });
  ok(own !== null && names(own).includes('Own flower'), 'flower 1 is East\'s');
  const none = score('123m 456m 789p 234s 55s', { flowers: true, bonus: [] });
  ok(none !== null && names(none).includes('No bonus tiles'), 'no bonus tiles scores when flowers are in play');
  ok(score('123m 456m 789p 234s 56s') === null, 'an incomplete hand does not score');
  // Every awarded name is in the table the Learn page shows.
  const tableNames = new Set(FAAN_TABLE.map(r => r.name));
  for (const r of [t, pungs, pure, mixed, seven, orphans, big, little, open, ck, own, none]) {
    for (const i of r?.items ?? []) ok(tableNames.has(i.name), `"${i.name}" is in FAAN_TABLE`);
  }
  for (const f of [0, 3, 13]) {
    for (const from of [null, 2]) {
      const p = payments(f, 1, from);
      ok(p.reduce((a, b) => a + b, 0) === 0, 'payments sum to zero');
      ok(p[1] > 0 && p.filter(x => x < 0).length === 3, 'winner gains, three pay');
    }
  }
  ok(payments(3, 1, 2)[2] === 2 * payments(3, 1, 2)[0], 'discarder pays double the others');
}

// ---- Presets ---------------------------------------------------------------------------------
section('presets');
for (const [key, p] of Object.entries(PRESETS)) {
  for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    ok(k in p.settings, `preset ${key} states ${k}`);
  }
}

// ---- Purity ----------------------------------------------------------------------------------
section('purity');
const simDir = path.join(HERE, '../src/sim');
for (const f of readdirSync(simDir)) {
  const src = readFileSync(path.join(simDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(src), `src/sim/${f} reads no clock or Math.random`);
}

// ---- Whole games -----------------------------------------------------------------------------
function tileTotal(s: GameState): number {
  let n = s.wall.length;
  for (const p of s.players) n += p.hand.length + p.bonus.length + p.discards.length + p.melds.reduce((a, m) => a + m.tiles.length, 0);
  return n;
}

function checkInvariants(s: GameState, where: string) {
  const want = s.settings.flowers ? 144 : 136;
  if (s.phase === 'gameOver') return;
  ok(tileTotal(s) === want, `${where}: every tile accounted for (${tileTotal(s)} of ${want})`);
  const ids = new Set<number>([...s.wall, ...s.players.flatMap(p => [...p.hand, ...p.bonus, ...p.discards, ...p.melds.flatMap(m => m.tiles)])]);
  ok(ids.size === want, `${where}: no tile in two places`);
  ok(s.players.reduce((a, p) => a + p.score, 0) === 4 * START_POINTS, `${where}: points conserved`);
  for (let i = 0; i < 4; i++) {
    const p = s.players[i];
    const base = 13 - 3 * p.melds.length;
    const mid = s.phase === 'discard' && s.turn === i;
    if (s.phase === 'handEnd' && s.result?.winner === i) continue;
    ok(p.hand.length === (mid ? base + 1 : base), `${where}: seat ${i} holds ${p.hand.length}, expected ${mid ? base + 1 : base}`);
    ok(p.bonus.every(t => kindOf(t) >= 34), `${where}: only bonus tiles set aside`);
    ok(p.hand.every(t => kindOf(t) < 34), `${where}: no bonus tile in a hand`);
  }
  if (s.phase === 'claim') {
    ok(s.lastDiscard !== null, `${where}: a claim needs a discard`);
    ok(s.claims[s.lastDiscard!.seat]?.type === 'pass', `${where}: the discarder cannot claim`);
  }
}

function illegal(s: GameState, where: string) {
  const wrongSeat = (s.turn + 1) % 4;
  const tries: GameAction[] = [
    { type: 'DISCARD', seat: wrongSeat, tile: s.players[wrongSeat].hand[0] ?? 0 },
    { type: 'DISCARD', seat: s.turn, tile: 9999 },
    { type: 'TSUMO', seat: wrongSeat },
    { type: 'KONG', seat: s.turn, kind: 40 },
    { type: 'CLAIM', seat: s.turn, claim: { type: 'chow', kind: 33 } },
  ];
  if (s.phase !== 'handEnd') tries.push({ type: 'NEXT_HAND' });
  for (const a of tries) ok(processAction(s, a) === s, `${where}: illegal ${a.type} returns the same object`);
}

interface GameStats { hands: number; wins: number; draws: number; selfDrawn: number; actions: number; maxFaan: number; seatWins: number[] }

function playGame(seed: string, settings: Settings, opts: { check: boolean; illegalEvery?: number; recordActions?: GameAction[] }): { state: GameState; stats: GameStats } {
  let s = createInitialState(`game-${seed}`, 'Harness', { settings, seed, createdAt: 0 });
  const stats: GameStats = { hands: 0, wins: 0, draws: 0, selfDrawn: 0, actions: 0, maxFaan: 0, seatWins: [0, 0, 0, 0] };
  let guard = 0;
  while (s.phase !== 'gameOver' && guard++ < 40000) {
    if (opts.check) checkInvariants(s, `${seed} hand ${s.handNo} action ${s.actions}`);
    if (opts.illegalEvery && s.actions % opts.illegalEvery === 0) illegal(s, `${seed}#${s.actions}`);
    let action: GameAction | null = null;
    if (s.phase === 'handEnd') {
      stats.hands++;
      const r = s.result!;
      if (r.outcome === 'win') {
        stats.wins++;
        stats.seatWins[r.winner!]++;
        if (r.from === null) stats.selfDrawn++;
        stats.maxFaan = Math.max(stats.maxFaan, r.score!.faan);
        ok(r.score!.faan >= settings.minFaan, `${seed}: a win meets the faan minimum`);
        const c = countKinds(r.hand);
        ok(isWinningShape(c, s.players[r.winner!].melds.length), `${seed}: the winning hand is complete`);
      } else stats.draws++;
      action = { type: 'NEXT_HAND' };
    } else {
      const seats = waitingOn(s);
      ok(seats.length > 0, `${seed}: the game is waiting on someone`);
      const adv = adviceFor(s, 0);
      ok(adv !== null, `${seed}: the coach always has something to say`);
      action = chooseAction(s, seats[0]);
    }
    ok(action !== null, `${seed}: the computer always has a move`);
    if (!action) break;
    opts.recordActions?.push(action);
    const next = processAction(s, action);
    ok(next !== s, `${seed}: the computer's ${action.type} is legal`);
    if (next === s) break;
    s = next;
    stats.actions++;
  }
  ok(s.phase === 'gameOver', `${seed}: the game ends`);
  return { state: s, stats };
}

section('whole games');
const CONFIGS: Settings[] = [
  { difficulty: 'easy', length: 'quick', minFaan: 0, flowers: true },
  { difficulty: 'normal', length: 'east', minFaan: 0, flowers: true },
  { difficulty: 'hard', length: 'east', minFaan: 3, flowers: true },
  { difficulty: 'normal', length: 'quick', minFaan: 1, flowers: false },
  { difficulty: 'hard', length: 'south', minFaan: 0, flowers: false },
];
const t0 = Date.now();
for (const cfg of CONFIGS) {
  const tot: GameStats = { hands: 0, wins: 0, draws: 0, selfDrawn: 0, actions: 0, maxFaan: 0, seatWins: [0, 0, 0, 0] };
  for (let i = 0; i < SEEDS; i++) {
    const { stats } = playGame(`s${i}`, cfg, { check: true, illegalEvery: 17 });
    tot.hands += stats.hands; tot.wins += stats.wins; tot.draws += stats.draws; tot.selfDrawn += stats.selfDrawn;
    tot.actions += stats.actions; tot.maxFaan = Math.max(tot.maxFaan, stats.maxFaan);
    stats.seatWins.forEach((w, j) => (tot.seatWins[j] += w));
  }
  ok(tot.wins > tot.hands * (cfg.minFaan === 3 ? 0.2 : 0.4), `${cfg.difficulty}/${cfg.minFaan}: most hands are won (${tot.wins} of ${tot.hands})`);
  console.log(
    `    ${cfg.difficulty.padEnd(6)} ${cfg.length.padEnd(5)} min ${cfg.minFaan} flowers ${cfg.flowers ? 'on ' : 'off'}: ` +
      `${tot.hands} hands, ${tot.wins} won (${tot.selfDrawn} self-drawn), ${tot.draws} drawn, best ${tot.maxFaan} faan, wins by seat ${tot.seatWins.join('/')}`,
  );
}

section('replay and round trip');
for (const seed of ['alpha', 'beta', 'gamma']) {
  const actions: GameAction[] = [];
  const a = playGame(seed, DEFAULT_SETTINGS, { check: false, recordActions: actions });
  let s = createInitialState(`game-${seed}`, 'Harness', { settings: DEFAULT_SETTINGS, seed, createdAt: 0 });
  for (const act of actions) s = processAction(s, act);
  ok(JSON.stringify(s) === JSON.stringify(a.state), `${seed}: replaying the actions reproduces the game byte for byte`);
  // Mid-game JSON round trip: continue from a parsed copy and reach the same end.
  let mid = createInitialState(`game-${seed}`, 'Harness', { settings: DEFAULT_SETTINGS, seed, createdAt: 0 });
  const half = Math.floor(actions.length / 2);
  for (let i = 0; i < half; i++) mid = processAction(mid, actions[i]);
  let copy = JSON.parse(JSON.stringify(mid)) as GameState;
  for (let i = half; i < actions.length; i++) copy = processAction(copy, actions[i]);
  ok(JSON.stringify(copy) === JSON.stringify(a.state), `${seed}: a mid-game JSON round trip changes nothing`);
  ok(JSON.stringify(a.state).length < 64 * 1024, `${seed}: the save is small (${JSON.stringify(a.state).length} bytes)`);
}

console.log(`  ${((Date.now() - t0) / 1000).toFixed(1)}s for the games`);
if (failed) {
  console.log(`\nFAILED: ${failed} of ${passed + failed} assertions`);
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
}
console.log(`\nAll ${passed} assertions passed`);
