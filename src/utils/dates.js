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

export function getMonthMidpointDate(ym) {
  const norm = normalizeYearMonth(ym);
  const match = /^(\d{4})-(\d{2})$/.exec(norm);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  const start = new Date(year, month - 1, 1, 0, 0, 0, 0).getTime();
  const end = new Date(year, month, 1, 0, 0, 0, 0).getTime();
  return new Date((start + end) / 2);
}

export function hasCrossedMonthMidpoint(ym, now = new Date()) {
  const mid = getMonthMidpointDate(ym);
  if (!mid) return false;
  return now.getTime() >= mid.getTime();
}

export function isOccurrenceFuture(occurrence, now = new Date()) {
  return Boolean(occurrence?.isFuture) && !hasCrossedMonthMidpoint(occurrence?.date, now);
}

export function isOccurrenceUpcomingSoon(occurrence, now = new Date()) {
  if (!isOccurrenceFuture(occurrence, now)) return false;
  const mid = getMonthMidpointDate(occurrence?.date);
  if (!mid) return false;
  const threshold = new Date(mid.getTime());
  threshold.setMonth(threshold.getMonth() - 2);
  return now.getTime() >= threshold.getTime();
}

export function parseSpanishShortDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    return new Date(year, month, day, 0, 0, 0, 0).getTime();
  }
  const parts = trimmed.toLowerCase().split(/\s+/);
  if (parts.length !== 3) return null;
  const day = Number(parts[0]);
  const monthIdx = SHORT_MONTHS.indexOf(parts[1]);
  const year = Number(parts[2]);
  if (Number.isNaN(day) || monthIdx < 0 || Number.isNaN(year)) return null;
  return new Date(year, monthIdx, day, 0, 0, 0, 0).getTime();
}

export function getCreatedTimestamp(item) {
  return parseSpanishShortDate(item?.created_date || item?.edited_date);
}

export function getModifiedTimestamp(item) {
  if (item?.hasBeenEdited && item?.edited_date) {
    return parseSpanishShortDate(item.edited_date);
  }
  return parseSpanishShortDate(item?.created_date || item?.edited_date);
}

export function formatFullDateShort(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return '';
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = String(Number(match[3])).padStart(2, '0');
  const month = SHORT_MONTHS[monthIdx];
  if (!month) return '';
  return `${day} ${month} ${year}`;
}

export function formatFullDateLong(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return '';
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = LONG_MONTHS[monthIdx]?.toLowerCase();
  if (!month) return '';
  return `${day} de ${month} de ${year}`;
}

export function getTodayIsoDate(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getGoalStatus(goal) {
  if (goal?.status === 'completed' || goal?.status === 'failed' || goal?.status === 'pending') {
    return goal.status;
  }
  return goal?.completed ? 'completed' : 'pending';
}

export function isGoalOverdue(goal, now = new Date()) {
  if (!goal || getGoalStatus(goal) !== 'pending') return false;
  if (!goal.dueDate || typeof goal.dueDate !== 'string') return false;
  const trimmed = goal.dueDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  return getTodayIsoDate(now) > trimmed;
}

export function compareNullableValues(a, b, direction = 'desc', comparator = (x, y) => x - y) {
  const aMissing = a === null || a === undefined || a === '';
  const bMissing = b === null || b === undefined || b === '';
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  const cmp = comparator(a, b);
  return direction === 'asc' ? cmp : -cmp;
}

export function matchesFutureOccurrenceFilter(occurrence, filter = 'upcoming', now = new Date()) {
  if (!isOccurrenceFuture(occurrence, now)) return true;
  if (filter === 'none') return false;
  if (filter === 'upcoming') return isOccurrenceUpcomingSoon(occurrence, now);
  if (filter === 'all') return true;

  if (filter === '12m') {
    const mid = getMonthMidpointDate(occurrence?.date);
    if (!mid) return false;
    const limit = new Date(now.getTime());
    limit.setMonth(limit.getMonth() + 12);
    return mid.getTime() <= limit.getTime();
  }

  const year = Number(normalizeYearMonth(occurrence?.date).slice(0, 4));
  if (Number.isNaN(year)) return false;

  if (filter === 'this_year') {
    return year === now.getFullYear();
  }
  if (filter === 'next_year') {
    return year === now.getFullYear() + 1;
  }
  if (filter === 'this_decade') {
    const decadeEnd = Math.floor(now.getFullYear() / 10) * 10 + 9;
    return year <= decadeEnd;
  }

  return true;
}
