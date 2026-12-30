/** The portal's requests for matches between people, and what is said while there is no relay to carry them. Fetched with the lobby's list of tables and with a table. */
import { matchApi } from '../lib/matchClient';
import type { BirdOnline } from '../sim/onlineMatch';

export const tables = matchApi<BirdOnline>('bird-and-bastard');
export const NOT_OPEN = 'Playing with friends is not open yet. A match against the computer is.';
/** Whether there is a relay: asked for a ticket to no match at all, the portal says which it is that is wanting. Null when it could not be asked. */
export async function isOpen(): Promise<boolean | null> {
  const r = await tables.ticket('none');
  return r.ok ? true : r.code === 'no_relay' ? false : r.status === 404 ? true : null;
}

const heard = (r: { ok: boolean; status?: number }): boolean => r.ok || (r.status !== 0 && r.status !== 429 && (r.status ?? 0) < 500);
/** Ask again until the portal has answered one way or the other, on this page and after it: a word lost on the line would leave the table with the wrong idea of the seat. */
export async function insist<R extends { ok: boolean; status?: number }>(ask: () => Promise<R>, tries = 40, wait = 1000): Promise<R> {
  let r = await ask();
  for (let k = 1; k < tries && !heard(r); k++) {
    await new Promise(done => setTimeout(done, Math.min(30_000, wait * 2 ** Math.min(k - 1, 5))));
    r = await ask();
  }
  return r;
}
