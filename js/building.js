// Procedural model of the two-classroom pavilion, built from the reference plan
// (21 660 x 10 800 enclosed + 2 400 veranda). Everything is merged per material
// and given world-space UVs so the CC0 textures sit at real-world scale.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILD, TREES, roofY, ceilY } from './dims.js';
import { inkify, inkLineMaterial } from './ink.js';

const { F, hx, hz, t } = BUILD;
const PI = Math.PI;

// ---------- deterministic randomness ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------- materials ----------
export function makeMaterials(tex) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const m = {
    // lacquered laminate: glossy enough to carry a real (blurred) reflection of the room, see mirror.js
    floor: std({ map: tex.floor.map, normalMap: tex.floor.normal, roughnessMap: tex.floor.rough, roughness: 0.32, color: new THREE.Color(1.08, 1.04, 1.0), normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 0.55 }),
    ply: std({ map: tex.ply.map, normalMap: tex.ply.normal, roughnessMap: tex.ply.rough, roughness: 0.9, color: new THREE.Color(1.5, 1.42, 1.32), normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.45 }),
    ceiling: std({ map: tex.oak.map, normalMap: tex.oak.normal, roughness: 0.75, color: new THREE.Color(1.35, 1.22, 1.05), normalScale: new THREE.Vector2(0.3, 0.3), envMapIntensity: 0.45 }),
    soffit: std({ map: tex.oak.map, normalMap: tex.oak.normal, roughness: 0.62, color: new THREE.Color(1.25, 1.12, 0.95), envMapIntensity: 0.6 }),
    glulam: phys({ map: tex.oak.map, normalMap: tex.oak.normal, roughnessMap: tex.oak.rough, roughness: 0.85, color: new THREE.Color(1.3, 1.12, 0.9), envMapIntensity: 0.6, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
    // satin lacquered oak furniture and joinery
    oak: phys({ map: tex.oak.map, normalMap: tex.oak.normal, roughnessMap: tex.oak.rough, roughness: 0.7, color: new THREE.Color(1.12, 1.02, 0.9), envMapIntensity: 0.55, clearcoat: 0.7, clearcoatRoughness: 0.18 }),
    deck: std({ map: tex.deck.map, normalMap: tex.deck.normal, roughnessMap: tex.deck.rough, roughness: 0.85, color: new THREE.Color(1.18, 1.08, 0.95), envMapIntensity: 0.7 }),
    rim: std({ map: tex.deck.map, normalMap: tex.deck.normal, roughness: 0.8, color: new THREE.Color(1.0, 0.9, 0.78), envMapIntensity: 0.6 }),
    // fibre-cement panels with shadow-gap joints (procedural, proctex.js)
    clad: std({ color: 0x6f7d66, map: tex.clad.map, normalMap: tex.clad.normal, roughnessMap: tex.clad.rough, roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9), envMapIntensity: 0.8 }),
    // standing-seam metal roof
    roof: std({ color: 0x3b4044, normalMap: tex.roof.normal, roughnessMap: tex.roof.rough, roughness: 1, metalness: 0.65, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 1.0 }),
    // powder-coated aluminium window frames
    frame: phys({ color: 0x1c1f21, roughness: 0.34, metalness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.12 }),
    // glass: Fresnel-weighted, premultiplied (see INK_GLASS in ink.js)
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0c1213, roughness: 0.02, metalness: 0.0, transparent: true, depthWrite: false, envMapIntensity: 1.5, specularIntensity: 1, ior: 1.52 }),
    steel: std({ color: 0x80878d, roughness: 0.26, metalness: 0.9, envMapIntensity: 1.1 }),
    chair: phys({ color: 0x8e9a93, roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.28 }),
    board: phys({ color: 0xf3f3ef, roughness: 0.25, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.1 }),
    cork: std({ color: 0xa47d55, roughness: 0.95 }),
    lamp: std({ color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 0.9, roughness: 0.6 }),
    vcol: std({ vertexColors: true, roughness: 0.7 }),
    ground: std({ map: tex.ground.map, normalMap: tex.ground.normal, roughnessMap: tex.ground.rough, roughness: 1, color: new THREE.Color(0.8, 0.72, 0.66), envMapIntensity: 0.6 }),
    bark: std({ color: 0x4b3f35, roughness: 0.95 }),
    leaf: std({ map: tex.leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, color: new THREE.Color(1, 1, 1), envMapIntensity: 0.5 }),
  };
  for (const [k, mat] of Object.entries(m)) {
    if (k === 'glass') inkify(mat, { inkAlpha: 0.0, glow: false, glass: true });
    else if (k === 'leaf') inkify(mat, { discardInk: true });
    else if (k === 'floor') inkify(mat, { mirror: true });
    else inkify(mat);
    // Section poché: the cut model shows its inside in black when sliced by the plan plane.
    if (k !== 'leaf' && k !== 'glass' && k !== 'ground' && k !== 'lamp') mat.side = THREE.DoubleSide;
  }
  return m;
}

