import { useEffect, useRef, useState } from 'react';
import { API, authHeaders } from '../lib/api';
import { readJson, serverFailure } from '../lib/apiReply';
import { LoadingScreen, SIGN_IN_AGAIN } from '../lib/Loading';
import { createSaver, SAVE_MESSAGES } from '../lib/saveQueue';
import PortalNav from '../components/PortalNav';
import { Button } from '../lib/Kit';
import { getStoredUser } from '../lib/portalAuth';
import { readCache, writeCache, changedAt, type CachedLedger } from '../lib/ledgerCache';
import { endParticles } from '../lib/particles';

const ENDPOINT = `${API}/api/play/founders-ledger`;
/**
 * The engine is two thirds of the code, so it is its own file, and its download starts the moment
 * this module loads: in parallel with the ledger's own request, not after it.
 */
type Engine = typeof import('../ledger/engine.js');
let enginePromise: Promise<Engine> | null = null;
function loadEngine(): Promise<Engine> {
  if (!enginePromise) {
    enginePromise = import('../ledger/engine.js');
    // A failed download is retried by Try again rather than remembered.
    enginePromise.catch(() => { enginePromise = null; });
  }
  return enginePromise;
}
loadEngine();
/** Typing in the letter or a review saves on every key; this waits for a pause before sending. */
const SAVE_PAUSE_MS = 700;

interface Opened {
  id: string;
  state: unknown;
  version?: number;
  /** Whether the server's coach (Claude) is switched on. */
  ai: boolean;
}

/** Whether the coach is on. Never blocks opening the ledger: any failure means off. */
async function coachStatus(): Promise<boolean> {
  try {
    const res = await fetch(`${ENDPOINT}?coach=status`, { headers: authHeaders() });
    if (!res.ok) return false;
    return (await readJson(res))?.ai === true;
  } catch {
    return false;
  }
}

