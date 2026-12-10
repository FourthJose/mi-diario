export const WEEKDAY_LABELS_LONG = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo'
];

export const WEEKDAY_LABELS_SHORT = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export const MONTH_NAMES_ES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre'
];

export const MONTH_NAMES_CAP_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre'
];

export const ORDINAL_OPTIONS = [
  { value: 1, label: '1º' },
  { value: 2, label: '2º' },
  { value: 3, label: '3º' },
  { value: 4, label: '4º' },
  { value: -1, label: 'Último' }
];

const WEEK_ORDINAL_TEXT = {
  1: 'primera',
  2: 'segunda',
  3: 'tercera',
  4: 'cuarta',
  5: 'quinta',
  6: 'sexta',
  '-1': 'última'
};

export const MAX_SCHEDULE_VARIANTS = 5;
export const DEFAULT_OPERATING_START_MIN = 360; // 6:00 AM
export const DEFAULT_OPERATING_END_MIN = 1080; // 6:00 PM
export const DEFAULT_OPERATING_DAYS = [0, 1, 2, 3, 4]; // Lunes a Viernes

const MONTH_NAMES_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic'
];

export const AGENDA_COLOR_PRESETS = [
  '#0084B4',
  '#0EA5E9',
  '#10B981',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F59E0B',
  '#EF4444',
  '#64748B'
];

export function toIsoDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseIsoDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function getTodayIso(now = new Date()) {
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

/** Devuelve el día de la semana con Lunes=0 .. Domingo=6. */
export function getMondayDayOfWeek(year, month, day) {
  const jsDay = new Date(year, month - 1, day).getDay();
  return (jsDay + 6) % 7;
}

export function normalizeWeekStart(weekStartDay = 0) {
  const n = Number(weekStartDay);
  if (!Number.isInteger(n)) return 0;
  return ((n % 7) + 7) % 7;
}

/**
 * Devuelve los 7 días ordenados comenzando en `weekStartDay` (0=Lunes..6=Domingo),
 * manteniendo `dayOfWeek` canónico (Lunes=0..Domingo=6).
 */
export function getOrderedWeekdays(weekStartDay = 0) {
  const start = normalizeWeekStart(weekStartDay);
  return Array.from({ length: 7 }, (_, i) => {
    const dow = (start + i) % 7;
    return {
      dayOfWeek: dow,
      longLabel: WEEKDAY_LABELS_LONG[dow],
      shortLabel: WEEKDAY_LABELS_SHORT[dow]
    };
  });
}

export function getDayOffsetFromWeekStart(year, month, day, weekStartDay = 0) {
  const dow = getMondayDayOfWeek(year, month, day);
  const start = normalizeWeekStart(weekStartDay);
  return (dow - start + 7) % 7;
}

export function formatFullDateSpanish(iso) {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso || '';
  return `${parsed.day} de ${MONTH_NAMES_ES[parsed.month - 1]} de ${parsed.year}`;
}

export function formatIsoDdMmYyyy(iso) {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso || '';
  return `${String(parsed.day).padStart(2, '0')}/${String(parsed.month).padStart(2, '0')}/${parsed.year}`;
}

export function formatMonthYearCap(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '').trim());
  if (!m) return ym || '';
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return ym;
  return `${MONTH_NAMES_CAP_ES[monthIdx]} ${year}`;
}

export function formatMonthYearLower(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '').trim());
  if (!m) return ym || '';
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return ym;
  return `${MONTH_NAMES_ES[monthIdx]} ${year}`;
}

export function formatMonthMmYyyy(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '').trim());
  if (!m) return ym || '';
  return `${m[2]}/${m[1]}`;
}

