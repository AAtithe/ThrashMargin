/**
 * Battle reports (sim/armies.ts, Story and Free play): the card that tells one battle, a one-line
 * strip for the news and a company's history, and the popup that shows the player's newest battle
 * over the map until it is put away.
 *
 * The popup is not modal and does not hold the clock: a battle is news, not a question. It shows the
 * newest battle the player has not put away (remembered per save in this browser, `hn_battle_<id>`,
 * as the number of the last battle seen), says how many more are in the News, and is announced in a
 * polite live region. Put away, it stays away until a newer battle is fought.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { BATTLE_KIND_NAME, STANCES, battlePlace, rankOf } from '../sim/armies';
import { shortDate } from '../sim/content';
import type { Battle, BattleSide, GameState } from '../sim/types';
import { HOUSE_INK } from '../theme';
import { LiveRegion } from '../lib/Kit';
import { Btn, d } from './ui';

const RESULT: Record<Battle['result'], string> = { won: 'Victory', lost: 'Defeat', withdrew: 'Fell back' };

/** "6 in 10". */
export function oddsText(p: number): string {
  return `${Math.max(0, Math.min(10, Math.round(p * 10)))} in 10`;
}

/** A swallow-tail banner in a side's colour: a house's, or the foe's. */
export function Banner({ house, size = 26 }: { house: BattleSide['house']; size?: number }) {
  const fill = house ? `var(--map-house-${house})` : 'var(--hn-foe)';
  return (
    <svg className="hn-battle-banner" width={size * 0.8} height={size} viewBox="0 0 20 26" aria-hidden focusable="false">
      <path d="M3 1V25" className="hn-battle-pole" />
      <path d="M4 2H18L14 7.5L18 13H4Z" fill={fill} className="hn-battle-flag" />
    </svg>
  );
}

function SideBox({ side, mine }: { side: BattleSide; mine: boolean }) {
  const ink = side.house ? HOUSE_INK[side.house] : 'var(--hn-foe-ink)';
  return (
    <div className={`hn-battle-side${mine ? ' is-mine' : ''}`}>
      <div className="hn-battle-side-head">
        <Banner house={side.house} />
        <span className="hn-battle-name" style={{ color: ink }}>{side.name}</span>
      </div>
      <dl className="hn-battle-dl">
        <div><dt>Strength</dt><dd>{side.strength.toLocaleString('en-GB')}</dd></div>
        <div><dt>Men</dt><dd>{side.men.toLocaleString('en-GB')}</dd></div>
        <div><dt>Lost</dt><dd>{side.lost.toLocaleString('en-GB')}</dd></div>
      </dl>
    </div>
  );
}

/** The whole report: who, where, strengths, losses, veterancy, loot, standing, the contract's progress. */
export function BattleCard({ b, s }: { b: Battle; s: GameState }) {
  const u = s.units.find(x => x.id === b.unitId);
  const rank = u ? rankOf(u.veterancy) : null;
  return (
    <div className={`hn-battle-card is-${b.result}`} data-battle={b.id}>
      <div className="hn-battle-top">
        <span className="hn-battle-kicker">{BATTLE_KIND_NAME[b.kind]} · {shortDate(b.day)}</span>
        <span className={`hn-battle-result is-${b.result}`}>{RESULT[b.result]}</span>
      </div>
      <p className="hn-battle-where">{battlePlace(b).replace(/^./, c => c.toUpperCase())}</p>
      <div className="hn-battle-sides">
        <SideBox side={b.a} mine />
        <span className="hn-battle-vs" aria-hidden>against</span>
        <SideBox side={b.b} mine={false} />
      </div>
      <ul className="hn-battle-facts">
        <li>Odds on the day: {oddsText(b.odds)}, {STANCES[b.stance].name.toLowerCase()} stance</li>
        {b.veterancy > 0 && <li>Veterancy +{b.veterancy.toLocaleString('en-GB', { maximumFractionDigits: 1 })}{rank ? ` (${rank.name})` : ''}</li>}
        {b.loot > 0 && <li>{b.kind === 'hunt' || b.kind === 'escort' ? 'Bounty and spoils' : 'Plunder'}: {d(b.loot)}</li>}
        {b.standing !== 0 && <li>Standing {b.standing > 0 ? `+${b.standing}` : `−${-b.standing}`}</li>}
        {b.progress && <li>{b.progress.replace(/^./, c => c.toUpperCase())}</li>}
      </ul>
      {b.note && <p className="hn-battle-note">{b.note}</p>}
    </div>
  );
}

