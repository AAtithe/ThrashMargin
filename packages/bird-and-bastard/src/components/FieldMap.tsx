/**
 * The field: one canvas, redrawn every frame from the latest state, as the dale's map is (Dale.tsx). Drag, the wheel or two
 * fingers move it; a tap chooses or orders; with the keyboard the arrow keys move a mark and Enter taps what is under it.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Ease } from '../game/ease';
import { Trouble } from '../game/memory';
import { FieldNoise } from '../game/field/noise';
import { FieldPicture, type FieldShown } from '../game/field/picture';
import { CELL, FIELDS } from '../sim/fields';
import type { Company, Field } from '../sim/types';

export interface FieldMapHandle {
  zoom(k: number): void;
  /** Bring a place to the middle of what can be seen of it, in tenths of a pace. The mark goes there too. */
  look(x: number, y: number): void;
  /** The same, and the mark is left where it is. */
  bring(x: number, y: number): void;
  /** Take the keyboard, with the mark on this company: it stays on it as it moves, until the mark is moved. */
  mark(c: Company): void;
  focus(): void;
  /** What part of the ground is in sight, in paces. */
  view(): { x: number; y: number; w: number; h: number } | null;
  /** So much of the field that these are all in sight. */
  fit(of: readonly { x: number; y: number }[]): void;
  /** Where a place shows, in pixels of the canvas, and what of the canvas nothing lies over: left, top, right and foot. */
  where(x: number, y: number): { at: [number, number]; clear: [number, number, number, number] } | null;
}
/** Everybody who is still there, and the places that matter: a ford nobody stands at is as much a part of the field. */
export const everybody = (f: Field): { x: number; y: number }[] => [...f.companies.filter(c => c.men > 0 && c.state !== 'gone'), ...Object.values(FIELDS[f.id].posts).map(([x, y]) => ({ x, y }))];
/** What the brief speaks of by name and the ground does not say for itself. */
const NAMED: Record<Field['id'], [string, string][]> = { millom: [['hill', 'The hill']], solway: [['upper', 'Upper ford'], ['lower', 'Lower ford']], bosworth: [], esk: [['ford', 'The ford'], ['stones', 'Stepping stones']] };
const NEAREST = 9;
const SLIP = 6;
interface Cam { x: number; y: number; z: number; set: boolean }

