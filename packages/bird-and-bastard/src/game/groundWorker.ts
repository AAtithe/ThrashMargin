/// <reference lib="webworker" />
/** Paints ground squares off the page's own thread, so the clock and the hand never wait for it. */
import { buildMap } from '../sim/maps';
import type { MapSize } from '../sim/types';
import { Ground } from './ground';
import { paintChunk } from './paint';

export interface PaintAsk { seed: string; size: MapSize; season: number; cx: number; cy: number }
export interface PaintDone { key: string; season: number; cx: number; cy: number; data: ArrayBuffer }

let ground: { key: string; g: Ground } | null = null;
self.onmessage = (e: MessageEvent<PaintAsk>) => {
  const { seed, size, season, cx, cy } = e.data;
  const key = `${seed}/${size}`;
  if (ground?.key !== key) ground = { key, g: new Ground(buildMap(seed, size)) };
  const data = paintChunk(ground.g, season, cx, cy).buffer as ArrayBuffer;
  (self as unknown as Worker).postMessage({ key, season, cx, cy, data } satisfies PaintDone, [data]);
};
