/** The great lords, beside the valley in one panel: what each thinks of your house and why, what it brings you, and what he wants. */
import { Button } from '../lib/Kit';
import { lordAsks, lordGives, lordName } from '../sim/lords';
import { money } from '../sim/money';
import { refusal } from '../sim/orders';
import { giftBuys } from '../sim/realm';
import type { Deed, GameAction, GameState, LordKey } from '../sim/types';

const SEAT: Record<LordKey, string> = { gloucester: 'of Penrith', stanley: 'of Lathom', crown: '' };
/** What a gift is addressed to, where a house has a number and an overlord one below nought. */
const DOOR: Record<LordKey, number> = { gloucester: -2, stanley: -3, crown: -4 };
const GIFTS = [480, 2400] as const;
const word = (n: number) => (n >= 75 ? 'He counts you his man' : n >= 55 ? 'Well disposed' : n >= 35 ? 'Neither warm nor cold' : n >= 15 ? 'He has little time for you' : 'He would be glad to see you fall');

function Card({ state: s, act, door, id, name, of, favour, deeds, gives, asks }: { state: GameState; act: (a: GameAction) => boolean | void; door: number; id: string; name: string; of: string; favour: number; deeds: readonly Deed[] | null; gives: string; asks: string }) {
  return (
    <section className="bb-house" aria-labelledby={`lord-${id}`} data-testid={`lord-${id}`}>
      <h3 id={`lord-${id}`}>{name} {of && <span className="bb-soft">{of}</span>}</h3>
      <div className="bb-meter" role="img" aria-label={`Favour ${favour} of 100`}><i style={{ width: `${favour}%` }} /></div>
      <p>{word(favour)}: {favour} of 100.</p>
      <dl className="bb-gives">
        <div><dt>Gives</dt><dd>{gives || 'Nothing now.'}</dd></div>
        <div><dt>Asks</dt><dd>{asks || 'Nothing now.'}</dd></div>
      </dl>
      <div className="bb-row">
        {GIFTS.map(n => { const a: GameAction = { type: 'GIFT', house: door, good: null, n }; return <Button key={n} size="small" disabled={refusal(s, a) !== null} onClick={() => act(a)}>Send {id === 'crown' ? 'the king' : 'him'} {money(n)}, +{giftBuys(n, true)}</Button>; })}
      </div>
      {refusal(s, { type: 'GIFT', house: door, good: null, n: GIFTS[0] }) !== null && <p className="bb-soft">{refusal(s, { type: 'GIFT', house: door, good: null, n: GIFTS[0] })}</p>}
      {deeds && deeds.length > 0 && (
        <details className="bb-rest" open={deeds.length < 4 || undefined}>
          <summary>Why he thinks so</summary>
          <ul className="bb-lines">{deeds.slice().reverse().map((d, i) => <li key={i} className="bb-aim"><span>{d.text}, {d.year}</span><b data-tone={d.by < 0 ? 'bad' : 'good'}>{d.by > 0 ? `+${d.by}` : `−${-d.by}`}</b></li>)}</ul>
        </details>
      )}
    </section>
  );
}

/** Broughton, who is nobody's lord: what he makes of you counts once, in June 1487, and he takes no gifts. */
function Neighbour({ s }: { s: GameState }) {
  const c = s.saga!.coda!;
  return (
    <section className="bb-house" aria-labelledby="lord-broughton" data-testid="lord-broughton">
      <h3 id="lord-broughton">Sir Thomas Broughton <span className="bb-soft">your neighbour</span></h3>
      <div className="bb-meter" role="img" aria-label={`Favour ${c.friend} of 100`}><i style={{ width: `${c.friend}%` }} /></div>
      <p>He puts you at {c.friend} of 100. He is no lord of yours, and wants no gifts. It is what you do that he goes by.</p>
      <details className="bb-rest"><summary>Why he thinks so</summary><ul className="bb-lines">{c.deeds.slice().reverse().map((d, i) => <li key={i} className="bb-aim"><span>{d.text}, {d.year}</span>{d.by !== 0 && <b data-tone={d.by < 0 ? 'bad' : 'good'}>{d.by > 0 ? `+${d.by}` : `−${-d.by}`}</b>}</li>)}</ul></details>
    </section>
  );
}

export function LordsPanel({ state: s, act }: { state: GameState; act: (a: GameAction) => boolean | void }) {
  return (
    <div data-testid="lords">
      <h2>The lords</h2>
      <p>Four men can help this house or hurt it. Each keeps his own account, and what pleases one may be held against you by another.</p>
      {s.saga!.lords!.map(l => <Card state={s} act={act} door={DOOR[l.key]} key={l.key} id={l.key} name={lordName(s, l.key)} of={SEAT[l.key]} favour={l.favour} deeds={l.deeds} gives={lordGives(s, l.key)} asks={lordAsks(s, l.key)} />)}
      {s.saga!.coda && <Neighbour s={s} />}
      {s.realm && <Card state={s} act={act} door={-1} id="percy" name="Percy" of="of Cockermouth, whose court hears your suits" favour={s.realm.standing} deeds={null} gives="The higher it stands, the better the courts hear you." asks="The king’s tax paid in full." />}
    </div>
  );
}
