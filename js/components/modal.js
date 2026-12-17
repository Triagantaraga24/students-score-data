import { t, applyTranslations } from '../i18n/index.js';
import { formatNr, formatScore } from '../utils/helpers.js';

let lastFocus = null;

function getFocusable(container) {
  return [...container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter(el => !el.disabled && el.offsetParent !== null);
}

function trapFocus(e, container, onClose) {
  if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
  if (e.key !== 'Tab') return;
  const nodes = getFocusable(container);
  if (!nodes.length) return;
  const first = nodes[0], last = nodes[nodes.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

export function openConfirm({ title, bodyHtml, okText, cancelText, onOk }) {
  const overlay = document.getElementById('confirmModalOverlay');
  const titleEl = document.getElementById('confirmModalTitle');
  const bodyEl = document.getElementById('confirmModalBody');
  const okBtn = document.getElementById('confirmModalOk');
  const cancelBtn = document.getElementById('confirmModalCancel');
  const closeBtn = document.getElementById('confirmModalClose');
  titleEl.textContent = title || t('common.confirm');
  bodyEl.innerHTML = bodyHtml || '';
  okBtn.textContent = okText || t('common.confirm');
  cancelBtn.textContent = cancelText || t('common.cancel');
  lastFocus = document.activeElement;
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');

  const close = () => {
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    document.removeEventListener('keydown', handler);
    okBtn.onclick = null; cancelBtn.onclick = null; closeBtn.onclick = null; overlay.onclick = null;
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  };
  const handler = (e) => trapFocus(e, overlay.querySelector('.modal'), close);
  document.addEventListener('keydown', handler);
  cancelBtn.onclick = close;
  closeBtn.onclick = close;
  overlay.onclick = (e) => { if (e.target === overlay) close(); };
  okBtn.onclick = async () => { const fn = onOk; close(); if (fn) await fn(); };
  setTimeout(() => okBtn.focus(), 30);
}

export function closeConfirm() {
  document.getElementById('confirmModalOverlay').classList.remove('open');
}

export function openDrawer(student, subjectName) {
  const overlay = document.getElementById('detailDrawerOverlay');
  const title = document.getElementById('drawerTitle');
  const body = document.getElementById('drawerBody');
  const copyBtn = document.getElementById('drawerCopyNr');
  lastFocus = document.activeElement;
  title.textContent = student.name || '-';
  const nr = student.nr;
  const nrText = formatNr(nr);
  const naText = formatScore(student.na);
  const sumSmtText = formatScore(student.sumSmt);
  const status = (nr === null || nr === undefined || nr === '') ? t('status.emptyBadge') : (Number(nr) === 0 ? t('status.zeroBadge') : t('status.filledBadge'));
  const statusClass = (nr === null || nr === undefined || nr === '') ? 'is-empty' : (Number(nr) === 0 ? 'is-zero' : 'is-filled');
  const gender = student.gender === 'L' ? t('detail.male') : student.gender === 'P' ? t('detail.female') : (student.gender || '-');
  body.innerHTML = `
    <div class="detail-hero">
      <div class="detail-avatar"><i class="fa-solid fa-user-graduate" aria-hidden="true"></i></div>
      <div>
        <div class="detail-name">${escapeHtml(student.name || '-')}</div>
        <div class="detail-sub">${escapeHtml(student.className || '-')} · ${escapeHtml(subjectName || '')}</div>
      </div>
    </div>
    <div class="detail-list">
      <div class="detail-row"><span class="detail-key">${t('detail.studentId')}</span><span class="detail-val mono">${escapeHtml(student.id || '-')}</span></div>
      <div class="detail-row"><span class="detail-key">${t('detail.class')}</span><span class="detail-val">${escapeHtml(student.className || '-')}</span></div>
      <div class="detail-row"><span class="detail-key">${t('detail.gender')}</span><span class="detail-val">${escapeHtml(gender)}</span></div>
      <div class="detail-row"><span class="detail-key">${t('detail.religion')}</span><span class="detail-val">${escapeHtml(student.religion || '-')}</span></div>
      <div class="detail-row"><span class="detail-key">${t('detail.subject')}</span><span class="detail-val">${escapeHtml(subjectName || '-')}</span></div>
      <div class="detail-row"><span class="detail-key">${t('detail.na')}</span><span class="detail-val mono">${escapeHtml(naText)}</span></div>
      <div class="detail-row"><span class="detail-key">${t('detail.sumSmt')}</span><span class="detail-val mono">${escapeHtml(sumSmtText)}</span></div>
      <div class="detail-row"><span class="detail-key">${t('detail.nr')}</span><span class="detail-val nr">${escapeHtml(nrText)}</span></div>
      <div class="detail-row"><span class="detail-key">${t('detail.status')}</span><span class="detail-val"><span class="status-badge ${statusClass}">${escapeHtml(status)}</span></span></div>
    </div>`;
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  copyBtn.onclick = () => {
    document.dispatchEvent(new CustomEvent('copy-nr-single', { detail: { value: nr, name: student.name } }));
  };
  const close = closeDrawer;
  const handler = (e) => trapFocus(e, overlay.querySelector('.drawer'), close);
  document.addEventListener('keydown', handler);
  overlay._handler = handler;
  setTimeout(() => document.getElementById('drawerClose').focus(), 30);
}
export function closeDrawer() {
  const overlay = document.getElementById('detailDrawerOverlay');
  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden', 'true');
  if (overlay._handler) { document.removeEventListener('keydown', overlay._handler); overlay._handler = null; }
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
function escapeHtml(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
