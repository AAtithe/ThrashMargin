/**
 * What the release rests on: a late story plays as it did and quickly, and what is remembered from tick to tick is what would be worked out afresh.
 */
import { readFileSync } from 'node:fs';
import { fromEve } from '../src/sim/eve';
import { processAction } from '../src/sim/orders';
import { growTurn } from '../src/sim/plan';
import { dales } from '../src/sim/realm';
import { forget, network, occupied } from '../src/sim/route';
import { roll } from '../src/sim/rng';
import { waits } from '../src/sim/tick';
import type { Difficulty, GameAction, GameState } from '../src/sim/types';
import { burnDown } from '../src/sim/warmen';
import { fingerprint } from './golden';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;

const raw = JSON.parse(readFileSync(new URL('../src/data/eve.json', import.meta.url), 'utf8')) as unknown;
/** Lady Day 1484: four grown houses, the greatest of them of 250 households. */
export const eve = (difficulty: Difficulty = 'hard', seed = 'late'): GameState => fromEve(raw, { id: 'late', name: 'Late', difficulty, open: false, seed, createdAt: 0 });

/** The four dales of a late story after eight months with nobody at the helm, as they came out before the clock was made quicker. Change it only on purpose. */
const LATE = 'ac930d02,f103bb00,df904e74,d80a59a';

export function driveRelease(section: Section, check: Check): void {
  section('late in the story: as it was, and quick', () => {
    // The same months five times, and each tick at its quickest: a busy machine is not slow at the same tick every time, and the work is.
    const best: number[] = [];
    let end = '';
    for (let i = 0; i < 5; i++) {
      let s = eve();
      for (let k = 0; k < 3000 && s.status === 'active' && !waits(s); k++) {
        const t = process.hrtime.bigint();
        s = processAction(s, { type: 'ADVANCE', ticks: 1 });
        const ms = Number(process.hrtime.bigint() - t) / 1e6;
        best[k] = i ? Math.min(best[k], ms) : ms;
      }
      const print = dales(s).map(fingerprint).join();
      check(i === 0 || print === end, 'and the same each time');
      end = print;
    }
    check(end === LATE, `a late story plays as it did: ${end}, was ${LATE}`);
    best.sort((x, y) => x - y);
    const at = (p: number) => best[Math.floor((best.length - 1) * p)];
    console.log(`     ${best.length} ticks of four grown houses: median ${at(0.5).toFixed(2)} ms, p99 ${at(0.99).toFixed(2)} ms, longest ${at(1).toFixed(2)} ms`);
    check(at(0.99) < 8, `a tick late in the story takes under 8 ms at p99 (${at(0.99).toFixed(2)})`);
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
