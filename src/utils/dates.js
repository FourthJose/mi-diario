const SHORT_MONTHS = [
  'ene', 'feb', 'mar', 'abr', 'may', 'jun',
  'jul', 'ago', 'sep', 'oct', 'nov', 'dic'
];

const CAP_SHORT_MONTHS = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
];

const LONG_MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export function normalizeYearMonth(dateStr) {
  if (!dateStr) return getCurrentYearMonth();
  const parts = String(dateStr).trim().split('-');
  if (parts.length !== 2) return String(dateStr).trim();
  const year = parts[0];
  const monthNum = Number(parts[1]);
  if (Number.isNaN(monthNum) || monthNum < 1 || monthNum > 12) {
    return String(dateStr).trim();
  }
  return `${year}-${String(monthNum).padStart(2, '0')}`;
}

export function compareYearMonth(a, b) {
  return normalizeYearMonth(a).localeCompare(normalizeYearMonth(b));
}

export function formatMonthShort(ym) {
  const norm = normalizeYearMonth(ym);
  const [year, monthStr] = norm.split('-');
  const idx = Number(monthStr) - 1;
  if (idx >= 0 && idx < 12) {
    return `${CAP_SHORT_MONTHS[idx]} ${year}`;
  }
  return norm;
}

export function formatMonthLong(ym) {
  const norm = normalizeYearMonth(ym);
  const [year, monthStr] = norm.split('-');
  const idx = Number(monthStr) - 1;
  if (idx >= 0 && idx < 12) {
    return `${LONG_MONTHS[idx]} ${year}`;
  }
  return norm;
}

export function formatEditedDate(date = new Date()) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = SHORT_MONTHS[date.getMonth()] || 'ene';
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export function getCurrentYearMonth() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getYearsSinceJan2016(now = new Date()) {
  const monthsElapsed = (now.getFullYear() - 2016) * 12 + now.getMonth();
  return Math.max(0, Math.floor(monthsElapsed / 12));
}
