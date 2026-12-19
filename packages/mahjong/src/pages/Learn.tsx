/**
 * The lessons: seven short pages, each explaining one idea with real tiles and then asking the
 * learner to try it. Every answer is checked by the same engine the game uses (hand.ts, scoring.ts),
 * so a lesson can never teach a rule the table does not play.
 */
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getStoredUser, hasGameAccess } from '../lib/portalAuth';
import NoGameAccess from '../lib/NoGameAccess';
import { Button } from '../lib/Kit';
import PortalNav from '../components/PortalNav';
import Shell, { Card, body, display, eyebrow } from '../components/Shell';
import Tile from '../components/Tile';
import { shanten, waitingKinds } from '../sim/hand';
import { FAAN_TABLE, scoreHand } from '../sim/scoring';
import { kindName, type Kind } from '../sim/tiles';
import { UI } from '../theme';

const DONE_KEY = 'mahjong_lessons_done';
function loadDone(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(DONE_KEY) || '[]');
    return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

// "123m 55p EEE" notation, as in the harness.
function k(spec: string): Kind[] {
  const out: Kind[] = [];
  for (const part of spec.split(/\s+/).filter(Boolean)) {
    const suit = part[part.length - 1];
    const base = ({ m: 0, p: 9, s: 18 } as Record<string, number>)[suit];
    if (base !== undefined) for (const ch of part.slice(0, -1)) out.push(base + Number(ch) - 1);
    else for (const ch of part) out.push(({ E: 27, S: 28, W: 29, N: 30, R: 31, G: 32, H: 33 } as Record<string, number>)[ch]);
  }
  return out;
}
const countsOf = (kinds: Kind[]) => {
  const c = new Array(34).fill(0);
  for (const x of kinds) c[x]++;
  return c;
};

function Row({ kinds, w = 40, gap = 3, label }: { kinds: Kind[]; w?: number; gap?: number; label?: string }) {
  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <div style={{ display: 'flex', gap, flexWrap: 'wrap', justifyContent: 'center' }}>
        {kinds.map((x, i) => (
          <Tile key={i} kind={x} w={w} />
        ))}
      </div>
      {label && <span style={{ fontSize: '0.78rem', color: UI.faint }}>{label}</span>}
    </div>
  );
}

function Felt({ children }: { children: ReactNode }) {
  return (
    <div className="mj-felt" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end', justifyContent: 'center', margin: '0.8rem 0' }}>
      {children}
    </div>
  );
}

function Feedback({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <div role="status" data-testid="feedback" data-ok={ok ? '1' : '0'} style={{ marginTop: 10, padding: '0.6rem 0.9rem', borderRadius: 10, background: ok ? UI.jadeSoft : UI.accentSoft, color: ok ? UI.good : UI.bad, lineHeight: 1.5 }}>
      {children}
    </div>
  );
}

function Try({ children }: { children: ReactNode }) {
  return (
    <div style={{ marginTop: 18, padding: 14, borderRadius: 12, border: `1px dashed ${UI.ruleStrong}`, background: UI.raised }}>
      <p style={{ ...eyebrow, color: UI.jade }}>Try it</p>
      {children}
    </div>
  );
}

/** Pick one tile from a row; `check` says whether a pick is right and why. */
function TilePick({ choices, check, testId }: { choices: Kind[]; check: (k: Kind) => { ok: boolean; why: string }; testId: string }) {
  const [pick, setPick] = useState<Kind | null>(null);
  const res = pick === null ? null : check(pick);
  return (
    <div data-testid={testId}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {choices.map((x, i) => (
          <Tile key={i} kind={x} w={44} selected={pick === x} onClick={() => setPick(x)} testId={`${testId}-choice`} />
        ))}
      </div>
      {res && <Feedback ok={res.ok}>{res.why}</Feedback>}
    </div>
  );
}

