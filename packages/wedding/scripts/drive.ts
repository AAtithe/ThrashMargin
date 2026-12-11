/**
 * The wedding planner's harness: `npm run drive --workspace=packages/wedding` (in `npm run check`).
 *
 * 1. The plan's rules (shared/plan.ts): every refusal, every clean-up, reference equality on a
 *    no-op, the item cap, undo by inverse, the templates, the sums the screens show, and dates.
 * 2. Two browsers editing one plan at once (src/sync.ts) against an in-memory server that applies
 *    operations exactly as api/game/index.ts does, through dropped connections, an expired sign-in
 *    and a refused change. Both must end showing the same plan, with every edit from both kept.
 */
import {
  applyOps, budgetTotals, cleanItem, DEFAULT_CAP, COLLECTIONS, daysBetween, emptyPlan, EVENTS, headcounts, inverseOf, MAX_ITEMS, MAX_OPS,
  normalisePlan, parseOps, PLAN_TEMPLATE, templateBudgetOps, templateTaskOps, type Op, type Plan,
} from '../shared/plan';

let passed = 0;
let failed = 0;
function ok(cond: unknown, what: string) {
  if (cond) passed++;
  else {
    failed++;
    console.error('FAIL', what);
  }
}
/** Equal as data: object key order is ignored, since a deleted-then-restored item comes back last. */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon((v as Record<string, unknown>)[k])])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

// ---------------------------------------------------------------------------------------------
// 1. Rules

{
  const refusals: [unknown, string][] = [
    [undefined, 'no ops'], [[], 'empty ops'], ['x', 'not a list'],
    [Array.from({ length: MAX_OPS + 1 }, (_, i) => ({ op: 'del', col: 'tasks', id: `t${i}` })), 'too many ops'],
    [[{ op: 'put', col: 'nope', id: 'a', item: {} }], 'unknown collection'],
    [[{ op: 'put', col: '__proto__', id: 'a', item: {} }], 'prototype as collection'],
    [[{ op: 'put', col: 'tasks', id: 'a b', item: {} }], 'id with a space'],
    [[{ op: 'put', col: 'tasks', id: '', item: {} }], 'empty id'],
    [[{ op: 'put', col: 'tasks', id: 'x'.repeat(41), item: {} }], 'id too long'],
    [[{ op: 'put', col: 'tasks', id: 7, item: {} }], 'numeric id'],
    [[{ op: 'put', col: 'tasks', id: 'a' }], 'put without item'],
    [[{ op: 'put', col: 'tasks', id: 'a', item: [] }], 'array item'],
    [[{ op: 'put', col: 'tasks', id: 'a', item: { t: 'x'.repeat(5000) } }], 'item too large'],
    [[{ op: 'move', col: 'tasks', id: 'a' }], 'unknown op'],
    [[null], 'null op'],
  ];
  for (const [raw, what] of refusals) ok(typeof parseOps(raw) === 'string', `parseOps refuses: ${what}`);
  const good = parseOps([{ op: 'put', col: 'tasks', id: 'a-1_B', item: { t: 'x' }, extra: 1 }, { op: 'del', col: 'guests', id: 'g' }]);
  ok(Array.isArray(good) && good.length === 2 && !('extra' in good[0]), 'parseOps accepts and strips extra fields');
}

