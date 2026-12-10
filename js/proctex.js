// Procedural textures made at load time: fibre-cement cladding panels, standing-seam roof
// sheeting, and an HDR night sky. All tile seamlessly; nothing extra is downloaded.
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Tileable value noise: lattice of `cells` per side, wraps at the texture edge.
function makeNoise(cells, seed) {
  const r = rng(seed), lat = new Float32Array(cells * cells);
  for (let i = 0; i < lat.length; i++) lat[i] = r();
  return (u, v) => { // u, v in [0,1)
    const x = u * cells, y = v * cells;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const i0 = ((x0 % cells) + cells) % cells, i1 = (i0 + 1) % cells;
    const j0 = ((y0 % cells) + cells) % cells, j1 = (j0 + 1) % cells;
    const a = lat[j0 * cells + i0], b = lat[j0 * cells + i1], c = lat[j1 * cells + i0], d = lat[j1 * cells + i1];
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
  };
}

function canvasTex(S, fill, srgb) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  fill(img.data);
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Height field -> tangent-space (OpenGL, +Y up) normal map
function normalFromHeight(h, S, strength) {
  return (d) => {
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const l = h[y * S + ((x - 1 + S) % S)], r = h[y * S + ((x + 1) % S)];
        const u = h[((y - 1 + S) % S) * S + x], dn = h[((y + 1) % S) * S + x];
        // image rows run down, texture v runs up
        let nx = -(r - l) * strength, ny = (dn - u) * strength, nz = 1;
        const k = 1 / Math.hypot(nx, ny, nz);
        const i = (y * S + x) * 4;
        d[i] = (nx * k * 0.5 + 0.5) * 255; d[i + 1] = (ny * k * 0.5 + 0.5) * 255; d[i + 2] = (nz * k * 0.5 + 0.5) * 255; d[i + 3] = 255;
      }
    }
  };
}

/**
 * Fibre-cement cladding. One tile = 2.4 m x 2.4 m: two 1.2 m wide panels, one horizontal joint.
 * Returns { map (subtle per-panel tone), normal (shadow-gap joints + fine grain), rough }.
 */
