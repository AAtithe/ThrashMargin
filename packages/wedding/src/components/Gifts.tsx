import { useState, type FormEvent } from 'react';
import { Button, Field, SelectField } from '../lib/Kit';
import { giftSummary, GIFT_KIND, GIFT_PRIORITY, GIVER_REL, MARRIAGE_GIFT_LIMIT, type Gift, type Plan, type Received } from '../../shared/plan';
import { fmtDate, gbp, newId } from '../util';
import { Cell, del, Empty, put, sorted, type Edit } from './Views';

const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

/** The list as plain text, for the wedding website. Funds read as funds, items as items. */
function listText(wishes: ReturnType<typeof giftSummary>['wishes']): string {
  const open = wishes.filter(w => !w.done);
  const lines = GIFT_PRIORITY.flatMap(p => open.filter(w => w.pri === p)).map(w =>
    w.fund
      ? `- ${w.item}: a fund towards it${w.where ? ` (${w.where})` : ''}`
      : `- ${w.item}${w.qty > 1 ? ` (${w.qty - w.got} still wanted)` : ''}${w.price ? `, about ${gbp(w.price)}` : ''}${w.where ? `, ${w.where}` : ''}`,
  );
  return ['Our gift list', '', 'Your being there is the gift. If you would like to give something, these are the things we would love:', '', ...lines].join('\n');
}

const STATUS_TEXT: Record<string, string> = {
  over: 'Over the wedding gift exemption before the wedding',
  after: 'Given after the legal marriage',
  undated: 'No date recorded',
};

