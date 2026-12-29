/**
 * Prisoners (fireline-heroes-design.md G0.5) and their first user, the field General captured, not
 * killed (F6). Its sections run inside scripts/drive.ts and count in its totals.
 *
 * A General falling within PRISON_TAKE_RANGE of enemy infantry with no friend within PRISON_ALONE_RANGE
 * is held in the captor's nearest Barracks or Command Yard and talks; he walks free when it is destroyed
 * or taken, or a Commando gets in; a replacement gives him up. The hero API (takePrisoner on a hero, for
 * A2 and C6); saves, seat views and replay; the computer's raid, Commando and patience; whole battles;
 * and nothing anywhere Generals are off.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { holdReplacement } from '../src/sim/aiPrisoners';
import { buildingCentre } from '../src/sim/grid';
import { generalOf } from '../src/sim/generals';
import { generalHeld, prisonFor, rescue, takePrisoner, takenOnFall } from '../src/sim/prisoners';
import {
  BUILDINGS,
  GENERAL_REPLACE_TICKS,
  PRISON_AI_WAIT,
  PRISON_ALONE_RANGE,
  PRISON_FREED_HP,
  PRISON_RAID_EVERY,
  PRISON_TAKE_RANGE,
  type BuildingKind,
  type Owner,
  type SkirmishSetup,
  type UnitKind,
} from '../src/sim/rules';
import { seatView } from '../src/sim/seatView';
import { addBuilding, addUnit, createInitialState, maxHpOf, migrateState } from '../src/sim/state';
import type { Building, GameState, Unit } from '../src/sim/types';
// heroes:ransom. The Grand War ransom's sections (fireline-heroes-design.md §1.7), listed with these.
import { sections as ransomSections } from './drive-ransom';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);

function run(s: GameState, n: number): GameState {
  let x = s;
  for (let left = n; left > 0 && x.winner === null; left -= 50) x = processAction(x, { type: 'tick', n: Math.min(50, left) });
  return x;
}

/** Every computer commander switched off: these sections test the rules, not the commander. */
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

const byId = (s: GameState, id: number): Unit | undefined => s.units.find(u => u.id === id);
const bOf = (s: GameState, id: number): Building | undefined => s.buildings.find(b => b.id === id);
const told = (s: GameState, re: RegExp, to?: Owner) => s.log.some(l => re.test(l.text) && (to === undefined ? l.to === undefined : l.to === to));

/**
 * An advanced skirmish with Generals on (side 0 under Hale, so the doctrine's halving shows), open grass,
 * no units; a Barracks for side 1 near the middle and its Command Yard where it was. Side 0's General in
 * the middle (registered), at `hp`.
 */
function arena(setup: Partial<SkirmishSetup> = {}, seed = 'prisoners', person = true) {
  const s = copy(createInitialState(seed, seed, { seed, createdAt: 0, setup: { map: 'plains', tech: 'advanced', credits: 20000, generals: true, generalPicks: ['hale', null], ...setup } }));
  s.units = [];
  for (const m of s.ai) m.nextAttack = 1e9;
  s.tiles = 'g'.repeat(s.tiles.length);
  s.ore = s.ore.map(() => 0);
  const cx = Math.floor(s.mapW / 2) + 0.5;
  const cy = Math.floor(s.mapH / 2) + 0.5;
  const put = (owner: Owner, kind: BuildingKind, x: number, y: number) => addBuilding(s, owner, kind, x, y, -100);
  const bar1 = put(1, 'barracks', Math.floor(cx) + 8, Math.floor(cy) - 1);
  const bar0 = put(0, 'barracks', Math.floor(cx) - 12, Math.floor(cy) - 1);
  // The Comms Uplink lets side 0 train a General; side 1 is a person here, so it hears its own messages.
  put(0, 'power', Math.floor(cx) - 18, Math.floor(cy) + 6);
  put(0, 'uplink', Math.floor(cx) - 14, Math.floor(cy) + 6);
  if (person) s.humans = [1];
  return { s, cx, cy, bar1, bar0, put };
}

/** The arena with side 0's General registered at `hp` health and these enemy infantry beside him. */
function scene(foes: UnitKind[] = ['rifleman'], setup: Partial<SkirmishSetup> = {}, seed?: string) {
  const a = arena(setup, seed);
  const g0 = addUnit(a.s, 0, 'general', a.cx, a.cy);
  for (const [i, k] of foes.entries()) {
    const f = addUnit(a.s, 1, k, a.cx + 1.5, a.cy - 0.5 + i);
    f.stance = 'aggressive';
  }
  const s = run(a.s, 1);
  const g = byId(s, g0.id)!;
  return { ...a, s, g };
}

