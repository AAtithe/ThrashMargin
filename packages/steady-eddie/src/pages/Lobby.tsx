import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useGameHybrid } from '../hooks/useGameHybrid';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import {
  DEFAULT_DIFFICULTY,
  DIFFICULTIES,
  FACE_UP_CONTRACTS,
  MAX_HAULIERS,
  PAYOUT_MULTIPLIERS,
  PRESETS,
  SHARE_MAJORITY,
  TOTAL_SHARES,
  VICTORY_CASH,
  type Difficulty,
  type PresetName,
} from '../sim/rules';
import type { Hazards } from '../sim/types';
import { FONT, UI, money } from '../theme';
import PortalNav from '../components/PortalNav';
import { Button, Label, Panel, bodySmall, buttonClass, dataText } from '../components/ui';
import { BusyLabel, LoadingRows } from '../lib/Loading';
import { DEFAULT_TURN_HOURS, matchApi } from '../lib/matchClient';
import { TurnLimitField } from '../lib/MatchBar';
import OnlineMatches from '../components/OnlineMatches';

const onlineApi = matchApi('steady-eddie');

/**
 * Every optional rule, in the order they are offered. One row here is the whole of a switch: the
 * checkbox list and the preset comparison are both generated from it.
 */
const SWITCHES: { key: keyof Hazards & string; name: string; blurb: string }[] = [
  {
    key: 'weather',
    name: 'Road and weather',
    blurb:
      'A seasonal forecast, so fog- and flood-prone legs get worse through the year, and delays that cost time.',
  },
  {
    key: 'theft',
    name: 'Theft',
    blurb:
      'Hold-ups and the occasional seizure on theft-prone roads. Tracker and insurance become worth buying.',
  },
  {
    key: 'events',
    name: 'World events',
    blurb:
      'Driver strikes, low-emission bans, gluts, shortages and DVSA bounties. What is worth carrying changes under you.',
  },
  {
    key: 'hostileBids',
    name: 'Hostile bids',
    blurb:
      'Buy a share off anyone, even the leader, whatever your own holding. Cheapest when you hold least, and every bid made by anyone doubles the price for everyone after. Falling behind stops being fatal.',
  },
  {
    key: 'depotSales',
    name: 'Depot sales',
    blurb:
      'Offload cargo you cannot place at a loss instead of dumping it for nothing. A depot that deals in the good pays far better than one that does not.',
  },
  {
    key: 'wages',
    name: 'Driver wages',
    blurb:
      'Every vehicle costs money every round, and a laden one costs more. Cash stops being a score and becomes a constraint. Games run about half as long again.',
  },
  {
    key: 'loans',
    name: 'Loans',
    blurb:
      'Borrow against your vehicles and shares at interest. A way through a bad season, and a way to gamble on one good run. What you owe counts against you if a claim is settled on assets.',
  },
  {
    key: 'deadlines',
    name: 'Commissions expire',
    blurb:
      'Cards come off the board if nobody fills them, and cargo loses value the longer it sits in the load bed. The race gets a clock.',
  },
  {
    key: 'vehicleClasses',
    name: 'Vehicle classes',
    blurb:
      'A quick 7.5-tonner, a pacy 18-tonne rigid or a roomy 44-tonne artic, instead of one vehicle repeated. What your fleet is made of becomes a position.',
  },
  {
    key: 'stocks',
    name: 'The haulage exchange',
    blurb:
      'Three rival haulage firms whose share prices rise and fall with the cargo actually landed in their region. Not another way to win: somewhere for money to go, and a market to read.',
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
  const [level, setLevel] = useState<Difficulty>(DEFAULT_DIFFICULTY);
  const [busy, setBusy] = useState(false);
  // The last start was refused: the reason shows beside the button, not only at the top of the page,
  // which is off screen by then (2026-12-23). A failed delete still reports at the top.
  const [refused, setRefused] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  /** On this device (hot seat and computer rivals) or online, each haulier on their own account. */
  const [where, setWhere] = useState<'here' | 'online'>('here');
  const [turnHours, setTurnHours] = useState<number | null>(DEFAULT_TURN_HOURS);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const online = where === 'online';

  // Online, a match always has at least two accounts at the table.
  const seats = online ? Math.max(2, humans) : humans;
  const total = seats + ai;
  const tooMany = total > MAX_HAULIERS;

  const setHumanCount = (n: number) => {
    setHumans(n);
    setHumanNames(prev => {
      const next = prev.slice(0, n);
      while (next.length < n) next.push(`Haulier ${next.length + 1}`);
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
        // The server chooses the seed, so nobody at the table picks the dice (api/game/match.ts).
        const r = await onlineApi.create({ players: seats, aiCount: ai, name, difficulty: level, hazards }, turnHours);
        if (!r.ok) { setOnlineError(r.message); return; }
        navigate(`/match/${r.data.matchId}`);
        return;
      }
      const id = await createGame(name, {
        humanNames: humanNames.slice(0, humans),
        aiCount: ai,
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
            <h2 style={{ ...dataText, fontSize: '1.3rem', margin: '0 0 0.6rem' }}>Steady Eddie</h2>
            <p style={{ ...bodySmall, color: UI.textSoft, margin: '0 0 1.6rem', lineHeight: 1.5 }}>
              Sign in to keep your campaigns on your account.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <Button tone="primary" onClick={() => { window.location.href = '/thrash-margin/login?next=/steady-eddie/'; }}>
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
  if (!hasGameAccess(user, 'steady_eddie')) {
    return <NoGameAccess title="Steady Eddie" header={<PortalNav variant="header" />} footer={<PortalNav variant="footer" />} />;
  }

  return (
    <div style={page}>
      <PortalNav />
      <main style={content}>
        <header style={{ marginBottom: '2rem' }}>
          <p style={eyebrow}>A road fork of The Tea Race, after Ocean Trader, Clipper Games, 1988</p>
          <h1 style={title}>Steady Eddie</h1>
          <p style={{ ...bodySmall, maxWidth: '58ch', margin: 0 }}>
            {FACE_UP_CONTRACTS} commissions are posted on the exchange at all times, each naming a
            cargo, the depot that wants it and the price it is reckoned at. Load it wherever you can
            get it. Only the first two vehicles home are paid: {PAYOUT_MULTIPLIERS[1]}× the commission
            price a lot, then {PAYOUT_MULTIPLIERS[2]}×, then nothing. Carry {SHARE_MAJORITY} of the{' '}
            {TOTAL_SHARES} company shares, {money(VICTORY_CASH)} and a vehicle still on the road, and
            the company is yours.
          </p>
          {/* A link styled as a button, not a button inside a link: one control, one tab stop. */}
          <Link to="/how-to-play" className={buttonClass('quiet')} style={{ marginTop: '0.9rem' }}>
            How to play →
          </Link>
        </header>

        {error && !refused && (
          <div style={errorBanner} role="alert">
            {error}
          </div>
        )}

        <Panel title="A new run" style={{ marginBottom: '1.5rem' }}>
          <div style={field}>
            <Label>Name this run</Label>
            <input
              className="kit-input"
              aria-label="Name this run"
              style={input}
              value={name}
              placeholder="The Warrington run"
              onChange={e => setName(e.target.value)}
            />
          </div>

          <div style={field}>
            <Label>Where</Label>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              <Button id="se-where-here" tone={online ? 'quiet' : 'primary'} onClick={() => setWhere('here')}>
                On this device
              </Button>
              <Button id="se-where-online" tone={online ? 'primary' : 'quiet'} onClick={() => setWhere('online')}>
                Online
              </Button>
            </div>
            {online && (<>
              <p data-testid="se-online-note" style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
                Each haulier plays from their own account and screen. You get an invite code to send the
                others; the run begins when every seat is taken and you start it. Turns are taken in
                order, and the game waits for whoever has the turn.
              </p>
              <TurnLimitField id="se-turn-limit" value={turnHours} onChange={setTurnHours} />
            </>)}
          </div>

          <div style={{ display: 'flex', gap: '1.2rem', flexWrap: 'wrap' }}>
            <div style={field}>
              <Label>{online ? 'Hauliers online' : 'Human hauliers'}</Label>
              <Counter
                label={online ? 'hauliers online' : 'human hauliers'}
                value={seats}
                min={online ? 2 : 1}
                max={MAX_HAULIERS}
                onChange={setHumanCount}
              />
            </div>
            <div style={field}>
              <Label>Computer rivals</Label>
              <Counter label="computer rivals" value={ai} min={0} max={MAX_HAULIERS - 1} onChange={setAi} />
            </div>
          </div>

          {!online && humans > 1 && (
            <div style={field}>
              <Label>Who is playing</Label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {humanNames.slice(0, humans).map((n, i) => (
                  <input
                    key={i}
                    className="kit-input"
                    aria-label={`Player ${i + 1}`}
                    style={{ ...input, width: 150 }}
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
          <div style={field}>
            <Label>Seed (optional)</Label>
            <input
              className="kit-input"
              aria-label="Seed (optional)"
              style={{ ...input, width: 220 }}
              value={seed}
              placeholder="leave blank for a fresh one"
              onChange={e => setSeed(e.target.value)}
            />
            <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
              The same seed always deals the same cards and rolls the same dice, useful for playing
              the identical season twice.
            </p>
          </div>
          )}

          <div style={field}>
            <Label>How to play</Label>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
              {(Object.keys(PRESETS) as PresetName[]).map(key => {
                const preset = PRESETS[key];
                return (
                  <Button
                    key={key}
                    tone={chosen === key ? 'primary' : 'default'}
                    title={preset.blurb}
                    onClick={() => setHazards(normalise(preset.hazards))}
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </div>
            <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
              {chosen
                ? PRESETS[chosen].blurb
                : 'A mixture of your own: set the switches below however you like.'}
            </p>
          </div>

          <div style={field}>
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
                hauliers never roll better than you do. Fewer rivals is the other dial: against three,
                one of them takes the company three times in four even when everybody plays equally.
              </p>
          </div>

          <div style={field}>
            <Label>Or pick your own rules</Label>
            {SWITCHES.map(sw => (
              <label key={sw.key} style={checkRow} className="se-check">
                <input
                  type="checkbox"
                  checked={hazards[sw.key]}
                  onChange={e =>
                    setHazards((h: FullHazards) => ({ ...h, [sw.key]: e.target.checked }))
                  }
                  style={{ accentColor: UI.brass }}
                />
                <span>
                  <strong style={{ color: UI.text }}>{sw.name}.</strong> {sw.blurb}
                </span>
              </label>
            ))}
            <p style={{ ...bodySmall, fontSize: '0.75rem', margin: 0, color: UI.textFaint }}>
              Two cargo slots a vehicle, the scaling share price and the twelve-turn countdown are the
              core rules and are always on.
            </p>
          </div>

          {tooMany && (
            <p style={{ ...bodySmall, color: UI.bad, margin: 0 }}>
              {total} hauliers, but the table seats {MAX_HAULIERS}.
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
            <Button id="se-begin" tone="primary" disabled={tooMany || busy} onClick={begin}>
              {busy
                ? <BusyLabel>{online ? 'Opening the match…' : 'Casting off…'}</BusyLabel>
                : online
                  ? `Create an online match for ${total} hauliers →`
                  : `Begin with ${total} hauliers →`}
            </Button>
          </div>
        </Panel>

        <OnlineMatches me={user.username} />

        <Panel title="Your runs" aside={saves.length > 0 ? <Label>{saves.length}</Label> : undefined}>
          {!savesLoaded ? (
            <LoadingRows rows={2} label="Loading your runs" />
          ) : saves.length === 0 ? (
            <p style={{ ...bodySmall, margin: 0, color: UI.textFaint }}>
              No runs yet. These are saved to your account.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
              {/* Split, because a finished run and one waiting for your next turn are different
                  things and this list is read to find the second. Matches the pattern Thrash Margin
                  and Niccolo already use; these two games were the ones still lumping them together. */}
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
                        <div key={save.id} style={saveRow} className="se-save">
                          {/* The whole row opens it — hunting a button in a list you are scanning is
                              friction, and it lets the row be one line instead of two. */}
                          <button
                            type="button"
                            style={saveOpen}
                            className="se-save-open"
                            onClick={() => open(save.id)}
                            title={`Open ${save.name}`}
                          >
                            <span style={saveName}>{save.name}</span>
                            <span style={saveMeta}>
                              round {save.turn} · {relTime(save.savedAt)}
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
                              style={saveDelete}
                              className="se-icon-btn"
                              title={`Delete ${save.name}`}
                              aria-label={`Delete ${save.name}`}
                              onClick={() => setConfirmDelete(save.id)}
                            >
                              ✕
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

        <Panel title="Free-haulage mode" style={{ marginTop: '1.5rem', borderStyle: 'dashed', background: 'transparent' }}>
          <p style={{ ...bodySmall, margin: 0 }}>
            A deeper ruleset (real days instead of dice, prices that move continuously, standing
            wages and weather and insurance running all the time rather than in this game's turn
            structure) is designed in <code>steady-eddie-design.md</code> but not built, the same
            way The Tea Race deferred its own "Voyage mode". The rules above are this fork's own
            core rules.
          </p>
          <div>
            <span style={notBuilt}>Planned, not built yet</span>
          </div>
        </Panel>
      </main>
      <PortalNav variant="footer" />
    </div>
  );
}

/**
 * "3h ago" beats a timestamp for the one question this list is read to answer: which run was I in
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
  /** What is being counted, for the buttons' names: "Fewer computer rivals". */
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <Button tone="quiet" aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </Button>
      <span style={{ ...dataText, fontSize: '1rem', minWidth: '1.2rem', textAlign: 'center' }}>
        {value}
      </span>
      <Button tone="quiet" aria-label={`More ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </Button>
    </div>
  );
}

const page: React.CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  flexDirection: 'column',
  background: UI.ground,
  color: UI.text,
  fontFamily: FONT.body,
};

const content: React.CSSProperties = {
  maxWidth: 720,
  margin: '0 auto',
  padding: '2.5rem 1.25rem 3rem',
  flex: 1,
  width: '100%',
  boxSizing: 'border-box',
};

const eyebrow: React.CSSProperties = {
  fontFamily: FONT.data,
  fontSize: '0.62rem',
  letterSpacing: '0.2em',
  textTransform: 'uppercase',
  color: UI.brass,
  margin: '0 0 0.5rem',
};

const title: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '2.6rem',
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

/** Kit fields (lib/kit.css) carry the type, edge and states; this only sizes them. */
const input: React.CSSProperties = {
  width: '100%',
  maxWidth: 320,
};

const saveRow: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.4rem',
  border: `1px solid ${UI.rule}`,
  borderRadius: 2,
  // Tighter than it was: one line rather than a two-line block with two full-size buttons.
  padding: '0.15rem 0.3rem 0.15rem 0.5rem',
};

/** The row itself is the open button, so it fills the space and needs no separate control. */
const saveOpen: React.CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  alignContent: 'center',
  gap: '0.5rem',
  flexWrap: 'wrap',
  flex: 1,
  minWidth: 0,
  background: 'transparent',
  border: 'none',
  padding: '0.32rem 0',
  cursor: 'pointer',
  textAlign: 'left',
};

const saveName: React.CSSProperties = {
  fontFamily: FONT.display,
  fontSize: '0.92rem',
  color: UI.text,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  maxWidth: '14rem',
};

const saveMeta: React.CSSProperties = {
  fontFamily: FONT.data,
  fontSize: '0.66rem',
  color: UI.textFaint,
  letterSpacing: '0.04em',
};

const saveDelete: React.CSSProperties = {
  background: 'transparent',
  color: UI.textFaint,
  fontSize: '0.8rem',
  lineHeight: 1,
  padding: '0.3rem 0.45rem',
  border: '1px solid transparent',
  borderRadius: 2,
  cursor: 'pointer',
  flex: '0 0 auto',
};

const notBuilt: React.CSSProperties = {
  display: 'inline-block',
  fontFamily: FONT.data,
  fontSize: '0.66rem',
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: UI.textSoft,
  border: `1px dashed ${UI.ruleStrong}`,
  borderRadius: 2,
  padding: '0.3rem 0.55rem',
};

const checkRow: React.CSSProperties = {
  display: 'flex',
  gap: '0.45rem',
  alignItems: 'flex-start',
  fontFamily: FONT.body,
  fontSize: '0.82rem',
  lineHeight: 1.4,
  color: UI.textSoft,
  cursor: 'pointer',
  maxWidth: '68ch',
  padding: '0.2rem 0',
};

const errorBanner: React.CSSProperties = {
  border: `1px solid ${UI.bad}`,
  background: UI.tintBad,
  color: UI.bad,
  padding: '0.6rem 0.8rem',
  marginBottom: '1.2rem',
  fontSize: '0.85rem',
  borderRadius: 2,
};
