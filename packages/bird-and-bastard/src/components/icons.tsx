import { useEffect, useRef } from 'react';
import { BUILDING_ROOM, drawBuilding, drawLive } from '../game/buildings';
import { SHADE_ALPHA } from '../game/kit';
import { drawLoad } from '../game/people';
import { Sprites, bounds, lay, layShade } from '../game/sprites';
import type { Good, Kind } from '../sim/types';

/** Each good is drawn about its own middle: how wide it is, and how high. */
const LONG: ReadonlySet<Good> = new Set<Good>(['timber', 'boards', 'iron', 'tools', 'arms']);

/** A good, drawn as it looks on a carrier's back. Decorative: the name or count always stands beside it. */
export function GoodIcon({ good, size = 24 }: { good: Good; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size * 2, size * 2);
    const k = (size * 2) / (LONG.has(good) ? 17 : 10.5);
    g.setTransform(k, 0, 0, k, size, size * (LONG.has(good) ? 1.3 : 1.72));
    g.lineCap = g.lineJoin = 'round';
    drawLoad(g, good, 0, 0);
  }, [good, size]);
  return <canvas ref={ref} width={size * 2} height={size * 2} style={{ width: size, height: size, flex: 'none' }} aria-hidden="true" />;
}

const pictures = new Sprites();

/** A building as it first stands, fitted to its frame. */
export function BuildingIcon({ kind, width = 62 }: { kind: Kind; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round(width * 0.72);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, width * 2, height * 2);
    const p = pictures.get(kind, BUILDING_ROOM(kind, 1), 16, 1, st => {
      drawBuilding(st, kind, 1, 1);
      st.at(1e9, () => drawLive(st.g as CanvasRenderingContext2D, kind, 1, 1, { on: true, t: 3, season: 1, wind: 0.6 }));
    }, { res: 2, now: true })!;
    const [l, t, r, b] = bounds(p);
    const k = Math.min((width * 2) / (r - l + 4), (height * 2) / (b - t + 4));
    g.setTransform(k, 0, 0, k, width - ((l + r) / 2) * k, height - ((t + b) / 2) * k);
    g.imageSmoothingQuality = 'high';
    g.globalAlpha = SHADE_ALPHA;
    layShade(g, p, 0, 0);
    g.globalAlpha = 1;
    lay(g, p, 0, 0);
  }, [kind, width, height]);
  return <canvas ref={ref} width={width * 2} height={height * 2} style={{ width, height }} aria-hidden="true" />;
}