export function GiftsView({ plan, edit }: { plan: Plan; edit: Edit }) {
  const sum = giftSummary(plan);
  const wishes = [...sum.wishes].sort((a, b) => GIFT_PRIORITY.indexOf(a.pri as never) - GIFT_PRIORITY.indexOf(b.pri as never) || a.item.localeCompare(b.item));
  const rec = sorted(plan.received).sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.from.localeCompare(b.from));
  const guestNames = [...new Set(Object.values(plan.guests).map(g => g.name.trim()).filter(Boolean))].sort();

  // Add a wish.
  const [item, setItem] = useState('');
  const [where, setWhere] = useState('');
  const [price, setPrice] = useState('');
  const [fund, setFund] = useState(false);
  const addWish = (e: FormEvent) => {
    e.preventDefault();
    if (!item.trim()) return;
    edit([put('gifts', newId('w'), { item: item.trim(), where: where.trim(), price: Number(price) || 0, qty: 1, pri: 'Would love', fund, notes: '' } satisfies Gift)]);
    setItem('');
    setWhere('');
    setPrice('');
    setFund(false); // a fund is the exception: the next line starts as a gift
  };

  // Log a gift.
  const [from, setFrom] = useState('');
  const [what, setWhat] = useState('');
  const [kind, setKind] = useState<string>('Gift');
  const [value, setValue] = useState('');
  const [gid, setGid] = useState('');
  const logGift = (e: FormEvent) => {
    e.preventDefault();
    if (!from.trim()) return;
    const wish = plan.gifts[gid];
    edit([put('received', newId('r'), {
      from: from.trim(), what: what.trim() || wish?.item || (kind === 'Money' ? 'Money' : ''), kind, value: Number(value) || 0,
      rel: 'Other', date: '', gid, thanked: false,
    } satisfies Received)]);
    setFrom('');
    setWhat('');
    setValue('');
    setGid('');
  };

  const [copied, setCopied] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(listText(wishes));
      setCopied('Copied. Paste it into the wedding website.');
    } catch {
      setCopied('Could not copy here. Open the list below and copy it.');
    }
  };

  return (
    <>
      <h2>Gifts</h2>
      <div className="wp-gift-stats" data-testid="gift-stats">
        <div><b>{wishes.length}</b>on the list{sum.listValue ? `, about ${gbp(sum.listValue)}` : ''}</div>
        <div><b>{sum.received}</b>received{sum.money ? `, ${gbp(sum.money)} in money` : ''}</div>
        <div className={sum.toThank ? 'wp-late' : ''}><b>{sum.toThank}</b>thank-you {sum.toThank === 1 ? 'note' : 'notes'} to write</div>
      </div>

      <section className="wp-gap" data-testid="wish-list">
        <h3>The list</h3>
        <p className="wp-soft wp-small">
          What you would love, and where to buy it. A fund (the honeymoon, say) has a target rather than a
          quantity. What has arrived is counted from the gifts you log below, so the two never disagree.
        </p>
        <form className="wp-add" onSubmit={addWish}>
          <Field label="Item or fund" value={item} onChange={e => setItem(e.target.value)} placeholder="For example Honeymoon" wrapClassName="wp-grow" id="new-wish" />
          <Field label="Where (shop or link)" value={where} onChange={e => setWhere(e.target.value)} id="new-wish-where" />
          <Field label={fund ? 'Target' : 'Price'} type="number" min={0} value={price} onChange={e => setPrice(e.target.value)} id="new-wish-price" wrapClassName="wp-narrow" />
          <SelectField label="Kind" value={fund ? 'fund' : 'item'} onChange={e => setFund(e.target.value === 'fund')} id="new-wish-kind">
            <option value="item">A gift</option>
            <option value="fund">A fund</option>
          </SelectField>
          <Button type="submit" tone="primary">Add to the list</Button>
        </form>
        {wishes.length === 0 ? (
          <Empty>Nothing on the list yet. Add what you would love, with where to buy it, then copy the list for the wedding website.</Empty>
        ) : (
          <>
            <div className="wp-scroll">
              <table className="wp-table wp-stack">
                <thead><tr><th>Item or fund</th><th>Where</th><th>Price or target</th><th>How many</th><th>Arrived</th><th>Priority</th><th><span className="wp-sr">Remove</span></th></tr></thead>
                <tbody>
                  {wishes.map(w => {
                    const set = (patch: Partial<Gift>) => edit([put('gifts', w.id, { ...plan.gifts[w.id], ...patch })]);
                    return (
                      <tr key={w.id} data-testid="wish" className={w.done ? 'wp-done-row' : ''}>
                        <td data-l="Item"><Cell value={w.item} aria-label="Item" onCommit={v => v.trim() && set({ item: v.trim() })} /></td>
                        <td data-l="Where">
                          <Cell value={w.where} aria-label={`${w.item}: where`} onCommit={v => set({ where: v.trim() })} />
                          {isUrl(w.where) && <a className="wp-small wp-open-link" href={w.where.trim()} target="_blank" rel="noopener noreferrer">Open the link</a>}
                        </td>
                        <td data-l={w.fund ? 'Target' : 'Price'}><Cell type="number" min={0} className="wp-num" value={w.price || ''} aria-label={`${w.item}: ${w.fund ? 'target' : 'price'}`} onCommit={v => set({ price: Number(v) || 0 })} /></td>
                        <td data-l="How many">
                          {w.fund ? <span className="wp-soft">Fund</span> : <Cell type="number" min={1} max={50} className="wp-num" value={w.qty} aria-label={`${w.item}: how many`} onCommit={v => set({ qty: Number(v) || 1 })} />}
                        </td>
                        <td data-l="Arrived" data-testid="wish-got">
                          {w.fund ? `${gbp(w.got)}${w.price ? ` of ${gbp(w.price)}` : ''}` : `${w.got} of ${w.qty}`}
                          {w.done ? ' (done)' : ''}
                        </td>
                        <td data-l="Priority">
                          <select className="wp-cell" value={w.pri} aria-label={`${w.item}: priority`} onChange={e => set({ pri: e.target.value })}>
                            {GIFT_PRIORITY.map(p => <option key={p}>{p}</option>)}
                          </select>
                        </td>
                        <td data-l=""><button className="wp-x" aria-label={`Remove ${w.item}`} onClick={() => edit([del('gifts', w.id)])}>&times;</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="wp-gap">
              <Button onClick={copy} data-testid="copy-list">Copy the list for the website</Button>
              <p className="wp-soft wp-small" aria-live="polite">{copied}</p>
              <details>
                <summary className="wp-small">Show the list as it will be copied</summary>
                <pre className="wp-brief" data-testid="list-text">{listText(wishes)}</pre>
              </details>
            </div>
          </>
        )}
      </section>

      <section className="wp-gap" data-testid="received">
        <h3>Gifts received</h3>
        <p className="wp-soft wp-small">
          Log each gift the day it arrives: who, what, and whether you have thanked them. Cards collected at the
          Saturday need one person to gather and log them, or they go missing.
        </p>
        <form className="wp-add" onSubmit={logGift}>
          <Field label="From" value={from} onChange={e => setFrom(e.target.value)} list="wp-guest-names" wrapClassName="wp-grow" id="new-gift-from" />
          <datalist id="wp-guest-names">{guestNames.map(n => <option key={n} value={n} />)}</datalist>
          <Field label="What" value={what} onChange={e => setWhat(e.target.value)} id="new-gift-what" />
          <SelectField label="Gift or money" value={kind} onChange={e => setKind(e.target.value)} id="new-gift-kind">
            {GIFT_KIND.map(k => <option key={k}>{k}</option>)}
          </SelectField>
          <Field label="Value" type="number" min={0} value={value} onChange={e => setValue(e.target.value)} id="new-gift-value" wrapClassName="wp-narrow" />
          <SelectField label="From the list" value={gid} onChange={e => setGid(e.target.value)} id="new-gift-wish">
            <option value="">Not on the list</option>
            {wishes.map(w => <option key={w.id} value={w.id}>{w.item}</option>)}
          </SelectField>
          <Button type="submit" tone="primary">Log the gift</Button>
        </form>
        {rec.length === 0 ? (
          <Empty>No gifts logged yet.</Empty>
        ) : (
          <div className="wp-scroll">
            <table className="wp-table wp-stack">
              <thead><tr><th>Thanked</th><th>From</th><th>What</th><th>Gift or money</th><th>Value</th><th>Giver is</th><th>Date</th><th>From the list</th><th><span className="wp-sr">Remove</span></th></tr></thead>
              <tbody>
                {rec.map(r => {
                  const set = (patch: Partial<Received>) => edit([put('received', r.id, { ...plan.received[r.id], ...patch })]);
                  return (
                    <tr key={r.id} data-testid="gift">
                      <td data-l="Thanked">
                        <label className="wp-tick">
                          <input type="checkbox" className="wp-check" checked={r.thanked} aria-label={`Thanked ${r.from}`} onChange={e => set({ thanked: e.target.checked })} />
                        </label>
                      </td>
                      <td data-l="From"><Cell value={r.from} aria-label="From" list="wp-guest-names" onCommit={v => v.trim() && set({ from: v.trim() })} /></td>
                      <td data-l="What"><Cell value={r.what} aria-label={`${r.from}: what`} onCommit={v => set({ what: v })} /></td>
                      <td data-l="Gift or money">
                        <select className="wp-cell" value={r.kind} aria-label={`${r.from}: gift or money`} onChange={e => set({ kind: e.target.value })}>
                          {GIFT_KIND.map(k => <option key={k}>{k}</option>)}
                        </select>
                      </td>
                      <td data-l="Value"><Cell type="number" min={0} className="wp-num" value={r.value || ''} aria-label={`${r.from}: value`} onCommit={v => set({ value: Number(v) || 0 })} /></td>
                      <td data-l="Giver is">
                        {r.kind === 'Money' ? (
                          <select className="wp-cell" value={r.rel} aria-label={`${r.from}: giver is`} onChange={e => set({ rel: e.target.value })}>
                            {GIVER_REL.map(k => <option key={k}>{k}</option>)}
                          </select>
                        ) : <span className="wp-soft">-</span>}
                      </td>
                      <td data-l="Date"><Cell type="date" value={r.date} aria-label={`${r.from}: date`} onCommit={v => set({ date: v })} /></td>
                      <td data-l="From the list">
                        <select className="wp-cell" value={r.gid} aria-label={`${r.from}: from the list`} onChange={e => set({ gid: e.target.value })}>
                          <option value="">Not on the list</option>
                          {wishes.map(w => <option key={w.id} value={w.id}>{w.item}</option>)}
                        </select>
                      </td>
                      <td data-l=""><button className="wp-x" aria-label={`Remove the gift from ${r.from}`} onClick={() => edit([del('received', r.id)])}>&times;</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {sum.givers.length > 0 && (
        <section className="wp-gap" data-testid="givers">
          <h3>Money gifts and inheritance tax</h3>
          <p className="wp-soft wp-small">
            A gift made on or shortly before a marriage, and conditional on it, is exempt from inheritance tax up to{' '}
            {gbp(MARRIAGE_GIFT_LIMIT.Parent)} from a parent, {gbp(MARRIAGE_GIFT_LIMIT.Grandparent)} from a grandparent or
            from one of the couple to the other, and {gbp(MARRIAGE_GIFT_LIMIT.Other)} from anyone else, per giver. Your legal
            marriage is the registry on {fmtDate(sum.marriage, { day: 'numeric', month: 'long', year: 'numeric' })}, so
            money given at the Lakes weekend comes after it and does not normally qualify. Above the limit or after the
            date, the giver relies on their £3,000 annual exemption, gifts out of income, or the seven-year rule. The
            exemption is the giver's to claim; this is a record to share with them, not advice to them.
          </p>
          <div className="wp-scroll">
            <table className="wp-table wp-stack">
              <thead><tr><th>Giver</th><th>Giver is</th><th>Wedding gift limit</th><th>Given by the marriage</th><th>Given after</th><th>To look at</th></tr></thead>
              <tbody>
                {sum.givers.map(g => (
                  <tr key={g.name} data-testid="giver">
                    <td data-l="Giver">{g.name}</td>
                    <td data-l="Giver is">{g.rel}</td>
                    <td data-l="Wedding gift limit">{gbp(g.limit)}</td>
                    <td data-l="Given by the marriage">{gbp(g.before)}</td>
                    <td data-l="Given after">{g.after ? gbp(g.after) : '-'}</td>
                    <td data-l="To look at" className={g.flags.length ? 'wp-late' : ''}>
                      {g.flags.length ? g.flags.map(f => STATUS_TEXT[f]).join('. ') : 'Within the exemption'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
