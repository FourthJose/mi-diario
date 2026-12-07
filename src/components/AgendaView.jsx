import React, { useEffect, useState } from 'react';
import AgendaCalendarView from './AgendaCalendarView';
import AgendaScheduleView from './AgendaScheduleView';
import AgendaDayDetailView from './AgendaDayDetailView';
import {
  AgendaEventModal,
  AgendaItemDetailModal,
  ScheduleBlockModal,
  SchedulePeriodModal
} from './AgendaModals';
import { getTodayIso } from '../utils/agenda';

export default function AgendaView({
  schedules = [],
  agendaEvents = [],
  editMode = false,
  defaultView = 'schedule',
  weekStartDay = 0,
  onSaveSchedules,
  onSaveAgendaEvents,
  onShowToast
}) {
  const [viewMode, setViewMode] = useState(
    defaultView === 'calendar' ? 'calendar' : 'schedule'
  );
  const [selectedDate, setSelectedDate] = useState(getTodayIso());

  const [periodModal, setPeriodModal] = useState({ open: false, schedule: null });
  const [blockModal, setBlockModal] = useState({
    open: false,
    schedule: null,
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

  useEffect(() => {
    if (!editMode) {
      setPeriodModal({ open: false, schedule: null });
      setBlockModal({
        open: false,
        schedule: null,
        subject: null,
        focusedSlotId: null,
        defaultDayOfWeek: 0,
        defaultStartMin: 480
      });
      setEventModal({ open: false, event: null, defaultDate: getTodayIso() });
    }
  }, [editMode]);

  const handleSavePeriod = async (nextSchedule) => {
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
    const nextSchedules = schedules.filter((s) => s.id !== targetSchedule.id);
    await onSaveSchedules(nextSchedules, 'Periodo de horario eliminado');
    setPeriodModal({ open: false, schedule: null });
  };

  const handleSaveSubject = async (subjectPayload) => {
    const targetSchedule = blockModal.schedule;
    if (!targetSchedule) return;
    const currentSubjects = Array.isArray(targetSchedule.subjects) ? targetSchedule.subjects : [];
    const exists = currentSubjects.some((s) => s.id === subjectPayload.id);
    const nextSubjects = exists
      ? currentSubjects.map((s) => (s.id === subjectPayload.id ? subjectPayload : s))
      : [...currentSubjects, subjectPayload];

    const { blocks: _legacyBlocks, ...cleanSchedule } = targetSchedule;
    const updatedSchedule = {
      ...cleanSchedule,
      subjects: nextSubjects,
      updatedAt: new Date().toISOString()
    };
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
    const updatedSchedule = {
      ...cleanSchedule,
      subjects: (targetSchedule.subjects || []).filter((s) => s.id !== targetSubject.id),
      updatedAt: new Date().toISOString()
    };
    const nextSchedules = schedules.map((s) =>
      s.id === updatedSchedule.id ? updatedSchedule : s
    );
    await onSaveSchedules(nextSchedules, 'Asignatura eliminada del horario');
    setBlockModal({
      open: false,
      schedule: null,
      subject: null,
      focusedSlotId: null,
      defaultDayOfWeek: 0,
      defaultStartMin: 480
    });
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

  return (
    <>
      {viewMode === 'calendar' && (
        <AgendaCalendarView
          schedules={schedules}
          agendaEvents={agendaEvents}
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
          schedules={schedules}
          agendaEvents={agendaEvents}
          editMode={editMode}
          weekStartDay={weekStartDay}
          onOpenCalendarMode={() => setViewMode('calendar')}
          onShowToast={onShowToast}
          onAddSchedulePeriod={() => setPeriodModal({ open: true, schedule: null })}
          onEditSchedulePeriod={(sch) => setPeriodModal({ open: true, schedule: sch })}
          onDeleteSchedulePeriod={handleDeletePeriod}
          onAddBlock={(sch, dayOfWeek, startMin) =>
            setBlockModal({
              open: true,
              schedule: sch,
              subject: null,
              focusedSlotId: null,
              defaultDayOfWeek: dayOfWeek,
              defaultStartMin: startMin
            })
          }
          onEditBlock={(sch, blk) => {
            const matchedSubject =
              (sch.subjects || []).find((s) => s.id === blk.subjectId) ||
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
              subject: matchedSubject,
              focusedSlotId: blk.slotId || blk.id,
              defaultDayOfWeek: blk.dayOfWeek,
              defaultStartMin: blk.startMin
            });
          }}
          onViewBlockDetail={(blk, sch) =>
            setDetailItem({ kind: 'block', data: blk, schedule: sch })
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
          schedules={schedules}
          agendaEvents={agendaEvents}
          editMode={editMode}
          weekStartDay={weekStartDay}
          onBackToCalendar={() => setViewMode('calendar')}
          onAddEventForDate={(dateIso) =>
            setEventModal({ open: true, event: null, defaultDate: dateIso })
          }
          onSelectItem={(item) => setDetailItem(item)}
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

      <ScheduleBlockModal
        open={blockModal.open}
        initialSubject={blockModal.subject}
        focusedSlotId={blockModal.focusedSlotId}
        existingSubjects={blockModal.schedule?.subjects || []}
        defaultDayOfWeek={blockModal.defaultDayOfWeek}
        defaultStartMin={blockModal.defaultStartMin}
        scheduleName={blockModal.schedule?.name || ''}
        weekStartDay={weekStartDay}
        onSave={handleSaveSubject}
        onDelete={handleDeleteSubject}
        onClose={() =>
          setBlockModal({
            open: false,
            schedule: null,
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
