/** From the hall to the field: who is sent, on one page before anything is ordered, and the road, a page to two days of it. The rules are sim/bosworth.ts's and sim/host.ts's. */
import { useMemo, useState } from 'react';
import { RoadStrip } from './RoadStrip';
import { useDialog } from './dialog';
import { FieldArmIcon, armMen, armName } from './fieldwords';
import { Bar, Counter, many, upper } from './warwords';
import { Button } from '../lib/Kit';
import { EATS, MARCH_DAYS, PACES, endingOf, endingText, ENDINGS, fedOnly, musterForecast, musterOf, roadOf, type Muster } from '../sim/bosworth';
import { LEAST, OWN_ARMS, sentRefusal, type OwnArm, type Sent } from '../sim/host';
import { money } from '../sim/money';
import { alarms } from '../sim/war';
import type { GameAction, GameState, Own, Pace, Posture } from '../sim/types';

const paragraphs = (text: string) => text.split(/\n\s*\n/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>);
const keyOf = (r: { manor: number; arm: OwnArm }) => `${r.manor}/${r.arm}`;
interface Place { id: number; name: string; men: number; loads: number; arms: Muster['rows'] }
const placesOf = (m: Muster): Place[] => [...new Set(m.rows.map(r => r.manor))].map(id => {
  const arms = m.rows.filter(r => r.manor === id);
  const levied = arms.filter(r => r.arm !== 'arms');
  return { id, name: arms[0].name, men: Math.max(0, ...levied.map(r => r.most)), loads: Math.max(0, ...levied.map(r => r.loads)), arms };
});
const total = (l: readonly Sent[], arm?: OwnArm) => l.reduce((n, x) => n + (!arm || x.arm === arm ? x.men : 0), 0);

/** As many as there are and can be armed, half of each township under the bow while there are bowmen, and the ponies left for the bread. */
function everybody(s: GameState, m: Muster): Sent[] {
  let left = m.men;
  const of = { bill: m.most.bill, bow: m.most.bow };
  const out: Sent[] = m.rows.filter(r => r.arm === 'arms').map(r => ({ manor: r.manor, arm: r.arm, men: r.most }));
  const add = (manor: number, arm: 'bill' | 'bow', n: number): number => {
    const k = Math.max(0, Math.min(n, of[arm], left));
    if (!k) return 0;
    of[arm] -= k; left -= k;
    const had = out.find(x => x.manor === manor && x.arm === arm);
    if (had) had.men += k; else out.push({ manor, arm, men: k });
    return k;
  };
  const places = placesOf(m).filter(p => p.men);
  const spare = new Map(places.map(p => [p.id, p.men]));
  const some = (p: Place, arm: 'bill' | 'bow', n: number) => { spare.set(p.id, spare.get(p.id)! - add(p.id, arm, Math.min(n, spare.get(p.id)!))); };
  for (const p of places) some(p, 'bow', p.men >> 1);
  for (const p of places) some(p, 'bill', p.men);
  for (const p of places) some(p, 'bow', p.men);
  let list = out.filter(x => total(out, x.arm) >= LEAST);
  // More companies than anybody could find again: the smallest stay at home.
  while (list.length > 1 && sentRefusal(s, list)) { const least = list.reduce((a, b) => (b.men < a.men ? b : a)); list = list.filter(x => x !== least); }
  return list;
}

