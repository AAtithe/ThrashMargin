/** The slate panel beside the dale: whatever is chosen, or the state of the whole place when nothing is. */
import { useMemo } from 'react';
import { Button } from '../lib/Kit';
import { GoodIcon, BuildingIcon } from './icons';
import { Household } from './Manor';
import { money } from '../sim/money';
import { handsOf } from '../sim/manor';
import { network } from '../sim/route';
import { inStore, isHome } from '../sim/tick';
import { isStore, wants } from '../sim/logistics';
import { refusal, toolsFor } from '../sim/orders';
import { cropOf } from '../sim/farm';
import { bottlenecks, roadLoad, whyBuilding, whyRoad, type Bottleneck, type Why } from '../sim/why';
import { objectives, finalAim } from '../sim/objectives';
import { BUILDABLE, FLAG_CAP, GOODS, GOOD_NAME, RULES, SEASONS, TICKS_PER_SECOND, seasonOf, yearOf } from '../sim/rules';
import type { Building, GameAction, GameState, Good, Kind } from '../sim/types';
import type { Picked } from '../game/scene';

export const when = (tick: number) => `${SEASONS[seasonOf(tick)]} ${yearOf(tick)}`;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

function Reason({ why }: { why: Why }) {
  return <p className="bb-why" data-tone={why.tone} data-testid="why">{why.text}</p>;
}

function Goods({ list }: { list: [Good, string][] }) {
  return (
    <ul className="bb-goods">
      {list.map(([g, text]) => <li key={g}><GoodIcon good={g} /> {text} {GOOD_NAME[g]}</li>)}
    </ul>
  );
}

interface Props {
  state: GameState;
  picked: Picked;
  act: (a: GameAction) => void;
  choose: (p: Picked, go?: boolean) => void;
  lead: (flag: number) => void;
}

function BuildingPanel({ state: s, b, act, lead }: Props & { b: Building }) {
  const rule = RULES[b.kind];
  const why = whyBuilding(s, b);
  const joined = network(s).to(s.buildings[0].flag).has(b.flag);
  const cost = GOODS.filter(g => (rule.cost[g] ?? 0) > 0);
  const takes = GOODS.filter(g => (rule.takes[g] ?? 0) > 0);
  const can = (a: GameAction) => refusal(s, a) === null;
  return (
    <>
      <h2>{rule.name}</h2>
      <p className="bb-soft">
        {!b.up ? `Being built: ${b.done} of ${cost.reduce((n, g) => n + (rule.cost[g] ?? 0), 0)} parts done`
          : b.kind === 'cottage' ? (isHome(b) ? `A household of ${b.adults} grown, giving ${many(handsOf(b), 'hand')}` : 'No household yet')
          : rule.staff ? `${b.staff} of ${rule.staff} at work` : rule.does}
      </p>
      <Reason why={why} />
      {b.kind === 'cottage' && isHome(b) && s.setup.manor && <Household state={s} b={b} act={act} />}
      {!b.up && <Goods list={cost.map(g => [g, `${b.stock[g]} of ${rule.cost[g]}`])} />}
      {b.up && isStore(b) && <Goods list={GOODS.filter(g => b.stock[g] > 0).map(g => [g, String(b.stock[g])])} />}
      {b.up && takes.length > 0 && <Goods list={takes.map(g => [g, `${b.stock[g]} of ${wants(b, g) || rule.takes[g]}`])} />}
      {b.kind === 'farm' && b.up && <p className="bb-soft">{many(b.fields.length, 'field')}, {b.sown} sown this year{b.sown ? `, for ${many(cropOf(b, s.harvest), 'load')}` : ''}.</p>}
      <div className="bb-acts">
        {!joined && <Button tone="primary" onClick={() => lead(b.flag)} data-testid="lead">Lead a path from here</Button>}
        {b.up && rule.staff > 0 && <Button onClick={() => act({ type: 'WORK', id: b.id, on: !b.on })}>{b.on ? 'Stop work here' : 'Start work again'}</Button>}
        {can({ type: 'FIRST', id: b.id, first: !b.first }) && <Button aria-pressed={b.first} onClick={() => act({ type: 'FIRST', id: b.id, first: !b.first })}>{b.first ? 'Served first' : 'Serve this first'}</Button>}
        {joined && <Button onClick={() => lead(b.flag)}>Lead another path</Button>}
        {can({ type: 'DEMOLISH', id: b.id }) && <Button tone="danger" onClick={() => act({ type: 'DEMOLISH', id: b.id })}>Pull it down</Button>}
      </div>
    </>
  );
}

