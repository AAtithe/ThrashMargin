#!/usr/bin/env node
// Guards the round-one UI polish in a real browser: no sideways scroll, AA text contrast and
// 40px phone tap targets, on every game's lobby and main screen and on the landing page, at phone
// and desktop widths, in light and dark.
//
//   npm run check:ui                              everything
//   npm run check:ui -- tea-race                  one game (or several: tea-race niccolo)
//   npm run check:ui -- landing                   the landing page alone
//   npm run check:ui -- --no-fonts tea-race       the same, as if its fonts had not loaded
//   npm run check:ui -- --report out.json         also write every offender as JSON, by game
//
// Built on scripts/loading-check.cjs: it starts each game's Vite dev server itself (on its own
// ports, 5401-5408, clear of loading-check's 5173-5179 and the tours' 5301-5308), intercepts every
// API call, and sets the stored user, token and theme with addInitScript exactly as a signed-in
// browser holds them. Nothing here touches the sign-in gate, and the fake token never leaves the
// browser. A game to show is made the way loading-check makes one (the lobby's Begin, signed out,
// so it saves locally), then served back through the intercepted API as the account's one save:
// the lobby shows it in its saves list and /game/:id opens it as a cloud game.
//
// What is measured, and every exclusion with its reason, is in scripts/ui-check/audit.cjs.
// Screenshots of every failing screen, offenders outlined in red, go to $UI_OUT (default
// <tmpdir>/ui-check).
//
// Needs Playwright with Chromium. Not part of `npm run check` (no browser on Vercel); CI runs it as
// its own job (.github/workflows/ci.yml).
'use strict';
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { audit } = require('./ui-check/audit.cjs');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  // CI and some machines install Playwright globally (as scripts/tours/run.mjs expects).
  try {
    const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
    ({ chromium } = require(path.join(root, 'playwright')));
  } catch {
    console.error('This check needs Playwright with Chromium: npm i -g playwright && npx playwright install chromium');
    process.exit(2);
  }
}

const ROOT = path.resolve(__dirname, '..');
// `begin` is the lobby button loading-check presses to make a game (scripts/loading-check.cjs).
const GAMES = [
  { key: 'thrash-margin', dir: 'packages/thrash-margin/client', port: 5401, begin: 'Start campaign' },
  { key: 'niccolo', dir: 'packages/niccolo', port: 5402, begin: 'Begin →' },
  { key: 'house-of-niccolo', dir: 'packages/house-of-niccolo', port: 5409, begin: 'Begin →' },
  { key: 'tea-race', dir: 'packages/tea-race', port: 5404, begin: /Begin with/ },
  { key: 'steady-eddie', dir: 'packages/steady-eddie', port: 5405, begin: /Begin with/ },
  { key: 'fireline', dir: 'packages/fireline', port: 5406, begin: /Begin the battle/ },
  { key: 'mahjong', dir: 'packages/mahjong', port: 5411, begin: 'Begin the game' },
  { key: 'bird-and-bastard', dir: 'packages/bird-and-bastard', port: 5412, begin: 'Begin the game', first: '[data-testid="opening-close"]' },
  // No lobby: it opens the account's one ledger directly (as in loading-check's checkLedger).
  { key: 'founders-ledger', dir: 'packages/founders-ledger', port: 5407, ledger: true },
  // No lobby either: it opens the account's one shared plan, a section per #hash.
  { key: 'wedding', dir: 'packages/wedding', port: 5410, planner: true },
  // landing/ is static HTML; served by a tiny file server here.
  { key: 'landing', dir: 'landing', port: 5408, landing: true },
];
const VIEWPORTS = [{ width: 375, height: 812 }, { width: 1440, height: 900 }];
const THEMES = ['light', 'dark'];
const MIN_TARGET = 40;

const argv = process.argv.slice(2);
let reportFile = null;
const picked = [];
const NO_FONTS = argv.includes('--no-fonts');
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--no-fonts') continue;
  if (argv[i] === '--report') reportFile = argv[++i];
  else if (argv[i].startsWith('--report=')) reportFile = argv[i].slice(9);
  else picked.push(argv[i]);
}
for (const k of picked) if (!GAMES.some(g => g.key === k)) { console.error(`Unknown game "${k}". One of: ${GAMES.map(g => g.key).join(', ')}`); process.exit(2); }
const OUT = process.env.UI_OUT || path.join(os.tmpdir(), 'ui-check');

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const FAKE_JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'local-dev', exp: 4102444800 })}.unsigned`;
const USER = JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false });
const wait = ms => new Promise(r => setTimeout(r, ms));

const results = [];
const offenders = {}; // game -> { scroll: [], contrast: [], targets: [] }
const pageErrorsFor = {};
function ok(game, what, pass, extra = '') {
  results.push({ game, what, pass, extra });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${game.padEnd(15)} ${what}${extra ? `  (${extra})` : ''}`);
}

function startVite(g) {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['vite', '--strictPort', '--port', String(g.port)], {
      cwd: path.join(ROOT, g.dir),
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true, // its own process group, so stopping it stops Vite and not only npx
    });
    let out = '';
    const timer = setTimeout(() => {
      // Stop it before giving up, or it holds the port and the next run cannot start.
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ }
      reject(new Error(`${g.key}: dev server did not start\n${out}`));
    }, 60000);
    const onData = d => {
      // Vite colours its output where colour is supported (GitHub Actions is), which puts an escape
      // code between "Local" and ":"; strip colour before looking for the ready line.
      out += String(d).replace(/\x1b\[[0-9;]*m/g, '');
      if (out.includes('Local:')) { clearTimeout(timer); resolve({ stop: () => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* gone */ } } }); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', code => { clearTimeout(timer); reject(new Error(`${g.key}: dev server exited (${code})\n${out}`)); });
  });
}

function startStatic(g) {
  const dir = path.join(ROOT, g.dir);
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon' };
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(dir, path.normalize(p));
    if (!file.startsWith(dir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(g.port, () => resolve({ stop: () => server.close() }));
  });
}

