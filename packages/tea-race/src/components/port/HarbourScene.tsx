import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { GoodStack } from '../Art';
import { GOOD_BY_ID, goodName } from '../../sim/content';
import { priceStanding } from '../../sim/pricing';
import { HUD, money } from '../../theme';
import type { Season } from '../../sim/weather';
import type { Contract, GoodId, Port, Ship } from '../../sim/types';
import { Cat, Gull, HarbourMaster, Lamp, MooredShip, mix } from './figures';
import { harbourMasterLine } from './harbourMasterLine';
import { HORIZON, OWN_WAREHOUSE_W, OwnWarehouse, PrivateJetty, QUAY_FACE, QUAY_FRONT, quayLayers, quayLookFor } from './quays';

/**
 * The port as a scene: the top of the orders panel when a ship is tied up. A painted harbour in the
 * port's regional character (quays.tsx), the goods this quay sells stacked on it (the stack's height
 * is its price band: a cheap quay is a full one), the viewer's ships berthed in her colours, and the
 * harbour master saying the most useful thing the panel knows (harbourMasterLine.ts).
 *
 * Presentation only. It reads the props the port panel already has and dispatches nothing: every
 * action, and every tour target id, stays on the panel's own buttons below it. Collapsible from the
 * panel header (`PortSceneToggle`), remembered under `tea_race_port_scene`; closed by default on a
 * phone, where the panel's first buttons must stay on screen.
 *
 * Drawn at a fixed scale: the viewBox is always 160 units tall and as wide as the panel, so a wider
 * panel shows more waterfront rather than a stretched one. On a phone it is shorter and the sky is
 * cropped. Ambient motion (parallax drift, shimmer, bobbing, flags) stops under Motion: off and
 * prefers-reduced-motion (the `tr-ps-anim` class).
 */

const STORE = 'tea_race_port_scene';
const PHONE = '(max-width: 640px)';

function readOpen(): boolean {
  try {
    const v = localStorage.getItem(STORE);
    if (v === 'open') return true;
    if (v === 'closed') return false;
  } catch {
    // Blocked storage: fall through to the default.
  }
  try {
    return !window.matchMedia?.(PHONE).matches;
  } catch {
    return true;
  }
}

/** Whether the harbour scene is shown, and a toggle that remembers the choice. Call before any early return. */
export function usePortSceneOpen(): [boolean, () => void] {
  const [open, setOpen] = useState<boolean>(readOpen);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORE) setOpen(readOpen());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const toggle = useCallback(() => {
    setOpen(o => {
      const next = !o;
      try {
        localStorage.setItem(STORE, next ? 'open' : 'closed');
      } catch {
        // Still toggles for this page.
      }
      return next;
    });
  }, []);
  return [open, toggle];
}

/** The small header control that shows or hides the scene. A 40px hit area on phones, drawn small. */
export function PortSceneToggle({ open, onToggle, controls }: { open: boolean; onToggle: () => void; controls: string }) {
  // The scene's style block travels with the toggle too: the toggle is drawn while the scene is closed.
  return (
    <>
    <PortSceneStyles />
    <button
      type="button"
      className="tr-ps-toggle"
      aria-expanded={open}
      aria-controls={controls}
      title={open ? 'Hide the harbour scene' : 'Show the harbour scene'}
      onClick={onToggle}
    >
      <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden="true">
        {/* A little anchor. */}
        <circle cx={7} cy={2.6} r={1.4} fill="none" stroke="currentColor" strokeWidth={1.1} />
        <path d="M7 4 V12 M4.4 6.4 H9.6 M2 8.6 Q2.6 12 7 12 Q11.4 12 12 8.6" fill="none" stroke="currentColor" strokeWidth={1.1} strokeLinecap="round" />
      </svg>
      <span>{open ? 'Hide harbour' : 'Harbour'}</span>
    </button>
    </>
  );
}

