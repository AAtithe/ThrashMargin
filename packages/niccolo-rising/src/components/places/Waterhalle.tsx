import { useCallback, useEffect, useState } from 'react';
import { ITEM, ITEMS, saleValue } from '../../sim/content';
import { Button } from '../../lib/Kit';
import type { Lot } from '../../hooks/useGameHybrid';
import type { Item } from '../../sim/types';
import { UI } from '../../theme';
import { gr } from '../../lib/format';
import { Blurb, Meta, Panel, Row } from '../ui';
import ActButton from './ActButton';
import type { PlaceProps, Verb } from '../types';

function effectText(item: Item): string {
  const e = item.effect;
  if (e) {
    const out: string[] = [];
    if (e.energy) out.push(`+${e.energy} energy`);
    if (e.nerve) out.push(`+${e.nerve} nerve`);
    if (e.spirits) out.push(`+${e.spirits} spirits`);
    if (e.health) out.push(`+${e.health} health`);
    if (e.infirmaryMinutes) out.push(`${e.infirmaryMinutes} minutes off an Infirmary stay`);
    return out.join(', ');
  }
  if (item.kind === 'weapon') return `damage ×${item.damage}, accuracy +${item.accuracy}`;
  if (item.kind === 'armour') return `turns ${Math.round((item.armour ?? 0) * 100)}% of every blow`;
  if (item.kind === 'kit') return `carry ${item.carry} more from abroad`;
  return 'trade goods';
}

const SECTIONS: { kind: Item['kind']; title: string }[] = [
  { kind: 'consumable', title: 'Victuals and physic' },
  { kind: 'weapon', title: "The armourers' row: weapons" },
  { kind: 'armour', title: "The armourers' row: armour" },
  { kind: 'kit', title: 'Travelling kit' },
];

