/** Runs the Grand War harness sections alone (`npx tsx scripts/run-grand.ts [name filter]`): they also run inside `npm run drive`. */
import { sections } from './drive-grand';
const want = process.argv[2];
let pass = 0;
let fail = 0;
const t0 = Date.now();
for (const [name, fn] of sections) {
  if (want && !name.toLowerCase().includes(want.toLowerCase())) continue;
  const before = fail;
  fn((cond: boolean, msg: string) => {
    if (cond) pass++;
    else {
      fail++;
      console.log(`  FAIL ${name}: ${msg}`);
    }
  });
  console.log(`${fail > before ? 'x' : 'ok'} ${name}`);
}
console.log(`${pass} passed, ${fail} failed, ${((Date.now() - t0) / 1000).toFixed(1)}s`);
process.exit(fail ? 1 : 0);
