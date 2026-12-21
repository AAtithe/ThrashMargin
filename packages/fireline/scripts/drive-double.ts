/**
 * Spies: the double agent (fireline-spies-design.md §12). Its sections run inside scripts/drive.ts.
 *
 * An enemy Spy who falls within reach of a working Intelligence Centre is taken by its garrison and talks:
 * his team's listening posts in the captor's base are found, and his commander's next attack wave is shown
 * to the captor (its gathering point, then its members) until it is spent or DEBRIEF_TICKS pass.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { buildingCentre } from '../src/sim/grid';
import { BUILDINGS, DEBRIEF_TICKS, INTEL_SWEEP_RADIUS, type BuildingKind, type Owner, type SkirmishSetup } from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, migrateState, visibility } from '../src/sim/state';
import type { Building, GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);
const SETUP: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', credits: 20000, strategicBuildings: true, heroes: true };

function tick(s: GameState, n: number): GameState {
  let x = s;
  for (let left = n; left > 0 && x.winner === null; left -= 100) x = processAction(x, { type: 'tick', n: Math.min(100, left) });
  return x;
}

/** Every computer side does nothing, so the commander's memory stays as the scene sets it. */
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
 * Side 0's base with a Generator and an Intelligence Centre, side 1 with a Barracks whose rally point (where
 * its waves gather) is out of side 0's sight, and side 1's next wave due in two minutes. No units.
 */
function scene(seed = 'double') {
  const s = createInitialState(seed, seed, { seed, createdAt: 0, setup: SETUP });
  s.units = [];
  const put = (owner: Owner, kind: BuildingKind, x: number, y: number): Building => {
    for (let yy = y - 1; yy <= y + BUILDINGS[kind].h; yy++) for (let xx = x - 1; xx <= x + BUILDINGS[kind].w; xx++) if (xx >= 0 && yy >= 0 && xx < s.mapW && yy < s.mapH) s.ore[yy * s.mapW + xx] = 0;
    return addBuilding(s, owner, kind, x, y, -100);
  };
  const hq0 = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const hq1 = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const dir = hq0.x < s.mapW / 2 ? 1 : -1;
  put(0, 'power', hq0.x - dir * 8, hq0.y - 8);
  const ic = put(0, 'intelcentre', hq0.x + dir * 6, hq0.y + 4);
  const ours = put(0, 'barracks', hq0.x - dir * 6, hq0.y + 8);
  const theirs = put(1, 'barracks', hq1.x - dir * 6, hq1.y + 6);
  theirs.rally = { x: hq1.x - dir * 14 + 0.5, y: hq1.y + 0.5 };
  const m = s.ai[1];
  m.wave = 0;
  m.wavePhase = 0;
  m.waveIds = [];
  m.nextAttack = s.tick + 1200;
  return { s, ic, ours, theirs, hq1, dir };
}

const tileOf = (s: GameState, x: number, y: number): number => Math.floor(y) * s.mapW + Math.floor(x);

