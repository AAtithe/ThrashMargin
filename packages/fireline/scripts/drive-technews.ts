/**
 * The Tech tree button's news and the advisor's research (fireline-heroes-design.md, section 6, U2.2
 * and U2.4). Its sections run inside scripts/drive.ts.
 *
 * The button lights for a kind newly buildable, research newly on offer and the Lab falling idle, and
 * clears when the tree is opened, a tab is seen, an item is queued or research starts. Those rules are
 * the pure functions in src/game/techNews.ts, tested here on their own and on real battle states. The
 * advisor (src/game/buildPlan.ts) now also suggests research, so "Research ready" has an item to point at.
 */
import { processAction } from '../src/sim/actions';
import { addBuilding, addUnit, createInitialState } from '../src/sim/state';
import { startOf } from '../src/sim/sides';
import { UPGRADES, type BuildingKind, type UpgradeId } from '../src/sim/rules';
import type { GameState } from '../src/sim/types';
import { advise, researchPick } from '../src/game/buildPlan';
import {
  NO_NEWS,
  addFlag,
  addUnlocks,
  clearNews,
  newestNews,
  newsLabel,
  newsQueued,
  newsSentence,
  researchNews,
  researchSeen,
  researchStarted,
  seeNewsTab,
} from '../src/game/techNews';

type Ok = (cond: unknown, what: string) => void;

function base(mode: 'classic' | 'lines' = 'classic'): GameState {
  const s = createInitialState('technews', 'Tech news', { seed: 'technews', createdAt: 0, setup: { tech: 'advanced', map: 'plains', research: mode, credits: 20000 } });
  const o = startOf(s, 0);
  const dx = o.x < s.mapW / 2 ? 1 : -1;
  (['power', 'power', 'power', 'refinery', 'barracks', 'factory'] as BuildingKind[]).forEach((k, i) =>
    addBuilding(s, 0, k, Math.round(o.x + dx * (4 + 4 * (i % 3))), Math.round(o.y + 4 + 4 * Math.floor(i / 3)), -100),
  );
  // As many haulers as refineries, so the advisor's hauler tip is quiet.
  while (s.units.filter(u => u.owner === 0 && u.kind === 'hauler').length < s.buildings.filter(b => b.owner === 0 && b.kind === 'refinery').length) addUnit(s, 0, 'hauler', o.x, o.y - 3);
  return s;
}

function newsRules(ok: Ok): void {
  ok(newsLabel(NO_NEWS) === null, 'nothing new: the button rests');
  let n = addUnlocks(NO_NEWS, [{ kind: 'tank', tab: 'vehicle', name: 'Tank' }]);
  ok(newsLabel(n) === 'New: Tank', `one unlock reads "New: Tank" (${newsLabel(n)})`);
  n = addUnlocks(n, [
    { kind: 'medic', tab: 'infantry', name: 'Medic' },
    { kind: 'rocketeer', tab: 'infantry', name: 'Rocketeer' },
    { kind: 'buggy', tab: 'vehicle', name: 'Buggy' },
  ]);
  ok(newsLabel(n) === 'New: Medic, Rocketeer +2', `four read the newest batch first, in list order, the rest counted (${newsLabel(n)})`);
  ok(newsSentence(n) === 'New: Medic, Rocketeer, Buggy and Tank.', `the label and live region list them all (${newsSentence(n)})`);
  ok(newestNews(n)?.kind === 'medic', 'the newest item leads the latest batch');
  ok(addUnlocks(n, []) === n, 'no unlocks: the same record');
  ok(addUnlocks(n, [{ kind: 'tank', tab: 'vehicle', name: 'Tank' }]).items.filter(i => i.kind === 'tank').length === 1, 'an unlock is listed once');

  const seen = seeNewsTab(n, 'infantry');
  ok(seen.items.every(i => i.tab !== 'infantry') && seen.items.length === 2, "seeing a tab clears that tab's items alone");
  ok(seeNewsTab(seen, 'infantry') === seen, 'seeing it again changes nothing');
  const queued = newsQueued(n, 'tank');
  ok(!queued.items.some(i => i.kind === 'tank') && queued.items.length === 3, 'queuing an item clears it alone');
  ok(newsQueued(queued, 'tank') === queued, 'queuing what is not news changes nothing');
  ok(clearNews(n).items.length === 0 && newsLabel(clearNews(n)) === null, 'opening the tree clears it all');
  ok(clearNews(NO_NEWS) === NO_NEWS, 'opening an unlit tree changes nothing');

  let r = addFlag(NO_NEWS, 'research-ready');
  ok(newsLabel(r) === 'Research ready', 'a Lab first standing reads "Research ready"');
  r = addFlag(r, 'lab-idle');
  ok(newsLabel(r) === 'Lab idle' && r.items.length === 1, '"Lab idle" replaces "Research ready"');
  ok(newsLabel(addUnlocks(r, [{ kind: 'tank', tab: 'vehicle', name: 'Tank' }])) === 'New: Tank', 'an unlock is said before a research note');
  ok(researchStarted(r).items.length === 0, 'starting research clears "Lab idle"');
  ok(researchStarted(addFlag(NO_NEWS, 'research-ready')).items.length === 0, 'and "Research ready"');
  const both = addUnlocks(r, [{ kind: 'tank', tab: 'vehicle', name: 'Tank' }]);
  ok(researchStarted(both).items.length === 1 && researchStarted(both).items[0].kind === 'tank', 'starting research leaves the unlocks');
  ok(seeNewsTab(r, 'research').items.length === 0, 'seeing the Research tab clears its note');
}

