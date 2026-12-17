import { id } from './id.js';
import { en } from './en.js';
import { store } from '../core/state.js';
import { storage } from '../services/storage.js';
import { CONFIG } from '../core/config.js';

const dicts = { id, en };

export function t(key, params = {}) {
  const lang = store.get().lang || 'id';
  let str = (dicts[lang] && dicts[lang][key]) ?? (dicts.id[key]) ?? key;
  Object.keys(params).forEach(k => { str = str.replaceAll(`{${k}}`, String(params[k])); });
  return str;
}

export function getLang() { return store.get().lang || 'id'; }

export function setLang(lang) {
  const next = lang === 'en' ? 'en' : 'id';
  store.patch('lang', next);
  storage.set(CONFIG.STORAGE_KEYS.LANG, next);
  applyTranslations();
  document.documentElement.lang = next;
}

export function initLang() {
  const saved = storage.get(CONFIG.STORAGE_KEYS.LANG, null);
  const lang = saved === 'en' || saved === 'id' ? saved : 'id';
  store.patch('lang', lang);
  document.documentElement.lang = lang;
  applyTranslations();
}

export function applyTranslations(root = document) {
  const lang = getLang();
  root.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    const val = t(key);
    if (el.hasAttribute('data-i18n-html')) el.innerHTML = val;
    else el.textContent = val;
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.getAttribute('data-i18n-placeholder');
    el.setAttribute('placeholder', t(key));
  });
  root.querySelectorAll('[data-i18n-title]').forEach(el => {
    el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
  });
  root.querySelectorAll('[data-i18n-aria]').forEach(el => {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
  });
  // update active lang buttons
  root.querySelectorAll('[data-lang]').forEach(btn => {
    const isActive = btn.getAttribute('data-lang') === lang;
    btn.classList.toggle('active', isActive);
    if (btn.classList.contains('lang-btn')) btn.setAttribute('aria-pressed', String(isActive));
  });
  root.querySelectorAll('[data-lang-value]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-lang-value') === lang);
  });
}
