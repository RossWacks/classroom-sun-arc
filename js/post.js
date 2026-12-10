// High-quality image pipeline: the scene renders into a 4x MSAA HDR target, then
//   copy -> GTAO ambient occlusion -> grade (vignette) -> bloom -> output (ACES + sRGB).
// The drawing stage is pure paper and ink, so AO, bloom and vignette are faded in only once
// the site is real (see setLive). Because tone mapping now happens at the end, the paper and
// ink colours are run backwards through ACES so the drawing still lands on the same sRGB values.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---- ACES (three.js r170 ACESFilmicToneMapping), forwards and backwards ----
const IN = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777);
const OUT = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
const IN_INV = IN.clone().invert(), OUT_INV = OUT.clone().invert();
const rrt = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
function rrtInv(y) {
  y = Math.min(y, 1.0);
  const a = 1 - 0.983729 * y, b = 0.0245786 - 0.4329510 * y, c = -(0.000090537 + 0.238081 * y);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}
export function acesForward(c, exposure) {
  const v = c.clone().multiplyScalar(exposure / 0.6).applyMatrix3(IN);
  v.set(rrt(v.x), rrt(v.y), rrt(v.z)).applyMatrix3(OUT);
  return v.clampScalar(0, 1);
}
/** HDR linear colour that ACES maps onto the given display-linear colour. */
export function acesInverse(t, exposure) {
  const y = t.clone().applyMatrix3(OUT_INV);
  y.set(rrtInv(y.x), rrtInv(y.y), rrtInv(y.z)).applyMatrix3(IN_INV);
  return y.multiplyScalar(0.6 / exposure).max(new THREE.Vector3(0, 0, 0));
}
/** sRGB hex -> the scene-linear value that displays as that hex after ACES + sRGB encoding. */
export function hexToPreTonemap(hex, exposure) {
  const c = new THREE.Color().setHex(hex, THREE.SRGBColorSpace); // stored linear
  return acesInverse(new THREE.Vector3(c.r, c.g, c.b), exposure);
}

// First pass: copy the resolved scene in and scrub any NaN/Inf a driver may produce,
// so one bad pixel can never be smeared over the whole frame by the bloom blur.
const SafeCopyShader = {
  uniforms: { tSrc: { value: null } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tSrc; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tSrc, vUv);
      bvec4 bad = isnan(c);
      if (bad.x || bad.y || bad.z || bad.w || any(isinf(c.rgb))) c = vec4(0.0, 0.0, 0.0, 1.0);
      gl_FragColor = vec4(clamp(c.rgb, 0.0, 6.0e4), 1.0);
    }`,
};

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uVignette: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uVignette; uniform float uAspect; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0) / max(uAspect, 1.0);
      float v = 1.0 - uVignette * smoothstep(0.18, 0.75, length(d) * 1.15);
      gl_FragColor = vec4(c.rgb * v, c.a);
    }`,
};

export function makePost(renderer, scene, camera) {
  const size = new THREE.Vector2();
  const sceneRT = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType, samples: 4,
    depthTexture: new THREE.DepthTexture(4, 4),
  });
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }));

  const copy = new ShaderPass(SafeCopyShader, 'tNone');
  copy.uniforms.tSrc.value = sceneRT.texture;
  composer.addPass(copy);

  const gtao = new GTAOPass(scene, camera, 4, 4);
  gtao.setGBuffer(sceneRT.depthTexture); // reuse the real depth (alpha-tested leaves, clip plane and all)
  gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: 8, distanceFallOff: 1.0, screenSpaceRadius: false });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
  composer.addPass(gtao);

  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.0, 0.35, 2.5);
  composer.addPass(bloom);

  composer.addPass(new OutputPass());

  const api = {
    sceneRT, composer, gtao, bloom, grade,
    aoScale: 0.5,
    setSize(w, h, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      renderer.getDrawingBufferSize(size);
      sceneRT.setSize(size.x, size.y);
      gtao.setSize(Math.round(size.x * api.aoScale), Math.round(size.y * api.aoScale));
      grade.uniforms.uAspect.value = w / h;
    },
    /** k: 0 = drawing (no effects), 1 = full. */
    setLive({ ao, bloomStrength, bloomThreshold, vignette }) {
      gtao.blendIntensity = ao;
      gtao.enabled = ao > 0.002;
      bloom.strength = bloomStrength;
      bloom.threshold = bloomThreshold;
      bloom.enabled = bloomStrength > 0.002;
      grade.uniforms.uVignette.value = vignette;
      grade.enabled = vignette > 0.002;
    },
    render() {
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      composer.render();
    },
    dispose() {
      sceneRT.dispose(); composer.dispose(); gtao.dispose(); bloom.dispose();
    },
  };
  return api;
}
