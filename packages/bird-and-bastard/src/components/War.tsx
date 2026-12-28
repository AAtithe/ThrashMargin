/**
 * Raids, as they reach the screen: the alarm, the fight and the siege while they last, the reckoning afterwards, and the
 * Guard panel where men are called up and what that costs is shown before it is ordered. Nothing here is drawn in a dale
 * without conflict. Another house's band is only ever known from `alarms`, which is what a watch has seen of it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, LiveRegion } from '../lib/Kit';
import { BuildingIcon, GoodIcon } from './icons';
import { fires } from '../game/host';
import { ArmIcon, Bar, MenPicker, SideMark, anyMen, bandNode, days, goodsWords, lootWords, many, menWords, said, soon, upper, warKey, within } from './warwords';
import { landOf } from '../sim/growth';
import { manorsOf } from '../sim/land';
import { distance } from '../sim/lattice';
import { within as inside } from '../sim/logistics';
import { money } from '../sim/money';
import { refusal } from '../sim/orders';
import { GOOD_NAME, MEAL_EVERY, RULES, SEASON, seasonOf, yearOf } from '../sim/rules';
import { when } from './Panels';
import { dales } from '../sim/realm';
import { ARMS_KINDS, INDENTURE, keepMost, alarms, bandName, canCall, count, grown, isTower, larderOf, levyForecast, menOut, mostMen, noMen, roomIn, sight, strengthOf } from '../sim/war';
import type { Alarm } from '../sim/war';
import { HEART_LOST } from '../sim/warfare';
import { fieldOf } from '../sim/warroad';
import { PRACTICE_UP, SERVICE, SIEGE_MOST, WAR_FROM, WAR_TIER, reachOf } from '../sim/warrules';
import type { Band, Fight, GameAction, GameState, Men, Posture, Siege } from '../sim/types';

interface Order { state: GameState; act: (a: GameAction) => boolean | void }
interface Look { look: (node: number, band?: number) => void }

/** An order as a button, with the rules' own sentence beneath it when it cannot be given. */
export function Command({ state: s, act, order, children, tone, small, testid, after }: Order & { order: GameAction; children: React.ReactNode; tone?: 'primary' | 'danger' | 'quiet'; small?: boolean; testid?: string; after?: () => void }) {
  const no = refusal(s, order);
  return <Button tone={tone} size={small ? 'small' : undefined} disabled={no !== null} disabledReason={no ?? ''} data-testid={testid} onClick={() => { if (act(order) !== false) after?.(); }}>{children}</Button>;
}

