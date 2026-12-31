import { useEffect, useState } from 'react';

/** The narrow screen's layout: the rail along the foot, and the console a sheet over the map. As in styles.css. */
export const NARROW = '(max-width: 900px), (max-height: 480px)';
/** A phone on its side: hardly any height to spare. */
const LOW = '(max-height: 480px)';
function useMatch(media: string): boolean {
  const [is, set] = useState(() => window.matchMedia(media).matches);
  useEffect(() => {
    const q = window.matchMedia(media);
    const on = () => set(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, [media]);
  return is;
}
export const useNarrow = (): boolean => useMatch(NARROW);
export const useLow = (): boolean => useMatch(LOW);
