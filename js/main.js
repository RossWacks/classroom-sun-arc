import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { BUILD } from './dims.js';
import { inkUniforms, INK_SRGB } from './ink.js';
import { makeMaterials, buildPavilion } from './building.js';
import { makeAnnotations } from './annotations.js';
import { makePost, hexToPreTonemap } from './post.js';
import { makeFloorMirror } from './mirror.js';
import { makeLighting } from './lighting.js';
import { claddingTextures, roofTextures } from './proctex.js';

const { gsap, ScrollTrigger, Lenis } = window;
gsap.registerPlugin(ScrollTrigger);

const isMobile = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const qs = new URLSearchParams(location.search);
const store = (() => { try { return window.localStorage; } catch { return null; } })();

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('gl');
// (?dbg=keep keeps the drawn frame, for headless screenshots of very slow software renders)
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: qs.get('dbg') === 'keep' });

// GPU tier from the driver string: 0 = software, 1 = integrated / unknown, 2 = dedicated.
const gpuName = (() => {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
})();
const gpuTier = /swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(gpuName) ? 0
  : /nvidia|geforce|quadro|rtx|gtx|radeon rx|radeon pro|radeon \d{3,4}m?\b|arc\(tm\) a|arc a\d|apple m\d (pro|max|ultra)/i.test(gpuName) ? 2 : 1;

// Quality: "high" = HDR post pipeline (MSAA, AO, bloom, vignette) + floor reflections.
// On by default only on dedicated GPUs; ?q=low / ?q=high or the HQ button override.
let HQ = qs.has('q') ? qs.get('q') !== 'low'
  : store?.getItem('pav-quality') ? store.getItem('pav-quality') === 'high'
  : gpuTier >= 2 && !isMobile;
// Resolution: a base pixel ratio, scaled down automatically when frames run slow (see tick).
const dprBase = (hq) => Math.min(devicePixelRatio, hq ? 1.5 : (gpuTier >= 2 ? 1.75 : 1.25));
let resScale = 1;
const dprFor = (hq) => Math.max(0.5, dprBase(hq) * resScale);
renderer.setPixelRatio(dprFor(HQ));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Nothing that casts a shadow ever moves, and the sun is fixed: draw the shadow map once
// (again after loading), not every frame. (The plan cut plane does not apply to shadows.)
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
const cutPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), BUILD.CUT);
renderer.clippingPlanes = [cutPlane];

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 2000);

// ---------------------------------------------------------------- light: late afternoon
// Sun direction chosen so light rakes in through the veranda glazing from the front-left.
const SUN_ELEV = THREE.MathUtils.degToRad(19);
const SUN_AZ = Math.atan2(0.84, -0.54); // angle in the xz plane (atan2(z, x))
const sunDir = new THREE.Vector3(Math.cos(SUN_ELEV) * Math.cos(SUN_AZ), Math.sin(SUN_ELEV), Math.cos(SUN_ELEV) * Math.sin(SUN_AZ));

// A distant spot light works as the sun: near-parallel rays, real shadows.
const sun = new THREE.SpotLight(0xffd0a0, 7.0, 0, Math.atan(26 / 140), 0.12, 0);
const sunTarget = new THREE.Object3D();
sunTarget.position.set(0, 1.5, 1.5);
sun.position.copy(sunTarget.position).addScaledVector(sunDir, 140);
sun.target = sunTarget;
sun.castShadow = true;
sun.shadow.mapSize.setScalar(gpuTier >= 2 && !isMobile ? 4096 : 2048);
sun.shadow.camera.near = 100; sun.shadow.camera.far = 190;
sun.shadow.bias = -0.00012; sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3;
scene.add(sun, sunTarget);
const hemi = new THREE.HemisphereLight(0xcfdcf0, 0x9a6a48, 0.18);
scene.add(hemi);

scene.fog = new THREE.Fog(0xdcd3c4, 30, 190);

// Paper dome: hides the sky while the site is still a drawing.
const paperColor = new THREE.Color().setRGB(0xf2 / 255, 0xee / 255, 0xe5 / 255, THREE.SRGBColorSpace);
const dome = new THREE.Mesh(
  new THREE.SphereGeometry(650, 32, 16),
  new THREE.MeshBasicMaterial({ color: paperColor, side: THREE.BackSide, toneMapped: false, fog: false, transparent: true, depthWrite: false })
);
dome.renderOrder = -1;
scene.add(dome);
scene.background = paperColor.clone();