/** What is done about raiders when nobody gives an order: the Guard's standing order, as it bears on men who are going away. */
const STANDING: Record<Posture, string> = {
  hide: 'Your standing order is to shut up in the tower.',
  stand: 'Your standing order is to call up men and meet them, if enough can be found and armed.',
  none: 'Your standing order is to do nothing, and let them take what they like.',
};
export function MusterPage({ state: s, act, fold }: { state: GameState; act: (a: GameAction) => boolean | void; fold: () => void }) {
  const m = useMemo(() => musterOf(s), [s.tick, s.orders]); // eslint-disable-line react-hooks/exhaustive-deps
  const [send, setSend] = useState<Record<string, number>>({});
  const [sure, setSure] = useState(false);
  const box = useDialog<HTMLElement>();
  const places = useMemo(() => placesOf(m), [m]);
  const list: Sent[] = m.rows.flatMap(r => { const men = Math.min(r.most, send[keyOf(r)] ?? 0); return men ? [{ manor: r.manor, arm: r.arm, men }] : []; });
  const men = total(list);
  const f = men ? musterForecast(s, list) : null;
  const no = men ? sentRefusal(s, list) : null;
  const choose = (l: readonly Sent[]) => { setSure(false); setSend(Object.fromEntries(l.map(x => [keyOf(x), x.men]))); };
  /** Raiders who will be here while the men are not. */
  const door = alarms(s).find(a => a.band.against === 0 && a.band.stage !== 'home') ?? null;
  const go = () => { if (!men && !sure) { setSure(true); return; } act({ type: 'MUSTER', send: men ? list : null }); };
  /** The most a counter goes to: what the township has left, and what there is to arm them with. */
  const most = (p: Place, r: Place['arms'][number]) => { const now = send[keyOf(r)] ?? 0; const here = list.filter(x => x.manor === p.id && x.arm !== 'arms').reduce((n, x) => n + x.men, 0); return r.arm === 'arms' ? r.most : Math.max(now, Math.min(r.most, now + p.men - here, now + m.most[r.arm] - total(list, r.arm), now + m.men - (men - total(list, 'arms')))); };
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf bb-muster" role="dialog" aria-modal="true" aria-labelledby="muster-title" data-testid="muster">
        <h2 id="muster-title">Who is to go?</h2>
        <div className="bb-muster-two">
        <div>
        <div className="bb-prose">{paragraphs(m.says)}</div>
        {door && (
          <div className="bb-muster-door" data-testid="muster-door">
            <p><b>{upper(door.who)}, about {door.about}, {door.ticks > 0 ? `are on their way to ${door.toward}` : `are at ${door.toward}`}.</b> The dale goes on while you are away, and nobody waits for you to come back and tell them what to do. {STANDING[s.guard!.posture]} Whoever you send south is not here to help.</p>
          </div>
        )}
        </div>
        <div>
        <div className="bb-muster-all">
          <div className="bb-row"><Button size="small" onClick={() => choose(everybody(s, m))} data-testid="muster-all" disabled={!m.rows.length}>Everybody</Button>{f && f.fed < men && f.fed > 0 && <Button size="small" onClick={() => choose(fedOnly(s, list) ?? [])} data-testid="muster-fed">As many as can be fed</Button>}<Button size="small" onClick={() => choose([])} data-testid="muster-none">Nobody</Button></div>
          <p role="status" data-testid="muster-sum" data-loads={f?.loads ?? 0}><b>{men}</b> of {m.men + m.most.arms} men. {!men ? 'Nobody leaves his work.' : no ? <span data-tone="bad">{no}</span> : f!.work}</p>
        </div>
        {f && <p data-testid="muster-goes" className="bb-muster-goes">They go as {many(f.companies.length, 'company', 'companies')}, with {many(f.bread, 'load')} of bread{f.packs ? ` and ${many(f.packs, 'pony', 'ponies')} to carry it` : ''}. {f.says}</p>}
        {!m.rows.length && <p>There is nobody who could be sent.</p>}
        <ul className="bb-muster-list">
          {places.map(p => (
            <li key={p.id}>
              <h3>{p.name}</h3>
              {p.men > 0 && <p>Can spare {p.men}. {p.loads ? `All of them away for five weeks is about ${many(p.loads, 'load')} of work not done.` : 'Their work can be done without them for five weeks.'}</p>}
              <ul>{p.arms.map(r => (
                <li key={r.arm}><FieldArmIcon arm={r.arm} size={24} /><span><b>{upper(armName(r.arm))}</b>{r.arm === 'arms' && <small>Kept by indenture. No cottage misses them.</small>}</span>
                  <Counter label={`${p.name}, ${armName(r.arm)}`} value={send[keyOf(r)] ?? 0} most={most(p, r)} onChange={v => { setSure(false); setSend(q => ({ ...q, [keyOf(r)]: v })); }} testid={`muster-${r.manor}-${r.arm}`} /></li>
              ))}</ul>
            </li>
          ))}
        </ul>
        {m.rows.length > 0 && <p className="bb-soft">There is something to put in the hands of {OWN_ARMS.filter(a => m.most[a]).map(a => armMen(a, m.most[a])).join(', ') || 'nobody'}. A company is {LEAST} men at the least. Horse take the ponies that would carry bread.</p>}
        </div>
        </div>
        <div className="bb-leaf-foot">
          {sure && !men && <p role="status">You will hear how it went. Ask again only if you are sure.</p>}
          {f && f.short > 0 && <p className="bb-muster-short" data-testid="muster-short"><b>Bread for {f.stages * 2} days of the twelve.</b> The rest is about {money(f.costs)} on the way, and you have {s.silver ? money(s.silver) : 'nothing'}.{f.fed === men ? '' : f.fed ? ` That feeds ${f.fed} of them to the end.` : ' That feeds no company to the end.'}</p>}
          <div className="bb-row">
            <Button tone="primary" onClick={go} disabled={!!no} data-testid="muster-go">{men ? `Send ${many(men, 'man', 'men')}` : sure ? 'Yes, send nobody' : 'Send nobody'}</Button>
            <Button tone="quiet" onClick={fold} data-testid="fold">Look at the dale first</Button>
          </div>
        </div>
      </section>
    </div>
  );
}

