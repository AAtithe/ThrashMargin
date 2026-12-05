/**
 * The vehicle gallery: every ground vehicle, drawn by the real art code (src/game/art.ts), in every
 * side's colours, at several facings, firing and damaged, plus a close-up. For judging vehicle art.
 *
 *   node scripts/vehicle-gallery.cjs                       writes .shots/vehicles.png
 *   node scripts/vehicle-gallery.cjs --out x.png --kinds tank,buggy --dpr 2
 *   node scripts/vehicle-gallery.cjs --tableau --zoom 1.5   two armies beside their structures, at play scale
 *
 * Bundles scripts/vehicle-gallery/entry.ts with esbuild and opens it in Playwright's Chromium.
 * Fails on any page error or exception thrown by a draw function.
 */
const { chromium } = require('playwright');
const esbuild = require('esbuild');
const path = require('path');
const fs = require('fs');

const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(arg('out', path.join(ROOT, '.shots', 'vehicles.png')));
const KINDS = arg('kinds', '');
const DPR = arg('dpr', '2');
const TABLEAU = args.includes('--tableau');
const ZOOM = arg('zoom', '1');

(async () => {
  const built = await esbuild.build({ entryPoints: [path.join(__dirname, 'vehicle-gallery', 'entry.ts')], bundle: true, write: false, format: 'iife', target: 'es2020' });
  const js = built.outputFiles[0].text;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const problems = [];
  page.on('pageerror', e => { if (!String(e).includes('__tableau_done')) problems.push(String(e)); });
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  const q = new URLSearchParams({ dpr: DPR, ...(KINDS ? { kinds: KINDS } : {}), ...(TABLEAU ? { tableau: '1', zoom: ZOOM } : {}) }).toString();
  await page.goto(`data:text/html,<html><body style="margin:0;background:%23111"></body></html>`);
  await page.evaluate(q => history.replaceState(null, '', '?' + q), q).catch(() => {});
  await page.addScriptTag({ content: `window.history.replaceState&&0;` + js.replace('location.search', JSON.stringify('?' + q)) });
  await page.waitForFunction(() => window.__done, null, { timeout: 30000 });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await page.locator('canvas').screenshot({ path: OUT });
  await browser.close();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  console.log(`vehicle gallery: ${OUT}`);
})().catch(e => { console.error(e); process.exit(1); });
