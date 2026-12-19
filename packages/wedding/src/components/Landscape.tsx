/**
 * Fells over a lake, drawn in the planner's palette (styles.css), so it follows light and dark mode.
 * Decorative only.
 */
export default function Landscape() {
  return (
    <svg className="wp-scene" viewBox="0 0 1200 440" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="wp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--sky1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--sky2)' }} />
        </linearGradient>
        <linearGradient id="wp-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--w1)' }} />
          <stop offset="1" style={{ stopColor: 'var(--w2)' }} />
        </linearGradient>
      </defs>
      <rect width="1200" height="440" fill="url(#wp-sky)" />
      <circle cx="980" cy="120" r="42" style={{ fill: 'var(--sun)' }} />
      <path d="M0 300 C120 230 200 210 300 250 C380 200 470 170 560 215 C650 160 760 150 860 205 C950 175 1060 185 1200 240 L1200 330 L0 330Z" style={{ fill: 'var(--f1)' }} />
      <path d="M0 320 C90 280 170 255 260 285 C330 250 420 240 500 275 L560 300 C640 262 720 250 810 290 C900 255 1000 262 1080 292 C1130 282 1170 285 1200 292 L1200 340 L0 340Z" style={{ fill: 'var(--f2)' }} />
      <path d="M0 340 C70 310 140 300 220 320 C260 318 300 330 330 340Z M780 340 C850 300 940 290 1030 310 C1090 300 1150 305 1200 312 L1200 345 L780 345Z" style={{ fill: 'var(--f3)' }} />
      <rect y="338" width="1200" height="102" fill="url(#wp-water)" />
      <path d="M60 360 H260 M420 372 H620 M820 360 H1060 M160 392 H340 M700 400 H900 M960 420 H1140 M300 425 H460" style={{ stroke: 'var(--w1)' }} strokeWidth="2" opacity=".6" />
      <g transform="translate(610 366)">
        <path d="M0 0 H70 L60 12 H10Z" style={{ fill: 'var(--f3)' }} />
        <path d="M34 0 V-46 L62 -4Z" style={{ fill: 'var(--sun)' }} />
        <path d="M32 0 V-40 L8 -4Z" style={{ fill: 'var(--sky1)' }} opacity=".9" />
      </g>
    </svg>
  );
}
