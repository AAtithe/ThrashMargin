/**
 * Bargains between the houses of a match: what has been offered to you, what you have offered, whose word you have, and an offer made up line by line.
 * What a computer's house would say to it is shown as it reckons it, before it is put to it (sim/rivalsbargain.ts, priceOf): there is nothing to guess.
 */
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, SelectField, Toggle } from '../lib/Kit';
import { useLow } from '../hooks/useNarrow';
import { GoodIcon } from './icons';
import { Counter } from './menpicker';
import { SideMark, upper } from './warwords';
import { when } from './Panels';
import { between, known, wouldStand, worthOf } from './matchwords';
import { KEEPS_LAND, TAKES_A_SEASON, cannotPass } from '../sim/rivalsbargain';
import { BREAK_COSTS, KIN_YEARS, TRUCE_MOST, bargainSays, endsAt, houseName, landWorth, leader, noTerms, nobodyRides, offersFrom, offersTo, orderAs, priceOf, standingWith, the, truceOf, type Price, type PriceLine } from '../sim/online';
import { inStore } from '../sim/logistics';
import { manorsOf } from '../sim/land';
import { money } from '../sim/money';
import { processAction, refusal } from '../sim/orders';
import { FEAST, LEASE_YEARS } from '../sim/realm';
import { GOODS, GOOD_NAME, YEAR, yearOf } from '../sim/rules';
import type { BargainSide, Terms } from '../sim/rivalstypes';
import type { GameAction, GameState, Good } from '../sim/types';

interface Order { state: GameState; act: (a: GameAction) => boolean | void }
/** An offer begun on another panel: with whom, and what it was about. `n` tells one asking from the next. */
export interface Deal { house: number; give?: number; ask?: number; truce?: number; n: number }

const begun = (d: Deal): Terms => { const t = noTerms(); if (d.give !== undefined) t.gives.manor = d.give; if (d.ask !== undefined) t.asks.manor = d.ask; if (d.truce) t.truce = d.truce; return t; };
const sum = (l: readonly PriceLine[]) => l.reduce((n, x) => n + x.pence, 0);
const SHILLING = 12;
/** Loads of one thing that may be asked for at once. What they have of it is not known. */
const ASK_MOST = 40;

/** Silver, by the shilling, up to what there is to give. */
function Silver({ label, value, most, set }: { label: string; value: number; most: number; set: (n: number) => void }) {
  const to = (n: number) => set(Math.max(0, Math.min(most, n)));
  return (
    <div className="bb-deal-line">
      <span>Silver</span>
      <span className="bb-step" role="group" aria-label={label}>
        <Button size="small" aria-label={`${label}: a shilling less`} disabled={value <= 0} onClick={() => to(value - SHILLING)}>−</Button>
        <b aria-live="polite">{value ? money(value) : 'none'}</b>
        <Button size="small" aria-label={`${label}: a shilling more`} disabled={value >= most} onClick={() => to(value + SHILLING)}>+</Button>
      </span>
      <input type="range" min={0} max={Math.floor(most / SHILLING) * SHILLING} step={SHILLING} value={value} disabled={most < SHILLING} aria-label={label} aria-valuetext={money(value)} onChange={e => to(Number(e.target.value))} />
    </div>
  );
}

