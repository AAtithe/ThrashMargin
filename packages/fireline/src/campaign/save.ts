import { ACE_MARKS_MAX, HERO_KINDS, type HeroKind } from '../sim/rules';
import { migrateState } from '../sim/state';
import { isCampaignLevel } from './difficulty';
import { MISSIONS } from './missions';
import { campaignComplete, cleanCommander, missionsWon, newCampaign, PERKS } from './progression';
import type { CampaignSave, CampaignState, HeroRecord, MissionRecord, PerkId } from './types';

/** Save helpers for a whole campaign in one row. Pure. */
export function isCampaignSave(raw: unknown): raw is CampaignSave {
  return !!raw && typeof raw === 'object' && (raw as { kind?: unknown }).kind === 'campaign';
}

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function migrateCampaignState(raw: unknown, fallbackName: string): CampaignState {
  const fresh = newCampaign(fallbackName);
  if (!raw || typeof raw !== 'object') return fresh;
  const c = raw as Partial<CampaignState>;
  const cmd = (c.commander ?? {}) as Partial<CampaignState['commander']>;

  const perks: Partial<Record<PerkId, number>> = {};
  const rawPerks = (cmd.perks ?? {}) as Record<string, unknown>;
  for (const p of PERKS) {
    const l = Math.floor(num(rawPerks[p.id], 0));
    if (l > 0) perks[p.id] = Math.min(l, p.maxLevel);
  }

  const heroes = {} as Record<HeroKind, HeroRecord>;
  const rawHeroes = (c.heroes ?? {}) as Partial<Record<HeroKind, Partial<HeroRecord>>>;
  for (const k of HERO_KINDS) {
    const h = rawHeroes[k] ?? {};
    heroes[k] = { unlocked: h.unlocked === true, xp: Math.max(0, num(h.xp, 0)), wounded: h.wounded === true };
    // Hero talents (2026-12-10): kept only where a tier holds 'a' or 'b'; anything else is dropped.
    if (Array.isArray(h.talents)) {
      const t = [0, 1].map(i => (h.talents![i] === 'a' || h.talents![i] === 'b' ? h.talents![i] : null));
      if (t.some(x => x)) heroes[k].talents = t;
    }
    // The Ace's kill marks (2026-12-25, ace.ts): a whole number from 1 to ACE_MARKS_MAX, on the Ace only.
    if (k === 'ace' && Number.isInteger(h.marks) && h.marks! >= 1) heroes[k].marks = Math.min(ACE_MARKS_MAX, h.marks!);
  }

  const missions: Record<string, MissionRecord> = {};
  const rawMissions = (c.missions ?? {}) as Record<string, Partial<MissionRecord>>;
  for (const [id, m] of Object.entries(rawMissions)) {
    if (!m || typeof m !== 'object') continue;
    missions[id] = {
      won: m.won === true,
      stars: Math.max(0, Math.floor(num(m.stars, 0))),
      bestTicks: typeof m.bestTicks === 'number' && Number.isFinite(m.bestTicks) ? m.bestTicks : null,
    };
  }

  // Engagements came in with the territory map: older campaigns have none. Records for regions the
  // theatre does not know are kept as they are and ignored by the rules.
  const engagements: Record<string, MissionRecord> = {};
  const rawEngagements = (c.engagements && typeof c.engagements === 'object' && !Array.isArray(c.engagements) ? c.engagements : {}) as Record<string, Partial<MissionRecord>>;
  for (const [id, m] of Object.entries(rawEngagements)) {
    if (!m || typeof m !== 'object' || !id) continue;
    engagements[id] = {
      won: m.won === true,
      stars: Math.max(0, Math.floor(num(m.stars, 0))),
      bestTicks: typeof m.bestTicks === 'number' && Number.isFinite(m.bestTicks) ? m.bestTicks : null,
    };
  }

  return {
    version: 1,
    commander: {
      name: cleanCommander(cmd.name ?? fallbackName),
      xp: Math.max(0, num(cmd.xp, 0)),
      points: Math.max(0, Math.floor(num(cmd.points, 0))),
      perks,
    },
    heroes,
    missions,
    engagements,
    tech: Array.isArray(c.tech) ? c.tech.filter((t): t is CampaignState['tech'][number] => typeof t === 'string') : [],
    lastMission: typeof c.lastMission === 'string' ? c.lastMission : null,
    // Campaigns from before difficulty settings play at Normal, which is how they were written.
    difficulty: isCampaignLevel(c.difficulty) ? c.difficulty : 'normal',
    // Major Kessel (fireline-heroes-design.md §3 A4): a whole count of missions he got away from, and whether he is destroyed.
    ...cleanKessel(c.kessel),
  };
}

/** A save from an older build, made current; null if it is not a campaign. */
export function migrateCampaignSave(raw: unknown): CampaignSave | null {
  if (!isCampaignSave(raw)) return null;
  const s = raw as Partial<CampaignSave>;
  if (typeof s.id !== 'string' || !s.id) return null;
  const name = typeof s.name === 'string' && s.name.trim() ? s.name.trim().slice(0, 40) : 'Campaign';
  const campaign = migrateCampaignState(s.campaign, name);
  const battle = s.battle ? migrateState(s.battle) : null;
  return {
    version: 1,
    kind: 'campaign',
    id: s.id,
    name,
    createdAt: num(s.createdAt, 0),
    campaign,
    battle,
  };
}

export function newCampaignSave(id: string, name: string, commanderName: string, createdAt: number): CampaignSave {
  return {
    version: 1,
    kind: 'campaign',
    id,
    name: (name || '').trim().slice(0, 40) || 'Campaign',
    createdAt,
    campaign: newCampaign(commanderName),
    battle: null,
  };
}

/** What the saves list shows for a campaign: missions won in `turn`, victory once the last is won. */
export function campaignSaveStatus(s: CampaignSave): 'active' | 'victory' {
  return campaignComplete(s.campaign) ? 'victory' : 'active';
}
export function campaignSaveTurn(s: CampaignSave): number {
  return missionsWon(s.campaign);
}
/** Number of missions in the campaign, for "3 of 8" in the saves list. */
export const CAMPAIGN_LENGTH = MISSIONS.length;

/** The campaign's record of Major Kessel, kept only when sound (A4). */
function cleanKessel(raw: unknown): { kessel?: CampaignState['kessel'] } {
  if (!raw || typeof raw !== 'object') return {};
  const k = raw as { beaten?: unknown; destroyed?: unknown };
  const beaten = Number.isInteger(k.beaten) && (k.beaten as number) >= 0 && (k.beaten as number) <= 99 ? (k.beaten as number) : null;
  if (beaten === null) return {};
  return { kessel: { beaten, ...(k.destroyed === true ? { destroyed: true as const } : {}) } };
}
