/**
 * A battle on ground of its own (dalegarth-design.md, D9): one engine for every field, and for a field handed over. Pure:
 * whole numbers, dice from `Field.rng`, and any number of ticks at once the same as one by one.
 *
 * fields.ts has the ground and who stands on it; fieldbody.ts how much room a company takes; fieldstep.ts how it goes about
 * its order; fieldfight.ts blows, arrows and hearts; fieldhours.ts Bosworth's hours; captain.ts whoever you do not order;
 * fieldread.ts what the screens may ask. What the others are to use is given out again from here.
 *
 * Marks that may be read when it is over, each the tick it happened: `cause` (whose you are was said), `vans` (the vans met),
 * `charge` (the king rode), `turn` (the day was decided). `struck` is how many of your men came to blows or loosed at anybody
 * after you had said whose you were; `tried`, how many had to do with the king's watch before you had.
 */
import { captainsLook } from './captain';
import { FIELDS, SQUARE, START, others } from './fields';
import { FILE, bodyAt, dry, faceTo, farFrom, filesFor, gap, inField, sideOn, turnBy, type Body } from './fieldbody';
import { APART, FLIGHT, LOOSE, PARTED, REACH, RELEASE, ROUND, SHAFTS, against, breakUp, count, dice, foesTouching, mark, rideDown, round, say, shoots, sideOf, up, volley } from './fieldfight';
import { counselled, declared, heeds, hours, leaves, orderAtBosworth } from './fieldhours';
import { BRINK, chargesHome, filesWanted, foeOf, meant, runHome, setState } from './fieldstep';
import type { Company, CompanyOrder, Field, FieldId, FieldOrder, FieldSide, GameState, Own } from './types';

export interface Host {
  own: readonly Own[];
  seed: number;
  difficulty: GameState['setup']['difficulty'];
  /** Practice at the butts, 0 to 100. */
  practice: number;
  /** Bosworth: the crown is in play; what Lathom thinks of you, 0 to 100; and the state you come in, 0 to 100 each. */
  open: boolean;
  trust: number;
  wind: number;
  heart: number;
  /** Came late to it. */
  late: boolean;
}
/** Once it is decided it goes on so long, for whoever is running and whoever is after them. */
export const AFTER = 200;
const HARD = { gentle: 0, fair: 1, hard: 2 };
const WITH = { arms: 4, bill: 3, horse: 2, bow: 1, gun: 0, pike: 5 };
const fresh = (id: number, party: number, name: string, arm: Company['arm'], men: number, heart: number, wind: number, x: number, y: number, face: number): Company =>
  ({ id, party, name, arm, men, began: men, heart, wind, x: Math.round(x), y: Math.round(y), face, files: filesFor(arm, men), order: { do: 'hold' }, state: 'stand', foe: -1, shafts: SHAFTS[arm], since: 0, turned: false });

