import React, { useState, useEffect, useMemo } from 'react';
import { X, Save, Trash2, Pencil, Clock, CalendarDays, Layers, Repeat } from 'lucide-react';
import { isLightColor } from '../utils/constants';
import {
  AGENDA_COLOR_PRESETS,
  ORDINAL_OPTIONS,
  WEEKDAY_LABELS_LONG,
  buildTimeOptions,
  formatEventRecurrenceSummary,
  formatEventTimeLabel,
  formatMinutesTo12h,
  formatScheduleRangeLabel,
  getMonthWeeks,
  getOrderedWeekdays,
  getTodayIso,
  parseIsoDate,
  resolveScheduleRange
} from '../utils/agenda';

const TIME_OPTIONS = buildTimeOptions(30);

function getDefaultMonth() {
  return getTodayIso().slice(0, 7);
}

function getDynamicWeekOptions(ym, weekStartDay = 0) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!m) {
    return [
      { value: 1, label: 'Primera semana' },
      { value: 2, label: 'Segunda semana' },
      { value: 3, label: 'Tercera semana' },
      { value: 4, label: 'Cuarta semana' },
      { value: -1, label: 'Última semana' }
    ];
  }
  const weeks = getMonthWeeks(Number(m[1]), Number(m[2]), weekStartDay);
  return weeks.map((w) => ({
    value: w.index,
    label: w.label
  }));
}

