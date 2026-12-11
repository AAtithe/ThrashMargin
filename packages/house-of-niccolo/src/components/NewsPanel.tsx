/**
 * The news: the chronicle, newest first, with a row of filter chips by what an entry is about.
 * The chronicle's fifteen kinds (sim/world.ts, CHRONICLE_KINDS) fall into six groups a player thinks
 * in: raids (pirates, galleys, brigands) and revolts are perils that befall a house, with plague, not
 * rivals' schemes or wars it fights. The same labels head the pause screen's summary and the final
 * chronicle. An entry that names a city selects it on the map.
 */
import { useMemo, useState } from 'react';
import { CITY, shortDate } from '../sim/content';
import type { ChronicleKind, GameState } from '../sim/types';
import { UI } from '../theme';
import { Icon, type IconName } from './icons';
import { Empty, Title } from './ui';
import { BattleStrip } from './BattleReport';

export type NewsGroup = 'trade' | 'rivals' | 'money' | 'wars' | 'events' | 'story';

export const NEWS_GROUPS: { id: NewsGroup; label: string; icon: IconName; kinds: ChronicleKind[] }[] = [
  { id: 'trade', label: 'Trade and arrivals', icon: 'cog', kinds: ['arrival', 'trade', 'fleet', 'building'] },
  { id: 'rivals', label: 'Rivals and schemes', icon: 'rivals', kinds: ['rival', 'agent'] },
  { id: 'money', label: 'Money and debt', icon: 'debt', kinds: ['debt'] },
  { id: 'wars', label: 'Wars and condotte', icon: 'condotte', kinds: ['war', 'contract'] },
  { id: 'events', label: 'Perils and plague', icon: 'city', kinds: ['raid', 'revolt', 'plague', 'event'] },
  { id: 'story', label: 'Story', icon: 'chapter', kinds: ['chapter', 'history'] },
];

const GROUP_OF: Record<ChronicleKind, NewsGroup> = Object.fromEntries(
  NEWS_GROUPS.flatMap(g => g.kinds.map(k => [k, g.id])),
) as Record<ChronicleKind, NewsGroup>;

export function newsGroupOf(kind: ChronicleKind): NewsGroup {
  return GROUP_OF[kind] ?? 'events';
}

const toneColour = (t: string) => (t === 'good' ? UI.good : t === 'bad' ? UI.bad : t === 'warn' ? UI.warn : t === 'story' ? UI.brass : UI.text);

export function NewsPanel({ s, onSelectCity }: { s: GameState; onSelectCity: (id: string) => void }) {
  /** The groups shown; empty means every group. */
  const [shown, setShown] = useState<NewsGroup[]>([]);
  const counts = useMemo(() => {
    const c: Record<NewsGroup, number> = { trade: 0, rivals: 0, money: 0, wars: 0, events: 0, story: 0 };
    for (const e of s.chronicle) c[newsGroupOf(e.kind)] += 1;
    return c;
  }, [s.chronicle]);
  const battles = useMemo(() => new Map((s.battles ?? []).map(b => [b.id, b])), [s.battles]);
  const entries = shown.length ? s.chronicle.filter(e => shown.includes(newsGroupOf(e.kind))) : s.chronicle;
  const flip = (g: NewsGroup) => setShown(cur => (cur.includes(g) ? cur.filter(x => x !== g) : [...cur, g]));

  return (
    <div>
      <Title icon="chronicle">News</Title>
      <div className="hn-filters" role="group" aria-label="Show news about">
        <button type="button" className="kit-btn kit-btn--small nr-btn hn-filter" aria-pressed={shown.length === 0} onClick={() => setShown([])}>
          Everything <span className="hn-filter-n">{s.chronicle.length}</span>
        </button>
        {NEWS_GROUPS.map(g => (
          <button key={g.id} type="button" className="kit-btn kit-btn--small nr-btn hn-filter" aria-pressed={shown.includes(g.id)} onClick={() => flip(g.id)}>
            <Icon name={g.icon} size={16} />{g.label} <span className="hn-filter-n">{counts[g.id]}</span>
          </button>
        ))}
      </div>
      <p className="hn-soft" aria-live="polite" style={{ margin: '0.2rem 0 0.5rem' }}>
        {shown.length === 0 ? `The last ${s.chronicle.length} entries, newest first.` : `${entries.length} of ${s.chronicle.length} entries.`}
      </p>
      {entries.length === 0 && <Empty>{s.chronicle.length ? 'Nothing of that kind yet.' : 'Nothing yet.'}</Empty>}
      <ol className="hn-news">
        {entries.map((c, i) => {
          const city = c.city && CITY[c.city] ? c.city : null;
          const body = (
            <>
              <span className="hn-entry-date">{shortDate(c.day)}</span>
              <span>
                <span style={{ color: toneColour(c.tone) }}>{c.text}</span>
                {c.battle && battles.get(c.battle) && <BattleStrip b={battles.get(c.battle)!} />}
                {city && <span className="hn-entry-city"><Icon name="city" size={14} />{CITY[city].name}</span>}
              </span>
            </>
          );
          return (
            <li key={`${c.day}-${i}-${c.text.length}`}>
              {city ? (
                <button type="button" className={`hn-entry hn-entry--btn t-${c.tone}`} onClick={() => onSelectCity(city)}
                  title={`Show ${CITY[city].name} on the map`}>
                  {body}
                </button>
              ) : (
                <div className={`hn-entry t-${c.tone}`}>{body}</div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
