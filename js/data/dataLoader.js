import { CONFIG } from '../core/config.js';
import { cache } from '../core/cache.js';
import { parseWorkbook } from './excelParser.js';
import { normalizeText } from '../utils/helpers.js';

const XLSX_CDNS = [
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://unpkg.com/xlsx@0.18.5/dist/xlsx.full.min.js'
];
let xlsxLoadPromise;

async function ensureXlsx() {
  if (globalThis.XLSX) return globalThis.XLSX;
  if (!xlsxLoadPromise) {
    xlsxLoadPromise = (async () => {
      for (const src of XLSX_CDNS) {
        try {
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = () => reject(new Error('XLSX_CDN_UNAVAILABLE'));
            document.head.appendChild(script);
          });
          if (globalThis.XLSX) return globalThis.XLSX;
        } catch { /* Try the next CDN. */ }
      }
      throw new Error('XLSX_LIBRARY_UNAVAILABLE');
    })();
  }
  return xlsxLoadPromise;
}

export async function loadSubjectData(subjectKey, { force = false } = {}) {
  const subject = CONFIG.SUBJECTS[subjectKey];
  if (!subject) throw new Error('INVALID_SUBJECT');
  const cacheKey = `data_${subjectKey}`;
  if (!force && cache.has(cacheKey)) return cache.get(cacheKey);

  const xlsx = await ensureXlsx();
  const fileUrl = new URL(subject.file, document.baseURI);
  const res = await fetch(fileUrl);
  if (!res.ok) throw new Error(`FILE_NOT_FOUND:${subject.file}`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength < 4) throw new Error(`INVALID_EXCEL_FILE:${subject.file}`);
  const workbook = xlsx.read(buf, { type: 'array', cellDates: false, cellNF: false, cellStyles: false });
  if (!workbook || !workbook.SheetNames || workbook.SheetNames.length === 0) throw new Error('WORKBOOK_EMPTY');

  // subject validation from workbook content (scan for subject hints)
  validateWorkbookSubject(workbook, subjectKey);

  const parsed = parseWorkbook(workbook, subjectKey);
  // basic integrity checks
  if (!parsed.classes.length) throw new Error('NO_CLASS_BLOCKS');
  // ensure NR header existed (our parser sets nr null, not undefined; undefined would mean mapping missing)
  for (const cls of parsed.classes) {
    if (cls.students.some(s => s.nr === undefined)) throw new Error(`NR_COLUMN_MISSING:${cls.className}`);
  }

  const meta = {
    file: subject.file,
    worksheets: parsed.worksheets,
    classCount: parsed.classes.length,
    studentCount: parsed.classes.reduce((a,c) => a + c.students.length, 0),
    loadedAt: new Date().toISOString(),
    warnings: parsed.warnings || []
  };

  const payload = { subjectKey, classes: parsed.classes, meta };
  cache.set(cacheKey, payload);
  return payload;
}

function validateWorkbookSubject(workbook, subjectKey) {
  const hints = new Set();
  for (const name of workbook.SheetNames.slice(0, 3)) {
    const ws = workbook.Sheets[name];
    if (!ws || !ws['!ref']) continue;
    const range = globalThis.XLSX.utils.decode_range(ws['!ref']);
    const maxR = Math.min(range.e.r, 25);
    const maxC = Math.min(range.e.c, 25);
    for (let r = range.s.r; r <= maxR; r++) {
      for (let c = range.s.c; c <= maxC; c++) {
        const cell = ws[globalThis.XLSX.utils.encode_cell({r,c})];
        if (!cell || cell.v == null) continue;
        const s = String(cell.v).toLowerCase();
        if (s.includes('informatika')) hints.add('INF');
        if (s.includes('koding') || s.includes('kecerdasan') || /\bkka\b/.test(s) || /(^|[^a-z0-9])k\.?\s*a\.?([^a-z0-9]|$)/.test(s)) hints.add('KKA');
      }
    }
  }
  // if workbook clearly indicates the other subject, reject
  if (hints.has('INF') && !hints.has('KKA') && subjectKey === 'KKA') throw new Error('SUBJECT_MISMATCH');
  if (hints.has('KKA') && !hints.has('INF') && subjectKey === 'INF') throw new Error('SUBJECT_MISMATCH');
}

export function getAllStudents(classes) {
  const out = [];
  for (const cls of classes) {
    for (const s of cls.students) out.push({ ...s, className: cls.className, grade: cls.grade, subject: cls.subject });
  }
  return out;
}

export function getClassData(classes, className) {
  return classes.find(c => c.className === className) || null;
}

export function getClassesByGrade(classes, grade) {
  return classes.filter(c => c.grade === grade);
}
