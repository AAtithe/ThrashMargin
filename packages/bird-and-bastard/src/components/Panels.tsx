/** What the console says: of whatever is chosen, or of the whole place when nothing is. */
import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '../lib/Kit';
import { GoodIcon, BuildingIcon } from './icons';
import { HoldingPanel, Household, MatchHolding, WarBuilding } from './parts';
import { houseName } from '../sim/realm';
import { money } from '../sim/money';
import { handsOf } from '../sim/manor';
import { network } from '../sim/route';
import { inStore, isHome } from '../sim/tick';
import { isStore, lacking, wants } from '../sim/logistics';
import { closed, refusal, toolsFor, trackCost } from '../sim/orders';
import { levelCap, needsFor, raiseCost, tierName } from '../sim/growth';
import { cropOf } from '../sim/farm';
import { bottlenecks, roadLoad, whyBuilding, whyRaise, whyRoad, type Bottleneck, type Why } from '../sim/why';
import { BUILDABLE, FIRST_GOODS, FLAG_CAP, GOODS, an, GOOD_NAME, someOf, LEVEL_NAME, MAX_LEVEL, RULES, SEASONS, TICKS_PER_SECOND, TIERS, TRACK_TIER, makes, seasonOf, yearOf } from '../sim/rules';
import type { Building, GameAction, GameState, Good, Kind, News } from '../sim/types';
import { HALL_HOLDS, ROOM, SIGHT_LEVEL } from '../sim/warrules';
import type { Picked } from '../game/scene';
import { adviceFor } from './Advice';
import { AimsList } from './Saga';
import { OldWords } from './parts';

export const when = (tick: number) => `${SEASONS[seasonOf(tick)]} ${yearOf(tick)}`;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

function Reason({ why }: { why: Why }) {
  return <p className="bb-why" data-tone={why.tone} data-testid="why">{why.text}</p>;
}

/** The thing chosen, at the head of its panel: its picture, its name and how it stands, edged by whether it does well. */
function Head({ name, kind, tone, children }: { name: string; kind?: Kind; tone?: Why['tone']; children: ReactNode }) {
  return (
    <div className="bb-head" data-tone={tone}>
      {kind && <span className="bb-thumb"><BuildingIcon kind={kind} width={58} /></span>}
      <div><h2>{name}</h2><p className="bb-soft">{children}</p></div>
    </div>
  );
}

function Goods({ list }: { list: [Good, string][] }) {
  return (
    <ul className="bb-goods">
      {list.map(([g, text]) => <li key={g}><GoodIcon good={g} /> {text === '1' ? someOf(1, g) : `${text} ${GOOD_NAME[g]}`}</li>)}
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
      <p className="bb-soft">{b.kind === 'cottage' ? 'Room for one more household, on the same plot.' : b.kind === 'chapel' ? (b.level === 1 ? 'The chapel becomes a church.' : 'A finer church, and prouder parishioners.') : b.kind === 'pele' ? `Room for ${ROOM} more people within, and a longer reach.` : b.kind === 'watch' ? `It will see ${SIGHT_LEVEL} steps farther.` : b.kind === 'butts' ? 'A better kept ground. Nobody shoots the better for it.' : b.kind === 'hall' && s.setup.conflict && b.level + 1 === HALL_HOLDS ? 'A strong house: people can be shut up in it from then on.' : b.kind === 'hall' || b.kind === 'store' ? 'A sounder house, and a finer one.' : 'A quarter more done by the same hands.'} It goes on working meanwhile.</p>
      <Goods list={GOODS.filter(g => cost[g]).map(g => [g, String(cost[g])])} />
      <div className="bb-acts"><Button disabled={no !== null} disabledReason={no ?? ''} onClick={() => act({ type: 'RAISE', id: b.id })} data-testid="raise">Raise it</Button></div>
    </>
  );
}

