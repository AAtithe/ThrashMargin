/**
 * The era tree (2026-11-29; setup.eras, src/sim/eras.ts, src/sim/aiEras.ts): the harness sections.
 * Imported by drive.ts, so its assertions count in the main totals. Run alone: npx tsx scripts/drive-eras.ts
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { processAction } from '../src/sim/actions';
import { CHARACTER_PATHS, eraNext, pathFor } from '../src/sim/aiEras';
import { canAdvance, eraCostMul, eraMul, eraOf, eraOfUpgrade, eraTechsDone, erasOn } from '../src/sim/eras';
import { structureMaxHp } from '../src/sim/fortify';
import {
  doPath,
  doResearch,
  incomeMulOf,
  migratePaths,
  pathProblem,
  researchCostOf,
  researchProblem,
  researchStep,
  researchTicksOf,
} from '../src/sim/research';
import {
  DEFAULT_SETUP,
  GAME_PACES,
  applyPace,
  ERAS,
  ERA_ADVANCE,
  ERA_FLOOR,
  ERA_ORDER,
  ERA_PATHS,
  ERA_TECHS,
  ERA_TECH_ORDER,
  GRAND_PRESETS,
  LEGACY_SETUP,
  PATHS,
  UPGRADES,
  upgradeLineOf,
  type EraStat,
  type EraTechId,
  type Owner,
  type PathId,
  type SkirmishSetup,
  type UpgradeId,
} from '../src/sim/rules';
import { addBuilding, costFor, createInitialState, migrateState, normaliseSetup, powerOf } from '../src/sim/state';
import { step } from '../src/sim/tick';
import { upkeepDue } from '../src/sim/upkeep';
import type { GameState } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const ON: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', research: 'lines', credits: 20000, eras: true };
const fresh = (setup: Partial<SkirmishSetup> = ON, seed = 'eras', autopilot = false): GameState =>
  createInitialState(seed, seed, { seed, createdAt: 0, setup, autopilot, difficulty: 'normal' });
const copy = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
const hash = (x: unknown): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

/** Gives a side these upgrades as if researched (a new list, as research.ts makes one). */
const grant = (s: GameState, owner: Owner, ids: UpgradeId[]) => {
  s.players[owner].upgrades = [...(s.players[owner].upgrades ?? []), ...ids];
};
/** A Lab and a Tech Centre for side 0, built at once beside its yard. */
function labs(s: GameState): void {
  const yard = s.buildings.find(b => b.owner === 0)!;
  let x = yard.x + 4;
  for (const k of ['researchlab', 'techcentre'] as const) {
    addBuilding(s, 0, k, x, yard.y + 4);
    x += 3;
  }
}
/** Era I's four economy techs: enough to open Era II. */
const ERA1: EraTechId[] = ['survey', 'gridpower', 'drilling', 'rotation'];

function setupSection(ok: Ok): void {
  ok(DEFAULT_SETUP.eras === false, "the default setup (Quick) has it off");
  ok(!GAME_PACES.quick.preset.eras && !GAME_PACES.standard.preset.eras, 'Quick and Standard cards leave it off');
  ok(GAME_PACES.long.preset.eras && GAME_PACES.epic.preset.eras, 'Long and Epic cards turn it on');
  ok(applyPace(DEFAULT_SETUP, 'long').eras === true && applyPace(applyPace(DEFAULT_SETUP, 'epic'), 'standard').eras === false, 'picking a card sets it');
  ok(normaliseSetup(applyPace(DEFAULT_SETUP, 'epic')).eras === true, 'an Epic skirmish plays with it');
  ok(LEGACY_SETUP.eras === false, 'the legacy setup has it off');
  for (const [k, g] of Object.entries(GRAND_PRESETS)) ok(g.eras === false, `Grand War ${k} states it off`);
  ok(normaliseSetup({ map: 'plains', tech: 'advanced', research: 'lines' }).eras === false, 'a setup without the key reads as off');
  ok(normaliseSetup({ ...DEFAULT_SETUP, eras: true }).eras === true, 'on when the setup says on');
  ok(normaliseSetup({ ...DEFAULT_SETUP, eras: 'yes' as never }).eras === false, 'anything but true reads as off');
  ok(normaliseSetup({ ...DEFAULT_SETUP, eras: true, research: 'classic' }).eras === false, 'classic research turns it off');
  ok(normaliseSetup({ ...DEFAULT_SETUP, eras: true, tech: 'standard' }).eras === false, 'standard tech turns it off');
  ok(erasOn(fresh()), 'on in a skirmish that asks for it');
  ok(!erasOn(fresh({ ...ON, eras: false })), 'off when the setup says off');
  ok(!erasOn(fresh({ ...ON, research: 'classic' })), 'off with classic research');
  ok(!erasOn(createInitialState('m', 'm', { seed: 'm', createdAt: 0 })), 'off in a battle with no setup');
}

