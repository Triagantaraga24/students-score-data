import { CONFIG, getAllClasses, getClassesForGrade, gradeFromClassName } from './core/config.js';
import { store } from './core/state.js';
import { bus } from './core/eventBus.js';
import { cache } from './core/cache.js';
import { storage } from './services/storage.js';
import { initRouter, getRouteFromHash, navigate } from './core/router.js';
import { t, initLang, setLang, applyTranslations, getLang } from './i18n/index.js';
import { initTheme, applyTheme, toggleTheme } from './utils/theme.js';
import { debounce, escapeHtml, formatNr, formatDateTime, normalizeText, highlightMatch } from './utils/helpers.js';
import { showToast } from './components/toast.js';
import { openConfirm, openDrawer, closeDrawer } from './components/modal.js';
import { validateCredentials } from './auth/credentials.js';
import { getSession, setSession, clearSession, restoreSession, isAuthenticated } from './auth/session.js';
import { loadSubjectData, getAllStudents, getClassData } from './data/dataLoader.js';
import { computeStats, distributionBuckets, perClassStats } from './services/statisticsService.js';
import { copySingleNr, copyNrList } from './features/clipboard.js';

/* =========================
   App State (local view state)
========================= */
const view = {
  students: { query: '', grade: 'ALL', className: 'ALL', sort: 'default', page: 1, pageSize: 25 },
  grades:   { query: '', grade: 'X', className: 'X-1', status: 'ALL', nrMin: '', nrMax: '', sort: 'default', page: 1, pageSize: 25 },
  stats:    { grade: 'ALL' },
  charts:   {}
};

let currentStudentsFiltered = []; // for copy filtered on students? not needed
let currentGradesFiltered = [];   // filtered list for grade page (all pages)
let currentGradesClassStudents = []; // full class list for copy all

/* =========================
   Boot
========================= */
document.addEventListener('DOMContentLoaded', init);

async function init() {
  initTheme();
  initLang();
  bindGlobalEvents();
  initRouter(handleRoute);
  restoreSession();
  // initial auth/app state
  const session = getSession();
  if (session && session.subjectKey) {
    await enterApp(session, { fromRestore: true });
  } else {
    showAuth();
  }
  // default hash
  if (!location.hash) location.hash = '#/dashboard';
}

/* =========================
   Auth
========================= */
let pendingSubject = null;

function showAuth() {
  document.getElementById('authView').classList.remove('hidden');
  document.getElementById('appShell').classList.add('hidden');
  showSubjectStep();
}

function showSubjectStep() {
  pendingSubject = null;
  document.getElementById('subjectStep').classList.remove('hidden');
  document.getElementById('loginStep').classList.add('hidden');
  document.getElementById('loginError').classList.remove('show');
  document.getElementById('loginError').textContent = '';
  document.getElementById('loginForm').reset();
}

function subjectDisplayName(subjectKey) {
  const subj = CONFIG.SUBJECTS[subjectKey];
  if (!subj) return '';
  return getLang() === 'en' ? (subj.nameEn || subj.name) : subj.name;
}

function showLoginStep(subjectKey) {
  pendingSubject = subjectKey;
  const subj = CONFIG.SUBJECTS[subjectKey];
  document.getElementById('subjectStep').classList.add('hidden');
  document.getElementById('loginStep').classList.remove('hidden');
  document.getElementById('loginSubjectName').textContent = subj.shortName;
  document.getElementById('loginSubjectDesc').textContent = subjectDisplayName(subjectKey);
  const icon = document.getElementById('loginSubjectIcon');
  icon.className = `subject-icon mini ${subjectKey === 'KKA' ? 'kka' : 'inf'}`;
  icon.innerHTML = `<i class="fa-solid ${subj.icon}" aria-hidden="true"></i>`;
  document.getElementById('loginError').classList.remove('show');
  document.getElementById('username').focus();
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  const err = document.getElementById('loginError');
  err.classList.remove('show');
  err.textContent = '';

  if (!pendingSubject || !CONFIG.SUBJECTS[pendingSubject]) {
    err.textContent = t('auth.errorSubject'); err.classList.add('show'); return;
  }
  if (!username || !password) {
    err.textContent = t('auth.errorEmpty'); err.classList.add('show'); return;
  }
  const btn = document.getElementById('loginBtn');
  btn.classList.add('is-loading'); btn.disabled = true;
  // small delay for UX
  await delay(450);
  const result = validateCredentials(pendingSubject, username, password);
  if (!result.ok) {
    btn.classList.remove('is-loading'); btn.disabled = false;
    err.textContent = t('auth.errorInvalid'); err.classList.add('show');
    document.getElementById('password').focus();
    return;
  }
  const session = { subjectKey: pendingSubject, username, loginAt: new Date().toISOString() };
  setSession(session);
  btn.classList.remove('is-loading'); btn.disabled = false;
  await enterApp(session, { fromRestore: false });
}

async function enterApp(session, { fromRestore }) {
  const subject = CONFIG.SUBJECTS[session.subjectKey];
  if (!subject) { clearSession(); showAuth(); return; }
  document.getElementById('authView').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  applySubjectUI(subject, session);
  setupSidebarForViewport();

  // show loading and load data
  showLoading(t('loading.data'));
  try {
    const payload = await loadSubjectData(subject.key);
    store.patch('data', {
      subjectKey: subject.key,
      classes: payload.classes,
      status: 'ready',
      error: null,
      meta: payload.meta
    });
    // set default grade/class based on available data
    const firstClass = payload.classes[0]?.className || 'X-1';
    view.grades.className = firstClass;
    view.grades.grade = gradeFromClassName(firstClass) || 'X';
    hydrateClassFilters();
    renderAll();
    handleRoute(getRouteFromHash());
  } catch (e) {
    console.error('Data load error:', e);
    store.patch('data', { subjectKey: subject.key, classes: [], status: 'error', error: String(e.message || e), meta: { file: subject.file, worksheets: [], classCount: 0, studentCount: 0, loadedAt: null } });
    showToast({ message: friendlyError(e), type: 'error', duration: 4000 });
    renderAll();
    handleRoute(getRouteFromHash());
  } finally {
    hideLoading();
  }
}

function friendlyError(e) {
  const msg = String(e?.message || e || '');
  if (msg.includes('XLSX_LIBRARY_UNAVAILABLE')) return 'Library pembaca Excel tidak dapat dimuat. Periksa koneksi internet lalu muat ulang halaman.';
  if (msg.includes('INVALID_EXCEL_FILE')) return 'File Excel kosong atau tidak valid.';
  if (msg.includes('FILE_NOT_FOUND')) return t('error.fileNotFound');
  if (msg.includes('SUBJECT_MISMATCH')) return t('error.subjectMismatch');
  if (msg.includes('NO_CLASS_BLOCKS')) return t('error.noClass');
  if (msg.includes('NR_COLUMN_MISSING')) return t('error.noHeader');
  if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('Load failed')) return t('error.fileNotFound');
  return t('toast.dataError') + (msg ? ` (${msg})` : '');
}

