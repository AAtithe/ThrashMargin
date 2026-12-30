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
