/** The art kit's surface (art.js is plain JavaScript, as the visual study wrote it). Drawing only: it never reads game state. */
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type LoadArt = 'log' | 'boards' | 'stone' | 'sack' | 'bread' | 'fish' | 'peat' | 'slate' | 'barley' | 'hay' | 'fleece' | 'hide' | 'ore' | 'charcoal' | 'malt' | 'web' | 'cloth' | 'leather' | 'iron' | 'dairy' | 'meat' | 'ale' | 'tools' | 'arms';
export const FY: number;
export const INK: string;
export function stream(seed: number): () => number;
export function hex(h: string): number[];
export function mix(a: number[], b: number[], t: number): number[];
export function tone(h: string, k: number): string;
export class Sketch {
  constructor(g: Ctx, seed?: number, season?: number);
  g: Ctx;
}
export const BUILD: Record<string, (s: Sketch, era: number, variant?: number) => void>;
export function wheel(g: Ctx, x: number, y: number, r: number, turn: number): void;
export function tree(g: Ctx, kind: 'oak' | 'ash' | 'birch' | 'thorn', seed: number, season: number): void;
export function sheep(g: Ctx, x: number, y: number, flip?: number): void;
export function person(g: Ctx, o: { x?: number; y?: number; dir?: number; phase?: number; coat?: string; hood?: string; load?: LoadArt | null; sit?: number; k?: number; gown?: number; tool?: 'scythe' | 'crook' | 'book' | null }): void;
export function drawLoad(g: Ctx, load: LoadArt | null, x: number, y: number): void;
export function carrier(g: Ctx, x: number, y: number, dir: number, phase: number, load: LoadArt | null, o?: { k?: number; idle?: number; hood?: string; ponyLoads?: (LoadArt | null)[] | null }): void;
