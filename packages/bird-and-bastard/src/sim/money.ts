/** Silver is kept in whole pence: twelve to the shilling, two hundred and forty to the pound. */
export function money(pence: number): string {
  const n = Math.abs(pence);
  const l = Math.floor(n / 240);
  const s = Math.floor((n % 240) / 12);
  const d = n % 12;
  const parts = [l ? `£${l}` : '', s ? `${s}s` : '', d || (!l && !s) ? `${d}d` : ''].filter(Boolean);
  return `${pence < 0 ? 'less ' : ''}${parts.join(' ')}`;
}
