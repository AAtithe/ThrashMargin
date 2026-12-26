import * as THREE from 'three';
import { world } from './world.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
const Q = new URLSearchParams(location.search), kind = Q.get('k'), w = innerWidth, h = innerHeight;
const BASE = { left: 44, right: 44, up: 34, down: 24, grain: 1, thatch: '#b9944c', slate: '#5d7284', daub: '#e4d3ae', beam: '#5a3c22', stone: '#9c978a', lime: '#efe8d6', path: '#b8935c', pathEdge: '#6f5a34', track: '#b9b4a6', crop: ['#8f6a3c', '#6a4a26'], pine: 0.25, flag: '#2c62b8' };
const STY = {
  morning: { ...BASE, data: 's_sum', ground: { a: '#6f9440', b: '#8aa84c', c: '#9a9c50', d: '#8c7444', rock: '#8c8a84', moss: '#5a4a30', pool: '#4c7484', sand: '#b9a678', bed: '#3e5a50' }, water: '#3f7f96', leaf: ['#41702c', '#5f8f36', '#86a844', '#a8b850'], crop: ['#7fa040', '#5a7e30'], thick: 0.5, sun: ['#ffd69a', 5.2, [-27, 12, 9]], hemi: ['#b4d0f2', '#7a744c', 1.55], sky: '#e6e3d2', fog: [23, 62], exp: 0.95, big: 0.92, men: 1.35 },
  board: { ...BASE, data: 's_sum', left: 15, right: 15, up: 13, down: 11, plain: 1, grain: 0.25, big: 1.12, men: 1.5, facet: 1, ground: { a: '#74b444', b: '#8cc050', c: '#b8bc54', d: '#c09a50', rock: '#b9b4b8', moss: '#8a6a48', pool: '#58b0cc', sand: '#f0dca4', bed: '#6cb0b8' }, water: '#49b4dc', leaf: ['#4e9e4a', '#6cb850', '#9ccc58', '#f0b84c'], thatch: '#f0b548', slate: '#5f86b8', daub: '#fff0d2', beam: '#9a6238', stone: '#c8c2b8', lime: '#ffffff', path: '#ecc98c', pathEdge: '#c89c5c', track: '#e8e4da', crop: ['#b9d860', '#8cba44'], flag: '#e2503c', pine: 0.45, high: 0.14, sun: ['#fff0d0', 3.5, [-20, 20, 5]], hemi: ['#dfeaff', '#b89c80', 1.05], sky: '#e9d9c0', exp: 0.82 },
  lantern: { ...BASE, data: 's_big', ground: { a: '#7c94a8', b: '#93a8ba', c: '#a4b4c4', d: '#94a0b0', rock: '#5c6678', moss: '#46546a', pool: '#2c4464', sand: '#8a98a8', bed: '#22364e' }, water: '#1c3c5c', waterRough: 0.2, leaf: ['#3a5468', '#54708a', '#7c94ac', '#a4b8c8'], thatch: '#b4c2d2', slate: '#93a6bc', daub: '#9a8c78', beam: '#3a2c24', stone: '#7c8290', lime: '#b4b4b4', path: '#a08c74', pathEdge: '#6c7484', track: '#b0b0b4', crop: ['#8c9cae', '#66788e'], window: '#ff9c30', pine: 0.7, sun: ['#8cb0f0', 1.5, [22, 20, -8]], hemi: ['#5474a8', '#28303e', 1.35], sky: '#1c2c48', fog: [30, 80], exp: 1.15, bloom: 1, lamps: 1 },
};
const o = STY[kind];
(async () => {
  const s = await (await fetch(`/${o.data}.json`)).json(); window.S = s;
  const { ui } = await import('./ui.js');
  const v = world(s, o), scene = new THREE.Scene(); scene.background = new THREE.Color(o.sky); if (o.fog) scene.fog = new THREE.Fog(o.sky, ...o.fog); scene.add(v.G);
  const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(w, h); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = o.exp; document.body.prepend(R.domElement);
  const C = new THREE.Vector3(v.hall.x, v.hall.y, v.hall.z), sun = new THREE.DirectionalLight(o.sun[0], o.sun[1]); sun.position.copy(C).add(new THREE.Vector3(...o.sun[2])); sun.target.position.copy(C); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 26, bottom: -26, near: 1, far: 90 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3; scene.add(sun, sun.target, new THREE.HemisphereLight(...o.hemi));
  let cam;
  if (kind === 'board') {
    cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200); const k = 25.5, a = w / h; Object.assign(cam, { left: -k * a / 2, right: k * a / 2, top: k / 2, bottom: -k / 2 }); cam.updateProjectionMatrix(); const mid = new THREE.Vector3(v.W / 2 - 0.6, 0.2, v.H / 2 - 0.6); cam.position.copy(mid).add(new THREE.Vector3(-26, 27, 32)); cam.lookAt(mid);
    // The board's cut sides: turf, earth, stone.
    const side = (n, f, axis) => { const N = 160; for (const [t0, t1, c] of [[0, 0.35, '#8a6238'], [0.35, 1, '#6e4a2c'], [1, 1.12, '#4a3020']]) { const g = new THREE.BufferGeometry(), p = []; for (let i = 0; i < N; i++) { const a0 = i / N * n, a1 = (i + 1) / N * n, y = (q, t) => { const top = f(q); return top + (-2.2 - top) * t; }, P = (q, t) => (axis === 'x' ? [q, y(q, t), v.H] : [0, y(q, t), q]); const q = axis === 'x' ? [P(a0, t1), P(a1, t1), P(a1, t0), P(a0, t1), P(a1, t0), P(a0, t0)] : [P(a0, t1), P(a1, t0), P(a0, t0), P(a0, t1), P(a1, t1), P(a1, t0)]; q.forEach(e => p.push(...e)); } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c, side: 2, roughness: 1 })); m.receiveShadow = true; scene.add(m); } };
    side(v.W, x => Math.max(v.land(x, v.H - 0.01), -0.13), 'x'); side(v.H, z => Math.max(v.land(0.01, z), -0.13), 'z');
    const table = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.22 })); table.position.y = -2.46; table.receiveShadow = true; scene.add(table);
  } else { cam = new THREE.PerspectiveCamera(kind === 'lantern' ? 30 : 27, w / h, 0.5, 200); const d = kind === 'lantern' ? [2, 15, 20] : [3, 12.5, 21]; const at = C.clone().add(new THREE.Vector3(kind === 'lantern' ? 0 : 0.5, -0.4, kind === 'lantern' ? 0.3 : -0.6)); cam.position.copy(at).add(new THREE.Vector3(...d)); cam.lookAt(at); }
  if (o.lamps) { let n = 0; for (const l of v.labels) { if (Math.hypot(l.x - C.x, l.z - C.z) > 11 || !['cottage', 'hall', 'bakehouse', 'chapel', 'smithy', 'brewhouse', 'mill'].includes(l.b.kind) || n > 22 || [0.6, 1, 1.5].some(q => v.land(l.x, l.z + q) < 0.02)) continue; n++; const p = new THREE.PointLight('#ff9438', l.b.kind === 'hall' ? 4.6 : 1.7, l.b.kind === 'hall' ? 5 : 3, 1.6); p.position.set(l.x, l.y + 0.35, l.z + 0.62); scene.add(p); }
    // Snow lies on what faces the sky; it falls through the lamplight.
    const g = new THREE.BufferGeometry(), p = []; for (let i = 0; i < 1500; i++) p.push(C.x + (Math.random() - 0.5) * 34, Math.random() * 11, C.z + (Math.random() - 0.5) * 30); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff', size: 0.05, transparent: true, opacity: 0.75 }))); }
  const fx = new EffectComposer(R); fx.addPass(new RenderPass(scene, cam)); const ao = new GTAOPass(scene, cam, w, h); ao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.4, thickness: 1, scale: 1.3, samples: 16 }); if (kind !== 'lantern') fx.addPass(ao); if (o.bloom) fx.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.42, 0.55, 0.85)); fx.addPass(new OutputPass()); fx.addPass(new SMAAPass(w, h)); fx.render();
  const at = (x, y, z) => { const p = new THREE.Vector3(x, y, z).project(cam); return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h]; };
  ui(kind, s, v, at); document.title = 'ok';
})().catch(e => { console.error(e.stack); });
