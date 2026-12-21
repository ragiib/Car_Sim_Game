// Procedural canvas textures for roads, buildings, terrain detail, and particle sprites.

import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Road asphalt texture with dashed centerline, solid edge lines, and grain. */
export function createRoadTexture(isMain = false) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');

  // Base asphalt
  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle asphalt grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 34 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Slight tire wear tracks
  ctx.fillStyle = 'rgba(18, 20, 24, 0.28)';
  ctx.fillRect(58, 0, 32, 256);
  ctx.fillRect(166, 0, 32, 256);

  // Edge solid white lines
  ctx.fillStyle = 'rgba(235, 238, 242, 0.85)';
  ctx.fillRect(12, 0, 6, 256);
  ctx.fillRect(238, 0, 6, 256);

  // Center lane marking
  if (isMain) {
    ctx.fillStyle = '#f1b938';
    ctx.fillRect(121, 0, 4, 256);
    ctx.fillRect(131, 0, 4, 256);
  } else {
    ctx.fillStyle = 'rgba(244, 246, 248, 0.88)';
    ctx.fillRect(124, 24, 8, 92);
    ctx.fillRect(124, 152, 8, 92);
  }

  return finalizeTexture(c, 1, 1, true);
}

/** Roughness noise map for road asphalt (slightly uneven wear). */
export function createAsphaltRoughnessTexture() {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cccccc';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2000; i++) {
    const v = 165 + Math.floor(Math.random() * 75);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 3, 3);
  }
  return finalizeTexture(c, 1, 2, false);
}

/** Building facade texture (albedo + emissive window mask for night lights). */
export function createBuildingFacadeTextures(seedOffset = 0, litRatio = 0.45) {
  const w = 256;
  const h = 256;
  const colorC = makeCanvas(w, h);
  const emC = makeCanvas(w, h);
  const cCtx = colorC.getContext('2d');
  const eCtx = emC.getContext('2d');

  // Neutral white/light gray facade so instance colors tint it cleanly
  cCtx.fillStyle = '#e5e7eb';
  cCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Subtle vertical plaster noise & floor bands
  const cols = 4;
  const rows = 4;
  const cellW = w / cols;
  const cellH = h / rows;

  // Deterministic pseudo-random helper
  let s = (seedOffset + 1) * 9176;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    // Horizontal concrete ledge
    cCtx.fillStyle = 'rgba(0,0,0,0.14)';
    cCtx.fillRect(0, r * cellH + cellH - 5, w, 5);

    for (let col = 0; col < cols; col++) {
      const wx = col * cellW + 12;
      const wy = r * cellH + 12;
      const ww = cellW - 24;
      const wh = cellH - 26;

      // Window frame
      cCtx.fillStyle = '#475569';
      cCtx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      const isLit = rand() < litRatio;
      if (isLit) {
        cCtx.fillStyle = '#36506c';
        const warm = rand() > 0.25;
        eCtx.fillStyle = warm ? '#ffcf7d' : '#b7e2ff';
        eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
      } else {
        cCtx.fillStyle = '#1e293b';
      }
      cCtx.fillRect(wx, wy, ww, wh);

      // Diagonal glass reflection highlight
      cCtx.fillStyle = 'rgba(186, 230, 253, 0.22)';
      cCtx.beginPath();
      cCtx.moveTo(wx, wy + wh * 0.65);
      cCtx.lineTo(wx + ww * 0.65, wy);
      cCtx.lineTo(wx + ww * 0.9, wy);
      cCtx.lineTo(wx, wy + wh * 0.9);
      cCtx.closePath();
      cCtx.fill();

      // Mullion crossbar
      cCtx.fillStyle = '#334155';
      cCtx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      cCtx.fillRect(wx, wy + wh * 0.5 - 1, ww, 2);
    }
  }

  return {
    map: finalizeTexture(colorC, 1, 1, true),
    emissiveMap: finalizeTexture(emC, 1, 1, true),
  };
}

/** Subtle detail grain overlaid on vertex-colored terrain. */
export function createTerrainDetailTexture() {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8500; i++) {
    const v = 195 + Math.floor(Math.random() * 60);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 2, 2 + Math.random() * 2);
  }
  return finalizeTexture(c, 22, 22, true);
}

/** Soft radial smoke puff texture. */
export function createSmokeTexture() {
  const c = makeCanvas(64, 64);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(240,244,248,0.85)');
  g.addColorStop(0.5, 'rgba(215,222,230,0.42)');
  g.addColorStop(1, 'rgba(200,210,220,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Sidewalk concrete paving texture. */
export function createSidewalkTexture() {
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9ca3af';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 64, 64);
  ctx.strokeRect(64, 0, 64, 64);
  ctx.strokeRect(0, 64, 64, 64);
  ctx.strokeRect(64, 64, 64, 64);
  for (let i = 0; i < 800; i++) {
    const v = 135 + Math.floor(Math.random() * 40);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  return finalizeTexture(c, 8, 8, true);
}

/** Soft radial glow texture for headlights / brake light halos. */
export function createGlowTexture(innerColor = 'rgba(255,245,210,0.95)') {
  const c = makeCanvas(64, 64);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.35, innerColor.replace(/[\d.]+\)$/, '0.45)'));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
