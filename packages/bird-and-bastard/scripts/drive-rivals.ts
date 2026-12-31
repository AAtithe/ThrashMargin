/**
 * Rivals: that the four houses are alike, that any seat is as good as another, that people playing it in browsers of their own play one match, that bargains are kept to
 * the penny, and that it ends in every way it can. Run inside drive.ts; `--only rivals` runs it by itself.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { advise, wayOn } from '../src/sim/advice';
import { playAdvice } from './drive-advice';
import { homesIn, landOf } from '../src/sim/growth';
import { manorsOf } from '../src/sim/land';
import { inStore } from '../src/sim/logistics';
import { CHECK_EVERY, ORDER_DELAY, advanceTo, openSavePoint, savePoint, savePointHash, stateHash, type SeatOrder } from '../src/sim/lockstep';
import {
  type Rank,
  BREAK_COSTS, KIN_YEARS, LEAVE_TABLE, MATCH_START, OFFER_STANDS, bargainSays, endsAt, feudOf, houseView, howItEnded, kinOf, landOfEach, leaveTable, leader, noTerms, nobodyRides, priceOf, processActionFor, ranking, refusalFor,
  standingWith, truceOf, valleyWorth, whatDecides,
} from '../src/sim/online';
import { LAPSE_MS, SHARED, applyBirdOnline, awaitedBirdOnline, idleBirdOnline, lapseBirdOnline, matchSettings, newBirdOnline, openingMatch, reportOf, retireBirdOnline, type BirdOnline } from '../src/sim/onlineMatch';
import { placed } from '../src/components/matchwords';
import { processAction, refusal, spots } from '../src/sim/orders';
import { siteProblem } from '../src/sim/build';
import { within } from '../src/sim/lattice';
import { wayToHall } from '../src/sim/suggest';
import { packState } from '../src/sim/pack';
import { FEAST, MATCH_HOUSES, borders, dales, oddsOf, passTo, draftRealm } from '../src/sim/realm';
import { advanceMatch } from '../src/sim/rivals';
import { network, occupied } from '../src/sim/route';
import { GOODS_AT, TAKES_A_SEASON, allLeases, allSuits } from '../src/sim/rivalsbargain';
import { demesne } from '../src/sim/rivalsland';
import { sitAt } from '../src/sim/rivalsswap';
import { GOODS, GOOD_NAME, PRESETS, PRICE, SEASON, YEAR } from '../src/sim/rules';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import { draft } from '../src/sim/tick';
import { noMen } from '../src/sim/war';
import type { Terms } from '../src/sim/rivalstypes';
import type { GameAction, GameState, Good, Memo } from '../src/sim/types';
import { Dice, JUNK, KINDS, NEVER, next, tried } from './rivalsorders';
import { folkTurn, playMatch } from './rivalsplay';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;
const FOLK = ['Ann', 'Ben', 'Cat', 'Dan'];
const match = (seed: string, folk: string[] | null, years = 8, difficulty = 'fair') => createInitialState('id', 'Match', { seed, createdAt: 1, setup: { ...PRESETS.rivals.setup, rivals: years, difficulty }, ...(folk ? { people: folk } : {}) });
const freeze = <T>(o: T): T => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
/** Everybody at the table plays as the sound script does, for so long. */
function tended(s: GameState, until: number, memos: Memo[], each?: (s: GameState) => void): GameState {
  while (s.tick < until && !s.rivals!.over) {
    for (const k of [0, 1, 2, 3]) if (s.rivals!.seats[k].person) s = sitAt(folkTurn(sitAt(s, k), 'sound', memos[k]), k);
    s = advanceMatch(s, 100);
    each?.(s);
  }
  return s;
}