const feetWord = (n: number) => (n >= 75 ? 'sound' : n >= 50 ? 'sore' : n >= 25 ? 'bad' : 'in rags');
const heartWord = (n: number) => (n >= 75 ? 'high' : n >= 60 ? 'steady' : n >= 35 ? 'low, and some will go home' : 'so low that many will go home');

export function MarchPage({ state: s, act }: { state: GameState; act: (a: GameAction) => boolean | void }) {
  const m = s.march!;
  const r = roadOf(s)!;
  const there = m.miles === 0;
  const [pace, setPace] = useState<Pace | null>(null);
  const box = useDialog<HTMLElement>();
  const went = m.companies.reduce((n, c) => n + c.went, 0);
  const last = Math.max(0, ...m.said.map(x => x.day));
  const today = m.said.filter(x => x.day === last);
  const before = m.said.filter(x => x.day < last);
  // A strip to a page: the camp once they are in it, and no sands for whoever went round by Kendal.
  const leg = there ? 5 : m.day === 1 && s.saga!.answers.some(([ask, said]) => ask === 'sands' && said === 'kendal') ? 0 : Math.min(4, m.day);
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf bb-march" role="dialog" aria-modal="true" aria-labelledby="march-title" data-testid="march" data-day={m.day}>
        <RoadStrip leg={leg} men={m.companies} ponies={Math.max(0, m.ponies - m.companies.reduce((n, c) => n + (c.arm === 'horse' ? c.men : 0), 0))} tired={1 - m.feet / 100} />
        <h2 id="march-title">{m.day ? (there ? 'In Sir William’s camp' : `Past ${r.place}`) : 'They set out'}</h2>
        <p className="bb-leaf-when">{r.date}. {there ? 'There is no further to go.' : `${many(r.left, 'mile')} to go, and ${many((MARCH_DAYS - m.day) * 2, 'day')} to do it in.`}</p>
        <div className="bb-road" aria-hidden="true">{Array.from({ length: MARCH_DAYS }, (_, i) => <i key={i} data-done={i < m.day ? '' : undefined} />)}</div>
        <ul className="bb-march-said">{today.map((x, i) => <li key={i} data-tone={x.tone}>{x.text}</li>)}</ul>
        {r.late && <p className="bb-verdict"><span>However hard they walk now they will be late. There will be a battle all the same, but they will be tired, and stand where there is room.</span></p>}
        <dl className="bb-stood bb-march-stood">
          <div><dt>Men</dt><dd><b>{r.men}</b><small>of {went} who set out</small></dd></div>
          <div><dt>Bread</dt><dd><b>{many(m.bread, 'load')}</b><small>{r.needs} wanted for two days{m.half ? ', at half bread' : ''}</small></dd></div>
          <div><dt>Feet</dt><dd><b>{m.feet}</b><Bar share={m.feet / 100} label={`Feet ${m.feet} of 100, ${feetWord(m.feet)}`} tone={m.feet < 50 ? 'bad' : 'good'} /><small>{feetWord(m.feet)}</small></dd></div>
          <div><dt>Hearts</dt><dd><b>{m.heart}</b><Bar share={m.heart / 100} label={`Hearts ${m.heart} of 100, ${heartWord(m.heart)}`} tone={m.heart < 60 ? 'bad' : 'good'} /><small>{heartWord(m.heart)}</small></dd></div>
        </dl>
        <div className="bb-march-pace">
        <h3>{there ? 'The next two days' : 'How hard for the next two days?'}</h3>
        {there ? <p>They rest here. Feet and hearts are the better for it.</p> : (
          <div className="bb-answers" role="group" aria-label="The pace">
            {(Object.keys(PACES) as Pace[]).map(p => <button key={p} type="button" data-pick={p} aria-pressed={pace === p} onClick={() => setPace(p)}><b>{PACES[p].label}</b><span>{PACES[p].does}</span></button>)}
          </div>
        )}
        </div>
        <details className="bb-note"><summary><span>Who is on the road</span></summary>
          <ul className="bb-march-men">{m.companies.map((c: Own) => <li key={c.id}><FieldArmIcon arm={c.arm} size={20} /><span>{c.name}</span><b>{armMen(c.arm, c.men)}</b><small>{c.men < c.went ? `${c.went - c.men} gone home` : 'all here'}</small></li>)}</ul>
          <p>A load of bread feeds {EATS} men for two days.</p>
        </details>
        {before.length > 0 && <details className="bb-note"><summary><span>The road so far</span></summary><ol className="bb-years">{before.map((x, i) => <li key={i} data-tone={x.tone}><b>{x.day ? 9 + x.day * 2 : 10}</b><span>{x.text}</span></li>)}</ol></details>}
        <div className="bb-leaf-foot"><div className="bb-row"><Button tone="primary" disabled={!pace && !there} disabledReason={there ? undefined : 'Choose how hard they are to walk.'} onClick={() => act({ type: 'MARCH', pace: pace ?? 'easy' })} data-testid="march-go">{there ? 'Rest' : 'Walk on'}</Button></div></div>
      </section>
    </div>
  );
}

