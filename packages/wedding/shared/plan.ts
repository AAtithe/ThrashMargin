/**
 * The wedding plan: its shape, the edits that change it, and the starting checklist.
 *
 * Pure, and shared by the browser and the server, so both apply an edit exactly the same way.
 * The plan is a set of collections of items keyed by id. Every edit is an operation on one item:
 * put the whole item, or delete it. Two people editing at once therefore never lose each other's
 * work unless they change the same item, and then the later edit wins.
 *
 * The browser sends operations, never the whole plan (PATCH, api/game/index.ts). The server applies
 * them to the stored plan, so an edit made on one phone cannot overwrite an edit made on another.
 *
 * No clock and no randomness here: ids and dates come from the caller.
 */

export const PLAN_VERSION = 1;

export const COLLECTIONS = ['tasks', 'guests', 'budget', 'suppliers', 'events', 'settings', 'spec'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const WHO = ['Both', 'Tom', 'Angelina'] as const;
export const RSVP = ['Awaiting', 'Yes', 'No'] as const;
export const SUPPLIER_STATUS = ['Researching', 'Enquired', 'Visited', 'Quote in', 'Booked', 'Paid in full', 'Not using'] as const;

/** The four events. Keys are stored on guests (`ev`) and as ids in `events`. */
export const EVENTS = [
  { key: 'reg', name: 'Registry wedding', date: '2027-08-13', place: 'London register office', note: 'Target date: confirm with the register office.' },
  { key: 'fri', name: 'Friday night party', date: '2027-08-27', place: 'At home', note: 'Bartenders booked; drink bought in.' },
  { key: 'sat', name: 'The big day', date: '2027-08-28', place: 'The Long Orchard', note: '' },
  { key: 'sun', name: 'Sunday lunch for everybody', date: '2027-08-29', place: 'On the estate', note: 'Monday 30 August is the bank holiday, so guests can travel home then.' },
] as const;
export type EventKey = (typeof EVENTS)[number]['key'];
export const EVENT_KEYS: readonly string[] = EVENTS.map(e => e.key);

export interface Task { t: string; due: string; who: string; done: boolean; notes: string }
export interface Guest { name: string; side: string; n: number; ev: Record<string, boolean>; rsvp: string; diet: string }
/**
 * A budget line. `fd` marks food and drink, which sits outside the budget cap (DEFAULT_CAP: the
 * couple's £20,000 is "before food and drink"). `ev` is the event the money is for, or 'all'.
 */
export interface BudgetLine { cat: string; sup: string; est: number; act: number; paid: number; fd: boolean; ev: string }
/** `cov`: which items of the marquee specification (SPEC_ITEMS) this supplier's quote includes. */
export interface Supplier { name: string; role: string; st: string; contact: string; quote: number; dep: string; notes: string; cov: Record<string, boolean> }
/**
 * An event's details. `lead` is the one person who runs the day: on a private site there is no
 * venue team, so every day needs a named owner. `cap` is the guest cap for the day and `pp` the food
 * and drink target per head in pounds; together they set the food and drink budget for that day.
 */
export interface EventDetail { place: string; time: string; date: string; lead: string; cap: number; pp: number }
/**
 * The marquee specification (collection `spec`, id `marquee`): one written brief every supplier
 * quotes against, so the quotes compare like for like. `need` is keyed by SPEC_ITEMS.
 */
export interface Spec { guests: number; need: Record<string, boolean>; days: string; notes: string }

/** What a marquee quote can include. The tender compares every quote against the ticked ones. */
export const SPEC_ITEMS: readonly { key: string; label: string; std: boolean }[] = [
  { key: 'floor', label: 'Flooring throughout', std: true },
  { key: 'sides', label: 'Wet weather sides', std: true },
  { key: 'heat', label: 'Heating', std: true },
  { key: 'light', label: 'Lighting', std: true },
  { key: 'furn', label: 'Tables and chairs', std: true },
  { key: 'dance', label: 'Dance floor', std: true },
  { key: 'bar', label: 'Bar area', std: true },
  { key: 'sun', label: 'Left up for Sunday lunch', std: true },
  { key: 'crew', label: 'Set-up and clear-down', std: true },
  { key: 'loos', label: 'Toilets', std: false },
  { key: 'power', label: 'Generator or power', std: false },
];
const SPEC_KEYS = SPEC_ITEMS.map(x => x.key);
/** The specification before the couple change it: the standard items ticked, nothing else set. */
export const SPEC_DEFAULT: Spec = {
  guests: 0,
  need: Object.fromEntries(SPEC_ITEMS.map(x => [x.key, x.std])),
  days: 'Up by Thursday 26 August, down on Monday 30 August',
  notes: '',
};
/** A supplier whose role names a marquee takes part in the tender. */
export const isMarquee = (s: Supplier): boolean => /marquee|tent|stretch|sailcloth/i.test(s.role) && s.st !== 'Not using';
/** The tender is not done until this many complete quotes are in. */
export const QUOTES_WANTED = 3;
/** `target` is the budget cap before food and drink; 0 means DEFAULT_CAP. */
export interface Settings { target: number; title: string }

/** The budget before food and drink, until the couple set another figure. */
export const DEFAULT_CAP = 20_000;
export const BUDGET_EVENTS: readonly string[] = ['all', ...EVENTS.map(e => e.key)];

export interface Plan {
  v: number;
  tasks: Record<string, Task>;
  guests: Record<string, Guest>;
  budget: Record<string, BudgetLine>;
  suppliers: Record<string, Supplier>;
  events: Record<string, EventDetail>;
  settings: Record<string, Settings>;
  spec: Record<string, Spec>;
}

export type Op =
  | { op: 'put'; col: Collection; id: string; item: Record<string, unknown> }
  | { op: 'del'; col: Collection; id: string };

export function emptyPlan(): Plan {
  return { v: PLAN_VERSION, tasks: {}, guests: {}, budget: {}, suppliers: {}, events: {}, settings: {}, spec: {} };
}

// Limits, set far above a real wedding (a 400-guest list with every field filled is about 80 KB)
// and well inside the portal's 512 KB per save.
export const MAX_OPS = 200;
export const MAX_ITEMS = 1500;
export const MAX_ITEM_BYTES = 4096;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

export const isId = (raw: unknown): raw is string => typeof raw === 'string' && ID_RE.test(raw);
const isCollection = (raw: unknown): raw is Collection => typeof raw === 'string' && (COLLECTIONS as readonly string[]).includes(raw);
const isPlain = (raw: unknown): raw is Record<string, unknown> => !!raw && typeof raw === 'object' && !Array.isArray(raw);

/** A request's operations, or the reason they are refused. */
export function parseOps(raw: unknown): Op[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return 'At least one change is required';
  if (raw.length > MAX_OPS) return `At most ${MAX_OPS} changes at once`;
  const out: Op[] = [];
  for (const o of raw) {
    if (!isPlain(o) || !isCollection(o.col) || !isId(o.id)) return 'A change names an unknown list or a malformed id';
    if (o.op === 'del') out.push({ op: 'del', col: o.col, id: o.id });
    else if (o.op === 'put') {
      if (!isPlain(o.item)) return 'A change carries no item';
      if (JSON.stringify(o.item).length > MAX_ITEM_BYTES) return 'An item is larger than the planner accepts';
      out.push({ op: 'put', col: o.col, id: o.id, item: o.item });
    } else return 'Unknown change';
  }
  return out;
}

/**
 * The plan after the operations, as a new object. Unchanged collections are shared with the old
 * plan. Returns the same plan object when nothing changed, and null when a collection would pass
 * MAX_ITEMS. Items are cleaned on the way in (cleanItem), so the stored plan is always well formed.
 */
export function applyOps(plan: Plan, ops: readonly Op[]): Plan | null {
  let next: Plan = plan;
  const touched = new Set<Collection>();
  for (const o of ops) {
    const cur = next[o.col] as Record<string, unknown>;
    if (o.op === 'del' && !(o.id in cur)) continue;
    if (!touched.has(o.col)) {
      if (next === plan) next = { ...plan };
      (next as unknown as Record<string, unknown>)[o.col] = { ...cur };
      touched.add(o.col);
    }
    const col = next[o.col] as Record<string, unknown>;
    if (o.op === 'del') delete col[o.id];
    else {
      if (!(o.id in col) && Object.keys(col).length >= MAX_ITEMS) return null;
      col[o.id] = cleanItem(o.col, o.item);
    }
  }
  return next;
}

const str = (v: unknown, max = 300): string => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.max(0, Math.min(10_000_000, Math.round(n * 100) / 100)) : 0;
};
const pick = <T extends readonly string[]>(v: unknown, list: T): T[number] => (list.includes(v as string) ? (v as T[number]) : list[0]);
const date = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const whole = (v: unknown, max: number): number => Math.min(max, Math.round(num(v)));
const flags = (v: unknown, keys: readonly string[]): Record<string, boolean> => {
  const src = isPlain(v) ? v : {};
  return Object.fromEntries(keys.map(k => [k, src[k] === true]));
};

