import re,os,shutil
D=os.path.dirname(os.path.abspath(__file__))+'/'; B=D+'../../packages/bird-and-bastard/src/'
def rd(p): return open(p).read()
def one(s,a,b,n=1):
    assert s.count(a)==n,(s.count(a),a[:90]); return s.replace(a,b)
def ground(s,code):
    i=s.index("      // Flat colours, each"); j=s.index("      const v = pack(R, G, B);"); return s[:i]+code+s[j:]
HEAD="""      const w = fbm(x * 0.0125, y * 0.02);
      const wet = gr.read(gr.water, x, y);
      const edge = (0.3 - wet) * TY + (w - 0.5) * 7;
      const set = (t: readonly number[], k = 1) => { R = t[0] * k; G = t[1] * k; B = t[2] * k; };
      const up = h0 + (w - 0.5) * 70;
      const moss = gr.read(gr.moss, x, y) > 0.3 + (w - 0.5) * 0.5;
      const shade = gr.read(gr.shade, x, y);
      const steep = gr.read(gr.crag, x, y);
      const rocky = h0 > 60 || steep > 0.1 ? noise(x * 0.028 + 20, y * 0.045) : 0;
      const cr = rocky ? Math.min(1, smooth((rocky - 0.6) * 7) * smooth((h0 - 80) / 90) + steep * 1.3) : 0;
      const beck = gr.read(gr.beck, x, y);
      void set; void beck; void cr; void rocky; void moss; void up; void shade; void NOISE; void SUN; void DARK; void PEAT; void SNOW; void shingle; void water; void floor; void rough; void brack; void high; void crag; void put;
"""
def css(s,v,extra=''):
    return s+"\n:root, :root[data-theme=dark], html {"+';'.join(f'--{k}: {x} !important' for k,x in v.items())+"}\n"+extra
def write(n,files):
    for p,t in files.items(): open(f'{D}{n}/src/{p}','w').write(t)
art,paint,scene,dale,sty,store=[rd(B+p) for p in ('game/art.js','game/paint.ts','game/scene.ts','components/Dale.tsx','styles.css','game/groundStore.ts')]
def tree_by(s,body):
    i=s.index("/* Trees by kind"); j=s.index("export function sheep("); return s[:i]+body+s[j:]
nograss=re.sub(r"for \(let i = 0; i < 170; i\+\+\)","for (let i = 0; i < 0; i++)",store)

# ---------------------------------------------------------------- 1 pixel
a=rd(D+'painted-art.js')
a=one(a,"css(k < 1 ? mix([34, 42, 52], hex(h), k) : mix(hex(h), [255, 252, 238], k - 1));","{ const c = hex(h), m = (c[0] + c[1] + c[2]) / 3, v = c.map(q => m + (q - m) * 1.7 + 12); return css(k < 1 ? mix([30, 22, 28], v, k) : mix(v, [255, 246, 200], k - 1)); };")
a=one(a,"thatch: '#94805a'","thatch: '#a8843c'"); a=one(a,"slate: '#5f6b6e'","slate: '#54708a'")
a=a.replace("rgba(28,36,40,.27)","rgba(10,14,20,.5)")
sc=one(scene,"res = 2.4","res = 1"); sc=one(sc,"edge(c, 0.6 * res)","edge(c, 1)")
sc=one(sc,"g.imageSmoothingQuality = 'high';","g.imageSmoothingEnabled = false;")
sc=one(sc,"const size = Math.max(1.22, 1.36 / Math.sqrt(cam.z));","const size = 1.12;")
d=one(dale,"const dpr = Math.min(2, window.devicePixelRatio || 1);","const dpr = 0.5;")
d=one(d,"cam.current.z = w < 600 ? 0.95 : 1.15;","cam.current.z = 2;")
d=one(d,"      if (mark.current) {\n        if (l.marker","      pixels(g, c.width, c.height);\n      if (mark.current) {\n        if (l.marker")
d+="""
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Every channel to a few steps, the remainder scattered by a fixed pattern, as a 256 colour screen did it. */
function pixels(g: CanvasRenderingContext2D, w: number, h: number): void {
  const im = g.getImageData(0, 0, w, h); const d = im.data; const n = 20;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const b = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * n; d[i] = Math.round((d[i] + b) / n) * n; d[i + 1] = Math.round((d[i + 1] + b) / n) * n; d[i + 2] = Math.round((d[i + 2] + b) / n) * n; }
  g.putImageData(im, 0, 0);
}
"""
p=paint
i=p.index("const TINT = ["); j=p.index("].map(r => r.map(hex));")
p=p[:i]+"const TINT = Array(4).fill(['#2f6aa8', '#5c8f2c', '#769a34', '#9a7c38', '#87903c', '#84868a', '#7fb8e0', '#dcecf2']"+p[j:].replace("].map(r => r.map(hex));",").map((r: string[]) => r.map(hex));",1)
p=ground(p,HEAD+"""      const n1 = NOISE[(((y >> 0) & 255) << 8) | ((x >> 0) & 255)] - 0.5; const n2 = NOISE[((((y >> 1) + 31) & 255) << 8) | (((x >> 1) + 17) & 255)] - 0.5;
      let lit = 1;
      if (edge < 0) { set(water, edge > -3 ? 1.25 : 1); lit = 1 + n2 * 0.1 + (noise(x * 0.09 + (y >> 2) * 7.3, (y >> 2) * 1.7) > 0.68 && (y & 3) < 1 ? 0.5 : 0); }
      else {
        set(floor); put(rough, smooth((w - 0.42) * 4) * 0.8); if (up > 40) put(brack, smooth((up - 40) / 40) * smooth((noise(x * 0.016 + 8, y * 0.03) - 0.3) * 4)); if (up > 120) put(high, smooth((up - 120) / 40));
        if (moss) { set([88, 66, 40]); if (noise(x * 0.05, y * 0.11) > 0.66) set(water, 0.85); }
        if (cr > 0.3) set(crag, 0.7 + noise(x * 0.12, y * 0.07) * 0.8);
        if (edge < 4) set([186, 160, 104]);
        if (beck > 0.62) set(water, 1.15);
        lit = 1.0 + shade * 1.9 + n1 * 0.13 + n2 * 0.2;
      }
      if (lit > 1) put(SUN, Math.min(0.4, (lit - 1) * 0.6)); else put(DARK, Math.min(0.6, (1 - lit) * 0.95));
""")
write('pixel',{'game/art.js':a,'game/scene.ts':sc,'components/Dale.tsx':d,'game/paint.ts':p,'game/groundStore.ts':nograss,'styles.css':css(sty,{'slate':'#4a3018','slate-2':'#5f4022','slate-3':'#765230','slate-rule':'#a07840','lime':'#fff0c8','lime-soft':'#e0c48c','gorse':'#ffc820'},'.bb-dale{image-rendering:pixelated}.bb-slate{border-image:none;box-shadow:inset 0 0 0 2px #a07840,inset 0 0 0 4px #2a1a0c}')})

