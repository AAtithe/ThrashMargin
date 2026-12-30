/**
 * Bosworth by its hours (dalegarth-design.md, D9): guns, arrows, the vans meet, a pause, Oxford's wedge, the king rides at
 * Henry's standard, and Sir William comes in. Norfolk falls before the king rides or after it: nobody knows which it was. The hours strike whatever you do. What happens in them is fought
 * out, but with history as it was the end of it is held: Henry is not brought down, and the king does not leave the field.
 *
 * Marks, each the tick it happened: `cause`, `early` (yours struck for somebody before the vans met), `vans`, `wedge`, `norfolk`, `charge`, `joined` (Sir William is in it), `turn`.
 */
import { decided } from './battle';
import { FIELDS, groundAt } from './fields';
import { captainDown, dice, mark, say, sideOf, up, breakUp } from './fieldfight';
import type { Company, Field, FieldOrder, FieldSide } from './types';

const party = (f: Field, key: string) => f.parties.findIndex(p => p.key === key);
const of = (f: Field, key: string): Company[] => { const p = party(f, key); return f.companies.filter(c => c.party === p); };
const strength = (f: Field, key: string): number => of(f, key).filter(up).reduce((n, c) => n + c.men, 0);
const strikes = (f: Field, k: string): void => { f.marks[k] = f.tick; };
/** When the three parts of the king's watch set out: the first company with its bowmen, the riders, and the second company. */
export const WATCHED = [60, 850, 1500] as const;
/** A word that is not heeded is not said again for so long. */
export const PATIENCE = 400;
const sirWilliam = (f: Field): boolean => { const p = f.parties[party(f, 'william')]; return !!p.captain?.alive && of(f, 'william').some(up); };

