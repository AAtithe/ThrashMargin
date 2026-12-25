/**
 * The Ace's kill marks, painted or plain (fireline-heroes-design.md §3 A1). Its sections run inside
 * scripts/drive.ts.
 *
 * Each enemy unit she destroys adds a mark (to ACE_MARKS_MAX), carried between campaign missions. Painted,
 * with ACE_DREAD_MARKS or more, enemy ground units near her that see her waver; plain (the default) she is
 * an ordinary Tank to the enemy until three hits in ten seconds give her away. Repainting takes
 * ACE_REPAINT_TICKS standing still. Elite units and troops in their General's aura never waver; an enemy
 * Spy or Intelligence Centre sees through plain colours; the computer paints for an attack and goes for
 * an enemy Ace it knows.
 */
import { processAction } from '../src/sim/actions';
import { setAutopilotAi } from '../src/sim/ai';
import { aceLook, aceMark, ramProblem, standing, aceAi, aceFireMul, aceFocusBonus, aceHit, aceKnown, asSeen, homeFor, inDuel, kesselFate, kesselStrength, platoonOf, platoonSpeedMul, remountCost } from '../src/sim/ace';
import { ACT_TWO } from '../src/campaign/act2';
import { heroKeptBack } from '../src/sim/aiHeroes';
import { stealthSeen } from '../src/sim/sites';
import { unitSpecOf } from '../src/sim/specs';
import { buildingCentre } from '../src/sim/grid';
import { heroMaxHp, missionOutcome } from '../src/sim/mission';
import {
  ACE_RAM_SELF,
  ACE_RAM_SHARE,
  ACE_RAM_STUN_TICKS,
  ACE_STAND_AT,
  ACE_STAND_HEAL,
  ACE_STAND_MUL,
  ACE_STAND_TICKS,
  ACE_DUEL_MARKS,
  ACE_DUEL_MUL,
  ACE_DUEL_RANGE,
  ACE_DUEL_RETREAT,
  ACE_GRUDGE_MUL,
  ACE_SENSE_RANGE,
  DAMAGE_VS,
  KESSEL_LEVEL,
  KESSEL_MARKS,
  KESSEL_MARKS_PER_RETURN,
  ACE_FOCUS_TILES,
  ACE_PLATOON_LEADERLESS_TICKS,
  ACE_PLATOON_RANGE,
  ACE_PLATOON_RELOAD,
  OVERDRIVE_SPEED,
  ACE_AFOOT_HP,
  ACE_AFOOT_SPOT,
  ACE_CAPTURE_TICKS,
  ACE_REMOUNT_COST,
  ACE_REMOUNT_RANGE,
  ACE_REMOUNT_TICKS,
  ACE_DREAD_MARKS,
  ACE_DREAD_RELOAD,
  ACE_GIVEAWAY_TICKS,
  ACE_MARKS_MAX,
  ACE_REPAINT_TICKS,
  ACE_SHOWN_TICKS,
  HERO_REVIVE_TICKS,
  SUPPRESS_AT,
  UNITS,
  type Owner,
  type SkirmishSetup,
  type UnitKind,
} from '../src/sim/rules';
import { addBuilding, addUnit, createInitialState, maxHpOf, migrateState } from '../src/sim/state';
import { createMissionState } from '../src/sim/mission';
import { seatView } from '../src/sim/seatView';
import { MISSIONS } from '../src/campaign/missions';
import { applyOutcome, campaignMission, missionContext, newCampaign } from '../src/campaign/progression';
import { migrateCampaignSave, newCampaignSave } from '../src/campaign/save';
import type { GameState, Unit } from '../src/sim/types';

type Ok = (cond: unknown, what: string) => void;

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const json = (x: unknown): string => JSON.stringify(x);
const SETUP: Partial<SkirmishSetup> = { map: 'plains', tech: 'advanced', credits: 20000, strategicBuildings: true, heroes: true };

function tick(s: GameState, n: number): GameState {
  let x = s;
  for (let left = n; left > 0 && x.winner === null; left -= 10) x = processAction(x, { type: 'tick', n: Math.min(10, left) });
  return x;
}
/** One tick at a time, `each` called after every one. */
function walk(s: GameState, n: number, each: (x: GameState) => void): GameState {
  let x = s;
  for (let i = 0; i < n && x.winner === null; i++) {
    x = processAction(x, { type: 'tick' });
    each(x);
  }
  return x;
}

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

/** A free-play battle with heroes, every unit cleared, side 0's Ace in the middle of the map (holding fire unless `fire`). */
function scene(seed = 'ace', setup: Partial<SkirmishSetup> = {}, fire = false) {
  const s = createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...SETUP, ...setup } });
  s.units = [];
  const cx = Math.floor(s.mapW / 2) + 0.5;
  const cy = Math.floor(s.mapH / 2) + 0.5;
  const ace = addUnit(s, 0, 'ace', cx, cy);
  ace.hero = { level: 1, xp: 0, abilityCd: 0 };
  if (!fire) ace.stance = 'hold';
  return { s, ace, cx, cy };
}
const put = (s: GameState, owner: Owner, kind: UnitKind, x: number, y: number, hold = false): Unit => {
  const u = addUnit(s, owner, kind, x, y);
  if (hold) u.stance = 'hold';
  return u;
};
const uOf = (s: GameState, id: number) => s.units.find(u => u.id === id);
const paintNow = (s: GameState, id: number, marks: number): void => {
  const a = uOf(s, id)!;
  a.hero!.painted = true;
  a.hero!.marks = marks;
};

function marksTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-marks', {}, true);
  put(s, 1, 'rifleman', cx + 2.5, cy);
  const t = tick(s, 200);
  const a = uOf(t, ace.id)!;
  ok(!t.units.some(u => u.owner === 1), 'the Ace kills the rifleman');
  ok(a.hero!.marks === 1, 'and takes a kill mark for it');
  ok(a.hero!.painted === undefined && a.hero!.repaint === undefined, 'she starts in plain colours, not repainting');
  // Capped at ACE_MARKS_MAX.
  const c = copy(s);
  uOf(c, ace.id)!.hero!.marks = ACE_MARKS_MAX;
  ok(uOf(tick(c, 200), ace.id)!.hero!.marks === ACE_MARKS_MAX, `never more than ${ACE_MARKS_MAX} marks`);
  // A structure is no mark.
  const b = scene('ace-marks-b', {}, true);
  const hq1 = b.s.buildings.find(x => x.owner === 1 && x.kind === 'hq')!;
  const wall = addBuilding(b.s, 1, 'power', Math.floor(b.cx) + 2, Math.floor(b.cy) - 1, -100);
  wall.hp = 1;
  // Checked the tick it falls: its crew walk out after, and they are units.
  let fell = -1;
  let marksThen: number | undefined = -1;
  walk(b.s, 60, x => {
    if (fell < 0 && !x.buildings.some(y => y.id === wall.id)) {
      fell = x.tick;
      marksThen = uOf(x, b.ace.id)!.hero!.marks;
    }
  });
  ok(fell > 0 && marksThen === undefined && !!hq1, 'a structure destroyed is no kill mark');
  // Only the Ace keeps marks: a Tank's kill leaves none.
  const k = scene('ace-marks-k', {}, true);
  k.s.units = [];
  const tank = put(k.s, 0, 'tank', k.cx, k.cy);
  put(k.s, 1, 'rifleman', k.cx + 2.5, k.cy);
  const tk = tick(k.s, 200);
  ok(uOf(tk, tank.id)!.hero === undefined && !json(tk).includes('"marks"'), 'another unit\'s kill leaves no mark anywhere');
}

function paintTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-paint');
  const tank = put(s, 0, 'tank', cx, cy + 2);
  const foe = put(s, 1, 'ace', cx + 30, cy);
  foe.hero = { level: 1, xp: 0, abilityCd: 0 };
  // Refused: the same object.
  for (const id of [tank.id, foe.id, 99999, 1.5]) ok(processAction(s, { type: 'paint', id }) === s, `paint refused for ${id === tank.id ? 'a Tank' : id === foe.id ? 'the enemy\'s Ace' : `id ${id}`}`);
  // Moving, then told to repaint: she stops and starts.
  const m = processAction(s, { type: 'move', ids: [ace.id], x: cx + 6, y: cy });
  const p = processAction(m, { type: 'paint', id: ace.id });
  ok(p !== m && uOf(p, ace.id)!.hero!.repaint === 0 && uOf(p, ace.id)!.order.type === 'idle', 'Repaint stops her and starts the paint');
  ok(p.log.some(l => /painting on her kill marks/.test(l.text)), 'we are told');
  const half = tick(p, ACE_REPAINT_TICKS - 1);
  ok(uOf(half, ace.id)!.hero!.repaint === ACE_REPAINT_TICKS - 1 && !uOf(half, ace.id)!.hero!.painted, 'not done one tick short');
  const done = tick(half, 1);
  ok(uOf(done, ace.id)!.hero!.painted === true && uOf(done, ace.id)!.hero!.repaint === undefined, `painted after ${ACE_REPAINT_TICKS} ticks standing still`);
  ok(done.log.some(l => /wears her 0 kill marks/.test(l.text)), 'and told what it means');
  // A move stops a repaint.
  const moved = processAction(tick(p, 10), { type: 'move', ids: [ace.id], x: cx + 4, y: cy });
  const after = tick(moved, 2);
  ok(uOf(after, ace.id)!.hero!.repaint === undefined && !uOf(after, ace.id)!.hero!.painted, 'a move stops the repaint');
  ok(after.log.some(l => /Repainting stopped: the Ace moved/.test(l.text)), 'and says so');
  // Pressed again: stopped.
  const again = processAction(tick(p, 5), { type: 'paint', id: ace.id });
  ok(uOf(again, ace.id)!.hero!.repaint === undefined, 'pressed again, the repaint stops');
  // And back to plain.
  const back = tick(processAction(done, { type: 'paint', id: ace.id }), ACE_REPAINT_TICKS);
  ok(uOf(back, ace.id)!.hero!.painted === undefined, 'repainted plain again');
  // Overdrive still works painted.
  const od = processAction(done, { type: 'ability', id: ace.id });
  ok(od !== done && uOf(od, ace.id)!.hero!.active?.kind === 'overdrive', 'Overdrive is unchanged');
}

function plainTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-plain');
  const a = uOf(s, ace.id)!;
  a.hp = 325;
  ok(!aceKnown(s, a, 1) && aceKnown(s, a, 0), 'plain: unknown to the enemy, known to her own side');
  const seen = asSeen(s, a, 1);
  ok(seen.kind === 'tank' && seen.hero === undefined && seen.maxHp === undefined && seen.hp === Math.round(UNITS.tank.hp / 2) && seen.id === a.id, 'to the enemy she is a Tank at the same share of health');
  ok(asSeen(s, a, 0) === a, 'to her own side, herself');
  // An enemy Spy within SPY_SPOT_RANGE sees through.
  const sp = copy(s);
  put(sp, 1, 'spy', cx + 4, cy, true);
  ok(aceKnown(sp, uOf(sp, ace.id)!, 1), 'an enemy Spy within five tiles sees through plain colours');
  const far = copy(s);
  put(far, 1, 'spy', cx + 7, cy, true);
  ok(!aceKnown(far, uOf(far, ace.id)!, 1), 'one further off does not');
  // A working enemy Intelligence Centre in reach.
  const ic = copy(s);
  const x0 = Math.floor(cx) + 3;
  const y0 = Math.floor(cy) - 6;
  addBuilding(ic, 1, 'power', x0, y0 - 4, -100);
  addBuilding(ic, 1, 'power', x0 + 3, y0 - 4, -100);
  const centre = addBuilding(ic, 1, 'intelcentre', x0, y0, -100);
  const c = buildingCentre(centre);
  ok(Math.hypot(c.x - cx, c.y - cy) < 9 && aceKnown(ic, uOf(ic, ace.id)!, 1), 'a working enemy Intelligence Centre sees through plain colours');
  // Painted: everyone knows her.
  const pt = copy(s);
  paintNow(pt, ace.id, 0);
  ok(aceKnown(pt, uOf(pt, ace.id)!, 1) && asSeen(pt, uOf(pt, ace.id)!, 1).kind === 'ace', 'painted, every enemy knows her');
  // An online seat's view: side 1 sees side 0's plain Ace as a Tank; its own Ace as itself.
  const on = copy(s);
  const theirs = put(on, 1, 'ace', cx + 20, cy, true);
  theirs.hero = { level: 1, xp: 0, abilityCd: 0 };
  const v = seatView(on, 1);
  ok(uOf(v, ace.id)!.kind === 'tank' && uOf(v, ace.id)!.owner === 1 && !uOf(v, ace.id)!.hero, 'seat 1\'s view: the other side\'s plain Ace is a Tank');
  ok(uOf(v, theirs.id)!.kind === 'ace' && uOf(v, theirs.id)!.owner === 0, 'and its own Ace is the Ace');
  paintNow(on, ace.id, 3);
  ok(uOf(seatView(on, 1), ace.id)!.kind === 'ace', 'painted, she is the Ace on that view too');
  ok(seatView(on, 0) === on || seatView(on, 0).units === on.units, 'side 0\'s view is the battle itself');
}