function dataSection(ok: Ok): void {
  for (const id of ERA_TECH_ORDER) {
    const t = ERA_TECHS[id];
    ok(UPGRADES[id] && UPGRADES[id].cost > 0 && UPGRADES[id].ticks > 0, `${id} has a spec`);
    ok(!upgradeLineOf(id), `${id} belongs to no line`);
    ok(eraOfUpgrade(id) === t.era, `${id} sits in its era`);
    for (const a of t.after) {
      ok(ERA_TECHS[a].era <= t.era, `${id}: ${a} comes no later than it`);
      ok(!ERA_TECHS[a].path, `${id}: what comes before is no path's own`);
    }
    ok(Object.keys(t.mods).length > 0, `${id} changes something`);
    if (t.path) ok(PATHS[t.path].tech === id && PATHS[t.path].era === t.era, `${id} is its path's own, in its path's era`);
    ok(!UPGRADES[id].blurb.includes('—'), `${id}'s blurb has no em dash`);
  }
  for (const e of [2, 3, 4] as const) {
    ok(ERA_PATHS[e].length === 3 && new Set(ERA_PATHS[e]).size === 3, `Era ${e} has three paths`);
    for (const p of ERA_PATHS[e]) ok(PATHS[p].era === e, `${p} opens Era ${e}`);
    ok(ERA_TECH_ORDER.filter(id => ERA_TECHS[id].era === e - 1 && !ERA_TECHS[id].path).length >= 1, `Era ${e - 1} has its own techs`);
  }
  const marks = (m: 1 | 2 | 3) => (Object.keys(UPGRADES) as UpgradeId[]).filter(id => upgradeLineOf(id)?.mark === m);
  ok(marks(1).every(id => eraOfUpgrade(id) === 1) && marks(2).every(id => eraOfUpgrade(id) === 2) && marks(3).every(id => eraOfUpgrade(id) === 3), 'Mk I, Mk II and the doctrines sit in Eras I, II and III');
  // Every era's door can be opened: enough techs of each era with no path chosen yet beyond the one that opened it.
  for (const e of [1, 2, 3] as const) ok(ERA_TECH_ORDER.filter(id => ERA_TECHS[id].era === e && !ERA_TECHS[id].path).length + marks(e).length >= ERA_ADVANCE, `Era ${e} offers at least ${ERA_ADVANCE} techs`);
  for (const c of Object.keys(CHARACTER_PATHS) as (keyof typeof CHARACTER_PATHS)[])
    CHARACTER_PATHS[c].forEach((p, i) => ok(ERA_PATHS[(i + 2) as 2 | 3 | 4].includes(p), `${c}'s path at Era ${i + 2} is one of that era's`));
}