async function context(browser, { viewport = VIEWPORTS[1], theme = 'light', signedIn = true } = {}) {
  // The phone width is a phone: touch and a coarse pointer, so `@media (pointer: coarse)` rules
  // (where most of the 40px tap-target work lives) apply as they do on a real one.
  const phone = viewport.width < 600;
  const c = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
  // The game's own fonts never arrive: whatever stands in for them must not make a page wider than the phone.
  if (NO_FONTS) await c.route(/\.woff2?(\?|$)/, r => r.abort());
  await c.addInitScript(([user, jwt, theme, signedIn]) => {
    localStorage.setItem('tm_user', user);
    localStorage.setItem('tm_theme', theme);
    if (signedIn) {
      localStorage.setItem('tm_token', jwt);
      localStorage.setItem('tm_last_active', String(Date.now()));
    } else {
      localStorage.removeItem('tm_token');
    }
  }, [USER, FAKE_JWT, theme, signedIn]);
  return c;
}

/** Every /api call answered here. `saves` is the list, `state` the one game behind it. */
function serveApi(page, { saves = [], state = null } = {}) {
  return page.route('**/api/**', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (!url.pathname.startsWith('/api/play/')) {
      if (url.pathname.startsWith('/api/profile')) return route.fulfill({ status: 200, json: { username: 'local-dev', isAdmin: false } });
      return route.fulfill({ status: 200, json: {} });
    }
    // Online play (?op=...): no matches, the state of an account that has never played online.
    if (url.searchParams.get('op')) return route.fulfill({ status: 200, json: { matches: [] } });
    if (req.method() !== 'GET') return route.fulfill({ status: 200, json: { ok: true, success: true, version: 2 } });
    if (!url.searchParams.get('id')) return route.fulfill({ status: 200, json: { saves } });
    return route.fulfill({ status: 200, json: { state, version: 1 } });
  });
}

/** The save list row the server would send for this state (see each game's api/game/index.ts). */
function summary(state) {
  return {
    id: state.id,
    name: state.name || 'UI check',
    turn: Number(state.turn) || 1,
    status: 'active',
    savedAt: Date.now() - 3600_000,
    diff: (state.config && state.config.diff) || 'normal',
    ...(state.config && state.config.mapId ? { mapId: state.config.mapId } : {}),
    rules: state.rules === 'voyage' ? 'voyage' : 'classic',
    ...(state.kind === 'campaign' || state.kind === 'planet' ? { kind: state.kind } : {}),
    ...(typeof state.mapType === 'string' ? { mapType: state.mapType } : {}),
  };
}

