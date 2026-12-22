import { useEffect, useState } from 'react';
import { CHART as BACKDROP, VB_HEIGHT, VB_WIDTH } from '../../sim/geography';

/**
 * The chart's soft painting, baked once into two bitmaps and reused for every frame.
 *
 * Blurs are what make water and land read as painted rather than drawn, and blurs are what a
 * browser re-runs on every pan if they live in the SVG as filters. So they are painted here, once
 * per colour scheme, onto canvases at a modest resolution (soft things survive enlargement), and
 * the chart places the results as plain images:
 *
 *   under   beneath the land: a wide mid-blue deepening, a turquoise shallows glow feathering into
 *           the sea, and the land's soft drop shadow on the water to the south-east.
 *   relief  over the land, clipped to it by the chart: inland ground darkening to olive, a
 *           highlight on north-west shores and a shadow on south-east ones (light from the top left).
 *
 * Each landmass is painted at three offsets (one world either side) so a glow crossing the date
 * line arrives from its neighbour. The colours come from the `--tr-*` tokens, read at bake time,
 * and the bake reruns when the colour scheme changes.
 *
 * Blurs use the canvas shadow (shadowBlur), which every browser supports, unlike ctx.filter: the
 * shape is drawn far off the canvas and only its shadow lands on it.
 */

/** Pixels per chart unit for the crisp parts of the bake (the rims); wide glows go smaller. */
let K = 0.8;
const OFF = 20000;
const COPIES = [-VB_WIDTH, 0, VB_WIDTH];

export interface Baked {
  under: string;
  relief: string;
  grain: string;
}

function token(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  return [c, ctx];
}

/**
 * Paint the land's blurred shadow in `colour`, offset by (dx, dy) chart units.
 *
 * A wide blur is painted on a small canvas, where its radius is only a few pixels, then scaled up
 * smoothly onto the target: soft shapes lose nothing by it, and a 70-unit glow costs what a
 * 5-pixel one does. (Painted at full size, the wide glows took seconds on a software canvas.)
 */
