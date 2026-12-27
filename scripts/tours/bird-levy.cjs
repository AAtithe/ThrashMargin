/**
 * Rise of The Bird and The Bastard: plays the guided first levy end to end in a real browser.
 *
 *   npm run tours -- bird-levy            # 8 runs: desktop and phone, upright and on its side, light and dark, and every state it must cope with
 *   npm run tours -- bird-levy --quick    # 2 runs: called and sent home on a desktop, left at work on a phone
 *
 * The dale is scripts/look/war_peace.json.gz, put in by the browser-storage path as look.cjs does (`tm_user` is set as
 * CLAUDE.md describes for local UI checks and there is no token, so this never talks to the API). Where a run wants
 * another state (no tower and nothing to arm with, a hamlet, a band on the road) the save is altered through the game's
 * own source modules, which Vite serves, before the dale is opened. The sign-in gate is untouched.
 *
 * Checks, per run: the steps shown are the steps expected, in order; the driver acts only on what the card names
 * (data-tour-target) or on the card's own buttons; no step completes itself while left alone for 1.5 s; the clock stands
 * still but while the men are away; ring on the target, card on screen and not over it; what the card says it costs is
 * what the forecast says; from the save: men called, men home, every load accounted for; no page errors.
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const BASE = process.env.TOUR_BASE || 'http://localhost:5312';
const OUT = process.env.TOUR_OUT || path.join(require('os').tmpdir(), 'tours', 'bird-levy');
const QUICK = process.env.TOUR_QUICK === '1';
const ONLY = process.env.TOUR_ONLY;
/** Set to keep a picture of every card. */
const SHOTS = process.env.TOUR_SHOTS === '1';
fs.mkdirSync(OUT, { recursive: true });
const save = name => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, `../../packages/bird-and-bastard/scripts/look/${name}.json.gz`))));

const ALL = ['why', 'guard', 'means', 'levy', 'men', 'choose', 'home', 'posture'];
const LEFT = ALL.filter(x => x !== 'home');
const HANDS_OFF_MS = 1500;
const VIEWPORTS = { desktop: { width: 1400, height: 900 }, phone: { width: 375, height: 812 }, small: { width: 375, height: 667 }, side: { width: 812, height: 375 } };
const RUNS = [
  { name: 'call', vp: 'desktop', dark: false, call: true, steps: ALL, quick: true },
  // Another dale, in summer, where a dozen men cost the harvest something: the card must come to a loss of corn, and say how much.
  { name: 'leave', vp: 'phone', dark: true, state: 'corn', corn: true, steps: LEFT, quick: true },
  // Not now, then the button in the Guard panel, which is open already: that step is passed over. Neighbours come while the men are out.
  { name: 'button-raid', vp: 'desktop', dark: true, call: true, button: true, state: 'raid', raid: true, steps: ALL.filter(x => x !== 'guard') },
  // Stopped with the pause button in the middle, then reloaded: offered afresh, and played to the end.
  { name: 'interrupted', vp: 'phone', dark: false, call: true, interrupt: true, steps: ALL },
  // No tower, no beacon, no butts, nothing to arm anybody with.
  { name: 'bare', vp: 'small', dark: false, state: 'bare', steps: ['why', 'guard', 'means', 'levy', 'men', 'posture'] },
  { name: 'hamlet', vp: 'phone', dark: true, state: 'hamlet', button: true, unoffered: true, steps: ['why', 'means', 'levy', 'men', 'posture'] },
  // A phone on its side: the card beside the panel, which keeps its height.
  { name: 'sideways', vp: 'side', dark: false, call: true, steps: ALL },
  // Before 1351, on a dale just begun, with one man who can draw a bow.
  { name: 'early', vp: 'desktop', dark: false, state: 'early', call: true, keep: true, steps: ALL },
].filter(r => (!QUICK || r.quick) && (!ONLY || ONLY.split(',').includes(r.name)));

const wait = ms => new Promise(r => setTimeout(r, ms));
const problems = [];
const CARD = '[data-tour-step]';
const card = page => page.evaluate(() => { const c = document.querySelector('[data-tour-step]'); return c && { id: c.getAttribute('data-tour-step'), target: c.getAttribute('data-tour-target'), manual: c.hasAttribute('data-tour-manual'), text: c.innerText }; });