/** One side of the table: what is handed over by it. */
function Side({ s, x, set, giver, house }: { s: GameState; x: BargainSide; set: (x: BargainSide) => void; /** The house whose side it is. */ giver: number; house: number }) {
  const mine = giver === 0;
  const who = mine ? 'You give' : 'You ask for';
  const l = manorsOf(s).manors;
  const land = useMemo(() => l.filter(m => cannotPass(s, m.id, giver, mine ? house : 0) === null).sort((p, q) => landWorth(s, q.id) - landWorth(s, p.id) || p.id - q.id), [s.orders, s.realm!.owner, giver, house]); // eslint-disable-line react-hooks/exhaustive-deps
  const have = (g: Good) => (mine ? inStore(s, g) : ASK_MOST);
  const goods = GOODS.filter(g => !x.goods.some(q => q[0] === g) && have(g) > 0);
  const at = x.manor >= 0 ? x.manor : x.lease;
  const shown = land.some(m => m.id === at) || at < 0 ? land : [l[at], ...land];
  return (
    <section className="bb-deal-side" aria-label={who} data-testid={mine ? 'deal-gives' : 'deal-asks'}>
      <h3>{who}</h3>
      <Silver label={mine ? 'Silver you give' : 'Silver you ask for'} value={x.silver} most={mine ? s.silver : 4800} set={silver => set({ ...x, silver })} />
      {x.goods.map(([g, n]) => (
        <div key={g} className="bb-deal-line">
          <span className="bb-good"><GoodIcon good={g} /> {upper(GOOD_NAME[g])}{mine && <small className="bb-soft"> {have(g)} in store</small>}</span>
          <Counter label={upper(GOOD_NAME[g])} value={n} most={have(g)} onChange={k => set({ ...x, goods: k ? x.goods.map(q => (q[0] === g ? [g, k] : q)) : x.goods.filter(q => q[0] !== g) })} />
        </div>
      ))}
      {goods.length > 0 && x.goods.length < 6 && (
        <SelectField label="Goods" value="" onChange={e => { const g = e.target.value as Good; if (g) set({ ...x, goods: [...x.goods, [g, Math.min(have(g), 5)]] }); }}>
          <option value="">{x.goods.length ? 'Add another' : 'None'}</option>
          {goods.map(g => <option key={g} value={g}>{upper(GOOD_NAME[g])}{mine ? `, ${have(g)} in store` : ''}</option>)}
        </SelectField>
      )}
      {shown.length > 0 && <SelectField label="Land" value={at} data-testid={mine ? 'deal-give-land' : 'deal-ask-land'}
        onChange={e => { const id = Number(e.target.value); set({ ...x, manor: x.lease >= 0 ? -1 : id, lease: x.lease >= 0 ? id : -1, rent: id < 0 ? 0 : x.rent }); }}>
        <option value={-1}>None</option>
        {shown.map(m => <option key={m.id} value={m.id}>{worthOf(s, m.id)}</option>)}
      </SelectField>}
      {shown.length === 0 && <p className="kit-hint">{mine ? 'Nothing of yours that you could part with borders theirs.' : 'Nothing of theirs that they could part with borders yours.'}</p>}
      {at >= 0 && (
        <SelectField label="On what terms" value={x.lease >= 0 ? 'lease' : 'good'} onChange={e => set(e.target.value === 'lease' ? { ...x, manor: -1, lease: at, rent: x.rent || Math.max(SHILLING, Math.ceil(landWorth(s, at) / 8 / SHILLING) * SHILLING) } : { ...x, manor: at, lease: -1, rent: 0 })}>
          <option value="good">For good, with all that stands on it</option>
          <option value="lease">On lease for {LEASE_YEARS} years, at a rent</option>
        </SelectField>
      )}
      {x.lease >= 0 && <Silver label={mine ? 'Rent they pay you each year' : 'Rent you pay each year'} value={x.rent} most={1200} set={rent => set({ ...x, rent })} />}
    </section>
  );
}