function applySubjectUI(subject, session) {
  const displayName = subjectDisplayName(subject.key);
  document.getElementById('sidebarSubjectName').textContent = subject.shortName;
  document.getElementById('topbarSubject').textContent = subject.shortName;
  document.getElementById('dashSubjectPill').textContent = `${subject.shortName} · ${displayName}`;
  document.getElementById('footerSubject').textContent = subject.shortName;
  document.getElementById('sidebarUserName').textContent = session.username || 'Guru';
  document.getElementById('topbarUserName').textContent = session.username || 'Guru';
  const icon = document.getElementById('sidebarSubjectIcon');
  icon.className = `subject-icon mini ${subject.key === 'KKA' ? 'kka' : 'inf'}`;
  icon.innerHTML = `<i class="fa-solid ${subject.icon}" aria-hidden="true"></i>`;
  document.getElementById('dashAccessTime').textContent = formatDateTime(session.loginAt, getLang());
  document.getElementById('settingsUser').textContent = session.username || '-';
  document.getElementById('settingsSubject').textContent = `${displayName} (${subject.shortName})`;
  document.getElementById('settingsLoginTime').textContent = formatDateTime(session.loginAt, getLang());
}

function logout() {
  clearSession();
  cache.clear();
  store.resetData();
  // reset view
  view.students = { query: '', grade: 'ALL', className: 'ALL', sort: 'default', page: 1, pageSize: 25 };
  view.grades = { query: '', grade: 'X', className: 'X-1', status: 'ALL', nrMin: '', nrMax: '', sort: 'default', page: 1, pageSize: 25 };
  view.stats = { grade: 'ALL' };
  destroyCharts();
  document.getElementById('appShell').classList.add('hidden');
  showAuth();
  location.hash = '#/dashboard';
}
/* =========================
   Routing / Navigation
========================= */
function handleRoute(route) {
  const r = route || getRouteFromHash();
  store.patch('route', r);
  // nav active
  document.querySelectorAll('.nav-item[data-route]').forEach(btn => {
    const active = btn.getAttribute('data-route') === r;
    btn.classList.toggle('active', active);
    if (active) btn.setAttribute('aria-current','page'); else btn.removeAttribute('aria-current');
  });
  // pages
  document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
  const page = document.getElementById(`page-${r}`);
  if (page) page.classList.remove('hidden');
  // breadcrumb
  const labels = { dashboard: t('nav.dashboard'), students: t('nav.students'), grades: t('nav.grades'), statistics: t('nav.statistics'), settings: t('nav.settings') };
  document.getElementById('breadcrumbCurrent').textContent = labels[r] || labels.dashboard;
  // close mobile sidebar
  closeSidebarMobile();
  // render page-specific
  if (r === 'dashboard') renderDashboard();
  if (r === 'students') renderStudentsPage();
  if (r === 'grades') renderGradesPage();
  if (r === 'statistics') renderStatisticsPage();
  if (r === 'settings') renderSettingsPage();
  // move focus to main for accessibility
  const main = document.getElementById('mainContent');
  if (main) main.focus({ preventScroll: true });
}

function setupSidebarForViewport() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (window.innerWidth <= 1024) {
    sidebar.classList.remove('collapsed');
  }
}