/** Makes a game the way a player does (the local path), as loading-check does, and returns its state. */
async function makeGame(browser, g) {
  const c = await context(browser, { signedIn: false });
  const p = await c.newPage();
  p.on('pageerror', e => pageErrorsFor[g.key].push(`setup: ${e}`));
  await serveApi(p);
  await p.goto(`http://localhost:${g.port}/`);
  await p.getByRole('button', { name: g.begin }).first().click({ timeout: 30000 });
  await p.waitForURL(/\/game\//, { timeout: 15000 });
  const id = p.url().split('/game/')[1].split(/[?#]/)[0];
  // Banco di Niccolò opens on its first event; loading-check answers it the same way.
  if (g.key === 'niccolo') await p.getByRole('button', { name: 'Get to work' }).click({ timeout: 5000 }).catch(() => {});
  await wait(1500);
  const state = await p.evaluate(id => {
    let best = null;
    for (let i = 0; i < localStorage.length; i++) {
      const v = localStorage.getItem(localStorage.key(i));
      if (!v || !v.includes(id)) continue;
      try { const o = JSON.parse(v); if (o && o.id === id && (!best || v.length > JSON.stringify(best).length)) best = o; } catch { /* not JSON */ }
    }
    return best;
  }, id);
  await c.close();
  return state;
}

/** Waits for a screen to settle: no loader, no placeholder rows, fonts in, a beat for layout. */
async function settle(p) {
  await p.waitForFunction(() => !document.querySelector('[data-testid=loading-screen], [data-testid=loading-rows], [data-testid=boot-loader]'), null, { timeout: 15000 }).catch(() => {});
  await p.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
  await wait(1200);
}

const fmtContrast = o => `${o.selector} "${o.text}" ${o.ratio}:1 < ${o.need} (${o.fg} on ${o.bg}, ${o.fontSize}px/${o.fontWeight})`;
const fmtTarget = o => `${o.selector} "${o.text}" ${o.hit}px`;
const fmtScroll = o => `${o.selector} "${o.text}" right edge ${o.right}px`;
function worst(list, key, fmt, n = 3) {
  const seen = new Set();
  return [...list].sort((a, b) => a[key] - b[key]).filter(o => {
    const k = o.selector + '|' + o.text;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, n).map(fmt).join('; ');
}

const SKIP = Symbol('skip');
/** What must have a name in the browser's accessibility tree. */
const NAMED = new Set(['button', 'link', 'checkbox', 'radio', 'switch', 'textbox', 'combobox', 'slider', 'spinbutton', 'tab', 'dialog', 'alertdialog', 'application', 'image', 'meter', 'progressbar']);
// The buttons that close a game's guided tour or first-run overlay, as the tours name them
// (components/GuidedTour.tsx in each game; Banco di Niccolò's TutorialOverlay.tsx).
const DISMISS = /^(Skip the tour|Skip the run|Explore on my own|Skip)$/;

/** Marks the open tour card (or first-run overlay card) as the scope; null when none is showing. */
async function markTourCard(p) {
  await p.waitForFunction(() => document.querySelector('[data-tour-step]') ||
    [...document.querySelectorAll('button')].some(b => /^(Skip the tour|Skip the run|Explore on my own|Skip)$/.test(b.textContent.trim())), null, { timeout: 8000 }).catch(() => {});
  return p.evaluate(() => {
    let card = document.querySelector('[data-tour-step]');
    if (!card) {
      const b = [...document.querySelectorAll('button')].find(x => /^(Skip the tour|Skip the run|Explore on my own|Skip)$/.test(x.textContent.trim()));
      // The card is the nearest ancestor that paints a background of its own.
      for (let e = b && b.parentElement; e && !card; e = e.parentElement) {
        const bg = getComputedStyle(e).backgroundColor;
        if (bg !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(bg)) card = e;
      }
    }
    if (!card) return null;
    card.setAttribute('data-ui-scope', '');
    return '[data-ui-scope]';
  });
}

/** Closes the tour and any first-run overlay, as a player who wants the board would. */
async function dismissTours(p) {
  await wait(800);
  for (let i = 0; i < 5; i++) {
    const b = p.getByRole('button', { name: DISMISS }).first();
    if (!(await b.isVisible().catch(() => false))) break;
    await b.click({ timeout: 3000 }).catch(() => {});
    await wait(600);
  }
}

/** `flip`: opened once at each width, and measured in both modes by changing them under it, for a game with many screens to get through. */
async function auditScreen(browser, g, screen, open, flip = false) {
  for (const viewport of VIEWPORTS) {
    let had = null;
    for (const theme of THEMES) {
      const tag = `${screen} ${viewport.width} ${theme}`;
      const c = had?.c ?? await context(browser, { viewport, theme });
      const p = had?.p ?? await c.newPage();
      if (!had) p.on('pageerror', e => { if (!/made to fall over/.test(String(e))) pageErrorsFor[g.key].push(`${tag}: ${e}`); });
      try {
        const scope = had ? had.scope : await open(p);
        if (had) await p.evaluate(t => { document.documentElement.dataset.theme = t; }, theme);
        await settle(p);
        if (flip && theme === THEMES[0]) {
          // As the browser tells it to a screen reader: everything that can be used, and every sheet, picture and list of its own, has a name.
          const cdp = await c.newCDPSession(p);
          const { nodes } = await cdp.send('Accessibility.getFullAXTree');
          const bare = nodes.filter(n => !n.ignored && NAMED.has(n.role?.value) && !n.name?.value?.trim());
          ok(g.key, `${tag}: every control has a name`, bare.length === 0, bare.length ? bare.slice(0, 4).map(n => `${n.role.value} ${JSON.stringify((n.properties ?? []).slice(0, 2).map(x => x.name))}`).join('; ') : `${nodes.filter(n => !n.ignored && NAMED.has(n.role?.value)).length} named`);
          await cdp.detach();
        }
        if (flip) had = { c, p, scope };
        if (scope === SKIP) { console.log(`SKIP  ${g.key.padEnd(15)} ${tag}: nothing showing to measure`); await c.close(); continue; }
        const r = await p.evaluate(audit, { minTarget: MIN_TARGET, targets: viewport.width < 600, scope: scope || null });
        const where = { screen, viewport: viewport.width, theme };
        const bucket = offenders[g.key];
        bucket.scroll.push(...r.scroll.offenders.map(o => ({ ...where, scrollWidth: r.scroll.scrollWidth, ...o })));
        bucket.contrast.push(...r.contrast.map(o => ({ ...where, ...o })));
        bucket.targets.push(...r.targets.map(o => ({ ...where, ...o })));
        bucket.unmeasured.push(...r.unmeasuredItems.map(o => ({ ...where, ...o })));

        // A sheet that has the screen may clip what is too wide for it, and then the page itself is no wider: the sheet is asked as well.
        const over = scope === '[role="dialog"]' ? await p.evaluate(q => { const e = document.querySelector(q); return e ? e.scrollWidth - e.clientWidth : 0; }, scope) : 0;
        const scrollOk = r.scroll.scrollWidth <= r.scroll.innerWidth && over <= 0;
        ok(g.key, `${tag}: no sideways scroll`, scrollOk,
          scrollOk ? '' : over > 0 ? `the sheet is ${over}px too wide` : `scrollWidth ${r.scroll.scrollWidth} > ${r.scroll.innerWidth}; ${worst(r.scroll.offenders.map(o => ({ ...o, neg: -o.right })), 'neg', fmtScroll)}`);
        ok(g.key, `${tag}: text contrast AA`, r.contrast.length === 0,
          r.contrast.length ? `${r.contrast.length} of ${r.measured}; worst: ${worst(r.contrast, 'ratio', fmtContrast)}` : `${r.measured} texts${r.unmeasured ? `; ${r.unmeasured} over images or canvas not measured` : ''}`);
        if (viewport.width < 600) {
          ok(g.key, `${tag}: tap targets ${MIN_TARGET}px`, r.targets.length === 0,
            r.targets.length ? `${r.targets.length} of ${r.targetCount}; worst: ${worst(r.targets, 'hit', fmtTarget)}` : `${r.targetCount} targets`);
        }
        if (!scrollOk || r.contrast.length || r.targets.length) {
          fs.mkdirSync(OUT, { recursive: true });
          await p.addStyleTag({ content: '[data-ui-offender]{outline:2px solid #e00000 !important;outline-offset:1px !important}' });
          await p.screenshot({ path: path.join(OUT, `${g.key}-${screen}-${viewport.width}-${theme}.png`), fullPage: true }).catch(() => {});
        }
      } catch (e) {
        ok(g.key, `${tag}: screen opened and measured`, false, String(e.message || e).split('\n')[0]);
      }
      if (!had || theme === THEMES[THEMES.length - 1]) { await c.close(); had = null; }
    }
  }
}

async function checkGame(browser, g) {
  const base = `http://localhost:${g.port}`;
  if (g.landing) {
    for (const [screen, url] of [['home', '/'], ['privacy', '/privacy.html'], ['three-stag-race', '/three-stag-race/']]) {
      await auditScreen(browser, g, screen, async p => { await serveApi(p); await p.goto(base + url); });
    }
    return;
  }
  if (g.planner) {
    // A plan part-way through: every list has rows, so every kind of control is measured.
    const plan = {
      v: 1,
      tasks: {
        a: { t: 'Agree the budget ceiling', due: '2026-12-20', who: 'Both', done: true, notes: 'Hold back 10 percent.' },
        b: { t: 'Write the marquee specification, then get three quotes against it', due: '2027-01-15', who: 'Tom', done: false, notes: '' },
        c: { t: 'Block-book guest accommodation', due: '2027-02-28', who: 'Angelina', done: false, notes: 'Agree a release date.' },
      },
      guests: {
        g1: { name: 'Granny Stanley', side: 'Tom', n: 2, ev: { reg: true, fri: true, sat: true, sun: true }, rsvp: 'Yes', diet: 'No shellfish' },
        g2: { name: 'The Okafors', side: 'Angelina', n: 4, ev: { reg: false, fri: false, sat: true, sun: true }, rsvp: 'Awaiting', diet: '' },
      },
      budget: {
        'line-00': { cat: 'The Long Orchard: marquee and flooring', sup: 'Fellside Marquees', est: 6500, act: 6800, paid: 1500, fd: false, ev: 'sat' },
        'line-01': { cat: 'Flowers and styling', sup: '', est: 1500, act: 0, paid: 0, fd: false, ev: 'sat' },
        'line-02': { cat: 'Saturday wedding breakfast', sup: '', est: 9000, act: 0, paid: 0, fd: true, ev: 'sat' },
      },
      suppliers: {
        s1: { name: 'Fellside Marquees', role: 'Marquee', st: 'Quote in', contact: 'Events team', quote: 6800, dep: '2027-02-15', notes: 'Can leave it up for Sunday.', cov: { floor: true, sides: true, heat: true, light: true, furn: true, dance: true, bar: true, sun: true, crew: true } },
        s2: { name: 'Lakeland Canvas', role: 'Marquee', st: 'Enquired', contact: '', quote: 5900, dep: '', notes: '', cov: { floor: true, sides: true } },
        s3: { name: 'Orchard Lens', role: 'Photographer', st: 'Researching', contact: '', quote: 0, dep: '', notes: '' },
      },
      events: { sat: { place: 'The Long Orchard', time: '2pm', date: '', lead: 'Sam Stanley', cap: 120, pp: 95 }, fri: { place: 'At home', time: '7pm', date: '', lead: '', cap: 0, pp: 40 } },
      spec: { marquee: { guests: 120, need: { floor: true, sides: true, heat: true, light: true, furn: true, dance: true, bar: true, sun: true, crew: true }, days: 'Up by Thursday 26 August', notes: 'Orchard slopes gently to the east.' } },
      settings: { main: { target: 45000, title: 'Tom and Angelina' } },
      gifts: {
        w1: { item: 'Honeymoon in Japan', where: 'https://example.com/fund', price: 4000, qty: 1, pri: 'Top of the list', fund: true, notes: '' },
        w2: { item: 'Cast iron casserole', where: 'John Lewis', price: 250, qty: 1, pri: 'Would love', fund: false, notes: '' },
      },
      received: {
        r1: { from: 'Granny Stanley', what: 'Money', kind: 'Money', value: 3000, rel: 'Grandparent', date: '2027-08-01', gid: 'w1', thanked: false },
        r2: { from: 'The Okafors', what: 'Cast iron casserole', kind: 'Gift', value: 250, rel: 'Other', date: '2027-08-28', gid: 'w2', thanked: true },
      },
    };
    const reply = { plan: { id: 'ui-check-plan', role: 'owner', people: [{ username: 'local-dev', owner: true, you: true, hasAccess: true }, { username: 'partner', owner: false, you: false, hasAccess: false }] }, state: plan, version: 3 };
    for (const screen of ['overview', 'plan', 'guests', 'budget', 'suppliers', 'gifts', 'sharing']) {
      await auditScreen(browser, g, screen, async p => {
        await p.route('**/api/**', route => route.fulfill({ status: 200, json: route.request().method() === 'GET' && route.request().url().includes('since=') ? { unchanged: true, version: 3 } : reply }));
        await p.goto(`${base}/#${screen}`);
        await p.waitForSelector('[data-testid=sync-status]', { timeout: 15000 });
      });
    }
    return;
  }
  if (g.ledger) {
    // A null state is how the engine starts a fresh ledger, as on an account's first visit.
    const LEDGER_ID = 'ui-check-ledger';
    await auditScreen(browser, g, 'ledger', async p => {
      await serveApi(p, { saves: [{ id: LEDGER_ID }], state: null });
      await p.goto(base + '/');
      await p.waitForFunction(() => {
        const host = document.querySelector('.fl-host');
        return host && !host.hidden && host.childElementCount > 0;
      }, null, { timeout: 15000 });
    });
    // Cohorts (src/pages/CohortScreen.tsx): the list, and a cohort its owner runs with one call answered
    // and the group's split showing, so the results bars, the cost table and the people table are measured.
    const decks = [{ key: 'founding', name: 'The founding ten', blurb: 'The ten calls every ledger opens with.', calls: 10 }, { key: 'ops', name: 'Operations', blurb: 'Twelve calls.', calls: 12 }];
    const list = { cohorts: [{ id: 'c1', name: 'Leadership team', deck: 'founding', deckName: 'The founding ten', calls: 10, role: 'owner', ownerName: 'local-dev', size: 4, answered: 1 }, { id: 'c2', name: 'Managers, spring', deck: 'ops', deckName: 'Operations', calls: 12, role: 'member', ownerName: 'partner', size: 9, answered: 0 }], decks };
    const cohort = {
      cohort: {
        id: 'c1', name: 'Leadership team', deck: 'founding', role: 'owner', ownerName: 'local-dev', showName: true, size: 4, minAnswers: 3,
        answers: { inbox: 2 },
        results: { inbox: { answered: 4, counts: [1, 1, 2], names: [[], ['partner'], ['You']] } },
        people: [
          { username: 'local-dev', you: true, owner: true, hasAccess: true, showName: true, answered: 1 },
          { username: 'partner', you: false, owner: false, hasAccess: true, showName: true, answered: 1 },
          { username: 'finance-manager', you: false, owner: false, hasAccess: true, showName: false, answered: 1 },
          { username: 'new-starter', you: false, owner: false, hasAccess: false, showName: false, answered: 0 },
        ],
      },
    };
    const serveCohorts = p => p.route('**/api/**', route => {
      const u = route.request().url();
      return route.fulfill({ status: 200, json: u.includes('cohort=list') ? list : u.includes('cohort=') ? cohort : { saves: [] } });
    });
    await auditScreen(browser, g, 'cohorts', async p => {
      await serveCohorts(p);
      await p.goto(base + '/?cohorts');
      await p.waitForSelector('[data-testid=cohort-list] table', { timeout: 15000 });
    });
    await auditScreen(browser, g, 'cohort', async p => {
      await serveCohorts(p);
      await p.goto(base + '/?cohort=c1');
      // It opens on the first call not yet answered; the answered first call is where the results are.
      await p.locator('.dot').first().click({ timeout: 15000 });
      await p.waitForSelector('[data-testid=cohort-results] .bar-row', { timeout: 15000 });
    });
    return;
  }
  const state = await makeGame(browser, g);
  ok(g.key, 'made a game to show', !!state);
  if (!state) return;
  const saves = [summary(state)];
  await auditScreen(browser, g, 'lobby', async p => {
    await serveApi(p, { saves, state });
    await p.goto(base + '/');
  });
  const openGame = async p => {
    await serveApi(p, { saves, state });
    await p.goto(`${base}/game/${state.id}`);
    await p.waitForFunction(() => !document.querySelector('[data-testid=loading-screen]'), null, { timeout: 15000 }).catch(() => {});
  };
  // The tour card as the game opens: measured inside the card only, because the rest of the page
  // sits under the tour's dimming backdrop, a separate layer the ancestor chain cannot see.
  /** A first page to be read before anything else (`first`: the button that puts it away). */
  const pastFirst = async p => { if (g.first) await p.locator(g.first).click({ timeout: 8000 }).catch(() => {}); };
  if (g.first) await auditScreen(browser, g, 'first page', async p => { await openGame(p); await p.locator(g.first).waitFor({ timeout: 8000 }); return '[role="dialog"]'; });
  await auditScreen(browser, g, 'tour', async p => {
    await openGame(p);
    await pastFirst(p);
    // A game that offers its tour rather than starting it (The House of Niccolò's introduction card): accept.
    await p.waitForFunction(() => document.querySelector('[data-tour-step], [data-tour-offer]'), null, { timeout: 3000 }).catch(() => {});
    const offer = p.locator('[data-tour-offer]').first();
    if (!(await p.locator('[data-tour-step]').count()) && (await offer.count())) await offer.click();
    return (await markTourCard(p)) || SKIP;
  });
  await auditScreen(browser, g, 'game', async p => {
    await openGame(p);
    await pastFirst(p);
    await dismissTours(p);
  });
  // The House of Niccolò: the Menu (the pause screen) and the House tab, after the clock has run a
  // few weeks, so the sitting's summary shows changes in cash and worth and the books have entries
  // (both coloured by tone: the light-mode red and green once read under AA there). The phone's
  // bottom sheet is raised first, since its lowered page is hidden.
  if (g.key === 'house-of-niccolo') {
    const runClock = async p => {
      await openGame(p);
      await dismissTours(p);
      // The introduction card offers the tour rather than starting it: decline it, as a player would.
      await p.getByRole('button', { name: 'Open the books' }).click({ timeout: 5000 }).catch(() => {});
      await p.locator('#hn-speed-4').click({ timeout: 5000 });
      await wait(3000);
      await p.locator('#hn-speed-0').click({ timeout: 5000 });
    };
    await auditScreen(browser, g, 'menu', async p => {
      await runClock(p);
      await p.locator('.hn-menu-btn').click({ timeout: 5000 });
      await p.locator('#hn-copy-name').waitFor({ timeout: 5000 });
      return '.hn-modal-back';
    });
    await auditScreen(browser, g, 'house', async p => {
      await runClock(p);
      await p.locator('#hn-tab-house').click({ timeout: 5000 });
      const handle = p.locator('.hn-sheet-handle');
      if (await handle.isVisible().catch(() => false)) {
        for (let i = 0; i < 3 && (await p.locator('.hn-side').getAttribute('data-snap')) !== 'full'; i++) { await handle.click(); await wait(400); }
      }
    });
  }
  // Rise of The Bird and The Bastard: the muster, a field (its brief, and its controls over the canvas) and the last account, on days
  // the rules played themselves to (packages/bird-and-bastard/scripts/look/make-bosworth.ts). The tour bird-bosworth walks the rest.
  if (g.key === 'bird-and-bastard') {
    const days = JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(path.join(ROOT, g.dir, 'scripts/look/bosworth_days.json.gz'))));
    const openDay = async (p, day) => {
      await serveApi(p, { saves, state: days[day] });
      await p.goto(`${base}/game/${days[day].id}`);
      await p.locator('.bb-game').waitFor({ timeout: 30000 });
    };
    await auditScreen(browser, g, 'muster', async p => {
      await openDay(p, 'muster');
      await p.locator('[data-testid=alarm-told]').click({ timeout: 10000 });
      await p.locator('[data-testid=muster-all]').click({ timeout: 5000 });
      return '[role="dialog"]';
    });
    await auditScreen(browser, g, 'field brief', async p => { await openDay(p, 'field'); await p.locator('[data-testid=field-begin]').waitFor({ timeout: 15000 }); return '[role="dialog"]'; });
    await auditScreen(browser, g, 'field', async p => {
      await openDay(p, 'field');
      await p.locator('[data-testid=field-begin]').click({ timeout: 15000 });
      await p.locator('[data-testid=field-offer-no]').click({ timeout: 3000 }).catch(() => {});
      await p.locator('.bb-company').first().click();
    });
    await auditScreen(browser, g, 'last account', async p => { await openDay(p, 'last'); await p.locator('[data-testid=carry-on]').waitFor({ timeout: 15000 }); return '[role="dialog"]'; });

    // Every panel and page a player meets besides those: from dales kept for looking at, and from the new one above.
    const kept = name => JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(path.join(ROOT, g.dir, `scripts/look/${name}.json.gz`))));
    const [sum, story, piel] = [kept('s_sum'), kept('saga_story'), kept('piel_days')];
    const small = p => p.viewportSize().width < 600;
    const T = id => `[data-testid=${id}]`;
    const press = (p, id) => p.locator(T(id)).first().click({ timeout: 8000 });
    const openState = async (p, s, answer) => {
      await serveApi(p, { saves, state: s });
      if (answer) await p.route('**/api/**', r => (r.request().method() === 'PUT' ? r.fulfill(answer) : r.fallback()));
      await p.goto(`${base}/game/${s.id}`);
      await p.locator('.bb-game').waitFor({ timeout: 30000 });
      await wait(900);
    };
    /** Taps about the map until what is wanted is chosen: the picture is a canvas, and a path in it has no name to be asked for by. */
    const choose = async (p, what) => {
      const b = await p.locator('canvas.bb-dale').boundingBox();
      for (let i = 0; i < 260; i++) {
        const [x, y] = [b.x + b.width * (0.2 + 0.6 * ((i * 0.618) % 1)), b.y + b.height * (0.2 + (small(p) ? 0.2 : 0.55) * ((i * 0.3819) % 1))];
        await p.mouse.click(x, y);
        if (what.test(await p.locator('.bb-chosen .bb-head h2').innerText({ timeout: 120 }).catch(() => ''))) return T('side');
      }
      throw new Error(`nothing chosen like ${what}`);
    };
    const openMatch = (p, name) => openState(p, kept(name));
    /** A match between people, with the portal answered from here, and the relay too: `mood` is what the relay has to say. */
    const T0 = '2027-01-02T19:00:00.000Z';
    const seats = [{ seat: 0, userId: 'u0', username: 'partner', retired: null }, { seat: 1, userId: 'local-dev', username: 'local-dev', retired: null }];
    const tableRow = more => ({ id: 'ui-table', game: 'bird_bastard', status: 'active', hostId: 'local-dev', seat: 1, seats, config: { name: 'Rivals', years: 8, difficulty: 'fair', seed: 'ui' }, state: { kind: 'bird-online', name: 'Rivals', seed: 'ui', years: 8, difficulty: 'fair', names: ['partner', 'local-dev'], reports: [null, null], gone: [false, false], status: 'playing', winner: null }, version: 1, inviteCode: null, createdAt: T0, updatedAt: T0, name: 'Rivals', turnHours: null, turnSeat: null, turnSeats: [], turnSince: null, serverTime: T0, ...more });
    const openTable = async (p, { match = tableRow({}), mood = 'play', open = true, at = 'online/ui-table', last = null } = {}) => {
      await serveApi(p, { saves, state });
      await p.route('**/api/play/**op=*', r => {
        const op = new URL(r.request().url()).searchParams.get('op');
        const no = (status, code) => r.fulfill({ status, json: { code, message: code } });
        if (op === 'list') return r.fulfill({ json: { matches: open ? [{ id: 'ui-table', status: 'active', seat: 1, isHost: true, players: ['partner', 'local-dev'], version: 1, updatedAt: T0, name: 'Rivals', yourTurn: false, retired: null }, { id: 'b', status: 'lobby', seat: 0, isHost: true, players: ['local-dev', null, null], version: 0, updatedAt: T0, name: null, yourTurn: false, retired: null }] : [] } });
        if (op === 'ticket') return open ? (r.request().url().includes('match=none') ? no(404, 'not_found') : r.fulfill({ json: { ticket: 'x', url: 'ws://relay.test/', seat: 1, expires: 4102444800000 } })) : no(503, 'no_relay');
        if (op === 'get') return r.fulfill({ json: { match } });
        if (op === 'checkpoint') return r.fulfill({ json: last && r.request().method() === 'GET' ? { tick: last.tick, hash: 'x', state: last } : { tick: 0, hash: null, state: null } });
        return r.fulfill({ json: { version: 2, emailed: ['partner'] } });
      });
      await p.routeWebSocket('ws://relay.test/', ws => ws.onMessage(raw => {
        if (JSON.parse(raw).t !== 'hello') return;
        const say = m => ws.send(JSON.stringify(m));
        say({ t: 'welcome', seat: 1, seats: 2, upTo: 0, orders: [], nextSeq: 0, desyncAt: mood === 'step' ? 0 : null, ended: null, ms: mood === 'slow' ? 100 : 50, prefs: mood === 'slow' ? [100, 25] : [50, 50], pausedBy: mood === 'pause' ? 0 : null, pausesLeft: [2, 3] });
        if (mood === 'wait') return say({ t: 'wait', missing: [0] });
        say({ t: 'go', upTo: 0 });
        if (mood !== 'play' && mood !== 'slow') return;
        let n = 0;
        const t = setInterval(() => { try { say({ t: 'frame', upTo: ++n }); } catch { clearInterval(t); } if (n > 400) clearInterval(t); }, 50);
      }));
      await p.goto(`${base}/${at}`);
    };
    const seated = async (p, o) => { await openTable(p, o); await p.locator('.bb-game').waitFor({ timeout: 30000 }); await wait(1200); };
    const beginNew = async p => { await openGame(p); await pastFirst(p); await dismissTours(p); await wait(500); };
    const screens = {
      'lobby settings': async p => { await serveApi(p, { saves, state }); await p.goto(`${base}/`); await press(p, 'settings'); await press(p, 'open-switch'); },
      'lobby houses': async p => { await serveApi(p, { saves, state }); await p.goto(`${base}/`); await press(p, 'preset-houses'); await press(p, 'settings'); },
      'to do': async p => { await beginNew(p); if (small(p) && !(await p.locator(T('side')).count())) await press(p, 'sheet-open'); return T('side'); },
      'build list': async p => { await beginNew(p); await press(p, 'rail-food'); return '.bb-build'; },
      placing: async p => { await beginNew(p); await press(p, 'rail-food'); await p.locator('[data-build=mill]').click(); await wait(400); return T('hint'); },
      'everything that stands': async p => { await openState(p, sum); if (small(p)) await press(p, 'sheet-open'); await p.locator(`${T('standing')} summary`).click(); return T('side'); },
      'a building': async p => { await openState(p, sum); if (small(p)) await press(p, 'sheet-open'); await p.locator(`${T('standing')} summary`).click(); await p.locator(`${T('standing')} button`, { hasText: 'Sawpit' }).first().click({ timeout: 8000 }); await p.locator('.bb-chosen .bb-head').waitFor({ timeout: 5000 }); return T('side'); },
      'a path': async p => { await openState(p, sum); await press(p, 'pause'); return choose(p, /^(Path|Stoned)/); },
      'a flag': async p => { await openState(p, sum); await press(p, 'pause'); return choose(p, /^Flag/); },
      paused: async p => { await openState(p, sum); await p.locator(T('paused')).waitFor({ timeout: 5000 }); return T('paused'); },
      manor: async p => { await openState(p, story['6-mid']); await press(p, 'manor-open'); await wait(700); return '.bb-build'; },
      family: async p => { await openState(p, story['6-mid']); await press(p, 'manor-open'); await wait(700); await p.locator('.bb-build').getByRole('button', { name: /family/i }).or(p.locator('.bb-build').getByRole('tab', { name: /family/i })).first().click({ timeout: 5000 }); return '.bb-build'; },
      valley: async p => { await openState(p, story['6-mid']); await press(p, 'valley-open'); await wait(700); return '.bb-build'; },
      'lobby rivals': async p => { await serveApi(p, { saves, state }); await p.goto(`${base}/`); await press(p, 'preset-rivals'); await press(p, 'settings'); },
      'the standing': async p => { await openMatch(p, 'match_mid'); await press(p, 'match-open'); await press(p, 'tab-standing'); await wait(700); return '.bb-build'; },
      bargains: async p => { await openMatch(p, 'match_mid'); await press(p, 'match-open'); await p.locator(T('offer-in')).first().waitFor({ timeout: 8000 }); return '.bb-build'; },
      'an offer': async p => { await openMatch(p, 'match_mid'); await press(p, 'match-open'); await press(p, 'deal-1'); await p.locator(T('deal-truce')).selectOption('3'); await p.locator(T('price')).waitFor({ timeout: 5000 }); await p.locator(`${T('deal-gives')} select`).first().selectOption({ index: 1 }); return '.bb-build'; },
      'the valley of a match': async p => { await openMatch(p, 'match_mid'); await press(p, 'valley-open'); await wait(700); return '.bb-build'; },
      'a raid in a match': async p => { await openMatch(p, 'match_mid'); await press(p, 'valley-open'); await p.locator('[data-testid^="raid-"]:not([disabled])').first().click({ timeout: 8000 }); await wait(700); return '.bb-build'; },
      'a manor in a match': async p => { await openMatch(p, 'match_mid'); await press(p, 'valley-open'); await p.locator(`${T('land-near')} button`).first().click({ timeout: 5000 }); await wait(500); return T('side'); },
      'a match over': async p => { await openMatch(p, 'match_end'); await p.locator(T('match-end')).waitFor({ timeout: 10000 }); return '[role="dialog"]'; },
      'the first match explained': async p => { await openMatch(p, 'match_new'); await press(p, 'match-offer-yes'); await press(p, 'tour-next'); await wait(600); return '[data-tour-step]'; },
      'playing with friends, not open yet': async p => { await openTable(p, { open: false, at: '' }); await p.locator(T('online-shut')).waitFor({ timeout: 15000 }); return T('online'); },
      'playing with friends': async p => { await openTable(p, { at: '' }); await p.locator(T('online-new')).click({ timeout: 15000 }); return T('online'); },
      'a table filling': async p => { await openTable(p, { match: tableRow({ status: 'lobby', state: null, seat: 0, seats: [seats[1], { seat: 1, userId: null, username: null, retired: null }], inviteCode: 'ABCD2345' }) }); await p.locator(T('table-lobby')).waitFor({ timeout: 15000 }); },
      'at the table': async p => { await seated(p, { mood: 'slow' }); return T('table-bar'); },
      'a table waiting': async p => { await seated(p, { mood: 'wait' }); return T('table-bar'); },
      'a table stopped': async p => { await seated(p, { mood: 'pause' }); await p.locator(T('paused')).waitFor({ timeout: 5000 }); return T('paused'); },
      'the way out of a table': async p => { await seated(p); await p.locator('.bb-back').click(); await press(p, 'table-leave'); return '[role="dialog"]'; },
      'a table out of step': async p => { await seated(p, { mood: 'step' }); await p.locator(T('table-stop')).waitFor({ timeout: 5000 }); return '[role="dialog"]'; },
      'closed out of a table': async p => { const m = tableRow({ status: 'finished', seats: [seats[0], { ...seats[1], retired: 'closed' }] }); m.state = { ...m.state, status: 'over', winner: 0, gone: [false, true] }; await openTable(p, { match: m }); await p.locator(T('table-result')).waitFor({ timeout: 15000 }); },
      'how a table ended': async p => { const m = tableRow({ status: 'finished' }); m.state = { ...m.state, status: 'over', winner: 3, reports: [3, 3] }; await openTable(p, { match: m, last: kept('match_end') }); await p.locator(T('match-end')).waitFor({ timeout: 15000 }); return '[role="dialog"]'; },
      guard: async p => { await openState(p, story['6-mid']); await press(p, 'guard-open'); await wait(700); return '.bb-build'; },
      'the aims again': async p => { await openState(p, story['6-mid']); await p.locator(small(p) ? T('when') : T('aims-open')).click({ timeout: 8000 }); return '[role="dialog"]'; },
      account: async p => { await openState(p, story['6-mid']); if (small(p)) await press(p, 'sheet-open'); await press(p, 'account-open'); return '[role="dialog"]'; },
      question: async p => { await openState(p, story['2-ask-terms']); await p.locator(T('question')).waitFor({ timeout: 8000 }); return '[role="dialog"]'; },
      close: async p => { await openState(p, story['2-close']); await p.locator(T('close')).waitFor({ timeout: 8000 }); return '[role="dialog"]'; },
      'the years between': async p => { await openState(p, story['2-close']); await p.locator('[data-pick=plant]').click({ timeout: 8000 }); await press(p, 'turn'); await p.locator(T('chronicle')).waitFor({ timeout: 30000 }); return '[role="dialog"]'; },
      succession: async p => { await openState(p, story['3-death']); await p.locator('[role="dialog"]').waitFor({ timeout: 8000 }); return '[role="dialog"]'; },
      'an alarm': async p => { await openState(p, kept('war_alarm')); await p.locator('.bb-war').waitFor({ timeout: 8000 }); return '.bb-war'; },
      // The ninth chapter: its card, the offer of it, the landing, a question at the ford and the last page of all.
      'Piel by itself': async p => { await serveApi(p, { saves, state }); await p.goto(`${base}/`); await press(p, 'preset-piel'); await press(p, 'settings'); },
      'the offer of Piel': async p => { await openState(p, days.last); const offer = p.locator(T('piel-offer')); await offer.waitFor({ timeout: 20000 }); await offer.scrollIntoViewIfNeeded(); return T('piel-offer'); },
      'the landing': async p => { await openState(p, piel.landing); await p.locator(T('landing')).waitFor({ timeout: 20000 }); return '[role="dialog"]'; },
      'the last page of Piel': async p => { await openState(p, piel.close); await p.locator(T('piel-account')).waitFor({ timeout: 20000 }); return '[role="dialog"]'; },
      'signed out in the middle': async p => { await openState(p, sum, { status: 401, json: { message: 'expired' } }); await press(p, 'pause'); await wait(1500); await press(p, 'pause'); await p.locator(T('save-trouble')).waitFor({ timeout: 20000 }); return T('save-trouble'); },
      'a fault': async p => { await p.route('**/src/components/Supply.tsx*', r => r.fulfill({ contentType: 'text/javascript', body: 'export function SupplyStrip() { throw new Error("made to fall over, to see what is shown"); }' })); await serveApi(p, { saves, state: sum }); await p.goto(`${base}/game/${sum.id}`); await p.locator(T('fault')).waitFor({ timeout: 20000 }); },
    };
    for (const [name, open] of Object.entries(screens)) await auditScreen(browser, g, name, open, true);
  }
  // Thrash Margin's Research tab, on a game partway through the expanded tree: one choice of
  // one taken (so a closed option shows), prerequisites met and unmet, and money to spend.
  if (g.key === 'thrash-margin') {
    const mid = JSON.parse(JSON.stringify(state));
    mid.config.expandedTech = true;
    mid.factions[1].research = ['iron_will', 'siege_craft', 'shock_doctrine', 'trade_routes', 'currency'];
    Object.assign(mid.factions[1].resources, { gold: 120, mat: 60 });
    await auditScreen(browser, g, 'research', async p => {
      await serveApi(p, { saves, state: mid });
      await p.goto(`${base}/game/${mid.id}`);
      await p.waitForFunction(() => !document.querySelector('[data-testid=loading-screen]'), null, { timeout: 15000 }).catch(() => {});
      await dismissTours(p);
      // On a phone the panel is a collapsed sheet: open it, then pick the tab that is showing.
      const handle = p.locator('.tm-sheet-handle');
      if (await handle.isVisible().catch(() => false) && (await handle.getAttribute('aria-expanded')) === 'false') await handle.click();
      await p.locator('button:visible', { hasText: /^Research$/ }).first().click({ timeout: 5000 });
      await wait(400);
    });
    // The Realm tab with historical leaders: the player's leader card and each rival's trait.
    const led = JSON.parse(JSON.stringify(mid));
    const ids = ['elizabeth', 'genghis', 'caesar', 'cleopatra'];
    const realms = { elizabeth: 'England', genghis: 'Mongol Empire', caesar: 'Rome', cleopatra: 'Egypt' };
    led.config.factionLeaders = true;
    for (const [k, f] of Object.keys(led.factions).sort().entries()) { led.factions[f].leader = ids[k]; led.factions[f].name = realms[ids[k]]; }
    // And a wonder standing in the player's capital, so the wonders card and the map's marker show.
    led.config.enableWonders = true;
    const seat = led.nodes.find(n => n.owner === 1 && n.capital);
    if (seat) { seat.wonder = 'colosseum'; led.factions[1].wonders = ['colosseum']; }
    await auditScreen(browser, g, 'realm', async p => {
      await serveApi(p, { saves, state: led });
      await p.goto(`${base}/game/${led.id}`);
      await p.waitForFunction(() => !document.querySelector('[data-testid=loading-screen]'), null, { timeout: 15000 }).catch(() => {});
      await dismissTours(p);
      const handle = p.locator('.tm-sheet-handle');
      if (await handle.isVisible().catch(() => false) && (await handle.getAttribute('aria-expanded')) === 'false') await handle.click();
      await p.locator('button:visible', { hasText: /^Realm$/ }).first().click({ timeout: 5000 });
      await wait(400);
    });
  }
}

