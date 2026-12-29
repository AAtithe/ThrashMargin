/**
 * Men of the dale on their way to a field and home again (dalegarth-design.md, D9). They are grown hands out of real cottages, chosen by the levy's own
 * reckoning of who can be spared, with arms out of the armoury and bread out of the store. From the day they leave until the day they are home a cottage is
 * so many hands the less, and what they carry is out of the books. Everybody who goes is home again (`Saga.homeward`), or is dead and counted.
 */
import { spare } from './company';
import { distance } from './lattice';
import { landOf } from './growth';
import { manorsOf } from './land';
import { busyHands, downTools, inStore, totalHands } from './logistics';
import { roll } from './rng';
import { network, type Net } from './route';
import { tell } from './tick';
import { bowmen, canCall, fromStores, offThePaths } from './warmen';
import { AWAY } from './roadrules';
import { levyForecast } from './warread';
import { SEASON } from './rules';
import { MEN_A_LOAD, noted } from './warrules';
import type { Building, GameState, Good, Homeward, Own } from './types';

export type OwnArm = Own['arm'];
export interface Sent { manor: number; arm: OwnArm; men: number }
export const OWN_ARMS: readonly OwnArm[] = ['bill', 'bow', 'horse', 'arms'];
/** What men of an arm are called after the name of their township. */
const COMPANY_OF: Record<OwnArm, string> = { bill: 'bills', bow: 'bows', horse: 'horse', arms: 'men at arms' };
export const OWN_ARM_NAME: Record<OwnArm, string> = { bill: 'billmen', bow: 'archers', horse: 'border horse', arms: 'men at arms' };
/** A company is so many men, and there are so many companies. */
export const LEAST = 8;
export const MOST = 60;
export const COMPANIES = 12;

const dice = (s: GameState, n: number): number => { const r = roll(s.rng, n); s.rng = r.seed; return r.value; };
export const cloneOwn = (l: readonly Own[]): Own[] => l.map(c => ({ ...c, from: c.from.map(([b, n]): [number, number] => [b, n]) }));
export const copyHomeward = (l: readonly Homeward[]): Homeward[] => l.map(h => ({ ...h, from: h.from.map(([b, n]): [number, number] => [b, n]) }));
export const menIn = (l: readonly Own[]): number => l.reduce((n, c) => n + c.men, 0);
const hall = (s: GameState): Building => s.buildings.find(b => b.kind === 'hall')!;
const hallManor = (s: GameState): number => manorsOf(s).of[hall(s).node];
/** Loads and beasts these men draw: a load of arms to two of the bill or the saddle, a load of timber to two bows. Indentured men have their own. */
export function drawn(l: readonly { arm: OwnArm; men: number }[]): { arms: number; timber: number; ridden: number } {
  const of = (a: OwnArm) => l.reduce((n, c) => n + (c.arm === a ? c.men : 0), 0);
  return { arms: Math.ceil((of('bill') + of('horse')) / MEN_A_LOAD), timber: Math.ceil(of('bow') / MEN_A_LOAD), ridden: of('horse') };
}

// ---------------------------------------------------------------------------------------------
// Who can go.

export interface Reach {
  /** By township, the most first: hands it could send and leave somebody at home in every household. */
  townships: { manor: number; name: string; men: number }[];
  /** The most in all, and of each arm, as far as there is something to put in their hands. */
  men: number;
  most: Record<OwnArm, number>;
}
export function reach(s: GameState): Reach {
  const l = manorsOf(s);
  const by = new Map<number, number>();
  for (const [b, n] of s.guard ? spare(s) : []) by.set(l.of[b.node], (by.get(l.of[b.node]) ?? 0) + n);
  const townships = [...by].map(([manor, men]) => ({ manor, name: l.manors[manor].name, men })).sort((p, q) => q.men - p.men || p.manor - q.manor);
  const men = Math.min(s.guard ? canCall(s) : 0, townships.reduce((n, x) => n + x.men, 0));
  const armed = Math.min(men, inStore(s, 'arms') * MEN_A_LOAD);
  return { townships, men, most: { bill: armed, bow: s.guard ? Math.min(men, bowmen(s), inStore(s, 'timber') * MEN_A_LOAD) : 0, horse: Math.min(armed, s.ponies), arms: s.guard?.kept?.men ?? 0 } };
}

