/**
 * Raids, as they reach the screen: the alarm, the fight and the siege while they last, and the reckoning afterwards.
 * The Guard panel, where men are called up, is in Guard.tsx. Nothing here is drawn in a dale without conflict. Another house's band is only ever known from `alarms`, which is what a watch has seen of it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, LiveRegion } from '../lib/Kit';
import { fires } from '../game/hosted';
import { SideMark, bandNode, upper } from './warwords';
import { Bar, anyMen, days, lootWords, many, soon } from './menpicker';
import { landOf } from '../sim/growth';
import { distance } from '../sim/lattice';
import { within as inside } from '../sim/logistics';
import { refusal } from '../sim/orders';
import { MEAL_EVERY, SEASON, seasonOf } from '../sim/rules';
import { when } from './Panels';
import { dales } from '../sim/realm';
import { bandName, count, isTower, larderOf, strengthOf, type Alarm } from '../sim/war';
import { HEART_LOST } from '../sim/warfare';
import { SIEGE_MOST } from '../sim/warrules';
import { onPlace, placeAt, useAlarms } from './trouble';
import type { Band, Fight, GameAction, GameState, Siege } from '../sim/types';

export interface Order { state: GameState; act: (a: GameAction) => boolean | void }
export interface Look { look: (node: number, band?: number) => void }

/** An order as a button, with the rules' own sentence beneath it when it cannot be given. */
export function Command({ state: s, act, order, children, tone, small, testid, after }: Order & { order: GameAction; children: React.ReactNode; tone?: 'primary' | 'danger' | 'quiet'; small?: boolean; testid?: string; after?: () => void }) {
  const no = refusal(s, order);
  return <Button tone={tone} size={small ? 'small' : undefined} disabled={no !== null} disabledReason={no ?? ''} data-testid={testid} onClick={() => { if (act(order) !== false) after?.(); }}>{children}</Button>;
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
export function standing(s: GameState): string {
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
        {mine && !relief && s.guard!.shut && <p className="bb-alarm-else" data-testid="siege-shut">Nobody can {anyMen(s.guard!.men) ? 'march out' : 'be called up'} to break it while the gates are shut. Let everybody else out first.</p>}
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

export function WarStrip({ state: s, act, look, call, slow, hold, shared = false }: Order & Look & { /** The clock is not yours to stop: the first alarm is not explained over it. */ shared?: boolean; /** Open the levy. */ call: () => void; /** Bring the clock down to Normal if it runs faster, and say whether it did. */ slow: () => boolean; /** Stop the clock while the first alarm is explained. */ hold: (on: boolean) => void }) {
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
    if (!shared && !told() && !war.fights.length && coming.some(a => a.band.stage === 'out')) { setFirst(true); hold(true); }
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
export function Reports({ list, look }: { list: readonly { tick: number; node: number; text: string; tone: string }[] } & Look) {
  return (
    <ul className="bb-lines">
      {list.map((r, i) => <li key={`${r.tick}/${i}`} data-tone={r.tone}>{r.node >= 0 ? <button type="button" onClick={() => look(r.node)}>{r.text}</button> : r.text}{i === list.length - 1 || when(list[i + 1].tick) !== when(r.tick) ? <> <span className="bb-soft">{when(r.tick)}</span></> : null}</li>)}
    </ul>
  );
}
