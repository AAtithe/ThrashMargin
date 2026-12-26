/**
 * Hero talents (2026-12-10; rules.ts HERO_TALENTS): two tiers per hero, one pick each, chosen in the
 * campaign's Heroes panel and carried into every mission. A hero without talents is exactly the hero
 * it was before; each pick does what its card says and nothing else.
 */
import { abilityCooldown, hasTalent, heroDamageMul, placeHeroes } from '../src/sim/mission';
import { HERO_KINDS, HERO_LEVEL_XP, HERO_TALENTS, TALENT_COOLDOWN_MUL, TALENT_DAMAGE_MUL, TALENT_HP_MUL, TALENT_LEVELS, TALENT_REGEN_PER_SECOND, TICKS_PER_SECOND, COMMANDO_SATCHELS, talentEffects, type HeroKind, DEFAULT_SETUP } from '../src/sim/rules';
import { createInitialState } from '../src/sim/state';
import { satchelsMax } from '../src/sim/commandos';
import { step } from '../src/sim/tick';
import { chooseTalent, missionContext, newCampaign, talentProblem } from '../src/campaign/progression';
import { migrateCampaignSave, newCampaignSave } from '../src/campaign/save';
import { MISSIONS } from '../src/campaign/missions';
import type { CampaignState } from '../src/campaign/types';

type Ok = (cond: unknown, what: string) => void;

function board() {
  return createInitialState('tl', 'tl', { difficulty: 'normal', seed: 'talents-1', createdAt: 0, setup: { ...DEFAULT_SETUP, heroes: true } });
}

function one(kind: HeroKind, talents?: string, xp = 0) {
  const s = board();
  const [u] = placeHeroes(s, 0, [{ kind, xp, wounded: false, talents }], 20, 20);
  return { s, u };
}

function engine(ok: Ok): void {
  ok(talentEffects('spy', undefined).length === 0, 'no talents: no effects');
  ok(talentEffects('spy', '--').length === 0, "'--': no effects");
  ok(talentEffects('spy', 'zz').length === 0, 'junk: no effects');
  for (const kind of HERO_KINDS) {
    const tiers = HERO_TALENTS[kind];
    ok(tiers.length === 2 && tiers.every(t => t.length === 2), `${kind}: two tiers of two`);
    ok(JSON.stringify(talentEffects(kind, 'ab')) === JSON.stringify([tiers[0][0].effect, tiers[1][1].effect]), `${kind}: 'ab' reads both tiers`);
    const base = one(kind);
    ok(base.u && base.u.hero && base.u.hero.talents === undefined, `${kind}: no talents leaves the hero bare`);
    ok(base.u && base.u.hero && !('talents' in base.u.hero), `${kind}: no talents key at all`);
    const junk = one(kind, 'xy');
    ok(junk.u.hero!.talents === undefined && junk.u.hp === base.u.hp, `${kind}: junk talents are ignored`);
    const hp = one(kind, 'a-');
    ok(hasTalent(hp.u, 'hp') && hp.u.hp === Math.max(1, Math.round(base.u.hp * TALENT_HP_MUL)), `${kind}: hp talent adds ${Math.round((TALENT_HP_MUL - 1) * 100)}% health (${base.u.hp} to ${hp.u.hp})`);
    const level = base.u.hero!.level;
    ok(abilityCooldown(kind, level, 'b-') === Math.round(abilityCooldown(kind, level) * TALENT_COOLDOWN_MUL) || Math.abs(abilityCooldown(kind, level, 'b-') - abilityCooldown(kind, level) * TALENT_COOLDOWN_MUL) <= 1, `${kind}: cooldown talent shortens the ability`);
    ok(abilityCooldown(kind, level, 'a-') === abilityCooldown(kind, level), `${kind}: hp talent leaves the cooldown`);
    const dmg = one(kind, '-a');
    // The Commando's second tier is Extra satchel (commandos.ts, C7): one more satchel, no more damage.
    if (kind === 'commando') {
      ok(heroDamageMul(dmg.u) === heroDamageMul(base.u) && satchelsMax(dmg.u) === COMMANDO_SATCHELS + 1 && satchelsMax(base.u) === COMMANDO_SATCHELS, `commando: Extra satchel carries ${COMMANDO_SATCHELS + 1}, no more damage`);
      ok(HERO_TALENTS.commando[0][1].name === 'Short fuse' && HERO_TALENTS.commando[0][1].effect === 'cooldown', 'commando: Short fuse is the refill x0.8');
    } else ok(Math.abs(heroDamageMul(dmg.u) - heroDamageMul(base.u) * TALENT_DAMAGE_MUL) < 1e-9, `${kind}: damage talent adds damage`);
    ok(heroDamageMul(hp.u) === heroDamageMul(base.u), `${kind}: hp talent leaves damage`);
  }
  // Regeneration: a wounded hero with Field kit recovers; one without does not.
  for (const t of [undefined, '-b'] as const) {
    const { s, u } = one('commando', t);
    const max = u.maxHp ?? u.hp;
    u.hp = Math.floor(max / 2);
    for (let i = 0; i < TICKS_PER_SECOND * 10; i++) step(s);
    const after = s.units.find(x => x.id === u.id)!;
    const want = Math.floor(max / 2) + (t ? 10 * Math.max(1, Math.round(max * TALENT_REGEN_PER_SECOND)) : 0);
    ok(t ? after.hp >= want - Math.max(1, Math.round(max * TALENT_REGEN_PER_SECOND)) : after.hp <= Math.floor(max / 2), `regen ${t ?? 'none'}: ${Math.floor(max / 2)} to ${after.hp} of ${max}`);
  }
}

