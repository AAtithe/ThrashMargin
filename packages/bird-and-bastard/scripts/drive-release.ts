/**
 * What the release rests on: a late story plays as it did and quickly, and what is remembered from tick to tick is what would be worked out afresh.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { processAction, refusal } from '../src/sim/orders';
import { growTurn } from '../src/sim/plan';
import { dales } from '../src/sim/realm';
import { forget, network, occupied } from '../src/sim/route';
import { keepTo } from '../src/sim/advice';
import { questionOf, tickOf, wayTo } from '../src/sim/chapters';
import { billsAhead, pay } from '../src/sim/manor';
import { money } from '../src/sim/money';
import { figuresOf } from '../src/sim/yearfigures';
import { FOOD, GOODS, PRESETS, QUERN, SEASON, YEAR } from '../src/sim/rules';
import { roll } from '../src/sim/rng';
import { busyHands, inStore, totalHands } from '../src/sim/logistics';
import { createInitialState, migrateState } from '../src/sim/state';
import { waits } from '../src/sim/tick';
import type { GameAction, GameState } from '../src/sim/types';
import { burnDown } from '../src/sim/warmen';
import { eve } from './eve-late';
import { sagaTurn } from './saga';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;

/** The four dales of a late story after eight months with nobody at the helm, as they came out before the clock was made quicker. Change it only on purpose. */
const LATE = '3f7e9660,f103bb00,df904e74,d80a59a';