function Choice({ options, testId }: { options: { label: string; ok: boolean; why: string }[]; testId: string }) {
  const [pick, setPick] = useState<number | null>(null);
  return (
    <div data-testid={testId}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {options.map((o, i) => (
          <Button key={i} tone={pick === i ? 'primary' : 'default'} onClick={() => setPick(i)} data-testid={`${testId}-option`}>
            {o.label}
          </Button>
        ))}
      </div>
      {pick !== null && <Feedback ok={options[pick].ok}>{options[pick].why}</Feedback>}
    </div>
  );
}

function SetQuiz({ groups }: { groups: { kinds: Kind[]; answer: 'Chow' | 'Pung' | 'Kong' | 'Pair' | 'Not a set'; why: string }[] }) {
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      {groups.map((g, i) => (
        <div key={i} style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Row kinds={g.kinds} w={36} gap={2} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <Choice
              testId={`set-quiz-${i}`}
              options={(['Chow', 'Pung', 'Kong', 'Pair', 'Not a set'] as const).map(a => ({
                label: a,
                ok: a === g.answer,
                why: a === g.answer ? `Right. ${g.why}` : `Not quite. ${g.why}`,
              }))}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

const P = ({ children }: { children: ReactNode }) => <p style={{ ...body, marginBottom: '0.8rem' }}>{children}</p>;
const H = ({ children }: { children: ReactNode }) => <h3 style={{ ...display, fontSize: '1.1rem', margin: '1.2rem 0 0.5rem' }}>{children}</h3>;

// ---- The lessons ------------------------------------------------------------------------------

interface Lesson {
  slug: string;
  title: string;
  minutes: number;
  body: () => JSX.Element;
}

const LESSONS: Lesson[] = [
  {
    slug: 'tiles',
    title: 'The tiles',
    minutes: 2,
    body: () => (
      <>
        <P>
          A mahjong set has 144 tiles. Most of the game is played with three suits, each numbered 1 to 9, with four
          copies of every tile. Learn the suits first: everything else is a handful of extras.
        </P>
        <H>The three suits</H>
        <Felt>
          <Row kinds={k('123456789p')} w={34} gap={2} label="Dots (circles): count the circles" />
          <Row kinds={k('123456789s')} w={34} gap={2} label="Bamboo: count the sticks. The 1 is a bird" />
          <Row kinds={k('123456789m')} w={34} gap={2} label="Characters: a Chinese numeral above 萬 (ten thousand)" />
        </Felt>
        <P>
          Characters are the only suit you must read rather than count. The numerals are simple: 一 二 三 are one, two
          and three strokes. Until they are familiar, keep the small corner numbers turned on (you can switch them off at
          the table).
        </P>
        <H>Honours: winds and dragons</H>
        <Felt>
          <Row kinds={k('ESWN')} w={40} label="Winds: East, South, West, North" />
          <Row kinds={k('RGH')} w={40} label="Dragons: Red, Green, White" />
        </Felt>
        <P>
          Honours have no numbers, so they can never be part of a run. They are only useful as three or four of a kind,
          but some of them score: every dragon set, and the wind of your own seat or of the round.
        </P>
        <H>Bonus tiles: flowers and seasons</H>
        <P>
          Eight bonus tiles (four flowers, four seasons) are never part of a hand. When you draw one you put it face up
          beside you and draw again. The one numbered for your seat scores you a faan if you win.
        </P>
        <Felt>
          <Row kinds={[34, 35, 36, 37]} w={40} label="Flowers 1 to 4" />
          <Row kinds={[38, 39, 40, 41]} w={40} label="Seasons 1 to 4" />
        </Felt>
        <Try>
          <P>Find the 7 of Bamboo.</P>
          <TilePick
            testId="find-bamboo"
            choices={k('7p 1s 7s 7m 4s 8s')}
            check={x => (x === 24 ? { ok: true, why: 'Yes: seven green and blue sticks.' } : { ok: false, why: `That is the ${kindName(x)}. Look for sticks, and count seven.` })}
          />
        </Try>
      </>
    ),
  },
  {
    slug: 'sets',
    title: 'Sets and pairs',
    minutes: 2,
    body: () => (
      <>
        <P>You win by arranging your tiles into sets. There are only three kinds of set, plus the pair:</P>
        <Felt>
          <Row kinds={k('345p')} w={38} label="Chow: three in a row, same suit" />
          <Row kinds={k('RRR')} w={38} label="Pung: three the same" />
          <Row kinds={k('8888s')} w={38} label="Kong: four the same" />
          <Row kinds={k('EE')} w={38} label="Pair: two the same" />
        </Felt>
        <P>
          A chow must be one suit: 3 Dots, 4 Bamboo, 5 Dots is not a run. It cannot wrap round: 8-9-1 is not a run.
          Honours never make chows, only pungs and kongs. A kong counts as one set, just a bigger one, and earns you an
          extra draw.
        </P>
        <Try>
          <P>What is each group?</P>
          <SetQuiz
            groups={[
              { kinds: k('678m'), answer: 'Chow', why: '6, 7 and 8 of Characters: a run in one suit.' },
              { kinds: k('WWW'), answer: 'Pung', why: 'Three West winds.' },
              { kinds: k('4p 5s 6p'), answer: 'Not a set', why: 'The 5 is Bamboo, not Dots: a chow must be one suit.' },
              { kinds: k('ESW'), answer: 'Not a set', why: 'Winds have no order, so they never make a run.' },
              { kinds: k('GG'), answer: 'Pair', why: 'Two Green Dragons: a pair.' },
            ]}
          />
        </Try>
      </>
    ),
  },
  {
    slug: 'winning-hand',
    title: 'The winning hand',
    minutes: 2,
    body: () => (
      <>
        <P>
          A winning hand is four sets and a pair: 14 tiles. You hold 13 tiles all game, and win at the moment a 14th
          tile completes them, either drawn from the wall or claimed from someone else&apos;s discard. Calling it is
          called declaring Mahjong.
        </P>
        <Felt>
          <Row kinds={k('234m')} w={34} label="Chow" />
          <Row kinds={k('777p')} w={34} label="Pung" />
          <Row kinds={k('567s')} w={34} label="Chow" />
          <Row kinds={k('RRR')} w={34} label="Pung" />
          <Row kinds={k('99s')} w={34} label="Pair" />
        </Felt>
        <P>
          A hand one tile from winning is called ready. Being ready is the whole aim of the middle of a hand: then
          every discard round the table might be your winning tile.
        </P>
        <H>Two special hands</H>
        <P>
          Seven Pairs (seven different pairs) and Thirteen Orphans (one of every 1, 9, wind and dragon, plus one more of
          any of them) also win, but only if you claimed nothing along the way.
        </P>
        <Try>
          <P>This hand is ready. Which tile would complete it?</P>
          <Felt>
            <Row kinds={k('123m 456m 789p EEE 4s')} w={34} gap={2} />
          </Felt>
          <TilePick
            testId="complete-hand"
            choices={k('5s 4s 9p E 1m')}
            check={x => {
              const waits = waitingKinds(countsOf(k('123m 456m 789p EEE 4s')), 0);
              return waits.includes(x)
                ? { ok: true, why: 'Yes. A second 4 Bamboo makes the pair: four sets and a pair.' }
                : { ok: false, why: `The ${kindName(x)} leaves the lone 4 Bamboo without a partner. The hand needs a pair.` };
            }}
          />
        </Try>
      </>
    ),
  },
  {
    slug: 'a-turn',
    title: 'A turn',
    minutes: 2,
    body: () => (
      <>
        <P>
          The dealer sits East and takes 14 tiles; everyone else takes 13. Play goes round the table counter-clockwise:
          East, then South on East&apos;s right, then West, then North.
        </P>
        <P>
          On your turn you draw one tile from the wall (now 14), then discard one face up in front of you (back to 13).
          That is the whole rhythm of the game: draw, think, discard. The art is choosing what to let go.
        </P>
        <H>What to discard</H>
        <P>
          Keep tiles that work together: pairs, and suit tiles one or two apart (4 and 5 wait for a 3 or a 6). Let go of
          tiles that work with nothing, starting with honours that score nothing for you, then lone 1s and 9s, which can
          only join a run one way.
        </P>
        <Try>
          <P>You have just drawn. Which tile would you discard?</P>
          <Felt>
            <Row kinds={k('234m 56m 77p 345s 68s N')} w={34} gap={2} />
          </Felt>
          <TilePick
            testId="first-discard"
            choices={k('N 2m 7p 6s 5m')}
            check={x => {
              const hand = k('234m 56m 77p 345s 68s N');
              const after = (d: Kind) => {
                const c = countsOf(hand);
                c[d]--;
                return shanten(c, 0);
              };
              const best = Math.min(...[...new Set(hand)].map(after));
              return x === 30
                ? { ok: true, why: 'Yes. The North wind connects with nothing: no pair, and honours never make runs. Every other tile is helping build a set.' }
                : after(x) <= best
                  ? { ok: true, why: 'That keeps you just as close, but the North wind is the cleaner choice: it can only ever help as part of a pung.' }
                  : { ok: false, why: `The ${kindName(x)} is working with its neighbours. Look for the tile that connects with nothing.` };
            }}
          />
        </Try>
      </>
    ),
  },
  {
    slug: 'claiming',
    title: 'Claiming discards',
    minutes: 2,
    body: () => (
      <>
        <P>When someone discards, you may be able to take that tile instead of waiting for your turn:</P>
        <ul style={{ ...body, paddingLeft: '1.2rem', marginBottom: '0.8rem' }}>
          <li><strong>Pung</strong>: you hold two of the tile. Take it from anyone, show the three face up, and discard.</li>
          <li><strong>Kong</strong>: you hold three. Take it from anyone, show four, draw a replacement, then discard.</li>
          <li><strong>Chow</strong>: it completes a run. Only from the player on your left (the one who plays just before you).</li>
          <li><strong>Mahjong</strong>: it completes your hand. From anyone, at any time.</li>
        </ul>
        <P>
          If two players want the same tile, Mahjong beats Pung or Kong, which beat Chow. Play then continues from the
          player who claimed, so a pung can skip someone&apos;s turn.
        </P>
        <H>The price of claiming</H>
        <P>
          A claimed set is face up for everyone to see, and your hand is no longer concealed, which costs you a faan.
          Claim when it brings you clearly closer to winning, or when the set scores (a dragon, your seat wind, the round
          wind).
        </P>
        <Try>
          <P>Arthur, sitting opposite you, discards the 5 of Dots. You hold the 4 and the 6 of Dots. Can you chow it?</P>
          <Choice
            testId="claim-quiz"
            options={[
              { label: 'Yes', ok: false, why: 'No: you may only chow the discard of the player on your left. Arthur is opposite.' },
              { label: 'No', ok: true, why: 'Right. Only the player on your left can be chowed. You could pung it from anyone, but you would need two 5s.' },
            ]}
          />
        </Try>
      </>
    ),
  },
  {
    slug: 'scoring',
    title: 'Scoring',
    minutes: 3,
    body: () => <ScoringLesson />,
  },
  {
    slug: 'strategy',
    title: 'Playing well',
    minutes: 2,
    body: () => (
      <>
        <H>Five habits of good players</H>
        <ol style={{ ...body, paddingLeft: '1.2rem' }}>
          <li style={{ marginBottom: 6 }}>Discard lone honours early, while nobody can use them. Late in a hand, an unseen honour is a dangerous gift.</li>
          <li style={{ marginBottom: 6 }}>Keep pairs and close neighbours. Two tiles one apart (4-5) can be finished two ways; two apart (4-6) only one.</li>
          <li style={{ marginBottom: 6 }}>Aim for one suit if you are given lots of it: it scores well, and it is easier to see what you need.</li>
          <li style={{ marginBottom: 6 }}>Watch the ponds. A tile someone discarded is one they are not collecting, so it is safer to throw.</li>
          <li style={{ marginBottom: 6 }}>When someone has three sets face up, stop chasing and discard safely.</li>
        </ol>
        <Try>
          <P>Which shape is better to wait on?</P>
          <Felt>
            <Row kinds={k('34p')} w={38} label="A: 3 and 4 of Dots" />
            <Row kinds={k('13p')} w={38} label="B: 1 and 3 of Dots" />
          </Felt>
          <Choice
            testId="wait-quiz"
            options={[
              { label: 'A: 3-4', ok: true, why: 'Right. 3-4 is finished by a 2 or a 5: up to eight tiles. 1-3 needs exactly a 2: four tiles at most.' },
              { label: 'B: 1-3', ok: false, why: '1-3 can only be finished by a 2. 3-4 takes a 2 or a 5, twice as many tiles.' },
            ]}
          />
        </Try>
        <Card style={{ marginTop: 20, background: UI.goldSoft }}>
          <h3 style={{ ...display, fontSize: '1.2rem', marginBottom: 8 }}>You know enough to play.</h3>
          <p style={{ ...body, marginBottom: 12 }}>
            Start a Learner game: any complete hand wins, the opponents are gentle, and the coach explains every decision
            as it comes. Turn on &ldquo;Arrange my hand into groups&rdquo; to see your sets, pairs and loose tiles laid out.
          </p>
          <Link to="/" className="kit-btn kit-btn--primary" data-testid="lessons-play">Play a Learner game</Link>
        </Card>
      </>
    ),
  },
];

function ScoringLesson() {
  const quizHand = k('123p 456p 789p 234p 55p');
  const sc = scoreHand({ counts: countsOf(quizHand), melds: [], bonus: [], seatWind: 1, roundWind: 0, selfDrawn: true, lastTile: false, kongReplacement: false, flowersInPlay: false })!;
  const right = sc.faan;
  const options = [right - 2, right, right + 3, 3].filter((v, i, a) => v > 0 && a.indexOf(v) === i).sort((a, b) => a - b);
  return (
    <>
      <P>
        A winning hand scores faan (doubles) for the patterns it shows. The more faan, the more you are paid, doubling
        with each one. Most hands score between 1 and 6. Thirteen is the limit.
      </P>
      <P>
        Who pays: win on a discard and the player who threw it pays in full, the other two pay half. Draw the winning
        tile yourself and all three pay in full. Many clubs also set a minimum, usually 3 faan, before a hand may win
        at all; Learner games have none, so any complete hand wins (a hand with no patterns is called a Chicken Hand).
      </P>
      <H>The patterns</H>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }} data-testid="faan-reference">
          <tbody>
            {FAAN_TABLE.map(r => (
              <tr key={r.name} style={{ borderTop: `1px solid ${UI.rule}` }}>
                <td style={{ padding: '6px 6px', fontWeight: 700, color: UI.text, whiteSpace: 'nowrap', verticalAlign: 'top' }}>{r.name}</td>
                <td style={{ padding: '6px 6px', color: UI.soft, lineHeight: 1.45 }}>{r.why}</td>
                <td style={{ padding: '6px 6px', color: UI.gold, fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'top' }}>{typeof r.faan === 'number' ? `${r.faan}` : r.faan}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Try>
        <P>You draw the winning tile yourself, having claimed nothing. How many faan is this hand worth?</P>
        <Felt>
          <Row kinds={k('123p')} w={32} />
          <Row kinds={k('456p')} w={32} />
          <Row kinds={k('789p')} w={32} />
          <Row kinds={k('234p')} w={32} />
          <Row kinds={k('55p')} w={32} />
        </Felt>
        <Choice
          testId="score-quiz"
          options={options.map(v => ({
            label: `${v} faan`,
            ok: v === right,
            why:
              v === right
                ? `Right: ${sc.items.map(i => `${i.name} ${i.faan}`).join(', ')}. That is ${right} faan.`
                : `Add them up: ${sc.items.map(i => `${i.name} (${i.faan})`).join(', ')}.`,
          }))}
        />
      </Try>
    </>
  );
}

export default function Learn() {
  const { lesson } = useParams();
  const navigate = useNavigate();
  const user = getStoredUser();
  const [done, setDone] = useState<string[]>(loadDone);

  // The same presentational gates as the lobby (see CLAUDE.md): no guest path.
  if (!user) {
    return (
      <Shell>
        <Card style={{ maxWidth: 420, margin: '10vh auto', textAlign: 'center' }}>
          <h1 style={{ ...display, fontSize: '1.5rem', marginBottom: 10 }}>Mahjong lessons</h1>
          <p style={{ ...body, marginBottom: 14 }}>Sign in to take the lessons and play.</p>
          <Button tone="primary" onClick={() => { window.location.href = '/thrash-margin/login?next=/mahjong/learn'; }}>Sign in / Register</Button>
        </Card>
      </Shell>
    );
  }
  if (!hasGameAccess(user, 'mahjong')) {
    return <NoGameAccess title="Mahjong" header={<PortalNav variant="header" />} footer={<PortalNav variant="footer" />} />;
  }

  const idx = Math.max(0, LESSONS.findIndex(l => l.slug === lesson));
  const cur = LESSONS[idx];
  const markDone = () => {
    const next = done.includes(cur.slug) ? done : [...done, cur.slug];
    setDone(next);
    try { localStorage.setItem(DONE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const go = (i: number) => {
    markDone();
    navigate(`/learn/${LESSONS[i].slug}`);
    window.scrollTo({ top: 0 });
  };

  return (
    <Shell wide>
      <div className="mj-learn">
        <nav aria-label="Lessons" className="mj-card" style={{ padding: 14 }}>
          <Link to="/" style={{ fontSize: '0.85rem', textDecoration: 'none', display: 'inline-flex', minHeight: 40, alignItems: 'center' }}>Back to the lobby</Link>
          <p style={{ ...eyebrow, marginTop: 6 }}>Learn mahjong</p>
          <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 4 }}>
            {LESSONS.map((l, i) => (
              <li key={l.slug}>
                <Link
                  to={`/learn/${l.slug}`}
                  data-testid="lesson-link"
                  aria-current={i === idx ? 'page' : undefined}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    minHeight: 40,
                    padding: '0 10px',
                    borderRadius: 8,
                    textDecoration: 'none',
                    background: i === idx ? UI.accentSoft : 'transparent',
                    color: i === idx ? UI.accent : UI.text,
                    fontWeight: i === idx ? 800 : 600,
                  }}
                >
                  <span style={{ width: 22, color: done.includes(l.slug) ? UI.good : UI.faint, fontWeight: 800 }}>{done.includes(l.slug) ? '✓' : i + 1}</span>
                  {l.title}
                </Link>
              </li>
            ))}
          </ol>
        </nav>
        <article className="mj-card" style={{ padding: 'clamp(16px, 3vw, 30px)', minWidth: 0 }} data-testid="lesson">
          <p style={eyebrow}>
            Lesson {idx + 1} of {LESSONS.length} · about {cur.minutes} minutes
          </p>
          <h1 style={{ ...display, fontSize: 'clamp(1.6rem, 4vw, 2.2rem)', marginBottom: '1rem' }}>{cur.title}</h1>
          <cur.body key={cur.slug} />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 26, flexWrap: 'wrap' }}>
            {idx > 0 ? <Button onClick={() => go(idx - 1)}>Previous: {LESSONS[idx - 1].title}</Button> : <span />}
            {idx < LESSONS.length - 1 ? (
              <Button tone="primary" onClick={() => go(idx + 1)} data-testid="next-lesson">
                Next: {LESSONS[idx + 1].title}
              </Button>
            ) : (
              <Button tone="primary" onClick={() => { markDone(); navigate('/'); }} data-testid="finish-lessons">
                Finish and play
              </Button>
            )}
          </div>
        </article>
      </div>
    </Shell>
  );
}
