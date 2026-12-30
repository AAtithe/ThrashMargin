/**
 * Which chapter each game of The Stanleys has reached, for the list of dales. The list the server sends has a dale's name and its year, and
 * nothing else that could say it, so the chapter is written after the name in what is saved and taken off again when it is opened: a player
 * never sees it but in the list, on any device. A dale not saved since that began is known only to the browser that played it.
 */
import type { GameState } from '../sim/types';

const MARK = / \((Chapter \d, [^()]+|All (?:eight|nine) chapters|Rivals, [^()]+)\)$/;
/** A name as it is saved, and as it is read. */
export const markName = (name: string, chapter: string | null): string => (chapter ? `${name} (${chapter})` : name);
export const plainName = (name: string): string => name.replace(MARK, '');
export const chapterIn = (name: string): string | undefined => MARK.exec(name)?.[1];
/** An opened dale with its own name again. Only a dale with chapters, or a match, was ever marked: a player may call another what he likes. */
export const unmarked = (s: GameState): GameState => ((s.saga || s.rivals) && MARK.test(s.name) ? { ...s, name: plainName(s.name) } : s);

const KEY = 'bird_chapters';
/** What this browser wrote down before that. */
export function chapterNotes(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