/** An enemy Spy by our Intelligence Centre, shot by our rifleman: taken, and he talks. */
function takenTests(ok: Ok): void {
  const { s, ic, ours, theirs } = scene();
  const c = buildingCentre(ic);
  const g = theirs.rally!;
  ok(visibility(s, 0)[tileOf(s, g.x, g.y)] === 0, 'their gathering point is out of our sight');
  // His team's listening post in our Barracks, out of the Centre's reach so it has not been found.
  ours.bug = 1;
  const bc = buildingCentre(ours);
  ok(Math.hypot(bc.x - c.x, bc.y - c.y) > INTEL_SWEEP_RADIUS, 'the bugged Barracks is out of the Centre\'s reach');
  const spy = addUnit(s, 1, 'spy', c.x + 4, c.y);
  const guard = addUnit(s, 0, 'rifleman', c.x + 6, c.y + 1);
  ok(guard.stance !== 'hold', 'a rifleman on guard');
  const before = tick(s, 1);
  ok(before.buildings.find(b => b.id === ours.id)!.bug === 1, 'the listening post is there while he lives');
  let t = before;
  for (let n = 0; n < 60 && t.units.some(u => u.id === spy.id); n++) t = tick(t, 10);
  ok(!t.units.some(u => u.id === spy.id), `our rifleman killed the unmasked Spy (${t.tick - s.tick} ticks)`);
  ok(t.log.some(l => /enemy Spy was taken at our Intelligence Centre and talked: he gave up a listening post/.test(l.text)), 'we are told he talked and gave up the listening post');
  ok(t.buildings.find(b => b.id === ours.id)!.bug === undefined, 'and it is gone');
  ok(t.log.some(l => /next attack wave: it gathers at the marked point, due in about 2 min/.test(l.text)), 'and when their next wave is due');
  ok(json(t.debriefs) === json([[0, 1, 1, t.debriefs?.[0]?.[3]]]) && t.debriefs![0][3] > t.tick && t.debriefs![0][3] <= t.tick + DEBRIEF_TICKS, 'the debrief is recorded: by us, of side 1, their next wave');
  ok(t.effects.some(e => e.kind === 'recon' && e.x === g.x && e.y === g.y), 'the gathering point is marked');
  ok(visibility(t, 0)[tileOf(t, g.x, g.y)] === 1, 'and we see it');
  const plain = copy(t);
  delete plain.debriefs;
  ok(json(Array.from(visibility(t, 1))) === json(Array.from(visibility(plain, 1))), 'their own sight is untouched');
  ok(visibility(plain, 0)[tileOf(t, g.x, g.y)] === 0, 'the debrief is what shows it');

  // The wave forms: we see its members wherever they are, and the gathering point while it gathers.
  const w = copy(t);
  const far = { x: g.x, y: g.y + 12 };
  const tank = addUnit(w, 1, 'tank', far.x, far.y);
  w.ai[1].wave = 1;
  w.ai[1].wavePhase = 1;
  w.ai[1].waveIds = [tank.id];
  ok(visibility(w, 0)[tileOf(w, far.x, far.y)] === 1 && visibility(w, 0)[tileOf(w, g.x, g.y)] === 1, 'gathering: we see the wave and the point');
  const other = addUnit(w, 1, 'tank', far.x + 6, far.y);
  ok(visibility(w, 0)[tileOf(w, other.x, other.y)] === 0, 'but not a tank outside the wave');
  w.ai[1].wavePhase = 2;
  ok(visibility(w, 0)[tileOf(w, far.x, far.y)] === 1 && visibility(w, 0)[tileOf(w, g.x, g.y)] === 0, 'on the march: the wave, no longer the point');
  // Spent: the wave is over, the debrief goes.
  w.ai[1].wavePhase = 0;
  w.ai[1].waveIds = [];
  const spent = tick(w, 1);
  ok(spent.debriefs === undefined, 'once that wave is spent the debrief goes');
  ok(visibility(spent, 0)[tileOf(spent, g.x, g.y)] === 0, 'and the point is dark again');
  // The next wave after it is not his to give.
  const next = copy(t);
  next.ai[1].wave = 2;
  ok(tick(next, 1).debriefs === undefined, 'a later wave is not shown');
  // Time up.
  ok(tick(t, DEBRIEF_TICKS).debriefs === undefined, `it lasts at most ${DEBRIEF_TICKS / 600} minutes`);
  ok(tick(t, DEBRIEF_TICKS - 100).debriefs !== undefined, 'and stands until then');

  // Saves and replay.
  const back = migrateState(copy(t))!;
  ok(json(back.debriefs) === json(t.debriefs), 'the debrief survives a save');
  ok(json(tick(back, 200)) === json(tick(t, 200)), 'and plays on the same');
  const junk = copy(t) as unknown as { debriefs: unknown };
  junk.debriefs = [[0, 1, 1.5, 9], [0, 0, 1, 9], [7, 1, 1, 9], 'x'];
  ok(migrateState(junk)!.debriefs === undefined, 'unsound debriefs are dropped');
  const again = copy(before);
  let r = again;
  for (let n = 0; n < 60 && r.units.some(u => u.id === spy.id); n++) r = tick(r, 10);
  ok(json(r) === json(t), 'replays byte-identically');
}

