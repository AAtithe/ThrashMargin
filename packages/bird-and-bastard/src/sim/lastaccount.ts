/**
 * The page the game closes with: 1345 against 1485, line by line (dalegarth-design.md, D9). The figures of 1485 are read from the state as it closed, and
 * those of 1345 from the same dale as it was founded (state.ts), for its difficulty: neither is put in by hand.
 */
import { homesIn, tierName } from './growth';
import { kingName } from './bosworth';
import { CHAPTERS, closesAt } from './chapters';
import { ageOf, traitOf } from './family';
import { inStore } from './logistics';
import { manorsOf } from './land';
import { PRESETS, RULES, an } from './rules';
import { settleDale } from './state';
import type { Building, GameState, Own } from './types';

export interface LastAccount {
  title: string;
  text: string;
  /** Then and now, each with where the figure comes from. */
  lines: { name: string; then: number; now: number; pence?: boolean; why: string }[];
  heads: { name: string; from: number; to: number; text: string }[];
  companies: { name: string; went: number; home: number; text: string }[];
  /** What became of the Stanleys of Dalegarth in fact. */
  fact: string;
}
const AT = { millom: 'near Millom', solway: 'over the Solway', bosworth: 'at Bosworth', esk: 'at the ford of the Esk', stoke: 'at Stoke' } as const;
const count = (s: GameState, ok: (b: Building) => boolean): number => s.buildings.filter(ok).length;
export const LINES: readonly { name: string; pence?: boolean; at: (s: GameState) => number; why: (now: GameState) => string }[] = [
  { name: 'Households', at: homesIn, why: () => 'Those with a roof and a hearth, on the day.' },
  { name: 'Grown people', at: s => s.buildings.reduce((n, b) => n + b.adults, 0), why: () => 'Nobody counted the children.' },
  { name: 'Manors', at: s => s.holds?.length ?? 1, why: s => { const g = s.realm!.gained; const l = ([['walled', 'walled in'], ['bought', 'bought'], ['leased', 'leased'], ['married', 'by marriage'], ['won', 'at law'], ['taken', 'by the sword']] as const).filter(([k]) => g[k] > 0).map(([k, t]) => `${g[k]} ${t}`); return l.length ? `Gained: ${l.join(', ')}. Not all that is gained is kept.` : 'What came with Constance, and no more.'; } },
  { name: 'Buildings standing', at: s => count(s, b => b.up), why: s => `Of ${count(s, b => b.up)}, ${count(s, b => b.up && b.level > 1)} are better than turf and timber.` },
  { name: 'Farms', at: s => count(s, b => b.up && b.kind === 'farm'), why: s => `${s.buildings.reduce((n, b) => n + (b.up ? b.fields.length : 0), 0)} fields between them.` },
  { name: 'Lengths of path, flag to flag', at: s => s.roads.length, why: s => `${s.roads.filter(r => r.track).length} of them are laid with stone.` },
  { name: 'Ponies', at: s => s.ponies, why: () => 'Counted after everybody was home.' },
  { name: 'Food in store, in loads', at: s => (['bread', 'fish', 'dairy', 'meat', 'meal'] as const).reduce((n, g) => n + inStore(s, g), 0), why: () => 'Whatever can be eaten without being ground first.' },
  { name: 'Arms in store, in loads', at: s => inStore(s, 'arms'), why: s => `${s.book.arms.made} ${s.book.arms.made === 1 ? 'was' : 'were'} made here since 1345, and ${s.book.arms.in + s.book.arms.open} came from elsewhere.` },
  { name: 'Dead in the field', at: s => (s.saga?.fields ?? []).reduce((n, f) => n + f.dead, 0), why: s => { const l = s.saga?.fields ?? []; const say = l.map(f => `${f.dead || 'nobody'} ${AT[f.of]} in ${f.year}, of ${f.went}`); return l.length ? `Killed: ${say.length > 1 ? `${say.slice(0, -1).join('; ')}; and ${say[say.length - 1]}` : say[0]}.` : 'You sent nobody to any of them.'; } },
  { name: 'Silver in the strongbox', pence: true, at: s => s.silver, why: () => 'As the reeve counted it, twice.' },
];
/** The dale as it was on Lady Day 1345, at this difficulty: worked out afresh, and kept for as long as the page is looked at. */
const founded = new Map<string, GameState>();
function first(s: GameState): GameState {
  const setup = { ...PRESETS.saga.setup, difficulty: s.setup.difficulty };
  const key = `${s.seed}/${setup.difficulty}`;
  if (!founded.has(key)) { founded.clear(); founded.set(key, settleDale({ id: '', name: '', createdAt: 0, seed: s.seed, setup }, 0, null)); }
  return founded.get(key)!;
}

