/** The Guard panel: where men are called up, and what that costs is shown before it is ordered. And what a pele, a beacon or the butts does for you. */
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../lib/Kit';
import { BuildingIcon, GoodIcon } from './icons';
import { SideMark, bandNode, upper, warKey } from './warwords';
import { ArmIcon, Bar, MenPicker, within, days, goodsWords, lootWords, many, menWords, said, warFrom } from './menpicker';
import { landOf } from '../sim/growth';
import { manorsOf } from '../sim/land';
import { distance } from '../sim/lattice';
import { money } from '../sim/money';
import { refusal } from '../sim/orders';
import { GOOD_NAME, RULES, yearOf } from '../sim/rules';
import { ARMS_KINDS, INDENTURE, keepMost, canCall, count, grown, isTower, levyForecast, menOut, mostMen, noMen, roomIn, sight } from '../sim/war';
import { PRACTICE_UP, SERVICE, WAR_TIER, reachOf } from '../sim/warrules';
import type { GameAction, GameState, Men, Posture } from '../sim/types';
import { Command, Reports, standing, type Look, type Order } from './War';

const POSTURES: { id: Posture; label: string; says: string }[] = [
  { id: 'hide', label: 'Shut up', says: 'When raiders are near, the beasts are driven into the yard, whatever can be carried goes into the tower, and everybody there is room for follows. The rest take to the woods. In good time, there is little left to take, but nobody works until they turn for home, and what stands out of the tower\'s reach may be burnt. Best where there are few arms.' },
  { id: 'stand', label: 'Stand', says: 'Men are called up, if enough can be found and armed to beat them, and stand where the raiders are heading. If not, the gates are shut when they are near, where there is a tower, with only the people inside. Best where there are arms and bows enough. Men you have called already stay where you put them.' },
  { id: 'none', label: 'Do nothing', says: 'Work goes on. They go from door to door and take what they like, and nobody will come to settle here for a year and a half after. Men you have called already still stand where you put them.' },
];

/** How many manors that are not yours a watch looks into. */
function seenFrom(s: GameState): string[] {
  const see = sight(s);
  if (!see || !s.realm) return [];
  const l = manorsOf(s);
  return l.manors.filter(m => s.realm!.owner[m.id] !== 0 && m.nodes.filter(n => see[n]).length * 2 > m.nodes.length).map(m => m.name);
}

