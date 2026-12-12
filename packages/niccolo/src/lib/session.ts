// GENERATED from shared/portal/client/session.ts by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
/**
 * The portal's shared browser session: the same tm_token / tm_user / tm_last_active
 * localStorage keys in every game, since all five are served from one origin.
 *
 * **This is not an authorisation check and must never be treated as one.** Everything here reads
 * localStorage, which the user controls; `getStoredUser()` returning a name proves only that a name
 * is stored. The lobbies use it to decide what to render, and that is all it is for. Authorisation
 * happens server-side in api/_lib/auth.ts. See CLAUDE.md at the repo root before changing this.
 */
const KEY = 'tm_token';
const USER_KEY = 'tm_user';

export interface StoredUser {
  userId: string;
  username: string;
  /** Shows or hides the Admin link. Presentational only; the server re-checks every request. */
  isAdmin?: boolean;
  /**
   * The games this account may play (game keys), as of sign-in or the last visit to the welcome
   * page. Missing on a session from before game access existed: treated as every game. Presentational
   * only; api/play/[kind].ts checks access on every request.
   */
  games?: string[];
}

/** Whether the lobby should offer this game. Not a security check: the server re-checks. */
export function hasGameAccess(user: StoredUser | null, gameKey: string): boolean {
  if (!user) return false;
  return !Array.isArray(user.games) || user.games.includes(gameKey);
}

/**
 * Session timeouts. Two limits, whichever comes first:
 *   - 12 hours from sign-in. Enforced by the server too (`api/_lib/auth.ts`, jwt maxAge), so it
 *     holds even if this file is bypassed. The token's own `exp` is read here only to sign the
 *     browser out at the same moment the server would start refusing it.
 *   - 60 minutes with no clicks or key presses, across every game on the portal.
 * A session signed in with "Keep me signed in on this device" (the token's `rem` claim) lasts 30
 * days instead, also enforced by the server, and has no idle limit: it is for the player's own phone.
 * A session from before these limits existed has no activity stamp and is treated as expired, so
 * everyone signs in once more and picks up the current fields (isAdmin among them).
 *
 * With no token stored there is nothing to expire, so the CLAUDE.md local-UI check (set `tm_user`
 * only, in the console) keeps working.
 */
const ACTIVE_KEY = 'tm_last_active';
const IDLE_LIMIT_MS = 60 * 60 * 1000;

function tokenClaims(token: string): { exp?: unknown; rem?: unknown; iat?: unknown } | null {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part));
  } catch {
    return null;
  }
}

function tokenExpiryMs(token: string): number | null {
  const c = tokenClaims(token);
  return c && typeof c.exp === 'number' ? c.exp * 1000 : null;
}

/** Signed in with "Keep me signed in on this device". Read only to skip the idle limit here. */
export function rememberedSession(): boolean {
  const token = localStorage.getItem(KEY);
  return !!token && tokenClaims(token)?.rem === 1;
}

/** The sign-in form remembers the tickbox on this device, so a phone keeps it ticked. */
const REMEMBER_PREF = 'tm_remember';
export const rememberPreference = (): boolean => localStorage.getItem(REMEMBER_PREF) === '1';
export const setRememberPreference = (on: boolean) => localStorage.setItem(REMEMBER_PREF, on ? '1' : '0');

function sessionExpired(): boolean {
  const token = localStorage.getItem(KEY);
  if (!token) return false;
  const exp = tokenExpiryMs(token);
  if (exp === null || exp <= Date.now()) return true;
  const last = Number(localStorage.getItem(ACTIVE_KEY));
  if (!rememberedSession() && (!last || Date.now() - last > IDLE_LIMIT_MS)) return true;
  try {
    const u = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null');
    return !u || typeof u.isAdmin !== 'boolean';
  } catch {
    return true;
  }
}

/** Copies of an account's data kept on the device for speed (the Founder's Ledger's last ledger)
 *  start with this. They are keyed by account and only ever shown to that account signed in. */
const CACHE_PREFIX = 'tm_cache:';

/** The session ends (an idle or expired sign-in): the device copies stay, so signing back in as the
 *  same account opens at once rather than waiting on the server. */
const endSession = () => {
  localStorage.removeItem(KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(ACTIVE_KEY);
};

/** Signing out on purpose: the session and every device copy go, so a shared device keeps nothing. */
export const clearToken = () => {
  endSession();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
    }
  } catch {
    /* storage blocked: nothing was cached either */
  }
};

function checkSession(): void {
  if (sessionExpired()) endSession();
}

// Activity keeps the session alive; returning to an expired one signs out and reloads, so the
// page re-renders as signed out (the lobbies then show their sign-in panel).
/**
 * A "Keep me signed in" session renews itself while it is used, the way AutoAP's does: once it is a
 * day old the browser trades it for a fresh 30-day one (api/auth/[mode].ts, `refresh`), so somebody
 * who keeps playing is never sent to sign in. The server renews only a valid kept session, and a
 * password change, suspension or deleted account still ends it at once. A session without the
 * remember claim is never renewed and keeps its 12 hours and idle limit.
 */
const RENEW_AFTER_MS = 24 * 3600 * 1000;
let renewing = false;
async function renewIfDue(): Promise<void> {
  const token = localStorage.getItem(KEY);
  if (!token || renewing) return;
  const c = tokenClaims(token);
  const issued = Number(c?.iat) * 1000;
  if (c?.rem !== 1 || !issued || Date.now() - issued < RENEW_AFTER_MS) return;
  renewing = true;
  try {
    const res = await fetch('/api/auth/refresh', { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return;
    const d = await res.json();
    // Signed out, or signed in as someone else, while the request was out: keep what is there now.
    if (localStorage.getItem(KEY) !== token || typeof d?.token !== 'string') return;
    localStorage.setItem(KEY, d.token);
    const u = JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') as StoredUser | null;
    if (u && u.userId === d.userId) {
      localStorage.setItem(USER_KEY, JSON.stringify({ ...u, isAdmin: d.isAdmin === true, ...(Array.isArray(d.games) ? { games: d.games } : {}) }));
    }
  } catch {
    /* offline or the server is down: the session is still valid, so try again later */
  } finally {
    renewing = false;
  }
}

if (typeof window !== 'undefined') {
  let lastWrite = 0;
  const expireNow = () => {
    endSession();
    window.location.reload();
  };
  const touch = () => {
    if (!localStorage.getItem(KEY)) return;
    if (sessionExpired()) return expireNow();
    const now = Date.now();
    if (now - lastWrite < 30_000) return;
    lastWrite = now;
    localStorage.setItem(ACTIVE_KEY, String(now));
    void renewIfDue();
  };
  window.setTimeout(() => { if (localStorage.getItem(KEY) && !sessionExpired()) void renewIfDue(); }, 2000);
  for (const ev of ['pointerdown', 'keydown', 'visibilitychange']) {
    window.addEventListener(ev, touch, { passive: true });
  }
  window.setInterval(() => {
    if (localStorage.getItem(KEY) && sessionExpired()) expireNow();
  }, 60_000);
}

export const getToken = (): string | null => {
  checkSession();
  return localStorage.getItem(KEY);
};

export const getStoredUser = (): StoredUser | null => {
  checkSession();
  const raw = localStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
};

/** Called on sign-in. Starts the idle clock with the token, so a fresh session is never stale. */
export const setToken = (t: string) => {
  localStorage.setItem(KEY, t);
  localStorage.setItem(ACTIVE_KEY, String(Date.now()));
};
export const setStoredUser = (u: StoredUser) => localStorage.setItem(USER_KEY, JSON.stringify(u));
