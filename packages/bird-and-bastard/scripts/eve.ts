/**
 * The house that Bosworth, 1484 is played in (src/sim/eve.ts), grown by the scripted player from Lady Day 1345 and kept in src/data/eve.json.
 *
 *   npx tsx scripts/eve.ts [seed] [difficulty]      grow one, and write it
 *   npx tsx scripts/eve.ts --again                  the file there is, brought up to the present schema, and the house for Piel made out of it (src/data/piel.json)
 *   npx tsx scripts/eve.ts --from <save.json>       from a save of a story at the close of a chapter, the seventh or one before it
 *
 * To be made again whenever the ground, the packing or the schema changes so that the old file will not open: scripts/drive-bosworth.ts says when.
 */
import '../src/sim/allwings';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { sweep } from '../src/sim/between';
import { GOODS } from '../src/sim/rules';
import { homesIn } from '../src/sim/growth';
import { processAction } from '../src/sim/orders';
import { packState } from '../src/sim/pack';
import { migrateState } from '../src/sim/state';
import { draft } from '../src/sim/tick';
import type { GameState } from '../src/sim/types';
import { fromEve } from '../src/sim/eve';
import { SOUND, playHeeding, playOn, playSaga } from './saga';

const args = process.argv.slice(2);
function readSave(file: string): GameState {
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  const s = migrateState(raw.state ?? raw);
  return s.saga!.chapter < 7 ? playOn(s, SOUND, undefined, 7).s : s;
}
/** What nobody will look back at: old news and accounts, the reeve's notes, and the years between. It is a quarter day's morning, and nobody has gone out yet: what was on the paths is in the hall. */
const bare = (from: GameState): GameState => { const d = draft(from); delete d.year; sweep(d); for (const r of d.roads) r.w0 = 0; for (const b of d.buildings) b.w0 = 0; return { ...d, news: [], accounts: [], idle: [], orders: 0 }; };
const EVE = new URL('../src/data/eve.json', import.meta.url);
function write(from: GameState, to: URL, news: string): string {
  let s = bare(from);
  s = { ...s, id: '', name: '', saga: { ...s.saga!, tale: null }, realm: { ...s.realm!, houses: s.realm!.houses.map(h => ({ ...h, memo: {}, dale: bare(h.dale) })) } };
  s.news = [{ tick: s.tick, text: news, tone: 'plain' }];
  const text = JSON.stringify(packState(s));
  mkdirSync(new URL('../src/data', import.meta.url), { recursive: true });
  writeFileSync(to, text);
  console.log(`${homesIn(s)} households, ${s.holds!.length} manors: ${text.length} bytes, ${gzipSync(text).length} compressed`);
  return text;
}
if (args[0] === '--again') writeFileSync(EVE, JSON.stringify(packState(migrateState(JSON.parse(readFileSync(EVE, 'utf8'))))));
else {
  let s: GameState = args[0] === '--from' ? readSave(args[1]) : playSaga(args[0] ?? 'eve', args[1] ?? 'fair', SOUND, undefined, 7).s;
  if (s.saga!.chapter === 7) s = processAction(s.saga!.done ? { ...s, saga: { ...s.saga!, done: false } } : s, { type: 'TURN', policy: 'save' });
  if (s.saga!.chapter !== 8) throw new Error('that story has no eighth chapter to begin');
  write(s, EVE, 'It is Lady Day, 1484. The house is yours, with everything that was done to it in a hundred and thirty-nine years.');
}
// And the same house after Bosworth, which it stayed away from, on the first morning of Piel.
// It was run by the one decision for that year and a half, so that there is no row of things left undone in it.
let p = playHeeding(fromEve(JSON.parse(readFileSync(EVE, 'utf8')), { id: '', name: '', difficulty: 'fair', open: false, seed: 'eve', createdAt: 0 }), 8, undefined, undefined, undefined, undefined, 'stay').s;
p = processAction(p, { type: 'CODA' });
if (!p.saga!.coda) throw new Error('that house did not come to Piel');
// Nothing standing with the packmen: whoever comes to the house says for himself what is bought.
for (const g of GOODS) p.trade[g] = { ...p.trade[g], buy: 0 };
write(p, new URL('../src/data/piel.json', import.meta.url), 'It is Michaelmas, 1485. There has been a battle in Leicestershire, and nobody from here went to see it.');
