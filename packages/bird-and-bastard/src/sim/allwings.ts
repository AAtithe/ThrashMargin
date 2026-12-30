/** Every wing fitted (wings.ts), for whatever runs the engine and has no first load to think of: the harness, the scripts, a server, a worker. Import it first. */
import * as field from './fieldwing';
import * as rivals from './rivalswing';
import * as story from './storywing';
import { fit } from './wings';

fit('field', field);
fit('rivals', rivals);
fit('story', story);