/** Runs until side 0's General `id` is off the field (shot), at most `max` ticks. */
function untilGone(s: GameState, id: number, max = 600): GameState {
  let x = s;
  for (let t = 0; t < max && byId(x, id); t++) x = processAction(x, { type: 'tick', n: 1 });
  return x;
}

function taken(ok: Ok): void {
  const { s, g, bar1 } = scene();
  ok(s.players[0].generalUnit === g.id && s.players[0].generalLostAt === undefined, 'the General is in command');
  const full = json(s.perks);
  byId(s, g.id)!.hp = 1;
  const a = untilGone(s, g.id);
  ok(!byId(a, g.id), 'shot down beside an enemy rifleman with no friend near');
  const p = a.prisoners?.[0];
  ok(a.prisoners?.length === 1 && p!.kind === 'general' && p!.of === 0 && p!.by === 1, 'he is taken prisoner, not killed');
  ok(p!.prison === bar1.id, "held in the captor's nearest Barracks or Command Yard (the Barracks, nearer than the Yard)");
  const c = buildingCentre(bar1);
  ok(p!.x === c.x && p!.y === c.y && p!.at === a.tick, 'the prison and the tick are recorded');
  ok(a.players[0].generalUnit === undefined && a.players[0].generalLostAt === a.tick, 'the General is gone from command; the replacement cooldown runs');
  ok(json(a.perks) !== full, 'the doctrine counts at half while he is held');
  ok(told(a, /^Our General has been taken prisoner and is held in their Barracks/), 'his side is told where he is held');
  ok(told(a, /^We have taken the enemy General prisoner: he is held in our Barracks/, 1), 'and the captor, through tell');
  const later = run(a, 20);
  ok(!told(later, /Your General has fallen/), 'never told he has fallen');
  ok(!later.effects.some(e => e.kind === 'boom' && e.at === a.tick && Math.abs(e.x - byId(s, g.id)!.x) < 0.01 && Math.abs(e.y - byId(s, g.id)!.y) < 0.01), 'and no boom where he was taken');
  ok(generalHeld(later, 0)?.id === p!.id && generalOf(later, 0) === undefined, 'generalHeld names him; no General stands');
  // Not taken: a friend near, no infantry near (a tank), a captor with nowhere to hold him.
  const cases: [string, (x: ReturnType<typeof scene>) => void][] = [
    [`a friend within ${PRISON_ALONE_RANGE} tiles`, x => void addUnit(x.s, 0, 'tank', x.cx - PRISON_ALONE_RANGE + 0.3, x.cy)],
    [
      `the enemy infantry further than ${PRISON_TAKE_RANGE} tiles`,
      x => {
        const f = x.s.units.find(u => u.owner === 1)!;
        f.x = x.cx + PRISON_TAKE_RANGE + 0.6;
      },
    ],
    [
      'the captor has no Barracks or Command Yard',
      x => {
        x.s.buildings = x.s.buildings.filter(b => b.owner !== 1);
        addBuilding(x.s, 1, 'power', x.bar1.x, x.bar1.y, -100);
      },
    ],
  ];
  for (const [why, set] of cases) {
    const x = scene();
    set(x);
    byId(x.s, x.g.id)!.hp = 1;
    const y = untilGone(x.s, x.g.id);
    ok(!byId(y, x.g.id) && !y.prisoners, `killed, not taken: ${why}`);
    const z = run(y, 2);
    ok(told(z, /Your General has fallen/), `  and told he has fallen (${why})`);
  }
  // A tank alone does not take him.
  {
    const x = scene(['tank']);
    byId(x.s, x.g.id)!.hp = 1;
    const y = untilGone(x.s, x.g.id);
    ok(!byId(y, x.g.id) && !y.prisoners, 'only infantry take a General: a tank kills him');
  }
  // A friend of his ally does count as a friend; an ally's infantry does not take him.
  ok(takenOnFall(copy(s), { ...byId(s, g.id)!, hp: 0, kind: 'rifleman' }) === false, 'takenOnFall: only a General');
}

/** A prisoner held: side 0's General in side 1's Barracks. */
function held() {
  const x = scene();
  byId(x.s, x.g.id)!.hp = 1;
  return { ...x, s: untilGone(x.s, x.g.id) };
}