export function GuardPanel({ state: s, act, look, levy, setLevy, post, teach }: Order & Look & { levy: boolean; setLevy: (on: boolean) => void; /** Take up choosing a place for the men to stand. */ post: () => void; /** Begin the guided levy again. Absent while there is trouble. */ teach?: () => void }) {
  const g = s.guard!;
  if (levy) return <LevyForm state={s} act={act} back={() => setLevy(false)} />;
  const n = count(g.men);
  const abroad = s.war!.bands.filter(b => b.side === 0);
  const under = n + abroad.reduce((t, b) => t + count(b.men), 0);
  const towers = s.buildings.filter(isTower);
  const room = towers.reduce((t, b) => t + roomIn(b), 0);
  const mouths = grown(s);
  const beacons = s.buildings.filter(b => b.up && b.kind === 'watch');
  const butts = s.buildings.filter(b => b.up && b.kind === 'butts').length;
  const sees = beacons.length ? seenFrom(s) : [];
  return (
    <>
      <h2 id="guard-title">The guard</h2>
      {under ? (
        <>
          <ul className="bb-ranks" aria-label="Men under arms">
            {ARMS_KINDS.map(a => <li key={a} data-none={g.men[a] ? undefined : ''}><ArmIcon arm={a} size={30} /><b>{g.men[a]}</b><span>{upper(menWords({ ...noMen(), [a]: g.men[a] || 2 }).replace(/^\d+ /, ''))}</span></li>)}
          </ul>
          <p>{n ? g.shut ? 'They are shut up in the tower.' : g.ready > s.tick && g.post < 0 ? 'They are coming in to arms.' : standing(s) : 'All of them are abroad.'} They have served {many(days(g.served), 'day')} this year{g.served > SERVICE ? ', which is past what is owed, and hearts are falling' : `. After ${many(days(SERVICE), 'day')} hearts begin to fall`}.</p>
          <div className="bb-acts">
            {n > 0 && <Command state={s} act={act} order={{ type: 'STAND_DOWN' }} testid="stand-down">Send them home to their work</Command>}
            <Button onClick={() => setLevy(true)} data-testid="levy-open">Call up more</Button>
            {n > 0 && <Button disabled={refusal(s, { type: 'POST', node: s.buildings[0].node }) !== null} disabledReason={refusal(s, { type: 'POST', node: s.buildings[0].node }) ?? ''} onClick={post} data-testid="post">Choose where they stand</Button>}
            {g.post >= 0 && <Command state={s} act={act} order={{ type: 'POST', node: -1 }}>Bring them back to the hall</Command>}
          </div>
        </>
      ) : (
        <>
          <p>Nobody is under arms.{s.tier < WAR_TIER ? ' A hamlet is not worth robbing, and nobody answers a call here until it is a township.' : s.tick < warFrom(s) ? ` No band sets out before Lady Day ${yearOf(warFrom(s))}.` : ''}</p>
          <div className="bb-acts"><Button tone="primary" onClick={() => setLevy(true)} data-testid="levy-open">Call men up</Button></div>
        </>
      )}
      {abroad.length > 0 && (
        <>
          <h3>Abroad</h3>
          <Abroad state={s} act={act} look={look} />
        </>
      )}
      {(g.kept || (s.saga ? s.saga.chapter >= INDENTURES_FROM : false)) && <Indentures state={s} act={act} />}
      <h3>The tower</h3>
      {towers.length === 0 ? <p>There is nowhere to shut people up. A pele tower would do it, or a hall of stone and slate.</p> : (
        <>
          <p>Room for {room} of the {mouths} grown people in the dale{room < mouths ? `, so ${mouths - room} would have to take to the woods` : ''}.</p>
          <ul className="bb-towers">{towers.map(b => <li key={b.id}><button type="button" onClick={() => look(b.node)}><span className="bb-thumb"><BuildingIcon kind={b.kind} width={46} /></span><span>{b.kind === 'hall' ? 'The hall' : RULES[b.kind].name}</span><b>holds {roomIn(b)}</b></button></li>)}</ul>
        </>
      )}
      {(g.shut || towers.length > 0) && <div className="bb-acts">
        {g.shut
          ? <Command state={s} act={act} tone="primary" order={{ type: 'SHUT', shut: false }} testid="come-out">Come out, and back to work</Command>
          : <Command state={s} act={act} order={{ type: 'SHUT', shut: true }} testid="shut">Shut everybody up in it</Command>}
      </div>}
      <h3>When raiders are seen, and you say nothing</h3>
      <div className="bb-row" role="group" aria-label="When raiders are seen" data-testid="postures">
        {POSTURES.map(p => <Button key={p.id} size="small" aria-pressed={g.posture === p.id} disabled={g.posture !== p.id && refusal(s, { type: 'POSTURE', posture: p.id }) !== null} onClick={() => g.posture !== p.id && act({ type: 'POSTURE', posture: p.id })} data-testid={`posture-${p.id}`}>{p.label}</Button>)}
      </div>
      <p className="bb-soft">{POSTURES.find(p => p.id === g.posture)!.says}{towers.length > 0 && ' Gates you shut yourself open again a little after there is nobody left to keep out.'}</p>
      <h3>Watch</h3>
      <p>{beacons.length === 0 ? `No beacon. Raiders are seen only when they are on your land${towers.length ? ' or under your tower' : ''}.` : !beacons.some(b => b.staff > 0) && !g.shut ? `Nobody is on watch at your ${beacons.length === 1 ? 'beacon' : 'beacons'}, so raiders are seen only when they are on your land.` : `${beacons.length === 1 ? 'Your beacon looks' : `Your ${beacons.length} beacons look`} out over ${sees.length ? said(sees.length > 5 ? [...sees.slice(0, 5), `${sees.length - 5} more manors`] : sees) : 'your own land and little more'}. Raiders who see it burning over a house that could beat them often go home.`}</p>
      <h3>Archery</h3>
      <Bar share={g.practice / 100} label={`Practice ${g.practice} of 100`} />
      <p>Practice {g.practice} of 100. {butts ? `It grows by ${PRACTICE_UP * 4} a year at the butts, and cannot be hurried.` : g.practice ? 'With no butts to shoot at it fades.' : 'Nobody here shoots. Archery butts would begin it, and it takes years.'}</p>
      {teach && <div className="bb-acts"><Button tone="quiet" onClick={teach} data-testid="levy-tour">Show me how a levy works</Button></div>}
      {(g.dead > 0 || g.burnt > 0) && <><h3>Lost to war</h3><p>{said([...(g.dead ? [many(g.dead, 'hand')] : []), ...(g.burnt ? [many(g.burnt, 'building')] : [])])}.</p></>}
      {s.war!.reports.length > 0 && <><h3>Lately</h3><Reports list={s.war!.reports.slice(-6).reverse()} look={look} /></>}
    </>
  );
}

