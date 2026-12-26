/**
 * The doctrine Generals' signature powers (fireline-heroes-design.md §5, D1; src/sim/doctrine.ts and
 * aiDoctrine.ts), behind setup.generalCommand. Its sections run inside scripts/drive.ts.
 *
 * Hale's Last Stand, Voss's Iron Column, Kade's Feint (phantom tanks that set off the enemy's alert,
 * seen through by an enemy Spy or Intelligence Centre, counted by nothing) and Ilse's Radar Jamming:
 * the setup toggle in every preset, the grant and the charge, each effect, refusals returning the same
 * state, saves, the second seat's view, the computer's use, and battles without the toggle unchanged.
 */
import { processAction } from '../src/sim/actions';
import { doctrineAim, doctrinePlan } from '../src/sim/aiDoctrine';
import { plansReadBy, rivalKill, rivals } from '../src/sim/rivals';
import { setAutopilotAi } from '../src/sim/ai';
import { columnSpeedMul, doctrineTakenMul, phantomSeenThrough, radarJammed, signatureOf } from '../src/sim/doctrine';
import { buildingCentre, dist, distToBuilding } from '../src/sim/grid';
import { powerProblem } from '../src/sim/mission';
import {
  AIRLIFT_ENEMY_GAP,
  AIRLIFT_GATHER,
  AIRLIFT_UNITS,
  AMBUSH_DAMAGE,
  AMBUSH_SLOW,
  MARLOW_DEPOTS_COST,
  MARLOW_HEAVY_LIFT,
  MARLOW_HOT_GAP,
  MARLOW_QUARTERMASTER_HARVEST,
  ORIGINAL_GENERAL_IDS,
  POWERS,
  REYES_AMBUSH_TICKS,
  REYES_KILLZONE_RADIUS,
  REYES_LONG_WAIT_TICKS,
  REYES_MILITIA_COST,
  REYES_NETWORKS_COOLDOWN,
  DEFAULT_SETUP,
  DOCTRINE_COMMIT_TICKS,
  DOCTRINE_COMMITTED,
  DOCTRINE_PLAN_GRACE,
  DOCTRINE_RIVAL_SETBACK,
  GENERAL_FACTION,
  GENERAL_RIVALS,
  DOCTRINE_FIRST_CHARGE,
  DOCTRINE_POWER,
  DOCTRINE_POWERS,
  FEINT_PHANTOMS,
  GENERAL_IDS,
  GRAND_PRESETS,
  IRON_COLUMN_SPEED,
  JAMMING_INTEL_SHARE,
  JAMMING_TICKS,
  LAST_STAND_TAKEN,
  LAST_STAND_TICKS,
  LEGACY_SETUP,
  PHANTOM_TICKS,
  type Owner,
  type SkirmishSetup,
  type SupportPower,
} from '../src/sim/rules';
import { seatView } from '../src/sim/seatView';
import { CHARACTER_IDS, characterForSeed, characterMix, characterOf, DOCTRINE_LEAN } from '../src/sim/characters';
import {
  GENERAL_LINES,
  GENERAL_TALENTS,
  TALENTS,
  computerTalent,
  feintPhantoms,
  hasTalent,
  jammingRadius,
  lastStandTicks,
  talentOffer,
  talentOfferLeft,
  type DoctrineTalentId,
} from '../src/sim/doctrineTalents';
import { doctrineCostMul, doctrineOf } from '../src/sim/generals';
import { perksFor } from '../src/sim/specs';
import {
  DOCTRINE_MIX_LEAN,
  GENERALS,
  HALE_MASONS_COST,
  HALE_STAFF_COOLDOWN,
  HALE_UNBROKEN_TICKS,
  ILSE_AIRWING_COST,
  ILSE_DEEP_JAM_TICKS,
  ILSE_TURNAROUND_REARM,
  ILSE_WIDE_JAM_RADIUS,
  IRON_COLUMN_TICKS,
  KADE_DECEPTION_PHANTOMS,
  KADE_LIGHTNING_BUILD,
  KADE_SHADOWS_TICKS,
  KADE_TEMPO_COOLDOWN,
  TALENT_CHOOSE_TICKS,
  TALENT_FIRST_TICKS,
  TALENT_SECOND_KILLS,
  TALENT_SECOND_TICKS,
  UNITS,
  VOSS_FOUNDRIES_COST,
  VOSS_LONG_COLUMN_TICKS,
  VOSS_SUPPLY_HARVEST,
  type GeneralId,
  type UnitKind,
} from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, migrateState, normaliseSetup } from '../src/sim/state';
import type { GameState } from '../src/sim/types';
import { playPrint, statePrint } from './drive-general';
import { next } from '../src/sim/rng';
import { airliftTroops, ambushDamageMul, ambushKnown, ambushSpeedMul } from '../src/sim/doctrine';
import { airliftGap, airliftUnits, ambushRadius, ambushTicks } from '../src/sim/doctrineTalents';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);
const BASE: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', credits: 20000, strategicBuildings: true };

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

/** A battle with the command on, side 0 under `g` (side 1 under `foe` when given), units cleared. */
function battle(g: (typeof GENERAL_IDS)[number], foe: (typeof GENERAL_IDS)[number] | null = null, seed = `doctrine-${g}`, extra: Partial<SkirmishSetup> = {}): GameState {
  const army = (x: (typeof GENERAL_IDS)[number] | null) => (x ? GENERAL_FACTION[x] : 'meridian');
  const s = createInitialState(seed, seed, {
    seed,
    createdAt: 0,
    setup: { ...BASE, factions: [army(g), army(foe)], generalPicks: [g, foe], generalCommand: true, ...extra },
  });
  s.units = [];
  return s;
}

const hqOf = (s: GameState, o: Owner) => s.buildings.find(b => b.owner === o && b.kind === 'hq')!;
const ready = (s: GameState, o: Owner, p: SupportPower) => {
  s.powers![o] = { ...s.powers![o], [p]: 0 };
};

function setups(ok: Ok): void {
  ok(DEFAULT_SETUP.generalCommand === false && LEGACY_SETUP.generalCommand === false, 'DEFAULT_SETUP and LEGACY_SETUP state the Generals\' command off');
  ok(Object.values(GRAND_PRESETS).every(p => p.generalCommand === false), 'every Grand War preset states it off');
  const keys = Object.keys(normaliseSetup({}));
  ok(keys.indexOf('generalCommand') === keys.indexOf('generalPicks') + 1, 'it comes just after the doctrine picks in a normalised setup');
  ok(normaliseSetup({ tech: 'advanced' }).generalCommand === false, 'absent reads as off');
  ok(normaliseSetup({ tech: 'advanced', generalPicks: ['hale', null], generalCommand: 'yes' as unknown as boolean }).generalCommand === false, 'junk reads as off');
  ok(normaliseSetup({ tech: 'advanced', generalCommand: true }).generalCommand === false, 'kept only with a doctrine pick or Generals on');
  ok(normaliseSetup({ tech: 'advanced', generalPicks: ['hale', null], generalCommand: true }).generalCommand === true, 'kept with a doctrine pick');
  ok(normaliseSetup({ tech: 'advanced', generals: true, generalCommand: true }).generalCommand === true, 'kept with Generals on');
  ok(normaliseSetup({ tech: 'standard', generalPicks: ['hale', null], generalCommand: true }).generalCommand === false, 'never on standard tech');
  for (const g of GENERAL_IDS) ok(DOCTRINE_POWERS.includes(DOCTRINE_POWER[g]), `${g}'s signature is a doctrine power`);
}

function grantAndCharge(ok: Ok): void {
  for (const g of GENERAL_IDS) {
    const s = battle(g);
    const p = DOCTRINE_POWER[g];
    ok(s.powers?.[0]?.[p] === DOCTRINE_FIRST_CHARGE, `${g}: ${p} is granted, first ready after five minutes`);
    ok(signatureOf(s, 1) === null && !DOCTRINE_POWERS.some(q => s.powers![1][q] !== undefined), `${g}: a side with no doctrine holds no signature power`);
    ok(DOCTRINE_POWERS.filter(q => q !== p).every(q => s.powers![0][q] === undefined), `${g}: and no other General's`);
  }
  // Off: no signature powers at all, and the battle is exactly the one without the key.
  {
    const a = createInitialState('dc-off', 'dc-off', { seed: 'dc-off', createdAt: 0, setup: { ...BASE, generalPicks: ['voss', null], generalCommand: false } });
    const b = createInitialState('dc-off', 'dc-off', { seed: 'dc-off', createdAt: 0, setup: { ...BASE, generalPicks: ['voss', null] } });
    ok(!DOCTRINE_POWERS.some(q => a.powers![0][q] !== undefined), 'off: no signature power is granted');
    ok(json(tick(a, 1500)) === json(tick(b, 1500)), 'off: a battle plays byte-identically to one saved before the toggle');
  }
  // The computer's random doctrine with Generals on carries its signature too.
  {
    const s = createInitialState('dc-gen', 'dc-gen', { seed: 'dc-gen', createdAt: 0, setup: { ...BASE, generals: true, generalCommand: true } });
    const g1 = s.players[1].general;
    ok(!!g1 && s.powers![1][DOCTRINE_POWER[g1]] === DOCTRINE_FIRST_CHARGE, 'a computer seat drawn a doctrine holds its signature');
  }
  // Charging, and half speed while the field General is down.
  {
    const s = battle('hale', null, 'dc-charge');
    s.powers![0].laststand = 100;
    const up = tick(copy(s), 100);
    ok(up.powers![0].laststand === 0, 'it charges a tick a tick');
    const down = copy(s);
    down.players[0].generalLostAt = 0;
    const d = tick(down, 100);
    ok(d.powers![0].laststand! >= 45 && d.powers![0].laststand! <= 55, `at half speed while the field General is down (${d.powers![0].laststand} of 100 left after 100 ticks)`);
  }
  // Refusals return the same state.
  {
    const s = battle('hale', 'voss', 'dc-refuse');
    const hq = buildingCentre(hqOf(s, 0));
    ok(processAction(s, { type: 'power', power: 'laststand', x: hq.x, y: hq.y }) === s, 'not ready: refused, the same state');
    ready(s, 0, 'laststand');
    ok(powerProblem(s, 0, 'ironcolumn', hq.x, hq.y) !== null, 'another General\'s power is refused');
    s.powers![0].ironcolumn = 0;
    ok(processAction(s, { type: 'power', power: 'ironcolumn', x: hq.x, y: hq.y }) === s, 'even planted in the save');
    ok(processAction(s, { type: 'power', power: 'laststand', x: NaN, y: hq.y }) === s, 'a junk point is refused');
    const fired = processAction(s, { type: 'power', power: 'laststand', x: hq.x, y: hq.y });
    ok(fired !== s && fired.powers![0].laststand! > 0, 'a ready Last Stand fires and recharges');
    ok(fired.log.some(l => /General Hale: Last Stand!/.test(l.text)), 'announced under the General\'s name');
  }
}