export function claddingTextures(S = 1024) {
  const pxPerM = S / 2.4, gap = 0.009 * pxPerM, soft = 0.006 * pxPerM;
  const n1 = makeNoise(96, 3), n2 = makeNoise(24, 5), n3 = makeNoise(256, 9);
  const h = new Float32Array(S * S), groove = new Float32Array(S * S), panel = new Float32Array(S * S);
  const tone = [0.985, 1.02, 1.0, 0.975]; // per panel (2 across x 2 courses wrap): faint manufacturing variation
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = Math.min(x % (S / 2), S / 2 - (x % (S / 2)));   // distance to nearest vertical joint
      const dy = Math.min(y, S - y);                             // horizontal joint at the tile edge
      const d = Math.min(dx, dy);
      const g = 1 - Math.min(1, Math.max(0, (d - gap / 2) / soft));
      const u = x / S, v = y / S;
      const fine = n3(u, v) * 0.35 + n1(u, v) * 0.5 + n2(u, v) * 0.15;
      const i = y * S + x;
      groove[i] = g;
      h[i] = -g * 1.0 + fine * 0.05;
      panel[i] = tone[(x < S / 2 ? 0 : 1) + (y < S / 2 ? 0 : 2)] * (0.97 + 0.06 * n2(u, v));
    }
  }
  const normal = canvasTex(S, normalFromHeight(h, S, 2.2));
  const rough = canvasTex(S, (d) => {
    for (let i = 0; i < S * S; i++) {
      const r = 0.58 + (h[i] + groove[i]) * 0.6 + groove[i] * 0.3;
      const v = Math.max(0, Math.min(1, r)) * 255;
      d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
  });
  const map = canvasTex(S, (d) => {
    for (let i = 0; i < S * S; i++) {
      const v = Math.min(255, panel[i] * (1 - 0.55 * groove[i]) * 240);
      d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
  }, true);
  return { map, normal, rough };
}

/** Standing-seam metal roof. One tile = 2.0 m; seams every 0.5 m running down the slope (texture v). */
export function roofTextures(S = 1024) {
  const pxPerM = S / 2.0, pitch = S / 4, rib = 0.028 * pxPerM, flank = 0.012 * pxPerM;
  const streak = makeNoise(64, 21), wob = makeNoise(8, 4), fine = makeNoise(256, 13);
  const h = new Float32Array(S * S), ribM = new Float32Array(S * S), st = new Float32Array(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const c = x % pitch, d = Math.min(c, pitch - c);
      let r = 0;
      if (d < rib / 2) r = 1;
      else if (d < rib / 2 + flank) { const t = (d - rib / 2) / flank; r = 1 - t * t * (3 - 2 * t); }
      const u = x / S, v = y / S;
      const i = y * S + x;
      ribM[i] = r;
      // a little oil-canning in the pans, and stiffening ribs halfway between seams
      const mid = Math.abs(c - pitch / 2) < 0.004 * pxPerM ? 0.12 : 0;
      h[i] = r * 1.0 + (1 - r) * (wob(u, v) - 0.5) * 0.06 + mid + fine(u, v) * 0.01;
      st[i] = streak(u * 0.25, v); // stretched along the fall line: weathering streaks
    }
  }
  const normal = canvasTex(S, normalFromHeight(h, S, 3.0));
  const rough = canvasTex(S, (d) => {
    for (let i = 0; i < S * S; i++) {
      const r = 0.34 + (st[i] - 0.5) * 0.16 - ribM[i] * 0.06;
      const v = Math.max(0, Math.min(1, r)) * 255;
      d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
  });
  return { normal, rough };
}

/**
 * HDR equirectangular night sky: deep blue gradient, a warm glow of distant town lights on the
 * horizon, stars, a faint milky way band, and a moon in direction `moonDir`.
 */
export function nightSky(moonDir, W = 2048, H = 1024) {
  const data = new Uint16Array(W * H * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const r = rng(77);
  const px = new Float32Array(W * H * 3);
  const mwNoise = makeNoise(48, 31);
  // milky way: a great circle tilted across the sky
  const mwN = new THREE.Vector3(0.35, 0.55, -0.76).normalize();
  for (let j = 0; j < H; j++) {
    const v = (j + 0.5) / H, el = (v - 0.5) * Math.PI;   // DataTexture rows start at the bottom
    const s = Math.sin(el), cel = Math.cos(el);
    let R, G, B;
    if (el < 0) { // ground below the horizon
      const k = Math.exp(el * 18);
      R = 0.0025 + 0.010 * k; G = 0.0025 + 0.010 * k; B = 0.0032 + 0.016 * k;
    } else {
      const t = Math.pow(Math.min(1, el / (Math.PI / 2)), 0.55);
      R = 0.0016 + (0.010 - 0.0016) * (1 - t); G = 0.0026 + (0.013 - 0.0026) * (1 - t); B = 0.0075 + (0.030 - 0.0075) * (1 - t);
      const glow = Math.exp(-el * 14);
      R += 0.022 * glow; G += 0.013 * glow; B += 0.010 * glow;
    }
    for (let i = 0; i < W; i++) {
      const o = (j * W + i) * 3;
      let rr = R, gg = G, bb = B;
      if (el > 0) {
        const az = ((i + 0.5) / W - 0.5) * Math.PI * 2;
        const dx = cel * Math.cos(az), dz = cel * Math.sin(az);
        const dist = Math.abs(dx * mwN.x + s * mwN.y + dz * mwN.z);
        const band = Math.exp(-dist * dist * 40) * (0.4 + 0.9 * mwNoise((i / W), (j / H) * 2 % 1));
        const fade = Math.min(1, el * 6);
        rr += 0.006 * band * fade; gg += 0.0065 * band * fade; bb += 0.009 * band * fade;
      }
      px[o] = rr; px[o + 1] = gg; px[o + 2] = bb;
    }
  }
  // stars
  for (let k = 0; k < Math.round(6500 * W / 2048); k++) {
    const i = Math.floor(r() * W), v = 0.5 + Math.asin(r()) / Math.PI; // uniform over the upper hemisphere
    const j = Math.floor(v * H);
    const el = (v - 0.5) * Math.PI;
    if (el < 0.03) continue;
    const b = (0.015 + Math.pow(r(), 10) * 1.1) * Math.min(1, el * 8);
    const tint = r();
    const cr = tint < 0.2 ? 1.0 : tint > 0.8 ? 0.8 : 0.95, cb = tint < 0.2 ? 0.75 : tint > 0.8 ? 1.1 : 1.0;
    const o = (j * W + i) * 3;
    px[o] += b * cr; px[o + 1] += b * 0.95; px[o + 2] += b * cb;
    if (b > 0.7) { // the brightest bleed into their neighbours
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const q = (((j + dj + H) % H) * W + ((i + di + W) % W)) * 3;
        px[q] += b * 0.25 * cr; px[q + 1] += b * 0.24; px[q + 2] += b * 0.25 * cb;
      }
    }
  }
  // moon: disc + halo, placed where the moonlight comes from
  const mu = Math.atan2(moonDir.z, moonDir.x) / (Math.PI * 2) + 0.5;
  const mv = Math.asin(moonDir.y) / Math.PI + 0.5;
  const ci = mu * W, cj = mv * H, rad = Math.max(0.0105, 2.2 * Math.PI / H), haloR = 0.35;
  const span = Math.ceil(haloR / Math.PI * H) + 2;
  const md = moonDir.clone().normalize(), dir = new THREE.Vector3();
  const mn = makeNoise(16, 41);
  for (let j = Math.max(0, Math.floor(cj - span)); j < Math.min(H, Math.ceil(cj + span)); j++) {
    const el = ((j + 0.5) / H - 0.5) * Math.PI;
    const spanI = Math.ceil(span / Math.max(0.2, Math.cos(el)));
    for (let ii = Math.floor(ci - spanI); ii < Math.ceil(ci + spanI); ii++) {
      const i = ((ii % W) + W) % W;
      const az = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      dir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
      const a = Math.acos(Math.min(1, dir.dot(md)));
      const o = (j * W + i) * 3;
      if (a < rad) {
        const mare = 0.78 + 0.22 * mn(((a / rad) * 0.5 + 0.25 + (i - ci) * 0.002) % 1, ((j - cj) * 0.02 + 0.5) % 1);
        const limb = 0.85 + 0.15 * Math.sqrt(1 - (a / rad) ** 2);
        const v = 38 * mare * limb;
        px[o] = v * 0.98; px[o + 1] = v; px[o + 2] = v * 1.04;
      } else if (a < haloR) {
        const g = 0.07 * Math.exp(-(a - rad) / 0.05) + 0.012 * Math.exp(-(a - rad) / 0.16);
        px[o] += g * 0.82; px[o + 1] += g * 0.9; px[o + 2] += g * 1.1;
      }
    }
  }
  for (let p = 0, q = 0; p < W * H; p++, q += 3) {
    data[p * 4] = half(px[q]); data[p * 4 + 1] = half(px[q + 1]); data[p * 4 + 2] = half(px[q + 2]); data[p * 4 + 3] = 15360; // 1.0
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
