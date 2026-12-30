/**
 * The valley in a match: the land there is to be had, what is in hand, the other three houses and what lies between you, and one manor at a time.
 * It stands where Valley.tsx does in the other games, whose favour, gifts and courtships are not in this one: whatever another house has goes by a
 * bargain, by Percy's court or by the sword (sim/rivalsland.ts). Of a rival his land, his buildings and his people are shown, never his stores or silver.
 */
import { useState } from 'react';
import { Button } from '../lib/Kit';
import { Abroad } from './Guard';
import { HEATS, RaidPlan } from './Feuds';
import { Command } from './War';
import { Bar, many } from './menpicker';
import { SideMark, upper } from './warwords';
import { when } from './Panels';
import { between, known, placed, standingOf, worthOf } from './matchwords';
import type { Deal } from './Bargain';
import { cannotPass } from '../sim/rivalsbargain';
import { demesne } from '../sim/rivalsland';
import { MATCH_WAR_FROM, feudOf, landWorth, houseName, matchAward, standingWith, the, truceOf, kinOf, The, speaksFor } from '../sim/online';
import { homesIn, tierName } from '../sim/growth';
import { FREEHOLD, WASTE, manorsOf } from '../sim/land';
import { money } from '../sim/money';
import { refusal } from '../sim/orders';
import { COUNSEL_COST, SUIT_COST, SUIT_TERMS, WALL_STONE, askingPrice, borders, giftBuys, houseOf, oddsOf, priceOf, standing, wallFee } from '../sim/realm';
import { an, yearOf } from '../sim/rules';
import { noMen } from '../sim/war';
import { PERCY_FEE, SIEGE_HEAT, WAR_TIER } from '../sim/warrules';
import type { GameAction, GameState, Lease, Suit } from '../sim/types';

interface Order { state: GameState; act: (a: GameAction) => boolean | void }
type Asks = (d: Omit<Deal, 'n'>) => void;

const allLeases = (s: GameState): Lease[] => [...s.realm!.leases, ...s.rivals!.leases];
const allSuits = (s: GameState): Suit[] => [...s.realm!.suits, ...s.rivals!.suits];
const Name = (s: GameState, i: number) => The(s, i);

