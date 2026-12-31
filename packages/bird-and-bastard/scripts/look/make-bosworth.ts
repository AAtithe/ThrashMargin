/**
 * Makes the days of 1485 that scripts/tours/bird-bosworth.cjs opens, from Bosworth by itself (sim/eve.ts) played by the rules, in bosworth_days.json.gz:
 * the muster as it is called, the field before its first tick, the field when it is over, and Michaelmas.
 *   npx tsx scripts/look/make-bosworth.ts
 */
import '../../src/sim/allwings';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { musterOf, mustering } from '../../src/sim/bosworth';
import { answerRefusal, questionOf } from '../../src/sim/chapters';
import { fromEve, loadEve } from '../../src/sim/eve';
import { processAction, refusal } from '../../src/sim/orders';
import { packState } from '../../src/sim/pack';
import type { GameAction, GameState } from '../../src/sim/types';

(async () => {
  let s: GameState = fromEve(await loadEve(), { id: 'days', name: 'The summer of 1485', difficulty: 'gentle', open: false, seed: 'tour', createdAt: 0 });
  const out: Record<string, unknown> = {};
  const keep = (name: string) => { out[name] = packState({ ...s, id: `days-${name}` }); console.log(name, s.tick); };
  const give = (a: GameAction) => { const no = refusal(s, a); if (no) throw new Error(`${a.type}: ${no}`); s = processAction(s, a); };
  /** A little further on: a question answered with the first answer that is allowed, or the clock. */
  const on = () => {
    const ask = s.saga!.ask;
    if (ask) give({ type: 'ANSWER', ask: ask.id, choice: questionOf(s)!.choices.find(c => !answerRefusal(s, ask.id, c.id))!.id });
    else give({ type: 'ADVANCE', ticks: 100 - (s.tick % 100) });
  };
  while (!mustering(s)) on();
  keep('muster');
  const send = [];
  for (const [arm, men, most] of [['bill', 16, 2], ['bow', 16, 2], ['arms', 8, 1]] as const) for (const r of musterOf(s).rows.filter(x => x.arm === arm && x.most >= men).slice(0, most)) send.push({ manor: r.manor, arm, men });
  give({ type: 'MUSTER', send });
  while (!s.field) if (s.saga!.ask) on(); else give({ type: 'MARCH', pace: 'steady' });
  keep('field');
  give({ type: 'FIELD', order: { do: 'cause', side: 0 } });
  give({ type: 'HAND_OVER' });
  while (s.field && s.field.won === null) give({ type: 'FIGHT', ticks: 600 });
  keep('over');
  give({ type: 'LEAVE' });
  while (s.status === 'active') on();
  keep('last');
  writeFileSync(path.join(__dirname, 'bosworth_days.json.gz'), gzipSync(JSON.stringify(out), { level: 9 }));
})();