/** The field as it stands before the first tick. Your companies are party 0, in the order of `own` and with its ids. */
export function newField(id: FieldId, h: Host): Field {
  const plan = FIELDS[id];
  const who = others(id, h);
  const f: Field = {
    id, tick: 0, rng: h.seed | 0, said: [], handed: false, won: null,
    marks: { hard: HARD[h.difficulty], practice: h.practice, open: h.open ? 1 : 0, trust: h.trust, late: h.late ? 1 : 0, struck: 0 },
    parties: [{ key: 'you', name: 'Yours', side: id === 'bosworth' ? -1 : 0, captain: null }, ...who.parties.map(p => ({ key: p.key, name: p.name, side: p.side, captain: null }))],
    companies: [],
  };
  const at = START[id];
  // Yours stand in a line, in the order they came, and in a second behind it when there are many. To the ford they come down the lane, one after another, and have it to do.
  const half = Math.ceil(h.own.length / 2);
  const lane = id === 'esk';
  const rows = lane ? h.own.map(o => [o]) : h.own.length > 6 ? [h.own.slice(0, half), h.own.slice(half)] : [h.own];
  const [fx, fy] = at.face === 0 ? [1, 0] : [0, -1];
  const late = h.late ? (id === 'bosworth' ? 500 : 350) : 0;
  rows.forEach((row, r) => {
    const wide = row.map(o => filesFor(o.arm, o.men) * FILE[o.arm] + 60);
    let along = -Math.floor(wide.reduce((n, w) => n + w, 0) / 2);
    row.forEach((o, k) => {
      const side = along + Math.floor(wide[k] / 2);
      along += wide[k];
      const back = r * (lane ? 220 : 260) + late;
      const heart = 42 + Math.round((h.heart * 38) / 100) + (o.arm === 'arms' ? 6 : 0);
      f.companies.push(fresh(o.id, 0, o.name, o.arm, o.men, heart, Math.max(25, Math.min(100, h.wind)), at.x - fx * back - fy * side, at.y - fy * back + fx * side, at.face));
    });
  });
  let next = Math.max(99, ...h.own.map(o => o.id)) + 1;
  for (const r of who.rows) f.companies.push(fresh(next++, who.parties.findIndex(p => p.key === r.party) + 1, r.name, r.arm, r.men, r.heart, 100, r.x, r.y, r.face));
  who.parties.forEach((p, i) => { if (p.captain) f.parties[i + 1].captain = { name: p.captain, company: f.companies.filter(c => c.party === i + 1)[p.with].id, alive: true }; });
  // Yours goes with the stoutest company that is not bowmen.
  const stout = f.companies.filter(c => c.party === 0).sort((a, b) => WITH[b.arm] - WITH[a.arm] || b.men - a.men || a.id - b.id)[0];
  if (stout) f.parties[0].captain = { name: 'your captain', company: stout.id, alive: true };
  if (dice(f, 100) < plan.rain) { f.marks.rain = 1; say(f, 'It is raining, and the bowstrings are wet. Arrows will do less today.', 'plain'); }
  return f;
}

/** Why a company cannot be told a thing, or null. The captains' orders are held to it as well as yours. */
export function companyRefusal(f: Field, c: Company | undefined, o: CompanyOrder): string | null {
  if (!c) return 'There is no such company.';
  if (c.state === 'gone') return c.men ? 'They have left the field.' : 'There is nobody left of them.';
  if (c.state === 'rout') return 'They are running, and hear nobody.';
  if (!o || typeof o !== 'object') return 'That is not an order.';
  const plan = FIELDS[f.id];
  switch (o.do) {
    case 'hold': case 'back': case 'reserve': return null;
    case 'go':
      if (!Number.isInteger(o.x) || !Number.isInteger(o.y) || !inField(plan, o.x, o.y)) return 'That is off the field.';
      return dry(plan, o.x, o.y) ? null : 'That is deep water.';
    case 'at': case 'charge': {
      const foe = foeOf(f, o.foe);
      if (!foe) return 'There is no such company.';
      if (!against(f, c, foe) && sideOf(f, c) === -1) return mark(f, 'cause') ? 'You have declared for nobody.' : 'You have not said whose you are.';
      if (!against(f, c, foe)) return sideOf(f, foe) === -1 ? 'They are nobody’s enemy today.' : 'Those are friends.';
      if (foe.state === 'gone') return 'They have left the field.';
      return o.do === 'charge' && c.arm === 'gun' ? 'Guns do not charge.' : null;
    }
    default: return 'That is not an order.';
  }
}
/** Why a company cannot be told to hold its fire, or to shoot as it sees fit, or null. */
function fireRefusal(c: Company | undefined, hold: boolean): string | null {
  if (!c) return 'There is no such company.';
  if (typeof hold !== 'boolean') return 'That is not an order.';
  if (!shoots(c)) return 'They have nothing to shoot with.';
  if (c.state === 'gone') return c.men ? 'They have left the field.' : 'There is nobody left of them.';
  if (c.state === 'rout') return 'They are running, and hear nobody.';
  if (hold && c.shafts <= 0) return 'They have no arrows left to keep.';
  return hold === !!c.still ? (hold ? 'They are holding their fire already.' : 'They shoot as they see fit already.') : null;
}
/** Why an order cannot be given on this field, in words for the screen, or null. */
export function orderRefusal(f: Field, o: FieldOrder): string | null {
  if (f.won !== null || mark(f, 'turn')) return 'It is over.';
  if (f.handed) return 'Your captain has the field.';
  if (!o || typeof o !== 'object') return 'That is not an order.';
  if (o.do === 'cause' || o.do === 'counsel' || o.do === 'leave') return orderAtBosworth(f, o);
  if (o.do !== 'company' && o.do !== 'fire') return 'That is not an order.';
  const c = foeOf(f, o.id);
  if (c && c.party) return 'Those are not your men to order.';
  return o.do === 'fire' ? fireRefusal(c, o.hold) : companyRefusal(f, c, o.order);
}
/** An order that has not been refused, on a draft. */
export function giveOrder(f: Field, o: FieldOrder): void {
  if (o.do === 'cause') return declared(f, o.side);
  if (o.do === 'counsel') return counselled(f, o.say);
  if (o.do === 'leave') return leaves(f);
  const c = foeOf(f, o.id)!;
  if (o.do === 'fire') {
    if (!o.hold) { delete c.still; return; }
    c.still = true;
    // Whoever was told to loose at somebody stops, and stands.
    if (c.order.do === 'at') c.order = { do: 'hold' };
    return;
  }
  const t = o.order;
  // Told whom to loose at, they loose.
  if (t.do === 'at') delete c.still;
  const off = `off${c.id}`;
  delete c.held;
  // Told to fall back when it can go no farther without leaving, it leaves.
  if (t.do !== 'back') delete f.marks[off];
  else if (c.order.do === 'back' && c.state === 'stand') f.marks[off] = 1;
  c.order = t.do === 'go' ? { do: 'go', x: t.x, y: t.y, ...(t.fast ? { fast: true as const } : {}) } : t.do === 'at' || t.do === 'charge' ? { do: t.do, foe: t.foe } : { do: t.do };
}

