/**
 * The family and the years between (src/sim/family.ts, between.ts), inside `npm run drive:bird`. What it holds: every trait does what its sentence says
 * and nothing where there is no family; nobody is without an heir untold; every gap, from every kind of dale, leaves books that balance, nobody
 * stranded and a dale that plays on; the reasons in the chronicle add up to the change they explain; and each policy tells in what it favours.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { snapshot } from '../src/sim/account';
import { POLICIES, RATES, goBy, moveClock } from '../src/sim/between';
import { CHAPTERS, landOpen, newSaga } from '../src/sim/chapters';
import { copyFamily, COUSIN_COSTS, MARRIES, OF_AGE, SCHOOLS, SCHOOL_FROM, SCHOOL_TO, STORY, TRAITS, WARD_TAKES, familyYear, headGives, headOf, heirOf, matchOf, newFamily, schoolRefusal, traitOf } from '../src/sim/family';
import { homesIn } from '../src/sim/growth';
import { michaelmasDues, priceOf, reasons, rentOf } from '../src/sim/manor';
import { processAction, refusal, toolsFor } from '../src/sim/orders';
import { packState } from '../src/sim/pack';
import { manorsOf } from '../src/sim/land';
import { dales, dowryOf, draftRealm, michaelmas, oddsOf } from '../src/sim/realm';
import { PRESETS, SEASON, TOOLS, YEAR } from '../src/sim/rules';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import { draft, foodInStore, run } from '../src/sim/tick';
import { strengthOf } from '../src/sim/warfare';
import { mostMen } from '../src/sim/war';
import type { Chronicle, GameAction, GameState, Policy, School } from '../src/sim/types';
import { STEADY, playBot } from './bot';
import { playRealm } from './realm';
import { playChapter, sagaOf } from './saga-play';
import { slowness } from './yard';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;
const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const fresh = (seed: string, setup: unknown) => createInitialState('id', 'Dale', { seed, setup, createdAt: 1 });
const FOUR = PRESETS.houses.setup;
const WAYS = Object.keys(POLICIES) as Policy[];
/** A sum of money as the game writes it, in pence. */
const pence = (t: string): number => [...t.matchAll(/£(\d+)|(\d+)s\b|(\d+)d\b/g)].reduce((n, m) => n + Number(m[1] ?? 0) * 240 + Number(m[2] ?? 0) * 12 + Number(m[3] ?? 0), 0);
/** What the reasons of a figure add up to, read out of its sentences. */
export const adding = (f: Chronicle['figures'][number]): number => [...f.why.matchAll(/(Up|Down) (.+?) by /g)].reduce((n, m) => n + (m[1] === 'Up' ? 1 : -1) * (f.pence ? pence(m[2]) : Number(m[2])), 0);
/** So many years over a valley of free play, as `passYears` takes a chapter's. */
const gone = (s: GameState, policy: Policy, years: number): GameState => {
  const d = draft(s);
  d.saga = newSaga();
  goBy(d, policy, years);
  for (const x of dales(d)) { x.accounts = []; x.idle = []; x.since = snapshot(x); }
  delete d.year;
  return d;
};
const strip = (x: GameState) => ({
  walkers: x.walkers.length, book: x.book, silver: x.silver, rng: x.rng, trees: x.trees,
  b: x.buildings.map(q => [q.id, q.staff, q.stock, q.homes, q.adults, q.health, q.sown, q.reaped]), r: x.roads.map(q => [q.id, q.c?.i, q.c?.load]),
});