function giveAwayTests(ok: Ok): void {
  const { s, ace } = scene('ace-away');
  const g = copy(s);
  const a = uOf(g, ace.id)!;
  aceHit(g, a, 1);
  g.tick += 40;
  aceHit(g, a, 1);
  ok(a.hero!.shown === undefined && a.hero!.hits?.length === 2, 'two hits: not yet');
  g.tick += 40;
  aceHit(g, a, 1);
  ok(a.hero!.shown === g.tick + ACE_SHOWN_TICKS && a.hero!.hits === undefined, 'the third within ten seconds gives her away for 30');
  ok(aceKnown(g, a, 1) && g.log.some(l => /recognised under her plain colours/.test(l.text)), 'the enemy knows her, and we are told');
  // Spread out: never.
  const h = copy(s);
  const b = uOf(h, ace.id)!;
  for (let i = 0; i < 6; i++) {
    aceHit(h, b, 1);
    h.tick += Math.ceil(ACE_GIVEAWAY_TICKS / 2);
  }
  ok(b.hero!.shown === undefined, 'hits more than five seconds apart never give her away');
  // A friendly hit counts for nothing.
  const f = copy(s);
  const fa = uOf(f, ace.id)!;
  for (let i = 0; i < 4; i++) aceHit(f, fa, 0);
  ok(fa.hero!.shown === undefined && fa.hero!.hits === undefined, 'her own side\'s hits count for nothing');
  // In a real fight.
  const r = copy(s);
  const ra = uOf(r, ace.id)!;
  for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3]]) put(r, 1, 'tank', ra.x + dx, ra.y + dy);
  let at = -1;
  const fought = walk(r, 120, x => {
    if (at < 0 && uOf(x, ace.id)?.hero?.shown !== undefined) at = x.tick;
  });
  ok(at > 0, `under three tanks' fire she is given away (tick ${at})`);
  // Lapses.
  const lapse = tick(g, ACE_SHOWN_TICKS + 1);
  ok(uOf(lapse, ace.id)!.hero!.shown === undefined && !aceKnown(lapse, uOf(lapse, ace.id)!, 1), 'after 30 seconds she is plain again');
  ok(!!fought, 'the fight played');
}

function dreadTests(ok: Ok): void {
  // Painted with five marks: an enemy tank close by wavers and reloads slower.
  const maxCd = (s: GameState, id: number, n: number) => {
    let m = 0;
    walk(s, n, x => {
      const u = uOf(x, id);
      if (u) m = Math.max(m, u.cooldown);
    });
    return m;
  };
  const base = scene('ace-dread');
  const tk = put(base.s, 1, 'tank', base.cx + 3, base.cy);
  const plainCd = maxCd(copy(base.s), tk.id, 120);
  ok(plainCd === UNITS.tank.weapon!.cooldown, `plain, the enemy tank reloads as ever (${plainCd})`);
  const painted = copy(base.s);
  paintNow(painted, base.ace.id, ACE_DREAD_MARKS);
  const d = tick(painted, 6);
  ok((uOf(d, tk.id)!.dread ?? 0) > d.tick, 'painted with five marks, the enemy tank near her wavers');
  const dreadCd = maxCd(copy(painted), tk.id, 120);
  ok(dreadCd === Math.round(UNITS.tank.weapon!.cooldown * ACE_DREAD_RELOAD), `and reloads ${ACE_DREAD_RELOAD} times slower (${dreadCd})`);
  // Four marks: no dread.
  const four = copy(base.s);
  paintNow(four, base.ace.id, ACE_DREAD_MARKS - 1);
  ok(uOf(tick(four, 12), tk.id)!.dread === undefined, 'with four marks, nothing');
  // Out of the tank's sight: nothing.
  const fs = scene('ace-dread-far');
  const ftk = put(fs.s, 1, 'tank', fs.cx + 5.6, fs.cy, true);
  paintNow(fs.s, fs.ace.id, 9);
  ok(uOf(tick(fs.s, 12), ftk.id)!.dread === undefined, 'beyond the tank\'s own sight, nothing');
  // Elite, in a General's aura, heroes: immune.
  const im = scene('ace-dread-immune');
  const elite = put(im.s, 1, 'tank', im.cx + 3, im.cy, true);
  elite.vet = 2;
  const led = put(im.s, 1, 'tank', im.cx - 3, im.cy, true);
  led.aura = 1_000_000;
  const cmd = put(im.s, 1, 'commando', im.cx, im.cy + 3, true);
  cmd.hero = { level: 1, xp: 0, abilityCd: 0 };
  const plainOne = put(im.s, 1, 'tank', im.cx, im.cy - 3, true);
  paintNow(im.s, im.ace.id, 9);
  const it = tick(im.s, 12);
  ok(uOf(it, elite.id)!.dread === undefined, 'an elite tank does not waver');
  ok(uOf(it, led.id)!.dread === undefined, 'nor one in its General\'s aura');
  ok(uOf(it, cmd.id)!.dread === undefined, 'nor a hero');
  ok((uOf(it, plainOne.id)!.dread ?? 0) > it.tick, 'an ordinary one beside them does');
  // Her own side never wavers.
  const own = scene('ace-dread-own');
  const mine = put(own.s, 0, 'tank', own.cx + 2, own.cy, true);
  paintNow(own.s, own.ace.id, 9);
  ok(uOf(tick(own.s, 12), mine.id)!.dread === undefined, 'her own side never wavers');
  // Infantry Command: a soldier is pinned down.
  const ic = scene('ace-dread-ic', { infantryCommand: true });
  const rifle = put(ic.s, 1, 'rifleman', ic.cx + 2, ic.cy, true);
  paintNow(ic.s, ic.ace.id, ACE_DREAD_MARKS);
  const pinned = tick(ic.s, 6);
  ok((uOf(pinned, rifle.id)!.suppress ?? 0) >= SUPPRESS_AT - 6, 'with Infantry Command a soldier near her is pinned down');
  // The mark lapses once she is gone.
  const gone = copy(d);
  gone.units = gone.units.filter(u => u.id !== base.ace.id);
  ok(uOf(tick(gone, 15), tk.id)!.dread === undefined, 'with her gone, the wavering ends');
}

function computerTests(ok: Ok): void {
  // A computer tank with two of ours in range: our tank nearer, our Ace a tile further.
  const { s, ace, cx, cy } = scene('ace-target');
  const ours = put(s, 0, 'tank', cx, cy + 1, true);
  const theirs = put(s, 1, 'tank', cx + 3, cy + 1, true);
  theirs.stance = 'guard';
  uOf(s, ace.id)!.x = cx + 3 - 4;
  uOf(s, ace.id)!.y = cy + 1;
  const pick = (x: GameState) => {
    let got = 0;
    walk(x, 8, y => {
      got ||= uOf(y, theirs.id)!.engage;
    });
    return got;
  };
  ok(pick(copy(s)) === ours.id, 'plain, the computer shoots the nearer Tank, as at any Tank');
  const p = copy(s);
  paintNow(p, ace.id, 2);
  ok(pick(p) === ace.id, 'painted, it goes for the Ace');
  const shown = copy(s);
  uOf(shown, ace.id)!.hero!.shown = 1_000_000;
  ok(pick(shown) === ours.id, 'given away in plain colours, known but not singled out (Ace of Spades stays winnable)');
  // A side a person plays is never steered.
  const q = scene('ace-target-person');
  q.s.units = [];
  const me = put(q.s, 0, 'tank', q.cx, q.cy);
  const near = put(q.s, 1, 'tank', q.cx + 3, q.cy, true);
  const far = put(q.s, 1, 'ace', q.cx - 4, q.cy, true);
  far.hero = { level: 1, xp: 0, abilityCd: 0, painted: true, marks: 2 };
  let got = 0;
  walk(q.s, 8, y => {
    got ||= uOf(y, me.id)!.engage;
  });
  ok(got === near.id, 'our own tank picks its target as ever');
  // aceAi: units on something else switch to a known Ace within reach.
  const f = copy(s);
  uOf(f, theirs.id)!.engage = ours.id;
  aceAi(f, 1);
  ok(uOf(f, theirs.id)!.engage === ours.id, 'plain, the computer keeps its target');
  paintNow(f, ace.id, 2);
  aceAi(f, 1);
  ok(uOf(f, theirs.id)!.engage === ace.id, 'painted, it switches to her');
  // The computer paints its own Ace for an attack, and goes plain once home.
  const w = scene('ace-ai-paint');
  w.s.units = [];
  const cAce = put(w.s, 1, 'ace', w.cx, w.cy);
  cAce.hero = { level: 1, xp: 0, abilityCd: 0, marks: ACE_DREAD_MARKS };
  const g = copy(w.s);
  g.ai[1] = { ...g.ai[1], wavePhase: 1, waveIds: [cAce.id] };
  aceAi(g, 1);
  ok(uOf(g, cAce.id)!.hero!.repaint === 0, 'its Ace with five marks starts painting while her wave gathers');
  const few = copy(g);
  uOf(few, cAce.id)!.hero = { level: 1, xp: 0, abilityCd: 0, marks: ACE_DREAD_MARKS - 1 };
  aceAi(few, 1);
  ok(uOf(few, cAce.id)!.hero!.repaint === undefined, 'with fewer marks, not');
  const home = copy(w.s);
  uOf(home, cAce.id)!.hero!.painted = true;
  home.ai[1] = { ...home.ai[1], wavePhase: 0, waveIds: [] };
  aceAi(home, 1);
  ok(uOf(home, cAce.id)!.hero!.repaint === 0, 'painted and home with no wave out, she goes plain again');
}

