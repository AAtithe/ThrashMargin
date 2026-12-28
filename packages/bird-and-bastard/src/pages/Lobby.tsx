import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import { Button, Field, SelectField, Toggle } from '../lib/Kit';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import PortalNav from '../components/PortalNav';
import { DIFFICULTY, MAP_DIMS, PRESETS, type PresetId } from '../sim/rules';
import { chapterNotes } from '../hooks/chapterNote';
import type { Made } from '../hooks/useGameLocal';
import type { Difficulty, MapSize, Setup } from '../sim/types';

/**
 * The Stanleys is first and is what a new player begins with. Its first chapter is The Heiress over again, with the same six years and the same
 * guided start, and whoever finishes it goes on in the same dale and not back to this page. The Heiress is for somebody who wants the one evening.
 */
/** The presets of the rules, and the last chapter by itself, which is not begun from the beginning (sim/eve.ts). */
type Card = PresetId | 'eve';
const EVE = { label: 'Bosworth, 1484', blurb: 'The last chapter by itself. The house is ready made: it was grown from 1345 by the rules everybody plays by, but not by you. A year and a half to get ready, then the road, and the field.' };
const NAMES: Record<Card, string> = { saga: 'The Stanleys', eve: 'The summer of 1485', story: 'Austhwaite', long: 'The Long Dale', houses: 'Four Houses', plain: 'A new dale' };

export const TITLE = 'Rise of The Bird and The Bastard';

