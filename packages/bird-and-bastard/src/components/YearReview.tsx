/**
 * The head of the Michaelmas account: this year against last, the years so far, the decision that made the most
 * difference, what held the dale back, and one question. Everything it says is made up in src/sim/review.ts from the
 * books printed below it.
 */
import { Button } from '../lib/Kit';
import { money } from '../sim/money';
import { figuresOf, verdict } from '../sim/review';
import type { Account, GameState } from '../sim/types';

const MARK = { good: '▲', bad: '▼', same: '' } as const;
const SAYS = { good: 'better', bad: 'worse', same: 'no change' } as const;

/** One measure over the years, from nought, with its first and last figures written. */
function Years({ name, at, show }: { name: string; at: [number, number][]; show: (n: number) => string }) {
  const W = 300; const H = 42; const R = 5;
  const most = Math.max(1, ...at.map(p => p[1]));
  const x = (i: number) => R + (i * (W - 2 * R)) / (at.length - 1);
  const y = (n: number) => H - R - (n * (H - 2 * R)) / most;
  const last = at.length - 1;
  return (
    <figure className="bb-yr-line">
      <figcaption><span>{name}</span><b>{show(at[last][1])}</b></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}: ${at.map(([year, n]) => `${year}, ${show(n)}`).join('; ')}`}>
        <line className="base" x1={0} x2={W} y1={H - 1} y2={H - 1} />
        <polyline points={at.map((p, i) => `${x(i)},${y(p[1])}`).join(' ')} />
        <circle className="end" cx={x(last)} cy={y(at[last][1])} r={4} />
        {at.map(([year, n], i) => <circle className="hit" key={year} cx={x(i)} cy={y(n)} r={12}><title>{`${year}: ${show(n)}`}</title></circle>)}
      </svg>
      <p aria-hidden="true"><span>{at[0][0]}: {show(at[0][1])}</span><span>{at[last][0]}</span></p>
    </figure>
  );
}

export function YearReview({ state: s, account: a, before, onPath }: { state: GameState; account: Account; /** The account before it, or none for the first. */ before: Account | undefined; /** Shows the path that held the dale back, while it is still there. */ onPath?: () => void }) {
  const figures = figuresOf(s, a, before);
  const years = s.accounts.slice(0, s.accounts.indexOf(a) + 1).slice(-10);
  const did = a.review?.did ?? [];
  const top = did[0];
  return (
    <div className="bb-yr" data-testid="review">
      {before && <p className="bb-yr-lede">{verdict(figures)}</p>}
      <table className="bb-yr-figures" data-first={before ? undefined : true}>
        {before && <thead><tr><td /><th scope="col">{a.year}</th><th scope="col">{before.year}</th><th scope="col">Change</th></tr></thead>}
        <tbody>
          {figures.map(f => (
            <tr key={f.id} data-id={f.id}>
              <th scope="row">{f.label}</th>
              <td className="now">{f.now}{f.under && <small>{f.under}</small>}</td>
              {before && <td className="then">{f.then}{f.thenUnder && <small>{f.thenUnder}</small>}</td>}
              {before && <td className="change" data-tone={f.tone}>{f.tone ? <>{MARK[f.tone] && <i aria-hidden="true">{MARK[f.tone]} </i>}{f.change && <b>{f.change}</b>} <small>{SAYS[f.tone]}</small></> : <small>{f.change || 'not known'}</small>}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!before && <p className="bb-soft">{a.year === 1345 ? 'This is the first account, so there is no last year to set it against. Next Michaelmas there will be.' : 'There is no earlier account to set this one against.'}</p>}
      {a.raids && <p data-testid="raids">{a.raids}</p>}
      {years.length > 2 && (
        <div className="bb-yr-years">
          <Years name="Households" at={years.map(x => [x.year, x.households])} show={String} />
          {s.setup.manor && <Years name="Silver at Michaelmas" at={years.map(x => [x.year, x.closed])} show={money} />}
        </div>
      )}
      <div className="bb-yr-two">
        {a.review && (
          <section>
            <h3>What made the difference</h3>
            <p data-testid="difference" className={top ? 'bb-yr-top' : undefined}>{top ? top.text : a.review.part ? 'I kept no note of your orders for the first part of this year, and nothing since stands out.' : 'Nothing you ordered stands out in the books this year. The dale went on by what was done before.'}</p>
          </section>
        )}
        <section>
          <h3>What held the dale back</h3>
          <p data-testid="held">{a.text}</p>
          {a.since && <p className="bb-soft">{a.since}</p>}
          {onPath && <Button size="small" onClick={onPath}>Show me the path</Button>}
        </section>
      </div>
      <div className="bb-ask bb-yr-ask"><h3>The reeve asks</h3><p data-testid="ask">{a.ask}</p></div>
      {did.length > 0 && (
        <details>
          <summary><span>How I weighed it</span></summary>
          <ul>{did.map(d => <li key={d.text}><span>{d.text}</span> <b>{d.worth < 0 ? `cost ${money(-d.worth)}` : `worth ${money(d.worth)}`}</b></li>)}</ul>
          <p className="bb-soft">So that a mill may be set beside a levy: goods are put at the packmen’s price less what went into them, and a hand’s time at what a hand here made on average. It is a way to weigh them, not money in the box.</p>
        </details>
      )}
    </div>
  );
}