function openSidebarMobile() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  sidebar.classList.add('open');
  overlay.classList.add('open');
  document.getElementById('mobileMenuBtn').setAttribute('aria-expanded', 'true');
}
function closeSidebarMobile() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  sidebar.classList.remove('open');
  overlay.classList.remove('open');
  const btn = document.getElementById('mobileMenuBtn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}
function toggleSidebar() {
  const isMobile = window.innerWidth <= 1024;
  const sidebar = document.getElementById('sidebar');
  if (isMobile) {
    sidebar.classList.contains('open') ? closeSidebarMobile() : openSidebarMobile();
  } else {
    sidebar.classList.toggle('collapsed');
    const collapsed = sidebar.classList.contains('collapsed');
    document.getElementById('sidebarCollapseBtn').setAttribute('aria-expanded', String(!collapsed));
    document.getElementById('sidebarCollapseBtn').setAttribute('aria-label', collapsed ? (getLang()==='en'?'Expand sidebar':'Bentangkan sidebar') : (getLang()==='en'?'Collapse sidebar':'Ciutkan sidebar'));
  }
}

/* =========================
   Global Events
========================= */
function bindGlobalEvents() {
  // subject selection
  document.querySelectorAll('.subject-card').forEach(card => {
    card.addEventListener('click', () => showLoginStep(card.getAttribute('data-subject')));
  });
  document.getElementById('backToSubject').addEventListener('click', showSubjectStep);
  document.getElementById('loginForm').addEventListener('submit', handleLoginSubmit);
  document.getElementById('togglePassword').addEventListener('click', togglePassword);

  // auth language pills
  document.querySelectorAll('.lang-pill[data-lang]').forEach(btn => {
    btn.addEventListener('click', () => { setLang(btn.getAttribute('data-lang')); renderAll(); handleRoute(getRouteFromHash()); });
  });

  // topbar / sidebar
  document.getElementById('mobileMenuBtn').addEventListener('click', toggleSidebar);
  document.getElementById('sidebarCollapseBtn').addEventListener('click', toggleSidebar);
  document.getElementById('sidebarOverlay').addEventListener('click', closeSidebarMobile);
  document.querySelectorAll('.nav-item[data-route]').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.getAttribute('data-route')));
  });
  document.getElementById('logoutBtn').addEventListener('click', logout);
  document.getElementById('logoutBtnTop').addEventListener('click', logout);
  document.getElementById('logoutBtnSettings').addEventListener('click', logout);

  // theme/lang
  document.getElementById('themeToggle').addEventListener('click', () => { toggleTheme(); renderChartsForCurrent(); });
  document.querySelectorAll('.lang-btn[data-lang]').forEach(btn => {
    btn.addEventListener('click', () => { setLang(btn.getAttribute('data-lang')); renderAll(); handleRoute(getRouteFromHash()); });
  });
  document.querySelectorAll('[data-theme-value]').forEach(btn => btn.addEventListener('click', () => { applyTheme(btn.getAttribute('data-theme-value')); renderChartsForCurrent(); }));
  document.querySelectorAll('[data-lang-value]').forEach(btn => btn.addEventListener('click', () => { setLang(btn.getAttribute('data-lang-value')); renderAll(); handleRoute(getRouteFromHash()); }));

  // global search
  document.getElementById('globalSearchTrigger').addEventListener('click', openGlobalSearch);
  document.getElementById('searchModalOverlay').addEventListener('click', (e) => { if (e.target.id === 'searchModalOverlay') closeGlobalSearch(); });
  document.getElementById('globalSearchInput').addEventListener('input', debounce(onGlobalSearchInput, 180));

  // keyboard
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      const session = getSession();
      if (session) openGlobalSearch();
    }
    if (e.key === 'Escape') {
      closeGlobalSearch();
      closeCopyMenu();
    }
  });

  // dashboard filter
  document.getElementById('dashGradeFilter').addEventListener('change', (e) => { renderDashboard(e.target.value); });
  document.getElementById('statsGradeFilter').addEventListener('change', (e) => { view.stats.grade = e.target.value; renderStatisticsPage(); });

  // students controls
  document.getElementById('studentSearch').addEventListener('input', debounce((e) => { view.students.query = e.target.value; view.students.page = 1; renderStudentsTable(); }, 220));
  document.getElementById('studentGradeFilter').addEventListener('change', (e) => { view.students.grade = e.target.value; view.students.className = 'ALL'; view.students.page = 1; syncStudentClassFilter(); renderStudentsTable(); });
  document.getElementById('studentClassFilter').addEventListener('change', (e) => { view.students.className = e.target.value; view.students.page = 1; renderStudentsTable(); });
  document.getElementById('studentSort').addEventListener('change', (e) => { view.students.sort = e.target.value; view.students.page = 1; renderStudentsTable(); });
  document.getElementById('studentPageSize').addEventListener('change', (e) => { view.students.pageSize = Number(e.target.value); view.students.page = 1; renderStudentsTable(); });
  document.getElementById('studentResetFilter').addEventListener('click', resetStudentFilters);

  // grades controls
  document.getElementById('gradeSearch').addEventListener('input', debounce((e) => { view.grades.query = e.target.value; view.grades.page = 1; renderGradesTable(); }, 220));
  document.getElementById('gradeStatusFilter').addEventListener('change', (e) => { view.grades.status = e.target.value; view.grades.page = 1; renderGradesTable(); });
  document.getElementById('gradeSort').addEventListener('change', (e) => { view.grades.sort = e.target.value; view.grades.page = 1; renderGradesTable(); });
  document.getElementById('gradePageSize').addEventListener('change', (e) => { view.grades.pageSize = Number(e.target.value); view.grades.page = 1; renderGradesTable(); });
  document.getElementById('nrMin').addEventListener('input', debounce(() => { view.grades.nrMin = document.getElementById('nrMin').value; view.grades.page = 1; renderGradesTable(); }, 250));
  document.getElementById('nrMax').addEventListener('input', debounce(() => { view.grades.nrMax = document.getElementById('nrMax').value; view.grades.page = 1; renderGradesTable(); }, 250));
  document.getElementById('gradeResetFilter').addEventListener('click', resetGradeFilters);

  // grade tabs
  document.querySelectorAll('.grade-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const grade = tab.getAttribute('data-grade');
      view.grades.grade = grade;
      const classes = getClassesForGrade(grade);
      view.grades.className = classes[0];
      view.grades.page = 1;
      renderGradesPage();
    });
  });

  // copy menu
  document.getElementById('copyMenuBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleCopyMenu(); });
  document.getElementById('copyAllNrBtn').addEventListener('click', onCopyAllNr);
  document.getElementById('copyFilteredNrBtn').addEventListener('click', onCopyFilteredNr);
  document.addEventListener('click', (e) => {
    const wrap = document.querySelector('.copy-menu-wrap');
    if (wrap && !wrap.contains(e.target)) closeCopyMenu();
  });

  // drawer
  document.getElementById('drawerClose').addEventListener('click', closeDrawer);
  document.getElementById('drawerCloseBtn').addEventListener('click', closeDrawer);
  document.getElementById('detailDrawerOverlay').addEventListener('click', (e) => { if (e.target.id === 'detailDrawerOverlay') closeDrawer(); });

  // copy single from custom event
  document.addEventListener('copy-nr-single', (e) => copySingleNr(e.detail.value));

  // settings
  document.getElementById('reloadDataBtn').addEventListener('click', reloadData);

  // responsive sidebar cleanup
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024) {
      closeSidebarMobile();
    } else {
      document.getElementById('sidebar').classList.remove('collapsed');
    }
  });
}

function togglePassword() {
  const input = document.getElementById('password');
  const btn = document.getElementById('togglePassword');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.setAttribute('aria-pressed', String(show));
  btn.setAttribute('aria-label', show ? t('auth.hidePw') : t('auth.showPw'));
  btn.innerHTML = show ? '<i class="fa-solid fa-eye-slash" aria-hidden="true"></i>' : '<i class="fa-solid fa-eye" aria-hidden="true"></i>';
}
/* =========================
   Rendering
========================= */
function renderAll() {
  applyTranslations();
  syncLangButtons();
  syncThemeButtons();
  refreshSubjectLabels();
  renderDashboard();
  renderStudentsPage();
  renderGradesPage();
  renderStatisticsPage();
  renderSettingsPage();
}

function refreshSubjectLabels() {
  // auth login step
  if (pendingSubject && CONFIG.SUBJECTS[pendingSubject]) {
    const nameEl = document.getElementById('loginSubjectDesc');
    if (nameEl) nameEl.textContent = subjectDisplayName(pendingSubject);
  }
  // app shell
  const session = getSession();
  if (session && CONFIG.SUBJECTS[session.subjectKey]) {
    applySubjectUI(CONFIG.SUBJECTS[session.subjectKey], session);
  }
}

function syncLangButtons() {
  const lang = getLang();
  document.querySelectorAll('[data-lang]').forEach(btn => {
    const active = btn.getAttribute('data-lang') === lang;
    btn.classList.toggle('active', active);
    if (btn.classList.contains('lang-btn')) btn.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-lang-value]').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-lang-value') === lang));
}
function syncThemeButtons() {
  const theme = store.get().theme || 'light';
  document.querySelectorAll('[data-theme-value]').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-theme-value') === theme));
}

function getData() {
  const d = store.get().data;
  return (d && d.status === 'ready') ? d : { classes: [], meta: {}, status: d?.status || 'idle' };
}
function getClasses() { return getData().classes || []; }

