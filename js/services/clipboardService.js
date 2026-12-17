export async function copyText(text) {
  if (text === null || text === undefined) return { ok: false, reason: 'empty' };
  const value = String(text);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return { ok: true };
    } catch (e) {
      // fallback below
    }
  }
  // fallback
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return { ok: !!ok };
  } catch (e) {
    return { ok: false, reason: e?.message || 'copy_failed' };
  }
}