/** The manor that was tapped: who has it, what stands on it, and every way there is of getting it, or of parting with it. */
export function MatchHolding({ state: s, id, act, offer }: Order & { id: number; offer?: Asks }) {
  const r = s.realm!;
  const l = manorsOf(s);
  const m = l.manors[id];
  const o = r.owner[id];
  const on = standing(s, id);
  const lease = allLeases(s).find(x => x.manor === id);
  const suit = allSuits(s).find(x => x.manor === id);
  const wall = r.walling.find(x => x.manor === id);
  const sale = r.sale.find(x => x.manor === id);
  const gone = o > 0 && s.rivals!.seats[o].failed;
  const near = borders(l, s.holds!, id);
  const over = !!s.rivals!.over;
  const percy = o === FREEHOLD && demesne(s, id);
  const holder = lease ? `Leased of ${houseName(s, lease.of)} by ${houseName(s, lease.to ?? 0)} until ${yearOf(lease.until)}, at ${money(lease.rent)} a year` : o === 0 ? (m.id === l.of[s.buildings[0]?.node ?? 0] ? 'Yours: your own hall stands here' : 'Yours') : o > 0 ? `Held by ${known(s, o)}` : o === WASTE ? 'Waste, held by nobody' : percy ? 'Percy’s own, and he does not sell' : 'Held by a freeholder';
  const mine = !!suit && (suit.by === 0 || suit.against === 0);
  /** Whom you could sell or let it to. */
  const takers = o === 0 && !lease ? [1, 2, 3].filter(i => !s.rivals!.seats[i].failed && cannotPass(s, id, 0, i) === null) : [];
  const theirs = o > 0 && !gone ? cannotPass(s, id, o, 0) : null;
  return (
    <>
      <h2>{m.name}</h2>
      <p className="bb-soft">{o >= 0 && !lease && <SideMark side={o} size={14} />} {holder}</p>
      {wall && <p className="bb-why" data-tone={wall.by === 0 ? 'good' : 'stuck'}>{wall.by === 0 ? 'Your wallers' : Name(s, wall.by)} will have it walled in by {yearOf(wall.until)}.</p>}
      {sale && <p className="bb-why" data-tone="stuck">For sale until Michaelmas {yearOf(sale.until)}. Anybody whose land it borders may buy it.</p>}
      <p>{on.buildings ? `${many(on.homes, 'household')} and ${many(on.buildings, 'building')} stand on it, and go with it.` : 'Nothing stands on it.'} The bare land is worth {money(m.worth)}, and that is what counts in the match.</p>
      {suit && (
        <>
          <h3>At law</h3>
          <p>{suit.by === 0 ? 'You are suing for it.' : `${Name(s, suit.by)} is suing ${the(s, suit.against)} for it.`.replace('your house for it', 'you for it')} Heard {suit.heard} of {SUIT_TERMS} times. {suit.by === 0 ? 'Your' : 'Their'} chance is {oddsOf(s, suit)} in 100.{mine ? ` ${speaksFor(suit, suit.by === 0 ? suit.against : suit.by) ? 'They have' : 'They have not'} a serjeant-at-law.` : ''}</p>
          {mine && !over && (
            <div className="bb-acts">
              <Command state={s} act={act} order={{ type: 'COUNSEL', manor: id, on: !speaksFor(suit, 0) }}>{speaksFor(suit, 0) ? 'Let the serjeant-at-law go' : `Retain a serjeant-at-law, ${money(COUNSEL_COST)} a quarter`}</Command>
              {suit.by === 0 && <Command state={s} act={act} tone="danger" order={{ type: 'DROP', manor: id }}>Drop the suit</Command>}
            </div>
          )}
        </>
      )}
      {lease && !lease.to && !over && <div className="bb-acts"><Command state={s} act={act} tone="danger" order={{ type: 'QUIT', manor: id }}>Give up the lease, and all that stands here</Command></div>}
      {takers.length > 0 && !over && offer && (
        <>
          <h3>To part with it</h3>
          <div className="bb-acts">{takers.map(i => <Button key={i} onClick={() => offer({ house: i, give: id })} data-testid={`sell-${i}`}>Offer it to {houseName(s, i)}</Button>)}</div>
        </>
      )}
      {o !== 0 && !percy && !near && !over && <p className="bb-soft">It does not border your land. You can only gain what lies beside what you have.</p>}
      {o !== 0 && !percy && near && !wall && !over && (
        <>
          <h3>To gain it</h3>
          <div className="bb-acts">
            {o === WASTE && <Command state={s} act={act} tone="primary" testid="wall" order={{ type: 'WALL', manor: id }}>Wall it in: {WALL_STONE} stone and {money(wallFee(s, id))}</Command>}
            {(o === FREEHOLD || gone) && <Command state={s} act={act} tone="primary" testid="buy" order={{ type: 'BUY', manor: id }}>Buy it for {money(gone ? askingPrice(s, id) : priceOf(s, id))}</Command>}
            {o > 0 && !gone && (theirs ? <p>{theirs}</p> : offer && <Button tone="primary" onClick={() => offer({ house: o, ask: id })} data-testid="ask-for">Offer {houseName(s, o)} something for it</Button>)}
            {o > 0 && !gone && !suit && !lease && m.seat < 0 && (
              <>
                <Command state={s} act={act} testid="sue" order={{ type: 'SUE', manor: id }}>Go to law for it, {money(SUIT_COST)} a quarter</Command>
                <p className="bb-soft">{oddsOf(s, { manor: id, by: 0, against: o, counsel: false })} in 100 to win, or {oddsOf(s, { manor: id, by: 0, against: o, counsel: true })} with a serjeant-at-law of yours and none of theirs. Percy thinks {standingWith(s, 0)} of you, and {standingWith(s, o)} of them.</p>
              </>
            )}
          </div>
        </>
      )}
    </>
  );
}
/** A feud between you and another house, as it stands and as it may end. */
function Feud({ state: s, act, i, look, plan, offer }: Order & { i: number; look: (node: number, band?: number) => void; plan: () => void; offer: Asks }) {
  const f = feudOf(s, 0, i);
  const award = f ? matchAward(s, f) : 0;
  const d = s.realm!.houses[i - 1].dale;
  const peace = kinOf(s, 0, i) || truceOf(s, 0, i);
  // What stands in the way whatever men were sent, told before anybody plans it.
  const shy = s.tick < MATCH_WAR_FROM || peace || s.tier < WAR_TIER || d.tier < WAR_TIER || (f?.judged ?? 0) > s.tick ? refusal(s, { type: 'RAID', house: i, target: -1, men: noMen(), aim: 'lift' }) : null;
  return (
    <div className="bb-feud" data-testid={`feud-${i}`}>
      {f && (
        <>
          <h4>At feud since {yearOf(f.since)}{peace ? `, and at truce until ${yearOf(peace)}` : ''}</h4>
          <p>{upper(f.cause)}{/[.!?]$/.test(f.cause) ? '' : '.'}</p>
          <div className="bb-heat">
            <Bar share={f.heat / 100} tone={f.heat >= SIEGE_HEAT ? 'bad' : 'warn'} label={`Heat ${f.heat} of 100`} />
            {HEATS.map(h => <i key={h.at} style={{ left: `${h.at}%` }} aria-hidden="true" />)}
          </div>
          <p>Heat {f.heat} of 100. Left alone, it cools by six a year.</p>
          <table className="bb-tally">
            <caption className="kit-sr-only">The tally of the feud</caption>
            <thead><tr><th scope="col">The tally</th><th scope="col">Done to them</th><th scope="col">Done to you</th></tr></thead>
            <tbody>
              <tr><th scope="row">Dead</th><td>{f.done.dead}</td><td>{f.had.dead}</td></tr>
              <tr><th scope="row">Burnt</th><td>{f.done.burnt}</td><td>{f.had.burnt}</td></tr>
              <tr><th scope="row">Lifted</th><td>{f.done.lifted}</td><td>{f.had.lifted}</td></tr>
            </tbody>
          </table>
          {f.judged > s.tick ? <p className="bb-why">Percy gives his word on it in {when(f.judged).toLowerCase()}.</p> : (
            <>
              <div className="bb-acts">
                {!peace && <Button onClick={() => offer({ house: i, truce: 3 })} data-testid={`truce-${i}`}>Offer them a truce</Button>}
                <Command state={s} act={act} order={{ type: 'ARBITRATE', house: i }} testid={`percy-${i}`}>Put it to Percy, {money(PERCY_FEE)}</Command>
              </div>
              <p className="bb-soft">He goes by the tally and leans to whoever stands better with him. As things are {award > 0 ? `you would pay ${money(award)}` : award < 0 ? `they would pay you ${money(-award)}` : 'neither would pay'}, at the next quarter day but one.</p>
            </>
          )}
        </>
      )}
      {s.war!.bands.some(b => b.side === 0 && b.against === i) && <Abroad state={s} act={act} look={look} house={i} />}
      <div className="bb-acts"><Button size="small" disabled={shy !== null} disabledReason={shy ?? ''} onClick={plan} data-testid={`raid-${i}`}>Ride against them</Button></div>
    </div>
  );
}

