/** Great lords beside Percy, and what each thinks of your house (dalegarth-design.md §11). Nothing here acts without `setup.lords`. */
import type { GameState, Lord, LordKey } from './types';

export const LORD_NAME: Record<LordKey, string> = { gloucester: 'Gloucester', stanley: 'Lord Stanley', crown: 'The king' };
/** Who holds Penrith changes. */
export const lordName = (s: GameState, key: LordKey): string => (key === 'gloucester' && s.saga && s.saga.chapter < 7 ? 'Warwick' : LORD_NAME[key]);
export const lordOf = (s: GameState, key: LordKey): Lord | null => s.saga?.lords?.find(l => l.key === key) ?? null;
/** On a draft: a change of favour with its cause. */
export function pleased(s: GameState, key: LordKey, by: number, text: string, year: number): void {
  const l = lordOf(s, key);
  if (!l) return;
  l.favour = Math.max(0, Math.min(100, l.favour + by));
  l.deeds.push({ year, text, by });
  if (l.deeds.length > 8) l.deeds.shift();
}
/** What he gives you today, for the favour he holds you in, in a sentence, or nothing. */
export const lordGives = (_s: GameState, _key: LordKey): string => '';
/** What he asks of you now, in a sentence, or nothing. */
export const lordAsks = (_s: GameState, _key: LordKey): string => '';
