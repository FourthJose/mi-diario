import React, { useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  ArrowLeft,
  Plus,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sun,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ArrowLeftRight,
  CalendarRange,
  PenLine,
  CalendarClock
} from 'lucide-react';
import { isLightColor } from '../utils/constants';
import { sanitizeHtml } from '../utils/html';
import { paginateHtmlToPages } from '../utils/paginateHtml';
import ResponsiveSubjectTitle from './ResponsiveSubjectTitle';
import {
  computeAutoFitTimeRange,
  computeOverlapLayout,
  expandScheduleBlocks,
  formatBlockSubtitle,
  formatEventTimeLabel,
  formatFullDateSpanish,
  formatMinutesTo12h,
  getActiveFreePeriod,
  getActiveSchedulesForDate,
  getEventsForDate,
  getMondayDayOfWeek,
  getTodayIso,
  hasScheduleVariants,
  parseIsoDate,
  resolveScheduleVariant,
  shiftIsoDate
} from '../utils/agenda';

function getCurrentClockState() {
  const now = new Date();
  return {
    todayIso: getTodayIso(now),
    minutes: now.getHours() * 60 + now.getMinutes()
  };
}

const PAGINATION_FOOTER_H = 44;

function DayThoughtPanel({ thought, selectedDate, editMode = false, onOpenThoughtDate }) {
  const panelRef = useRef(null);
  const headerRef = useRef(null);
  const viewportRef = useRef(null);
  const sanitizedHtml = useMemo(
    () => (thought?.content ? sanitizeHtml(thought.content) : ''),
    [thought?.content]
  );
  const [metrics, setMetrics] = useState({ width: 0, fullHeight: 0 });
  const [pageIndex, setPageIndex] = useState(0);

  useEffect(() => {
    setPageIndex(0);
  }, [selectedDate, sanitizedHtml]);

  useLayoutEffect(() => {
    const panelEl = panelRef.current;
    const headerEl = headerRef.current;
    const vpEl = viewportRef.current;
    if (!panelEl || !headerEl || !vpEl) return;

    const measure = () => {
      const vpStyle = window.getComputedStyle(vpEl);
      const padX = (parseFloat(vpStyle.paddingLeft) || 0) + (parseFloat(vpStyle.paddingRight) || 0);
      const padY = (parseFloat(vpStyle.paddingTop) || 0) + (parseFloat(vpStyle.paddingBottom) || 0);
      const w = Math.max(0, Math.floor(panelEl.clientWidth - padX));
      const fullH = Math.max(0, Math.floor(panelEl.clientHeight - headerEl.offsetHeight - padY - 2));
      setMetrics((prev) =>
        prev.width === w && prev.fullHeight === fullH ? prev : { width: w, fullHeight: fullH }
      );
    };

    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(panelEl);
      ro.observe(headerEl);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [sanitizedHtml]);

  const pages = useMemo(() => {
    if (!sanitizedHtml) return [];
    if (metrics.width <= 0 || metrics.fullHeight <= 0) return [sanitizedHtml];
    const singlePass = paginateHtmlToPages(sanitizedHtml, {
      width: metrics.width,
      height: metrics.fullHeight,
      className: 'rich-content'
    });
    if (singlePass.length <= 1) return singlePass;
    return paginateHtmlToPages(sanitizedHtml, {
      width: metrics.width,
      height: Math.max(80, metrics.fullHeight - PAGINATION_FOOTER_H),
      className: 'rich-content'
    });
  }, [sanitizedHtml, metrics.width, metrics.fullHeight]);

  const totalPages = pages.length;
  const safePageIndex = totalPages > 0 ? Math.min(pageIndex, totalPages - 1) : 0;

  return (
    <div
      ref={panelRef}
      className={`${
        thought ? 'h-[420px]' : 'min-h-[220px]'
      } lg:h-full lg:flex-1 flex flex-col rounded-[5px] border border-[#B6CFDD] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)] overflow-hidden`}
    >
      <div
        ref={headerRef}
        className="tw-subbar px-3.5 py-2.5 border-b border-[#C6D9E3] flex items-center justify-between gap-2 shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 flex items-center" style={{ transform: 'rotate(-18deg)' }}>
            <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
              <path
                d="M12 2.2l2.92 5.92 6.53.95-4.73 4.61 1.12 6.5L12 17.1l-5.84 3.08 1.12-6.5L2.55 9.07l6.53-.95L12 2.2z"
                fill="#FFD43B"
                stroke="#B77900"
                strokeWidth="1.7"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-[#222222] leading-tight truncate">
              Entrada del día
            </h3>
            <p className="text-[10px] text-[#667788] leading-tight truncate">
              Mis pensamientos
            </p>
          </div>
        </div>

        {editMode && onOpenThoughtDate && (
          <button
            type="button"
            onClick={() => onOpenThoughtDate(selectedDate)}
            className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold cursor-pointer shrink-0"
            title="Editar esta fecha en Mis pensamientos"
          >
            <PenLine size={11} />
            <span>{thought ? 'Editar' : 'Escribir'}</span>
          </button>
        )}
      </div>

      <div ref={viewportRef} className="flex-1 min-h-0 overflow-hidden px-4 sm:px-5 py-4">
        {thought && totalPages > 0 ? (
          <div
            className="rich-content"
            dangerouslySetInnerHTML={{ __html: pages[safePageIndex] || '' }}
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center px-3">
            <p className="text-xs font-semibold text-[#778899]">
              No hay entrada en Mis pensamientos para este día.
            </p>
            {editMode && onOpenThoughtDate && (
              <button
                type="button"
                onClick={() => onOpenThoughtDate(selectedDate)}
                className="tw-btn-secondary mt-3 inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold cursor-pointer"
              >
                <PenLine size={12} />
                <span>Escribir entrada del día</span>
              </button>
            )}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="shrink-0 h-[44px] border-t border-[#DDE8EE] bg-[#F7FBFD] px-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
            disabled={safePageIndex <= 0}
            className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold disabled:opacity-40 cursor-pointer"
            aria-label="Página anterior"
            title="Página anterior"
          >
            <ChevronLeft size={14} />
          </button>

          <span className="text-[11px] font-bold text-[#445566] tabular-nums">
            Página {safePageIndex + 1} de {totalPages}
          </span>

          <button
            type="button"
            onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
            disabled={safePageIndex >= totalPages - 1}
            className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold disabled:opacity-40 cursor-pointer"
            aria-label="Página siguiente"
            title="Página siguiente"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

export default function AgendaDayDetailView({
  selectedDate,
  schedules = [],
  agendaEvents = [],
  dailyThoughts = [],
  editMode = false,
  weekStartDay = 0,
  onBackToCalendar,
  onSelectDate,
  onAddEventForDate,
  onSelectItem,
  onOpenThoughtDate
}) {
  const parsed = parseIsoDate(selectedDate);
  const dow = parsed ? getMondayDayOfWeek(parsed.year, parsed.month, parsed.day) : 0;

  // Fusionar bloques fijos de pestañas vigentes en esa fecha (respetando días libres y operación) + eventos
  const dayFreePeriods = useMemo(() => {
    const activeSchedules = getActiveSchedulesForDate(schedules, selectedDate, weekStartDay);
    return activeSchedules
      .map((sch) => {
        const fp = getActiveFreePeriod(sch, selectedDate, weekStartDay);
        return fp ? { ...fp, scheduleName: sch.name } : null;
      })
      .filter(Boolean);
  }, [schedules, selectedDate, weekStartDay]);

  const dayScheduleBlocks = useMemo(() => {
    const activeSchedules = getActiveSchedulesForDate(schedules, selectedDate, weekStartDay);
    const blocks = [];
    for (const sch of activeSchedules) {
      const varInfo = resolveScheduleVariant(sch);
      for (const blk of expandScheduleBlocks(sch, {
        isoDate: selectedDate,
        weekStartDay,
        respectFreePeriods: true,
        respectOperatingWindow: true
      })) {
        if (Number(blk.dayOfWeek) === dow) {
          blocks.push({
            id: `schblk-${sch.id}-${blk.id}`,
            kind: 'block',
            startMin: blk.startMin,
            endMin: blk.endMin,
            raw: blk,
            schedule: sch,
            variantName: varInfo.hasVariants ? varInfo.variantName : ''
          });
        }
      }
    }
    return blocks;
  }, [schedules, selectedDate, dow, weekStartDay]);

  const dayEvents = useMemo(
    () => getEventsForDate(agendaEvents, selectedDate),
    [agendaEvents, selectedDate]
  );

  const dayThought = useMemo(
    () => dailyThoughts.find((t) => t.date === selectedDate) || null,
    [dailyThoughts, selectedDate]
  );

  const allDayEvents = useMemo(
    () => dayEvents.filter((ev) => ev.allDay),
    [dayEvents]
  );

  const timedDayEvents = useMemo(
    () =>
      dayEvents
        .filter((ev) => !ev.allDay)
        .map((ev) => ({
          id: `agev-${ev.id}`,
          kind: 'event',
          startMin: ev.startMin,
          endMin: ev.endMin,
          raw: ev
        })),
    [dayEvents]
  );

  const mergedTimedItems = useMemo(
    () => computeOverlapLayout([...dayScheduleBlocks, ...timedDayEvents]),
    [dayScheduleBlocks, timedDayEvents]
  );

  const [nowState, setNowState] = useState(() => getCurrentClockState());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowState(getCurrentClockState());
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const isToday = selectedDate === nowState.todayIso;

  const autoRange = useMemo(
    () =>
      computeAutoFitTimeRange(mergedTimedItems, {
        includeMinute: isToday ? nowState.minutes : null
      }),
    [mergedTimedItems, isToday, nowState.minutes]
  );

  const [manualRange, setManualRange] = useState(null);
  const [bodyHeightPx, setBodyHeightPx] = useState(420);
  const gridAreaRef = useRef(null);
  const gridRef = useRef(null);

  useEffect(() => {
    setManualRange(null);
  }, [selectedDate]);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const updateHeight = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setBodyHeightPx(h);
    };
    updateHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [selectedDate, allDayEvents.length]);

  const visibleRange = manualRange || autoRange;
  const visibleMinutes = Math.max(60, visibleRange.endMin - visibleRange.startMin);
  const totalSlots = Math.max(2, Math.round(visibleMinutes / 30));
  const slotPx = bodyHeightPx / totalSlots;

  const showNowIndicator =
    isToday &&
    nowState.minutes >= visibleRange.startMin &&
    nowState.minutes <= visibleRange.endMin;
  const nowPct = showNowIndicator
    ? ((nowState.minutes - visibleRange.startMin) / visibleMinutes) * 100
    : 0;

  const adjustTimeRange = (action, anchorRatio = 0.5) => {
    setManualRange((prev) => {
      if (action === 'reset') return null;
      const base = prev || autoRange;
      const span = base.endMin - base.startMin;

      if (action === 'pan-up') {
        const nextStart = Math.max(0, base.startMin - 30);
        if (nextStart === base.startMin) return base;
        return { startMin: nextStart, endMin: nextStart + span };
      }

      if (action === 'pan-down') {
        const nextEnd = Math.min(1440, base.endMin + 30);
        if (nextEnd === base.endMin) return base;
        return { startMin: nextEnd - span, endMin: nextEnd };
      }

      const ratio = Math.max(0, Math.min(1, Number(anchorRatio) || 0.5));
      if (action === 'in') {
        if (span <= 120) return base;
        const newSpan = Math.max(120, span - 60);
        const anchorMin = base.startMin + span * ratio;
        let nextStart = Math.round((anchorMin - newSpan * ratio) / 30) * 30;
        nextStart = Math.max(0, Math.min(1440 - newSpan, nextStart));
        return { startMin: nextStart, endMin: nextStart + newSpan };
      }

      if (action === 'out') {
        if (span >= 1440) return base;
        const newSpan = Math.min(1440, span + 60);
        const anchorMin = base.startMin + span * ratio;
        let nextStart = Math.round((anchorMin - newSpan * ratio) / 30) * 30;
        nextStart = Math.max(0, Math.min(1440 - newSpan, nextStart));
        return { startMin: nextStart, endMin: nextStart + newSpan };
      }

      return null;
    });
  };

  useEffect(() => {
    const el = gridAreaRef.current;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      if (e.shiftKey) {
        adjustTimeRange(e.deltaY < 0 ? 'pan-up' : 'pan-down');
        return;
      }
      const rect = gridRef.current?.getBoundingClientRect();
      const ratio =
        rect && rect.height > 0
          ? Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
          : 0.5;
      adjustTimeRange(e.deltaY < 0 ? 'in' : 'out', ratio);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [autoRange, selectedDate]);

  const timeMarks = useMemo(() => {
    const marks = [];
    for (let m = visibleRange.startMin; m <= visibleRange.endMin; m += 30) {
      marks.push(m);
    }
    return marks;
  }, [visibleRange.startMin, visibleRange.endMin]);

  return (
    <section className="tw-card overflow-hidden">
      <div className="tw-panel-header px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToCalendar}
            className="tw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
          >
            <ArrowLeft size={13} />
            <span>Calendario</span>
          </button>
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222] leading-tight">
              {formatFullDateSpanish(selectedDate)}
            </h2>
            <p className="text-[11px] text-[#667788]">
              Itinerario diario · {dayScheduleBlocks.length} bloque(s) fijos y {dayEvents.length} evento(s)
              {dayThought ? ' · Con entrada del día' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSelectDate && (
            <div className="tw-segmented">
              <button
                type="button"
                onClick={() => onSelectDate(shiftIsoDate(selectedDate, -1))}
                className="tw-seg-btn p-1.5 cursor-pointer"
                title="Día anterior"
                aria-label="Día anterior"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                onClick={() => onSelectDate(nowState.todayIso)}
                className={`px-2.5 py-1 text-xs font-bold border-l border-[#B8C4CC] cursor-pointer ${
                  isToday ? 'tw-seg-btn-active' : 'tw-seg-btn'
                }`}
              >
                Hoy
              </button>
              <button
                type="button"
                onClick={() => onSelectDate(shiftIsoDate(selectedDate, 1))}
                className="tw-seg-btn p-1.5 border-l border-[#B8C4CC] cursor-pointer"
                title="Día siguiente"
                aria-label="Día siguiente"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          )}

          {editMode && (
            <button
              type="button"
              onClick={() => onAddEventForDate(selectedDate)}
              className="tw-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus size={14} />
              <span>Añadir evento</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-4 sm:p-5 bg-white grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-stretch">
        <div className="min-w-0 flex flex-col space-y-3 lg:h-[560px]">
        {dayFreePeriods.length > 0 && (
          <div className="pl-[50px] sm:pl-[54px]">
            <div className="px-3 py-2 rounded-[4px] border border-[#E5CE82] bg-[#FFF8DF] flex items-center gap-2 text-xs text-[#7A5908]">
              <CalendarClock size={14} className="shrink-0 text-[#B07D12]" />
              <span className="min-w-0 truncate">
                <strong>Periodo de descanso:</strong>{' '}
                {dayFreePeriods.map((fp) => `${fp.name} (${fp.scheduleName})`).join(' · ')}
              </span>
            </div>
          </div>
        )}
        <div className="pl-[50px] sm:pl-[54px] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#667788]">
          <span>
            Franja horaria:{' '}
            <strong className="text-[#222222]">
              {formatMinutesTo12h(visibleRange.startMin)} – {formatMinutesTo12h(visibleRange.endMin)}
            </strong>{' '}
            (rueda para zoom · Shift + rueda para desplazar)
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustTimeRange('pan-up')}
              disabled={visibleRange.startMin <= 0}
              className="tw-btn-secondary inline-flex items-center justify-center p-1 text-[11px] font-bold cursor-pointer disabled:opacity-40"
              title="Desplazar franja hacia más temprano"
              aria-label="Más temprano"
            >
              <ChevronUp size={12} />
            </button>
            <button
              type="button"
              onClick={() => adjustTimeRange('pan-down')}
              disabled={visibleRange.endMin >= 1440}
              className="tw-btn-secondary inline-flex items-center justify-center p-1 text-[11px] font-bold cursor-pointer disabled:opacity-40"
              title="Desplazar franja hacia más tarde"
              aria-label="Más tarde"
            >
              <ChevronDown size={12} />
            </button>
            <button
              type="button"
              onClick={() => adjustTimeRange('out')}
              disabled={visibleRange.endMin - visibleRange.startMin >= 1440}
              className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold cursor-pointer disabled:opacity-40"
              title="Ampliar rango horario"
            >
              <ZoomOut size={12} />
              <span>Ampliar</span>
            </button>
            <button
              type="button"
              onClick={() => adjustTimeRange('in')}
              disabled={visibleRange.endMin - visibleRange.startMin <= 120}
              className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold cursor-pointer disabled:opacity-40"
              title="Reducir rango horario"
            >
              <ZoomIn size={12} />
              <span>Reducir</span>
            </button>
            {manualRange && (
              <button
                type="button"
                onClick={() => adjustTimeRange('reset')}
                className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold cursor-pointer"
                title="Autoajustar al horario e incluir hora actual"
              >
                <RotateCcw size={11} />
                <span>Autoajustar</span>
              </button>
            )}
          </div>
        </div>

        {/* Contenedor de marcas de hora externas + caja del itinerario */}
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Fila 1: Todo el día (si hay eventos de todo el día) */}
          {allDayEvents.length > 0 && (
            <div className="flex items-stretch shrink-0">
              <div className="w-[50px] sm:w-[54px] shrink-0" aria-hidden="true" />
              <div className="flex-1 min-w-0 tw-subbar rounded-t-[5px] border border-b-0 border-[#B6CFDD] px-3 py-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#00668C]">
                  <Sun size={12} />
                  <span>Todo el día</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {allDayEvents.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onSelectItem({ kind: 'event', data: ev })}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-[4px] border border-[#C2D6E2] bg-white hover:border-[#0084B4] hover:bg-[#F2F9FC] transition-colors cursor-pointer shadow-2xs"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: ev.color || '#0084B4' }}
                      />
                      <span className="text-xs font-bold text-[#222222]">{ev.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Fila 2: Marcas de hora externas + cuerpo horario 16:11 */}
          <div
            ref={gridAreaRef}
            className="w-full aspect-[16/11] min-h-[340px] lg:aspect-auto lg:min-h-0 lg:flex-1 flex items-stretch select-none"
          >
            <div className="w-[50px] sm:w-[54px] shrink-0 relative h-full">
              {timeMarks.slice(0, -1).map((m, idx) => {
                const isHour = m % 60 === 0;
                const isTwoHour = m % 120 === 0;
                const showLabel =
                  (isHour && (slotPx >= 10 || isTwoHour)) || (!isHour && slotPx >= 18);
                return (
                  <div
                    key={m}
                    style={{
                      height: `${(1 / totalSlots) * 100}%`,
                      top: `${(idx / totalSlots) * 100}%`
                    }}
                    className="absolute inset-x-0 pr-2 flex items-start justify-end select-none"
                  >
                    {showLabel && (
                      <span
                        className={`text-[10px] leading-none pt-0.5 tabular-nums whitespace-nowrap ${
                          isHour ? 'font-bold text-[#445566]' : 'text-[#99AAB5]'
                        }`}
                      >
                        {formatMinutesTo12h(m)}
                      </span>
                    )}
                  </div>
                );
              })}

              {showNowIndicator && (
                <div
                  style={{ top: `${nowPct}%` }}
                  className="pointer-events-none absolute right-1 z-20 -translate-y-1/2 bg-[#D93025] text-white text-[9px] font-bold px-1.5 py-0.5 rounded-[3px] shadow-xs tabular-nums whitespace-nowrap leading-none"
                >
                  {formatMinutesTo12h(nowState.minutes)}
                </div>
              )}
            </div>

            {/* Cuerpo horario (Fusión de Horario Fijo + Eventos con columnas dinámicas de solapamiento) */}
            <div
              ref={gridRef}
              className={`flex-1 min-w-0 relative h-full bg-white border border-[#B6CFDD] overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.05)] ${
                allDayEvents.length > 0 ? 'rounded-b-[5px]' : 'rounded-[5px]'
              }`}
            >
              {timeMarks.slice(0, -1).map((slotMin, sIdx) => (
                <div
                  key={slotMin}
                  style={{
                    height: `${(1 / totalSlots) * 100}%`,
                    top: `${(sIdx / totalSlots) * 100}%`
                  }}
                  className={`absolute inset-x-0 border-b ${
                    (slotMin + 30) % 60 === 0
                      ? 'border-[#DCE7EE]'
                      : 'border-dashed border-[#EEF4F8]'
                  }`}
                />
              ))}

              {mergedTimedItems.length === 0 && allDayEvents.length === 0 && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none p-4">
                  <span className="text-xs font-medium text-[#8899A6] bg-white/90 px-3 py-1.5 rounded-[4px] border border-dashed border-[#D5E2E9]">
                    No hay bloques fijos ni eventos programados para este día.
                  </span>
                </div>
              )}

              {mergedTimedItems.map((entry) => {
                const clampedStart = Math.max(visibleRange.startMin, entry.startMin);
                const clampedEnd = Math.min(visibleRange.endMin, entry.endMin);
                if (clampedEnd <= clampedStart) return null;

                const topPct =
                  ((clampedStart - visibleRange.startMin) / visibleMinutes) * 100;
                const heightPct =
                  ((clampedEnd - clampedStart) / visibleMinutes) * 100;
                const approxHeightPx = (heightPct / 100) * bodyHeightPx;
                const widthPct = 100 / entry.totalCols;
                const leftPct = entry.colIndex * widthPct;

                if (entry.kind === 'block') {
                  const blk = entry.raw;
                  const bg = blk.color || '#0084B4';
                  const light = isLightColor(bg);
                  const subtitle = formatBlockSubtitle(blk);
                  const isVariable = Boolean(blk.alternation);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() =>
                        onSelectItem({
                          kind: 'block',
                          data: blk,
                          schedule: entry.schedule,
                          variantName: entry.variantName || ''
                        })
                      }
                      style={{
                        top: `calc(${topPct}% + 1px)`,
                        height: `calc(${heightPct}% - 2px)`,
                        minHeight: '18px',
                        left: `calc(${leftPct}% + 3px)`,
                        width: `calc(${widthPct}% - 6px)`,
                        backgroundColor: bg,
                        color: light ? '#1F2428' : '#FFFFFF'
                      }}
                      className={`absolute z-10 rounded-[4px] border ${
                        isVariable ? 'border-dashed border-black/35' : 'border-black/20'
                      } px-2.5 py-0.5 text-center flex flex-col items-center justify-center overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.14),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-95 transition-all cursor-pointer`}
                    >
                      {isVariable && (
                        <span className="absolute top-1 right-1 opacity-75 pointer-events-none">
                          {blk.alternation.mode === 'specific_weeks' ? (
                            <CalendarRange size={10} />
                          ) : blk.alternation.mode === 'overlap' ? (
                            <svg
                              viewBox="0 0 24 24"
                              width={13.5}
                              height={13.5}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="M8.5 8.5a3.7 3.7 0 0 1 7.1 1.4c0 2.3-3.6 3.1-3.6 5.1" />
                              <circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" />
                            </svg>
                          ) : (
                            <ArrowLeftRight size={10} />
                          )}
                        </span>
                      )}
                      <ResponsiveSubjectTitle
                        title={blk.title}
                        shortTitle={blk.shortTitle}
                        className="text-xs font-bold leading-tight truncate w-full text-center"
                      />
                      {approxHeightPx >= 34 && subtitle && (
                        <span className="text-[11px] opacity-90 leading-tight truncate max-w-full mt-0.5">
                          {subtitle}
                        </span>
                      )}
                      {approxHeightPx >= 52 && blk.details && (
                        <span className="text-[10px] opacity-85 leading-tight truncate max-w-full mt-0.5">
                          {blk.details}
                        </span>
                      )}
                      {approxHeightPx >= 68 && (
                        <span className="text-[10px] opacity-85 leading-none mt-1 truncate max-w-full">
                          {hasScheduleVariants(entry.schedule) && entry.variantName
                            ? `${entry.schedule.name} · ${entry.variantName}`
                            : entry.schedule.name}
                        </span>
                      )}
                    </button>
                  );
                }

                // Tarjeta sólida para Evento del día con barra lateral de color
                const ev = entry.raw;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onSelectItem({ kind: 'event', data: ev })}
                    style={{
                      top: `calc(${topPct}% + 1px)`,
                      height: `calc(${heightPct}% - 2px)`,
                      minHeight: '18px',
                      left: `calc(${leftPct}% + 3px)`,
                      width: `calc(${widthPct}% - 6px)`
                    }}
                    className="absolute z-10 rounded-[4px] border border-[#B8CDD9] bg-white hover:border-[#0084B4] hover:bg-[#F5FAFD] overflow-hidden flex text-left shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-colors cursor-pointer"
                  >
                    <span
                      className="w-1.5 shrink-0 self-stretch"
                      style={{ backgroundColor: ev.color || '#0084B4' }}
                    />
                    <div className="flex-1 min-w-0 px-2.5 py-0.5 flex flex-col justify-center overflow-hidden">
                      <span className="text-xs font-bold text-[#222222] leading-tight truncate">
                        {ev.title}
                      </span>
                      {approxHeightPx >= 30 && (
                        <span className="text-[10px] font-semibold text-[#667788] leading-tight truncate mt-0.5">
                          {formatEventTimeLabel(ev)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}

              {showNowIndicator && (
                <div
                  style={{ top: `${nowPct}%` }}
                  className="pointer-events-none absolute inset-x-0 z-20 flex items-center -translate-y-1/2"
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D93025] -ml-1 ring-2 ring-white shadow-xs shrink-0" />
                  <span className="flex-1 h-[2px] bg-[#D93025] shadow-[0_0_4px_rgba(217,48,37,0.45)]" />
                </div>
              )}
            </div>
          </div>
        </div>
        </div>

        <div className="min-w-0 flex flex-col lg:h-[560px]">
          <DayThoughtPanel
            thought={dayThought}
            selectedDate={selectedDate}
            editMode={editMode}
            onOpenThoughtDate={onOpenThoughtDate}
          />
        </div>
      </div>
    </section>
  );
}
