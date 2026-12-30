/** The parts of the screen round the map: the rail of trades, the feed of news, and the console's own boxes. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LiveRegion } from '../lib/Kit';
import { BuildingIcon } from './icons';
import { groupsOpen, latest, when } from './Panels';
import { raiseCost } from '../sim/growth';
import { network } from '../sim/route';
import { GOODS, RULES, SEASON } from '../sim/rules';
import { whyBuilding, whyRaise } from '../sim/why';
import type { GameState, Kind } from '../sim/types';

export function RailButton({ name, art, on, onClick, children, testid, bad }: { name: string; art?: Kind; on: boolean; /** Something behind it wants looking at. */ bad?: boolean; onClick: () => void; children?: ReactNode; testid: string }) {
  return (
    <button type="button" className="bb-trade-btn" aria-expanded={on} data-on={on ? '' : undefined} data-testid={testid} onClick={onClick}>
      <span className="bb-thumb">{art ? <BuildingIcon kind={art} width={52} /> : children}</span>
      <span>{name}</span>
      {bad && <><i className="bb-lamp" data-tone="bad" aria-hidden="true" /><span className="kit-sr-only">, wants looking at</span></>}
    </button>
  );
}

export function Rail({ state: s, group, open, before, after, build = true }: { /** Whether there is anything still to be built. */ build?: boolean; state: GameState; group: string | null; open: (id: string) => void; before?: ReactNode; after?: ReactNode }) {
  return (
    <nav className="bb-rail bb-oak" aria-label="Build and manage">
      {before && <div className="bb-pinned">{before}</div>}
      <div className="bb-trades">
        {build && groupsOpen(s).map(g => <RailButton key={g.id} name={g.name} art={g.art} on={group === g.id} onClick={() => open(g.id)} testid={`rail-${g.id}`} />)}
        {after}
      </div>
    </nav>
  );
}

/** The last few pieces of news, over the corner of the map, until they are a season old. */
export function Feed({ state: s, most, fresh = SEASON }: { state: GameState; most: number; /** For how many ticks a piece of news is news. */ fresh?: number }) {
  const list = latest(s.news, most).filter(n => s.tick - n.tick < fresh).reverse();
  return (
    <ul className="bb-feed" aria-label="Latest news" data-testid="feed">
      {list.map(n => <li key={`${n.tick}/${n.text}`} data-tone={n.tone}>{n.text}{n.times > 1 ? ` (${n.times} times)` : ''} <span className="kit-sr-only">{when(n.tick)}</span></li>)}
    </ul>
  );
}

/** At most one of these in so many milliseconds is read out, whatever the clock is set to. */
const HEARD_EVERY = 8000;
/** News that is good or bad, for whoever hears the screen and does not see it: gathered, and read out now and then. What is neither can be read in the list. */
export function Heard({ state: s }: { state: GameState }) {
  const upTo = useRef(s.tick);
  const at = useRef(0);
  const [say, setSay] = useState({ text: '', n: 0 });
  useEffect(() => {
    const now = Date.now();
    if (now - at.current < HEARD_EVERY) return;
    const fresh = s.news.filter(n => n.tick > upTo.current && n.tone !== 'plain');
    if (!fresh.length) return;
    upTo.current = s.tick;
    at.current = now;
    setSay(p => ({ text: [...new Set(fresh.slice(-4).map(n => n.text))].join(' '), n: p.n + 1 }));
  }, [s]);
  return <LiveRegion message={say.text} nonce={say.n} politeness="polite" />;
}

/** The dale's hands as a row of cells: one each while they fit, then each stands for its share. */
export function Hands({ busy, all, arms = 0, shut = null }: { busy: number; all: number; /** The gates are shut: how many grown people are within, and how many found no room and took to the woods. */ shut?: { within: number; without: number } | null; /** Men under arms, who are not among the hands. */ arms?: number }) {
  const cells = Math.min(all, 24);
  const lit = all ? Math.round((busy / all) * cells) : 0;
  return (
    <div className="bb-box">
      <h3>Hands</h3>
      <div className="bb-cells" aria-hidden="true">{Array.from({ length: cells }, (_, i) => <i key={i} data-on={i < lit ? '' : undefined} />)}</div>
      <p data-testid="hands">{shut ? 'Nobody at work' : `${busy} of ${all} at work`}</p>
      {shut && <p data-testid="within">{shut.without ? `${shut.within} in the tower, ${shut.without} in the woods` : 'All in the tower'}</p>}
      {arms > 0 && <p data-testid="under-arms">{arms} under arms</p>}
    </div>
  );
}

/** Everything going up, whether new or being raised a level: how much is done, and red where it is held. */
export function Works({ state: s, choose }: { state: GameState; choose: (id: number) => void }) {
  const list = s.buildings.filter(b => !b.up || b.pile);
  if (!list.length) return <p className="bb-soft">Nothing is being built.</p>;
  const net = network(s);
  return (
    <ul className="bb-works" data-testid="works">
      {list.slice(0, 5).map(b => {
        // A new building goes up part by part; one being raised waits for all its materials and then for the masons.
        const cost = b.up ? raiseCost(b, b.level + 1) : RULES[b.kind].cost;
        const parts = GOODS.reduce((n, g) => n + (cost[g] ?? 0), 0);
        const done = b.up ? GOODS.reduce((n, g) => n + b.pile![g], 0) : b.done;
        const share = parts ? Math.min(100, Math.round((done / parts) * 100)) : 0;
        const why = b.up ? whyRaise(s, b)! : whyBuilding(s, b, net);
        return (
          <li key={b.id}>
            <button type="button" onClick={() => choose(b.id)} title={why.text}>
              <span className="bb-thumb"><BuildingIcon kind={b.kind} width={46} /></span>
              <span className="bb-going"><span>{RULES[b.kind].name}{b.up ? ', being raised' : ''}</span><span className="bb-progress" data-tone={why.tone}><i style={{ transform: `scaleX(${share / 100})` }} /></span></span>
              <b>{b.up ? `${done} of ${parts}` : `${share}%`}</b>
              <span className="kit-sr-only">. {why.text}</span>
            </button>
          </li>
        );
      })}
      {list.length > 5 && <li className="bb-soft">And {list.length - 5} more.</li>}
    </ul>
  );
}
