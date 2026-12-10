// The "ink" layer: every material in the scene is patched so that it renders as a
// line drawing (paper + black section poché) until a sweep front reaches it, at which
// point the real, lit, textured material takes over. One shared uniform block drives
// all materials, so the drawing and the building really are the same model.
import * as THREE from 'three';
import { BUILD } from './dims.js';

const srgb = (hex) => {
  return new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
};

export const inkUniforms = {
  // Interior volumes (xz boxes): x0, z0, x1, z1. Fragments inside belong to that room.
  uRoomBox: { value: [
    new THREE.Vector4(-BUILD.hx + BUILD.t - 0.04, -BUILD.hz + BUILD.t - 0.04, 0.0, BUILD.hz - BUILD.t + 0.04),
    new THREE.Vector4(0.0, -BUILD.hz + BUILD.t - 0.04, BUILD.hx - BUILD.t + 0.04, BUILD.hz - BUILD.t + 0.04),
  ] },
  // Sweep per room: origin x, origin z, radius. 0 = exterior, 1 = classroom 1, 2 = classroom 2.
  uSweep: { value: [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0)] },
  // Sloped ceiling: y = a + b * z
  uCeil: { value: new THREE.Vector2(BUILD.F + BUILD.Hb + BUILD.hz * BUILD.slope, BUILD.slope) },
  uPaper: { value: srgb(0xf2eee5) },
  uInk: { value: srgb(0x1b1a17) },
  uGlow: { value: srgb(0xffc27a) },
  // Fake daylight bounce inside the rooms (linear RGB), and how much sky env reaches inside.
  uBounce: { value: new THREE.Vector3(1.0, 0.8, 0.6).multiplyScalar(0.55) },
  uInteriorEnv: { value: 0.4 },
  // 1 = bounce falls off away from the veranda glazing (daylight), 0 = even (lamps at night)
  uBounceGlass: { value: 1.0 },
  // Glass: base absorption added to the Fresnel term (premultiplied blending).
  uGlassBase: { value: 0.05 },
  // Planar floor reflection (see mirror.js): texture, world -> texture matrix, strength.
  tMirror: { value: null },
  uMirrorMatrix: { value: new THREE.Matrix4() },
  uMirrorK: { value: 0.0 },
  // Cheap analytic electric light (instead of real lights, which every pixel would pay for):
  // classroom pendants (x, y, z, length) and veranda downlights (x, y, z, -), with their colour x intensity.
  uLamps: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, -100, 0, 0)) },
  uLampColor: { value: new THREE.Vector3(0, 0, 0) },
  uDowns: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, -100, 0, 0)) },
  uDownColor: { value: new THREE.Vector3(0, 0, 0) },
};

// Display (sRGB) colours of the drawing. post.js converts them when the image is tone mapped later.
export const INK_SRGB = { paper: 0xf2eee5, ink: 0x1b1a17, glow: 0xffc27a };