/** One coach task. The engine treats null as "use the built-in fallback". */
async function askCoach(task: string, payload: unknown): Promise<unknown> {
  try {
    const res = await fetch(`${ENDPOINT}?coach=${encodeURIComponent(task)}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload ?? {}),
    });
    if (!res.ok) return null;
    return (await readJson(res))?.result ?? null;
  } catch {
    return null;
  }
}

class SignInExpired extends Error {}

/**
 * One ledger per account. Opens it, or creates it the first time (the server returns the existing
 * one if a create races another tab), then loads it with its version for the save queue.
 */
async function openLedger(): Promise<Opened> {
  const fail = async (res: Response, action: string): Promise<never> => {
    if (res.status === 401) throw new SignInExpired(SIGN_IN_AGAIN);
    const body = await readJson(res);
    throw new Error(body?.message ?? serverFailure(action, res));
  };

  const ai = coachStatus();
  // One round trip: the list and, when there is one, the ledger itself. The engine downloads at the
  // same time; waiting for it here means a failed download shows as an error with Try again.
  const [list] = await Promise.all([fetch(`${ENDPOINT}?open=1`, { headers: authHeaders() }), loadEngine()]);
  if (!list.ok) return fail(list, 'opening your ledger');
  const listed = await readJson(list);
  const saves = (listed?.saves ?? []) as { id: string }[];

  let id = saves[0]?.id;
  if (id && listed && 'state' in listed) return { id, state: listed.state ?? null, version: listed.version, ai: await ai };
  if (!id) {
    const made = await fetch(ENDPOINT, { method: 'POST', headers: authHeaders(), body: '{}' });
    if (!made.ok) return fail(made, 'starting your ledger');
    id = (await readJson(made))?.gameId as string;
  }

  const one = await fetch(`${ENDPOINT}?id=${encodeURIComponent(id)}`, { headers: authHeaders() });
  if (!one.ok) return fail(one, 'opening your ledger');
  const data = await readJson(one);
  return { id, state: data?.state ?? null, version: data?.version, ai: await ai };
}

export default function LedgerScreen() {
  const host = useRef<HTMLDivElement>(null);
  const userId = getStoredUser()?.userId;
  /** What the ledger was mounted with: the server's copy, or this device's while the server answers. */
  const opened = useRef<Opened | null>(null);
  /**
   * The save path. `synced` is false while a ledger mounted from the device's copy waits for the
   * server: changes made then are kept (on the device and in `current`) but not sent, because the
   * version to send them against is not known yet. Reconciling decides what happens to them.
   */
  const sync = useRef({ synced: false, edited: false, current: null as unknown, latest: null as unknown, discard: false });
  const saverRef = useRef<ReturnType<typeof createSaver> | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [mountKey, setMountKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [saveNote, setSaveNote] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    // On a device that has opened the ledger before, show that copy at once.
    const cached = attempt === 0 ? readCache(userId) : null;
    if (cached) {
      opened.current = { id: cached.id, state: cached.state, ai: cached.ai };
      sync.current = { synced: false, edited: false, current: cached.state, latest: null, discard: false };
      setPhase('ready');
    } else {
      setPhase('loading');
    }
    openLedger()
      .then(o => {
        if (cancelled) return;
        writeCache(userId, { id: o.id, state: (o.state ?? {}) as Record<string, unknown>, ai: o.ai });
        if (!cached) {
          opened.current = o;
          sync.current = { synced: true, edited: false, current: o.state, latest: null, discard: false };
          setPhase('ready');
          return;
        }
        reconcile(o, cached);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error && err.message ? err.message : 'Could not reach the server. Check the connection and try again.';
        // Showing the device's copy: stay on it unless the sign-in has gone. Changes stay on this
        // device and go up on the next open that reaches the server.
        if (cached && msg !== SIGN_IN_AGAIN) {
          setSaveNote('Offline: showing the ledger saved on this device. Changes are kept here and sent the next time it opens with a connection.');
          return;
        }
        setError(msg);
        setPhase('error');
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  /** The server answered after the device's copy was mounted. The newer of the two wins. */
  function reconcile(o: Opened, cached: CachedLedger) {
    const s = sync.current;
    const server = changedAt(o.state);
    const local = Math.max(changedAt(cached.state), changedAt(s.current));
    if (server > changedAt(cached.state)) {
      // Another device saved since this copy was written: open the server's ledger.
      const lost = s.edited;
      s.discard = true;
      opened.current = o;
      sync.current = { synced: true, edited: false, current: o.state, latest: null, discard: false };
      setMountKey(k => k + 1);
      if (lost) setSaveNote('Your ledger had changed on another device, so it opened that version. The change you made here in the last moment was not kept.');
      return;
    }
    // The same ledger, or this device's is newer (changes that never reached the server): carry on,
    // and send this device's copy if it is ahead.
    opened.current = { ...o, state: s.current, ai: opened.current?.ai ?? o.ai };
    s.synced = true;
    saverRef.current?.reset(o.id, o.version);
    if (local > server) {
      s.latest = s.latest ?? s.current;
      flushNow();
    }
  }

  const flushNow = () => {
    const s = sync.current;
    const o = opened.current;
    if (s.latest === null || !o) return;
    s.current = s.latest;
    writeCache(userId, { id: o.id, state: s.latest as Record<string, unknown>, ai: o.ai });
    if (s.synced) {
      saverRef.current?.save(o.id, s.latest);
      s.latest = null;
    } else {
      s.edited = true;
    }
  };

  useEffect(() => {
    const el = host.current;
    const o = opened.current;
    if (phase !== 'ready' || !el || !o) return;

    const saver = createSaver(ENDPOINT, authHeaders, outcome => setSaveNote(outcome === 'saved' ? null : SAVE_MESSAGES[outcome]));
    if (sync.current.synced) saver.reset(o.id, o.version);
    saverRef.current = saver;
    let timer: number | undefined;
    const flush = () => {
      window.clearTimeout(timer);
      if (sync.current.discard) return;
      flushNow();
    };
    let unmount = () => {};
    let gone = false;
    void loadEngine().then(({ mountLedger }) => {
      if (gone) return;
      unmount = mountLedger(el, {
        initial: o.state,
        ai: o.ai,
        coach: askCoach,
        onChange: state => {
          sync.current.latest = state;
          window.clearTimeout(timer);
          timer = window.setTimeout(flush, SAVE_PAUSE_MS);
        },
      });
      endParticles();
    });
    // Leaving mid-pause still sends the last change.
    window.addEventListener('pagehide', flush);
    return () => {
      gone = true;
      window.removeEventListener('pagehide', flush);
      flush();
      unmount();
      if (saverRef.current === saver) saverRef.current = null;
    };
  }, [phase, mountKey]);

  const expired = error === SIGN_IN_AGAIN;
  return (
    <div className="fl-page">
      <PortalNav />
      {phase !== 'ready' && (
        <div className="fl-loading">
        <LoadingScreen
          motif="ledger"
          caption="Opening your ledger"
          fullPage={false}
          error={error}
          actions={
            expired ? (
              <a className="btn" href="/thrash-margin/login?next=/founders-ledger/">Sign in again</a>
            ) : (
              <Button tone="primary" onClick={() => setAttempt(a => a + 1)}>Try again</Button>
            )
          }
        />
        </div>
      )}
      {saveNote && (
        <div className="fl-save-note" role="alert" data-testid="save-note">
          {saveNote}
        </div>
      )}
      {phase === 'ready' && (
        <nav className="fl-cohort-link" aria-label="Cohorts">
          <a href="?cohorts">Cohorts: play the calls with your team</a>
        </nav>
      )}
      <div ref={host} className="fl-host" hidden={phase !== 'ready'} />
      <PortalNav variant="footer" />
    </div>
  );
}
