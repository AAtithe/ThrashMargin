/**
 * The house that Bosworth, 1484 is played in (src/sim/eve.ts), grown by the scripted player from Lady Day 1345 and kept in src/data/eve.json.
 *
 *   npx tsx scripts/eve.ts [seed] [difficulty]      grow one, and write it
 *   npx tsx scripts/eve.ts --from <save.json>       from a save of a story whose seventh chapter has closed
 *
 * To be made again whenever the ground, the packing or the schema changes so that the old file will not open: scripts/drive-bosworth.ts says when.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { homesIn } from '../src/sim/growth';
import { processAction } from '../src/sim/orders';
import { packState } from '../src/sim/pack';
import { migrateState } from '../src/sim/state';
import type { GameState } from '../src/sim/types';
import { SOUND, playSaga } from './saga';

const args = process.argv.slice(2);
let s: GameState = args[0] === '--from' ? migrateState(JSON.parse(readFileSync(args[1], 'utf8'))) : playSaga(args[0] ?? 'eve', args[1] ?? 'fair', SOUND, undefined, 7).s;
if (s.saga!.chapter === 7) s = processAction(s.saga!.done ? { ...s, saga: { ...s.saga!, done: false } } : s, { type: 'TURN', policy: 'save' });
if (s.saga!.chapter !== 8) throw new Error('that story has no eighth chapter to begin');
/** What nobody will look back at: old news and accounts, the reeve's notes, and the years between. */
const bare = (d: GameState): GameState => { const { year: _, ...e } = d; return { ...e, news: [], accounts: [], idle: [], orders: 0 }; };
s = bare(s);
s = { ...s, id: '', name: '', saga: { ...s.saga!, tale: null }, realm: { ...s.realm!, houses: s.realm!.houses.map(h => ({ ...h, memo: {}, dale: bare(h.dale) })) } };
s.news = [{ tick: s.tick, text: 'It is Lady Day, 1484. The house is yours, with everything that was done to it in a hundred and thirty-nine years.', tone: 'plain' }];
const text = JSON.stringify(packState(s));
mkdirSync(new URL('../src/data', import.meta.url), { recursive: true });
writeFileSync(new URL('../src/data/eve.json', import.meta.url), text);
console.log(`${homesIn(s)} households, ${s.holds!.length} manors: ${text.length} bytes, ${gzipSync(text).length} compressed`);