(async () => {
  const t0 = Date.now();
  const games = GAMES.filter(g => !picked.length || picked.includes(g.key));
  for (const g of games) { offenders[g.key] = { scroll: [], contrast: [], targets: [], unmeasured: [] }; pageErrorsFor[g.key] = []; }
  const servers = [];
  const stop = () => servers.splice(0).forEach(s => s.stop());
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stop(); process.exit(130); });
  process.on('exit', stop);
  let browser;
  try {
    servers.push(...(await Promise.all(games.map(g => (g.landing ? startStatic(g) : startVite(g))))));
    browser = await chromium.launch();
    for (const g of games) {
      try {
        await checkGame(browser, g);
      } catch (e) {
        ok(g.key, 'ran', false, String(e.message || e).split('\n')[0]);
      }
      const errs = pageErrorsFor[g.key];
      ok(g.key, 'no page errors', errs.length === 0, errs.slice(0, 2).join(' | '));
    }
  } finally {
    if (browser) await browser.close();
    stop();
  }
  const seconds = Math.round((Date.now() - t0) / 1000);
  const failed = results.filter(r => !r.pass);
  if (reportFile) {
    const byGame = {};
    for (const g of games) {
      const rs = results.filter(r => r.game === g.key);
      byGame[g.key] = {
        checks: rs.length,
        failed: rs.filter(r => !r.pass).map(r => r.what),
        counts: {
          scroll: offenders[g.key].scroll.length,
          contrast: offenders[g.key].contrast.length,
          targets: offenders[g.key].targets.length,
          pageErrors: pageErrorsFor[g.key].length,
          unmeasured: offenders[g.key].unmeasured.length,
        },
        offenders: { scroll: offenders[g.key].scroll, contrast: offenders[g.key].contrast, targets: offenders[g.key].targets },
        // Not failures: text over pixels that cannot be read from the DOM (see audit.cjs).
        unmeasured: offenders[g.key].unmeasured,
        pageErrors: pageErrorsFor[g.key],
      };
    }
    fs.mkdirSync(path.dirname(path.resolve(reportFile)), { recursive: true });
    fs.writeFileSync(reportFile, JSON.stringify({ generatedAt: new Date().toISOString(), seconds, minTarget: MIN_TARGET, viewports: VIEWPORTS, themes: THEMES, games: byGame }, null, 2));
    console.log(`\nReport: ${path.resolve(reportFile)}`);
  }
  if (failed.length) console.log(`Screenshots of failing screens: ${OUT}`);
  console.log(`\n${results.length - failed.length}/${results.length} UI checks passed in ${seconds}s`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
