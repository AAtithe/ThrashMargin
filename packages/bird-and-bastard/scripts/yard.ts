/**
 * What this machine is worth at this moment, for the checks that hold something to a time. Their limits are written for a quiet machine with a current engine; the same work takes
 * twice as long on GitHub's, with an engine of 2023 and every core busy, and a limit that fails there says nothing about the game. So a fixed piece of work of the kind the game does
 * (dales copied object by object, written out and read back) is timed beside each of them, and the limit is stretched by as much as that is slow. It is never drawn in.
 */
/** Milliseconds the piece takes on the quiet machine the limits were measured on. */
const QUIET = 2.2;

type Thing = Record<string, unknown>;
const things: Thing[] = Array.from({ length: 1500 }, (_, i) => {
  const t: Thing = { id: i, kind: ['cottage', 'farm', 'mill', 'quarry'][i % 4], node: i * 37, up: i % 5 > 0, stock: { oats: i % 7, timber: i % 3, stone: 0, bread: i % 11 }, out: [i % 9, i % 4] };
  // Not all of one shape, as a dale's buildings are not.
  if (i % 3 === 0) t.pile = { timber: 2, boards: i % 4 };
  if (i % 4 === 1) t.fields = [i, i + 1, i + 2];
  if (i % 7 === 0) t.crop = 'barley';
  return t;
});
function piece(): number {
  const t = performance.now();
  let all = things;
  for (let k = 0; k < 4; k++) all = all.map(x => ({ ...x, stock: { ...(x.stock as Thing) }, out: (x.out as number[]).slice() }));
  JSON.parse(JSON.stringify(all));
  return performance.now() - t;
}

/** How many times slower than that quiet machine this one is now: never less than 1. The middle of fifteen, for what is timed once is not timed at its best either. */
export function slowness(): number {
  const l = Array.from({ length: 15 }, piece).sort((a, b) => a - b);
  return Math.max(1, l[7] / QUIET);
}