/** Damage a target takes from a fixed attacker over n ticks. */
function hpLost(s: GameState, n: number, victimId: number): number {
  const before = s.units.find(u => u.id === victimId)!.hp;
  const after = tick(s, n).units.find(u => u.id === victimId)?.hp ?? 0;
  return before - after;
}

function lastStand(ok: Ok): void {
  const s = battle('hale', null, 'dc-stand');
  const hq = hqOf(s, 0);
  const c = buildingCentre(hq);
  const dir = c.x < s.mapW / 2 ? 1 : -1;
  const mine = addUnit(s, 0, 'tank', c.x + dir * 4, c.y + 4);
  mine.stance = 'hold';
  const foe = addUnit(s, 1, 'tank', c.x + dir * 7, c.y + 4);
  foe.order = { type: 'attack', target: mine.id };
  const base = hpLost(copy(s), 120, mine.id);
  const lit = copy(s);
  ready(lit, 0, 'laststand');
  const on = processAction(lit, { type: 'power', power: 'laststand', x: c.x, y: c.y });
  const held = hpLost(on, 120, mine.id);
  ok(base > 0 && held > 0, `both tanks are hit (${base}, ${held})`);
  ok(Math.abs(held / base - LAST_STAND_TAKEN) < 0.08, `Last Stand takes ${LAST_STAND_TAKEN} of the damage on its own ground (${(held / base).toFixed(2)})`);
  // Off its own ground: unchanged.
  const far = copy(on);
  const u = far.units.find(v => v.id === mine.id)!;
  ok(doctrineTakenMul(far, 0, u) === LAST_STAND_TAKEN, 'beside its base the multiplier holds');
  u.x = s.mapW / 2;
  u.y = s.mapH / 2;
  ok(doctrineTakenMul(far, 0, u) === 1, 'far from its structures it does not');
  ok(doctrineTakenMul(far, 0, undefined) === LAST_STAND_TAKEN, 'its structures take less too');
  ok(doctrineTakenMul(far, 1, undefined) === 1, 'the enemy\'s do not');
  const after = tick(copy(on), LAST_STAND_TICKS + 1);
  ok(after.doctrineFx === undefined, 'it ends after thirty seconds and leaves nothing behind');
}

function ironColumn(ok: Ok): void {
  const s = battle('voss', null, 'dc-column');
  const c = buildingCentre(hqOf(s, 0));
  const dir = c.x < s.mapW / 2 ? 1 : -1;
  const t = addUnit(s, 0, 'tank', c.x + dir * 4, c.y + 6);
  t.hp = 200;
  const go = (x: GameState) => processAction(x, { type: 'move', ids: [t.id], x: c.x + dir * 30, y: c.y + 6, queue: false } as never);
  const plain = tick(go(copy(s)), 60);
  const lit = copy(s);
  ready(lit, 0, 'ironcolumn');
  const on = tick(go(processAction(lit, { type: 'power', power: 'ironcolumn', x: c.x, y: c.y })), 60);
  const d0 = dist(t.x, t.y, plain.units.find(u => u.id === t.id)!.x, plain.units.find(u => u.id === t.id)!.y);
  const d1 = dist(t.x, t.y, on.units.find(u => u.id === t.id)!.x, on.units.find(u => u.id === t.id)!.y);
  ok(d0 > 2 && d1 / d0 > 1.15 && d1 / d0 < IRON_COLUMN_SPEED + 0.05, `vehicles move faster under Iron Column (${d1.toFixed(1)} against ${d0.toFixed(1)} tiles)`);
  ok(on.units.find(u => u.id === t.id)!.hp > 200 && plain.units.find(u => u.id === t.id)!.hp === 200, 'and repair as they go');
  ok(columnSpeedMul(on, 0) === IRON_COLUMN_SPEED && columnSpeedMul(on, 1) === 1, 'for its own side alone');
  ok(columnSpeedMul(tick(on, 200), 0) === 1, 'until it ends');
}

function feint(ok: Ok): void {
  const s = battle('kade', null, 'dc-feint');
  const enemyHq = buildingCentre(hqOf(s, 1));
  ready(s, 0, 'feint');
  const before = s.units.length;
  const f = processAction(s, { type: 'power', power: 'feint', x: enemyHq.x, y: enemyHq.y });
  ok(f !== s && (f.phantoms?.length ?? 0) === FEINT_PHANTOMS, `${FEINT_PHANTOMS} phantom tanks take the field`);
  ok(f.units.length === before, 'and none of them is a unit');
  ok(!f.log.some(l => l.to === 1) && f.log.some(l => /the Feint is on/.test(l.text)), 'only their own side hears of it');
  ok(f.phantoms!.every(p => dist(p.x, p.y, enemyHq.x, enemyHq.y) > 18), 'they appear well short of the point');
  const hurt0 = f.ai[1].hurtTick;
  const m = tick(f, 300);
  const startOf = new Map(f.phantoms!.map(p => [p.id, p]));
  const mid = tick(f, 100);
  ok((mid.phantoms?.length ?? 0) === FEINT_PHANTOMS && mid.phantoms!.every(p => dist(p.x, p.y, enemyHq.x, enemyHq.y) < dist(startOf.get(p.id)!.x, startOf.get(p.id)!.y, enemyHq.x, enemyHq.y) - 5), 'they march on the point');
  ok(m.ai[1].hurtTick > hurt0, 'near its base they set off the enemy\'s alert');
  ok(json(m.units.map(u => u.id)) === json(f.units.map(u => u.id)), 'they never enter the unit list');
  // Seen through by an enemy Spy in reach: no alert.
  {
    const g = copy(f);
    const spy = addUnit(g, 1, 'spy', enemyHq.x, enemyHq.y + 3);
    spy.hero = { level: 1, xp: 0, abilityCd: 0 };
    spy.stance = 'hold';
    // The Spy walks with the column's head, so every phantom near the base is in his reach.
    let r = g;
    let alerted = false;
    for (let i = 0; i < 30 && r.phantoms; i++) {
      const sp = r.units.find(u => u.id === spy.id)!;
      const head = r.phantoms![0];
      sp.x = head.x;
      sp.y = head.y;
      const was = r.ai[1].hurtTick;
      r = tick(r, 10);
      if (r.ai[1].hurtTick > was && r.phantoms?.every(p => phantomSeenThrough(r, p, 1))) alerted = true;
    }
    ok(!alerted, 'an enemy Spy beside them sees through them: no alert');
    const h = copy(f);
    const sp2 = addUnit(h, 1, 'spy', h.phantoms![0].x + 1, h.phantoms![0].y);
    sp2.hero = { level: 1, xp: 0, abilityCd: 0 };
    ok(phantomSeenThrough(h, h.phantoms![0], 1) && phantomSeenThrough(h, h.phantoms![0], 0), 'seen through by the enemy Spy, and always by their own side');
    ok(!phantomSeenThrough(f, f.phantoms![0], 1), 'unseen through without one');
  }
  // Contact dispels them; time ends them.
  {
    const g = copy(f);
    const p = g.phantoms![0];
    addUnit(g, 1, 'rifleman', p.x + 1, p.y);
    const r = tick(g, 1);
    ok(!r.phantoms?.some(q => q.id === p.id), 'an enemy unit beside a phantom dispels it');
    ok(tick(copy(f), PHANTOM_TICKS + 1).phantoms === undefined, 'after a minute none is left');
  }
  // Never counted: the review's history and victory are the same with the phantoms struck out.
  {
    const a = tick(copy(f), 400);
    const b0 = copy(f);
    delete b0.phantoms;
    b0.ai = copy(f).ai;
    const b = tick(b0, 400);
    ok(json(a.history) === json(b.history) && a.winner === b.winner, 'the history and the victory never see them');
  }
  // The second seat's view swaps their side.
  {
    const v = seatView(f, 1);
    ok(v.phantoms!.every(p => p.owner === 1), 'the other seat sees them as the enemy\'s');
  }
}

function jamming(ok: Ok): void {
  const s = battle('ilse', null, 'dc-jam');
  const hq1 = hqOf(s, 1);
  const c = buildingCentre(hq1);
  const flak = addUnit(s, 1, 'flaktrack', c.x, c.y + 4);
  flak.stance = 'hold';
  ready(s, 0, 'jamming');
  ready(s, 1, 'recon');
  const j = processAction(s, { type: 'power', power: 'jamming', x: c.x, y: c.y });
  ok(j !== s && radarJammed(j, 1) === JAMMING_TICKS && radarJammed(j, 0) === 0, 'the enemy nearest the point is jammed for thirty seconds');
  ok(powerProblem(j, 1, 'recon', c.x, c.y) !== null && powerProblem(s, 1, 'recon', c.x, c.y) === null, 'its recon is refused while it lasts');
  ok(j.log.some(l => /General Ilse: Radar Jamming/.test(l.text)), 'announced under the General\'s name');
  // Anti-air near the point reloads at half speed.
  {
    const a = copy(s);
    const b = copy(j);
    for (const x of [a, b]) x.units.find(u => u.id === flak.id)!.cooldown = 40;
    const ra = tick(a, 20).units.find(u => u.id === flak.id)!.cooldown;
    const rb = tick(b, 20).units.find(u => u.id === flak.id)!.cooldown;
    ok(ra === 20 && rb >= 28 && rb <= 32, `its anti-air near the point reloads at half speed (${rb} left against ${ra})`);
  }
  // A working Intelligence Centre halves it.
  {
    const g = copy(s);
    const hq = hqOf(g, 1);
    addBuilding(g, 1, 'power', hq.x + 4, hq.y + 5, -100);
    addBuilding(g, 1, 'power', hq.x - 4, hq.y + 5, -100);
    addBuilding(g, 1, 'intelcentre', hq.x, hq.y + 9, -100);
    const r = processAction(g, { type: 'power', power: 'jamming', x: c.x, y: c.y });
    ok(radarJammed(r, 1) === Math.round(JAMMING_TICKS * JAMMING_INTEL_SHARE), `with an Intelligence Centre it lasts ${radarJammed(r, 1)} ticks`);
  }
  ok(radarJammed(tick(copy(j), JAMMING_TICKS + 1), 1) === 0, 'it clears');
  const v = seatView(j, 1);
  ok(v.doctrineFx!.every(e => e.owner === 1 && e.target === 0) && radarJammed(v, 0) > 0, 'the other seat sees its own radar jammed');
}

