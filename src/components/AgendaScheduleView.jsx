import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calendar,
  Plus,
  Pencil,
  Trash2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  CalendarX2,
  Repeat,
  Clock,
  Download,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CalendarClock,
  ArrowLeftRight,
  CalendarRange,
  Layers,
  GitBranch,
  Check,
  GripVertical
} from 'lucide-react';
import { isLightColor } from '../utils/constants';
import {
  MAX_SCHEDULE_VARIANTS,
  computeAutoFitTimeRange,
  computeOverlapLayout,
  expandScheduleBlocks,
  formatAlternationSummary,
  formatBlockSubtitle,
  formatEventRecurrenceSummary,
  formatEventTimeLabel,
  formatFullDateSpanish,
  formatMinutesTo12h,
  formatScheduleRangeLabel,
  getActiveSchedulesForDate,
  getDefaultWeekNumberForSchedule,
  getOrderedWeekdays,
  getSchedulePeriodWeeks,
  getTodayIso,
  getUpcomingSchedulesCluster,
  hasScheduleVariants,
  resolveScheduleRange,
  resolveScheduleVariant,
  scheduleHasWeekDependentSlots,
  sortSchedulesByEndDate
} from '../utils/agenda';
import { exportScheduleToPng } from '../utils/scheduleExport';