function campaignTests(ok: Ok): void {
  const spec = MISSIONS.find(m => m.player.heroes.includes('ace'))!;
  let c = newCampaign('Tester');
  c = { ...c, heroes: { ...c.heroes, ace: { ...c.heroes.ace, unlocked: true } } };
  const bare = createMissionState(campaignMission(c, spec), missionContext(c, spec, 'm', 0));
  const bareAce = bare.units.find(u => u.kind === 'ace')!;
  ok(!!bareAce?.hero && bareAce.hero.marks === undefined, `${spec.title}: an Ace with no marks is placed as before`);
  c = { ...c, heroes: { ...c.heroes, ace: { ...c.heroes.ace, marks: 6 } } };
  const ctx = missionContext(c, spec, 'm', 0);
  ok(ctx.heroes.ace?.marks === 6, 'the mission context carries her marks');
  const st = createMissionState(campaignMission(c, spec), ctx);
  const a = st.units.find(u => u.kind === 'ace')!;
  ok(a.hero!.marks === 6 && a.hero!.painted === undefined, 'she starts the mission with them, in plain colours');
  // Won, standing, with more.
  const won = copy(st);
  won.units.find(u => u.kind === 'ace')!.hero!.marks = 9;
  won.mission!.result = 'won';
  const out = missionOutcome(won)!;
  ok(out.heroes.ace?.marks === 9, 'the outcome carries the marks she ended with');
  const c2 = applyOutcome(c, spec, out);
  ok(c2.heroes.ace.marks === 9, 'and her record keeps them');
  // Fallen: the marks she brought.
  const fell = copy(st);
  const fa = fell.units.find(u => u.kind === 'ace')!;
  fell.units = fell.units.filter(u => u !== fa);
  fell.mission!.fallen = { ace: fa.hero!.xp };
  fell.mission!.result = 'won';
  const c3 = applyOutcome(c, spec, missionOutcome(fell)!);
  ok(c3.heroes.ace.marks === 6 && c3.heroes.ace.wounded, 'fallen, she keeps the marks she brought');
  const many = applyOutcome(c, spec, { ...out, heroes: { ...out.heroes, ace: { xp: 0, alive: true, marks: 99 } } });
  ok(many.heroes.ace.marks === ACE_MARKS_MAX, `never more than ${ACE_MARKS_MAX}`);
  // The campaign save.
  const save = newCampaignSave('c1', 'Camp', 'Tester', 0);
  const withMarks = (ace: unknown, spy: unknown = undefined) => migrateCampaignSave({ ...save, campaign: { ...c2, heroes: { ...c2.heroes, ace: { ...c2.heroes.ace, marks: ace }, spy: { ...c2.heroes.spy, marks: spy } } } })!.campaign.heroes;
  ok(withMarks(9).ace.marks === 9, 'the campaign save keeps her marks');
  ok(withMarks(99).ace.marks === ACE_MARKS_MAX, 'too many are cut to the most');
  for (const bad of [0, -3, 2.5, 'x', null]) ok(withMarks(bad).ace.marks === undefined, `unsound marks are dropped (${json(bad)})`);
  ok(withMarks(9, 4).spy.marks === undefined, 'marks on any other hero are dropped');
}

function freePlayTests(ok: Ok): void {
  const { s, ace } = scene('ace-fallen');
  uOf(s, ace.id)!.hero!.marks = 7;
  // On foot already (A2), so this is the old fall.
  uOf(s, ace.id)!.hero!.afoot = true;
  uOf(s, ace.id)!.hp = 0;
  const t = tick(s, 1);
  ok(json(t.players[0].heroFallen?.ace?.marks) === '7', 'in free play a fallen Ace\'s marks wait on her record');
  const back = tick(t, HERO_REVIVE_TICKS);
  const fresh = addUnit(back, 0, 'ace', ace.x, ace.y);
  const enlisted = tick(back, 1);
  ok(uOf(enlisted, fresh.id)!.hero?.marks === 7 && enlisted.players[0].heroFallen === undefined, 'recruited again, she has them back');
  // Saves.
  const m = migrateState(copy(t))!;
  ok(m.players[0].heroFallen?.ace?.marks === 7, 'her waiting marks survive a save');
  for (const bad of [0, 21, 1.5, 'x']) {
    const j = copy(t) as unknown as { players: { heroFallen: { ace: { marks: unknown } } }[] };
    j.players[0].heroFallen.ace.marks = bad;
    ok(migrateState(j)!.players[0].heroFallen?.ace?.marks === undefined, `unsound waiting marks are dropped (${json(bad)})`);
  }
}

function saveTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-save');
  put(s, 1, 'tank', cx + 3, cy);
  // In the order a save is rebuilt in, so the two compare as JSON.
  uOf(s, ace.id)!.hero = { level: 1, xp: 0, abilityCd: 0, talents: 'a-', marks: 5, repaint: 12, hits: [3], shown: 400 };
  const h = uOf(s, ace.id)!.hero!;
  uOf(s, ace.id)!.dread = 9;
  const back = migrateState(copy(s))!;
  const bh = uOf(back, ace.id)!.hero!;
  ok(bh.marks === 5 && bh.repaint === 12 && json(bh.hits) === '[3]' && bh.shown === 400, 'marks, repaint, hits and give-away survive a save');
  ok(bh.talents === 'a-', 'and so do talents (a reload used to drop them)');
  ok(json(tick(migrateState(copy(s))!, 300)) === json(tick(copy(s), 300)), 'and play on the same');
  const junk: [string, unknown][] = [
    ['marks', 0], ['marks', ACE_MARKS_MAX + 1], ['marks', 2.5], ['marks', 'x'],
    ['painted', 'yes'], ['painted', 1],
    ['repaint', ACE_REPAINT_TICKS], ['repaint', -1], ['repaint', 0.5],
    ['hits', [1, 2, 3]], ['hits', []], ['hits', [1.5]], ['hits', 'x'],
    ['shown', -1], ['shown', 'x'],
  ];
  for (const [k, v] of junk) {
    const j = copy(s) as unknown as { units: { id: number; hero: Record<string, unknown> }[] };
    j.units.find(u => u.id === ace.id)!.hero[k] = v;
    ok((migrateState(j)!.units.find(u => u.id === ace.id)!.hero as unknown as Record<string, unknown>)[k] === undefined, `an unsound ${k} is dropped (${json(v)})`);
  }
  // Painted, a stale hit list is dropped too; on another hero, nothing of the Ace's is kept.
  const pj = copy(s);
  uOf(pj, ace.id)!.hero!.painted = true;
  ok(uOf(migrateState(pj)!, ace.id)!.hero!.hits === undefined && uOf(migrateState(pj)!, ace.id)!.hero!.painted === true, 'painted, no hit list is kept');
  const sp = copy(s);
  const spy = put(sp, 0, 'spy', cx, cy + 3);
  spy.hero = { level: 1, xp: 0, abilityCd: 0, marks: 4, painted: true };
  ok(json(uOf(migrateState(sp)!, spy.id)!.hero) === json({ level: 1, xp: 0, abilityCd: 0 }), 'on any other hero they are dropped');
  for (const bad of [1.5, -2, 'x']) {
    const j = copy(s) as unknown as { units: { id: number; dread?: unknown }[] };
    j.units.find(u => u.id === ace.id)!.dread = bad;
    ok(migrateState(j)!.units.find(u => u.id === ace.id)!.dread === undefined, `an unsound dread mark is dropped (${json(bad)})`);
  }
  // Replay.
  const play = (x: GameState) => tick(processAction(x, { type: 'paint', id: ace.id }), ACE_REPAINT_TICKS + 120);
  ok(json(play(copy(s))) === json(play(copy(s))), 'replays byte-identically');
}

/** Forged orders (spies.ts) never take a hero: a side once drove off with a second Ace that way. */
function forgedTests(ok: Ok): void {
  const s = createInitialState('ace-forged', 'ace-forged', { seed: 'ace-forged', createdAt: 0, setup: SETUP });
  s.units = [];
  const hq = s.buildings.find(b => b.owner === 1 && b.kind === 'hq')!;
  const dir = hq.x < s.mapW / 2 ? 1 : -1;
  const place = (kind: 'power' | 'factory', x: number, y: number) => {
    for (let yy = y - 1; yy <= y + 5; yy++) for (let xx = x - 1; xx <= x + 5; xx++) if (xx >= 0 && yy >= 0 && xx < s.mapW && yy < s.mapH) s.ore[yy * s.mapW + xx] = 0;
    return addBuilding(s, 1, kind, x, y, -100);
  };
  place('power', hq.x + dir * 2, hq.y - 7);
  place('power', hq.x - dir * 4, hq.y - 7);
  const fac = place('factory', hq.x + dir * 6, hq.y + 5);
  fac.forged = [0, 100000, 1];
  s.players[1].queues.vehicle.push({ kind: 'ace', progress: 0 }, { kind: 'tank', progress: 0 });
  let t = s;
  for (let n = 0; n < 400 && !t.units.some(u => u.kind === 'tank'); n++) t = tick(t, 10);
  const made = t.units.filter(u => u.kind === 'ace' || u.kind === 'tank').map(u => `${u.kind}:${u.owner}`).sort();
  ok(json(made) === json(['ace:1', 'tank:0']), `forged orders pass over their Ace and take the next vehicle (${made.join(', ')})`);
}

/** No Ace, no change: a battle without one carries none of her fields. */
function absentTests(ok: Ok): void {
  let s = createInitialState('ace-none', 'ace-none', { seed: 'ace-none', createdAt: 0, setup: { map: 'plains', tech: 'advanced' } });
  s = tick(s, 2400);
  const j = json(s);
  ok(!/"(dread|marks|painted|repaint|shown)"/.test(j), 'a battle without an Ace carries none of her fields');
}

// ---------------------------------------------------------------------------------------------
// A2: bailed out, walking home

/** Side 0's Ace on foot beside its own Command Yard (or `at` tiles from it). */
function afootScene(seed: string, at = 1.5, credits = 5000) {
  const s = createInitialState(seed, seed, { seed, createdAt: 0, setup: { ...SETUP } });
  s.units = [];
  const hq = s.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const c = buildingCentre(hq);
  const dir = c.x < s.mapW / 2 ? 1 : -1;
  const ace = addUnit(s, 0, 'ace', hq.x + (dir > 0 ? 3 + at : -at) - 0.5 + (dir > 0 ? 0 : 0), c.y);
  ace.hero = { level: 1, xp: 0, abilityCd: 0, afoot: true };
  ace.maxHp = ACE_AFOOT_HP;
  ace.hp = ACE_AFOOT_HP;
  ace.stance = 'hold';
  s.players[0].credits = credits;
  return { s, ace, hq };
}

function bailTests(ok: Ok): void {
  const { s, ace } = scene('ace-bail');
  const a = uOf(s, ace.id)!;
  a.hero = { level: 1, xp: 0, abilityCd: 0, marks: 7, painted: true, active: { kind: 'overdrive', until: 999 } };
  a.hp = 0;
  const t = tick(s, 1);
  const b = uOf(t, ace.id);
  ok(!!b && b.hp > 0 && b.hero?.afoot === true, 'her tank destroyed, the Ace is on the field on foot');
  ok(b?.hero?.marks === 3, 'her marks halved (7 to 3)');
  ok(b?.hp === ACE_AFOOT_HP && maxHpOf(b!) === ACE_AFOOT_HP, `at ${ACE_AFOOT_HP} health`);
  ok(!b?.hero?.painted && !b?.hero?.active, 'her colours and Overdrive went with the tank');
  ok(unitSpecOf(t, b!).category === 'infantry' && unitSpecOf(t, b!).armor === 'infantry', 'on foot she is infantry');
  ok(t.players[0].heroFallen === undefined && t.effects.some(e => e.kind === 'boom'), 'no fallen record, but the tank blew up');
  ok(t.log.some(l => /she is on foot/.test(l.text)), 'we are told');
  // Refusals on foot: the same object.
  ok(processAction(t, { type: 'ability', id: ace.id }) === t, 'no Overdrive on foot');
  ok(processAction(t, { type: 'paint', id: ace.id }) === t, 'no repaint on foot');
  // One mark halves to none.
  const one = copy(s);
  uOf(one, ace.id)!.hero!.marks = 1;
  ok(uOf(tick(one, 1), ace.id)!.hero!.marks === undefined, 'one mark halves to none');
  // A second death is the old fall.
  const again = copy(t);
  uOf(again, ace.id)!.hp = 0;
  const g = tick(again, 1);
  ok(!uOf(g, ace.id) && g.players[0].heroFallen?.ace !== undefined && g.players[0].heroFallen.ace.marks === 3, 'killed on foot she falls, her halved marks kept for her return');
  // A deserted one is not saved.
  const des = copy(s);
  uOf(des, ace.id)!.deserted = true;
  ok(!uOf(tick(des, 1), ace.id), 'a deserted Ace does not bail out');
  // In a real fight: three enemy tanks knock her out; she walks on.
  const f = scene('ace-bail-fight', {}, true);
  for (const [dx, dy] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) put(f.s, 1, 'tank', f.cx + dx, f.cy + dy);
  let out = -1;
  walk(f.s, 900, x => {
    if (out < 0 && uOf(x, f.ace.id)?.hero?.afoot) out = x.tick;
  });
  ok(out > 0, `four tanks knock her out and she bails out (tick ${out})`);
}