# ---------------------------------------------------------------- 2 model village
a=art
a=one(a,"wattle: '#b8894a', timber: '#e0c48c', stone: '#a3a199', lime: '#f0ead6', dressed: '#c2bba4'","wattle: '#d8b98c', timber: '#f0dfc0', stone: '#c4c0ba', lime: '#fbf5ea', dressed: '#ded6c6'")
a=one(a,"turf: '#6f9038', thatch: '#d0a048', board: '#96703e', slate: '#5a7f9c'","turf: '#9dc07a', thatch: '#e8b96a', board: '#b98f66', slate: '#7e93b8'")
a=one(a,"mix([26, 24, 34], hex(h), k)","mix([74, 78, 120], hex(h), k)")
a=one(a,"const STEP3 = lit => (lit > 0.62 ? 1.12 : lit > 0.3 ? 0.9 : 0.62);","const STEP3 = lit => 0.66 + lit * 0.44;")
i=a.index("  thatchTex(s, k, c) {"); j=a.index("  shadow(o, L, D, H) {")
a=a[:i]+"  thatchTex(s, k, c) { this.patch(s, 0, 0.86, 1, 0.14, tone(c, k * 0.86)); }\n  snowTex() {}\n  turfTex() {}\n  boardTex(s, k, c) { this.thatchTex(s, k, c); }\n  slateTex(s, k, c) { this.patch(s, 0, 0.5, 1, 0.5, tone(c, k * 0.93)); }\n  stoneTex() {}\n  dressedTex() {}\n  limeTex() {}\n  timberTex(s, k) { const [w] = this.size(s), n = Math.max(2, Math.round(w / 9)); for (let i = 0; i <= n; i++) this.patch(s, i / n - 0.8 / w, 0, 1.6 / w, 1, tone('#a87850', k)); }\n  wattleTex() {}\n\n"+a[j:]
i=a.index("  ink(a, b, w = 0.9, alpha = 1) {"); j=a.index("  on(s, u, v) {")
a=a[:i]+"  ink(a, b, w = 0.9, alpha = 1) { if (w < 1) return; const g = this.g; g.strokeStyle = '#8a6a50'; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); void alpha; }\n"+a[j:]
a=a.replace("rgba(16,22,30,.42)","rgba(52,58,110,.2)").replace("g.strokeStyle = INK; g.lineWidth = 0.6; g.stroke();","").replace("g.strokeStyle = INK; g.lineWidth = 0.45; g.stroke();","").replace("g.strokeStyle = INK; g.lineWidth = 0.95; g.stroke();","").replace("g.strokeStyle = INK; g.lineWidth = 0.7; g.stroke();","").replace("g.fillStyle = '#1b1713';","g.fillStyle = '#6b5a66';").replace("u.fillStyle = INK;","u.fillStyle = '#ffffff';")
a=tree_by(a,"""const LEAF = { oak: ['#86c06a', '#6aac5c', '#e8935a'], ash: ['#a0cc74', '#84bc68', '#f0b45c'], birch: ['#b4d880', '#9ccc74', '#f4cc68'], thorn: ['#f2dfe6', '#8cbc74', '#d87a68'] };
export function tree(g, kind, seed, season) {
  const r = stream(seed * 7 + kind.length), h = { oak: 28, ash: 34, birch: 32, thorn: 15 }[kind] * (0.85 + r() * 0.35), w = h * { oak: 0.44, ash: 0.34, birch: 0.26, thorn: 0.46 }[kind], c = season === 3 ? '#eef3fa' : LEAF[kind][season];
  g.fillStyle = 'rgba(52,58,110,.2)'; g.beginPath(); g.ellipse(w * 0.6, 0.6, w, w * 0.3, 0, 0, 7); g.fill();
  g.fillStyle = '#a07a60'; g.fillRect(-h * 0.04, -h * 0.34, h * 0.08, h * 0.35);
  const tier = (y0, y1, q) => { const n = 6, p = []; for (let i = 0; i <= n; i++) { const t = i / n * Math.PI; p.push([-Math.cos(t) * q, y0 + Math.sin(t) * q * 0.32]); } for (let i = 0; i < n; i++) { g.fillStyle = tone(c, 1.18 - i / (n - 1) * 0.5); g.beginPath(); g.moveTo(0, y1); g.lineTo(...p[i]); g.lineTo(p[i + 1][0] + 0.25, p[i + 1][1]); g.closePath(); g.fill(); } };
  if (kind === 'ash' || kind === 'birch') { tier(-h * 0.22, -h * 0.72, w); tier(-h * 0.46, -h, w * 0.76); return; }
  // A round tree, cut from a few flat faces.
  const y = -h * 0.6, ring = (k, q) => Array.from({ length: 9 }, (_, i) => { const t = i / 8 * Math.PI * 2; return [Math.cos(t) * w * q, y + k * h * 0.34 + Math.sin(t) * w * q * 0.34]; });
  const A = [0, y - h * 0.38], up = ring(-0.45, 0.7), mid = ring(0.25, 1), low = ring(0.95, 0.55);
  const quad = (p, k) => { g.fillStyle = tone(c, k); g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); };
  quad(mid, 0.8); quad(low, 0.7);
  for (let i = 0; i < 4; i++) { const s = 1.0 - i * 0.02 + (i / 3) * 0; void s; }
  for (let i = 0; i < 4; i++) { const L = (3 - i) / 3 * -0.42; quad([mid[i], mid[i + 1], low[i + 1], low[i]], 0.74 - L * 0.5); }
  for (let i = 0; i < 4; i++) { const L = (3 - i) / 3; quad([up[i], up[i + 1], mid[i + 1], mid[i]], 0.8 + L * -0 + i / 3 * 0.34); }
  for (let i = 0; i < 8; i++) quad([A, up[i], up[i + 1]], 1.0 + Math.cos((i + 0.5) / 8 * 6.283 - 3.6) * 0.2);
}
""")
sc=one(scene,"    if (!key.startsWith('field')) edge(c, 0.6 * res);\n","")
sc=sc.replace("line: '#1b1713'","line: '#ffffff'").replace("rgba(16,22,30,.42)","rgba(52,58,110,.2)").replace("'#2f6fd6';","'#5b8def';")
sc=one(sc,"['#5a3f1e', '#c79a56', '#a17a3e']","['#e9cfa0', '#f3dfb6', '#f3dfb6']"); sc=one(sc,"[[6.8, '#2e2b26', []]","[[6.8, '#c9c4d0', []]"); sc=one(sc,"'#c9c6ba', []]","'#eeeaf0', []]"); sc=one(sc,"'#77736a', [0.9, 3.4]","'#dcd6e2', [0.9, 3.4]")
sc=one(sc,"['#c0392b', '#2f6fd6', '#e0a526', '#3f9142', '#8e44ad']","['#f0756a', '#5b8def', '#ffc94d', '#58b884', '#b07ce0']")
sc=one(sc,"plough: ['#9a6a38', '#6b4522']","plough: ['#c99a72', '#b5845c']"); sc=one(sc,"green: ['#8fb844', '#5f9430']","green: ['#a8d47c', '#8cc068']"); sc=one(sc,"gold: ['#f0c848', '#c08e24']","gold: ['#ffdc7a', '#f0bc50']"); sc=one(sc,"stubble: ['#d2aa58', '#a07c38']","stubble: ['#ecd096', '#dcb878']")
sc=one(sc,"g.strokeStyle = '#3a2a14'; g.lineWidth = 0.9; g.lineJoin = 'miter';","g.strokeStyle = 'rgba(0,0,0,0)';")
sc=sc.replace("g.strokeStyle = '#1b1713'; g.lineWidth = 0.8; g.stroke();","").replace("tone('#a3a39c'","tone('#c8c4cc'").replace("'#8d959a'","'#ffffff'").replace("'#e2e7e9'","'#ffffff'")
p=ground(paint,HEAD+"""      // Flat triangles from node to node, each one colour by its ground and its slope.
      const mp = gr.map; const fy = Math.max(0, Math.min(mp.h - 1.01, y / TY - 0.5)); const J = Math.floor(fy); const V = fy - J;
      const U = x / 34 - 0.5 - (J & 1) / 2; const I = Math.floor(U); const F = U - I; const down = Math.abs(F - 0.5) <= 0.5 * (1 - V); const K = F < 0.5 ? I : I + 1;
      const key = J * 1024 + (down ? I : K) * 2 + (down ? 0 : 1);
      let tr = tris.get(key);
      if (!tr) {
        const N = (r: number, c: number) => Math.min(mp.h - 1, r) * mp.w + Math.max(0, Math.min(mp.w - 1, c)); const o = J & 1;
        const a = down ? [N(J, I), N(J, I + 1), N(J + 1, I + o)] : [N(J + 1, K - 1 + o), N(J + 1, K + o), N(J, K)];
        const H = a.map(n => mp.height[n] * 6); const sx = (H[1] - H[0]) / 34; const sy = (down ? 1 : -1) * (H[2] - (H[0] + H[1]) / 2) / TY;
        const kinds = a.map(n => mp.ground[n]); const has = (q: string, n: number) => kinds.filter(z => z === q).length >= n; const top = Math.max(...a.map(n => mp.height[n]));
        const base = has('c', 1) ? [186, 180, 192] : has('s', 2) ? [150, 138, 110] : top > 22 ? [196, 200, 150] : top > 12 ? [206, 200, 128] : top > 5 ? [178, 208, 122] : [150, 200, 108];
        const l = 1 + Math.max(-0.4, Math.min(0.3, sx * 0.8 - sy * 0.3)) + (NOISE[(key * 7919) & 65535] - 0.5) * 0.09;
        const q = l > 1 ? base.map((c, i) => c + ([255, 250, 214][i] - c) * (l - 1) * 1.2) : base.map((c, i) => c + ([74, 84, 140][i] - c) * (1 - l) * 1.1);
        tris.set(key, (tr = q));
      }
      set(tr);
      if (edge < 3.5) set([240, 224, 180]);
      if (edge < 0) set(edge < -7 ? [96, 172, 222] : [132, 200, 232]);
      if (beck > 0.62 && edge >= 0) set([132, 200, 232]);
      if (season === 3 && edge >= 0) put([244, 247, 252], 0.86);
""")
p=one(p,"  const out = new Uint32Array(CHUNK * CHUNK);","  const out = new Uint32Array(CHUNK * CHUNK);\n  const tris = new Map<number, number[]>();")
write('model',{'game/art.js':a,'game/scene.ts':sc,'game/paint.ts':p,'game/groundStore.ts':nograss,'styles.css':css(sty,{'slate':'#fdf8ef','slate-2':'#f3ebdc','slate-3':'#e9dfcc','slate-rule':'#d3c6ae','lime':'#3a3550','lime-soft':'#6b6480','gorse':'#ffc94d','on-gorse':'#3a3550','rust-ink':'#c0483c','moss-ink':'#2f8a5c','kit-text':'#3a3550'},'.bb-slate{border-radius:12px}.bb-bar,.bb-side{border-radius:0!important}')})

