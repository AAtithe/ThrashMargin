import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Scene, type Overlay, type Picked } from '../game/scene';
import type { GameState } from '../sim/types';

export interface DaleHandle {
  zoom(k: number): void;
  /** Bring a node to the middle of the view. */
  look(node: number): void;
  /** The same, but only when it is out of sight or close to the edge. */
  show(node: number): void;
}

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
  onTap: (node: number, picked: Picked) => void;
  onHover: (node: number | null) => void;
}>(function Dale({ state, overlay, clock, still, marker, onTap, onHover }, handle) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const cam = useRef({ x: 0, y: 0, z: 1, set: false });
  const live = useRef({ state, overlay, clock, still, marker, onTap, onHover });
  live.current = { state, overlay, clock, still, marker, onTap, onHover };

  const clamp = () => {
    const c = canvas.current;
    const s = scene.current;
    if (!c || !s) return;
    const v = cam.current;
    v.z = Math.max(c.clientWidth / s.ground.w, c.clientHeight / s.ground.h, 0.45, Math.min(2.4, v.z));
    v.x = Math.max(0, Math.min(s.ground.w - c.clientWidth / v.z, v.x));
    v.y = Math.max(0, Math.min(s.ground.h - c.clientHeight / v.z, v.y));
  };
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
  const look = (node: number) => {
    const c = canvas.current;
    const s = scene.current;
    if (!c || !s || node < 0) return;
    const [x, y] = s.ground.at(node);
    cam.current.x = x - c.clientWidth / 2 / cam.current.z;
    cam.current.y = y - c.clientHeight / 2 / cam.current.z;
    clamp();
  };
  useImperativeHandle(handle, () => ({
    zoom: k => { const c = canvas.current; if (c) zoomAt(k, c.clientWidth / 2, c.clientHeight / 2); },
    look,
    show: node => {
      const c = canvas.current;
      const s = scene.current;
      if (!c || !s || node < 0) return;
      const [x, y] = s.ground.at(node);
      const v = cam.current;
      const [px, py] = [(x - v.x) * v.z, (y - v.y) * v.z];
      if (px < 50 || py < 90 || px > c.clientWidth - 50 || py > c.clientHeight - 60) look(node);
    },
  }));

  useEffect(() => {
    const c = canvas.current!;
    const g = c.getContext('2d')!;
    const s = new Scene(live.current.state.seed, live.current.state.setup.size);
    scene.current = s;
    let raf = 0;
    let seconds = 7;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const l = live.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!l.still) seconds += dt;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (!w || !h) return;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
        clamp();
      }
      if (!cam.current.set) {
        cam.current.set = true;
        cam.current.z = w < 600 ? 0.95 : 1.15;
        look(s.map.hall);
      }
      s.draw(g, l.state, cam.current, w, h, dpr, l.clock(), seconds, l.overlay);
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
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
    };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      c.removeEventListener('wheel', wheel);
      s.store.close();
      scene.current = null;
    };
    // One scene for one dale: the ground never changes within a game.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.id]);

  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: number; pinch: number } | null>(null);
  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: cam.current.x + (e.clientX - r.left) / cam.current.z, y: cam.current.y + (e.clientY - r.top) / cam.current.z };
  };
  const down = (e: React.PointerEvent) => {
    canvas.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = { x: e.clientX, y: e.clientY, cx: cam.current.x, cy: cam.current.y, moved: fingers.current.size > 1 ? 99 : 0, pinch: 0 };
  };
  const lastHover = useRef<number | null>(null);
  const move = (e: React.PointerEvent) => {
    const f = fingers.current;
    if (f.has(e.pointerId)) f.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (d && f.size === 2) {
      const [a, b] = [...f.values()];
      const gap = Math.hypot(a.x - b.x, a.y - b.y);
      const r = canvas.current!.getBoundingClientRect();
      if (d.pinch) zoomAt(gap / d.pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
      d.pinch = gap;
      return;
    }
    if (d) {
      d.moved = Math.max(d.moved, Math.hypot(e.clientX - d.x, e.clientY - d.y));
      if (d.moved > 6) {
        cam.current.x = d.cx - (e.clientX - d.x) / cam.current.z;
        cam.current.y = d.cy - (e.clientY - d.y) / cam.current.z;
        clamp();
      }
      return;
    }
    if (e.pointerType === 'mouse' && scene.current && (live.current.overlay.placing || live.current.overlay.from !== null)) {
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
    if (e.type === 'pointercancel' || !d || d.moved > 6 || !scene.current) return;
    const p = at(e);
    const { overlay: o, state: now } = live.current;
    live.current.onTap((o.placing && scene.current.snap(now, o.placing, p.x, p.y)) ?? scene.current.nodeAt(p.x, p.y), scene.current.pick(live.current.state, p.x, p.y));
  };
  const key = (e: React.KeyboardEvent) => {
    const by = { ArrowLeft: [-70, 0], ArrowRight: [70, 0], ArrowUp: [0, -70], ArrowDown: [0, 70] }[e.key];
    if (by) { e.preventDefault(); cam.current.x += by[0] / cam.current.z; cam.current.y += by[1] / cam.current.z; clamp(); }
    if (e.key === '+' || e.key === '=') zoomAt(1.2, canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2);
    if (e.key === '-') zoomAt(1 / 1.2, canvas.current!.clientWidth / 2, canvas.current!.clientHeight / 2);
  };

  return (
    <>
      <canvas
        ref={canvas}
        className="bb-dale"
        data-testid="dale"
        data-aim={overlay.placing || overlay.from !== null ? '' : undefined}
        tabIndex={0}
        role="application"
        aria-label="The dale. Drag or use the arrow keys to move, plus and minus to zoom, tap to choose."
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => { if (lastHover.current !== null) { lastHover.current = null; onHover(null); } }}
        onKeyDown={key}
      />
      <div ref={mark} className="bb-mark" data-testid="map-target" aria-hidden="true" />
    </>
  );
});
export default Dale;
