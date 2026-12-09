import React, { useEffect, useRef, useState } from 'react';
import AgendaCalendarView from './AgendaCalendarView';
import AgendaScheduleView from './AgendaScheduleView';
import AgendaDayDetailView from './AgendaDayDetailView';
import {
  AgendaEventModal,
  AgendaItemDetailModal,
  ScheduleBlockModal,
  SchedulePeriodModal,
  ScheduleVariantModal
} from './AgendaModals';
import {
  MAX_SCHEDULE_VARIANTS,
  getScheduleAlternatingConfig,
  getScheduleSubjects,
  getTodayIso,
  hasScheduleVariants,
  resolveScheduleVariant
} from '../utils/agenda';
import { requestAgendaNotificationPermission } from '../utils/notificationBridge';

function cloneSubjectsDeep(subjects = []) {
  return (Array.isArray(subjects) ? subjects : []).map((sub) => ({
    ...sub,
    slots: (Array.isArray(sub?.slots) ? sub.slots : []).map((sl) => ({
      ...sl,
      ...(sl?.alternation
        ? {
            alternation: {
              ...sl.alternation,
              secondary: sl.alternation.secondary ? { ...sl.alternation.secondary } : undefined,
              overrideWeeks: Array.isArray(sl.alternation.overrideWeeks)
                ? [...sl.alternation.overrideWeeks]
                : []
            }
          }
        : {})
    }))
  }));
}

