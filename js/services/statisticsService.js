export function computeStats(students) {
  const total = students.length;
  let filled = 0, empty = 0, zero = 0;
  let sum = 0, max = null, min = null;
  const values = [];
  for (const s of students) {
    const nr = s.nr;
    if (nr === null || nr === undefined || nr === '') { empty++; continue; }
    const n = Number(nr);
    if (!Number.isFinite(n)) { empty++; continue; }
    filled++;
    sum += n;
    values.push(n);
    if (n === 0) zero++;
    if (max === null || n > max) max = n;
    if (min === null || n < min) min = n;
  }
  const avg = filled > 0 ? sum / filled : null;
  return { total, filled, empty, zero, avg, max, min, values };
}

export function distributionBuckets(students) {
  // Buckets: 0-59, 60-69, 70-79, 80-89, 90-100, Empty
  const buckets = [
    { label: '< 60', min: -Infinity, max: 59.9999, count: 0 },
    { label: '60-69', min: 60, max: 69.9999, count: 0 },
    { label: '70-79', min: 70, max: 79.9999, count: 0 },
    { label: '80-89', min: 80, max: 89.9999, count: 0 },
    { label: '90-100', min: 90, max: 100.0001, count: 0 },
  ];
  let empty = 0;
  for (const s of students) {
    const nr = s.nr;
    if (nr === null || nr === undefined || nr === '') { empty++; continue; }
    const n = Number(nr);
    if (!Number.isFinite(n)) { empty++; continue; }
    const b = buckets.find(b => n >= b.min && n <= b.max);
    if (b) b.count++; else { /* out of range, put to nearest */ if (n < 60) buckets[0].count++; else buckets[4].count++; }
  }
  return { buckets, empty };
}

export function perClassStats(classes) {
  return classes.map(cls => {
    const st = computeStats(cls.students);
    return { className: cls.className, grade: cls.grade, ...st };
  });
}

export function completeness(students) {
  const st = computeStats(students);
  const pct = st.total ? (st.filled / st.total) * 100 : 0;
  return { filled: st.filled, empty: st.empty, total: st.total, pct };
}
