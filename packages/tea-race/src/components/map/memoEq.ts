/**
 * Props comparison for the chart's memoised marks: equal when every prop is identical, or is an
 * array or plain object whose own entries are each identical (one level down). Callers build small
 * arrays and flag objects afresh each render (a ship's cargo, a fort's flags), so plain `memo`
 * would re-render every mark on every pan frame. Functions are compared by identity: pass stable
 * ones (see MapView's `shipClick`).
 */
export function propsEqual<T extends object>(a: T, b: T): boolean {
  const ka = Object.keys(a) as (keyof T)[];
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    const x = a[k] as unknown;
    const y = b[k] as unknown;
    if (x === y) continue;
    if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length || x.some((v, i) => v !== y[i])) return false;
      continue;
    }
    if (x && y && typeof x === 'object' && typeof y === 'object' && Object.getPrototypeOf(x) === Object.prototype && Object.getPrototypeOf(y) === Object.prototype) {
      const xo = x as Record<string, unknown>;
      const yo = y as Record<string, unknown>;
      const kx = Object.keys(xo);
      if (kx.length !== Object.keys(yo).length || kx.some(j => xo[j] !== yo[j])) return false;
      continue;
    }
    return false;
  }
  return true;
}
