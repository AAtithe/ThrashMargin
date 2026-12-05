/**
 * The vehicle gallery: every ground vehicle, drawn by the real art code (src/game/art.ts), in every
 * side's colours, at several facings, firing and damaged, plus a close-up; and every structure and
 * neutral site the same way. For judging the unit and structure art.
 *
 *   node scripts/vehicle-gallery.cjs                       writes .shots/vehicles.png
 *   node scripts/vehicle-gallery.cjs --out x.png --kinds tank,buggy --dpr 2
 *   node scripts/vehicle-gallery.cjs --set air|ships|infantry --out x.png   aircraft (with ground shadow), ships (on water), infantry
 *   node scripts/vehicle-gallery.cjs --buildings --out b.png                every structure, written as b-1.png, b-2.png ...
 *   node scripts/vehicle-gallery.cjs --buildings --kinds hq,site:town      chosen structures (and site:<kind> for neutral sites)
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
const BUILDINGS = args.includes('--buildings');
const ZOOM = arg('zoom', '1');
const SET = arg('set', '');
/** Every structure, then the neutral sites, in pages small enough to read. */
const ALL_BUILDINGS = [
  'hq', 'factory', 'strikecommand', 'shipyard', 'protoworks', 'battlecommand', 'reactor', 'farm', 'refinery',
  'foundry', 'munitions', 'power', 'barracks', 'uplink', 'techcentre', 'repairbay', 'helipad', 'researchlab',
  'fieldyard', 'fortress', 'academy', 'fuelwell', 'depot', 'quarters', 'bunker', 'intelcentre', 'decoy',
  'trainingcentre', 'armourworks', 'turret', 'rocketturret', 'flakcannon', 'pointdefence', 'watchtower', 'supplycache', 'wall',
  'site:derrick', 'site:hospital', 'site:relay', 'site:town',
];

(async () => {
  const built = await esbuild.build({ entryPoints: [path.join(__dirname, 'vehicle-gallery', 'entry.ts')], bundle: true, write: false, format: 'iife', target: 'es2020' });
  const js = built.outputFiles[0].text;
  const browser = await chromium.launch();
  const problems = [];
  const render = async (kinds, out) => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    page.on('pageerror', e => { if (!String(e).includes('__tableau_done')) problems.push(String(e)); });
    page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
    const q = new URLSearchParams({ dpr: DPR, ...(kinds ? { kinds } : {}), ...(TABLEAU ? { tableau: '1', zoom: ZOOM } : {}), ...(BUILDINGS ? { buildings: '1' } : {}), ...(SET ? { set: SET } : {}) }).toString();
    await page.setContent('<html><body style="margin:0;background:#111"></body></html>');
    await page.addScriptTag({ content: js.replace('location.search', JSON.stringify('?' + q)) });
    await page.waitForFunction(() => window.__done, null, { timeout: 30000 });
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await page.locator('canvas').screenshot({ path: out });
    await page.close();
    console.log(`gallery: ${out}`);
  };
  if (BUILDINGS && !KINDS) {
    for (let i = 0, n = 1; i < ALL_BUILDINGS.length; i += 8, n++) await render(ALL_BUILDINGS.slice(i, i + 8).join(','), OUT.replace(/\.png$/, `-${n}.png`));
  } else await render(KINDS, OUT);
  await browser.close();
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
