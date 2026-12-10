// Day / night lighting rig. Everything that changes between the two moods lives here and is
// blended by one value, `night` (0 = late afternoon, 1 = night). The sky and its reflections
// swap at the midpoint, under a short dip in sky and reflection brightness.
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { FITTINGS } from './building.js';
import { inkUniforms } from './ink.js';
import { nightSky } from './proctex.js';

const C = (hex) => new THREE.Color(hex);

export const MOODS = {
  day: {
    sunColor: C(0xffd0a0), sunI: 7.0,
    hemiSky: C(0xcfdcf0), hemiGround: C(0x9a6a48), hemiI: 0.18,
    envI: 0.6, bgI: 0.85,
    fog: C(0xdcd3c4), fogNear: 30, fogFar: 190,
    bounce: new THREE.Vector3(1.0, 0.8, 0.6).multiplyScalar(0.55), bounceGlass: 1, interiorEnv: 0.4,
    lampEmissive: 1.4, pendantI: 3.0, downI: 0.0,
    glassBase: 0.05,
    bloom: 0.07, vignette: 0.22, ao: 0.85,
  },
  night: {
    sunColor: C(0x8fa8ff), sunI: 0.9,
    hemiSky: C(0x2a3a5e), hemiGround: C(0x0d0b0a), hemiI: 0.22,
    envI: 1.0, bgI: 1.0,
    fog: C(0x0b1120), fogNear: 26, fogFar: 170,
    bounce: new THREE.Vector3(1.0, 0.74, 0.5).multiplyScalar(0.2), bounceGlass: 0, interiorEnv: 0.12,
    lampEmissive: 7.0, pendantI: 22.0, downI: 9.0,
    glassBase: 0.03,
    bloom: 0.2, vignette: 0.32, ao: 0.9,
  },
};

export function makeLighting({ scene, sun, hemi, sunDir, mats }) {
  RectAreaLightUniformsLib.init();
  const group = new THREE.Group();
  group.name = 'night-lights';

  // Linear pendants: one rectangular area light under each fitting, facing down.
  const pendants = FITTINGS.pendants.map(([x, y, z, len]) => {
    const l = new THREE.RectAreaLight(0xffe0bd, 0, len - 0.05, 0.11);
    l.position.set(x, y - 0.005, z);
    l.lookAt(x, y - 5, z);
    group.add(l);
    return l;
  });
  // Veranda downlights: small point lights just under the soffit.
  const downs = FITTINGS.downlights.map(([x, y, z]) => {
    const l = new THREE.PointLight(0xffcf9a, 0, 9, 2);
    l.position.set(x, y - 0.06, z);
    group.add(l);
    return l;
  });
  scene.add(group);

  let daySky = null, dayEnv = null, dayRot = new THREE.Euler();
  let nightSkyTex = null, nightEnv = null;
  const noRot = new THREE.Euler();

  const state = { night: 0, skyFade: 1 };

  const api = {
    state,
    setDay(skyTex, envTex, rot) { daySky = skyTex; dayEnv = envTex; dayRot.copy(rot); api.apply(state.night); },
    makeNight(pmrem) {
      if (nightSkyTex) return;
      nightSkyTex = nightSky(sunDir);
      nightEnv = pmrem.fromEquirectangular(nightSkyTex).texture;
    },
    /** The sky texture currently in use (or null while it is loading). */
    sky() { return state.night < 0.5 ? daySky : (nightSkyTex || daySky); },
    apply(n) {
      state.night = n;
      const D = MOODS.day, N = MOODS.night;
      const L = (a, b) => a + (b - a) * n;
      sun.color.copy(D.sunColor).lerp(N.sunColor, n);
      sun.intensity = L(D.sunI, N.sunI);
      hemi.color.copy(D.hemiSky).lerp(N.hemiSky, n);
      hemi.groundColor.copy(D.hemiGround).lerp(N.hemiGround, n);
      hemi.intensity = L(D.hemiI, N.hemiI);
      if (scene.fog) {
        scene.fog.color.copy(D.fog).lerp(N.fog, n);
        scene.fog.near = L(D.fogNear, N.fogNear); scene.fog.far = L(D.fogFar, N.fogFar);
      }
      inkUniforms.uBounce.value.copy(D.bounce).lerp(N.bounce, n);
      inkUniforms.uBounceGlass.value = L(D.bounceGlass, N.bounceGlass);
      inkUniforms.uInteriorEnv.value = L(D.interiorEnv, N.interiorEnv);
      inkUniforms.uGlassBase.value = L(D.glassBase, N.glassBase);
      mats.lamp.emissiveIntensity = L(D.lampEmissive, N.lampEmissive);
      const pI = L(D.pendantI, N.pendantI), dI = L(D.downI, N.downI);
      pendants.forEach((l) => { l.intensity = pI; });
      downs.forEach((l) => { l.intensity = dI; });

      // Sky + reflections: swap at the midpoint, dipping through dusk.
      const dip = Math.min(1, Math.abs(n - 0.5) * 2.6);
      const isNight = n >= 0.5 && nightEnv;
      const env = isNight ? nightEnv : dayEnv;
      if (env && scene.environment !== env) scene.environment = env;
      scene.environmentRotation.copy(isNight ? noRot : dayRot);
      scene.backgroundRotation.copy(isNight ? noRot : dayRot);
      scene.environmentIntensity = (isNight ? N.envI : D.envI) * (0.15 + 0.85 * dip);
      state.skyFade = dip;
      state.bgI = (isNight ? N.bgI : D.bgI) * dip;
      return api;
    },
    /** Post-effect levels for the current mood. */
    fx() {
      const n = state.night, D = MOODS.day, N = MOODS.night;
      return { bloom: D.bloom + (N.bloom - D.bloom) * n, vignette: D.vignette + (N.vignette - D.vignette) * n, ao: D.ao + (N.ao - D.ao) * n };
    },
  };
  return api;
}
