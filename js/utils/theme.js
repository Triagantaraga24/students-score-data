import { store } from '../core/state.js';
import { storage } from '../services/storage.js';
import { CONFIG } from '../core/config.js';
import { prefersDark } from '../utils/helpers.js';

export function initTheme() {
  const saved = storage.get(CONFIG.STORAGE_KEYS.THEME, null);
  const theme = (saved === 'dark' || saved === 'light') ? saved : (prefersDark() ? 'dark' : 'light');
  applyTheme(theme, false);
}

export function applyTheme(theme, persist = true) {
  const t = theme === 'dark' ? 'dark' : 'light';
  store.patch('theme', t);
  document.body.classList.toggle('dark', t === 'dark');
  const meta = document.querySelector('meta[name="theme-color"]');
  const icon = document.getElementById('themeToggleIcon');
  if (icon) { icon.className = t === 'dark' ? 'fa-solid fa-sun' : 'fa-solid fa-moon'; }
  const toggle = document.getElementById('themeToggle');
  if (toggle) toggle.setAttribute('aria-pressed', String(t === 'dark'));
  document.querySelectorAll('[data-theme-value]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-theme-value') === t);
  });
  if (persist) storage.set(CONFIG.STORAGE_KEYS.THEME, t);
}

export function toggleTheme() {
  const current = store.get().theme || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark', true);
}
