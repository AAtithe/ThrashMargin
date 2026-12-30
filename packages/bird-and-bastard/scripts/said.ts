/**
 * What an answer says that people will think of you, read out of its words: who, which way and how much. The harness sets it against what the answer does, so that a sentence with
 * the wrong man in it, or the wrong way round, is caught as surely as one with the wrong figure.
 */
export type Who = 'king' | 'stanley' | 'gloucester' | 'percy' | 'pennington' | 'hudleston' | 'furness' | 'broughton';
const NAMES: readonly [string, Who][] = [
  ['Percy’s people', 'percy'], ['Percy', 'percy'], ['Your overlord', 'percy'], ['Hudleston', 'hudleston'], ['Pennington', 'pennington'], ['The abbot', 'furness'], ['The abbey', 'furness'],
  ['Lord Stanley', 'stanley'], ['The Earl of Derby', 'stanley'], ['The Earl', 'stanley'], ['Warwick', 'gloucester'], ['Gloucester', 'gloucester'], ['The king', 'king'], ['Broughton', 'broughton'],
];
const ONE = NAMES.map(n => n[0]).join('|');
const SAID = new RegExp(`((?:${ONE})(?:(?:, | and |, and )(?:${ONE}))*)(?:, who [^,.]*,)?(?: each)?(?: thinks?)? (\\d+)(?: (better|the worse))?(?![\\d’])(?! (?:loads?|men|in|chances?|archers)\\b)`, 'gi');
/** Whom, and by how much. A man with no way of his own said has that of the one before him in the sentence. What is only a chance is left out. */
export function said(does: string): Map<Who, number> {
  const out = new Map<Who, number>();
  // What is said of a win holds to the end of it, whatever it is cut up by.
  does = does.replace(/\b(Win|Lose), [^.]*\./g, '');
  for (const sentence of does.split(/(?<=[.:;])\s+/)) {
    if (/^(Win|Lose|Hold it|Lose it)\b|\bchance\b|\bif not\b|\bif (?:he|it|Henry|Richard)\b/i.test(sentence)) continue;
    let way = 0;
    const found = [...sentence.matchAll(SAID)];
    for (const [i, m] of found.entries()) {
      way = m[3] ? (m[3].toLowerCase() === 'better' ? 1 : -1) : way || ((found.slice(i).find(x => x[3])?.[3] ?? '') === 'better' ? 1 : -1);
      for (const n of m[1].match(new RegExp(ONE, 'gi'))!) { const who = NAMES.find(x => x[0].toLowerCase() === n.toLowerCase())![1]; out.set(who, (out.get(who) ?? 0) + way * Number(m[2])); }
    }
  }
  return out;
}
/** What it says of every heart. */
export function heartsSaid(does: string): number { const m = /[Ee]very heart (rises|falls) (\d+)/.exec(does); return m ? (m[1] === 'rises' ? 1 : -1) * Number(m[2]) : 0; }
