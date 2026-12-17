export function fmtDate(yyyyMmDd) {
  if (!yyyyMmDd) return '';
  const [, m, d] = yyyyMmDd.split('-').map(Number);
  return `${m}/${d}`;
}

/** 'YYYY-MM-DD' 加幾天（用 UTC 算，避免時區跳日） */
export function addDays(yyyyMmDd, n) {
  const [y, m, d] = yyyyMmDd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** 兩個日期差幾天（b - a） */
export function daysBetween(a, b) {
  const p = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((p(b) - p(a)) / 86400000);
}

/** 台灣今天的日期（伺服器在 UTC 也算對） */
export function todayTaipei(now = new Date()) {
  return new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
