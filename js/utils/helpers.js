export function debounce(fn, delay = 250) {
  let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), delay); };
}
export function normalizeText(v) {
  return String(v ?? '').replace(/\s+/g, ' ').trim();
}
export function normalizeKey(v) {
  return normalizeText(v).toLowerCase().replace(/[^a-z0-9]/g, '');
}
export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
export function uid() { return Math.random().toString(36).slice(2, 10); }
export function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
export function isEmptyValue(v) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); }
export function toNumberMaybe(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export function roundGrade(v) {
  const n = toNumberMaybe(v);
  if (n === null) return null;
  // < 0.5 down, >= 0.5 up (standard rounding)
  return Math.round(n);
}
export function formatNr(v) {
  if (v === null || v === undefined || v === '') return '-';
  const n = toNumberMaybe(v);
  if (n === null) return String(v);
  return String(Math.round(n));
}
export function formatScore(v) {
  if (v === null || v === undefined || v === '') return '-';
  const n = toNumberMaybe(v);
  if (n === null) return String(v);
  return String(Math.round(n));
}
export function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  URL.revokeObjectURL(a.href);
}
export function highlightMatch(text, query) {
  const safe = escapeHtml(text ?? '');
  const q = normalizeText(query);
  if (!q) return safe;
  const idx = safe.toLowerCase().indexOf(escapeHtml(q).toLowerCase());
  // fallback simple case-insensitive on original
  const source = String(text ?? '');
  const lower = source.toLowerCase();
  const ql = q.toLowerCase();
  const pos = lower.indexOf(ql);
  if (pos === -1) return escapeHtml(source);
  return escapeHtml(source.slice(0,pos)) + '<mark>' + escapeHtml(source.slice(pos,pos+q.length)) + '</mark>' + escapeHtml(source.slice(pos+q.length));
}
export function formatDateTime(iso, lang='id') {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
}
export function prefersDark() { return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches; }
export function prefersReducedMotion() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
export function gradeLabel(grade, lang='id') { return lang === 'en' ? `Grade ${grade}` : `Kelas ${grade}`; }
