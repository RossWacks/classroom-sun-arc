// Planar reflection for the classroom floors (both sit at y = F). The room is rendered once
// more from a camera mirrored in the floor plane, at reduced resolution, with an oblique near
// plane so nothing below the floor leaks in (same maths as three's Reflector). The floor
// material samples it in ink.js (INK_MIRROR), picking a mip level from its roughness.
import * as THREE from 'three';

export function makeFloorMirror(renderer, scene, { y, hide = [], uniforms, scale = 0.5 }) {
  const rt = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  uniforms.tMirror.value = rt.texture;

  const vcam = new THREE.PerspectiveCamera();
  const n = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(0, y, 0);
  const camPos = new THREE.Vector3(), view = new THREE.Vector3(), target = new THREE.Vector3();
  const lookAt = new THREE.Vector3(), rot = new THREE.Matrix4();
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  const size = new THREE.Vector2();

  return {
    rt,
    setSize() {
      renderer.getDrawingBufferSize(size);
      rt.setSize(Math.max(4, Math.round(size.x * scale)), Math.max(4, Math.round(size.y * scale)));
    },
    /** Render the reflection for `camera`; k (0..1) is how much of it the floor uses. */
    update(camera, k) {
      uniforms.uMirrorK.value = k;
      if (k <= 0.001) return;
      camPos.setFromMatrixPosition(camera.matrixWorld);
      if (camPos.y <= y + 0.01) { uniforms.uMirrorK.value = 0; return; }

      view.copy(P).sub(camPos).reflect(n).negate().add(P);
      rot.extractRotation(camera.matrixWorld);
      lookAt.set(0, 0, -1).applyMatrix4(rot).add(camPos);
      target.copy(P).sub(lookAt).reflect(n).negate().add(P);

      vcam.position.copy(view);
      vcam.up.set(0, 1, 0).applyMatrix4(rot).reflect(n);
      vcam.lookAt(target);
      vcam.near = camera.near; vcam.far = camera.far;
      vcam.updateMatrixWorld();
      vcam.projectionMatrix.copy(camera.projectionMatrix);

      const tm = uniforms.uMirrorMatrix.value;
      tm.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      tm.multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);

      // oblique near plane = the floor
      plane.setFromNormalAndCoplanarPoint(n, P).applyMatrix4(vcam.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const pm = vcam.projectionMatrix.elements;
      q.x = (Math.sign(clip.x) + pm[8]) / pm[0];
      q.y = (Math.sign(clip.y) + pm[9]) / pm[5];
      q.z = -1.0;
      q.w = (1.0 + pm[10]) / pm[14];
      clip.multiplyScalar(2.0 / clip.dot(q));
      pm[2] = clip.x; pm[6] = clip.y; pm[10] = clip.z + 1.0 - 0.003; pm[14] = clip.w;
      vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();

      const prevRT = renderer.getRenderTarget();
      const prevShadow = renderer.shadowMap.autoUpdate;
      const vis = hide.map((o) => o.visible);
      hide.forEach((o) => { o.visible = false; });
      renderer.shadowMap.autoUpdate = false; // reuse this frame's shadow maps
      uniforms.uMirrorK.value = 0;           // no reflection-in-reflection
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, vcam);
      renderer.setRenderTarget(prevRT);
      renderer.shadowMap.autoUpdate = prevShadow;
      uniforms.uMirrorK.value = k;
      hide.forEach((o, i) => { o.visible = vis[i]; });
    },
    dispose() { rt.dispose(); },
  };
}
