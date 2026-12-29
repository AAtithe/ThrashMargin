import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Field, LiveRegion, SelectField, Toggle } from '../lib/Kit';
import { getToken } from '../lib/token';

/**
 * The Admin page's Email friends and family tab: a list of friends' and family's addresses and a sequence of ready-written
 * emails about the games to send them. The server does the work (api/_lib/outreach.ts): it fills in
 * each friend's first name, adds the unsubscribe footer, skips anyone who unsubscribed or already had
 * the email, and records every send. This screen only chooses, edits and confirms.
 */

const API = import.meta.env.VITE_API_URL ?? '';

interface Contact {
  id: string;
  email: string;
  name: string | null;
  status: 'active' | 'unsubscribed';
  addedAt: number;
  unsubscribedAt: number | null;
  sent: { template: string; sentAt: number }[];
}

interface Template {
  key: string;
  label: string;
  purpose: string;
  subject: string;
  body: string;
}

interface Monthly {
  enabled: boolean;
  day: number;
  autoWrite: boolean;
  note: string;
  lastMonth: string | null;
  /** CRON_SECRET is set, so Vercel's daily run is allowed in. */
  cron: boolean;
  /** 'YYYY-MM-DD' of the next run. */
  nextRun: string;
  nextMonth: string;
  nextMonthName: string;
  featured: string;
  due: number;
  dueLetter: number;
  resting: number;
}

interface Outreach {
  monthly: Monthly;
  sending: boolean;
  writer: boolean;
  from: string | null;
  portal: string;
  sequence: string[];
  templates: Template[];
  contacts: Contact[];
}

function headers(): HeadersInit {
  const token = getToken();
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

async function post(resource: string, body: unknown, method: 'POST' | 'PUT' = 'POST'): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await fetch(`${API}/api/admin/${resource}`, { method, headers: headers(), body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, data: { message: 'Could not reach the server, try again' } };
  }
}