export function formatMinutesTo12h(totalMinutes) {
  const clamped = Math.max(0, Math.min(1440, Math.round(Number(totalMinutes) || 0)));
  if (clamped === 1440) return '12:00 AM';
  const hours24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(mins).padStart(2, '0')} ${suffix}`;
}

export function buildTimeOptions(stepMinutes = 30) {
  const options = [];
  for (let m = 0; m <= 1440; m += stepMinutes) {
    options.push({ value: m, label: formatMinutesTo12h(m) });
  }
  return options;
}

/**
 * Divide un mes en sus semanas reales alineadas al día de inicio configurado (`weekStartDay`, 0=Lunes..6=Domingo).
 */
export function getMonthWeeks(year, month, weekStartDay = 0) {
  const daysInMonth = getDaysInMonth(year, month);
  const weeks = [];
  let curStart = 1;
  let index = 1;

  while (curStart <= daysInMonth) {
    const offset = getDayOffsetFromWeekStart(year, month, curStart, weekStartDay);
    const curEnd = Math.min(daysInMonth, curStart + (6 - offset));
    weeks.push({
      index,
      startDay: curStart,
      endDay: curEnd,
      startDate: toIsoDate(year, month, curStart),
      endDate: toIsoDate(year, month, curEnd),
      label: `${WEEK_ORDINAL_TEXT[index] || `${index}ª`} semana (${curStart}–${curEnd})`
    });
    curStart = curEnd + 1;
    index += 1;
  }

  return weeks;
}

function resolveEndpointDate(mode, exactDate, weekConfig, weekStartDay = 0) {
  if (mode === 'week' && weekConfig?.month) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(weekConfig.month).trim());
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      if (month >= 1 && month <= 12) {
        const weeks = getMonthWeeks(year, month, weekStartDay);
        if (weeks.length > 0) {
          const reqWeek = Number(weekConfig.week);
          const chosen =
            reqWeek === -1
              ? weeks[weeks.length - 1]
              : weeks[Math.min(Math.max(0, (reqWeek || 1) - 1), weeks.length - 1)];
          return { startDate: chosen.startDate, endDate: chosen.endDate };
        }
      }
    }
  }
  const iso = parseIsoDate(exactDate) ? exactDate : '';
  return { startDate: iso, endDate: iso };
}

/** Resuelve el rango efectivo { startDate, endDate } (YYYY-MM-DD) de una pestaña de horario fijo. */
export function resolveScheduleRange(schedule, weekStartDay = 0) {
  if (!schedule) return { startDate: '', endDate: '' };
  const startResolved = resolveEndpointDate(
    schedule.startMode || 'date',
    schedule.startDate,
    schedule.startWeek,
    weekStartDay
  );
  const endResolved = resolveEndpointDate(
    schedule.endMode || 'date',
    schedule.endDate,
    schedule.endWeek,
    weekStartDay
  );
  return {
    startDate: startResolved.startDate,
    endDate: endResolved.endDate
  };
}

/** Genera la etiqueta descriptiva del rango de vigencia de un horario fijo. */
export function formatScheduleRangeLabel(schedule) {
  if (!schedule) return '';
  const describeSide = (mode, exactDate, weekCfg) => {
    if (mode === 'week' && weekCfg?.month) {
      const ordText = WEEK_ORDINAL_TEXT[String(weekCfg.week)] || `${weekCfg.week}ª`;
      return `${ordText} semana de ${formatMonthYearLower(weekCfg.month)}`;
    }
    return formatFullDateSpanish(exactDate);
  };
  const startStr = describeSide(
    schedule.startMode || 'date',
    schedule.startDate,
    schedule.startWeek
  );
  const endStr = describeSide(schedule.endMode || 'date', schedule.endDate, schedule.endWeek);
  if (!startStr && !endStr) return 'Sin rango configurado';
  return `Desde ${startStr || '—'} hasta ${endStr || '—'}`;
}

export function isScheduleActiveOnDate(schedule, isoDate, weekStartDay = 0) {
  if (!schedule || !parseIsoDate(isoDate)) return false;
  const { startDate, endDate } = resolveScheduleRange(schedule, weekStartDay);
  if (!startDate || !endDate || startDate > endDate) return false;
  return isoDate >= startDate && isoDate <= endDate;
}

export function getScheduleOperatingConfig(schedule) {
  const rawStart = Number(schedule?.operatingStartMin);
  const rawEnd = Number(schedule?.operatingEndMin);
  const startMin = Number.isFinite(rawStart)
    ? Math.max(0, Math.min(1380, Math.floor(rawStart / 30) * 30))
    : DEFAULT_OPERATING_START_MIN;
  const endMin = Number.isFinite(rawEnd)
    ? Math.max(startMin + 60, Math.min(1440, Math.ceil(rawEnd / 30) * 30))
    : Math.max(startMin + 60, DEFAULT_OPERATING_END_MIN);

  let days = [];
  if (Array.isArray(schedule?.operatingDays)) {
    const seen = new Set();
    for (const d of schedule.operatingDays) {
      const n = Math.floor(Number(d));
      if (Number.isFinite(n) && n >= 0 && n <= 6 && !seen.has(n)) {
        seen.add(n);
        days.push(n);
      }
    }
    days.sort((a, b) => a - b);
  }
  if (days.length === 0) {
    days = [...DEFAULT_OPERATING_DAYS];
  }
  return { startMin, endMin, days };
}

export function getScheduleFreePeriods(schedule) {
  if (!Array.isArray(schedule?.freePeriods)) return [];
  return schedule.freePeriods
    .filter((fp) => fp && parseIsoDate(fp.startDate) && parseIsoDate(fp.endDate))
    .map((fp, idx) => {
      const startDate = String(fp.startDate).trim();
      const endDate = String(fp.endDate).trim();
      return {
        id: String(fp.id || `fp-${idx + 1}`),
        name: String(fp.name || 'Periodo libre').trim() || 'Periodo libre',
        startDate: startDate <= endDate ? startDate : endDate,
        endDate: startDate <= endDate ? endDate : startDate
      };
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));
}

export function isDateInRawFreePeriod(schedule, isoDate) {
  if (!schedule || !parseIsoDate(isoDate)) return false;
  return getScheduleFreePeriods(schedule).some(
    (fp) => isoDate >= fp.startDate && isoDate <= fp.endDate
  );
}

/**
 * Devuelve el periodo libre activo únicamente si `isoDate` también está dentro
 * del periodo general vigente del horario. Fuera del periodo general retorna null.
 */
export function getActiveFreePeriod(schedule, isoDate = getTodayIso(), weekStartDay = 0) {
  if (!schedule || !isScheduleActiveOnDate(schedule, isoDate, weekStartDay)) {
    return null;
  }
  return (
    getScheduleFreePeriods(schedule).find(
      (fp) => isoDate >= fp.startDate && isoDate <= fp.endDate
    ) || null
  );
}

export function getActiveSchedulesForDate(schedules = [], isoDate = getTodayIso(), weekStartDay = 0) {
  return schedules.filter((sch) => isScheduleActiveOnDate(sch, isoDate, weekStartDay));
}

function countScheduleBlockMetrics(schedule) {
  if (!schedule) return { totalBlocks: 0, nonVariableBlocks: 0 };
  const resolved = resolveScheduleVariant(schedule);
  const subjectsList = hasScheduleVariants(schedule)
    ? resolved.subjects
    : Array.isArray(schedule.subjects)
    ? schedule.subjects
    : null;

  if (Array.isArray(subjectsList)) {
    let totalBlocks = 0;
    let nonVariableBlocks = 0;
    for (const sub of subjectsList) {
      if (!sub || !Array.isArray(sub.slots)) continue;
      for (const slot of sub.slots) {
        if (!slot) continue;
        totalBlocks += 1;
        const alt = slot.alternation;
        const isVariable = Boolean(
          alt &&
            (alt.secondary || alt.secondaryEmpty) &&
            (alt.mode === 'interleaved' ||
              alt.mode === 'specific_weeks' ||
              alt.mode === 'overlap')
        );
        if (!isVariable) {
          nonVariableBlocks += 1;
        }
      }
    }
    return { totalBlocks, nonVariableBlocks };
  }

  const legacyCount = Array.isArray(schedule.blocks)
    ? schedule.blocks.filter(Boolean).length
    : 0;
  return { totalBlocks: legacyCount, nonVariableBlocks: legacyCount };
}

/**
 * Ordena los horarios de periodo de finalización más antiguo (menor `endDate`) a más reciente.
 * Si tienen la misma `endDate`, desempata en orden:
 * 1. Duración (más largo gana)
 * 2. Vigencia total (horas de vigencia × días de vigencia, mayor gana)
 * 3. Cantidad de bloques (más bloques gana)
 * 4. Bloques no variables (más bloques sin horarios variables gana)
 */
export function sortSchedulesByEndDate(schedules = [], weekStartDay = 0) {
  if (!Array.isArray(schedules) || schedules.length <= 1) {
    return Array.isArray(schedules) ? [...schedules] : [];
  }
  return schedules
    .map((sch, idx) => {
      const { startDate, endDate } = resolveScheduleRange(sch, weekStartDay);
      const durationDays =
        startDate && endDate && startDate <= endDate
          ? daysBetweenIso(startDate, endDate) + 1
          : 0;
      const opCfg = getScheduleOperatingConfig(sch);
      const opMinutes = Math.max(0, opCfg.endMin - opCfg.startMin);
      const opDays =
        Array.isArray(opCfg.days) && opCfg.days.length > 0 ? opCfg.days.length : 5;
      const validityScore = opMinutes * opDays;
      const { totalBlocks, nonVariableBlocks } = countScheduleBlockMetrics(sch);

      return {
        sch,
        idx,
        endKey: endDate || '9999-12-31',
        startKey: startDate || '9999-12-31',
        durationDays,
        validityScore,
        totalBlocks,
        nonVariableBlocks
      };
    })
    .sort(
      (a, b) =>
        a.endKey.localeCompare(b.endKey) ||
        b.durationDays - a.durationDays ||
        b.validityScore - a.validityScore ||
        b.totalBlocks - a.totalBlocks ||
        b.nonVariableBlocks - a.nonVariableBlocks ||
        a.startKey.localeCompare(b.startKey) ||
        String(a.sch.name || '').localeCompare(String(b.sch.name || ''), 'es') ||
        a.idx - b.idx
    )
    .map((entry) => entry.sch);
}

export function daysBetweenIso(isoA, isoB) {
  const a = parseIsoDate(isoA);
  const b = parseIsoDate(isoB);
  if (!a || !b) return 0;
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86400000
  );
}

function addMonthsIso(iso, months = 1) {
  const p = parseIsoDate(iso);
  if (!p) return iso || '';
  const totalMonths = p.year * 12 + (p.month - 1) + Number(months || 0);
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const maxDay = getDaysInMonth(targetYear, targetMonth);
  return toIsoDate(targetYear, targetMonth, Math.min(p.day, maxDay));
}

/**
 * Devuelve los horarios futuros cercanos a `isoDate`:
 * - Si `options.anchorFromToday` es verdadero, incluye los que inician a un mes o menos desde `isoDate`.
 * - Si es falso, exige que el horario futuro más cercano empiece dentro de los próximos 4 meses (o `maxMonthsAhead`)
 *   desde `isoDate` e incluye los que inician a un mes o menos desde ese horario más cercano.
 */
export function getUpcomingSchedulesCluster(
  schedules = [],
  isoDate = getTodayIso(),
  weekStartDay = 0,
  options = {}
) {
  if (!Array.isArray(schedules) || !parseIsoDate(isoDate)) return [];

  const upcoming = schedules
    .map((sch) => {
      const { startDate, endDate } = resolveScheduleRange(sch, weekStartDay);
      if (!startDate || !endDate || startDate > endDate || startDate <= isoDate) {
        return null;
      }
      return {
        schedule: sch,
        startDate,
        endDate,
        daysUntilStart: daysBetweenIso(isoDate, startDate)
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));

  if (upcoming.length === 0) return [];
  if (!options?.anchorFromToday) {
    const maxMonthsAhead =
      Number.isFinite(Number(options?.maxMonthsAhead)) && Number(options.maxMonthsAhead) > 0
        ? Number(options.maxMonthsAhead)
        : 4;
    const maxStartIso = addMonthsIso(isoDate, maxMonthsAhead);
    if (upcoming[0].startDate > maxStartIso) {
      return [];
    }
  }
  const anchorIso = options?.anchorFromToday ? isoDate : upcoming[0].startDate;
  const limitIso = addMonthsIso(anchorIso, 1);
  return upcoming.filter((entry) => entry.startDate <= limitIso);
}

/** Evalúa si un evento con cualquiera de los 4 modos de recurrencia ocurre en `isoDate`. */
export function doesEventOccurOnDate(event, isoDate) {
  const parsed = parseIsoDate(isoDate);
  if (!event || !parsed) return false;
  const rec = event.recurrence || {};
  const mode = rec.mode || 'single';
  const dow = getMondayDayOfWeek(parsed.year, parsed.month, parsed.day);
  const ym = isoDate.slice(0, 7);

  if (mode === 'weekly_range') {
    if (Number(rec.dayOfWeek) !== dow) return false;
    if (!rec.startDate || !rec.endDate) return false;
    return isoDate >= rec.startDate && isoDate <= rec.endDate;
  }

  if (mode === 'monthly_day') {
    if (Number(rec.dayOfMonth) !== parsed.day) return false;
    if (rec.permanent !== false) return true;
    if (rec.startMonth && ym < rec.startMonth) return false;
    if (rec.endMonth && ym > rec.endMonth) return false;
    return true;
  }

  if (mode === 'monthly_ordinal') {
    if (Number(rec.dayOfWeek) !== dow) return false;
    const ord = Number(rec.ordinal);
    const daysInMonth = getDaysInMonth(parsed.year, parsed.month);
    const matchesOrd =
      ord === -1
        ? parsed.day + 7 > daysInMonth
        : Math.floor((parsed.day - 1) / 7) + 1 === ord;
    if (!matchesOrd) return false;
    if (rec.permanent !== false) return true;
    if (rec.startMonth && ym < rec.startMonth) return false;
    if (rec.endMonth && ym > rec.endMonth) return false;
    return true;
  }

  return rec.date === isoDate;
}

export function getEventsForDate(events = [], isoDate) {
  return events.filter((ev) => doesEventOccurOnDate(ev, isoDate));
}

export function formatEventTimeLabel(event) {
  if (!event) return '';
  if (event.allDay) return 'Todo el día';
  return `${formatMinutesTo12h(event.startMin)} – ${formatMinutesTo12h(event.endMin)}`;
}

export function formatEventRecurrenceSummary(event) {
  const rec = event?.recurrence || {};
  const mode = rec.mode || 'single';

  if (mode === 'weekly_range') {
    const dayName = WEEKDAY_LABELS_LONG[Number(rec.dayOfWeek)] || 'Día';
    return `Cada ${dayName} · ${formatIsoDdMmYyyy(rec.startDate)} al ${formatIsoDdMmYyyy(rec.endDate)}`;
  }

  if (mode === 'monthly_day') {
    const rangeTxt =
      rec.permanent === false
        ? `${formatMonthMmYyyy(rec.startMonth)} a ${formatMonthMmYyyy(rec.endMonth)}`
        : 'Permanente';
    return `Día ${rec.dayOfMonth} de cada mes (${rangeTxt})`;
  }

  if (mode === 'monthly_ordinal') {
    const ordObj = ORDINAL_OPTIONS.find((o) => o.value === Number(rec.ordinal));
    const ordLabel = ordObj ? ordObj.label.toLowerCase() : `${rec.ordinal}º`;
    const dayName = WEEKDAY_LABELS_LONG[Number(rec.dayOfWeek)] || 'día';
    const rangeTxt =
      rec.permanent === false
        ? `${formatMonthMmYyyy(rec.startMonth)} a ${formatMonthMmYyyy(rec.endMonth)}`
        : 'Permanente';
    return `El ${ordLabel} ${dayName} de cada mes (${rangeTxt})`;
  }

  return `Evento único · ${formatIsoDdMmYyyy(rec.date)}`;
}

/** Construye las semanas alineadas a `weekStartDay` para la vista mensual del calendario. */
export function buildMonthCalendarWeeks(year, month, todayIso = getTodayIso(), weekStartDay = 0) {
  const start = normalizeWeekStart(weekStartDay);
  const daysInMonth = getDaysInMonth(year, month);
  const firstOffset = getDayOffsetFromWeekStart(year, month, 1, start);

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevDaysInMonth = getDaysInMonth(prevYear, prevMonth);

  const cells = [];

  for (let i = firstOffset - 1; i >= 0; i--) {
    const d = prevDaysInMonth - i;
    const iso = toIsoDate(prevYear, prevMonth, d);
    cells.push({
      iso,
      year: prevYear,
      month: prevMonth,
      day: d,
      dayOfWeek: (start + (cells.length % 7)) % 7,
      inCurrentMonth: false,
      isToday: iso === todayIso
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const iso = toIsoDate(year, month, d);
    cells.push({
      iso,
      year,
      month,
      day: d,
      dayOfWeek: (start + (cells.length % 7)) % 7,
      inCurrentMonth: true,
      isToday: iso === todayIso
    });
  }

  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  let nextDay = 1;
  while (cells.length % 7 !== 0) {
    const iso = toIsoDate(nextYear, nextMonth, nextDay);
    cells.push({
      iso,
      year: nextYear,
      month: nextMonth,
      day: nextDay,
      dayOfWeek: (start + (cells.length % 7)) % 7,
      inCurrentMonth: false,
      isToday: iso === todayIso
    });
    nextDay += 1;
  }

  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export function formatRoomTag(room) {
  return String(room || '').trim();
}

export function formatGroupTag(group) {
  const clean = String(group || '').trim();
  if (!clean) return '';
  return /^grupo\b/i.test(clean) ? clean : `Grupo ${clean}`;
}

export function formatBlockSubtitle(blk) {
  return [formatRoomTag(blk?.room), formatGroupTag(blk?.group)].filter(Boolean).join(' · ');
}

export function shiftIsoDate(iso, deltaDays) {
  const p = parseIsoDate(iso);
  if (!p) return '';
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day + (Number(deltaDays) || 0)));
  return toIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function formatShortDayMonth(iso) {
  const p = parseIsoDate(iso);
  if (!p) return '';
  return `${p.day} ${MONTH_NAMES_SHORT_ES[p.month - 1] || ''}`;
}

export function formatShortWeekSpan(startIso, endIso) {
  const s = parseIsoDate(startIso);
  const e = parseIsoDate(endIso);
  if (!s || !e) return '';
  if (s.year === e.year && s.month === e.month) {
    if (s.day === e.day) return `${s.day} ${MONTH_NAMES_SHORT_ES[s.month - 1] || ''}`;
    return `${s.day}–${e.day} ${MONTH_NAMES_SHORT_ES[s.month - 1] || ''}`;
  }
  return `${formatShortDayMonth(startIso)}–${formatShortDayMonth(endIso)}`;
}

/** Indica si un horario tiene múltiples variantes configuradas (2 a 5). */
export function hasScheduleVariants(schedule) {
  return Array.isArray(schedule?.variants) && schedule.variants.length > 1;
}

/** Devuelve la lista de variantes cuando hay más de 1; vacío si no hay variantes. */
export function getScheduleVariants(schedule) {
  return hasScheduleVariants(schedule) ? schedule.variants : [];
}

/** Resuelve la variante activa (o solicitada) de un horario junto con sus asignaturas. */
export function resolveScheduleVariant(schedule, variantId = null) {
  if (!schedule) {
    return {
      hasVariants: false,
      variant: null,
      variantId: '',
      variantName: '',
      subjects: []
    };
  }
  if (hasScheduleVariants(schedule)) {
    const reqId = String(variantId || schedule.activeVariantId || '');
    const matched = schedule.variants.find((v) => v.id === reqId) || schedule.variants[0];
    return {
      hasVariants: true,
      variant: matched,
      variantId: matched.id,
      variantName: String(matched.name || 'Variante').trim() || 'Variante',
      subjects: Array.isArray(matched.subjects) ? matched.subjects : []
    };
  }
  return {
    hasVariants: false,
    variant: null,
    variantId: '',
    variantName: '',
    subjects: Array.isArray(schedule.subjects) ? schedule.subjects : []
  };
}

export function getScheduleSubjects(schedule, variantId = null) {
  return resolveScheduleVariant(schedule, variantId).subjects;
}

export function scheduleHasAlternatingSlots(schedule, variantId = null) {
  const subjects = getScheduleSubjects(schedule, variantId);
  return subjects.some((sub) =>
    (sub?.slots || []).some((sl) =>
      sl?.alternation?.mode === 'interleaved' ||
      sl?.alternation?.mode === 'specific_weeks' ||
      sl?.alternation?.mode === 'overlap'
    )
  );
}

export function scheduleHasWeekDependentSlots(schedule, variantId = null) {
  const subjects = getScheduleSubjects(schedule, variantId);
  return subjects.some((sub) =>
    (sub?.slots || []).some(
      (sl) =>
        sl?.alternation?.mode === 'interleaved' ||
        sl?.alternation?.mode === 'specific_weeks'
    )
  );
}

/** Genera las semanas secuenciales del periodo alineadas a `weekStartDay`. */
export function getSchedulePeriodWeeks(schedule, weekStartDay = 0) {
  const { startDate, endDate } = resolveScheduleRange(schedule, weekStartDay);
  if (!startDate || !endDate || startDate > endDate) return [];

  const startParsed = parseIsoDate(startDate);
  if (!startParsed) return [];

  const startOffset = getDayOffsetFromWeekStart(
    startParsed.year,
    startParsed.month,
    startParsed.day,
    weekStartDay
  );
  let weekAnchor = shiftIsoDate(startDate, -startOffset);
  const weeks = [];
  let weekNumber = 1;

  while (weekAnchor <= endDate && weekNumber <= 104) {
    const weekEndAnchor = shiftIsoDate(weekAnchor, 6);
    const effStart = weekAnchor < startDate ? startDate : weekAnchor;
    const effEnd = weekEndAnchor > endDate ? endDate : weekEndAnchor;
    if (effStart <= effEnd) {
      weeks.push({
        weekNumber,
        anchorStart: weekAnchor,
        anchorEnd: weekEndAnchor,
        startDate: effStart,
        endDate: effEnd,
        shortRangeLabel: formatShortWeekSpan(effStart, effEnd)
      });
    }
    weekAnchor = shiftIsoDate(weekAnchor, 7);
    weekNumber += 1;
  }

  return weeks;
}

/** Devuelve el número de semana (base 1) dentro del periodo para una fecha ISO dada. */
export function getPeriodWeekNumberForDate(schedule, isoDate, weekStartDay = 0) {
  if (!schedule || !parseIsoDate(isoDate)) return 1;
  const { startDate, endDate } = resolveScheduleRange(schedule, weekStartDay);
  if (!startDate || !endDate || startDate > endDate) return 1;
  if (isoDate < startDate) return 1;

  const startParsed = parseIsoDate(startDate);
  if (!startParsed) return 1;
  const startOffset = getDayOffsetFromWeekStart(
    startParsed.year,
    startParsed.month,
    startParsed.day,
    weekStartDay
  );
  const firstWeekAnchor = shiftIsoDate(startDate, -startOffset);
  const clampedIso = isoDate > endDate ? endDate : isoDate;
  const diffDays = daysBetweenIso(firstWeekAnchor, clampedIso);
  return Math.max(1, Math.floor(diffDays / 7) + 1);
}

/** Devuelve la semana actual si `referenceIso` cae dentro del periodo, o 1 en caso contrario. */
export function getDefaultWeekNumberForSchedule(
  schedule,
  referenceIso = getTodayIso(),
  weekStartDay = 0
) {
  if (!schedule || !parseIsoDate(referenceIso)) return 1;
  const { startDate, endDate } = resolveScheduleRange(schedule, weekStartDay);
  if (!startDate || !endDate || startDate > endDate) return 1;
  if (referenceIso >= startDate && referenceIso <= endDate) {
    return getPeriodWeekNumberForDate(schedule, referenceIso, weekStartDay);
  }
  return 1;
}

export function formatAlternationSummary(alt) {
  if (!alt || !alt.mode) return '';
  if (alt.mode === 'interleaved') {
    return 'Alternante · Intercalado (semanas impares / pares)';
  }
  if (alt.mode === 'specific_weeks') {
    const weeks = Array.isArray(alt.overrideWeeks) ? alt.overrideWeeks : [];
    const listText = weeks.length > 0 ? `Sem. ${weeks.join(', ')}` : 'sin semanas elegidas';
    return `Alternante · Semanas concretas (${listText})`;
  }
  if (alt.mode === 'overlap') {
    return 'Alternante · Incierto';
  }
  return '';
}

function buildExpandedBlockItem(sub, slotObj, slotId, blockId, alternationMeta = null) {
  return {
    id: blockId,
    slotId,
    subjectId: String(sub.id),
    dayOfWeek: Math.max(0, Math.min(6, Number(slotObj.dayOfWeek) || 0)),
    startMin: Math.max(0, Math.min(1410, Number(slotObj.startMin) || 480)),
    endMin: Math.max(30, Math.min(1440, Number(slotObj.endMin) || 540)),
    title: String(sub.title || 'Bloque').trim() || 'Bloque',
    shortTitle: typeof sub.shortTitle === 'string' ? sub.shortTitle.trim() : '',
    group: typeof sub.group === 'string' ? sub.group.trim() : '',
    room: typeof slotObj.room === 'string' ? slotObj.room.trim() : '',
    details: typeof sub.details === 'string' ? sub.details.trim() : '',
    color: sub.color || '#0084B4',
    notifyEnabled: Boolean(sub.notifyEnabled),
    subject: sub,
    alternation: alternationMeta
  };
}

/**
 * Expande las asignaturas de la variante resuelta y sus franjas horarias en bloques
 * listos para layout/renderizado, evaluando horarios alternantes por semana del periodo
 * (con soporte para marcar uno de los dos lados vacío), días libres y ventana operativa.
 */
export function expandScheduleBlocks(schedule, options = {}) {
  if (!schedule) return [];
  const {
    variantId = null,
    weekNumber = null,
    isoDate = null,
    weekStartDay = 0,
    respectFreePeriods = false,
    respectOperatingWindow = false,
    includeAllAlternating = false
  } = options || {};

  if (isoDate && respectFreePeriods && isDateInRawFreePeriod(schedule, isoDate)) {
    return [];
  }

  const resolvedVariant = resolveScheduleVariant(schedule, variantId);
  const subjectsList = hasScheduleVariants(schedule)
    ? resolvedVariant.subjects
    : Array.isArray(schedule.subjects)
    ? schedule.subjects
    : null;

  const opCfg = respectOperatingWindow ? getScheduleOperatingConfig(schedule) : null;
  const applyOperatingFilter = (items) => {
    if (!opCfg) return items;
    return items.filter(
      (b) =>
        opCfg.days.includes(Number(b.dayOfWeek)) &&
        b.endMin > opCfg.startMin &&
        b.startMin < opCfg.endMin
    );
  };

  if (Array.isArray(subjectsList)) {
    const effectiveWeek =
      Number.isFinite(Number(weekNumber)) && Number(weekNumber) >= 1
        ? Math.floor(Number(weekNumber))
        : isoDate
        ? getPeriodWeekNumberForDate(schedule, isoDate, weekStartDay)
        : getDefaultWeekNumberForSchedule(schedule, getTodayIso(), weekStartDay);

    const expanded = [];
    for (const sub of subjectsList) {
      if (!sub || !Array.isArray(sub.slots)) continue;
      for (let sIdx = 0; sIdx < sub.slots.length; sIdx++) {
        const slot = sub.slots[sIdx];
        if (!slot) continue;

        const slotId = String(slot.id || `${sub.id}-slot-${sIdx}`);
        const alt = slot.alternation;

        if (
          alt &&
          (alt.secondary || alt.secondaryEmpty) &&
          (alt.mode === 'interleaved' || alt.mode === 'specific_weeks' || alt.mode === 'overlap')
        ) {
          const primaryEmpty = Boolean(alt.primaryEmpty);
          const secondaryEmpty = Boolean(alt.secondaryEmpty) && !primaryEmpty;
          const overrideWeeks = Array.isArray(alt.overrideWeeks)
            ? alt.overrideWeeks.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n >= 1)
            : [];
          const primarySlot = {
            dayOfWeek: Math.max(0, Math.min(6, Number(slot.dayOfWeek) || 0)),
            startMin: Math.max(0, Math.min(1410, Number(slot.startMin) || 480)),
            endMin: Math.max(30, Math.min(1440, Number(slot.endMin) || 540)),
            room: typeof slot.room === 'string' ? slot.room.trim() : ''
          };
          const rawSec = alt.secondary || {};
          const secondarySlot = {
            dayOfWeek: Math.max(0, Math.min(6, Number(rawSec.dayOfWeek ?? slot.dayOfWeek) || 0)),
            startMin: Math.max(0, Math.min(1410, Number(rawSec.startMin ?? slot.startMin) || 480)),
            endMin: Math.max(30, Math.min(1440, Number(rawSec.endMin ?? slot.endMin) || 540)),
            room: typeof rawSec.room === 'string' ? rawSec.room.trim() : ''
          };

          const metaBase = {
            mode: alt.mode,
            weekNumber: effectiveWeek,
            overrideWeeks,
            primarySlot,
            secondarySlot,
            primaryEmpty,
            secondaryEmpty
          };

          if (includeAllAlternating || alt.mode === 'overlap') {
            if (!primaryEmpty) {
              expanded.push(
                buildExpandedBlockItem(sub, primarySlot, slotId, `${slotId}-A`, {
                  ...metaBase,
                  side: 'A'
                })
              );
            }
            if (!secondaryEmpty) {
              expanded.push(
                buildExpandedBlockItem(sub, secondarySlot, slotId, `${slotId}-B`, {
                  ...metaBase,
                  side: 'B'
                })
              );
            }
          } else if (alt.mode === 'interleaved') {
            const usePrimary = effectiveWeek % 2 === 1;
            if (usePrimary) {
              if (!primaryEmpty) {
                expanded.push(
                  buildExpandedBlockItem(sub, primarySlot, slotId, `${slotId}-A`, {
                    ...metaBase,
                    side: 'A'
                  })
                );
              }
            } else if (!secondaryEmpty) {
              expanded.push(
                buildExpandedBlockItem(sub, secondarySlot, slotId, `${slotId}-B`, {
                  ...metaBase,
                  side: 'B'
                })
              );
            }
          } else {
            const useSecondary = overrideWeeks.includes(effectiveWeek);
            if (useSecondary) {
              if (!secondaryEmpty) {
                expanded.push(
                  buildExpandedBlockItem(sub, secondarySlot, slotId, `${slotId}-B`, {
                    ...metaBase,
                    side: 'B'
                  })
                );
              }
            } else if (!primaryEmpty) {
              expanded.push(
                buildExpandedBlockItem(sub, primarySlot, slotId, `${slotId}-A`, {
                  ...metaBase,
                  side: 'A'
                })
              );
            }
          }
        } else {
          expanded.push(buildExpandedBlockItem(sub, slot, slotId, slotId, null));
        }
      }
    }
    return applyOperatingFilter(expanded);
  }

  const legacy = Array.isArray(schedule.blocks) ? schedule.blocks : [];
  const legacyExpanded = legacy
    .filter(Boolean)
    .map((blk, idx) => {
      const id = String(blk.id || `blk-${idx}`);
      return {
        id,
        slotId: String(blk.slotId || id),
        subjectId: String(blk.subjectId || id),
        dayOfWeek: Math.max(0, Math.min(6, Number(blk.dayOfWeek) || 0)),
        startMin: Math.max(0, Math.min(1410, Number(blk.startMin) || 480)),
        endMin: Math.max(30, Math.min(1440, Number(blk.endMin) || 540)),
        title: String(blk.title || 'Bloque').trim() || 'Bloque',
        shortTitle: typeof blk.shortTitle === 'string' ? blk.shortTitle.trim() : '',
        group: typeof blk.group === 'string' ? blk.group.trim() : '',
        room: typeof blk.room === 'string' ? blk.room.trim() : '',
        details: typeof blk.details === 'string' ? blk.details.trim() : '',
        color: blk.color || '#0084B4',
        subject: null,
        alternation: null
      };
    });
  return applyOperatingFilter(legacyExpanded);
}

/**
 * Formatea exactamente el texto de próxima clase cuando el horario está fuera de operación:
 * - Al día siguiente -> "primera clase mañana"
 * - Misma semana -> "primera clase en {n} días"
 * - Próxima semana -> "primera clase el {día} de la próxima semana"
 * - Más allá en el mismo año -> "primera clase el {día} {n} de {mes}"
 * - Año diferente -> "primera clase el {día} {n} de {mes} de {año}"
 */
export function formatNextClassOutOfOperationLabel(todayIso, targetIso, weekStartDay = 0) {
  const todayParsed = parseIsoDate(todayIso);
  const targetParsed = parseIsoDate(targetIso);
  if (!todayParsed || !targetParsed) return '';

  const diffDays = daysBetweenIso(todayIso, targetIso);
  if (diffDays <= 0) return '';
  if (diffDays === 1) return 'primera clase mañana';

  const todayOffset = getDayOffsetFromWeekStart(
    todayParsed.year,
    todayParsed.month,
    todayParsed.day,
    weekStartDay
  );
  const targetOffset = getDayOffsetFromWeekStart(
    targetParsed.year,
    targetParsed.month,
    targetParsed.day,
    weekStartDay
  );
  const todayWeekStart = shiftIsoDate(todayIso, -todayOffset);
  const targetWeekStart = shiftIsoDate(targetIso, -targetOffset);
  const weekDiff = Math.round(daysBetweenIso(todayWeekStart, targetWeekStart) / 7);

  if (weekDiff === 0) {
    return `primera clase en ${diffDays} días`;
  }

  const dow = getMondayDayOfWeek(targetParsed.year, targetParsed.month, targetParsed.day);
  const dayName = (WEEKDAY_LABELS_LONG[dow] || '').toLowerCase();
  const monthName = MONTH_NAMES_ES[targetParsed.month - 1] || '';

  if (weekDiff === 1) {
    return `primera clase el ${dayName} de la próxima semana`;
  }

  if (targetParsed.year === todayParsed.year) {
    return `primera clase el ${dayName} ${targetParsed.day} de ${monthName}`;
  }

  return `primera clase el ${dayName} ${targetParsed.day} de ${monthName} de ${targetParsed.year}`;
}

/**
 * Resolución unificada del estado en vivo de un horario fijo cruzando:
 * (1) vigencia de horas/días operativos,
 * (2) periodos libres nombrados, y
 * (3) bloques efectivos del día (incluidos alternantes).
 */
export function resolveScheduleLiveState(
  schedule,
  { variantId = null, now = new Date(), weekStartDay = 0 } = {}
) {
  const todayIso = getTodayIso(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const operatingConfig = getScheduleOperatingConfig(schedule);

  if (!schedule) {
    return {
      status: 'none',
      inOperation: false,
      outOfOperationReason: 'none',
      operatingConfig,
      activeFreePeriod: null,
      currentClass: null,
      nextClass: null,
      nextClassLabel: '',
      daysUntilStart: 0
    };
  }

  const { startDate, endDate } = resolveScheduleRange(schedule, weekStartDay);
  if (!startDate || !endDate || startDate > endDate || todayIso < startDate || todayIso > endDate) {
    const isUpcoming = Boolean(startDate && todayIso < startDate);
    return {
      status: isUpcoming ? 'upcoming' : 'past',
      inOperation: false,
      outOfOperationReason: isUpcoming ? 'upcoming' : 'past',
      operatingConfig,
      activeFreePeriod: null,
      currentClass: null,
      nextClass: null,
      nextClassLabel: '',
      daysUntilStart: isUpcoming ? Math.max(1, daysBetweenIso(todayIso, startDate)) : 0
    };
  }

  const todayParsed = parseIsoDate(todayIso);
  const todayDow = todayParsed
    ? getMondayDayOfWeek(todayParsed.year, todayParsed.month, todayParsed.day)
    : 0;

  // 1. Vigencia de días y horas de operación
  const isOperatingDay = operatingConfig.days.includes(todayDow);
  const isOperatingTime =
    nowMinutes >= operatingConfig.startMin && nowMinutes < operatingConfig.endMin;

  // 2. Periodos libres nombrados (solo aplica dentro del periodo general)
  const activeFreePeriod = getActiveFreePeriod(schedule, todayIso, weekStartDay);

  const todayBlocks =
    isOperatingDay && !activeFreePeriod
      ? expandScheduleBlocks(schedule, {
          variantId,
          isoDate: todayIso,
          weekStartDay,
          respectFreePeriods: true,
          respectOperatingWindow: true
        })
          .filter((blk) => Number(blk.dayOfWeek) === todayDow)
          .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)
      : [];

  const inOperation = isOperatingDay && isOperatingTime && !activeFreePeriod;

  let currentClass = null;
  let nextClassToday = null;

  if (todayBlocks.length > 0 && nowMinutes < operatingConfig.endMin) {
    if (inOperation) {
      currentClass =
        todayBlocks.find((blk) => blk.startMin <= nowMinutes && nowMinutes < blk.endMin) || null;
      nextClassToday = todayBlocks.find((blk) => blk.startMin > nowMinutes) || null;
    } else if (nowMinutes < operatingConfig.startMin) {
      nextClassToday = todayBlocks[0] || null;
    }
  }

  let nextClass = nextClassToday
    ? { ...nextClassToday, date: todayIso, dayOffset: 0 }
    : null;

  if (!nextClass) {
    const maxScanDays = Math.min(180, Math.max(1, daysBetweenIso(todayIso, endDate)));
    for (let offset = 1; offset <= maxScanDays; offset++) {
      const targetIso = shiftIsoDate(todayIso, offset);
      if (targetIso > endDate) break;
      const p = parseIsoDate(targetIso);
      if (!p) continue;
      const dow = getMondayDayOfWeek(p.year, p.month, p.day);
      if (!operatingConfig.days.includes(dow)) continue;
      if (isDateInRawFreePeriod(schedule, targetIso)) continue;

      const dayBlocks = expandScheduleBlocks(schedule, {
        variantId,
        isoDate: targetIso,
        weekStartDay,
        respectFreePeriods: true,
        respectOperatingWindow: true
      })
        .filter((blk) => Number(blk.dayOfWeek) === dow)
        .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

      if (dayBlocks.length > 0) {
        nextClass = {
          ...dayBlocks[0],
          date: targetIso,
          dayOffset: offset
        };
        break;
      }
    }
  }

  let outOfOperationReason = null;
  if (activeFreePeriod) {
    outOfOperationReason = 'free_period';
  } else if (!isOperatingDay) {
    outOfOperationReason = 'non_operating_day';
  } else if (!isOperatingTime) {
    outOfOperationReason = 'outside_hours';
  }

  let nextClassLabel = '';
  if (!inOperation && nextClass) {
    if (nextClass.dayOffset === 0) {
      nextClassLabel = `primera clase hoy a las ${formatMinutesTo12h(nextClass.startMin)}`;
    } else {
      nextClassLabel = formatNextClassOutOfOperationLabel(todayIso, nextClass.date, weekStartDay);
    }
  }

  return {
    status: 'active',
    inOperation,
    outOfOperationReason,
    operatingConfig,
    activeFreePeriod,
    currentClass,
    nextClass,
    nextClassLabel,
    daysUntilStart: 0
  };
}

/**
 * Calcula capas horizontales continuas por fila semanal para pestañas de horario fijo vigentes
 * cuyos días contiguos tengan bloques definidos.
 */
export function getWeekScheduleOverlays(weekDays, schedules = [], weekStartDay = 0) {
  if (!Array.isArray(weekDays) || weekDays.length !== 7 || !schedules.length) {
    return [];
  }

  const primaryByCol = weekDays.map((cell) => {
    const active = getActiveSchedulesForDate(schedules, cell.iso, weekStartDay).find((sch) =>
      expandScheduleBlocks(sch, { isoDate: cell.iso, weekStartDay }).some(
        (b) => Number(b.dayOfWeek) === cell.dayOfWeek
      )
    );
    return active || null;
  });

  const overlays = [];
  let col = 0;
  while (col < 7) {
    const sch = primaryByCol[col];
    if (!sch) {
      col += 1;
      continue;
    }
    const startCol = col;
    while (col + 1 < 7 && primaryByCol[col + 1]?.id === sch.id) {
      col += 1;
    }
    overlays.push({
      scheduleId: sch.id,
      scheduleName: sch.name,
      startCol,
      span: col - startCol + 1
    });
    col += 1;
  }

  return overlays;
}

/**
 * Construye el mapa 2D completo de conectividad en 4 direcciones (arriba/abajo/izquierda/derecha)
 * para las pestañas de horario vigentes en el calendario mensual, uniendo celdas adyacentes
 * en cualquier forma continua sin líneas divisorias internas y ubicando una etiqueta por bloque continuo.
 */
export function buildCalendarScheduleLayout(weeks = [], schedules = [], weekStartDay = 0) {
  const rowCount = Array.isArray(weeks) ? weeks.length : 0;
  const rowHasLabel = Array(rowCount).fill(false);
  const cellMeta = Array.from({ length: rowCount }, () => Array(7).fill(null));

  if (!rowCount || !Array.isArray(schedules) || schedules.length === 0) {
    return { cellMeta, rowHasLabel };
  }

  const grid = weeks.map((weekDays) =>
    (weekDays || []).map((cell) => {
      const active = getActiveSchedulesForDate(schedules, cell.iso, weekStartDay).find((sch) =>
        expandScheduleBlocks(sch, {
          isoDate: cell.iso,
          weekStartDay,
          respectFreePeriods: true,
          respectOperatingWindow: true
        }).some((b) => Number(b.dayOfWeek) === cell.dayOfWeek)
      );
      return active || null;
    })
  );

  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < 7; c++) {
      const sch = grid[r][c];
      if (!sch) continue;
      cellMeta[r][c] = {
        scheduleId: sch.id,
        scheduleName: sch.name,
        sameTop: r > 0 && grid[r - 1][c]?.id === sch.id,
        sameBottom: r < rowCount - 1 && grid[r + 1][c]?.id === sch.id,
        sameLeft: c > 0 && grid[r][c - 1]?.id === sch.id,
        sameRight: c < 6 && grid[r][c + 1]?.id === sch.id,
        label: null
      };
    }
  }

  const visited = Array.from({ length: rowCount }, () => Array(7).fill(false));
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];

  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < 7; c++) {
      const startSch = grid[r][c];
      if (!startSch || visited[r][c]) continue;

      const queue = [[r, c]];
      visited[r][c] = true;
      const compCells = [];

      while (queue.length > 0) {
        const [cr, cc] = queue.shift();
        compCells.push([cr, cc]);
        for (const [dr, dc] of dirs) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr < 0 || nr >= rowCount || nc < 0 || nc >= 7 || visited[nr][nc]) continue;
          if (grid[nr][nc]?.id === startSch.id) {
            visited[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }

      // Agrupar las celdas de este componente conectado por fila para elegir el tramo más legible
      const byRow = new Map();
      for (const [cr, cc] of compCells) {
        if (!byRow.has(cr)) byRow.set(cr, []);
        byRow.get(cr).push(cc);
      }

      const runs = [];
      const sortedRows = Array.from(byRow.keys()).sort((a, b) => a - b);
      for (const rowIdx of sortedRows) {
        const cols = byRow.get(rowIdx).sort((a, b) => a - b);
        let idx = 0;
        while (idx < cols.length) {
          const startCol = cols[idx];
          let endCol = startCol;
          while (idx + 1 < cols.length && cols[idx + 1] === endCol + 1) {
            idx += 1;
            endCol = cols[idx];
          }
          runs.push({ row: rowIdx, startCol, span: endCol - startCol + 1 });
          idx += 1;
        }
      }

      const bestRun = runs.find((run) => run.span >= 2) || runs[0];
      if (bestRun && cellMeta[bestRun.row]?.[bestRun.startCol]) {
        cellMeta[bestRun.row][bestRun.startCol].label = {
          text: startSch.name,
          span: bestRun.span
        };
        rowHasLabel[bestRun.row] = true;
      }
    }
  }

  return { cellMeta, rowHasLabel };
}

/**
 * Divide dinámicamente el ancho en N columnas iguales cuando varios bloques/eventos
 * coinciden en el mismo rango horario, manteniendo 100% de ancho si no hay solapamiento.
 */
export function computeOverlapLayout(timedItems = []) {
  if (!timedItems.length) return [];
  const normalized = [...timedItems]
    .map((item) => {
      const startMin = Math.max(0, Math.min(1410, Number(item.startMin) || 0));
      const endMin = Math.max(startMin + 15, Math.min(1440, Number(item.endMin) || startMin + 30));
      return { ...item, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || (b.endMin - b.startMin) - (a.endMin - a.startMin));

  const clusters = [];
  let currentCluster = [];
  let clusterMaxEnd = -1;

  for (const item of normalized) {
    if (currentCluster.length === 0 || item.startMin < clusterMaxEnd) {
      currentCluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterMaxEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const laidOut = [];
  for (const cluster of clusters) {
    const colEnds = [];
    const placed = [];

    for (const item of cluster) {
      let colIndex = colEnds.findIndex((end) => end <= item.startMin);
      if (colIndex === -1) {
        colIndex = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[colIndex] = item.endMin;
      }
      placed.push({ item, colIndex });
    }

    const totalCols = Math.max(1, colEnds.length);
    for (const entry of placed) {
      laidOut.push({
        ...entry.item,
        colIndex: entry.colIndex,
        totalCols
      });
    }
  }

  return laidOut;
}

/**
 * Calcula automáticamente el rango horario visible (múltiplos de 30 min) ajustado al contenido
 * y, opcionalmente, garantizando incluir un minuto específico (ej. hora actual).
 */
export function computeAutoFitTimeRange(items = [], options = {}) {
  const rawMinSpan = Number(options?.minSpan);
  const minSpan = Number.isFinite(rawMinSpan) ? Math.max(60, Math.min(1440, rawMinSpan)) : 360;
  const emptyStart = Number(options?.emptyRange?.startMin);
  const emptyEnd = Number(options?.emptyRange?.endMin);
  const hasEmptyRange =
    Number.isFinite(emptyStart) &&
    Number.isFinite(emptyEnd) &&
    emptyEnd > emptyStart;

  const rawInclude = options?.includeMinute;
  const hasInclude =
    rawInclude !== null &&
    rawInclude !== undefined &&
    Number.isFinite(Number(rawInclude));
  const includeMinute = hasInclude
    ? Math.max(0, Math.min(1440, Number(rawInclude)))
    : null;

  const timed = items.filter((item) => !item?.allDay && Number.isFinite(Number(item?.startMin)));
  if (timed.length === 0) {
    let startMin = hasEmptyRange ? Math.max(0, emptyStart) : 7 * 60;
    let endMin = hasEmptyRange ? Math.min(1440, emptyEnd) : 21 * 60;
    if (includeMinute !== null) {
      startMin = Math.min(startMin, Math.max(0, Math.floor(includeMinute / 30) * 30 - 30));
      endMin = Math.max(endMin, Math.min(1440, Math.ceil(includeMinute / 30) * 30 + 30));
    }
    return { startMin, endMin };
  }

  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const item of timed) {
    const s = Math.max(0, Number(item.startMin));
    const e = Math.min(1440, Math.max(s + 30, Number(item.endMin) || s + 60));
    if (s < minStart) minStart = s;
    if (e > maxEnd) maxEnd = e;
  }

  if (includeMinute !== null) {
    minStart = Math.min(minStart, includeMinute);
    maxEnd = Math.max(maxEnd, includeMinute);
  }

  let startMin = Math.max(0, Math.floor(minStart / 30) * 30 - 30);
  let endMin = Math.min(1440, Math.ceil(maxEnd / 30) * 30 + 30);

  if (endMin - startMin < minSpan) {
    const deficit = minSpan - (endMin - startMin);
    const addBefore = Math.min(startMin, Math.floor(deficit / 60) * 30);
    startMin -= addBefore;
    endMin = Math.min(1440, startMin + minSpan);
    if (endMin - startMin < minSpan) {
      startMin = Math.max(0, endMin - minSpan);
    }
  }

  return { startMin, endMin };
}
