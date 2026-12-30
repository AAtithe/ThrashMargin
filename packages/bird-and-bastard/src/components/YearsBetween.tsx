/** The years between two chapters, as they were written down. Nobody sees it before the first chapter has closed, so it is fetched with that and not with the game. */
import type { ReactNode } from 'react';
import { useDialog } from './dialog';
import { POLICIES } from '../sim/between';
import { money } from '../sim/money';
import type { Chronicle } from '../sim/types';

type Figure = Chronicle['figures'][number];
/** The figures that are of another house, which are there for whoever asks. */
const theirs = (f: Figure) => f.name.startsWith('Households of ');
/** A figure's reasons, the weightiest first, as an account sets them out: what it was, and what it put on or took off. Anything else that is said of it stays as it is. */
function Reasons({ why }: { why: string }) {
  const l = [...why.matchAll(/(Up|Down) (.+?) by (.+?)\.(?: |$)/g)];
  if (!l.length || l.reduce((n, m) => n + m[0].length, 0) !== why.length) return <>{why}</>;
  return <ul className="bb-reasons">{l.map(m => <li key={m[3]}>{m[3]} <b>{m[1] === 'Up' ? '+' : '−'}{m[2]}</b></li>)}</ul>;
}
function Figures({ t, of }: { t: Chronicle; of: readonly Figure[] }) {
  return (
    <table className="bb-was">
      <thead><tr><td /><th scope="col">{t.from}</th><th scope="col">{t.to}</th><th scope="col">Change</th></tr></thead>
      {of.map(f => {
        const show = f.pence ? money : String;
        const by = f.now - f.was;
        return (
          <tbody key={f.name}>
            <tr><th scope="row">{theirs(f) ? f.name.slice(14).replace(/^t/, 'T') : f.name}</th><td>{show(f.was)}</td><td className="now">{show(f.now)}</td><td>{by === 0 ? 'none' : `${by > 0 ? '+' : '−'}${show(Math.abs(by))}`}</td></tr>
            <tr className="why"><td colSpan={4}><Reasons why={f.why} /></td></tr>
          </tbody>
        );
      })}
    </table>
  );
}

/** The years nobody played, as they are written down: what happened, and each figure with its reason. */
export function YearsBetween({ t, on }: { t: Chronicle; on: ReactNode }) {
  const still = t.figures.filter(f => !theirs(f) && f.now === f.was);
  const next = t.figures.filter(theirs);
  const box = useDialog<HTMLElement>();
  return (
    <section ref={box} className="bb-paper bb-leaf bb-tale-leaf" role="dialog" aria-modal="true" aria-labelledby="tale-title" data-short={t.lines.length < 4 ? '' : undefined} data-testid="chronicle">
      <h2 id="tale-title">{t.to - t.from === 1 ? 'The year' : 'The years'} between, {t.from} to {t.to}</h2>
      <p>You chose to {POLICIES[t.policy].label.toLowerCase()}. {POLICIES[t.policy].does}</p>
      <div className="bb-tale-two">
        <section>
          <h3>What happened</h3>
          {t.lines.length ? (
            <ol className="bb-years">
              {t.lines.map((l, i) => <li key={i} data-tone={l.tone}><b>{i && t.lines[i - 1].year === l.year ? <span className="kit-sr-only">{l.year}</span> : l.year}</b><span>{l.text}</span></li>)}
            </ol>
          ) : <p>Nothing that anybody wrote down.</p>}
        </section>
        {t.figures.length > 0 && <section>
          <h3>What it came to</h3>
          <Figures t={t} of={t.figures.filter(f => !theirs(f) && f.now !== f.was)} />
          {still.length > 0 && <p className="bb-still"><b>As they were:</b> {still.map(f => `${/^Percy/.test(f.name) ? f.name : f.name.charAt(0).toLowerCase() + f.name.slice(1)}, ${f.pence ? money(f.now) : f.now}`).join('; ')}.</p>}
          {next.length > 0 && <details className="bb-note bb-next"><summary><span>The neighbours’ households</span></summary><Figures t={t} of={next} /></details>}
        </section>}
      </div>
      <div className="bb-leaf-foot"><div className="bb-row">{on}</div></div>
    </section>
  );
}