/** An item reduced to the fields its list has, each of the right type. */
export function cleanItem(col: Collection, raw: Record<string, unknown>): Task | Guest | BudgetLine | Supplier | EventDetail | Settings | Spec {
  switch (col) {
    case 'tasks':
      return { t: str(raw.t, 200), due: date(raw.due), who: pick(raw.who, WHO), done: raw.done === true, notes: str(raw.notes, 600) };
    case 'guests': {
      const ev: Record<string, boolean> = {};
      const src = isPlain(raw.ev) ? raw.ev : {};
      for (const k of EVENT_KEYS) ev[k] = src[k] === true;
      return { name: str(raw.name, 120), side: pick(raw.side, WHO), n: Math.max(1, Math.min(20, Math.round(num(raw.n)) || 1)), ev, rsvp: pick(raw.rsvp, RSVP), diet: str(raw.diet, 300) };
    }
    case 'budget':
      return { cat: str(raw.cat, 80), sup: str(raw.sup, 120), est: num(raw.est), act: num(raw.act), paid: num(raw.paid), fd: raw.fd === true, ev: pick(raw.ev, BUDGET_EVENTS) };
    case 'suppliers':
      return { name: str(raw.name, 120), role: str(raw.role, 80), st: pick(raw.st, SUPPLIER_STATUS), contact: str(raw.contact, 300), quote: num(raw.quote), dep: date(raw.dep), notes: str(raw.notes, 1500), cov: flags(raw.cov, SPEC_KEYS) };
    case 'events':
      return { place: str(raw.place, 160), time: str(raw.time, 60), date: date(raw.date), lead: str(raw.lead, 80), cap: whole(raw.cap, 2000), pp: Math.min(num(raw.pp), 1000) };
    case 'settings':
      return { target: num(raw.target), title: str(raw.title, 80) };
    case 'spec':
      return { guests: whole(raw.guests, 2000), need: flags(raw.need, SPEC_KEYS), days: str(raw.days, 160), notes: str(raw.notes, 1500) };
  }
}

