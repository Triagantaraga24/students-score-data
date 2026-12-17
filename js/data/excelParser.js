import { normalizeKey, normalizeText } from '../utils/helpers.js';
import { findHeaderRow, findClassLabel, extractStudents } from './classExtractor.js';
import { gradeFromClassName } from '../core/config.js';

export function parseWorkbook(workbook, subjectKey) {
  const result = { classes: [], worksheets: [], warnings: [] };
  const sheetNames = workbook.SheetNames || [];
  result.worksheets = sheetNames.slice();

  for (const sheetName of sheetNames) {
    const ws = workbook.Sheets[sheetName];
    if (!ws) continue;
    const ref = ws['!ref'];
    if (!ref) { result.warnings.push(`Worksheet kosong: ${sheetName}`); continue; }
    const range = XLSX.utils.decode_range(ref);
    const sheetClasses = extractClassesFromSheet(ws, range, sheetName, subjectKey);
    if (sheetClasses.length === 0) {
      // maybe the sheet is not a class sheet (like a legend) — warn only
      result.warnings.push(`Tidak ada blok kelas terdeteksi di worksheet: ${sheetName}`);
    }
    result.classes.push(...sheetClasses);
  }

  // dedupe by subject+className (keep first) but also warn
  const seen = new Map();
  const deduped = [];
  for (const cls of result.classes) {
    const key = `${cls.subject}__${cls.className}`;
    if (seen.has(key)) { result.warnings.push(`Duplikat blok kelas: ${key}`); continue; }
    seen.set(key, true);
    deduped.push(cls);
  }
  result.classes = deduped;

  // sort classes X-1..XII-5
  result.classes.sort((a,b) => classSortKey(a.className).localeCompare(classSortKey(b.className), undefined, {numeric:true}));
  // ensure student numbers/order preserved as read; add consistent index
  result.classes.forEach(cls => {
    cls.students.forEach((s, idx) => { s._index = idx; s.grade = s.grade || gradeFromClassName(cls.className); s.className = cls.className; s.subject = cls.subject; });
  });

  return result;
}

function extractClassesFromSheet(ws, range, sheetName, subjectKey) {
  const classes = [];
  // find all header rows
  const headerRows = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    if (isHeaderLikeRow(ws, r, range)) {
      const header = buildHeaderInfo(ws, r, range);
      if (header && header.colMap.noInduk !== undefined && header.colMap.nama !== undefined && header.colMap.nr !== undefined) {
        headerRows.push(header);
      } else if (header && header.colMap.noInduk !== undefined && header.colMap.nama !== undefined) {
        // NR missing is bad but record it; still try
        headerRows.push(header);
      }
    }
  }

  for (let i = 0; i < headerRows.length; i++) {
    const header = headerRows[i];
    const nextHeaderRow = i + 1 < headerRows.length ? headerRows[i + 1].row - 1 : range.e.r + 1;
    const { className, subjectHint } = findClassLabel(ws, header.row, range);
    const resolvedClass = className || inferClassFromSheet(sheetName, i, headerRows.length);
    if (!resolvedClass) continue;
    // subject validation hint
    if (subjectHint && subjectHint !== subjectKey) {
      // mismatch inside file
      throw new Error(`SUBJECT_MISMATCH: terdeteksi ${subjectHint} pada blok ${resolvedClass}`);
    }
    const localRange = { s: { r: header.row - 1, c: range.s.c }, e: { r: Math.min(range.e.r, nextHeaderRow - 1), c: range.e.c } };
    const { students } = extractStudents(ws, header, localRange, resolvedClass, subjectKey);
    // filter out ghost rows: must have name and (id or number)
    const clean = students.filter(s => normalizeText(s.name).length > 0);
    // avoid pushing empty duplicate blocks
    if (clean.length === 0) continue;
    const grade = gradeFromClassName(resolvedClass);
    classes.push({
      subject: subjectKey,
      academicYear: '2026/2027',
      grade,
      className: resolvedClass,
      sheetName,
      students: clean
    });
  }

  return classes;
}

function isHeaderLikeRow(ws, r0, range) {
  let hasNoInduk = false, hasNama = false;
  for (let c = range.s.c; c <= range.e.c; c++) {
    const cell = ws[XLSX.utils.encode_cell({ r: r0, c })];
    if (!cell || cell.v == null) continue;
    const k = normalizeKey(cell.v);
    if (k.includes('noinduk')) hasNoInduk = true;
    if (k.includes('namasiswa')) hasNama = true;
  }
  return hasNoInduk && hasNama;
}

function buildHeaderInfo(ws, r0, range) {
  const cells = [];
  for (let c = range.s.c; c <= range.e.c; c++) {
    const cell = ws[XLSX.utils.encode_cell({ r: r0, c })];
    if (!cell || cell.v == null) continue;
    const v = String(cell.v).trim();
    if (v) cells.push({ c, v });
  }
  const colMap = {};
  for (const { c, v } of cells) {
    const k = normalizeKey(v);
    if (k === 'no' || k === 'nomor') colMap.no = c;
    else if (k.includes('noinduk')) colMap.noInduk = c;
    else if (k.includes('namasiswa') || k === 'nama') colMap.nama = c;
    else if (k === 'lp' || k === 'jk' || k.includes('jeniskelamin')) colMap.gender = c;
    else if (k === 'agm' || k === 'agama') colMap.agama = c;
    else if (k === 'nr' || (k.startsWith('nr') && k.length <= 4) || k.includes('nilairapor')) colMap.nr = c;
    else if (k === 'na' || k === 'nilaiakhir') colMap.na = c;
    else if ((k.includes('sum') && k.includes('smt')) || k === 'sumsmt' || k === 'nilaismt' || k === 'asassmt') colMap.sumSmt = c;
  }
  // scan subheader rows (next 2 rows) for Sumatif 1-4, STS, ASAS
  for (let rr = r0 + 1; rr <= Math.min(range.e.r, r0 + 2); rr++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r: rr, c })];
      if (!cell || cell.v == null) continue;
      const k = normalizeKey(String(cell.v).trim());
      if (!k) continue;
      if (k === 'sumatif1' || k === 's1') colMap.s1 = c;
      else if (k === 'sumatif2' || k === 's2') colMap.s2 = c;
      else if (k === 'sumatif3' || k === 's3') colMap.s3 = c;
      else if (k === 'sumatif4' || k === 's4') colMap.s4 = c;
      else if (k === 'sts') colMap.sts = c;
      else if (k === 'asas') colMap.asas = c;
    }
  }
  return { row: r0 + 1, colMap };
}

function inferClassFromSheet(sheetName, index, total) {
  // fallback: sheet KELAS X => X-(index+1)
  const s = normalizeText(sheetName).toUpperCase();
  const m = s.match(/\b(XII|XI|X)\b/);
  if (m) return `${m[1]}-${index + 1}`;
  return null;
}

function classSortKey(name) {
  const m = String(name || '').match(/^(XII|XI|X)-(\d+)$/i);
  if (!m) return name || '';
  const gradeOrder = { X: '1', XI: '2', XII: '3' };
  return `${gradeOrder[m[1].toUpperCase()] || '9'}-${String(m[2]).padStart(2,'0')}`;
}
