/**
 * How much script a new player fetches before the first screen of play: the page, the game screen, and whatever those cannot begin without, compressed.
 * What is fetched later (components/parts.tsx, game/hosted.ts, the workers' own) is not in it. Fails past the budget, and says what is largest.
 *
 *   node scripts/size.mjs            builds in memory and writes nothing (some ten seconds)
 *   node scripts/size.mjs --all      lists every module of it
 */
import { build } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { gzipSync } from 'zlib';

/** Thousands of bytes. dalegarth-design.md, section 13. */
const BUDGET = 400;
/** What the lobby may be, by itself. */
const LOBBY = 75;
/** Never in the first load, whatever the figure says: nobody sees them in a first evening. */
const LATER = ['components/FieldScreen', 'components/March', 'components/LastAccount', 'components/Succession', 'components/Close', 'components/Guard', 'components/Valley', 'components/Manor', 'game/field/', 'game/host.ts', 'game/sound.ts', 'game/voices', 'game/work.ts', 'game/buildings/plans', 'data/eve', 'data/piel', 'components/Piel',
  'sim/rivals.ts', 'sim/rivalsadvice', 'sim/rivalsbargain', 'sim/rivalsclean', 'sim/rivalsland', 'sim/rivalsmind', 'sim/rivalsswap', 'sim/rivalswar', 'sim/online', 'sim/lockstep', 'sim/rivalswing',
  // The wings of the engine (src/sim/wings.ts).
  'sim/battle', 'sim/captain', 'sim/field', 'sim/bosworth', 'sim/host', 'sim/lastaccount', 'sim/questions', 'sim/between', 'sim/storywing', 'sim/piel.ts', 'sim/pielwords', 'sim/pielquestions', 'sim/pielaccount', 'sim/pielwing'];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
const made = await build({ root, logLevel: 'error', build: { write: false, reportCompressedSize: false } });
const chunks = new Map((Array.isArray(made) ? made.flatMap(m => m.output) : made.output).filter(o => o.type === 'chunk').map(c => [c.fileName, c]));
const name = id => path.relative(root, id.replace(/\0/g, '')).replace(/^src\//, '').replace(/.*node_modules\//, 'node_modules/');
const size = c => gzipSync(c.code).length / 1000;
/** A script and all it cannot begin without. */
function needs(c, all = new Set()) { if (c && !all.has(c)) { all.add(c); for (const f of c.imports) needs(chunks.get(f), all); } return all; }
const holding = file => [...chunks.values()].find(c => Object.keys(c.modules).some(m => name(m) === file));

const lobby = needs([...chunks.values()].find(c => c.isEntry));
const play = needs(holding('pages/GameScreen.tsx'), new Set(lobby));
const sum = set => [...set].reduce((n, c) => n + size(c), 0);
const [a, b] = [sum(lobby), sum(play)];
const inside = [...play].flatMap(c => Object.entries(c.modules).map(([id, m]) => [name(id), m.renderedLength])).sort((p, q) => q[1] - p[1]);
const faults = [];
if (b > BUDGET) faults.push(`The first screen of play fetches ${b.toFixed(0)} KB of script, past the ${BUDGET} it may.`);
if (a > LOBBY) faults.push(`The lobby alone fetches ${a.toFixed(0)} KB of script, past the ${LOBBY} it may. Does it import something of src/sim beyond rules.ts?`);
for (const [m, n] of inside) if (n && LATER.some(x => m.startsWith(x))) faults.push(`${m} is in the first load, and belongs in what is fetched later (components/parts.tsx, or a wing of src/sim/wings.ts).`);
console.log(`Rise of The Bird and The Bastard, first load: lobby ${a.toFixed(0)} KB of ${LOBBY}, first screen of play ${b.toFixed(0)} KB of ${BUDGET} (compressed; workers apart)`);
if (faults.length || process.argv.includes('--all')) for (const [m, n] of inside.slice(0, process.argv.includes('--all') ? undefined : 15)) console.log(`  ${(n / 1000).toFixed(1).padStart(7)} KB before it is packed  ${m}`);
for (const f of faults) console.error(`FAILED: ${f}`);
process.exit(faults.length ? 1 : 0);
