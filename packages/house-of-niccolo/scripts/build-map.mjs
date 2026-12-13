#!/usr/bin/env node
/**
 * Paints the game's countryside: a warm, top-down map of the world from Edinburgh and Danzig to
 * Timbuktu and Tabriz, drawn here from scratch as SVG.
 *
 *   node packages/house-of-niccolo/scripts/build-map.mjs
 *
 * Writes public/terrain.svg (sea, shallows, beaches, meadows, deserts, heath, forests, hills,
 * snow-capped mountains, rivers, lakes, fields and farmsteads, sea names, painted by day) and
 * src/content/map-lanes.json (the drawn path of every route, the side each port faces the water,
 * which way from each city the land lies, and the day-to-dusk colour table). MapView draws cities, roads and units over the terrain.
 * The outputs are committed, so neither the build nor the tests depend on this script.
 *
 * How the land is made. The coastlines, mountain chains and rivers below are hand-authored in real
 * longitude and latitude at about a degree's resolution. The game's cities sit where Ptolemy put
 * them (positions.json, a 1600 x 1271 sheet), so the real geography is bent onto Ptolemy's by a
 * thin-plate spline through the 39 cities: every coast passes its ports and every inland city stays
 * on land. Everything after that (biomes, forests, waves, fields) is grown on that sheet by seeded
 * noise; there is no Math.random, so the same input paints the same map byte for byte.
 *
 * The build fails if a port is more than a few pixels from the water, if an inland city is not on
 * land, or if a route cannot be drawn over its own medium.
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const json = p => JSON.parse(readFileSync(p, 'utf8'));

const positionsJson = json(path.join(PKG, 'src/content/positions.json'));
const W = positionsJson.width;
const H = positionsJson.height;
const POS = positionsJson.positions;
const { cities } = json(path.join(PKG, 'src/content/cities.json'));
const { routes } = json(path.join(PKG, 'src/content/routes.json'));
const DEBUG = process.argv.includes('--debug');
const T0 = Date.now();
const lap = what => { if (DEBUG) console.log(`${what}: ${Date.now() - T0} ms`); };

// ---------------------------------------------------------------------------------------------
// Seeded randomness and noise
// ---------------------------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, y, seed) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1]. */
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal noise in about [0, 1]. */
function fbm(x, y, seed, octaves = 4) {
  let s = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    s += amp * vnoise(x * f, y * f, seed + i * 101);
    norm += amp;
    amp *= 0.5;
    f *= 2.03;
  }
  return s / norm;
}

// ---------------------------------------------------------------------------------------------
// Real geography, hand-authored in degrees (longitude east, latitude north)
// ---------------------------------------------------------------------------------------------

