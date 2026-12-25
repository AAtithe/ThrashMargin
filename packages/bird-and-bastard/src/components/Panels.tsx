/** The slate panel beside the dale: whatever is chosen, or the state of the whole place when nothing is. */
import { useMemo } from 'react';
import { Button } from '../lib/Kit';
import { GoodIcon, BuildingIcon } from './icons';
import { Household } from './Manor';
import { HoldingPanel } from './Valley';
import { houseName } from '../sim/realm';
import { money } from '../sim/money';
import { handsOf } from '../sim/manor';
import { network } from '../sim/route';
import { inStore, isHome } from '../sim/tick';
import { isStore, wants } from '../sim/logistics';
import { closed, refusal, toolsFor, trackCost } from '../sim/orders';
import { levelCap, needsFor, raiseCost, tierName } from '../sim/growth';
import { cropOf } from '../sim/farm';
import { bottlenecks, roadLoad, whyBuilding, whyRaise, whyRoad, type Bottleneck, type Why } from '../sim/why';
import { objectives, finalAim } from '../sim/objectives';
import { BUILDABLE, FIRST_GOODS, FLAG_CAP, GOODS, GOOD_NAME, LEVEL_NAME, MAX_LEVEL, RULES, SEASONS, TICKS_PER_SECOND, TIERS, TRACK_TIER, seasonOf, yearOf } from '../sim/rules';
import type { Building, GameAction, GameState, Good, Kind, News } from '../sim/types';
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

/** The goods this dale has had to do with: the first eight, and any other once it has been made, bought or begun with. */
export const goodsSeen = (s: GameState): Good[] => GOODS.filter(g => FIRST_GOODS.includes(g) || s.book[g].open + s.book[g].made + s.book[g].in > 0);

/** What raising a building takes, how that stands, and why not when it cannot be. */
function Raise({ state: s, b, act }: { state: GameState; b: Building; act: (a: GameAction) => void }) {
  if (b.pile) {
    const cost = raiseCost(b, b.level + 1);
    return (
      <>
        <h3>Being raised</h3>
        <Reason why={whyRaise(s, b)!} />
        <Goods list={GOODS.filter(g => cost[g]).map(g => [g, `${b.pile![g]} of ${cost[g]}`])} />
      </>
    );
  }
  if (b.level >= MAX_LEVEL || (b.level < levelCap(s.tier) && refusal(s, { type: 'RAISE', id: b.id }) !== null)) return null;
  const no = refusal(s, { type: 'RAISE', id: b.id });
  const cost = raiseCost(b, b.level + 1);
  return (
    <>
      <h3>Raise it: {LEVEL_NAME[b.level + 1].toLowerCase()}</h3>
      <p className="bb-soft">{b.kind === 'cottage' ? 'Room for one more household, on the same plot.' : b.kind === 'chapel' ? (b.level === 1 ? 'The chapel becomes a church.' : 'A finer church, and prouder parishioners.') : b.kind === 'hall' || b.kind === 'store' ? 'A sounder house, and a finer one.' : 'A quarter more done by the same hands.'} It goes on working meanwhile.</p>
      <Goods list={GOODS.filter(g => cost[g]).map(g => [g, String(cost[g])])} />
      <div className="bb-acts"><Button disabled={no !== null} disabledReason={no ?? ''} onClick={() => act({ type: 'RAISE', id: b.id })} data-testid="raise">Raise it</Button></div>
    </>
  );
}