// World-space UV tile size per material (metres per texture repeat)
const UVS = { floor: 2.2, ply: 2.4, ceiling: 2.4, soffit: 1.6, glulam: 1.4, oak: 1.0, deck: 2.0, rim: 2.0, clad: 2.4, roof: 2.0, ground: 4.5 };

function worldUV(geo, s) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / s; uv[i * 2 + 1] = v / s;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ---------- collector ----------
class Collector {
  constructor() { this.parts = {}; this.edges = []; }
  add(key, geo, { edges = true, angle = 25, color = null } = {}) {
    if (geo.index) geo = geo.toNonIndexed();
    if (!geo.attributes.normal) geo.computeVertexNormals();
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    worldUV(geo, UVS[key] || 1);
    if (key === 'vcol') {
      const c = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < c.length; i += 3) { c[i] = color.r; c[i + 1] = color.g; c[i + 2] = color.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    geo.clearGroups();
    (this.parts[key] ||= []).push(geo);
    if (edges) {
      const e = new THREE.EdgesGeometry(geo, angle);
      this.edges.push(e);
    }
  }
}

const boxAt = (x0, y0, z0, x1, y1, z1) => {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
};

// Box that follows the roof pitch: bottom face at yAt(z) + off
function sloped(x0, x1, z0, z1, yAt, off, h) {
  const a = Math.atan(BUILD.slope);
  const L = (z1 - z0) / Math.cos(a);
  const g = new THREE.BoxGeometry(x1 - x0, h, L);
  g.translate(0, h / 2, 0);
  g.rotateX(-a);
  const zc = (z0 + z1) / 2;
  g.translate((x0 + x1) / 2, yAt(zc) + off, zc);
  return g;
}

// ---------- walls with openings ----------
function wall(C, { matrix, u0, u1, top, openings = [], layers }) {
  const shape = new THREE.Shape();
  const vb = F - 0.035;
  shape.moveTo(u0, vb); shape.lineTo(u1, vb); shape.lineTo(u1, top(u1)); shape.lineTo(u0, top(u0)); shape.closePath();
  for (const o of openings) {
    const h = new THREE.Path();
    h.moveTo(o.u0, o.v0); h.lineTo(o.u0, o.v1); h.lineTo(o.u1, o.v1); h.lineTo(o.u1, o.v0); h.closePath();
    shape.holes.push(h);
  }
  for (const L of layers) {
    let s = shape;
    if (L.bottom !== undefined) { // outer skin runs a little lower to cover the floor edge
      s = new THREE.Shape();
      s.moveTo(u0, L.bottom); s.lineTo(u1, L.bottom); s.lineTo(u1, top(u1)); s.lineTo(u0, top(u0)); s.closePath();
      s.holes = shape.holes;
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: L.z1 - L.z0, bevelEnabled: false, steps: 1, curveSegments: 1 });
    g.translate(0, 0, L.z0);
    g.applyMatrix4(matrix);
    C.add(L.key, g, { angle: 20 });
  }
  // frames + glass
  const depth = layers[layers.length - 1].z1;
  const zc = depth * 0.62, fd = 0.07, p = 0.05;
  for (const o of openings) {
    if (o.noFrame) continue;
    const pieces = [
      boxAt(o.u0, o.v0, zc - fd / 2, o.u0 + p, o.v1, zc + fd / 2),
      boxAt(o.u1 - p, o.v0, zc - fd / 2, o.u1, o.v1, zc + fd / 2),
      boxAt(o.u0, o.v1 - p, zc - fd / 2, o.u1, o.v1, zc + fd / 2),
    ];
    if (!o.door) {
      pieces.push(boxAt(o.u0, o.v0, zc - fd / 2, o.u1, o.v0 + p, zc + fd / 2));
      // mullions for long openings
      const w = o.u1 - o.u0, n = Math.max(1, Math.round(w / 1.3));
      for (let i = 1; i < n; i++) {
        const u = o.u0 + (w * i) / n;
        pieces.push(boxAt(u - 0.025, o.v0, zc - fd / 2, u + 0.025, o.v1, zc + fd / 2));
      }
      // interior sill board
      if (o.sill) pieces.push(boxAt(o.u0, o.v0 - 0.03, -0.05, o.u1, o.v0, zc - fd / 2));
      const gl = boxAt(o.u0 + p, o.v0 + p, zc - 0.006, o.u1 - p, o.v1 - p, zc + 0.006);
      gl.applyMatrix4(matrix);
      C.add('glass', gl, { edges: false });
    }
    for (const g of pieces) { g.applyMatrix4(matrix); C.add('frame', g, { angle: 30 }); }
  }
}

