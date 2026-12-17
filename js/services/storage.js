import { CONFIG } from '../core/config.js';

export const storage = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  },
  remove(key) { try { localStorage.removeItem(key); } catch {} }
};

export const sessionStore = {
  get() {
    try { const v = sessionStorage.getItem(CONFIG.STORAGE_KEYS.SESSION); return v ? JSON.parse(v) : null; }
    catch { return null; }
  },
  set(value) {
    try { sessionStorage.setItem(CONFIG.STORAGE_KEYS.SESSION, JSON.stringify(value)); } catch {}
  },
  clear() { try { sessionStorage.removeItem(CONFIG.STORAGE_KEYS.SESSION); } catch {} }
};
