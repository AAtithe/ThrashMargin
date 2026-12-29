/** The manor's own screens: terms and the packmen's orders on the console, and the reeve's account, the one page of paper. */
import { YearReview } from './YearReview';
import { FamilyPanel, Tabs } from './Family';
import { familyWants } from './familywords';
import { useState } from 'react';
import { useDialog } from './dialog';
import { Button } from '../lib/Kit';
import { GoodIcon } from './icons';
import { goodsSeen } from './Panels';
import { TENURES, TENURE_IDS, IN, LINE_NAME, OUT, handsOf, heading, heartWord, kindRentOf, loadsAVisit, meanHeart, nextPackmen, priceOf, reasons, rentOf, roadOpen, wageBill } from '../sim/manor';
import { money } from '../sim/money';
import { inStore } from '../sim/logistics';
import { refusal } from '../sim/orders';
import { GOOD_NAME, RENTS, WAGES, YEAR } from '../sim/rules';
import type { Account, Building, GameAction, GameState, Good, Rent, Wage } from '../sim/types';

const quarter = (tick: number) => ['spring', 'summer', 'autumn', 'winter'][Math.floor((tick % YEAR) / 600)];

function Stepper({ label, value, none, least, onChange }: { label: string; value: number; none: string; least: number; onChange: (n: number) => void }) {
  return (
    <span className="bb-step" role="group" aria-label={label}>
      <Button size="small" aria-label={`${label}: less`} disabled={value <= least} onClick={() => onChange(value - 1)}>−</Button>
      <b>{value <= least ? none : value}</b>
      <Button size="small" aria-label={`${label}: more`} disabled={value >= 99} onClick={() => onChange(value + 1)}>+</Button>
    </span>
  );
}