const ring = s => s.trim().split(/\s+/).map(p => p.split(',').map(Number));
/** Islands too small to see at this scale, scaled up about a point (their centre, or their port). */
const grow = (r, k, about) => {
  const c = about ?? [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
  return r.map(([x, y]) => [c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k]);
};

/** Where each city really is; the spline maps these onto Ptolemy's sheet. */
const REAL = {
  bruges: [3.22, 51.25], ghent: [3.72, 51.05], antwerp: [4.4, 51.22], calais: [1.86, 50.95],
  london: [-0.13, 51.51], cologne: [6.96, 50.94], paris: [2.35, 48.86], dijon: [5.04, 47.32],
  nancy: [6.18, 48.69], lyon: [4.84, 45.76], geneva: [6.14, 46.2], milan: [9.19, 45.46],
  venice: [12.33, 45.44], genoa: [8.93, 44.41], florence: [11.26, 43.77], rome: [12.5, 41.9],
  tolfa: [11.94, 42.15], naples: [14.27, 40.85], barcelona: [2.17, 41.39], ragusa: [18.09, 42.65],
  constantinople: [28.97, 41.01], phocaea: [26.75, 38.67], rhodes: [28.22, 36.44],
  trebizond: [39.72, 41.0], caffa: [35.38, 45.03], tabriz: [46.29, 38.08], famagusta: [33.94, 35.12],
  kouklia: [32.57, 34.71], alexandria: [29.92, 31.2], cairo: [31.24, 30.04], tunis: [10.18, 36.81],
  seville: [-5.98, 37.39], lisbon: [-9.14, 38.72], madeira: [-16.92, 32.65], gambia: [-16.58, 13.45],
  timbuktu: [-3.0, 16.77], edinburgh: [-3.17, 55.97], thule: [-21.9, 64.15], danzig: [18.65, 54.35],
};

/** Land. Pieces may overlap: they are drawn as one union. */
const LAND = {
  eurasia: ring(`
    -4.75,48.35 -4.0,48.7 -3.0,48.8 -2.0,48.6 -1.6,48.75 -1.55,49.65 -1.25,49.65 -1.0,49.4 -0.2,49.3
    0.1,49.45 0.6,49.85 1.4,50.1 1.6,50.5 1.6,50.85 1.85,50.97 2.4,51.05 2.9,51.2 3.3,51.34 3.6,51.4
    4.0,51.38 4.3,51.28 4.42,51.2 4.25,51.42 3.9,51.55 3.6,51.62 4.0,51.95 4.3,52.15 4.6,52.5 4.75,52.95
    5.2,53.3 5.6,53.4 6.5,53.45 7.2,53.6 8.0,53.6 8.3,53.5 8.6,53.85 8.9,53.9 8.8,54.3 8.6,54.9 8.6,55.5
    8.1,55.6 8.1,56.6 8.4,57.1 9.5,57.2 10.6,57.75 10.45,57.4 10.5,56.9 10.3,56.6 10.95,56.45 10.2,56.0
    10.0,55.6 9.8,55.3 9.75,54.85 10.0,54.5 10.9,54.35 11.1,54.0 11.9,54.15 12.5,54.45 13.4,54.25 13.8,54.15
    14.3,53.95 15.5,54.15 16.4,54.5 17.3,54.75 18.3,54.83 18.5,54.6 18.65,54.4 19.2,54.35 19.9,54.5
    20.5,54.9 21.1,55.4 21.1,55.9 21.0,56.6 21.5,57.3 22.3,57.75 22.6,57.4 23.2,57.1 24.0,57.0 24.4,57.3
    24.3,57.9 23.6,58.3 23.4,58.9 24.0,59.3 24.8,59.45 26.0,59.6 27.5,59.45 28.0,59.6 29.5,59.95 30.3,59.95
    31.5,60.6 33.0,61.5 35.0,64.0 37.0,66.5 40.0,70.0 50.0,85.0 130.0,85.0 130.0,20.0 77.0,8.0 75.0,12.0
    73.8,15.5 72.85,19.0 72.6,21.2 70.3,21.0 69.0,22.4 68.4,23.6 67.0,24.8 64.0,25.3 61.6,25.2 58.8,25.55
    57.3,25.9 56.9,27.1 56.3,27.2 54.6,26.6 53.0,27.0 51.4,27.9 50.6,29.2 50.1,30.0 49.0,30.3 48.6,30.0
    47.9,29.5 48.4,28.4 49.4,27.1 50.1,26.4 50.5,25.6 50.8,24.8 51.25,26.1 51.6,25.3 51.6,24.4 52.5,24.2
    54.0,24.1 55.3,25.25 56.1,26.0 56.35,26.35 56.4,24.9 57.4,23.9 58.6,23.6 59.8,22.5 59.3,21.4 58.5,20.4
    57.8,19.0 56.6,18.3 55.3,17.4 54.0,16.95 52.3,16.2 51.2,15.2 49.0,14.3 47.0,13.3 45.0,12.8 43.5,12.65
    43.2,13.3 42.8,14.8 42.6,16.4 41.6,17.8 40.6,19.2 39.2,21.4 38.7,22.6 37.6,24.3 36.6,25.8 35.7,27.2
    34.8,28.1 34.95,29.5 34.6,28.8 34.3,27.75 33.6,28.4 32.6,29.9 32.35,30.6 32.3,31.25 32.8,31.1 33.5,31.15
    34.25,31.35 34.7,32.0 34.9,32.6 35.05,33.0 35.2,33.3 35.45,33.85 35.8,34.45 35.9,35.0 35.8,35.6 35.9,36.2
    36.15,36.6 35.8,36.75 35.3,36.6 34.7,36.8 34.1,36.3 33.6,36.15 32.8,36.05 32.3,36.4 31.5,36.75 30.7,36.85
    30.5,36.4 30.1,36.25 29.6,36.2 29.1,36.65 28.4,36.8 28.0,36.6 27.4,36.85 27.4,37.1 27.2,37.4 27.25,37.95
    26.6,38.15 26.3,38.3 26.4,38.65 26.75,38.67 26.9,39.0 26.6,39.4 26.1,39.45 26.15,40.0 26.4,40.2 26.7,40.4
    27.3,40.4 28.0,40.38 29.0,40.4 29.4,40.75 29.12,40.98 29.15,41.2 29.9,41.15 31.0,41.1 31.8,41.45
    32.6,41.85 33.5,42.0 34.5,41.95 35.15,42.05 35.6,41.65 36.3,41.3 36.6,41.4 37.5,41.05 38.4,40.95
    39.72,41.0 40.6,41.05 41.5,41.5 41.6,42.2 41.1,42.85 40.0,43.4 39.0,44.0 38.0,44.6 37.4,44.95 36.8,45.15
    36.55,45.35 36.0,45.05 35.38,45.03 35.1,44.8 34.4,44.5 33.7,44.4 33.5,44.6 33.55,45.1 32.6,45.35
    32.6,45.5 33.6,45.9 33.0,46.05 32.0,46.45 31.5,46.6 30.7,46.45 30.2,45.85 29.7,45.4 29.6,44.85 28.8,44.6
    28.6,43.8 28.0,43.25 27.9,42.7 27.5,42.45 28.0,42.0 28.3,41.6 29.03,41.25 28.97,41.01 28.6,40.97 28.0,41.0
    27.5,40.95 27.0,40.65 26.7,40.45 26.2,40.05 26.6,40.6 26.0,40.75 25.4,40.85 24.6,40.95 24.0,40.75
    23.7,40.7 23.9,40.15 23.6,40.0 23.0,40.2 22.95,40.6 22.6,40.4 22.6,40.0 22.9,39.6 23.2,39.2 22.8,39.0
    22.9,38.8 23.6,38.4 24.05,38.15 24.0,37.65 23.5,38.0 23.15,37.5 22.75,37.6 23.0,36.45 22.5,36.4
    22.35,36.75 21.95,36.8 21.7,36.85 21.6,37.4 21.15,37.85 21.35,38.2 21.1,38.35 20.75,38.95 20.2,39.4
    20.0,39.7 19.4,40.3 19.45,40.8 19.45,41.3 19.6,41.8 19.2,42.1 18.9,42.3 18.5,42.45 18.09,42.65 17.6,42.9
    17.0,43.3 16.4,43.5 15.9,43.7 15.2,44.2 14.9,44.6 14.5,45.25 14.2,45.05 13.9,44.8 13.6,45.1 13.75,45.65
    13.2,45.75 12.6,45.55 12.33,45.42 12.2,45.2 12.5,44.95 12.25,44.6 12.35,44.2 12.7,43.95 13.5,43.6
    13.85,43.0 14.2,42.45 14.75,42.1 15.2,41.95 16.1,41.9 15.95,41.55 16.6,41.2 17.2,40.95 17.9,40.65
    18.5,40.15 18.35,39.8 17.95,40.05 17.2,40.45 16.6,40.1 16.5,39.6 17.1,39.4 17.15,38.95 16.5,38.75
    16.1,38.0 15.65,37.95 15.65,38.3 15.95,38.75 16.2,39.0 15.8,39.7 15.6,40.05 15.0,40.25 14.9,40.6
    14.45,40.65 14.27,40.83 14.0,40.9 13.6,41.25 13.0,41.25 12.6,41.4 12.15,41.68 11.75,42.0 11.4,42.4
    11.1,42.45 10.55,42.95 10.45,43.4 10.3,43.55 10.1,43.95 9.8,44.1 9.4,44.3 8.93,44.42 8.4,44.2 8.0,43.85
    7.5,43.75 7.0,43.55 6.6,43.15 6.0,43.05 5.4,43.25 4.8,43.35 4.3,43.5 3.6,43.35 3.05,43.0 3.05,42.5
    3.2,42.3 3.15,41.9 2.75,41.65 2.17,41.38 1.5,41.15 0.95,41.0 0.75,40.7 0.4,40.3 -0.2,39.65 -0.3,39.3
    0.05,38.85 0.25,38.75 -0.5,38.35 -0.75,37.9 -0.8,37.6 -1.6,37.4 -1.95,36.9 -2.6,36.75 -3.5,36.72
    -4.4,36.72 -4.9,36.5 -5.35,36.15 -5.6,36.0 -6.0,36.3 -6.3,36.55 -6.35,36.8 -6.15,37.05 -5.98,37.39
    -6.25,37.1 -6.5,36.95 -6.7,37.1 -7.4,37.2 -7.9,37.0 -8.6,37.1 -8.95,37.0 -8.8,37.9 -8.8,38.45 -9.2,38.45
    -9.14,38.68 -9.5,38.75 -9.4,39.35 -9.0,39.9 -8.85,40.6 -8.75,41.3 -8.85,41.9 -8.9,42.5 -9.25,42.9
    -8.95,43.25 -8.3,43.4 -7.7,43.75 -7.0,43.55 -5.8,43.6 -4.5,43.4 -3.8,43.45 -3.0,43.35 -1.8,43.35
    -1.5,43.55 -1.3,44.3 -1.25,44.7 -1.15,45.55 -1.1,46.0 -1.4,46.25 -1.8,46.5 -2.2,47.1 -2.6,47.3 -3.0,47.55
    -4.2,47.8 -4.4,47.95 -4.7,48.0`),
  africa: ring(`
    -5.9,35.8 -5.3,35.9 -4.4,35.2 -3.0,35.25 -2.2,35.1 -1.2,35.4 -0.6,35.75 0.1,35.9 1.2,36.5 2.5,36.6
    3.05,36.8 3.9,36.9 5.1,36.75 6.3,37.05 7.7,36.95 8.6,36.95 9.8,37.3 10.25,37.15 10.18,36.85 10.55,36.8
    11.05,37.05 10.9,36.6 10.5,36.3 10.6,35.9 11.05,35.6 10.8,35.0 10.3,34.5 10.0,34.1 10.4,33.7 11.1,33.3
    11.6,33.15 12.5,32.85 13.2,32.9 14.2,32.7 15.2,32.35 15.5,31.6 16.5,31.2 18.0,30.75 19.0,30.3 19.9,30.9
    20.05,31.5 20.1,32.2 20.6,32.6 21.5,32.9 22.6,32.8 23.2,32.5 24.0,32.05 25.0,31.75 26.0,31.55 27.2,31.35
    28.4,30.95 29.4,30.95 29.92,31.2 30.3,31.45 30.8,31.5 31.3,31.6 31.85,31.5 32.3,31.25 32.55,30.0
    32.4,29.6 32.8,28.9 33.5,27.8 34.0,26.6 34.6,25.7 35.4,24.2 35.6,23.2 36.5,22.2 37.2,21.0 37.25,19.6
    38.0,18.4 38.6,17.6 39.2,16.0 39.7,15.4 40.5,14.9 41.6,13.5 42.6,12.6 43.3,11.95 43.2,11.5 44.0,10.45
    45.0,10.45 46.5,10.75 48.0,11.15 49.5,11.3 50.8,11.9 51.3,11.6 51.0,10.4 50.8,9.0 52.0,5.0
    56.0,0.0 62.0,-10.0 70.0,-30.0 70.0,-60.0 12.0,-60.0 9.5,-4.0 9.5,2.0 9.6,3.8 8.5,4.5 6.5,4.3 5.0,5.6 3.4,6.4
    1.2,6.1 0.0,5.6 -2.0,4.75 -4.0,5.2 -7.5,4.4 -9.5,5.5 -11.5,6.9 -13.2,8.4 -13.7,9.5 -14.6,10.6 -15.5,11.5
    -16.2,12.2 -16.75,12.6 -16.8,13.15 -16.58,13.45 -16.75,13.9 -17.15,14.6 -17.5,14.75 -17.1,14.9
    -16.7,15.5 -16.5,16.05 -16.3,17.0 -16.05,18.0 -16.3,19.3 -16.5,19.9 -17.05,20.8 -16.7,21.6 -16.0,23.6
    -15.0,24.8 -14.5,26.1 -13.8,26.9 -13.2,27.6 -12.9,27.95 -11.6,28.3 -10.6,28.9 -9.9,29.6 -9.65,30.15
    -9.85,30.65 -9.8,31.35 -9.6,32.0 -9.25,32.55 -8.6,33.25 -7.6,33.6 -6.85,34.05 -6.5,34.4 -6.1,35.2`),
  britain: ring(`
    -5.7,50.05 -5.05,50.0 -4.2,50.35 -3.5,50.6 -3.0,50.7 -2.0,50.6 -1.3,50.75 -0.8,50.75 0.0,50.78 0.6,50.85
    1.0,50.95 1.4,51.15 1.45,51.38 0.9,51.34 0.5,51.4 0.15,51.45 -0.13,51.5 0.1,51.57 0.45,51.61
    0.85,51.63 1.0,51.75 1.25,51.95 1.6,52.1 1.75,52.5 1.7,52.75 1.3,52.95 0.5,52.95 0.1,52.9 0.35,53.15
    0.2,53.45 0.1,53.6 -0.1,54.0 -0.25,54.25 -0.6,54.5 -1.15,54.65 -1.3,54.85 -1.45,55.1 -1.6,55.6 -2.0,55.8
    -2.5,56.0 -3.17,55.98 -3.6,56.05 -3.05,56.15 -2.65,56.25 -2.8,56.45 -2.5,56.6 -2.2,56.95 -2.05,57.2
    -1.8,57.5 -2.2,57.68 -3.0,57.7 -3.8,57.6 -4.2,57.5 -3.95,57.8 -3.6,58.0 -3.1,58.35 -3.05,58.65 -3.6,58.65
    -4.4,58.55 -5.0,58.6 -5.2,58.3 -5.35,57.9 -5.7,57.5 -5.8,56.95 -6.0,56.7 -5.7,56.3 -5.55,55.9 -5.75,55.3
    -5.2,55.4 -4.9,55.75 -4.6,55.45 -4.9,55.0 -5.15,54.85 -4.4,54.75 -3.6,54.9 -3.3,54.6 -3.6,54.4
    -3.15,54.05 -2.95,53.75 -3.05,53.4 -3.5,53.3 -4.2,53.3 -4.6,53.4 -4.7,53.15 -4.25,52.85 -4.1,52.4
    -4.45,52.1 -5.3,51.9 -5.15,51.65 -4.65,51.65 -4.2,51.55 -3.6,51.42 -3.15,51.45 -2.65,51.6 -3.0,51.25
    -3.6,51.2 -4.2,51.2 -4.5,51.0 -4.75,50.7 -5.05,50.45 -5.45,50.2`),
  ireland: ring(`
    -6.3,52.2 -6.1,53.0 -6.2,53.4 -6.0,54.0 -5.5,54.5 -5.9,55.2 -7.2,55.3 -8.3,55.1 -8.6,54.3 -9.9,54.2
    -10.0,53.5 -9.1,53.2 -9.9,52.6 -10.4,52.0 -9.6,51.6 -8.5,51.6 -7.0,52.1`),
  iceland: ring(`
    -22.0,63.9 -22.7,64.0 -21.9,64.2 -22.4,65.0 -24.3,65.5 -23.0,66.2 -21.0,66.0 -18.0,66.2 -16.0,66.5
    -14.5,65.8 -13.6,65.0 -14.5,64.4 -15.8,64.2 -18.0,63.5 -20.0,63.5 -21.5,63.8`),
  scandinavia: ring(`
    30.2,60.1 29.0,60.2 27.5,60.5 26.0,60.4 25.0,60.2 23.5,59.95 22.9,59.85 22.2,60.0 21.5,60.6 21.4,61.4
    21.5,62.3 21.3,63.1 22.3,63.7 23.3,64.0 24.5,64.8 25.4,65.0 25.3,65.6 24.2,65.8 23.0,65.8 22.0,65.5
    21.4,64.8 21.1,64.5 20.2,63.8 19.3,63.45 18.4,62.8 17.6,62.4 17.4,61.6 17.2,61.0 17.3,60.6 18.4,60.3
    18.9,59.85 18.5,59.4 18.1,59.3 17.6,58.9 16.9,58.6 16.6,57.9 16.6,57.3 16.4,56.6 15.9,56.15 15.0,56.15
    14.4,55.95 14.2,55.4 13.4,55.35 12.9,55.4 12.95,55.65 12.6,56.0 12.7,56.25 12.5,56.5 12.0,57.1 11.8,57.7
    11.3,58.3 11.2,58.9 10.75,59.25 10.6,59.9 10.3,59.6 10.0,59.0 9.5,58.85 8.6,58.4 8.0,58.1 7.1,58.0
    6.6,58.1 5.7,58.6 5.6,59.0 5.4,59.6 5.0,60.3 5.0,61.0 5.0,61.6 5.2,62.2 6.2,62.6 7.2,62.95 8.0,63.4
    9.2,63.6 10.0,64.0 10.6,64.4 11.3,64.9 12.2,65.4 12.6,66.0 13.5,66.8 14.6,67.6 15.0,68.1 16.0,68.5
    17.0,68.95 18.0,69.6 19.5,69.9 21.0,70.1 22.5,70.4 24.0,70.9 25.8,71.1 27.5,71.0 29.0,70.6 31.0,70.3
    31.5,69.8 33.0,69.3 36.0,69.0 40.0,67.5 40.0,62.0 32.0,61.0`),
  zealand: ring(`12.6,56.05 12.65,55.7 12.3,55.3 12.2,55.0 11.2,55.2 10.9,55.7 11.7,56.0 12.3,56.12`),
  funen: ring(`10.0,55.55 10.7,55.55 10.75,55.1 10.2,55.0 9.7,55.3`),
  gotland: ring(`18.1,57.3 18.7,57.9 19.0,57.8 18.8,57.2 18.3,56.95`),
  sicily: ring(`12.4,37.8 13.3,38.2 14.5,38.05 15.6,38.25 15.1,37.5 15.3,37.0 15.1,36.65 14.3,36.9 12.9,37.55`),
  sardinia: ring(`8.2,40.9 9.2,41.25 9.8,40.9 9.7,40.1 9.6,39.2 9.0,39.15 8.4,38.9 8.4,39.9 8.4,40.6`),
  corsica: ring(`9.4,43.0 9.55,42.6 9.4,41.6 9.1,41.4 8.6,41.75 8.6,42.4 8.7,42.6 9.3,42.7`),
  crete: ring(`23.5,35.3 24.2,35.55 25.1,35.35 26.3,35.25 26.2,35.0 24.8,34.95 23.6,35.2`),
  cyprus: ring(`32.15,35.05 32.9,35.5 33.9,35.42 34.6,35.75 34.05,35.22 33.94,35.12 33.6,34.8 33.0,34.48 32.4,34.5`),
  rhodes: ring(`28.23,36.46 28.1,36.1 27.75,35.9 27.7,36.15 28.0,36.4`),
  majorca: ring(`2.4,39.55 3.2,39.95 3.45,39.7 3.1,39.3 2.6,39.45`),
  minorca: ring(`3.8,40.05 4.3,39.95 4.25,39.82 3.85,39.92`),
  lesbos: ring(`25.85,39.3 26.4,39.4 26.6,39.05 26.1,39.05`),
  chios: ring(`25.9,38.55 26.15,38.6 26.1,38.2 25.95,38.3`),
  euboea: ring(`23.3,39.0 24.1,38.6 24.6,38.0 24.3,38.1 23.6,38.5 22.9,38.9`),
  malta: ring(`14.2,36.05 14.55,35.85 14.4,35.8 14.2,35.95`),
  madeira: grow(ring(`-17.27,32.8 -16.65,32.78 -16.6,32.66 -16.92,32.63 -17.25,32.7`), 2.2, [-16.92, 32.65]),
  tenerife: grow(ring(`-16.9,28.35 -16.15,28.6 -16.45,28.05 -16.75,28.1`), 1.7),
  grancanaria: grow(ring(`-15.8,28.15 -15.4,28.15 -15.4,27.8 -15.7,27.8`), 1.7),
  fuerteventura: grow(ring(`-14.0,28.75 -13.85,28.5 -14.2,28.05 -14.5,28.1`), 1.7),
  lanzarote: grow(ring(`-13.85,29.2 -13.45,29.15 -13.5,28.9 -13.85,28.9`), 1.7),
  lapalma: grow(ring(`-17.95,28.85 -17.75,28.8 -17.85,28.45`), 1.7),
  santiago: grow(ring(`-23.75,15.3 -23.5,15.15 -23.55,14.9 -23.75,15.0`), 1.7),
  santoantao: grow(ring(`-25.35,17.1 -25.0,17.15 -25.0,16.95 -25.3,16.95`), 1.7),
  saonicolau: grow(ring(`-24.4,16.65 -24.0,16.6 -24.1,16.5 -24.4,16.55`), 1.7),
};

/** Water inside the land: inland seas and lakes. */
const WATER = {
  caspian: ring(`
    49.0,46.8 51.5,46.9 53.0,46.5 53.1,45.3 51.3,44.6 51.3,43.5 52.5,42.0 53.0,41.0 53.0,39.5 54.0,38.5
    53.9,37.3 51.0,36.8 49.5,37.5 48.9,38.4 49.2,39.5 49.9,40.4 49.0,41.5 47.5,43.0 47.0,44.5 47.5,45.6 48.2,46.2`),
  azov: ring(`35.0,45.7 35.5,45.4 36.6,45.45 38.1,46.0 39.2,47.2 38.4,47.1 37.5,46.9 36.8,46.7 35.8,46.5 35.0,46.1`),
  ladoga: ring(`30.5,60.2 31.0,61.0 32.0,61.6 33.0,61.2 32.6,60.5 31.5,60.0`),
  onega: ring(`34.5,61.0 35.5,61.5 36.0,62.5 35.2,62.8 34.5,62.0`),
  vanern: ring(`12.5,58.8 13.4,59.4 14.0,59.1 13.5,58.6 12.8,58.4`),
  vattern: ring(`14.3,58.75 14.8,58.6 14.6,57.8 14.2,58.0`),
  geneva: ring(`6.15,46.22 6.5,46.45 6.9,46.4 6.6,46.33 6.25,46.25`),
  constance: ring(`9.0,47.8 9.6,47.6 9.4,47.5 9.0,47.65`),
  garda: ring(`10.6,45.85 10.75,45.8 10.75,45.45 10.5,45.5`),
  van: ring(`42.4,38.8 43.3,39.0 43.6,38.5 42.9,38.3`),
  urmia: ring(`45.2,38.2 45.7,38.0 45.9,37.4 45.4,37.2 45.1,37.6`),
  sevan: ring(`45.0,40.6 45.5,40.45 45.3,40.2`),
  chad: ring(`13.4,13.9 14.6,13.6 14.8,12.8 13.9,12.9 13.2,13.4`),
};

/** Mountain chains: [kind, points]. 'snow' are high alps, 'rock' bare ranges, 'hill' uplands, 'dune' desert massifs. */
const RANGES = [
  ['snow', '5.8,44.2 6.6,45.0 6.9,45.8 7.8,46.0 8.6,46.5 9.8,46.4 10.5,46.6 11.5,46.9 12.5,47.0 13.5,47.1 14.5,47.3 15.5,47.5'],
  ['snow', '-1.6,43.1 -0.5,42.8 0.6,42.65 1.5,42.55 2.6,42.45'],
  ['rock', '8.6,44.5 9.6,44.35 10.6,44.15 11.5,43.8 12.5,43.4 13.3,42.7 14.0,42.0 14.8,41.4 15.5,40.8 16.0,40.0 16.2,39.3'],
  ['rock', '14.5,45.5 15.5,44.8 16.5,44.0 17.5,43.4 18.5,42.9 19.5,42.4 20.3,41.8'],
  ['rock', '20.8,41.0 21.2,40.0 21.6,39.2 22.0,38.6'],
  ['rock', '22.5,43.3 23.5,43.0 24.5,42.8 25.5,42.75 26.5,42.7'],
  ['hill', '23.5,41.8 24.5,41.6 25.5,41.5'],
  ['rock', '18.0,49.3 19.5,49.3 21.0,49.3 22.5,49.0 24.0,48.2 25.0,47.6 25.6,46.5 25.6,45.6 24.5,45.4 23.0,45.4 22.3,44.9'],
  ['snow', '37.5,44.6 39.0,43.9 40.5,43.4 42.0,43.0 43.5,42.7 45.0,42.3 46.5,41.8 48.0,41.3 49.0,40.8'],
  ['rock', '32.0,41.2 34.0,41.3 36.0,40.8 38.0,40.6 40.0,40.6 41.5,41.0'],
  ['rock', '29.5,37.0 31.0,37.2 32.5,37.0 34.0,37.2 35.5,37.6 37.0,38.0 38.5,38.2 40.0,38.4 41.5,38.5 43.0,38.6'],
  ['snow', '43.0,39.5 44.3,39.7 45.5,39.3'],
  ['rock', '45.5,36.5 46.5,35.0 47.5,34.0 48.5,33.0 49.5,32.0 50.5,31.0 51.5,30.0 52.5,29.2 54.0,28.5'],
  ['snow', '47.5,37.6 49.5,36.9 51.0,36.0 52.0,35.9 53.5,36.3 55.0,36.8'],
  ['rock', '35.8,33.5 36.1,34.2 36.3,34.8'],
  ['snow', '-9.5,30.8 -8.0,31.1 -6.5,31.7 -5.0,32.3'],
  ['rock', '-5.0,32.3 -3.8,33.0 -2.5,33.6 -1.0,34.1 0.5,34.6 2.0,35.0 3.5,35.4 5.0,35.4 6.5,35.3 8.0,35.4 9.0,35.6'],
  ['hill', '-5.5,35.2 -4.5,35.0 -3.5,35.0'],
  ['snow', '-4.0,37.05 -3.3,37.1 -2.8,37.2'],
  ['rock', '-5.5,36.8 -4.5,37.0 -2.5,37.3 -1.5,37.8'],
  ['rock', '-7.5,43.0 -6.0,43.0 -4.8,43.1 -3.5,43.1'],
  ['rock', '-7.0,40.3 -5.5,40.35 -4.0,40.8 -3.5,41.1'],
  ['hill', '-2.5,41.8 -1.5,41.0 -1.0,40.3'],
  ['hill', '2.5,45.5 3.0,44.8 3.5,45.2 2.8,45.9'],
  ['hill', '7.0,48.0 7.2,48.6'],
  ['hill', '8.2,47.9 8.3,48.6'],
  ['hill', '5.8,46.4 6.5,47.0 7.2,47.4'],
  ['rock', '-5.0,56.5 -4.5,57.0 -4.0,57.2 -5.0,57.6 -4.6,58.2'],
  ['hill', '-2.2,53.3 -2.3,54.0 -2.5,54.6'],
  ['hill', '-3.8,52.0 -3.9,52.8'],
  ['snow', '7.0,59.5 7.8,60.5 8.5,61.5 9.5,62.3 11.5,63.2 13.0,64.5 14.5,66.0 16.5,67.5 18.5,68.5 20.0,69.0'],
  ['snow', '-19.5,64.7 -18.0,64.6 -16.6,64.4'],
  ['dune', '33.9,28.5 34.2,28.9'],
  ['dune', '5.0,23.0 5.8,23.5 6.2,22.8'],
  ['dune', '17.5,21.0 18.5,21.2 18.8,20.4'],
  ['hill', '8.9,40.2 9.2,40.6'],
  ['hill', '9.0,42.1 9.2,42.4'],
  ['snow', '14.95,37.75'],
  ['rock', '24.0,35.25 24.8,35.2'],
  ['rock', '32.8,34.95 33.0,34.95'],
  ['hill', '31.0,39.0 33.0,38.8 35.0,39.3 37.0,39.4'],
  ['hill', '54.0,33.0 56.0,31.0 58.0,30.0'],
  ['hill', '-10.0,11.0 -12.0,11.5'],
  ['hill', '39.5,35.0 38.5,33.5'],
  ['hill', '18.5,50.6 16.0,50.8 14.0,50.7 12.5,50.4'],
  ['hill', '9.5,50.5 10.5,50.9 11.0,51.6'],
];

/** Rivers, source to mouth. */
const RIVERS = [
  '-2.0,51.7 -1.2,51.75 -0.6,51.5 -0.13,51.5',
  '4.7,47.5 4.0,48.2 3.0,48.4 2.35,48.86 1.6,49.0 1.0,49.4 0.25,49.45',
  '4.0,45.0 4.0,46.5 3.1,47.0 2.0,47.6 1.0,47.4 0.0,47.25 -1.5,47.2 -2.1,47.25',
  '9.6,46.6 9.5,47.4 8.6,47.6 7.6,47.6 7.7,48.6 8.2,49.0 8.4,49.6 8.0,50.0 7.6,50.4 7.2,50.7 6.96,50.94 6.7,51.4 6.2,51.85 5.5,51.95 4.6,51.95 4.15,52.0',
  '5.0,48.0 5.5,49.0 5.0,49.8 5.7,50.6 5.9,51.0 5.6,51.7 4.5,51.8',
  '3.3,50.0 3.4,50.5 3.72,51.05 4.4,51.22',
  '8.3,46.5 7.4,46.2 6.9,46.4 6.15,46.22 5.8,46.1 5.3,45.9 4.84,45.76 4.85,45.0 4.7,44.2 4.6,43.7 4.6,43.4',
  '5.9,47.9 5.3,47.4 4.95,46.8 4.84,45.76',
  '0.6,42.8 1.4,43.6 0.6,44.2 -0.5,44.85 -1.1,45.5',
  '-4.0,43.0 -2.5,42.5 -1.0,41.8 0.0,41.3 0.8,40.7',
  '-1.9,40.6 -3.0,40.0 -4.5,39.9 -6.0,39.6 -7.5,39.4 -8.6,38.95 -9.1,38.72',
  '-2.8,38.0 -4.0,37.9 -5.0,37.7 -5.98,37.39',
  '-2.5,41.9 -4.5,41.6 -6.0,41.2 -7.5,41.15 -8.7,41.15',
  '7.0,44.7 7.7,45.1 8.6,45.1 9.5,45.1 10.5,45.0 11.5,45.0 12.4,44.95',
  '11.8,43.8 11.26,43.77 10.6,43.7 10.3,43.68',
  '12.2,43.7 12.4,43.0 12.6,42.4 12.5,41.9 12.25,41.75',
  '8.2,48.0 9.5,48.3 11.0,48.8 12.5,48.9 13.6,48.5 15.0,48.2 16.4,48.2 17.8,47.8 18.9,47.8 19.0,47.0 18.9,45.9 19.5,45.3 20.4,44.8 21.5,44.7 22.6,44.4 23.5,43.8 25.0,43.65 26.5,44.1 27.5,44.1 28.0,44.6 28.2,45.4 29.0,45.3 29.65,45.2',
  '14.5,46.0 16.0,45.6 18.0,45.1 19.6,44.85 20.4,44.8',
  '23.5,49.5 25.5,48.8 27.5,48.2 29.0,47.2 30.2,46.3',
  '31.0,55.0 30.8,53.0 30.6,51.0 31.5,50.0 33.0,49.0 35.0,48.4 35.2,47.6 34.0,47.2 33.0,46.7 32.4,46.5',
  '38.5,53.0 39.5,51.0 41.0,49.5 41.5,48.0 40.5,47.3 39.2,47.15',
  '36.0,57.0 40.0,57.5 44.0,56.3 48.0,55.5 49.2,53.5 46.0,51.5 45.5,49.0 47.0,47.0 48.2,46.4',
  '19.0,49.6 20.5,50.3 21.0,51.0 21.0,52.2 19.5,52.6 18.6,53.2 18.8,53.9 18.9,54.35',
  '17.5,50.0 17.0,51.0 16.0,51.8 14.6,52.3 14.4,53.2 14.3,53.9',
  '15.5,50.6 14.3,50.4 12.0,51.5 11.5,52.3 10.5,53.4 9.5,53.6 8.85,53.9',
  '9.6,51.4 9.0,52.2 8.7,53.1 8.5,53.55',
  '33.0,21.5 32.5,24.0 32.9,25.7 31.8,26.6 31.0,27.8 30.8,29.2 31.24,30.04 31.0,30.6 30.8,31.0 30.35,31.45',
  '31.24,30.04 31.5,30.8 31.85,31.5',
  '38.5,39.5 38.0,37.8 39.0,36.0 40.8,34.5 43.0,33.2 45.0,31.6 47.0,30.8 48.4,30.1',
  '40.2,38.3 42.0,37.2 43.2,36.3 44.4,33.3 46.0,32.2 47.5,31.0 48.4,30.1',
  '43.0,41.7 45.0,41.5 47.0,40.5 49.0,39.5 49.3,39.4',
  '-10.5,9.5 -8.0,11.5 -6.0,13.5 -4.5,14.5 -3.0,16.55 -1.0,16.3 0.0,15.5 1.5,14.0 3.5,12.0 5.5,10.0 6.5,8.0 6.5,4.6',
  '-11.0,13.5 -12.0,14.6 -13.5,16.3 -15.0,16.6 -16.5,16.05',
  '-12.0,12.6 -14.0,13.5 -15.5,13.4 -16.58,13.45',
  '38.0,39.5 35.5,39.5 34.0,40.5 35.8,41.65',
  '6.8,48.0 6.18,48.69 6.3,49.4 6.6,49.75 7.6,50.36',
  '-3.6,52.5 -2.7,52.6 -2.2,52.0 -2.65,51.6',
  '-8.0,54.0 -8.2,53.0 -9.3,52.6',
  '28.0,55.5 26.0,55.9 24.1,57.0',
  '26.0,53.5 24.0,54.9 21.2,55.3',
  '11.0,50.0 9.5,49.8 8.3,50.0',
  '-4.5,56.15 -3.6,56.05',
].map(ring);

// ---------------------------------------------------------------------------------------------
// The thin-plate spline from real degrees to the sheet
// ---------------------------------------------------------------------------------------------

const UX = 0.72; // a degree of longitude at about 44 north, in degrees of latitude

function solve(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

function tps(src, dst, lambda = 0) {
  const n = src.length;
  const U = r => (r < 1e-9 ? 0 : r * r * Math.log(r));
  const A = [];
  for (let i = 0; i < n; i++) {
    const row = [];
    for (let j = 0; j < n; j++) row.push(U(Math.hypot(src[i][0] - src[j][0], src[i][1] - src[j][1])) + (i === j ? lambda : 0));
    row.push(1, src[i][0], src[i][1]);
    A.push(row);
  }
  for (let k = 0; k < 3; k++) {
    const row = [];
    for (let j = 0; j < n; j++) row.push(k === 0 ? 1 : src[j][k - 1]);
    row.push(0, 0, 0);
    A.push(row);
  }
  const wx = solve(A, [...dst.map(d => d[0]), 0, 0, 0]);
  const wy = solve(A, [...dst.map(d => d[1]), 0, 0, 0]);
  return (x, y) => {
    let fx = wx[n] + wx[n + 1] * x + wx[n + 2] * y;
    let fy = wy[n] + wy[n + 1] * x + wy[n + 2] * y;
    for (let i = 0; i < n; i++) {
      const u = U(Math.hypot(x - src[i][0], y - src[i][1]));
      fx += wx[i] * u;
      fy += wy[i] * u;
    }
    return [fx, fy];
  };
}

/**
 * Extra pins for the spline where no city holds the land in shape: Britain and Ireland, bent the
 * way Ptolemy bent them (Scotland turned east), and fat enough to read; Iceland, whole.
 */
const PINS = [
  [[-5.7, 50.05], [447, 326]], [[-2.65, 51.6], [480, 304]], [[-3.0, 53.4], [500, 283]],
  [[-4.25, 55.86], [535, 247]], [[-5.75, 55.3], [517, 253]], [[-5.0, 58.6], [557, 211]],
  [[-3.05, 58.65], [588, 220]], [[-2.1, 57.15], [590, 245]], [[-6.2, 53.35], [473, 268]],
  [[-9.1, 53.2], [432, 262]], [[-9.6, 51.5], [430, 288]], [[-7.3, 55.35], [492, 249]],
  [[-24.3, 65.5], [492, 160]], [[-18, 66.3], [540, 140]], [[-13.6, 65.0], [590, 158]], [[-18, 63.5], [548, 188]],
];
const ids = Object.keys(REAL);
const srcPts = [...ids.map(id => [REAL[id][0] * UX, REAL[id][1]]), ...PINS.map(([r]) => [r[0] * UX, r[1]])];
const dstPts = [...ids.map(id => POS[id]), ...PINS.map(([, p]) => p)];
const warpTPS = tps(srcPts, dstPts);
const unwarpTPS = tps(dstPts, srcPts);
/** Real degrees to sheet pixels. */
const project = ([lon, lat]) => warpTPS(lon * UX, lat);
/** Sheet pixels back to (approximate) real degrees. */
const unproject = (x, y) => {
  const [u, v] = unwarpTPS(x, y);
  return [u / UX, v];
};

/** Splits long edges so the warp bends them smoothly. */
function densify(pts, step, closed) {
  const out = [];
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.ceil(d / step));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

/** Points every `step` px along a polyline. */
function resample(pts, step) {
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = step - carry;
    while (t <= d) {
      out.push([a[0] + ((b[0] - a[0]) * t) / d, a[1] + ((b[1] - a[1]) * t) / d]);
      t += step;
    }
    carry = d - (t - step);
  }
  return out;
}

/** Chaikin corner cutting. */
function chaikin(pts, iters, closed) {
  let p = pts;
  for (let it = 0; it < iters; it++) {
    const out = [];
    const n = p.length;
    if (!closed) out.push(p[0]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = p[i], b = p[(i + 1) % n];
      out.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      out.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    if (!closed) out.push(p[n - 1]);
    p = out;
  }
  return p;
}

/** Ragged coast: nudges each point along its normal by fractal noise. */
function roughen(pts, amp, scale, seed, closed) {
  const n = pts.length;
  return pts.map((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return p;
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l; ny /= l;
    const d = (fbm(p[0] / scale, p[1] / scale, seed, 3) - 0.5) * 2 * amp;
    return [p[0] + nx * d, p[1] + ny * d];
  });
}

function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = pts[s], [bx, by] = pts[e];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    let best = -1, bd = 0;
    for (let i = s + 1; i < e; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L;
      if (d > bd) { bd = d; best = i; }
    }
    if (bd > eps && best > 0) {
      keep[best] = 1;
      stack.push([s, best], [best, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** A real-degree ring to a smooth, slightly ragged sheet ring. */
function sheetRing(r, seed, { rough = 0.9, smooth = 2 } = {}) {
  const warped = densify(r, 0.25, true).map(project);
  const smoothed = chaikin(simplify(warped, 0.12), smooth, true);
  return roughen(densify(smoothed, 1.2, true), rough, 9, seed, true);
}

const landRings = Object.entries(LAND).map(([name, r], i) => ({ name, pts: sheetRing(r, 11 + i, { rough: r.length < 12 ? 0.3 : 0.9 }) }));
const waterRings = Object.entries(WATER).map(([name, r], i) => ({ name, pts: sheetRing(r, 211 + i, { rough: 0.4 }) }));

// ---------------------------------------------------------------------------------------------
// The land mask, on a grid of G-pixel cells
// ---------------------------------------------------------------------------------------------

const G = 2;
const GW = Math.ceil(W / G), GH = Math.ceil(H / G);

function rasterise(rings) {
  const m = new Uint8Array(GW * GH);
  for (const { pts } of rings) {
    for (let gy = 0; gy < GH; gy++) {
      const y = gy * G + G / 2;
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const x0 = Math.max(0, Math.ceil((xs[i] - G / 2) / G)), x1 = Math.min(GW - 1, Math.floor((xs[i + 1] - G / 2) / G));
        for (let gx = x0; gx <= x1; gx++) m[gy * GW + gx] = 1;
      }
    }
  }
  return m;
}

const landMask = rasterise(landRings);
const waterMask = rasterise(waterRings);
const LANDGRID = new Uint8Array(GW * GH);
for (let i = 0; i < LANDGRID.length; i++) LANDGRID[i] = landMask[i] && !waterMask[i] ? 1 : 0;
const isLand = (x, y) => {
  const gx = Math.floor(x / G), gy = Math.floor(y / G);
  if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return false;
  return LANDGRID[gy * GW + gx] === 1;
};

/** Distance in pixels from each cell to the nearest cell of the other kind (two-pass chamfer). */
function coastDistance() {
  const INF = 1e9;
  const d = new Float32Array(GW * GH).fill(INF);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = y * GW + x, v = LANDGRID[i];
    if ((x > 0 && LANDGRID[i - 1] !== v) || (x < GW - 1 && LANDGRID[i + 1] !== v) ||
      (y > 0 && LANDGRID[i - GW] !== v) || (y < GH - 1 && LANDGRID[i + GW] !== v)) d[i] = 0.5;
  }
  const R2 = Math.SQRT2;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const i = y * GW + x;
    if (x > 0) d[i] = Math.min(d[i], d[i - 1] + 1);
    if (y > 0) {
      d[i] = Math.min(d[i], d[i - GW] + 1);
      if (x > 0) d[i] = Math.min(d[i], d[i - GW - 1] + R2);
      if (x < GW - 1) d[i] = Math.min(d[i], d[i - GW + 1] + R2);
    }
  }
  for (let y = GH - 1; y >= 0; y--) for (let x = GW - 1; x >= 0; x--) {
    const i = y * GW + x;
    if (x < GW - 1) d[i] = Math.min(d[i], d[i + 1] + 1);
    if (y < GH - 1) {
      d[i] = Math.min(d[i], d[i + GW] + 1);
      if (x < GW - 1) d[i] = Math.min(d[i], d[i + GW + 1] + R2);
      if (x > 0) d[i] = Math.min(d[i], d[i + GW - 1] + R2);
    }
  }
  for (let i = 0; i < d.length; i++) d[i] *= G;
  return d;
}
const COAST = coastDistance();
const coastDist = (x, y) => {
  const gx = Math.min(GW - 1, Math.max(0, Math.floor(x / G))), gy = Math.min(GH - 1, Math.max(0, Math.floor(y / G)));
  return COAST[gy * GW + gx];
};

/** Exact distance from a point to the nearest coast edge. */
function edgeDistance(x, y, rings = [...landRings, ...waterRings]) {
  let best = Infinity;
  for (const { pts } of rings) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Checks: ports on the coast, inland cities on land
// ---------------------------------------------------------------------------------------------

const problems = [];
const PORT_TOLERANCE = 3.5;
const INLAND_MARGIN = 2;
for (const c of cities) {
  const [x, y] = POS[c.id];
  // A lake shore is not a coast: Geneva may stand on its lake.
  const d = edgeDistance(x, y, c.port ? undefined : landRings);
  const land = isLand(x, y);
  if (c.port && d > PORT_TOLERANCE) problems.push(`${c.id}: a port ${d.toFixed(1)}px from the water (${land ? 'inland' : 'at sea'})`);
  if (!c.port && (!land || d < INLAND_MARGIN)) problems.push(`${c.id}: inland but ${land ? `${d.toFixed(1)}px from the coast` : 'in the sea'}`);
}


// ---------------------------------------------------------------------------------------------
// Serialising
// ---------------------------------------------------------------------------------------------

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** A number with at most `d` decimals and no leading zero. */
function num(n, d = 1) {
  const m = 10 ** d;
  let s = String(Math.round(n * m) / m);
  if (s === '-0') s = '0';
  return s.replace(/^(-?)0\./, '$1.');
}
function joinNums(list) {
  let out = '';
  for (const s of list) {
    if (!out) out = s;
    else if (s[0] === '-' || (s[0] === '.' && /\.\d*$/.test(out) && !/[a-z]$/i.test(out))) out += s;
    else out += ' ' + s;
  }
  return out;
}
/** Compact path data: an absolute move, then relative lines on a 0.1px lattice. */
function pathD(pts, closed) {
  if (pts.length < 2) return '';
  let px = Math.round(pts[0][0] * 10), py = Math.round(pts[0][1] * 10);
  const nums = [];
  for (let i = 1; i < pts.length; i++) {
    const x = Math.round(pts[i][0] * 10), y = Math.round(pts[i][1] * 10);
    if (x === px && y === py) continue;
    nums.push(num((x - px) / 10), num((y - py) / 10));
    px = x; py = y;
  }
  return `M${joinNums([num(pts[0][0]), num(pts[0][1])])}l${joinNums(nums)}${closed ? 'z' : ''}`;
}
const area = pts => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
const oriented = (pts, sign) => (Math.sign(area(pts)) === sign ? pts : [...pts].reverse());

// ---------------------------------------------------------------------------------------------
lap('checks');
// Rivers and ranges on the sheet
// ---------------------------------------------------------------------------------------------

/** Rivers wander: projected, then bent along their normals by noise. */
const riverLines = RIVERS.map((r, i) => {
  const pts = densify(r.map(project), 1, false);
  const n = pts.length;
  const out = pts.map((p, j) => {
    if (j === 0 || j === n - 1) return p;
    const a = pts[j - 1], b = pts[j + 1];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1;
    const fade = Math.min(1, j / 6, (n - 1 - j) / 6);
    const d = (fbm(j / 9, i * 7.3, 900 + i, 3) - 0.5) * 3.2 * fade;
    return [p[0] + (nx / l) * d, p[1] + (ny / l) * d];
  });
  return simplify(chaikin(out, 2, false), 0.15);
});

const rangeLines = RANGES.map(([kind, r]) => {
  const pts = ring(r).map(project);
  return { kind, pts: pts.length === 1 ? pts : densify(pts, 1, false) };
});

/** Distance grids, stamped round lines: to the nearest wet river, and to the nearest high range. */
function stampDistance(lines, radius) {
  const d = new Float32Array(GW * GH).fill(radius);
  const R = Math.ceil(radius / G);
  for (const pts of lines) {
    for (const [x, y] of pts) {
      const cx = Math.floor(x / G), cy = Math.floor(y / G);
      for (let gy = cy - R; gy <= cy + R; gy++) for (let gx = cx - R; gx <= cx + R; gx++) {
        if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) continue;
        const dd = Math.hypot(gx * G + G / 2 - x, gy * G + G / 2 - y);
        const i = gy * GW + gx;
        if (dd < d[i]) d[i] = dd;
      }
    }
  }
  return (x, y) => {
    const gx = Math.floor(x / G), gy = Math.floor(y / G);
    if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return radius;
    return d[gy * GW + gx];
  };
}
const riverDist = stampDistance(riverLines.map(l => densify(l, 1, false)), 8);
const peakDist = stampDistance(rangeLines.filter(r => r.kind === 'snow' || r.kind === 'rock').map(r => r.pts), 16);
const hillDist = stampDistance(rangeLines.map(r => r.pts), 16);

// ---------------------------------------------------------------------------------------------
lap('rivers');
// Biomes
// ---------------------------------------------------------------------------------------------

const box = (lon, lat, x0, x1, y0, y1, e = 2.4) =>
  smoothstep(x0 - e, x0 + e, lon) * smoothstep(x1 + e, x1 - e, lon) * smoothstep(y0 - e, y0 + e, lat) * smoothstep(y1 + e, y1 - e, lat);

function desertEdgeStep(lon) {
  if (lon < -9) return 28.6;
  if (lon < -1) return 31.0;
  if (lon < 9) return 32.6;
  if (lon < 12) return 33.0;
  if (lon < 22) return 31.9;
  if (lon < 34) return 31.0;
  if (lon < 36.3) return 31.4;
  if (lon < 47) return 34.6;
  if (lon < 50) return 31.5;
  return 33.0;
}

/** The desert's northern edge in latitude, blended across longitudes so it has no steps. */
const desertEdge = lon => (desertEdgeStep(lon - 3) + desertEdgeStep(lon - 1.5) + desertEdgeStep(lon) + desertEdgeStep(lon + 1.5) + desertEdgeStep(lon + 3)) / 5;

/** How much detail a place earns: full where the game is played, thinner in the far margins. */
const detail = (x, y) => {
  const out = Math.max(170 - x, x - 1290, 130 - y, y - 930, 0);
  return 0.22 + 0.78 * smoothstep(90, 0, out);
};

/** Every biome's strength at a sheet point, 0 to 1. */
function biome(x, y) {
  const [lon, lat] = unproject(x, y);
  const j = (fbm(x / 130, y / 130, 5) - 0.5) * 6 + (fbm(x / 40, y / 40, 6) - 0.5) * 2.2 + (fbm(x / 14, y / 14, 16) - 0.5) * 0.6;
  const L = lat + j;
  const Lo = lon + (fbm(x / 110, y / 110, 9) - 0.5) * 7 + (fbm(x / 35, y / 35, 19) - 0.5) * 2;
  const wet = smoothstep(1.4, 5, riverDist(x, y));
  const delta = box(lon, lat, 29.6, 32.4, 30.1, 31.8, 0.4);
  let desert = 0;
  if (lat < 37 && lon > -20) {
    const e = desertEdge(Lo);
    desert = smoothstep(e + 0.6, e - 1.4, L) * (Lo < 34 ? smoothstep(14.8, 18.6, L) : smoothstep(11.5, 13.5, L));
    if (Lo < 36.3 && Lo > 34 && lat > 32.4) desert = 0;
    desert *= wet * (1 - delta);
  }
  const savanna = smoothstep(19.5, 15.5, L) * smoothstep(3, 8, L) * smoothstep(44, 36, Lo);
  const med = smoothstep(44.2, 41.3, L) * smoothstep(29.5, 33, L) * (lon < 45 ? 1 : 0.4);
  const steppe = Math.max(
    box(Lo, L, 29, 54, 44.6, 51.5) * 0.95,
    box(Lo, L, 31, 39.5, 37.8, 40.2) * 0.75,
    box(Lo, L, -6, -1.5, 38.6, 41.8) * 0.55,
    box(Lo, L, 44, 52, 38.4, 41.4) * 0.5,
    box(Lo, L, 50, 66, 28, 37.5) * 0.8,
    box(Lo, L, 54, 70, 37.5, 47) * 0.85,
  );
  let cold = smoothstep(57.6, 60.6, L);
  if (lon < -12) cold = 1;
  if (lon < -3.2 && lat > 56.3 && lat < 59.5 && lon > -8) cold = Math.max(cold, 0.75);
  let tundra = smoothstep(65.2, 68.2, L);
  if (lon < -12 && lat > 64.4) tundra = Math.max(tundra, smoothstep(0.45, 0.6, fbm(x / 14, y / 14, 31)));
  const dt = detail(x, y);
  const light = smoothstep(0.5, 0.62, fbm(x / 72, y / 72, 7, 3)) * smoothstep(0.3, 0.6, dt);
  const lush = smoothstep(0.52, 0.64, fbm(x / 58, y / 58, 8, 3)) * (1 - med * 0.6) * smoothstep(0.3, 0.6, dt);
  return { lon, lat, desert, savanna, med, steppe, cold, tundra, light, lush };
}

const S = 4;
const NX = Math.ceil(W / S) + 1, NY = Math.ceil(H / S) + 1;
lap('biome-fn');
const BIOME = [];
for (let jy = 0; jy < NY; jy++) for (let ix = 0; ix < NX; ix++) {
  const x = ix * S, y = jy * S;
  const near = isLand(x, y) || coastDist(x, y) < 7;
  const b = biome(x, y);
  if (!near) for (const k of ['desert', 'savanna', 'med', 'steppe', 'cold', 'tundra', 'light', 'lush']) b[k] = 0;
  BIOME.push(b);
}
const biomeAt = (x, y) => BIOME[Math.min(NY - 1, Math.max(0, Math.round(y / S))) * NX + Math.min(NX - 1, Math.max(0, Math.round(x / S)))];

lap('biome-grid');
/** Marching squares: closed loops round the region where field >= level. */
function contours(field, nx, ny, step, level) {
  const v = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? -1e9 : field[j * nx + i]);
  const adj = new Map();
  const at = new Map();
  const link = (p, q) => {
    (adj.get(p) ?? adj.set(p, []).get(p)).push(q);
    (adj.get(q) ?? adj.set(q, []).get(q)).push(p);
  };
  const lerp = (a, b) => {
    if (a < -1e8) return 0.98;
    if (b < -1e8) return 0.02;
    return Math.min(0.98, Math.max(0.02, (level - a) / (b - a)));
  };
  for (let j = -1; j < ny; j++) for (let i = -1; i < nx; i++) {
    const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
    const idx = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
    if (idx === 0 || idx === 15) continue;
    const E = [`h${i},${j}`, `v${i + 1},${j}`, `h${i},${j + 1}`, `v${i},${j}`];
    const P = [
      () => [(i + lerp(a, b)) * step, j * step],
      () => [(i + 1) * step, (j + lerp(b, c)) * step],
      () => [(i + lerp(d, c)) * step, (j + 1) * step],
      () => [i * step, (j + lerp(a, d)) * step],
    ];
    const seg = (e1, e2) => {
      if (!at.has(E[e1])) at.set(E[e1], P[e1]());
      if (!at.has(E[e2])) at.set(E[e2], P[e2]());
      link(E[e1], E[e2]);
    };
    const centre = (a + b + c + d) / 4 >= level;
    switch (idx) {
      case 1: case 14: seg(3, 2); break;
      case 2: case 13: seg(2, 1); break;
      case 3: case 12: seg(3, 1); break;
      case 4: case 11: seg(0, 1); break;
      case 6: case 9: seg(0, 2); break;
      case 7: case 8: seg(3, 0); break;
      case 5: if (centre) { seg(3, 0); seg(2, 1); } else { seg(0, 1); seg(3, 2); } break;
      case 10: if (centre) { seg(0, 1); seg(3, 2); } else { seg(3, 0); seg(2, 1); } break;
    }
  }
  const loops = [];
  const used = new Set();
  for (const start of adj.keys()) {
    if (used.has(start)) continue;
    const loop = [];
    let prev = null, cur = start;
    while (cur && !used.has(cur)) {
      used.add(cur);
      loop.push(at.get(cur));
      const next = adj.get(cur).find(n => n !== prev && !used.has(n));
      prev = cur;
      cur = next;
    }
    if (loop.length > 3) loops.push(loop);
  }
  return loops;
}

function layer(fn, level, { eps = 1.1, smooth = 2, minArea = 60 } = {}) {
  const field = new Float32Array(NX * NY);
  for (let i = 0; i < field.length; i++) field[i] = fn(BIOME[i]);
  const loops = contours(field, NX, NY, S, level)
    .map(l => chaikin(simplify(l, eps), smooth, true))
    .filter(l => Math.abs(area(l)) > minArea);
  return loops.map(l => pathD(l, true)).join('');
}

// ---------------------------------------------------------------------------------------------
// The sea's own marks: foam lines round the coast, and waves offshore
// ---------------------------------------------------------------------------------------------

function seaContour(level) {
  const nx = GW, ny = GH;
  const f = new Float32Array(nx * ny);
  for (let i = 0; i < f.length; i++) f[i] = LANDGRID[i] ? -COAST[i] : COAST[i];
  // A loop round the sea, so the level read is "nearer the land than this".
  return contours(f.map(v => -v), nx, ny, G, -level)
    .map(l => chaikin(simplify(l.map(([x, y]) => [x + G / 2, y + G / 2]), 0.8), 1, true))
    .filter(l => Math.abs(area(l)) > 60);
}

// ---------------------------------------------------------------------------------------------
lap('sea');
// Routes: every road and sea lane drawn over its own medium (A* on the mask)
// ---------------------------------------------------------------------------------------------

/** A binary min-heap of cell indices, keyed by priority. */
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p];
      i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const topK = k[0], topV = v[0];
    const lk = k.pop(), lv = v.pop();
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = -1, mk = lk;
        if (l < n && k[l] < mk) { m = l; mk = k[l]; }
        if (r < n && k[r] < mk) { m = r; mk = k[r]; }
        if (m < 0) break;
        k[i] = k[m]; v[i] = v[m];
        i = m;
      }
      k[i] = lk; v[i] = lv;
    }
    this.lastKey = topK;
    return topV;
  }
}

