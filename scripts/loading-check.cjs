#!/usr/bin/env node
// Drives every game's loading states in a real browser. The standard it checks is in
// loading-animations-plan.md; the component is shared/portal/client/Loading.tsx.
//
//   npm run check:loading                 all five games
//   npm run check:loading -- tea-race     one game
//
// Starts each game's Vite dev server itself and stops it afterwards. Every API call is
// intercepted, so no database or server is needed, and nothing here touches the sign-in gate:
// the stored user and token are set in localStorage exactly as a signed-in browser would hold
// them, and the server (which this never reaches) would still refuse the fake token.
//
// Needs Playwright with Chromium (require('playwright')). Not part of `npm run check`, because
// that runs on Vercel and in CI without a browser. Run it after changing anything a loading state
// touches: Loading.tsx, a game screen's load branch, a lobby's saves list, or an index.html.
//
// Why a browser at all: every bug this work has turned up (a loader that blinked between two
// stages, a caption off the edge of the screen, "Campaign not found." for one frame) passed tsc
// and every game's test suite, because none of them render anything.
'use strict';
const { spawn } = require('node:child_process');
const path = require('node:path');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error('This check needs Playwright with Chromium: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const ROOT = path.resolve(__dirname, '..');
const GAMES = [
  { key: 'thrash-margin', dir: 'packages/thrash-margin/client', port: 5173, begin: 'Start campaign', accentVar: '--ui-accent' },
  { key: 'niccolo', dir: 'packages/niccolo', port: 5174, begin: 'Begin →', accentVar: '--ui-brass' },
  { key: 'tea-race', dir: 'packages/tea-race', port: 5175, begin: /Begin with/, accentVar: '--ui-brass' },
  { key: 'steady-eddie', dir: 'packages/steady-eddie', port: 5176, begin: /Begin with/, accentVar: '--ui-brass' },
  // The guided first session is offered on the introduction card the game opens on, not started unasked.
  { key: 'house-of-niccolo', dir: 'packages/house-of-niccolo', port: 5181, begin: 'Begin →', accentVar: '--ui-brass', tourSel: '[data-tour-offer]' },
  { key: 'fireline', dir: 'packages/fireline', port: 5178, begin: /Begin the battle/, accentVar: '--ui-accent' },
  { key: 'mahjong', dir: 'packages/mahjong', port: 5182, begin: 'Begin the game', accentVar: '--ui-accent' },
  { key: 'bird-and-bastard', dir: 'packages/bird-and-bastard', port: 5183, begin: 'Begin the game', first: '[data-testid="opening-close"]', accentVar: '--ui-accent' },
  // No lobby or Begin: it opens the account's one ledger directly, so checkLedger runs it.
  { key: 'founders-ledger', dir: 'packages/founders-ledger', port: 5179, ledger: true },
];
const SIGN_IN_AGAIN = 'Your sign-in has expired. Sign in again to open this game.';
const only = process.argv[2];

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
// Shaped like the server's token so lib/session.ts treats the session as live. Signed with
// nothing: no request carrying it ever leaves the browser, and the real API would 401 it.
const FAKE_JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'local-dev', exp: 4102444800 })}.unsigned`;
const USER = JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false });
const wait = ms => new Promise(r => setTimeout(r, ms));

const results = [];
function ok(game, what, pass, extra = '') {
  results.push({ game, what, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${game.padEnd(15)} ${what}${extra ? `  (${extra})` : ''}`);
}

function startServer(g) {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['vite', '--strictPort', '--port', String(g.port)], {
      cwd: path.join(ROOT, g.dir),
      stdio: ['ignore', 'pipe', 'pipe'],
      // Its own process group, so stopping it stops Vite too and not only the npx wrapper; a
      // leftover Vite holds the port and the next run cannot start.
      detached: true,
    });
    let out = '';
    const timer = setTimeout(() => reject(new Error(`${g.key}: dev server did not start\n${out}`)), 60000);
    const onData = d => {
      // Vite colours its output where colour is supported (GitHub Actions is), which puts an escape
      // code between "Local" and ":"; strip colour before looking for the ready line.
      out += String(d).replace(/\x1b\[[0-9;]*m/g, '');
      if (out.includes('Local:')) { clearTimeout(timer); resolve(child); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`${g.key}: dev server exited (${code})\n${out}`)); });
  });
}

