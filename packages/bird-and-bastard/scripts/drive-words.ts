/**
 * Every count a player reads is said as a person would say it: never "1 boards". The sources are read for goods counted any other way than by
 * someOf (rules.ts), and whole years are played and every line of news, every account and every advice read for a one before a plural.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { advise } from '../src/sim/advice';
import { questionOf } from '../src/sim/chapters';
import { growTurn } from '../src/sim/plan';
import { GOODS, GOOD_NAME, PRESETS, YEAR, someOf } from '../src/sim/rules';
import { processAction } from '../src/sim/orders';
import { createInitialState } from '../src/sim/state';
import { bottlenecks, whyBuilding } from '../src/sim/why';
import type { GameState } from '../src/sim/types';
import { STEADY, playBot } from './bot';
import { playWar } from './warplay';

type Check = (ok: unknown, what: string) => void;
type Section = (name: string, fn: () => void) => void;
/** A one, and then a thing in the plural or a good that is counted by the load. "1 is", "1 was", "1 has" and the like are sound. */
const BAD = new RegExp(`(?<![\\d£.,/])\\b1 (?!(?:is|was|has|less|this|always|does|goes|comes|stands|wants|works)\\b)(?:${GOODS.map(g => GOOD_NAME[g]).join('|')}|[a-z]+[^s\\W]s)\\b`);

export function driveWords(section: Section, check: Check): void {
  section('counts of one are said as one', () => {
    for (const t of ['The packmen took 1 boards, 8 barley, 1 hay for 10s 11d.', 'It costs 1 hands.', '1 households came.']) check(BAD.test(t), `the check sees "${t}"`);
    for (const g of GOODS) check(!BAD.test(`They took ${someOf(1, g)}.`) && someOf(2, g) === `2 ${GOOD_NAME[g]}`, `one load of ${g}`);
    const src = path.join(import.meta.dirname, '../src');
    for (const f of readdirSync(src, { recursive: true }) as string[]) {
      if (!/\.tsx?$/.test(f)) continue;
      const text = readFileSync(path.join(src, f), 'utf8');
      const loose = [...text.matchAll(/\$\{[^{}]*\} \$\{GOOD_NAME\[[^`]*`/g)].map(m => m[0]).filter(m => !(f.endsWith('rules.ts') && m.startsWith('${n} ')) && !(f.endsWith('Panels.tsx') && m.startsWith('${text} ')));
      check(loose.length === 0, `${f} counts a good without someOf: ${loose[0]}`);
    }
    let read = 0;
    const said = new Set<string>();
    const hear = (t: string | undefined | null) => { if (t && !said.has(t)) { said.add(t); read++; const m = BAD.exec(t); check(!m, `"${m?.[0]}" in: ${t}`); } };
    const look = (s: GameState) => {
      for (const n of s.news) hear(n.text);
      for (const a of s.accounts) { hear(a.text); hear(a.ask); hear(a.since); hear(a.raids); for (const d of a.review?.did ?? []) hear(d.text); }
      const x = advise(s);
      if (x) for (const t of [x.title, x.why, x.cost, x.brings]) hear(t);
      for (const b of bottlenecks(s)) hear(b.text);
      for (const b of s.buildings) hear(whyBuilding(s, b).text);
      const q = questionOf(s);
      if (q) for (const t of [q.text, ...q.choices.map(c => c.does)]) hear(t);
    };
    for (let i = 0; i < 6; i++) playBot(createInitialState('id', 'Dale', { seed: `words-${i}`, setup: { ...PRESETS.story.setup, difficulty: (['gentle', 'fair', 'hard'] as const)[i % 3] }, createdAt: 1 }), 6 * YEAR, { ...STEADY }, s => { if (s.tick % 100 === 0) look(s); });
    let s = createInitialState('id', 'Dale', { seed: 'words-long', setup: PRESETS.long.setup, createdAt: 1 });
    const memo = {};
    for (let t = 0; t < 14 * YEAR; t += 100) { s = growTurn(s, memo); s = processAction(s, { type: 'ADVANCE', ticks: 100 }); look(s); }
    playWar(createInitialState('id', 'Dale', { seed: 'words-war', setup: PRESETS.houses.setup, createdAt: 1 }), 12 * YEAR, 'ready', {}, look);
    check(read > 300, `enough was read: ${read}`);
  });
}
