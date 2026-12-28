/**
 * The head of the house, his kin and his heirs (dalegarth-design.md §5). Nothing here acts without `family`.
 *
 * Every Lady Day the family has its year (`familyYear`): births, weddings, deaths, and who comes after. In the story they
 * fall at the dates in STORY below, the one table to correct when a date is found to be wrong; in free play they are the dice's,
 * from `family.rng` alone, so nothing here moves a roll of anybody else's. What a head is like is read by the rules through
 * `headGives`, which is nothing without a family, and nothing while the head is under age.
 */
import { homesIn } from './growth';
import { pay } from './manor';
import { money } from './money';
import { deed, draftRealm } from './realm';
import { roll } from './rng';
import { YEAR, yearOf } from './rules';
import { draft, tell } from './tick';
import type { Family, GameState, HouseKey, Person, School, Setup } from './types';

/** What a trait or a schooling is read as. Each is a share in a hundred or a number of points, as its sentence says. */
export type Gift = 'tools' | 'heart' | 'law' | 'health' | 'trade' | 'arms' | 'favour' | 'standing' | 'build' | 'rents';
export interface Trait { id: string; name: string; does: string; what: Gift; by: number }
/** Twelve, each worth a small stated effect. */
export const TRAITS: readonly Trait[] = [
  { id: 'careful', name: 'Careful', does: 'Stones, saws and gear cost 15 in 100 less.', what: 'tools', by: -15 },
  { id: 'openhanded', name: 'Open-handed', does: 'Every household is 5 points better content.', what: 'heart', by: 5 },
  { id: 'litigious', name: 'Litigious', does: '8 in 100 more chance in every suit, brought or answered.', what: 'law', by: 8 },
  { id: 'hardy', name: 'Hardy', does: 'Age takes half as much of his health.', what: 'health', by: 1 },
  { id: 'sickly', name: 'Sickly', does: 'Loses 2 more of his health every year.', what: 'health', by: -1 },
  { id: 'shrewd', name: 'Shrewd', does: 'The packmen give a tenth more for a load, to the penny below.', what: 'trade', by: 10 },
  { id: 'martial', name: 'Martial', does: 'Your men are worth 8 in 100 more in a fight.', what: 'arms', by: 8 },
  { id: 'courteous', name: 'Courteous', does: 'Every neighbour thinks 1 better of you each Michaelmas.', what: 'favour', by: 1 },
  { id: 'proud', name: 'Proud', does: 'Every neighbour thinks 1 worse of you each Michaelmas.', what: 'favour', by: -1 },
  { id: 'devout', name: 'Devout', does: 'Your standing with Percy rises by 1 more each Michaelmas.', what: 'standing', by: 1 },
  { id: 'builder', name: 'A builder', does: 'Builders and masons take 15 in 100 less time.', what: 'build', by: 15 },
  { id: 'exacting', name: 'Exacting', does: 'Tenants pay a tenth more silver at Michaelmas.', what: 'rents', by: 10 },
];
const TRAIT = new Map(TRAITS.map(t => [t.id, t]));
export const traitOf = (id: string): Trait | undefined => TRAIT.get(id);
/** No head is both. */
const AGAINST: readonly (readonly [string, string])[] = [['hardy', 'sickly'], ['courteous', 'proud']];

