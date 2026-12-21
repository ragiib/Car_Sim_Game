// Seeded 2D simplex noise, deterministic world height, surface lookup, and terrain vertex colors.

import { WORLD_SEED, TOWN_HEIGHT, WATER_LEVEL } from './settings.js';

// --- Fast deterministic 2D Simplex Noise ---
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD3 = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

function buildPerm(seed) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = seed >>> 0;
  for (let i = 255; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  return perm;
}

const PERM = buildPerm(WORLD_SEED);

export function noise2D(xin, yin) {
  const s = (xin + yin) * F2;
  const i = Math.floor(xin + s);
  const j = Math.floor(yin + s);
  const t = (i + j) * G2;
  const x0 = xin - (i - t);
  const y0 = yin - (j - t);
  const i1 = x0 > y0 ? 1 : 0;
  const j1 = x0 > y0 ? 0 : 1;
  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2;
  const y2 = y0 - 1 + 2 * G2;

  const ii = i & 255;
  const jj = j & 255;
  const gi0 = PERM[ii + PERM[jj]] & 7;
  const gi1 = PERM[ii + i1 + PERM[jj + j1]] & 7;
  const gi2 = PERM[ii + 1 + PERM[jj + 1]] & 7;

  let n0 = 0, n1 = 0, n2 = 0;
  let t0 = 0.5 - x0 * x0 - y0 * y0;
  if (t0 >= 0) { t0 *= t0; n0 = t0 * t0 * (GRAD3[gi0][0] * x0 + GRAD3[gi0][1] * y0); }
  let t1 = 0.5 - x1 * x1 - y1 * y1;
  if (t1 >= 0) { t1 *= t1; n1 = t1 * t1 * (GRAD3[gi1][0] * x1 + GRAD3[gi1][1] * y1); }
  let t2 = 0.5 - x2 * x2 - y2 * y2;
  if (t2 >= 0) { t2 *= t2; n2 = t2 * t2 * (GRAD3[gi2][0] * x2 + GRAD3[gi2][1] * y2); }

  return 70 * (n0 + n1 + n2);
}

