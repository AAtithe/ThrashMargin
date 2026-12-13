const pad = (n: number) => String(n).padStart(2, '0');

/** Today in the viewer's own time zone, as YYYY-MM-DD (never toISOString, which is UTC). */
export function todayLocal(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A YYYY-MM-DD date read as a local calendar day. */
export function localDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function fmtDate(s: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }): string {
  return s ? localDate(s).toLocaleDateString('en-GB', opts) : 'No date';
}

const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
export const gbp = (n: number) => money.format(n || 0);

/** An id for a new item: time-ordered, unique enough for one couple, within the plan's id rules. */
export function newId(prefix = ''): string {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