/** Years he is away at it. */
export const SCHOOL_YEARS = 1;
export const SCHOOLS: Record<School, { label: string; does: string; /** What he gives as heir, while he waits. */ waits: string; cost: number; what: Gift; by: number }> = {
  land: { label: 'Land', does: 'As head, has 10 in 100 more silver of the tenants at Michaelmas.', waits: 'While he is the heir, from a year after he is sent, half of that: 5 in 100.', cost: 360, what: 'rents', by: 10 },
  law: { label: 'Law', does: 'As head, has 10 in 100 more chance in every suit.', waits: 'While he is the heir, from a year after he is sent, half of that: 5 in 100.', cost: 480, what: 'law', by: 10 },
  arms: { label: 'Arms', does: 'As head, leads men who are worth 6 in 100 more in a fight.', waits: 'While he is the heir, from a year after he is sent, half of that: 3 in 100.', cost: 360, what: 'arms', by: 6 },
};
export const SCHOOL_FROM = 12;
export const SCHOOL_TO = 20;
/** Of age. */
export const OF_AGE = 21;
/** Old enough for a match between houses. */
export const MARRIES = 14;
/** Unless a match has been made for them, a head or his heir marries in the parish at this age, where it is the dice that decide. */
export const WEDS_ANYHOW = 24;
/** The part of the silver rents an overlord takes while the head is under age: one in so many. */
export const WARD_TAKES = 4;
export const COUSIN_COSTS = 10;
/** What a match costs that the family has to arrange for itself. */
export const ARRANGED = 480;
/** Austhwaite is held of the lords of Millom: a ward's fee and his overlord's share are theirs. */
const OVERLORD: HouseKey = 'hudleston';
export const wardFee = (s: GameState): number => 120 + 12 * homesIn(s);
export const cousinFine = (s: GameState): number => 240 + 24 * homesIn(s);

/** Silver to the overlord, out of one strongbox and into the other where he is one of the neighbours. */
export function toOverlord(s: GameState, pence: number): void {
  pay(s, 'gifts', pence);
  const k = s.realm?.houses.findIndex(h => h.key === OVERLORD && !h.failed) ?? -1;
  if (k < 0 || pence <= 0) return;
  s.realm = draftRealm(s.realm!);
  const h = s.realm.houses[k];
  h.dale = draft(h.dale);
  pay(h.dale, 'received', pence);
}

// ---------------------------------------------------------------------------------------------
// The story.

interface Kin {
  name: string;
  sex: 'm' | 'f';
  born: number;
  /** The year of death, and how. */
  died: number;
  end: string;
  /** The parent of this house, by number in this table (1 is the first), or 0. */
  of: number;
  /** When he marries if no match has been made for him before, and whom. */
  wed: [number, string] | null;
  /** The match history gives him, when it is with one of your neighbours. If you have not made it by this year, the family arranges it, on worse terms. */
  match?: { house: HouseKey; to: string; by: number };
  traits: readonly [string, string];
}
/**
 * From the deeds and pedigrees gathered for D8 (the Register of St Bees above all). No source gives a trait or a date of birth, and few a date of death.
 * Births, weddings and deaths of the story, by Lady Day of the year. Everybody has the number of his row, so rows may be
 * corrected at will but only added at the end. Whoever is eldest and living succeeds: a head's son, then his daughter, then his brother.
 */
export const STORY: readonly Kin[] = [
  // Nicholas Stanlawe and Constance: settlement of 1354 (1345 by the family's own tradition); alive in a deed of 1392. Birth, and the year of death, invented.
  { name: 'Nicholas', sex: 'm', born: 1323, died: 1393, end: 'of age', of: 0, wed: [1345, 'Constance of Austhwaite'], traits: ['careful', 'builder'] },
  // Thomas and Margaret: land settled on them about 1387; dead by 1425. Birth, and the year of death, invented.
  { name: 'Thomas', sex: 'm', born: 1350, died: 1421, end: 'of age', of: 1, wed: [1387, 'Margaret'], traits: ['shrewd', 'proud'] },
  // Nicholas and Alice: head by 1425, with Alice in 1438, alive in 1444; Thomas is called his son and heir in April 1459. Birth, wedding, and the year of death, invented.
  { name: 'Nicholas', sex: 'm', born: 1389, died: 1457, end: 'of age', of: 2, wed: [1410, 'Alice'], traits: ['litigious', 'hardy'] },
  // Richard, the eldest, dead by August 1428, leaving a widow, Elizabeth. Birth and wedding invented.
  { name: 'Richard', sex: 'm', born: 1411, died: 1428, end: '', of: 3, wed: [1427, 'Elizabeth'], traits: ['openhanded', 'martial'] },
  // Alison, married into Kendale by 1441. Birth and death invented.
  { name: 'Alison', sex: 'f', born: 1421, died: 1483, end: '', of: 3, wed: [1441, 'John of Wessyngton'], traits: ['devout', 'courteous'] },
  // Thomas, "son and heir to Nicholl" in April 1459, married to Anne Hudleston by a deed of 1459 to 1460. Birth and death invented.
  { name: 'Thomas', sex: 'm', born: 1424, died: 1495, end: 'of age', of: 3, wed: null, match: { house: 'hudleston', to: 'Anne Hudleston', by: 1461 }, traits: ['openhanded', 'courteous'] },
  // William, head by 1501 and dead by November 1503, married to Alice Duckett. Birth and wedding invented.
  { name: 'William', sex: 'm', born: 1462, died: 1503, end: 'of a fever', of: 6, wed: [1488, 'Alice Duckett'], traits: ['martial', 'careful'] },
];
const NEVER = 9999;

