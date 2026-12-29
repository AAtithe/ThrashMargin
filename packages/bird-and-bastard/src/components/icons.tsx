import { SHADE_ALPHA } from '../game/kit';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { BUILDING_ROOM } from '../game/buildings/sorts';
import { RANK, hands } from '../game/hands';
import { drawLoad } from '../game/people';
import { bounds, lay, layShade, type Kept } from '../game/sprites';
import type { Good, Kind } from '../sim/types';

/** Each good is drawn about its own middle: how wide it is, and how high. */
const LONG: ReadonlySet<Good> = new Set<Good>(['timber', 'boards', 'iron', 'tools', 'arms']);

/** How often the browser has taken back what was on this canvas, and said so. `first` is done before it is drawn again. */
function useLost(ref: RefObject<HTMLCanvasElement | null>, first?: () => void): number {
  const [n, setN] = useState(0);
  const does = useRef(first);
  does.current = first;
  useEffect(() => {
    const c = ref.current;
    const lost = () => { does.current?.(); setN(x => x + 1); };
    c?.addEventListener('contextrestored', lost);
    return () => c?.removeEventListener('contextrestored', lost);
  }, [ref]);
  return n;
}

/** A good, drawn as it looks on a carrier's back. Decorative: the name or count always stands beside it. */
export function GoodIcon({ good, size = 24 }: { good: Good; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const lost = useLost(ref);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size * 2, size * 2);
    const k = (size * 2) / (LONG.has(good) ? 17 : 10.5);
    g.setTransform(k, 0, 0, k, size, size * (LONG.has(good) ? 1.3 : 1.72));
    g.lineCap = g.lineJoin = 'round';
    drawLoad(g, good, 0, 0);
  }, [good, size, lost]);
  return <canvas ref={ref} width={size * 2} height={size * 2} style={{ width: size, height: size, flex: 'none' }} aria-hidden="true" />;
}

/** Those that have been painted, and what waits for those that have not. They are few and small, and are kept as long as the page is. */
const pictures = new Map<Kind, Kept>();
const waiting = new Map<Kind, Set<() => void>>();
function painted(kind: Kind, draw: () => void): () => void {
  if (pictures.has(kind)) { draw(); return () => {}; }
  let all = waiting.get(kind);
  if (!all) {
    waiting.set(kind, (all = new Set()));
    hands().order(`picture/${kind}`, RANK.missing, () => ({ t: 'picture', ask: { of: { t: 'icon', kind }, room: BUILDING_ROOM(kind, 1), seed: 16, season: 1, res: 2 } }), d => {
      if (d.t !== 'picture') return;
      pictures.set(kind, d.p);
      waiting.get(kind)?.forEach(f => f());
      waiting.delete(kind);
    });
  }
  all.add(draw);
  return () => { waiting.get(kind)?.delete(draw); };
}

/** A building as it first stands, fitted to its frame. */
export function BuildingIcon({ kind, width = 62 }: { kind: Kind; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round(width * 0.72);
  const lost = useLost(ref, () => pictures.clear());
  useEffect(() => painted(kind, () => {
    const g = ref.current?.getContext('2d');
    const p = pictures.get(kind);
    if (!g || !p) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, width * 2, height * 2);
    const [l, t, r, b] = bounds(p);
    const k = Math.min((width * 2) / (r - l + 4), (height * 2) / (b - t + 4));
    g.setTransform(k, 0, 0, k, width - ((l + r) / 2) * k, height - ((t + b) / 2) * k);
    g.imageSmoothingQuality = 'high';
    g.globalAlpha = SHADE_ALPHA;
    layShade(g, p, 0, 0);
    g.globalAlpha = 1;
    lay(g, p, 0, 0);
  }), [kind, width, height, lost]);
  return <canvas ref={ref} width={width * 2} height={height * 2} style={{ width, height }} aria-hidden="true" />;
}
