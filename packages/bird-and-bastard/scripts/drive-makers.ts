/**
 * The ground is frozen (src/sim/makers.ts): everything the first maker makes is held by its sums, and a second can be added beside it without closing one save. The second here is
 * a pretence, known to nobody but this file.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { landOf } from '../src/sim/growth';
import { divide, manorsOf } from '../src/sim/land';
import { FIRST, MAKERS, NEWEST, makerName } from '../src/sim/makers';
import { buildMap, checksum, mapFor, mapOf } from '../src/sim/maps';
import { processAction } from '../src/sim/orders';
import { packState } from '../src/sim/pack';
import { PRESETS } from '../src/sim/rules';
import { createInitialState, isCurrentShape, migrateState } from '../src/sim/state';
import type { GameState, MapSize } from '../src/sim/types';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;

const SIZES: readonly MapSize[] = ['hamlet', 'dale', 'wide', 'houses', 'lakes'];
const SEEDS = ['g0', 'g1', 'g2', 'austhwaite', 'late'];
const hash = (text: string): number => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h | 0; };
/** Everything of a ground that a save leans on, and not only what is in its sum: the outcrops, the seats, the tide and the river. */
const ground = (seed: string, size: MapSize, maker?: string): number => {
  const m = mapFor(seed, size, maker);
  return hash([m.sum, checksum(m), m.w, m.h, m.hall, m.seats, m.rocks, m.river, m.trees, (m.salt ?? []).map(Number).join('')].join('|'));
};
/** How it is held: whose each node is, what each manor is called and is worth, and when it opens. */
const held = (seed: string, size: MapSize, maker?: string): number => {
  const l = manorsOf({ seed, setup: { ...PRESETS.saga.setup, size, maker } });
  return hash(`${l.of.join()}|${l.manors.map(x => [x.id, x.name, x.at, x.beside, x.worth, x.doubt, x.seat, x.first, x.opens ?? ''].join('/')).join()}`);
};
/** The first maker's work, for good. If one of these moves, saves that people have will not open, or will open on ground that is not theirs. There is no recording them anew: put it back, and add a maker. */
const MADE: Record<string, number[]> = {
  hamlet: [1803583405, -812756096, -972671286, -1429040836, 714763491],
  dale: [1475268234, -1224925081, -681994239, -171554151, 1787592499],
  wide: [-1954772990, -406512647, -1029753059, 1890578224, 1443861447],
  houses: [-241558874, -2002862128, -773898986, 197983865, 158886449],
  lakes: [445199071],
};
const HELD: Record<string, number[]> = {
  houses: [-569346731, -173403582, -233560777, -2079699932, -503248413],
  lakes: [410543561, 1160718044, -1735096750, -678744509, -521078805],
};