function afootSeenTests(ok: Ok): void {
  const { s, ace } = scene('ace-afoot-seen');
  const a = uOf(s, ace.id)!;
  a.hero!.afoot = true;
  a.maxHp = ACE_AFOOT_HP;
  a.hp = ACE_AFOOT_HP;
  const near = copy(s);
  put(near, 1, 'tank', a.x + ACE_AFOOT_SPOT - 0.5, a.y, true);
  ok(stealthSeen(near, uOf(near, ace.id)!, 1), `an enemy within ${ACE_AFOOT_SPOT} tiles sees her`);
  const far = copy(s);
  const tk = put(far, 1, 'tank', a.x + ACE_AFOOT_SPOT + 1.5, a.y);
  tk.stance = 'guard';
  ok(!stealthSeen(far, uOf(far, ace.id)!, 1), 'one further off does not');
  let shot = false;
  walk(far, 40, x => {
    shot ||= uOf(x, tk.id)!.engage === ace.id;
  });
  ok(!shot, 'and so it never shoots at her');
  ok(stealthSeen(far, uOf(far, ace.id)!, 0), 'her own side always sees her');
  const sp = copy(far);
  put(sp, 1, 'spy', a.x + 4, a.y + 1, true);
  ok(stealthSeen(sp, uOf(sp, ace.id)!, 1), 'an enemy Spy within five tiles does');
  // A plain Tank in a tank, by contrast, is seen far off.
  const tank = scene('ace-afoot-seen-tank');
  put(tank.s, 1, 'tank', tank.cx + 5, tank.cy, true);
  ok(stealthSeen(tank.s, uOf(tank.s, tank.ace.id)!, 1), 'in her tank she is seen as ever');
}

function remountTests(ok: Ok): void {
  const { s, ace } = afootScene('ace-remount');
  const a = uOf(s, ace.id)!;
  a.hero!.marks = 4;
  const t = tick(s, ACE_REMOUNT_TICKS - 1);
  ok(uOf(t, ace.id)!.hero!.afoot === true && uOf(t, ace.id)!.hero!.remount === ACE_REMOUNT_TICKS - 1, 'one tick short, still on foot');
  const r = tick(t, 1);
  const b = uOf(r, ace.id)!;
  ok(!b.hero!.afoot && b.hero!.remount === undefined, `beside her Command Yard, she remounts after ${ACE_REMOUNT_TICKS} ticks`);
  ok(b.hp === maxHpOf(b) && maxHpOf(b) === UNITS.ace.hp && unitSpecOf(r, b).category === 'vehicle', 'in a new prototype at full health');
  ok(r.players[0].credits === 5000 - ACE_REMOUNT_COST, `for ${ACE_REMOUNT_COST} credits in free play`);
  ok(b.hero!.marks === 4, 'with the marks she walked home with');
  ok(processAction(r, { type: 'ability', id: ace.id }) !== r, 'and Overdrive again');
  // Short of credits: she waits.
  const poor = afootScene('ace-remount-poor', 1.5, 100);
  const pw = tick(poor.s, ACE_REMOUNT_TICKS + 30);
  ok(uOf(pw, poor.ace.id)!.hero!.afoot === true && uOf(pw, poor.ace.id)!.hero!.remount === ACE_REMOUNT_TICKS - 1 && pw.log.some(l => /needs 800 credits/.test(l.text)), 'short of credits she waits, and we are told');
  // Too far: nothing.
  const far = afootScene('ace-remount-far', 6);
  ok(uOf(tick(far.s, ACE_REMOUNT_TICKS + 5), far.ace.id)!.hero!.afoot === true, `beyond ${ACE_REMOUNT_RANGE} tiles, nothing`);
  // Walking away resets the count.
  const away = tick(s, 100);
  const hq = away.buildings.find(b => b.owner === 0 && b.kind === 'hq')!;
  const dir = buildingCentre(hq).x < away.mapW / 2 ? 1 : -1;
  const gone = tick(processAction(away, { type: 'move', ids: [ace.id], x: uOf(away, ace.id)!.x + dir * 8, y: uOf(away, ace.id)!.y }), 120);
  ok(uOf(gone, ace.id)!.hero!.remount === undefined, 'walking away starts the count again');
  // A War Factory serves as well.
  const wf = afootScene('ace-remount-wf', 30);
  const fx = Math.floor(uOf(wf.s, wf.ace.id)!.x) + 1;
  const fy = Math.floor(uOf(wf.s, wf.ace.id)!.y) - 1;
  for (let yy = fy - 1; yy <= fy + 4; yy++) for (let xx = fx - 1; xx <= fx + 4; xx++) wf.s.ore[yy * wf.s.mapW + xx] = 0;
  addBuilding(wf.s, 0, 'factory', fx, fy, -100);
  ok(!uOf(tick(wf.s, ACE_REMOUNT_TICKS + 2), wf.ace.id)!.hero!.afoot, 'beside a War Factory she remounts too');
  // In a mission, free.
  const spec = MISSIONS.find(m => m.objectives.concat(m.bonus).some(o => o.kind === 'keepAlive' && o.hero === 'ace'))!;
  let c = newCampaign('Tester');
  c = { ...c, heroes: { ...c.heroes, ace: { ...c.heroes.ace, unlocked: true } } };
  const ms = createMissionState(campaignMission(c, spec), missionContext(c, spec, 'm', 0));
  ok(remountCost(ms) === 0 && remountCost(s) === ACE_REMOUNT_COST, 'remounting is free in a mission');
}

function captureTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-capture');
  const a = uOf(s, ace.id)!;
  a.hero!.afoot = true;
  a.hero!.marks = 2;
  a.maxHp = ACE_AFOOT_HP;
  a.hp = ACE_AFOOT_HP;
  const rifle = put(s, 1, 'rifleman', cx + 1, cy, true);
  rifle.stance = 'hold';
  const short = tick(s, ACE_CAPTURE_TICKS - 1);
  ok(uOf(short, ace.id)?.hero?.caught === ACE_CAPTURE_TICKS - 1 && short.log.some(l => /take her prisoner/.test(l.text)), 'a soldier beside her counts toward taking her, and we are warned');
  const t = tick(short, 1);
  ok(!uOf(t, ace.id) && t.prisoners?.length === 1 && t.prisoners[0].kind === 'ace' && t.prisoners[0].hero?.marks === 2, `after ${ACE_CAPTURE_TICKS} ticks she is taken prisoner, her marks kept`);
  ok(t.players[0].heroFallen === undefined, 'taken, not fallen');
  // Stepping away resets it.
  const step = tick(s, 20);
  uOf(step, ace.id)!.x -= 4;
  ok(uOf(tick(step, 2), ace.id)!.hero!.caught === undefined, 'out of reach the count starts again');
  // A tank beside her takes nobody.
  const tk = scene('ace-capture-tank');
  const ta = uOf(tk.s, tk.ace.id)!;
  ta.hero!.afoot = true;
  ta.maxHp = ACE_AFOOT_HP;
  ta.hp = ACE_AFOOT_HP;
  const tank = put(tk.s, 1, 'tank', tk.cx + 1, tk.cy, true);
  tank.stance = 'hold';
  ok(uOf(tick(tk.s, 2), tk.ace.id)!.hero!.caught === undefined, 'a tank beside her takes nobody');
  // In her tank, nobody takes her.
  const inTank = scene('ace-capture-intank');
  put(inTank.s, 1, 'rifleman', inTank.cx + 1, inTank.cy, true);
  ok(!tick(inTank.s, ACE_CAPTURE_TICKS + 2).prisoners, 'in her tank nobody takes her');
  // Freed on foot when the prison falls.
  const freed = copy(t);
  freed.buildings.find(b => b.id === t.prisoners![0].prison)!.hp = 0;
  const fr = tick(freed, 2);
  const back = fr.units.find(u => u.owner === 0 && u.kind === 'ace');
  ok(!!back && back.hero?.afoot === true && back.hero.marks === 2, 'her prison destroyed, she walks out on foot with her marks');
}

function afootMissionTests(ok: Ok): void {
  const spec = MISSIONS.find(m => m.objectives.concat(m.bonus).some(o => o.kind === 'keepAlive' && o.hero === 'ace'))!;
  let c = newCampaign('Tester');
  c = { ...c, heroes: { ...c.heroes, ace: { ...c.heroes.ace, unlocked: true, marks: 6 } } };
  const st = createMissionState(campaignMission(c, spec), missionContext(c, spec, 'm', 0));
  for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
  try {
    const a = st.units.find(u => u.kind === 'ace')!;
    a.hp = 0;
    const t = processAction(st, { type: 'tick' });
    const keep = t.mission!.objectives.concat(t.mission!.bonus).find(o => o.spec.kind === 'keepAlive' && o.spec.hero === 'ace')!;
    ok(uOf(t, a.id)?.hero?.afoot === true && !keep.failed && keep.progress === 1, `${spec.title}: knocked out, she is on foot and "must survive" still holds`);
    const won = copy(t);
    won.mission!.result = 'won';
    const out = missionOutcome(won)!;
    ok(out.heroes.ace?.alive === true && out.heroes.ace.marks === 3, 'on foot at the end, she comes home alive with her halved marks');
    const k = copy(t);
    uOf(k, a.id)!.hp = 0;
    const kt = processAction(k, { type: 'tick' });
    ok(kt.mission!.objectives.concat(kt.mission!.bonus).find(o => o.spec.kind === 'keepAlive' && o.spec.hero === 'ace')!.failed, 'killed on foot, the objective fails');
  } finally {
    for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(null, o);
  }
}

function afootComputerTests(ok: Ok): void {
  // Its own Ace on foot walks home.
  const s = createInitialState('ace-ai-home', 'ace-ai-home', { seed: 'ace-ai-home', createdAt: 0, setup: SETUP });
  s.units = [];
  const cx = Math.floor(s.mapW / 2) + 0.5;
  const cy = Math.floor(s.mapH / 2) + 0.5;
  const mine = put(s, 1, 'ace', cx, cy);
  mine.hero = { level: 1, xp: 0, abilityCd: 0, afoot: true };
  aceAi(s, 1);
  const home = homeFor(s, mine)!;
  const hc = buildingCentre(home);
  ok(mine.order.type === 'move' && Math.abs(mine.order.x - hc.x) < 1 && Math.abs(mine.order.y - hc.y) < 1, 'the computer walks its Ace on foot home');
  // An enemy Ace on foot that it sees: two soldiers go to take her.
  const e = scene('ace-ai-take');
  const ea = uOf(e.s, e.ace.id)!;
  ea.hero!.afoot = true;
  ea.maxHp = ACE_AFOOT_HP;
  ea.hp = ACE_AFOOT_HP;
  const r1 = put(e.s, 1, 'rifleman', e.cx + 2.5, e.cy);
  const r2 = put(e.s, 1, 'rifleman', e.cx + 4, e.cy + 1);
  const r3 = put(e.s, 1, 'rifleman', e.cx + 4, e.cy - 1);
  const g = copy(e.s);
  aceAi(g, 1);
  const going = [r1, r2, r3].filter(r => uOf(g, r.id)!.order.type === 'move').length;
  ok(going === 2, `it sends ${going} soldiers (at most two) to take her`);
  const unseen = copy(e.s);
  for (const r of [r1, r2, r3]) uOf(unseen, r.id)!.x += 3;
  aceAi(unseen, 1);
  ok([r1, r2, r3].every(r => uOf(unseen, r.id)!.order.type === 'idle'), 'unseen, nobody goes');
  // It never steers a side a person plays (its own Ace aside).
  ok(heroKeptBack({ ...s, setup: { ...s.setup!, heroes: true, tech: 'advanced' } } as GameState, mine), 'the wave leaves its Ace on foot alone');
}

