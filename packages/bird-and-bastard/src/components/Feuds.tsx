/** Feuds and raids of your own, within the Valley panel: what lies between two houses, both ways, and what may be done about it. */
import { useMemo, useState } from 'react';
import { Button } from '../lib/Kit';
import { BuildingIcon } from './icons';
import { Abroad } from './Guard';
import { Command } from './War';
import { upper, warKey } from './warwords';
import { Bar, MenPicker, anyMen, within, lootWords, many, menWords, soon } from './menpicker';
import { money } from '../sim/money';
import { refusal } from '../sim/orders';
import { houseName, placeName } from '../sim/realm';
import { RULES, yearOf } from '../sim/rules';
import { when } from './Panels';
import { count, feudWith, isTower, noMen, raidForecast, raidTargets, termsOf } from '../sim/war';
import { kindName, takings } from '../sim/warfare';
import { percyAward } from '../sim/warpeace';
import { NEVER_BURNT, PERCY_FEE, RAID_HEAT, SIEGE_HEAT, WAR_FROM, WAR_TIER } from '../sim/warrules';
import type { BandAim, GameAction, GameState, Men } from '../sim/types';

interface Order { state: GameState; act: (a: GameAction) => boolean | void }

/** What a feud comes to as it heats: where it stands on the bar, and what follows. */
export const HEATS: { at: number; says: string }[] = [
  { at: RAID_HEAT, says: 'they may raid you' },
  { at: SIEGE_HEAT, says: 'they may besiege you' },
];

export function FeudCard({ state: s, act, i, look, plan }: Order & { i: number; look: (node: number, band?: number) => void; plan: () => void }) {
  const f = feudWith(s, i);
  const terms = f ? termsOf(s, i) : null;
  const award = f ? percyAward(s, f) : 0;
  // What stands in the way whatever men were sent, told before anybody plans it.
  const d = s.realm!.houses[i - 1];
  const shy = s.tick < WAR_FROM || s.tier < WAR_TIER || d.dale.tier < WAR_TIER || d.wed > 0 || (!!f && (f.judged > s.tick || f.truce > s.tick)) ? refusal(s, { type: 'RAID', house: i, target: -1, men: noMen(), aim: 'lift' }) : null;
  const grudge = s.war!.grudge[i] ?? 100;
  const abroad = s.war!.bands.some(b => b.side === 0 && b.against === i);
  const next = f ? HEATS.find(h => f.heat < h.at) : undefined;
  const past = f ? [...HEATS].reverse().find(h => f.heat >= h.at) : undefined;
  return (
    <div className="bb-feud" data-testid={`feud-${i}`}>
      {f ? (
        <>
          <h4>At feud since {yearOf(f.since)}{f.truce > s.tick ? ', and at truce' : ''}</h4>
          <p>{upper(f.cause)}{/[.!?]$/.test(f.cause) ? '' : '.'}</p>
          <div className="bb-heat">
            <Bar share={f.heat / 100} tone={f.heat >= SIEGE_HEAT ? 'bad' : 'warn'} label={`Heat ${f.heat} of 100`} />
            {HEATS.map(h => <i key={h.at} style={{ left: `${h.at}%` }} aria-hidden="true" />)}
          </div>
          <p>Heat {f.heat} of 100{past ? `: ${past.says}` : ''}.{next ? ` At ${next.at}, ${next.says}.` : ''} Left alone, it cools by six a year.</p>
          <table className="bb-tally">
            <caption className="kit-sr-only">The tally of the feud</caption>
            <thead><tr><th scope="col">The tally</th><th scope="col">Done to them</th><th scope="col">Done to you</th></tr></thead>
            <tbody>
              <tr><th scope="row">Dead</th><td>{f.done.dead}</td><td>{f.had.dead}</td></tr>
              <tr><th scope="row">Burnt</th><td>{f.done.burnt}</td><td>{f.had.burnt}</td></tr>
              <tr><th scope="row">Lifted</th><td>{f.done.lifted}</td><td>{f.had.lifted}</td></tr>
            </tbody>
          </table>
          {f.truce > s.tick && <p className="bb-why" data-tone="good">There is a truce until {when(f.truce).toLowerCase()}. No blow is struck before then.</p>}
          {f.judged > s.tick && <p className="bb-why">Percy gives his word on it in {when(f.judged).toLowerCase()}.</p>}
          {terms && f.truce <= s.tick && (
            <>
              {terms.willing && <p>{terms.says}</p>}
              <div className="bb-acts">
                <Command state={s} act={act} order={{ type: 'SETTLE', house: i }} testid={`settle-${i}`}>{terms.pence === 0 ? 'Shake hands on it' : terms.youPay ? `Settle it: pay ${money(terms.pence)}` : `Settle it: they pay ${money(terms.pence)}`}</Command>
                <Command state={s} act={act} order={{ type: 'ARBITRATE', house: i }} testid={`percy-${i}`}>Put it to Percy, {money(PERCY_FEE)}</Command>
              </div>
              <p className="bb-soft">He goes by the tally and leans to whoever stands well with him. As things are {award > 0 ? `you would pay ${money(award)}` : award < 0 ? `they would pay you ${money(-award)}` : 'neither would pay'}, at the next quarter day but one.</p>
            </>
          )}
        </>
      ) : <p className="bb-soft">There is no feud between you.</p>}
      {grudge < 100 && <p className="bb-soft">They remember a burning. Their favour can reach {grudge} and no more, until that fades.</p>}
      {abroad && <Abroad state={s} act={act} look={look} house={i} />}
      <div className="bb-acts"><Button disabled={shy !== null} disabledReason={shy ?? ''} onClick={plan} data-testid={`raid-${i}`}>Ride against them</Button></div>
    </div>
  );
}