function RivalCard({ state: s, act, i, look, see, plan, offer }: Order & { i: number; look: (manor: number) => void; see: (node: number, band?: number) => void; plan: () => void; offer: Asks }) {
  const h = s.realm!.houses[i - 1];
  const who = houseOf(h.key);
  const x = s.rivals!.seats[i];
  const d = h.dale;
  const rows = standingOf(s);
  const at = rows.findIndex(r => r.house === i);
  const tie = between(s, i);
  const l = manorsOf(s);
  const theirs = l.manors.filter(m => s.realm!.owner[m.id] === i && cannotPass(s, m.id, i, 0) === null);
  if (x.failed) return <section className="bb-house"><h3>{who.name}</h3><p>{tie.text}</p></section>;
  return (
    <section className="bb-house" aria-labelledby={`house-${i}`} data-testid={`house-${h.key}`}>
      <h3 id={`house-${i}`}><SideMark side={i} size={16} /> {who.name} <span className="bb-soft">of {who.seat}</span></h3>
      <p className="bb-soft">{x.name ? `Played by ${x.name}.` : x.left ? 'Left to the computer, and it cannot win.' : 'The computer plays it.'}</p>
      <p>{rows[at].in ? `${placed(rows, at)} in the match. ` : ''}{upper(an(tierName(d.tier).toLowerCase()))} of {many(homesIn(d), 'household')} on {many(rows[at].manors, 'manor')}, worth {money(rows[at].land)}. Percy thinks {standingWith(s, i)} of them{s.rivals!.heard[i] > s.tick ? `, and hears nobody against them before ${yearOf(s.rivals!.heard[i])}` : ''}.</p>
      {!feudOf(s, 0, i) && <p className="bb-why" data-tone={tie.tone}>{tie.text}</p>}
      <div className="bb-row">
        {!s.rivals!.over && <Button size="small" tone="primary" onClick={() => offer({ house: i })} data-testid={`offer-${i}`}>Make an offer</Button>}
        <Button size="small" onClick={() => look(l.of[d.buildings[0]?.node ?? 0])}>Show me</Button>
      </div>
      {theirs.length > 0 && <><p className="bb-soft">Of theirs, lying against yours:</p><ul className="bb-lines">{theirs.map(m => <li key={m.id}><button type="button" onClick={() => look(m.id)}>{m.name}, worth {money(landWorth(s, m.id))} with what stands on it</button></li>)}</ul></>}
      {!s.rivals!.over && <Feud state={s} act={act} i={i} look={see} plan={plan} offer={offer} />}
    </section>
  );
}

