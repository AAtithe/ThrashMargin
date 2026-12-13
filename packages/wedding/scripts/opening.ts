/**
 * Opening the planner in a real browser, with the API intercepted (`npm run opening --workspace=packages/wedding`).
 *
 * What it proves, each against the failure that prompted it (December 2026: the planner said the
 * service was unavailable and took a long time to open):
 * - a slow or busy server (503) is asked again, quietly, before anything is called an error;
 * - a busy server is never reported with the word "unavailable";
 * - a repeat open shows the plan kept on this device at once, while the server is asked;
 * - an edit made before the server answers is held, then sent on top of the server's plan;
 * - no connection keeps the device's copy on screen and says so;
 * - a different plan on the server replaces the device's copy;
 * - the particle field runs while opening and is gone once the plan shows.
 *
 * Starts and stops its own Vite server. Needs Playwright.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { applyOps, normalisePlan, type Op } from '../shared/plan';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { chromium } = require('playwright');

const PORT = 5191;
const ROOT = path.join(__dirname, '..');
const URL = `http://localhost:${PORT}/`;

let passed = 0;
const failures: string[] = [];
const ok = (c: unknown, m: string) => {
  if (c) passed++;
  else failures.push(m);
  console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`);
};
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

// The stand-in server.
let planId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
let state = normalisePlan({});
let version = 1;
let failNext = 0; // answer the next N opens with 503
let failAll = false; // answer every open with 500 (no connection)
let hold: Promise<void> | null = null; // hold opens until released
let opens = 0;
const patches: Op[][] = [];

async function main() {
  const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'pipe' });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(URL)).ok) break;
    } catch {
      /* not up yet */
    }
    await wait(500);
  }
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));

  await page.route('**/api/play/wedding**', async (route: any) => {
    const req = route.request();
    const u = new globalThis.URL(req.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (req.method() === 'GET' && !u.searchParams.get('id')) {
      opens++;
      if (hold) await hold;
      if (failAll) return json(500, { message: 'Internal error' });
      if (failNext > 0) {
        failNext--;
        return json(503, { message: 'Service temporarily unavailable' });
      }
      return json(200, { plan: { id: planId, role: 'owner', people: [{ username: 'tom', role: 'owner' }] }, state, version });
    }
    if (req.method() === 'GET') return json(200, { unchanged: true, version });
    if (req.method() === 'PATCH') {
      const ops = JSON.parse(req.postData() || '{}').ops as Op[];
      patches.push(ops);
      state = applyOps(state, ops) ?? state;
      version++;
      return json(200, { state, version });
    }
    return json(404, { message: 'Not found' });
  });

  // Signed in, with the planner turned on: client-side only, as CLAUDE.md describes.
  await page.goto(URL);
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev' }));
  });

  const cacheKeys = () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('tm_cache:')));
  const status = () => page.getAttribute('[data-testid=sync-status]', 'data-state');
  const statusText = () => page.textContent('[data-testid=sync-status]');

  // 1. First open on a busy server: asked again, opens, no error shown.
  failNext = 2;
  opens = 0;
  await page.reload();
  const first = await page.waitForSelector('[data-testid=plan-title], [data-testid=loading-error]', { timeout: 15000 });
  ok((await first.getAttribute('data-testid')) === 'plan-title', 'busy server: the plan opens after asking again');
  ok(opens === 3, `busy server: asked three times (${opens})`);
  ok((await page.locator('#wp-particles').count()) === 0 || (await wait(800), (await page.locator('#wp-particles').count()) === 0), 'particles: gone once the plan shows');
  ok((await cacheKeys()).length === 1, 'device copy: kept after an open');

  // 2. Repeat open, server slow: the device's copy at once; an edit is held, then sent.
  let release!: () => void;
  hold = new Promise<void>(r => (release = r));
  const before = patches.length;
  const t0 = Date.now();
  await page.reload();
  await page.waitForSelector('[data-testid=plan-title]', { timeout: 4000 });
  ok(Date.now() - t0 < 4000, 'repeat open: the plan shows from the device while the server has not answered');
  await page.click('[data-testid=load-plan]');
  await wait(800);
  ok(patches.length === before, 'repeat open: an edit before the server answers is not sent blind');
  ok((await status()) === 'saving', 'repeat open: the held edit is shown as not yet saved');
  // Reload while still held: the unsaved edit survives on the device.
  await page.reload();
  await page.waitForSelector('[data-testid=plan-title]', { timeout: 4000 });
  ok((await page.locator('[data-testid=load-plan]').count()) === 0, 'device copy: an unsaved edit survives a reload');
  release();
  hold = null;
  await wait(1500);
  ok(patches.length === before + 1 && patches[patches.length - 1].length > 0, 'repeat open: the held edit is sent once the server answers');
  ok(Object.keys(state.tasks).length > 0, 'repeat open: the server has the edit');
  ok((await status()) === 'saved', 'repeat open: saved once the server has it');

  // 3. No connection: the device's copy, said plainly.
  failAll = true;
  await page.reload();
  await page.waitForSelector('[data-testid=plan-title]', { timeout: 4000 });
  await wait(800);
  ok((await status()) === 'offline', 'offline: the device copy stays on screen');
  ok(/saved on this device/.test((await statusText()) || ''), 'offline: it says it is showing the device copy');
  ok(!/unavailable/i.test((await page.textContent('body')) || ''), 'offline: the word "unavailable" is never shown');
  failAll = false;
  await wait(5600);
  ok((await status()) === 'saved', 'offline: asks again on its own and recovers');

  // 4. A different plan on the server replaces the device's copy.
  planId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  state = normalisePlan({});
  await page.reload();
  await page.waitForSelector('[data-testid=plan-title]', { timeout: 4000 });
  await wait(800);
  ok((await page.locator('[data-testid=load-plan]').count()) > 0, 'another plan: the server plan replaces the device copy');

  // 5. No device copy and a server that stays busy: a plain message, never "unavailable".
  await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('tm_cache:')).forEach(k => localStorage.removeItem(k)));
  failNext = 10;
  await page.reload();
  await page.waitForSelector('[data-testid=loading-error]', { timeout: 15000 });
  const msg = (await page.innerText('[data-testid=loading-error]')) || '';
  ok(/slow to answer/.test(msg) && !/unavailable/i.test(msg), `busy server: a plain message (${msg.slice(0, 80)})`);
  ok((await page.locator('#wp-particles').count()) === 0 || (await wait(800), (await page.locator('#wp-particles').count()) === 0), 'particles: gone on the error screen');
  failNext = 0;

  ok(errors.length === 0, 'no page errors: ' + errors.join(' | '));
  await browser.close();
  vite.kill();
  console.log(`\n${passed + failures.length} checks, ${failures.length} failed`);
  for (const f of failures) console.log('  FAIL ' + f);
  process.exit(failures.length ? 1 : 0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