/** Connected bodies of open water (lakes excluded), so a lane never starts in a cut-off creek. */
const SEA_ID = (() => {
  const id = new Int32Array(GW * GH).fill(-1);
  let next = 0;
  const sizes = [];
  for (let s = 0; s < id.length; s++) {
    if (id[s] >= 0 || LANDGRID[s] || waterMask[s]) continue;
    const stack = [s];
    id[s] = next;
    let n = 0;
    while (stack.length) {
      const i = stack.pop();
      n++;
      const x = i % GW, y = (i / GW) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const j = ny * GW + nx;
        if (id[j] < 0 && !LANDGRID[j] && !waterMask[j]) { id[j] = next; stack.push(j); }
      }
    }
    sizes.push(n);
    next++;
  }
  return { id, sizes };
})();
if (DEBUG && process.argv.includes('--bodies')) {
  console.log('sea bodies', SEA_ID.sizes.map((n, i) => [i, n]).filter(([, n]) => n > 50));
  for (const c of cities) if (c.port) {
    const [x, y] = POS[c.id];
    const seen = new Set();
    for (let dy = -10; dy <= 10; dy++) for (let dx = -10; dx <= 10; dx++) {
      const gx = Math.floor((x + dx) / G), gy = Math.floor((y + dy) / G);
      if (gx >= 0 && gy >= 0 && gx < GW && gy < GH && SEA_ID.id[gy * GW + gx] >= 0) seen.add(SEA_ID.id[gy * GW + gx]);
    }
    console.log(c.id, [...seen].map(i => `${i}:${SEA_ID.sizes[i]}`).join(' '));
  }
}

