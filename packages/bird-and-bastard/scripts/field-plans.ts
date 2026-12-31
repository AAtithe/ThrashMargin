/** Scripted players of a field, for the ladder and the harness. Each knows one thing, but the last, who knows them all. */
import '../src/sim/allwings';
import { arrows, copyField, fight, giveOrder, newField, orderRefusal, outcome, type Host } from '../src/sim/battle';
import { bearing, closest, flank as goRound, foesOf, isFoot, near, prey } from '../src/sim/captain';
import { FILE } from '../src/sim/fieldbody';
import { FIELDS } from '../src/sim/fields';
import { shoots, up } from '../src/sim/fieldfight';
import type { Arm, Company, CompanyOrder, Field, FieldId, Own } from '../src/sim/types';

export const IDS: FieldId[] = ['millom', 'solway', 'bosworth', 'esk'];
export const HARD = ['gentle', 'fair', 'hard'] as const;
export type PlanName = 'none' | 'rush' | 'hold' | 'bows' | 'flank' | 'reserve' | 'sound' | 'handed' | 'king' | 'turn' | 'nobody' | 'away';
export const PLANS: PlanName[] = ['none', 'rush', 'hold', 'bows', 'flank', 'reserve', 'sound', 'handed'];
const NAMES = ['Boot', 'Eskdale Green', 'Birker', 'Ulpha', 'Wasdale', 'Miterdale'];
/** What a dale of that year might send: a little different by seed. */
export function hostOf(id: FieldId, seed: number, difficulty: Host['difficulty'], more: Partial<Host> = {}): Host {
  const v = (n: number, k: number) => Math.abs(Math.imul(seed + 11 * k, 2654435761) >> 8) % n;
  const arms: (Arm | 'arms')[] = id === 'millom' ? ['bill', 'bow', 'bill', ...(v(2, 1) ? ['horse' as const] : [])] : id === 'solway' ? ['bill', 'bow', 'bill', 'horse'] : id === 'esk' ? ['bill', 'bow', 'bill', ...(v(2, 1) ? ['horse' as const] : [])] : ['bill', 'bow', 'bill', 'arms', ...(v(2, 1) ? ['horse' as const] : [])];
  const own: Own[] = arms.map((arm, i) => {
    const men = (arm === 'horse' ? 14 : arm === 'arms' ? 14 : arm === 'bow' ? 24 : 24) + v(9, i + 2);
    return { id: i + 1, name: NAMES[i], manor: 0, arm, men, went: men, from: [], fed: 0, forge: 0, gate: 0 };
  });
  return { own, seed: Math.imul(seed + 1, 7919), difficulty, practice: 60, open: false, trust: id === 'esk' ? 30 : 50, wind: 90, heart: 70, late: false, ...more };
}
const tell = (f: Field, c: Company, order: CompanyOrder): void => { const o = { do: 'company' as const, id: c.id, order }; if (JSON.stringify(c.order) !== JSON.stringify(order) && !orderRefusal(f, o)) giveOrder(f, o); };
const go = (f: Field, c: Company, x: number, y: number, slack = 70): void => { if (near(c, { x, y }) > slack) tell(f, c, { do: 'go', x: Math.round(x), y: Math.round(y) }); else tell(f, c, { do: 'hold' }); };
/** A line about a place, facing right, `ahead` of it. */
const line = (f: Field, all: Company[], x: number, y: number): void => { const w = all.map(c => c.files * FILE[c.arm] + 60); let s = y - w.reduce((n, k) => n + k, 0) / 2; all.forEach((c, i) => { if (c.state !== 'fight') go(f, c, x, s + w[i] / 2); s += w[i]; }); };