export default function AgendaView({
  schedules = [],
  agendaEvents = [],
  dailyThoughts = [],
  editMode = false,
  canEditDiary = false,
  defaultView = 'schedule',
  weekStartDay = 0,
  onSaveSchedules,
  onSaveAgendaEvents,
  onOpenThoughtDate,
  onShowToast
}) {
  const [viewMode, setViewMode] = useState(
    defaultView === 'calendar' ? 'calendar' : 'schedule'
  );
  const [selectedDate, setSelectedDate] = useState(getTodayIso());

  const [periodModal, setPeriodModal] = useState({ open: false, schedule: null });
  const [variantModal, setVariantModal] = useState({
    open: false,
    mode: 'create',
    schedule: null,
    variant: null,
    sourceVariantId: ''
  });
  const [selectedVariantBySchedule, setSelectedVariantBySchedule] = useState({});
  const [optimisticSchedules, setOptimisticSchedules] = useState(null);
  const moveDebounceRef = useRef(null);
  const pendingMoveRef = useRef(null);
  const schedulesRef = useRef(schedules);
  schedulesRef.current = schedules;

  const [blockModal, setBlockModal] = useState({
    open: false,
    schedule: null,
    variantId: '',
    activeCycleWeek: null,
    subject: null,
    focusedSlotId: null,
    defaultDayOfWeek: 0,
    defaultStartMin: 480
  });
  const [eventModal, setEventModal] = useState({
    open: false,
    event: null,
    defaultDate: getTodayIso()
  });
  const [detailItem, setDetailItem] = useState(null);

  const displayedSchedules = optimisticSchedules || schedules;

  const serializeSchedulesForDiff = (list = []) =>
    JSON.stringify(
      (Array.isArray(list) ? list : []).map((s) => {
        if (!s || typeof s !== 'object') return s;
        const { updatedAt: _u, ...rest } = s;
        return rest;
      })
    );

  const flushPendingMove = async () => {
    if (moveDebounceRef.current) {
      window.clearTimeout(moveDebounceRef.current);
      moveDebounceRef.current = null;
    }
    const pending = pendingMoveRef.current;
    pendingMoveRef.current = null;
    if (!pending) return;
    if (
      serializeSchedulesForDiff(pending) ===
      serializeSchedulesForDiff(schedulesRef.current)
    ) {
      setOptimisticSchedules(null);
      return;
    }
    try {
      await onSaveSchedules(pending, 'Horario actualizado');
    } finally {
      setOptimisticSchedules(null);
    }
  };

  useEffect(() => {
    if (!pendingMoveRef.current) {
      setOptimisticSchedules(null);
    }
  }, [schedules]);

  useEffect(() => {
    return () => {
      if (moveDebounceRef.current) {
        window.clearTimeout(moveDebounceRef.current);
        moveDebounceRef.current = null;
      }
      const pending = pendingMoveRef.current;
      pendingMoveRef.current = null;
      if (
        pending &&
        serializeSchedulesForDiff(pending) !==
          serializeSchedulesForDiff(schedulesRef.current)
      ) {
        onSaveSchedules?.(pending, 'Horario actualizado');
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!editMode) {
      setPeriodModal({ open: false, schedule: null });
      setVariantModal({
        open: false,
        mode: 'create',
        schedule: null,
        variant: null,
        sourceVariantId: ''
      });
      setBlockModal({
        open: false,
        schedule: null,
        variantId: '',
        activeCycleWeek: null,
        subject: null,
        focusedSlotId: null,
        defaultDayOfWeek: 0,
        defaultStartMin: 480
      });
      setEventModal({ open: false, event: null, defaultDate: getTodayIso() });
    }
  }, [editMode]);

  const handleSavePeriod = async (nextSchedule) => {
    await flushPendingMove();
    const exists = schedules.some((s) => s.id === nextSchedule.id);
    const nextSchedules = exists
      ? schedules.map((s) => (s.id === nextSchedule.id ? nextSchedule : s))
      : [...schedules, nextSchedule];
    await onSaveSchedules(
      nextSchedules,
      exists ? 'Periodo de horario actualizado' : 'Periodo de horario creado'
    );
    setPeriodModal({ open: false, schedule: null });
  };

  const handleDeletePeriod = async (targetSchedule) => {
    await flushPendingMove();
    const nextSchedules = schedules.filter((s) => s.id !== targetSchedule.id);
    await onSaveSchedules(nextSchedules, 'Periodo de horario eliminado');
    setPeriodModal({ open: false, schedule: null });
  };

  const handleMoveScheduleBlock = (targetSchedule, movePayload) => {
    if (!editMode || !targetSchedule || !movePayload?.block) return;
    const { block, variantId = '', dayOfWeek, startMin, endMin } = movePayload;
    const baseList = pendingMoveRef.current || optimisticSchedules || schedules;
    const curSchedule = baseList.find((s) => s.id === targetSchedule.id) || targetSchedule;
    const targetSubjectId = block.subjectId || block.subject?.id;
    const targetSlotId = block.slotId || block.id;
    const isSecondaryAlt = block.alternation?.side === 'B';

    const nextDay = Math.max(0, Math.min(6, Number(dayOfWeek) || 0));
    const nextStart = Math.max(0, Math.min(1410, Number(startMin) || 0));
    const nextEnd = Math.max(nextStart + 30, Math.min(1440, Number(endMin) || nextStart + 60));

    if (
      nextDay === Number(block.dayOfWeek) &&
      nextStart === Number(block.startMin) &&
      nextEnd === Number(block.endMin)
    ) {
      return;
    }

    const patchSubjects = (list = []) =>
      (Array.isArray(list) ? list : []).map((sub) => {
        if (sub.id !== targetSubjectId) return sub;
        return {
          ...sub,
          slots: (Array.isArray(sub.slots) ? sub.slots : []).map((sl) => {
            if (sl.id !== targetSlotId) return sl;
            if (isSecondaryAlt && sl.alternation?.secondary) {
              return {
                ...sl,
                alternation: {
                  ...sl.alternation,
                  secondary: {
                    ...sl.alternation.secondary,
                    dayOfWeek: nextDay,
                    startMin: nextStart,
                    endMin: nextEnd
                  }
                }
              };
            }
            return {
              ...sl,
              dayOfWeek: nextDay,
              startMin: nextStart,
              endMin: nextEnd
            };
          })
        };
      });

    const nowIso = new Date().toISOString();
    let updatedSchedule;
    if (hasScheduleVariants(curSchedule)) {
      const resolvedVarId =
        variantId || curSchedule.activeVariantId || curSchedule.variants[0]?.id;
      const nextVariants = curSchedule.variants.map((v) =>
        v.id === resolvedVarId ? { ...v, subjects: patchSubjects(v.subjects) } : v
      );
      const activeVar =
        nextVariants.find((v) => v.id === curSchedule.activeVariantId) || nextVariants[0];
      updatedSchedule = {
        ...curSchedule,
        variants: nextVariants,
        subjects: activeVar?.subjects || [],
        updatedAt: nowIso
      };
    } else {
      updatedSchedule = {
        ...curSchedule,
        subjects: patchSubjects(curSchedule.subjects),
        updatedAt: nowIso
      };
    }

    const nextSchedules = baseList.map((s) =>
      s.id === updatedSchedule.id ? updatedSchedule : s
    );

    if (
      serializeSchedulesForDiff(nextSchedules) ===
      serializeSchedulesForDiff(schedulesRef.current)
    ) {
      if (moveDebounceRef.current) {
        window.clearTimeout(moveDebounceRef.current);
        moveDebounceRef.current = null;
      }
      pendingMoveRef.current = null;
      setOptimisticSchedules(null);
      return;
    }

    setOptimisticSchedules(nextSchedules);
    pendingMoveRef.current = nextSchedules;

    if (moveDebounceRef.current) {
      window.clearTimeout(moveDebounceRef.current);
    }
    moveDebounceRef.current = window.setTimeout(async () => {
      moveDebounceRef.current = null;
      const snapshotToSave = pendingMoveRef.current;
      pendingMoveRef.current = null;
      if (!snapshotToSave) return;
      if (
        serializeSchedulesForDiff(snapshotToSave) ===
        serializeSchedulesForDiff(schedulesRef.current)
      ) {
        setOptimisticSchedules(null);
        return;
      }
      try {
        await onSaveSchedules(snapshotToSave, 'Bloque movido en el horario');
      } finally {
        setOptimisticSchedules(null);
      }
    }, 450);
  };

  const handleToggleAlternatingWeekEmpty = async (targetSchedule, cycleWeek) => {
    if (!editMode || !targetSchedule || (cycleWeek !== 'A' && cycleWeek !== 'B')) return;
    await flushPendingMove();
    const baseList = schedulesRef.current;
    const curSch = baseList.find((s) => s.id === targetSchedule.id) || targetSchedule;
    const altCfg = getScheduleAlternatingConfig(curSch);
    if (!altCfg.enabled) return;

    const fieldKey = cycleWeek === 'A' ? 'weekAEmpty' : 'weekBEmpty';
    const nextEmptyVal = !altCfg[fieldKey];
    const nowIso = new Date().toISOString();
    const updatedSchedule = {
      ...curSch,
      alternatingWeeks: {
        ...altCfg,
        [fieldKey]: nextEmptyVal
      },
      updatedAt: nowIso
    };
    const nextSchedules = baseList.map((s) =>
      s.id === updatedSchedule.id ? updatedSchedule : s
    );
    await onSaveSchedules(
      nextSchedules,
      nextEmptyVal
        ? `Semana ${cycleWeek} marcada como vacía (sin clases)`
        : `Semana ${cycleWeek} reactivada`
    );
  };

  const handleSaveSubject = async (subjectPayload) => {
    const targetSchedule = blockModal.schedule;
    if (!targetSchedule) return;
    const { blocks: _legacyBlocks, ...cleanSchedule } = targetSchedule;

    let updatedSchedule;
    if (hasScheduleVariants(targetSchedule)) {
      const targetVarId =
        blockModal.variantId ||
        targetSchedule.activeVariantId ||
        targetSchedule.variants[0]?.id;
      const nextVariants = targetSchedule.variants.map((v) => {
        if (v.id !== targetVarId) return v;
        const currentSubjects = Array.isArray(v.subjects) ? v.subjects : [];
        const existsInVar = currentSubjects.some((s) => s.id === subjectPayload.id);
        const nextVarSubjects = existsInVar
          ? currentSubjects.map((s) => (s.id === subjectPayload.id ? subjectPayload : s))
          : [...currentSubjects, subjectPayload];
        return { ...v, subjects: nextVarSubjects };
      });
      const activeVar =
        nextVariants.find((v) => v.id === targetSchedule.activeVariantId) || nextVariants[0];
      updatedSchedule = {
        ...cleanSchedule,
        variants: nextVariants,
        activeVariantId: activeVar?.id || '',
        subjects: activeVar?.subjects || [],
        updatedAt: new Date().toISOString()
      };
    } else {
      const currentSubjects = Array.isArray(targetSchedule.subjects) ? targetSchedule.subjects : [];
      const exists = currentSubjects.some((s) => s.id === subjectPayload.id);
      const nextSubjects = exists
        ? currentSubjects.map((s) => (s.id === subjectPayload.id ? subjectPayload : s))
        : [...currentSubjects, subjectPayload];

      updatedSchedule = {
        ...cleanSchedule,
        subjects: nextSubjects,
        updatedAt: new Date().toISOString()
      };
    }

    const exists = getScheduleSubjects(targetSchedule, blockModal.variantId).some(
      (s) => s.id === subjectPayload.id
    );
    const nextSchedules = schedules.map((s) =>
      s.id === updatedSchedule.id ? updatedSchedule : s
    );
    await onSaveSchedules(
      nextSchedules,
      exists ? 'Asignatura actualizada' : 'Asignatura agregada al horario'
    );
    setBlockModal({
      open: false,
      schedule: null,
      variantId: '',
      subject: null,
      focusedSlotId: null,
      defaultDayOfWeek: 0,
      defaultStartMin: 480
    });
  };

  const handleDeleteSubject = async (targetSubject) => {
    const targetSchedule = blockModal.schedule;
    if (!targetSchedule) return;
    const { blocks: _legacyBlocks, ...cleanSchedule } = targetSchedule;

    let updatedSchedule;
    if (hasScheduleVariants(targetSchedule)) {
      const targetVarId =
        blockModal.variantId ||
        targetSchedule.activeVariantId ||
        targetSchedule.variants[0]?.id;
      const nextVariants = targetSchedule.variants.map((v) =>
        v.id === targetVarId
          ? { ...v, subjects: (v.subjects || []).filter((s) => s.id !== targetSubject.id) }
          : v
      );
      const activeVar =
        nextVariants.find((v) => v.id === targetSchedule.activeVariantId) || nextVariants[0];
      updatedSchedule = {
        ...cleanSchedule,
        variants: nextVariants,
        activeVariantId: activeVar?.id || '',
        subjects: activeVar?.subjects || [],
        updatedAt: new Date().toISOString()
      };
    } else {
      updatedSchedule = {
        ...cleanSchedule,
        subjects: (targetSchedule.subjects || []).filter((s) => s.id !== targetSubject.id),
        updatedAt: new Date().toISOString()
      };
    }

    const nextSchedules = schedules.map((s) =>
      s.id === updatedSchedule.id ? updatedSchedule : s
    );
    await onSaveSchedules(nextSchedules, 'Asignatura eliminada del horario');
    setBlockModal({
      open: false,
      schedule: null,
      variantId: '',
      subject: null,
      focusedSlotId: null,
      defaultDayOfWeek: 0,
      defaultStartMin: 480
    });
  };

  const handleSaveVariant = async ({ mode, variantId, name, baseName, copyFromCurrent }) => {
    const targetSchedule = variantModal.schedule;
    if (!targetSchedule) return;
    const nowIso = new Date().toISOString();

    if (mode === 'rename' && variantId) {
      const nextVariants = (targetSchedule.variants || []).map((v) =>
        v.id === variantId ? { ...v, name } : v
      );
      const nextSchedules = schedules.map((s) =>
        s.id === targetSchedule.id ? { ...s, variants: nextVariants, updatedAt: nowIso } : s
      );
      await onSaveSchedules(nextSchedules, 'Variante renombrada');
      setVariantModal({
        open: false,
        mode: 'create',
        schedule: null,
        variant: null,
        sourceVariantId: ''
      });
      return;
    }

    const existingVars = hasScheduleVariants(targetSchedule) ? targetSchedule.variants : [];
    if (existingVars.length >= MAX_SCHEDULE_VARIANTS) {
      throw new Error(`Máximo ${MAX_SCHEDULE_VARIANTS} variantes por horario.`);
    }

    const sourceSubjects = getScheduleSubjects(targetSchedule, variantModal.sourceVariantId);
    const copiedSubjects = copyFromCurrent ? cloneSubjectsDeep(sourceSubjects) : [];
    const newVarId = `var-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const newVariant = { id: newVarId, name, subjects: copiedSubjects };

    let nextVariants;
    let nextActiveId;
    let nextTopSubjects;

    if (hasScheduleVariants(targetSchedule)) {
      nextVariants = [...targetSchedule.variants, newVariant];
      nextActiveId = targetSchedule.activeVariantId || nextVariants[0].id;
      const activeVar = nextVariants.find((v) => v.id === nextActiveId) || nextVariants[0];
      nextTopSubjects = activeVar.subjects;
    } else {
      const baseVarId = `var-base-${Date.now().toString(36)}`;
      const baseSubjects = cloneSubjectsDeep(targetSchedule.subjects || []);
      const baseVariant = {
        id: baseVarId,
        name: baseName || 'Principal',
        subjects: baseSubjects
      };
      nextVariants = [baseVariant, newVariant];
      nextActiveId = baseVarId;
      nextTopSubjects = baseSubjects;
    }

    const nextSchedules = schedules.map((s) =>
      s.id === targetSchedule.id
        ? {
            ...s,
            variants: nextVariants,
            activeVariantId: nextActiveId,
            subjects: nextTopSubjects,
            updatedAt: nowIso
          }
        : s
    );

    await onSaveSchedules(nextSchedules, 'Variante creada');
    setSelectedVariantBySchedule((prev) => ({
      ...prev,
      [targetSchedule.id]: newVarId
    }));
    setVariantModal({
      open: false,
      mode: 'create',
      schedule: null,
      variant: null,
      sourceVariantId: ''
    });
  };

  const handleDeleteVariant = async (targetSchedule, variantId) => {
    if (!targetSchedule || !hasScheduleVariants(targetSchedule)) return;
    const remaining = targetSchedule.variants.filter((v) => v.id !== variantId);
    const nowIso = new Date().toISOString();

    let updatedSchedule;
    if (remaining.length <= 1) {
      const last = remaining[0];
      updatedSchedule = {
        ...targetSchedule,
        variants: [],
        activeVariantId: '',
        subjects: last ? cloneSubjectsDeep(last.subjects) : targetSchedule.subjects || [],
        updatedAt: nowIso
      };
      setSelectedVariantBySchedule((prev) => {
        const next = { ...prev };
        delete next[targetSchedule.id];
        return next;
      });
    } else {
      const nextActive =
        remaining.find((v) => v.id === targetSchedule.activeVariantId) || remaining[0];
      updatedSchedule = {
        ...targetSchedule,
        variants: remaining,
        activeVariantId: nextActive.id,
        subjects: nextActive.subjects,
        updatedAt: nowIso
      };
      setSelectedVariantBySchedule((prev) => ({
        ...prev,
        [targetSchedule.id]:
          prev[targetSchedule.id] === variantId ? remaining[0].id : prev[targetSchedule.id]
      }));
    }

    const nextSchedules = schedules.map((s) =>
      s.id === targetSchedule.id ? updatedSchedule : s
    );
    await onSaveSchedules(nextSchedules, 'Variante eliminada');
  };

  const handleSetDefaultVariant = async (targetSchedule, variantId) => {
    if (!targetSchedule || !hasScheduleVariants(targetSchedule)) return;
    const chosen = targetSchedule.variants.find((v) => v.id === variantId);
    if (!chosen) return;
    const nextSchedules = schedules.map((s) =>
      s.id === targetSchedule.id
        ? {
            ...s,
            activeVariantId: chosen.id,
            subjects: chosen.subjects,
            updatedAt: new Date().toISOString()
          }
        : s
    );
    await onSaveSchedules(nextSchedules, `Variante predeterminada: ${chosen.name}`);
  };

  const handleReorderVariants = async (targetSchedule, nextVariants) => {
    if (
      !targetSchedule ||
      !hasScheduleVariants(targetSchedule) ||
      !Array.isArray(nextVariants) ||
      nextVariants.length !== targetSchedule.variants.length
    ) {
      return;
    }
    const nextSchedules = schedules.map((s) =>
      s.id === targetSchedule.id
        ? {
            ...s,
            variants: nextVariants,
            updatedAt: new Date().toISOString()
          }
        : s
    );
    await onSaveSchedules(nextSchedules, 'Orden de variantes actualizado');
  };

  const handleSaveEvent = async (eventPayload) => {
    const exists = agendaEvents.some((ev) => ev.id === eventPayload.id);
    const nextEvents = exists
      ? agendaEvents.map((ev) => (ev.id === eventPayload.id ? eventPayload : ev))
      : [...agendaEvents, eventPayload];
    await onSaveAgendaEvents(
      nextEvents,
      exists ? 'Evento de agenda actualizado' : 'Evento de agenda guardado'
    );
    setEventModal({ open: false, event: null, defaultDate: getTodayIso() });
  };

  const handleDeleteEvent = async (targetEvent) => {
    const nextEvents = agendaEvents.filter((ev) => ev.id !== targetEvent.id);
    await onSaveAgendaEvents(nextEvents, 'Evento de agenda eliminado');
    setEventModal({ open: false, event: null, defaultDate: getTodayIso() });
    setDetailItem(null);
  };

  const handleToggleDetailNotify = async (item) => {
    if (!item || !item.data) return;

    if (item.kind === 'event') {
      const targetEv = agendaEvents.find((ev) => ev.id === item.data.id) || item.data;
      const nextEnabled = !Boolean(targetEv.notifyEnabled);
      if (nextEnabled) {
        await requestAgendaNotificationPermission();
      }
      const nowIso = new Date().toISOString();
      const nextEvents = agendaEvents.map((ev) =>
        ev.id === targetEv.id ? { ...ev, notifyEnabled: nextEnabled, updatedAt: nowIso } : ev
      );
      await onSaveAgendaEvents(
        nextEvents,
        nextEnabled ? 'Notificaciones activadas para el evento' : 'Notificaciones desactivadas para el evento'
      );
      setDetailItem((prev) =>
        prev && prev.kind === 'event' && prev.data?.id === targetEv.id
          ? { ...prev, data: { ...targetEv, notifyEnabled: nextEnabled, updatedAt: nowIso } }
          : prev
      );
      return;
    }

    if (item.kind === 'block' && item.schedule) {
      const targetSch = schedules.find((s) => s.id === item.schedule.id) || item.schedule;
      const targetSubId = item.data.subjectId || item.data.subject?.id;
      if (!targetSch || !targetSubId) return;

      const currentEnabled = Boolean(item.data.notifyEnabled ?? item.data.subject?.notifyEnabled);
      const nextEnabled = !currentEnabled;
      if (nextEnabled) {
        await requestAgendaNotificationPermission();
      }

      const nowIso = new Date().toISOString();
      const mapSubjects = (list) =>
        (Array.isArray(list) ? list : []).map((sub) =>
          sub.id === targetSubId ? { ...sub, notifyEnabled: nextEnabled } : sub
        );

      let updatedSchedule;
      if (hasScheduleVariants(targetSch)) {
        const nextVariants = targetSch.variants.map((v) => ({
          ...v,
          subjects: mapSubjects(v.subjects)
        }));
        const activeVar =
          nextVariants.find((v) => v.id === targetSch.activeVariantId) || nextVariants[0];
        updatedSchedule = {
          ...targetSch,
          variants: nextVariants,
          subjects: activeVar?.subjects || [],
          updatedAt: nowIso
        };
      } else {
        updatedSchedule = {
          ...targetSch,
          subjects: mapSubjects(targetSch.subjects),
          updatedAt: nowIso
        };
      }

      const nextSchedules = schedules.map((s) =>
        s.id === updatedSchedule.id ? updatedSchedule : s
      );
      await onSaveSchedules(
        nextSchedules,
        nextEnabled
          ? 'Notificaciones activadas para la asignatura'
          : 'Notificaciones desactivadas para la asignatura'
      );
      setDetailItem((prev) =>
        prev && prev.kind === 'block' && prev.data?.id === item.data.id
          ? {
              ...prev,
              schedule: updatedSchedule,
              data: {
                ...prev.data,
                notifyEnabled: nextEnabled,
                subject: prev.data.subject
                  ? { ...prev.data.subject, notifyEnabled: nextEnabled }
                  : prev.data.subject
              }
            }
          : prev
      );
    }
  };

  return (
    <>
      {viewMode === 'calendar' && (
        <AgendaCalendarView
          schedules={displayedSchedules}
          agendaEvents={agendaEvents}
          dailyThoughts={dailyThoughts}
          editMode={editMode}
          weekStartDay={weekStartDay}
          onSelectDay={(isoDate) => {
            setSelectedDate(isoDate);
            setViewMode('day');
          }}
          onOpenScheduleMode={() => setViewMode('schedule')}
          onAddEvent={(defaultDate) =>
            setEventModal({ open: true, event: null, defaultDate: defaultDate || getTodayIso() })
          }
        />
      )}

      {viewMode === 'schedule' && (
        <AgendaScheduleView
          schedules={displayedSchedules}
          agendaEvents={agendaEvents}
          editMode={editMode}
          weekStartDay={weekStartDay}
          selectedVariantBySchedule={selectedVariantBySchedule}
          onSelectVariant={(scheduleId, variantId) =>
            setSelectedVariantBySchedule((prev) => ({ ...prev, [scheduleId]: variantId }))
          }
          onOpenCalendarMode={() => setViewMode('calendar')}
          onShowToast={onShowToast}
          onAddSchedulePeriod={() => {
            flushPendingMove();
            setPeriodModal({ open: true, schedule: null });
          }}
          onEditSchedulePeriod={(sch) => {
            flushPendingMove();
            setPeriodModal({ open: true, schedule: sch });
          }}
          onDeleteSchedulePeriod={handleDeletePeriod}
          onAddVariant={(sch, currentVariantId) =>
            setVariantModal({
              open: true,
              mode: 'create',
              schedule: sch,
              variant: null,
              sourceVariantId: currentVariantId || ''
            })
          }
          onRenameVariant={(sch, variantObj) =>
            setVariantModal({
              open: true,
              mode: 'rename',
              schedule: sch,
              variant: variantObj,
              sourceVariantId: variantObj?.id || ''
            })
          }
          onDeleteVariant={handleDeleteVariant}
          onSetDefaultVariant={handleSetDefaultVariant}
          onReorderVariants={handleReorderVariants}
          onMoveBlock={handleMoveScheduleBlock}
          onToggleAlternatingWeekEmpty={handleToggleAlternatingWeekEmpty}
          onAddBlock={(sch, dayOfWeek, startMin, variantId = '', activeCycleWeek = null) => {
            flushPendingMove();
            setBlockModal({
              open: true,
              schedule: sch,
              variantId,
              activeCycleWeek,
              subject: null,
              focusedSlotId: null,
              defaultDayOfWeek: dayOfWeek,
              defaultStartMin: startMin
            });
          }}
          onEditBlock={(sch, blk, variantId = '', activeCycleWeek = null) => {
            flushPendingMove();
            const subjectsPool = getScheduleSubjects(sch, variantId);
            const matchedSubject =
              subjectsPool.find((s) => s.id === blk.subjectId) ||
              blk.subject || {
                id: blk.subjectId || blk.id,
                title: blk.title,
                group: blk.group || '',
                color: blk.color || '#0084B4',
                details: blk.details || '',
                slots: [
                  {
                    id: blk.slotId || blk.id,
                    dayOfWeek: blk.dayOfWeek,
                    startMin: blk.startMin,
                    endMin: blk.endMin,
                    room: blk.room || ''
                  }
                ]
              };
            setBlockModal({
              open: true,
              schedule: sch,
              variantId,
              activeCycleWeek,
              subject: matchedSubject,
              focusedSlotId: blk.slotId || blk.id,
              defaultDayOfWeek: blk.dayOfWeek,
              defaultStartMin: blk.startMin
            });
          }}
          onViewBlockDetail={(blk, sch, variantName = '') =>
            setDetailItem({ kind: 'block', data: blk, schedule: sch, variantName })
          }
          onAddEvent={(defaultDate) =>
            setEventModal({ open: true, event: null, defaultDate: defaultDate || getTodayIso() })
          }
          onViewEventDetail={(ev) => setDetailItem({ kind: 'event', data: ev })}
        />
      )}

      {viewMode === 'day' && (
        <AgendaDayDetailView
          selectedDate={selectedDate}
          schedules={displayedSchedules}
          agendaEvents={agendaEvents}
          dailyThoughts={dailyThoughts}
          editMode={editMode}
          weekStartDay={weekStartDay}
          onBackToCalendar={() => setViewMode('calendar')}
          onSelectDate={setSelectedDate}
          onAddEventForDate={(dateIso) =>
            setEventModal({ open: true, event: null, defaultDate: dateIso })
          }
          onSelectItem={(item) => setDetailItem(item)}
          onOpenThoughtDate={onOpenThoughtDate}
        />
      )}

      <SchedulePeriodModal
        open={periodModal.open}
        initialSchedule={periodModal.schedule}
        weekStartDay={weekStartDay}
        onSave={handleSavePeriod}
        onDelete={handleDeletePeriod}
        onClose={() => setPeriodModal({ open: false, schedule: null })}
      />

      <ScheduleVariantModal
        open={variantModal.open}
        mode={variantModal.mode}
        schedule={variantModal.schedule}
        initialVariant={variantModal.variant}
        sourceVariantName={
          resolveScheduleVariant(variantModal.schedule, variantModal.sourceVariantId).variantName
        }
        onSave={handleSaveVariant}
        onClose={() =>
          setVariantModal({
            open: false,
            mode: 'create',
            schedule: null,
            variant: null,
            sourceVariantId: ''
          })
        }
      />

      <ScheduleBlockModal
        open={blockModal.open}
        initialSubject={blockModal.subject}
        focusedSlotId={blockModal.focusedSlotId}
        existingSubjects={getScheduleSubjects(blockModal.schedule, blockModal.variantId)}
        defaultDayOfWeek={blockModal.defaultDayOfWeek}
        defaultStartMin={blockModal.defaultStartMin}
        schedule={blockModal.schedule}
        scheduleName={blockModal.schedule?.name || ''}
        activeCycleWeek={blockModal.activeCycleWeek}
        variantName={
          hasScheduleVariants(blockModal.schedule)
            ? resolveScheduleVariant(blockModal.schedule, blockModal.variantId).variantName
            : ''
        }
        weekStartDay={weekStartDay}
        onSave={handleSaveSubject}
        onDelete={handleDeleteSubject}
        onClose={() =>
          setBlockModal({
            open: false,
            schedule: null,
            variantId: '',
            activeCycleWeek: null,
            subject: null,
            focusedSlotId: null,
            defaultDayOfWeek: 0,
            defaultStartMin: 480
          })
        }
      />

      <AgendaEventModal
        open={eventModal.open}
        initialEvent={eventModal.event}
        defaultDate={eventModal.defaultDate}
        weekStartDay={weekStartDay}
        onSave={handleSaveEvent}
        onDelete={handleDeleteEvent}
        onClose={() => setEventModal({ open: false, event: null, defaultDate: getTodayIso() })}
      />

      <AgendaItemDetailModal
        item={detailItem}
        editMode={editMode}
        canToggleNotify={canEditDiary || editMode}
        onToggleNotify={handleToggleDetailNotify}
        onEditEvent={(ev) => {
          setDetailItem(null);
          setEventModal({ open: true, event: ev, defaultDate: getTodayIso() });
        }}
        onDeleteEvent={handleDeleteEvent}
        onClose={() => setDetailItem(null)}
      />
    </>
  );
}
