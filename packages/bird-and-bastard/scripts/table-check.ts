/**
 * A match between people played for real on this machine: the built game in two and then four browsers, the portal's own handlers over a real Postgres, and
 * the relay itself as a process of its own. What is not real is Vercel (a small server here answers for it), the encrypted line, and the email service.
 *
 *   API_TEST_DATABASE_URL=postgresql://postgres@localhost:5571/postgres NODE_PATH=$(npm root -g) npx tsx scripts/table-check.ts [two] [end] [four] [close] [last] [stuck]
 *
 * two: a table opened and joined on the lobby, orders both ways, a bargain struck, the pace, a pause, a reload, a dropped line, and one of them leaving.
 * end: the last season of a match to its last page in both browsers, and the last page opened again. four: four people for a year and more, with save points
 * agreed. last: a house that is gone, a leaving the portal never heard, a result one browser gave alone, a false word that it is over, and the lobby with no relay.
 * stuck: a relay that stands elsewhere in the match, whatever is done. TABLE_SIDE=1 lays the phone on its side. close: one of three goes away for good, and is closed out after five minutes. The database is wiped; it must be a local one. Not in `npm run check`.
 */
import { spawn } from 'node:child_process';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { Pool } from 'pg';
import '../src/sim/allwings';
import { stateHash, savePoint, advanceTo } from '../src/sim/lockstep';
import { endsAt } from '../src/sim/online';
import { openingMatch } from '../src/sim/onlineMatch';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const { chromium } = require('playwright') as Any;
const ROOT = path.resolve(__dirname, '../../..');
const OUT = process.env.TABLE_OUT || path.join(require('os').tmpdir(), 'table-check');
mkdirSync(OUT, { recursive: true });
const DB = process.env.API_TEST_DATABASE_URL ?? '';
if (!/^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(DB)) { console.error('Refusing to run: API_TEST_DATABASE_URL must name a local database (it is wiped).'); process.exit(2); }
const [PORT, RELAY] = [5681, 5682];
const BASE = `http://localhost:${PORT}`;
const SECRET = 'a-secret-of-this-check-and-of-nothing-else-at-all';
const ROLE = 'portal_api_test';
Object.assign(process.env, { JWT_SECRET: 'table-check', RELAY_SECRET: SECRET, RELAY_URL: `ws://localhost:${RELAY}`, DATABASE_URL: DB.replace(/\/\/[^@]*@/, `//${ROLE}:${ROLE}@`) });
const which = process.argv.slice(2);
const doing = (n: string) => !which.length || which.includes(n);
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
let bad = 0;
const ok = (c: unknown, what: string) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };

const admin = new Pool({ connectionString: DB, ssl: { rejectUnauthorized: false } });
async function wipe(): Promise<void> {
  await admin.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await admin.query(`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${ROLE}') THEN CREATE ROLE ${ROLE} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${ROLE}'; END IF; END $$;
    GRANT ALL ON SCHEMA public TO ${ROLE}; GRANT USAGE ON SCHEMA public TO anon, authenticated;
    DROP SCHEMA IF EXISTS auth CASCADE; CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, role varchar(255), email varchar(255));`);
  await admin.query(`SET ROLE ${ROLE}; ${readFileSync(path.join(ROOT, 'db/schema.sql'), 'utf8')}; RESET ROLE;`);
}

const DIST = path.join(OUT, 'dist');
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
/** The portal: its real handlers, called as Vercel calls them, and the built game beside them. */
function portal() {
  const handlers: Record<string, Any> = { play: require(path.join(ROOT, 'api/play/[kind]')).default, auth: require(path.join(ROOT, 'api/auth/[mode]')).default, profile: require(path.join(ROOT, 'api/profile')).default };
  const server = createServer((req, res) => {
    const u = new URL(req.url!, BASE);
    const api = /^\/api\/(play|auth|profile)(?:\/([\w-]+))?$/.exec(u.pathname);
    if (!api) {
      const name = u.pathname.replace(/^\/bird-and-bastard\//, '');
      const file = path.join(DIST, name);
      const at = name && !name.includes('..') && existsSync(file) ? file : path.join(DIST, 'index.html');
      if (/\.\w+$/.test(name) && at.endsWith('index.html') && !name.endsWith('.html')) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(at)] ?? 'application/octet-stream' });
      res.end(readFileSync(at));
      return;
    }
    let raw = '';
    req.on('data', c => { raw += c; });
    req.on('end', () => {
      if (api[2]) u.searchParams.set(api[1] === 'play' ? 'kind' : 'mode', api[2]);
      const out: Any = { setHeader: (k: string, v: string) => { res.setHeader(k, v); }, status: (n: number) => { res.statusCode = n; return out; }, json: (b: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(b)); return out; }, send: (b: unknown) => { res.end(String(b)); return out; }, end: () => { res.end(); return out; } };
      const body = raw ? JSON.parse(raw) : undefined;
      Promise.resolve(handlers[api[1]]({ method: req.method, headers: req.headers, url: `${u.pathname}?${u.searchParams}`, body, socket: req.socket }, out)).catch(e => { console.log('HANDLER', e); res.statusCode = 500; res.end(); });
    });
  });
  server.keepAliveTimeout = 300_000;
  return new Promise<typeof server>(r => server.listen(PORT, () => r(server)));
}

