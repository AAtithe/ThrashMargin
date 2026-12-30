/**
 * Blows, arrows and hearts (battle.ts has the order things happen in). A company is worn down by what it loses and by what
 * it sees, and breaks long before its last man. Everything is rolled from `Field.rng`.
 */
import { heightAt, groundAt, HOME } from './fields';
import { bodyAt, farFrom, filesFor, gap, planOf, sideOn, type Body } from './fieldbody';
import { roll } from './rng';
import type { Company, Field, FieldArm, FieldSide, Tone } from './types';

/** Ticks between one round of blows and the next. */
export const ROUND = 10;
/** Tenths of a pace from edge to edge at which two companies are at blows, and at which they have come apart again. */
export const REACH = 16;
export const APART = 44;
/** Until they are so far apart they are still at it, though nobody is struck beyond APART. */
export const PARTED = 90;
/** A volley, from drawing to drawing; when in it the string is let go, and when the arrows come down. Guns take their time. */
export const LOOSE: Record<'bow' | 'gun', number> = { bow: 40, gun: 150 };
export const RELEASE = 10;
export const FLIGHT = 15;
export const RANGE: Record<'bow' | 'gun', number> = { bow: 1300, gun: 3200 };
export const SHAFTS: Record<FieldArm, number> = { bow: 34, gun: 16, bill: 0, arms: 0, horse: 0, pike: 0 };
/** Below this heart a company may break at any round, and nobody stands at nought. */
export const SHAKEN = 22;
/** How near a neighbour must be to be heartened or dismayed by what becomes of you. */
export const NEAR = 800;
export const CAPTAIN_NEAR = 700;
const BLOW: Record<FieldArm, number> = { bill: 100, arms: 140, horse: 105, bow: 48, gun: 25, pike: 128 };
const GUARD: Record<FieldArm, number> = { bill: 120, arms: 165, horse: 115, bow: 80, gun: 65, pike: 118 };
/** The king rides with picked men, who are men at arms on horses, and bills do not stop them as they stop other horse. */
const picked = (f: Field, c: Company): boolean => c.arm === 'horse' && f.parties[c.party].key === 'king';
const SHOCK: Record<FieldArm, number> = { bill: 145, arms: 160, horse: 250, bow: 100, gun: 100, pike: 170 };
/** Hired pikes. Nobody gets the better of them from in front while they keep their order: whoever comes at the points strikes at so much in a hundred, and a charge at them loses what a charge brings. In the side they are only men with long sticks. */
const POINTS = { blows: 48, side: 135, shot: 125 };
const ordered = (c: Company): boolean => c.arm === 'pike' && c.heart > 30;
export const SHOCK_FOR = 40;

export const dice = (f: Field, n: number): number => { const r = roll(f.rng, n); f.rng = r.seed; return r.value; };
/** So many thousandths of a man, as whole men. */
const some = (f: Field, thousandths: number): number => { const n = Math.floor(thousandths); return Math.floor(n / 1000) + (dice(f, 1000) < n % 1000 ? 1 : 0); };
export const shoots = (c: Company): c is Company & { arm: 'bow' | 'gun' } => c.arm === 'bow' || c.arm === 'gun';
export const sideOf = (f: Field, c: Company): FieldSide => f.parties[c.party].side;
export const up = (c: Company): boolean => c.state !== 'gone' && c.state !== 'rout';
/** The king's watch on the Stanleys tries yours for as long as you have not said whose you are, and you may answer it. */
const tried = (f: Field, a: Company, b: Company): boolean => a.party === 0 && f.parties[b.party].key === 'watch' && !mark(f, 'cause');
export const against = (f: Field, a: Company, b: Company): boolean => { const x = sideOf(f, a); const y = sideOf(f, b); return x !== -1 && y !== -1 ? x !== y : tried(f, a, b) || tried(f, b, a); };
export const say = (f: Field, text: string, tone: Tone): void => { f.said.push({ t: f.tick, text, tone }); if (f.said.length > 80) f.said.shift(); };
/** Good news or bad, as you would hear it. Before you are anybody's, it is only news. */
export const toneOf = (f: Field, c: Company, badForHim: boolean): Tone => { const mine = f.parties[0].side; const his = sideOf(f, c); if (c.party && mine === -1 && f.parties[c.party].key === 'watch') return badForHim ? 'good' : 'bad'; return c.party && (his === -1 || mine === -1) ? 'plain' : (c.party === 0 || his === mine) === badForHim ? 'bad' : 'good'; };
/** What a company is called. Yours are named for the townships that raised them, and by their arm (host.ts). */
export const calledOf = (c: Company): string => (c.party ? c.name : `The ${c.name}`);
const inside = (t: string): string => t.replace(/^The /, 'the ');
export const homeOf = (f: Field, c: Company): number => HOME[f.id][f.parties[c.party].key] ?? 8;
export const mark = (f: Field, k: string): number => f.marks[k] ?? 0;
/** With history as it was, whom nobody can bring down: Henry always, and the king until Sir William has come in against him. */
const spared = (f: Field, c: Company): boolean => {
  if (f.id !== 'bosworth' || mark(f, 'open')) return false;
  const k = f.parties[c.party].key;
  return c.id === f.parties[c.party].captain?.company && (k === 'henry' || (k === 'king' && !mark(f, 'joined')));
};
/** What is told of the day afterwards, each company once. */
export function count(f: Field, once: string, k: string, n = 1): void { if (mark(f, once)) return; f.marks[once] = 1; f.marks[k] = mark(f, k) + n; }
export const captainBy = (f: Field, c: Company): boolean => {
  const at = f.parties[c.party].captain;
  if (!at?.alive) return false;
  const his = f.companies.find(o => o.id === at.company);
  return !!his && up(his) && farFrom(his.x, his.y, c.x, c.y) < CAPTAIN_NEAR;
};
const hearten = (c: Company, by: number): void => { c.heart = Math.max(0, Math.min(100, c.heart + by)); };

