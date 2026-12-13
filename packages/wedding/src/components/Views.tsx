import { useEffect, useMemo, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { Button, Field, SelectField } from '../lib/Kit';
import { authHeaders } from '../lib/api';
import { readJson } from '../lib/apiReply';
import {
  BUDGET_EVENTS, budgetTotals, DEFAULT_CAP, EVENTS, foodPerHead, giftSummary, headcounts, people as countPeople, QUOTES_WANTED, RSVP, SPEC_DEFAULT, SPEC_ITEMS,
  SUPPLIER_STATUS, templateBudgetOps, templateTaskOps, tender, unownedDays, WHO,
  type BudgetLine, type Collection, type EventDetail, type Guest, type Op, type Plan, type Spec, type Supplier, type Task,
} from '../../shared/plan';
import { fmtDate, gbp, newId } from '../util';
import { ENDPOINT } from '../endpoint';

export type Edit = (ops: Op[]) => boolean;
export interface Person { username: string; owner: boolean; you: boolean; hasAccess: boolean }

export const put = (col: Collection, id: string, item: object): Op => ({ op: 'put', col, id, item: item as Record<string, unknown> });
export const del = (col: Collection, id: string): Op => ({ op: 'del', col, id });
export const sorted = <T,>(rec: Record<string, T>) => Object.entries(rec).map(([id, v]) => ({ id, ...v }));
const NO_DETAIL: EventDetail = { place: '', time: '', date: '', lead: '', cap: 0, pp: 0 };
const DAY_NAME: Record<string, string> = { reg: 'Registry', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const listWords = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * A text or number input that saves when you leave it or press Enter, not on every key, so a
 * partner's edits arriving meanwhile never move the text under your cursor.
 */
export function Cell({ value, onCommit, ...rest }: { value: string | number; onCommit: (v: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState(String(value ?? ''));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(String(value ?? ''));
  }, [value]);
  const commit = () => {
    if (draft !== String(value ?? '')) onCommit(draft);
  };
  return (
    <input
      {...rest}
      className={`wp-cell ${rest.className ?? ''}`}
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setDraft(String(value ?? ''));
          focused.current = false;
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export function Empty({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <div className="wp-empty">
      <p>{children}</p>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

export function Overview({ plan, edit, today }: { plan: Plan; edit: Edit; today: string }) {
  const heads = headcounts(plan);
  const open = sorted(plan.tasks).filter(t => !t.done).sort(byDue).slice(0, 6);
  const all = Object.values(plan.tasks);
  const done = all.filter(t => t.done).length;
  const money = budgetTotals(plan);
  const food = foodPerHead(plan);
  const unowned = unownedDays(plan);
  const tend = tender(plan);
  const gifts = giftSummary(plan);
  return (
    <>
      <h2>The four dates</h2>
      <div className="wp-days">
        {EVENTS.map(e => {
          const d = plan.events[e.key] ?? NO_DETAIL;
          const set = (f: 'place' | 'time' | 'date' | 'lead', v: string) => edit([put('events', e.key, { ...d, [f]: v })]);
          const cap = d.cap;
          return (
            <div className="wp-day" key={e.key} data-testid={`event-${e.key}`}>
              <div className="wp-day-date">{fmtDate(d.date || e.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
              <h3>{e.name}</h3>
              <label className="wp-lab" htmlFor={`ev-${e.key}-place`}>Where</label>
              <Cell id={`ev-${e.key}-place`} value={d.place} placeholder={e.place} onCommit={v => set('place', v)} />
              <label className="wp-lab" htmlFor={`ev-${e.key}-time`}>Time</label>
              <Cell id={`ev-${e.key}-time`} value={d.time} placeholder="For example 2pm" onCommit={v => set('time', v)} />
              <label className="wp-lab" htmlFor={`ev-${e.key}-date`}>Date</label>
              <Cell id={`ev-${e.key}-date`} type="date" value={d.date || e.date} onCommit={v => set('date', v === e.date ? '' : v)} />
              <label className="wp-lab" htmlFor={`ev-${e.key}-lead`}>Runs the day</label>
              <Cell id={`ev-${e.key}-lead`} value={d.lead} placeholder="One name" onCommit={v => set('lead', v.trim())} />
              {!d.lead.trim() && <p className="wp-late wp-small" data-testid={`unowned-${e.key}`}>Nobody is running this day yet.</p>}
              <p className="wp-soft wp-small">
                {heads[e.key].invited} invited{cap ? ` of a cap of ${cap}` : ''}, {heads[e.key].yes} coming{e.note ? `. ${e.note}` : ''}
              </p>
              {cap > 0 && heads[e.key].invited > cap && <p className="wp-late wp-small">Over the guest cap by {heads[e.key].invited - cap}.</p>}
            </div>
          );
        })}
      </div>
      <div className="wp-two">
        <section>
          <h2>Next up</h2>
          {open.length ? (
            open.map(t => <TaskRow key={t.id} t={t} edit={edit} today={today} compact />)
          ) : all.length ? (
            <p>Everything on the plan is done.</p>
          ) : (
            <Empty action={<Button tone="primary" onClick={() => edit(templateTaskOps())} data-testid="load-plan">Load the recommended plan</Button>}>
              No plan yet. Load the recommended checklist, dated back from your four events, then edit it to suit.
            </Empty>
          )}
        </section>
        <section>
          <h2>Where things stand</h2>
          <Meter value={done} max={all.length || 1} label={`Plan: ${done} of ${all.length} tasks done`} />
          <Meter
            value={money.capped.expected}
            max={money.cap}
            label={`Budget before food and drink: ${gbp(money.capped.expected)} of ${gbp(money.cap)}${money.left < 0 ? `, over by ${gbp(-money.left)}` : ''}`}
          />
          <Meter value={money.capped.act} max={money.cap} label={`Quoted or committed so far: ${gbp(money.capped.act)}`} />
          <p>Food and drink, outside the budget: {money.fd.expected ? gbp(money.fd.expected) : 'not priced yet'}</p>
          <p data-testid="sat-per-head">
            Saturday food and drink per head:{' '}
            {food.sat.status === 'unset'
              ? 'set a guest cap and a target per head on the Budget tab'
              : <>{gbp(food.sat.perHead)} against a target of {gbp(food.sat.pp)}{food.sat.status === 'over' ? <span className="wp-late"> (over)</span> : null}</>}
          </p>
          <p data-testid="owners">
            {unowned.length ? <><span className="wp-late">No one is running {listWords(unowned.map(k => DAY_NAME[k]))} yet.</span> Put one name against each day above.</> : 'Every day has someone running it.'}
          </p>
          <p data-testid="gift-status">
            Gifts: {gifts.received} received{gifts.toThank ? <>, <span className="wp-late">{gifts.toThank} thank-you {gifts.toThank === 1 ? 'note' : 'notes'} to write</span></> : gifts.received ? ', every one thanked' : ''}.
          </p>
          <p data-testid="tender-status">
            Marquee tender: {tend.complete} of {QUOTES_WANTED} complete quotes
            {tend.quotes.length > tend.complete ? `, ${tend.quotes.length - tend.complete} more with gaps or no figure` : ''}.
          </p>
          <h3 className="wp-gap">Three decisions that shape everything</h3>
          <p>
            The Saturday headcount sets the marquee in The Long Orchard and what food and drink costs, the
            £20,000 sets everything else, and the bank holiday sets the deadline. August bank holiday weekend in
            the Lakes is peak season: marquees and guest beds near the estate go 12 to 18 months ahead, so the
            marquee and a room block come first.
          </p>
          <p>
            The London registry is your legal marriage, so the Lakes ceremony is free of register office rules:
            outdoors, by the water, led by your friend, written how you want.
          </p>
        </section>
      </div>
    </>
  );
}

function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="wp-meter-row">
      <div>{label}</div>
      <div className="wp-meter"><i className={max && value > max ? 'over' : ''} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

const byDue = (a: { due: string }, b: { due: string }) => (a.due || '9').localeCompare(b.due || '9');

function TaskRow({ t, edit, today, compact }: { t: Task & { id: string }; edit: Edit; today: string; compact?: boolean }) {
  const late = !t.done && !!t.due && t.due < today;
  const set = (patch: Partial<Task>) => edit([put('tasks', t.id, { ...t, ...patch })]);
  return (
    <div className={`wp-task${t.done ? ' done' : ''}`} data-testid="task">
      <label className="wp-tick">
        <input type="checkbox" className="wp-check" checked={t.done} aria-label={`Done: ${t.t}`} onChange={e => set({ done: e.target.checked })} />
      </label>
      <div>
        {compact ? <div className="wp-task-t">{t.t}</div> : <Cell className="wp-task-t" value={t.t} aria-label="Task" onCommit={v => v.trim() && set({ t: v.trim() })} />}
        <div className="wp-soft wp-small">
          {late && <span className="wp-late">Overdue. </span>}
          {fmtDate(t.due)}
          {t.who !== 'Both' ? `, ${t.who}` : ''}
          {compact && t.notes ? <><br />{t.notes}</> : null}
        </div>
        {!compact && <Cell className="wp-notes" value={t.notes} placeholder="Notes" aria-label="Notes" onCommit={v => set({ notes: v })} />}
      </div>
      {!compact && (
        <div className="wp-task-ctl">
          <Cell type="date" value={t.due} aria-label="Due date" onCommit={v => set({ due: v })} />
          <select className="wp-cell" value={t.who} aria-label="Who" onChange={e => set({ who: e.target.value })}>
            {WHO.map(w => <option key={w}>{w}</option>)}
          </select>
          <button className="wp-x" aria-label={`Delete task: ${t.t}`} onClick={() => edit([del('tasks', t.id)])}>&times;</button>
        </div>
      )}
    </div>
  );
}

const FILTERS = [
  { key: 'open', label: 'Open', f: (t: Task, today: string) => !t.done },
  { key: 'late', label: 'Overdue', f: (t: Task, today: string) => !t.done && !!t.due && t.due < today },
  { key: 'Tom', label: 'Tom', f: (t: Task) => !t.done && t.who === 'Tom' },
  { key: 'Angelina', label: 'Angelina', f: (t: Task) => !t.done && t.who === 'Angelina' },
  { key: 'Both', label: 'Both', f: (t: Task) => !t.done && t.who === 'Both' },
  { key: 'done', label: 'Done', f: (t: Task) => t.done },
  { key: 'all', label: 'All', f: () => true },
] as const;

export function PlanView({ plan, edit, today }: { plan: Plan; edit: Edit; today: string }) {
  const [filter, setFilter] = useState<string>('open');
  const [t, setT] = useState('');
  const [due, setDue] = useState('');
  const [who, setWho] = useState<string>('Both');
  const all = sorted(plan.tasks);
  const f = FILTERS.find(x => x.key === filter) ?? FILTERS[0];
  const shown = all.filter(x => f.f(x, today)).sort(byDue);
  const missing = templateTaskOps().filter(o => !(o.id in plan.tasks));

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!t.trim()) return;
    edit([put('tasks', newId('t'), { t: t.trim(), due, who, done: false, notes: '' })]);
    setT('');
    setDue('');
  };

  let month = '';
  return (
    <>
      <h2>Planning checklist</h2>
      <form className="wp-add" onSubmit={add}>
        <Field label="New task" value={t} onChange={e => setT(e.target.value)} placeholder="What needs doing" wrapClassName="wp-grow" id="new-task" />
        <Field label="Due" type="date" value={due} onChange={e => setDue(e.target.value)} id="new-task-due" />
        <SelectField label="Who" value={who} onChange={e => setWho(e.target.value)} id="new-task-who">
          {WHO.map(w => <option key={w}>{w}</option>)}
        </SelectField>
        <Button type="submit" tone="primary">Add task</Button>
      </form>
      {all.length === 0 ? (
        <Empty action={<Button tone="primary" onClick={() => edit(templateTaskOps())} data-testid="load-plan">Load the recommended plan</Button>}>
          No tasks yet. The recommended plan has 35 tasks worked back from 13 August and 27 to 29 August 2027.
        </Empty>
      ) : (
        <>
          <div className="wp-filters" role="group" aria-label="Show">
            {FILTERS.map(x => (
              <button key={x.key} className="wp-chip" aria-pressed={filter === x.key} onClick={() => setFilter(x.key)}>
                {x.label} ({all.filter(y => x.f(y, today)).length})
              </button>
            ))}
          </div>
          {shown.length === 0 && <p className="wp-soft">Nothing here.</p>}
          {shown.map(x => {
            const m = x.due ? fmtDate(x.due, { month: 'long', year: 'numeric' }) : 'No date';
            const head = m !== month ? <h3 className="wp-month">{m}</h3> : null;
            month = m;
            return (
              <div key={x.id}>
                {head}
                <TaskRow t={x} edit={edit} today={today} />
              </div>
            );
          })}
          {missing.length > 0 && missing.length < templateTaskOps().length && (
            <p className="wp-soft wp-small wp-gap">
              {missing.length} recommended {missing.length === 1 ? 'task is' : 'tasks are'} not on your plan.{' '}
              <button className="wp-link" onClick={() => edit(missing)}>Add them back</button>
            </p>
          )}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  // A leading = + - @ would run as a formula in a spreadsheet: quote it as text.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function downloadGuests(guests: (Guest & { id: string })[]) {
  const head = ['Name', 'Guest of', 'People', ...EVENTS.map(e => e.name), 'Reply', 'Dietary and notes'];
  const rows = guests.map(g => [g.name, g.side, g.n, ...EVENTS.map(e => (g.ev[e.key] ? 'Yes' : '')), g.rsvp, g.diet]);
  const csv = [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'guest-list.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function GuestsView({ plan, edit }: { plan: Plan; edit: Edit }) {
  const [name, setName] = useState('');
  const [side, setSide] = useState<string>('Both');
  const [n, setN] = useState('1');
  const [q, setQ] = useState('');
  const heads = headcounts(plan);
  const all = sorted(plan.guests);
  const shown = useMemo(
    () => all.filter(g => !q || g.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)),
    [all, q],
  );

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    edit([put('guests', newId('g'), { name: name.trim(), side, n: Number(n) || 1, ev: { reg: false, fri: true, sat: true, sun: true }, rsvp: 'Awaiting', diet: '' })]);
    setName('');
    setN('1');
  };

  return (
    <>
      <h2>Guest list</h2>
      <div className="wp-counts">
        {EVENTS.map(e => (
          <div key={e.key}><b>{heads[e.key].invited}</b>{e.name}, {heads[e.key].yes} yes</div>
        ))}
        <div><b>{countPeople(all)}</b>people on the list</div>
      </div>
      <form className="wp-add" onSubmit={add}>
        <Field label="Name" value={name} onChange={e => setName(e.target.value)} placeholder="A guest, a couple or a family" wrapClassName="wp-grow" id="new-guest" />
        <SelectField label="Guest of" value={side} onChange={e => setSide(e.target.value)} id="new-guest-side">
          {WHO.map(w => <option key={w}>{w}</option>)}
        </SelectField>
        <Field label="People" type="number" min={1} max={20} value={n} onChange={e => setN(e.target.value)} id="new-guest-n" wrapClassName="wp-narrow" />
        <Button type="submit" tone="primary">Add guest</Button>
      </form>
      {all.length === 0 ? (
        <Empty>No guests yet. Add each household once, set how many people it is, then tick the events they are invited to. New guests start invited to the three Lakes days.</Empty>
      ) : (
        <>
          <div className="wp-add">
            <Field label="Search" value={q} onChange={e => setQ(e.target.value)} placeholder="Filter by name" wrapClassName="wp-grow" id="guest-search" />
            <Button onClick={() => downloadGuests(shown)}>Download as CSV</Button>
          </div>
          <div className="wp-scroll">
            <table className="wp-table wp-stack">
              <thead>
                <tr><th>Name</th><th>Of</th><th>People</th>{EVENTS.map(e => <th key={e.key}>{e.name.split(' ')[0] === 'The' ? 'Saturday' : e.name.split(' ')[0]}</th>)}<th>Reply</th><th>Dietary and notes</th><th><span className="wp-sr">Remove</span></th></tr>
              </thead>
              <tbody>
                {shown.map(g => {
                  const set = (patch: Partial<Guest>) => edit([put('guests', g.id, { ...g, ...patch })]);
                  return (
                    <tr key={g.id} data-testid="guest">
                      <td data-l="Name"><Cell value={g.name} aria-label="Name" onCommit={v => v.trim() && set({ name: v.trim() })} /></td>
                      <td data-l="Of">
                        <select className="wp-cell" value={g.side} aria-label="Guest of" onChange={e => set({ side: e.target.value })}>
                          {WHO.map(w => <option key={w}>{w}</option>)}
                        </select>
                      </td>
                      <td data-l="People"><Cell type="number" min={1} max={20} className="wp-num" value={g.n} aria-label="People" onCommit={v => set({ n: Number(v) || 1 })} /></td>
                      {EVENTS.map(e => (
                        <td key={e.key} data-l={e.name}>
                          <label className="wp-tick">
                            <input type="checkbox" className="wp-check" checked={!!g.ev[e.key]} aria-label={`${g.name}: ${e.name}`} onChange={ev => set({ ev: { ...g.ev, [e.key]: ev.target.checked } })} />
                          </label>
                        </td>
                      ))}
                      <td data-l="Reply">
                        <select className="wp-cell" value={g.rsvp} aria-label="Reply" onChange={e => set({ rsvp: e.target.value })}>
                          {RSVP.map(w => <option key={w}>{w}</option>)}
                        </select>
                      </td>
                      <td data-l="Dietary and notes"><Cell value={g.diet} aria-label="Dietary and notes" onCommit={v => set({ diet: v })} /></td>
                      <td data-l=""><button className="wp-x" aria-label={`Remove ${g.name}`} onClick={() => edit([del('guests', g.id)])}>&times;</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------

const EVENT_LABEL: Record<string, string> = { all: 'Whole wedding', reg: 'Registry', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

export function BudgetView({ plan, edit }: { plan: Plan; edit: Edit }) {
  const [cat, setCat] = useState('');
  const [est, setEst] = useState('');
  const [ev, setEv] = useState('sat');
  const [fd, setFd] = useState(false);
  const settings = plan.settings.main ?? { target: 0, title: '' };
  const tot = budgetTotals(plan);
  const lines = sorted(plan.budget).sort((a, b) => a.id.localeCompare(b.id));
  const capped = lines.filter(b => !b.fd);
  const food = lines.filter(b => b.fd);
  const over = tot.left < 0;
  const pct = (n: number) => `${Math.min(100, tot.cap ? (n / tot.cap) * 100 : 0)}%`;

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!cat.trim()) return;
    edit([put('budget', newId('z'), { cat: cat.trim(), sup: '', est: Number(est) || 0, act: 0, paid: 0, fd, ev })]);
    setCat('');
    setEst('');
  };

  const table = (rows: typeof lines, title: string, note: string, sum: { est: number; act: number; paid: number }) => (
    <section className="wp-gap" data-testid={rows === food ? 'budget-fd' : 'budget-capped'}>
      <h3>{title}</h3>
      <p className="wp-soft wp-small">{note}</p>
      {rows.length === 0 ? (
        <p className="wp-soft">No lines yet.</p>
      ) : (
        <div className="wp-scroll">
          <table className="wp-table wp-stack">
            <thead><tr><th>Item</th><th>For</th><th>Supplier</th><th>Estimate</th><th>Quote or actual</th><th>Paid</th><th><span className="wp-sr">Move or remove</span></th></tr></thead>
            <tbody>
              {rows.map(b => {
                const set = (patch: Partial<BudgetLine>) => edit([put('budget', b.id, { ...b, ...patch })]);
                return (
                  <tr key={b.id} data-testid="budget-line">
                    <td data-l="Item"><Cell value={b.cat} aria-label="Item" onCommit={v => set({ cat: v })} /></td>
                    <td data-l="For">
                      <select className="wp-cell" value={b.ev} aria-label={`${b.cat}: for`} onChange={e => set({ ev: e.target.value })}>
                        {BUDGET_EVENTS.map(k => <option key={k} value={k}>{EVENT_LABEL[k]}</option>)}
                      </select>
                    </td>
                    <td data-l="Supplier"><Cell value={b.sup} aria-label={`${b.cat}: supplier`} onCommit={v => set({ sup: v })} /></td>
                    {(['est', 'act', 'paid'] as const).map(f => (
                      <td key={f} data-l={f === 'est' ? 'Estimate' : f === 'act' ? 'Quote or actual' : 'Paid'}>
                        <Cell type="number" min={0} step={10} className="wp-num" value={b[f] || ''} aria-label={`${b.cat}: ${f === 'est' ? 'estimate' : f === 'act' ? 'quote or actual' : 'paid'}`} onCommit={v => set({ [f]: Number(v) || 0 })} />
                      </td>
                    ))}
                    <td data-l="" className="wp-row-ctl">
                      <button className="wp-link wp-small" onClick={() => set({ fd: !b.fd })}>{b.fd ? 'Move into budget' : 'Food and drink'}</button>
                      <button className="wp-x" aria-label={`Remove ${b.cat}`} onClick={() => edit([del('budget', b.id)])}>&times;</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot><tr><th>Total</th><th /><th /><th>{gbp(sum.est)}</th><th>{gbp(sum.act)}</th><th>{gbp(sum.paid)}</th><th /></tr></tfoot>
          </table>
        </div>
      )}
    </section>
  );

  return (
    <>
      <h2>Budget</h2>
      <div className="wp-budget-head" data-testid="budget-head">
        <div className="wp-budget-cap">
          <div className="wp-soft wp-small">Budget before food and drink</div>
          <div className="wp-big">{gbp(tot.cap)}</div>
          <div className={over ? 'wp-late' : 'wp-soft'} data-testid="budget-left">
            {over ? `Over by ${gbp(-tot.left)}` : `${gbp(tot.left)} left to allocate`}
          </div>
          <label className="wp-lab" htmlFor="budget-target">Change the budget</label>
          <Cell id="budget-target" type="number" min={0} step={500} value={settings.target || ''} placeholder={String(tot.cap)} onCommit={v => edit([put('settings', 'main', { ...settings, target: Number(v) || 0 })])} />
        </div>
        <div>
          <div className="wp-stack-bar" aria-hidden="true">
            <i className="wp-seg-paid" style={{ width: pct(tot.capped.paid) }} />
            <i className="wp-seg-act" style={{ width: pct(Math.max(0, tot.capped.act - tot.capped.paid)) }} />
            <i className={over ? 'wp-seg-over' : 'wp-seg-est'} style={{ width: pct(Math.max(0, tot.capped.expected - Math.max(tot.capped.act, tot.capped.paid))) }} />
          </div>
          <div className="wp-legend wp-small">
            <span><i className="wp-seg-paid" />Paid {gbp(tot.capped.paid)}</span>
            <span><i className="wp-seg-act" />Quoted or committed {gbp(tot.capped.act)}</span>
            <span><i className="wp-seg-est" />Expected in all {gbp(tot.capped.expected)}</span>
          </div>
          <div className="wp-by-event">
            {BUDGET_EVENTS.map(k => (
              <div key={k} className="wp-ev-row">
                <span>{EVENT_LABEL[k]}</span>
                <span className="wp-ev-bar"><i style={{ width: pct(tot.byEvent[k]) }} /></span>
                <b>{gbp(tot.byEvent[k])}</b>
              </div>
            ))}
          </div>
          <p className="wp-soft wp-small">
            Expected uses each line's quote or actual once there is one, and its estimate until then. Food and drink
            sits outside the budget: {tot.fd.expected ? `${gbp(tot.fd.expected)} so far, ${gbp(tot.all.expected)} all in.` : 'price it once you have numbers and a caterer.'}
          </p>
        </div>
      </div>

      <PerHead plan={plan} edit={edit} />

      <form className="wp-add wp-gap" onSubmit={add}>
        <Field label="Item" value={cat} onChange={e => setCat(e.target.value)} placeholder="For example Fireworks" wrapClassName="wp-grow" id="new-line" />
        <SelectField label="For" value={ev} onChange={e => setEv(e.target.value)} id="new-line-ev">
          {BUDGET_EVENTS.map(k => <option key={k} value={k}>{EVENT_LABEL[k]}</option>)}
        </SelectField>
        <Field label="Estimate" type="number" min={0} value={est} onChange={e => setEst(e.target.value)} id="new-line-est" wrapClassName="wp-narrow" />
        <SelectField label="Counts as" value={fd ? 'fd' : 'budget'} onChange={e => setFd(e.target.value === 'fd')} id="new-line-fd">
          <option value="budget">Within the budget</option>
          <option value="fd">Food and drink</option>
        </SelectField>
        <Button type="submit" tone="primary">Add line</Button>
      </form>

      {lines.length === 0 ? (
        <Empty action={<Button tone="primary" onClick={() => edit(templateBudgetOps())} data-testid="load-budget">Load the {gbp(DEFAULT_CAP)} split</Button>}>
          No budget lines yet. Load a starting split of the budget across the weekend: no venue hire, since the Lakes days
          are on the estate, a marquee in The Long Orchard, bartenders for Friday at home, and food and drink kept to
          one side. Then replace each estimate with real quotes.
        </Empty>
      ) : (
        <>
          {table(capped, `Within the ${gbp(tot.cap)}`, 'Everything but food and drink.', tot.capped)}
          {table(food, 'Food and drink', 'Outside the budget: it follows the guest numbers and the caterer.', tot.fd)}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------

/**
 * Food and drink per head against target, per day. The guest cap and the target per head are the two
 * numbers to set before any caterer quotes; the per-head figure is the one to watch every week.
 */
function PerHead({ plan, edit }: { plan: Plan; edit: Edit }) {
  const food = foodPerHead(plan);
  return (
    <section className="wp-gap" data-testid="per-head">
      <h3>Food and drink per head</h3>
      <p className="wp-soft wp-small">
        Set a guest cap and a target per head for each day before any caterer quotes. The day is costed on the
        cap once it is set, on the invited headcount until then. Lines tagged to the whole wedding are left out.
      </p>
      <div className="wp-scroll">
        <table className="wp-table wp-stack">
          <thead><tr><th>Day</th><th>Guest cap</th><th>Target per head</th><th>Target</th><th>Priced so far</th><th>Per head now</th></tr></thead>
          <tbody>
            {EVENTS.map(e => {
              const d = plan.events[e.key] ?? NO_DETAIL;
              const f = food[e.key];
              const set = (patch: Partial<EventDetail>) => edit([put('events', e.key, { ...d, ...patch })]);
              return (
                <tr key={e.key} data-testid={`per-head-${e.key}`}>
                  <td data-l="Day">{DAY_NAME[e.key]}</td>
                  <td data-l="Guest cap">
                    <Cell type="number" min={0} step={5} className="wp-num" value={d.cap || ''} placeholder={f.invited ? String(f.invited) : ''} aria-label={`${DAY_NAME[e.key]}: guest cap`} onCommit={v => set({ cap: Number(v) || 0 })} />
                    {f.overCap && <div className="wp-late wp-small">{f.invited} invited</div>}
                  </td>
                  <td data-l="Target per head">
                    <Cell type="number" min={0} step={5} className="wp-num" value={d.pp || ''} aria-label={`${DAY_NAME[e.key]}: target per head`} onCommit={v => set({ pp: Number(v) || 0 })} />
                  </td>
                  <td data-l="Target">{f.target ? gbp(f.target) : '-'}</td>
                  <td data-l="Priced so far">{f.expected ? gbp(f.expected) : '-'}</td>
                  <td data-l="Per head now" className={f.status === 'over' ? 'wp-late' : ''}>
                    {f.basis && f.expected ? `${gbp(f.perHead)}${f.status === 'over' ? `, over by ${gbp(f.perHead - f.pp)}` : ''}` : '-'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The marquee brief as plain text, ready to send to every supplier. */
function briefText(spec: Spec, guests: number): string {
  const items = SPEC_ITEMS.filter(x => spec.need[x.key]).map(x => `- ${x.label}`);
  return [
    'Marquee for a private wedding in The Long Orchard, Lake District, August bank holiday weekend 2027.',
    `Main event Saturday 28 August 2027${spec.need.sun ? ', with a lunch under the same cover on Sunday 29 August' : ''}.`,
    `Guests: ${guests || 'to be confirmed'}, seated for dinner, then an evening party.`,
    `Timing: ${spec.days || 'to be agreed'}.`,
    'Please quote for:',
    ...items,
    spec.notes ? `Notes: ${spec.notes}` : '',
    'Please itemise the quote against each line above and state anything not included.',
  ].filter(Boolean).join('\n');
}

/**
 * The marquee tender: one written specification, every supplier quoting against it, compared line by
 * line. A free site swaps one venue fee for separate purchases, and the marquee is the largest.
 */
function MarqueeTender({ plan, edit }: { plan: Plan; edit: Edit }) {
  const t = tender(plan);
  const spec = t.spec;
  const heads = headcounts(plan);
  const guests = spec.guests || plan.events.sat?.cap || heads.sat.invited;
  const [copied, setCopied] = useState('');
  const setSpec = (patch: Partial<Spec>) => edit([put('spec', 'marquee', { ...spec, ...patch })]);
  const sup = (id: string) => plan.suppliers[id];
  const addMarquee = () => edit([put('suppliers', newId('s'), { name: `Marquee supplier ${t.quotes.length + 1}`, role: 'Marquee', st: 'Researching', contact: '', quote: 0, dep: '', notes: '', cov: {} })]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(briefText(spec, guests));
      setCopied('Copied. Paste it into an email to each supplier.');
    } catch {
      setCopied('Could not copy here. Select the brief below and copy it.');
    }
  };
  return (
    <section className="wp-tender" data-testid="tender">
      <h2>Marquee tender</h2>
      <p className="wp-soft">
        Every supplier quotes against the same written brief, so the quotes compare like for like.{' '}
        {t.done ? `Done: ${t.complete} complete quotes in. Choose on the full picture, not the lowest figure alone.` : `Not done until ${QUOTES_WANTED} complete quotes are in: ${t.complete} so far.`}
      </p>
      <div className="wp-two">
        <div className="wp-budget-cap" data-testid="spec">
          <h3>The specification</h3>
          <label className="wp-lab" htmlFor="spec-guests">Guests</label>
          <Cell id="spec-guests" type="number" min={0} step={5} value={spec.guests || ''} placeholder={guests ? String(guests) : 'Saturday guest cap'} onCommit={v => setSpec({ guests: Number(v) || 0 })} />
          <div className="wp-spec-items">
            {SPEC_ITEMS.map(x => (
              <label key={x.key} className="wp-spec-item">
                <input type="checkbox" className="wp-check" checked={!!spec.need[x.key]} onChange={e => setSpec({ need: { ...spec.need, [x.key]: e.target.checked } })} />
                {x.label}
              </label>
            ))}
          </div>
          <label className="wp-lab" htmlFor="spec-days">Up and down</label>
          <Cell id="spec-days" value={spec.days} placeholder={SPEC_DEFAULT.days} onCommit={v => setSpec({ days: v })} />
          <label className="wp-lab" htmlFor="spec-notes">Anything else for the brief</label>
          <Notes id="spec-notes" value={spec.notes} onCommit={v => setSpec({ notes: v })} />
          <div className="wp-gap">
            <Button onClick={copy} data-testid="copy-brief">Copy the brief</Button>
            <p className="wp-soft wp-small" aria-live="polite">{copied}</p>
          </div>
          <details>
            <summary className="wp-small">Show the brief</summary>
            <pre className="wp-brief" data-testid="brief">{briefText(spec, guests)}</pre>
          </details>
        </div>
        <div>
          <h3>Quotes against the specification</h3>
          {t.quotes.length === 0 ? (
            <Empty action={<Button tone="primary" onClick={addMarquee} data-testid="add-marquee">Add a marquee supplier</Button>}>
              No marquee suppliers yet. Add three, send each the same brief, then tick what each quote includes.
            </Empty>
          ) : (
            <>
              <div className="wp-scroll">
                <table className="wp-table wp-compare" data-testid="compare">
                  <thead>
                    <tr>
                      <th>Included</th>
                      {t.quotes.map(q => <th key={q.id}>{q.name}{q.id === t.best ? <div className="wp-best">Lowest complete</div> : null}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {SPEC_ITEMS.filter(x => spec.need[x.key]).map(x => (
                      <tr key={x.key}>
                        <td>{x.label}</td>
                        {t.quotes.map(q => {
                          const s = sup(q.id);
                          return (
                            <td key={q.id}>
                              <label className="wp-tick">
                                <input type="checkbox" className="wp-check" checked={!!s.cov[x.key]} aria-label={`${q.name} includes ${x.label}`} onChange={e => edit([put('suppliers', q.id, { ...s, cov: { ...s.cov, [x.key]: e.target.checked } })])} />
                              </label>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Quote</th>
                      {t.quotes.map(q => (
                        <th key={q.id}>
                          <Cell type="number" min={0} step={100} className="wp-num" value={q.quote || ''} aria-label={`${q.name}: quote`} onCommit={v => edit([put('suppliers', q.id, { ...sup(q.id), quote: Number(v) || 0 })])} />
                        </th>
                      ))}
                    </tr>
                    <tr>
                      <th>Status</th>
                      {t.quotes.map(q => (
                        <td key={q.id} className={q.complete ? '' : 'wp-late'} data-testid="quote-status">
                          {q.complete ? 'Complete' : !q.quote ? 'No figure yet' : `${q.gaps.length} ${q.gaps.length === 1 ? 'gap' : 'gaps'}`}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="wp-soft wp-small">
                A quote with gaps is not cheaper until the missing items are priced. Ask the supplier to add them, then compare.
              </p>
              <Button onClick={addMarquee} data-testid="add-marquee">Add a marquee supplier</Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

export function SuppliersView({ plan, edit }: { plan: Plan; edit: Edit }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const list = sorted(plan.suppliers).sort(
    (a, b) => SUPPLIER_STATUS.indexOf(a.st as never) - SUPPLIER_STATUS.indexOf(b.st as never) || a.name.localeCompare(b.name),
  );
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    edit([put('suppliers', newId('s'), { name: name.trim(), role: role.trim(), st: 'Researching', contact: '', quote: 0, dep: '', notes: '', cov: {} })]);
    setName('');
    setRole('');
  };
  return (
    <>
      <MarqueeTender plan={plan} edit={edit} />
      <h2 className="wp-gap">Suppliers</h2>
      <form className="wp-add" onSubmit={add}>
        <Field label="Supplier" value={name} onChange={e => setName(e.target.value)} placeholder="Business name" wrapClassName="wp-grow" id="new-supplier" />
        <Field label="Role" value={role} onChange={e => setRole(e.target.value)} placeholder="Marquee, photographer" id="new-supplier-role" />
        <Button type="submit" tone="primary">Add supplier</Button>
      </form>
      {list.length === 0 ? (
        <Empty>No suppliers yet. Log every supplier you contact here, so quotes, contacts and deposit dates live in one place.</Empty>
      ) : (
        <div className="wp-cards">
          {list.map(s => {
            const set = (patch: Partial<Supplier>) => edit([put('suppliers', s.id, { ...s, ...patch })]);
            return (
              <div className="wp-card" key={s.id} data-testid="supplier">
                <div className="wp-card-top">
                  <Cell className="wp-card-name" value={s.name} aria-label="Supplier name" onCommit={v => v.trim() && set({ name: v.trim() })} />
                  <button className="wp-x" aria-label={`Remove ${s.name}`} onClick={() => edit([del('suppliers', s.id)])}>&times;</button>
                </div>
                <label className="wp-lab" htmlFor={`${s.id}-role`}>Role</label>
                <Cell id={`${s.id}-role`} value={s.role} onCommit={v => set({ role: v })} />
                <label className="wp-lab" htmlFor={`${s.id}-st`}>Status</label>
                <select id={`${s.id}-st`} className="wp-cell" value={s.st} onChange={e => set({ st: e.target.value })}>
                  {SUPPLIER_STATUS.map(w => <option key={w}>{w}</option>)}
                </select>
                <label className="wp-lab" htmlFor={`${s.id}-contact`}>Contact</label>
                <Cell id={`${s.id}-contact`} value={s.contact} placeholder="Name, phone, email" onCommit={v => set({ contact: v })} />
                <div className="wp-pair">
                  <div>
                    <label className="wp-lab" htmlFor={`${s.id}-quote`}>Quote (GBP)</label>
                    <Cell id={`${s.id}-quote`} type="number" min={0} value={s.quote || ''} onCommit={v => set({ quote: Number(v) || 0 })} />
                  </div>
                  <div>
                    <label className="wp-lab" htmlFor={`${s.id}-dep`}>Deposit due</label>
                    <Cell id={`${s.id}-dep`} type="date" value={s.dep} onCommit={v => set({ dep: v })} />
                  </div>
                </div>
                <label className="wp-lab" htmlFor={`${s.id}-notes`}>Notes</label>
                <Notes id={`${s.id}-notes`} value={s.notes} onCommit={v => set({ notes: v })} />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function Notes({ id, value, onCommit }: { id: string; value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);
  return (
    <textarea
      id={id}
      className="wp-cell"
      rows={3}
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onFocus={() => (focused.current = true)}
      onBlur={() => {
        focused.current = false;
        if (draft !== value) onCommit(draft);
      }}
    />
  );
}

// ---------------------------------------------------------------------------------------------

export function SharingView({
  plan, edit, planId, role, people, setPeople, onLeft,
}: {
  plan: Plan; edit: Edit; planId: string; role: 'owner' | 'member'; people: Person[]; setPeople: (p: Person[]) => void; onLeft: () => void;
}) {
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const settings = plan.settings.main ?? { target: 0, title: '' };

  const member = async (action: 'add' | 'remove', who: string) => {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(planId)}&member=${action}`, {
        method: 'POST', headers: authHeaders(), body: JSON.stringify({ username: who }),
      });
      const body = await readJson(res);
      if (!res.ok) return setNote({ text: body?.message ?? `The server refused that (error ${res.status}).`, bad: true });
      if (body?.left) return onLeft();
      if (Array.isArray(body?.plan?.people)) setPeople(body!.plan.people);
      setNote({ text: action === 'add' ? `${who} now shares this plan.` : `${who} no longer shares this plan.`, bad: false });
      if (action === 'add') setUsername('');
    } catch {
      setNote({ text: 'Could not reach the server. Try again.', bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2>Sharing</h2>
      <div className="wp-two">
        <section>
          <h3>Who can see and edit this plan</h3>
          <ul className="wp-people">
            {people.map(p => (
              <li key={p.username} data-testid="person">
                <span>
                  <b>{p.username}</b>
                  {p.you ? ' (you)' : ''}
                  {p.owner ? ', started the plan' : ''}
                  {!p.hasAccess && <span className="wp-late"><br />Needs the planner turned on by an admin before they can open it.</span>}
                </span>
                {!p.owner && (role === 'owner' || p.you) && (
                  <Button size="small" tone="quiet" disabled={busy} onClick={() => member('remove', p.username)}>
                    {p.you ? 'Leave' : 'Remove'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {role === 'owner' ? (
            <form
              className="wp-add"
              onSubmit={e => {
                e.preventDefault();
                if (username.trim()) void member('add', username.trim());
              }}
            >
              <Field label="Add by portal username" value={username} onChange={e => setUsername(e.target.value)} wrapClassName="wp-grow" id="share-username" autoComplete="off" />
              <Button type="submit" tone="primary" disabled={busy}>Add</Button>
            </form>
          ) : (
            <p className="wp-soft">Only the person who started the plan can add people to it.</p>
          )}
          {note && <p className={note.bad ? 'wp-late' : 'wp-soft'} role="status">{note.text}</p>}
        </section>
        <section>
          <h3>Name of the plan</h3>
          <label className="wp-lab" htmlFor="plan-title">Shown at the top of every page</label>
          <Cell id="plan-title" value={settings.title} placeholder="Our wedding" maxLength={80} onCommit={v => edit([put('settings', 'main', { ...settings, title: v.trim() })])} />
          <p className="wp-soft wp-small wp-gap">
            Changes save as you make them and reach the other person within about 15 seconds, or as soon as they
            come back to the page. If you both change the same item at the same moment, the later change wins.
          </p>
        </section>
      </div>
    </>
  );
}
