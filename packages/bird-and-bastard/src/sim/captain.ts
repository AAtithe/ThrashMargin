/**
 * Whoever orders the companies you do not: the enemy, your friends, and your own once the field is handed over.
 * Looks at the field on fixed ticks and gives orders by battle.ts's own `giveOrder`, with nothing a player could not see:
 * where companies are, what they are doing, and how they look. Nobody is told what somebody else has been ordered.
 */
import { companyRefusal, giveOrder } from './battle';
import { FIELDS, SQUARE } from './fields';
import { DX, DY, FILE, bodyAt, dry, faceTo, farFrom, turnBy } from './fieldbody';
import { WATCHED } from './fieldhours';
import { RANGE, against, mark, shoots, up } from './fieldfight';
import type { Company, CompanyOrder, Field } from './types';

/** Ticks between one look and the next: the enemy's by difficulty (a slower eye was no kinder: they stood together instead of coming on by ones), and for friends and for your own captain. */
const LOOK = [45, 45, 30];
const FRIEND = 30;
/** A little slower than a player who is awake, so that handing a field over is never the better bet. */
const YOURS = 45;

const same = (a: CompanyOrder, b: CompanyOrder): boolean =>
  a.do === b.do && (a.do !== 'go' || (b.do === 'go' && farFrom(a.x, a.y, b.x, b.y) < 60 && a.fast === b.fast)) && ((a.do !== 'at' && a.do !== 'charge') || ((b.do === 'at' || b.do === 'charge') && a.foe === b.foe));
export function bid(f: Field, c: Company, o: CompanyOrder): void {
  if (o.do === 'go') {
    const p = FIELDS[f.id];
    o = { ...o, x: Math.max(60, Math.min(p.w * SQUARE - 60, Math.round(o.x))), y: Math.max(60, Math.min(p.h * SQUARE - 60, Math.round(o.y))) };
  }
  if (!same(c.order, o) && !companyRefusal(f, c, o)) giveOrder(f, { do: 'company', id: c.id, order: o });
}
export const foesOf = (f: Field, c: Company): Company[] => f.companies.filter(o => up(o) && against(f, c, o));
export const near = (a: { x: number; y: number }, b: { x: number; y: number }): number => farFrom(a.x, a.y, b.x, b.y);
export const closest = <T extends { x: number; y: number }>(a: { x: number; y: number }, all: T[]): T | null => all.reduce<T | null>((n, o) => (!n || near(a, o) < near(a, n) ? o : n), null);
export const isFoot = (c: Company): boolean => c.arm === 'bill' || c.arm === 'arms' || c.arm === 'pike';
/** Which way a place lies from a company's front, 0 dead ahead to 8 behind. */
export const bearing = (of: Company, p: { x: number; y: number }): number => { const B = bodyAt(of); return Math.abs(turnBy(of.face, faceTo(p.x - B.x, p.y - B.y, of.face))); };
/** Go at a company from the side: straight in when already beside it, and otherwise round to where it can be struck. */
export function flank(f: Field, c: Company, foe: Company): void {
  if (bearing(foe, c) >= 4 || near(c, foe) < 160) return bid(f, c, { do: 'charge', foe: foe.id });
  const p = FIELDS[f.id];
  const out = (foe.files * FILE[foe.arm]) / 2 + (c.arm === 'horse' ? 420 : 220);
  const sides = [1, -1].map(s => ({ x: foe.x - (DX[foe.face] * 120) / 1024 - (DY[foe.face] * out * s) / 1024, y: foe.y - (DY[foe.face] * 120) / 1024 + (DX[foe.face] * out * s) / 1024 })).filter(q => dry(p, q.x, q.y));
  // The side it has begun on, if it has begun.
  const to = closest(c.order.do === 'go' ? c.order : c, sides);
  if (!to || near(c, to) < 90) return bid(f, c, { do: 'charge', foe: foe.id });
  bid(f, c, { do: 'go', x: to.x, y: to.y, ...(c.arm === 'horse' && near(c, to) < 1500 ? { fast: true as const } : {}) });
}
/** Whom horse do best to go at: bowmen nobody covers, then whoever is held in front already, then worn men. */
export function prey(f: Field, c: Company, within: number): Company | null {
  let best: Company | null = null;
  let most = 0;
  for (const o of foesOf(f, c)) {
    const d = near(c, o);
    if (d > within) continue;
    const covered = foesOf(f, c).some(k => k !== o && isFoot(k) && k.state !== 'fight' && near(k, o) < 260);
    let w = shoots(o) ? (covered ? 30 : 100) : o.state === 'fight' ? 90 : isFoot(o) ? 0 : 40;
    if (!w) continue;
    w += (60 - o.heart) / 2 - d / 60;
    if (w > most) { most = w; best = o; }
  }
  return best;
}
const ours = (f: Field, party: number): Company[] => f.companies.filter(c => c.party === party && up(c));