function freed(ok: Ok): void {
  // The prison destroyed.
  {
    const { s, bar1 } = held();
    const full = json(createInitialState('prisoners', 'prisoners', { seed: 'prisoners', createdAt: 0, setup: { map: 'plains', tech: 'advanced', generals: true, generalPicks: ['hale', null] } }).perks);
    const d = copy(s);
    bOf(d, bar1.id)!.hp = 0;
    const a = run(d, 1);
    const g = generalOf(a, 0);
    ok(!a.prisoners && !!g, 'the prison destroyed, he walks free');
    ok(g!.hp === Math.round(maxHpOf(g!) * PRISON_FREED_HP), `at ${PRISON_FREED_HP * 100}% health`);
    const c = buildingCentre(bar1);
    ok(Math.hypot(g!.x - c.x, g!.y - c.y) < 4, 'beside the ruin');
    ok(a.players[0].generalUnit === g!.id && a.players[0].generalLostAt === undefined && json(a.perks) === full, 'in command again, the doctrine whole');
    ok(told(a, /^Our General is free: his prison was destroyed\. He takes command again\./), 'his side is told');
    ok(told(a, /^The enemy General we held has got away: his prison was destroyed\./, 1), 'and the captor');
  }
  // The prison taken.
  {
    const { s, bar1 } = held();
    const d = copy(s);
    bOf(d, bar1.id)!.owner = 0;
    const a = run(d, 1);
    ok(!a.prisoners && !!generalOf(a, 0) && told(a, /his prison was taken/), 'the prison taken, he walks free');
  }
  // A Commando gets in.
  {
    const { s, bar1, cx, cy } = held();
    const d = copy(s);
    const cmd = addUnit(d, 0, 'commando', cx - 6, cy + 3);
    cmd.hero = { level: 1, xp: 0, abilityCd: 999 };
    const a = processAction(d, { type: 'attack', ids: [cmd.id], target: bar1.id });
    ok(a !== d && byId(a, cmd.id)!.order.type === 'attack', 'a Commando is sent at the prison');
    let t = a;
    for (let i = 0; i < 400 && t.prisoners; i++) t = processAction(t, { type: 'tick', n: 1 });
    ok(!t.prisoners && !!generalOf(t, 0), 'he gets in and brings the General out (whatever his satchels)');
    ok(told(t, /^Our General is free: our Commando got him out\./) && told(t, /our Commando got him out/, 1), 'both sides are told');
    ok(bOf(t, bar1.id)!.hp > 0 && !(t.charges ?? []).length, 'the Barracks still stands, no charge set');
    ok(byId(t, cmd.id)!.order.type !== 'attack', 'and his order ends there');
    // Any other unit sent at it just shoots.
    const r = copy(s);
    const rifle = addUnit(r, 0, 'rifleman', cx + 6, cy + 3);
    const ra = run(processAction(r, { type: 'attack', ids: [rifle.id], target: bar1.id }), 100);
    ok(ra.prisoners?.length === 1, 'a rifleman sent at the prison does not get in');
    // rescue(): the hook, direct.
    const h = copy(s);
    ok(rescue(h, bOf(h, bar1.id)!, 1) === 0 && h.prisoners?.length === 1, 'rescue by the captor himself frees nobody');
    ok(rescue(h, bOf(h, bar1.id)!, 0) === 1 && !h.prisoners && !!generalOf(h, 0), 'rescue by his side frees him');
  }
  // A replacement gives him up.
  {
    const { s } = held();
    const early = processAction(s, { type: 'queue', category: 'infantry', kind: 'general' });
    ok(early === s, 'no replacement before the cooldown (the same state back)');
    const ready = run(s, GENERAL_REPLACE_TICKS);
    ok(ready.prisoners?.length === 1, 'still held after the cooldown');
    const q = processAction(ready, { type: 'queue', category: 'infantry', kind: 'general' });
    ok(q !== ready, 'a replacement may be queued');
    const a = run(q, 1);
    ok(!a.prisoners, 'queuing a replacement gives him up');
    ok(told(a, /We have trained a new General: the one they hold is given up/) && told(a, /given up the General we held/, 1), 'both sides are told');
    const b = copy(a);
    const fresh = generalOf(run(b, 1200), 0);
    ok(!!fresh, 'the replacement comes out of the Barracks');
  }
}