/** The save as it stands on this device, opened by the game's own reader: the men, the hands, and whether every load is accounted for. */
async function readDale(page) {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  return page.evaluate(async () => {
    const { migrateState } = await import('/src/sim/state.ts');
    const { GOODS } = await import('/src/sim/rules.ts');
    const { count } = await import('/src/sim/war.ts');
    const { allOut, gearOf } = await import('/src/sim/warmen.ts');
    const s = migrateState(JSON.parse(localStorage.getItem(`bird_save_${location.pathname.split('/game/')[1]}`)));
    // As the harness counts them (scripts/drive.ts): at the flags, on backs, in buildings, and in the hands of men at arms.
    const off = GOODS.filter(g => {
      let n = gearOf(allOut(s.guard))[g] ?? 0;
      for (const f of s.flags) n += f.goods.filter(l => l.g === g).length;
      for (const r of s.roads) n += Number(r.c?.load?.g === g) + Number(r.c?.second?.g === g);
      for (const b of s.buildings) n += b.stock[g] + (b.pile?.[g] ?? 0) + b.out.filter(x => x === g).length;
      const b = s.book[g];
      return b.open + b.made + b.in - b.used - b.sold !== n;
    });
    return { tick: s.tick, men: count(s.guard.men), arms: s.guard.men, ready: s.guard.ready, silver: s.silver, war: s.purse.war ?? 0, posture: s.guard.posture, off };
  });
}

/** Where things are, and whether the card and its ring are where they should be. */
async function geometry(page, bad) {
  const g = await page.evaluate(() => {
    const card = document.querySelector('[data-tour-step]');
    if (!card) return null;
    const box = e => { const r = e.getBoundingClientRect(); return { t: r.top, l: r.left, r: r.right, b: r.bottom }; };
    const sel = card.getAttribute('data-tour-target');
    const el = sel && document.querySelector(sel);
    let target = el && box(el);
    const over = el && el.closest('.bb-build');
    if (over && over !== el) { const p = box(over); const foot = over.querySelector('.bb-orderbar'); target = { ...target, t: Math.max(target.t, p.t), b: Math.min(target.b, foot && !foot.contains(el) ? foot.getBoundingClientRect().top - 6 : p.b) }; }
    const ring = document.querySelector('[data-tour-ring]');
    const small = [...card.querySelectorAll('button')].filter(b => b.getBoundingClientRect().height < 39.5).map(b => b.textContent);
    return { card: box(card), sel, target, ring: ring && box(ring), small, w: innerWidth, h: innerHeight, side: document.documentElement.scrollWidth > innerWidth };
  });
  if (!g) return bad('no card');
  if (g.card.l < -1 || g.card.r > g.w + 1 || g.card.t < -1 || g.card.b > g.h + 1) bad('card off screen');
  if (g.small.length) bad(`targets under 40 px: ${g.small.join(', ')}`);
  if (g.side) bad('the page scrolls sideways');
  if (!g.sel) return;
  if (!g.target || g.target.b - g.target.t < 20) return bad(`target ${g.sel} not in sight`);
  if (!g.ring) return bad('no ring');
  if (Math.abs(g.ring.t - g.target.t + 5) > 8 || Math.abs(g.ring.l - g.target.l + 5) > 8 || Math.abs(g.ring.b - g.target.b - 5) > 8) bad('ring not on the target');
  if (g.target.t < -1 || g.target.l < -1 || g.target.b > g.h + 1 || g.target.r > g.w + 1) bad('target off screen');
  // Not just the middle of it: none of the ringed thing may lie under the card.
  if (Math.min(g.card.r, g.target.r) - Math.max(g.card.l, g.target.l) > 2 && Math.min(g.card.b, g.target.b) - Math.max(g.card.t, g.target.t) > 2) bad('card over its target');
}