function campaign(ok: Ok): void {
  let c: CampaignState = newCampaign('Tester');
  const locked = HERO_KINDS.find(k => !c.heroes[k]?.unlocked);
  if (locked) {
    ok(chooseTalent(c, locked, 0, 'a') === c, 'a locked hero cannot take a talent (same object)');
    ok(talentProblem(c, locked, 0) !== null, 'and says why');
  }
  const kind: HeroKind = HERO_KINDS[0];
  c = { ...c, heroes: { ...c.heroes, [kind]: { unlocked: true, xp: 0, wounded: false } } };
  ok(chooseTalent(c, kind, 0, 'a') === c, 'below level 3: refused');
  c = { ...c, heroes: { ...c.heroes, [kind]: { ...c.heroes[kind], xp: HERO_LEVEL_XP[TALENT_LEVELS[0] - 1] } } };
  ok(chooseTalent(c, kind, 1, 'a') === c, 'level 3: the second tier is still shut');
  ok(chooseTalent(c, kind, 0, 'c' as 'a') === c, 'a bad pick is refused');
  const c1 = chooseTalent(c, kind, 0, 'b');
  ok(c1 !== c && c1.heroes[kind].talents?.[0] === 'b', 'level 3: the first tier is taken');
  ok(c.heroes[kind].talents === undefined, 'the earlier state is untouched');
  ok(chooseTalent(c1, kind, 0, 'a') === c1, 'a tier is chosen for good');
  const c2 = { ...c1, heroes: { ...c1.heroes, [kind]: { ...c1.heroes[kind], xp: HERO_LEVEL_XP[TALENT_LEVELS[1] - 1] } } };
  const c3 = chooseTalent(c2, kind, 1, 'a');
  ok(c3.heroes[kind].talents?.join('') === 'ba', 'level 5: the second tier is taken');
  // Into a mission.
  const spec = MISSIONS.find(m => m.player.heroes.includes(kind)) ?? MISSIONS[0];
  const ctx = missionContext(c3, spec, 'm', 0);
  if (ctx.heroes[kind]) ok(ctx.heroes[kind]!.talents === 'ba', 'the mission carries the talents');
  const plain = missionContext(c, spec, 'm', 0);
  if (plain.heroes[kind]) ok(!('talents' in plain.heroes[kind]!), 'no talents: the mission context is as before');
  // Through a save.
  const save = { ...newCampaignSave('x', 'x', 'Tester', 0) };
  save.campaign = c3;
  const back = migrateCampaignSave(JSON.parse(JSON.stringify(save)));
  ok(back?.campaign.heroes[kind].talents?.join('') === 'ba', 'talents survive a save');
  const junk = JSON.parse(JSON.stringify(save));
  junk.campaign.heroes[kind].talents = ['q', 7];
  const j = migrateCampaignSave(junk);
  ok(j && j.campaign.heroes[kind].talents === undefined, 'junk talents are dropped by the migration');
}

export const sections: [string, (ok: Ok) => void][] = [
  ['Talents: the engine', engine],
  ['Talents: the campaign', campaign],
];
