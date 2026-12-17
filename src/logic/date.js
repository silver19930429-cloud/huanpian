export function fmtDate(yyyyMmDd) {
  if (!yyyyMmDd) return '';
  const [, m, d] = yyyyMmDd.split('-').map(Number);
  return `${m}/${d}`;
}
