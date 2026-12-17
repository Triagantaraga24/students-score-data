import { normalizeText, normalizeKey, toNumberMaybe } from '../utils/helpers.js';
import { normalizeClassName, gradeFromClassName } from '../core/config.js';

export function detectSubjectFromMeta(sheetMetaText) {
  const s = normalizeKey(sheetMetaText);
  if (s.includes('informatika')) return 'INF';
  if (s.includes('koding') || s.includes('kecerdasanartifisial') || s.includes('kka')) return 'KKA';
  return null;
}

export function findHeaderRow(ws, range) {
  // returns { rowIndex(1-based), colMap } or null
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cells = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      const v = cell ? cell.v : undefined;
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        cells.push({ c, v: String(v).trim() });
      }
    }
    const keys = cells.map(x => normalizeKey(x.v));
    const hasNoInduk = keys.some(k => k.includes('noinduk'));
    const hasNama = keys.some(k => k.includes('namasiswa') || k === 'nama');
    const hasNo = keys.some(k => k === 'no' || k === 'nomor');
    if (hasNoInduk && hasNama) {
      const colMap = buildColMap(cells);
      return { row: r + 1, colMap }; // 1-based
    }
  }
  return null;
}

function buildColMap(cells) {
  const map = {};
  for (const { c, v } of cells) {
    const k = normalizeKey(v);
    if (k === 'no' || k === 'nomor') map.no = c;
    else if (k.includes('noinduk')) map.noInduk = c;
    else if (k.includes('namasiswa') || k === 'nama') map.nama = c;
    else if (k === 'lp' || k === 'jk' || k.includes('jeniskelamin')) map.gender = c;
    else if (k === 'agm' || k === 'agama') map.agama = c;
    else if (k === 'nr' || k === 'nilairapor' || k === 'nilairaporrapor') map.nr = c;
    else if (k === 'na' || k === 'nilaiakhir') map.na = c;
    else if ((k.includes('sum') && k.includes('smt')) || k === 'sumsmt' || k === 'nilaismt' || k === 'asassmt') map.sumSmt = c;
    else if (k === 'sumatif1' || k === 's1') map.s1 = c;
    else if (k === 'sumatif2' || k === 's2') map.s2 = c;
    else if (k === 'sumatif3' || k === 's3') map.s3 = c;
    else if (k === 'sumatif4' || k === 's4') map.s4 = c;
    else if (k === 'sts') map.sts = c;
    else if (k === 'asas') map.asas = c;
  }
  return map;
}

export function findClassLabel(ws, headerRow1, range) {
  // Look upwards from header row for a cell containing class name like ": X - 1" or "Kelas ... X-1"
  const headerR = headerRow1 - 1; // 0-based
  const searchStart = Math.max(range.s.r, headerR - 10);
  let className = null;
  let subjectHint = null;
  for (let r = searchStart; r < headerR; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || cell.v == null) continue;
      const val = String(cell.v).trim();
      if (!val) continue;
      const norm = val.replace(/\s+/g, ' ').trim();
      // match ": X - 1" or "X - 1" or ": XII - 5"
      const m = norm.match(/:\s*(XII|XI|X)\s*[-_. ]\s*(\d+)/i) || norm.match(/^(XII|XI|X)\s*[-_. ]\s*(\d+)$/i);
      if (m) {
        className = normalizeClassName(`${m[1]}-${m[2]}`);
      }
      // also handle "Kelas" label in col A with value in next cells
      if (normalizeKey(norm) === 'kelas') {
        // scan same row for value like ": X - 1"
        for (let c2 = c + 1; c2 <= Math.min(range.e.c, c + 6); c2++) {
          const cell2 = ws[XLSX.utils.encode_cell({ r, c: c2 })];
          if (!cell2 || cell2.v == null) continue;
          const v2 = String(cell2.v).trim();
          const m2 = v2.match(/:?\s*(XII|XI|X)\s*[-_. ]\s*(\d+)/i);
          if (m2) { className = normalizeClassName(`${m2[1]}-${m2[2]}`); }
        }
      }
      // subject hint
      const nk = normalizeKey(norm);
      const lower = norm.toLowerCase();
      if (nk.includes('mapel') || nk.includes('matapelajaran') || lower.trim().startsWith(':') || nk === 'informatika' || nk.includes('koding') || nk.includes('kecerdasanartifisial')) {
        if (lower.includes('informatika')) subjectHint = 'INF';
        // match KKA only as explicit subject tokens/phrases, not as stray 'ka' inside other words (e.g. AKADEMIK/YADIKA)
        if (lower.includes('koding') || lower.includes('kecerdasan') || /\bkka\b/.test(lower) || /(^|[^a-z0-9])k\.?\s*a\.?([^a-z0-9]|$)/.test(lower)) subjectHint = 'KKA';
      }
      // sometimes subject is in same row as "Mata Pelajaran" label, value in another column
      if (lower.includes('informatika')) subjectHint = 'INF';
      if (lower.includes('koding') || lower.includes('kecerdasan') || /\bkka\b/.test(lower) || /(^|[^a-z0-9])k\.?\s*a\.?([^a-z0-9]|$)/.test(lower)) subjectHint = 'KKA';
    }
  }
  return { className, subjectHint };
}

