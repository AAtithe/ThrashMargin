/**
 * What can be painted and kept: every building, tree, field, bridge and flag, each told in a few plain words (a Recipe)
 * so that a worker can be asked for it. Sprites (sprites.ts) decides which are wanted and holds them.
 */
import { drawField, drawOutcrop, drawScrub, drawTree } from './flora';
import { drawFlag, type FieldState, type Joined, type ScrubKind, type TreeKind } from './growing';
import type { P2 } from './kit';
import { paint, type Canvas, type Lend, type Picture } from './pad';
import { Stage } from './stage';
import { drawCannon, drawGear, drawTent } from './tents';
import type { Kind } from '../sim/types';
import { drawBridge, drawBridgeRail, drawBuilding, drawLive, drawRuin, drawSite, drawWorks } from './buildings';

export { pad, type Lend, type Pad, type Painted, type Picture, type Room } from './pad';

type Stock = Partial<Record<string, number>>;
export type Recipe =
  | { t: 'house'; kind: Kind; level: number; v: number; empty?: boolean }
  | { t: 'site'; kind: Kind; level: number; v: number; p: number; left: Stock }
  | { t: 'ruin'; kind: Kind; level: number; v: number; left: Stock }
  | { t: 'works'; kind: Kind; level: number; v: number }
  | { t: 'tree'; kind: TreeKind; v: number; age: number }
  | { t: 'rock'; v: number; left: 1 | 2 | 3 }
  | { t: 'deck' | 'rail'; ends: P2[]; level: number }
  | { t: 'field'; state: FieldState; v: number; joined: Joined; edge: 'wall' | 'balk' }
  | { t: 'flag'; at: number; blow: number; full: boolean; cloth: string }
  | { t: 'tent'; v: number; house: number; lord: boolean }
  | { t: 'gear'; v: number }
  /** For a hedge on the ground of a battle, which men stand behind. */
  | { t: 'scrub'; kind: ScrubKind; v: number }
  | { t: 'cannon'; face: number }
  /** A building as it first stands, at work, to be shown small on a panel. */
  | { t: 'icon'; kind: Kind };

function draw(st: Stage, r: Recipe): void {
  switch (r.t) {
    case 'house': drawBuilding(st, r.kind, r.level, r.v, r.empty); break;
    case 'site': drawSite(st, r.kind, r.level, r.v, r.p, r.left); break;
    case 'ruin': drawRuin(st, r.kind, r.level, r.v, r.left); break;
    case 'works': drawWorks(st, r.kind, r.level, r.v); break;
    case 'tree': drawTree(st, r.kind, r.v, r.age); break;
    case 'rock': drawOutcrop(st, r.v, r.left); break;
    case 'deck': drawBridge(st, r.ends, r.level); break;
    case 'rail': drawBridgeRail(st, r.ends, r.level); break;
    case 'field': drawField(st, r.state, r.v, st.season, r.joined, r.edge); break;
    case 'flag': drawFlag(st.g, 0, 0, r.at, r.blow, r.full, st.season, r.cloth); break;
    case 'tent': drawTent(st, r.v, r.house, r.lord); break;
    case 'gear': drawGear(st, r.v); break;
    case 'scrub': drawScrub(st, r.kind, r.v); break;
    case 'icon': drawBuilding(st, r.kind, 1, 1); st.at(1e9, () => drawLive(st.g as CanvasRenderingContext2D, r.kind, 1, 1, { on: true, t: 3, season: 1, wind: 0.6 })); break;
    case 'cannon': drawCannon(st, r.face); break;
  }
}

export interface PictureAsk extends Canvas { of: Recipe }
export const paintPicture = (a: PictureAsk, lend?: Lend): Picture => paint(a, (body, shade) => { const st = new Stage(body, shade, a.seed, a.season); draw(st, a.of); st.flush(); }, lend);
