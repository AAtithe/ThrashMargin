/**
 * Rise of The Bird and The Bastard: walks the eight chapters' screens in a real browser.
 *
 *   npm run tours -- bird-saga            # 6 walks: desktop, phone upright and on its side, light and dark; an alarm with a question; and one on the game's own text
 *   npm run tours -- bird-saga --quick    # 2 walks: desktop light, phone dark
 *
 * A walk takes the screens in the order a player meets them: a chapter's opening, a question, the chapter's close and its
 * policy, the years between, the next opening, the family and the lords, land not yet open, and the turn into the eighth chapter, which has no years between. (Its own screens, and the last account, are bird-bosworth's.) The dales are
 * put in by the browser-storage path (`tm_user` is set as CLAUDE.md describes for local UI checks and there is no token, so
 * this never talks to the API). The sign-in gate is untouched.
 *
 * Every text is as long as the contract lets it be (dalegarth-design.md, "D8 as it is to be built"): an opening of 90 words, a question of 60, an
 * answer's effect of 25, twenty-five years in a dozen lines and eight figures. The sim's own modules are served with those put
 * over them, in this browser only (OVER below), so the screens are held to the longest there may be and not to what is written
 * today. The run named `real` has nothing put over it: it opens days of one story the scripted player played through
 * (packages/bird-and-bastard/scripts/look/saga_story.json.gz, made by make-story.ts), and turns its pages by the game's own years between.
 *
 * Checks: each screen is the one expected and no other is up with it; the clock stands still under it; its buttons are on the
 * screen, 40 px or more, and nothing scrolls sideways; the keyboard is in the dialog and stays there; nothing is chosen for
 * you; the page is turned once though the button is pressed three times; the answer and the policy are in the save; no page errors.
 */
const { chromium } = require('playwright');
const { audit } = require('../ui-check/audit.cjs');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');

const BASE = process.env.TOUR_BASE || 'http://localhost:5313';
const OUT = process.env.TOUR_OUT || path.join(require('os').tmpdir(), 'tours', 'bird-saga');
const QUICK = process.env.TOUR_QUICK === '1';
const ONLY = process.env.TOUR_ONLY;
/** Set to keep a picture of every screen. */
const SHOTS = process.env.TOUR_SHOTS === '1';
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, phone: { width: 375, height: 812 }, side: { width: 812, height: 375 } };
const RUNS = [
  { name: 'desktop', vp: 'desktop', dark: false, quick: true },
  { name: 'phone-dark', vp: 'phone', dark: true, quick: true },
  { name: 'side', vp: 'side', dark: false },
  { name: 'desktop-dark', vp: 'desktop', dark: true },
  { name: 'phone', vp: 'phone', dark: false },
  { name: 'real', vp: 'desktop', dark: false, real: true },
].filter(r => (!QUICK || r.quick) && (!ONLY || ONLY.split(',').includes(r.name)));

const wait = ms => new Promise(r => setTimeout(r, ms));
const problems = [];

// ---------------------------------------------------------------------------------------------
// The longest there may be.

