import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { CompassWind, Die, GoodIcon, Hero, ShipPortrait, TeaChest, WaxSeal } from '../components/Art';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import {
  DEFAULT_DIFFICULTY,
  DIFFICULTIES,
  FACE_UP_CONTRACTS,
  MAX_CAPTAINS,
  PAYOUT_MULTIPLIERS,
  PRESETS,
  SHARE_MAJORITY,
  TOTAL_SHARES,
  VICTORY_CASH,
  type Difficulty,
  type PresetName,
} from '../sim/rules';
import type { Hazards } from '../sim/types';
import { VOYAGE_ROUNDS } from '../sim/voyage';
import { FONT, HUD, UI, money } from '../theme';
import PortalNav from '../components/PortalNav';
import { Button, ButtonLink, Label, MarkCheck, MarkClose, Panel, bodySmall, cardTitle, dataText, labelStyle, tile, tileChosen } from '../components/ui';
import { Field } from '../lib/Kit';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import { DEFAULT_TURN_HOURS, matchApi } from '../lib/matchClient';
import { TurnLimitField } from '../lib/MatchBar';
import OnlineMatches from '../components/OnlineMatches';

const onlineApi = matchApi('tea-race');

/**
 * Every optional rule, in the order they are offered. One row here is the whole of a switch: the
 * checkbox list and the preset comparison are both generated from it.
 */
/**
 * The optional rules, grouped. Each group becomes a collapsible section in the lobby.
 *
 * Grouping is not decoration: ten switches in one flat list is a wall of text nobody reads before a
 * game, and the groups are the same three axes the presets are built along — the world, money, and
 * the shape of the race. Reading the headings tells you what kind of game you are setting up without
 * opening any of them.
 */
type SwitchGroup = 'The world' | 'Money' | 'The race';

export const SWITCH_GROUPS: SwitchGroup[] = ['The world', 'Money', 'The race'];

const SWITCHES: { key: keyof Hazards & string; group: SwitchGroup; name: string; blurb: string }[] = [
  {
    key: 'weather',
    group: 'The world',
    name: 'Wind and weather',
    blurb:
      'A seasonal wind chart, so the fast way round changes through the year, and storms that cost time.',
  },
  {
    key: 'piracy',
    group: 'The world',
    name: 'Pirates',
    blurb:
      'Ransoms and the occasional seizure in piratical waters. Guns and insurance become worth buying.',
  },
  {
    key: 'events',
    group: 'The world',
    name: 'World events',
    blurb:
      'Dock strikes, embargoes, gluts, shortages and Admiralty bounties. What is worth carrying changes under you.',
  },
  {
    key: 'hostileBids',
    group: 'The race',
    name: 'Hostile bids',
    blurb:
      'Buy a share off anyone, even the leader, whatever your own holding. Cheapest when you hold least, and every bid made by anyone doubles the price for everyone after. Falling behind stops being fatal.',
  },
  {
    key: 'quaysideSales',
    group: 'Money',
    name: 'Quayside sales',
    blurb:
      'Offload cargo you cannot place at a loss instead of dumping it for nothing. A quay that deals in the good pays far better than one that does not.',
  },
  {
    key: 'wages',
    group: 'Money',
    name: 'Crew wages',
    blurb:
      'Every ship costs money every round, and a laden one costs more. Cash stops being a score and becomes a constraint. Games run about half as long again.',
  },
  {
    key: 'loans',
    group: 'Money',
    name: 'Loans',
    blurb:
      'Borrow against your ships and shares at interest. A way through a bad season, and a way to gamble on one good run. What you owe counts against you if a claim is settled on assets.',
  },
  {
    key: 'deadlines',
    group: 'The race',
    name: 'Commissions expire',
    blurb:
      'Cards come off the board if nobody fills them, and cargo loses value the longer it sits in the hold. The race gets a clock.',
  },
  {
    key: 'shipClasses',
    group: 'The race',
    name: 'Ship classes',
    blurb:
      'A fast clipper, a roomy barque and an armed Indiaman, instead of one hull repeated. What your fleet is made of becomes a position.',
  },
  {
    key: 'agents',
    group: 'Money',
    name: 'Port agents',
    blurb:
      'A permanent man on the ground at one quay: cheaper lading, a better price for cargo sold off, and word ahead of the market. Where you trade becomes a position you hold.',
  },
  {
    key: 'teaRace',
    group: 'The race',
    name: 'The Great Tea Race',
    blurb:
      'Every summer the new season\'s tea comes down to Foochow, Shanghai and Hong Kong, and the first two ships to land it in London take a purse and a premium. One contest a year the whole table can see coming.',
  },
  {
    key: 'pressSail',
    group: 'The race',
    name: 'Cracking on',
    blurb:
      'Drive any ship for one more die of distance, once a turn. A bad throw carries away a spar: nothing gained, and slower until repaired. Ships at sea finally have a decision of their own.',
  },
  {
    key: 'encounters',
    group: 'The world',
    name: 'Encounters at sea',
    blurb:
      'Derelicts to salvage, castaways to take off, country traders with cargo going cheap, and pilots who know the reefs. Each one a choice: the ground it costs against what it brings.',
  },
  {
    key: 'charters',
    group: 'The race',
    name: "Owners' charters",
    blurb:
      'Two personal objectives each from your owners: land cargo in a region, be first home three times, trade into five regions, place in the tea race. Paid on completion and replaced. Public, so you can read what a rival is working towards.',
  },
  {
    key: 'renown',
    group: 'The race',
    name: 'Ship renown',
    blurb:
      'A ship that keeps winning earns a name, and the best hands sign on with her: a smart ship sails a point faster, a famous clipper two. Your fleet stops being interchangeable.',
  },
  {
    key: 'career',
    group: 'The race',
    name: 'Captain careers',
    blurb:
      'Experience from everything you do well, levels, and a skill tree of nine: Seamanship, Trade and Command, with skill points from level 3. Choose a build and grow into it. With eras on as well, your level is what opens up the game. A captain behind on shares learns faster.',
  },
  {
    key: 'ramp',
    group: 'The world',
    name: 'Eras',
    blurb:
      'The game ramps up as it goes. With captain careers on, it grows with you: the 1988 board and your charters at level 1, the chart at level 2, the dangers at level 3, everything at level 4. Without careers it follows the calendar instead, in three eras from rounds 1, 13 and 31. Only rules you have switched on ever arrive.',
  },
  {
    key: 'letters',
    group: 'The race',
    name: "The captain's letters",
    blurb:
      'About one turn in six, a sealed letter: Admiralty dispatches to carry against a bond, a crew wanting shore leave, a yard with a slip free, a patron with money to lend, or a rival wagering she lands a commission before you. Every one a choice, and the stakes rise with the years.',
  },
  {
    key: 'privateers',
    group: 'The world',
    name: 'Escorts and privateers',
    blurb:
      'Needs pirates. Hire an escort as a ship clears port, priced by the danger of her passage, and pirates trouble her far less. Or take a letter of marque for an armed ship and raid a rival\'s laden ship on your own leg: win the throw and take her dearest lot, lose it and limp home damaged. Arrives with the dangers.',
  },
  {
    key: 'contested',
    group: 'Money',
    name: 'Contested quays',
    blurb:
      'Ports have only so many berths: three at the great ports, two elsewhere, Liverpool without limit. A ship arriving at a full quay waits in the roads, unable to load or land, or pays the harbour master to put out a ship that lies idle. Arrives with the race.',
  },
  {
    key: 'portUpgrades',
    group: 'Money',
    name: 'Port upgrades',
    blurb:
      'Needs port agents. Grow an agent into a warehouse, where two lots wait ashore for a card that wants them, and then a wharf: a berth of your own that a full quay cannot take, and word of the commissions for that port before they are posted, for your eyes only. Each costs more than the last. Arrives with the race.',
  },
  {
    key: 'stocks',
    group: 'Money',
    name: 'The shipping exchange',
    blurb:
      'Three companies whose share prices rise and fall with the cargo actually landed in their waters. Not another way to win: somewhere for money to go, and a market to read.',
  },
];

