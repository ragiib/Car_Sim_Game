// Cached procedural PBR textures with Sobel-generated normal & roughness maps.

import * as THREE from 'three';

const cache = new Map();

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalize(canvas, rx = 1, ry = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Convert a grayscale height canvas into a tangent-space normal map canvas. */
export function heightToNormalCanvas(hCanvas, strength = 2.0) {
  const w = hCanvas.width;
  const h = hCanvas.height;
  const src = hCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const oCtx = out.getContext('2d');
  const img = oCtx.createImageData(w, h);
  const sample = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const i = (y * w + x) * 4;
      img.data[i] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  oCtx.putImageData(img, 0, 0);
  return out;
}

/** Metallic car paint micro-flake normal map. */
export function getPaintFlakeNormal() {
  if (cache.has('paintFlake')) return cache.get('paintFlake');
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const rand = seeded(101);
  const img = ctx.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    img.data[i] = 112 + Math.floor(rand() * 32);
    img.data[i + 1] = 112 + Math.floor(rand() * 32);
    img.data[i + 2] = 236 + Math.floor(rand() * 19);
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = finalize(c, 10, 10, false);
  cache.set('paintFlake', tex);
  return tex;
}

/** Tire tread & sidewall normal map. */
export function getTireNormalMap() {
  if (cache.has('tireNormal')) return cache.get('tireNormal');
  const h = makeCanvas(128, 128);
  const ctx = h.getContext('2d');
  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#e0e0e0';
  ctx.lineWidth = 6;
  for (let y = -16; y < 144; y += 18) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(58, y + 10);
    ctx.moveTo(128, y);
    ctx.lineTo(70, y + 10);
    ctx.stroke();
  }
  ctx.fillStyle = '#181818';
  ctx.fillRect(58, 0, 12, 128);
  const tex = finalize(heightToNormalCanvas(h, 2.4), 1, 3, false);
  cache.set('tireNormal', tex);
  return tex;
}

/** Rich asphalt road albedo + normal + roughness with cracks, patches & wear tracks. */
export function getRoadPBR(isMain = false) {
  const key = isMain ? 'roadMain' : 'roadSide';
  if (cache.has(key)) return cache.get(key);

  const w = 256, h = 256;
  const colC = makeCanvas(w, h);
  const hgtC = makeCanvas(w, h);
  const rghC = makeCanvas(w, h);
  const cCtx = colC.getContext('2d');
  const hCtx = hgtC.getContext('2d');
  const rCtx = rghC.getContext('2d');
  const rand = seeded(isMain ? 307 : 409);

  cCtx.fillStyle = '#2d3138';
  cCtx.fillRect(0, 0, w, h);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, w, h);

  // Aggregate stone speckle
  for (let i = 0; i < 9000; i++) {
    const x = rand() * w, y = rand() * h;
    const v = 30 + Math.floor(rand() * 34);
    cCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    cCtx.fillRect(x, y, 2, 2);
    const hv = 90 + Math.floor(rand() * 80);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
    const rv = 170 + Math.floor(rand() * 75);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 2, 2);
  }

  // Asphalt patches
  for (let i = 0; i < 3; i++) {
    const px = 28 + rand() * 160, py = rand() * 200;
    const pw = 28 + rand() * 44, ph = 24 + rand() * 52;
    cCtx.fillStyle = 'rgba(28,31,36,0.55)';
    cCtx.fillRect(px, py, pw, ph);
    rCtx.fillStyle = 'rgba(130,130,130,0.6)';
    rCtx.fillRect(px, py, pw, ph);
  }

  // Hairline tar cracks
  cCtx.strokeStyle = 'rgba(12,14,18,0.8)';
  hCtx.strokeStyle = '#202020';
  cCtx.lineWidth = 1.6;
  hCtx.lineWidth = 2;
  for (let k = 0; k < 2; k++) {
    let cx = 36 + rand() * 184, cy = rand() * 90;
    cCtx.beginPath(); hCtx.beginPath();
    cCtx.moveTo(cx, cy); hCtx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rand() - 0.5) * 28;
      cy += 18 + rand() * 20;
      cCtx.lineTo(cx, cy); hCtx.lineTo(cx, cy);
    }
    cCtx.stroke(); hCtx.stroke();
  }

  // Polished tire wear ruts
  cCtx.fillStyle = 'rgba(18,20,24,0.28)';
  cCtx.fillRect(58, 0, 32, h);
  cCtx.fillRect(166, 0, 32, h);
  rCtx.fillStyle = 'rgba(145,145,145,0.55)';
  rCtx.fillRect(58, 0, 32, h);
  rCtx.fillRect(166, 0, 32, h);

  // Reflective lane markings
  cCtx.fillStyle = 'rgba(242,245,248,0.92)';
  cCtx.fillRect(12, 0, 6, h);
  cCtx.fillRect(238, 0, 6, h);
  rCtx.fillStyle = '#555555';
  rCtx.fillRect(12, 0, 6, h);
  rCtx.fillRect(238, 0, 6, h);

  if (isMain) {
    cCtx.fillStyle = '#f5bc38';
    cCtx.fillRect(121, 0, 4, h);
    cCtx.fillRect(131, 0, 4, h);
    rCtx.fillRect(121, 0, 4, h);
    rCtx.fillRect(131, 0, 4, h);
  } else {
    cCtx.fillStyle = 'rgba(246,248,250,0.92)';
    cCtx.fillRect(124, 24, 8, 92);
    cCtx.fillRect(124, 152, 8, 92);
    rCtx.fillRect(124, 24, 8, 92);
    rCtx.fillRect(124, 152, 8, 92);
  }

  const out = {
    map: finalize(colC, 1, 1, true),
    normalMap: finalize(heightToNormalCanvas(hgtC, 2.2), 1, 1, false),
    roughnessMap: finalize(rghC, 1, 1, false),
  };
  cache.set(key, out);
  return out;
}