// Glazed (or solid) door leaf standing open: hinge point, leaf direction (unit xz), width, height
function doorLeaf(C, hinge, dir, w, h, glazed) {
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(dir[0], 0, dir[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-dir[1], 0, dir[0])
  ).setPosition(hinge[0], F, hinge[1]);
  const th = 0.045;
  if (glazed) {
    const r = 0.06;
    const parts = [
      boxAt(0, 0, -th / 2, r, h, th / 2), boxAt(w - r, 0, -th / 2, w, h, th / 2),
      boxAt(0, h - r, -th / 2, w, h, th / 2), boxAt(0, 0, -th / 2, w, 0.14, th / 2),
      boxAt(w - 0.16, 1.0, -th / 2 - 0.04, w - 0.13, 1.25, th / 2 + 0.04),
    ];
    for (const g of parts) { g.applyMatrix4(m); C.add('frame', g, { angle: 30 }); }
    const gl = boxAt(r, 0.14, -0.005, w - r, h - r, 0.005); gl.applyMatrix4(m); C.add('glass', gl, { edges: false });
  } else {
    const g = boxAt(0, 0, -th / 2, w, h, th / 2); g.applyMatrix4(m); C.add('oak', g);
    const hd = boxAt(w - 0.14, 1.0, -th / 2 - 0.05, w - 0.1, 1.04, th / 2 + 0.05); hd.applyMatrix4(m); C.add('steel', hd);
  }
}

// ---------- furniture ----------
const tmpM = new THREE.Matrix4();
function place(C, key, g, x, z, rot, opts) {
  tmpM.makeRotationY(rot).setPosition(x, 0, z);
  g.applyMatrix4(tmpM);
  C.add(key, g, opts);
}

// Student desk: centred at (x,z); student sits on the -facing side
function desk(C, x, z, face) {
  const rot = face > 0 ? 0 : PI;
  const w = 0.62, d = 0.56, H = 0.75, l = 0.028;
  place(C, 'oak', boxAt(-w / 2, F + H - 0.028, -d / 2, w / 2, F + H, d / 2), x, z, rot);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    place(C, 'steel', boxAt(sx * (w / 2 - 0.03) - l / 2, F, sz * (d / 2 - 0.03) - l / 2, sx * (w / 2 - 0.03) + l / 2, F + H - 0.028, sz * (d / 2 - 0.03) + l / 2), x, z, rot, { edges: false });
  }
  place(C, 'steel', boxAt(w / 2 - 0.05, F + 0.55, -d / 2 + 0.03, w / 2 - 0.03, F + 0.6, d / 2 - 0.03), x, z, rot, { edges: false });
  place(C, 'steel', boxAt(-w / 2 + 0.06, F + 0.58, -d / 2 + 0.04, w / 2 - 0.06, F + 0.6, d / 2 - 0.04), x, z, rot);
}

