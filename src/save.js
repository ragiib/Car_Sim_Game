// Autosave / Load / Reset manager using localStorage (safe for headless Node tests too).

const SAVE_KEY = 'apex_horizon_save_v1';

function getStorage(customStorage) {
  if (customStorage) return customStorage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function hasSave(storage) {
  const s = getStorage(storage);
  try {
    return Boolean(s && s.getItem(SAVE_KEY));
  } catch {
    return false;
  }
}

export function saveGame(payload, storage) {
  const s = getStorage(storage);
  if (!s) return false;
  try {
    const data = { version: 1, savedAt: Date.now(), ...payload };
    s.setItem(SAVE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(storage) {
  const s = getStorage(storage);
  if (!s) return null;
  try {
    const raw = s.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearSave(storage) {
  const s = getStorage(storage);
  if (!s) return false;
  try {
    s.removeItem(SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