export function driveRivals(section: Section, check: Check, one: (s: GameState, at: string) => void, shuffle: (x: unknown) => unknown, deep: boolean): void {
  /** What must be true of a match at any tick, whoever looks. */
  function whole(s: GameState, at: string): void {
    const l = manorsOf(s);
    const v = s.rivals!;
    const r = s.realm!;
    const all = dales(s);
    all.forEach((d, i) => {
      if (v.seats[i].failed) return;
      one(i ? d : { ...d, realm: null, war: null, rivals: undefined }, `${at}, house ${i}`);
      check(d.tick === s.tick || !!v.over, `${at}: house ${i} keeps the same time`);
      check(d.holds!.join() === r.owner.flatMap((o, id) => (o === i ? [id] : [])).join(), `${at}: house ${i} holds what the valley says it holds`);
      check(d.buildings.every(b => r.owner[l.of[b.node]] === i) && d.roads.every(x => x.path.every(n => r.owner[l.of[n]] === i)), `${at}: house ${i} builds on its own land`);
      check((d.year !== undefined) === v.seats[i].person, `${at}: a year's book is kept for people and for nobody else`);
      check(v.seats[i].person || !d.news.length, `${at}: nobody tells the computer's house ${i} anything`);
      check(d.news.every(n => /[.?]$/.test(n.text) && !/undefined|NaN|null|\[object/.test(n.text)), `${at}: the news of house ${i} reads as sense`);
      check(d.accounts.every(a => !/undefined|NaN|\[object/.test(JSON.stringify(a))), `${at}: the accounts of house ${i} read as sense`);
      const mine = s.war!.bands.filter(b => b.side === i);
      for (const a of ['bill', 'bow', 'horse'] as const) check(mine.reduce((n, b) => n + b.men[a], 0) === d.guard!.away[a], `${at}: house ${i} knows how many ${a} it has away`);
    });
    const ids = s.war!.bands.map(b => b.id);
    check(new Set(ids).size === ids.length && ids.every(n => n > 0 && n < v.next) && new Set(v.bargains.map(b => b.id)).size === v.bargains.length, `${at}: bands and bargains have numbers of their own`);
    check(allLeases(s).every(x => r.owner[x.manor] === (x.to ?? 0) && x.of !== (x.to ?? 0) && !v.seats[x.of].failed) && r.leases.every(x => !x.to) && v.leases.every(x => !!x.to), `${at}: leased land is with its tenant`);
    check(allSuits(s).every(x => r.owner[x.manor] === x.against && x.by !== x.against && !allLeases(s).some(q => q.manor === x.manor)) && v.suits.every(x => x.by && x.against), `${at}: suits are for land the other holds`);
    const feuds = [...s.war!.feuds, ...v.feuds].map(f => `${f.of ?? 0}/${f.house}`);
    check(new Set(feuds).size === feuds.length && v.feuds.every(f => f.of! > 0 && f.of! < f.house) && s.war!.feuds.every(f => !f.of), `${at}: one feud to a pair, told from the lower`);
    check([...v.truces, ...v.weddings].every(x => x.a < x.b && !v.seats[x.a].failed && !v.seats[x.b].failed), `${at}: words are between two who can keep them`);
    check([0, 1, 2, 3].every(i => { const n = standingWith(s, i); return n >= 0 && n <= 100; }) && v.post.length === 0 && v.told.length <= 20, `${at}: standing is out of a hundred, and all news is delivered`);
    check(v.bargains.every(b => b.from !== b.to && b.until > s.tick && b.until - b.at === OFFER_STANDS), `${at}: offers are open`);
  }
  let year3: GameState | null = null;
  /** Four people two and a half years on, with raids to be had. Made once. */
  const grown = () => (year3 ??= tended(match('seat', FOLK), 2.5 * YEAR, [{}, {}, {}, {}]));

  section('rivals: four houses alike', () => {
    let tries = 0;
    for (let i = 0; i < (deep ? 150 : 25); i++) {
      const s = match(`alike${i}`, i % 2 ? FOLK : null);
      if (/~/.test(s.seed)) tries++;
      const land = landOfEach(s);
      check(new Set(land).size === 1, `alike${i}: the very same worth of land to each (${land})`);
      const d = dales(s);
      const same = (what: string, f: (x: GameState) => unknown) => check(d.every(x => isDeepStrictEqual(f(x), f(d[0]))), `alike${i}: the same ${what} to each`);
      same('silver', x => x.silver); same('stores', x => GOODS.map(g => inStore(x, g))); same('households', homesIn); same('hands', x => x.buildings.map(b => b.adults).filter(Boolean).sort()); same('buildings', x => x.buildings.map(b => b.kind).sort()); same('manors', x => x.holds!.length); same('tier', x => x.tier);
      check(d.every(x => { const net = network(x).to(x.buildings[0].flag); return x.buildings.every(b => net.has(b.flag)); }), `alike${i}: a path to every door`);
      check(homesIn(d[0]) === MATCH_START.homes && d.every(x => x.buildings.every(b => b.up)), `alike${i}: twelve households under their roofs`);
      check(isCurrentShape(s) && isCurrentShape(migrateState(JSON.parse(JSON.stringify(packState(s))))), `alike${i}: a save of it opens`);
      check(s.realm!.houses.every((h, k) => h.key === MATCH_HOUSES[k + 1].key) && manorsOf(s).manors.find(m => m.seat === 3)!.name === 'Broughton', `alike${i}: the fourth seat is Broughton`);
      if (i < 4) { whole(s, `alike${i}`); check(ranking(s).every(r => r.level) && /level in everything/.test(whatDecides(s)), 'nobody is ahead on the first day'); }
    }
    console.log(`     ${tries} of ${deep ? 150 : 25} seeds went to a ground after their own to be fair`);
    const four = createInitialState('id', 'x', { seed: 'h1', createdAt: 1, setup: PRESETS.houses.setup });
    check(!four.rivals && !four.setup.rivals && four.realm!.houses[2].key === 'furness', 'Four Houses is as it was');
    const { rivals: _, ...before } = four.setup as GameState['setup'] & { rivals?: number };
    check(isDeepStrictEqual(migrateState({ ...four, setup: before, realm: { ...four.realm!, houses: four.realm!.houses.map(h => { const { rivals: __, ...q } = h.dale.setup; return { ...h, dale: { ...h.dale, setup: q } }; }) } }), four), 'a save from before Rivals is of a game that is not one');
    check(!isCurrentShape({ ...grown(), rivals: undefined }) && !isCurrentShape({ ...grown(), rivals: { ...grown().rivals!, seats: [] } }), 'and a match with its seats lost is not opened');
  });

  section('rivals: every order, in every seat', () => {
    const s = freeze(grown());
    whole(s, 'grown');
    for (const k of [1, 2, 3]) check(isDeepStrictEqual(sitAt(sitAt(s, k), k), s), `sitting down in seat ${k} and getting up again changes nothing`);
    // Between them these see every kind given and refused in every seat: a match as it stands, and the same with men called, a raid out, suits, leases, feuds and offers.
    const states: GameState[] = [s];
    const d = new Dice(4);
    let t = s;
    for (let i = 0; i < (deep ? 2400 : 900); i++) {
      const k = i % 4;
      const a = next(sitAt(t, k), d);
      if (a) t = processActionFor(t, k, a);
      if (i % 30 === 29) { t = advanceMatch(t, 20 + d.of(90)); if (!t.rivals!.over) states.push(freeze(t)); }
    }
    const legal = new Set<string>(); const refused = new Set<string>();
    for (const [n, x] of states.entries()) for (const k of [0, 1, 2, 3]) {
      if (!x.rivals!.seats[k].person || x.rivals!.seats[k].failed) continue;
      const v = freeze(houseView(x, k));
      if (n % 6 === 0) check(isDeepStrictEqual(sitAt(v, k), x), `state ${n}: seat ${k} and back`);
      const tip = n % 5 === 0 ? advise(v) : null;
      if (tip && tip.action.do === 'order') check(refusalFor(x, k, tip.action.order) === null, `seat ${k}: what the advice offers can be ordered (${tip.title})`);
      for (const kind of KINDS) for (let q = 0; q < 2; q++) {
        const a = tried(v, kind, d);
        if (!a) continue;
        const why = refusalFor(x, k, a);
        check(why === refusal(v, a), `${kind} in seat ${k}: the reason is the same from the view`);
        check(why === null || (why.length > 4 && /[.?]$/.test(why) && !/undefined|NaN|null/.test(why)), `${kind} in seat ${k}: a reason in words (${why})`);
        const after = processActionFor(x, k, a);
        check((after === x) === (why !== null), `${kind} in seat ${k}: refused is the same object, and carried out is not`);
        if (k === 0) check(why !== null || isDeepStrictEqual(after, processAction(x, a)), `${kind}: seat 0 is what processAction gives`);
        (why === null ? legal : refused).add(`${kind}/${k}`);
        if (why === null && (q === 0 || n % 8 === 0)) { if (n % 4 === 0) whole(after, `${kind} in seat ${k}`); check(after.tick === x.tick, `${kind}: nobody moves the clock`); }
      }
    }
    // Rare ones, set up for each seat.
    for (const k of [0, 1, 2, 3]) {
      const arms = (g: GameState, i: number) => { const f = draft(g); for (const [good, n] of [['arms', 20], ['timber', 40], ['stone', 60], ['ale', 20]] as [Good, number][]) { f.buildings[0].stock[good] += n; f.book[good].in += n; } f.silver += 9000; f.purse.received += 9000; f.buildings[0].level = 3; for (const b of f.buildings) if (b.kind === 'farm') b.sown = 0; const pit = f.buildings.find(b => b.kind === 'quarry'); if (pit) Object.assign(pit, { kind: 'smithy', out: [], due: -1, staff: 0 }); f.walkers = f.walkers.filter(w => w.to !== pit?.id); return i ? f : { ...f }; };
      const rich: GameState = { ...arms(s, 0), realm: { ...s.realm!, walling: [], houses: s.realm!.houses.map(h => ({ ...h, dale: arms(h.dale, 1) })) } };
      const run = (g: GameState, a: GameAction) => { const u = processActionFor(g, k, a); check(u !== g, `${a.type} in seat ${k}: carried out (${refusalFor(g, k, a)})`); if (u !== g) legal.add(`${a.type}/${k}`); return u; };
      const other = k ? 0 : 1; // seat k's house number for that seat, and back: the one it is dealing with is in its place 0 or 1
      const h = k ? k : 1; // in the view of seat k, house 0 of the table sits at place k
      let u = run(rich, { type: 'LEVY', men: { ...noMen(), bill: 6 }, manors: null });
      u = advanceMatch(u, 80);
      const them = houseView(u, k).realm!.houses[h - 1].dale;
      const target = them.buildings.find(b => b.kind === 'sawpit' && b.up)!;
      const band = run(u, { type: 'RAID', house: h, target: target.id, men: { ...noMen(), bill: 4 }, aim: 'burn' });
      check(band.war!.bands.some(b => b.side === k && b.against === other), `seat ${k}: the band is his, and goes where he sent it`);
      const back = run(band, { type: 'RECALL', band: houseView(band, k).war!.bands.find(b => b.side === 0)!.id });
      whole(back, `seat ${k} called back`);
      run(u, { type: 'STAND_DOWN' }); run(u, { type: 'POST', node: them && houseView(u, k).buildings[1].flag ? houseView(u, k).flags[1].node : -1 });
      // The other side of it: whoever is raided is told, and can chase; and what is done to him makes a feud.
      const till = (g: GameState, f: (g: GameState) => boolean) => { for (let i = 0; i < 300 && !f(g); i++) g = advanceMatch(g, 10); check(f(g), `seat ${k}: it comes to that in its time`); return g; };
      const comes = (g: GameState) => houseView(g, other).war!.bands.find(b => b.against === 0 && b.seen > 0);
      let q = till(processActionFor(band, other, { type: 'POSTURE', posture: 'none' }), g => !!comes(g));
      check(houseView(q, other).news.some(n => /men, about/.test(n.text) && !/^Your men, about/.test(n.text)) && houseView(q, other).war!.reports.length > 0, `seat ${other}: is told of men coming (seat ${k}'s)`);
      const called = processActionFor(processActionFor(q, other, { type: 'STAND_DOWN' }), other, { type: 'LEVY', men: { ...noMen(), bill: 5 }, manors: null });
      if (called !== q) { const chase = processActionFor(called, other, { type: 'CHASE', band: comes(q)!.id, men: { ...houseView(called, other).guard!.men } }); check(chase !== called, `CHASE in seat ${other}: carried out`); if (chase !== called) legal.add(`CHASE/${other}`); }
      q = till(q, g => !!feudOf(g, k, other));
      check([0, 1, 2, 3].every(i => houseView(q, i).news.some(n => /There is a feud between/.test(n.text)) || i === k || i === other || houseView(q, i).news.length === 40), `seat ${k}: a feud is told to everybody`);
      whole(q, `seat ${k}: after a raid`);
      run(q, { type: 'ARBITRATE', house: h });
      run(rich, { type: 'SHUT', shut: true });
      // A path of some length, whole as it is laid: flags one at a time, and all along it.
      const vk = houseView(rich, k);
      const mk = landOf(vk);
      const ok = occupied(vk);
      for (const n of within(mk, mk.hall, 45).reverse()) {
        if (siteProblem(mk, ok, vk, 'store', n) !== null) continue;
        const put = processActionFor(rich, k, { type: 'PLACE', kind: 'store', node: n });
        const pv = houseView(put, k);
        const way = put === rich ? null : wayToHall(pv, pv.buildings[pv.buildings.length - 1].flag);
        if (!way || way.length < 7) continue;
        const laid = run(put, { type: 'ROAD', path: way });
        const lv = houseView(laid, k);
        const road = lv.roads[lv.roads.length - 1];
        const at = spots(lv, landOf(lv), road);
        if (!at.length) continue;
        run(laid, { type: 'FLAG', node: at[0] });
        run(laid, { type: 'SPACE', road: road.id });
        break;
      }
      run(rich, { type: 'MAKE', id: houseView(rich, k).buildings.find(b => b.kind === 'smithy')?.id ?? 0, make: 'arms' });
      run(rich, { type: 'CROP', id: houseView(rich, k).buildings.find(b => b.kind === 'farm' && b.up)!.id, crop: houseView(rich, k).buildings.find(b => b.kind === 'farm' && b.up)!.crop === 'oats' ? 'barley' : 'oats' });
      // A siege, and the march to break it.
      const out = processActionFor(processActionFor(rich, k, { type: 'LEVY', men: { ...noMen(), bill: 9 }, manors: null }), other, { type: 'POSTURE', posture: 'none' });
      let z = processActionFor(advanceMatch(out, 80), k, { type: 'RAID', house: h, target: them.buildings[0].id, men: { ...noMen(), bill: 9 }, aim: 'siege' });
      check(z !== out, `seat ${k}: goes to sit down round a hall`);
      z = till(z, g => g.war!.sieges.some(y => y.side === k && y.against === other));
      whole(z, `seat ${k}: a siege`);
      // Everybody he has is shut up in it, so a man is put under arms outside by hand.
      const free1 = draft(dales(z)[other]);
      Object.assign(free1.guard!, { men: { ...noMen(), bill: 1 }, from: [[free1.buildings.find(b => b.homes > 0)!.id, 1]] });
      z = other ? { ...z, realm: { ...z.realm!, houses: z.realm!.houses.map((y, n) => (n === other - 1 ? { ...y, dale: free1 } : y)) } } : free1;
      const relief = processActionFor(z, other, { type: 'RELIEVE', siege: 0, men: { ...houseView(z, other).guard!.men } });
      check(relief !== z, `RELIEVE in seat ${other}: carried out (${refusalFor(z, other, { type: 'RELIEVE', siege: 0, men: { ...houseView(z, other).guard!.men } })})`);
      if (relief !== z) legal.add(`RELIEVE/${other}`);
      const peace = run(rich, { type: 'OFFER', house: h, terms: { ...noTerms(), truce: 2 } });
      const sworn = processActionFor(peace, other, { type: 'TAKE', bargain: peace.rivals!.bargains[peace.rivals!.bargains.length - 1].id });
      check(sworn !== peace && truceOf(sworn, k, other) === sworn.tick + 2 * YEAR, `seat ${k}: a truce taken is a truce`);
      if (sworn !== peace) legal.add(`TAKE/${other}`);
      check(/truce/.test(refusalFor(sworn, k, { type: 'RAID', house: h, target: target.id, men: { ...noMen(), bill: 1 }, aim: 'burn' }) ?? ''), `seat ${k}: nobody rides under a truce`);
      const broken = run(sworn, { type: 'BREAK', house: h });
      check(!truceOf(broken, k, other) && standingWith(broken, k) === Math.max(0, standingWith(sworn, k) - BREAK_COSTS) && [0, 1, 2, 3].every(i => houseView(broken, i).news.some(n => /broken the truce/.test(n.text))), `seat ${k}: a truce broken is told to everybody and costs standing`);
      check(processActionFor(peace, k, { type: 'TAKE', bargain: peace.rivals!.bargains[0].id }) === peace, `seat ${k}: nobody takes his own offer`);
      legal.add(processActionFor(peace, other, { type: 'REFUSE', bargain: peace.rivals!.bargains[0].id }) !== peace ? `REFUSE/${other}` : '');
      run(peace, { type: 'WITHDRAW', bargain: peace.rivals!.bargains[0].id });
      const put = processActionFor(rich, other, { type: 'OFFER', house: h, terms: { ...noTerms(), truce: 1 } });
      check(run(put, { type: 'REFUSE', bargain: put.rivals!.bargains[put.rivals!.bargains.length - 1]?.id ?? 0 }).rivals!.bargains.length === rich.rivals!.bargains.length, `seat ${k}: an offer refused is gone`);
      for (const a of NEVER) check(processActionFor(rich, k, a) === rich && (refusalFor(rich, k, a) ?? '').length > 8, `${a.type} is refused in a match`);
      // Land and law.
      const view = houseView(rich, k);
      const l = manorsOf(rich);
      const waste = l.manors.find(m => view.realm!.owner[m.id] === -1 && borders(l, view.holds!, m.id) && !rich.realm!.walling.some(w => w.manor === m.id || w.by === k))!;
      const walled = waste && run(rich, { type: 'WALL', manor: waste.id });
      if (walled) { const w = advanceMatch(walled, YEAR + 50); check(w.realm!.owner[waste.id] === k && houseView(w, k).realm!.gained.walled >= 1, `seat ${k}: walls close on his own land`); }
      const free = l.manors.find(m => view.realm!.owner[m.id] === -2 && borders(l, view.holds!, m.id) && !demesne(rich, m.id))!;
      const selling: GameState = { ...rich, realm: { ...rich.realm!, sale: [{ manor: free.id, until: rich.tick + YEAR }] } };
      const bought = run(selling, { type: 'BUY', manor: free.id });
      check(bought.realm!.owner[free.id] === k, `seat ${k}: land bought is his`);
      whole(bought, `seat ${k}: land bought`);
      const theirs = { ...draft(bought), realm: draftRealm(bought.realm!) };
      passTo(theirs, free.id, other);
      const sued = run(theirs, { type: 'SUE', manor: free.id });
      const x = houseView(sued, k).realm!.suits.find(z => z.manor === free.id)!;
      check(x.by === 0 && !x.counsel, `seat ${k}: the suit is his`);
      const odds = oddsOf(houseView(sued, k), x);
      const spoken = run(sued, { type: 'COUNSEL', manor: free.id, on: true });
      check(oddsOf(houseView(spoken, k), houseView(spoken, k).realm!.suits.find(z => z.manor === free.id)!) === Math.min(90, odds + 15) && oddsOf(houseView(spoken, other), houseView(spoken, other).realm!.suits.find(z => z.manor === free.id)!) === Math.min(90, odds + 15), `seat ${k}: the odds are the same from both sides of the court`);
      const both = processActionFor(spoken, other, { type: 'COUNSEL', manor: free.id, on: true });
      check(both !== spoken && oddsOf(houseView(both, k), houseView(both, k).realm!.suits.find(z => z.manor === free.id)!) === odds, `seat ${other}: and may have a serjeant of his own`);
      run(sued, { type: 'DROP', manor: free.id });
      let w = both;
      for (let i = 0; i < 5; i++) w = advanceMatch(w, SEASON);
      check(!allSuits(w).length && w.rivals!.told.some(z => /court finds/.test(z.text)), `seat ${k}: it is heard to the end`);
      whole(w, `seat ${k}: after the court`);
      // A lease: let, paid at Michaelmas, and given up.
      const let_: Terms = { ...noTerms(), gives: { ...noTerms().gives, lease: free.id, rent: 60 } };
      const offered = processActionFor(theirs, other, { type: 'OFFER', house: k ? k : 1, terms: let_ });
      const leased = run(offered, { type: 'TAKE', bargain: offered.rivals!.bargains[0]?.id ?? 0 });
      check(leased.realm!.owner[free.id] === k && landOfEach(leased)[other] === landOfEach(theirs)[other], `seat ${k}: a tenant has the land, and the landlord the worth of it`);
      const paid = houseView(advanceMatch(leased, YEAR), other).purse.received - houseView(leased, other).purse.received;
      check(paid === 60, `seat ${other}: the rent is paid each Michaelmas (${paid})`);
      check(/lease/.test(refusalFor(leased, k, { type: 'OFFER', house: h, terms: { ...noTerms(), gives: { ...noTerms().gives, manor: free.id } } }) ?? ''), `seat ${k}: leased land cannot be sold`);
      const quit = run(leased, { type: 'QUIT', manor: free.id });
      check(quit.realm!.owner[free.id] === other && !allLeases(quit).length, `seat ${k}: and goes back when it is given up`);
      whole(quit, `seat ${k}: lease given up`);
    }
    const missing = KINDS.flatMap(kind => [0, 1, 2, 3].filter(k => !legal.has(`${kind}/${k}`)).map(k => `${kind}/${k}`));
    const never = KINDS.flatMap(kind => [0, 1, 2, 3].filter(k => !refused.has(`${kind}/${k}`)).map(k => `${kind}/${k}`));
    // The two houses that were set on had these to give, and the other two have the same rule.
    const rare = ['RELIEVE', 'CHASE'];
    check(missing.every(m => rare.includes(m.split('/')[0])), `every order is carried out in every seat but the rarest (${missing.filter(m => !rare.includes(m.split('/')[0]))})`);
    check(!never.filter(m => !/^(LEVY|POSTURE|TERMS|FIRST|WORK|TRADE)/.test(m)).length, `and refused in every seat (${never})`);
    console.log(`     ${states.length} states; carried out ${legal.size} of ${KINDS.length * 4}, refused ${refused.size}; never carried out: ${missing.join(' ') || 'none'}`);
  });

  section('rivals: junk from another browser', () => {
    const s = freeze(grown());
    for (const k of [0, 1, 2, 3]) for (const a of [...JUNK, ...NEVER]) {
      check(processActionFor(s, k, a) === s, `junk ${JSON.stringify(a)} in seat ${k} is refused by the same object`);
      check(typeof refusalFor(s, k, a) === 'string', 'and there is a reason');
    }
    for (const k of [-1, 4, 1.5, NaN, '0', null]) check(processActionFor(s, k as number, { type: 'TRADE', good: 'peat', sell: 7, buy: 0 }) === s && leaveTable(s, k as number) === s, `there is no seat ${k}`);
    const { state, report } = advanceTo(s, JUNK.map((action, i): SeatOrder => ({ tick: s.tick + (i % 5), seat: (i * 3) % 6, seq: i, action })), s.tick + 20);
    check(report.applied === 0 && isDeepStrictEqual(state, advanceMatch(s, 20)), 'and none of it moves the match');
    const lone = match('lone', null);
    check([1, 2, 3].every(k => processActionFor(lone, k, { type: 'POSTURE', posture: 'none' }) === lone) && leaveTable(lone, 0) === lone, 'nobody orders a house of the computer’s, and nobody leaves a table he is alone at');
    // Something added to an order is not carried into the match.
    const odd = processActionFor(s, 1, { type: 'OFFER', house: 1, terms: { ...noTerms(), truce: 1, evil: 'x', gives: { ...noTerms().gives, more: 9 } } });
    check(odd !== s && !JSON.stringify(odd.rivals).includes('evil') && !JSON.stringify(odd.rivals).includes('more'), 'and what does not belong in an order is left out of it');
  });

  section('rivals: bargains, to the penny', () => {
    const s = grown();
    const d = new Dice(9);
    let struck = 0; let dropped = 0; let agreed = 0;
    const silver = (x: GameState) => dales(x).reduce((n, q) => n + q.silver, 0);
    const held = (x: GameState, g: Good) => dales(x).reduce((n, q) => n + q.book[g].open + q.book[g].made + q.book[g].in - q.book[g].used - q.book[g].sold, 0);
    // Two people, whatever they offer: taken, it is carried out whole, and what one has the other has not.
    let t: GameState = { ...draft(s), realm: { ...s.realm!, houses: s.realm!.houses.map(h => ({ ...h, dale: draft(h.dale) })) } };
    for (const x of dales(t)) { x.silver += 3000; x.purse.received += 3000; x.buildings[0].stock.ale += 30; x.book.ale.in += 30; }
    for (let i = 0; i < (deep ? 4000 : 1200); i++) {
      const [a, b] = [i % 4, (i + 1 + d.of(3)) % 4];
      const place = (of: number, to: number) => (to === 0 ? of : to === of ? 0 : to);
      const v = houseView(t, a);
      const order = tried(v, 'OFFER', d) as Extract<GameAction, { type: 'OFFER' }>;
      const u = processActionFor(t, a, { ...order, house: place(a, b) });
      if (u === t) continue;
      const x = u.rivals!.bargains[u.rivals!.bargains.length - 1];
      check(x.from === a && x.to === b && bargainSays(u, x).length > 3, 'an offer is from whoever made it, to whoever he named');
      check(silver(u) === silver(t) && GOODS.every(g => held(u, g) === held(t, g)), 'nothing moves when it is offered');
      const w = processActionFor(u, b, { type: 'TAKE', bargain: x.id });
      if (w === u) { dropped++; check(!!refusalFor(u, b, { type: 'TAKE', bargain: x.id }), 'one that cannot be kept is not taken, and he is told why'); t = processActionFor(u, a, { type: 'WITHDRAW', bargain: x.id }); check(t !== u && silver(t) === silver(u) && t.realm!.owner.join() === u.realm!.owner.join() && !t.rivals!.bargains.includes(x), 'and nothing is left of it'); continue; }
      struck++;
      check(silver(w) === silver(u) - (x.wed ? FEAST.silver : 0) && GOODS.every(g => held(w, g) === held(u, g) - (x.wed && g === 'ale' ? FEAST.ale : 0)), `what one gives the other has: ${bargainSays(u, x)}`);
      const got = (k: number, line: 'silver') => dales(w)[k][line] - dales(u)[k][line];
      const rent = (x.gives.lease >= 0 ? x.gives.rent : 0) - (x.asks.lease >= 0 ? x.asks.rent : 0);
      check(got(a, 'silver') === x.asks.silver - x.gives.silver + rent - (x.wed ? FEAST.silver : 0) && got(b, 'silver') === x.gives.silver - x.asks.silver - rent, 'and it is what was said');
      for (const [m, to] of [[x.gives.manor, b], [x.gives.lease, b], [x.asks.manor, a], [x.asks.lease, a]]) if (m >= 0) check(w.realm!.owner[m] === to, 'land goes to whom it was promised');
      if (x.wed) check(kinOf(w, a, b) === w.tick + KIN_YEARS * YEAR && !truceOf(w, a, b), 'a marriage binds for ten years');
      check(processActionFor(w, b, { type: 'TAKE', bargain: x.id }) === w, 'nothing is taken twice');
      if (struck % 5 === 0) whole(w, `after ${bargainSays(u, x)}`);
      t = w;
      if (struck % 12 === 0) { t = advanceMatch(t, 50); whole(t, 'after bargains'); }
      if (t.rivals!.over) break;
    }
    check(struck > 60 && dropped > 5, `enough of them to tell by (${struck} struck, ${dropped} not to be kept)`);
    // Promised twice.
    const k = 0;
    const box = houseView(s, k).silver;
    const half: Terms = { ...noTerms(), gives: { ...noTerms().gives, silver: Math.floor(box * 0.7) }, truce: 1 };
    const once = processActionFor(s, k, { type: 'OFFER', house: 1, terms: half });
    check(once !== s && /elsewhere/.test(refusalFor(once, k, { type: 'OFFER', house: 2, terms: half }) ?? ''), 'the same silver is not offered twice');
    check(/already/.test(refusalFor(once, k, { type: 'OFFER', house: 1, terms: { ...noTerms(), truce: 1 } }) ?? ''), 'nor two offers put to one house');
    const spent: GameState = { ...draft(once), silver: 0 };
    spent.purse.gifts += box;
    check(/has not the silver/.test(refusalFor(spent, 1, { type: 'TAKE', bargain: once.rivals!.bargains[0].id }) ?? ''), 'an offer with nothing behind it any more cannot be taken');
    const late = advanceMatch(once, OFFER_STANDS + 50);
    check(!late.rivals!.bargains.length && houseView(late, k).news.some(n => /has lapsed/.test(n.text)), 'an offer lapses after a season, and whoever made it is told');
    // The computer's houses say beforehand what they will do, and do it.
    let c = playMatch(match('price', null, 14), 'sound', 3 * YEAR);
    const counts: Record<string, number> = {};
    for (let i = 0; i < (deep ? 400 : 120); i++) {
      const a = tried(c, 'OFFER', d) as Extract<GameAction, { type: 'OFFER' }>;
      if (refusal(c, a) !== null) continue;
      const price = priceOf(c, a.house, a.terms)!;
      check(price.says.length > 8 && /[.]$/.test(price.says) && !/undefined|NaN/.test(price.says), 'a price is given in words');
      const sum = price.has.reduce((n, q) => n + q.pence, 0);
      check(!price.takes || sum >= price.wants, 'and what it takes is worth what it wants');
      let u = processAction(c, a);
      const x = u.rivals!.bargains.find(q => q.from === 0)!;
      const could = refusalFor({ ...u, rivals: { ...u.rivals!, seats: u.rivals!.seats.map(q => ({ ...q, person: true })) } }, a.house, { type: 'TAKE', bargain: x.id }) === null;
      for (let j = 0; j < 5 && u.rivals!.bargains.some(q => q.id === x.id); j++) u = processAction(u, { type: 'ADVANCE', ticks: 50 });
      const did = u.rivals!.told.some(q => q.tick > c.tick && /struck a bargain/.test(q.text) && q.who.includes(0) && q.who.includes(a.house));
      const key = `${price.takes ? 'would' : 'would not'}, ${did ? 'did' : 'did not'}`;
      counts[key] = (counts[key] ?? 0) + 1;
      // Between the asking and the answer its harvest may come in or its people go; what it said it said of things as they stood.
      if (did === (price.takes && could)) agreed++;
      if (i % 10 === 0 && !u.rivals!.over) c = u;
    }
    const all = Object.values(counts).reduce((n, q) => n + q, 0);
    check(all > 25 && agreed >= all * 0.95, `the computer does what its price says (${agreed} of ${all}: ${JSON.stringify(counts)})`);
    console.log(`     ${struck} bargains struck and ${dropped} that could not be; the computer: ${JSON.stringify(counts)}`);
  });

  section('rivals: goods are worth what a house is short of', () => {
    // However it is cut up, a house pays for a visit's worth in a season and no more, and never for what it has enough of.
    let s = playMatch(match('dump', null, 14, 'hard'), 'sound', 2.5 * YEAR);
    s = advanceMatch(s, SEASON - (s.tick % SEASON) + 50);
    const full: GameState = { ...draft(s), realm: draftRealm(s.realm!) };
    for (const g of GOODS) { full.buildings[0].stock[g] += 400; full.book[g].in += 400; }
    const bare = (x: GameState, g: Good) => { for (const h of x.realm!.houses) { h.dale = draft(h.dale); for (const b of h.dale.buildings) { h.dale.book[g].used += b.stock[g]; b.stock[g] = 0; } h.dale.silver += 5000; h.dale.purse.received += 5000; } };
    for (const g of ['bread', 'timber', 'stone', 'fish', 'dairy', 'meat', 'meal', 'oats', 'peat', 'boards'] as const) bare(full, g);
    const paid = (x: GameState, goods: [Good, number][], extra: Partial<Terms> = {}) => priceOf(x, 1, { ...noTerms(), ...extra, gives: { ...noTerms().gives, goods } })!.has.reduce((n, q) => n + Math.round((q.pence * 100) / (GOODS_AT * (goods.find(z => q.text.includes(GOOD_NAME[z[0]])) ? PRICE[goods.find(z => q.text.includes(GOOD_NAME[z[0]]))![0]] : 100000))), 0);
    check(paid(full, [['bread', 200]]) === TAKES_A_SEASON && paid(full, [['timber', 200]]) === TAKES_A_SEASON, 'of two hundred loads it pays for three');
    check(paid(full, [['bread', 50], ['timber', 50], ['stone', 50], ['fish', 50], ['oats', 50], ['peat', 50]]) === TAKES_A_SEASON, 'and for no more of six kinds');
    check(paid(full, [['bread', 200]], { truce: 5 }) === TAKES_A_SEASON, 'nor for a truce');
    check(paid(full, [['iron', 50], ['cloth', 50], ['web', 50]]) === 0, 'and for what it has no use for, nothing');
    check(paid(s, [['oats', 99]]) < 30, 'nor for what it has');
    let x = full; let sold = 0;
    for (let i = 0; i < 5; i++) {
      const t = noTerms();
      t.gives.goods = [[(['bread', 'timber', 'stone', 'oats', 'peat', 'boards'] as const)[i], TAKES_A_SEASON]];
      t.asks.silver = 6;
      const u = processAction(x, { type: 'OFFER', house: 1, terms: t });
      const says = priceOf(x, 1, t)!;
      const a = processAction(u, { type: 'ADVANCE', ticks: 100 });
      const did = a.rivals!.told.some(q => q.tick > x.tick && /struck/.test(q.text) && q.who.includes(0) && q.who.includes(1));
      check(did === says.takes && (did || /no use for more/.test(says.says)), `offer ${i + 1} of a season: ${says.says}`);
      if (did) sold += TAKES_A_SEASON;
      x = a;
    }
    check(sold === TAKES_A_SEASON, `one after another comes to the same (${sold})`);
    const later = advanceMatch(x, SEASON);
    check((later.rivals!.bought ?? []).every(n => n <= 8) && later.rivals!.bought![1] < TAKES_A_SEASON, 'and the next season it may want some again');
    // And nobody buys a match at the last with silver that is of no use to whoever sells.
    const late = { ...s, tick: 14 * YEAR };
    const l = manorsOf(s);
    const m = l.manors.find(q => s.realm!.owner[q.id] > 0 && q.seat < 0)!;
    const buy = noTerms();
    buy.asks.manor = m.id;
    buy.gives.silver = 90000;
    check(priceOf(s, s.realm!.owner[m.id], buy)!.takes && !priceOf(late, s.realm!.owner[m.id], buy)!.takes && /so near the end/.test(priceOf(late, s.realm!.owner[m.id], buy)!.says), 'land is sold at a price, and not at the last');
    // Peace is sold only for the years somebody might ride in.
    const young = match('early', null, 14, 'fair');
    const line = (g: GameState) => priceOf(g, 1, { ...noTerms(), truce: 2 })!.out.reduce((n, q) => n + q.pence, 0);
    check(line(young) === 0 && /Lady Day 1347/.test(priceOf(young, 1, { ...noTerms(), truce: 5 })!.out[0].text) && /Lady Day 1347/.test(nobodyRides(young) ?? '') && line(s) > 0 && nobodyRides(s) === null, 'a truce for years when nobody may ride costs nothing, and the price says why');
    check([1, 2, 5].every(truce => priceOf(s, 1, { ...noTerms(), truce })!.out[0].text.startsWith(truce === 1 ? 'A year of' : `${truce} years of`)), 'and one year is a year');
  });

  section('rivals: the card plays for land', () => {
    for (const seed of deep ? ['card1', 'card2', 'card3', 'card4', 'card5'] : ['card1', 'card2']) for (const difficulty of ['gentle', 'hard']) {
      const s = match(seed, null, 8, difficulty);
      const first = advise(s);
      check(first?.id.startsWith('land:') || first?.id === 'buy:wall', `the first word is of land (${first?.title})`);
      let words = 0;
      let last = s;
      const e = playAdvice(s, Infinity, (x, k) => {
        // What is still to be found for land: one figure, wherever it is said, and once on the card.
        const aim = wayOn(x);
        const sums = [aim, JSON.stringify(k.now ?? '')].map(t => [...t.matchAll(/there is ([^.,"]*?) still to find for/gi)].map(m => m[1]));
        check(sums[0].length <= 1 && new Set(sums.flat()).size <= 1 && (aim.match(/still to find/g) ?? []).length <= 1, `one figure for what is still to be found (${aim} ${sums[1]})`);
        check(!/\b1 (?:years|loads|manors|households|seasons)\b|[−-]0d/.test(aim + JSON.stringify(k.now ?? '')), `and one of a thing is said as one (${aim})`);
        last = x;
        if (k.now?.action.do === 'order' && /^(land|sue|buy:wall)/.test(k.now.id)) { words++; check(!/undefined|NaN/.test(JSON.stringify(k.now)) && /[.]$/.test(k.now.why) && /[.]$/.test(k.now.brings) && /[.]$/.test(k.now.cost), 'and what is said of it reads as sense'); }
        if (x.tick % 600 === 0) check(/of four|You are|All four/.test(wayOn(x)) && /wins[.]$/.test(wayOn(x)) && !/undefined|NaN/.test(wayOn(x)), `with nothing to do it says how the match stands (${wayOn(x)})`);
      }, 100, false);
      check(words > 0 && e.s.rivals!.over !== null && landOfEach(e.s)[0] > landOfEach(s)[0] * (difficulty === 'gentle' ? 1.2 : 1), `${seed} ${difficulty}: whoever does what the card says has gained land (${landOfEach(e.s)})`);
      const left = manorsOf(last).manors.filter(m => refusal(last, { type: 'BUY', manor: m.id }) === null);
      check(!left.length, `${seed} ${difficulty}: and nothing was kept back at the end that land could be had for (${last.silver}d, ${left.map(m => m.name)})`);
    }
  });

  section('rivals: people in browsers of their own', () => {
    for (const [seed, people, years] of (deep ? [['net2', 2, 8], ['net3', 3, 14], ['net4', 4, 8], ['net5', 4, 14]] : [['net2', 2, 8], ['net4', 4, 8]]) as [string, number, 8 | 14][]) {
      const o = newBirdOnline('Online', seed, FOLK.slice(0, people), { years, difficulty: 'hard' });
      const open = () => openingMatch(o, 'm1');
      const until = (deep ? 5 : 3) * YEAR;
      const d = new Dice(77);
      const log: SeatOrder[] = [];
      const seqs = FOLK.map(() => 0);
      // The relay: its clock, and every order stamped a little ahead of it. Each browser is somewhere behind the clock, and gets there in steps of its own.
      const all = FOLK.slice(0, people).map((_, seat) => ({ seat, s: open(), memo: {} as Memo, away: 0 }));
      let clock = 0;
      const hashes = new Map<number, string>();
      let applied = 0; let refused = 0; let checks = 0;
      const catchUp = (b: (typeof all)[number], to: number) => {
        // In batches as they come: orders not yet due are left with the rest, and handed over shuffled.
        while (b.s.tick < to) {
          const stop = Math.min(to, b.s.tick + 1 + d.of(90), (Math.floor(b.s.tick / CHECK_EVERY) + 1) * CHECK_EVERY);
          const from = b.s.tick;
          const batch = log.filter(x => x.tick >= from).sort((x, y) => (x.seq * 7 + x.tick) % 5 - (y.seq * 7 + y.tick) % 5);
          const r = advanceTo(b.s, batch, stop);
          b.s = r.state;
          if (!b.seat) { applied += r.report.applied; refused += r.report.refused; }
          check(!r.report.late, 'no order is late');
          if (b.s.tick % CHECK_EVERY === 0) { const h = stateHash(b.s); const was = hashes.get(b.s.tick); if (was) { check(was === h, `${seed}: every browser has the same match at ${b.s.tick}`); checks++; } else hashes.set(b.s.tick, h); }
          if (b.s.rivals!.over) return;
        }
      };
      let saved: { tick: number; raw: string; hash: string } | null = null;
      while (clock < until) {
        clock = Math.min(until, clock + 5 + d.of(60));
        for (const b of all) {
          if (b.away > clock) continue;
          if (b.away) {
            // Back again: the last from a save point, with its keys in whatever order the database had them; the others from the first tick.
            b.s = b.seat === people - 1 && saved ? openSavePoint(shuffle(JSON.parse(saved.raw)))! : open();
            if (b.seat === people - 1 && saved) check(b.s.tick === saved.tick && stateHash(b.s) === saved.hash && savePointHash(shuffle(JSON.parse(saved.raw))) === saved.hash, `${seed}: a save point opens as it was, and the portal knows it by its fingerprint`);
            b.away = 0;
          }
          catchUp(b, clock);
          if (b.s.rivals!.over) continue;
          if (!saved && b.s.tick > until / 3) saved = { tick: b.s.tick, raw: JSON.stringify(savePoint(b.s)), hash: stateHash(b.s) };
          for (let q = d.of(3); q > 0; q--) {
            const a = d.of(12) ? next(houseView(b.s, b.seat), d) : d.one(JUNK);
            if (a) log.push({ tick: clock + ORDER_DELAY, seat: b.seat, seq: seqs[b.seat]++, action: a === undefined ? null : JSON.parse(JSON.stringify(a)) });
          }
          if (b.seat && !b.away && d.of(40) === 0 && clock < until - 900) b.away = clock + 200 + d.of(600);
        }
        if (people === 4 && clock > until * 0.75 && !log.some(x => (x.action as { type?: string })?.type === LEAVE_TABLE)) log.push({ tick: clock + ORDER_DELAY, seat: 1, seq: seqs[1]++, action: { type: LEAVE_TABLE } });
      }
      for (const b of all) { if (b.away) { b.s = open(); b.away = 0; } catchUp(b, until); }
      const end = all.map(b => stateHash(b.s));
      check(new Set(end).size === 1 && all.every(b => isDeepStrictEqual(b.s, all[0].s)), `${seed}: ${people} browsers, one match`);
      check(advanceTo(open(), log.slice().reverse(), until).report.applied === applied && stateHash(advanceTo(open(), log, until).state) === end[0], `${seed}: and the same from the orders alone`);
      if (people === 2 || deep) {
        const other = execFileSync(process.execPath, [...process.execArgv, fileURLToPath(new URL('./rivalsreplay.ts', import.meta.url))], { encoding: 'utf8', input: JSON.stringify({ o, log, until }) }).trim();
        check(other === end[0], `${seed}: and in a program that shares nothing with these (${other}, ${end[0]})`);
      }
      whole(all[0].s, seed);
      if (people === 4) check(all[0].s.rivals!.seats[1].left && !all[0].s.rivals!.seats[1].person, `${seed}: whoever got up is gone from every browser`);
      const bytes = JSON.stringify(savePoint(all[0].s)).length;
      check(checks > 10 && applied > 40 && bytes < 512 * 1024, `${seed}: enough was done to tell by`);
      console.log(`     ${people} people, ${until / YEAR} years: ${applied} orders carried out and ${refused} refused; ${checks} fingerprints compared; a save point ${Math.round(bytes / 1024)} KB`);
    }
  });

  section('rivals: in any steps, and through a save', () => {
    const s = freeze(playMatch(match('steps', null, 8, 'hard'), 'sound', (deep ? 5 : 2.6) * YEAR));
    let a = s; let b = shuffle(migrateState(JSON.parse(JSON.stringify(packState(s))))) as GameState; let c = s;
    check(isDeepStrictEqual(b, JSON.parse(JSON.stringify(s))), 'a match packed opens as it was');
    for (let i = 0; i < 6; i++) a = processAction(a, { type: 'ADVANCE', ticks: 200 });
    for (let i = 0; i < 4; i++) b = processAction(b, { type: 'ADVANCE', ticks: 300 });
    for (let i = 0; i < 1200; i++) c = processAction(c, { type: 'ADVANCE', ticks: 1 });
    check(isDeepStrictEqual(a, b), 'reloaded with its keys in another order, it goes on the same');
    check(isDeepStrictEqual(a, c), 'and a tick at a time');
    whole(a, 'steps');
    // Alone, the match is settled on the tick the last household goes, however the clock is given.
    const starving = (): GameState => { const x = draft(s); for (const q of x.buildings) { q.homes = 0; q.adults = 0; } return x; };
    let e = starving(); let f = starving();
    for (let i = 0; i < 400 && e.status === 'active'; i++) e = processAction(e, { type: 'ADVANCE', ticks: 1 });
    f = processAction(f, { type: 'ADVANCE', ticks: 400 });
    check(e.rivals!.over?.why === 'gone' && e.status === 'ended' && e.result === 'lost' && e.rivals!.over.winner > 0, `alone, it is over when nobody is left (${e.status}, ${JSON.stringify(e.rivals!.over)})`);
    check(isDeepStrictEqual(e, f), 'on the same tick in any steps');
    check(processAction(e, { type: 'CONTINUE' }) === e && processAction(e, { type: 'ADVANCE', ticks: 10 }) === e, 'and nothing goes on after it');
  });

  section('rivals: every way it ends', () => {
    // By time, played out by people and by the computer.
    const seen: GameState[] = [];
    const s = tended(match('ends', FOLK.slice(0, 2), 8, 'fair'), Infinity, [{}, {}, {}, {}], x => { seen.push(x); if (x.tick % 1200 === 0) whole(x, `ends at ${x.tick}`); const r = ranking(x); check(r.length === 4 && r.every((q, i) => !i || r[i - 1].land >= q.land || !q.in) && !JSON.stringify(r).includes('silver') && /[.]$/.test(whatDecides(x)), 'the standing can be read at any time, and says nothing of silver'); });
    check(seen[seen.length - 1] === s && s.tick === endsAt(8) && s.rivals!.over!.why === 'time' && s.status === 'ended', `eight years end at Michaelmas (${JSON.stringify(s.rivals!.over)})`);
    const land = landOfEach(s);
    check(land[s.rivals!.over!.winner] === Math.max(...land) && ranking(s)[0].house === s.rivals!.over!.winner && /won/.test(howItEnded(s)), 'and the most land has won');
    check(processActionFor(s, 1, { type: 'POSTURE', posture: 'none' }) === s && advanceMatch(s, 100) === s && leaveTable(s, 1) === s, 'after which nothing is ordered and no time goes by');
    check([0, 1, 2, 3].every(k => houseView(s, k).rivals!.over!.winner === (k === s.rivals!.over!.winner ? 0 : s.rivals!.over!.winner === 0 ? k : s.rivals!.over!.winner)), 'every seat sees the same winner');
    // Four with no land, as many households and as much silver share it: made by hand, for it would hardly ever happen.
    const dawn = match('level', FOLK);
    const eve = (d: GameState): GameState => ({ ...d, tick: endsAt(8) - 1, holds: [], buildings: d.buildings.map(b => ({ ...b, eat: endsAt(8) + 900, fire: endsAt(8) + 900 })) });
    const level = advanceMatch({ ...eve(dawn), realm: { ...dawn.realm!, owner: dawn.realm!.owner.map(() => -1), houses: dawn.realm!.houses.map(h => ({ ...h, dale: eve(h.dale) })) } }, 1);
    check(level.rivals!.over?.winner === -1 && level.rivals!.over.shared.length === 4 && /shared between/.test(howItEnded(level)) && dales(level).every(d => d.result === 'thriving') && reportOf(level) === SHARED, `and level in everything, it is shared (${JSON.stringify(level.rivals!.over)})`);
    // More than half the valley, for a year.
    const l = manorsOf(s);
    const base = grown();
    const giant = (k: number, share: number): GameState => {
      const x: GameState = { ...draft(base), realm: draftRealm(base.realm!) };
      for (const m of l.manors.slice().sort((p, q) => q.worth - p.worth)) if (x.realm!.owner[m.id] < 0 && landOfEach(x)[k] * 100 < valleyWorth(x) * share) passTo(x, m.id, k);
      return x;
    };
    if (l) {
      const g = giant(2, 53);
      let x = advanceMatch(g, 50);
      check(x.rivals!.half?.house === 2 && houseView(x, 0).news.some(n => /more than half/.test(n.text)) && houseView(x, 2).news.some(n => /^Your house holds more/.test(n.text)), 'more than half is told to everybody');
      check(advanceMatch(x, YEAR - 50).rivals!.over === null, 'and has not won it before the year is out');
      const won = advanceMatch(x, YEAR + 50);
      check(won.rivals!.over?.why === 'half' && won.rivals!.over.winner === 2, `after a year it has (${JSON.stringify(won.rivals!.over)})`);
      const back = { ...draft(x), realm: draftRealm(x.realm!) };
      passTo(back, back.realm!.houses[1].dale.holds!.find(id => l.manors[id].seat < 0 && l.manors[id].worth > 900)!, 3);
      x = advanceMatch(back, 50);
      check(x.rivals!.half === null, 'and losing some of it, it begins again');
      check(leader({ ...g, tick: endsAt(8) - 100 }) === 2 && leader({ ...g, tick: 100 }) === -1, 'whoever is ahead is shut out of bargains in the second half, and not before');
    }
    // The last house.
    const empty = (x: GameState, k: number) => { const y: GameState = { ...draft(x), realm: draftRealm(x.realm!) }; const q = k ? (y.realm!.houses[k - 1].dale = draft(y.realm!.houses[k - 1].dale)) : y; for (const b of q.buildings) { b.homes = 0; b.adults = 0; } return y; };
    let x = base;
    for (const k of [0, 2]) x = empty(x, k);
    x = advanceMatch(x, 50);
    check(x.rivals!.over === null && x.rivals!.seats[0].failed && x.rivals!.seats[2].failed, 'two houses gone, and the other two play on without the first');
    whole(x, 'two gone');
    const estate = manorsOf(x).manors.find(m => m.seat < 0 && [0, 2].includes(x.realm!.owner[m.id]) && borders(manorsOf(x), dales(x)[1].holds!, m.id));
    const rich: GameState = { ...x, realm: { ...x.realm!, houses: x.realm!.houses.map((h, i) => (i ? h : { ...h, dale: { ...h.dale, silver: h.dale.silver + 9000, purse: { ...h.dale.purse, received: h.dale.purse.received + 9000 } } })) } };
    if (estate) check(processActionFor(rich, 1, { type: 'BUY', manor: estate.id }).realm!.owner[estate.id] === 1, 'the land of a house that is gone can be bought of the estate');
    const y = advanceMatch(advanceMatch(x, 1000), 7);
    check(y.tick === x.tick + 1007 && dales(y).every(q => q.tick === y.tick), 'the clock goes on without house 0');
    check(processActionFor(y, 0, { type: 'POSTURE', posture: 'none' }) === y && refusalFor(y, 3, { type: 'POSTURE', posture: 'none' }) === null, 'and whoever is left still orders');
    const lone = advanceMatch(empty(x, 1), 50);
    check(lone.rivals!.over?.why === 'last' && lone.rivals!.over.winner === 3, `the last house left has won (${JSON.stringify(lone.rivals!.over)})`);
  });

  section('rivals: getting up from the table', () => {
    const s = freeze(grown());
    for (const k of [0, 1, 2, 3]) {
      const t = leaveTable(s, k);
      const seat = t.rivals!.seats[k];
      check(t !== s && !seat.person && seat.left && !t.rivals!.over, `seat ${k}: gone, and the others play on`);
      check(leaveTable(t, k) === t && processActionFor(t, k, { type: 'POSTURE', posture: 'none' }) === t, `seat ${k}: he orders nothing more`);
      check([0, 1, 2, 3].filter(i => i !== k).every(i => houseView(t, i).news.some(n => n.text.includes(`${FOLK[k]} has left the table`))), `seat ${k}: everybody is told, by name`);
      whole(t, `seat ${k} left`);
      const later = advanceMatch(t, 1200);
      check(dales(later)[k].orders > dales(t)[k].orders, `seat ${k}: the computer has the house in hand`);
      whole(later, `seat ${k} left, half a year on`);
      // It cannot win, whatever it holds.
      const all: GameState = { ...draft(t), realm: draftRealm(t.realm!) };
      for (const m of manorsOf(t).manors) if (all.realm!.owner[m.id] < 0) passTo(all, m.id, k);
      all.rivals = { ...all.rivals!, seats: all.rivals!.seats.map(q => ({ ...q, memo: {} })) };
      check(ranking(all)[0].house !== k && advanceMatch(all, 50).rivals!.half === null, `seat ${k}: and it cannot win`);
    }
    const two = leaveTable(leaveTable(s, 0), 2);
    check(!two.rivals!.over && leaveTable(two, 1).rivals!.over?.why === 'table' && leaveTable(two, 1).rivals!.over!.winner === 3 && /left the table/.test(howItEnded(leaveTable(two, 1))), 'when only one is still at the table he has won');
  });

  section('rivals: what the portal keeps', () => {
    const x = matchSettings({ years: 8, difficulty: 'hard' })!;
    check(x.years === 8 && matchSettings({})!.years === 14 && matchSettings({ years: 9 }) === null && matchSettings({ difficulty: 'x' }) === null && matchSettings('x')!.difficulty === 'fair', 'settings are read, and nothing else');
    const o = freeze(newBirdOnline('A', 's', FOLK.slice(0, 3), x));
    check(isDeepStrictEqual(openingMatch(o, 'm'), openingMatch(JSON.parse(JSON.stringify(o)), 'm')) && openingMatch(o, 'm').rivals!.seats.filter(q => q.person).map(q => q.name).join() === 'Ann,Ben,Cat', 'every browser opens the same match from it');
    const say = (r: unknown, seat: number, winner: unknown) => applyBirdOnline(r, seat, { type: 'report', winner });
    const a = say(say(o, 0, 3), 1, 3);
    check((a as BirdOnline).status === 'playing' && (say(a, 2, 3) as BirdOnline).winner === 3 && (say(a, 2, 3) as BirdOnline).status === 'over', 'three who say the same settle it, and a house of the computer’s may have won');
    check((say(a, 2, 1) as BirdOnline).status === 'disputed' && (retireBirdOnline(a, 2) as BirdOnline).status === 'over', 'one who says otherwise disputes it, and one who leaves is not waited for');
    check((say(say(say(o, 0, SHARED), 1, SHARED), 2, SHARED) as BirdOnline).winner === SHARED, 'it can be shared');
    for (const j of [null, 7, {}, { type: 'report' }, { type: 'report', winner: 4 }, { type: 'report', winner: '1' }, { type: 'x' }]) check(applyBirdOnline(o, 0, j) === o, 'junk is refused by the same object');
    check(say(a, 0, 2) === a && applyBirdOnline(o, 5, { type: 'concede' }) === o, 'nobody says twice');
    // The last one at the table says himself how his match ended: his house may have been gone before the others got up.
    const last = retireBirdOnline(retireBirdOnline(o, 0), 2) as BirdOnline;
    check(last.status === 'playing' && last.winner === null && (say(last, 1, 3) as BirdOnline).winner === 3 && (say(last, 1, 1) as BirdOnline).winner === 1, 'the last at the table is not taken to have won: his own match says who did');
    check((retireBirdOnline(last, 1) as BirdOnline).status === 'over' && (retireBirdOnline(last, 1) as BirdOnline).winner === null, 'and with nobody left at it nobody has');
    // Whoever has given his word is not put out for being away, and nobody waits for him. But to leave is to lose.
    const first = say(o, 0, 0) as BirdOnline;
    const page = (winner: number, failed = -1) => { const m = openingMatch(o, 'm'); return packState({ ...m, status: 'ended', rivals: { ...m.rivals!, seats: m.rivals!.seats.map((x, i) => (i === failed ? { ...x, failed: true } : x)), over: { ...({} as NonNullable<NonNullable<GameState['rivals']>['over']>), tick: 0, winner, shared: [winner], why: 'time' } } }); };
    check(retireBirdOnline(first, 0, { why: 'closed', kept: null }) === first && applyBirdOnline(first, 0, { type: 'out' }) === first && idleBirdOnline(first).join() === '0', 'whoever has said how it ended is not put out of it for being away, and nobody waits for him');
    const fled = retireBirdOnline(first, 0, { why: 'left', kept: null }) as BirdOnline;
    check(fled.gone[0] && (say(say(fled, 1, 1), 2, 1) as BirdOnline).winner === 1, 'but to say that he has won and then to leave is a forfeit, and no dispute');
    check(retireBirdOnline(first, 0, { why: 'left', kept: page(1) }) !== first && retireBirdOnline(first, 0, { why: 'left', kept: page(0) }) === first, 'unless the last page that all agreed to says the same as he did');
    check((say(retireBirdOnline(first, 1), 2, 0) as BirdOnline).winner === 0, 'and his word counts with that of whoever is left');
    // A house that is gone: its player looks on, or not.
    const out = applyBirdOnline(o, 1, { type: 'out' }) as BirdOnline;
    check(out.status === 'playing' && !out.gone[1] && idleBirdOnline(out).join() === '1' && applyBirdOnline(out, 1, { type: 'out' }) === out, 'a house that is gone is waited for by nobody, and has not left');
    check((say(say(out, 0, 0), 2, 0) as BirdOnline).winner === 0 && (say(say(say(out, 1, 3), 0, 0), 2, 0) as BirdOnline).winner === 0, 'it is settled by those still playing, whatever an onlooker says');
    const alone1 = retireBirdOnline(retireBirdOnline(out, 0), 2) as BirdOnline;
    check(alone1.status === 'playing' && (say(alone1, 1, 3) as BirdOnline).winner === 3, 'and where the others got up, by the match the onlooker saw to its end');
    check(say(alone1, 1, 1) === alone1, 'but not for himself, whose house was gone');
    // The match went back to before his house was gone.
    check(idleBirdOnline(out, null).length === 0 && idleBirdOnline(out, page(0, 1)).join() === '1' && idleBirdOnline(first, null).join() === '0', 'a relay begun from a save point in which his house still stands waits for him');
    const risen = applyBirdOnline(out, 1, { type: 'in' }) as BirdOnline;
    check(!risen.out![1] && idleBirdOnline(risen).length === 0 && applyBirdOnline(o, 1, { type: 'in' }) === o && (say(say(risen, 0, 0), 2, 0) as BirdOnline).status === 'playing', 'and his word on the end is wanted again');
    // Somebody never says.
    const lapse = (r: unknown, ms: number, seat: number, kept: unknown = null) => lapseBirdOnline(r, ms, { seat, kept }) as BirdOnline;
    check(lapse(first, LAPSE_MS - 1, 0) === first && lapse(o, LAPSE_MS * 9, 0) === o && lapse(out, LAPSE_MS * 9, 0) === out, 'a match nobody has given a word on is left as it is, however long');
    check(lapse(first, LAPSE_MS, 1) === first && lapse(first, LAPSE_MS, 1, packState(openingMatch(o, 'm'))) === first, 'a false word does not win by a week of silence: whoever opens the table late plays on');
    check(lapse(first, LAPSE_MS, 0).status === 'unfinished' && lapse(first, LAPSE_MS, 0).winner === null && lapse(first, LAPSE_MS, 0, page(3)).status === 'unfinished', 'and whoever gave it finds the table closed, with no winner');
    check(lapse(first, LAPSE_MS, 0, page(0)).winner === 0 && lapse(first, LAPSE_MS, 1, page(0)).status === 'over', 'it is settled only by the last page itself, where all had agreed to it');
    check(awaitedBirdOnline(first).join() === '1,2' && awaitedBirdOnline(o).length === 0 && awaitedBirdOnline(out).length === 0, 'and those whose word is wanting are told so');
    // One wording for a place, wherever it is said: shared, it is the first of those that share it.
    const row = (land: number, level: boolean) => ({ land, households: 9, level }) as Rank;
    const [tie, two] = [[row(9, false), row(8, false), row(7, true), row(7, true)], [row(9, true), row(9, true), row(7, true), row(7, true)]];
    check(tie.map((_, i) => placed(tie, i)).join() === '1st,2nd,Equal 3rd,Equal 3rd' && two.map((_, i) => placed(two, i)).join() === 'Equal 1st,Equal 1st,Equal 3rd,Equal 3rd', 'two who are level are both in the place they share');
    // The fingerprint is of the whole number.
    const s0 = openingMatch(o, 'm');
    for (const more of [2 ** 32, -(2 ** 32), 2 ** 40]) check(stateHash({ ...s0, silver: s0.silver + more }) !== stateHash(s0), 'a purse with so much more in it has another fingerprint');
    check(reportOf(openingMatch(o, 'm')) === null && savePointHash({ nonsense: 1 }) === null && savePointHash(null) === null && savePointHash(PRESETS) === null, 'nothing is reported of a match that is still played, and what is not a match has no fingerprint');
  });

}