const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] || 'there';
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const fmtRun = (ymd: string) => new Date(`${ymd}T09:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 'monthly-2027-01' is "January 2027 letter". */
const letterLabel = (key: string) => {
  const m = /^monthly-(\d{4})-(\d{2})$/.exec(key);
  return m ? `${MONTHS[Number(m[2]) - 1]} ${m[1]} letter` : null;
};
const thisMonth = () => new Date().toISOString().slice(0, 7);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The email exactly as it arrives: the server renders it (outreach-preview) and it is shown in a
 * frame with no scripts, at desktop or phone width. Re-rendered half a second after the last edit.
 */
function EmailPreview({ request, label }: { request: object | null; label: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState(false);
  const [height, setHeight] = useState(600);
  const frame = useRef<HTMLIFrameElement>(null);
  const seq = useRef(0);
  const key = JSON.stringify(request);

  useEffect(() => {
    if (!request) return;
    const n = ++seq.current;
    const t = window.setTimeout(async () => {
      const { ok, data } = await post('outreach-preview', request);
      if (n !== seq.current) return; // a newer edit has asked since
      if (!ok) { setError(data.message ?? 'Could not draw the preview'); return; }
      setError(null);
      // Links open in a new tab rather than inside the frame.
      setHtml(String(data.html).replace('<head>', '<head><base target="_blank">'));
    }, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const measure = () => {
    const doc = frame.current?.contentDocument;
    if (doc?.body) setHeight(Math.max(300, doc.documentElement.scrollHeight));
  };

  return (
    <div>
      <div style={st.previewBar}>
        <h3 style={{ ...st.h3, margin: 0 }}>{label}</h3>
        <div style={st.row}>
          <Toggle pressed={phone} onPressedChange={v => { setPhone(v); setHeight(600); }}>Phone width</Toggle>
        </div>
      </div>
      {error && <p style={st.bad}>{error}</p>}
      <div style={st.frameWrap}>
        {html === null
          ? <p style={{ ...st.soft, padding: 20 }}>Drawing the preview…</p>
          : (
            <iframe
              ref={frame}
              title={label}
              srcDoc={html}
              // No scripts. Same origin only so the frame's height can be read; the email has no scripts to run.
              sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
              onLoad={() => { measure(); window.setTimeout(measure, 400); }}
              style={{ ...st.frame, width: phone ? 390 : '100%', height }}
            />
          )}
      </div>
    </div>
  );
}

export default function AdminEmail({ onSent }: { onSent: () => void }) {
  const [data, setData] = useState<Outreach | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [sendIntro, setSendIntro] = useState(true);
  const [addNotice, setAddNotice] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [templateKey, setTemplateKey] = useState('hello');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [brief, setBrief] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);

  const load = useCallback(async (): Promise<Outreach | null> => {
    try {
      const res = await fetch(`${API}/api/admin/outreach`, { headers: headers() });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setLoadError(d.message ?? 'Could not load the friends list'); return null; }
      setData(d);
      setLoadError(null);
      return d;
    } catch {
      setLoadError('Could not reach the server, try again');
      return null;
    }
  }, []);

  /** Friends who can have this email: subscribed and, for an email in the sequence, not had it yet. */
  const dueFor = useCallback(
    (d: Outreach, key: string) =>
      d.contacts.filter(c => c.status === 'active' && (key === 'custom' || !c.sent.some(s => s.template === key))).map(c => c.id),
    [],
  );

  const pickTemplate = useCallback((d: Outreach, key: string) => {
    const t = d.templates.find(x => x.key === key);
    if (!t) return;
    setTemplateKey(key);
    setSubject(t.subject);
    setBody(t.body);
    setBrief('');
    setChosen(new Set(key === 'custom' ? [] : dueFor(d, key)));
  }, [dueFor]);

  useEffect(() => {
    load().then(d => {
      if (!d) return;
      // Open on the first email in the sequence that someone on the list is still due.
      const next = d.sequence.find(k => dueFor(d, k).length) ?? d.sequence[0];
      pickTemplate(d, next);
    });
  }, [load, dueFor, pickTemplate]);

  const template = data?.templates.find(t => t.key === templateKey);
  const edited = !!template && (subject !== template.subject || body !== template.body);
  const active = useMemo(() => (data?.contacts ?? []).filter(c => c.status === 'active'), [data]);
  const previewWho = useMemo(() => data?.contacts.find(c => chosen.has(c.id))?.name ?? null, [data, chosen]);
  const previewName = firstName(previewWho);
  const previewRequest = useMemo(
    () => (subject.trim() && body.trim() ? { subject, body, name: previewWho } : null),
    [subject, body, previewWho],
  );

  if (loadError && !data) return <p style={st.bad}>{loadError}</p>;
  if (!data) return <p style={st.soft}>Loading…</p>;

  const labelOf = (key: string) => letterLabel(key) ?? data.templates.find(t => t.key === key)?.label.replace(/^\d+\.\s*/, '') ?? key;
  const nextFor = (c: Contact) => data.sequence.find(k => !c.sent.some(s => s.template === k));

  /**
   * Adds people from `list` (one per line) and, when `sendIntro` is on, sends the newly added ones
   * the introduction straight away, exactly as written in the sequence (the server personalises it,
   * adds the unsubscribe footer and records it). Returns whether anything went wrong.
   */
  const addPeople = async (list: string, from: 'one' | 'paste'): Promise<boolean> => {
    setBusy(`add:${from}`);
    setAddNotice(null);
    const { ok, data: d } = await post('outreach-contacts', { list });
    if (!ok) { setBusy(null); setAddNotice({ tone: 'bad', text: d.message ?? 'Could not add them' }); return false; }
    const addedIds: string[] = d.addedIds ?? [];
    const parts = [d.added ? `Added ${plural(d.added, 'person', 'people')}.` : 'Nobody new added.'];
    if (d.existing) parts.push(`${plural(d.existing, 'address was', 'addresses were')} already on the list, so left as ${d.existing === 1 ? 'it was' : 'they were'}.`);
    if (d.rejected?.length) parts.push(`Not an email address: ${d.rejected.join(', ')}.`);
    let bad = !!d.rejected?.length || (from === 'one' && !d.added);
    const intro = data.templates.find(t => t.key === data.sequence[0]);
    if (sendIntro && data.sending && intro && addedIds.length) {
      const sent = await post('outreach-send', { template: intro.key, subject: intro.subject, body: intro.body, contactIds: addedIds });
      if (sent.ok) parts.push(`Sent ${addedIds.length === 1 ? 'them' : 'each of them'} the introduction, "${intro.subject}".`);
      else { bad = true; parts.push(`The introduction did not go: ${sent.data.message ?? 'the email service refused it'}. Send it from below.`); }
      onSent();
    }
    setBusy(null);
    setAddNotice({ tone: bad ? 'bad' : 'good', text: parts.join(' ') });
    if (from === 'paste') setPaste(d.rejected?.length ? d.rejected.join('\n') : '');
    const fresh = await load();
    // Newly added friends are due the email on screen, so they join the selection.
    if (fresh) setChosen(prev => new Set([...prev, ...dueFor(fresh, templateKey).filter(id => !data.contacts.some(c => c.id === id))]));
    return !bad;
  };

  const emailOk = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(newEmail.trim());
  const addOne = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailOk) return;
    const name = newName.replace(/[<>,;]/g, ' ').trim();
    const done = await addPeople(name ? `${name} <${newEmail.trim()}>` : newEmail.trim(), 'one');
    if (done) { setNewName(''); setNewEmail(''); }
  };
  const introLabel = data.templates.find(t => t.key === data.sequence[0])?.subject ?? 'the introduction';

  const remove = async (c: Contact) => {
    if (!window.confirm(`Take ${c.email} off the list? Their send history goes with them.`)) return;
    setBusy(`rm:${c.id}`);
    const { ok, data: d } = await post('outreach-remove', { id: c.id });
    setBusy(null);
    if (!ok) { setNotice({ tone: 'bad', text: d.message ?? 'Could not remove them' }); return; }
    setChosen(prev => { const n = new Set(prev); n.delete(c.id); return n; });
    load();
  };

  const write = async () => {
    setBusy('write');
    setNotice(null);
    const { ok, data: d } = await post('outreach-draft', { template: templateKey, ai: true, brief, subject, body });
    setBusy(null);
    if (!ok) { setNotice({ tone: 'bad', text: d.message ?? 'Claude could not write it' }); return; }
    setSubject(d.subject);
    setBody(d.body);
    setNotice({ tone: 'good', text: 'Claude has rewritten the draft. Read it through before sending.' });
  };

  const send = async (test: boolean) => {
    if (!test) {
      const n = chosen.size;
      if (!window.confirm(`Send "${subject}" to ${n} ${n === 1 ? 'friend' : 'friends'}? Each copy is addressed to them by first name.`)) return;
    }
    setBusy(test ? 'test' : 'send');
    setNotice(null);
    const { ok, data: d } = await post('outreach-send', { template: templateKey, subject, body, contactIds: [...chosen], test });
    setBusy(null);
    if (!ok) { setNotice({ tone: 'bad', text: d.message ?? 'Could not send it' }); return; }
    if (test) { setNotice({ tone: 'good', text: `Test sent to ${d.to}.` }); return; }
    const skipped = (d.skipped ?? []) as { email: string; reason: string }[];
    setNotice({
      tone: 'good',
      text: `Sent to ${d.sent} ${d.sent === 1 ? 'friend' : 'friends'}.${skipped.length ? ` Skipped: ${skipped.map(x => `${x.email} (${x.reason})`).join(', ')}.` : ''}`,
    });
    onSent();
    const fresh = await load();
    if (fresh) setChosen(new Set(templateKey === 'custom' ? [] : dueFor(fresh, templateKey)));
  };

  const toggle = (id: string) => setChosen(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const sendReason = !data.sending
    ? 'Sending is not set up yet (see above)'
    : !subject.trim() || !body.trim()
      ? 'Write a subject and the email first'
      : undefined;

  return (
    <div>
      {!data.sending && (
        <div style={st.warn}>
          <strong>Sending is not set up yet.</strong> You can add friends and draft emails now. To send, add these in the
          Vercel project's environment variables and redeploy: <code style={st.code}>RESEND_API_KEY</code> (from resend.com,
          after verifying your domain there) and <code style={st.code}>OUTREACH_FROM</code>, the sender, for example{' '}
          <code style={st.code}>Tom Stanley &lt;tom@yourdomain.co.uk&gt;</code>. Optional: <code style={st.code}>OUTREACH_REPLY_TO</code>{' '}
          and <code style={st.code}>PORTAL_URL</code>.
        </div>
      )}
      {data.sending && <p style={st.soft}>Emails go out from {data.from}. Links point at {data.portal}.</p>}

      <section style={st.section}>
        <h2 style={st.h2}>Friends and family ({active.length} subscribed)</h2>
        <p style={st.help}>
          Add someone you know and they can be sent the emails about the games. Their first name is used in the
          greeting; without one, emails open with "Hi there". Anyone who unsubscribes stays on the list as
          unsubscribed, so they cannot be emailed again by mistake.
        </p>

        <form onSubmit={addOne} style={st.addCard}>
          <h3 style={{ ...st.h3, margin: '0 0 10px' }}>Add someone</h3>
          <div style={st.addRow}>
            <Field label="First name, or full name" value={newName} onChange={e => setNewName(e.target.value)} maxLength={80} autoComplete="off" wrapStyle={{ flex: '1 1 200px' }} />
            <Field
              label="Email address"
              type="email"
              value={newEmail}
              onChange={e => setNewEmail(e.target.value)}
              maxLength={254}
              autoComplete="off"
              wrapStyle={{ flex: '2 1 260px' }}
            />
          </div>
          <div style={{ marginTop: 12 }}>
            <Toggle
              pressed={sendIntro && data.sending}
              onPressedChange={setSendIntro}
              disabled={!data.sending}
              disabledReason={!data.sending ? 'Sending is not set up yet (see above); they can be emailed once it is' : undefined}
            >
              Send them the introduction now ("{introLabel}")
            </Toggle>
          </div>
          <div style={st.row}>
            <Button tone="primary" type="submit" disabled={!emailOk || busy === 'add:one'} disabledReason={!newEmail.trim() ? 'Type an email address first' : !emailOk ? 'That is not a full email address yet' : undefined}>
              {busy === 'add:one' ? 'Adding…' : sendIntro && data.sending ? 'Add and send the introduction' : 'Add to the list'}
            </Button>
          </div>
          {addNotice && <p style={addNotice.tone === 'good' ? st.good : st.bad}>{addNotice.text}</p>}
          <LiveRegion message={addNotice?.text ?? ''} />
        </form>

        <details style={st.details}>
          <summary style={st.summary}>Add several people at once</summary>
          <p style={st.help}>
            One person per line, as <em>Name &lt;email&gt;</em>, <em>Name, email</em> or just the address. The switch above
            decides whether they are sent the introduction as well.
          </p>
          <label style={st.label} htmlFor="outreach-paste">People to add</label>
          <textarea
            id="outreach-paste"
            value={paste}
            onChange={e => setPaste(e.target.value)}
            rows={4}
            placeholder={'Sam Patel <sam@example.com>\nJo Bloggs, jo@example.co.uk'}
            style={st.textarea}
          />
          <div style={st.row}>
            <Button onClick={() => addPeople(paste, 'paste')} disabled={!paste.trim() || busy === 'add:paste'} disabledReason={!paste.trim() ? 'Paste some addresses first' : undefined}>
              {busy === 'add:paste' ? 'Adding…' : sendIntro && data.sending ? 'Add them and send the introduction' : 'Add them to the list'}
            </Button>
          </div>
        </details>

        {data.contacts.length > 0 && (
          <div style={st.tableWrap}>
            <table style={st.table}>
              <thead>
                <tr>
                  <th style={st.th}><span className="kit-sr-only">Send to</span></th>
                  <th style={st.th}>Friend</th>
                  <th style={st.th}>Emails had</th>
                  <th style={st.th}>Next in sequence</th>
                  <th style={st.th}></th>
                </tr>
              </thead>
              <tbody>
                {data.contacts.map(c => {
                  const had = c.sent.some(s => s.template === templateKey) && templateKey !== 'custom';
                  const off = c.status !== 'active';
                  const next = nextFor(c);
                  return (
                    <tr key={c.id} style={off ? { opacity: 0.6 } : undefined}>
                      <td style={st.td}>
                        <input
                          type="checkbox"
                          aria-label={`Send to ${c.email}`}
                          checked={chosen.has(c.id)}
                          disabled={off || had}
                          onChange={() => toggle(c.id)}
                          style={st.check}
                        />
                      </td>
                      <td style={st.td}>
                        <div style={st.name}>{c.name ?? <span style={st.soft}>No name</span>}</div>
                        <div style={st.sub}>{c.email}</div>
                      </td>
                      <td style={{ ...st.td, whiteSpace: 'normal' }}>
                        {c.sent.length
                          ? c.sent.map((s, i) => <div key={i} style={st.sub}>{labelOf(s.template)}, {fmtDay(s.sentAt)}</div>)
                          : <span style={st.sub}>None yet</span>}
                      </td>
                      <td style={st.td}>
                        {off
                          ? <span style={st.badText}>Unsubscribed{c.unsubscribedAt ? ` ${fmtDay(c.unsubscribedAt)}` : ''}</span>
                          : next ? <span style={st.sub}>{labelOf(next)}</span> : <span style={st.sub}>Had them all</span>}
                      </td>
                      <td style={st.td}>
                        {!off && (
                          <Button size="small" tone="quiet" onClick={() => remove(c)} disabled={busy === `rm:${c.id}`}>Remove</Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <MonthlyLetter
        data={data}
        onChanged={async () => { onSent(); await load(); }}
      />

      <section style={st.section}>
        <h2 style={st.h2}>Write one by hand</h2>
        <SelectField
          label="Email"
          value={templateKey}
          onChange={e => {
            if (edited && !window.confirm('Switch emails? Your edits to this one will be lost.')) return;
            pickTemplate(data, e.target.value);
          }}
          hint={template?.purpose}
        >
          {data.templates.map(t => {
            const due = dueFor(data, t.key).length;
            return (
              <option key={t.key} value={t.key}>
                {t.label}{t.key !== 'custom' ? ` (${due} due)` : ''}
              </option>
            );
          })}
        </SelectField>

        <Field label="Subject" value={subject} onChange={e => setSubject(e.target.value)} maxLength={200} wrapStyle={{ marginTop: 14 }} />

        <label style={{ ...st.label, marginTop: 14 }} htmlFor="outreach-body">Email</label>
        <textarea id="outreach-body" value={body} onChange={e => setBody(e.target.value)} rows={18} style={{ ...st.textarea, fontFamily: 'Georgia, serif', fontSize: 14 }} />
        <p style={st.help}>
          {'{{name}}'} becomes each friend's first name. Lines starting with "- " become a list. Web addresses become links.
          A line on its own can place a game with its picture: <code style={st.code}>[[game:fireline]]</code> for a card,{' '}
          <code style={st.code}>[[feature:fireline]]</code> for a large one, <code style={st.code}>[[games]]</code> for all of them,{' '}
          <code style={st.code}>[[others:fireline]]</code> for all but one, and <code style={st.code}>[[button:Play now|{'{{portal}}'}]]</code>{' '}
          for a button. Games: tea_race, mahjong, steady_eddie, thrash_margin, niccolo, house_niccolo, fireline, bird_bastard.
          An unsubscribe line is added to the foot of every copy.
        </p>
        <div style={st.row}>
          <Button tone="quiet" onClick={() => template && (setSubject(template.subject), setBody(template.body))} disabled={!edited}>
            Back to the original draft
          </Button>
        </div>

        {data.writer && (
          <div style={st.writer}>
            <Field
              label="Ask Claude to write or rewrite it"
              value={brief}
              onChange={e => setBrief(e.target.value)}
              maxLength={2000}
              placeholder="e.g. shorter, mention the new Fireline campaign, more casual"
              hint="Claude works from your brief and the draft above, in your voice, and keeps {{name}} and the links."
            />
            <div style={st.row}>
              <Button onClick={write} disabled={busy === 'write'}>{busy === 'write' ? 'Writing…' : 'Write with Claude'}</Button>
            </div>
          </div>
        )}

        <EmailPreview request={previewRequest} label={`Preview, as ${previewName === 'there' ? 'a friend' : previewName} will see it`} />
      </section>

      <section style={st.section}>
        <h2 style={st.h2}>Send</h2>
        <p style={st.help}>
          Ticked friends get it ({chosen.size} chosen).
          {templateKey !== 'custom' && ' Anyone who has already had this email cannot be ticked, so nobody gets it twice.'}
        </p>
        <div style={st.row}>
          <Button size="small" tone="quiet" onClick={() => setChosen(new Set(dueFor(data, templateKey)))}>Tick everyone due</Button>
          <Button size="small" tone="quiet" onClick={() => setChosen(new Set())} disabled={!chosen.size}>Untick all</Button>
        </div>
        {notice && <p style={notice.tone === 'good' ? st.good : st.bad}>{notice.text}</p>}
        <LiveRegion message={notice?.text ?? ''} />
        <div style={st.row}>
          <Button onClick={() => send(true)} disabled={!!sendReason || busy === 'test'} disabledReason={sendReason}>
            {busy === 'test' ? 'Sending…' : 'Send me a test'}
          </Button>
          <Button
            tone="primary"
            onClick={() => send(false)}
            disabled={!!sendReason || !chosen.size || chosen.size > 100 || busy === 'send'}
            disabledReason={sendReason ?? (!chosen.size ? 'Tick at least one friend' : chosen.size > 100 ? 'At most 100 at a time' : undefined)}
          >
            {busy === 'send' ? 'Sending…' : `Send to ${chosen.size} ${chosen.size === 1 ? 'friend' : 'friends'}`}
          </Button>
        </div>
      </section>
    </div>
  );
}

/**
 * The monthly letter: switched on here, sent by Vercel's daily cron on the chosen day
 * (api/_lib/outreachMonthly.ts). Each subscribed friend gets one email a month: their next
 * introduction if they have not had them all, otherwise the letter with the game of the month.
 */
function MonthlyLetter({ data, onChanged }: { data: Outreach; onChanged: () => Promise<void> }) {
  const m = data.monthly;
  const [note, setNote] = useState(m.note);
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'good' | 'bad'; text: string } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  useEffect(() => setNote(m.note), [m.note]);

  const save = async (patch: Partial<Pick<Monthly, 'enabled' | 'day' | 'autoWrite' | 'note'>>, done?: string) => {
    setBusy('save');
    setNotice(null);
    const { ok, data: d } = await post('outreach-monthly', patch, 'PUT');
    setBusy(null);
    if (!ok) { setNotice({ tone: 'bad', text: d.message ?? 'Could not save that' }); return; }
    if (done) setNotice({ tone: 'good', text: done });
    await onChanged();
  };

  const writeNote = async () => {
    setBusy('write');
    setNotice(null);
    const { ok, data: d } = await post('outreach-monthly-note', { brief });
    setBusy(null);
    if (!ok) { setNotice({ tone: 'bad', text: d.message ?? 'Claude could not write it' }); return; }
    setNote(d.note);
    setNotice({ tone: 'good', text: 'Claude has written a note. Edit it if you like, then save it.' });
  };

  const sendNow = async () => {
    const n = m.due;
    if (!window.confirm(`Send the ${m.nextMonthName} letter now to ${plural(n, 'friend', 'friends')}? It counts as this month's, so nothing more goes on the day.`)) return;
    setBusy('run');
    setNotice(null);
    const { ok, data: d } = await post('outreach-monthly-run', {});
    setBusy(null);
    if (!ok) { setNotice({ tone: 'bad', text: d.message ?? 'Could not send it' }); await onChanged(); return; }
    setNotice({ tone: 'good', text: `Sent to ${plural(d.sent, 'friend', 'friends')}.${d.resting ? ` ${plural(d.resting, 'friend was', 'friends were')} emailed recently and skip this one.` : ''}` });
    await onChanged();
  };

  const noteDirty = note.trim() !== m.note.trim();
  const doneThisMonth = m.lastMonth === thisMonth();
  const intro = m.due - m.dueLetter;
  const runReason = !data.sending
    ? 'Sending is not set up yet (see above)'
    : doneThisMonth
      ? `This month's letter has gone. The ${m.nextMonthName} letter goes on ${fmtRun(m.nextRun)}.`
      : !m.due
        ? 'Nobody is due one this month'
        : undefined;

  return (
    <section style={st.section}>
      <h2 style={st.h2}>Monthly letter</h2>
      <p style={st.help}>
        One email a month to every subscribed friend, sent on its own at 9am UTC on the day you choose. A friend still
        working through the introductions gets the next of those instead, so a friend added today is walked through
        them a month at a time. The letter leads with a game of the month, with its picture, and shows the rest below it.
        Anyone you have emailed in the last 20 days skips that month, so the letter never lands on top of an email you
        have just sent by hand.
      </p>

      {!m.cron && (
        <div style={st.warn}>
          <strong>The daily run is not set up yet.</strong> Add <code style={st.code}>CRON_SECRET</code> to the Vercel
          project's environment variables (any long random string) and redeploy. Until then the letter only goes when you
          press Send this month's now.
        </div>
      )}

      <div style={st.monthGrid}>
        <div>
          <Toggle pressed={m.enabled} onPressedChange={v => save({ enabled: v }, v ? 'The monthly letter is on.' : 'The monthly letter is off.')} disabled={busy === 'save'}>
            Send the letter every month
          </Toggle>
          <SelectField
            label="Day of the month"
            value={m.day}
            onChange={e => save({ day: Number(e.target.value) })}
            disabled={busy === 'save'}
            wrapStyle={{ marginTop: 14, maxWidth: 220 }}
          >
            {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}
          </SelectField>
          {data.writer && (
            <div style={{ marginTop: 14 }}>
              <Toggle pressed={m.autoWrite} onPressedChange={v => save({ autoWrite: v })} disabled={busy === 'save'}>
                Claude writes the opening on the day
              </Toggle>
              <p style={st.help}>When you have not left a note of your own. Off, a short built-in opening is used.</p>
            </div>
          )}
        </div>
        <div style={st.status}>
          <div style={st.statusHead}>{m.enabled ? 'On' : 'Off'}</div>
          {m.enabled
            ? <p style={st.statusLine}>The {m.nextMonthName} letter goes on {fmtRun(m.nextRun)}.</p>
            : <p style={st.statusLine}>Nothing goes out on its own.</p>}
          <p style={st.statusLine}>Game of the month: {m.featured}.</p>
          <p style={st.statusLine}>
            {m.due
              ? `${plural(m.due, 'friend is', 'friends are')} due: ${m.dueLetter} the letter${intro ? `, ${intro} their next introduction` : ''}.`
              : 'Nobody is due one yet.'}
            {m.resting ? ` ${plural(m.resting, 'friend', 'friends')} emailed in the last 20 days ${m.resting === 1 ? 'skips' : 'skip'} it.` : ''}
          </p>
        </div>
      </div>

      <label style={{ ...st.label, marginTop: 18 }} htmlFor="monthly-note">Your note for the {m.nextMonthName} letter</label>
      <textarea
        id="monthly-note"
        value={note}
        onChange={e => setNote(e.target.value)}
        rows={4}
        maxLength={1200}
        placeholder="A line or two in your own words: what you have been building, what to try. Leave it empty and the letter opens with Claude's or a built-in one."
        style={{ ...st.textarea, fontFamily: 'Georgia, serif', fontSize: 14 }}
      />
      <p style={st.help}>Goes at the top of the letter, after "Hi {'{{name}}'},". Used once, then cleared for the next month.</p>
      <div style={st.row}>
        <Button tone="primary" onClick={() => save({ note }, note.trim() ? 'Note saved for the next letter.' : 'Note cleared.')} disabled={!noteDirty || busy === 'save'}>
          Save the note
        </Button>
        {noteDirty && <Button tone="quiet" onClick={() => setNote(m.note)}>Undo changes</Button>}
      </div>

      {data.writer && (
        <div style={st.writer}>
          <Field
            label="Ask Claude for a note"
            value={brief}
            onChange={e => setBrief(e.target.value)}
            maxLength={2000}
            placeholder="e.g. I have just finished the Fireline campaign, say I would love to know who gets past mission 6"
            hint="Claude writes a short opening in your voice about this month's game. Nothing is saved until you press Save the note."
          />
          <div style={st.row}>
            <Button onClick={writeNote} disabled={busy === 'write'}>{busy === 'write' ? 'Writing…' : 'Write the note with Claude'}</Button>
          </div>
        </div>
      )}

      {notice && <p style={notice.tone === 'good' ? st.good : st.bad}>{notice.text}</p>}
      <LiveRegion message={notice?.text ?? ''} />

      <div style={st.row}>
        <Button tone="quiet" onClick={() => setShowPreview(v => !v)} aria-expanded={showPreview}>
          {showPreview ? 'Hide the preview' : `Preview the ${m.nextMonthName} letter`}
        </Button>
        <Button onClick={sendNow} disabled={!!runReason || busy === 'run'} disabledReason={runReason}>
          {busy === 'run' ? 'Sending…' : "Send this month's now"}
        </Button>
      </div>
      {showPreview && <EmailPreview request={{ monthly: true, note }} label={`The ${m.nextMonthName} letter, with your note as it stands`} />}
    </section>
  );
}