function afootSaveTests(ok: Ok): void {
  const { s, ace } = afootScene('ace-afoot-save');
  uOf(s, ace.id)!.hero = { level: 1, xp: 0, abilityCd: 0, afoot: true, remount: 12, caught: 5 };
  const back = migrateState(copy(s))!;
  const bh = uOf(back, ace.id)!.hero!;
  ok(bh.afoot === true && bh.remount === 12 && bh.caught === 5, 'on foot, her remount and capture counts survive a save');
  ok(json(tick(migrateState(copy(s))!, 200)) === json(tick(copy(s), 200)), 'and play on the same');
  const junk: [string, unknown][] = [['afoot', 'yes'], ['afoot', 1], ['remount', ACE_REMOUNT_TICKS], ['remount', 0], ['remount', 2.5], ['caught', ACE_CAPTURE_TICKS], ['caught', -1]];
  for (const [k, v] of junk) {
    const j = copy(s) as unknown as { units: { id: number; hero: Record<string, unknown> }[] };
    j.units.find(u => u.id === ace.id)!.hero[k] = v;
    ok((migrateState(j)!.units.find(u => u.id === ace.id)!.hero as unknown as Record<string, unknown>)[k] === undefined, `an unsound ${k} is dropped (${json(v)})`);
  }
  const notAfoot = copy(s) as unknown as { units: { id: number; hero: Record<string, unknown> }[] };
  delete notAfoot.units.find(u => u.id === ace.id)!.hero.afoot;
  const nh = migrateState(notAfoot)!.units.find(u => u.id === ace.id)!.hero!;
  ok(nh.remount === undefined && nh.caught === undefined, 'in her tank, no remount or capture count is kept');
  const painted = copy(s);
  uOf(painted, ace.id)!.hero!.painted = true;
  ok(uOf(migrateState(painted)!, ace.id)!.hero!.painted === undefined, 'on foot, no paint is kept');
  const play = (x: GameState) => tick(x, ACE_REMOUNT_TICKS + 40);
  ok(json(play(copy(s))) === json(play(copy(s))), 'replays byte-identically');
}

// ---------------------------------------------------------------------------------------------
// A3: platoon leader

function platoonTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-platoon');
  const t1 = put(s, 0, 'tank', cx + 2, cy, true);
  const t2 = put(s, 0, 'tank', cx - 2, cy, true);
  const t3 = put(s, 0, 'flametank', cx, cy + 2, true);
  const t4 = put(s, 0, 'tank', cx, cy - 2, true);
  const far = put(s, 0, 'tank', cx + ACE_PLATOON_RANGE + 2, cy, true);
  const rifle = put(s, 0, 'rifleman', cx + 1, cy + 1, true);
  const foe = put(s, 1, 'tank', cx + 30, cy, true);
  const refused: [string, number, unknown][] = [
    ['four tanks', ace.id, [t1.id, t2.id, t3.id, t4.id]],
    ['a tank out of range', ace.id, [far.id]],
    ['a rifleman', ace.id, [rifle.id]],
    ['an enemy tank', ace.id, [foe.id]],
    ['a tank twice', ace.id, [t1.id, t1.id]],
    ['not a list', ace.id, 'x'],
    ['a Tank as leader', t1.id, [t2.id]],
    ['nothing to break up', ace.id, []],
  ];
  for (const [what, id, ids] of refused) ok(processAction(s, { type: 'platoon', id, ids: ids as number[] }) === s, `a platoon of ${what} is refused`);
  const f = processAction(s, { type: 'platoon', id: ace.id, ids: [t1.id, t2.id, t3.id] });
  ok(f !== s && [t1, t2, t3].every(v => uOf(f, v.id)!.platoon === ace.id) && uOf(f, t4.id)!.platoon === undefined, 'three tanks follow her');
  ok(platoonOf(f, uOf(f, ace.id)!).length === 3 && f.log.some(l => /leads a platoon of 3/.test(l.text)), 'and we are told');
  const re = processAction(f, { type: 'platoon', id: ace.id, ids: [t4.id] });
  ok(uOf(re, t4.id)!.platoon === ace.id && uOf(re, t1.id)!.platoon === undefined, 'a new platoon replaces the old');
  const br = processAction(f, { type: 'platoon', id: ace.id, ids: [] });
  ok([t1, t2, t3].every(v => uOf(br, v.id)!.platoon === undefined), 'none breaks it up');
  // On foot she leads nobody.
  const af = copy(s);
  uOf(af, ace.id)!.hero!.afoot = true;
  ok(processAction(af, { type: 'platoon', id: ace.id, ids: [t1.id] }) === af, 'on foot, refused');
}

function platoonEffectTests(ok: Ok): void {
  // Reload: a member near her shoots faster.
  const maxCd = (s: GameState, id: number, n: number) => {
    let m = 0;
    walk(s, n, x => {
      const u = uOf(x, id);
      if (u) m = Math.max(m, u.cooldown);
    });
    return m;
  };
  const { s, ace, cx, cy } = scene('ace-platoon-fx');
  const mem = put(s, 0, 'tank', cx, cy + 2);
  put(s, 1, 'bastion', cx + 4, cy + 2, true).stance = 'hold';
  const w = UNITS.tank.weapon!.cooldown;
  ok(maxCd(copy(s), mem.id, 80) === w, `alone, a tank reloads in ${w}`);
  const inP = processAction(s, { type: 'platoon', id: ace.id, ids: [mem.id] });
  ok(maxCd(copy(inP), mem.id, 80) === Math.round(w * ACE_PLATOON_RELOAD), `in her platoon near her, in ${Math.round(w * ACE_PLATOON_RELOAD)}`);
  const away = copy(inP);
  uOf(away, ace.id)!.x = cx - ACE_PLATOON_RANGE - 3;
  ok(maxCd(away, mem.id, 80) === w, 'beyond her range, as ever');
  // Her target: an idle member takes it up.
  const tg = scene('ace-platoon-target');
  const near = put(tg.s, 1, 'tank', tg.cx + 4, tg.cy - 1, true);
  const farFoe = put(tg.s, 1, 'tank', tg.cx + 5, tg.cy + 3, true);
  const m2 = put(tg.s, 0, 'tank', tg.cx + 1, tg.cy - 1, true);
  const p2 = processAction(tg.s, { type: 'platoon', id: tg.ace.id, ids: [m2.id] });
  uOf(p2, tg.ace.id)!.engage = farFoe.id;
  uOf(p2, m2.id)!.engage = near.id;
  uOf(p2, m2.id)!.order = { type: 'idle' };
  uOf(p2, m2.id)!.stance = 'guard';
  uOf(p2, tg.ace.id)!.stance = 'guard';
  const t2 = tick(p2, 5);
  ok(uOf(t2, m2.id)!.engage === farFoe.id, 'an idle member takes up her target');
  // Overdrive: a member near her keeps up.
  const od = processAction(inP, { type: 'ability', id: ace.id });
  ok(platoonSpeedMul(od, uOf(od, mem.id)!) === OVERDRIVE_SPEED && platoonSpeedMul(inP, uOf(inP, mem.id)!) === 1, 'in her Overdrive a member near her moves at Overdrive\'s speed');
  const go = (x: GameState) => {
    const y = processAction(x, { type: 'move', ids: [mem.id], x: cx - 8, y: cy + 2 });
    return Math.abs(uOf(tick(y, 20), mem.id)!.x - cx);
  };
  ok(go(od) > go(inP) + 0.3, 'and so covers more ground');
  // Knocked out: the platoon breaks and wavers.
  const ko = copy(inP);
  uOf(ko, ace.id)!.hp = 0;
  const k = tick(ko, 1);
  ok(uOf(k, mem.id)!.platoon === undefined && uOf(k, mem.id)!.dread === k.tick + ACE_PLATOON_LEADERLESS_TICKS, `knocked out, her platoon breaks and wavers for ${ACE_PLATOON_LEADERLESS_TICKS / 10} seconds`);
  ok(k.log.some(l => /platoon is leaderless/.test(l.text)), 'and we are told');
  const fall = copy(k);
  ok(uOf(fall, ace.id)!.hero!.afoot === true, 'she is on foot');
}

function platoonComputerTests(ok: Ok): void {
  const w = scene('ace-platoon-ai');
  w.s.units = [];
  const cAce = put(w.s, 1, 'ace', w.cx, w.cy);
  cAce.hero = { level: 1, xp: 0, abilityCd: 0 };
  const ts = [1, 2, 3, 4].map(i => put(w.s, 1, 'tank', w.cx + i, w.cy + 1));
  const outside = put(w.s, 1, 'tank', w.cx - 1, w.cy - 1);
  const g = copy(w.s);
  g.ai[1] = { ...g.ai[1], wavePhase: 1, waveIds: [cAce.id, ...ts.map(v => v.id)] };
  aceAi(g, 1);
  const got = g.units.filter(v => v.platoon === cAce.id).map(v => v.id);
  ok(got.length === 3 && got.every(id => ts.slice(0, 3).some(v => v.id === id)) && uOf(g, outside.id)!.platoon === undefined, 'gathering a wave, the computer\'s Ace takes the three nearest tanks in it as her platoon');
  const home = copy(w.s);
  home.ai[1] = { ...home.ai[1], wavePhase: 0, waveIds: [] };
  aceAi(home, 1);
  ok(!home.units.some(v => v.platoon !== undefined), 'at home, none');
  // Its counter: a known Ace leading a platoon is its first target.
  const { s, ace, cx, cy } = scene('ace-platoon-focus');
  const mem = put(s, 0, 'tank', cx + 1, cy + 2, true);
  const p = processAction(s, { type: 'platoon', id: ace.id, ids: [mem.id] });
  ok(aceFocusBonus(p, 1, uOf(p, ace.id)!) === 0, 'plain and unknown, she is any Tank');
  uOf(p, ace.id)!.hero!.shown = 1_000_000;
  ok(aceFocusBonus(p, 1, uOf(p, ace.id)!) === ACE_FOCUS_TILES, 'given away while she leads a platoon, the computer goes for her');
  const lone = copy(s);
  uOf(lone, ace.id)!.hero!.shown = 1_000_000;
  ok(aceFocusBonus(lone, 1, uOf(lone, ace.id)!) === 0, 'given away alone, not singled out (as before)');
}

function platoonSaveTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-platoon-save');
  const mem = put(s, 0, 'tank', cx + 1, cy + 2, true);
  const other = put(s, 1, 'ace', cx + 20, cy, true);
  other.hero = { level: 1, xp: 0, abilityCd: 0 };
  const foeTank = put(s, 1, 'tank', cx + 22, cy, true);
  const p = processAction(s, { type: 'platoon', id: ace.id, ids: [mem.id] });
  const back = migrateState(copy(p))!;
  ok(uOf(back, mem.id)!.platoon === ace.id, 'a platoon survives a save');
  ok(json(tick(migrateState(copy(p))!, 200)) === json(tick(copy(p), 200)), 'and plays on the same');
  const bad = (f: (x: GameState) => void, what: string, id = mem.id) => {
    const j = copy(p);
    f(j);
    ok(uOf(migrateState(j)!, id)!.platoon === undefined, `a platoon mark is dropped: ${what}`);
  };
  bad(x => (uOf(x, mem.id)!.platoon = 1.5), 'not a whole id');
  bad(x => (uOf(x, mem.id)!.platoon = foeTank.id), 'its leader no Ace');
  bad(x => (uOf(x, ace.id)!.hero!.afoot = true), 'its Ace on foot');
  bad(x => (uOf(x, foeTank.id)!.platoon = ace.id), 'on another side\'s tank', foeTank.id);
  const sol = copy(p);
  const r = put(sol, 0, 'rifleman', cx, cy + 4, true);
  r.platoon = ace.id;
  ok(uOf(migrateState(sol)!, r.id)!.platoon === undefined, 'a platoon mark is dropped: on a soldier');
  const play = (x: GameState) => tick(processAction(x, { type: 'ability', id: ace.id }), 300);
  ok(json(play(copy(p))) === json(play(copy(p))), 'replays byte-identically');
  ok(!/"platoon"/.test(json(tick(copy(s), 100))), 'no platoon, no field');
}