async function open(browser, run, fail) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[run.vp], hasTouch: run.vp !== 'desktop' });
  await ctx.addInitScript(([dark]) => {
    // An opt-in game: the account's list must name it.
    localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false, games: ['bird_bastard'] }));
    localStorage.setItem('tm_theme', dark ? 'dark' : 'light');
    localStorage.setItem('tm_motion', 'quick');
  }, [run.dark]);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`);
  const id = await page.evaluate(async ([raw, kind]) => {
    const { migrateState, createInitialState } = await import('/src/sim/state.ts');
    const { packState } = await import('/src/sim/pack.ts');
    let s = migrateState(raw);
    if (kind === 'bare') {
      // Not there, as if never finished; and what would arm a man is used up, in the store and in the book alike.
      for (const b of s.buildings) {
        if (['pele', 'watch', 'butts'].includes(b.kind)) { b.up = false; b.staff = 0; }
        for (const g of ['arms', 'timber']) { s.book[g].used += b.stock[g]; b.stock[g] = 0; }
      }
      s.guard.posture = 'stand';
    }
    if (kind === 'hamlet' || kind === 'early') {
      const { PRESETS } = await import('/src/sim/rules.ts');
      s = createInitialState('early', 'Austhwaite', { seed: 'levy', setup: PRESETS.houses.setup, createdAt: 1 });
      s.tier = kind === 'early' ? 1 : 0;
      s.tick = 1;
    }
    if (kind === 'corn') {
      const { processAction } = await import('/src/sim/orders.ts');
      s.war.bands = [];
      s = processAction(s, { type: 'STAND_DOWN' });
    }
    if (kind === 'raid') {
      const { turnOf, sendBand } = await import('/src/sim/warfare.ts');
      const { callUp } = await import('/src/sim/warmen.ts');
      const t = turnOf(s);
      const men = { bill: 0, bow: 2, horse: 0 };
      callUp(t.dale(2), men, null);
      sendBand(t, 2, 0, 'lift', men, s.buildings.filter(b => b.up && b.kind === 'cottage')[0].id);
    }
    localStorage.setItem(`bird_save_${s.id}`, JSON.stringify(packState(s)));
    return s.id;
  }, [save(run.corn ? 'war_alarm' : 'war_peace'), run.state]);
  await page.goto(`${BASE}/game/${id}`);
  await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
  return { ctx, page };
}
/** A dale opened again waits for its player. */
async function resume(page) {
  const b = page.locator('[data-testid="pause"][data-on]');
  if (await b.count()) await b.click();
}

async function runOne(browser, run) {
  const label = `${run.name} (${run.vp}${run.dark ? ' dark' : ''})`;
  let page = null;
  const fail = async msg => {
    problems.push(`${label}: ${msg}`);
    if (page) await page.screenshot({ path: path.join(OUT, `${run.name}-fail.png`) }).catch(() => {});
  };
  const errors = [];
  let ctx = null;
  try {
    ({ ctx, page } = await open(browser, run, fail));
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const offer = page.locator('[data-testid="levy-offer"]');
    await wait(3200);
    if (run.state !== 'early' && await offer.count()) await fail('offered while the clock was stopped');
    await resume(page);
    const was = await readDale(page);
    if (was.off.length) await fail(`the save it began with does not balance: ${was.off.join(', ')}`);
    if (run.unoffered) {
      await wait(3500);
      if (await offer.count()) await fail('offered in a hamlet');
    } else {
      // A tale of the last trouble is still up (with a band on the road the dale takes it as part of this one): it waits until that is put away.
      const tale = page.locator('[data-testid="reckoning-close"]');
      if (await tale.count()) {
        await wait(3000);
        if (await offer.count()) await fail('offered over a tale nobody had read');
        await tale.click();
      }
      // Beside a word that people will go hungry or cold it waits: that is put off first, as a player would.
      const grave = page.locator('[data-testid="advice"][data-grade="danger"] [data-testid="advice-later"]');
      for (let i = 0; i < 4 && !(await offer.waitFor({ timeout: i ? 5000 : 3500 }).then(() => true, () => false)); i++) if (await grave.count()) await grave.click();
      await offer.waitFor({ timeout: 9000 });
      if (await page.locator(CARD).count()) await fail('a card stood beside the offer');
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `${run.name}-0-offer.png`) });
      if (!run.button) await page.click('[data-testid="levy-offer-yes"]');
      else {
        await page.click('[data-testid="levy-offer-no"]');
        await wait(3500);
        if (await offer.count()) await fail('offered again after Not now');
      }
    }
    if (run.button) {
      await page.click('[data-testid="guard-open"]');
      await page.click('[data-testid="levy-tour"]');
    }
    let seen = [];
    let interrupted = false;
    let most = 0;
    for (let guard = 0; guard < 60; guard++) {
      if (!(await page.locator(CARD).first().waitFor({ timeout: 8000 }).then(() => true, () => false))) break;
      const c = await card(page);
      if (!c) continue;
      const { id } = c;
      const bad = m => fail(`${id}: ${m}`);
      if (seen.includes(id)) { await wait(150); if (seen[seen.length - 1] !== id) { await bad('went backwards'); break; } continue; }
      seen.push(id);
      await wait(500);
      const clock = () => page.locator('[data-testid="when"]').textContent();
      const tick = async () => (await readDale(page)).tick;
      const t0 = await tick();
      const day = await clock();
      await wait(HANDS_OFF_MS);
      const after = await card(page);
      if (!after || after.id !== id) { await fail(`step ${id} completed itself (now ${after?.id})`); break; }
      const t1 = await tick();
      if (id === 'home' ? t1 <= t0 : t1 !== t0 || await clock() !== day) await bad(id === 'home' ? 'the clock stood still while the men were away' : `the clock moved while it was read (${t0} to ${t1})`);
      await geometry(page, bad);
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `${run.name}-${seen.length}-${id}.png`) });
      if (run.interrupt && id === 'levy' && !interrupted) {
        // Stopped: it stands aside. Let go: it is where it was. Reloaded: it is offered again, from the beginning.
        interrupted = true;
        await page.keyboard.press('p');
        await wait(300);
        if (await page.locator(CARD).count()) await bad('did not stand aside for the pause');
        await page.keyboard.press('p');
        await wait(300);
        if ((await card(page))?.id !== id) await bad('did not come back at its own step');
        await page.reload();
        await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
        await resume(page);
        await wait(600);
        if (await page.locator(CARD).count()) await fail('a run began by itself in the middle');
        await offer.waitFor({ timeout: 9000 });
        await page.click('[data-testid="levy-offer-yes"]');
        seen = [];
        continue;
      }
      if (id === 'men' && !c.manual) {
        // Press the plus of whatever is ringed, until the card has something to teach, and hold it to what the forecast says.
        let last = -1;
        for (let k = 0; k < 20; k++) {
          const now = await card(page);
          if (now.manual) break;
          await page.locator(now.target).getByRole('button', { name: /more$/ }).click();
          await wait(120);
          const n = await page.evaluate(() => Number(document.querySelector('[data-testid="levy-live"]').textContent.match(/^\d+/)?.[0]));
          if (n <= last) { await bad(`the count did not change (${n})`); break; }
          last = n;
        }
        most = last;
        await wait(400);
        const said = await page.evaluate(() => ({ live: document.querySelector('[data-testid="levy-live"]').textContent, told: document.querySelector('[data-testid="forecast"]').textContent, target: document.querySelector('[data-tour-step]').getAttribute('data-tour-target') }));
        const lost = said.live.match(/loses (\d+) load/)?.[1];
        if (run.corn && !lost) await bad(`no corn was lost by it: ${said.live}`);
        if (lost ? !said.told.includes(`${lost} load`) : !said.told.includes('No fewer loads')) await bad(`the card and the forecast disagree: ${said.live}`);
        if (!/standing idle|taken from work/.test(said.live)) await bad(`nobody is said to leave anything: ${said.live}`);
        if (!said.target.includes('forecast')) await bad('the forecast is not ringed once it has something to say');
        await geometry(page, bad);
        if (SHOTS) await page.screenshot({ path: path.join(OUT, `${run.name}-${seen.length}-men-cost.png`) });
        if ((await readDale(page)).men) await bad('men were called before anybody said so');
        await wait(HANDS_OFF_MS);
        if ((await card(page))?.id !== 'men') await bad('went on by itself while the cost was read');
        await page.click('[data-testid="tour-next"]');
        continue;
      }
      if (id === 'choose' && !run.call) { await page.click('[data-testid="tour-other"]'); continue; }
      if (id === 'home') {
        const now = await readDale(page);
        if (now.men !== most) await bad(`${most} were chosen and ${now.men} came`);
        if (run.keep) { await page.click('[data-testid="tour-other"]'); continue; }
        if (run.raid) {
          await page.locator('[data-testid="speed"]').getByRole('button', { name: 'Faster' }).click();
          await page.locator('[data-testid="war-strip"]').waitFor({ timeout: 60000 }).catch(() => bad('nobody came'));
          await wait(300);
          if (await page.locator(CARD).count()) await bad('did not stand aside for the raid');
          if (SHOTS) await page.screenshot({ path: path.join(OUT, `${run.name}-raid.png`) });
          await page.locator('[data-testid="alarm-told"]').click({ timeout: 20000 }).catch(() => bad('the first alarm was not explained'));
          await page.locator('[data-testid="speed"]').getByRole('button', { name: 'Faster' }).click();
          // They may be about till Michaelmas, and then the reeve has his say first.
          for (const until = Date.now() + 120000; Date.now() < until;) {
            const reeve = page.locator('[data-testid="account-close"]');
            if (await reeve.count()) await reeve.click({ timeout: 2000 }).catch(() => {});
            else if (await page.locator(CARD).count()) { await wait(2500); if (await page.locator(CARD).count()) break; }
            await wait(250);
          }
          await page.locator('[data-testid="speed"]').getByRole('button', { name: 'Normal' }).click();
          await wait(400);
          const back = await card(page);
          // Robbers who go away with nothing send everybody back to work by rule, and then there is nobody left to send home.
          if (back?.id === 'posture' && !(await readDale(page)).men) { await geometry(page, bad); continue; }
          if (back?.id !== 'home') { await bad(`came back at ${back?.id}`); break; }
          await geometry(page, bad);
          if (SHOTS) await page.screenshot({ path: path.join(OUT, `${run.name}-back.png`) });
        }
      }
      const now = await card(page);
      if (now.manual) { await page.click('[data-testid="tour-next"]'); if (id === 'posture') break; } else await page.click(now.target, { timeout: 5000 });
      await page.waitForFunction(x => document.querySelector('[data-tour-step]')?.getAttribute('data-tour-step') !== x, id, { timeout: 6000 }).catch(() => bad('did not finish when its target was pressed'));
    }
    if (seen.join() !== run.steps.join()) await fail(`steps shown: ${seen.join(', ')}; expected: ${run.steps.join(', ')}`);
    await wait(200);
    if (await page.locator(CARD).count()) await fail('the lesson did not close at the end');
    const now = await readDale(page);
    if (now.off?.length) await fail(`the book does not balance: ${now.off.join(', ')}`);
    if (now.men !== (run.keep ? most : 0)) await fail(`${now.men} men at arms at the end`);
    if (now.posture !== was.posture) await fail('the posture was changed');
    if (run.call && !run.raid && was.silver > 0 && now.war - was.war === 0) await fail('nobody was paid');
    if (!run.call && now.war !== was.war) await fail('silver went on a levy nobody called');
    if (run.name === 'call') {
      // And once more, from the button in the panel the lesson left open. (Later there may be raiders, and then there is no button.)
      await page.click('[data-testid="levy-tour"]');
      if ((await card(page))?.id !== 'why') await fail('the button did not begin it again');
      await page.click('[data-testid="tour-skip"]');
      if (await page.locator(CARD).count()) await fail('leaving did not close it');
    }
    // The clock goes on, and it is not offered twice.
    const t = now.tick;
    await wait(3200);
    if ((await readDale(page)).tick <= t && !(await page.locator('[data-testid="alarm-first"], [role="dialog"]').count())) await fail('the clock did not go on afterwards');
    await page.reload();
    await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
    await resume(page);
    await wait(3500);
    if (await offer.count() || await page.locator(CARD).count()) await fail('offered again on reopening');
  } catch (e) {
    await fail(`crashed: ${e.message.split('\n')[0]}`);
  }
  if (errors.length) problems.push(`${label}: page errors: ${errors.slice(0, 3).join(' | ')}`);
  console.log(`${problems.some(p => p.startsWith(label)) ? 'FAIL' : 'ok  '} ${label}`);
  await ctx?.close();
}

(async () => {
  const browser = await chromium.launch();
  // Two at a time: a run is mostly waiting, but each draws a whole dale.
  const left = RUNS.slice();
  await Promise.all([0, 1].map(async () => { for (let r; (r = left.shift());) await runOne(browser, r); }));
  await browser.close();
  console.log(`\nPROBLEMS (${problems.length})`);
  for (const p of problems) console.log('  - ' + p);
  process.exit(problems.length ? 1 : 0);
})();