# ---------------------------------------------------------------- 3 manuscript
a=art
a=one(a,"INK = '#1b1713';","INK = '#4a2c18';")
a=one(a,"wattle: '#b8894a', timber: '#e0c48c', stone: '#a3a199', lime: '#f0ead6', dressed: '#c2bba4'","wattle: '#e6c78c', timber: '#f6e6c0', stone: '#d9cdb4', lime: '#fbf3dc', dressed: '#eadfc6'")
a=one(a,"turf: '#6f9038', thatch: '#d0a048', board: '#96703e', slate: '#5a7f9c'","turf: '#7d9a5a', thatch: '#d2562e', board: '#c98a3c', slate: '#2f55a4'")
a=one(a,"mix([26, 24, 34], hex(h), k)","mix([120, 70, 40], hex(h), k)")
a=one(a,"(lit > 0.62 ? 1.12 : lit > 0.3 ? 0.9 : 0.62)","(lit > 0.5 ? 1.02 : 0.84)")
a=one(a,"    const [w, h] = this.size(s), rows = Math.max(2, Math.round(h / 4.2)), dark = tone(c, k * 0.7), pale = tone(c, k * 1.14);\n    for","    const [w, h] = this.size(s), rows = Math.max(2, Math.round(h / 4.2)), dark = tone(c, k * 0.72), pale = '#f6c65a';\n    for")
a=a.replace("rgba(16,22,30,.42)","rgba(120,80,40,.2)")
a=tree_by(a,"""const LEAF = { oak: ['#5f8f4a', '#3f7a48', '#d08a2c'], ash: ['#7aa352', '#5a8f50', '#dca83a'], birch: ['#8fb05a', '#74a052', '#e6bc48'], thorn: ['#f3d9d0', '#6a9450', '#b8442c'] };
export function tree(g, kind, seed, season) {
  // As a limner drew them: a mushroom of leaves on a waving stem, every leaf set down in order.
  const r = stream(seed * 7 + kind.length), h = { oak: 30, ash: 34, birch: 32, thorn: 16 }[kind] * (0.88 + r() * 0.3), w = h * { oak: 0.42, ash: 0.34, birch: 0.27, thorn: 0.44 }[kind], c = LEAF[kind][Math.min(2, season)];
  g.lineCap = 'round'; for (const [col, q] of [[INK, h * 0.1 + 1.4], ['#c98a4c', h * 0.1]]) { g.strokeStyle = col; g.lineWidth = q; g.beginPath(); g.moveTo(-h * 0.04, 1); g.quadraticCurveTo(h * 0.05, -h * 0.2, 0, -h * 0.46); g.stroke(); }
  const heads = kind === 'oak' ? [[-w * 0.5, -h * 0.5, 0.58], [w * 0.5, -h * 0.5, 0.58], [0, -h * 0.72, 0.68]] : [[0, -h * 0.62, 1]];
  for (const [x, y, k] of heads) {
    const X = w * k, Y = h * 0.34 * (heads.length > 1 ? 0.66 : 1); g.fillStyle = season === 3 ? '#f4ecd6' : tone(c, 0.9); g.strokeStyle = INK; g.lineWidth = 0.9; g.beginPath(); g.ellipse(x, y, X, Y, 0, 0, 7); g.fill(); g.stroke();
    g.fillStyle = season === 3 ? '#cdbf9c' : tone(c, 1.45); for (let v = -Y + 2.4; v < Y - 1; v += 3.1) { const span = X * Math.sqrt(1 - (v / Y) ** 2) - 1.4; for (let u = -span; u <= span; u += 3.2) { g.beginPath(); g.ellipse(x + u, y + v, 1.15, 0.7, -0.6, 0, 7); g.fill(); } }
  }
}
""")
a=a.replace("LINEN = '#fff3cf'","LINEN = '#fffaf0'")
sc=one(scene,"edge(c, 0.6 * res)","edge(c, 0.35 * res)"); sc=sc.replace("d.data[i] = 27; d.data[i + 1] = 23; d.data[i + 2] = 19;","d.data[i] = 74; d.data[i + 1] = 44; d.data[i + 2] = 24;").replace("line: '#1b1713'","line: '#4a2c18'").replace("rgba(16,22,30,.42)","rgba(120,80,40,.2)").replace("'#2f6fd6';","'#c23a22';")
sc=one(sc,"['#5a3f1e', '#c79a56', '#a17a3e']","['#8a5a30', '#f8ecc8', '#e8d29c']"); sc=one(sc,"[[6.4, mud[0], 1], [4.6, mud[1], 1]","[[5.2, mud[0], 1], [3.9, mud[1], 1]")
sc=one(sc,"[[6.8, '#2e2b26', []]","[[6, '#4a2c18', []]"); sc=one(sc,"'#c9c6ba', []]","'#e9dcb8', []]"); sc=one(sc,"'#77736a', [0.9, 3.4]","'#8a5a30', [0.7, 3.6]")
sc=one(sc,"['#c0392b', '#2f6fd6', '#e0a526', '#3f9142', '#8e44ad']","['#c23a22', '#2f55a4', '#e0a526', '#4a8a4c', '#8a3a7c']")
sc=one(sc,"plough: ['#9a6a38', '#6b4522']","plough: ['#d9a86c', '#8a5a30']"); sc=one(sc,"green: ['#8fb844', '#5f9430']","green: ['#b4c878', '#5a8f50']"); sc=one(sc,"gold: ['#f0c848', '#c08e24']","gold: ['#f6cc4c', '#b07820']"); sc=one(sc,"stubble: ['#d2aa58', '#a07c38']","stubble: ['#f0d898', '#b88c48']")
sc=sc.replace("tone('#a3a39c'","tone('#cfc3a8'").replace("g.strokeStyle = '#1b1713'; g.lineWidth = 0.8;","g.strokeStyle = '#4a2c18'; g.lineWidth = 0.7;").replace("'#5f9c36'","'#eedcae'")
p=ground(paint,HEAD+"""      const spk = NOISE[(((y >> 1) & 255) << 8) | ((x >> 1) & 255)];
      set([240, 224, 180], 0.985 + (w - 0.5) * 0.09);
      if (spk > 0.985) set([222, 198, 146]);
      if (up < 26) put([176, 194, 112], 0.62); else if (up < 60) put([206, 200, 120], 0.45); else if (up < 120 && noise(x * 0.016 + 8, y * 0.03) > 0.46) put([222, 160, 92], 0.5);
      // A tuft here and there, drawn with three strokes.
      const gx = Math.floor(x / 26); const gyy = Math.floor(y / 18); const q = NOISE[((gyy & 255) << 8) | (gx & 255)]; const lx = x - gx * 26 - 6 - q * 12; const ly = y - gyy * 18 - 5 - q * 6;
      if (q > 0.45 && up < 120 && ly >= 0 && ly < 4 && (Math.abs(lx) < 0.6 || Math.abs(Math.abs(lx) - (4 - ly) * 0.8) < 0.6)) set([112, 128, 58]);
      if (moss) { set([206, 168, 112]); if ((y % 6) === 0 && noise(x * 0.12, (y / 6) * 3.1) > 0.5) set([122, 78, 42]); if (noise(x * 0.05, y * 0.11) > 0.68) set([96, 136, 190]); }
      // Hills as a map-maker's terraces, each step a line of brown ink.
      const at = (t: number) => Math.floor(t / 15); const right = gr.heightAt(x + 1, y);
      if (h0 > 12 && (at(h0) !== at(next) || at(h0) !== at(right))) set([166, 116, 66]);
      if (cr > 0.42) { const f = noise(x * 0.11, y * 0.06); set(f > 0.5 ? [236, 226, 204] : [196, 178, 148]); if (Math.abs(f - 0.5) < 0.025) set([90, 56, 32]); }
      if (edge < 0) { set([58, 98, 172]); const b2 = -edge + Math.sin(x * 0.16) * 0.9; if (b2 % 4.2 < 1.1 && b2 > 1.5) set([214, 226, 240]); }
      if (Math.abs(edge) < 1) set([74, 44, 24]);
      if (beck > 0.6 && edge > 0) set(beck > 0.7 ? [58, 98, 172] : [74, 44, 24]);
      if (season === 3 && edge > 1) put([252, 248, 236], 0.7);
""")
write('manuscript',{'game/art.js':a,'game/scene.ts':sc,'game/paint.ts':p,'game/groundStore.ts':nograss,'styles.css':css(sty,{'slate':'#f4e6c0','slate-2':'#ecd9a8','slate-3':'#e2cb92','slate-rule':'#b98a48','lime':'#3a2010','lime-soft':'#6e4a2c','gorse':'#e0a526','on-gorse':'#2a1608','rust-ink':'#a82a16','moss-ink':'#2f6a34','kit-text':'#3a2010'},'.bb-side,.bb-bar{box-shadow:inset 0 0 0 3px #f4e6c0,inset 0 0 0 5px #c23a22,inset 0 0 0 7px #e0a526,inset 0 0 0 8px #4a2c18}.bb-bar{padding:16px 22px!important}.bb-side{padding:22px!important}.bb-side h2::first-letter{color:#c23a22;font-size:1.6em}.bb-group{box-shadow:0 0 0 2px #c23a22,0 0 0 3px #4a2c18!important}')})

