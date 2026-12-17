import { showToast } from '../components/toast.js';
import { t } from '../i18n/index.js';
import { formatNr } from '../utils/helpers.js';
import { copyText } from '../services/clipboardService.js';

export async function copySingleNr(value) {
  if (value === null || value === undefined || value === '') {
    showToast({ message: t('copy.empty'), type: 'warning' });
    return { ok: false };
  }
  const res = await copyText(formatNr(value));
  if (res.ok) showToast({ message: t('copy.success'), type: 'success' });
  else showToast({ message: t('copy.fail'), type: 'error' });
  return res;
}

export function buildNrList(students) {
  // Preserve original order. Empty values stay blank (not "0", not fabricated).
  // This keeps line count/order aligned with the class roster.
  const lines = students.map(s => {
    const v = s.nr;
    if (v === null || v === undefined || v === '') return '';
    return formatNr(v);
  });
  return lines.join('\n');
}

export async function copyNrList(students) {
  if (!students || students.length === 0) {
    showToast({ message: t('copy.empty'), type: 'warning' });
    return { ok: false, count: 0 };
  }
  const text = buildNrList(students);
  // if all empty
  const hasAny = students.some(s => s.nr !== null && s.nr !== undefined && s.nr !== '');
  if (!hasAny) {
    // still copy blank lines? probably not useful. warn.
    showToast({ message: t('copy.empty'), type: 'warning' });
    return { ok: false, count: 0 };
  }
  const res = await copyText(text);
  const count = students.length;
  if (res.ok) showToast({ message: t('copy.successMulti', { count }), type: 'success' });
  else showToast({ message: t('copy.fail'), type: 'error' });
  return { ...res, count };
}
