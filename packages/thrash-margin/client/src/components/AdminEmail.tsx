import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Field, LiveRegion, SelectField } from '../lib/Kit';
import { getToken } from '../lib/token';

/**
 * The Admin page's Email friends tab: a list of friends' addresses and a sequence of ready-written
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

interface Outreach {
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

async function post(resource: string, body: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const res = await fetch(`${API}/api/admin/${resource}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  } catch {
    return { ok: false, data: { message: 'Could not reach the server, try again' } };
  }
}

const firstName = (name: string | null) => (name ?? '').trim().split(/\s+/)[0] || 'there';
const fmtDay = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export default function AdminEmail({ onSent }: { onSent: () => void }) {
  const [data, setData] = useState<Outreach | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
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
  const previewName = useMemo(() => {
    const first = data?.contacts.find(c => chosen.has(c.id));
    return firstName(first?.name ?? null);
  }, [data, chosen]);

  if (loadError && !data) return <p style={st.bad}>{loadError}</p>;
  if (!data) return <p style={st.soft}>Loading…</p>;

  const labelOf = (key: string) => data.templates.find(t => t.key === key)?.label.replace(/^\d+\.\s*/, '') ?? key;
  const nextFor = (c: Contact) => data.sequence.find(k => !c.sent.some(s => s.template === k));

  const add = async () => {
    setBusy('add');
    setNotice(null);
    const { ok, data: d } = await post('outreach-contacts', { list: paste });
    setBusy(null);
    if (!ok) { setNotice({ tone: 'bad', text: d.message ?? 'Could not add them' }); return; }
    const parts = [`Added ${d.added} ${d.added === 1 ? 'friend' : 'friends'}.`];
    if (d.existing) parts.push(`${d.existing} already on the list.`);
    if (d.rejected?.length) parts.push(`Not an email address: ${d.rejected.join(', ')}.`);
    setNotice({ tone: d.rejected?.length ? 'bad' : 'good', text: parts.join(' ') });
    setPaste(d.rejected?.length ? d.rejected.join('\n') : '');
    const fresh = await load();
    // Newly added friends are due the email on screen, so they join the selection.
    if (fresh) setChosen(prev => new Set([...prev, ...dueFor(fresh, templateKey).filter(id => !data.contacts.some(c => c.id === id))]));
  };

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
        <h2 style={st.h2}>Friends ({active.length} subscribed)</h2>
        <p style={st.help}>
          Paste one friend per line, as <em>Name &lt;email&gt;</em>, <em>Name, email</em> or just the address. The first name is
          used in the greeting; without one, emails open with "Hi there". Anyone who unsubscribes stays on the list as
          unsubscribed, so they cannot be emailed again by mistake.
        </p>
        <label style={st.label} htmlFor="outreach-paste">Add friends</label>
        <textarea
          id="outreach-paste"
          value={paste}
          onChange={e => setPaste(e.target.value)}
          rows={4}
          placeholder={'Sam Patel <sam@example.com>\nJo Bloggs, jo@example.co.uk'}
          style={st.textarea}
        />
        <div style={st.row}>
          <Button tone="primary" onClick={add} disabled={!paste.trim() || busy === 'add'} disabledReason={!paste.trim() ? 'Paste some addresses first' : undefined}>
            {busy === 'add' ? 'Adding…' : 'Add to the list'}
          </Button>
        </div>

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

      <section style={st.section}>
        <h2 style={st.h2}>Write the email</h2>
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

        <h3 style={st.h3}>Preview, as {previewName} will see it</h3>
        <div style={st.preview}>
          <div style={st.previewSubject}>{subject.replace(/\{\{\s*name\s*\}\}/gi, previewName) || <span style={st.soft}>No subject</span>}</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{body.replace(/\{\{\s*name\s*\}\}/gi, previewName)}</div>
          <div style={st.previewFoot}>You are getting this because Tom added you to the list of friends he tells about his games. If you would rather not hear about them, unsubscribe here.</div>
        </div>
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
  preview: { background: 'var(--portal-panel)', border: '1px solid var(--portal-rule)', borderRadius: 8, padding: '16px 18px', fontFamily: 'Georgia, serif', fontSize: 14, lineHeight: 1.6, color: 'var(--portal-text)' },
  previewSubject: { fontFamily: 'system-ui, sans-serif', fontWeight: 700, marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--portal-rule)' },
  previewFoot: { fontFamily: 'system-ui, sans-serif', fontSize: 11.5, color: 'var(--portal-soft)', marginTop: 20 },
};