function savesAndReplay(ok: Ok): void {
  const s = battle('kade', null, 'dc-save');
  const c = buildingCentre(hqOf(s, 1));
  ready(s, 0, 'feint');
  const f = processAction(s, { type: 'power', power: 'feint', x: c.x, y: c.y });
  ok(json(processAction(copy(s), { type: 'power', power: 'feint', x: c.x, y: c.y })) === json(f), 'a Feint replays byte-identically');
  const back = migrateState(copy(f))!;
  ok(json(back.phantoms) === json(f.phantoms) && back.powers![0].feint === f.powers![0].feint, 'phantoms and the signature survive a save');
  ok(json(tick(migrateState(copy(f))!, 200)) === json(tick(copy(f), 200)), 'and play on the same');
  // Junk dropped.
  {
    const j = copy(f) as unknown as Record<string, unknown> & { phantoms: unknown[]; powers: Record<string, unknown>[] };
    j.phantoms = [...j.phantoms, { id: 1.5 }, 'x', { ...(j.phantoms[0] as object), x: 9999 }];
    j.doctrineFx = [{ kind: 'laststand', owner: 9, until: 5 }, { kind: 'jamming', owner: 0, until: 5 }, 'x'];
    j.powers[0].feint = -3;
    j.powers[0].jamming = 0;
    const m = migrateState(j)!;
    ok(m.phantoms!.length === FEINT_PHANTOMS, 'unsound phantoms are dropped');
    ok(m.doctrineFx === undefined, 'unsound effects are dropped');
    ok(m.powers![0].feint === undefined && m.powers![0].jamming === undefined, 'a junk countdown and another General\'s power are dropped');
  }
  // Without the command a save keeps none of it.
  {
    const j = copy(f);
    j.setup = { ...j.setup!, generalCommand: false };
    j.doctrineFx = [{ kind: 'laststand', owner: 0, until: j.tick + 10 }];
    const m = migrateState(j)!;
    ok(m.phantoms === undefined && m.doctrineFx === undefined && !DOCTRINE_POWERS.some(q => m.powers![0][q] !== undefined), 'without the command a save keeps no phantom, effect or signature');
  }
}

function computer(ok: Ok): void {
  // Hale: Last Stand when its base is pressed.
  {
    const s = battle('voss', 'hale', 'dc-ai-hale');
    const hq1 = buildingCentre(hqOf(s, 1));
    const foes = [0, 1, 2, 3].map(i => addUnit(s, 0, 'tank', hq1.x + 3 + i, hq1.y + 3));
    ok(doctrineAim(s, 1, hq1, s.buildings.filter(b => b.owner === 0), foes, [], null) === null, 'Hale waits while nothing presses its base');
    ok(doctrineAim(s, 1, hq1, s.buildings.filter(b => b.owner === 0), foes, [], hq1) !== null, 'and calls Last Stand when three or more armed enemies press it');
    ready(s, 1, 'laststand');
    doctrinePlan(s, 1, hq1, s.buildings.filter(b => b.owner === 0), foes, [], hq1);
    ok(s.powers![1].laststand! > 0 && s.doctrineFx?.some(e => e.kind === 'laststand' && e.owner === 1), 'the computer fires it');
  }
  // Voss: Iron Column with a wave of vehicles near the enemy; Kade: a Feint as a wave sets out; Ilse: jams the anti-air ahead of a wave.
  {
    const s = battle('voss', 'kade', 'dc-ai-wave');
    const hq0 = buildingCentre(hqOf(s, 0));
    const hq1 = buildingCentre(hqOf(s, 1));
    const near = [0, 1, 2, 3].map(i => addUnit(s, 0, 'tank', hq1.x - (hq1.x > hq0.x ? 14 : -14) + i * 0.5, hq1.y));
    const enemyOf0 = s.buildings.filter(b => b.owner === 1);
    ok(doctrineAim(s, 0, hq0, enemyOf0, [], near, null) !== null, 'Voss calls Iron Column with four tanks closing on the enemy');
    ok(doctrineAim(s, 0, hq0, enemyOf0, [], near.slice(0, 2), null) === null, 'but not for two');
    const home = [0, 1, 2].map(i => addUnit(s, 0, 'tank', hq0.x + 3, hq0.y + i));
    ok(doctrineAim(s, 0, hq0, enemyOf0, [], [], { x: hq0.x + 2, y: hq0.y }) !== null && home.length === 3, 'and to race three tanks to its base under attack');
    ok(doctrineAim(s, 0, hq0, enemyOf0, [], [], null) === null, 'never with nothing to race to');
    const far = [0, 1, 2, 3].map(i => addUnit(s, 1, 'rifleman', hq1.x + i * 0.4, hq1.y + 3));
    ok(doctrineAim(s, 1, hq1, s.buildings.filter(b => b.owner === 0), [], far, null) !== null, 'Kade sends a Feint as a wave sets out');
    ok(doctrineAim(s, 1, hq1, s.buildings.filter(b => b.owner === 0), [], [], null) === null, 'and waits with no wave out');
  }
  {
    const s = battle('voss', 'ilse', 'dc-ai-ilse');
    const hq0 = buildingCentre(hqOf(s, 0));
    const hq1 = buildingCentre(hqOf(s, 1));
    const flak = addUnit(s, 0, 'flaktrack', hq0.x, hq0.y + 3);
    const wave = [0, 1, 2].map(i => addUnit(s, 1, 'tank', hq0.x + (hq1.x > hq0.x ? 12 : -12), hq0.y + i));
    const at = doctrineAim(s, 1, hq1, s.buildings.filter(b => b.owner === 0), [flak], wave, null);
    ok(!!at && dist(at.x, at.y, flak.x, flak.y) < 0.01, 'Ilse jams the anti-air nearest her wave');
  }
  // Whole computer battles with every doctrine: each signature is called, and nothing breaks.
  {
    const used = new Set<SupportPower>();
    for (const [a, b] of [['hale', 'kade'], ['voss', 'ilse']] as const) {
      const army = (x: string) => (x === 'kade' || x === 'ilse' ? 'ashen' : 'meridian');
      let s = createInitialState(`dc-war-${a}`, `dc-war-${a}`, {
        seed: `dc-war-${a}`,
        createdAt: 0,
        difficulty: 'hard',
        autopilot: true,
        setup: { ...DEFAULT_SETUP, factions: [army(a), army(b)], generalPicks: [a, b], generalCommand: true },
      } as never);
      let phantomsSeen = false;
      for (let t = 0; t < 14000 && s.winner === null; t += 50) {
        s = processAction(s, { type: 'tick', n: 50 });
        if (s.phantoms) phantomsSeen = true;
        for (const o of [0, 1] as Owner[]) {
          const p = DOCTRINE_POWER[s.players[o].general!];
          const cd = s.powers?.[o]?.[p];
          if (cd !== undefined && cd > 2000 && t > 3100) used.add(p);
        }
      }
      if (b === 'kade') ok(phantomsSeen || used.has('feint'), 'in a computer battle Kade\'s Feint takes the field');
      // heroes:D2. Each computer General has taken its first talent by ten minutes, and never leaves an offer open.
      if (s.tick >= TALENT_FIRST_TICKS) ok(s.players.every(p => (p.doctrineTalents?.length ?? 0) >= 1 && p.doctrineOffer === undefined), `in the ${a} battle both computer Generals took talents (${s.players.map(p => (p.doctrineTalents ?? []).join('+')).join(', ')})`);
    }
    ok(used.size >= 3, `whole computer battles call the signature powers (${[...used].join(', ')})`);
  }
}


// ---- heroes:D2. Doctrine talents (doctrineTalents.ts) ------------------------------------------------

/** Jump the clock to just before `at` and play one tick (the AI is quiet in these sections). */
function at(s: GameState, n: number): GameState {
  const c = copy(s);
  c.tick = n - 1;
  return processAction(c, { type: 'tick', n: 1 });
}

/** A battle where side 0 holds these talents already (as the reducer would leave it). */
function holding(g: GeneralId, list: DoctrineTalentId[], foe: GeneralId | null = null, seed = `dt-${g}-${list.join('-')}`): GameState {
  const s = battle(g, foe, seed);
  let x: GameState = s;
  for (const tal of list) {
    x = copy(x);
    x.players[0].doctrineOffer = x.tick;
    x = processAction(x, { type: 'doctrineTalent', talent: tal });
  }
  return x;
}