/** A stored or received plan as a well-formed Plan. Anything unreadable becomes an empty list. */
export function normalisePlan(raw: unknown): Plan {
  const out = emptyPlan();
  if (!isPlain(raw)) return out;
  for (const col of COLLECTIONS) {
    const src = raw[col];
    if (!isPlain(src)) continue;
    const dest = out[col] as Record<string, unknown>;
    for (const [id, item] of Object.entries(src)) if (isId(id) && isPlain(item)) dest[id] = cleanItem(col, item);
  }
  return out;
}

/** The operation that undoes `op`, given the plan before it was applied. */
export function inverseOf(plan: Plan, op: Op): Op {
  const prev = (plan[op.col] as Record<string, unknown>)[op.id];
  return prev ? { op: 'put', col: op.col, id: op.id, item: prev as Record<string, unknown> } : { op: 'del', col: op.col, id: op.id };
}

// ---------------------------------------------------------------------------------------------
// The recommended checklist, dated back from the four events. Loaded on request, never on its own.

export const PLAN_TEMPLATE: readonly [due: string, title: string, notes: string][] = [
  ['2026-12-20', 'Agree the budget ceiling and who is contributing what', 'Set it before the first quote. Hold back 10 percent as contingency.'],
  ['2026-12-20', 'Set a guest cap and a food and drink cost per head for each day', 'On the Budget tab. Set both before any caterer quotes: the per-head figure is the one to watch every week. Saturday sets the marquee size. London ceremony rooms are small, often 30 to 60.'],
  ['2027-01-08', 'Call London register offices about Friday 13 or Saturday 14 August', 'Ask ceremony room capacity, fees and when that date opens for booking.'],
  ['2027-01-15', 'Write the marquee specification, then get three quotes against it', 'On the Suppliers tab. Send every supplier the same brief: guests, flooring, sides, heating, lighting, furniture, Sunday, set-up and clear-down days. August bank holiday stock goes early.'],
  ['2027-01-31', 'Site visit with the marquee suppliers, and name who runs each day', 'Ground level, vehicle access, power, water, toilets, parking and neighbours. There is no venue team on a private site: put one name against each day on the Overview.'],
  ['2027-02-15', 'Book the marquee and pay the deposit', 'Read the cancellation, weather and damage terms. Check the estate insurance covers a private event of this size, or buy event cover.'],
  ['2027-02-15', 'Book the London registry date', 'Book as soon as the date is open.'],
  ['2027-02-28', 'Ask your friend to lead the Lakes ceremony', 'The legal marriage is in London, so this ceremony needs no registrar. Agree the running order and the words with them early.'],
  ['2027-02-28', 'Block-book guest accommodation near the estate', 'Beds on the August bank holiday sell out early. Agree a release date for unclaimed rooms.'],
  ['2027-03-07', 'Send save the dates', 'Give all three Lakes days and, for those invited, the London date.'],
  ['2027-03-15', 'Book photographer, and video if wanted', 'Agree whether Friday and Sunday are covered or Saturday only.'],
  ['2027-03-15', 'Book band or DJ for Saturday night', ''],
  ['2027-03-31', 'Plan the Friday party at home and book bartenders', 'Agree hours, how many staff, glass hire, ice, and who buys the drink.'],
  ['2027-03-31', 'Decide the Sunday lunch format', 'Long tables, barbecue by the lake or a pub takeover. Keep it relaxed; people will be tired.'],
  ['2027-03-31', 'Order the dress and outfits', 'Made to order takes about six months including alterations.'],
  ['2027-04-15', 'Book the caterer for Saturday and Sunday', 'With no venue kitchen, the caterer brings a field kitchen: confirm the power and water it needs.'],
  ['2027-04-15', 'Book florist', ''],
  ['2027-04-30', 'Book hair and make-up', 'Trial in June.'],
  ['2027-04-30', 'Book guest transport', 'Coaches from stays and from Windermere or Oxenholme stations. Lakes roads are slow on bank holiday weekends.'],
  ['2027-04-30', 'Wedding website: schedule, travel, rooms, RSVP', ''],
  ['2027-05-15', 'Give notice of marriage at your local register office', 'Both of you, in person, by appointment, in the district where you have lived for at least 7 days. Bring passport and proof of address. Notice must be at least 28 clear days before the ceremony and lasts 12 months.'],
  ['2027-05-31', 'Send invitations, RSVP by 9 July', ''],
  ['2027-06-15', 'Menu tasting for Saturday and Sunday', ''],
  ['2027-06-15', 'Buy the rings', ''],
  ['2027-06-30', 'Wet weather plan for every outdoor element', ''],
  ['2027-07-09', 'RSVP deadline: chase the stragglers', ''],
  ['2027-07-15', 'Absolute last day to give notice for 13 August', '28 clear days. Appointments fill up; do not plan to use this.'],
  ['2027-07-23', 'Final numbers and dietary list to the caterer and marquee supplier', ''],
  ['2027-07-30', 'Seating plan and run sheet for each day', ''],
  ['2027-08-06', 'Final supplier payments and confirmations', ''],
  ['2027-08-13', 'Registry wedding, London', ''],
  ['2027-08-27', 'Friday night party', ''],
  ['2027-08-28', 'The big day', ''],
  ['2027-08-29', 'Sunday lunch for everybody', ''],
  ['2027-09-30', 'Thank-you notes and supplier reviews', ''],
];

