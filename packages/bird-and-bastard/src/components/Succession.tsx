/** The head of the house is dead, and another follows him: told once, by itself, with what the house loses by it and what it gains. */
import { useDialog } from './dialog';
import { nameIn } from './Family';
import { Button } from '../lib/Kit';
import { SCHOOLS, TRAITS, heirOf } from '../sim/family';
import { money } from '../sim/money';
import { yearOf } from '../sim/rules';
import type { GameState, Person } from '../sim/types';

const KEY = 'bird_heads';
function kept(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
/** How many heads there have been that the player knows of. Where this device has kept no count, a man who has headed the house for a year is no news. */
export function headsRead(s: GameState): number {
  if (!s.family) return 0;
  const n = s.family.heads.length;
  const had = kept()[s.id];
  if (typeof had === 'number' && had >= 1 && had <= n) return had;
  return n > 1 && s.family.heads[n - 1].from === yearOf(s.tick) ? n - 1 : n;
}
export function readHeads(id: string, n: number): void {
  const all = kept();
  delete all[id];
  try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries([...Object.entries(all), [id, n]].slice(-60)))); } catch { /* private mode: it may be told again on opening the dale */ }
}

/** What a man is worth to the house while he heads it. */
const gifts = (p: Person) => [
  ...p.traits.map(id => TRAITS.find(t => t.id === id)).filter(t => t !== undefined).map(t => ({ name: t.name, does: t.does })),
  ...(p.school ? [{ name: `Schooled in ${SCHOOLS[p.school].label.toLowerCase()}`, does: SCHOOLS[p.school].does }] : []),
];
function Gifts({ p, title, none }: { p: Person; title: string; none: string }) {
  const l = gifts(p);
  return (
    <section>
      <h3>{title}</h3>
      {l.length ? <ul className="bb-gifts">{l.map(g => <li key={g.name}><b>{g.name}</b><span>{g.does}</span></li>)}</ul> : <p>{none}</p>}
    </section>
  );
}

/** What the new man was to the old. */
function kin(s: GameState, p: Person, old: Person): string {
  const m = p.sex === 'm';
  const his = old.sex === 'm' ? 'his' : 'her';
  if (p.of === old.id) return `${his} ${m ? 'son' : 'daughter'}`;
  if (p.of && s.family!.people.find(x => x.id === p.of)?.of === old.id) return `${his} ${m ? 'grandson' : 'granddaughter'}`;
  if (p.of && p.of === old.of) return `${his} ${m ? 'brother' : 'sister'}`;
  return p.of ? `${his} nearest kin` : 'a cousin';
}

export function Succession({ state: s, at, close, family }: { state: GameState; /** How many heads the player knew of: the next is told. */ at: number; close: () => void; family: () => void }) {
  const box = useDialog<HTMLElement>();
  const f = s.family!;
  const [was, is] = [f.heads[at - 1], f.heads[at]];
  const old = f.people.find(p => p.id === was?.id);
  const now = f.people.find(p => p.id === is?.id);
  if (!old || !now) return null;
  const age = is.from - now.born;
  const him = now.sex === 'm' ? 'him' : 'her';
  const cousin = now.of === 0;
  const last = at === f.heads.length - 1;
  const ward = last && f.ward ? f.ward : null;
  const heir = heirOf(s);
  const long = was.to - was.from;
  return (
    <div className="bb-over">
      <section ref={box} className="bb-paper bb-leaf bb-death" role="dialog" aria-modal="true" aria-labelledby="death-title" data-testid="succession">
        <h2 id="death-title">{old.name} is dead</h2>
        <p className="bb-leaf-when">Lady Day, {was.to}</p>
        <div className="bb-prose">
          <p>{nameIn(f, old)}{nameIn(f, old).includes(',') ? ',' : ''} died {was.end}, at {was.to - old.born}. {old.sex === 'm' ? 'He' : 'She'} had headed the house {long < 1 ? 'less than a year' : long === 1 ? 'for a year' : `for ${long} years`}.</p>
          <p><b>{nameIn(f, now)}</b>, {kin(s, now, old)}, heads it now, at {age}.{last ? heir ? ` The heir is ${heir.name}, aged ${is.from - heir.born}.` : ` There is nobody to follow ${him} yet.` : ''}</p>
          {cousin && <p>There was no heir. The house has gone to a man the neighbours do not know{s.realm ? ', and your standing and every neighbour’s favour are the less for it' : ''}.{is.cost ? ` The fine was ${money(is.cost - (ward?.paid ?? 0))}.` : ''}</p>}
          {ward && <p>{now.sex === 'm' ? 'He' : 'She'} is under age, and a ward until {ward.until}. The wardship cost {money(ward.paid)}, and Hudleston of Millom takes a share of the silver rents until then. What {now.name} is good at counts for nothing before that.</p>}
        </div>
        <div className="bb-leaf-two">
          <Gifts p={old} title={`Gone with ${old.name}`} none="Nothing that anybody could name." />
          <Gifts p={now} title={ward ? `${now.name}, from ${ward.until}` : `${now.name}, from today`} none="Nothing in particular, yet." />
        </div>
        <div className="bb-leaf-foot">
          <div className="bb-row">
            <Button tone="primary" onClick={close} data-testid="succession-close">Go on</Button>
            {s.status === 'active' && <Button onClick={family} data-testid="succession-family">See the family</Button>}
          </div>
        </div>
      </section>
    </div>
  );
}
