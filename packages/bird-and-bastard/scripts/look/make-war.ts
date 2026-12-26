/**
 * Makes the saves the screens and pictures of war are looked at with, by real play and real orders only:
 *   npx tsx scripts/look/make-war.ts [name ...]
 * alarm, fight, burn, siege, raid, peace: scripts/look/war_<name>.json.gz, packed as a game saves itself.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { packState } from '../../src/sim/pack';
import { createInitialState } from '../../src/sim/state';
import { homesIn } from '../../src/sim/growth';
import { processAction, refusal } from '../../src/sim/orders';
import { distance } from '../../src/sim/lattice';
import { mapFor } from '../../src/sim/maps';
import { PRESETS, YEAR, seasonOf } from '../../src/sim/rules';
import { alarms, count, isTower, nodeOf } from '../../src/sim/war';
import type { Difficulty, GameAction, GameState } from '../../src/sim/types';
import { muster, playWar, warTurnOf, type Way } from '../warplay';

const fresh = (seed: string, difficulty: Difficulty) => createInitialState('war', 'Austhwaite', { seed, setup: { ...PRESETS.houses.setup, difficulty }, createdAt: 1 });
const steps = (s: GameState, a: Omit<Extract<GameAction, { type: 'ADVANCE' }>, 'type'>) => processAction(s, { type: 'ADVANCE', ...a });
const built = (s: GameState, ...kinds: string[]) => kinds.every(k => s.buildings.some(b => b.kind === k && b.up));

interface Scene { way: Way; difficulty: Difficulty; from: number; years: number; stop: (s: GameState) => boolean; before?: (s: GameState) => GameState }
const SCENES: Record<string, Scene> = {
  // Raiders in sight and some way off, and a levy standing at home.
  alarm: { way: 'ready', difficulty: 'hard', from: 6, years: 24, before: standing, stop: s => count(s.guard!.men) >= 6 && !s.guard!.shut && alarms(s).some(a => a.band.against === 0 && a.band.stage === 'out' && a.ticks > 100) },
  fight: { way: 'ready', difficulty: 'hard', from: 6, years: 24, before: standing, stop: s => s.war!.fights.some(f => f.sideB === 0 && !f.b && f.round >= 3 && f.fellA + f.fellB > 1 && distance(mapFor(s.seed, 'houses'), f.node, s.buildings[0].node) <= 14) },
  // One building burnt already, and the next lot at the byre.
  burn: { way: 'careless', difficulty: 'hard', from: 8, years: 34, stop: s => s.buildings.some(b => !b.up && b.masonAt > 0) && s.war!.bands.some(b => b.against === 0 && b.beasts > 2 && b.stage === 'home' && b.i < 6), before: provoke },
  siege: { way: 'raider', difficulty: 'hard', from: 8, years: 40, before: provoke, stop: s => seasonOf(s.tick) === 3 && s.war!.sieges.some(x => x.against === 0 && s.tick - x.since > 150) },
  raid: { way: 'raider', difficulty: 'fair', from: 6, years: 24, stop: s => homesIn(s) >= 20 && s.war!.bands.some(b => b.side === 0 && b.stage === 'work' && b.aim === 'lift') },
  peace: { way: 'raider', difficulty: 'fair', from: 9, years: 30, stop: s => built(s, 'pele', 'watch', 'butts') && s.war!.feuds.some(f => f.heat > 15 && !f.truce) && !s.war!.bands.length && !count(s.guard!.men) && homesIn(s) >= 25 },
};
/** Ready to stand rather than hide, so that there is a levy to see. */
function standing(s: GameState): GameState { return processAction(s, { type: 'POSTURE', posture: 'stand' }); }
/** Rides against the nearest layman to burn whatever will burn, as often as it can: the way to be burnt and besieged oneself. */
function provoke(s: GameState): GameState {
  if (s.tick % 600 !== 0 || s.war!.bands.length || (s.war!.feuds[0]?.heat ?? 0) > 90) return s;
  for (const house of [1, 2]) for (const b of s.realm!.houses[house - 1].dale.buildings) {
    const men = count(s.guard!.men) ? s.guard!.men : muster(s, 10);
    const t = count(s.guard!.men) ? s : processAction(s, { type: 'LEVY', men, manors: null });
    const a: GameAction = { type: 'RAID', house, target: b.id, men, aim: 'burn' };
    if (refusal(t, a) === null) return processAction(t, a);
  }
  return s;
}

const args = process.argv.slice(2);
for (const [name, x] of Object.entries(SCENES).filter(([n]) => !args.length || args.includes(n))) {
  let found: GameState | null = null;
  let where = '';
  for (let i = 0; i < 60 && !found; i++) {
    const memo = {};
    let s = playWar(fresh(`w${i}`, x.difficulty), x.from * YEAR, x.way, memo);
    while (s.status === 'active' && s.tick < x.years * YEAR && !found) {
      if (s.tier > 0 && x.before) s = x.before(s);
      if (s.tick % 100 === 0) s = warTurnOf(s, x.way, memo);
      s = s.war!.bands.length || s.war!.sieges.length ? steps(s, { ticks: 10 }) : playWar(s, s.tick + 100, x.way, memo);
      if (s.war && s.status === 'active' && x.stop(s)) { found = s; where = `w${i}`; }
    }
  }
  if (!found) { console.log(`${name}: nothing like it in 60 valleys`); continue; }
  const text = gzipSync(JSON.stringify(packState(found)), { level: 9 });
  writeFileSync(path.join(__dirname, `war_${name}.json.gz`), text);
  console.log(`${name}: ${where} at ${(1345 + found.tick / YEAR).toFixed(2)}, ${homesIn(found)} households, towers ${found.buildings.filter(isTower).length}, ${found.war!.bands.map(b => `${b.side}>${b.against} ${b.aim} ${b.stage} ${count(b.men)} at ${nodeOf(b)}`).join('; ') || 'nobody abroad'}; ${(text.length / 1024).toFixed(0)} KB`);
}
