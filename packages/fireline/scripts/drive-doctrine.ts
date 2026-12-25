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
import { setAutopilotAi } from '../src/sim/ai';
import { columnSpeedMul, doctrineTakenMul, phantomSeenThrough, radarJammed, signatureOf } from '../src/sim/doctrine';
import { buildingCentre, dist } from '../src/sim/grid';
import { powerProblem } from '../src/sim/mission';
import {
  DEFAULT_SETUP,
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
import { addBuilding, addUnit, createInitialState, migrateState, normaliseSetup } from '../src/sim/state';
import type { GameState } from '../src/sim/types';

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
  const army = (x: (typeof GENERAL_IDS)[number] | null) => (x === 'kade' || x === 'ilse' ? 'ashen' : 'meridian');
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
    }
    ok(used.size >= 3, `whole computer battles call the signature powers (${[...used].join(', ')})`);
  }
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
];