{
  const p0 = emptyPlan();
  ok(applyOps(p0, [{ op: 'del', col: 'tasks', id: 'missing' }]) === p0, 'deleting nothing returns the same plan');
  const p1 = applyOps(p0, [{ op: 'put', col: 'tasks', id: 'a', item: { t: 'Book venue', due: '2027-02-15', who: 'Tom', done: true } }])!;
  ok(p1 !== p0 && p0.tasks.a === undefined, 'a put makes a new plan and leaves the old one alone');
  ok(p1.guests === p0.guests, 'untouched collections are shared, not copied');
  ok(same(p1.tasks.a, { t: 'Book venue', due: '2027-02-15', who: 'Tom', done: true, notes: '' }), 'a task is stored with every field');
  const p2 = applyOps(p1, [{ op: 'del', col: 'tasks', id: 'a' }])!;
  ok(Object.keys(p2.tasks).length === 0 && Object.keys(p1.tasks).length === 1, 'a delete removes only from the new plan');

  // Clean-up: every field forced to its type and range.
  const t = cleanItem('tasks', { t: 42, due: '13/08/2027', who: 'Bob', done: 'yes', notes: null, junk: 1 });
  ok(same(t, { t: '42', due: '', who: 'Both', done: false, notes: '' }), 'task fields coerced');
  const g = cleanItem('guests', { name: 'Ann', side: 'Angelina', n: 99, ev: { sat: true, fri: 'yes', zzz: true }, rsvp: 'Maybe', diet: 'Vegan' });
  ok(same(g, { name: 'Ann', side: 'Angelina', n: 20, ev: { reg: false, fri: false, sat: true, sun: false }, rsvp: 'Awaiting', diet: 'Vegan' }), 'guest fields coerced and capped');
  ok((cleanItem('guests', { n: 0 }) as { n: number }).n === 1, 'a guest is at least one person');
  const b = cleanItem('budget', { cat: 'Venue', est: '12000.456', act: -5, paid: 'x' });
  ok(same(b, { cat: 'Venue', sup: '', est: 12000.46, act: 0, paid: 0, fd: false, ev: 'all' }), 'money is rounded to pence and never negative');
  ok(same(cleanItem('budget', { cat: 'Bar', fd: true, ev: 'sat' }), { cat: 'Bar', sup: '', est: 0, act: 0, paid: 0, fd: true, ev: 'sat' }), 'a food and drink line keeps its flag and its day');
  ok(same(cleanItem('budget', { fd: 'yes', ev: 'mon' }), { cat: '', sup: '', est: 0, act: 0, paid: 0, fd: false, ev: 'all' }), 'a junk flag or day is refused');
  ok((cleanItem('budget', { est: Infinity }) as { est: number }).est === 0, 'infinite money is refused');
  ok((cleanItem('suppliers', { st: 'Booked' }) as { st: string }).st === 'Booked', 'a supplier status is kept');
  ok((cleanItem('suppliers', { st: 'Sacked' }) as { st: string }).st === 'Researching', 'an unknown supplier status falls back');
  ok(same(cleanItem('settings', { target: 30000, title: 'Tom and Angelina' }), { target: 30000, title: 'Tom and Angelina' }), 'settings kept');

  // Normalising a stored or junk plan.
  ok(same(normalisePlan(null), emptyPlan()) && same(normalisePlan('x'), emptyPlan()), 'junk reads as an empty plan');
  const n = normalisePlan({ tasks: { ok: { t: 'A' }, 'bad id': { t: 'B' }, arr: [1] }, guests: 5, evil: { a: 1 } });
  ok(Object.keys(n.tasks).join() === 'ok' && !('evil' in n) && same(n.guests, {}), 'normalise keeps only valid ids, items and lists');

  // The cap.
  const many: Op[] = Array.from({ length: MAX_ITEMS }, (_, i) => ({ op: 'put', col: 'guests', id: `g${i}`, item: { name: `G${i}` } }));
  let full = emptyPlan();
  for (let i = 0; i < many.length; i += MAX_OPS) full = applyOps(full, many.slice(i, i + MAX_OPS))!;
  ok(Object.keys(full.guests).length === MAX_ITEMS, 'a list fills to the cap');
  ok(applyOps(full, [{ op: 'put', col: 'guests', id: 'one-more', item: {} }]) === null, 'one past the cap is refused');
  ok(applyOps(full, [{ op: 'put', col: 'guests', id: 'g0', item: { name: 'Renamed' } }]) !== null, 'editing at the cap is allowed');
}

{
  // Undo by inverse, over a random history.
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let round = 0; round < 200; round++) {
    let p: Plan = normalisePlan({ tasks: { a: { t: 'A' }, b: { t: 'B' } }, guests: { g: { name: 'G' } } });
    const history: { before: Plan; inv: Op[] }[] = [];
    for (let i = 0; i < 12; i++) {
      const col = COLLECTIONS[Math.floor(rnd() * 4)];
      const id = ['a', 'b', 'c', 'g'][Math.floor(rnd() * 4)];
      const op: Op = rnd() < 0.3 ? { op: 'del', col, id } : { op: 'put', col, id, item: { t: `x${i}`, name: `n${i}`, cat: `c${i}` } };
      const inv = [inverseOf(p, op)];
      history.push({ before: p, inv });
      p = applyOps(p, [op])!;
    }
    while (history.length) {
      const h = history.pop()!;
      p = applyOps(p, h.inv)!;
      ok(same(p, h.before), `undo restores the plan exactly (round ${round})`);
    }
  }
}