/** The chapter that opens them. */
const INDENTURES_FROM = 7;
/** Men kept by contract. The number is made up first and then sealed, for each costs silver at once. */
function Indentures({ state: s, act }: Order) {
  const k = s.guard!.kept;
  const now = k?.men ?? 0;
  const [want, setWant] = useState(now);
  useEffect(() => setWant(now), [now]);
  const most = Math.max(now, keepMost(s));
  const no = want === now ? null : refusal(s, { type: 'RETAIN', men: want });
  return (
    <section data-testid="indentures">
      <h3>Men by indenture</h3>
      <p>{now ? `${many(now, 'billman', 'billmen')} kept, for ${money(now * INDENTURE)} at each Michaelmas.${k!.ready > s.tick ? ' They are not ready to stand yet.' : ''}` : 'You keep nobody.'} <span className="bb-soft">They bring their own bills, take no hand from the dale and do not go home when the levy does. They guard your land and never ride out.</span></p>
      <div className="bb-keep">
        <span className="bb-step" role="group" aria-label="Men to keep">
          <Button size="small" aria-label="Fewer" disabled={want <= 0} onClick={() => setWant(want - 1)}>−</Button>
          <b aria-live="polite">{want}</b>
          <Button size="small" aria-label="More" disabled={want >= most} onClick={() => setWant(want + 1)}>+</Button>
        </span>
        {want !== now && <Button tone="primary" disabled={no !== null} disabledReason={no ?? ''} onClick={() => act({ type: 'RETAIN', men: want })} data-testid="retain">{want > now ? `Seal ${many(want - now, 'indenture')}, ${money((want - now) * INDENTURE)} now` : want ? `Let ${now - want} go` : 'Let them all go'}</Button>}
      </div>
      {want >= most && <p className="bb-soft">{refusal(s, { type: 'RETAIN', men: most + 1 })}</p>}
    </section>
  );
}

