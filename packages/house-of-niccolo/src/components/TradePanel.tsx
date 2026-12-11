/**
 * Trading, made to flow: a city's market with the best market elsewhere for each good, the best
 * loads to carry from here with one-press "buy and send", what a hold carries and what it would
 * fetch here and where it fetches most, "make this a route" after a run, a route's profit a loop,
 * and a toast saying whether each sale paid. Every figure is a pure read of the state
 * (`sim/trades.ts`, `sim/ledger.ts`); every order still goes through `act`, so the reducer's own
 * refusals stand, shown as visible text.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { purse } from '../sim/actions';
import { CITY, GOOD, UNIT, shortDate } from '../sim/content';
import { affordable, buyCost, spread } from '../sim/market';
import {
  cargoRows, ideasForUnit, marketRows, producedByHouse, routeEstimate, routeFromSale, type TradeIdea,
} from '../sim/trades';
import type { CityId, GameAction, GameState, GoodId, RouteStop, SaleRecord, Unit } from '../sim/types';
import { building, cargoTotal, warehouse, warehouseCap } from '../sim/world';
import { UI } from '../theme';
import { Icon } from './icons';
import { Bar, Btn, Empty, GoodName, SOFT, Section, d, num } from './ui';

interface Props {
  s: GameState;
  act: (a: GameAction) => void;
  why: (a: GameAction) => string | null;
}

const cityName = (c: CityId) => CITY[c]?.name ?? c;
const lower = (g: GoodId) => GOOD[g].name.toLowerCase();
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
/** "+60 d" or "−12 d", for a profit. */
export const signed = (n: number) => `${n >= 0 ? '+' : '−'}${d(Math.abs(n))}`;
const toneOf = (n: number) => (n > 0.5 ? UI.good : n < -0.5 ? UI.bad : UI.text);

/** One sale's words: "The Bruges road sold 10 cloth in Calais for 286 d: profit 60 d." */
export function saleText(r: SaleRecord): string {
  const p = r.got - r.cost;
  const verdict = Math.abs(p) < 0.5 ? 'it broke even' : p > 0 ? `profit ${d(p)}` : `a loss of ${d(-p)}`;
  return `${r.name} sold ${r.qty} ${lower(r.good)} in ${cityName(r.city)} for ${d(r.got)}: ${verdict}${r.est ? ' (some of it made by your works, at its worth there)' : ''}.`;
}

/**
 * Tells `notify` of each sale made by hand (a train or ship off a route, or the warehouse) since the
 * screen opened, in one line per batch. Sales a route makes go to the Ledger's recent sales only, or
 * a busy house would toast every few seconds.
 */
export function useSaleNews(s: GameState | null, notify: (text: string) => void): void {
  const seen = useRef<{ id: string; n: number } | null>(null);
  const sales = s?.ledger?.sales;
  const top = sales?.length ? sales[sales.length - 1].n : 0;
  useEffect(() => {
    if (!s) return;
    if (!seen.current || seen.current.id !== s.id) {
      seen.current = { id: s.id, n: top };
      return;
    }
    if (top <= seen.current.n) {
      seen.current.n = Math.min(seen.current.n, top);
      return;
    }
    const fresh = (sales ?? []).filter(r => r.n > seen.current!.n);
    seen.current.n = top;
    const manual = fresh.filter(r => !r.unitId || !s.units.find(u => u.id === r.unitId)?.route);
    if (!manual.length) return;
    if (manual.length === 1) { notify(saleText(manual[0])); return; }
    const got = manual.reduce((a, r) => a + r.got, 0);
    const profit = manual.reduce((a, r) => a + r.got - r.cost, 0);
    const where = [...new Set(manual.map(r => cityName(r.city)))].join(', ');
    notify(`Sold ${manual.map(r => `${r.qty} ${lower(r.good)}`).join(', ')} in ${where} for ${d(got)}: ${profit >= 0 ? `profit ${d(profit)}` : `a loss of ${d(-profit)}`}.`);
  }, [s, top, sales, notify]);
}