function lanePath(a, b, kind) {
  const [ax, ay] = POS[a], [bx, by] = POS[b];
  const sea = kind === 'sea';
  const ok = i => (sea ? LANDGRID[i] === 0 && !waterMask[i] : LANDGRID[i] === 1);
  const cost = i => {
    const gx = i % GW, gy = (i / GW) | 0, x = gx * G + 1, y = gy * G + 1;
    if (sea) return 1 + 5 * Math.max(0, 1 - COAST[i] / 9);
    return 1 + 2.5 * Math.max(0, 1 - peakDist(x, y) / 7) + 0.6 * Math.max(0, 1 - COAST[i] / 3) + (fbm(x / 9, y / 9, 77) - 0.5) * 0.8;
  };
  const near = (x, y, r) => {
    const out = [];
    const R = Math.ceil(r / G), cx = Math.floor(x / G), cy = Math.floor(y / G);
    for (let gy = cy - R; gy <= cy + R; gy++) for (let gx = cx - R; gx <= cx + R; gx++) {
      if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) continue;
      const i = gy * GW + gx;
      const d = Math.hypot(gx * G + 1 - x, gy * G + 1 - y);
      if (d <= r && ok(i)) out.push([i, d]);
    }
    return out;
  };
  let starts = near(ax, ay, sea ? 10 : 4);
  let ends = near(bx, by, sea ? 10 : 4);
  if (sea) {
    // Start and finish in the same body of water, the biggest the two ports share.
    const bodies = new Set(starts.map(([i]) => SEA_ID.id[i]));
    const shared = [...new Set(ends.map(([i]) => SEA_ID.id[i]))].filter(b => bodies.has(b)).sort((p, q) => SEA_ID.sizes[q] - SEA_ID.sizes[p]);
    if (!shared.length) return null;
    starts = starts.filter(([i]) => SEA_ID.id[i] === shared[0]);
    ends = ends.filter(([i]) => SEA_ID.id[i] === shared[0]);
  }
  const goals = new Map(ends);
  if (!starts.length || !goals.size) return null;
  const g = new Float64Array(GW * GH).fill(Infinity);
  const from = new Int32Array(GW * GH).fill(-1);
  const h = i => Math.hypot((i % GW) * G - bx, ((i / GW) | 0) * G - by) / G;
  const heap = new Heap();
  for (const [i, d] of starts) { g[i] = d * 2; heap.push(g[i] + h(i), i); }
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  let end = -1;
  while (heap.size) {
    const i = heap.pop();
    if (heap.lastKey > g[i] + h(i) + 1e-6) continue; // a stale entry
    if (goals.has(i)) { end = i; break; }
    const gx = i % GW, gy = (i / GW) | 0;
    for (const [dx, dy, w] of DIRS) {
      const nx = gx + dx, ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const j = ny * GW + nx;
      if (!ok(j)) continue;
      const ng = g[i] + w * cost(j);
      if (ng < g[j]) { g[j] = ng; from[j] = i; heap.push(ng + h(j), j); }
    }
  }
  if (end < 0) return null;
  const cells = [];
  for (let i = end; i >= 0; i = from[i]) cells.push([(i % GW) * G + 1, ((i / GW) | 0) * G + 1]);
  cells.reverse();
  const round = pts => pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  // As smooth as the coast allows: a narrow estuary (the Thames) needs a tighter line.
  let best = null;
  for (const [eps, passes] of [[sea ? 1.6 : 1.1, 3], [0.8, 2], [0.5, 1], [0.3, 0]]) {
    const raw = [[ax, ay], ...simplify(cells, eps), [bx, by]];
    const line = round(simplify(chaikin(raw, passes, false), 0.25));
    const fault = laneFault(line, kind);
    if (!best || fault < best.fault) best = { line, fault };
    if (fault <= 0.02) break;
  }
  return best.line;
}