/** Sir William: how likely he is to do as he is told, 0 to 100, and why, in a sentence. Null on any other field, and when there is no more to be said to him. */
export function heeds(f: Field, word: 'go' | 'wait' | 'home'): { odds: number; why: string } | null {
  if (f.id !== 'bosworth' || mark(f, 'joined') || mark(f, 'gone') || mark(f, 'turn') || !sirWilliam(f)) return null;
  const trust = mark(f, 'trust');
  const open = !!mark(f, 'open');
  const tired = mark(f, 'refused') * 12;
  const drove = mark(f, 'drove') ? 10 : 0;
  const say = (odds: number, why: string) => ({ odds: Math.max(0, Math.min(100, Math.round(odds))), why });
  const rides = mark(f, 'charge');
  const liked = trust >= 60 ? 'Lathom thinks well of you' : trust >= 30 ? 'Lathom has nothing against you' : 'Lathom thinks little of you';
  if (f.parties[0].side === 1) {
    if (word === 'go') return open ? say(trust / 4 - tired, `He has no love for the king, and you are the king’s. ${liked}.`) : say(0, 'You are the king’s, and he will not draw a sword for the king.');
    if (word === 'home') return open ? say(trust / 3 - tired, `You are the king’s, and he knows why you say it. ${liked}.`) : say(0, 'He has been proclaimed a traitor already, and has no home to go to unless the king falls.');
  }
  if (word === 'wait') {
    if (!rides) return say(90, 'It is what he means to do.');
    return open ? say(15 + trust / 3 - tired, `Henry is about to be killed in front of him. ${liked}.`) : say(0, 'Henry is about to be killed in front of him, and he will not stand and look on.');
  }
  if (word === 'home') {
    if (!open) return say(0, 'He has been proclaimed a traitor already, and has no home to go to unless the king falls.');
    return say((rides ? 0 : 5) + trust / 4 - tired, `He has been proclaimed a traitor, and going home will not mend that. ${liked}.`);
  }
  if (rides) return say(70 + trust / 3 - tired, 'The king has come out into the open with few about him, and he sees it as well as you do.');
  const base = drove + (mark(f, 'norfolk') ? 25 : mark(f, 'vans') ? 10 : 0);
  return say(base + (trust * 45) / 100 - (f.parties[0].side === 0 ? 0 : 10) - tired, `${mark(f, 'norfolk') ? 'Norfolk is down, and it may be nearly time' : mark(f, 'vans') ? 'Nobody can say yet how it will go, and the king has his nephew' : 'It is not begun, and the king has his nephew'}. ${drove ? 'He has seen you drive the king’s men off. ' : ''}${liked}${f.parties[0].side === 0 ? '' : ', and you have not said whose you are'}.`);
}
export function orderAtBosworth(f: Field, o: Extract<FieldOrder, { do: 'cause' | 'counsel' | 'leave' }>): string | null {
  if (o.do === 'leave') return f.id !== 'bosworth' ? 'You were sent here to fight. They can be told to fall back, a company at a time.' : f.parties[0].side !== -1 ? 'You have said whose you are, and it is too late to be nobody’s.' : f.companies.some(c => !c.party && up(c)) ? null : 'There is nobody left to take home.';
  if (f.id !== 'bosworth') return 'There is no question here of whose you are.';
  if (o.do === 'cause') return o.side !== 0 && o.side !== 1 && o.side !== -1 ? 'That is not a side.' : mark(f, 'cause') ? 'You have said whose you are.' : null;
  if (o.say !== 'go' && o.say !== 'wait' && o.say !== 'home') return 'That is not a word to give him.';
  if (mark(f, 'joined')) return 'He is in it already.';
  if (mark(f, 'gone')) return 'He has gone.';
  if (!sirWilliam(f)) return 'He is not there to be spoken to.';
  if (mark(f, 'word') && f.tick - mark(f, 'word') < PATIENCE) return 'He has had your word, and will not hear another so soon.';
  return null;
}
/** Everybody of yours off the field and home, for nobody. Whoever is running already has seen to it himself. Nothing more is asked of you. */
export function leaves(f: Field): void {
  if (!mark(f, 'cause')) declared(f, -1);
  f.marks.left = Math.max(1, f.tick);
  f.handed = true;
  for (const c of f.companies) if (!c.party && up(c)) { c.order = { do: 'back' }; f.marks[`off${c.id}`] = 1; }
  say(f, 'You are taking your men home.', 'plain');
}
/** The first two companies of the watch, or as many of them as have not been broken: those who come in beside you if you say you are the king's. */
export const joiners = (f: Field): Company[] => { const all = of(f, 'watch').sort((a, b) => a.id - b.id).slice(0, 2); return all.filter(c => up(c) && !c.rallied); };
/** What the watch will do if you say whose you are, in a sentence for the screen that asks. Null when there is no watch left standing. */
export function watchWill(f: Field, side: FieldSide): string | null {
  if (!of(f, 'watch').some(up)) return null;
  const n = joiners(f).length;
  if (side === 0) return 'The king’s watch goes on coming at you.';
  if (side === -1) return 'The king’s watch is called off.';
  return `The king’s watch is called off, and ${n === 2 ? 'its first two companies come in beside you' : n ? `${lower(joiners(f)[0].name)} come in beside you, who are what is left of the first of it` : 'none of the first of it is left standing to come in beside you'}.`;
}
const lower = (t: string): string => t.replace(/^The /, 'the ');
export function declared(f: Field, side: FieldSide): void {
  f.parties[0].side = side;
  // Said before the first tick it is said at the first: nought is for what has not happened.
  f.marks.cause = Math.max(1, f.tick);
  say(f, side === 0 ? 'You have declared for Henry Tudor.' : side === 1 ? 'You have declared for King Richard.' : 'You have declared for nobody, and will not strike today.', 'plain');
  if (side === 1 && !mark(f, 'charge') && of(f, 'oxford').filter(up).length > 1) say(f, 'Oxford has seen it, and is turning Talbot’s men to meet you.', 'bad');
  const watch = f.companies.filter(c => c.party && c.party === party(f, 'watch') && up(c));
  if (!watch.length || side === 0) return;
  const by = side === 1 ? joiners(f) : [];
  for (const c of by) f.marks[`with${c.id}`] = f.marks.cause;
  say(f, side === -1 ? 'The king’s watch have left off, and are letting you be.' : by.length === 2 ? 'The king’s watch have left off, and the first two companies of them are coming in beside you.' : by.length ? `The king’s watch have left off, and ${lower(by[0].name)} are coming in beside you. The rest of the first of them are broken.` : 'The king’s watch have left off. None of the first of them are left standing to come in beside you.', 'plain');
}
export function counselled(f: Field, word: 'go' | 'wait' | 'home'): void {
  const h = heeds(f, word)!;
  f.marks.word = Math.max(1, f.tick);
  if (dice(f, 100) >= h.odds) {
    f.marks.refused = mark(f, 'refused') + 1;
    say(f, `Sir William has heard you, and will not. ${h.why}`, 'plain');
    return;
  }
  f.marks.heeded = mark(f, 'heeded') + 1;
  if (word === 'wait') { f.marks.until = f.tick + (mark(f, 'charge') ? 350 : 0); say(f, 'Sir William will wait a while yet.', 'plain'); }
  if (word === 'go') comes(f, f.parties[0].side === 1 ? 1 : 0, 'Sir William has heeded you.');
  if (word === 'home') { strikes(f, 'gone'); say(f, 'Sir William has heeded you, and is taking his men off the field.', 'plain'); }
}
function comes(f: Field, side: 0 | 1, first = ''): void {
  const p = f.parties[party(f, 'william')];
  p.side = side;
  strikes(f, 'joined');
  say(f, `${first ? `${first} ` : ''}Sir William Stanley comes in ${side ? 'for the king' : 'against the king'}.`, f.parties[0].side === -1 ? 'plain' : f.parties[0].side === side ? 'good' : 'bad');
}
/** Every tick, before anybody is ordered. */
export function hours(f: Field): void {
  if (mark(f, 'turn')) return;
  const t = f.tick;
  if (t === 1) {
    f.marks.atNorfolk = 1950 + dice(f, 1000);
    f.marks.atCharge = 2250 + dice(f, 350);
    say(f, 'The king’s guns have opened. Oxford is coming on, with the marsh on his right hand.', 'plain');
    if (mark(f, 'late')) say(f, 'You have come late, and stand where there was room.', 'plain');
  }
  if (!mark(f, 'early') && mark(f, 'cause') && !mark(f, 'vans') && mark(f, 'struck')) strikes(f, 'early');
  if (!mark(f, 'vans') && f.companies.some(c => c.state === 'fight' && f.parties[c.party].key === 'oxford')) { strikes(f, 'vans'); say(f, 'The vans have met.', 'plain'); }
  if (mark(f, 'vans') && !mark(f, 'wedge') && t >= mark(f, 'vans') + 350) {
    strikes(f, 'wedge');
    say(f, 'Oxford has drawn his men in about their standards, and comes on again in a wedge.', 'plain');
    for (const c of of(f, 'oxford')) if (up(c)) { c.heart = Math.min(100, c.heart + 8); if (c.state === 'fight') c.shock = t + 60; }
  }
  const watch = party(f, 'watch');
  if (watch > 0) {
    const after = f.parties[0].side === 0 || !mark(f, 'cause');
    if (t === WATCHED[0] && after) say(f, 'The king has sent a company and bowmen to watch the Stanleys. They are making for the ground below you.', 'plain');
    if (t === WATCHED[1] && after) say(f, 'The king’s outriders are coming round by the wood, on your right hand.', 'plain');
    if (t === WATCHED[2] && after) say(f, 'A second company is coming down from the king to the watch.', 'plain');
    if (!mark(f, 'drove') && t > 300 && after && !of(f, 'watch').slice(0, 2).some(up)) { strikes(f, 'drove'); if (mark(f, 'tried') || mark(f, 'struck')) say(f, 'The first of the watch are beaten off, and Sir William has seen who did it.', 'good'); }
  }
  const open = !!mark(f, 'open');
  const norfolk = f.parties[party(f, 'norfolk')].captain!;
  const oxford = f.parties[party(f, 'oxford')].captain!;
  if (!mark(f, 'norfolk') && (!norfolk.alive || (t >= mark(f, 'atNorfolk') && mark(f, 'vans')))) {
    if (norfolk.alive && (!open || strength(f, 'oxford') >= strength(f, 'norfolk'))) captainDown(f, party(f, 'norfolk'));
    if (!norfolk.alive) strikes(f, 'norfolk');
    else if (oxford.alive && t === mark(f, 'atNorfolk')) say(f, 'Norfolk has the better of it, and Oxford’s men are giving ground.', 'plain');
  }
  const king = f.parties[party(f, 'king')].captain!;
  const henry = f.parties[party(f, 'henry')].captain!;
  if (!mark(f, 'charge') && king.alive && t >= mark(f, 'atCharge')) {
    strikes(f, 'charge');
    f.marks.slow = 40 + dice(f, 160);
    say(f, 'The king has seen Henry’s standard, with few about it, and rides out past the vans at it.', 'plain');
  }
  // With the king's men at his elbow, yours among them, he does not wait once the king has ridden.
  // Otherwise he waits until the king is well past the marsh, or has been a while at blows with somebody who stopped him, or is long about it.
  if (mark(f, 'charge') && !mark(f, 'atWilliam')) {
    const lead = f.companies.find(c => c.id === king.company)!;
    if (f.parties[0].side === 1 || mark(f, 'leg') > 1 || (lead.state === 'fight' && t - lead.since > 150) || t > mark(f, 'charge') + 900) {
      // How long he is about it is how long Henry has to live through. With the crown in play that goes by the difficulty, for whichever of them you are.
      const by = open ? (mark(f, 'hard') - 1) * (f.parties[0].side === 1 ? -50 : 50) : 0;
      f.marks.atWilliam = t + Math.max(1, mark(f, 'slow') + by);
    }
  }
  if (mark(f, 'charge') && mark(f, 'atWilliam') && !mark(f, 'joined') && !mark(f, 'gone') && !mark(f, 'stays') && sirWilliam(f) && t >= mark(f, 'atWilliam') && t >= mark(f, 'until')) {
    // With the crown in play he may think better of it. What you are to him, and whose, tells.
    const mine = f.parties[0].side;
    const odds = !open ? 100 : 54 + (mine === 0 ? 24 + Math.floor(mark(f, 'trust') / 8) : mine === 1 ? -18 - Math.floor(mark(f, 'trust') / 8) : 0) - (mark(f, 'hard') - 1) * (mine === 1 ? -12 : 12);
    if (dice(f, 100) < odds) comes(f, 0); else { strikes(f, 'stays'); say(f, 'Sir William has not stirred.', 'plain'); }
  }
  // As it was: his horse stuck fast, and he would not leave.
  if (!open && king.alive && mark(f, 'joined') && mark(f, 'charge') && t >= Math.max(mark(f, 'joined'), mark(f, 'charge')) + 900 + (mark(f, 'atNorfolk') % 200)) {
    const he = f.companies.find(c => c.id === king.company)!;
    say(f, groundAt(FIELDS.bosworth, he.x, he.y) === 'marsh' ? 'The king’s horse is fast in the moss. He has been brought another, and will not take it.' : 'The king is off his horse in the press. He has been brought another, and will not take it.', 'plain');
    captainDown(f, party(f, 'king'));
  }
  if (!king.alive) return crown(f, 0, 'King Richard is dead. The crown is Henry Tudor’s.');
  if (!henry.alive) return crown(f, 1, 'Henry Tudor is dead, and Richard is king still.');
  if (t < 5900) return;
  // Nobody has come at the other by the afternoon, and the one with more men about him keeps the field.
  if (strength(f, 'king') + strength(f, 'norfolk') > strength(f, 'henry') + strength(f, 'oxford')) crown(f, 1, 'Henry Tudor has got away to the west, and Richard is king still.');
  else { captainDown(f, party(f, 'king')); crown(f, 0, 'King Richard is dead. The crown is Henry Tudor’s.'); }
}
function crown(f: Field, won: 0 | 1, text: string): void {
  const mine = f.parties[0].side;
  say(f, text, mine === -1 ? 'plain' : mine === won ? 'good' : 'bad');
  decided(f, won);
  for (const c of f.companies) if (c.party && up(c) && sideOf(f, c) === (won ? 0 : 1)) { c.heart = 0; breakUp(f, c, '', true); }
  if (mine === (won ? 0 : 1)) for (const c of f.companies) if (!c.party && up(c)) breakUp(f, c, '', true);
  if (mine === (won ? 0 : 1) && f.companies.some(c => !c.party && c.state === 'rout')) say(f, 'Yours are running with the rest.', 'bad');
  if (!won && !mark(f, 'lathom')) { strikes(f, 'lathom'); say(f, 'Lord Stanley is coming down the hill, now that it is won.', 'plain'); }
}