function gatingSection(ok: Ok): void {
  const s = fresh();
  labs(s);
  ok(eraOf(s, 0) === 1, 'every side starts in Era I');
  ok(researchProblem(s, 0, 'survey') === null, 'an Era I tech is open at once');
  ok(researchProblem(s, 0, 'deepmining') === 'Needs the Industrial era', 'an Era II tech waits for its era');
  ok(researchProblem(s, 0, 'refining2') === 'Needs the Industrial era', 'a Mk II waits for Era II');
  ok(researchProblem(s, 0, 'exchange') === 'Needs Free Market', "a path's own tech waits for its path");
  ok(pathProblem(s, 0, 'freemarket')?.startsWith(`Needs ${ERA_ADVANCE} Foundations techs`), 'the door is shut until enough Era I techs are done');
  ok(pathProblem(s, 0, 'manoeuvre') === 'Needs the Industrial era', 'an Era III path needs Era II first');
  grant(s, 0, ERA1.slice(0, 3));
  ok(!canAdvance(s, 0) && eraTechsDone(s, 0, 1) === 3, 'three techs: still shut');
  grant(s, 0, ['refining']);
  ok(canAdvance(s, 0), 'a line mark counts toward its era: four opens the door');
  // The action, through the reducer: an illegal choice returns the same state.
  const bad = processAction(s, { type: 'path', path: 'manoeuvre' });
  ok(bad === s, 'a path from the wrong era is refused with the same state');
  ok(processAction(s, { type: 'path', path: 'nonsense' as PathId }) === s, 'an unknown path is refused');
  const t = processAction(s, { type: 'path', path: 'planned' });
  ok(t !== s && eraOf(t, 0) === 2 && eraOf(s, 0) === 1, 'choosing a path enters Era II, on a copy');
  ok(pathProblem(t, 0, 'freemarket') === 'Path closed' && pathProblem(t, 0, 'planned') === 'Already chosen', 'the other two close');
  ok(processAction(t, { type: 'path', path: 'wareconomy' }) === t, 'a closed path is refused');
  ok(researchProblem(t, 0, 'conscription') === 'Path closed' && researchProblem(t, 0, 'fiveyear') === null, "only the chosen path's own tech opens");
  ok(researchProblem(t, 0, 'refining2') === null, 'Mk II opens with Era II');
  ok(researchProblem(t, 0, 'automation') === 'Needs the Mechanised era', 'Era III still shut');
  ok(researchProblem(t, 0, 'deepmining') === null && researchProblem(t, 0, 'metallurgy') === null, 'Era II techs whose forerunners are done open');
  const u = copy(t);
  u.players[0].upgrades = ['refining', 'gridpower', 'drilling', 'rotation'];
  ok(researchProblem(u, 0, 'deepmining') === 'Needs Geological survey', 'a tech waits for those before it');
  ok(researchProblem(fresh({ ...ON, eras: false }), 0, 'survey') === 'Not in this battle', 'no era techs without the era tree');
  // Lines without eras: Mk II needs only Mk I, as before.
  const v = fresh({ ...ON, eras: false });
  labs(v);
  grant(v, 0, ['refining']);
  ok(researchProblem(v, 0, 'refining2') === null, 'without eras a Mk II needs only its Mk I');
}