function lowerIncludes(s, needle) { return String(s).toLowerCase().includes(needle.toLowerCase()); }

export function extractStudents(ws, headerInfo, range, className, subjectKey) {
  const { row: headerRow1, colMap } = headerInfo;
  const headerR = headerRow1 - 1; // 0-based
  const students = [];
  // data usually starts 2 rows below header (subheader row exists)
  let r = headerR + 1;
  // skip subheader rows until we see a numeric No or a name with a number-like id
  while (r <= range.e.r) {
    const noVal = getCell(ws, r, colMap.no);
    const nameVal = getCell(ws, r, colMap.nama);
    const idVal = getCell(ws, r, colMap.noInduk);
    // stop conditions: next header
    if (isHeaderLikeRow(ws, r, range)) break;
    // stop if we hit a new "Kelas" block label row (start of next block)
    if (isBlockBoundaryRow(ws, r, range, colMap)) {
      // but make sure it's not just empty
      if (students.length > 0) break;
    }
    const noNum = toNumberMaybe(noVal);
    const nameStr = normalizeText(nameVal);
    const idStr = normalizeText(idVal);
    const hasStudent = (noNum !== null && nameStr) || (nameStr && idStr);
    if (hasStudent) {
      const nrRaw = getCell(ws, r, colMap.nr);
      const naRaw = getCell(ws, r, colMap.na);
      const sumSmtRaw = getCell(ws, r, colMap.sumSmt);
      const nr = parseNr(nrRaw);
      const na = parseNr(naRaw);
      const sumSmt = parseNr(sumSmtRaw);
      const s1 = parseNr(getCell(ws, r, colMap.s1));
      const s2 = parseNr(getCell(ws, r, colMap.s2));
      const s3 = parseNr(getCell(ws, r, colMap.s3));
      const s4 = parseNr(getCell(ws, r, colMap.s4));
      const sts = parseNr(getCell(ws, r, colMap.sts));
      const asas = parseNr(getCell(ws, r, colMap.asas));
      students.push({
        number: noNum !== null ? noNum : students.length + 1,
        id: idStr,
        name: nameStr,
        gender: normalizeText(getCell(ws, r, colMap.gender)),
        religion: normalizeText(getCell(ws, r, colMap.agama)),
        nr: nr, // raw value; rounding applied at display/copy
        na: na,
        sumSmt: sumSmt,
        s1, s2, s3, s4, sts, asas,
        nrRaw: nrRaw === undefined ? null : nrRaw,
        className,
        grade: gradeFromClassName(className),
        subject: subjectKey
      });
    } else {
      // if we've already collected students and we encounter many empty rows, peek ahead
      if (students.length > 0) {
        // look ahead a bit: if next non-empty is a header or class marker, break
        let nextMeaningful = null;
        for (let rr = r + 1; rr <= Math.min(range.e.r, r + 8); rr++) {
          if (rowHasContent(ws, rr, range)) { nextMeaningful = rr; break; }
        }
        if (nextMeaningful === null) break;
        if (isHeaderLikeRow(ws, nextMeaningful, range) || isClassMarkerRow(ws, nextMeaningful, range)) break;
        // otherwise continue scanning (could be spacer row)
      }
    }
    r++;
  }
  return { students, endRow: r };
}

function getCell(ws, r0, c) {
  if (c === undefined || c === null) return undefined;
  const cell = ws[XLSX.utils.encode_cell({ r: r0, c })];
  return cell ? cell.v : undefined;
}

function rowHasContent(ws, r0, range) {
  for (let c = range.s.c; c <= Math.min(range.e.c, range.s.c + 20); c++) {
    const v = getCell(ws, r0, c);
    if (v !== undefined && v !== null && String(v).trim() !== '') return true;
  }
  return false;
}

function isHeaderLikeRow(ws, r0, range) {
  let hasNoInduk = false, hasNama = false;
  for (let c = range.s.c; c <= range.e.c; c++) {
    const v = getCell(ws, r0, c);
    if (v == null) continue;
    const k = normalizeKey(v);
    if (k.includes('noinduk')) hasNoInduk = true;
    if (k.includes('namasiswa')) hasNama = true;
  }
  return hasNoInduk && hasNama;
}

function isClassMarkerRow(ws, r0, range) {
  for (let c = range.s.c; c <= Math.min(range.e.c, 10); c++) {
    const v = getCell(ws, r0, c);
    if (v == null) continue;
    const k = normalizeKey(v);
    if (k === 'kelas') return true;
  }
  return false;
}

function isBlockBoundaryRow(ws, r0, range, colMap) {
  // boundary if row contains 'Kelas' label in first columns or 'DAFTAR  PENGOLAHAN'
  for (let c = range.s.c; c <= Math.min(range.e.c, 10); c++) {
    const v = getCell(ws, r0, c);
    if (v == null) continue;
    const s = String(v).trim().toLowerCase();
    if (s === 'kelas') return true;
    if (s.includes('daftar') && s.includes('pengolahan')) return true;
  }
  return false;
}

function parseNr(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const n = toNumberMaybe(raw);
  return n; // null if not numeric
}
