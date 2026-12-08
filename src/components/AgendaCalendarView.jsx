import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Clock } from 'lucide-react';
import {
  MONTH_NAMES_CAP_ES,
  buildCalendarScheduleLayout,
  buildMonthCalendarWeeks,
  getEventsForDate,
  getOrderedWeekdays,
  getTodayIso
} from '../utils/agenda';

export default function AgendaCalendarView({
  schedules = [],
  agendaEvents = [],
  dailyThoughts = [],
  editMode = false,
  weekStartDay = 0,
  onSelectDay,
  onOpenScheduleMode,
  onAddEvent
}) {
  const todayIso = getTodayIso();
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  });

  const orderedDays = useMemo(() => getOrderedWeekdays(weekStartDay), [weekStartDay]);

  const weeks = useMemo(
    () => buildMonthCalendarWeeks(cursor.year, cursor.month, todayIso, weekStartDay),
    [cursor.year, cursor.month, todayIso, weekStartDay]
  );

  const scheduleLayout = useMemo(
    () => buildCalendarScheduleLayout(weeks, schedules, weekStartDay),
    [weeks, schedules, weekStartDay]
  );

  const eventCountByIso = useMemo(() => {
    const map = new Map();
    for (const week of weeks) {
      for (const cell of week) {
        map.set(cell.iso, getEventsForDate(agendaEvents, cell.iso).length);
      }
    }
    return map;
  }, [weeks, agendaEvents]);

  const thoughtDatesSet = useMemo(
    () => new Set((dailyThoughts || []).map((t) => t.date).filter(Boolean)),
    [dailyThoughts]
  );

  const goPrevMonth = () => {
    setCursor((prev) =>
      prev.month === 1
        ? { year: prev.year - 1, month: 12 }
        : { year: prev.year, month: prev.month - 1 }
    );
  };

  const goNextMonth = () => {
    setCursor((prev) =>
      prev.month === 12
        ? { year: prev.year + 1, month: 1 }
        : { year: prev.year, month: prev.month + 1 }
    );
  };

  const goToday = () => {
    const now = new Date();
    setCursor({ year: now.getFullYear(), month: now.getMonth() + 1 });
  };

  const monthTitle = `${MONTH_NAMES_CAP_ES[cursor.month - 1]} ${cursor.year}`;

  return (
    <section className="tw-card overflow-hidden">
      <div className="tw-panel-header px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="tw-segmented">
            <button
              type="button"
              onClick={goPrevMonth}
              className="tw-seg-btn p-1.5 cursor-pointer"
              title="Mes anterior"
              aria-label="Mes anterior"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="tw-seg-btn px-2.5 py-1 text-xs font-bold border-l border-[#B8C4CC] cursor-pointer"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              className="tw-seg-btn p-1.5 border-l border-[#B8C4CC] cursor-pointer"
              title="Mes siguiente"
              aria-label="Mes siguiente"
            >
              <ChevronRight size={15} />
            </button>
          </div>
          <h2 className="tw-emboss text-[17px] font-bold text-[#222222]">{monthTitle}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {editMode && (
            <button
              type="button"
              onClick={() => onAddEvent(todayIso)}
              className="tw-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Plus size={14} />
              <span>Añadir evento</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenScheduleMode}
            className="tw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
          >
            <Clock size={13} />
            <span>Modo horario</span>
          </button>
        </div>
      </div>

      <div className="p-3 sm:p-5 bg-white">
        {/* Cabecera ordenada según inicio de la semana */}
        <div className="grid grid-cols-7 pb-2 border-b border-[#DCE7EE]">
          {orderedDays.map((day) => (
            <div
              key={day.dayOfWeek}
              className="text-center text-[11px] font-bold text-[#556677] tracking-wider uppercase"
            >
              {day.shortLabel}
            </div>
          ))}
        </div>

        {/* Cuadrícula mensual con formas continuas de horarios conectados en 4 direcciones */}
        <div className="grid grid-cols-7 pt-2">
          {weeks.map((weekDays, wIdx) =>
            weekDays.map((cell, cIdx) => {
              const meta = scheduleLayout.cellMeta[wIdx]?.[cIdx] || null;
              const belowMeta =
                wIdx < weeks.length - 1
                  ? scheduleLayout.cellMeta[wIdx + 1]?.[cIdx] || null
                  : null;
              const evCount = eventCountByIso.get(cell.iso) || 0;
              const hasThought = thoughtDatesSet.has(cell.iso);
              const rowHasLabel = scheduleLayout.rowHasLabel[wIdx];

              const borderColor = 'rgba(90, 173, 214, 0.72)';
              const overlayStyle = meta
                ? {
                    borderTop: meta.sameTop ? 'none' : `1.5px solid ${borderColor}`,
                    borderBottom: meta.sameBottom ? 'none' : `1.5px solid ${borderColor}`,
                    borderLeft: meta.sameLeft ? 'none' : `1.5px solid ${borderColor}`,
                    borderRight: meta.sameRight ? 'none' : `1.5px solid ${borderColor}`,
                    borderTopLeftRadius: !meta.sameTop && !meta.sameLeft ? '10px' : '0px',
                    borderTopRightRadius: !meta.sameTop && !meta.sameRight ? '10px' : '0px',
                    borderBottomLeftRadius: !meta.sameBottom && !meta.sameLeft ? '10px' : '0px',
                    borderBottomRightRadius: !meta.sameBottom && !meta.sameRight ? '10px' : '0px'
                  }
                : null;

              return (
                <div
                  key={cell.iso}
                  className={`relative flex items-center justify-center ${
                    rowHasLabel ? 'pt-6 pb-2' : 'py-2.5'
                  } ${
                    !meta && !belowMeta && wIdx < weeks.length - 1
                      ? 'border-b border-[#EEF4F8]'
                      : ''
                  }`}
                >
                  {meta && (
                    <div
                      style={overlayStyle}
                      className="pointer-events-none absolute inset-0 bg-[#2CAEE6]/13"
                    />
                  )}

                  {meta?.label && (
                    <div
                      style={{
                        width: `calc(${meta.label.span * 100}% - 8px)`
                      }}
                      className="pointer-events-none absolute top-1 left-1 z-20 px-2 py-0.5 rounded-[4px] border border-[#72B7D9]/75 bg-[#E7F6FD]/95 text-[10px] font-bold text-[#05638F] truncate shadow-2xs"
                    >
                      {meta.label.text}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectDay(cell.iso)}
                    title={`Ver itinerario del ${cell.day}/${cell.month}/${cell.year}${
                      hasThought ? ' · Tiene entrada en Mis pensamientos' : ''
                    }`}
                    className={`relative z-10 w-10 h-10 sm:w-12 sm:h-12 rounded-full border flex items-center justify-center text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                      cell.isToday
                        ? 'bg-gradient-to-b from-[#E3F4FC] to-[#C8EAFA] border-[#1A9CD8] text-[#045C87] ring-2 ring-[#64C3EE]/55 shadow-[0_1px_3px_rgba(0,132,180,0.22)]'
                        : cell.inCurrentMonth
                        ? 'bg-white/95 border-[#C4D6E0] text-[#222222] hover:border-[#0084B4] hover:bg-[#EDF6FA] shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                        : 'bg-[#F5F8FA]/80 border-[#DCE6EC] text-[#99AAB5] opacity-65 hover:opacity-100 hover:border-[#8EC1DA]'
                    }`}
                  >
                    {hasThought && (
                      <span
                        className="pointer-events-none absolute -top-1 -left-1 flex items-center justify-center drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)]"
                        style={{ transform: 'rotate(-18deg)' }}
                        title="Tiene entrada en Mis pensamientos"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className="w-[16px] h-[16px] sm:w-[18px] sm:h-[18px]"
                          aria-hidden="true"
                        >
                          <path
                            d="M12 2.2l2.92 5.92 6.53.95-4.73 4.61 1.12 6.5L12 17.1l-5.84 3.08 1.12-6.5L2.55 9.07l6.53-.95L12 2.2z"
                            fill="#FFD43B"
                            stroke="#B77900"
                            strokeWidth="1.7"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </span>
                    )}

                    <span>{cell.day}</span>

                    {evCount > 0 && (
                      <span
                        className="absolute -bottom-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-b from-[#2BB3E8] to-[#0284BA] text-white text-[10px] leading-none font-bold border border-white flex items-center justify-center shadow-xs tabular-nums"
                        title={`${evCount} ${evCount === 1 ? 'evento' : 'eventos'}`}
                      >
                        {evCount}
                      </span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