type Turn = (f: Field, mine: Company[], foes: Company[]) => void;
const attack = (f: Field, c: Company, foes: Company[]): void => { if (c.state === 'fight') return; const o = closest(c, foes); if (o) tell(f, c, { do: 'charge', foe: o.id }); };
const forHenry = (f: Field): void => { if (f.id === 'bosworth' && !orderRefusal(f, { do: 'cause', side: 0 })) giveOrder(f, { do: 'cause', side: 0 }); };
const TURN: Record<Exclude<PlanName, 'handed'>, Turn> = {
  none() {},
  /** One order to everybody, to fall back. It ought never to be the best that can be done. */
  away(f, mine) { mine.forEach(c => tell(f, c, { do: 'back' })); },
  rush(f, mine, foes) { forHenry(f); mine.forEach(c => attack(f, c, foes)); },
  hold(f, mine) {
    forHenry(f);
    if (f.id === 'millom') line(f, mine, ...FIELDS.millom.posts.hill);
    if (f.id === 'solway') line(f, mine, 2700, 2000);
    if (f.id === 'esk') line(f, mine, ...FIELDS.esk.posts.bank);
  },
  bows(f, mine, foes) {
    forHenry(f);
    const bows = mine.filter(shoots);
    const rest = mine.filter(c => !shoots(c));
    bows.forEach(c => { const o = closest(c, foes); if (o && c.state !== 'loose') tell(f, c, { do: 'at', foe: o.id }); });
    const spent = !bows.length || bows.every(c => c.shafts < 12) || foes.some(o => bows.some(c => near(c, o) < 300));
    if (spent) return rest.forEach(c => attack(f, c, foes));
    const b = bows[0];
    rest.forEach((c, i) => go(f, c, b.x + (f.id === 'bosworth' ? 0 : -260), b.y + (i - 1) * 260 + (f.id === 'bosworth' ? 260 : 0), 160));
  },
  flank(f, mine, foes) {
    forHenry(f);
    const foot = mine.filter(isFoot);
    mine.forEach(c => { if (c.state === 'fight') return; const o = closest(c, foes); if (!o) return; if (c === foot[0]) attack(f, c, foes); else if (shoots(c)) tell(f, c, { do: 'at', foe: o.id }); else goRound(f, c, foes.find(x => x.state === 'fight' && near(c, x) < 1500) ?? o); });
  },
  reserve(f, mine, foes) {
    forHenry(f);
    const back = mine.filter(c => !shoots(c)).slice(-1)[0];
    const rest = mine.filter(c => c !== back);
    if (f.id === 'millom') line(f, rest, ...FIELDS.millom.posts.hill); else rest.forEach(c => attack(f, c, foes));
    if (!back || back.state === 'fight') return;
    const pressed = rest.find(c => c.state === 'fight' && (c.heart < 50 || c.turned));
    if (pressed || !rest.length) attack(f, back, foes); else { const lead = closest(back, rest)!; if (near(back, lead) > 500) tell(f, back, { do: 'go', x: lead.x, y: lead.y }); else tell(f, back, { do: 'reserve' }); }
  },
  sound(f, mine, foes) { soundly(f, mine, foes, 0); },
  /** The same at Bosworth, but it is for Richard that he says it when the king rides; and the same, but he never says it. */
  turn(f, mine, foes) { soundly(f, mine, foes, 1); },
  nobody(f, mine, foes) { soundly(f, mine, foes, -1); },
  /** For Richard from the first, and at the flank of Henry's van with the king's own watch. */
  king(f, mine, foes) { if (!orderRefusal(f, { do: 'cause', side: 1 })) return giveOrder(f, { do: 'cause', side: 1 }); forRichard(f, mine, foes); },
};
function forRichard(f: Field, mine: Company[], foes: Company[]): void {
  for (const c of mine) {
    if (c.state === 'fight') continue;
    const o = foes.filter(x => near(c, x) < 1500).sort((a, b) => (b.state === 'fight' ? 1 : 0) - (a.state === 'fight' ? 1 : 0) || near(c, a) - near(c, b))[0] ?? closest(c, foes);
    if (!o) continue;
    // A long way with nobody near is gone at a run while they have the breath.
    if (near(c, o) > 1300 && c.wind > 60) { tell(f, c, { do: 'go', x: o.x, y: o.y, fast: true }); continue; }
    if (shoots(c)) tell(f, c, c.state === 'loose' || !c.shafts ? { do: 'hold' } : { do: 'at', foe: o.id }); else if (o.state === 'fight') goRound(f, c, o); else tell(f, c, near(c, o) < 500 ? { do: 'charge', foe: o.id } : { do: 'at', foe: o.id });
  }
}
function soundly(f: Field, mine: Company[], foes: Company[], cause: 0 | 1 | -1): void {
    const foot = mine.filter(isFoot);
    const bows = mine.filter(shoots);
    const horse = mine.filter(c => c.arm === 'horse');
    const held = foes.filter(o => o.state === 'fight');
    const round = (c: Company, reach: number) => { const o = held.filter(x => near(c, x) < reach).sort((a, b) => near(c, a) - near(c, b))[0]; if (o) { if (bearing(o, c) >= 4) tell(f, c, { do: 'charge', foe: o.id }); else goRound(f, c, o); } return !!o; };
    if (f.id === 'bosworth') {
      const king = f.companies.find(o => o.name === 'The king and his riders')!;
      const rode = f.marks.charge && (king.x < 5950 || f.tick > f.marks.charge + 300);
      if (rode && cause === 0) forHenry(f);
      if (rode && cause === 1) { if (!orderRefusal(f, { do: 'cause', side: 1 })) return giveOrder(f, { do: 'cause', side: 1 }); return forRichard(f, mine, foes); }
      const hot = foes.filter(o => o.y > 2900 && o.x < 6900);
      const [x, y] = FIELDS.bosworth.posts.road;
      if (!rode || cause === -1) {
        // The watch first: arrows, then down on them, one held for their riders; and then the ground they stood on.
        const near1 = hot.filter(isFoot);
        const told = f.tick > 800 || foot.some(c => c.state === 'fight');
        const guard = horse[0] ?? (foot.length > 2 ? foot[foot.length - 1] : null);
        bows.forEach((c, i) => { if (c.state !== 'loose' && c.state !== 'fight') go(f, c, near1.length ? 5500 : x + 150, near1.length ? 4250 + i * 200 : y + 60); });
        foot.forEach((c, i) => { if (c === guard || c.state === 'fight') return; if (near1.length && told) { if (!round(c, 900)) attack(f, c, near1); } else if (told) go(f, c, x + 250 - i * 330, y - 60); });
        if (guard && guard.state !== 'fight') { const r = foes.find(o => o.arm === 'horse' && o.y > 2900 && bows.some(b => near(b, o) < 1200)); if (r && r !== king) tell(f, guard, { do: 'charge', foe: r.id }); else go(f, guard, 5800, near1.length ? 4150 : y); }
        return;
      }
      for (const c of mine) if (c.state !== 'fight') { const o = up(king) && near(c, king) < 1500 ? king : closest(c, hot) ?? king; if (!up(o)) continue; if (shoots(c)) tell(f, c, near(c, o) < 1200 || !c.shafts ? { do: 'hold' } : { do: 'at', foe: o.id }); else tell(f, c, { do: 'charge', foe: o.id }); }
      return;
    }
    const last = foot.length > 2 ? foot[foot.length - 1] : null;
    if (f.id === 'millom') {
      const [x, y] = FIELDS.millom.posts.hill;
      const front = foot.filter(c => c !== last);
      const close = foes.filter(o => !shoots(o)).some(o => near(o, { x, y }) < 800);
      line(f, bows, close ? x - 230 : x + 230, y);
      const beaten = !foes.some(isFoot);
      if (beaten) return mine.forEach(c => { if (!shoots(c)) attack(f, c, foes); });
      for (const c of front) if (c.state !== 'fight' && round(c, 550)) front.splice(front.indexOf(c), 1);
      line(f, front, x, y);
      if (last && last.state !== 'fight' && !(front.some(c => c.state === 'fight' && c.heart < 55) && round(last, 900))) go(f, last, x - 260, y);
      horse.forEach(c => { if (c.state === 'fight') return; const p = c.wind > 35 && held.length ? prey(f, c, 1500) : null; if (p) goRound(f, c, p); else go(f, c, x - 300, y + 420); });
      return;
    }
    if (f.id === 'esk') {
      // Arrows while they are in the water, and somebody in front of whatever comes out of it. Whoever is not met goes in at the side, and nobody goes over.
      const [x, y] = FIELDS.esk.posts.bank;
      const over = foes.filter(o => o.x < 3000);
      const pressed = over.some(o => !shoots(o) && near(o, { x, y }) < 650);
      if (!foes.some(isFoot)) return mine.forEach(c => attack(f, c, foes));
      line(f, bows, pressed ? x - 260 : x + 180, y);
      const free = foot.filter(c => c.state !== 'fight' && !round(c, 1000));
      const irish = over.filter(o => o.state !== 'fight' && o.y < 1300)[0];
      const guard = irish && free.length > 1 ? free.reduce((p, q) => (near(q, irish) < near(p, irish) ? q : p)) : null;
      if (guard && irish) { if (near(guard, irish) < 900) tell(f, guard, { do: 'charge', foe: irish.id }); else go(f, guard, 2450, 1350); }
      line(f, free.filter(c => c !== guard), x, y);
      horse.forEach(c => { if (c.state === 'fight') return; const p = c.wind > 35 && held.length ? prey(f, c, 1600) : null; if (p) goRound(f, c, p); else go(f, c, x - 350, y + 450); });
      return;
    }
    const [bx, by] = FIELDS.solway.posts.beyond;
    const over = mine.filter(c => c.x > 3560);
    const met = f.companies.some(c => f.parties[c.party].key === 'hudleston' && c.state === 'fight');
    if (!f.marks.away && over.length < mine.length && !(met && over.length * 2 >= mine.length) && !over.some(c => foes.some(o => near(c, o) < 700))) return mine.forEach((c, i) => go(f, c, bx - Math.floor(i / 2) * 260, by + (i % 2) * 330));
    f.marks.away ??= f.tick;
    // The arrows first, unless it has come to blows already.
    const told = f.tick > f.marks.away + 180 || foot.some(c => c.state === 'fight') || !bows.length;
    // Bowmen with nothing left to shoot are men with knives, and go in at whoever is held.
    bows.forEach(c => { if (!c.shafts) { if (c.state !== 'fight' && !round(c, 1800) && !foot.length) attack(f, c, foes); return; } const o = closest(c, foes); if (o && c.state !== 'loose') tell(f, c, near(c, o) > 1150 ? { do: 'at', foe: o.id } : { do: 'hold' }); });
    // Blown men with nobody near them get their breath, while there is time.
    const spent = (c: Company) => c.wind < (c.order.do === 'reserve' ? 34 : 12) && f.tick < FIELDS.solway.limit - 1500 && !foes.some(o => near(c, o) < 500);
    foot.forEach(c => { if (c.state !== 'fight' && spent(c)) return tell(f, c, { do: 'reserve' }); if (c.state !== 'fight' && !(told && round(c, 1100))) { const o = closest(c, foes.filter(x => !foot.some(y => y !== c && (y.order.do === 'at' || y.order.do === 'charge') && y.order.foe === x.id))) ?? closest(c, foes); if (o && ((!told && near(c, o) < 1400) || (!held.length && foot.some(x => near(x, o) > near(c, o) + 350)))) tell(f, c, { do: 'hold' }); else if (o) tell(f, c, near(c, o) < 500 ? { do: 'charge', foe: o.id } : { do: 'at', foe: o.id }); } });
    horse.forEach(c => { if (c.state === 'fight') return; const p = c.wind > 35 && held.length ? prey(f, c, 2200) : null; if (p) goRound(f, c, p); else { const o = closest(c, foot); if (o && near(c, o) > 500) tell(f, c, { do: 'go', x: o.x, y: o.y }); else tell(f, c, { do: 'reserve' }); } });
}
export function playField(id: FieldId, h: Host, plan: PlanName, each?: (f: Field) => void): Field {
  const f = newField(id, h);
  if (plan === 'handed') f.handed = true;
  while (f.won === null) {
    if (plan !== 'handed' && f.tick % 30 === 0) { const mine = f.companies.filter(c => c.party === 0 && up(c)); if (mine.length) { TURN[plan](f, mine, f.companies.filter(o => up(o) && f.parties[o.party].side === (f.parties[0].side === 1 ? 0 : 1) && (f.parties[0].side !== -1 || f.parties[o.party].key === 'watch'))); } }
    fight(f, 1);
    each?.(f);
    if (f.tick > 8000) throw new Error(`${id} ${plan} does not end`);
  }
  return f;
}
/** One look of a plan's at the field. */
export const turnOf = (plan: Exclude<PlanName, 'handed'>, f: Field, mine: Company[]): void => TURN[plan](f, mine, f.companies.filter(o => up(o) && f.parties[o.party].side === (f.parties[0].side === 1 ? 0 : 1) && (f.parties[0].side !== -1 || f.parties[o.party].key === 'watch')));
export { arrows, copyField, foesOf, near, outcome };

