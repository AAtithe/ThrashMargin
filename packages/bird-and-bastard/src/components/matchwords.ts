/** What the screens of Rivals say in more places than one. All of it is read from a view: house 0 is whoever is looking (sim/online.ts). */
import { MATCH_HOUSES, endsAt, houseName, kinOf, ranking, truceOf, feudOf, type Rank } from '../sim/online';
import { money } from '../sim/money';
import { SEASON, YEAR, yearOf } from '../sim/rules';
import type { GameState } from '../sim/types';

export const PLACE = ['1st', '2nd', '3rd', '4th'];
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

const kept = new Map<string, { look: string; rows: Rank[] }>();
/** The standing, looked over a few times in a second of the game and at every order: it is asked for by several parts of one screen. */
export function standingOf(s: GameState): Rank[] {
  const look = `${s.orders}/${Math.floor(s.tick / 5)}/${s.realm!.owner.join()}/${s.rivals!.over ? 1 : 0}/${s.rivals!.seats.map(x => Number(x.left) + 2 * Number(x.failed)).join()}`;
  const had = kept.get(s.id);
  if (had?.look === look) return had.rows;
  const rows = ranking(s);
  kept.clear();
  kept.set(s.id, { look, rows });
  return rows;
}
/** Which place you are in, in words, and whether anybody shares it. */
export function placeOf(s: GameState): { at: number; words: string } {
  const rows = standingOf(s);
  const at = rows.findIndex(r => r.house === 0);
  const me = rows[at];
  return { at, words: s.rivals!.seats[0].failed ? 'Out of it' : `${me.level ? 'Level ' : ''}${PLACE[at]} of 4` };
}
/** How the land stands between you and whoever is next to you, in a few words. */
export const gapOf = (s: GameState): string => gapIn(s, standingOf(s));
function gapIn(s: GameState, rows: Rank[]): string {
  const at = rows.findIndex(r => r.house === 0);
  const other = at ? rows[at - 1] : rows[1];
  const by = Math.abs(rows[at].land - other.land);
  if (s.rivals!.seats[0].failed) return 'The last of your people have gone';
  if (!at && !other.in) return 'Nobody else can win it';
  return by ? `${money(by)} of land ${at ? 'behind' : 'ahead of'} ${other.name}` : `Level with ${other.name} for land`;
}
/**
 * What a bargain that moves land would do to your place in the match, reckoned by carrying it out: `after` is the match as it would be. Asked only of one that moves land for
 * good.
 */
export function wouldStand(s: GameState, after: GameState): { text: string; tone?: 'good' | 'bad' } {
  const [was, now] = [ranking(s), ranking(after)];
  const at = (rows: Rank[]) => rows.findIndex(r => r.house === 0);
  const [a, b] = [at(was), at(now)];
  const by = now[b].land - was[a].land;
  return { text: `You would ${a === b ? `still be ${PLACE[b]}` : `${b > a ? 'fall' : 'rise'} from ${PLACE[a]} to ${PLACE[b]}`}, ${gapIn(after, now).replace(/^L/, 'l')}.`, tone: by < 0 || b > a ? 'bad' : by > 0 || b < a ? 'good' : undefined };
}
/** The time there is left, in years and seasons; or in years alone while there are many, where there is little room. */
export function leftOf(s: GameState, brief = false): string {
  const seasons = Math.max(0, Math.ceil((endsAt(s.setup.rivals!) - s.tick) / SEASON));
  const [y, q] = [Math.floor(seasons / (YEAR / SEASON)), seasons % (YEAR / SEASON)];
  if (brief && y > 1) return many(y, 'year');
  return [...(y ? [many(y, 'year')] : []), ...(q || !y ? [q > 1 || (!y && q !== 1) ? many(q, 'season') : 'a season'] : [])].join(' and ');
}
/** A house by its name, and whoever plays it. */
export const known = (s: GameState, i: number): string => { const x = s.rivals!.seats[i]; const name = i ? houseName(s, i) : MATCH_HOUSES[s.seat].name; return x.name && i ? `${name}, played by ${x.name}` : name; };
/** What lies between you and a house, in a sentence. */
export function between(s: GameState, i: number): { text: string; tone?: 'good' | 'bad' } {
  if (s.rivals!.seats[i].failed) return { text: 'The last of its people have gone. Its land can be bought of the estate.' };
  const kin = kinOf(s, 0, i);
  if (kin) return { text: `Kin by marriage until ${yearOf(kin)}.`, tone: 'good' };
  const truce = truceOf(s, 0, i);
  const f = feudOf(s, 0, i);
  if (truce) return { text: `A truce until ${yearOf(truce)}.`, tone: 'good' };
  return f ? { text: `At feud since ${yearOf(f.since)}.`, tone: 'bad' } : { text: 'Neither a truce nor a feud.' };
}