function talentMilestones(ok: Ok): void {
  const s = battle('hale', 'voss', 'dt-miles');
  ok(talentOffer(s, 0) === null && s.players[0].doctrineOffer === undefined, 'no talent is on offer at the start');
  ok(processAction(s, { type: 'doctrineTalent', talent: 'unbroken' }) === s, 'a talent with no offer open is refused (the same state back)');
  const before = at(s, TALENT_FIRST_TICKS - 1);
  ok(talentOffer(before, 0) === null, 'nothing a tick before ten minutes');
  const o = at(s, TALENT_FIRST_TICKS);
  ok(json(talentOffer(o, 0)) === json(GENERAL_TALENTS.hale[0]), `at ten minutes Hale is offered ${GENERAL_TALENTS.hale[0].join(' or ')}`);
  ok(o.log.some(e => e.text.includes('may take a talent')), 'and told so');
  ok(processAction(o, { type: 'doctrineTalent', talent: 'masons' }) === o, 'a talent from the later pair is refused');
  ok(processAction(o, { type: 'doctrineTalent', talent: 'deception' }) === o, 'another General\'s talent is refused');
  ok(processAction(o, { type: 'doctrineTalent', talent: 'nonsense' as DoctrineTalentId }) === o, 'a junk talent is refused');
  ok(talentOfferLeft(o, 0) === TALENT_CHOOSE_TICKS, `the offer waits ${TALENT_CHOOSE_TICKS} ticks`);
  const u = processAction(o, { type: 'doctrineTalent', talent: 'unbroken' });
  ok(json(u.players[0].doctrineTalents) === json(['unbroken']) && u.players[0].doctrineOffer === undefined, 'choosing takes it and closes the offer');
  ok(processAction(u, { type: 'doctrineTalent', talent: 'mortar' }) === u, 'the pair\'s other is then refused');
  ok(json(o.players[0].doctrineTalents) === undefined || o.players[0].doctrineTalents === undefined, 'the state before is untouched');
  // Unchosen: the first is taken after TALENT_CHOOSE_TICKS.
  const late = tick(copy(o), TALENT_CHOOSE_TICKS - 1);
  ok(late.players[0].doctrineTalents === undefined && talentOffer(late, 0) !== null, 'a tick before the time runs out it still waits');
  const auto = tick(late, 1);
  ok(json(auto.players[0].doctrineTalents) === json([GENERAL_TALENTS.hale[0][0]]) && auto.log.some(e => e.text.includes('taken unchosen')), 'left unchosen, the first is taken for you');
  // The first enemy structure opens it sooner.
  {
    const k = battle('kade', 'hale', 'dt-struct');
    const hq1 = hqOf(k, 1);
    const plant = addBuilding(k, 1, 'power', hq1.x, hq1.y + 6, -100);
    plant.hp = 5;
    addUnit(k, 0, 'tank', plant.x + 1, plant.y + 3);
    let x = k;
    for (let i = 0; i < 40 && x.buildings.some(b => b.id === plant.id && b.hp > 0); i++) x = tick(x, 5);
    ok(!x.buildings.some(b => b.id === plant.id && b.hp > 0), 'the tank destroys the enemy Power Plant');
    ok(x.tick < TALENT_FIRST_TICKS && json(talentOffer(x, 0)) === json(GENERAL_TALENTS.kade[0]), `the first enemy structure opens the first talent at tick ${x.tick}`);
    ok(talentOffer(x, 1) === null, 'not for the side that lost it');
  }
  // The second milestone: thirty kills, or 25 minutes; never a third.
  {
    const h = holding('hale', ['unbroken'], 'voss');
    ok(talentOffer(at(h, TALENT_FIRST_TICKS + 10), 0) === null, 'with the first taken, ten minutes opens nothing more');
    const kills = copy(h);
    kills.players[0].stats.killed = TALENT_SECOND_KILLS;
    const k2 = tick(kills, 1);
    ok(json(talentOffer(k2, 0)) === json(GENERAL_TALENTS.hale[1]), `${TALENT_SECOND_KILLS} kills open the second (${GENERAL_TALENTS.hale[1].join(' or ')})`);
    const kfew = copy(h);
    kfew.players[0].stats.killed = TALENT_SECOND_KILLS - 1;
    ok(talentOffer(tick(kfew, 1), 0) === null, `${TALENT_SECOND_KILLS - 1} do not`);
    ok(json(talentOffer(at(h, TALENT_SECOND_TICKS), 0)) === json(GENERAL_TALENTS.hale[1]), 'nor 25 minutes, which do');
    const both = processAction(k2, { type: 'doctrineTalent', talent: 'staff' });
    ok(json(both.players[0].doctrineTalents) === json(['unbroken', 'staff']), 'both talents held, in order');
    const more = copy(both);
    more.players[0].stats.killed = 999;
    ok(talentOffer(at(more, TALENT_SECOND_TICKS * 2), 0) === null && at(more, TALENT_SECOND_TICKS * 2).players[0].doctrineOffer === undefined, 'never a third');
  }
  // The second seat's view: its own offer as side 0.
  {
    const v = at(battle('voss', 'kade', 'dt-seat'), TALENT_FIRST_TICKS);
    // Side 1 is a computer here and has taken its talent already; side 0's offer is open.
    const view = seatView(v, 1);
    ok(json(view.players[0].doctrineTalents) === json(v.players[1].doctrineTalents) && talentOffer(view, 1) !== null, 'the other seat sees its own talents as side 0, and ours as side 1');
  }
}

function talentEffects(ok: Ok): void {
  // Hale: Unbroken and Mortar and stone on Last Stand; Masons and Staff college on the doctrine.
  {
    const s = holding('hale', ['unbroken']);
    ok(lastStandTicks(s, 0) === HALE_UNBROKEN_TICKS && lastStandTicks(battle('hale'), 0) === LAST_STAND_TICKS, `Unbroken: Last Stand holds ${HALE_UNBROKEN_TICKS} ticks (else ${LAST_STAND_TICKS})`);
    ready(s, 0, 'laststand');
    const r = processAction(s, { type: 'power', power: 'laststand', x: 0, y: 0 });
    ok(r.doctrineFx!.some(e => e.kind === 'laststand' && e.until === r.tick + HALE_UNBROKEN_TICKS), 'and the called Last Stand runs that long');
  }
  {
    const s = holding('hale', ['mortar']);
    const hq = hqOf(s, 0);
    hq.hp = Math.round(hq.hp / 2);
    const half = hq.hp;
    ready(s, 0, 'laststand');
    const r = tick(processAction(s, { type: 'power', power: 'laststand', x: 0, y: 0 }), 50);
    ok(hqOf(r, 0).hp > half, `Mortar and stone: the Command Yard mends while Last Stand holds (${half} to ${hqOf(r, 0).hp})`);
    const plain = battle('hale', null, 'dt-hale-plain');
    hqOf(plain, 0).hp = half;
    ready(plain, 0, 'laststand');
    ok(hqOf(tick(processAction(plain, { type: 'power', power: 'laststand', x: 0, y: 0 }), 50), 0).hp === half, 'and without it nothing mends');
    const after = tick(r, HALE_UNBROKEN_TICKS);
    const was = hqOf(after, 0).hp;
    ok(hqOf(tick(after, 50), 0).hp === was, 'nor once Last Stand ends');
  }
  {
    const m = holding('hale', ['unbroken', 'masons']);
    ok(Math.abs(doctrineCostMul(m, 0, 'turret') - HALE_MASONS_COST) < 1e-9 && Math.abs(doctrineCostMul(battle('hale'), 0, 'turret') - 0.8) < 1e-9, `Masons: a Gun Turret at ${HALE_MASONS_COST} of its price (else 0.8)`);
    const st = holding('hale', ['unbroken', 'staff']);
    ok(Math.abs(perksFor(st, 0)!.powerCooldownMul - HALE_STAFF_COOLDOWN) < 1e-9, `Staff college: support powers at ${HALE_STAFF_COOLDOWN} of their recharge`);
    // A fallen field General halves the doctrine, talents and all.
    const down = copy(st);
    down.players[0].generalLostAt = down.tick;
    ok(Math.abs(doctrineOf(down, 0)!.scale - 0.5) < 1e-9 && doctrineOf(down, 0)!.spec.powerCooldownMul === HALE_STAFF_COOLDOWN, 'a fallen General halves the doctrine as the talents leave it');
  }
  // Voss.
  {
    const w = holding('voss', ['workshops']);
    const pl = battle('voss', null, 'dt-voss-plain');
    for (const x of [w, pl]) {
      const hq = buildingCentre(hqOf(x, 0));
      const t0 = addUnit(x, 0, 'tank', hq.x + 4, hq.y + 4);
      t0.hp = 100;
      ready(x, 0, 'ironcolumn');
    }
    const wr = tick(processAction(w, { type: 'power', power: 'ironcolumn', x: 0, y: 0 }), 30);
    const pr = tick(processAction(pl, { type: 'power', power: 'ironcolumn', x: 0, y: 0 }), 30);
    const wg = wr.units.find(u => u.kind === 'tank')!.hp - 100;
    const pg = pr.units.find(u => u.kind === 'tank')!.hp - 100;
    ok(wg > pg && pg > 0, `Field workshops: Iron Column mends faster (${wg} against ${pg} in three seconds)`);
    const lc = holding('voss', ['longcolumn']);
    ready(lc, 0, 'ironcolumn');
    const lr = processAction(lc, { type: 'power', power: 'ironcolumn', x: 0, y: 0 });
    ok(lr.doctrineFx!.some(e => e.kind === 'ironcolumn' && e.until === lr.tick + VOSS_LONG_COLUMN_TICKS), `Long column: Iron Column lasts ${VOSS_LONG_COLUMN_TICKS} ticks (else ${IRON_COLUMN_TICKS})`);
    const f = holding('voss', ['workshops', 'foundries']);
    ok(Math.abs(doctrineCostMul(f, 0, 'tank') - VOSS_FOUNDRIES_COST) < 1e-9 && doctrineCostMul(f, 0, 'rifleman') === 1, `Heavy foundries: a Battle Tank at ${VOSS_FOUNDRIES_COST}, a Rifleman unchanged`);
    const sp = holding('voss', ['workshops', 'supply']);
    ok(perksFor(sp, 0)!.harvestMul === VOSS_SUPPLY_HARVEST && Math.abs(perksFor(battle('voss'), 0)!.harvestMul - 0.9) < 1e-9, 'Supply lines: harvesting at full speed (else 0.9)');
  }
  // Kade.
  {
    const d = holding('kade', ['deception'], 'hale');
    const c = buildingCentre(hqOf(d, 1));
    ready(d, 0, 'feint');
    const r = processAction(d, { type: 'power', power: 'feint', x: c.x, y: c.y });
    ok(feintPhantoms(d, 0) === KADE_DECEPTION_PHANTOMS && r.phantoms!.length === KADE_DECEPTION_PHANTOMS, `Grand deception: ${r.phantoms!.length} phantoms march`);
    const sh = holding('kade', ['shadows'], 'hale');
    ready(sh, 0, 'feint');
    const r2 = processAction(sh, { type: 'power', power: 'feint', x: c.x, y: c.y });
    ok(r2.phantoms!.every(p => p.until === r2.tick + KADE_SHADOWS_TICKS) && r2.phantoms!.length === FEINT_PHANTOMS, `Long shadows: phantoms last ${KADE_SHADOWS_TICKS} ticks`);
    const li = holding('kade', ['deception', 'lightning']);
    ok(Math.abs(perksFor(li, 0)!.buildSpeedMul - KADE_LIGHTNING_BUILD) < 1e-9, `Lightning: queues at ${KADE_LIGHTNING_BUILD}`);
    const te = holding('kade', ['deception', 'tempo']);
    ok(Math.abs(perksFor(te, 0)!.powerCooldownMul - KADE_TEMPO_COOLDOWN) < 1e-9, `Tempo: powers at ${KADE_TEMPO_COOLDOWN} of their recharge`);
  }
  // Ilse.
  {
    const dj = holding('ilse', ['deepjam'], 'hale');
    const c = buildingCentre(hqOf(dj, 1));
    ready(dj, 0, 'jamming');
    ok(radarJammed(processAction(dj, { type: 'power', power: 'jamming', x: c.x, y: c.y }), 1) === ILSE_DEEP_JAM_TICKS, `Deep jamming: the radar dark ${ILSE_DEEP_JAM_TICKS} ticks`);
    const wj = holding('ilse', ['widejam'], 'hale');
    ready(wj, 0, 'jamming');
    const wr = processAction(wj, { type: 'power', power: 'jamming', x: c.x, y: c.y });
    ok(jammingRadius(wj, 0) === ILSE_WIDE_JAM_RADIUS && wr.doctrineFx!.some(e => e.kind === 'jamming' && e.r === ILSE_WIDE_JAM_RADIUS), `Wide jamming: the anti-air within ${ILSE_WIDE_JAM_RADIUS} tiles is slowed`);
    const air = (Object.keys(UNITS) as UnitKind[]).find(k => UNITS[k].airRole)!;
    const aw = holding('ilse', ['deepjam', 'airwing']);
    ok(Math.abs(doctrineCostMul(aw, 0, air) - ILSE_AIRWING_COST) < 1e-9, `Air wing: aircraft at ${ILSE_AIRWING_COST} of their price`);
    const ta = holding('ilse', ['deepjam', 'turnaround']);
    ok(doctrineOf(ta, 0)!.spec.rearmMul === ILSE_TURNAROUND_REARM, `Quick turnaround: rearming at ${ILSE_TURNAROUND_REARM} of the time`);
  }
  // Every talent named, blurbed and offered exactly once.
  {
    const offered = GENERAL_IDS.flatMap(g => GENERAL_TALENTS[g].flat());
    ok(new Set(offered).size === offered.length && offered.length === Object.keys(TALENTS).length, `each of the ${offered.length} talents is offered once, by one General`);
    ok(offered.every(x => TALENTS[x].name && TALENTS[x].blurb.endsWith('.') && !/NaN|undefined/.test(TALENTS[x].blurb)), 'each has a name and a sentence');
    const leans = GENERAL_IDS.flatMap(g => GENERAL_TALENTS[g]).every(pair => CHARACTER_IDS.every(c => pair.filter(x => TALENTS[x].lean.includes(c)).length <= 1));
    ok(leans, 'no character leans to both talents of a pair');
  }
}

