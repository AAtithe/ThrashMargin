/** Fetching the wings of the engine (sim/wings.ts) for the dale that is open: quietly before it can want them (components/parts.tsx, `ahead`), and at once for one that wants them now. */
import { useEffect, useState } from 'react';
import { fit, isFitted, needs, type WingName, type Wings } from '../sim/wings';
import type { GameState } from '../sim/types';
import { mend, renew } from './fetched';

const FROM: { [K in WingName]: () => Promise<Wings[K]> } = {
  field: () => import('../sim/fieldwing'),
  piel: () => import('../sim/pielwing'),
  rivals: () => import('../sim/rivalswing'),
  story: () => import('../sim/storywing'),
};
const get = async <K extends WingName>(name: K): Promise<void> => { if (!isFitted(name)) fit(name, await FROM[name]()); };
export const fetchWing = (name: WingName): Promise<void> => get(name);

/**
 * Whether the open dale may go on. While a wing it may want at its next tick is not here it may not: nothing is ticked or ordered, and the loader stands
 * in its place. `lost`: it could not be fetched, and `again` asks once more.
 */
export function useWings(s: GameState | null): { ready: boolean; lost: boolean; again: () => void } {
  const want = s ? needs(s).filter(n => !isFitted(n)) : [];
  const key = want.join();
  const [lost, setLost] = useState(false);
  const [n, setN] = useState(0);
  const [, come] = useState(0);
  useEffect(() => {
    if (!key) return;
    let gone = false;
    setLost(false);
    Promise.all((key.split(',') as WingName[]).map(fetchWing)).then(() => { if (!gone) come(x => x + 1); }, async () => {
      if (await mend()) return;
      if (!gone) setLost(true);
    });
    return () => { gone = true; };
  }, [key, n]);
  // Some browsers will not fetch again what failed once, so the second time the page itself is opened again, with the dale kept.
  const again = async () => { if (n > 0 && (await renew(true))) return; setLost(false); setN(x => x + 1); };
  return { ready: !want.length, lost, again };
}
