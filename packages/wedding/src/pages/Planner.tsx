import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { Button } from '../lib/Kit';
import PortalNav from '../components/PortalNav';
import Landscape from '../components/Landscape';
import { BudgetView, GuestsView, Overview, PlanView, SharingView, SuppliersView, type Person } from '../components/Views';
import { GiftsView } from '../components/Gifts';
import { PlanSync } from '../sync';
import { daysBetween, EVENTS, type Op } from '../../shared/plan';
import { todayLocal } from '../util';

import { ENDPOINT } from '../endpoint';

interface Opened {
  id: string;
  role: 'owner' | 'member';
  people: Person[];
  state: unknown;
  version: number;
}

class SignInExpired extends Error {}

async function fail(res: Response, action: string): Promise<never> {
  if (res.status === 401) throw new SignInExpired(SIGN_IN_AGAIN);
  const body = await readJson(res);
  throw new Error(body?.message ?? serverFailure(action, res));
}

function asOpened(body: Record<string, any> | null): Opened | null {
  if (!body?.plan || typeof body.plan.id !== 'string') return null;
  return {
    id: body.plan.id,
    role: body.plan.role === 'owner' ? 'owner' : 'member',
    people: Array.isArray(body.plan.people) ? body.plan.people : [],
    state: body.state,
    version: typeof body.version === 'number' ? body.version : 0,
  };
}

const VIEWS = [
  { key: 'overview', label: 'Overview' },
  { key: 'plan', label: 'Plan' },
  { key: 'guests', label: 'Guests' },
  { key: 'budget', label: 'Budget' },
  { key: 'suppliers', label: 'Suppliers' },
  { key: 'gifts', label: 'Gifts' },
  { key: 'sharing', label: 'Sharing' },
] as const;
type ViewKey = (typeof VIEWS)[number]['key'];

function viewFromHash(): ViewKey {
  const h = window.location.hash.slice(1);
  return (VIEWS.find(v => v.key === h)?.key ?? 'overview') as ViewKey;
}

