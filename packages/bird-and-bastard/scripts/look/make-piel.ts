/**
 * Makes the day that scripts/tours/bird-piel.cjs and check:ui open, from Piel by itself (sim/eve.ts) played by the rules, in piel_days.json.gz: the landing, as it is heard of, and the last page
 * of a house that sold them corn. Everything between the two the tour comes to by the rules, in the page.
 *   npx tsx scripts/look/make-piel.ts
 */
import '../../src/sim/allwings';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fromPiel, loadPiel } from '../../src/sim/eve';
import { packState } from '../../src/sim/pack';
import { SOUND, playChapter } from '../saga';
import { LANDED, landing } from '../../src/sim/pielbase';

(async () => {
  const { processAction } = await import('../../src/sim/orders');
  const raw = await loadPiel();
  let s;
  // A summer with nobody at the door: riders have a tour of their own (bird-levy).
  for (let i = 0; ; i++) {
    s = playChapter(fromPiel(raw, { id: 'piel', name: 'The summer of 1487', difficulty: 'gentle', open: false, seed: `tour${i}`, createdAt: 0 }), {}, { ...SOUND, piel: 'shut' }, undefined, LANDED - 1);
    while (!landing(s)) s = processAction(s, { type: 'ADVANCE', ticks: 1 });
    // And one whose ford is held by the captain, which is the first ending the tour looks for.
    let f = processAction(s, { type: 'LANDING', hide: 0 });
    while (!f.saga!.ask) f = processAction(f, { type: 'ADVANCE', ticks: 20 });
    f = processAction(processAction(f, { type: 'ANSWER', ask: 'asked', choice: 'hold' }), { type: 'HAND_OVER' });
    while (f.field!.won === null) f = processAction(f, { type: 'FIGHT', ticks: 600 });
    if (!s.war!.bands.length && !s.war!.sieges.length && f.field!.won === 0) break;
  }
  const end = playChapter(s, {}, { ...SOUND, piel: 'paid' });
  if (end.saga!.coda!.end !== 'paid') throw new Error(`it ended ${end.saga!.coda!.end}`);
  const out = path.join(path.dirname(process.argv[1]), 'piel_days.json.gz');
  writeFileSync(out, gzipSync(JSON.stringify({ landing: packState({ ...s, id: 'days-landing' }), close: packState({ ...end, id: 'days-close' }) })));
  console.log('landing', s.tick, s.guard?.men, s.war?.bands.length);
})();
