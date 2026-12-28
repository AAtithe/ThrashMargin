/**
 * Which chapter each game of The Stanleys has reached, kept in this browser so that the list of dales can say it. The list
 * the server sends has the year alone, so a game never opened on this device shows only that.
 */
const KEY = 'bird_chapters';

function read(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
export function noteChapter(id: string, chapter: string | null): void {
  const all = read();
  if (!chapter || all[id] === chapter) return;
  delete all[id];
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...Object.entries(all), [id, chapter]].slice(-60))));
  } catch {
    /* private mode: the year alone is shown */
  }
}
export const chapterNotes = read;