/** Go forward and make an end of it: arrows first where there are any, then the line, with whoever is free going round. */
export function press(f: Field, mine: Company[], o: { wait: number; keep: boolean; round: boolean; /** A friend's fight is as good as its own to send the horse in on. */ with?: boolean }): void {
  const foot = mine.filter(isFoot);
  const bows = mine.filter(shoots);
  const horse = mine.filter(c => c.arm === 'horse');
  if (!mine.length) return;
  const foes = foesOf(f, mine[0]);
  if (!foes.length) return;
  const engaged = foot.some(c => c.state === 'fight');
  const shooting = bows.some(c => c.state === 'loose');
  const begun = mark(f, `shot${mine[0].party}`);
  if (shooting && !begun) f.marks[`shot${mine[0].party}`] = f.tick;
  for (const c of bows) {
    const foe = closest(c, foes)!;
    // With nothing left to shoot they are so many fresh men, and go in at whoever is held, or at whoever is nearest when there is nobody else to.
    if (o.with && c.shafts <= 0) {
      if (c.state === 'fight') continue;
      const t = foes.filter(x => x.state === 'fight' && near(c, x) < 1800).sort((a, b) => near(c, a) - near(c, b) || a.id - b.id)[0];
      if (t) flank(f, c, t); else if (!foot.length) bid(f, c, near(c, foe) < 450 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id }); else bid(f, c, { do: 'hold' });
      continue;
    }
    if (c.shafts <= 0) { const t = foes.find(x => x.state === 'fight' && near(c, x) < 900); if (t && o.round) flank(f, c, t); else bid(f, c, { do: 'hold' }); continue; }
    if (near(c, foe) > RANGE.bow - 150) bid(f, c, { do: 'at', foe: foe.id });
    else bid(f, c, { do: 'hold' });
  }
  // The line does not go in until the arrows have had their time, or until they are doing worse by it.
  const worse = foot.some(c => c.men * 100 < c.began * 86);
  const go = engaged || worse || !bows.some(c => c.shafts > 0) || (begun && f.tick - begun > o.wait);
  const spare = o.keep && foot.length > 2 ? foot.slice().sort((a, b) => a.men - b.men || a.id - b.id)[0] : null;
  const taken = new Map<number, number>();
  const line = foot.slice().sort((a, b) => a.y - b.y || a.id - b.id);
  const lead = Math.min(...line.map(c => near(c, closest(c, foes)!)));
  for (const c of line) {
    if (c.state === 'fight') continue;
    const targets = foes.slice().sort((a, b) => near(c, a) + (taken.get(a.id) ?? 0) * 350 - near(c, b) - (taken.get(b.id) ?? 0) * 350 || a.id - b.id);
    const foe = targets[0];
    const d = near(c, foe);
    if (c === spare && !line.some(x => x !== c && (x.turned || x.heart < 45)) && (!engaged || line.length > 2)) {
      const front = closest(c, line.filter(x => x !== c))!;
      if (near(c, front) > 550) bid(f, c, { do: 'go', x: front.x, y: front.y }); else bid(f, c, { do: 'reserve' });
      continue;
    }
    taken.set(foe.id, (taken.get(foe.id) ?? 0) + 1);
    if (!go) { if (d > RANGE.bow + 100) bid(f, c, { do: 'at', foe: foe.id }); else bid(f, c, { do: 'hold' }); continue; }
    const held = foes.find(x => x.state === 'fight' && near(c, x) < 1100);
    // Blown men with nobody near them get their breath first, while there is time for it.
    if (o.with && c.wind < (c.order.do === 'reserve' ? 34 : 12) && d > 500 && f.tick < FIELDS[f.id].limit - 1500) { bid(f, c, { do: 'reserve' }); continue; }
    if (o.round && held) { flank(f, c, held); continue; }
    // They keep their line: nobody gets far ahead of the rest.
    if (!engaged && d < lead + 40 && line.some(x => x !== c && x !== spare && near(x, closest(x, foes)!) > d + 350)) { bid(f, c, { do: 'hold' }); continue; }
    bid(f, c, d < 520 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id });
  }
  for (const c of horse) {
    if (c.state === 'fight') { if (c.heart < 40 && f.tick - c.since > 150) bid(f, c, { do: 'back' }); continue; }
    if (c.wind < 35) { bid(f, c, { do: 'reserve' }); continue; }
    // Over the ford they wait until somebody is held: sent in by themselves at men who are standing ready they broke, and that lost more fields than anything else did.
    const p = engaged || !foot.length || (o.with ? foes.some(x => x.state === 'fight') : o.round && begun) ? prey(f, c, 2600) : null;
    if (!p) { if (foot.length) { const to = closest(c, foot)!; if (near(c, to) > 900) bid(f, c, { do: 'go', x: to.x, y: to.y }); else bid(f, c, { do: 'reserve' }); } else bid(f, c, { do: 'charge', foe: closest(c, foes)!.id }); continue; }
    if (o.round) flank(f, c, p); else bid(f, c, { do: 'charge', foe: p.id });
  }
}
/** Take a place and keep it: billmen in a line across it, bowmen before them until the enemy is near, one held back, horse for the flank. */
export function keep(f: Field, mine: Company[], at: [number, number], face: number): void {
  if (!mine.length) return;
  const foes = foesOf(f, mine[0]);
  const foot = mine.filter(isFoot).sort((a, b) => a.id - b.id);
  const bows = mine.filter(shoots).sort((a, b) => a.id - b.id);
  const horse = mine.filter(c => c.arm === 'horse');
  const [ax, ay] = [DX[face] / 1024, DY[face] / 1024];
  const place = (ahead: number, side: number) => ({ x: at[0] + ax * ahead - ay * side, y: at[1] + ay * ahead + ax * side });
  const across = (all: Company[], ahead: number, each: (c: Company, to: { x: number; y: number }) => void): void => {
    const wide = all.map(c => c.files * FILE[c.arm] + 50);
    let s = -wide.reduce((n, w) => n + w, 0) / 2;
    all.forEach((c, i) => { each(c, place(ahead, s + wide[i] / 2)); s += wide[i]; });
  };
  const spare = foot.length > 2 ? foot.slice().sort((a, b) => a.men - b.men || a.id - b.id)[0] : null;
  const line = foot.filter(c => c !== spare);
  const held = foes.filter(x => x.state === 'fight');
  across(line, 0, (c, to) => {
    if (c.state === 'fight') return;
    const foe = closest(c, foes);
    const beside = held.filter(x => near(c, x) < 550).sort((a, b) => a.heart - b.heart || a.id - b.id)[0];
    if (beside) return flank(f, c, beside);
    if (foe && isFoot(foe) && near(c, foe) < 90) return bid(f, c, { do: 'charge', foe: foe.id });
    if (near(c, to) > 70) bid(f, c, { do: 'go', ...to }); else bid(f, c, { do: 'hold' });
  });
  if (spare && spare.state !== 'fight') {
    const hurt = line.some(c => c.state === 'fight' && c.heart < 55);
    const on = hurt && held.filter(x => near(spare, x) < 900).sort((a, b) => a.heart - b.heart || a.id - b.id)[0];
    const loose = foes.find(x => x.state !== 'fight' && near(x, spare) < 420);
    if (on) flank(f, spare, on);
    else if (loose || !line.length) bid(f, spare, loose ? { do: 'charge', foe: loose.id } : { do: 'hold' });
    else { const to = place(-260, 0); if (near(spare, to) > 90) bid(f, spare, { do: 'go', ...to }); else bid(f, spare, { do: 'reserve' }); }
  }
  const threat = Math.min(9e9, ...foes.filter(x => !shoots(x)).map(x => (x.arm === 'horse' ? near(x, { x: at[0], y: at[1] }) - 350 : near(x, { x: at[0], y: at[1] }))));
  across(bows, foot.length ? (threat < 750 ? -210 : 230) : 0, (c, to) => { if (c.state !== 'fight') { if (near(c, to) > 70) bid(f, c, { do: 'go', ...to, ...(threat < 750 ? { fast: true as const } : {}) }); else bid(f, c, { do: 'hold' }); } else bid(f, c, { do: 'back' }); });
  horse.forEach((c, i) => {
    if (c.state === 'fight') { if (c.heart < 42 && f.tick - c.since > 120) bid(f, c, { do: 'back' }); return; }
    const p = c.wind >= 35 ? held.length ? prey(f, c, 1500) : null : null;
    if (p) return flank(f, c, p);
    const to = place(-330, (i % 2 ? -1 : 1) * (line.length * 170 + 120));
    if (near(c, to) > 100) bid(f, c, { do: 'go', ...to }); else bid(f, c, { do: 'reserve' });
  });
}
const men = (all: Company[]): number => all.reduce((n, c) => n + (c.men * c.heart) / 60, 0);

