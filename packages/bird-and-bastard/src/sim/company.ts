/**
 * Men of the dale gone to somebody else's war (chapters.ts): archers for France, men for Berwick. They are grown hands out of
 * real cottages, taken by the levy's own reckoning of who can be spared. A cottage is so many hands the less while they are
 * gone, and those who come home come home to it. Kept in the chapter's marks, by cottage: they always come back before it closes.
 */
import { handsOf } from './manor';
import { busyHands, downTools, totalHands } from './logistics';
import { roll } from './rng';
import { callable } from './warmen';
import { tell } from './tick';
import type { Building, GameState } from './types';

const KEY = 'away:';
/** Cottages with a man to spare: one who can be called, and leaves somebody behind him in every household. */
export const spare = (s: GameState): [Building, number][] => (s.guard ? callable(s, null) : s.buildings.filter(b => b.kind === 'cottage' && b.adults > 0).map((b): [Building, number] => [b, handsOf(b)]))
  .map(([b, n]): [Building, number] => [b, Math.min(n, b.adults - b.homes)]).filter(x => x[1] > 0);
export const menToSpare = (s: GameState): number => spare(s).reduce((n, x) => n + x[1], 0);
export const menGone = (s: GameState): number => (s.saga ? s.saga.marks['gone'] ?? 0 : 0);
/** So many leave, those from the fullest cottages first. `back`: the tick they come home. `lose`: how many in a hundred do not. */
export function sendAway(s: GameState, n: number, back: number, lose: number, practice: number): void {
  const m = s.saga!.marks;
  const list = spare(s);
  for (let k = 0; k < n; k++) {
    const x = list.reduce((p, q) => (q[1] > p[1] ? q : p));
    x[1]--;
    x[0].adults--;
    m[KEY + x[0].id] = (m[KEY + x[0].id] ?? 0) + 1;
  }
  m.gone = n;
  m.back = back;
  m.lose = lose;
  m.drill = practice;
  if (busyHands(s) > totalHands(s)) downTools(s, busyHands(s) - totalHands(s));
}
/** Those who are left come home, each to his own cottage, or to another when it is gone or full. */
export function comeHome(s: GameState): void {
  const m = s.saga!.marks;
  if (!m.gone) return;
  let home = 0;
  const room = (b: Building | undefined) => !!b && b.kind === 'cottage' && b.homes > 0 && b.adults < 3 * b.homes;
  // In the order of the numbers of their cottages, whatever order a save gives its keys in.
  for (const id of Object.keys(m).filter(k => k.startsWith(KEY)).map(k => Number(k.slice(KEY.length))).sort((p, q) => p - q)) {
    for (let k = m[KEY + id]; k > 0; k--) {
      const r = roll(s.rng, 100);
      s.rng = r.seed;
      if (r.value < m.lose) continue;
      const own = s.buildings.find(b => b.id === id);
      const to = room(own) ? own! : s.buildings.find(room);
      if (!to) continue;
      to.adults++;
      home++;
    }
    delete m[KEY + id];
  }
  const lost = m.gone - home;
  if (s.guard && home) s.guard.practice = Math.min(100, s.guard.practice + m.drill);
  if (!m.lose && home === m.gone) tell(s, 'The men who watched the fell are back at their work.');
  else tell(s, `${home ? `${home} of the ${m.gone} who went to the war ${home === 1 ? 'is' : 'are'} home` : `None of the ${m.gone} who went to the war has come home`}.${lost && home ? ` ${lost === 1 ? 'One has' : `${lost} have`} not come back.` : ''}`, lost > home ? 'bad' : lost ? 'plain' : 'good');
  for (const k of ['gone', 'back', 'lose', 'drill']) delete m[k];
}