function talentSaves(ok: Ok): void {
  const h = holding('hale', ['unbroken'], 'voss', 'dt-save');
  const o = copy(h);
  o.players[0].doctrineOffer = o.tick;
  const back = migrateState(copy(o))!;
  ok(json(back.players[0].doctrineTalents) === json(['unbroken']) && back.players[0].doctrineOffer === o.tick, 'talents and an open offer survive a save');
  ok(json(tick(migrateState(copy(o))!, 300)) === json(tick(copy(o), 300)), 'and play on the same');
  ok(json(processAction(copy(o), { type: 'doctrineTalent', talent: 'masons' })) === json(processAction(copy(o), { type: 'doctrineTalent', talent: 'masons' })), 'a pick replays byte-identically');
  const junk = (p: unknown, offer?: unknown) => {
    const j = copy(h) as unknown as GameState;
    (j.players[0] as unknown as Record<string, unknown>).doctrineTalents = p;
    if (offer !== undefined) (j.players[0] as unknown as Record<string, unknown>).doctrineOffer = offer;
    return migrateState(j)!.players[0];
  };
  ok(junk(['deception']).doctrineTalents === undefined, 'another General\'s talent is dropped');
  ok(json(junk(['unbroken', 'mortar']).doctrineTalents) === json(['unbroken']), 'two from one pair keep the first');
  ok(json(junk(['unbroken', 'masons', 'staff']).doctrineTalents) === json(['unbroken', 'masons']), 'a third is dropped');
  ok(junk(['masons']).doctrineTalents === undefined, 'a later pair\'s talent first is dropped');
  ok(junk('x').doctrineTalents === undefined && junk([1, null]).doctrineTalents === undefined, 'junk lists are dropped');
  ok(junk(['unbroken'], 1.5).doctrineOffer === undefined && junk(['unbroken'], -2).doctrineOffer === undefined && junk(['unbroken'], 'x').doctrineOffer === undefined, 'a junk offer tick is dropped');
  ok(junk(['unbroken', 'masons'], 10).doctrineOffer === undefined, 'no offer is kept with both talents taken');
  {
    const j = copy(o);
    j.setup = { ...j.setup!, generalCommand: false };
    const m = migrateState(j)!;
    ok(m.players.every(p => p.doctrineTalents === undefined && p.doctrineOffer === undefined), 'without the command a save keeps no talent or offer');
  }
}

// ---- heroes:D3. The computer fights in its General's style -------------------------------------------

function generalStyle(ok: Ok): void {
  for (const g of GENERAL_IDS) {
    const foe: GeneralId = g === 'hale' || g === 'voss' ? 'kade' : 'hale';
    const s = battle(foe, g, `ds-${g}`);
    ok(characterOf(s, 1) === DOCTRINE_LEAN[g], `with the command on, a computer under ${GENERALS[g].name} fights as a ${DOCTRINE_LEAN[g]}`);
    ok(characterOf(s, 0) === null, 'side 0, played by a person, has no character');
  }
  ok(json(DOCTRINE_LEAN) === json({ hale: 'bulwark', voss: 'steady', kade: 'striker', ilse: 'hunter', marlow: 'builder', reyes: 'bulwark' }), 'Hale Bulwark, Voss Steady, Kade Striker, Ilse Hunter; Marlow Builder, Reyes Bulwark (D6)');
  {
    const picked = battle('voss', 'kade', 'ds-pick', { characters: true, commanders: [null, 'builder'] } as Partial<SkirmishSetup>);
    ok(characterOf(picked, 1) === 'builder', 'a lobby pick for the seat still wins');
    const offC = battle('voss', 'kade', 'ds-off', { generalCommand: false });
    ok(characterOf(offC, 1) === null, 'without the command and without characters: no character');
    const offChar = battle('voss', 'kade', 'ds-offc', { generalCommand: false, characters: true });
    ok(characterOf(offChar, 1) === characterForSeed(offChar.seedText, 1), 'without the command, characters draw from the seed as before');
  }
  // The army leans to the doctrine's cheaper kinds.
  {
    const choices: [UnitKind, number][] = [['rifleman', 10], ['tank', 10], ['flametank', 10], ['buggy', 10]];
    const v = battle('kade', 'voss', 'ds-mix-voss', { factions: ['ashen', 'meridian'] } as Partial<SkirmishSetup>);
    const m = characterMix(v, 1, choices);
    ok(m[1][1] === 10 * DOCTRINE_MIX_LEAN && m[2][1] === 10 * DOCTRINE_MIX_LEAN && m[0][1] === 10 && m[3][1] === 10, `Voss (Steady) weights Battle and Flame Tanks by ${DOCTRINE_MIX_LEAN}, nothing else`);
    const air = (Object.keys(UNITS) as UnitKind[]).find(k => UNITS[k].airRole)!;
    const i = battle('hale', 'ilse', 'ds-mix-ilse');
    const mi = characterMix(i, 1, [[air, 10], ['rifleman', 10]]);
    ok(mi[0][1] === 10 * DOCTRINE_MIX_LEAN && mi[1][1] === 10, 'Ilse weights aircraft by it too');
    const off = battle('kade', 'voss', 'ds-mix-off', { generalCommand: false });
    ok(characterMix(off, 1, choices) === choices, 'without the command the mix is the same array');
  }
  // The computer picks its talents by its character.
  {
    const k = at(battle('hale', 'kade', 'ds-pick-kade'), TALENT_FIRST_TICKS);
    ok(json(k.players[1].doctrineTalents) === json([computerTalent(k, 1, GENERAL_TALENTS.kade[0])]) && k.players[1].doctrineTalents![0] === 'deception', 'Kade, a Striker, takes Grand deception at once');
    ok(k.players[1].doctrineOffer === undefined, 'and leaves no offer open');
    const h = at(battle('kade', 'hale', 'ds-pick-hale'), TALENT_FIRST_TICKS);
    ok(hasTalent(h, 1, 'mortar'), 'Hale, a Bulwark, takes Mortar and stone');
    const hs = at(battle('kade', 'hale', 'ds-pick-hs', { characters: true, commanders: [null, 'striker'] } as Partial<SkirmishSetup>), TALENT_FIRST_TICKS);
    ok(hasTalent(hs, 1, 'unbroken'), 'a Hale picked as a Striker takes Unbroken');
  }
  // Fixed lines: the start, the first wave, the General's fall.
  {
    const s = battle('voss', 'kade', 'ds-lines');
    ok(s.log.some(e => e.text === GENERAL_LINES.kade.start), `the start: "${GENERAL_LINES.kade.start}"`);
    ok(!s.log.some(e => e.text === GENERAL_LINES.voss.start), 'a person\'s own General says nothing');
    ok(battle('voss', 'kade', 'ds-lines').log.filter(e => e.text === GENERAL_LINES.kade.start).length === 1, 'once, the same every time');
    ok(!battle('voss', 'kade', 'ds-lines-off', { generalCommand: false }).log.some(e => e.text === GENERAL_LINES.kade.start), 'and never without the command');
    const w = copy(s);
    w.ai[1] = { ...w.ai[1], wave: 1 };
    const w1 = tick(w, 1);
    ok(w1.log.filter(e => e.text === GENERAL_LINES.kade.wave).length === 1, 'its first wave: the General\'s line');
    ok(tick(w1, 20).log.filter(e => e.text === GENERAL_LINES.kade.wave).length === 1, 'once only');
    const f = battle('voss', 'kade', 'ds-fall', { generals: true });
    const hq = buildingCentre(hqOf(f, 1));
    const gen = addUnit(f, 1, 'general', hq.x + 4, hq.y + 4);
    const up = tick(f, 2);
    ok(up.players[1].generalUnit === gen.id, 'the computer\'s field General takes command');
    const down = copy(up);
    down.units = down.units.filter(u => u.id !== gen.id);
    const fell = tick(down, 1);
    ok(fell.players[1].generalLostAt !== undefined && fell.log.some(e => e.text === GENERAL_LINES.kade.fallen), `its fall: "${GENERAL_LINES.kade.fallen}"`);
  }
}