interface Person { name: string; token: string; page: Any; ctx: Any; errors: string[] }
const post = async (url: string, body: unknown, token?: string) => { const r = await fetch(BASE + url, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() as Any }; };
const get = async (url: string, token: string) => (await fetch(BASE + url, { headers: { authorization: `Bearer ${token}` } })).json() as Promise<Any>;
const PLAY = '/api/play/bird-and-bastard';

(async () => {
  console.log('building the game');
  const code = await new Promise(r => spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['build', '--base=/bird-and-bastard/', `--outDir=${DIST}`, '--emptyOutDir', '--logLevel=error'], { cwd: path.join(ROOT, 'packages/bird-and-bastard'), stdio: 'inherit' }).on('exit', r));
  if (code) throw new Error('the game did not build');
  await wipe();
  const server = await portal();
  const relayEnv = { ...process.env, RELAY_SECRET: SECRET, PORT: String(RELAY), RELAY_ORIGINS: BASE };
  const startRelay = () => spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], { cwd: path.join(ROOT, 'packages/relay'), env: relayEnv, stdio: 'inherit' });
  let relay = startRelay();
  const up = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${RELAY}/health`)).ok) return; } catch { /* not yet */ } await wait(250); } throw new Error('the relay did not start'); };
  await up();
  const browser = await chromium.launch();
  const shot = (p: Person, name: string) => p.page.screenshot({ path: path.join(OUT, `${name}-${p.name}.png`) });
  const people = new Map<string, Person>();
  /** An account of its own, a browser of its own. */
  const person = async (name: string, phone = false): Promise<Person> => {
    const had = people.get(name);
    if (had) return had;
    const r = await post('/api/auth/register', { username: name, email: `${name}@x.test`, password: 'secret11' });
    if (r.status !== 201) throw new Error(`${name} could not register: ${JSON.stringify(r)}`);
    const ctx = await browser.newContext({ viewport: phone ? (process.env.TABLE_SIDE ? { width: 812, height: 375 } : { width: 375, height: 812 }) : { width: 1280, height: 800 }, hasTouch: phone });
    await ctx.addInitScript((u: Any) => { localStorage.setItem('tm_token', u.token); localStorage.setItem('tm_user', JSON.stringify({ userId: u.userId, username: u.username, isAdmin: false, games: u.games })); localStorage.setItem('tm_last_active', String(Date.now())); localStorage.setItem('tm_motion', 'off'); }, r.body);
    const page = await ctx.newPage();
    const p: Person = { name, token: r.body.token, page, ctx, errors: [] };
    page.on('pageerror', (e: Error) => p.errors.push(String(e)));
    page.on('console', (m: Any) => { if (m.type() === 'error' && !/Failed to load resource|WebSocket|ERR_INTERNET/.test(m.text())) p.errors.push(m.text()); });
    people.set(name, p);
    return p;
  };
  const T = (id: string) => `[data-testid="${id}"]`;
  const press = (p: Person, id: string, ms = 8000) => p.page.locator(T(id)).first().click({ timeout: ms });
  const status = (p: Person) => p.page.locator(T('table-bar')).getAttribute('data-status');
  const until = async (what: string, f: () => Promise<unknown>, ms = 20000): Promise<boolean> => { const end = Date.now() + ms; for (;;) { if (await f().catch(() => false)) { ok(true, what); return true; } if (Date.now() > end) { ok(false, what); return false; } await wait(200); } };
  const playing = (p: Person, ms = 40000) => until(`${p.name} is at the table and the clock runs`, async () => (await status(p)) === 'playing', ms);
  const year = (p: Person) => p.page.locator(T('when')).innerText() as Promise<string>;
  const goBird = (p: Person, at = '') => p.page.goto(`${BASE}/bird-and-bastard/${at}`);
  /** A table through the portal, for whoever is not trying the lobby. */
  const seated = async (list: Person[], config: Any = {}): Promise<string> => {
    const c = await post(`${PLAY}?op=create`, { config: { players: list.length, years: 8, ...config }, turnHours: null }, list[0].token);
    for (const p of list.slice(1)) await post(`${PLAY}?op=join`, { code: c.body.inviteCode }, p.token);
    const s = await post(`${PLAY}?op=start&match=${c.body.matchId}`, {}, list[0].token);
    if (s.status !== 200) throw new Error(`no table: ${JSON.stringify([c, s])}`);
    return c.body.matchId;
  };
  const faster = async (list: Person[]) => { for (const p of list) await p.page.locator(T('speed')).getByRole('button', { name: 'Faster' }).click({ timeout: 8000 }); };
  try {
    if (doing('two')) {
      const [ann, ben] = [await person('ann'), await person('ben', true)];
      await goBird(ann); await goBird(ben);
      await press(ann, 'online-new'); await ann.page.locator(T('online-years')).selectOption('8');
      await shot(ann, 'two-0-lobby');
      await press(ann, 'online-open');
      const code1 = (await ann.page.locator(`${T('table-code')} b`).innerText({ timeout: 10000 })) as string;
      ok(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code1), `ann has a code to pass on (${code1})`);
      await shot(ann, 'two-1-table');
      await ben.page.locator(T('online-code')).fill(code1.toLowerCase());
      await press(ben, 'online-join');
      await until('ann sees that ben has sat down', async () => /ben/.test(await ann.page.locator('.bb-seats').innerText()));
      await shot(ben, 'two-1-table');
      await press(ann, 'table-start');
      await playing(ann); await playing(ben);
      const id = ann.page.url().split('/online/')[1];
      await wait(3000);
      await shot(ann, 'two-2-play'); await shot(ben, 'two-2-play');
      // Each sees his own house, and the other by name.
      await press(ann, 'match-open'); await press(ann, 'tab-standing');
      ok(/Stanley \(you\)/.test((await ann.page.locator(T('ranking')).innerText()).replace(/\n/g, ' ')) && /Pennington \(ben\)/.test((await ann.page.locator(T('ranking')).innerText()).replace(/\n/g, ' ')), 'ann has the Stanleys, and ben the Penningtons');
      await press(ben, 'when');
      if (await ben.page.locator(T('tab-standing')).count()) await press(ben, 'tab-standing');
      ok(/Pennington \(you\)/.test((await ben.page.locator(T('ranking')).innerText()).replace(/\n/g, ' ')) && /Stanley \(ann\)/.test((await ben.page.locator(T('ranking')).innerText()).replace(/\n/g, ' ')), 'and so ben sees it from his side');
      // A bargain, offered by one and taken by the other.
      await press(ann, 'tab-bargains'); await press(ann, 'deal-1'); await ann.page.locator(T('deal-truce')).selectOption('3');
      ok(/ben answers for/.test(await ann.page.locator(T('price-says')).innerText()), 'no price is named for a person');
      await press(ann, 'deal-send');
      await until('ben hears of the offer', async () => await ben.page.locator('.bb-standbox .bb-stand-offer, .bb-when-aims .bb-lamp').count());
      await press(ben, 'tab-bargains'); await ben.page.locator(T('offer-in')).waitFor({ timeout: 8000 });
      await shot(ben, 'two-3-offer');
      await press(ben, 'offer-take');
      await until('ann has the truce', async () => /A truce until 1348/.test(await ann.page.locator(T('dealer-1')).innerText()));
      await until('and ben', async () => /A truce until 1348/.test(await ben.page.locator('.bb-dealers').innerText()));
      // The pace is the slowest asked for.
      await faster([ann]);
      await wait(800);
      ok(/ben asks for Normal/.test(await ann.page.locator(T('table-bar')).innerText()), 'ann asks for Faster, and is told that ben keeps it at Normal');
      await ben.page.keyboard.press('Escape');
      await faster([ben]);
      await until('both ask for Faster, and have it', async () => (await ann.page.locator(`${T('speed')} button[aria-pressed="true"]`).getAttribute('aria-label')) === 'Faster');
      const t0 = Date.now(); const day = async () => Number(((await ann.page.evaluate(() => (document.querySelector('.bb-game') as Any)?.dataset.tick)) ?? 0));
      const d0 = await day(); await wait(5000); const d1 = await day();
      console.log(`     the clock at Faster: ${((d1 - d0) / ((Date.now() - t0) / 1000)).toFixed(1)} ticks a second`);
      // A pause is everybody's.
      await ben.page.locator(T('pause')).click();
      await until('ben stops the clock, and ann is told who did', async () => /ben has stopped the clock/.test(await ann.page.locator(T('table-bar')).innerText()));
      await shot(ann, 'two-4-paused');
      await ann.page.keyboard.press('Escape');
      const stood = await day(); await wait(1500);
      ok((await day()) === stood, 'and it stands still');
      await press(ann, 'resume');
      await until('ann starts it again', async () => (await day()) > stood);
      // Orders while it runs: a woodcutter from each.
      const before = await ann.page.evaluate(() => (document.querySelector('.bb-game') as Any).dataset.stands);
      await press(ann, 'rail-timber'); await ann.page.locator('[data-build="woodcutter"]').click({ timeout: 5000 });
      await wait(600);
      // The first press shows the mark, and the second chooses what is under it.
      for (let i = 0; i < 2; i++) await ann.page.locator(T('dale')).press('Enter');
      await wait(400); await shot(ann, 'two-4-placing');
      await until('an order given to the map is carried out when it comes back from the relay', async () => (await ann.page.evaluate(() => (document.querySelector('.bb-game') as Any).dataset.stands)) !== before);
      await ann.page.keyboard.press('Escape');
      // A save point both have agreed on: twelve hundred ticks.
      await until('the first save point is agreed by both and kept', async () => (await get(`${PLAY}?op=checkpoint&match=${id}`, ann.token)).tick >= 1200, 120000);
      // A reload in the middle.
      await ben.page.reload();
      await playing(ben);
      await until('ben opens the page again and is where the others are', async () => Math.abs(Number(await ben.page.evaluate(() => (document.querySelector('.bb-game') as Any).dataset.tick)) - (await day())) < 60, 30000);
      await until('and ann plays on with him', async () => (await status(ann)) === 'playing');
      ok(/truce until 1348/i.test(await (async () => { await press(ben, 'when'); await press(ben, 'tab-bargains'); return ben.page.locator('.bb-dealers').innerText(); })()), 'with the truce he struck before');
      await ben.page.keyboard.press('Escape');
      // A dropped line: the relay itself is stopped and begun again, which loses its rooms.
      relay.kill('SIGKILL');
      await until('the line drops, and ann is told', async () => /line to the table is down/.test(await ann.page.locator(T('table-bar')).innerText()));
      await shot(ann, 'two-5-dropped');
      relay = startRelay(); await up();
      await playing(ann, 60000); await playing(ben, 60000);
      await wait(4000);
      ok((await status(ann)) === 'playing' && (await status(ben)) === 'playing', 'the relay begun afresh, both go on together from the save point');
      await until('and agree on the next one', async () => (await get(`${PLAY}?op=checkpoint&match=${id}`, ann.token)).tick >= 2400, 150000);
      // One of them gets up.
      await ben.page.locator('.bb-back').click();
      await ben.page.locator(T('table-out')).waitFor({ timeout: 5000 });
      await shot(ben, 'two-6-out');
      await press(ben, 'table-leave'); await press(ben, 'table-leave-sure');
      await until('ben has left, and ann has won', async () => /The match is yours/.test(await ann.page.locator(T('match-end')).innerText()), 20000);
      await wait(1500);
      await shot(ann, 'two-7-won');
      const rec = (await get(`${PLAY}?op=get&match=${id}`, ben.token)).match;
      ok(rec.status === 'finished' && rec.state.winner === 0 && rec.seats[1].retired === 'left', 'the portal has it so');
      await goBird(ben, `online/${id}`);
      await until('ben can read how it ended', async () => /You left the table/.test(await ben.page.locator(T('table-result')).innerText()));
      await shot(ben, 'two-8-after');
    }
    if (doing('end')) {
      const [ann, ben] = [await person('ann'), await person('ben', true)];
      const id = await seated([ann, ben], { difficulty: 'fair' });
      const o = (await get(`${PLAY}?op=get&match=${id}`, ann.token)).match.state;
      // The match played by the computer in all four houses to within a few minutes of its end, and then given to the two of them: agreed by both seats as any save point is.
      const at = Math.floor((endsAt(8) - 300) / 1200) * 1200;
      const hand = (s: Any, person: boolean) => ({ ...s, rivals: { ...s.rivals, seats: s.rivals.seats.map((x: Any, i: number) => (i < 2 ? { ...x, person } : x)) } });
      const late = hand(advanceTo(hand(openingMatch(o, id), false), [], at).state, true);
      for (const p of [ann, ben]) await post(`${PLAY}?op=checkpoint&match=${id}`, { tick: at, hash: stateHash(late), state: savePoint(late) }, p.token);
      ok((await get(`${PLAY}?op=checkpoint&match=${id}`, ann.token)).tick === at, `a match at tick ${at} of ${endsAt(8)}, agreed by both`);
      await goBird(ann, `online/${id}`); await goBird(ben, `online/${id}`);
      await playing(ann); await playing(ben);
      await shot(ben, 'end-0');
      await ben.page.locator('.bb-back').click(); await ben.page.locator(T('table-out')).waitFor(); await shot(ben, 'end-0-out'); await press(ben, 'table-back');
      await faster([ann, ben]);
      await until('the last Michaelmas comes, and both have the last page', async () => (await ann.page.locator(T('match-end')).count()) && (await ben.page.locator(T('match-end')).count()), 120000);
      await until('and the portal has the word of both', async () => /so recorded/.test(await ann.page.locator(T('table-word')).innerText()), 20000);
      await shot(ann, 'end-1'); await shot(ben, 'end-1');
      const rec = (await get(`${PLAY}?op=get&match=${id}`, ann.token)).match;
      ok(rec.status === 'finished' && rec.state.status === 'over' && rec.state.winner !== null, `settled: house ${rec.state.winner} has won`);
      const kept = await get(`${PLAY}?op=checkpoint&match=${id}`, ben.token);
      ok(kept.tick === endsAt(8), 'the match as it ended is kept');
      await ben.page.reload();
      await until('and its last page is there when it is opened again', async () => await ben.page.locator(T('match-end')).count());
      await goBird(ann);
      await until('it is over on the lobby', async () => /Over/.test(await ann.page.locator(T('online-list')).innerText()));
      await shot(ann, 'end-2-lobby');
    }
    if (doing('stuck')) {
      // A relay that stands at an older place in the match, whatever is done: the page tries a few times, more slowly each time, and then says so.
      const [ann, ben] = [await person('ann'), await person('ben')];
      const id = await seated([ann, ben]);
      const s = advanceTo(openingMatch((await get(`${PLAY}?op=get&match=${id}`, ann.token)).match.state, id), [], 1200).state;
      for (const p of [ann, ben]) await post(`${PLAY}?op=checkpoint&match=${id}`, { tick: 1200, hash: stateHash(s), state: savePoint(s) }, p.token);
      let lines = 0;
      await ann.page.routeWebSocket(new RegExp(`:${RELAY}`), (ws: Any) => { lines++; ws.onMessage(() => ws.send(JSON.stringify({ t: 'welcome', begun: 'old', from: 0, seat: 0, seats: 2, upTo: 0, orders: [], nextSeq: 0, desyncAt: null, ended: null }))); });
      await goBird(ann, `online/${id}`);
      await until('ann is told that the table could not be taken up, and may try again', async () => /could not be taken up/.test(await ann.page.locator('body').innerText()) && await ann.page.getByRole('button', { name: 'Try again' }).count(), 40000);
      ok(lines === 6, `after six tries in all (${lines})`);
      await shot(ann, 'stuck');
      await wait(4000);
      ok(lines === 6, 'and it tries no more by itself');
      await ann.page.getByRole('button', { name: 'Try again' }).click();
      await until('until she asks', async () => lines > 6);
      await ann.page.goto(`${BASE}/bird-and-bastard/theme-init.js`);
    }
    if (doing('last')) {
      // What a hostile review found. The house of one of three is gone: he may go and come back, and nobody waits.
      const [ann, ben, cat] = [await person('ann'), await person('ben', true), await person('cat')];
      const id = await seated([ann, ben, cat]);
      const o = (await get(`${PLAY}?op=get&match=${id}`, ann.token)).match.state;
      let s: Any = structuredClone(advanceTo(openingMatch(o, id), [], 1000).state);
      const dale = s.realm.houses[0].dale;
      Object.assign(dale, { status: 'ended', result: 'lost' });
      for (const b of dale.buildings) b.adults = 0;
      s = advanceTo(s, [], 1200).state;
      ok(s.rivals.seats[1].failed && !s.rivals.over, 'a match in which the Penningtons are gone, and the other houses are not');
      for (const p of [ann, ben, cat]) await post(`${PLAY}?op=checkpoint&match=${id}`, { tick: 1200, hash: stateHash(s), state: savePoint(s) }, p.token);
      ok((await get(`${PLAY}?op=checkpoint&match=${id}`, ann.token)).tick === 1200, 'kept by all three');
      const tick = async (p: Person) => Number(await p.page.evaluate(() => (document.querySelector('.bb-game') as Any)?.dataset.tick ?? 0));
      for (const p of [ann, ben, cat]) await goBird(p, `online/${id}`);
      await playing(ann); await playing(cat);
      await until('ben is told that nobody waits for him', async () => /nobody waits for you/.test(await ben.page.locator(T('table-word')).innerText()));
      await until('and the portal has it', async () => ((await get(`${PLAY}?op=get&match=${id}`, ann.token)).match.state.out ?? [])[1] === true);
      await shot(ben, 'last-1-gone');
      await ben.page.locator(T('match-end')).getByRole('button', { name: /look|valley|away/i }).first().click();
      await ben.page.locator('.bb-back').click(); await ben.page.locator(T('table-out')).waitFor({ timeout: 5000 });
      ok(/Nothing is given up by going/.test(await ben.page.locator(T('table-out')).innerText()), 'the way out says that going gives nothing up');
      await shot(ben, 'last-2-out');
      await press(ben, 'table-rise');
      await ben.page.locator(T('online-list')).waitFor({ timeout: 10000 });
      const t1 = await tick(ann);
      await until('ann and cat play on at once', async () => (await tick(ann)) > t1 + 30 && (await status(ann)) === 'playing', 8000);
      ok((await get(`${PLAY}?op=get&match=${id}`, ben.token)).match.seats[1].retired === null, 'and he has not left');
      await ben.page.locator(T('online-list')).getByRole('button', { name: 'Sit down' }).first().click();
      await until('ben comes back to look on, where they are', async () => Math.abs((await tick(ben)) - (await tick(ann))) < 60 && (await tick(ben)) > t1, 30000);
      // Cat leaves, and her word to the portal is lost.
      let lost = 0;
      await cat.page.route(/op=leave/, (r: Any) => { lost++; return r.abort(); });
      await cat.page.locator('.bb-back').click(); await press(cat, 'table-leave'); await press(cat, 'table-leave-sure');
      await until('cat gets up, the portal cannot be reached from there, and it has her as gone all the same', async () => lost > 0 && (await get(`${PLAY}?op=get&match=${id}`, ann.token)).match.seats[2].retired === 'left');
      await until('ann is the last with a house, and has won, by her own word', async () => { const m = (await get(`${PLAY}?op=get&match=${id}`, ann.token)).match; return m.status === 'finished' && m.state.winner === 0 && m.state.reports[0] === 0; });
      await cat.page.unroute(/op=leave/);

      // The match runs out, the winner's word is in and his page is shut; the other's never got there. He opens it again.
      const id2 = await seated([ann, ben], { difficulty: 'fair' });
      const o2 = (await get(`${PLAY}?op=get&match=${id2}`, ann.token)).match.state;
      const at = Math.floor((endsAt(8) - 100) / 1200) * 1200;
      const hand = (v: Any, person: boolean) => ({ ...v, rivals: { ...v.rivals, seats: v.rivals.seats.map((x: Any, i: number) => (i < 2 ? { ...x, person } : x)) } });
      const late = hand(advanceTo(hand(openingMatch(o2, id2), false), [], at).state, true);
      for (const p of [ann, ben]) await post(`${PLAY}?op=checkpoint&match=${id2}`, { tick: at, hash: stateHash(late), state: savePoint(late) }, p.token);
      await ben.page.route(/op=act/, (r: Any) => r.abort());
      await goBird(ann, `online/${id2}`); await goBird(ben, `online/${id2}`);
      await playing(ann); await playing(ben);
      await faster([ann, ben]);
      await until('the last Michaelmas comes for ben, whose word does not get through', async () => await ben.page.locator(T('match-end')).count(), 120000);
      await until('ann’s does', async () => (await get(`${PLAY}?op=get&match=${id2}`, ann.token)).match.state.reports[0] !== null);
      await goBird(ann); await ben.page.goto(`${BASE}/bird-and-bastard/theme-init.js`);
      await ben.page.unroute(/op=act/);
      await wait(1500);
      await goBird(ben, `online/${id2}`);
      await until('ben opens it again, alone, and it is settled as they both saw it', async () => { const m = (await get(`${PLAY}?op=get&match=${id2}`, ben.token)).match; return m.status === 'finished' && m.state.status === 'over' && m.state.winner === m.state.reports[0] && !m.seats[0].retired; }, 60000);
      await until('and he has its last page', async () => await ben.page.locator(T('match-end')).count());

      // Only an onlooker is left when the last player gets up: the match is played to its end in his browser, and the table is no longer among his open ones.
      const id4 = await seated([ann, ben]);
      const o4 = (await get(`${PLAY}?op=get&match=${id4}`, ann.token)).match.state;
      let s4: Any = structuredClone(advanceTo(openingMatch(o4, id4), [], 1000).state);
      Object.assign(s4.realm.houses[0].dale, { status: 'ended', result: 'lost' });
      for (const b of s4.realm.houses[0].dale.buildings) b.adults = 0;
      s4 = advanceTo(s4, [], 1200).state;
      for (const p of [ann, ben]) await post(`${PLAY}?op=checkpoint&match=${id4}`, { tick: 1200, hash: stateHash(s4), state: savePoint(s4) }, p.token);
      await goBird(ann, `online/${id4}`); await goBird(ben, `online/${id4}`);
      await playing(ann);
      await until('ben is an onlooker', async () => ((await get(`${PLAY}?op=get&match=${id4}`, ann.token)).match.state.out ?? [])[1] === true);
      await ann.page.locator('.bb-back').click(); await press(ann, 'table-leave'); await press(ann, 'table-leave-sure');
      await until('ann leaves him alone at the table, and it is settled by the match he saw', async () => { const m = (await get(`${PLAY}?op=get&match=${id4}`, ben.token)).match; return m.status === 'finished' && m.state.winner === m.state.reports[1] && m.state.winner !== 1; });

      // Somebody says that it is over when it is not.
      const id3 = await seated([ann, cat]);
      await goBird(ann, `online/${id3}`); await goBird(cat, `online/${id3}`);
      await playing(ann); await playing(cat);
      await post(`${PLAY}?op=act&match=${id3}`, { action: { type: 'report', winner: 1 } }, cat.token);
      await until('cat says that she has won, and ann is asked', async () => /cat’s browser says that the match is over/.test(await ann.page.locator(T('table-differs')).innerText()), 45000);
      await shot(ann, 'last-3-differs');
      ok((await get(`${PLAY}?op=get&match=${id3}`, ann.token)).match.status === 'active', 'nothing is settled by it');
      await press(ann, 'table-differ');
      const t3 = await tick(ann);
      await until('ann plays on', async () => (await status(ann)) === 'playing' && (await tick(ann)) > t3 + 20);
      ok(!(await ann.page.locator(T('table-differs')).count()), 'and is not asked again');

      // Online play is shut, with a match still being played.
      const secret = process.env.RELAY_SECRET;
      delete process.env.RELAY_SECRET;
      await goBird(ann);
      await until('with no relay the lobby says so, and offers no seat', async () => (await ann.page.locator(T('online-shut')).count()) === 1 && (await ann.page.locator(T('online-kept')).count()) > 0 && !(await ann.page.locator(T('online')).getByRole('button', { name: 'Sit down' }).count()));
      await shot(ann, 'last-4-shut');
      process.env.RELAY_SECRET = secret;
    }
    if (doing('four')) {
      const all = [await person('ann'), await person('ben', true), await person('cat'), await person('dan')];
      const id = await seated(all, { years: 14 });
      for (const p of all) await goBird(p, `online/${id}`);
      for (const p of all) await playing(p, 90000);
      await faster(all);
      // Everybody orders something, all the time, for a year and more.
      const began = Date.now();
      let given = 0;
      let taken = 0;
      const agreed = async () => (await get(`${PLAY}?op=checkpoint&match=${id}`, all[0].token)).tick as number;
      while (((await agreed()) < 3600 || taken < 3) && Date.now() - began < 400000) {
        for (const p of all) {
          await p.page.keyboard.press('Escape').catch(() => {});
          const deal = p === all[given % 4];
          await p.page.locator(T(p.name === 'ben' ? 'when' : 'match-open')).click({ timeout: 3000 }).catch(() => {});
          await wait(350);
          const take = p.page.locator(`${T('offer-take')}:not([disabled])`).first();
          if (await take.count().catch(() => 0)) { await take.click({ timeout: 1500 }).catch(() => {}); taken++; continue; }
          if (!deal) continue;
          await p.page.locator(T('tab-bargains')).click({ timeout: 1500 }).catch(() => {});
          const k = 1 + (given % 3);
          await p.page.locator(`${T(`deal-${k}`)}:not([disabled])`).click({ timeout: 1500 }).catch(() => {});
          await p.page.locator(`${T('deal-gives')} button`).nth(1).click({ timeout: 1000 }).catch(() => {});
          await p.page.locator(T('deal-truce')).selectOption('1', { timeout: 1000 }).catch(() => {});
          await p.page.locator(`${T('deal-send')}:not([disabled])`).click({ timeout: 1000 }).catch(() => {});
          given++;
        }
        if ((await Promise.all(all.map(status))).includes('desync')) break;
      }
      const at = await agreed();
      ok(at >= 3600, `four browsers have agreed on save points to tick ${at} in ${Math.round((Date.now() - began) / 1000)} s, with ${given} offers put and ${taken} taken`);
      ok(taken > 2, 'and bargains were struck between them');
      for (const p of all) ok((await status(p)) === 'playing', `${p.name} is in step`);
      for (const p of all) await shot(p, 'four');
      console.log('     told:', (await get(`${PLAY}?op=checkpoint&match=${id}`, all[0].token)).state.rivals.told.map((x: Any) => x.text).slice(-6));
      for (const p of all) await p.page.goto(`${BASE}/bird-and-bastard/theme-init.js`);
    }
    if (doing('close')) {
      const all = [await person('ann'), await person('cat'), await person('dan')];
      const id = await seated(all);
      for (const p of all) await goBird(p, `online/${id}`);
      for (const p of all) await playing(p, 60000);
      await wait(2000);
      await all[2].page.goto(`${BASE}/bird-and-bastard/theme-init.js`);
      await until('dan goes away, and the table waits', async () => /Waiting for dan/.test(await all[0].page.locator(T('table-bar')).innerText()));
      await wait(3000);
      await shot(all[0], 'close-1');
      const t0 = Date.now();
      await until('five minutes on, the match goes on without him', async () => (await status(all[0])) === 'playing' && /left/.test(await all[0].page.locator(T('table-bar')).innerText()), 330000);
      console.log(`     after ${Math.round((Date.now() - t0) / 1000)} s`);
      await until('for cat as well', async () => (await status(all[1])) === 'playing');
      await shot(all[1], 'close-2');
      const rec = (await get(`${PLAY}?op=get&match=${id}`, all[0].token)).match;
      ok(rec.status === 'active' && rec.seats[2].retired === 'closed' && rec.state.gone[2], 'the portal has the relay’s word for it');
      await goBird(all[2], `online/${id}`);
      await until('dan is told that he was closed out', async () => /closed out/.test(await all[2].page.locator(T('table-result')).innerText()));
      await shot(all[2], 'close-3');
    }
    for (const p of people.values()) ok(!p.errors.length, `no errors in the browser of ${p.name}${p.errors.length ? `: ${p.errors.slice(0, 3).join(' | ')}` : ''}`);
  } catch (e) {
    bad++;
    console.log('FAIL', e);
    for (const p of people.values()) { await shot(p, 'fail').catch(() => {}); if (p.errors.length) console.log(p.name, p.errors.slice(0, 3)); }
  } finally {
    await browser.close();
    relay.kill();
    server.close();
    await admin.end();
  }
  console.log(bad ? `${bad} FAILED. Pictures: ${OUT}` : `all well. Pictures: ${OUT}`);
  process.exit(bad ? 1 : 0);
})();