/** The last pieces of news, the same thing said again counted and not repeated. */
export function latest(news: readonly News[], most = 6): (News & { times: number })[] {
  const out: (News & { times: number })[] = [];
  for (let i = news.length - 1; i >= 0; i--) {
    const had = out.find(n => n.text === news[i].text && when(n.tick) === when(news[i].tick));
    if (had) had.times++;
    else if (out.length < most) out.push({ ...news[i], times: 1 });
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
  /** Take up a building to place it. */
  begin: (k: Kind) => void;
  /** Whether the advice is on the screen above, and what it says is not to be said again. */
  advised?: boolean;
  /** Begin a bargain about a manor, in a match. */
  offer?: (d: { house: number; give?: number; ask?: number }) => void;
}

/** Where the trouble really is, when a building waits for something nobody has in store: at whoever makes it, or in there being nobody. */
function Remedy({ state: s, b, choose, begin }: Props & { b: Building }) {
  const g = b.up ? lacking(b) : GOODS.find(x => b.stock[x] < (RULES[b.kind].cost[x] ?? 0)) ?? null;
  if (!g || inStore(s, g) > 0) return null;
  const maker = s.buildings.find(x => RULES[x.kind].gives === g) ?? s.buildings.find(x => makes(x.kind, g));
  if (maker) return <Button onClick={() => choose({ type: 'building', id: maker.id }, true)}>Go to the {RULES[maker.kind].name.toLowerCase()}</Button>;
  const kind = BUILDABLE.find(k => RULES[k].gives === g && closed(s, k) === null);
  return kind ? <Button tone="primary" onClick={() => begin(kind)}>Build {an(RULES[kind].name.toLowerCase())}</Button> : null;
}

function BuildingPanel(props: Props & { b: Building }) {
  const { state: s, b, act, lead } = props;
  const rule = RULES[b.kind];
  const why = whyBuilding(s, b);
  const joined = network(s).to(s.buildings[0].flag).has(b.flag);
  const cost = GOODS.filter(g => (rule.cost[g] ?? 0) > 0);
  const takes = GOODS.filter(g => (rule.takes[g] ?? 0) > 0);
  const can = (a: GameAction) => refusal(s, a) === null;
  return (
    <>
      <Head name={b.kind === 'chapel' && b.level > 1 ? 'Church' : rule.name} kind={b.kind} tone={why.tone}>
        {!b.up ? `Being built: ${b.done} of ${cost.reduce((n, g) => n + (rule.cost[g] ?? 0), 0)} parts done`
          : b.kind === 'cottage' ? (isHome(b) ? `${b.homes > 1 ? `${b.homes} households, ${b.adults}` : `A household of ${b.adults}`} grown, giving ${many(handsOf(b), 'hand')}${b.homes < b.level ? `. Room for ${b.level - b.homes} more` : ''}` : 'No household yet')
          : rule.staff ? `${b.staff} of ${rule.staff} at work` : rule.does}{b.level > 1 ? `. ${LEVEL_NAME[b.level]}` : ''}
      </Head>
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
      {s.setup.conflict && <WarBuilding state={s} id={b.id} />}
      {b.up && s.setup.growth && <Raise state={s} b={b} act={act} />}
      <div className="bb-acts">
        {!joined && <Button tone="primary" onClick={() => lead(b.flag)} data-testid="lead">Lead a path from here</Button>}
        {why.tone === 'stuck' && b.on && <Remedy {...props} />}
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
      <Head name={b.kind === 'hall' ? `${d.name} Hall` : b.kind === 'chapel' && b.level > 1 ? 'Church' : RULES[b.kind].name} kind={b.kind}>
        Held by {houseName(s, house)}{b.level > 1 ? `. ${LEVEL_NAME[b.level]}` : ''}
      </Head>
      {/* In a match nobody is told what a rival has in his stores, nor what he is short of. */}
      {!s.rivals && <Reason why={whyBuilding(d, b)} />}
      {s.rivals && !b.up && <p className="bb-soft">Not finished yet.</p>}
      {b.kind === 'cottage' && b.homes > 0 && <p>{many(b.homes, 'household')}, {b.adults} grown.</p>}
      {!s.rivals && isStore(b) && <Goods list={GOODS.filter(g => b.stock[g] > 0).map(g => [g, String(b.stock[g])])} />}
    </>
  );
}

/** Everything that stands, by name: the map in words, and the way to any of it without the map. Looked into only while it is open. */
function Standing({ state: s, choose }: { state: GameState; choose: (p: Picked, go?: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const look = open ? `${s.id}/${s.orders}/${Math.floor(s.tick / TICKS_PER_SECOND)}` : '';
  const list = useMemo(() => {
    if (!open) return [];
    const net = network(s);
    return s.buildings.map(b => ({ id: b.id, name: RULES[b.kind].name, why: whyBuilding(s, b, net) })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id - b.id));
  }, [look]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <details className="bb-rest" onToggle={e => setOpen(e.currentTarget.open)} data-testid="standing">
      <summary>Ask after anything <b>{many(s.buildings.length, 'building')}</b></summary>
      <p className="bb-soft">Tap it on the map, or choose it here.</p>
      <ul className="bb-lines">{list.map(x => <li key={x.id}><button type="button" onClick={() => choose({ type: 'building', id: x.id }, true)}><b>{x.name}</b>: {x.why.text}</button></li>)}</ul>
    </details>
  );
}

export function SidePanel(props: Props) {
  const { state: s, picked, act, choose, lead } = props;
  const net = useMemo(() => network(s), [s]);
  // Looked over once a second of the game at Normal speed, and at every order: nobody reads faster, and a grown dale is a long look.
  const look = `${s.id}/${s.orders}/${Math.floor(s.tick / TICKS_PER_SECOND)}/${picked ? 1 : 0}`;
  const held = useMemo(() => (picked ? [] : bottlenecks(s)), [look]); // eslint-disable-line react-hooks/exhaustive-deps
  if (picked?.type === 'manor' && s.realm) return s.rivals ? <MatchHolding state={s} id={picked.id} act={act} offer={props.offer} /> : <HoldingPanel state={s} id={picked.id} act={act} />;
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
          <Head name={r.track ? 'Stoned track' : 'Path'} tone={whyRoad(s, r).tone}>{many(r.path.length - 1, 'step')}, {Math.round(r.len / TICKS_PER_SECOND)} seconds end to end{r.pony ? '. A pony doubles its load' : ''}</Head>
          <Reason why={whyRoad(s, r)} />
          <p>Its carrier worked {l.share} parts in a hundred of the last season. {l.waiting ? `${many(l.waiting, 'load')} waiting for it now.` : 'Nothing waits for it.'}</p>
          <div className="bb-acts">
            <Button tone="primary" disabled={flags !== null} disabledReason={flags ?? ''} onClick={() => act({ type: 'SPACE', road: r.id })} data-testid="space">Set flags along it</Button>
            {s.setup.growth && !r.track && s.tier >= TRACK_TIER && <Button disabled={track !== null} disabledReason={track ?? ''} onClick={() => act({ type: 'TRACK', road: r.id })} data-testid="track">Lay it with stone, {many(trackCost(r), 'load')}</Button>}
            <Button tone="danger" onClick={() => act({ type: 'REMOVE_ROAD', road: r.id })}>Take it up</Button>
          </div>
          <p className="bb-soft">More flags mean more carriers, each with a shorter walk. They also take more hands from the fields.{s.setup.growth && !r.track ? ` Stone makes a path much quicker to walk${s.tier < TRACK_TIER ? `, once the dale is ${an(tierName(TRACK_TIER).toLowerCase())}` : ''}.` : ''}</p>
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
          <Head name="Flag" tone={f.goods.length >= FLAG_CAP ? 'stuck' : 'good'}>{net.roadsAt(f.id).length === 1 ? 'One path ends here' : `${many(net.roadsAt(f.id).length, 'path')} meet here`}</Head>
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
  // What the card above is about is not said again below it.
  const told = props.advised ? adviceFor(s).kept.now : null;
  // Six hungry cottages are one line with a count, not six lines.
  const stuck = [...held.filter(x => !told?.more || x.id !== told.more.id || x.kind !== told.more.type).reduce((m, x) => { const had = m.get(x.text); if (had) had.n++; else m.set(x.text, { ...x, n: 1 }); return m; }, new Map<string, Bottleneck & { n: number }>()).values()];
  const story = s.setup.mode === 'story';
  return (
    <>
      {/* The rest is folded: a player told twelve things at once does none of them. */}
      {stuck.length === 0 ? <ul className="bb-lines bb-rest" data-testid="stuck"><li>{told ? 'Nothing else is held up.' : 'Nothing that stands is held up.'}</li></ul> : (
        <details className="bb-rest">
          <summary>{told ? 'The rest that is held up' : 'What is held up'} <b>{many(stuck.reduce((n, x) => n + x.n, 0), 'thing')}</b></summary>
          <ul className="bb-lines" data-testid="stuck">
            {stuck.slice(0, 8).map(x => <li key={`${x.kind}${x.id}`}><button type="button" onClick={() => choose({ type: x.kind, id: x.id }, true)}>{x.n > 1 ? x.text.replace(':', ` (${x.n}):`) : x.text}</button></li>)}
            {stuck.length > 8 && <li className="bb-soft">And {stuck.length - 8} more.</li>}
          </ul>
        </details>
      )}
      <Standing state={s} choose={choose} />
      {story && (!s.setup.growth || (s.saga && !s.saga.done)) && (
        <>
          <h3 className="bb-rule">Aims</h3>
          <AimsList state={s} />
        </>
      )}
      {s.setup.growth && (
        <>
          <h3 className="bb-rule" data-testid="tier">{s.tier === TIERS.length - 1 ? 'An honour' : `${an(tierName(s.tier).toLowerCase()).replace(/^a/, 'A')}, and to be ${an(tierName(s.tier + 1).toLowerCase())}`}</h3>
          {s.tier === TIERS.length - 1 ? <p>There is no greater dale in Cumberland. {s.ponies ? `${many(s.ponies, 'pony', 'ponies')} on its tracks.` : ''}</p> : (
            <ul className="bb-lines">
              {needsFor(s, s.tier + 1).map(n => <li key={n.text} className="bb-aim"><span>{n.text}</span><b data-tone={n.now >= n.need ? 'good' : undefined}>{n.now >= n.need ? 'Done' : n.need === 1 ? 'Not yet' : `${n.now} of ${n.need}`}</b></li>)}
            </ul>
          )}
        </>
      )}
      <h3 className="bb-rule">In store</h3>
      <StockBar state={s} />
      <h3 className="bb-rule">News</h3>
      <ul className="bb-lines">
        {latest(s.news).map((n, i) => <li key={`${n.tick}/${i}/${n.text}`} data-tone={n.tone}>{n.text}{n.times > 1 ? ` (${n.times} times)` : ''} <span className="bb-soft">{when(n.tick)}</span></li>)}
      </ul>
      <OldWords />
    </>
  );
}

/** The rail's groups: what each trade is for. A picture stands for each. */
export const GROUPS: readonly { id: string; name: string; art: Kind; kinds: readonly Kind[] }[] = [
  { id: 'food', name: 'Food', art: 'farm', kinds: ['farm', 'mill', 'bakehouse', 'fishery', 'meadow', 'vaccary', 'malthouse', 'brewhouse'] },
  { id: 'timber', name: 'Timber', art: 'sawpit', kinds: ['woodcutter', 'sawpit', 'coppice'] },
  { id: 'stone', name: 'Stone', art: 'quarry', kinds: ['quarry', 'slate'] },
  { id: 'fuel', name: 'Fuel', art: 'peat', kinds: ['peat', 'charcoal'] },
  { id: 'homes', name: 'Homes', art: 'cottage', kinds: ['cottage', 'chapel'] },
  { id: 'stores', name: 'Stores', art: 'store', kinds: ['store', 'stable', 'bridge', 'market', 'quay'] },
  { id: 'cloth', name: 'Cloth', art: 'weaver', kinds: ['sheepfold', 'weaver', 'fulling', 'tannery'] },
  { id: 'iron', name: 'Iron', art: 'smithy', kinds: ['ironpit', 'bloomery', 'smithy'] },
  { id: 'defence', name: 'Defence', art: 'pele', kinds: ['pele', 'watch', 'butts'] },
];
/** The groups with something in them this dale may build today. */
export const groupsOpen = (s: GameState) => GROUPS.filter(x => (x.id !== 'defence' || s.setup.conflict) && x.kinds.some(k => closed(s, k) === null));

export function BuildList({ state: s, group, pick }: { state: GameState; group: string; pick: (k: Kind) => void }) {
  const have = useMemo(() => Object.fromEntries(GOODS.map(g => [g, inStore(s, g)])) as Record<Good, number>, [s]);
  const kinds = GROUPS.find(x => x.id === group)?.kinds ?? [];
  const open = kinds.filter(k => closed(s, k) === null);
  const later = s.setup.growth ? kinds.filter(k => RULES[k].tier === s.tier + 1) : [];
  return (
    <>
      <ul>
        {open.map(k => {
          const r = RULES[k];
          const gear = toolsFor(s, k);
          return (
            <li key={k}>
              <button type="button" className="bb-item" data-build={k} onClick={() => pick(k)}>
                <span className="bb-thumb"><BuildingIcon kind={k} width={62} /></span>
                <span className="bb-what"><b>{r.name}</b><span>{r.does}{r.staff ? `. ${many(r.staff, 'hand').replace(' ', '\u00a0')}` : ''}</span></span>
                <span className="bb-cost">
                  {gear > 0 && <i data-short={gear > s.silver ? '' : undefined}>{money(gear)}</i>}
                  {GOODS.filter(g => r.cost[g]).map(g => <i key={g} data-short={have[g] < (r.cost[g] ?? 0) ? '' : undefined}><GoodIcon good={g} size={18} />{someOf(r.cost[g]!, g)}{have[g] < (r.cost[g] ?? 0) ? `, have ${have[g]}` : ''}</i>)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {later.length > 0 && <p className="bb-soft">Once the dale is {an(tierName(s.tier + 1).toLowerCase())}: {later.map(k => RULES[k].name.toLowerCase()).join(', ')}.</p>}
    </>
  );
}

/** Everything in store. */
export function StockBar({ state: s }: { state: GameState }) {
  return (
    <ul className="bb-stock" aria-label="In store">
      {goodsSeen(s).map(g => <li key={g}><GoodIcon good={g} size={22} /><small>{GOOD_NAME[g]}</small><b data-tone={inStore(s, g) ? undefined : 'none'}>{inStore(s, g)}</b></li>)}
    </ul>
  );
}

