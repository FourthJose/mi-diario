import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  daysBetweenIso,
  expandScheduleBlocks,
  formatBlockSubtitle,
  formatScheduleRangeLabel,
  getActiveSchedulesForDate,
  getScheduleAlternatingConfig,
  getScheduleFreePeriods,
  getScheduleOperatingConfig,
  getTodayIso,
  getUpcomingSchedulesCluster,
  hasScheduleVariants,
  resolveScheduleRange,
  resolveScheduleVariant,
  sortSchedulesByEndDate
} from './agenda';

const ScheduleWidget = registerPlugin('ScheduleWidget');

function isNativeAndroid() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/**
 * Construye el payload filtrado según el rol del usuario para el widget nativo de Android:
 * - Owner / Admin: todos los horarios ordenados por fecha de fin.
 * - Usuario normal: únicamente los horarios visibles en el Modo Vista actual.
 */
export function buildWidgetSchedulesPayload({
  profile,
  schedules = [],
  weekStartDay = 0
} = {}) {
  const todayIso = getTodayIso();
  const role = profile?.role || 'user';
  const isPrivileged = role === 'owner' || role === 'admin';

  const sortedSchedules = sortSchedulesByEndDate(schedules, weekStartDay);
  const activeToday = getActiveSchedulesForDate(sortedSchedules, todayIso, weekStartDay);
  const hasActiveToday = activeToday.length > 0;
  const upcomingCluster = getUpcomingSchedulesCluster(
    sortedSchedules,
    todayIso,
    weekStartDay,
    { anchorFromToday: hasActiveToday }
  );

  const viewSchedules = sortSchedulesByEndDate(
    [...activeToday, ...upcomingCluster.map((entry) => entry.schedule)],
    weekStartDay
  );

  const allowedSchedules = isPrivileged ? sortedSchedules : viewSchedules;

  const serializeBlocks = (sch, variantId = null) =>
    expandScheduleBlocks(sch, { variantId, includeAllAlternating: true }).map((blk) => ({
      dayOfWeek: blk.dayOfWeek,
      startMin: blk.startMin,
      endMin: blk.endMin,
      title: blk.title,
      subtitle: formatBlockSubtitle(blk),
      room: blk.room || '',
      group: blk.group || '',
      color: blk.color || '#0084B4',
      weekCycle: blk.weekCycle === 'A' || blk.weekCycle === 'B' ? blk.weekCycle : 'all',
      altMode: blk.alternation?.mode || '',
      altSide: blk.alternation?.side || '',
      altWeeks: Array.isArray(blk.alternation?.overrideWeeks)
        ? blk.alternation.overrideWeeks
        : []
    }));

  const serialized = allowedSchedules.map((sch) => {
    const { startDate, endDate } = resolveScheduleRange(sch, weekStartDay);
    let status = 'past';
    let daysUntilStart = 0;

    if (startDate && endDate && startDate <= endDate) {
      if (todayIso >= startDate && todayIso <= endDate) {
        status = 'active';
      } else if (startDate > todayIso) {
        status = 'upcoming';
        daysUntilStart = daysBetweenIso(todayIso, startDate);
      }
    }

    const opCfg = getScheduleOperatingConfig(sch);
    const altCfg = getScheduleAlternatingConfig(sch);
    const freePeriods = getScheduleFreePeriods(sch);
    const hasVars = hasScheduleVariants(sch);
    const resolvedVar = resolveScheduleVariant(sch);
    const variants = hasVars
      ? sch.variants.map((v) => ({
          id: String(v.id),
          name: String(v.name || 'Variante').trim() || 'Variante',
          blocks: serializeBlocks(sch, v.id)
        }))
      : [];

    const blocks = serializeBlocks(sch, resolvedVar.variantId || null);

    return {
      id: String(sch.id),
      name: String(sch.name || 'Horario').trim() || 'Horario',
      rangeLabel: formatScheduleRangeLabel(sch),
      startDate: startDate || '',
      endDate: endDate || '',
      status,
      daysUntilStart,
      operatingStartMin: opCfg.startMin,
      operatingEndMin: opCfg.endMin,
      operatingDays: opCfg.days,
      freePeriods,
      alternatingWeeks: altCfg,
      activeVariantId: resolvedVar.variantId || '',
      variants,
      blocks
    };
  });

  const authorized = Boolean(
    profile && (profile.role === 'owner' || profile.approved === true)
  );

  return {
    loggedIn: Boolean(profile),
    authorized,
    username: String(profile?.username || ''),
    role,
    weekStartDay: Number.isInteger(weekStartDay) ? weekStartDay : 0,
    syncedAt: new Date().toISOString(),
    schedules: authorized ? serialized : []
  };
}

/** Envía los horarios autorizados al widget nativo de Android cuando la app corre en Capacitor Android. */
export async function syncScheduleWidget({ profile, schedules = [], weekStartDay = 0 } = {}) {
  if (!isNativeAndroid()) return;
  const authorized = Boolean(
    profile && (profile.role === 'owner' || profile.approved === true)
  );
  if (!authorized) {
    await clearScheduleWidget(profile ? 'pending' : 'unauthenticated');
    return;
  }
  try {
    const payload = buildWidgetSchedulesPayload({ profile, schedules, weekStartDay });
    await ScheduleWidget.syncData({
      payloadJson: JSON.stringify(payload)
    });
  } catch {
    // No interrumpir el flujo normal si el plugin nativo no responde
  }
}

/** Limpia los datos del widget nativo cuando el usuario cierra sesión o pierde aprobación. */
export async function clearScheduleWidget(reason = 'unauthenticated') {
  if (!isNativeAndroid()) return;
  try {
    await ScheduleWidget.clearData({ reason: String(reason || 'unauthenticated') });
  } catch {
    // Ignorar errores silenciosamente
  }
}