export function captainsLook(f: Field): void {
  const hard = mark(f, 'hard');
  for (let p = 0; p < f.parties.length; p++) {
    const key = f.parties[p].key;
    if (p === 0 && !f.handed) continue;
    const enemy = f.id !== 'bosworth' && f.parties[p].side === 1;
    // At the ford your captain has them moving from the first moment, as anybody would: the lane is long and the bank is wanted soon.
    if ((f.tick + p * 7 - (!p && f.id === 'esk' ? 1 : 0)) % (enemy ? LOOK[hard] : p || f.id === 'bosworth' || f.id === 'esk' ? FRIEND : YOURS)) continue;
    const mine = ours(f, p);
    if (!mine.length) continue;
    if (p === 0) yours(f, mine); else (SCRIPT[key] ?? (() => {}))(f, mine, hard);
  }
}
/** The field handed over: what a sound captain would do on each. */
function yours(f: Field, mine: Company[]): void {
  // Taken home: whoever has stopped running since goes after the rest.
  if (mark(f, 'left')) { for (const c of mine) if (c.order.do !== 'back') { giveOrder(f, { do: 'company', id: c.id, order: { do: 'back' } }); f.marks[`off${c.id}`] = 1; } return; }
  // He says himself when they are to shoot.
  for (const c of mine) delete c.still;
  if (f.id === 'millom') {
    const foes = foesOf(f, mine[0]);
    // Off the hill only when they are the worse for it.
    if (!foes.some(isFoot)) return press(f, mine, { wait: 0, keep: true, round: true });
    return keep(f, mine, FIELDS.millom.posts.hill, 0);
  }
  if (f.id === 'solway') return overTheFord(f, mine);
  if (f.id === 'esk') return atTheFord(f, mine);
  beside(f, mine);
}
/** The upper ford, in a body, and down on the flank of whoever holds the lower. */
export function overTheFord(f: Field, mine: Company[]): void {
  const post = FIELDS.solway.posts;
  const over = (c: Company) => c.x > 3560;
  const met = f.companies.some(c => f.parties[c.party].key === 'hudleston' && c.state === 'fight');
  // Once Hudleston is at blows there is nothing to wait for: every minute he is alone is one that he is losing.
  if (mark(f, 'crossed')) return press(f, mine, { wait: met ? 0 : 200, keep: mine.length > 3, round: true, with: true });
  const foes = foesOf(f, mine[0]);
  if (mine.every(over) || (met && mine.filter(over).length * 2 >= mine.length) || mine.some(c => over(c) && foes.some(o => near(c, o) < 700))) { if (mine.some(over)) f.marks.crossed = f.tick; }
  mine.slice().sort((a, b) => a.id - b.id).forEach((c, i) => bid(f, c, { do: 'go', x: post.beyond[0] - Math.floor(i / 2) * 260, y: post.beyond[1] + (i % 2) * 330 }));
}
/** The near bank of the Esk: far enough back that they come out of the water before they are met. When there is nobody left on his feet but bowmen, over after them. */
export function atTheFord(f: Field, mine: Company[]): void {
  const foes = foesOf(f, mine[0]);
  if (!foes.some(isFoot)) return press(f, mine, { wait: 0, keep: true, round: true });
  const [x, y] = FIELDS.esk.posts.bank;
  const foot = mine.filter(c => isFoot(c) && c.state !== 'fight');
  const over = foes.filter(o => o.x < 3000);
  const held = foes.filter(o => o.state === 'fight');
  const to = (c: Company, tx: number, ty: number) => bid(f, c, near(c, { x: tx, y: ty }) > 70 ? { do: 'go', x: tx, y: ty } : { do: 'hold' });
  const line = (all: Company[], at: number) => { const wide = all.map(c => c.files * FILE[c.arm] + 60); let side = y - wide.reduce((n, w) => n + w, 0) / 2; all.forEach((c, i) => { if (c.state !== 'fight') to(c, at, side + wide[i] / 2); side += wide[i]; }); };
  const pressed = over.some(o => !shoots(o) && near(o, { x, y }) < 650);
  line(mine.filter(shoots), pressed ? x - 260 : x + 180);
  // Whoever is held is struck in the side by whoever is free. Somebody goes to meet the Irish on their way down from the stones.
  const free = foot.filter(c => { const o = closest(c, held.filter(k => near(c, k) < 1000)); if (o) flank(f, c, o); return !o; });
  const irish = over.find(o => o.state !== 'fight' && o.y < 1300);
  const guard = irish && free.length > 1 ? closest(irish, free) : null;
  if (guard && irish) { if (near(guard, irish) < 900) bid(f, guard, { do: 'charge', foe: irish.id }); else to(guard, 2450, 1350); }
  line(free.filter(c => c !== guard), x);
  for (const c of mine) if (c.arm === 'horse' && c.state !== 'fight') { const p = c.wind > 35 && held.length ? prey(f, c, 1600) : null; if (p) flank(f, c, p); else to(c, x - 350, y + 450); }
}
/** At Bosworth, beside Sir William: drive off the watch and take the ground by the way the king must come, and be in it when he does. */
export function beside(f: Field, mine: Company[]): void {
  const side = f.parties[0].side;
  if (side === 1) return press(f, mine, { wait: 200, keep: false, round: true });
  if (side === -1 && mark(f, 'cause')) return;
  const king = f.companies.find(c => c.id === f.parties.find(p => p.key === 'king')!.captain!.company)!;
  const rides = mark(f, 'charge');
  if (side === -1 && rides && (king.x < 5900 || f.tick > rides + 300)) giveOrder(f, { do: 'cause', side: 0 });
  if (!rides || f.parties[0].side !== 0) {
    const watch = foesOf(f, mine[0]).filter(o => o.x < 6700 && o.y > 2900);
    // Down on them when the arrows have told, or when they are few; and there they stay.
    if (watch.some(isFoot) && (f.tick > 900 || watch.some(o => o.state === 'fight'))) return press(f, mine, { wait: 200, keep: true, round: true });
    return keep(f, mine, f.tick < 900 ? FIELDS.bosworth.posts.own : FIELDS.bosworth.posts.road, 12);
  }
  for (const c of mine) {
    if (c.state === 'fight') continue;
    if (shoots(c)) { const o = up(king) ? king : closest(c, foesOf(f, c)); if (o) bid(f, c, near(c, o) > 1150 && c.shafts > 0 ? { do: 'at', foe: o.id } : { do: 'hold' }); continue; }
    // At the king if he can be come at, and otherwise at whoever of his is nearest.
    const foe = up(king) && near(c, king) < 1300 ? king : closest(c, foesOf(f, c).filter(o => near(c, o) < 1500)) ?? king;
    if (up(foe)) bid(f, c, foe === king || near(c, foe) < 500 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id });
  }
}

