import { sessionStore } from '../services/storage.js';
import { store } from '../core/state.js';

export function getSession() { return sessionStore.get(); }
export function setSession(session) { sessionStore.set(session); store.patch('session', session); }
export function clearSession() { sessionStore.clear(); store.patch('session', null); }
export function isAuthenticated() {
  const s = getSession();
  return !!(s && s.subjectKey && s.username && s.loginAt);
}
export function restoreSession() {
  const s = getSession();
  if (s && s.subjectKey && s.username) { store.patch('session', s); return s; }
  return null;
}