export default function Lobby() {
  const navigate = useNavigate();
  const { saves, savesLoaded, error, createGame, loadGame, deleteGame } = useGameHybrid();
  const user = getStoredUser();
  const [preset, setPreset] = useState<Card>('saga');
  const [setup, setSetup] = useState<Setup>(PRESETS.saga.setup);
  const [name, setName] = useState('');
  const [seed, setSeed] = useState('');
  const [busy, setBusy] = useState(false);
  // The last start was refused: the reason shows beside the button, not only at the top of the page.
  const [refused, setRefused] = useState(false);
  /** The file with the house of 1484 in it could not be fetched. */
  const [lost, setLost] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  /**
   * Every game on the portal requires a real account. There is no guest path, and none is to be
   * added back: one existed and was deliberately removed. See CLAUDE.md at the repo root.
   *
   * This check is presentational: it reads `tm_user` from localStorage and decides what to render.
   * The real boundary is server-side (api/_lib/auth.ts and api/play/[kind].ts), where every request
   * without a valid session is refused with 401. Do not relax either half to make local work easier.
   */
  if (!user) {
    return (
      <div className="bb-page">
        <PortalNav />
        <main style={{ maxWidth: 520, textAlign: 'center' }}>
          <h1>{TITLE}</h1>
          <p className="bb-lede" style={{ marginInline: 'auto' }}>Sign in to keep your dales on your account.</p>
          <Button tone="primary" onClick={() => { window.location.href = '/thrash-margin/login?next=/bird-and-bastard/'; }}>
            Sign in / Register
          </Button>
        </main>
        <PortalNav variant="footer" />
      </div>
    );
  }

  // Game access, set per account on the Admin page. Presentational, like the check above: the
  // server refuses every request to a game the account does not have (api/play/[kind].ts).
  if (!hasGameAccess(user, 'bird_bastard')) {
    return <NoGameAccess title={TITLE} header={<PortalNav variant="header" />} footer={<PortalNav variant="footer" />} />;
  }

  const begin = async () => {
    if (busy) return;
    setBusy(true);
    setRefused(false);
    setLost(false);
    try {
      const called = name.trim() || NAMES[preset];
      let made: Made | undefined;
      if (preset === 'eve') {
        try {
          // The house is a file of its own, and nobody fetches it who has not asked for it.
          const eve = await import('../sim/eve');
          const raw = await eve.loadEve();
          made = (id, createdAt) => eve.fromEve(raw, { id, name: called, difficulty: setup.difficulty, open: setup.open, seed: seed.trim(), createdAt });
        } catch {
          setLost(true);
          setRefused(true);
          return;
        }
      }
      const id = await createGame(called, setup, preset !== 'story' ? seed.trim() || undefined : undefined, made);
      if (id) navigate(`/game/${id}`);
      else setRefused(true);
    } finally {
      setBusy(false);
    }
  };
  const open = async (id: string) => {
    await loadGame(id);
    navigate(`/game/${id}`);
  };
  const notes = chapterNotes();
  const choose = (p: Card) => { setPreset(p); setSetup(PRESETS[p === 'eve' ? 'saga' : p].setup); };
  const cards = (Object.keys(PRESETS) as PresetId[]).flatMap<Card>(p => (p === 'saga' ? [p, 'eve'] : [p]));

  return (
    <div className="bb-page">
      <PortalNav />
      <div className="bb-hero"><img src={`${import.meta.env.BASE_URL}hero.webp`} alt="Austhwaite in 1357: a timber hall, thatched cottages and a river under the fells" width="1600" height="640" /></div>
      <main>
        <h1>{TITLE}</h1>
        <p className="bb-lede">
          Six households, a ford and a wet valley floor. Lay the paths that every log and sack must be carried along,
          find what is holding the dale back, and have bread in store before the pestilence comes.
        </p>
        {error && !refused && <p role="alert" className="bb-error">{error}</p>}
        <div className="bb-lobby">
          <section aria-labelledby="new-dale" className="bb-form" data-testid="new-game">
            <h2 id="new-dale">Begin</h2>
            <div className="bb-pick" role="group" aria-label="How to play">
              {cards.map(p => (
                <button key={p} type="button" aria-pressed={preset === p} data-testid={`preset-${p}`} onClick={() => choose(p)}>
                  <b>{(p === 'eve' ? EVE : PRESETS[p]).label}</b>
                  <span>{(p === 'eve' ? EVE : PRESETS[p]).blurb}</span>
                </button>
              ))}
            </div>
            <SelectField label="Difficulty" value={setup.difficulty} hint={DIFFICULTY[setup.difficulty].blurb} onChange={e => setSetup({ ...setup, difficulty: e.target.value as Difficulty })}>
              {(Object.keys(DIFFICULTY) as Difficulty[]).map(d => <option key={d} value={d}>{DIFFICULTY[d].label}</option>)}
            </SelectField>
            {(preset === 'long' || preset === 'plain') && (
              <>
                <SelectField label="Land" value={setup.size} onChange={e => setSetup({ ...setup, size: e.target.value as MapSize })}>
                  {(Object.keys(MAP_DIMS) as MapSize[]).filter(z => z !== 'houses' && z !== 'lakes').map(z => <option key={z} value={z}>{MAP_DIMS[z].label}</option>)}
                </SelectField>
                <Toggle pressed={setup.manor} onPressedChange={v => setSetup({ ...setup, manor: v })}>Silver, tenures and packmen</Toggle>
                <Toggle pressed={setup.family && setup.manor} disabled={!setup.manor} disabledReason={setup.manor ? '' : 'A family needs silver and tenures to live by.'} onPressedChange={v => setSetup({ ...setup, family: v })} data-testid="family-switch">A family, with heirs and marriages</Toggle>
                <Toggle pressed={setup.growth} onPressedChange={v => setSetup({ ...setup, growth: v })}>Growth: tiers, trades and raising</Toggle>
                <Toggle pressed={setup.weather} onPressedChange={v => setSetup({ ...setup, weather: v })}>Good and bad harvests</Toggle>
                <Field label="Seed (optional)" value={seed} maxLength={64} placeholder="Any word" hint="The same word makes the same dale." onChange={e => setSeed(e.target.value)} />
              </>
            )}
            {preset === 'houses' && (
              <div>
                <Toggle pressed={setup.conflict} onPressedChange={v => setSetup({ ...setup, conflict: v })} data-testid="conflict">Raids and feuds</Toggle>
                <p className="kit-hint">{setup.conflict ? 'From 1351 your neighbours, and riders from over the border, may come for your stock and stores. You may call up men, build towers, and ride against them. Expect a raid about ' + { gentle: 'one year in four.', fair: 'one year in three.', hard: 'every other year.' }[setup.difficulty] : 'Nobody takes up arms. The four houses contend by land, law and marriage alone.'}</p>
              </div>
            )}
            {preset === 'houses' && <Toggle pressed={setup.family} onPressedChange={v => setSetup({ ...setup, family: v })} data-testid="family-switch">A family, with heirs and marriages</Toggle>}
            {(preset === 'saga' || preset === 'eve') && (
              <div>
                <Toggle pressed={setup.open} onPressedChange={v => setSetup({ ...setup, open: v })} data-testid="open-switch">Open history</Toggle>
                <p className="kit-hint">{setup.open ? 'Either king may be left standing at Bosworth, and it is decided on the field. Nothing before that day is changed.' : 'History holds: Richard falls at Bosworth and Henry is crowned, whatever you do. What becomes of your own house is not settled.'}</p>
              </div>
            )}
            {preset === 'eve' && <Field label="Seed (optional)" value={seed} maxLength={64} placeholder="Any word" hint="The house and the land are the same for everybody. The word sets the luck." onChange={e => setSeed(e.target.value)} />}
            {preset === 'saga' && <Field label="Seed (optional)" value={seed} maxLength={64} placeholder="Any word" hint="The land is the same for everybody. The word sets the weather and the luck." onChange={e => setSeed(e.target.value)} />}
            {preset === 'houses' && <Field label="Seed (optional)" value={seed} maxLength={64} placeholder="Any word" hint="The same word makes the same valley. Your neighbours always begin with a full store, and are given nothing after. Difficulty is how much less you begin with." onChange={e => setSeed(e.target.value)} />}
            <Field label="Name this dale (optional)" value={name} maxLength={60} placeholder={NAMES[preset]} onChange={e => setName(e.target.value)} />
            {refused && (lost || error) && <p role="alert" className="bb-error" data-testid="refused">{lost ? 'The house of 1484 could not be fetched. Check your connection, and try again.' : error}</p>}
            <div>
              <Button tone="primary" onClick={begin} disabled={busy} data-testid="begin">
                {busy ? <BusyLabel>Settling</BusyLabel> : 'Begin the game'}
              </Button>
            </div>
          </section>
          <section aria-labelledby="your-dales" data-testid="saves">
            <h2 id="your-dales">Your dales</h2>
            {!savesLoaded ? <LoadingRows /> : saves.length === 0 ? (
              <p style={{ color: 'var(--ui-text-soft)' }}>None yet. A first chapter is six years, about twenty-five minutes at Normal speed. All eight of The Stanleys are about three hours and three quarters. Bosworth by itself is about half an hour.</p>
            ) : (
              <ul className="bb-saves">
                {saves.map(s => (
                  <li key={s.id}>
                    <div>
                      <b>{s.name}</b>
                      <small>{whereIs(s, notes[s.id])} · saved {new Date(s.savedAt).toLocaleString()}</small>
                    </div>
                    <Button tone="primary" size="small" onClick={() => open(s.id)}>{s.status === 'active' ? 'Continue' : 'Open'}</Button>
                    {confirmDelete === s.id ? (
                      <>
                        <Button tone="danger" size="small" onClick={() => { setRefused(false); deleteGame(s.id); setConfirmDelete(null); }}>Delete it</Button>
                        <Button tone="quiet" size="small" onClick={() => setConfirmDelete(null)}>Keep</Button>
                      </>
                    ) : (
                      <Button tone="quiet" size="small" onClick={() => setConfirmDelete(s.id)}>Delete</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <section className="bb-tale" aria-labelledby="tale">
          <h2 id="tale">The bird and the bastard</h2>
          <p>
            The great Stanleys wear a badge of an eagle and a child. The story told of it, written down long after, is that Sir
            Thomas Lathom had no lawful son, but a boy by another woman. He had the child laid beneath an eagle’s nest, walked his
            wife that way, and let her find it. She took the bird’s gift home and raised him.
          </p>
          <p>
            Before he died the old man owned to the trick, and left most of his land to his daughter Isabel. She married a
            Stanley, and the bird went with her. Yours is the smaller house, over the fells in Eskdale, with neither yet.
          </p>
        </section>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}

/** How far a dale has got: its chapter where it has them and this device has seen it, and its year. */
function whereIs(s: { status: string; turn: number }, chapter?: string): string {
  if (s.status === 'defeated') return chapter ? `Lost in ${s.turn}, ${chapter}` : 'Lost';
  if (s.status === 'victory') return chapter ? `${chapter}, closed in ${s.turn}` : 'Chapter finished';
  return chapter ? `${chapter}, in ${s.turn}` : `In ${s.turn}`;
}