/** Your own bands, wherever they are: what they are about, and the way to stop them. */
export function Abroad({ state: s, act, look, house }: Order & Look & { house?: number }) {
  const list = s.war!.bands.filter(b => b.side === 0 && (house === undefined || b.against === house));
  return (
    <ul className="bb-bands" data-testid="abroad">
      {list.map(b => {
        const loot = lootWords(b);
        return (
          <li key={b.id}>
            <p><SideMark side={0} size={16} /> <b>{upper(menWords(b.men))}</b>{count(b.men) < b.began ? `, of ${b.began}` : ''}. {b.stage === 'gather' ? 'Gathering.' : b.stage === 'home' ? `Coming home${loot ? ` with ${loot}` : ''}.` : b.stage === 'work' ? 'At their work there.' : b.stage === 'sit' ? 'Sitting round the tower.' : b.stage === 'fight' ? 'Fighting.' : 'On their way.'}</p>
            <Bar share={b.morale / 100} tone={b.morale > 50 ? 'good' : b.morale > 25 ? 'warn' : 'bad'} label={`Heart ${b.morale} of 100`} />
            <div className="bb-row">
              {b.stage !== 'home' && <Command small state={s} act={act} order={{ type: 'RECALL', band: b.id }} testid="recall">Call them home</Command>}
              <Button size="small" onClick={() => look(bandNode(b), b.id)}>Look</Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Calling men up. What it takes from the dale is told before the order can be given, and stays in view while it is made up. */
function LevyForm({ state: s, act, back }: Order & { back: () => void }) {
  const k = warKey(s);
  const [most, all] = useMemo(() => [mostMen(s), canCall(s)], [k]); // eslint-disable-line react-hooks/exhaustive-deps
  const [want, setWant] = useState<Men>(noMen);
  // Manors left out of it. With none, they come from all.
  const [spared, setSpared] = useState<number[]>([]);
  const men = within(want, most);
  const l = s.realm ? manorsOf(s) : null;
  const homes = (s.holds ?? []).filter(id => s.buildings.some(b => b.kind === 'cottage' && b.homes > 0 && l?.of[b.node] === id));
  const manors = spared.length ? homes.filter(id => !spared.includes(id)) : null;
  const n = count(men);
  const f = useMemo(() => (n ? levyForecast(s, men, manors) : null), [Math.floor(s.tick / 50), s.orders, men.bill, men.bow, men.horse, spared.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const order: GameAction = { type: 'LEVY', men, manors };
  const no = n ? refusal(s, order) : null;
  const left = f ? f.leaves.filter(x => x.hands > 0) : [];
  return (
    <>
      <div className="bb-turnback"><h2 id="guard-title">Call men up</h2><Button tone="quiet" size="small" onClick={back}>Back to the guard</Button></div>
      <p className="bb-soft">Each is a pair of hands out of a cottage. His work stands open until he is home. {all ? `${many(all, 'more man', 'more men')} at most would come.` : 'Nobody more would come.'}</p>
      {/* What is asked for and what it costs, for the guided levy to say as it changes: the bills, bows and horse, the idle, those who leave work, and the harvest. */}
      <div data-testid="levy-men" data-asked={`${men.bill} ${men.bow} ${men.horse} ${f?.free ?? 0} ${left.reduce((t, x) => t + x.hands, 0)} ${f?.harvest ?? 0}`}>
        <MenPicker men={men} most={most} all={all} set={setWant} what="could be called" why={a => refusal(s, { type: 'LEVY', men: { ...noMen(), [a]: 1 }, manors: null })} />
      </div>
      <h3>What it takes</h3>
      <div className="bb-cost-of-it" data-testid="forecast">
        {!f ? <p className="bb-soft">{n ? 'Nobody can be called up as things stand.' : 'Choose how many of each, and the cost is told here before you give the order.'}</p> : (
          <dl>
            <div data-tone={f.harvest > 0 ? 'bad' : undefined} data-big=""><dt>The harvest</dt><dd><b>{f.harvest > 0 ? `${many(f.harvest, 'load')} fewer` : 'No fewer loads'}</b>{f.harvest > 0 ? ', if they are kept until then' : ' that anybody can foresee'}</dd></div>
            <div data-wide="">
              <dt>From their work</dt>
              <dd>
                {f.free > 0 && <p>{many(f.free, 'hand')} standing idle now{left.length ? ', and then' : ''}</p>}
                {left.length > 0 && <ul className="bb-leaves">{left.map(x => <li key={x.kind}>{x.kind === 'carrier' ? <CarrierIcon /> : <span className="bb-thumb"><BuildingIcon kind={x.kind} width={40} /></span>}<span>{x.hands} from {x.kind === 'carrier' ? 'the paths' : `the ${plural(RULES[x.kind].name.toLowerCase(), s.buildings.filter(b => b.kind === x.kind).length)}`}</span></li>)}</ul>}
              </dd>
            </div>
            {f.season.some(([, x]) => x > 0) && <div data-tone="bad"><dt>In the next season</dt><dd>{goodsWords(f.season.slice(0, 4))} fewer</dd></div>}
            {f.needs.some(x => x.n > 0) && <div><dt>Out of store</dt><dd>{f.needs.filter(x => x.n > 0).map(x => <span key={x.good} className="bb-need" data-short={x.have < x.n ? '' : undefined}><GoodIcon good={x.good} size={20} /> {x.n} {GOOD_NAME[x.good]}, of {x.have}</span>)}</dd></div>}
            {f.ponies > 0 && <div><dt>Ponies</dt><dd>{f.ponies}, of {s.ponies}</dd></div>}
            <div><dt>Silver</dt><dd>{money(f.pay)} a season, out of {money(s.silver)}</dd></div>
          </dl>
        )}
      </div>
      {homes.length > 1 && (
        <>
          <h3>Out of</h3>
          <div className="bb-row" role="group" aria-label="Manors they come out of">
            {homes.map(id => <Button key={id} size="small" aria-pressed={!spared.includes(id)} onClick={() => setSpared(x => (x.includes(id) ? x.filter(y => y !== id) : [...x, id]))}>{l!.manors[id].name}</Button>)}
          </div>
        </>
      )}
      <div className="bb-orderbar">
        <p>{f ? <><b>{upper(menWords(men))}</b>. {f.harvest > 0 ? `The harvest loses ${many(f.harvest, 'load')}.` : left.length ? `${left.reduce((t, x) => t + x.hands, 0)} ${left.reduce((t, x) => t + x.hands, 0) === 1 ? 'leaves his' : 'leave their'} work.` : 'All of them idle now.'}</> : 'Nobody chosen yet.'}</p>
        <Button tone="primary" disabled={!n || no !== null} disabledReason={no ?? ''} onClick={() => { if (act(order) !== false) back(); }} data-testid="levy">{n ? `Call up ${n}` : 'Call them up'}</Button>
      </div>
    </>
  );
}
const plural = (name: string, n: number) => (n < 2 ? name : /y$/.test(name) && !/[aeiou]y$/.test(name) ? `${name.slice(0, -1)}ies` : `${name}s`);
const CarrierIcon = () => <span className="bb-thumb bb-thumb-carrier" aria-hidden="true"><svg viewBox="0 0 40 29" width="40" height="29"><path d="M3 24c9-9 15 2 34-13" fill="none" stroke="var(--paper-rule)" strokeWidth="5" strokeLinecap="round" /><circle cx="19" cy="9" r="3" fill="var(--paper)" /><path d="M14.5 21 16 12.500h6L23.5 21z" fill="var(--paper)" /></svg></span>;

// ---------------------------------------------------------------------------------------------
// What a pele, a beacon or the butts does for you, on its own panel.

export function WarBuilding({ state: s, id }: { state: GameState; id: number }) {
  const b = s.buildings.find(x => x.id === id);
  const g = s.guard;
  if (!b || !g || !b.up) return null;
  if (isTower(b)) {
    const m = landOf(s);
    const near = s.buildings.filter(x => x !== b && distance(m, x.node, b.node) <= reachOf(b)).length;
    return <p>Holds {roomIn(b)} of the {grown(s)} grown people in the dale. With people in it, nothing can be touched within {reachOf(b)} steps: {near ? `${many(near, 'building')} as they stand` : 'no other building as they stand'}.{g.shut ? ' It is shut now.' : ''}</p>;
  }
  if (b.kind === 'watch') { const sees = seenFrom(s); return <p>{b.staff ? sees.length ? `The watch looks out over ${said(sees.length > 5 ? [...sees.slice(0, 5), `${sees.length - 5} more manors`] : sees)}, beside your own land.` : 'The watch sees your own land and little more.' : 'Nobody is on watch, so it sees nothing.'}</p>; }
  if (b.kind === 'butts') return <><Bar share={g.practice / 100} label={`Practice ${g.practice} of 100`} /><p>Practice {g.practice} of 100, and {PRACTICE_UP * 4} more each year. A second pair of butts adds nothing.</p></>;
  const out = b.kind === 'cottage' ? menOut(s, b.id) : 0;
  return out ? <p className="bb-why">{out === 1 ? 'One of its men is' : `${out} of its men are`} at the levy.</p> : null;
}
