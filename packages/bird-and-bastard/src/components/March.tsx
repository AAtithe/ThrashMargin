/** From the hall to the field: who is sent, on one page before anything is ordered, and the road, a page to a day. The rules are sim/bosworth.ts's. */
import { useMemo, useState } from 'react';
import { useDialog } from './dialog';
import { FieldArmIcon, armMen, armName } from './fieldwords';
import { Bar, Counter, many, upper } from './warwords';
import { Button } from '../lib/Kit';
import { MARCH_DAYS, musterOf } from '../sim/bosworth';
import type { GameAction, GameState, Own, Pace } from '../sim/types';

type Row = ReturnType<typeof musterOf>['rows'][number];
const keyOf = (r: Pick<Row, 'manor' | 'arm'>) => `${r.manor}/${r.arm}`;

export function MusterPage({ state: s, act, fold }: { state: GameState; act: (a: GameAction) => boolean | void; fold: () => void }) {
  const m = useMemo(() => musterOf(s), [s.tick, s.orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const [send, setSend] = useState<Record<string, number>>({});
  const [sure, setSure] = useState(false);
  const box = useDialog<HTMLElement>();
  const n = (r: Row) => Math.min(r.most, send[keyOf(r)] ?? 0);
  const men = m.rows.reduce((k, r) => k + n(r), 0);
  const most = m.rows.reduce((k, r) => k + r.most, 0);
  const cost = (r: Row, of: number) => (r.most ? Math.round((r.loads * of) / r.most) : 0);
  const loads = m.rows.reduce((k, r) => k + cost(r, n(r)), 0);
  const places = [...new Set(m.rows.map(r => r.manor))].map(id => ({ id, name: m.rows.find(r => r.manor === id)!.name, rows: m.rows.filter(r => r.manor === id) }));
  const set = (to: (r: Row) => number) => { setSure(false); setSend(Object.fromEntries(m.rows.map(r => [keyOf(r), to(r)]))); };
  const go = () => {
    if (!men && !sure) { setSure(true); return; }
    act({ type: 'MUSTER', send: men ? m.rows.filter(r => n(r) > 0).map(r => ({ manor: r.manor, arm: r.arm, men: n(r) })) : null });
  };
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf bb-muster" role="dialog" aria-modal="true" aria-labelledby="muster-title" data-testid="muster">
        <h2 id="muster-title">The muster</h2>
        <p className="bb-leaf-when">August 1485</p>
        <div className="bb-prose"><p>Henry Tudor has landed in Wales, and Sir William Stanley sends for you. The corn is standing. Everybody who goes is a pair of hands the harvest will not have.</p></div>
        <div className="bb-muster-all"><div className="bb-row"><Button size="small" onClick={() => set(r => r.most)} data-testid="muster-all">Everybody</Button><Button size="small" onClick={() => set(() => 0)} data-testid="muster-none">Nobody</Button></div>
          <p role="status" data-testid="muster-sum"><b>{men}</b> of {most} men. {loads ? <>It costs the harvest <b>{many(loads, 'load')}</b>.</> : 'It costs the harvest nothing.'}</p></div>
        <ul className="bb-muster-list">
          {places.map(p => (
            <li key={p.id}>
              <h3>{p.name}</h3>
              <ul>{p.rows.map(r => (
                <li key={r.arm}><FieldArmIcon arm={r.arm} size={24} /><span><b>{upper(armName(r.arm))}</b><small>{r.most ? `Up to ${r.most}. ${r.loads ? `All of them, ${many(r.loads, 'load')}` : 'No corn lost'}` : 'None to send'}</small></span>
                  <Counter label={`${p.name}, ${armName(r.arm)}`} value={n(r)} most={r.most} onChange={v => { setSure(false); setSend(q => ({ ...q, [keyOf(r)]: v })); }} testid={`muster-${r.manor}-${r.arm}`} /></li>
              ))}</ul>
            </li>
          ))}
        </ul>
        <p>{many(m.bread, 'load')} of bread would go with them, on {many(m.ponies, 'pony', 'ponies')}.</p>
        <div className="bb-leaf-foot"><div className="bb-row">
          <Button tone="primary" onClick={go} data-testid="muster-go">{men ? `Send ${many(men, 'man', 'men')}` : sure ? 'Yes, send nobody' : 'Send nobody'}</Button>
          <Button tone="quiet" onClick={fold} data-testid="fold">Look at the dale first</Button>
        </div>{sure && !men && <p role="status">Nobody goes to the field, and you will hear how it went. The harvest keeps its hands.</p>}</div>
      </section>
    </div>
  );
}

export const PACES: Record<Pace, { label: string; does: string }> = { easy: { label: 'Easy', does: '' }, steady: { label: 'Steady', does: '' }, hard: { label: 'Hard', does: '' } };
const feetWord = (n: number) => (n >= 75 ? 'sound' : n >= 50 ? 'sore' : n >= 25 ? 'bad' : 'in rags');
const heartIs = (n: number) => (n >= 75 ? 'high' : n >= 50 ? 'steady' : n >= 30 ? 'low' : 'close to breaking');

export function MarchPage({ state: s, act }: { state: GameState; act: (a: GameAction) => boolean | void }) {
  const m = s.march!;
  const [pace, setPace] = useState<Pace | null>(null);
  const box = useDialog<HTMLElement>();
  const men = m.companies.reduce((n, c) => n + c.men, 0);
  const went = m.companies.reduce((n, c) => n + c.went, 0);
  const today = m.said.filter(x => x.day === m.day);
  const before = m.said.filter(x => x.day < m.day);
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf bb-march" role="dialog" aria-modal="true" aria-labelledby="march-title" data-testid="march">
        <h2 id="march-title">{m.day === 0 ? 'They set out' : `The road, day ${m.day} of ${MARCH_DAYS}`}</h2>
        <p className="bb-leaf-when">{16 + m.day} August 1485. {many(m.miles, 'mile')} still to go.</p>
        <div className="bb-road" aria-hidden="true">{Array.from({ length: MARCH_DAYS }, (_, i) => <i key={i} data-done={i < m.day ? '' : undefined} />)}</div>
        {today.length > 0 && <ul className="bb-march-said">{today.map((x, i) => <li key={i} data-tone={x.tone}>{x.text}</li>)}</ul>}
        <dl className="bb-stood bb-march-stood">
          <div><dt>Men</dt><dd><b>{men}</b><small>of {went} who set out</small></dd></div>
          <div><dt>Bread</dt><dd><b>{m.bread}</b><small>loads, on {many(m.ponies, 'pony', 'ponies')}</small></dd></div>
          <div><dt>Feet</dt><dd><b>{m.feet}</b><Bar share={m.feet / 100} label={`Feet ${m.feet} of 100`} tone={m.feet < 40 ? 'bad' : 'good'} /><small>{feetWord(m.feet)}</small></dd></div>
          <div><dt>Hearts</dt><dd><b>{m.heart}</b><Bar share={m.heart / 100} label={`Hearts ${m.heart} of 100`} tone={m.heart < 40 ? 'bad' : 'good'} /><small>{heartIs(m.heart)}</small></dd></div>
        </dl>
        <h3>Who is on the road</h3>
        <ul className="bb-march-men">{m.companies.map((c: Own) => <li key={c.id}><FieldArmIcon arm={c.arm} size={20} /><span>{c.name}</span><b>{armMen(c.arm, c.men)}</b><small>{c.men < c.went ? `${c.went - c.men} gone home` : 'all here'}</small></li>)}</ul>
        <h3>How far tomorrow?</h3>
        <div className="bb-answers" role="group" aria-label="The pace">
          {(Object.keys(PACES) as Pace[]).map(p => <button key={p} type="button" data-pick={p} aria-pressed={pace === p} onClick={() => setPace(p)}><b>{PACES[p].label}</b><span>{PACES[p].does}</span></button>)}
        </div>
        {before.length > 0 && <details className="bb-note"><summary><span>The days before</span></summary><ol className="bb-years">{before.map((x, i) => <li key={i} data-tone={x.tone}><b>{16 + x.day}</b><span>{x.text}</span></li>)}</ol></details>}
        <div className="bb-leaf-foot"><div className="bb-row"><Button tone="primary" disabled={!pace} onClick={() => pace && act({ type: 'MARCH', pace })} data-testid="march-go">Walk the day</Button></div></div>
      </section>
    </div>
  );
}