export function driveMakers(section: Section, check: Check, HOUSES: unknown): void {
  section('the ground: the first maker’s work, for good', () => {
    const made = Object.fromEntries(SIZES.map(z => [z, (z === 'lakes' ? ['x'] : SEEDS).map(q => ground(q, z))]));
    const land = Object.fromEntries((['houses', 'lakes'] as const).map(z => [z, SEEDS.map(q => held(q, z))]));
    for (const z of SIZES) check(isDeepStrictEqual(made[z], MADE[z]), `${z}: ${JSON.stringify(made[z])}`);
    for (const z of ['houses', 'lakes']) check(isDeepStrictEqual(land[z], HELD[z]), `${z} is held as it was: ${JSON.stringify(land[z])}`);
    check(MAKERS[FIRST] && NEWEST in MAKERS, 'there is a first maker, and a newest');
  });

  section('the ground: a second maker beside the first', () => {
    const open = (s: GameState) => { const t = migrateState(JSON.parse(JSON.stringify(packState(s)))); return isCurrentShape(t) ? t : null; };
    const run = (s: GameState, n: number): GameState => { for (let i = 0; i < n; i++) s = processAction(s, { type: 'ADVANCE', ticks: 50 }); return s; };
    const looks = path.join(import.meta.dirname, 'look');
    const saves = ['s_big', 's_sum', 's_v3', 'lk_big', 'war_peace', 'war_siege'].map(f => [f, JSON.parse(gunzipSync(readFileSync(path.join(looks, `${f}.json.gz`))).toString()) as unknown] as const);
    const story = JSON.parse(gunzipSync(readFileSync(path.join(looks, 'saga_story.json.gz'))).toString()) as Record<string, unknown>;
    const all = [...saves, ...Object.entries(story).filter(([k]) => /mid|terms/.test(k))];
    const opened = () => all.map(([f, raw]) => { const s = migrateState(raw); check(isCurrentShape(s), `${f} opens`); return s; });
    const begin = (setup: unknown, maker?: string) => createInitialState('id', 'Dale', { seed: 'two', setup, createdAt: 1, maker });
    const setups: [string, unknown][] = [['a hamlet', PRESETS.story.setup], ['four houses', HOUSES], ['the story', PRESETS.saga.setup]];

    // Before there is a second: what each save comes to, and what each new game does.
    const was = opened().map(s => JSON.stringify(s.status === 'active' ? run(s, 4) : s));
    const played = setups.map(([, u]) => JSON.stringify(run(begin(u), 12)));
    for (const [name, u] of setups) {
      const s = begin(u);
      check(s.setup.maker === NEWEST && (!s.realm || s.realm.houses.every(h => h.dale.setup.maker === NEWEST)), `${name}: a new game names its maker, and so do its neighbours`);
      // One from before there were names.
      const bare = structuredClone(s);
      for (const d of [bare, ...(bare.realm?.houses.map(h => h.dale) ?? [])]) delete d.setup.maker;
      const t = open(bare);
      check(t && t.setup.maker === undefined && makerName(t.setup) === FIRST && mapOf(t) === mapFor('two', s.setup.size, FIRST), `${name}: a save without the name is the first maker’s`);
      const named = (d: GameState): GameState => ({ ...d, setup: { ...d.setup, maker: FIRST }, realm: d.realm && { ...d.realm, houses: d.realm.houses.map(h => ({ ...h, dale: named(h.dale) })) } });
      check(isDeepStrictEqual(named(run(t!, 12)), named(run(s, 12))), `${name}: and plays the same`);
    }

    // The second: other ground for the same seed, the Western Lakes with it, and the manors divided from the other end.
    try {
      MAKERS.pretend = {
        map: (seed, size) => {
          if (size !== 'lakes') return buildMap(`${seed}, again`, size);
          const m = mapFor(seed, size, FIRST);
          const n = { ...m, trees: [...m.trees].map((c, i) => (c === '1' && i % 3 ? '1' : '0')).join('') };
          return { ...n, sum: checksum(n) };
        },
        land: (m, size, seed) => { const l = size === 'lakes' ? MAKERS[FIRST].land(m, size, seed) : divide(m, seed ^ 99); return { ...l, manors: l.manors.map(x => ({ ...x, doubt: 20 - x.doubt })) }; },
      };
      for (const size of SIZES) {
        check(mapFor('two', size, 'pretend').sum !== mapFor('two', size, FIRST).sum && mapFor('two', size, undefined) === mapFor('two', size, FIRST), `${size}: the same seed on two grounds`);
      }
      check(held('two', 'houses', 'pretend') !== held('two', 'houses') && held('two', 'lakes', 'pretend') !== held('two', 'lakes'), 'and the manors are the second’s own');
      // Every save there was opens and goes on as it did, and new games on either are played side by side and never take each other’s ground.
      const now = opened().map(s => JSON.stringify(s.status === 'active' ? run(s, 4) : s));
      check(now.every((t, i) => t === was[i]), 'every save made before the second goes on as it did');
      setups.forEach(([name, u], i) => {
        let a = begin(u);
        let b = begin(u, 'pretend');
        check(a.mapSum !== b.mapSum && b.setup.maker === 'pretend' && landOf(a).trees !== landOf(b).trees, `${name}: a new game on each`);
        const alone = JSON.stringify(run(b, 12));
        for (let k = 0; k < 12; k++) { a = run(a, 1); b = run(b, 1); }
        check(JSON.stringify(a) === played[i] && JSON.stringify(b) === alone, `${name}: played turn about, each is as it is alone`);
        const back = open(b);
        check(back && isDeepStrictEqual(back, b) && isDeepStrictEqual(run(back, 4), run(b, 4)), `${name}: the second’s save opens on the second’s ground`);
        check(!isCurrentShape({ ...b, setup: { ...b.setup, maker: FIRST } }) && !isCurrentShape({ ...a, setup: { ...a.setup, maker: 'pretend' } }), `${name}: and on nobody else’s`);
      });
      const last = begin(PRESETS.saga.setup, 'pretend');
      delete MAKERS.pretend;
      const later = migrateState(JSON.parse(JSON.stringify(packState({ ...last, setup: { ...last.setup, maker: FIRST } }))));
      check(!isCurrentShape(last) && !isCurrentShape({ ...later, setup: { ...later.setup, maker: 'pretend' } }) && !isCurrentShape(migrateState({ ...JSON.parse(JSON.stringify(last)), packed: 1 })), 'a save by a maker this build has not got is refused, and nothing falls over');
      for (const maker of ['__proto__', 'constructor', '', 7, null]) check(!isCurrentShape({ ...begin(PRESETS.story.setup), setup: { ...PRESETS.story.setup, maker } }), `${String(maker)} is nobody’s name`);
    } finally { delete MAKERS.pretend; }
    check(opened().every((s, i) => JSON.stringify(s.status === 'active' ? run(s, 4) : s) === was[i]), 'and with it gone again nothing is left of it');
  });
}
