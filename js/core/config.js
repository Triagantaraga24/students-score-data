export const CONFIG = {
  APP_NAME: 'SMA YADIKA 5 Academic Dashboard',
  ACADEMIC_YEAR: '2026/2027',
  STORAGE_KEYS: {
    SESSION: 'yadika_session',
    THEME: 'yadika_theme',
    LANG: 'yadika_lang'
  },
  SUBJECTS: {
    KKA: {
      key: 'KKA',
      name: 'Koding dan Kecerdasan Artifisial',
      nameEn: 'Coding and Artificial Intelligence',
      shortName: 'KKA',
      icon: 'fa-brain',
      file: 'data/kka.xlsx',
      match: ['koding', 'ka', 'kecerdasan']
    },
    INF: {
      key: 'INF',
      name: 'Informatika',
      nameEn: 'Informatics',
      shortName: 'INF',
      icon: 'fa-laptop-code',
      file: 'data/informatika.xlsx',
      match: ['informatika']
    }
  },
  GRADES: ['X', 'XI', 'XII'],
  CLASS_NUMBERS: [1, 2, 3, 4, 5],
  PAGE_SIZES: [10, 25, 50, 100],
  DEFAULT_PAGE_SIZE: 25
};

export function getClassesForGrade(grade) {
  return CONFIG.CLASS_NUMBERS.map(n => `${grade}-${n}`);
}
export function getAllClasses() {
  return CONFIG.GRADES.flatMap(g => getClassesForGrade(g));
}
export function gradeFromClassName(className) {
  if (!className) return null;
  const m = String(className).trim().match(/^(XII|XI|X)\s*-/i);
  return m ? m[1].toUpperCase() : null;
}
export function normalizeClassName(raw) {
  if (raw == null) return '';
  let s = String(raw).trim().replace(/\s+/g, ' ');
  // handle ": X - 1" or "X - 1" or "KELAS: X - 1"
  s = s.replace(/^kelas\s*:?\s*/i, '');
  s = s.replace(/^:\s*/, '');
  s = s.replace(/\s+/g, '');
  const m = s.match(/^(XII|XI|X)[-_. ]?(\d+)$/i);
  if (m) return `${m[1].toUpperCase()}-${m[2]}`;
  return String(raw).trim();
}
