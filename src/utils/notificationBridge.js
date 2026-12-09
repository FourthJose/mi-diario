import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  doesEventOccurOnDate,
  expandScheduleBlocks,
  formatBlockSubtitle,
  formatMinutesTo12h,
  getActiveSchedulesForDate,
  getMondayDayOfWeek,
  getTodayIso,
  isDateInRawFreePeriod,
  parseIsoDate,
  shiftIsoDate
} from './agenda';

const AgendaNotifications = registerPlugin('AgendaNotifications');
const MAX_SCHEDULED_ITEMS = 80;

function isNativeAndroid() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

function toLocalEpochMs(isoDate, totalMinutes) {
  const p = parseIsoDate(isoDate);
  if (!p) return 0;
  return new Date(p.year, p.month - 1, p.day, 0, Number(totalMinutes) || 0, 0, 0).getTime();
}

function hashKeyToPositiveInt(str) {
  let hash = 2166136261;
  const text = String(str || '');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash & 0x7fffffff) % 100000000 + 1000;
}

/**
 * Construye los recordatorios próximos (máximo `horizonDays` días):
 * - Clases de horario con `notifyEnabled`: 20 minutos antes de iniciar.
 * - Eventos con hora y `notifyEnabled`: 20 minutos antes de iniciar.
 * - Eventos de todo el día con `notifyEnabled`: día anterior a las 6:00 PM y el día del evento a las 10:00 AM.
 */
export function buildUpcomingAgendaNotifications({
  schedules = [],
  agendaEvents = [],
  weekStartDay = 0,
  horizonDays = 30
} = {}) {
  const todayIso = getTodayIso();
  const nowThreshold = Date.now() + 5000;
  const byKey = new Map();

  for (let offset = 0; offset <= horizonDays; offset++) {
    const dateIso = offset === 0 ? todayIso : shiftIsoDate(todayIso, offset);
    const parsed = parseIsoDate(dateIso);
    if (!parsed) continue;
    const dow = getMondayDayOfWeek(parsed.year, parsed.month, parsed.day);

    // 1. Asignaturas / clases activas ese día (silenciadas en periodos libres, días sin operación y semanas alternas vacías)
    const activeSchedules = getActiveSchedulesForDate(schedules, dateIso, weekStartDay);
    for (const sch of activeSchedules) {
      if (isDateInRawFreePeriod(sch, dateIso)) continue;
      const blocks = expandScheduleBlocks(sch, {
        isoDate: dateIso,
        weekStartDay,
        respectFreePeriods: true,
        respectOperatingWindow: true
      });
      for (const blk of blocks) {
        if (!blk.notifyEnabled || Number(blk.dayOfWeek) !== dow) continue;
        const triggerAtMs = toLocalEpochMs(dateIso, blk.startMin - 20);
        if (triggerAtMs <= nowThreshold) continue;

        const key = `class|${sch.id}|${blk.subjectId}|${blk.slotId}|${dateIso}|${blk.startMin}`;
        if (byKey.has(key)) continue;

        const sub = formatBlockSubtitle(blk);
        const isUncertain = blk.alternation?.mode === 'overlap';
        const timeRange = `${formatMinutesTo12h(blk.startMin)} – ${formatMinutesTo12h(blk.endMin)}`;
        byKey.set(key, {
          id: hashKeyToPositiveInt(key),
          key,
          triggerAtMs,
          title: isUncertain
            ? `En 20 min quizá tengas: ${blk.title}`
            : `En 20 min: ${blk.title}`,
          body: isUncertain
            ? `Puede que tengas esta clase · ${timeRange}${sub ? ` · ${sub}` : ''}`
            : `${timeRange}${sub ? ` · ${sub}` : ''}`
        });
      }
    }

    // 2. Eventos de agenda ese día
    for (const ev of agendaEvents) {
      if (!ev || !ev.notifyEnabled) continue;
      if (!doesEventOccurOnDate(ev, dateIso)) continue;

      const detailsClean = typeof ev.details === 'string' ? ev.details.trim() : '';
      const detailsSnippet = detailsClean ? ` · ${detailsClean}` : '';

      if (ev.allDay) {
        // Día anterior a las 6:00 PM (1080 min)
        const prevIso = shiftIsoDate(dateIso, -1);
        const prevTriggerMs = toLocalEpochMs(prevIso, 18 * 60);
        if (prevTriggerMs > nowThreshold) {
          const prevKey = `ev-allday-prev|${ev.id}|${dateIso}`;
          if (!byKey.has(prevKey)) {
            byKey.set(prevKey, {
              id: hashKeyToPositiveInt(prevKey),
              key: prevKey,
              triggerAtMs: prevTriggerMs,
              title: `Mañana: ${ev.title}`,
              body: `Evento de todo el día para mañana${detailsSnippet}`
            });
          }
        }

        // Día del evento a las 10:00 AM (600 min)
        const dayTriggerMs = toLocalEpochMs(dateIso, 10 * 60);
        if (dayTriggerMs > nowThreshold) {
          const dayKey = `ev-allday-day|${ev.id}|${dateIso}`;
          if (!byKey.has(dayKey)) {
            byKey.set(dayKey, {
              id: hashKeyToPositiveInt(dayKey),
              key: dayKey,
              triggerAtMs: dayTriggerMs,
              title: `Hoy: ${ev.title}`,
              body: `Evento de todo el día${detailsSnippet}`
            });
          }
        }
      } else {
        const triggerAtMs = toLocalEpochMs(dateIso, ev.startMin - 20);
        if (triggerAtMs > nowThreshold) {
          const timedKey = `ev-timed|${ev.id}|${dateIso}|${ev.startMin}`;
          if (!byKey.has(timedKey)) {
            byKey.set(timedKey, {
              id: hashKeyToPositiveInt(timedKey),
              key: timedKey,
              triggerAtMs,
              title: `En 20 min: ${ev.title}`,
              body: `${formatMinutesTo12h(ev.startMin)} – ${formatMinutesTo12h(
                ev.endMin
              )}${detailsSnippet}`
            });
          }
        }
      }
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => a.triggerAtMs - b.triggerAtMs)
    .slice(0, MAX_SCHEDULED_ITEMS);
}

/** Solicita permiso nativo de notificaciones en Android 13+ (no-op en web). */
export async function requestAgendaNotificationPermission() {
  if (!isNativeAndroid()) {
    return { granted: true, web: true };
  }
  try {
    return await AgendaNotifications.requestPermission();
  } catch {
    return { granted: false };
  }
}

/** Sincroniza las notificaciones locales programadas en Android según la sesión actual. */
export async function syncAgendaNotifications({
  profile,
  schedules = [],
  agendaEvents = [],
  weekStartDay = 0
} = {}) {
  if (!isNativeAndroid()) return;
  const authorized = Boolean(
    profile && (profile.role === 'owner' || profile.approved === true)
  );
  if (!authorized) {
    await clearAgendaNotifications();
    return;
  }
  try {
    const items = buildUpcomingAgendaNotifications({
      schedules,
      agendaEvents,
      weekStartDay
    });
    await AgendaNotifications.syncNotifications({
      itemsJson: JSON.stringify(items)
    });
  } catch {
    // No interrumpir el flujo si el plugin nativo no está disponible
  }
}

/** Cancela todas las notificaciones programadas cuando se cierra sesión o se revoca acceso. */
export async function clearAgendaNotifications() {
  if (!isNativeAndroid()) return;
  try {
    await AgendaNotifications.clearNotifications();
  } catch {
    // Ignorar errores silenciosamente
  }
}
