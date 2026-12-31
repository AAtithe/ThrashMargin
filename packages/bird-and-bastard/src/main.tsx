import React from 'react';
import ReactDOM from 'react-dom/client';
import Lobby from './pages/Lobby';
import { later } from './components/later';
import Fault from './components/Fault';
import { quietly } from './hooks/fetched';
import { useDale, useTable } from './hooks/route';
import { applyScheme, initialScheme } from './lib/colorScheme';
import { initMotion } from './lib/motion';
// Served from the portal itself: its security policy allows no outside fonts. Both are under the SIL Open Font License.
import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import './portal.css';
import './lib/kit.css';
import './styles.css';

// Light or dark and the animation pace are the player's choice, shared across the portal.
applyScheme(initialScheme());
initMotion();

/** The rules, the dale and all its drawing are a separate script, so the lobby opens without waiting for them. */
const GameScreen = later(() => import('./pages/GameScreen').then(m => m.default), 'window', 'Opening the dale');
/** A match between people: the table before it begins, the match, and how it ended. */
const OnlineTable = later(() => import('./pages/OnlineTable').then(m => m.default), 'window', 'Finding the table');
// It is sent for once the first page has settled, and is there by the time a dale is chosen.
quietly([GameScreen.fetch], 0);

/** A dale to a screen: going from one to another, by the browser's own back and forward, puts the first away and its last save with it. */
const Page = () => { const id = useDale(); const table = useTable(); return table !== null ? <OnlineTable key={table} id={table} /> : id === null ? <Lobby /> : <GameScreen key={id} />; };

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><Fault><Page /></Fault></React.StrictMode>);