/** So many of them go down, and the rest see it. `slow` is how far it dismays them, in hundredths. */
export function fell(f: Field, c: Company, n: number): void {
  let down = Math.min(n, c.men);
  if (spared(f, c)) down = Math.min(down, Math.max(0, c.men - Math.ceil(c.began * 0.55)));
  if (down <= 0) return;
  const before = c.men;
  c.men -= down;
  if (c.state !== 'rout') hearten(c, -Math.round((down * 165) / c.began));
  if (spared(f, c)) c.heart = Math.max(c.heart, 34);
  const p = f.parties[c.party];
  if (p.captain?.alive && p.captain.company === c.id && !spared(f, c) && !(f.id === 'bosworth' && !mark(f, 'open') && p.key !== 'king' && p.key !== 'norfolk' && c.party) && dice(f, before * (p.key === 'king' ? 3 : 5)) < down) captainDown(f, c.party);
  if (c.men <= 0) { c.men = 0; c.state = 'gone'; c.since = f.tick; c.foe = -1; }
}
/** A captain is out of it. Yours and Hudleston are hurt and live. With history as it was, nobody who lived through Bosworth is brought down there. */
export function captainDown(f: Field, party: number): void {
  const p = f.parties[party];
  if (!p.captain?.alive) return;
  p.captain.alive = false;
  const his = f.companies.find(c => c.id === p.captain!.company)!;
  if (!crowned(f, his)) say(f, party && p.key !== 'hudleston' ? `${cap(p.captain.name)} is down.` : `${cap(p.captain.name)} is hurt, and is carried off the field.`, toneOf(f, his, true));
  for (const c of f.companies) if (c.party === party && up(c)) hearten(c, spared(f, c) ? 0 : -14);
}
export const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** One company's blows at another, for one round. */
export function strike(f: Field, a: Company, A: Body, b: Company, B: Body, lap: boolean): void {
  const side = b.state === 'rout' ? 'rear' : sideOn(B, A);
  const ahead = sideOn(A, B) === 'front';
  const ranks = a.arm === 'bow' || a.arm === 'gun' ? 1 : 2;
  const men = Math.min(a.men, Math.min(a.files, b.files + 6) * ranks);
  const plan = planOf(f.id);
  const on = groundAt(plan, a.x, a.y);
  const his = groundAt(plan, b.x, b.y);
  const rise = Math.max(-3, Math.min(3, heightAt(plan, a.x, a.y) - heightAt(plan, b.x, b.y)));
  const charging = (a.shock ?? 0) > f.tick;
  // Bills that stand to meet horse are not ridden over.
  const met = a.arm === 'horse' && !picked(f, a) && side === 'front' && (b.arm === 'bill' || b.arm === 'arms') && b.heart > 30;
  let n = men * BLOW[picked(f, a) ? 'arms' : a.arm];
  n = (n * (50 + a.wind / 2)) / 100;
  n = (n * (70 + (a.heart * 3) / 10)) / 100;
  n = (n * (100 + rise * 13)) / 100;
  n = (n * (on === 'marsh' ? 55 : on === 'ford' ? 62 : on === 'hedge' ? 75 : on === 'wood' ? 85 : 100)) / 100;
  n = (n * (side === 'front' ? 100 : side === 'flank' ? 190 : 240)) / 100;
  if (charging) n = (n * (met ? 70 : a.arm === 'horse' && on === 'sand' ? 150 : SHOCK[a.arm])) / 100;
  else if (met) n = (n * 65) / 100;
  if (a.arm === 'bill' && b.arm === 'horse' && side === 'front') n = (n * 135) / 100;
  if (b.arm === 'pike') { if (side !== 'front') n = (n * POINTS.side) / 100; else if (ordered(b)) n = (n * POINTS.blows * (charging ? 100 / SHOCK[a.arm] : 1)) / 100; }
  // Points in a ford are points at all angles.
  if (a.arm === 'pike' && (on === 'ford' || on === 'marsh')) n = (n * 60) / 100;
  if (!ahead || lap) n = (n * 40) / 100;
  if (his === 'hedge' && side === 'front') n = (n * 72) / 100;
  if (b.state === 'rout') n = (n * (a.arm === 'horse' ? 170 : 75)) / 100;
  fell(f, b, some(f, (n * 12) / GUARD[picked(f, b) ? 'arms' : b.arm]));
}
/** Arrows, or shot, come down on a company. */
export function volley(f: Field, a: Company, b: Company, far: number): void {
  const plan = planOf(f.id);
  const gun = a.arm === 'gun';
  const his = groundAt(plan, b.x, b.y);
  const skill = a.party === 0 ? 55 + Math.round((mark(f, 'practice') * 55) / 100) : 84;
  let n = a.men * (gun ? 130 : 26) * (gun ? 100 : skill) / 100;
  n = (n * (gun ? 100 : far < 450 ? 140 : far < 900 ? 100 : 65)) / 100;
  n = (n * (60 + (a.wind * 2) / 5)) / 100;
  if (mark(f, 'rain')) n = (n * 60) / 100;
  n = (n * (his === 'wood' ? 35 : his === 'hedge' ? 65 : 100)) / 100;
  n = (n * (100 + Math.max(-3, Math.min(3, heightAt(plan, a.x, a.y) - heightAt(plan, b.x, b.y))) * 9)) / 100;
  n = (n * (b.arm === 'arms' ? 45 : b.arm === 'horse' ? 135 : b.arm === 'pike' ? POINTS.shot : 100)) / 100;
  const down = some(f, n);
  if (a.party === 0 && down) f.marks.shotdown = mark(f, 'shotdown') + Math.min(down, b.men);
  fell(f, b, down);
  if (up(b)) hearten(b, gun ? -3 : -1);
}
/** The company of one of the two who are at odds for the crown: what becomes of it is told by the hours. */
const crowned = (f: Field, c: Company): boolean => { const p = f.parties[c.party]; return f.id === 'bosworth' && (p.key === 'king' || p.key === 'henry') && p.captain?.company === c.id; };
/** They have had enough. */
export function breakUp(f: Field, c: Company, why: string, quiet = false): void {
  if (!up(c)) return;
  if (spared(f, c)) { c.heart = Math.max(c.heart, 34); return; }
  // The two who are at odds for the crown do not live through the breaking of their own men.
  if (crowned(f, c)) { captainDown(f, c.party); quiet = true; }
  c.state = 'rout';
  c.since = f.tick;
  c.foe = -1;
  c.turned = false;
  c.heart = 0;
  c.order = { do: 'hold' };
  delete f.marks[`off${c.id}`];
  delete c.shock;
  if (!quiet) say(f, `${calledOf(c)} broke: ${why}.${c.party ? '' : ` ${c.began - c.men} of ${c.began} were down.`}`, toneOf(f, c, true));
  for (const o of f.companies) {
    if (o === c || !up(o) || farFrom(o.x, o.y, c.x, c.y) > NEAR) continue;
    if (against(f, o, c)) hearten(o, 5);
    else if (o.party === c.party || (sideOf(f, o) === sideOf(f, c) && sideOf(f, c) !== -1)) hearten(o, o.order.do === 'reserve' ? -3 : -7);
  }
}
/** What a company has against it as it stands: said when it breaks. */
function cause(f: Field, c: Company, foes: Company[]): string {
  const by = f.companies.find(o => o.id === c.foe);
  const B = bodyAt(c);
  const beside = foes.find(o => sideOn(B, bodyAt(o)) !== 'front');
  const other = foes.find(o => o !== beside);
  if (beside) return other ? `${inside(calledOf(other))} had them in front, and ${inside(calledOf(beside))} came in on the flank` : `${inside(calledOf(beside))} took them in the flank`;
  if (foes.length > 1) return `${inside(calledOf(foes[0]))} and ${inside(calledOf(foes[1]))} were on them together`;
  if (c.wind < 15 && foes.length) return 'they were spent, and could not lift their arms';
  if (foes.length && by) return `${inside(calledOf(by))} were too much for them`;
  return 'they would stand under it no longer';
}
/** Every ROUND ticks, for one company: its blows, its breath, and its heart. `touching` are the foes it is at blows with. */
export function round(f: Field, c: Company, touching: Company[]): void {
  const n = Math.floor(f.tick / ROUND);
  const plan = planOf(f.id);
  if (c.state === 'rout') return rallies(f, c);
  // The ranks close up, a file at a time.
  const under = groundAt(plan, c.x, c.y);
  const heavy = under === 'marsh';
  const sand = under === 'sand';
  if (c.state === 'fight') {
    // Hired men have been doing it for years.
    if (c.arm === 'pike' ? n % 3 === 0 : n % 2) c.wind -= 1;
    if (heavy && n % 2) c.wind -= 1;
    const B = bodyAt(c);
    const turned = touching.some(o => sideOn(B, bodyAt(o)) !== 'front');
    if (turned && !c.turned && c.party === 0) count(f, `turned${c.id}`, 'turned');
    c.turned = turned;
    const foe = touching.find(o => o.id === c.foe);
    if (c.party === 0 && foe && sideOn(bodyAt(foe), B) !== 'front') count(f, `flanked${foe.id}`, 'flanked');
    if (c.turned) hearten(c, -1);
    if (touching.length > 1 && n % 2) hearten(c, -1);
    if (c.wind < 15) hearten(c, -1);
    for (const o of touching) if (o.id === c.foe || c.foe === -1) { strike(f, c, B, o, bodyAt(o), false); break; }
  } else {
    c.turned = false;
    if (c.state === 'run') c.wind -= (c.arm === 'horse' ? (picked(f, c) ? (n % 7 ? 0 : 1) : n % 2) : 2) + (heavy || (c.arm === 'horse' && sand) ? 1 : 0);
    else if (c.state === 'walk') c.wind -= (n % 4 === 0 ? 1 : 0) + (heavy && n % 2 ? 1 : 0);
    else if (c.state === 'stand' && (c.order.do === 'reserve' || n % 2)) c.wind += 1;
    const most = c.arm === 'arms' ? 84 : 72;
    if (n % (captainBy(f, c) ? 2 : 4) === 0 && c.heart < Math.floor((most * (40 + (60 * c.men) / c.began)) / 100)) hearten(c, 1);
  }
  c.wind = Math.max(0, Math.min(100, c.wind));
  if (c.state === 'fight' && n % 4 === 0 && c.heart < 84 && captainBy(f, c)) hearten(c, 1);
  if (spared(f, c)) c.heart = Math.max(c.heart, 34);
  if (up(c) && c.heart < SHAKEN && (c.heart <= 0 || dice(f, 100) < (SHAKEN - c.heart) * 3 + 4)) breakUp(f, c, cause(f, c, touching));
}
function rallies(f: Field, c: Company): void {
  if (c.rallied || f.tick - c.since < 150 || c.men < 5 || c.men * 2 < c.began || mark(f, 'turn') || mark(f, `sunk${sideOf(f, c)}`)) return;
  if (f.companies.some(o => up(o) && against(f, o, c) && farFrom(o.x, o.y, c.x, c.y) < 1000)) return;
  if (dice(f, 100) >= (captainBy(f, c) ? 9 : 3)) return;
  c.rallied = true;
  c.state = 'stand';
  c.since = f.tick;
  c.heart = 40;
  c.files = Math.min(c.files, filesFor(c.arm, c.men));
  c.order = { do: 'hold' };
  say(f, `${calledOf(c)} have stopped running, and stand again.`, toneOf(f, c, false));
}
/** Running men are cut down from behind by whoever is up with them. */
export function rideDown(f: Field, by: Company, c: Company): void { strike(f, by, bodyAt(by), c, bodyAt(c), false); }
export const foesTouching = (f: Field, c: Company, within: number): Company[] => {
  const B = bodyAt(c);
  return f.companies.filter(o => o !== c && up(o) && against(f, c, o) && gap(B, bodyAt(o)) <= within);
};
