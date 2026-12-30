/**
 * Makes the saves the screens of the seven chapters are looked at with, from one story played through by the scripted player
 * (scripts/saga.ts), with real orders, real answers and real years between:
 *   npx tsx scripts/look/make-story.ts <folder> [seed] [difficulty]     every opening, question, death and close, each a file
 *   npx tsx scripts/look/make-story.ts                                   the few that scripts/tours/bird-saga.cjs opens, in saga_story.json.gz
 */
import '../../src/sim/allwings';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { packState } from '../../src/sim/pack';
import { processAction } from '../../src/sim/orders';
import { PRESETS } from '../../src/sim/rules';
import { createInitialState } from '../../src/sim/state';
import { waits } from '../../src/sim/tick';
import type { GameState, Memo, Policy } from '../../src/sim/types';
import { sagaTurn } from '../saga';

const [dir, seed = 'saga-1', difficulty = 'gentle'] = process.argv.slice(2);
/** What the tour opens: a question with a thing refused or paid for, the closes on either side of the long gaps and the short one, and a day in the sixth and seventh. */
const KEEP = ['1-close', '2-ask-terms', '2-close', '3-death', '5-close', '6-mid', '7-mid', '7-close'];
const TURNS: readonly Policy[] = ['plant', 'save', 'arm', 'plant', 'save', 'arm'];
const found: [string, GameState][] = [];
const note = (name: string, s: GameState) => { found.push([name, s]); if (dir) writeFileSync(path.join(dir, `${name}.json.gz`), gzipSync(JSON.stringify(packState({ ...s, id: `story-${name}` })))); };
if (dir) mkdirSync(dir, { recursive: true });

let s = createInitialState('story', 'The Stanleys', { seed, setup: { ...PRESETS.saga.setup, difficulty: difficulty as 'gentle' }, createdAt: 0 });
for (;;) {
  const no = s.saga!.chapter;
  note(`${no}-open`, s);
  const memo: Memo = {};
  const half = s.tick + 7200;
  let heads = s.family!.heads.length;
  while (s.status === 'active') {
    if (s.family!.heads.length > heads) { heads = s.family!.heads.length; note(`${no}-death`, s); }
    if (s.saga!.ask) note(`${no}-ask-${s.saga!.ask.id}`, s);
    else if (waits(s)) note(`${no}-ask-pestilence`, s);
    else if (s.tick === half) note(`${no}-mid`, s);
    s = sagaTurn(s, memo);
    if (waits(s) || s.status !== 'active') continue;
    s = processAction(s, { type: 'ADVANCE', ticks: 100 - (s.tick % 100) });
  }
  note(`${no}-close`, s);
  if (s.result === 'lost' || s.saga!.done) break;
  s = processAction(s, { type: 'TURN', policy: TURNS[no - 1] });
}
if (!dir) {
  const out = Object.fromEntries(found.filter(([n]) => KEEP.includes(n)).map(([n, x]) => [n, packState({ ...x, id: `story-${n}` })]));
  if (Object.keys(out).length < KEEP.length) throw new Error(`this story had no ${KEEP.filter(k => !(k in out)).join(', ')}`);
  writeFileSync(path.join(__dirname, 'saga_story.json.gz'), gzipSync(JSON.stringify(out), { level: 9 }));
}
console.log(found.map(([n]) => n).join(' '));