const READ = 'bird_ended';
const reads = (): string[] => { try { const v = JSON.parse(localStorage.getItem(READ) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
/** Whether this device has shown a house its ending. */
export const endingRead = (id: string): boolean => reads().includes(id);
export function readEnding(id: string): void {
  try { localStorage.setItem(READ, JSON.stringify([...reads().filter(x => x !== id), id].slice(-60))); } catch { /* private mode: it is told again on opening the dale */ }
}
/** How it ended for the house, told once when it is known who is king. The last account at Michaelmas has the rest. */
export function EndingPage({ state: s, close }: { state: GameState; close: () => void }) {
  const e = endingOf(s)!;
  const box = useDialog<HTMLElement>();
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf" role="dialog" aria-modal="true" aria-labelledby="ending-title" data-testid="ending-page" data-ending={e.key}>
        <h2 id="ending-title">{ENDINGS[e.key].name}</h2>
        <p className="bb-leaf-when">August 1485</p>
        <div className="bb-prose">{paragraphs(endingText(s))}</div>
        {e.companies.length > 0 && <table className="bb-chapters"><thead><tr><th scope="col">Company</th><th scope="col">Set out</th><th scope="col">Coming home</th></tr></thead><tbody>{e.companies.map(c => <tr key={c.id}><td>{c.name}</td><td>{c.went}</td><td><b>{c.men}</b></td></tr>)}</tbody></table>}
        <p>{e.companies.some(c => c.men) ? 'They will be home early in September. ' : ''}The books are made up at Michaelmas, and the last account with them.</p>
        <div className="bb-leaf-foot"><div className="bb-row"><Button tone="primary" onClick={close} data-testid="ending-close">Back to the dale</Button></div></div>
      </section>
    </div>
  );
}