// ---------------------------------------------------------------------------------------------
// The market

type Lot = number | 'fill';

/** The loads a Buy press takes: the lot, or as many as fit, can be paid for and are on the market. */
function buyQty(s: GameState, city: CityId, good: GoodId, lot: Lot, room: number): number {
  const e = s.cities[city].market[good];
  if (!e) return 0;
  if (lot !== 'fill') return lot;
  return affordable(e, purse(s), spread(s, 'player', city), Math.max(0, room));
}

export function MarketSection({ s, act, why, cityId, open, onHold }: Props & {
  cityId: CityId;
  open: boolean;
  /** Told what "Deal from" names ('' for the warehouse), for the guided tour. */
  onHold?: (h: { city: string; id: string } | null) => void;
}) {
  const cs = s.cities[cityId];
  const mineHere = s.units.filter(u => u.at === cityId && u.owner === 'player' && UNIT[u.kind].capacity > 0);
  const hasAgency = !!building(s, 'player', cityId, 'agency');
  // A train or ship standing here is what a newcomer means to deal with, so it is chosen first; the
  // warehouse (where there is an agency) is the other choice. `choice` is null until one is made.
  const [pick, setPick] = useState<{ city: CityId; id: string } | null>(null);
  const choice = pick && pick.city === cityId && (pick.id === '' ? hasAgency : mineHere.some(u => u.id === pick.id)) ? pick.id : null;
  const unit = choice === null ? mineHere[0] : choice ? mineHere.find(u => u.id === choice) : undefined;
  const unitId = unit ? unit.id : null;
  useEffect(() => { onHold?.({ city: cityId, id: unitId ?? '' }); }, [onHold, cityId, unitId]);
  useEffect(() => () => onHold?.(null), [onHold]);
  const [lot, setLot] = useState<Lot>(10);
  const [note, setNote] = useState<{ text: string; n: number; city: CityId } | null>(null);
  const rows = useMemo(() => marketRows(s, cityId, unit?.kind ?? 'mule', unit ? UNIT[unit.kind].capacity : 10), [s, cityId, unit]);
  const made = useMemo(() => producedByHouse(s), [s]);

  const hold = unit ? unit.cargo : warehouse(s, 'player', cityId)?.goods ?? {};
  const cap = unit ? UNIT[unit.kind].capacity : warehouseCap(s, 'player', cityId);
  const room = cap - cargoTotal(hold);
  const sp = spread(s, 'player', cityId);
  const canDeal = open && (!!unit || hasAgency);
  const holds = [
    ...mineHere.map(u => ({ id: u.id, label: `${u.name} (${cargoTotal(u.cargo)}/${UNIT[u.kind].capacity})` })),
    ...(hasAgency ? [{ id: '', label: `Warehouse (${cargoTotal(warehouse(s, 'player', cityId)?.goods ?? {})}/${warehouseCap(s, 'player', cityId)})` }] : []),
  ];
  const say = (text: string) => setNote(n => ({ text, n: (n?.n ?? 0) + 1, city: cityId }));
  const buy = (good: GoodId, qty: number) => {
    const a: GameAction = { type: 'BUY', unitId, city: cityId, good, qty };
    if (why(a)) { act(a); return; }
    const e = cs.market[good]!;
    say(`Bought ${qty} ${lower(good)} for ${d(buyCost(e, qty, sp))} into ${unit ? unit.name : 'the warehouse'}.`);
    act(a);
  };
  const sellable = (Object.keys(hold) as GoodId[]).filter(g => (hold[g] ?? 0) > 0 && cs.market[g]);

  return (
    <Section title="Market" icon="ducats" right={<span style={{ ...SOFT, margin: 0, whiteSpace: 'nowrap' }}>spread {num(sp * 100, 1)}%</span>}>
      {canDeal && (
        <div className="hn-deal-bar">
          <div className="hn-row">
            <label style={{ fontSize: '0.84rem', color: UI.textSoft }} htmlFor="hn-hold">Deal from</label>
            <select id="hn-hold" className="kit-input hn-select" value={unitId ?? ''} onChange={e => setPick({ city: cityId, id: e.target.value })}>
              {holds.map(h => <option key={h.id} value={h.id}>{h.label}</option>)}
            </select>
          </div>
          <div className="hn-hold-line" id="hn-hold-line">
            <span>{unit ? `${unit.name} carries` : 'The warehouse holds'} <b>{cargoTotal(hold)} of {cap}</b>; room for {Math.max(0, room)}.</span>
            <span>You can spend <b>{d(purse(s))}</b>.</span>
          </div>
          <Bar have={cargoTotal(hold)} need={cap} />
          <div className="hn-row hn-lot" role="group" aria-label="Loads to deal at a press">
            <span style={{ fontSize: '0.84rem', color: UI.textSoft }}>Deal</span>
            <Btn tone="quiet" aria-label="Fewer at a time" disabled={lot === 'fill' || lot <= 1} onClick={() => setLot(l => (l === 'fill' ? 10 : Math.max(1, l - (l > 10 ? 10 : l > 1 ? 1 : 0))))}>−</Btn>
            <span className="hn-lot-n" aria-live="polite">{lot === 'fill' ? 'as many as fit' : `${lot} at a time`}</span>
            <Btn tone="quiet" aria-label="More at a time" onClick={() => setLot(l => (l === 'fill' ? 10 : Math.min(500, l < 10 ? l + 1 : l + 10)))}>+</Btn>
            <Btn id="hn-lot-fill" tone={lot === 'fill' ? 'primary' : 'quiet'} aria-pressed={lot === 'fill'} onClick={() => setLot(l => (l === 'fill' ? 10 : 'fill'))}>Fill</Btn>
          </div>
          {note && note.city === cityId && <p className="hn-deal-note" role="status" key={note.n}>{note.text}</p>}
        </div>
      )}
      {open && !canDeal && <p style={SOFT}>To deal here, bring a ship or mule train, or open an agency for a warehouse.</p>}

      {unit && sellable.length > 0 && <SellHere s={s} act={act} why={why} u={unit} city={cityId} goods={sellable} />}
      {unit && room > 0 && <Ideas s={s} act={act} why={why} u={unit} say={say} />}

      <div className="hn-table-wrap">
        <table className="hn-table hn-market">
          <caption className="kit-sr-only">The market of {cityName(cityId)}, in ducats a load, best opportunity first</caption>
          <thead>
            <tr>
              <th>Good</th>
              <th className="num">Buy</th>
              <th className="num">Sell</th>
              <th className="hn-col-best">Best market</th>
              {canDeal && <th><span className="kit-sr-only">Deal</span></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const g = r.good;
              const held = hold[g] ?? 0;
              const q = buyQty(s, cityId, g, lot, room);
              const sq = lot === 'fill' ? held : Math.min(lot, held) || lot;
              const buyA: GameAction = { type: 'BUY', unitId, city: cityId, good: g, qty: Math.max(1, q) };
              const sellA: GameAction = { type: 'SELL', unitId, city: cityId, good: g, qty: Math.max(1, sq) };
              const ours = made[g];
              const costNow = Number.isFinite(r.buy) && q > 0 && q <= r.stock ? buyCost(cs.market[g]!, q, sp) : null;
              return (
                <tr key={g}>
                  <td>
                    <GoodName good={g} />
                    <span className="hn-good-sub">
                      {r.stock} in stock{canDeal && held > 0 && <>, <b className="hn-held">{held} held</b></>}
                      {ours && <span className="hn-tag" title={`Made by your works at ${ours.map(cityName).join(', ')}`}>your works</span>}
                    </span>
                  </td>
                  <td className="num">{Number.isFinite(r.buy) ? num(r.buy) : '–'}</td>
                  <td className="num">{num(r.sell)}</td>
                  <td className="hn-col-best">
                    {r.best ? (
                      <span className="hn-best">
                        <span>{cityName(r.best.city)} {num(r.best.each)}</span>
                        <span className="hn-best-sub" style={{ color: UI.good }}>+{num(r.margin, r.margin < 10 ? 1 : 0)} · {days(r.best.days)}</span>
                      </span>
                    ) : <span style={{ color: UI.textSoft }} aria-label="No market pays more">–</span>}
                  </td>
                  {canDeal && (
                    <td className="hn-deal">
                      <button type="button" id={`hn-buy-${g}`} className="kit-btn kit-btn--small nr-btn" disabled={q <= 0 || !!why(buyA)}
                        title={why(buyA) ?? (costNow !== null ? `Buy ${q} for ${d(costNow)}` : `Buy ${q}`)}
                        aria-label={`Buy ${q} ${GOOD[g].name}${costNow !== null ? ` for ${d(costNow)}` : ''}`} onClick={() => buy(g, q)}>Buy {q > 0 ? q : ''}</button>{' '}
                      <button type="button" id={`hn-sell-${g}`} className="kit-btn kit-btn--small nr-btn" disabled={!!why(sellA)} title={why(sellA) ?? `Sell ${sellA.qty}`}
                        aria-label={held ? `Sell ${Math.min(sellA.qty, held)} ${GOOD[g].name}` : `Sell ${GOOD[g].name}`} onClick={() => act(sellA)}>Sell</button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p style={{ ...SOFT, marginTop: '0.35rem' }}>
        Today&apos;s prices a load, spread included; every market&apos;s prices are known to the house. &ldquo;Best market&rdquo; is
        the open city where a {unit ? `${UNIT[unit.kind].name.toLowerCase()}'s` : 'mule train\'s'} load bought here earns most a day on the road, what it pays a load over
        the price here, and how far it is. Prices move as you deal and drift back by the day.
      </p>
    </Section>
  );
}

/** What a unit standing here could sell, against what it paid, with one press to sell it all. */
function SellHere({ s, act, why, u, city, goods }: Props & { u: Unit; city: CityId; goods: GoodId[] }) {
  const rows = cargoRows(s, u).filter(r => goods.includes(r.good) && r.here !== null);
  if (!rows.length) return null;
  const got = rows.reduce((a, r) => a + (r.here ?? 0), 0);
  const known = rows.every(r => r.each !== null);
  const cost = rows.reduce((a, r) => a + (r.each ?? 0) * r.qty, 0);
  const sells: GameAction[] = rows.map(r => ({ type: 'SELL', unitId: u.id, city, good: r.good, qty: r.qty }));
  const reason = sells.map(why).find(Boolean) ?? null;
  return (
    <div className="hn-card hn-sellhere" id="hn-sellhere">
      <div className="hn-sellhere-text">
        <b>{u.name}</b> carries {rows.map(r => `${r.qty} ${lower(r.good)}`).join(', ')}. Sold here {rows.length > 1 ? 'they fetch' : 'it fetches'} <b>{d(got)}</b>
        {known && <> against <b>{d(cost)}</b> paid: <b style={{ color: toneOf(got - cost) }}>{signed(got - cost)}</b></>}.
        {rows.map(r => r.best && r.best.city !== city && r.best.net > (r.here ?? 0) + 1 ? (
          <span key={r.good} className="hn-soft-line">{cityName(r.best.city)} would pay {d(r.best.proceeds)} for the {lower(r.good)}, {days(r.best.days)} off.</span>
        ) : null)}
      </div>
      <Btn id="hn-sell-all" tone="primary" disabled={!!reason} disabledReason={reason ?? undefined} onClick={() => sells.forEach(act)}>
        Sell {rows.length > 1 ? 'it all' : `${rows[0].qty} ${lower(rows[0].good)}`} here
      </Btn>
    </div>
  );
}

/** The best loads a unit could carry from where it stands, each with one press to buy and send. */
function Ideas({ s, act, why, u, say, heading = true }: Props & { u: Unit; say?: (text: string) => void; heading?: boolean }) {
  // Loads that earn under a ducat a day on the road are not worth a newcomer's train.
  const ideas = useMemo(() => ideasForUnit(s, u, 3).filter(t => t.perDay >= 1), [s, u]);
  const room = UNIT[u.kind].capacity - cargoTotal(u.cargo);
  if (!u.at || room <= 0) return null;
  return (
    <div className="hn-ideas" id="hn-ideas">
      {heading && <div className="hn-ideas-head"><Icon name="sendto" size={16} />Best loads for {u.name} from here</div>}
      {ideas.length === 0 && <Empty>Nothing bought here fetches more anywhere {u.name} can reach today, after the road. Try another city, or wait for prices to move.</Empty>}
      {ideas.map((t, i) => <IdeaCard key={t.good} act={act} why={why} u={u} t={t} i={i} say={say} />)}
    </div>
  );
}

function IdeaCard({ act, why, u, t, i, say }: Omit<Props, 's'> & { u: Unit; t: TradeIdea; i: number; say?: (text: string) => void }) {
  const buyA: GameAction = { type: 'BUY', unitId: u.id, city: t.from, good: t.good, qty: t.qty };
  const moveA: GameAction = { type: 'MOVE', unitId: u.id, to: t.to };
  const reason = why(buyA) ?? (u.route ? `${u.name} is on a trade route: clear it first.` : null);
  return (
    <div className="hn-card hn-idea">
      <div className="hn-idea-head">
        <GoodName good={t.good} />
        <span aria-hidden>→</span>
        <span className="hn-city-chip"><Icon name="city" size={16} />{cityName(t.to)}</span>
        <span className="hn-idea-days">{days(t.days)}</span>
      </div>
      <div className="hn-idea-figs">
        {t.qty} loads cost {d(t.cost)} here and fetch about {d(t.proceeds)} there; the road costs {d(t.travel)}.{' '}
        <b style={{ color: toneOf(t.profit) }}>Profit about {d(t.profit)}</b> ({num(t.perDay)} a day).
      </div>
      <Btn id={`hn-idea-${i}`} tone={i === 0 ? 'primary' : 'default'} disabled={!!reason} disabledReason={reason ?? undefined}
        onClick={() => {
          act(buyA);
          act(moveA);
          say?.(`Bought ${t.qty} ${lower(t.good)} for about ${d(t.cost)}; ${u.name} sets out for ${cityName(t.to)}, ${days(t.days)} away. Set the clock running to see it go.`);
        }}>
        Buy {t.qty} and send to {cityName(t.to)}
      </Btn>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// A unit's hold

/** A trading unit's hold: what it carries, what it cost, what it fetches, where to take it. */
export function HoldSection({ s, act, why, u }: Props & { u: Unit }) {
  const def = UNIT[u.kind];
  const rows = useMemo(() => cargoRows(s, u), [s, u]);
  const total = cargoTotal(u.cargo);
  const dest = u.at ? null : u.path.length ? u.path[u.path.length - 1] : u.to;
  return (
    <Section title="Hold" icon="spices" right={<span className="hn-hold-count">{total} of {def.capacity}</span>}>
      <div style={{ margin: '0 0 0.45rem' }}><Bar have={total} need={def.capacity} /></div>
      {rows.length === 0 && <p style={SOFT}>Empty: room for {def.capacity} loads.</p>}
      {rows.map(r => {
        const here = u.at && r.here !== null;
        const paid = r.each !== null ? r.each * r.qty : null;
        const sellA: GameAction | null = u.at ? { type: 'SELL', unitId: u.id, city: u.at, good: r.good, qty: r.qty } : null;
        const goA: GameAction | null = r.best && r.best.city !== u.at && r.best.city !== dest ? { type: 'MOVE', unitId: u.id, to: r.best.city } : null;
        const atDest = dest && r.best?.city === dest;
        return (
          <div key={r.good} className="hn-card hn-cargo">
            <div className="hn-cargo-head">
              <span className="hn-cargo-name"><b>{r.qty}</b> <GoodName good={r.good} lower /></span>
              <span className="hn-cargo-paid">{paid !== null ? `paid ${d(paid)} (${num(r.each!, 1)} a load)` : 'cost not known'}</span>
            </div>
            {here && (
              <div className="hn-cargo-line">
                Here in {cityName(u.at!)}: <b>{d(r.here!)}</b>
                {paid !== null && <b style={{ color: toneOf(r.here! - paid) }}> {signed(r.here! - paid)}</b>}
              </div>
            )}
            {r.best && r.best.city !== u.at && (
              <div className="hn-cargo-line">
                {atDest ? 'Where it is bound,' : 'Best:'} {cityName(r.best.city)} pays <b>{d(r.best.proceeds)}</b>, {days(r.best.days)} {u.at ? 'off' : 'from its next stop'}
                {paid !== null && <b style={{ color: toneOf(r.best.net - paid) }}> {signed(r.best.net - paid)} after the road</b>}
              </div>
            )}
            {(sellA || goA) && !u.route && (
              <div className="hn-row" style={{ marginTop: '0.3rem' }}>
                {sellA && here && <Btn disabled={!!why(sellA)} disabledReason={why(sellA) ?? undefined} onClick={() => act(sellA)}>Sell {r.qty} here</Btn>}
                {goA && <Btn disabled={!!why(goA)} disabledReason={why(goA) ?? undefined} onClick={() => act(goA)}><Icon name="sendto" size={16} />Send to {cityName(r.best!.city)}</Btn>}
              </div>
            )}
          </div>
        );
      })}
      {u.at && rows.length === 0 && !u.route && <Ideas s={s} act={act} why={why} u={u} />}
      {!u.route && <MakeRoute s={s} act={act} why={why} u={u} />}
    </Section>
  );
}

/** After a run by hand: offer the same round trip as a trade route, with its profit a loop. */
function MakeRoute({ s, act, why, u }: Props & { u: Unit }) {
  const last = [...(s.ledger?.sales ?? [])].reverse().find(r => r.unitId === u.id);
  const stops = last ? routeFromSale(s, u.kind, last.from, last.city, last.good) : null;
  const est = useMemo(() => (stops ? routeEstimate(s, u.kind, stops, u.guards) : null), [s, u.kind, u.guards, stops && JSON.stringify(stops)]);
  if (!last || !stops || !last.from) return null;
  const a: GameAction = { type: 'SET_ROUTE', unitId: u.id, route: { stops, next: 0 } };
  const reason = why(a);
  const p = last.got - last.cost;
  return (
    <div className="hn-card hn-makeroute" id="hn-makeroute">
      <div>
        Last run ({shortDate(last.day)}): {last.qty} {lower(last.good)} bought in {cityName(last.from)}, sold in {cityName(last.city)} for {d(last.got)},{' '}
        <b style={{ color: toneOf(p) }}>{p >= 0 ? `profit ${d(p)}` : `a loss of ${d(-p)}`}</b>.
      </div>
      <div style={{ margin: '0.25rem 0 0.4rem' }}>
        As a trade route {u.name} would do it by itself, for ever: buy up to {UNIT[u.kind].capacity} {lower(last.good)} in {cityName(last.from)} (never dearer
        than {cityName(last.city)} pays) and sell it in {cityName(last.city)}
        {stops[1].buy[0] ? `, then carry ${lower(stops[1].buy[0].good)} back to sell in ${cityName(last.from)}` : ''}.
        {est && <> At today&apos;s prices a loop takes {days(est.days)} and earns <b style={{ color: toneOf(est.profit) }}>about {d(est.profit)}</b>.</>}
      </div>
      <Btn id="hn-make-route" tone="primary" disabled={!!reason} disabledReason={reason ?? undefined} onClick={() => act(a)}>Make this a trade route</Btn>
    </div>
  );
}

/** A route's (or a draft's) profit a loop at today's prices, as one line. */
export function RouteProfit({ s, u, stops }: { s: GameState; u: Unit; stops: RouteStop[] }) {
  const est = useMemo(() => routeEstimate(s, u.kind, stops, u.guards), [s, u.kind, u.guards, stops]);
  if (stops.length < 2) return null;
  if (!est) return <p className="hn-route-est" style={{ color: UI.warn }}>A stop cannot be reached from the one before it.</p>;
  if (!est.legs.length) return <p className="hn-route-est">No good is both bought at one stop and sold at a later one yet, so the loop earns nothing.</p>;
  return (
    <p className="hn-route-est" id="hn-route-est">
      At today&apos;s prices one loop takes {days(est.days)}: {est.legs.map(l => `${l.qty} ${lower(l.good)} ${cityName(l.buyAt)} to ${cityName(l.sellAt)}`).join('; ')}.{' '}
      Bought {d(est.bought)}, sold {d(est.sold)}, road {d(est.travel)}:{' '}
      <b style={{ color: toneOf(est.profit) }}>{est.profit >= 0 ? `about ${d(est.profit)} a loop` : `a loss of about ${d(-est.profit)} a loop`}</b> ({num(est.perDay, 1)} a day).
    </p>
  );
}

/** The house's latest sales for the Ledger: what each fetched against what it cost. */
export function RecentSales({ s, onSelectUnit }: { s: GameState; onSelectUnit: (id: string) => void }) {
  const sales = [...(s.ledger?.sales ?? [])].reverse().slice(0, 12);
  return (
    <Section title="Latest sales" icon="ducats">
      {sales.length === 0 ? <Empty>No sales yet. Each sale shows here with what the goods cost and whether it paid.</Empty> : (
        <div className="hn-table-wrap">
          <table className="hn-table" id="hn-recent-sales">
            <caption className="kit-sr-only">The house's latest sales, newest first, in ducats</caption>
            <thead>
              <tr>
                <th scope="col">Sale</th>
                <th scope="col" className="num">Fetched</th>
                <th scope="col" className="num">Cost</th>
                <th scope="col" className="num">Profit</th>
              </tr>
            </thead>
            <tbody>
              {sales.map(r => {
                const live = r.unitId && s.units.some(u => u.id === r.unitId);
                const p = r.got - r.cost;
                return (
                  <tr key={r.n}>
                    <td>
                      <span className="hn-sale-what">{r.qty} {lower(r.good)} in {cityName(r.city)}{r.from && r.from !== r.city ? ` (from ${cityName(r.from)})` : ''}</span>
                      <span className="hn-sale-who">
                        {shortDate(r.day)},{' '}
                        {live ? <button type="button" className="hn-linkbtn" onClick={() => onSelectUnit(r.unitId!)}>{r.name}</button> : r.name}
                      </span>
                    </td>
                    <td className="num">{num(r.got)}</td>
                    <td className="num">{num(r.cost)}{r.est ? '*' : ''}</td>
                    <td className="num" style={{ color: toneOf(p), fontWeight: 700 }}>{p >= 0 ? '+' : '−'}{num(Math.abs(p))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {sales.some(r => r.est) && <p style={SOFT}>* Some of the goods were made by your works or were aboard before; they are counted at their worth where they were loaded.</p>}
    </Section>
  );
}