// ---------------------------------------------------------------------------------------------
// The family as it stands.

const dice = (f: Family, n: number): number => { const r = roll(f.rng, n); f.rng = r.seed; return r.value; };
const pick = <T,>(f: Family, l: readonly T[]): T => l[dice(f, l.length)];
const MEN = ['Thomas', 'John', 'William', 'Nicholas', 'Robert', 'Richard', 'Hugh', 'Adam', 'Edmund', 'Roger', 'Henry', 'Gilbert'] as const;
const WOMEN = ['Agnes', 'Alice', 'Joan', 'Margaret', 'Isabel', 'Elizabeth', 'Katherine', 'Anne', 'Maud', 'Emma', 'Cecily', 'Ellen'] as const;
const PLACES = ['Irton', 'Santon', 'Birker', 'Kirkby', 'Whicham', 'Corney', 'Gosforth', 'Haile', 'Ulpha', 'Lowick'] as const;
/** What a head could be like that would matter in this game. */
const matters = (setup: Pick<Setup, 'neighbours' | 'conflict' | 'chapters'> | null): readonly Trait[] => TRAITS.filter(t =>
  !setup || setup.chapters || ((setup.neighbours > 0 || (t.what !== 'law' && t.what !== 'favour' && t.what !== 'standing')) && (setup.conflict || t.what !== 'arms')));
function natured(f: Family, from: readonly Trait[]): string[] {
  const one = pick(f, from);
  const other = pick(f, from.filter(t => t.id !== one.id && !AGAINST.some(p => p.includes(t.id) && p.includes(one.id))));
  return [one.id, other.id];
}

/** The family as it stands on the first day. In free play Nicholas has a younger brother, his heir until there are children. */
export function newFamily(rng: number, setup: Setup | null = null): Family {
  const story = setup?.chapters ?? false;
  const f: Family = { people: [], next: STORY.length + 1, rng, head: 1, health: 90, ward: null, bare: 0, heads: [{ id: 1, from: 1345, to: 0, end: '' }] };
  const k = STORY[0];
  f.people.push({ id: 1, name: k.name, sex: k.sex, born: k.born, died: 0, of: 0, wed: { at: 0, to: k.wed![1] }, traits: story ? k.traits.slice() : natured(f, matters(setup)), school: null });
  if (story) return f;
  f.next = 3;
  f.people.push({ id: 2, name: 'Robert', sex: 'm', born: 1328, died: 0, of: 0, wed: null, traits: natured(f, matters(setup)), school: null });
  return f;
}
export const copyFamily = (f: Family): Family => ({ ...f, ward: f.ward && { ...f.ward }, people: f.people.map(p => ({ ...p })), heads: f.heads.map(h => ({ ...h })) });
export const headOf = (s: GameState): Person | null => s.family?.people.find(p => p.id === s.family!.head) ?? null;
export const ageOf = (s: Pick<GameState, 'tick'>, p: Person): number => yearOf(s.tick) - p.born;

