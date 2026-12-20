// The Race of Scorpions bar: lib/PortalNav.tsx, generated from shared/portal/client/PortalNav.tsx
// (edit that, then npm run sync-shared). The House of Niccolò adds its own sound switch to it: the
// game screen's header carries it; the lobby has nothing to hear.
import SharedPortalNav from '../lib/PortalNav';
import SoundToggle from './SoundToggle';

export default function PortalNav({ variant = 'header', sound = false }: { variant?: 'header' | 'footer'; sound?: boolean }) {
  return <SharedPortalNav variant={variant} extra={sound ? <SoundToggle className="rs-btn" /> : undefined} />;
}