/** Fraction of a lane's interior that runs over the wrong medium (the ends are allowed a few px). */
function laneFault(pts, kind) {
  const L = densify(pts, 0.5, false);
  const [ax, ay] = L[0], [bx, by] = L[L.length - 1];
  let bad = 0, n = 0;
  for (const [x, y] of L) {
    const end = kind === 'sea' ? 11 : 7; // a lane may leave its port by any water within 10 px
    if (Math.hypot(x - ax, y - ay) < end || Math.hypot(x - bx, y - by) < end) continue;
    n++;
    const land = isLand(x, y);
    if (kind === 'sea' ? land : !land) bad++;
  }
  return n ? bad / n : 0;
}

lap('astar-def');
const lanes = {};
for (const [a, b, , kind] of routes) {
  const [p, q] = a < b ? [a, b] : [b, a];
  const key = `${p}|${q}|${kind}`;
  const pts = lanePath(p, q, kind);
  if (!pts) { problems.push(`${key}: no ${kind} path`); continue; }
  const fault = laneFault(pts, kind);
  if (fault > 0.02) problems.push(`${key}: ${(fault * 100).toFixed(0)}% of the lane is on the wrong side of the coast`);
  lanes[key] = pts;
}

lap('lanes');
/** Which way each port looks to open water (for its quay and boat). */
const portFacing = {};
for (const c of cities) {
  if (!c.port) continue;
  const [x, y] = POS[c.id];
  let sx = 0, sy = 0;
  for (let r = 3; r <= 14; r += 1) for (let t = 0; t < 32; t++) {
    const a = (t / 32) * Math.PI * 2;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (!isLand(px, py)) { sx += Math.cos(a) / r; sy += Math.sin(a) / r; }
  }
  const l = Math.hypot(sx, sy) || 1;
  portFacing[c.id] = [Math.round((sx / l) * 100) / 100, Math.round((sy / l) * 100) / 100];
}

