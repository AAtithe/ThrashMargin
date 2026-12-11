/**
 * Faction identities: a leader's seal, card and one-line summary. Pure presentation of leaders.ts;
 * the trait's numbers reach the game through the engine's effect lists, never from here.
 */
import { FACTION_COLORS, LEADER_BY_ID, type LeaderDef } from 'shared/sim';
import { FONT, UI } from '../theme';

/** Two letters in a ring, in the faction's colours (the map's own seat colours). */
export function LeaderSeal({ leader, faction, size = 36 }: { leader: LeaderDef | undefined; faction: number; size?: number }) {
  const fc = FACTION_COLORS[faction] ?? FACTION_COLORS[0];
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: fc.fill, color: fc.ink, boxShadow: `inset 0 0 0 2px ${fc.edge}`,
      fontFamily: FONT.display, fontWeight: 700, fontSize: Math.round(size * 0.38), letterSpacing: 0.5,
    }}>
      {leader?.seal ?? '?'}
    </span>
  );
}

/** The full card: who they were, their motto, and what their trait does in play. */
export function LeaderCard({ leaderId, faction, compact = false }: { leaderId: string | undefined; faction: number; compact?: boolean }) {
  const l = leaderId ? LEADER_BY_ID[leaderId] : undefined;
  if (!l) return null;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <LeaderSeal leader={l} faction={faction} size={compact ? 32 : 40} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: FONT.display, fontSize: compact ? 15 : 17, fontWeight: 600, color: UI.text }}>{l.name}</div>
          <div style={{ fontSize: 11.5, color: UI.textSoft }}>{l.title}, {l.reign}</div>
        </div>
      </div>
      <div style={{ fontSize: 12, color: UI.textSoft, fontStyle: 'italic' }}>
        "{l.motto}"{l.mottoGloss && l.mottoGloss !== l.motto ? <span style={{ fontStyle: 'normal' }}> ({l.mottoGloss})</span> : null}
      </div>
      {!compact && <div style={{ fontSize: 12, color: UI.text, lineHeight: 1.5 }}>{l.bio}</div>}
      <div style={{ padding: '7px 9px', borderRadius: 6, background: UI.panelSunk, border: `1px solid ${UI.rule}` }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: UI.text }}>{l.trait.name}</div>
        <div style={{ fontSize: 11.5, color: UI.textSoft }}>{l.trait.desc}</div>
      </div>
    </div>
  );
}