function effectsSection(ok: Ok): void {
  const base = fresh();
  const stats: EraStat[] = ['ore', 'derrick', 'power', 'fuel', 'alloys', 'food', 'build', 'train', 'research', 'researchCost', 'unitCost', 'infantryCost', 'structureCost', 'upkeep', 'vehicleHp', 'structureHp', 'damage', 'vehicleSpeed'];
  for (const k of stats) ok(eraMul(base, 0, k) === 1, `${k}: 1 with nothing researched`);
  const off = fresh({ ...ON, eras: false });
  grant(off, 0, ['survey', 'gridpower']);
  ok(eraMul(off, 0, 'ore') === 1 && eraMul(off, 0, 'power') === 1, 'era techs held in a battle without eras do nothing');
  const s = fresh();
  labs(s);
  const ore0 = incomeMulOf(s, 0);
  const power0 = powerOf(s, 0).made;
  grant(s, 0, ['survey']);
  ok(Math.abs(incomeMulOf(s, 0) - ore0 * 1.1) < 1e-9, 'Geological survey: ore pays 10% more');
  grant(s, 0, ['gridpower']);
  ok(powerOf(s, 0).made === Math.round(power0 * 1.15), 'Power grid: 15% more power');
  // Fractions of one stat add.
  grant(s, 0, ['deepmining']);
  ok(Math.abs(eraMul(s, 0, 'ore') - 1.2) < 1e-9, 'two ore techs add to 20%');
  s.players[0].paths = ['freemarket'];
  ok(Math.abs(eraMul(s, 0, 'ore') - 1.3) < 1e-9, 'and a path adds its own');
  ok(Math.abs(eraMul(s, 0, 'researchCost') - 0.85) < 1e-9, 'Free Market: research 15% cheaper');
  ok(researchCostOf(s, 'metallurgy', 0) < researchCostOf(s, 'metallurgy'), 'the price falls for that side');
  // Prices.
  const t = fresh();
  const rifle = costFor(t, 0, 'rifleman');
  const tank = costFor(t, 0, 'tank');
  const turret = costFor(t, 0, 'turret');
  t.players[0].paths = ['wareconomy'];
  grant(t, 0, ['conscription']);
  ok(costFor(t, 0, 'tank') === Math.round(tank * 0.95), 'War Economy: units 5% cheaper');
  ok(costFor(t, 0, 'rifleman') === Math.round(rifle * 0.95 * 0.75), 'Conscription: infantry a further quarter cheaper');
  ok(costFor(t, 0, 'turret') === turret, 'structures unchanged by unit prices');
  t.players[0].paths = ['wareconomy', 'manoeuvre', 'totalwar'];
  grant(t, 0, ['robotics', 'arsenal']);
  ok(eraCostMul(t, 0, 'rifleman') >= ERA_FLOOR, 'stacked discounts never pass the floor');
  // Upkeep.
  const u = fresh({ ...ON, industry: true, supply: true, territory: true, production: true, upkeep: true });
  const due0 = upkeepDue(u, 0);
  grant(u, 0, ['railways']);
  const due1 = upkeepDue(u, 0);
  ok(due1.food === Math.round(due0.food * 0.8) && due1.fuel === Math.round(due0.fuel * 0.8), 'Railways: upkeep a fifth less');
  // Structures' health: a path raises those standing, keeping their damage.
  const h = fresh();
  labs(h);
  grant(h, 0, [...ERA1]);
  h.players[0].paths = ['planned'];
  grant(h, 0, ['refining2', 'deepmining', 'metallurgy', 'massprod']);
  const yard = h.buildings.find(b => b.owner === 0)!;
  const full = structureMaxHp(h, yard);
  yard.hp = full - 100;
  doPath(h, 0, 'depth');
  ok(structureMaxHp(h, yard) === Math.round(full * 1.2), 'Defence in Depth: structures a fifth tougher');
  ok(yard.hp === structureMaxHp(h, yard) - 100, 'a damaged structure keeps its damage when raised');
  // Research speed and the refund of the price paid.
  const r = fresh();
  labs(r);
  r.players[0].credits = 50000;
  doResearch(r, 0, 'survey');
  const paid = r.players[0].research!.paid!;
  ok(paid === researchCostOf(r, 'survey', 0), 'the price paid is recorded');
  r.players[0].paths = ['freemarket']; // as if chosen meanwhile
  const before = r.players[0].credits;
  const c = processAction(r, { type: 'cancelResearch' });
  ok(c.players[0].credits === before + paid, 'cancelling refunds what was paid, not the new price');
  const q = fresh();
  labs(q);
  q.players[0].upgrades = [...ERA1, 'refining', 'refining2', 'plating', 'plating2', 'deepmining', 'metallurgy', 'massprod', 'prefab', 'automation', 'synthfuel', 'combinedcycle', 'alloyarmour'];
  q.players[0].paths = ['planned', 'firepower', 'technocracy'];
  q.players[0].research = { id: 'smartgrid', progress: 0 };
  researchStep(q, 0, false);
  ok(Math.abs(q.players[0].research!.progress - 1.25) < 1e-9, 'Technocracy: research a quarter faster');
  const total = researchTicksOf(q, 'smartgrid');
  let n = 0;
  while (q.players[0].research && n < total * 2) {
    researchStep(q, 0, false);
    n++;
  }
  ok(q.players[0].upgrades!.includes('smartgrid') && Math.abs(eraMul(q, 0, 'research') - 1.45) < 1e-9, 'Smart grid adds a fifth more');
}