/** Where no Intelligence Centre reaches, or the wave is not near, or the Spy is ours. */
function otherTests(ok: Ok): void {
  // Out of reach: an ordinary death.
  {
    const { s, ic } = scene('double-far');
    const c = buildingCentre(ic);
    const spy = addUnit(s, 1, 'spy', c.x + INTEL_SWEEP_RADIUS + 6, c.y);
    spy.hp = 0;
    const t = tick(s, 1);
    ok(!t.units.some(u => u.id === spy.id) && t.debriefs === undefined && !t.log.some(l => /talked/.test(l.text)), 'a Spy falling out of the Centre\'s reach says nothing');
  }
  // Short of power: the Centre is dark and takes nobody.
  {
    const { s, ic } = scene('double-dark');
    for (let i = 0; i < 3; i++) addBuilding(s, 0, 'strikecommand', 2 + i * 4, 2, -100);
    const c = buildingCentre(ic);
    addUnit(s, 1, 'spy', c.x + 3, c.y).hp = 0;
    ok(tick(s, 1).debriefs === undefined, 'a Centre short of power takes nobody');
  }
  // No attack planned.
  {
    const { s, ic } = scene('double-none');
    s.ai[1].nextAttack = s.tick + 100000;
    const c = buildingCentre(ic);
    addUnit(s, 1, 'spy', c.x + 3, c.y).hp = 0;
    const t = tick(s, 1);
    ok(t.debriefs === undefined && t.log.some(l => /plan no attack for now/.test(l.text)), 'with no attack planned he says so, and there is nothing to show');
  }
  // A wave already out: shown at once.
  {
    const { s, ic, theirs } = scene('double-out');
    const g = theirs.rally!;
    const tank = addUnit(s, 1, 'tank', g.x, g.y + 12);
    Object.assign(s.ai[1], { wave: 3, wavePhase: 2, waveIds: [tank.id] });
    const c = buildingCentre(ic);
    addUnit(s, 1, 'spy', c.x + 3, c.y).hp = 0;
    const t = tick(s, 1);
    ok(json(t.debriefs?.map(d => d.slice(0, 3))) === json([[0, 1, 3]]), 'the wave out now is the one named');
    ok(t.log.some(l => /their attack wave of 1: it is marked/.test(l.text)), 'and we are told');
    ok(visibility(t, 0)[tileOf(t, tank.x, tank.y)] === 1, 'and we see it');
  }
  // Our Spy taken at their Centre: our listening post there is lost, and the player is told.
  {
    const { s, theirs, hq1, dir } = scene('double-ours');
    const ic = addBuilding(s, 1, 'intelcentre', hq1.x - dir * 6, hq1.y - 6, -100);
    addBuilding(s, 1, 'power', hq1.x - dir * 10, hq1.y - 10, -100);
    addBuilding(s, 1, 'power', hq1.x - dir * 10, hq1.y + 12, -100);
    theirs.bug = 0;
    const c = buildingCentre(ic);
    const spy = addUnit(s, 0, 'spy', c.x + 2, c.y);
    spy.hero = { level: 1, xp: 0, abilityCd: 0 };
    spy.hp = 0;
    const t = tick(s, 1);
    ok(t.log.some(l => /Our Spy was taken alive at an enemy Intelligence Centre and has talked/.test(l.text)), 'our Spy taken: we are told');
    ok(t.buildings.find(b => b.id === theirs.id)!.bug === undefined, 'and our listening post in their base is lost');
    ok(t.debriefs === undefined, 'the player has no waves to give up');
  }
  // No Spies, no Intelligence Centre: the field never appears.
  {
    const s = createInitialState('double-plain', 'double-plain', { seed: 'double-plain', createdAt: 0, setup: { map: 'plains' } });
    const t = tick(s, 3000);
    ok(t.debriefs === undefined && !('debriefs' in t), 'a battle without Spies never carries the field');
  }
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Spies: the double agent', quiet(takenTests)],
  ['Spies: the double agent, other cases', quiet(otherTests)],
];