export function driveFamily(section: Section, check: Check, invariants: (s: GameState, at: string) => void, shuffle: (o: unknown) => unknown, deep: boolean): void {
  section('the family: what a head is like, and what it does', () => {
    check(TRAITS.length === 12 && new Set(TRAITS.map(t => t.id)).size === 12 && TRAITS.every(t => t.by !== 0 && /\.$/.test(t.does) && !/—/.test(t.does)), 'twelve traits, each with its effect and its sentence');
    const base = playRealm(fresh('fam', FOUR), 2 * YEAR, {});
    const as = (traits: string[], school: School | null = null, ward = false): GameState => {
      const s = structuredClone(base);
      const h = headOf(s)!;
      h.traits = traits; h.school = school;
      if (ward) s.family!.ward = { until: 1400, paid: 0 };
      return s;
    };
    const none = as([]);
    const without = { ...none, family: null };
    const cot = base.buildings.findIndex(b => b.adults > 0);
    const suit = { manor: 5, by: 0, against: 1, counsel: false };
    const men = { bill: 100, bow: 0, horse: 0 };
    const mike = (s: GameState) => { const d = draft(s); d.realm = draftRealm(d.realm!); d.realm.houses.forEach(h => { h.favour = 50; h.deeds = []; }); d.realm.standing = 40; d.tick = 2 * SEASON; michaelmas(d); return [d.realm.standing, d.realm.houses[0].favour]; };
    const read: Record<string, (s: GameState) => number> = {
      tools: s => toolsFor(s, 'mill'), heart: s => reasons(s, s.buildings[cot]).reduce((n, r) => n + r.by, 0), law: s => oddsOf(s, suit), trade: s => priceOf(s, 'cloth').give,
      arms: s => strengthOf(s, 0, men, s.buildings[0].node), favour: s => mike(s)[1], standing: s => mike(s)[0], rents: s => rentOf(s),
    };
    for (const [what, f] of Object.entries(read)) check(f(none) === f(without), `without a family, ${what} is what it was`);
    for (const t of TRAITS) {
      const s = as([t.id]);
      check(headGives(s, t.what) === t.by && headGives(as([t.id], null, true), t.what) === 0, `${t.name}: tells in a head of age, and not in a ward`);
      if (!read[t.what]) continue;
      const now = read[t.what](s);
      const was = read[t.what](none);
      const said = /tenth/.test(t.does) ? 10 : Number(/\d+/.exec(t.does)![0]);
      const right = t.what === 'tools' || t.what === 'rents' || t.what === 'trade' ? now === Math.floor((was * (100 + t.by)) / 100) : t.what === 'arms' ? now > was && now / was <= 1.08 && now / was > 1.05 : now - was === t.by;
      check(right && said === Math.abs(t.by), `${t.name}: ${t.does} (${was} to ${now})`);
    }
    check(toolsFor(as(['careful']), 'mill') === Math.floor((TOOLS.mill! * 85) / 100) && priceOf(as(['shrewd']), 'cloth').ask === priceOf(none, 'cloth').ask, 'a mill is dearer to the careless, and the packmen ask everybody alike');
    for (const k of Object.keys(SCHOOLS) as School[]) check(headGives(as([], k), SCHOOLS[k].what) === SCHOOLS[k].by, `schooled in ${k}, he is the better at it`);
    // A builder's houses are done sooner.
    const site = (s: GameState) => { let n = 0; playBot({ ...fresh('bld', { mode: 'plain', manor: true, family: true, size: 'hamlet' }), family: s.family }, 1500, STEADY, t => { n += t.buildings.filter(b => b.up).length; }); return n; };
    check(site(as(['builder'])) > site(none), 'a builder’s houses go up faster');
    // An overlord's share, out of one strongbox and into another.
    const owing = (ward: boolean) => { const s = as([], null, ward); for (const b of s.buildings) if (b.adults) { b.tenure = 'customary'; b.since = -YEAR; } s.silver += 5000; s.purse.sales += 5000; const was = json(s.realm); const d = draft(s); michaelmasDues(d); check(isDeepStrictEqual(json(s.realm), was), 'and the state before is left alone'); return d; };
    const free = owing(false); const warded = owing(true);
    const cut = free.silver - warded.silver;
    check(cut === Math.floor((free.purse.rents - base.purse.rents) / WARD_TAKES) && cut > 0 && warded.realm!.houses[1].dale.silver - free.realm!.houses[1].dale.silver === cut, `a ward’s overlord at Millom has his quarter of the rents (${cut})`);
  });

  section('the family: a hundred years of it, by the dice', () => {
    const base = fresh('fam', FOUR);
    let heads = 0; let cousins = 0; let wards = 0; let ages = 0; let most = 0; let early = 0;
    const n = deep ? 400 : 60;
    for (let i = 0; i < n; i++) {
      const s = draft(base);
      s.family = newFamily(i * 7919 + 3, s.setup);
      s.silver = 90000;
      let bare = 0;
      for (let y = 1; y < 120; y++) {
        s.tick = y * YEAR;
        s.news = [];
        s.realm = draftRealm(s.realm!);
        const was = s.family!.head;
        const standing = s.realm.standing;
        const had = heirOf(s);
        const before = copyFamily(s.family!);
        familyYear(s);
        const f = s.family!;
        // Births come before deaths at Lady Day: a son born that morning is before his sister, though she was heir the night before.
        const by = heirOf({ ...s, family: { ...before, people: [...before.people, ...f.people.filter(p => p.born === 1345 + y && !before.people.some(q => q.id === p.id)).map(p => ({ ...p, died: 0 }))] } });
        const h = headOf(s)!;
        const at = `family ${i}, ${1345 + y}`;
        check(h && !h.died && f.heads[f.heads.length - 1].id === f.head && f.heads[f.heads.length - 1].to === 0, `${at}: somebody is head, and living`);
        check(f.health >= 0 && f.health <= 100 && new Set(f.people.map(p => p.id)).size === f.people.length && f.people.every(p => p.id < f.next && (!p.died || p.died >= p.born)), `${at}: health and people are whole`);
        check((heirOf(s) === null) === (f.bare > 0), `${at}: it is told when there is no heir, and only then`);
        check(!f.ward || (1345 + y - h.born < OF_AGE && f.ward.until === h.born + OF_AGE), `${at}: a ward is under age`);
        if (f.head !== was) {
          heads++;
          const old = f.people.find(p => p.id === was)!;
          ages += old.died - old.born;
          if (y < 12) early++;
          if (f.ward) wards++;
          if (s.news.some(q => /house passes to a cousin/.test(q.text))) { cousins++; check(bare > 0 && 1345 + y - bare >= 1, `${at}: a cousin comes only when it was told a year before`); check(s.realm!.standing === Math.max(0, standing - COUSIN_COSTS), `${at}: and standing is lost`); }
          else check(h.id === by?.id || f.people.find(p => p.id === by?.id)?.died || !f.people.some(p => p.id === by?.id), `${at}: whoever was heir succeeds, or a brother born that same Lady Day (${had?.name}, ${by?.name}, ${h.name})`);
        } else check(s.realm!.standing === standing, `${at}: nothing is lost in a quiet year`);
        check(s.news.every(q => /[.]$/.test(q.text) && !/undefined|NaN|null/.test(q.text)), `${at}: the news makes sense`);
        bare = f.bare;
        most = Math.max(most, f.people.length);
      }
    }
    console.log(`     ${n} families, 119 years: ${(heads / n).toFixed(1)} heads die each, at ${(ages / heads).toFixed(0)}; ${(cousins / n).toFixed(2)} cousins, ${(wards / n).toFixed(2)} wards; ${early} deaths in the first twelve years; at most ${most} people kept`);
    check(ages / heads > 50 && ages / heads < 72 && most < 40, 'they live as long as people do, and the dead are forgotten');
    check(cousins / n < 1.2 && wards / n > 0.1, 'most heads have heirs, and some heirs are children');
  });

  section('the family: orders, and somebody to marry', () => {
    const base = structuredClone(playRealm(fresh('fam', FOUR), 2 * YEAR, {}));
    base.tier = 1; base.silver += 9000; base.purse.sales += 9000; base.buildings[0].stock.ale += 40; base.book.ale.open += 40; base.since.book.ale.open += 40;
    base.realm!.houses.forEach(h => { h.favour = 80; h.wed = 0; });
    const f = base.family!;
    const hugh = f.next++;
    f.people.push({ id: hugh, name: 'Hugh', sex: 'm', born: 1333, died: 0, of: 1, wed: null, traits: ['proud', 'hardy'], school: null });
    const same = (s: GameState, a: GameAction, re: RegExp, what: string) => { check(processAction(s, a) === s && re.test(refusal(s, a) ?? ''), `refused: ${what} (${refusal(s, a)})`); };
    same(base, { type: 'SCHOOL', person: hugh, school: 'magic' as School }, /no such/, 'a school there is not');
    same(base, { type: 'SCHOOL', person: 1, school: 'law' }, /head/, 'the head at school');
    same(base, { type: 'SCHOOL', person: 999, school: 'law' }, /nobody/, 'nobody at school');
    same({ ...base, silver: 5 }, { type: 'SCHOOL', person: hugh, school: 'law' }, /strongbox/, 'no silver, no school');
    same({ ...base, family: null }, { type: 'SCHOOL', person: hugh, school: 'law' }, /no family/, 'no family, no school');
    const taught = processAction(base, { type: 'SCHOOL', person: hugh, school: 'law' });
    check(taught.silver === base.silver - SCHOOLS.law.cost && taught.family!.people.find(p => p.id === hugh)!.school === 'law' && base.family!.people.find(p => p.id === hugh)!.school === null, 'schooled, and paid for');
    invariants(taught, 'schooled');
    same(taught, { type: 'SCHOOL', person: hugh, school: 'land' }, /already/, 'twice at school');
    const at = (year: number) => ({ ...base, tick: (year - 1345) * YEAR });
    check(/too young/.test(schoolRefusal(at(1344), hugh, 'law') ?? '') && schoolRefusal(at(1345), hugh, 'law') === null && schoolRefusal(at(1353), hugh, 'law') === null && /too old/.test(schoolRefusal(at(1354), hugh, 'law') ?? ''), 'between twelve and twenty');
    const who = matchOf(base)!;
    check(who, 'there is somebody to marry');
    const dowry = dowryOf(base, 1);
    const wed = processAction(base, { type: 'MARRY', house: 1 });
    check(wed !== base && wed.family!.people.find(p => p.id === who.id)!.wed!.to.endsWith('Pennington') && wed.realm!.houses[0].wed === base.tick && (dowry < 0 || wed.realm!.owner[dowry] === 0), `he is married to a Pennington (${refusal(base, { type: 'MARRY', house: 1 })})`);
    check(wed.news.some(q => q.text.startsWith(`${who.name} is married to `)), 'and it is told as his wedding');
    invariants(wed, 'wedding');
    same(wed, { type: 'MARRY', house: 2 }, /fifteen years/, 'another great match so soon');
    const single = structuredClone(base); for (const p of single.family!.people) p.wed = { at: 0, to: 'somebody' };
    same(single, { type: 'MARRY', house: 1 }, new RegExp(`${MARRIES} and single`), 'nobody to marry');
    const old = { ...base, family: null };
    check(refusal(old, { type: 'MARRY', house: 1 }) === null && processAction(old, { type: 'MARRY', house: 1 }).news.some(q => q.text.startsWith('You are joined with ')), 'without a family it is the house that is married, as it was');
  });

  section('the family: a death and a ward, in any steps', () => {
    // A head dies on Lady Day and a child follows him: the fee goes to Millom, and at Michaelmas his share of the rents.
    const base = structuredClone(playRealm(fresh('fam', FOUR), 3 * YEAR - 100, {}));
    const f = base.family!;
    f.health = 1;
    headOf(base)!.born = 1272;
    f.people.push({ id: f.next++, name: 'Hugh', sex: 'm', born: 1340, died: 0, of: 1, wed: null, traits: ['proud', 'hardy'], school: null });
    base.silver += 2000; base.purse.sales += 2000;
    for (const b of base.buildings) if (b.adults) { b.tenure = 'customary'; b.since = -YEAR; }
    const on = (n: number, to: number) => { let s = base; while (s.tick < to) s = processAction(s, { type: 'ADVANCE', ticks: Math.min(n, to - s.tick) }); return s; };
    const a = on(37, 3 * YEAR + 2 * SEASON + 60);
    invariants(a, 'a ward');
    check(a.family!.ward?.until === 1361 && a.family!.ward.paid > 0 && headOf(a)!.name === 'Hugh' && a.realm!.houses[1].dale.purse.received - base.realm!.houses[1].dale.purse.received > a.family!.ward.paid, `Hugh is a ward of Millom, who has had his fee and his share (${JSON.stringify(a.family!.ward)}, ${headOf(a)!.name}, ${a.realm!.houses[1].dale.purse.received - base.realm!.houses[1].dale.purse.received})`);
    check(isDeepStrictEqual(a, on(1, a.tick)) && isDeepStrictEqual(json(a), json(on(600, a.tick))), 'and it is the same in any steps');
  });

  section('the family: the story, by its dates', () => {
    check(STORY.every((k, i) => k.of <= i && k.died > k.born && k.traits.every(t => traitOf(t)) && k.traits[0] !== k.traits[1] && (!k.of || k.born > STORY[k.of - 1].born + 15)), 'the table is whole');
    for (const made of [false, true]) {
      const s = draft(sagaOf('story'));
      s.realm = draftRealm(s.realm!);
      s.silver = 90000;
      const says: string[] = [];
      for (let y = 1; y < 142; y++) {
        s.tick = y * YEAR; s.news = [];
        if (made && y === 112) { const p = matchOf(s)!; check(p?.name === 'Thomas', `it is Thomas who is to marry in 1457 (${p?.name})`); p.wed = { at: s.tick, to: 'Anne Hudleston' }; s.realm!.houses[1].wed = s.tick; }
        familyYear(s);
        for (const q of s.news) { says.push(`${1345 + y} ${q.text}`); check(/[.]$/.test(q.text) && !/undefined|NaN|null/.test(q.text), `the story makes sense: ${q.text}`); }
        check(!s.news.some(q => /house passes to a cousin/.test(q.text)), 'the line does not fail in the story');
        for (const c of CHAPTERS.slice(0, 8)) if (1345 + y === c.from + 1) check(headOf(s)!.name === (c.no === 4 || c.no > 5 ? 'Thomas' : 'Nicholas'), `chapter ${c.no}: ${headOf(s)!.name} is head`);
      }
      check(says.some(t => /You made no match/.test(t)) !== made && s.family!.people.find(p => p.id === 6)!.wed!.to === 'Anne Hudleston' && s.realm!.houses[1].wed > 0, 'Thomas marries Anne Hudleston, by your order or by his kin');
      check(s.family!.heads.map(h => h.id).join() === '1,2,3,6' && heirOf(s)!.name === 'William', `the heads are who they were (${s.family!.heads.map(h => h.id)})`);
      if (process.env.STORY && made) says.forEach(t => console.log(`     ${t}`));
    }
  });

  section('the family: the story has weight', () => {
    // Three heads die while somebody is playing, and each is told.
    for (const [year, no, was, now] of [[1393, 3, 1, 2], [1421, 4, 2, 3], [1457, 5, 3, 6]] as const) {
      const c = CHAPTERS[no - 1];
      check(year > c.from && year < c.to && STORY[was - 1].died === year, `a head dies in ${c.title}`);
      const s = draft(sagaOf('weight'));
      s.realm = draftRealm(s.realm!); s.silver = 90000;
      for (let y = 1; y <= year - 1345; y++) { s.tick = y * YEAR; s.news = []; familyYear(s); }
      const h = s.family!.heads;
      check(headOf(s)!.id === now && h[h.length - 1].from === year && h[h.length - 2].id === was && h[h.length - 2].to === year && h[h.length - 2].end.length > 3 && !h[h.length - 1].cost, `${year}: ${headOf(s)!.name} is head, and it is known who was`);
      check(s.news.some(n => /is dead/.test(n.text)) && s.news.some(n => /is head of the house/.test(n.text)), `${year}: it is told (${s.news.map(n => n.text).join(' ')})`);
    }
    // Thomas can be schooled in the second chapter, and William in the seventh.
    for (const [id, no] of [[2, 2], [7, 7]] as const) check(STORY[id - 1].born + SCHOOL_FROM < CHAPTERS[no - 1].to && STORY[id - 1].born + SCHOOL_TO > CHAPTERS[no - 1].from, `${STORY[id - 1].name} is of an age for school in chapter ${no}`);
    const s = draft(sagaOf('weight')); s.realm = draftRealm(s.realm!); s.silver = 90000; s.purse.sales += 90000 - s.silver;
    let bare = 0;
    for (let y = 1; y <= 20; y++) { s.tick = y * YEAR; s.news = []; familyYear(s); if (s.news.some(n => /There is no heir/.test(n.text))) bare++; }
    check(bare === 0 && heirOf(s)!.name === 'Thomas', 'nobody is told there is no heir while he is still to be born');
    // An heir gives half of what he learned from the day he is home, and all of it when he is head.
    for (const [school, what, whole] of [['law', 'law', 10], ['land', 'rents', 10], ['arms', 'arms', 6]] as const) {
      const none = headGives(s, what);
      const t = processAction({ ...s, status: 'active' }, { type: 'SCHOOL', person: heirOf(s)!.id, school });
      check(t !== s && headGives(t, what) === none, `${school}: nothing while he is away`);
      check(headGives({ ...t, tick: t.tick + YEAR }, what) === none + whole / 2 && SCHOOLS[school].waits.includes(`${whole / 2} in 100`) && SCHOOLS[school].does.includes(`${whole} in 100`), `${school}: half of it when he is home, and both figures said`);
      const u = draft(t); u.family!.head = heirOf(t)!.id;
      const own = u.family!.people.find(p => p.id === u.family!.head)!.traits.reduce((n, id) => n + (traitOf(id)!.what === what ? traitOf(id)!.by : 0), 0);
      check(headGives(u, what) === own + whole, `${school}: and all of it as head`);
    }
    // Past the end of the table the dice have it.
    const z = draft(s);
    for (let y = 21; y <= 260; y++) { z.tick = y * YEAR; z.news = []; familyYear(z); check(headOf(z) && !headOf(z)!.died, `${1345 + y}: somebody is head`); }
    check(z.family!.head > STORY.length && z.family!.heads.length > 6, `the family goes on past its history (${z.family!.heads.length} heads)`);
    // A careful head's saving counts in the gaps as it does in play.
    const [a, b] = [['careful', 'devout'], ['devout', 'openhanded']].map(traits => { const d = structuredClone(sagaOf('weight')); d.family!.people[0].traits = traits; return toolsFor(d, 'mill'); });
    check(a < b, `and his gear costs him less (${a} against ${b})`);
  });

  section('the years between: the clock moved on', () => {
    // A dale moved ten years on goes on with what it had in hand just as it would have done: only dates have passed.
    for (const [name, s, by] of [
      ['a dale', playRealm(fresh('mv', { ...FOUR, conflict: false, weather: false }), 3 * YEAR + 700, {}), 10 * YEAR], ['a hamlet', playBot(fresh('mv2', { mode: 'plain', manor: true, size: 'hamlet' }), 2 * YEAR + 30), 7 * YEAR],
    ] as [string, GameState, number][]) {
      const later = draft(s);
      moveClock(later, by);
      later.tick += by;
      // These are dates, which moveClock leaves: moved here so that nothing else differs.
      later.saplings = later.saplings.map(p => [p[0], p[1] + by]);
      for (const b of later.buildings) b.since += by;
      check(isDeepStrictEqual(strip(run(s, 500)), strip(run(later, 500))), `${name}: work in hand goes on where it stood`);
    }
  });

  /** Everything a gap must leave right. */
  function hold(was: GameState, s: GameState, policy: Policy, years: number, at: string): void {
    invariants(s, at);
    const c = s.saga!.tale!;
    check(s.tick === was.tick + years * YEAR && s.status === 'active' && s.tick % YEAR === 0, `${at}: Lady Day, so many years on`);
    check(c.to - c.from === years && c.policy === policy && c.lines.every(l => l.year >= c.from && l.year <= c.to && /[.]$/.test(l.text) && !/undefined|NaN|null|—/.test(l.text)), `${at}: the chronicle makes sense`);
    const f = (n: string) => c.figures.find(x => x.name === n);
    for (const x of c.figures) check(x.now - x.was === adding(x) && /[.]$/.test(x.why) && Number.isInteger(x.was) && Number.isInteger(x.now), `${at}: the reasons for ${x.name} add up (${x.was} to ${x.now}: ${x.why})`);
    check(f('Households')!.was === homesIn(was) && f('Households')!.now === homesIn(s) && (!s.setup.manor || (f('Silver')!.was === was.silver && f('Silver')!.now === s.silver)), `${at}: and they are the dale’s own`);
    check((f('Food in store')?.now ?? 0) === foodInStore(s) && f('Buildings')!.now === s.buildings.length, `${at}: food and buildings are what there is`);
    if (s.realm) for (const [k, h] of s.realm.houses.entries()) if (!h.failed) check(c.figures.some(x => /^Households of/.test(x.name) && x.now === homesIn(h.dale) && x.was === homesIn(was.realm!.houses[k].dale)), `${at}: the neighbours’ too`);
    for (const [i, d] of dales(s).entries()) {
      if (i && s.realm!.houses[i - 1].failed) continue;
      check(!d.walkers.length && d.roads.every(r => !r.c) && d.flags.every(x => !x.goods.length) && d.buildings.every(b => !b.out.length && !b.staff && !b.mason && b.due < 0), `${at}: house ${i} has nobody and nothing on the road`);
      check(d.buildings.every(b => b.kind !== 'farm' || (!b.sown && !b.reaped)) && d.accounts.length === 0 && d.since.tick === d.tick && d.since.silver === d.silver && d.idle.length === 0, `${at}: house ${i} opens with bare fields and fresh books`);
      check(homesIn(d) >= RATES.fewest && d.buildings.filter(b => b.homes).every(b => b.eat < d.tick + 2 * YEAR && b.fire > d.tick && b.fire <= d.tick + YEAR + 300), `${at}: house ${i} has people, who will next be hungry and cold in the time to come (${homesIn(d)})`);
      check(!d.guard || (!d.guard.shut && !d.guard.pent && !d.guard.from.length && !d.guard.awayFrom.length && d.guard.post === -1 && !d.guard.served), `${at}: house ${i} has its men at home`);
    }
    check(!s.war || (!s.war.bands.length && !s.war.fights.length && !s.war.sieges.length && s.war.feuds.every(x => !x.judged)), `${at}: no band, fight or siege is left`);
    check(!s.realm || (!s.realm.suits.length && s.realm.walling.every(w => w.until > s.tick) && s.realm.leases.every(l => l.until > s.tick - YEAR)), `${at}: no suit or wall is left hanging`);
  }
  /** Land not open yet when the chapter closed is nobody's new ground when the next begins, and nothing new stands on it. */
  const shut = (was: GameState, s: GameState, at: string) => {
    const l = manorsOf(s);
    if (was.realm) for (const x of l.manors) if (!landOpen(was, x.id) && was.realm.owner[x.id] < 0) check(s.realm!.owner[x.id] === was.realm.owner[x.id] && !dales(s).some(d => d.buildings.some(b => l.of[b.node] === x.id)), `${at}: ${x.name} is not to be had before its time`);
  };
  /** A year played on. In a deep run at every look; otherwise at each quarter day. */
  const plays = (s: GameState, at: string, least = 80) => {
    const was = dales(s).map(homesIn);
    const t = playRealm({ ...s, saga: null }, s.tick + YEAR, {}, x => { if (deep || x.tick % SEASON === 0) invariants(x, `${at}, played on`); });
    check(t.status === 'active' && t.accounts.length === 1 && (s.tick % YEAR > 0 || !t.accounts[0].whole) && t.accounts[0].opened === s.silver, `${at}: a year is played after it, and accounted for`);
    // One that has lost a manor at law has lost its people with it.
    dales(t).forEach((d, i) => check(d.holds!.length < dales(s)[i].holds!.length || homesIn(d) * 100 >= was[i] * (i ? 80 : least), `${at}: house ${i} does not fall apart in the year after (${was[i]} to ${homesIn(d)})`));
    return t;
  };
  /** Dales of the sizes the chapters meet, each made once. */
  const sized = new Map<number, GameState>();
  const dale = (n: number): GameState => {
    let s = sized.get(n);
    if (!s) {
      if (n < 20) s = playRealm(fresh('gap', FOUR), YEAR, {});
      else { s = dale(n === 150 ? 80 : n === 80 ? 30 : 6); while (homesIn(s) < n) { const was = homesIn(s); s = plays(gone(s, 'plant', 12), `growing to ${n}`); if (homesIn(s) <= was) break; } s = { ...s, saga: null }; }
      sized.set(n, s);
    }
    return s;
  };

  section('the years between: every size, thriving and starving', () => {
    let slow = 0;
    const tell: string[] = [];
    for (const n of deep ? [6, 30, 80, 150] : [6, 30]) for (const starving of deep || n > 6 ? [false, true] : [false]) {
      const s = structuredClone(dale(n));
      if (starving) {
        for (const b of s.buildings) { for (const g of ['bread', 'fish', 'dairy', 'meat', 'meal', 'oats'] as const) { s.book[g].used += b.stock[g]; b.stock[g] = 0; } if (b.adults) { b.health = 20; b.hungry = 2; b.heart = 20; } }
        s.purse.gifts += s.silver; s.silver = 0;
      }
      for (const policy of WAYS) for (const years of policy === 'plant' ? [1, 11, 29] : [16]) {
        const frozen = json(s);
        const at = performance.now();
        const t = gone(s, policy, years);
        slow = Math.max(slow, performance.now() - at);
        const name = `${n} households${starving ? ' starving' : ''}, ${policy}, ${years} years`;
        check(isDeepStrictEqual(json(s), frozen), `${name}: the closing state is left alone`);
        hold(s, t, policy, years, name);
        if (deep || policy === 'save' || years === 1) { const again = gone(shuffle(json(s)) as GameState, policy, years); check(isDeepStrictEqual(json(again), json(t)), `${name}: the same again, whatever order its keys are in`); }
        if (deep || policy === 'save' || years === 1) plays(t, name, starving && years === 1 ? 45 : 80); // one year mends no famine
        tell.push(`${homesIn(s)}${starving ? '*' : ''}>${homesIn(t)}`);
        const back = migrateState(json(packState(t)));
        check(isCurrentShape({ ...back, saga: null }) && isDeepStrictEqual(back, json(t)), `${name}: it is saved and opened`);
      }
    }
    console.log(`     ${tell.join(' ')}; the longest gap took ${slow.toFixed(0)} ms`);
    check(slow < 4000 * slowness(), `a gap of four houses takes under two seconds, twice over for a busy machine (${slow.toFixed(0)} ms)`);
  });

  section('the years between: a siege, a fire, a suit, a lease', () => {
    for (const f of deep ? ['war_siege', 'war_fight', 'war_burn', 'war_raid', 'war_alarm'] : ['war_siege', 'war_burn']) {
      const s = structuredClone(migrateState(JSON.parse(gunzipSync(readFileSync(path.join(__dirname, 'look', `${f}.json.gz`))).toString())));
      const r = s.realm!;
      const theirs = r.owner.findIndex(o => o > 0);
      if (!r.suits.length) r.suits.push({ manor: theirs, by: 0, against: r.owner[theirs], counsel: false, heard: 1 });
      const spare = s.holds!.find(id => id !== s.holds![0] && !r.suits.some(q => q.manor === id));
      if (spare !== undefined && !r.leases.length) r.leases.push({ manor: spare, of: 1, rent: 60, until: s.tick + 3 * YEAR });
      const at = `${f} (${s.war!.bands.length} bands, ${s.war!.sieges.length} sieges, ${s.buildings.filter(b => !b.up && b.homes).length} burnt out)`;
      // goBy goes from the day it is, whatever is going on.
      for (const policy of deep ? WAYS : ['arm' as const]) {
        const t = gone(s, policy, 11);
        invariants(t, at);
        for (const x of t.saga!.tale!.figures) check(x.now - x.was === adding(x), `${at}: the reasons for ${x.name} add up (${x.was} to ${x.now}: ${x.why})`);
        check(!t.war!.bands.length && !t.war!.sieges.length && !t.war!.fights.length && !t.realm!.suits.length && dales(t).every(d => !d.guard!.from.length && !d.guard!.awayFrom.length && !d.guard!.pent && !d.guard!.shut && d.buildings.every(b => b.up || !b.homes)), `${at}: everybody is home and under a roof`);
        check(dales(t).every((d, i) => (i && t.realm!.houses[i - 1].failed) || d.buildings.every(b => b.kind === 'cottage' || b.eat === 0)), `${at}: no tower thinks itself besieged`);
        plays(t, at);
      }
    }
  });

  section('the years between: each policy in what it favours', () => {
    for (const n of deep ? [30, 80, 150] : [30]) for (const years of deep ? [11, 16, 29] : [16]) {
      const by = Object.fromEntries(WAYS.map(p => [p, { homes: 0, silver: 0, kit: 0 }])) as Record<Policy, { homes: number; silver: number; kit: number }>;
      for (let k = 0; k < (deep ? 12 : 6); k++) for (const p of WAYS) {
        const s = structuredClone(dale(n));
        s.rng += k * 977;
        const more = Math.max(0, 1200 + n * 12 - s.silver); s.silver += more; s.purse.sales += more;
        // An armoury and bowmen such as a dale of its size would have by then.
        const arms = Math.ceil(n / 12) - s.buildings[0].stock.arms;
        if (arms > 0) { s.buildings[0].stock.arms += arms; s.book.arms.in += arms; }
        s.guard!.practice = 30;
        const t = gone(s, p, years);
        by[p].homes += homesIn(t); by[p].silver += t.silver; by[p].kit += strengthOf(t, 0, mostMen(t), t.buildings[0].node);
      }
      const r = (a: Policy, b: Policy, f: 'homes' | 'silver' | 'kit') => Math.round((by[a][f] * 100) / Math.max(1, by[b][f]));
      const each = (p: Policy) => { by[p].kit = Math.round((by[p].kit * 100) / by[p].homes); };
      WAYS.forEach(each);
      const said = [r('plant', 'save', 'homes'), r('plant', 'arm', 'homes'), r('save', 'plant', 'silver'), r('save', 'arm', 'silver'), r('arm', 'plant', 'kit'), r('arm', 'save', 'kit')];
      console.log(`     ${n} households, ${years} years: households plant/save ${said[0]}, plant/arm ${said[1]}; silver save/plant ${said[2]}, save/arm ${said[3]}; strength in the field for each household arm/plant ${said[4]}, arm/save ${said[5]} (in a hundred)`);
      // Arms are counted in whole loads, so a small armoury tells by more.
      // Over a generation what a dale can feed tells more than what its lord put first.
      check(said.every((x, i) => x >= (years > 20 ? 102 : 105) && x <= (i < 4 ? 130 : 150)), `${n} households, ${years} years: a policy tells by a tenth to a quarter, near enough (${said})`);
    }
  });

  section('the years between: from the first chapter to the second', () => {
    for (const d of deep ? ['gentle', 'fair', 'hard'] : ['gentle']) {
      const closed = playChapter(sagaOf('turn', d));
      if (closed.result === 'lost') continue;
      check(processAction(closed, { type: 'ADVANCE', ticks: 10 }) === closed && refusal(closed, { type: 'TURN', policy: 'x' as Policy }) !== null, 'a closed chapter waits to be turned');
      for (const p of WAYS) {
        const t = processAction(closed, { type: 'TURN', policy: p });
        check(t !== closed && t.saga!.chapter === 2 && t.tick === (CHAPTERS[1].from - 1345) * YEAR && t.orders === closed.orders + 1, `${d}, ${p}: the second chapter opens on its day`);
        hold(closed, t, p, CHAPTERS[1].from - CHAPTERS[0].to, `${d}, ${p}, the first gap`);
        shut(closed, t, `${d}, ${p}, the first gap`);
        check(isDeepStrictEqual(json(processAction(closed, { type: 'TURN', policy: p })), json(t)), `${d}, ${p}: and always the same`);
      }
      const t = processAction(closed, { type: 'TURN', policy: 'plant' });
      const one = processAction(processAction(t, { type: 'ADVANCE', ticks: 7 }), { type: 'ADVANCE', ticks: 93 });
      check(isDeepStrictEqual(json(one), json(processAction(t, { type: 'ADVANCE', ticks: 100 }))), 'and goes on the same in any steps');
    }
  });
}