const CSS = `
.tr-ps{position:relative;overflow:hidden;border-radius:10px;border:1px solid var(--tr-hairline);
  box-shadow:0 1px 0 var(--tr-specular) inset,0 2px 6px var(--tr-shadow-contact),0 10px 22px -12px var(--tr-shadow-ambient);
  --tr-ps-window:color-mix(in srgb,var(--tr-wood-edge) 58%,var(--tr-sky));
  --tr-ps-glow:color-mix(in srgb,var(--tr-brass-bright) 70%,transparent);
  isolation:isolate;flex:0 0 auto;width:100%;align-self:stretch}
:root[data-theme="dark"] .tr-ps{--tr-ps-window:var(--tr-brass-bright);--tr-ps-glow:color-mix(in srgb,var(--tr-brass-bright) 85%,transparent)}
.tr-ps>svg{position:absolute;inset:0;display:block}
.tr-ps::after{content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;
  box-shadow:inset 0 0 22px var(--tr-shadow-contact),inset 0 -14px 18px -14px var(--tr-shadow-ambient)}
.tr-ps-halo{opacity:0}
:root[data-theme="dark"] .tr-ps-halo{opacity:.35}
.tr-ps-moon,.tr-ps-stars{display:none}
:root[data-theme="dark"] .tr-ps-moon,:root[data-theme="dark"] .tr-ps-stars{display:inline}
:root[data-theme="dark"] .tr-ps-sun{display:none}
.tr-ps-bubble{position:absolute;top:8px;right:10px;max-width:min(60%,250px);padding:5px 8px 6px;border-radius:9px;
  background:var(--tr-card-raised);color:var(--tr-hud-text);border:1px solid var(--tr-hairline);
  box-shadow:0 2px 0 var(--tr-specular) inset,0 4px 12px -4px var(--tr-shadow-ambient);
  font-family:var(--tr-font-ui);font-size:0.7rem;line-height:1.3;z-index:2}
.tr-ps-bubble::after{content:"";position:absolute;right:14px;bottom:-5px;width:9px;height:9px;background:var(--tr-card-raised);
  border-right:1px solid var(--tr-hairline);border-bottom:1px solid var(--tr-hairline);transform:rotate(45deg)}
.tr-ps-who{display:block;font-size:0.56rem;letter-spacing:.09em;text-transform:uppercase;color:var(--tr-hud-text-soft);margin-bottom:1px;font-weight:600}
.tr-ps-warn{color:var(--tr-loss);font-weight:600}
.tr-ps-tag{position:absolute;transform:translateX(-50%);padding:0 5px;border-radius:4px;white-space:nowrap;
  background:var(--tr-card-raised);border:1px solid var(--tr-hairline);font-family:var(--tr-font-ui);font-size:0.66rem;
  font-weight:700;line-height:15px;color:var(--tr-hud-text);box-shadow:0 1px 3px var(--tr-shadow-contact);z-index:1}
.tr-ps-tag[data-standing="cheap"]{color:var(--tr-gain)}
.tr-ps-tag[data-standing="dear"]{color:var(--tr-loss)}
.tr-ps-tag b{color:var(--tr-hud-accent);font-weight:700}
.tr-ps-toggle{position:relative;display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;
  border:1px solid var(--tr-hairline);background:var(--tr-card-raised);color:var(--tr-hud-text-soft);cursor:pointer;
  font-family:var(--tr-font-ui);font-size:0.66rem;font-weight:600;letter-spacing:.04em;line-height:16px}
.tr-ps-toggle:hover{color:var(--tr-hud-text);border-color:var(--tr-brass)}
.tr-ps-toggle:focus-visible{outline:2px solid var(--tr-select);outline-offset:2px}
.tr-ps-toggle::before{content:"";position:absolute;left:-4px;right:-4px;top:50%;height:40px;transform:translateY(-50%)}
@keyframes tr-ps-drift-far{0%,100%{transform:translateX(-2.6px)}50%{transform:translateX(2.6px)}}
@keyframes tr-ps-drift-mid{0%,100%{transform:translateX(-0.8px)}50%{transform:translateX(0.8px)}}
@keyframes tr-ps-clouds{0%,100%{transform:translateX(-7px)}50%{transform:translateX(7px)}}
.tr-ps-drift-far{animation:tr-ps-drift-far 26s ease-in-out infinite}
.tr-ps-drift-mid{animation:tr-ps-drift-mid 26s ease-in-out infinite}
.tr-ps-clouds{animation:tr-ps-clouds 26s ease-in-out infinite}
@keyframes tr-ps-bob{0%,100%{transform:translateY(-0.5px) rotate(-0.5deg)}50%{transform:translateY(0.5px) rotate(0.5deg)}}
.tr-ps-bob{animation:tr-ps-bob 5.2s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
@keyframes tr-ps-flutter{0%,100%{transform:skewY(0) scaleX(1)}40%{transform:skewY(7deg) scaleX(.88)}75%{transform:skewY(-4deg) scaleX(.96)}}
.tr-ps-flutter{animation:tr-ps-flutter 1.7s ease-in-out infinite;transform-box:fill-box;transform-origin:0 50%}
@keyframes tr-ps-lap{0%,100%{transform:translateX(-1.5px);opacity:.75}50%{transform:translateX(1.5px);opacity:.4}}
.tr-ps-lap{animation:tr-ps-lap 3.6s ease-in-out infinite}
@keyframes tr-ps-shimmer{0%,100%{opacity:.15;transform:translateX(0)}50%{opacity:.85;transform:translateX(2px)}}
.tr-ps-shimmer{animation:tr-ps-shimmer 4.2s ease-in-out infinite}
@keyframes tr-ps-breathe{0%,100%{transform:scaleY(1)}50%{transform:scaleY(1.018)}}
.tr-ps-breathe{animation:tr-ps-breathe 4s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
@keyframes tr-ps-wave{0%,70%,100%{transform:rotate(0)}76%{transform:rotate(-12deg)}82%{transform:rotate(6deg)}88%{transform:rotate(-10deg)}94%{transform:rotate(0)}}
.tr-ps-wave{animation:tr-ps-wave 7s ease-in-out infinite;transform-origin:-5.6px -25.6px}
@keyframes tr-ps-peck{0%,80%,100%{transform:rotate(0)}85%{transform:rotate(-18deg)}92%{transform:rotate(8deg)}}
.tr-ps-peck{animation:tr-ps-peck 6s ease-in-out infinite;transform-box:fill-box;transform-origin:20% 90%}
@keyframes tr-ps-tail{0%,100%{transform:rotate(0)}50%{transform:rotate(14deg)}}
.tr-ps-tail{animation:tr-ps-tail 3.2s ease-in-out infinite;transform-box:fill-box;transform-origin:100% 100%}
@keyframes tr-ps-sway{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg)}}
.tr-ps-sway{animation:tr-ps-sway 6.5s ease-in-out infinite}
@keyframes tr-ps-sway-fore{0%,100%{transform:rotate(-1.4deg)}50%{transform:rotate(1.6deg)}}
.tr-ps-sway-fore{animation:tr-ps-sway-fore 8s ease-in-out infinite}
@keyframes tr-ps-swing{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}
.tr-ps-swing{animation:tr-ps-swing 4.4s ease-in-out infinite}
@keyframes tr-ps-smoke{0%{opacity:0;transform:translateY(2px)}30%{opacity:.6}100%{opacity:0;transform:translateY(-5px)}}
.tr-ps-smoke{animation:tr-ps-smoke 5s ease-out infinite}
@keyframes tr-ps-sail-by{0%,100%{transform:translateX(-6px)}50%{transform:translateX(6px)}}
.tr-ps-sail-by{animation:tr-ps-sail-by 40s ease-in-out infinite}
:root[data-motion="off"] .tr-ps-anim{animation:none!important}
@media (prefers-reduced-motion: reduce){.tr-ps-anim{animation:none!important}}
`;