export function SidePanel(props: Props) {
  const { state: s, picked, act, choose, lead } = props;
  const net = useMemo(() => network(s), [s]);
  if (picked?.type === 'building') {
    const b = net.building(picked.id);
    if (b) return <BuildingPanel {...props} b={b} />;
  }
  if (picked?.type === 'road') {
    const r = net.road(picked.id);
    if (r) {
      const l = roadLoad(s, r, net);
      const flags = refusal(s, { type: 'SPACE', road: r.id });
      return (
        <>
          <h2>Path</h2>
          <p className="bb-soft">{many(r.path.length - 1, 'step')}, {Math.round(r.len / TICKS_PER_SECOND)} seconds end to end</p>
          <Reason why={whyRoad(s, r)} />
          <p>Its carrier worked {l.share} parts in a hundred of the last season. {l.waiting ? `${many(l.waiting, 'load')} waiting for it now.` : 'Nothing waits for it.'}</p>
          <div className="bb-acts">
            <Button tone="primary" disabled={flags !== null} disabledReason={flags ?? ''} onClick={() => act({ type: 'SPACE', road: r.id })} data-testid="space">Set flags along it</Button>
            <Button tone="danger" onClick={() => act({ type: 'REMOVE_ROAD', road: r.id })}>Take it up</Button>
          </div>
          <p className="bb-soft">More flags mean more carriers, each with a shorter walk. They also take more hands from the fields.</p>
        </>
      );
    }
  }
  if (picked?.type === 'flag') {
    const f = net.flag(picked.id);
    if (f) {
      const count = GOODS.map(g => [g, f.goods.filter(l => l.g === g).length] as [Good, number]).filter(x => x[1] > 0);
      const lift = refusal(s, { type: 'REMOVE_FLAG', flag: f.id });
      return (
        <>
          <h2>Flag</h2>
          <p className="bb-soft">{many(net.roadsAt(f.id).length, 'path')} meet here</p>
          <Reason why={f.goods.length >= FLAG_CAP ? { tone: 'stuck', text: `Full. It holds ${FLAG_CAP} loads, and nobody can set down another.` } : { tone: 'good', text: f.goods.length ? `${many(f.goods.length, 'load')} waiting, of ${FLAG_CAP} it can hold.` : 'Nothing is waiting here.' }} />
          {count.length > 0 && <Goods list={count.map(([g, n]) => [g, String(n)])} />}
          <div className="bb-acts">
            <Button tone="primary" onClick={() => lead(f.id)} data-testid="lead">Lead a path from here</Button>
            {lift === null && <Button tone="danger" onClick={() => act({ type: 'REMOVE_FLAG', flag: f.id })}>Lift the flag</Button>}
          </div>
        </>
      );
    }
  }
  // Six hungry cottages are one line with a count, not six lines.
  const stuck = [...bottlenecks(s).reduce((m, x) => { const had = m.get(x.text); if (had) had.n++; else m.set(x.text, { ...x, n: 1 }); return m; }, new Map<string, Bottleneck & { n: number }>()).values()];
  const story = s.setup.mode === 'story';
  return (
    <>
      <h2>{s.name}</h2>
      <p className="bb-soft">Tap a building, a path or a flag to ask after it.</p>
      <h3>What is held up</h3>
      <ul className="bb-lines" data-testid="stuck">
        {stuck.length === 0 && <li>Nothing. Everybody has what they need.</li>}
        {stuck.slice(0, 5).map(x => <li key={`${x.kind}${x.id}`}><button type="button" onClick={() => choose({ type: x.kind, id: x.id }, true)}>{x.n > 1 ? x.text.replace(':', ` (${x.n}):`) : x.text}</button></li>)}
        {stuck.length > 5 && <li className="bb-soft">And {stuck.length - 5} more.</li>}
      </ul>
      {story && (
        <>
          <h3>Aims</h3>
          <ul className="bb-lines">
            {objectives(s).map(o => {
              const met = s.chapter.met.includes(o.id);
              const [now, need] = o.at(s);
              return <li key={o.id} className="bb-aim"><span>{o.text}</span><b data-tone={met ? 'good' : undefined}>{met ? 'Done' : `${now} of ${need}`}</b></li>;
            })}
            <li>{finalAim(s)}</li>
          </ul>
        </>
      )}
      <h3>News</h3>
      <ul className="bb-lines">
        {s.news.slice(-6).reverse().map((n, i) => <li key={`${n.tick}/${i}/${n.text}`} data-tone={n.tone}>{n.text} <span className="bb-soft">{when(n.tick)}</span></li>)}
      </ul>
    </>
  );
}

export function BuildList({ state: s, pick }: { state: GameState; pick: (k: Kind) => void }) {
  const have = useMemo(() => Object.fromEntries(GOODS.map(g => [g, inStore(s, g)])) as Record<Good, number>, [s]);
  return (
    <ul>
      {BUILDABLE.map(k => {
        const r = RULES[k];
        return (
          <li key={k}>
            <button type="button" className="bb-item" data-build={k} onClick={() => pick(k)}>
              <BuildingIcon kind={k} />
              <span style={{ color: 'inherit' }}><b>{r.name}</b><span>{r.does}{r.staff ? `. ${many(r.staff, 'hand')}` : ''}</span></span>
              <span className="bb-cost" style={{ color: 'inherit' }}>
                {toolsFor(s, k) > 0 && <i data-short={toolsFor(s, k) > s.silver ? '' : undefined}>{money(toolsFor(s, k))}</i>}
                {GOODS.filter(g => r.cost[g]).map(g => <i key={g} data-short={have[g] < (r.cost[g] ?? 0) ? '' : undefined}>{r.cost[g]} {GOOD_NAME[g]}{have[g] < (r.cost[g] ?? 0) ? ` (have ${have[g]})` : ''}</i>)}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The stock in store, along the top. */
export function StockBar({ state: s }: { state: GameState }) {
  return (
    <ul className="bb-stock" aria-label="In store">
      {GOODS.map(g => <li key={g} title={GOOD_NAME[g]}><GoodIcon good={g} size={22} /><span className="kit-sr-only">{GOOD_NAME[g]}</span>{inStore(s, g)} <small>{g}</small></li>)}
    </ul>
  );
}