{
  const ops = templateTaskOps();
  ok(ops.length === PLAN_TEMPLATE.length && ops.length === 35, 'the recommended plan has 35 tasks');
  const once = applyOps(emptyPlan(), ops)!;
  const twice = applyOps(once, ops)!;
  ok(same(once, twice), 'loading the plan twice adds nothing twice');
  ok(Object.values(once.tasks).every(t => /^\d{4}-\d{2}-\d{2}$/.test(t.due) && t.who === 'Both' && !t.done), 'every template task has a date');
  const dues = PLAN_TEMPLATE.map(x => x[0]);
  ok(dues.every((d, i) => i === 0 || dues[i - 1] <= d), 'the template is in date order');
  ok(dues.includes('2027-07-15') && daysBetween('2027-07-15', '2027-08-13') - 1 === 28, 'the last notice day leaves 28 clear days before 13 August');
  const tb = applyOps(emptyPlan(), templateBudgetOps())!;
  const tl = Object.values(tb.budget);
  ok(tb.budget['line-00'].cat.includes('Long Orchard') && tb.budget['line-00'].ev === 'sat', 'the split opens with The Long Orchard on the Saturday');
  ok(tl.filter(l => !l.fd).reduce((a, l) => a + l.est, 0) === DEFAULT_CAP && DEFAULT_CAP === 20_000, 'the split allocates exactly £20,000 before food and drink');
  ok(tl.some(l => l.fd) && tl.filter(l => l.fd).every(l => l.est === 0), 'food and drink lines load unpriced, outside the cap');
  ok(EVENTS.find(e => e.key === 'sat')!.place === 'The Long Orchard', 'the big day is at The Long Orchard');
  ok(!tl.some(l => /venue hire/i.test(l.cat)), 'no venue hire: the Lakes days are on the estate');
  ok(tl.some(l => l.ev === 'fri' && !l.fd && /bartender/i.test(l.cat)), 'Friday at home carries bartenders inside the cap');
  ok(tl.filter(l => /celebrant/i.test(l.cat)).every(l => l.est <= 200), 'the celebrant is a friend: a gift, not a fee');
  const tt = budgetTotals(tb);
  ok(tt.cap === 20_000 && tt.left === 0 && tt.capped.expected === 20_000 && tt.fd.expected === 0, 'the loaded split leaves nothing unallocated');
}

{
  // The dates and the sums.
  const weekday = (s: string) => new Date(`${s}T12:00:00Z`).getUTCDay();
  ok(weekday(EVENTS[0].date) === 5 && weekday(EVENTS[1].date) === 5 && weekday(EVENTS[2].date) === 6 && weekday(EVENTS[3].date) === 0, 'registry and party on Fridays, big day Saturday, lunch Sunday');
  ok(weekday('2027-08-30') === 1, 'the bank holiday is Monday 30 August 2027');
  ok(daysBetween('2026-12-11', '2027-08-13') === 245 && daysBetween('2026-12-11', '2027-08-27') === 259, 'countdowns from 11 December 2026');
  ok(daysBetween('2027-03-27', '2027-03-29') === 2, 'countdowns ignore the clocks going forward');

  const p = normalisePlan({
    guests: {
      a: { name: 'A', n: 2, ev: { sat: true, sun: true }, rsvp: 'Yes' },
      b: { name: 'B', n: 3, ev: { sat: true, reg: true }, rsvp: 'No' },
      c: { name: 'C', n: 1, ev: { reg: true, fri: true }, rsvp: 'Yes' },
    },
    budget: {
      x: { est: 1000.1, act: 900, paid: 100, ev: 'sat' },
      y: { est: 2000.2, act: 0, paid: 0, ev: 'fri' },
      z: { est: 5000, act: 6000, paid: 500, fd: true, ev: 'sat' },
    },
    settings: { main: { target: 2500 } },
  });
  const h = headcounts(p);
  ok(h.sat.invited === 5 && h.sat.yes === 2 && h.reg.invited === 4 && h.reg.yes === 1 && h.fri.invited === 1 && h.sun.yes === 2, 'headcounts count people, not rows');
  const m = budgetTotals(p);
  ok(m.cap === 2500 && m.capped.est === 3000.3 && m.capped.act === 900 && m.capped.paid === 100, 'capped totals leave food and drink out');
  ok(m.capped.expected === 2900.2 && m.left === -400.2, 'expected uses the quote where there is one, the estimate otherwise; over shows as negative');
  ok(m.fd.est === 5000 && m.fd.expected === 6000 && m.all.expected === 8900.2 && m.all.paid === 600, 'food and drink and the all-in total');
  ok(m.byEvent.sat === 900 && m.byEvent.fri === 2000.2 && m.byEvent.all === 0, 'by event counts capped spend only');
  ok(budgetTotals(emptyPlan()).cap === 20_000, 'no target set means the £20,000 cap');
}

