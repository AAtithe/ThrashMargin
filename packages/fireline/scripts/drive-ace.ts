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
import { aceAi, aceHit, aceKnown, asSeen } from '../src/sim/ace';
import { buildingCentre } from '../src/sim/grid';
import { missionOutcome } from '../src/sim/mission';
import {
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
import { addBuilding, addUnit, createInitialState, migrateState } from '../src/sim/state';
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
];
