import { CONFIG } from '../core/config.js';

// NOTE: Frontend-only credential gate (not secure for production). See README.
const CREDENTIALS = {
  KKA: { username: 'GuruKKAYadika5', password: 'HopeYadika5#' },
  INF: { username: 'GuruINFYadika5', password: 'HopeYadika5!' }
};

export function validateCredentials(subjectKey, username, password) {
  const expected = CREDENTIALS[subjectKey];
  if (!expected) return { ok: false, reason: 'subject' };
  const uOk = String(username || '').trim() === expected.username;
  const pOk = String(password || '') === expected.password;
  if (uOk && pOk) return { ok: true };
  return { ok: false, reason: 'invalid' };
}

export function getSubject(key) { return CONFIG.SUBJECTS[key] || null; }