/** What the dale goes without for so many men gone from the call until they are home: hands who have nothing to do this month in any case, hands who leave work, and the loads that go unmade for it. */
export interface Missed { idle: number; hands: number; loads: number }
/** The levy's own reckoning is of what a hand gets through who never waits for stuff. In a dale left to itself so many in a hundred of those loads are really made (measured, scripts/drive-bosworth.ts). */
const BUSY = 75;
export function missedFor(s: GameState): (n: number) => Missed {
  const by = new Map<number, Missed>();
  return n => {
    if (!by.has(n)) {
      const f = n > 0 ? levyForecast(s, { bill: n, bow: 0, horse: 0 }, null) : null;
      by.set(n, f ? { idle: f.free, hands: n - f.free, loads: Math.round((f.season.reduce((k, x) => k + x[1], 0) * AWAY * BUSY) / (SEASON * 100)) } : { idle: 0, hands: 0, loads: 0 });
    }
    return by.get(n)!;
  };
}
/** Rows the muster page shows: each township by each arm, with the most it could send and the loads of work that would go unmade while so many were away. */
export function rowsOf(s: GameState): { manor: number; name: string; arm: OwnArm; most: number; loads: number }[] {
  const r = reach(s);
  if (!r.men && !r.most.arms) return [];
  const lost = missedFor(s);
  const rows = r.townships.flatMap(x => (['bill', 'bow', 'horse'] as const).map(arm => ({ manor: x.manor, name: x.name, arm: arm as OwnArm, most: Math.min(x.men, r.most[arm]) })).filter(x2 => x2.most > 0).map(x2 => ({ ...x2, loads: lost(x2.most).loads })));
  if (r.most.arms) rows.push({ manor: hallManor(s), name: manorsOf(s).manors[hallManor(s)].name, arm: 'arms', most: r.most.arms, loads: 0 });
  return rows;
}

/** Why these men cannot be sent, in words for the screen, or null. `lent`: whoever has no arms of yours is lent them. */
export function sentRefusal(s: GameState, send: readonly Sent[], lent = false): string | null {
  if (!Array.isArray(send) || !send.length) return 'Choose who is to go, or say that nobody is.';
  const r = reach(s);
  const by = new Map<number, number>();
  const of = { bill: 0, bow: 0, horse: 0, arms: 0 };
  for (const x of send as readonly Sent[]) {
    if (!x || !Number.isInteger(x.men) || x.men < 1 || !OWN_ARMS.includes(x.arm as OwnArm)) return 'Not a number of men.';
    if (x.arm === 'arms') { if (x.manor !== hallManor(s)) return 'Your indentured men are at the hall.'; } else if (!s.holds?.includes(x.manor)) return 'That is not a township of yours.'; else by.set(x.manor, (by.get(x.manor) ?? 0) + x.men);
    of[x.arm] += x.men;
  }
  for (const [manor, n] of by) { const have = r.townships.find(x => x.manor === manor); if (n > (have?.men ?? 0)) return `${manorsOf(s).manors[manor].name} can spare ${have?.men ?? 0} and leave somebody at home.`; }
  if (of.arms > r.most.arms) return `You keep ${r.most.arms || 'no'} indentured men.`;
  if (of.bill + of.bow + of.horse > r.men) return `No more than ${r.men} in all would answer. The rest have a dale to keep.`;
  if (of.horse > s.ponies) return `There are ${s.ponies} ponies, and ${of.horse} men to be put on them.`;
  if (!lent) {
    const need = drawn(send);
    if (need.arms > inStore(s, 'arms')) return `They want ${need.arms} loads of arms, and there are ${inStore(s, 'arms')}.`;
    if (of.bow > bowmen(s)) return `There are ${bowmen(s)} in the dale who can draw a bow to any purpose.`;
    if (need.timber > inStore(s, 'timber')) return `Staves and shafts want ${need.timber} loads of timber, and there are ${inStore(s, 'timber')}.`;
  }
  for (const a of OWN_ARMS) if (of[a] && of[a] < LEAST) return `${of[a] === 1 ? 'One man is' : `${of[a]} men are`} no company. It wants ${LEAST} ${OWN_ARM_NAME[a]} at the least, or none.`;
  return parties(s, send).length > COMPANIES ? `That is more than ${COMPANIES} companies of ${MOST}, and nobody could find them all again.` : null;
}

