import { useEffect, useRef } from 'react';
import { BUILD, Sketch, drawLoad } from '../game/art';
import { LOAD_ART } from '../game/scene';
import type { Good, Kind } from '../sim/types';

/** A good, drawn as it looks on a carrier's back. Decorative: the name or count always stands beside it. */
export function GoodIcon({ good, size = 24 }: { good: Good; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    const k = (size * 2) / (good === 'timber' || good === 'boards' ? 15 : good === 'arms' ? 13 : 11);
    g.setTransform(k, 0, 0, k, size, size * 1.62);
    g.clearRect(-20, -20, 40, 40);
    drawLoad(g, LOAD_ART[good], 0, 0);
    // Meal and oats share a sack; meal's is marked with a white cross band.
    if (good === 'meal') { g.fillStyle = '#f5f4ea'; g.fillRect(-2.4, -4.4, 4.8, 1.3); }
  }, [good, size]);
  return <canvas ref={ref} width={size * 2} height={size * 2} style={{ width: size, height: size, flex: 'none' }} aria-hidden="true" />;
}

const PICTURE: Record<Kind, [string, number]> = { hall: ['hall', 236], cottage: ['cottage', 66], woodcutter: ['woodcutter', 74], coppice: ['coppice', 72], sawpit: ['saw', 88], quarry: ['quarry', 108], farm: ['farm', 112], mill: ['mill', 92], bakehouse: ['bakehouse', 78], peat: ['peat', 72], fishery: ['fishery', 108], store: ['barn', 86],
  chapel: ['chapel', 112], meadow: ['meadow', 76], sheepfold: ['fold', 80], vaccary: ['byre', 90], malthouse: ['malthouse', 82], brewhouse: ['brewhouse', 84], weaver: ['weaver', 72], bridge: ['bridge', 112], fulling: ['fulling', 92], tannery: ['tannery', 104], slate: ['slate', 108], ironpit: ['ironpit', 92], charcoal: ['charcoal', 88], bloomery: ['bloomery', 94], smithy: ['smithy', 72], stable: ['stable', 88], market: ['cross', 104], quay: ['quay', 140] };

export function BuildingIcon({ kind, width = 62 }: { kind: Kind; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const height = Math.round(width * 0.72);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    const [art, span] = PICTURE[kind];
    const k = (width * 2) / span;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, width * 2, height * 2);
    g.setTransform(k, 0, 0, k, width * 0.96, height * 1.34);
    BUILD[art](new Sketch(g, 5, 1), kind === 'market' ? 2 : 0, 1);
  }, [kind, width, height]);
  return <canvas ref={ref} width={width * 2} height={height * 2} style={{ width, height }} aria-hidden="true" />;
}
