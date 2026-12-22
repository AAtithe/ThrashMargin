/**
 * The chart's small loops as path morphs, not transforms.
 *
 * Measured on a phone-sized pane at 4x CPU slowdown: a CSS transform animated on an SVG element
 * (a pennant's skew, a dolphin's arc) costs every frame a style pass, a paint and a re-layering of
 * the page, and a few dozen of them on screen held the chart at 30 frames a second or worse with
 * nobody touching it. Opacity is cheap, and so is animating a path's own shape (the CSS `d`
 * property): the browser repaints the one path and touches nothing else. So each little flag,
 * spout, dolphin and cloud of cloth flutters by morphing between copies of its own outline that
 * have been put through the old transform here, once, at load. The motion matches the old
 * keyframes (the same transforms at the same moments, about the same origin).
 *
 * Every class below is also worn with `tr-map-anim`, so Motion off and prefers-reduced-motion stop
 * it, and the element's `d` attribute is the unmoved outline, which is what shows then. A browser
 * that cannot animate `d` (Safari) gets the same motion as a transform (MORPH_FALLBACK_CSS, below).
 */

type Mat = [number, number, number, number, number, number]; // a b c d e f, as in SVG matrix()

const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const translate = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
const scale = (sx: number, sy = sx): Mat => [sx, 0, 0, sy, 0, 0];
const skewY = (deg: number): Mat => [1, Math.tan((deg * Math.PI) / 180), 0, 1, 0, 0];
const rotate = (deg: number): Mat => {
  const r = (deg * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
};
/** `transform: ...` about an origin, as CSS applies it. */
const about = (ox: number, oy: number, m: Mat): Mat => mul(mul(translate(ox, oy), m), translate(-ox, -oy));

const fmt = (v: number) => {
  const r = Math.round(v * 100) / 100;
  return Object.is(r, -0) ? '0' : String(r);
};

/**
 * A path put through a matrix. Absolute M, L, Q, C and relative m, l, q, c are understood (the
 * chart's flags and clouds use no others); relative steps take the matrix's linear part only.
 */
export function transformPath(d: string, m: Mat): string {
  const out: string[] = [];
  const re = /([MLQCZmlqcz])([^MLQCZmlqcz]*)/g;
  let hit: RegExpExecArray | null;
  let first = true;
  while ((hit = re.exec(d))) {
    const cmd = hit[1];
    const nums = (hit[2].match(/-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []).map(Number);
    if (cmd === 'Z' || cmd === 'z') {
      out.push('Z');
      continue;
    }
    // The opening m is absolute by the spec.
    const rel = cmd === cmd.toLowerCase() && !(first && cmd === 'm');
    const pts: string[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const [x, y] = [nums[i], nums[i + 1]];
      const px = rel ? m[0] * x + m[2] * y : m[0] * x + m[2] * y + m[4];
      const py = rel ? m[1] * x + m[3] * y : m[1] * x + m[3] * y + m[5];
      pts.push(`${fmt(px)} ${fmt(py)}`);
    }
    out.push(`${first && cmd === 'm' ? 'M' : cmd}${pts.join(' ')}`);
    first = false;
  }
  return out.join(' ');
}

/**
 * Safari (and any engine that cannot animate `d`) gets the same motion as a transform instead: for
 * each morph, keyframes moving the element by the very matrices its outline was put through, and a
 * rule pointing the class at them, collected here and emitted inside
 * `@supports not (d: path("M0 0"))`, so engines that can morph never see them. The transform is
 * applied about the element's own origin (`transform-box: view-box; transform-origin: 0 0`, the
 * same frame as a `transform` attribute), which is why no animated outline carries a `transform`
 * attribute of its own (a ship's pennant is placed by a group around it). The class, its
 * `tr-map-anim` partner and the culling are unchanged, so Motion off, prefers-reduced-motion and the
 * pane's culling stop these exactly as they stop the morphs.
 */
const fallback: string[] = [];

const matrixCss = (m: Mat) => `matrix(${m.map(fmt).join(',')})`;

/** Keyframes morphing `d` through `frames` ([percent, matrix, extra declarations]). */
function morph(name: string, d: string, frames: [string, Mat, string?][]): string {
  fallback.push(
    `@keyframes ${name}-t{${frames.map(([at, m, extra]) => `${at}{transform:${matrixCss(m)}${extra ? `;${extra}` : ''}}`).join('')}}` +
      `.${name}{animation-name:${name}-t;transform-box:view-box;transform-origin:0 0}`,
  );
  return `@keyframes ${name}{${frames.map(([at, m, extra]) => `${at}{d:path("${transformPath(d, m)}")${extra ? `;${extra}` : ''}}`).join('')}}`;
}

/** The flutter: the old `skewY(9deg) scaleX(.86)` at 35% and `skewY(-5deg) scaleX(.95)` at 70%. */
function flutter(name: string, d: string, ox: number, oy: number): string {
  const I: Mat = [1, 0, 0, 1, 0, 0];
  return morph(name, d, [
    ['0%,100%', I],
    ['35%', about(ox, oy, mul(skewY(9), scale(0.86, 1)))],
    ['70%', about(ox, oy, mul(skewY(-5), scale(0.95, 1)))],
  ]) + `.${name}{animation:${name} 1.5s ease-in-out infinite}`;
}

/** The outlines, each drawn at its staff (the element is placed by its parent's transform). */
export const FLAG = {
  /** A fort's pennant, flying west from the pole at x = 0. */
  fort: 'M0 0 L-10 2.2 L0 4.4 Z',
  /** The home port's swallow-tail. */
  home: 'M0 0 L-11 1.4 L-9 3.2 L-11 5 L0 5.4 Z',
  /** A rival's house pennant at the main truck (a plain triangle, bible 4.16). */
  shipTri: 'M0 0 L7.8 2.1 L0 4.2 Z',
  /** The viewer's own house pennant (a swallow-tail). */
  shipSwallow: 'M0 0 L7.4 1 L5.4 2.1 L7.4 3.2 L0 4.2 Z',
  /** A flag on the plotted course. */
  route: 'M3 -22 L19 -18.5 L3 -15 Z',
  /** The letter of marque's black swallow-tail and its band of colour. */
  marque: 'M0.4 -11 L11 -10.2 L7.6 -7.6 L11 -5 L0.4 -4.2 Z',
  marqueBand: 'M0.8 -8.4 L8.6 -8.2 L8.6 -7 L0.8 -6.8 Z',
} as const;

export const SPOUT = 'M3 -3.4 Q2 -7 -0.5 -8.4 M3 -3.4 Q3.2 -7.4 5.6 -8.6 M3 -3.4 L3 -9';
export const DOLPHIN = 'M-3.4 0.6 Q-1 -2.2 2.8 -0.8 Q3.6 -0.3 4.4 -0.6 Q3.4 0.4 2.4 0.4 Q-0.6 0.2 -3.4 0.6 Z M-0.4 -1.3 L0.6 -2.8 L1.4 -1.2';
export const GULL = 'M-3 0 Q-1.5 -1.6 0 0 Q1.5 -1.6 3 0';
export const CLOTH_TABLE = 'M-8.5 -8.6 q1.5 -2.6 4 -1.6 q1.6 -2.4 4.2 -0.9 q2.3 -1.9 4.4 0 q2.4 -0.6 3 1.8 Z';
export const CLOTH_SUGARLOAF = 'M-6 -8 q1.4 -2 3.6 -1.2 q1.6 -1.8 3.6 -0.6 q1.8 -0.8 2.6 0.9 Z';

/** The dolphin's leap, sampled finely so the straight-line morph between samples reads as an arc. */
function dolphin(): string {
  // The old keyframes: 0% at (0,1) turned -38deg, 5% at (4,-4) level, 8% at (8,1) turned 38deg;
  // visible from 2% to 8%, about her own centre (the outline's box centre, (0.5, -1.1)).
  const key: [number, number, number, number][] = [[0, 0, 1, -38], [5, 4, -4, 0], [8, 8, 1, 38]];
  const at = (p: number) => {
    const k = p <= 5 ? 0 : 1;
    const [p0, x0, y0, r0] = key[k];
    const [p1, x1, y1, r1] = key[k + 1];
    const t = Math.min(1, Math.max(0, (p - p0) / (p1 - p0)));
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, r: r0 + (r1 - r0) * t };
  };
  const frame = (p: number) => {
    const f = at(p);
    return mul(translate(f.x, f.y), about(0.5, -1.1, rotate(f.r)));
  };
  const frames: [string, Mat, string?][] = [];
  for (let p = 0; p <= 8; p += 1) frames.push([`${p}%`, frame(p), p === 0 ? 'opacity:0' : p >= 2 ? 'opacity:1' : undefined]);
  frames.push(['9%,100%', frame(8), 'opacity:0']);
  return morph('tr-map-dolphin', DOLPHIN, frames) + '.tr-map-dolphin{animation:tr-map-dolphin 14s ease-in-out infinite;opacity:0}';
}

const I: Mat = [1, 0, 0, 1, 0, 0];

export const MORPH_CSS = [
  flutter('tr-map-fl-fort', FLAG.fort, 0, 2.2),
  flutter('tr-map-fl-home', FLAG.home, 0, 2.7),
  flutter('tr-map-fl-tri', FLAG.shipTri, 0, 2.1),
  flutter('tr-map-fl-swallow', FLAG.shipSwallow, 0, 2.1),
  flutter('tr-map-fl-route', FLAG.route, 3, -18.5),
  // The marque's flag and band flutter as one (the old group's box: origin at its left middle).
  flutter('tr-map-fl-marque', FLAG.marque, 0.4, -7.6),
  flutter('tr-map-fl-marqueband', FLAG.marqueBand, 0.4, -7.6),
  // The whale's blow: grows from its foot and fades (the old scale .3, 1 and 1.25).
  morph('tr-map-spout', SPOUT, [
    ['0%,70%', about(2.55, -3.4, scale(0.3)), 'opacity:0'],
    ['73%', I, 'opacity:.95'],
    ['80%', about(2.55, -3.4, scale(1.25)), 'opacity:0'],
    ['100%', about(2.55, -3.4, scale(1.25)), 'opacity:0'],
  ]) + '.tr-map-spout{animation:tr-map-spout 24s ease-out infinite;opacity:0}',
  dolphin(),
  // A gull's wingbeat (the old scaleY to -0.4 about the wing roots).
  morph('tr-map-flap', GULL, [['0%,100%', I], ['50%', about(0, 0, scale(1, -0.4))]]) + '.tr-map-flap{animation:tr-map-flap .7s ease-in-out infinite}',
  // A cloud of cloth drifting half a unit either way along the mountain.
  morph('tr-map-cloth-t', CLOTH_TABLE, [['0%,100%', translate(-0.6, 0)], ['50%', translate(0.6, 0)]]) + '.tr-map-cloth-t{animation:tr-map-cloth-t 7s ease-in-out infinite}',
  morph('tr-map-cloth-s', CLOTH_SUGARLOAF, [['0%,100%', translate(-0.6, 0)], ['50%', translate(0.6, 0)]]) + '.tr-map-cloth-s{animation:tr-map-cloth-s 7s ease-in-out infinite}',
].join('\n');

/** The transform fallback's rules on their own (unwrapped), for a test that forces that path. */
export const MORPH_FALLBACK_RULES = fallback.join('\n');

/** The fallback as emitted with the chart: only where `d` cannot be animated (Safari). */
export const MORPH_FALLBACK_CSS = `@supports not (d: path("M0 0")){${MORPH_FALLBACK_RULES}}`;