/** The last six pieces of news, the same thing said again counted and not repeated. */
function latest(news: readonly News[]): (News & { times: number })[] {
  const out: (News & { times: number })[] = [];
  for (let i = news.length - 1; i >= 0; i--) {
    const had = out.find(n => n.text === news[i].text && when(n.tick) === when(news[i].tick));
    if (had) had.times++;
    else if (out.length < 6) out.push({ ...news[i], times: 1 });
    else break;
  }
  return out;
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
      <h2>{b.kind === 'chapel' && b.level > 1 ? 'Church' : rule.name}</h2>
      {b.level > 1 && <p className="bb-soft">{LEVEL_NAME[b.level]}</p>}
      <p className="bb-soft">
        {!b.up ? `Being built: ${b.done} of ${cost.reduce((n, g) => n + (rule.cost[g] ?? 0), 0)} parts done`
          : b.kind === 'cottage' ? (isHome(b) ? `${b.homes > 1 ? `${b.homes} households, ${b.adults}` : `A household of ${b.adults}`} grown, giving ${many(handsOf(b), 'hand')}${b.homes < b.level ? `. Room for ${b.level - b.homes} more` : ''}` : 'No household yet')
          : rule.staff ? `${b.staff} of ${rule.staff} at work` : rule.does}
      </p>
      <Reason why={why} />
      {b.kind === 'cottage' && isHome(b) && s.setup.manor && <Household state={s} b={b} act={act} />}
      {!b.up && <Goods list={cost.map(g => [g, `${b.stock[g]} of ${rule.cost[g]}`])} />}
      {b.up && isStore(b) && <Goods list={GOODS.filter(g => b.stock[g] > 0).map(g => [g, String(b.stock[g])])} />}
      {b.up && takes.length > 0 && <Goods list={takes.map(g => [g, `${b.stock[g]} of ${wants(b, g) || rule.takes[g]}`])} />}
      {b.kind === 'farm' && b.up && <p className="bb-soft">{many(b.fields.length, 'field')}, {b.sown} sown this year{b.sown ? `, for ${many(cropOf(b, s.harvest), 'load')}` : ''}.</p>}
      {b.kind === 'farm' && s.setup.growth && (
        <>
          <h3>Sown with</h3>
          <div className="bb-row" role="group" aria-label="Crop">
            {(['oats', 'barley'] as const).map(c => <Button key={c} size="small" aria-pressed={b.crop === c} onClick={() => b.crop !== c && act({ type: 'CROP', id: b.id, crop: c })}>{c === 'oats' ? 'Oats, for bread' : 'Barley, for ale'}</Button>)}
          </div>
        </>
      )}
      {b.kind === 'smithy' && b.up && (
        <>
          <h3>The smith makes</h3>
          <div className="bb-row" role="group" aria-label="What the smith makes">
            {(['tools', 'arms'] as const).map(c => <Button key={c} size="small" aria-pressed={b.make === c} onClick={() => b.make !== c && act({ type: 'MAKE', id: b.id, make: c })}>{c === 'tools' ? 'Tools' : 'Arms'}</Button>)}
          </div>
          <p className="bb-soft">Tools of your own save buying gear from the packmen each time you build.</p>
        </>
      )}
      {b.up && s.setup.growth && <Raise state={s} b={b} act={act} />}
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

/** A neighbour's building: what it is and how it does, and nothing to order. */
function TheirsPanel({ state: s, house, id }: { state: GameState; house: number; id: number }) {
  const d = s.realm!.houses[house - 1].dale;
  const b = d.buildings.find(x => x.id === id);
  if (!b) return null;
  return (
    <>
      <h2>{b.kind === 'hall' ? `${d.name} Hall` : b.kind === 'chapel' && b.level > 1 ? 'Church' : RULES[b.kind].name}</h2>
      <p className="bb-soft">Held by {houseName(s, house)}{b.level > 1 ? `. ${LEVEL_NAME[b.level]}` : ''}</p>
      <Reason why={whyBuilding(d, b)} />
      {b.kind === 'cottage' && b.homes > 0 && <p>{many(b.homes, 'household')}, {b.adults} grown.</p>}
      {isStore(b) && <Goods list={GOODS.filter(g => b.stock[g] > 0).map(g => [g, String(b.stock[g])])} />}
    </>
  );
}

export function SidePanel(props: Props) {
  const { state: s, picked, act, choose, lead } = props;
  const net = useMemo(() => network(s), [s]);
  // Looked over once a second of the game at Normal speed, and at every order: nobody reads faster, and a grown dale is a long look.
  const look = `${s.id}/${s.orders}/${Math.floor(s.tick / TICKS_PER_SECOND)}/${picked ? 1 : 0}`;
  const held = useMemo(() => (picked ? [] : bottlenecks(s)), [look]); // eslint-disable-line react-hooks/exhaustive-deps
  if (picked?.type === 'manor' && s.realm) return <HoldingPanel state={s} id={picked.id} act={act} />;
  if (picked?.type === 'building' && picked.house) return <TheirsPanel state={s} house={picked.house} id={picked.id} />;
  if (picked?.type === 'building') {
    const b = net.building(picked.id);
    if (b) return <BuildingPanel {...props} b={b} />;
  }
  if (picked?.type === 'road') {
    const r = net.road(picked.id);
    if (r) {
      const l = roadLoad(s, r, net);
      const flags = refusal(s, { type: 'SPACE', road: r.id });
      const track = refusal(s, { type: 'TRACK', road: r.id });
      return (
        <>
          <h2>{r.track ? 'Stoned track' : 'Path'}</h2>
          <p className="bb-soft">{many(r.path.length - 1, 'step')}, {Math.round(r.len / TICKS_PER_SECOND)} seconds end to end{r.pony ? '. A pony doubles its load' : ''}</p>
          <Reason why={whyRoad(s, r)} />
          <p>Its carrier worked {l.share} parts in a hundred of the last season. {l.waiting ? `${many(l.waiting, 'load')} waiting for it now.` : 'Nothing waits for it.'}</p>
          <div className="bb-acts">
            <Button tone="primary" disabled={flags !== null} disabledReason={flags ?? ''} onClick={() => act({ type: 'SPACE', road: r.id })} data-testid="space">Set flags along it</Button>
            {s.setup.growth && !r.track && s.tier >= TRACK_TIER && <Button disabled={track !== null} disabledReason={track ?? ''} onClick={() => act({ type: 'TRACK', road: r.id })} data-testid="track">Lay it with stone, {many(trackCost(r), 'load')}</Button>}
            <Button tone="danger" onClick={() => act({ type: 'REMOVE_ROAD', road: r.id })}>Take it up</Button>
          </div>
          <p className="bb-soft">More flags mean more carriers, each with a shorter walk. They also take more hands from the fields.{s.setup.growth && !r.track ? ` Stone makes a path much quicker to walk${s.tier < TRACK_TIER ? `, once the dale is a ${tierName(TRACK_TIER).toLowerCase()}` : ''}.` : ''}</p>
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
  const stuck = [...held.reduce((m, x) => { const had = m.get(x.text); if (had) had.n++; else m.set(x.text, { ...x, n: 1 }); return m; }, new Map<string, Bottleneck & { n: number }>()).values()];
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
      {s.setup.growth && (
        <>
          <h3 data-testid="tier">{s.tier === TIERS.length - 1 ? 'An honour' : `${/^[AEIOU]/.test(tierName(s.tier)) ? 'An' : 'A'} ${tierName(s.tier).toLowerCase()}, and to be ${/^[AEIOU]|^Honour/.test(tierName(s.tier + 1)) ? 'an' : 'a'} ${tierName(s.tier + 1).toLowerCase()}`}</h3>
          {s.tier === TIERS.length - 1 ? <p>There is no greater dale in Cumberland. {s.ponies ? `${many(s.ponies, 'pony', 'ponies')} on its tracks.` : ''}</p> : (
            <ul className="bb-lines">
              {needsFor(s, s.tier + 1).map(n => <li key={n.text} className="bb-aim"><span>{n.text}</span><b data-tone={n.now >= n.need ? 'good' : undefined}>{n.now >= n.need ? 'Done' : n.need === 1 ? 'Not yet' : `${n.now} of ${n.need}`}</b></li>)}
            </ul>
          )}
        </>
      )}
      {story && !s.setup.growth && (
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
        {latest(s.news).map((n, i) => <li key={`${n.tick}/${i}/${n.text}`} data-tone={n.tone}>{n.text}{n.times > 1 ? ` (${n.times} times)` : ''} <span className="bb-soft">{when(n.tick)}</span></li>)}
      </ul>
    </>
  );
}

export function BuildList({ state: s, pick }: { state: GameState; pick: (k: Kind) => void }) {
  const have = useMemo(() => Object.fromEntries(GOODS.map(g => [g, inStore(s, g)])) as Record<Good, number>, [s]);
  const list = (kinds: readonly Kind[]) => (
    <ul>
      {kinds.map(k => {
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
  const open = BUILDABLE.filter(k => closed(s, k) === null);
  if (!s.setup.growth) return list(open);
  const later = BUILDABLE.filter(k => RULES[k].tier === s.tier + 1);
  return (
    <>
      {GROUPS.map(([name, kinds]) => {
        const now = kinds.filter(k => open.includes(k));
        return now.length > 0 && <div key={name}><h3>{name}</h3>{list(now)}</div>;
      })}
      {later.length > 0 && <p className="bb-soft">Once the dale is a {tierName(s.tier + 1).toLowerCase()}: {later.map(k => RULES[k].name.toLowerCase()).join(', ')}.</p>}
    </>
  );
}

/** The build list of a dale with growth, by what each trade is for. */
const GROUPS: readonly [string, readonly Kind[]][] = [
  ['Homes and ways', ['cottage', 'store', 'chapel', 'bridge', 'stable', 'market', 'quay']],
  ['Wood and stone', ['woodcutter', 'coppice', 'sawpit', 'quarry', 'slate']],
  ['Food and fuel', ['farm', 'mill', 'bakehouse', 'peat', 'fishery', 'meadow', 'vaccary', 'malthouse', 'brewhouse']],
  ['Cloth and leather', ['sheepfold', 'weaver', 'fulling', 'tannery']],
  ['Iron', ['ironpit', 'charcoal', 'bloomery', 'smithy']],
];

/** The stock in store, along the top. */
export function StockBar({ state: s }: { state: GameState }) {
  return (
    <ul className="bb-stock" aria-label="In store">
      {goodsSeen(s).map(g => <li key={g} title={GOOD_NAME[g]}><GoodIcon good={g} size={22} /><span className="kit-sr-only">{GOOD_NAME[g]}</span>{inStore(s, g)} <small>{g}</small></li>)}
    </ul>
  );
}

