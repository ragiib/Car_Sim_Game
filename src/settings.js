// Shared constants and persisted user settings (delegating presets/flags to graphics.js).

import { DEFAULT_GRAPHICS_FLAGS, getGraphicsPreset } from './graphics.js';

export const WORLD_SEED = 4207;
export const CHUNK_SIZE = 200;
export const WATER_LEVEL = 0.0;
export const TOWN_HEIGHT = 4.0;
export const DAY_DURATION_SEC = 600; // 10 minutes per full day

const STORAGE_KEY = 'apex_horizon_settings_v2';

const DEFAULT_SETTINGS = {
  quality: 'high',
  paintIndex: 0,
  showFps: false,
  mouseSens: 1.0,
  invertY: false,
  mouseSteer: false,
  masterVolume: 0.7,
  engineVolume: 0.8,
  sfxVolume: 0.75,
  flags: { ...DEFAULT_GRAPHICS_FLAGS },
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        flags: { ...DEFAULT_GRAPHICS_FLAGS, ...(parsed.flags || {}) },
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_SETTINGS, flags: { ...DEFAULT_GRAPHICS_FLAGS } };
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

export function getPreset(quality) {
  return getGraphicsPreset(quality);
}