/** Injected once per scene; the CSP allows inline styles, not inline scripts. */
export function PortSceneStyles() {
  return <style>{CSS}</style>;
}

interface Props {
  id: string;
  port: Port;
  ship: Ship;
  /** The viewer's ships tied up at this port, the selected one included. */
  berthed: Ship[];
  colour: string;
  contracts: Contract[];
  priceFor: (port: string, good: GoodId) => number;
  season: Season | null;
  piracyOn: boolean;
  /**
   * The viewer's own establishment at this port (port upgrades, 8.4), or null below a warehouse: her
   * warehouse is drawn on the quay with the stored lots at its door; a wharf adds a private jetty
   * alongside the ship lying at it (`wharfShipId`, sim/upgrades.ts wharfShip).
   */
  establishment?: { lots: { good: GoodId }[]; wharf: boolean; wharfShipId: string | null } | null;
}

const LEVEL = { cheap: 3, level: 2, dear: 1 } as const;

/** The phone layout follows the viewport, not the panel: a desktop orders column is as narrow as a phone. */
function usePhone(): boolean {
  const [phone, setPhone] = useState(() => {
    try {
      return !!window.matchMedia?.(PHONE).matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE);
    if (!mq) return;
    const on = () => setPhone(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return phone;
}

export default function HarbourScene({ id, port, ship, berthed, colour, contracts, priceFor, season, piracyOn, establishment = null }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(Math.max(200, Math.round(el.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const skyId = `tr-ps-sky-${uid}`;
  const seaId = `tr-ps-sea-${uid}`;

  // Height: about 156 on a desktop panel, 112 on a phone. The scale stays near 1 so the art keeps
  // its weight; on a phone the top of the sky is cropped instead of the whole scene shrinking.
  const phone = usePhone();
  const H = phone ? 112 : 156;
  const s = phone ? 0.86 : H / 160;
  const y0 = 160 - H / s;
  const vw = width / s;

  const look = useMemo(() => quayLookFor(port), [port]);
  const line = useMemo(
    () => harbourMasterLine({ port, ship, contracts, priceFor, season, piracyOn }),
    [port, ship, contracts, priceFor, season, piracyOn],
  );

  // The selected ship nearest the eye, the others rafted behind her, at most three drawn.
  const ships = useMemo(() => {
    const rest = berthed.filter(b => b.id !== ship.id && b.location === port.id);
    return [ship, ...rest].slice(0, 3);
  }, [berthed, ship, port.id]);
  const qx = 74 + (ships.length - 1) * 20;
  const masterX = vw - 24;

  const wanted = useMemo(() => new Set(contracts.filter(c => c.fills.length < 2).map(c => c.good)), [contracts]);
  // Her warehouse stands at the head of the quay, by her ships and clear of the harbour master's
  // bubble; the quay's goods keep to the room right of it.
  const whX = establishment ? qx + 16 : null;
  const stored = useMemo(() => {
    const byGood = new Map<GoodId, number>();
    for (const l of establishment?.lots ?? []) byGood.set(l.good, (byGood.get(l.good) ?? 0) + 1);
    return [...byGood.entries()];
  }, [establishment]);
  const stacks = useMemo(() => {
    const left = whX !== null ? whX + OWN_WAREHOUSE_W + 10 : qx + 16;
    const right = masterX - 18;
    const room = Math.max(0, right - left);
    const n = Math.min(port.supplies.length, Math.max(1, Math.floor(room / 40)));
    const slot = n ? Math.min(54, room / n) : 0;
    return port.supplies.slice(0, n).map((good, i) => {
      const standing = priceStanding(port.id, good);
      return { good, standing, level: LEVEL[standing] as 1 | 2 | 3, x: left + slot * (i + 0.5), price: priceFor(port.id, good) };
    });
  }, [port, qx, masterX, whX, priceFor]);

  const layers = useMemo(
    () => quayLayers(look, vw, qx, GOOD_BY_ID[port.supplies[0]]?.colour ?? HUD.rope),
    [look, vw, qx, port.supplies],
  );

  const STACK_BASE = QUAY_FRONT - 2.4;
  const STACK_SCALE = 1.3;
  const wharfShip = establishment?.wharf ? ships.find(b => b.id === establishment.wharfShipId) ?? null : null;
  const label = `${port.name} harbour. ${ships.length === 1 ? `${ship.name} lies` : `${ships.length} of your ships lie`} at the quay.${
    stacks.length ? ` The warehouses hold ${stacks.map(st => `${goodName(st.good)} at ${money(st.price)}`).join(', ')}.` : ' The warehouses are empty.'
  }${
    establishment
      ? ` Your own warehouse stands on the quay, ${stored.length ? `holding ${stored.map(([g, n]) => `${n} ${goodName(g)}`).join(', ')}` : 'empty'}.${
          establishment.wharf ? ` Your wharf${wharfShip ? ` has ${wharfShip.name} alongside` : ' stands empty'}.` : ''
        }`
      : ''
  }`;

  const px = (x: number) => x * s;
  const py = (y: number) => (y - y0) * s;
  const stars = useMemo(() => Array.from({ length: 14 }, (_, i) => [((i * 97) % 100) / 100, ((i * 53) % 37) / 100]), []);

  return (
    <div id={id} ref={box} className="tr-ps" style={{ height: H } as CSSProperties} role="group" aria-label={label}>
      <PortSceneStyles />
      <svg width="100%" height={H} viewBox={`0 ${y0.toFixed(2)} ${vw.toFixed(2)} ${(H / s).toFixed(2)}`} preserveAspectRatio="xMinYMax meet" aria-hidden="true">
        <defs>
          <linearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: HUD.sky }} />
            <stop offset="0.62" style={{ stopColor: mix(HUD.sky, HUD.skyHigh, 45) }} />
            <stop offset="1" style={{ stopColor: HUD.skyHigh }} />
          </linearGradient>
          <linearGradient id={seaId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: mix(HUD.seaMid, HUD.sky, 55) }} />
            <stop offset="0.35" style={{ stopColor: HUD.seaMid }} />
            <stop offset="1" style={{ stopColor: mix(HUD.seaShallow, HUD.seaMid, 70) }} />
          </linearGradient>
        </defs>
        <rect x={-10} y={0} width={vw + 20} height={HORIZON + 2} fill={`url(#${skyId})`} />
        {/* Sun by day; moon and stars by lantern light. */}
        <g className="tr-ps-sun">
          <circle cx={vw * 0.17} cy={48} r={16} fill={HUD.brassBright} opacity={0.16} />
          <circle cx={vw * 0.17} cy={48} r={8} fill={HUD.brassBright} opacity={0.5} />
        </g>
        <g className="tr-ps-moon">
          <circle cx={vw * 0.3} cy={40} r={14} fill={HUD.sail} opacity={0.08} />
          <circle cx={vw * 0.3} cy={40} r={6} fill={HUD.sail} opacity={0.85} />
          <circle cx={vw * 0.3 + 2.4} cy={38.6} r={5.2} fill={HUD.sky} opacity={0.9} />
        </g>
        <g className="tr-ps-stars">
          {stars.map(([fx, fy], i) => (
            <circle key={i} cx={fx * vw} cy={8 + fy * 120} r={i % 3 ? 0.5 : 0.8} fill={HUD.sail} opacity={0.6} />
          ))}
        </g>
        <g className="tr-ps-anim tr-ps-clouds" fill={HUD.sail}>
          <path d={`M${vw * 0.08} 34 q5 -7 13 -3 q6 -6 13 0 q8 -1 7 5 q-17 2 -33 -2 Z`} opacity={0.75} />
          <path d={`M${vw * 0.5} 22 q4 -5 10 -2 q5 -5 11 0 q6 0 5 4 q-13 1 -26 -2 Z`} opacity={0.6} />
          <path d={`M${vw * 0.72} 56 q4 -5 9 -2 q4 -4 9 0 q5 0 4 3 q-11 1 -22 -1 Z`} opacity={0.5} />
        </g>
        {layers.far}
        <rect x={-10} y={HORIZON} width={vw + 20} height={160 - HORIZON} fill={`url(#${seaId})`} />
        <path d={`M-10 ${HORIZON + 0.4} H${vw + 10}`} stroke={HUD.sail} strokeWidth={0.6} opacity={0.5} />
        {[[0.08, 100, 0], [0.3, 104, 1.1], [0.18, 112, 2.2], [0.05, 124, 0.6], [0.24, 136, 1.7], [0.12, 154, 2.8], [0.6, 156, 1.3], [0.85, 155, 0.2]].map(([fx, y, d], i) => (
          <path
            key={i}
            className="tr-ps-anim tr-ps-shimmer"
            style={{ animationDelay: `${d}s` }}
            d={`M${fx * vw} ${y} h${6 + (y - HORIZON) * 0.12} M${fx * vw + 9} ${y + 1.6} h${3 + (y - HORIZON) * 0.06}`}
            stroke={HUD.seaFoam}
            strokeWidth={0.7 + (y - HORIZON) * 0.008}
            strokeLinecap="round"
          />
        ))}
        {layers.bay}
        {layers.mid}
        {layers.quay}
        <Lamp x={qx + 9} y={QUAY_FRONT - 2} />
        <Gull x={qx + 1} y={QUAY_FRONT - 5.8} />
        {stacks.map(st => (
          <GoodStack key={st.good} good={st.good} level={st.level} x={st.x} y={STACK_BASE} scale={STACK_SCALE} />
        ))}
        {whX !== null && (
          <>
            <OwnWarehouse x={whX} colour={colour} wharf={!!establishment?.wharf} />
            {/* The stored lots, stacked at its door on the quay front. */}
            {stored.map(([good], i) => (
              <GoodStack key={good} good={good} level={1} x={whX + OWN_WAREHOUSE_W / 2 + (i - (stored.length - 1) / 2) * 15} y={STACK_BASE} scale={0.95} />
            ))}
          </>
        )}
        {stacks.length > 0 ? (
          <Cat x={stacks[0].x + 3} y={STACK_BASE - (stacks[0].level === 3 ? 24 : stacks[0].level === 2 ? 16 : 8) * STACK_SCALE - 0.4} />
        ) : (
          <Cat x={qx + 40} y={STACK_BASE} />
        )}
        <g transform={`translate(${masterX} ${QUAY_FRONT - 1}) scale(1.14)`}>
          <HarbourMaster x={0} y={0} />
        </g>
        {ships
          .map((b, i) => ({ b, i }))
          .reverse()
          .map(({ b, i }) => (
            <g key={b.id}>
              <MooredShip x={qx - 36 - i * 21} y={146 - i * 4} s={1 - i * 0.14} colour={colour} shipClass={b.shipClass} lead={i === 0} />
              {/* Her wharf: a private jetty run out alongside the ship lying at it, in front of her
                  and behind any ship rafted nearer the eye. */}
              {wharfShip?.id === b.id && <PrivateJetty x0={qx - 2} x1={qx - 36 - i * 21 - 30 * (1 - i * 0.14)} y={146 - i * 4 + 1.2} colour={colour} />}
            </g>
          ))}
        <path d={`M-10 ${QUAY_FACE + 5} H${vw + 10}`} stroke={HUD.seaFoam} strokeWidth={0.5} opacity={0.35} />
        {layers.fore}
      </svg>

      <p className="tr-ps-bubble" style={{ margin: 0 }}>
        <span className="tr-ps-who">Harbour master, {port.name}</span>
        {line.text}
        {line.warning && (
          <>
            {' '}
            <span className="tr-ps-warn">{line.warning}</span>
          </>
        )}
      </p>

      {stacks.map(st => (
        <span
          key={st.good}
          className="tr-ps-tag"
          data-standing={st.standing}
          aria-hidden="true"
          style={{ left: px(st.x), top: py(QUAY_FRONT + 2.6) }}
          title={`${goodName(st.good)}: ${money(st.price)} a lot, ${st.standing === 'level' ? 'at the reckoning' : st.standing === 'cheap' ? 'under the reckoning' : 'over the reckoning'}`}
        >
          {st.standing === 'cheap' ? '▾ ' : st.standing === 'dear' ? '▴ ' : ''}
          {money(st.price)}
          {wanted.has(st.good) && <b> ★</b>}
        </span>
      ))}
    </div>
  );
}