/** Fingerprints of whole computer battles with doctrines (characters on in one) but the command off, recorded before D2 and D3. */
// Re-recorded 2026-12-25 when F2 and F3 (the field General's rank and morale, behind setup.generals, which
// these battles have on) changed them. The same two battles on the F2 branch, which has no D2 or D3, give
// exactly these prints, so D2 and D3 still change nothing without the command.
const OFF_PRINTS: Record<string, string> = { hale: '47650578', voss: 'b5121df' };

function offUnchanged(ok: Ok): void {
  for (const [a, b, ch] of [['hale', 'kade', true], ['voss', 'ilse', false]] as const) {
    const army = (x: string) => (x === 'kade' || x === 'ilse' ? 'ashen' : 'meridian');
    let s = createInitialState(`dt-off-${a}`, `dt-off-${a}`, {
      seed: `dt-off-${a}`,
      createdAt: 0,
      difficulty: 'hard',
      autopilot: true,
      setup: { ...DEFAULT_SETUP, factions: [army(a), army(b)], generalPicks: [a, b], generals: true, characters: ch, generalCommand: false, swiftAir: false },
    } as never);
    for (let t = 0; t < 6000 && s.winner === null; t += 50) s = processAction(s, { type: 'tick', n: 50 });
    ok(statePrint(s) === OFF_PRINTS[a], `without the command a ${GENERALS[a].name} battle${ch ? ' with characters' : ''} plays exactly as before D2 and D3 (${statePrint(s)})`);
    ok(s.players.every(p => p.doctrineTalents === undefined && p.doctrineOffer === undefined), 'and no side holds a talent');
  }
}

// ---- heroes:D4. Rivalries and intercepted orders (rivals.ts) ------------------------------------------

/** A working Intelligence Centre (and the power for it) for side o beside its Command Yard. */
function intel(s: GameState, o: Owner): void {
  const hq = hqOf(s, o);
  addBuilding(s, o, 'power', hq.x + 4, hq.y + 5, -100);
  addBuilding(s, o, 'power', hq.x - 4, hq.y + 5, -100);
  addBuilding(s, o, 'intelcentre', hq.x, hq.y + 9, -100);
}

function rivalries(ok: Ok): void {
  ok(GENERAL_IDS.every(g => GENERAL_RIVALS[GENERAL_RIVALS[g]] === g && GENERAL_RIVALS[g] !== g), 'every General has one rival, and the rivalry runs both ways');
  ok(GENERAL_IDS.every(g => GENERAL_FACTION[GENERAL_RIVALS[g]] !== GENERAL_FACTION[g]), "each rival serves the other army");
  const s = battle('hale', 'kade', 'dr-rival', { generals: true });
  ok(rivals(s, 0, 1) && rivals(s, 1, 0), 'Hale and Kade are rivals');
  ok(!rivals(battle('hale', 'ilse', 'dr-norival', { generals: true }), 0, 1), 'Hale and Ilse are not');
  // Killing the rival's field General: ours ready now, theirs set back.
  s.powers![0].laststand = 2000;
  s.powers![1].feint = 900;
  const k = copy(s);
  rivalKill(k, 0, 1);
  ok(k.powers![0].laststand === 0, "Hale's Last Stand is ready at once");
  ok(k.powers![1].feint === 900 + DOCTRINE_RIVAL_SETBACK, `Kade's Feint set back ${DOCTRINE_RIVAL_SETBACK / 10} seconds`);
  ok(k.log.some(l => l.text.startsWith('General Hale has beaten his old rival')), 'the victor is told');
  const lost = copy(s);
  rivalKill(lost, 1, 0);
  ok(lost.log.some(l => l.text.startsWith('Our field General has fallen to General Kade')) && lost.powers![0].laststand === 2000 + DOCTRINE_RIVAL_SETBACK, 'and the loser, his power set back');
  const n = copy(battle('hale', 'ilse', 'dr-norival', { generals: true }));
  n.powers![0].laststand = 2000;
  rivalKill(n, 0, 1);
  ok(n.powers![0].laststand === 2000, 'not rivals: nothing');
  // Through the fight itself: a tank kills Kade's field General.
  const f = copy(s);
  const hq1 = buildingCentre(hqOf(f, 1));
  const gen = addUnit(f, 1, 'general', hq1.x + 5, hq1.y + 5);
  gen.hp = 5;
  const tank = addUnit(f, 0, 'tank', hq1.x + 5, hq1.y + 8);
  tank.order = { type: 'attack', target: gen.id };
  let r = f;
  for (let i = 0; i < 80 && r.units.some(u => u.id === gen.id && u.hp > 0); i++) r = processAction(r, { type: 'tick' });
  ok(!r.units.some(u => u.id === gen.id && u.hp > 0), 'the tank kills him');
  ok(r.powers![0].laststand === 0 && r.powers![1].feint! > 900, 'and the rivalry pays out in the battle');
  const off = battle('hale', 'kade', 'dr-rival-off', { generals: true, generalCommand: false });
  ok(!rivals(off, 0, 1), 'without the command, no rivalry');
}

function intercepts(ok: Ok): void {
  const s = battle('voss', 'kade', 'dr-plan', { generals: true });
  const hq1 = buildingCentre(hqOf(s, 1));
  const enemy = s.buildings.filter(b => b.owner === 0);
  const wave = [0, 1, 2, 3].map(i => addUnit(s, 1, 'rifleman', hq1.x + i * 0.4, hq1.y + 3));
  ok(DOCTRINE_COMMITTED.includes('feint') && DOCTRINE_COMMITTED.includes('jamming') && !DOCTRINE_COMMITTED.includes('laststand'), 'aimed powers are committed; instant ones are not');
  // Too early: nothing.
  const early = copy(s);
  early.powers![1].feint = DOCTRINE_COMMIT_TICKS + 50;
  doctrinePlan(early, 1, hq1, enemy, [], wave, null);
  ok(early.players[1].sigPlan === undefined, `more than ${DOCTRINE_COMMIT_TICKS / 10} seconds from ready: nothing committed`);
  // A minute out: committed, not called.
  const a = copy(s);
  a.powers![1].feint = DOCTRINE_COMMIT_TICKS - 100;
  doctrinePlan(a, 1, hq1, enemy, [], wave, null);
  const plan = a.players[1].sigPlan!;
  ok(!!plan && plan.power === 'feint' && plan.at === a.tick + DOCTRINE_COMMIT_TICKS && a.phantoms === undefined, 'a minute ahead it commits the Feint to a point, and calls nothing yet');
  ok(plan.read === 0 && !a.log.some(l => /^Intercepted orders/.test(l.text)), 'nobody reads it without an Intelligence Centre');
  // An Intelligence Centre reads it.
  const b = copy(s);
  intel(b, 0);
  b.powers![1].feint = DOCTRINE_COMMIT_TICKS - 100;
  doctrinePlan(b, 1, hq1, b.buildings.filter(x => x.owner === 0), [], wave, null);
  ok((b.players[1].sigPlan!.read & 1) === 1, 'a working Intelligence Centre reads it at once');
  ok(b.log.some(l => /^Intercepted orders: General Kade will call Feint/.test(l.text) && /It is a Feint/.test(l.text)), 'and names it: a Feint');
  ok(plansReadBy(b, 0).length === 1 && plansReadBy(b, 1).length === 0, 'the point is marked for the reader alone');
  ok(seatView(b, 1).players[0].sigPlan!.read === 2, 'the seat view swaps who read it');
  // One built later reads it within a second.
  const late = copy(a);
  intel(late, 0);
  const l2 = tick(late, 20);
  ok((l2.players[1].sigPlan!.read & 1) === 1, 'an Intelligence Centre working later reads it before the call');
  // The hour comes: called at the committed point; its phantoms fool nobody who read it.
  let c = tick(b, DOCTRINE_COMMIT_TICKS);
  ok(c.powers![1].feint === 0 && c.players[1].sigPlan !== undefined, 'by its hour the power is ready, the plan still held');
  doctrinePlan(c, 1, hq1, c.buildings.filter(x => x.owner === 0), [], wave, null);
  ok(c.players[1].sigPlan === undefined && (c.phantoms?.length ?? 0) > 0, 'then it calls the Feint');
  ok(c.phantoms!.every(ph => ph.named === 1 && phantomSeenThrough(c, ph, 0)), 'and every phantom is known for one by the side that read it');
  const unread = tick(a, DOCTRINE_COMMIT_TICKS);
  doctrinePlan(unread, 1, hq1, enemy, [], wave, null);
  ok((unread.phantoms?.length ?? 0) > 0 && unread.phantoms!.every(ph => ph.named === undefined && !phantomSeenThrough(unread, ph, 0)), 'unread, the phantoms fool as before');
  // A plan never called is given up.
  const stale = copy(a);
  stale.powers![1].feint = 99999;
  const st = tick(stale, DOCTRINE_COMMIT_TICKS + DOCTRINE_PLAN_GRACE + 20);
  ok(st.players[1].sigPlan === undefined, 'a plan not called by its hour and the grace after is given up');
  // Saves.
  const m = migrateState(copy(b))!;
  ok(json(m.players[1].sigPlan) === json(b.players[1].sigPlan), 'a save keeps the plan');
  const cm = migrateState(copy(c))!;
  ok(cm.phantoms!.every(ph => ph.named === 1), 'and who knows the phantoms');
  const junk = copy(b) as unknown as { players: Record<string, unknown>[] };
  junk.players[1].sigPlan = { power: 'laststand', x: 1, y: 1, at: 5, read: 1 };
  junk.players[0].sigPlan = { power: 'ironcolumn', x: -1, y: 1, at: 5, read: 1 };
  const j = migrateState(junk as never)!;
  ok(j.players[1].sigPlan === undefined && j.players[0].sigPlan === undefined, "another General's power, or a point off the map, is dropped");
  const off = copy(b);
  off.setup = { ...off.setup!, generalCommand: false };
  ok(migrateState(off)!.players.every(p => p.sigPlan === undefined), 'without the command, plans are dropped');
}