function talking(ok: Ok): void {
  // Side 1's General (a computer) taken by side 0: its wave due soon is given up, and its listening post found.
  const { s, cx, cy, bar0, bar1 } = arena({ generalPicks: [null, null] }, 'prisoners-talk', false);
  const g = addUnit(s, 1, 'general', cx, cy);
  const r = addUnit(s, 0, 'rifleman', cx - 1.5, cy);
  r.stance = 'aggressive';
  bOf(s, bar0.id)!.bug = 1;
  s.ai[1].nextAttack = s.tick + 1200;
  const t = run(s, 1);
  byId(t, g.id)!.hp = 1;
  const a = untilGone(t, g.id);
  ok(a.prisoners?.[0]?.of === 1 && a.prisoners[0].by === 0 && a.prisoners[0].prison === bar0.id, 'their General is held in our Barracks');
  ok(bOf(a, bar0.id)!.bug === undefined, 'he gives up their listening post in our base');
  ok(told(a, /^We have taken the enemy General prisoner: he is held in our Barracks, and he gave up a listening post in our base\./), 'we are told');
  ok(a.debriefs?.some(d => d[0] === 0 && d[1] === 1), 'and their next attack wave is shown to us (the debrief)');
  ok(told(a, /He gave up their next attack wave/), 'as the Spy taken alive gives it');
  void bar1;
}

function heroApi(ok: Ok): void {
  // takePrisoner on a hero: the API for the Ace on foot (A2) and the Commando's snatch (C6).
  const { s, cx, cy, bar1 } = arena({ heroes: true }, 'prisoners-hero');
  const ace = addUnit(s, 0, 'ace', cx, cy);
  ace.hero = { level: 3, xp: 900, abilityCd: 120, talents: 'a', marks: 7, painted: true };
  const rifle = addUnit(s, 0, 'rifleman', cx, cy + 1);
  const d = copy(s);
  ok(!takePrisoner(d, byId(d, rifle.id)!, 1), 'a plain soldier is never taken');
  ok(!takePrisoner(d, byId(d, ace.id)!, 0), 'nor by his own side');
  ok(json(d) === json(s), 'refused, nothing changes');
  ok(prisonFor(d, 1, cx, cy)?.id === bar1.id, "prisonFor: the captor's nearest Barracks or Command Yard");
  ok(takePrisoner(d, byId(d, ace.id)!, 1), 'the Ace is taken with one call');
  const p = d.prisoners![0];
  ok(p.kind === 'ace' && json(p.hero) === json({ level: 3, xp: 900, talents: 'a', marks: 7 }), "her record is held: level, xp, talents and marks");
  ok(byId(d, ace.id)!.hp === 0 && byId(d, ace.id)!.taken === true, 'she leaves the field this tick');
  const a = run(d, 1);
  ok(!byId(a, ace.id) && !a.players[0].heroFallen?.ace, 'gone without a fallen record (she is not dead)');
  ok(!run(a, 1).effects.some(e => e.kind === 'boom' && e.at === d.tick && e.x === ace.x && e.y === ace.y), 'and without a boom');
  const f = copy(a);
  bOf(f, bar1.id)!.hp = 0;
  const b = run(f, 1);
  const back = b.units.find(u => u.owner === 0 && u.kind === 'ace');
  ok(!!back && back.hero?.level === 3 && back.hero.xp === 900 && back.hero.talents === 'a' && back.hero.marks === 7 && back.hero.abilityCd === 0, 'freed, she comes back with her record');
  ok(back!.hp === Math.round(maxHpOf(back!) * PRISON_FREED_HP), 'at half health');
  // A prison chosen (the snatch carries him to a Command Yard).
  const e = copy(s);
  const yard = e.buildings.find(x => x.owner === 1 && x.kind === 'hq')!;
  ok(takePrisoner(e, byId(e, ace.id)!, 1, yard) && e.prisoners![0].prison === yard.id, 'a chosen prison is used');
  const notPrison = e.buildings.find(x => x.owner === 1 && x.kind !== 'hq' && x.kind !== 'barracks');
  if (notPrison) ok(!takePrisoner(copy(s), byId(copy(s), ace.id)!, 1, notPrison), 'never anything but a Barracks or Command Yard');
  // Recruiting her again gives her up.
  const g = copy(a);
  addUnit(g, 0, 'ace', cx + 3, cy + 3).hero = { level: 1, xp: 0, abilityCd: 0 };
  ok(!run(g, 1).prisoners, 'the same hero on the field again: the prisoner is given up');
}

