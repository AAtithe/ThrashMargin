import { useState } from 'react';
import { useNavigate, wanted } from '../hooks/route';
import { useDales } from '../hooks/useDales';
import { getStoredUser, getToken, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import { Button, Field, SelectField, Toggle } from '../lib/Kit';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import PortalNav from '../components/PortalNav';
import { later } from '../components/later';
import { DIFFICULTY, MAP_DIMS, PRESETS, type PresetId } from '../sim/rules';
import { chapterIn, chapterNotes, plainName } from '../hooks/chapterNote';
import { NOT_READY, notReady } from '../hooks/eveHouse';
import type { Difficulty, MapSize, Setup } from '../sim/types';

/**
 * The Stanleys is first and is what a new player begins with. Its first chapter is The Heiress over again, with the same six years and the same
 * guided start, and whoever finishes it goes on in the same dale and not back to this page. The Heiress is for somebody who wants the one evening.
 */
/** The presets of the rules, and two chapters by themselves, which are not begun from the beginning (sim/eve.ts). */
type Card = PresetId | 'eve' | 'piel';
const isLone = (p: Card): p is 'eve' | 'piel' => p === 'eve' || p === 'piel';
/** What each way in is, in a line, and how long it takes a person: the clock at Normal speed, with the pages and the fields (scripts/howlong.ts). */
const WAYS: Record<Card, { label: string; what: string; time: string; dale: string }> = {
  saga: { label: 'The Stanleys, 1345 to 1485', what: 'Take a hall and six households in 1345, and bring the family through to the field of Bosworth. The first chapter teaches the game as you play.', time: 'The first chapter is about half an hour. All eight are two to five hours, by how fast you run the clock.', dale: 'The Stanleys' },
  story: { label: 'The Heiress, 1345', what: 'The first chapter by itself, on a smaller map: six years, with a pestilence in the fourth.', time: 'About half an hour.', dale: 'Austhwaite' },
  eve: { label: 'Bosworth, 1484', what: 'The eighth chapter by itself, with the house ready made: a year and a half to prepare, the road south, and the battle. For somebody who knows the game.', time: 'About half an hour.', dale: 'The summer of 1485' },
  piel: { label: 'Piel, 1487', what: 'What came after, by itself, with the house ready made. An army lands in Furness for a boy it calls King Edward, and wants your corn. Any story that ends with King Henry can go on to it too.', time: 'About half an hour.', dale: 'The summer of 1487' },
  long: { label: 'The Long Dale', what: 'A wide dale to build up as far as it will go, with iron, cloth, ponies, bridges and silver. No pestilence.', time: 'No end. Growing it to its full size is several evenings.', dale: 'The Long Dale' },
  houses: { label: 'Four Houses', what: 'You and three neighbours in one valley, and land to be won by building, silver, marriage, law or arms.', time: 'No end. Raids begin after about half an hour, unless you turn them off.', dale: 'Four Houses' },
  rivals: { label: 'Rivals', what: 'Four houses all alike, and a match for land against three that the computer plays. Whoever holds the most at the last Michaelmas has won.', time: '', dale: 'Rivals' },
  plain: { label: 'Plain', what: 'Paths, goods and households, and nothing else: no silver, no bad years, no pestilence. The quietest.', time: 'No end.', dale: 'A new dale' },
};
/** How long a match is, for a person: scripts/howlong.ts rivals. */
const LENGTH: Record<8 | 14 | 20, { time: string }> = {
  8: { time: 'About 40 minutes at Normal, and 25 at Fast.' },
  14: { time: 'About an hour and a quarter at Normal, and 45 minutes at Fast.' },
  20: { time: 'About an hour and three quarters at Normal, and an hour and a few minutes at Fast.' },
};
const ORDER: readonly Card[] = ['saga', 'story', 'eve', 'piel', 'houses', 'rivals', 'long', 'plain'];
/** What a difficulty does, in this way of playing. The figures are those of DIFFICULTY (rules.ts) and of the house of 1484 (eve.ts). */
function hardly(p: Card, d: Difficulty): string {
  if (p === 'eve') return { gentle: '£30 more in the box than the house had, arms for twelve more men, and fewer against you.', fair: '£20 more in the box, arms for six more men, and a stronger enemy.', hard: '£10 more in the box, no arms to spare, and more against you.' }[d];
  if (p === 'piel') return { gentle: '£20 more in the box than the house had, arms for sixteen more men, and a smaller company at the ford.', fair: '£10 more in the box, arms for eight more men, and a stronger company.', hard: 'What the house had and no more, and a larger company, which pays less and takes more.' }[d];
  if (p === 'rivals') return { gentle: 'All four begin alike at every setting. Here the others go only for land that is for sale or waste, never to law, and never ride against you.', fair: 'All four begin alike. The others buy sooner, go to law where the odds are close to even, and ride out when they are fairly sure of it.', hard: 'All four begin alike. The others decide twice as often as at Gentle, buy at once, sue on less than even odds with a serjeant to speak for them, and ride out more readily.' }[d];
  if (p === 'houses') return { gentle: 'You begin with as much in store as your neighbours.', fair: 'You begin with less in store than your neighbours, and they decide more often.', hard: 'You begin with about half what your neighbours have, and they decide twice as often as at Gentle.' }[d];
  const store = { gentle: 'Bread for a year and a half, and plenty to build with', fair: 'Bread for little more than a year', hard: 'Bread for less than a year, and little to build with' }[d];
  if (p !== 'saga' && p !== 'story') return `${store}.`;
  return `${store}. ${{ gentle: 'The pestilence takes fewest.', fair: 'The first winter needs planning, and the pestilence takes more.', hard: 'The pestilence takes half as many again as at Gentle.' }[d]}`;
}

/** Tables of people, fetched once the page itself is there: most who come here come for a dale of their own. */
const OnlineTables = later(() => import('../components/OnlineTables').then(m => m.OnlineTables), 'nowhere', '');

export const TITLE = 'Rise of The Bird and The Bastard';

export default function Lobby() {
  const navigate = useNavigate();
  const { saves, savesLoaded, lost, again, error, createGame, deleteGame } = useDales();
  const user = getStoredUser();
  const [preset, setPreset] = useState<Card>('saga');
  const [setup, setSetup] = useState<Setup>(PRESETS.saga.setup);
  const [name, setName] = useState('');
  const [seed, setSeed] = useState('');
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(false);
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
          <Button tone="primary" onClick={() => { const dale = wanted(); window.location.href = `/thrash-margin/login?next=/bird-and-bastard/${dale ?? ''}`; }}>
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
      const called = name.trim() || WAYS[preset].dale;
      const id = await createGame(called, setup, preset !== 'story' ? seed.trim() || undefined : undefined, isLone(preset) ? preset : undefined);
      if (id) navigate(`/game/${id}`);
      else setRefused(true);
    } finally {
      setBusy(false);
    }
  };
  const open = (id: string) => navigate(`/game/${id}`);
  const notes = chapterNotes();
  const choose = (p: Card) => { setPreset(p); setRefused(false); setSetup({ ...PRESETS[isLone(p) ? 'saga' : p].setup, ...(p === 'rivals' ? { rivals: 8 } : {}) }); };

  const seedHint = isLone(preset) ? 'The house and the land are the same for everybody. The word sets the luck.' : preset === 'saga' ? 'The land is the same for everybody. The same word brings the same weather and luck.' : preset === 'houses' || preset === 'rivals' ? 'The same word makes the same valley.' : 'The same word makes the same dale.';
  /** Everything that may be changed and need not be: none of it stands between a newcomer and a first game. */
  const settings = (
    <>
      <SelectField label="Difficulty" value={setup.difficulty} hint={hardly(preset, setup.difficulty)} onChange={e => setSetup({ ...setup, difficulty: e.target.value as Difficulty })}>
        {(Object.keys(DIFFICULTY) as Difficulty[]).map(d => <option key={d} value={d}>{DIFFICULTY[d].label}</option>)}
      </SelectField>
      {(preset === 'long' || preset === 'plain') && (
        <>
          <SelectField label="Land" value={setup.size} onChange={e => setSetup({ ...setup, size: e.target.value as MapSize })}>
            {(Object.keys(MAP_DIMS) as MapSize[]).filter(z => z !== 'houses' && z !== 'lakes').map(z => <option key={z} value={z}>{MAP_DIMS[z].label}</option>)}
          </SelectField>
          <Toggle pressed={setup.manor} onPressedChange={v => setSetup({ ...setup, manor: v })}>Silver, tenancies and packmen who buy and sell</Toggle>
          <Toggle pressed={setup.family && setup.manor} disabled={!setup.manor} disabledReason={setup.manor ? '' : 'A family needs silver and tenancies to live by.'} onPressedChange={v => setSetup({ ...setup, family: v })} data-testid="family-switch">A family, with heirs and marriages</Toggle>
          <Toggle pressed={setup.growth} onPressedChange={v => setSetup({ ...setup, growth: v })}>Growth: more trades as the dale grows</Toggle>
          <Toggle pressed={setup.weather} onPressedChange={v => setSetup({ ...setup, weather: v })}>Good and bad harvests</Toggle>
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
          <Toggle pressed={setup.open} onPressedChange={v => setSetup({ ...setup, open: v })} data-testid="open-switch">Let the battle of Bosworth go either way</Toggle>
          <p className="kit-hint">{setup.open ? 'Either king may be left standing at Bosworth, and it is decided on the field. Nothing before that day is changed.' : 'Off, it ends as it did: Richard falls and Henry is crowned, whatever you do. What becomes of your own house is never settled beforehand.'}</p>
        </div>
      )}
      {preset !== 'story' && <Field label="A word to make it from (optional)" value={seed} maxLength={64} placeholder="Any word" hint={seedHint} onChange={e => setSeed(e.target.value)} />}
      <Field label="Name this dale (optional)" value={name} maxLength={40} placeholder={WAYS[preset].dale} onChange={e => setName(e.target.value)} />
    </>
  );

  /** How long a match is comes before everything else about it. */
  const years = preset === 'rivals' && (
    <SelectField label="How long" value={setup.rivals || 8} data-testid="match-years" onChange={e => setSetup({ ...setup, rivals: Number(e.target.value) as 8 })}>
      {([8, 14, 20] as const).map(y => <option key={y} value={y}>{y} years, to Michaelmas {1345 + y}</option>)}
    </SelectField>
  );

  return (
    <div className="bb-page">
      <PortalNav />
      <div className="bb-hero"><img src={`${import.meta.env.BASE_URL}hero.webp`} alt="Austhwaite in 1357: a timber hall, thatched cottages and a river under the fells" width="1600" height="640" /></div>
      <main>
        <h1>{TITLE}</h1>
        <p className="bb-lede">
          Build up a hall and a village in the Lake District of 1345. Everything in it is carried by somebody, on foot, so you lay the
          paths as well as the houses, and find what is holding the place back.
        </p>
        {error && !refused && <p role="alert" className="bb-error">{error}</p>}
        <div className="bb-lobby" data-back={saves.length ? '' : undefined}>
          <section aria-labelledby="new-dale" className="bb-form" data-testid="new-game">
            <h2 id="new-dale">{saves.length ? 'Begin another' : 'Begin'}</h2>
            {ORDER.map(p => (
              <div key={p} className="bb-way" data-on={preset === p ? '' : undefined}>
                <button type="button" aria-pressed={preset === p} data-testid={`preset-${p}`} onClick={() => choose(p)}>
                  <span className="bb-way-top"><b>{WAYS[p].label}</b>{p === 'saga' && <i>{saves.length ? 'The whole story' : 'Start here'}</i>}</span>
                  <span>{WAYS[p].what}</span>
                  <small>{p === 'rivals' ? LENGTH[(preset === p ? setup.rivals || 8 : 8) as 8].time : WAYS[p].time}</small>
                </button>
                {preset === p && (
                  <div className="bb-way-on">
                    {years}
                    {refused && error && <p role="alert" className="bb-error" data-testid="refused">{error}</p>}
                    <Button tone="primary" onClick={begin} disabled={busy} data-testid="begin">
                      {busy ? <BusyLabel>Settling</BusyLabel> : refused && isLone(preset) ? 'Try again' : 'Begin the game'}
                    </Button>
                    <details open={more} onToggle={e => setMore(e.currentTarget.open)}>
                      <summary data-testid="settings"><span>Settings: <b>{DIFFICULTY[setup.difficulty].label}</b>{preset === 'houses' && !setup.conflict && ', no raids'}{preset === 'rivals' && `, ${setup.rivals || 8} years`}{setup.open && ', Bosworth undecided'}</span></summary>
                      {more && <div className="bb-form">{settings}</div>}
                    </details>
                  </div>
                )}
              </div>
            ))}
          </section>
          <section aria-labelledby="your-dales" data-testid="saves">
            <h2 id="your-dales">Your dales</h2>
            {!savesLoaded ? <LoadingRows /> : lost && saves.length === 0 ? (
              <div role="alert" data-testid="list-lost">
                <p>{lost === 'access' ? 'This game is turned off for your account, so your dales cannot be opened. They are kept. Ask whoever looks after your account to turn it on.' : 'Your dales could not be fetched just now. They are safe on your account. Check your connection, and try again.'}</p>
                <Button onClick={again}>Try again</Button>
              </div>
            ) : saves.length === 0 ? (
              <p style={{ color: 'var(--ui-text-soft)' }}>None yet. A dale is kept on your account as you play, so you can stop at any moment and go on from there, on another device too. Times here are at Normal speed. The clock can be run at twice and four times that, and stopped whenever you like.</p>
            ) : (
              <ul className="bb-saves">
                {saves.map(s => (
                  <li key={s.id}>
                    <div>
                      <b>{notReady(s.name) ? s.name.slice(0, -NOT_READY.length) : plainName(s.name)}</b>
                      <small>{notReady(s.name) ? 'Its house is given to it when it is opened' : whereIs(s, chapterIn(s.name) ?? notes[s.id])} · saved {new Date(s.savedAt).toLocaleString()}</small>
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
            {getToken() && <OnlineTables />}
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

/** How far a dale has got: its chapter where it has them and this device has seen it, its year, and what it was left in the middle of. */
function whereIs(s: { status: string; turn: number }, note?: string): string {
  const [chapter, left] = (note ?? '').split('; ');
  // A match: how it stands and to what year it is played, or how it ended.
  if (chapter.startsWith('Rivals, ')) return s.status === 'active' ? `In ${s.turn}, ${chapter.slice(8)}. It is played to Michaelmas ${left}` : `Rivals, over in ${left}: ${chapter.slice(8)}`;
  if (s.status === 'defeated') return chapter ? `Lost in ${s.turn}, ${chapter}` : 'Lost';
  if (s.status === 'victory') return chapter ? `${chapter}, closed in ${s.turn}` : 'Chapter finished';
  return chapter ? `${chapter}, in ${s.turn}${left ? `, and ${left}` : ''}` : `In ${s.turn}`;
}