function researchRules(ok: Ok): void {
  for (const mode of ['classic', 'lines'] as const) {
    const s0 = base(mode);
    const seen0 = researchSeen(s0);
    ok(researchNews(seen0, seen0) === null, `${mode}: nothing new between a state and itself (a battle loads quiet)`);
    ok(!seen0.lab && seen0.offer.size === 0, `${mode}: no Lab, nothing on offer`);
    const o = startOf(s0, 0);
    const s1 = JSON.parse(JSON.stringify(s0)) as GameState;
    addBuilding(s1, 0, 'researchlab', Math.round(o.x), Math.round(o.y + 12), -100);
    const seen1 = researchSeen(s1);
    ok(seen1.offer.size > 0, `${mode}: a Lab puts research on offer (${seen1.offer.size})`);
    ok(researchNews(seen0, seen1) === 'research-ready', `${mode}: a Lab first standing lights "Research ready"`);

    const pick = researchPick(s1);
    ok(!!pick, `${mode}: the advisor has an upgrade to suggest`);
    const a = advise(s1, {});
    ok(a?.tab === 'research' && a.kind === pick, `${mode}: with the base built, the advisor suggests research (${a?.tab}:${a?.kind})`);
    ok(!!a && a.reason.includes(UPGRADES[pick!].blurb), `${mode}: and says why`);

    const s2 = processAction(s1, { type: 'research', upgrade: pick! });
    ok(s2 !== s1 && s2.players[0].research?.id === pick, `${mode}: research starts`);
    const seen2 = researchSeen(s2);
    ok(researchNews(seen1, seen2) === null, `${mode}: starting research lights nothing`);
    ok(researchPick(s2) === null && advise(s2, {})?.tab !== 'research', `${mode}: the advisor suggests no research while the Lab works`);

    // The research done: the Lab idle with more on offer.
    const s3 = JSON.parse(JSON.stringify(s2)) as GameState;
    s3.players[0].upgrades = [...(s3.players[0].upgrades ?? []), pick!];
    s3.players[0].research = null;
    const seen3 = researchSeen(s3);
    ok(researchNews(seen2, seen3) === 'lab-idle', `${mode}: research ending with more on offer lights "Lab idle"`);
    ok(!seen3.offer.has(pick!), `${mode}: the upgrade done is off offer`);

    // Nothing more on offer: research ending lights nothing.
    const s4 = JSON.parse(JSON.stringify(s2)) as GameState;
    s4.players[0].upgrades = Object.keys(UPGRADES) as UpgradeId[];
    s4.players[0].research = null;
    ok(researchNews(seen2, researchSeen(s4)) === null, `${mode}: research ending with nothing on offer lights nothing`);

    // Credits short: still on offer, but the advisor waits.
    const s5 = JSON.parse(JSON.stringify(s1)) as GameState;
    s5.players[0].credits = 0;
    ok(researchSeen(s5).offer.size === seen1.offer.size, `${mode}: short of credits, research stays on offer`);
    ok(researchPick(s5) === null, `${mode}: but the advisor suggests none it cannot pay for`);
  }
  // A battle without a Research Lab allowed: never research news, never research advice.
  const std = createInitialState('technews-std', 'Tech news', { seed: 'technews', createdAt: 0, setup: { tech: 'standard', map: 'plains' } });
  ok(researchSeen(std).offer.size === 0 && researchPick(std) === null, 'standard tech: no research on offer or advised');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Tech tree news: when the button lights and clears', newsRules],
  ['Tech tree news: research on offer and the advisor', researchRules],
];