/** The first of a parent's line who is living: sons and their children by age, then daughters and theirs. */
function lineOf(f: Family, id: number, not: number): Person | null {
  const of = f.people.filter(p => p.of === id && id !== 0).sort((a, b) => Number(a.sex === 'f') - Number(b.sex === 'f') || a.born - b.born || a.id - b.id);
  for (const p of of) {
    if (p.id === not) continue;
    if (!p.died) return p;
    const r = lineOf(f, p.id, not);
    if (r) return r;
  }
  return null;
}
/** Who would succeed today, or null when it would pass to a cousin: the head's own line, then his father's, and so back. */
export function heirOf(s: GameState): Person | null {
  const f = s.family;
  if (!f) return null;
  const head = f.people.find(p => p.id === f.head);
  for (let at: Person | undefined = head; at; at = at.of ? f.people.find(p => p.id === at!.of) : undefined) {
    const r = lineOf(f, at.id, f.head);
    if (r) return r;
  }
  return f.people.filter(p => !p.died && p.of === 0 && p.id !== f.head).sort((a, b) => Number(a.sex === 'f') - Number(b.sex === 'f') || a.born - b.born || a.id - b.id)[0] ?? null;
}
const WAITS: ReadonlySet<Gift> = new Set(Object.values(SCHOOLS).map(x => x.what));
/** How much of something the head's traits and schooling add: 0 without a family, so that every reader is what it was, and 0 while he is under age. */
export function headGives(s: GameState, what: Gift): number {
  const f = s.family;
  if (!f || f.ward) return 0;
  const h = headOf(s);
  if (!h) return 0;
  let n = 0;
  for (const id of h.traits) { const t = TRAIT.get(id); if (t?.what === what) n += t.by; }
  if (h.school && SCHOOLS[h.school].what === what) n += SCHOOLS[h.school].by;
  // The heir is about the place, and has half of what he learned to give, from the day he is home.
  if (WAITS.has(what) && f.people.some(p => p.school && !p.died && p.id !== f.head)) {
    const x = heirOf(s);
    if (x?.school && SCHOOLS[x.school].what === what && s.tick >= (x.home ?? 0)) n += SCHOOLS[x.school].by >> 1;
  }
  return n;
}
/** A sum with the head's share put on it, or taken off, in whole pence or ticks. */
export const withHead = (s: GameState, what: Gift, n: number): number => { const by = headGives(s, what); return by ? Math.floor((n * (100 + by)) / 100) : n; };

// ---------------------------------------------------------------------------------------------
// Orders.

export function schoolRefusal(s: GameState, person: number, school: School): string | null {
  const f = s.family!;
  const p = f.people.find(x => x.id === person);
  if (!p || p.died) return 'There is nobody of that name in the house.';
  if (!Object.prototype.hasOwnProperty.call(SCHOOLS, school)) return 'There is no such schooling.';
  if (p.id === f.head && !f.ward) return `${p.name} is the head of the house, and past being taught.`;
  const age = ageOf(s, p);
  if (p.school) return `${p.name} has been schooled already, in ${SCHOOLS[p.school].label.toLowerCase()}.`;
  if (age < SCHOOL_FROM) return `${p.name} is too young. ${p.sex === 'm' ? 'He' : 'She'} will be ${SCHOOL_FROM} in ${p.born + SCHOOL_FROM}.`;
  if (age > SCHOOL_TO) return `${p.name} is too old to be sent to school.`;
  if (school === 'arms' && !s.setup.conflict && !s.setup.chapters) return 'Nobody takes up arms in this valley.';
  return s.silver < SCHOOLS[school].cost ? `It would cost ${money(SCHOOLS[school].cost)}, and the strongbox holds ${money(s.silver)}.` : null;
}
export function sendToSchool(s: GameState, person: number, school: School): void {
  const p = s.family!.people.find(x => x.id === person)!;
  pay(s, 'gifts', SCHOOLS[school].cost);
  p.school = school;
  p.home = s.tick + SCHOOL_YEARS * YEAR;
  tell(s, `${p.name} is sent to be schooled in ${SCHOOLS[school].label.toLowerCase()}, for ${money(SCHOOLS[school].cost)}. ${them(p).He} will be home in ${yearOf(p.home)}.`, 'good');
}