/**
 * The ground under every 4-unit cell of the sheet, for MapView to stand a crowd's units on dry land
 * and its ships on open water: each row run-length coded as "<kind><length in base 36>" runs joined
 * by commas, kind 0 sea, 1 land, 2 lake, each cell the commonest kind of its four 2-unit cells.
 */
const MASK_CELL = 4;
const MW = Math.ceil(W / MASK_CELL), MH = Math.ceil(H / MASK_CELL);
const groundRows = [];
for (let my = 0; my < MH; my++) {
  const runs = [];
  let kind = -1, len = 0;
  for (let mx = 0; mx < MW; mx++) {
    const n = [0, 0, 0];
    for (let dy = 0; dy < MASK_CELL / G; dy++) for (let dx = 0; dx < MASK_CELL / G; dx++) {
      const gx = mx * (MASK_CELL / G) + dx, gy = my * (MASK_CELL / G) + dy;
      if (gx >= GW || gy >= GH) { n[0]++; continue; }
      const i = gy * GW + gx;
      n[LANDGRID[i] ? 1 : waterMask[i] ? 2 : 0]++;
    }
    const k = n[1] >= n[0] && n[1] >= n[2] ? 1 : n[0] >= n[2] ? 0 : 2;
    if (k === kind) len++;
    else {
      if (len) runs.push(`${kind}${len.toString(36)}`);
      kind = k;
      len = 1;
    }
  }
  runs.push(`${kind}${len.toString(36)}`);
  groundRows.push(runs.join(','));
}
const ground = { cell: MASK_CELL, w: MW, h: MH, rows: groundRows };

// ---------------------------------------------------------------------------------------------
// Props: forests, hills, mountains, farmsteads, fields, waves
// ---------------------------------------------------------------------------------------------

const rnd = mulberry32(14600101);
const cityNear = (x, y, r) => cities.some(c => Math.hypot(POS[c.id][0] - x, POS[c.id][1] - y) < r + c.wealth * 0.8);
const props = []; // [y, svg]
const use = (id, x, y) => props.push([y, `<use href="#${id}" x="${Math.round(x)}" y="${Math.round(y)}"/>`]);
const pick = list => list[Math.floor(rnd() * list.length)];

// Mountains, along each chain, with foothills.
for (const { kind, pts } of rangeLines) {
  const spacing = kind === 'hill' ? 5.5 : kind === 'dune' ? 5 : kind === 'snow' ? 6.4 : 6.8;
  const line = pts.length === 1 ? pts : resample(pts, spacing);
  line.forEach(([x0, y0], i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l; ny /= l;
    const place = (off, ids, scaleSkip = 0) => {
      const j = (rnd() - 0.5) * 1.6;
      const x = x0 + nx * (off + j) + (rnd() - 0.5) * 1.2, y = y0 + ny * (off + j) + (rnd() - 0.5) * 1.2;
      if (!isLand(x, y) || coastDist(x, y) < 2 || cityNear(x, y, 5) || rnd() < scaleSkip) return;
      const dry = biomeAt(x, y).desert > 0.35 || biomeAt(x, y).steppe > 0.6;
      use(pick(dry && ids[0] !== 'd1' ? ids.map(id => id.replace(/^[mhno]/, c => ({ m: 'r', h: 'k', n: 's', o: 'q' })[c])) : ids), x, y);
    };
    const thin = 1 - detail(x0, y0);
    if (kind === 'snow') {
      place(0, i % 3 === 1 ? ['m1', 'm2'] : ['n1', 'n2', 'n3']);
      place(i % 2 ? -4.2 : 4.2, ['m4', 'm5'], 0.55 + thin);
      place(i % 2 ? 7.5 : -7.5, ['h1', 'h2'], 0.6 + thin);
    } else if (kind === 'rock') {
      place(0, i % 3 === 1 ? ['m4', 'm6'] : ['o1', 'o2'], thin * 0.5);
      place(rnd() < 0.5 ? -3.6 : 3.6, ['m6', 'h1'], 0.6 + thin);
      place(rnd() < 0.5 ? -6.5 : 6.5, ['h1', 'h2'], 0.8 + thin);
    } else if (kind === 'hill') {
      place(0, ['h1', 'h2'], thin * 0.5);
      place(rnd() < 0.5 ? -3.5 : 3.5, ['h1', 'h2'], 0.6 + thin);
    } else {
      place(0, ['d1']);
      place(rnd() < 0.5 ? -3.5 : 3.5, ['d1'], 0.4);
    }
  });
}

// Forests, scrub and palms, on a jittered grid.
const TREE_STEP = 5.4;
for (let y = TREE_STEP / 2; y < H; y += TREE_STEP) for (let x = TREE_STEP / 2; x < W; x += TREE_STEP) {
  const px = x + (rnd() - 0.5) * TREE_STEP, py = y + (rnd() - 0.5) * TREE_STEP;
  if (!isLand(px, py) || coastDist(px, py) < 2.2) continue;
  const b = biomeAt(px, py);
  if (b.tundra > 0.6) continue;
  if (peakDist(px, py) < 3.2 || hillDist(px, py) < 2.2 || cityNear(px, py, 4.5)) continue;
  const n = fbm(px / 26, py / 26, 41, 4);
  const big = fbm(px / 90, py / 90, 43, 2);
  let forest = smoothstep(0.5, 0.64, n * 0.7 + big * 0.4);
  forest *= (1 - b.desert) * (1 - 0.75 * b.steppe) * (1 - 0.55 * b.med) * (1 - 0.6 * b.savanna);
  if (b.lat > 58 && b.lon > 5) forest = Math.max(forest, 0.55 * smoothstep(0.45, 0.6, n)); // the northern forest
  const conifer = b.cold > 0.4 || b.lat > 55.5 || peakDist(px, py) < 9;
  const r = rnd() / detail(px, py);
  if (r < forest * 0.92) {
    const clump = rnd() < 0.7;
    use(conifer ? (clump ? pick(['p3', 'p4']) : pick(['p1', 'p2'])) : clump ? pick(['c1', 'c2', 'c3']) : pick(['t1', 't2', 't3']), px, py);
  } else if (b.desert < 0.5 && b.tundra < 0.3 && rnd() < (0.014 + 0.03 * b.savanna) * detail(px, py)) {
    use(b.savanna > 0.4 || b.med > 0.5 ? 'b2' : pick(['t1', 'b1']), px, py);
  } else if (b.desert > 0.25 && (riverDist(px, py) < 4.5 || coastDist(px, py) < 5) && rnd() < 0.35) {
    use('a1', px, py);
  } else if (b.desert > 0.75 && rnd() < 0.03) {
    use('d2', px, py);
  }
}

// Fields and farmsteads round every city, a scatter of farms across the farmed lands.
const fieldPaths = { fa: [], fb: [], fc: [], fd: [] };
for (const c of cities) {
  const [cx, cy] = POS[c.id];
  const n = 10 + c.wealth * 5;
  for (let k = 0; k < n; k++) {
    const ang = rnd() * Math.PI * 2, dist = 3.2 + rnd() * (5 + c.wealth * 1.6);
    const x = cx + Math.cos(ang) * dist, y = cy + Math.sin(ang) * dist;
    if (!isLand(x, y) || coastDist(x, y) < 1.4 || peakDist(x, y) < 3.5) continue;
    const b = biomeAt(x, y);
    if (b.desert > 0.4 && riverDist(x, y) > 3) continue;
    const w = 1.6 + rnd() * 1.6, h = 1.1 + rnd() * 1.1, t = ang + (rnd() - 0.5) * 0.8;
    const cos = Math.cos(t), sin = Math.sin(t);
    const q = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos]);
    fieldPaths[pick(['fa', 'fa', 'fb', 'fc', 'fd'])].push(pathD(q, true));
    if (rnd() < 0.2) use(pick(['f1', 'f2']), x + (rnd() - 0.5) * 2, y + (rnd() - 0.5) * 2);
  }
}
for (let k = 0; k < 900; k++) {
  const x = 150 + rnd() * 1300, y = 120 + rnd() * 900;
  if (!isLand(x, y) || coastDist(x, y) < 2 || peakDist(x, y) < 4 || cityNear(x, y, 6)) continue;
  const b = biomeAt(x, y);
  if (b.desert > 0.3 || b.tundra > 0.3 || b.cold > 0.7) continue;
  if (rnd() > 0.55 - b.steppe * 0.35) continue;
  use(pick(['f1', 'f2', 'f3']), x, y);
  if (rnd() < 0.6) {
    const t = rnd() * Math.PI, w = 1.5 + rnd(), h = 1 + rnd() * 0.6, dx = (rnd() < 0.5 ? -1 : 1) * 2.6;
    const cos = Math.cos(t), sin = Math.sin(t);
    const q = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([u, v]) => [x + dx + u * cos - v * sin, y + 1 + u * sin + v * cos]);
    if (q.every(([qx, qy]) => isLand(qx, qy))) fieldPaths[pick(['fa', 'fb', 'fc', 'fd'])].push(pathD(q, true));
  }
}

lap('props');
// Waves and glints offshore.
const waves = [];
for (let k = 0; k < 2600 && waves.length < 640; k++) {
  const x = rnd() * W, y = rnd() * H;
  if (isLand(x, y) || waterMask[Math.floor(y / G) * GW + Math.floor(x / G)]) continue;
  const d = coastDist(x, y);
  if (d < 6) continue;
  const dense = fbm(x / 70, y / 70, 61);
  if (rnd() > 0.25 + dense * 0.9) continue;
  waves.push(`<use href="#${d > 30 && rnd() < 0.3 ? 'w2' : 'w1'}" x="${Math.round(x)}" y="${Math.round(y)}"/>`);
}

// Desert ripples.
const ripples = [];
for (let k = 0; k < 4000 && ripples.length < 420; k++) {
  const x = rnd() * W, y = rnd() * H;
  if (!isLand(x, y)) continue;
  const b = biomeAt(x, y);
  if (b.desert < 0.7 || riverDist(x, y) < 5) continue;
  ripples.push(`<use href="#u1" x="${Math.round(x)}" y="${Math.round(y)}"/>`);
}

// ---------------------------------------------------------------------------------------------
// Palettes: day (warm afternoon) and dusk (blue-green night). Every colour in the art is a token.
// ---------------------------------------------------------------------------------------------

const PALETTES = {
  day: {
    sea: '#2b6890', seaMid: '#30729a', shallow: '#4f9fb4', shallowHi: '#82c4c2', foam: '#e9f5ee', surf: '#cfeae6',
    sand: '#e8d39a', sandDark: '#cfb57a', wave: '#a6d2dd', glint: '#d8eef2',
    land: '#83ad4c', light: '#9bc15b', lush: '#6c9c41', steppe: '#b4b768', steppe2: '#c6b673', med: '#a3a95c',
    med2: '#b6a666', savanna: '#bcb260', desert: '#dcc386', desert2: '#e4cb92', desert3: '#ead39e', heath: '#8f9e6b',
    heath2: '#a09a86', tundra: '#bcc1aa', tuft: 'rgba(38,70,18,.28)',
    tree: '#4d8a34', treeDark: '#3d742e', treeHi: '#78b14b', conifer: '#2f6b3b', coniferHi: '#4e8f4e', trunk: '#6a4a2c',
    palm: '#5e9c3d', scrub: '#8a9a4a', shadow: 'rgba(30,45,10,.3)',
    rockLight: '#cbb99b', rockMid: '#a28d70', rockDark: '#776450', snow: '#fbfbf6', snowShade: '#c6d3de',
    dryLight: '#dcc08e', dryMid: '#b99a6a', dryDark: '#8c704d',
    hill: '#93b45a', hillShade: '#6f9443', hillHi: '#b5d07a', dryHill: '#c8b077', dryHillShade: '#a68e5d',
    dune: '#d6b274', duneShade: '#b8925c',
    river: '#4a92b6', riverHi: '#8fcbe0',
    fieldA: '#dcc66c', fieldB: '#b3cd70', fieldC: '#ad8a5e', fieldD: '#cdb15a', furrow: 'rgba(90,60,25,.28)',
    wall: '#f1e4c6', roof: '#b4462e', roofShade: '#8a3322', window: '#5b4030', mill: '#d9d1bf',
    seaLabel: '#e6f3f6', landLabel: '#7a5a2c', vignette: 'rgba(70,50,15,.22)',
  },
  dusk: {
    sea: '#0b2232', seaMid: '#0d2738', shallow: '#16404f', shallowHi: '#2a6e7b', foam: '#77a5a3', surf: '#498b8e',
    sand: '#847750', sandDark: '#685f44', wave: '#2c5668', glint: '#4f7f8f',
    land: '#3c6547', light: '#436e4d', lush: '#315c3f', steppe: '#5c6244', steppe2: '#666348', med: '#516044',
    med2: '#5e5e46', savanna: '#636341', desert: '#74694c', desert2: '#7c7051', desert3: '#847657', heath: '#4a5c4d',
    heath2: '#565866', tundra: '#67716f', tuft: 'rgba(0,0,0,.2)',
    tree: '#1a3a28', treeDark: '#132b1d', treeHi: '#29573a', conifer: '#132e21', coniferHi: '#214631', trunk: '#2a2218',
    palm: '#2c5130', scrub: '#49563d', shadow: 'rgba(0,0,0,.38)',
    rockLight: '#6c6d76', rockMid: '#55565f', rockDark: '#3c3d46', snow: '#c4cdd9', snowShade: '#8e9aab',
    dryLight: '#706650', dryMid: '#5a5140', dryDark: '#433c30',
    hill: '#446f4e', hillShade: '#33553c', hillHi: '#55855f', dryHill: '#6f664f', dryHillShade: '#5b523b',
    dune: '#7d6c4e', duneShade: '#67583f',
    river: '#1f4d66', riverHi: '#326b85',
    fieldA: '#847841', fieldB: '#4f7543', fieldC: '#675037', fieldD: '#816b3c', furrow: 'rgba(0,0,0,.22)',
    wall: '#5d5546', roof: '#5f2f26', roofShade: '#45221c', window: '#f4c76a', mill: '#6a665c',
    seaLabel: '#7fa7bb', landLabel: '#b2a27f', vignette: 'rgba(0,6,12,.5)',
  },
};