function saves(ok: Ok): void {
  // As a battle against the computer (a save keeps no seats for people).
  const { s } = held();
  delete s.humans;
  const back = migrateState(copy(s))!;
  ok(json(back.prisoners) === json(s.prisoners), 'a prisoner survives a save');
  ok(json(run(back, 600)) === json(run(s, 600)), 'and plays on the same');
  const p0 = s.prisoners![0];
  const bads: [string, unknown][] = [
    ['a side that does not exist', { ...p0, of: 7 }],
    ['the same side on both ends', { ...p0, by: 0 }],
    ['a fractional prison', { ...p0, prison: 3.5 }],
    ['an unknown kind', { ...p0, kind: 'tank' }],
    ['a point off the map', { ...p0, x: -4 }],
    ['a hero without a record', { ...p0, kind: 'ace' }],
    ['a hero with a junk level', { ...p0, kind: 'ace', hero: { level: 0, xp: 5 } }],
    ['not an object', 'x'],
  ];
  for (const [why, bad] of bads) {
    const j = copy(s) as unknown as { prisoners: unknown[] };
    j.prisoners = [bad];
    ok(migrateState(j)!.prisoners === undefined, `an unsound prisoner is dropped (${why})`);
  }
  const dup = copy(s);
  dup.prisoners = [p0, p0];
  ok(migrateState(dup)!.prisoners!.length === 1, 'a repeated prisoner is kept once');
  const junk = copy(s) as unknown as { prisoners: unknown };
  junk.prisoners = 5;
  ok(migrateState(junk)!.prisoners === undefined, 'a junk list is dropped');
  const off = copy(s);
  off.setup = { ...off.setup!, generals: false };
  ok(migrateState(off)!.prisoners === undefined, 'with Generals off, a held General is dropped');
  const hero = copy(s);
  hero.prisoners = [{ ...p0, kind: 'ace', hero: { level: 2, xp: 400, talents: 'zz', marks: 99 } }];
  ok(json(migrateState(hero)!.prisoners![0].hero) === json({ level: 2, xp: 400 }), "a hero's junk talents and marks are dropped, the rest kept");
  const tk = copy(s);
  addUnit(tk, 0, 'rifleman', 5.5, 5.5).taken = true;
  ok(migrateState(tk)!.units.every(u => u.taken === undefined), 'a stray `taken` mark is dropped');
  // Seat view: side 1 sees its own prisoner as held by its side.
  const v = seatView(s, 1);
  ok(v.prisoners![0].of === 1 && v.prisoners![0].by === 0, 'the seat view swaps whose man and who holds him');
  ok(s.prisoners![0].of === 0, 'the battle itself untouched');
  // Replay.
  const again = held().s;
  delete again.humans;
  ok(json(again) === json(s), 'a capture replays byte-identically');
}

function computer(ok: Ok): void {
  // Side 1's General held by side 0; side 1's commander on.
  const make = (heroes: boolean) => {
    const { s, cx, cy, bar0 } = arena({ generalPicks: [null, null], heroes }, 'prisoners-ai', false);
    const g = addUnit(s, 1, 'general', cx, cy);
    addUnit(s, 0, 'rifleman', cx - 1.5, cy).stance = 'aggressive';
    const t = run(s, 1);
    byId(t, g.id)!.hp = 1;
    const a = untilGone(t, g.id);
    // Its army at home: six tanks by its Command Yard, and its refinery and haulers so it does not save instead.
    const yard = a.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
    for (let i = 0; i < 6; i++) addUnit(a, 1, 'tank', yard.x + 5.5 + i, yard.y + 6.5);
    a.ai[1].nextAttack = 1e9;
    return { a, bar0, yard };
  };
  {
    const { a, bar0 } = make(false);
    ok(a.prisoners?.[0]?.of === 1 && a.prisoners[0].prison === bar0.id, 'the computer General is held');
    ok(holdReplacement(a, 1), `the computer will not train a replacement for ${PRISON_AI_WAIT / 600} minutes`);
    setAutopilotAi(null, 1);
    let x = a;
    for (let i = 0; i < 20 && !x.units.some(u => u.owner === 1 && u.order.type === 'attack' && u.order.target === bar0.id); i++) x = run(x, 10);
    const raiders = x.units.filter(u => u.owner === 1 && u.order.type === 'attack' && u.order.target === bar0.id);
    ok(raiders.length >= 3 && raiders.length <= 6, `it raids the prison (${raiders.length} units)`);
    ok(x.ai[1].rescueAt === undefined || x.ai[1].rescueAt! > x.tick, 'and waits before the next raid');
    ok(x.ai[1].rescueAt! - x.tick <= PRISON_RAID_EVERY, `about every ${PRISON_RAID_EVERY / 600} minutes`);
    const later = run(x, GENERAL_REPLACE_TICKS + 50);
    ok(!later.players[1].queues.infantry.some(q => q.kind === 'general') && (later.prisoners?.length ?? 0) + (generalOf(later, 1) ? 1 : 0) >= 1, 'after the cooldown it still does not train a replacement, while it hopes');
    setAutopilotAi(() => {}, 1);
  }
  {
    // With heroes in play its Commando goes instead.
    const { a, bar0, yard } = make(true);
    const cmd = addUnit(a, 1, 'commando', yard.x + 4.5, yard.y + 8.5);
    cmd.hero = { level: 1, xp: 0, abilityCd: 0 };
    setAutopilotAi(null, 1);
    let x = a;
    for (let i = 0; i < 20 && byId(x, cmd.id)?.order.type !== 'attack'; i++) x = run(x, 10);
    const c = byId(x, cmd.id)!;
    ok(c.order.type === 'attack' && c.order.target === bar0.id, 'with heroes in play its Commando is sent at the prison');
    ok(!x.units.some(u => u.owner === 1 && u.kind === 'tank' && u.order.type === 'attack' && u.order.target === bar0.id), 'and no raid while he is on it');
    setAutopilotAi(() => {}, 1);
  }
}

