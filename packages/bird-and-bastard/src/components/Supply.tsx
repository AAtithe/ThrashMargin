/**
 * The chains the dale lives by, along the foot of the map: what is in store at each step, and between two
 * steps a link in the colour of the work that joins them. Green, somebody is at it; amber, it rests or is
 * held in part; red, it is stopped or nobody does it. A press goes to the work that is in the way.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { network } from '../sim/route';
import { inStore } from '../sim/logistics';
import { isHome } from '../sim/tick';
import { closed } from '../sim/orders';
import { isWanted } from '../sim/account';
import { whyBuilding } from '../sim/why';
import { GOOD_NAME, RULES, TICKS_PER_SECOND } from '../sim/rules';
import type { Building, GameState, Good, Kind } from '../sim/types';

type Tone = 'good' | 'warn' | 'bad';
interface Step { name: string; n: number; short: boolean; good: Good | null }
interface Link { tone: Tone; text: string; at: number; build: Kind | null }
export interface Chain { id: string; name: string; steps: Step[]; links: Link[] }

/** Each chain, its goods in order, and the trade that fills the second of every two. Shown from the first when `always`. */
const CHAINS: readonly { id: string; name: string; goods: readonly Good[]; by: readonly Kind[]; always?: boolean }[] = [
  { id: 'bread', name: 'Bread', goods: ['oats', 'meal', 'bread'], by: ['mill', 'bakehouse'], always: true },
  { id: 'building', name: 'Building', goods: ['timber', 'boards', 'stone'], by: ['sawpit', 'quarry'], always: true },
  { id: 'dairy', name: 'Dairy', goods: ['hay', 'dairy'], by: ['vaccary'] },
  { id: 'ale', name: 'Ale', goods: ['barley', 'malt', 'ale'], by: ['malthouse', 'brewhouse'] },
  { id: 'cloth', name: 'Cloth', goods: ['wool', 'web', 'cloth'], by: ['weaver', 'fulling'] },
  { id: 'leather', name: 'Leather', goods: ['hides', 'leather'], by: ['tannery'] },
  { id: 'iron', name: 'Iron', goods: ['ore', 'iron', 'tools'], by: ['bloomery', 'smithy'] },
];
const SHORT: Partial<Record<Good, string>> = { bread: 'Bread', web: 'Web', ore: 'Ore', dairy: 'Butter' };
const title = (t: string) => t[0].toUpperCase() + t.slice(1);
const an = (t: string) => `${/^[aeiou]/.test(t) ? 'an' : 'a'} ${t}`;

function linkBy(s: GameState, why: (b: Building) => ReturnType<typeof whyBuilding>, kind: Kind, makes: Good): Link {
  const name = RULES[kind].name.toLowerCase();
  const all = s.buildings.filter(b => b.kind === kind);
  if (!all.length) return { tone: inStore(s, makes) ? 'warn' : 'bad', text: `There is no ${name} to make ${GOOD_NAME[makes]}.`, at: 0, build: closed(s, kind) === null ? kind : null };
  const said = all.map(b => ({ b, w: why(b) }));
  const stuck = said.find(x => x.w.tone === 'stuck');
  const works = said.find(x => x.w.tone === 'good' && x.b.up);
  const one = works && !stuck ? works : stuck ?? said[0];
  return { tone: works && !stuck ? 'good' : stuck && !works ? 'bad' : 'warn', text: `${RULES[kind].name}: ${one.w.text}`, at: one.b.id, build: null };
}

