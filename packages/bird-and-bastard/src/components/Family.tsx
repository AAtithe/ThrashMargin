/** The family, beside the manor in one panel: who heads the house, what he is worth to it, who comes after, and who came before. */
import { Button } from '../lib/Kit';
import { SCHOOLS, TRAITS, headOf, heirOf, schoolRefusal } from '../sim/family';
import { money } from '../sim/money';
import { yearOf } from '../sim/rules';
import type { Family, GameAction, GameState, Person, School } from '../sim/types';

const he = (p: Person) => (p.sex === 'm' ? 'He' : 'She');
const his = (p: Person) => (p.sex === 'm' ? 'his' : 'her');
/** From when a child may be schooled, and until when. */
const SCHOOL_FROM = 12;
const SCHOOL_TO = 20;
const COUNT = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
/** Which of the name a head is, where there has been more than one: fathers and grandsons here are called alike. */
function ofTheName(f: Family, p: Person): string {
  const same = f.heads.map(h => f.people.find(x => x.id === h.id)).filter(x => x?.name === p.name);
  const i = same.findIndex(x => x!.id === p.id);
  return same.length > 1 && i >= 0 ? `the ${COUNT[i] ?? `${i + 1}th`} of the name` : '';
}
export const nameIn = (f: Family, p: Person): string => { const n = ofTheName(f, p); return n ? `${p.name}, ${n}` : p.name; };
const healthWord = (n: number) => (n >= 75 ? 'In good health' : n >= 50 ? 'In fair health' : n >= 25 ? 'Ailing' : 'Near death');

/** The two halves of a panel that has two. */
export function Tabs<T extends string>({ of, at, set, label }: { of: readonly { id: T; name: string; bad?: boolean }[]; at: T; set: (id: T) => void; label: string }) {
  return (
    <div className="bb-tabs" role="group" aria-label={label}>
      {of.map(t => <button key={t.id} type="button" aria-pressed={at === t.id} onClick={() => set(t.id)} data-testid={`tab-${t.id}`}>{t.name}{t.bad && <><i className="bb-lamp" data-tone="bad" aria-hidden="true" /><span className="kit-sr-only">, wants looking at</span></>}</button>)}
    </div>
  );
}

/** Whether the family wants a word: nobody to come after a head who is old or ailing. */
export function familyWants(s: GameState): boolean {
  const head = headOf(s);
  return !!s.family && !!head && !heirOf(s) && (yearOf(s.tick) - head.born >= 40 || s.family.health < 50);
}

/** The school a man has been to, or is at, as it tells today: a head gives all of what he learned, an heir half of it once he is home. */
function Schooled({ state: s, p, head }: { state: GameState; p: Person; head: boolean }) {
  const k = SCHOOLS[p.school!];
  const away = p.home && p.home > s.tick;
  return <li><b>{away ? `At school, in ${k.label.toLowerCase()}, until ${yearOf(p.home!)}` : `Schooled in ${k.label.toLowerCase()}`}</b><span>{k.does}{head ? '' : ` ${k.waits}`}</span></li>;
}
function Traits({ state: s, p, head = false }: { state: GameState; p: Person; head?: boolean }) {
  const all = p.traits.map(id => TRAITS.find(t => t.id === id)).filter(t => t !== undefined);
  if (!all.length && !p.school) return null;
  return (
    <ul className="bb-traits">
      {all.map(t => <li key={t.id}><b>{t.name}</b><span>{t.does}</span></li>)}
      {p.school && <Schooled state={s} p={p} head={head} />}
    </ul>
  );
}

/** What somebody is to the head. */
function kinTo(p: Person, head: Person): string {
  const m = p.sex === 'm';
  if (p.of === head.id) return m ? 'son' : 'daughter';
  if (p.of && p.of === head.of) return m ? 'brother' : 'sister';
  return m ? 'a kinsman' : 'a kinswoman';
}
const taught = (s: GameState, p: Person) => { const age = yearOf(s.tick) - p.born; return !p.school && age >= SCHOOL_FROM && age <= SCHOOL_TO; };
/** The choice of a schooling, while there is one to make: what each is worth and what it costs. */
function Schools({ state: s, p, act, first, waits }: { /** He is the heir, and gives something while he waits. */ waits: boolean; state: GameState; p: Person; act: (a: GameAction) => void; /** Laid out, and not folded. */ first: boolean }) {
  const schools = Object.keys(SCHOOLS) as School[];
  const no = schools.map(k => schoolRefusal(s, p.id, k));
  return (
    <details className="bb-schools" open={first || undefined}>
      <summary>Have {p.sex === 'm' ? 'him' : 'her'} schooled</summary>
      <p className="bb-soft">{he(p)} may be schooled once, and in one thing, before {his(p)} twenty-first year, and is away for a year.{waits || p.id === s.family!.head ? '' : ' Only the head and the heir give the house what they have learned.'}</p>
      {schools.map((k, i) => (
        <div key={k}>
          <span><b>{SCHOOLS[k].label}.</b> {SCHOOLS[k].does}{waits ? ` ${SCHOOLS[k].waits}` : ''}</span>
          <Button size="small" disabled={no[i] !== null} disabledReason={no[i] ?? ''} onClick={() => act({ type: 'SCHOOL', person: p.id, school: k })} data-testid={`school-${p.id}-${k}`} aria-label={`School ${p.name} in ${SCHOOLS[k].label.toLowerCase()}, ${money(SCHOOLS[k].cost)}`}>{money(SCHOOLS[k].cost)}</Button>
        </div>
      ))}
    </details>
  );
}