// ---------------------------------------------------------------------------------------------
// A4: the nemesis

/** Our Ace and an enemy Ace `d` tiles east of her. */
function rivals(seed: string, d: number) {
  const b = scene(seed);
  const foe = put(b.s, 1, 'ace', b.cx + d, b.cy, true);
  foe.hero = { level: 1, xp: 0, abilityCd: 0 };
  return { ...b, foe };
}

function senseTests(ok: Ok): void {
  const { s, ace, foe } = rivals('ace-sense', ACE_SENSE_RANGE - 2);
  ok(aceKnown(s, uOf(s, foe.id)!, 0) && aceKnown(s, uOf(s, ace.id)!, 1), `within ${ACE_SENSE_RANGE} tiles each knows the other, plain or not`);
  ok(asSeen(s, uOf(s, foe.id)!, 0).kind === 'ace', 'and so the screen shows her as the Ace');
  const t = tick(s, 6);
  ok(json(uOf(t, ace.id)!.hero!.sensed) === json([foe.id]) && json(uOf(t, foe.id)!.hero!.sensed) === json([ace.id]), 'each senses the other');
  const said = t.log.filter(l => /senses the enemy Ace to the east/.test(l.text)).length;
  ok(said === 1, 'we are told once, and which way');
  ok(tick(t, 30).log.filter(l => /senses the enemy Ace/.test(l.text)).length === 1, 'and not again while she stays in range');
  const far = rivals('ace-sense-far', ACE_SENSE_RANGE + 2);
  const ft = tick(far.s, 6);
  ok(!aceKnown(ft, uOf(ft, far.foe.id)!, 0) && uOf(ft, far.ace.id)!.hero!.sensed === undefined, 'further off, nothing');
  const g = copy(far.s);
  uOf(g, far.ace.id)!.hero!.grudge = far.foe.id;
  ok(aceKnown(g, uOf(g, far.foe.id)!, 0), 'with a grudge she senses her rival from twice as far');
  ok(!aceKnown(g, uOf(g, far.ace.id)!, 1), 'one way only');
}

function duelTests(ok: Ok): void {
  const { s, ace, foe } = rivals('ace-duel', ACE_DUEL_RANGE - 1);
  const a = uOf(s, ace.id)!;
  const f = uOf(s, foe.id)!;
  ok(aceFireMul(s, a, { unit: f }) === ACE_DUEL_MUL && aceFireMul(s, f, { unit: a }) === ACE_DUEL_MUL && inDuel(s, a), `within ${ACE_DUEL_RANGE} tiles they duel, ${ACE_DUEL_MUL} each way`);
  const tank = put(s, 1, 'tank', a.x + 2, a.y, true);
  ok(aceFireMul(s, a, { unit: tank }) === 1, 'at anything else, as ever');
  const far = rivals('ace-duel-far', ACE_DUEL_RANGE + 1);
  ok(aceFireMul(far.s, uOf(far.s, far.ace.id)!, { unit: uOf(far.s, far.foe.id)! }) === 1, 'further off, no duel');
  const af = copy(s);
  uOf(af, foe.id)!.hero!.afoot = true;
  ok(aceFireMul(af, uOf(af, ace.id)!, { unit: uOf(af, foe.id)! }) === 1 && !inDuel(af, uOf(af, ace.id)!), 'on foot, no duel');
  uOf(af, ace.id)!.hero!.grudge = foe.id;
  ok(aceFireMul(af, uOf(af, ace.id)!, { unit: uOf(af, foe.id)! }) === ACE_GRUDGE_MUL, 'a grudge bites at any range, on foot or not');
  // In a real shot: the damage a rival takes from her is ACE_DUEL_MUL times a Tank's.
  const hit = (x: GameState, shooter: number, target: number) => {
    const before = uOf(x, target)!.hp;
    let lost = 0;
    walk(x, 40, y => {
      const v = uOf(y, target);
      if (v && !lost && v.hp < before) lost = before - v.hp;
    });
    return lost;
  };
  const d1 = copy(s);
  uOf(d1, ace.id)!.stance = 'guard';
  uOf(d1, foe.id)!.stance = 'hold';
  d1.units = d1.units.filter(u => u.id !== tank.id);
  uOf(d1, foe.id)!.x = uOf(d1, ace.id)!.x + 4;
  const duelHit = hit(d1, ace.id, foe.id);
  ok(duelHit > 0 && Math.abs(duelHit - Math.round(UNITS.ace.weapon!.damage * ACE_DUEL_MUL * DAMAGE_VS.shell.heavy)) <= 1, `her shell does ${duelHit} to a rival in a duel (${UNITS.ace.weapon!.damage} times ${ACE_DUEL_MUL} times the armour)`);
}

function duelMarksTests(ok: Ok): void {
  const { s, ace, foe } = rivals('ace-duel-marks', 4);
  uOf(s, ace.id)!.stance = 'guard';
  uOf(s, foe.id)!.hp = 5;
  uOf(s, ace.id)!.hero!.marks = 2;
  let at = -1;
  const t = walk(s, 60, x => {
    if (at < 0 && uOf(x, foe.id)?.hero?.afoot) at = x.tick;
  });
  ok(at > 0, 'she knocks out the rival Ace');
  ok(uOf(t, ace.id)!.hero!.marks === 2 + ACE_DUEL_MARKS, `for ${ACE_DUEL_MARKS} kill marks`);
  ok(uOf(t, foe.id)!.hero!.grudge === ace.id, 'and the rival holds a grudge against her');
  ok(t.log.some(l => /knocked out the enemy Ace/.test(l.text)), 'we are told');
  // A rival already on foot is one mark.
  const af = rivals('ace-duel-afoot', 2.5);
  uOf(af.s, af.ace.id)!.stance = 'guard';
  const ff = uOf(af.s, af.foe.id)!;
  ff.hero!.afoot = true;
  ff.maxHp = ACE_AFOOT_HP;
  ff.hp = 3;
  const at2 = tick(af.s, 40);
  ok(!uOf(at2, af.foe.id) && uOf(at2, af.ace.id)!.hero!.marks === 1, 'killing a rival on foot is one mark');
}

function rivalComputerTests(ok: Ok): void {
  // Losing a duel, the computer's Ace pulls back home.
  const { s, ace, foe } = rivals('ace-rival-ai', 5);
  const f = uOf(s, foe.id)!;
  f.hp = Math.floor(maxHpOf(f) * (ACE_DUEL_RETREAT - 0.1));
  f.stance = 'guard';
  const r = copy(s);
  aceAi(r, 1);
  const home = homeFor(r, uOf(r, foe.id)!)!;
  const o = uOf(r, foe.id)!.order;
  ok(o.type === 'move' && Math.abs(o.x - buildingCentre(home).x) < 1, 'losing a duel, the computer\'s Ace pulls back home');
  const even = copy(s);
  uOf(even, ace.id)!.hp = 10;
  aceAi(even, 1);
  ok(uOf(even, foe.id)!.order.type !== 'move', 'with the rival weaker, she fights on');
  // A grudge: she goes for her rival when she senses her.
  const g = rivals('ace-rival-grudge', 10);
  uOf(g.s, g.foe.id)!.hero!.grudge = g.ace.id;
  uOf(g.s, g.foe.id)!.stance = 'guard';
  aceAi(g.s, 1);
  const go = uOf(g.s, g.foe.id)!.order;
  ok(go.type === 'attack' && go.target === g.ace.id, 'holding a grudge, she goes for the rival she senses');
}

function kesselTests(ok: Ok): void {
  const convoy = ACT_TWO.find(m => m.id === 'convoy-north')!;
  const bastion = ACT_TWO.find(m => m.id === 'bastion-line')!;
  ok(!!convoy.kessel && !!bastion.kessel, 'Major Kessel is in Convoy North and the Bastion Line');
  let c = newCampaign('Tester');
  c = { ...c, heroes: { ...c.heroes, ace: { ...c.heroes.ace, unlocked: true } } };
  const ctx = missionContext(c, convoy, 'm', 0);
  ok(ctx.kessel === undefined, 'a campaign that has not met him passes nothing');
  const st = createMissionState(campaignMission(c, convoy), ctx);
  ok(st.mission!.kessel?.state === 'waiting' && st.mission!.kessel.level === KESSEL_LEVEL && st.mission!.kessel.marks === KESSEL_MARKS, `he waits to come, at level ${KESSEL_LEVEL} with ${KESSEL_MARKS} marks`);
  ok(!st.units.some(u => u.hero?.nemesis), 'and is not on the field before his time');
  for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(() => {}, o);
  try {
    const pre = copy(st);
    pre.tick = convoy.kessel!.at - 1;
    const t = processAction(pre, { type: 'tick' });
    const k = t.units.find(u => u.hero?.nemesis === 'kessel')!;
    ok(!!k && k.owner === 1 && k.hero!.painted === true && k.hero!.marks === KESSEL_MARKS && k.hero!.level === KESSEL_LEVEL && t.mission!.kessel!.state === 'field' && t.mission!.kessel!.id === k.id, 'at his time he arrives, painted, for the Combine');
    ok(k.order.type === 'attackMove' && t.log.some(l => /Major Kessel/.test(l.text)), 'attack-moving, and we are told');
    ok(st.mission!.kessel!.state === 'waiting', 'the battle before is untouched (his record is replaced, never edited)');
    ok(kesselFate(t) === 'unbeaten', 'standing in his tank he is unbeaten');
    // Knocked out: on foot, and home he gets away.
    const ko = copy(t);
    uOf(ko, k.id)!.hp = 0;
    const kt = processAction(ko, { type: 'tick' });
    ok(uOf(kt, k.id)?.hero?.afoot === true && kesselFate(kt) === 'beaten', 'knocked out, he is on foot: beaten');
    const home = homeFor(kt, uOf(kt, k.id)!)!;
    const hc = buildingCentre(home);
    const by = copy(kt);
    const kk = uOf(by, k.id)!;
    kk.x = home.x - 1.2;
    kk.y = hc.y;
    const esc = processAction(processAction(by, { type: 'tick' }), { type: 'tick' });
    ok(!uOf(esc, k.id) && esc.mission!.kessel!.state === 'escaped' && esc.log.some(l => /got away on foot/.test(l.text)), 'home on foot, he gets away rather than remount');
    ok(kesselFate(esc) === 'beaten', 'and counts as beaten');
    // Killed on foot: destroyed.
    const kill = copy(kt);
    uOf(kill, k.id)!.hp = 0;
    const dead = processAction(kill, { type: 'tick' });
    ok(dead.mission!.kessel!.state === 'destroyed' && kesselFate(dead) === 'destroyed' && dead.log.some(l => /Major Kessel is dead/.test(l.text)), 'killed on foot, he is destroyed');
    // The campaign carries him.
    const won = copy(esc);
    won.mission!.result = 'won';
    const out = missionOutcome(won)!;
    ok(out.kessel === 'beaten', 'the outcome says he got away');
    const c2 = applyOutcome(c, convoy, out);
    ok(c2.kessel?.beaten === 1 && !c2.kessel.destroyed, 'the campaign counts it');
    const ctx2 = missionContext(c2, bastion, 'm2', 0);
    const st2 = createMissionState(campaignMission(c2, bastion), ctx2);
    const s2 = kesselStrength(1);
    ok(ctx2.kessel === 1 && st2.mission!.kessel!.level === KESSEL_LEVEL + 1 && st2.mission!.kessel!.marks === KESSEL_MARKS + KESSEL_MARKS_PER_RETURN && s2.level === KESSEL_LEVEL + 1, 'at the Bastion Line he is back, a level stronger with more marks');
    const unb = applyOutcome(c, convoy, { ...out, kessel: 'unbeaten' });
    ok(unb.kessel?.beaten === 0, 'never knocked out, he comes back as he was');
    const wonDead = copy(dead);
    wonDead.mission!.result = 'won';
    const c3 = applyOutcome(c, convoy, missionOutcome(wonDead)!);
    ok(c3.kessel?.destroyed === true, 'destroyed, the campaign remembers');
    const ctx3 = missionContext(c3, bastion, 'm3', 0);
    ok(ctx3.kessel === null && createMissionState(campaignMission(c3, bastion), ctx3).mission!.kessel === undefined, 'and he never comes again');
    ok(applyOutcome(c3, bastion, { ...out, missionId: bastion.id, kessel: 'beaten' }).kessel?.destroyed === true, 'nothing brings him back');
    // A mission without him says nothing of him.
    const other = MISSIONS.find(m => !m.kessel)!;
    const os = createMissionState(campaignMission(c, other), missionContext(c, other, 'o', 0));
    const oo = copy(os);
    oo.mission!.result = 'won';
    ok(os.mission!.kessel === undefined && missionOutcome(oo)!.kessel === undefined && applyOutcome(c, other, missionOutcome(oo)!).kessel === undefined, 'a mission without him leaves the campaign\'s record alone');
    // The campaign save.
    const save = newCampaignSave('c1', 'Camp', 'Tester', 0);
    const withK = (k: unknown) => migrateCampaignSave({ ...save, campaign: { ...c2, kessel: k } })!.campaign.kessel;
    ok(json(withK({ beaten: 2 })) === json({ beaten: 2 }) && json(withK({ beaten: 1, destroyed: true })) === json({ beaten: 1, destroyed: true }), 'the campaign save keeps him');
    for (const bad of [{ beaten: -1 }, { beaten: 1.5 }, { beaten: 'x' }, 'x', null]) ok(withK(bad) === undefined, `an unsound record is dropped (${json(bad)})`);
    ok(json(withK({ beaten: 1, destroyed: 'yes' })) === json({ beaten: 1 }), 'an unsound destroyed is dropped');
    // The battle save.
    const back = migrateState(copy(t))!;
    ok(json(back.mission!.kessel) === json(t.mission!.kessel) && uOf(back, k.id)!.hero!.nemesis === 'kessel', 'a battle save keeps him');
    const junkK: [string, unknown][] = [['state', 'gone'], ['level', 0], ['marks', 99], ['at', -1], ['id', undefined], ['say', 3], ['tx', 'x']];
    for (const [key, v] of junkK) {
      const j = copy(t) as unknown as { mission: { kessel: Record<string, unknown> } };
      j.mission.kessel[key] = v;
      ok(migrateState(j)!.mission!.kessel === undefined, `an unsound record is dropped (${key} ${json(v)})`);
    }
  } finally {
    for (const o of [0, 1, 2, 3] as Owner[]) setAutopilotAi(null, o);
  }
}