/** One line: the result, the foe, the losses. For the news and a company's history. */
export function BattleStrip({ b }: { b: Battle }) {
  return (
    <span className={`hn-battle-strip is-${b.result}`}>
      <Banner house={b.a.house} size={18} />
      <span className="hn-battle-strip-score">{b.a.strength}</span>
      <span className="hn-battle-strip-vs" aria-hidden>×</span>
      <span className="hn-battle-strip-score">{b.b.strength}</span>
      <Banner house={b.b.house} size={18} />
      <span className="hn-battle-strip-text">{RESULT[b.result]}: {b.a.lost} of {b.a.men} lost{b.loot > 0 ? `, ${d(b.loot)}` : ''}</span>
    </span>
  );
}

const seenKey = (id: string) => `hn_battle_${id}`;
const battleNo = (id: string) => Number(id.replace(/\D/g, '')) || 0;

function readSeen(gameId: string): number | null {
  try {
    const v = localStorage.getItem(seenKey(gameId));
    return v === null ? null : Number(v) || 0;
  } catch {
    return null;
  }
}

/**
 * The player's newest battle, over the map, until put away. `onShow` selects the company. Hidden
 * (but mounted, keeping what it has seen) while another card is up.
 */
export function BattlePopup({ s, hidden, onShow }: { s: GameState; hidden: boolean; onShow: (unitId: string) => void }) {
  const battles = s.battles;
  /** The number of the last battle put away; on first sight of a save, everything before now. */
  const [seen, setSeen] = useState<number | null>(null);
  const forId = useRef<string | null>(null);
  useEffect(() => {
    if (forId.current === s.id) return;
    forId.current = s.id;
    const v = readSeen(s.id);
    const newest = battles && battles.length ? battleNo(battles[0].id) : 0;
    if (v === null) {
      try { localStorage.setItem(seenKey(s.id), String(newest)); } catch { /* private mode */ }
      setSeen(newest);
    } else setSeen(v);
  }, [s.id, battles]);
  const unseen = useMemo(() => (seen === null || !battles ? [] : battles.filter(b => battleNo(b.id) > seen)), [battles, seen]);
  const newest = unseen[0];
  const put = () => {
    if (!battles?.length) return;
    const n = battleNo(battles[0].id);
    try { localStorage.setItem(seenKey(s.id), String(n)); } catch { /* private mode */ }
    setSeen(n);
  };
  const [live, setLive] = useState({ text: '', n: 0 });
  const lastSaid = useRef<string | null>(null);
  useEffect(() => {
    if (!newest || newest.id === lastSaid.current) return;
    lastSaid.current = newest.id;
    setLive(l => ({ text: `${BATTLE_KIND_NAME[newest.kind]}: ${RESULT[newest.result]}, ${battlePlace(newest)}.`, n: l.n + 1 }));
  }, [newest]);
  return (
    <>
      <LiveRegion message={live.text} nonce={live.n} />
      {newest && !hidden && (
        <section className="hn-battle-pop hn-parchment" aria-label="Battle report">
          <BattleCard b={newest} s={s} />
          {unseen.length > 1 && <p className="hn-battle-more">{unseen.length - 1} more {unseen.length === 2 ? 'battle' : 'battles'} in the News.</p>}
          <div className="hn-row hn-battle-pop-foot">
            {s.units.some(u => u.id === newest.unitId) && (
              <Btn onClick={() => { onShow(newest.unitId); put(); }}>Show the company</Btn>
            )}
            <Btn tone="primary" onClick={put}>Put away</Btn>
          </div>
        </section>
      )}
    </>
  );
}
