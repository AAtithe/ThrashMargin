/**
 * Scripts that are fetched only when they are wanted, and what is done when one does not come. Two things can stop one: the line,
 * and a new version of the game put up while this page was open, which takes the old files away. The first is worth trying again. The
 * second never comes right by itself: the page has to be opened anew, and before it is, the dale must be in its save.
 */

/** Keeps the dale that is open, and says whether it is kept. Null while none is. */
let keeper: (() => Promise<boolean>) | null = null;
export function keepBefore(f: (() => Promise<boolean>) | null): void { keeper = f; }

const HERE = /assets\/index-[\w-]+\.js/;
/** Whether the page being served now is another than the one that is open. False where it cannot be asked. */
export async function outOfDate(): Promise<boolean> {
  const mine = [...document.querySelectorAll('script[src]')].map(s => HERE.exec((s as HTMLScriptElement).src)?.[0]).find(Boolean);
  // A page that is not built (npm run dev) has no version.
  if (!mine) return false;
  try {
    const res = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' });
    if (!res.ok) return false;
    const now = HERE.exec(await res.text())?.[0];
    return !!now && now !== mine;
  } catch {
    return false;
  }
}

const KEY = 'bird_renewed';
/** Not twice in so many milliseconds: whatever is wrong then, opening the page again does not mend it. */
const ONCE = 60_000;
/** Keep the dale and open the page again. It is not done, and the answer is false, if the dale could not be kept or it has just been done. `asked`: the player pressed for it. */
export async function renew(asked = false): Promise<boolean> {
  try {
    if (!asked && Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < ONCE) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch { if (!asked) return false; }
  if (keeper && !(await keeper())) return false;
  window.location.reload();
  return true;
}
/** What to do when a script did not come: true if the page is on its way to being opened again. */
export async function mend(): Promise<boolean> { return (await outOfDate()) && renew(); }

/** Do these one after another when the browser has nothing better to do, and do not mind if one fails: it is asked for again when it is wanted. Says how to stop. */
export function quietly(all: readonly (() => Promise<unknown>)[], after: number): () => void {
  let stopped = false;
  const idle = () => new Promise<void>(go => { if ('requestIdleCallback' in window) window.requestIdleCallback(() => go(), { timeout: 5000 }); else setTimeout(go, 400); });
  const t = window.setTimeout(async () => {
    // Somebody who has asked for as little as may be fetched is not sent things he may never look at.
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    for (const f of all) {
      await idle();
      if (stopped) return;
      await f().catch(() => {});
    }
  }, after);
  return () => { stopped = true; window.clearTimeout(t); };
}