/** What is known of trouble now, looked over as often as the rules look and no oftener. */
export function useAlarms(s: GameState): Alarm[] {
  return useMemo(() => (s.war ? alarms(s) : []), [warKey(s)]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---------------------------------------------------------------------------------------------
// The strip under the bar: whatever is coming, fighting, sitting or going home with the stock, one line to a band.

const TOLD = 'bird_alarm_told';
const told = () => { try { return localStorage.getItem(TOLD) !== null; } catch { return true; } };

interface Side0 { name: string; men: number; began: number; heart: number; side: number }
/** One side of a fight: a band by its number, or the men a house has at home. */
function sideIn(s: GameState, side: number, band: number, fell: number): Side0 {
  const b = band ? s.war!.bands.find(x => x.id === band) : undefined;
  if (b) return { name: side === 0 ? 'Your men' : bandName(s, b), men: count(b.men), began: Math.max(b.began, count(b.men) + fell), heart: b.morale, side };
  const g = side === 0 ? s.guard : s.realm?.houses[side - 1]?.dale.guard;
  const men = g ? count(g.men) : 0;
  // Men at home have no band to keep their heart in: it is reckoned as the fight reckons it.
  return { name: side === 0 ? 'Your men' : 'Their men at home', men, began: men + fell, heart: Math.max(0, 100 - Math.floor((fell * HEART_LOST) / Math.max(1, men + fell))), side };
}
/** What stands at a node, or whose land it is. */
export function placeAt(s: GameState, node: number): string {
  const own = s.buildings.find(b => b.node === node);
  if (own) return own.kind === 'hall' ? 'your hall' : `your ${RULES[own.kind].name.toLowerCase()}`;
  for (const h of s.realm?.houses ?? []) { const b = h.dale.buildings.find(x => x.node === node); if (b) return b.kind === 'hall' ? `${h.dale.name} Hall` : `the ${RULES[b.kind].name.toLowerCase()} at ${h.dale.name}`; }
  const m = s.realm ? manorsOf(s).of[node] : -1;
  // Shallow water, as the ways of the valley have it (warroad.ts).
  if (m >= 0 && fieldOf(s).walk[node] === 3) return `the ford at ${manorsOf(s).manors[m].name}`;
  return m >= 0 ? `open ground in ${manorsOf(s).manors[m].name}` : 'open ground';
}
/** The same, as where something happens. */
export const onPlace = (s: GameState, node: number) => { const p = placeAt(s, node); return `${p.startsWith('open ground') ? 'on' : 'at'} ${p}`; };

function FightBars({ s, f }: { s: GameState; f: Fight }) {
  const sides = [sideIn(s, f.sideA, f.a, f.fellA), sideIn(s, f.sideB, f.b, f.fellB)].sort((p, q) => Number(q.side === 0) - Number(p.side === 0));
  return (
    <div className="bb-fight" data-testid="fight">
      {sides.map(x => (
        <div key={x.side}>
          <p><SideMark side={x.side} size={14} /> <b>{x.men}</b> of {x.began} {x.side === 0 ? 'of yours' : 'of theirs'}</p>
          <Bar share={x.began ? x.men / x.began : 0} label={`${x.name}: ${x.men} of ${x.began} standing`} />
          <small>Heart</small><Bar share={x.heart / 100} tone={x.heart > 50 ? 'good' : x.heart > 25 ? 'warn' : 'bad'} label={`Heart ${x.heart} of 100`} />
        </div>
      ))}
    </div>
  );
}
/** What walls and ground are worth to a side where it stands, over bare level ground: the rules' own reckoning, in the hundred. */
const groundWorth = (s: GameState, side: number, node: number) => strengthOf(s, side, { bill: 100, bow: 0, horse: 0 }, node) / 10 - 100;
function groundWords(s: GameState, f: Fight): string {
  const part = (side: number): string => {
    const by = Math.round(groundWorth(s, side, f.node));
    if (!by) return '';
    const who = side === 0 ? 'you' : 'them';
    if (by < 0) return `The water costs ${who} ${-by} in 100.`;
    const m = landOf(s);
    const d = dales(s)[side];
    const wall = d?.buildings.filter(b => b.up && (b.kind === 'pele' || b.kind === 'hall') && distance(m, b.node, f.node) <= 3).sort((p, q) => Number(q.kind === 'pele') - Number(p.kind === 'pele'))[0];
    return `${wall ? `The ${wall.kind === 'pele' ? 'tower' : 'hall'} and the ground are` : 'The ground is'} worth ${by} in 100 to ${who}.`;
  };
  return [part(f.sideA), part(f.sideB)].filter(Boolean).join(' ');
}

const DOING: Record<Band['aim'], string> = { lift: 'clearing it out', burn: 'with torches', siege: 'sitting down round it', chase: 'hunting', relieve: 'fighting' };

/** What will happen if nothing is ordered, as warmind.ts has it. */
function unsaid(s: GameState): string {
  const tower = s.buildings.some(isTower);
  const p = s.guard!.posture;
  if (p === 'stand') return `men are called up to meet them, if enough can be found and armed. If not, ${tower ? 'the gates are shut when they are near' : 'they go from door to door'}`;
  return p === 'hide' && tower ? 'the beasts and goods are brought in, and as many as there is room for go into the tower when they are near' : 'they go from door to door and take what they like';
}
/** Where the men at home are, in a sentence. */
function standing(s: GameState): string {
  const g = s.guard!;
  const n = count(g.men);
  if (!n || g.shut) return '';
  const who = n === 1 ? 'Your one man' : `Your ${n}`;
  const at = g.post < 0 ? 'at the hall' : onPlace(s, g.post);
  return g.ready > s.tick ? `${who} ${n === 1 ? 'is' : 'are'} on the way to stand ${at}.` : `${who} ${n === 1 ? 'stands' : 'stand'} ${at}.`;
}

function AlarmRow({ s, a, long, act, look, call }: Order & Look & { s: GameState; a: Alarm; long: number; call: () => void }) {
  const b = a.band;
  const fight = s.war!.fights.find(f => f.a === b.id || f.b === b.id);
  const home = s.guard!.men;
  const none = !anyMen(home);
  const loot = lootWords(b);
  const going = b.stage === 'home';
  const there = b.stage === 'work' || b.stage === 'sit';
  const mine = b.against === 0;
  // Men of yours who have gone out after these already.
  const out = s.war!.bands.find(x => x.side === 0 && x.aim === 'chase' && x.target === b.id && x.stage !== 'home');
  // Hand to hand with your men at home, nothing can be ordered but to watch: one sentence says so, not one to a button.
  const locked = !!fight && !fight.b && fight.sideB === 0;
  return (
    <li className="bb-alarm" data-testid="alarm" data-stage={fight ? 'fight' : b.stage} data-lone={going && none ? '' : undefined}>
      <div className="bb-alarm-says">
        <p className="bb-alarm-who"><SideMark side={b.side} size={22} /> <b>{a.who}</b><span>, about {a.about}</span></p>
        <p>{fight ? `Fighting now ${onPlace(s, fight.node)}.${locked ? ' Nothing can be ordered till it is over.' : ''} ${groundWords(s, fight)}` : going ? `Going home${loot ? ` with ${loot}` : ' with nothing'}.` : there ? `At ${a.toward} now, ${b.aim === 'burn' && !fires(b, s.buildings.find(x => x.id === b.target)) ? DOING.lift : DOING[b.aim]}.${loot ? ` They have ${loot} already.` : ''}` : a.ticks >= 0 ? <>Making for {a.toward}. <b>{upper(soon(a.ticks))}.</b>{loot && ` They have ${loot} already.`}</> : 'Going by.'}{mine && !fight && !going && !none ? ` ${standing(s)}` : ''}{out && !fight ? ` ${count(out.men)} of yours ${count(out.men) === 1 ? 'is' : 'are'} out after them.` : ''}</p>
        {!fight && !going && !there && a.ticks >= 0 && <Bar share={a.ticks / Math.max(1, long)} tone="bad" label={`They will be here in ${soon(a.ticks)}`} />}
        {fight && <FightBars s={s} f={fight} />}
        {mine && b.stage === 'out' && !fight && none && !out && !s.guard!.shut && <p className="bb-alarm-else">Say nothing, and {unsaid(s)}.</p>}
      </div>
      <div className="bb-alarm-acts">
        {mine && !going && !locked && (s.guard!.shut
          ? <Command state={s} act={act} order={{ type: 'SHUT', shut: false }} testid="alarm-out">Come out of the tower</Command>
          : <Command state={s} act={act} order={{ type: 'SHUT', shut: true }} testid="alarm-shut">Shut up in the tower</Command>)}
        {mine && !going && !locked && !s.guard!.shut && (none
          ? <Button onClick={call} data-testid="alarm-call">Call men up</Button>
          : s.guard!.post >= 0 && <Command state={s} act={act} order={{ type: 'POST', node: -1 }} testid="alarm-stand">Stand at the hall</Command>)}
        {mine && !none && !locked && !out && !s.guard!.shut && <Command state={s} act={act} order={{ type: 'CHASE', band: b.id, men: home }} testid="alarm-chase">{going ? 'Go after them' : 'Go out to them'}, {count(home)}</Command>}
        {out && !fight && <Command state={s} act={act} order={{ type: 'RECALL', band: out.id }} testid="recall">Call yours back</Command>}
        <Button onClick={() => (fight ? look(fight.node) : look(bandNode(b), b.id))} data-testid="alarm-look">Look</Button>
      </div>
    </li>
  );
}

function SiegeRow({ s, x, at, act, look, call }: Order & Look & { s: GameState; x: Siege; at: number; call: () => void }) {
  const mine = x.against === 0;
  const d = mine ? s : s.realm?.houses[x.against - 1]?.dale;
  const b = d?.buildings.find(y => y.id === x.building);
  const band = s.war!.bands.find(y => y.id === x.band);
  if (!b) return null;
  const left = mine ? siegeDays(s, x) : -1;
  const till = mine ? harvestDays(s, x) : 0;
  const relief = mine ? s.war!.bands.find(y => y.side === 0 && y.aim === 'relieve' && y.stage !== 'home') : undefined;
  return (
    <li className="bb-alarm" data-testid="siege" data-stage="sit">
      <div className="bb-alarm-says">
        <p className="bb-alarm-who"><SideMark side={x.side} size={22} /> <b>{mine ? `${band ? `${bandName(s, band)}, ${count(band.men)} of them,` : 'They'} are round ${placeAt(s, b.node)}` : `Your ${band ? count(band.men) : 'men'} are round ${placeAt(s, b.node)}`}</b></p>
        <p>{mine ? `${many(x.mouths, 'mouth')} within, and food for about ${many(left, 'day')}. ${till <= left ? `That is enough: they go home in ${many(till, 'day')} at the latest.` : till - left < 20 ? 'It will be a near thing: they go home at harvest, if not before.' : 'It will not last them out. Break the siege, or the tower must yield.'}${relief ? ` ${count(relief.men)} of yours ${relief.stage === 'fight' ? 'are at grips with them' : relief.stage === 'gather' ? 'are gathering to break it' : 'are marching to break it'}.` : ''}` : `${many(x.mouths, 'mouth')} within. It holds as long as its food does.`}</p>
      </div>
      <div className="bb-alarm-acts">
        {mine && s.guard!.shut && <Command state={s} act={act} order={{ type: 'SHUT', shut: false }} testid="siege-out">Everybody else out to work</Command>}
        {relief && relief.stage !== 'fight' && <Command state={s} act={act} order={{ type: 'RECALL', band: relief.id }} testid="recall">Call them back</Command>}
        {mine && !relief && !s.guard!.shut && !anyMen(s.guard!.men) && <Button onClick={call} data-testid="siege-call">Call men up</Button>}
        {mine && !relief && !s.guard!.shut && anyMen(s.guard!.men) && <Command state={s} act={act} order={{ type: 'RELIEVE', siege: at, men: s.guard!.men }} testid="relieve">March out to break it</Command>}
        {!mine && band && <Command state={s} act={act} order={{ type: 'RECALL', band: band.id }} testid="recall">Call them home</Command>}
        <Button onClick={() => look(b.node)}>Look</Button>
      </div>
    </li>
  );
}
/** How long what is left will feed those within: each household eats a load when its own time comes round, and a tower with nothing left yields. */
function siegeDays(s: GameState, x: Siege): number {
  const tower = s.buildings.find(b => b.id === x.building);
  if (!tower) return 0;
  const meals = inside(s, landOf(s), tower).flatMap(b => Array.from({ length: b.homes }, () => ({ at: Math.max(s.tick, b.eat), every: MEAL_EVERY * (b.tenure === 'husbandman' ? 2 : 1) })));
  if (!meals.length) return 0;
  let at = s.tick;
  for (let left = x.food; left > 0; left--) {
    const next = meals.reduce((p, q) => (q.at < p.at ? q : p));
    at = next.at;
    next.at += next.every;
  }
  // Never more than was told when they sat down, which goes by the rate they eat at.
  return Math.min(days(at - s.tick), larderOf(s, x).days);
}
/** Days until they would go home of themselves: at harvest, or when they have sat long enough (warfare.ts, sieges). */
function harvestDays(s: GameState, x: Siege): number {
  let t = s.tick;
  while (t - x.since <= SIEGE_MOST && !(seasonOf(t) === 2 && t - x.since > SEASON)) t += 20;
  return days(t - s.tick);
}

export function WarStrip({ state: s, act, look, call, slow, hold }: Order & Look & { /** Open the levy. */ call: () => void; /** Bring the clock down to Normal if it runs faster, and say whether it did. */ slow: () => boolean; /** Stop the clock while the first alarm is explained. */ hold: (on: boolean) => void }) {
  const list = useAlarms(s);
  const war = s.war!;
  // How long each was away when first seen: what its bar began at.
  const far = useRef(new Map<number, number>());
  const heard = useRef(new Set<number>());
  const [slowed, setSlowed] = useState(false);
  const [first, setFirst] = useState(false);
  const coming = list.filter(a => a.band.against === 0);
  for (const a of list) if (a.ticks > (far.current.get(a.band.id) ?? 0)) far.current.set(a.band.id, a.ticks);
  const fresh = coming.filter(a => !heard.current.has(a.band.id)).map(a => a.band.id).join();
  useEffect(() => {
    if (!fresh) return;
    for (const id of fresh.split(',')) heard.current.add(Number(id));
    setSlowed(slow());
    // Only before a blow is struck: nobody is made to read over a fight that has begun.
    if (!told() && !war.fights.length && coming.some(a => a.band.stage === 'out')) { setFirst(true); hold(true); }
  }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const learnt = () => { if (!first) return; setFirst(false); hold(false); try { localStorage.setItem(TOLD, '1'); } catch { /* it will be told again */ } };
  useEffect(() => { if (first && !coming.length) learnt(); }, [coming.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const doing = (a: GameAction) => { const ok = act(a); if (ok !== false) learnt(); return ok; };

  const sieges = war.sieges.map((x, at) => ({ x, at })).filter(({ x }) => x.side === 0 || x.against === 0);
  const rows = coming.filter(a => !sieges.some(({ x }) => x.band === a.band.id));
  const shown = new Set(rows.map(a => a.band.id));
  // Your own bands in a fight away from home, or at a tower of yours, or with somebody not in sight before.
  const ours = war.fights.filter(f => (f.sideA === 0 || f.sideB === 0) && !shown.has(f.a) && !shown.has(f.b));
  const worst = coming[0];
  const slowedNow = slowed && coming.some(a => a.band.stage === 'out');
  const call1 = worst ? `${worst.who}, about ${worst.about}. ${worst.band.stage === 'home' ? 'They are going home.' : worst.ticks >= 0 ? `Making for ${worst.toward}, ${soon(worst.ticks)}.` : ''}` : '';
  // Said when somebody is first seen, and when they turn to something else; never at each tick of the bar.
  const spoken = useMemo(() => call1, [worst?.band.id, worst?.band.stage]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = <LiveRegion message={spoken} politeness="assertive" />;
  // Gates kept shut with nobody coming cost every hand in the dale, and are said to until they open.
  const idle = s.guard!.shut && !coming.some(a => a.band.stage !== 'home') && !sieges.length;
  if (!rows.length && !ours.length && !sieges.length && !idle) return live;
  return (
    <>
      {live}
      <section className="bb-war bb-oak" data-first={first ? '' : undefined} aria-label="Trouble" data-testid="war-strip">
        {first && (
          <div className="bb-first" data-testid="alarm-first">
            <p>Raiders want stock and stores, not land, and they go home once they are laden. Shut up in a tower in good time and there is little for them to take, but nobody works meanwhile; stand, and you may turn them back or lose men. The clock waits while you read this.</p>
            <Button tone="primary" onClick={learnt} data-testid="alarm-told">I see</Button>
          </div>
        )}
        <ul>
          {rows.slice(0, 2).map(a => <AlarmRow key={a.band.id} s={s} state={s} a={a} long={far.current.get(a.band.id) ?? a.ticks} act={doing} look={look} call={() => { learnt(); call(); }} />)}
          {ours.map(f => (
            <li key={`f${f.a}/${f.b}/${f.node}`} className="bb-alarm" data-stage="fight">
              <div className="bb-alarm-says"><p className="bb-alarm-who"><SideMark side={0} size={22} /> <b>Your men are fighting</b></p><p>{upper(onPlace(s, f.node))}. {f.b ? 'Nobody can be called off till it is settled. ' : ''}{groundWords(s, f)}</p><FightBars s={s} f={f} /></div>
              <div className="bb-alarm-acts">
                <Button onClick={() => look(f.node)}>Look</Button>
              </div>
            </li>
          ))}
          {sieges.filter(({ x }) => !ours.some(f => f.a === x.band || f.b === x.band)).map(({ x, at }) => <SiegeRow key={`s${x.building}`} s={s} state={s} x={x} at={at} act={act} look={look} call={call} />)}
        </ul>
        {idle && (
          <div className="bb-alarm" data-testid="still-shut">
            <div className="bb-alarm-says"><p className="bb-alarm-who"><b>The gates are still shut</b></p><p>Nobody is coming now, and nothing in the dale is being worked. They open by themselves before long.</p></div>
            <div className="bb-alarm-acts"><Command state={s} act={act} tone="primary" order={{ type: 'SHUT', shut: false }} testid="strip-out">Open the gates</Command></div>
          </div>
        )}
        {(rows.length > 2 || slowedNow) && <p className="bb-soft bb-alarm-note">{rows.length > 2 ? `And ${rows.length - 2} more in sight. ` : ''}{slowedNow ? 'The clock has been brought down to Normal.' : ''}</p>}
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Afterwards.

/** What was reported since the last time it was read, once it is over. */
export function Reckoning({ state: s, look, brief = false }: { state: GameState; /** On a small screen only the end of the tale, until the rest is asked for: it would cover the field it speaks of. */ brief?: boolean } & Look) {
  const [whole, setWhole] = useState(false);
  const war = s.war!;
  const newest = war.reports.length ? war.reports[war.reports.length - 1].tick : 0;
  const kept = `bird_quiet_${s.id}`;
  // How things stood when it was last quiet, kept with the device so that a reload in the middle of a raid does not lose count.
  const was = useRef<Quiet | null | undefined>(undefined);
  if (was.current === undefined) was.current = quietly(kept, s.tick);
  // Never opened here before: what has happened since the oldest band now abroad set out is part of this trouble.
  const [read, setRead] = useState(() => was.current?.read ?? (war.bands.length ? Math.min(...war.bands.map(b => b.since)) - 1 : newest));
  const busy = useAlarms(s).some(a => a.band.against === 0) || war.fights.some(f => f.sideA === 0 || f.sideB === 0);
  const list = war.reports.filter(r => r.tick > read);
  // The dead and the burnt as they stood when it was last quiet, to say what this has cost. Opened in the middle of it for
  // the first time, nobody knows how things stood before, and nothing is claimed.
  const g = s.guard!;
  const quiet = !busy && !list.length;
  if (quiet) was.current = { read, dead: g.dead, burnt: g.burnt };
  useEffect(() => { if (quiet) try { localStorage.setItem(kept, JSON.stringify({ read, dead: g.dead, burnt: g.burnt })); } catch { /* it is only not remembered */ } }, [quiet, read, g.dead, g.burnt, kept]); // eslint-disable-line react-hooks/exhaustive-deps
  const dead = g.dead - (was.current?.dead ?? 0);
  const burnt = g.burnt - (was.current?.burnt ?? 0);
  if (busy || !list.length) return null;
  return (
    <section className="bb-reckoning bb-panel" aria-labelledby="reckoning" data-testid="reckoning">
      <div className="bb-reckoning-top"><h2 id="reckoning">What came of it</h2><Button size="small" onClick={() => { setRead(newest); setWhole(false); }} data-testid="reckoning-close">Put it away</Button></div>
      {was.current && <p><b>{dead ? `${many(dead, 'man', 'men')} of yours dead` : 'None of yours dead'}, and {burnt ? `${many(burnt, 'building')} burnt` : 'nothing burnt'}.</b></p>}
      <Reports list={brief && !whole ? list.slice(-2) : list} look={look} />
      {brief && !whole && list.length > 2 && <Button size="small" tone="quiet" onClick={() => setWhole(true)} data-testid="reckoning-all">Tell me all of it</Button>}
    </section>
  );
}
interface Quiet { read: number; dead: number; burnt: number }
function quietly(key: string, now: number): Quiet | null {
  try { const q = JSON.parse(localStorage.getItem(key) ?? 'null') as Quiet | null; return q && Number.isFinite(q.read) && q.read <= now && Number.isFinite(q.dead) && Number.isFinite(q.burnt) ? q : null; } catch { return null; }
}
function Reports({ list, look }: { list: readonly { tick: number; node: number; text: string; tone: string }[] } & Look) {
  return (
    <ul className="bb-lines">
      {list.map((r, i) => <li key={`${r.tick}/${i}`} data-tone={r.tone}>{r.node >= 0 ? <button type="button" onClick={() => look(r.node)}>{r.text}</button> : r.text}{i === list.length - 1 || when(list[i + 1].tick) !== when(r.tick) ? <> <span className="bb-soft">{when(r.tick)}</span></> : null}</li>)}
    </ul>
  );
}

// ---------------------------------------------------------------------------------------------
// The Guard panel.


const POSTURES: { id: Posture; label: string; says: string }[] = [
  { id: 'hide', label: 'Shut up', says: 'When raiders are near, the beasts are driven into the yard, whatever can be carried goes into the tower, and everybody there is room for follows. The rest take to the woods. In good time, there is little left to take, but nobody works until they turn for home, and what stands out of the tower\'s reach may be burnt. Best where there are few arms.' },
  { id: 'stand', label: 'Stand', says: 'Men are called up, if enough can be found and armed to beat them, and stand where the raiders are heading. If not, the gates are shut when they are near, where there is a tower, with only the people inside. Best where there are arms and bows enough. Men you have called already stay where you put them.' },
  { id: 'none', label: 'Do nothing', says: 'Work goes on. They go from door to door and take what they like, and nobody will come to settle here for a year after. Men you have called already still stand where you put them.' },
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
          <p>Nobody is under arms.{s.tier < WAR_TIER ? ' A hamlet is not worth robbing, and nobody answers a call here until it is a township.' : s.tick < WAR_FROM ? ` No band sets out before Lady Day ${yearOf(WAR_FROM)}.` : ''}</p>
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
      <p>{now ? `${many(now, 'billman', 'billmen')} kept, for ${money(now * INDENTURE)} at each Michaelmas.${k!.ready > s.tick ? ' They have been beaten, and will not stand again for a while.' : ''}` : 'You keep nobody.'} <span className="bb-soft">They bring their own bills, take no hand from the dale and do not go home after forty days. They guard your land and never ride out.</span></p>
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