/** Who would be married if a match were made today: the head, then a son, a brother, a daughter, of an age and not married already. */
export function matchOf(s: GameState): Person | null {
  const f = s.family;
  if (!f) return null;
  return f.people.filter(p => !p.died && !p.wed && ageOf(s, p) >= MARRIES && ageOf(s, p) < 50)
    .sort((a, b) => Number(b.id === f.head) - Number(a.id === f.head) || Number(a.sex === 'f') - Number(b.sex === 'f') || Number(b.of === f.head) - Number(a.of === f.head) || a.born - b.born || a.id - b.id)[0] ?? null;
}
/** The year somebody will next be of an age to marry, or 0 when nobody is growing up. */
export const nextMatch = (s: GameState): number => Math.min(...s.family!.people.filter(p => !p.died && !p.wed && ageOf(s, p) < MARRIES).map(p => p.born + MARRIES), NEVER) % NEVER;
/** The two houses are joined, in the persons of these two. Returns who, for the telling of it. */
export function joinHouses(s: GameState, key: HouseKey, name: string): { who: Person; to: string } {
  const f = s.family!;
  const who = matchOf(s)!;
  const known = s.setup.chapters ? STORY[who.id - 1]?.match : undefined;
  const to = known?.house === key ? known.to : `${pick(f, who.sex === 'm' ? WOMEN : MEN)} ${name}`;
  who.wed = { at: s.tick, to };
  return { who, to };
}

// ---------------------------------------------------------------------------------------------
// The year.

const them = (p: Person) => (p.sex === 'm' ? { he: 'he', He: 'He', his: 'his' } : { he: 'she', He: 'She', his: 'her' });
const BIRTH_ONE_IN = 4;
/** Years of a marriage in which there may be children, and the most that live at once. */
const BEARS = 16;
const MOST = 5;

/** What a year takes from the head's health, before any sickness. */
export function ageTakes(age: number, health: number): number {
  const by = age < 40 ? 0 : age < 50 ? 1 : age < 60 ? 3 : 5;
  return health > 0 ? Math.floor(by / 2) : by - Math.min(0, health) * 2;
}

/** The family's year, at each Lady Day. On a draft. */
export function familyYear(s: GameState): void {
  const f = s.family!;
  const year = yearOf(s.tick);
  // Past the end of the table the family goes by the dice, as in any other game.
  if (s.setup.chapters && f.head <= STORY.length) storyYear(s, f, year); else freeYear(s, f, year);
  // Those long dead who were never head, and have nobody living of theirs, are forgotten.
  const heads = new Set(f.heads.map(h => h.id));
  const kept = (p: Person): boolean => !p.died || heads.has(p.id) || f.people.some(c => c.of === p.id && kept(c));
  f.people = f.people.filter(kept);
  if (f.ward && year >= f.ward.until) {
    f.ward = null;
    const h = headOf(s)!;
    tell(s, `${h.name} is of age. ${them(h).He} has all ${them(h).his} rents again, and rules for ${h.sex === 'm' ? 'himself' : 'herself'}.${natureSays(h)}`, 'good');
  }
  // It is always told a year or more before it can matter.
  // In the story nobody is told of a danger that is not there: while the next head is still to be born, the line will not fail.
  const coming = s.setup.chapters && f.head <= STORY.length && STORY.some(k => k.born > year && k.of === f.head);
  if (heirOf(s)) f.bare = 0;
  else if (!f.bare && !coming) {
    f.bare = year;
    tell(s, `There is no heir. If ${headOf(s)!.name} died the house would pass to a cousin, with a fine of ${money(cousinFine(s))} to pay${s.realm ? `, and ${COUSIN_COSTS} lost of your standing and of every neighbour’s favour` : ''}.`, 'bad');
  }
}
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
export const natureSays = (p: Person): string => { const t = p.traits.map(id => TRAIT.get(id)!).filter(Boolean); return t.map(x => ` ${x.name}: ${x.does.charAt(0).toLowerCase()}${x.does.slice(1)}`).join(''); };

function wane(s: GameState, f: Family, year: number): void {
  const h = headOf(s)!;
  const age = year - h.born;
  const gift = h.traits.reduce((n, id) => { const t = TRAIT.get(id); return n + (t?.what === 'health' ? t.by : 0); }, 0);
  const sick = dice(f, 10) === 0 ? 6 + dice(f, 20) : 0;
  const back = !sick && age < 45 && f.health < 90 ? 6 : 0;
  f.health = Math.max(0, Math.min(100, f.health - ageTakes(age, gift) - sick + back));
  if (sick >= 15) tell(s, `${h.name} has been ill this winter, and is the worse for it.`, 'bad');
}