interface Party { manor: number; arm: OwnArm; men: number; from: [number, number][] }
/** Companies out of what each township sends: none over sixty, none under eight where there is another of its arm to join, and twelve at the most. The lesser goes under the greater's name. */
function parties(s: GameState, send: readonly Sent[], most = MOST): Party[] {
  const l = manorsOf(s);
  // The fullest cottages give first, as they do to the levy.
  const list = spare(s).map(([b, n]) => ({ id: b.id, manor: l.of[b.node], n }));
  let out: Party[] = [];
  for (const arm of OWN_ARMS) for (const manor of [...new Set(send.filter(x => x.arm === arm).map(x => x.manor))].sort((p, q) => p - q)) {
    const men = send.reduce((n, x) => n + (x.arm === arm && x.manor === manor ? x.men : 0), 0);
    const from: [number, number][] = [];
    const mine = arm === 'arms' ? [] : list.filter(x => x.manor === manor);
    for (let k = 0; k < men && mine.length; k++) {
      const x = mine.reduce((p, q) => (q.n > p.n ? q : p));
      x.n--;
      const r = from.find(y => y[0] === x.id);
      if (r) r[1]++; else from.push([x.id, 1]);
    }
    const parts = Math.ceil(men / most);
    for (let k = 0; k < parts; k++) {
      const n = Math.floor(men / parts) + Number(k < men % parts);
      out.push({ manor, arm, men: n, from: arm === 'arms' ? [] : split(from, n) });
    }
  }
  const order = (p: Party, q: Party) => q.men - p.men || p.manor - q.manor;
  const join = (small: Party): boolean => {
    const to = out.filter(x => x !== small && x.arm === small.arm && x.men + small.men <= most).sort(order)[0];
    if (!to) return false;
    const [a, b] = [to, small].sort(order);
    a.men += b.men; a.from.push(...b.from);
    out = out.filter(x => x !== b);
    return true;
  };
  for (;;) {
    const least = out.slice().sort(order).reverse();
    const small = least.filter(x => x.men < LEAST);
    if (small.some(join)) continue;
    // A few men with nowhere to go but full companies take some out of the fullest of them.
    const short = small[0];
    const full = short && out.filter(x => x !== short && x.arm === short.arm && x.men > LEAST * 2).sort(order)[0];
    if (full) { const n = LEAST - short.men; full.men -= n; short.men += n; short.from.push(...(short.arm === 'arms' ? [] : split(full.from, n))); continue; }
    if (out.length > COMPANIES && least.some(join)) continue;
    break;
  }
  return out.sort((p, q) => OWN_ARMS.indexOf(p.arm) - OWN_ARMS.indexOf(q.arm) || order(p, q));
}
/** So many men out of a list of cottages, which is left with the rest. */
export function split(from: [number, number][], n: number): [number, number][] {
  const out: [number, number][] = [];
  while (n > 0 && from.length) {
    const k = Math.min(n, from[0][1]);
    out.push([from[0][0], k]);
    from[0][1] -= k;
    n -= k;
    if (!from[0][1]) from.shift();
  }
  return out;
}