/** Hazards with every optional field filled in, so comparisons never trip over undefined. */
type FullHazards = Required<Hazards>;

const normalise = (h: Hazards): FullHazards =>
  Object.fromEntries(SWITCHES.map(sw => [sw.key, h[sw.key] ?? false])) as FullHazards;

/** Which preset these settings are, if any. Generic, so a new switch needs no change here. */
function presetFor(h: FullHazards): PresetName | null {
  for (const key of Object.keys(PRESETS) as PresetName[]) {
    const want = normalise(PRESETS[key].hazards);
    if (SWITCHES.every(sw => want[sw.key] === h[sw.key])) return key;
  }
  return null;
}

export default function Lobby() {
  const navigate = useNavigate();
  const { saves, savesLoaded, error, createGame, loadGame, deleteGame } = useGameHybrid();
  const user = getStoredUser();

  const [name, setName] = useState('');
  const [humans, setHumans] = useState(1);
  const [ai, setAi] = useState(3);
  const [seed, setSeed] = useState('');
  const [humanNames, setHumanNames] = useState<string[]>(['You']);
  /**
   * One object rather than ten booleans.
   *
   * The switches were previously ten `useState` calls with the preset comparison hand-written in
   * three separate places, which meant adding the eleventh meant editing six sites and silently
   * mis-matching a preset if you missed one. Now a switch is one row of the SWITCHES table below.
   */
  const [hazards, setHazards] = useState<FullHazards>(() => normalise(PRESETS.full.hazards));
  const chosen = presetFor(hazards);
  /**
   * The tinkering area is shut on arrival and only one rule group opens at a time.
   *
   * The presets are the front door — showing ten switches and three difficulty buttons before anyone
   * has picked a game is how the screen became unreadable in the first place.
   */
  const [mode, setMode] = useState<'classic' | 'voyage'>('classic');
  const [tinkering, setTinkering] = useState(false);
  const [openGroup, setOpenGroup] = useState<SwitchGroup | null>(null);
  const [level, setLevel] = useState<Difficulty>(DEFAULT_DIFFICULTY);
  const [busy, setBusy] = useState(false);
  // The last start was refused: the reason shows beside the button, not only at the top of the page,
  // which is off screen by then (2026-12-23). A failed delete still reports at the top.
  const [refused, setRefused] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  /** On this device (hot seat and computer rivals) or online, each captain on their own account. */
  const [where, setWhere] = useState<'here' | 'online'>('here');
  const [turnHours, setTurnHours] = useState<number | null>(DEFAULT_TURN_HOURS);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const online = where === 'online';

  // Online, a match always has at least two accounts at the table.
  const seats = online ? Math.max(2, humans) : humans;
  const total = seats + ai;
  const tooMany = total > MAX_CAPTAINS;

  const setHumanCount = (n: number) => {
    setHumans(n);
    setHumanNames(prev => {
      const next = prev.slice(0, n);
      while (next.length < n) next.push(`Captain ${next.length + 1}`);
      return next;
    });
  };

  const begin = async () => {
    if (tooMany || busy) return;
    setBusy(true);
    setRefused(false);
    try {
      if (online) {
        setOnlineError(null);
        // The server chooses the seed, so nobody at the table picks the wind (api/game/match.ts).
        const r = await onlineApi.create({ players: seats, aiCount: ai, name, rules: mode, difficulty: level, hazards }, turnHours);
        if (!r.ok) { setOnlineError(r.message); return; }
        navigate(`/match/${r.data.matchId}`);
        return;
      }
      const id = await createGame(name, {
        humanNames: humanNames.slice(0, humans),
        aiCount: ai,
        rules: mode,
        difficulty: level,
        seed: seed.trim() || undefined,
        hazards,
      });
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

  /**
   * Every game on the portal requires a real account. **There is no guest path, and none is to be
   * added back** — one existed and was deliberately removed. See CLAUDE.md at the repo root.
   *
   * This check is presentational: it reads `tm_user` from localStorage and decides what to render, so
   * it is trivially satisfied client-side and protects nothing on its own. It still has to stay — it
   * is what stops the app inviting somebody to start a game they cannot save.
   *
   * The real boundary is server-side, in `api/_lib/auth.ts`: `getUser(req)` requires a Bearer JWT
   * verified against JWT_SECRET, and every game endpoint 401s without one. Do not relax either half
   * to make local work easier — to check the UI, set `tm_user` in the browser console instead.
   */
  if (!user) {
    return (
      <div style={page}>
        <PortalNav />
        <main style={{ ...content, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
          <Panel style={{ width: 380, textAlign: 'center' }}>
            <h2 style={{ ...cardTitle, fontSize: '1.4rem', margin: '0 0 0.6rem' }}>The Tea Race</h2>
            <p style={{ ...bodySmall, color: UI.textSoft, margin: '0 0 1.6rem', lineHeight: 1.5 }}>
              Sign in to keep your campaigns on your account.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <Button tone="primary" onClick={() => { window.location.href = '/thrash-margin/login?next=/tea-race/'; }}>
                Sign in / Register →
              </Button>
            </div>
          </Panel>
        </main>
        <PortalNav variant="footer" />
      </div>
    );
  }

  // Game access, set per account on the Admin page. Presentational, like the check above: the server
  // refuses every request to a game the account does not have (api/play/[kind].ts).
  if (!hasGameAccess(user, 'tea_race')) {
    return <NoGameAccess title="The Tea Race" header={<PortalNav variant="header" />} footer={<PortalNav variant="footer" />} />;
  }

  return (
    <div style={page}>
      <PortalNav />
      <main style={content}>
        <header style={{ marginBottom: '2rem' }}>
          <div style={heroFrame}>
            <Hero />
          </div>
          <p style={{ ...eyebrow, marginTop: '1.2rem' }}>After Ocean Trader, Clipper Games, 1988</p>
          <h1 style={title}>The Tea Race</h1>
          {/* Kept honest: a commission names the buyer and the price, never a source port — that
              stopped being true when cards lost their source, and this paragraph still claimed it. */}
          <p style={{ ...bodySmall, maxWidth: '58ch', margin: 0 }}>
            {FACE_UP_CONTRACTS} commissions are posted on the exchange at all times, each naming a
            cargo, the port that wants it and the price it is reckoned at. Load it wherever you can
            get it. Only the first two ships home are paid: {PAYOUT_MULTIPLIERS[1]}× the commission
            price a lot, then {PAYOUT_MULTIPLIERS[2]}×, then nothing. Carry {SHARE_MAJORITY} of the{' '}
            {TOTAL_SHARES} company shares, {money(VICTORY_CASH)} and a ship still afloat, and the
            company is yours.
          </p>
          <ButtonLink to="/how-to-play" tone="quiet" style={{ marginTop: '1rem' }}>
            How to play →
          </ButtonLink>
        </header>

        {error && !refused && (
          <div style={errorBanner} role="alert">
            {error}
          </div>
        )}

        <Panel large title="A new voyage" style={{ marginBottom: '1.5rem' }}>
          <div style={field}>
            <Label>Which game</Label>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              <Button
                tone={mode === 'classic' ? 'primary' : 'quiet'}
                title="The 1988 board game: five commissions, first two ships home paid, a share majority to win."
                onClick={() => setMode('classic')}
              >
                The tea race
              </Button>
              <Button
                tone={mode === 'voyage' ? 'primary' : 'quiet'}
                title="Free play: no commissions, no declaration. Buy where a good is grown, sell where it is wanted, and be worth the most when the season closes."
                onClick={() => setMode('voyage')}
              >
                Free play
              </Button>
            </div>
            <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
              {mode === 'classic'
                ? `The published game. ${FACE_UP_CONTRACTS} commissions, only the first two ships home paid, and ${SHARE_MAJORITY} of the ${TOTAL_SHARES} shares to take the company.`
                : `No commissions and nothing to declare. Every port has its own price for every good, producing ports are cheap and consuming ports are dear, and the market moves as cargo actually changes hands, your own trade included. ${VOYAGE_ROUNDS} rounds, and the largest fortune at the close takes the honours.`}
            </p>
          </div>

          <Field
            wrapStyle={field}
            label={<span style={labelStyle}>Name this voyage</span>}
            className="tr-input"
            value={name}
            placeholder="The 1866 season"
            onChange={e => setName(e.target.value)}
          />

          <div style={field}>
            <Label>Where</Label>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              <Button id="tr-where-here" tone={online ? 'quiet' : 'primary'} onClick={() => setWhere('here')}>
                On this device
              </Button>
              <Button id="tr-where-online" tone={online ? 'primary' : 'quiet'} onClick={() => setWhere('online')}>
                Online
              </Button>
            </div>
            {online && (<>
              <p data-testid="tr-online-note" style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
                Each captain plays from their own account and screen. You get an invite code to send the
                others; the voyage begins when every seat is taken and you start it. Turns are taken in
                order, and the game waits for whoever has the turn.
              </p>
              <TurnLimitField id="tr-turn-limit" value={turnHours} onChange={setTurnHours} />
            </>)}
          </div>

          <div style={{ display: 'flex', gap: '1.2rem', flexWrap: 'wrap' }}>
            <div style={field}>
              <Label>{online ? 'Captains online' : 'Human captains'}</Label>
              <Counter
                label={online ? 'captains online' : 'human captains'}
                value={seats}
                min={online ? 2 : 1}
                max={MAX_CAPTAINS}
                onChange={setHumanCount}
              />
            </div>
            <div style={field}>
              <Label>Computer rivals</Label>
              <Counter label="computer rivals" value={ai} min={0} max={MAX_CAPTAINS - 1} onChange={setAi} />
            </div>
          </div>

          {!online && humans > 1 && (
            <div style={field}>
              <Label>Who is playing</Label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {humanNames.slice(0, humans).map((n, i) => (
                  <input
                    key={i}
                    className="kit-input tr-input"
                    aria-label={`Captain ${i + 1}'s name`}
                    style={{ width: 150 }}
                    value={n}
                    onChange={e =>
                      setHumanNames(prev => prev.map((x, j) => (j === i ? e.target.value : x)))
                    }
                  />
                ))}
              </div>
              <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
                One device, passed round. Everything on the board is public, so the handover is just
                a pause: nobody has to look away.
              </p>
            </div>
          )}

          {!online && (
          <Field
            wrapStyle={field}
            label={<span style={labelStyle}>Seed (optional)</span>}
            className="tr-input"
            style={{ width: 240 }}
            value={seed}
            placeholder="leave blank for a fresh one"
            onChange={e => setSeed(e.target.value)}
            hint="The same seed always deals the same cards and rolls the same wind: useful for playing the identical season twice."
          />
          )}

          <div style={{ ...field, alignItems: 'stretch' }}>
            <span id="tr-preset-label" style={labelStyle}>How to play</span>
            <PresetCards chosen={chosen} onChoose={key => setHazards(normalise(PRESETS[key].hazards))} />
            <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
              {chosen
                ? PRESETS[chosen].blurb
                : 'A mixture of your own: set the switches below however you like.'}
            </p>
          </div>

          <div style={field}>
            <button
              type="button"
              className="tr-disclosure"
              onClick={() => setTinkering(t => !t)}
              style={{ ...sectionHead, borderBottom: 'none', paddingLeft: 0 }}
              aria-expanded={tinkering}
            >
              <span style={{ color: UI.textFaint, width: '0.8rem', display: 'inline-block' }}>
                {tinkering ? '\u2013' : '+'}
              </span>
              <span style={{ color: UI.text }}>Rivals and individual rules</span>
              <span style={{ color: UI.textFaint, marginLeft: 'auto' }}>
                {DIFFICULTIES[level].label}, {SWITCHES.filter(sw => hazards[sw.key]).length} of{' '}
                {SWITCHES.length} rules
              </span>
            </button>
            {tinkering && (
            <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginBottom: '0.5rem' }}>
              <Label>How well the rivals play</Label>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {(Object.keys(DIFFICULTIES) as Difficulty[]).map(id => (
                  <Button
                    key={id}
                    tone={level === id ? 'primary' : 'quiet'}
                    title={DIFFICULTIES[id].blurb}
                    onClick={() => setLevel(id)}
                  >
                    {DIFFICULTIES[id].label}
                  </Button>
                ))}
              </div>
              <p style={{ ...bodySmall, fontSize: '0.74rem', margin: 0, color: UI.textFaint }}>
                {DIFFICULTIES[level].blurb} Every handicap is knowledge or discipline: the computer
                captains never roll better than you do. Fewer rivals is the other dial: against three,
                one of them takes the company three times in four even when everybody plays equally.
              </p>
            </div>

            {SWITCH_GROUPS.map(group => {
              const inGroup = SWITCHES.filter(sw => sw.group === group);
              const on = inGroup.filter(sw => hazards[sw.key]).length;
              const isOpen = openGroup === group;
              return (
                <div key={group} style={{ width: '100%' }}>
                  <button
                    type="button"
                    className="tr-disclosure"
                    onClick={() => setOpenGroup(isOpen ? null : group)}
                    style={sectionHead}
                    aria-expanded={isOpen}
                  >
                    <span style={{ color: UI.textFaint, width: '0.8rem', display: 'inline-block' }}>
                      {isOpen ? '\u2013' : '+'}
                    </span>
                    <span style={{ color: UI.text }}>{group}</span>
                    {/* The count is what makes a closed section still worth reading. */}
                    <span style={{ color: on > 0 ? UI.brass : UI.textFaint, marginLeft: 'auto' }}>
                      {on} of {inGroup.length}
                    </span>
                  </button>
                  {isOpen && (
                    <div style={sectionBody}>
                      {inGroup.map(sw => (
                        <label key={sw.key} style={checkRow}>
                          <input
                            type="checkbox"
                            checked={hazards[sw.key]}
                            onChange={e =>
                              setHazards((h: FullHazards) => ({ ...h, [sw.key]: e.target.checked }))
                            }
                            style={{ accentColor: UI.brass }}
                          />
                          <span>
                            <strong style={{ color: UI.text }}>{sw.name}</strong>: {sw.blurb}
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
              Three cargo slots a ship, the scaling share price and the twelve-turn countdown are the
              published rules and are always on.
            </p>
            </>
            )}
          </div>

          {tooMany && (
            <p style={{ ...bodySmall, color: UI.bad, margin: 0 }}>
              {total} captains, but the table seats {MAX_CAPTAINS}.
            </p>
          )}

          {error && refused && (
            <div style={{ ...errorBanner, margin: 0 }} role="alert" data-testid="refused">
              {error}
            </div>
          )}
          {onlineError && (
            <div role="alert" style={{ ...bodySmall, border: `1px solid ${UI.bad}`, color: UI.text, padding: '0.5rem 0.7rem' }}>
              {onlineError}
            </div>
          )}

          <div>
            <Button id="tr-begin" tone="primary" disabled={tooMany || busy} onClick={begin}>
              {busy
                ? <BusyLabel>{online ? 'Opening the match…' : 'Casting off…'}</BusyLabel>
                : online
                  ? `Create an online match for ${total} captains →`
                  : `Begin with ${total} captains →`}
            </Button>
          </div>
        </Panel>

        <OnlineMatches me={user.username} />

        <Panel large title="Your voyages" aside={saves.length > 0 ? <Label>{saves.length}</Label> : undefined}>
          {!savesLoaded ? (
            <LoadingRows rows={2} label="Loading your voyages" />
          ) : saves.length === 0 ? (
            <p style={{ ...bodySmall, margin: 0, color: UI.textFaint }}>
              No voyages yet. Begin one above and it will be kept here, on your account.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              {/* Split, because a finished game and one waiting for your next turn are different
                  things and the list is read to find the second. Niccolo and Thrash Margin have both
                  done this for a while; these two games were the ones still lumping them together. */}
              {([
                ['In progress', saves.filter(v => v.status === 'active')],
                ['Finished', saves.filter(v => v.status !== 'active')],
              ] as const).map(([heading, group]) =>
                group.length === 0 ? null : (
                  <div key={heading} style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                    <Label>
                      {heading} · {group.length}
                    </Label>
                    {group.map(save => {
                      const confirming = confirmDelete === save.id;
                      return (
                        <div key={save.id} style={saveRow}>
                          {/* The whole row opens it. Hunting a button in a list you are scanning is
                              friction for no reason, and it lets the row be one line instead of two. */}
                          <button
                            type="button"
                            className="tr-row-btn"
                            style={saveOpen}
                            onClick={() => open(save.id)}
                            title={`Open ${save.name}`}
                          >
                            <span style={saveName}>{save.name}</span>
                            <span style={saveMeta}>
                              {save.rules === 'voyage' ? 'Free play' : 'The tea race'} · round{' '}
                              {save.turn} · {relTime(save.savedAt)}
                              {save.status !== 'active' && (
                                <span style={{ color: UI.brass }}> · finished</span>
                              )}
                            </span>
                          </button>
                          {confirming ? (
                            <span style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                              <span style={{ ...dataText, fontSize: '0.62rem', color: UI.bad }}>
                                Delete?
                              </span>
                              <Button
                                tone="danger"
                                onClick={() => {
                                  setRefused(false);
                                  deleteGame(save.id);
                                  setConfirmDelete(null);
                                }}
                              >
                                Yes
                              </Button>
                              <Button tone="quiet" onClick={() => setConfirmDelete(null)}>
                                No
                              </Button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="tr-icon-btn"
                              style={saveDelete}
                              title={`Delete ${save.name}`}
                              aria-label={`Delete ${save.name}`}
                              onClick={() => setConfirmDelete(save.id)}
                            >
                              <MarkClose size={14} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ),
              )}
            </div>
          )}
        </Panel>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}

/**
 * The preset picture cards (element design 5.22): each named game as a small illustrated card with
 * its promise and the rules it turns on, laid out as a radio group. Arrow keys move and choose, the
 * chosen card is the one Tab lands on, and clicking calls the same handler the old buttons did.
 * Generic over PRESETS and SWITCHES, so a new preset or a new switch needs no change here (an
 * unknown preset gets a neutral vignette and the first sentence of its blurb as its promise).
 */
const PRESET_PROMISE: Record<string, string> = {
  board: 'The 1988 game exactly: dice, five cards, ten shares.',
  merchant: 'Money, not weather: wages, loans, an exchange and a career.',
  highSeas: 'Weather, not money: wind, storms, pirates and privateers.',
  full: 'Everything, opened up level by level as you grow.',
};

const CHIP_LIMIT = 5;

/** Which of a preset's rules its chips lead with: the ones that make it that game. Others follow. */
const CHIP_LEAD: Record<string, string[]> = {
  merchant: ['wages', 'loans', 'stocks', 'career', 'shipClasses'],
  highSeas: ['weather', 'piracy', 'encounters', 'privateers', 'ramp'],
  full: ['career', 'ramp', 'teaRace', 'stocks', 'privateers'],
};

function PresetCards({ chosen, onChoose }: { chosen: PresetName | null; onChoose: (key: PresetName) => void }) {
  const keys = Object.keys(PRESETS) as PresetName[];
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const focusIndex = chosen ? keys.indexOf(chosen) : 0;

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % keys.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + keys.length) % keys.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = keys.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChoose(keys[next]);
    refs.current[next]?.focus();
  };

  return (
    <div role="radiogroup" aria-labelledby="tr-preset-label" style={presetGrid}>
      {keys.map((key, i) => {
        const preset = PRESETS[key];
        const selected = chosen === key;
        const lead = CHIP_LEAD[key] ?? [];
        const rank = (k: string) => (lead.includes(k) ? lead.indexOf(k) : lead.length);
        const on = SWITCHES.filter(sw => (preset.hazards as Hazards)[sw.key]).sort((a, b) => rank(a.key) - rank(b.key));
        const promise = PRESET_PROMISE[key] ?? preset.blurb.split('. ')[0].replace(/\.?$/, '.');
        return (
          <button
            key={key}
            ref={el => { refs.current[i] = el; }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-labelledby={`tr-preset-${key}-title`}
            aria-describedby={`tr-preset-${key}-promise`}
            tabIndex={i === focusIndex ? 0 : -1}
            className="tr-pick"
            title={preset.blurb}
            onClick={() => onChoose(key)}
            onKeyDown={e => onKey(e, i)}
            style={selected ? presetCardChosen : presetCard}
          >
            <PresetVignette kind={key} />
            <span style={presetBody}>
              <span style={presetTitleRow}>
                <span id={`tr-preset-${key}-title`} style={presetTitle}>{preset.label}</span>
                <span aria-hidden="true" style={selected ? presetTickOn : presetTickOff}>
                  {selected && <MarkCheck size={12} />}
                </span>
              </span>
              <span id={`tr-preset-${key}-promise`} style={presetPromise}>{promise}</span>
              <span style={chipRow} aria-label={on.length === 0 ? 'No optional rules' : `${on.length} optional rules`}>
                {on.length === 0 ? (
                  <span style={chip}>Published rules only</span>
                ) : (
                  <>
                    {on.slice(0, CHIP_LIMIT).map(sw => (
                      <span key={sw.key} style={chip}>{sw.name}</span>
                    ))}
                    {on.length > CHIP_LIMIT && <span style={chipMore}>+{on.length - CHIP_LIMIT} more</span>}
                  </>
                )}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * A small original scene per preset: sky and sea in the chart's tokens, a ship's portrait plate, and
 * the emblems of what the preset is about. Decorative: the card's title and promise carry the meaning.
 */
function PresetVignette({ kind }: { kind: string }) {
  const storm = kind === 'highSeas';
  const dawn = kind === 'full';
  const board = kind === 'board';
  const gid = `tr-pv-${kind}`;
  let emblems: ReactNode;
  let shipClass = 'clipper';
  if (board) {
    emblems = (
      <>
        <Die value={5} size={22} />
        <Die value={3} size={22} />
      </>
    );
  } else if (kind === 'merchant') {
    shipClass = 'barque';
    emblems = (
      <>
        <GoodIcon good="silk" size={22} />
        <GoodIcon good="coffee" size={22} />
        <WaxSeal size={24} letter="£" />
      </>
    );
  } else if (storm) {
    shipClass = 'indiaman';
    emblems = (
      <>
        <CompassWind direction="SW" size={26} />
      </>
    );
  } else if (dawn) {
    emblems = (
      <>
        <TeaChest size={20} />
        <CompassWind direction="NE" size={24} />
        <WaxSeal size={24} />
      </>
    );
  } else {
    emblems = <GoodIcon good="tea" size={22} />;
  }
  return (
    <span aria-hidden="true" style={vignetteFrame}>
      <svg width="100%" height="100%" viewBox="0 0 240 84" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0, display: 'block' }}>
        <defs>
          <linearGradient id={`${gid}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={storm ? HUD.seaAbyss : dawn ? HUD.brassBright : HUD.skyHigh} />
            <stop offset="1" stopColor={storm ? HUD.seaDeep : HUD.sky} />
          </linearGradient>
          <linearGradient id={`${gid}-sea`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={storm ? HUD.seaMid : HUD.seaShallow} />
            <stop offset="1" stopColor={HUD.seaDeep} />
          </linearGradient>
        </defs>
        <rect width="240" height="84" fill={`url(#${gid}-sky)`} />
        {dawn && <circle cx="58" cy="52" r="20" fill={HUD.sail} opacity="0.75" />}
        {storm && (
          <>
            <path d="M0 22 Q30 6 62 16 Q86 2 118 14 Q150 4 176 18 L176 30 L0 30 Z" fill={HUD.seaAbyss} opacity="0.85" />
            <path d="M96 26 L88 42 L96 42 L90 56" fill="none" stroke={HUD.brassBright} strokeWidth="2" strokeLinejoin="round" />
            {[20, 40, 60, 130, 150].map(x => (
              <line key={x} x1={x} y1={30} x2={x - 6} y2={48} stroke={HUD.sail} strokeWidth="0.8" opacity="0.45" />
            ))}
          </>
        )}
        {!storm && !board && (
          <path d="M14 26 q6 -4 12 0 q6 -4 12 0 M150 18 q5 -3 10 0 q5 -3 10 0" fill="none" stroke={HUD.woodEdge} strokeWidth="1" opacity="0.4" />
        )}
        {kind === 'merchant' && (
          <g>
            <rect x="0" y="40" width="70" height="18" fill={HUD.wood} />
            <rect x="8" y="26" width="22" height="16" fill={HUD.sand} stroke={HUD.woodEdge} strokeWidth="0.8" />
            <path d="M6 27 L19 19 L32 27 Z" fill={HUD.seal} stroke={HUD.woodEdge} strokeWidth="0.8" />
            <rect x="36" y="30" width="18" height="12" fill={HUD.sand} stroke={HUD.woodEdge} strokeWidth="0.8" />
            <line x1="62" y1="40" x2="62" y2="14" stroke={HUD.woodEdge} strokeWidth="1.6" />
            <line x1="62" y1="16" x2="80" y2="22" stroke={HUD.woodEdge} strokeWidth="1.2" />
          </g>
        )}
        <rect y="56" width="240" height="28" fill={`url(#${gid}-sea)`} />
        <path
          d="M0 62 q10 -3 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 M10 72 q10 -3 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0 t20 0"
          fill="none"
          stroke={HUD.seaFoam}
          strokeWidth="1"
          opacity={storm ? 0.7 : 0.45}
        />
        {board && (
          <g opacity="0.55" stroke={HUD.woodEdge} strokeWidth="0.6" fill="none">
            {[30, 60, 90, 120, 150].map(x => <line key={x} x1={x} y1={4} x2={x} y2={54} strokeDasharray="2 3" />)}
            {[18, 36].map(y => <line key={y} x1={0} y1={y} x2={176} y2={y} strokeDasharray="2 3" />)}
          </g>
        )}
      </svg>
      <span style={vignetteEmblems}>{emblems}</span>
      <span style={vignetteShip}>
        <ShipPortrait shipClass={shipClass} colour={storm ? 'var(--tr-cap-ink-3)' : 'var(--tr-brass)'} size={72} />
      </span>
    </span>
  );
}

const presetGrid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 250px), 1fr))',
  gap: '0.7rem',
  width: '100%',
};

/*
 * The card wears `.tr-pick` for its hover lift and focus ring; inline styles set the layout. The
 * resting card leaves border colour and shadow to the class (so the hover glow shows), and the
 * chosen card sets both as longhands, never the `border` shorthand.
 */
const presetCard: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: 0,
  padding: 0,
  minHeight: 44,
  borderRadius: 12,
  overflow: 'hidden',
  backgroundColor: HUD.cardRaised,
  textAlign: 'left',
  fontWeight: 400,
};

const presetCardChosen: React.CSSProperties = {
  ...presetCard,
  borderColor: tileChosen.borderColor,
  boxShadow: `0 0 0 2px ${HUD.hudAccent}, 0 8px 18px -8px ${HUD.shadowAmbient}`,
};

const vignetteFrame: React.CSSProperties = {
  position: 'relative',
  display: 'block',
  height: 84,
  overflow: 'hidden',
  borderBottom: `1px solid ${HUD.hairlineSoft}`,
};

const vignetteEmblems: React.CSSProperties = {
  position: 'absolute',
  left: 10,
  bottom: 8,
  display: 'flex',
  gap: 6,
  alignItems: 'center',
  filter: `drop-shadow(0 1px 1px ${HUD.shadowContact})`,
};

const vignetteShip: React.CSSProperties = {
  position: 'absolute',
  right: 8,
  top: 6,
  borderRadius: 10,
  overflow: 'hidden',
  lineHeight: 0,
  boxShadow: `0 0 0 1px ${HUD.hairline}, 0 4px 10px -4px ${HUD.shadowAmbient}`,
};

const presetBody: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.35rem',
  padding: '0.65rem 0.75rem 0.75rem',
};

const presetTitleRow: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.5rem' };

const presetTitle: React.CSSProperties = { ...cardTitle, fontSize: '1.02rem', flex: 1 };

const presetTickOff: React.CSSProperties = {
  width: 18,
  height: 18,
  borderRadius: 9,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  flex: '0 0 auto',
  boxSizing: 'border-box',
  borderWidth: 1.5,
  borderStyle: 'solid',
  borderColor: HUD.hairline,
  background: 'transparent',
  color: HUD.cardRaised,
};

const presetTickOn: React.CSSProperties = {
  ...presetTickOff,
  borderColor: HUD.hudAccent,
  background: HUD.hudAccent,
};

const presetPromise: React.CSSProperties = { ...bodySmall, fontSize: '0.8rem', color: UI.textSoft, lineHeight: 1.35 };

const chipRow: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '0.25rem', marginTop: '0.1rem' };

const chip: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.66rem',
  fontWeight: 600,
  lineHeight: 1.2,
  color: UI.text,
  background: HUD.card,
  border: `1px solid ${HUD.hairlineSoft}`,
  borderRadius: 999,
  padding: '0.14rem 0.45rem',
  whiteSpace: 'nowrap',
};

const chipMore: React.CSSProperties = { ...chip, color: UI.brass, background: 'transparent' };

/**
 * "3h ago" beats a timestamp for the one question this list is read to answer: which game was I in
 * the middle of? The saves already carried `savedAt` and nothing was showing it.
 */
function relTime(ts: number): string {
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'yesterday' : `${days}d ago`;
}

function Counter({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <Button tone="quiet" ariaLabel={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)} style={counterBtn}>
        −
      </Button>
      <span aria-live="polite" style={{ ...dataText, fontSize: '1rem', minWidth: '1.2rem', textAlign: 'center' }}>
        {value}
      </span>
      <Button tone="quiet" ariaLabel={`More ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)} style={counterBtn}>
        +
      </Button>
    </div>
  );
}

const counterBtn: React.CSSProperties = { minWidth: 40, minHeight: 40, fontFamily: FONT.ui, fontSize: '1rem' };

const page: React.CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  flexDirection: 'column',
  background: UI.ground,
  color: UI.text,
  fontFamily: FONT.ui,
};

const content: React.CSSProperties = {
  maxWidth: 720,
  margin: '0 auto',
  padding: '2.5rem 1.25rem 3rem',
  flex: 1,
  width: '100%',
  boxSizing: 'border-box',
};

/** The hero painting, set in a rounded brass-edged frame like a plate in a ship's log. */
const heroFrame: React.CSSProperties = {
  borderRadius: 14,
  overflow: 'hidden',
  border: `1px solid ${HUD.hairline}`,
  boxShadow: `inset 0 1px 0 var(--tr-specular-soft), 0 1px 2px ${HUD.shadowContact}, 0 18px 40px -16px ${HUD.shadowAmbient}`,
};

const eyebrow: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.64rem',
  fontWeight: 600,
  letterSpacing: '0.14em',
  textTransform: 'uppercase',
  color: UI.brass,
  margin: '0 0 0.5rem',
};

const title: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '2.7rem',
  fontWeight: 600,
  letterSpacing: '0.005em',
  lineHeight: 1.05,
  margin: '0 0 0.7rem',
  color: UI.text,
};

const field: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.3rem',
  alignItems: 'flex-start',
};

const saveRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.4rem',
  ...tile,
  // Tighter than it was: one line rather than a two-line block with two full-size buttons.
  padding: '0.15rem 0.3rem 0.15rem 0.5rem',
};

/** The row itself is the open button, so it fills the space and needs no separate control. */
const saveOpen: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: '0.5rem',
  flexWrap: 'wrap',
  flex: 1,
  minWidth: 0,
  background: 'transparent',
  border: 'none',
  padding: '0.55rem 0.4rem',
  margin: '0 0 0 -0.4rem',
  minHeight: 40,
  borderRadius: 8,
  cursor: 'pointer',
  textAlign: 'left',
};

const saveName: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '0.98rem',
  fontWeight: 600,
  color: UI.text,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  maxWidth: '14rem',
};

const saveMeta: React.CSSProperties = {
  fontFamily: FONT.ui,
  fontSize: '0.74rem',
  color: UI.textFaint,
  fontVariantNumeric: 'tabular-nums lining-nums',
};

const saveDelete: React.CSSProperties = {
  background: 'transparent',
  border: 'none',
  color: UI.textFaint,
  fontSize: '0.8rem',
  lineHeight: 1,
  width: 40,
  height: 40,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 8,
  cursor: 'pointer',
  flex: '0 0 auto',
};

const checkRow: React.CSSProperties = {
  display: 'flex',
  gap: '0.45rem',
  alignItems: 'flex-start',
  fontFamily: FONT.ui,
  fontSize: '0.82rem',
  lineHeight: 1.4,
  color: UI.textSoft,
  cursor: 'pointer',
  maxWidth: '52ch',
};

const errorBanner: React.CSSProperties = {
  border: `1px solid ${UI.bad}`,
  background: UI.tintBad,
  color: UI.bad,
  padding: '0.6rem 0.8rem',
  marginBottom: '1.2rem',
  fontSize: '0.85rem',
  borderRadius: 10,
};

const sectionHead: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.4rem',
  width: '100%',
  background: 'transparent',
  border: 'none',
  borderBottom: `1px solid ${UI.rule}`,
  minHeight: 40,
  padding: '0.35rem 0.1rem',
  fontFamily: FONT.ui,
  fontSize: '0.66rem',
  fontWeight: 600,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  cursor: 'pointer',
  textAlign: 'left',
};

const sectionBody: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: '0.45rem',
  padding: '0.5rem 0 0.6rem 1.2rem',
};