function nemesisSaveTests(ok: Ok): void {
  const { s, ace, foe } = rivals('ace-nemesis-save', 6);
  uOf(s, ace.id)!.hero = { level: 1, xp: 0, abilityCd: 0, sensed: [foe.id], grudge: foe.id };
  const back = migrateState(copy(s))!;
  ok(json(uOf(back, ace.id)!.hero!.sensed) === json([foe.id]) && uOf(back, ace.id)!.hero!.grudge === foe.id, 'sensed rivals and a grudge survive a save');
  ok(json(tick(migrateState(copy(s))!, 200)) === json(tick(copy(s), 200)), 'and play on the same');
  const junk: [string, unknown][] = [['sensed', []], ['sensed', [1.5]], ['sensed', 'x'], ['grudge', 0], ['grudge', 'x'], ['nemesis', 'bob']];
  for (const [k, v] of junk) {
    const j = copy(s) as unknown as { units: { id: number; hero: Record<string, unknown> }[] };
    j.units.find(u => u.id === ace.id)!.hero[k] = v;
    ok((migrateState(j)!.units.find(u => u.id === ace.id)!.hero as unknown as Record<string, unknown>)[k] === undefined, `an unsound ${k} is dropped (${json(v)})`);
  }
  const play = (x: GameState) => tick(x, 400);
  ok(json(play(copy(s))) === json(play(copy(s))), 'a duel replays byte-identically');
  const lone = scene('ace-nemesis-lone');
  ok(!/"sensed"|"grudge"/.test(json(tick(lone.s, 200))), 'one Ace alone carries none of it');
}

// ---------------------------------------------------------------------------------------------
// A5: ram and last stand

function ramTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-ram');
  const v = put(s, 1, 'tank', cx + 1.2, cy, true);
  const far = put(s, 1, 'tank', cx + 6, cy + 3, true);
  ok(processAction(s, { type: 'ram', id: ace.id }) === s, 'out of Overdrive, no ram');
  const od = processAction(s, { type: 'ability', id: ace.id });
  ok(ramProblem(od, 0, ace.id) === null, 'in Overdrive with a vehicle beside her, she may ram');
  const r = processAction(od, { type: 'ram', id: ace.id });
  ok(r !== od && uOf(r, ace.id)!.hero!.ram === v.id, 'the ram is set on the vehicle beside her');
  const vMax = maxHpOf(uOf(od, v.id)!);
  const aMax = maxHpOf(uOf(od, ace.id)!);
  const vHp = uOf(od, v.id)!.hp;
  const aHp = uOf(od, ace.id)!.hp;
  const t = processAction(r, { type: 'tick' });
  ok(uOf(t, v.id)!.hp === vHp - Math.round(vMax * ACE_RAM_SHARE), `it loses ${Math.round(ACE_RAM_SHARE * 100)}% of its health`);
  ok(uOf(t, ace.id)!.hp === aHp - Math.round(aMax * ACE_RAM_SELF), `she loses ${Math.round(ACE_RAM_SELF * 100)}% of hers`);
  ok(Math.abs((uOf(t, v.id)!.stun ?? 0) - t.tick - ACE_RAM_STUN_TICKS) <= 1, `and is stunned for ${ACE_RAM_STUN_TICKS / 10} seconds`);
  ok(uOf(t, ace.id)!.hero!.rammed === true && processAction(t, { type: 'ram', id: ace.id }) === t, 'once per Overdrive');
  ok(t.log.some(l => /rammed an enemy vehicle/.test(l.text)), 'we are told');
  // Stunned: it neither moves nor fires.
  const st = copy(t);
  const sv = uOf(st, v.id)!;
  sv.stance = 'guard';
  const fired = walk(st, ACE_RAM_STUN_TICKS - 2, x => {
    const y = uOf(x, v.id);
    if (y && y.cooldown > 0) sv.kills = -1;
  });
  ok(sv.kills !== -1 && uOf(fired, v.id)!.x === uOf(t, v.id)!.x, 'stunned, it neither fires nor moves');
  const after = tick(t, ACE_RAM_STUN_TICKS + 1);
  ok(uOf(after, v.id)?.stun === undefined, 'and then it is itself again');
  // A new Overdrive, a new ram.
  const again = copy(after);
  uOf(again, ace.id)!.hero!.abilityCd = 0;
  delete uOf(again, ace.id)!.hero!.active;
  const t2 = tick(again, 1);
  ok(uOf(t2, ace.id)!.hero!.rammed === undefined, 'out of Overdrive the ram comes back');
  // Nothing beside her: refused. On foot: refused. A soldier is no vehicle.
  const none = copy(od);
  none.units = none.units.filter(u => u.id !== v.id);
  ok(processAction(none, { type: 'ram', id: ace.id }) === none && !!far, 'with no vehicle within reach, refused');
  const sol = copy(none);
  put(sol, 1, 'rifleman', cx + 1, cy, true);
  ok(processAction(sol, { type: 'ram', id: ace.id }) === sol, 'a soldier is no vehicle');
  const af = copy(od);
  uOf(af, ace.id)!.hero!.afoot = true;
  ok(processAction(af, { type: 'ram', id: ace.id }) === af, 'on foot, refused');
  // A ram that destroys is a kill: credit and a mark.
  const fin = copy(r);
  uOf(fin, v.id)!.hp = 5;
  const ft = tick(fin, 2);
  ok(!uOf(ft, v.id) && uOf(ft, ace.id)!.hero!.marks === 1 && ft.players[0].stats.killed === 1, 'a ram that finishes it is a kill and a mark');
}

function standTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-stand');
  const a = uOf(s, ace.id)!;
  a.hp = Math.floor(maxHpOf(a) * ACE_STAND_AT) - 1;
  const t = tick(s, 1);
  const h = uOf(t, ace.id)!.hero!;
  ok(h.stood === true && h.stand !== undefined && h.stand - t.tick >= ACE_STAND_TICKS - 1 && h.stand - t.tick <= ACE_STAND_TICKS, `below ${Math.round(ACE_STAND_AT * 100)}% she makes a last stand for ${ACE_STAND_TICKS / 10} seconds`);
  ok(standing(t, uOf(t, ace.id)!) && t.log.some(l => /last stand/.test(l.text)), 'and we are told');
  const tank = put(t, 1, 'tank', cx + 3, cy, true);
  ok(aceFireMul(t, uOf(t, ace.id)!, { unit: tank }) === ACE_STAND_MUL, `her shots do ${ACE_STAND_MUL} at anything`);
  // Once a life.
  const later = tick(t, ACE_STAND_TICKS + 1);
  ok(!standing(later, uOf(later, ace.id)!) && uOf(later, ace.id)!.hero!.stood === true, 'it ends, and does not come again in this tank');
  // A kill mends her.
  const mend = copy(t);
  const m = uOf(mend, ace.id)!;
  const before = m.hp;
  aceMark(mend, m, tank);
  ok(m.hp === before + Math.round(maxHpOf(m) * ACE_STAND_HEAL), `each kill gives back ${Math.round(ACE_STAND_HEAL * 100)}% of her health`);
  // Remounted, a new life.
  const af = afootScene('ace-stand-remount');
  uOf(af.s, af.ace.id)!.hero!.stood = true;
  const r = tick(af.s, ACE_REMOUNT_TICKS + 1);
  ok(uOf(r, af.ace.id)!.hero!.stood === undefined, 'remounted, a new life brings a new last stand');
  // The computer finishes an Ace it knows in her last stand.
  const k = copy(t);
  ok(aceFocusBonus(k, 1, uOf(k, ace.id)!) === 0, 'plain and unknown, she is any Tank');
  uOf(k, ace.id)!.hero!.shown = 1_000_000;
  ok(aceFocusBonus(k, 1, uOf(k, ace.id)!) === ACE_FOCUS_TILES, 'known in her last stand, the computer goes for her');
}

function ramComputerTests(ok: Ok): void {
  const { s, cx, cy } = scene('ace-ram-ai');
  s.units = [];
  const c = put(s, 1, 'ace', cx, cy);
  c.hero = { level: 1, xp: 0, abilityCd: 0, active: { kind: 'overdrive', until: 1_000 } };
  const v = put(s, 0, 'tank', cx + 1.2, cy, true);
  aceAi(s, 1);
  ok(uOf(s, c.id)!.hero!.ram === v.id, 'in Overdrive with one of ours beside her, the computer\'s Ace rams it');
}

function standSaveTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-stand-save');
  const v = put(s, 1, 'tank', cx + 2, cy, true);
  uOf(s, ace.id)!.hero = { level: 1, xp: 0, abilityCd: 0, ram: v.id, rammed: true, stood: true, stand: 300 };
  uOf(s, v.id)!.stun = 12;
  const back = migrateState(copy(s))!;
  const bh = uOf(back, ace.id)!.hero!;
  ok(bh.ram === v.id && bh.rammed === true && bh.stood === true && bh.stand === 300 && uOf(back, v.id)!.stun === 12, 'ram, last stand and a stun survive a save');
  ok(json(tick(migrateState(copy(s))!, 100)) === json(tick(copy(s), 100)), 'and play on the same');
  const junk: [string, unknown][] = [['ram', 0], ['ram', 'x'], ['rammed', 1], ['stood', 'y'], ['stand', -1]];
  for (const [k, val] of junk) {
    const j = copy(s) as unknown as { units: { id: number; hero: Record<string, unknown> }[] };
    j.units.find(u => u.id === ace.id)!.hero[k] = val;
    ok((migrateState(j)!.units.find(u => u.id === ace.id)!.hero as unknown as Record<string, unknown>)[k] === undefined, `an unsound ${k} is dropped (${json(val)})`);
  }
  const nostood = copy(s) as unknown as { units: { id: number; hero: Record<string, unknown> }[] };
  delete nostood.units.find(u => u.id === ace.id)!.hero.stood;
  ok(migrateState(nostood)!.units.find(u => u.id === ace.id)!.hero!.stand === undefined, 'a stand without its spent mark is dropped');
  const bs = copy(s) as unknown as { units: { id: number; stun?: unknown }[] };
  bs.units.find(u => u.id === v.id)!.stun = 2.5;
  ok(migrateState(bs)!.units.find(u => u.id === v.id)!.stun === undefined, 'an unsound stun is dropped');
  const play = (x: GameState) => tick(x, 300);
  ok(json(play(copy(s))) === json(play(copy(s))), 'replays byte-identically');
}

// ---------------------------------------------------------------------------------------------
// A6: taking the wheel

function wheelTests(ok: Ok): void {
  const { s, ace, cx, cy } = scene('ace-wheel');
  const a = uOf(s, ace.id)!;
  a.hero = { level: 3, xp: 250, abilityCd: 0, afoot: true, marks: 4, talents: 'a-' };
  a.maxHp = 80;
  a.hp = 50;
  const tank = put(s, 0, 'tank', cx + 1.2, cy, true);
  tank.hp = 210;
  const foeTank = put(s, 1, 'tank', cx - 1.2, cy, true);
  const atomic = put(s, 0, 'atomictank', cx, cy + 1.2, true);
  ok(processAction(s, { type: 'wheel', id: tank.id }) === s, 'a Tank cannot take the wheel');
  const w = processAction(s, { type: 'wheel', id: ace.id });
  const b = uOf(w, ace.id)!;
  ok(w !== s && b.hero!.wheel === 'tank' && !b.hero!.afoot && !uOf(w, tank.id), 'on foot, she climbs into the Tank beside her, which leaves the field');
  ok(b.x === tank.x && b.y === tank.y, 'and takes its place');
  ok(unitSpecOf(w, b).category === 'vehicle' && unitSpecOf(w, b).weapon === UNITS.tank.weapon && unitSpecOf(w, b).speed === UNITS.tank.speed, 'she fights on its numbers');
  ok(maxHpOf(b) === heroMaxHp(w, b, 3) && maxHpOf(b) > UNITS.tank.hp, 'her level on its health');
  ok(b.hp === Math.round(maxHpOf(b) * (210 / UNITS.tank.hp)), 'at its share of health');
  ok(b.hero!.marks === 4 && b.hero!.talents === 'a-' && b.hero!.level === 3, 'with her marks and talents');
  ok(processAction(w, { type: 'ability', id: ace.id }) !== w, 'and her Overdrive');
  ok(asSeen(w, b, 1).kind === 'tank' && aceLook(b) === 'tank', 'plain, the enemy sees the Tank she drives');
  // Never an enemy's, never an Atomic Tank, never twice, never in her prototype.
  const solo = copy(s);
  solo.units = solo.units.filter(u => u.id !== tank.id);
  ok(processAction(solo, { type: 'wheel', id: ace.id }) === solo && !!foeTank && !!atomic, 'an enemy tank or an Atomic Tank is never hers to take');
  ok(processAction(w, { type: 'wheel', id: ace.id }) === w, 'in a tank already, refused');
  const proto = scene('ace-wheel-proto');
  put(proto.s, 0, 'tank', proto.cx + 1, proto.cy, true);
  ok(processAction(proto.s, { type: 'wheel', id: proto.ace.id }) === proto.s, 'in her prototype, refused');
  // Knocked out again: on foot, marks halved again.
  const ko = copy(w);
  uOf(ko, ace.id)!.hp = 0;
  const k = tick(ko, 1);
  ok(uOf(k, ace.id)!.hero!.afoot === true && uOf(k, ace.id)!.hero!.wheel === undefined && uOf(k, ace.id)!.hero!.marks === 2, 'knocked out, she bails out again, her marks halved again');
}

function wheelHomeTests(ok: Ok): void {
  const { s, ace } = afootScene('ace-wheel-home');
  const a = uOf(s, ace.id)!;
  const tank = put(s, 0, 'flametank', a.x + 1, a.y, true);
  tank.hp = 240;
  const w = processAction(s, { type: 'wheel', id: ace.id });
  ok(uOf(w, ace.id)!.hero!.wheel === 'flametank', 'beside home she takes the wheel of a Flame Tank');
  const t = tick(w, ACE_REMOUNT_TICKS + 1);
  const b = uOf(t, ace.id)!;
  ok(!b.hero!.wheel && maxHpOf(b) === UNITS.ace.hp && b.hp === maxHpOf(b), 'home, her prototype comes back');
  const back = t.units.filter(u => u.owner === 0 && u.kind === 'flametank');
  ok(back.length === 1 && Math.abs(back[0].hp - 240) <= 2, 'and the Flame Tank is handed back as worn as it was');
  ok(t.players[0].credits === 5000 - ACE_REMOUNT_COST, 'for the prototype\'s price');
  // Away from home, she keeps the borrowed tank.
  const far = afootScene('ace-wheel-far', 12);
  const fa = uOf(far.s, far.ace.id)!;
  put(far.s, 0, 'tank', fa.x + 1, fa.y, true);
  const fw = tick(processAction(far.s, { type: 'wheel', id: far.ace.id }), ACE_REMOUNT_TICKS + 5);
  ok(uOf(fw, far.ace.id)!.hero!.wheel === 'tank', 'away from home she keeps it');
}

function wheelComputerTests(ok: Ok): void {
  const s = createInitialState('ace-wheel-ai', 'ace-wheel-ai', { seed: 'ace-wheel-ai', createdAt: 0, setup: SETUP });
  s.units = [];
  const cx = Math.floor(s.mapW / 2) + 0.5;
  const cy = Math.floor(s.mapH / 2) + 0.5;
  const c = put(s, 1, 'ace', cx, cy);
  c.hero = { level: 1, xp: 0, abilityCd: 0, afoot: true };
  const t = put(s, 1, 'tank', cx + 4, cy);
  const g = copy(s);
  aceAi(g, 1);
  const o = uOf(g, c.id)!.order;
  ok(o.type === 'move' && Math.abs(o.x - t.x) < 1, 'the computer walks its Ace on foot to a tank of its own close by');
  const near = copy(s);
  uOf(near, t.id)!.x = cx + 1;
  aceAi(near, 1);
  ok(uOf(near, c.id)!.hero!.wheel === 'tank' && !uOf(near, t.id), 'and beside it she takes the wheel');
  const kess = copy(near);
  uOf(kess, c.id)!.hero = { level: 1, xp: 0, abilityCd: 0, afoot: true, nemesis: 'kessel' };
  kess.units.push({ ...uOf(s, t.id)!, id: 9999, x: cx + 1 });
  aceAi(kess, 1);
  ok(uOf(kess, c.id)!.hero!.wheel === undefined, 'Major Kessel never does: he walks home to get away');
}

function wheelSaveTests(ok: Ok): void {
  const { s, ace } = scene('ace-wheel-save');
  uOf(s, ace.id)!.hero = { level: 1, xp: 0, abilityCd: 0, wheel: 'bastion', remount: 30 };
  uOf(s, ace.id)!.maxHp = 900;
  const back = migrateState(copy(s))!;
  ok(uOf(back, ace.id)!.hero!.wheel === 'bastion' && uOf(back, ace.id)!.hero!.remount === 30, 'at the wheel, with her remount count, survives a save');
  ok(json(tick(migrateState(copy(s))!, 200)) === json(tick(copy(s), 200)), 'and plays on the same');
  for (const bad of ['atomictank', 'rifleman', 'ace', 3, 'x']) {
    const j = copy(s) as unknown as { units: { id: number; hero: Record<string, unknown> }[] };
    j.units.find(u => u.id === ace.id)!.hero.wheel = bad;
    const h = migrateState(j)!.units.find(u => u.id === ace.id)!.hero!;
    ok(h.wheel === undefined && h.remount === undefined, `an unsound wheel is dropped (${json(bad)})`);
  }
  const both = copy(s);
  uOf(both, ace.id)!.hero!.afoot = true;
  ok(uOf(migrateState(both)!, ace.id)!.hero!.wheel === undefined, 'on foot and at a wheel at once: the wheel goes');
  const play = (x: GameState) => tick(processAction(x, { type: 'ability', id: ace.id }), 300);
  ok(json(play(copy(s))) === json(play(copy(s))), 'replays byte-identically');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Ace: kill marks', quiet(marksTests)],
  ['Ace: repainting', quiet(paintTests)],
  ['Ace: plain colours', quiet(plainTests)],
  ['Ace: given away', quiet(giveAwayTests)],
  ['Ace: dread', quiet(dreadTests)],
  ['Ace: the computer', quiet(computerTests)],
  ['Ace: marks in the campaign', campaignTests],
  ['Ace: marks in free play', quiet(freePlayTests)],
  ['Ace: saves and replay', quiet(saveTests)],
  ['Ace: forged orders never take a hero', quiet(forgedTests)],
  ['Ace: no Ace, no change', absentTests],
  ['Ace A2: bailed out', quiet(bailTests)],
  ['Ace A2: unseen on foot', quiet(afootSeenTests)],
  ['Ace A2: remounting', quiet(remountTests)],
  ['Ace A2: taken prisoner', quiet(captureTests)],
  ['Ace A2: on foot in a mission', afootMissionTests],
  ['Ace A2: the computer', quiet(afootComputerTests)],
  ['Ace A2: saves and replay', quiet(afootSaveTests)],
  ['Ace A3: forming a platoon', quiet(platoonTests)],
  ['Ace A3: the platoon in battle', quiet(platoonEffectTests)],
  ['Ace A3: the computer', quiet(platoonComputerTests)],
  ['Ace A3: saves and replay', quiet(platoonSaveTests)],
  ['Ace A4: sensing a rival', quiet(senseTests)],
  ['Ace A4: the duel', quiet(duelTests)],
  ['Ace A4: duel marks and the grudge', quiet(duelMarksTests)],
  ['Ace A4: the computer', quiet(rivalComputerTests)],
  ['Ace A4: Major Kessel', kesselTests],
  ['Ace A4: saves and replay', quiet(nemesisSaveTests)],
  ['Ace A5: ram', quiet(ramTests)],
  ['Ace A5: last stand', quiet(standTests)],
  ['Ace A5: the computer', quiet(ramComputerTests)],
  ['Ace A5: saves and replay', quiet(standSaveTests)],
  ['Ace A6: taking the wheel', quiet(wheelTests)],
  ['Ace A6: home again', quiet(wheelHomeTests)],
  ['Ace A6: the computer', quiet(wheelComputerTests)],
  ['Ace A6: saves and replay', quiet(wheelSaveTests)],
];