const COMMON = /* glsl */`
uniform vec4 uRoomBox[2];
uniform vec3 uSweep[3];
uniform vec2 uCeil;
uniform vec3 uPaper;
uniform vec3 uInk;
uniform vec3 uGlow;
uniform vec3 uBounce;
uniform float uInteriorEnv;
uniform float uBounceGlass;
uniform float uGlassBase;
uniform vec4 uLamps[8];
uniform vec3 uLampColor;
uniform vec4 uDowns[4];
uniform vec3 uDownColor;
#ifdef INK_MIRROR
uniform sampler2D tMirror;
uniform mat4 uMirrorMatrix;
uniform float uMirrorK;
#endif
varying vec3 vWPos;
float inkHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float inkNoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(inkHash(i), inkHash(i + vec2(1,0)), f.x), mix(inkHash(i + vec2(0,1)), inkHash(i + vec2(1,1)), f.x), f.y);
}
vec3 inkSweepFor(vec3 p){
  vec3 res = uSweep[0];
  float ceilY = uCeil.x + uCeil.y * p.z;
  vec4 b0 = uRoomBox[0];
  vec4 b1 = uRoomBox[1];
  bool inY = p.y > 0.45 && p.y < ceilY + 0.03;
  if (inY && p.x > b0.x && p.x < b0.z && p.z > b0.y && p.z < b0.w) res = uSweep[1];
  if (inY && p.x > b1.x && p.x < b1.z && p.z > b1.y && p.z < b1.w) res = uSweep[2];
  return res;
}
float inkInterior(vec3 p){
  float ceilY = uCeil.x + uCeil.y * p.z;
  vec4 b0 = uRoomBox[0]; vec4 b1 = uRoomBox[1];
  bool inY = p.y > 0.45 && p.y < ceilY + 0.03;
  bool in0 = p.x > b0.x - 0.01 && p.x < b0.z && p.z > b0.y - 0.01 && p.z < b0.w + 0.01;
  bool in1 = p.x > b1.x && p.x < b1.z + 0.01 && p.z > b1.y - 0.01 && p.z < b1.w + 0.01;
  return (inY && (in0 || in1)) ? 1.0 : 0.0;
}
// x: 1 = real material, 0 = ink.  y: glowing band at the sweep front.
vec2 inkReveal(vec3 p){
  vec3 s = inkSweepFor(p);
  if (s.z <= 0.001) return vec2(0.0);
  if (s.z > 9000.0) return vec2(1.0, 0.0);
  float d = length(p.xz - s.xy) + (inkNoise(p.xz * 1.7 + p.y * 0.9) - 0.5) * 0.9;
  float m = 1.0 - smoothstep(s.z - 0.25, s.z, d);
  float band = smoothstep(s.z - 1.2, s.z - 0.05, d) * (1.0 - smoothstep(s.z - 0.05, s.z + 0.08, d));
  return vec2(m, band);
}
`;

function patchVertex(src, withNormal) {
  src = src.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;' + (withNormal ? '\nvarying vec3 vWNrm;' : ''));
  src = src.replace('#include <project_vertex>', '#include <project_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;' +
    (withNormal ? '\n vWNrm = normalize(mat3(modelMatrix) * objectNormal);' : ''));
  return src;
}

