import { useCallback, useEffect, useMemo, useState } from 'react';
import { API, authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import { LoadingRows, LoadingScreen, SIGN_IN_AGAIN, BusyLabel } from '../lib/Loading';
import { Button, Field, SelectField, Toggle, LiveRegion } from '../lib/Kit';
import PortalNav from '../components/PortalNav';
import { endParticles } from '../lib/particles';
import { COHORT_DECKS, groupCost, isCohortDeck, type CohortDeckKey } from '../ledger/cohortDecks';

/**
 * Cohorts: a group plays the same set of calls and, once each person has answered a call, sees how
 * the group decided and what it cost. The rules are the server's (api/game/cohort.ts); this screen
 * only shows them. Reached at ?cohorts (the list) and ?cohort=<id> (one cohort), inside the sign-in
 * and access gates in App.tsx.
 */
const ENDPOINT = `${API}/api/play/founders-ledger`;

interface Opt { t: string; v: 'best' | 'ok' | 'trap'; n: string }
interface Card { id: string; title: string; scene: string; opts: Opt[]; coach: string[] }
interface Cards {
  byId: Map<string, Card>;
  deltaFor: (card: Card, option: number) => number[];
  meters: string[];
}

interface ListItem {
  id: string;
  name: string;
  deck: string;
  deckName: string;
  calls: number;
  role: 'owner' | 'member';
  ownerName: string;
  size: number;
  answered: number;
}
interface DeckInfo { key: CohortDeckKey; name: string; blurb: string; calls: number }
interface Result { answered: number; waiting?: number; counts?: number[]; names?: string[][] }
interface Person { username: string; you: boolean; owner: boolean; hasAccess: boolean; showName: boolean; answered: number }
interface Cohort {
  id: string;
  name: string;
  deck: CohortDeckKey;
  role: 'owner' | 'member';
  ownerName: string | null;
  showName: boolean;
  size: number;
  minAnswers: number;
  answers: Record<string, number>;
  results: Record<string, Result>;
  people?: Person[];
}

const VERDICT: Record<Opt['v'], string> = { best: 'World-class call', ok: 'Workable', trap: 'The trap' };

class SignedOut extends Error {}

async function request(method: 'GET' | 'POST', op: string, query: Record<string, string> = {}, body?: unknown) {
  const qs = new URLSearchParams({ cohort: op, ...query }).toString();
  const res = await fetch(`${ENDPOINT}?${qs}`, {
    method,
    headers: authHeaders(),
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });
  if (res.status === 401) throw new SignedOut(SIGN_IN_AGAIN);
  const data = await readJson(res);
  return { ok: res.ok, status: res.status, data, message: (data?.message as string | undefined) ?? serverFailure('reaching the cohort', res) };
}

/** The cards' words and costs, from the engine (the same module the ledger plays). */
function useCards(): Cards | null {
  const [cards, setCards] = useState<Cards | null>(null);
  useEffect(() => {
    let live = true;
    import('../ledger/engine.js').then(m => {
      const l = m.createLedger(null);
      const all: Card[] = [...l.FOUNDING, ...l.SYSTEM, ...l.BANK];
      if (live) setCards({ byId: new Map(all.map(c => [c.id, c])), deltaFor: l.deltaFor, meters: l.METERS.map((x: { name: string }) => x.name) });
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  return cards;
}

function go(search: string) {
  window.history.pushState(null, '', `${window.location.pathname}${search}`);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function useCohortId(): string | null {
  const read = () => new URLSearchParams(window.location.search).get('cohort');
  const [id, setId] = useState(read);
  useEffect(() => {
    const on = () => setId(read());
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  return id;
}

export default function CohortScreen() {
  const id = useCohortId();
  useEffect(() => { endParticles(); }, []);
  return (
    <div className="fl-page">
      <PortalNav />
      <div className="wrap fl-cohort" data-testid="cohort-screen">
        <header>
          <div className="eyebrow">Williams, Stanley &amp; Co. &middot; CEO coaching</div>
          <h1>The Founder's Ledger</h1>
          <div className="row">
            <a className="btn ghost small" href={window.location.pathname}>Back to your ledger</a>
            {id && <Button size="small" tone="quiet" onClick={() => go('?cohorts')}>All your cohorts</Button>}
          </div>
        </header>
        {id ? <CohortView key={id} id={id} /> : <CohortList />}
      </div>
      <PortalNav variant="footer" />
    </div>
  );
}

function SignInAgain({ message }: { message: string }) {
  return (
    <LoadingScreen
      motif="ledger"
      caption=""
      error={message}
      fullPage={false}
      actions={<a className="btn" href={`/thrash-margin/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`}>Sign in again</a>}
    />
  );
}

// --- The list, and starting a cohort ---------------------------------------------------------------

function CohortList() {
  const [items, setItems] = useState<ListItem[] | null>(null);
  const [decks, setDecks] = useState<DeckInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState('');
  const [deck, setDeck] = useState<CohortDeckKey>('founding');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setError(null);
    request('GET', 'list')
      .then(r => {
        if (!live) return;
        if (!r.ok) return setError(r.message);
        setItems(r.data?.cohorts ?? []);
        setDecks(r.data?.decks ?? []);
      })
      .catch(e => live && (e instanceof SignedOut ? setSignedOut(e.message) : setError('Could not reach the server. Check your connection and try again.')));
    return () => { live = false; };
  }, [attempt]);

  async function start() {
    setBusy(true);
    setFormError(null);
    try {
      const r = await request('POST', 'create', {}, { name, deck });
      if (!r.ok) return setFormError(r.message);
      go(`?cohort=${encodeURIComponent(r.data?.id)}`);
    } catch (e) {
      setFormError(e instanceof SignedOut ? e.message : 'Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (signedOut) return <SignInAgain message={signedOut} />;
  const chosen = decks.find(d => d.key === deck);

  return (
    <>
      <div className="card">
        <div>
          <div className="eyebrow">Cohorts</div>
          <h2>Play the calls as a group</h2>
        </div>
        <p className="muted">
          A cohort is a group, such as your leadership team, working through the same calls. Everyone answers on their own. Once you
          have answered a call, you see how the group decided and what those choices cost. Answers are final, so nobody can look at the
          group and change their mind.
        </p>
        <p className="small muted">
          A call's results stay hidden until at least three people have answered it, so nobody's choice can be worked out from the count.
          Names appear beside a choice only for people who switch on "Show my name". Only the person who runs a cohort sees who is in it.
        </p>
      </div>

      <div className="card" data-testid="cohort-list">
        <div className="eyebrow">Your cohorts</div>
        {error ? (
          <div className="row">
            <span role="alert">{error}</span>
            <Button size="small" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
          </div>
        ) : items === null ? (
          <LoadingRows rows={2} label="Loading your cohorts" />
        ) : items.length === 0 ? (
          <p className="muted">You are not in a cohort yet. Start one below, or ask whoever runs yours to add you by your username.</p>
        ) : (
          <div className="tbl-wrap">
            <table>
              <thead>
                <tr><th>Cohort</th><th>Calls</th><th className="num">People</th><th className="num">Answered</th><th /></tr>
              </thead>
              <tbody>
                {items.map(c => (
                  <tr key={c.id}>
                    <td>
                      <strong>{c.name}</strong>
                      <div className="small muted">{c.role === 'owner' ? 'You run this' : `Run by ${c.ownerName}`}</div>
                    </td>
                    <td>{c.deckName}</td>
                    <td className="num">{c.size}</td>
                    <td className="num">{c.answered}/{c.calls}</td>
                    <td><Button size="small" onClick={() => go(`?cohort=${encodeURIComponent(c.id)}`)} aria-label={`Open ${c.name}`}>Open</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="eyebrow">Start a cohort</div>
        <Field label="Name" value={name} maxLength={60} placeholder="Leadership team, spring" onChange={e => setName(e.target.value)} />
        <SelectField label="Calls" value={deck} onChange={e => isCohortDeck(e.target.value) && setDeck(e.target.value)} hint={chosen ? `${chosen.calls} calls. ${chosen.blurb}` : undefined}>
          {(decks.length ? decks : Object.entries(COHORT_DECKS).map(([key, d]) => ({ key, name: d.name }))).map(d => (
            <option key={d.key} value={d.key}>{d.name}</option>
          ))}
        </SelectField>
        {formError && <p role="alert" className="small">{formError}</p>}
        <div className="row">
          <Button tone="primary" disabled={busy || !name.trim()} disabledReason={busy ? undefined : 'Give the cohort a name first.'} onClick={start}>
            {busy ? <BusyLabel>Starting</BusyLabel> : 'Start the cohort'}
          </Button>
        </div>
        <p className="small muted">You run the cohort: you add people by their username, and you can remove them or delete it. Each person needs The Founder's Ledger turned on for their account.</p>
      </div>
    </>
  );
}

// --- One cohort -----------------------------------------------------------------------------------

function CohortView({ id }: { id: string }) {
  const cards = useCards();
  const [cohort, setCohort] = useState<Cohort | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [current, setCurrent] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [said, setSaid] = useState({ message: '', nonce: 0 });

  const fail = (e: unknown) => {
    if (e instanceof SignedOut) setSignedOut(e.message);
    else setNote('Could not reach the server. Check your connection and try again.');
  };

  const load = useCallback(async () => {
    try {
      const r = await request('GET', 'view', { id });
      if (!r.ok) return setError(r.status === 404 ? 'This cohort is not there, or you are no longer in it.' : r.message);
      setError(null);
      setCohort(r.data?.cohort ?? null);
    } catch (e) {
      if (e instanceof SignedOut) setSignedOut(e.message);
      else setError('Could not reach the server. Check your connection and try again.');
    }
  }, [id]);

  useEffect(() => { load(); }, [load, attempt]);
  // Others answer while you look: catch up when the page comes back into view.
  useEffect(() => {
    const on = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [load]);

  const deck = cohort && isCohortDeck(cohort.deck) ? COHORT_DECKS[cohort.deck] : null;
  const order = useMemo(() => (deck ? deck.cards.map(c => c.id) : []), [deck]);
  // Open on the first call not yet answered, or the last one once all are.
  useEffect(() => {
    if (!cohort || current) return;
    setCurrent(order.find(c => cohort.answers[c] === undefined) ?? order[order.length - 1] ?? null);
  }, [cohort, order, current]);

  if (signedOut) return <SignInAgain message={signedOut} />;
  if (error) {
    return (
      <div className="card">
        <p role="alert">{error}</p>
        <div className="row">
          <Button size="small" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
          <Button size="small" tone="quiet" onClick={() => go('?cohorts')}>All your cohorts</Button>
        </div>
      </div>
    );
  }
  if (!cohort || !cards || !deck || !current) return <LoadingRows rows={3} label="Loading the cohort" />;

  const card = cards.byId.get(current);
  const mine = cohort.answers[current];
  const answeredAll = order.every(c => cohort.answers[c] !== undefined);
  const idx = order.indexOf(current);
  const nextOpen = order.find((c, i) => i > idx && cohort.answers[c] === undefined) ?? order.find(c => cohort.answers[c] === undefined);

  async function answer() {
    if (picked === null || !card) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await request('POST', 'answer', { id }, { card: card.id, pick: picked });
      if (r.data?.cohort) setCohort(r.data.cohort);
      if (!r.ok) setNote(r.message);
      else setSaid({ message: `Answer locked in: ${VERDICT[card.opts[picked].v]}.`, nonce: Date.now() });
      setPicked(null);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function post(op: string, body: unknown, after?: (data: Record<string, any> | null) => void) {
    setBusy(true);
    setNote(null);
    try {
      const r = await request('POST', op, { id }, body);
      if (!r.ok) setNote(r.message);
      else if (after) after(r.data);
      else if (r.data?.cohort) setCohort(r.data.cohort);
      return r.ok;
    } catch (e) {
      fail(e);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <LiveRegion message={said.message} nonce={said.nonce} />
      <div className="card">
        <div className="spread">
          <div>
            <div className="eyebrow">Cohort &middot; {deck.name}</div>
            <h2>{cohort.name}</h2>
          </div>
          <span className="small muted">
            {cohort.role === 'owner' ? 'You run this' : `Run by ${cohort.ownerName}`} &middot; {cohort.size} {cohort.size === 1 ? 'person' : 'people'} &middot; {Object.keys(cohort.answers).length}/{order.length} answered
          </span>
        </div>
        <div className="dots" role="group" aria-label="Calls">
          {order.map((c, i) => (
            <button
              key={c}
              type="button"
              className={`dot ${cohort.answers[c] !== undefined ? 'done' : ''} ${c === current ? 'cur' : ''}`}
              aria-label={`Call ${i + 1}: ${cards.byId.get(c)?.title ?? c}${cohort.answers[c] !== undefined ? ', answered' : ''}`}
              aria-current={c === current ? 'step' : undefined}
              onClick={() => { setCurrent(c); setPicked(null); setNote(null); }}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>

      {card && (
        <div className="card" data-testid="cohort-call">
          <div className="eyebrow">Call {idx + 1} of {order.length} &middot; {card.title}</div>
          <div className="scene">{card.scene}</div>
          <div className="opts">
            {card.opts.map((o, i) => (
              <button
                key={i}
                type="button"
                className={`opt ${mine === i || (mine === undefined && picked === i) ? 'picked' : mine !== undefined ? 'dim' : ''}`}
                aria-pressed={mine === undefined ? picked === i : mine === i}
                disabled={mine !== undefined || busy}
                onClick={() => setPicked(i)}
              >
                <span className="k">{'ABC'[i]}</span>
                <span>{o.t}</span>
              </button>
            ))}
          </div>
          {mine === undefined ? (
            <div className="row">
              <Button tone="primary" disabled={picked === null || busy} disabledReason={picked === null ? 'Choose A, B or C first.' : undefined} onClick={answer}>
                {busy ? <BusyLabel>Locking in</BusyLabel> : 'Lock in my answer'}
              </Button>
              <span className="small muted">Final once locked in. You see the group's choices after.</span>
            </div>
          ) : (
            <Answered card={card} mine={mine} result={cohort.results[card.id]} cards={cards} min={cohort.minAnswers} />
          )}
          {note && <p role="alert" className="small">{note}</p>}
          {mine !== undefined && (
            <div className="row">
              {nextOpen ? (
                <Button tone="primary" onClick={() => { setCurrent(nextOpen); setPicked(null); }}>Next call</Button>
              ) : answeredAll ? (
                <span className="small muted">You have answered every call in this cohort. Results fill in as the others answer.</span>
              ) : null}
              <Button size="small" tone="quiet" onClick={() => load()}>Check for new answers</Button>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <div className="eyebrow">You in this cohort</div>
        <Toggle pressed={cohort.showName} disabled={busy} onPressedChange={show => post('name', { show })}>
          Show my name beside my choices
        </Toggle>
        <p className="small muted">Off, you are a count in the group's results. On, the others see your username beside each choice you made, including the ones already made.</p>
        {cohort.role === 'member' && <LeaveButton busy={busy} onLeave={() => post('leave', {}, () => go('?cohorts'))} />}
      </div>

      {cohort.role === 'owner' && cohort.people && (
        <OwnerPanel cohort={cohort} calls={order.length} busy={busy} post={post} />
      )}
    </>
  );
}

function Answered({ card, mine, result, cards, min }: { card: Card; mine: number; result: Result | undefined; cards: Cards; min: number }) {
  const o = card.opts[mine];
  const best = card.opts.find(x => x.v === 'best');
  const yours = cards.deltaFor(card, mine);
  const counts = result?.counts;
  const total = counts ? counts.reduce((a, b) => a + b, 0) : 0;
  const cost = counts ? groupCost(counts, i => cards.deltaFor(card, i)) : null;
  const traps = counts ? card.opts.reduce((n, x, i) => n + (x.v === 'trap' ? counts[i] : 0), 0) : 0;
  const bests = counts ? card.opts.reduce((n, x, i) => n + (x.v === 'best' ? counts[i] : 0), 0) : 0;
  const signed = (x: number) => `${x > 0 ? '+' : ''}${x}`;

  return (
    <>
      <div className="row"><span className={`verdict v-${o.v}`}>{VERDICT[o.v]}</span></div>
      <p>{o.n}</p>
      <div className="coach">
        <div className="eyebrow">The coaching</div>
        {card.coach.map((p, i) => <p key={i}>{p}</p>)}
        {o.v !== 'best' && best && <p className="muted">The world-class call: {best.t}</p>}
      </div>

      <div data-testid="cohort-results">
        <div className="eyebrow">How the group decided</div>
        {!result || !counts ? (
          <p className="muted">
            {result ? `${result.answered} of the group ${result.answered === 1 ? 'has' : 'have'} answered this call.` : ''} The group's choices show once {min} people have
            answered{result?.waiting ? `: ${result.waiting} more to go` : ''}. Until then nobody's choice could be kept private, so nobody sees it.
          </p>
        ) : (
          <>
            {card.opts.map((x, i) => (
              <div key={i} className="bar-row">
                <span className="small"><strong>{'ABC'[i]}</strong> <span className={`verdict v-${x.v}`}>{VERDICT[x.v]}</span>{i === mine ? ' (yours)' : ''}</span>
                <span className="bar" aria-hidden="true"><span style={{ width: `${total ? (counts[i] / total) * 100 : 0}%` }} /></span>
                <span className="small" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  {counts[i]} of {total}{result.names?.[i]?.length ? ` · ${result.names[i].join(', ')}` : ''}
                </span>
              </div>
            ))}
            <p className="small">
              {bests} of {total} made the world-class call{traps ? `; ${traps} took the trap` : ', and nobody took the trap'}.
              {traps && traps * 2 >= total ? ' When half a team takes the trap, it is a habit of the firm, not of one person: worth an hour together.' : ''}
            </p>
            {cost && (
              <div className="tbl-wrap">
                <table>
                  <thead>
                    <tr><th>Practice meter</th><th className="num">Your choice</th><th className="num">The group, on average</th></tr>
                  </thead>
                  <tbody>
                    {cards.meters.map((m, k) => (
                      <tr key={m}>
                        <td>{m}</td>
                        <td className={`num ${yours[k] > 0 ? 'delta-up' : yours[k] < 0 ? 'delta-down' : ''}`}>{signed(yours[k])}</td>
                        <td className={`num ${cost[k] > 0 ? 'delta-up' : cost[k] < 0 ? 'delta-down' : ''}`}>{signed(cost[k])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

function LeaveButton({ busy, onLeave }: { busy: boolean; onLeave: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <div className="row">
      <span className="small">Leave this cohort? Your answers are deleted from it.</span>
      <Button size="small" tone="danger" disabled={busy} onClick={onLeave}>Leave</Button>
      <Button size="small" tone="quiet" onClick={() => setSure(false)}>Stay</Button>
    </div>
  ) : (
    <div className="row"><Button size="small" tone="quiet" onClick={() => setSure(true)}>Leave this cohort</Button></div>
  );
}

function OwnerPanel({ cohort, calls, busy, post }: {
  cohort: Cohort;
  calls: number;
  busy: boolean;
  post: (op: string, body: unknown, after?: (data: Record<string, any> | null) => void) => Promise<boolean>;
}) {
  const [username, setUsername] = useState('');
  const [sureDelete, setSureDelete] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const people = cohort.people ?? [];
  const lacking = people.filter(p => !p.hasAccess);

  return (
    <div className="card" data-testid="cohort-owner">
      <div className="eyebrow">People</div>
      <div className="tbl-wrap">
        <table>
          <thead><tr><th>Username</th><th className="num">Answered</th><th>Name shown</th><th /></tr></thead>
          <tbody>
            {people.map(p => (
              <tr key={p.username}>
                <td>
                  {p.username}{p.you ? ' (you)' : ''}
                  {!p.hasAccess && <div className="small delta-down">Needs The Founder's Ledger turned on</div>}
                </td>
                <td className="num">{p.answered}/{calls}</td>
                <td>{p.showName ? 'Yes' : 'No'}</td>
                <td>
                  {!p.owner && (removing === p.username ? (
                    <span className="row">
                      <Button size="small" tone="danger" disabled={busy} onClick={() => post('remove', { username: p.username }).then(() => setRemoving(null))}>Remove</Button>
                      <Button size="small" tone="quiet" onClick={() => setRemoving(null)}>Keep</Button>
                    </span>
                  ) : (
                    <Button size="small" tone="quiet" onClick={() => setRemoving(p.username)} aria-label={`Remove ${p.username}`}>Remove</Button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lacking.length > 0 && (
        <p className="small muted">
          {lacking.map(p => p.username).join(', ')} cannot open the cohort until an admin turns The Founder's Ledger on for their account (Admin page, Game access).
        </p>
      )}
      <form className="row" style={{ alignItems: 'end' }} onSubmit={e => { e.preventDefault(); if (username.trim()) post('add', { username: username.trim() }).then(ok => ok && setUsername('')); }}>
        <Field label="Add someone by username" value={username} maxLength={32} autoComplete="off" onChange={e => setUsername(e.target.value)} wrapStyle={{ flex: 1, minWidth: 200 }} />
        <Button type="submit" disabled={busy || !username.trim()}>Add</Button>
      </form>
      <p className="small muted">Removing someone deletes their answers from the cohort. A cohort holds up to 40 people.</p>
      {sureDelete ? (
        <div className="row">
          <span className="small">Delete this cohort and every answer in it, for everyone?</span>
          <Button size="small" tone="danger" disabled={busy} onClick={() => post('delete', {}, () => go('?cohorts'))}>Delete it</Button>
          <Button size="small" tone="quiet" onClick={() => setSureDelete(false)}>Keep it</Button>
        </div>
      ) : (
        <div className="row"><Button size="small" tone="quiet" onClick={() => setSureDelete(true)}>Delete this cohort</Button></div>
      )}
    </div>
  );
}