/** One of the house: how old, whom wed to, and what he is like. */
function Kin({ state: s, head, p, act, heir }: { state: GameState; head: Person; p: Person; act: (a: GameAction) => void; heir: boolean }) {
  const age = yearOf(s.tick) - p.born;
  const like = p.traits.map(id => TRAITS.find(t => t.id === id)?.name).filter(Boolean).join(' and ').toLowerCase();
  return (
    <li>
      <p><b>{p.name}</b>, {kinTo(p, head)}, {age < 1 ? 'born this year' : `aged ${age}`}{p.wed ? `, wed to ${p.wed.to} in ${yearOf(p.wed.at)}` : ''}.{heir ? ' The heir.' : ''}{!heir && like ? ` ${like.charAt(0).toUpperCase()}${like.slice(1)}.` : ''}{!heir && p.school ? ` Schooled in ${SCHOOLS[p.school].label.toLowerCase()}.` : ''}</p>
      {heir && <Traits state={s} p={p} />}
      {!p.school && age < SCHOOL_FROM && <p className="bb-soft">Old enough to be schooled in {p.born + SCHOOL_FROM}.</p>}
      {taught(s, p) && <Schools state={s} p={p} act={act} first={heir} waits={heir} />}
    </li>
  );
}

export function FamilyPanel({ state: s, act }: { state: GameState; act: (a: GameAction) => void }) {
  const f = s.family!;
  const head = headOf(s);
  const heir = heirOf(s);
  const year = yearOf(s.tick);
  if (!head) return <p>Nobody heads the house just now.</p>;
  const since = f.heads[f.heads.length - 1];
  // Brothers, sisters and children of the house who are living, the heir first and then the eldest.
  const kin = f.people.filter(p => !p.died && p.id !== head.id).sort((a, b) => Number(b.id === heir?.id) - Number(a.id === heir?.id) || a.born - b.born);
  const past = f.heads.filter(h => h.to).reverse();
  const old = year - head.born;
  return (
    <div data-testid="family">
      <h2>{nameIn(f, head)}</h2>
      <p>Head of the house since {since.from}. Born in {head.born}, and now {old}. {head.wed ? `Wed to ${head.wed.to} in ${yearOf(head.wed.at)}.` : 'Not married.'}</p>
      <div className="bb-meter" role="img" aria-label={`Health ${f.health} of 100`} data-low={f.health < 50 ? '' : undefined}><i style={{ width: `${f.health}%` }} /></div>
      <p className="bb-soft">{healthWord(f.health)}: {f.health} of 100. It falls with age.</p>
      {f.ward && year < f.ward.until && (
        <div className="bb-callout" data-testid="ward">
          <h3>A ward until {f.ward.until}</h3>
          <p>{head.name} is under age. Hudleston of Millom has the keeping of {head.sex === 'm' ? 'him' : 'her'}, and takes a share of the silver rents until then. The wardship itself cost {money(f.ward.paid)}. What {head.sex === 'm' ? 'he' : 'she'} is good at counts for nothing until then.</p>
        </div>
      )}
      <div className="bb-callout" data-bad={heir ? undefined : ''} data-testid="heir">
        <h3>{heir ? `The heir is ${heir.name}` : 'There is no heir'}</h3>
        {heir ? <p>{he(heir)} would head the house if {head.name} died today{year - heir.born < 21 ? `, and would be a ward until ${heir.born + 21}` : ''}.</p>
          : <p>If {head.name} died today the house would pass to a cousin{s.realm ? ', at a loss of standing and of every neighbour’s favour' : ''}, and there would be a fine to pay.</p>}
      </div>
      {f.ward && year < f.ward.until && (head.traits.length > 0 || head.school) && <h3>What {head.sex === 'm' ? 'he' : 'she'} will be, once of age</h3>}
      <Traits state={s} p={head} head />
      {f.ward && taught(s, head) && <Schools state={s} p={head} act={act} first waits={false} />}
      {kin.length > 0 && <><h3>The family</h3><ul className="bb-kin">{kin.map(p => <Kin key={p.id} state={s} head={head} heir={p.id === heir?.id} p={p} act={act} />)}</ul></>}
      {past.length > 0 && (
        <>
          <h3>Heads of the house before</h3>
          <ul className="bb-lines">{past.map(h => <li key={h.id}><b>{h.from} to {h.to}</b> {f.people.find(p => p.id === h.id)?.name ?? 'One whose name is lost'}, died {h.end}.</li>)}</ul>
        </>
      )}
    </div>
  );
}
