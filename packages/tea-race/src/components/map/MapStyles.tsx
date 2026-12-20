/**
 * The living chart's keyframes, injected with the chart (the CSP allows inline styles, not inline
 * scripts). Every class is prefixed `tr-map-`, and every animated element also carries
 * `tr-map-anim`, which stops dead under Motion: off and under prefers-reduced-motion. Ambient loops
 * (waves, bobbing, pennants) keep their own speed at quick pace; one-shots (the floating money)
 * scale with `--tm-motion` like the shared motion classes.
 */
const CSS = `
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
.tr-chart:focus{outline:none}
.tr-chart:focus-visible{outline:3px solid var(--tr-select,#7fe3c4);outline-offset:-3px}
:root[data-motion="off"] .tr-map-anim{animation:none!important}
:root[data-motion="off"] .tr-map-float,:root[data-motion="off"] .tr-map-life{display:none}
@media (prefers-reduced-motion: reduce){.tr-map-anim{animation:none!important}.tr-map-float,.tr-map-life{display:none}}
`;

export default function MapStyles() {
  return <style>{CSS}</style>;
}