/** What these companies would be, before anybody is called: none of more than `most` men. */
export function companiesOf(s: GameState, send: readonly Sent[], most = MOST): Own[] {
  const l = manorsOf(s);
  const net = network(s);
  const seen = new Map<string, number>();
  const all = parties(s, send, most);
  return all.map((p, i) => {
    // The same cottage twice, where two townships' men or two parts of one were put together, is one line.
    const from: [number, number][] = [];
    for (const [id, n] of p.from) { const r = from.find(x => x[0] === id); if (r) r[1] += n; else from.push([id, n]); }
    const base = l.manors[p.manor].name;
    const k = (seen.get(`${p.arm}/${base}`) ?? 0) + 1;
    seen.set(`${p.arm}/${base}`, k);
    // Told apart by their arm, and two of one township and one arm by number: by the name alone, wherever it is said.
    const twins = all.filter(q => q.arm === p.arm && l.manors[q.manor].name === base).length;
    return { id: i + 1, name: `${base} ${COMPANY_OF[p.arm]}${twins > 1 ? ` ${k}` : ''}`, manor: p.manor, arm: p.arm, men: p.men, went: p.men, from, ...whence(s, net, p.arm, from) };
  });
}
/**
 * The oven nearest by road to the cottage that sends most, or the farm where there is no oven; the smithy nearest to it, for men whose arms this dale has made;
 * and the building by which its road runs out of your land on the side of the Duddon, which is the way south. By the network as it stands, 0 for none.
 */
function whence(s: GameState, net: Net, arm: OwnArm, from: readonly [number, number][]): Pick<Own, 'fed' | 'forge' | 'gate'> {
  const most = from.slice().sort((p, q) => q[1] - p[1] || p[0] - q[0])[0];
  const home = (most && s.buildings.find(b => b.id === most[0])) ?? hall(s);
  const way = net.to(home.flag);
  const near = (kind: Building['kind']): number => s.buildings.filter(b => b.kind === kind && b.up && way.has(b.flag)).sort((p, q) => way.get(p.flag)! - way.get(q.flag)! || p.id - q.id)[0]?.id ?? 0;
  const m = landOf(s);
  const south = (n: number) => Math.floor(n / m.w) * 2 + (n % m.w);
  const last = s.flags.filter(f => way.has(f.id)).sort((p, q) => south(q.node) - south(p.node) || p.id - q.id)[0];
  const gate = last ? s.buildings.filter(b => b.up).sort((p, q) => distance(m, p.node, last.node) - distance(m, q.node, last.node) || p.id - q.id)[0] : undefined;
  return { fed: near('bakehouse') || near('farm'), forge: (arm === 'bill' || arm === 'horse') && s.book.arms.made > 0 ? near('smithy') : 0, gate: gate?.id ?? 0 };
}

// ---------------------------------------------------------------------------------------------
// Going.