function renderDashboard(gradeFilter = null) {
  const data = getData();
  const classes = getClasses();
  const grade = gradeFilter ?? document.getElementById('dashGradeFilter').value ?? 'ALL';
  const filteredClasses = grade === 'ALL' ? classes : classes.filter(c => c.grade === grade);
  const students = filteredClasses.flatMap(c => c.students);
  const stats = computeStats(students);

  setText('kpiTotalStudents', stats.total ? String(stats.total) : '0');
  setText('kpiTotalClasses', String(filteredClasses.length || (grade === 'ALL' ? 0 : 0)));
  setText('kpiTotalGrades', grade === 'ALL' ? '3' : '1');
  setText('kpiAvgNr', stats.avg === null ? '-' : formatNumber(stats.avg, 2));
  setText('kpiMaxNr', stats.max === null ? '-' : formatNr(stats.max));
  setText('kpiMinNr', stats.min === null ? '-' : formatNr(stats.min));
  setText('kpiFilled', String(stats.filled));
  setText('kpiEmpty', String(stats.empty));

  // dynamic footnotes
  const s = getSession();
  const subject = s ? CONFIG.SUBJECTS[s.subjectKey] : null;
  setText('kpiTotalStudentsFoot', subject ? `${stats.total} ${t('common.students')} Â· ${subject.shortName}` : t('kpi.totalStudentsFoot'));
  setText('kpiAvgNrFoot', stats.filled ? `${stats.filled} ${t('stats.filled').toLowerCase()}` : t('kpi.avgNrFoot'));

  renderQuickAccess(classes);
  renderDashboardCharts(filteredClasses, students);
}

function renderQuickAccess(classes) {
  const grid = document.getElementById('quickAccessGrid');
  const all = getAllClasses();
  grid.innerHTML = all.map(className => {
    const cls = classes.find(c => c.className === className);
    const st = cls ? computeStats(cls.students) : { total: 0, avg: null, filled: 0 };
    const grade = gradeFromClassName(className);
    const iconClass = grade === 'X' ? 'x' : grade === 'XI' ? 'xi' : 'xii';
    return `
      <button class="class-quick-card" data-open-class="${escapeHtml(className)}" aria-label="${escapeHtml(t('nav.grades'))} ${escapeHtml(className)}">
        <div class="cqc-top">
          <div class="cqc-icon ${iconClass}"><i class="fa-solid fa-chalkboard-user" aria-hidden="true"></i></div>
          <i class="fa-solid fa-arrow-right cqc-arrow" aria-hidden="true"></i>
        </div>
        <div class="cqc-name">${escapeHtml(className)}</div>
        <div class="cqc-grade">${escapeHtml(gradeLabel(grade))}</div>
        <div class="cqc-stats">
          <span class="cqc-stat"><i class="fa-solid fa-users" aria-hidden="true"></i> <strong>${st.total}</strong></span>
          <span class="cqc-stat"><i class="fa-solid fa-chart-simple" aria-hidden="true"></i> <strong>${st.avg === null ? '-' : formatNumber(st.avg,1)}</strong></span>
        </div>
      </button>`;
  }).join('');
  grid.querySelectorAll('[data-open-class]').forEach(btn => {
    btn.addEventListener('click', () => {
      const className = btn.getAttribute('data-open-class');
      openClassInGrades(className);
    });
  });
}

function openClassInGrades(className) {
  const grade = gradeFromClassName(className) || 'X';
  view.grades.grade = grade;
  view.grades.className = className;
  view.grades.page = 1;
  view.grades.query = '';
  view.grades.status = 'ALL';
  view.grades.nrMin = '';
  view.grades.nrMax = '';
  view.grades.sort = 'default';
  navigate('grades');
  renderGradesPage();
}

/* =========================
   Students Page
========================= */
function hydrateClassFilters() {
  const classes = getClasses();
  const all = getAllClasses().filter(name => classes.some(c => c.className === name));
  const sel = document.getElementById('studentClassFilter');
  const current = view.students.className;
  sel.innerHTML = `<option value="ALL">${escapeHtml(t('common.allClasses'))}</option>` + all.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  sel.value = all.includes(current) ? current : 'ALL';
  view.students.className = sel.value;
}

function syncStudentClassFilter() {
  const classes = getClasses();
  const grade = view.students.grade;
  const allowed = (grade === 'ALL' ? getAllClasses() : getClassesForGrade(grade)).filter(name => classes.some(c => c.className === name));
  const sel = document.getElementById('studentClassFilter');
  const current = view.students.className;
  sel.innerHTML = `<option value="ALL">${escapeHtml(t('common.allClasses'))}</option>` + allowed.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  sel.value = allowed.includes(current) ? current : 'ALL';
  view.students.className = sel.value;
}

function resetStudentFilters() {
  view.students = { query: '', grade: 'ALL', className: 'ALL', sort: 'default', page: 1, pageSize: Number(document.getElementById('studentPageSize').value) || 25 };
  document.getElementById('studentSearch').value = '';
  document.getElementById('studentGradeFilter').value = 'ALL';
  document.getElementById('studentSort').value = 'default';
  syncStudentClassFilter();
  renderStudentsTable();
}

function renderStudentsPage() {
  syncStudentClassFilter();
  // keep control values
  document.getElementById('studentSearch').value = view.students.query;
  document.getElementById('studentGradeFilter').value = view.students.grade;
  document.getElementById('studentClassFilter').value = view.students.className;
  document.getElementById('studentSort').value = view.students.sort;
  document.getElementById('studentPageSize').value = String(view.students.pageSize);
  renderStudentsTable();
}