function savesSection(ok: Ok): void {
  ok(JSON.stringify(migratePaths(['freemarket', 'manoeuvre'], true)) === JSON.stringify(['freemarket', 'manoeuvre']), 'paths in order survive');
  ok(JSON.stringify(migratePaths(['manoeuvre'], true)) === 'null', 'a path out of order is dropped');
  ok(JSON.stringify(migratePaths(['freemarket', 'planned'], true)) === JSON.stringify(['freemarket']), 'a second Era II path is dropped');
  ok(migratePaths(['freemarket'], false) === null && migratePaths('junk', true) === null, 'no paths without eras, nor from junk');
  const s = fresh();
  s.players[0].upgrades = [...ERA1, 'exchange', 'fiveyear', 'refining'];
  s.players[0].paths = ['planned', 'bogus' as PathId];
  s.players[0].research = { id: 'conscription', progress: 5 };
  const m = migrateState(copy(s));
  ok(JSON.stringify(m.players[0].paths) === JSON.stringify(['planned']), 'a save keeps its good paths');
  ok(!m.players[0].upgrades!.includes('exchange') && m.players[0].upgrades!.includes('fiveyear'), "a closed path's tech is dropped, the chosen one's kept");
  ok(m.players[0].research === null, "research on a closed path's tech is cleared");
  const off = fresh({ ...ON, eras: false });
  off.players[0].upgrades = ['survey', 'refining'];
  off.players[0].paths = ['planned'];
  const mo = migrateState(copy(off));
  ok(JSON.stringify(mo.players[0].upgrades) === JSON.stringify(['refining']) && mo.players[0].paths === undefined, 'without eras a save loses its era techs and paths');
  const again = migrateState(copy(m));
  ok(hash(again.players) === hash(m.players), 'a migrated save migrates to itself');
}

function commanderSection(ok: Ok): void {
  const s = fresh(ON, 'eras-ai');
  for (const e of [2, 3, 4] as const) for (const o of [0, 1] as Owner[]) ok(ERA_PATHS[e].includes(pathFor(s, o, e)), `seat ${o} picks one of Era ${e}'s paths`);
  labs(s);
  const list: UpgradeId[] = ['refining', 'refining2', 'plating', 'plating2'];
  const first = eraNext(s, 0, list);
  ok(first === 'survey', 'with nothing done the economy comes first');
  grant(s, 0, ['survey']);
  ok(eraNext(s, 0, list) === 'refining', 'then a line, alternating');
  grant(s, 0, ['refining', 'gridpower', 'drilling', 'rotation', 'plating']);
  ok(eraNext(s, 0, list) !== 'refining2', 'never a Mk II its era does not allow');
}