export default function AgendaScheduleView({
  schedules = [],
  agendaEvents = [],
  editMode = false,
  weekStartDay = 0,
  selectedVariantBySchedule = {},
  onSelectVariant,
  onOpenCalendarMode,
  onAddSchedulePeriod,
  onEditSchedulePeriod,
  onDeleteSchedulePeriod,
  onAddVariant,
  onRenameVariant,
  onDeleteVariant,
  onSetDefaultVariant,
  onReorderVariants,
  onAddBlock,
  onEditBlock,
  onViewBlockDetail,
  onAddEvent,
  onViewEventDetail,
  onShowToast
}) {
  const todayIso = getTodayIso();
  const orderedDays = useMemo(() => getOrderedWeekdays(weekStartDay), [weekStartDay]);

  const sortedSchedules = useMemo(
    () => sortSchedulesByEndDate(schedules, weekStartDay),
    [schedules, weekStartDay]
  );

  const activeTodaySchedules = useMemo(
    () => getActiveSchedulesForDate(sortedSchedules, todayIso, weekStartDay),
    [sortedSchedules, todayIso, weekStartDay]
  );

  const hasActiveToday = activeTodaySchedules.length > 0;

  const upcomingCluster = useMemo(
    () =>
      getUpcomingSchedulesCluster(sortedSchedules, todayIso, weekStartDay, {
        anchorFromToday: hasActiveToday
      }),
    [sortedSchedules, todayIso, weekStartDay, hasActiveToday]
  );

  const viewSchedules = useMemo(
    () =>
      sortSchedulesByEndDate(
        [...activeTodaySchedules, ...upcomingCluster.map((entry) => entry.schedule)],
        weekStartDay
      ),
    [activeTodaySchedules, upcomingCluster, weekStartDay]
  );

  const [selectedScheduleId, setSelectedScheduleId] = useState(() => {
    return (
      activeTodaySchedules[0]?.id ||
      viewSchedules[0]?.id ||
      sortedSchedules[0]?.id ||
      null
    );
  });

  // Asegurar que selectedScheduleId sea válido cuando cambien las pestañas o al cambiar a Modo Vista
  useEffect(() => {
    if (!editMode) {
      if (viewSchedules.length > 0) {
        if (!viewSchedules.some((s) => s.id === selectedScheduleId)) {
          setSelectedScheduleId(activeTodaySchedules[0]?.id || viewSchedules[0].id);
        }
      }
      return;
    }

    if (sortedSchedules.length > 0 && !sortedSchedules.some((s) => s.id === selectedScheduleId)) {
      setSelectedScheduleId(activeTodaySchedules[0]?.id || sortedSchedules[0].id);
    } else if (sortedSchedules.length === 0) {
      setSelectedScheduleId(null);
    }
  }, [editMode, sortedSchedules, activeTodaySchedules, viewSchedules, selectedScheduleId]);

  const displayedSchedule = useMemo(() => {
    if (!editMode) {
      return (
        viewSchedules.find((s) => s.id === selectedScheduleId) ||
        activeTodaySchedules[0] ||
        viewSchedules[0] ||
        null
      );
    }
    return sortedSchedules.find((s) => s.id === selectedScheduleId) || sortedSchedules[0] || null;
  }, [editMode, viewSchedules, activeTodaySchedules, sortedSchedules, selectedScheduleId]);

  const displayedUpcomingMeta = useMemo(() => {
    if (editMode || !displayedSchedule) return null;
    return upcomingCluster.find((u) => u.schedule.id === displayedSchedule.id) || null;
  }, [editMode, upcomingCluster, displayedSchedule]);

  const variantInfo = useMemo(
    () =>
      resolveScheduleVariant(
        displayedSchedule,
        displayedSchedule ? selectedVariantBySchedule[displayedSchedule.id] : null
      ),
    [displayedSchedule, selectedVariantBySchedule]
  );

  const periodWeeks = useMemo(
    () => getSchedulePeriodWeeks(displayedSchedule, weekStartDay),
    [displayedSchedule, weekStartDay]
  );

  const defaultWeekNumber = useMemo(
    () => getDefaultWeekNumberForSchedule(displayedSchedule, todayIso, weekStartDay),
    [displayedSchedule, todayIso, weekStartDay]
  );

  const [selectedWeekNumber, setSelectedWeekNumber] = useState(defaultWeekNumber);
  const [dragVariantId, setDragVariantId] = useState(null);
  const [dragOverVariantId, setDragOverVariantId] = useState(null);
  const [reorderingVariants, setReorderingVariants] = useState(false);

  const moveVariantToIndex = async (fromIdx, toIdx) => {
    if (!displayedSchedule || !hasScheduleVariants(displayedSchedule) || !onReorderVariants) {
      return;
    }
    const list = displayedSchedule.variants;
    if (
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= list.length ||
      toIdx >= list.length ||
      fromIdx === toIdx ||
      reorderingVariants
    ) {
      return;
    }
    const next = [...list];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setReorderingVariants(true);
    try {
      await onReorderVariants(displayedSchedule, next);
    } finally {
      setReorderingVariants(false);
    }
  };

  useEffect(() => {
    setSelectedWeekNumber(defaultWeekNumber);
  }, [displayedSchedule?.id, variantInfo.variantId, defaultWeekNumber]);

  const hasWeekDependent = useMemo(
    () => scheduleHasWeekDependentSlots(displayedSchedule, variantInfo.variantId),
    [displayedSchedule, variantInfo.variantId]
  );

  const activeWeekObj = useMemo(() => {
    if (periodWeeks.length === 0) return null;
    return (
      periodWeeks.find((w) => w.weekNumber === selectedWeekNumber) ||
      periodWeeks[0]
    );
  }, [periodWeeks, selectedWeekNumber]);

  const displayedBlocks = useMemo(
    () =>
      expandScheduleBlocks(displayedSchedule, {
        variantId: variantInfo.variantId || null,
        weekNumber: selectedWeekNumber,
        weekStartDay
      }),
    [displayedSchedule, variantInfo.variantId, selectedWeekNumber, weekStartDay]
  );

  const autoRange = useMemo(
    () => computeAutoFitTimeRange(displayedBlocks),
    [displayedBlocks]
  );

  const [manualRange, setManualRange] = useState(null);
  const [bodyHeightPx, setBodyHeightPx] = useState(420);
  const [exportingPng, setExportingPng] = useState(false);
  const gridAreaRef = useRef(null);
  const gridBodyRef = useRef(null);

  useEffect(() => {
    setManualRange(null);
  }, [displayedSchedule?.id, editMode]);

  useEffect(() => {
    const el = gridBodyRef.current;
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
  }, [displayedSchedule?.id]);

  const visibleRange = manualRange || autoRange;
  const visibleMinutes = Math.max(60, visibleRange.endMin - visibleRange.startMin);
  const totalSlots = Math.max(2, Math.round(visibleMinutes / 30));
  const slotPx = bodyHeightPx / totalSlots;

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
      const rect = gridBodyRef.current?.getBoundingClientRect();
      const ratio =
        rect && rect.height > 0
          ? Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
          : 0.5;
      adjustTimeRange(e.deltaY < 0 ? 'in' : 'out', ratio);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [autoRange, displayedSchedule?.id]);

  const handleExportPng = async () => {
    if (!displayedSchedule || exportingPng) return;
    setExportingPng(true);
    try {
      const res = await exportScheduleToPng(displayedSchedule, {
        weekStartDay,
        variantId: variantInfo.variantId || null,
        weekNumber: selectedWeekNumber
      });
      if (!res?.exported) {
        onShowToast?.('Este horario no tiene días con bloques para exportar.', 'error');
      } else if (res.savedLocation) {
        onShowToast?.(
          `Horario guardado en ${res.savedLocation} (${res.daysCount} día(s))`,
          'success'
        );
      } else {
        onShowToast?.(`Horario exportado (${res.daysCount} día(s))`, 'success');
      }
    } catch (err) {
      onShowToast?.(err.message || 'No se pudo exportar el horario a PNG.', 'error');
    } finally {
      setExportingPng(false);
    }
  };

  const timeMarks = useMemo(() => {
    const marks = [];
    for (let m = visibleRange.startMin; m <= visibleRange.endMin; m += 30) {
      marks.push(m);
    }
    return marks;
  }, [visibleRange.startMin, visibleRange.endMin]);

  const blocksByDay = useMemo(() => {
    const byDay = Array.from({ length: 7 }, () => []);
    for (const blk of displayedBlocks) {
      const dow = Math.max(0, Math.min(6, Number(blk.dayOfWeek) || 0));
      byDay[dow].push(blk);
    }
    return byDay.map((dayBlocks) => computeOverlapLayout(dayBlocks));
  }, [displayedBlocks]);

  return (
    <div className="space-y-4">
      {/* BLOQUE SUPERIOR: HORARIO */}
      <section className="tw-card overflow-hidden">
        <div className="tw-panel-header px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">Horario</h2>
            <p className="text-xs text-[#667788]">
              {editMode
                ? 'Modo edición · Gestiona pestañas de periodo y bloques semanales'
                : displayedUpcomingMeta
                ? hasActiveToday
                  ? 'Vista previa de horario próximo a comenzar'
                  : 'Sin horario en curso · Vista previa del próximo horario a comenzar'
                : 'Vista semanal fija vigente para la fecha actual'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {displayedSchedule && (
              <button
                type="button"
                onClick={handleExportPng}
                disabled={exportingPng || displayedBlocks.length === 0}
                title={
                  displayedBlocks.length > 0
                    ? 'Descargar horario como imagen PNG (solo días con bloques)'
                    : 'Agrega al menos un bloque para exportar'
                }
                className="tw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Download size={13} />
                <span>{exportingPng ? 'Exportando...' : 'Exportar PNG'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCalendarMode}
              className="tw-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Calendar size={13} />
              <span>Modo calendario</span>
            </button>
          </div>
        </div>

        {/* Barra de pestañas / estado vigente */}
        {!editMode ? (
          displayedSchedule ? (
            <>
              {displayedUpcomingMeta && (
                <div className="px-4 sm:px-5 py-2.5 bg-[#FFF8DF] border-b border-[#E5CE82] flex items-start sm:items-center gap-2 text-xs text-[#7A5908]">
                  <CalendarClock size={15} className="shrink-0 text-[#B07D12] mt-0.5 sm:mt-0" />
                  <span>
                    <strong>
                      {hasActiveToday
                        ? 'Este horario aún no está en curso.'
                        : 'Actualmente no hay ningún horario en curso.'}
                    </strong>{' '}
                    {hasActiveToday
                      ? 'Próximo a iniciar '
                      : 'Este horario iniciará '}
                    {displayedUpcomingMeta.daysUntilStart === 1
                      ? 'mañana'
                      : `en ${displayedUpcomingMeta.daysUntilStart} días`}{' '}
                    ({formatFullDateSpanish(displayedUpcomingMeta.startDate)}).
                  </span>
                </div>
              )}

              <div className="tw-subbar px-4 sm:px-5 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[#222222]">
                        {displayedSchedule.name}
                      </p>
                      {variantInfo.hasVariants && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] border border-[#9ACCE3] bg-[#E8F4FA] text-[10px] font-bold text-[#05638F]">
                          <GitBranch size={10} />
                          <span>{variantInfo.variantName}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#556677] mt-0.5">
                      {formatScheduleRangeLabel(displayedSchedule)}
                    </p>
                  </div>
                  {viewSchedules.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {viewSchedules.map((sch) => {
                        const isUpcomingItem = upcomingCluster.some(
                          (u) => u.schedule.id === sch.id
                        );
                        return (
                          <button
                            key={sch.id}
                            type="button"
                            onClick={() => setSelectedScheduleId(sch.id)}
                            title={`${formatScheduleRangeLabel(sch)}${isUpcomingItem ? ' (Próximo a comenzar)' : ' (En curso)'}`}
                            className={`px-2 py-1 rounded-[3px] text-[11px] font-bold border cursor-pointer ${
                              sch.id === displayedSchedule.id
                                ? 'bg-[#0084B4] text-white border-[#0573B0]'
                                : 'tw-btn-secondary'
                            }`}
                          >
                            {hasActiveToday && upcomingCluster.length > 0 && !isUpcomingItem
                              ? '● '
                              : ''}
                            {sch.name}
                            {hasActiveToday && isUpcomingItem ? ' (próx.)' : ''}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {variantInfo.hasVariants && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#D8E6EE]">
                    <span className="text-[11px] font-bold text-[#667788] mr-1">
                      Variantes:
                    </span>
                    {displayedSchedule.variants.map((v) => {
                      const activeVar = v.id === variantInfo.variantId;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => onSelectVariant?.(displayedSchedule.id, v.id)}
                          className={`px-2 py-0.5 rounded-[3px] text-[11px] font-bold border cursor-pointer ${
                            activeVar
                              ? 'bg-[#0084B4] text-white border-[#0573B0]'
                              : 'tw-btn-secondary'
                          }`}
                        >
                          {v.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="px-4 sm:px-5 py-4 bg-[#FAFCFD] border-t border-[#DDE9F0] flex items-center gap-2.5 text-xs sm:text-sm font-bold text-[#556677]">
              <CalendarX2 size={16} className="text-[#8899A6] shrink-0" />
              <span>Actualmente no hay ningún horario fijo.</span>
            </div>
          )
        ) : (
          <div className="tw-subbar px-4 sm:px-5 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {sortedSchedules.map((sch) => {
                const active = displayedSchedule?.id === sch.id;
                const r = resolveScheduleRange(sch, weekStartDay);
                const isCurrent = Boolean(r.startDate && r.endDate && todayIso >= r.startDate && todayIso <= r.endDate);
                return (
                  <button
                    key={sch.id}
                    type="button"
                    onClick={() => setSelectedScheduleId(sch.id)}
                    title={`${sch.name} (${formatScheduleRangeLabel(sch)})`}
                    style={{
                      height: '32px',
                      width: 'fit-content',
                      minWidth: '112px',
                      maxWidth: '240px',
                      aspectRatio: 'auto'
                    }}
                    className={`inline-flex items-center justify-center px-3 rounded-[4px] border text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'tw-seg-btn-active border-[#0573B0]'
                        : 'tw-btn-secondary'
                    }`}
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        whiteSpace: 'nowrap',
                        textOverflow: 'ellipsis',
                        display: 'block',
                        maxWidth: '100%'
                      }}
                    >
                      {isCurrent ? '● ' : ''}
                      {sch.name}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={onAddSchedulePeriod}
                className="tw-btn-primary inline-flex items-center gap-1 h-[32px] px-3 text-xs font-bold cursor-pointer shrink-0"
              >
                <Plus size={14} />
                <span>Añadir</span>
              </button>
            </div>

            {displayedSchedule && (
              <div className="space-y-2 pt-2 border-t border-[#D8E6EE]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#445566]">
                    <strong className="text-[#222222]">{displayedSchedule.name}</strong>
                    {variantInfo.hasVariants ? (
                      <>
                        {' '}
                        ·{' '}
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-[3px] border border-[#9ACCE3] bg-[#E8F4FA] text-[10px] font-bold text-[#05638F]">
                          <GitBranch size={10} />
                          <span>{variantInfo.variantName}</span>
                        </span>
                      </>
                    ) : null}{' '}
                    · {formatScheduleRangeLabel(displayedSchedule)}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(displayedSchedule.variants?.length || 0) < MAX_SCHEDULE_VARIANTS && (
                      <button
                        type="button"
                        onClick={() => onAddVariant?.(displayedSchedule, variantInfo.variantId)}
                        className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                        title={`Crear variante de horario (${variantInfo.hasVariants ? displayedSchedule.variants.length : 1}/${MAX_SCHEDULE_VARIANTS})`}
                      >
                        <GitBranch size={11} />
                        <span>+ Variante</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditSchedulePeriod(displayedSchedule)}
                      className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                    >
                      <Pencil size={11} />
                      <span>Editar periodo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAddBlock(
                          displayedSchedule,
                          orderedDays[0]?.dayOfWeek ?? 0,
                          visibleRange.startMin + 60,
                          variantInfo.variantId
                        )
                      }
                      className="tw-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                    >
                      <Plus size={12} />
                      <span>Nueva asignatura</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSchedulePeriod(displayedSchedule)}
                      className="tw-btn-danger inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                      title="Eliminar periodo completo"
                    >
                      <Trash2 size={11} />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>

                {hasScheduleVariants(displayedSchedule) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2ECF2]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[#667788] mr-1">
                        Variantes ({displayedSchedule.variants.length}/{MAX_SCHEDULE_VARIANTS}):
                      </span>
                      {displayedSchedule.variants.map((v, vIdx) => {
                        const isSel = v.id === variantInfo.variantId;
                        const isDefault = v.id === displayedSchedule.activeVariantId;
                        const isDropTarget =
                          dragVariantId &&
                          dragOverVariantId === v.id &&
                          dragVariantId !== v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            draggable={!reorderingVariants}
                            onDragStart={(e) => {
                              setDragVariantId(v.id);
                              setDragOverVariantId(null);
                              if (e.dataTransfer) {
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', v.id);
                              }
                            }}
                            onDragOver={(e) => {
                              if (!dragVariantId || dragVariantId === v.id) return;
                              e.preventDefault();
                              if (dragOverVariantId !== v.id) {
                                setDragOverVariantId(v.id);
                              }
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (!dragVariantId || dragVariantId === v.id) return;
                              const fromIdx = displayedSchedule.variants.findIndex(
                                (item) => item.id === dragVariantId
                              );
                              setDragVariantId(null);
                              setDragOverVariantId(null);
                              moveVariantToIndex(fromIdx, vIdx);
                            }}
                            onDragEnd={() => {
                              setDragVariantId(null);
                              setDragOverVariantId(null);
                            }}
                            onClick={() => onSelectVariant?.(displayedSchedule.id, v.id)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] font-bold border cursor-pointer transition-all ${
                              isSel
                                ? 'bg-[#0084B4] text-white border-[#0573B0]'
                                : 'tw-btn-secondary'
                            } ${dragVariantId === v.id ? 'opacity-60' : ''} ${
                              isDropTarget ? 'ring-2 ring-[#4EB1E8]' : ''
                            }`}
                            title={
                              `${v.name}${isDefault ? ' (Predeterminada en modo vista)' : ''} · Arrastra para reordenar`
                            }
                          >
                            <GripVertical size={10} className="opacity-65 shrink-0" />
                            {isDefault && <Check size={10} />}
                            <span>{v.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {variantInfo.variant && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(() => {
                          const curIdx = displayedSchedule.variants.findIndex(
                            (v) => v.id === variantInfo.variant.id
                          );
                          const canLeft = curIdx > 0 && !reorderingVariants;
                          const canRight =
                            curIdx >= 0 &&
                            curIdx < displayedSchedule.variants.length - 1 &&
                            !reorderingVariants;
                          return (
                            <div className="tw-segmented">
                              <button
                                type="button"
                                disabled={!canLeft}
                                onClick={() => moveVariantToIndex(curIdx, curIdx - 1)}
                                className="tw-seg-btn px-1.5 py-0.5 disabled:opacity-35 cursor-pointer"
                                title="Mover variante a la izquierda"
                                aria-label="Mover variante a la izquierda"
                              >
                                <ChevronLeft size={11} />
                              </button>
                              <button
                                type="button"
                                disabled={!canRight}
                                onClick={() => moveVariantToIndex(curIdx, curIdx + 1)}
                                className="tw-seg-btn px-1.5 py-0.5 border-l border-[#B8C4CC] disabled:opacity-35 cursor-pointer"
                                title="Mover variante a la derecha"
                                aria-label="Mover variante a la derecha"
                              >
                                <ChevronRight size={11} />
                              </button>
                            </div>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() =>
                            onRenameVariant?.(displayedSchedule, variantInfo.variant)
                          }
                          className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold cursor-pointer"
                        >
                          <Pencil size={10} />
                          <span>Renombrar</span>
                        </button>
                        {variantInfo.variant.id !== displayedSchedule.activeVariantId && (
                          <button
                            type="button"
                            onClick={() =>
                              onSetDefaultVariant?.(
                                displayedSchedule,
                                variantInfo.variant.id
                              )
                            }
                            className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold cursor-pointer"
                            title="Usar esta variante por defecto al abrir el horario"
                          >
                            <Check size={10} />
                            <span>Predeterminada</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onDeleteVariant?.(displayedSchedule, variantInfo.variant.id)
                          }
                          className="tw-btn-danger inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold cursor-pointer"
                        >
                          <Trash2 size={10} />
                          <span>Quitar variante</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Cuadrícula Semanal (renderizada si hay horario mostrado; en Modo Vista solo si hoy está vigente) */}
        {displayedSchedule ? (
          <div className="p-3 sm:p-4 bg-white space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#667788]">
              <div className="flex flex-wrap items-center gap-2.5">
                <span>
                  Rango visible:{' '}
                  <strong className="text-[#222222]">
                    {formatMinutesTo12h(visibleRange.startMin)} – {formatMinutesTo12h(visibleRange.endMin)}
                  </strong>{' '}
                  (rueda para zoom · Shift + rueda para desplazar)
                </span>

                {hasWeekDependent && activeWeekObj && periodWeeks.length > 1 && (
                  <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border border-[#C6D9E3] bg-[#F5FAFD] text-[11px] text-[#222222]">
                    <button
                      type="button"
                      disabled={activeWeekObj.weekNumber <= 1}
                      onClick={() => setSelectedWeekNumber((w) => Math.max(1, w - 1))}
                      className="p-0.5 rounded hover:bg-white disabled:opacity-35 cursor-pointer"
                      title="Semana anterior del periodo"
                      aria-label="Semana anterior"
                    >
                      <ChevronLeft size={12} />
                    </button>
                    <span className="font-bold px-1">
                      Sem {activeWeekObj.weekNumber}/{periodWeeks.length}
                      <span className="font-normal text-[#556677] ml-1">
                        ({activeWeekObj.shortRangeLabel})
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={activeWeekObj.weekNumber >= periodWeeks.length}
                      onClick={() =>
                        setSelectedWeekNumber((w) => Math.min(periodWeeks.length, w + 1))
                      }
                      className="p-0.5 rounded hover:bg-white disabled:opacity-35 cursor-pointer"
                      title="Semana siguiente del periodo"
                      aria-label="Semana siguiente"
                    >
                      <ChevronRight size={12} />
                    </button>
                    {selectedWeekNumber !== defaultWeekNumber && (
                      <button
                        type="button"
                        onClick={() => setSelectedWeekNumber(defaultWeekNumber)}
                        className="ml-1 px-1.5 py-0.2 rounded-[3px] bg-white border border-[#B8C4CC] text-[10px] font-bold text-[#0084B4] cursor-pointer"
                      >
                        Actual
                      </button>
                    )}
                  </div>
                )}
              </div>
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
                    title="Autoajustar al horario actual"
                  >
                    <RotateCcw size={11} />
                    <span>Autoajustar</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto border border-[#C6D9E3] rounded-[5px] bg-white">
              <div
                ref={gridAreaRef}
                className="min-w-[740px] w-full aspect-[16/7] flex flex-col bg-white overflow-hidden select-none"
              >
                {/* Cabecera de días ordenada según inicio de semana */}
                <div className="shrink-0 flex border-b border-[#C6D9E3] bg-gradient-to-b from-[#F4FAFD] to-[#E6F2F8]">
                  <div className="w-[74px] shrink-0 px-2 py-2 text-[10px] font-bold text-[#667788] uppercase text-center border-r border-[#D5E2E9]">
                    Hora
                  </div>
                  <div className="flex-1 grid grid-cols-7 divide-x divide-[#D5E2E9]">
                    {orderedDays.map((day) => (
                      <div
                        key={day.dayOfWeek}
                        className="py-2 text-center text-[11px] font-bold uppercase tracking-wider text-[#222222]"
                      >
                        {day.longLabel}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Cuerpo horario 16:9 escalado dinámicamente */}
                <div ref={gridBodyRef} className="flex-1 min-h-0 flex relative">
                  {/* Columna izquierda fija de horas */}
                  <div className="w-[74px] shrink-0 border-r border-[#D5E2E9] bg-[#FAFCFD] relative">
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
                          className="absolute inset-x-0 px-1.5 flex items-start justify-end border-b border-[#EEF4F8]"
                        >
                          {showLabel && (
                            <span
                              className={`text-[10px] leading-none pt-0.5 tabular-nums ${
                                isHour ? 'font-bold text-[#445566]' : 'text-[#99AAB5]'
                              }`}
                            >
                              {formatMinutesTo12h(m)}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* 7 columnas de días */}
                  <div className="flex-1 grid grid-cols-7 divide-x divide-[#DCE7EE] relative">
                    {orderedDays.map((day) => {
                      const dayBlocks = blocksByDay[day.dayOfWeek] || [];
                      return (
                        <div key={day.dayOfWeek} className="relative h-full bg-white">
                          {/* Guías de 30 min (clicables en modo edición) */}
                          {timeMarks.slice(0, -1).map((slotMin, sIdx) => (
                            <div
                              key={slotMin}
                              onClick={() => {
                                if (editMode) {
                                  onAddBlock(
                                    displayedSchedule,
                                    day.dayOfWeek,
                                    slotMin,
                                    variantInfo.variantId
                                  );
                                }
                              }}
                              style={{
                                height: `${(1 / totalSlots) * 100}%`,
                                top: `${(sIdx / totalSlots) * 100}%`
                              }}
                              className={`absolute inset-x-0 border-b ${
                                (slotMin + 30) % 60 === 0
                                  ? 'border-[#DCE7EE]'
                                  : 'border-dashed border-[#EEF4F8]'
                              } ${
                                editMode ? 'hover:bg-[#EDF6FA]/70 cursor-pointer' : ''
                              }`}
                            />
                          ))}

                          {/* Bloques del día */}
                          {dayBlocks.map((blk) => {
                            const clampedStart = Math.max(visibleRange.startMin, blk.startMin);
                            const clampedEnd = Math.min(visibleRange.endMin, blk.endMin);
                            if (clampedEnd <= clampedStart) return null;

                            const topPct =
                              ((clampedStart - visibleRange.startMin) / visibleMinutes) * 100;
                            const heightPct =
                              ((clampedEnd - clampedStart) / visibleMinutes) * 100;
                            const approxHeightPx = (heightPct / 100) * bodyHeightPx;
                            const widthPct = 100 / blk.totalCols;
                            const leftPct = blk.colIndex * widthPct;
                            const bg = blk.color || '#0084B4';
                            const light = isLightColor(bg);
                            const subtitle = formatBlockSubtitle(blk);
                            const isVariable = Boolean(blk.alternation);
                            const altSummary = isVariable
                              ? formatAlternationSummary(blk.alternation)
                              : '';

                            return (
                              <button
                                key={blk.id}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (editMode) {
                                    onEditBlock(displayedSchedule, blk, variantInfo.variantId);
                                  } else {
                                    onViewBlockDetail(
                                      blk,
                                      displayedSchedule,
                                      variantInfo.hasVariants ? variantInfo.variantName : ''
                                    );
                                  }
                                }}
                                style={{
                                  top: `calc(${topPct}% + 1px)`,
                                  height: `calc(${heightPct}% - 2px)`,
                                  minHeight: '14px',
                                  left: `calc(${leftPct}% + 2px)`,
                                  width: `calc(${widthPct}% - 4px)`,
                                  backgroundColor: bg,
                                  color: light ? '#1F2428' : '#FFFFFF'
                                }}
                                title={`${blk.title}${subtitle ? ` · ${subtitle}` : ''} (${formatMinutesTo12h(blk.startMin)} – ${formatMinutesTo12h(blk.endMin)})${altSummary ? ` · ${altSummary}` : ''}`}
                                className={`absolute z-10 rounded-[4px] border ${
                                  isVariable ? 'border-dashed border-black/35' : 'border-black/20'
                                } px-1.5 py-0.5 text-left overflow-hidden flex flex-col justify-start shadow-[0_1px_2px_rgba(0,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.28)] hover:brightness-95 transition-all cursor-pointer`}
                              >
                                <div className="flex items-start justify-between gap-1 w-full min-w-0">
                                  <span className="text-[11px] font-bold leading-tight truncate min-w-0">
                                    {blk.title}
                                  </span>
                                  {isVariable && (
                                    <span className="shrink-0 opacity-75 pt-0.5">
                                      {blk.alternation.mode === 'specific_weeks' ? (
                                        <CalendarRange size={9.5} />
                                      ) : blk.alternation.mode === 'overlap' ? (
                                        <Layers size={9.5} />
                                      ) : (
                                        <ArrowLeftRight size={9.5} />
                                      )}
                                    </span>
                                  )}
                                </div>
                                {approxHeightPx >= 30 && subtitle && (
                                  <span className="text-[10px] opacity-90 leading-tight truncate mt-0.5">
                                    {subtitle}
                                  </span>
                                )}
                                {approxHeightPx >= 48 && (
                                  <span className="text-[9px] opacity-80 mt-auto leading-none">
                                    {formatMinutesTo12h(blk.startMin)} – {formatMinutesTo12h(blk.endMin)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          editMode && (
            <div className="p-8 text-center bg-white">
              <p className="text-sm font-bold text-[#333333]">
                Aún no has creado ningún periodo de horario fijo
              </p>
              <p className="text-xs text-[#667788] mt-1">
                Pulsa <strong>+ Añadir</strong> arriba para crear tu primera pestaña de horario por periodo.
              </p>
            </div>
          )
        )}
      </section>

      {/* BLOQUE INFERIOR: EVENTOS (siempre visible debajo del área de horario) */}
      <section className="tw-card overflow-hidden">
        <div className="tw-panel-header px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="tw-emboss text-[15px] font-bold text-[#222222]">
              Eventos ({agendaEvents.length})
            </h3>
            <p className="text-xs text-[#667788]">
              Eventos puntuales y reglas de repetición vinculadas a tu calendario
            </p>
          </div>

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
        </div>

        {agendaEvents.length === 0 ? (
          <div className="p-8 text-center bg-white">
            <p className="text-xs sm:text-sm text-[#777777]">
              No hay eventos de agenda registrados todavía.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2ECF2] bg-white">
            {agendaEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onViewEventDetail(ev)}
                className="w-full px-4 sm:px-5 py-3 flex items-center gap-3 text-left hover:bg-[#F2F9FC] transition-colors cursor-pointer"
              >
                <span
                  className="w-1.5 self-stretch rounded-full shrink-0"
                  style={{ backgroundColor: ev.color || '#0084B4' }}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-bold text-[#222222] truncate">
                    {ev.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#667788] mt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Repeat size={11} className="text-[#0084B4] shrink-0" />
                      <span>{formatEventRecurrenceSummary(ev)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#445566]">
                      <Clock size={11} className="shrink-0" />
                      <span>{formatEventTimeLabel(ev)}</span>
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