const TEXT = {
  opening: 'The plague has been back twice since your father shut the road, and a third of the tofts in Eskdale have nettles in the hearth. There is more land than anybody can plough and there are fewer hands to do it, and the hands know it. A man who was grateful for a cottage in 1345 now asks what he will be paid and for how long.\n\nYour neighbours are as short as you are. Whoever finds a way to keep people through the next eight years will have the dale, and whoever does not will have the grass.',
  opens: ['Raising a building a level, and the trades of a township.', 'Eskdale and Boot: land that may be walled in and built on.', 'Tracks laid with stone, and ponies to carry on them.'],
  aim: 'Have 24 households on Lady Day, 1370, and nobody hungry that winter',
  note: 'The plague of 1361 and the lesser one of 1369 are recorded in both counties, and so is the king’s attempt to hold wages where they had been. The empty farms are a fair guess from the tax rolls of other dales.\n\nThe family’s part in it, and everything anybody says, is invented.',
  aims: [['homes', 'Bring the dale to 20 households', 13, 20], ['works', 'Have 3 buildings raised to a second level', 1, 3], ['wall', 'Wall in a manor and put a farm on it', 0, 1], ['store', 'Hold 40 loads of food in store at Michaelmas', 40, 40], ['track', 'Lay a stone track from the hall to the mill', 0, 1]],
  why: '19 households on Lady Day, against the 24 set at the beginning, with nobody hungry in the last winter.',
  question: {
    title: 'The tenants ask for lighter terms',
    text: 'Eleven of them came up to the hall together, with their hats on. Muncaster has halved its rents, they say, and two families have gone over the hill already. They will stay if boon work is given up for good. The reeve thinks they mean it. He also thinks that whatever is given this year will not be got back in your lifetime.',
    choices: [
      { id: 'yield', label: 'Give up boon work', does: 'Every household 12 more content, and two families come at once. You lose six pairs of hands at every harvest from this year until the chapter ends.' },
      { id: 'pay', label: 'Pay them for the boon days instead', does: 'Costs £2 10s at each Michaelmas for eight years. Every household is 5 more content, and the harvest keeps its hands.' },
      { id: 'refuse', label: 'Hold them to what their fathers swore', does: 'Costs nothing. Every household 10 less content, and Pennington, who would take them, thinks 6 less of you.' },
    ],
  },
  refused: { pay: 'You have not £2 10s in the strongbox.' },
  policies: {
    plant: 'A tenth more households settle and a fifth fewer leave. A quarter less silver is put by, and arms are let rust.',
    save: 'A quarter more silver is put by. One building in ten more goes down a level for want of mending.',
    arm: 'Towers and arms are kept whole and four bills are made. A tenth fewer households settle in the years between.',
  },
  traits: [
    { id: 'careful', name: 'Careful', does: 'Wages come to a twentieth less, and he will not be hurried into a feud.' },
    { id: 'pious', name: 'Pious', does: 'Every household is 4 more content once there is a church, and the abbey thinks 5 more of you.' },
  ],
  lines: [
    [1370, 'The third plague. It was at Boot by midsummer and four households were gone by the first snow.', 'bad'], [1371, 'A wet harvest. Half the oats were lost where they stood.', 'bad'], [1371, 'The fulling mill was left unmended and fell to a second level.', 'bad'],
    [1373, 'Two families came over from Lancashire and took the empty tofts by the beck.', 'good'], [1375, 'Percy confirmed your right to the wood above Boot, for a fee.', 'plain'], [1377, 'A tax on every head in England. You paid for forty-one.', 'bad'],
    [1379, 'Your eldest son John was wed to Joan of Kirkby.', 'good'], [1381, 'There was a rising in the south. Nobody here had heard of it until it was over.', 'plain'], [1383, 'The walls round Eskdale were finished.', 'good'],
    [1385, 'Nicholas died at the hall in February, aged sixty-three, and John succeeded him.', 'bad'], [1386, 'Hudleston bought the freehold at Whicham that you had looked at.', 'plain'], [1386, 'Three good harvests one after another have filled the stores.', 'good'],
  ],
  figures: [
    ['Households', 19, 22, 0, 'Seven settled and two were born to the dale. The plague and the bad harvest took six.'], ['Silver', 3120, 4416, 1, 'Rents came to more than wages in eleven years of sixteen. The tax and the wood took £3.'], ['Food in store', 34, 58, 0, 'Three good harvests at the end.'], ['Buildings', 27, 25, 0, 'Two that nobody mended have fallen.'],
    ['Manors', 2, 3, 0, 'Eskdale is walled in.'], ['Men who could be armed', 6, 7, 0, 'One more household has a grown son.'], ['Percy’s good word', 44, 51, 0, 'The tax was paid in full, twice.'], ['Contentment', 58, 61, 0, 'Rents were left where they were, and wages rose elsewhere first.'],
  ],
  gives: { gloucester: 'A fee of £4 at each Michaelmas, and his word in any suit you bring against a neighbour.', stanley: 'Nothing while he thinks so little of you.', crown: 'The custom of the quay, worth about 6s a quarter.' },
  asks: { gloucester: 'Eight men under his badge whenever he sends for them, and that you take no other lord’s fee.', stanley: 'A letter at Michaelmas saying how the north stands, and what Gloucester pays.', crown: 'The tax in full, and nobody of yours in arms without his leave.' },
};

