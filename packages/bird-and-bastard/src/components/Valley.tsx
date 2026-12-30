/** The other houses, and the land between you: one manor at a time, and the whole valley. */
import { useState } from 'react';
import { Button } from '../lib/Kit';
import { Tabs } from './Family';
import { LordsPanel } from './Lords';
import { FeudCard, RaidPlan } from './Feuds';
import { GoodIcon } from './icons';
import { CHAPTERS, havenSays, landMoves, landOpen, overlord, promised } from '../sim/chapters';
import { matchOf } from '../sim/family';
import { homesIn, tierName } from '../sim/growth';
import { FREEHOLD, WASTE, manorsOf } from '../sim/land';
import { inStore } from '../sim/logistics';
import { money } from '../sim/money';
import { refusal } from '../sim/orders';
import {
  COUNSEL_COST, FEAST, HOUSES, LEASE_YEARS, SUIT_COST, SUIT_TERMS, WALL_STONE, askingPrice, borders, dowryOf, giftBuys, giftWorth, houseName, leaseRent, oddsOf, priceOf, standing, suitCost, unwilling, wallFee,
} from '../sim/realm';
import { foodInStore } from '../sim/tick';
import { an, someOf, yearOf } from '../sim/rules';
import type { GameAction, GameState, Good, House } from '../sim/types';

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
interface Props { state: GameState; act: (a: GameAction) => boolean | void }

/** One order, with what it costs, and why not when it cannot be given. */
function Offer({ state: s, act, order, children, tone, testid }: Props & { order: GameAction; children: React.ReactNode; tone?: 'primary' | 'danger'; testid?: string }) {
  const no = refusal(s, order);
  return <Button tone={tone} disabled={no !== null} disabledReason={no ?? ''} onClick={() => act(order)} data-testid={testid}>{children}</Button>;
}

/** The chapter in which a manor may first be gained, or null where it may be already or never will be. Nothing passes by the wall or the purse before the third, but the farms left empty are offered in the second. */
function opensIn(s: GameState, manor: number) {
  if (!s.saga) return null;
  const from = (no: number) => { const at = { ...s, saga: { ...s.saga!, chapter: no } }; return landOpen(at, manor) && (landMoves(at) || (no === 2 && s.saga!.chapter < 2 && s.realm!.owner[manor] === FREEHOLD)); };
  return from(s.saga.chapter) ? null : CHAPTERS.slice(s.saga.chapter).find(c => from(c.no)) ?? null;
}