const AIMS: { id: 'lift' | 'burn' | 'siege'; label: string; says: string }[] = [
  { id: 'lift', label: 'Lift', says: 'Bring away goods and beasts.' },
  { id: 'burn', label: 'Burn', says: 'Fire a building. It is remembered for a generation.' },
  { id: 'siege', label: 'Besiege', says: 'Sit round a tower until its food is gone.' },
];

const NOTHING: Record<(typeof AIMS)[number]['id'], string> = { lift: 'They have nothing worth the carrying.', burn: 'They have nothing that would burn.', siege: 'They have no tower or strong hall to sit down round.' };

export function RaidPlan({ state: s, act, house, back, look, call }: Order & { house: number; back: () => void; /** Open the levy. */ call: () => void; look: (node: number) => void }) {
  const k = warKey(s);
  const targets = useMemo(() => raidTargets(s, house), [k, house]); // eslint-disable-line react-hooks/exhaustive-deps
  const [target, setTarget] = useState<number | null>(null);
  const [aim, setAim] = useState<'lift' | 'burn' | 'siege'>('lift');
  const [want, setWant] = useState<Men>(() => ({ ...s.guard!.men }));
  const [sure, setSure] = useState(false);
  const home = s.guard!.men;
  const men = within(want, home);
  // Only what can be done: nothing to lift is no use to men sent to lift, stone does not burn, and only a tower is sat round.
  const theirs = s.realm!.houses[house - 1].dale;
  const fit = targets.filter(t => {
    const b = theirs.buildings.find(x => x.id === t.id);
    if (!b) return false;
    if (aim === 'siege') return isTower(b);
    if (aim === 'burn') return !NEVER_BURNT.includes(b.kind);
    const k = takings(theirs, b, Math.max(1, count(men)));
    return k.beasts > 0 || k.loot.length > 0;
  });
  const at = fit.find(t => t.id === target) ?? fit[0];
  const f = useMemo(() => (at && anyMen(men) ? raidForecast(s, house, at.id, men, aim as BandAim) : null), [k, at?.id, aim, men.bill, men.bow, men.horse]); // eslint-disable-line react-hooks/exhaustive-deps
  const order: GameAction | null = at ? { type: 'RAID', house, target: at.id, men, aim } : null;
  const no = order ? refusal(s, order) : NOTHING[aim];
  const name = houseName(s, house);
  const changed = <T,>(set: (x: T) => void) => (x: T) => { setSure(false); set(x); };
  return (
    <>
      <div className="bb-turnback"><h2 id="valley-title">Against {name}</h2><Button tone="quiet" size="small" onClick={back}>Back to the valley</Button></div>
      <h3>To do what</h3>
      <div className="bb-row" role="group" aria-label="To do what">
        {AIMS.map(a => <Button key={a.id} size="small" aria-pressed={aim === a.id} onClick={() => changed(setAim)(a.id)} data-testid={`aim-${a.id}`}>{a.label}</Button>)}
      </div>
      <p className="bb-soft">{AIMS.find(a => a.id === aim)!.says}</p>
      <h3>Where</h3>
      {fit.length === 0 ? <p>{NOTHING[aim]}</p> : (
        <ul className="bb-targets" data-testid="targets">
          {fit.slice(0, 8).map(t => (
            <li key={t.id}>
              <button type="button" aria-pressed={at?.id === t.id} onClick={() => { changed(setTarget)(t.id); look(t.node); }}>
                <span className="bb-thumb"><BuildingIcon kind={t.kind} width={46} /></span>
                <span><b>{RULES[t.kind].name === RULES.hall.name ? 'Their hall' : RULES[t.kind].name}</b><small>{upper(s.rivals ? `At ${placeName(s, t.node)}` : t.says)}</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <h3>With whom</h3>
      {anyMen(home) ? <MenPicker men={men} most={home} set={changed(setWant)} what="at home" /> : <><p>Nobody is under arms at home.</p><div className="bb-acts"><Button onClick={call} data-testid="plan-call">Call men up</Button></div></>}
      <h3>As far as your people know</h3>
      <div className="bb-cost-of-it" data-testid="raid-forecast">
        {!f ? <p className="bb-soft">{!at ? 'There is nothing to reckon.' : anyMen(men) ? 'There is no way there that anybody knows.' : 'Choose who is to go.'}</p> : (
          <dl>
            <div data-tone={f.odds < 50 ? 'bad' : undefined}><dt>Chance</dt><dd><b>{f.odds} in 100</b> of doing what they went for</dd></div>
            <div><dt>Guard</dt><dd>{f.guard ? `${many(f.guard, 'man', 'men')} within call of it` : 'Nobody within call of it'}</dd></div>
            <div><dt>On the way</dt><dd>{upper(soon(f.there))} there, and {soon(f.back)} back</dd></div>
            {aim === 'lift' && !s.rivals && <div><dt>To bring away</dt><dd>{lootWords(f) || 'Little or nothing'}</dd></div>}
            <div data-tone="bad"><dt>It will cost</dt><dd>{costWords(s.rivals ? { ...f, favour: 0 } : f, name)}</dd></div>
          </dl>
        )}
      </div>
      <div className="bb-orderbar">
        {sure && order ? (
          <>
            <p><b>This cannot be taken back.</b> {upper(menWords(men))} against {name}{f ? `, at a cost of ${costWords(s.rivals ? { ...f, favour: 0 } : f, name, true)}` : ''}.</p>
            <div className="bb-row">
              <Button tone="danger" disabled={no !== null} disabledReason={no ?? ''} onClick={() => { if (act(order) !== false) back(); else setSure(false); }} data-testid="raid-sure">Let them ride</Button>
              <Button onClick={() => setSure(false)}>Not yet</Button>
            </div>
          </>
        ) : (
          <>
            <p>{f ? `${upper(menWords(men))} to the ${kindName(at!)}: ${f.odds} in 100.` : anyMen(men) ? 'They stay at home.' : 'Nobody chosen yet.'}</p>
            <Button tone="primary" disabled={!anyMen(men) || no !== null} disabledReason={anyMen(men) ? no ?? '' : ''} onClick={() => setSure(true)} data-testid="raid-send">{count(men) ? `Send ${count(men)}` : 'Send them'}</Button>
          </>
        )}
      </div>
    </>
  );
}
function costWords(f: { heat: number; favour: number; standing: number }, name: string, brief = false): string {
  const out: string[] = [];
  if (f.favour) out.push(`${Math.abs(f.favour)} of ${name}’s favour`);
  if (f.standing) out.push(`${Math.abs(f.standing)} of your standing with Percy`);
  if (brief) return out.join(' and ') || 'nothing that anybody can see';
  const said = out.length ? `${out.join(', and ')}. ` : '';
  return `${said}${f.heat ? `The feud heats by ${f.heat}.` : ''}` || 'Nothing that anybody can see.';
}