const SYMBOLS = `
<path id="w1" d="M-1.6 0q.8-.8 1.6 0t1.6 0" fill="none" stroke="{wave}" stroke-width=".32" stroke-linecap="round"/>
<path id="w2" d="M-1.2 0h2.4M-.4.9h1.4" fill="none" stroke="{glint}" stroke-width=".28" stroke-linecap="round"/>
<path id="u1" d="M-1.8 0q1.8-1 3.6 0" fill="none" stroke="{duneShade}" stroke-width=".3" stroke-linecap="round"/>
<g id="t1"><ellipse cx=".7" cy=".45" rx="1.6" ry=".55" fill="{shadow}"/><path d="M-.16.5h.32v-1.1h-.32z" fill="{trunk}"/><circle cy="-1.1" r="1.3" fill="{tree}"/><circle cx="-.4" cy="-1.5" r=".65" fill="{treeHi}"/></g>
<g id="t2"><ellipse cx=".8" cy=".45" rx="1.8" ry=".6" fill="{shadow}"/><path d="M-.18.5h.36v-1.1h-.36z" fill="{trunk}"/><circle cy="-1.3" r="1.5" fill="{treeDark}"/><circle cx="-.45" cy="-1.75" r=".7" fill="{tree}"/></g>
<g id="t3"><ellipse cx=".7" cy=".45" rx="1.9" ry=".55" fill="{shadow}"/><circle cx="-.6" cy="-.8" r="1.05" fill="{treeDark}"/><circle cx=".55" cy="-1.1" r="1.2" fill="{tree}"/><circle cx=".2" cy="-1.55" r=".55" fill="{treeHi}"/></g>
<g id="c1"><ellipse cx=".8" cy=".6" rx="3.1" ry=".95" fill="{shadow}"/><circle cx="-1.2" cy="-1.7" r="1.3" fill="{treeDark}"/><circle cx="1.1" cy="-1.9" r="1.35" fill="{tree}"/><circle cx="-1.5" cy="-2.1" r=".55" fill="{treeHi}"/><circle cx=".8" cy="-2.35" r=".6" fill="{treeHi}"/><circle cy="-.7" r="1.45" fill="{tree}"/><circle cx="-.45" cy="-1.1" r=".65" fill="{treeHi}"/></g>
<g id="c2"><ellipse cx=".7" cy=".6" rx="2.8" ry=".9" fill="{shadow}"/><circle cx="1" cy="-1.8" r="1.2" fill="{treeDark}"/><circle cx="-1" cy="-1" r="1.35" fill="{tree}"/><circle cx="1.2" cy="-.5" r="1.1" fill="{treeDark}"/><circle cx="-1.4" cy="-1.4" r=".6" fill="{treeHi}"/><circle cx=".85" cy="-.85" r=".5" fill="{treeHi}"/></g>
<g id="c3"><ellipse cx="1" cy=".6" rx="3.4" ry="1" fill="{shadow}"/><circle cx="-1.6" cy="-1.2" r="1.15" fill="{tree}"/><circle cx=".2" cy="-2" r="1.3" fill="{treeDark}"/><circle cx="1.7" cy="-1" r="1.2" fill="{tree}"/><circle cx="-.3" cy="-.4" r="1.25" fill="{tree}"/><circle cx="-1.9" cy="-1.55" r=".5" fill="{treeHi}"/><circle cx="1.4" cy="-1.4" r=".55" fill="{treeHi}"/><circle cx="-.7" cy="-.8" r=".55" fill="{treeHi}"/></g>
<g id="p1"><ellipse cx=".6" cy=".35" rx="1.2" ry=".42" fill="{shadow}"/><path d="M0-3.3 1.2-1H.7L1.4.4H-1.4L-.7-1H-1.2z" fill="{conifer}"/><path d="M0-3.3-1.2-1H-.7L-1.4.4H0z" fill="{coniferHi}"/></g>
<g id="p2"><ellipse cx=".5" cy=".3" rx="1" ry=".38" fill="{shadow}"/><path d="M0-2.6.95-.8H.55L1.1.35H-1.1L-.55-.8H-.95z" fill="{conifer}"/><path d="M0-2.6-.95-.8H-.55L-1.1.35H0z" fill="{coniferHi}"/></g>
<g id="p3"><ellipse cx=".8" cy=".5" rx="2.6" ry=".8" fill="{shadow}"/><use href="#p2" x="-1.1" y="-.9"/><use href="#p2" x="1.2" y="-.6"/><use href="#p1" x=".1" y=".2"/></g>
<g id="p4"><ellipse cx=".8" cy=".5" rx="2.4" ry=".8" fill="{shadow}"/><use href="#p1" x="-.9" y="-.5"/><use href="#p2" x="1" y=".1"/></g>
<g id="b1"><ellipse cx=".5" cy=".3" rx="1.2" ry=".35" fill="{shadow}"/><circle cx="-.45" cy="-.3" r=".6" fill="{treeDark}"/><circle cx=".35" cy="-.4" r=".7" fill="{tree}"/></g>
<g id="b2"><ellipse cx=".5" cy=".3" rx="1.1" ry=".3" fill="{shadow}"/><circle cx="-.4" cy="-.25" r=".55" fill="{scrub}"/><circle cx=".35" cy="-.35" r=".6" fill="{scrub}"/></g>
<g id="a1"><ellipse cx=".6" cy=".3" rx="1.1" ry=".35" fill="{shadow}"/><path d="M0 .3Q.45-1.2-.1-2.7" fill="none" stroke="{trunk}" stroke-width=".32"/><g fill="{palm}"><ellipse cx="-.8" cy="-2.6" rx="1" ry=".3" transform="rotate(20 -.8 -2.6)"/><ellipse cx=".7" cy="-2.65" rx="1" ry=".3" transform="rotate(-25 .7 -2.65)"/><ellipse cx="-.1" cy="-3.1" rx=".3" ry=".85"/><ellipse cx="-.9" cy="-2.1" rx=".9" ry=".26" transform="rotate(45 -.9 -2.1)"/><ellipse cx=".6" cy="-2.1" rx=".9" ry=".26" transform="rotate(-50 .6 -2.1)"/></g></g>
<g id="d1"><ellipse cx="1" cy=".7" rx="4" ry=".9" fill="{shadow}"/><path d="M-3.6.8-2.6-1.6-1.2-2.3H1.4L2.6-1.4 3.8.8z" fill="{dune}"/><path d="M1.4-2.3 2.6-1.4 3.8.8H1.6L1.2-1z" fill="{duneShade}"/><path d="M-2.9-.8H2.9" stroke="{duneShade}" stroke-width=".3"/></g>
<g id="d2"><path d="M-2.2.4Q-.6-1.6 2.2.4Q.2-.6-2.2.4z" fill="{duneShade}"/></g>
<g id="f1"><ellipse cx=".45" cy=".55" rx="1.3" ry=".35" fill="{shadow}"/><path d="M-.9-.55h1.8v1.05h-1.8z" fill="{wall}"/><path d="M-1.15-.45 0-1.5 1.15-.45z" fill="{roof}"/><path d="M0-1.5 1.15-.45H.35z" fill="{roofShade}"/><path d="M-.2-.1h.4v.6h-.4z" fill="{window}"/></g>
<g id="f2"><ellipse cx=".5" cy=".55" rx="1.7" ry=".4" fill="{shadow}"/><path d="M-1.3-.5h2.2v1h-2.2z" fill="{wall}"/><path d="M-1.5-.4-.2-1.4 1.1-.4z" fill="{roofShade}"/><path d="M-.6 0h.35v.5h-.35z" fill="{window}"/><circle cx="1.65" cy=".1" r=".45" fill="{fieldD}"/></g>
<g id="f3"><ellipse cx=".4" cy=".5" rx="1" ry=".3" fill="{shadow}"/><path d="M-.5.5-.35-1.3h.7L.5.5z" fill="{mill}"/><path d="M-.45-1.3 0-1.9.45-1.3z" fill="{roof}"/><path d="M-1.3-2.9 1.3-.3M1.3-2.9-1.3-.3" stroke="{trunk}" stroke-width=".28" stroke-linecap="round"/></g>
${mountainSymbols()}
`;

