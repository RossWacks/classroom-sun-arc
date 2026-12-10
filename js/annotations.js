// Drawing annotations (dimensions, room names, door swings, grid, north point).
// Drawn in world metres onto a canvas that lies just under the cut plane, so it
// registers exactly with the sliced model below it.
import * as THREE from 'three';
import { BUILD, TREES } from './dims.js';

const X0 = -24, X1 = 24, Z0 = -13, Z1 = 20;
const PPM = 80; // pixels per metre

export function makeAnnotations() {
  const W = Math.round((X1 - X0) * PPM), H = Math.round((Z1 - Z0) * PPM);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.setTransform(PPM, 0, 0, PPM, -X0 * PPM, -Z0 * PPM);
  const ink = '#1b1a17';
  c.strokeStyle = ink; c.fillStyle = ink; c.lineCap = 'butt';
  const lw = (px) => (c.lineWidth = px / PPM);
  const font = (m, weight = 400) => (c.font = `${weight} ${m}px "Helvetica Neue", Helvetica, Arial, sans-serif`);
  const text = (s, x, z, size, { align = 'center', weight = 400, rot = 0, spacing = 0 } = {}) => {
    c.save(); c.translate(x, z); c.rotate(rot); c.scale(size / 100, size / 100);
    font(100, weight); c.textAlign = align; c.textBaseline = 'middle';
    if (spacing && 'letterSpacing' in c) c.letterSpacing = `${spacing}px`;
    c.fillText(s, 0, 0); c.restore();
  };
  const line = (x1, z1, x2, z2) => { c.beginPath(); c.moveTo(x1, z1); c.lineTo(x2, z2); c.stroke(); };
  const tick = (x, z) => { lw(2.4); line(x - 0.14, z + 0.14, x + 0.14, z - 0.14); };

  const { hx, hz, deck } = BUILD;
  const dz = hz + deck;

  // Horizontal dimension string (above the building)
  const dimH = (xa, xb, z, label, ext0, ext1) => {
    lw(1.2); line(xa - 0.3, z, xb + 0.3, z);
    lw(0.9); line(xa, ext0, xa, z - 0.25); line(xb, ext1 ?? ext0, xb, z - 0.25);
    tick(xa, z); tick(xb, z);
    text(label, (xa + xb) / 2, z - 0.28, 0.3);
  };
  const dimV = (za, zb, x, label, ext) => {
    lw(1.2); line(x, za - 0.3, x, zb + 0.3);
    lw(0.9); line(ext, za, x - 0.25, za); line(ext, zb, x - 0.25, zb);
    tick(x, za); tick(x, zb);
    text(label, x - 0.3, (za + zb) / 2, 0.3, { rot: -Math.PI / 2 });
  };
  dimH(-hx, hx, -hz - 1.9, '21 660', -hz - 0.7);
  dimH(-hx, 0, -hz - 1.0, '10 830', -hz - 0.7, -hz - 0.3);
  dimH(0, hx, -hz - 1.0, '10 830', -hz - 0.3, -hz - 0.7);
  dimV(-hz, hz, -hx - 1.4, '10 800', -hx - 0.4);
  dimV(hz, dz, -hx - 1.4, '2 400', -hx - 0.4);
  dimV(dz, dz + 0.9, -hx - 1.4, '900', -hx - 0.4);
  dimV(-hz, dz, -hx - 2.3, '13 200', -hx - 1.6);

  // Grid lines + bubbles
  c.setLineDash([0.5, 0.15, 0.08, 0.15]); lw(0.8);
  for (const [x, l] of [[-hx, 'A'], [0, 'B'], [hx, 'C']]) line(x, -hz - 2.6, x, -hz - 0.4);
  c.setLineDash([]);
  for (const [x, l] of [[-hx, 'A'], [0, 'B'], [hx, 'C']]) {
    lw(1.4); c.beginPath(); c.arc(x, -hz - 3.0, 0.38, 0, Math.PI * 2); c.stroke();
    text(l, x, -hz - 2.98, 0.36, { weight: 500 });
  }

  // Room names + areas
  const room = (name, area, x, z) => {
    text(name, x, z, 0.36, { weight: 500, spacing: 1.2 });
    text(area, x, z + 0.48, 0.26);
  };
  room('CLASSROOM 1', '111 m²  ·  48 seats', -5.4, 0.1);
  room('CLASSROOM 2', '111 m²  ·  48 seats', 5.4, 0.1);
  room('VERANDA', '52 m²  ·  covered timber deck', 0, hz + deck / 2);

  // Door swings (leaves stand open in the model; arcs are drawing convention)
  lw(1.0);
  c.setLineDash([0.12, 0.08]);
  c.beginPath(); c.arc(-hx + BUILD.t + 0.02, hz - BUILD.t, 0.9, -Math.PI / 2, 0); c.stroke();
  c.beginPath(); c.arc(hx - BUILD.t - 0.02, hz - BUILD.t, 0.9, Math.PI, Math.PI * 1.5); c.stroke();
  c.beginPath(); c.arc(BUILD.tp / 2, -4.9, 0.93, 0, Math.PI / 2); c.stroke();
  c.setLineDash([]);

  // Stair arrows
  for (const x of [-hx + 1.115, hx - 1.115]) {
    lw(1.2); line(x, dz + 0.85, x, dz + 0.1);
    c.beginPath(); c.moveTo(x - 0.12, dz + 0.28); c.lineTo(x, dz + 0.1); c.lineTo(x + 0.12, dz + 0.28); c.stroke();
    text('UP', x + 0.42, dz + 0.55, 0.2);
  }

  // Section marks
  const sect = (x, z, rot, label) => {
    c.save(); c.translate(x, z); c.rotate(rot);
    lw(1.4); c.beginPath(); c.arc(0, 0, 0.42, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(-0.42, 0); c.lineTo(0, -0.75); c.lineTo(0.42, 0); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = '#f2eee5'; c.beginPath(); c.arc(x, z, 0.38, 0, Math.PI * 2); c.fill(); c.fillStyle = ink;
    text(label, x, z + 0.01, 0.32, { weight: 500 });
  };
  sect(hx + 1.6, 0.0, Math.PI / 2, 'S1');
  sect(-hx - 3.4, 0.0, -Math.PI / 2, 'S1');
  lw(0.9); c.setLineDash([0.6, 0.2]); line(-hx - 2.9, 0, -hx - 0.2, 0); line(hx + 0.2, 0, hx + 1.1, 0); c.setLineDash([]);

  // North point + scale bar
  const nx = 13.6, nz = 9.6;
  lw(1.2); c.beginPath(); c.arc(nx, nz, 0.7, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(nx, nz - 0.95); c.lineTo(nx + 0.28, nz + 0.4); c.lineTo(nx, nz + 0.15); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(nx, nz - 0.95); c.lineTo(nx - 0.28, nz + 0.4); c.lineTo(nx, nz + 0.15); c.closePath(); c.stroke();
  text('N', nx, nz - 1.3, 0.34, { weight: 500 });
  const sx = 9.0, sz = 11.6;
  for (let i = 0; i < 5; i++) { if (i % 2 === 0) c.fillRect(sx + i, sz, 1, 0.14); }
  lw(1); c.strokeRect(sx, sz, 5, 0.14);
  for (const [i, l] of [[0, '0'], [1, '1'], [2, '2'], [5, '5 m']]) text(l, sx + i, sz + 0.45, 0.22);

  // Trees: canopy outline around the cut trunk
  for (const [x, z, sc] of TREES) {
    const R = 2.9 * sc;
    lw(1.1); c.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const rr = R * (1 + 0.045 * Math.sin(a * 11 + x) + 0.03 * Math.sin(a * 5 + z));
      const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
      i ? c.lineTo(px, pz) : c.moveTo(px, pz);
    }
    c.stroke();
    lw(0.6); c.setLineDash([0.08, 0.12]);
    c.beginPath(); c.arc(x, z, R * 0.62, 0, Math.PI * 2); c.stroke();
    c.setLineDash([]);
  }

  // Cut note
  text('PLAN CUT AT +1 200 FFL', -hx, dz + 2.3, 0.24, { align: 'left', spacing: 1 });
  text('GROUND FLOOR  ·  1:100', -hx, dz + 2.75, 0.24, { align: 'left', spacing: 1 });

  const texture = new THREE.CanvasTexture(cv);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.generateMipmaps = true;
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const geo = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((X0 + X1) / 2, BUILD.CUT - 0.01, (Z0 + Z1) / 2);
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  return mesh;
}
