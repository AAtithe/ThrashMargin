/** What the screens and the picture ask of a field. Nothing here changes it. */
import { FILE, RANK, bodyAt, ranksOf } from './fieldbody';
import { FLIGHT, LOOSE, RELEASE, calledOf, captainBy, foesTouching, mark, shoots, up } from './fieldfight';
import { FIELDS } from './fields';
import { BLOWN, foeOf, meant, rangeOf, shotTo } from './fieldstep';
import type { Company, Field, FieldSide } from './types';

export { captainBy };
const lower = (t: string): string => t.replace(/^The /, 'the ');
const HARSH = ['gentle', 'fair', 'hard'] as const;
/** What the difficulty comes to on this field, in words and in men: who has been sent against you, and what sort they are. Every figure is of those who stand there. */
const SORT = {
  gentle: { king: 'They are not the best he has.', risen: 'Few of them are sure that they ought to be here.', scots: 'They came in haste, and fewer of them than they would like.', piel: 'They have walked from the sea on empty stomachs.', william: 'Whichever king you choose, what he does is the likelier to suit you.' },
  fair: { king: 'They know their business.', risen: 'They know their business.', scots: 'They know the ford better than you do.', piel: 'They are paid to do this, and have been doing it for years.', william: 'Whichever king you choose, he may suit you or he may not.' },
  hard: { king: 'They are picked men, and in good heart.', risen: 'They have done this before, and are in good heart.', scots: 'They have come to be paid for Dumfries, and are in good heart.', piel: 'They are the best of what came over, and are hungry besides.', william: 'Whichever king you choose, he is the likelier to disappoint you.' },
};
/** The page before a field: how it lies and what it asks, and what you will find on it today. */
export function briefOf(f: Field): string {
  const men = (key: string) => { const p = f.parties.findIndex(x => x.key === key); return f.companies.reduce((n, c) => n + (c.party === p ? c.began : 0), 0); };
  const sort = SORT[HARSH[mark(f, 'hard')] ?? 'fair'];
  const own = men('you');
  const them = f.id === 'millom' ? `There are about ${men('risen')} of them, and you are ${own}. ${sort.risen}` : f.id === 'esk' ? `There are about ${men('piel') + men('furness')} of them, and you are ${own}. ${sort.piel}${f.parties.some(p => p.key === 'furness') ? '' : ' None of Broughton’s own people are with them. He has asked to be excused.'}` : f.id === 'solway' ? `There are about ${men('scots')} of them. You are ${own}, and Hudleston has ${men('hudleston')}. ${sort.scots}`
    : `${men('watch') ? `The king has ${men('watch')} men to spare for watching the Stanleys, and you have ${own}. ${sort.king}` : ''}${mark(f, 'open') ? `${men('watch') ? ' ' : ''}What Sir William will do when the king rides is not settled. ${sort.william}` : ''}`;
  return them ? `${FIELDS[f.id].brief}\n\n${them}` : FIELDS[f.id].brief;
}
/** The ground a company covers, in tenths of a pace: breadth and depth, with `x`, `y` the middle of its front. */
export const footprint = (c: Company): { across: number; deep: number } => ({ across: c.files * FILE[c.arm], deep: ranksOf(c) * RANK[c.arm] });
/** What a company is doing, in words. */
export function doing(f: Field, c: Company): string {
  const foe = c.foe >= 0 ? foeOf(f, c.foe) : undefined;
  const o = c.order;
  if (c.state === 'gone') return c.men ? 'Gone from the field.' : 'None of them is left.';
  if (c.state === 'rout') return 'Broken, and running for home.';
  if (c.state === 'fight') return `${o.do === 'back' ? 'Falling back, with' : 'At blows with'} ${foe ? lower(calledOf(foe)) : 'the enemy'}${o.do === 'back' ? ' on them' : ''}${c.turned ? ', and struck in the flank' : ''}.`;
  if (c.state === 'loose') return `${c.arm === 'gun' ? 'Firing' : 'Shooting'} at ${foe ? lower(calledOf(foe)) : 'the enemy'}.`;
  const at = o.do === 'at' || o.do === 'charge' ? foeOf(f, o.foe) : undefined;
  if (c.state === 'run') return at ? `Charging ${lower(calledOf(at))}.` : 'Going at a run.';
  if (c.state === 'walk') return at ? `Making for ${lower(calledOf(at))}.` : o.do === 'back' ? (mark(f, `off${c.id}`) ? 'Leaving the field.' : 'Falling back.') : 'Going where they were told.';
  return `${o.do === 'reserve' ? 'Held in reserve' : 'Standing'}${c.still ? ', and holding their fire' : ''}.`;
}
/** Why a company is not doing what it was told, or null when it is. */
export function whyNot(f: Field, c: Company): string | null {
  if (c.state === 'gone') return null;
  if (c.state === 'rout') return c.rallied ? 'They have broken twice, and will not stand again.' : 'They have broken. They may stand again if they are let alone.';
  const o = c.order;
  if (c.state === 'fight') {
    if (o.do === 'go') return 'They are at blows, and cannot walk out of it. Tell them to fall back first.';
    if ((o.do === 'at' || o.do === 'charge') && o.foe !== c.foe) return 'Somebody else has come to blows with them first.';
    return null;
  }
  return meant(f, f.companies.indexOf(c), f.companies.map(x => bodyAt(x))).why;
}
/** A company's strength, breath and heart as words. */
export const strengthOf = (c: Company): string => { const p = (c.men * 100) / c.began; return p >= 97 ? 'whole' : p >= 85 ? 'little hurt' : p >= 70 ? 'thinned' : p > 0 ? 'cut to pieces' : 'gone'; };
export const heartOf = (c: Company): string => (c.state === 'rout' ? 'broken' : c.heart >= 65 ? 'in good heart' : c.heart >= 45 ? 'steady' : c.heart >= 30 ? 'uneasy' : 'wavering');
export const windOf = (c: Company): string => (c.wind >= 70 ? 'fresh' : c.wind >= 40 ? 'warm' : c.wind >= BLOWN ? 'tired' : 'blown');
/** Whom a company can hurt as it stands: whoever it is at blows with, and whoever it can shoot at. */
export function inReach(f: Field, c: Company): number[] {
  if (!up(c)) return [];
  const at = foesTouching(f, c, 44);
  if (at.length || !shoots(c) || !c.shafts) return at.map(o => o.id);
  return foesTouching(f, c, 4000).filter(o => o.state !== 'fight' && shotTo(c, bodyAt(o)) <= rangeOf(f, c, o)).map(o => o.id);
}
/** How far a company shoots from where it stands on the level, in tenths of a pace, or 0. */
export const reachOf = (f: Field, c: Company): number => (shoots(c) ? rangeOf(f, c, c) : 0);
export interface Flight { from: number; to: number; x: number; y: number; tx: number; ty: number; /** The tick it was let go, and the tick it comes down. */ t0: number; t1: number; gun: boolean; men: number }
/** Arrows and shot in the air at this tick. Worked out from who is shooting; it is not kept. */
export function arrows(f: Field): Flight[] {
  const out: Flight[] = [];
  for (const c of f.companies) {
    if (c.state !== 'loose' || !shoots(c)) continue;
    const t = (f.tick - c.since) % LOOSE[c.arm];
    const o = foeOf(f, c.foe);
    if (!o || t < RELEASE || t >= RELEASE + FLIGHT) continue;
    const B = bodyAt(o);
    out.push({ from: c.id, to: o.id, x: c.x, y: c.y, tx: Math.round(B.x), ty: Math.round(B.y), t0: f.tick - t + RELEASE, t1: f.tick - t + RELEASE + FLIGHT, gun: c.arm === 'gun', men: c.men });
  }
  return out;
}
/** Seconds into it, as minutes and seconds. */
export const clockOf = (f: Field): string => { const s = Math.floor(f.tick / 10); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export interface Outcome {
  won: FieldSide | null;
  /** Your companies: how many came, are dead, were hurt and live, and whether they broke or left. */
  companies: { id: number; name: string; came: number; home: number; dead: number; hurt: number; stood: boolean; /** Told to go home, and went. */ left: boolean }[];
  came: number;
  dead: number;
  /** Why it went as it did, in sentences. */
  why: string[];
}
/** What became of it. While it lasts, everybody who is down is counted as dead; once it is over, the hurt are known. */
export function outcome(f: Field): Outcome {
  const mine = f.companies.filter(c => c.party === 0);
  // Whoever was told to go home and went has not broken.
  const companies = mine.map(c => ({ id: c.id, name: c.name, came: c.began, home: c.men, dead: c.began - c.men, hurt: mark(f, `hurt${c.id}`), stood: up(c) || (c.state === 'gone' && c.men > 0 && !!mark(f, `off${c.id}`)), left: c.state === 'gone' && c.men > 0 && !!mark(f, `off${c.id}`) }));
  const dead = companies.reduce((n, c) => n + c.dead, 0);
  const came = companies.reduce((n, c) => n + c.came, 0);
  const why: string[] = [];
  const side = f.parties[0].side;
  const tell = (k: string, text: (n: number) => string) => { const n = mark(f, k); if (n) why.push(text(n)); };
  if (f.id !== 'bosworth' && f.won !== null) why.push(mark(f, 'dusk') && f.won === side ? 'The light went, and there were more of yours left than of theirs.' : f.won === side ? companies.some(c => !c.stood && !c.left) ? 'Theirs gave way, and what was left of yours held the field.' : 'Theirs broke before yours did.' : f.won === -1 ? 'Neither side could make an end of it.' : companies.every(c => !c.stood) ? companies.some(c => c.home > 0) ? 'Every company of yours had broken before the end.' : 'None of yours was left standing.' : 'It was not won in time.');
  if (mark(f, 'left')) why.push('You took your men home before it was decided.');
  if (f.id === 'bosworth' && f.won !== null) {
    why.push(f.won === 0 ? (mark(f, 'joined') ? 'The king rode at Henry, and Sir William Stanley came in against him.' : 'The king rode at Henry, and did not reach him or did not beat him.') : 'Henry Tudor’s cause was lost with the men about him.');
    if (mark(f, 'cause') && side !== -1) why.push(mark(f, 'early') ? 'Yours struck before the vans had met.' : mark(f, 'charge') && mark(f, 'cause') >= mark(f, 'charge') ? 'You declared when the king had ridden.' : 'You declared before the king rode.');
  }
  if (side !== -1) {
    tell('flanked', n => `Yours struck ${n === 1 ? 'a company' : `${n} companies`} in the flank.`);
    tell('turned', n => `${n === 1 ? 'One of yours was' : `${n} of yours were`} struck in the flank.`);
    tell('shotdown', n => `Your arrows brought down ${n}.`);
    tell('caught', n => `Your bowmen were caught hand to hand ${n === 1 ? 'once' : `${n} times`}.`);
  }
  if (f.won !== null && !mark(f, 'struck')) why.push('None of yours struck a blow.');
  return { won: f.won, companies, came, dead, why };
}

/** Whether a company can be told to hold its fire, and whether it is holding it: null for whoever has nothing to shoot, or nobody to hear. */
export const holding = (c: Company): boolean | null => (!shoots(c) || !up(c) || (c.shafts <= 0 && !c.still) ? null : !!c.still);
/** What your captain will do if the field is handed over, in a sentence for the screen that asks. */
export function captainWill(f: Field): string {
  if (f.id === 'millom') return 'He will take the hill with bowmen in front, keep somebody back if there are enough of you, and come down when theirs are broken.';
  if (f.id === 'solway') return 'He will cross by the upper ford in a body and come down on the flank of whoever holds the lower.';
  if (f.id === 'esk') return 'He will stand a little back from the ford, with bowmen in front until they are on the bank, and send whoever is free in at their sides.';
  const side = f.parties[0].side;
  if (side === 1) return 'He will go against Henry’s men, wherever they are nearest.';
  if (mark(f, 'cause') && side === -1) return 'You have declared for nobody, and he will not strike.';
  return `He will stand beside the way the king must take, and strike at him when he rides.${mark(f, 'cause') ? '' : ' That is to declare for Henry Tudor.'}`;
}
