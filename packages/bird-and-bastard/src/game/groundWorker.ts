/// <reference lib="webworker" />
/** Paints off the page's own thread, so the clock and the hand never wait for it. What it can paint is in work.ts. */
import { can, doJob, gifts, lend, type Job } from './work';

const post = (m: unknown, give: Transferable[] = []) => (self as unknown as Worker).postMessage(m, give);
self.onmessage = async (e: MessageEvent<{ id: string; job: Job } | { lend: Parameters<typeof lend> }>) => {
  if ('lend' in e.data) { lend(...e.data.lend); return; }
  const { id, job } = e.data;
  const start = performance.now();
  try {
    await doJob(job, d => post({ id, done: d, ms: performance.now() - start }, gifts(d)));
  } catch (err) { console.error(err); post({ id, done: null, ms: 0 }); }
};
post({ hello: can() });