/** The manor that was tapped: who has it, what stands on it, and every way there is of getting it. */
export function HoldingPanel({ state: s, id, act }: Props & { id: number }) {
  const r = s.realm!;
  const m = manorsOf(s).manors[id];
  const o = r.owner[id];
  const on = standing(s, id);
  const lease = r.leases.find(x => x.manor === id);
  const suit = r.suits.find(x => x.manor === id);
  const wall = r.walling.find(x => x.manor === id);
  const house = o > 0 ? r.houses[o - 1] : null;
  const sale = r.sale.find(x => x.manor === id);
  const holder = lease ? `Leased of ${houseName(s, lease.of)} until ${yearOf(lease.until)}, at ${money(lease.rent)} a year` : o === 0 ? (m.seat === 0 ? 'Yours: your own hall stands here' : 'Yours') : house ? `Held by ${houseName(s, o)}` : o === WASTE ? 'Waste, held by nobody' : 'Held by a freeholder';
  // What is kept for you by name can be had though nothing of yours lies beside it.
  const near = borders(manorsOf(s), s.holds!, id) || (!!s.saga && promised(s) === id);
  const haven = havenSays(s, id);
  const later = opensIn(s, id);
  return (
    <>
      <h2>{m.name}</h2>
      <p className="bb-soft">{holder}</p>
      {wall && <p className="bb-why" data-tone="good">{wall.by === 0 ? 'Your wallers' : houseName(s, wall.by).replace(/^y/, 'Y')} will have it walled in by {yearOf(wall.until)}.</p>}
      {sale && <p className="bb-why" data-tone="stuck">For sale until Michaelmas {yearOf(sale.until)}. Others may buy it after a year.</p>}
      <p>{on.buildings ? `${many(on.homes, 'household')} and ${many(on.buildings, 'building')} stand on it, and go with it.` : 'Nothing stands on it.'} The bare land is worth {money(m.worth)}.</p>
      {haven && <p>{haven}</p>}
      {suit && (
        <>
          <h3>At law</h3>
          <p>{suit.by === 0 ? 'You are suing for it.' : `${houseName(s, suit.by)} is suing you for it.`} Heard {suit.heard} of {SUIT_TERMS} times. {suit.by === 0 ? 'Your' : 'Their'} chance is {oddsOf(s, suit)} in 100. {suitCost(suit) ? `It costs you ${money(suitCost(suit))} each quarter.` : 'It costs you nothing yet.'}</p>
          <div className="bb-acts">
            <Offer state={s} act={act} order={{ type: 'COUNSEL', manor: id, on: !suit.counsel }}>{suit.counsel ? 'Let the serjeant-at-law go' : `Retain a serjeant-at-law, ${money(COUNSEL_COST)} a quarter`}</Offer>
            {suit.by === 0 && <Offer state={s} act={act} tone="danger" order={{ type: 'DROP', manor: id }}>Drop the suit</Offer>}
          </div>
        </>
      )}
      {lease && <div className="bb-acts"><Offer state={s} act={act} tone="danger" order={{ type: 'QUIT', manor: id }}>Give up the lease, and all that stands here</Offer></div>}
      {o !== 0 && later && <p className="bb-why" data-tone="wait" data-testid="land-later">Not yet. Nobody may gain it, wall it in or build on it before {later.from}, when {later.title} begins.</p>}
      {o !== 0 && !near && !later && <p className="bb-soft">It does not border your land. You can only gain what lies beside what you have.</p>}
      {o !== 0 && near && !later && !wall && (
        <>
          <h3>To gain it</h3>
          <div className="bb-acts">
            {o === WASTE && <Offer state={s} act={act} tone="primary" testid="wall" order={{ type: 'WALL', manor: id }}>Wall it in: {WALL_STONE} stone and {money(wallFee(s, id))}</Offer>}
            {o === FREEHOLD && <Offer state={s} act={act} tone="primary" testid="buy" order={{ type: 'BUY', manor: id }}>Buy it for {money(priceOf(s, id))}</Offer>}
            {house && (unwilling(s, id) !== null && !suit ? <p>{unwilling(s, id)}</p> : !suit && (
              <>
                {!house.failed && <Offer state={s} act={act} testid="lease" order={{ type: 'LEASE', manor: id }}>Lease it for {LEASE_YEARS} years, {money(leaseRent(s, id))} a year</Offer>}
                <Offer state={s} act={act} testid="buy" order={{ type: 'BUY', manor: id }}>Buy it for {money(askingPrice(s, id))}</Offer>
              </>
            ))}
            {house && !house.failed && !suit && m.seat < 0 && (
              <>
                <Offer state={s} act={act} testid="sue" order={{ type: 'SUE', manor: id }}>Go to law for it, {money(SUIT_COST)} a quarter</Offer>
                <p className="bb-soft">{oddsOf(s, { manor: id, by: 0, against: o, counsel: false })} in 100 to win, or {oddsOf(s, { manor: id, by: 0, against: o, counsel: true })} with a serjeant-at-law. {houseName(s, o)} will not forgive it soon.</p>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}

function HouseCard({ state: s, act, i, h, look, see, plan }: Props & { i: number; h: House; look: (manor: number) => void; see: (node: number, band?: number) => void; plan: () => void }) {
  const who = HOUSES.find(x => x.key === h.key)!;
  const d = h.dale;
  if (h.failed) return <section className="bb-house"><h3>{who.name}</h3><p>Nobody is left at {who.seat}. Its land can be bought of the estate.</p></section>;
  const hungry = foodInStore(d) < homesIn(d);
  const gifts: { good: Good | null; n: number }[] = [{ good: null, n: 240 }, { good: null, n: 600 }, ...(['bread', 'ale', 'cloth'] as const).filter(g => inStore(s, g) >= (g === 'cloth' ? 4 : 10)).map(good => ({ good, n: good === 'cloth' ? 4 : 10 }))];
  const match = refusal(s, { type: 'MARRY', house: i });
  const dowry = dowryOf(s, i);
  return (
    <section className="bb-house" aria-labelledby={`house-${i}`} data-testid={`house-${h.key}`}>
      <h3 id={`house-${i}`}>{who.name} <span className="bb-soft">of {who.seat}</span></h3>
      <p className="bb-soft">{who.says}</p>
      <div className="bb-meter" role="img" aria-label={`Favour ${h.favour} of 100`}><i style={{ width: `${h.favour}%` }} /></div>
      <p>Favour {h.favour}. {an(tierName(d.tier).toLowerCase()).replace(/^a/, 'A')} of {many(homesIn(d), 'household')} on {many(d.holds!.length, 'manor')}.{hungry ? ' Its people are short of food, and a gift of it would count double.' : ''}{h.wed ? ` Your kin by marriage since ${yearOf(h.wed)}.` : ''}</p>
      {h.deeds.length > 0 && <ul className="bb-lines">{h.deeds.slice(-4).reverse().map((x, k) => <li key={k} className="bb-aim"><span>{x.text}, {x.year}</span><b data-tone={x.by < 0 ? 'bad' : 'good'}>{x.by > 0 ? `+${x.by}` : `−${-x.by}`}</b></li>)}</ul>}
      {s.war && <FeudCard state={s} act={act} i={i} look={see} plan={plan} />}
      <div className="bb-row">
        {gifts.map(g => {
          const a: GameAction = { type: 'GIFT', house: i, ...g };
          return <Button key={`${g.good}${g.n}`} size="small" disabled={refusal(s, a) !== null} onClick={() => act(a)}>{g.good && <GoodIcon good={g.good} size={18} />}Send {g.good ? someOf(g.n, g.good) : money(g.n)}, +{giftBuys(giftWorth(s, a), false)}</Button>;
        })}
        <Button size="small" onClick={() => look(manorsOf(s).manors.find(m => m.seat === i)!.id)}>Show me</Button>
      </div>
      {refusal(s, { type: 'GIFT', house: i, good: null, n: 240 }) !== null && <p className="bb-soft">{refusal(s, { type: 'GIFT', house: i, good: null, n: 240 })}</p>}
      {who.lay && !h.wed && (
        <div className="bb-acts">
          <Button disabled={match !== null} disabledReason={match ?? ''} onClick={() => act({ type: 'MARRY', house: i })} data-testid={`marry-${i}`}>Propose a marriage: {money(FEAST.silver)} and {FEAST.ale} ale</Button>
          {match === null && <p className="bb-soft">{matchOf(s) ? `It would be for ${matchOf(s)!.name}, aged ${yearOf(s.tick) - matchOf(s)!.born}. ` : ''}{dowry >= 0 ? `The dowry is ${manorsOf(s).manors[dowry].name}.` : 'No land of theirs borders yours, so the dowry would be silver.'} You could not go to law with them for ten years without shame.</p>}
        </div>
      )}
    </section>
  );
}

export function ValleyPanel({ state: s, act, look, see, call }: Props & { /** Open the levy, in the Guard panel. */ call: () => void; look: (manor: number) => void; /** Show a node, and follow a band that stands there. */ see: (node: number, band?: number, stay?: boolean) => void }) {
  // Planning a raid takes the panel over until it is ordered or thought better of.
  const [against, setAgainst] = useState<number | null>(null);
  const r = s.realm!;
  const l = manorsOf(s);
  const name = (id: number) => l.manors[id].name;
  const [tab, setTab] = useState<'valley' | 'lords'>('valley');
  const near = l.manors.filter(m => r.owner[m.id] < 0 && (borders(l, s.holds!, m.id) || (!!s.saga && promised(s) === m.id)));
  const later = near.map(m => ({ m, c: opensIn(s, m.id) })).filter(x => x.c !== null);
  const forSale = near.filter(m => landOpen(s, m.id) && r.sale.some(x => x.manor === m.id));
  const waste = near.filter(m => landOpen(s, m.id) && r.owner[m.id] === WASTE && !r.walling.some(w => w.manor === m.id));
  if (against !== null && s.war && !r.houses[against - 1].failed) return <RaidPlan state={s} act={act} house={against} back={() => setAgainst(null)} look={n => see(n, undefined, true)} call={call} />;
  const tabs = s.saga?.lords && <Tabs label="What to look at" of={[{ id: 'valley', name: 'The valley' }, { id: 'lords', name: 'The lords' }]} at={tab} set={setTab} />;
  if (tabs && tab === 'lords') return <><span id="valley-title" className="kit-sr-only">The valley and the lords</span>{tabs}<LordsPanel state={s} act={act} /></>;
  const go = (id: number, text: string) => <li key={`${id}${text}`}><button type="button" onClick={() => look(id)}>{text}</button></li>;
  return (
    <>
      {tabs}
      <h2 id="valley-title">The valley</h2>
      <p>You hold {many(s.holds!.length, 'manor')}, {homesIn(s)} households on them. Your standing with {overlord(s) === 'Percy' ? 'Percy, the great lord here,' : overlord(s)} is <b>{r.standing}</b> of 100.</p>
      {overlord(s) === 'Percy' && <div className="bb-row">
        {[480, 2400].map(n => { const a: GameAction = { type: 'GIFT', house: -1, good: null, n }; return <Button key={n} size="small" disabled={refusal(s, a) !== null} onClick={() => act(a)}>Send Percy {money(n)}, +{giftBuys(n, true)}</Button>; })}
      </div>}
      {overlord(s) === 'Percy' && refusal(s, { type: 'GIFT', house: -1, good: null, n: 480 }) !== null && <p className="bb-soft">{refusal(s, { type: 'GIFT', house: -1, good: null, n: 480 })}</p>}
      <p className="bb-soft">It rises each Michaelmas that the king’s tax is paid in full, and faster with a fine church. The higher it stands, the better your chances at law.</p>
      {(r.suits.length > 0 || r.leases.length > 0 || r.walling.some(w => w.by === 0)) && (
        <>
          <h3>In hand</h3>
          <ul className="bb-lines">
            {r.suits.map(x => go(x.manor, `${x.by === 0 ? 'Your suit' : `The suit of ${houseName(s, x.by)}`} for ${name(x.manor)}: ${x.heard} of ${SUIT_TERMS} hearings, ${oddsOf(s, x)} in 100`))}
            {r.walling.filter(w => w.by === 0).map(w => go(w.manor, `Walling in ${name(w.manor)}, until ${yearOf(w.until)}`))}
            {r.leases.map(x => go(x.manor, `${name(x.manor)}, leased of ${houseName(s, x.of)} until ${yearOf(x.until)}, ${money(x.rent)} a year`))}
          </ul>
        </>
      )}
      <h3>Land to be had</h3>
      {!landMoves(s) ? <p data-testid="land-near">No land can be walled in or bought, by you or by your neighbours, before {CHAPTERS[2].from}, when {CHAPTERS[2].title} begins.</p> : <ul className="bb-lines" data-testid="land-near">
        {forSale.map(m => go(m.id, `${m.name}: for sale at ${money(priceOf(s, m.id))}`))}
        {waste.map(m => go(m.id, `${m.name}: waste, to wall in for ${WALL_STONE} stone and ${money(wallFee(s, m.id))}`))}
        {forSale.length + waste.length === 0 && <li>Nothing is to be had just now but from the other houses.</li>}
      </ul>}
      {later.length > 0 && (
        <>
          <h3>Not to be had yet</h3>
          <ul className="bb-lines" data-testid="land-later-list">{later.map(({ m, c }) => go(m.id, `${m.name}: from ${c!.from}, with ${c!.title}`))}</ul>
        </>
      )}
      {r.houses.map((h, k) => <HouseCard key={h.key} state={s} act={act} i={k + 1} h={h} look={look} see={see} plan={() => setAgainst(k + 1)} />)}
    </>
  );
}
