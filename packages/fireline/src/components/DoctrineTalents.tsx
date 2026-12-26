/**
 * Doctrine talents on screen (fireline-heroes-design.md §5, D2; src/sim/doctrineTalents.ts): the
 * picker in the bar row while an offer is open, and How to play's list. Nothing shows without the
 * Generals' command or with no offer open.
 */
import { doctrineOn } from '../sim/doctrine';
import { GENERAL_TALENTS, TALENTS, talentOffer, talentOfferLeft, type DoctrineTalentId } from '../sim/doctrineTalents';
import {
  GENERAL_IDS,
  GENERALS,
  POWERS,
  DOCTRINE_POWER,
  TALENT_CHOOSE_TICKS,
  TALENT_FIRST_TICKS,
  TALENT_SECOND_KILLS,
  TALENT_SECOND_TICKS,
} from '../sim/rules';
import type { GameAction, GameState } from '../sim/types';
import { Button } from '../lib/Kit';

const seconds = (ticks: number) => Math.ceil(ticks / 10);

/** The two talents on offer, as buttons, with the time before the first is taken for you. */
export function DoctrineTalentPicker({ s, dispatch, compact = false }: { s: GameState; dispatch: (a: GameAction) => boolean | void; compact?: boolean }) {
  if (!doctrineOn(s) || s.winner !== null) return null;
  const offer = talentOffer(s, 0);
  const g = s.players[0]?.general;
  if (!offer || !g) return null;
  const left = talentOfferLeft(s, 0);
  const milestone = (s.players[0].doctrineTalents?.length ?? 0) + 1;
  return (
    <div
      className={compact ? 'fl-genorders fl-talents fl-talents-compact' : 'fl-genorders fl-talents'}
      data-testid="doctrine-talents"
      data-milestone={milestone}
      role="group"
      aria-label={`${GENERALS[g].name}: choose a talent`}
    >
      <span className="fl-genorders-state">
        <strong>{GENERALS[g].name}: a talent</strong>
      </span>
      <div className="fl-genorders-row">
        {offer.map((t: DoctrineTalentId, i) => (
          <Button
            key={t}
            size="small"
            className="fl-talent"
            data-testid={`doctrine-talent-${t}`}
            title={`${TALENTS[t].name}: ${TALENTS[t].blurb}`}
            aria-label={`${TALENTS[t].name}: ${TALENTS[t].blurb}${i === 0 ? ' Taken for you if you do not choose.' : ''}`}
            onClick={() => dispatch({ type: 'doctrineTalent', talent: t })}
          >
            {TALENTS[t].name}
          </Button>
        ))}
      </div>
      <span className="fl-genorders-state" data-testid="doctrine-talents-left">
        {compact ? `${seconds(left)}s` : `${TALENTS[offer[0]].name} in ${seconds(left)}s unless you choose`}
      </span>
    </div>
  );
}

/** How to play: the talents, behind the Generals' command. */
export function DoctrineTalentsManual() {
  return (
    <li data-testid="doctrine-talents-manual">
      With <strong>Generals&apos; command</strong> on, your doctrine General also takes two <strong>talents</strong>, one of two each time: the
      first at your first enemy structure destroyed or {seconds(TALENT_FIRST_TICKS) / 60} minutes in, the second at {TALENT_SECOND_KILLS} kills
      or {seconds(TALENT_SECOND_TICKS) / 60} minutes. Choose in the bar beside your powers; after {seconds(TALENT_CHOOSE_TICKS)} seconds the
      first is taken for you. The first pair shapes the signature power, the second the doctrine. The computer chooses by its character, and a
      computer General fights in its doctrine&apos;s style: Hale digs in, Voss stays steady, Kade strikes early, Ilse hunts your haulers.
      <ul style={{ margin: '4px 0 0', paddingLeft: '1.1rem' }}>
        {GENERAL_IDS.map(g => (
          <li key={g}>
            <strong>{GENERALS[g].name}</strong> ({POWERS[DOCTRINE_POWER[g]].name}):{' '}
            {GENERAL_TALENTS[g].map((pair, i) => (
              <span key={i}>
                {i > 0 && ' Then '}
                {pair.map((t, j) => (
                  <span key={t}>
                    {j > 0 && ' or '}
                    <em>{TALENTS[t].name}</em> ({TALENTS[t].blurb.replace(/\.$/, '')})
                  </span>
                ))}
                .
              </span>
            ))}
          </li>
        ))}
      </ul>
    </li>
  );
}