# ---------------------------------------------------------------- W woodcut
a=art
a=one(a,"INK = '#1b1713';","INK = '#111111';")
a=one(a,"export const tone = (h, k) => css(","let GOLD = 0;\nexport const tone = (h, k) => { if (GOLD) return k > 0.8 ? '#f2b91e' : '#8a5f00'; const c = hex(h), l = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * k; return l > 104 ? '#f7f5ee' : '#111111'; };\nconst tone0 = (h, k) => css(")
a=a.replace("wash = tone(colour, STEP3(lit)), k = STEP3(lit);","wash = '#f7f5ee', k = STEP3(lit);")
i=a.index("  thatchTex(s, k, c) {"); j=a.index("  shadow(o, L, D, H) {")
a=a[:i]+"""  lines(s, k, gap, down) { const [w, h] = this.size(s), n = Math.round((down ? w : h) / gap), q = k > 1 ? 0.55 : k > 0.8 ? 0.95 : 1.7; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (down) this.rule(s, t, 0.02, t, k > 1 ? 0.55 + ((i * 7) % 5) * 0.09 : 1, INK, q); else this.rule(s, 0, t, 1, t, INK, q); } }
  thatchTex(s, k) { this.lines(s, k, 2.7, 1); this.rule(s, 0, 0.1, 1, 0.1, INK, 0.9); }
  snowTex() {}
  turfTex(s, k) { this.lines(s, 0.7, 3, 1); void k; }
  boardTex(s, k) { this.lines(s, Math.min(k, 0.9), 3.2, 1); }
  slateTex(s, k) { this.patch(s, 0, 0, 1, 1, INK); const [w, h] = this.size(s), rows = Math.max(3, Math.round(h / 3.4)); for (let i = 0; i < rows; i++) for (let u = (i % 2) * 2 / w; u < 1; u += 4 / w) this.patch(s, u, i / rows + 0.02, 2.9 / w, (k > 1 ? 0.62 : 0.3) / rows, '#f7f5ee'); }
  stoneTex(s, k) { const [w, h] = this.size(s), rows = Math.max(2, Math.round(h / 3.2)); if (k < 0.8) this.patch(s, 0, 0, 1, 1, INK); const c = k < 0.8 ? '#f7f5ee' : INK; for (let i = 0; i < rows; i++) { this.rule(s, 0, i / rows, 1, i / rows, c, 0.6); for (let u = (i % 2) * 2.2 / w; u < 1; u += 4.6 / w) this.rule(s, u, i / rows, u, (i + 1) / rows, c, 0.6); } }
  dressedTex(s, k) { this.stoneTex(s, k); }
  limeTex(s, k) { if (k < 1) this.lines(s, 0.9, 3, 0); }
  timberTex(s, k) { if (k < 0.8) this.lines(s, 0.9, 2.6, 0); const [w] = this.size(s), n = Math.max(2, Math.round(w / 8)); for (let i = 0; i <= n; i++) this.patch(s, i / n - 0.9 / w, 0, 1.8 / w, 1, INK); this.patch(s, 0, 0.42, 1, 0.13, INK); }
  wattleTex(s, k) { this.lines(s, k < 0.8 ? 0.7 : 0.9, 2.6, 0); }

"""+a[j:]
a=a.replace("rgba(16,22,30,.42)","rgba(17,17,17,1)")
a=tree_by(a,"""export function tree(g, kind, seed, season) {
  // Black crowns, with the light cut out of them in curved strokes.
  const r = stream(seed * 7 + kind.length), h = { oak: 30, ash: 34, birch: 32, thorn: 15 }[kind] * (0.88 + r() * 0.3), w = h * { oak: 0.46, ash: 0.36, birch: 0.27, thorn: 0.48 }[kind];
  g.fillStyle = INK; g.fillRect(-h * 0.045, -h * 0.4, h * 0.09, h * 0.41); g.beginPath(); g.ellipse(w * 0.5, 0.5, w * 0.8, w * 0.16, 0, 0, 7); g.fill();
  if (season === 3) { g.strokeStyle = INK; g.lineCap = 'round'; const limb = (x, y, a, l, d) => { const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.lineWidth = d * 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); if (d > 1) for (const k of [-1, 0, 1]) limb(X, Y, a + k * 0.55 + (r() - 0.5) * 0.3, l * 0.64, d - 1); }; limb(0, -h * 0.3, -1.57, h * 0.3, 4); return; }
  const lobes = []; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; lobes.push([Math.cos(a) * w * 0.62, -h * 0.62 + Math.sin(a) * h * 0.24, h * 0.14]); } lobes.push([0, -h * 0.62, h * 0.24]);
  g.beginPath(); for (const [x, y, q] of lobes) { g.moveTo(x + q, y); g.ellipse(x, y, q, q * 0.92, 0, 0, 7); } g.fill();
  g.strokeStyle = '#f7f5ee'; g.lineCap = 'round';
  for (const [x, y, q] of lobes) for (let k = 0; k < 3; k++) { const R = q * (0.82 - k * 0.26); if (R < 0.8) continue; g.lineWidth = (season === 2 ? 1.25 : 0.95) - k * 0.15; g.beginPath(); g.ellipse(x, y, R, R * 0.9, 0, 3.2, x > w * 0.3 ? 4.3 : 5.3); g.stroke(); }
}
""")
a=one(a,"  if (!load) return; const lit","  if (!load) return; GOLD = 1; const lit"); a=one(a,"  })[load]?.();\n","  })[load]?.(); GOLD = 0;\n")
a=a.replace("LINEN = '#fff3cf'","LINEN = '#ffffff'").replace("u.fillStyle = INK;","u.fillStyle = '#ffffff';")
# woodcut: raw colours inside loads go gold too
i=a.index("export function drawLoad("); j=a.index("export function pony("); b=a[i:j]; b=re.sub(r"g\.fillStyle = '#[0-9a-f]{6}'","g.fillStyle = '#f2b91e'",b); b=re.sub(r"line\('#[0-9a-f]{6}'","line('#111111'",b); a=a[:i]+b+a[j:]
sc=scene
sc=one(sc,"    if (!key.startsWith('field')) edge(c, 0.6 * res);\n","    cut(c); if (!key.startsWith('field')) edge(c, 0.45 * res);\n")
sc+="""
/** Black or white and nothing else. */
function cut(c: HTMLCanvasElement): void { const g = c.getContext('2d')!; const im = g.getImageData(0, 0, c.width, c.height); const d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 20) { const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; const v = l > 118 ? [247, 245, 238] : [17, 17, 17]; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; } g.putImageData(im, 0, 0); }
"""
sc=sc.replace("good: '#ffd83a', edge: '#1c2522', line: '#1b1713'","good: '#f2b91e', edge: '#111111', line: '#111111'").replace("[255, 216, 58]","[214, 48, 32]").replace("rgba(16,22,30,.42)","rgba(17,17,17,.9)").replace("full ? mark.good : '#2f6fd6'","full ? '#d63020' : '#f2b91e'")
sc=one(sc,"['#5a3f1e', '#c79a56', '#a17a3e']","['#111111', '#f7f5ee', '#f7f5ee']"); sc=one(sc,"'#c9c6ba', []]","'#f7f5ee', []]"); sc=one(sc,"'#77736a', [0.9, 3.4]","'#111111', [0.9, 3]"); 
sc=one(sc,"['#c0392b', '#2f6fd6', '#e0a526', '#3f9142', '#8e44ad']","['#111111', '#111111', '#111111', '#111111', '#111111']")
sc=re.sub(r"const base: Record<string, \[string, string\]> = \{.*?\};","const base: Record<string, [string, string]> = { turf: ['#f7f5ee', '#111111'], plough: ['#f7f5ee', '#111111'], shoot: ['#f7f5ee', '#111111'], green: ['#f7f5ee', '#111111'], gold: ['#f2b91e', '#111111'], stubble: ['#f7f5ee', '#111111'], fallow: ['#f7f5ee', '#111111'] };",sc)
sc=sc.replace("'rgba(120,98,66,.6)'","'#f7f5ee'").replace("'#5f9c36'","'#f7f5ee'").replace("'#a9a595' : '#8a7250'","'#f7f5ee' : '#f7f5ee'").replace("0: '#ffd83a', 1: '#c8553d'","0: '#d63020', 1: '#c8553d'").replace("'#8d959a'","'#111111'").replace("'#e2e7e9'","'#ffffff'")
p=ground(paint,HEAD+"""      const paper = [247, 245, 238]; const ink = [17, 17, 17]; set(paper);
      // Hatching: the cutter's strokes run across the slope, and thicken where the ground turns from the light.
      const dark = Math.max(0, Math.min(1, 0.1 - shade * 2.6 + (w - 0.5) * 0.25));
      const run = y + h0 * 0.55 + noise(x * 0.02, y * 0.03) * 16; const m = ((run % 6) + 6) % 6;
      if (dark > 0.16 && m < dark * 4.6) set(ink);
      if (cr > 0.42) { const f = noise(x * 0.11, y * 0.06); set(f < 0.42 ? ink : paper); if (f >= 0.42 && f < 0.6 && ((x + y) % 5 + 5) % 5 < 1.6) set(ink); }
      if (moss) { const k = ((y % 5) + 5) % 5; set(k < 1.8 && noise(x * 0.07, Math.floor(y / 5) * 2.7) > 0.4 ? ink : paper); if (noise(x * 0.05, y * 0.11) > 0.67) set(ink); }
      const gx = Math.floor(x / 22); const gyy = Math.floor(y / 16); const q = NOISE[((gyy & 255) << 8) | (gx & 255)]; const lx = x - gx * 22 - 5 - q * 10; const ly = y - gyy * 16 - 4 - q * 6;
      if (q > 0.6 && !moss && dark < 0.3 && cr < 0.2 && ly >= 0 && ly < 4 && (Math.abs(lx) < 0.7 || Math.abs(Math.abs(lx) - (4 - ly) * 0.8) < 0.7)) set(ink);
      if (edge < 0) { set(ink); const v = ((y + Math.sin(x * 0.12 + Math.floor(y / 6)) * 1.5) % 6 + 6) % 6; if (edge < -3 && v < 1.3 && noise(x * 0.06 + Math.floor(y / 6) * 5.1, 3) > 0.36) set(paper); }
      if (edge >= 0 && edge < 2.4) set(paper);
      if (edge >= 2.4 && edge < 3.6) set(ink);
      if (beck > 0.6 && edge > 0) set(beck > 0.68 && (y % 5) > 1 ? ink : beck > 0.68 ? paper : ink);
""")
write('woodcut',{'game/art.js':a,'game/scene.ts':sc,'game/paint.ts':p,'game/groundStore.ts':nograss,'styles.css':css(sty,{'slate':'#ffffff','slate-2':'#f4f2ea','slate-3':'#eae7dc','slate-rule':'#111111','lime':'#111111','lime-soft':'#4a4a48','gorse':'#f2b91e','on-gorse':'#111111','rust-ink':'#b8261a','moss-ink':'#111111','kit-text':'#111111'},'.bb-slate{border:2px solid #111!important;border-radius:0!important;box-shadow:none!important}')})
