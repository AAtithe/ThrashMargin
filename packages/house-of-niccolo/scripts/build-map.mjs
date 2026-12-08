#!/usr/bin/env node
/**
 * Builds the game's base map from the repo's Ptolemaic map (map/niccolo-map):
 *
 *   node packages/house-of-niccolo/scripts/build-map.mjs
 *
 * Writes public/world.svg (coast, seas, rivers, mountains, region and sea labels, frame; no cities,
 * routes, cartouche or legend, which the game draws itself) and src/content/positions.json (each
 * city's pixel position on that sheet). Run it again after moving a city in cities.json. The
 * outputs are committed, so neither the build nor the tests depend on this script.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderMap } from '../../../map/niccolo-map/src/renderMap.js';
import { createProjector } from '../../../map/niccolo-map/src/projection.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const MAP = path.resolve(PKG, '../../map/niccolo-map/data');
const json = p => JSON.parse(readFileSync(p, 'utf8'));

const WIDTH = 1600;
const geography = json(path.join(MAP, 'geography.json'));
const gazetteer = json(path.join(MAP, 'gazetteer.json'));
const routes = json(path.join(MAP, 'routes.json'));
const { cities } = json(path.join(PKG, 'src/content/cities.json'));

const { svg, width, height } = renderMap({
  gazetteer,
  geography,
  routes,
  options: {
    width: WIDTH,
    layers: { routes: false, cities: false, labels: false, cartouche: false, legend: false, compass: true },
  },
});
// The web-font @import would be refused by the portal's CSP; the stack falls back to Georgia.
const clean = svg.replace(/@import url\([^)]*\);?/, '');
writeFileSync(path.join(PKG, 'public/world.svg'), clean);

const P = createProjector({ width: WIDTH, domain: geography.domain, convergence: 0.55, latStretch: 1.15 });
const positions = {};
for (const c of cities) {
  const [x, y] = P.project(c.lon, c.lat);
  positions[c.id] = [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}
writeFileSync(
  path.join(PKG, 'src/content/positions.json'),
  JSON.stringify({ width: Math.round(width), height: Math.round(height), positions }, null, 1) + '\n',
);
console.log(`world.svg ${Math.round(width)}x${Math.round(height)}, ${cities.length} positions`);