function renderStudentsTable() {
  const classes = getClasses();
  let rows = classes.flatMap(cls => cls.students.map(s => ({ ...s, className: cls.className, grade: cls.grade })));
  // filters
  if (view.students.grade !== 'ALL') rows = rows.filter(r => r.grade === view.students.grade);
  if (view.students.className !== 'ALL') rows = rows.filter(r => r.className === view.students.className);
  const q = normalizeText(view.students.query).toLowerCase();
  if (q) {
    rows = rows.filter(r => String(r.name || '').toLowerCase().includes(q) || String(r.id || '').toLowerCase().includes(q));
  }
  rows = sortRows(rows, view.students.sort);
  const total = rows.length;
  const pageSize = view.students.pageSize;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  view.students.page = Math.min(view.students.page, totalPages);
  const start = (view.students.page - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);

  const tbody = document.getElementById('studentTableBody');
  tbody.innerHTML = pageRows.map((s) => {
    const nrText = formatNr(s.nr);
    const nrClass = (s.nr === null || s.nr === undefined || s.nr === '') ? 'is-empty' : (Number(s.nr) === 0 ? 'is-zero' : '');
    return `<tr>
      <td class="col-no">${escapeHtml(String(s.number ?? ''))}</td>
      <td class="mono">${escapeHtml(s.id || '-')}</td>
      <td class="name-cell"><button class="name-link" data-detail-id="${escapeHtml(s.subject+'__'+s.className+'__'+s.id+'__'+s.number)}" data-name="${escapeHtml(s.name)}">${highlightMatch(s.name || '-', view.students.query)}</button></td>
      <td class="col-gender">${escapeHtml(s.gender || '-')}</td>
      <td>${escapeHtml(s.className || '-')}</td>
      <td class="col-nr"><span class="nr-value ${nrClass}">${escapeHtml(nrText)}</span></td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('[data-detail-id]').forEach(btn => btn.addEventListener('click', () => {
    const row = pageRows.find(r => (r.subject+'__'+r.className+'__'+r.id+'__'+r.number) === btn.getAttribute('data-detail-id'));
    if (row) openStudentDetail(row);
  }));

  document.getElementById('studentEmpty').classList.toggle('hidden', total !== 0);
  document.getElementById('studentTableWrap').classList.toggle('has-empty', total === 0);
  setText('studentTableMeta', `${total} ${t('common.students')}`);
  renderPagination('studentPagination', 'studentPaginationInfo', total, pageSize, view.students.page, (p) => { view.students.page = p; renderStudentsTable(); });
}
function gradeLabel(grade) {
  const lang = getLang();
  return lang === 'en' ? `Grade ${grade}` : `Kelas ${grade}`;
}
/* =========================
   Grades Page
========================= */
function renderGradesPage() {
  const classes = getClasses();
  const grade = view.grades.grade;
  // ensure class belongs to grade
  const gradeClasses = getClassesForGrade(grade).filter(n => classes.some(c => c.className === n));
  if (!gradeClasses.includes(view.grades.className)) {
    view.grades.className = gradeClasses[0] || getClassesForGrade(grade)[0];
  }
  // sync tabs
  document.querySelectorAll('.grade-tab').forEach(tab => {
    const g = tab.getAttribute('data-grade');
    const active = g === grade;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  renderClassPills();
  document.getElementById('activeClassLabel').textContent = view.grades.className;
  // sync controls
  document.getElementById('gradeSearch').value = view.grades.query;
  document.getElementById('gradeStatusFilter').value = view.grades.status;
  document.getElementById('gradeSort').value = view.grades.sort;
  document.getElementById('gradePageSize').value = String(view.grades.pageSize);
  document.getElementById('nrMin').value = view.grades.nrMin;
  document.getElementById('nrMax').value = view.grades.nrMax;
  renderGradesTable();
}

function renderClassPills() {
  const classes = getClasses();
  const grade = view.grades.grade;
  const gradeClasses = getClassesForGrade(grade).filter(n => classes.some(c => c.className === n));
  const container = document.getElementById('classPills');
    container.innerHTML = gradeClasses.map(name => {
    const active = name === view.grades.className;
    return `
    <button class="class-pill ${active ? 'active' : ''}" role="tab" data-class-pill="${escapeHtml(name)}" aria-selected="${String(active)}" aria-pressed="${String(active)}">
      ${escapeHtml(name)}
      <span class="pill-count">${classes.find(cls => cls.className === name)?.students.length || 0}</span>
    </button>`;
  }).join('');
  container.querySelectorAll('[data-class-pill]').forEach(btn => {
    btn.addEventListener('click', () => {
      view.grades.className = btn.getAttribute('data-class-pill');
      view.grades.page = 1;
      renderGradesPage();
    });
  });
}

function resetGradeFilters() {
  view.grades.query = '';
  view.grades.status = 'ALL';
  view.grades.nrMin = '';
  view.grades.nrMax = '';
  view.grades.sort = 'default';
  view.grades.page = 1;
  renderGradesPage();
}

function renderGradesTable() {
  const classes = getClasses();
  const cls = getClassData(classes, view.grades.className);
  const students = cls ? cls.students.map(s => ({ ...s, className: cls.className, grade: cls.grade })) : [];
  currentGradesClassStudents = students.slice(); // original order, full class

  let rows = students.slice();
  const q = normalizeText(view.grades.query).toLowerCase();
  if (q) {
    rows = rows.filter(r => {
      const name = String(r.name || '').toLowerCase();
      const id = String(r.id || '').toLowerCase();
      const no = String(r.number ?? '').toLowerCase();
      return name.includes(q) || id.includes(q) || no.includes(q);
    });
  }
  // status filter
  if (view.grades.status === 'filled') rows = rows.filter(r => r.nr !== null && r.nr !== undefined && r.nr !== '' && Number(r.nr) !== 0);
  if (view.grades.status === 'empty') rows = rows.filter(r => r.nr === null || r.nr === undefined || r.nr === '');
  if (view.grades.status === 'zero') rows = rows.filter(r => r.nr !== null && r.nr !== undefined && r.nr !== '' && Number(r.nr) === 0);

  // range
  const minV = view.grades.nrMin !== '' ? Number(view.grades.nrMin) : null;
  const maxV = view.grades.nrMax !== '' ? Number(view.grades.nrMax) : null;
  if (minV !== null && !Number.isNaN(minV)) rows = rows.filter(r => r.nr !== null && r.nr !== undefined && r.nr !== '' && Number(r.nr) >= minV);
  if (maxV !== null && !Number.isNaN(maxV)) rows = rows.filter(r => r.nr !== null && r.nr !== undefined && r.nr !== '' && Number(r.nr) <= maxV);

  rows = sortRows(rows, view.grades.sort);
  currentGradesFiltered = rows.slice();

  const total = rows.length;
  const pageSize = view.grades.pageSize;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  view.grades.page = Math.min(view.grades.page, totalPages);
  const start = (view.grades.page - 1) * pageSize;
  const pageRows = rows.slice(start, start + pageSize);

  const tbody = document.getElementById('gradeTableBody');
  tbody.innerHTML = pageRows.map((s) => {
    const nrText = formatNr(s.nr);
    const s1 = formatNr(s.s1); const s2 = formatNr(s.s2); const s3 = formatNr(s.s3); const s4 = formatNr(s.s4);
    const na = formatNr(s.na); const sts = formatNr(s.sts); const asas = formatNr(s.asas);
    const isEmpty = s.nr === null || s.nr === undefined || s.nr === '';
    const isZero = !isEmpty && Number(s.nr) === 0;
    const status = isEmpty ? { cls: 'is-empty', label: t('status.emptyBadge') } : isZero ? { cls: 'is-zero', label: t('status.zeroBadge') } : { cls: 'is-filled', label: t('status.filledBadge') };
    const nrClass = isEmpty ? 'is-empty' : (isZero ? 'is-zero' : '');
        const key = `${s.subject}__${s.className}__${s.id}__${s.number}`;
    return `<tr>
      <td class="col-no">${escapeHtml(String(s.number ?? ''))}</td>
      <td class="mono">${escapeHtml(s.id || '-')}</td>
      <td class="name-cell"><button class="name-link" data-grade-detail="${escapeHtml(key)}">${highlightMatch(s.name || '-', view.grades.query)}</button></td>
      <td class="col-score">${escapeHtml(s1)}</td>
      <td class="col-score">${escapeHtml(s2)}</td>
      <td class="col-score">${escapeHtml(s3)}</td>
      <td class="col-score">${escapeHtml(s4)}</td>
      <td class="col-score">${escapeHtml(na)}</td>
      <td class="col-score">${escapeHtml(sts)}</td>
      <td class="col-score">${escapeHtml(asas)}</td>
      <td class="col-nr"><span class="nr-value ${nrClass}">${escapeHtml(nrText)}</span></td>
      <td class="col-status"><span class="status-badge ${status.cls}">${escapeHtml(status.label)}</span></td>
      <td class="col-action">
        <button class="row-action-btn" data-copy-nr="${escapeHtml(key)}" title="${escapeHtml(t('copy.single'))}" aria-label="${escapeHtml(t('copy.single'))} ${escapeHtml(s.name||'')}">
          <i class="fa-solid fa-copy" aria-hidden="true"></i> <span>NR</span>
        </button>
      </td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('[data-grade-detail]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-grade-detail');
      const row = pageRows.find(r => `${r.subject}__${r.className}__${r.id}__${r.number}` === key);
      if (row) openStudentDetail(row);
    });
  });
  tbody.querySelectorAll('[data-copy-nr]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const key = btn.getAttribute('data-copy-nr');
      const row = pageRows.find(r => `${r.subject}__${r.className}__${r.id}__${r.number}` === key);
      if (!row) return;
      await copySingleNr(row.nr);
      btn.classList.add('copied');
      setTimeout(() => btn.classList.remove('copied'), 900);
    });
  });

  document.getElementById('gradeEmpty').classList.toggle('hidden', total !== 0);
  setText('gradeTableMeta', `${total} ${t('common.students')} Â· ${t('common.class')} ${view.grades.className}`);
  renderPagination('gradePagination', 'gradePaginationInfo', total, pageSize, view.grades.page, (p) => { view.grades.page = p; renderGradesTable(); });
}

