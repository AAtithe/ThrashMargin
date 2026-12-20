/**
 * The living chart's keyframes, injected with the chart (the CSP allows inline styles, not inline
 * scripts). Every class is prefixed `tr-map-`, and every animated element also carries
 * `tr-map-anim`, which stops dead under Motion: off and under prefers-reduced-motion. Ambient loops
 * (waves, bobbing, pennants) keep their own speed at quick pace; one-shots (the floating money)
 * scale with `--tm-motion` like the shared motion classes.
 */
import { CHART_TOKEN_DEFAULTS } from './tokens';

const CSS = CHART_TOKEN_DEFAULTS + `
@keyframes tr-map-waves{from{transform:translate3d(0,0,0)}to{transform:translate3d(var(--tr-wave-dx,90px),0,0)}}
.tr-map-waves{animation:tr-map-waves 48s linear infinite;will-change:transform}
.tr-map-waves.tr-map-waves-b{animation-duration:31s;animation-direction:reverse}
@keyframes tr-map-bob{0%,100%{transform:translateY(-0.7px) rotate(-0.8deg)}50%{transform:translateY(0.7px) rotate(0.8deg)}}
.tr-map-bob{animation:tr-map-bob 3.4s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 90%}
@keyframes tr-map-flutter{0%,100%{transform:skewY(0deg) scaleX(1)}35%{transform:skewY(9deg) scaleX(.86)}70%{transform:skewY(-5deg) scaleX(.95)}}
.tr-map-flutter{animation:tr-map-flutter 1.5s ease-in-out infinite;transform-box:fill-box;transform-origin:100% 50%}
@keyframes tr-map-ants{to{stroke-dashoffset:-36}}
.tr-map-ants{animation:tr-map-ants 1.4s linear infinite}
@keyframes tr-map-wake{to{stroke-dashoffset:-12}}
.tr-map-wake{animation:tr-map-wake .9s linear infinite}
@keyframes tr-map-pulse{0%,100%{opacity:.35}50%{opacity:.9}}
.tr-map-pulse{animation:tr-map-pulse 2.4s ease-in-out infinite}
@keyframes tr-map-float{0%{opacity:0;transform:translateY(4px)}12%{opacity:1;transform:translateY(0)}70%{opacity:1}100%{opacity:0;transform:translateY(-26px)}}
.tr-map-float{animation:tr-map-float calc(1700ms * var(--tm-motion,1)) ease-out both}
@keyframes tr-map-tip{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.tr-map-tip{animation:tr-map-tip calc(160ms * var(--tm-motion,1)) ease-out both}
@keyframes tr-map-orbit{to{transform:rotate(360deg)}}
.tr-map-orbit{animation:tr-map-orbit 12s linear infinite;transform-box:fill-box;transform-origin:center}
@keyframes tr-map-flap{0%,100%{transform:scaleY(1)}50%{transform:scaleY(-0.4)}}
.tr-map-flap{animation:tr-map-flap .7s ease-in-out infinite;transform-box:fill-box;transform-origin:50% 100%}
@keyframes tr-map-whale{0%,62%{opacity:0;transform:translateY(2px)}68%{opacity:1;transform:translateY(0)}88%{opacity:1;transform:translateY(0)}94%,100%{opacity:0;transform:translateY(2px)}}
.tr-map-whale{animation:tr-map-whale 24s ease-in-out infinite;opacity:0}
@keyframes tr-map-spout{0%,70%{opacity:0;transform:scale(.3)}73%{opacity:.95;transform:scale(1)}80%{opacity:0;transform:scale(1.25)}100%{opacity:0}}
.tr-map-spout{animation:tr-map-spout 24s ease-out infinite;opacity:0;transform-box:fill-box;transform-origin:50% 100%}
@keyframes tr-map-dolphin{0%{opacity:0;transform:translate(0,1px) rotate(-38deg)}2%{opacity:1}5%{transform:translate(4px,-4px) rotate(0deg)}8%{opacity:1;transform:translate(8px,1px) rotate(38deg)}9%,100%{opacity:0;transform:translate(8px,1px) rotate(38deg)}}
.tr-map-dolphin{animation:tr-map-dolphin 14s ease-in-out infinite;opacity:0;transform-box:fill-box;transform-origin:center}
@keyframes tr-map-ripple{0%,7%{opacity:0;transform:scale(.4)}9%{opacity:.8;transform:scale(.8)}16%,100%{opacity:0;transform:scale(1.4)}}
.tr-map-ripple{animation:tr-map-ripple 14s ease-out infinite;opacity:0;transform-box:fill-box;transform-origin:center}
@keyframes tr-map-cloth{0%,100%{transform:translateX(-0.6px)}50%{transform:translateX(0.6px)}}
.tr-map-cloth{animation:tr-map-cloth 7s ease-in-out infinite}
@keyframes tr-map-clouds{from{transform:translate3d(0,0,0)}to{transform:translate3d(calc(-1 * var(--tr-cloud-dx,1000px)),0,0)}}
.tr-map-clouds{animation:tr-map-clouds 240s linear infinite;will-change:transform}
@keyframes tr-map-splash{0%{opacity:.95;transform:scale(.3)}100%{opacity:0;transform:scale(1.6)}}
.tr-map-splash{animation:tr-map-splash calc(900ms * var(--tm-motion,1)) ease-out both;transform-box:fill-box;transform-origin:center}
@keyframes tr-map-drop{0%{opacity:1;transform:translateY(0)}100%{opacity:0;transform:translateY(-5px)}}
.tr-map-drop{animation:tr-map-drop calc(600ms * var(--tm-motion,1)) ease-out both}
@keyframes tr-map-storm{from{transform:translate(calc(-1 * var(--tr-sdx,0px)),calc(-1 * var(--tr-sdy,0px)))}to{transform:translate(var(--tr-sdx,0px),var(--tr-sdy,0px))}}
.tr-map-storm{animation:tr-map-storm 21s ease-in-out infinite alternate}
@keyframes tr-map-rain{to{stroke-dashoffset:-10.8}}
.tr-map-rain{animation:tr-map-rain .8s linear infinite}
@keyframes tr-map-flash{0%,90%{opacity:0}91%{opacity:1}92.5%{opacity:.15}94%{opacity:.9}97%,100%{opacity:0}}
.tr-map-flash{animation:tr-map-flash 11s linear infinite;opacity:0}
@keyframes tr-map-pring{0%{opacity:.95;transform:scale(.35)}100%{opacity:0;transform:scale(2.3)}}
.tr-map-pring{animation:tr-map-pring calc(1100ms * var(--tm-motion,1)) ease-out both;transform-box:fill-box;transform-origin:center;opacity:.85}
@keyframes tr-map-coin{0%{opacity:0;transform:translate(0,0) scale(.6)}15%{opacity:1}55%{opacity:1;transform:translate(calc(var(--tr-cx) * .7),var(--tr-cy)) scale(1)}100%{opacity:0;transform:translate(var(--tr-cx),calc(var(--tr-cy) * .3)) scale(.9)}}
.tr-map-coin{animation:tr-map-coin calc(1100ms * var(--tm-motion,1)) ease-out both}
@keyframes tr-map-crate{0%{opacity:0;transform:translateY(8px)}25%{opacity:1}100%{opacity:0;transform:translateY(-10px)}}
.tr-map-crate{animation:tr-map-crate calc(1100ms * var(--tm-motion,1)) ease-out both}
@keyframes tr-map-ppop{0%{opacity:0;transform:scale(.4)}20%{opacity:1;transform:scale(1.15)}35%{transform:scale(1)}80%{opacity:1}100%{opacity:0}}
.tr-map-ppop{animation:tr-map-ppop calc(1200ms * var(--tm-motion,1)) ease-out both;transform-box:fill-box;transform-origin:50% 100%}
@keyframes tr-map-namein{from{opacity:0}to{opacity:1}}
.tr-map-namein{animation:tr-map-namein calc(240ms * var(--tm-motion,1)) ease-out both}
@keyframes tr-map-fogdrift{from{transform:translate3d(0,0,0)}to{transform:translate3d(-640px,0,0)}}
.tr-map-fogdrift{animation:tr-map-fogdrift 200s linear infinite}
.tr-map-lm-glow{opacity:0}
:root[data-theme="dark"] .tr-map-lm-glow{opacity:1}
.tr-map-zoom-btn{width:44px;height:44px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:1px solid var(--tr-hairline,rgba(60,40,20,.25));border-radius:10px;background:var(--tr-card,var(--ui-panel-raised,#fbf6ea));color:var(--tr-hud-text,var(--ui-text,#2a1d10));font-family:var(--tr-font-ui,inherit);font-size:1.1rem;line-height:1;cursor:pointer;box-shadow:inset 0 1px 0 var(--tr-specular-soft,rgba(255,255,255,.5)),0 1px 2px var(--tr-shadow-contact,rgba(0,0,0,.2)),0 10px 22px -10px var(--tr-shadow-ambient,rgba(0,0,0,.35));transition:transform .12s ease,box-shadow .12s ease}
.tr-map-zoom-btn:hover{transform:translateY(-1px);border-color:var(--tr-brass,#b8893a)}
.tr-map-zoom-btn:active{transform:translateY(1px)}
.tr-map-zoom-btn:focus-visible{outline:3px solid var(--tr-select,#f2c94c);outline-offset:2px}
.tr-map-zoom-btn svg{display:block}
.tr-map-zoom-btn:disabled{cursor:default;transform:none;color:var(--tr-hud-text-soft,#5c4630);box-shadow:inset 0 1px 0 var(--tr-specular-soft,rgba(255,255,255,.5))}
.tr-map-zoom-btn:disabled svg{opacity:.4}
.tr-map-zoom-btn:disabled:hover{border-color:var(--tr-hairline,rgba(60,40,20,.25))}
.tr-map-marquee{position:absolute;left:0;top:0;width:0;height:0;display:none;pointer-events:none;z-index:4;border:1.5px dashed var(--tr-select,#f2c94c);outline:1px solid var(--tr-select-edge,#3a2210);outline-offset:0;box-shadow:inset 0 0 0 1px var(--tr-select-edge,#3a2210);background:color-mix(in srgb,var(--tr-select-glow,rgba(242,201,76,.45)) 55%,transparent);border-radius:2px}
.tr-map-marquee[data-on]{display:block}
.tr-map-tip-pinned{pointer-events:none}
.tr-map-focus{outline:none}
.tr-chart:focus{outline:none}
.tr-chart:focus-visible{outline:3px solid var(--tr-select,#f2c94c);outline-offset:-3px}
:root[data-motion="off"] .tr-map-anim{animation:none!important}
:root[data-motion="off"] .tr-map-float,:root[data-motion="off"] .tr-map-life,:root[data-motion="off"] .tr-map-flash{display:none}
@media (prefers-reduced-motion: reduce){.tr-map-anim{animation:none!important}.tr-map-float,.tr-map-life,.tr-map-flash{display:none}.tr-map-zoom-btn{transition:none}}
`;

export default function MapStyles() {
  return <style>{CSS}</style>;
}