const SCRIPT: Record<string, (f: Field, mine: Company[], hard: number) => void> = {
  risen(f, mine, hard) {
    if (f.tick < 160) return;
    // If nobody has taken the hill they take it, and shoot from it as long as they have arrows.
    const [x, y] = FIELDS.millom.posts.hill;
    const foes = foesOf(f, mine[0]);
    const bows = mine.filter(c => shoots(c) && c.shafts > 6);
    if (bows.length && !mine.some(c => c.state === 'fight') && !foes.some(o => near(o, { x, y }) < 900 || mine.some(c => isFoot(c) && near(c, o) < 420))) {
      mine.filter(isFoot).sort((a, b) => a.y - b.y || a.id - b.id).forEach((c, i) => { const to = { x: x - 250, y: y - 300 + i * 300 }; bid(f, c, near(c, to) > 80 ? { do: 'go', ...to } : { do: 'hold' }); });
      bows.forEach(c => bid(f, c, c.state === 'loose' || near(c, { x: x - 420, y }) < 80 ? { do: 'hold' } : { do: 'go', x: x - 420, y }));
      return mine.filter(c => c.arm === 'horse').forEach(c => bid(f, c, near(c, { x: x + 200, y: y + 600 }) > 150 ? { do: 'go', x: x + 200, y: y + 600 } : { do: 'reserve' }));
    }
    press(f, mine, { wait: [250, 420, 600][hard], keep: hard > 0, round: hard > 0 });
  },
  /** The pikes come over the ford one behind the other, once their friends' arrows have had a little time. The Irish go up to the stones, where anybody could have looked. */
  piel(f, mine, hard) {
    if (f.tick < [560, 480, 400][hard]) return;
    const foes = foesOf(f, mine[0]);
    if (!foes.length) return;
    const post = FIELDS.esk.posts;
    const over = (c: Company) => c.x < 2950;
    for (const c of mine) {
      if (c.state === 'fight') continue;
      const foe = closest(c, foes)!;
      if (c.arm === 'pike') {
        const held = foes.find(o => o.state === 'fight' && near(c, o) < 900);
        if (over(c) || near(c, foe) < 700) { if (held && hard) flank(f, c, held); else bid(f, c, near(c, foe) < 450 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id }); } else bid(f, c, { do: 'go', x: post.bank[0] + 120, y: post.bank[1] });
        continue;
      }
      // By the stones, and down the bank from there at whoever is held or nearest.
      if (!over(c) && !mark(f, `by${c.id}`)) { if (near(c, { x: post.stones[0], y: post.stones[1] }) < 130) f.marks[`by${c.id}`] = f.tick; bid(f, c, { do: 'go', x: post.stones[0], y: post.stones[1] }); continue; }
      const held = foes.filter(o => o.state === 'fight').sort((a, b) => near(c, a) - near(c, b) || a.id - b.id)[0];
      if (!over(c)) bid(f, c, { do: 'go', x: post.over[0], y: post.over[1] });
      else if (held) flank(f, c, held);
      else if (near(c, foe) < 600 || f.tick > 1500) bid(f, c, near(c, foe) < 450 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id });
      else bid(f, c, { do: 'hold' });
    }
  },
  /** His bowmen loose over the water, and his bills follow the pikes. Nobody of his is first at anything. */
  furness(f, mine) {
    const foes = foesOf(f, mine[0]);
    if (!foes.length) return;
    const post = FIELDS.esk.posts;
    const met = f.companies.some(c => c.arm === 'pike' && c.state === 'fight');
    for (const c of mine) {
      if (c.state === 'fight') { if (shoots(c)) bid(f, c, { do: 'back' }); continue; }
      const foe = closest(c, foes)!;
      if (shoots(c)) { bid(f, c, near(c, foe) < 380 ? { do: 'back' } : near(c, { x: 3380, y: 2050 }) > 100 && c.state !== 'loose' ? { do: 'go', x: 3380, y: 2050 } : { do: 'hold' }); continue; }
      const held = foes.filter(o => o.state === 'fight').sort((a, b) => near(c, a) - near(c, b) || a.id - b.id)[0];
      if (c.x < 2950) { if (held) flank(f, c, held); else bid(f, c, near(c, foe) < 450 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id }); } else if (met || f.tick > 1800 || !f.companies.some(o => o.arm === 'pike' && up(o))) bid(f, c, { do: 'go', x: post.bank[0] + 200, y: post.bank[1] - 80 });
      else bid(f, c, near(c, { x: 3900, y: 1900 }) > 90 ? { do: 'go', x: 3900, y: 1900 } : { do: 'hold' });
    }
  },
  hudleston(f, mine) {
    const post = FIELDS.solway.posts.lower;
    const foes = foesOf(f, mine[0]);
    if (!foes.length) return;
    const rides = mine.filter(c => c.arm === 'horse');
    for (const c of rides) {
      // His riders go over behind the bills, at whoever is held.
      if (c.state === 'fight') { if (c.heart < 42 && f.tick - c.since > 120) bid(f, c, { do: 'back' }); continue; }
      const p = foes.find(o => o.state === 'fight' && near(c, o) < 1500);
      if (p && c.wind > 35) flank(f, c, p); else bid(f, c, near(c, { x: 2350, y: 2950 }) > 90 && f.tick < 1500 ? { do: 'go', x: 2350, y: 2950 } : { do: 'reserve' });
    }
    // His bowmen first, from his own bank; then over, whoever else is there.
    const ready = f.tick > 1500 || foes.some(o => o.x < 3000) || f.companies.some(c => c.party === 0 && c.state === 'fight');
    for (const c of mine) if (c.arm === 'horse') continue; else if (isFoot(c)) {
      if (c.state === 'fight') continue;
      const foe = closest(c, foes)!;
      if (ready) { bid(f, c, near(c, foe) < 500 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id }); continue; }
      const i = mine.filter(isFoot).indexOf(c);
      bid(f, c, near(c, { x: 2500, y: 2500 + i * 420 }) > 70 ? { do: 'go', x: 2500, y: 2500 + i * 420 } : { do: 'hold' });
    } else {
      const to = { x: post[0] - 420, y: post[1] + 60 };
      if (c.state !== 'loose' && near(c, to) > 80) bid(f, c, { do: 'go', ...to }); else bid(f, c, { do: 'hold' });
    }
  },
  scots(f, mine) {
    const foes = foesOf(f, mine[0]);
    const foot = mine.filter(isFoot);
    const across = foes.filter(o => o.x > 3350 && o.state !== 'rout');
    const turned = across.filter(o => o.y < 1900);
    const worn = foes.length > 0 && men(foes) * 2 < men(mine);
    foot.forEach((c, i) => {
      if (c.state === 'fight') return;
      const post = [{ x: 3820, y: 2420 }, { x: 3820, y: 2820 }, { x: 4350, y: 1850 }][Math.min(i, 2)];
      const foe = closest(c, across);
      if (worn) { const o = closest(c, foes)!; return bid(f, c, near(c, o) < 500 ? { do: 'charge', foe: o.id } : { do: 'at', foe: o.id }); }
      // The third company is for whoever comes round; the first two leave the ford only when they are nearly struck.
      const reach = i === 2 ? 1300 : 420;
      if (foe && near(c, foe) < reach) return bid(f, c, near(c, foe) < 480 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id });
      bid(f, c, near(c, post) > 80 ? { do: 'go', ...post } : { do: 'hold' });
    });
    for (const c of mine.filter(shoots)) {
      if (c.state === 'fight') { bid(f, c, { do: 'back' }); continue; }
      const foe = closest(c, across);
      const to = foe && near(c, foe) < (c.order.do === 'go' && c.order.x === 4300 ? 900 : 420) && foot.length ? { x: 4300, y: 2600 } : { x: 3750, y: 2640 };
      bid(f, c, near(c, to) > 100 ? { do: 'go', ...to } : { do: 'hold' });
    }
    // Out of sight behind the hill at first, and then at whoever has come over by himself.
    for (const c of mine.filter(o => o.arm === 'horse')) {
      if (c.state === 'fight') { if (c.heart < 42 && f.tick - c.since > 120) bid(f, c, { do: 'back' }); continue; }
      const p = c.wind >= 35 && (turned.length || f.tick > 1700) ? prey(f, c, 3200) : null;
      if (p) { flank(f, c, p); continue; }
      const lair = { x: 5400, y: c.id % 2 ? 1200 : 3300 };
      bid(f, c, near(c, lair) > 200 && c.wind < 60 ? { do: 'go', ...lair } : { do: 'reserve' });
    }
  },
  oxford(f, all) {
    if (f.tick < 150) return;
    // Yours are on his open hand. When you are the king's, Talbot is turned to meet you, at a run while he is far off, and Savage after him if he is broken.
    const sent = f.parties[0].side === 1 && all.length > 1 ? all.filter(isFoot).filter(c => c.arm === 'bill').sort((a, b) => Number(a.state === 'fight') - Number(b.state === 'fight') || b.id - a.id)[0] : undefined;
    const you = sent && closest(sent, f.companies.filter(c => up(c) && (c.party === 0 || f.parties[c.party].key === 'watch')));
    if (sent && you && sent.state !== 'fight') bid(f, sent, near(sent, you) < 480 ? { do: 'charge', foe: you.id } : near(sent, you) > 1200 && sent.wind > 50 ? { do: 'go', x: you.x, y: you.y, fast: true } : { do: 'at', foe: you.id });
    const mine = sent && you ? all.filter(c => c !== sent) : all;
    if (!mark(f, 'vans') && f.tick < 900) {
      mine.filter(isFoot).forEach((c, i) => { const to = { x: 3350, y: [1820, 1370, 2250][i % 3] }; bid(f, c, near(c, to) > 70 ? { do: 'go', ...to } : { do: 'hold' }); });
      mine.filter(shoots).forEach(c => bid(f, c, near(c, { x: 3650, y: 1850 }) > 70 && c.state !== 'loose' ? { do: 'go', x: 3650, y: 1850 } : { do: 'hold' }));
      return;
    }
    press(f, mine, { wait: 500, keep: false, round: true });
  },
  norfolk(f, mine) {
    if (f.tick < 300) return;
    if (!mark(f, 'vans') && f.tick < 900) {
      mine.filter(isFoot).forEach((c, i) => { const to = { x: 4950, y: [1850, 1400, 2300][i % 3] }; bid(f, c, near(c, to) > 70 ? { do: 'go', ...to } : { do: 'hold' }); });
      mine.filter(shoots).forEach(c => bid(f, c, near(c, { x: 4650, y: 1850 }) > 70 && c.state !== 'loose' ? { do: 'go', x: 4650, y: 1850 } : { do: 'hold' }));
      return;
    }
    press(f, mine, { wait: 450, keep: false, round: true });
  },
  king(f, mine) {
    const henry = f.companies.find(c => c.id === f.parties.find(p => p.key === 'henry')!.captain!.company)!;
    const rides = mark(f, 'charge');
    for (const c of mine) {
      if (c.state === 'fight' || c.arm === 'gun') continue;
      const foes = foesOf(f, c);
      const foe = closest(c, foes);
      if (!rides) {
        // Until then his foot keep off whoever comes up the hill at him.
        if (foe && near(c, foe) < (c.arm === 'arms' ? 1300 : 450)) bid(f, c, { do: 'charge', foe: foe.id });
        else bid(f, c, { do: 'hold' });
        continue;
      }
      if (c.arm === 'arms') { const by = closest(c, foes.filter(o => ['william', 'you'].includes(f.parties[o.party].key))); if (by && near(c, by) < 1600) bid(f, c, near(c, by) < 450 ? { do: 'charge', foe: by.id } : { do: 'at', foe: by.id }); else bid(f, c, { do: 'go', x: 4900, y: 3650 }); continue; }
      // Round the marsh by the near side of Sir William, and straight at Henry.
      const at = mark(f, 'leg');
      const legs: [number, number][] = [FIELDS.bosworth.posts.gap, [3400, 3800]];
      if (at < 2 && near(c, { x: legs[at][0], y: legs[at][1] }) < 260) f.marks.leg = at + 1;
      const leg = legs[mark(f, 'leg')];
      if (leg && up(henry)) bid(f, c, { do: 'go', x: leg[0], y: leg[1], fast: true }); else if (up(henry)) bid(f, c, near(c, henry) < 1100 ? { do: 'charge', foe: henry.id } : { do: 'go', x: henry.x, y: henry.y, fast: true });
    }
  },
  watch(f, mine, hard) {
    // The first of them, if they were standing when you said it, go in with you when you are the king's, and the rest keep the road for him until he rides.
    if (f.parties[0].side === 1) {
      const by = mine.filter(c => mark(f, 'charge') || mark(f, `with${c.id}`));
      if (by.length) press(f, by, { wait: 200, keep: false, round: true });
      mine = mine.filter(c => !by.includes(c));
      if (!mine.length) return;
    }
    const you = f.companies.filter(c => c.party === 0 && up(c) && against(f, mine[0], c));
    const post = FIELDS.bosworth.posts.road;
    const rides = mark(f, 'charge');
    for (const c of mine) {
      if (c.state === 'fight') { if (c.arm === 'horse' && c.heart < 42 && f.tick - c.since > 120) bid(f, c, { do: 'back' }); continue; }
      const foes = rides ? foesOf(f, c) : you;
      const foe = closest(c, foes);
      const second = c.x > 6300 && c.arm === 'bill' && c.order.do === 'hold';
      if (f.tick < WATCHED[c.arm === 'horse' ? 1 : second ? 2 : 0]) continue;
      if (c.arm === 'horse') {
        // Round by the wood, and at whoever is not covered.
        const p = foe && c.wind > 35 && near(c, foe) < 1500 ? prey(f, c, 1700) : null;
        if (p) { flank(f, c, p); continue; }
        const to = foe ? { x: Math.max(6300, Math.min(7000, foe.x + 800)), y: Math.min(4100, foe.y - 100) } : { x: 6500, y: 3300 };
        bid(f, c, near(c, to) > 160 ? { do: 'go', ...to } : { do: 'reserve' });
        continue;
      }
      if (shoots(c)) {
        const to = { x: post[0] + 80, y: post[1] - 330 };
        bid(f, c, foe && near(c, foe) < 300 ? { do: 'back' } : c.state === 'loose' || near(c, to) < 90 ? { do: 'hold' } : { do: 'go', ...to });
        continue;
      }
      // They keep the ground by the road, and go up the rise only at those who are worn, or once the king has ridden.
      const reach = rides ? 1500 : foe && foe.heart < 45 ? 900 : [380, 480, 650][hard];
      if (foe && near(c, foe) < reach) { bid(f, c, near(c, foe) < 450 ? { do: 'charge', foe: foe.id } : { do: 'at', foe: foe.id }); continue; }
      const to = second || c.id % 2 === 0 ? { x: post[0] - 180, y: post[1] - 120 } : { x: post[0] + 300, y: post[1] - 120 };
      bid(f, c, near(c, to) > 80 ? { do: 'go', ...to } : { do: 'hold' });
    }
  },
  henry(f, mine) {
    for (const c of mine) {
      if (c.state === 'fight') continue;
      const foe = closest(c, foesOf(f, c));
      // His guard stay by him, and his few foot come in to him.
      bid(f, c, foe && near(c, foe) < (c.arm === 'arms' ? 260 : 700) ? { do: 'charge', foe: foe.id } : { do: 'hold' });
    }
  },
  william(f, mine) {
    if (mark(f, 'gone')) return mine.forEach(c => bid(f, c, { do: 'back' }));
    if (!mark(f, 'joined')) return;
    const side = f.parties[mine[0].party].side;
    const lead = f.companies.find(c => c.id === f.parties.find(p => p.key === (side ? 'henry' : 'king'))!.captain!.company)!;
    for (const c of mine) {
      if (c.state === 'fight') continue;
      // His riders go for the king. His bills first see to yours, if yours have gone the other way and are near.
      const yours = side !== f.parties[0].side && isFoot(c) ? closest(c, foesOf(f, c).filter(o => (!o.party || f.parties[o.party].key === 'watch') && near(c, o) < 1500)) : null;
      const foe = yours ?? (up(lead) && (mark(f, 'charge') || side) ? lead : closest(c, foesOf(f, c)));
      if (!foe) continue;
      const d = near(c, foe);
      bid(f, c, d < 1000 ? { do: 'charge', foe: foe.id } : c.arm === 'horse' ? { do: 'go', x: foe.x, y: foe.y, fast: true } : { do: 'at', foe: foe.id });
    }
  },
};