const st: Record<string, React.CSSProperties> = {
  section: { marginBottom: 36, maxWidth: 860 },
  h2: { fontSize: 15, fontWeight: 700, color: 'var(--portal-softer)', textTransform: 'uppercase', letterSpacing: 0.5, margin: '0 0 12px' },
  h3: { fontSize: 13, fontWeight: 700, color: 'var(--portal-softer)', margin: '22px 0 8px' },
  help: { color: 'var(--portal-soft)', fontSize: 13, lineHeight: 1.55, margin: '8px 0 12px', maxWidth: 760 },
  soft: { color: 'var(--portal-soft)', fontSize: 13 },
  label: { display: 'block', fontSize: 13, fontWeight: 600, color: 'var(--portal-text)', marginBottom: 6 },
  textarea: { display: 'block', width: '100%', boxSizing: 'border-box', background: 'var(--portal-panel)', border: '1px solid var(--portal-rule)', borderRadius: 6, padding: '10px 12px', fontSize: 13, lineHeight: 1.5, color: 'var(--portal-text)', resize: 'vertical' },
  row: { display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' },
  tableWrap: { overflowX: 'auto', border: '1px solid var(--portal-rule)', borderRadius: 8, marginTop: 14 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: { textAlign: 'left', padding: '9px 12px', background: 'var(--portal-panel)', color: 'var(--portal-soft)', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.4, borderBottom: '1px solid var(--portal-rule)', whiteSpace: 'nowrap' },
  td: { padding: '9px 12px', borderBottom: '1px solid var(--portal-raised)', color: 'var(--portal-text-mid)', whiteSpace: 'nowrap', verticalAlign: 'top' },
  check: { width: 20, height: 20, margin: 0, cursor: 'pointer' },
  name: { color: 'var(--portal-text)', fontWeight: 600 },
  sub: { fontSize: 12, color: 'var(--portal-soft)' },
  badText: { fontSize: 12, color: 'var(--portal-bad)', fontWeight: 600 },
  good: { color: 'var(--portal-good)', fontSize: 13, margin: '10px 0' },
  bad: { color: 'var(--portal-bad)', fontSize: 13, margin: '10px 0' },
  warn: { background: 'var(--portal-panel)', border: '1px solid var(--portal-warn)', borderRadius: 8, padding: '12px 14px', fontSize: 13, lineHeight: 1.6, marginBottom: 20, color: 'var(--portal-text)', maxWidth: 860 },
  code: { fontFamily: 'ui-monospace, monospace', fontSize: 12, background: 'var(--portal-ground)', border: '1px solid var(--portal-rule)', borderRadius: 4, padding: '1px 5px' },
  writer: { marginTop: 16, padding: '14px 16px', background: 'var(--portal-panel)', border: '1px solid var(--portal-rule)', borderRadius: 8 },
  addCard: { background: 'var(--portal-panel)', border: '1px solid var(--portal-rule)', borderRadius: 8, padding: '14px 16px', margin: '4px 0 14px' },
  addRow: { display: 'flex', gap: 12, flexWrap: 'wrap' },
  details: { margin: '4px 0 6px' },
  summary: { cursor: 'pointer', fontSize: 13, fontWeight: 600, color: 'var(--portal-text)', padding: '8px 0', minHeight: 24 },
  previewBar: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', margin: '22px 0 4px' },
  frameWrap: { border: '1px solid var(--portal-rule)', borderRadius: 8, overflow: 'hidden', background: 'var(--portal-panel)', display: 'flex', justifyContent: 'center' },
  frame: { display: 'block', border: 0, maxWidth: '100%', background: 'var(--portal-panel)' },
  monthGrid: { display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' },
  status: { flex: '1 1 280px', background: 'var(--portal-panel)', border: '1px solid var(--portal-rule)', borderRadius: 8, padding: '12px 16px' },
  statusHead: { fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--portal-softer)', marginBottom: 6 },
  statusLine: { fontSize: 13, lineHeight: 1.55, color: 'var(--portal-text)', margin: '4px 0' },
};