const FieldMap = forwardRef<FieldMapHandle, {
  field: Field;
  shown: FieldShown;
  /** Where an order given there would lead, for whoever is chosen: drawn while a mouse or the mark is over it. */
  lead: (at: { x: number; y: number }, hit: Company | null) => FieldShown['lead'];
  /** The tick with its fraction. */
  clock: () => number;
  still: boolean;
  /** Pixels of it covered along each edge, as things stand. */
  covered: () => { top: number; foot: number; left: number; right: number };
  /** A place to keep a mark over, in tenths of a pace. */
  marker: { x: number; y: number } | null;
  onTap: (at: { x: number; y: number }, hit: Company | null, more: boolean) => void;
  /** What the mark or the pointer is over. */
  onHover: (hit: Company | null) => void;
}>(function FieldMap({ field, shown, lead, marker, clock, still, covered, onTap, onHover }, handle) {
  const [tries, setTries] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const cross = useRef<HTMLDivElement>(null);
  const spot = useRef<HTMLDivElement>(null);
  const names = useRef(new Map<string, HTMLSpanElement>());
  const picture = useRef<FieldPicture | null>(null);
  const cam = useRef<Cam>({ x: 0, y: 0, z: 2, set: false });
  const keyed = useRef(false);
  /**
   * The mark the keyboard moves: a place of its own, in tenths of a pace, and not the middle of the view, which cannot come to every place. `on` is the
   * company it has been put on, which it goes along with.
   */
  const mark = useRef<{ x: number; y: number; on: number | null } | null>(null);
  const trip = useRef<{ x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; at: number } | null>(null);
  const live = useRef({ field, shown, lead, marker, clock, still, covered, onTap, onHover });
  live.current = { field, shown, lead, marker, clock, still, covered, onTap, onHover };
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean; pinch: number; mx: number; my: number } | null>(null);
  const over = useRef<number | null>(null);
  /** Where the mouse is, in pixels of the canvas, or null when there is none over it. */
  const mouse = useRef<[number, number] | null>(null);

  const least = () => { const c = canvas.current; const p = picture.current; return c && p ? Math.min(c.clientWidth / p.w, c.clientHeight / p.h) : 0.4; };
  const held = (v: { x: number; y: number; z: number }) => {
    const c = canvas.current!;
    const p = picture.current!;
    const { top, foot, left, right } = live.current.covered();
    v.z = Math.max(least(), Math.min(NEAREST, v.z));
    // The ground may be brought out from under whatever lies over it, and where there is less of it than of the screen it stands in the middle.
    const line = (at: number, size: number, room: number, before: number, after: number) => (size * v.z <= room - before - after ? (size - (room + before - after) / v.z) / 2 : Math.max(-before / v.z, Math.min(size - (room - after) / v.z, at)));
    v.x = line(v.x, p.w, c.clientWidth, left, right);
    v.y = line(v.y, p.h, c.clientHeight, top, foot);
  };
  const middle = (): [number, number] => { const c = canvas.current!; const { top, foot, left, right } = live.current.covered(); return [(c.clientWidth + left - right) / 2, (c.clientHeight + top - foot) / 2]; };
  const go = (x: number, y: number, z = cam.current.z) => {
    const to = { x, y, z };
    held(to);
    if (live.current.still || !cam.current.set) { trip.current = null; Object.assign(cam.current, to); return; }
    trip.current = { x0: cam.current.x, y0: cam.current.y, z0: cam.current.z, x1: to.x, y1: to.y, z1: to.z, at: performance.now() };
  };
  const zoomAt = (k: number, px: number, py: number) => {
    trip.current = null;
    const v = cam.current;
    const [x, y] = [v.x + px / v.z, v.y + py / v.z];
    v.z = Math.max(least(), Math.min(NEAREST, v.z * k));
    v.x = x - px / v.z; v.y = y - py / v.z;
    held(v);
  };
  const fit = (of: readonly { x: number; y: number }[]) => {
    const c = canvas.current;
    if (!c || !of.length) return;
    const { top, foot, left, right } = live.current.covered();
    const [xs, ys] = [of.map(x => x.x / 10), of.map(x => x.y / 10)];
    const [x0, x1, y0, y1] = [Math.min(...xs) - 30, Math.max(...xs) + 30, Math.min(...ys) - 40, Math.max(...ys) + 30];
    const z = Math.max(least(), Math.min(4, (c.clientWidth - left - right) / (x1 - x0), (c.clientHeight - top - foot) / (y1 - y0)));
    const [mx, my] = middle();
    go((x0 + x1) / 2 - mx / z, (y0 + y1) / 2 - my / z, z);
  };
  const place = (px: number, py: number) => { const v = cam.current; return { x: (v.x + px / v.z) * 10, y: (v.y + py / v.z) * 10 }; };
  /** What is on the ground there: hills stand up in the picture. */
  const ground = (px: number, py: number) => { const p = place(px, py); return picture.current?.under(p.x, p.y) ?? p; };
  const hitAt = (px: number, py: number, slack: number) => { const p = place(px, py); return picture.current?.pick(live.current.field, p.x, p.y, (slack / cam.current.z) * 10) ?? null; };
  /** Where the mark is now, on the ground, and the company it is on. */
  const marked = (): { x: number; y: number; on: Company | null } => {
    const m = (mark.current ??= { ...ground(...middle()), on: null });
    const on = m.on === null ? null : live.current.field.companies.find(c => c.id === m.on && c.men > 0 && c.state !== 'gone') ?? null;
    if (on) { m.x = on.x; m.y = on.y; } else m.on = null;
    return { x: m.x, y: m.y, on };
  };
  /** The same, as pixels of the canvas, with the view as it is or as it is going to be. */
  const shownAt = (at: { x: number; y: number }, v: { x: number; y: number; z: number }): [number, number] => { const q = picture.current?.shows(at.x, at.y) ?? at; return [(q.x / 10 - v.x) * v.z, (q.y / 10 - v.y) * v.z]; };
  /** Move the view as little as will bring the mark into the clear. */
  const follow = () => {
    const c = canvas.current;
    if (!c) return;
    const j = trip.current;
    const v = j ? { x: j.x1, y: j.y1, z: j.z1 } : { ...cam.current };
    const [px, py] = shownAt(marked(), v);
    const { top, foot, left, right } = live.current.covered();
    const by = (at: number, lo: number, hi: number) => (at < lo ? at - lo : at > hi ? at - hi : 0);
    const [dx, dy] = [by(px, left + 48, c.clientWidth - right - 48), by(py, top + 48, c.clientHeight - foot - 48)];
    if (dx || dy) go(v.x + dx / v.z, v.y + dy / v.z, v.z);
  };
  const bring = (x0: number, y0: number) => { const { x, y } = picture.current?.shows(x0, y0) ?? { x: x0, y: y0 }; const [mx, my] = middle(); const v = trip.current ? { z: trip.current.z1 } : cam.current; go(x / 10 - mx / v.z, y / 10 - my / v.z, v.z); };
  const hover = (c: Company | null) => { if ((c?.id ?? null) !== over.current) { over.current = c?.id ?? null; live.current.onHover(c); } };

  useImperativeHandle(handle, () => ({
    zoom: k => { const [mx, my] = middle(); zoomAt(k, mx, my); },
    bring,
    look: (x0, y0) => { mark.current = { x: x0, y: y0, on: null }; bring(x0, y0); },
    mark: c => { mark.current = { x: c.x, y: c.y, on: c.id }; canvas.current?.focus({ preventScroll: true }); keyed.current = true; follow(); },
    focus: () => canvas.current?.focus({ preventScroll: true }),
    view: () => { const c = canvas.current; const v = cam.current; return c && v.set ? { x: v.x, y: v.y, w: c.clientWidth / v.z, h: c.clientHeight / v.z } : null; },
    fit,
    where: (x0, y0) => {
      const c = canvas.current;
      const p = picture.current;
      const v = cam.current;
      if (!c || !p || !v.set) return null;
      const { x, y } = p.shows(x0, y0);
      const { top, foot, left, right } = live.current.covered();
      return { at: [(x / 10 - v.x) * v.z, (y / 10 - v.y) * v.z], clear: [left, top, c.clientWidth - right, c.clientHeight - foot] };
    },
  }));

  useEffect(() => {
    const c = canvas.current!;
    const g = c.getContext('2d', { alpha: false });
    // No room for one canvas more: the battle goes on, and its picture is tried again in a while.
    if (!g) { const t = window.setTimeout(() => setTries(n => n + 1), 2000); return () => window.clearTimeout(t); }
    const p = new FieldPicture(live.current.field.id);
    // Every man on the field is painted anew for each size, and at the least of the sizes that is more than it saves.
    const ease = new Ease(1);
    const trouble = new Trouble(() => p.afresh(true));
    let work = 0;
    let from = -1;
    picture.current = p;
    const noise = new FieldNoise(p);
    let raf = 0;
    let seconds = 0;
    let faults = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const l = live.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      const before = last;
      last = now;
      if (!l.still) seconds += dt;
      const [w, h] = [c.clientWidth, c.clientHeight];
      if (!w || !h) return;
      ease.took(now, now - before, work, !fingers.current.size && !trip.current, !p.whole);
      const { dpr } = ease;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); if (cam.current.set) held(cam.current); }
      if (!cam.current.set) { const mine = l.field.companies.filter(x => x.party === 0 && x.men > 0 && x.state !== 'gone'); fit(mine.length && w <= 900 ? mine : everybody(l.field)); cam.current.set = true; }
      const j = trip.current;
      if (j) {
        const k = Math.min(1, (now - j.at) / 260);
        const e = 1 - (1 - k) ** 3;
        Object.assign(cam.current, { x: j.x0 + (j.x1 - j.x0) * e, y: j.y0 + (j.y1 - j.y0) * e, z: j.z0 + (j.z1 - j.z0) * e });
        if (k >= 1) trip.current = null;
      }
      if (cross.current) {
        const on = keyed.current && document.activeElement === c;
        cross.current.style.visibility = on ? 'visible' : 'hidden';
        if (on) { const [mx, my] = shownAt(marked(), cam.current); cross.current.style.transform = `translate(${mx}px, ${my}px)`; mouse.current = [mx, my]; }
      }
      for (const [id, el] of names.current) {
        const [x, y] = FIELDS[l.field.id].posts[id];
        const m = p.shows(x, y);
        const [nx, ny] = [Math.round((m.x / 10 - cam.current.x) * cam.current.z), Math.round((m.y / 10 - cam.current.y) * cam.current.z)];
        // A name gives way to a plate: it goes above or below where it was, and where there is no room for it there it is left out.
        const [half, tall] = [(el.offsetWidth || 90) / 2 + 3, 13];
        const free = (dy: number) => { for (const s of p.tags) if (nx - half < s.x + s.w && nx + half > s.x && ny + dy - tall < s.y + s.h && ny + dy + tall > s.y) return false; return true; };
        const was = Number(el.dataset.off ?? 0);
        const off = [was, 0, -30, 30, -54, 54].find(free);
        if (off !== undefined && off !== was) el.dataset.off = String(off);
        el.style.visibility = off === undefined ? 'hidden' : 'visible';
        el.style.transform = `translate(${nx}px, ${ny + (off ?? was)}px) translate(-50%, -50%)`;
      }
      if (spot.current) {
        spot.current.style.visibility = l.marker ? 'visible' : 'hidden';
        const m = l.marker && p.shows(l.marker.x, l.marker.y);
        if (m) spot.current.style.transform = `translate(${(m.x / 10 - cam.current.x) * cam.current.z}px, ${(m.y / 10 - cam.current.y) * cam.current.z}px)`;
      }
      // Asked every frame and not only when the hand moves: they march under it.
      const at = drag.current?.moved ? null : mouse.current;
      const byKey = keyed.current && document.activeElement === c;
      const hit = at && ((byKey && marked().on) || hitAt(...at, byKey ? 14 : 4));
      if (at) hover(hit);
      const began = performance.now();
      try {
        // Handed over and run to its end, most of it was never drawn: it is let go by, so that the ground is as it was left.
        if (from >= 0 && l.field.tick - from > 60) p.pass(l.field);
        from = l.field.tick;
        p.draw(g, l.field, cam.current, w, h, dpr, l.clock(), seconds, { ...l.shown, lead: at ? l.lead(byKey ? marked() : ground(...at), hit) : undefined, covered: l.covered() });
        trouble.drew();
      } catch (e) {
        if (faults++ < 3) console.error(e);
        g.reset?.();
        trouble.failed(now);
      }
      work = performance.now() - began;
    };
    raf = requestAnimationFrame(frame);
    const wheel = (e: WheelEvent) => { e.preventDefault(); const r = c.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); };
    c.addEventListener('wheel', wheel, { passive: false });
    const restored = () => p.afresh();
    c.addEventListener('contextrestored', restored);
    if (import.meta.env.DEV) (window as unknown as { __field?: unknown }).__field = { at: (x: number, y: number) => { const q = p.shows(x, y); return [(q.x / 10 - cam.current.x) * cam.current.z, (q.y / 10 - cam.current.y) * cam.current.z]; }, hit: (px: number, py: number) => hitAt(px, py, 20)?.id ?? null, mark: () => marked(), picture: p };
    return () => { cancelAnimationFrame(raf); c.removeEventListener('wheel', wheel); c.removeEventListener('contextrestored', restored); noise.close(); p.close(); picture.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.id, tries]);

  const local = (e: { clientX: number; clientY: number }): [number, number] => { const r = canvas.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const down = (e: React.PointerEvent) => {
    keyed.current = false;
    trip.current = null;
    canvas.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = { x: e.clientX, y: e.clientY, cx: cam.current.x, cy: cam.current.y, moved: fingers.current.size > 1, pinch: 0, mx: 0, my: 0 };
  };
  const move = (e: React.PointerEvent) => {
    if (e.movementX || e.movementY) keyed.current = false;
    const f = fingers.current;
    if (f.has(e.pointerId)) f.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    mouse.current = e.pointerType === 'mouse' ? local(e) : null;
    if (!d) return;
    if (f.size === 2) {
      const [a, b] = [...f.values()];
      const gap = Math.hypot(a.x - b.x, a.y - b.y);
      const [mx, my] = local({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      if (d.pinch) { cam.current.x -= (mx - d.mx) / cam.current.z; cam.current.y -= (my - d.my) / cam.current.z; zoomAt(gap / d.pinch, mx, my); }
      d.pinch = gap; d.mx = mx; d.my = my;
      return;
    }
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === 'touch' ? 10 : SLIP)) { d.moved = true; d.x = e.clientX; d.y = e.clientY; }
    if (d.moved) { cam.current.x = d.cx - (e.clientX - d.x) / cam.current.z; cam.current.y = d.cy - (e.clientY - d.y) / cam.current.z; held(cam.current); }
  };
  const up = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    const d = drag.current;
    drag.current = null;
    const [left] = fingers.current.values();
    if (left) { drag.current = { x: left.x, y: left.y, cx: cam.current.x, cy: cam.current.y, moved: true, pinch: 0, mx: 0, my: 0 }; return; }
    if (e.type === 'pointercancel' || !d || d.moved) return;
    const [px, py] = local(e);
    live.current.onTap(ground(px, py), hitAt(px, py, e.pointerType === 'touch' ? 17 : 5), e.shiftKey || e.ctrlKey || e.metaKey);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (by) {
      e.preventDefault();
      keyed.current = true;
      const far = (e.shiftKey ? 16 : 60) / cam.current.z;
      const p = picture.current;
      const from = marked();
      const q = p?.shows(from.x, from.y) ?? from;
      const plan = FIELDS[live.current.field.id];
      const to = p?.under(q.x + by[0] * far * 10, q.y + by[1] * far * 10) ?? q;
      const inside = (n: number, most: number) => Math.max(0, Math.min(most, Math.round(n)));
      mark.current = { x: inside(to.x, plan.w * CELL * 10 - 1), y: inside(to.y, plan.h * CELL * 10 - 1), on: null };
      follow();
    }
    const at = shownAt(marked(), cam.current);
    if (e.key === '+' || e.key === '=') zoomAt(1.2, ...at);
    if (e.key === '-') zoomAt(1 / 1.2, ...at);
    if (e.key === 'Enter') {
      e.preventDefault();
      // The first press shows the mark; the next taps what is under it, and that is whatever it was put on.
      if (!keyed.current) { keyed.current = true; follow(); return; }
      // Nor is anything sent to a mark that has gone out of sight: it is brought back first.
      if (at[0] < 0 || at[1] < 0 || at[0] > canvas.current!.clientWidth || at[1] > canvas.current!.clientHeight) { follow(); return; }
      const m = marked();
      live.current.onTap(m, m.on ?? hitAt(...at, 14), false);
    }
  };
  return (
    <>
      <canvas
        ref={canvas} className="bb-dale" data-testid="field-map" tabIndex={0} role="application"
        aria-label="The field. Arrow keys move the mark, plus and minus zoom, Enter chooses your company under the mark, or sends whoever is chosen there. E goes to the next of the enemy."
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={e => e.preventDefault()} onPointerLeave={() => { mouse.current = null; hover(null); }}
        onKeyDown={key} onFocus={e => { if (e.currentTarget.matches(':focus-visible')) keyed.current = true; }}
      />
      {NAMED[field.id].map(([id, label]) => <span key={id} ref={el => { if (el) names.current.set(id, el); else names.current.delete(id); }} className="bb-field-name" aria-hidden="true">{label}</span>)}
      <div ref={spot} className="bb-field-spot" data-testid="field-spot" aria-hidden="true" />
      <div ref={cross} className="bb-cross" aria-hidden="true" />
    </>
  );
});
export default FieldMap;
