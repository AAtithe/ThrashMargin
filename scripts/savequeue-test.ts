// The browser save queue (shared/portal/client/saveQueue.ts) against a fake, slow server. Run by
// scripts/check.sh: rapid saves must never trip a false conflict, and a real one must stop saving.
import { createSaver, type SaveOutcome } from '../shared/portal/client/saveQueue';
import { readJson, serverFailure } from '../shared/portal/client/apiReply';
let fails = 0; const ok = (c: unknown, m: string) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
// A fake server holding one game's version, with a slow response.
let serverVersion = 0; let concurrent = 0; let maxConcurrent = 0; const sent: number[] = [];
(globalThis as any).fetch = async (_url: string, init: any) => {
  concurrent++; maxConcurrent = Math.max(maxConcurrent, concurrent);
  const body = JSON.parse(init.body); sent.push(body.state.n);
  await new Promise(r => setTimeout(r, 20));
  concurrent--;
  if (body.version !== undefined && body.version !== serverVersion) return { ok: false, status: 409, json: async () => ({}) };
  serverVersion++;
  return { ok: true, status: 200, json: async () => ({ version: serverVersion }) };
};
(async () => {
  const outcomes: SaveOutcome[] = [];
  const s = createSaver('/api/x', () => ({}), o => outcomes.push(o));
  s.reset('g1', 0);
  for (let n = 1; n <= 50; n++) { s.save('g1', { n }); await new Promise(r => setTimeout(r, 2)); }
  await new Promise(r => setTimeout(r, 400));
  ok(maxConcurrent === 1, 'never more than one save in flight');
  ok(!outcomes.includes('conflict'), 'fifty rapid saves: no false conflict');
  ok(sent[sent.length - 1] === 50, 'the last state sent is the latest one');
  ok(sent.length < 50, `intermediate states coalesced (${sent.length} requests for 50 moves)`);
  // Another tab saves behind our back.
  serverVersion += 1;
  s.save('g1', { n: 51 }); await new Promise(r => setTimeout(r, 60));
  ok(outcomes[outcomes.length - 1] === 'conflict', 'a newer save elsewhere is reported as a conflict');
  const before = sent.length; s.save('g1', { n: 52 }); await new Promise(r => setTimeout(r, 60));
  ok(sent.length === before, 'after a conflict this tab stops saving');
  s.reset('g1', serverVersion); s.save('g1', { n: 53 }); await new Promise(r => setTimeout(r, 60));
  ok(outcomes[outcomes.length - 1] === 'saved', 'after reloading (reset) it saves again');
  // The options, which a game asks for and the others never see.
  {
    const got: string[] = []; const left: number[] = []; let lose = true; let row = { version: 0, n: 0 };
    const real = globalThis.fetch;
    (globalThis as any).fetch = async (_u: string, init: any) => {
      const b = JSON.parse(init.body);
      if (b.state.n === 9) return new Promise((_, no) => init.signal.addEventListener('abort', () => no(new Error('aborted'))));
      if (b.version !== row.version) return { ok: false, status: 409, json: async () => ({}) };
      row = { version: row.version + 1, n: b.state.n };
      if (lose) { lose = false; throw new Error('the reply is lost'); }
      return { ok: true, status: 200, json: async () => ({ version: row.version }) };
    };
    const t = createSaver('/api/x', () => ({}), (o, _id, status) => got.push(`${o}${status ?? ''}`), {
      limitMs: 60, slowMs: 20, onSlow: () => got.push('slow'), onSend: (_id, st: any) => left.push(st.n),
      settle: async (_id, st: any) => (left.includes(row.n) ? { version: row.version, stored: row.n === st.n } : null),
    });
    const rest = () => new Promise(r => setTimeout(r, 120));
    t.reset('g', 0); t.save('g', { n: 1 }); await rest();
    t.save('g', { n: 2 }); await rest();
    ok(got.join() === 'failed,saved200' && row.n === 2 && row.version === 2, `options: a save whose reply was lost is not a conflict (${got.join()})`);
    got.length = 0; t.save('g', { n: 9 }); await new Promise(r => setTimeout(r, 30)); t.save('g', { n: 10 }); await rest();
    ok(got.join() === 'slow,failed,saved200' && row.n === 10, `options: a save that hangs is told of, given up, and the next goes (${got.join()})`);
    got.length = 0; row = { version: 9, n: 777 }; t.save('g', { n: 11 }); await rest();
    ok(got.join() === 'conflict409' && row.n === 777, 'options: a save by somebody else is still a conflict, and is not written over');
    (globalThis as any).fetch = real;
  }
  // Reading replies (shared/portal/client/apiReply.ts): a platform error page is a server failure,
  // not something to throw on and report as a network error.
  const reply = (status: number, body: string) => new Response(body, { status });
  ok((await readJson(reply(201, '{"gameId":"g"}')))?.gameId === 'g', 'reply: JSON body read');
  ok((await readJson(reply(500, '{"message":"Server error"}')))?.message === 'Server error', 'reply: JSON error body read');
  ok((await readJson(reply(500, 'A server error has occurred\n\nFUNCTION_INVOCATION_FAILED'))) === null, 'reply: plain-text crash page is null, not a throw');
  ok((await readJson(reply(504, ''))) === null, 'reply: empty timeout body is null');
  ok((await readJson(reply(200, '"text"'))) === null, 'reply: JSON that is not an object is null');
  ok(serverFailure('starting the voyage', reply(504, '')).includes('error 504'), 'reply: failure message names the status');
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