function openStudentDetail(row) {
  const session = getSession();
  const subject = session ? CONFIG.SUBJECTS[session.subjectKey] : null;
  openDrawer(row, subject ? subject.name : (row.subject || ''));
}

/* =========================
   Copy actions
========================= */
function toggleCopyMenu() {
  const menu = document.getElementById('copyMenu');
  const btn = document.getElementById('copyMenuBtn');
  const open = menu.classList.toggle('open');
  btn.setAttribute('aria-expanded', String(open));
}
function closeCopyMenu() {
  document.getElementById('copyMenu').classList.remove('open');
  document.getElementById('copyMenuBtn').setAttribute('aria-expanded', 'false');
}

async function onCopyAllNr() {
  closeCopyMenu();
  const students = currentGradesClassStudents.slice(); // full class, original order
  if (!students.length) { showToast({ message: t('copy.empty'), type: 'warning' }); return; }
  const hasAny = students.some(s => s.nr !== null && s.nr !== undefined && s.nr !== '');
  if (!hasAny) { showToast({ message: t('copy.empty'), type: 'warning' }); return; }
  openConfirm({
    title: t('copy.confirmAllTitle'),
    bodyHtml: t('copy.confirmAllBody', { count: students.length, className: escapeHtml(view.grades.className) }),
    onOk: async () => { await copyNrList(students); }
  });
}

async function onCopyFilteredNr() {
  closeCopyMenu();
  const students = currentGradesFiltered.slice();
  if (!students.length) { showToast({ message: t('copy.empty'), type: 'warning' }); return; }
  const hasAny = students.some(s => s.nr !== null && s.nr !== undefined && s.nr !== '');
  if (!hasAny) { showToast({ message: t('copy.empty'), type: 'warning' }); return; }
  openConfirm({
    title: t('copy.confirmTitle'),
    bodyHtml: t('copy.confirmBody', { count: students.length, className: escapeHtml(view.grades.className) }),
    onOk: async () => { await copyNrList(students); }
  });
}
/* =========================
   Statistics Page
========================= */
function renderStatisticsPage() {
  const classes = getClasses();
  const grade = view.stats.grade || 'ALL';
  const filtered = grade === 'ALL' ? classes : classes.filter(c => c.grade === grade);
  const students = filtered.flatMap(c => c.students);
  const st = computeStats(students);
  setText('statsTotal', String(st.total));
  setText('statsAvg', st.avg === null ? '-' : formatNumber(st.avg, 2));
  setText('statsMax', st.max === null ? '-' : formatNr(st.max));
  setText('statsMin', st.min === null ? '-' : formatNr(st.min));

  renderStatsTable(filtered);
  renderStatisticsCharts(filtered, students);
}

function renderStatsTable(classes) {
  const tbody = document.getElementById('statsTableBody');
  const rows = perClassStats(classes);
  tbody.innerHTML = rows.map(r => {
    const pct = r.total ? (r.filled / r.total) * 100 : 0;
    return `<tr>
      <td><strong>${escapeHtml(r.className)}</strong></td>
      <td class="num">${r.total}</td>
      <td class="num">${r.filled}</td>
      <td class="num">${r.empty}</td>
      <td class="num">${r.avg === null ? '-' : formatNumber(r.avg, 2)}</td>
      <td class="num">${r.max === null ? '-' : formatNr(r.max)}</td>
      <td class="num">${r.min === null ? '-' : formatNr(r.min)}</td>
      <td>
        <div class="pct-cell">
          <div class="progress-mini" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, pct))}%"></span></div>
          <span class="pct-label">${formatNumber(pct,0)}%</span>
        </div>
      </td>
    </tr>`;
  }).join('') || `<tr><td colspan="8" style="padding:28px; text-align:center; color:var(--text-muted);">${escapeHtml(t('common.noData'))}</td></tr>`;
}

/* =========================
   Settings Page
========================= */
function renderSettingsPage() {
  const data = store.get().data;
  const meta = data?.meta || {};
  setText('settingsFile', meta.file || '-');
  const statusKey = data?.status === 'ready' ? 'settings.statusReady' : data?.status === 'loading' ? 'settings.statusLoading' : data?.status === 'error' ? 'settings.statusError' : 'settings.statusIdle';
  const statusEl = document.getElementById('settingsLoadStatus');
  statusEl.textContent = t(statusKey);
  statusEl.style.color = data?.status === 'ready' ? 'var(--success)' : data?.status === 'error' ? 'var(--danger)' : 'var(--text-muted)';
  setText('settingsWorksheets', meta.worksheets ? String(meta.worksheets.length) : '0');
  setText('settingsClasses', String(meta.classCount ?? (getClasses().length || 0)));
  setText('settingsStudents', String(meta.studentCount ?? getClasses().reduce((a,c)=>a+c.students.length,0)));
  // update session info
  const session = getSession();
  const subject = session ? CONFIG.SUBJECTS[session.subjectKey] : null;
  setText('settingsUser', session?.username || '-');
  setText('settingsSubject', subject ? `${subject.name} (${subject.shortName})` : '-');
  setText('settingsLoginTime', formatDateTime(session?.loginAt, getLang()));
}