export default function Planner() {
  const [phase, setPhase] = useState<'loading' | 'none' | 'ready' | 'error'>('loading');
  const [opened, setOpened] = useState<Opened | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setPhase('loading');
    setError(null);
    (async () => {
      const res = await fetch(ENDPOINT, { headers: authHeaders() });
      if (!res.ok) return fail(res, 'opening your plan');
      return asOpened(await readJson(res));
    })()
      .then(o => {
        if (cancelled) return;
        setOpened(o);
        setPhase(o ? 'ready' : 'none');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error && err.message ? err.message : 'Could not reach the server. Check the connection and try again.');
        setPhase('error');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const create = async () => {
    setCreating(true);
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', headers: authHeaders(), body: '{}' });
      if (!res.ok) return await fail(res, 'starting your plan');
      const o = asOpened(await readJson(res));
      if (o) {
        setOpened(o);
        setPhase('ready');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach the server.');
      setPhase('error');
    } finally {
      setCreating(false);
    }
  };

  const expired = error === SIGN_IN_AGAIN;
  return (
    <div className="wp-page">
      <PortalNav />
      {(phase === 'loading' || phase === 'error') && (
        <LoadingScreen
          motif="ledger"
          caption="Opening your plan"
          fullPage={false}
          error={error}
          actions={
            expired ? (
              <a className="kit-btn kit-btn--primary" href="/thrash-margin/login?next=/wedding/">Sign in again</a>
            ) : (
              <Button tone="primary" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
            )
          }
        />
      )}
      {phase === 'none' && (
        <main className="wp-gate">
          <div className="wp-gate-card" data-testid="no-plan">
            <h1>Start your wedding plan</h1>
            <p>
              One plan for the two of you. Whoever starts it adds the other by their portal username on the
              Sharing tab, and you then both see and edit the same plan.
            </p>
            <p className="wp-soft">
              If your partner has already started it, do not start a second one: ask them to add your username.
            </p>
            <Button tone="primary" onClick={create} disabled={creating} data-testid="start-plan">
              {creating ? 'Starting' : 'Start our plan'}
            </Button>
          </div>
        </main>
      )}
      {phase === 'ready' && opened && <PlannerScreen key={opened.id} opened={opened} onLeft={() => setAttempt(a => a + 1)} />}
      <PortalNav variant="footer" />
    </div>
  );
}

function PlannerScreen({ opened, onLeft }: { opened: Opened; onLeft: () => void }) {
  const [people, setPeople] = useState<Person[]>(opened.people);
  const [sync] = useState(
    () => new PlanSync(ENDPOINT, opened.id, authHeaders, opened.state, opened.version, p => Array.isArray(p) && setPeople(p as Person[])),
  );
  useEffect(() => sync.start(), [sync]);
  const snap = useSyncExternalStore(sync.subscribe, sync.getSnapshot);
  const plan = snap.plan;
  const [view, setView] = useState<ViewKey>(viewFromHash);

  useEffect(() => {
    const on = () => setView(viewFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  // Ctrl or Cmd+Z undoes the last edit, except while typing, where it undoes the typing.
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      sync.undo();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [sync]);

  const edit = useCallback((ops: Op[]) => sync.edit(ops), [sync]);
  const today = todayLocal();
  const title = plan.settings.main?.title || 'Our wedding';
  const tasks = Object.values(plan.tasks);
  const done = tasks.filter(t => t.done).length;
  const bad = snap.status !== 'saved' && snap.status !== 'saving';

  return (
    <>
      <header className="wp-hero">
        <Landscape />
        <div className="wp-hero-txt">
          <div className="wp-wrap">
            <h1 data-testid="plan-title">{title}</h1>
            <p>
              Registry wedding in London in mid August, then three days in the Lake District over the August bank
              holiday weekend: Friday party, Saturday big day, Sunday lunch for everybody.
            </p>
            <div className="wp-stats">
              <div><b>{daysBetween(today, plan.events.reg?.date || EVENTS[0].date)}</b>days to the registry</div>
              <div><b>{daysBetween(today, plan.events.fri?.date || EVENTS[1].date)}</b>days to the Lakes weekend</div>
              <div><b>{tasks.length ? `${done} of ${tasks.length}` : '0'}</b>plan tasks done</div>
            </div>
          </div>
        </div>
      </header>
      <nav className="wp-tabs" aria-label="Planner sections">
        {VIEWS.map(v => (
          <a key={v.key} href={`#${v.key}`} aria-current={view === v.key ? 'page' : undefined}>{v.label}</a>
        ))}
      </nav>
      <div className="wp-bar">
        <div className="wp-wrap wp-bar-in">
          <span className={bad ? 'wp-status wp-status-bad' : 'wp-status'} role={bad ? 'alert' : 'status'} data-testid="sync-status" data-state={snap.status}>
            {snap.message}
          </span>
          <Button size="small" onClick={() => sync.undo()} disabled={!snap.canUndo} data-testid="undo">Undo</Button>
        </div>
      </div>
      <main className="wp-main">
        <div className="wp-wrap">
          {view === 'overview' && <Overview plan={plan} edit={edit} today={today} />}
          {view === 'plan' && <PlanView plan={plan} edit={edit} today={today} />}
          {view === 'guests' && <GuestsView plan={plan} edit={edit} />}
          {view === 'budget' && <BudgetView plan={plan} edit={edit} />}
          {view === 'suppliers' && <SuppliersView plan={plan} edit={edit} />}
          {view === 'gifts' && <GiftsView plan={plan} edit={edit} />}
          {view === 'sharing' && (
            <SharingView plan={plan} edit={edit} planId={opened.id} role={opened.role} people={people} setPeople={setPeople} onLeft={onLeft} />
          )}
        </div>
      </main>
    </>
  );
}