/** What is served for a module of the sim: the real one, with these put over it. The sim's modules go round in a ring, so what is put into a table waits until every one of them has been read (`later`). */
const OVER = {
  chapters: () => `
    later(() => { for (const c of R.CHAPTERS) if (c.no < 9) Object.assign(c, { opens: T.opens, aim: T.aim, note: T.note }); });
    export const openingOf = () => T.opening;
    const F = s => s.saga && s.saga.ask && s.saga.marks.fixture;
    export const questionOf = s => (F(s) ? T.question : R.questionOf(s));
    export const answerRefusal = (s, ask, choice) => (F(s) ? T.refused[choice] ?? null : R.answerRefusal(s, ask, choice));
    export const answer = (s, choice) => { if (!F(s)) return R.answer(s, choice); s.saga.answers.push([s.saga.ask.id, choice]); s.saga.ask = null; };
    export const chapterTick = () => {};
    export const whyJudged = () => T.why;
    export const aimsOf = s => (s.saga ? T.aims.map(([id, text, now, need]) => ({ id, text, at: () => [now, need] })) : null);
    export const landOpen = (s, id) => !s.saga || s.saga.chapter >= (id % 7) + 1;`,
  between: () => `
    later(() => { for (const p of ['plant', 'save', 'arm']) R.POLICIES[p].does = T.policies[p]; });
    export const passYears = (s, policy) => { R.passYears(s, policy); s.saga.ask = null; if (s.saga.chapter === 8) return; Object.assign(s.saga.tale, { lines: T.lines.slice(0, s.saga.tale.to - s.saga.tale.from === 1 ? 1 : 12).map(([year, text, tone]) => ({ year, text, tone })), figures: T.figures.map(([name, was, now, pence, why]) => ({ name, was, now, why, ...(pence ? { pence: true } : {}) })) }); };`,
  family: () => `
    export const TRAITS = [...T.traits];
    later(() => TRAITS.push(...R.TRAITS));
    export const heirOf = s => s.family?.people.find(p => p.of === s.family.head && !p.died) ?? null;
    export const schoolRefusal = (s, id, k) => (s.silver < 240 ? 'You have not the silver for it.' : null);
    later(() => { for (const [k, does] of [['land', 'A twentieth more rent once he is head.'], ['law', 'Five in a hundred more at every hearing.'], ['arms', 'One more man in ten follows him out.']]) { R.SCHOOLS[k].does = does; R.SCHOOLS[k].cost = 360; } });`,
  lords: () => `
    export const lordGives = (s, k) => T.gives[k];
    export const lordAsks = (s, k) => T.asks[k];`,
};
async function putOver(page) {
  await page.route(/\/src\/sim\/(chapters|between|family|lords)\.ts(\?t=\d+)?$/, route => {
    const name = /sim\/(\w+)\.ts/.exec(route.request().url())[1];
    return route.fulfill({ contentType: 'text/javascript', body: `export * from '/src/sim/${name}.ts?real';\nimport * as R from '/src/sim/${name}.ts?real';\nconst T = ${JSON.stringify(TEXT)};\nconst later = f => queueMicrotask(f);\n${OVER[name]()}` });
  });
}

// ---------------------------------------------------------------------------------------------
// The dales.

