/**
 * The still part of the picture at exactly the size of the screen, in tiles. Fitting a square of ground to the screen
 * is most of the labour of a frame where there is no graphics card, and the ground hardly ever changes: so it is fitted
 * once, and after that laid point for point, which costs a tenth as much. Used only while the view keeps its size;
 * whatever is fading or still to come is drawn the long way (scene.ts).
 */
const SIDE = 256;
interface Tile { c: HTMLCanvasElement; g: CanvasRenderingContext2D; sign: string; used: number }

export class Plates {
  /** `solid`: what is laid covers all of its tile, so nothing need be mixed with what is under it, which is twice as quick. */
  constructor(private readonly solid = false) {}
  private readonly tiles = new Map<string, Tile>();
  private readonly spare: Tile[] = [];
  private scale = 0;
  private frame = 0;

  /**
   * Lay the tiles over the canvas, whose top left corner is the point (X, Y) of the ground at this scale. `sign` says what
   * is in a piece of the ground, and `paint` draws it, with the ground's own measure already set.
   */
  draw(g: CanvasRenderingContext2D, scale: number, X: number, Y: number, sign: (x0: number, y0: number, x1: number, y1: number) => string, paint: (h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => void): void {
    this.frame++;
    if (scale !== this.scale) { for (const t of this.tiles.values()) this.spare.push(t); this.tiles.clear(); this.scale = scale; }
    const { width, height } = g.canvas;
    const s = SIDE / scale;
    g.setTransform(1, 0, 0, 1, 0, 0);
    let n = 0;
    for (let j = Math.floor(Y / SIDE); j * SIDE < Y + height; j++) for (let i = Math.floor(X / SIDE); i * SIDE < X + width; i++) {
      n++;
      const key = `${i}/${j}`;
      const now = sign(i * s, j * s, (i + 1) * s, (j + 1) * s);
      let t = this.tiles.get(key);
      if (!t) {
        t = this.spare.pop();
        if (!t) { const c = document.createElement('canvas'); c.width = c.height = SIDE; t = { c, g: c.getContext('2d', { alpha: !this.solid })!, sign: '', used: 0 }; }
        t.sign = '-';
        this.tiles.set(key, t);
      }
      t.used = this.frame;
      if (t.sign !== now) {
        t.g.setTransform(1, 0, 0, 1, 0, 0);
        t.g.clearRect(0, 0, SIDE, SIDE);
        t.g.setTransform(scale, 0, 0, scale, -i * SIDE, -j * SIDE);
        paint(t.g, i * s, j * s, (i + 1) * s, (j + 1) * s);
        t.sign = now;
      }
      g.drawImage(t.c, i * SIDE - X, j * SIDE - Y);
    }
    if (this.tiles.size > n * 1.3) for (const [k, t] of this.tiles) if (t.used < this.frame) { this.tiles.delete(k); this.spare.push(t); }
    while (this.spare.length > 12) empty(this.spare.pop()!);
  }
  /** Something more laid on what is there already, tile by tile, without any of it being painted again. Nothing is drawn on a tile unless `paint` is given a piece of the ground it touches. */
  more(paint: (h: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) => void): void {
    const s = SIDE / this.scale;
    for (const [key, t] of this.tiles) {
      const [i, j] = key.split('/').map(Number);
      t.g.setTransform(this.scale, 0, 0, this.scale, -i * SIDE, -j * SIDE);
      paint(t.g, i * s, j * s, (i + 1) * s, (j + 1) * s);
    }
  }
  /** Give the memory back. */
  clear(): void {
    for (const t of this.tiles.values()) empty(t);
    for (const t of this.spare) empty(t);
    this.tiles.clear();
    this.spare.length = 0;
  }
}
const empty = (t: Tile) => { t.c.width = t.c.height = 0; };