// ---- heroes:D6. Two more Generals: Marlow and Reyes ---------------------------------------------------

/** Fingerprints of whole computer battles with Generals on, a computer seat's doctrine left to the seed, the command off: recorded before D6. */
const DRAWN_PRINTS: Record<string, string> = { 'gf-gendrawn-0': '670bf22e', 'gf-gendrawn-1': '29a2b8bd' };

function newGenerals(ok: Ok): void {
  ok(GENERAL_IDS.length === 6 && json(ORIGINAL_GENERAL_IDS) === json(GENERAL_IDS.slice(0, 4)), 'six Generals; the original four first, in their old order');
  ok(GENERAL_FACTION.marlow === 'meridian' && GENERAL_FACTION.reyes === 'ashen', 'Marlow serves the Meridian Corps, Reyes the Ashen Combine');
  ok(DOCTRINE_POWER.marlow === 'airlift' && DOCTRINE_POWER.reyes === 'ambush' && DOCTRINE_POWERS.includes('airlift') && DOCTRINE_POWERS.includes('ambush'), 'their signatures: the Airlift and the Ambush');
  ok(GENERAL_RIVALS.marlow === 'reyes' && GENERAL_RIVALS.reyes === 'marlow', 'and they are rivals');
  ok(DOCTRINE_COMMITTED.includes('airlift') && !DOCTRINE_COMMITTED.includes('ambush'), 'the computer commits its Airlift ahead; the Ambush answers the moment');
  // The draw: without the command, always one of the original four, exactly as the old draw.
  let drawnNew = 0;
  let same = 0;
  for (let i = 0; i < 40; i++) {
    const seed = `dd-draw-${i}`;
    const off = createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...BASE, factions: ['meridian', i % 2 ? 'ashen' : 'meridian'], generals: true } });
    const g = off.players[1].general!;
    // The old draw, by hand: the original four of the seat's army, one seeded pick.
    const own = ORIGINAL_GENERAL_IDS.filter(x => GENERAL_FACTION[x] === (i % 2 ? 'ashen' : 'meridian'));
    const r = next((off.rngSeed ^ 0x47454e52) | 0);
    if (g === own[Math.floor(r.value * own.length)]) same++;
    const on = createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...BASE, factions: ['meridian', i % 2 ? 'ashen' : 'meridian'], generals: true, generalCommand: true } });
    if (on.players[1].general === 'marlow' || on.players[1].general === 'reyes') drawnNew++;
  }
  ok(same === 40, `without the command, 40 seeds of 40 draw exactly the old draw's General (${same})`);
  ok(drawnNew > 0, `with the command, Marlow and Reyes join the draw (${drawnNew} of 40)`);
  // Their doctrines.
  const m = battle('marlow', 'reyes', 'dd-docs');
  ok(Math.abs(doctrineCostMul(m, 0, 'hauler') - 0.75) < 1e-9 && Math.abs(perksFor(m, 0)!.harvestMul - GENERALS.marlow.harvestMul) < 1e-9, 'Marlow: haulers at 0.75, harvesting faster');
  ok(Math.abs(doctrineCostMul(m, 1, 'rifleman') - 0.85) < 1e-9 && doctrineCostMul(m, 1, 'medic') === 1 && Math.abs(perksFor(m, 1)!.powerCooldownMul - 0.9) < 1e-9, 'Reyes: Riflemen at 0.85 (not Medics), powers sooner');
  ok(m.powers![0].airlift === DOCTRINE_FIRST_CHARGE && m.powers![1].ambush === DOCTRINE_FIRST_CHARGE, 'with the command each holds its signature');
  ok(GENERAL_TALENTS.marlow.flat().every(t => !!TALENTS[t]) && GENERAL_TALENTS.reyes.flat().every(t => !!TALENTS[t]) && !!GENERAL_LINES.marlow.start && !!GENERAL_LINES.reyes.fallen, 'each has two pairs of talents and three lines');
}

function airlift(ok: Ok): void {
  const s = battle('marlow', 'kade', 'dd-airlift');
  const hq0 = buildingCentre(hqOf(s, 0));
  const hq1 = buildingCentre(hqOf(s, 1));
  ready(s, 0, 'airlift');
  const mid = { x: Math.round((hq0.x + hq1.x) / 2) + 0.5, y: Math.round((hq0.y + hq1.y) / 2) + 0.5 };
  s.explored = '1'.repeat(s.mapW * s.mapH);
  ok(processAction(s, { type: 'power', power: 'airlift', x: mid.x, y: mid.y }) === s && powerProblem(s, 0, 'airlift', mid.x, mid.y) === 'No troops at home to fly', 'no troops at home: refused');
  const troops = [0, 1, 2, 3, 4, 5, 6, 7].map(i => addUnit(s, 0, i % 2 ? 'tank' : 'rifleman', hq0.x + 3 + (i % 4), hq0.y + 3 + Math.floor(i / 4)));
  const hauler = addUnit(s, 0, 'hauler', hq0.x - 3, hq0.y + 3);
  const gen = addUnit(s, 0, 'general', hq0.x - 3, hq0.y - 3);
  const far = addUnit(s, 0, 'rifleman', hq0.x + AIRLIFT_GATHER + 6, hq0.y);
  ok(airliftTroops(s, 0).length === AIRLIFT_UNITS && !airliftTroops(s, 0).some(u => u.id === hauler.id || u.id === gen.id || u.id === far.id), `${AIRLIFT_UNITS} troops are picked; never a hauler, the General, or one far from home`);
  ok(powerProblem(s, 0, 'airlift', hq1.x, hq1.y) === 'Too close to enemy structures for the Airlift', 'too close to enemy structures: refused');
  const dark = copy(s);
  dark.explored = '0'.repeat(dark.mapW * dark.mapH);
  ok(powerProblem(dark, 0, 'airlift', mid.x, mid.y) === 'The Airlift needs ground you have scouted', 'unscouted ground: refused');
  const a = processAction(s, { type: 'power', power: 'airlift', x: mid.x, y: mid.y });
  const flown = troops.filter(u => dist(a.units.find(v => v.id === u.id)!.x, a.units.find(v => v.id === u.id)!.y, mid.x, mid.y) < 5);
  ok(flown.length === AIRLIFT_UNITS, `${AIRLIFT_UNITS} troops are flown to the point at once`);
  ok(dist(a.units.find(u => u.id === hauler.id)!.x, a.units.find(u => u.id === hauler.id)!.y, mid.x, mid.y) > 10, 'the hauler stays home');
  ok(new Set(flown.map(u => { const v = a.units.find(w => w.id === u.id)!; return `${Math.floor(v.x)},${Math.floor(v.y)}`; })).size === flown.length, 'each on his own tile');
  ok(a.log.some(l => /Airlift! 6 of our troops have been flown in/.test(l.text)) && a.powers![0].airlift! > 0, 'announced, and the power recharges');
  // Talents.
  const heavy = holding('marlow', ['heavylift'], 'kade');
  ok(airliftUnits(heavy, 0) === MARLOW_HEAVY_LIFT && airliftUnits(s, 0) === AIRLIFT_UNITS, `Heavy lift: ${MARLOW_HEAVY_LIFT} troops (else ${AIRLIFT_UNITS})`);
  const hot = holding('marlow', ['hotlanding'], 'kade');
  ok(airliftGap(hot, 0) === MARLOW_HOT_GAP && airliftGap(s, 0) === AIRLIFT_ENEMY_GAP, `Hot landing: within ${MARLOW_HOT_GAP} tiles of enemy structures (else ${AIRLIFT_ENEMY_GAP})`);
  const dep = holding('marlow', ['heavylift', 'depots'], 'kade');
  ok(Math.abs(doctrineCostMul(dep, 0, 'hauler') - MARLOW_DEPOTS_COST) < 1e-9, `Depots: haulers at ${MARLOW_DEPOTS_COST}`);
  const qm = holding('marlow', ['heavylift', 'quartermaster'], 'kade');
  ok(Math.abs(perksFor(qm, 0)!.harvestMul - MARLOW_QUARTERMASTER_HARVEST) < 1e-9, `Quartermaster: harvesting at ${MARLOW_QUARTERMASTER_HARVEST}`);
  // The computer: with its wave out and troops at home, it flies them in behind the wave.
  const c = battle('voss', 'marlow', 'dd-airlift-ai');
  const c1 = buildingCentre(hqOf(c, 1));
  const c0 = buildingCentre(hqOf(c, 0));
  [0, 1, 2, 3].map(i => addUnit(c, 1, 'rifleman', c1.x + 3 + i, c1.y + 3));
  const wave = [0, 1, 2].map(i => addUnit(c, 1, 'tank', c0.x + (c1.x > c0.x ? 18 : -18), c0.y + i));
  const at = doctrineAim(c, 1, c1, c.buildings.filter(b => b.owner === 0), [], wave, null);
  ok(!!at && !c.buildings.some(b => b.owner === 0 && distToBuilding(at.x, at.y, b) <= AIRLIFT_ENEMY_GAP), 'the computer aims its Airlift behind its wave, clear of the enemy');
  ok(doctrineAim(c, 1, c1, c.buildings.filter(b => b.owner === 0), [], [], null) === null, 'and waits with no wave out');
}