/** What a player has had to do: the share of his men who struck or were tried, in hundredths, and the longest run of ticks, before it was decided, with nothing of the enemy's near enough to answer and none of his own on the move; and the longest the plan went without a new order (`quiet`). */
export function busy(id: FieldId, h: Host, plan: PlanName): { f: Field; share: number; idle: number; quiet: number } {
  let quiet = 0; let told = 0; let last = '';
  let idle = 0; let most = 0;
  const did = new Set<number>();
  const f = playField(id, h, plan, x => {
    if (x.marks.turn) return;
    const mine = x.companies.filter(c => c.party === 0 && up(c));
    if (!mine.length) return;
    const now = JSON.stringify(x.companies.filter(c => c.party === 0).map(c => c.order));
    if (now !== last) { last = now; told = x.tick; }
    if (mine.some(c => c.state !== 'fight')) quiet = Math.max(quiet, x.tick - told);
    mine.forEach(c => { if (c.state === 'fight' || c.state === 'loose') did.add(c.id); });
    if (mine.some(c => c.state !== 'stand') || foesOf(x, mine[0]).some(o => (o.state !== 'stand' || shoots(o)) && mine.some(c => near(c, o) < 1500))) idle = 0; else most = Math.max(most, ++idle);
  });
  const mine = f.companies.filter(c => c.party === 0);
  return { f, share: Math.round((mine.filter(c => did.has(c.id)).reduce((n, c) => n + c.began, 0) * 100) / Math.max(1, mine.reduce((n, c) => n + c.began, 0))), idle: most, quiet };
}