/** Makes a dale as it is wanted, in the page, from the game's own modules, and keeps it as the game would. */
const alarm = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../../packages/bird-and-bastard/scripts/look/war_alarm.json.gz'))));
const STORY = () => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../../packages/bird-and-bastard/scripts/look/saga_story.json.gz'))));
/** A day of the story, as it was saved. */
async function putStory(page, name) {
  const s = STORY()[name];
  await page.evaluate(([id, text]) => {
    // A late dale is two hundred kilobytes, and the browser keeps five million: the last one makes room.
    for (const k of Object.keys(localStorage)) if (k.startsWith('bird_save_')) localStorage.removeItem(k);
    localStorage.setItem(`bird_save_${id}`, text);
  }, [s.id, JSON.stringify(s)]);
  await page.goto(`${BASE}/game/${s.id}`);
  await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
}
async function put(page, kind) {
  const id = await page.evaluate(async ([kind, raw]) => {
    const { createInitialState, migrateState } = await import('/src/sim/state.ts');
    const { packState } = await import('/src/sim/pack.ts');
    const { PRESETS } = await import('/src/sim/rules.ts');
    const C = await import('/src/sim/chapters.ts');
    const Kin = await import('/src/sim/family.ts');
    let s = raw ? migrateState(raw) : createInitialState(`saga-${kind}`, 'The Stanleys', { setup: PRESETS.saga.setup, createdAt: 1 });
    const at = (no, tick) => {
      const by = tick - s.tick;
      // What is in hand goes on where it stood.
      for (const d of [s, ...s.realm.houses.map(h => h.dale)]) for (const x of [...d.buildings, ...d.walkers, ...d.roads.map(r => r.c).filter(Boolean)]) for (const k of ['due', 'eat', 'fire', 't0', 't1', 'busy']) if (x[k] > 0) x[k] += by;
      s.saga = { ...C.newSaga(), chapter: no };
      s.tick = tick;
      // What a chapter turns on is turned on by the game itself; the dale with an alarm has it all already, but has never had a family.
      if (raw) { s.setup = { ...s.setup, chapters: true, family: true, lords: true }; s.family = Kin.newFamily(1, s.setup); } else for (let k = 2; k <= no; k++) C.openChapter(s, k);
      for (const h of s.realm.houses) h.dale.tick += by;
      s.chapter = { ...s.chapter, stage: no === 1 ? s.chapter.stage : 'over', choice: 'shut', met: ['store'] };
      s.news = [];
    };
    /** One of the chapter's own questions, marked as having the longest text put over it. */
    const ask = id => { s.saga.ask = { id, at: s.tick }; s.saga.marks.fixture = 1; };
    const past = (n, result = ['thriving', 'held', 'thriving', 'held', 'thriving', 'faded', 'held']) => C.CHAPTERS.slice(0, n).map((c, i) => ({ chapter: c.no, result: result[i], tick: C.tickOf(c.to), households: 14 + i * 9, silver: 2100 + i * 2950, manors: 1 + i, met: ['homes', 'store', 'track'] }));
    if (kind === 'question') { at(2, C.tickOf(1364) + 700); ask('terms'); s.saga.past = past(1); }
    if (kind === 'alarm') { const t = s.tick; at(3, t); ask('ransom'); }
    if (kind === 'close') { at(2, C.tickOf(1370)); s.status = 'ended'; s.result = 'held'; s.saga.past = past(2); }
    if (kind === 'year') { at(5, C.tickOf(C.CHAPTERS[4].to)); s.status = 'ended'; s.result = 'thriving'; s.saga.past = past(5); }
    if (kind === 'last') { at(7, C.tickOf(1484)); s.status = 'ended'; s.result = 'held'; s.saga.past = past(7); }
    if (kind === 'death' || kind === 'ward') {
      at(3, C.tickOf(1390) + 30);
      const boy = kind === 'ward';
      const who = (id, name, born, died, of, traits, school = null) => ({ id, name, sex: 'm', born, died, of, wed: null, traits, school });
      s.family = { ...s.family, next: 9, head: 2, health: 80, ward: boy ? { until: 1398, paid: 600 } : null,
        people: [who(1, 'Nicholas', 1322, 1390, 0, ['careful', 'pious'], 'law'), who(2, 'Thomas', boy ? 1377 : 1360, 0, 1, ['pious'], 'arms'), who(3, 'Nicholas', 1388, 0, 2, [])],
        heads: [{ id: 1, from: 1345, to: 1390, end: 'of a fever' }, { id: 2, from: 1390, to: 0, end: '' }] };
      if (boy) ask('ransom');
    }
    if (kind === 'house') {
      at(6, C.tickOf(1463) + 300);
      s.saga.past = past(5);
      s.saga.lords = [['gloucester', 71], ['stanley', 22], ['crown', 48]].map(([key, favour]) => ({ key, favour, deeds: [{ year: 1461, text: 'You sent eight men to Penrith', by: 9 }, { year: 1462, text: 'You were slow with the tax', by: -4 }, { year: 1462, text: 'He heard that you had written to Lathom', by: -6 }, { year: 1463, text: 'Your men wore his badge at Carlisle', by: 7 }] }));
      s.silver = 2400;
      const who = (id, name, sex, born, died, of, wed, traits = [], school = null) => ({ id, name, sex, born, died, of, wed: wed && { at: C.tickOf(wed[0]), to: wed[1] }, traits, school });
      s.family = { ...s.family, next: 9, head: 4, health: 46, ward: { until: 1464, paid: 960 },
        people: [who(1, 'Nicholas', 'm', 1322, 1385, 0, [1345, 'Constance of Austhwaite']), who(2, 'John', 'm', 1350, 1412, 1, [1379, 'Joan of Kirkby']), who(3, 'Thomas', 'm', 1395, 1452, 2, [1437, 'Anne Hudleston']), who(4, 'William', 'm', 1443, 0, 3, [1462, 'Margaret of Broughton'], ['careful', 'pious'], 'law'), who(5, 'Nicholas', 'm', 1450, 0, 4, null), who(6, 'Elizabeth', 'f', 1455, 0, 3, null), who(7, 'Ralph', 'm', 1447, 0, 3, null)],
        heads: [{ id: 1, from: 1345, to: 1385, end: 'of age' }, { id: 2, from: 1385, to: 1412, end: 'of a fever at Carlisle' }, { id: 3, from: 1412, to: 1452, end: 'crossing the sands' }, { id: 4, from: 1452, to: 0, end: '' }] };
    }
    localStorage.setItem(`bird_save_${s.id}`, JSON.stringify(packState(s)));
    return s.id;
  }, [kind, kind === 'alarm' ? alarm() : null]);
  await page.goto(`${BASE}/game/${id}`);
  await page.locator('[data-testid="dale"]').waitFor({ timeout: 30000 });
  await wait(kind === 'question' || kind === 'house' ? 2600 : 900);
}
/** The save as it stands on this device. */
const readDale = page => page.evaluate(async () => {
  window.dispatchEvent(new Event('pagehide'));
  const { migrateState } = await import('/src/sim/state.ts');
  const s = migrateState(JSON.parse(localStorage.getItem(`bird_save_${location.pathname.split('/game/')[1]}`)));
  return { tick: s.tick, status: s.status, chapter: s.saga.chapter, answers: s.saga.answers, ask: s.saga.ask, policy: s.saga.tale?.policy, done: s.saga.done, school: s.family?.people.filter(p => p.school).map(p => [p.id, p.school]) };
});