// ---------------------------------------------------------------- loading
const loader = document.getElementById('loader');
const bar = loader.querySelector('.bar i');
const manager = new THREE.LoadingManager();
manager.onProgress = (_u, done, total) => { bar.style.transform = `scaleX(${done / total})`; invalidate(); };
// Render on demand: only when something on screen changed (plus a few frames to settle).
let dirty = 4;
function invalidate(n = 3) { dirty = Math.max(dirty, n); }
const texLoader = new THREE.TextureLoader(manager);
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const loadTex = (path, srgb) => {
  const t = texLoader.load(path);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, maxAniso);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const set = (id, withDiffuse = true) => ({
  map: withDiffuse ? loadTex(`assets/textures/${id}/diffuse.jpg`, true) : null,
  normal: loadTex(`assets/textures/${id}/nor_gl.jpg`),
  rough: loadTex(`assets/textures/${id}/rough.jpg`),
});

function leafTexture() {
  const S = 256, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const r = (() => { let s = 99; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  for (let i = 0; i < 70; i++) {
    const x = S * 0.12 + r() * S * 0.76, y = S * 0.12 + r() * S * 0.76;
    c.save(); c.translate(x, y); c.rotate(r() * Math.PI * 2);
    const h = 78 + r() * 26, l = 24 + r() * 16;
    c.fillStyle = `hsl(${h}, ${34 + r() * 18}%, ${l}%)`;
    c.beginPath(); c.ellipse(0, 0, 13 + r() * 8, 6 + r() * 3, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = `hsla(${h}, 30%, ${l + 14}%, 0.6)`; c.lineWidth = 1;
    c.beginPath(); c.moveTo(-12, 0); c.lineTo(12, 0); c.stroke();
    c.restore();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const tex = {
  floor: set('laminate_floor_02'),
  ply: set('plywood'),
  deck: set('hinoki_planks'),
  oak: set('oak_veneer_01'),
  ground: set('red_dirt_mud_01'),
  clad: claddingTextures(),
  roof: roofTextures(),
  leaf: leafTexture(),
};
for (const t of [...Object.values(tex.clad), ...Object.values(tex.roof)]) t.anisotropy = Math.min(8, maxAniso);
// panel joints line up with the window heads (F + 2.4 = 3.0 m), as on the reference photo
for (const t of Object.values(tex.clad)) t.offset.set(0, -0.25);

const t0 = performance.now();
const mats = makeMaterials(tex);
const building = buildPavilion(scene, mats);
const notes = makeAnnotations();
scene.add(notes);
window.__buildMs = Math.round(performance.now() - t0);

// ---------------------------------------------------------------- day / night
const rig = makeLighting({ scene, sun, hemi, sunDir, mats });
rig.apply(0);
const pmrem = new THREE.PMREMGenerator(renderer);
new RGBELoader(manager).load('assets/hdri/qwantani_late_afternoon_puresky_1k.hdr', (hdr) => {
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  // Rotate the sky so its sun sits where our sun light is (sun found at u≈0.60 in the HDRI).
  const hdrSunAz = (0.5996 - 0.5) * Math.PI * 2;
  const rot = new THREE.Euler(0, hdrSunAz - SUN_AZ, 0);
  rig.setDay(hdr, pmrem.fromEquirectangular(hdr).texture, rot);
});

const moodBtn = document.getElementById('moodBtn');
const qualBtn = document.getElementById('qualBtn');
let nightOn = qs.has('night') ? qs.get('night') === '1' : store?.getItem('pav-night') === '1';
function setNight(on, instant = false) {
  nightOn = on;
  if (on) rig.makeNight(pmrem);
  store?.setItem('pav-night', on ? '1' : '0');
  document.body.classList.toggle('night', on);
  // captions with a night version swap their wording
  document.querySelectorAll('[data-night]').forEach((el) => {
    if (el.dataset.day == null) el.dataset.day = el.innerHTML;
    el.innerHTML = on ? el.dataset.night : el.dataset.day;
  });
  moodBtn.setAttribute('aria-pressed', String(on));
  gsap.killTweensOf(rig.state);
  if (instant) rig.apply(on ? 1 : 0);
  else gsap.to(rig.state, { night: on ? 1 : 0, duration: 1.8, ease: 'power2.inOut', onUpdate: () => { rig.apply(rig.state.night); invalidate(); } });
  invalidate();
}
moodBtn.addEventListener('click', () => setNight(!nightOn));

// ---------------------------------------------------------------- image pipeline
const floorMesh = building.getObjectByName('floor');
let post = null, mirror = null;
const paperBg = new THREE.Color();
let bloomThreshold = 2.5;
const srgbVec = (hex) => new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);

// The drawing's colours are written straight into the final pixel. With the HDR pipeline
// tone mapping comes afterwards, so we hand it the values ACES turns back into the same colours.
function setInkOutput(hdr) {
  const ex = renderer.toneMappingExposure;
  const conv = (hex) => (hdr ? hexToPreTonemap(hex, ex) : srgbVec(hex));
  inkUniforms.uPaper.value.copy(conv(INK_SRGB.paper));
  inkUniforms.uInk.value.copy(conv(INK_SRGB.ink));
  inkUniforms.uGlow.value.copy(conv(INK_SRGB.glow));
  if (hdr) {
    const p = inkUniforms.uPaper.value;
    paperBg.setRGB(p.x, p.y, p.z, THREE.LinearSRGBColorSpace);
    // bloom only what is brighter than the paper (lamps, sun, glints), never the drawing itself
    bloomThreshold = Math.max(1.0, (0.2126 * p.x + 0.7152 * p.y + 0.0722 * p.z) * 1.25);
  } else paperBg.copy(paperColor);
  dome.material.color.copy(paperBg);
}

function setQuality(hq, save = false) {
  HQ = hq;
  if (save) store?.setItem('pav-quality', hq ? 'high' : 'low');
  qualBtn.setAttribute('aria-pressed', String(hq));
  if (hq && !post) {
    post = makePost(renderer, scene, camera);
    // the reflection never sees the ground or the trees outside: leave them out of that render
    const hide = ['floor', 'ground', 'leaves', 'bark'].map((n) => building.getObjectByName(n)).filter(Boolean);
    mirror = makeFloorMirror(renderer, scene, { y: BUILD.F, hide, uniforms: inkUniforms, scale: 0.4 });
  }
  if (!hq) inkUniforms.uMirrorK.value = 0;
  renderer.setPixelRatio(dprFor(hq));
  setInkOutput(hq);
  resize();
}
qualBtn.addEventListener('click', () => setQuality(!HQ, true));
// Debug views: ?dbg=ao shows the ambient-occlusion buffer.
const dbg = qs.get('dbg');

// ---------------------------------------------------------------- choreography
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const range = (p, a, b) => clamp01((p - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const lerp = THREE.MathUtils.lerp;
const D2R = THREE.MathUtils.DEG2RAD;

const RISE = [0.035, 0.22];
const PLAN_TARGET = V(0, BUILD.F, 1.35);
const PLAN_SIZE = { w: 28.5, h: 23.5 };

// Where the drawing sits on screen during the plan stage, leaving room for the copy.
function planLayout(aspect) {
  return aspect >= 1.15
    ? { sx: 0.135, sy: 0.015, wf: 0.56, hf: 0.86 }   // desktop: copy on the left, drawing on the right
    : { sx: 0.0, sy: -0.17, wf: 0.9, hf: 0.56 };     // portrait: drawing up top, copy below
}

function fitDistance(fovDeg, aspect, w = PLAN_SIZE.w, h = PLAN_SIZE.h) {
  const L = planLayout(aspect);
  const need = Math.max(h / L.hf, w / L.wf / aspect);
  return need / (2 * Math.tan((fovDeg * D2R) / 2));
}

// Stage 1: plan -> axonometric-ish view. A dolly-zoom from a near-orthographic
// lens, while the camera tips down from straight overhead.
function riseState(t, aspect) {
  const e = easeInOut(t);
  const fov = Math.exp(lerp(Math.log(1.0), Math.log(40), Math.pow(t, 0.85)));
  const elev = lerp(90, 33, e) * D2R;
  const az = lerp(0, -32, e) * D2R;
  const target = PLAN_TARGET.clone().lerp(V(-0.6, 1.4, 1.2), e);
  const d = fitDistance(fov, aspect) * lerp(1, aspect < 1 ? 1.0 : 0.9, e);
  const dir = V(Math.cos(elev) * Math.sin(az), Math.sin(elev), Math.cos(elev) * Math.cos(az));
  const pos = target.clone().addScaledVector(dir, d);
  const h = V(-Math.sin(az), 0, -Math.cos(az));
  const up = h.multiplyScalar(Math.sin(elev)).add(V(0, Math.cos(elev), 0)).normalize();
  return { pos, look: target, up, fov, near: Math.max(0.1, d - 45), far: d + 700 };
}

// Stage 2+3: descend to the door and walk through at eye height (F + 1.6).
const EYE = BUILD.F + 1.6;
const KEYS = [
  // p,     position,                look-at,                 fov
  [0.285, V(-15.5, 7.2, 19.5),   V(-8.2, 2.2, 5.4),   46],
  [0.35,  V(-9.75, 1.68, 12.6),  V(-10.1, 2.05, 5.4), 54],
  [0.395, V(-9.85, EYE, 7.3),    V(-10.15, 2.0, 3.6), 58],
  [0.435, V(-10.15, EYE, 4.9),   V(-9.0, 1.95, 0.6),  60],
  [0.48,  V(-10.1, EYE, 1.5),    V(-6.0, 1.75, 0.1),  60],
  [0.53,  V(-7.4, EYE, 0.09),    V(-2.0, 1.95, -0.2), 60],
  [0.575, V(-3.0, EYE, -0.3),    V(-0.4, 2.0, -3.6),  60],
  [0.62,  V(-1.35, EYE, -3.75),  V(1.5, 2.0, -4.45),  60],
  [0.665, V(0.0, EYE, -4.42),    V(3.2, 2.0, -3.5),   60],
  [0.71,  V(1.45, EYE, -3.2),    V(5.2, 1.85, -1.0),  60],
  [0.77,  V(1.95, EYE, -0.35),   V(6.2, 1.8, 2.2),    60],
  [0.84,  V(5.2, EYE, 0.09),     V(9.0, 1.9, 2.6),    60],
  [0.91,  V(8.13, EYE, 0.5),     V(8.4, 1.95, 6.5),   60],
  [1.0,   V(8.13, EYE, 1.25),    V(5.4, 2.2, 9.8),    64],
];

let pathCache = null;
function buildPath(aspect) {
  const r0 = riseState(1, aspect);
  const ps = [RISE[1], ...KEYS.map((k) => k[0])];
  const pos = new THREE.CatmullRomCurve3([r0.pos, ...KEYS.map((k) => k[1])], false, 'centripetal');
  const look = new THREE.CatmullRomCurve3([r0.look, ...KEYS.map((k) => k[2])], false, 'centripetal');
  const fovs = [r0.fov, ...KEYS.map((k) => k[3])];
  pathCache = { ps, pos, look, fovs, aspect };
}

function walkState(p, aspect) {
  if (!pathCache || pathCache.aspect !== aspect) buildPath(aspect);
  const { ps, pos, look, fovs } = pathCache;
  let i = 0;
  while (i < ps.length - 2 && p > ps[i + 1]) i++;
  const lt = range(p, ps[i], ps[i + 1]);
  const u = (i + lt) / (ps.length - 1);
  let fov = lerp(fovs[i], fovs[i + 1], smooth(lt));
  // Keep a usable horizontal field of view on portrait screens.
  const hfovMin = 74 * D2R;
  const needV = 2 * Math.atan(Math.tan(hfovMin / 2) / aspect) / D2R;
  fov = lerp(fov, Math.min(Math.max(fov, needV), 98), smooth(range(p, 0.24, 0.36)));
  return { pos: pos.getPoint(u), look: look.getPoint(u), up: V(0, 1, 0), fov, near: p < 0.33 ? 0.3 : 0.04, far: 1500 };
}

function cameraAt(p, aspect) {
  if (p <= RISE[0]) return riseState(0, aspect);
  if (p <= RISE[1]) return riseState(range(p, RISE[0], RISE[1]), aspect);
  return walkState(p, aspect);
}

// Sweeps: exterior from the arrival point, then each classroom from its door.
const SWEEPS = [
  { o: [-9.8, 11.5], a: 0.25, b: 0.385, R: 95 },
  { o: [-10.15, 5.3], a: 0.425, b: 0.525, R: 16 },
  { o: [0.0, -4.42], a: 0.655, b: 0.755, R: 16 },
];

function applyState(p) {
  const aspect = camera.aspect;
  const s = cameraAt(p, aspect);
  camera.position.copy(s.pos);
  camera.up.copy(s.up);
  camera.lookAt(s.look);
  camera.fov = s.fov; camera.near = s.near; camera.far = s.far;
  // shift the drawing aside for the copy, easing back to centre as the walls rise
  const L = planLayout(aspect), k = 1 - easeInOut(range(p, RISE[0], RISE[1] - 0.04));
  if (k > 0.0005) {
    const W = innerWidth, H = innerHeight;
    camera.setViewOffset(W, H, -L.sx * W * k, -L.sy * H * k, W, H);
  } else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  camera.updateProjectionMatrix();

  // cut plane rises out of the drawing (walls grow up from the section), then lets go
  // 1.2 m -> just under the eaves (a sectional model you can see into), then the roof closes over
  const rise = easeInOut(range(p, 0.05, 0.17)), roof = easeInOut(range(p, 0.2, 0.245));
  cutPlane.constant = roof >= 1 ? 1e5 : lerp(BUILD.CUT, 3.55, rise) + (5.35 - 3.55) * roof;

  notes.material.opacity = 1 - smooth(range(p, 0.03, 0.085));
  notes.visible = notes.material.opacity > 0.001;

  SWEEPS.forEach((sw, i) => {
    const k = range(p, sw.a, sw.b);
    const r = k >= 1 ? 1e4 : easeOut(k) * sw.R;
    inkUniforms.uSweep.value[i].set(sw.o[0], sw.o[1], r);
  });

  const skyK = smooth(range(p, 0.27, 0.37));
  dome.material.opacity = 1 - skyK;
  dome.visible = skyK < 0.999;
  const sky = rig.sky();
  const bg = sky && skyK > 0 ? sky : paperBg;
  if (scene.background !== bg) scene.background = bg;
  scene.backgroundIntensity = rig.state.bgI ?? 0.85;

  // Effects arrive with the real site, and stay out of the drawing.
  const live = smooth(range(p, 0.27, 0.4));
  document.body.classList.toggle('live', live > 0.5);
  if (post && HQ) {
    const fx = rig.fx();
    post.setLive({ ao: fx.ao * live, bloomStrength: fx.bloom * live, bloomThreshold, vignette: fx.vignette * live });
  }
  mirrorK = HQ ? smooth(range(p, 0.355, 0.4)) : 0;
  updateHud(p);
}
let mirrorK = 0;

// ---------------------------------------------------------------- HUD
const chapters = [...document.querySelectorAll('.chapter')];
const railItems = [...document.querySelectorAll('.rail li')];
const railFill = document.querySelector('.rail .fill');
const titleBlock = document.querySelector('.titleblock');
let lastChapter = -1;
function updateHud(p) {
  let idx = -1;
  chapters.forEach((el, i) => {
    const a = +el.dataset.a, b = +el.dataset.b;
    const on = p >= a && p < b;
    if (on) idx = i;
    el.classList.toggle('on', on);
  });
  if (idx !== lastChapter) lastChapter = idx;
  railItems.forEach((li) => li.classList.toggle('on', p >= +li.dataset.p - 0.001));
  railFill.style.transform = `scaleY(${p})`;
  titleBlock.style.opacity = String(1 - smooth(range(p, 0.02, 0.07)));
}

// ---------------------------------------------------------------- scroll
const lenis = new Lenis({ lerp: 0.085, smoothWheel: true, wheelMultiplier: 0.9 });
lenis.on('scroll', ScrollTrigger.update);
gsap.ticker.add((time) => lenis.raf(time * 1000));
gsap.ticker.lagSmoothing(0);

let progress = 0, shown = 0;
const st = ScrollTrigger.create({
  trigger: '#track', start: 'top top', end: 'bottom bottom',
  onUpdate: (self) => { progress = self.progress; },
});
railItems.forEach((li) => li.addEventListener('click', () => {
  const y = st.start + (+li.dataset.p + 0.0005) * (st.end - st.start);
  lenis.scrollTo(y, { duration: 2.2 });
}));

// Debug / verification hook: ?p=0.5 freezes the scroll position.
const fixedP = qs.has('p') ? parseFloat(qs.get('p')) : null;
window.__setP = (p) => { forced = p; };
let forced = fixedP;

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  pathCache = null;
  if (post) post.setSize(w, h, renderer.getPixelRatio());
  if (mirror) mirror.setSize();
  invalidate();
}
addEventListener('resize', resize);
setQuality(HQ);
if (dbg === 'ao' && post) post.gtao.output = 5; // GTAOPass.OUTPUT.Denoise
if (nightOn) setNight(true, true);
else moodBtn.setAttribute('aria-pressed', 'false');

let started = false;
manager.onLoad = () => {
  if (started) return;
  started = true;
  const tc = performance.now();
  // Programs differ between drawing to the screen and into the HDR target: compile the one in use.
  if (post && HQ) renderer.setRenderTarget(post.sceneRT);
  renderer.compile(scene, camera);
  renderer.setRenderTarget(null);
  window.__compileMs = Math.round(performance.now() - tc);
  window.__readyAt = Math.round(performance.now());
  renderer.shadowMap.needsUpdate = true;
  invalidate();
  loader.classList.add('done');
  document.body.classList.add('ready');
  // Prepare the night sky in the background so the first switch is instant.
  setTimeout(() => rig.makeNight(pmrem), 1200);
};

// Adaptive resolution: watch the time between rendered frames while the page is moving and
// lower the pixel ratio when it is too slow (raise it again, more cautiously, when there is room).
// If even the lowest step is too slow in HQ, fall back to the standard pipeline.
let lastFrameT = 0, frameEma = 16, streak = 0, evalAt = 0;
function adaptResolution(now) {
  if (streak > 1) frameEma += (now - lastFrameT - frameEma) * 0.08;
  lastFrameT = now; streak++;
  if (streak < 40 || now < evalAt || qs.has('res')) return;
  let changed = false;
  if (frameEma > 28) {
    if (resScale > 0.6) { resScale = Math.max(0.55, resScale - 0.15); changed = true; }
    else if (HQ && !store?.getItem('pav-quality') && !qs.has('q')) { setQuality(false); resScale = 0.85; changed = true; }
    evalAt = now + 1500;
  } else if (frameEma < 18 && resScale < 1) {
    resScale = Math.min(1, resScale + 0.1); changed = true;
    evalAt = now + 5000;
  }
  if (changed) {
    renderer.setPixelRatio(dprFor(HQ)); resize();
    frameEma = 16; streak = 0;
    qualBtn.title = `High quality: reflections, ambient occlusion, bloom (render scale ${Math.round(resScale * 100)}%)`;
  }
}
if (qs.has('res')) { resScale = Math.min(1, Math.max(0.3, parseFloat(qs.get('res')) || 1)); renderer.setPixelRatio(dprFor(HQ)); resize(); }

let lastShown = NaN;
function tick() {
  const target = forced ?? progress;
  shown += (target - shown) * (forced != null ? 1 : 0.12);
  if (Math.abs(target - shown) < 1e-5) shown = target;
  if (shown !== lastShown) { lastShown = shown; invalidate(); }
  if (dirty <= 0) { streak = 0; return; }
  dirty--;
  adaptResolution(performance.now());
  applyState(shown);
  if (post && HQ) {
    camera.updateMatrixWorld();
    mirror.update(camera, mirrorK);
    post.render();
  } else {
    renderer.render(scene, camera);
  }
  window.__frame = (window.__frame || 0) + 1;
  if (dbg === 'stat' && window.__frame % 5 === 0) debugStat();
}
// ?dbg=stat: pixel probes through the pipeline, for diagnosing blank frames.
function debugStat() {
  const gl = renderer.getContext();
  const out = { f: window.__frame, err: gl.getError(), lost: gl.isContextLost(), HQ, n: rig.state.night.toFixed(2) };
  const px = new Uint8Array(4);
  gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  out.canvas = [...px];
  if (post && HQ) {
    const h = new Uint16Array(4), f = THREE.DataUtils.fromHalfFloat;
    for (const [k, rt] of [['c1', post.composer.renderTarget1], ['c2', post.composer.renderTarget2]]) {
      renderer.readRenderTargetPixels(rt, rt.width >> 1, rt.height >> 2, 1, 1, h);
      out[k] = [...h].map((v) => +f(v).toFixed(3));
    }
    out.passes = post.composer.passes.map((p) => (p.enabled ? 1 : 0)).join('');
    out.bloom = [post.bloom.strength.toFixed(2), post.bloom.threshold.toFixed(2)];
  }
  let el = document.getElementById('dbgStat');
  if (!el) { el = document.createElement('pre'); el.id = 'dbgStat'; el.style.cssText = 'position:fixed;left:8px;top:60px;z-index:99;background:#fff;color:#000;font:13px monospace;padding:6px;white-space:pre-wrap;max-width:70vw'; document.body.appendChild(el); }
  el.textContent = JSON.stringify(out, null, 1);
}
gsap.ticker.add(tick);

// Inspection handle for verification in the browser console.
window.__dbg = { THREE, scene, camera, renderer, sun, hemi, mats, rig, setNight, setQuality, get post() { return post; }, get mirror() { return mirror; } };