export function ManorPanel({ state: s, act, first = 'manor' }: { state: GameState; act: (a: GameAction) => void; /** Which half is open to begin with. */ first?: 'manor' | 'family' }) {
  const tenants = TENURE_IDS.map(t => [t, s.buildings.filter(b => b.tenure === t).reduce((n, b) => n + b.homes, 0)] as const);
  const set = (g: Good, sell: number, buy: number) => {
    // The two orders never cross: raising one past the other moves the other along with it.
    const b = sell >= 0 ? Math.min(buy, sell) : buy;
    act({ type: 'TRADE', good: g, sell, buy: b });
  };
  const [tab, setTab] = useState<'manor' | 'family'>(first);
  const tabs = s.family && <Tabs label="What to look at" of={[{ id: 'manor', name: 'The manor' }, { id: 'family', name: 'The family', bad: familyWants(s) }]} at={tab} set={setTab} />;
  if (s.family && tab === 'family') return <><span id="manor-title" className="kit-sr-only">The manor and the family</span>{tabs}<FamilyPanel state={s} act={act} /></>;
  const setBuy = (g: Good, buy: number) => act({ type: 'TRADE', good: g, sell: s.trade[g].sell >= 0 ? Math.max(s.trade[g].sell, buy) : -1, buy });
  return (
    <>
      {tabs}
      <h2 id="manor-title">The manor</h2>
      <p>The strongbox holds <b>{money(s.silver)}</b>. {tenants.filter(([, n]) => n > 0).map(([t, n]) => `${n} ${n === 1 ? TENURES[t].name.toLowerCase() : TENURES[t].many}`).join(', ')}. The dale is {heartWord(meanHeart(s)).toLowerCase()}.</p>
      <h3>Wages</h3>
      <div className="bb-row" role="group" aria-label="Wages">
        {(Object.keys(WAGES) as Wage[]).map(w => <Button key={w} size="small" aria-pressed={s.terms.wage === w} onClick={() => s.terms.wage !== w && act({ type: 'TERMS', wage: w, rent: s.terms.rent })}>{WAGES[w].label}</Button>)}
      </div>
      <p className="bb-soft">{WAGES[s.terms.wage].pence ? `${money(WAGES[s.terms.wage].pence)} a hand each quarter: ${money(wageBill(s))} on the next quarter day.` : 'Nobody is paid, and nobody thanks you for it.'}{s.terms.unpaid ? ' Last quarter the box ran short.' : ''}</p>
      <h3>Rents</h3>
      <div className="bb-row" role="group" aria-label="Rents">
        {(Object.keys(RENTS) as Rent[]).map(r => <Button key={r} size="small" aria-pressed={s.terms.rent === r} onClick={() => s.terms.rent !== r && act({ type: 'TERMS', wage: s.terms.wage, rent: r })}>{RENTS[r].label}</Button>)}
      </div>
      <p className="bb-soft">At Michaelmas a customary tenant pays {money(rentOf(s))}, and a husbandman {kindRentOf(s)} loads of oats. Choose each household’s tenure at its cottage.</p>
      <h3>Orders for the packmen</h3>
      <p className="bb-soft">
        {roadOpen({ ...s, tick: nextPackmen(s.tick) }) ? `They come next in ${quarter(nextPackmen(s.tick))}.` : 'The road is shut to them for now.'} They will take {loadsAVisit(s)} loads and leave {loadsAVisit(s)} at a visit, for silver.
      </p>
      <ul className="bb-trade">
        {goodsSeen(s).map(g => {
          const o = s.trade[g];
          const p = priceOf(s, g);
          return (
            <li key={g}>
              <span className="bb-good"><GoodIcon good={g} /> <b>{GOOD_NAME[g]}</b> <span className="bb-soft">{inStore(s, g)} in store</span></span>
              <span><span>Sell over, at {money(p.give)}</span><Stepper label={`Sell ${GOOD_NAME[g]} over`} value={o.sell} none="none" least={-1} onChange={n => set(g, n, o.buy)} /></span>
              <span><span>Buy up to, at {money(p.ask)}</span><Stepper label={`Buy ${GOOD_NAME[g]} up to`} value={o.buy} none="none" least={0} onChange={n => setBuy(g, n)} /></span>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** A household's terms and what it makes of them, on its cottage's panel. */
export function Household({ state: s, b, act }: { state: GameState; b: Building; act: (a: GameAction) => void }) {
  const why = reasons(s, b);
  const to = heading(s, b);
  return (
    <>
      <h3>{heartWord(b.heart)}</h3>
      <div className="bb-meter" role="img" aria-label={`Contentment ${b.heart} of 100`}><i style={{ width: `${b.heart}%` }} /></div>
      <p className="bb-soft">{Math.abs(to - b.heart) < 3 ? 'Its mind is made up for now.' : to > b.heart ? 'Coming round.' : 'Growing discontented.'} Gives you {handsOf(b)} {handsOf(b) === 1 ? 'hand' : 'hands'}.</p>
      <ul className="bb-lines">{why.map(r => <li key={r.text} className="bb-aim" data-tone={r.by < 0 ? 'bad' : 'good'}><span>{r.text}</span><b>{r.by > 0 ? `+${r.by}` : `−${-r.by}`}</b></li>)}</ul>
      <h3>Tenure</h3>
      <div className="bb-terms">
        {TENURE_IDS.map(t => {
          const held = b.tenure === t;
          const no = held ? null : refusal(s, { type: 'TENURE', id: b.id, tenure: t });
          return (
            <div key={t} data-held={held ? '' : undefined}>
              <b>{TENURES[t].name}{held ? ', his terms now' : ''}</b>
              <p className="bb-soft">{TENURES[t].terms}</p>
              {!held && no === null && <Button size="small" onClick={() => act({ type: 'TENURE', id: b.id, tenure: t })}>Offer these terms</Button>}
            </div>
          );
        })}
      </div>
      {TENURE_IDS.every(t => t === b.tenure || refusal(s, { type: 'TENURE', id: b.id, tenure: t }) !== null) && <p className="bb-soft">{refusal(s, { type: 'TENURE', id: b.id, tenure: TENURE_IDS.find(t => t !== b.tenure)! })}</p>}
    </>
  );
}

/** The reeve's account: the year's review and his question at its head, and the books it is made up from below. */
export function AccountSheet({ state: s, close, show }: { state: GameState; close: () => void; show: (road: number) => void }) {
  const [at, setAt] = useState(s.accounts.length - 1);
  const a: Account | undefined = s.accounts[at];
  // The full tables stand open where there is room for them.
  const [wide] = useState(() => window.matchMedia('(min-width: 700px)').matches);
  const box = useDialog<HTMLElement>();
  if (!a) return null;
  const manor = s.setup.manor;
  const charge = IN.reduce((n, k) => n + a.purse[k], a.opened);
  const spent = OUT.reduce((n, k) => n + a.purse[k], 0);
  const road = a.held?.kind === 'path' && s.roads.some(r => r.id === a.held!.road) ? a.held.road : 0;
  const stock = a.stock.filter(l => l.had || l.made || l.in || l.left);
  // What raiders lifted is out of the store like what was sold, but nobody paid for it: it has a column of its own in a year with any.
  const raided = stock.some(l => l.taken);
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper" role="dialog" aria-modal="true" aria-labelledby="account-title" data-testid="account">
        <h2 id="account-title">Michaelmas account, {a.year}</h2>
        {!(a.whole && at > 0) && <p>{a.whole ? 'For the year since last Michaelmas.' : a.year === 1345 ? 'For the half year since Lady Day.' : 'For the time since the books were opened.'}</p>}
        <YearReview key={a.tick} state={s} account={a} before={s.accounts[at - 1]} onPath={road ? () => show(road) : undefined} />
        <details className="bb-yr-books" open={wide}>
        <summary><span>The books: {manor ? 'silver and stock' : 'stock'}</span></summary>
        {manor && (
          <>
            <div className="bb-books">
            <div><h3>Charge</h3>
            <table><tbody>
              <tr><td>Silver in hand</td><td>{money(a.opened)}</td></tr>
              {IN.filter(k => a.purse[k]).map(k => <tr key={k}><td>{LINE_NAME[k]}</td><td>{money(a.purse[k])}</td></tr>)}
              <tr className="t"><td>He answers for</td><td>{money(charge)}</td></tr>
            </tbody></table></div>
            <div><h3>Discharge</h3>
            <table><tbody>
              {OUT.filter(k => a.purse[k]).map(k => <tr key={k}><td>{LINE_NAME[k]}</td><td>{money(a.purse[k])}</td></tr>)}
              <tr className="t"><td>Properly spent</td><td>{money(spent)}</td></tr>
              <tr className="t"><td>In the strongbox</td><td>{money(a.closed)}</td></tr>
            </tbody></table></div></div>
            {a.owed > 0 && <p>The king is still owed {money(a.owed)}.</p>}
          </>
        )}
        <h3>Stock, in loads</h3>
        <div className="bb-scroll" tabIndex={0} role="group" aria-label="Stock table">
          <table>
            <thead><tr><th scope="col">Good</th><th scope="col">Had</th><th scope="col">Made</th>{manor && <th scope="col">Came in</th>}<th scope="col">Used</th>{manor && <th scope="col">Sold</th>}{raided && <th scope="col">Taken</th>}<th scope="col">Left</th></tr></thead>
            <tbody>{stock.map(l => <tr key={l.good}><td>{GOOD_NAME[l.good]}</td><td>{l.had}</td><td>{l.made}</td>{manor && <td>{l.in}</td>}<td>{l.used}</td>{manor && <td>{l.sold - (l.taken ?? 0)}</td>}{raided && <td>{l.taken ?? 0}</td>}<td>{l.left}</td></tr>)}</tbody>
          </table>
        </div>
        </details>
        <div className="bb-yr-foot">
          <div className="bb-row">
            <Button tone="primary" onClick={close} data-testid="account-close">Back to the dale</Button>
            {at > 0 && <Button onClick={() => setAt(at - 1)}>Account for {s.accounts[at - 1].year}</Button>}
            {at < s.accounts.length - 1 && <Button onClick={() => setAt(at + 1)}>Account for {s.accounts[at + 1].year}</Button>}
          </div>
        </div>
      </section>
    </div>
  );
}