/** What a computer's house would say to the terms as they stand, and the terms it would take, where only silver is wanting and it is there to be had. */
function answer(s: GameState, house: number, t: Terms): { price: Price | null; would: Terms | null } {
  const price = priceOf(s, house, t);
  if (!price || price.takes) return { price, would: null };
  const more = Math.ceil((price.wants - sum(price.has)) / SHILLING) * SHILLING;
  if (more <= 0) return { price, would: null };
  const would = t.asks.silver ? { ...t, asks: { ...t.asks, silver: Math.max(0, t.asks.silver - more) } } : { ...t, gives: { ...t.gives, silver: t.gives.silver + more } };
  return { price, would: would.gives.silver <= s.silver && priceOf(s, house, would)?.takes ? would : null };
}
/** How it reckons it, a line to each thing it counts. */
function Reckoned({ s, house, p }: { s: GameState; house: number; p: Price }) {
  if (!p.has.length && !p.out.length) return null;
  const [has, out] = [sum(p.has), sum(p.out)];
  return (
    <section className="bb-deal-price" data-testid="price" aria-label={`How ${the(s, house)} reckons it`}>
      <h3>How {the(s, house)} reckons it</h3>
      <table className="bb-tally">
        <tbody>
          {p.has.map((x, i) => <tr key={`h${i}`}><th scope="row">{x.text}</th><td>{money(x.pence)}</td></tr>)}
          {p.has.length > 1 && <tr className="t"><th scope="row">It would have</th><td>{money(has)}</td></tr>}
          {p.out.map((x, i) => <tr key={`o${i}`}><th scope="row">{x.text}</th><td>{x.pence ? '−' : ''}{money(x.pence)}</td></tr>)}
          {p.wants > out && <tr><th scope="row">Something over, for its trouble</th><td>−{money(p.wants - out)}</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

/** The match as it would be with an offer to you taken, or one of yours: carried out by the rules themselves, or, where the other has not what he would give, with the land alone moved. */
function taken(s: GameState, b: { id: number; from: number; to: number } & Terms): GameState {
  if (b.id < 0) {
    // One that has not been put yet is put first.
    const put = processAction(s, { type: 'OFFER', house: b.to, terms: { gives: b.gives, asks: b.asks, truce: b.truce, wed: b.wed } });
    if (put !== s) return taken(put, put.rivals!.bargains[put.rivals!.bargains.length - 1]);
  }
  const done = b.from === 0 ? orderAs(s, b.to, { type: 'TAKE', bargain: b.id }) : processAction(s, { type: 'TAKE', bargain: b.id });
  if (done !== s) return done;
  const owner = s.realm!.owner.slice();
  if (b.gives.manor >= 0) owner[b.gives.manor] = b.to;
  if (b.asks.manor >= 0) owner[b.asks.manor] = b.from;
  return { ...s, realm: { ...s.realm!, owner } };
}
/** What it would do: to the standing, where land changes hands for good, and to what either may do to the other, where a word is sworn. Said before anybody presses. */
function Means({ s, b, house, part }: { s: GameState; b: { id: number; from: number; to: number } & Terms; house: number; /** Only what it does to the standing, or only the rest. */ part?: 'standing' | 'words' }) {
  const land = part !== 'words' && (b.gives.manor >= 0 || b.asks.manor >= 0);
  const words = part !== 'standing';
  const key = JSON.stringify([b.gives, b.asks, b.truce, b.wed]);
  // Looked at again at every order, and a few times a year besides: others gain land meanwhile.
  const stand = useMemo(() => (land ? wouldStand(s, taken(s, b)) : null), [key, s.orders, s.realm!.owner.join(), Math.floor(s.tick / 100)]); // eslint-disable-line react-hooks/exhaustive-deps
  const other = houseName(s, house);
  return (
    <div className="bb-means" data-testid="deal-means">
      {land && <p data-testid="deal-worth">{[b.gives.manor, b.asks.manor].filter(id => id >= 0).map(id => worthOf(s, id).replace(', worth', ' is worth')).join(', and ')} in the match.</p>}
      {stand && <p data-tone={stand.tone} data-testid="deal-stand">{stand.text}</p>}
      {words && (b.gives.lease >= 0 || b.asks.lease >= 0) && <p className="bb-soft">Land on a lease still counts, in the match, for whoever lets it.</p>}
      {words && b.truce > 0 && nobodyRides(s) && <p data-testid="deal-rides">{nobodyRides(s)}</p>}
      {words && b.truce > 0 && <p className="bb-soft">Until {yearOf(s.tick + b.truce * YEAR)} you may not ride against {other}, nor they against you. Either may still go to law, and whoever breaks it is known to everybody for it.</p>}
      {words && b.wed && <p className="bb-soft">Until {yearOf(s.tick + KIN_YEARS * YEAR)} you may neither ride against {other} nor sue them, nor they you, and it cannot be broken.</p>}
    </div>
  );
}

function Composer({ state: s, act, deal, back }: Order & { deal: Deal; back: () => void }) {
  const [t, set] = useState<Terms>(() => begun(deal));
  const house = deal.house;
  const order: GameAction = { type: 'OFFER', house, terms: t };
  const blank = !t.gives.silver && !t.gives.goods.length && t.gives.manor < 0 && t.gives.lease < 0 && !t.asks.silver && !t.asks.goods.length && t.asks.manor < 0 && t.asks.lease < 0 && !t.truce && !t.wed;
  const no = blank ? null : refusal(s, order);
  const tie = between(s, house);
  const { price, would } = blank ? { price: null, would: null } : answer(s, house, t);
  const person = s.rivals!.seats[house].person;
  const low = useLow();
  // What it all comes to stands over the button. Where the screen is low it would leave no room for the offer itself: there it comes above, and only the answer stays by the button.
  const comes = (
    <>
      <p>{blank ? 'Nothing is offered yet.' : `${upper(bargainSays(s, t))}.`}</p>
      {!blank && <Means s={s} b={{ ...t, id: -1, from: 0, to: house }} house={house} part="standing" />}
    </>
  );
  return (
    <>
      <div className="bb-turnback"><h2 id="match-title">An offer to {houseName(s, house)}</h2><Button tone="quiet" size="small" onClick={back}>Back to the bargains</Button></div>
      <p className="bb-soft">{tie.text} Percy thinks {standingWith(s, house)} of them, and {standingWith(s, 0)} of you.</p>
      <section className="bb-deal-side" aria-label="Between the two houses">
        <h3>Between you</h3>
        <SelectField label="A truce" value={t.truce} data-testid="deal-truce" onChange={e => set({ ...t, truce: Number(e.target.value) })}>
          <option value={0}>None</option>
          {Array.from({ length: TRUCE_MOST }, (_, i) => <option key={i} value={i + 1}>{i ? `For ${i + 1} years` : 'For a year'}</option>)}
        </SelectField>
        <Toggle pressed={t.wed} onPressedChange={wed => set({ ...t, wed })} data-testid="deal-wed">A marriage</Toggle>
        <p className="kit-hint">Either ends whatever feud there is. For a marriage the feast is yours to give, since you ask: {money(FEAST.silver)} and {FEAST.ale} loads of ale.</p>
      </section>
      <Side s={s} x={t.gives} set={gives => set({ ...t, gives })} giver={0} house={house} />
      <Side s={s} x={t.asks} set={asks => set({ ...t, asks })} giver={house} house={house} />
      {!blank && <Means s={s} b={{ ...t, id: -1, from: 0, to: house }} house={house} part="words" />}
      {price && <Reckoned s={s} house={house} p={price} />}
      {low && <div className="bb-deal-side bb-deal-sum">{comes}</div>}
      <div className="bb-orderbar bb-deal-bar" data-low={low ? '' : undefined}>
        <div aria-live="polite">
          {!low && comes}
          {price && <p className="bb-why" data-tone={price.takes ? 'good' : 'stuck'} data-testid="price-says">{price.says}</p>}
          {!blank && person && <p className="bb-soft" data-testid="price-says">{s.rivals!.seats[house].name} answers for {houseName(s, house)}.</p>}
        </div>
        {would && <Button onClick={() => set(would)} data-testid="deal-meet">{t.asks.silver ? `Ask for ${would.asks.silver ? money(would.asks.silver) : 'no silver'} instead` : `Make it ${money(would.gives.silver)}`}</Button>}
        <Button tone="primary" disabled={blank || no !== null} disabledReason={no ?? ''} onClick={() => { if (act(order) !== false) back(); }} data-testid="deal-send">Offer it</Button>
      </div>
    </>
  );
}

function Break({ state: s, act, house }: Order & { house: number }) {
  const [sure, setSure] = useState(false);
  const order: GameAction = { type: 'BREAK', house };
  const no = refusal(s, order);
  if (!sure) return <Button size="small" tone="danger" disabled={no !== null} disabledReason={no ?? ''} onClick={() => setSure(true)} data-testid={`break-${house}`}>Break it</Button>;
  return (
    <span className="bb-row">
      <span className="bb-why" data-tone="stuck">Everybody will hear of it, and it costs you {Math.min(BREAK_COSTS, standingWith(s, 0))} with Percy.</span>
      <Button size="small" tone="danger" disabled={no !== null} onClick={() => { act(order); setSure(false); }} data-testid="break-sure">Break the truce</Button>
      <Button size="small" onClick={() => setSure(false)}>Keep it</Button>
    </span>
  );
}

export function Bargains({ state: s, act, deal, look }: Order & { deal: Deal | null; look: (manor: number) => void }) {
  const [making, setMaking] = useState<Deal | null>(deal);
  const over = !!s.rivals!.over;
  // An offer opens at its beginning, however far down the list it was asked for, and the list again after it.
  const page = useRef<HTMLSpanElement>(null);
  const at = making?.n ?? 0;
  const was = useRef(at);
  useLayoutEffect(() => { if (was.current !== at) { was.current = at; page.current?.closest('.bb-build')?.scrollTo({ top: 0 }); } }, [at]);
  const top = <span ref={page} hidden />;
  if (making && !over && !s.rivals!.seats[making.house].failed) return <>{top}<Composer key={making.n} state={s} act={act} deal={making} back={() => setMaking(null)} /></>;
  const [to, from] = [offersTo(s), offersFrom(s)];
  const first = leader(s);
  const lands = (t: Terms) => [t.gives.manor, t.gives.lease, t.asks.manor, t.asks.lease].filter(id => id >= 0);
  const shows = (t: Terms) => lands(t).map(id => <Button key={id} size="small" tone="quiet" onClick={() => look(id)}>Show me {manorsOf(s).manors[id].name}</Button>);
  return (
    <>
      {top}
      <h2 id="match-title">Bargains</h2>
      <p className="bb-soft">Silver, goods, land, a truce or a marriage, for whatever the other will give. Both sides are looked at again when it is taken, and everybody hears what was struck.</p>
      <h3>Put to you</h3>
      {to.length === 0 && <p data-testid="offers-none">Nothing waits for your answer.</p>}
      {to.map(b => {
        const no = refusal(s, { type: 'TAKE', bargain: b.id });
        return (
          <section key={b.id} className="bb-offer" data-testid="offer-in" aria-label={`An offer from ${houseName(s, b.from)}`}>
            <p><SideMark side={b.from} size={15} /> <b>{upper(known(s, b.from))}</b> offers you {bargainSays(s, b)}.</p>
            <Means s={s} b={b} house={b.from} />
            <p className="bb-soft">It stands until {when(b.until).toLowerCase()}.</p>
            <div className="bb-row">
              <Button tone="primary" disabled={no !== null} disabledReason={no ?? ''} onClick={() => act({ type: 'TAKE', bargain: b.id })} data-testid="offer-take">Shake hands on it</Button>
              <Button onClick={() => act({ type: 'REFUSE', bargain: b.id })} data-testid="offer-refuse">Refuse it</Button>
              {shows(b)}
            </div>
          </section>
        );
      })}
      {from.length > 0 && <h3>Put by you</h3>}
      {from.map(b => (
        <section key={b.id} className="bb-offer" data-testid="offer-out" aria-label={`Your offer to ${houseName(s, b.to)}`}>
          <p><SideMark side={b.to} size={15} /> To <b>{known(s, b.to)}</b>: {bargainSays(s, b)}.</p>
          <Means s={s} b={b} house={b.to} />
          <p className="bb-soft">It stands until {when(b.until).toLowerCase()}.</p>
          <div className="bb-row"><Button onClick={() => act({ type: 'WITHDRAW', bargain: b.id })} data-testid="offer-withdraw">Take it back</Button></div>
        </section>
      ))}
      <h3>With whom</h3>
      <ul className="bb-dealers">
        {[1, 2, 3].map(i => {
          const x = s.rivals!.seats[i];
          const tie = between(s, i);
          const out = from.some(b => b.to === i);
          return (
            <li key={i} data-testid={`dealer-${i}`}>
              <p><SideMark side={i} size={15} /> <b>{upper(houseName(s, i))}</b>{x.name ? ` (${x.name})` : ''}<br /><span className="bb-soft" data-tone={tie.tone}>{tie.text}</span></p>
              {!x.failed && !over && (
                <div className="bb-row">
                  <Button size="small" tone="primary" disabled={out} disabledReason={out ? 'They have an offer of yours already.' : ''} onClick={() => setMaking({ house: i, n: Date.now() })} data-testid={`deal-${i}`}>Make an offer</Button>
                  {truceOf(s, 0, i) > 0 && <Break state={s} act={act} house={i} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {first === 0 && <p className="bb-soft">You are ahead, and half the match is gone: no house the computer plays will part with land to you now, or swear you anything.</p>}
      {first > 0 && <p className="bb-soft">{upper(houseName(s, first))} is ahead, and half the match is gone: no house the computer plays will part with land to them now, or swear them anything.</p>}
      {!over && s.rivals!.seats.some((x, i) => i > 0 && !x.person && !x.failed) && <p className="bb-soft" data-testid="deal-ways">{s.tick > endsAt(s.setup.rivals!) - KEEPS_LAND ? 'So near the end no house the computer plays will part with land. ' : ''}A house the computer plays gives half the packmen’s price for goods it is short of, for {TAKES_A_SEASON} loads a season at the most, and nothing for the rest.</p>}
      <p className="bb-soft">Peace sworn between the others: {[...s.rivals!.truces, ...s.rivals!.weddings].filter(p => p.a !== 0 && p.b !== 0 && p.until > s.tick).map(p => `${houseName(s, p.a)} and ${houseName(s, p.b)} until ${yearOf(p.until)}`).join('; ') || 'none'}.</p>
    </>
  );
}
