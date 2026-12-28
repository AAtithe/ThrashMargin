import { useEffect, useState } from 'react';

/** The narrow screen's layout: the rail along the foot, and the console a sheet over the map. As in styles.css. */
export const NARROW = '(max-width: 900px), (max-height: 480px)';
export function useNarrow(): boolean {
  const [narrow, set] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const q = window.matchMedia(NARROW);
    const on = () => set(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return narrow;
}