function blurredLand(ctx: CanvasRenderingContext2D, land: Path2D, colour: string, blur: number, alpha: number, dx = 0, dy = 0) {
  const kk = Math.min(K, 5 / blur);
  const [small, sc] = canvas(Math.ceil(VB_WIDTH * kk), Math.ceil(VB_HEIGHT * kk));
  sc.shadowColor = colour;
  sc.shadowBlur = blur * kk;
  sc.shadowOffsetX = OFF;
  sc.fillStyle = '#000';
  for (const ox of COPIES) {
    sc.setTransform(kk, 0, 0, kk, (ox + dx) * kk - OFF, dy * kk);
    sc.fill(land);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

/**
 * The deep-water band: the far ocean (the Southern Ocean, the mid-Pacific, the heart of the
 * Atlantic) darkened towards `--tr-sea-abyss`, so open water has a third depth beyond the shallows
 * and the mid blue. Everything more than about `reach` units from any coast, feathered by `feather`.
 * Painted small (it is soft) and scaled up.
 */
function deepBand(ctx: CanvasRenderingContext2D, land: Path2D, colour: string, reach: number, feather: number, alpha: number) {
  const kk = 0.12;
  const w = Math.ceil(VB_WIDTH * kk);
  const h = Math.ceil(VB_HEIGHT * kk);
  // The near-land mask: the land dilated by `reach` (a wide stroke round it), then blurred.
  const [mask, m] = canvas(w, h);
  m.fillStyle = '#000';
  m.strokeStyle = '#000';
  m.lineJoin = 'round';
  m.lineWidth = reach * 2;
  for (const ox of COPIES) {
    m.setTransform(kk, 0, 0, kk, ox * kk, 0);
    m.fill(land);
    m.stroke(land);
  }
  const [soft, sc] = canvas(w, h);
  sc.shadowColor = '#000';
  sc.shadowBlur = feather * kk;
  sc.shadowOffsetX = OFF;
  sc.setTransform(1, 0, 0, 1, -OFF, 0);
  sc.drawImage(mask, 0, 0);
  sc.drawImage(mask, 0, 0);
  // The band: everything, minus the near-land mask.
  const [band, b] = canvas(w, h);
  b.fillStyle = colour;
  b.fillRect(0, 0, w, h);
  b.globalCompositeOperation = 'destination-out';
  b.drawImage(soft, 0, 0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(band, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

/** Blur an existing canvas onto `ctx` as a shadow in `colour`. */
function blurredImage(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, colour: string, blur: number, alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = colour;
  ctx.shadowBlur = blur * K;
  ctx.shadowOffsetX = OFF;
  ctx.setTransform(1, 0, 0, 1, -OFF, 0);
  ctx.drawImage(src, 0, 0);
  ctx.restore();
}

/** The land's rim on the side facing (sx, sy): land minus land shifted the other way. */
function rim(land: Path2D, w: number, h: number, sx: number, sy: number): HTMLCanvasElement {
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = '#fff';
  for (const ox of COPIES) {
    ctx.setTransform(K, 0, 0, K, ox * K, 0);
    ctx.fill(land);
  }
  ctx.globalCompositeOperation = 'destination-out';
  for (const ox of COPIES) {
    ctx.setTransform(K, 0, 0, K, (ox - sx) * K, -sy * K);
    ctx.fill(land);
  }
  return c;
}

/**
 * As a data URL. Synchronous and a few milliseconds for these sizes; toBlob's PNG encode was queued
 * at idle priority and took about a second to come back, leaving the chart unpainted meanwhile.
 */
function toUrl(c: HTMLCanvasElement): Promise<string> {
  return Promise.resolve(c.toDataURL('image/png'));
}

/** A 160px tile of paper grain, the same every time (a fixed LCG, not Math.random). */
function grainTile(dark: boolean): HTMLCanvasElement {
  const n = 160;
  const [c, ctx] = canvas(n, n);
  const img = ctx.createImageData(n, n);
  let s = 0x2f6b3a;
  for (let i = 0; i < n * n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const v = s >>> 24;
    const lum = dark ? 255 : 40;
    img.data[i * 4] = lum;
    img.data[i * 4 + 1] = lum;
    img.data[i * 4 + 2] = lum;
    img.data[i * 4 + 3] = v > 150 ? (v - 150) * 0.55 : 0;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function bake(k = 0.8): Promise<Baked> {
  K = k;
  const dark = document.documentElement.dataset.theme === 'dark';
  const land = new Path2D(BACKDROP.land.join(' '));
  const w = Math.round(VB_WIDTH * K);
  const h = Math.round(VB_HEIGHT * K);

  const seaMid = token('--tr-sea-mid', '#2c86a6');
  const shallow = token('--tr-sea-shallow', '#5cc6c2');
  const jungleDark = token('--tr-jungle-dark', '#2c5424');
  const foam = token('--tr-sea-foam', '#e9f4ef');
  const abyss = token('--tr-sea-abyss', dark ? '#06131e' : '#154866');
  const landShadow = token('--tr-land-shadow', dark ? 'rgba(0,0,0,.55)' : 'rgba(10,30,40,.28)');
  const reliefLight = token('--tr-relief-light', dark ? 'rgba(255,214,150,.16)' : 'rgba(255,248,220,.35)');
  const reliefShade = token('--tr-relief-shade', dark ? 'rgba(0,0,0,.50)' : 'rgba(20,40,10,.30)');

  // Under the land.
  const [under, u] = canvas(w, h);
  // Far from every coast the ocean deepens (the Southern Ocean, the mid-Pacific).
  deepBand(u, land, abyss, 62, 46, dark ? 0.55 : 0.6);
  blurredLand(u, land, seaMid, 70, dark ? 0.55 : 0.6);
  blurredLand(u, land, shallow, 26, dark ? 0.9 : 0.75);
  blurredLand(u, land, shallow, 9, dark ? 1 : 0.9);
  // By lantern light the shallows need a luminous edge of their own, or the coast sinks into the
  // night sea: a tight foam-tinted glow just off the shore.
  if (dark) {
    blurredLand(u, land, shallow, 4, 0.9);
    blurredLand(u, land, foam, 3.5, 0.28);
  }
  // The land's drop shadow on the water, to the south-east (light from the top left). The token
  // carries its own alpha; the bake applies it at full strength.
  blurredLand(u, land, landShadow, 7, 1, 3.5, 4.5);
  if (!dark) blurredLand(u, land, landShadow, 7, 0.55, 3.5, 4.5);

  // Over the land.
  const [relief, r] = canvas(w, h);
  blurredLand(r, land, jungleDark, 46, dark ? 0.62 : 0.55);
  // Light from the top left: a highlight on north-west shores, a shade on south-east ones. Dark mode
  // reads the same relief by moonlight, cooler and stronger, or the land goes flat.
  blurredImage(r, rim(land, w, h, -5, -5), dark ? 'rgba(196,218,255,1)' : 'rgba(255,248,222,1)', 7, dark ? 0.42 : 0.5);
  blurredImage(r, rim(land, w, h, 5, 5), dark ? 'rgba(0,0,0,1)' : 'rgba(30,40,12,1)', 8, dark ? 0.78 : 0.42);
  blurredImage(r, rim(land, w, h, 9, 9), reliefShade, 12, 1);
  if (dark) {
    // A moonlit rim: a fine bright edge along the north-west coasts, and the lamp's warm catch on
    // the same shores (--tr-relief-light).
    blurredImage(r, rim(land, w, h, -1.6, -1.6), 'rgba(214,230,255,1)', 1.6, 0.55);
    blurredImage(r, rim(land, w, h, -3, -3), reliefLight, 3, 1);
    // And a broad, faint inland lift so the interiors are not a single flat olive.
    blurredImage(r, rim(land, w, h, -14, -14), 'rgba(170,200,160,1)', 18, 0.16);
  }

  const [underUrl, reliefUrl, grainUrl] = await Promise.all([toUrl(under), toUrl(relief), toUrl(grainTile(dark))]);
  return { under: underUrl, relief: reliefUrl, grain: grainUrl };
}

/**
 * The baked painting for the current colour scheme, or null while it is being painted (the chart
 * draws a plain vector fallback meanwhile). Rebakes when `data-theme` changes on <html>.
 */
export function useBakedChart(): Baked | null {
  const [theme, setTheme] = useState(() => (typeof document !== 'undefined' ? document.documentElement.dataset.theme ?? '' : ''));
  const [baked, setBaked] = useState<{ theme: string; urls: Baked } | null>(null);
  useEffect(() => {
    const el = document.documentElement;
    const mo = new MutationObserver(() => setTheme(el.dataset.theme ?? ''));
    mo.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    let made: Baked | null = null;
    // After first paint, so the bake never holds up the game screen appearing.
    const t = window.setTimeout(() => {
      bake()
        .then(urls => {
          made = urls;
          if (live) setBaked({ theme, urls });
          else revoke(urls);
        })
        .catch(() => {
          // No canvas (very old browser, or a test DOM): the vector fallback stays.
        });
    }, 30);
    return () => {
      live = false;
      window.clearTimeout(t);
      if (made) {
        const m = made;
        // Keep the old images on screen until the new bake lands, then let them go.
        window.setTimeout(() => revoke(m), 4000);
      }
    };
  }, [theme]);
  return baked?.urls ?? null;
}

function revoke(b: Baked) {
  for (const u of [b.under, b.relief, b.grain]) if (u.startsWith('blob:')) URL.revokeObjectURL(u);
}