/** Whole computer battles, both seats on autopilot: every side climbs, stays within the rules, and replays exactly. */
function battlesSection(ok: Ok): void {
  const setup = normaliseSetup({ ...DEFAULT_SETUP, map: 'random', pace: 'long', size: 'large', credits: 5000, ore: 'rich', eras: true });
  for (const seed of ['era-a', 'era-b', 'era-c']) {
    const run = () => {
      const s = createInitialState(seed, seed, { seed, createdAt: 0, setup, autopilot: true, difficulty: 'normal' });
      for (let n = 0; n < 600 * 22 && s.winner === null; n++) {
        step(s);
        if (n % 600 === 0)
          for (const p of s.players) {
            const ups = p.upgrades ?? [];
            const era = eraOf(s, p.owner);
            if (ups.some(id => eraOfUpgrade(id) > era)) throw new Error(`${seed}: side ${p.owner} holds a tech past Era ${era}`);
            if ((p.paths ?? []).some((path, i) => !ERA_PATHS[(i + 2) as 2 | 3 | 4].includes(path))) throw new Error(`${seed}: a path out of its era`);
            for (const id of ups) {
              const t = (ERA_TECHS as Record<string, (typeof ERA_TECHS)[EraTechId]>)[id];
              if (t?.path && !(p.paths ?? []).includes(t.path)) throw new Error(`${seed}: ${id} without its path`);
            }
          }
      }
      return s;
    };
    let a: GameState | null = null;
    try {
      a = run();
      ok(true, `${seed}: every side keeps to the eras throughout`);
    } catch (e) {
      ok(false, String(e));
      continue;
    }
    const reached = Math.max(...a.players.map(p => eraOf(a!, p.owner)));
    ok(reached >= 2, `${seed}: a commander reaches the Industrial era (reached ${ERAS[reached as 1].name})`);
    ok(a.players.every(p => (p.upgrades ?? []).some(id => id in ERA_TECHS)), `${seed}: every commander researches the economy tree`);
    ok(hash(run()) === hash(a), `${seed}: the battle replays exactly`);
  }
}

/** One short battle for the fast tier: the commanders open Era II and the run replays exactly. */
function shortBattleSection(ok: Ok): void {
  const setup = normaliseSetup({ ...DEFAULT_SETUP, map: 'random', pace: 'standard', credits: 8000, eras: true });
  const run = () => {
    const s = createInitialState('era-short', 'era-short', { seed: 'era-short', createdAt: 0, setup, autopilot: true, difficulty: 'normal' });
    for (let n = 0; n < 600 * 12 && s.winner === null; n++) step(s);
    return s;
  };
  const a = run();
  ok(a.players.some(p => (p.paths ?? []).length >= 1), 'a commander chooses an Era II path within twelve minutes');
  ok(a.players.every(p => (p.upgrades ?? []).some(id => id in ERA_TECHS)), 'every commander researches the economy tree');
  ok(hash(run()) === hash(a), 'the battle replays exactly');
}

function puritySection(ok: Ok): void {
  for (const f of ['src/sim/eras.ts', 'src/sim/aiEras.ts']) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    ok(!/Math\.random|Date\.now|new Date|performance\.now/.test(src), `${f}: no dice and no clock`);
  }
  ok(ERA_ORDER.length === 4, 'four eras');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Eras: the setup', setupSection],
  ['Eras: the data', dataSection],
  ['Eras: gating and paths', gatingSection],
  ['Eras: effects', effectsSection],
  ['Eras: saves', savesSection],
  ['Eras: the commander', commanderSection],
  ['Eras: a short computer battle', shortBattleSection],
  ['Eras: whole computer battles', battlesSection],
  ['Eras: purity', puritySection],
];

if (process.argv[1] && process.argv[1].endsWith('drive-eras.ts')) {
  let pass = 0;
  let fail = 0;
  for (const [name, fn] of sections) {
    const t0 = Date.now();
    fn((cond, what) => {
      if (cond) pass++;
      else {
        fail++;
        console.log(`  FAIL ${name}: ${what}`);
      }
    });
    console.log(`${name} (${Date.now() - t0}ms)`);
  }
  console.log(`${pass} passed, ${fail} failed`);
  if (fail) process.exit(1);
}