/**
 * The starting budget: a split of the £20,000 before food and drink, plus food and drink lines
 * outside it with no figure, since those follow the guest numbers and the caterer's quote. The split
 * is a starting point to replace with real quotes, not a price list. Its lines sum to DEFAULT_CAP.
 */
export const BUDGET_TEMPLATE: readonly { cat: string; est: number; ev: string; fd?: boolean }[] = [
  { cat: 'The Long Orchard: marquee and flooring', est: 6500, ev: 'sat' },
  { cat: 'The Long Orchard: toilets, power and lighting', est: 1500, ev: 'sat' },
  { cat: 'Friday party at home: bartenders', est: 800, ev: 'fri' },
  { cat: 'Sunday lunch: furniture and set-up', est: 300, ev: 'sun' },
  { cat: 'London registry: ceremony and certificates', est: 600, ev: 'reg' },
  { cat: 'Celebrant (a friend): thank-you gift', est: 150, ev: 'sat' },
  { cat: 'Photography', est: 2000, ev: 'sat' },
  { cat: 'Band or DJ', est: 1800, ev: 'sat' },
  { cat: 'Flowers and styling', est: 1200, ev: 'sat' },
  { cat: 'Outfits', est: 1200, ev: 'all' },
  { cat: 'Hair and make-up', est: 500, ev: 'sat' },
  { cat: 'Rings', est: 600, ev: 'all' },
  { cat: 'Stationery and website', est: 300, ev: 'all' },
  { cat: 'Guest transport', est: 550, ev: 'all' },
  { cat: 'Contingency', est: 2000, ev: 'all' },
  { cat: 'Saturday wedding breakfast', est: 0, ev: 'sat', fd: true },
  { cat: 'Saturday drinks: reception, wine, toast and bar', est: 0, ev: 'sat', fd: true },
  { cat: 'Saturday evening food', est: 0, ev: 'sat', fd: true },
  { cat: 'Friday party food and drink', est: 0, ev: 'fri', fd: true },
  { cat: 'Sunday lunch food and drink', est: 0, ev: 'sun', fd: true },
  { cat: 'London registry celebration meal', est: 0, ev: 'reg', fd: true },
];