function chair(C, x, z, face, r) {
  const rot = (face > 0 ? 0 : PI) + (r() - 0.5) * 0.16;
  const s = 0.42, sh = 0.45, l = 0.022;
  place(C, 'chair', boxAt(-s / 2, F + sh - 0.035, -s / 2 + 0.01, s / 2, F + sh, s / 2 - 0.01), x, z, rot);
  place(C, 'chair', boxAt(-s / 2 - 0.02, F + sh + 0.1, -s / 2 + 0.03, -s / 2 + 0.005, F + sh + 0.4, s / 2 - 0.03), x, z, rot);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const top = sx < 0 ? F + sh + 0.38 : F + sh - 0.035;
    const px = sx * (s / 2 - 0.03);
    place(C, 'steel', boxAt(px - l / 2, F, sz * (s / 2 - 0.04) - l / 2, px + l / 2, top, sz * (s / 2 - 0.04) + l / 2), x, z, rot, { edges: false });
  }
}

const BOOK_COLORS = [0x9c4a32, 0xc98b3a, 0x2f5d62, 0x23395b, 0xe7dcc3, 0x6b7a3a, 0x7a2e3a, 0xd9c08a, 0x4e6e81, 0xb0643e, 0x3f4f3f, 0xefe8d8].map((c) => new THREE.Color(c));

function shelfRun(C, x0, x1, zWall, dir, r) {
  // low bookshelves along a wall; dir = +1 if the room is at +z of the wall
  const D = 0.32, H = 0.88, mod = 1.2;
  const n = Math.floor((x1 - x0) / mod);
  const zb = zWall, zf = zWall + dir * D;
  const za = Math.min(zb, zf), zz = Math.max(zb, zf);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * mod, b = a + mod;
    C.add('oak', boxAt(a, F, za, a + 0.02, F + H, zz));
    if (i === n - 1) C.add('oak', boxAt(b - 0.02, F, za, b, F + H, zz));
    C.add('oak', boxAt(a, F + H - 0.025, za, b, F + H, zz));
    C.add('oak', boxAt(a, F, za, b, F + 0.07, zz));
    for (const lv of [0.33, 0.61]) C.add('oak', boxAt(a + 0.02, F + lv - 0.02, za, b - 0.02, F + lv, zz));
    // books
    for (const base of [0.07, 0.33, 0.61]) {
      let u = a + 0.03;
      while (u < b - 0.06) {
        if (r() < 0.08) { u += 0.08 + r() * 0.15; continue; }
        const bw = 0.018 + r() * 0.03, bh = 0.15 + r() * 0.09, bd = 0.17 + r() * 0.08;
        if (u + bw > b - 0.03) break;
        const c = BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)].clone().multiplyScalar(0.85 + r() * 0.25);
        const z0 = dir > 0 ? zb + 0.02 : zb - 0.02 - bd, z1 = dir > 0 ? zb + 0.02 + bd : zb - 0.02;
        C.add('vcol', boxAt(u, F + base, z0, u + bw, F + base + bh, z1), { edges: false, color: c });
        u += bw + 0.002;
      }
    }
  }
}

function pinboard(C, xFace, dir, z0, z1, r) {
  // dir: +1 if the board faces +x
  const y0 = F + 1.0, y1 = F + 2.05;
  C.add('cork', boxAt(xFace, y0, z0, xFace + dir * 0.025, y1, z1));
  C.add('frame', boxAt(xFace, y0 - 0.02, z0 - 0.02, xFace + dir * 0.03, y0, z1 + 0.02));
  C.add('frame', boxAt(xFace, y1, z0 - 0.02, xFace + dir * 0.03, y1 + 0.02, z1 + 0.02));
  const papers = [0xfaf6ec, 0xf4d58d, 0xbfd8d2, 0xf2b8a0, 0xd9e4b8, 0xffffff];
  for (let i = 0; i < 9; i++) {
    const w = 0.2 + r() * 0.15, h = 0.25 + r() * 0.12;
    const zc = z0 + 0.15 + r() * (z1 - z0 - 0.3), yc = y0 + 0.18 + r() * (y1 - y0 - 0.36);
    const c = new THREE.Color(papers[Math.floor(r() * papers.length)]);
    C.add('vcol', boxAt(xFace + dir * 0.025, yc - h / 2, zc - w / 2, xFace + dir * 0.03, yc + h / 2, zc + w / 2), { edges: false, color: c });
  }
}

