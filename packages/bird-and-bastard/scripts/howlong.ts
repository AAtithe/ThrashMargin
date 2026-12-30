/**
 * How long each way in takes a person, for the figures on the lobby and in the letters. The clock and the fields are counted in ticks from a story
 * played by the scripted player; every page and question he passes is counted in words, and read at a person's pace, for the clock stands still
 * for all of them. What nobody can count is how long a person sits with the game paused to think, so that is left out and said to be.
 *
 *   npx tsx scripts/howlong.ts [seeds] [difficulty] [--short]   (short: without the whole story)
 */
import '../src/sim/allwings';
import { CHAPTERS, chapterOf, openingOf, questionOf } from '../src/sim/chapters';
import { fromEve, fromPiel } from '../src/sim/eve';
import { objectives } from '../src/sim/objectives';
import { processAction } from '../src/sim/orders';
import { PRESETS, TICKS_PER_SECOND } from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';
import { waits } from '../src/sim/tick';
import { STORY } from '../src/sim/pielbase';
import type { Difficulty, GameState } from '../src/sim/types';
import { SOUND, sagaTurn, turnFor } from './saga';
import eve from '../src/data/eve.json';
import piel from '../src/data/piel.json';

/** Words a minute, for prose with names in it; and seconds over an answer, over a page of figures, and over the guided start. */
const [WPM, CHOICE, ACCOUNT, GUIDE] = [200, 20, 20, 120];
const words = (...t: string[]) => t.join(' ').split(/\s+/).filter(Boolean).length;

interface Row { chapter: number; clock: number; field: number; read: number; asked: number; accounts: number; orders: number }
function play(s: GameState): Row[] {
  const out: Row[] = [];
  for (;;) {
    const c = chapterOf(s)!;
    const r: Row = { chapter: c.no, clock: 0, field: 0, read: words(openingOf(s), ...objectives(s).map(o => o.text), ...(s.saga!.tale?.to === c.from ? s.saga!.tale.lines.map(l => l.text) : [])), asked: 0, accounts: 0, orders: 0 };
    out.push(r);
    const memo = {};
    let last = s.accounts[s.accounts.length - 1]?.tick ?? 0;
    let asked = '';
    let day = -1;
    while (s.status === 'active') {
      const q = s.saga!.ask;
      if (q && `${c.no}/${q.id}` !== asked) { asked = `${c.no}/${q.id}`; const x = questionOf(s)!; r.asked++; r.read += words(x.title, x.text, ...x.choices.flatMap(o => [o.label, o.does])); }
      if (s.chapter.stage === 'warned' && s.chapter.choice === null) { r.asked++; r.read += 120; }
      // A page of the road, a day or two at a time: about ninety words, and a pace to choose.
      if (s.march && !s.field && s.march.day !== day) { day = s.march.day; r.read += 90; r.asked++; }
      const [at, no] = [s.field?.tick ?? 0, s.orders];
      const was = s.field;
      s = sagaTurn(s, memo, SOUND);
      if (s.field) r.field += s.field.tick - (was ? at : 0);
      r.orders += Math.max(0, s.orders - no);
      if (waits(s) || s.status !== 'active') continue;
      const t = processAction(s, { type: 'ADVANCE', ticks: 100 - (s.tick % 100) });
      if (t === s) throw new Error('the clock has stopped');
      r.clock += t.tick - s.tick;
      s = t;
      const a = s.accounts[s.accounts.length - 1]?.tick ?? 0;
      if (a > last) { last = a; r.accounts++; }
    }
    r.read += 120; // the close
    if (s.result === 'lost' || s.saga!.done || c.no === STORY) return out;
    s = processAction(s, { type: 'TURN', policy: turnFor(s) });
  }
}
const min = (r: Row, x: number) => r.clock / TICKS_PER_SECOND / 60 / x + r.field / TICKS_PER_SECOND / 60;
const still = (r: Row) => r.read / WPM + (r.asked * CHOICE + r.accounts * ACCOUNT + (r.chapter === 1 ? GUIDE : 0)) / 60;
function tell(name: string, all: Row[][]) {
  console.log(`\n${name}: ${all.length} played. Minutes at Normal, Fast, Faster; of which the clock stands still; field; questions; orders given`);
  const mean = (f: (r: Row[]) => number) => all.reduce((n, r) => n + f(r), 0) / all.length;
  const line = (label: string, of: (r: Row[]) => Row[]) => {
    const sum = (f: (r: Row) => number) => mean(r => of(r).reduce((n, x) => n + f(x), 0));
    console.log(`${label.padEnd(24)} ${[1, 2, 4].map(x => sum(r => min(r, x) + still(r)).toFixed(0).padStart(4)).join(' ')}   ${sum(still).toFixed(1).padStart(5)} ${sum(r => r.field / TICKS_PER_SECOND / 60).toFixed(1).padStart(5)} ${sum(r => r.asked).toFixed(1).padStart(5)} ${sum(r => r.orders).toFixed(0).padStart(5)}`);
  };
  for (const no of [...new Set(all.flat().map(r => r.chapter))]) line(`${no} ${CHAPTERS[no - 1].title}`, r => r.filter(x => x.chapter === no));
  line('All of it', r => r);
}
const n = Number(process.argv[2] ?? 3);
const difficulty = (process.argv[3] ?? 'gentle') as Difficulty;
const seeds = Array.from({ length: n }, (_, i) => `saga-${i}`);
tell('Bosworth, 1484', seeds.map(seed => play(fromEve(eve, { id: 'x', name: 'x', difficulty, open: false, seed, createdAt: 0 }))));
tell('Piel, 1487', seeds.map(seed => play(fromPiel(piel, { id: 'x', name: 'x', difficulty, open: false, seed, createdAt: 0 }))));
if (!process.argv.includes('--short')) tell('The Stanleys', seeds.map(seed => play(createInitialState('x', 'x', { seed, setup: { ...PRESETS.saga.setup, difficulty }, createdAt: 0 }))));