function storyYear(s: GameState, f: Family, year: number): void {
  STORY.forEach((k, i) => {
    const id = i + 1;
    if (k.born === year && !f.people.some(p => p.id === id)) {
      f.people.push({ id, name: k.name, sex: k.sex, born: k.born, died: 0, of: k.of, wed: null, traits: k.traits.slice(), school: null });
      tell(s, `A ${k.sex === 'm' ? 'son' : 'daughter'} is born to the house: ${k.name}.`, 'good');
    }
    const p = f.people.find(x => x.id === id);
    if (p && k.wed && k.wed[0] === year && !p.wed && !p.died) { p.wed = { at: s.tick, to: k.wed[1] }; tell(s, `${p.name} is married to ${k.wed[1]}.`, 'good'); }
    // The great match, if it was never made for him.
    if (p && k.match && year >= k.match.by && !p.wed && !p.died) arrange(s, p, k.match);
  });
  wane(s, f, year);
  const head = STORY[f.head - 1];
  const left = head ? head.died - year : NEVER;
  // He fails in the last years he has, and not before them.
  f.health = left <= 3 ? Math.min(f.health, Math.max(1, left * 12)) : Math.max(f.health, 30);
  STORY.forEach((k, i) => {
    const p = f.people.find(x => x.id === i + 1);
    if (!p || p.died || k.died > year) return;
    if (p.id === f.head) succeed(s, f, year, k.end); else bury(s, p, year);
  });
}

/** A match nobody made in time is made by the two families' lawyers: the feast is paid for, no land comes, and there is less love in it. */
function arrange(s: GameState, p: Person, x: { house: HouseKey; to: string }): void {
  const cost = Math.min(s.silver, ARRANGED);
  pay(s, 'gifts', cost);
  p.wed = { at: s.tick, to: x.to };
  const k = s.realm?.houses.findIndex(h => h.key === x.house) ?? -1;
  if (k >= 0 && !s.realm!.houses[k].failed) { s.realm = draftRealm(s.realm!); s.realm.houses[k].wed = s.tick; deed(s, k + 1, 5, 'The two houses were joined in marriage, on their terms'); }
  tell(s, `You made no match for ${p.name}, so his kin have. He is married to ${x.to}, for ${money(cost)}, and no land comes with her.`);
}

function bury(s: GameState, p: Person, year: number): void {
  p.died = year;
  const age = year - p.born;
  tell(s, age < 2 ? `${p.name}, an infant of the house, is dead.` : `${p.name} of your house is dead, at ${age}.`, 'bad');
}

function freeYear(s: GameState, f: Family, year: number): void {
  // Children, of the head and of his heir when the heir is married.
  const heir = heirOf(s);
  for (const p of [headOf(s)!, ...(heir && heir.of === f.head ? [heir] : [])]) {
    if (!p.wed) continue;
    const years = year - yearOf(p.wed.at);
    if (years < 1 || years > BEARS || f.people.filter(c => c.of === p.id && !c.died).length >= MOST || dice(f, BIRTH_ONE_IN) > 0) continue;
    const sex = dice(f, 2) ? 'm' : 'f';
    const used = new Set(f.people.filter(c => c.of === p.id && !c.died).map(c => c.name));
    const name = pick(f, (sex === 'm' ? MEN : WOMEN).filter(n => !used.has(n)));
    f.people.push({ id: f.next++, name, sex, born: year, died: 0, of: p.id, wed: null, traits: natured(f, matters(s.setup)), school: null });
    tell(s, `${p.id === f.head ? 'A' : `${p.name} has a`} ${sex === 'm' ? 'son' : 'daughter'}${p.id === f.head ? ' is born to the house' : ''}: ${name}.`, 'good');
  }
  // Those for whom no match was made suit themselves.
  for (const p of [headOf(s)!, ...(heir ? [heir] : [])]) if (!p.wed && year - p.born >= WEDS_ANYHOW && (p.id === f.head || p.of === f.head)) {
    const to = `${pick(f, p.sex === 'm' ? WOMEN : MEN)} of ${pick(f, PLACES)}`;
    p.wed = { at: s.tick, to };
    tell(s, `${p.name} has married ${to}. It brings no land and no quarrel.`);
  }
  for (const p of f.people) {
    if (p.died || p.id === f.head || p.born === year) continue;
    const age = year - p.born;
    if (dice(f, 100) < (age < 5 ? 3 : age < 50 ? 1 : age < 65 ? 4 : 10)) bury(s, p, year);
  }
  wane(s, f, year);
  // Nobody dies in the year it is first told that there is no heir, nor in the year there comes to be none.
  if (!heirOf(s) && (!f.bare || f.bare >= year)) { f.health = Math.max(1, f.health); return; }
  if (f.health <= 0 || dice(f, 100) * 2 < 40 - f.health) succeed(s, f, year, '');
}