async function reloadData() {
  const session = getSession();
  if (!session) return;
  showLoading(t('loading.data'));
  try {
    const payload = await loadSubjectData(session.subjectKey, { force: true });
    store.patch('data', { subjectKey: session.subjectKey, classes: payload.classes, status: 'ready', error: null, meta: payload.meta });
    hydrateClassFilters();
    renderAll();
    handleRoute(getRouteFromHash());
    showToast({ message: t('toast.dataReloaded'), type: 'success' });
  } catch (e) {
    console.error(e);
    showToast({ message: friendlyError(e), type: 'error' });
  } finally {
    hideLoading();
  }
}
/* =========================
   Charts
========================= */
function destroyCharts() {
  Object.values(view.charts).forEach(ch => { try { ch.destroy(); } catch {} });
  view.charts = {};
}

function chartColors() {
  const dark = document.body.classList.contains('dark');
  return {
    text: dark ? '#a8b4c7' : '#5f6b7f',
    grid: dark ? 'rgba(148,163,184,0.12)' : 'rgba(148,163,184,0.16)',
    brand: '#3b82f6',
    brandSoft: 'rgba(59,130,246,0.18)',
    teal: '#14b8a6',
    violet: '#8b5cf6',
    amber: '#f59e0b',
    rose: '#f43f5e',
    green: '#22c55e',
    slate: '#94a3b8',
    palette: ['#3b82f6','#14b8a6','#8b5cf6','#f59e0b','#f43f5e','#22c55e','#06b6d4','#64748b','#ec4899','#84cc16']
  };
}

function baseChartOptions() {
  const c = chartColors();
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 500 },
    plugins: { legend: { labels: { color: c.text, boxWidth: 12, boxHeight: 12, usePointStyle: true, font: { family: 'Inter', size: 12 } } },
      tooltip: { backgroundColor: document.body.classList.contains('dark') ? '#0f172a' : '#1f2937', padding: 10, cornerRadius: 8, titleFont: { family:'Inter', size:12 }, bodyFont: { family:"'Ubuntu Mono', monospace", size:12 } }
    },
    scales: {
      x: { ticks: { color: c.text, font: { family:'Inter', size: 11 } }, grid: { color: c.grid }, border: { display: false } },
      y: { ticks: { color: c.text, font: { family:"'Ubuntu Mono', monospace", size: 12 } }, grid: { color: c.grid }, border: { display: false }, beginAtZero: true }
    }
  };
}

function upsertChart(id, config) {
  const ctx = document.getElementById(id);
  if (!ctx || typeof Chart === 'undefined') return null;
  if (view.charts[id]) {
    try { view.charts[id].destroy(); } catch {}
  }
  view.charts[id] = new Chart(ctx, config);
  return view.charts[id];
}

function renderDashboardCharts(classes, students) {
  renderAvgByClassChart('chartAvgByClass', classes);
  renderDistributionChart('chartDistribution', students);
  renderCompletenessChart('chartCompleteness', students);
  renderStudentsPerClassChart('chartStudentsPerClass', classes);
}

function renderStatisticsCharts(classes, students) {
  renderAvgByClassChart('chartStatsAvg', classes);
  renderDistributionChart('chartStatsDist', students);
  renderCompletenessChart('chartStatsComplete', students);
  renderCategoryByClassChart('chartStatsCategory', classes);
}

function renderChartsForCurrent() {
  const route = store.get().route || getRouteFromHash();
  if (route === 'dashboard') renderDashboard();
  if (route === 'statistics') renderStatisticsPage();
}

function renderAvgByClassChart(canvasId, classes) {
  const c = chartColors();
  const labels = classes.map(x => x.className);
  const data = classes.map(x => {
    const st = computeStats(x.students);
    return st.avg === null ? 0 : Number(st.avg.toFixed(2));
  });
  const opts = baseChartOptions();
  opts.plugins.legend.display = false;
  opts.scales.y.suggestedMax = 100;
  upsertChart(canvasId, {
    type: 'bar',
    data: { labels, datasets: [{ label: t('kpi.avgNr'), data, backgroundColor: c.brandSoft, borderColor: c.brand, borderWidth: 1.5, borderRadius: 8, borderSkipped: false }] },
    options: opts
  });
}

function renderStudentsPerClassChart(canvasId, classes) {
  const c = chartColors();
  const labels = classes.map(x => x.className);
  const data = classes.map(x => x.students.length);
  const opts = baseChartOptions();
  opts.plugins.legend.display = false;
  upsertChart(canvasId, {
    type: 'bar',
    data: { labels, datasets: [{ label: t('common.students'), data, backgroundColor: 'rgba(20,184,166,0.18)', borderColor: c.teal, borderWidth: 1.5, borderRadius: 8, borderSkipped: false }] },
    options: opts
  });
}

function renderDistributionChart(canvasId, students) {
  const c = chartColors();
  const { buckets, empty } = distributionBuckets(students);
  const labels = [...buckets.map(b => b.label), t('status.emptyBadge')];
  const data = [...buckets.map(b => b.count), empty];
  upsertChart(canvasId, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{ data, backgroundColor: ['#ef4444','#f59e0b','#3b82f6','#14b8a6','#22c55e','#cbd5e1'], borderWidth: 0, hoverOffset: 4 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      cutout: '68%',
      plugins: { legend: { position: 'bottom', labels: { color: c.text, boxWidth: 12, boxHeight: 12, usePointStyle: true, padding: 14, font: { family:'Inter', size: 11 }, color: undefined } },
        tooltip: baseChartOptions().plugins.tooltip }
    }
  });
}