function whiteboard(C, xFace, dir, z0, z1) {
  const y0 = F + 0.9, y1 = F + 2.1;
  C.add('board', boxAt(xFace, y0, z0, xFace + dir * 0.02, y1, z1));
  for (const g of [
    boxAt(xFace, y0 - 0.03, z0 - 0.03, xFace + dir * 0.035, y0, z1 + 0.03),
    boxAt(xFace, y1, z0 - 0.03, xFace + dir * 0.035, y1 + 0.03, z1 + 0.03),
    boxAt(xFace, y0 - 0.03, z0 - 0.03, xFace + dir * 0.035, y1 + 0.03, z0),
    boxAt(xFace, y0 - 0.03, z1, xFace + dir * 0.035, y1 + 0.03, z1 + 0.03),
    boxAt(xFace, y0 - 0.06, z0 + 0.2, xFace + dir * 0.09, y0 - 0.03, z1 - 0.2),
  ]) C.add('steel', g, { angle: 30 });
}

// Light fittings, read by lighting.js: pendants (x, y, z, length) and veranda downlights (x, y, z)
export const FITTINGS = { pendants: [], downlights: [] };

function pendant(C, xc, zc, len) {
  const y = ceilY(zc) - 0.85;
  FITTINGS.pendants.push([xc, y, zc, len]);
  C.add('frame', boxAt(xc - len / 2, y + 0.02, zc - 0.07, xc + len / 2, y + 0.08, zc + 0.07));
  C.add('lamp', boxAt(xc - len / 2 + 0.02, y, zc - 0.055, xc + len / 2 - 0.02, y + 0.02, zc + 0.055), { edges: false });
  for (const s of [-1, 1]) {
    const x = xc + s * (len / 2 - 0.3);
    C.add('steel', boxAt(x - 0.004, y + 0.08, zc - 0.004, x + 0.004, ceilY(zc), zc + 0.004), { edges: false });
  }
}

// ---------- tree (alpha-tested leaf cards so it casts real dappled shadows) ----------
function tree(C, leaves, x, z, s, seed) {
  const r = rng(seed);
  const trunk = new THREE.CylinderGeometry(0.16 * s, 0.28 * s, 3.4 * s, 9, 1);
  trunk.translate(x, 1.7 * s, z);
  C.add('bark', trunk, { angle: 50 });
  const center = new THREE.Vector3(x, 5.0 * s, z);
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * PI * 2 + r() * 0.8, tilt = 0.55 + r() * 0.35, len = (2.0 + r() * 1.2) * s;
    const b = new THREE.CylinderGeometry(0.05 * s, 0.11 * s, len, 6, 1);
    b.translate(0, len / 2, 0);
    b.rotateZ(-tilt); b.rotateY(yaw);
    b.translate(x, (2.6 + r() * 0.8) * s, z);
    C.add('bark', b, { angle: 50 });
  }
  const cards = [];
  const clumps = 16;
  for (let c = 0; c < clumps; c++) {
    const th = r() * PI * 2, ph = Math.acos(2 * r() - 1) * 0.8;
    const cc = center.clone().add(new THREE.Vector3(Math.sin(ph) * Math.cos(th) * 2.6 * s, Math.cos(ph) * 1.4 * s - 0.2 * s, Math.sin(ph) * Math.sin(th) * 2.6 * s));
    for (let k = 0; k < 42; k++) {
      const sz = (0.75 + r() * 0.5) * s;
      const g = new THREE.PlaneGeometry(sz, sz);
      g.rotateX(r() * PI); g.rotateY(r() * PI * 2); g.rotateZ(r() * PI);
      const off = new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.7, r() - 0.5).multiplyScalar(1.9 * s);
      g.translate(cc.x + off.x, cc.y + off.y, cc.z + off.z);
      // foliage normals point away from the canopy centre: soft, rounded shading
      const p = g.attributes.position, n = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3(p.getX(i) - center.x, (p.getY(i) - center.y) * 1.4, p.getZ(i) - center.z).normalize();
        n.setXYZ(i, v.x, v.y, v.z);
      }
      cards.push(g.toNonIndexed());
    }
  }
  leaves.push(...cards);
}

