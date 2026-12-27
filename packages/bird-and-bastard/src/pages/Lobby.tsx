import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import { Button, Field, SelectField, Toggle } from '../lib/Kit';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import PortalNav from '../components/PortalNav';
import { DIFFICULTY, MAP_DIMS, PRESETS, type PresetId } from '../sim/rules';
import type { Difficulty, MapSize, Setup } from '../sim/types';

export const TITLE = 'Rise of The Bird and The Bastard';

export default function Lobby() {
  const navigate = useNavigate();
  const { saves, savesLoaded, error, createGame, loadGame, deleteGame } = useGameHybrid();
  const user = getStoredUser();
  const [preset, setPreset] = useState<PresetId>('story');
  const [setup, setSetup] = useState<Setup>(PRESETS.story.setup);
  const [name, setName] = useState('');
  const [seed, setSeed] = useState('');
  const [busy, setBusy] = useState(false);
  // The last start was refused: the reason shows beside the button, not only at the top of the page.
  const [refused, setRefused] = useState(false);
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
    try {
      const id = await createGame(name.trim() || (preset === 'story' ? 'Austhwaite' : preset === 'long' ? 'The Long Dale' : preset === 'houses' ? 'Four Houses' : 'A new dale'), setup, preset !== 'story' ? seed.trim() || undefined : undefined);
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
  const choose = (p: PresetId) => { setPreset(p); setSetup(PRESETS[p].setup); };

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
              {(Object.keys(PRESETS) as PresetId[]).map(p => (
                <button key={p} type="button" aria-pressed={preset === p} onClick={() => choose(p)}>
                  <b>{PRESETS[p].label}</b>
                  <span>{PRESETS[p].blurb}</span>
                </button>
              ))}
            </div>
            <SelectField label="Difficulty" value={setup.difficulty} hint={DIFFICULTY[setup.difficulty].blurb} onChange={e => setSetup({ ...setup, difficulty: e.target.value as Difficulty })}>
              {(Object.keys(DIFFICULTY) as Difficulty[]).map(d => <option key={d} value={d}>{DIFFICULTY[d].label}</option>)}
            </SelectField>
            {preset !== 'story' && preset !== 'houses' && (
              <>
                <SelectField label="Land" value={setup.size} onChange={e => setSetup({ ...setup, size: e.target.value as MapSize })}>
                  {(Object.keys(MAP_DIMS) as MapSize[]).filter(z => z !== 'houses').map(z => <option key={z} value={z}>{MAP_DIMS[z].label}</option>)}
                </SelectField>
                <Toggle pressed={setup.manor} onPressedChange={v => setSetup({ ...setup, manor: v })}>Silver, tenures and packmen</Toggle>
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
            {preset === 'houses' && <Field label="Seed (optional)" value={seed} maxLength={64} placeholder="Any word" hint="The same word makes the same valley. Your neighbours always begin with a full store, and are given nothing after. Difficulty is how much less you begin with." onChange={e => setSeed(e.target.value)} />}
            <Field label="Name this dale (optional)" value={name} maxLength={60} placeholder={preset === 'story' ? 'Austhwaite' : preset === 'long' ? 'The Long Dale' : preset === 'houses' ? 'Four Houses' : 'A new dale'} onChange={e => setName(e.target.value)} />
            {error && refused && <p role="alert" className="bb-error" data-testid="refused">{error}</p>}
            <div>
              <Button tone="primary" onClick={begin} disabled={busy} data-testid="begin">
                {busy ? <BusyLabel>Settling</BusyLabel> : 'Begin the game'}
              </Button>
            </div>
          </section>
          <section aria-labelledby="your-dales" data-testid="saves">
            <h2 id="your-dales">Your dales</h2>
            {!savesLoaded ? <LoadingRows /> : saves.length === 0 ? (
              <p style={{ color: 'var(--ui-text-soft)' }}>None yet. The first chapter is six years, about twenty-five minutes at Normal speed.</p>
            ) : (
              <ul className="bb-saves">
                {saves.map(s => (
                  <li key={s.id}>
                    <div>
                      <b>{s.name}</b>
                      <small>{s.status === 'victory' ? 'Chapter finished' : s.status === 'defeated' ? 'Lost' : `In ${s.turn}`} · saved {new Date(s.savedAt).toLocaleString()}</small>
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
