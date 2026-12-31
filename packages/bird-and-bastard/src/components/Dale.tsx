import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Scene, type Overlay, type Picked } from '../game/scene';
import { Ease } from '../game/ease';
import { Trouble } from '../game/memory';
import type { GameState } from '../sim/types';

export interface DaleHandle {
  zoom(k: number): void;
  /** Bring a node to the middle of what can be seen of the map, or a fight at it, which is drawn on the clear ground beside. */
  look(node: number, fight?: boolean): void;
  /** Whether a node is anywhere within the map as it stands, covered or not. */
  within(node: number): boolean;
  /** Take the keyboard. */
  focus(): void;
  /** The same, but only when it is out of sight or close to the edge. */
  show(node: number): void;
  /** So many pixels along the foot of the map are covered, and the middle of the view is the middle of what is left. When it is as tall as the map, it stands beside it: the right hand part of a phone on its side. */
  cover(px: number): void;
  /** What is in view, as fractions of the whole ground. */
  view(): { x: number; y: number; w: number; h: number } | null;
  /** The picture's own seconds: what its people and its weather go by. They stand still with motion off. */
  seconds(): number;
  /** Put this fraction of the ground in the middle, at once. */
  centre(fx: number, fy: number): void;
}

/** The nearest and furthest the view goes. */
const NEAREST = 2.2;
const FURTHEST = 0.35;
/** How much of the map a sheet covers that stands beside it (styles.css: 46% of the screen, less the rail). */
const BESIDE = 0.5;
/** Whether a press has become a drag. */
const SLIP = 6;
/** Milliseconds to travel to a place that has been asked for. */
const TRAVEL = 300;
/** Milliseconds without anything moving before the picture is taken to be at rest (ease.ts). */
const REST = 900;
interface Cam { x: number; y: number; z: number; set: boolean }

/**
 * The map. One canvas, redrawn every frame from the latest state; React renders it once and then leaves it
 * alone. Drag or use the arrow keys to move, the wheel or two fingers to zoom, tap to choose.
 */