/** Detail normal map for terrain macro/micro variation. */
export function getTerrainDetailNormal() {
  if (cache.has('terrainNormal')) return cache.get('terrainNormal');
  const w = 256, h = 256;
  const hgt = makeCanvas(w, h);
  const ctx = hgt.getContext('2d');
  const rand = seeded(503);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 6500; i++) {
    const v = 70 + Math.floor(rand() * 120);
    const sz = 2 + Math.floor(rand() * 5);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * w, rand() * h, sz, sz);
  }
  const tex = finalize(heightToNormalCanvas(hgt, 2.6), 16, 16, false);
  cache.set('terrainNormal', tex);
  return tex;
}

/** Layered water normal map for animated multi-octave ripples. */
export function getWaterNormalMap() {
  if (cache.has('waterNormal')) return cache.get('waterNormal');
  const w = 256, h = 256;
  const hgt = makeCanvas(w, h);
  const ctx = hgt.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x / w) * Math.PI * 2;
      const v = (y / h) * Math.PI * 2;
      const n =
        Math.sin(u * 2 + Math.cos(v * 3)) * 0.35 +
        Math.cos(v * 4 - u * 2) * 0.25 +
        Math.sin(u * 6 + v * 5) * 0.2 +
        Math.cos(u * 9 - v * 7) * 0.12;
      const val = Math.round((n * 0.5 + 0.5) * 255);
      const i = (y * w + x) * 4;
      img.data[i] = val; img.data[i + 1] = val; img.data[i + 2] = val; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = finalize(heightToNormalCanvas(hgt, 3.0), 1, 1, false);
  cache.set('waterNormal', tex);
  return tex;
}

/** Alpha-tested leaf card texture for broadleaf or pine foliage. */
export function getLeafCardTexture(type = 'leaf') {
  const key = `card_${type}`;
  if (cache.has(key)) return cache.get(key);
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const rand = seeded(type === 'pine' ? 719 : 821);
  ctx.clearRect(0, 0, 128, 128);

  const count = type === 'pine' ? 42 : 28;
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.7) * 42;
    const x = 64 + Math.cos(a) * rad;
    const y = 64 + Math.sin(a) * rad;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + (rand() - 0.5) * 0.8);
    if (type === 'pine') {
      const g = 88 + Math.floor(rand() * 48);
      ctx.fillStyle = `rgb(${28 + Math.floor(rand() * 20)},${g},${42 + Math.floor(rand() * 18)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const g = 112 + Math.floor(rand() * 58);
      ctx.fillStyle = `rgb(${48 + Math.floor(rand() * 34)},${g},${36 + Math.floor(rand() * 24)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 11, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

/** License plate canvas texture. */
export function getLicensePlateTexture() {
  if (cache.has('plate')) return cache.get('plate');
  const c = makeCanvas(256, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 30, 64);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX · 01', 142, 35);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('plate', tex);
  return tex;
}

/** Facade normal map matching 4x4 window grid in textures.js. */
export function getFacadeNormalMap() {
  if (cache.has('facadeNormal')) return cache.get('facadeNormal');
  const h = makeCanvas(256, 256);
  const ctx = h.getContext('2d');
  ctx.fillStyle = '#b0b0b0';
  ctx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 4; r++) {
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(0, r * 64 + 59, 256, 5);
    for (let col = 0; col < 4; col++) {
      ctx.fillStyle = '#303030';
      ctx.fillRect(col * 64 + 12, r * 64 + 12, 40, 38);
    }
  }
  const tex = finalize(heightToNormalCanvas(h, 2.2), 1, 1, false);
  cache.set('facadeNormal', tex);
  return tex;
}

/** Glowing billboard screen texture. */
export function getBillboardTexture() {
  if (cache.has('billboard')) return cache.get('billboard');
  const c = makeCanvas(512, 256);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, '#0f172a');
  g.addColorStop(0.55, '#1e3a5f');
  g.addColorStop(1, '#c2410c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = '#ff9a3c';
  ctx.font = '900 58px sans-serif';
  ctx.fillText('APEX', 38, 108);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('HORIZON', 38, 168);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('SUNSET VALLEY · OPEN ROAD', 40, 214);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('billboard', tex);
  return tex;
}

/** Soft radial contact shadow decal texture. */
export function getContactShadowTexture() {
  if (cache.has('contactShadow')) return cache.get('contactShadow');
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.72)');
  g.addColorStop(0.6, 'rgba(0,0,0,0.38)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  cache.set('contactShadow', tex);
  return tex;
}

/** Soft radial light pool texture for street lamps. */
export function getLightPoolTexture() {
  if (cache.has('lightPool')) return cache.get('lightPool');
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,214,130,0.52)');
  g.addColorStop(0.45, 'rgba(255,190,95,0.22)');
  g.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set('lightPool', tex);
  return tex;
}
