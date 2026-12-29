/**
 * The noise of a field: arrows, guns, the shock of two lines, men shouting, hooves, and a horn when it begins; and when it
 * is over, wind and little else. Made by the browser as all the dale's sound is (sound.ts), off until somebody turns it on
 * there, and never able to throw into the game. It listens to the picture, so what is heard is what is seen, and how loud
 * by how near.
 */
import { Sounds, SILENT, safely, type Heard, type Now } from '../sound';
import type { FieldPicture } from './picture';
import type { Body, Event } from './ranks';

/** Milliseconds between one look round and the next. */
const EVERY = 150;

export class FieldNoise {
  private readonly own: boolean;
  private readonly sounds: Sounds;
  private bodies: Body[] = [];
  private view = { x: 0, y: 0, reach: 1000 };
  private at = 0;
  private moved = 0;
  private begun = false;
  private ended = false;
  private seconds = 0;
  /** The last tick each company was heard shooting, so that a volley is one sound and not thirty. */
  private readonly shot = new Map<string, number>();

  /** Give it the game's own `Sounds` where there is one: a page may have only so many. */
  constructor(private readonly picture: FieldPicture, sounds?: Sounds) {
    this.own = !sounds;
    this.sounds = sounds ?? new Sounds();
    picture.heard = (e, b, view, gone) => safely(() => this.hear(e, b, view, gone), undefined);
  }
  close(): void { this.picture.heard = null; if (this.own) this.sounds.close(); }

  /** How loud a place is from here, and to which side it lies. What is off the screen is heard, but less. */
  private near(x: number, y: number): [number, number] {
    const { x: vx, y: vy, reach } = this.view;
    const d = Math.hypot(x - vx, (y - vy) * 1.3);
    // From high above, everything is further off.
    const high = Math.min(1, 900 / Math.max(300, reach));
    return [Math.max(0.05, Math.min(1, 1.25 - d / (reach * 1.5 + 260))) * (0.45 + 0.55 * high), Math.max(-1, Math.min(1, (x - vx) / Math.max(300, reach)))];
  }

  private hear(events: readonly Event[], bodies: Iterable<Body>, view: { x: number; y: number; reach: number }, gone: number): void {
    const now = performance.now();
    this.view = view;
    this.seconds += gone;
    if (gone > 0) this.moved = now;
    this.sounds.setStill(now - this.moved > 350);
    if (!this.sounds.awake) return;
    if (!this.begun && gone > 0) { this.begun = true; this.sounds.tell('horn', 0.8); }
    for (const e of events) {
      const [loud, x] = this.near(e.x, e.y);
      if (e.t === 'gun') this.sounds.tell('gun', Math.max(0.35, loud), x);
      else if (e.t === 'meet') this.sounds.tell('shock', Math.max(0.3, loud) * (e.horse ? 1.15 : 1), x);
      else if (e.t === 'break') this.sounds.tell('shout', loud, x);
      else if (e.t === 'arrow') { const k = `${Math.round(e.x / 160)}/${Math.round(e.y / 160)}`; if (this.seconds - (this.shot.get(k) ?? -9) > 1.6) { this.shot.set(k, this.seconds); this.sounds.tell('volley', loud, x); } }
    }
    if (now - this.at < EVERY) return;
    this.at = now;
    this.bodies = [...bodies];
    this.sounds.tick(() => this.look(), this.seconds);
  }

  /** What there is to be heard, moment by moment, besides what has just happened. */
  private look(): Heard {
    const now: Now[] = [];
    let fights = 0;
    // Where many are at it no more shout at once than where a few are, or it is only a din.
    const all = this.bodies.reduce((n, b) => n + Number(b.men.length > 0 && b.c.state === 'fight'), 0);
    for (const b of this.bodies) {
      if (!b.men.length) continue;
      const [loud, x] = this.near(b.x, b.y);
      const many = Math.min(1, b.men.length / 30);
      if (b.c.state === 'fight') { fights++; now.push({ kind: 'clash', every: 0.2 / many, loud: loud * 0.8, x }, { kind: 'shout', every: 2.6 * Math.max(1, all * 0.6), loud: loud * 0.8, x }); }
      else if (b.v > 8) {
        const horse = b.kit.arm === 'horse';
        now.push({ kind: horse ? 'hooves' : 'feet', every: 0.45, loud: loud * many * (b.v > 26 ? 1 : 0.55), x });
        if (b.c.order.do === 'charge' && b.v > 26) now.push({ kind: 'charge', every: 1.2, loud, x });
      }
    }
    const won = this.picture.over;
    if (won && !this.ended) { this.ended = true; this.sounds.tell('cheer', 0.8); }
    // A quiet field after: wind, and rooks.
    if (won && !fights) now.push({ kind: 'rook', every: 9, loud: 0.35, x: 0.4 });
    return { bed: { ...SILENT, wind: won ? 0.85 : 0.45, thin: this.picture.land.season === 3 ? 0.8 : 0.2, rain: this.picture.rains ? 0.7 : 0, river: this.picture.land.wet ? 0.3 : 0 }, where: {}, strokes: [], now };
  }
}
