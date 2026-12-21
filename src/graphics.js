// Central graphics feature flags, Low/Medium/High/Ultra presets, CSM patching, and dynamic resolution scaler.

export const GRAPHICS_PRESETS = {
  low: {
    label: 'Low',
    chunkRadius: 1,
    physicsRadius: 1,
    nearLodSegs: 28,
    farLodSegs: 12,
    useCSM: false,
    cascades: 1,
    shadowSize: 1024,
    headlightShadows: false,
    fogNear: 120,
    fogFar: 460,
    pixelRatioCap: 1.0,
    rainCount: 600,
    treeDensity: 0.55,
    grassCount: 0,
    flags: {
      csm: false,
      ibl: false,
      clouds: true,
      godRays: false,
      smaa: false,
      bloom: false,
      gtao: false,
      grading: true,
      speedFx: false,
      dof: false,
      heatHaze: false,
      planarWater: false,
      grass: false,
      rearMirror: false,
      volumetricLights: false,
      dynRes: true,
    },
  },
  medium: {
    label: 'Medium',
    chunkRadius: 2,
    physicsRadius: 1,
    nearLodSegs: 36,
    farLodSegs: 14,
    useCSM: true,
    cascades: 3,
    shadowSize: 1024,
    headlightShadows: false,
    fogNear: 180,
    fogFar: 740,
    pixelRatioCap: 1.5,
    rainCount: 1400,
    treeDensity: 0.8,
    grassCount: 1200,
    flags: {
      csm: true,
      ibl: true,
      clouds: true,
      godRays: false,
      smaa: true,
      bloom: true,
      gtao: false,
      grading: true,
      speedFx: true,
      dof: false,
      heatHaze: false,
      planarWater: false,
      grass: true,
      rearMirror: false,
      volumetricLights: true,
      dynRes: true,
    },
  },
  high: {
    label: 'High',
    chunkRadius: 3,
    physicsRadius: 1,
    nearLodSegs: 42,
    farLodSegs: 16,
    useCSM: true,
    cascades: 3,
    shadowSize: 2048,
    headlightShadows: false,
    fogNear: 240,
    fogFar: 980,
    pixelRatioCap: 1.5,
    rainCount: 2200,
    treeDensity: 0.95,
    grassCount: 2800,
    flags: {
      csm: true,
      ibl: true,
      clouds: true,
      godRays: true,
      smaa: true,
      bloom: true,
      gtao: true,
      grading: true,
      speedFx: true,
      dof: true,
      heatHaze: false,
      planarWater: true,
      grass: true,
      rearMirror: true,
      volumetricLights: true,
      dynRes: true,
    },
  },
  ultra: {
    label: 'Ultra',
    chunkRadius: 3,
    physicsRadius: 1,
    nearLodSegs: 48,
    farLodSegs: 18,
    useCSM: true,
    cascades: 3,
    shadowSize: 4096,
    headlightShadows: true,
    fogNear: 280,
    fogFar: 1120,
    pixelRatioCap: 1.5,
    rainCount: 3000,
    treeDensity: 1.0,
    grassCount: 4500,
    flags: {
      csm: true,
      ibl: true,
      clouds: true,
      godRays: true,
      smaa: true,
      bloom: true,
      gtao: true,
      grading: true,
      speedFx: true,
      dof: true,
      heatHaze: true,
      planarWater: true,
      grass: true,
      rearMirror: true,
      volumetricLights: true,
      dynRes: true,
    },
  },
};

export const DEFAULT_GRAPHICS_FLAGS = { ...GRAPHICS_PRESETS.high.flags };

// Track features that failed at runtime so we never retry a crashing shader
export const disabledFeatures = new Set();

export function safeRun(featureName, fn, fallback = null) {
  if (disabledFeatures.has(featureName)) return fallback;
  try {
    return fn();
  } catch (err) {
    console.warn(`[Graphics] "${featureName}" disabled after error:`, err);
    disabledFeatures.add(featureName);
    return fallback;
  }
}

export function getGraphicsPreset(name) {
  return GRAPHICS_PRESETS[name] || GRAPHICS_PRESETS.high;
}

/** Attach CSM safely while preserving any custom onBeforeCompile shader patch. */
export function attachMaterialWithCSM(csm, material, customPatch = null) {
  if (csm && typeof csm.setupMaterial === 'function') {
    try {
      csm.setupMaterial(material);
    } catch (err) {
      console.warn('[Graphics] CSM setupMaterial failed:', err);
    }
  }
  if (customPatch) {
    const prev = material.onBeforeCompile;
    const prevKey = material.customProgramCacheKey;
    material.onBeforeCompile = (shader, renderer) => {
      if (prev) prev.call(material, shader, renderer);
      try {
        customPatch(shader);
      } catch (err) {
        console.warn('[Graphics] Custom shader patch failed:', err);
      }
    };
    material.customProgramCacheKey = () =>
      (prevKey ? prevKey.call(material) : '') + '|' + (customPatch.cacheKey || 'patch');
  }
  material.needsUpdate = true;
  return material;
}

/**
 * Dynamic resolution scaler targeting ~60 FPS on laptop GPUs (0.6x–1.0x render scale).
 * Also triggers a gentle auto-degrade notice if average FPS stays below 55 for 5 seconds.
 */
export class DynamicResScaler {
  constructor() {
    this.scale = 1.0;
    this.minScale = 0.6;
    this.maxScale = 1.0;
    this._samples = [];
    this._adjustTimer = 0;
    this._lowFpsTimer = 0;
    this._degradedStep = 0;
    this._lastNotice = 0;
  }

  reset() {
    this.scale = 1.0;
    this._lowFpsTimer = 0;
    this._degradedStep = 0;
    this._samples.length = 0;
  }

  update(dt, enabled, qualityName, onResize, onAutoDegrade) {
    this._samples.push(dt);
    if (this._samples.length > 45) this._samples.shift();
    if (!enabled) {
      if (this.scale !== 1.0) {
        this.scale = 1.0;
        onResize(1.0);
      }
      return this.scale;
    }

    this._adjustTimer += dt;
    if (this._adjustTimer < 0.8 || this._samples.length < 20) return this.scale;
    this._adjustTimer = 0;

    let sum = 0;
    for (let i = 0; i < this._samples.length; i++) sum += this._samples[i];
    const avgDt = sum / this._samples.length;
    const avgFps = 1 / Math.max(0.001, avgDt);

    if (avgFps < 54 && this.scale > this.minScale) {
      this.scale = Math.max(this.minScale, +(this.scale - 0.08).toFixed(2));
      onResize(this.scale);
    } else if (avgFps > 61 && this.scale < this.maxScale) {
      this.scale = Math.min(this.maxScale, +(this.scale + 0.05).toFixed(2));
      onResize(this.scale);
    }

    // High-preset safeguard: if FPS stays <55 for 5s even at lowered scale, trim costliest pass
    if (qualityName === 'high' && avgFps < 55) {
      this._lowFpsTimer += 0.8;
      if (this._lowFpsTimer >= 5.0 && this._degradedStep < 2) {
        this._lowFpsTimer = 0;
        this._degradedStep++;
        const now = performance.now();
        if (now - this._lastNotice > 4000) {
          this._lastNotice = now;
          onAutoDegrade(this._degradedStep);
        }
      }
    } else {
      this._lowFpsTimer = Math.max(0, this._lowFpsTimer - 0.5);
    }
    return this.scale;
  }
}