function renderCompletenessChart(canvasId, students) {
  const c = chartColors();
  const st = computeStats(students);
  upsertChart(canvasId, {
    type: 'doughnut',
    data: {
      labels: [t('status.filledBadge'), t('status.emptyBadge')],
      datasets: [{ data: [st.filled, st.empty], backgroundColor: ['#22c55e','#e5e7eb'], borderWidth: 0, hoverOffset: 4 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      cutout: '72%',
      plugins: { legend: { position: 'bottom', labels: { color: c.text, boxWidth: 12, boxHeight: 12, usePointStyle: true, padding: 14, font: { family:'Inter', size: 11 }, color: undefined } },
        tooltip: baseChartOptions().plugins.tooltip }
    }
  });
}

function renderCategoryByClassChart(canvasId, classes) {
  const c = chartColors();
  const labels = classes.map(x => x.className);
  const cats = [
    { label: '< 60', test: (n) => n < 60, color: '#ef4444' },
    { label: '60-69', test: (n) => n >= 60 && n < 70, color: '#f59e0b' },
    { label: '70-79', test: (n) => n >= 70 && n < 80, color: '#3b82f6' },
    { label: '80-89', test: (n) => n >= 80 && n < 90, color: '#14b8a6' },
    { label: '90-100', test: (n) => n >= 90, color: '#22c55e' }
  ];
  const datasets = cats.map(cat => ({
    label: cat.label,
    data: classes.map(cls => cls.students.filter(s => s.nr !== null && s.nr !== undefined && s.nr !== '' && cat.test(Number(s.nr))).length),
    backgroundColor: cat.color,
    borderRadius: 6,
    borderSkipped: false
  }));
  const opts = baseChartOptions();
  opts.scales.x.stacked = true;
  opts.scales.y.stacked = true;
  upsertChart(canvasId, { type: 'bar', data: { labels, datasets }, options: opts });
}
/* =========================
   Helpers (app-level)
========================= */
function setText(id, value) { const el = document.getElementById(id); if (el) el.textContent = value; }
function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
function formatNumber(n, decimals = 0) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '-';
  return new Intl.NumberFormat(getLang() === 'en' ? 'en-US' : 'id-ID', { minimumFractionDigits: 0, maximumFractionDigits: decimals }).format(n);
}

function sortRows(rows, sort) {
  const arr = rows.slice();
  const byName = (a,b) => String(a.name||'').localeCompare(String(b.name||''), 'id', { sensitivity:'base' });
  const byId = (a,b) => String(a.id||'').localeCompare(String(b.id||''), undefined, { numeric:true, sensitivity:'base' });
  const nrVal = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);
  switch (sort) {
    case 'name-asc': arr.sort(byName); break;
    case 'name-desc': arr.sort((a,b) => byName(b,a)); break;
    case 'id-asc': arr.sort(byId); break;
    case 'nr-desc': arr.sort((a,b) => { const na=nrVal(a.nr), nb=nrVal(b.nr); if (na===null && nb===null) return 0; if (na===null) return 1; if (nb===null) return -1; return nb-na; }); break;
    case 'nr-asc': arr.sort((a,b) => { const na=nrVal(a.nr), nb=nrVal(b.nr); if (na===null && nb===null) return 0; if (na===null) return 1; if (nb===null) return -1; return na-nb; }); break;
    default: /* keep original order */ break;
  }
  return arr;
}

function renderPagination(containerId, infoId, total, pageSize, page, onPage) {
  const container = document.getElementById(containerId);
  const info = document.getElementById(infoId);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);
  info.textContent = `${t('common.showing')} ${start}-${end} ${t('common.of')} ${total}`;

  const btn = (label, p, { disabled=false, active=false, aria='' } = {}) =>
    `<button class="page-btn ${active?'active':''}" data-page="${p}" ${disabled?'disabled':''} ${aria?`aria-label="${escapeHtml(aria)}"`:''}>${label}</button>`;

  let html = '';
  html += btn('<i class="fa-solid fa-chevron-left"></i>', safePage - 1, { disabled: safePage <= 1, aria: 'Previous' });
  const pages = pageList(safePage, totalPages);
  pages.forEach(p => {
    if (p === '...') html += `<span class="page-ellipsis">...</span>`;
    else html += btn(String(p), p, { active: p === safePage });
  });
  html += btn('<i class="fa-solid fa-chevron-right"></i>', safePage + 1, { disabled: safePage >= totalPages, aria: 'Next' });
  container.innerHTML = html;
  container.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => {
    const p = Number(b.getAttribute('data-page'));
    if (!Number.isFinite(p) || p < 1 || p > totalPages || p === safePage) return;
    onPage(p);
  }));
}

function pageList(current, total) {
  if (total <= 7) return Array.from({length: total}, (_,i)=>i+1);
  const pages = [];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  pages.push(1);
  if (left > 2) pages.push('...');
  for (let i = left; i <= right; i++) pages.push(i);
  if (right < total - 1) pages.push('...');
  pages.push(total);
  return pages;
}

/* =========================
   Global Search Modal
========================= */
function openGlobalSearch() {
  const overlay = document.getElementById('searchModalOverlay');
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  const input = document.getElementById('globalSearchInput');
  input.value = '';
  renderGlobalSearchResults('');
  setTimeout(() => input.focus(), 30);
}
function closeGlobalSearch() {
  const overlay = document.getElementById('searchModalOverlay');
  overlay.classList.remove('open');
  overlay.setAttribute('aria-hidden', 'true');
}
function onGlobalSearchInput(e) {
  renderGlobalSearchResults(e.target.value);
}
function renderGlobalSearchResults(query) {
  const container = document.getElementById('globalSearchResults');
  const q = normalizeText(query).toLowerCase();
  if (!q) {
    container.innerHTML = `<p class="search-hint">${escapeHtml(t('search.hint'))}</p>`;
    return;
  }
  const classes = getClasses();
  const all = [];
  for (const cls of classes) {
    for (const s of cls.students) {
      const name = String(s.name || '');
      const id = String(s.id || '');
      if (name.toLowerCase().includes(q) || id.toLowerCase().includes(q) || String(s.number??'').includes(q)) {
        all.push({ ...s, className: cls.className, grade: cls.grade });
      }
    }
  }
  const rows = all.slice(0, 30);
  if (rows.length === 0) {
    container.innerHTML = `<p class="search-hint">${escapeHtml(t('search.noResult'))}</p>`;
    return;
  }
  container.innerHTML = rows.map(s => {
    const nrText = formatNr(s.nr);
    const key = `${s.subject}__${s.className}__${s.id}__${s.number}`;
    return `
      <button class="search-result-item" data-search-result="${escapeHtml(key)}">
        <div class="search-result-icon"><i class="fa-solid fa-user-graduate" aria-hidden="true"></i></div>
        <div class="search-result-main">
          <div class="search-result-name">${highlightMatch(s.name || '-', query)}</div>
          <div class="search-result-meta">${escapeHtml(s.className)} Â· ${escapeHtml(s.id || '-')}</div>
        </div>
        <div class="search-result-nr">${escapeHtml(nrText)}</div>
      </button>`;
  }).join('');
  container.querySelectorAll('[data-search-result]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-search-result');
      const row = rows.find(r => `${r.subject}__${r.className}__${r.id}__${r.number}` === key);
      if (!row) return;
      closeGlobalSearch();
      openClassInGrades(row.className);
      // open detail after navigation render
      setTimeout(() => openStudentDetail(row), 120);
    });
  });
}

/* =========================
   Loading overlay
========================= */
function showLoading(text) {
  const el = document.getElementById('loadingOverlay');
  document.getElementById('loadingText').textContent = text || t('common.loading');
  el.classList.remove('hidden');
  el.setAttribute('aria-hidden', 'false');
}
function hideLoading() {
  const el = document.getElementById('loadingOverlay');
  el.classList.add('hidden');
  el.setAttribute('aria-hidden', 'true');
}