export function SchedulePeriodModal({
  open,
  initialSchedule,
  weekStartDay = 0,
  onSave,
  onDelete,
  onClose
}) {
  const isEditing = Boolean(initialSchedule);
  const todayIso = getTodayIso();
  const todayMonth = todayIso.slice(0, 7);

  const [name, setName] = useState('');
  const [startMode, setStartMode] = useState('date');
  const [startDate, setStartDate] = useState(todayIso);
  const [startWeekMonth, setStartWeekMonth] = useState(todayMonth);
  const [startWeekNum, setStartWeekNum] = useState(1);

  const [endMode, setEndMode] = useState('date');
  const [endDate, setEndDate] = useState(todayIso);
  const [endWeekMonth, setEndWeekMonth] = useState(todayMonth);
  const [endWeekNum, setEndWeekNum] = useState(-1);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(initialSchedule?.name || '');
    setStartMode(initialSchedule?.startMode === 'week' ? 'week' : 'date');
    setStartDate(initialSchedule?.startDate || todayIso);
    setStartWeekMonth(initialSchedule?.startWeek?.month || todayMonth);
    setStartWeekNum(Number(initialSchedule?.startWeek?.week) || 1);

    setEndMode(initialSchedule?.endMode === 'week' ? 'week' : 'date');
    setEndDate(initialSchedule?.endDate || todayIso);
    setEndWeekMonth(initialSchedule?.endWeek?.month || todayMonth);
    setEndWeekNum(
      initialSchedule?.endWeek?.week !== undefined ? Number(initialSchedule.endWeek.week) : -1
    );
    setSaving(false);
    setError('');
  }, [open, initialSchedule, todayIso, todayMonth]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  const startWeeks = useMemo(
    () => getDynamicWeekOptions(startWeekMonth, weekStartDay),
    [startWeekMonth, weekStartDay]
  );
  const endWeeks = useMemo(
    () => getDynamicWeekOptions(endWeekMonth, weekStartDay),
    [endWeekMonth, weekStartDay]
  );

  const draftSchedule = useMemo(
    () => ({
      name: name.trim() || 'Horario',
      startMode,
      startDate,
      startWeek: { month: startWeekMonth, week: Number(startWeekNum) || 1 },
      endMode,
      endDate,
      endWeek: { month: endWeekMonth, week: Number(endWeekNum) || -1 }
    }),
    [name, startMode, startDate, startWeekMonth, startWeekNum, endMode, endDate, endWeekMonth, endWeekNum]
  );

  const resolvedPreview = useMemo(
    () => resolveScheduleRange(draftSchedule, weekStartDay),
    [draftSchedule, weekStartDay]
  );
  const previewLabel = useMemo(() => formatScheduleRangeLabel(draftSchedule), [draftSchedule]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('El nombre del periodo es obligatorio.');
      return;
    }
    if (!resolvedPreview.startDate || !resolvedPreview.endDate) {
      setError('Define correctamente el inicio y fin de vigencia.');
      return;
    }
    if (resolvedPreview.startDate > resolvedPreview.endDate) {
      setError('La fecha de inicio no puede ser posterior a la fecha de fin.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const nowIso = new Date().toISOString();
      await onSave({
        id:
          initialSchedule?.id ||
          `sch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        startMode,
        startDate: startMode === 'date' ? startDate : resolvedPreview.startDate,
        startWeek:
          startMode === 'week'
            ? { month: startWeekMonth, week: Number(startWeekNum) || 1 }
            : null,
        endMode,
        endDate: endMode === 'date' ? endDate : resolvedPreview.endDate,
        endWeek:
          endMode === 'week'
            ? { month: endWeekMonth, week: Number(endWeekNum) || -1 }
            : null,
        blocks: Array.isArray(initialSchedule?.blocks) ? initialSchedule.blocks : [],
        createdAt: initialSchedule?.createdAt || nowIso,
        updatedAt: nowIso
      });
    } catch (err) {
      setError(err.message || 'No se pudo guardar el horario.');
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialSchedule || !onDelete || saving) return;
    setSaving(true);
    setError('');
    try {
      await onDelete(initialSchedule);
    } catch (err) {
      setError(err.message || 'No se pudo eliminar el horario.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isEditing ? 'Editar periodo de horario fijo' : 'Nuevo periodo de horario fijo'}
            </h2>
            <p className="text-[11px] text-[#667788] mt-0.5">
              Define un nombre y su rango de vigencia por semanas o fechas exactas.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 bg-white">
          {error && (
            <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#444444] mb-1">
              Nombre personalizado del horario
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Semestre 2026-1, Vacaciones, Rutina Verano..."
              required
              className="tw-input w-full px-3 py-2 text-sm font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Inicio */}
            <div className="p-3.5 rounded-[5px] border border-[#D5E2E9] bg-[#F7FAFC] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#222222]">Inicio de vigencia</span>
                <div className="tw-segmented">
                  {[
                    { id: 'week', label: 'Semana' },
                    { id: 'date', label: 'Fecha' }
                  ].map((opt, idx) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStartMode(opt.id)}
                      className={`px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                        idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                      } ${startMode === opt.id ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {startMode === 'date' ? (
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                  className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                />
              ) : (
                <div className="space-y-2">
                  <input
                    type="month"
                    value={startWeekMonth}
                    onChange={(e) => setStartWeekMonth(e.target.value)}
                    required
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                  />
                  <select
                    value={startWeekNum}
                    onChange={(e) => setStartWeekNum(Number(e.target.value))}
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                  >
                    {startWeeks.map((w) => (
                      <option key={w.value} value={w.value}>
                        {w.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Fin */}
            <div className="p-3.5 rounded-[5px] border border-[#D5E2E9] bg-[#F7FAFC] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#222222]">Fin de vigencia</span>
                <div className="tw-segmented">
                  {[
                    { id: 'week', label: 'Semana' },
                    { id: 'date', label: 'Fecha' }
                  ].map((opt, idx) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEndMode(opt.id)}
                      className={`px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                        idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                      } ${endMode === opt.id ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {endMode === 'date' ? (
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                  className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                />
              ) : (
                <div className="space-y-2">
                  <input
                    type="month"
                    value={endWeekMonth}
                    onChange={(e) => setEndWeekMonth(e.target.value)}
                    required
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                  />
                  <select
                    value={endWeekNum}
                    onChange={(e) => setEndWeekNum(Number(e.target.value))}
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                  >
                    {endWeeks.map((w) => (
                      <option key={w.value} value={w.value}>
                        {w.label}
                      </option>
                    ))}
                    <option value={-1}>Última semana del mes</option>
                  </select>
                </div>
              )}
            </div>
          </div>

          <div className="p-3 rounded-[4px] border border-[#C6DCE8] bg-[#EDF6FA] text-xs text-[#1A5878]">
            <p className="font-bold">Vista previa de vigencia:</p>
            <p className="mt-0.5">{previewLabel}</p>
            {resolvedPreview.startDate && resolvedPreview.endDate && (
              <p className="text-[11px] opacity-80 mt-0.5">
                Rango efectivo: {resolvedPreview.startDate} al {resolvedPreview.endDate}
              </p>
            )}
            <p className="text-[10px] opacity-75 mt-1">
              Semanas contadas desde {WEEKDAY_LABELS_LONG[weekStartDay] || 'Lunes'}
            </p>
          </div>
        </form>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-between gap-2 shrink-0">
          {isEditing && onDelete ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="tw-btn-danger inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Eliminar periodo</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="tw-btn-secondary px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="tw-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Save size={13} />
              <span>{saving ? 'Guardando...' : 'Guardar periodo'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ScheduleBlockModal({
  open,
  initialBlock,
  defaultDayOfWeek = 0,
  defaultStartMin = 480,
  scheduleName = '',
  weekStartDay = 0,
  onSave,
  onDelete,
  onClose
}) {
  const isEditing = Boolean(initialBlock);
  const orderedDays = useMemo(() => getOrderedWeekdays(weekStartDay), [weekStartDay]);

  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState(0);
  const [startMin, setStartMin] = useState(480);
  const [endMin, setEndMin] = useState(540);
  const [color, setColor] = useState('#0084B4');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle(initialBlock?.title || '');
    setDetails(initialBlock?.details || '');
    setDayOfWeek(
      initialBlock?.dayOfWeek !== undefined ? Number(initialBlock.dayOfWeek) : defaultDayOfWeek
    );
    const s = initialBlock?.startMin !== undefined ? Number(initialBlock.startMin) : defaultStartMin;
    const e =
      initialBlock?.endMin !== undefined
        ? Number(initialBlock.endMin)
        : Math.min(1440, s + 60);
    setStartMin(s);
    setEndMin(e > s ? e : Math.min(1440, s + 30));
    setColor(initialBlock?.color || '#0084B4');
    setSaving(false);
    setError('');
  }, [open, initialBlock, defaultDayOfWeek, defaultStartMin]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('El nombre del bloque es obligatorio.');
      return;
    }
    if (endMin <= startMin) {
      setError('La hora de fin debe ser posterior a la hora de inicio.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave({
        id:
          initialBlock?.id ||
          `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        dayOfWeek: Number(dayOfWeek),
        startMin: Number(startMin),
        endMin: Number(endMin),
        title: trimmed,
        details: details.trim(),
        color
      });
    } catch (err) {
      setError(err.message || 'No se pudo guardar el bloque.');
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialBlock || !onDelete || saving) return;
    setSaving(true);
    try {
      await onDelete(initialBlock);
    } catch (err) {
      setError(err.message || 'No se pudo eliminar el bloque.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isEditing ? 'Editar bloque de horario' : 'Nuevo bloque de horario'}
            </h2>
            {scheduleName && (
              <p className="text-[11px] text-[#667788] mt-0.5">
                Horario: <strong>{scheduleName}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 bg-white">
          {error && (
            <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#444444] mb-1">
              Nombre del bloque / actividad
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Cálculo Integral, Gimnasio, Trabajo..."
              required
              className="tw-input w-full px-3 py-2 text-sm font-medium"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-[#444444] mb-1">Día</label>
              <select
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(Number(e.target.value))}
                className="tw-input w-full px-2.5 py-2 text-xs font-bold"
              >
                {orderedDays.map((d) => (
                  <option key={d.dayOfWeek} value={d.dayOfWeek}>
                    {d.longLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#444444] mb-1">Inicio</label>
              <select
                value={startMin}
                onChange={(e) => {
                  const nextStart = Number(e.target.value);
                  setStartMin(nextStart);
                  if (endMin <= nextStart) {
                    setEndMin(Math.min(1440, nextStart + 60));
                  }
                }}
                className="tw-input w-full px-2.5 py-2 text-xs font-bold"
              >
                {TIME_OPTIONS.filter((o) => o.value < 1440).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#444444] mb-1">Fin</label>
              <select
                value={endMin}
                onChange={(e) => setEndMin(Number(e.target.value))}
                className="tw-input w-full px-2.5 py-2 text-xs font-bold"
              >
                {TIME_OPTIONS.filter((o) => o.value > startMin).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#444444] mb-1">
              Datos (ubicación / notas)
            </label>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Ej. Bloque 14 - Salón 203, profesor, enlaces..."
              className="tw-input w-full px-3 py-2 text-xs"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-[#444444]">Color distintivo</label>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-7 h-7 rounded-[3px] border border-[#CCCCCC] cursor-pointer p-0.5"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {AGENDA_COLOR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  style={{ backgroundColor: preset }}
                  className={`w-6 h-6 rounded-[3px] border cursor-pointer transition-transform ${
                    color.toLowerCase() === preset.toLowerCase()
                      ? 'border-[#111111] scale-110 ring-2 ring-[#4EB1E8]'
                      : 'border-black/20 hover:scale-105'
                  }`}
                  aria-label={`Color ${preset}`}
                />
              ))}
            </div>
          </div>
        </form>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-between gap-2 shrink-0">
          {isEditing && onDelete ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="tw-btn-danger inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Eliminar</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="tw-btn-secondary px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="tw-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Save size={13} />
              <span>{saving ? 'Guardando...' : 'Guardar'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AgendaEventModal({
  open,
  initialEvent,
  defaultDate,
  weekStartDay = 0,
  onSave,
  onDelete,
  onClose
}) {
  const isEditing = Boolean(initialEvent);
  const orderedDays = useMemo(() => getOrderedWeekdays(weekStartDay), [weekStartDay]);
  const baseDate = defaultDate || getTodayIso();
  const baseParsed = parseIsoDate(baseDate) || { year: 2026, month: 12, day: 6 };
  const baseMonth = getDefaultMonth();

  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [color, setColor] = useState('#0084B4');
  const [allDay, setAllDay] = useState(false);
  const [startMin, setStartMin] = useState(600);
  const [endMin, setEndMin] = useState(660);

  const [recMode, setRecMode] = useState('single');
  const [singleDate, setSingleDate] = useState(baseDate);
  const [weeklyDay, setWeeklyDay] = useState(0);
  const [weeklyStartDate, setWeeklyStartDate] = useState(baseDate);
  const [weeklyEndDate, setWeeklyEndDate] = useState(baseDate);
  const [monthlyDayNum, setMonthlyDayNum] = useState(baseParsed.day);
  const [monthlyOrdinal, setMonthlyOrdinal] = useState(1);
  const [monthlyOrdDay, setMonthlyOrdDay] = useState(0);
  const [monthlyPermanent, setMonthlyPermanent] = useState(true);
  const [monthlyStartMonth, setMonthlyStartMonth] = useState(baseMonth);
  const [monthlyEndMonth, setMonthlyEndMonth] = useState(baseMonth);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const dDate = defaultDate || getTodayIso();
    const dParsed = parseIsoDate(dDate) || { year: 2026, month: 12, day: 6 };
    const dMonth = dDate.slice(0, 7);

    setTitle(initialEvent?.title || '');
    setDetails(initialEvent?.details || '');
    setColor(initialEvent?.color || '#0084B4');
    setAllDay(Boolean(initialEvent?.allDay));
    setStartMin(initialEvent?.startMin !== undefined ? Number(initialEvent.startMin) : 600);
    setEndMin(initialEvent?.endMin !== undefined ? Number(initialEvent.endMin) : 660);

    const rec = initialEvent?.recurrence || {};
    const mode = rec.mode || 'single';
    setRecMode(mode);
    setSingleDate(rec.date || dDate);
    setWeeklyDay(rec.dayOfWeek !== undefined ? Number(rec.dayOfWeek) : 0);
    setWeeklyStartDate(rec.startDate || dDate);
    setWeeklyEndDate(rec.endDate || dDate);
    setMonthlyDayNum(rec.dayOfMonth !== undefined ? Number(rec.dayOfMonth) : dParsed.day);
    setMonthlyOrdinal(rec.ordinal !== undefined ? Number(rec.ordinal) : 1);
    setMonthlyOrdDay(rec.dayOfWeek !== undefined ? Number(rec.dayOfWeek) : 0);
    setMonthlyPermanent(rec.permanent !== false);
    setMonthlyStartMonth(rec.startMonth || dMonth);
    setMonthlyEndMonth(rec.endMonth || dMonth);

    setSaving(false);
    setError('');
  }, [open, initialEvent, defaultDate]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      setError('El nombre del evento es obligatorio.');
      return;
    }
    if (!allDay && endMin <= startMin) {
      setError('La hora de fin debe ser posterior a la hora de inicio.');
      return;
    }

    let recurrence;
    if (recMode === 'weekly_range') {
      if (!weeklyStartDate || !weeklyEndDate || weeklyStartDate > weeklyEndDate) {
        setError('Define un rango válido de fechas para la repetición semanal.');
        return;
      }
      recurrence = {
        mode: 'weekly_range',
        dayOfWeek: Number(weeklyDay),
        startDate: weeklyStartDate,
        endDate: weeklyEndDate
      };
    } else if (recMode === 'monthly_day') {
      const d = Math.max(1, Math.min(31, Number(monthlyDayNum) || 1));
      if (!monthlyPermanent && (!monthlyStartMonth || !monthlyEndMonth || monthlyStartMonth > monthlyEndMonth)) {
        setError('Define un rango de meses válido (mm/aaaa a mm/aaaa).');
        return;
      }
      recurrence = {
        mode: 'monthly_day',
        dayOfMonth: d,
        permanent: Boolean(monthlyPermanent),
        startMonth: monthlyPermanent ? '' : monthlyStartMonth,
        endMonth: monthlyPermanent ? '' : monthlyEndMonth
      };
    } else if (recMode === 'monthly_ordinal') {
      if (!monthlyPermanent && (!monthlyStartMonth || !monthlyEndMonth || monthlyStartMonth > monthlyEndMonth)) {
        setError('Define un rango de meses válido (mm/aaaa a mm/aaaa).');
        return;
      }
      recurrence = {
        mode: 'monthly_ordinal',
        ordinal: Number(monthlyOrdinal),
        dayOfWeek: Number(monthlyOrdDay),
        permanent: Boolean(monthlyPermanent),
        startMonth: monthlyPermanent ? '' : monthlyStartMonth,
        endMonth: monthlyPermanent ? '' : monthlyEndMonth
      };
    } else {
      if (!singleDate) {
        setError('Selecciona una fecha específica.');
        return;
      }
      recurrence = {
        mode: 'single',
        date: singleDate
      };
    }

    setSaving(true);
    setError('');
    try {
      const nowIso = new Date().toISOString();
      await onSave({
        id:
          initialEvent?.id ||
          `agev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmed,
        details: details.trim(),
        color,
        allDay: Boolean(allDay),
        startMin: Number(startMin),
        endMin: Number(endMin),
        recurrence,
        createdAt: initialEvent?.createdAt || nowIso,
        updatedAt: nowIso
      });
    } catch (err) {
      setError(err.message || 'No se pudo guardar el evento.');
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialEvent || !onDelete || saving) return;
    setSaving(true);
    try {
      await onDelete(initialEvent);
    } catch (err) {
      setError(err.message || 'No se pudo eliminar el evento.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isEditing ? 'Editar evento de agenda' : 'Añadir evento de agenda'}
            </h2>
            <p className="text-[11px] text-[#667788] mt-0.5">
              Configura horario o todo el día y su regla de repetición.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 bg-white">
          {error && (
            <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#444444] mb-1">
              Nombre del evento
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Cita médica, Pago de servicios, Reunión..."
              required
              className="tw-input w-full px-3 py-2 text-sm font-medium"
            />
          </div>

          {/* Horario o Todo el día */}
          <div className="p-3.5 rounded-[5px] border border-[#D5E2E9] bg-[#F7FAFC] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  className="w-4 h-4 accent-[#0084B4] rounded cursor-pointer"
                />
                <span className="text-xs font-bold text-[#222222]">Todo el día</span>
              </label>

              <div className="flex items-center gap-1.5">
                {AGENDA_COLOR_PRESETS.slice(0, 6).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setColor(preset)}
                    style={{ backgroundColor: preset }}
                    className={`w-5 h-5 rounded-[3px] border cursor-pointer ${
                      color.toLowerCase() === preset.toLowerCase()
                        ? 'border-[#111111] ring-2 ring-[#4EB1E8]'
                        : 'border-black/20'
                    }`}
                    aria-label={`Color ${preset}`}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-6 h-6 rounded-[3px] border border-[#CCCCCC] cursor-pointer p-0.5"
                />
              </div>
            </div>

            {!allDay && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">
                    Hora de inicio
                  </label>
                  <select
                    value={startMin}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setStartMin(next);
                      if (endMin <= next) setEndMin(Math.min(1440, next + 60));
                    }}
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                  >
                    {TIME_OPTIONS.filter((o) => o.value < 1440).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">
                    Hora de fin
                  </label>
                  <select
                    value={endMin}
                    onChange={(e) => setEndMin(Number(e.target.value))}
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                  >
                    {TIME_OPTIONS.filter((o) => o.value > startMin).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 4 Modos de Recurrencia */}
          <div className="p-3.5 rounded-[5px] border border-[#D5E2E9] bg-[#FAFCFD] space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#222222] mb-1.5">
                Modo de repetición
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {[
                  { id: 'single', label: '1. Evento único (fecha específica)' },
                  { id: 'weekly_range', label: '2. Periodo concreto semanal' },
                  { id: 'monthly_day', label: '3. Mensual por día exacto' },
                  { id: 'monthly_ordinal', label: '4. Mensual por posición ordinal' }
                ].map((opt) => {
                  const active = recMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRecMode(opt.id)}
                      className={`px-2.5 py-2 rounded-[4px] border text-left text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'tw-seg-btn-active border-[#0573B0]'
                          : 'tw-btn-secondary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {recMode === 'single' && (
              <div>
                <label className="block text-[11px] font-bold text-[#555555] mb-1">
                  Fecha específica
                </label>
                <input
                  type="date"
                  value={singleDate}
                  onChange={(e) => setSingleDate(e.target.value)}
                  required
                  className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                />
              </div>
            )}

            {recMode === 'weekly_range' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">
                    Día semanal
                  </label>
                  <select
                    value={weeklyDay}
                    onChange={(e) => setWeeklyDay(Number(e.target.value))}
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                  >
                    {orderedDays.map((d) => (
                      <option key={d.dayOfWeek} value={d.dayOfWeek}>
                        {d.longLabel}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">
                    Desde fecha
                  </label>
                  <input
                    type="date"
                    value={weeklyStartDate}
                    onChange={(e) => setWeeklyStartDate(e.target.value)}
                    required
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#555555] mb-1">
                    Hasta fecha
                  </label>
                  <input
                    type="date"
                    value={weeklyEndDate}
                    onChange={(e) => setWeeklyEndDate(e.target.value)}
                    required
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                  />
                </div>
              </div>
            )}

            {(recMode === 'monthly_day' || recMode === 'monthly_ordinal') && (
              <div className="space-y-2.5">
                {recMode === 'monthly_day' ? (
                  <div>
                    <label className="block text-[11px] font-bold text-[#555555] mb-1">
                      Día [N] de cada mes (1–31)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={monthlyDayNum}
                      onChange={(e) => setMonthlyDayNum(e.target.value)}
                      required
                      className="tw-input w-32 px-2.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[#555555] mb-1">
                        Posición ordinal
                      </label>
                      <select
                        value={monthlyOrdinal}
                        onChange={(e) => setMonthlyOrdinal(Number(e.target.value))}
                        className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                      >
                        {ORDINAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#555555] mb-1">
                        Día de la semana
                      </label>
                      <select
                        value={monthlyOrdDay}
                        onChange={(e) => setMonthlyOrdDay(Number(e.target.value))}
                        className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                      >
                        {orderedDays.map((d) => (
                          <option key={d.dayOfWeek} value={d.dayOfWeek}>
                            {d.longLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="pt-1 border-t border-[#E4EDF2] space-y-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={monthlyPermanent}
                      onChange={(e) => setMonthlyPermanent(e.target.checked)}
                      className="w-4 h-4 accent-[#0084B4] rounded cursor-pointer"
                    />
                    <span className="text-xs font-bold text-[#222222]">
                      Permanente (sin fecha límite)
                    </span>
                  </label>

                  {!monthlyPermanent && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">
                          Desde (mm/aaaa)
                        </label>
                        <input
                          type="month"
                          value={monthlyStartMonth}
                          onChange={(e) => setMonthlyStartMonth(e.target.value)}
                          required
                          className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#555555] mb-1">
                          Hasta (mm/aaaa)
                        </label>
                        <input
                          type="month"
                          value={monthlyEndMonth}
                          onChange={(e) => setMonthlyEndMonth(e.target.value)}
                          required
                          className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-bold text-[#444444] mb-1">
              Descripción / datos (opcional)
            </label>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Ubicación, recordatorios o notas del evento..."
              className="tw-input w-full px-3 py-2 text-xs"
            />
          </div>
        </form>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-between gap-2 shrink-0">
          {isEditing && onDelete ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="tw-btn-danger inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Eliminar</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="tw-btn-secondary px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSubmit}
              className="tw-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Save size={13} />
              <span>{saving ? 'Guardando...' : 'Guardar evento'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AgendaItemDetailModal({
  item, // { kind: 'block' | 'event', data, schedule? }
  editMode = false,
  onEditEvent,
  onDeleteEvent,
  onClose
}) {
  useEffect(() => {
    if (!item) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  if (!item) return null;

  const isBlock = item.kind === 'block';
  const entry = item.data;
  const schedule = item.schedule;
  const color = entry?.color || '#0084B4';
  const light = isLightColor(color);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-md w-full flex flex-col overflow-hidden">
        <div
          className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-black/15"
          style={{
            backgroundColor: color,
            color: light ? '#1F2428' : '#FFFFFF'
          }}
        >
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-85">
              {isBlock ? 'Bloque de horario fijo' : 'Evento de agenda'}
            </p>
            <h2 className="text-[16px] font-bold truncate">{entry.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-[4px] bg-black/15 hover:bg-black/25 transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            <X size={17} />
          </button>
        </div>

        <div className="p-5 space-y-3 bg-white text-xs text-[#333333]">
          {isBlock ? (
            <>
              <div className="flex items-center gap-2 text-[#445566]">
                <Clock size={14} className="text-[#0084B4] shrink-0" />
                <span>
                  <strong>{WEEKDAY_LABELS_LONG[Number(entry.dayOfWeek)] || 'Día'}</strong> ·{' '}
                  {formatMinutesTo12h(entry.startMin)} – {formatMinutesTo12h(entry.endMin)}
                </span>
              </div>
              {schedule && (
                <div className="p-3 rounded-[4px] border border-[#D5E2E9] bg-[#F4FAFD] space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-[#00668C]">
                    <Layers size={13} />
                    <span>Pestaña de horario: {schedule.name}</span>
                  </div>
                  <p className="text-[11px] text-[#556677]">
                    {formatScheduleRangeLabel(schedule)}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-[#445566]">
                <CalendarDays size={14} className="text-[#0084B4] shrink-0" />
                <span className="font-bold">{formatEventTimeLabel(entry)}</span>
              </div>
              <div className="flex items-center gap-2 text-[#445566]">
                <Repeat size={14} className="text-[#0084B4] shrink-0" />
                <span>{formatEventRecurrenceSummary(entry)}</span>
              </div>
            </>
          )}

          <div className="pt-2 border-t border-[#E6EFF3]">
            <p className="text-[11px] font-bold text-[#667788] uppercase tracking-wider mb-1">
              Datos / Descripción
            </p>
            <p className="text-xs leading-relaxed text-[#333333] whitespace-pre-wrap">
              {entry.details || 'Sin notas adicionales.'}
            </p>
          </div>
        </div>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-between gap-2 shrink-0">
          {!isBlock && editMode ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onEditEvent(entry)}
                className="tw-btn-secondary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Pencil size={12} />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteEvent(entry)}
                className="tw-btn-danger inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold cursor-pointer"
              >
                <Trash2 size={12} />
                <span>Eliminar</span>
              </button>
            </div>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="tw-btn-primary px-4 py-1.5 text-xs font-bold cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