export function chainsOf(s: GameState): Chain[] {
  const net = network(s);
  const why = (b: Building) => whyBuilding(s, b, net);
  const step = (g: Good): Step => { const n = inStore(s, g); return { name: SHORT[g] ?? title(GOOD_NAME[g]), n, short: n === 0 && isWanted(s, g), good: g }; };
  const out: Chain[] = CHAINS.filter(c => c.always || c.by.some(k => s.buildings.some(b => b.kind === k)))
    .map(c => {
      const links = c.by.map((k, i) => linkBy(s, why, k, c.goods[i + 1]));
      // None in store matters when it is wanted, or when whoever makes it has stopped.
      return { id: c.id, name: c.name, links, steps: c.goods.map(step).map((x, i) => ({ ...x, short: x.short || (x.n === 0 && links[i - 1]?.tone === 'bad') })) };
    });
  // A cottage burns a load of peat for every two households in it, once a winter (sim/tick.ts, householdDue).
  const homes = s.buildings.filter(isHome);
  const n = homes.reduce((t, b) => t + b.homes, 0);
  const need = homes.reduce((t, b) => t + Math.ceil(b.homes / 2), 0);
  const peat = step('peat');
  const cutter = s.buildings.find(b => b.kind === 'peat');
  out.splice(2, 0, {
    id: 'winter', name: 'Winter',
    steps: [{ ...peat, short: peat.n === 0 && need > 0 }, { name: n === 1 ? 'home' : 'homes', n, short: false, good: null }],
    links: [{ tone: peat.n >= need ? 'good' : peat.n > 0 ? 'warn' : 'bad', text: `${n === 1 ? 'One home burns' : `${n} homes burn`} ${need} ${need === 1 ? 'load' : 'loads'} of peat in a winter, and ${peat.n} ${peat.n === 1 ? 'is' : 'are'} in store.`, at: cutter?.id ?? 0, build: cutter ? null : 'peat' }],
  });
  return out;
}

export function SupplyStrip({ state: s, go, build }: { state: GameState; go: (building: number) => void; build: (k: Kind) => void }) {
  // Looked over once a second of the game at Normal speed and at every order, as the console is.
  const look = `${s.id}/${s.orders}/${Math.floor(s.tick / TICKS_PER_SECOND)}`;
  const chains = useMemo(() => chainsOf(s), [look]); // eslint-disable-line react-hooks/exhaustive-deps
  // When there are more trades than there is room for, the edge fades and an arrow leads on to the rest.
  const bar = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState<'' | 'on' | 'back'>('');
  useEffect(() => {
    const b = bar.current;
    if (!b) return;
    const look = () => setMore(b.scrollWidth <= b.clientWidth + 2 ? '' : b.scrollLeft + b.clientWidth < b.scrollWidth - 6 ? 'on' : 'back');
    look();
    const watch = new ResizeObserver(look);
    watch.observe(b);
    b.addEventListener('scroll', look, { passive: true });
    return () => { watch.disconnect(); b.removeEventListener('scroll', look); };
  }, [chains.length]);
  return (
    <div className="bb-strip" data-more={more || undefined}>
    <ul ref={bar} className="bb-supply bb-panel" data-many={chains.length > 5 ? '' : undefined} aria-label="What the dale lives by" data-testid="supply">
      {chains.map(c => {
        const worst = c.links.find(l => l.tone === 'bad') ?? c.links.find(l => l.tone === 'warn') ?? c.links[0];
        const say = c.links.map(l => l.text).join(' ');
        const press = () => (worst.build ? build(worst.build) : worst.at && go(worst.at));
        return (
          <li key={c.id}>
            <button type="button" title={say} onClick={press} data-chain={c.id} data-tone={worst.tone}>
              <b className="bb-chain">{c.name}</b>
              <span className="bb-line">
                {c.steps.map((x, i) => (
                  <span key={x.name} className="bb-link">
                    {i > 0 && <i className="bb-bond" data-tone={c.links[i - 1].tone} aria-hidden="true" />}
                    {x.good ? <span>{x.name} <b data-tone={x.short ? 'bad' : undefined}>{x.n}</b></span> : <span><b>{x.n}</b> {x.name}</span>}
                  </span>
                ))}
              </span>
              <span className="kit-sr-only">. {say} {worst.build ? `Build ${an(RULES[worst.build].name.toLowerCase())}.` : worst.at ? 'Go there.' : ''}</span>
            </button>
          </li>
        );
      })}
    </ul>
    {more && (
      <button type="button" className="bb-more" aria-label={more === 'on' ? 'More trades' : 'Back to the first trades'} onClick={() => { const b = bar.current!; b.scrollTo({ left: more === 'on' ? b.scrollLeft + b.clientWidth * 0.7 : 0, behavior: document.documentElement.dataset.motion === 'off' ? 'auto' : 'smooth' }); }}>
        <svg viewBox="0 0 12 16" width="12" height="16" aria-hidden="true"><path d={more === 'on' ? 'M3 2l6 6-6 6' : 'M9 2L3 8l6 6'} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    )}
    </div>
  );
}