/** A fresh browser context, seeded once (sessionStorage survives reloads, so a reload keeps state). */
async function context(browser, { theme = 'light', signedIn = false, reduced = false, pace = null } = {}) {
  const c = await browser.newContext({ viewport: { width: 1100, height: 760 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await c.addInitScript(([user, jwt, theme, signedIn, pace]) => {
    if (sessionStorage.getItem('loading-check')) return;
    sessionStorage.setItem('loading-check', '1');
    localStorage.setItem('tm_user', user);
    localStorage.setItem('tm_theme', theme);
    // The portal's own animation pace (lib/motion.ts); null leaves it unset, as a new browser has it.
    if (pace) localStorage.setItem('tm_motion', pace);
    if (signedIn) {
      localStorage.setItem('tm_token', jwt);
      localStorage.setItem('tm_last_active', String(Date.now()));
    }
  }, [USER, FAKE_JWT, theme, signedIn, pace]);
  return c;
}

/** Serves saves: the list (empty) and one game, each after `delay`; `game` decides the reply. */
function serve(page, { delay = 0, game }) {
  return page.route('**/api/play/**', async route => {
    const req = route.request();
    if (delay) await wait(delay);
    if (req.method() !== 'GET') return route.fulfill({ status: 200, json: { ok: true, version: 2 } });
    if (!new URL(req.url()).searchParams.get('id')) return route.fulfill({ status: 200, json: { saves: [] } });
    return route.fulfill(game());
  });
}

// A loader React removed between the locator finding it and the evaluate reading it is detached, and
// a detached element's computed opacity is "" (which Number() made 0, a false blink). It is no
// longer on screen, so it is no sample: null, the same as not found.
// A game split into two scripts swaps one loader for the same loader a moment in, and a look at that instant finds it
// detached: look again at once. One that is not there at all is still null, and still fails.
const opacity = async (page, sel) => {
  for (let i = 0; ; i++) {
    const o = await page.locator(sel).first().evaluate(e => (e.isConnected ? Number(getComputedStyle(e).opacity) : null), null, { timeout: 2000 }).catch(() => null);
    if (o !== null || i === 2) return o;
  }
};

/**
 * How far a loader had come up in the first quarter of a second it stood on the page, written down frame by frame by the page itself: asked for from
 * here, on a busy machine, the answer came after the delay it was asking about. Call before the page is opened; the function it gives waits for the answer.
 */
async function firstLook(page, sel) {
  await page.addInitScript(sel => {
    let since = 0;
    const look = now => {
      const e = document.querySelector(sel);
      if (e) { since ||= now; if (now - since > 250) { window.__early ??= 0; window.__looked = true; return; } window.__early = Math.max(window.__early ?? 0, Number(getComputedStyle(e).opacity)); }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, sel);
  return () => page.waitForFunction(() => window.__looked, null, { timeout: 6000 }).then(() => page.evaluate(() => window.__early), () => null);
}

/** Playing with others, for a check that is not about it: no tables, and no relay. True when the request was one of those. */
function noTables(route) {
  const op = new URL(route.request().url()).searchParams.get('op');
  if (op === null) return false;
  void route.fulfill(op === 'list' ? { status: 200, json: { matches: [] } } : { status: 503, json: { code: 'no_relay', message: 'x' } });
  return true;
}
/** A table of people (The Bird and The Bastard's Rivals): waited for, not to be had, out of session, and while there is no relay. */
async function checkTable(browser, g, base, track) {
  const T0 = '2027-01-02T19:00:00.000Z';
  const match = { id: 't1', game: 'bird_bastard', status: 'active', hostId: 'local-dev', seat: 0, seats: [{ seat: 0, userId: 'local-dev', username: 'local-dev', retired: null }, { seat: 1, userId: 'b', username: 'partner', retired: null }], config: { years: 8, difficulty: 'fair' }, state: { kind: 'bird-online', name: 'Rivals', seed: 'load', years: 8, difficulty: 'fair', names: ['local-dev', 'partner'], reports: [null, null], gone: [false, false], status: 'playing', winner: null }, version: 1, inviteCode: null, createdAt: T0, updatedAt: T0, name: 'Rivals', turnHours: null, turnSeat: null, turnSeats: [], turnSince: null, serverTime: T0 };
  const open = async (at, answer) => {
    const c = await context(browser, { signedIn: true });
    const p = await c.newPage();
    track(p);
    await p.route('**/api/play/**', async r => { const op = new URL(r.request().url()).searchParams.get('op'); const a = await answer(op, r); return a === undefined ? r.fulfill({ status: 200, json: { saves: [], matches: [] } }) : a === null ? undefined : a === 'cut' ? r.abort() : r.fulfill(a); });
    await p.goto(`${base}/${at}`);
    return [c, p];
  };
  const text = (p, sel, ms = 15000) => p.locator(sel).first().waitFor({ timeout: ms }).then(() => p.locator(sel).first().innerText(), () => '');
  {
    let down = true;
    const [c, p] = await open('online/t1', op => (op === 'get' && down ? 'cut' : op === 'get' ? { status: 200, json: { match } } : op === 'checkpoint' ? { status: 200, json: { tick: 0, hash: null, state: null } } : op === 'ticket' ? { status: 503, json: { code: 'no_relay', message: 'x' } } : undefined));
    ok(g.key, 'a table: a lost line is said at once, with Try again', /Network error/.test(await text(p, '[role=alert]')));
    down = false;
    await p.getByRole('button', { name: 'Try again' }).click();
    const said = await text(p, '[data-testid=table-stop]', 40000);
    ok(g.key, 'a table: Try again finds it, and with no relay it says that this is not open yet', /not open yet/.test(said), said.replace(/\s+/g, ' ').slice(0, 90));
    await p.locator('[data-testid=table-stop-leave]').click();
    ok(g.key, 'a table: and there is a way back', await p.locator('[data-testid=new-game]').waitFor({ timeout: 8000 }).then(() => true, () => false));
    ok(g.key, 'a table: the lobby says so too, and offers nothing that would not work', /not open yet/.test(await text(p, '[data-testid=online-shut]')) && (await p.locator('[data-testid=online-new]').count()) === 0);
    await c.close();
  }
  {
    const [c, p] = await open('online/t1', op => (op === 'get' ? null : undefined));
    ok(g.key, 'a table that is slow to come: the loader', await p.locator('[data-testid=loading-screen]').waitFor({ timeout: 8000 }).then(() => true, () => false));
    await c.close();
  }
  {
    const [c, p] = await open('online/t1', op => (op === 'get' ? { status: 401, json: {} } : undefined));
    ok(g.key, 'a table with the sign-in run out: Sign in again', await p.getByRole('button', { name: 'Sign in again' }).waitFor({ timeout: 15000 }).then(() => true, () => false));
    await c.close();
  }
  {
    const [c, p] = await open('online/none', op => (op === 'get' ? { status: 404, json: { code: 'not_found', message: 'Match not found.' } } : undefined));
    ok(g.key, 'a table that is not there, or not yours: said in words', /no seat at it/.test(await text(p, '[role=alert]')));
    await c.close();
  }
  {
    const [c, p] = await open('online/t1', op => (op === 'get' ? { status: 200, json: { match } } : op === 'checkpoint' ? 'cut' : undefined));
    ok(g.key, 'a table whose save point will not come: said, with Try again', /Network error/.test(await text(p, '[role=alert]', 30000)));
    await c.close();
  }
  {
    // Signed out, by the address of a table: the gate, and nothing of the table.
    const c = await context(browser, {});
    const p = await c.newPage();
    track(p);
    await p.addInitScript(() => localStorage.removeItem('tm_user'));
    await p.goto(`${base}/online/t1`);
    ok(g.key, 'a table, signed out: the gate, and it leads back to the table', await p.getByRole('button', { name: 'Sign in / Register' }).waitFor({ timeout: 15000 }).then(() => p.evaluate(() => sessionStorage.getItem('bird_wanted') === 'online/t1'), () => false));
    await c.close();
  }
}
async function checkEve(browser, g, base, track) {
  for (const mode of ['slow', 'failed', 'failed and not deleted', 'left in between']) {
    const c = await context(browser, { signedIn: true });
    let row = null;
    let puts = 0;
    const seen = [];
    /** The server as it is: a row made in 1345 from what it was asked, and a save refused when it is behind. */
    const serveRow = async page => {
      await page.route('**/api/play/**', async route => {
        const req = route.request();
        if (noTables(route)) return;
        const at = new URL(req.url()).searchParams.get('id');
        const m = req.method();
        if (m === 'POST') {
          const b = req.postDataJSON();
          const state = await page.evaluate(async b => { const { createInitialState, setupFrom } = await import('/src/sim/state.ts'); return createInitialState('00000000-0000-4000-8000-000000001484', String(b.name).trim().slice(0, 40), { setup: setupFrom(b.setup), seed: b.seed?.slice(0, 64), createdAt: 1 }); }, b);
          row = { state, version: 0 };
          return route.fulfill({ status: 201, json: { gameId: state.id, state, version: 0 } });
        }
        if (m === 'DELETE') { if (mode === 'failed and not deleted') return route.abort(); row = null; return route.fulfill({ status: 200, json: { success: true } }); }
        if (m === 'PUT') {
          puts++;
          if (mode === 'slow') await wait(1800);
          if (mode.startsWith('failed') && puts === 1) return route.abort();
          if (mode === 'left in between' && puts === 1) return; // never answered: the page is gone by then
          const b = req.postDataJSON();
          if (!row) return route.fulfill({ status: 404, json: {} });
          if (b.version !== undefined && b.version !== row.version) return route.fulfill({ status: 409, json: {} });
          row = { state: b.state, version: row.version + 1 };
          return route.fulfill({ status: 200, json: { version: row.version } });
        }
        if (at) return row ? route.fulfill({ status: 200, json: { state: row.state, version: row.version } }) : route.fulfill({ status: 404, json: { message: 'Game not found' } });
        return route.fulfill({ status: 200, json: { saves: row ? [{ id: row.state.id, name: row.state.name, turn: 1345 + Math.floor(row.state.tick / 2400), status: 'active', savedAt: 1 }] : [] } });
      });
    };
    let p = await c.newPage();
    track(p);
    await serveRow(p);
    /** What the page says the year is, looked at all the while: once it says 1345 it has shown the wrong dale. */
    const watch = page => page.addInitScript(() => { window.__years = new Set(); setInterval(() => { const w = document.querySelector('[data-testid=when]')?.textContent; if (w) window.__years.add(w); }, 40); });
    await watch(p);
    await p.goto(base + '/');
    await p.locator('[data-testid=preset-eve]').click();
    await p.locator('[data-testid=begin]').click();
    if (mode.startsWith('failed')) {
      const said = await p.locator('[data-testid=refused]').waitFor({ timeout: 15000 }).then(() => p.locator('[data-testid=refused]').innerText(), () => '');
      ok(g.key, `Bosworth by itself, ${mode}: it says so, and nobody goes anywhere`, /nothing was begun/.test(said) && !/\/game\//.test(p.url()), said);
      await wait(400);
      const list = await p.locator('[data-testid=saves]').innerText();
      ok(g.key, `Bosworth by itself, ${mode}: no dale of 1345 is left in the list`, !/1345/.test(list), list.replace(/\s+/g, ' ').slice(0, 120));
      if (mode === 'failed') { ok(g.key, 'Bosworth by itself, failed: Try again is offered', (await p.locator('[data-testid=begin]').innerText()) === 'Try again'); await p.locator('[data-testid=begin]').click(); } else await p.locator('[data-testid=saves]').getByRole('button', { name: 'Continue' }).click();
    }
    if (mode === 'left in between') {
      for (let i = 0; i < 80 && !puts; i++) await wait(100);
      await p.close();
      p = await c.newPage();
      track(p);
      await serveRow(p);
      await watch(p);
      await p.goto(`${base}/game/${row.state.id}`);
    }
    const opened = await p.locator('[data-testid=when]').waitFor({ timeout: 30000 }).then(() => true, () => false);
    await wait(1200);
    seen.push(...(await p.evaluate(() => [...window.__years])));
    ok(g.key, `Bosworth by itself, ${mode}: it opens in 1484, and never in 1345`, opened && seen.length > 0 && seen.every(x => /1484/.test(x)), seen.join(', '));
    ok(g.key, `Bosworth by itself, ${mode}: the house is on the account, under its own name`, row !== null && row.state.tick > 0 && !/not ready/.test(row.state.name) && !/house of 1484/.test(row.state.seed), row && `${row.state.name}, tick ${row.state.tick}`);
    await p.locator('[data-testid=opening-close]').click({ timeout: 8000 });
    const from = row.version;
    await wait(1500);
    await p.locator('[data-testid=save]').click();
    for (let i = 0; i < 60 && row.version === from; i++) await wait(100);
    ok(g.key, `Bosworth by itself, ${mode}: and it goes on saving`, row.version > from && (await p.locator('.bb-alert').count()) === 0, `version ${from} to ${row.version}`);
    await c.close();
  }
}

/** Stopping and coming back: the list on another device, a save that will not go through, two tabs, and a game that falls over. */
async function checkKeeping(browser, g, base, track) {
  const read = name => JSON.parse(require('node:zlib').gunzipSync(require('node:fs').readFileSync(path.join(ROOT, g.dir, `scripts/look/${name}.json.gz`))));
  const T = id => `[data-testid=${id}]`;
  /** The account: one dale, and how saves are met just now. */
  const account = state => ({ row: { state, version: 4 }, mode: 'well', puts: 0 });
  const serveIt = (page, first, second) => page.route('**/api/play/**', async route => {
    const req = route.request();
    if (noTables(route)) return;
    const asked = new URL(req.url()).searchParams.get('id');
    const a = second && asked === second.row.state.id ? second : first;
    if (a.mode === 'denied') return route.fulfill({ status: 403, json: { message: 'no', code: 'no_game_access' } });
    if (req.method() === 'DELETE') { a.gone = true; return route.fulfill({ status: 200, json: { success: true } }); }
    if (req.method() === 'PUT') {
      if (a.delay) await wait(a.delay);
      if (a.mode === 'hangs') return; // never answered
      if (a.mode === 'reply lost') { a.mode = 'well'; a.row = { state: req.postDataJSON().state, version: a.row.version + 1 }; return route.abort(); }
      if (a.mode === 'offline') return route.abort();
      if (a.mode === 'expired') return route.fulfill({ status: 401, json: { message: 'expired' } });
      if (a.mode === 'full') return route.fulfill({ status: 413, json: { message: 'full' } });
      const b = req.postDataJSON();
      if (b.version !== a.row.version) return route.fulfill({ status: 409, json: {} });
      a.puts++;
      a.row = { state: b.state, version: a.row.version + 1 };
      return route.fulfill({ status: 200, json: { version: a.row.version } });
    }
    if (a.mode === 'offline') return route.abort();
    if (new URL(req.url()).searchParams.get('id')) return route.fulfill({ status: 200, json: { state: a.row.state, version: a.row.version } });
    return route.fulfill({ status: 200, json: { saves: a.gone ? [] : [{ id: a.row.state.id, name: a.row.state.name, turn: 1345 + Math.floor(a.row.state.tick / 2400), status: 'active', savedAt: 1 }] } });
  });
  const open = async (c, a, from = '', b = undefined) => { const p = await c.newPage(); track(p); await serveIt(p, a, b); await p.goto(from ? base + from : `${base}/game/${a.row.state.id}`); return p; };
  const until = async (f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(100)) if (await f()) return true; return false; };
  const dale = async p => { await p.locator('canvas.bb-dale').waitFor({ timeout: 30000 }); await wait(500); };
  const resume = async p => { if (await p.locator(T('resume')).count()) await p.locator(T('resume')).click(); };

  // The list, on a device that has never opened it.
  let a = account(read('saga_story')['6-mid']);
  const name = a.row.state.name;
  let c = await context(browser, { signedIn: true });
  let p = await open(c, a);
  await dale(p); await resume(p); await wait(1500);
  await p.locator(T('save')).click();
  ok(g.key, 'the dale is saved with its chapter after its name', await until(() => a.puts > 0) && a.row.state.name === `${name} (Chapter 6, The King on the Fell)`, a.row.state.name);
  await c.close();
  c = await context(browser, { signedIn: true });
  p = await open(c, a, '/');
  await p.locator('.bb-saves li').waitFor({ timeout: 15000 });
  const listed = (await p.locator('.bb-saves li').innerText()).replace(/\s+/g, ' ');
  ok(g.key, 'another device names the chapter and the year, and the dale by its own name', listed.startsWith(`${name} Chapter 6, The King on the Fell, in 14`), listed);
  await p.getByRole('button', { name: 'Continue' }).click();
  await dale(p);
  ok(g.key, 'and opened there it has its own name', (await p.locator('.bb-bar h1').innerText()) === name);
  await c.close();

  // The list itself will not come: nobody with a dale is told he has none.
  a.mode = 'offline';
  c = await context(browser, { signedIn: true });
  p = await open(c, a, '/');
  const lost = await p.locator(T('list-lost')).innerText({ timeout: 15000 }).catch(() => '');
  a.mode = 'well';
  await p.locator(T('list-lost')).getByRole('button', { name: 'Try again' }).click({ timeout: 5000 }).catch(() => {});
  ok(g.key, 'the list will not come: it says so, and Try again brings it', /could not be fetched/.test(lost) && (await p.locator('.bb-saves li').waitFor({ timeout: 8000 }).then(() => true, () => false)), lost.replace(/\s+/g, ' '));
  await c.close();

  // A save that will not go through, the page shut on it, and the dale opened again when all is well.
  for (const [mode, says, way] of [['offline', /could not be saved .* just now/, 'Try now'], ['expired', /sign-in has expired/, 'Sign in again'], ['full', /no room left/, 'Your dales']]) {
    a = account(read('s_sum'));
    c = await context(browser, { signedIn: true });
    p = await open(c, a);
    await dale(p);
    a.mode = mode;
    await resume(p); await wait(1500);
    await p.locator(T('save')).click();
    const said = await p.locator(T('save-trouble')).innerText({ timeout: 15000 }).catch(() => '');
    ok(g.key, `a save refused (${mode}): it says so, and what to do`, says.test(said) && said.includes(way), said.replace(/\s+/g, ' '));
    ok(g.key, `a save refused (${mode}): and says it once`, (await p.locator('[role=alert]').filter({ hasText: says }).count()) === 1);
    await wait(1500);
    if (mode === 'expired') {
      await p.route('**/thrash-margin/login**', r => r.fulfill({ contentType: 'text/html', body: 'sign in' }));
      await p.locator(T('save-way')).click();
      await p.waitForURL(/login/, { timeout: 8000 }).catch(() => {});
      ok(g.key, 'an expired sign-in leads to the sign-in page, and back to this dale', decodeURIComponent(p.url()).endsWith(`next=/game/${a.row.state.id}`), p.url());
      // Signed in again, as the sign-in page would leave it.
      await c.addInitScript(jwt => { localStorage.setItem('tm_token', jwt); localStorage.setItem('tm_last_active', String(Date.now())); }, FAKE_JWT);
    } else await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    const held = await p.evaluate(id => JSON.parse(localStorage.getItem(`bird_unsaved_local-dev_${id}`) || 'null')?.state.tick ?? 0, a.row.state.id);
    const old = a.row.state.tick;
    await p.close();
    a.mode = 'well';
    p = await open(c, a);
    await dale(p);
    ok(g.key, `a save refused (${mode}): opened again, it goes on from where it was, and is saved`, held > old && await until(() => a.row.state.tick >= held), `tick ${old} on the account, ${held} held, ${a.row.state.tick} now`);
    ok(g.key, `a save refused (${mode}): and nothing is held any longer`, await until(() => p.evaluate(id => !localStorage.getItem(`bird_unsaved_local-dev_${id}`), a.row.state.id), 3000) && (await p.locator(T('save-trouble')).count()) === 0);
    await c.close();
  }

  /** An order: another wage than the one that is paid. */
  const order = async p => { if (!(await p.locator(T('manor')).count())) await p.locator(T('manor-open')).click(); await p.locator(`${T('manor')} button[aria-pressed=false]:not([role=tab])`).first().click(); };
  const holding = (p, id) => p.evaluate(id => { const v = localStorage.getItem(`bird_unsaved_local-dev_${id}`); return v ? JSON.parse(v).state.orders : null; }, id);

  // A save that was stored, and only its answer lost: it is nobody else's.
  for (const shut of [false, true]) {
    a = account(read('s_sum'));
    c = await context(browser, { signedIn: true });
    p = await open(c, a);
    await dale(p);
    const from = a.row.state.orders;
    a.mode = 'reply lost';
    await order(p);
    await until(() => a.mode === 'well');
    await p.locator(T('save-trouble')).waitFor({ timeout: 8000 }).catch(() => {});
    await order(p);
    if (shut) { await wait(200); await p.close(); p = await open(c, a); await dale(p); }
    const at = await until(() => a.row.state.orders === from + 2);
    ok(g.key, `an answer lost${shut ? ', and the dale opened again' : ''}: it goes on, and nothing is put down to another tab`, at && await until(async () => (await p.locator(T('save-trouble')).count()) === 0, 3000), `${a.row.state.orders - from} orders of 2 on the account`);
    await c.close();
  }

  // A save on its way that never gets there, and the tab shut on it.
  a = account(read('s_sum'));
  c = await context(browser, { signedIn: true });
  const beside = await open(c, a, '/');
  p = await open(c, a);
  await dale(p);
  a.mode = 'hangs';
  await order(p);
  await wait(400);
  const orders = a.row.state.orders + 1;
  await p.close({ runBeforeUnload: true });
  ok(g.key, 'the tab shut with a save on its way: it is held here', await until(async () => (await holding(beside, a.row.state.id)) === orders, 4000), `${await holding(beside, a.row.state.id)} orders held of ${orders}`);
  p = await open(c, a);
  await dale(p);
  ok(g.key, 'a save that takes too long is spoken of', await p.locator(T('save-trouble')).filter({ hasText: 'taking a long time' }).waitFor({ timeout: 20000 }).then(() => true, () => false));
  await c.close();

  // To the list and back before the last save is in.
  a = account(read('s_sum'));
  a.delay = 2500;
  c = await context(browser, { signedIn: true });
  p = await open(c, a);
  await dale(p);
  const was = a.row.state.orders;
  await order(p);
  await p.locator('.bb-back').click();
  await p.locator('.bb-saves li').first().waitFor({ timeout: 10000 });
  await p.getByRole('button', { name: 'Continue' }).click();
  await dale(p);
  a.delay = 0;
  await order(p);
  ok(g.key, 'to the list and back before the save is in: both orders are kept, and there is no other tab', await until(() => a.row.state.orders === was + 2) && await until(async () => (await p.locator(T('save-trouble')).count()) === 0, 3000), `${a.row.state.orders - was} orders of 2`);
  await c.close();

  // From one dale to another by the browser's own back.
  a = account(read('s_sum'));
  const other = account(read('war_peace'));
  c = await context(browser, { signedIn: true });
  p = await open(c, a, '', other);
  await dale(p);
  await p.evaluate(to => { history.pushState(null, '', to); window.dispatchEvent(new PopStateEvent('popstate')); }, `/game/${other.row.state.id}`);
  await p.waitForFunction(n => document.querySelector('.bb-bar h1')?.textContent === n, other.row.state.name, { timeout: 20000 });
  await dale(p); await resume(p); await wait(3000);
  const [mine, theirs] = [a.row.state.tick, other.row.state.tick];
  await p.goBack();
  ok(g.key, 'from one dale straight to another: the one left is saved, and under its own name', await until(() => other.row.state.tick > theirs + 5) && other.row.state.id !== a.row.state.id && a.row.state.tick === mine, `tick ${theirs} to ${other.row.state.tick}`);
  await c.close();

  // Forgotten with its dale, and never another account's.
  a = account(read('s_sum'));
  a.mode = 'offline';
  c = await context(browser, { signedIn: true });
  a.mode = 'well';
  p = await open(c, a);
  await dale(p);
  a.mode = 'offline';
  await order(p);
  await p.locator(T('save-trouble')).waitFor({ timeout: 8000 }).catch(() => {});
  const kept = await holding(p, a.row.state.id);
  a.mode = 'well';
  const somebody = await c.newPage();
  await serveIt(somebody, a);
  await somebody.addInitScript(() => localStorage.setItem('tm_user', JSON.stringify({ userId: 'somebody-else', username: 'somebody-else', isAdmin: false })));
  await somebody.goto(`${base}/game/${a.row.state.id}`);
  await dale(somebody); await wait(800);
  ok(g.key, 'another account on the same computer is given nothing that was held for the first', kept === a.row.state.orders + 1 && a.puts === 0 && (await holding(somebody, a.row.state.id)) === kept);
  await somebody.close();
  a.mode = 'denied';
  await order(p);
  ok(g.key, 'the game turned off for an account, in play: it says what it is', await p.locator(T('save-trouble')).filter({ hasText: 'turned off for your account' }).waitFor({ timeout: 8000 }).then(() => true, () => false));
  await p.goto(`${base}/`);
  const off = await p.locator(T('list-lost')).innerText({ timeout: 8000 }).catch(() => '');
  ok(g.key, 'and at the list, and not that the connection is bad', /turned off for your account/.test(off) && !/connection/.test(off), off.replace(/\s+/g, ' '));
  a.mode = 'well';
  await p.goto(`${base}/`);
  await p.evaluate(() => localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false })));
  await p.reload();
  await p.getByRole('button', { name: 'Delete', exact: true }).click();
  await p.getByRole('button', { name: 'Delete it' }).click();
  ok(g.key, 'a dale deleted leaves nothing held behind it', await until(async () => (await holding(p, a.row.state.id)) === null, 5000));
  await c.close();

  // An order that breaks the drawing is on the account before it is drawn. The dale opens as it last was on the screen.
  a = account(read('s_sum'));
  c = await context(browser, { signedIn: true });
  p = await open(c, a);
  const good = a.row.state.orders;
  await p.route('**/src/components/Supply.tsx*', r => r.fulfill({ contentType: 'text/javascript', body: `export function SupplyStrip({ state }) { if (state.orders > ${good}) throw new Error('made to fall over'); return null; }` }));
  await p.reload();
  await dale(p);
  await order(p);
  await p.locator(T('fault')).waitFor({ timeout: 8000 }).catch(() => {});
  await until(() => a.puts > 0);
  const sentBad = a.row.state.orders;
  await p.locator(T('fault-again')).click();
  await dale(p); await wait(1000);
  ok(g.key, 'an order that cannot be drawn: the dale opens again as it was before it', sentBad === good + 1 && (await p.locator(T('fault')).count()) === 0 && await until(() => a.row.state.orders === good), `sent with ${sentBad} orders, and now ${a.row.state.orders} of ${good}`);
  await c.close();

  // Two tabs on one dale: the one behind stops, says so, and can be brought up to date.
  a = account(read('s_sum'));
  c = await context(browser, { signedIn: true });
  p = await open(c, a);
  await dale(p);
  const q = await open(c, a);
  await dale(q); await resume(q); await wait(1500);
  await q.locator(T('save')).click();
  await until(() => a.puts > 0);
  await q.locator(T('pause')).click(); await wait(1200);
  const later = a.row.state.tick;
  await p.bringToFront(); await resume(p); await wait(1200);
  await p.locator(T('save')).click();
  const told = await p.locator(T('save-trouble')).innerText({ timeout: 15000 }).catch(() => '');
  ok(g.key, 'two tabs: the one behind says so and stops the clock', /another tab/.test(told) && (await p.locator(T('resume')).count()) === 1, told.replace(/\s+/g, ' '));
  ok(g.key, 'two tabs: nothing newer was written over', a.row.state.tick === later);
  await p.locator(T('save-way')).click();
  await dale(p);
  await resume(p); await wait(1200);
  await p.locator(T('save')).click();
  ok(g.key, 'two tabs: loaded again, it goes on from the later one', await until(() => a.row.state.tick > later) && (await p.locator(T('save-trouble')).count()) === 0);
  await c.close();

  // The game itself falls over, in the middle of play.
  a = account(read('s_sum'));
  c = await context(browser, { signedIn: true });
  p = await open(c, a);
  await dale(p); await resume(p); await wait(1500);
  await p.locator(T('save')).click();
  await until(() => a.puts > 0);
  const [puts, safe] = [a.puts, JSON.stringify(a.row.state)];
  await p.evaluate(() => { const real = Array.prototype.filter; window.__mend = () => { Array.prototype.filter = real; }; Array.prototype.filter = function (...a) { if (/\/src\/sim\//.test(new Error().stack)) throw new Error('made to fall over'); return real.apply(this, a); }; });
  const fault = await p.locator(T('fault')).innerText({ timeout: 8000 }).catch(() => '');
  await p.evaluate(() => window.__mend());
  ok(g.key, 'the game falls over: never a blank page, but what happened and the way back', /not|nothing you did/.test(fault) && /Open the dale again/.test(fault) && /made to fall over/.test(await p.locator(`${T('fault')} pre`).textContent().catch(() => '')), fault.replace(/\s+/g, ' ').slice(0, 160));
  await wait(1500);
  await p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await wait(400);
  ok(g.key, 'the game falls over: the last save is as it was', a.puts - puts <= 1 && (a.puts === puts ? JSON.stringify(a.row.state) === safe : a.row.state.tick >= JSON.parse(safe).tick), `${a.puts - puts} saves after`);
  await p.locator(T('fault-again')).click();
  await dale(p);
  ok(g.key, 'the game falls over: and the dale opens again', (await p.locator(T('fault')).count()) === 0);
  await c.close();
}

async function checkGame(browser, g) {
  const base = `http://localhost:${g.port}`;
  const pageErrors = [];
  const track = p => p.on('pageerror', e => pageErrors.push(String(e)));

  // A real state to serve, made the way a player makes one (the local path, no token).
  let c = await context(browser);
  let p = await c.newPage();
  track(p);
  await p.goto(base + '/');
  await p.getByRole('button', { name: g.begin }).first().click();
  await p.waitForURL(/\/game\//, { timeout: 15000 });
  const id = p.url().split('/game/')[1].split(/[?#]/)[0];
  if (g.key === 'niccolo') await p.getByRole('button', { name: 'Get to work' }).click({ timeout: 5000 }).catch(() => {});
  // A first page to be read before the tour (`first`: the button that puts it away).
  if (g.first) await p.locator(g.first).click({ timeout: 8000 }).catch(() => {});
  const tourSel = g.tourSel ?? (g.key === 'niccolo' ? 'button:has-text("Skip"), button:has-text("Explore on my own")' : '[data-tour-target], [data-tour-manual]');
  if (g.tour !== false) ok(g.key, 'guided tour still offered once the game opens', await p.locator(tourSel).first().waitFor({ timeout: 5000 }).then(() => true, () => false));
  else await p.locator('[data-testid=battlefield]').waitFor({ timeout: 10000 }).catch(() => {});
  const state = await p.evaluate(id => {
    let best = null;
    for (let i = 0; i < localStorage.length; i++) {
      const v = localStorage.getItem(localStorage.key(i));
      if (!v || !v.includes(id)) continue;
      try { const o = JSON.parse(v); if (o && o.id === id && (!best || v.length > JSON.stringify(best).length)) best = o; } catch { /* not JSON */ }
    }
    return best;
  }, id);
  ok(g.key, 'captured a state to serve', !!state);
  await c.close();
  const served = () => ({ status: 200, json: { state, version: 1 } });

  // Slow load, both modes: hidden for 300ms, visible after; the game opens when the save lands.
  // The saves list on the lobby: placeholder rows, then gone.
  for (const theme of ['light', 'dark']) {
    c = await context(browser, { theme, signedIn: true });
    p = await c.newPage();
    track(p);
    const looked = await firstLook(p, '[data-testid=loading-screen] .wsl-loader');
    await serve(p, { delay: 2500, game: served });
    await p.goto(`${base}/game/${id}`);
    const early = await looked();
    ok(g.key, `[${theme}] loader hidden for the first 300ms`, early !== null && early < 0.2, `opacity ${early}`);
    await wait(900);
    const late = await opacity(p, '[data-testid=loading-screen] .wsl-loader');
    ok(g.key, `[${theme}] loader visible after the delay`, late !== null && late > 0.9, `opacity ${late}`);
    const opened = await p.locator('[data-testid=loading-screen]').waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false);
    ok(g.key, `[${theme}] game opens when the save arrives`, opened);

    await p.goto(base + '/');
    await wait(900);
    ok(g.key, `[${theme}] lobby shows placeholder rows while saves load`, (await p.locator('[data-testid=loading-rows]').count()) > 0);
    // Wait for none at all: a lobby may hold several lists (Fireline lists campaigns and battles), and
    // locator.waitFor demands exactly one match, so it errors, rather than waits, when there are two.
    const gone = await p.waitForFunction(() => !document.querySelector('[data-testid=loading-rows]'), null, { timeout: 8000 }).then(() => true, () => false);
    ok(g.key, `[${theme}] placeholder rows go once the list answers`, gone);
    await c.close();
  }

  // A load that hangs: after 8 seconds the loader offers a way out, and Try again works.
  c = await context(browser, { signedIn: true });
  p = await c.newPage();
  track(p);
  let hang = true;
  await p.route('**/api/play/**', async route => {
    const req = route.request();
    if (!new URL(req.url()).searchParams.get('id')) return route.fulfill({ status: 200, json: { saves: [] } });
    if (hang) return; // never answered
    return route.fulfill(served());
  });
  await p.goto(`${base}/game/${id}`);
  await wait(2000);
  const hiddenEarly = await p.locator('[data-testid=loading-slow]').evaluate(e => getComputedStyle(e).visibility).catch(() => 'missing');
  ok(g.key, 'slow-load actions hidden (and unfocusable) at 2s', hiddenEarly === 'hidden', hiddenEarly);
  await wait(7000);
  const shownLate = await p.locator('[data-testid=loading-slow]').evaluate(e => getComputedStyle(e).visibility).catch(() => 'missing');
  ok(g.key, 'slow-load actions offered after 8s', shownLate === 'visible', shownLate);
  hang = false;
  await p.locator('[data-testid=loading-slow]').getByRole('button', { name: 'Try again' }).click({ timeout: 3000 }).catch(() => {});
  ok(g.key, 'Try again on a hung load opens the game',
    await p.locator('[data-testid=loading-screen]').waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false));
  await c.close();

  // A failed load: error view at once, Try again re-fetches. Dev mode's StrictMode loads twice, so
  // the server keeps failing until Try again is pressed.
  c = await context(browser, { signedIn: true });
  p = await c.newPage();
  track(p);
  let fail = true;
  let calls = 0;
  await serve(p, { game: () => { calls++; return fail ? { status: 500, json: { message: 'The server could not load this game (test).' } } : served(); } });
  await p.goto(`${base}/game/${id}`);
  const errShown = await p.locator('[data-testid=loading-error]').waitFor({ timeout: 5000 }).then(() => true, () => false);
  ok(g.key, 'failed load shows the error view, role=alert', errShown && (await p.locator('[data-testid=loading-error]').getAttribute('role')) === 'alert');
  const before = calls;
  fail = false;
  await p.getByRole('button', { name: 'Try again' }).click({ timeout: 5000 }).catch(() => {});
  const recovered = await p.locator('[data-testid=loading-error]').waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false);
  ok(g.key, 'Try again re-fetches and opens the game', recovered && calls > before, `requests ${before} -> ${calls}`);
  await c.close();

  // An expired sign-in: say so plainly, no Try again, and Sign in again lands on the sign-in panel.
  c = await context(browser, { signedIn: true });
  p = await c.newPage();
  track(p);
  await serve(p, { game: () => ({ status: 401, json: { message: 'Unauthorized' } }) });
  await p.goto(`${base}/game/${id}`);
  await p.locator('[data-testid=loading-error]').waitFor({ timeout: 5000 }).catch(() => {});
  const text = (await p.locator('[data-testid=loading-error]').innerText().catch(() => '')).trim();
  const retry = await p.locator('[data-testid=loading-error]').getByRole('button', { name: 'Try again' }).count();
  ok(g.key, 'expired sign-in: plain message, no Try again', text.includes(SIGN_IN_AGAIN) && retry === 0, text.split('\n')[0]);
  await p.getByRole('button', { name: 'Sign in again' }).click({ timeout: 3000 }).catch(() => {});
  await wait(800);
  const after = await p.evaluate(() => ({ path: location.pathname, token: localStorage.getItem('tm_token'), user: localStorage.getItem('tm_user') }));
  ok(g.key, 'Sign in again clears the session and returns to the lobby',
    !after.path.includes('/game/') && after.token === null && after.user === null, JSON.stringify(after));
  await c.close();

  // Reduced motion: the loader appears, after its delay, and nothing in it moves.
  c = await context(browser, { signedIn: true, reduced: true });
  p = await c.newPage();
  const rmLooked = await firstLook(p, '.wsl-loader');
  await serve(p, { delay: 3000, game: served });
  await p.goto(`${base}/game/${id}`);
  const rmEarly = await rmLooked();
  await wait(700);
  const rm = await p.evaluate(() => {
    const els = [...document.querySelectorAll('[data-testid=loading-screen] svg *')];
    const l = document.querySelector('.wsl-loader');
    return { parts: els.length, moving: els.filter(e => getComputedStyle(e).animationName !== 'none').length, opacity: l ? Number(getComputedStyle(l).opacity) : null };
  });
  ok(g.key, 'reduced motion: still delayed, then shown, nothing moving',
    rmEarly !== null && rmEarly < 0.2 && rm.parts > 0 && rm.moving === 0 && rm.opacity > 0.9, JSON.stringify({ early: rmEarly, ...rm }));
  await c.close();

  // Motion: off (the portal's own setting, lib/motion.ts) stills the loader the same way, with no
  // OS reduced-motion preference set.
  c = await context(browser, { signedIn: true, pace: 'off' });
  p = await c.newPage();
  await serve(p, { delay: 3000, game: served });
  await p.goto(`${base}/game/${id}`);
  await wait(820);
  const mo = await p.evaluate(() => {
    const els = [...document.querySelectorAll('[data-testid=loading-screen] svg *')];
    const l = document.querySelector('.wsl-loader');
    return { parts: els.length, moving: els.filter(e => getComputedStyle(e).animationName !== 'none').length, opacity: l ? Number(getComputedStyle(l).opacity) : null };
  });
  ok(g.key, 'Motion: off: loader shown, nothing moving', mo.parts > 0 && mo.moving === 0 && mo.opacity > 0.9, JSON.stringify(mo));
  await c.close();

  // The CSS-only loader in index.html while the bundle is held back, both modes; then its
  // colours checked against the game's real tokens, which it copies by hand.
  for (const theme of ['light', 'dark']) {
    c = await context(browser, { theme });
    p = await c.newPage();
    let release;
    const held = new Promise(r => { release = r; });
    await p.route(/\/src\/main\.tsx/, async route => { await held; route.continue(); });
    await p.goto(base + '/', { waitUntil: 'commit' });
    await wait(1000);
    const boot = await opacity(p, '[data-testid=boot-loader]');
    ok(g.key, `[${theme}] static loader covers the bundle download`, boot !== null && boot > 0.9, `opacity ${boot}`);
    release();
    await p.waitForFunction(() => !document.querySelector('[data-testid=boot-loader]'), null, { timeout: 15000 }).catch(() => {});
    await wait(300);
    const drift = await p.evaluate(accentVar => {
      const cs = getComputedStyle(document.documentElement);
      const v = n => cs.getPropertyValue(n).trim().toLowerCase();
      return [['--boot-ground', '--ui-ground'], ['--boot-soft', '--ui-text-soft'], ['--boot-accent', accentVar]]
        .filter(([a, b]) => v(a) !== v(b)).map(([a, b]) => `${a} ${v(a)} != ${b} ${v(b)}`);
    }, g.accentVar);
    ok(g.key, `[${theme}] static loader colours match the game's tokens`, drift.length === 0, drift.join('; '));
    await c.close();
  }

  // Begin: one busy ring, on the button pressed.
  c = await context(browser, { signedIn: true });
  p = await c.newPage();
  await p.route('**/api/play/**', async route => {
    if (route.request().method() === 'POST') { await wait(3000); return route.fulfill({ status: 500, json: { message: 'test' } }); }
    return route.fulfill({ status: 200, json: { saves: [] } });
  });
  await p.goto(base + '/');
  await p.getByRole('button', { name: g.begin }).first().click();
  await wait(400);
  ok(g.key, 'Begin shows one busy ring while the game is created', (await p.locator('button .wsl-busy').count()) === 1);
  await c.close();

  // Rise of The Bird and The Bastard: Bosworth by itself is begun as a row of 1345 and given its house after (src/hooks/eveHouse.ts). However
  // slow that is, and wherever it is cut off, nobody is ever shown the dale of 1345.
  if (g.key === 'bird-and-bastard') await checkEve(browser, g, base, track);
  if (g.key === 'bird-and-bastard') await checkTable(browser, g, base, track);
  if (g.key === 'bird-and-bastard') await checkKeeping(browser, g, base, p => p.on('pageerror', e => { if (!/made to fall over/.test(String(e))) pageErrors.push(String(e)); }));

  // Banco di Niccolò loads in two stages (code chunk, then save): one fade-in, no blink between.
  if (g.key === 'niccolo') {
    c = await context(browser, { signedIn: true });
    p = await c.newPage();
    await p.route(/\/src\/pages\/GameScreen\.tsx/, async route => { await wait(1000); route.continue(); });
    await serve(p, { delay: 1500, game: served });
    const t0 = Date.now();
    await p.goto(`${base}/game/${id}`, { waitUntil: 'commit' });
    let seen = false;
    let blinks = 0;
    while (Date.now() - t0 < 3500) {
      const o = await opacity(p, '.wsl-loader');
      if (o !== null && o > 0.9) seen = true;
      else if (seen && o !== null && o < 0.5) blinks++;
      await wait(50);
    }
    ok(g.key, 'two-stage load: no blink at the handover', seen && blinks === 0, `blink samples ${blinks}`);
    await c.close();
  }

  ok(g.key, 'no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
}

/**
 * The Founder's Ledger has no lobby, no Begin and no /game/:id: the app opens the account's one
 * ledger straight away (list, create if none, then load by id; pages/LedgerScreen.tsx). So it gets
 * its own run of the same standard, plus a colour check: it names its palette differently and hands
 * it to the shared loader through --ui-* aliases in styles.css, which were once missing (the words
 * and the error glyph came out in the portal's greys and red around a green motif).
 */
async function checkLedger(browser, g) {
  const base = `http://localhost:${g.port}`;
  const pageErrors = [];
  const track = p => p.on('pageerror', e => pageErrors.push(String(e)));
  const LEDGER_ID = 'ledger-check-1';
  // The engine starts a fresh ledger from a null state, as it does on an account's first visit.
  const opened = () => ({ status: 200, json: { state: null, version: 1 } });
  const route = (page, { delay = 0, one }) =>
    page.route('**/api/play/**', async r => {
      const req = r.request();
      if (delay) await wait(delay);
      if (req.method() !== 'GET') return r.fulfill({ status: 200, json: { ok: true, version: 2 } });
      if (!new URL(req.url()).searchParams.get('id')) return r.fulfill({ status: 200, json: { saves: [{ id: LEDGER_ID }] } });
      return r.fulfill(one());
    });
  const ready = p => p.waitForFunction(() => {
    const host = document.querySelector('.fl-host');
    return !document.querySelector('[data-testid=loading-screen]') && host && !host.hidden && host.childElementCount > 0;
  }, null, { timeout: 8000 }).then(() => true, () => false);
  // The colour a token resolves to here, as the browser would paint it.
  const resolve = (p, token) => p.evaluate(t => {
    const s = document.createElement('span');
    s.style.color = `var(${t})`;
    document.body.appendChild(s);
    const c = getComputedStyle(s).color;
    s.remove();
    return c;
  }, token);

  for (const theme of ['light', 'dark']) {
    const c = await context(browser, { theme, signedIn: true });
    const p = await c.newPage();
    track(p);
    await route(p, { delay: 2500, one: opened });
    await p.goto(base + '/');
    await wait(120);
    const early = await opacity(p, '[data-testid=loading-screen] .wsl-loader');
    ok(g.key, `[${theme}] loader hidden for the first 300ms`, early !== null && early < 0.2, `opacity ${early}`);
    await wait(900);
    const late = await opacity(p, '[data-testid=loading-screen] .wsl-loader');
    ok(g.key, `[${theme}] loader visible after the delay`, late !== null && late > 0.9, `opacity ${late}`);
    const caption = await p.locator('[data-testid=loading-screen] p').first().evaluate(e => getComputedStyle(e).color).catch(() => null);
    const muted = await resolve(p, '--muted');
    ok(g.key, `[${theme}] loader caption in the game's own --muted`, caption === muted, `${caption} vs ${muted}`);
    ok(g.key, `[${theme}] ledger opens when the save arrives`, await ready(p));
    await c.close();
  }

  // A load that hangs: after 8 seconds Try again is offered, and it works.
  {
    const c = await context(browser, { signedIn: true });
    const p = await c.newPage();
    track(p);
    let hang = true;
    await p.route('**/api/play/**', async r => {
      if (hang) return; // never answered
      const req = r.request();
      if (!new URL(req.url()).searchParams.get('id')) return r.fulfill({ status: 200, json: { saves: [{ id: LEDGER_ID }] } });
      return r.fulfill(opened());
    });
    await p.goto(base + '/');
    await wait(2000);
    const hiddenEarly = await p.locator('[data-testid=loading-slow]').evaluate(e => getComputedStyle(e).visibility).catch(() => 'missing');
    ok(g.key, 'slow-load actions hidden (and unfocusable) at 2s', hiddenEarly === 'hidden', hiddenEarly);
    await wait(7000);
    const shownLate = await p.locator('[data-testid=loading-slow]').evaluate(e => getComputedStyle(e).visibility).catch(() => 'missing');
    ok(g.key, 'slow-load actions offered after 8s', shownLate === 'visible', shownLate);
    hang = false;
    await p.locator('[data-testid=loading-slow]').getByRole('button', { name: 'Try again' }).click({ timeout: 3000 }).catch(() => {});
    ok(g.key, 'Try again on a hung load opens the ledger', await ready(p));
    await c.close();
  }

  // A failed load: error view at once, in the game's own --bad, and Try again recovers.
  {
    const c = await context(browser, { signedIn: true });
    const p = await c.newPage();
    track(p);
    let fail = true;
    let calls = 0;
    await route(p, { one: () => { calls++; return fail ? { status: 500, json: { message: 'The server could not open this ledger (test).' } } : opened(); } });
    await p.goto(base + '/');
    const shown = await p.locator('[data-testid=loading-error]').waitFor({ timeout: 5000 }).then(() => true, () => false);
    ok(g.key, 'failed load shows the error view, role=alert', shown && (await p.locator('[data-testid=loading-error]').getAttribute('role')) === 'alert');
    const glyph = await p.locator('[data-testid=loading-error] svg circle').first().evaluate(e => getComputedStyle(e).stroke).catch(() => null);
    const bad = await resolve(p, '--bad');
    ok(g.key, "error glyph in the game's own --bad", glyph === bad, `${glyph} vs ${bad}`);
    const before = calls;
    fail = false;
    await p.getByRole('button', { name: 'Try again' }).click({ timeout: 5000 }).catch(() => {});
    ok(g.key, 'Try again re-fetches and opens the ledger', (await ready(p)) && calls > before, `requests ${before} -> ${calls}`);
    await c.close();
  }

  // An expired sign-in: plain message, no Try again, a link to sign in that comes back here.
  {
    const c = await context(browser, { signedIn: true });
    const p = await c.newPage();
    track(p);
    await p.route('**/api/play/**', r => r.fulfill({ status: 401, json: { message: 'Unauthorized' } }));
    await p.goto(base + '/');
    await p.locator('[data-testid=loading-error]').waitFor({ timeout: 5000 }).catch(() => {});
    const text = (await p.locator('[data-testid=loading-error]').innerText().catch(() => '')).trim();
    const retry = await p.locator('[data-testid=loading-error]').getByRole('button', { name: 'Try again' }).count();
    const href = await p.getByRole('link', { name: 'Sign in again' }).getAttribute('href').catch(() => null);
    ok(g.key, 'expired sign-in: plain message, no Try again, Sign in again link',
      text.includes(SIGN_IN_AGAIN) && retry === 0 && !!href && href.includes('/login') && href.includes('founders-ledger'), `${href}`);
    await c.close();
  }

  // Reduced motion: still delayed, then shown, nothing moving.
  {
    const c = await context(browser, { signedIn: true, reduced: true });
    const p = await c.newPage();
    await route(p, { delay: 3000, one: opened });
    await p.goto(base + '/');
    await wait(120);
    const rmEarly = await opacity(p, '.wsl-loader');
    await wait(700);
    const rm = await p.evaluate(() => {
      const els = [...document.querySelectorAll('[data-testid=loading-screen] svg *')];
      const l = document.querySelector('.wsl-loader');
      return { parts: els.length, moving: els.filter(e => getComputedStyle(e).animationName !== 'none').length, opacity: l ? Number(getComputedStyle(l).opacity) : null };
    });
    ok(g.key, 'reduced motion: still delayed, then shown, nothing moving',
      rmEarly !== null && rmEarly < 0.2 && rm.parts > 0 && rm.moving === 0 && rm.opacity > 0.9, JSON.stringify({ early: rmEarly, ...rm }));
    await c.close();
  }

  // The CSS-only loader in index.html while the bundle is held back, and its hand-copied colours.
  for (const theme of ['light', 'dark']) {
    const c = await context(browser, { theme });
    const p = await c.newPage();
    let release;
    const held = new Promise(r => { release = r; });
    await p.route(/\/src\/main\.tsx/, async r => { await held; r.continue(); });
    await p.goto(base + '/', { waitUntil: 'commit' });
    await wait(1000);
    const boot = await opacity(p, '[data-testid=boot-loader]');
    ok(g.key, `[${theme}] static loader covers the bundle download`, boot !== null && boot > 0.9, `opacity ${boot}`);
    release();
    await p.waitForFunction(() => !document.querySelector('[data-testid=boot-loader]'), null, { timeout: 15000 }).catch(() => {});
    await wait(300);
    const drift = await p.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const v = n => cs.getPropertyValue(n).trim().toLowerCase();
      return [['--boot-ground', '--bg'], ['--boot-soft', '--muted'], ['--boot-accent', '--accent']]
        .filter(([a, b]) => v(a) !== v(b)).map(([a, b]) => `${a} ${v(a)} != ${b} ${v(b)}`);
    });
    ok(g.key, `[${theme}] static loader colours match the game's tokens`, drift.length === 0, drift.join('; '));
    await c.close();
  }

  ok(g.key, 'no page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
}

(async () => {
  const games = GAMES.filter(g => !only || g.key === only);
  if (!games.length) { console.error(`Unknown game "${only}". One of: ${GAMES.map(g => g.key).join(', ')}`); process.exit(2); }
  const servers = [];
  const stop = () => servers.splice(0).forEach(s => { try { process.kill(-s.pid, 'SIGTERM'); } catch { /* already gone */ } });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stop(); process.exit(130); });
  process.on('exit', stop);
  let browser;
  try {
    servers.push(...(await Promise.all(games.map(startServer))));
    browser = await chromium.launch();
    for (const g of games) await (g.ledger ? checkLedger(browser, g) : checkGame(browser, g));
  } finally {
    if (browser) await browser.close();
    stop();
  }
  const failed = results.filter(r => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} loading checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
