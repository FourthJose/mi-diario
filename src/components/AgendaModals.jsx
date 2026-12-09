import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Save,
  Trash2,
  Pencil,
  Clock,
  CalendarDays,
  CalendarX2,
  Check,
  Layers,
  Repeat,
  Plus,
  MapPin,
  Users,
  ArrowLeftRight,
  CalendarRange
} from 'lucide-react';
import { isLightColor } from '../utils/constants';
import { requestAgendaNotificationPermission } from '../utils/notificationBridge';
import {
  AGENDA_COLOR_PRESETS,
  DEFAULT_OPERATING_DAYS,
  DEFAULT_OPERATING_END_MIN,
  DEFAULT_OPERATING_START_MIN,
  MAX_SCHEDULE_VARIANTS,
  ORDINAL_OPTIONS,
  WEEKDAY_LABELS_LONG,
  buildTimeOptions,
  daysBetweenIso,
  formatAlternationSummary,
  formatEventRecurrenceSummary,
  formatEventTimeLabel,
  formatFullDateSpanish,
  formatGroupTag,
  formatIsoDdMmYyyy,
  formatMinutesTo12h,
  formatRoomTag,
  formatScheduleRangeLabel,
  getMonthWeeks,
  getOrderedWeekdays,
  getScheduleFreePeriods,
  getScheduleOperatingConfig,
  getSchedulePeriodWeeks,
  getTodayIso,
  normalizeWeekStart,
  parseIsoDate,
  resolveScheduleRange,
  shiftIsoDate
} from '../utils/agenda';

const TIME_OPTIONS = buildTimeOptions(30);

export function NotificationBellIcon({
  enabled = false,
  size = 15,
  filled = false,
  className = ''
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
    >
      <path
        d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"
        fill={enabled && filled ? 'currentColor' : 'none'}
        fillOpacity={enabled && filled ? 0.22 : 0}
      />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      {!enabled && (
        <>
          <line x1="3" y1="3" x2="21" y2="21" stroke="white" strokeWidth="3.6" opacity="0.45" />
          <line x1="3" y1="3" x2="21" y2="21" stroke="currentColor" strokeWidth="2.1" />
        </>
      )}
    </svg>
  );
}

function NotificationToggleRow({ enabled, onToggle, label, hint }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`w-full text-left px-3 py-2.5 rounded-[5px] border flex items-center justify-between gap-3 transition-colors cursor-pointer ${
        enabled
          ? 'border-[#7CBCD8] bg-[#EEF8FD] hover:bg-[#E4F4FC]'
          : 'border-[#D5E2E9] bg-[#F7FAFC] hover:bg-[#EFF5F8]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-8 h-8 rounded-[4px] border flex items-center justify-center shrink-0 ${
            enabled
              ? 'bg-gradient-to-b from-[#55CEF7] to-[#0284BA] border-[#056DA1] text-white shadow-xs'
              : 'bg-white border-[#C5D3DC] text-[#778899]'
          }`}
        >
          <NotificationBellIcon enabled={enabled} size={16} filled />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#222222] leading-tight">
            {label} · {enabled ? 'Activadas' : 'Desactivadas'}
          </p>
          <p className="text-[11px] text-[#556677] leading-snug mt-0.5">{hint}</p>
        </div>
      </div>
    </button>
  );
}

function getDefaultMonth() {
  return getTodayIso().slice(0, 7);
}

function capitalizeFirst(str) {
  const s = String(str || '');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function getDynamicWeekOptions(ym, weekStartDay = 0) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  if (!m) {
    return [
      { value: 1, label: 'Primera semana' },
      { value: 2, label: 'Segunda semana' },
      { value: 3, label: 'Tercera semana' },
      { value: 4, label: 'Cuarta semana' }
    ];
  }
  const weeks = getMonthWeeks(Number(m[1]), Number(m[2]), weekStartDay);
  return weeks.map((w) => ({
    value: w.index,
    label: capitalizeFirst(w.label)
  }));
}

