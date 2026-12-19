/**
 * The Ledger tab: profit and loss by ship, train and warehouse (this year, last year or the whole
 * game) and by city, the totals, the balance sheet as it stands, and net worth over time against
 * the rivals. Every figure comes from sim/ledger.ts `ledgerView`, a pure read of the state.
 */
import { useMemo, useState } from 'react';
import { CITY, yearOf } from '../sim/content';
import { ledgerView, type RouteRow } from '../sim/ledger';
import type { GameState, HouseId } from '../sim/types';
import { netWorth } from '../sim/world';
import { UI } from '../theme';
import { Icon, hasIcon } from './icons';
import { Empty, SOFT, Section, Stat, Title, d, num } from './ui';
import { WorthChart, worthPoints } from './WorthChart';
import { RecentSales } from './TradePanel';

type Period = 'current' | 'last' | 'lifetime';

const money = (n: number) => num(n);
const tone = (n: number) => (n < 0 ? UI.bad : n > 0 ? UI.good : UI.text);

export function LedgerPanel({ s, onSelectUnit, onSelectCity }: { s: GameState; onSelectUnit: (id: string) => void; onSelectCity: (id: string) => void }) {
  const [pick, setPeriod] = useState<Period>('current');
  const view = useMemo(() => ledgerView(s), [s]);
  // In the first year there is no last year: the choice appears once there is one.
  const hasLast = view.year > yearOf(0);
  const period: Period = pick === 'last' && !hasLast ? 'current' : pick;
  const rows = view.routes[period];
  const totals = period === 'last' ? view.totals.last : view.totals[period];
  const cities = period === 'lifetime' ? null : view.cities[period];
  const b = view.balance;
  const names = Object.fromEntries((['player', 'stpol', 'doria', 'vatachino', 'medici'] as HouseId[]).map(id => [id, s.houses[id].name])) as Record<HouseId, string>;
  const points = useMemo(() => worthPoints(view.series, {
    day: s.day,
    worth: { player: netWorth(s, 'player'), ...Object.fromEntries(view.rivals.map(r => [r.id, r.worth])) } as Record<HouseId, number>,
  }), [view, s]);
  const label: Record<Period, string> = { current: String(view.year), last: String(view.year - 1), lifetime: 'Whole game' };

  return (
    <div>
      <Title icon="ledger">Ledger</Title>
      <p style={SOFT}>What each ship, train, warehouse and workshop has made: sales, less what it bought, less its running costs (wages, guards, fees and repairs).</p>

      <div className="hn-filters" role="group" aria-label="Period">
        {(hasLast ? ['current', 'last', 'lifetime'] as Period[] : ['current', 'lifetime'] as Period[]).map(p => (
          <button key={p} type="button" className="kit-btn kit-btn--small nr-btn hn-filter" aria-pressed={period === p} onClick={() => setPeriod(p)}>
            {p === 'current' ? `This year (${view.year})` : p === 'last' ? `Last year (${view.year - 1})` : 'Whole game'}
          </button>
        ))}
      </div>

      <Section title={period === 'lifetime' ? 'Trade, whole game' : `Trade, ${label[period]}`} icon="ducats">
        {totals ? (
          <div className="hn-card" id="hn-ledger-totals" style={{ marginBottom: '0.6rem' }}>
            <Stat label="Sold for" value={d(totals.sold)} />
            <Stat label="Bought for" value={d(totals.bought)} />
            <Stat label="Running costs" value={d(totals.running)} />
            <Stat label="Profit" value={d(totals.profit)} tone={totals.profit < 0 ? 'bad' : totals.profit > 0 ? 'good' : undefined} />
          </div>
        ) : <Empty>No books were kept for {view.year - 1}.</Empty>}
        {rows.length === 0 ? <Empty>No trade entered for this period.</Empty> : (
          <div className="hn-table-wrap">
            <table className="hn-table hn-ledger-table">
              <caption className="kit-sr-only">Profit by ship, train, warehouse and workshop, {label[period]}, in ducats</caption>
              <thead>
                <tr>
                  <th scope="col">Ship, train or building</th>
                  <th scope="col" className="num">Sold for</th>
                  <th scope="col" className="num">Bought for</th>
                  <th scope="col" className="num">Running costs</th>
                  <th scope="col" className="num">Profit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => <RouteLine key={r.key} r={r} onSelectUnit={onSelectUnit} onSelectCity={onSelectCity} />)}
              </tbody>
            </table>
          </div>
        )}
        {(() => {
          const passed = rows.reduce((n, r) => n + r.transferIn, 0);
          return passed > 0 ? (
            <p style={SOFT} id="hn-ledger-transfers">
              Goods passed between your own lines (cloth from a workshop or warehouse into a train, say) count as sold by
              the one and bought by the other, at their value then: {d(passed)} this period. The totals above count the
              market only, so the lines' Sold and Bought columns each come to the totals plus that; their profits add up
              to the total profit.
            </p>
          ) : null;
        })()}
        <p style={SOFT}>Figures in ducats. Goods still in a hold count as bought until they are sold.</p>
      </Section>

      <RecentSales s={s} onSelectUnit={onSelectUnit} />

      <Section title="By city" icon="city">
        {cities === null ? <Empty>City figures are kept for this year and last; choose one above.</Empty>
          : cities.length === 0 ? <Empty>No trade in any city for this period.</Empty> : (
            <div className="hn-table-wrap">
              <table className="hn-table hn-ledger-table">
                <caption className="kit-sr-only">Buying and selling by city, {label[period]}, in ducats</caption>
                <thead>
                  <tr>
                    <th scope="col">City</th>
                    <th scope="col" className="num">Sold there</th>
                    <th scope="col" className="num">Bought there</th>
                    <th scope="col" className="num">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {cities.map(c => (
                    <tr key={c.city}>
                      <th scope="row">
                        <button type="button" className="hn-linkbtn" onClick={() => onSelectCity(c.city)}>{c.name}</button>
                      </th>
                      <td className="num">{money(c.sold)}</td>
                      <td className="num">{money(c.bought)}</td>
                      <td className="num" style={{ color: tone(c.net), fontWeight: 700 }}>{money(c.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Section>

      <Section title="What the house is worth today" icon="worth">
        <div className="hn-card">
          <Stat label="Cash" icon="ducats" value={d(b.cash)} tone={b.cash < 0 ? 'bad' : undefined} />
          <Stat label="Goods in holds and warehouses" icon="cloth" value={d(b.goods)} />
          <Stat label="Buildings" icon="agency" value={d(b.buildings)} />
          <Stat label="Ships, trains and agents" icon="cog" value={d(b.fleet)} />
          <Stat label="Companies" icon="company" value={d(b.companies)} />
          {b.loans > 0 && <Stat label="Lent to princes" icon="standing" value={d(b.loans)} />}
          <Stat label="Less owed to the Medici" icon="debt" value={b.debt > 0 ? `− ${d(b.debt)}` : d(0)} tone={b.debt > 0 ? 'warn' : undefined} />
          <div className="hn-total-line"><Stat label={<strong>Net worth</strong>} icon="worth" value={<strong>{d(b.worth)}</strong>} /></div>
        </div>
        <p style={SOFT}>Goods at four fifths of their usual price, buildings at three fifths of their cost, ships and trains at half.</p>
      </Section>

      <Section title="Net worth over time" icon="rivals">
        <WorthChart points={points} names={names} />
      </Section>
    </div>
  );
}

function RouteLine({ r, onSelectUnit, onSelectCity }: { r: RouteRow; onSelectUnit: (id: string) => void; onSelectCity: (id: string) => void }) {
  const icon = r.kind === 'warehouse' ? 'agency' : hasIcon(r.kind) ? r.kind : 'mule';
  const name = r.kind === 'warehouse' ? `Warehouse, ${CITY[r.city ?? '']?.name ?? r.city}` : r.name;
  // A workshop's line names its city in its own name; its key is `ws:<city>`.
  const place = r.city ?? (r.kind === 'workshop' && r.key.startsWith('ws:') ? r.key.slice(3) : null);
  const click = r.unitId && r.active ? () => onSelectUnit(r.unitId!) : place && CITY[place] ? () => onSelectCity(place) : null;
  const passed = [r.transferIn > 0 ? `${num(r.transferIn)} in from your own lines` : '', r.transferOut > 0 ? `${num(r.transferOut)} out to them` : '']
    .filter(Boolean).join(', ');
  return (
    <tr className={r.active ? undefined : 'is-gone'} id={r.unitId ? `hn-ledger-row-${r.unitId}` : undefined}>
      <th scope="row">
        <span className="hn-ledger-name">
          <Icon name={icon} size={16} />
          {click ? <button type="button" className="hn-linkbtn" onClick={click}>{name}</button> : <span>{name}</span>}
        </span>
        <span className="hn-ledger-sub">{r.trips ? `${r.trips} trip${r.trips === 1 ? '' : 's'}, ` : ''}{num(r.qtySold)} bales sold{r.active ? '' : ', gone'}{passed ? `; ${passed}` : ''}</span>
      </th>
      <td className="num">{money(r.sold)}</td>
      <td className="num">{money(r.bought)}</td>
      <td className="num">{money(r.running)}</td>
      <td className="num" style={{ color: tone(r.profit), fontWeight: 700 }}>{money(r.profit)}</td>
    </tr>
  );
}