export function fbm(x, z, octaves = 4, lacunarity = 2.0, gain = 0.5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2D(x * freq, z * freq);
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Scenic Emerald Lake parameters (shared with minimap)
export const LAKE_CENTER = { x: 285, z: 225 };
export const LAKE_RADIUS = 118;

// Optional road query registered by roads.js to carve smooth roadbeds
let roadQueryFn = null;
export function setRoadQuery(fn) {
  roadQueryFn = fn;
}

/** Deterministic natural height BEFORE road flattening. */
export function getBaseTerrainHeight(x, z) {
  const distFromCenter = Math.hypot(x, z);

  // Rolling hills
  const macro = fbm(x * 0.00145, z * 0.00145, 4);
  const detail = fbm(x * 0.0055 + 17.3, z * 0.0055 - 9.1, 3);
  let h = TOWN_HEIGHT + macro * 24 + detail * 4.5;

  // Distant mountain range ring starting beyond ~520m
  const mountainNoise = Math.abs(fbm(x * 0.0011 - 31.2, z * 0.0011 + 12.8, 4));
  const ridge = (1.0 - Math.min(1, mountainNoise)) ** 2;
  const mountainMask = smoothstep(500, 980, distFromCenter);
  h += mountainMask * (34 + (1.0 - ridge) * 86);

  // Flat town plateau around spawn (radius ~138m square-ish rounded box)
  const townCheb = Math.max(Math.abs(x), Math.abs(z));
  const townMask = 1.0 - smoothstep(138, 225, townCheb);
  h = h * (1.0 - townMask) + TOWN_HEIGHT * townMask;

  // Scenic Emerald Lake basin on the east/southeast side
  const warp = fbm(x * 0.009 + 5.1, z * 0.009 - 3.7, 2) * 28;
  const lakeDist = Math.hypot(x - LAKE_CENTER.x, z - LAKE_CENTER.z) + warp;
  const lakeFactor = 1.0 - smoothstep(LAKE_RADIUS - 38, LAKE_RADIUS + 34, lakeDist);
  if (lakeFactor > 0) {
    const targetBed = WATER_LEVEL - 7.5;
    h = h * (1.0 - lakeFactor) + targetBed * lakeFactor;
  }

  return h;
}

/** Final terrain height INCLUDING smooth carving/embankment along roads. */
export function getHeightAt(x, z) {
  let h = getBaseTerrainHeight(x, z);
  if (roadQueryFn) {
    const info = roadQueryFn(x, z);
    if (info && info.dist < info.halfWidth + 8.5) {
      const t = 1.0 - smoothstep(info.halfWidth + 0.8, info.halfWidth + 8.5, info.dist);
      h = h * (1.0 - t) + info.elevation * t;
    }
  }
  return h;
}

/** Surface normal computed via finite differences. */
export function getNormalAt(x, z, eps = 0.75) {
  const hL = getHeightAt(x - eps, z);
  const hR = getHeightAt(x + eps, z);
  const hD = getHeightAt(x, z - eps);
  const hU = getHeightAt(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

/** Surface classification driving tire grip & HUD readout. */
export function getSurfaceType(x, z) {
  if (roadQueryFn) {
    const info = roadQueryFn(x, z);
    if (info) {
      if (info.dist <= info.halfWidth + 0.35) return 'road';
      if (info.dist <= info.halfWidth + 3.2) return 'dirt';
    }
  }
  const h = getHeightAt(x, z);
  if (h < WATER_LEVEL + 0.15) return 'water';
  if (h < WATER_LEVEL + 2.2) return 'sand';
  const n = getNormalAt(x, z, 1.0);
  if (n.y < 0.82 || h > 42) return 'dirt';
  return 'grass';
}

/** Write vertex RGB color (sRGB->linear handled by Three.js Color) based on height, slope, and road shoulder. */
export function computeTerrainColor(x, z, y, ny, outColor) {
  const roadInfo = roadQueryFn ? roadQueryFn(x, z) : null;
  const grain = noise2D(x * 0.035, z * 0.035) * 0.06;

  // Town green manicured turf inside town perimeter
  const townCheb = Math.max(Math.abs(x), Math.abs(z));
  const inTown = townCheb < 138;

  if (y < WATER_LEVEL + 0.1) {
    outColor.setRGB(0.24, 0.28, 0.23); // wet bed
  } else if (y < WATER_LEVEL + 2.35) {
    // Sandy lake shore
    const t = smoothstep(WATER_LEVEL + 0.2, WATER_LEVEL + 2.35, y);
    outColor.setRGB(0.68 - t * 0.18 + grain, 0.62 - t * 0.12 + grain, 0.44 - t * 0.16 + grain * 0.5);
  } else if (y > 68) {
    // Snow-dusted high peaks
    const t = smoothstep(68, 92, y);
    outColor.setRGB(0.42 + t * 0.46 + grain, 0.43 + t * 0.47 + grain, 0.44 + t * 0.49 + grain);
  } else if (ny < 0.78) {
    // Rocky cliffs & steep slopes
    outColor.setRGB(0.39 + grain, 0.37 + grain, 0.34 + grain);
  } else if (y > 38) {
    // Alpine rocky meadow
    const t = smoothstep(38, 68, y);
    outColor.setRGB(0.28 + t * 0.16 + grain, 0.40 + t * 0.02 + grain, 0.24 + t * 0.15 + grain);
  } else if (inTown) {
    outColor.setRGB(0.29 + grain * 0.4, 0.48 + grain * 0.5, 0.23 + grain * 0.4);
  } else {
    // Lush sunlit meadow with subtle patchiness
    const patch = noise2D(x * 0.008 + 4, z * 0.008 - 7);
    const warm = Math.max(0, patch) * 0.11;
    outColor.setRGB(0.23 + warm + grain, 0.45 + patch * 0.05 + grain, 0.18 + grain * 0.5);
  }

  // Soft dirt/gravel shoulder flanking roads
  if (roadInfo && roadInfo.dist < roadInfo.halfWidth + 4.8) {
    const s = 1.0 - smoothstep(roadInfo.halfWidth + 0.4, roadInfo.halfWidth + 4.8, roadInfo.dist);
    const dr = inTown ? 0.50 : 0.46;
    const dg = inTown ? 0.50 : 0.41;
    const db = inTown ? 0.49 : 0.32;
    outColor.r = outColor.r * (1 - s * 0.8) + dr * s * 0.8;
    outColor.g = outColor.g * (1 - s * 0.8) + dg * s * 0.8;
    outColor.b = outColor.b * (1 - s * 0.8) + db * s * 0.8;
  }
}

/** Seeded helper for per-chunk prop scattering. */
export function hash2D(ix, iz, salt = 0) {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(salt, 1442695041) + WORLD_SEED;
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