/** So many ticks of it, on a draft. Stops when it is over. */
export function fight(f: Field, ticks: number): void {
  for (let i = 0; i < ticks && f.won === null; i++) tick(f);
}
const goesAt = (c: Company): number => (c.order.do === 'at' || c.order.do === 'charge' ? c.order.foe : -1);
function tick(f: Field): void {
  f.tick++;
  if (f.id === 'bosworth') hours(f);
  if (!mark(f, 'turn')) captainsLook(f);
  const n = f.companies.length;
  const bodies: Body[] = f.companies.map(c => bodyAt(c));
  const sides = f.companies.map(c => sideOf(f, c));
  for (let k = 0; k < n; k++) {
    // Taken from either end by turns, so that nobody is always first.
    const i = f.tick % 2 ? k : n - 1 - k;
    const c = f.companies[i];
    if (c.state === 'gone') continue;
    if (c.state === 'rout') { runHome(f, c); bodies[i] = bodyAt(c); continue; }
    const within = c.state === 'fight' ? PARTED : REACH;
    const at = goesAt(c);
    let best = -1;
    let most = 0;
    if (sides[i] !== -1 || c.party === 0) for (let j = 0; j < n; j++) {
      const o = f.companies[j];
      if (sides[j] === sides[i] || !up(o) || !against(f, c, o)) continue;
      const g = gap(bodies[i], bodies[j]);
      if (g > within) continue;
      // Whom it is at already, then whom it was told to go at, then whoever is in front.
      const w = (o.id === c.foe && c.state === 'fight' ? 4000 : 0) + (at === o.id ? 2000 : 0) + (sideOn(bodies[i], bodies[j]) === 'front' ? 1000 : 0) - g;
      if (best < 0 || w > most) { best = j; most = w; }
    }
    beaten(f, c);
    if (best >= 0) {
      const foe = f.companies[best];
      if (c.state !== 'fight') { chargesHome(f, c); setState(f, c, 'fight'); }
      c.foe = foe.id;
      // At every tick of it: a cause may be declared in the middle of a fight, and what follows is struck for somebody.
      hasStruck(f, c);
      if (c.order.do === 'back' || (goesAt(c) === foe.id && gap(bodies[i], bodies[best]) > REACH)) {
        if (c.order.do !== 'back' || f.tick % 2) { const m = meant(f, i, bodies); c.x = m.x; c.y = m.y; }
      } else if ((f.tick + i) % 9 === 0) {
        // They square up to whoever they are at, unless there are others at them in front.
        const by = turnBy(c.face, sideOn(bodies[i], bodies[best]) === 'front' ? (foe.face + 8) % 16 : faceTo(bodies[best].x - bodies[i].x, bodies[best].y - bodies[i].y, c.face));
        if (Math.abs(by) > 1 && (Math.abs(by) < 5 || sideOn(bodies[i], bodies[best]) !== 'front')) c.face = (c.face + (by > 0 ? 1 : 15)) % 16;
      }
    } else {
      const m = meant(f, i, bodies);
      c.x = m.x; c.y = m.y; c.face = m.face;
      if (m.blocked) c.held = f.tick + 40; else if (c.held && c.held <= f.tick) delete c.held;
      if (m.round) c.round = m.round; else if (c.round && Math.abs(c.round) <= f.tick) delete c.round;
      if (m.state === 'loose') { if (c.foe !== m.foe) c.since = f.tick; hasStruck(f, c); }
      setState(f, c, m.state);
      c.foe = m.foe;
    }
    if (!inField(FIELDS[f.id], c.x, c.y) || (mark(f, `off${c.id}`) && brink(f, c))) { leave(f, c); continue; }
    if ((f.tick + i) % 5 === 0) { const w = filesWanted(f, c); if (c.files !== w) c.files += c.files < w ? 1 : -1; }
    bodies[i] = bodyAt(c);
  }
  for (let i = 0; i < n; i++) {
    const c = f.companies[i];
    if (c.state === 'gone') continue;
    if ((f.tick + i) % ROUND === 0) round(f, c, c.state === 'fight' ? foesTouching(f, c, APART) : []);
    if (c.state !== 'loose' || !shoots(c)) continue;
    const t = (f.tick - c.since) % LOOSE[c.arm];
    if (t === RELEASE) c.shafts--;
    const o = foeOf(f, c.foe);
    if (t === RELEASE + FLIGHT && o && up(o)) volley(f, c, o, farFrom(c.x, c.y, o.x, o.y));
  }
  // Whoever is among men who are running cuts them down.
  if (f.tick % ROUND === 0) chase(f);
  ends(f);
}
/** Your men who have come to blows, or loosed at anybody, are counted once. */
function hasStruck(f: Field, c: Company): void {
  if (c.party) return;
  // Driving off the watch is not taking a side. What you do after you have said whose you are is.
  if (sideOf(f, c) === -1) count(f, `tried${c.id}`, 'tried', c.began); else count(f, `hit${c.id}`, 'struck', c.began);
  if (c.arm === 'bow' && c.state === 'fight') count(f, `caught${c.id}`, 'caught');
}
const brink = (f: Field, c: Company): boolean => { const p = FIELDS[f.id]; return Math.min(c.x, c.y, p.w * SQUARE - c.x, p.h * SQUARE - c.y) < 30; };
function leave(f: Field, c: Company): void {
  const p = FIELDS[f.id];
  c.x = Math.max(0, Math.min(p.w * SQUARE - 1, c.x));
  c.y = Math.max(0, Math.min(p.h * SQUARE - 1, c.y));
  setState(f, c, 'gone');
  c.foe = -1;
}
/** An order at men who are beaten is done with: horse ride after them a while, and the rest stand where they are. */
function beaten(f: Field, c: Company): void {
  const at = goesAt(c);
  if (at < 0) return;
  const foe = foeOf(f, at);
  if (foe && up(foe) && against(f, c, foe)) return;
  if (foe && foe.state === 'rout' && c.arm === 'horse' && c.wind > 20 && f.tick - foe.since < 220) return;
  c.order = { do: 'hold' };
}
function chase(f: Field): void {
  for (const c of f.companies) {
    if (c.state !== 'rout') continue;
    const B = bodyAt(c);
    const by = f.companies.filter(o => up(o) && o.state !== 'fight' && against(f, o, c) && gap(bodyAt(o), B) <= 60);
    if (by.length) rideDown(f, by.find(o => o.arm === 'horse') ?? by[0], c);
  }
}
/** Whoever is left when it is over, and how many of the fallen live. Nobody is counted twice, and nobody is lost. */
function settle(f: Field, won: FieldSide): void {
  f.won = won;
  for (const c of f.companies) {
    const down = c.began - c.men;
    // Of those who fell some were only hurt: more of them where friends held the ground they lay on.
    const kept = sideOf(f, c) === won || sideOf(f, c) === -1 ? 55 : 35;
    let live = 0;
    for (let i = 0; i < down; i++) if (dice(f, 100) < kept) live++;
    // On the two smaller fields no company of yours loses more than a third of those who came.
    if (f.id !== 'bosworth' && c.party === 0) live = Math.max(live, down - Math.floor(c.began / 3));
    if (live) f.marks[`hurt${c.id}`] = live;
    c.men += live;
  }
}
function ends(f: Field): void {
  const over = mark(f, 'turn');
  if (over) {
    if (f.tick >= over + AFTER) settle(f, f.marks.day === 1 ? 0 : f.marks.day === 2 ? 1 : -1);
    return;
  }
  if (f.id === 'bosworth') return;
  const left = [0, 0];
  const came = [0, 0];
  const men = [0, 0];
  for (const c of f.companies) {
    const s = sideOf(f, c);
    if (s === -1) continue;
    came[s] += c.began;
    if (up(c)) { left[s] += c.began; men[s] += c.men; }
  }
  // A side with less than a third of it on its feet does not wait for the rest.
  for (const s of [0, 1]) if (left[s] && left[s] * 100 < came[s] * 34) { f.marks[`sunk${s}`] ??= f.tick; for (const c of f.companies) if (c.party && up(c) && sideOf(f, c) === s && c.state !== 'fight') breakUp(f, c, 'they saw the rest go'); }
  if (!left[0] || !left[1]) return decided(f, left[0] ? 0 : left[1] ? 1 : -1);
  if (f.id === 'esk' && leftOpen(f)) return decided(f, 1);
  if (f.tick < FIELDS[f.id].limit) return;
  f.marks.dusk = f.tick;
  if (f.id === 'solway') { say(f, 'The tide is making. The host goes home the long way, with the ford unwon.', 'bad'); return decided(f, 1); }
  say(f, 'The light is going, and both sides draw off.', 'plain');
  decided(f, men[0] * 2 > men[1] * 3 ? 0 : men[1] * 2 > men[0] * 3 ? 1 : -1);
}
/** They came for what is behind the ford, and not for you. Whoever leaves it to them, and is at blows with nobody, has given it them: it is said, and then they have gone by. */
function leftOpen(f: Field): boolean {
  const [x, y] = FIELDS.esk.posts.bank;
  const over = f.companies.some(c => c.party && up(c) && sideOf(f, c) === 1 && c.x < x + 340);
  const met = f.companies.some(c => !c.party && up(c) && (c.state === 'fight' || farFrom(c.x, c.y, x - 260, y) < 1300));
  if (!over || met) { delete f.marks.open; return false; }
  if (!f.marks.open) { f.marks.open = f.tick; say(f, 'They are over, and there is nobody between them and the barn.', 'bad'); }
  return f.tick - f.marks.open >= GONE_BY;
}
const GONE_BY = 400;
/** The day is decided. What follows is running and riding after. */
export function decided(f: Field, won: FieldSide): void {
  if (mark(f, 'turn')) return;
  f.marks.turn = f.tick;
  f.marks.day = won === 0 ? 1 : won === 1 ? 2 : 0;
  if (f.id !== 'bosworth') say(f, won === 0 ? 'The field is yours.' : won === 1 ? 'The field is theirs.' : 'Nobody has the field.', won === 0 ? 'good' : won === 1 ? 'bad' : 'plain');
}
export { copyField, fieldShape } from './abroad';
export { BRINK, heeds };
export { watchWill } from './fieldhours';
export { SURE } from './fieldstep';
export * from './fieldread';
export { FILE, RANK } from './fieldbody';
export { FLIGHT, LOOSE, RANGE, RELEASE, ROUND, calledOf } from './fieldfight';