const at = (s: GameState, id: number): string => { const b = s.buildings.find(x => x.id === id); return b ? `the ${b.kind === 'hall' ? 'hall' : RULES[b.kind].name.toLowerCase()} at ${manorsOf(s).manors[manorsOf(s).of[b.node]].name}` : ''; };
/** Who fed it, who armed it, and the way it went, as they were put down on the day it was called (host.ts). */
function told(s: GameState, c: Own): string {
  const fed = at(s, c.fed);
  const forge = at(s, c.forge);
  const gate = at(s, c.gate);
  return [
    fed ? `The nearest bread to them was from ${fed}.` : '',
    c.arm === 'bow' ? 'Their staves came out of your own timber.' : c.arm === 'arms' ? 'They had their own harness, and you had their word.' : forge ? `The nearest forge was ${forge}.` : 'Their arms were none of this dale’s making.',
    gate ? `They left your land by ${gate}.` : '',
    c.men === c.went ? 'All of them came home.' : c.men ? `${c.men} of the ${c.went} came home.` : `None of the ${c.went} came home.`,
  ].filter(Boolean).join(' ');
}
const AFTER = {
  honour: 'You are the king’s friend, and he has said so in writing.', thanks: 'You have been thanked, and it is written down.', late: 'You are on the list of the king’s friends, some way down.', home: 'Nobody has thanked you, and nobody has asked you anything.',
  pardon: 'You are covered by the king’s pardon to the northern counties, with everybody else.', attainted: 'You are excepted by name from the king’s pardon. Parliament meets in November, and will say what that means. In law the land will be the king’s.',
} as const;

/** The last page, on the day the eighth chapter closes. Null on any other day: once the dale goes on, it is a page about something else. */
export function lastAccount(s: GameState): LastAccount | null {
  const g = s.saga;
  if (!g?.done || !g.ending || g.coda || s.status !== 'ended') return null;
  const was = first(s);
  const f = s.family;
  const e = g.ending;
  return {
    title: 'The last account',
    text: `${closesAt(CHAPTERS[7])}. There were ${homesIn(was)} households at Austhwaite when it was yours to feed, and ${an(tierName(0).toLowerCase())} was what anybody would have called it. There are ${homesIn(s)} now, and it is ${/^H/.test(tierName(s.tier)) && s.tier > 0 ? 'an' : 'a'} ${tierName(s.tier).toLowerCase()}. ${kingName(e.king)} has the crown. ${AFTER[e.key]}`,
    lines: LINES.map(l => ({ name: l.name, then: l.at(was), now: l.at(s), ...(l.pence ? { pence: true } : {}), why: l.why(s) })),
    heads: (f?.heads ?? []).map(h => {
      const p = f!.people.find(x => x.id === h.id)!;
      const nature = p.traits.map(t => traitOf(t)?.name.toLowerCase()).filter(Boolean).join(' and ');
      return { name: p.name, from: h.from, to: h.to, text: `${nature ? `${nature.charAt(0).toUpperCase()}${nature.slice(1)}.` : ''} ${h.to ? `Died${h.end ? ` ${h.end}` : ''} in ${h.to}, at ${h.to - p.born}.` : `Living, and ${ageOf(s, p)}.`}`.trim() };
    }),
    companies: e.companies.map(c => ({ name: c.name, went: c.went, home: c.men, text: told(s, c) })),
    fact: FACT,
  };
}
const FACT = 'No record puts anybody from Dalegarth at Bosworth, on either side. Parliament met on 7 November 1485 and attainted some 27 or 28 men beside the dead king. No Stanley of Dalegarth was among them, and no fine or loss of land has been found against this house.\n\nWho was head of it that year is not known: Thomas, who married Anne Hudleston, or William, his son. William had it by 1501. The family did not end. A John Stanley was fined as a Royalist in about 1648, and another moved to Ponsonby. Dalegarth was sold in 1888, and bought back by a Stanley in 1947.\n\nLord Stanley was made Earl of Derby in October 1485. Sir William, who came in when it mattered, was beheaded for treason ten years after.';