/** Loads out of the stores and out of the dale. */
export function takeOut(s: GameState, g: Good, n: number): void {
  fromStores(s, g, n);
  s.book[g].used += n;
}
/** They leave their cottages, with what they draw, on a draft. `lent`: what the armoury cannot find is lent them by whoever asked for them, and goes back to him. */
export function setOut(s: GameState, l: readonly Own[], lent = false): { arms: number; timber: number; ponies: number } {
  const need = drawn(l);
  const arms = lent ? Math.min(need.arms, inStore(s, 'arms')) : need.arms;
  const timber = lent ? Math.min(need.timber, inStore(s, 'timber')) : need.timber;
  for (const c of l) for (const [id, n] of c.from) s.buildings.find(b => b.id === id)!.adults -= n;
  takeOut(s, 'arms', arms);
  takeOut(s, 'timber', timber);
  beasts(s, need.ridden);
  const kept = l.reduce((n, c) => n + (c.arm === 'arms' ? c.men : 0), 0);
  if (kept) { s.guard!.kept!.men -= kept; if (!s.guard!.kept!.men) delete s.guard!.kept; }
  downTools(s, busyHands(s) - totalHands(s));
  return { arms, timber, ponies: need.ridden };
}
/** Ponies taken off the paths. */
export function beasts(s: GameState, n: number): void {
  if (!n) return;
  s.ponies -= n;
  offThePaths(s);
}
/** So many of a company fall, or leave it: which cottages they are of is the dice's. Returns their cottages. Those of no cottage are indentured men. */
export function lose(s: GameState, c: Own, n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < n && c.men > 0; k++) {
    let at = dice(s, c.men);
    c.men--;
    const r = c.from.find(x => (at -= x[1]) < 0);
    if (!r) continue;
    if (!--r[1]) c.from.splice(c.from.indexOf(r), 1);
    const o = out.find(x => x[0] === r[0]);
    if (o) o[1]++; else out.push([r[0], 1]);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Coming home.

/** What so many who are left bring back of what they drew. Bills and bows are not left lying about by whoever is alive to carry them. */
export function bringBack(l: readonly { arm: OwnArm; men: number }[], took: { arms: number; timber: number }): { arms: number; timber: number } {
  const now = drawn(l);
  return { arms: Math.min(took.arms, now.arms), timber: Math.min(took.timber, now.timber) };
}
const FROM: Record<Homeward['of'], string> = { millom: 'the fight near Millom', solway: 'over the Solway', bosworth: 'Bosworth', road: 'the road' };
/** Whoever is due home today. In the order they set out, and each to his own cottage, or another when it is gone or full. */
export function comeIn(s: GameState): void {
  const g = s.saga!;
  if (!g.homeward?.some(h => h.at <= s.tick)) return;
  const due = g.homeward.filter(h => h.at <= s.tick);
  g.homeward = g.homeward.filter(h => h.at > s.tick);
  if (!g.homeward.length) delete g.homeward;
  for (const h of due) {
    for (const [id, n] of h.from) for (let k = 0; k < n; k++) {
      const homes = s.buildings.filter(b => b.kind === 'cottage' && b.homes > 0);
      const roomy = (b: Building) => b.adults < 3 * b.homes;
      const to = homes.find(b => b.id === id && roomy(b)) ?? homes.find(roomy) ?? homes.sort((p, q) => p.adults * q.homes - q.adults * p.homes || p.id - q.id)[0];
      if (to) to.adults++;
    }
    if (h.kept) s.guard!.kept = { men: (s.guard!.kept?.men ?? 0) + h.kept, ready: s.guard!.kept?.ready ?? 0 };
    const stock = hall(s).stock;
    for (const g2 of ['arms', 'timber', 'bread'] as const) { stock[g2] += h[g2]; s.book[g2].used -= h[g2]; }
    s.ponies += h.ponies;
    const n = h.from.reduce((t, x) => t + x[1], 0) + h.kept;
    if (h.lost) s.guard!.dead += h.lost;
    if (h.of === 'road') tell(s, `${n === 1 ? 'One man who left' : `${n} men who left`} the road ${n === 1 ? 'is' : 'are'} home. Nobody has asked ${n === 1 ? 'him' : 'them'} why.`);
    else tell(s, `${n ? `${n === 1 ? 'One man is' : `${n} men are`} home from ${FROM[h.of]}.` : `Nobody has come home from ${FROM[h.of]}.`}${h.lost ? ` ${h.lost === 1 ? 'One is' : `${h.lost} are`} dead.` : ' Nobody is dead.'}`, h.lost > n ? 'bad' : h.lost ? 'plain' : 'good');
  }
}
/** What was drawn and does not come back is put down as lost in the field. */
export function lostGear(s: GameState, took: { arms: number; timber: number }, back: { arms: number; timber: number }): void {
  noted(s, 'lost', 'arms', took.arms - back.arms);
  noted(s, 'lost', 'timber', took.timber - back.timber);
}
/** A company's share of the dead, no more than so many in all: the rest were knocked down, and are home later than they should be. */
export function dead(l: readonly { fell: number }[], most: number): number[] {
  const all = l.reduce((n, x) => n + x.fell, 0);
  if (all <= most) return l.map(x => x.fell);
  const out = l.map(x => Math.floor((x.fell * most) / all));
  for (let k = 0, left = most - out.reduce((n, x) => n + x, 0); left > 0; k = (k + 1) % l.length) if (out[k] < l[k].fell) { out[k]++; left--; }
  return out;
}