function resolveSelectableWeek(rawWeek, weekOptions, fallbackToLast = false) {
  if (!Array.isArray(weekOptions) || weekOptions.length === 0) return 1;
  const lastVal = weekOptions[weekOptions.length - 1].value;
  const n = Number(rawWeek);
  if (n === -1) return lastVal;
  if (!Number.isFinite(n) || n < 1) {
    return fallbackToLast ? lastVal : weekOptions[0].value;
  }
  return Math.min(Math.floor(n), lastVal);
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
  const [endWeekNum, setEndWeekNum] = useState(() => {
    const opts = getDynamicWeekOptions(todayMonth, weekStartDay);
    return opts[opts.length - 1]?.value || 1;
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Vigencia operativa (horas y días de operación)
  const [operatingStartMin, setOperatingStartMin] = useState(DEFAULT_OPERATING_START_MIN);
  const [operatingEndMin, setOperatingEndMin] = useState(DEFAULT_OPERATING_END_MIN);
  const [operatingDays, setOperatingDays] = useState(DEFAULT_OPERATING_DAYS);

  // Periodos libres nombrados (descansos / festivos)
  const [freePeriods, setFreePeriods] = useState([]);
  const [newFreeName, setNewFreeName] = useState('');
  const [newFreeStart, setNewFreeStart] = useState(todayIso);
  const [newFreeEnd, setNewFreeEnd] = useState(todayIso);
  const [freeFormError, setFreeFormError] = useState('');

  const orderedDays = useMemo(() => getOrderedWeekdays(weekStartDay), [weekStartDay]);

  useEffect(() => {
    if (!open) return;
    const initStartMonth = initialSchedule?.startWeek?.month || todayMonth;
    const initEndMonth = initialSchedule?.endWeek?.month || todayMonth;
    const initStartOpts = getDynamicWeekOptions(initStartMonth, weekStartDay);
    const initEndOpts = getDynamicWeekOptions(initEndMonth, weekStartDay);

    setName(initialSchedule?.name || '');
    setStartMode(initialSchedule?.startMode === 'week' ? 'week' : 'date');
    setStartDate(initialSchedule?.startDate || todayIso);
    setStartWeekMonth(initStartMonth);
    setStartWeekNum(
      resolveSelectableWeek(initialSchedule?.startWeek?.week, initStartOpts, false)
    );

    setEndMode(initialSchedule?.endMode === 'week' ? 'week' : 'date');
    setEndDate(initialSchedule?.endDate || todayIso);
    setEndWeekMonth(initEndMonth);
    setEndWeekNum(
      resolveSelectableWeek(
        initialSchedule?.endWeek?.week !== undefined ? initialSchedule.endWeek.week : -1,
        initEndOpts,
        true
      )
    );

    const opCfg = getScheduleOperatingConfig(initialSchedule);
    setOperatingStartMin(opCfg.startMin);
    setOperatingEndMin(opCfg.endMin);
    setOperatingDays(opCfg.days);

    setFreePeriods(getScheduleFreePeriods(initialSchedule));
    setNewFreeName('');
    setNewFreeStart(initialSchedule?.startDate || todayIso);
    setNewFreeEnd(initialSchedule?.startDate || todayIso);
    setFreeFormError('');

    setSaving(false);
    setError('');
  }, [open, initialSchedule, todayIso, todayMonth, weekStartDay]);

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

  const effectiveStartWeekNum = resolveSelectableWeek(startWeekNum, startWeeks, false);
  const effectiveEndWeekNum = resolveSelectableWeek(endWeekNum, endWeeks, true);

  const draftSchedule = useMemo(
    () => ({
      name: name.trim() || 'Horario',
      startMode,
      startDate,
      startWeek: { month: startWeekMonth, week: effectiveStartWeekNum },
      endMode,
      endDate,
      endWeek: { month: endWeekMonth, week: effectiveEndWeekNum }
    }),
    [
      name,
      startMode,
      startDate,
      startWeekMonth,
      effectiveStartWeekNum,
      endMode,
      endDate,
      endWeekMonth,
      effectiveEndWeekNum
    ]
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
    if (operatingStartMin >= operatingEndMin) {
      setError('La hora máxima de operación debe ser posterior a la hora mínima.');
      return;
    }
    if (!Array.isArray(operatingDays) || operatingDays.length === 0) {
      setError('Selecciona al menos un día de operación para el horario.');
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
            ? { month: startWeekMonth, week: effectiveStartWeekNum }
            : null,
        endMode,
        endDate: endMode === 'date' ? endDate : resolvedPreview.endDate,
        endWeek:
          endMode === 'week'
            ? { month: endWeekMonth, week: effectiveEndWeekNum }
            : null,
        operatingStartMin: Number(operatingStartMin),
        operatingEndMin: Number(operatingEndMin),
        operatingDays: [...operatingDays].sort((a, b) => a - b),
        freePeriods: freePeriods.map((fp) => ({
          id: fp.id,
          name: fp.name,
          startDate: fp.startDate,
          endDate: fp.endDate
        })),
        variants: Array.isArray(initialSchedule?.variants) ? initialSchedule.variants : [],
        activeVariantId: initialSchedule?.activeVariantId || '',
        subjects: Array.isArray(initialSchedule?.subjects) ? initialSchedule.subjects : [],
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
                    onChange={(e) => {
                      const nextMonth = e.target.value;
                      setStartWeekMonth(nextMonth);
                      const nextOpts = getDynamicWeekOptions(nextMonth, weekStartDay);
                      setStartWeekNum((prev) => resolveSelectableWeek(prev, nextOpts, false));
                    }}
                    required
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                  />
                  <select
                    value={effectiveStartWeekNum}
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
                    onChange={(e) => {
                      const nextMonth = e.target.value;
                      setEndWeekMonth(nextMonth);
                      const prevLastVal = endWeeks[endWeeks.length - 1]?.value;
                      const wasLastWeek = effectiveEndWeekNum === prevLastVal;
                      const nextOpts = getDynamicWeekOptions(nextMonth, weekStartDay);
                      setEndWeekNum((prev) =>
                        wasLastWeek
                          ? nextOpts[nextOpts.length - 1]?.value || 1
                          : resolveSelectableWeek(prev, nextOpts, true)
                      );
                    }}
                    required
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-medium"
                  />
                  <select
                    value={effectiveEndWeekNum}
                    onChange={(e) => setEndWeekNum(Number(e.target.value))}
                    className="tw-input w-full px-2.5 py-1.5 text-xs font-bold"
                  >
                    {endWeeks.map((w) => (
                      <option key={w.value} value={w.value}>
                        {w.label}
                      </option>
                    ))}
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

          {/* Vigencia operativa (horas y días) */}
          <div className="p-3.5 rounded-[5px] border border-[#D5E2E9] bg-[#F7FAFC] space-y-3">
            <div>
              <p className="text-xs font-bold text-[#222222]">Vigencia operativa del horario</p>
              <p className="text-[11px] text-[#667788] mt-0.5">
                Define las horas visibles y qué días de la semana opera el horario.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold text-[#556677] mb-1">
                  Hora mínima
                </label>
                <select
                  value={operatingStartMin}
                  onChange={(e) => {
                    const nextStart = Number(e.target.value);
                    setOperatingStartMin(nextStart);
                    if (operatingEndMin <= nextStart) {
                      setOperatingEndMin(Math.min(1440, nextStart + 60));
                    }
                  }}
                  className="tw-input w-full px-2.5 py-1.5 text-xs font-bold bg-white"
                >
                  {TIME_OPTIONS.filter((o) => o.value <= 1380).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#556677] mb-1">
                  Hora máxima
                </label>
                <select
                  value={operatingEndMin}
                  onChange={(e) => setOperatingEndMin(Number(e.target.value))}
                  className="tw-input w-full px-2.5 py-1.5 text-xs font-bold bg-white"
                >
                  {TIME_OPTIONS.filter((o) => o.value >= operatingStartMin + 60).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#556677] mb-1">
                Días de operación ({operatingDays.length})
              </label>
              <div className="flex flex-wrap gap-1.5">
                {orderedDays.map((d) => {
                  const activeDay = operatingDays.includes(d.dayOfWeek);
                  return (
                    <button
                      key={d.dayOfWeek}
                      type="button"
                      onClick={() => {
                        setOperatingDays((prev) => {
                          if (prev.includes(d.dayOfWeek)) {
                            if (prev.length <= 1) return prev;
                            return prev.filter((x) => x !== d.dayOfWeek);
                          }
                          return [...prev, d.dayOfWeek].sort((a, b) => a - b);
                        });
                      }}
                      className={`px-2.5 py-1 rounded-[4px] border text-[11px] font-bold transition-colors cursor-pointer ${
                        activeDay
                          ? 'bg-[#0084B4] text-white border-[#056DA1]'
                          : 'tw-btn-secondary opacity-75'
                      }`}
                    >
                      {d.longLabel.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Periodos libres / días de descanso */}
          <div className="p-3.5 rounded-[5px] border border-[#D5E2E9] bg-[#F7FAFC] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#222222]">
                  Días libres y periodos de descanso ({freePeriods.length})
                </p>
                <p className="text-[11px] text-[#667788]">
                  Durante estas fechas no habrá clases ni notificaciones de asignaturas.
                </p>
              </div>
            </div>

            {freePeriods.length > 0 && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {freePeriods.map((fp) => (
                  <div
                    key={fp.id}
                    className="px-2.5 py-2 rounded-[4px] border border-[#E5CE82] bg-[#FFFDF4] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#5C4305] truncate">{fp.name}</p>
                      <p className="text-[11px] text-[#7A5908]">
                        {fp.startDate === fp.endDate
                          ? formatIsoDdMmYyyy(fp.startDate)
                          : `${formatIsoDdMmYyyy(fp.startDate)} al ${formatIsoDdMmYyyy(fp.endDate)}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setFreePeriods((prev) => prev.filter((item) => item.id !== fp.id))
                      }
                      className="p-1 rounded-[3px] border border-[#E0B4B4] bg-[#FDF2F2] text-[#9F3A38] hover:bg-[#FBE4E4] cursor-pointer shrink-0"
                      title="Quitar periodo libre"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="p-2.5 rounded-[4px] border border-[#D5E2E9] bg-white space-y-2">
              {freeFormError && (
                <p className="text-[11px] font-bold text-[#9F3A38]">{freeFormError}</p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-[10px] font-bold text-[#556677] mb-0.5">
                    Nombre / motivo
                  </label>
                  <input
                    type="text"
                    value={newFreeName}
                    onChange={(e) => {
                      setNewFreeName(e.target.value);
                      setFreeFormError('');
                    }}
                    placeholder="Ej. Semana Santa, Festivo..."
                    className="tw-input w-full px-2 py-1.5 text-xs bg-white"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[10px] font-bold text-[#556677] mb-0.5">
                    Desde
                  </label>
                  <input
                    type="date"
                    value={newFreeStart}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewFreeStart(val);
                      if (newFreeEnd < val) setNewFreeEnd(val);
                      setFreeFormError('');
                    }}
                    className="tw-input w-full px-2 py-1.5 text-xs bg-white"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[10px] font-bold text-[#556677] mb-0.5">
                    Hasta
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={newFreeEnd}
                      onChange={(e) => {
                        setNewFreeEnd(e.target.value);
                        setFreeFormError('');
                      }}
                      className="tw-input flex-1 min-w-0 px-2 py-1.5 text-xs bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const cleanName = newFreeName.trim();
                        if (!cleanName) {
                          setFreeFormError('Escribe un nombre para el descanso.');
                          return;
                        }
                        if (!parseIsoDate(newFreeStart) || !parseIsoDate(newFreeEnd)) {
                          setFreeFormError('Elige fechas válidas.');
                          return;
                        }
                        if (newFreeStart > newFreeEnd) {
                          setFreeFormError('La fecha final debe ser igual o posterior.');
                          return;
                        }
                        const created = {
                          id: `fp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                          name: cleanName,
                          startDate: newFreeStart,
                          endDate: newFreeEnd
                        };
                        setFreePeriods((prev) =>
                          [...prev, created].sort(
                            (a, b) =>
                              a.startDate.localeCompare(b.startDate) ||
                              a.endDate.localeCompare(b.endDate)
                          )
                        );
                        setNewFreeName('');
                        setFreeFormError('');
                      }}
                      className="tw-btn-secondary px-2.5 py-1.5 text-xs font-bold shrink-0 cursor-pointer"
                      title="Agregar periodo de descanso"
                    >
                      + Añadir
                    </button>
                  </div>
                </div>
              </div>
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

export function ScheduleFreePeriodsModal({ open, schedule, onClose }) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open || !schedule) return null;
  const freePeriods = getScheduleFreePeriods(schedule);
  const todayIso = getTodayIso();

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-md w-full max-h-[85vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[15px] font-bold text-[#222222] flex items-center gap-1.5">
              <CalendarX2 size={16} className="text-[#B07D12]" />
              <span>Días libres y descansos</span>
            </h2>
            <p className="text-[11px] text-[#667788] mt-0.5">{schedule.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 bg-white space-y-2.5">
          {freePeriods.length === 0 ? (
            <div className="p-6 text-center rounded-[5px] border border-[#DCE7EE] bg-[#F7FAFC]">
              <p className="text-xs font-bold text-[#445566]">
                No hay periodos libres configurados para este horario.
              </p>
            </div>
          ) : (
            freePeriods.map((fp) => {
              const isCurrent = todayIso >= fp.startDate && todayIso <= fp.endDate;
              const isFuture = todayIso < fp.startDate;
              const spanDays = Math.max(1, daysBetweenIso(fp.startDate, fp.endDate) + 1);
              return (
                <div
                  key={fp.id}
                  className={`p-3 rounded-[5px] border space-y-1 ${
                    isCurrent
                      ? 'border-[#E5CE82] bg-[#FFF8DF]'
                      : 'border-[#D5E2E9] bg-[#F9FCFE]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#222222] truncate">{fp.name}</p>
                    <span
                      className={`px-2 py-0.5 rounded-[3px] text-[10px] font-bold border shrink-0 ${
                        isCurrent
                          ? 'bg-[#FFEBA8] border-[#DFC163] text-[#6E4F06]'
                          : isFuture
                          ? 'bg-[#E7F6FD] border-[#9ACCE3] text-[#05638F]'
                          : 'bg-[#EEF3F6] border-[#CBD6DD] text-[#667788]'
                      }`}
                    >
                      {isCurrent ? 'En curso' : isFuture ? 'Próximo' : 'Finalizado'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#556677]">
                    {fp.startDate === fp.endDate
                      ? formatFullDateSpanish(fp.startDate)
                      : `Del ${formatFullDateSpanish(fp.startDate)} al ${formatFullDateSpanish(fp.endDate)}`}{' '}
                    · {spanDays} {spanDays === 1 ? 'día' : 'días'}
                  </p>
                </div>
              );
            })
          )}
        </div>

        <div className="tw-modal-footer px-5 py-3 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="tw-btn-secondary px-4 py-1.5 text-xs font-bold cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

export function ScheduleVariantModal({
  open,
  mode = 'create', // 'create' | 'rename'
  schedule = null,
  initialVariant = null,
  sourceVariantName = '',
  onSave,
  onClose
}) {
  const isRename = mode === 'rename';
  const existingVariantsCount = Array.isArray(schedule?.variants) ? schedule.variants.length : 0;
  const needsBaseVariantName = !isRename && existingVariantsCount <= 1;

  const [name, setName] = useState('');
  const [baseName, setBaseName] = useState('Principal');
  const [copyFromCurrent, setCopyFromCurrent] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (isRename && initialVariant) {
      setName(initialVariant.name || '');
    } else {
      const nextIndex = existingVariantsCount <= 1 ? 2 : existingVariantsCount + 1;
      setName(`Variante ${nextIndex}`);
    }
    setBaseName('Principal');
    setCopyFromCurrent(true);
    setSaving(false);
    setError('');
  }, [open, isRename, initialVariant, existingVariantsCount]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open || !schedule) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('El nombre de la variante es obligatorio.');
      return;
    }
    if (!isRename && existingVariantsCount >= MAX_SCHEDULE_VARIANTS) {
      setError(`Solo puedes tener hasta ${MAX_SCHEDULE_VARIANTS} variantes en un mismo horario.`);
      return;
    }
    if (needsBaseVariantName && !baseName.trim()) {
      setError('Define un nombre para la variante actual (ej. Principal).');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave({
        mode,
        variantId: initialVariant?.id || null,
        name: trimmed,
        baseName: baseName.trim() || 'Principal',
        copyFromCurrent
      });
    } catch (err) {
      setError(err.message || 'No se pudo guardar la variante.');
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-md w-full flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isRename ? 'Renombrar variante' : 'Nueva variante de horario'}
            </h2>
            <p className="text-[11px] text-[#667788] mt-0.5">
              Horario: <strong>{schedule.name}</strong> (máx. {MAX_SCHEDULE_VARIANTS} variantes)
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

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 bg-white">
          {error && (
            <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
              {error}
            </div>
          )}

          {needsBaseVariantName && (
            <div>
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Nombre para el horario actual (variante 1)
              </label>
              <input
                type="text"
                value={baseName}
                onChange={(e) => setBaseName(e.target.value)}
                placeholder="Ej. Principal, Opción A..."
                required
                className="tw-input w-full px-3 py-2 text-sm font-medium"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#444444] mb-1">
              {isRename ? 'Nuevo nombre de la variante' : 'Nombre de la nueva variante'}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Opción B, Mañana, Plan alterno..."
              required
              autoFocus
              className="tw-input w-full px-3 py-2 text-sm font-medium"
            />
          </div>

          {!isRename && (
            <label className="flex items-start gap-2 p-2.5 rounded-[4px] border border-[#D5E2E9] bg-[#F7FAFC] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={copyFromCurrent}
                onChange={(e) => setCopyFromCurrent(e.target.checked)}
                className="w-4 h-4 accent-[#0084B4] rounded mt-0.5 cursor-pointer"
              />
              <span className="text-xs text-[#333333]">
                <strong className="block">Copiar asignaturas de {sourceVariantName || 'este horario'}</strong>
                <span className="text-[11px] text-[#667788]">
                  Si lo desmarcas, la nueva variante empezará vacía.
                </span>
              </span>
            </label>
          )}
        </form>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-end gap-2 shrink-0">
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
            <span>{saving ? 'Guardando...' : isRename ? 'Guardar nombre' : 'Crear variante'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

const WEEKDAY_SHORT_CAP = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTH_SHORT_TEXT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function cloneSideData(src = {}, fallbackDay = 0, fallbackStart = 480) {
  const sMin = Number.isFinite(Number(src.startMin)) ? Number(src.startMin) : fallbackStart;
  const eMin =
    Number(src.endMin) > sMin ? Number(src.endMin) : Math.min(1440, sMin + 60);
  return {
    dayOfWeek: Math.max(0, Math.min(6, Number(src.dayOfWeek ?? fallbackDay) || 0)),
    startMin: sMin,
    endMin: eMin,
    room: String(src.room || '')
  };
}

function createNewSlot(
  dayOfWeek = 0,
  startMin = 480,
  room = '',
  suffix = '',
  maxEndMin = 1440
) {
  const sMin = Number.isFinite(Number(startMin)) ? Number(startMin) : 480;
  const ceiling = Math.max(sMin + 30, Number(maxEndMin) || 1440);
  const desiredEnd = Math.min(ceiling, sMin + 60);
  const primary = cloneSideData({ dayOfWeek, startMin: sMin, endMin: desiredEnd, room });
  return {
    id: `slt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}${suffix}`,
    ...primary,
    alternationEnabled: false,
    alternationMode: 'interleaved',
    primaryEmpty: false,
    secondaryEmpty: false,
    secondary: { ...primary },
    overrideWeeks: []
  };
}

export function ScheduleBlockModal({
  open,
  initialSubject = null,
  focusedSlotId = null,
  existingSubjects = [],
  defaultDayOfWeek = 0,
  defaultStartMin = 480,
  schedule = null,
  scheduleName = '',
  variantName = '',
  weekStartDay = 0,
  onSave,
  onDelete,
  onClose
}) {
  const isEditingSubject = Boolean(initialSubject);
  const opConfig = useMemo(() => getScheduleOperatingConfig(schedule), [schedule]);
  const opDays = opConfig.days;
  const opStartMin = opConfig.startMin;
  const opEndMin = opConfig.endMin;

  const orderedDays = useMemo(() => {
    const all = getOrderedWeekdays(weekStartDay);
    const inOp = all.filter((d) => opDays.includes(d.dayOfWeek));
    return inOp.length > 0 ? inOp : all;
  }, [weekStartDay, opDays]);

  const opStartTimeOptions = useMemo(
    () => TIME_OPTIONS.filter((o) => o.value >= opStartMin && o.value <= opEndMin - 30),
    [opStartMin, opEndMin]
  );

  const getOpEndTimeOptions = (startVal) =>
    TIME_OPTIONS.filter((o) => o.value > Number(startVal) && o.value <= opEndMin);

  const safeDefaultDay = useMemo(
    () => (opDays.includes(defaultDayOfWeek) ? defaultDayOfWeek : (orderedDays[0]?.dayOfWeek ?? 0)),
    [opDays, defaultDayOfWeek, orderedDays]
  );

  const safeDefaultStartMin = useMemo(() => {
    const maxStart = Math.max(opStartMin, opEndMin - 30);
    const raw = Number.isFinite(Number(defaultStartMin)) ? Number(defaultStartMin) : opStartMin;
    return Math.max(opStartMin, Math.min(maxStart, raw));
  }, [opStartMin, opEndMin, defaultStartMin]);

  const periodWeeks = useMemo(
    () => getSchedulePeriodWeeks(schedule, weekStartDay),
    [schedule, weekStartDay]
  );

  const [selectedExistingId, setSelectedExistingId] = useState('');
  const [title, setTitle] = useState('');
  const [shortTitle, setShortTitle] = useState('');
  const [group, setGroup] = useState('');
  const [details, setDetails] = useState('');
  const [color, setColor] = useState('#0084B4');
  const [notifyEnabled, setNotifyEnabled] = useState(false);
  const [slots, setSlots] = useState([]);
  const [highlightSlotId, setHighlightSlotId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const mapSlotToState = (sl, idx) => {
      const primary = cloneSideData(sl, safeDefaultDay, safeDefaultStartMin);
      const hasAlt = Boolean(sl?.alternation && (sl.alternation.secondary || sl.alternation.secondaryEmpty));
      const pEmpty = Boolean(hasAlt && sl?.alternation?.primaryEmpty);
      const sEmpty = Boolean(hasAlt && sl?.alternation?.secondaryEmpty) && !pEmpty;
      const secondary = hasAlt && sl.alternation.secondary
        ? cloneSideData(sl.alternation.secondary, primary.dayOfWeek, primary.startMin)
        : { ...primary };
      return {
        id: String(sl.id || `slt-${idx}`),
        ...primary,
        alternationEnabled: hasAlt,
        alternationMode: sl?.alternation?.mode || 'interleaved',
        primaryEmpty: pEmpty,
        secondaryEmpty: sEmpty,
        secondary,
        overrideWeeks: Array.isArray(sl?.alternation?.overrideWeeks)
          ? [...sl.alternation.overrideWeeks]
          : []
      };
    };

    if (initialSubject) {
      setSelectedExistingId('');
      setTitle(initialSubject.title || '');
      setShortTitle(initialSubject.shortTitle || '');
      setGroup(initialSubject.group || '');
      setDetails(initialSubject.details || '');
      setColor(initialSubject.color || '#0084B4');
      setNotifyEnabled(Boolean(initialSubject.notifyEnabled));
      const clonedSlots =
        Array.isArray(initialSubject.slots) && initialSubject.slots.length > 0
          ? initialSubject.slots.map(mapSlotToState)
          : [createNewSlot(safeDefaultDay, safeDefaultStartMin, '', '', opEndMin)];
      setSlots(clonedSlots);
      setHighlightSlotId(focusedSlotId || clonedSlots[0]?.id || null);
    } else {
      const initialSlot = createNewSlot(
        safeDefaultDay,
        safeDefaultStartMin,
        '',
        '',
        opEndMin
      );
      setSelectedExistingId('');
      setTitle('');
      setShortTitle('');
      setGroup('');
      setDetails('');
      setColor('#0084B4');
      setNotifyEnabled(false);
      setSlots([initialSlot]);
      setHighlightSlotId(initialSlot.id);
    }
    setSaving(false);
    setError('');
  }, [
    open,
    initialSubject,
    focusedSlotId,
    safeDefaultDay,
    safeDefaultStartMin,
    opEndMin
  ]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleSelectExistingSubject = (subjectId) => {
    setSelectedExistingId(subjectId);
    setError('');
    if (!subjectId) {
      const freshSlot = createNewSlot(
        safeDefaultDay,
        safeDefaultStartMin,
        '',
        '',
        opEndMin
      );
      setTitle('');
      setShortTitle('');
      setGroup('');
      setDetails('');
      setColor('#0084B4');
      setNotifyEnabled(false);
      setSlots([freshSlot]);
      setHighlightSlotId(freshSlot.id);
      return;
    }

    const found = existingSubjects.find((s) => s.id === subjectId);
    if (!found) return;
    const cloned = (found.slots || []).map((sl, idx) => {
      const primary = cloneSideData(sl, safeDefaultDay, safeDefaultStartMin);
      const hasAlt = Boolean(sl?.alternation && (sl.alternation.secondary || sl.alternation.secondaryEmpty));
      const pEmpty = Boolean(hasAlt && sl?.alternation?.primaryEmpty);
      const sEmpty = Boolean(hasAlt && sl?.alternation?.secondaryEmpty) && !pEmpty;
      return {
        id: String(sl.id || `slt-${idx}`),
        ...primary,
        alternationEnabled: hasAlt,
        alternationMode: sl?.alternation?.mode || 'interleaved',
        primaryEmpty: pEmpty,
        secondaryEmpty: sEmpty,
        secondary: hasAlt && sl.alternation.secondary
          ? cloneSideData(sl.alternation.secondary, primary.dayOfWeek, primary.startMin)
          : { ...primary },
        overrideWeeks: Array.isArray(sl?.alternation?.overrideWeeks) ? [...sl.alternation.overrideWeeks] : []
      };
    });
    const lastRoom = cloned[cloned.length - 1]?.room || '';
    const appendedSlot = createNewSlot(
      safeDefaultDay,
      safeDefaultStartMin,
      lastRoom,
      '-new',
      opEndMin
    );
    setTitle(found.title || '');
    setShortTitle(found.shortTitle || '');
    setGroup(found.group || '');
    setDetails(found.details || '');
    setColor(found.color || '#0084B4');
    setNotifyEnabled(Boolean(found.notifyEnabled));
    setSlots([...cloned, appendedSlot]);
    setHighlightSlotId(appendedSlot.id);
  };

  const handleAddSlot = () => {
    const last = slots[slots.length - 1];
    let nextDay = safeDefaultDay;
    if (last && orderedDays.length > 0) {
      const curOrderIdx = orderedDays.findIndex((d) => d.dayOfWeek === Number(last.dayOfWeek));
      const nextOrderIdx = curOrderIdx >= 0 ? (curOrderIdx + 1) % orderedDays.length : 0;
      nextDay = orderedDays[nextOrderIdx].dayOfWeek;
    }
    const maxStart = Math.max(opStartMin, opEndMin - 30);
    const rawBaseStart = last ? Number(last.startMin) : safeDefaultStartMin;
    const baseStart = Math.max(opStartMin, Math.min(maxStart, rawBaseStart));
    const duration = last ? Math.max(30, Number(last.endMin) - Number(last.startMin)) : 60;
    const primary = {
      dayOfWeek: nextDay,
      startMin: baseStart,
      endMin: Math.min(opEndMin, Math.max(baseStart + 30, baseStart + duration)),
      room: last?.room || ''
    };
    const created = {
      id: `slt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${slots.length}`,
      ...primary,
      alternationEnabled: false,
      alternationMode: 'interleaved',
      primaryEmpty: false,
      secondaryEmpty: false,
      secondary: { ...primary },
      overrideWeeks: []
    };
    setSlots((prev) => [...prev, created]);
    setHighlightSlotId(created.id);
  };

  const handleUpdateSlot = (slotId, patch) => {
    setSlots((prev) =>
      prev.map((sl) => {
        if (sl.id !== slotId) return sl;
        const next = { ...sl, ...patch };
        if (
          patch.startMin !== undefined &&
          (Number(next.endMin) <= Number(patch.startMin) || Number(next.endMin) > opEndMin)
        ) {
          next.endMin = Math.min(opEndMin, Number(patch.startMin) + 60);
        }
        return next;
      })
    );
  };

  const handleUpdateSecondary = (slotId, patch) => {
    setSlots((prev) =>
      prev.map((sl) => {
        if (sl.id !== slotId) return sl;
        const nextSec = { ...(sl.secondary || {}), ...patch };
        if (
          patch.startMin !== undefined &&
          (Number(nextSec.endMin) <= Number(patch.startMin) || Number(nextSec.endMin) > opEndMin)
        ) {
          nextSec.endMin = Math.min(opEndMin, Number(patch.startMin) + 60);
        }
        return { ...sl, secondary: nextSec };
      })
    );
  };

  const handleSwapSides = (slotId) => {
    setSlots((prev) =>
      prev.map((sl) => {
        if (sl.id !== slotId) return sl;
        const prevLeft = cloneSideData(sl, 0, 480);
        const prevRight = cloneSideData(sl.secondary || prevLeft, prevLeft.dayOfWeek, prevLeft.startMin);
        return {
          ...sl,
          ...prevRight,
          primaryEmpty: Boolean(sl.secondaryEmpty),
          secondaryEmpty: Boolean(sl.primaryEmpty),
          secondary: prevLeft
        };
      })
    );
  };

  const handleToggleOverrideWeek = (slotId, weekNumber) => {
    setSlots((prev) =>
      prev.map((sl) => {
        if (sl.id !== slotId) return sl;
        const current = Array.isArray(sl.overrideWeeks) ? sl.overrideWeeks : [];
        const exists = current.includes(weekNumber);
        const nextWeeks = exists
          ? current.filter((w) => w !== weekNumber)
          : [...current, weekNumber].sort((a, b) => a - b);
        return { ...sl, overrideWeeks: nextWeeks };
      })
    );
  };

  const handleRemoveSlot = (slotId) => {
    if (slots.length <= 1) return;
    setSlots((prev) => prev.filter((sl) => sl.id !== slotId));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('El nombre de la asignatura o actividad es obligatorio.');
      return;
    }
    if (slots.length === 0) {
      setError('Debes agregar al menos un horario.');
      return;
    }
    const opWindowText = `${formatMinutesTo12h(opStartMin)} – ${formatMinutesTo12h(opEndMin)}`;
    for (let i = 0; i < slots.length; i++) {
      const isAlt = Boolean(slots[i].alternationEnabled);
      const primaryEmpty = isAlt && Boolean(slots[i].primaryEmpty);
      const secondaryEmpty = isAlt && Boolean(slots[i].secondaryEmpty);
      if (primaryEmpty && secondaryEmpty) {
        setError(`En la franja #${i + 1}, solo uno de los dos horarios alternantes puede estar vacío.`);
        return;
      }
      if (!primaryEmpty) {
        const pDay = Number(slots[i].dayOfWeek);
        const pStart = Number(slots[i].startMin);
        const pEnd = Number(slots[i].endMin);
        if (pEnd <= pStart) {
          setError(`En el horario #${i + 1}, la hora de fin debe ser posterior al inicio.`);
          return;
        }
        if (!opDays.includes(pDay)) {
          setError(`En el horario #${i + 1}, el día seleccionado está fuera de los días operativos del periodo.`);
          return;
        }
        if (pStart < opStartMin || pEnd > opEndMin) {
          setError(`El horario #${i + 1} debe estar dentro de la vigencia del periodo (${opWindowText}).`);
          return;
        }
      }
      if (isAlt && !secondaryEmpty) {
        const sec = slots[i].secondary || {};
        const sDay = Number(sec.dayOfWeek);
        const sStart = Number(sec.startMin);
        const sEnd = Number(sec.endMin);
        if (sEnd <= sStart) {
          setError(`En el horario alternativo #${i + 1}, la hora de fin debe ser posterior al inicio.`);
          return;
        }
        if (!opDays.includes(sDay)) {
          setError(`En el horario alternativo #${i + 1}, el día seleccionado está fuera de los días operativos del periodo.`);
          return;
        }
        if (sStart < opStartMin || sEnd > opEndMin) {
          setError(`El horario alternativo #${i + 1} debe estar dentro de la vigencia del periodo (${opWindowText}).`);
          return;
        }
      }
    }

    setSaving(true);
    setError('');
    try {
      const targetSubjectId = initialSubject?.id || selectedExistingId || '';
      await onSave({
        id:
          targetSubjectId ||
          `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmedTitle,
        shortTitle: shortTitle.trim(),
        group: group.trim(),
        color,
        details: details.trim(),
        notifyEnabled: Boolean(notifyEnabled),
        slots: slots.map((sl) => {
          const fallbackSide = cloneSideData(
            sl.alternationEnabled && sl.primaryEmpty ? sl.secondary || sl : sl,
            safeDefaultDay,
            safeDefaultStartMin
          );
          const base = {
            id: sl.id,
            dayOfWeek: sl.alternationEnabled && sl.primaryEmpty ? fallbackSide.dayOfWeek : Number(sl.dayOfWeek),
            startMin: sl.alternationEnabled && sl.primaryEmpty ? fallbackSide.startMin : Number(sl.startMin),
            endMin: sl.alternationEnabled && sl.primaryEmpty ? fallbackSide.endMin : Number(sl.endMin),
            room: sl.alternationEnabled && sl.primaryEmpty ? '' : String(sl.room || '').trim()
          };
          if (sl.alternationEnabled) {
            const pEmpty = Boolean(sl.primaryEmpty);
            const sEmpty = Boolean(sl.secondaryEmpty) && !pEmpty;
            base.alternation = {
              mode: sl.alternationMode || 'interleaved',
              primaryEmpty: pEmpty,
              secondaryEmpty: sEmpty,
              secondary: {
                dayOfWeek: Number(sl.secondary?.dayOfWeek ?? base.dayOfWeek),
                startMin: Number(sl.secondary?.startMin ?? base.startMin),
                endMin: Number(sl.secondary?.endMin ?? base.endMin),
                room: sEmpty ? '' : String(sl.secondary?.room || '').trim()
              },
              overrideWeeks:
                sl.alternationMode === 'specific_weeks' && Array.isArray(sl.overrideWeeks)
                  ? [...sl.overrideWeeks].sort((a, b) => a - b)
                  : []
            };
          }
          return base;
        })
      });
    } catch (err) {
      setError(err.message || 'No se pudo guardar la asignatura.');
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialSubject || !onDelete || saving) return;
    setSaving(true);
    try {
      await onDelete(initialSubject);
    } catch (err) {
      setError(err.message || 'No se pudo eliminar la asignatura.');
      setSaving(false);
    }
  };

  const renderWeekChipsForSlot = (sl) => {
    const rightDow = Number(
      sl.secondaryEmpty ? sl.dayOfWeek : sl.secondary?.dayOfWeek ?? sl.dayOfWeek
    );
    const normStart = normalizeWeekStart(weekStartDay);
    const offsetInWeek = (rightDow - normStart + 7) % 7;

    const weekItems =
      periodWeeks.length > 0
        ? periodWeeks
        : Array.from({ length: 16 }, (_, idx) => ({
            weekNumber: idx + 1,
            anchorStart: '',
            startDate: '',
            endDate: '',
            shortRangeLabel: `Semana ${idx + 1}`
          }));

    return (
      <div className="pt-2 border-t border-[#DCE7EE] space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-[#1A5878]">
            Días/semanas donde el horario de la derecha se superpone al de la izquierda (
            {(sl.overrideWeeks || []).length}):
          </span>
          {(sl.overrideWeeks || []).length > 0 && (
            <button
              type="button"
              onClick={() => handleUpdateSlot(sl.id, { overrideWeeks: [] })}
              className="text-[10px] font-bold text-[#0084B4] hover:underline cursor-pointer"
            >
              Limpiar selección
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
          {weekItems.map((w) => {
            const selected = (sl.overrideWeeks || []).includes(w.weekNumber);
            let dayDetail = w.shortRangeLabel;
            let outsideRange = false;
            if (w.anchorStart && w.startDate && w.endDate) {
              const targetIso = shiftIsoDate(w.anchorStart, offsetInWeek);
              const parsedDay = parseIsoDate(targetIso);
              if (parsedDay) {
                const dayLabel = `${WEEKDAY_SHORT_CAP[rightDow]} ${parsedDay.day} ${MONTH_SHORT_TEXT[parsedDay.month - 1] || ''}`;
                if (targetIso >= w.startDate && targetIso <= w.endDate) {
                  dayDetail = dayLabel;
                } else {
                  dayDetail = `${w.shortRangeLabel}`;
                  outsideRange = true;
                }
              }
            }
            return (
              <button
                key={w.weekNumber}
                type="button"
                onClick={() => handleToggleOverrideWeek(sl.id, w.weekNumber)}
                className={`px-2 py-1.5 rounded-[4px] border text-left transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#0084B4] text-white border-[#056DA1]'
                    : 'bg-white text-[#333333] border-[#C6D9E3] hover:border-[#0084B4] hover:bg-[#F2F9FC]'
                } ${outsideRange && !selected ? 'opacity-65' : ''}`}
                title={`Semana ${w.weekNumber}: ${w.shortRangeLabel}`}
              >
                <span className="block text-[10px] font-bold leading-tight">
                  Sem {w.weekNumber}
                </span>
                <span
                  className={`block text-[10px] leading-tight truncate ${
                    selected ? 'text-white/90' : 'text-[#667788]'
                  }`}
                >
                  {dayDetail}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isEditingSubject
                ? 'Editar asignatura y horarios'
                : selectedExistingId
                ? 'Agregar horario a asignatura'
                : 'Nueva asignatura en el horario'}
            </h2>
            {scheduleName && (
              <p className="text-[11px] text-[#667788] mt-0.5">
                Horario: <strong>{scheduleName}</strong>
                {variantName ? (
                  <>
                    {' '}
                    · Variante: <strong>{variantName}</strong>
                  </>
                ) : null}
                {' · '}Vigencia:{' '}
                <strong>
                  {formatMinutesTo12h(opStartMin)} – {formatMinutesTo12h(opEndMin)}
                </strong>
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

          {!isEditingSubject && existingSubjects.length > 0 && (
            <div className="p-3 rounded-[5px] border border-[#C6DCE8] bg-[#EDF6FA] space-y-1.5">
              <label className="block text-[11px] font-bold text-[#1A5878]">
                ¿Agregar horario a una asignatura ya creada?
              </label>
              <select
                value={selectedExistingId}
                onChange={(e) => handleSelectExistingSubject(e.target.value)}
                className="tw-input w-full px-2.5 py-1.5 text-xs font-bold bg-white"
              >
                <option value="">+ Crear asignatura nueva</option>
                {existingSubjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.title}
                    {sub.group ? ` · ${formatGroupTag(sub.group)}` : ''} ({sub.slots?.length || 0}{' '}
                    {(sub.slots?.length || 0) === 1 ? 'horario' : 'horarios'})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Asignatura / Actividad
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Cálculo Integral, Gimnasio..."
                required
                className="tw-input w-full px-3 py-2 text-sm font-medium"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Nombre corto (opcional)
              </label>
              <input
                type="text"
                value={shortTitle}
                onChange={(e) => setShortTitle(e.target.value)}
                placeholder="Ej. Cálculo, Lab..."
                title="Se muestra automáticamente si el nombre completo no cabe"
                className="tw-input w-full px-3 py-2 text-sm font-medium"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Grupo (opcional)
              </label>
              <input
                type="text"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                placeholder="Ej. D22, GR-23..."
                className="tw-input w-full px-3 py-2 text-sm font-medium"
              />
            </div>
          </div>

          {/* Lista de horarios por día con su propio salón */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#222222]">
                Horarios de esta asignatura ({slots.length})
              </span>
              <button
                type="button"
                onClick={handleAddSlot}
                className="tw-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
              >
                <Plus size={12} />
                <span>Añadir otro horario</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {slots.map((sl, idx) => {
                const isHighlighted = sl.id === highlightSlotId;
                const isAlt = Boolean(sl.alternationEnabled);
                const altMode = sl.alternationMode || 'interleaved';
                const leftLabel =
                  altMode === 'interleaved'
                    ? 'Empieza (sem. 1, 3, 5...)'
                    : altMode === 'specific_weeks'
                    ? 'Base (resto de semanas)'
                    : 'Opción 1';
                const rightLabel =
                  altMode === 'interleaved'
                    ? 'Alterna (sem. 2, 4, 6...)'
                    : altMode === 'specific_weeks'
                    ? 'Se superpone en elegidas'
                    : 'Opción 2 (ambas visibles)';

                return (
                  <div
                    key={sl.id}
                    className={`p-3 rounded-[5px] border transition-colors space-y-2.5 ${
                      isHighlighted
                        ? 'border-[#1A9CD8] bg-[#EDF6FA]'
                        : 'border-[#D5E2E9] bg-[#F7FAFC]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#222222]">
                        Franja #{idx + 1}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateSlot(sl.id, {
                              alternationEnabled: !isAlt,
                              ...(isAlt ? { primaryEmpty: false, secondaryEmpty: false } : {}),
                              secondary:
                                sl.secondary ||
                                cloneSideData(sl, sl.dayOfWeek, sl.startMin)
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-[4px] border text-[11px] font-bold transition-colors cursor-pointer ${
                            isAlt
                              ? 'bg-[#0084B4] text-white border-[#056DA1]'
                              : 'tw-btn-secondary'
                          }`}
                          title="Activar dos horarios alternantes para esta franja"
                        >
                          <ArrowLeftRight size={11} />
                          <span>Horario alternante</span>
                        </button>

                        {slots.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSlot(sl.id)}
                            title="Quitar este horario"
                            aria-label="Quitar horario"
                            className="p-1.5 rounded-[4px] border border-[#E0B4B4] bg-[#FDF2F2] text-[#9F3A38] hover:bg-[#FBE4E4] cursor-pointer shrink-0"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {!isAlt ? (
                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-[#556677] mb-0.5">
                            Día
                          </label>
                          <select
                            value={sl.dayOfWeek}
                            onChange={(e) =>
                              handleUpdateSlot(sl.id, { dayOfWeek: Number(e.target.value) })
                            }
                            className="tw-input w-full px-2 py-1.5 text-xs font-bold bg-white"
                          >
                            {!opDays.includes(Number(sl.dayOfWeek)) && (
                              <option value={Number(sl.dayOfWeek)} disabled>
                                {WEEKDAY_LABELS_LONG[Number(sl.dayOfWeek)] || 'Día'} (fuera de vigencia)
                              </option>
                            )}
                            {orderedDays.map((d) => (
                              <option key={d.dayOfWeek} value={d.dayOfWeek}>
                                {d.longLabel}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-[#556677] mb-0.5">
                            Inicio
                          </label>
                          <select
                            value={sl.startMin}
                            onChange={(e) =>
                              handleUpdateSlot(sl.id, { startMin: Number(e.target.value) })
                            }
                            className="tw-input w-full px-2 py-1.5 text-xs font-bold bg-white"
                          >
                            {(Number(sl.startMin) < opStartMin ||
                              Number(sl.startMin) > opEndMin - 30) && (
                              <option value={Number(sl.startMin)} disabled>
                                {formatMinutesTo12h(Number(sl.startMin))} (fuera de vigencia)
                              </option>
                            )}
                            {opStartTimeOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold text-[#556677] mb-0.5">
                            Fin
                          </label>
                          <select
                            value={sl.endMin}
                            onChange={(e) =>
                              handleUpdateSlot(sl.id, { endMin: Number(e.target.value) })
                            }
                            className="tw-input w-full px-2 py-1.5 text-xs font-bold bg-white"
                          >
                            {(Number(sl.endMin) <= Number(sl.startMin) ||
                              Number(sl.endMin) > opEndMin) && (
                              <option value={Number(sl.endMin)} disabled>
                                {formatMinutesTo12h(Number(sl.endMin))} (fuera de vigencia)
                              </option>
                            )}
                            {getOpEndTimeOptions(sl.startMin).map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-2 sm:col-span-3">
                          <label className="block text-[10px] font-bold text-[#556677] mb-0.5">
                            Ubicación / Salón (opcional)
                          </label>
                          <input
                            type="text"
                            value={sl.room}
                            onChange={(e) => handleUpdateSlot(sl.id, { room: e.target.value })}
                            placeholder="Ej. Salón 2.4A, Lab 3..."
                            className="tw-input w-full px-2 py-1.5 text-xs font-medium bg-white"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5 pt-1 border-t border-[#DCE7EE]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#556677] mr-1">
                            Tipo:
                          </span>
                          {[
                            { id: 'interleaved', label: 'Intercalado' },
                            { id: 'specific_weeks', label: 'Semanas concretas' },
                            { id: 'overlap', label: 'En superposición' }
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                handleUpdateSlot(sl.id, { alternationMode: opt.id })
                              }
                              className={`px-2 py-1 rounded-[4px] border text-[11px] font-bold cursor-pointer ${
                                altMode === opt.id
                                  ? 'tw-seg-btn-active border-[#0573B0]'
                                  : 'tw-btn-secondary'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2 items-center">
                          {/* Horario izquierdo (A) */}
                          <div className="p-2.5 rounded-[4px] border border-[#C6D9E3] bg-white space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10px] font-bold text-[#05638F]">{leftLabel}</p>
                              <label
                                title={
                                  sl.secondaryEmpty
                                    ? 'Solo uno de los dos horarios puede estar vacío'
                                    : 'Dejar este horario vacío'
                                }
                                className={`inline-flex items-center gap-1 text-[10px] font-bold select-none ${
                                  sl.secondaryEmpty
                                    ? 'text-[#99AAB5] cursor-not-allowed'
                                    : sl.primaryEmpty
                                    ? 'text-[#B07D12] cursor-pointer'
                                    : 'text-[#556677] cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(sl.primaryEmpty)}
                                  disabled={Boolean(sl.secondaryEmpty)}
                                  onChange={(e) =>
                                    handleUpdateSlot(sl.id, {
                                      primaryEmpty: e.target.checked,
                                      ...(e.target.checked ? { secondaryEmpty: false } : {})
                                    })
                                  }
                                  className="w-3 h-3 accent-[#0084B4] cursor-pointer disabled:cursor-not-allowed"
                                />
                                <span>Vacío</span>
                              </label>
                            </div>
                            {sl.primaryEmpty ? (
                              <div className="py-5 px-2 rounded-[4px] border border-dashed border-[#E5CE82] bg-[#FFFDF4] text-center">
                                <p className="text-[11px] font-bold text-[#7A5908]">
                                  Sin clase (vacío)
                                </p>
                              </div>
                            ) : (
                              <>
                                <select
                                  value={sl.dayOfWeek}
                                  onChange={(e) =>
                                    handleUpdateSlot(sl.id, { dayOfWeek: Number(e.target.value) })
                                  }
                                  className="tw-input w-full px-2 py-1 text-xs font-bold bg-white"
                                >
                                  {!opDays.includes(Number(sl.dayOfWeek)) && (
                                    <option value={Number(sl.dayOfWeek)} disabled>
                                      {WEEKDAY_LABELS_LONG[Number(sl.dayOfWeek)] || 'Día'} (fuera de vigencia)
                                    </option>
                                  )}
                                  {orderedDays.map((d) => (
                                    <option key={d.dayOfWeek} value={d.dayOfWeek}>
                                      {d.longLabel}
                                    </option>
                                  ))}
                                </select>
                                <div className="grid grid-cols-2 gap-1.5">
                                  <select
                                    value={sl.startMin}
                                    onChange={(e) =>
                                      handleUpdateSlot(sl.id, { startMin: Number(e.target.value) })
                                    }
                                    className="tw-input w-full px-1.5 py-1 text-[11px] font-bold bg-white"
                                  >
                                    {(Number(sl.startMin) < opStartMin ||
                                      Number(sl.startMin) > opEndMin - 30) && (
                                      <option value={Number(sl.startMin)} disabled>
                                        {formatMinutesTo12h(Number(sl.startMin))} (fuera de vigencia)
                                      </option>
                                    )}
                                    {opStartTimeOptions.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={sl.endMin}
                                    onChange={(e) =>
                                      handleUpdateSlot(sl.id, { endMin: Number(e.target.value) })
                                    }
                                    className="tw-input w-full px-1.5 py-1 text-[11px] font-bold bg-white"
                                  >
                                    {(Number(sl.endMin) <= Number(sl.startMin) ||
                                      Number(sl.endMin) > opEndMin) && (
                                      <option value={Number(sl.endMin)} disabled>
                                        {formatMinutesTo12h(Number(sl.endMin))} (fuera de vigencia)
                                      </option>
                                    )}
                                    {getOpEndTimeOptions(sl.startMin).map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <input
                                  type="text"
                                  value={sl.room}
                                  onChange={(e) => handleUpdateSlot(sl.id, { room: e.target.value })}
                                  placeholder="Ubicación (opcional)"
                                  className="tw-input w-full px-2 py-1 text-xs bg-white"
                                />
                              </>
                            )}
                          </div>

                          {/* Botón cuadradito central para intercambiar */}
                          <div className="flex items-center justify-center">
                            <button
                              type="button"
                              onClick={() => handleSwapSides(sl.id)}
                              title="Intercambiar posiciones izquierda / derecha"
                              aria-label="Intercambiar horarios"
                              className="w-8 h-8 rounded-[4px] tw-btn-secondary inline-flex items-center justify-center text-[#05638F] cursor-pointer shrink-0"
                            >
                              <ArrowLeftRight size={14} />
                            </button>
                          </div>

                          {/* Horario derecho (B) */}
                          <div className="p-2.5 rounded-[4px] border border-[#C6D9E3] bg-white space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[10px] font-bold text-[#556677]">{rightLabel}</p>
                              <label
                                title={
                                  sl.primaryEmpty
                                    ? 'Solo uno de los dos horarios puede estar vacío'
                                    : 'Dejar este horario sin clase'
                                }
                                className={`inline-flex items-center gap-1 text-[10px] font-bold select-none ${
                                  sl.primaryEmpty
                                    ? 'text-[#99AAB5] cursor-not-allowed'
                                    : sl.secondaryEmpty
                                    ? 'text-[#B07D12] cursor-pointer'
                                    : 'text-[#556677] cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={Boolean(sl.secondaryEmpty)}
                                  disabled={Boolean(sl.primaryEmpty)}
                                  onChange={(e) =>
                                    handleUpdateSlot(sl.id, {
                                      secondaryEmpty: e.target.checked,
                                      ...(e.target.checked ? { primaryEmpty: false } : {})
                                    })
                                  }
                                  className="w-3 h-3 accent-[#0084B4] cursor-pointer disabled:cursor-not-allowed"
                                />
                                <span>Vacío</span>
                              </label>
                            </div>
                            {sl.secondaryEmpty ? (
                              <div className="py-5 px-2 rounded-[4px] border border-dashed border-[#E5CE82] bg-[#FFFDF4] text-center">
                                <p className="text-[11px] font-bold text-[#7A5908]">
                                  Sin clase
                                </p>
                              </div>
                            ) : (
                              <>
                                {(() => {
                                  const secDay = Number(sl.secondary?.dayOfWeek ?? sl.dayOfWeek);
                                  const secStart = Number(sl.secondary?.startMin ?? sl.startMin);
                                  const secEnd = Number(sl.secondary?.endMin ?? sl.endMin);
                                  return (
                                    <>
                                      <select
                                        value={secDay}
                                        onChange={(e) =>
                                          handleUpdateSecondary(sl.id, { dayOfWeek: Number(e.target.value) })
                                        }
                                        className="tw-input w-full px-2 py-1 text-xs font-bold bg-white"
                                      >
                                        {!opDays.includes(secDay) && (
                                          <option value={secDay} disabled>
                                            {WEEKDAY_LABELS_LONG[secDay] || 'Día'} (fuera de vigencia)
                                          </option>
                                        )}
                                        {orderedDays.map((d) => (
                                          <option key={d.dayOfWeek} value={d.dayOfWeek}>
                                            {d.longLabel}
                                          </option>
                                        ))}
                                      </select>
                                      <div className="grid grid-cols-2 gap-1.5">
                                        <select
                                          value={secStart}
                                          onChange={(e) =>
                                            handleUpdateSecondary(sl.id, { startMin: Number(e.target.value) })
                                          }
                                          className="tw-input w-full px-1.5 py-1 text-[11px] font-bold bg-white"
                                        >
                                          {(secStart < opStartMin || secStart > opEndMin - 30) && (
                                            <option value={secStart} disabled>
                                              {formatMinutesTo12h(secStart)} (fuera de vigencia)
                                            </option>
                                          )}
                                          {opStartTimeOptions.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                        <select
                                          value={secEnd}
                                          onChange={(e) =>
                                            handleUpdateSecondary(sl.id, { endMin: Number(e.target.value) })
                                          }
                                          className="tw-input w-full px-1.5 py-1 text-[11px] font-bold bg-white"
                                        >
                                          {(secEnd <= secStart || secEnd > opEndMin) && (
                                            <option value={secEnd} disabled>
                                              {formatMinutesTo12h(secEnd)} (fuera de vigencia)
                                            </option>
                                          )}
                                          {getOpEndTimeOptions(secStart).map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                              {opt.label}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    </>
                                  );
                                })()}
                                <input
                                  type="text"
                                  value={sl.secondary?.room ?? ''}
                                  onChange={(e) =>
                                    handleUpdateSecondary(sl.id, { room: e.target.value })
                                  }
                                  placeholder="Ubicación (opcional)"
                                  className="tw-input w-full px-2 py-1 text-xs bg-white"
                                />
                              </>
                            )}
                          </div>
                        </div>

                        {altMode === 'specific_weeks' && renderWeekChipsForSlot(sl)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#444444] mb-1">
              Datos extra (opcional)
            </label>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Profesor, notas, enlaces... (si no se pone nada queda vacío)"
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

          <NotificationToggleRow
            enabled={notifyEnabled}
            onToggle={() => {
              const next = !notifyEnabled;
              setNotifyEnabled(next);
              if (next) requestAgendaNotificationPermission();
            }}
            label="Notificaciones de la asignatura"
            hint="Notificar 20 min antes de cada clase (en la app)"
          />
        </form>

        <div className="tw-modal-footer px-5 py-3 flex items-center justify-between gap-2 shrink-0">
          {isEditingSubject && onDelete ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleDelete}
              className="tw-btn-danger inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Trash2 size={13} />
              <span>Eliminar asignatura</span>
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
  const [notifyEnabled, setNotifyEnabled] = useState(false);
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
    setNotifyEnabled(Boolean(initialEvent?.notifyEnabled));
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
        notifyEnabled: Boolean(notifyEnabled),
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

          <NotificationToggleRow
            enabled={notifyEnabled}
            onToggle={() => {
              const next = !notifyEnabled;
              setNotifyEnabled(next);
              if (next) requestAgendaNotificationPermission();
            }}
            label="Notificaciones del evento"
            hint={
              allDay
                ? 'Notificar el día anterior a las 6:00 PM y el día del evento a las 10:00 AM (en la app)'
                : 'Notificar 20 min antes del evento (en la app)'
            }
          />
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
  canToggleNotify = false,
  onToggleNotify,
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
  const notifyEnabled = isBlock
    ? Boolean(entry?.notifyEnabled ?? entry?.subject?.notifyEnabled)
    : Boolean(entry?.notifyEnabled);
  const notifyHintText = isBlock
    ? 'Notificar 20 min antes de cada clase'
    : entry?.allDay
    ? 'Día anterior a las 6:00 PM y día del evento a las 10:00 AM'
    : 'Notificar 20 min antes del evento';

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
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-85">
              {isBlock ? 'Bloque de horario fijo' : 'Evento de agenda'}
            </p>
            <h2 className="text-[16px] font-bold truncate">{entry.title}</h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canToggleNotify && onToggleNotify ? (
              <button
                type="button"
                onClick={() => onToggleNotify(item)}
                className={`p-1.5 rounded-[4px] transition-colors cursor-pointer ${
                  notifyEnabled
                    ? 'bg-black/25 hover:bg-black/35'
                    : 'bg-black/10 hover:bg-black/20 opacity-85'
                }`}
                title={
                  notifyEnabled
                    ? `Notificaciones activadas (${notifyHintText}). Toca para desactivar.`
                    : `Sin notificaciones. Toca para activar (${notifyHintText}).`
                }
                aria-label={notifyEnabled ? 'Desactivar notificaciones' : 'Activar notificaciones'}
              >
                <NotificationBellIcon enabled={notifyEnabled} size={16} filled />
              </button>
            ) : (
              <span
                className="p-1.5 rounded-[4px] bg-black/10 opacity-85"
                title={notifyEnabled ? `Notificaciones activas (${notifyHintText})` : 'Sin notificaciones'}
              >
                <NotificationBellIcon enabled={notifyEnabled} size={16} filled />
              </span>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded-[4px] bg-black/15 hover:bg-black/25 transition-colors cursor-pointer shrink-0"
              aria-label="Cerrar"
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-3 bg-white text-xs text-[#333333] overflow-y-auto max-h-[70vh]">
          {isBlock ? (
            <>
              <div className="flex items-center gap-2 text-[#445566]">
                <Clock size={14} className="text-[#0084B4] shrink-0" />
                <span>
                  <strong>{WEEKDAY_LABELS_LONG[Number(entry.dayOfWeek)] || 'Día'}</strong> ·{' '}
                  {formatMinutesTo12h(entry.startMin)} – {formatMinutesTo12h(entry.endMin)}
                </span>
              </div>
              {entry.shortTitle && entry.shortTitle !== entry.title && (
                <div className="flex items-center gap-2 text-[#445566]">
                  <span className="w-3.5 text-center font-bold text-[#0084B4] shrink-0">Aa</span>
                  <span>
                    Nombre corto: <strong>{entry.shortTitle}</strong>
                  </span>
                </div>
              )}
              {entry.room && (
                <div className="flex items-center gap-2 text-[#445566]">
                  <MapPin size={14} className="text-[#0084B4] shrink-0" />
                  <span>
                    Ubicación: <strong>{entry.room}</strong>
                  </span>
                </div>
              )}
              {entry.group && (
                <div className="flex items-center gap-2 text-[#445566]">
                  <Users size={14} className="text-[#0084B4] shrink-0" />
                  <span>
                    Grupo: <strong>{entry.group}</strong>
                  </span>
                </div>
              )}
              {schedule && (
                <div className="p-3 rounded-[4px] border border-[#D5E2E9] bg-[#F4FAFD] space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-[#00668C]">
                    <Layers size={13} />
                    <span>
                      Pestaña de horario: {schedule.name}
                      {item.variantName ? ` · ${item.variantName}` : ''}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#556677]">
                    {formatScheduleRangeLabel(schedule)}
                  </p>
                </div>
              )}
              {entry.alternation && (
                <div className="p-3 rounded-[4px] border border-[#C6DCE8] bg-[#EDF6FA] space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-[#1A5878]">
                    {entry.alternation.mode === 'specific_weeks' ? (
                      <CalendarRange size={13} />
                    ) : entry.alternation.mode === 'overlap' ? (
                      <svg
                        viewBox="0 0 24 24"
                        width={17}
                        height={17}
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
                      <ArrowLeftRight size={13} />
                    )}
                    <span>{formatAlternationSummary(entry.alternation)}</span>
                  </div>
                  <div className="space-y-1 text-[11px] text-[#445566]">
                    {['A', 'B'].map((sideKey) => {
                      const isSideEmpty =
                        sideKey === 'A'
                          ? Boolean(entry.alternation.primaryEmpty)
                          : Boolean(entry.alternation.secondaryEmpty);
                      const s =
                        sideKey === 'A'
                          ? entry.alternation.primarySlot
                          : entry.alternation.secondarySlot;
                      if (!s && !isSideEmpty) return null;
                      const isActiveSide = entry.alternation.side === sideKey;
                      return (
                        <div
                          key={sideKey}
                          className={`flex items-center justify-between gap-2 px-2 py-1 rounded-[3px] ${
                            isActiveSide
                              ? 'bg-white border border-[#9ACCE3] font-bold text-[#05638F]'
                              : ''
                          }`}
                        >
                          <span>
                            {sideKey === 'A' ? 'Opción A: ' : 'Opción B: '}
                            {isSideEmpty
                              ? 'Sin clase'
                              : `${WEEKDAY_LABELS_LONG[Number(s.dayOfWeek)] || 'Día'} · ${formatMinutesTo12h(s.startMin)} – ${formatMinutesTo12h(s.endMin)}`}
                          </span>
                          {!isSideEmpty && s?.room ? (
                            <span className="font-semibold">{formatRoomTag(s.room)}</span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {entry.subject?.slots?.length > 1 && (
                <div className="p-3 rounded-[4px] border border-[#D5E2E9] bg-[#FAFCFD] space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#667788]">
                    Todos los horarios de esta asignatura ({entry.subject.slots.length})
                  </p>
                  <div className="space-y-1">
                    {entry.subject.slots.map((sl) => {
                      const isCurrentSlot = sl.id === entry.slotId;
                      return (
                        <div
                          key={sl.id}
                          className={`flex items-center justify-between gap-2 px-2 py-1 rounded-[3px] text-[11px] ${
                            isCurrentSlot
                              ? 'bg-[#E6F4FA] border border-[#9ACCE3] font-bold text-[#05638F]'
                              : 'text-[#445566]'
                          }`}
                        >
                          <span>
                            {sl.alternation?.primaryEmpty
                              ? 'Sin clase'
                              : `${WEEKDAY_LABELS_LONG[Number(sl.dayOfWeek)] || 'Día'} · ${formatMinutesTo12h(sl.startMin)} – ${formatMinutesTo12h(sl.endMin)}`}
                            {sl.alternation?.secondary || sl.alternation?.secondaryEmpty
                              ? ` / ${
                                  sl.alternation.secondaryEmpty
                                    ? 'Sin clase'
                                    : `${WEEKDAY_LABELS_LONG[Number(sl.alternation.secondary.dayOfWeek)] || 'Día'} ${formatMinutesTo12h(sl.alternation.secondary.startMin)}`
                                }`
                              : ''}
                          </span>
                          {sl.room && <span className="font-semibold">{formatRoomTag(sl.room)}</span>}
                        </div>
                      );
                    })}
                  </div>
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
            <div className="flex items-center gap-2 text-[#445566]">
              <NotificationBellIcon
                enabled={notifyEnabled}
                size={14}
                filled
                className={notifyEnabled ? 'text-[#0084B4]' : 'text-[#8899A6]'}
              />
              <span>
                {notifyEnabled ? (
                  <>
                    <strong className="text-[#056DA1]">Notificaciones activas</strong> · {notifyHintText}
                  </>
                ) : (
                  'Sin notificaciones en la app'
                )}
              </span>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E6EFF3]">
            <p className="text-[11px] font-bold text-[#667788] uppercase tracking-wider mb-1">
              {isBlock ? 'Datos extra' : 'Datos / Descripción'}
            </p>
            <p className="text-xs leading-relaxed text-[#333333] whitespace-pre-wrap">
              {entry.details || (isBlock ? 'Sin datos extra.' : 'Sin notas adicionales.')}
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