/** The operations that load the recommended checklist. Fixed ids, so loading twice adds nothing twice. */
export function templateTaskOps(): Op[] {
  return PLAN_TEMPLATE.map(([due, t, notes], i) => ({
    op: 'put', col: 'tasks', id: `plan-${String(i).padStart(2, '0')}`, item: { t, due, notes, who: 'Both', done: false },
  }));
}

export function templateBudgetOps(): Op[] {
  return BUDGET_TEMPLATE.map((b, i) => ({
    op: 'put', col: 'budget', id: `line-${String(i).padStart(2, '0')}`,
    item: { cat: b.cat, sup: '', est: b.est, act: 0, paid: 0, fd: b.fd === true, ev: b.ev },
  }));
}

// ---------------------------------------------------------------------------------------------
// Figures the screens show, kept here so the harness checks the same sums the page shows.

export const people = (gs: Guest[]): number => gs.reduce((s, g) => s + g.n, 0);

export function headcounts(plan: Plan): Record<string, { invited: number; yes: number }> {
  const gs = Object.values(plan.guests);
  const out: Record<string, { invited: number; yes: number }> = {};
  for (const k of EVENT_KEYS) {
    const inv = gs.filter(g => g.ev[k]);
    out[k] = { invited: people(inv), yes: people(inv.filter(g => g.rsvp === 'Yes')) };
  }
  return out;
}

export interface MoneySums { est: number; act: number; paid: number }
const sums = (b: BudgetLine[]): MoneySums => {
  const r = (n: number) => Math.round(n * 100) / 100;
  return { est: r(b.reduce((s, x) => s + x.est, 0)), act: r(b.reduce((s, x) => s + x.act, 0)), paid: r(b.reduce((s, x) => s + x.paid, 0)) };
};

