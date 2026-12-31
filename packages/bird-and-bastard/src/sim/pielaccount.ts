/**
 * The page the ninth chapter closes with: 1485 beside 1487, line by line, what was done and what came of it, and what became of everybody in fact (piel.ts). The figures
 * of 1485 are those the dale had on the day the chapter was begun, kept in the coda; none is put in by hand.
 */
import { CHAPTERS, closesAt } from './chapters';
import { LINES } from './lastaccount';
import { lordOf } from './lords';
import { ENDS, bondText } from './pielwords';
import type { CodaEnd, GameState } from './types';

export interface PielAccount {
  key: CodaEnd;
  title: string;
  text: string;
  /** Then and now, each with where the figure comes from. */
  lines: { name: string; then: number; now: number; pence?: boolean; why: string }[];
  /** What each of the three makes of you at the end of it, and the last thing he had to go by. */
  friends: { name: string; then: number; now: number; text: string }[];
  companies: { name: string; went: number; home: number; where: string }[];
  /** What became of them in fact, by name. */
  fact: { name: string; text: string }[];
}
export function pielAccount(s: GameState): PielAccount | null {
  const g = s.saga;
  const c = g?.coda;
  if (!g?.done || !c?.end || s.status !== 'ended') return null;
  const last = (l: readonly { text: string }[]) => l[l.length - 1]?.text ?? '';
  const [king, earl] = [lordOf(s, 'crown')!, lordOf(s, 'stanley')!];
  const at = c.men;
  return {
    key: c.end, title: ENDS[c.end].name, text: [ENDS[c.end].text(s), bondText(s)].filter(Boolean).join('\n\n'),
    lines: LINES.map(l => ({ name: l.name, then: c.then[l.name] ?? 0, now: l.at(s), ...(l.pence ? { pence: true } : {}), why: l.why(s) })),
    friends: [
      { name: 'King Henry', then: c.then.king ?? 0, now: king.favour, text: last(king.deeds) },
      { name: 'The Earl of Derby', then: c.then.earl ?? 0, now: earl.favour, text: last(earl.deeds) },
      { name: 'Sir Thomas Broughton', then: c.then.broughton ?? 0, now: c.friend, text: last(c.deeds) },
    ],
    companies: [
      ...(at ? at.companies.map(x => ({ name: x.name, went: x.went, home: x.men, where: at.to === 'derby' ? 'At Stoke, with the Earl’s son.' : 'At Stoke, with Broughton.' })) : []),
      ...(g.fields ?? []).filter(f => f.of === 'esk').map(f => ({ name: 'Those who stood at the ford', went: f.went, home: f.went - f.dead, where: 'At the ford of the Esk.' })),
    ],
    fact: FACT,
  };
}
export const closedOn = (): string => closesAt(CHAPTERS[8]);
const FACT: PielAccount['fact'] = [
  { name: 'The Broughtons', text: 'Sir Thomas was attainted in November 1487, and on 25 February 1489 what he had in Furness, with Witherslack and land at Bootle, Corney and Gosforth, was given to the Earl of Derby. His brother John was pardoned in October 1488.\n\nThe king’s historian says that Sir Thomas was killed at Stoke. The city of York wrote down that he had fled. In June 1488 the King of Scots gave him leave to live in Scotland for a year. In May 1492 a man was had up at York for saying that Sir Thomas Broughton had lately landed at Ravenglass. Another said that it was false, because he had been there himself on St George’s day.\n\nThe story at Witherslack is that he lived there among his old tenants, and that they buried him in the chapel.' },
  { name: 'Dalegarth', text: 'Nobody from Dalegarth is named on either side. No fine and no pardon of a Stanley of this house has been found for these years. The nearest is Alan Copeland, gentleman, of Santon, four miles off, who had a general pardon on 18 September 1487, and kept his land. What he had done is not said.' },
  { name: 'The boy', text: 'The act calls him Lambert Simnel, a child of ten, and a joiner’s son from Oxford. The king’s herald, in one copy of his book, says that his name was John. He worked in the king’s kitchens, and afterwards kept the king’s hawks. He was alive in 1524. When he died has not been found.' },
  { name: 'The other boy', text: 'The real Earl of Warwick was twelve that year. He was kept in the Tower until 1499, and then beheaded.' },
  { name: 'Lord Lovell', text: 'He fled from the field, and was never certainly seen again. The leave to live in Scotland had his name on it too.' },
  { name: 'The abbey', text: 'In December 1487 the monks of Furness had leave to bring a hundred quarters of corn a year over from their land in Ireland. The grant does not say why they should want it.' },
];
