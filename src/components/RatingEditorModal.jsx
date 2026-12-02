import React, { useState, useEffect, useMemo } from 'react';
import { X, Save } from 'lucide-react';
import { getHappinessMeta } from '../utils/constants';
import { formatMonthLong, getCurrentYearMonth, normalizeYearMonth } from '../utils/dates';

export default function RatingEditorModal({
  open,
  initialRating,
  defaultDate,
  existingRatings = [],
  onSave,
  onDiscard
}) {
  const isEditing = Boolean(initialRating);
  const [date, setDate] = useState(getCurrentYearMonth());
  const [happiness, setHappiness] = useState('7.50');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initialRating) {
      setDate(normalizeYearMonth(initialRating.date));
      setHappiness(String(Number(initialRating.happiness).toFixed(2)));
    } else {
      setDate(normalizeYearMonth(defaultDate || getCurrentYearMonth()));
      setHappiness('7.50');
    }
    setError('');
    setSaving(false);
  }, [open, initialRating, defaultDate]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !saving) onDiscard();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, saving, onDiscard]);

  const numericValue = useMemo(() => {
    const parsed = parseFloat(happiness);
    if (Number.isNaN(parsed)) return 0;
    return Math.max(0, Math.min(10, parsed));
  }, [happiness]);

  const conflictingExisting = useMemo(() => {
    if (!date) return null;
    const norm = normalizeYearMonth(date);
    if (isEditing && normalizeYearMonth(initialRating?.date) === norm) return null;
    return existingRatings.find((r) => normalizeYearMonth(r.date) === norm) || null;
  }, [date, existingRatings, isEditing, initialRating]);

  if (!open) return null;

  const meta = getHappinessMeta(numericValue);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const normDate = normalizeYearMonth(date);
    if (!/^\d{4}-\d{2}$/.test(normDate)) {
      setError('Selecciona un mes y año válidos.');
      return;
    }
    const parsed = parseFloat(happiness);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > 10) {
      setError('El rating de felicidad debe estar entre 0 y 10.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave({
        originalDate: initialRating ? normalizeYearMonth(initialRating.date) : null,
        date: normDate,
        happiness: Number(parsed.toFixed(2))
      });
    } catch (err) {
      setError(err.message || 'No se pudo guardar el rating');
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    >
      <div
        className="tw-modal max-w-md w-full overflow-hidden"
      >
        <div className="tw-modal-header px-5 py-3.5 flex items-center justify-between">
          <div>
            <h2 className="tw-emboss text-[16px] font-bold text-[#222222]">
              {isEditing ? 'Editar rating de felicidad' : 'Nuevo rating de felicidad'}
            </h2>
            <p className="text-[11px] text-[#666666] mt-0.5">
              Escala mensual de 0.00 a 10.00
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onDiscard}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="p-5 space-y-4 bg-white">
            {error && (
              <div className="p-3 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38]">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#444444] mb-1">
                Mes y año
              </label>
              <input
                type="month"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="tw-input w-full px-3 py-2 text-sm font-medium"
              />
              <p className="text-[11px] text-[#888888] mt-1">{formatMonthLong(date)}</p>
            </div>

            {conflictingExisting && (
              <div className="p-3 rounded-[4px] bg-[#FEF9E7] border border-[#F0D98D] text-xs text-[#7D6608]">
                Este mes ya tiene un rating de{' '}
                <span className="font-bold">{Number(conflictingExisting.happiness).toFixed(2)}</span>.
                Al guardar se actualizará con el nuevo valor.
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-[#444444]">
                  Nivel de felicidad
                </label>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-[3px] border ${meta.bgClass}`}>
                  {meta.label}
                </span>
              </div>

              <div className="flex items-center gap-3.5">
                <input
                  type="range"
                  min="0"
                  max="10"
                  step="0.01"
                  value={numericValue}
                  onChange={(e) => setHappiness(e.target.value)}
                  className="flex-1 accent-[#0084B4] cursor-pointer"
                />
                <div className="relative w-26 shrink-0">
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="0.01"
                    value={happiness}
                    onChange={(e) => setHappiness(e.target.value)}
                    onBlur={() => {
                      const parsed = parseFloat(happiness);
                      if (!Number.isNaN(parsed)) {
                        setHappiness(Math.max(0, Math.min(10, parsed)).toFixed(2));
                      }
                    }}
                    required
                    className="tw-input w-full px-2.5 py-1.5 pr-8 text-right font-bold text-sm"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-[#888888]">
                    /10
                  </span>
                </div>
              </div>

              <div className="tw-progress-track mt-2.5 h-2.5 w-full">
                <div
                  className="tw-progress-fill h-full transition-all duration-150"
                  style={{
                    width: `${(numericValue / 10) * 100}%`,
                    backgroundColor: meta.barColor
                  }}
                />
              </div>
            </div>
          </div>

          <div className="tw-modal-footer px-5 py-3 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onDiscard}
              className="tw-btn-secondary px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              Descartar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="tw-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Save size={14} />
              <span>{saving ? 'Guardando...' : 'Guardar'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