/** Patch a lit mesh material so it draws as ink until revealed. */
export function inkify(mat, opts = {}) {
  const { inkAlpha = 1.0, discardInk = false, glow = true, mirror = false, glass = false } = opts;
  mat.defines = Object.assign({}, mat.defines, { INK_ALPHA: inkAlpha.toFixed(3) });
  if (discardInk) mat.defines.INK_DISCARD = '';
  if (!glow) mat.defines.INK_NOGLOW = '';
  if (mirror) mat.defines.INK_MIRROR = '';
  if (glass) { mat.defines.INK_GLASS = ''; mat.premultipliedAlpha = true; }
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 1;
  mat.polygonOffsetUnits = 1;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, inkUniforms);
    shader.vertexShader = patchVertex(shader.vertexShader, true);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON + '\nvarying vec3 vWNrm;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  vec2 inkRv = inkReveal(vWPos);
  #ifdef INK_DISCARD
    if (inkRv.x < 0.5) discard;
  #endif`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  #ifdef INK_MIRROR
  {
    // Real planar reflection of the room, blurred by roughness through the mip chain
    // and bent a little by the normal map, replaces the sky probe on the floor.
    vec4 mc = uMirrorMatrix * vec4(vWPos, 1.0);
    vec2 muv = mc.xy / mc.w + (normal.xy - nonPerturbedNormal.xy) * 0.06;
    float lod = clamp(pow(material.roughness, 0.9) * 6.5, 0.0, 7.0);
    vec3 mr = textureLod(tMirror, muv, lod).rgb;
    float edge = smoothstep(0.0, 0.03, muv.x) * smoothstep(1.0, 0.97, muv.x) * smoothstep(0.0, 0.03, muv.y) * smoothstep(1.0, 0.97, muv.y);
    radiance = mix(radiance, mr, uMirrorK * edge);
  }
  #endif`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  #ifndef INK_NOBOUNCE
  {
    float inside = inkInterior(vWPos);
    // daylight falls off away from the veranda glazing; floors get a little less, ceilings a little more
    float toGlass = mix(1.0, 0.45 + 0.55 * smoothstep(-5.4, 5.4, vWPos.z), uBounceGlass);
    float up = normalize(vWNrm).y;
    float k = inside * toGlass * (1.0 - 0.25 * max(up, 0.0) + 0.25 * max(-up, 0.0));
    reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, reflectedLight.indirectDiffuse * uInteriorEnv, inside);
    #ifdef INK_MIRROR
      reflectedLight.indirectSpecular *= mix(1.0, mix(0.45, 1.0, uMirrorK), inside);
    #else
      reflectedLight.indirectSpecular *= mix(1.0, 0.45, inside);
    #endif
    reflectedLight.indirectDiffuse += BRDF_Lambert(diffuseColor.rgb) * uBounce * k * 3.14159;

    // Electric light. Pendants light only their own room (rooms split at x = 0);
    // downlights only outside. Mostly down, a little up onto the ceiling.
    vec3 gN = normalize(vWNrm);
    if (inside > 0.5 && dot(uLampColor, vec3(1.0)) > 0.0) {
      vec3 acc = vec3(0.0);
      for (int i = 0; i < 8; i++) {
        vec4 L = uLamps[i];
        if (L.x * vWPos.x < 0.0) continue;
        vec3 d = vec3(clamp(vWPos.x, L.x - L.w * 0.5, L.x + L.w * 0.5), L.y, L.z) - vWPos;
        float r2 = max(dot(d, d), 1e-4);
        vec3 l = d * inversesqrt(r2);
        float emit = max(l.y, 0.0) + 0.3 * max(-l.y, 0.0);
        acc += vec3(max(dot(gN, l), 0.0) * emit / (r2 + 0.3));
      }
      reflectedLight.directDiffuse += BRDF_Lambert(diffuseColor.rgb) * uLampColor * acc;
    }
    if (inside < 0.5 && dot(uDownColor, vec3(1.0)) > 0.0) {
      float acc = 0.0;
      for (int i = 0; i < 4; i++) {
        vec3 d = uDowns[i].xyz - vWPos;
        float r2 = max(dot(d, d), 1e-4);
        vec3 l = d * inversesqrt(r2);
        acc += max(dot(gN, l), 0.0) * smoothstep(0.3, 0.85, l.y) / (r2 + 0.2);
      }
      reflectedLight.directDiffuse += BRDF_Lambert(diffuseColor.rgb) * uDownColor * acc;
    }
  }
  #endif`)
      .replace('#include <premultiplied_alpha_fragment>', `#ifdef INK_GLASS
  {
    // Glass: reflections are added in full; what is behind is hidden only by the Fresnel share.
    vec3 gv = normalize(cameraPosition - vWPos);
    float gc = clamp(abs(dot(normalize(vWNrm), gv)), 0.0, 1.0);
    gl_FragColor.a = clamp(uGlassBase + 0.04 + 0.96 * pow(1.0 - gc, 5.0), 0.0, 1.0);
  }
  #else
  #include <premultiplied_alpha_fragment>
  #endif`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  {
    vec3 n = normalize(vWNrm);
    float shade = 0.955 + 0.03 * n.y + 0.015 * n.x - 0.01 * n.z;
    float grain = (inkHash(gl_FragCoord.xy * 0.73) - 0.5) * 0.02 * max(uPaper.g, 1.0);
    vec3 paper = uPaper * shade + grain;
    float aInk = INK_ALPHA;
    if (!gl_FrontFacing) { paper = uInk; aInk = 1.0; }   // section poché where the model is cut
    #ifdef INK_GLASS
      paper *= aInk;   // premultiplied: an invisible drawing adds nothing
    #endif
    vec3 col = mix(paper, gl_FragColor.rgb, inkRv.x);
    #ifndef INK_NOGLOW
      col += uGlow * inkRv.y * 0.6;
    #endif
    gl_FragColor = vec4(col, mix(aInk, gl_FragColor.a, inkRv.x));
  }`);
  };
  mat.customProgramCacheKey = () => 'ink-mesh';
  return mat;
}

/** Ink line material for edges: solid ink while the room is a drawing, fades as materials arrive. */
export function inkLineMaterial(opacity = 1) {
  const mat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false });
  mat.defines = { LINE_OPACITY: opacity.toFixed(3) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, inkUniforms);
    shader.vertexShader = patchVertex(shader.vertexShader, false);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  {
    vec2 rv = inkReveal(vWPos);
    float a = (1.0 - rv.x) * LINE_OPACITY;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uInk, a);
  }`);
  };
  mat.customProgramCacheKey = () => 'ink-line';
  return mat;
}
