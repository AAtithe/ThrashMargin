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
import { getStoredUser } from '../lib/portalAuth';
import { clearPlanCache, readPlanCache, writePlanCache } from '../planCache';
import { endParticles } from '../particles';

import { ENDPOINT } from '../endpoint';

interface Opened {
  id: string;
  role: 'owner' | 'member';
  people: Person[];
  state: unknown;
  version: number;
  /** Shown from the copy kept on this device while the server is asked; these edits were not yet saved. */
  fromDevice?: boolean;
  ops?: Op[];
}

/** What the server said to an open that is already showing the device's copy. */
type Answer = { kind: 'ok'; o: Opened } | { kind: 'offline'; message: string };

class SignInExpired extends Error {}
/** A refusal that asking again will not change (signed out, no access): never retried. */
class Refused extends Error {}

const CANNOT_REACH = 'Could not reach the server. Check the connection and try again.';
const BUSY = 'The server is slow to answer just now. Nothing is lost; try again in a moment.';
const OFFLINE_COPY =
  'Cannot reach the server, so this is the plan saved on this device. Changes are kept here and sent when the connection returns.';

const sleep = (ms: number) => new Promise(r => window.setTimeout(r, ms));

async function fetchPlan(): Promise<Opened | null> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, { headers: authHeaders() });
  } catch {
    throw new Error(CANNOT_REACH);
  }
  if (res.ok) return asOpened(await readJson(res));
  if (res.status === 401) throw new Refused(SIGN_IN_AGAIN);
  const body = await readJson(res);
  if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
    throw new Refused(body?.message ?? serverFailure('opening your plan', res));
  }
  // 5xx: a cold server or a busy database (503), worth asking again. Never shown as "unavailable".
  throw new Error(res.status === 503 || res.status === 504 ? BUSY : serverFailure('opening your plan', res));
}

/**
 * Opens the plan, asking again when the server is slow or unreachable. With nothing on screen it
 * tries four times over about seven seconds before showing an error. With the device's copy on
 * screen it keeps trying (5 seconds, doubling to 30) until it gets through, and says once that it
 * is showing the copy.
 */
async function openPlan(cancelled: () => boolean, patient: boolean, onFirstFailure: (message: string) => void): Promise<Opened | null> {
  const waits = [800, 2000, 4000];
  for (let i = 0; ; i++) {
    try {
      return await fetchPlan();
    } catch (err) {
      if (err instanceof Refused || cancelled()) throw err;
      if (patient) {
        if (i === 0) onFirstFailure(err instanceof Error ? err.message : CANNOT_REACH);
        await sleep(Math.min(5000 * 2 ** i, 30_000));
      } else if (i < waits.length) {
        await sleep(waits[i]);
      } else {
        throw err;
      }
      if (cancelled()) throw err;
    }
  }
}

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
  const userId = getStoredUser()?.userId;
  const [phase, setPhase] = useState<'loading' | 'none' | 'ready' | 'error'>('loading');
  const [opened, setOpened] = useState<Opened | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setAnswer(null);
    // On a device that has opened the plan before, show that copy at once (the Founder's Ledger's
    // pattern). The server's plan then replaces it, with any edits made meanwhile laid on top.
    const cached = readPlanCache(userId);
    if (cached) {
      setOpened({ ...cached, people: cached.people as Person[], fromDevice: true });
      setPhase('ready');
    } else {
      setPhase('loading');
    }
    openPlan(() => cancelled, !!cached, message => {
      if (!cancelled) setAnswer({ kind: 'offline', message: message === BUSY ? message : OFFLINE_COPY });
    })
      .then(o => {
        if (cancelled) return;
        if (!o) {
          clearPlanCache(userId);
          setOpened(null);
          setPhase('none');
        } else if (cached && cached.id === o.id) {
          setAnswer({ kind: 'ok', o });
          setOpened(prev => (prev ? { ...prev, role: o.role, people: o.people } : o));
        } else {
          setOpened(o);
          setPhase('ready');
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error && err.message ? err.message : CANNOT_REACH;
        // Refused (signed out, access removed, plan gone): the device's copy goes too, except on an
        // expired sign-in, where the same account will be back.
        if (message !== SIGN_IN_AGAIN) clearPlanCache(userId);
        setOpened(null);
        setError(message);
        setPhase('error');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, userId]);

  // Nothing is loading on the start or error screens, so the particle field goes.
  useEffect(() => {
    if (phase === 'none' || phase === 'error') endParticles();
  }, [phase]);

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
        <div className="wp-loading">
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
        </div>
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
      {phase === 'ready' && opened && (
        <PlannerScreen key={opened.id} opened={opened} answer={answer} userId={userId} onLeft={() => {
            clearPlanCache(userId);
            setAttempt(a => a + 1);
          }}
        />
      )}
      <PortalNav variant="footer" />
    </div>
  );
}

function PlannerScreen({
  opened,
  answer,
  userId,
  onLeft,
}: {
  opened: Opened;
  answer: Answer | null;
  userId: string | undefined;
  onLeft: () => void;
}) {
  const [people, setPeople] = useState<Person[]>(opened.people);
  const [sync] = useState(
    () =>
      new PlanSync(ENDPOINT, opened.id, authHeaders, opened.state, opened.version, p => Array.isArray(p) && setPeople(p as Person[]), {
        pending: !!opened.fromDevice,
        ops: opened.ops,
      }),
  );
  useEffect(() => sync.start(), [sync]);
  useEffect(() => endParticles(), []);

  // The server answered an open that showed the device's copy.
  useEffect(() => {
    if (!opened.fromDevice || !answer) return;
    if (answer.kind === 'ok') {
      sync.resolve(answer.o.state, answer.o.version);
      setPeople(answer.o.people);
    } else {
      sync.openFailed('offline', answer.message);
    }
  }, [answer, opened.fromDevice, sync]);

  // Keep the device's copy current: the server's plan as last received, plus edits not yet saved.
  const role = opened.role;
  useEffect(() => {
    const keep = () => writePlanCache(userId, { id: opened.id, role, people, ...sync.persisted() });
    keep();
    const off = sync.subscribe(keep);
    return () => {
      off();
    };
  }, [sync, userId, opened.id, role, people]);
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