export function MatchValley({ state: s, act, look, see, call, offer }: Order & { /** Open the levy, in the Guard panel. */ call: () => void; look: (manor: number) => void; see: (node: number, band?: number, stay?: boolean) => void; offer: Asks }) {
  // Planning a raid takes the panel over until it is ordered or thought better of.
  const [against, setAgainst] = useState<number | null>(null);
  const r = s.realm!;
  const l = manorsOf(s);
  if (against !== null && !s.rivals!.seats[against].failed) return <RaidPlan state={s} act={act} house={against} back={() => setAgainst(null)} look={n => see(n, undefined, true)} call={call} />;
  const near = l.manors.filter(m => r.owner[m.id] < 0 && borders(l, s.holds!, m.id));
  const forSale = near.filter(m => r.sale.some(x => x.manor === m.id));
  const waste = near.filter(m => r.owner[m.id] === WASTE && !r.walling.some(w => w.manor === m.id));
  const estates = l.manors.filter(m => r.owner[m.id] > 0 && s.rivals!.seats[r.owner[m.id]].failed && borders(l, s.holds!, m.id));
  const go = (id: number, text: string) => <li key={`${id}${text}`}><button type="button" onClick={() => look(id)}>{text}</button></li>;
  const inHand = [
    ...allSuits(s).map(x => go(x.manor, `${x.by === 0 ? 'Your suit' : `The suit of ${houseName(s, x.by)}`}${x.against === 0 ? ' against you' : x.by === 0 ? '' : ` against ${houseName(s, x.against)}`} for ${worthOf(s, x.manor)}: ${x.heard} of ${SUIT_TERMS} hearings, ${oddsOf(s, x)} in 100`)),
    ...r.walling.map(w => go(w.manor, `${w.by === 0 ? 'Walling' : `${Name(s, w.by)} is walling`} in ${worthOf(s, w.manor)}, until ${yearOf(w.until)}`)),
    ...allLeases(s).map(x => go(x.manor, `${worthOf(s, x.manor)}, leased of ${houseName(s, x.of)} by ${houseName(s, x.to ?? 0)} until ${yearOf(x.until)}, ${money(x.rent)} a year`)),
  ];
  const gift = refusal(s, { type: 'GIFT', house: -1, good: null, n: 480 });
  return (
    <>
      <h2 id="valley-title">The valley</h2>
      <h3>Land to be had</h3>
      <ul className="bb-lines" data-testid="land-near">
        {forSale.map(m => go(m.id, `${worthOf(s, m.id)}: for sale at ${money(priceOf(s, m.id))}`))}
        {estates.map(m => go(m.id, `${worthOf(s, m.id)}: to be bought of the estate`))}
        {waste.map(m => go(m.id, `${worthOf(s, m.id)}: waste, to wall in for ${WALL_STONE} stone and ${money(wallFee(s, m.id))}`))}
        {forSale.length + waste.length + estates.length === 0 && <li>Nothing is to be had just now but from the other houses.</li>}
      </ul>
      {inHand.length > 0 && <><h3>In hand</h3><ul className="bb-lines" data-testid="in-hand">{inHand}</ul></>}
      <h3>Percy, the great lord</h3>
      <p>He thinks <b>{standingWith(s, 0)}</b> of you, of 100. It counts in his court, and where he judges a feud, against whatever he thinks of the other house. It rises each Michaelmas that the king’s tax is paid in full, and faster with a fine church.{s.rivals!.heard[0] > s.tick ? ` You have lately answered a suit, and he hears nobody else against you before ${yearOf(s.rivals!.heard[0])}.` : ''}</p>
      <div className="bb-row">
        {[480, 2400].map(n => { const a: GameAction = { type: 'GIFT', house: -1, good: null, n }; return <Button key={n} size="small" disabled={refusal(s, a) !== null} onClick={() => act(a)}>Send him {money(n)}, +{giftBuys(n, true)}</Button>; })}
      </div>
      {gift !== null && <p className="bb-soft">{gift}</p>}
      {[1, 2, 3].map(i => <RivalCard key={i} state={s} act={act} i={i} look={look} see={see} plan={() => setAgainst(i)} offer={offer} />)}
    </>
  );
}