// ---------------------------------------------------------------------------------------------
// 2. Two browsers at once

async function syncSuite() {
  // The browser globals PlanSync uses, with time under our control.
  type Timer = { at: number; fn: () => void; every?: number; id: number };
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, Timer>();
  const listeners: Record<string, Set<() => void>> = {};
  const on = (t: string, fn: () => void) => (listeners[t] ??= new Set()).add(fn);
  const off = (t: string, fn: () => void) => listeners[t]?.delete(fn);
  const win = {
    setTimeout: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn, id });
      return id;
    },
    clearTimeout: (id?: number) => id !== undefined && timers.delete(id),
    setInterval: (fn: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn, every: ms, id });
      return id;
    },
    clearInterval: (id?: number) => id !== undefined && timers.delete(id),
    addEventListener: on,
    removeEventListener: off,
  };
  const g = globalThis as Record<string, unknown>;
  g.window = win;
  g.document = { visibilityState: 'visible', addEventListener: on, removeEventListener: off };

  // The server: the stored plan, applying operations as api/game/index.ts does.
  const server = { plan: emptyPlan(), version: 0, down: false, expired: false, calls: 0 };
  const respond = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
  g.fetch = async (url: string, init?: { method?: string; body?: string }) => {
    await Promise.resolve();
    server.calls++;
    if (server.down) throw new TypeError('network');
    if (server.expired) return respond(401, { message: 'expired' });
    const method = init?.method ?? 'GET';
    if (method === 'PATCH') {
      const ops = parseOps(JSON.parse(init!.body!).ops);
      if (typeof ops === 'string') return respond(400, { message: ops });
      const next = applyOps(server.plan, ops);
      if (!next) return respond(413, { message: 'full' });
      server.plan = next;
      server.version++;
      return respond(200, { state: next, version: server.version });
    }
    const since = Number(new URL(url, 'http://x').searchParams.get('since'));
    if (since === server.version) return respond(200, { unchanged: true, version: server.version });
    return respond(200, { state: server.plan, version: server.version, plan: { people: [] } });
  };

  const settle = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      for (let i = 0; i < 20; i++) await Promise.resolve();
      const due = [...timers.values()].filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      now = due.at;
      if (due.every) due.at = now + due.every;
      else timers.delete(due.id);
      due.fn();
    }
    now = end;
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  const { PlanSync } = await import('../src/sync');
  const mk = () => new PlanSync('/api/play/wedding', 'plan-1', () => ({}), server.plan, server.version);
  const tom = mk();
  const ang = mk();
  const stopT = tom.start();
  const stopA = ang.start();

  // Each edits different things at the same time.
  tom.edit(templateTaskOps());
  ang.edit([{ op: 'put', col: 'guests', id: 'g1', item: { name: 'Grandma', n: 1, ev: { sat: true } } }]);
  ok(tom.getSnapshot().plan.tasks['plan-00'] !== undefined, 'an edit shows at once, before the server answers');
  await settle(20_000);
  ok(same(tom.getSnapshot().plan, ang.getSnapshot().plan), 'after a poll both browsers show the same plan');
  ok(Object.keys(server.plan.tasks).length === 35 && server.plan.guests.g1?.name === 'Grandma', "both people's edits are kept");
  ok(tom.getSnapshot().status === 'saved' && ang.getSnapshot().status === 'saved', 'both report saved');

  // Rapid edits while a request is in flight: all land, in order.
  for (let i = 0; i < 30; i++) ang.edit([{ op: 'put', col: 'budget', id: `b${i}`, item: { cat: `Line ${i}`, est: i } }]);
  ang.edit([{ op: 'put', col: 'budget', id: 'b0', item: { cat: 'Venue', est: 15000 } }]);
  await settle(1000);
  ok(Object.keys(server.plan.budget).length === 30 && server.plan.budget.b0.est === 15000, 'a burst of edits all reaches the server, last edit last');

  // The same item edited by both: the later save wins, and both converge on it.
  tom.edit([{ op: 'put', col: 'tasks', id: 'plan-05', item: { ...server.plan.tasks['plan-05'], done: true } }]);
  ang.edit([{ op: 'put', col: 'tasks', id: 'plan-05', item: { ...server.plan.tasks['plan-05'], who: 'Angelina' } }]);
  await settle(20_000);
  ok(same(tom.getSnapshot().plan, ang.getSnapshot().plan), 'a clash on one item still converges');

  // Connection drops: edits are kept on the page and sent when it returns.
  server.down = true;
  tom.edit([{ op: 'put', col: 'suppliers', id: 's1', item: { name: 'Lakeside Hall', role: 'Venue', st: 'Visited' } }]);
  await settle(1000);
  ok(tom.getSnapshot().status === 'offline' && tom.getSnapshot().plan.suppliers.s1 !== undefined, 'offline: the edit stays on screen and says so');
  tom.edit([{ op: 'del', col: 'budget', id: 'b29' }]);
  server.down = false;
  await settle(40_000);
  ok(server.plan.suppliers.s1?.name === 'Lakeside Hall' && !server.plan.budget.b29, 'back online: both waiting edits are sent');
  ok(same(tom.getSnapshot().plan, ang.getSnapshot().plan), 'and the partner sees them');

  // Undo is an edit like any other, and reaches the partner.
  tom.undo();
  await settle(20_000);
  ok(server.plan.budget.b29 !== undefined && ang.getSnapshot().plan.budget.b29 !== undefined, 'undo restores a deleted line for both');

  // A change the server refuses is dropped, explained, and saving carries on.
  const before = server.version;
  (tom as unknown as { queued: Op[] }).queued.push({ op: 'put', col: 'tasks', id: 'bad id', item: {} });
  tom.edit([{ op: 'put', col: 'tasks', id: 'later', item: { t: 'Later' } }]);
  await settle(1000);
  ok(tom.getSnapshot().status === 'refused' && server.version === before, 'a refused batch is reported and not applied');
  tom.edit([{ op: 'put', col: 'tasks', id: 'after', item: { t: 'After' } }]);
  await settle(1000);
  ok(server.plan.tasks.after !== undefined && tom.getSnapshot().status === 'saved', 'saving resumes after a refusal');

  // An expired sign-in stops saving and says so, rather than pretending.
  server.expired = true;
  ang.edit([{ op: 'put', col: 'tasks', id: 'x', item: { t: 'X' } }]);
  await settle(1000);
  ok(ang.getSnapshot().status === 'expired', 'expired sign-in is reported');
  const calls = server.calls;
  ang.edit([{ op: 'put', col: 'tasks', id: 'y', item: { t: 'Y' } }]);
  await settle(60_000);
  ok(server.calls === calls, 'nothing is sent once halted, not even a poll');
  server.expired = false;

  // A poll that answers "unchanged" changes nothing on screen.
  const snap = tom.getSnapshot();
  await tom.poll();
  ok(tom.getSnapshot() === snap, 'an unchanged poll leaves the screen alone');

  stopT();
  stopA();
}

syncSuite()
  .catch(err => {
    failed++;
    console.error('FAIL sync suite threw', err);
  })
  .finally(() => {
    console.log(`wedding planner: ${passed} passed, ${failed} failed`);
    if (failed) process.exit(1);
  });