export function driveRelease(section: Section, check: Check): void {
  section('late in the story: as it was, and quick', () => {
    const script = fileURLToPath(new URL('./pace.ts', import.meta.url));
    const r = JSON.parse(execFileSync(process.execPath, [...process.execArgv, script], { encoding: 'utf8' })) as { ticks: number; runs: number; median: number; p99: number; longest: number; yard: number; prints: string[] };
    check(r.prints.length === 1 && r.prints[0] === LATE, `a late story plays as it did, and the same each time: ${r.prints.join(' and ')}, was ${LATE}`);
    console.log(`     ${r.ticks} ticks of four grown houses: median ${r.median.toFixed(2)} ms, p99 ${r.p99.toFixed(2)} ms, longest ${r.longest.toFixed(2)} ms (the quickest of ${r.runs}); written out and read back, ${r.yard.toFixed(2)} ms`);
    // Eight thousandths of a second is what is asked of a quiet machine. One that is busy, or an older engine, is asked that a tick be quick beside what the machine itself can do:
    // 1.2 times (2.0 on the engine of 2023 with every core busy) the writing out and reading back of the same dales, where before the clock was made quicker it was over five, on every engine tried.
    check(r.ticks > 1600 && (r.p99 < 8 || r.p99 < r.yard * 2.7), `a tick late in the story takes under 8 ms at p99, or under 2.7 times what this machine takes to write the dales out and read them back (${r.p99.toFixed(2)}, and ${r.yard.toFixed(2)})`);
  });

  section('late in the story: nothing that was is changed', () => {
    // What is not copied from tick to tick must never be written to. A frozen state says so at once.
    const freeze = <T>(o: T): T => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
    let s = eve('fair', 'ice');
    for (let k = 0; k < 160; k++) { const t = processAction(freeze(s), { type: 'ADVANCE', ticks: 1 + (k % 13) }); check(t !== s, 'the clock runs'); s = t; }
    // And a story carried over the years between, and a cottage that is burnt and built again.
    const turned = freeze(processAction({ ...s, status: 'ended', result: 'held', saga: { ...s.saga!, chapter: 7 } }, { type: 'TURN', policy: 'plant' }));
    check(turned.saga!.chapter === 8, 'and the page turns');
    const burnt = structuredClone(s);
    const homes = burnt.buildings.filter(b => b.kind === 'cottage' && b.up).slice(0, 3);
    for (const b of homes) burnDown(burnt, b);
    let t: GameState = burnt;
    for (let k = 0; k < 120; k++) t = processAction(freeze(t), { type: 'ADVANCE', ticks: 1 + (k % 11) });
    check(homes.some(b => { const x = t.buildings.find(q => q.id === b.id)!; return x.up || x.done > 0 || x.stock.timber > 0; }), 'the burnt are building again, on shelves of their own');
  });

  section('late in the story: something laid by, and whom to court', () => {
    // A quarter day pays everybody who works, and Michaelmas pays the rents of leases and the indentured men as well.
    const s = structuredClone(eve('fair', 'purse'));
    s.saga!.marks['put:array'] = 1;
    for (const q of ['array', 'loan', 'ready']) s.saga!.marks[`put:${q}`] = 1;
    const calm = (x: GameState) => { x.war!.bands = []; x.war!.sieges = []; return x; };
    const to = (Math.floor(s.tick / SEASON) + 2) * SEASON - s.tick;
    const paid = (x: GameState) => x.purse.wages + x.purse.war + x.purse.land;
    let t: GameState = s; let kept = 0;
    for (let k = 0; k < to; k += 10) { t = processAction(calm(structuredClone(t)), { type: 'ADVANCE', ticks: 10 }); if (t.saga!.ask) t = processAction(t, { type: 'ANSWER', ask: t.saga!.ask.id, choice: questionOf(t)!.choices.slice(-1)[0].id }); kept++; }
    const said = billsAhead(s);
    check(said > 0 && Math.abs(paid(t) - paid(s) - said) * 5 <= said, `the next two quarter days want what is said of them (${said}, and ${paid(t) - paid(s)} went)`);
    check(kept > 0 && billsAhead({ ...s, guard: { ...s.guard!, kept: undefined } }) <= said, 'indentured men are counted');

    // With standing orders and nothing by it, the dale is told to stop buying; with plenty it is not.
    const poor = structuredClone(s);
    pay(poor, 'gifts', poor.silver - 60);
    for (const g of GOODS) poor.trade[g] = { sell: -1, buy: 0 };
    const g0 = GOODS.find(g => !FOOD.includes(g) && g !== 'peat' && g !== 'oats' && inStore(poor, g) < 4)!;
    poor.trade[g0] = { sell: 60, buy: 40 };
    const told = (x: GameState) => { const later: Record<string, number> = {}; for (let k = 0; k < 40; k++) { const a = keepTo(x, { now: null, seen: 0, later }).now; if (!a) return null; if (a.id.startsWith('keep:')) return a; later[a.id] = x.tick + SEASON; } return null; };
    const a = told(poor);
    check(a?.action.do === 'order' && refusal(poor, a.action.order) === null && a.why.includes(money(billsAhead(poor))) && /two quarter days/.test(a.why) && processAction(poor, a.action.order).trade[g0].buy === 0, `a dale with nothing by it is told so: ${a?.why}`);
    const rich = structuredClone(poor);
    pay(rich, 'received', 60000);
    check(told(rich) === null, 'and one with plenty is not');

    // The great: the advice sends silver to whoever will bring the aim nearest, never what the quarter days want, and never to Percy what he will have forgotten by Michaelmas.
    const court = (tick: number, percy: number, lords: number[], silver: number) => {
      const x = structuredClone(s);
      x.saga!.chapter = 6; x.tick = tick; x.realm!.standing = percy; x.saga!.marks.courted = 0; x.realm!.courted = 0; x.saga!.lords!.forEach((l, i) => { l.favour = lords[i]; });
      pay(x, 'gifts', x.silver); pay(x, 'received', billsAhead(x) + silver);
      const w = wayTo(x, 'last');
      return { x, w, to: w && 'order' in w && w.order.type === 'GIFT' ? w.order : null };
    };
    const [early, late] = [tickOf(1464) + 1300, tickOf(1467) - 700];
    check(court(early, 72, [40, 60, 45], 3000).to?.house === -3, 'the nearer of the two best is brought up first');
    check(court(early, 73, [40, 90, 45], 3000).to === null && court(late, 71, [40, 90, 45], 3000).to?.house === -1, 'Percy only when he will still remember it');
    check(court(early, 72, [40, 60, 45], 400).to === null, 'and nothing at all out of the wages');
    const g = court(late, 71, [40, 90, 45], 3000);
    const after = processAction(g.x, g.to!);
    check(after !== g.x && after.realm!.standing === 71 + g.to!.n / 480 && after.silver >= billsAhead(g.x) && g.w && 'cost' in g.w && g.w.cost.includes(`thinks 71 of you, and it is worth ${g.to!.n / 480} more`), 'and it is worth what is said of it');
  });

  section('a dale with every hand at work: no path is left without a carrier for years', () => {
    // Hard, Lady Day 1362: twelve households and every hand at work, played as the game itself advises. Called always from the oldest, the newest path was the last to be served, and a
    // cottage stood three years for one board (the longest wait here was 7,880 ticks).
    const raw = JSON.parse(gunzipSync(readFileSync(new URL('./look/saga_tight.json.gz', import.meta.url))).toString()) as unknown;
    let s = migrateState(raw);
    const from = s.tick;
    const memo = {};
    const wait = new Map<number, number>();
    let worst = 0;
    while (s.status === 'active' && s.tick < from + 5 * YEAR) {
      if (s.tick % 100 === 0 || waits(s)) { s = sagaTurn(s, memo); if (waits(s)) continue; }
      s = processAction(s, { type: 'ADVANCE', ticks: 10 });
      const net = network(s);
      const wanted = new Set(s.flags.flatMap(f => f.goods.map(l => net.way(f.id, l)).filter(r => r && !r.c).map(r => r!.id)));
      for (const id of [...wait.keys()]) if (!wanted.has(id)) wait.delete(id);
      for (const id of wanted) { wait.set(id, (wait.get(id) ?? 0) + 10); worst = Math.max(worst, wait.get(id)!); }
    }
    console.log(`     ${busyHands(s)} of ${totalHands(s)} hands busy; the longest any path with a load on it stood without a carrier: ${worst} ticks`);
    check(s.tick >= from + 5 * YEAR && worst < 1.5 * YEAR, `no path waits a year and a half for a carrier (${worst} ticks)`);
  });

  section('the account knows of corn that was ground by hand', () => {
    // A dale of the story with no mill and nothing else to eat: nobody goes without, and the account says how, and asks for the mill.
    let s = structuredClone(createInitialState('quern', 'Quern', { seed: 'quern', setup: { ...PRESETS.saga.setup, difficulty: 'gentle' }, createdAt: 0 }));
    const hall = s.buildings[0];
    for (const g of FOOD) { s.book[g].used += hall.stock[g]; hall.stock[g] = 0; }
    hall.stock.oats += 60; s.book.oats.in += 60;
    s = processAction(s, { type: 'ADVANCE', ticks: 2 * SEASON });
    const a = s.accounts[s.accounts.length - 1];
    const f = figuresOf(s, a).find(x => x.id === 'food')!;
    check(!!a.review?.quern && a.review.quern % QUERN === 0 && a.review.quern <= s.book.oats.used && f.under!.includes(`${a.review.quern} oats ground by hand`), `it is counted: ${f.under}`);
    check(/mill/.test(a.ask) && a.ask.endsWith('?'), a.ask);
  });

  section('what is remembered is what would be worked out', () => {
    let r = 7;
    const die = (n: number) => { const x = roll(r, n); r = x.seed; return x.value; };
    let learned = 0;
    for (const d of dales(eve())) {
      let s = d;
      const memo = {};
      for (let i = 0; i < 30; i++) {
        const before = network(s);
        for (const b of s.buildings) before.to(b.flag);
        occupied(s);
        const road = s.roads[die(s.roads.length)].id;
        const flag = s.flags[die(s.flags.length)].id;
        const orders: GameAction[] = [{ type: 'SPACE', road }, { type: 'TRACK', road }, { type: 'REMOVE_FLAG', flag }, { type: 'REMOVE_ROAD', road }];
        s = i % 5 === 4 ? growTurn(s, memo, 100) : processAction(s, orders[die(i % 10 ? 2 : 4)]);
        const says = (t: GameState) => {
          const net = network(t);
          const o = occupied(t);
          return [t.buildings.map(b => t.flags.map(f => `${net.to(b.flag).get(f.id)}.${net.next(f.id, b.flag)?.id}`).join()).join('|'), [...t.trees].map((_, n) => `${o.flag.get(n)?.id ?? ''}${o.road.get(n)?.id ?? ''}.${o.building.get(n)?.id ?? ''}.${o.field.get(n)?.id ?? ''}`).join()].join('/');
        };
        const kept = says(s);
        forget();
        check(kept === says(s), `house ${d.seat}, order ${i}: every way and everything that stands`);
        learned++;
      }
    }
    check(learned === 120, 'and all four houses were asked');
  });
}