// ---------- build ----------
export function buildPavilion(scene, mats) {
  const C = new Collector();
  const r = rng(7);
  FITTINGS.pendants.length = 0; FITTINGS.downlights.length = 0;

  // Ground
  const ground = new THREE.PlaneGeometry(700, 700, 1, 1); ground.rotateX(-PI / 2);
  C.add('ground', ground, { edges: false });

  // Floor structure
  C.add('rim', boxAt(-hx + 0.03, 0.38, -hz + 0.03, hx - 0.03, F - 0.04, hz - 0.03));
  // finished floor, one per room (kept clear of the wall volumes so the plan cut reads as solid poché)
  C.add('floor', boxAt(-hx + t, F - 0.04, -hz + t, -BUILD.tp / 2, F, hz - t), { edges: false });
  C.add('floor', boxAt(BUILD.tp / 2, F - 0.04, -hz + t, hx - t, F, hz - t), { edges: false });

  // Veranda deck + stairs
  const dz = hz + BUILD.deck;
  C.add('deck', boxAt(-hx, F - 0.045, hz, hx, F, dz - 0.04));
  C.add('rim', boxAt(-hx, 0.36, dz - 0.05, hx, F - 0.005, dz));
  C.add('rim', boxAt(-hx, 0.36, hz, -hx + 0.05, F - 0.005, dz - 0.05));
  C.add('rim', boxAt(hx - 0.05, 0.36, hz, hx, F - 0.005, dz - 0.05));
  for (const sgn of [-1, 1]) {
    const xa = sgn < 0 ? -hx : hx - 2.23, xb = sgn < 0 ? -hx + 2.23 : hx;
    for (let i = 1; i <= 3; i++) {
      const top = F - 0.15 * i, z0 = dz + 0.3 * (i - 1) - 0.02, z1 = dz + 0.3 * i;
      C.add('deck', boxAt(xa + 0.06, top - 0.04, z0, xb - 0.06, top, z1));
    }
    for (const xs of [xa + 0.03, xb - 0.03]) {
      const a = Math.atan2(F, 0.9), L = Math.hypot(F, 0.9) + 0.1;
      const g = new THREE.BoxGeometry(0.05, 0.22, L);
      g.rotateX(a); g.translate(xs, F / 2 - 0.05, dz + 0.45);
      C.add('rim', g);
    }
  }

  // Adjustable steel feet
  for (let i = 0; i <= 10; i++) {
    for (let j = 0; j <= 8; j++) {
      const x = -hx + 0.35 + (i * (2 * hx - 0.7)) / 10, z = -hz + 0.35 + (j * (2 * hz + BUILD.deck - 0.8)) / 8;
      const c = new THREE.CylinderGeometry(0.03, 0.03, 0.34, 8); c.translate(x, 0.21, z);
      C.add('steel', c, { edges: false });
      C.add('steel', boxAt(x - 0.08, 0, z - 0.08, x + 0.08, 0.025, z + 0.08), { edges: false });
    }
  }

  // ---- Walls ----
  const Mx = (rot, x, z) => new THREE.Matrix4().makeRotationY(rot).setPosition(x, 0, z);
  const ext = [{ key: 'ply', z0: 0, z1: 0.12 }, { key: 'clad', z0: 0.12, z1: t, bottom: F - 0.12 }];
  const win = (a, b, v0, v1, extra = {}) => ({ u0: a, u1: b, v0: F + v0, v1: F + v1, ...extra });
  const mirror = (list) => list.map((o) => ({ ...o, u0: -o.u1, u1: -o.u0 }));

  // Front (veranda) wall: u = x
  const frontCR1 = [
    win(-10.62, -9.7, 0, 2.4, { door: true }),
    win(-8.9, -7.3, 0.85, 2.4, { sill: true }), win(-6.4, -4.8, 0.85, 2.4, { sill: true }), win(-3.9, -2.3, 0.85, 2.4, { sill: true }),
    win(-10.3, -7.7, 2.75, 3.45), win(-7.1, -4.5, 2.75, 3.45), win(-3.9, -1.3, 2.75, 3.45),
  ];
  wall(C, { matrix: Mx(0, 0, hz - t), u0: -hx, u1: hx, top: () => roofY(hz), openings: [...frontCR1, ...mirror(frontCR1)], layers: ext });

  // Back wall: u = -x
  const backCR1 = [win(-9.4, -7.8, 0.95, 2.3, { sill: true }), win(-6.2, -4.6, 0.95, 2.3, { sill: true }), win(-3.0, -1.4, 0.95, 2.3, { sill: true })];
  wall(C, { matrix: Mx(PI, 0, -hz + t), u0: -hx, u1: hx, top: () => roofY(-hz), openings: [...backCR1, ...mirror(backCR1)], layers: ext });

  // End walls: left u = z, right u = -z
  const endWins = [win(-3.2, -1.7, 0.9, 2.4, { sill: true }), win(1.0, 2.5, 0.9, 2.4, { sill: true })];
  wall(C, { matrix: Mx(-PI / 2, -hx + t, 0), u0: -hz + t, u1: hz - t, top: (u) => roofY(u), openings: endWins, layers: ext });
  wall(C, { matrix: Mx(PI / 2, hx - t, 0), u0: -hz + t, u1: hz - t, top: (u) => roofY(-u), openings: mirror(endWins), layers: ext });

  // Partition between the classrooms, with a connecting door at the back
  wall(C, {
    matrix: Mx(-PI / 2, BUILD.tp / 2, 0), u0: -hz + t, u1: hz - t, top: (u) => ceilY(u),
    openings: [win(-4.9, -3.95, 0, 2.2, { door: true, noFrame: true })],
    layers: [{ key: 'ply', z0: 0, z1: BUILD.tp }],
  });

  // Door leaves, standing open against the walls
  doorLeaf(C, [-hx + t + 0.02, hz - t], [0, -1], 0.9, 2.32, true);
  doorLeaf(C, [hx - t - 0.02, hz - t], [0, -1], 0.9, 2.32, true);
  doorLeaf(C, [BUILD.tp / 2, -4.9], [1, 0], 0.93, 2.18, false);

  // ---- Roof, soffit, glulam ----
  const rx = hx + 0.5, rzb = -hz - 0.5, rzf = dz + 0.4;
  C.add('roof', sloped(-rx, rx, rzb, rzf, roofY, 0, 0.22));
  C.add('roof', sloped(-rx - 0.04, -rx, rzb, rzf, roofY, -0.04, 0.3));
  C.add('roof', sloped(rx, rx + 0.04, rzb, rzf, roofY, -0.04, 0.3));
  C.add('roof', boxAt(-rx - 0.04, roofY(rzf) - 0.06, rzf, rx + 0.04, roofY(rzf) + 0.28, rzf + 0.05));
  C.add('roof', boxAt(-rx - 0.04, roofY(rzb) - 0.04, rzb - 0.04, rx + 0.04, roofY(rzb) + 0.24, rzb));
  C.add('soffit', sloped(-rx, rx, hz, rzf, roofY, -0.03, 0.03), { angle: 20 });
  C.add('soffit', sloped(-rx, rx, rzb, -hz, roofY, -0.03, 0.03), { angle: 20 });
  // recessed downlights in the veranda soffit, between the glulam rafters
  for (const x of [-8.0, -2.675, 2.675, 8.0]) {
    const zc = hz + 1.15, yc = roofY(zc) - 0.035;
    const rim = new THREE.CylinderGeometry(0.085, 0.085, 0.012, 20); rim.translate(x, yc - 0.006, zc);
    C.add('frame', rim, { edges: false });
    const lens = new THREE.CylinderGeometry(0.065, 0.065, 0.004, 20); lens.translate(x, yc - 0.014, zc);
    C.add('lamp', lens, { edges: false });
    FITTINGS.downlights.push([x, yc - 0.02, zc]);
  }
  for (const x of [-10.65, -5.35, 0, 5.35, 10.65]) C.add('glulam', sloped(x - 0.08, x + 0.08, hz, rzf - 0.32, roofY, -0.37, 0.34));
  C.add('glulam', sloped(-rx, rx, rzf - 0.32, rzf, roofY, -0.37, 0.34));
  for (const s of [-1, 1]) C.add('glulam', sloped(s > 0 ? rx - 0.16 : -rx, s > 0 ? rx : -rx + 0.16, hz, rzf - 0.32, roofY, -0.37, 0.34));

  // Interior ceilings + pendants
  C.add('ceiling', sloped(-hx + t, -BUILD.tp / 2, -hz + t, hz - t, ceilY, -0.035, 0.035), { angle: 20 });
  C.add('ceiling', sloped(BUILD.tp / 2, hx - t, -hz + t, hz - t, ceilY, -0.035, 0.035), { angle: 20 });
  for (const xc of [-7.9, -3.1, 3.1, 7.9]) for (const zc of [-2.3, 2.3]) pendant(C, xc, zc, 3.4);

  // ---- Furniture (positions read off the reference plan) ----
  const fx = (px) => ((px - 287) * 21.66) / 768 - hx;
  const fz = (py) => ((py - 183) * 10.8) / 381 - hz;
  const rows = [];
  for (const top of [227, 398]) for (let i = 0; i < 6; i++) rows.push(fz(top + i * 21.3 + 10));
  for (const cs of [329, 392, 455, 518]) for (const z of rows) {
    desk(C, fx(cs + 19 + 12.5), z, +1);
    chair(C, fx(cs + 8.5) + (r() - 0.5) * 0.05, z + (r() - 0.5) * 0.05, +1, r);
  }
  for (const ds of [779, 842, 905, 969]) for (const z of rows) {
    desk(C, fx(ds + 12.5), z, -1);
    chair(C, fx(ds + 27 + 8.5) + (r() - 0.5) * 0.05, z + (r() - 0.5) * 0.05, -1, r);
  }
  // Teacher desks + chairs
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? fx(618) : fx(700), x1 = s < 0 ? fx(648) : fx(726);
    const z0 = fz(474), z1 = fz(530);
    C.add('oak', boxAt(x0, F + 0.72, z0, x1, F + 0.75, z1));
    C.add('oak', boxAt(x0 + 0.02, F, z0 + 0.02, x0 + 0.05, F + 0.72, z1 - 0.02));
    C.add('oak', boxAt(x1 - 0.05, F, z0 + 0.02, x1 - 0.02, F + 0.72, z1 - 0.02));
    C.add('oak', boxAt(x0 + 0.05, F + 0.3, z0 + 0.02, x1 - 0.05, F + 0.7, z0 + 0.45));
    chair(C, s < 0 ? x1 + 0.35 : x0 - 0.35, (z0 + z1) / 2, -s, r);
  }
  // Whiteboards on the partition (students face it), pinboards on the end walls
  whiteboard(C, -BUILD.tp / 2, -1, -3.1, 1.9);
  whiteboard(C, BUILD.tp / 2, 1, -3.1, 1.9);
  pinboard(C, -hx + t, 1, -1.4, 0.6, r);
  pinboard(C, hx - t, -1, -1.4, 0.6, r);
  // Low bookshelves along the back wall
  shelfRun(C, -hx + t + 0.3, -1.3, -hz + t, 1, r);
  shelfRun(C, 1.3, hx - t - 0.3, -hz + t, 1, r);

  // Trees
  const leaves = [];
  TREES.forEach(([x, z, sc], i) => tree(C, leaves, x, z, sc, 11 + i * 12));

  // ---- merge + meshes ----
  const group = new THREE.Group();
  for (const [key, geos] of Object.entries(C.parts)) {
    const g = mergeGeometries(geos, false);
    const mesh = new THREE.Mesh(g, mats[key]);
    mesh.castShadow = key !== 'glass' && key !== 'ground' && key !== 'lamp';
    mesh.receiveShadow = key !== 'glass';
    if (key === 'glass') mesh.renderOrder = 2;
    mesh.name = key;
    group.add(mesh);
  }
  const lg = mergeGeometries(leaves, false);
  const leafMesh = new THREE.Mesh(lg, mats.leaf);
  leafMesh.castShadow = true; leafMesh.receiveShadow = true; leafMesh.name = 'leaves';
  group.add(leafMesh);

  const edges = new THREE.LineSegments(mergeGeometries(C.edges, false), inkLineMaterial(1));
  edges.renderOrder = 1;
  edges.name = 'edges';
  group.add(edges);
  scene.add(group);
  return group;
}