/** The head is dead, and there is another. */
function succeed(s: GameState, f: Family, year: number, end: string): void {
  const old = headOf(s)!;
  const h = f.heads[f.heads.length - 1];
  h.to = year;
  h.end = end || (year - old.born >= 60 ? 'of age' : 'of a sickness');
  old.died = year;
  let next = heirOf(s);
  let fine = 0;
  tell(s, `${old.name} is dead ${h.end}, at ${year - old.born}.`, 'bad');
  if (next) {
    const kin = next.of === old.id ? (next.sex === 'm' ? 'son' : 'daughter') : f.people.find(p => p.id === next!.of)?.of === old.id ? (next.sex === 'm' ? 'grandson' : 'granddaughter') : next.of === old.of ? (next.sex === 'm' ? 'brother' : 'sister') : 'nearest kin';
    tell(s, `${next.name}, ${them(old).his} ${kin}, is head of the house.${year - next.born < OF_AGE ? '' : natureSays(next)}${next.school ? ` Schooled in ${SCHOOLS[next.school].label.toLowerCase()}: ${lower(SCHOOLS[next.school].does)}` : ''}`);
  } else { const was = s.purse.gifts; next = cousin(s, f, year); fine = s.purse.gifts - was; }
  f.head = next.id;
  f.bare = 0;
  f.health = Math.max(40, Math.min(90, 95 - Math.max(0, year - next.born - 30)));
  f.heads.push({ id: next.id, from: year, to: 0, end: '', ...(fine ? { cost: fine } : {}) });
  f.ward = null;
  if (year - next.born < OF_AGE) {
    const paid = Math.min(s.silver, wardFee(s));
    toOverlord(s, paid);
    f.ward = { until: next.born + OF_AGE, paid };
    f.heads[f.heads.length - 1].cost = fine + paid;
    tell(s, `${next.name} is ${year - next.born}, and a ward until ${f.ward.until}. The wardship costs ${money(paid)}, and one penny in ${WARD_TAKES} of the silver rents goes to Hudleston of Millom, his overlord, until then.`, 'bad');
  }
}
/** Nobody is left of the line, and somebody of the name is found. */
function cousin(s: GameState, f: Family, year: number): Person {
  const born = year - 24 - dice(f, 14);
  const p: Person = { id: f.next++, name: pick(f, MEN), sex: 'm', born, died: 0, of: 0, wed: { at: s.tick, to: `${pick(f, WOMEN)} of ${pick(f, PLACES)}` }, traits: natured(f, matters(s.setup)), school: null };
  f.people.push(p);
  const fine = Math.min(s.silver, cousinFine(s));
  pay(s, 'gifts', fine);
  if (s.realm) {
    s.realm = draftRealm(s.realm);
    s.realm.standing = Math.max(0, s.realm.standing - COUSIN_COSTS);
    s.realm.houses.forEach((h, k) => { if (!h.failed) deed(s, k + 1, -COUSIN_COSTS, 'Your house passed to a cousin they do not know'); });
  }
  tell(s, `With no heir, the house passes to a cousin, ${p.name}. The fine is ${money(fine)}${s.realm ? `, and ${COUSIN_COSTS} is lost of your standing and of every neighbour’s favour` : ''}.${natureSays(p)}`, 'bad');
  return p;
}