export default function Waterhalle(p: PlaceProps) {
  const { s, now } = p;
  const held = Object.entries(s.inventory).filter(([, q]) => q > 0);
  return (
    <>
      {p.market && <PlayersMarket p={p} />}
      <Panel title="What you carry">
        {(['weapon', 'armour'] as const).map(slot => {
          const id = s.equipped[slot];
          return (
            <Row key={slot}>
              <span style={{ fontSize: '0.85rem', flex: 1 }}>
                <span style={{ color: UI.textSoft, textTransform: 'capitalize' }}>{slot}: </span>
                {id ? ITEM[id]?.name : 'none'}
              </span>
              {id && <ActButton p={p} verb={{ type: 'UNEQUIP', slot }} tone="quiet">Take off</ActButton>}
            </Row>
          );
        })}
        {held.length === 0 && <Blurb>Nothing else.</Blurb>}
        {held.map(([id, qty]) => {
          const item = ITEM[id];
          if (!item) return null;
          const each = saleValue(s, id, now);
          // A row's buttons often share one reason (abroad, every one is refused alike): the first
          // button that has it writes it, the rest do not repeat it.
          const first: { verb: Verb; label: string } | null =
            item.kind === 'consumable' ? { verb: { type: 'USE_ITEM', itemId: id }, label: 'Use' }
            : item.kind === 'weapon' || item.kind === 'armour' ? { verb: { type: 'EQUIP', itemId: id }, label: 'Equip' }
            : null;
          const sellOne: Verb = { type: 'SELL', itemId: id, qty: 1 };
          return (
            <Row key={id}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.85rem' }}>
                  {item.name} <span style={{ color: UI.textFaint }}>×{qty}</span>
                </div>
                <Meta>{effectText(item)} · sells for {gr(each)} today</Meta>
              </div>
              {first && <ActButton p={p} verb={first.verb}>{first.label}</ActButton>}
              <ActButton p={p} verb={sellOne} tone="quiet" reasonShownBy={first?.verb}>Sell 1</ActButton>
              {qty > 1 && <ActButton p={p} verb={{ type: 'SELL', itemId: id, qty }} tone="quiet" reasonShownBy={sellOne}>Sell all</ActButton>}
            </Row>
          );
        })}
      </Panel>
      {SECTIONS.map(sec => (
        <Panel key={sec.kind} title={sec.title}>
          {ITEMS.filter(i => i.kind === sec.kind && i.price > 0).map(i => (
            <Row key={i.id} style={{ alignItems: 'flex-start' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.85rem' }}>{i.name}</div>
                <Blurb>{i.blurb}</Blurb>
                <Meta>{gr(i.price)} · {effectText(i)}</Meta>
              </div>
              <ActButton p={p} verb={{ type: 'BUY', itemId: i.id, qty: 1 }}>Buy</ActButton>
            </Row>
          ))}
        </Panel>
      ))}
    </>
  );
}

/**
 * The market between players: lots other players' kept characters have put up, bought at their price;
 * this character's own lots, which can be taken down; and putting up something it carries. The server
 * runs every trade against both characters (api/game/index.ts); this panel only asks.
 */
function PlayersMarket({ p }: { p: PlaceProps }) {
  const { s } = p;
  const [lots, setLots] = useState<Lot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const held = Object.entries(s.inventory).filter(([, q]) => q > 0).map(([id]) => id).sort();
  const [itemId, setItemId] = useState(held[0] ?? '');
  const [qty, setQty] = useState(1);
  const [price, setPrice] = useState(10);

  const refresh = useCallback(async () => {
    const r = await p.market!.list();
    if (typeof r === 'string') { setError(r); setLots([]); } else setLots(r);
  }, [p.market]);
  useEffect(() => { void refresh(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!held.includes(itemId)) setItemId(held[0] ?? ''); }, [held.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (f: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    const e = await f();
    setBusy(false);
    if (e) setError(e);
    await refresh();
  };

  const theirs = (lots ?? []).filter(l => !l.mine);
  const mine = (lots ?? []).filter(l => l.mine);
  const cantShop = s.status.kind !== 'free' ? 'You must be free in Bruges to buy.' : null;

  return (
    <Panel title="From other players" aside={<Meta>lots kept by the server</Meta>}>
      <Blurb>
        Other players' kept characters put lots up here at their own price; the seller is paid the moment you buy.
        You can put up what you carry: it leaves you while it stands in the stall, and comes back if you take it down.
      </Blurb>
      {error && <div role="alert" style={{ fontSize: '0.8rem', color: UI.bad, margin: '0.3rem 0' }}>{error}</div>}
      {lots === null && <Meta>Reading the stalls…</Meta>}
      {lots !== null && theirs.length === 0 && <Meta>No other player has anything up for sale.</Meta>}
      {theirs.map(l => {
        const it = ITEM[l.itemId];
        const reason = cantShop ?? (s.groats < l.price ? `It costs ${gr(l.price)}.` : null);
        return (
          <Row key={l.id}>
            <div style={{ flex: 1 }} data-testid="nr-lot">
              <div style={{ fontSize: '0.88rem' }}>{it?.name ?? l.itemId} <span style={{ color: UI.textFaint, fontSize: '0.75rem' }}>× {l.qty}</span></div>
              <Meta>{gr(l.price)} each · from {l.seller}</Meta>
            </div>
            <Button data-testid="nr-lot-buy" size="small" disabled={busy || !!reason} disabledReason={reason ?? undefined}
              onClick={() => void run(() => p.market!.buy(l.id, 1))}>
              Buy one
            </Button>
          </Row>
        );
      })}
      {mine.length > 0 && <div style={{ marginTop: '0.6rem', fontSize: '0.78rem', color: UI.textSoft }}>Your stalls</div>}
      {mine.map(l => (
        <Row key={l.id}>
          <div style={{ flex: 1 }} data-testid="nr-my-lot">
            <div style={{ fontSize: '0.88rem' }}>{ITEM[l.itemId]?.name ?? l.itemId} <span style={{ color: UI.textFaint, fontSize: '0.75rem' }}>× {l.qty}</span></div>
            <Meta>{gr(l.price)} each</Meta>
          </div>
          <Button data-testid="nr-lot-down" size="small" tone="quiet" disabled={busy} onClick={() => void run(() => p.market!.takeDown(l.id))}>
            Take down
          </Button>
        </Row>
      ))}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end', marginTop: '0.7rem' }}>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.75rem', color: UI.textSoft, gap: '0.2rem' }}>
          Put up
          <select id="nr-lot-item" className="kit-select" value={itemId} onChange={e => setItemId(e.target.value)} disabled={!held.length}>
            {held.length === 0 && <option value="">nothing carried</option>}
            {held.map(id => <option key={id} value={id}>{ITEM[id]?.name ?? id} ({s.inventory[id]})</option>)}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.75rem', color: UI.textSoft, gap: '0.2rem' }}>
          How many
          <input id="nr-lot-qty" className="kit-input" type="number" min={1} style={{ width: 80 }} value={qty} onChange={e => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: '0.75rem', color: UI.textSoft, gap: '0.2rem' }}>
          Groats each
          <input id="nr-lot-price" className="kit-input" type="number" min={1} style={{ width: 100 }} value={price} onChange={e => setPrice(Math.max(1, Math.floor(Number(e.target.value) || 1)))} />
        </label>
        <Button id="nr-lot-put" size="small" tone="primary"
          disabled={busy || !itemId || s.status.kind !== 'free'}
          disabledReason={!itemId ? 'You carry nothing to sell.' : s.status.kind !== 'free' ? 'You must be free in Bruges to trade.' : undefined}
          onClick={() => void run(() => p.market!.putUp(itemId, qty, price))}>
          Put up
        </Button>
      </div>
    </Panel>
  );
}
