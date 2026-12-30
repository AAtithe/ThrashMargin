/**
 * Which questions there are, and the chapter and the day of each: what the clock and a save have to know of them whether or not the questions themselves are
 * here (wings.ts). The words, and what comes of an answer, are in questions.ts, one to each of these.
 */
import { OUT } from './roadrules';
import { FIRST_YEAR, SEASON, YEAR } from './rules';

export interface Asked { id: string; chapter: number; at: number; /** Put on the road to Bosworth, when its stage is walked, and not by the calendar (bosworth.ts). */ road?: true }
export const on = (year: number, season: number, tick = 50): number => (year - FIRST_YEAR) * YEAR + season * SEASON + tick;

export const ASKED: readonly Asked[] = [
  { id: 'tofts', chapter: 2, at: on(1362, 0) },
  { id: 'terms', chapter: 2, at: on(1363, 1) },
  { id: 'sheep', chapter: 2, at: on(1365, 0) },
  { id: 'wage', chapter: 2, at: on(1367, 2) },
  { id: 'ponsonby', chapter: 3, at: on(1386, 2) },
  { id: 'fellwatch', chapter: 3, at: on(1388, 1, 200) },
  { id: 'ransom', chapter: 3, at: on(1389, 0) },
  { id: 'france', chapter: 4, at: on(1415, 0, 150) },
  { id: 'dues', chapter: 4, at: on(1417, 0) },
  { id: 'france2', chapter: 4, at: on(1420, 0, 150) },
  { id: 'egremont', chapter: 5, at: on(1453, 1) },
  { id: 'abbey', chapter: 5, at: on(1454, 2) },
  { id: 'guests', chapter: 5, at: on(1456, 2) },
  { id: 'match', chapter: 5, at: on(1459, 2) },
  { id: 'badge', chapter: 6, at: on(1461, 1) },
  { id: 'henry', chapter: 6, at: on(1464, 1) },
  { id: 'millom', chapter: 6, at: on(1465, 3, 300) },
  { id: 'fee', chapter: 7, at: on(1478, 1) },
  { id: 'berwick', chapter: 7, at: on(1482, 0, 150) },
  { id: 'solway', chapter: 7, at: on(1482, 0, 330) },
  { id: 'lathom', chapter: 7, at: on(1483, 1, 200) },
  { id: 'array', chapter: 8, at: on(1484, 2, 500) },
  { id: 'loan', chapter: 8, at: on(1484, 3, 250) },
  { id: 'ready', chapter: 8, at: on(1485, 0, 580) },
  { id: 'sands', chapter: 8, at: OUT, road: true },
  { id: 'king', chapter: 8, at: OUT, road: true },
  { id: 'cousin', chapter: 8, at: OUT, road: true },
  { id: 'tudor', chapter: 8, at: OUT, road: true },
  { id: 'loaf', chapter: 8, at: OUT, road: true },
];
