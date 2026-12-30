/** A match played from its record and its orders by a program of its own, as another browser would: for the harness. Reads { o, log, until } and prints the fingerprint it comes to. */
import '../src/sim/allwings';
import { readFileSync } from 'node:fs';
import { advanceTo, stateHash } from '../src/sim/lockstep';
import { openingMatch } from '../src/sim/onlineMatch';

const { o, log, until } = JSON.parse(readFileSync(0, 'utf8'));
console.log(stateHash(advanceTo(openingMatch(o, 'm1'), log, until).state));