/**
 * The budget as the screens show it. `capped` is everything but food and drink, held against the cap;
 * `fd` is food and drink, outside it; `all` both. `expected` is the best figure for a line: its quote
 * or actual once there is one, its estimate until then. `byEvent` is the capped spend per event.
 */
export function budgetTotals(plan: Plan) {
  const lines = Object.values(plan.budget);
  const capped = lines.filter(x => !x.fd);
  const fd = lines.filter(x => x.fd);
  const expected = (b: BudgetLine[]) => Math.round(b.reduce((s, x) => s + (x.act || x.est), 0) * 100) / 100;
  const cap = plan.settings.main?.target || DEFAULT_CAP;
  const byEvent: Record<string, number> = {};
  for (const k of BUDGET_EVENTS) byEvent[k] = expected(capped.filter(x => x.ev === k));
  return {
    cap,
    capped: { ...sums(capped), expected: expected(capped) },
    fd: { ...sums(fd), expected: expected(fd) },
    all: { ...sums(lines), expected: expected(lines) },
    /** Left under the cap on the best figures: negative means over. */
    left: Math.round((cap - expected(capped)) * 100) / 100,
    byEvent,
  };
}

/**
 * Food and drink against its targets, per day. `basis` is the people the day is costed for: the
 * guest cap once set, the invited headcount until then. `target` is cap times target per head;
 * `perHead` the day's food and drink (quote or estimate) over the basis. Lines tagged to the whole
 * wedding are not in any day. `status`: 'unset' (no target per head or nobody to cost), 'over' or 'ok'.
 */
export function foodPerHead(plan: Plan) {
  const heads = headcounts(plan);
  const fd = Object.values(plan.budget).filter(x => x.fd);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const out: Record<string, { cap: number; pp: number; invited: number; yes: number; basis: number; target: number; expected: number; perHead: number; overCap: boolean; status: 'unset' | 'over' | 'ok' }> = {};
  for (const k of EVENT_KEYS) {
    const d = plan.events[k];
    const cap = d?.cap ?? 0;
    const pp = d?.pp ?? 0;
    const basis = cap || heads[k].invited;
    const expected = r2(fd.filter(x => x.ev === k).reduce((s, x) => s + (x.act || x.est), 0));
    const perHead = basis ? r2(expected / basis) : 0;
    out[k] = {
      cap, pp, invited: heads[k].invited, yes: heads[k].yes, basis, target: r2(cap * pp), expected, perHead,
      overCap: cap > 0 && heads[k].invited > cap,
      status: !pp || !basis ? 'unset' : perHead > pp ? 'over' : 'ok',
    };
  }
  return out;
}

/**
 * The marquee tender: every marquee supplier's quote against the one specification. `gaps` are the
 * items the specification needs that the quote leaves out; a quote is complete with a figure and no
 * gaps. `best` is the lowest complete quote. Done once QUOTES_WANTED complete quotes are in.
 */
export function tender(plan: Plan) {
  const spec = plan.spec.marquee ?? SPEC_DEFAULT;
  const needed = SPEC_ITEMS.filter(x => spec.need[x.key]).map(x => x.key);
  const quotes = Object.entries(plan.suppliers)
    .filter(([, s]) => isMarquee(s))
    .map(([id, s]) => {
      const gaps = needed.filter(k => !s.cov[k]);
      return { id, name: s.name, quote: s.quote, st: s.st, gaps, complete: s.quote > 0 && gaps.length === 0 };
    })
    .sort((a, b) => (a.quote || Infinity) - (b.quote || Infinity) || a.name.localeCompare(b.name));
  const complete = quotes.filter(q => q.complete);
  return { spec, needed, quotes, complete: complete.length, best: complete[0]?.id ?? '', done: complete.length >= QUOTES_WANTED };
}

/** The days nobody has been named to run. */
export const unownedDays = (plan: Plan): string[] => EVENT_KEYS.filter(k => !plan.events[k]?.lead.trim());

/** Whole days from `today` to `day`, both YYYY-MM-DD, calendar days, no time zone involved. */
export function daysBetween(today: string, day: string): number {
  const ms = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(day) - ms(today)) / 86_400_000);
}
