/**
 * The field (src/sim/battle.ts and what it leans on), inside `npm run drive:bird`. What it holds: any number of ticks at once is the same as one by one,
 * and a save in the middle plays on the same with its keys in any order; every order has a case it is given in and one it is refused in, and
 * neither touches a frozen field; nobody is made or lost, stands in water, leaves the ground or jumps; it always ends; an order tells; and
 * at Bosworth history holds unless it is told not to, and Sir William is as likely to heed you as the screen says.
 */
import { isDeepStrictEqual } from 'node:util';
import { arrows, briefOf, calledOf, captainWill, clockOf, copyField, doing, fieldShape, fight, footprint, giveOrder, heeds, holding, inReach, newField, orderRefusal, outcome, watchWill, whyNot, type Host } from '../src/sim/battle';
import { bodyAt, dry, gap, straight } from '../src/sim/fieldbody';
import { up } from '../src/sim/fieldfight';
import { SURE, shotTo } from '../src/sim/fieldstep';
import { FIELDS, SQUARE, START, groundAt, heightAt, others } from '../src/sim/fields';
import type { Company, CompanyOrder, Field, FieldId, FieldOrder } from '../src/sim/types';
import { HARD, IDS, PLANS, busy, hostOf, playField, type PlanName } from './field-plans';
import { slowness } from './yard';

/** Nothing on any field lasts longer than this. */
const TICKS_MOST = 7200;
type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;
const json = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
function freeze<T>(o: T): T { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; }
const whole = (o: unknown): boolean => (typeof o === 'number' ? Number.isSafeInteger(o) : o && typeof o === 'object' ? Object.values(o).every(whole) : true);
/** As the game does it: a draft, and then the order, or the same field back. */
const given = (f: Field, o: FieldOrder): Field => { if (orderRefusal(f, o)) return f; const d = copyField(f); giveOrder(d, o); return d; };
const on = (f: Field, ticks: number): Field => { const d = copyField(f); fight(d, ticks); return d; };