function mountainSymbols() {
  // [id, scale, peaks shape, snow?]
  const big = {
    body: 'M-4.2 1-.8-5 .1-4.1 1-5.8 4.6 1z', dark: 'M1-5.8 4.6 1H1.2L.5-2.6.1-4.1z', lit: 'M-.8-5-4.2 1H-2.4L-1.2-2.2z',
    snow: 'M-.8-5-1.9-3-1.1-3.3-.6-2.6.1-3.6.6-2.9 1.5-3.9 2.2-3.2 1-5.8.1-4.1z', snowDark: 'M1-5.8 2.2-3.2 1.5-3.9 1.2-3.1.6-4.3z', shadow: [1, 0.9, 4.6, 1.1],
  };
  const tall = {
    body: 'M-3.2 1 0-6.2 3.4 1z', dark: 'M0-6.2 3.4 1H.9L.5-2.4z', lit: 'M0-6.2-3.2 1H-1.9L-.6-2.6z',
    snow: 'M0-6.2-1.3-3.6-.7-3.8-.2-3.1.4-3.9 1-3.4 1.4-3.7z', snowDark: 'M0-6.2 1.4-3.7 1-3.4.6-4.4z', shadow: [0.8, 0.9, 3.6, 1],
  };
  const twin = {
    body: 'M-4 1-2-3.6-1-2.6.9-4.6 3.8 1z', dark: 'M.9-4.6 3.8 1H1.1L.6-1.8-1-2.6z', lit: 'M-2-3.6-4 1H-2.8L-1.7-1.4z',
    snow: 'M-2-3.6-2.7-2.3-2.1-2.4-1.6-2.1-1-2.6-.3-3.1.2-2.6.9-3.2 1.5-2.7.9-4.6-1-2.6z', snowDark: 'M.9-4.6 1.5-2.7.9-3.2.6-3.6z', shadow: [0.9, 0.85, 4.2, 1],
  };
  const small = {
    body: 'M-3 .9-.2-3.6 3.2.9z', dark: 'M-.2-3.6 3.2.9H.8L.3-1.2z', lit: 'M-.2-3.6-3 .9H-1.8L-.7-1.4z',
    snow: 'M-.2-3.6-.95-2.3-.5-2.45-.1-2 .4-2.5.8-2.2z', snowDark: 'M-.2-3.6.8-2.2.4-2.5z', shadow: [0.8, 0.8, 3.4, 0.9],
  };
  const crag = {
    body: 'M-2.8.9-1.6-1.6-.6-1.2.3-2.9 2.9.9z', dark: 'M.3-2.9 2.9.9H.9L.5-.9-.6-1.2z', lit: 'M-1.6-1.6-2.8.9H-1.7L-1-.6z', shadow: [0.8, 0.75, 3.2, 0.85],
  };
  const shapes = [['1', big, true], ['2', tall, true], ['3', twin, true], ['4', small, true], ['5', small, false], ['6', crag, false]];
  let out = '';
  for (const [prefix, mid, dark, light] of [['m', 'rockMid', 'rockDark', 'rockLight'], ['r', 'dryMid', 'dryDark', 'dryLight']]) {
    for (const [n, s, snow] of shapes) {
      const [sx, sy, rx, ry] = s.shadow;
      out += `<g id="${prefix}${n}"><ellipse cx="${sx}" cy="${sy}" rx="${rx}" ry="${ry}" fill="{shadow}"/><path d="${s.body}" fill="{${mid}}"/><path d="${s.dark}" fill="{${dark}}"/><path d="${s.lit}" fill="{${light}}"/>${snow && s.snow ? `<path d="${s.snow}" fill="{snow}"/><path d="${s.snowDark}" fill="{snowShade}"/>` : ''}</g>\n`;
    }
  }
  // Massifs: three peaks in one, back to front.
  for (const [n, m] of [['n', 'm'], ['s', 'r']]) {
    out += `<g id="${n}1"><use href="#${m}4" x="-4.6" y="-1.2"/><use href="#${m}2" x="3.6" y="-.8"/><use href="#${m}1"/></g>\n`;
    out += `<g id="${n}2"><use href="#${m}5" x="4.4" y="-1.3"/><use href="#${m}3" x="-3.6" y="-.5"/><use href="#${m}2" x=".6" y=".4"/></g>\n`;
    out += `<g id="${n}3"><use href="#${m}2" x="-3.2" y="-1"/><use href="#${m}4" x="4" y="-.3"/><use href="#${m}1" x=".2" y=".5"/></g>\n`;
  }
  for (const [o, m] of [['o', 'm'], ['q', 'r']]) {
    out += `<g id="${o}1"><use href="#${m}6" x="-3.8" y="-.8"/><use href="#${m}5" x="3.4" y="-.5"/><use href="#${m}4" y=".4"/></g>\n`;
    out += `<g id="${o}2"><use href="#${m}4" x="3.2" y="-1"/><use href="#${m}6" x="-3" y=".2"/><use href="#${m}5" x=".8" y=".6"/></g>\n`;
  }
  for (const [prefix, fill, shade] of [['h', 'hill', 'hillShade'], ['k', 'dryHill', 'dryHillShade']]) {
    out += `<g id="${prefix}1"><ellipse cx=".8" cy=".7" rx="3.6" ry=".9" fill="{shadow}"/><path d="M-3.4.8C-2.8-1.6-1.2-2.6.1-2.6S3-1.4 3.6.8z" fill="{${fill}}"/><path d="M.1-2.6C1.6-2.6 3-1.4 3.6.8H.9C1.3-.6 1-1.8.1-2.6z" fill="{${shade}}"/><path d="M-2.3-.5C-1.9-1.4-1.2-2-.4-2.2" fill="none" stroke="{hillHi}" stroke-width=".35" stroke-linecap="round" opacity=".7"/></g>\n`;
    out += `<g id="${prefix}2"><ellipse cx=".6" cy=".55" rx="2.6" ry=".7" fill="{shadow}"/><path d="M-2.5.6C-2-1.1-.9-1.8.1-1.8S2.2-1 2.6.6z" fill="{${fill}}"/><path d="M.1-1.8C1.2-1.8 2.2-1 2.6.6H.7C1-.4.8-1.3.1-1.8z" fill="{${shade}}"/></g>\n`;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
lap('waves');
// Assembly
// ---------------------------------------------------------------------------------------------

const landD = landRings.map(r => pathD(oriented(simplify(r.pts, 0.22), 1), true)).join('');
const lakeD = waterRings.map(r => pathD(simplify(r.pts, 0.2), true)).join('');

const seaPatches = (() => {
  const f = new Float32Array(NX * NY);
  for (let jy = 0; jy < NY; jy++) for (let ix = 0; ix < NX; ix++) f[jy * NX + ix] = fbm((ix * S) / 140, (jy * S) / 140, 501, 3);
  return contours(f, NX, NY, S, 0.56).map(l => chaikin(simplify(l, 2), 2, true)).filter(l => Math.abs(area(l)) > 200).map(l => pathD(l, true)).join('');
})();
const foamD = seaContour(4.5).map(l => pathD(l, true)).join('');
const surfD = seaContour(9).map(l => pathD(chaikin(simplify(l, 1), 1, true), true)).join('');

lap('sea-layers');
const biomeLayers = [
  ['light', layer(b => b.light, 0.5)],
  ['lush', layer(b => b.lush * (1 - b.steppe) * (1 - b.desert), 0.5)],
  ['steppe', layer(b => b.steppe, 0.4)],
  ['steppe2', layer(b => b.steppe * (0.6 + 0.6 * b.light), 0.62)],
  ['med', layer(b => b.med * (1 - b.desert * 0.5), 0.45)],
  ['med2', layer(b => b.med * (0.5 + b.light * 0.7), 0.62)],
  ['savanna', layer(b => b.savanna, 0.45)],
  ['desert', layer(b => b.desert, 0.3)],
  ['desert2', layer(b => b.desert, 0.6)],
  ['desert3', layer(b => b.desert * (0.75 + 0.5 * b.light), 0.88)],
  ['heath', layer(b => b.cold, 0.45)],
  ['heath2', layer(b => b.cold * (0.5 + b.lush * 0.8), 0.75)],
  ['tundra', layer(b => b.tundra, 0.5)],
];

lap('biome-layers');
const riverSvg = riverLines.map(pts => {
  const n = pts.length;
  const a = Math.floor(n * 0.35), b = Math.floor(n * 0.7);
  return `<path d="${pathD(pts.slice(0, a + 1), false)}" stroke-width=".55"/><path d="${pathD(pts.slice(a, b + 1), false)}" stroke-width=".85"/><path d="${pathD(pts.slice(b), false)}" stroke-width="1.2"/>`;
}).join('');
const riverHiSvg = riverLines.map(pts => pathD(pts.slice(Math.floor(pts.length * 0.35)), false)).join('');

const LABELS = [
  ['THE OCEAN SEA', 250, 395, 14, 4, 0, 'sea'],
  ['NORTH SEA', 612, 232, 6, 1.6, -18, 'sea'],
  ['BALTIC SEA', 790, 250, 6, 1.6, -12, 'sea'],
  ['MEDITERRANEAN SEA', 790, 615, 10, 3.2, 0, 'sea'],
  ['BLACK SEA', 985, 433, 8, 2.5, 0, 'sea'],
  ['CASPIAN SEA', 1268, 470, 6.5, 1.8, 72, 'sea'],
  ['RED SEA', 1085, 765, 7, 2, 58, 'sea'],
  ['GULF OF GUINEA', 410, 1150, 10, 3, 0, 'sea'],
  ['BAY OF BISCAY', 395, 418, 5, 1.2, 0, 'sea'],
  ['SAHARA', 660, 790, 20, 9, 0, 'land'],
  ['ARABIA', 1245, 805, 13, 5, 0, 'land'],
];
const labelSvg = LABELS.map(([t, x, y, size, ls, rot, kind]) =>
  `<text x="${x}" y="${y}" font-size="${size}" letter-spacing="${ls}" fill="{${kind === 'sea' ? 'seaLabel' : 'landLabel'}}"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}>${t}</text>`).join('');

props.sort((a, b) => a[0] - b[0]);

function paint(pal) {
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<!-- The House of Niccolò: the countryside, painted by scripts/build-map.mjs. Generated; do not edit. -->
<defs>
<path id="L" d="${landD}"/>
<clipPath id="c"><use href="#L"/></clipPath>
<pattern id="g" width="9" height="9" patternUnits="userSpaceOnUse"><path d="M1 3l.3-.9.3.9M5.5 7.5l.3-.9.3.9M6 2l.25-.7.25.7M2.5 7l.2-.6.2.6" fill="none" stroke="{tuft}" stroke-width=".25"/></pattern>
<pattern id="r" width="1.1" height="1.1" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><path d="M0 .55h1.1" stroke="{furrow}" stroke-width=".32"/></pattern>
<radialGradient id="v" cx=".5" cy=".46" r=".72"><stop offset=".62" stop-color="{vignette}" stop-opacity="0"/><stop offset="1" stop-color="{vignette}"/></radialGradient>
${SYMBOLS}
</defs>
<rect width="${W}" height="${H}" fill="{sea}"/>
<path d="${seaPatches}" fill="{seaMid}" fill-rule="evenodd"/>
<path d="${surfD}" fill="none" stroke="{wave}" stroke-width=".35" stroke-dasharray="1.2 2.6" opacity=".7"/>
<g>${waves.join('')}</g>
<use href="#L" fill="none" stroke="{shallow}" stroke-width="15" stroke-linejoin="round" opacity=".45"/>
<use href="#L" fill="none" stroke="{shallow}" stroke-width="8" stroke-linejoin="round" opacity=".7"/>
<use href="#L" fill="none" stroke="{shallowHi}" stroke-width="4" stroke-linejoin="round" opacity=".85"/>
<path d="${foamD}" fill="none" stroke="{foam}" stroke-width=".3" stroke-dasharray="2 1.4" opacity=".75"/>
<use href="#L" fill="none" stroke="{surf}" stroke-width="2.9" stroke-linejoin="round"/>
<use href="#L" fill="none" stroke="{sandDark}" stroke-width="2.1" stroke-linejoin="round"/>
<use href="#L" fill="none" stroke="{sand}" stroke-width="1.5" stroke-linejoin="round"/>
<use href="#L" fill="{land}"/>
<g clip-path="url(#c)">
${biomeLayers.map(([k, d]) => `<path d="${d}" fill="{${k}}" fill-rule="evenodd"/>`).join('\n')}
<rect width="${W}" height="${H}" fill="url(#g)"/>
<g>${ripples.join('')}</g>
</g>
<g fill="none" stroke="{river}" stroke-linecap="round" stroke-linejoin="round">${riverSvg}</g>
<path d="${riverHiSvg}" fill="none" stroke="{riverHi}" stroke-width=".25" stroke-linecap="round" opacity=".8"/>
<path d="${lakeD}" fill="{shallow}" stroke="{sandDark}" stroke-width=".6"/>
<path d="${fieldPaths.fa.join('')}" fill="{fieldA}"/>
<path d="${fieldPaths.fb.join('')}" fill="{fieldB}"/>
<path d="${fieldPaths.fc.join('')}" fill="{fieldC}"/>
<path d="${fieldPaths.fd.join('')}" fill="{fieldD}"/>
<path d="${[...fieldPaths.fa, ...fieldPaths.fc].join('')}" fill="url(#r)"/>
<g>${props.map(p => p[1]).join('')}</g>
<g font-family="Georgia, 'Times New Roman', serif" font-style="italic" text-anchor="middle" opacity=".8">${labelSvg}</g>
<rect width="${W}" height="${H}" fill="url(#v)"/>
</svg>
`;
  return body.replace(/\{(\w+)\}/g, (m, k) => {
    if (!(k in pal)) throw new Error(`palette has no ${k}`);
    return pal[k];
  });
}

// ---------------------------------------------------------------------------------------------
lap('paint-def');
// Output
// ---------------------------------------------------------------------------------------------

if (problems.length) {
  console.error('The map does not hold together:\n  ' + problems.join('\n  '));
  if (!process.argv.includes('--force')) process.exit(1);
}

// One file, painted by day. The dusk palette travels beside it as a colour-for-colour table: MapView
// fetches the file once and swaps every colour, so the night map costs no second download.
const day = Object.values(PALETTES.day);
const dupes = day.filter((c, i) => day.indexOf(c) !== i);
if (dupes.length) throw new Error(`day colours must be unique to be swapped: ${dupes.join(', ')}`);
const dusk = Object.fromEntries(Object.entries(PALETTES.day).map(([k, c]) => [c, PALETTES.dusk[k]]));
const svg = paint(PALETTES.day);
const stray = (svg.match(/#[0-9a-f]{6}\b|rgba\([^)]*\)/gi) ?? []).filter(c => !(c in dusk));
if (stray.length) throw new Error(`colours outside the palette: ${[...new Set(stray)].join(', ')}`);
writeFileSync(path.join(PKG, 'public/terrain.svg'), svg);
for (const f of ['world.svg', 'terrain-day.svg', 'terrain-dusk.svg']) {
  const p = path.join(PKG, 'public', f);
  if (existsSync(p)) unlinkSync(p);
}
writeFileSync(
  path.join(PKG, 'src/content/map-lanes.json'),
  JSON.stringify({
    $comment: 'Generated by scripts/build-map.mjs. lanes: the drawn path of every route, keyed "a|b|kind" with a < b, from a to b. ports: the unit vector from each port towards open water. ground: the sheet in 4-unit cells, each row run-length coded (kind 0 sea, 1 land, 2 lake, then the run in base 36). dusk: each colour of public/terrain.svg and its night colour.',
    lanes,
    ports: portFacing,
    ground,
    dusk,
  }) + '\n',
);
if (process.env.MAP_DEBUG_DIR) {
  // A night copy to look at without a browser: MAP_DEBUG_DIR=/tmp node scripts/build-map.mjs
  writeFileSync(path.join(process.env.MAP_DEBUG_DIR, 'terrain-dusk.svg'), paint(PALETTES.dusk));
}
console.log(`terrain.svg ${(svg.length / 1024).toFixed(0)} KB, ${Object.keys(lanes).length} lanes, ${props.length} props, ${waves.length} waves`);

if (DEBUG) {
  const kb = s => (s.length / 1024).toFixed(0) + 'K';
  console.log({ land: kb(landD), lakes: kb(lakeD), sea: kb(seaPatches), foam: kb(foamD), surf: kb(surfD), rivers: kb(riverSvg + riverHiSvg),
    fields: kb(Object.values(fieldPaths).flat().join('')), props: kb(props.map(p => p[1]).join('')), waves: kb(waves.join('')), ripples: kb(ripples.join('')),
    biomes: biomeLayers.map(([k, d]) => k + ':' + kb(d)).join(' ') });
  const counts = {};
  for (const [, p] of props) { const id = p.slice(11, 13); counts[id] = (counts[id] || 0) + 1; }
  console.log(counts);
}