/** Whole computer battles with Generals on: every prisoner sound at every look; replay; and none with Generals off. */
function battles(ok: Ok): void {
  const setup: Partial<SkirmishSetup> = { map: 'classic', tech: 'advanced', generals: true, credits: 10000 };
  let sound = true;
  let taken = 0;
  // pc-5 is a battle (plains) in which a General is taken, about minute nine.
  const runs: [string, 'plains' | 'classic'][] = [['pc-5', 'plains'], ['pr-battle-0', 'classic']];
  for (const [seed, map] of runs) {
    let s = createInitialState(seed, seed, { seed, createdAt: 0, autopilot: true, setup: { ...setup, map } });
    const seen = new Set<number>();
    while (s.winner === null && s.tick < 18000) {
      s = run(s, 100);
      for (const p of s.prisoners ?? []) {
        seen.add(p.id);
        if (p.kind !== 'general' || generalOf(s, p.of) || !bOf(s, p.prison) || s.prisoners!.filter(q => q.of === p.of).length > 1) sound = false;
      }
    }
    taken += seen.size;
  }
  ok(taken >= 1, `a General is taken prisoner in a whole computer battle (${taken})`);
  ok(sound, 'every prisoner in whole battles is sound: held in a standing prison, his side without another General');
  const play = (n: number, saveAt = -1) => {
    let x = createInitialState('pc-5', 'pc-5', { seed: 'pc-5', createdAt: 0, autopilot: true, setup: { ...setup, map: 'plains' } });
    for (let done = 0; done < n; done += 500) {
      if (done === saveAt) x = migrateState(copy(x))!;
      x = run(x, 500);
    }
    return x;
  };
  const a = play(5500);
  ok(!!a.prisoners || a.log.some(l => /taken the enemy General prisoner/.test(l.text)), 'the replayed battle holds a capture');
  ok(json(a) === json(play(5500)), 'it replays byte-identically');
  ok(json(a) === json(play(5500, 3000)), 'and through a save');
  let x = createInitialState('pr-off', 'off', { seed: 'pr-off', createdAt: 0, autopilot: true, setup: { map: 'classic', tech: 'advanced' } });
  let clean = true;
  for (let t = 0; t < 9000; t += 500) {
    x = run(x, 500);
    if ('prisoners' in x) clean = false;
  }
  ok(clean, 'Generals off: no prisoner ever appears');
  void BUILDINGS;
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Prisoners: a General taken, not killed', quiet(taken)],
  ['Prisoners: freed, rescued and given up', quiet(freed)],
  ['Prisoners: he talks', quiet(talking)],
  ['Prisoners: the hero API (A2, C6)', quiet(heroApi)],
  ['Prisoners: saves, seat views and replay', quiet(saves)],
  ['Prisoners: the computer raids, sends its Commando and waits', quiet(computer)],
  ['Prisoners: whole battles', battles],
  ...ransomSections,
];