const Dale = forwardRef<DaleHandle, {
  state: GameState;
  overlay: Overlay;
  /** The tick with its fraction, for where people stand between two steps. */
  clock: () => number;
  still: boolean;
  /** A node to keep a marker over (the guided start points at it). */
  marker: number | null;
  /** How much of the map lies under a panel at its left and under what stands along its foot, in pixels, as things are now. */
  covered?: () => { left: number; foot: number };
  onTap: (node: number, picked: Picked, /** By a finger, which showed nothing before it touched. */ touch: boolean) => void;
  onHover: (node: number | null) => void;
  /** The id of what says in words what the picture shows. */
  described?: string;
}>(function Dale({ state, overlay, clock, still, marker, covered, onTap, onHover, described }, handle) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cross = useRef<HTMLDivElement>(null);
  // Moved about by the keyboard: what is under the middle of the view is what the pointer would be over.
  const keyed = useRef(false);
  const top = useRef<number | null>(null);
  const mark = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const cam = useRef<Cam>({ x: 0, y: 0, z: 1, set: false });
  // The view has weight: it runs on a little when let go, and comes to a new place or size without a jump.
  const run = useRef({ vx: 0, vy: 0 });
  const trip = useRef<{ x0: number; y0: number; x1: number; y1: number; at: number; long: number } | null>(null);
  const grow = useRef<{ to: number; px: number; py: number } | null>(null);
  const live = useRef({ state, overlay, clock, still, marker, covered, onTap, onHover });
  live.current = { state, overlay, clock, still, marker, covered, onTap, onHover };

  const low = useRef(0);
  const right = useRef(0);
  /** Half the size of a finger's end, in pixels of the screen: how far it may miss by. */
  const finger = (e: React.PointerEvent) => (e.pointerType === 'touch' ? 17 : 0);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: number; pinch: number; /** The middle of two fingers. */ mx: number; my: number; at: number; lx: number; ly: number } | null>(null);
  const least = () => {
    const c = canvas.current;
    const s = scene.current;
    return c && s ? Math.max(c.clientWidth / s.ground.w, c.clientHeight / s.ground.h, FURTHEST) : FURTHEST;
  };
  const clamp = () => {
    const c = canvas.current;
    const s = scene.current;
    if (!c || !s) return;
    const v = cam.current;
    v.z = Math.max(least(), Math.min(NEAREST, v.z));
    v.x = Math.max(0, Math.min(s.ground.w - c.clientWidth / v.z, v.x));
    v.y = Math.max(0, Math.min(s.ground.h - (c.clientHeight - low.current) / v.z, v.y));
  };
  const halt = () => { trip.current = null; grow.current = null; run.current = { vx: 0, vy: 0 }; };
  const zoomAt = (k: number, px: number, py: number) => {
    const v = cam.current;
    const x = v.x + px / v.z;
    const y = v.y + py / v.z;
    v.z *= k;
    clamp();
    v.x = x - px / v.z;
    v.y = y - py / v.z;
    clamp();
  };
  /** Zoom by so much about a point, eased unless motion is off. Turns of the wheel add up. */
  const zoomTo = (k: number, px: number, py: number) => {
    trip.current = null;
    run.current = { vx: 0, vy: 0 };
    if (live.current.still) { zoomAt(k, px, py); return; }
    const to = Math.max(least(), Math.min(NEAREST, (grow.current?.to ?? cam.current.z) * k));
    grow.current = { to, px, py };
  };
  /** Travel so that the view's corner comes to this place. */
  const travel = (x: number, y: number, long = TRAVEL) => {
    const v = cam.current;
    grow.current = null;
    run.current = { vx: 0, vy: 0 };
    if (live.current.still || !v.set) { trip.current = null; v.x = x; v.y = y; clamp(); return; }
    trip.current = { x0: v.x, y0: v.y, x1: x, y1: y, at: performance.now(), long };
  };
  /** The middle of what can be seen of the map. */
  const middle = (): [number, number] => {
    const c = canvas.current!;
    const under = live.current.covered?.() ?? { left: 0, foot: 0 };
    return [(c.clientWidth + under.left - right.current) / 2, (c.clientHeight - Math.max(low.current, under.foot)) / 2];
  };
  const look = (node: number, fight = false) => {
    const c = canvas.current;
    const s = scene.current;
    if (!c || !s || node < 0) return;
    const [x, y] = fight ? s.fightAt(node) : s.ground.at(node);
    const [mx, my] = middle();
    travel(x - mx / cam.current.z, y - my / cam.current.z);
  };
  const tapMiddle = (use: (node: number, x: number, y: number) => void) => {
    const s = scene.current;
    if (!canvas.current || !s) return;
    const [mx, my] = middle();
    const [x, y] = [cam.current.x + mx / cam.current.z, cam.current.y + my / cam.current.z];
    const { overlay: o, state: now } = live.current;
    use((o.placing && s.snap(now, o.placing, x, y)) ?? s.nodeAt(x, y), x, y);
  };
  /** Carry the view on by one frame. */
  const drift = (now: number, dt: number) => {
    const v = cam.current;
    const j = trip.current;
    if (j) {
      const k = Math.min(1, (now - j.at) / j.long);
      const e = 1 - (1 - k) ** 3;
      v.x = j.x0 + (j.x1 - j.x0) * e;
      v.y = j.y0 + (j.y1 - j.y0) * e;
      if (k >= 1) trip.current = null;
      clamp();
    }
    const q = grow.current;
    if (q) {
      const left = Math.log(q.to / v.z);
      if (Math.abs(left) < 0.002) { zoomAt(q.to / v.z, q.px, q.py); grow.current = null; }
      else zoomAt(Math.exp(left * (1 - Math.exp(-dt * 15))), q.px, q.py);
    }
    const r = run.current;
    if (!drag.current && (r.vx || r.vy)) {
      v.x += (r.vx * dt) / v.z;
      v.y += (r.vy * dt) / v.z;
      const k = Math.exp(-dt * 5.2);
      r.vx *= k; r.vy *= k;
      if (Math.hypot(r.vx, r.vy) < 8) run.current = { vx: 0, vy: 0 };
      clamp();
    }
  };
  useImperativeHandle(handle, () => ({
    zoom: k => { const c = canvas.current; if (c) zoomTo(k, c.clientWidth / 2, c.clientHeight / 2); },
    look,
    within: node => {
      const c = canvas.current;
      const s = scene.current;
      if (!c || !s || node < 0 || !cam.current.set) return false;
      const [x, y] = s.ground.at(node);
      const v = cam.current;
      return x > v.x && y > v.y && x < v.x + c.clientWidth / v.z && y < v.y + c.clientHeight / v.z;
    },
    focus: () => canvas.current?.focus({ preventScroll: true }),
    show: node => {
      const c = canvas.current;
      const s = scene.current;
      if (!c || !s || node < 0) return;
      const [x, y] = s.ground.at(node);
      const v = cam.current;
      const [px, py] = [(x - v.x) * v.z, (y - v.y) * v.z];
      if (px < 70 || py < 110 || px > c.clientWidth - 70 || py > c.clientHeight - low.current - 90) look(node);
    },
    cover: px => {
      const c = canvas.current;
      const beside = !!c && px > c.clientHeight * 0.8;
      low.current = beside ? 0 : px;
      right.current = beside ? c.clientWidth * BESIDE : 0;
      const s = scene.current;
      if (px || !c || !s) return;
      // Uncovered again, the view may hang below the last of the ground: it goes back up.
      const v = cam.current;
      const most = Math.max(0, s.ground.h - c.clientHeight / v.z);
      if (v.y > most) travel(v.x, most);
    },
    seconds: () => scene.current?.time ?? 0,
    view: () => {
      const c = canvas.current;
      const s = scene.current;
      if (!c || !s) return null;
      const v = cam.current;
      return { x: v.x / s.ground.w, y: v.y / s.ground.h, w: c.clientWidth / v.z / s.ground.w, h: c.clientHeight / v.z / s.ground.h };
    },
    centre: (fx, fy) => {
      const c = canvas.current;
      const s = scene.current;
      if (!c || !s) return;
      halt();
      cam.current.x = fx * s.ground.w - c.clientWidth / 2 / cam.current.z;
      cam.current.y = fy * s.ground.h - c.clientHeight / 2 / cam.current.z;
      clamp();
    },
  }));

  const [tries, setTries] = useState(0);
  const lastHover = useRef<number | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  useEffect(() => {
    const c = canvas.current!;
    const g = c.getContext('2d');
    // No room for one canvas more: the dale goes on, and its picture is tried again in a while.
    if (!g) { const t = window.setTimeout(() => setTries(n => n + 1), 2000); return () => window.clearTimeout(t); }
    const s = new Scene(live.current.state.seed, live.current.state.setup.size, live.current.state.setup.maker);
    scene.current = s;
    if (import.meta.env.DEV) (window as unknown as { __dale?: Scene }).__dale = s;
    // How long the dale took to be there, for scripts/look/perf.cjs.
    performance.clearMarks('dale-shown'); performance.clearMarks('dale-full');
    performance.mark('dale-open');
    let whole: 'none' | 'shown' | 'full' = 'none';
    let faults = 0;
    let stood = '';
    let stoodAt = 0;
    let raf = 0;
    let seconds = 7;
    let last = performance.now();
    const ease = new Ease();
    const trouble = new Trouble(() => s.afresh(true));
    if (import.meta.env.DEV) (window as unknown as { __ease?: Ease }).__ease = ease;
    /** Milliseconds the last frame was in the drawing. */
    let work = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const l = live.current;
      ease.took(now, now - last, work, !fingers.current.size && !grow.current && !trip.current, s.painting);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!l.still) seconds += dt;
      // Where the view was in the frame before, and when it or the time last moved.
      const here = `${l.clock()}/${cam.current.x}/${cam.current.y}/${cam.current.z}`;
      if (here !== stood || fingers.current.size) { stood = here; stoodAt = now; }
      ease.rest = now - stoodAt > REST;
      const { dpr } = ease;
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (!w || !h) return;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        clamp();
      }
      if (!cam.current.set) {
        cam.current.z = w < 600 ? 0.85 : 1.15;
        // His own hall: in a match between people it need not be the first of the four.
        look(live.current.state.buildings.find(b => b.kind === 'hall')?.node ?? s.map.hall);
        cam.current.set = true;
      }
      drift(now, dt);
      // Something has come or gone above the map. The ground stays where it was, and does not jump up and down with it.
      const edge = Math.round(c.getBoundingClientRect().top + window.scrollY);
      if (top.current !== null && edge !== top.current) {
        const by = (edge - top.current) / cam.current.z;
        cam.current.y += by;
        if (trip.current) { trip.current.y0 += by; trip.current.y1 += by; }
        clamp();
      }
      top.current = edge;
      if (!l.overlay.placing && !l.overlay.posting && l.overlay.from === null) lastHover.current = null;
      if (cross.current) {
        const on = keyed.current && document.activeElement === c;
        cross.current.style.visibility = on ? 'visible' : 'hidden';
        if (on) {
          const [mx, my] = middle();
          cross.current.style.transform = `translate(${mx}px, ${my}px)`;
          const o = l.overlay;
          if (o.placing || o.posting || o.from !== null) tapMiddle(n => { if (n !== lastHover.current) { lastHover.current = n; l.onHover(n); } });
        }
      }
      const began = performance.now();
      // The game goes on whatever becomes of its picture.
      try {
        s.draw(g, l.state, cam.current, w, h, dpr, l.clock(), seconds, l.overlay, grow.current !== null || fingers.current.size > 1, ease.plain);
        trouble.drew();
      } catch (e) {
        if (faults++ < 3) console.error(e);
        g.reset?.();
        trouble.failed(now);
      }
      work = performance.now() - began;
      if (whole !== 'full' && s.whole !== 'none') {
        if (whole === 'none') { whole = 'shown'; performance.mark('dale-shown'); }
        if (s.whole === 'full') { whole = 'full'; performance.mark('dale-full'); }
      }
      if (mark.current) {
        if (l.marker === null) mark.current.style.visibility = 'hidden';
        else {
          const [x, y] = s.ground.at(l.marker);
          mark.current.style.visibility = 'visible';
          mark.current.style.transform = `translate(${(x - cam.current.x) * cam.current.z}px, ${(y - cam.current.y) * cam.current.z}px)`;
        }
      }
    };
    raf = requestAnimationFrame(frame);
    // React attaches wheel listeners as passive, which cannot stop the page scrolling.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      zoomTo(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    c.addEventListener('wheel', wheel, { passive: false });
    // After a long time out of sight, on a phone above all, the browser may have taken back the memory of every canvas there is.
    const restored = () => s.afresh();
    c.addEventListener('contextrestored', restored);
    return () => {
      cancelAnimationFrame(raf);
      c.removeEventListener('wheel', wheel);
      c.removeEventListener('contextrestored', restored);
      s.close();
      scene.current = null;
    };
    // One scene for one dale: the ground never changes within a game.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.id, tries]);

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: cam.current.x + (e.clientX - r.left) / cam.current.z, y: cam.current.y + (e.clientY - r.top) / cam.current.z };
  };
  const down = (e: React.PointerEvent) => {
    keyed.current = false;
    canvas.current!.setPointerCapture(e.pointerId);
    halt();
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = { x: e.clientX, y: e.clientY, cx: cam.current.x, cy: cam.current.y, moved: fingers.current.size > 1 ? 99 : 0, pinch: 0, mx: 0, my: 0, at: e.timeStamp, lx: e.clientX, ly: e.clientY };
  };
  const move = (e: React.PointerEvent) => {
    if (e.movementX || e.movementY) keyed.current = false;
    const f = fingers.current;
    if (f.has(e.pointerId)) f.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (d && f.size === 2) {
      const [a, b] = [...f.values()];
      const gap = Math.hypot(a.x - b.x, a.y - b.y);
      const r = canvas.current!.getBoundingClientRect();
      const [mx, my] = [(a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top];
      if (d.pinch) {
        // The ground stays under both fingers, as they part and as they go along together.
        cam.current.x -= (mx - d.mx) / cam.current.z;
        cam.current.y -= (my - d.my) / cam.current.z;
        zoomAt(gap / d.pinch, mx, my);
      }
      d.pinch = gap; d.mx = mx; d.my = my;
      return;
    }
    if (d) {
      // A finger rolls a little as it presses, where a mouse does not.
      const slack = finger(e) ? 10 : 6;
      const gone = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (d.moved <= SLIP && gone > slack) { d.moved = 99; d.x = e.clientX; d.y = e.clientY; }
      if (d.moved > SLIP) {
        cam.current.x = d.cx - (e.clientX - d.x) / cam.current.z;
        cam.current.y = d.cy - (e.clientY - d.y) / cam.current.z;
        clamp();
        // How fast the hand is going, over the last few moves, for when it lets go.
        const now = e.timeStamp;
        const dt = Math.max(4, now - d.at) / 1000;
        const k = Math.min(1, dt * 22);
        const r = run.current;
        r.vx += ((d.lx - e.clientX) / dt - r.vx) * k;
        r.vy += ((d.ly - e.clientY) / dt - r.vy) * k;
        d.at = now; d.lx = e.clientX; d.ly = e.clientY;
      }
      return;
    }
    if (e.pointerType === 'mouse' && scene.current && (live.current.overlay.placing || live.current.overlay.posting || live.current.overlay.from !== null)) {
      const p = at(e);
      const { overlay: o, state: now } = live.current;
      const n = (o.placing && scene.current.snap(now, o.placing, p.x, p.y)) ?? scene.current.nodeAt(p.x, p.y);
      if (n !== lastHover.current) { lastHover.current = n; live.current.onHover(n); }
    }
  };
  const up = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    const d = drag.current;
    drag.current = null;
    const [left] = fingers.current.values();
    if (left) {
      // One of two is lifted: the other carries the map on.
      drag.current = { x: left.x, y: left.y, cx: cam.current.x, cy: cam.current.y, moved: 99, pinch: 0, mx: 0, my: 0, at: e.timeStamp, lx: left.x, ly: left.y };
      run.current = { vx: 0, vy: 0 };
      return;
    }
    // Let go at rest, or with motion off, it stops where it is.
    if (!d || d.moved <= SLIP || d.pinch || live.current.still || e.timeStamp - d.at > 110) run.current = { vx: 0, vy: 0 };
    if (e.type === 'pointercancel' || !d || d.moved > SLIP || !scene.current) return;
    const p = at(e);
    const { overlay: o, state: now } = live.current;
    const about = finger(e) / cam.current.z;
    live.current.onTap((o.placing && scene.current.snap(now, o.placing, p.x, p.y)) ?? (o.from !== null && about ? scene.current.flagNear(now, p.x, p.y, about * 1.4) : null) ?? scene.current.nodeAt(p.x, p.y), scene.current.pick(live.current.state, p.x, p.y, about), e.pointerType === 'touch');
  };
  const key = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowUp: [0, -90], ArrowDown: [0, 90] }[e.key];
    if (by || e.key === '+' || e.key === '=' || e.key === '-') keyed.current = true;
    if (e.key === 'Enter') {
      e.preventDefault();
      // The first press shows the mark; the next chooses what is under it.
      if (!keyed.current) { keyed.current = true; return; }
      tapMiddle((n, x, y) => live.current.onTap(n, scene.current!.pick(live.current.state, x, y), false));
    }
    if (by) { e.preventDefault(); const v = cam.current; const j = trip.current; travel((j?.x1 ?? v.x) + by[0] / v.z, (j?.y1 ?? v.y) + by[1] / v.z, 170); }
    if (e.key === '+' || e.key === '=') zoomTo(1.2, canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2);
    if (e.key === '-') zoomTo(1 / 1.2, canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2);
  };

  return (
    <>
      <canvas
        ref={canvas}
        className="bb-dale"
        data-testid="dale"
        data-aim={overlay.placing || overlay.posting || overlay.from !== null ? '' : undefined}
        tabIndex={0}
        role="application"
        aria-describedby={described}
        aria-label="The dale. Drag or use the arrow keys to move, plus and minus to zoom. Tap to choose, or press Enter for whatever is at the mark in the middle."
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        // A long press on the map is only a long press.
        onContextMenu={e => e.preventDefault()}
        onPointerLeave={() => { if (lastHover.current !== null) { lastHover.current = null; onHover(null); } }}
        onKeyDown={key}
        onFocus={e => { if (e.currentTarget.matches(':focus-visible')) keyed.current = true; }}
      />
      <div ref={cross} className="bb-cross" data-testid="map-cross" aria-hidden="true" />
      <div ref={mark} className="bb-mark" data-testid="map-target" aria-hidden="true" />
    </>
  );
});
export default Dale;