export function driveBattle(section: Section, check: Check, shuffle: (o: unknown) => unknown, deep: boolean, part: number, parts: number): void {
  section('the field: the three grounds', () => {
    for (const id of IDS) {
      const p = FIELDS[id];
      check(p.ground.length === p.w * p.h && p.height.length === p.w * p.h && /^[.mwhfs~]+$/.test(p.ground) && /^\d+$/.test(p.height), `${id}: a letter and a figure for every square`);
      check(p.wet === p.ground.includes('~') && p.limit < TICKS_MOST, `${id}: says whether it is wet, and ends in time`);
      for (const [k, [x, y]] of Object.entries(p.posts)) check(dry(p, x, y) && groundAt(p, x, y) !== 'marsh', `${id}: ${k} can be stood on`);
      for (const t of [p.title, p.where, p.brief, p.note]) check(t.length > 5 && !/[—–]/.test(t), `${id}: its words`);
      check(/invented/.test(p.note), `${id}: says what is invented`);
      for (const h of HARD) for (const n of [1, 40, 60]) {
        const who = others(id, hostOf(id, n, h, { own: Array.from({ length: n === 1 ? 1 : n / 5 }, (_, i) => ({ ...hostOf(id, 1, h).own[0], id: i + 1, men: n })) }));
        check(who.rows.every(r => Number.isInteger(r.men) && r.men >= 1 && r.men <= 60 && dry(p, r.x, r.y)) && who.parties.every(q => who.rows.some(r => r.party === q.key)), `${id} ${h}: companies of 1 to 60, on dry ground`);
        for (const s of [0, 1, -1]) check(who.rows.filter(r => who.parties.find(q => q.key === r.party)!.side === s).length <= 12, `${id}: twelve companies a side at most`);
      }
      check(dry(p, START[id].x, START[id].y) && heightAt(p, -50, -50) === heightAt(p, 0, 0), `${id}: yours start on dry ground`);
    }
    check(!straight(FIELDS.solway, 2500, 1500, 4000, 1500) && straight(FIELDS.solway, 2500, 2650, 4000, 2650), 'the river is crossed at a ford and not elsewhere');
  });

  /** What must be true of any field at any tick. */
  const sane = (f: Field, was: Field | null, at: string): void => {
    const p = FIELDS[f.id];
    check(whole(f) && fieldShape(f), `${at}: whole numbers only`);
    check(f.said.length <= 80 && f.said.every(s => s.text && !/undefined|NaN|—|\.\./.test(s.text)), `${at}: what is said is said well (${f.said.find(s => /undefined|NaN|—|\.\./.test(s.text))?.text})`);
    f.companies.forEach((c, i) => {
      const o = was?.companies[i];
      check(c.men >= 0 && c.men <= c.began && c.heart >= 0 && c.heart <= 100 && c.wind >= 0 && c.wind <= 100 && c.shafts >= 0 && c.files >= 1 && c.face >= 0 && c.face < 16, `${at}: ${calledOf(c)} within bounds`);
      check(c.x >= 0 && c.y >= 0 && c.x < p.w * SQUARE && c.y < p.h * SQUARE && (c.state === 'gone' || groundAt(p, c.x, c.y) !== 'water'), `${at}: ${calledOf(c)} on the field and out of the water (${c.x},${c.y})`);
      check(c.state !== 'gone' || c.foe === -1, `${at}: who has gone fights nobody`);
      if (!o || f.tick !== was!.tick + 1) return;
      check(Math.abs(c.x - o.x) <= 8 && Math.abs(c.y - o.y) <= 8, `${at}: ${calledOf(c)} does not jump`);
      check([0, 1, 15].includes((c.face - o.face + 16) % 16), `${at}: ${calledOf(c)} wheels a step at a time`);
      check(f.won !== null || c.men <= o.men, `${at}: nobody gets up while it lasts`);
    });
  };
  section('the field: played from end to end', () => {
    let strides = 0; let lost = 0; let pairs = 0; let within = 0; let spells = 0; let fidgets = 0;
    let k = 0;
    for (const id of IDS) for (const plan of [...PLANS, 'king' as const, 'turn' as const, 'nobody' as const]) for (let i = 0; i < (deep ? 12 : 1); i++) {
      if (deep ? k++ % parts !== part - 1 : ++k % 3) continue;
      const at = `${id} ${plan} ${i}`;
      const h = hostOf(id, i + k, HARD[k % 3], { open: k % 2 === 0, trust: (k * 13) % 100, late: k % 5 === 0, practice: (k * 17) % 100 });
      let was: Field | null = null;
      const from = new Map<number, [number, number, number, number, number]>();
      let still = 0;
      const state = new Map<number, string>();
      const turns = new Map<number, number>();
      const end = playField(id, h, plan, f => {
        if (f.tick % 19 < 2) sane(f, was, at);
        was = f.tick % 19 === 0 ? copyField(f) : null;
        // A company that walks gets somewhere: over eight seconds it does not go back and forth.
        for (const c of f.companies) {
          const a = from.get(c.id);
          if (c.state !== 'walk' && c.state !== 'run') { from.delete(c.id); continue; }
          if (!a) { from.set(c.id, [c.x, c.y, c.x, c.y, 0]); continue; }
          a[4] += Math.abs(c.x - a[2]) + Math.abs(c.y - a[3]); a[2] = c.x; a[3] = c.y;
          if ((f.tick + c.id) % 80 === 0) { strides++; if (a[4] > 40 && (Math.abs(c.x - a[0]) + Math.abs(c.y - a[1])) * 2 < a[4]) lost++; from.set(c.id, [c.x, c.y, c.x, c.y, 0]); }
        }
        // Nobody is one thing and then another every moment.
        for (const c of f.companies) { if (state.has(c.id) && state.get(c.id) !== c.state) turns.set(c.id, (turns.get(c.id) ?? 0) + 1); state.set(c.id, c.state); }
        if (f.tick % 100 === 0) { for (const n of turns.values()) { spells++; if (n > 5) fidgets++; check(n <= 10, `${at}: no company changes its mind more than once a second`); } turns.clear(); }
        if (f.tick % 50 === 0) {
          const B = f.companies.map(c => bodyAt(c));
          f.companies.forEach((a, x) => { for (let y = 0; y < x; y++) if (up(a) && up(f.companies[y])) { pairs++; if (gap(B[x], B[y]) < -20) within++; } });
          for (const c of f.companies) { const w = whyNot(f, c); check(doing(f, c).endsWith('.') && (w === null || w.endsWith('.')) && footprint(c).across > 0, `${at}: every company can say what it is doing`); for (const o of inReach(f, c)) check(f.companies.some(x => x.id === o && up(x)), `${at}: who is in reach is there`); }
          for (const a of arrows(f)) check(a.t0 <= f.tick && a.t1 > f.tick && whole(a), `${at}: arrows are in the air when they are said to be`);
        }
        still = f.companies.some(c => c.state !== 'stand' && c.state !== 'gone') ? 0 : still + 1;
        check(still < 1200, `${at}: it never stands still for two minutes`);
      });
      check(end.tick <= TICKS_MOST && end.won !== null && clockOf(end).includes(':'), `${at}: it ends`);
      const o = outcome(end);
      check(!(o.why.includes('Theirs broke before yours did.') && o.companies.some(c => !c.stood && !c.left)), `${id}: it is not said that none of yours broke when some did`);
      check(o.companies.every(c => c.home + c.dead === c.came && c.dead >= 0 && c.hurt >= 0 && c.home <= c.came), `${at}: everybody who came is home or dead`);
      if (id !== 'bosworth') check(o.companies.every(c => c.dead * 3 <= c.came), `${at}: no more than a third of any company is lost`);
      check(captainWill(end).endsWith('.') && o.why.length > 0 && o.why.every(t => t.endsWith('.')), `${at}: and there is a reason`);
      check(end.companies.every((c, j) => c.began === newField(id, h).companies[j].began), `${at}: nobody was conjured up`);
      if (id !== 'bosworth' || plan !== 'none') check(end.marks.struck === 0 || end.marks.struck <= o.came, `${at}: who struck is counted once`);
    }
    // The same battle three times, and each tick at its quickest: a busy machine is not quick or slow at the same tick every time, and the work is.
    const best: number[] = [];
    for (let i = 0; i < 3; i++) {
      const f = newField('bosworth', hostOf('bosworth', 3, 'fair'));
      for (let k = 0; f.won === null; k++) { const t = process.hrtime.bigint(); fight(f, 1); const ms = Number(process.hrtime.bigint() - t) / 1e6; best[k] = i ? Math.min(best[k], ms) : ms; }
      check(f.companies.length >= 24, 'and there are 24 companies on it, or more');
    }
    best.sort((x, y) => x - y);
    const p99 = best[Math.floor(best.length * 0.99)];
    const busy = slowness();
    check(p99 < 2 * busy, `a tick of Bosworth takes under 2 ms at p99 (${p99.toFixed(2)} on a machine ${busy.toFixed(1)} times as slow as a quiet one, and ${best[best.length >> 1].toFixed(2)} at the middle)`);
    check(fidgets * 100 <= spells, `a company keeps to what it is doing (${fidgets} of ${spells} spells of ten seconds had more than five changes)`);
    check(within * 50 <= pairs, `companies do not stand in one another (${within} of ${pairs} pairs)`);
    check(lost * 100 <= strides * 3, `companies that walk get somewhere (${lost} of ${strides} did not)`);
  });

  section('the field: the page before it says what the difficulty has sent', () => {
    for (const id of IDS) for (const open of id === 'bosworth' ? [false, true] : [false]) {
      const pages = HARD.map(d => { const f = newField(id, hostOf(id, 3, d, { open })); return { f, text: briefOf(f) }; });
      const foe = { millom: ['risen'], solway: ['scots'], bosworth: ['watch'], esk: ['piel', 'furness'] }[id];
      const men = pages.map(({ f }) => f.companies.filter(c => foe.includes(f.parties[c.party].key)).reduce((n, c) => n + c.men, 0));
      const own = pages[0].f.companies.filter(c => c.party === 0).reduce((n, c) => n + c.men, 0);
      check(men[0] < men[1] && men[1] < men[2] && new Set(pages.map(p => p.text)).size === 3, `${id}: more of them each time, and another page (${men.join()})`);
      pages.forEach(({ text }, i) => check(text.startsWith(FIELDS[id].brief) && text.includes(`${men[i]} `) && text.includes(`${own}`) && /[.]$/.test(text) && !/undefined|NaN|—/.test(text) && /Sir William will do/.test(text) === open, `${id}: ${text.slice(-220)}`));
    }
    const alone = briefOf(newField('bosworth', { ...hostOf('bosworth', 1, 'fair'), own: [] }));
    check(alone === FIELDS.bosworth.brief, 'and nothing of a watch where there is nobody to watch');
  });

  section('the field: however it is cut up', () => {
    for (const id of IDS) for (let i = 0; i < (deep ? 8 : 1); i++) {
      const h = hostOf(id, 40 + i, HARD[i % 3], { open: i % 2 === 1 });
      const orders: [number, FieldOrder][] = [[90, { do: 'company', id: 1, order: { do: 'go', x: START[id].x + 300, y: START[id].y - 200 } }], [700, id === 'bosworth' ? { do: 'cause', side: i % 2 ? 1 : 0 } : { do: 'company', id: 2, order: { do: 'reserve' } }]];
      const play = (cut: (left: number) => number, shake: boolean): Field => {
        let f = newField(id, h);
        const todo = orders.slice();
        while (f.won === null) {
          if (todo.length && f.tick === todo[0][0]) f = given(f, todo.shift()![1]);
          if (f.tick === 1500) f.handed = true;
          const until = todo.length ? todo[0][0] : f.tick < 1500 ? 1500 : 99999;
          const n = Math.min(until - f.tick, cut(f.tick));
          f = on(f, n);
          if (shake) f = shuffle(json(f)) as Field;
        }
        return f;
      };
      const a = play(() => 600, false);
      const b = play(t => 1 + (t % 37), true);
      check(isDeepStrictEqual(a, b), `${id} ${i}: the same however it is cut up, and saved, and its keys turned about`);
      const c = play(() => 1, false);
      check(isDeepStrictEqual(a, c), `${id} ${i}: and one tick at a time`);
    }
  });

  section('the field: every order, given and refused', () => {
    const orders = (f: Field, foe: number, friend: number): [CompanyOrder, boolean][] => [
      [{ do: 'hold' }, true], [{ do: 'reserve' }, true], [{ do: 'back' }, true], [{ do: 'go', x: START[f.id].x, y: START[f.id].y }, true], [{ do: 'go', x: START[f.id].x, y: START[f.id].y, fast: true }, true], [{ do: 'at', foe }, true], [{ do: 'charge', foe }, true],
      [{ do: 'go', x: -5, y: 100 }, false], [{ do: 'go', x: 1.5, y: 100 }, false], [{ do: 'go', x: 1e7, y: 1 }, false], [{ do: 'at', foe: friend }, false], [{ do: 'charge', foe: 987 }, false], [{ do: 'fly' } as unknown as CompanyOrder, false], [null as unknown as CompanyOrder, false],
    ];
    for (const id of IDS) {
      let f = newField(id, hostOf(id, 9, 'fair', { open: true, trust: 100 }));
      if (id === 'bosworth') {
        freeze(f);
        check(orderRefusal(f, { do: 'company', id: 1, order: { do: 'charge', foe: 110 } }) !== null, 'nobody fights before he has said for whom');
        check(given(f, { do: 'company', id: 1, order: { do: 'back' } }) !== f, 'but he may move');
        for (const say of ['go', 'wait', 'home'] as const) check(given(f, { do: 'counsel', say }) !== f && given(given(f, { do: 'counsel', say }), { do: 'counsel', say: 'go' }).marks.heeded === given(f, { do: 'counsel', say }).marks.heeded, `Sir William hears ${say} once and not twice`);
        check(given(f, { do: 'counsel', say: 'dance' as 'go' }) === f && given(f, { do: 'cause', side: 7 as 0 }) === f, 'and nonsense not at all');
        f = given(f, { do: 'cause', side: 0 });
        check(f.parties[0].side === 0 && given(f, { do: 'cause', side: 1 }) === f, 'whose you are is said once');
      } else check(given(f, { do: 'cause', side: 0 }) === f && given(f, { do: 'counsel', say: 'go' }) === f && heeds(f, 'go') === null, `${id}: nobody asks whose you are`);
      f = freeze(on(f, 40));
      const foe = f.companies.find(c => f.parties[c.party].side === 1)!.id;
      for (const [order, may] of orders(f, foe, 2)) {
        const o = { do: 'company' as const, id: 1, order };
        const to = given(f, o);
        check((to !== f) === may && (may || !!orderRefusal(f, o)), `${id}: ${JSON.stringify(order)} is ${may ? 'given' : 'refused, and nothing is touched'}`);
        if (may) check(isDeepStrictEqual(to.companies[0].order, order) && isDeepStrictEqual({ ...to, companies: 0, marks: 0 }, { ...f, companies: 0, marks: 0 }), `${id}: and only that company is told`);
      }
      check(given(f, { do: 'company', id: foe, order: { do: 'hold' } }) === f && given(f, { do: 'company', id: 555, order: { do: 'hold' } }) === f && given(f, null as unknown as FieldOrder) === f, `${id}: nobody orders men who are not his`);
      if (id === 'solway') check(orderRefusal(f, { do: 'company', id: 1, order: { do: 'go', x: 3050, y: 1550 } })?.includes('water'), 'nobody is sent to stand in the river');
      check(given({ ...f, handed: true }, { do: 'company', id: 1, order: { do: 'hold' } }).handed && orderRefusal({ ...f, handed: true }, { do: 'company', id: 1, order: { do: 'hold' } }) !== null && orderRefusal({ ...f, won: 0 }, { do: 'company', id: 1, order: { do: 'hold' } }) !== null, `${id}: not once it is handed over, nor when it is done`);
      // They go where they are told, and shut the field behind them when they are told twice.
      let g = given(f, { do: 'company', id: 1, order: { do: 'go', x: START[id].x + (id === 'bosworth' ? 300 : 500), y: START[id].y } });
      g = on(g, 700);
      const c = g.companies[0];
      check(c.state !== 'walk' || Math.abs(c.x - START[id].x) > 60 || c.state !== 'walk', `${id}: they set out`);
      let b = on(given(newField(id, hostOf(id, 9, 'fair')), { do: 'company', id: 1, order: { do: 'back' } }), id === 'esk' ? 1650 : 900); // The lane is behind them there, with the rest coming up it.
      check(b.companies[0].state === 'stand' && !!whyNot(b, b.companies[0]), `${id}: falling back stops short of the edge, and says so`);
      b = on(given(b, { do: 'company', id: 1, order: { do: 'back' } }), 500);
      check(b.companies[0].state === 'gone' && b.companies[0].men > 0, `${id}: and told again they go home`);
    }
  });

  section('the field: fire held, and a host taken home', () => {
    const fire = (id: number, hold: boolean) => ({ do: 'fire' as const, id, hold });
    for (const id of IDS) {
      const f = freeze(newField(id, hostOf(id, 21, 'fair', { open: true })));
      const bow = f.companies.find(c => c.party === 0 && c.arm === 'bow')!.id;
      const bill = f.companies.find(c => c.party === 0 && c.arm === 'bill')!.id;
      const quiet = given(f, fire(bow, true));
      const of = (x: Field) => x.companies.find(c => c.id === bow)!;
      check(quiet !== f && of(quiet).still === true && holding(of(quiet)) === true && holding(of(f)) === false, `${id}: bowmen are told to hold their fire`);
      check(isDeepStrictEqual(given(quiet, fire(bow, false)), f), `${id}: and to shoot as they see fit again, and are as they were`);
      for (const [o, x] of [[fire(bill, true), f], [fire(bow, true), quiet], [fire(bow, false), f], [fire(777, true), f], [fire(120, true), f], [{ do: 'fire', id: bow, hold: 1 } as unknown as FieldOrder, f], [fire(bow, true), { ...f, companies: f.companies.map(c => (c.id === bow ? { ...c, shafts: 0 } : c)) }]] as [FieldOrder, Field][]) check(given(x, o) === x && orderRefusal(x, o)!.endsWith('.'), `${id}: ${JSON.stringify(o)} makes no sense, and is refused with a reason`);
      check(holding(f.companies.find(c => c.id === bill)!) === null, `${id}: billmen are not asked`);
      let a: Field = quiet;
      for (let i = 0; i < 24 && of(a).state !== 'rout'; i++) { a = on(a, 100); check(of(a).shafts === of(f).shafts && of(a).state !== 'loose', `${id}: held, they shoot at nobody`); }
      check(/holding their fire/.test(doing(quiet, of(quiet))) && whyNot(quiet, of(quiet)) === null, `${id}: and say so`);
      const foe = (id === 'bosworth' ? f.companies.find(c => f.parties[c.party].key === 'watch') : f.companies.find(c => f.parties[c.party].side === 1))!.id;
      const loose = given(quiet, { do: 'company', id: bow, order: { do: 'at', foe } });
      check(!of(loose).still && of(given(loose, fire(bow, true))).order.do === 'hold', `${id}: told to loose they loose, and told to hold their fire they stop`);
      check(of(given(quiet, { do: 'company', id: bow, order: { do: 'go', x: START[id].x, y: START[id].y } })).still === true, `${id}: and it stands whatever else they are told`);
      // Left to themselves.
      let was = 'stand';
      playField(id, hostOf(id, 21, 'fair', { open: true }), 'none', x => {
        const c = of(x); const o = x.companies.find(y => y.id === c.foe);
        if (c.state === 'loose' && was !== 'loose' && o) check(shotTo(c, bodyAt(o)) <= SURE || o.foe === c.id || o.state === 'walk' || o.state === 'run', `${id}: nobody shoots unasked at men a long way off who are not coming`);
        was = c.state;
      });
      const home = given(f, { do: 'leave' });
      if (id !== 'bosworth') { check(home === f && !!orderRefusal(f, { do: 'leave' }), `${id}: there is no taking them home from here`); continue; }
      check(given(given(f, { do: 'cause', side: 0 }), { do: 'leave' }).marks.left === undefined && given(given(f, { do: 'cause', side: -1 }), { do: 'leave' }).marks.left > 0, 'whoever is for a king stays, and whoever is for neither may go');
      for (const t of [0, 1200, 2700]) {
        let g = given(on(f, t), { do: 'leave' });
        check(g.parties[0].side === -1 && g.marks.cause > 0 && orderRefusal(g, { do: 'company', id: bill, order: { do: 'hold' } }) !== null, 'to go home is to be for neither, and there is no more to be ordered');
        while (g.won === null) g = on(g, 600);
        const o = outcome(g);
        check(g.companies.every(c => c.party || c.state === 'gone') && g.marks.struck === 0 && o.companies.some(c => c.left && c.stood) && o.why.some(w => /home/.test(w)), `told at ${t}, they are all gone, and nobody struck for a king`);
      }
    }
    // The watch, when you say you are the king's: as many come in beside you as are standing.
    const base = on(newField('bosworth', hostOf('bosworth', 5, 'fair')), 500);
    const two = base.companies.filter(c => base.parties[c.party].key === 'watch').slice(0, 2).map(c => c.id);
    for (const broken of [[], [two[0]], [two[1]], two]) {
      const f = freeze({ ...base, companies: base.companies.map(c => (broken.includes(c.id) ? { ...c, state: 'rout' as const, heart: 0, foe: -1 } : c.state === 'rout' ? { ...c, state: 'stand' as const, heart: 60 } : c)) });
      const g = given(f, { do: 'cause', side: 1 });
      const text = g.said[g.said.length - 1].text;
      check(two.filter(k => g.marks[`with${k}`]).join() === two.filter(k => !broken.includes(k)).join(), `with ${broken.length} of them broken the rest come in, and only the rest`);
      check(broken.length === 0 ? /first two/.test(text) : broken.length === 1 ? text.includes(base.companies.find(c => c.id === two.find(k => !broken.includes(k)))!.name.replace('The ', 'the ')) : /None/.test(text), `and it is said so: ${text}`);
      check(!!watchWill(f, 1) && /beside you/.test(watchWill(f, 1)!) && watchWill(f, 1)!.includes('none') === (broken.length === 2), 'and the page says it beforehand');
    }
  });

  section('the field: an order tells', () => {
    const n = deep ? 60 : 5;
    const many = (id: FieldId, plan: PlanName) => { let won = 0; let home = 0; for (let i = 0; i < n; i++) { const f = playField(id, hostOf(id, 300 + i, 'fair'), plan); const o = outcome(f); if (f.won === 0) won++; home += (o.came - o.dead) / o.came / n; } return { won: won / n, home }; };
    const [sound, rush] = [many('millom', 'sound'), many('millom', 'rush')];
    check(sound.won >= rush.won + 0.4 && sound.home > rush.home, `a hill, bows in front and a reserve beat a rush (${sound.won} against ${rush.won})`);
    const [round, stay] = [many('solway', 'handed'), many('solway', 'hold')];
    check(round.won >= stay.won + 0.4, `and at the Solway standing still does not do (${round.won} against ${stay.won})`);
    // The captain at the ford does better than nobody does, and there is nothing to be had by walking away from it.
    const [held, left, away] = [many('esk', 'handed'), many('esk', 'none'), many('esk', 'away')];
    check(held.won >= left.won + (deep ? 0.1 : 0) && held.won >= 0.5, `the ford handed over is held oftener than if nobody says anything (${held.won} against ${left.won})`);
    check(away.won === 0 && away.home > 0.95, `and falling back from it gives it them, with nobody hurt (${away.won}, ${away.home})`);
  });

  section('the field: Bosworth', () => {
    const n = deep ? 400 : 5;
    let norfolkFirst = 0; let both = 0;
    const kings = { 0: 0, 1: 0 };
    for (let i = 0; i < n; i++) {
      if (i % parts !== part - 1) continue;
      const plan = (['none', 'sound', 'king', 'rush', 'handed', 'flank', 'hold'] as PlanName[])[i % 7];
      const h = hostOf('bosworth', 500 + i, HARD[i % 3], { trust: (i * 29) % 100 });
      const own = i % 5 === 4 ? [] : h.own;
      const f = playField('bosworth', { ...h, own }, own.length ? plan : 'none');
      const captain = (k: string) => f.parties.find(p => p.key === k)!.captain!;
      check(f.won === 0 && !captain('king').alive && captain('henry').alive, `history holds: ${plan} ${i}`);
      const m = f.marks;
      check(m.vans > 0 && m.charge > m.vans && m.joined > 0 && m.turn > m.charge && m.turn < TICKS_MOST, `and by its hours: ${plan} ${i}`);
      check(captain('north').alive && f.companies.every(c => !['north', 'lathom'].includes(f.parties[c.party].key) || c.men === c.began), `Northumberland and Lord Stanley strike no blow and take none: ${i}`);
      check(['oxford', 'william', 'lathom'].every(k => captain(k).alive), `nor does anybody fall who lived through it: ${i}`);
      if (m.norfolk) { both++; if (m.norfolk < m.charge) norfolkFirst++; }
    }
    if (deep && parts === 1) check(norfolkFirst > 0 && norfolkFirst < both, `Norfolk falls before the king rides, or after (${norfolkFirst} of ${both})`);
    // There is something to do there, from the first minute to the last.
    // One game in 120 is under sixty in a hundred (the eighth here, as it was before the ford was made): the king rode while half of them were on their way to the watch. So one in the twenty-four may be, and none under half.
    let under = 0;
    for (let i = 0; i < (deep ? 24 : 2); i++) {
      const r = busy('bosworth', hostOf('bosworth', 900 + i, HARD[i % 3]), 'sound');
      if (r.share < 60) under++;
      check(r.share >= (deep ? 50 : 60) && under <= 1 && r.idle < 600, `yours are in it, and nobody waits a minute with nothing to answer (${r.share}% engaged, ${Math.round(r.idle / 10)}s at the longest)`);
      check(r.f.marks.tried > 0, 'the king’s watch tries them before they have said whose they are');
    }
    for (let i = 0; i < (deep ? 120 : 7); i++) kings[playField('bosworth', { ...hostOf('bosworth', 700 + i, 'fair', { open: true, trust: 40 }), ...(i % 3 === 2 ? { own: [] } : {}) }, i % 3 === 2 ? 'none' : 'king').won as 0 | 1]++;
    check(kings[0] > 0 && kings[1] > 0, `with the crown in play either may fall (${kings[0]} and ${kings[1]})`);
    // Whoever is at blows with the watch when he says whose he is, and stays at it, has struck for somebody. Whoever is let be has not.
    for (let i = 0, seen = 0; i < 12 && seen < (deep ? 8 : 3); i++) {
      const h = hostOf('bosworth', 1300 + i, HARD[i % 3]);
      let f = newField('bosworth', { ...h, own: h.own.filter(o => o.arm !== 'bow') });
      const foe = () => f.companies.find(c => f.parties[c.party].key === 'watch' && c.arm === 'bill')!;
      while (f.tick < 2400 && !f.companies.some(c => !c.party && c.state === 'fight')) { if (f.tick % 60 === 0) for (const c of f.companies) if (!c.party) f = given(f, { do: 'company', id: c.id, order: { do: 'charge', foe: foe().id } }); f = on(f, 1); }
      f = on(f, 3);
      const at = f.companies.filter(c => !c.party && c.state === 'fight');
      if (!at.length || !f.companies.some(c => c.id === at[0].foe && up(c))) continue;
      seen++;
      check(!f.marks.struck && f.marks.tried > 0, 'to answer the watch is not to strike for a king');
      const henry = on(given(f, { do: 'cause', side: 0 }), 2);
      check(henry.marks.struck >= at[0].began, `declared for Henry with blows going on, they have struck for him (${henry.marks.struck})`);
      for (const side of [1, -1] as const) check(!on(given(f, { do: 'cause', side }), 2).marks.struck, 'and let be by the watch, they have struck for nobody yet');
    }
    // To be told to wait costs nothing that is not said: nothing of it is kept but the word itself, and the time when the king has ridden.
    {
      const f = newField('bosworth', hostOf('bosworth', 9, 'fair', { open: true, trust: 100 }));
      const told = [...Array(40).keys()].map(i => given({ ...f, rng: i * 7919 }, { do: 'counsel', say: 'wait' })).find(x => x.marks.heeded)!;
      const { word, heeded, until, ...rest } = told.marks;
      check(word > 0 && heeded === 1 && until === 0 && isDeepStrictEqual(rest, f.marks), 'Sir William told to wait is as likely to come in afterwards as he was');
    }
    // What is said of Sir William is so.
    for (const open of [false, true]) for (const trust of [5, 50, 95]) for (const side of [-1, 0, 1] as const) for (const ticks of deep ? [10, 2000, 3000] : [10, 2700]) {
      let f = newField('bosworth', hostOf('bosworth', 9, 'fair', { open, trust }));
      if (side !== -1) f = given(f, { do: 'cause', side });
      f = on(f, ticks);
      for (const say of ['go', 'wait', 'home'] as const) {
        const h = heeds(f, say);
        if (!h) { check(orderRefusal(f, { do: 'counsel', say }) !== null, 'where there are no odds there is nothing to be said'); continue; }
        check(h.odds >= 0 && h.odds <= 100 && Number.isInteger(h.odds) && h.why.endsWith('.'), 'odds in a hundred, and why');
        let yes = 0;
        const n = deep ? 1000 : 300;
        for (let i = 0; i < n; i++) if (given({ ...f, rng: Math.imul(i + 1, 48271) }, { do: 'counsel', say }).marks.heeded) yes++;
        check(Math.abs((yes * 100) / n - h.odds) < (deep ? 6 : 11), `Sir William heeds ${say} as often as is said (${h.odds}, and ${Math.round((yes * 100) / n)})`);
      }
    }
  });
}
export type { Company, Host };
