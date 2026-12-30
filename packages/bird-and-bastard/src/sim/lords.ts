/**
 * Great lords beside Percy, and what each thinks of your house (dalegarth-design.md §11). Nothing here acts without `setup.lords`,
 * and nobody but Percy is met before 1461. The three are separate: a house may stand well with all of them, until in 1478
 * whatever is done to please Gloucester costs something with Lord Stanley, and the other way about.
 */
import { inStore } from './logistics';
import { pay } from './manor';
import { money } from './money';
import { YEAR, yearOf } from './rules';
import { tell } from './tick';
import type { GameState, Lord, LordKey } from './types';

export const LORDS: readonly LordKey[] = ['gloucester', 'stanley', 'crown'];
export const LORD_NAME: Record<LordKey, string> = { gloucester: 'Gloucester', stanley: 'Lord Stanley', crown: 'The king' };
/** Who holds Penrith changes: Warwick until he was killed in 1471, and then the king's brother. After Bosworth, if he is dead, it is only a castle. */
export const lordName = (s: GameState, key: LordKey): string => (key === 'stanley' && s.saga?.coda ? 'The Earl of Derby' : key !== 'gloucester' || !s.saga ? LORD_NAME[key] : s.saga.chapter < 7 ? 'Warwick' : s.saga.ending?.king === 'henry' ? 'Penrith' : LORD_NAME[key]);
export const lordOf = (s: GameState, key: LordKey): Lord | null => s.saga?.lords?.find(l => l.key === key) ?? null;
/** On a draft: a change of favour with its cause. */
export function pleased(s: GameState, key: LordKey, by: number, text: string, year: number): void {
  const l = lordOf(s, key);
  if (!l || !by) return;
  l.favour = Math.max(0, Math.min(100, l.favour + by));
  l.deeds.push({ year, text, by });
  if (l.deeds.length > 8) l.deeds.shift();
}
/** The same for what is done to win one lord's ear alone. From 1478 the other of the two hears of it, and likes it half as little. */
export function courts(s: GameState, key: LordKey, by: number, text: string): void {
  const year = yearOf(s.tick);
  pleased(s, key, by, text, year);
  if (s.saga!.chapter < 7 || by < 1 || key === 'crown') return;
  const other = key === 'gloucester' ? 'stanley' : 'gloucester';
  pleased(s, other, -Math.floor(by / 2), `You courted ${lordName(s, key)}`, year);
}

/** At this and over a lord does something for you, and looks for something. Under LOW he does you harm. */
export const HIGH = 60;
export const LOW = 20;
export const FEE = 240;
export const FEE_ARMS = 4;
export const NEW_YEAR = 120;
/** A word in court, for a suit of yours or against you: hundredths on the odds. */
export const WORD = 10;
export const wordInCourt = (s: GameState): number => { const l = lordOf(s, 'stanley'); return !l ? 0 : l.favour >= HIGH ? WORD : l.favour < LOW ? -WORD : 0; };
/** The king's tax, as his favour has it: half of it forgiven, or half as much again. */
export const taxed = (s: GameState, pence: number): number => { const l = lordOf(s, 'crown'); return !l ? pence : l.favour >= HIGH ? Math.floor(pence / 2) : l.favour < LOW ? Math.floor((pence * 3) / 2) : pence; };

/** What a lord does for you today, or does to you. '' for nothing. */
export function lordGives(s: GameState, key: LordKey): string {
  const l = lordOf(s, key);
  if (!l) return '';
  const high = l.favour >= HIGH;
  const low = l.favour < LOW;
  if (!high && !low) return '';
  if (key === 'gloucester') return high ? `He pays you a fee of ${money(FEE)} each Michaelmas.` : `His steward takes ${money(NEW_YEAR)} of you each Michaelmas, on one pretext or another.`;
  if (key === 'stanley') return high ? `A word from him in court is worth ${WORD} in a hundred on any suit.` : `A word from him in court costs you ${WORD} in a hundred on any suit.`;
  return high ? 'Half the king’s tax is forgiven you each Michaelmas.' : 'You are taxed half as much again as your neighbours.';
}
/** What he looks for in return. '' for nothing. */
export function lordAsks(s: GameState, key: LordKey): string {
  const l = lordOf(s, key);
  if (!l) return '';
  if (key === 'crown') return 'He asks that his tax be paid whole: 10 of favour is lost at any Michaelmas when it is owed.';
  if (l.favour < HIGH) return '';
  return key === 'gloucester' ? `He asks for men: ${FEE_ARMS} loads of arms in store each Michaelmas, or as many indentured men, or 6 of favour is lost.` : `He asks for a gift of ${money(NEW_YEAR)} each Michaelmas, and takes it, or 6 of favour is lost.`;
}

/** Michaelmas: what each gives and asks, and favour drifting back to where it is with nobody in particular. On a draft. */
export function lordsYear(s: GameState): void {
  const at = (k: LordKey) => lordOf(s, k)?.favour ?? 50;
  if (!s.saga?.lords) return;
  const year = yearOf(s.tick);
  const name = lordName(s, 'gloucester');
  s.saga.marks.courted = 0;
  for (const l of s.saga.lords) {
    const was = l.favour;
    if (l.key === 'gloucester' && was >= HIGH) {
      pay(s, 'received', FEE);
      const men = inStore(s, 'arms') >= FEE_ARMS || (s.guard?.kept?.men ?? 0) >= FEE_ARMS;
      tell(s, `${name}’s fee is paid: ${money(FEE)}.${men ? '' : ' His steward looked in your armoury, and was not pleased.'}`, men ? 'good' : 'plain');
      if (!men) pleased(s, 'gloucester', -6, 'You had no men or arms to show for his fee', year);
    } else if (l.key === 'gloucester' && was < LOW) { const n = Math.min(s.silver, NEW_YEAR); if (n) { pay(s, 'law', n); tell(s, `${name}’s steward has found you in the wrong, and taken ${money(n)}.`, 'bad'); } }
    if (l.key === 'stanley' && was >= HIGH) { if (s.silver >= NEW_YEAR) { pay(s, 'gifts', NEW_YEAR); tell(s, `Your gift of ${money(NEW_YEAR)} is gone to Lathom.`); } else pleased(s, 'stanley', -6, 'You sent no gift to Lathom', year); }
    if (l.key === 'crown' && s.owed > 0) pleased(s, 'crown', -10, 'The king’s tax was not paid', year);
    // Two years in three it moves a step back toward the middle: nobody is remembered long who does nothing.
    if (Math.floor(s.tick / YEAR) % 3 && at(l.key) !== 45) l.favour += at(l.key) > 45 ? -1 : 1;
  }
}
/** The three as they are first met. */
export const newLords = (): Lord[] => LORDS.map((key): Lord => ({ key, favour: key === 'stanley' ? 50 : 40, deeds: [] }));