function ambush(ok: Ok): void {
  const s = battle('reyes', 'voss', 'dd-ambush');
  const hq0 = buildingCentre(hqOf(s, 0));
  const pt = { x: hq0.x + 8, y: hq0.y + 8 };
  const man = addUnit(s, 0, 'rifleman', pt.x + 1, pt.y);
  const tankOurs = addUnit(s, 0, 'tank', pt.x, pt.y + 1);
  const out = addUnit(s, 0, 'rifleman', pt.x + 20, pt.y);
  const foe = addUnit(s, 1, 'tank', pt.x - 2, pt.y);
  ready(s, 0, 'ambush');
  ok(ambushDamageMul(s, man) === 1 && ambushSpeedMul(s, foe) === 1, 'before it: nothing');
  const a = processAction(s, { type: 'power', power: 'ambush', x: pt.x, y: pt.y });
  const byId = (x: GameState, id: number) => x.units.find(u => u.id === id)!;
  ok(a.doctrineFx!.some(e => e.kind === 'ambush' && e.owner === 0 && e.r === POWERS.ambush.radius && e.until === a.tick + REYES_AMBUSH_TICKS), `laid for ${REYES_AMBUSH_TICKS / 10} seconds over ${POWERS.ambush.radius} tiles`);
  ok(ambushDamageMul(a, byId(a, man.id)) === AMBUSH_DAMAGE, `our infantry inside deal ${AMBUSH_DAMAGE} times the damage`);
  ok(ambushDamageMul(a, byId(a, tankOurs.id)) === 1 && ambushDamageMul(a, byId(a, out.id)) === 1, 'not our vehicles, nor infantry outside it');
  ok(ambushSpeedMul(a, byId(a, foe.id)) === AMBUSH_SLOW && ambushSpeedMul(a, byId(a, man.id)) === 1, `the enemy inside moves at ${AMBUSH_SLOW} of his speed; we do not`);
  ok(!a.log.some(l => l.to === 1) && !ambushKnown(a, a.doctrineFx![0], 1), 'the enemy is not told, and does not know of it');
  // Measured: the enemy tank marching through it.
  const march = (x: GameState) => {
    const y = processAction(x, { type: 'tick', n: 1 });
    const m = copy(y);
    byId(m, foe.id).order = { type: 'move', x: pt.x + 6, y: pt.y };
    const x0 = byId(m, foe.id).x;
    return byId(tick(m, 20), foe.id).x - x0;
  };
  const plainMarch = march(copy(s));
  const slowMarch = march(copy(a));
  ok(slowMarch < plainMarch * 0.85, `measured: the tank covers ${slowMarch.toFixed(2)} tiles inside it against ${plainMarch.toFixed(2)}`);
  // An enemy Spy in reach finds it: told, marked, and no longer slowed.
  const f = copy(a);
  const spy = addUnit(f, 1, 'spy', pt.x + 2, pt.y + 2);
  spy.hero = { level: 1, xp: 0, abilityCd: 0 };
  spy.stance = 'hold';
  const found = tick(f, 20);
  const e = found.doctrineFx!.find(x => x.kind === 'ambush')!;
  ok(ambushKnown(found, e, 1), 'an enemy Spy in reach finds the ambush');
  ok(ambushSpeedMul(found, byId(found, foe.id)) === 1, 'and its units pass unslowed');
  const sv = seatView(found, 1).doctrineFx!.find(x => x.kind === 'ambush')!;
  ok(sv.owner === 1 && sv.known === 1, 'the seat view swaps who found it');
  // Talents.
  const kz = holding('reyes', ['killzone'], 'voss');
  ok(ambushRadius(kz, 0) === REYES_KILLZONE_RADIUS && ambushRadius(s, 0) === POWERS.ambush.radius, `Killing ground: ${REYES_KILLZONE_RADIUS} tiles`);
  const lw = holding('reyes', ['longwait'], 'voss');
  ok(ambushTicks(lw, 0) === REYES_LONG_WAIT_TICKS, `Long wait: ${REYES_LONG_WAIT_TICKS / 10} seconds`);
  const mi = holding('reyes', ['killzone', 'militia'], 'voss');
  ok(Math.abs(doctrineCostMul(mi, 0, 'rifleman') - REYES_MILITIA_COST) < 1e-9, `Militia: Riflemen at ${REYES_MILITIA_COST}`);
  const nw = holding('reyes', ['killzone', 'networks'], 'voss');
  ok(Math.abs(perksFor(nw, 0)!.powerCooldownMul - REYES_NETWORKS_COOLDOWN) < 1e-9, `Networks: powers at ${REYES_NETWORKS_COOLDOWN} of their recharge`);
  // The computer springs it where its base is pressed, with its infantry there.
  const c = battle('voss', 'reyes', 'dd-ambush-ai');
  const c1 = buildingCentre(hqOf(c, 1));
  const foes = [0, 1, 2].map(i => addUnit(c, 0, 'tank', c1.x + 4 + i, c1.y + 4));
  ok(doctrineAim(c, 1, c1, c.buildings.filter(b => b.owner === 0), foes, [], c1) === null, 'with no infantry of its own there it waits');
  [0, 1].map(i => addUnit(c, 1, 'rifleman', c1.x + 2 + i, c1.y + 2));
  const at = doctrineAim(c, 1, c1, c.buildings.filter(b => b.owner === 0), foes, [], c1);
  ok(!!at && at.x === c1.x && at.y === c1.y, 'with two infantry there and three enemies pressing, it springs the Ambush there');
  // Saves.
  const m = migrateState(copy(found))!;
  ok(json(m.doctrineFx) === json(found.doctrineFx), 'a save keeps the ambush and who found it');
  const junk = copy(found) as unknown as { doctrineFx: Record<string, unknown>[] };
  junk.doctrineFx[0].known = -1;
  ok(migrateState(junk as never)!.doctrineFx === undefined, 'a junk one is dropped');
}

function drawUnchanged(ok: Ok): void {
  for (const [seed, print] of Object.entries(DRAWN_PRINTS)) {
    const got = playPrint(() => createInitialState(seed, seed, { seed, createdAt: 0, autopilot: true, setup: { ...DEFAULT_SETUP, factions: ['meridian', 'ashen'], generals: true, heroes: true, swiftAir: false } } as never), 6000);
    ok(got === print, `Generals on, the command off, a computer seat left to the seed (${seed}): the battle plays exactly as before D6 (${got})`);
  }
}

function newGeneralsBattle(ok: Ok): void {
  const setup = { ...DEFAULT_SETUP, factions: ['meridian', 'ashen'], generalPicks: ['marlow', 'reyes'], generals: true, generalCommand: true, infantryCommand: true };
  const used = new Set<string>();
  let s = createInitialState('dd-war', 'dd-war', { seed: 'dd-war', createdAt: 0, difficulty: 'hard', autopilot: true, setup } as never);
  let last = [s.powers![0].airlift, s.powers![1].ambush];
  for (let t = 0; t < 14000 && s.winner === null; t += 50) {
    s = processAction(s, { type: 'tick', n: 50 });
    const now = [s.powers![0].airlift, s.powers![1].ambush];
    if ((now[0] ?? 0) > (last[0] ?? 0) + 100) used.add('airlift');
    if ((now[1] ?? 0) > (last[1] ?? 0) + 100) used.add('ambush');
    last = now;
  }
  ok(used.size >= 1, `in a whole computer battle Marlow and Reyes call their signatures (${[...used].join(', ') || 'none'})`);
  const play = (n: number, saveAt = -1) => {
    let x = createInitialState('dd-rp', 'dd-rp', { seed: 'dd-rp', createdAt: 0, autopilot: true, setup } as never);
    for (let done = 0; done < n; done += 500) {
      if (done === saveAt) x = migrateState(copy(x))!;
      x = tick(x, 500);
    }
    return x;
  };
  const a = play(6000);
  ok(json(a) === json(play(6000, 3000)), 'a battle under Marlow and Reyes replays byte-identically through a save');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Doctrine Generals: the setup toggle', setups],
  ['Doctrine Generals: grant, charge and refusals', quiet(grantAndCharge)],
  ['Doctrine Generals: Last Stand', quiet(lastStand)],
  ['Doctrine Generals: Iron Column', quiet(ironColumn)],
  ['Doctrine Generals: the Feint', quiet(feint)],
  ['Doctrine Generals: Radar Jamming', quiet(jamming)],
  ['Doctrine Generals: saves and replay', quiet(savesAndReplay)],
  ['Doctrine Generals: the computer', computer],
  ['Doctrine talents: milestones and the pick', quiet(talentMilestones)],
  ['Doctrine talents: every talent\'s effect', quiet(talentEffects)],
  ['Doctrine talents: saves and replay', quiet(talentSaves)],
  ["Doctrine Generals: the computer in its General's style", quiet(generalStyle)],
  ['Doctrine Generals: battles without the command unchanged', offUnchanged],
  ['Doctrine rivals: the rivalry pays out', quiet(rivalries)],
  ['Doctrine rivals: intercepted orders', quiet(intercepts)],
  ['Doctrine Generals D6: Marlow and Reyes, and the draw', quiet(newGenerals)],
  ['Doctrine Generals D6: the Airlift', quiet(airlift)],
  ['Doctrine Generals D6: the Ambush', quiet(ambush)],
  ['Doctrine Generals D6: the draw unchanged without the command', drawUnchanged],
  ['Doctrine Generals D6: whole battles and replay', newGeneralsBattle],
];