// ---------------------------------------------------------------------------------------------
// The walk.

const T = id => `[data-testid="${id}"]`;

async function runOne(browser, run) {
  const label = run.name;
  const ctx = await browser.newContext({ viewport: VIEWPORTS[run.vp], hasTouch: run.vp !== 'desktop', isMobile: run.vp !== 'desktop' });
  await ctx.addInitScript(dark => {
    // An opt-in game: the account's list must name it.
    localStorage.setItem('tm_user', JSON.stringify({ userId: 'local-dev', username: 'local-dev', isAdmin: false, games: ['bird_bastard'] }));
    localStorage.removeItem('tm_token');
    localStorage.setItem('tm_theme', dark ? 'dark' : 'light');
    localStorage.setItem('tm_motion', 'quick');
  }, run.dark);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  let n = 0;
  /** Every screen is read as `npm run check:ui` reads one: the words' contrast, and on a phone how large what is tapped is. */
  const shot = async name => {
    const scope = await page.evaluate(() => { const at = ['[role="dialog"]', '[data-testid="waiting"]', '.bb-build', '[data-testid="side"]'].find(q => document.querySelector(q)); return at ?? null; });
    if (scope) {
      const r = await page.evaluate(audit, { minTarget: 40, targets: run.vp !== 'desktop', scope });
      if (r.contrast.length) await fail(`${name}: contrast: ${r.contrast.slice(0, 2).map(o => JSON.stringify(o)).join(' ')}`);
      if (r.targets.length) await fail(`${name}: small targets: ${r.targets.slice(0, 2).map(o => `${o.text} ${o.hit}`).join(', ')}`);
    }
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `${label}-${String(++n).padStart(2, '0')}-${name}.png`) });
  };
  const fail = async msg => { problems.push(`${label}: ${msg}`); await page.screenshot({ path: path.join(OUT, `${label}-fail-${problems.length}.png`) }).catch(() => {}); };
  /** This has the screen, alone, and is as a page that has the screen should be. */
  const expect = async (id, buttons) => {
    if (!(await page.locator(T(id)).waitFor({ timeout: 8000 }).then(() => true, () => false))) return fail(`${id} never came`);
    await wait(450);
    const g = await page.evaluate(([id, buttons]) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      const box = e => e.getBoundingClientRect();
      const seen = e => e && box(e).bottom <= innerHeight + 1 && box(e).top >= -1 && box(e).left >= -1 && box(e).right <= innerWidth + 1;
      return {
        up: [...document.querySelectorAll('[role="dialog"]')].map(d => d.dataset.testid ?? d.dataset.tourStep), focus: el.contains(document.activeElement), wide: Math.max(document.documentElement.scrollWidth - innerWidth, el.scrollWidth - el.clientWidth),
        out: buttons.filter(b => !seen(document.querySelector(`[data-testid="${b}"]`))),
        small: [...el.querySelectorAll('button, summary')].filter(b => box(b).height && box(b).height < 39.5).map(b => b.textContent.slice(0, 30)),
        when: document.querySelector('[data-testid="when"]').textContent,
      };
    }, [id, buttons]);
    if (g.up.join() !== id) await fail(`${id}: up at once: ${g.up.join(', ')}`);
    if (!g.focus) await fail(`${id}: the keyboard is not in it`);
    if (g.wide > 1) await fail(`${id}: scrolls sideways by ${g.wide}`);
    if (g.out.length) await fail(`${id}: not on the screen: ${g.out.join(', ')}`);
    if (g.small.length) await fail(`${id}: under 40 px: ${g.small.join(', ')}`);
    for (let i = 0; i < 9; i++) await page.keyboard.press('Tab');
    if (!(await page.evaluate(id => document.querySelector(`[data-testid="${id}"]`)?.contains(document.activeElement), id))) await fail(`${id}: Tab leads out of it`);
    await page.evaluate(id => { const d = document.querySelector(`[data-testid="${id}"]`); d.focus({ preventScroll: true }); d.closest('.bb-over').scrollTo(0, 0); }, id);
    await wait(700);
    if ((await page.locator(T('when')).textContent()) !== g.when) await fail(`${id}: the clock moved under it`);
    await shot(id);
  };
  const gone = async id => { await wait(250); if (await page.locator(T(id)).count()) await fail(`${id} is still up`); };
  const narrow = run.vp !== 'desktop';
  /** A close is up: the policy is chosen, the page turned, and what follows read to the first day of the next chapter. */
  const turnPage = async policy => {
    await expect('close', ['turn', 'fold']);
    if (!(await page.locator(T('turn')).isDisabled()) || await page.locator('[data-pick][aria-pressed="true"]').count()) await fail('a policy was chosen beforehand');
    await page.locator(`[data-pick="${policy}"]`).scrollIntoViewIfNeeded();
    await page.click(`[data-pick="${policy}"]`);
    await wait(200);
    await shot('policy');
    const from = await readDale(page);
    // Three presses in one breath.
    await page.evaluate(() => { const b = document.querySelector('[data-testid="turn"]'); b.click(); b.click(); b.click(); });
    await expect('chronicle', ['to-opening']);
    await page.click(T('to-opening'));
    await expect('opening', ['opening-close', 'to-tale']);
    const turned = await readDale(page);
    if (turned.chapter !== from.chapter + 1 || turned.policy !== policy || turned.status !== 'active') await fail(`turned from ${from.chapter} to ${turned.chapter} with ${turned.policy}`);
    await page.click(T('to-tale'));
    await expect('chronicle', ['to-opening']);
    await page.click(T('to-opening'));
    await wait(200);
    await page.click(T('opening-close'));
    await gone('opening');
    await wait(1500);
    if (!(await page.locator('[role="dialog"]').count()) && (await readDale(page)).tick <= turned.tick) await fail('the clock did not go on after the opening');
  };
  /** The seventh closes on the day the eighth begins: nothing is chosen, no years are told, and the page leads straight to its opening. */
  const intoTheEighth = async () => {
    await expect('close', ['turn', 'fold']);
    if (await page.locator('[data-pick]').count()) await fail('a policy is asked for, for no years at all');
    await page.click(T('turn'));
    await expect('opening', ['opening-close']);
    if (await page.locator(T('to-tale')).count()) await fail('there are years between, where there are none');
    const s = await readDale(page);
    if (s.chapter !== 8 || s.status !== 'active') await fail(`the eighth chapter has not begun: ${s.chapter}, ${s.status}`);
    await page.click(T('opening-close'));
    await gone('opening');
  };
  try {
    if (!run.real) await putOver(page);
    await page.goto(`${BASE}/`);

    // 1. The lobby begins the eight chapters, and the first page comes before the guided start.
    await page.getByRole('button', { name: 'Begin the game' }).waitFor({ timeout: 30000 });
    await shot('lobby');
    await page.getByRole('button', { name: 'Begin the game' }).click();
    await page.waitForURL(/\/game\//, { timeout: 15000 });
    await page.locator(T('dale')).waitFor({ timeout: 30000 });
    await wait(1200);
    await expect('opening', ['opening-close']);
    // Its folds, opened both: the old words, and what is recorded.
    const folds = page.locator(`${T('opening')} .bb-note summary`);
    for (let i = 0; i < (await folds.count()); i++) { await folds.nth(i).click(); await wait(150); await shot(`note-${i}`); }
    await page.click(T('opening-close'));
    await gone('opening');
    if (!(await page.locator('[data-tour-step="welcome"]').waitFor({ timeout: 4000 }).then(() => true, () => false))) await fail('the guided start did not follow the opening');
    await page.click(T('tour-skip'));
    await wait(300);

    // 2. The aims are one press away.
    if (!narrow) { if (!(await page.locator(T('aims-open')).isVisible())) await fail('the aims are not in sight'); await page.click(T('aims-open')); } else await page.click(T('when'));
    await expect('opening', ['opening-close']);
    await page.keyboard.press('Escape');
    await gone('opening');
    if (narrow) { await page.click(T('sheet-open')); await wait(500); await shot('sheet'); }

    if (run.real) {
      // The game's own text, answers and years between.
      await putStory(page, '2-ask-terms');
      await expect('question', ['answer', 'fold']);
      const asked = await readDale(page);
      await page.locator('[data-pick]:not([disabled])').first().click();
      await page.click(T('answer'));
      await gone('question');
      if ((await readDale(page)).answers.length !== asked.answers.length + 1) await fail('the answer is not in the save');
      for (const name of ['1-close', '2-close', '5-close']) {
        await putStory(page, name);
        await turnPage('plant');
      }
      for (const name of ['6-mid', '7-mid']) {
        await putStory(page, name);
        await wait(1500);
        await page.click(T('manor-open'));
        await page.click(T('tab-family'));
        await wait(200);
        await shot(`${name}-family`);
        await page.click(T('valley-open'));
        await page.click(T('tab-lords'));
        await wait(200);
        await shot(`${name}-lords`);
        if (name === '7-mid') { await page.click(T('guard-open')); await page.locator(T('indentures')).scrollIntoViewIfNeeded(); await wait(200); await shot('indentures'); }
      }
      await putStory(page, '7-close');
      await intoTheEighth();
      throw null;
    } else {
      // 3. A question. Nothing is chosen for you, and the map can be looked at first.
      await put(page, 'question');
      await expect('question', ['answer', 'fold']);
      if (!(await page.locator(T('answer')).isDisabled()) || await page.locator('[data-pick][aria-pressed="true"]').count()) await fail('an answer was chosen beforehand');
      if (!(await page.locator('[data-pick="pay"]').isDisabled())) await fail('an answer that is refused can be chosen');
      await page.keyboard.press('Escape');
      await gone('question');
      await page.locator(T('waiting')).waitFor({ timeout: 2000 });
      await wait(400);
      await shot('folded');
      const before = await readDale(page);
      await wait(900);
      if ((await readDale(page)).tick !== before.tick) await fail('the clock went on while a question waited');
      await page.click(T('unfold'));
      await page.click('[data-pick="yield"]');
      await wait(200);
      await shot('answered');
      await page.click(T('answer'));
      await gone('question');
      const now = await readDale(page);
      if (now.ask || now.answers.map(a => a.join()).join() !== 'terms,yield') await fail(`the answer is not in the save: ${JSON.stringify(now.answers)}`);

      // 4. The chapter's close.
      await put(page, 'close');
    }
    await turnPage('save');

    // A single year between two chapters has little in it, and is not called years.
    if (await page.evaluate(async () => { const { CHAPTERS: c } = await import('/src/sim/chapters.ts'); return c[5].from - c[4].to === 1; })) {
      await put(page, 'year');
      await page.click('[data-pick="plant"]');
      await page.click(T('turn'));
      await expect('chronicle', ['to-opening']);
      if (!/^The year between/.test(await page.locator('#tale-title').innerText())) await fail('one year is called years');
    }

    // A death is told once, by itself, and before anything that is asked of the new man.
    await put(page, 'death');
    await expect('succession', ['succession-close', 'succession-family']);
    await page.click(T('succession-family'));
    if (!(await page.locator(T('family')).waitFor({ timeout: 3000 }).then(() => true, () => false))) await fail('the page of the death does not lead to the family');
    await page.reload();
    await page.locator(T('dale')).waitFor({ timeout: 30000 });
    await wait(1200);
    if (await page.locator(T('succession')).count()) await fail('a death is told twice');
    await put(page, 'ward');
    await expect('succession', ['succession-close']);
    await page.click(T('succession-close'));
    await expect('question', ['answer']);

    // A save nobody can read is said to be one, in words, and nothing is written over it.
    await page.evaluate(() => localStorage.setItem('bird_save_spoilt', '{"schema":6,"tick":"x","setup":{},"book":{},"buildings":[],"roads":[1]}'));
    await page.goto(`${BASE}/game/spoilt`);
    await page.locator('[role="alert"]').first().waitFor({ timeout: 8000 });
    await shot('spoilt');
    if (!/damaged/.test(await page.locator('body').innerText())) await fail('a damaged save is not said to be one');
    await page.getByRole('button', { name: 'Back to your dales' }).click();

    // 5. The family and the lords, and land that is not open yet.
    await put(page, 'house');
    await page.click(T('manor-open'));
    await page.click(T('tab-family'));
    await wait(400);
    await shot('family');
    await page.locator(T('school-5-law')).scrollIntoViewIfNeeded();
    await wait(150);
    await shot('school');
    await page.click(T('school-5-law'));
    await wait(200);
    if (!(await readDale(page)).school.some(([id, k]) => id === 5 && k === 'law')) await fail('the schooling is not in the save');
    await page.evaluate(() => { const p = document.querySelector('.bb-build'); p.scrollTo(0, p.scrollHeight); });
    await wait(150);
    await shot('heads');
    await page.click(T('valley-open'));
    // The panel is fetched when it is first asked for (components/parts.tsx).
    if (!(await page.locator(T('land-later-list')).waitFor({ timeout: 15000 }).then(() => true, () => false))) await fail('nothing says when the land beside yours opens');
    else { await page.locator(T('land-later-list')).scrollIntoViewIfNeeded(); await wait(150); await shot('land'); }
    const wide = () => page.evaluate(() => { const p = document.querySelector('.bb-build'); return p ? p.scrollWidth - p.clientWidth : 0; });
    if (await wide() > 1) await fail('the valley panel scrolls sideways');
    await page.locator(`${T('land-later-list')} button`).first().click();
    await wait(1200);
    if (!(await page.locator(T('land-later')).count())) await fail('the manor does not say when it opens');
    await shot('manor');
    if (narrow) await page.locator('.bb-handle').click({ force: true }).catch(() => {});
    await page.click(T('valley-open'));
    await page.click(T('tab-lords'));
    await wait(300);
    await shot('lords');
    if (await wide() > 1) await fail('the lords scroll sideways');
    if (await page.locator('[data-testid^="lord-"]').count() !== 4) await fail('there are not four lords');

    // 6. The turn into the eighth chapter.
    await put(page, 'last');
    await intoTheEighth();
    await wait(1200);
    if (await page.locator('[role="dialog"]').count()) await fail('something came up after the last opening');

    // 7. A question with riders at the door waits folded, under the alarm.
    await put(page, 'alarm');
    await page.locator('.bb-war').first().waitFor({ timeout: 15000 });
    await wait(300);
    if (await page.locator(T('alarm-first')).count()) await page.locator(T('alarm-first')).getByRole('button').last().click();
    await page.locator(T('waiting')).waitFor({ timeout: 4000 }).catch(() => fail('the question did not wait under the alarm'));
    if (await page.locator(T('question')).count()) await fail('the question lies over the alarm');
    await wait(1200);
    await shot('alarm');
    await page.click(T('unfold'));
    await expect('question', ['answer', 'fold']);

    // 8. The list of dales knows the chapter.
    await page.goto(`${BASE}/`);
    await page.locator(T('saves')).waitFor();
    if (!/Chapter 1, The Heiress, in 1345/.test(await page.locator(T('saves')).innerText())) await fail('the list does not say which chapter');
  } catch (e) {
    if (e) await fail(`crashed: ${e.message.split('\n').slice(0, 2).join(' ')}`);
  }
  if (errors.length) problems.push(`${label}: page errors: ${[...new Set(errors)].slice(0, 3).join(' | ')}`);
  console.log(`${problems.some(p => p.startsWith(`${label}:`)) ? 'FAIL' : 'ok  '} ${label}`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const left = RUNS.slice();
  await Promise.all([0, 1].map(async () => { for (let r; (r = left.shift());) await runOne(browser, r); }));
  await browser.close();
  console.log(`\nPROBLEMS (${problems.length})`);
  for (const p of problems) console.log('  - ' + p);
  process.exit(problems.length ? 1 : 0);
})();
